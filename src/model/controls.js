// Pots, switches and jacks as real parts; the pickguards and control plates they hang from; the routs that
// follow them; and the wiring channels between routs. Everything here is worked out in body coordinates (mm).
//
// A part is mounted either on the body's own wood (mount null: it hangs in a back cavity) or on a plate (mount = the
// plate's id: it hangs in a rout in the top). A plate lies on the top of the body.
import { place, roundRect, circlePoly, bbox, signedArea, pointInPoly, distToPoly, minDistPolys, centroid } from '../core/poly.js';
import { offset, union, difference, intersect, regionArea, toRegion, largestOuter, opening } from '../core/clip.js';
import { flattenNodes, transformNodes } from '../core/path.js';
import { fitClosed } from '../core/fit.js';
import { FLOAT_BRACKET, FLOAT_START, PART_TYPES, FOLLOW_START, UNDER_START, PLATE_START, T_PLATE, CHANNEL_START } from '../data/controls.js';
import { LEDGE_START, COVER_THICK_START, LID_START } from '../data/covers.js';
import { PICKUPS, HANG_HOLE } from '../data/pickups.js';
import { PICKGUARDS } from '../data/pickguards.js';
import { edgeRounds } from './design.js';

/* ---------------- parts ---------------- */
export const partType = (c) => PART_TYPES[c.type] || PART_TYPES.other;
export const partSizes = (type) => { const { shape, dia = 0, w = 0, l = 0, off = 0, depth, d, slot, gap = 0, screw = 0, bush, knob } = PART_TYPES[type]; return { shape, dia, w, l, off, depth, d, slotW: slot ? slot.w : 0, slotL: slot ? slot.l : 0, gap, screw, bush, knob }; };

// The part's outline behind the panel, seen from the front. `grow` adds room all round.
export function footprint(c, grow = 0, tol = 0.05) {
  if (c.shape === 'round') return circlePoly(c.x, c.y, c.dia / 2 + grow, tol);
  return place(roundRect(c.w + 2 * grow, c.l + 2 * grow, Math.max(0.01, grow), tol).map((q) => ({ x: q.x, y: q.y + (c.off || 0) })), c.x, c.y, c.angle || 0);
}
// What it needs cut in the panel: a round hole, or a slot and two screws.
export function openings(c, tol = 0.02) {
  if (!(c.slotL > 0)) return { hole: { x: c.x, y: c.y, d: c.d }, slot: null, screws: [] };
  const a = c.angle || 0, at = (v) => ({ x: c.x - Math.sin(a) * v, y: c.y + Math.cos(a) * v });
  return { hole: null, slot: place(roundRect(c.slotW, c.slotL, 0, tol), c.x, c.y, a), screws: c.gap > 0 ? [at(-c.gap / 2), at(c.gap / 2)].map((q) => ({ ...q, d: c.screw })) : [] };
}

