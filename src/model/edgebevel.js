// The bevel around the top edge. It runs from an inner line drawn on the top down to the body edge.
//
// The inner line is the outline moved in, point by point: every point of the outline has a width (how
// far in the inner line sits there) and a depth (how far down the bevel has dropped when it reaches the
// body edge there). Either can be its own value or the bevel's general one, and a width of 0 makes the
// bevel taper to nothing at that point. Between points both run smoothly from one value to the next.
//
// Or the inner line is drawn: a line of its own, reshaped like any outline (bevelline.js).
//
// A stretch of the edge can have a bevel of its own (bevelsections.js). It either changes this bevel's width, depth and
// roll along that stretch, or it is built here by itself, as a bevel that is nothing everywhere else.
//
// The surface is defined once, here, and both solids are built from this definition:
//   - "Sections" are closed curves that pair up point for point. Section 0 is the inner line, at the top.
//     The last section lies a little outside the body, so the cut always passes cleanly through the
//     body edge. The body edge itself is a fraction of the way along, different at every point.
//   - Straight lines join each point of one section to the matching point of the next.
//   - A flat bevel needs only the two end sections, joined by straight lines.
//   - A rolled bevel follows a curve that leaves the top level and steepens toward the edge. The CAD solid
//     runs one smooth surface through ROLL_SECTIONS + 1 sections taken from that curve. The sliced solid
//     reads the same curve at FINE_STEPS steps. Both sit within a few thousandths of a millimeter of it.
import { expandOutline, insetNodes, inwardNormals, insertNode, segmentsOf } from '../core/path.js';
import { cubicAt } from '../core/bezier.js';
import { EdgeIndex } from '../core/edgeindex.js';
import { pointInPoly, signedArea } from '../core/poly.js';
import { toRegion } from '../core/clip.js';
import { edgeBevel } from './design.js';
import { cutShape, rollAsCut, safeCut } from './profile.js';
import { pairLine } from './bevelline.js';
import { sectionsOf, placeStretches, closedLine } from './bevelsections.js';

export const ROLL_SECTIONS = 8;
const CUT_SECTIONS = 14; // the same for a bevel whose cross-section is drawn (profile.js)
// The deepest a bevel can go: 3 mm short of right through.
export const mostDeep = (design) => design.body.thickness - 3;
const FINE_STEPS = 48;
// A bevel rolled 100% leaves the top at this fraction of the flat bevel's slope, not dead level. Dead level,
// the bevel would only touch the top along its inner line, and the CAD engine cannot cut along a touching line.
export const LEAST_SLOPE = 0.1;
const PAST_EDGE = 4;    // how far outside the body the last section lies
const STEEPEST = 3;     // the depth at a point is held to this many times its width there

// Depth of the bevel, as a fraction of its depth at the body edge, at fraction u of the way from the
// inner line (0) to the body edge (1), carrying on in a straight line past the edge.
// roll 0 = a straight slope; roll 1 = a curve that leaves the top level and is twice as steep at the edge.
export function bevelShape(u, roll) {
  if (u <= 0) return 0;
  if (u <= 1) return (1 - roll) * u + roll * u * u;
  return 1 + (1 + roll) * (u - 1);
}

