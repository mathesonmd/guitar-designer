// Pushing an outline with a drafting curve. The owner, 24 December 2026: bring a curve up "just outside the body
// contour ... and then as I drag it into contact, it rounds out that shape and then smoothly transitions past it, like
// a smooth deformation is occurring and would spring back if I pull it back".
//
// The outline is remembered as it was before anything pushed it (its rest line, `design.rest`). Every time a curve
// moves, the pushed line is worked out again from the rest line, so it depends only on where the curve is: pull the
// curve away and the rest line is back, point for point.
//
// How far the curve has gone past the rest line is measured straight across from it (h, along the rest line's
// normal). Where the curve is past it, the line lies on the curve itself. Before the two would cross, it leaves the
// curve and h runs down to nothing over a stretch: a fifth-degree blend with the curve's place, direction and bend at
// one end, and the rest line's at the other, so there is no corner and no jump in the bend at either. `reach` is how
// far past the crossing that stretch may run; a shallow push uses less of it.
import { segmentsOf, insertNode, cloneNodes } from '../core/path.js';
import { cubicAt } from '../core/bezier.js';
import { signedArea, pointInPoly } from '../core/poly.js';
import { fitOpen } from '../core/fit.js';
import { curveNodes } from './curves.js';

const STEP = 1;           // mm between the places the rest line is looked at
const LEAST = 0.05;       // mm: a curve no farther past the line than this is only touching it
const TRIM = 0.3;         // at least this much of the pushed stretch lies on the curve itself
const PINCH = 1.5;        // mm: a blend that would bend tighter than this is refused
export const REACH = 60;  // mm: where the spread starts; people set it to taste
const unit = (x, y) => { const l = Math.hypot(x, y) || 1; return { x: x / l, y: y / l }; };

// The rest line by distance along it: the point there, its direction, and which side is inside.
function ruler(nodes, closed) {
  const PER = 40, segs = segmentsOf(nodes, closed), P = [], len = [0];
  for (const s of segs) for (let k = 0; k < PER; k++) P.push(cubicAt(s.p0, s.p1, s.p2, s.p3, k / PER));
  const e = segs[segs.length - 1].p3; P.push({ x: e.x, y: e.y });
  for (let i = 1; i < P.length; i++) len.push(len[i - 1] + Math.hypot(P[i].x - P[i - 1].x, P[i].y - P[i - 1].y));
  const total = len[len.length - 1], inward = signedArea(P) > 0 ? 1 : -1;
  const wrap = (s) => (closed ? ((s % total) + total) % total : Math.max(0, Math.min(total, s)));
  const spot = (s) => { const v = wrap(s); let lo = 0, hi = len.length - 2; while (lo < hi) { const m = (lo + hi + 1) >> 1; if (len[m] <= v) lo = m; else hi = m - 1; } const f = len[lo + 1] > len[lo] ? (v - len[lo]) / (len[lo + 1] - len[lo]) : 0; return { seg: Math.floor(lo / PER), t: Math.min(1, (lo % PER + f) / PER) }; };
  const at = (s) => {
    const { seg, t } = spot(s), { p0, p1, p2, p3 } = segs[seg], u = 1 - t, p = cubicAt(p0, p1, p2, p3, t);
    let dx = u * u * (p1.x - p0.x) + 2 * u * t * (p2.x - p1.x) + t * t * (p3.x - p2.x), dy = u * u * (p1.y - p0.y) + 2 * u * t * (p2.y - p1.y) + t * t * (p3.y - p2.y);
    if (Math.hypot(dx, dy) < 1e-9) { dx = p3.x - p0.x; dy = p3.y - p0.y; }
    const d = unit(dx, dy); return { x: p.x, y: p.y, tx: d.x, ty: d.y, nx: -d.y * inward, ny: d.x * inward };
  };
  return { total, at, spot, poly: P.slice(0, closed ? -1 : undefined), node: nodes.map((_, i) => len[Math.min(i * PER, len.length - 1)]) };
}

