// The contour of the neck heel: the back of the body, carved away where the neck meets it so the hand reaches the highest
// frets.
//
// The owner, 26 December 2026, with a sketch: "you would draw one line (green) where the contour starts, which should default
// to the outside guitar profile and remain locked there. The second line would be where it finishes tapering into the back
// of the body (red) and the yellow lines would describe the curvature when seen from the side."
//
//   green   is the body's own outline between two places on it. It is never stored: `ends` says only how far along the edge
//           each place is from the neck, so whatever is done to the outline, green is the outline.
//   red     (`line`) is an open line across the back from one of those places to the other. Until it is first changed it is
//           worked out for the body on screen. One that no longer fits (it reaches the edge, or folds back on itself) is
//           eased toward the worked-out one only as far as it has to be, and is stored as it was drawn.
//   yellow  is a curve from red to green seen from the side (`cut`, profile.js) and the depth it reaches at green (`drop`).
//           One curve serves the whole heel, or it can be set apart at three places (`at`): in the treble cutaway, under the
//           middle of the neck, and in the bass cutaway.
//
// design.body.heel: { on, ends: { t, b } | null, line: { nodes } | null, drop, cut, at: { t, m, b } }. Lengths in mm.
// The surface is joined up from pairs of points, one on green and one on red, the way every bevel is (edgebevel.js), so both
// solids are built from one definition and the washers read their heights off the same surface. The pairs are chosen here so
// that the lines between them never cross and never leave the wood.
import { expandOutline, insertNode, segmentsOf } from '../core/path.js';
import { cubicAt } from '../core/bezier.js';
import { signedArea, pointInPoly } from '../core/poly.js';
import { ruler, cutAt } from './bevelline.js';
import { neckHalfAt } from './design.js';
import { safeCut } from './profile.js';
import { HEEL_START } from '../data/washers.js';

export const SPOTS = ['t', 'm', 'b']; // treble cutaway, under the neck, bass cutaway: the order green runs in
export const newHeel = () => ({ on: true, ends: null, line: null, drop: HEEL_START.drop, cut: HEEL_START.cut.slice(), at: {} });
export const heelOf = (design) => (design.body.heel && design.body.heel.on !== false ? design.body.heel : null);
// The depth and the curve at one of the three places: its own, or the one the whole heel has.
export const heelAt = (h, k) => ({ drop: h.drop, cut: h.cut, ...((k && h.at && h.at[k]) || {}) });

const goodCut = (c) => Array.isArray(c) && c.length === 4 && c.every(Number.isFinite), KEYS = ['x', 'y', 'ix', 'iy', 'ox', 'oy'];
// The heel as saved, with anything missing or unusable put right; null when there is none.
export function cleanHeel(raw) {
  if (!raw || typeof raw !== 'object') return null;
  const d = newHeel(), num = (v, was) => (Number.isFinite(v) && v >= 0 ? v : was), ns = raw.line && raw.line.nodes, at = {};
  for (const k of SPOTS) { const q = raw.at && raw.at[k]; if (q) at[k] = { drop: num(q.drop, num(raw.drop, d.drop)), cut: goodCut(q.cut) ? safeCut(q.cut) : goodCut(raw.cut) ? safeCut(raw.cut) : d.cut }; }
  return {
    on: raw.on !== false, drop: num(raw.drop, d.drop), cut: goodCut(raw.cut) ? safeCut(raw.cut) : d.cut, at,
    ends: raw.ends && Number.isFinite(raw.ends.t) && Number.isFinite(raw.ends.b) ? { t: raw.ends.t, b: raw.ends.b } : null,
    line: Array.isArray(ns) && ns.length > 2 && ns.every((n) => n && KEYS.every((k) => Number.isFinite(n[k]))) ? { nodes: ns } : null,
  };
}

const mod = (v, m) => ((v % m) + m) % m, hold = (v, a, b) => Math.max(a, Math.min(b, v)), ease = (t) => { const u = hold(t, 0, 1); return u * u * (3 - 2 * u); };
const turned = (nodes) => nodes.slice().reverse().map((n) => ({ ...n, ix: n.ox, iy: n.oy, ox: n.ix, oy: n.iy }));
const unit = (x, y) => { const l = Math.hypot(x, y) || 1; return { x: x / l, y: y / l }; };
const LEAST = 15; // an end is at least this far along the edge from the neck
const CLEAR = 3;  // red keeps at least this far inside the body's edge, less near its ends

