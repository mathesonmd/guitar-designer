// The neck heel's surface: how deep the carve is at every place between the green line and the red one (heel.js).
//
// It is worked out the way a stretched skin settles. A number that is 0 all along red and 1 all along green is let settle
// evenly in between (Laplace's equation, on a square grid). It has no creases, never folds, and rises all the way from red to
// green however the two lines are drawn. The yellow curves then say how deep that is: along each of the three yellow lines the
// depth is exactly the curve drawn, and between them one shape turns gradually into the next.
//
// (The first version joined green to red with straight lines. Beside the neck they ran almost along the edge of the body and met
// it at a glancing angle, which left the edge ragged and the surface creased.)
//
// Everything reads this one surface: the 3D pictures and the weight take level curves of it, the washers their heights, and the CAD solid
// one smooth face through the same grid (step.js).
import { pointInPoly } from '../core/poly.js';
import { cutShape } from './profile.js';

const H = 1.25;      // the grid's spacing, mm
const ACROSS = 1.7;  // the skin settles this many times more readily along the neck than across it, which keeps the heel full across
const MARGIN = 6;    // how far the grid reaches past the lines
const ROUNDS = 220;
const BY = { t: 0.6, m: 1.5, b: 0.6 }; // how far reading each yellow line may bend the skin's own rise: past this one that runs along the wall beside the neck would crease it
const SPOTS = ['t', 'm', 'b'];
const hold = (v, a, b) => Math.max(a, Math.min(b, v));

function settled(h) {
  const loop = [...h.rim.map((p) => ({ ...p, u: 1 })), ...h.foot.slice(1, -1).reverse().map((p) => ({ ...p, u: 0 }))], n = loop.length;
  const xs = loop.map((p) => p.x), ys = loop.map((p) => p.y), x0 = Math.floor((Math.min(...xs) - MARGIN) / H) * H, y0 = Math.floor((Math.min(...ys) - MARGIN) / H) * H, nx = Math.ceil((Math.max(...xs) + MARGIN - x0) / H) + 1, ny = Math.ceil((Math.max(...ys) + MARGIN - y0) / H) + 1, N = nx * ny;
  // where the grid's own lines cross green or red: for each row and each column, the crossings in order
  const rows = Array.from({ length: ny }, () => []), cols = Array.from({ length: nx }, () => []);
  for (let i = 0; i < n; i++) {
    const p = loop[i], q = loop[(i + 1) % n], end = p.u !== q.u, mix = (f) => ({ u: end ? (f < 0.5 ? p.u : q.u) : p.u, s: p.s + (q.s - p.s) * f });
    const scan = (a, b, c, d, lines, zero) => { const lo = Math.ceil((Math.min(a, b) - zero) / H), hi = Math.ceil((Math.max(a, b) - zero) / H) - 1; for (let k = lo; k <= hi; k++) { const f = (zero + k * H - a) / (b - a); if (lines[k]) lines[k].push({ v: c + (d - c) * f, ...mix(f) }); } };
    if (p.y !== q.y) scan(p.y, q.y, p.x, q.x, rows, y0); if (p.x !== q.x) scan(p.x, q.x, p.y, q.y, cols, x0);
  }
  for (const l of [...rows, ...cols]) l.sort((a, b) => a.v - b.v);
  const inside = new Uint8Array(N), arm = new Float64Array(N * 4).fill(H), side = Array(N); // (side: what is met before the neighbor, west, east, south, north)
  const meets = (list, at, way) => { let best = null; for (const c of list) { const d = (c.v - at) * way; if (d >= 0 && d < H && (!best || d < best.d)) best = { d, ...c }; } return best; };
  rows.forEach((l, j) => { for (let k = 0; k + 1 < l.length; k += 2) for (let i = Math.max(0, Math.ceil((l[k].v - x0) / H)); i <= Math.min(nx - 1, Math.floor((l[k + 1].v - x0) / H)); i++) inside[j * nx + i] = 1; });
  const list = []; for (let j = 1; j < ny - 1; j++) for (let i = 1; i < nx - 1; i++) { const c = j * nx + i; if (!inside[c]) continue; list.push(c); const x = x0 + i * H, y = y0 + j * H; const hit = [meets(rows[j], x, -1), meets(rows[j], x, 1), meets(cols[i], y, -1), meets(cols[i], y, 1)]; if (hit.some(Boolean)) { side[c] = hit; hit.forEach((q, k) => { if (q) arm[c * 4 + k] = Math.max(0.03 * H, q.d); }); } }
  const u = new Float64Array(N), s = new Float64Array(N), near = [-1, 1, -nx, nx], ax = 1 / (ACROSS * ACROSS);
  // each grid point's share of its four neighbors, with the arms cut short at the lines
  const w = new Float64Array(list.length * 4); list.forEach((c, q) => { const [a, b, d, e] = [0, 1, 2, 3].map((k) => arm[c * 4 + k]), v = [(2 * ax) / (a * (a + b)), (2 * ax) / (b * (a + b)), 2 / (d * (d + e)), 2 / (e * (d + e))], t = v[0] + v[1] + v[2] + v[3]; for (let k = 0; k < 4; k++) w[q * 4 + k] = v[k] / t; });
  const settle = (f, key) => {
    // (a first guess from the nearest crossings, then over-relaxed rounds)
    list.forEach((c) => { const j = (c / nx) | 0, i = c - j * nx, l = cols[i], y = y0 + j * H; let a = null, b = null; for (const q of l) { if (q.v <= y) a = q; else if (!b) b = q; } f[c] = a && b ? a[key] + ((b[key] - a[key]) * (y - a.v)) / Math.max(1e-9, b.v - a.v) : (a || b || { [key]: 0 })[key]; });
    const fixed = new Float64Array(list.length), own = new Uint8Array(list.length * 4); list.forEach((c, q) => { for (let k = 0; k < 4; k++) if (side[c] && side[c][k]) fixed[q] += w[q * 4 + k] * side[c][k][key]; else own[q * 4 + k] = 1; });
    const M = list.length, om = 1.9; for (let r = 0; r < ROUNDS; r++) { let most = 0; for (let q = 0; q < M; q++) { const c = list[q], z = q * 4; let v = fixed[q]; if (own[z]) v += w[z] * f[c - 1]; if (own[z + 1]) v += w[z + 1] * f[c + 1]; if (own[z + 2]) v += w[z + 2] * f[c + near[2]]; if (own[z + 3]) v += w[z + 3] * f[c + nx]; const d = v - f[c]; f[c] += om * d; if (d > most) most = d; else if (-d > most) most = -d; } if (most < (key === 'u' ? 2e-6 : 5e-4)) { f.rounds = r; break; } }
  };
  settle(u, 'u'); settle(s, 's');
  return { x0, y0, nx, ny, H, inside, u, s, list, loop };
}

