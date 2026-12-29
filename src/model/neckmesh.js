// Triangles for a picture of the neck (model/neck.js): its back and edges, its flat top, the heel block and
// the headstock, as one skin, with the truss rod channel and the pocket for its adjuster cut into the top.
// The 3D view draws exactly these triangles, and so do the pictures used to judge the neck's shape.
//
// Shading: a corner between two faces is drawn sharp where they meet at a clear angle, and smooth
// where they nearly line up, across every seam, so a real edge shows as an edge and a seam that is level does not show.
import { ShapeUtils, Vector2 } from 'three';
import { signedArea } from '../core/poly.js';

// Between SOFT and SHARP a corner is drawn partly rounded, so an edge that fades out does so evenly.
const SOFT = Math.cos((20 * Math.PI) / 180), SHARP = Math.cos((50 * Math.PI) / 180);

// `cuts`: pockets in the neck's top, each { poly, z, id }: a convex outline seen from above, and its floor's
// height. Where the face is already lower than the floor (a tilted headstock drops away) nothing is cut.
export function neckTriangles(neck, cuts = []) {
  const tris = []; // each: [a, b, c], points in space, wound outward
  const quad = (a, b, c, d) => { tris.push([a, b, c], [a, c, d]); };
  const hd = neck.head;
  // from the end of the transition (or the nut) to the heel, with a ring added wherever a pocket has a point, so
  // the edge of the top and the skin below it share every point and no pinholes show between them
  const rings0 = hd ? [...hd.sections.slice(1).reverse(), ...neck.sections] : neck.sections;
  const cutYs = [...new Set(cuts.flatMap((c) => c.poly.map((p) => +p.y.toFixed(6))))].sort((a, b) => b - a);
  const rings = [];
  rings0.forEach((r, i) => {
    rings.push(r);
    const s = rings0[i + 1]; if (!s) return;
    const ya = r.p3[0][1], yb = s.p3[0][1];
    for (const y of cutYs) if (y < ya - 1e-5 && y > yb + 1e-5) { const t = (ya - y) / (ya - yb); rings.push({ p3: r.p3.map((p, j) => p.map((v, q) => v + (s.p3[j][q] - v) * t)) }); }
  });
  const m = rings[0].p3.length;
  for (let i = 0; i < rings.length - 1; i++) {
    const a = rings[i].p3, b = rings[i + 1].p3;
    for (let j = 0; j < m - 1; j++) quad(a[j], a[j + 1], b[j + 1], b[j]);
  }
  if (!hd) { const p = rings[0].p3; for (let j = 1; j < m - 1; j++) tris.push([p[0], p[j + 1], p[j]]); }

  // ---- the top, from the end of the transition to the end of the heel, less the pockets ----
  // rows: { y, z, x0, x1 }, going down the neck
  const rows = rings.map((r) => ({ y: r.p3[0][1], z: r.p3[0][2], x0: r.p3[0][0], x1: r.p3[m - 1][0] }));
  const heel0 = signedArea(neck.heel) < 0 ? neck.heel.slice().reverse() : neck.heel, heel = [];
  heel0.forEach((p, i) => {
    heel.push(p);
    const q = heel0[(i + 1) % heel0.length], on = cutYs.filter((y) => (y - p.y) * (y - q.y) < 0 && Math.abs(y - p.y) > 1e-5 && Math.abs(y - q.y) > 1e-5);
    for (const y of p.y > q.y ? on : on.reverse()) heel.push({ x: p.x + ((q.x - p.x) * (y - p.y)) / (q.y - p.y), y });
  });
  const heelAt = (y) => { let x0 = Infinity, x1 = -Infinity; for (let i = 0; i < heel.length; i++) { const p = heel[i], q = heel[(i + 1) % heel.length]; if ((p.y - y) * (q.y - y) > 1e-12) continue; for (const x of Math.abs(p.y - q.y) < 1e-9 ? [p.x, q.x] : [p.x + ((q.x - p.x) * (y - p.y)) / (q.y - p.y)]) { if (x < x0) x0 = x; if (x > x1) x1 = x; } } return { x0, x1 }; };
  const last = rows[rows.length - 1].y;
  for (const y of [...new Set(heel.map((p) => +p.y.toFixed(6)))].filter((y) => y < last - 1e-4).sort((a, b) => b - a)) rows.push({ y, z: neck.top, ...heelAt(y) });
  const rowAt = (y) => {
    let i = 0; while (i < rows.length - 2 && rows[i + 1].y > y) i++;
    const a = rows[i], b = rows[i + 1], t = Math.max(0, Math.min(1, (a.y - y) / (a.y - b.y || 1)));
    return { y, z: a.z + (b.z - a.z) * t, x0: a.x0 + (b.x0 - a.x0) * t, x1: a.x1 + (b.x1 - a.x1) * t };
  };
  const spanAt = (poly, y) => {
    let x0 = Infinity, x1 = -Infinity;
    for (let i = 0; i < poly.length; i++) {
      const p = poly[i], q = poly[(i + 1) % poly.length];
      if ((p.y > y) === (q.y > y)) continue;
      const x = p.x + ((q.x - p.x) * (y - p.y)) / (q.y - p.y);
      if (x < x0) x0 = x; if (x > x1) x1 = x;
    }
    return x1 > x0 ? [x0, x1] : null;
  };
  const yTop = rows[0].y, yEnd = rows[rows.length - 1].y;
  const ys = [...new Set([...rows.map((r) => r.y), ...cuts.flatMap((c) => c.poly.map((p) => p.y))].filter((y) => y <= yTop + 1e-9 && y >= yEnd - 1e-9).map((y) => +y.toFixed(6)))].sort((a, b) => b - a);
  const E = 1e-5;
  // In each band between two lines, one pocket is open: the widest, judged at the band's middle, of those whose floor
  // lies under the face at both its ends. (Where a pocket's floor comes out through a tilted face partway along a band,
  // the band is drawn closed: the picture ends the pocket less than a millimeter early.)
  const bands = ys.slice(0, -1).map((ya, i) => {
    const yb = ys[i + 1], low = Math.min(rowAt(ya).z, rowAt(yb).z) - 1e-6; let best = null, wide = 0;
    const open = cuts.filter((c) => c.z < low && spanAt(c.poly, (ya + yb) / 2));
    for (const c of open) { const s = spanAt(c.poly, (ya + yb) / 2); if (s[1] - s[0] > wide) { best = c; wide = s[1] - s[0]; } }
    if (!best) return null;
    // as wide at each end as the widest of them there, so the bands on either side of a line agree
    const at = (y) => { const q = open.map((c) => spanAt(c.poly, y)).filter(Boolean); return q.length ? { x0: Math.min(...q.map((o) => o[0])), x1: Math.max(...q.map((o) => o[1])), z: best.z } : null; };
    const a = at(ya - E), b = at(yb + E);
    return a && b ? { a, b } : null;
  });
  const near = (a, b) => Math.abs(a - b) < 1e-4;
  // each line across: the face there, and the openings on its two sides, which share its points
  const lines = ys.map((y, i) => {
    const r = rowAt(y), up = i && bands[i - 1] ? bands[i - 1].b : null, down = bands[i] ? bands[i].a : null;
    if (up && down) { if (near(up.x0, down.x0)) up.x0 = down.x0; if (near(up.x1, down.x1)) up.x1 = down.x1; }
    const xs = [r.x0, r.x1, ...[up, down].flatMap((o) => (o ? [o.x0, o.x1] : []))].sort((a, b) => a - b).filter((x, k, l) => !k || x - l[k - 1] > 1e-7);
    return { ...r, up, down, xs };
  });
  // a flat strip between two of those lines, through every point on each of them
  const strip = (A, a0, a1, za, B, b0, b1, zb) => {
    const p = [a0, ...A.xs.filter((x) => x > a0 + 1e-7 && x < a1 - 1e-7), a1].map((x) => [x, A.y, za]), q = [b0, ...B.xs.filter((x) => x > b0 + 1e-7 && x < b1 - 1e-7), b1].map((x) => [x, B.y, zb]);
    let i = 0, k = 0;
    while (i < p.length - 1 || k < q.length - 1) {
      if (k === q.length - 1 || (i < p.length - 1 && i / (p.length - 1) <= k / (q.length - 1))) { tris.push([p[i], q[k], p[i + 1]]); i++; }
      else { tris.push([p[i], q[k], q[k + 1]]); k++; }
    }
  };
  // an upright wall across the neck, from the floor zf to z, facing up the neck (`up`) or down it
  const wall = (L, from, to, zf, z, up) => {
    if (to - from < 1e-6 || z - zf < 1e-6) return;
    const xs = [from, ...L.xs.filter((x) => x > from + 1e-7 && x < to - 1e-7), to];
    for (let k = 0; k < xs.length - 1; k++) { const p = [[xs[k], L.y, zf], [xs[k + 1], L.y, zf], [xs[k + 1], L.y, z], [xs[k], L.y, z]]; if (up) quad(p[3], p[2], p[1], p[0]); else quad(...p); }
  };
  for (let i = 0; i < lines.length; i++) {
    const A = lines[i], B = lines[i + 1];
    // the end walls: where one side of this line is open lower than the other
    const u = A.up, d = A.down;
    if (u || d) {
      const cut = [...new Set([u, d].filter(Boolean).flatMap((o) => [o.x0, o.x1]))].sort((a, b) => a - b);
      for (let k = 0; k < cut.length - 1; k++) {
        const x = (cut[k] + cut[k + 1]) / 2, zu = u && x > u.x0 && x < u.x1 ? u.z : A.z, zd = d && x > d.x0 && x < d.x1 ? d.z : A.z;
        if (zu < zd) wall(A, cut[k], cut[k + 1], zu, zd, true); else if (zd < zu) wall(A, cut[k], cut[k + 1], zd, zu, false);
      }
    }
    if (!B) break;
    const a = A.down, b = B.up;
    if (!a) { strip(A, A.x0, A.x1, A.z, B, B.x0, B.x1, B.z); continue; }
    strip(A, A.x0, a.x0, A.z, B, B.x0, b.x0, B.z); strip(A, a.x1, A.x1, A.z, B, b.x1, B.x1, B.z);
    quad([a.x0, A.y, A.z], [b.x0, B.y, B.z], [b.x0, B.y, b.z], [a.x0, A.y, a.z]);   // its bass wall
    quad([a.x1, A.y, a.z], [b.x1, B.y, b.z], [b.x1, B.y, B.z], [a.x1, A.y, A.z]);   // its treble wall
    strip(A, a.x0, a.x1, a.z, B, b.x0, b.x1, b.z);                                  // its floor
  }
  // ---- the heel block: its sides (all but where the shaft meets it) and its bottom ----
  for (let i = 0; i < heel.length; i++) {
    const p = heel[i], q = heel[(i + 1) % heel.length];
    if (Math.abs(p.y - neck.shaftEnd) < 1e-6 && Math.abs(q.y - neck.shaftEnd) < 1e-6) continue;
    quad([p.x, p.y, neck.heelBottom], [q.x, q.y, neck.heelBottom], [q.x, q.y, neck.top], [p.x, p.y, neck.top]);
  }
  for (const f of ShapeUtils.triangulateShape(heel.map((p) => new Vector2(p.x, p.y)), [])) tris.push([f[0], f[2], f[1]].map((k) => [heel[k].x, heel[k].y, neck.heelBottom]));
  // ---- the flat of the headstock ----
  if (hd) {
    const slab = signedArea(hd.slab) < 0 ? hd.slab.slice().reverse() : hd.slab;
    const at = (p, w) => { const q = hd.spot(p.x, p.y, w); return [q.x, q.y, q.z]; };
    for (let i = 0; i < slab.length; i++) {
      const p = slab[i], q = slab[(i + 1) % slab.length];
      if (Math.abs(p.y - hd.reach) < 1e-6 && Math.abs(q.y - hd.reach) < 1e-6) continue;
      quad(at(p, hd.thick), at(q, hd.thick), at(q, 0), at(p, 0));
    }
    for (const f of ShapeUtils.triangulateShape(slab.map((p) => new Vector2(p.x, p.y)), [])) { tris.push(f.map((k) => at(slab[k], 0))); tris.push([f[0], f[2], f[1]].map((k) => at(slab[k], hd.thick))); }
  }
  return { ...shade(tris), tris };
}

