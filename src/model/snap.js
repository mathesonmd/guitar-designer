// Drawing cleanly: what a dragged point or handle settles onto, and making one side of an outline straight, level or upright.
//
// The owner, 26 December 2026, on drawing a pickguard: "it was difficult to get straight horizontal or vertical lines, which
// normally we need around the bridge and pickups, just so things line up well and look clean. I'm wondering if we could have
// a grid in the background that you can snap those points to, or just some way to be able to design more cleanly than just
// totally freeform Bezier curves. I love the Bezier curves, but they need some way to also snap and clean them up."
import { bbox } from '../core/poly.js';
import { setKind } from '../core/path.js';

const IN = 25.4;
// The grids to choose from, as [millimeters, label]. Convenient choices, not recommendations.
export const GRID_STEPS = {
  mm: [[1, '1 mm'], [2, '2 mm'], [5, '5 mm'], [10, '10 mm']],
  in: [[IN / 16, '1/16 in'], [IN / 8, '1/8 in'], [IN / 4, '1/4 in'], [IN / 2, '1/2 in']],
};
export const SNAP_START = { line: true, grid: false, mm: 5, in: IN / 4 };
export const gridStep = (snap, units) => (snap && snap.grid ? snap[units === 'mm' ? 'mm' : 'in'] : 0);

// What a point of the line being drawn can line up with: { x, from } for an upright line at x, { y, from } for a level one
// (`from`: where the guide line is drawn from). The line's own other points, the centerline, and the edges and middles of
// the pickups and the bridge, as they lie on the drawing.
export function marksFor(g, nodes, skip, { mirrored = false } = {}) {
  const out = [{ x: 0, from: null }];
  nodes.forEach((n, i) => { if (i === skip) return; const from = { x: n.x, y: n.y }; out.push({ x: n.x, from }, { y: n.y, from }); if (!mirrored && Math.abs(n.x) > 1) out.push({ x: -n.x, from: { x: -n.x, y: n.y } }); });
  const box = (poly) => { const b = bbox(poly); if (!(b.w > 0)) return; for (const x of [b.x0, b.cx, b.x1]) out.push({ x, from: { x, y: b.cy } }); for (const y of [b.y0, b.cy, b.y1]) out.push({ y, from: { x: b.cx, y } }); };
  for (const c of g.cuts || []) if (c.kind === 'pickup' || c.kind === 'bridge') box(c.poly);
  for (const o of (g.bridge && g.bridge.outlines) || []) box(o);
  return out;
}

// The place a point settles, one direction at a time: onto a mark within `reach` of it, or onto the grid (`step`, 0 for none)
// when no mark is nearer. Returns { x, y, guides: the marks it settled on }.
export function snapSpot(p, { marks = [], step = 0, reach = 2 }) {
  const out = { x: p.x, y: p.y, guides: [] };
  for (const k of ['x', 'y']) {
    const on = step > 0 ? Math.round(p[k] / step) * step : null;
    let best = null, far = on === null ? reach : Math.min(reach, Math.abs(on - p[k]) + 1e-9);
    for (const m of marks) if (m[k] !== undefined) { const d = Math.abs(m[k] - p[k]); if (d < far - 1e-9 || (d <= far && !best)) { best = m; far = d; } }
    if (best) { out[k] = best[k]; out.guides.push({ axis: k, at: best[k], from: best.from }); } else if (on !== null) out[k] = on;
  }
  return out;
}

const deg = Math.PI / 180;
// A handle's direction, settled level or upright, or straight at a neighboring point (`toward`: [{ x, y }] from the point),
// when it is within a few degrees of it. `turn`: always to the nearest eighth of a turn. Its length is kept, or, with a grid
// on, rounded so that a level or upright handle ends on the grid's spacing. Returns { x, y, held }.
export function snapHandle(h, { toward = [], step = 0, turn = false, within = 5 * deg } = {}) {
  const l = Math.hypot(h.x, h.y); if (l < 1e-6) return { ...h, held: false };
  const a = Math.atan2(h.y, h.x), off = (b) => Math.abs(Math.atan2(Math.sin(a - b), Math.cos(a - b)));
  if (turn) { const b = Math.round(a / (Math.PI / 4)) * (Math.PI / 4); return { ...aim(b, l), held: true }; }
  let best = null, near = within;
  for (const b of [0, Math.PI / 2, Math.PI, -Math.PI / 2]) if (off(b) < near) { near = off(b); best = { b, square: true }; }
  for (const t of toward) { const b = Math.atan2(t.y, t.x); if (off(b) < Math.min(near, 3 * deg)) { near = off(b); best = { b }; } }
  if (!best) return { ...h, held: false };
  return { ...aim(best.b, best.square && step > 0 ? Math.max(step, Math.round(l / step) * step) : l), held: true };
}
const aim = (b, l) => { const x = Math.cos(b) * l, y = Math.sin(b) * l; return { x: Math.abs(x) < 1e-9 ? 0 : x, y: Math.abs(y) < 1e-9 ? 0 : y }; };

/* ---------------- one side of an outline ---------------- */
const none = (x, y) => Math.abs(x) + Math.abs(y) < 1e-6;
const ends = (nodes, seg, closed) => { const j = seg + 1 < nodes.length ? seg + 1 : closed ? 0 : -1; return seg >= 0 && seg < nodes.length && j >= 0 ? [seg, j] : null; };
// Is this side a straight line? And level, or upright?
export function sideIs(nodes, seg, closed) {
  const e = ends(nodes, seg, closed); if (!e) return null;
  const a = nodes[e[0]], b = nodes[e[1]], l = Math.hypot(b.x - a.x, b.y - a.y) || 1, cross = (x, y) => Math.abs(x * (b.y - a.y) - y * (b.x - a.x)) / l;
  const straight = cross(a.ox, a.oy) < 1e-3 && cross(b.ix, b.iy) < 1e-3;
  return { straight, level: straight && Math.abs(a.y - b.y) < 1e-6, upright: straight && Math.abs(a.x - b.x) < 1e-6 };
}

