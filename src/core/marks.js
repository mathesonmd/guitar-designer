// Finding the printed corner marks in a photo of a grid sheet, and squaring the photo up from them.
// A mark is a black dot inside a black ring. It looks the same from any side, and almost nothing else in a photo does.

// Solves a small set of linear equations, or returns null when they do not have one answer.
function solve(A, b) {
  const n = b.length, M = A.map((r, i) => [...r, b[i]]);
  for (let c = 0; c < n; c++) {
    let p = c; for (let r = c + 1; r < n; r++) if (Math.abs(M[r][c]) > Math.abs(M[p][c])) p = r;
    if (Math.abs(M[p][c]) < 1e-10) return null;
    [M[c], M[p]] = [M[p], M[c]];
    for (let r = 0; r < n; r++) if (r !== c) { const f = M[r][c] / M[c][c]; if (f) for (let k = c; k <= n; k++) M[r][k] -= f * M[c][k]; }
  }
  return M.map((r, i) => r[n] / r[i]);
}

// The perspective that carries the points `from` onto the points `to` (four or more; the best fit when there are more).
export function perspective(from, to) {
  if (from.length < 4 || from.length !== to.length) return null;
  const scaleOf = (P) => { const x = P.reduce((s, p) => s + p.x, 0) / P.length, y = P.reduce((s, p) => s + p.y, 0) / P.length, k = P.reduce((s, p) => s + Math.hypot(p.x - x, p.y - y), 0) / P.length || 1; return { x, y, k }; };
  const f = scaleOf(from), t = scaleOf(to), A = Array.from({ length: 8 }, () => new Array(8).fill(0)), B = new Array(8).fill(0);
  from.forEach((p, i) => {
    const x = (p.x - f.x) / f.k, y = (p.y - f.y) / f.k, u = (to[i].x - t.x) / t.k, v = (to[i].y - t.y) / t.k;
    for (const [row, val] of [[[x, y, 1, 0, 0, 0, -u * x, -u * y], u], [[0, 0, 0, x, y, 1, -v * x, -v * y], v]]) for (let r = 0; r < 8; r++) { B[r] += row[r] * val; for (let c = 0; c < 8; c++) A[r][c] += row[r] * row[c]; }
  });
  const h = solve(A, B); if (!h || h.some((v) => !Number.isFinite(v))) return null;
  return (p) => { const x = (p.x - f.x) / f.k, y = (p.y - f.y) / f.k, w = h[6] * x + h[7] * y + 1; return { x: ((h[0] * x + h[1] * y + h[2]) / w) * t.k + t.x, y: ((h[3] * x + h[4] * y + h[5]) / w) * t.k + t.y }; };
}

// How bright each pixel is, 0 to 255, from red, green, blue and opacity.
export function grayOf(rgba) {
  const g = new Uint8ClampedArray(rgba.length / 4);
  for (let i = 0, k = 0; i < g.length; i++, k += 4) g[i] = 0.3 * rgba[k] + 0.59 * rgba[k + 1] + 0.11 * rgba[k + 2];
  return g;
}

// Every dot-in-a-ring in a gray picture: { x, y, size, ratio }, with x and y in pixels from the top left. `ratio` is how many
// times wider the ring is than its dot: the corners' dots are smaller than the others'.
export function findMarks(gray, w, h) {
  // dark means darker than the neighborhood, so a shadow across the paper does not matter
  const sum = new Float64Array((w + 1) * (h + 1));
  for (let y = 0; y < h; y++) { let row = 0; for (let x = 0; x < w; x++) { row += gray[y * w + x]; sum[(y + 1) * (w + 1) + x + 1] = sum[y * (w + 1) + x + 1] + row; } }
  const R = Math.round(Math.max(w, h) / 20), label = new Int32Array(w * h).fill(-1);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const x0 = Math.max(0, x - R), x1 = Math.min(w, x + R + 1), y0 = Math.max(0, y - R), y1 = Math.min(h, y + R + 1);
    const mean = (sum[y1 * (w + 1) + x1] - sum[y0 * (w + 1) + x1] - sum[y1 * (w + 1) + x0] + sum[y0 * (w + 1) + x0]) / ((x1 - x0) * (y1 - y0));
    if (gray[y * w + x] < mean * 0.68) label[y * w + x] = 0;
  }
  const blobs = [], stack = [];
  for (let s = 0; s < w * h; s++) {
    if (label[s] !== 0) continue;
    const b = { n: 0, sx: 0, sy: 0, x0: w, x1: 0, y0: h, y1: 0 }, id = blobs.length + 1; stack.push(s); label[s] = id;
    while (stack.length) {
      const q = stack.pop(), x = q % w, y = (q - x) / w;
      b.n++; b.sx += x; b.sy += y; if (x < b.x0) b.x0 = x; if (x > b.x1) b.x1 = x; if (y < b.y0) b.y0 = y; if (y > b.y1) b.y1 = y;
      for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) { const X = x + dx, Y = y + dy; if (X >= 0 && X < w && Y >= 0 && Y < h && label[Y * w + X] === 0) { label[Y * w + X] = id; stack.push(Y * w + X); } }
    }
    blobs.push(b);
  }
  const big = blobs.filter((b) => b.n >= 8).map((b) => ({ x: b.sx / b.n, y: b.sy / b.n, n: b.n, w: b.x1 - b.x0 + 1, h: b.y1 - b.y0 + 1, mx: (b.x0 + b.x1) / 2, my: (b.y0 + b.y1) / 2 })), out = [];
  const fair = (b) => b.w / b.h > 0.3 && b.w / b.h < 3.3;
  const dots = big.filter((b) => fair(b) && b.n / (b.w * b.h) > 0.6 && b.w < w / 12), rings = big.filter((b) => fair(b) && b.w >= 9 && b.h >= 9 && b.w < w / 5 && b.n / (b.w * b.h) < 0.62);
  for (const d of dots) for (const r of rings) {
    if (Math.abs(d.x - r.mx) > r.w * 0.1 || Math.abs(d.y - r.my) > r.h * 0.1) continue;
    const a = r.w / d.w, b = r.h / d.h; if (a < 1.6 || a > 4.6 || b < 1.6 || b > 4.6) continue;
    out.push({ x: (d.x + r.x) / 2 + 0.5, y: (d.y + r.y) / 2 + 0.5, size: Math.max(r.w, r.h), ratio: Math.sqrt((r.w * r.h) / ((4 / Math.PI) * d.n)) }); break;
  }
  return out;
}

