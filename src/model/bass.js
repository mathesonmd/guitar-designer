// A bass, made from the same pieces as a guitar: `design.kind` is 'bass', the rest is the design document as it always was.
//
// The body starts as one of the guitar shapes stretched to a bass: its end stays about as far behind the bridge as on a
// 34 in bass, and its waist, cutaways and horns move with the neck pocket, so every scale length gets a body that fits it.
import { defaultDesign, STARTERS, neckHalfAt, seatOnPocket, applyNeckPreset, makeNeckBack, makeBridge, makePickup, makeControl, makeCavity, makeHeadstock } from './design.js';
import { bassNeckKey, bassNutSpread, bassSpacing, bassPickups, BASS_FRETS, BASS_COMPENSATION, BASS_PICKUP_HOME, BASS_TUNERS, BASS_TUNER_LAYOUTS, STRINGS_MIN, STRINGS_MAX } from '../data/bass.js';
import { neckStandard } from '../data/necks.js';
import { bridgeFits, bassBridgeFor, BRIDGES } from '../data/bridges.js';
import { pickShape } from './tuners.js';

const IN = 25.4, copy = (v) => JSON.parse(JSON.stringify(v));
export const isBass = (d) => !!d && d.kind === 'bass';
export const cleanStrings = (v) => Math.max(STRINGS_MIN, Math.min(STRINGS_MAX, Math.round(+v) || 4));

// How far the body's end sits behind the scale line, and how much farther the bass-side horn reaches (both assumed, by eye:
// with this much behind the bridge a 34 in bass comes out about 20 in long, the usual size).
export const BASS_BODY = { behind: 85, horn: 12 };

// One of the starting shapes, drawn for a guitar with neck `from`, as a body for a bass with neck `to`.
export function bassOutline(key, to) {
  const o = copy(STARTERS[key].outline), from = applyNeckPreset({}, 'fender22');
  const mouth = (nk) => nk.scale - nk.nutToHeel + nk.pocketLength, low = Math.min(...o.nodes.map((n) => n.y));
  const k = (mouth(to) + BASS_BODY.behind) / (mouth(from) - low), Y = (y) => (y > mouth(from) ? mouth(to) + y - mouth(from) : (y - low) * k - BASS_BODY.behind);
  const more = neckHalfAt(to, mouth(to)) - neckHalfAt(from, mouth(from)), heel = from.scale - from.nutToHeel, top = Math.max(...o.nodes.map((n) => n.y));
  const wide = (x, y) => { const near = Math.max(0, Math.min(1, (130 - Math.abs(x)) / 85)), up = Math.max(0, Math.min(1, (y - heel + 30) / 30)); return x + Math.sign(x) * more * (up * near + (1 - up * near) * Math.max(0, more > 8 ? 0.6 : 0) * Math.min(1, Math.abs(x) / 100)); };
  const nodes = o.nodes.map((n) => {
    const seat = n.k === 'c' && n.y > heel - 5 && Math.abs(Math.abs(n.x) - neckHalfAt(from, n.y)) < 3, y = Y(n.y);
    const horn = key !== 'tstyle' && key !== 'blank' && n.x < -60 && n.y > mouth(from) ? BASS_BODY.horn * Math.min(1, (n.y - mouth(from)) / Math.max(1, top - mouth(from))) : 0;
    return { ...n, x: seat ? Math.sign(n.x) * neckHalfAt(to, y) : wide(n.x, n.y), y: y + horn, iy: n.iy * (n.y > mouth(from) ? 1 : k), oy: n.oy * (n.y > mouth(from) ? 1 : k) };
  });
  return seatOnPocket({ ...o, nodes }, to);
}
// The starting shapes on offer for this design, ready to use: { key: { label, note, outline } }.
export function shapesFor(d) {
  if (!isBass(d)) return STARTERS;
  return Object.fromEntries(Object.keys(STARTERS).map((k) => [k, { label: STARTERS[k].label, note: `${STARTERS[k].label === 'Symmetric blank' ? 'A plain mirrored shape' : 'The guitar shape'}, stretched to this bass’s neck.`, outline: bassOutline(k, d.neck) }]));
}

const profileFor = (n, scale) => (n === 5 ? 'bassFive' : n > 5 ? 'bassWide' : scale < 33 * IN ? 'bassShort' : 'bassStandard');
export const BASS_HEADS = { 6: 'scroll', '3+3': 'rounded' };

