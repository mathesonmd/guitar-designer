// Bridges. Local frame: x = 0 on the centerline (+x treble side), y = 0 on the scale line
// (the theoretical saddle line, exactly one scale length from the nut), +y toward the neck. Lengths in mm.
import { roundRect, translate, circlePoly } from '../core/poly.js';
import { union, largestOuter } from '../core/clip.js';
import { SHOP } from './shop.js';
import { GUITAR_SPACING } from './necks.js';
import { FINGER_ROOM } from './headless.js';

const IN = 25.4;
const row = (n, spacing) => Array.from({ length: n }, (_, i) => (i - (n - 1) / 2) * spacing);

/* ---- shapes shared by the bridges below ---- */
const box = (x0, y0, x1, y1, r = 6.35) => translate(roundRect(x1 - x0, y1 - y0, r), (x0 + x1) / 2, (y0 + y1) / 2);
// `kind` 'bridge' is a rout in the ordinary way; 'bridgePart' is a deeper step inside one, with a template of its own; 'cover' is a shallow recess for a plate.
const rout = (id, label, side, poly, depth, kind = 'bridge') => ({ id: `bridge:${id}`, ref: 'bridge', kind, label, side, poly, depth });

// Holes for a hardtail: a row of string holes and a row of screws. Everything is measured from the string holes.
function hardtail({ spacing, hole = 3.18, screws, screw = 3.18, plate }) {
  return (b) => {
    const y = -b.params.stringsBehind;
    return {
      outlines: [box(-plate[0] / 2, y + plate[2], plate[0] / 2, y + plate[1], 2)],
      holes: [
        ...screws.map(([x, dy]) => ({ x, y: y + dy, d: screw, kind: 'mount', label: 'Bridge screw', side: 'top' })),
        ...row(6, spacing).map((x) => ({ x, y, d: hole, kind: 'through', label: 'String hole', side: 'through' })),
        ...row(6, spacing).map((x) => ({ x, y, d: (5 / 16) * IN, kind: 'ferrule', label: 'String ferrule', side: 'back' })),
      ],
      routes: [],
    };
  };
}
const BEHIND = { params: { stringsBehind: 12 }, paramLabels: { stringsBehind: 'String holes behind the scale line' }, paramBasis: { stringsBehind: 'assumed' } };
const BEHIND_NOTE = 'No published distance from the scale line to this bridge’s holes was found: 12 mm is a starting value, between the Black Chapel T-style template (10.2 mm) and the Hipshot drawing (14.2 mm). Set the saddles on your bridge a quarter of the way into their travel, measure from there to the string holes, and enter it.';
const PLATE_NOTE = ' The plate’s edge on the drawing is a starting shape.';

// A tremolo that swings in the body. Everything is measured from the screws or studs it pivots on:
//   studs     how far apart they are; `six` for six screws
//   slot      the opening in the top: [across, along, how far behind the pivots it starts, how far toward the treble side its middle sits]
//   recess    for one set down into the body: [half width, past the pivots, behind them, half width of the tail, its end], from Warmoth's drawing
// From the back: the spring cavity, and the deeper part of it where the tremolo's block swings.
function tremolo({ studs, six, insert, slot, recess, plate }) {
  return (b, ctx) => {
    const p = b.params, y = p.pivotAhead, T = ctx.thickness, [w, along, gap, shift] = slot;
    const s1 = y - gap, s0 = s1 - along, half = w / 2;
    const swing = 6, cw = p.springWidth / 2, far = s0 - swing + p.springLength;
    const block = box(shift - half, s0 - swing, shift + half, s1);
    const spring = largestOuter(union([block, box(-cw, s0 - swing, cw, far)]));
    const blockDepth = T - (3 / 16) * IN, routes = [];
    if (recess) {
      const [rw, ahead, back, tw, tail] = recess;
      const all = largestOuter(union([box(-rw, y - back, rw, y + ahead, 5), box(-tw, y - tail, tw, y - back + 8, 5)]));
      const rear = largestOuter(union([box(-rw, y - back, rw, s1, 5), box(-tw, y - tail, tw, y - back + 8, 5)]));
      routes.push(rout('recess', 'Tremolo recess', 'top', all, p.recessFront), rout('recessrear', 'Tremolo recess, deeper rear', 'top', rear, p.recessRear, 'bridgePart'));
    }
    routes.push(rout('slot', 'Tremolo opening', 'top', box(shift - half, s0, shift + half, s1), Math.min(T, (9 / 8) * IN), recess ? 'bridgePart' : 'bridge'));
    routes.push(rout('spring', 'Spring cavity', 'back', spring, Math.min(T, (5 / 8) * IN)), rout('block', 'Tremolo block cavity', 'back', block, blockDepth, 'bridgePart'));
    return {
      outlines: [box(-plate[0] / 2, y - plate[1] + plate[2], plate[0] / 2, y + plate[2], 2)],
      holes: six
        ? row(6, studs / 5).map((x) => ({ x, y, d: 3.18, kind: 'mount', label: 'Bridge screw', side: 'top' }))
        : [-1, 1].map((s) => ({ x: (s * studs) / 2, y, d: insert, kind: 'stud', label: `Tremolo stud (${s < 0 ? 'bass' : 'treble'})`, side: 'top' })),
      routes,
    };
  };
}
const TREM = {
  family: 'Tremolos',
  params: { pivotAhead: 6.35, springWidth: 57, springLength: 112 },
  paramLabels: { pivotAhead: 'Pivots ahead of the scale line', springWidth: 'Spring cavity width', springLength: 'Spring cavity length' },
  paramBasis: { pivotAhead: 'assumed', springWidth: 'assumed', springLength: 'assumed' },
};
const SPRING_NOTE = ' Depths are StewMac’s: the opening 1-1/8 in from the top, the spring cavity 5/8 in from the back, and the block’s part of it to within 3/16 in of the top. The spring cavity’s width and length are starting values, picked so StewMac’s cover plate (3-3/8 x 5-7/16 in) hides it: measure your springs, claw and cover. The holes for the claw’s screws are not drawn: StewMac puts them 7/16 in from the back.';
const AHEAD_NOTE = 'StewMac’s template for a 25-1/2 in scale is set with its line 25-1/4 in from the nut, which puts the pivots 1/4 in ahead of the scale line. That its line runs through the pivots is a reading of their drawing, so check it on your own bridge: set the saddles a quarter of the way into their travel and measure to the pivots.';

