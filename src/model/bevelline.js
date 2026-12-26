// The bevel's inner line when it is drawn as a line of its own (`design.body.edgeBevel.line`).
//
// The owner, 23 December 2026: "Bevel controls should have the same Bezier options as all other contour drawings
// have (corner, smooth, add by click, etc.)". So the line is a closed chain of points like the body outline's, in the
// body's own place, with two marks of its own: a point can carry a depth (`bd`: how deep the bevel is at the body edge
// beside it), and a point put on the body's edge carries `seat`, which keeps it there: the bevel is nothing at that
// point, and nothing all the way between two such neighbors.
//
// Both solids are built from pairs of points, one on the outline and one on the line (edgebevel.js). This works the
// pairs out: every point of either curve gets a partner on the other, straight across from it, always in order round
// the body. Neither curve is changed by it: points are only added along them.
import { segmentsOf, insertNode, expandOutline } from '../core/path.js';
import { cubicAt } from '../core/bezier.js';
import { signedArea, pointInPoly } from '../core/poly.js';

const PER = 40;       // samples along each segment
const GRID = 1.5;     // mm between the places the two curves are matched at
const NEAR = 3;       // two points this near being partners become partners
const LEAST = 0.3;    // the least two neighbors can be apart on either curve

const flip = (nodes) => nodes.slice().reverse().map((n) => { const { ix, iy, ox, oy, ...rest } = n; return { ...rest, ix: ox, iy: oy, ox: ix, oy: iy }; });

// Arc length along a closed chain, both ways: where a length falls (segment and t), and the point there.
export function ruler(nodes) {
  const segs = segmentsOf(nodes, true), len = [0], pts = [];
  segs.forEach((s) => { for (let k = 0; k < PER; k++) pts.push(cubicAt(s.p0, s.p1, s.p2, s.p3, k / PER)); });
  const N = pts.length;
  for (let i = 0; i < N; i++) { const p = pts[i], q = pts[(i + 1) % N]; len.push(len[i] + Math.hypot(q.x - p.x, q.y - p.y)); }
  const total = len[N];
  const find = (s) => { const v = ((s % total) + total) % total; let lo = 0, hi = N - 1; while (lo < hi) { const m = (lo + hi + 1) >> 1; if (len[m] <= v) lo = m; else hi = m - 1; } return [lo, len[lo + 1] > len[lo] ? Math.min(1, (v - len[lo]) / (len[lo + 1] - len[lo])) : 0]; };
  return {
    total, pts, node: nodes.map((_, i) => len[i * PER]),
    at: (s) => { const [i, f] = find(s), seg = Math.floor(i / PER); return { seg, t: (i - seg * PER + f) / PER }; },
    point: (s) => { const [i, f] = find(s), p = pts[i], q = pts[(i + 1) % N]; return { x: p.x + (q.x - p.x) * f, y: p.y + (q.y - p.y) * f }; },
    nearest: (p) => { // the length along it of the place nearest p, and how far that is
      let best = Infinity, at = 0;
      for (let i = 0; i < N; i++) { const a = pts[i], b = pts[(i + 1) % N], dx = b.x - a.x, dy = b.y - a.y, l = dx * dx + dy * dy, t = l > 0 ? Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / l)) : 0, d = (a.x + dx * t - p.x) ** 2 + (a.y + dy * t - p.y) ** 2; if (d < best) { best = d; at = len[i] + t * (len[i + 1] - len[i]); } }
      return { s: at, d: Math.sqrt(best) };
    },
  };
}
// The nearest list of numbers that never goes down (pool adjacent violators).
function rising(v) {
  const out = [];
  for (const x of v) { let b = { m: x, n: 1 }; while (out.length && out[out.length - 1].m > b.m) { const a = out.pop(); b = { m: (a.m * a.n + b.m * b.n) / (a.n + b.n), n: a.n + b.n }; } out.push(b); }
  return out.flatMap((b) => Array(b.n).fill(b.m));
}
// The chain with exactly these places on it as its points, in order from places[0]; every place of an existing point must be among them.
export function cutAt(nodes, places) {
  const bySeg = nodes.map(() => []);
  places.forEach((p, i) => { if (p.node === undefined) bySeg[p.seg].push({ t: p.t, i }); });
  let chain = nodes.map((n) => ({ ...n }));
  const where = new Map(nodes.map((_, k) => [k, k]));
  const slot = Array(places.length);
  for (let k = nodes.length - 1; k >= 0; k--) {
    let done = 0;
    bySeg[k].sort((a, b) => a.t - b.t).forEach(({ t, i }, j) => {
      const r = insertNode(chain, k + j, Math.max(1e-4, Math.min(1 - 1e-4, (t - done) / (1 - done))), true);
      chain = r.nodes; done = t;
      for (const [q, v] of where) if (v >= r.index) where.set(q, v + 1);
      for (let q = 0; q < slot.length; q++) if (slot[q] >= r.index) slot[q]++;
      slot[i] = r.index;
    });
  }
  places.forEach((p, i) => { if (p.node !== undefined) slot[i] = where.get(p.node); });
  return slot.map((s) => chain[s]);
}

