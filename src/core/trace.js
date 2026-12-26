// Turns a line drawn with a black marker, in a photo, into an outline. The outline runs down the middle of the marker's
// line: every point of it is as far from the paper outside the line as from the paper inside it.
import { fitClosed } from './fit.js';
import { signedArea } from './poly.js';

// Distance in pixels from every pixel to the nearest one in `set` (Felzenszwalb and Huttenlocher's exact method).
export function distanceTo(set, w, h) {
  const FAR = 1e12, d = new Float64Array(w * h), n = Math.max(w, h), f = new Float64Array(n), v = new Int32Array(n), z = new Float64Array(n + 1);
  for (let i = 0; i < d.length; i++) d[i] = set[i] ? 0 : FAR;
  const line = (len, start, step) => {
    for (let q = 0; q < len; q++) f[q] = d[start + q * step];
    let k = 0; v[0] = 0; z[0] = -Infinity; z[1] = Infinity;
    for (let q = 1; q < len; q++) {
      let s; do { const r = v[k]; s = (f[q] + q * q - (f[r] + r * r)) / (2 * q - 2 * r); } while (s <= z[k] && --k > -1);
      k++; v[k] = q; z[k] = s; z[k + 1] = Infinity;
    }
    k = 0; for (let q = 0; q < len; q++) { while (z[k + 1] < q) k++; const r = v[k]; d[start + q * step] = (q - r) * (q - r) + f[r]; }
  };
  for (let x = 0; x < w; x++) line(h, x, w);
  for (let y = 0; y < h; y++) line(w, y * w, 1);
  for (let i = 0; i < d.length; i++) d[i] = Math.sqrt(d[i]);
  return d;
}

// Black marker: less than half as bright as the paper around it. The printed grid, pencil and soft shadows are lighter.
export function inkOf(gray, w, h) {
  const B = Math.max(8, Math.round(Math.max(w, h) / 40)), bw = Math.ceil(w / B), bh = Math.ceil(h / B), paper = new Float32Array(bw * bh);
  for (let j = 0; j < bh; j++) for (let i = 0; i < bw; i++) {
    const hist = new Uint32Array(256); let n = 0;
    for (let y = Math.max(0, (j - 1) * B); y < Math.min(h, (j + 2) * B); y += 2) for (let x = Math.max(0, (i - 1) * B); x < Math.min(w, (i + 2) * B); x += 2) { hist[gray[y * w + x]]++; n++; }
    let k = 255; for (let c = 0; k > 0 && c < n * 0.3; k--) c += hist[k];
    paper[j * bw + i] = k;
  }
  const ink = new Uint8Array(w * h);
  for (let y = 0; y < h; y++) {
    const v = Math.max(0, Math.min(bh - 1, (y + 0.5) / B - 0.5)), j = Math.min(bh - 1, Math.floor(v)), j2 = Math.min(bh - 1, j + 1), fy = v - j;
    for (let x = 0; x < w; x++) {
      const u = Math.max(0, Math.min(bw - 1, (x + 0.5) / B - 0.5)), i = Math.min(bw - 1, Math.floor(u)), i2 = Math.min(bw - 1, i + 1), fx = u - i;
      const p = (paper[j * bw + i] * (1 - fx) + paper[j * bw + i2] * fx) * (1 - fy) + (paper[j2 * bw + i] * (1 - fx) + paper[j2 * bw + i2] * fx) * fy;
      if (gray[y * w + x] < p * 0.5) ink[y * w + x] = 1;
    }
  }
  return ink;
}

// Marks every pixel reachable from the ones on `stack` without passing one that `stop` holds back.
function flood(stack, into, stop, w, h, value = 1) {
  let n = stack.length; const near = new Set(); for (const s of stack) into[s] = value;
  while (stack.length) {
    const q = stack.pop(), x = q % w;
    for (const r of [x > 0 ? q - 1 : -1, x < w - 1 ? q + 1 : -1, q - w, q + w]) {
      if (r < 0 || r >= w * h || into[r]) continue;
      const s = stop(r); if (s) { near.add(s); continue; }
      into[r] = value; n++; stack.push(r);
    }
  }
  return { n, near };
}

