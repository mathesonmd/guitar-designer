// A quick picture of the back of the body round the neck heel, for shaping it by hand: the contour's own skin, the flat of
// the back up to it and the walls. It leaves out the roundovers, the pockets and the
// screws; the sliced solid (solid.js) takes its place as soon as the hand is still.
import { ShapeUtils, Vector2 } from 'three';
import { toRegion, intersect } from '../core/clip.js';
import { signedArea } from '../core/poly.js';

const STEPS = 20;
export function heelPatch(design, g) {
  const T = design.body.thickness, pos = [], nor = [], e = g.backParts.find((p) => p.heel && p.deepest > 0) || null;
  const tri = (a, b, c, na, nb, nc) => { pos.push(...a, ...b, ...c); nor.push(...na, ...nb, ...nc); };
  const flat = (region, z, up) => { for (const r of region) { const v = (q) => q.map((p) => new Vector2(p.x, p.y)), o = signedArea(r.outer) < 0 ? r.outer.slice().reverse() : r.outer, hs = r.holes.map((h) => (signedArea(h) > 0 ? h.slice().reverse() : h)), all = [...o, ...hs.flat()], n = [0, 0, up]; for (const [i, j, k] of ShapeUtils.triangulateShape(v(o), hs.map(v))) { const p = [all[i], all[j], all[k]].map((q) => [q.x, q.y, z]), s = (p[1][0] - p[0][0]) * (p[2][1] - p[0][1]) - (p[1][1] - p[0][1]) * (p[2][0] - p[0][0]); if ((s > 0) === (up > 0)) tri(p[0], p[1], p[2], n, n, n); else tri(p[0], p[2], p[1], n, n, n); } } };
  const wall = (poly, low, high) => { const ccw = signedArea(poly) > 0, n = poly.length, out = poly.map((p, i) => { const a = poly[(i - 1 + n) % n], b = poly[(i + 1) % n], l = Math.hypot(b.x - a.x, b.y - a.y) || 1, s = ccw ? 1 : -1; return [(s * (b.y - a.y)) / l, (-s * (b.x - a.x)) / l, 0]; });
    for (let i = 0; i < n; i++) { const j = (i + 1) % n, p = poly[i], q = poly[j], a = [p.x, p.y, low(i)], b = [q.x, q.y, low(j)], c = [q.x, q.y, high], d = [p.x, p.y, high]; if (ccw) { tri(a, b, c, out[i], out[j], out[j]); tri(a, c, d, out[i], out[j], out[i]); } else { tri(b, a, d, out[j], out[i], out[i]); tri(b, d, c, out[j], out[i], out[j]); } } };
  const under = toRegion([g.outline]), rim = [];
  if (!e) { flat(under, 0, -1); wall(g.outline, () => 0, T); } else {
    flat(intersect(under, toRegion([e.innerPoly])), 0, -1);
    // the skin itself, from the inner line to the body's edge, joined to the walls below it
    const S = e.samples, n = S.length, ccw = signedArea(S.map((s) => s.o)) > 0, rows = S.map((s, i) => {
      // (the last section lies square off the edge, not in line with the pair, so where the pair crosses the edge is looked for)
      const L = Math.hypot(s.b.x - s.a.x, s.b.y - s.a.y), dx = s.b.x - s.a.x, dy = s.b.y - s.a.y; let lam = Math.min(1, Math.hypot(s.o.x - s.a.x, s.o.y - s.a.y) / (L || 1)), off = Infinity; // (beside the neck the edge runs nearly the same way, and it is crossed well before)
      if (Math.hypot(s.o.x - s.a.x, s.o.y - s.a.y) > 0.3) for (let k = -60; k < 60; k++) {
        const p = S[(i + k + n) % n].o, q = S[(i + k + 1 + n) % n].o, ex = q.x - p.x, ey = q.y - p.y, det = dx * ey - dy * ex; if (Math.abs(det) < 1e-9) continue;
        const f = ((p.x - s.a.x) * ey - (p.y - s.a.y) * ex) / det, t = ((p.x - s.a.x) * dy - (p.y - s.a.y) * dx) / det;
        if (f > 0.02 && f <= 1.0001 && t >= -1e-6 && t <= 1.000001 && f < off) { off = f; lam = Math.min(1, f); }
      }
      return Array.from({ length: STEPS + 1 }, (_, k) => { const f = (lam * k) / STEPS, at = f * (s.z.length - 1), i = Math.min(s.z.length - 2, Math.floor(at)); return [s.a.x + (s.b.x - s.a.x) * f, s.a.y + (s.b.y - s.a.y) * f, T - (s.z[i] + (s.z[i + 1] - s.z[i]) * (at - i))]; });
    });
    const open = (i) => Math.hypot(rows[i][STEPS][0] - rows[i][0][0], rows[i][STEPS][1] - rows[i][0][1]) > 0.3;
    const cross = (u, v) => { const c = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]], l = Math.hypot(...c) || 1, s = c[2] > 0 ? -1 : 1; return c.map((q) => (q * s) / l); };
    const sub = (a, b) => a.map((v, i) => v - b[i]), normal = (i, k) => { const a = rows[(i - 1 + n) % n][k], b = rows[(i + 1) % n][k], c = rows[i][Math.max(0, k - 1)], d = rows[i][Math.min(STEPS, k + 1)]; const m = cross(sub(b, a), sub(d, c)); return Number.isFinite(m[0]) && Math.hypot(...m) > 0.5 ? m : [0, 0, -1]; };
    for (let i = 0; i < n; i++) { const j = (i + 1) % n; if (!open(i) && !open(j)) continue; const N = [i, j].map((q) => rows[q].map((_, k) => (open(q) ? normal(q, k) : [0, 0, -1])));
      for (let k = 0; k < STEPS; k++) { const a = rows[i][k], b = rows[j][k], c = rows[j][k + 1], d = rows[i][k + 1]; if (ccw) { tri(a, b, c, N[0][k], N[1][k], N[1][k + 1]); tri(a, c, d, N[0][k], N[1][k + 1], N[0][k + 1]); } else { tri(b, a, d, N[1][k], N[0][k], N[0][k + 1]); tri(b, d, c, N[1][k], N[0][k + 1], N[1][k + 1]); } } }
    wall(rows.map((r) => ({ x: r[STEPS][0], y: r[STEPS][1] })), (i) => (open(i) ? rows[i][STEPS][2] : 0), T);
    const deep = (i) => rows[((i % n) + n) % n][STEPS][2] > 0.01; let first = 0; while (first < n && !(deep(first) && !deep(first - 1))) first++; // (the edge itself, from one end of the carve to the other)
    for (let i = first - 1; i <= first + n && (i <= first || deep(i - 1)); i++) rim.push(rows[(i + n) % n][STEPS]);
  }
  return { positions: new Float32Array(pos), normals: new Float32Array(nor), rim };
}
