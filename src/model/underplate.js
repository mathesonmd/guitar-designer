// Cavities that fit under a plate: the plate's own edge moved in, with wood left standing for each of its screws. The owner,
// 28 December 2026: "have the cavities crop to inside the plate and pickguard, also leaving wood for the screws, so you can
// easily create them and be sure they are covered and can be screwed in solid".
//
// A cavity in the top can name the plate that has to cover it (`within`: a plate's id, or 'all' for every plate together).
// Shape 'under' fills the room under that plate; any other shape is cut back to it, and what was drawn is kept.
import { offset, union, difference, intersect, opening, largestOuter, regionArea } from '../core/clip.js';
import { place, roundRect, circlePoly, bbox, signedArea, pointInPoly, distToPoly, minDistPolys } from '../core/poly.js';
import { FOLLOW_START } from '../data/controls.js';
import { followed } from './controls.js';
import { fewPoints } from './platecut.js';
import { makeCavity } from './design.js';

// A line fitted to a cavity's edge weaves across it by a little: that much past is not cut back, mm.
const LOOSE = 0.2;
// Small round holes this close to a loaded plate's edge are taken for its screws; farther in they are a switch's or a pickup's, mm.
const NEAR = 12;
// How closely the points of a cavity follow its shape, and how far inside they start, mm.
const CLOSE = 0.15, HAIR = 0.2;

// A line with the points left out that lie within `tol` of the straight line between those kept. Moving a line in and out leaves
// hundreds of them, and every step after that takes longer for each.
function thin(p, tol) {
  const n = p.length; if (n < 8) return p;
  const keep = new Uint8Array(n + 1), at = (i) => p[i % n], half = n >> 1, todo = [[0, half], [half, n]]; keep[0] = keep[half] = 1;
  while (todo.length) {
    const [a, b] = todo.pop(), A = at(a), B = at(b), dx = B.x - A.x, dy = B.y - A.y, l = Math.hypot(dx, dy); let far = tol, k = -1;
    for (let i = a + 1; i < b; i++) { const q = p[i], t = l > 0 ? Math.max(0, Math.min(1, ((q.x - A.x) * dx + (q.y - A.y) * dy) / (l * l))) : 0, d = Math.hypot(q.x - A.x - dx * t, q.y - A.y - dy * t); if (d > far) { far = d; k = i; } }
    if (k > 0) { keep[k] = 1; todo.push([a, k], [k, b]); }
  }
  return p.filter((_, i) => keep[i]);
}
const lean = (region, tol) => region.map((e) => ({ outer: thin(e.outer, tol), holes: e.holes.map((h) => thin(h, tol)) }));

export const hostsOf = (g, within) => (within === 'all' ? g.plates : g.plates.filter((p) => p.id === within));
const screwsIn = (p) => p.holes.filter((h) => h.what === 'Screw' && h.d > 0 && (h.screw !== undefined || (h.d < 5.8 && distToPoly(h, p.outer).d <= NEAR)));

// The room under the plates: a list of separate shapes, none with an island in it (an island of wood is joined to the wall).
// `post: null` leaves no wood for the screws. `wall` is the least wood between it and the neck pocket.
export function roomUnder(g, within, { rim, post, r, wall = 0 }, tol = 0.02) {
  const hosts = hostsOf(g, within); if (!hosts.length) return [];
  // (two pieces of a pickguard that was cut in two share the cut: closed up, they are one)
  const fine = tol / 4, cover = lean(hosts.length > 1 ? offset(offset(hosts.map((p) => p.outer), 0.05, tol / 2), -0.05, tol / 2) : union([hosts[0].outer]), fine);
  const posts = post === null ? [] : hosts.flatMap(screwsIn).map((h) => circlePoly(h.x, h.y, h.d / 2 + Math.max(0, post), tol / 2));
  // a bridge the plate runs under keeps its wood
  const bridge = g.bridge.outlines.length ? union(g.bridge.outlines).flatMap((e) => (regionArea(intersect(cover, [e.outer])) > 1 ? offset([e.outer], Math.max(0.01, rim), tol / 2).map((q) => q.outer) : [])) : [];
  const wood = [...posts, ...bridge, ...offset([g.pocket], Math.max(0.01, wall), tol / 2).map((e) => e.outer)];
  const eased = (region) => lean(offset(lean(offset(lean(region, fine), -R, tol / 2), fine), R, tol / 2), fine), R = r > 0 ? r + 0.04 : 0; // (a hair over, or a place just as wide as the bit closes up when it is measured)
  let room = eased(difference(offset(cover, -Math.max(0.01, rim), tol / 2), wood));
  for (let k = 0; k < 60; k++) {
    const e = room.find((q) => q.holes.length); if (!e) break;
    const hole = e.holes[0], near = minDistPolys(hole, e.outer), b = bbox(hole), w = Math.max(4, Math.min(b.w, b.h, 2 * (post || 0) + 4)), dx = near.b.x - near.a.x, dy = near.b.y - near.a.y;
    room = eased(difference(room, [place(roundRect(w, near.d + 2 * w, 0, tol), (near.a.x + near.b.x) / 2, (near.a.y + near.b.y) / 2, Math.atan2(-dx, dy))]));
  }
  return room.map((e) => e.outer).filter((p) => Math.abs(signedArea(p)) > 20);
}