// Hipshot’s bass bridges, from the figures on its drawings, in inches: width, the screws’ places across (each side of the middle), the
// screws’ and the string holes’ distance from the front edge, and the saddles’ nearest and farthest place from it.
function aStyle(n, spacing, wide, across, back, travel, src, drawing, { label, extra = '' } = {}) {
  const xs = [...new Set(across.flatMap((x) => (x ? [-x, x] : [0])))].sort((a, b) => a - b), many = { 4: 'four', 5: 'five', 6: 'six' }[n];
  return {
    label: label || `Bass, ${many} strings (Hipshot A, .${Math.round(spacing * 1000)} in)`, family: 'Bass bridges', bass: true, counts: [n], basis: 'published', src: [src, 'warmothBassBridges'], stringSpacing: spacing * IN, tall: 6,
    note: `Hipshot drawing ${drawing}: plate ${wide} x 2 in, strings ${spacing} in apart, screws ${back[0]} in from the front edge${back[1] ? ` and string holes ${back[1]} in from it` : ''}. Which figure belongs to which row is read with the help of Warmoth’s diagrams.${extra}`,
    placementNote: `The saddles travel from ${travel[0]} to ${travel[1]} in behind the plate’s front edge. The scale line starts a quarter of the way into that, leaving the rest for intonation. That is reasoned, not Hipshot’s own instruction.`,
    params: { frontAhead: (travel[0] + (travel[1] - travel[0]) / 4) * IN }, paramLabels: { frontAhead: 'Plate front edge ahead of the scale line' }, paramBasis: { frontAhead: 'assumed' },
    geometry(b) {
      const F = b.params.frontAhead, w = (wide * IN) / 2;
      return {
        outlines: [box(-w, F - 2 * IN, w, F, 3.2)], saddleBand: { y0: F - travel[1] * IN, y1: F - travel[0] * IN, halfWidth: w }, routes: [],
        holes: [
          ...xs.map((x) => ({ x: x * IN, y: F - back[0] * IN, d: 3.18, kind: 'mount', label: 'Bridge screw', side: 'top' })),
          ...(back[1] ? row(n, spacing * IN).map((x) => ({ x, y: F - back[1] * IN, d: 3.18, kind: 'through', label: 'String hole', side: 'through' })) : []),
        ],
      };
    },
    holeNote: `Screw marks are shown at 1/8 in: drill pilots to suit your screws.${back[1] ? ' The string holes are shown at 1/8 in too: they are only for stringing through the body, and thick bass strings and their ferrules need more, so measure yours.' : ''}`,
  };
}

// A Bigsby behind a tune-o-matic. The bridge is the Gotoh one below without its tailpiece. Nothing is routed for the vibrato.
//   end   it hinges on a plate screwed to the end of the body, so its place comes from the body's end (`tip`: from the hinge to its front)
//   top   it screws to a flat top, so its place comes from the bridge (`frontBehind`: from the middle of the bridge back to its front)
// The sizes are off the maker's own drawings (bigsbyDrawings): overall lengths and widths are printed there, the rest was measured on
// them and scaled by those. Along the part, places are millimeters from its rear (the hinge line, or the rear edge of a B5); across it,
// from the centerline. `bass` and `treble` are the inner and outer edge of each side arm, `boss` the seat of the spring, `bossOut` how far
// it reaches, `holes` the screw holes through the casting, and `plate` the hinge plate: its half width, its height down the end of the
// body, and its holes as [from the centerline, below the hinge line].
// The B5's drawing says 4-3/4 in long, but its width and its height give one scale and that length another, 11% off; at the first
// scale it is as long as the B50, whose drawing is the same and agrees with itself. So the B5 takes the B50's sizes.
const BIGSBY = {
  B7: { end: true, tip: 177.8, bassFront: 164.7, bar: 108.7, tension: 155.9, open: 83.7, bass: [27.1, 41.4], treble: [26.9, 41.5], boss: 135.3, bossOut: 50.6, d: 3.6, holes: [[-34.4, 140.3], [34.8, 170]], plate: { half: 25, h: 44.45, d: 3.2, holes: [[-16.55, 21.3], [16.55, 21.3], [-11.9, 35.6], [11.9, 35.6]] } },
  B3: { end: true, tip: 149.2, bassFront: 118, bar: 110, tension: null, open: 84.5, bass: [28.2, 41.4], treble: [28.2, 41.3], boss: 136.5, bossOut: 50.7, d: 0, holes: [], plate: { half: 25, h: 44.45, d: 3.2, holes: [[-17, 21.5], [17, 21.5], [-12.5, 36.8], [12.5, 36.8]] } },
  B6: { end: true, tip: 177.8, bassFront: 146.7, bar: 138.9, tension: null, open: 113.4, bass: [28.2, 41.4], treble: [28.2, 41.3], boss: 165.4, bossOut: 50.7, d: 0, holes: [], plate: { half: 25, h: 57.15, d: 2.4, holes: [[-16.8, 21], [16.8, 21], [0, 48.7]] } },
  B50: { end: false, tip: 109.5, bassFront: 97.2, bar: 40.3, tension: 87.8, open: 21.3, bass: [27.8, 42.8], treble: [27.5, 42.6], boss: 66.7, bossOut: 51, d: 4.37, holes: [[-25.9, 15.3], [25.9, 15.3], [-35.6, 71.6], [34.9, 101.9]], plate: null },
};
function bigsby(model) {
  const V = BIGSBY[model];
  return (b, ctx) => {
    const p = b.params, tom = BRIDGES.tom.geometry({ params: { tailDistance: 0 } }, ctx), yc = -(ctx.compTreble + ctx.compBass) / 2, butt = Number.isFinite(ctx.endY) ? ctx.endY : -190;
    const front = V.end ? butt + (Number.isFinite(p.tip) ? p.tip : V.tip) : yc - p.frontBehind, rear = front - V.tip, at = (x, u) => ({ x, y: rear + u }), [bi, bo] = V.bass, [ti, to] = V.treble, r = V.bossOut - to, round = V.tension === null;
    const curve = (n, f) => Array.from({ length: n + 1 }, (_, k) => f(k / n)), hip = V.open + 12, heel = V.end ? [at(-22.3, 0), at(22.3, 0)] : curve(16, (t) => at(-29.5 * Math.cos(t * Math.PI), 7 - 7 * Math.sin(t * Math.PI)));
    const hump = curve(12, (t) => at(to + r * (0.5 - 0.5 * Math.cos(t * 2 * Math.PI)), V.boss - 17 + 34 * t)), knob = curve(16, (t) => { const a = (-0.4 + t * 1.42) * Math.PI, q = 12.4; return at(V.bossOut - q + q * Math.cos(a), V.boss + q * Math.sin(a)); });
    const treble = round ? [at(to, V.boss - 14), ...knob, at(ti, V.boss - 10)] : [...hump, ...curve(8, (t) => at((ti + to) / 2 + ((to - ti) / 2) * Math.cos(t * Math.PI), V.tip - (to - ti) / 2 + ((to - ti) / 2) * Math.sin(t * Math.PI)))];
    const bow = curve(24, (t) => at((ti - bi) / 2 + ((ti + bi) / 2) * Math.cos(t * Math.PI), V.open + 24 - 24 * Math.sin(t * Math.PI)));
    const frame = [...heel, at(to, hip), ...treble, ...bow, at(-bi, V.bassFront), at(-bo + 2, V.bassFront), at(-bo, V.bassFront - 2), at(-bo, hip)];
    return { outlines: [tom.outlines[0], frame], routes: [], holes: [...tom.holes.slice(0, 2), ...V.holes.map(([x, u]) => ({ ...at(x, u), d: V.d, kind: 'mount', label: 'Vibrato screw', side: 'top' }))],
      vibrato: { ...V, frame, front, rear, barY: rear + V.bar, tensionY: V.tension === null ? null : rear + V.tension, hinge: V.end ? box(-V.plate.half, rear - 4, V.plate.half, rear, 1) : null, half: Math.min(bi, ti) } };
  };
}
const HINGED = { family: 'Bigsby vibratos', tall: 9, stringSpacing: 10.4, paramLabels: { tip: 'Front of the casting, from the end of the body' }, paramBasis: { tip: 'published' },
  holeNote: 'Bridge anchors are 11.3 mm (Gotoh). Screw holes are the size of the holes in the part: drill the pilot holes smaller, to suit your screws. The hinge plate’s holes go in the end of the body, so they are in no file; the checks give their places.' };
