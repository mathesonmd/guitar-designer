// Second routs for pickups that more than one maker draws, chosen on the pickup's card (`rout` on the pickup; none = the
// rout in data/pickups.js). The Roswell ones are from the dimensioned drawings of its routing templates, sold by Partsland;
// the owner sent the first of them on 28 December 2026. Same frame as data/pickups.js, mm.
//   route(p)  the opening      pieces(p)  deeper steps in it      depth  as printed on the template
//   holes     the holes on the set's second template, with the depth printed there: `in` the floor of the rout, or beside it
import { roundRect, stadium, translate, convexHull, circlePoly } from '../core/poly.js';
import { union, largestOuter } from '../core/clip.js';
import { MM_PER_IN as IN } from '../core/units.js';

const merge = (...polys) => largestOuter(union(polys)), circ = (x, y, r) => circlePoly(x, y, r, 0.005);
const flipY = (p) => p.map((q) => ({ x: q.x, y: -q.y })).reverse(), mirrorX = (p) => p.map((q) => ({ x: -q.x, y: q.y })).reverse();
const at4 = (x, y) => [[-x, y], [x, y], [-x, -y], [x, -y]];
// a round-ended slot with a wiring tab running down to a short flat (its width scaled)
const tabbed = (l, h, r, flat) => (p) => { const s = convexHull([...stadium(l, 2 * r), { x: -flat / 2, y: r - h }, { x: flat / 2, y: r - h }]); return p && p.flip ? flipY(s) : s; };
const pilot = (d, depth, short) => ({ d, depth, label: short, short }), SCREW = pilot(1.7, 1.25 * IN, 'Pickup screw'), CORNER = pilot(4.1, 0.625 * IN, 'Pickup corner');
const spots = (list, hole) => list.map(([x, y]) => ({ x, y, ...hole }));

const jBass = (l, ear, corner, depth) => ({
  route: () => merge(roundRect(l, 21, 3.6), ...at4(ear, 8.6).map(([x, y]) => circ(x, y, 6.9))),
  holes: () => [...spots(at4(corner, 7.8), CORNER), ...spots(at4(ear, 11.55), SCREW)], depth,
});
// the two halves of a P-style pickup: the same shape turned half round
const half = (list) => [...list, ...list.map(([x, y]) => [-x, -y])];
const pHalf = merge(translate(roundRect(59, 29.6, 2.6), -17.25, 13.85), circ(-45, 14, 7), circ(10.4, 14, 7));
const pBass = merge(pHalf, pHalf.map((q) => ({ x: -q.x, y: -q.y })));
const R = (label, words, more) => ({ label: `Roswell: ${label}`, basis: 'scaled', src: ['roswell'], words, ...more });

export const PICKUP_ROUTS = {
  humbucker: { roswell: R('86.0 x 40.6 mm', 'Roswell template 219111: 86.0 x 40.6 mm, the leg pockets 16.7 mm wide and 10.2 mm long, 1/4 in deeper than the rest. Mounting ring screws 81.0 x 36.8 mm apart. Width of the middle and the corners scaled.', {
    route: () => merge(roundRect(72.7, 40.6, 4.6), roundRect(86, 16.7, 3.5)),
    pieces: () => [-1, 1].map((s) => ({ key: s < 0 ? 'legs' : 'legs2', label: 'Leg pocket', poly: translate(roundRect(10.2, 16.7, 3.5), s * (43 - 5.1), 0), extraDepthKey: 'legExtra' })),
    depth: (13 / 16) * IN, legExtra: IN / 4, holes: () => spots(at4(40.5, 18.4), { d: 2.9, depth: null, label: 'Pickup ring screw', short: 'Ring screw', ring: true }),
  }) },
  strat: { roswell: R('88.9 x 28.3 mm', 'Roswell template 219091: 88.9 x 28.3 mm, ends to a 10.3 mm radius, 11/16 in deep. The flat at the bottom of the wiring tab is scaled.', { route: tabbed(88.9, 28.3, 10.3, 14.1), depth: (11 / 16) * IN }) },
  teleNeck: { roswell: R('82.5 x 24.4 mm', 'Roswell template 219095: 82.5 x 24.4 mm, ends to an 8.7 mm radius, 11/16 in deep. The flat at the bottom of the wiring tab is scaled.', { route: tabbed(82.5, 24.4, 8.7, 18.8), depth: (11 / 16) * IN }) },
  tBridge: { roswell: R('73.9 x 47.3 mm', 'Roswell template 219096: 73.9 mm across the strings, 47.3 mm along them, 7/8 in deep. Its corners are scaled, and it is centered where the class template’s rout is.', {
    // five round corners, joined by straight sides; each is [across, along, radius]
    route: () => { const s = convexHull([[-26.05, 9.95, 10.8], [-26.05, -8.3, 4.7], [2.95, 16.95, 6.5], [26.4, -2.9, 10.55], [17, -18.9, 4.95]].flatMap(([x, y, r]) => circ(x, y, r))); return s; }, depth: (7 / 8) * IN,
  }) },
  p90: { roswell: R('88.5 x 36.6 mm', 'Roswell template 219094: 88.5 x 36.6 mm, corners to an 8.5 mm radius. It prints 3/4 in deep for Fender-style bodies; for a Gibson flat top, 1 in at the neck. Its corners are rounder than Warmoth’s: hold your cover against the drawing.', { basis: 'published', route: () => roundRect(88.5, 36.6, 8.5), depth: 0.75 * IN }) },
  bassJBridge: { roswell: R('97.0 x 21.0 mm', 'Roswell template 219092: 97.0 x 21.0 mm, ears to a 6.9 mm radius, 3/4 in deep. Screws 39.8 x 23.1 mm apart. Where the ears’ centers sit is scaled.', jBass(97, 19.9, 45.85, 0.75 * IN)) },
  bassJNeck: { roswell: R('94.4 x 21.0 mm', 'Roswell template 219093: 94.4 mm long, 11/16 in deep, screws 37.9 mm apart. The rest is as its bridge template has it.', jBass(94.4, 18.95, 44.55, (11 / 16) * IN)) },
  bassP: { roswell: R('93.5 x 57.3 mm', 'Roswell template 219097: 93.5 x 57.3 mm over both halves, ears to a 7.0 mm radius, 11/16 in deep. Screws 61.0 mm apart on each half. Each half’s own size is scaled.', {
    route: (p) => (p && p.flip ? mirrorX(pBass) : pBass), depth: (11 / 16) * IN,
    holes: (p) => { const all = [...spots(half([[-44.6, 26.6], [10.2, 26.6], [-44.6, 1.4], [10.2, 1.4]]), CORNER), ...spots(half([[-47.7, 14], [13.3, 14]]), SCREW)]; return p && p.flip ? all.map((h) => ({ ...h, x: -h.x })) : all; },
  }) },
};
