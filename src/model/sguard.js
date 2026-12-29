// An S-style pickguard with its pots and switch, laid out on whatever body and parts the design has (the owner, 29 December 2026: "still too
// big and irregular looking. Can you mimic the strat or silver sky more closely?"). Beside the neck a short rounded tip; down the bass side a
// waist, then a lobe that wraps the side of the bridge; a tail that runs out under the pots; a second waist; a slim tip in the treble horn.
// The pots start beside the bridge pickup and step outward, as they do on such a guitar, in place of following the body's edge.
import { derive } from './derive.js';
import { startingGuard, withGuard } from './controls.js';
import { S_GUARD as G } from '../data/pickguards.js';
import { bbox } from '../core/poly.js';

const r1 = (v) => Math.round(v * 10) / 10, isSwitch = (t) => /^(blade|toggle)/.test(t);
// where the outline crosses a height: every x, smallest first
const crossings = (outline, y) => { const xs = []; for (let i = 0; i < outline.length; i++) { const p = outline[i], q = outline[(i + 1) % outline.length]; if ((p.y > y) !== (q.y > y)) xs.push(p.x + ((y - p.y) * (q.x - p.x)) / (q.y - p.y)); } return xs.sort((a, b) => a - b); };
const edgeAt = (outline, y) => { const xs = crossings(outline, y); return xs.length ? xs[xs.length - 1] : 0; };

function around(d) {
  const g = derive(d, { tol: 0.1 }), heel = g.heelY + d.neck.pocketLength, routs = g.pickups.map((p) => bbox(p.route)), wide = Math.max(36, ...routs.map((b) => Math.max(-b.x0, b.x1)));
  const bridges = g.bridge.outlines.map((o) => bbox(o)).filter((b) => b.y1 < heel - 110), half = Math.max(34, ...bridges.map((b) => Math.max(-b.x0, b.x1))), under = Math.max(...bridges.map((b) => b.y1), 6) + 3;
  return { g, heel, routs, wide, half, low: Math.max(under, routs.length ? Math.min(...routs.map((b) => b.y0)) - 6 : 24), edge: (y) => edgeAt(g.outline, y) };
}

// Places for a switch and pots: the first pot beside the bridge pickup, each later one farther out and down, the switch above them near the
// guard's edge. The whole group slides down, and its line turns steeper, until it fits this body. Null when it does not fit at all.
export function sSpots(d, row) {
  const { g, wide, half, low, routs, edge } = around({ ...d, controls: [], cavities: [], plates: [] }), pots = row.filter((t) => !isSwitch(t)).length, sw = row.find(isSwitch), bottom = bbox(g.outline).y0;
  const clear = (x, y, r) => routs.every((b) => Math.hypot(Math.max(b.x0 - x, 0, x - b.x1), Math.max(b.y0 - y, 0, y - b.y1)) >= r) && !(x < half + r && y < low);
  for (let drop = 0; drop <= 90; drop += 3) for (let deg = 33; deg <= 78; deg += 5) {
    const u = { x: Math.cos((deg * Math.PI) / 180), y: -Math.sin((deg * Math.PI) / 180) }, at = { x: Math.max(G.first.x, wide + G.clear), y: low + G.first.up - drop };
    const spots = Array.from({ length: pots }, (_, i) => ({ x: at.x + u.x * G.pitch * i, y: at.y + u.y * G.pitch * i }));
    if (!spots.every((q) => q.x <= Math.min(edge(q.y - 10), edge(q.y), edge(q.y + 10)) - G.potIn && clear(q.x, q.y, G.clear - 1) && q.y > bottom + 45)) continue;
    let s = null;
    if (sw) {
      for (let up = 26; up <= 62 && !s; up += 3) {
        const y = at.y + up, x = Math.min(at.x + G.switchOut, Math.min(edge(y - 18), edge(y), edge(y + 18)) - G.switchIn);
        if (clear(x, y, 20) && spots.every((q) => Math.hypot(q.x - x, q.y - y) >= G.switchClear)) s = { x, y, angle: r1(((90 - deg) * Math.PI) / 180 * 0.65) };
      }
      if (!s) continue;
    }
    let i = 0; return row.map((t) => { const q = isSwitch(t) ? s : spots[i++]; return { ...q, x: r1(q.x), y: r1(q.y), ...(t === 'blade' ? { angle: q.angle } : { angle: 0 }) }; });
  }
  return null;
}