const HINGED_PLACE = 'It hinges on a plate screwed to the end of the body, on the centerline, so its place depends on where the body ends. The drawing takes the hinge to sit right at the edge of a flat top. Lay the real one on the body with the strings on before you drill.';
const ON_TOP = { family: 'Bigsby vibratos', tall: 9, stringSpacing: 10.4, params: { frontBehind: 63.5 }, paramLabels: { frontBehind: 'Front of the casting, behind the bridge' }, paramBasis: { frontBehind: 'assumed' },
  holeNote: 'Bridge anchors are 11.3 mm (Gotoh). The vibrato’s four screw holes are 11/64 in (4.37 mm), the size of the holes in the casting: drill the pilot holes smaller, to suit your screws.',
  placementNote: 'It screws to a flat top with four screws. The 2-1/2 in (63.5 mm) from the bridge to its front is one builder’s figure. Lay it on the body with the strings on to find its place before you drill.' };

// A headless bridge: the strings are tuned by knobs at its rear. `knobs` says where they are, and the finger rout behind them is cut only
// where the body runs on far enough to hold it.
function headless({ wide, long, screws = [], extra = 0 }) {
  return (b, ctx) => {
    const p = b.params, F = p.frontAhead, l = p.plateLong || long, w = wide ? wide / 2 : ((ctx.count - 1) * ctx.spacing) / 2 + Math.max(2, p.plateMargin), rear = F - l, end = Number.isFinite(ctx.endY) ? ctx.endY : -190;
    const cut = p.fingerLong > 0 && p.fingerDeep > 0 && rear - p.fingerLong > end + 8;
    return {
      outlines: [box(-w, rear, w, F, 2)], holes: screws.map(([x, dy]) => ({ x, y: F - dy, d: 3.18, kind: 'mount', label: 'Bridge screw', side: 'top' })), knobs: { rear, half: w, rout: cut },
      routes: cut ? [rout('fingers', 'Finger rout behind the bridge', 'top', box(-w - extra, rear - p.fingerLong, w + extra, rear + 6, 8), Math.min(ctx.thickness - 5, p.fingerDeep))] : [],
    };
  };
}
const HEADLESS = {
  family: 'Headless bridges', headless: true, tall: 7,
  params: { frontAhead: 3.05, fingerLong: FINGER_ROOM.long, fingerDeep: FINGER_ROOM.deep },
  paramLabels: { frontAhead: 'Plate front edge ahead of the scale line', fingerLong: 'Finger rout, length behind the bridge', fingerDeep: 'Finger rout, depth' },
  paramBasis: { frontAhead: 'assumed', fingerLong: 'assumed', fingerDeep: 'assumed' },
  placementNote: 'Hipshot’s saddles travel from 0.02 to 0.42 in behind the plate’s front edge. The scale line starts a quarter of the way into that, leaving the rest for intonation. That is reasoned, not Hipshot’s own instruction.',
  holeNote: 'Its screw holes are not drawn: mark them from the bridge itself.',
};
const FINGER_NOTE = ' The finger rout behind the knobs is a starting size, and is cut only where the body runs on past the bridge.';
const hipHeadless = (n, wide, long, words, more) => ({ ...HEADLESS, label: `Headless, ${words} strings (Hipshot)`, counts: [n], basis: 'published', stringSpacing: 0.416 * IN, geometry: headless({ wide: wide * IN, long: long * IN }), ...more });

