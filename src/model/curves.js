// Drafting curves: circles, ellipses and French-curve sweeps to shape an outline against, the way a draftsman uses
// circle templates and French curves. They are guide lines only: nothing cuts them and they are in no file.
//
// A drafting curve as stored in design.curves:
//   { id, type, x, y, angle, flip, both, ... }
//   circle   d: its diameter
//   ellipse  w, h: its two widths
//   sweep    a French-curve edge. `chord` is its length end to end, `turn` how far it turns from one end to the
//   s        other (radians), `even` how many times tighter one end is than the other. Its bend changes at a
//            steady rate along it (the spiral used for railway and road curves), which is what makes it flow: there is no
//            place where one arc stops and the next begins. An 's' bends one way and then the other.
//   line     chord: its length
//   both     a mirrored twin is drawn on the other side of the centerline
// These are plain mathematics, not a copy of any maker's French-curve set.
import { segmentsOf, insertNode, cloneNodes } from '../core/path.js';

const DEG = Math.PI / 180;
export const CURVE_TYPES = {
  sweep: { label: 'Gentle sweep', start: { type: 'sweep', chord: 170, turn: 55 * DEG, even: 3 } },
  hook: { label: 'Hook', start: { type: 'sweep', chord: 70, turn: 190 * DEG, even: 5 } },
  s: { label: 'S curve', start: { type: 's', chord: 170, turn: 130 * DEG, even: 1.6 } },
  circle: { label: 'Circle', start: { type: 'circle', d: 120 } },
  ellipse: { label: 'Ellipse', start: { type: 'ellipse', w: 200, h: 120 } },
  line: { label: 'Straight edge', start: { type: 'line', chord: 180 } },
};
export const TURN_MAX = { sweep: 300 * DEG, s: 400 * DEG };
export const curveName = (c) => ({ circle: 'Circle', ellipse: 'Ellipse', line: 'Straight edge', s: 'S curve' }[c.type] || (c.turn > 120 * DEG ? 'Hook' : 'Sweep'));
export const isClosed = (c) => c.type === 'circle' || c.type === 'ellipse';
export function makeCurve(id, kind, x, y) { return { id, x, y, angle: 0, flip: false, both: false, ...CURVE_TYPES[kind].start }; }
export function cleanCurves(list) {
  return (Array.isArray(list) ? list : []).filter((c) => c && ['circle', 'ellipse', 'sweep', 's', 'line'].includes(c.type) && Number.isFinite(c.x) && Number.isFinite(c.y))
    .map((c) => { const { push, ...o } = { ...makeCurve(c.id, c.type, 0, 0), ...c }, st = push && Array.isArray(push.state) && push.state.every((q) => q && (q.side === 'in' || q.side === 'out')) ? push.state : null; return push && typeof push === 'object' ? { ...o, push: { on: String(push.on || 'body'), ...(push.reach > 0 && Number.isFinite(push.reach) ? { reach: push.reach } : {}), ...(st ? { state: st } : {}) } } : o; });
}

// The curve one unit long end to end, lying along x and centered: points with the direction there, and its bend per unit.
const N = 240;
function unitSweep(type, turn, even) {
  const T = Math.max(0.02, Math.min(TURN_MAX[type], turn)), q = Math.max(1, Math.min(20, even)), far = type === 's' ? -1 / q : 1 / q;
  const bend = (u) => 1 + (far - 1) * u, sum = type === 's' ? (1 + 1 / (q * q)) / (2 * (1 + 1 / q)) : (1 + 1 / q) / 2, K = T / sum; // K so that the turning adds up to T
  const heading = (u) => K * (u + ((far - 1) * u * u) / 2), pts = [{ x: 0, y: 0, a: 0 }];
  for (let i = 1; i <= N; i++) { // Simpson's rule over each short step
    const u0 = (i - 1) / N, u1 = i / N, p = pts[i - 1], a = heading(u0), b = heading((u0 + u1) / 2), c = heading(u1);
    pts.push({ x: p.x + (Math.cos(a) + 4 * Math.cos(b) + Math.cos(c)) / (6 * N), y: p.y + (Math.sin(a) + 4 * Math.sin(b) + Math.sin(c)) / (6 * N), a: c });
  }
  const e = pts[N], l = Math.hypot(e.x, e.y) || 1e-6, turnBy = -Math.atan2(e.y, e.x), cos = Math.cos(turnBy) / l, sin = Math.sin(turnBy) / l;
  return { l, K, bend, pts: pts.map((p) => ({ x: p.x * cos - p.y * sin - 0.5, y: p.x * sin + p.y * cos, a: p.a + turnBy })) };
}

