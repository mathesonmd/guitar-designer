// The shapes of a sound hole, each standing upright, 1 long, for the bass side as seen from the front. All of them are original
// drawings in the manner of the kind each is named for, no instrument's or artist's copy.
//
// An F is drawn the way a pen would: `line` is a smooth line from the top down, [x, y, half its width] in thousandths of the length;
// `turn` adds the same line turned half round, so only the upper half has to be given. `eyes` are the round ends [x, y, radius], and
// `nicks` what crosses the middle: a thin curved stroke, or a pointed shape with hollow sides.
import { union, largestOuter, offset } from '../core/clip.js';
import { bbox, circlePoly, signedArea } from '../core/poly.js';

const K = 1000, wind = (p) => (signedArea(p) < 0 ? p.slice().reverse() : p), half = (p) => p.map(([x, y, w]) => [-x, -y, w]);
// a smooth line through the points, and the stroke along it
function smooth(q, n = 14) {
  const out = [];
  for (let i = 0; i + 1 < q.length; i++) { const a = q[i - 1] || q[i], b = q[i], c = q[i + 1], d = q[i + 2] || c; for (let k = 0; k < n; k++) { const t = k / n; out.push([0, 1, 2].map((e) => 0.5 * (2 * b[e] + (c[e] - a[e]) * t + (2 * a[e] - 5 * b[e] + 4 * c[e] - d[e]) * t * t + (3 * b[e] - a[e] - 3 * c[e] + d[e]) * t ** 3))); } }
  out.push(q[q.length - 1]); return out;
}
function stroke(line) {
  const L = [], R = [];
  line.forEach(([x, y, w], i) => { const a = line[Math.max(0, i - 1)], b = line[Math.min(line.length - 1, i + 1)], l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1, nx = -(b[1] - a[1]) / l, ny = (b[0] - a[0]) / l, r = Math.max(0.4, w); L.push({ x: x + nx * r, y: y + ny * r }); R.push({ x: x - nx * r, y: y - ny * r }); });
  return L.slice(1).map((q, i) => wind([L[i], q, R[i + 1], R[i]]));
}
// a point standing out of the side of the stem, its two sides hollow: from (x0, y0) to the tip and back to (x0, y1)
function thorn([x0, y0], [tx, ty], y1, hollow = 0.55) {
  const side = (ay) => Array.from({ length: 13 }, (_, k) => { const t = k / 12, m = 1 - t, cx = x0 + (tx - x0) * (1 - hollow), cy = ty + (ay - ty) * 0.12; return { x: m * m * x0 + 2 * m * t * cx + t * t * tx, y: m * m * ay + 2 * m * t * cy + t * t * ty }; });
  return wind([...side(y0), ...side(y1).reverse().slice(1)]);
}
const both = (from, tip, to, h) => [thorn(from, tip, to, h), thorn([-from[0], -from[1]], [-tip[0], -tip[1]], -to, h)];
const CROSS = [[-108, -4, 0.4], [-70, 7, 6], [-30, 9, 13], [0, 0, 16], [30, -9, 13], [70, -7, 6], [108, 4, 0.4]];
const SLANT = [[-26, 466, 27], [-66, 432, 24], [-92, 370, 25], [-94, 300, 30], [-74, 210, 34], [-38, 100, 35], [0, 0, 35]];