/* ---------------- plates ---------------- */
const localPlate = (p, tol) => (p.shape === 'free' && p.outline ? flattenNodes(p.outline.nodes, true, tol) : roundRect(p.w, p.h, p.r, tol));
// The part of the body's top a plate can lie flat on: the body's outline, moved in past whatever takes its top edge (a
// roundover, a binding channel, or a bevel and its purfling line), and short of the arm bevel. No margin is in it yet.
//   { polys, edge: how the edge is made, for the notes on screen }
export function flatTop(design, g, tol = 0.02) {
  const r = edgeRounds(design).top;
  let polys = [g.outline], edge = null;
  if (g.bevelEdge) { polys = g.purfling && g.purfling.inner.length ? g.purfling.inner : [g.bevelEdge.innerPoly]; edge = g.purfling ? 'the purfling line' : 'the edge bevel'; }
  else if (g.binding) { polys = g.binding.inner; edge = 'the binding'; }
  else if (r > 0) { polys = offset([g.outline], -r, tol / 2).map((e) => e.outer); edge = 'the roundover'; }
  // (a bevel section cut by itself takes its own part of the top)
  const taken = (g.bevelParts || []).flatMap((p) => p.area);
  if (taken.length) { polys = difference(polys, taken).map((e) => e.outer); edge = edge ? `${edge} and the bevel sections` : 'the bevel sections'; }
  const c = design.contours && design.contours.arm, l = c && c.on && c.drop > 0 ? Math.hypot(c.x2 - c.x1, c.y2 - c.y1) : 0;
  if (l > 1e-6) { // everything beyond the arm bevel's line (between its ends when it is kept between them)
    const tx = (c.x2 - c.x1) / l, ty = (c.y2 - c.y1) / l, m = g.centroid; let nx = ty, ny = -tx;
    if ((m.x - c.x1) * nx + (m.y - c.y1) * ny > 0) { nx = -nx; ny = -ny; }
    const far = c.bounded ? 0 : 3000, a = { x: c.x1 - tx * far, y: c.y1 - ty * far }, b = { x: c.x2 + tx * far, y: c.y2 + ty * far };
    polys = difference(polys, [[a, b, { x: b.x + nx * 3000, y: b.y + ny * 3000 }, { x: a.x + nx * 3000, y: a.y + ny * 3000 }]]).map((e) => e.outer);
    edge = edge ? `${edge} and the arm bevel` : 'the arm bevel';
  }
  return { polys, edge };
}
export const NEAR_EDGE = 0.35; // how far past the edge a drawn plate may run and still count as following it, mm
export function buildPlates(design, g, tol = 0.02) {
  // the flat top less a margin, worked out once for each margin asked for
  const inside = new Map(), beyond = new Map(), flat = (design.plates || []).some((p) => p.body) ? g.flat || flatTop(design, g, tol) : null;
  const keepIn = (m) => { const k = Math.max(0, m || 0); if (!inside.has(k)) inside.set(k, k > 0 ? offset(flat.polys, -k, tol / 2).map((e) => e.outer) : flat.polys); return inside.get(k); };
  const alongside = (m) => { const k = Math.max(0, m || 0); if (!beyond.has(k)) beyond.set(k, offset(keepIn(k), NEAR_EDGE, tol / 2).map((e) => e.outer)); return beyond.get(k); };
  return (design.plates || []).map((p) => {
    const a = p.angle || 0, raw = place(localPlate(p, tol), p.x, p.y, a), outline = signedArea(raw) < 0 ? raw.reverse() : raw;
    const spot = (q) => place([q], p.x, p.y, a)[0];
    const parts = design.controls.filter((c) => c.mount === p.id);
    const holes = (p.holes || []).map((h) => ({ ...spot(h), d: h.d, what: 'Screw' }));
    const open = (p.cutouts || []).map((q) => ({ poly: place(q, p.x, p.y, a), what: 'Opening' }));
    for (const c of parts) {
      const o = openings(c, tol), what = partType(c).word;
      if (o.hole && o.hole.d > 0) holes.push({ ...o.hole, what, part: c.id });
      if (o.slot) open.push({ poly: o.slot, what: `${what} slot`, part: c.id });
      for (const s of o.screws) holes.push({ ...s, what: `${what} screw`, part: c.id });
    }
    if (p.pickups) for (const q of design.pickups) {
      const def = PICKUPS[q.type], body = def.outline(q);
      if (!body || !pointInPoly({ x: q.x, y: q.y }, outline)) continue;
      const big = largestOuter(offset(place(body, q.x, q.y, q.angle), p.gap, tol / 2));
      if (big) open.push({ poly: big, what: 'Pickup opening', pickup: q.id });
      // a pickup that hangs from the plate has its two height screws through it
      if (big && def.hang && q.hang !== false) for (const s of place([-1, 1].map((e) => ({ x: (e * def.hang) / 2, y: 0 })), q.x, q.y, q.angle)) holes.push({ ...s, d: HANG_HOLE, what: 'Pickup screw', pickup: q.id });
    }
    // the neck stands through the plate: whatever of its pocket lies under the plate is cut away, with a little air
    // and the same around the bridge, when asked
    const hits = (polys) => { const big = polys.length ? offset(polys, p.gap, tol / 2) : []; return big.length && regionArea(intersect(outline, big)) > 0.02 ? big : []; };
    const neck = hits(p.float ? [g.pocket, g.fretboard] : [g.pocket]), notch = p.float ? hits(design.pickups.map((q) => { const b = PICKUPS[q.type].outline(q); return b ? place(b, q.x, q.y, q.angle) : null; }).filter(Boolean)) : [], bridge = p.bridge ? hits(union(g.bridge.outlines)) : [];
    // and it follows the body: whatever would hang over the edge, or sit on its roundover, is cut off
    const kept = p.body ? intersect(outline, keepIn(p.edge)) : null, over = !!kept && Math.abs(signedArea(outline)) - regionArea(kept) > 0.05;
    // (a line that has been trimmed to that edge weaves along it by a few tenths of a millimeter: still cut off, but not called an overhang)
    const cropped = over && regionArea(difference(outline, alongside(p.edge))) > 0.05;
    const shape = difference(difference(difference(over ? kept.map((e) => e.outer) : outline, neck), bridge), notch), outer = largestOuter(shape) || outline;
    const lost = regionArea(shape) - Math.abs(signedArea(outer)); // pieces cut right off the plate
    // its screws keep clear of everything under the plate and everything in it
    const wells = [...(g.cuts || []).filter((c) => c.side === 'top').map((c) => c.poly), ...parts.map((c) => footprint(c)), ...open.map((o) => o.poly)], bored = [...holes, ...(g.holes || []).filter((h) => h.side !== 'back')];
    // (only what is close enough to matter is measured: past `far` a screw has all the room it asks for)
    const far = PLATE_START.screwWood + ((p.screws && p.screws.d) || 0), boxed = wells.map((w) => ({ w, b: bbox(w) }));
    const wood = (q) => {
      let m = far;
      for (const { w, b } of boxed) { if (q.x < b.x0 - m || q.x > b.x1 + m || q.y < b.y0 - m || q.y > b.y1 + m) continue; const e = distToPoly(q, w, true).d; m = Math.min(m, pointInPoly(q, w) ? -e : e); }
      for (const h of bored) m = Math.min(m, Math.hypot(h.x - q.x, h.y - q.y) - h.d / 2);
      return m;
    };
    const byHand = p.screws && Array.isArray(p.screws.at); // (placed by hand, they stay where they were put)
    (byHand ? p.screws.at.filter(() => p.screws.d > 0).map((q) => ({ ...spot(q), d: p.screws.d })) : p.float ? floatScrews(outer, p.screws, g.outline) : edgeScrews(outer, p.screws, wood)).forEach((s, i) => holes.push({ ...s, what: 'Screw', screw: i }));
    const region = difference(outer, open.map((o) => o.poly));
    const float = p.float ? { lift: p.float.lift, ...floatHolds(holes, g) } : null;
    return { id: p.id, float, name: p.name, thickness: p.thickness, chrome: p.finish === 'chrome', byHand, outline, outer, region, holes, open, parts, clearsNeck: neck.length > 0, clearsBridge: bridge.length > 0, cropped, edge: flat ? flat.edge : null, lost };
  });
}
// A floating pickguard is held at two places: a screw near the neck, and one in the slot of a clip bent over the edge of the body.
// Left to themselves they sit on the line `inset` in from its edge: one as near the neck as it goes, one where the body's edge is nearest.
export function floatScrews(outer, s, body) {
  const line = s && s.d > 0 ? largestOuter(offset(outer, -Math.max(0.01, s.inset), 0.02)) : null; if (!line) return [];
  const b = bbox(line), low = line.filter((q) => q.y < b.y0 + b.h * 0.6), edge = low.map((q) => ({ q, d: distToPoly(q, body).d })).reduce((m, e) => (e.d < m.d ? e : m)).q, top = line.reduce((m, q) => (q.y - Math.abs(q.x) * 0.2 > m.y - Math.abs(m.x) * 0.2 ? q : m));
  return [top, edge].map((q) => ({ x: q.x, y: q.y, d: s.d }));
}
// The clip goes on the screw nearest the body's edge, square to that edge (never the one nearest the neck); the others stand on posts. `reach` is from the edge to
// the screw, `ok` whether the clip's slot takes it.
export function floatHolds(holes, g) {
  const screws = holes.filter((h) => h.what === 'Screw' && h.d > 0); if (!screws.length) return { bracket: null, posts: [] };
  const neckmost = screws.length > 1 ? screws.reduce((m, h) => (h.y > m.y ? h : m)) : null, all = screws.filter((h) => h !== neckmost).map((h) => ({ h, e: distToPoly(h, g.outline) })), { h, e } = all.reduce((m, q) => (q.e.d < m.e.d ? q : m)), l = e.d || 1, B = FLOAT_BRACKET, r = B.slotW / 2, from = B.long - B.slotIn - B.slotL + r, to = B.long - B.slotIn - r;
  return { bracket: { x: h.x, y: h.y, screw: h.screw, edge: { x: e.x, y: e.y }, dir: { x: (h.x - e.x) / l, y: (h.y - e.y) / l }, reach: e.d, from, to, ok: e.d >= from - 1e-6 && e.d <= to + 1e-6 }, posts: screws.filter((q) => q !== h).map((q) => ({ x: q.x, y: q.y })) };
}
// Screw holes around a plate, `inset` in from its edge: spaced evenly, starting at the end of its longest reach. Each
// one that would come down in a rout or a part, or too near one, moves along that line to the nearest place with wood
// under it (the owner, 23 December 2026: "Pickguard screws should avoid routs automatically, not be static").
// `wood(q)` is how far a point is from the nearest rout, part or hole, negative inside one. Where a plate has no room
// for a screw at all, the screw stays at its even place and the build checks say so.
// `starts`: places to begin from in place of an even spacing.
export function edgeScrews(outline, s, wood = null, starts = null) {
  if (!s || !(s.n > 0) || !(s.d > 0)) return [];
  const line = largestOuter(offset(outline, -Math.max(0.01, s.inset), 0.02));
  if (!line) return [];
  const c = centroid(line), n = line.length, seg = line.map((p, i) => Math.hypot(line[(i + 1) % n].x - p.x, line[(i + 1) % n].y - p.y)), total = seg.reduce((a, b) => a + b, 0);
  // the start: the middle of the stretch farthest from the plate's middle, so two screws land on its two ends
  const far = line.map((p) => Math.hypot(p.x - c.x, p.y - c.y)), most = Math.max(...far), run = [0];
  for (let i = 0; i < n; i++) run.push(run[i] + seg[i]);
  const start = run[far.findIndex((f) => f > most - 1e-3)];
  const spot = (at) => {
    let want = ((at % total) + total) % total, lo = 0, hi = n - 1;
    while (lo < hi) { const m = (lo + hi + 1) >> 1; if (run[m] <= want) lo = m; else hi = m - 1; }
    want -= run[lo];
    const p = line[lo], q = line[(lo + 1) % n], t = seg[lo] > 0 ? Math.min(1, want / seg[lo]) : 0;
    return { x: p.x + (q.x - p.x) * t, y: p.y + (q.y - p.y) * t };
  };
  const along = (q) => { let far = Infinity, at = 0; line.forEach((a, i) => { const b = line[(i + 1) % n], t = seg[i] > 0 ? Math.max(0, Math.min(1, ((q.x - a.x) * (b.x - a.x) + (q.y - a.y) * (b.y - a.y)) / (seg[i] * seg[i]))) : 0, d = Math.hypot(a.x + (b.x - a.x) * t - q.x, a.y + (b.y - a.y) * t - q.y); if (d < far) { far = d; at = run[i] + seg[i] * t; } }); return at; };
  const even = starts ? starts.map(along) : Array.from({ length: s.n }, (_, k) => start + (total * k) / s.n), room = (at) => (wood ? wood(spot(at)) - s.d / 2 : Infinity);
  const put = even.map((at) => (room(at) >= PLATE_START.screwWood ? at : null)), gap = total / s.n, apart = 0.35 * gap;
  const between = (a, b) => { const d = Math.abs(a - b) % total; return Math.min(d, total - d); };
  even.forEach((at, k) => {
    if (put[k] !== null) return;
    // moving costs its length; coming closer to a rout than is comfortable costs more
    let best = null, least = Infinity;
    for (let step = 0; step <= total / 2 && step < least; step += 1) for (const to of step ? [at + step, at - step] : [at]) {
      if (put.some((q) => q !== null && between(q, to) < apart)) continue;
      const r = room(to), cost = step + 15 * Math.max(0, PLATE_START.screwWood - r);
      if (r > 0 && cost < least) { least = cost; best = to; }
    }
    put[k] = best;
  });
  return put.map((at, k) => ({ ...spot(at === null ? even[k] : at), d: s.d, ...(at !== even[k] ? { moved: at !== null } : {}) }));
}