// The curve as it lies on the drawing: { pts: [{ x, y, tx, ty }], closed, ends, bow, tight, wide }
//   pts    closely spaced, each with its direction; ends / bow: where its handles sit; tight, wide: its end radii
export function buildCurve(c, twin = false) {
  const closed = isClosed(c), cos = Math.cos(c.angle || 0), sin = Math.sin(c.angle || 0), f = c.flip ? -1 : 1, m = twin ? -1 : 1;
  const put = (x, y, tx, ty) => { const l = Math.hypot(tx, ty) || 1; return { x: m * (c.x + x * cos - f * y * sin), y: c.y + x * sin + f * y * cos, tx: (m * (tx * cos - f * ty * sin)) / l, ty: (tx * sin + f * ty * cos) / l }; };
  if (closed) {
    const rx = (c.type === 'circle' ? c.d : c.w) / 2, ry = (c.type === 'circle' ? c.d : c.h) / 2, pts = [];
    for (let i = 0; i < 2 * N; i++) { const a = (Math.PI * i) / N; pts.push(put(rx * Math.cos(a), ry * Math.sin(a), -rx * Math.sin(a), ry * Math.cos(a))); }
    return { id: c.id, curve: c, at: { x: m * c.x, y: c.y }, closed, pts, ends: c.type === 'circle' ? [pts[0]] : [pts[0], pts[N / 2]], bow: null };
  }
  if (c.type === 'line') { const pts = []; for (let i = 0; i <= N; i++) pts.push(put((i / N - 0.5) * c.chord, 0, 1, 0)); return { id: c.id, curve: c, at: { x: m * c.x, y: c.y }, closed, pts, ends: [pts[0], pts[N]], bow: null }; }
  const s = unitSweep(c.type, c.turn, c.even), k = c.chord, pts = s.pts.map((p) => put(p.x * k, p.y * k, Math.cos(p.a), Math.sin(p.a)));
  return { id: c.id, curve: c, at: { x: m * c.x, y: c.y }, closed, pts, ends: [pts[0], pts[N]], bow: pts[c.type === 's' ? N / 4 : N / 2], tight: k / s.l / s.K, wide: (k / s.l / s.K) * Math.max(1, Math.min(20, c.even)), length: k / s.l };
}
export const buildCurves = (list) => (list || []).flatMap((c) => (c.both ? [buildCurve(c), buildCurve(c, true)] : [buildCurve(c)]));

// The place on a drawn curve nearest a point, with the direction there.
export function nearestOnCurve(made, q) {
  const P = made.pts, n = P.length; let best = { d: Infinity };
  for (let i = 0; i < (made.closed ? n : n - 1); i++) {
    const a = P[i], b = P[(i + 1) % n], dx = b.x - a.x, dy = b.y - a.y, t = Math.max(0, Math.min(1, ((q.x - a.x) * dx + (q.y - a.y) * dy) / (dx * dx + dy * dy || 1)));
    const x = a.x + dx * t, y = a.y + dy * t, d = Math.hypot(q.x - x, q.y - y);
    if (d < best.d) { const tx = a.tx + (b.tx - a.tx) * t, ty = a.ty + (b.ty - a.ty) * t, l = Math.hypot(tx, ty) || 1; best = { d, x, y, tx: tx / l, ty: ty / l, u: i + t }; }
  }
  return best;
}
// The nearest place on any of them within `reach`, or null.
export function snapToCurves(made, q, reach) {
  let best = null; for (const m of made) { const r = nearestOnCurve(m, q); if (r.d <= reach && (!best || r.d < best.d)) best = r; }
  return best;
}
// A point set down on a curve: moved onto it and, if it is smooth, its handles turned to run along it.
export function seatOnCurve(n, at) {
  const o = { ...n, x: at.x, y: at.y };
  if (n.k !== 's') return o;
  const li = Math.hypot(n.ix, n.iy), lo = Math.hypot(n.ox, n.oy), way = (n.ox - n.ix) * at.tx + (n.oy - n.iy) * at.ty < 0 ? -1 : 1;
  return { ...o, ix: -way * at.tx * li, iy: -way * at.ty * li, ox: way * at.tx * lo, oy: way * at.ty * lo };
}