const W = (t) => [((-t + 2) * t - 1) * t * 0.5, ((3 * t - 5) * t * t + 2) * 0.5, ((-3 * t + 4) * t + 1) * t * 0.5, (t - 1) * t * t * 0.5];
// The part of the grid past the two lines, bent as little as it can be while it carries the skin on from the inside, meets green and
// red at their own depths, and stays out of the wood nothing is taken from. (Least squares, by conjugate gradients.) `z` comes in
// with a rough guess there, and what is between the lines is left as it is.
function relax(z, { nx, ny, x0, y0, inside, past, air }, line) {
  const N = nx * ny, rough = z.slice(), held = new Uint8Array(N), rows = []; // each row: the places it adds up, their shares, what it should come to, and how much it counts
  for (let c = 0; c < N; c++) if (inside[c]) { let far = true; const j = (c / nx) | 0, i = c - j * nx; for (let n = -2; n <= 2 && far; n++) for (let m = -2; m <= 2; m++) if (!inside[(j + n) * nx + i + m]) { far = false; break; } held[c] = far ? 1 : 0; }
  const row = (at, by, to, w) => { if (at.some((c) => !held[c])) rows.push({ at, by, to, w }); };
  for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) {
    const c = j * nx + i; if (i && i < nx - 1) row([c - 1, c, c + 1], [1, -2, 1], 0, 1); if (j && j < ny - 1) row([c - nx, c, c + nx], [1, -2, 1], 0, 1); if (i < nx - 1 && j < ny - 1) row([c, c + 1, c + nx, c + nx + 1], [1, -1, -1, 1], 0, 2);
    if (inside[c]) row([c], [1], rough[c], 0.05); else row([c], [1], rough[c], air[c] ? 2e-4 : 3e-3 * Math.min(1, past[c] / 4));
  }
  for (const p of line) { const a = (p.x - x0) / H, b = (p.y - y0) / H, i = Math.floor(a), j = Math.floor(b), P = W(a - i), Q = W(b - j), at = [], by = []; for (let n = 0; n < 4; n++) for (let m = 0; m < 4; m++) { at.push((j + n - 1) * nx + i + m - 1); by.push(P[m] * Q[n]); } row(at, by, p.z, 12); }
  // all rows laid end to end, for speed
  const R = rows.length, from = new Int32Array(R + 1); rows.forEach((r, k) => { from[k + 1] = from[k] + r.at.length; }); const at = new Int32Array(from[R]), by = new Float64Array(from[R]), w = new Float64Array(R), sum = new Float64Array(R);
  const g = new Float64Array(N), dir = new Float64Array(N), Ad = new Float64Array(N), one = new Float64Array(N);
  rows.forEach((r, k) => { w[k] = r.w; let v = 0; r.at.forEach((c, m) => { at[from[k] + m] = c; by[from[k] + m] = r.by[m]; v += z[c] * r.by[m]; one[c] += r.w * r.by[m] * r.by[m]; }); const e = r.w * (r.to - v); r.at.forEach((c, m) => { g[c] += e * r.by[m]; }); });
  let rz = 0; for (let c = 0; c < N; c++) { if (held[c] || !one[c]) { g[c] = 0; one[c] = 0; continue; } one[c] = 1 / one[c]; dir[c] = g[c] * one[c]; rz += g[c] * dir[c]; } const first = rz;
  for (let n = 0; n < 40 && rz > 1e-5 * first; n++) {
    Ad.fill(0); for (let k = 0; k < R; k++) { let v = 0; for (let m = from[k]; m < from[k + 1]; m++) v += by[m] * dir[at[m]]; sum[k] = v * w[k]; for (let m = from[k]; m < from[k + 1]; m++) Ad[at[m]] += by[m] * sum[k]; }
    let dA = 0; for (let c = 0; c < N; c++) if (one[c]) dA += dir[c] * Ad[c]; const a = rz / dA; let next = 0; for (let c = 0; c < N; c++) if (one[c]) { z[c] += a * dir[c]; g[c] -= a * Ad[c]; next += g[c] * g[c] * one[c]; } const b = next / rz; rz = next; for (let c = 0; c < N; c++) if (one[c]) dir[c] = g[c] * one[c] + b * dir[c];
  }
  for (let c = 0; c < N; c++) if (!inside[c] && !air[c]) z[c] = Math.min(z[c], -0.06 * past[c]);
}

