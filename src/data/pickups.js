// Pickup bodies and the cavities ("routes") that hold them. Lengths in mm.
// Local frame for every shape: x runs across the strings (the pickup's long side), y runs along the
// strings with +y toward the neck, origin on the pole-piece line.
import { roundRect, stadium, bbox, translate } from '../core/poly.js';
import { union, largestOuter, offset } from '../core/clip.js';
import { SHOP } from './shop.js';
import { PICKUP_ROUTS } from './pickuprouts.js';

const IN = 25.4;
const unflat = (a) => { const p = []; for (let i = 0; i < a.length; i += 2) p.push({ x: a[i], y: a[i + 1] }); return p; };
const merge = (...polys) => largestOuter(union(polys));
const flipY = (p) => p.map((q) => ({ x: q.x, y: -q.y })).reverse();

// The T-style bridge pickup route is stored in body coordinates; re-center it on its own middle.
const tBridgeAbs = unflat(SHOP.routes.tBridgePickup);
const tb = bbox(tBridgeAbs);
const tBridgeLocal = tBridgeAbs.map((p) => ({ x: p.x - tb.cx, y: p.y - tb.cy }));

export const ROUTE_DEPTH = 0.75 * IN; // 19.05

/* ---- bass pickups: the routs in Warmoth's bass diagrams. Their screw ears and corners are scaled from the diagrams. ---- */
const circ = (x, y, r) => translate(stadium(2 * r, 2 * r), x, y);
const bassBox = (l, w) => roundRect(l * IN, w * IN, IN / 8);
// Jazz style: a long rout with two round ears in each long side, `at` inches from the middle, sticking out 0.22 in
const jRout = (l, at) => merge(bassBox(l, 0.79), ...at.flatMap((x) => [-1, 1].map((s) => circ(x * IN, s * (0.395 * IN - 1.5), 7.06))));
// Precision style: two halves, end to end corner to corner, an ear at both ends of each. The bass half sits nearer the neck.
const pHalf = (x, y) => merge(translate(roundRect(2.283 * IN, 1.145 * IN, IN / 8), x, y), ...[-1, 1].map((s) => circ(x + s * (2.283 * IN / 2 - 2.2), y, 7.3)));
const pRout = () => merge(pHalf(-0.6975 * IN, 0.5675 * IN), pHalf(0.6975 * IN, -0.5675 * IN));
const mmRout = () => merge(roundRect(3.5 * IN, 1.905 * IN, 3), circ(-1.75 * IN, 0.453 * IN, 6.7), circ(-1.75 * IN, -0.453 * IN, 6.7), circ(1.75 * IN, 0, 6.7));
const mirrorX = (p) => p.map((q) => ({ x: -q.x, y: q.y })).reverse();
const within = (poly) => largestOuter(offset(poly, -0.8, 0.01));
const BASS_BODY = ' The pickup itself is drawn 0.8 mm inside its rout, because we found no readable drawing of it: measure yours.';
const BASS_DEPTH = 'Warmoth routs its bass pickups 3/4 in (19.05 mm) deep. Many bass pickups with foam or springs under them need more: measure yours.';
const bass = (label, rout, routeNote, more = {}) => ({
  family: 'Bass pickups', label, body: null, bodyNote: `${routeNote}${BASS_BODY}`, routeNote, depthNote: BASS_DEPTH, basis: 'scaled', src: ['warmothBassRouts'],
  outline: (p) => within(rout(p)), route: rout, depth: ROUTE_DEPTH, poles: 0, defaultPos: 'middle', bass: true, ...more,
  ...(more.routeNote ? { bodyNote: `${more.routeNote}${BASS_BODY}` } : {}),
});
const soap = (label, l, w, words, more) => bass(label, () => bassBox(l, w), `Warmoth’s rout: ${l} x ${w} in (${(l * IN).toFixed(0)} x ${(w * IN).toFixed(0)} mm). ${words}The corner radius (2.4 mm) is scaled from the diagram.`, more);
const EARS = 'The screw ears are scaled from the diagram.';

