// A carved top, shaped by its topographic lines (data/carve.js has the owner's words).
//
// Three things make the surface:
//   - the rim: a level band round the edge of the body, `drop` below the middle. It stays level, so a binding channel or a roundover
//     runs round it as it would on a flat top.
//   - the flat: a closed line, drawn like any other outline, inside which the top is left at its full height for the bridge and pickups.
//   - between them the top falls away. A number that is 0 on the flat and 1 on the rim is let settle evenly in between, as for the neck heel
//     (heelfield.js), and a slope drawn from the side says how deep each value of it is.
//
// The topographic lines are read off that one surface, so they cannot cross or tangle. Taking hold of one and dragging it moves the
// value that was there to the new place (`pulls`), and the wood around goes with it, less and less with distance. The values are
// moved on a scale that has no ends, so however hard a line is pulled the top still falls all the way from the flat to the rim.
//
// Everything reads the same smooth face: the slices behind the picture and the weight, the CAD solid, the lines in the files.
import { bbox, nest, pointInPoly, distToPoly, densify } from '../core/poly.js';
import { largestOuter, loops, offset, regionArea, difference } from '../core/clip.js';
import { outlinePolygon, node, expandOutline } from '../core/path.js';
import { cutShape, safeCut } from './profile.js';
import { polesOf, levels, B } from './heelfield.js';
import { CARVE_START, CARVE_LEAST } from '../data/carve.js';

const H = 3, MARGIN = 5 * H; // the grid's spacing, and how far it reaches past the rim (mm)
const hold = (v, a, b) => Math.max(a, Math.min(b, v)), num = (v, d) => (Number.isFinite(v) ? v : d);

export function cleanCarve(raw, T) {
  const c = { on: false, ...CARVE_START, flat: null, pulls: [], ...(raw || {}) }, most = Math.max(1, T - 8);
  return {
    on: !!c.on, drop: hold(num(c.drop, CARVE_START.drop), 0.5, most), rim: hold(num(c.rim, CARVE_START.rim), 0, 60), dip: hold(num(c.dip, 0), 0, 8), dipAt: hold(num(c.dipAt, CARVE_START.dipAt), 0.4, 0.95),
    cut: safeCut(Array.isArray(c.cut) && c.cut.length === 4 && c.cut.every(Number.isFinite) ? c.cut : CARVE_START.cut).map((v) => Math.round(v * 1e4) / 1e4), reach: hold(num(c.reach, CARVE_START.reach), 15, 150), step: hold(num(c.step, CARVE_START.step), 0.25, 20),
    flat: c.flat && Array.isArray(c.flat.nodes) && c.flat.nodes.length > 2 ? c.flat : null,
    pulls: (Array.isArray(c.pulls) ? c.pulls : []).filter((p) => p && Number.isFinite(p.x) && Number.isFinite(p.y) && Number.isFinite(p.t)).slice(0, 60).map((p) => ({ x: p.x, y: p.y, t: hold(p.t, 0.02, 0.98) })),
  };
}
export const carved = (design) => !!(design.body.carve && design.body.carve.on);
// How far the body's edge sits below the flat middle of the top.
export const edgeDrop = (design) => (carved(design) ? design.body.carve.drop : 0);

// The flat to start with: a long round-ended shape over the bridge and pickups.
export function startFlat(design, outline) {
  const b = bbox(outline), mouth = Math.max(0, ...outline.map((p, i) => { const q = outline[(i + 1) % outline.length]; return p.x * q.x <= 0 && p.x !== q.x ? p.y + ((q.y - p.y) * p.x) / (p.x - q.x) : -1e9; })), land = design.body.carve.rim, y0 = Math.max(-62, b.y0 + land + 40), r = (v) => Math.round(v * 100) / 100;
  const made = (top, half) => { const m = (y0 + top) / 2, l = (top - y0) / 2; return { symmetric: false, nodes: [node(0, r(top), r(-half * 0.62), 0, r(half * 0.62), 0), node(half, r(m), 0, r(l * 0.72), 0, r(-l * 0.72)), node(0, r(y0), r(half * 0.62), 0, r(-half * 0.62), 0), node(-half, r(m), 0, r(-l * 0.72), 0, r(l * 0.72))] }; };
  // (made shorter, then narrower, until it leaves room for the slope all round)
  let top = Math.min(mouth, b.y1) - land - 30, half = Math.min(46, r(b.w * 0.17)), best = null;
  for (let k = 0; k < 24; k++) { best = made(top, half); const line = outlinePolygon(best, 0.2); if (line.every((p) => pointInPoly(p, outline) && distToPoly(p, outline).d > land + 22)) break; if (k % 3 === 2) half = Math.max(24, half - 3); else top = Math.max(y0 + 60, top - 6); }
  return best;
}