// A new design. For a bass: strings, scale (mm), frets and a starting shape. For a guitar only the shape is asked.
export function newDesign({ kind = 'guitar', strings = 4, scale = 34 * IN, frets, shape = 'doublecut', units } = {}) {
  const d = defaultDesign();
  if (units) d.units = units;
  if (kind !== 'bass') return { ...d, outline: seatOnPocket(copy(STARTERS[shape].outline), d.neck) };
  const n = cleanStrings(strings), key = bassNeckKey(n, scale, frets || BASS_FRETS(n)), std = neckStandard(key);
  if (!std) return d;
  const neck = { ...applyNeckPreset(d.neck, key), back: makeNeckBack(profileFor(n, scale)) };
  // (what sits on the guitar's body moves with the stretch: controls, arm bevel, belly cut)
  const k = (neck.scale - neck.nutToHeel + neck.pocketLength + BASS_BODY.behind) / 404, Y = (y) => Math.round(((y + 148) * k - BASS_BODY.behind) * 10) / 10;
  const design = {
    ...d, kind: 'bass', name: 'Untitled bass', neck, outline: bassOutline(shape, neck),
    strings: { count: n, nutSpread: bassNutSpread(n), spacing: null }, compensation: { ...BASS_COMPENSATION }, bridge: makeBridge(bassBridgeFor(n)),
    pickups: bassPickups(n).map(([type, where]) => ({ ...makePickup(type), x: 0, y: Math.round(BASS_PICKUP_HOME[where] * scale * 10) / 10, ...(type === 'custom' ? { len: Math.ceil((n - 1) * bassSpacing(n)) + 24, wid: 38, rad: 5 } : {}) })),
    controls: [makeControl('pot', 99, Y(-4)), makeControl('pot', 92, Y(-36)), makeControl('pot', 81, Y(-68))],
    cavities: [{ ...makeCavity(90, Y(-36), d.body.thickness), w: 56, h: 114, angle: -0.27 }],
  };
  design.contours = { arm: { ...d.contours.arm, y1: Y(d.contours.arm.y1), y2: Y(d.contours.arm.y2) }, belly: { ...d.contours.belly, y: Y(d.contours.belly.y) } };
  const head = { ...makeHeadstock(), kind: 'flat', tuners: { ...makeHeadstock().tuners, ...BASS_TUNERS, layout: '6', ...BASS_TUNER_LAYOUTS[6] } };
  design.neck = { ...neck, head: pickShape(head, BASS_HEADS[6], stringLines(design), neck.nutWidth, true) };
  return design;
}

// The strings as lines from the nut to the saddles, as derive.js lays them out.
export function stringLines(d) {
  const b = BRIDGES[d.bridge.type] || BRIDGES.none, n = d.strings.count, wide = spacingOf(d, b) * (n - 1), c = d.compensation;
  return Array.from({ length: n }, (_, i) => { const u = n > 1 ? i / (n - 1) : 0.5; return { nut: { x: (u - 0.5) * d.strings.nutSpread, y: d.neck.scale }, saddle: { x: (u - 0.5) * wide, y: -(c.bass + (c.treble - c.bass) * u) } }; });
}
// Between neighboring strings at the bridge: the bridge's own, unless it is one that sits wherever its strings are put.
export const spacingOf = (d, b = BRIDGES[d.bridge.type] || BRIDGES.none) => (b.ownSpacing || (isBass(d) && b === BRIDGES.none) ? (d.strings.spacing > 0 ? d.strings.spacing : bassSpacing(d.strings.count)) : b.stringSpacing);

// A body whose corners sit on the edges of neck `from`, with those corners on the edges of neck `to` instead. The points of the
// cutaways beside the neck move over with them, less the farther out they are and not at all past `REACH` from the centerline,
// so a much wider neck does not pinch a cutaway shut. Going back to the first neck brings the first shape back.
const REACH = 130;
export function carryCorners(outline, from, to) {
  if (!outline || outline.symmetric || !Array.isArray(outline.nodes)) return outline;
  const heel = from.scale - from.nutToHeel, at = heel + from.pocketLength, a = neckHalfAt(from, at), b = neckHalfAt(to, at);
  const beside = (n, d) => n.y >= heel + 5 && n.y <= at + 25 && Math.abs(Math.abs(n.x) - neckHalfAt(from, n.y)) < d;
  if (!outline.nodes.some((n) => beside(n, 8))) return outline; // (a body that was not drawn to its neck stays as it is)
  const nodes = outline.nodes.map((n) => {
    const far = Math.abs(n.x), s = Math.sign(n.x);
    if (n.y < heel || far >= REACH) return n;
    const k = far <= a ? b / a : (REACH - b) / (REACH - a), x = beside(n, 0.05) ? neckHalfAt(to, n.y) : far <= a ? far * k : REACH - (REACH - far) * k;
    return { ...n, x: s * x, ix: n.ix * k, ox: n.ox * k };
  });
  return { ...outline, nodes };
}

// Another number of strings on a bass: the neck, the nut, the headstock's holes and the bridge follow, and so do the body's
// corners at the neck pocket and the cutaways beside them. Pickups are the builder's to change.
export function setStrings(d, count) {
  const n = cleanStrings(count);
  if (!isBass(d) || n === d.strings.count) return d;
  const bridge = bridgeFits(d.bridge.type, 'bass', n) ? d.bridge : makeBridge(bassBridgeFor(n)), own = d.neck.preset === 'custom';
  const neck = applyNeckPreset(d.neck, bassNeckKey(n, d.neck.scale, d.neck.frets)), next = { ...d, neck: own ? { ...neck, preset: 'custom' } : neck, bridge, strings: { ...d.strings, count: n, nutSpread: bassNutSpread(n) } };
  const h = next.neck.head;
  if (h && h.on && h.tuners && h.tuners.layout !== 'none' && h.shape) next.neck = { ...next.neck, head: pickShape(h, h.shape, stringLines(next), next.neck.nutWidth, true) };
  return { ...next, outline: seatOnPocket(carryCorners(d.outline, d.neck, next.neck), next.neck) };
}