// The control heights of a cubic B-spline surface that passes through every height on the grid, one more all round than the grid has.
export const B = (t) => { const r = 1 - t; return [(r * r * r) / 6, (3 * t * t * t - 6 * t * t + 4) / 6, (3 * r * r * r - 6 * r * r + 4) / 6, (t * t * t) / 6]; };
export function polesOf(z, nx, ny) {
  const line = (n, get, put) => { // each height is a sixth of its neighbors' control heights and two thirds of its own; the ends run on straight
    const c = new Float64Array(n), e = new Float64Array(n); c[0] = get(0); for (let i = 1; i < n - 1; i++) { const m = 4 - e[i - 1]; e[i] = 1 / m; c[i] = (6 * get(i) - c[i - 1]) / m; } c[n - 1] = get(n - 1); for (let i = n - 2; i > 0; i--) c[i] -= e[i] * c[i + 1];
    put(-1, 2 * c[0] - c[1]); for (let i = 0; i < n; i++) put(i, c[i]); put(n, 2 * c[n - 1] - c[n - 2]);
  };
  const P = nx + 2, half = new Float64Array(P * ny), out = new Float64Array(P * (ny + 2));
  for (let j = 0; j < ny; j++) line(nx, (i) => z[j * nx + i], (i, v) => { half[j * P + i + 1] = v; }); for (let i = 0; i < P; i++) line(ny, (j) => half[j * P + i], (j, v) => { out[(j + 1) * P + i] = v; }); return out;
}
// A smooth curve that only ever rises, through places that do (Fritsch and Carlson's way of choosing its slopes).
function rising(x, y) {
  const n = x.length - 1, m = []; for (let i = 0; i < n; i++) m.push((y[i + 1] - y[i]) / (x[i + 1] - x[i]));
  const d = [m[0]]; for (let i = 1; i < n; i++) { const a = x[i] - x[i - 1], b = x[i + 1] - x[i], p = 2 * b + a, q = b + 2 * a; d.push((p + q) / (p / m[i - 1] + q / m[i])); } d.push(m[n - 1]);
  return (v) => { let i = 0, hi = n; while (hi - i > 1) { const c = (i + hi) >> 1; if (x[c] <= v) i = c; else hi = c; } const w = x[i + 1] - x[i], t = hold((v - x[i]) / w, 0, 1), r = 1 - t; return y[i] * r * r * (1 + 2 * t) + y[i + 1] * t * t * (3 - 2 * t) + w * t * r * (d[i] * r - d[i + 1] * t); };
}