// How deep the top is at each value from the flat (0) to the rim (1).
export function carveDepth(c, t) {
  if (t <= 0) return 0;
  if (!(c.dip > 0.01)) return c.drop * cutShape(Math.min(1, t), c.cut);
  if (t <= c.dipAt) return (c.drop + c.dip) * cutShape(t / c.dipAt, c.cut);
  const f = Math.min(1, (t - c.dipAt) / (1 - c.dipAt)); return c.drop + c.dip * (1 - f * f * (3 - 2 * f));
}

// ---- the even skin between the flat and the rim ----
function settle(rim, flat) {
  const b = bbox(rim), x0 = Math.floor((b.x0 - MARGIN) / H) * H, y0 = Math.floor((b.y0 - MARGIN) / H) * H, nx = Math.ceil((b.x1 + MARGIN - x0) / H) + 1, ny = Math.ceil((b.y1 + MARGIN - y0) / H) + 1, N = nx * ny;
  const rows = Array.from({ length: ny }, () => []), cols = Array.from({ length: nx }, () => []);
  for (const [loop, u] of [[rim, 1], [flat, 0]]) loop.forEach((p, i) => {
    const q = loop[(i + 1) % loop.length], scan = (a, e, c, d, lines, zero) => { const lo = Math.ceil((Math.min(a, e) - zero) / H), hi = Math.ceil((Math.max(a, e) - zero) / H) - 1; for (let k = lo; k <= hi; k++) if (lines[k]) lines[k].push({ v: c + ((d - c) * (zero + k * H - a)) / (e - a), u }); };
    if (p.y !== q.y) scan(p.y, q.y, p.x, q.x, rows, y0); if (p.x !== q.x) scan(p.x, q.x, p.y, q.y, cols, x0);
  });
  for (const l of [...rows, ...cols]) l.sort((a, e) => a.v - e.v);
  const inside = new Uint8Array(N), u = new Float64Array(N).fill(-1); // (inside: between the two lines; -1 past the rim, -2 on the flat)
  rows.forEach((l, j) => { for (let k = 0; k + 1 < l.length; k += 2) for (let i = Math.max(0, Math.ceil((l[k].v - x0) / H)); i <= Math.min(nx - 1, Math.floor((l[k + 1].v - x0) / H)); i++) inside[j * nx + i] = 1; });
  const list = []; for (let c = 0; c < N; c++) if (inside[c]) list.push(c);
  const M = list.length, w = new Float64Array(M * 4), fixed = new Float64Array(M);
  const meets = (l, at, way) => { let best = null; for (const c of l) { const d = (c.v - at) * way; if (d >= 0 && d < H && (!best || d < best.d)) best = { d, u: c.u }; } return best; };
  list.forEach((c, q) => {
    const j = (c / nx) | 0, i = c - j * nx, x = x0 + i * H, y = y0 + j * H, hit = [meets(rows[j], x, -1), meets(rows[j], x, 1), meets(cols[i], y, -1), meets(cols[i], y, 1)], [a, e, d, f] = hit.map((h) => (h ? Math.max(0.03 * H, h.d) : H));
    const v = [2 / (a * (a + e)), 2 / (e * (a + e)), 2 / (d * (d + f)), 2 / (f * (d + f))], t = v[0] + v[1] + v[2] + v[3]; for (let k = 0; k < 4; k++) if (hit[k]) fixed[q] += (v[k] / t) * hit[k].u; else w[q * 4 + k] = v[k] / t;
    u[c] = 0.5;
  });
  for (let r = 0; r < 400; r++) { let most = 0; for (let q = 0; q < M; q++) { const c = list[q], z = q * 4, d = fixed[q] + w[z] * u[c - 1] + w[z + 1] * u[c + 1] + w[z + 2] * u[c - nx] + w[z + 3] * u[c + nx] - u[c]; u[c] += 1.9 * d; if (Math.abs(d) > most) most = Math.abs(d); } if (most < 2e-5) break; }
  const f = bbox(flat); for (let c = 0; c < N; c++) if (!inside[c]) { const j = (c / nx) | 0, x = x0 + (c - j * nx) * H, y = y0 + j * H; if (x >= f.x0 && x <= f.x1 && y >= f.y0 && y <= f.y1 && pointInPoly({ x, y }, flat)) u[c] = -2; }
  // each grid point past the rim and close to it, with the place as far inside as it is outside
  const past = []; for (let c = 0; c < N; c++) if (u[c] === -1) { const j = (c / nx) | 0, p = { x: x0 + (c - j * nx) * H, y: y0 + j * H }; if (near(p)) past.push(c); }
  function near(p) { const i = Math.round((p.x - x0) / H), j = Math.round((p.y - y0) / H); for (let m = -4; m <= 4; m++) for (let n = -4; n <= 4; n++) { const a = i + n, e = j + m; if (a >= 0 && e >= 0 && a < nx && e < ny && inside[e * nx + a]) return true; } return false; }
  const deep = new Uint8Array(N); for (let c = nx + 1; c < N - nx - 2; c++) deep[c] = [0, 1, nx, nx + 1, -1, -nx, 2, 2 * nx].every((k) => u[c + k] !== -1) ? 1 : 0; // (grid squares well inside the rim)
  return { x0, y0, nx, ny, inside, u, list, deep, past: past.map((c) => { const j = (c / nx) | 0, x = x0 + (c - j * nx) * H, y = y0 + j * H, q = closest({ x, y }, rim); return { c, x: 2 * q.x - x, y: 2 * q.y - y }; }) };
}
function closest(p, loop) { let best = null, d = Infinity; for (let i = 0; i < loop.length; i++) { const a = loop[i], b = loop[(i + 1) % loop.length], dx = b.x - a.x, dy = b.y - a.y, l = dx * dx + dy * dy, t = l ? hold(((p.x - a.x) * dx + (p.y - a.y) * dy) / l, 0, 1) : 0, x = a.x + dx * t, y = a.y + dy * t, e = (x - p.x) ** 2 + (y - p.y) ** 2; if (e < d) { d = e; best = { x, y }; } } return best; }