// ---- handles ----
// An end dragged to `to`: the other end stays, and the curve grows, shrinks and turns to suit, keeping its shape.
export function dragEnd(c, end, to) {
  if (c.type === 'circle') return { ...c, d: Math.max(2, 2 * Math.hypot(to.x - c.x, to.y - c.y)) };
  if (c.type === 'ellipse') {
    const dx = to.x - c.x, dy = to.y - c.y;
    if (end === 0) return { ...c, w: Math.max(2, 2 * Math.hypot(dx, dy)), angle: Math.atan2(dy, dx) };
    return { ...c, h: Math.max(2, 2 * Math.abs(-Math.sin(c.angle) * dx + Math.cos(c.angle) * dy)) };
  }
  const made = buildCurve(c), stay = made.ends[1 - end], a = end ? stay : to, b = end ? to : stay, l = Math.hypot(b.x - a.x, b.y - a.y);
  if (l < 3) return c;
  return { ...c, x: (a.x + b.x) / 2, y: (a.y + b.y) / 2, chord: l, angle: Math.atan2(b.y - a.y, b.x - a.x) };
}
// The middle handle dragged to `to`: the ends stay and the curve bows more or less.
export function dragBow(c, to) {
  if (c.type !== 'sweep' && c.type !== 's') return c;
  const want = (-Math.sin(c.angle) * (to.x - c.x) + Math.cos(c.angle) * (to.y - c.y)) / c.chord, at = c.type === 's' ? N / 4 : N / 2;
  const bow = (t) => unitSweep(c.type, t, c.even).pts[at].y, way = Math.sign(bow(0.3)), goal = Math.abs(want);
  let lo = 0.02, hi = c.type === 's' ? 250 * DEG : 280 * DEG;
  for (let i = 0; i < 40; i++) { const t = (lo + hi) / 2; if (Math.abs(bow(t)) < goal) lo = t; else hi = t; }
  return { ...c, turn: (lo + hi) / 2, flip: goal > 0.004 ? Math.sign(want) !== way : c.flip };
}

// ---- making an outline follow a curve ----
// A stretch of a drawn curve as outline points with handles: as few as keep within `err` of it.
export function curveNodes(pts, err = 0.03) {
  const len = [0]; for (let i = 1; i < pts.length; i++) len.push(len[i - 1] + Math.hypot(pts[i].x - pts[i - 1].x, pts[i].y - pts[i - 1].y));
  const total = len[len.length - 1], at = (want) => { let i = 0; while (i < len.length - 2 && len[i + 1] < want) i++; const a = pts[i], b = pts[i + 1], t = (want - len[i]) / (len[i + 1] - len[i] || 1), tx = a.tx + (b.tx - a.tx) * t, ty = a.ty + (b.ty - a.ty) * t, l = Math.hypot(tx, ty) || 1; return { x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t, tx: tx / l, ty: ty / l }; };
  // the most a piece may turn: a cubic curve holds a quarter turn well
  for (let pieces = 1; ; pieces++) {
    const P = []; for (let i = 0; i <= pieces; i++) P.push(at((total * i) / pieces));
    const out = P.map((p) => ({ x: p.x, y: p.y, ix: 0, iy: 0, ox: 0, oy: 0, k: 's' }));
    let worst = 0;
    for (let i = 0; i < pieces; i++) {
      const a = P[i], b = P[i + 1], turn = Math.abs(Math.atan2(a.tx * b.ty - a.ty * b.tx, a.tx * b.tx + a.ty * b.ty)), arc = total / pieces, h = turn > 1e-3 ? (arc / turn) * (4 / 3) * Math.tan(turn / 4) : arc / 3;
      out[i].ox = a.tx * h; out[i].oy = a.ty * h; out[i + 1].ix = -b.tx * h; out[i + 1].iy = -b.ty * h;
      const c = [a, { x: a.x + a.tx * h, y: a.y + a.ty * h }, { x: b.x - b.tx * h, y: b.y - b.ty * h }, b];
      if (turn > 1.7) worst = Infinity;
      for (let k = 1; k < 12; k++) { const t = k / 12, u = 1 - t, x = u * u * u * c[0].x + 3 * u * u * t * c[1].x + 3 * u * t * t * c[2].x + t * t * t * c[3].x, y = u * u * u * c[0].y + 3 * u * u * t * c[1].y + 3 * u * t * t * c[2].y + t * t * t * c[3].y; worst = Math.max(worst, nearestOnCurve({ pts, closed: false }, { x, y }).d); }
    }
    if (worst <= err || pieces >= 40) return out;
  }
}

