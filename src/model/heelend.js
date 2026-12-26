// The end of the heel: the wood under the neck pocket, rounded over and pulled in from the cutaways, while the body's
// front keeps its own outline.
//
// The owner, 26 December 2026, with six photos of the backs of built guitars: "this is a good start on the back, but we
// need more organic shaping options, kind of like the volute ... In a full CAD program this is a complex shaping relying on
// multiple lines drawn along intersecting planes and then joined together in a solid."
//
// Seen from the back, the bodies in the photos end in a rounded lobe under the neck that is narrower than the front of the
// body there: a thin wing of the body carries on past it on each side, as thick as the neck pocket is deep. So the body has
// two outlines, one from the front down to a level just above the pocket's floor (`ledge`) and one from there to the back.
// The back one is the body's outline with the stretch across the neck replaced by a drawn line
// (`design.body.heelEnd.line`), an open line whose two ends lie on the body's edge. It can reach out past the front's outline
// under the neck, as the lobes in the photos do.
import { expandOutline, flattenNodes } from '../core/path.js';
import { signedArea } from '../core/poly.js';
import { difference, toRegion } from '../core/clip.js';
import { closedLine } from './bevelsections.js';
import { neckSides } from './heel.js';
import { HEEL_END_START } from '../data/washers.js';

// The ledge sits this far above the pocket's floor, so nothing of the wing is left standing as a skin under the neck, and
// so the 3D engine never has to cut along two surfaces that only touch.
const ABOVE_FLOOR = 0.25;
const LEAN = 0.1;  // radians
const MOST_PAST = 6000; // square mm the end can reach past the front's outline, over the neck
export const LEDGE_ROOM = 1.6; // a bevel on the back stops at least this far short of the ledge

// How far in from the back face the ledge is.
export function ledgeDepth(design) {
  const T = design.body.thickness, floor = T - design.neck.pocketDepth, own = design.body.heelEnd && design.body.heelEnd.depth;
  return own > 0 && own < floor - 0.5 ? Math.max(5, own) : floor + ABOVE_FLOOR;
}

const area = (region) => region.reduce((s, e) => s + Math.abs(signedArea(e.outer)) - e.holes.reduce((h, q) => h + Math.abs(signedArea(q)), 0), 0);
let kept = { key: null, made: null };
// The body as it is seen from the back, or null when its end is not shaped: { nodes, ledge }, or { why } when the line
// drawn cannot be used ('ends', 'crosses' or 'past').
export function heelEnd(design) {
  const h = design.body.heelEnd; if (!h || !h.on || !h.line || !(h.line.nodes.length > 1)) return null;
  const ledge = ledgeDepth(design), key = JSON.stringify([design.outline, h.line, ledge]); if (kept.key === key) return kept.made;
  const own = expandOutline(design.outline), chain = closedLine(own, h.line.nodes);
  let made = { why: 'ends' };
  if (chain) {
    const nodes = chain.nodes.map(({ seat, bd, cut, bw, ...n }) => n), poly = flattenNodes(nodes, true, 0.02), front = flattenNodes(own, true, 0.02), A = Math.abs(signedArea(poly)), F = Math.abs(signedArea(front));
    made = Math.abs(area(toRegion([poly])) - A) > 1 ? { why: 'crosses' } : area(difference(toRegion([poly]), toRegion([front]))) > MOST_PAST ? { why: 'past' } : A < 0.6 * F || ledge < 8 ? { why: 'ends' } : { nodes, ledge };
  }
  kept = { key, made }; return made;
}

// A line to start from: a round lobe a little wider than the neck, far enough out to have wood round the two screws nearest
// the nut (`screwY`), running out into the body's edge on each side: in the cutaway where there is one, or straight up from
// the edge where that follows the neck. Null when the body does not reach the neck.
export function heelEndStart(own, half, heelY, screwY) {
  const at = neckSides(own, half, heelY); if (!at) return null;
  const { pts, t, b } = at, S = HEEL_END_START, N = pts.length, r = (v) => Math.round(v * 100) / 100, node = (x, y, ix, iy, ox, oy, k = 's') => ({ x: r(x), y: r(y), ix: r(ix), iy: r(iy), ox: r(ox), oy: r(oy), k });
  const nose = Math.max(Math.min(pts[t].y, pts[b].y) - S.back, screwY + S.past), w = half(nose) + S.wider, mid = nose - w;
  const side = (s) => {
    const way = -s; let i = s > 0 ? t : b, len = 0, low = i;
    // (u: along the edge toward the neck, turned a little into the body so the two never run along each other; or out of it, where the lobe is wider than the front)
    const leaves = (j, hug) => { const p = pts[j], q = pts[(j + way * 6 + 6 * N) % N], l = Math.hypot(q.x - p.x, q.y - p.y) || 1, ux = (p.x - q.x) / l, uy = (p.y - q.y) / l, c = Math.cos(LEAN), n = Math.sin(LEAN) * s * (hug ? -1 : 1); return { p, hug, ux: ux * c - uy * n, uy: uy * c + ux * n }; };
    // (where the edge keeps to the neck's side well below the round of the lobe, the line simply rises from it there)
    for (let k = i, c = 0; c < N / 4; c++, k = (k + way + N) % N) if (pts[k].y <= mid - 0.8 * w) { if (s * pts[k].x - half(pts[k].y) < 4) return leaves(k, true); break; }
    while (len < S.run) { const j = (i + way + N) % N; len += Math.hypot(pts[j].x - pts[i].x, pts[j].y - pts[i].y); i = j; if (pts[i].y < pts[low].y) low = i; else if (pts[i].y > pts[low].y + 1) break; }
    return leaves(len < S.run ? low : i);
  };
  const k = 0.5523 * w, T = side(1), B = side(-1), nodes = [];
  if (T.hug) nodes.push(node(T.p.x, T.p.y, 0, 0, T.ux * w * 0.3, T.uy * w * 0.3, 'c'), node(w, mid, 0, -w * 0.3, 0, k));
  else { const d = Math.hypot(T.p.x - w, T.p.y - mid); nodes.push(node(T.p.x, T.p.y, 0, 0, T.ux * d * 0.55, T.uy * d * 0.55, 'c'), node(w, mid, 0, -d * 0.3, 0, k)); }
  nodes.push(node(0, nose, k, 0, -k, 0));
  if (B.hug) nodes.push(node(-w, mid, 0, k, 0, -w * 0.3), node(B.p.x, B.p.y, B.ux * w * 0.3, B.uy * w * 0.3, 0, 0, 'c'));
  else { const d = Math.hypot(B.p.x + w, B.p.y - mid); nodes.push(node(-w, mid, 0, k, 0, -d * 0.3), node(B.p.x, B.p.y, B.ux * d * 0.55, B.uy * d * 0.55, 0, 0, 'c')); }
  return { nodes };
}