// How far in the inner line can go at each point of the outline.
function roomIn(outer, normals, outline, tol) {
  const edges = new EdgeIndex(outline, 12);
  // A point's width is what was asked for, but never more than the body has room for there: the inner
  // point must stay well clear of every other part of the outline, so the inner line cannot cross over
  // at a horn, a waist or a corner.
  return outer.map((p, i) => {
    // a circle of radius r lying inside the body and touching the outline at this point (at a corner, touching its two sides)
    // (`slack` allows for the outline here being a many-sided polygon, not the true curve)
    const nm = normals[i], slack = Math.max(0.3, 4 * tol);
    const clear = (r) => edges.nearest(p.x + nm.x * r, p.y + nm.y * r).d >= 0.97 * nm.open * r - slack && pointInPoly({ x: p.x + nm.x * r, y: p.y + nm.y * r }, outline);
    if (!clear(1)) return 0;
    let lo = 1, hi = 1;
    while (hi < 400 && clear(hi * 2)) hi *= 2;
    hi *= 2;
    for (let k = 0; k < 24; k++) { const mid = (lo + hi) / 2; if (clear(mid)) lo = mid; else hi = mid; }
    return lo;
  });
}
// If a stretch of the inner line runs backward (a curve tighter than the bevel is wide), pull the points at its ends in
// until it runs forward again. Changes `widths`.
function forward(outer, widths) {
  const n = outer.length;
  for (let pass = 0; pass < 14; pass++) {
    const trial = insetNodes(outer, widths);
    let fixed = false;
    for (let i = 0; i < n; i++) {
      const j = (i + 1) % n, ox = outer[j].x - outer[i].x, oy = outer[j].y - outer[i].y, ix = trial[j].x - trial[i].x, iy = trial[j].y - trial[i].y;
      if (ox * ix + oy * iy < 0.15 * (ox * ox + oy * oy)) { widths[i] *= 0.8; widths[j] *= 0.8; fixed = true; }
    }
    if (!fixed) break;
  }
}
// What the sections ask for at each point of the outline: each one's width, depth and roll in place of what was there,
// as far as it applies at that point (all of it in the middle of the section, less and less over its taper).
function stretched(nodes, placed, sections, most) {
  const n = nodes.length, mix = (a, b, w) => a + (b - a) * w;
  // (points added where a section begins, ends and comes in take what the points on either side of them had)
  const filled = nodes.map((p, i) => {
    if (!placed.between[i]) return { ...p, turn: p.turn || 0 };
    let a = i, b = i; while (placed.between[a]) a = (a - 1 + n) % n; while (placed.between[b]) b = (b + 1) % n;
    const S = placed.total, d = (x, y) => (((x - y) % S) + S) % S, f = d(placed.at[i], placed.at[a]) / Math.max(1e-6, d(placed.at[b], placed.at[a]));
    return { ...p, from: -1, want: mix(nodes[a].want, nodes[b].want, f), deep: mix(nodes[a].deep, nodes[b].deep, f), roll: mix(nodes[a].roll, nodes[b].roll, f), turn: 0 };
  });
  return filled.map((p, i) => sections.reduce((q, { sec }, k) => { const w = placed.weights[k][i]; return w > 0 ? { ...q, want: mix(q.want, sec.width, w), deep: mix(q.deep, Math.min(sec.drop, most), w), turn: Math.max(q.turn, w), roll: mix(q.roll, sec.roll, w) } : q; }, p));
}

