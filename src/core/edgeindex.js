// Fast nearest-point queries against a closed polygon's boundary (uniform grid of its edges).
const STRIDE = 2 ** 20; // (two cell numbers in one key)
export class EdgeIndex {
  constructor(poly, cell = 10) {
    this.p = poly; this.cell = cell; this.map = new Map();
    const n = poly.length; this.x0 = this.y0 = Infinity; this.x1 = this.y1 = -Infinity;
    for (let i = 0; i < n; i++) {
      const a = poly[i], b = poly[(i + 1) % n];
      const x0 = Math.floor(Math.min(a.x, b.x) / cell), x1 = Math.floor(Math.max(a.x, b.x) / cell);
      const y0 = Math.floor(Math.min(a.y, b.y) / cell), y1 = Math.floor(Math.max(a.y, b.y) / cell);
      this.x0 = Math.min(this.x0, x0); this.x1 = Math.max(this.x1, x1); this.y0 = Math.min(this.y0, y0); this.y1 = Math.max(this.y1, y1);
      for (let x = x0; x <= x1; x++) for (let y = y0; y <= y1; y++) {
        const k = x * STRIDE + y;
        let arr = this.map.get(k);
        if (!arr) this.map.set(k, (arr = []));
        arr.push(i);
      }
    }
  }

  // Returns { d, x, y } for the closest boundary point to (px, py).
  nearest(px, py) {
    const { p, cell, map } = this;
    const n = p.length;
    const cx = Math.floor(px / cell), cy = Math.floor(py / cell);
    let best = Infinity, bx = 0, by = 0, bi = -1;
    for (let ring = 0; ring < 400; ring++) {
      if (best < Infinity && (ring - 1) * cell > best) break;
      // (only the cells of this ring, and only those the polygon reaches: going over the whole square each time made dragging lag)
      for (let x = Math.max(cx - ring, this.x0); x <= Math.min(cx + ring, this.x1); x++) for (let y = cy - ring, step = Math.abs(x - cx) === ring || !ring ? 1 : 2 * ring; y <= cy + ring; y += step) {
        if (y < this.y0 || y > this.y1) continue;
        const arr = map.get(x * STRIDE + y);
        if (!arr) continue;
        for (const i of arr) {
          const a = p[i], b = p[(i + 1) % n];
          const dx = b.x - a.x, dy = b.y - a.y, l2 = dx * dx + dy * dy;
          let t = l2 > 0 ? ((px - a.x) * dx + (py - a.y) * dy) / l2 : 0;
          t = t < 0 ? 0 : t > 1 ? 1 : t;
          const qx = a.x + dx * t, qy = a.y + dy * t, d = Math.hypot(px - qx, py - qy);
          if (d < best) { best = d; bx = qx; by = qy; bi = i; }
        }
      }
    }
    return { d: best, x: bx, y: by, i: bi }; // i: which edge of the polygon it is on
  }
}