// ---- green ----
// The outline counterclockwise, its ruler, and where along it the neck leaves the body on each side (measuring from the
// middle of the neck outward), with how far each end lies from there. Null when the body's edge does not cross the neck.
function edgeOf(design) {
  const raw = expandOutline(design.outline), ccw = signedArea(raw) > 0, own = ccw ? raw : turned(raw), A = ruler(own), S = A.total, neck = design.neck, heelY = neck.scale - neck.nutToHeel, P = A.pts, n = P.length;
  let mid = null; // where the edge crosses the centerline above the end of the heel
  for (let i = 0; i < n; i++) { const p = P[i], q = P[(i + 1) % n]; if (p.x > 0 && q.x <= 0) { const y = p.y + ((q.y - p.y) * p.x) / (p.x - q.x); if (y > heelY + 20 && (!mid || y > mid.y)) mid = { y, s: A.nearest({ x: 0, y }).s }; } }
  if (!mid) return null;
  const side = (way) => { // way: 1 toward the bass side, -1 toward the treble side
    const at = (d) => A.point(mid.s + way * d); let near = 0;
    while (near < 60) { const p = at(near); if (Math.abs(p.x) > neckHalfAt(neck, p.y) - 2.5 || p.y < mid.y - 45) break; near += 0.5; }
    let low = near, tip = 0; for (let d = near; d < S * 0.4; d += 1) { const y = at(d).y; if (!tip && y < at(low).y) low = d; if (y > at(low).y + 4 && (!tip || y > at(tip).y)) tip = d; if (tip && y < at(tip).y - 4) break; if (y < heelY - 150) break; }
    const cutaway = !!tip && (at(tip).y - at(low).y > 22 || mid.y - at(low).y > 35), far = cutaway ? low + (tip - low) * HEEL_START.up : near + HEEL_START.beside;
    return { near, low: cutaway ? low : null, first: far - near };
  };
  return { raw, ccw, own, A, S, mid, t: side(-1), b: side(1), heelY };
}
const span = (E, h) => { const most = E.S * 0.3, len = (k) => hold(h.ends ? h.ends[k] : E[k].first, LEAST, most); return { from: E.mid.s - E.t.near - len('t'), to: E.mid.s + E.b.near + len('b'), len }; };

// ---- red ----
const heading = (E, s) => { const p = E.A.point(s - 1), q = E.A.point(s + 1); return unit(q.x - p.x, q.y - p.y); };
// The line worked out for this body: one curve from end to end, below everything green reaches. `deeper` moves it farther in.
function ownLine(E, from, to, low, deeper) {
  const a = E.A.point(from), b = E.A.point(to), m = { x: hold((a.x + b.x) / 2, -20, 20), y: Math.min(low - HEEL_START.below, E.mid.y - HEEL_START.reach) - deeper };
  // it leaves each end into the wood, never along the edge
  const leave = (p, s, way) => {
    const t = heading(E, s), tx = t.x * way, ty = t.y * way, nx = -t.y, ny = t.x, d = unit((m.x - p.x) * 0.45, m.y - p.y); // (n: into the wood)
    const ang = hold(Math.atan2(d.x * nx + d.y * ny, d.x * tx + d.y * ty), 0.5, 2.4), l = Math.hypot(m.x - p.x, m.y - p.y) * 0.45, c = Math.cos(ang) * l, q = Math.sin(ang) * l;
    return { x: tx * c + nx * q, y: ty * c + ny * q };
  };
  const u = leave(a, from, 1), v = leave(b, to, -1), half = (p) => Math.abs(p.x - m.x) * 0.52;
  return [{ ...a, ix: 0, iy: 0, ox: u.x, oy: u.y, k: 'c' }, { ...m, ix: half(a), iy: 0, ox: -half(b), oy: 0, k: 's' }, { ...b, ix: v.x, iy: v.y, ox: 0, oy: 0, k: 'c' }];
}
// The drawn line put between the ends as they are now, eased a fraction `f` of the way toward the worked-out one.
function eased(drawn, own, a, b, f) {
  const nodes = drawn.map((n, i) => (i === 0 ? { ...n, x: a.x, y: a.y, ix: 0, iy: 0 } : i === drawn.length - 1 ? { ...n, x: b.x, y: b.y, ox: 0, oy: 0 } : { ...n })); if (!f) return nodes;
  const B = ruler(nodes), O = ruler(own), L = B.node[nodes.length - 1], LO = O.node[own.length - 1], mix = (p, q) => p + (q - p) * f;
  return nodes.map((n, i) => {
    const s = (B.node[i] / L) * LO, p = O.point(s), q0 = O.point(Math.max(0, s - 1)), q1 = O.point(Math.min(LO, s + 1)), u = unit(q1.x - q0.x, q1.y - q0.y), li = Math.hypot(n.ix, n.iy), lo = Math.hypot(n.ox, n.oy);
    return { ...n, x: mix(n.x, p.x), y: mix(n.y, p.y), ix: mix(n.ix, -u.x * li), iy: mix(n.iy, -u.y * li), ox: mix(n.ox, u.x * lo), oy: mix(n.oy, u.y * lo) };
  });
}