// Where the bevel runs when it is set by a width at each of the outline's points.
function fromWidths(design, eb, outline, tol, sections) {
  const most = mostDeep(design);
  // The outline with extra points added along each long segment (the curve itself is unchanged), so the
  // inner line follows it closely. `from` remembers which of the outline's own points each one is.
  const own = expandOutline(design.outline);
  const ownWidth = own.map((p) => Math.max(0, p.bw !== undefined ? p.bw : eb.width));
  const ownDepth = own.map((p) => Math.max(0, Math.min(p.bd !== undefined ? p.bd : eb.drop, most)));
  // Between the outline's own points the width and depth run in a smooth curve that never overshoots:
  // level at a high or low point, so a width of 0 is touched gently and nothing goes below it.
  const m0 = own.length;
  const gap = own.map((p, i) => { const q = own[(i + 1) % m0]; return Math.max(1e-6, Math.hypot(q.x - p.x, q.y - p.y)); });
  const blend = (v) => {
    const d = v.map((_, i) => (v[(i + 1) % m0] - v[i]) / gap[i]); // rise per millimeter over each segment
    const slope = v.map((_, i) => { const a = d[(i - 1 + m0) % m0], b = d[i]; return a * b <= 0 ? 0 : (2 * a * b) / (a + b); });
    return (i, f) => {
      const j = (i + 1) % m0, h = gap[i], f2 = f * f, f3 = f2 * f;
      return (2 * f3 - 3 * f2 + 1) * v[i] + (f3 - 2 * f2 + f) * h * slope[i] + (-2 * f3 + 3 * f2) * v[j] + (f3 - f2) * h * slope[j];
    };
  };
  const widthAt = blend(ownWidth), depthAt = blend(ownDepth);
  let outer = own.map((p, i) => ({ ...p, from: i, want: ownWidth[i], deep: ownDepth[i], roll: eb.roll }));
  for (let i = own.length - 1; i >= 0; i--) {
    const K = Math.max(1, Math.min(9, Math.ceil(gap[i] / 14)));
    for (let j = 1; j < K; j++) {
      // each cut takes the first 1/(K-j+1) of what is left of the segment, which starts at index i + j - 1
      const r = insertNode(outer, i + j - 1, 1 / (K - j + 1), true);
      outer = r.nodes;
      outer[r.index] = { ...outer[r.index], from: -1, want: Math.max(0, widthAt(i, j / K)), deep: Math.max(0, depthAt(i, j / K)), roll: eb.roll };
    }
  }
  const placed = sections.length ? placeStretches(outer, null, sections) : null;
  if (placed) outer = stretched(placed.outer, placed, sections, most);
  const n = outer.length, normals = inwardNormals(outer), room = roomIn(outer, normals, outline, tol);
  const asked = outer.map((p) => p.want);
  const widths = asked.map((w, i) => Math.min(w, 0.8 * room[i]));
  forward(outer, widths);
  // a bevel may not be steeper than STEEPEST to 1, so where it narrows to nothing its depth goes to nothing too
  const askedDepth = outer.map((p) => p.deep);
  const depths = askedDepth.map((d, i) => Math.min(d, STEEPEST * widths[i]));
  return { outer, normals, inner: insetNodes(outer, widths), widths, depths, asked, askedDepth, placed };
}
// The cross-section at every pair, when the line's points carry their own (profile.js): each of its four numbers runs
// smoothly from point to point round the line. Null when none does: the bevel is then rolled the way it always was.
function cutsFor(eb, r) {
  if (!eb.cut && !expandOutline(eb.line).some((n) => n.cut)) return null;
  const plain = eb.cut || rollAsCut(eb.roll), of = [0, 1, 2, 3].map((q) => r.spread((n) => (n.cut || (n.seat ? null : plain) || plain)[q]));
  return r.outer.map((_, i) => safeCut(of.map((v) => v[i])));
}
// Where it runs when its inner line has been drawn. Null when that line folds back on itself.
function fromLine(design, eb, outline, tol, sections) {
  const most = mostDeep(design);
  if (eb.line.outer) { // the neck heel, which pairs its two lines itself (heel.js)
    const h = eb.line, askedDepth = h.depth.map((d) => Math.min(d, most)); return { outer: h.outer, normals: null, inner: h.inner, widths: h.widths, asked: h.widths, askedDepth, depths: askedDepth.map((d, i) => Math.min(d, STEEPEST * h.widths[i])), placed: null, line: h.spot.map((k) => (k ? 1 : -1)), cuts: h.cuts };
  }
  const r = pairLine(expandOutline(design.outline), eb.line, outline);
  if (!r) return null;
  const askedDepth = r.spread((n) => Math.max(0, Math.min(n.bd !== undefined ? n.bd : eb.drop, most))).map((v) => Math.max(0, v));
  if (!sections.length) return { outer: r.outer, normals: null, inner: r.inner, widths: r.widths, asked: r.widths, askedDepth, depths: askedDepth.map((d, i) => Math.min(d, STEEPEST * r.widths[i])), placed: null, line: r.line, cuts: cutsFor(eb, r) };
  // The sections laid over the drawn line: along each one the line moves to the section's width from the edge and back.
  const placed = placeStretches(r.outer.map((p, i) => ({ ...p, want: r.widths[i], deep: askedDepth[i], roll: eb.roll })), r.inner, sections);
  const outer = stretched(placed.outer, placed, sections, most), n = outer.length, normals = inwardNormals(outer), room = roomIn(outer, normals, outline, tol);
  const nearest = placed.inner.map((p, i) => Math.hypot(p.x - outer[i].x, p.y - outer[i].y));
  const reach = outer.map((p, i) => (p.turn > 0 ? Math.min(p.want, 0.8 * room[i]) : nearest[i])); forward(outer, reach);
  const at = placed.inner.map((p, i) => { const o = outer[i], w = o.turn; if (!(w > 0)) return p; const m = normals[i], k = reach[i], own = nearest[i] > 1e-6 ? { x: ((p.x - o.x) / nearest[i]) * k, y: ((p.y - o.y) / nearest[i]) * k } : { x: m.x * k, y: m.y * k }; return { ...p, x: o.x + own.x + (m.x * k - own.x) * w, y: o.y + own.y + (m.y * k - own.y) * w }; });
  const inner = at.map((p, i) => {
    if (!(outer[i].turn > 0)) return p;
    const a = at[(i - 1 + n) % n], b = at[(i + 1) % n], tx = b.x - a.x, ty = b.y - a.y, l = Math.hypot(tx, ty) || 1, li = Math.hypot(p.x - a.x, p.y - a.y) / 3, lo = Math.hypot(b.x - p.x, b.y - p.y) / 3;
    if (normals[i].open < 0.985) { const o = outer[i], hi = Math.hypot(o.ix, o.iy) || 1, ho = Math.hypot(o.ox, o.oy) || 1; return { ...p, ix: (o.ix / hi) * li, iy: (o.iy / hi) * li, ox: (o.ox / ho) * lo, oy: (o.oy / ho) * lo }; }
    return { ...p, ix: (-tx / l) * li, iy: (-ty / l) * li, ox: (tx / l) * lo, oy: (ty / l) * lo };
  });
  const widths = inner.map((p, i) => Math.hypot(p.x - outer[i].x, p.y - outer[i].y)), wanted = outer.map((p, i) => (p.turn > 0 ? p.want : widths[i])), deep = outer.map((p) => p.deep);
  return { outer, normals, inner, widths, asked: wanted, askedDepth: deep, depths: deep.map((d, i) => Math.min(d, STEEPEST * widths[i])), placed };
}