// a pickup whose maker gives the housing but no rout: the housing with a little air all round (the air is assumed)
const AIR = 0.4;
const housing = (label, l, w, r, words, more = {}) => ({
  label, body: { length: l, width: w }, bodyNote: words, routeNote: `The housing with ${AIR} mm of air all round. The air and the ${r} mm corners are starting values.`, depthNote: 'No depth was found: 3/4 in is a starting value.',
  basis: 'assumed', src: [], outline: () => roundRect(l, w, r), route: () => roundRect(l + 2 * AIR, w + 2 * AIR, r + AIR), depth: ROUTE_DEPTH, poles: 0, defaultPos: 'middle', ...more,
});
// the same with pockets at both ends for the mounting legs, as far past the screws as the six-string humbucker's
const legged = (label, l, w, screws, words, more) => housing(label, l, w, 3, words, {
  body: { length: l, width: w, mountSpacing: screws }, hang: screws, routeNote: `The housing with ${AIR} mm of air all round, and leg pockets as wide and as far past the screws as the six-string humbucker’s: starting values.`,
  route: () => merge(roundRect(l + 2 * AIR, w + 2 * AIR, 3.8), roundRect(screws + 7.9, Math.min(22.9, w - 6), 4.5)), pieces: () => [{ key: 'legs', label: 'Leg pockets', poly: roundRect(screws + 7.9, Math.min(22.9, w - 6), 4.5), extraDepthKey: 'legExtra' }], defaultPos: 'bridge', ...more,
});
const nord = (label, l, w, words) => housing(label, l, w, 2.4, `Nordstrand: ${words}.`, { family: 'Bass pickups', bass: true, src: ['nordstrand'] });