const logit = (v) => Math.log(v / (1 - v)), back = (v) => 1 / (1 + Math.exp(-v)), LO = 0.02, HI = 0.98;
// The moved values: a smooth push that carries each pulled place exactly to the value it was given.
function pushOf(pulls, reach, at, soft) {
  if (!pulls.length) return () => 0;
  const n = pulls.length, k = 1 / (2 * reach * reach), A = pulls.map((p, i) => [...pulls.map((q, j) => Math.exp(-((p.x - q.x) ** 2 + (p.y - q.y) ** 2) * k) + (i === j ? 1e-3 : 0)), (soft[i] || 1) * hold(logit(p.t) - logit(hold(at(p.x, p.y), LO, HI)), -5, 5)]);
  for (let i = 0; i < n; i++) { let m = i; for (let r = i + 1; r < n; r++) if (Math.abs(A[r][i]) > Math.abs(A[m][i])) m = r; [A[i], A[m]] = [A[m], A[i]]; for (let r = i + 1; r < n; r++) { const f = A[r][i] / A[i][i]; if (f) for (let c = i; c <= n; c++) A[r][c] -= f * A[i][c]; } }
  const w = Array(n).fill(0); for (let i = n - 1; i >= 0; i--) { let v = A[i][n]; for (let c = i + 1; c < n; c++) v -= A[i][c] * w[c]; w[i] = v / A[i][i]; }
  return (x, y) => { let v = 0; for (let i = 0; i < n; i++) { const d = ((x - pulls[i].x) ** 2 + (y - pulls[i].y) ** 2) * k; if (d < 16) v += w[i] * Math.exp(-d); } return hold(v, -6, 6); };
}