// The guard's own points, for startingGuard. With `bare` the pots and switch stay in the wood and the tail is left off.
export function sRing(d, bare) {
  const { g, heel, wide, half: bridge, low, edge } = around(d), side = wide + G.beside, half = Math.min(side - 8, bridge + 3), neck = g.neckHalf(heel - 20) + 2, waist = heel - G.waist;
  const slim = (y, most) => Math.min(most, edge(y) - G.edge);
  const ring = [[-neck, heel - 29, 'c'], [-side + 3, heel - 23], [-side - 6, heel - 35], [-side - 3, heel - 80], [-side - 5, heel - 122], [-side - 11, low + 50], [-side - 15, low + 20], [-side - 7, low - 5], [-half - 4, low - 12, 'c'], [-half, low - 12, 'c'], [-half, low, 'c'], [half, low, 'c']];
  const parts = bare ? [] : d.controls.filter((c) => !c.mount), sw = parts.find((c) => isSwitch(c.type)), pots = parts.filter((c) => !isSwitch(c.type)), row = pots.length ? pots : sw ? [{ x: sw.x - 32, y: sw.y - 26 }] : [], out = side + G.treble;
  if (row.length) {
    const last = row[row.length - 1], was = row[row.length - 2] || { x: last.x - 30, y: last.y + 22 }, l = Math.hypot(last.x - was.x, last.y - was.y), u = { x: (last.x - was.x) / l, y: (last.y - was.y) / l }, n = { x: -u.y, y: u.x }, R = G.round;
    const at = (q, along, off) => [q.x + u.x * along + n.x * off, q.y + u.y * along + n.y * off], turn = Math.min(low - 12, row[0].y - 25);
    if (row.length > 1) ring.push([half, turn, 'c']);
    if (row.length > 1 && u.x > 0.7) ring.push([Math.max(half + 14, row[0].x + 6), turn - 1]);
    for (const q of row.slice(1, -1)) ring.push(at(q, -2, -R - 2));
    if (row.length > 1) ring.push(at(last, 2, -R), at(last, R * 0.9, -R * 0.45), at(last, R * 0.95, R * 0.4)); else ring.push([last.x + 4, Math.min(low - 1, last.y - R)], ...(sw && sw.type === 'blade' ? [] : [[last.x + 22, last.y - 12]]));
    if (sw && sw.type === 'blade' && row.length < 2) { // both ends of the blade need the guard round them
      const s = Math.sin(sw.angle || 0), c = Math.cos(sw.angle || 0); for (const [along, off] of [[36, 6], [22, 21], [-24, 21]]) { const y = sw.y - c * along + s * off; ring.push([Math.min(edge(y) - G.edge + 5, sw.x + s * along + c * off), y]); }
    } else if (sw) { const y = sw.y - 4; ring.push([Math.min(edge(y) - G.edge + 5, sw.x + 24), y]); } else { for (const q of row.slice(1, -1).reverse()) ring.push(at(q, 6, R + 1)); ring.push([slim(row[0].y + 34, out + 4), row[0].y + 34]); }
  } else ring.push([side + 2, low + 9], [side + 24, low + 46]);
  const from = ring[ring.length - 1][1];
  if (waist > from + 22) ring.push([slim(waist, out), waist]);
  // the treble horn: as far up as it is wide enough for a rounded tip
  const right = (y) => { const xs = crossings(g.outline, y).filter((x) => x > 0); return xs.length >= 2 ? xs.slice(-2) : null; }, horn = Math.max(...g.outline.filter((p) => p.x > neck + 12).map((p) => p.y));
  let tip = null; for (let y = Math.min(heel - 5, horn); y > heel - 90 && !tip; y -= 1) { const x = right(y); if (x && x[0] > neck + 8 && x[1] - x[0] > 38) tip = { y, x0: x[0], x1: x[1] }; }
  const start = Math.max(from, waist) + 26;
  if (tip) {
    const x = Math.min(tip.x0 + 17, (tip.x0 + tip.x1) / 2 + 2), y = tip.y - 20, wx = ring[ring.length - 1][0], sx = slim(y, x + 9), mid = (start - 26 + y) / 2;
    if (y - start > 24) ring.push([slim(mid, wx + (sx - wx) * 0.35), mid]);
    if (y > start - 8) ring.push([sx, y]);
    ring.push([x, tip.y], [tip.x0 - 4, tip.y - 7, 'c'], [tip.x0 - 4, heel + 60, 'c']);
  } else ring.push([slim(heel - 60, out + 6), heel - 60], [slim(heel - 22, out - 4), heel - 22], [side - 2, heel + 6], [side - 14, heel + 60, 'c']);
  return [...ring, [neck, heel + 60, 'c']].map(([x, y, k]) => [r1(x), r1(y), ...(k ? [k] : [])]);
}

// Put an S-style guard on a design. Parts still in the wood, up to three pots and a switch, take their places on it.
export function withSGuard(d, newId, id = newId('pl')) {
  const loose = d.controls.filter((c) => !c.mount), pots = loose.filter((c) => c.type === 'pot'), sw = loose.filter((c) => isSwitch(c.type));
  let next = d;
  if (loose.length && loose.length === d.controls.length && pots.length + sw.length === loose.length && pots.length <= 3 && sw.length <= 1) {
    const order = [...sw, ...pots], spots = sSpots(d, order.map((c) => c.type));
    if (spots) next = { ...d, controls: d.controls.map((c) => ({ ...c, ...spots[order.indexOf(c)] })) };
  }
  return withGuard(next, startingGuard(next, 's', id, sRing(next)), newId);
}