// The bevel around the top edge, with the sections that are blended into it. Null when it is off. `outline` is the body
// outline as a polygon (for measuring room); `tol` is how closely that polygon follows the true curve.
export function buildEdgeBevel(design, outline, tol = 0.02) {
  const eb = edgeBevel(design);
  if (!eb) return null;
  const { blended } = sectionsOf(design), made = make(design, eb, blended, outline, tol);
  let plain = null;
  if (blended.length) made.plain = () => plain || (plain = make(design, eb, [], outline, tol)); // without its sections
  return made;
}
// The sections that are cuts of their own, each built as a bevel that is nothing outside its own stretch of edge. A
// mirrored section comes as two, `twin` marking the second.
export function buildBevelParts(design, outline, tol = 0.02) {
  const most = mostDeep(design), carve = design.body.carve;
  const parts = sectionsOf(design).own.map((st) => {
    const { sec } = st, drop = Math.max(0, Math.min(sec.drop, most)), line = st.line ? closedLine(expandOutline(design.outline), st.line) : null;
    const byLine = line ? make(design, { width: 0, drop, roll: sec.roll, ...(sec.cut ? { cut: sec.cut } : {}), line, apart: true }, [], outline, tol) : null, good = byLine && !byLine.lost;
    const made = good ? byLine : make(design, { width: 0, drop: 0, roll: sec.roll, line: null, apart: true }, [st], outline, tol);
    if (good) made.views = [viewOf(made, { id: st.id, twin: st.twin }, made.outer.map((_, i) => made.widths[i] > 0))];
    return { ...made, id: st.id, twin: st.twin, name: sec.name, drop: sec.drop, lost: !!st.line && !good };
  });
  if (carve) { const made = make(design, { width: 0, drop: Math.max(...carve.depth), roll: 0, line: carve, apart: true }, [], outline, tol); parts.push({ ...made, views: [viewOf(made, { id: 'heel', twin: false }, made.widths.map((w) => w > 0))], id: 'heel', twin: false, name: 'Neck heel', heel: true, drop: Math.max(...carve.depth) }); }
  return parts;
}
// A section as it lies on the drawing: the stretch of edge it covers, its inner line there, its ends, and its middle.
function viewOf(made, who, on) {
  const n = on.length, { samples, starts } = made, all = on.every(Boolean); let first = on.findIndex((v, i) => v && !on[(i - 1 + n) % n]); if (first < 0) first = 0;
  const from = all ? 0 : (first - 1 + n) % n; let count = 0; while (count < n && on[(first + count) % n]) count++;
  const total = samples.length, s0 = starts[from], s1 = starts[(first + count) % n], len = all ? total : (((s1 - s0) % total) + total) % total, line = [], edge = [];
  for (let k = 0; k <= len; k++) { const s = samples[(s0 + k) % total]; line.push({ x: s.a.x, y: s.a.y }); edge.push({ x: s.o.x, y: s.o.y }); }
  const m = line.length >> 1;
  return { ...who, line, edge, mid: { line: line[m], edge: edge[m] } };
}