// The surface's heights on a grid `F` times as fine, across and then along (many times quicker than one place at a time).
function finer(poles, nx, ny, F) {
  const P = nx + 2, fx = F * (nx - 1) + 1, fy = F * (ny - 1) + 1, half = new Float64Array(fx * (ny + 2)), out = new Float64Array(fx * fy), at = (k, n) => { const i = Math.min(n - 2, Math.floor(k / F)); return [i, B(k / F - i)]; };
  for (let i = 0; i < fx; i++) { const [a, [p, q, r, s]] = at(i, nx); for (let j = 0; j < ny + 2; j++) { const o = j * P + a; half[j * fx + i] = p * poles[o] + q * poles[o + 1] + r * poles[o + 2] + s * poles[o + 3]; } }
  for (let j = 0; j < fy; j++) { const [a, [p, q, r, s]] = at(j, ny), o = a * fx; for (let i = 0; i < fx; i++) out[j * fx + i] = p * half[o + i] + q * half[o + fx + i] + r * half[o + 2 * fx + i] + s * half[o + 3 * fx + i]; }
  return out;
}

const SKINS = []; // the last few settled skins: a pull or a new slope does not settle it again
function skinFor(rim, flat) {
  const key = [rim, flat].map((l) => l.length + ':' + l.reduce((h, p) => (h * 31 + Math.round(p.x * 1e3) * 7 + Math.round(p.y * 1e3)) % 2147483647, 7)).join('|'), had = SKINS.find((s) => s.key === key); if (had) return had.skin;
  const skin = settle(rim, flat); SKINS.unshift({ key, skin }); SKINS.length = Math.min(SKINS.length, 4); return skin;
}