// The curve's farthest place along the line through p in the direction n: { t, u } (u: its place along the curve).
function frontOf(made, p, n, cap) {
  const P = made.pts, m = P.length; let best = null;
  let prev = (P[0].x - p.x) * n.y - (P[0].y - p.y) * n.x;
  for (let i = 0; i < (made.closed ? m : m - 1); i++) {
    const a = P[i], b = P[(i + 1) % m], next = (b.x - p.x) * n.y - (b.y - p.y) * n.x, was = prev; prev = next;
    if ((was > 0) === (next > 0) && was !== 0) continue;
    // the little piece between two of its points, as the cubic that has their directions
    const l = Math.hypot(b.x - a.x, b.y - a.y), spot = (f) => cubicAt(a, { x: a.x + (a.tx * l) / 3, y: a.y + (a.ty * l) / 3 }, { x: b.x - (b.tx * l) / 3, y: b.y - (b.ty * l) / 3 }, b, f);
    let lo = 0, hi = 1, q = null, f = was === next ? 0 : was / (was - next);
    for (let k = 0; k < 6; k++) { q = spot(f); const v = (q.x - p.x) * n.y - (q.y - p.y) * n.x; if ((v > 0) === (was > 0)) lo = f; else hi = f; const slope = next - was || 1, g = f - v / slope; f = g > lo && g < hi ? g : (lo + hi) / 2; }
    q = spot(f);
    const t = (q.x - p.x) * n.x + (q.y - p.y) * n.y; if (Math.abs(t) <= cap && (!best || t > best.t)) best = { t, u: i + f };
  }
  return best;
}

// A run of close points as the fewest even pieces that keep within 0.12 mm of it.
function fewest(pts, t0, t1) {
  for (let n = 1; n <= 6; n++) {
    const cut = Array.from({ length: n + 1 }, (_, i) => Math.round(((pts.length - 1) * i) / n)), way = (i) => unit(pts[i + 1].x - pts[i - 1].x, pts[i + 1].y - pts[i - 1].y), out = [];
    for (let i = 0; i < n; i++) { const a = i ? way(cut[i]) : t0, w = i < n - 1 ? way(cut[i + 1]) : null; out.push(...fitOpen(pts.slice(cut[i], cut[i + 1] + 1), 0.12, a, w ? { x: -w.x, y: -w.y } : t1)); }
    if (out.length === n || n === 6) return out;
  }
  return [];
}

// Is the pushed line still a good one? It may not cross itself anywhere, nor be pinched in a blend.
function sound(nodes, closed, fresh) {
  const mine = new Set(fresh.flatMap((f) => f.chain.map((n) => `${n.x},${n.y}`))), F = [], own = [];
  for (const g of segmentsOf(nodes, closed)) {
    const is = mine.has(`${g.p0.x},${g.p0.y}`) && mine.has(`${g.p3.x},${g.p3.y}`), n = Math.max(4, Math.min(24, Math.ceil(Math.hypot(g.p3.x - g.p0.x, g.p3.y - g.p0.y) / 4)));
    for (let k = 0; k < n; k++) { F.push(cubicAt(g.p0, g.p1, g.p2, g.p3, k / n)); own.push(is); }
    if (is) for (let k = 1; k < 20; k++) {
      const [a, b, c] = [-0.02, 0, 0.02].map((h) => cubicAt(g.p0, g.p1, g.p2, g.p3, k / 20 + h)), A = Math.hypot(b.x - a.x, b.y - a.y), B = Math.hypot(c.x - b.x, c.y - b.y), C = Math.hypot(c.x - a.x, c.y - a.y), q = Math.abs((b.x - a.x) * (c.y - a.y) - (b.y - a.y) * (c.x - a.x));
      if ((b.x - a.x) * (c.x - b.x) + (b.y - a.y) * (c.y - b.y) < 0 || (q > 1e-12 && (A * B * C) / (2 * q) < PINCH)) return false;
    }
  }
  if (!closed) { const e = nodes[nodes.length - 1]; F.push({ x: e.x, y: e.y }); own.push(false); }
  const m = F.length, last = closed ? m : m - 1, turn = (p, q, r) => (q.x - p.x) * (r.y - p.y) - (q.y - p.y) * (r.x - p.x);
  for (let i = 0; i < last; i++) {
    if (!own[i]) continue;
    const a = F[i], b = F[(i + 1) % m], x0 = Math.min(a.x, b.x), x1 = Math.max(a.x, b.x), y0 = Math.min(a.y, b.y), y1 = Math.max(a.y, b.y);
    for (let j = 0; j < last; j++) {
      if (j === i || (j + 1) % m === i || (i + 1) % m === j) continue;
      const c = F[j], d = F[(j + 1) % m]; if (Math.max(c.x, d.x) < x0 || Math.min(c.x, d.x) > x1 || Math.max(c.y, d.y) < y0 || Math.min(c.y, d.y) > y1) continue;
      if (turn(a, b, c) * turn(a, b, d) < 0 && turn(c, d, a) * turn(c, d, b) < 0) return false;
    }
  }
  return true;
}

