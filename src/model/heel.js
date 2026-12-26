// The contour of the neck heel: the back of the body, carved away where the neck meets it so the hand reaches the
// highest frets.
//
// The owner, 26 December 2026: "we need to start adding a way to curve the area where the heel of the neck meets the body.
// Most custom guitars shape this and add holes for screws and inset countersunk washers that may be at different heights
// to account for the contour and make a smooth transition."
//
// It is a bevel section on the back (bevelsections.js) with its line drawn, and `heel` set: from the treble cutaway,
// round the corner of the heel, to the bass side of the body's end. So it is reshaped like any line, both solids are built
// from one definition, and the washers' recesses (derive.js) read their heights off the same surface.
import { segmentsOf } from '../core/path.js';
import { cubicAt } from '../core/bezier.js';
import { signedArea } from '../core/poly.js';
import { makeSection, cutaways } from './bevelsections.js';
import { HEEL_START } from '../data/washers.js';

export const heelOf = (design) => (design.body.bevelSections || []).find((s) => s.heel) || null;

// A contour to start from, or null when the body does not reach the neck on both sides. `own`: the outline's nodes all
// the way round; `half(y)`: half the neck's width at a place along it.
export function heelStart(own, half, heelY, id = 'heel') {
  const pts = []; segmentsOf(own, true).forEach((s) => { for (let k = 0; k < 40; k++) pts.push(cubicAt(s.p0, s.p1, s.p2, s.p3, k / 40)); });
  if (signedArea(own) < 0) pts.reverse();
  // where the body's edge meets each side of the neck pocket
  const corner = (side) => { let best = null, far = 25; for (const p of pts) { const d = Math.abs(p.x - side * half(p.y)); if (p.y > heelY + 15 && (d < far - 1e-6)) { far = d; best = p; } } return best; };
  const T = corner(1), B = corner(-1); if (!T || !B) return null;
  const n = pts.length, t = pts.indexOf(T), b = pts.indexOf(B), cut = cutaways(own, half(heelY + 38), heelY).treble;
  // away from the neck on the treble side is clockwise: along the cutaway toward the horn, or down the side of the body
  const back = (from, len) => { let i = from, sum = 0; while (sum < len) { const q = pts[(i - 1 + n) % n]; sum += Math.hypot(q.x - pts[i].x, q.y - pts[i].y); i = (i - 1 + n) % n; } return pts[i]; };
  let far = 90; if (cut) { let i = t, sum = 0, near = Infinity, at = 90; for (let k = 0; k < n / 2; k++) { const q = pts[(i - 1 + n) % n], d = Math.hypot(q.x - cut.a.x, q.y - cut.a.y); sum += Math.hypot(q.x - pts[i].x, q.y - pts[i].y); i = (i - 1 + n) % n; if (d < near) { near = d; at = sum; } } far = at * 0.72; }
  const A = back(t, far), end = Math.min(T.y, B.y), r = (v) => Math.round(v * 100) / 100;
  let low = Infinity; for (let i = 0; i < n; i++) { const p = pts[(t - i + n) % n]; low = Math.min(low, p.y); if (p === A) break; }
  // it ends on the body's end, short of the corner on the bass side
  let i = t; while (i !== b && pts[i].x > B.x + (T.x - B.x) * 0.16) i = (i + 1) % n;
  const E = pts[i] || B, y = Math.min(end - HEEL_START.reach, cut ? low - 24 : Infinity), w = half(end);
  const node = (x, yy) => ({ x: r(x), y: r(yy), ix: 0, iy: 0, ox: 0, oy: 0, k: 's' });
  let nodes = [node(A.x, A.y), node(cut ? Math.max(w + 12, (T.x + A.x) / 2) : w * 0.75, cut ? y + 4 : (A.y + y) / 2 - 6), node(w * 0.25, y + 6), node(E.x, E.y)];
  // (each point's handles lie along the way from the point before it to the one after)
  nodes = nodes.map((q, k) => {
    const p = nodes[k - 1], m = nodes[k + 1], third = (c) => Math.hypot(c.x - q.x, c.y - q.y) * 0.36;
    if (!p) return { ...q, ox: r((m.x - q.x) * 0.3), oy: r((m.y - q.y) * 0.3) };
    if (!m) return { ...q, ix: r((p.x - q.x) * 0.3), iy: r((p.y - q.y) * 0.3) };
    const l = Math.hypot(m.x - p.x, m.y - p.y), u = (m.x - p.x) / l, v = (m.y - p.y) / l;
    return { ...q, ix: r(-u * third(p)), iy: r(-v * third(p)), ox: r(u * third(m)), oy: r(v * third(m)) };
  });
  nodes[0] = { ...nodes[0], seat: true, bd: 0, k: 'c' }; nodes[nodes.length - 1] = { ...nodes[nodes.length - 1], seat: true, bd: 0, k: 'c' };
  const spot = (q) => ({ x: q.x, y: q.y });
  return makeSection(id, 'Neck heel', spot(nodes[0]), spot(nodes[nodes.length - 1]), { side: 'back', heel: true, join: 'own', both: false, drop: HEEL_START.drop, roll: HEEL_START.roll, line: { nodes } });
}