export const PICKUPS = {
  humbucker: {
    label: 'Humbucker',
    body: { length: 70.2, width: 40, overall: 84, mountSpacing: 78, height: 23 },
    bodyNote: 'Fralin: cover 2.765 x 1.56 in (70.2 x 40 mm), 3.30 in (84 mm) across the mounting legs, mounting holes 3.07 in (78 mm) apart, 0.91 in (23 mm) tall to the bottom of the legs.',
    routeNote: 'Warmoth route: 3.38 x 1.65 in (86 x 42 mm) overall. The leg pockets at each end (22.9 mm wide) and the 3.8 mm corner radius are scaled from Warmoth’s diagram.',
    depthNote: 'Warmoth: 3/4 in (19.05 mm) main route. Warmoth cuts the leg pockets deeper for the mounting screws but does not publish that depth.',
    basis: 'scaled', src: ['warmothPickupRouts', 'fralin'], hang: 78,
    outline: () => roundRect(70.2, 40, 3),
    route: () => merge(roundRect(71.4, 1.65 * IN, 3.8), roundRect(3.38 * IN, 22.9, 4.5)),
    pieces: () => [{ key: 'legs', label: 'Leg pockets', poly: roundRect(3.38 * IN, 22.9, 4.5), extraDepthKey: 'legExtra' }],
    depth: ROUTE_DEPTH, poles: 6, defaultPos: 'bridge',
  },
  strat: {
    label: 'Single coil (S-style)',
    body: { length: 83.7, width: 23.2, mountSpacing: 76.9, height: 15.2 },
    bodyNote: 'Fralin: 3.29 in (83.7 mm) long, 0.915 in (23.2 mm) deep including the wiring tab, mounting holes 3.03 in (76.9 mm) apart, 0.60 in tall with cover. The cover that shows is 2.76 x 0.73 in (70.1 x 18.5 mm).',
    routeNote: 'Warmoth route: 3.34 x 1.02 in (85 x 26 mm) overall. The split between the rounded slot and the wiring-tab relief is scaled from Warmoth’s diagram.',
    depthNote: 'Warmoth: 3/4 in (19.05 mm); 5/8 in (15.9 mm) on vintage-style bodies.',
    basis: 'scaled', src: ['warmothPickupRouts', 'fralin', 'duncanSizes'],
    hang: 76.9, outline: () => stadium(2.76 * IN, 0.73 * IN),
    route: (p) => {
      const tab = [{ x: -34, y: -9.9 }, { x: 34, y: -9.9 }, { x: 9.4, y: -9.95 - 6.01 }, { x: -9.4, y: -9.95 - 6.01 }].reverse();
      const shape = merge(stadium(3.34 * IN, 19.9), tab);
      return p && p.flip ? flipY(shape) : shape;
    },
    depth: ROUTE_DEPTH, poles: 6, defaultPos: 'middle', hasFlip: true,
  },
  lipstick: {
    label: 'Lipstick tube (Danelectro)', poles: 0, tube: true,
    body: { length: 81.95, width: 15.9, mountSpacing: 71, height: 35.8 },
    bodyNote: 'The drawing of the part: a tube 81.95 mm long and 15.9 mm across with full round ends, 35.8 mm tall with its bracket, its two screws 71 mm apart. It hangs on those screws from the back of the body and is set for height there.',
    routeNote: 'The slot on the true-size drawing of the guitar: 83.3 x 17.8 mm (3.28 x 0.70 in) with full round ends, and two 1/8 in holes. That drawing has the holes 69.85 mm (2-3/4 in) apart, the part’s own drawing 71 mm: the part’s is used here. On that guitar the neck pickup is turned about 9 degrees, its treble end toward the bridge.',
    depthNote: 'No depth was found. 27.9 mm (1.1 in) lets the pickup’s 35.8 mm sink until half its tube stands above the top: a starting value.',
    basis: 'scaled', src: ['danoPickup', 'danoPlan'],
    outline: () => stadium(81.95, 15.9), route: () => stadium(83.3, 17.8),
    holes: () => [-1, 1].map((s) => ({ x: (s * 71) / 2, y: 0, d: 3.18, depth: null, label: 'Pickup screw, right through', short: 'Right through' })),
    depth: 27.9, depthBasis: 'assumed', defaultPos: 'neck',
  },
  slot: {
    label: 'Single coil, plain slot',
    body: { length: 83.7, width: 17.6 },
    bodyNote: 'For single coils without a wiring tab (EMG-style housings).',
    routeNote: 'Warmoth EMG-style route: 3.39 x 0.75 in (86 x 19 mm) with full round ends.',
    depthNote: 'Warmoth: 3/4 in (19.05 mm).',
    basis: 'published', src: ['warmothPickupRouts'],
    outline: () => stadium(83.7, 17.6),
    route: () => stadium(3.39 * IN, 0.75 * IN),
    depth: ROUTE_DEPTH, poles: 6, defaultPos: 'middle',
  },
  teleNeck: {
    label: 'T-style neck pickup',
    body: { length: 77.2, width: 21.3, mountSpacing: 70.1, height: 18.5 },
    bodyNote: 'Fralin: 3.04 in (77.2 mm) long, 0.84 in (21.3 mm) deep including the tab, mounting holes 2.76 in (70.1 mm) apart, 0.73 in tall. The cover that shows is 2.585 x 0.685 in (65.7 x 17.4 mm).',
    routeNote: 'Warmoth route: 3.20 x 0.91 in (81 x 23 mm) overall; inner proportions scaled from Warmoth’s diagram. The Black Chapel T-style template route measures 82.8 x 23.4 mm. As scaled, its round-ended part (14.4 mm) is narrower than the cover size we found (17.4 mm): measure your cover, or choose the Roswell rout.',
    depthNote: 'Warmoth: 3/4 in (19.05 mm).',
    basis: 'scaled', src: ['warmothPickupRouts', 'fralin', 'shop', 'killerRig'],
    hang: 70.1, outline: () => stadium(2.585 * IN, 0.685 * IN),
    route: (p) => {
      const tab = [{ x: -35.5, y: -7.15 }, { x: 35.5, y: -7.15 }, { x: 5.6, y: -7.2 - 8.71 }, { x: -5.6, y: -7.2 - 8.71 }].reverse();
      const shape = merge(stadium(3.2 * IN, 14.4), tab);
      return p && p.flip ? flipY(shape) : shape;
    },
    depth: ROUTE_DEPTH, poles: 6, defaultPos: 'neck', hasFlip: true,
  },
  tBridge: {
    label: 'T-style bridge pickup',
    body: { length: 73.1, width: 38.4, mountSpacing: 44.2, height: 17.5 },
    bodyNote: 'Fralin: bobbin 2.877 in (73.1 mm) long, 1.51 in (38.4 mm) front to back, rear mounting holes 1.741 in (44.2 mm) apart, 0.688 in tall. Hangs from the bridge plate.',
    routeNote: 'Route outline copied from the Black Chapel T-style class template (76.8 x 47.0 mm, already slanted). No maker publishes a dimensioned route for this pickup.',
    depthNote: 'Warmoth: 3/4 in (19.05 mm). The Black Chapel template calls for 0.8 to 1 in.',
    basis: 'shop', src: ['shop', 'fralin', 'warmothPickupRouts'],
    outline: () => null,
    route: () => tBridgeLocal,
    depth: ROUTE_DEPTH, poles: 0, defaultPos: 'tBridge', fixedAngle: true,
    home: { x: tb.cx, y: tb.cy },
  },
  p90: {
    label: 'P-90 soapbar',
    body: { length: 86.2, width: 35, height: 16.6, poleSpread: 50 },
    bodyNote: 'Fralin: 3.39 x 1.38 in (86.2 x 35 mm), 0.65 in (16.6 mm) tall, outer pole pieces 50 mm apart.',
    routeNote: 'Warmoth route: 3.44 x 1.43 in (87 x 36 mm). Corner radius (about 4.3 mm) is scaled from Warmoth’s diagram.',
    depthNote: 'Warmoth: 3/4 in (19.05 mm).',
    basis: 'scaled', src: ['warmothPickupRouts', 'fralin'],
    outline: () => roundRect(86.2, 35, 4),
    route: () => roundRect(3.44 * IN, 1.43 * IN, 4.3),
    depth: ROUTE_DEPTH, poles: 6, poleSpread: 50, defaultPos: 'neck',
  },
  filtertron: housing('Filter’Tron', 71.4, 34.9, 5, 'TV Jones, without mounting ears: cover 2.812 x 1.375 in (71.4 x 34.9 mm), 0.75 in tall at the bridge, 0.625 in at the neck.', {
    routeNote: 'Roswell template 219110: 73.5 x 37.0 mm, corners to a 7.0 mm radius.', depthNote: 'Roswell: 13/16 in.', basis: 'published', src: ['roswell', 'tvJones'], route: () => roundRect(73.5, 37, 7), depth: (13 / 16) * IN, defaultPos: 'bridge' }),
  charlie: housing('Charlie Christian', 98.4, 36.4, 4, 'The pickup itself is drawn 0.8 mm inside its rout: no drawing of it was found.', {
    routeNote: 'Roswell template 219109: 100.0 x 38.0 mm, corners to a 5.0 mm radius.', depthNote: 'Roswell: 1 in. Warmoth: 0.925 in.', basis: 'published', src: ['roswell', 'warmothPickupRouts'], route: () => roundRect(100, 38, 5), depth: IN, defaultPos: 'neck' }),
  miniHum: legged('Mini humbucker', 65.8, 27.8, 74.3, 'Seymour Duncan Vintage Mini Humbucker: 2.590 x 1.095 in (65.8 x 27.8 mm), screws 2.924 in (74.3 mm) apart.', { src: ['killerRig', 'warmothPickupRouts'], depthNote: 'Warmoth: 3/4 in (19.05 mm).' }),
  hum7: legged('Humbucker, seven strings', 78, 35.2, 88, 'Seymour Duncan, seven strings, no cover: 3.071 x 1.384 in (78.0 x 35.2 mm), screws 3.465 in (88.0 mm) apart.', { poles: 7, poleSpread: 63, src: ['killerRig', 'duncanSizes'] }),
  hum8: legged('Humbucker, eight strings', 90.8, 37.1, 95.3, 'DiMarzio, eight strings, no cover: 3.574 x 1.46 in (90.8 x 37.1 mm), screws 3.75 in (95.3 mm) apart. Seymour Duncan’s screws are 3.770 in apart.', { poles: 8, poleSpread: 73.5, src: ['killerRig', 'duncanSizes'] }),
  bassP: bass('P-style bass, split', (p) => (p && p.flip ? mirrorX(pRout()) : pRout()), `Warmoth’s rout: 3.678 x 2.28 in (93 x 58 mm) without its ears; the same diagram serves four and five strings. ${EARS}`, { hasFlip: true, flipLabel: 'Reversed: treble half nearer the neck' }),
  bassP51: bass('P-style bass, 1951 single coil', (p) => {
    const w = 16.2, y0 = -w / 2, tab = [{ x: -34, y: y0 + 0.6 }, { x: 34, y: y0 + 0.6 }, { x: 8.1, y: w / 2 - 1.06 * IN }, { x: -8.1, y: w / 2 - 1.06 * IN }].reverse();
    const shape = merge(stadium(3.34 * IN, w), tab);
    return p && p.flip ? flipY(shape) : shape;
  }, 'Warmoth’s rout: 3.34 x 1.06 in (85 x 27 mm). How it is shared between the round-ended slot and the wiring tab is scaled from the diagram.', { hasFlip: true }),
  bassJBridge: bass('J-style bass, bridge', () => jRout(3.75, [-0.768, 0.768]), `Warmoth’s rout: 3.75 x 0.79 in (96 x 20 mm) without its ears. ${EARS}`, { defaultPos: 'bridge' }),
  bassJNeck: bass('J-style bass, neck', () => jRout(3.625, [-0.726, 0.726]), `Warmoth’s rout: 3.625 x 0.79 in (92 x 20 mm) without its ears. ${EARS}`, { defaultPos: 'neck' }),
  bassJ5Bridge: bass('J-style bass, five strings, bridge', () => jRout(4.125, [-0.922, 0.682]), `Warmoth’s rout: 4.125 x 0.79 in (105 x 20 mm) without its ears, which are not in the middle. ${EARS}`, { defaultPos: 'bridge' }),
  bassJ5Neck: bass('J-style bass, five strings, neck', () => jRout(4, [-0.854, 0.735]), `Warmoth’s rout: 4 x 0.79 in (102 x 20 mm) without its ears, which are not in the middle. ${EARS}`, { defaultPos: 'neck' }),
  bassP5: bass('P-style bass, five strings', (p) => { // the three-string half is the longer one, on the bass side
    const h = (l, x, y) => merge(translate(roundRect(l * IN + 2 * AIR, 1.1 * IN + 2 * AIR, 2.7), x, y), ...[-1, 1].map((s) => circ(x + s * (l * IN / 2 - 2), y, 7))), s = merge(h(3.2, -1.13 * IN, 0.55 * IN + 0.2), h(2.26, 1.6 * IN, -0.55 * IN - 0.2)), c = bbox(s).cx, q = s.map((v) => ({ x: v.x - c, y: v.y })); return p && p.flip ? mirrorX(q) : q;
  }, 'Nordstrand, for five-string Fender basses: one cover 3.20 x 1.10 in, one 2.26 x 1.10 in (81.3 and 57.4 x 27.9 mm). The air, the ears and how the halves meet are starting values: compare with your pickup.', { hasFlip: true, flipLabel: 'Reversed: treble half nearer the neck', basis: 'assumed', src: ['nordstrand'], depthNote: 'No depth was found: 3/4 in is a starting value.' }),
  bassDark: housing('Dark Star bass pickup', 91.2, 66.3, 4, 'Hammon Engineering’s numbers for the DS-3, quoted on TalkBass: chrome mount 3.59 x 2.61 in (91.2 x 66.3 mm), its poles 1.045 in behind the mount’s front edge.', {
    family: 'Bass pickups', bass: true, basis: 'published', src: ['darkStar'], routeNote: '3.125 x 1.820 in (79.4 x 46.2 mm), corners to a 1/4 in radius, its front edge 0.24 in behind the mount’s.', depthNote: 'At most 1 in.', depth: IN,
    outline: () => translate(roundRect(91.2, 66.3, 4), 0, (1.045 - 1.305) * IN), route: () => translate(roundRect(3.125 * IN, 1.82 * IN, IN / 4), 0, (1.045 - 0.24 - 0.91) * IN) }),
  bassMM: bass('MM-style bass humbucker', mmRout, `Warmoth’s rout: 3.5 x 1.905 in (89 x 48 mm) without its three ears. ${EARS}`),
  bassMM5: soap('MM-style bass humbucker, five strings', 4.39, 1.92, ''),
  bassEmg35: soap('Bass soapbar, EMG 35', 3.5, 1.5, ''),
  bassEmg40: soap('Bass soapbar, EMG 40', 4, 1.5, '', { basis: 'assumed', src: ['emgBass', 'warmothBassRouts'], routeNote: 'EMG gives the housing 4 in long. The width (1.5 in) and corners are those of the EMG 35: starting values. No air is added around the housing.' }),
  bassEmg45: soap('Bass soapbar, EMG 45', 4.5, 1.5, '', { basis: 'assumed', src: ['emgBass', 'warmothBassRouts'], routeNote: 'EMG gives the housing 4.5 in long. The width (1.5 in) and corners are those of the EMG 35: starting values. No air is added around the housing.' }),
  bassBC: soap('Bass soapbar, Bartolini BC', 3.95, 1.25, ''),
  bassBD: soap('Bass soapbar, Bartolini BD', 3.95, 1.42, ''),
  bassAsb5: soap('Bass soapbar, Seymour Duncan ASB-5', 4.25, 1.25, 'Its diagram also says 102 mm, which does not match 4.25 in (108 mm); the drawing itself measures 4.25 in. '),
  bassAsb25: soap('Bass soapbar, Seymour Duncan ASB2-5', 4.02, 1.5, ''),
  bassP2: nord('Bass soapbar, P2 size, five strings', 108.5, 32.4, '4.27 x 1.27 in (108.5 x 32.4 mm)'),
  bassP4: nord('Bass soapbar, P4 size, six strings', 118.8, 32.4, '4.68 x 1.27 in (118.8 x 32.4 mm)'),
  custom: {
    label: 'Custom rectangle',
    body: null,
    bodyNote: 'Enter the cavity size your pickup maker recommends.',
    routeNote: 'Cavity is exactly the length, width and corner radius you enter.',
    depthNote: 'Set the depth for your pickup.',
    basis: 'assumed', src: [],
    outline: () => null,
    route: (p) => roundRect(p.len || 90, p.wid || 40, p.rad ?? 4),
    depth: ROUTE_DEPTH, poles: 0, defaultPos: 'middle', isCustom: true,
  },
};