// One side made 'straight', 'level', 'upright' or 'curved' (its handles given back). A level or upright side takes the middle of
// where its two ends were, on the grid when there is one, except that an end that cannot move (`fixed(i)`), or that already
// belongs to a level (upright) side next door, stays and the other comes to it. `center(i)`: a point that must keep x = 0.
// Returns the new points, or null when it cannot be done.
export function setSide(nodes, seg, closed, how, { fixed = () => false, center = () => false, step = 0 } = {}) {
  const e = ends(nodes, seg, closed); if (!e) return null;
  const [i, j] = e, list = nodes.map((n) => ({ ...n })), a = list[i], b = list[j], n = nodes.length;
  if (how === 'curved') {
    const dx = (b.x - a.x) / 3, dy = (b.y - a.y) / 3;
    if (none(a.ox, a.oy)) { a.ox = dx; a.oy = dy; } if (none(b.ix, b.iy)) { b.ix = -dx; b.iy = -dy; }
    return list;
  }
  if (how === 'level' || how === 'upright') {
    const k = how === 'level' ? 'y' : 'x', is = (s) => { const v = closed || (s >= 0 && s < n - 1) ? sideIs(nodes, (s + n) % n, closed) : null; return !!(v && v[how]); };
    const stays = (p, s) => fixed(p) || (k === 'x' && center(p)) || is(s), sa = stays(i, i - 1), sb = stays(j, j);
    if ((fixed(i) || (k === 'x' && center(i))) && (fixed(j) || (k === 'x' && center(j))) && Math.abs(a[k] - b[k]) > 1e-6) return null;
    const mid = (a[k] + b[k]) / 2, hard = (p) => fixed(p) || (k === 'x' && center(p));
    const v = hard(i) ? a[k] : hard(j) ? b[k] : sa && !sb ? a[k] : sb && !sa ? b[k] : step > 0 ? Math.round(mid / step) * step : mid;
    a[k] = v; b[k] = v;
  }
  a.ox = 0; a.oy = 0; b.ix = 0; b.iy = 0;
  // a smooth point stays smooth: its other handle runs on from the straight side (a curve that leaves the line cleanly)
  for (const [p, h] of [[a, 'i'], [b, 'o']]) if (p.k === 's') { const l = Math.hypot(p[h + 'x'], p[h + 'y']); if (l > 1e-6) Object.assign(p, runOn(p, h, h === 'i' ? { x: a.x - b.x, y: a.y - b.y } : { x: b.x - a.x, y: b.y - a.y }, l)); }
  return list;
}
const runOn = (p, h, d, l) => { const m = Math.hypot(d.x, d.y) || 1; return { [h + 'x']: (d.x / m) * l, [h + 'y']: (d.y / m) * l }; };

// The direction a smooth point's handle must keep because the side across from it is straight: { x, y } of length 1, or null.
export function straightAcross(nodes, i, which, closed) {
  const n = nodes.length, p = nodes[i]; if (p.k !== 's') return null;
  const seg = which === 'out' ? i - 1 : i, h = which === 'out' ? [p.ix, p.iy] : [p.ox, p.oy]; if (!closed && (seg < 0 || seg >= n - 1)) return null;
  if (!none(...h)) return null;
  const s = sideIs(nodes, (seg + n) % n, closed); if (!s || !s.straight) return null;
  const q = nodes[which === 'out' ? (i - 1 + n) % n : (i + 1) % n], x = p.x - q.x, y = p.y - q.y, l = Math.hypot(x, y); return l > 1e-6 ? { x: x / l, y: y / l } : null;
}
// Does this smooth point's handle run on from the straight side across from it?
export const runsOn = (nodes, i, which, closed) => { const d = straightAcross(nodes, i, which, closed), p = nodes[i], h = which === 'out' ? [p.ox, p.oy] : [p.ix, p.iy], l = Math.hypot(...h); return !!d && l > 1e-6 && (d.x * h[0] + d.y * h[1]) / l > 0.99999; };
// After point `i` has moved: the smooth points at the ends of the straight sides it belongs to, turned so that each still
// runs on from its straight side, if it did in `was`.
export function keepRunning(nodes, was, i, closed) {
  const n = nodes.length, near = new Set([i, closed ? (i + 1) % n : i + 1, closed ? (i - 1 + n) % n : i - 1]);
  return nodes.map((p, q) => {
    if (near.has(q)) for (const [which, h] of [['out', 'o'], ['in', 'i']]) if (runsOn(was, q, which, closed)) { const d = straightAcross(nodes, q, which, closed), l = Math.hypot(p[h + 'x'], p[h + 'y']); if (d) return { ...p, [h + 'x']: d.x * l, [h + 'y']: d.y * l }; }
    return p;
  });
}
// A point made smooth. Beside a straight side its other handle is turned to run on from that side.
export function smooth(nodes, i, closed) {
  const p = setKind(nodes[i], 's'), list = nodes.map((n, k) => (k === i ? p : n));
  for (const [which, h] of [['out', 'o'], ['in', 'i']]) { const d = straightAcross(list, i, which, closed), l = Math.hypot(p[h + 'x'], p[h + 'y']); if (d && l > 1e-6) return { ...p, [h + 'x']: d.x * l, [h + 'y']: d.y * l }; }
  return p;
}