export function makePlate(id, patch = {}) {
  return { id, name: 'Pickguard', shape: 'rect', x: 0, y: 0, angle: 0, w: 60, h: 120, r: 10, outline: null, thickness: PLATE_START.thickness, holes: [], cutouts: [], screws: { n: 0, inset: PLATE_START.inset, d: PLATE_START.screwD }, pickups: true, bridge: true, gap: PLATE_START.gap, body: true, edge: PLATE_START.edge, ...patch };
}
export function makePart(id, type, x, y, patch = {}) {
  return { id, kind: PART_TYPES[type].kind, type, x, y, angle: 0, mount: null, ...partSizes(type), ...patch };
}
// Move or turn a plate with everything on it: the parts mounted on it go along, and so do the cavities kept under it.
const ownShape = (c, id) => c.within === id && (c.shape === 'free' || c.shape === 'rect' || !c.shape);
export function movePlate(design, id, dx, dy) {
  return { ...design, plates: design.plates.map((p) => (p.id === id ? { ...p, x: p.x + dx, y: p.y + dy } : p)), controls: design.controls.map((c) => (c.mount === id ? { ...c, x: c.x + dx, y: c.y + dy } : c)), cavities: design.cavities.map((c) => (ownShape(c, id) ? { ...c, x: c.x + dx, y: c.y + dy } : c)) };
}
export function turnPlate(design, id, by) {
  const p = design.plates.find((q) => q.id === id); if (!p) return design;
  const cos = Math.cos(by), sin = Math.sin(by), rot = (x, y) => ({ x: x * cos - y * sin, y: x * sin + y * cos });
  const turn = (n) => { const a = rot(n.x, n.y), i = rot(n.ix, n.iy), o = rot(n.ox, n.oy); return { ...n, ...a, ix: i.x, iy: i.y, ox: o.x, oy: o.y }; };
  // a drawn plate is turned point by point, so its points can still be dragged straight across the drawing
  const next = p.shape === 'free' ? { ...p, outline: { ...p.outline, nodes: p.outline.nodes.map(turn) }, holes: p.holes.map((h) => ({ ...h, ...rot(h.x, h.y) })), cutouts: p.cutouts.map((q) => q.map((k) => rot(k.x, k.y))), ...(p.screws.at ? { screws: { ...p.screws, at: p.screws.at.map((h) => rot(h.x, h.y)) } } : {}) } : { ...p, angle: (p.angle || 0) + by };
  return { ...design, plates: design.plates.map((q) => (q.id === id ? next : q)), controls: design.controls.map((c) => { if (c.mount !== id) return c; const v = rot(c.x - p.x, c.y - p.y); return { ...c, x: p.x + v.x, y: p.y + v.y, angle: (c.angle || 0) + by }; }),
    cavities: design.cavities.map((c) => { if (!ownShape(c, id)) return c; const v = rot(c.x - p.x, c.y - p.y), at = { x: p.x + v.x, y: p.y + v.y }; return c.shape === 'free' && c.outline ? { ...c, ...at, outline: { ...c.outline, nodes: c.outline.nodes.map(turn) } } : { ...c, ...at, angle: (c.angle || 0) + by }; }) };
}
// Scale a drawn or loaded plate to a real width (for a file that did not say its units). Round holes scale with it.
export function scalePlate(p, k) {
  if (p.shape !== 'free') return p;
  return { ...p, outline: { ...p.outline, nodes: transformNodes(p.outline.nodes, k, k, 0, 0) }, holes: p.holes.map((h) => ({ x: h.x * k, y: h.y * k, d: h.d * k })), cutouts: p.cutouts.map((q) => q.map((v) => ({ x: v.x * k, y: v.y * k }))), ...(p.screws.at ? { screws: { ...p.screws, at: p.screws.at.map((h) => ({ x: h.x * k, y: h.y * k })) } } : {}) };
}
// A closed polygon as points to drag, around (x, y).
export function pointsFor(poly, x, y, err = 0.1) {
  const way = signedArea(poly) < 0 ? poly.slice().reverse() : poly;
  // long straight runs get points along them, or the curve fit leans where a straight meets a corner
  const p = way.flatMap((q, i) => { const r = way[(i + 1) % way.length], n = Math.max(1, Math.ceil(Math.hypot(r.x - q.x, r.y - q.y) / 2)); return Array.from({ length: n }, (_, k) => ({ x: q.x + ((r.x - q.x) * k) / n, y: q.y + ((r.y - q.y) * k) / n })); });
  return { symmetric: false, nodes: fitClosed(p.map((q) => ({ x: q.x - x, y: q.y - y })), err) };
}
// The smallest plain shape around a set of polygons.
export function hull(polys) {
  const P = polys.flat().slice().sort((a, b) => a.x - b.x || a.y - b.y), side = (list) => { const h = []; for (const p of list) { while (h.length > 1 && (h[h.length - 1].x - h[h.length - 2].x) * (p.y - h[h.length - 2].y) - (h[h.length - 1].y - h[h.length - 2].y) * (p.x - h[h.length - 2].x) <= 1e-12) h.pop(); h.push(p); } h.pop(); return h; };
  return P.length < 3 ? P : [...side(P), ...side(P.slice().reverse())];
}
// One of the starting pickguards (data/pickguards.js) in its place on this guitar. Smooth points get handles along the
// line between their neighbors, a third as long as the way to each; corners get none.
export function startingGuard(design, key, id, own) {
  const { label, n, float } = PICKGUARDS[key], ring = own || PICKGUARDS[key].ring, N = ring.length, xs = ring.map((q) => q[0]), ys = ring.map((q) => q[1]);
  const cx = (Math.min(...xs) + Math.max(...xs)) / 2, cy = (Math.min(...ys) + Math.max(...ys)) / 2;
  let nodes = ring.map(([x, y, corner], i) => {
    const a = ring[(i + N - 1) % N], b = ring[(i + 1) % N], la = Math.hypot(x - a[0], y - a[1]), lb = Math.hypot(b[0] - x, b[1] - y);
    // the direction through the point leans toward its nearer neighbor, which keeps the curve from bulging
    const tx = ((x - a[0]) / la) * lb + ((b[0] - x) / lb) * la, ty = ((y - a[1]) / la) * lb + ((b[1] - y) / lb) * la, t = Math.hypot(tx, ty) || 1;
    return corner ? { x: x - cx, y: y - cy, ix: 0, iy: 0, ox: 0, oy: 0, k: 'c' } : { x: x - cx, y: y - cy, ix: (-tx / t) * la * 0.33, iy: (-ty / t) * la * 0.33, ox: (tx / t) * lb * 0.33, oy: (ty / t) * lb * 0.33, k: 's' };
  });
  if (signedArea(flattenNodes(nodes, true, 0.05)) < 0) nodes = nodes.reverse().map((q) => ({ ...q, ix: q.ox, iy: q.oy, ox: q.ix, oy: q.iy }));
  return makePlate(id, { ...(float ? { float: { lift: FLOAT_START.lift }, gap: FLOAT_START.gap, pickups: false } : {}), name: float ? 'Floating pickguard' : `Pickguard, ${label.replace(/^[A-Z](?=[a-z])/, (c) => c.toLowerCase())}`, from: key, shape: 'free', x: cx, y: cy, outline: { symmetric: false, nodes }, screws: { n, inset: PLATE_START.inset, d: PLATE_START.screwD } });
}
// The parts in the body's wood that a new plate would cover: they move onto it, and a rout that follows them takes the
// place of the back cavity they were in, when none is left there.
export function withGuard(design, plate, newId) {
  const next = { ...design, plates: [...design.plates, plate] }; if (plate.float) return next; // (the parts under it stay in the wood)
  const over = place(localPlate(plate, 0.05), plate.x, plate.y, plate.angle || 0), take = design.controls.filter((c) => !c.mount && pointInPoly(c, over));
  if (!take.length) return next;
  const all = design.controls.every((c) => c.mount || take.includes(c));
  return { ...next, controls: design.controls.map((c) => (take.includes(c) ? { ...c, mount: plate.id } : c)), cavities: [...design.cavities.filter((c) => !all || c.side !== 'back' || c.shape === 'free'), defaultFollow(plate.id, newId('cv'), 'Control cavity', design.body.thickness)] };
}
// A pickguard drawn around what is on the guitar: every part, and every pickup, with a margin (a starting shape).
export function plateAround(design, id, margin = 14) {
  const polys = [...design.controls.map((c) => footprint(c)), ...design.pickups.map((p) => { const b = PICKUPS[p.type].outline(p); return b ? place(b, p.x, p.y, p.angle) : null; }).filter(Boolean)];
  if (!polys.length) return makePlate(id);
  const poly = largestOuter(offset(hull(polys), margin, 0.02)), b = bbox(poly);
  return makePlate(id, { shape: 'free', x: b.cx, y: b.cy, outline: pointsFor(poly, b.cx, b.cy, 0.3), screws: { n: 9, inset: PLATE_START.inset, d: PLATE_START.screwD } });
}
// The T-style plate with its blade switch and two pots (data/controls.js, T_PLATE).
export function tStylePlate(newId, x, y) {
  const id = newId('pl'), T = T_PLATE;
  return {
    plate: makePlate(id, { name: 'Control plate', x, y, w: T.w, h: T.h, r: T.w / 2, thickness: T.thickness, pickups: false, screws: { n: 2, inset: (T.h - T.screwsApart) / 2, d: PLATE_START.screwD } }),
    parts: [makePart(newId('ct'), 'blade', x, y + T.blade, { mount: id }), makePart(newId('ct'), 'pot', x, y + T.pot, { mount: id }), makePart(newId('ct'), 'pot', x, y + T.pot - T.potsApart, { mount: id })],
  };
}
// A plate from the closed lines of an SVG or DXF (in millimeters). The biggest is its edge; round ones inside it are
// holes and the rest are openings. Returns null when there is no closed line.
export function plateFromLines(id, name, polys, at) {
  const closed = polys.filter((p) => p.closed && p.pts.length > 2).map((p) => p.pts).filter((p) => Math.abs(signedArea(p)) > 0.05);
  if (!closed.length) return null;
  const big = closed.reduce((a, b) => (Math.abs(signedArea(b)) > Math.abs(signedArea(a)) ? b : a)), b = bbox(big), holes = [], cutouts = [];
  for (const q of closed) {
    if (q === big || !pointInPoly(q[0], big)) continue;
    const c = centroid(q), r = q.map((v) => Math.hypot(v.x - c.x, v.y - c.y)), mean = r.reduce((s, v) => s + v, 0) / r.length;
    const same = (x, y) => Math.hypot(x - c.x, y - c.y) < 0.05;
    if (q.length >= 8 && Math.max(...r) - Math.min(...r) < Math.max(0.06, mean * 0.02)) { const d = 2 * Math.sqrt(Math.abs(signedArea(q)) / Math.PI); if (!holes.some((h) => same(h.x + b.cx, h.y + b.cy))) holes.push({ x: c.x - b.cx, y: c.y - b.cy, d }); }
    else cutouts.push(q.map((v) => ({ x: v.x - b.cx, y: v.y - b.cy })));
  }
  const outline = pointsFor(big, b.cx, b.cy, 0.08);
  if (outline.nodes.length < 3) return null;
  return makePlate(id, { name, shape: 'free', x: at.x, y: at.y, outline, holes, cutouts, pickups: false, body: false });
}
// Put a part in each hole of a plate that is big enough for one, and a blade switch in each narrow slot. The holes and
// slots it uses become the parts' own. Which part goes in which hole is a guess from the hole's size.
export function partsForHoles(design, id, newId) {
  const p = design.plates.find((q) => q.id === id); if (!p) return design;
  const parts = [], a = p.angle || 0; let holes = p.holes.slice();
  const cutouts = p.cutouts.filter((q) => {
    const c = centroid(q), far = q.reduce((m, v) => (Math.hypot(v.x - c.x, v.y - c.y) > Math.hypot(m.x - c.x, m.y - c.y) ? v : m)), len = 2 * Math.hypot(far.x - c.x, far.y - c.y), wide = Math.abs(signedArea(q)) / (len || 1);
    if (!(len > 18 && len < 40 && wide < 6)) return true;
    const ang = Math.atan2(-(far.x - c.x), far.y - c.y), s = place([c], p.x, p.y, a)[0], t = PART_TYPES.blade;
    let tidy = ang; while (tidy > Math.PI / 2) tidy -= Math.PI; while (tidy <= -Math.PI / 2) tidy += Math.PI;
    parts.push(makePart(newId('ct'), 'blade', s.x, s.y, { mount: id, angle: tidy + a, slotL: len, slotW: wide }));
    holes = holes.filter((h) => { const dx = h.x - c.x, dy = h.y - c.y, v = -Math.sin(ang) * dx + Math.cos(ang) * dy, u = Math.cos(ang) * dx + Math.sin(ang) * dy; return !(Math.abs(u) < 2 && Math.abs(Math.abs(v) - t.gap / 2) < 3); });
    return false;
  });
  const left = [];
  for (const h of holes) {
    if (h.d < 5.8 || h.d > 14) { left.push(h); continue; }
    const type = h.d > 11.2 ? 'toggle' : h.d > 8.4 ? 'pot' : h.d > 6.7 ? 'potMini' : 'mini', s = place([h], p.x, p.y, a)[0];
    parts.push(makePart(newId('ct'), type, s.x, s.y, { mount: id, d: h.d }));
  }
  return { ...design, controls: [...design.controls, ...parts], plates: design.plates.map((q) => (q.id === id ? { ...q, holes: left, cutouts } : q)) };
}

