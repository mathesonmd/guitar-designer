// Bevel sections: stretches of the body's edge with a bevel of their own (`design.body.bevelSections`).
//
// The owner, 26 December 2026: "where we need some more flexibility is around the cutaways. Oftentimes, those can be
// deeper than the bevels on other parts of the body. Or they need to be modeled just completely separately. We need a
// solution for multiple sections of bevels, some going deeper, some going shallower, period."
//
// A section runs along the edge from `a` to `b`, counterclockwise as the drawing is seen, with a width, a depth at the
// body's edge, a roll, and a `taper`: how far each end takes to come in. It joins the rest one of two ways:
//   'blend'  the bevel around the top edge itself changes to the section's width, depth and roll along that stretch and
//            back again. One surface, no crease. It can be deeper or shallower.
//   'own'    a separate cut, laid over whatever else is there: the deeper of the two is what is left, and they meet in a
//            crease. Its inner line can be drawn (`line`): an open line whose two ends lie on the body's edge.
// With the bevel around the top edge switched off every section is a cut of its own.
//
// A section with `side: 'back'` is cut into the back edge (backside.js).
//
// Nothing here makes a surface: a section becomes a stretch of numbers, or a line, and edgebevel.js builds it the same
// way it builds the bevel all the way round, so both solids agree on it.
import { segmentsOf } from '../core/path.js';
import { rollAsCut } from './profile.js';
import { cubicAt } from '../core/bezier.js';
import { signedArea } from '../core/poly.js';
import { ruler, cutAt, fitLine } from './bevelline.js';
import { BEVEL_SECTION_START } from '../data/parts.js';

const mod = (v, m) => ((v % m) + m) % m;
const flip = (q) => ({ ...q, x: -q.x, ...(q.ix !== undefined ? { ix: -q.ix, ox: -q.ox } : {}) });
const turned = (nodes) => nodes.slice().reverse().map((n) => ({ ...n, ix: n.ox, iy: n.oy, ox: n.ix, oy: n.iy }));
// the place on the curve itself, a length `s` along it (the ruler's own points are joined by straight lines)
const onEdge = (own, A, s) => { const { seg, t } = A.at(s), q = segmentsOf(own, true)[seg]; return cubicAt(q.p0, q.p1, q.p2, q.p3, t); };
export const LEAST_LENGTH = 15; // a section is never shorter than this along the edge

export const makeSection = (id, name, a, b, patch = {}) => ({ id, name, on: true, a, b, ...BEVEL_SECTION_START, roll: 0, join: 'blend', both: true, side: 'top', line: null, ...patch });

// The sections as saved, with anything missing filled in and anything unusable left out.
export function cleanSections(raw) {
  const spot = (p) => p && Number.isFinite(p.x) && Number.isFinite(p.y), num = (v, d) => (Number.isFinite(v) && v >= 0 ? v : d), S = BEVEL_SECTION_START;
  return (Array.isArray(raw) ? raw : []).filter((s) => s && !s.heel && spot(s.a) && spot(s.b)).map(({ cut, ...s }, i) => ({
    ...makeSection(s.id || `bs${i}`, String(s.name || 'Bevel section'), s.a, s.b), ...s,
    width: num(s.width, S.width), drop: num(s.drop, S.drop), taper: num(s.taper, S.taper), roll: Math.min(1, num(s.roll, 0)), join: s.join === 'own' ? 'own' : 'blend', side: s.side === 'back' ? 'back' : 'top',
    line: s.line && Array.isArray(s.line.nodes) && s.line.nodes.length > 1 && s.line.nodes.every(spot) ? { nodes: s.line.nodes.map(({ cut, ...n }) => (goodCut(cut) ? { ...n, cut } : n)) } : null,
    ...(goodCut(cut) ? { cut } : {}),
  }));
}

const goodCut = (c) => Array.isArray(c) && c.length === 4 && c.every(Number.isFinite);