// ---- pairing them ----
const STEP = 3, POWER = 5;
// Which place on red goes with each place on green: { s: [along green], r: [along red] }, or null when there is no way to
// join them without two joining lines crossing or one leaving the wood.
function matched(E, from, to, B, Lr, poly) {
  const Lg = to - from, G = Math.ceil(Lg / STEP), R = Math.max(24, Math.ceil(Lr / STEP)), g = Array.from({ length: G + 1 }, (_, i) => E.A.point(from + (Lg * i) / G)), r = Array.from({ length: R + 1 }, (_, j) => B.point(Math.min((Lr * j) / R, Lr - 1e-6)));
  for (let j = 1; j < R; j++) { const room = Math.min(CLEAR, 0.18 * Math.min(j, R - j) * (Lr / R)); if (!pointInPoly(r[j], poly) || E.A.nearest(r[j]).d < room) return null; }
  // red must not cross or double back on itself
  for (let i = 0; i < R; i++) for (let j = i + 2; j < R; j++) if (crossed(r[i], r[i + 1], r[j], r[j + 1])) return null;
  // green place i sees the place q when the line between them does not cross green on the way
  const chain = g.map((_, i) => i).filter((i) => i % 3 === 0 || i === G), sees = (i, q) => { const p = g[i]; for (let c = 1; c < chain.length; c++) { const a = chain[c - 1], b = chain[c]; if (a <= i + 1 && b >= i - 1) continue; if (crossed(p, q, g[a], g[b])) return false; } return true; };
  // the four-sided piece of surface between two joining lines, p to q on red, does not turn over
  const side = (a, b, c) => (b.x - a.x) * (c.y - a.y) - (b.y - a.y) * (c.x - a.x), TIGHT = -0.02;
  const sound = (i, p, q) => (i === 1 || side(g[i - 1], g[i], p) > TIGHT) && (i === G || side(g[i - 1], g[i], q) > TIGHT) && (i === 1 || side(q, p, g[i - 1]) > TIGHT) && (i === G || side(q, p, g[i]) > TIGHT);
  // the share of red each step of green should take: more where green runs across the neck, less where it runs along it
  const want = g.map((p, i) => (i ? Math.abs(p.x - g[i - 1].x) + 0.35 * Math.hypot(p.x - g[i - 1].x, p.y - g[i - 1].y) : 0)), all = want.reduce((q, v) => q + v, 0), share = want.map((v) => (v / all) * R);
  const cost = Array.from({ length: G + 1 }, () => new Float64Array(R + 1).fill(Infinity)), came = Array.from({ length: G + 1 }, () => new Int16Array(R + 1)); cost[0][0] = 0;
  for (let i = 1; i <= G; i++) for (let j = i === G ? R : 0; j <= R; j++) {
    let best = Infinity, k0 = 0; for (let k = 0; k <= Math.min(j, POWER); k++) { const c = cost[i - 1][j - k] + 1.5 * (k - share[i]) ** 2; if (c < best && sound(i, r[j - k], r[j])) { best = c; k0 = k; } }
    if (best === Infinity) continue; const dx = g[i].x - r[j].x, dy = g[i].y - r[j].y, line = 0.012 * dx * dx + 0.002 * dy * dy; if (i < G && !sees(i, r[j])) continue; cost[i][j] = best + line; came[i][j] = k0;
  }
  if (cost[G][R] === Infinity) return null;
  let v = Array(G + 1); for (let i = G, j = R; i >= 0; i--) { v[i] = j; j -= came[i][j]; }
  const at = (j) => B.point(Math.min((Lr * j) / R, Lr - 1e-6)), least = 0.1 * (R / G);
  // smoothed out along the line, wherever that keeps every piece sound and always a little forward from one to the next
  for (let pass = 0; pass < 40; pass++) for (let i = 1 + (pass % 2); i < G; i += 2) {
    const a = v[i - 1], b = v[i + 1], to = hold((a + 2 * v[i] + b) / 4, a + Math.min(least, (b - a) / 3), b - Math.min(least, (b - a) / 3)), q = at(to);
    if (sees(i, q) && sound(i, at(a), q) && sound(i + 1, q, at(b))) v[i] = to;
  }
  for (let i = 1; i <= G; i++) if (v[i] - v[i - 1] < 1e-3) return null;
  return { s: v.map((_, i) => (Lg * i) / G), r: v.map((q) => (q / R) * Lr), g };
}
const crossed = (a, b, c, d) => { const o = (p, q, r) => (q.x - p.x) * (r.y - p.y) - (q.y - p.y) * (r.x - p.x); return o(a, b, c) * o(a, b, d) < 0 && o(c, d, a) * o(c, d, b) < 0; };
const read = (X, Y, x) => { let lo = 0, hi = X.length - 1; while (hi - lo > 1) { const m = (lo + hi) >> 1; if (X[m] <= x) lo = m; else hi = m; } return Y[lo] + ((Y[hi] - Y[lo]) * (x - X[lo])) / Math.max(1e-9, X[hi] - X[lo]); };