/* ---------------- routs ---------------- */
// The parts a following rout goes around: those on one plate, or those mounted in the body's own wood.
export const followed = (design, cav) => design.controls.filter((c) => { const on = cav.shape === 'under' ? cav.within : cav.follow; return on === 'body' ? !c.mount : on === 'all' ? !!c.mount : c.mount === on; });
export function cavityShape(design, c, tol = 0.02) {
  if (c.shape === 'under') return null; // (it takes its shape from its plate: underplate.js)
  if (c.shape === 'follow') {
    const parts = followed(design, c);
    if (!parts.length) return null;
    const p = largestOuter(offset(hull(parts.map((q) => footprint(q))), Math.max(0.05, c.room), tol / 2));
    // corners no tighter than r, so a bit reaches them; the straight walls stay `room` from the parts
    return p && c.r > c.room ? largestOuter(opening(p, c.r, tol / 2)) || p : p;
  }
  if (c.shape === 'free' && c.outline) { const p = place(flattenNodes(c.outline.nodes, true, tol), c.x, c.y, 0); return signedArea(p) < 0 ? p.reverse() : p; }
  return place(roundRect(c.w, c.h, c.r, tol / 2), c.x, c.y, c.angle);
}
// How deep a following rout under a plate goes: the deepest part, and the room asked for under it.
export function cavityDepth(design, c) {
  if ((c.shape === 'under' || (c.shape === 'follow' && c.follow !== 'body')) && c.deepest) { const parts = followed(design, c); if (parts.length) return Math.min(design.body.thickness, Math.max(...parts.map((q) => q.depth)) + c.under); }
  return c.depth;
}
export function channelPoly(ch, tol = 0.02) {
  const caps = [];
  for (let i = 0; i < ch.pts.length - 1; i++) {
    const a = ch.pts[i], b = ch.pts[i + 1], len = Math.hypot(b.x - a.x, b.y - a.y);
    caps.push(place(roundRect(ch.w, len + ch.w, ch.w / 2, tol / 2), (a.x + b.x) / 2, (a.y + b.y) / 2, Math.atan2(-(b.x - a.x), b.y - a.y)));
  }
  return caps.length === 1 ? caps[0] : largestOuter(union(caps));
}
export const makeChannel = (id, a, b, side = 'top') => ({ id, name: 'Wiring channel', side, w: CHANNEL_START.w, depth: CHANNEL_START.depth, pts: [a, b] });

