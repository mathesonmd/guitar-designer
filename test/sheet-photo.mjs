// Makes a picture of a drawn-on grid sheet as a phone would see it: tilted, turned, unevenly lit, lying on a dark table.
// It is drawn here from the sheet's layout alone, so the code that reads photos is never tested against itself.
import { MARKS, SHEET, pagesOf } from '../src/model/gridsheet.js';
import { flattenNodes } from '../src/core/path.js';

// `see(X, Y)` turns millimeters (from the sheet's middle, y up) into photo pixels; its inverse is worked out by the caller
// of `camera`. `tilt` and `lean` are how far the camera is off square, `turn` is how the photo is turned, in degrees.
export function camera({ w = 1500, h = 1900, per = 2.6, tilt = 18, lean = -9, turn = 4 } = {}) {
  const a = (tilt * Math.PI) / 180, b = (lean * Math.PI) / 180, c = (turn * Math.PI) / 180, far = 900;
  const ray = (px, py) => {                        // from a photo pixel back to the paper
    const u = (px - w / 2) / (per * far), v = -(py - h / 2) / (per * far);
    const x0 = u * Math.cos(c) + v * Math.sin(c), y0 = -u * Math.sin(c) + v * Math.cos(c);
    // the camera sits `far` from the middle of the sheet; its view is leaned over by a and b
    const d = [x0, y0 * Math.cos(a) - Math.sin(a), -y0 * Math.sin(a) - Math.cos(a)], o = [0, far * Math.sin(a), far * Math.cos(a)];
    const d2 = [d[0] * Math.cos(b) - d[2] * Math.sin(b), d[1], d[0] * Math.sin(b) + d[2] * Math.cos(b)], o2 = [o[0] * Math.cos(b) - o[2] * Math.sin(b), o[1], o[0] * Math.sin(b) + o[2] * Math.cos(b)];
    const t = -o2[2] / d2[2]; return { x: o2[0] + d2[0] * t, y: o2[1] + d2[1] * t };
  };
  return { w, h, ray };
}

// `lines`: [{ pts, closed, width, shade }] in the drawing's millimeters. Returns { rgba, w, h }.
export function photo(cam, lines, { paper = 'letter', shadow = 0.35, grid = 6.35 } = {}) {
  const { w, h, ray } = cam, L = pagesOf(paper), rgba = new Uint8ClampedArray(w * h * 4), hw = L.W / 2 + 10, hh = L.H / 2 + 10;
  // pieces of line, sorted into 20 mm squares so each pixel looks at only a few
  const cells = new Map();
  for (const l of lines) for (let i = 0; i < l.pts.length - (l.closed ? 0 : 1); i++) {
    const p = l.pts[i], q = l.pts[(i + 1) % l.pts.length], r = l.width / 2 + 1, one = { p, q, r: l.width / 2, shade: l.shade };
    for (let X = Math.floor((Math.min(p.x, q.x) - r) / 20); X <= Math.floor((Math.max(p.x, q.x) + r) / 20); X++) for (let Y = Math.floor((Math.min(p.y, q.y) - r) / 20); Y <= Math.floor((Math.max(p.y, q.y) + r) / 20); Y++) { const k = X * 1000 + Y; if (!cells.has(k)) cells.set(k, []); cells.get(k).push(one); }
  }
  const marks = [...MARKS.corners, ...MARKS.others], M = SHEET.mark; let seed = 3; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const shade = (X, Y) => {
    if (Math.abs(X) > hw || Math.abs(Y) > hh) return 70;
    const x = X, y = Y + SHEET.mid; let v = 235;
    if (Math.abs(X) < SHEET.frame.x && Math.abs(Y) < SHEET.frame.y) { const gx = Math.abs(x / grid - Math.round(x / grid)) * grid, gy = Math.abs(y / grid - Math.round(y / grid)) * grid; if (gx < 0.15 || gy < 0.15) v = 190; }
    for (const m of marks) { const d = Math.hypot(x - m.x, y - m.y); if (d < M.ring && (d > M.white || d < (MARKS.corners.includes(m) ? M.dot : M.side))) v = 30; }
    if (Math.hypot(x - MARKS.dot.x, y - MARKS.dot.y) < MARKS.dotR) v = 30;
    for (const s of cells.get(Math.floor(x / 20) * 1000 + Math.floor(y / 20)) || []) {
      const dx = s.q.x - s.p.x, dy = s.q.y - s.p.y, t = Math.max(0, Math.min(1, ((x - s.p.x) * dx + (y - s.p.y) * dy) / (dx * dx + dy * dy || 1)));
      if (Math.hypot(x - s.p.x - dx * t, y - s.p.y - dy * t) < s.r) v = Math.min(v, s.shade);
    }
    return v;
  };
  for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) {
    let v = 0; for (const [a, b] of [[0.25, 0.25], [0.75, 0.75], [0.75, 0.25], [0.25, 0.75]]) { const p = ray(i + a, j + b); v += shade(p.x, p.y) / 4; }
    v = v * (1 - shadow * (i / w) * (j / h)) + (rnd() - 0.5) * 12; const k = (j * w + i) * 4;
    rgba[k] = v; rgba[k + 1] = v; rgba[k + 2] = v * 0.94; rgba[k + 3] = 255;
  }
  return { rgba, w, h };
}
export const drawn = (nodes, width = 2, shade = 35) => ({ pts: flattenNodes(nodes, true, 0.05), closed: true, width, shade });