// The line's points, all the way round, turned the same way as the outline, with seated ones on the edge itself.
export function lineNodes(line, own) {
  let nodes = expandOutline(line).map((n) => ({ ...n }));
  if ((signedArea(nodes) > 0) !== (signedArea(own) > 0)) nodes = flip(nodes);
  return nodes;
}

// Returns { outer, inner, seated }: two chains with the same number of points, partner to partner. `depth` gives each
// pair the depth asked for there, blended round the line.
export function pairLine(own, line, outline) {
  const L0 = lineNodes(line, own), A = ruler(own);
  for (const n of L0) if (n.seat) { const p = A.point(A.nearest(n).s); n.x = p.x; n.y = p.y; }
  const B = ruler(L0), M = Math.max(60, Math.ceil(B.total / GRID)), So = A.total, Sl = B.total;
  // for places evenly along the line, the place on the outline nearest each, unrolled so it only goes forward
  const raw = [];
  for (let j = 0; j < M; j++) { const s = A.nearest(B.point((j * Sl) / M)).s; if (!j) raw.push(s); else { let d = (s - raw[j - 1]) % So; if (d > So / 2) d -= So; if (d < -So / 2) d += So; raw.push(raw[j - 1] + d); } }
  const wound = Math.abs(raw[M - 1] - raw[0] - So * (1 - 1 / M)) < So / 2;
  let S = wound ? rising(raw) : raw.map((_, j) => raw[0] + (So * j) / M);
  // where the outline turns tighter than the line follows it (a horn's tip), a stretch of it has no nearest place:
  // smoothing shares the line out along that stretch
  const reach = Math.max(2, Math.round(9 / GRID)), val = (j) => S[((j % M) + M) % M] + So * Math.floor(j / M);
  for (let pass = 0; pass < 2; pass++) S = S.map((_, j) => { let sum = 0, w = 0; for (let k = -reach; k <= reach; k++) { const g = reach + 1 - Math.abs(k); sum += g * val(j + k); w += g; } return sum / w; });
  const toOutline = (a) => { const u = (a / Sl) * M, i = Math.floor(u); return val(i) + (val(i + 1) - val(i)) * (u - i); };
  const toLine = (s) => { let lo = -M, hi = 2 * M; for (let q = 0; q < 60; q++) { const m = (lo + hi) / 2, i = Math.floor(m); if (val(i) + (val(i + 1) - val(i)) * (m - i) < s) lo = m; else hi = m; } return ((lo + hi) / 2 / M) * Sl; };
  const mod = (v, m) => ((v % m) + m) % m;

  // the pairs: every point of the line first, then every point of the outline that is not already somebody's partner
  const gapO = (a, b) => { const d = Math.abs(mod(a - b, So)); return Math.min(d, So - d); };
  const pairs = L0.map((n, k) => ({ line: k, a: B.node[k], s: mod(n.seat ? A.nearest(n).s : toOutline(B.node[k]), So) }));
  const taken = new Set();
  A.node.forEach((s, k) => {
    let best = null;
    pairs.forEach((p, i) => { if (p.line !== undefined && !taken.has(i) && (best === null || gapO(p.s, s) < gapO(pairs[best].s, s))) best = i; });
    const corner = best !== null && own[k].k === 'c' && L0[pairs[best].line].k === 'c';
    if (best !== null && gapO(pairs[best].s, s) < (corner ? 25 : NEAR)) { taken.add(best); pairs[best].s = s; pairs[best].node = k; } else pairs.push({ node: k, s, a: mod(toLine(s), Sl) });
  });
  // in order along the outline, then made to run forward on the line too
  pairs.sort((p, q) => p.s - q.s);
  const first = pairs.findIndex((p) => p.line === 0), list = [...pairs.slice(first), ...pairs.slice(0, first)], a0 = list[0].a, s0 = list[0].s;
  for (const p of list) { p.a = mod(p.a - a0, Sl); p.s = mod(p.s - s0, So); }
  // (points of the line stay put; a partner made for a point of the outline fits itself between them)
  const fixed = list.map((p, i) => (p.line !== undefined ? i : -1)).filter((i) => i >= 0);
  if (!fixed.every((i, q) => !q || list[i].a > list[fixed[q - 1]].a)) return null; // the line runs back on itself
  fixed.forEach((i, q) => {
    const end = q + 1 < fixed.length ? fixed[q + 1] : list.length, lo = list[i].a, hi = q + 1 < fixed.length ? list[end].a : Sl, m = end - i - 1, least = Math.min(LEAST, (hi - lo) / (m + 2));
    for (let j = i + 1; j < end; j++) list[j].a = Math.max(lo + least * (j - i), Math.min(hi - least * (end - j), list[j].a < lo - Sl / 2 ? list[j].a + Sl : list[j].a > hi + Sl / 2 ? lo : list[j].a));
    for (let j = i + 2; j < end; j++) list[j].a = Math.max(list[j].a, list[j - 1].a + least);
  });
  // and more pairs along each long stretch, so the surface between them follows both curves closely
  const full = [];
  list.forEach((p, i) => {
    const q = list[i + 1] || { a: Sl, s: So }, K = Math.max(1, Math.min(9, Math.ceil(Math.max(q.s - p.s, q.a - p.a) / 14)));
    full.push(p);
    let was = p.a;
    for (let j = 1; j < K; j++) {
      const s = p.s + ((q.s - p.s) * j) / K; let a = toLine(s + s0) - a0; a -= Sl * Math.round((a - (p.a + ((q.a - p.a) * j) / K)) / Sl);
      const least = Math.min(LEAST, (q.a - p.a) / (K + 1)); a = Math.max(was + least, Math.min(q.a - least * (K - j), a)); was = a;
      full.push({ s, a });
    }
  });
  const outer = cutAt(own, full.map((p) => (p.node !== undefined ? { node: p.node } : A.at(p.s + s0)))).map((n, i) => ({ ...n, from: full[i].node === undefined ? -1 : full[i].node }));
  let inner = cutAt(L0, full.map((p) => (p.line !== undefined ? { node: p.line } : B.at(p.a + a0))));
  // between two seated points, and wherever the line strays outside the body, the line is the body's edge
  const n = full.length, seat = Array(n).fill(false), along = Array(n).fill(false); // along[i]: from pair i to the next
  fixed.length = 0; full.forEach((p, i) => { if (p.line !== undefined) fixed.push(i); });
  fixed.forEach((i, q) => {
    const end = fixed[(q + 1) % fixed.length], on = L0[full[i].line].seat;
    if (on) seat[i] = true;
    if (on && L0[full[end].line].seat) for (let j = i; j !== end; j = (j + 1) % n) { along[j] = true; if (j !== i) seat[j] = true; }
  });
  full.forEach((_, i) => { if (!seat[i] && (!pointInPoly(inner[i], outline) || Math.hypot(inner[i].x - outer[i].x, inner[i].y - outer[i].y) < 0.05)) seat[i] = true; });
  for (let i = 0; i < n; i++) if (seat[i] && seat[(i + 1) % n]) along[i] = true;
  inner = inner.map((p, i) => { const o = outer[i], back = along[(i - 1 + n) % n], on = along[i]; return { x: seat[i] ? o.x : p.x, y: seat[i] ? o.y : p.y, ix: back ? o.ix : p.ix, iy: back ? o.iy : p.iy, ox: on ? o.ox : p.ox, oy: on ? o.oy : p.oy, k: p.k }; });

  // a value given at the line's points (null: not given), run smoothly round it and read at every pair
  const spread = (give) => {
    const v = L0.map(give), at = B.node.map((a) => mod(a - a0, Sl)), order = at.map((_, k) => k).sort((p, q) => at[p] - at[q]), m = order.length;
    const X = order.map((k) => at[k]), Y = order.map((k) => v[k]), h = X.map((x, i) => (i + 1 < m ? X[i + 1] : Sl + X[0]) - x), d = Y.map((y, i) => (Y[(i + 1) % m] - y) / Math.max(1e-6, h[i]));
    const slope = Y.map((_, i) => { const a = d[(i - 1 + m) % m], b = d[i]; return a * b <= 0 ? 0 : (2 * a * b) / (a + b); });
    return full.map((p) => { let i = m - 1; while (i > 0 && X[i] > p.a + 1e-9) i--; const f = Math.max(0, Math.min(1, (p.a - X[i]) / Math.max(1e-6, h[i]))), j = (i + 1) % m, f2 = f * f, f3 = f2 * f; return (2 * f3 - 3 * f2 + 1) * Y[i] + (f3 - 2 * f2 + f) * h[i] * slope[i] + (-2 * f3 + 3 * f2) * Y[j] + (f3 - f2) * h[i] * slope[j]; });
  };
  // (line: which of the line's own points each pair is, or -1)
  return { outer, inner, spread, line: full.map((p) => (p.line === undefined ? -1 : p.line)), widths: full.map((_, i) => (seat[i] ? 0 : Math.hypot(inner[i].x - outer[i].x, inner[i].y - outer[i].y))) };
}