const MADE = new WeakMap();
// The surface for a heel worked out by buildHeel: { depth(x, y), normal(x, y), region(d), deepest, ... }. Depths are in from the back
// face. Past red it goes on below 0 and past green deeper than there, so that whatever cuts with it passes cleanly through both.
export function heelField(design, h) {
  const most = design.body.thickness - 3, had = MADE.get(h); if (had && had.most === most) return had;
  const { x0, y0, nx, ny, inside, u, s, list, loop } = settled(h), N = nx * ny, z = new Float64Array(N), drop = (v) => Math.min(most, h.dropAt(v));
  const read = (f, x, y, only) => { // evenly between the four grid points round a place (`only`: of those between the lines; null when there are none)
    const a = (x - x0) / H, b = (y - y0) / H, i = Math.floor(a), j = Math.floor(b); if (i < 0 || j < 0 || i >= nx - 1 || j >= ny - 1) return null; const p = a - i, q = b - j; let v = 0, w = 0;
    for (const [k, m] of [[0, (1 - p) * (1 - q)], [1, p * (1 - q)], [nx, (1 - p) * q], [nx + 1, p * q]]) { const c = j * nx + i + k; if (only && !inside[c]) continue; v += f[c] * m; w += m; } return w > 0.999 ? v / w : null;
  };
  // how far the skin has risen along each yellow line, turned into how far along that line it is: the drawn curve is read by that
  // (only read where the grid all round a place lies between the lines; from there to a line's end it runs on smoothly)
  const K = 6, X = SPOTS.map((k) => h.at[k]), ways = SPOTS.map((k) => { const { a, o } = h.pairs[k], v = [0], t = [0]; for (let i = 1; i < K; i++) { const w = read(u, a.x + ((o.x - a.x) * i) / K, a.y + ((o.y - a.y) * i) / K, true); if (w === null || w < v[v.length - 1] + 0.02 || w > 0.98) continue; v.push(w); t.push(hold(i / K, Math.max(t[t.length - 1] + 0.02, w - BY[k] * w * (1 - w)), Math.min(0.99, w + BY[k] * w * (1 - w)))); } v.push(1); t.push(1); return rising(v, t); });
  const depthOf = (v, at) => { const i = at < X[1] ? 0 : 1, f = hold((at - X[i]) / (X[i + 1] - X[i]), 0, 1), e = f * f * (3 - 2 * f), t = ways[i](v) * (1 - e) + ways[i + 1](v) * e; return drop(at) * cutShape(t, h.cutAt(at)); };
  for (const c of list) z[c] = depthOf(hold(u[c], 0, 1), s[c]);
  // carried on past the two lines, at the slope it has there
  const body = h.body, past = new Float64Array(N), air = new Uint8Array(N);
  for (let c = 0; c < N; c++) if (!inside[c]) {
    const j = (c / nx) | 0, x = x0 + (c - j * nx) * H, y = y0 + j * H; let q = null, d = Infinity; for (const p of loop) { const v = (p.x - x) * (p.x - x) + (p.y - y) * (p.y - y); if (v < d) { d = v; q = p; } } d = Math.sqrt(d);
    const out = q.u === 1 && !(d > 0.8 && pointInPoly({ x, y }, body)), far = Math.min(d, 5), l = Math.max(d, 1e-6), step = Math.max(1.2, Math.min(far, 3)), back = read(z, q.x + ((q.x - x) / l) * step, q.y + ((q.y - y) / l) * step, true), D = out ? drop(q.s) : 0, slope = back === null ? 0 : Math.abs(D - back) / step;
    z[c] = out ? D + far * hold(slope, 0.02, 1.5) : -far * hold(slope, 0.1, 1.5); past[c] = d; if (out) air[c] = 1;
  }
  relax(z, { nx, ny, x0, y0, inside, past, air }, loop.map((p) => ({ x: p.x, y: p.y, z: p.u === 1 ? drop(p.s) : 0 })));
  // one smooth surface through the grid (a cubic B-spline each way; the CAD solid is given these same numbers, step.js)
  const poles = polesOf(z, nx, ny), P = nx + 2;
  const depth = (x, y) => { const a = (x - x0) / H, b = (y - y0) / H; if (!(a >= 0 && b >= 0 && a <= nx - 1 && b <= ny - 1)) return -1; const i = Math.min(nx - 2, Math.floor(a)), j = Math.min(ny - 2, Math.floor(b)), p = B(a - i), q = B(b - j); let v = 0; for (let n = 0; n < 4; n++) { const r = (j + n) * P + i; v += q[n] * (p[0] * poles[r] + p[1] * poles[r + 1] + p[2] * poles[r + 2] + p[3] * poles[r + 3]); } return v; };
  const normal = (x, y) => { const e = 0.3, gx = (depth(x + e, y) - depth(x - e, y)) / (2 * e), gy = (depth(x, y + e) - depth(x, y - e)) / (2 * e), l = Math.hypot(gx, gy, 1); return [gx / l, gy / l, -1 / l]; }; // (out of the wood, which is down)
  // the same on a grid twice as fine, for its level curves
  const fx = 2 * nx - 1, fy = 2 * ny - 1, fine = new Float64Array(fx * fy); for (let j = 0; j < fy; j++) for (let i = 0; i < fx; i++) fine[j * fx + i] = depth(x0 + (i * H) / 2, y0 + (j * H) / 2);
  const cut = new Map();
  // Everywhere deeper than `d`, as closed loops. (Clipped to the body by whoever asks: past green it carries on.)
  const region = (d) => { const k = Math.round(d * 1e5); if (!cut.has(k)) cut.set(k, levels(fine, fx, fy, H / 2, x0, y0, d)); return cut.get(k); };
  const rim = h.rim.map((p) => ({ x: p.x, y: p.y, d: drop(p.s) })), deepest = Math.max(...rim.map((p) => p.d));
  const made = { most, x0, y0, nx, ny, H, z, poles, depth, normal, region, rim, deepest, drop }; MADE.set(h, made); return made;
}

