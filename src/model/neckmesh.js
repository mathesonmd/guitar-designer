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
  // from the end of the transition (or the nut) to the heel
  const rings = hd ? [...hd.sections.slice(1).reverse(), ...neck.sections] : neck.sections;
  const m = rings[0].p3.length;
  for (let i = 0; i < rings.length - 1; i++) {
    const a = rings[i].p3, b = rings[i + 1].p3;
    for (let j = 0; j < m - 1; j++) quad(a[j], a[j + 1], b[j + 1], b[j]);
  }
  if (!hd) { const p = rings[0].p3; for (let j = 1; j < m - 1; j++) tris.push([p[0], p[j + 1], p[j]]); }

  // ---- the top, from the end of the transition to the end of the heel, less the pockets ----
  // rows: { y, z, x0, x1 }, going down the neck
  const rows = rings.map((r) => ({ y: r.p3[0][1], z: r.p3[0][2], x0: r.p3[0][0], x1: r.p3[m - 1][0] }));
  const heel = signedArea(neck.heel) < 0 ? neck.heel.slice().reverse() : neck.heel;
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
  for (let i = 0; i < ys.length - 1; i++) {
    const ya = ys[i], yb = ys[i + 1];
    if (ya - yb < 1e-5) continue;
    const A = rowAt(ya), B = rowAt(yb), zm = (A.z + B.z) / 2;
    // what is open in this band, left to right, each with its floor
    const open = [];
    for (const c of cuts) {
      if (c.z >= zm) continue;
      const a = spanAt(c.poly, ya - E), b = spanAt(c.poly, yb + E);
      if (a && b) open.push({ a, b, z: c.z });
    }
    // where two pockets lie over each other the wider one is cut out of the top, and the other is drawn within it
    open.sort((p, q) => (q.a[1] - q.a[0]) - (p.a[1] - p.a[0]));
    const w = open[0], lx = Math.max(A.x0, w ? w.a[0] : 0), rx = Math.min(A.x1, w ? w.a[1] : 0), lb = Math.max(B.x0, w ? w.b[0] : 0), rb = Math.min(B.x1, w ? w.b[1] : 0);
    if (!w) quad([A.x0, ya, A.z], [B.x0, yb, B.z], [B.x1, yb, B.z], [A.x1, ya, A.z]);
    else {
      quad([A.x0, ya, A.z], [B.x0, yb, B.z], [lb, yb, B.z], [lx, ya, A.z]);
      quad([rx, ya, A.z], [rb, yb, B.z], [B.x1, yb, B.z], [A.x1, ya, A.z]);
      quad([lx, ya, A.z], [lb, yb, B.z], [lb, yb, w.z], [lx, ya, w.z]);   // its bass wall
      quad([rx, ya, w.z], [rb, yb, w.z], [rb, yb, B.z], [rx, ya, A.z]);   // its treble wall
      quad([lx, ya, w.z], [lb, yb, w.z], [rb, yb, w.z], [rx, ya, w.z]);   // its floor
    }
    // the end walls: where this band's opening differs from the next one's
    const next = ys[i + 2];
    const wall = (y, z, from, to, zf, up) => { if (to - from < 1e-6 || z - zf < 1e-6) return; const p = [[from, y, zf], [to, y, zf], [to, y, z], [from, y, z]]; if (up) quad(...p); else quad(p[3], p[2], p[1], p[0]); };
    const openAt = (y) => { let best = null; const z = rowAt(y).z; for (const c of cuts) { if (c.z >= z) continue; const s = spanAt(c.poly, y); if (s && (!best || s[1] - s[0] > best.s[1] - best.s[0])) best = { s, z: c.z }; } return best; };
    const edge = (y, mine, other, up) => { // the wall at the end of `mine`, looking into it, less what `other` leaves open
      if (!mine) return;
      const z = rowAt(y).z, [l, r] = mine.s;
      if (!other) { wall(y, z, l, r, mine.z, up); return; }
      const ol = Math.max(l, other.s[0]), or = Math.min(r, other.s[1]);
      if (or <= ol) { wall(y, z, l, r, mine.z, up); return; }
      wall(y, z, l, ol, mine.z, up); wall(y, z, or, r, mine.z, up); wall(y, Math.min(z, other.z), ol, or, mine.z, up);
    };
    if (i === 0) edge(ya, openAt(ya - E), null, true); // (cut off by the end of the transition: closed for the picture)
    if (next !== undefined || yb > yEnd + 1e-6) { const up = openAt(yb + E), down = openAt(yb - E); edge(yb, up, down, false); edge(yb, down, up, true); }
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
  return shade(tris);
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