export const BRIDGES = {
  headless6: hipHeadless(6, 2.753, 3.199, 'six', { src: ['hipshotHeadless6'], note: 'Hipshot drawing 4H600: 2.753 in (69.9 mm) wide, 3.199 in (81.3 mm) long, strings 0.416 in (10.6 mm) apart. Which figure is which is read from the drawing’s text, so hold your bridge against it.' + FINGER_NOTE }),
  headless7: hipHeadless(7, 3.169, 3.2, 'seven', { src: ['hipshotHeadless7'], note: 'Hipshot drawing 4H700: 3.169 in (80.5 mm) wide, 3.200 in (81.3 mm) long, strings 0.416 in (10.6 mm) apart. Which figure is which is read from the drawing’s text, so hold your bridge against it.' + FINGER_NOTE }),
  headless8: hipHeadless(8, 3.585, 3.2, 'eight', { basis: 'assumed', src: ['hipshotHeadless7'], note: 'No drawing of the eight-string one was found: this is the seven-string bridge one string (0.416 in) wider.' + FINGER_NOTE }),
  headlessOwn: { ...HEADLESS, label: 'Headless, your own bridge by its size', basis: 'assumed', src: [], stringSpacing: GUITAR_SPACING, ownSpacing: true, any: true,
    params: { ...HEADLESS.params, plateMargin: 9, plateLong: 81 }, paramLabels: { ...HEADLESS.paramLabels, plateMargin: 'Plate past the outer strings', plateLong: 'Plate length along the strings' }, paramBasis: { ...HEADLESS.paramBasis, plateMargin: 'assumed', plateLong: 'assumed' },
    note: 'A plate of the size you type in, or a row of single-string units taken as one. It starts at about the size of a Hipshot.' + FINGER_NOTE, placementNote: 'Where the scale line falls on the plate is assumed.', geometry: headless({}) },
  guitarOwn: {
    label: 'Your own bridge by its size', basis: 'assumed', src: [], tall: 6, stringSpacing: GUITAR_SPACING, ownSpacing: true, counts: null,
    note: 'A plate of the size you type in, with no holes.', placementNote: 'Where the scale line falls on the plate is assumed.',
    params: { frontAhead: 8, plateMargin: 10, plateLong: 41 }, paramLabels: { frontAhead: 'Plate front edge ahead of the scale line', plateMargin: 'Plate past the outer strings', plateLong: 'Plate length along the strings' }, paramBasis: { frontAhead: 'assumed', plateMargin: 'assumed', plateLong: 'assumed' },
    geometry: (b, ctx) => { const { frontAhead: F, plateMargin: m, plateLong: l } = b.params, w = ((ctx.count - 1) * ctx.spacing) / 2 + Math.max(2, m); return { outlines: [box(-w, F - Math.max(10, l), w, F, 2.5)], holes: [], routes: [] }; },
    holeNote: 'Mark its screw holes from the bridge itself.',
  },
  hipshot: {
    label: 'Hardtail, string-through (Hipshot .430 in)',
    basis: 'published', src: ['hipshot', 'warmothBridgeRouts'],
    stringSpacing: 0.43 * IN, // 10.922
    note: 'Hipshot drawing 41200M: plate 2.875 x 1.619 in, three mounting screws 0.890 in apart and 1.125 in behind the front edge, six string holes 0.430 in apart and 0.865 in behind the front edge.',
    placementNote: 'Hipshot’s drawing shows the saddle faces between 0.229 and 0.529 in behind the plate’s front edge. The default puts the scale line a quarter of the way into that travel, leaving the rest for intonation. This placement is reasoned from the drawing, not a Hipshot instruction: check it against your bridge before drilling.',
    params: { frontAhead: 0.304 * IN }, // plate front edge this far toward the neck from the scale line
    paramLabels: { frontAhead: 'Plate front edge ahead of the scale line' },
    paramBasis: { frontAhead: 'assumed' },
    geometry(b) {
      const F = b.params.frontAhead;
      const plate = translate(roundRect(2.875 * IN, 1.619 * IN, 2.5), 0, F - (1.619 * IN) / 2);
      return {
        outlines: [plate],
        saddleBand: { y0: F - 0.529 * IN, y1: F - 0.229 * IN, halfWidth: (2.875 * IN) / 2 },
        holes: [
          ...row(3, 0.89 * IN).map((x) => ({ x, y: F - 1.125 * IN, d: 3.18, kind: 'mount', label: 'Bridge screw', side: 'top' })),
          ...row(6, 0.43 * IN).map((x) => ({ x, y: F - 0.865 * IN, d: 3.18, kind: 'through', label: 'String hole', side: 'through' })),
          ...row(6, 0.43 * IN).map((x) => ({ x, y: F - 0.865 * IN, d: (5 / 16) * IN, kind: 'ferrule', label: 'String ferrule', side: 'back' })),
        ],
        routes: [],
      };
    },
    holeNote: 'String holes 1/8 in (3.18 mm) through the body; back side drilled 5/16 in for ferrules (Warmoth). Mounting screw marks are shown at 1/8 in: drill pilots to suit your screws.',
  },
  tom: {
    label: 'Tune-o-matic and stop tailpiece (Gotoh)', family: 'Stud-mounted', tall: 9,
    basis: 'published', src: ['gotohTom', 'warmothBridgeRouts'],
    stringSpacing: 10.4,
    note: 'Gotoh: bridge studs 74 mm apart, tailpiece studs 82 mm apart, saddles 10.4 mm apart (52 mm string spread), bridge anchors 11.3 mm diameter. The bass-side post sits 1/8 in (3.18 mm) farther back than the treble post.',
    placementNote: 'The bridge center sits behind the scale line by the average of your treble and bass compensation, with Gotoh’s 1/8 in slant. Gotoh notes a neck pocket angle of 1-1/2 to 3 degrees is needed with this bridge; this designer does not cut an angled pocket yet. Tailpiece distance follows Warmoth’s route (about 39.5 mm); Gotoh’s own sheet shows about 50 mm. Either works: it sets the string break angle.',
    params: { tailDistance: 39.5 },
    paramLabels: { tailDistance: 'Tailpiece studs behind the bridge' },
    paramBasis: { tailDistance: 'published' },
    geometry(b, ctx) {
      const yc = -(ctx.compTreble + ctx.compBass) / 2;
      const slant = (1 / 8) * IN / 2;
      const yT = yc + slant, yB = yc - slant;
      const bar = [{ x: -44, y: yB - 7 }, { x: 44, y: yT - 7 }, { x: 44, y: yT + 7 }, { x: -44, y: yB + 7 }];
      const tail = translate(roundRect(100, 16, 8), 0, yc - b.params.tailDistance);
      return {
        outlines: [bar, tail],
        holes: [
          { x: 37, y: yT, d: 11.3, kind: 'stud', label: 'Bridge post (treble)', side: 'top' },
          { x: -37, y: yB, d: 11.3, kind: 'stud', label: 'Bridge post (bass)', side: 'top' },
          { x: 41, y: yc - b.params.tailDistance, d: 11.3, kind: 'stud', label: 'Tailpiece stud', side: 'top', unsized: true },
          { x: -41, y: yc - b.params.tailDistance, d: 11.3, kind: 'stud', label: 'Tailpiece stud', side: 'top', unsized: true },
        ],
        routes: [],
      };
    },
    holeNote: 'Bridge anchors are 11.3 mm (Gotoh). Tailpiece stud holes are drawn the same size as a marker only: drill to fit the bushings you have.',
  },
  bigsbyB7: { ...HINGED, label: 'Tune-o-matic and Bigsby B7 or B70', basis: 'scaled', src: ['bigsbyDrawings', 'bigsbyB7', 'gotohTom'], params: { tip: 177.8 }, geometry: bigsby('B7'), placementNote: HINGED_PLACE,
    note: 'For solid bodies, carved or flat. Its maker: 8-3/4 in (222.3 mm) long, of which 1-3/4 in is the hinge plate, and 3-5/8 in (92.1 mm) wide; the B70 is 8-11/16 in (220.7 mm) long. The places of its bars and holes were measured on the maker’s drawing. A second bar holds the strings down.' },
  bigsbyB3: { ...HINGED, label: 'Tune-o-matic and Bigsby B3', basis: 'scaled', src: ['bigsbyDrawings', 'bigsbyB3', 'gotohTom'], params: { tip: 149.2 }, geometry: bigsby('B3'), placementNote: HINGED_PLACE,
    note: 'For thin hollow and semi-hollow bodies, or carved solid ones. Its maker: 7-5/8 in (193.7 mm) long, of which 1-3/4 in is the hinge plate, and 3-5/8 in (92.1 mm) wide. The places of its bar and holes were measured on the maker’s drawing.' },
  bigsbyB6: { ...HINGED, label: 'Tune-o-matic and Bigsby B6', basis: 'scaled', src: ['bigsbyDrawings', 'bigsbyB6', 'gotohTom'], params: { tip: 177.8 }, geometry: bigsby('B6'), placementNote: HINGED_PLACE,
    note: 'For large hollow bodies. Its maker: 9-1/4 in (235 mm) long, of which 2-1/4 in is the hinge plate, and 3-5/8 in (92.1 mm) wide. The places of its bar and holes were measured on the maker’s drawing, whose scale is up to 6% apart between the plate and the rest.' },
  bigsbyB5: { ...ON_TOP, label: 'Tune-o-matic and Bigsby B5', basis: 'scaled', src: ['bigsbyDrawings', 'bigsbyB5', 'bigsbyB50', 'gotohTom'], geometry: bigsby('B50'),
    note: 'For flat tops. Its maker says 4-3/4 in (120.7 mm) long, but the maker’s own drawing, scaled by its width or its height, comes out at the B50’s 4-5/16 in (109.5 mm). The B50’s sizes are used here: measure yours.' },
  bigsbyB50: { ...ON_TOP, label: 'Tune-o-matic and Bigsby B50', basis: 'scaled', src: ['bigsbyDrawings', 'bigsbyB50', 'gotohTom'], geometry: bigsby('B50'),
    note: 'For flat tops. Its maker: 4-5/16 in (109.5 mm) long and 3-11/16 in wide. The places of its bars and holes were measured on the maker’s drawing.' },
  tStyle: {
    label: 'T-style bridge, string-through',
    basis: 'shop', src: ['shop', 'warmothBridgeRouts'],
    stringSpacing: SHOP.tBridge.stringSpacing,
    note: 'Hole pattern from the Black Chapel T-style class template (“Modern bridge”): six string holes 10.87 mm apart, three mounting screws at the centerline and 33 mm either side. Warmoth’s vintage T-style pattern uses nearly the same string spacing (0.429 in).',
    placementNote: 'String holes sit 10.2 mm behind the scale line, as on the Black Chapel template. Confirm against the bridge you are using.',
    params: {},
    geometry() {
      const t = SHOP.tBridge;
      return {
        outlines: [],
        holes: [
          ...row(6, t.stringSpacing).map((x) => ({ x, y: t.stringThroughY, d: t.stringHole, kind: 'through', label: 'String hole', side: 'through' })),
          ...row(6, t.stringSpacing).map((x) => ({ x, y: t.stringThroughY, d: (5 / 16) * IN, kind: 'ferrule', label: 'String ferrule', side: 'back' })),
          ...t.mountX.map((x) => ({ x, y: t.mountY, d: t.mountHole, kind: 'mount', label: 'Bridge screw', side: 'top' })),
        ],
        routes: [],
      };
    },
    holeNote: 'Holes are drawn 3.3 mm as on the Black Chapel template; back side 5/16 in for ferrules (Warmoth).',
  },
  hipshotMetric: {
    label: 'Hardtail, string-through (Hipshot 10.5 mm)', ...BEHIND,
    basis: 'scaled', src: ['warmothBridgeRouts'], stringSpacing: 10.5,
    note: 'Warmoth’s diagram for the Hipshot 41060: strings 0.416 in (10.5 mm) apart, three screws 0.875 in (22 mm) apart. The screws’ distance behind the string holes (6.8 mm) is scaled from the diagram.' + PLATE_NOTE,
    placementNote: BEHIND_NOTE,
    geometry: hardtail({ spacing: 10.5, screws: [-22.2, 0, 22.2].map((x) => [x, -6.8]), plate: [73, 29, -12] }),
    holeNote: 'String and screw holes are 1/8 in (3.18 mm) on Warmoth’s diagram; back side 5/16 in for ferrules.',
  },
  stratHardtail: {
    label: 'S-style hardtail, vintage (six strings through)', ...BEHIND,
    basis: 'scaled', src: ['warmothBridgeRouts'], stringSpacing: 0.446 * IN,
    note: 'Warmoth’s diagram: strings 0.446 in (11.3 mm) apart, three screws 0.89 in (22.6 mm) apart. The screws’ distance behind the string holes (6.9 mm) is scaled from the diagram.' + PLATE_NOTE,
    placementNote: BEHIND_NOTE,
    geometry: hardtail({ spacing: 0.446 * IN, screws: [-0.89, 0, 0.89].map((x) => [x * IN, -6.9]), plate: [70, 29, -12] }),
    holeNote: 'String and screw holes are 1/8 in (3.18 mm) on Warmoth’s diagram; back side 5/16 in for ferrules.',
  },
  stratHardtailModern: {
    label: 'S-style hardtail, modern (six strings through)', ...BEHIND,
    basis: 'scaled', src: ['warmothBridgeRouts'], stringSpacing: 10.5,
    note: 'Warmoth’s American Standard flat mount diagram: strings 0.413 in (10.5 mm) apart, three screws 0.827 in (21 mm) apart. The screws’ distance behind the string holes (6.8 mm) is scaled from the diagram.' + PLATE_NOTE,
    placementNote: BEHIND_NOTE,
    geometry: hardtail({ spacing: 10.5, screws: [-21, 0, 21].map((x) => [x, -6.8]), plate: [70, 29, -12] }),
    holeNote: 'String and screw holes are 1/8 in (3.18 mm) on Warmoth’s diagram; back side 5/16 in for ferrules.',
  },
  teleVintage: {
    label: 'T-style bridge, vintage (four screws)', ...BEHIND,
    basis: 'scaled', src: ['warmothBridgeRouts'], stringSpacing: 0.429 * IN,
    note: 'Warmoth’s diagram: strings 0.429 in (10.9 mm) apart, four screws 0.85 in (21.6 mm) apart. The screws sit 8.1 mm ahead of the string holes, scaled from the diagram. The plate that carries the pickup is not drawn.',
    placementNote: BEHIND_NOTE,
    geometry: (b, ctx) => ({ ...hardtail({ spacing: 0.429 * IN, screws: [-1.5, -0.5, 0.5, 1.5].map((x) => [x * 0.85 * IN, 8.1]), plate: [80, 20, -8] })(b, ctx), outlines: [] }),
    holeNote: 'String and screw holes are 1/8 in (3.18 mm) on Warmoth’s diagram; back side 5/16 in for ferrules.',
  },
  teleModern: {
    label: 'T-style bridge, modern (three screws)', ...BEHIND,
    basis: 'scaled', src: ['warmothBridgeRouts'], stringSpacing: 10.5,
    note: 'Warmoth’s American Standard diagram: strings 0.413 in (10.5 mm) apart, three screws 1.276 in (32.4 mm) apart. The screws’ distance behind the string holes (5.3 mm) is scaled from the diagram. The plate that carries the pickup is not drawn.',
    placementNote: BEHIND_NOTE,
    geometry: (b, ctx) => ({ ...hardtail({ spacing: 10.5, screws: [-32.4, 0, 32.4].map((x) => [x, -5.3]), plate: [80, 20, -8] })(b, ctx), outlines: [] }),
    holeNote: 'String and screw holes are 1/8 in (3.18 mm) on Warmoth’s diagram; back side 5/16 in for ferrules.',
  },
  gotoh101: {
    label: 'Hardtail, five screws (Gotoh 101 and 102)', ...BEHIND,
    basis: 'scaled', src: ['warmothBridgeRouts'], stringSpacing: 10.5,
    note: 'Warmoth’s diagram: strings 10.5 mm apart, back screws 1.29 in apart, holes 0.187 in for the strings and 0.109 in for the screws. The two front screws (21.5 mm ahead of the strings) and the three back ones (13.3 mm behind) are scaled from the diagram.' + PLATE_NOTE,
    placementNote: BEHIND_NOTE,
    geometry: hardtail({ spacing: 10.5, hole: 4.75, screw: 2.77, screws: [[-32.8, 21.5], [32.8, 21.5], [-32.8, -13.3], [0, -13.3], [32.8, -13.3]], plate: [76, 26, -18] }),
    holeNote: 'String holes 0.187 in, screw holes 0.109 in (Warmoth); back side 5/16 in for ferrules, which may need to be bigger for these string holes.',
  },
  trem6: {
    label: 'S-style tremolo, vintage six screws', ...TREM,
    basis: 'scaled', src: ['warmothBridgeRouts', 'stewmacStratTrem', 'stewmacTremCover'], stringSpacing: 0.446 * IN,
    note: 'Warmoth’s diagram: six screws across 2.2 in (55.9 mm), 1/8 in holes. The opening behind them (78 x 17.5 mm, starting 12.4 mm behind the screws, its middle 4.9 mm toward the treble side) is scaled from the diagram. String spacing is the vintage 2-7/32 in.' + SPRING_NOTE,
    placementNote: AHEAD_NOTE,
    geometry: tremolo({ studs: 2.2 * IN, six: true, slot: [78, 17.5, 12.4, 4.9], plate: [68, 44, 5] }),
    holeNote: 'Six 1/8 in holes on Warmoth’s diagram: drill pilots to suit your screws.',
  },
  trem2: {
    label: 'S-style tremolo, modern two studs', ...TREM,
    basis: 'scaled', src: ['warmothBridgeRouts', 'stewmacStratTrem', 'stewmacTremCover'], stringSpacing: 10.5,
    note: 'Warmoth’s American Standard diagram: studs 2.2 in (55.9 mm) apart in 0.375 in holes, an opening 3.11 x 0.69 in. Where the opening sits (12.7 mm behind the studs, its middle 4.9 mm toward the treble side) is scaled from the diagram. The 10.5 mm string spacing is Warmoth’s for the same maker’s hardtail.' + SPRING_NOTE,
    placementNote: AHEAD_NOTE,
    geometry: tremolo({ studs: 2.2 * IN, insert: 0.375 * IN, slot: [3.11 * IN, 0.69 * IN, 12.7, 4.9], plate: [70, 44, 5] }),
    holeNote: 'Stud inserts in 0.375 in holes (Warmoth).',
  },
  gotoh510: {
    label: 'Tremolo, two studs (Gotoh 510)', ...TREM,
    basis: 'scaled', src: ['warmothBridgeRouts', 'gotoh510', 'stewmacStratTrem', 'stewmacTremCover'], stringSpacing: 10.8,
    note: 'Warmoth’s diagram: studs 2.2 in apart in 0.388 in holes, an opening 3.15 x 0.79 in. Its place (12.9 mm behind the studs, its middle 5 mm toward the treble side) is scaled from the diagram. Strings 54 mm across and a 42 mm block are from a seller’s sheet for the 510TS-FE1: on a thin body the block can reach the cover.' + SPRING_NOTE,
    placementNote: AHEAD_NOTE,
    geometry: tremolo({ studs: 2.2 * IN, insert: 0.388 * IN, slot: [3.15 * IN, 0.79 * IN, 12.9, 5], plate: [83.5, 40, 5] }),
    holeNote: 'Stud inserts in 0.388 in holes (Warmoth). The seller gives the anchors as 10 mm across and 22.5 mm long.',
  },
  vs100: {
    label: 'Tremolo, two studs (Wilkinson VS100)', ...TREM,
    basis: 'scaled', src: ['warmothBridgeRouts', 'vs100', 'stewmacStratTrem', 'stewmacTremCover'], stringSpacing: 10.8,
    note: 'Warmoth’s diagram: studs 2.15 in (54.5 mm) apart in 0.382 in holes. StewMac gives 2-3/16 in between the studs and 2-1/8 in across the strings: measure yours. The opening (79 x 21 mm, 10.5 mm behind the studs, its middle 6 mm toward the treble side) is scaled from the diagram, without the small step at its corner.' + SPRING_NOTE,
    placementNote: AHEAD_NOTE,
    geometry: tremolo({ studs: 2.15 * IN, insert: 0.382 * IN, slot: [79, 21, 10.5, 6], plate: [84, 42, 5] }),
    holeNote: 'Stud inserts in 0.382 in holes (Warmoth); StewMac asks for a 3/8 in drill.',
  },
  floyd: {
    label: 'Floyd Rose, on top of the body', ...TREM, family: 'Locking tremolos',
    params: { ...TREM.params, pivotAhead: 12.7 }, paramBasis: { ...TREM.paramBasis, pivotAhead: 'published' },
    basis: 'scaled', src: ['warmothBridgeRouts', 'stewmacFloyd', 'floydSpacing', 'stewmacTremCover'], stringSpacing: 0.42 * IN,
    note: 'Warmoth’s diagram: studs 2.913 in (74 mm) apart in 0.390 in holes. The opening (80.7 x 23 mm, 10.7 mm behind the studs, its middle 4.8 mm toward the treble side) is scaled from the diagram. Floyd Rose gives 0.420 in from string to string. The locking nut is not drawn.' + SPRING_NOTE,
    placementNote: 'StewMac sets the two mounting holes 25 in from the nut on a 25-1/2 in scale: 1/2 in ahead of the scale line.',
    geometry: tremolo({ studs: 2.913 * IN, insert: 0.39 * IN, slot: [80.7, 23, 10.7, 4.8], plate: [90, 60, 7] }),
    holeNote: 'Stud inserts in 0.390 in holes (Warmoth). StewMac also describes an older version held by wood screws.',
  },
  floydRecessed: {
    label: 'Floyd Rose, set down into the body', ...TREM, family: 'Locking tremolos',
    params: { ...TREM.params, pivotAhead: 12.7, recessFront: (1 / 8) * IN, recessRear: (5 / 16) * IN },
    paramLabels: { ...TREM.paramLabels, recessFront: 'Recess depth by the studs', recessRear: 'Recess depth behind them' },
    paramBasis: { ...TREM.paramBasis, pivotAhead: 'published', recessFront: 'published', recessRear: 'published' },
    basis: 'scaled', src: ['warmothBridgeRouts', 'stewmacFloyd', 'stewmacFloydRecess', 'floydSpacing', 'stewmacTremCover'], stringSpacing: 0.42 * IN,
    note: 'Warmoth’s diagram for a recessed original: studs 2.913 in (74 mm) apart in 0.390 in holes. The recess (91.4 mm wide around the bridge, 68.4 mm wide behind it) and the opening are scaled from the diagram. StewMac routs the recess between 1/8 and 5/16 in deep: the shallow end is used by the studs, so they keep their wood, and the deep end behind them. The locking nut is not drawn.' + SPRING_NOTE,
    placementNote: 'StewMac sets the two mounting holes 25 in from the nut on a 25-1/2 in scale: 1/2 in ahead of the scale line.',
    geometry: tremolo({ studs: 2.913 * IN, insert: 0.39 * IN, slot: [80.7, 22, 10.7, 4.8], recess: [45.7, 5.4, 34.4, 34.2, 72.3], plate: [90, 60, 5] }),
    holeNote: 'Stud inserts in 0.390 in holes (Warmoth).',
  },
  evertune: {
    label: 'EverTune F', family: 'Constant tension',
    basis: 'published', src: ['evertune'], stringSpacing: 10.4,
    note: 'EverTune’s own drawing (ET001 F, 2017): a pocket 2.600 in wide right through the body, four 0.200 in holes, and stepped cavities from the back, all measured from the scale line. It is drawn for a body 1.750 in thick, and the depths from the back are worked out so that the wood left under the top is as they draw it. Not drawn: the small ramp that thins the wood just ahead of the pocket, and the holes for the back plate. EverTune also makes a T model, whose top opening runs on around the pickup, and a G model, whose inner pocket cannot be cut straight in from either face: neither is here.',
    placementNote: 'EverTune’s drawing puts the front pair of holes on the scale line. Its compensation is in the bridge.',
    params: { move: 0 }, paramLabels: { move: 'Moved toward the neck by' }, paramBasis: { move: 'published' },
    geometry(b, ctx) {
      const y = b.params.move, T = ctx.thickness, w = 1.3 * IN, up = (left) => Math.max(0.1, T - left * IN);
      const pocket = largestOuter(union([box(-w, y - 2.15 * IN, w, y + 0.25 * IN), box(-w - 0.025 * IN, y - 0.821 * IN, 0, y - 0.321 * IN, 0.6)]));
      return {
        outlines: [box(-1.5985 * IN, y - 2.291 * IN, 1.5985 * IN, y + 0.406 * IN, 3)],
        holes: [[-1, 0], [1, 0], [-1, 1], [1, 1]].map(([s, k]) => ({ x: s * 1.441 * IN, y: y - k * 2.047 * IN, d: 0.2 * IN, kind: 'through', label: 'EverTune mounting hole', side: 'through' })),
        routes: [
          rout('pocket', 'EverTune pocket', 'top', pocket, T),
          rout('back', 'EverTune back cavity', 'back', box(-w, y - 2.15 * IN, w, y + 4 * IN), up(0.85)),
          rout('step', 'EverTune back cavity, deeper step', 'back', box(-w, y - 2.15 * IN, w, y + 2.375 * IN), up(0.25), 'bridgePart'),
          rout('frame', 'EverTune frame recess', 'back', box(-1.605 * IN, y - 2.3 * IN, 1.605 * IN, y + 0.4 * IN), up(1), 'cover'),
          rout('foot', 'EverTune footplate recess', 'back', box(-1.625 * IN, y + 2.7 * IN, 1.625 * IN, y + 3.7 * IN), up(1.7), 'cover'),
        ],
      };
    },
    holeNote: 'Four 0.200 in holes right through (EverTune).',
  },
  wrap: {
    label: 'Wraparound on two studs (Gotoh)', family: 'Stud-mounted', tall: 11,
    basis: 'published', src: ['warmothBridgeRouts'], stringSpacing: 10.4,
    note: 'Warmoth’s diagram: studs 3.23 in (82 mm) apart in 0.421 in (11 mm) holes. No string spacing was found: the 10.4 mm here is that of Gotoh’s tune-o-matic. The bar’s edge on the drawing is a starting shape.',
    placementNote: 'No published distance from the scale line to the studs was found. They start level with it, moved back by your average compensation. The bridge’s own set screws push it back from there: measure yours.',
    params: { studsBehind: 0 }, paramLabels: { studsBehind: 'Studs farther back by' }, paramBasis: { studsBehind: 'assumed' },
    geometry(b, ctx) {
      const y = -(ctx.compTreble + ctx.compBass) / 2 - b.params.studsBehind;
      return { outlines: [box(-50, y - 9, 50, y + 9, 8)], holes: [-1, 1].map((s) => ({ x: s * 41, y, d: 0.421 * IN, kind: 'stud', label: `Bridge post (${s < 0 ? 'bass' : 'treble'})`, side: 'top' })), routes: [] };
    },
    holeNote: 'Post inserts in 0.421 in holes (Warmoth).',
  },
  jazzmaster: {
    label: 'Offset bridge and floating tremolo (Jazzmaster style)', family: 'Tremolos', tall: 10,
    basis: 'scaled', src: ['warmothBridgeRouts', 'stewmacOffset'], stringSpacing: (2.1875 * IN) / 5,
    note: 'StewMac: bridge posts 2-7/8 in (73 mm) apart in 11/32 in holes 13/16 in deep, strings 2-3/16 in across. Warmoth: the tremolo’s cavity is 2.75 x 2.53 in, 3.05 in with the tongue at its front. The tongue’s shape and the six screws are scaled from Warmoth’s diagram.',
    placementNote: 'The posts start on the scale line, moved back by your average compensation. No published distance from the bridge to the tremolo, and no depth for its cavity, was found: both are starting values. Lay the tremolo on the body with the strings on, mark its place, and measure how far it reaches below its plate.',
    params: { tremBehind: 92, tremDepth: 28.6 }, paramLabels: { tremBehind: 'Front of the tremolo’s cavity behind the bridge', tremDepth: 'Depth of the tremolo’s cavity' }, paramBasis: { tremBehind: 'assumed', tremDepth: 'assumed' },
    geometry(b, ctx) {
      const y = -(ctx.compTreble + ctx.compBass) / 2, k = (2.75 * IN) / 207, top = y - b.params.tremBehind, h = 2.53 * IN, w = 1.375 * IN, tongue = 0.52 * IN;
      const poly = largestOuter(union([box(-w, top - tongue - h, w, top - tongue, 7), box(-21 * k, top - tongue - 10, 21 * k, top, 7)]));
      const at = (px, py) => ({ x: px * k, y: top - (py - 451) * k });
      return {
        outlines: [box(-41, y - 7, 41, y + 7, 3), box(-47, top - tongue - h - 6, 47, top + 5, 8)],
        holes: [
          ...[-1, 1].map((s) => ({ x: s * 1.4375 * IN, y, d: (11 / 32) * IN, kind: 'stud', label: `Bridge post (${s < 0 ? 'bass' : 'treble'})`, side: 'top' })),
          ...[[-52, 464], [52, 464], [-125, 603], [124, 603], [-117, 678], [117, 678]].map(([px, py]) => ({ ...at(px, py), d: 2.5, kind: 'mount', label: 'Tremolo screw', side: 'top' })),
        ],
        routes: [rout('trem', 'Tremolo cavity', 'top', poly, Math.min(ctx.thickness, b.params.tremDepth))],
      };
    },
    holeNote: 'Post holes 11/32 in, 13/16 in deep (StewMac). The tremolo’s screw holes are marked at 2.5 mm, a starting value.',
  },

  /* ---- bass bridges. `bass` keeps them for basses, and `counts` says how many strings each is made for (none: any number) ---- */
  bassA4: aStyle(4, 0.75, 3.386, [0.375, 1.125], [1.301, 1.675], [0.47, 0.82], 'hipshotA4', '5A400-750'),
  bassFive4: aStyle(4, 0.75, 3.383, [0, 0.6875, 1.375], [1.305], [0.37, 0.77], 'hipshotA4', '5A4FM1', {
    label: 'Bass, fits the usual five-screw row (Hipshot A)', extra: ' It is made for the standard five-screw mount: Warmoth’s diagram of that row has the screws 0.69 in (17.5 mm) apart, 2.76 in (70 mm) in all.',
  }),
  bassDual4: {
    label: 'Bass, vintage bent plate, five screws', family: 'Bass bridges', bass: true, counts: [4], basis: 'published', src: ['stewBassDual', 'warmothBassBridges'], stringSpacing: 19, tall: 6,
    note: 'StewMac’s dual-load bridge: plate 81.2 x 52.3 mm, strings 19 mm apart, screws 70 mm across. Warmoth’s diagram has five of them 17.5 mm apart.',
    placementNote: 'How far the screws sit behind the scale line is assumed (18.9 mm, as on the Hipshot bridge for the same screws).', params: { screwsBehind: 18.9 }, paramLabels: { screwsBehind: 'Screws behind the scale line' }, paramBasis: { screwsBehind: 'assumed' },
    geometry: (b) => { const y = -b.params.screwsBehind; return { outlines: [box(-40.6, y - 8, 40.6, y + 44.3, 2)], holes: row(5, 17.5).map((x) => ({ x, y, d: 3.18, kind: 'mount', label: 'Bridge screw', side: 'top' })), routes: [] }; },
    holeNote: 'Screw marks are shown at 1/8 in: drill pilots to suit your screws. Where the screws sit in the plate is a starting shape.',
  },
  bassHeavy4: {
    label: 'Bass, heavy plate, four screws', family: 'Bass bridges', bass: true, counts: [4], basis: 'published', src: ['stewBass4'], stringSpacing: 20, tall: 6,
    note: 'StewMac’s 4-screw bridge: plate 86 x 48 mm, screws 75 x 35 mm, strings 20 mm apart.',
    placementNote: 'Where the scale line falls on the plate is assumed: 14 mm behind its front edge.', params: { frontAhead: 14 }, paramLabels: { frontAhead: 'Plate front edge ahead of the scale line' }, paramBasis: { frontAhead: 'assumed' },
    geometry: (b) => { const F = b.params.frontAhead, m = F - 24; return { outlines: [box(-43, F - 48, 43, F, 3)], holes: [-1, 1].flatMap((i) => [-1, 1].map((j) => ({ x: i * 37.5, y: m + j * 17.5, d: 3.18, kind: 'mount', label: 'Bridge screw', side: 'top' }))), routes: [] }; },
    holeNote: 'The screws are drawn centered in the plate, which the listing does not say. Drill pilots to suit your screws.',
  },
  bassA5: aStyle(5, 0.687, 3.885, [0, 1.374], [1.298, 1.674], [0.47, 0.82], 'hipshotA5', '5A500-687'),
  bassA5Wide: aStyle(5, 0.75, 4.135, [0, 1.5], [1.311, 1.67], [0.46, 0.81], 'hipshotA5', '5A500-750'),
  bassB5: aStyle(5, 0.708, 4, [0.354, 1.062], [1.318], [0.18, 0.96], 'hipshotB5', '5B500-708', { label: 'Bass, five strings (Hipshot B, .708 in)' }),
  bassA6: aStyle(6, 0.656, 4.5, [0.328, 1.64], [1.286, 1.649], [0.39, 0.79], 'hipshotA6', '5A600-656'),
  bassSolo: {
    label: 'Bass, one bridge for each string (Hipshot Solo)', family: 'Bass bridges', bass: true, basis: 'published', src: ['hipshotSolo'], tall: 6, stringSpacing: 0.656 * IN, ownSpacing: true,
    note: 'Hipshot drawing 5S100: each 0.639 x 2.257 in, with two screws in a line 1.188 and 1.625 in from the front. Which figure belongs to which feature is read from the drawing’s text.',
    placementNote: 'The scale line sits a quarter of the way into the saddles’ travel, 0.33 to 0.68 in behind the front.', params: { frontAhead: 0.4175 * IN }, paramLabels: { frontAhead: 'Front edge ahead of the scale line' }, paramBasis: { frontAhead: 'assumed' },
    geometry: (b, ctx) => { const F = b.params.frontAhead, xs = row(ctx.count, ctx.spacing), w = 0.639 * IN / 2; return { outlines: xs.map((x) => box(x - w, F - 2.257 * IN, x + w, F, 1.5)), holes: xs.flatMap((x) => [1.188, 1.625].map((q) => ({ x, y: F - q * IN, d: 0.156 * IN, kind: 'mount', label: 'Bridge screw', side: 'top' }))), routes: [] }; },
    holeNote: 'Holes are drawn at the bridge’s own 0.156 in: drill pilots to suit your screws.',
  },
  bassOwn: {
    label: 'Bass, your own bridge by its size', family: 'Bass bridges', bass: true, basis: 'assumed', src: [], tall: 6, stringSpacing: 0.656 * IN, ownSpacing: true,
    note: 'A plate of the size you type in, with no holes. It starts at 12 mm past the outer strings.', placementNote: 'Where the scale line falls on the plate is assumed.',
    params: { frontAhead: 14, plateMargin: 12, plateLong: 51 }, paramLabels: { frontAhead: 'Plate front edge ahead of the scale line', plateMargin: 'Plate past the outer strings', plateLong: 'Plate length along the strings' }, paramBasis: { frontAhead: 'assumed', plateMargin: 'assumed', plateLong: 'assumed' },
    geometry: (b, ctx) => { const { frontAhead: F, plateMargin: m, plateLong: l } = b.params, w = ((ctx.count - 1) * ctx.spacing) / 2 + Math.max(2, m); return { outlines: [box(-w, F - Math.max(10, l), w, F, 3)], holes: [], routes: [] }; },
    holeNote: 'Mark its screw holes from the bridge itself.',
  },
  none: {
    label: 'No bridge yet',
    basis: 'assumed', src: [],
    stringSpacing: 10.5,
    note: 'Strings are drawn at 10.5 mm spacing until you pick a bridge.',
    placementNote: '',
    params: {},
    geometry: () => ({ outlines: [], holes: [], routes: [] }),
    holeNote: '',
  },
};

