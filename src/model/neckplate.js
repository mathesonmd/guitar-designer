// The flat neck plate, and the roundover of the back edge that makes room for it.
//
// The owner, 28 December 2026: "Working on the back of the neck when not doing a contour, we need to be able to stop the round
// over before it gets to where the rear plate would land. On a Strat of Tele, they would taper off the round over before the
// heel and then just do a small roundover to accomodate the flat neck plate."
//
// The plate is made around the four screws, wherever they are: their outline moved out by a margin, with rounded corners. The
// back edge then has a roundover whose radius changes along it: the full one, down to a small one over `taper`, small all the
// way past the plate and the end of the body under the neck, and up to the full one again. Where it is small is worked out
// from the plate (every place the full roundover would come within `clear` of it), or runs between two places put by hand.
// Lengths are measured along the body's edge, counterclockwise. solid.js, mesh.js and step.js all read the radius from here.
import { expandOutline } from '../core/path.js';
import { circlePoly, convexHull, distToPoly, pointInPoly, signedArea } from '../core/poly.js';
import { offset, offsetLine, largestOuter, union } from '../core/clip.js';
import { NECK_PLATE_START, NECK_PLATE_CLEAR } from '../data/washers.js';
import { ruler, cutAt } from './bevelline.js';

const mod = (v, m) => ((v % m) + m) % m;
export const LEAST_ROUND = 0.3; // the smallest the roundover gets beside the plate
export const TAPER_STEPS = 8; // the taper is this many straight stretches of a smooth curve, the same in both solids
const smooth = (t) => t * t * (3 - 2 * t);

export function cleanNeckPlate(raw) {
  const s = NECK_PLATE_START, r = raw && typeof raw === 'object' ? raw : {}, n = (k, lo, hi) => (Number.isFinite(r[k]) ? Math.max(lo, Math.min(hi, r[k])) : s[k]), at = (p) => (p && Number.isFinite(p.x) && Number.isFinite(p.y) ? { x: p.x, y: p.y } : null);
  return { on: !!r.on, margin: n('margin', 2, 30), corner: n('corner', 0, 30), thickness: n('thickness', 0.3, 10), ease: r.ease !== false, round: n('round', LEAST_ROUND, 25), taper: n('taper', 2, 200), from: at(r.from), to: at(r.to) };
}

// The plate's outline: the screws' own, moved out by the margin with square corners, and those rounded.
export function plateOutline(screws, plate, tol = 0.02) {
  let hull = convexHull(screws); if (hull.length < 3) return null; if (signedArea(hull) < 0) hull = hull.slice().reverse();
  const n = hull.length, side = hull.map((a, i) => { const b = hull[(i + 1) % n], l = Math.hypot(b.x - a.x, b.y - a.y) || 1, nx = (b.y - a.y) / l, ny = -(b.x - a.x) / l; return { x: a.x + nx * plate.margin, y: a.y + ny * plate.margin, dx: (b.x - a.x) / l, dy: (b.y - a.y) / l }; });
  const sharp = side.map((s, i) => { const p = side[(i - 1 + n) % n], cross = p.dx * s.dy - p.dy * s.dx; if (Math.abs(cross) < 1e-6) return { x: s.x, y: s.y }; const t = ((s.x - p.x) * s.dy - (s.y - p.y) * s.dx) / cross; return { x: p.x + p.dx * t, y: p.y + p.dy * t }; });
  if (!(plate.corner > 0.01)) return sharp;
  const small = largestOuter(offset([sharp], -plate.corner, tol / 2)); // (a corner too round for the plate is left as sharp as it fits)
  return small ? largestOuter(offset([small], plate.corner, tol / 2)) : sharp;
}