const DRAWN = {
  violin: { ease: 3, eyes: [[200, 372, 45], [-222, -352, 68]], nicks: both([44, 34], [66, 4], -26, 0.4),
    line: [[222, 398, 12], [205, 440, 9], [160, 478, 11], [112, 468, 25], [66, 405, 38], [34, 300, 45], [14, 160, 48], [0, 0, 48], [-14, -160, 47], [-38, -300, 42], [-82, -412, 32], [-140, -472, 20], [-198, -474, 13], [-238, -436, 14], [-250, -396, 20]] },
  plain: { turn: true, ease: 14, eyes: [[14, 462, 34]], nicks: [], line: [[14, 464, 33], ...SLANT] },
  cross: { turn: true, ease: 4, eyes: [[14, 462, 34]], nicks: [CROSS], line: [[14, 464, 33], ...SLANT.map(([x, y, w]) => [x, y, w * 0.92])] },
  ball: { turn: true, ease: 4, eyes: [[8, 438, 56]], nicks: [CROSS], line: [[2, 474, 18], [-38, 462, 21], [-72, 420, 23], [-90, 360, 26], [-88, 290, 30], [-68, 200, 32], [-34, 95, 31], [0, 0, 29]] },
  bold: { turn: true, ease: 5, eyes: [[24, 432, 62]], nicks: both([34, 92], [100, 44], -44, 0.5), line: [[14, 480, 14], [-34, 462, 26], [-74, 414, 34], [-88, 350, 42], [-80, 270, 48], [-54, 170, 54], [-24, 80, 60], [0, 0, 62]] },
  sweep: { turn: true, ease: 3, eyes: [[78, 428, 58]], nicks: [], line: [[104, 474, 6], [60, 488, 8], [0, 478, 17], [-68, 430, 30], [-112, 350, 40], [-114, 256, 47], [-78, 150, 54], [-22, 62, 58], [50, 18, 40], [122, 12, 17], [182, 30, 0.4]] },
  slim: { turn: true, ease: 3, eyes: [[44, 438, 47]], nicks: [], line: [[66, 474, 5], [30, 486, 7], [-16, 474, 13], [-62, 424, 23], [-88, 340, 30], [-84, 246, 35], [-58, 146, 42], [-18, 58, 47], [34, 16, 33], [88, 10, 14], [134, 26, 0.4]] },
};
function letter(s) {
  const run = smooth(s.line), parts = [...stroke(run), ...(s.turn ? stroke(half(run)) : [])];
  for (const [x, y, r] of s.eyes) { parts.push(circlePoly(x, y, r, 0.3)); if (s.turn) parts.push(circlePoly(-x, -y, r, 0.3)); }
  for (const n of s.nicks) if (Array.isArray(n[0])) parts.push(...stroke(smooth(n))); else parts.push(n);
  // (the corners where a nick or an eye meets the stem are eased a little, as a file or a small bit leaves them)
  const all = union(parts); return largestOuter(s.ease ? offset(offset(all, s.ease, 0.1), -s.ease, 0.1) : all);
}
// a round end, with two sides that leave it straight on and close in to a point
function drop() {
  const r = 105, cy = -K / 2 + r, a = 0.16, p = Array.from({ length: 61 }, (_, k) => { const t = -Math.PI - a + ((Math.PI + 2 * a) * k) / 60; return { x: r * Math.cos(t), y: cy + r * Math.sin(t) }; }), q = p[60], far = 300;
  const side = Array.from({ length: 40 }, (_, k) => { const t = (k + 1) / 40, m = 1 - t; return { x: m * m * q.x + 2 * m * t * (q.x - far * Math.sin(a)), y: m * m * q.y + 2 * m * t * (q.y + far * Math.cos(a)) + t * t * 500 }; });
  return [...p, ...side, ...side.slice(0, -1).reverse().map((v) => ({ x: -v.x, y: v.y }))];
}
function crescent() { const arc = (cx, r, h, n = 60) => { const a = Math.asin(h / r); return Array.from({ length: n + 1 }, (_, k) => { const t = -a + (2 * a * k) / n; return { x: cx - r * Math.cos(t), y: r * Math.sin(t) }; }); }; const outer = arc(280, 560, 485), inner = arc(620, 760, 485), dx = outer[0].x - inner[0].x; return [...outer, ...inner.map((q) => ({ x: q.x + dx, y: q.y })).reverse().slice(1, -1)]; }

const made = {};
export const isDrawnF = (k) => !!DRAWN[k];
export function soundHole(k) {
  if (made[k]) return made[k];
  const p = wind(DRAWN[k] ? letter(DRAWN[k]) : k === 'drop' ? drop() : crescent()), b = bbox(p);
  made[k] = p.map((q) => ({ x: (q.x - (DRAWN[k] ? 0 : b.cx)) / b.h, y: (q.y - b.cy) / b.h })); return made[k];
}