// A cavity under its plate: { poly, cropped (what was drawn is cut back), lost (area of the pieces cut right off, mm²), why }.
export function fitUnder(design, g, c, drawn, tol = 0.02) {
  if (!hostsOf(g, c.within).length) return { poly: drawn, cropped: false, lost: 0 };
  const room = roomUnder(g, c.within, { rim: c.rim, post: c.post, wall: design.tooling.minWall + 0.05, r: c.shape === 'free' ? Math.min(c.r, FOLLOW_START.r) : c.r }, tol), size = (p) => Math.abs(signedArea(p));
  if (c.shape === 'under') {
    const parts = followed(design, c), on = (p) => parts.filter((q) => pointInPoly(q, p)).length;
    const best = room.reduce((m, p) => (!m || on(p) > on(m) || (on(p) === on(m) && size(p) > size(m)) ? p : m), null);
    return { poly: best, cropped: false, lost: best ? room.reduce((s, p) => s + size(p), 0) - size(best) : 0 };
  }
  if (!drawn) return { poly: null, cropped: false, lost: 0 };
  if (!room.length) return { poly: null, cropped: true, lost: 0 };
  const past = regionArea(difference(drawn, offset(room, LOOSE, tol / 2).map((e) => e.outer))) >= 0.05;
  if (!past && c.shape !== 'free') return { poly: drawn, cropped: false, lost: 0 };
  // (no corner tighter than the bit: a hair over, or a place just as wide as the bit closes up when it is measured)
  const left = opening(past ? intersect(drawn, room) : [drawn], Math.min(c.r, FOLLOW_START.r) + 0.04, tol / 2), poly = largestOuter(left);
  return { poly, cropped: past, lost: poly ? regionArea(left) - size(poly) : 0 };
}

// Make the cavity under a plate. One that followed the parts of that plate becomes it, so the two do not overlap.
export function cavityUnder(design, within, newId) {
  const mine = (c) => c.side === 'top' && ((c.shape === 'follow' && (within === 'all' ? c.follow !== 'body' : c.follow === within)) || (c.shape === 'under' && (within === 'all' || c.within === within)));
  const old = design.cavities.find(mine), base = makeCavity(0, 0, design.body.thickness), id = old ? old.id : newId('cv');
  const made = { ...base, ...(old || {}), id, side: 'top', shape: 'under', within, deepest: true, depth: old && !old.deepest ? old.depth : base.depth, under: old && old.under !== undefined ? old.under : FOLLOW_START.under, r: old && old.shape === 'under' ? old.r : FOLLOW_START.r, cover: false };
  return { id, design: { ...design, cavities: old ? design.cavities.filter((c) => c === old || !mine(c)).map((c) => (c === old ? made : c)) : [...design.cavities, made] } };
}

// Points nearly on top of each other are hard to take hold of: two closer than `TOGETHER` become one corner between them.
const TOGETHER = 2;
function apart(nodes) {
  const out = nodes.slice();
  while (out.length > 4) {
    const i = out.findIndex((n, k) => { const m = out[(k + 1) % out.length]; return Math.hypot(n.x - m.x, n.y - m.y) < TOGETHER; }); if (i < 0) break;
    const j = (i + 1) % out.length, a = out[i], b = out[j]; out[i] = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2, ix: a.ix, iy: a.iy, ox: b.ox, oy: b.oy, k: 'c' }; out.splice(j, 1);
  }
  return out;
}

// A cavity's shape as points to drag, as few as follow it. Under a plate the line runs a hair inside the room there and past the
// screws, whose wood is left all the same: so the points stay few, and a screw can still be moved afterwards.
// Its corners are single points: the bit's radius is put on them when the cavity is made.
export function cavityPoints(design, g, c) {
  const v = g.cavities.find((q) => q.id === c.id); if (!v || !v.poly) return null;
  let poly = v.drawn || v.poly;
  if (c.shape === 'under') {
    const rooms = roomUnder(g, c.within, { rim: c.rim + HAIR, post: null, r: 0, wall: design.tooling.minWall + HAIR }, 0.01), shared = (p) => regionArea(intersect(p, v.poly));
    poly = rooms.reduce((m, p) => (!m || shared(p) > shared(m) ? p : m), null) || poly;
  }
  const b = bbox(poly);
  return { shape: 'free', x: b.cx, y: b.cy, angle: 0, outline: { symmetric: false, nodes: apart(fewPoints(poly, CLOSE)).map((n) => ({ ...n, x: n.x - b.cx, y: n.y - b.cy })) } };
}