// Loops round everything above `d` on a grid of heights, with whatever runs off the grid closed along its edge.
export function levels(f, nx, ny, H, x0, y0, d) {
  const at = (i, j) => (i < 0 || j < 0 || i >= nx || j >= ny ? -1e3 : f[j * nx + i] - d), next = new Map(), pts = new Map(), W = nx + 2, id = (i, j, e) => ((j + 1) * W + i + 1) * 2 + e;
  // a crossing on the grid's line from (i, j) to the right (e = 0) or up (e = 1)
  const cross = (i, j, e) => { const k = id(i, j, e); if (!pts.has(k)) { const a = at(i, j), b = e ? at(i, j + 1) : at(i + 1, j), edge = a === -1e3 || b === -1e3, t = edge ? (a === -1e3 ? 0.999 : 0.001) : a / (a - b); pts.set(k, { x: x0 + (i + (e ? 0 : t)) * H, y: y0 + (j + (e ? t : 0)) * H }); } return k; };
  for (let j = -1; j < ny; j++) for (let i = -1; i < nx; i++) {
    if (i >= 0 && j >= 0 && i < nx - 1 && j < ny - 1) { const o = j * nx + i, w = f[o] > d; if (w === f[o + 1] > d && w === f[o + nx] > d && w === f[o + nx + 1] > d) continue; } // (nearly everywhere)
    const a = at(i, j) > 0, b = at(i + 1, j) > 0, c = at(i + 1, j + 1) > 0, e = at(i, j + 1) > 0; if (a === b && b === c && c === e) continue;
    // the four sides in turn, counterclockwise: the loop comes in where it goes from wood to cut and leaves where it goes back
    const S = [[a, b, i, j, 0], [b, c, i + 1, j, 1], [c, e, i, j + 1, 0], [e, a, i, j, 1]], ins = [], outs = []; S.forEach(([p, q, m, n, w], k) => { if (p !== q) (p ? outs : ins).push([k, cross(m, n, w)]); });
    // (kept to the left: from where the side goes out of the cut to where it next comes back into it)
    for (const [k, from] of outs) { const to = ins.length === 1 ? ins[0] : ins.reduce((x, y) => (((y[0] - k + 4) % 4) < ((x[0] - k + 4) % 4) ? y : x)); next.set(from, to[1]); }
  }
  const loops = []; for (const start of [...next.keys()]) { if (!next.has(start)) continue; const loop = []; let k = start; while (next.has(k)) { loop.push(pts.get(k)); const n = next.get(k); next.delete(k); k = n; } if (loop.length > 2) loops.push(loop); } return loops;
}

// The heel as the rest of the app sees it, beside the bevels cut into the back (backside.js).
export function heelPart(design, h) {
  const field = heelField(design, h), line = h.foot.map(({ x, y }) => ({ x, y })), edge = h.rim.map(({ x, y }) => ({ x, y })), m = line.length >> 1;
  return { id: 'heel', heel: true, twin: false, name: 'Neck heel', drop: field.deepest, deepest: field.deepest, depths: h.depth.map((d) => Math.min(d, field.most)), field, crosses: false, lost: false, area: [[...edge, ...line.slice(1, -1).reverse()]], views: [{ id: 'heel', twin: false, line, edge, mid: { line: line[m], edge: edge[m] } }] };
}