/* ---------------- does it all fit ---------------- */
// Each part in its rout: { id, part, host: 'plate' | 'body', panel (thickness it passes through), gap (least air beside
// it, below 0 when it hits wood), under (air below it, below 0 when the rout is too shallow), open: true when there is
// no rout there at all }.
export function partFits(design, g) {
  const T = design.body.thickness, plates = new Map(g.plates.map((p) => [p.id, p]));
  // (a chamber serves a part in the wood as a back cavity would: as far up as its ceiling, less the wood under its floor)
  const rooms = new Map(g.chamberCuts.map((q) => [q, { ...q, side: 'back', depth: g.hollow.ceiling, below: g.hollow.floor, from: q }]));
  return design.controls.map((c) => {
    const fp = footprint(c), area = regionArea(toRegion([fp])), plate = c.mount && plates.get(c.mount), side = plate ? 'top' : 'back';
    const here = [...g.cuts, ...(plate ? [] : g.chamberCuts.map((q) => rooms.get(q)))].filter((q) => q.side === side && q.kind !== 'fhole' && q.kind !== 'pocket' && q.kind !== 'cover' && q.kind !== 'partslot' && q.ref !== 'bridge');
    const at = here.filter((q) => pointInPoly(c, q.poly) || regionArea(intersect(fp, q.poly)) > area * 0.25);
    const out = { id: c.id, part: c, host: plate ? 'plate' : 'body', plate: plate || null, panel: plate ? plate.thickness : null, open: !at.length, gap: null, under: null, offPlate: false };
    if (plate) { const o = openings(c); out.offPlate = !(o.hole ? pointInPoly(c, plate.outer) && distToPoly(c, plate.outer).d > o.hole.d / 2 : o.slot.every((q) => pointInPoly(q, plate.outer))); }
    if (!at.length) return out;
    const home = at.reduce((a, b) => (b.depth > a.depth ? b : a)), cav = design.cavities.find((q) => q.id === home.ref);
    out.cut = home.from || home; out.floor = home.depth;
    if (!plate) out.panel = T - home.depth - g.topAt(c.x, c.y); // (thinner under a carved top)
    const cover = !plate && cav && cav.cover && cav.ledge > 0 ? cav.coverDepth : 0;
    // beside it: against every rout deep enough for it, joined
    const enough = here.filter((q) => q.depth >= Math.min(c.depth, home.depth) - 1e-6 && (plate || Math.abs(q.depth - home.depth) < 1e-6)), open = union(enough.map((q) => q.poly)), left = difference(fp, open);
    const walls = open.flatMap((e) => [e.outer, ...e.holes]), near = walls.length ? Math.min(...walls.map((w) => minDistPolys(fp, w).d)) : 0;
    if (regionArea(left) > 0.02) { let deep = 0; for (const e of left) for (const q of e.outer) if (!open.some((r) => pointInPoly(q, r.outer))) deep = Math.max(deep, Math.min(...walls.map((w) => distToPoly(q, w).d))); out.gap = -deep; } else out.gap = near;
    out.under = home.depth - cover - (home.below || 0) - c.depth;
    return out;
  });
}
// Pairs of parts whose bodies overlap behind the panel, and pairs whose knobs touch on top of it.
export function clashes(design) {
  const list = design.controls, bodies = [], knobs = [];
  for (let i = 0; i < list.length; i++) for (let j = i + 1; j < list.length; j++) {
    const a = list[i], b = list[j];
    if ((a.mount || null) === (b.mount || null) && regionArea(intersect(footprint(a), footprint(b))) > 0.02) bodies.push([a, b]);
    const gap = Math.hypot(a.x - b.x, a.y - b.y) - (a.knob + b.knob) / 2;
    if (a.knob > 0 && b.knob > 0 && gap < 0) knobs.push([a, b, gap]);
  }
  return { bodies, knobs };
}
// Which routs and parts a wire can reach from which. Two routs in the same face join where they overlap; two in opposite
// faces join where they overlap and meet in the middle; a drilled hole joins whatever rout its ends come out in, if the
// rout is deep enough there. Returns { groups: [{ cuts, pickups, parts }], loose: [{ kind, id, label }], main }.
export function wiring(design, g, fits = partFits(design, g)) {
  const T = design.body.thickness, cuts = [...g.cuts.filter((c) => !['pocket', 'cover', 'partslot', 'fhole'].includes(c.kind) && c.ref !== 'bridge'), ...g.chamberCuts], n = cuts.length, up = cuts.map((_, i) => i);
  const root = (i) => { while (up[i] !== i) i = up[i] = up[up[i]]; return i; }, join = (i, j) => { up[root(i)] = root(j); };
  const boxes = cuts.map((c) => bbox(c.poly));
  for (let i = 0; i < n; i++) for (let j = i + 1; j < n; j++) {
    const a = cuts[i], b = cuts[j], p = boxes[i], q = boxes[j];
    if (a.ref && a.ref === b.ref) { join(i, j); continue; }
    if (p.x0 > q.x1 || q.x0 > p.x1 || p.y0 > q.y1 || q.y0 > p.y1) continue;
    const inside = a.side === 'inside' ? b : b.side === 'inside' ? a : null; if (inside && inside.side !== 'inside' && inside.depth < (inside.side === 'back' ? g.hollow.floor : g.hollow.topDepth) - 1e-6) continue;
    if (!inside && a.side !== b.side && a.depth + b.depth < T - 1e-6) continue;
    if (regionArea(intersect(a.poly, b.poly)) > 1) join(i, j);
  }
  for (const ch of g.channels.filter((q) => q.side === 'drilled')) {
    const touch = cuts.map((c, i) => i).filter((i) => { const c = cuts[i], inDepth = c.side === 'inside' ? T - ch.depth > g.hollow.floor && T - ch.depth < g.hollow.ceiling : c.side === 'top' ? c.depth >= ch.depth : c.depth >= T - ch.depth; return inDepth && regionArea(intersect(c.poly, ch.poly)) > 1; });
    touch.slice(1).forEach((i) => join(touch[0], i));
  }
  const groups = new Map(), of = (i) => { const r = root(i); if (!groups.has(r)) groups.set(r, { cuts: [], pickups: [], parts: [] }); return groups.get(r); };
  cuts.forEach((c, i) => of(i).cuts.push(c));
  const loose = [];
  for (const p of design.pickups) { const i = cuts.findIndex((c) => c.ref === p.id); if (i >= 0) of(i).pickups.push(p); }
  for (const f of fits) { const i = f.cut ? cuts.indexOf(f.cut) : -1; if (i >= 0) of(i).parts.push(f.part); }
  const list = [...groups.values()], main = list.reduce((m, q) => (q.parts.length > (m ? m.parts.length : 0) ? q : m), null);
  if (main) for (const q of list) if (q !== main) {
    for (const p of q.pickups) loose.push({ kind: 'pickup', id: p.id, label: PICKUPS[p.type].label });
    for (const c of q.parts) loose.push({ kind: 'part', id: c.id, label: partType(c).word });
  }
  return { groups: list, main, loose };
}
// Routs in the top that a plate should hide: what of them shows past the plates (and the pickups' own rings are left out).
export function uncovered(design, g) {
  const out = [];
  if (!g.plates.length) return out;
  const flat = g.plates.filter((p) => !p.float), cover = union(flat.map((p) => p.outer)); if (!flat.length) return out; // (a floating one covers nothing)
  for (const c of g.cuts) {
    if (c.side !== 'top' || !(c.kind === 'cavity' || c.kind === 'channel')) continue;
    const under = regionArea(intersect(c.poly, cover)); if (under < 1) continue;
    const seen = difference(c.poly, cover), area = regionArea(seen);
    const plate = flat.find((p) => regionArea(intersect(c.poly, p.outer)) > 1);
    if (area > 0.05) out.push({ cut: c, plate, area, at: seen[0].outer[0] }); else out.push({ cut: c, plate, area: 0, lip: Math.min(...cover.map((e) => minDistPolys(c.poly, e.outer).d)) });
  }
  return out;
}