// The sections as they are cut, each { id, sec, twin, a, b, line }: a mirrored body cuts one on both sides when asked to.
// `blended`: the ones that change the bevel around the top edge; the others are cuts of their own.
export function sectionsOf(design) {
  const all = (design.body.bevelSections || []).filter((s) => s.on !== false && s.side !== 'back'), main = !!(design.body.edgeBevel && design.body.edgeBevel.on);
  const each = all.flatMap((s) => {
    const nodes = s.line && s.join === 'own' ? s.line.nodes : null, one = { id: s.id, sec: s, twin: false, a: nodes ? nodes[0] : s.a, b: nodes ? nodes[nodes.length - 1] : s.b, line: nodes };
    return (design.outline.symmetric || design.outline.mirrored) && s.both ? [one, { ...one, twin: true, a: flip(one.b), b: flip(one.a), line: nodes ? turned(nodes.map(flip)) : null }] : [one];
  });
  return { blended: each.filter((s) => main && s.sec.join === 'blend'), own: each.filter((s) => !main || s.sec.join === 'own') };
}

// The sections to keep when mirroring the body is switched on or off: switched off, a section cut on both sides becomes two.
export function unmirrored(design, on) {
  const all = design.body.bevelSections || []; if (on || !design.outline.symmetric) return all;
  return all.flatMap((s) => (s.both ? [s, { ...s, id: `${s.id}m`, name: `${s.name}, other side`, a: flip(s.b), b: flip(s.a), line: s.line ? { nodes: turned(s.line.nodes.map(flip)) } : null }] : [s]));
}

// Where a section lies along a closed chain of nodes: { from, len } in the chain's own direction. `A`: its ruler.
const ways = (A, ccw, st) => { const a = A.nearest(ccw ? st.a : st.b).s, b = A.nearest(ccw ? st.b : st.a).s; return { from: a, len: mod(b - a, A.total) }; };
const ease = (t) => { const u = Math.max(0, Math.min(1, t)); return u * u * (3 - 2 * u); };

// Points added along the paired chains (`inner` can be null) where the sections begin, end, and come in; and for each
// point of the result, how much of each section applies there. Returns { outer, inner, weights: [[w per node]], spans }.
export function placeStretches(outer, inner, sections) {
  const A = ruler(outer), ccw = signedArea(outer) > 0, S = A.total;
  const spots = sections.map((st) => { const w = ways(A, ccw, st), len = Math.max(LEAST_LENGTH, w.len); return { ...w, len, taper: Math.max(0.5, Math.min(st.sec.taper || 0, len / 2 - 0.25)) }; });
  const want = [];
  for (const p of spots) {
    const K = Math.max(1, Math.ceil(p.taper / 7));
    for (let k = 0; k <= K; k++) want.push(mod(p.from + (p.taper * k) / K, S), mod(p.from + p.len - (p.taper * k) / K, S));
  }
  const list = A.node.map((s, node) => ({ s, node }));
  const add = (s, room) => { if (list.every((q) => { const d = Math.abs(q.s - s); return Math.min(d, S - d) > room; })) list.push({ s }); };
  for (const p of spots) { add(mod(p.from, S), 0.4); add(mod(p.from + p.len, S), 0.4); } // the ends exactly; the rest only where there is room
  for (const s of want) add(s, 2);
  list.sort((p, q) => p.s - q.s);
  const places = list.map((p) => (p.node !== undefined ? { node: p.node } : A.at(p.s)));
  const between = places.map((p) => (p.node !== undefined ? null : p));
  const weights = spots.map((p) => list.map((q) => { const d = mod(q.s - p.from + 0.01, S) - 0.01; return d > p.len ? 0 : Math.min(ease(d / p.taper), ease((p.len - d) / p.taper)); }));
  return { outer: cutAt(outer, places), inner: inner ? cutAt(inner, places) : null, weights, between, at: list.map((q) => q.s), spans: spots, total: S };
}

