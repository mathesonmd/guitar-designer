// Laying a line down point by point (the owner, 27 December 2026: "the fastest way to lay it out would be to have no
// template and just put in a bunch of points at all the major junctions and bends and then edit them").
// While it is being laid, a line is only its spots: { x, y, k: 's' smooth or 'c' corner }. The curve through them is worked
// out here, and it becomes an ordinary outline, points and handles, when it is finished.
import { signedArea } from '../core/poly.js';
import { flattenNodes } from '../core/path.js';
import { neckHalfAt } from './design.js';

// Points with handles through a list of spots. A smooth spot's handles lean toward its nearer neighbor, which keeps the
// curve from bulging, and are as long as a circle through the two spots would have them. A corner has none.
export function throughSpots(spots, closed) {
  const N = spots.length, far = (a, b) => Math.hypot(b.x - a.x, b.y - a.y);
  return spots.map((p, i) => {
    const a = i > 0 ? spots[i - 1] : closed ? spots[N - 1] : null, b = i < N - 1 ? spots[i + 1] : closed ? spots[0] : null;
    const plain = { x: p.x, y: p.y, ix: 0, iy: 0, ox: 0, oy: 0, k: p.k === 'c' ? 'c' : 's' };
    if (p.k === 'c' || !a || !b) return plain;
    const la = far(a, p), lb = far(p, b); if (la < 1e-6 || lb < 1e-6) return plain;
    let tx = ((p.x - a.x) / la) * lb + ((b.x - p.x) / lb) * la, ty = ((p.y - a.y) / la) * lb + ((b.y - p.y) / lb) * la; const t = Math.hypot(tx, ty);
    if (t < 1e-9) return plain; tx /= t; ty /= t;
    const long = (q, r, l) => { const c = ((r.x - q.x) * tx + (r.y - q.y) * ty) / l; return Math.min(0.55, 1 / (1.5 * (1 + Math.max(0, c)))) * l; };
    const li = long(a, p, la), lo = long(p, b, lb);
    return { ...plain, ix: -tx * li, iy: -ty * li, ox: tx * lo, oy: ty * lo };
  });
}

// A spot of the body's outline put down close to the edge of the fretboard, where the neck enters the body, is the corner
// of the neck pocket: it lands on that edge, as a corner. `reach` is how close counts, in mm. Null anywhere else.
export function pocketSpot(p, neck, reach) {
  const heelY = neck.scale - neck.nutToHeel;
  if (p.y < heelY + 5 || p.y > heelY + neck.pocketLength + 25 || Math.abs(p.x) < 1) return null;
  const half = neckHalfAt(neck, p.y); if (Math.abs(Math.abs(p.x) - half) > reach) return null;
  return { x: Math.sign(p.x) * half, y: p.y, k: 'c' };
}

// The finished closed outline, running counterclockwise as the rest of the app has it; null with fewer than 3 spots.
export function laidOutline(spots) {
  if (spots.length < 3) return null;
  const way = signedArea(flattenNodes(throughSpots(spots, true), true, 0.1));
  if (Math.abs(way) < 1) return null;
  return { symmetric: false, nodes: throughSpots(way < 0 ? spots.slice().reverse() : spots, true) };
}
// The headstock's line: it starts and ends on the corners of the neck, and is stored from where the headstock begins.
// `ends` are its two fixed points, `lift` how far up the drawing it starts.
export function laidHead(spots, ends, lift) {
  if (spots.length < 2) return null;
  const low = spots.map((q) => ({ ...q, y: Math.max(1, q.y - lift) }));
  // (laid down from the other side, it is turned round)
  const near = (q, e) => Math.hypot(q.x - e.x, q.y - e.y), last = low[low.length - 1];
  if (near(low[0], ends[1]) + near(last, ends[0]) < near(low[0], ends[0]) + near(last, ends[1])) low.reverse();
  return throughSpots([{ ...ends[0], k: 'c' }, ...low, { ...ends[1], k: 'c' }], false);
}