// Positions and shading normals, three points to a triangle.
export function shade(tris) {
  const faces = [], byPoint = new Map(), key = (p) => `${Math.round(p[0] * 500)},${Math.round(p[1] * 500)},${Math.round(p[2] * 500)}`;
  for (const t of tris) {
    const u = t[1].map((v, k) => v - t[0][k]), w = t[2].map((v, k) => v - t[0][k]);
    const n = [u[1] * w[2] - u[2] * w[1], u[2] * w[0] - u[0] * w[2], u[0] * w[1] - u[1] * w[0]], l = Math.hypot(...n);
    if (l < 1e-9) continue;
    const f = { t, n: n.map((v) => v / l), k: t.map(key) };
    faces.push(f);
    for (let c = 0; c < 3; c++) {
      const a = t[(c + 1) % 3].map((v, k) => v - t[c][k]), b = t[(c + 2) % 3].map((v, k) => v - t[c][k]);
      const ang = Math.acos(Math.max(-1, Math.min(1, (a[0] * b[0] + a[1] * b[1] + a[2] * b[2]) / (Math.hypot(...a) * Math.hypot(...b) || 1))));
      if (!byPoint.has(f.k[c])) byPoint.set(f.k[c], []);
      byPoint.get(f.k[c]).push([f.n, ang]);
    }
  }
  const positions = new Float32Array(faces.length * 9), normals = new Float32Array(faces.length * 9);
  let o = 0;
  for (const f of faces) for (let c = 0; c < 3; c++) {
    let x = 0, y = 0, z = 0;
    for (const [n, ang] of byPoint.get(f.k[c])) { const d = Math.max(0, Math.min(1, (n[0] * f.n[0] + n[1] * f.n[1] + n[2] * f.n[2] - SHARP) / (SOFT - SHARP))), w = ang * d * d * (3 - 2 * d); if (w > 0) { x += n[0] * w; y += n[1] * w; z += n[2] * w; } }
    const l = Math.hypot(x, y, z) || 1;
    positions.set(f.t[c], o); normals.set([x / l, y / l, z / l], o); o += 3;
  }
  return { positions, normals };
}