// A bevel is worked out once for the same body, numbers and fineness, and kept for the next few changes: with bevels,
// sections and a heel on both faces, working all of them out again at every step of a drag made the drawing lag.
const KEPT = new Map(), KEEP = 60;
function make(design, eb, sections, outline, tol) {
  const sum = outline.reduce((v, p, i) => v + p.x * (1 + (i % 7)) + p.y * (1 + (i % 11)), 0);
  const key = JSON.stringify([design.outline, design.body.thickness, eb, sections, tol, outline.length, sum]), had = KEPT.get(key), made = had || surface(design, eb, sections, outline, tol);
  KEPT.delete(key); KEPT.set(key, made); if (KEPT.size > KEEP) KEPT.delete(KEPT.keys().next().value);
  return { ...made };
}
// The surface itself: see the top of this file.
function surface(design, eb, sections, outline, tol) {
  const T = design.body.thickness;
  // drawn as a line of its own (bevelline.js), or set by widths
  const drawn = eb.line ? fromLine(design, eb, outline, tol, sections) : null, lost = !!eb.line && !drawn;
  const { outer, normals, inner: line, widths, depths, asked, askedDepth, placed } = drawn || fromWidths(design, eb, outline, tol, sections), n = outer.length, cuts = drawn && drawn.cuts;
  const rolls = outer.map((p) => (p.roll === undefined ? eb.roll : p.roll) * (1 - LEAST_SLOPE)); // how much of the curve is used: see LEAST_SLOPE

  // The last section, outside the body. Beside an inside corner of the outline, points of a drawn line can sit so close
  // together that this section would fold over itself: there it lies nearer the body.
  const past = outer.map((_, i) => (eb.line && eb.line.outer && widths[i] > 0 ? Math.max(1.2, Math.min(PAST_EDGE, widths[i] * 0.1)) : PAST_EDGE)); // (the heel's is as far out as it is wide, near enough: its edge then falls at the same place along every pair)
  if (drawn || placed) for (let pass = 0; pass < 12; pass++) {
    const trial = insetNodes(outer, past.map((v) => -v)); let fixed = false;
    for (let i = 0; i < n; i++) { const j = (i + 1) % n, ox = outer[j].x - outer[i].x, oy = outer[j].y - outer[i].y; if (ox * (trial[j].x - trial[i].x) + oy * (trial[j].y - trial[i].y) < 0.4 * (ox * ox + oy * oy) && Math.max(past[i], past[j]) > 0.8) { past[i] = Math.max(0.6, past[i] * 0.75); past[j] = Math.max(0.6, past[j] * 0.75); fixed = true; } }
    if (!fixed) break;
  }
  const beyond = insetNodes(outer, past.map((v) => -v));
  // How far out along each pair the body's edge comes, 0 to 1. The heel's pairs can run almost along the edge (the wall
  // beside the neck), and meet it well before their own outer point: there the full depth is reached where they meet it.
  const reach = widths.map((w, i) => (w > 0 ? w / (w + past[i]) : 1)); if (eb.line && eb.line.outer) {
    const rim = segmentsOf(outer, true).flatMap((s) => Array.from({ length: 12 }, (_, k) => cubicAt(s.p0, s.p1, s.p2, s.p3, k / 12))), m = rim.length;
    widths.forEach((w, i) => { if (!(w > 1)) return; const a = line[i], b = beyond[i], dx = b.x - a.x, dy = b.y - a.y; let best = Infinity;
      for (let k = 0; k < m; k++) { const p = rim[k], q = rim[(k + 1) % m], ex = q.x - p.x, ey = q.y - p.y, det = dx * ey - dy * ex; if (Math.abs(det) < 1e-9) continue; const f = ((p.x - a.x) * ey - (p.y - a.y) * ex) / det, t = ((p.x - a.x) * dy - (p.y - a.y) * dx) / det; if (f > 0.1 && f < best && t >= -1e-9 && t <= 1 + 1e-9) best = f; }
      if (best < 1) reach[i] = Math.max(0.4, best); });
  }
  // A section by itself is nothing along most of the body. There its inner line steps a millimeter outside the edge, so
  // the cut stays clear of the body instead of touching it all the way round, which the CAD engine cannot be trusted with.
  const none = widths.map((w) => !(w > 1e-6)), inner = eb.apart ? line.map((p, i) => {
    if (!none[i] || !none[(i + 1) % n] || !none[(i - 1 + n) % n]) return p;
    const o = outer[i], q = beyond[i], f = 1 / past[i] > 0.5 ? 0.5 : 1 / past[i], r = { ...p }; for (const k of ['x', 'y', 'ix', 'iy', 'ox', 'oy']) r[k] = o[k] + (q[k] - o[k]) * f; return r;
  }) : line;
  // sections: fraction lam of the way from the inner line (0) to the last section (1)
  const rolled = !!cuts || rolls.some((v, i) => v > 1e-6 && depths[i] > 1e-6), strips = cuts ? CUT_SECTIONS : rolled ? ROLL_SECTIONS : 1;
  const lams = Array.from({ length: strips + 1 }, (_, k) => k / strips);
  // the sliced solid reads the curve more finely than the CAD solid's sections
  const fine = rolled ? FINE_STEPS : 1, fineLams = Array.from({ length: fine + 1 }, (_, k) => k / fine);
  // height of the surface above the back, at outline point i, a fraction lam of the way out
  const heightAt = (i, lam) => {
    const w = widths[i];
    if (!(w > 1e-6) || !(depths[i] > 1e-9)) return T; // no bevel here: the surface stays at the top
    const u = lam / reach[i], d = depths[i] * (cuts ? cutShape(u, cuts[i]) : bevelShape(u, rolls[i]));
    return T - (u > 1 ? Math.min(Math.max(depths[i], d), eb.line && eb.line.outer ? depths[i] * 1.05 : Infinity) : d); // (the heel never goes much deeper than asked)
  };
  const height = lams.map((lam) => outer.map((_, i) => heightAt(i, lam))); // height[k][i]
  const fineHeight = fineLams.map((lam) => outer.map((_, i) => heightAt(i, lam)));
  // Between two points a bevel's height runs in a straight line. With a drawn cross-section it runs in a smooth curve
  // instead, so no crease shows where one point's cross-section turns into the next one's: `bend` is that curve's two
  // middle heights from each point to the next, never higher or lower than the points themselves.
  const gap = outer.map((p, i) => { const q = outer[(i + 1) % n]; return Math.max(1e-6, Math.hypot(q.x - p.x, q.y - p.y)); });
  const bend = (h) => {
    const d = h.map((v, i) => (h[(i + 1) % n] - v) / gap[i]), slope = h.map((_, i) => { const a = d[(i - 1 + n) % n], b = d[i]; return !cuts || a * b <= 0 ? 0 : (2 * a * b) / (a + b); });
    return h.map((v, i) => { const j = (i + 1) % n; return cuts ? [v + (slope[i] * gap[i]) / 3, h[j] - (slope[j] * gap[i]) / 3] : [v + (h[j] - v) / 3, v + (2 * (h[j] - v)) / 3]; });
  };
  const fineBend = fineHeight.map(bend), rise = (k, i, t) => { const h = fineHeight[k], j = (i + 1) % n, m = 1 - t; if (!cuts) return h[i] + (h[j] - h[i]) * t; const [a, b] = fineBend[k][i]; return m * m * m * h[i] + 3 * m * m * t * a + 3 * m * t * t * b + t * t * t * h[j]; };
  // each section as a chain of nodes (x, y and handles), and its height at each node
  const mix = (k) => inner.map((p, i) => {
    const q = beyond[i], f = lams[k];
    return { x: p.x + (q.x - p.x) * f, y: p.y + (q.y - p.y) * f, ix: p.ix + (q.ix - p.ix) * f, iy: p.iy + (q.iy - p.iy) * f, ox: p.ox + (q.ox - p.ox) * f, oy: p.oy + (q.oy - p.oy) * f, k: p.k };
  });
  const levels = lams.map((_, k) => ({ nodes: k === 0 ? inner : k === strips ? beyond : mix(k), z: height[k], bend: bend(height[k]) }));

  // Sample points along every segment, the same for every section: [{ a: inner xy, b: last-section xy, z: [height at each section] }]
  const si = segmentsOf(inner, true), sb = segmentsOf(beyond, true), so = segmentsOf(outer, true);
  const samples = [], starts = [];
  so.forEach((seg, i) => {
    const N = Math.max(6, Math.min(60, Math.ceil(Math.hypot(seg.p3.x - seg.p0.x, seg.p3.y - seg.p0.y) / 2.5)));
    starts.push(samples.length);
    for (let m = 0; m < N; m++) {
      const t = m / N;
      samples.push({ o: cubicAt(seg.p0, seg.p1, seg.p2, seg.p3, t), a: cubicAt(si[i].p0, si[i].p1, si[i].p2, si[i].p3, t), b: cubicAt(sb[i].p0, sb[i].p1, sb[i].p2, sb[i].p3, t), z: fineHeight.map((_, k) => rise(k, i, t)) });
    }
  });
  // The outline of the bevelled body at height z: for each sample, where the surface is at that height.
  // Where the bevel never gets that low the point lands outside the body, which leaves the body whole there.
  const shapeAt = (z) => samples.map((s) => {
    let lam = 1;
    if (z >= s.z[0]) lam = 0;
    else for (let k = 0; k < fine; k++) {
      if (z >= s.z[k + 1]) { lam = fineLams[k] + ((s.z[k] - z) / (s.z[k] - s.z[k + 1])) * (fineLams[k + 1] - fineLams[k]); break; }
    }
    return { x: s.a.x + (s.b.x - s.a.x) * lam, y: s.a.y + (s.b.y - s.a.y) * lam };
  });
  const innerPoly = samples.map((s) => ({ x: s.a.x, y: s.a.y }));
  // an inner line that still crosses itself (between points, on a tight curve) cannot be cut
  const crosses = Math.abs(toRegion([innerPoly]).reduce((sum, e) => sum + Math.abs(signedArea(e.outer)) - e.holes.reduce((h, q) => h + Math.abs(signedArea(q)), 0), 0) - Math.abs(signedArea(innerPoly))) > 2;
  // where the outline's own points sit on the inner line, for the drag diamonds
  const handles = drawn ? [] : outer.map((p, j) => ({ i: p.from, outer: { x: p.x, y: p.y }, inner: { x: inner[j].x, y: inner[j].y }, normal: normals[j], width: widths[j], asked: asked[j], depth: depths[j], askedDepth: askedDepth[j] })).filter((h) => h.i >= 0);
  const deepest = Math.max(0, ...depths);
  const out = {
    cached: new Map(), // (its shapes at even depths, kept by bevelDepthAt in backside.js)
    width: eb.width, drop: eb.drop, roll: eb.roll, rolled, strips, outer, inner, sections: levels, widths, depths, asked, askedDepth,
    shapeAt, innerPoly, crosses, handles, deepest, drawn: !!drawn, lost, samples, starts,
    lowest: Math.min(T, ...height[strips]), // the lowest the surface gets, out at the last section
    views: [], held: [], cuts, fineLams, past, lines: drawn && drawn.line ? drawn.line : null,
  };
  if (placed) {
    Object.assign(out, { weights: placed.weights, spans: placed.spans, at: placed.at, total: placed.total });
    out.views = sections.map((st, k) => viewOf(out, { id: st.id, twin: st.twin }, placed.weights[k].map((w) => w > 0)));
    // the sections that came out narrower than asked in their own full stretch, because the body has no room there
    out.held = [...new Set(sections.filter((st, k) => outer.some((_, i) => placed.weights[k][i] > 0.99 && widths[i] < asked[i] - 0.1)).map((st) => st.id))];
  }
  return out;
}