// The surface: null with no carve; { why } when it cannot be made; otherwise { depth(x, y), normal(x, y), region(d), rim, flat, value(x, y), ... }.
// `depth` is how far below the body's full height the top is at a place: 0 on the flat, `drop` on the rim.
export function buildCarve(design, outline, tol = 0.02, land = 0, soft = []) {
  if (!carved(design)) return null;
  const c = design.body.carve, flatLine = c.flat || startFlat(design, outline), flat = outlinePolygon(flatLine, 0.05), wide = Math.max(c.rim, land), step = 0.4;
  const rim0 = wide > 0.01 ? largestOuter(offset([outline], -wide, 0.02)) : outline, base = { drop: c.drop, flatLine, flatNodes: expandOutline(flatLine), land: wide, flat };
  if (!rim0 || rim0.length < 8) return { ...base, why: 'rim' };
  const rim = densify(rim0, step * 4);
  if (regionArea(difference([flat], [rim0])) > 0.5 || flat.some((p, i) => i % 3 === 0 && distToPoly(p, rim0).d < CARVE_LEAST.flatToRim)) return { ...base, rim: rim0, why: 'flat' };
  const S = skinFor(rim, flat), { x0, y0, nx, ny, inside, u } = S, N = nx * ny;
  const plain = (x, y) => { // the settled value at a place, before any pull
    const a = (x - x0) / H, b = (y - y0) / H, i = Math.floor(a), j = Math.floor(b); if (i < 0 || j < 0 || i >= nx - 1 || j >= ny - 1) return 1;
    const p = a - i, q = b - j; let v = 0; for (const [k, m] of [[0, (1 - p) * (1 - q)], [1, p * (1 - q)], [nx, (1 - p) * q], [nx + 1, p * q]]) { const e = u[j * nx + i + k]; v += m * (e === -1 ? 1 : e === -2 ? 0 : e); } return v;
  };
  const push = pushOf(c.pulls, c.reach, plain, soft), moved = (v, x, y) => { if (v <= 1e-6) return 0; if (v >= 1 - 1e-6) return 1; const s = push(x, y); return s ? back(logit(v) + s) : v; };
  const value = (x, y) => moved(plain(x, y), x, y), z = new Float64Array(N).fill(c.drop);
  for (let e = 0; e < N; e++) if (inside[e]) { const j = (e / nx) | 0; z[e] = carveDepth(c, moved(u[e], x0 + (e - j * nx) * H, y0 + j * H)); } else if (u[e] === -2) z[e] = 0;
  for (const p of S.past) z[p.c] = 2 * c.drop - carveDepth(c, value(p.x, p.y)); // (carried on past the rim at the slope it has there)
  const poles = polesOf(z, nx, ny), P = nx + 2, on = rim.map((p) => { const a = (p.x - x0) / H, b = (p.y - y0) / H, i = Math.floor(a), j = Math.floor(b), q = B(a - i), r = B(b - j), at = [], by = []; let sum = 0; for (let n = 0; n < 4; n++) for (let m = 0; m < 4; m++) { at.push((j + n) * P + i + m); const w = q[m] * r[n]; by.push(w); sum += w * w; } return { at, by, sum }; });
  // the surface is brought onto the rim exactly, so that it and the level band share one edge
  // (where a hard pull beside a tight corner of the rim will not let it, that pull is eased off until it does)
  let most = 0, worst = 0; for (let k = 0; k < 240; k++) { most = 0; for (let n = 0; n < on.length; n++) { const { at, by, sum } = on[n]; let r = c.drop; for (let m = 0; m < 16; m++) r -= poles[at[m]] * by[m]; if (Math.abs(r) > most) { most = Math.abs(r); worst = n; } r /= sum; for (let m = 0; m < 16; m++) poles[at[m]] += r * by[m]; } if (most < (k < 40 ? 5e-4 : 4e-3)) break; }
  if (most > 0.02 && c.pulls.length && Math.min(1, ...soft) > 0.05) { const w = rim[worst]; let near = c.pulls.map((p) => Math.hypot(p.x - w.x, p.y - w.y) < 2.2 * c.reach); if (!near.some(Boolean)) near = near.map(() => true); return buildCarve(design, outline, tol, land, c.pulls.map((p, i) => (soft[i] || 1) * (near[i] ? 0.6 : 1))); }
  const depth = (x, y) => { const a = (x - x0) / H, b = (y - y0) / H; if (!(a >= 0 && b >= 0 && a <= nx - 1 && b <= ny - 1)) return c.drop; const i = Math.min(nx - 2, Math.floor(a)), j = Math.min(ny - 2, Math.floor(b)), p = B(a - i), q = B(b - j); let v = 0; for (let n = 0; n < 4; n++) { const r = (j + n) * P + i; v += q[n] * (p[0] * poles[r] + p[1] * poles[r + 1] + p[2] * poles[r + 2] + p[3] * poles[r + 3]); } return v; };
  const normal = (x, y) => { const e = 0.4, gx = (depth(x + e, y) - depth(x - e, y)) / (2 * e), gy = (depth(x, y + e) - depth(x, y - e)) / (2 * e), l = Math.hypot(gx, gy, 1); return [gx / l, gy / l, 1 / l]; };
  let fine = null; const cut = new Map(), F = 2, fx = F * (nx - 1) + 1, fy = F * (ny - 1) + 1;
  // everywhere deeper than `d`, as a region (it runs on past the rim: clip it to `rim`)
  const region = (d) => { const k = Math.round(d * 1e5); if (!cut.has(k)) { if (!fine) fine = finer(poles, nx, ny, F); cut.set(k, nest(levels(fine, fx, fy, H / F, x0, y0, d))); } return cut.get(k); };
  const inRim = (x, y) => pointInPoly({ x, y }, rim0);
  return { ...base, c, skin: S, rim: rim0, x0, y0, nx, ny, H, poles, depth, normal, region, value, deepest: c.drop + c.dip, at: (x, y) => (inRim(x, y) ? hold(depth(x, y), 0, c.drop + c.dip) : c.drop) };
}