// ---- the heel, worked out ----
const KEPT = new Map();
// Null when the heel is plain. Otherwise { why } when it cannot be shaped ('neck': the body's edge does not cross the neck;
// 'room': no line fits between the two ends), or everything that draws and builds it:
//   ends    the two places on the outline, treble first          red     the red line's nodes, treble first
//   given   red is as drawn (or as worked out), not eased        spots   { t, m, b }: which pair each of the three places is
//   outer, inner, widths, depth, cuts    pairs all the way round the body, in the outline's own direction, for edgebevel.js
export function buildHeel(design) {
  const h = heelOf(design); if (!h) return null;
  const n = design.neck, key = JSON.stringify([design.outline, h, n.scale, n.nutToHeel, n.nutWidth, n.heelWidth]); if (KEPT.has(key)) return KEPT.get(key);
  let made = work(design, h);
  // (an outline changed so much that nothing fits between the ends: the nearest thing that does, with the ends drawn in)
  if (made.why === 'room') for (const f of [0.75, 0.5, 0.3]) { const less = work(design, { ...h, line: null, ends: { t: made.len.t * f, b: made.len.b * f } }); if (!less.why) { made = Object.assign(less, { given: false }); break; } }
  if (!made.why) Object.defineProperty(made, 'toJSON', { value: () => key });
  KEPT.set(key, made); if (KEPT.size > 24) KEPT.delete(KEPT.keys().next().value); return made;
}
function work(design, h) {
  const E = edgeOf(design); if (!E) return { why: 'neck' };
  const { from, to, len } = span(E, h), Lg = to - from, poly = E.A.pts.filter((_, i) => i % 4 === 0), ends = { t: E.A.point(from), b: E.A.point(to) };
  let low = Infinity; for (let s = from; s <= to; s += 1) low = Math.min(low, E.A.point(s).y);
  const fits = (nodes) => { const B = ruler(nodes), Lr = B.node[nodes.length - 1], m = Lr > 10 ? matched(E, from, to, B, Lr, poly) : null; return m && { nodes, B, Lr, m }; };
  let own = null, got = null; const first = () => { if (!own) for (const deeper of [0, 8, 16, 28, 42, -8, -14]) { own = fits(ownLine(E, from, to, low, deeper)); if (own) break; } return own; };
  if (h.line) { const [a, b] = [ends.t, ends.b], base = first(); for (const f of base ? [0, 0.15, 0.3, 0.45, 0.6, 0.8] : [0]) { got = fits(eased(h.line.nodes, base ? base.nodes : h.line.nodes, a, b, f)); if (got) { got.given = f === 0; break; } } }
  if (!got) { got = first(); if (!got) return { why: 'room', ends, len: { t: len('t'), b: len('b') } }; got.given = !h.line; }
  const { nodes: red, B, Lr, m } = got;

  // the places both curves need a pair at: every point of the outline and of red, the three yellow places, and more between
  const lenOf = (k) => (k === 't' ? E.mid.s - E.t[k === 't' && E.t.low !== null ? 'low' : 'near'] : E.mid.s + E.b[E.b.low !== null ? 'low' : 'near']) - from;
  const raw = { t: E.t.low !== null ? lenOf('t') : (Lg / 2) * 0.45, m: E.mid.s - from, b: E.b.low !== null ? lenOf('b') : Lg - (Lg / 2) * 0.45 }, at = {}; // (kept apart, and off the ends)
  at.m = hold(raw.m, Lg * 0.3, Lg * 0.7); at.t = hold(raw.t, Math.min(12, at.m / 3), at.m - 12); at.b = hold(raw.b, at.m + 12, Lg - Math.min(12, (Lg - at.m) / 3));
  const list = [{ s: 0, r: 0, red: 0, first: true }, { s: Lg, r: Lr, red: red.length - 1, last: true }], near = (s, d) => list.find((q) => Math.abs(q.s - s) < d);
  E.A.node.forEach((v, node) => { const s = mod(v - from, E.S); if (s > Lg + 0.4 && s < E.S - 0.4) return; const q = s > Lg + 0.4 ? list[0] : near(s, 0.4); if (q) { if (q.node === undefined) q.node = node; } else list.push({ s, r: read(m.s, m.r, s), node }); });
  red.forEach((_, i) => { if (!i || i === red.length - 1) return; const r = B.node[i], s = read(m.r, m.s, r), q = list.filter((p) => p.red === undefined && !p.first && !p.last).sort((x, y) => Math.abs(x.s - s) - Math.abs(y.s - s))[0]; if (q && Math.abs(q.s - s) < 1.5) { q.r = r; q.red = i; } else list.push({ s, r, red: i }); });
  for (const k of SPOTS) { const q = near(at[k], 2); if (q && !q.first && !q.last) q.spot = k; else list.push({ s: at[k], r: read(m.s, m.r, at[k]), spot: k }); }
  list.sort((p, q) => p.s - q.s);
  for (let i = list.length - 1; i > 0; i--) { const p = list[i - 1], q = list[i], K = Math.ceil(Math.max(q.s - p.s, q.r - p.r) / 13); for (let k = K - 1; k > 0; k--) { const s = p.s + ((q.s - p.s) * k) / K; list.splice(i, 0, { s, r: read(m.s, m.r, s) }); } }
  for (let i = 1; i < list.length; i++) if (list[i].red === undefined) list[i].r = Math.max(list[i].r, list[i - 1].r + 0.02); // (a red point met a little off its own place)
  for (let i = list.length - 2; i > 0; i--) if (list[i].red === undefined) list[i].r = Math.min(list[i].r, list[i + 1].r - 0.02);
  if (list.some((q, i) => i && q.r <= list[i - 1].r)) return { why: 'room', ends, len: { t: len('t'), b: len('b') } };

  // green and the rest of the outline round from it; red, then the outline itself again where nothing is carved
  const rest = []; E.A.node.map((v, node) => ({ s: mod(v - from, E.S), node })).filter((q) => q.s > Lg + 0.4 && q.s < E.S - 0.4).sort((p, q) => p.s - q.s).concat({ s: E.S, end: true }).reduce((was, q) => { // (with more points along its long sides, so that a line drawn beside it keeps beside it)
    const K = Math.ceil((q.s - was) / 28); for (let k = 1; k < K; k++) rest.push({ s: was + ((q.s - was) * k) / K }); if (!q.end) rest.push(q); return q.s;
  }, Lg);
  let outer = cutAt(E.own, [...list, ...rest].map((q) => (q.node !== undefined ? { node: q.node } : E.A.at(from + q.s))));
  const line = cutAt(red, list.map((q) => (q.red !== undefined ? { node: q.red } : B.at(q.r)))), N = outer.length, z = list.length - 1;
  let inner = outer.map((o, i) => (i > z ? { ...o } : i === 0 ? { ...line[0], x: o.x, y: o.y, ix: o.ix, iy: o.iy } : i === z ? { ...line[z], x: o.x, y: o.y, ox: o.ox, oy: o.oy } : line[i]));
  // yellow: the depth at green and the curve down to it, from the three places, running out to nothing at the two ends
  const V = SPOTS.map((k) => heelAt(h, k)), X = SPOTS.map((k) => at[k]), over = (s, f) => { const i = s < X[1] ? 0 : 1, t = ease((s - X[i]) / (X[i + 1] - X[i])); return f(V[i]) + (f(V[i + 1]) - f(V[i])) * t; };
  const run = [Math.min(HEEL_START.taper, X[0]), Math.min(HEEL_START.taper, Lg - X[2])];
  let depth = outer.map((_, i) => (i > z ? 0 : over(list[i].s, (v) => v.drop) * ease(list[i].s / run[0]) * ease((Lg - list[i].s) / run[1])));
  let spot = outer.map((_, i) => (i <= z && list[i].spot) || null), widths = outer.map((o, i) => (i > z ? 0 : Math.hypot(inner[i].x - o.x, inner[i].y - o.y)));
  if (!E.ccw) { outer = turned(outer); inner = turned(inner); depth.reverse(); spot.reverse(); widths.reverse(); }
  return { ends, red, given: got.given, len: { t: len('t'), b: len('b') }, outer: outer.map((q) => ({ ...q, from: -1 })), inner, widths, depth, spot, spots: Object.fromEntries(SPOTS.map((k) => [k, spot.indexOf(k)])), green: m.g,
    // for the surface itself (heelfield.js): both lines as points, each with how far along green it belongs, and the depth and curve there
    body: poly, rim: Array.from({ length: Math.ceil(Lg) + 1 }, (_, i, _a, v = (Lg * i) / Math.ceil(Lg)) => ({ ...E.A.point(from + v), s: v })), foot: Array.from({ length: Math.ceil(Lr) + 1 }, (_, i, _a, r = Math.min((Lr * i) / Math.ceil(Lr), Lr - 1e-6)) => ({ ...B.point(r), s: read(m.r, m.s, r) })), Lg, at,
    dropAt: (v) => over(v, (q) => q.drop) * ease(v / run[0]) * ease((Lg - v) / run[1]), cutAt: (v) => safeCut([0, 1, 2, 3].map((q) => over(v, (w) => w.cut[q]))), pairs: Object.fromEntries(SPOTS.map((k) => [k, { a: B.point(read(m.s, m.r, at[k])), o: E.A.point(from + at[k]) }])) };
}