// Where the roundover changes: null when it does not. { R, small, S, from, len, taper, radiusAt(s), nearest(p), nodes, radii }
//   from, len    where it is small, along the edge   nodes, radii    the outline with a point wherever the radius turns, and its radius there
export function easedRound(design, g, R) {
  const plate = design.neck.plate; if (!plate || !plate.on || !plate.ease || !g.neckPlate || !(R > plate.round + 0.05)) return null;
  let own = expandOutline(design.outline); if (signedArea(own) < 0) own = own.slice().reverse().map((n) => ({ ...n, ix: n.ox, iy: n.oy, ox: n.ix, oy: n.iy }));
  const A = ruler(own), S = A.total, poly = g.neckPlate.outline, N = Math.ceil(S), far = (s) => { const p = A.point(s); return pointInPoly(p, poly) ? -1 : distToPoly(p, poly).d; };
  const c = { x: poly.reduce((v, p) => v + p.x, 0) / poly.length, y: poly.reduce((v, p) => v + p.y, 0) / poly.length };
  // the end of the body under the neck: the first place its edge is met going up from the plate's middle
  let end = null, up = Infinity; A.pts.forEach((a, i) => { const b = A.pts[(i + 1) % A.pts.length]; if ((a.x - c.x) * (b.x - c.x) > 0 || a.x === b.x) return; const t = (c.x - a.x) / (b.x - a.x), y = a.y + (b.y - a.y) * t; if (y > c.y && y < up) { up = y; end = { x: c.x, y }; } });
  if (!end) return null;
  const mid = A.nearest(end).s, near = []; for (let i = 0; i < N; i++) { const s = mod(mid + (i * S) / N, S); if (far(s) < R + NECK_PLATE_CLEAR) near.push((i * S) / N); }
  if (!near.length && !plate.from && !plate.to) return null; // the full roundover never comes near the plate
  // how far it is small each way from the end of the body (counterclockwise is `on`)
  let on = Math.max(0, ...near.filter((d) => d <= S / 2)), back = Math.max(0, ...near.filter((d) => d > S / 2).map((d) => S - d)); const auto = { from: A.point(mid - back), to: A.point(mid + on) };
  const put = (p, dir) => { if (!p) return null; const q = mod(dir * (A.nearest(p).s - mid), S); return q > S * 0.75 ? 0 : Math.min(q, S / 2 - 1); }; // (dragged past the end of the body: right at it)
  const a = put(plate.from, -1), b = put(plate.to, 1); if (a !== null) back = a; if (b !== null) on = b;
  const taper = Math.min(plate.taper, (S - on - back) / 2 - 1), 
    // (no larger than the room between the plate and the edge)
    small = Math.min(plate.round, Math.max(LEAST_ROUND, Math.floor(Math.min(...poly.map((p) => (pointInPoly(p, A.pts) ? distToPoly(p, A.pts).d : 0))) * 100) / 100)); if (!(taper > 1)) return null;
  const from = mod(mid - back, S), len = back + on;
  // straight from step to step of a smooth curve
  const step = (t) => { const k = Math.min(TAPER_STEPS - 1, Math.floor(t * TAPER_STEPS)), f = t * TAPER_STEPS - k, u = smooth(k / TAPER_STEPS), v = smooth((k + 1) / TAPER_STEPS); return small + (R - small) * (u + (v - u) * f); };
  const radiusAt = (s) => { const d = mod(s - from, S); if (d <= len) return small; const e = Math.min(d - len, S - d); return e >= taper ? R : step(e / taper); };
  const turns = []; for (let k = 0; k <= TAPER_STEPS; k++) turns.push(mod(from - (taper * k) / TAPER_STEPS, S), mod(from + len + (taper * k) / TAPER_STEPS, S));
  const out = {
    R, small, asked: plate.round, S, from, len, taper, radiusAt, nearest: (p) => A.nearest(p).s, point: (s) => A.point(s), auto, moved: { from: a !== null, to: b !== null },
    ends: { from: A.point(from), to: A.point(from + len) }, starts: { from: A.point(from - taper), to: A.point(from + len + taper) },
    // the drawing's lines: where it is small, and the two tapers
    lines: ((run) => [run(from - taper, taper), run(from, len), run(from + len, taper)])((s, l) => Array.from({ length: Math.max(2, Math.ceil(l / 1.5) + 1) }, (_, k, n = Math.max(2, Math.ceil(l / 1.5) + 1)) => A.point(s + (l * k) / (n - 1)))),
  };
  // the radius at a place on the body's edge given as a place on its polygon ({ x, y, i: which side of it })
  const along = new WeakMap();
  out.radiusOn = (outline, q) => {
    if (!along.has(outline)) { along.set(outline, { at: outline.map((p) => A.nearest(p).s), way: signedArea(outline) > 0 ? 1 : -1 }); }
    const { at, way } = along.get(outline), p = outline[q.i]; return radiusAt(at[q.i] + way * Math.hypot(q.x - p.x, q.y - p.y));
  };
  // The outline with a point at every turn of the radius, and the radius at each point (for the CAD solid).
  out.chain = () => {
    const list = A.node.map((s, node) => ({ s, node }));
    for (const s of turns) if (list.every((q) => { const d = Math.abs(q.s - s); return Math.min(d, S - d) > 1; })) list.push({ s }); // (two points almost on top of each other make a curve too short to move in)
    list.sort((p, q) => p.s - q.s);
    return { nodes: cutAt(own, list.map((q) => (q.node !== undefined ? { node: q.node } : A.at(q.s)))), radii: list.map((q) => radiusAt(q.s)) };
  };
  return out;
}

// How far in from the edge a roundover of radius r has come at depth z from the face.
export const roundIn = (r, z) => (z >= r || r <= 0 ? 0 : r - Math.sqrt(Math.max(0, r * r - (r - z) * (r - z))));