// Which mark is which. `want` is the sheet: { corners: [4 points going round], others: [points], dot }, in millimeters.
// `dark(p)` says whether the photo is black at a pixel. Returns { corners, all: [{ at, on }], off } or null.
// `off` is how far, in millimeters, the marks between the corners land from where the four corners alone put them.
// A match has to account for the targets seen: with a corner cut off the photo, it is refused rather than forced.
export function matchMarks(found, want, dark) {
  const all = [...want.corners, ...want.others]; let best = null;
  const F = found.slice().sort((a, b) => b.size - a.size).slice(0, 14);
  for (let a = 0; a < F.length; a++) for (let b = a + 1; b < F.length; b++) for (let c = b + 1; c < F.length; c++) for (let d = c + 1; d < F.length; d++) {
    const four = [F[a], F[b], F[c], F[d]], mx = four.reduce((s, p) => s + p.x, 0) / 4, my = four.reduce((s, p) => s + p.y, 0) / 4;
    four.sort((p, q) => Math.atan2(p.y - my, p.x - mx) - Math.atan2(q.y - my, q.x - mx));
    for (let turn = 0; turn < 4; turn++) {
      const corners = four.map((_, i) => four[(i + turn) % 4]), back = perspective(want.corners, corners), fwd = perspective(corners, want.corners);
      if (!back || !fwd) continue;
      const near = Math.min(...corners.map((p) => p.size)) * 0.9, pairs = [], used = new Set(); let off = 0;
      all.forEach((p) => { const e = back(p); let hit = null, r = near; for (const m of F) { const q = Math.hypot(m.x - e.x, m.y - e.y); if (q < r && !used.has(m)) { r = q; hit = m; } } if (hit) { used.add(hit); pairs.push({ at: hit, on: p }); const l = fwd(hit); off = Math.max(off, Math.hypot(l.x - p.x, l.y - p.y)); } });
      const sides = pairs.filter((p) => want.others.includes(p.on)).map((p) => p.at.ratio), kinds = sides.length && Math.min(...corners.map((p) => p.ratio)) > 1.1 * Math.max(...sides);
      if (!kinds) continue;
      const score = pairs.length - (F.length - used.size) + (dark(back(want.dot)) ? 1.5 : 0) - off / 10;
      if (!best || score > best.score) best = { score, corners, all: pairs, off, dot: dark(back(want.dot)) };
    }
  }
  return best && best.dot && best.all.length >= all.length - 2 && best.off < 15 ? best : null;
}

// The photo seen square on. `where(p)` gives the photo's pixel for a point on the sheet, in millimeters.
export function squareUp(rgba, w, h, where, { x0, y1, width, height, per }) {
  const W = Math.round(width * per), H = Math.round(height * per), out = new Uint8ClampedArray(W * H * 4);
  for (let j = 0; j < H; j++) for (let i = 0; i < W; i++) {
    const p = where({ x: x0 + (i + 0.5) / per, y: y1 - (j + 0.5) / per }), k = (j * W + i) * 4, x = p.x - 0.5, y = p.y - 0.5, X = Math.floor(x), Y = Math.floor(y);
    out[k + 3] = 255;
    if (!(X >= 0 && Y >= 0 && X < w - 1 && Y < h - 1)) { out[k] = out[k + 1] = out[k + 2] = 255; continue; }
    const fx = x - X, fy = y - Y, q = (Y * w + X) * 4;
    for (let c = 0; c < 3; c++) out[k + c] = (rgba[q + c] * (1 - fx) + rgba[q + 4 + c] * fx) * (1 - fy) + (rgba[q + w * 4 + c] * (1 - fx) + rgba[q + w * 4 + 4 + c] * fx) * fy;
  }
  return { data: out, w: W, h: H };
}