// The closed inner line of a section whose own line is drawn: that line from edge to edge, then the body's edge itself
// the rest of the way round, seated on it so that nothing is cut there (bevelline.js).
export function closedLine(own, line) {
  const ccw = signedArea(own) > 0, nodes = ccw ? line : turned(line), A = ruler(own), S = A.total;
  const a = A.nearest(nodes[0]).s, b = A.nearest(nodes[nodes.length - 1]).s;
  if (mod(b - a, S) < 2 || mod(a - b, S) < 2) return null;
  let chain = own.map((n) => ({ ...n }));
  const list = A.node.map((s, node) => ({ s, node })), near = (s) => list.find((q) => { const d = Math.abs(q.s - s); return Math.min(d, S - d) < 0.4; });
  for (const s of [a, b]) if (!near(s)) list.push({ s });
  list.sort((p, q) => p.s - q.s);
  chain = cutAt(own, list.map((p) => (p.node !== undefined ? { node: p.node } : A.at(p.s))));
  const ia = list.indexOf(near(a)), ib = list.indexOf(near(b)), n = chain.length, rest = [];
  for (let i = (ib + 1) % n; i !== ia; i = (i + 1) % n) rest.push({ ...chain[i], seat: true, bd: 0 });
  const A0 = chain[ia], B0 = chain[ib], seat = { seat: true, bd: 0, k: 'c' };
  const first = { ...nodes[0], ...seat, x: A0.x, y: A0.y, ix: A0.ix, iy: A0.iy }, last = { ...nodes[nodes.length - 1], ...seat, x: B0.x, y: B0.y, ox: B0.ox, oy: B0.oy };
  return { symmetric: false, nodes: [first, ...nodes.slice(1, -1).map(({ seat: _, ...q }) => q), last, ...rest] };
}

// A section's inner line as points to drag, taken from the surface its numbers give (`made`: what edgebevel.js returns
// for that section alone). The line leaves the edge at each end, is at its full width after the taper, and keeps a
// point beside each of the outline's own in between.
export function sectionLine(made) {
  const { inner, outer, weights, spans, at, total } = made, n = inner.length, w = weights[0], p = spans[0], along = (i) => mod(at[i] - p.from + 0.01, total);
  const closest = (d) => { let best = 0; for (let i = 0; i < n; i++) if (Math.abs(along(i) - d) < Math.abs(along(best) - d)) best = i; return best; };
  const ends = [closest(0), closest(p.taper), closest(p.len - p.taper), closest(p.len)];
  const idx = [...new Set(ends)];
  for (let i = 0; i < n; i++) if (outer[i].from >= 0 && w[i] > 0.99 && idx.every((j) => Math.abs(along(i) - along(j)) > 12)) idx.push(i);
  idx.sort((i, j) => along(i) - along(j));
  // (and one halfway along any stretch too long for one curve to follow closely)
  for (let k = idx.length - 1; k > 0; k--) if (along(idx[k]) - along(idx[k - 1]) > 40) { const m = closest((along(idx[k]) + along(idx[k - 1])) / 2); if (!idx.includes(m)) idx.splice(k, 0, m); }
  const nodes = fitLine(inner, idx, false).map((q, k) => ({ ...q, k: outer[idx[k]].k === 'c' && k && k < idx.length - 1 ? 'c' : 's', ...(k === 0 || k === idx.length - 1 ? { seat: true, bd: 0, k: 'c' } : {}) }));
  return { nodes: signedArea(outer) > 0 ? nodes : turned(nodes) };
}

// What a point added to a section's line between two others takes from them.
export function betweenPoints(sec, a, b, t) {
  const mix = (x, y) => x + (y - x) * t, solid = [a, b].filter((n) => !n.seat), depthOf = (n) => (n && n.bd !== undefined && !n.seat ? n.bd : sec.drop), cutOf = (n) => (n && n.cut) || sec.cut || rollAsCut(sec.roll);
  const own = solid.some((n) => n.cut) || sec.cut, d = solid.length === 2 ? mix(depthOf(a), depthOf(b)) : depthOf(solid[0]), ca = cutOf(a.seat ? b : a), cb = cutOf(b.seat ? a : b);
  return { bd: Math.round(d * 100) / 100, ...(own ? { cut: ca.map((v, k) => mix(v, cb[k])) } : {}) };
}

