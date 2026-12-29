// A quick picture of the back of the body round the neck heel, for shaping it by hand: the contour's own skin, the flat of
// the back up to it and the walls. It leaves out the roundovers, the pockets and the
// screws; the sliced solid (solid.js) takes its place as soon as the hand is still.
import { ShapeUtils, Vector2 } from 'three';
import { toRegion, difference } from '../core/clip.js';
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
    // the skin itself, across the pairs of points that join red to green, its heights and its shading off the surface
    const f = e.field, h = g.heel, foot = h.foot, n = h.rim.length, along = (s) => { let lo = 0, hi = foot.length - 1; while (hi - lo > 1) { const m = (lo + hi) >> 1; if (foot[m].s <= s) lo = m; else hi = m; } const k = Math.max(0, Math.min(1, (s - foot[lo].s) / Math.max(1e-9, foot[hi].s - foot[lo].s))); return { x: foot[lo].x + (foot[hi].x - foot[lo].x) * k, y: foot[lo].y + (foot[hi].y - foot[lo].y) * k }; };
    const rows = h.rim.map((o, i) => { const a = along(o.s); return Array.from({ length: STEPS + 1 }, (_, k) => { const x = a.x + ((o.x - a.x) * k) / STEPS, y = a.y + ((o.y - a.y) * k) / STEPS; return [x, y, k === STEPS ? f.rim[i].d : Math.max(0, f.depth(x, y))]; }); }), N = rows.map((r) => r.map((p) => f.normal(p[0], p[1])));
    flat(difference(under, toRegion(e.area)), 0, -1);
    const down = (p, q, r, a, b, c) => { const s = (q[0] - p[0]) * (r[1] - p[1]) - (q[1] - p[1]) * (r[0] - p[0]); if (s < 0) tri(p, q, r, a, b, c); else tri(p, r, q, a, c, b); };
    for (let i = 0; i + 1 < n; i++) for (let k = 0; k < STEPS; k++) { down(rows[i][k], rows[i + 1][k], rows[i + 1][k + 1], N[i][k], N[i + 1][k], N[i + 1][k + 1]); down(rows[i][k], rows[i + 1][k + 1], rows[i][k + 1], N[i][k], N[i + 1][k + 1], N[i][k + 1]); }
    // the walls, from the carve's edge where there is one
    const near = (p) => { let best = 0.6, d = 0; for (const q of f.rim) { const v = Math.hypot(q.x - p.x, q.y - p.y); if (v < best) { best = v; d = q.d; } } return d; }, low = g.outline.map(near);
    wall(g.outline, (i) => low[i], T);
    for (const q of f.rim) rim.push([q.x, q.y, q.d]);
  }
  return { positions: new Float32Array(pos), normals: new Float32Array(nor), rim };
}