// A line with every point left out that the rest of it runs within `err` of.
function thinned(p, err) {
  const keep = new Uint8Array(p.length); keep[0] = keep[p.length - 1] = 1; const todo = [[0, p.length - 1]];
  while (todo.length) {
    const [a, b] = todo.pop(); let far = err, at = -1; const dx = p[b].x - p[a].x, dy = p[b].y - p[a].y, l = Math.hypot(dx, dy) || 1;
    for (let i = a + 1; i < b; i++) { const d = l > 1e-9 ? Math.abs((p[i].x - p[a].x) * dy - (p[i].y - p[a].y) * dx) / l : 0; if (d > far) { far = d; at = i; } }
    if (at > 0) { keep[at] = 1; todo.push([a, at], [at, b]); }
  }
  return p.filter((_, i) => keep[i]);
}
// What the full roundover and its tapers take off beyond the small one all the way round, at depth z.
export function easedAway(e, z) {
  const least = roundIn(e.small, z), most = roundIn(e.R, z); if (most - least < 1e-4) return [];
  if (!e.strips) {
    const { S, from, len, taper } = e, run = (s, l) => { const n = Math.max(1, Math.ceil(l)); return Array.from({ length: n + 1 }, (_, k) => s + (l * k) / n); };
    // (counterclockwise: the wood is on the left)
    const facing = (s) => { const p = e.point(s), a = e.point(s - 0.05), b = e.point(s + 0.05), l = Math.hypot(b.x - a.x, b.y - a.y) || 1; return { p, r: e.radiusAt(s), nx: -(b.y - a.y) / l, ny: (b.x - a.x) / l }; };
    e.strips = { full: thinned(run(from + len + taper, S - len - 2 * taper).map(e.point), 0.003), tapers: [from - taper, from + len].map((s) => run(s, taper).map(facing)) };
  }
  // (the strip starts a little outside the body: from the edge itself, its straight pieces would leave slivers of wood standing there)
  const pieces = [], out = (q) => ({ x: q.p.x - q.nx * 0.4, y: q.p.y - q.ny * 0.4 });
  for (const line of e.strips.tapers) {
    const pts = line.map((q) => ({ ...q, r: roundIn(q.r, z) }));
    pts.forEach((q, i) => {
      const o = pts[i + 1]; if (!o || Math.max(q.r, o.r) <= least + 1e-5) return;
      pieces.push([out(q), out(o), { x: o.p.x + o.nx * o.r, y: o.p.y + o.ny * o.r }, { x: q.p.x + q.nx * q.r, y: q.p.y + q.ny * q.r }]);
      // (round a corner of the outline the strip's pieces leave a gap, which a disc fills)
      if (q.nx * o.nx + q.ny * o.ny < 0.99) for (const c of [q, o]) if (c.r > 1e-3) pieces.push(circlePoly(c.p.x, c.p.y, c.r, 0.004));
    });
  }
  return union(union(pieces), offsetLine(e.strips.full, most, 0.005));
}

// Everything about the plate on this guitar, for the drawing, the 3D picture and the checks. Null when there is none.
export function buildNeckPlate(design, screws, tol) {
  const p = design.neck.plate; if (!p || !p.on) return null;
  const outline = plateOutline(screws, p, tol); return outline ? { outline, thickness: p.thickness, screws } : null;
}
// How the plate sits: how far its edge hangs past the body, over the roundover, and over anything carved in the back.
export function plateSits(g, T) {
  const pl = g.neckPlate; if (!pl) return null;
  let off = 0, round = 0, carved = 0, at = {};
  const pts = pl.outline.flatMap((a, i) => { const b = pl.outline[(i + 1) % pl.outline.length], n = Math.max(1, Math.ceil(Math.hypot(b.x - a.x, b.y - a.y) / 2)); return Array.from({ length: n }, (_, k) => ({ x: a.x + ((b.x - a.x) * k) / n, y: a.y + ((b.y - a.y) * k) / n })); });
  for (const p of pts) {
    const q = distToPoly(p, g.outline); if (!pointInPoly(p, g.outline)) { if (q.d > off) { off = q.d; at.off = p; } continue; }
    const r = g.backRound.eased ? g.backRound.eased.radiusOn(g.outline, q) : g.backRound.R, over = r - q.d; if (over > round) { round = over; at.round = p; }
    const c = g.backAt(p.x, p.y); if (c > carved) { carved = c; at.carved = p; }
  }
  return { off, round, carved, at, flat: off < 0.05 && round < 0.05 && carved < 0.05 };
}
// Where a bevel round the back edge has to be nothing for the plate to sit flat: a stretch of the edge, as a bevel section takes
// it (from `a` counterclockwise to `b`, its tapers included), or null when there is none to find.
export function clearBevel(design, g) {
  if (!g.neckPlate || !g.backEdge) return null;
  const plate = { ...design.neck.plate, ease: true, round: LEAST_ROUND, from: null, to: null }, wide = Math.max(...g.backEdge.widths, LEAST_ROUND + 0.1), e = easedRound({ ...design, neck: { ...design.neck, plate } }, g, wide);
  return e ? { a: e.starts.from, b: e.starts.to } : null;
}