// Replace the stretch of an outline between two places where it meets the curve by the curve itself.
//   nodes, closed   the outline's points (stored order); a mirrored body passes its bass half, open, with half: true
//   made            the drawn curves to try (a curve and its twin)
// They meet where they cross, where they touch, and where an end of the curve lies within `near` of the outline. Of
// the stretches between two meetings, the longest one that the curve already lies close beside is taken.
// Returns { nodes, from, to } (the new points' places) or { why }.
export function followCurve(nodes, closed, made, { half = false, near = 3, ends = false } = {}) {
  const S = 24, line = [];
  for (const s of segmentsOf(nodes, closed)) for (let k = 0; k < S; k++) { const t = k / S, u = 1 - t; line.push({ seg: s.i, t, x: u * u * u * s.p0.x + 3 * u * u * t * s.p1.x + 3 * u * t * t * s.p2.x + t * t * t * s.p3.x, y: u * u * u * s.p0.y + 3 * u * u * t * s.p1.y + 3 * u * t * t * s.p2.y + t * t * t * s.p3.y }); }
  if (!closed) { const e = nodes[nodes.length - 1]; line.push({ seg: nodes.length - 2, t: 1, x: e.x, y: e.y }); }
  const run = [0], L = line.length; for (let i = 1; i <= (closed ? L : L - 1); i++) run.push(run[i - 1] + Math.hypot(line[i % L].x - line[i - 1].x, line[i % L].y - line[i - 1].y));
  const total = run[run.length - 1];
  const onLine = (q) => { let b = { d: Infinity }; for (let i = 0; i < run.length - 1; i++) { const p = line[i], r = line[(i + 1) % L], dx = r.x - p.x, dy = r.y - p.y, t = Math.max(0, Math.min(1, ((q.x - p.x) * dx + (q.y - p.y) * dy) / (dx * dx + dy * dy || 1))), d = Math.hypot(q.x - p.x - dx * t, q.y - p.y - dy * t); if (d < b.d) b = { d, w: run[i] + (run[i + 1] - run[i]) * t }; } return b; };
  const placeAt = (w) => { let i = 0; while (i < run.length - 2 && run[i + 1] < w) i++; const f = (w - run[i]) / (run[i + 1] - run[i] || 1); return { seg: line[i].seg, t: Math.min(1, line[i].t + f / S), x: line[i].x + (line[(i + 1) % L].x - line[i].x) * f, y: line[i].y + (line[(i + 1) % L].y - line[i].y) * f }; };
  let best = null, met = 0;
  for (const m of made) {
    const P = m.pts, n = P.length, meet = []; // { u: place on the curve, w: place along the outline }
    const add = (u, w, end) => { if (!meet.some((q) => Math.min(Math.abs(q.w - w), closed ? total - Math.abs(q.w - w) : Infinity) < 1.5 && q.end === end)) meet.push({ u, w, end }); };
    for (let i = 0; i < (m.closed ? n : n - 1); i++) {
      const a = P[i], b = P[(i + 1) % n];
      if (half && (a.x > 0) !== (b.x > 0)) { const t = a.x / (a.x - b.x); add(i + t, 0, 'top'); add(i + t, total, 'bottom'); } // a mirrored body: the curve may carry on to the centerline
      for (let j = 0; j < run.length - 1; j++) {
        const p = line[j], r = line[(j + 1) % L];
        if (Math.max(a.x, b.x) < Math.min(p.x, r.x) || Math.min(a.x, b.x) > Math.max(p.x, r.x) || Math.max(a.y, b.y) < Math.min(p.y, r.y) || Math.min(a.y, b.y) > Math.max(p.y, r.y)) continue;
        const dx = b.x - a.x, dy = b.y - a.y, ex = r.x - p.x, ey = r.y - p.y, det = dx * ey - dy * ex; if (Math.abs(det) < 1e-12) continue;
        const t = ((p.x - a.x) * ey - (p.y - a.y) * ex) / det, v = ((p.x - a.x) * dy - (p.y - a.y) * dx) / det;
        if (t >= 0 && t <= 1 && v >= 0 && v <= 1) add(i + t, run[j] + (run[j + 1] - run[j]) * v);
      }
    }
    // touching without crossing (points set down on the curve), and ends that nearly reach
    const d = P.map((q) => onLine(q));
    for (let i = 0; i < n; i++) { const a = d[m.closed ? (i + n - 1) % n : Math.max(0, i - 1)], b = d[m.closed ? (i + 1) % n : Math.min(n - 1, i + 1)], tip = !m.closed && (i === 0 || i === n - 1); if ((d[i].d <= a.d && d[i].d <= b.d && d[i].d < 0.4) || (tip && d[i].d < near)) add(i, d[i].w); }
    for (const q of nodes) { const r = nearestOnCurve(m, q); if (r.d < 0.05) add(r.u, onLine(q).w); }
    met = Math.max(met, meet.filter((q) => !q.end).length);
    if (!meet.some((q) => !q.end)) continue;
    for (const A of meet) for (const B of meet) {
      if (A === B || (A.end && B.end) || A.end === 'bottom' || B.end === 'top') continue;
      let stretch = B.w - A.w; if (stretch < 0) { if (!closed) continue; stretch += total; }
      if (stretch < 2 || (closed && stretch > 0.8 * total)) continue;
      for (const way of [1, -1]) { // the curve from A to B, one way round it or the other
        let du = (B.u - A.u) * way; if (du <= 0) { if (!m.closed) continue; du += n; }
        const arc = [], point = (u) => { const v = ((u % n) + n) % n, at0 = m.closed ? Math.floor(v) : Math.max(0, Math.min(n - 2, Math.floor(u))), t = (m.closed ? v : u) - at0, i = at0 % n, a = P[i], b = P[(i + 1) % n], tx = a.tx + (b.tx - a.tx) * t, ty = a.ty + (b.ty - a.ty) * t, l = (Math.hypot(tx, ty) || 1) * way; return { x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t, tx: tx / l, ty: ty / l }; };
        const steps = Math.max(8, Math.ceil(du)); for (let i = 0; i <= steps; i++) arc.push(point(A.u + (way * du * i) / steps));
        if (half && arc.some((q) => q.x > 0.01)) continue;
        let size = 0; for (let i = 1; i < arc.length; i++) size += Math.hypot(arc[i].x - arc[i - 1].x, arc[i].y - arc[i - 1].y);
        if (size < 2 || size > 2.6 * stretch || stretch > 2.6 * size) continue;
        let off = 0; for (let i = 0; i <= 24; i++) { const a = arc[Math.round((steps * i) / 24)], q = placeAt((A.w + (stretch * i) / 24) % total); off += Math.hypot(a.x - q.x, a.y - q.y) / 25; }
        if (off > 0.4 * size) continue;
        const score = size - 2.5 * off; if (!best || score > best.score) best = { score, off, arc, A, B, stretch };
      }
    }
  }
  if (!best) return { why: met ? 'one' : 'none' };
  if (best.arc.every((q) => onLine(q).d < 0.08)) return { why: 'already' };
  // cut the outline at the two places, and put the curve between them
  const fresh = curveNodes(best.arc), near0 = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
  const cut = (list, w, q) => { // the outline with a point at that place (an existing one within a hair of it is used)
    const at = placeAt(w); let i = list.findIndex((p) => near0(p, at) < 0.3); if (i >= 0) return { list, i };
    let hit = { d: Infinity }; for (const s of segmentsOf(list, closed)) for (let k = 0; k <= 60; k++) { const t = k / 60, u = 1 - t, x = u * u * u * s.p0.x + 3 * u * u * t * s.p1.x + 3 * u * t * t * s.p2.x + t * t * t * s.p3.x, y = u * u * u * s.p0.y + 3 * u * u * t * s.p1.y + 3 * u * t * t * s.p2.y + t * t * t * s.p3.y, d = Math.hypot(x - at.x, y - at.y); if (d < hit.d) hit = { d, seg: s.i, t }; }
    const r = insertNode(list, hit.seg, Math.max(0.01, Math.min(0.99, hit.t)), closed); return { list: r.nodes, i: r.index };
  };
  let list = cloneNodes(nodes);
  const endAt = (q) => (q.end === 'top' ? 0 : q.end === 'bottom' ? list.length - 1 : null);
  if (ends && [best.A, best.B].some((q) => q.w < 0.3 || q.w > total - 0.3)) return { why: 'ends' }; // a headstock's two ends stay on the nut
  let ia; if (best.A.end) ia = endAt(best.A); else { const r = cut(list, best.A.w); list = r.list; ia = r.i; }
  const mark = list[ia]; let ib; if (best.B.end) ib = endAt(best.B); else { const r = cut(list, best.B.w); list = r.list; ib = r.i; } ia = list.findIndex((p) => near0(p, mark) < 1e-9);
  if (ia === ib || (!closed && ib < ia)) return { why: 'one' };
  const join = (old, f, first) => { // where the outline arrives at the curve: one smooth line if they nearly line up, else a corner
    const h = first ? [-old.ix, -old.iy] : [old.ox, old.oy], t = first ? [f.ox, f.oy] : [-f.ix, -f.iy], l = Math.hypot(...h), m = Math.hypot(...t) || 1, turn = l > 1e-6 ? Math.abs(Math.atan2(h[0] * t[1] - h[1] * t[0], h[0] * t[0] + h[1] * t[1])) : Math.PI;
    const smooth = turn < 12 * DEG, k = smooth ? [(t[0] / m) * l, (t[1] / m) * l] : h, rest = { ...(old.bw !== undefined ? { bw: old.bw } : {}), ...(old.bd !== undefined ? { bd: old.bd } : {}) };
    return first ? { x: f.x, y: f.y, ix: -k[0], iy: -k[1], ox: f.ox, oy: f.oy, k: smooth ? 's' : 'c', ...rest } : { x: f.x, y: f.y, ix: f.ix, iy: f.iy, ox: k[0], oy: k[1], k: smooth ? 's' : 'c', ...rest };
  };
  const a = best.A.end ? { ...fresh[0], x: 0, ix: 0, iy: 0, k: 's' } : join(list[ia], fresh[0], true), b = best.B.end ? { ...fresh[fresh.length - 1], x: 0, ox: 0, oy: 0, k: 's' } : join(list[ib], fresh[fresh.length - 1], false);
  // on the centerline a mirrored body is only smooth when it crosses it squarely
  if (best.A.end && Math.abs(a.oy) > 0.02 * Math.hypot(a.ox, a.oy)) a.k = 'c'; if (best.B.end && Math.abs(b.iy) > 0.02 * Math.hypot(b.ix, b.iy)) b.k = 'c';
  const mid = [a, ...fresh.slice(1, -1), b];
  let out; if (ib > ia) out = [...list.slice(0, ia), ...mid, ...list.slice(ib + 1)]; else out = [...mid, ...list.slice(ib + 1, ia)];
  if (out.length < 3) return { why: 'one' };
  const from = ib > ia ? ia : 0;
  return { nodes: out, from, to: from + mid.length - 1 };
}
export const FOLLOW_WHY = {
  none: 'The curve does not meet the outline yet. Move it until it crosses the outline in two places.',
  one: 'The curve has to meet the outline in two places, close beside it in between. Move it, make it longer, or drag two of the outline’s points onto it.',
  already: 'The outline already follows the curve there.',
  ends: 'The headstock’s two ends stay on the corners of the nut. Let the curve meet the outline a little way up from them.',
};