// One curve against one line. `kind`: 'closed', 'half' (the bass half of a mirrored outline, top to bottom on the
// centerline) or 'open' (its two ends stay). `was`: { side, at } from the last time, so that a curve pushed right past
// the line is still known to have come from the other side. Returns { nodes, touch, side, at } or { why, side, at }.
export function pushLine(nodes, kind, made, { reach = REACH, was = null } = {}) {
  const closed = kind === 'closed', R = ruler(nodes, closed), S = R.total, xs = R.poly.map((p) => p.x), ys = R.poly.map((p) => p.y);
  const box = { x0: Math.min(...xs), x1: Math.max(...xs), y0: Math.min(...ys), y1: Math.max(...ys) }, cap = 0.22 * Math.hypot((box.x1 - box.x0) * (kind === 'half' ? 2 : 1), box.y1 - box.y0);
  const within = (q) => pointInPoly(q, R.poly), P = made.pts, isIn = P.map(within), inside = isIn.filter(Boolean).length;
  const all = inside === 0 ? 'out' : inside === P.length ? 'in' : null, mostly = made.closed ? (within({ x: made.at.x, y: made.at.y }) ? 'in' : 'out') : inside * 2 > P.length ? 'in' : 'out';
  const side = was && was.at !== null && was.at !== undefined ? was.side : was && was.side && all !== null && all !== was.side && !made.closed ? was.side : (was && !all && was.side) || all || mostly;
  const s1 = side === 'out' ? 1 : -1, M = Math.max(20, Math.round(S / STEP)), ds = S / M, count = closed ? M : M + 1;
  // the curve's farthest reach past the line, all the way along it
  const cb = { x0: Math.min(...P.map((q) => q.x)) - cap, x1: Math.max(...P.map((q) => q.x)) + cap, y0: Math.min(...P.map((q) => q.y)) - cap, y1: Math.max(...P.map((q) => q.y)) + cap };
  const hitAt = (s) => { const b = R.at(s); return b.x < cb.x0 || b.x > cb.x1 || b.y < cb.y0 || b.y > cb.y1 ? null : frontOf(made, b, { x: b.nx * s1, y: b.ny * s1 }, cap); };
  const F = Array.from({ length: count }, (_, i) => hitAt(i * ds)), past = (i) => { const f = F[closed ? ((i % M) + M) % M : i]; return !!f && f.t > 0; };
  // where the line is under the curve, or the two cross: the pushed stretches grow from there
  const seeds = new Set(), idx = (s) => (closed ? ((Math.round(s / ds) % M) + M) % M : Math.max(0, Math.min(M, Math.round(s / ds))));
  const curvePoly = made.closed ? P : null;
  for (let i = 0; i < count; i++) { if (!F[i]) continue; if (curvePoly) { if (pointInPoly(R.at(i * ds), curvePoly)) seeds.add(i); } else if (F[i].t > 0 && [i - 1, i + 1].some((j) => { const f = F[closed ? (j + M) % M : j]; return f && f.t <= 0; })) seeds.add(i); }
  if (!curvePoly) isIn.forEach((v, i) => { if (i && v !== isIn[i - 1]) { let b = Infinity, k = 0; for (let j = 0; j < count; j++) { const q = R.at(j * ds), d = (q.x - P[i].x) ** 2 + (q.y - P[i].y) ** 2; if (d < b) { b = d; k = j; } } for (const j of [k - 1, k, k + 1]) if ((closed || (j >= 0 && j <= M)) && past(j)) seeds.add(closed ? (j + M) % M : j); } });
  if (!seeds.size && was && was.at !== null && was.at !== undefined) { // right past the line: the stretch it was pushing, or the one beside it
    const a = idx(was.at * S); for (let k = 0; k * ds < 40 && !seeds.size; k++) for (const j of [a + k, a - k]) if ((closed || (j >= 0 && j <= M)) && past(j)) { seeds.add(closed ? ((j % M) + M) % M : j); break; }
  }
  const runs = [], used = new Set();
  for (const s of seeds) {
    if (used.has(s) || !past(s)) continue;
    let a = s, b = s; while ((closed ? b - a < M - 1 : a > 0) && past(a - 1)) a--; while ((closed ? b - a < M - 1 : b < M) && past(b + 1)) b++;
    let deep = 0, where = a; for (let i = a; i <= b; i++) { used.add(closed ? ((i % M) + M) % M : i); const t = F[closed ? ((i % M) + M) % M : i].t; if (t > deep) { deep = t; where = i; } }
    if (deep > LEAST) runs.push({ a, b, deep, where });
  }
  if (!runs.length) return { nodes, touch: [], side: all || side, at: null };
  runs.sort((p, q) => p.a - q.a);
  const main = runs.reduce((p, q) => (q.deep > p.deep ? q : p)), state = { side, at: (((main.where * ds) / S) % 1 + 1) % 1 };
  if (main.deep > 0.75 * cap) return { why: 'deep', ...state };
  // where a run may spread to: a corner of the line stays where it is, and so do the two ends of an open one
  const stops = nodes.map((n, i) => ({ n, s: R.node[i] })).filter(({ n }, i) => n.k === 'c' || (!closed && (i === 0 || i === nodes.length - 1))).map((q) => q.s).flatMap((s) => (closed ? [s - S, s, s + S] : [s]));
  const m = P.length, along = (u) => { const v = ((u % m) + m) % m, i0 = made.closed ? Math.floor(v) : Math.max(0, Math.min(m - 2, Math.floor(u))), f = (made.closed ? v : u) - i0, a = P[i0 % m], b = P[(i0 + 1) % m], l = Math.hypot(b.x - a.x, b.y - a.y), q = cubicAt(a, { x: a.x + (a.tx * l) / 3, y: a.y + (a.ty * l) / 3 }, { x: b.x - (b.tx * l) / 3, y: b.y - (b.ty * l) / 3 }, b, f), t = unit(a.tx + (b.tx - a.tx) * f, a.ty + (b.ty - a.ty) * f); return { x: q.x, y: q.y, tx: t.x, ty: t.y }; };
  const pieces = [];
  for (let r = 0; r < runs.length; r++) {
    const run = runs[r], ends = [];
    for (const w of [-1, 1]) {
      const i = w < 0 ? run.a : run.b; let edge = i * ds;
      const other = !closed && (i + w < 0 || i + w > M) ? null : F[closed ? (((i + w) % M) + M) % M : i + w], here = F[closed ? ((i % M) + M) % M : i];
      if (kind === 'half' && other === null && (i + w < 0 || i + w > M)) { ends.push({ x: edge, center: true, edge }); continue; } // it carries on into the mirrored half
      if (other && other.t <= 0 && here.t - other.t < 4 * ds) { let lo = i * ds, hi = (i + w) * ds; for (let k = 0; k < 14; k++) { const m = (lo + hi) / 2, f = hitAt(m); if (f && f.t > 0) lo = m; else hi = m; } edge = lo; }
      else { let lo = i * ds, hi = (i + w) * ds; for (let k = 0; k < 14; k++) { const m = (lo + hi) / 2, f = hitAt(m); if (f && f.t > 0) lo = m; else hi = m; } edge = lo; }
      ends.push({ edge, w });
    }
    const width = ends[1].edge - ends[0].edge, mid = ends[0].center ? ends[0].x : ends[1].center ? ends[1].x : (ends[0].edge + ends[1].edge) / 2;
    if (stops.some((s) => s > ends[0].edge + 1e-6 && s < ends[1].edge - 1e-6 && !(kind === 'half' && (s === 0 || s === S)))) return { why: 'corner', ...state };
    for (const e of ends) {
      if (e.center) continue;
      const { edge, w } = e, half = Math.abs(edge - mid);
      // how far there is room to run out: to the next corner, or halfway to the next pushed stretch
      const nb = runs.length > 1 || closed ? (w > 0 ? (r + 1 < runs.length ? runs[r + 1].a * ds : closed ? runs[0].a * ds + S : Infinity) : (r > 0 ? runs[r - 1].b * ds : closed ? runs[runs.length - 1].b * ds - S : -Infinity)) : w * Infinity;
      const corner = stops.filter((s) => (s - edge) * w > -1e-6).reduce((m, s) => Math.min(m, (s - edge) * w), Infinity), room = Math.min(corner, Math.abs(nb - edge) / 2 - 0.5), goal = Math.min(reach, room);
      if (room < 0.8) return { why: 'corner', ...state };
      const look = (x) => {
        const f = hitAt(x); if (!f || !(f.t > 0)) return null;
        // how fast it falls away there and how that changes, from a parabola through places going back along the curve
        const step = Math.max(0.5, Math.min(2.5, 0.1 * half)), v = [];
        for (let k = 0; k <= 5; k++) { const q = k ? hitAt(x - w * k * step) : f; if (!q || Math.abs(q.t - f.t) > 6 * k * step + 0.5) break; v.push(q.t); }
        if (v.length < 3) return null;
        let a11 = 0, a12 = 0, a22 = 0, b1 = 0, b2 = 0; v.forEach((y, k) => { const d = -k * step, e = (d * d) / 2; a11 += d * d; a12 += d * e; a22 += e * e; b1 += d * (y - f.t); b2 += e * (y - f.t); });
        const det = a11 * a22 - a12 * a12, rough = (b1 * a22 - b2 * a12) / det, bend = (b2 * a11 - b1 * a12) / det; // going outward
        // the exact slope, from the curve's own direction there
        const b = R.at(x), c = R.at(x + w * 0.8), T = along(f.u), across = (T.tx * b.nx + T.ty * b.ny) * s1, ahead = (T.tx * b.tx + T.ty * b.ty) * w, turn = ((c.nx - b.nx) * b.tx + (c.ny - b.ny) * b.ty) * s1 * w / 0.8;
        const slope = Math.abs(ahead) > 0.05 ? (across / ahead) * (1 + turn * f.t) : rough;
        // the longest blend that comes down to nothing without dipping below it
        let L = Infinity;
        if (slope < -1e-6) { const q = (bend * f.t) / (slope * slope), k = Math.abs(q) < 1e-6 ? 2.5 : q < 0 ? (4 - Math.sqrt(16 - 20 * q)) / q : 2.5; L = (0.92 * Math.min(2.5, k) * f.t) / -slope; }
        return { x, u: f.u, h: f.t, slope, bend, L };
      };
      let pick = null; const N = 28, floor = Math.max(0.02, Math.min(0.2, 0.02 * half));
      for (let k = 0; k <= N; k++) {
        const x = edge - w * (floor + ((1 - TRIM) * half - floor) * (k / N)), q = look(x); if (!q) continue;
        const out = q.L - Math.abs(edge - x); // how far past the edge it would end
        if (out >= goal) { if (!pick || Math.abs(out - goal) < Math.abs(pick.out - goal)) pick = { ...q, out, L: goal + Math.abs(edge - x) }; break; }
        pick = { ...q, out };
      }
      if (!pick) return { why: 'deep', ...state };
      // a point of the rest line close to where the blend ends becomes its end, so no two points sit side by side
      const n = R.node.flatMap((v) => (closed ? [v - S, v, v + S] : [v])).map((v) => (v - pick.x) * w).filter((d) => d > 0.92 * pick.L && d < 1.06 * pick.L && d <= Math.abs(edge - pick.x) + room).sort((p, q) => Math.abs(p - pick.L) - Math.abs(q - pick.L))[0];
      Object.assign(e, pick, n ? { L: n } : {});
    }
    if ((ends[1].x - ends[0].x) < 0.05 * width) return { why: 'deep', ...state };
    pieces.push({ ends, run });
  }

  // each stretch as points: the blend in, the curve, the blend out
  const blend = (e) => {
    const { x, w, h, slope, bend, L } = e, pts = [], n = Math.max(12, Math.ceil(L / 1.2));
    for (let i = 0; i <= n; i++) {
      const t = i / n, v = (1 - t) ** 3, y = v * (h * (1 + 3 * t + 6 * t * t) + slope * L * t * (1 + 3 * t) + 0.5 * bend * L * L * t * t), b = R.at(x + w * L * t);
      pts.push({ x: b.x + b.nx * s1 * y, y: b.y + b.ny * s1 * y, tx: b.tx * w, ty: b.ty * w });
    }
    for (let i = 1; i <= n; i++) if ((pts[i].x - pts[i - 1].x) * pts[i - 1].tx + (pts[i].y - pts[i - 1].y) * pts[i - 1].ty < (0.08 * L) / n) return null; // the line would fold over itself
    return pts;
  };
  let list = cloneNodes(nodes).map((n, i) => ({ ...n, s: R.node[i] })); const touch = [];
  const fresh = [];
  for (const { ends: [A, B] } of pieces) {
    if (A.center) { const f = hitAt(A.x); if (!f) return { why: 'deep', ...state }; A.u = f.u; } if (B.center) { const f = hitAt(B.x); if (!f) return { why: 'deep', ...state }; B.u = f.u; }
    const midHit = hitAt((A.x + B.x) / 2); let way = 1, du = B.u - A.u;
    if (made.closed) { const fwd = ((B.u - A.u) % m + m) % m, toMid = midHit ? ((midHit.u - A.u) % m + m) % m : fwd / 2; if (toMid <= fwd) { way = 1; du = fwd; } else { way = -1; du = m - fwd; } } else { way = du < 0 ? -1 : 1; du = Math.abs(du); }
    const steps = Math.max(8, Math.ceil(du)), arc = Array.from({ length: steps + 1 }, (_, i) => { const q = along(A.u + (way * du * i) / steps); return { ...q, tx: q.tx * way, ty: q.ty * way }; });
    const inn = A.center ? null : blend(A), out = B.center ? null : blend(B);
    if ((!A.center && !inn) || (!B.center && !out)) return { why: 'deep', ...state };
    const on = curveNodes(arc, 0.05), a0 = arc[0], b0 = arc[arc.length - 1], sA = A.center ? A.x : A.x - A.L, sB = B.center ? B.x : B.x + B.L;
    // the blends as few curved pieces, their ends along the curve and along the rest line
    const T = (q, d = 1) => ({ x: q.tx * d, y: q.ty * d }), bezA = inn ? fewest(inn.slice().reverse(), T(R.at(sA)), T(a0, -1)) : [], bezB = out ? fewest(out, T(b0), T(R.at(sB), -1)) : [];
    const chain = []; // nodes from sA to sB
    const start = (b) => chain.push({ x: b[0].x, y: b[0].y, ix: 0, iy: 0, ox: b[1].x - b[0].x, oy: b[1].y - b[0].y, k: 's' }), carry = (b) => { chain[chain.length - 1].ox = b[1].x - b[0].x; chain[chain.length - 1].oy = b[1].y - b[0].y; }, land = (b) => chain.push({ x: b[3].x, y: b[3].y, ix: b[2].x - b[3].x, iy: b[2].y - b[3].y, ox: 0, oy: 0, k: 's' });
    bezA.forEach((b, i) => { if (i) carry(b); else start(b); land(b); });
    if (chain.length) { const e = chain[chain.length - 1]; e.x = on[0].x; e.y = on[0].y; e.ox = on[0].ox; e.oy = on[0].oy; chain.push(...on.slice(1).map((n) => ({ ...n }))); } else chain.push(...on.map((n) => ({ ...n })));
    bezB.forEach((b) => { carry(b); land(b); });
    touch.push({ from: a0, to: b0, points: arc }); fresh.push({ sA, sB, chain, startsAt: !!A.center, endsAt: !!B.center });
  }
  // cut the rest line where each stretch begins and ends, and put the new points between
  const same = (a, b) => (closed ? Math.min(Math.abs(a - b) % S, S - (Math.abs(a - b) % S)) : Math.abs(a - b)) < 0.02;
  const cut = (s) => {
    const v = closed ? ((s % S) + S) % S : s, j = list.findIndex((n) => same(n.s, v)); if (j >= 0) return;
    let i = -1; for (let k = 0; k < list.length; k++) if (list[k].s < v) i = k; if (i < 0) i = list.length - 1;
    const a = list[i], b = list[(i + 1) % list.length], seg = R.spot(v), t0 = a.at ? a.at.t : 0, t1 = b.at && b.at.seg === seg.seg ? b.at.t : 1, r = insertNode(list, i, Math.max(1e-4, Math.min(1 - 1e-4, (seg.t - t0) / (t1 - t0))), closed);
    r.nodes[r.index].s = v; r.nodes[r.index].at = seg; list = r.nodes;
  };
  for (const f of fresh) { if (!f.startsAt) cut(f.sA); if (!f.endsAt) cut(f.sB); }
  // a bevel's width or depth kept at a point goes along: read off the rest line's points on either side
  const carryOver = (n, s) => { for (const key of ['bw', 'bd']) { const known = nodes.map((q, i) => ({ s: R.node[i], v: q[key] })).filter((q) => q.v !== undefined); if (!known.length) continue; const v = closed ? ((s % S) + S) % S : s, d = (q) => (closed ? Math.min(Math.abs(q.s - v), S - Math.abs(q.s - v)) : Math.abs(q.s - v)); if (known.length < nodes.length) { const near = nodes.map((q, i) => ({ s: R.node[i], v: q[key] })).sort((p, q) => d(p) - d(q))[0]; if (near.v !== undefined) n[key] = near.v; continue; } const [p, q] = known.slice().sort((x, y) => d(x) - d(y)), a = d(p), b = d(q); n[key] = Math.round(((p.v * b + q.v * a) / (a + b || 1)) * 100) / 100; } return n; };
  for (const f of fresh) {
    const from = f.startsAt ? 0 : list.findIndex((n) => same(n.s, closed ? ((f.sA % S) + S) % S : f.sA)), to = f.endsAt ? list.length - 1 : list.findIndex((n) => same(n.s, closed ? ((f.sB % S) + S) % S : f.sB)), c = f.chain, z = c.length - 1;
    if (from < 0 || to < 0 || from === to) return { why: 'deep', ...state };
    c.forEach((n, i) => { n.s = i === 0 && !f.startsAt ? list[from].s : i === z && !f.endsAt ? list[to].s : f.sA + ((f.sB - f.sA) * i) / z; if (i && i < z) carryOver(n, n.s); });
    if (!f.startsAt) { const o = list[from]; c[0] = { ...o, ox: c[0].ox, oy: c[0].oy }; if (o.seat) delete c[0].seat; }
    if (!f.endsAt) { const o = list[to]; c[z] = { ...o, ix: c[z].ix, iy: c[z].iy }; if (o.seat) delete c[z].seat; }
    if (kind === 'half') { if (f.startsAt) { c[0] = { ...c[0], x: 0, ix: 0, iy: 0, k: Math.abs(c[0].oy) > 0.02 * Math.hypot(c[0].ox, c[0].oy) ? 'c' : 's' }; } if (f.endsAt) { c[z] = { ...c[z], x: 0, ox: 0, oy: 0, k: Math.abs(c[z].iy) > 0.02 * Math.hypot(c[z].ix, c[z].iy) ? 'c' : 's' }; } }
    list = to > from ? [...list.slice(0, from), ...c, ...list.slice(to + 1)] : [...c, ...list.slice(to + 1, from)];
  }
  const done = list.map(({ s, at, ...n }) => n);
  return sound(done, closed, fresh) ? { nodes: done, touch, ...state } : { why: 'deep', ...state };
}

export const PUSH_WHY = {
  corner: 'A corner of the line is in the way, and corners stay where they are. Move the curve along, or make that point smooth first.',
  deep: 'The line cannot follow the curve that far in without folding over. It stays as it was: pull the curve back a little.',
};
// A stored rest line, checked.
export function cleanRest(raw) {
  const good = (l) => Array.isArray(l) && l.length > 1 && l.every((n) => n && ['x', 'y', 'ix', 'iy', 'ox', 'oy'].every((k) => Number.isFinite(n[k])));
  return Object.fromEntries(Object.entries(raw && typeof raw === 'object' ? raw : {}).filter(([, r]) => r && good(r.nodes) && good(r.made)));
}