// ---- changes ----
const put = (design, patch) => ({ ...design, body: { ...design.body, heel: { ...design.body.heel, ...patch } } }), r2 = (v) => Math.round(v * 100) / 100, tidy = (n) => ({ ...n, ...Object.fromEntries(KEYS.map((k) => [k, r2(n[k])])) });
// Whether the heel comes out just as it is asked for.
const asGiven = (d) => { const m = buildHeel(d); return !!m && !m.why && m.given; };
// The red line changed to `nodes`, or as far toward it as it can go and still be cut: it stops, it never tangles.
export function setRed(design, nodes) {
  const now = buildHeel(design); if (!now || now.why) return design;
  const was = now.red, to = nodes.map(tidy), next = (f) => put(design, { line: { nodes: f === 1 || to.length !== was.length ? to : to.map((n, i) => tidy(Object.fromEntries(Object.entries(n).map(([k, v]) => [k, KEYS.includes(k) ? was[i][k] + (v - was[i][k]) * f : v])))) } });
  if (asGiven(next(1))) return next(1); if (to.length !== was.length) return design;
  let lo = 0, hi = 1, best = design; for (let k = 0; k < 5; k++) { const m = (lo + hi) / 2, d = next(m); if (asGiven(d)) { lo = m; best = d; } else hi = m; } return best;
}
// One of the two ends (`k`: 't' or 'b') slid along the outline to the place nearest `q`.
export function slideEnd(design, k, q) {
  const now = buildHeel(design), E = edgeOf(design), h = heelOf(design); if (!E || !now || !now.len) return design;
  const s = E.A.nearest(q).s, far = mod(k === 't' ? E.mid.s - s : s - E.mid.s, E.S); if (far > E.S / 2) return design;
  const was = now.len[k], to = hold(far - E[k].near, LEAST, E.S * 0.3); if (Math.abs(to - was) > E.S / 5) return design;
  // (a red line that was fitted here stays fitted as its end slides)
  const next = (v) => put(design, { ends: { ...now.len, [k]: r2(v) }, ...(h.line ? { line: { nodes: now.red.map(tidy) } } : {}) }), fine = (d) => { const m = buildHeel(d); return m && !m.why && (!h.line || m.given); };
  for (const f of [1, 0.6, 0.3, 0.1]) { const d = next(was + (to - was) * f); if (fine(d)) return d; } return design;
}
export const setYellow = (design, k, patch) => { const h = design.body.heel; return put(design, k ? { at: { ...h.at, [k]: { drop: heelAt(h, k).drop, cut: heelAt(h, k).cut, ...patch } } } : { ...patch, at: {} }); };