// The topographic lines: [{ d, lines: [[{x, y}...]] }], each piece clipped to the carved part of the top. (Read when it is drawn.)
export function topoLines(f, step = f.c.step) {
  if (f.why) return [];
  const out = [], lowest = f.deepest; for (let k = 1; k * step < lowest - 0.02; k++) {
    const d = k * step, lines = []; if (Math.abs(d - f.drop) < 0.02 && !(f.c.dip > 0.01)) continue;
    for (const loop of loops(f.region(d))) { // (a loop round the deeper part: the piece along the grid's own edge is not a line of the top)
      let run = []; const n = loop.length, on = loop.map((p) => { const o = Math.floor((p.y - f.y0) / H) * f.nx + Math.floor((p.x - f.x0) / H); return f.skin.deep[o] === 1 || pointInPoly(p, f.rim); }), from = on.indexOf(false); if (from < 0) { lines.push([...loop, loop[0]]); continue; }
      for (let q = 1; q <= n; q++) { const i = (from + q) % n; if (on[i]) run.push(loop[i]); else { if (run.length > 2) lines.push(run); run = []; } }
    }
    if (lines.length) out.push({ d, lines });
  } return out;
}

// ---- moving a line ----
// Takes hold of the top at `from`: the pull already there, or a new one with the value the top has at that place.
export function grabPull(f, pulls, from, within) {
  let i = -1, d = within; pulls.forEach((p, k) => { const e = Math.hypot(p.x - from.x, p.y - from.y); if (e < d) { d = e; i = k; } });
  if (i >= 0) return { i, pulls };
  const t = f.value(from.x, from.y); if (!(t > LO && t < HI) || pulls.length >= 60) return null;
  return { i: pulls.length, pulls: [...pulls, { x: from.x, y: from.y, t }] };
}
// Kept on the slope: off the flat, and inside the rim, with room for the wood to come down in (never steeper than about 55 degrees).
export function movePull(f, pulls, i, to) {
  let p = { x: to.x, y: to.y }; const v = distToPoly(p, f.rim).d, deep = hold(carveDepth(f.c, pulls[i].t), 0, f.drop), off = Math.max(2, (f.drop - deep) * 0.7), on = Math.max(2, deep * 0.7);
  if (!pointInPoly(p, f.rim) || v < off) { const q = closest(p, f.rim), n = inward(f.rim, q); p = { x: q.x + n.x * off, y: q.y + n.y * off }; }
  if (pointInPoly(p, f.flat) || distToPoly(p, f.flat).d < on) { const q = closest(p, f.flat), n = inward(f.flat, q); p = { x: q.x - n.x * on, y: q.y - n.y * on }; }
  return pulls.map((q, k) => (k === i ? { ...q, x: Math.round(p.x * 100) / 100, y: Math.round(p.y * 100) / 100 } : q));
}
function inward(loop, q) { let best = { x: 0, y: 1 }, d = Infinity; for (let i = 0; i < loop.length; i++) { const a = loop[i], b = loop[(i + 1) % loop.length], m = Math.hypot(b.x - a.x, b.y - a.y); if (m < 1e-6) continue; const t = hold(((q.x - a.x) * (b.x - a.x) + (q.y - a.y) * (b.y - a.y)) / (m * m), 0, 1), e = Math.hypot(a.x + (b.x - a.x) * t - q.x, a.y + (b.y - a.y) * t - q.y); if (e < d) { d = e; best = { x: -(b.y - a.y) / m, y: (b.x - a.x) / m }; } } return pointInPoly({ x: q.x + best.x * 0.3, y: q.y + best.y * 0.3 }, loop) ? best : { x: -best.x, y: -best.y }; }

