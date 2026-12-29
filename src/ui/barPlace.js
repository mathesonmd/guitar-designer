// Where the small bar with a point's buttons goes on the drawing: the free spot nearest the point that keeps clear
// of the whole line being adjusted, its points and handles. Everything here is in screen pixels, from the top left.

// Does the stretch from a to b pass through the box? (each edge of the box cuts the stretch shorter)
export function crosses(a, b, box) {
  let t0 = 0, t1 = 1;
  const dx = b.x - a.x, dy = b.y - a.y;
  for (const [p, q] of [[-dx, a.x - box.x], [dx, box.x + box.w - a.x], [-dy, a.y - box.y], [dy, box.y + box.h - a.y]]) {
    if (Math.abs(p) < 1e-9) { if (q < 0) return false; continue; }
    const t = q / p;
    if (p < 0) { if (t > t1) return false; if (t > t0) t0 = t; } else { if (t < t0) return false; if (t < t1) t1 = t; }
  }
  return t0 <= t1;
}
const grown = (b, m) => ({ x: b.x - m, y: b.y - m, w: b.w + 2 * m, h: b.h + 2 * m });
const meet = (a, b) => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;
const inside = (p, b) => p.x >= b.x && p.x <= b.x + b.w && p.y >= b.y && p.y <= b.y + b.h;

// The obstacles of one drawing: `lines` are runs of points, `points` single ones, `boxes` other things on the screen.
export function clearOf(box, { lines = [], points = [], boxes = [] }, room) {
  const g = grown(box, room);
  if (boxes.some((b) => meet(grown(box, 6), b)) || points.some((p) => inside(p, g))) return false;
  return !lines.some((l) => l.some((p, i) => i > 0 && crosses(l[i - 1], p, g)));
}

const ROOMS = [64, 46, 30, 18, 6]; // how far off the line it asks to be, and what it settles for when the drawing is crowded
// `at`: the point; `size`: the stage; `bar`: the bar's own size; `must`: what may not be covered;
// `rather`: what is left uncovered as well when there is a spot for it (the other lines nearby).
export function placeBar({ at, size, bar, must, rather = null }) {
  const pad = 8, maxX = Math.max(pad, size.w - bar.w - pad), maxY = Math.max(pad, size.h - bar.h - pad), spots = [];
  const step = 22;
  for (let x = pad; ; x += step) {
    const X = Math.min(x, maxX);
    for (let y = pad; ; y += step) {
      const Y = Math.min(y, maxY), dx = Math.max(X - at.x, 0, at.x - X - bar.w), dy = Math.max(Y - at.y, 0, at.y - Y - bar.h);
      spots.push({ x: X, y: Y, d: Math.hypot(dx, dy) + 0.05 * Math.hypot(X + bar.w / 2 - at.x, Y + bar.h / 2 - at.y) });
      if (Y >= maxY) break;
    }
    if (X >= maxX) break;
  }
  spots.sort((a, b) => a.d - b.d);
  const near = (l) => l.filter((p, i) => [l[i - 1], p, l[i + 1]].some((q) => q && q.x > -60 && q.y > -60 && q.x < size.w + 60 && q.y < size.h + 60));
  const cut = (o) => o && { ...o, lines: (o.lines || []).flatMap((l) => runs(l, near(l))) };
  const m = cut(must), r = cut(rather);
  for (const both of r ? [true, false] : [false]) for (const room of ROOMS) {
    if (both && room < 18) continue;
    const s = spots.find((q) => { const b = { ...q, w: bar.w, h: bar.h }; return clearOf(b, m, room) && (!both || clearOf(b, r, 6)); });
    if (s) return { x: s.x, y: s.y, room };
  }
  // zoomed in so far that the line is everywhere: the farthest corner from the point
  const c = [[pad, pad], [maxX, pad], [pad, maxY], [maxX, maxY]].map(([x, y]) => ({ x, y, d: Math.hypot(x + bar.w / 2 - at.x, y + bar.h / 2 - at.y) })).sort((a, b) => b.d - a.d)[0];
  return { x: c.x, y: c.y, room: 0 };
}
// a line with its far-off points left out, as the runs that remain
function runs(line, keep) {
  const set = new Set(keep), out = [[]];
  for (const p of line) if (set.has(p)) out[out.length - 1].push(p); else if (out[out.length - 1].length) out.push([]);
  return out.filter((q) => q.length > 1);
}