// ---- the end of the body under the neck ----
// The body can end square across the neck or in a round lobe under it, as in the owner's sketch. The lobe is part of the
// body's outline, points and all, so there is only ever one outline for green to lie on. The neck pocket runs out through it,
// so what is left of it is the wood under the neck.
//
// The outline's own point where it meets one side of the neck, or one added there: { nodes, i }, or null.
function besideNeck(nodes, side, neck, closed) {
  const floor = neck.scale - neck.nutToHeel + 25, off = (n) => side * n.x - neckHalfAt(neck, n.y); let best = -1;
  nodes.forEach((n, i) => { if (side * n.x > 0 && n.y > floor && Math.abs(off(n)) < 4.5 && (best < 0 || n.y > nodes[best].y)) best = i; });
  if (best >= 0) return { nodes, i: best };
  let hit = null; segmentsOf(nodes, closed).forEach((s, seg) => { let was = cubicAt(s.p0, s.p1, s.p2, s.p3, 0); for (let k = 1; k <= 60; k++) { const p = cubicAt(s.p0, s.p1, s.p2, s.p3, k / 60); if (off(was) * off(p) <= 0 && p.y > floor && side * p.x > 0 && (!hit || p.y > hit.y)) hit = { y: p.y, seg, t: hold((k - off(p) / (off(p) - off(was) || 1)) / 60, 0.01, 0.99) }; was = p; } });
  if (!hit) return null; const made = insertNode(nodes, hit.seg, hit.t, closed); return { nodes: made.nodes, i: made.index };
}
const LOBE = 0.5523; // the handle that draws a quarter of a circle, for a radius of 1
// A point beside the neck turned so that the outline sweeps round into the lobe through it without a corner (`into`: the
// handle on the lobe's side, `L` its length), and the point before it with its handle short enough not to overshoot.
function sweep(n, side, into, L, next) {
  const [a, b, c, d] = into === 'o' ? ['ox', 'oy', 'ix', 'iy'] : ['ix', 'iy', 'ox', 'oy'], far = Math.hypot(next.x - n.x, next.y - n.y), u = { x: -side * Math.sin(LEAN), y: Math.cos(LEAN) }, back = Math.min(14, far * 0.38), had = Math.hypot(next[a], next[b]), k = had > far * 0.45 ? (far * 0.45) / had : 1;
  return [{ ...n, [a]: r2(u.x * L), [b]: r2(u.y * L), [c]: r2(-u.x * back), [d]: r2(-u.y * back), k: 'c' }, { ...next, [a]: r2(next[a] * k), [b]: r2(next[b] * k) }];
}
const LEAN = 0.16; // radians in from straight along the neck
// How far the end of the body rounds out under the neck past the two points beside it, or null where there is no such end.
export function lobeOf(design) {
  const E = edgeOf(design); if (!E) return null;
  const a = besideNeck(E.own, 1, design.neck, true), b = besideNeck(E.own, -1, design.neck, true); if (!a || !b) return null;
  return E.mid.y - (a.nodes[a.i].y + b.nodes[b.i].y) / 2;
}
// The design with that stretch of its outline drawn afresh to round out by `far` (0: straight across). Unchanged when it cannot be.
export function setLobe(design, far) {
  const { outline, neck } = design, reach = hold(far, 0, 60), sym = outline.symmetric, put = (nodes) => ({ ...design, outline: { ...outline, nodes } });
  if (sym) {
    const at = besideNeck(outline.nodes, -1, neck, false); if (!at) return design; const { nodes, i } = at, top = nodes[0].y > nodes[nodes.length - 1].y ? 0 : nodes.length - 1, c = nodes[i], w = -c.x, L = reach * LOBE;
    const mid = { ...nodes[top], x: 0, y: r2(c.y + reach), k: 's', ix: top ? r2(-w * LOBE) : r2(w * LOBE), ox: top ? r2(w * LOBE) : r2(-w * LOBE), iy: 0, oy: 0 };
    let edge = { ...c, k: 'c', ...(top ? { ox: 0, oy: 0 } : { ix: 0, iy: 0 }) }, next = nodes[top ? i - 1 : i + 1]; if (reach > 0.05) [edge, next] = sweep(c, -1, top ? 'o' : 'i', L, next); else Object.assign(mid, { ix: 0, ox: 0 });
    return put(top ? [...nodes.slice(0, i - 1), next, edge, mid] : [mid, edge, next, ...nodes.slice(i + 2)]);
  }
  const ccw = signedArea(outline.nodes) > 0, a = besideNeck(ccw ? outline.nodes : turned(outline.nodes), 1, neck, true); if (!a) return design;
  const b = besideNeck(a.nodes, -1, neck, true); if (!b) return design;
  const n = b.nodes.length, i = b.i <= a.i ? a.i + (b.nodes.length - a.nodes.length) : a.i, all = b.nodes, T = all[i], B = all[b.i], y = (T.y + B.y) / 2 + reach, flat = !(reach > 0.05), rest = [];
  for (let k = (b.i + 1) % n; k !== i; k = (k + 1) % n) rest.push(all[k]);
  let tr = { ...T, ox: 0, oy: 0, k: 'c' }, ba = { ...B, ix: 0, iy: 0, k: 'c' }; const e = rest.length - 1;
  if (!flat) { [tr, rest[e]] = sweep(T, 1, 'o', (y - T.y) * LOBE, rest[e]); [ba, rest[0]] = sweep(B, -1, 'i', (y - B.y) * LOBE, rest[0]); }
  const nodes = [ba, ...rest, tr, ...(flat ? [] : [{ x: 0, y: r2(y), ix: r2(T.x * LOBE), iy: 0, ox: r2(B.x * LOBE), oy: 0, k: 's' }])];
  return put(ccw ? nodes : turned(nodes));
}
// A design saved before green was the outline itself: its rounded end becomes a lobe of the outline as long as that one was,
// and its carve starts afresh (the old lines followed another plan).
export function heelFromBefore(design, raw) {
  const was = (raw.bevelSections || []).find((s) => s && s.heel), end = raw.heelEnd && raw.heelEnd.on !== false && raw.heelEnd.line && raw.heelEnd.line.nodes; if (!was && !end) return design;
  let d = { ...design, body: { ...design.body, heel: was ? { ...newHeel(), on: was.on !== false } : null } };
  if (Array.isArray(end) && end.every((n) => n && Number.isFinite(n.y))) { const now = lobeOf(d), E = edgeOf(d); if (now !== null) d = setLobe(d, Math.max(0, Math.max(...end.map((n) => n.y)) - E.mid.y + now)); }
  return d;
}