// ---- what the panel and the views do to it ----
export const setCarve = (d, patch) => ({ ...d, body: { ...d.body, carve: { ...d.body.carve, ...patch } } });
// Turned on, it takes the place of the bevel round the top edge and of the arm bevel.
export const turnCarve = (d, on) => { const q = setCarve(d, { on }); return on ? { ...q, body: { ...q.body, edgeBevel: { ...q.body.edgeBevel, on: false } }, contours: { ...q.contours, arm: { ...q.contours.arm, on: false } } } : q; };
// The value whose depth is `d`, on the way down from the flat.
export function valueAt(c, d) { let lo = 0, hi = c.dip > 0.01 ? c.dipAt : 1; for (let k = 0; k < 40; k++) { const m = (lo + hi) / 2; if (carveDepth(c, m) < d) lo = m; else hi = m; } return hold((lo + hi) / 2, LO, HI); }

// A quick skin of the body with its carved top, for while something is being dragged: { positions, normals }. The grid's own squares, with
// the places just outside the rim brought onto it, the level band, and the wall down to the back. No pockets.
export function carvePatch(f, outline, T, triangles) {
  const { x0, y0, nx, ny } = f, S = f.skin, at = new Float64Array(nx * ny * 2), ok = new Uint8Array(nx * ny), pos = [], nor = [], E = T - f.drop;
  for (let e = 0; e < nx * ny; e++) if (S.u[e] !== -1) { ok[e] = 1; const j = (e / nx) | 0; at[2 * e] = x0 + (e - j * nx) * H; at[2 * e + 1] = y0 + j * H; }
  for (const p of S.past) { const j = (p.c / nx) | 0, i = p.c - j * nx, x = x0 + i * H, y = y0 + j * H; if ([-1, 0, 1].some((m) => [-1, 0, 1].some((n) => ok[p.c + m * nx + n] === 1))) { ok[p.c] = 2; at[2 * p.c] = (x + p.x) / 2; at[2 * p.c + 1] = (y + p.y) / 2; } }
  const was = new Map(), put = (e) => { let v = was.get(e); if (!v) { const x = at[2 * e], y = at[2 * e + 1]; v = [x, y, T - f.depth(x, y), ...f.normal(x, y)]; was.set(e, v); } pos.push(v[0], v[1], v[2]); nor.push(v[3], v[4], v[5]); };
  for (let j = 0; j + 1 < ny; j++) for (let i = 0; i + 1 < nx; i++) { const a = j * nx + i, q = [a, a + 1, a + nx + 1, a + nx]; if (!q.every((e) => ok[e]) || q.every((e) => ok[e] === 2)) { const r = q.filter((e) => ok[e]); if (r.length === 3 && r.some((e) => ok[e] === 1)) r.forEach(put); continue; } for (const k of [0, 1, 2, 0, 2, 3]) put(q[k]); }
  for (const e of difference([outline], [f.rim])) for (const { all, tris } of triangles(e.outer, e.holes)) for (const t of tris) { let p = t.map((k) => all[k]); if ((p[1].x - p[0].x) * (p[2].y - p[0].y) - (p[2].x - p[0].x) * (p[1].y - p[0].y) < 0) p = [p[0], p[2], p[1]]; for (const q of p) { pos.push(q.x, q.y, E); nor.push(0, 0, 1); } }
  const area = outline.reduce((v, p, i) => { const q = outline[(i + 1) % outline.length]; return v + p.x * q.y - q.x * p.y; }, 0), way = area > 0 ? 1 : -1;
  outline.forEach((p, i) => { const q = outline[(i + 1) % outline.length], l = Math.hypot(q.x - p.x, q.y - p.y) || 1, n = [(way * (q.y - p.y)) / l, (-way * (q.x - p.x)) / l, 0], [a, b] = way > 0 ? [p, q] : [q, p]; for (const [r, z] of [[a, 0], [b, 0], [b, E], [a, 0], [b, E], [a, E]]) { pos.push(r.x, r.y, z); nor.push(...n); } });
  return { positions: new Float32Array(pos), normals: new Float32Array(nor) };
}