// Holes whose depth depends on the hardware in hand. The design holds one depth per group, entered by
// the builder; until then the hole is a position and a diameter only.
export const HOLE_DEPTH_GROUPS = {
  mount: 'Bridge screw holes',
  ferrule: 'String ferrule holes',
  post: 'Post and stud holes',
  tail: 'Tailpiece stud holes',
};
export function holeDepthGroup(h) {
  if (h.kind === 'mount') return 'mount';
  if (h.kind === 'ferrule') return 'ferrule';
  if (h.kind === 'stud') return /tailpiece/i.test(h.label || '') ? 'tail' : 'post';
  return null;
}

// The menu, in groups.
export const BRIDGE_FAMILIES = ['Fixed bridges', 'Headless bridges', 'Tremolos', 'Locking tremolos', 'Stud-mounted', 'Bigsby vibratos', 'Constant tension', 'Bass bridges'].map((name) => [name, Object.keys(BRIDGES).filter((k) => k !== 'none' && (BRIDGES[k].family || 'Fixed bridges') === name)]);

// The bridges a guitar or a bass with this many strings can take, with a headstock or without one (`headless` null: either). A guitar's are for
// six strings unless they say otherwise.
export const bridgeFits = (key, kind, count, headless = null) => {
  const b = BRIDGES[key]; if (!b) return false; if (key === 'none') return true;
  if (headless !== null && !!b.headless !== headless) return false;
  if (b.any) return true;
  const counts = b.counts === undefined && !b.bass ? [6] : b.counts;
  return !!b.bass === (kind === 'bass') && (!counts || counts.includes(count));
};
export const bridgeFamilies = (kind, count, headless = false) => BRIDGE_FAMILIES.map(([name, keys]) => [name, keys.filter((k) => bridgeFits(k, kind, count, headless))]).filter(([, keys]) => keys.length);
export const bassBridgeFor = (count) => ({ 4: 'bassA4', 5: 'bassA5', 6: 'bassA6' }[count] || 'bassSolo');
export const bridgeFor = (kind, count, headless = false) => (headless ? (kind !== 'bass' && { 6: 'headless6', 7: 'headless7', 8: 'headless8' }[count]) || 'headlessOwn' : kind === 'bass' ? bassBridgeFor(count) : count === 6 ? 'hipshot' : 'guitarOwn');

export const holePoly = (h, tol = 0.01) => circlePoly(h.x, h.y, h.d / 2, tol);
