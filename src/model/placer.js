// Finds room for lettering on a template: a coarse grid of the solid sheet, less whatever has been put down already.
import { offset } from '../core/clip.js';
import { bboxOfMany } from '../core/poly.js';

const CELL = 2;

// `solid` is the sheet as a region, with every opening, hole and slot taken out; `margin` is kept clear beside them all.
export function makePlacer(solid, margin) {
  const b = bboxOfMany(solid.map((e) => e.outer)), nx = Math.ceil(b.w / CELL) + 1, ny = Math.ceil(b.h / CELL) + 1;
  const free = new Uint8Array(nx * ny), sheet = new Uint8Array(nx * ny), sum = new Int32Array((nx + 1) * (ny + 1)), taken = [];
  const fill = (region, cells) => {
    const rings = region.flatMap((e) => [e.outer, ...e.holes]);
    for (let j = 0; j < ny; j++) {
      const y = b.y0 + j * CELL + 1e-4, xs = [];
      for (const r of rings) for (let i = 0, k = r.length - 1; i < r.length; k = i++) if ((r[i].y > y) !== (r[k].y > y)) xs.push(r[i].x + ((y - r[i].y) * (r[k].x - r[i].x)) / (r[k].y - r[i].y));
      xs.sort((p, q) => p - q);
      for (let n = 0; n + 1 < xs.length; n += 2) for (let i = Math.max(0, Math.ceil((xs[n] - b.x0) / CELL)); i < nx && b.x0 + i * CELL <= xs[n + 1]; i++) cells[j * nx + i] = 1;
    }
  };
  fill(solid, sheet); fill(offset(solid, -margin, 0.05), free);
  const count = () => { for (let j = 0; j < ny; j++) for (let i = 0, row = 0; i < nx; i++) { row += free[j * nx + i]; sum[(j + 1) * (nx + 1) + i + 1] = sum[j * (nx + 1) + i + 1] + row; } };
  count();
  const span = (x0, y0, x1, y1) => [Math.floor((x0 - b.x0) / CELL), Math.floor((y0 - b.y0) / CELL), Math.ceil((x1 - b.x0) / CELL), Math.ceil((y1 - b.y0) / CELL)];
  const fits = (x, y, w, h) => {
    const [i0, j0, i1, j1] = span(x, y, x + w, y + h);
    if (i0 < 0 || j0 < 0 || i1 >= nx || j1 >= ny) return false;
    return sum[(j1 + 1) * (nx + 1) + i1 + 1] - sum[j0 * (nx + 1) + i1 + 1] - sum[(j1 + 1) * (nx + 1) + i0] + sum[j0 * (nx + 1) + i0] === (i1 - i0 + 1) * (j1 - j0 + 1);
  };
  const claim = (...boxes) => {
    for (const box of boxes) {
      taken.push(box);
      const [i0, j0, i1, j1] = span(box.x0, box.y0, box.x1, box.y1);
      for (let j = Math.max(0, j0); j <= Math.min(ny - 1, j1); j++) for (let i = Math.max(0, i0); i <= Math.min(nx - 1, i1); i++) free[j * nx + i] = 0;
    }
    count();
  };
  const onSheet = (p) => sheet[Math.round((p.y - b.y0) / CELL) * nx + Math.round((p.x - b.x0) / CELL)] === 1; // to the nearest cell
  // the spot with the lowest cost, or null; cost(x, y) may return Infinity to refuse one
  const best = (w, h, cost) => {
    let top = null;
    for (let y = b.y0; y + h <= b.y1; y += CELL) for (let x = b.x0; x + w <= b.x1; x += CELL) {
      if (!fits(x, y, w, h)) continue;
      const c = cost(x, y, top ? top.c : Infinity);
      if (c < Infinity && (!top || c < top.c)) top = { x, y, c };
    }
    return top;
  };
  const isTaken = (p) => taken.some((q) => p.x > q.x0 && p.x < q.x1 && p.y > q.y0 && p.y < q.y1);
  return { best, claim, isTaken, onSheet, taken, box: b };
}