export const PICKUP_FAMILIES = [['Guitar pickups', (k) => !PICKUPS[k].family && k !== 'custom'], ['Bass pickups', (k) => PICKUPS[k].family === 'Bass pickups'], ['Your own', (k) => k === 'custom']].map(([name, ok]) => [name, Object.keys(PICKUPS).filter(ok)]);

// The pickups to offer for a guitar or for a bass. A guitar's are for six strings but for the two made for seven and eight, so with
// `count` strings only those that are wide enough are offered; without it, all of them.
const WIDE = { 7: 'hum7', 8: 'hum8' };
export const pickupFamilies = (kind, count) => PICKUP_FAMILIES.filter(([name]) => name !== (kind === 'bass' ? 'Guitar pickups' : 'Bass pickups'))
  .map(([name, keys]) => [name, kind === 'bass' || !count || name === 'Your own' ? keys : keys.filter((k) => { const own = Object.keys(WIDE).find((n) => WIDE[n] === k); return own ? +own === count : count <= 6; })]).filter(([, keys]) => keys.length);

// Starting positions (pickup center, mm from the scale line toward the neck). Bridge and neck are the
// centers of the pickup routes on the Black Chapel T-style template (40.55 and 156.64 mm); middle is
// simply halfway between them. Pickup position is a tone choice: these are only where a new pickup lands.
export const PICKUP_HOME = {
  bridge: { y: 40.5, basis: 'shop' },
  middle: { y: 98.5, basis: 'assumed' },
  neck: { y: 156.6, basis: 'shop' },
  tBridge: { y: tb.cy, x: tb.cx, basis: 'shop' },
};

// The rout a pickup gets: the one chosen for it, or the one its entry above has.
export function routOf(p) {
  const def = PICKUPS[p.type], own = p.rout && PICKUP_ROUTS[p.type] && PICKUP_ROUTS[p.type][p.rout];
  return own ? { ...def, pieces: null, ...own } : def;
}
export const routChoices = (type) => Object.entries(PICKUP_ROUTS[type] || {}).map(([k, r]) => ({ value: k, label: r.label }));
// The hole in a pickguard for a screw that a pickup hangs from: loose on a 6-32 screw, which is 3.5 mm across (assumed).
export const HANG_HOLE = 3.7;