// The biggest closed line in a set of ink pixels. `gap` pixels of the line may be missing.
// Returns the pixels outside it and inside it, or null when no line closes around at least `least` pixels.
function regions(ink, w, h, gap, least) {
  const wall = gap ? distanceTo(ink, w, h).map((d) => (d <= gap ? 1 : 0)) : ink, N = w * h;
  // each separate piece of wall gets a number (diagonal neighbors belong together)
  const piece = new Int32Array(N), st = []; let pieces = 0;
  for (let s = 0; s < N; s++) {
    if (!wall[s] || piece[s]) continue;
    piece[s] = ++pieces; st.push(s);
    while (st.length) { const q = st.pop(), x = q % w; for (let dy = -w; dy <= w; dy += w) for (let dx = -1; dx <= 1; dx++) { const r = q + dy + dx; if (r >= 0 && r < N && x + dx >= 0 && x + dx < w && wall[r] && !piece[r]) { piece[r] = pieces; st.push(r); } } }
  }
  const seen = new Uint8Array(N), rim = [];
  for (let x = 0; x < w; x++) for (const s of [x, N - w + x]) if (!wall[s] && !seen[s]) { seen[s] = 1; rim.push(s); }
  for (let y = 0; y < h; y++) for (const s of [y * w, y * w + w - 1]) if (!wall[s] && !seen[s]) { seen[s] = 1; rim.push(s); }
  const outer = flood(rim, seen, (r) => (wall[r] ? piece[r] : 0), w, h, 1), size = new Map(), seed = new Map();
  for (let s = 0; s < N; s++) {
    if (wall[s] || seen[s]) continue;
    const e = flood([s], seen, (r) => (wall[r] ? piece[r] : 0), w, h, 2);
    for (const p of e.near) if (outer.near.has(p)) { size.set(p, (size.get(p) || 0) + e.n); seed.set(p, [...(seed.get(p) || []), s]); }
  }
  let line = 0; for (const [p, n] of size) if (n >= least && (!line || n > size.get(line))) line = p;
  if (!line) return null;
  const inside = new Uint8Array(N); flood([...seed.get(line)], inside, (r) => (piece[r] === line ? 1 : 0), w, h, 1);
  const outside = new Uint8Array(N); for (let s = 0; s < N; s++) if (seen[s] === 1) outside[s] = 1;
  return { inside, outside };
}

// The line where `f` passes through zero, as the longest closed run of points, in pixels.
function zeroLine(f, w, h) {
  const next = new Map(), at = new Map();
  const cross = (a, b) => { const k = Math.min(a, b) * 2 + (Math.abs(a - b) === 1 ? 0 : 1); if (!at.has(k)) { const t = f[a] / (f[a] - f[b]), ax = a % w, ay = (a - ax) / w, bx = b % w, by = (b - bx) / w; at.set(k, { x: ax + (bx - ax) * t + 0.5, y: ay + (by - ay) * t + 0.5 }); } return k; };
  for (let y = 0; y < h - 1; y++) for (let x = 0; x < w - 1; x++) {
    const a = y * w + x, q = [a, a + 1, a + w + 1, a + w], on = q.map((i) => f[i] > 0), n = on[0] + on[1] + on[2] + on[3];
    if (n === 0 || n === 4) continue;
    // walk the four sides; each time the line comes in, it goes out at the next crossing, with the inside on its left
    const ins = [], outs = [];
    for (let i = 0; i < 4; i++) { const j = (i + 1) % 4; if (on[i] !== on[j]) (on[i] ? outs : ins).push([i, cross(q[i], q[j])]); }
    for (const [i, k] of ins) { let to = outs[0], g = 9; for (const o of outs) { const e = (o[0] - i + 4) % 4; if (e < g) { g = e; to = o; } } next.set(to[1], k); }
  }
  let best = [];
  while (next.size) { const s = next.keys().next().value, run = []; let k = s; while (next.has(k)) { run.push(at.get(k)); const n = next.get(k); next.delete(k); k = n; } if (k === s && run.length > best.length) best = run; }
  return best;
}

// Evenly spaced points round a closed line, each one averaged with its neighbors to take out the shake of pixels.
function steady(pts, step, spread) {
  const n = pts.length, L = [0]; for (let i = 0; i < n; i++) L.push(L[i] + Math.hypot(pts[(i + 1) % n].x - pts[i].x, pts[(i + 1) % n].y - pts[i].y));
  const m = Math.max(12, Math.round(L[n] / step)), P = []; let j = 0;
  for (let i = 0; i < m; i++) { const s = (L[n] * i) / m; while (L[j + 1] < s) j++; const t = (s - L[j]) / (L[j + 1] - L[j] || 1), a = pts[j], b = pts[(j + 1) % n]; P.push({ x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t }); }
  const r = Math.ceil((spread * 2.5) / step), W = []; let sum = 0; for (let k = -r; k <= r; k++) { const v = Math.exp(-0.5 * ((k * step) / spread) ** 2); W.push(v); sum += v; }
  return P.map((_, i) => { let x = 0, y = 0; for (let k = -r; k <= r; k++) { const q = P[(i + k + m * 2) % m], v = W[k + r]; x += q.x * v; y += q.y * v; } return { x: x / sum, y: y / sum }; });
}

// Traces the biggest closed black line in a gray picture. `per` is pixels per millimeter; `place` turns a pixel
// (from the top left) into a point on the drawing. Returns { nodes, line, gap } (gap: the largest break it closed, in mm)
// or null when no line closes.
export function traceLine(gray, w, h, per, place, { gaps = [0, 1.5, 3, 5], least = 2000, fit = 0.5 } = {}) {
  const ink = inkOf(gray, w, h);
  for (const g of gaps) {
    const r = regions(ink, w, h, (g * per) / 2, least * per * per); if (!r) continue;
    const a = distanceTo(r.outside, w, h), b = distanceTo(r.inside, w, h); for (let i = 0; i < a.length; i++) a[i] -= b[i];
    const run = zeroLine(a, w, h); if (run.length < 40) continue;
    let line = steady(run, per * 0.8, per * 1.1).map(place); if (signedArea(line) < 0) line = line.reverse();
    const nodes = fitClosed(line, fit, { window: 5, minAngle: 0.75 });
    if (nodes.length >= 3) return { nodes, line, gap: g };
  }
  return null;
}