// A chain of points through the points `idx` of `inner` (in order), each stretch between two of them one curve that keeps
// to the line it replaces. Open unless `closed`: its two ends then have no handles outward.
export function fitLine(inner, idx, closed) {
  const n = inner.length, unit = (x, y) => { const l = Math.hypot(x, y) || 1; return { x: x / l, y: y / l }; }, r = (v) => Math.round(v * 1000) / 1000;
  const segs = segmentsOf(inner, true);
  const span = idx.map((i, q) => { // the curve from this point to the next
    if (!closed && q === idx.length - 1) return { ox: 0, oy: 0, ix: 0, iy: 0 };
    const end = idx[(q + 1) % idx.length], P = [];
    for (let j = i; j !== end; j = (j + 1) % n) { const s = segs[j]; for (let t = 0; t < 12; t++) P.push(cubicAt(s.p0, s.p1, s.p2, s.p3, t / 12)); }
    P.push({ x: inner[end].x, y: inner[end].y });
    const a = inner[i], b = inner[end], u = unit(a.ox, a.oy), v = unit(b.ix, b.iy), D = [0]; for (let k = 1; k < P.length; k++) D.push(D[k - 1] + Math.hypot(P[k].x - P[k - 1].x, P[k].y - P[k - 1].y));
    const L = D[D.length - 1] || 1; let ts = D.map((d) => d / L), al = L / 3, be = L / 3;
    for (let round = 0; round < 6; round++) {
      let c00 = 0, c01 = 0, c11 = 0, x0 = 0, x1 = 0;
      P.forEach((p, k) => { const t = ts[k], m = 1 - t, b1 = 3 * m * m * t, b2 = 3 * m * t * t, ax = u.x * b1, ay = u.y * b1, bx = v.x * b2, by = v.y * b2, ex = p.x - (a.x * (m * m * m + b1) + b.x * (b2 + t * t * t)), ey = p.y - (a.y * (m * m * m + b1) + b.y * (b2 + t * t * t)); c00 += ax * ax + ay * ay; c01 += ax * bx + ay * by; c11 += bx * bx + by * by; x0 += ax * ex + ay * ey; x1 += bx * ex + by * ey; });
      const det = c00 * c11 - c01 * c01; if (Math.abs(det) < 1e-9) break;
      const A = (x0 * c11 - x1 * c01) / det, B = (c00 * x1 - c01 * x0) / det; if (!(A > 0.02 * L) || !(B > 0.02 * L) || A > 1.5 * L || B > 1.5 * L) break;
      al = A; be = B;
      const C = [a, { x: a.x + u.x * al, y: a.y + u.y * al }, { x: b.x + v.x * be, y: b.y + v.y * be }, b];
      ts = P.map((p, k) => { let bt = ts[k], bd = Infinity; for (let q = -4; q <= 4; q++) { const t = Math.max(0, Math.min(1, ts[k] + q * 0.01)), z = cubicAt(...C, t), d = (z.x - p.x) ** 2 + (z.y - p.y) ** 2; if (d < bd) { bd = d; bt = t; } } return bt; });
    }
    return { ox: u.x * al, oy: u.y * al, ix: v.x * be, iy: v.y * be };
  });
  return idx.map((i, q) => { const back = closed || q ? span[(q - 1 + idx.length) % idx.length] : { ix: 0, iy: 0 }; return { x: r(inner[i].x), y: r(inner[i].y), ix: r(back.ix), iy: r(back.iy), ox: r(span[q].ox), oy: r(span[q].oy) }; });
}