// A section's end moved to the place on the body's edge nearest `q`. Returns the section, unchanged when that would
// turn it round on itself. `own`: the outline's nodes all the way round.
export function moveEnd(own, sec, end, q) {
  const A = ruler(own), ccw = signedArea(own) > 0, S = A.total, s = A.nearest(q).s, spot = onEdge(own, A, s), r = (v) => Math.round(v * 1000) / 1000;
  const nodes = sec.line && sec.join === 'own' ? sec.line.nodes : null, a = nodes ? nodes[0] : sec.a, b = nodes ? nodes[nodes.length - 1] : sec.b;
  const other = A.nearest(end === 'a' ? b : a).s, was = A.nearest(end === 'a' ? a : b).s, len = (x) => mod((end === 'a' ? other - x : x - other) * (ccw ? 1 : -1), S);
  if (len(s) < LEAST_LENGTH || S - len(s) < LEAST_LENGTH || Math.abs(len(s) - len(was)) > S / 3) return sec;
  const to = { x: r(spot.x), y: r(spot.y) };
  if (!nodes) return { ...sec, [end]: to };
  const i = end === 'a' ? 0 : nodes.length - 1;
  return { ...sec, [end]: to, line: { nodes: nodes.map((n, k) => (k === i ? { ...n, ...to, seat: true, bd: 0 } : n)) } };
}

// Where the body's cutaways are, as stretches of edge ready for a section: from beside the neck pocket, round the inside
// of the cutaway, to short of the horn's tip. A side with no cutaway (the bass side of a T-style) is not in the list.
// Returns { treble: { a, b }, bass: { a, b } }.
export function cutaways(own, pocketHalf, heelY) {
  const pts = []; segmentsOf(own, true).forEach((s) => { for (let k = 0; k < 40; k++) pts.push(cubicAt(s.p0, s.p1, s.p2, s.p3, k / 40)); });
  if (signedArea(own) < 0) pts.reverse();
  const n = pts.length, out = {};
  for (const [key, side] of [['treble', 1], ['bass', -1]]) {
    // the place where the body's edge meets the neck pocket's side: the nearest point to it above the heel
    const x = side * pocketHalf; let start = -1, best = Infinity;
    pts.forEach((p, i) => { const d = Math.abs(p.x - x); if (p.y > heelY && d < best && d < 25) { best = d; start = i; } });
    if (start < 0) continue;
    // counterclockwise is away from the neck on the bass side, and toward it on the treble side
    const step = side > 0 ? -1 : 1, P = (k) => pts[mod(start + step * k, n)];
    let low = 0, tip = 0;
    for (let k = 1; k < n / 2; k++) { if (P(k).y < P(low).y && !tip) low = k; if (P(k).y > P(low).y + 4 && (!tip || P(k).y > P(tip).y)) tip = k; if (tip && P(k).y < P(tip).y - 4) break; if (P(k).y < heelY - 150) break; }
    // a real cutaway: well below the end of the body, or with a horn standing well above it (a T-style's bass shoulder is neither)
    if (!tip || !(P(0).y - P(low).y > 35 || P(tip).y - P(low).y > 22)) continue;
    let len = 0; const run = [0]; for (let k = 1; k <= tip; k++) { len += Math.hypot(P(k).x - P(k - 1).x, P(k).y - P(k - 1).y); run.push(len); }
    const pick = (d) => { const k = run.findIndex((v) => v >= d); return { x: Math.round(P(k).x * 100) / 100, y: Math.round(P(k).y * 100) / 100 }; };
    const near = pick(Math.min(6, len * 0.1)), far = pick(len * 0.88);
    out[key] = side > 0 ? { a: far, b: near } : { a: near, b: far };
  }
  return out;
}

// A stretch of the edge to start a section anywhere: `length` long, centered on the place nearest `q`.
export function stretchAt(own, q, length = 120) {
  const A = ruler(own), s = A.nearest(q).s, d = Math.min(length, A.total / 3) / 2, ccw = signedArea(own) > 0, r = (p) => ({ x: Math.round(p.x * 100) / 100, y: Math.round(p.y * 100) / 100 });
  const a = r(onEdge(own, A, s - d)), b = r(onEdge(own, A, s + d));
  return ccw ? { a, b } : { a: b, b: a };
}