export function defaultFollow(plateId, id, name, thickness) {
  return { id, name, side: plateId ? 'top' : 'back', shape: 'follow', follow: plateId || 'body', deepest: !!plateId, ...FOLLOW_START, x: 0, y: 0, w: 62, h: 118, angle: 0, depth: thickness, cover: false, ledge: LEDGE_START, coverDepth: COVER_THICK_START, lid: { ...LID_START }, within: null, ...UNDER_START };
}
// Lines and arcs that meet end to end (how many drawing programs write a closed shape) joined into closed loops.
export function joinLines(polys, near = 0.05) {
  const done = polys.filter((p) => p.closed), open = polys.filter((p) => !p.closed && p.pts.length > 1).map((p) => p.pts.slice());
  const same = (a, b) => Math.hypot(a.x - b.x, a.y - b.y) <= near;
  while (open.length) {
    let run = open.pop(), grew = true;
    while (grew && !same(run[0], run[run.length - 1])) {
      grew = false;
      for (let i = 0; i < open.length; i++) {
        const q = open[i], end = run[run.length - 1];
        const next = same(q[0], end) ? q : same(q[q.length - 1], end) ? q.slice().reverse() : null;
        if (next) { run = [...run, ...next.slice(1)]; open.splice(i, 1); grew = true; break; }
      }
    }
    if (run.length > 3 && same(run[0], run[run.length - 1])) done.push({ closed: true, pts: run.slice(0, -1) }); else done.push({ closed: false, pts: run });
  }
  return done;
}
// Removing a plate leaves its parts on the guitar, mounted in the wood; a rout that followed or filled it goes with it.
export function removePlate(d, id) {
  return { ...d, plates: d.plates.filter((p) => p.id !== id), controls: d.controls.map((c) => (c.mount === id ? { ...c, mount: null } : c)), cavities: d.cavities.filter((c) => !(c.shape === 'follow' && c.follow === id) && !(c.shape === 'under' && (c.within === id || (c.within === 'all' && d.plates.length < 2)))).map((c) => (c.within === id ? { ...c, within: null } : c)) };
}
// Moving a rout. One that follows its parts is moved by moving what it follows: the plate, or the parts themselves.
export function moveCavity(d, id, dx, dy) {
  const c = d.cavities.find((q) => q.id === id); if (!c) return d;
  if (c.shape === 'follow') return c.follow === 'body' ? { ...d, controls: d.controls.map((q) => (q.mount ? q : { ...q, x: q.x + dx, y: q.y + dy })) } : movePlate(d, c.follow, dx, dy);
  if (c.shape === 'under') return c.within === 'all' ? d.plates.reduce((n, p) => movePlate(n, p.id, dx, dy), d) : movePlate(d, c.within, dx, dy);
  return { ...d, cavities: d.cavities.map((q) => (q.id === id ? { ...q, x: q.x + dx, y: q.y + dy } : q)) };
}
// A part dragged close to an empty hole of its plate drops into it.
export function snapToHole(d, c, x, y, near = 3) {
  const p = c.mount && d.plates.find((q) => q.id === c.mount); if (!p) return { x, y };
  let best = null;
  for (const h of p.holes) { const s = place([h], p.x, p.y, p.angle || 0)[0], far = Math.hypot(s.x - x, s.y - y); if (far < near && (!best || far < best.far)) best = { x: s.x, y: s.y, far }; }
  return best ? { x: best.x, y: best.y } : { x, y };
}