// The line as points to drag, taken from a bevel worked out from widths (`made`: what buildEdgeBevel returns): one
// point beside each point of the outline, each stretch between them one curve that keeps to the line it replaces.
export function drawnLine(design, made) {
  // (sections blended into the bevel are not part of its line: they are laid over it, whatever it is)
  const { inner, outer, widths, askedDepth } = made.plain ? made.plain() : made, own = outer.map((p, i) => (p.from >= 0 ? i : -1)).filter((i) => i >= 0), eb = design.body.edgeBevel;
  own.sort((a, b) => outer[a].from - outer[b].from);
  const r = (v) => Math.round(v * 1000) / 1000;
  let nodes = fitLine(inner, own, true).map((q, j) => { const i = own[j]; return { ...q, k: outer[i].k === 'c' ? 'c' : 's', ...(widths[i] < 0.05 ? { seat: true } : {}), ...(Math.abs(askedDepth[i] - eb.drop) > 1e-6 ? { bd: r(askedDepth[i]) } : {}) }; });
  if (!design.outline.symmetric) return { symmetric: false, nodes };
  nodes = nodes.slice(0, design.outline.nodes.length); // the stored half, its two ends on the centerline
  const e = nodes.length - 1; nodes[0].x = 0; nodes[e].x = 0;
  if (nodes[0].k === 's') { nodes[0].oy = 0; nodes[0].iy = 0; nodes[0].ix = -nodes[0].ox; } if (nodes[e].k === 's') { nodes[e].iy = 0; nodes[e].oy = 0; nodes[e].ox = -nodes[e].ix; }
  return { symmetric: true, nodes };
}
