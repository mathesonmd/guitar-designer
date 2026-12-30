// The design document: everything a guitar design is made of, in millimeters.
// Frame: x = 0 on the centerline (+x = treble side, as seen from the front with the neck up),
// y = 0 on the scale line (exactly one scale length from the nut), +y toward the neck.
import { LEDGE_START, COVER_THICK_START, LID_START, cleanLid } from '../data/covers.js';
import { cleanAddOns } from './addons.js';
import { cleanSheetText } from './sheettext.js';
import { cleanCurves } from './curves.js';
import { cleanRest } from './push.js';
import { makePart, makePlate, makeChannel } from './controls.js';
import { PART_TYPES, TYPE_FOR_KIND, UNDER_START } from '../data/controls.js';
import { neckStandard, guitarNeckKey, GUITAR_STRINGS_MIN, GUITAR_STRINGS_MAX } from '../data/necks.js';
import { cleanHeadless } from './headless.js';
import { cleanSections } from './bevelsections.js';
import { cleanCarve } from './carve.js';
import { cleanHollow, cleanChambers, cleanFholes } from './hollow.js';
import { cleanHeel, heelFromBefore } from './heel.js';
import { WASHERS, WASHERS_START, NECK_PLATE_START } from '../data/washers.js';
import { LOOKS_START, cleanLooks } from '../data/colors.js';
import { cleanNeckPlate } from './neckplate.js';
import { BINDING_START, BELLY_BLEND_START, EDGE_BEVEL_START, PURFLING_START } from '../data/parts.js';
import { NECK_PROFILES, NECK_SHAPE_START, HEADSTOCK_START, HEADSTOCK_OUTLINE_START, RIDGE_START } from '../data/neckprofiles.js';
import { bellyParams } from './solid.js';
import { TRUSS_START, cleanTruss, NUT_START, cleanNut } from './truss.js';
import { BRIDGES } from '../data/bridges.js';
import { PICKUPS, PICKUP_HOME } from '../data/pickups.js';
import { SHOP } from '../data/shop.js';
import { STRINGS_MIN, STRINGS_MAX, bassNeckKey } from '../data/bass.js';
import { DEFAULT_THICKNESS, WOOD_LEFT_UNDER_CONTROLS } from '../data/parts.js';
import { SETUP_START, SADDLE_HEIGHTS } from '../data/setup.js';
import { cleanFretboard, fretboardInUse } from './fretboard.js';
import { cleanBoard } from '../fretboard/board.js';

export const SCHEMA = 'blackchapel.guitar/v1';
const IN = 25.4;
let uid = 1;
export const newId = (p) => `${p}${Date.now().toString(36)}${(uid++).toString(36)}`;

const N = (a) => a.map(([x, y, ix, iy, ox, oy, k]) => ({ x, y, ix, iy, ox, oy, k }));

// Starting shapes. The first two are fitted to the Black Chapel class templates (within 0.35 mm);
// the others are original outlines meant to be reshaped.
export const STARTERS = {
  doublecut: {
    label: 'Double-cut',
    note: 'An original offset double-cutaway to reshape.', // the owner's own redrawing of it, 22 November 2026
    outline: {
      symmetric: false,
      nodes: N([
        [-28, 256, 0, 0, -4, -9, 'c'],
        [-43.57, 239.57, 10.85, 0.59, -34.34, -1.87, 's'],
        [-84, 316, 9, -18, -5, 10, 's'],
        [-106, 318, 7.1, 8.56, -12.59, -15.18, 's'],
        [-150.6, 212.22, 0, 52, 0, -40, 's'],
        [-121, 98, 0, 40, 0, -40, 's'],
        [-163, -36, 0, 48, 0, -52, 's'],
        [5, -148, -85, 0, 85, 0, 's'],
        [163, -42, 0, -52, 0, 46, 's'],
        [124, 84, 0, -40, 0, 34, 's'],
        [140, 172, 0, -30, 0, 30, 's'],
        [101, 281, 8, -16, -2.87, 5.74, 's'],
        [88.11, 288.95, 4.84, 0.57, -3.59, -0.42, 's'],
        [79, 282, 2.13, 4.26, -8, -16, 's'],
        [49.31, 221.54, 31.23, 2.2, -11.56, -0.81, 's'],
        [26.93, 255.97, 4.11, -17.26, 0, 0, 'c'],
      ]),
    },
  },
  tstyle: { label: 'T-style', note: 'Fitted to the Black Chapel T-style class template.', outline: { symmetric: false, nodes: N(SHOP.starters.t) } },
  jstyle: { label: 'Offset (J-style)', note: 'Fitted to the Black Chapel J-style class template.', outline: { symmetric: false, nodes: N(SHOP.starters.j) } },
  blank: {
    label: 'Symmetric blank',
    note: 'A plain mirrored shape. Edit one side and the other follows.',
    outline: {
      symmetric: true,
      nodes: N([
        [0, 258, 0, 0, -46, 0, 's'],
        [-142, 188, 0, 44, 0, -40, 's'],
        [-118, 84, 0, 34, 0, -38, 's'],
        [-164, -36, 0, 46, 0, -54, 's'],
        [0, -148, -88, 0, 0, 0, 's'],
      ]),
    },
  },
};

export function makePickup(type, where) {
  const def = PICKUPS[type];
  const home = PICKUP_HOME[where || def.defaultPos] || PICKUP_HOME.middle;
  return {
    id: newId('pu'), type, x: home.x || 0, y: home.y, angle: 0, flip: false, rout: null, hang: true,
    depth: def.depth, legExtra: 0, len: 90, wid: 40, rad: 4,
  };
}

export function makeControl(kind, x, y) {
  return makePart(newId('ct'), TYPE_FOR_KIND[kind], x, y);
}

export function makeCavity(x, y, thickness) {
  return {
    id: newId('cv'), name: 'Control cavity', side: 'back', shape: 'rect', x, y, w: 62, h: 118, r: 14, angle: 0,
    depth: Math.max(5, thickness - WOOD_LEFT_UNDER_CONTROLS), cover: false, ledge: LEDGE_START, coverDepth: COVER_THICK_START, lid: { ...LID_START }, // (a flush cover: cover.js)
    within: null, ...UNDER_START, // (the plate that has to cover it, if any: underplate.js)
  };
}

// `base` remembers which standard the numbers started from, so a field that still holds the
// standard's value keeps its source note and its "measure before you cut" check after other fields change.
export function applyNeckPreset(neck, key) {
  const p = neckStandard(key);
  return key === 'custom' ? { ...neck, preset: key } : { ...neck, ...p.values, preset: key, base: key };
}

// Where a neck number came from: the standard's source entry while the field still holds the
// standard's value, otherwise null (the number is the user's own).
export function neckBasis(design, key) {
  const nk = design.neck;
  const std = neckStandard(nk.preset !== 'custom' ? nk.preset : nk.base);
  if (!std || !std.basis || !std.basis[key]) return null;
  const v = std.values[key];
  return typeof v === 'number' && Math.abs(v - nk[key]) < 1e-6 ? std.basis[key] : null;
}

// The number a "measure before you cut" tick box stands for: a neck number by its own name, the tuner
// hole's size, or the bridge's height range (its three heights folded into one number).
export function checkedValue(design, key) {
  if (key === 'tunerHole') { const t = design.neck.head && design.neck.head.tuners; return t ? t.hole : undefined; }
  if (key === 'saddleRange') { const r = saddleRange(design); return r ? r.min + r.max * 1e3 + r.target * 1e6 : undefined; }
  return design.neck[key];
}

// A number counts as confirmed only while it still has the value that was confirmed.
export function isVerified(design, key) {
  const v = (design.verified || {})[key], now = checkedValue(design, key);
  return typeof v === 'number' && typeof now === 'number' && Math.abs(v - now) < 1e-6;
}

// String height settings, kept within sensible limits.
export function cleanSetup(raw) {
  const r = raw || {}, lim = (v, d, lo, hi) => (typeof v === 'number' && Number.isFinite(v) ? Math.max(lo, Math.min(hi, v)) : d);
  return { fretHeight: lim(r.fretHeight, SETUP_START.fretHeight, 0, 4), action12: lim(r.action12, SETUP_START.action12, 0.2, 8), nutSlot: lim(r.nutSlot, SETUP_START.nutSlot, 0, 3) };
}

// How high this bridge's saddles can sit above the body's top: the builder's own numbers where entered,
// otherwise the starting values for the bridge. null when no bridge is chosen.
export function saddleRange(design) {
  const std = SADDLE_HEIGHTS[design.bridge.type];
  if (!std) return null;
  const h = design.bridge.heights || {}, pick = (k) => (typeof h[k] === 'number' && h[k] > 0 ? h[k] : std[k]);
  const min = pick('min'), max = Math.max(pick('max'), min + 0.1), target = Math.max(min, Math.min(max, pick('target')));
  return { min, max, target, row: std.row, own: ['min', 'max', 'target'].some((k) => Math.abs(pick(k) - std[k]) > 1e-6) };
}

// Neck numbers that come from shop templates or assumptions and have not been confirmed on the real neck.
export function unverifiedNeckKeys(design) {
  // (with a fretboard file in use, the fretboard's end is the file's own, not a number to confirm)
  return ['nutToHeel', 'nutWidth', 'heelCornerR', 'screwFromHeelEnd', 'boardPastHeel'].filter((key) => {
    if (key === 'boardPastHeel' && fretboardInUse(design)) return false;
    const b = neckBasis(design, key);
    return b && (b[0] === 'shop' || b[0] === 'assumed') && !isVerified(design, key);
  });
}

// `depths` holds the builder's own drilling depths, by hole group (see HOLE_DEPTH_GROUPS). Empty = not set.
// The shape of the neck's back: a thickness profile (published) and three shape settings (starting values).
export function makeNeckBack(profile) {
  const p = NECK_PROFILES[profile] || NECK_PROFILES.standardThin;
  return { profile: NECK_PROFILES[profile] ? profile : 'standardThin', t1: p.t1, t12: p.t12, ...NECK_SHAPE_START };
}

// The headstock: angled, with a volute, and an outline to redraw. `open` marks an outline whose two ends
// are fixed (here, to the corners of the nut) with the points between them free.
export const makeRidge = () => JSON.parse(JSON.stringify(RIDGE_START));
export function makeHeadstock() {
  return { on: true, ...HEADSTOCK_START, ridge: makeRidge(), outline: { open: true, nodes: HEADSTOCK_OUTLINE_START.map((n) => ({ ...n })) } };
}

// A drawn side view to start from: the back's line as the volute's numbers give it now, as a handful of
// points to drag. `shape` is the built headstock (g.neck.head).
export function makeSideLine(shape) {
  const r = (v) => Math.round(v * 100) / 100, pt = (s, out, k = 's') => ({ s: r(s), out: r(out), k });
  if (shape.tongue) {
    const tip = shape.tongue.tip, end = shape.lineEnd;
    return [pt(tip, shape.rise), pt(0, shape.rise), pt(end / 2, shape.tongue.proud(end / 2)), pt(end, 0)];
  }
  const h = Math.max(shape.rise, 0), run = shape.run, fall = Math.min(shape.fall, shape.lineEnd);
  return [pt(-run, 0), pt(-run / 2, shape.bump(0.5, 0)), pt(0, h || 0, shape.peaked ? 'c' : 's'), pt(fall / 2, shape.bump(0.5, 0)), pt(fall, 0)];
}

// A drawn tongue outline to start from: the outline the numbers give now, as three points to drag.
export function makeTongueLine(shape) {
  const r = (v) => Math.round(v * 100) / 100, t = shape.tongue;
  return [{ s: r(t.tip), w: 0, k: t.pointed ? 'c' : 's' }, { s: r(t.tip / 2), w: r(t.halfOf(t.tip / 2, 1)), k: 's' }, { s: 0, w: r(t.halfOf(0, 1)), k: 's' }];
}

export function makeBridge(type) {
  return { type, params: { ...(BRIDGES[type].params || {}) }, depths: {}, heights: {} };
}

// The edge roundovers as they will really be cut: switched off, or too big for the body, comes out as 0.
// A binding channel takes the top edge, so the top roundover is left out while one is on.
export function edgeRounds(design) {
  const b = design.body, T = b.thickness, lim = (r) => Math.max(0, Math.min(r || 0, T / 2 - 0.5));
  return {
    top: b.roundTopOn === false || (b.binding && b.binding.on && !edgeBevel(design)) ? 0 : lim(b.roundTop),
    back: b.roundBackOn === false ? 0 : lim(b.roundBack),
  };
}

// The bevel around the top edge, or null when it is off. `width` and `drop` are its general width and its
// general depth at the body edge; an outline point can carry its own (`bw`, `bd`). `line` is its inner line once that
// has been drawn (bevelline.js), and the widths are then not used. `roll` is 0 for a flat
// bevel, up to 1 for one that leaves the top level and steepens toward the edge.
export function edgeBevel(design) {
  const c = design.body.edgeBevel, T = design.body.thickness;
  if (!c || !c.on) return null;
  return { width: Math.max(0, c.width || 0), drop: Math.max(0, Math.min(c.drop || 0, T - 3)), roll: Math.max(0, Math.min(1, c.roll || 0)), line: c.line && Array.isArray(c.line.nodes) && c.line.nodes.length > 2 ? c.line : null };
}

// The purfling channel that follows the edge bevel's inner line, or null when it is off (or there is no bevel).
export function purflingChannel(design) {
  const c = design.body.edgeBevel, T = design.body.thickness;
  if (!edgeBevel(design) || !c.purfling || !(c.purflingWidth > 0.05) || !(c.purflingDepth > 0.05)) return null;
  return { width: c.purflingWidth, depth: Math.min(c.purflingDepth, T - 3) };
}

// The binding channel, or null when it is off: a ledge `width` in from the body edge, `depth` down from the top.
export function bindingChannel(design) {
  const c = design.body.binding, T = design.body.thickness;
  if (!c || !c.on || !(c.width > 0.05) || !(c.depth > 0.05) || edgeBevel(design)) return null; // an edge bevel takes the top edge
  return { width: c.width, depth: Math.min(c.depth, T - 3) };
}

// Half the width of the neck (and so of the fretboard, and of the neck pocket) at a place along the body:
// a straight taper from the nut's width at the nut to the heel's width at the end of the heel.
export function neckHalfAt(neck, y) {
  const nutY = neck.scale, heelY = neck.scale - neck.nutToHeel;
  return (neck.nutWidth + (neck.heelWidth - neck.nutWidth) * ((nutY - y) / (nutY - heelY))) / 2;
}

// How near a corner of the body outline has to be to the pocket's edge to be taken as the corner at the pocket.
export const POCKET_SNAP = 3;
// Two corners at the pocket's mouth that are within this of level with each other are made level, so the
// body's edge across the mouth is square to the centerline. (A hand-placed pair is rarely exactly level:
// the owner's own shape had them 0.03 mm apart.)
export const POCKET_LEVEL = 0.5;
const besidePocket = (node, neck) => {
  const heelY = neck.scale - neck.nutToHeel;
  return node.k === 'c' && node.y >= heelY + 5 && node.y <= heelY + neck.pocketLength + 25 && Math.abs(node.x) >= 1
    && Math.abs(Math.abs(node.x) - neckHalfAt(neck, node.y)) <= POCKET_SNAP;
};
// Where a corner point of the outline sits once it is seated on the pocket's edge, or null if the point is
// not a corner beside the pocket. The pocket's edges are the fretboard's edges, so a body corner at the
// pocket's mouth belongs exactly on them: off by a little, it leaves a sliver of wood beside the neck or
// lets the pocket's wall run outside the body. `others` are the outline's other points: if the corner on
// the other side of the pocket is nearly level with this one, this one is brought level with it.
export function seatedCorner(node, neck, others = []) {
  if (!besidePocket(node, neck)) return null;
  const mate = others.find((q) => q !== node && besidePocket(q, neck) && Math.sign(q.x) !== Math.sign(node.x) && Math.abs(q.y - node.y) <= POCKET_LEVEL);
  const y = mate ? mate.y : node.y;
  return { ...node, x: Math.sign(node.x) * neckHalfAt(neck, y), y };
}
// The outline with its corners at the pocket seated on the pocket's edges, and level with each other when
// they nearly are (the treble corner takes the bass corner's height). A mirrored outline has none: it is left alone.
export function seatOnPocket(outline, neck) {
  if (!outline || outline.symmetric || !Array.isArray(outline.nodes)) return outline;
  let moved = false;
  const nodes = outline.nodes.slice();
  for (const side of [-1, 1]) for (let i = 0; i < nodes.length; i++) {
    if (Math.sign(nodes[i].x) !== side) continue;
    const q = seatedCorner(nodes[i], neck, side > 0 ? nodes : []);
    if (q && (Math.abs(q.x - nodes[i].x) > 1e-9 || Math.abs(q.y - nodes[i].y) > 1e-9)) { moved = true; nodes[i] = q; }
  }
  return moved ? { ...outline, nodes } : outline;
}

export function defaultDesign() {
  const thickness = DEFAULT_THICKNESS;
  return {
    schema: SCHEMA,
    kind: 'guitar', // or 'bass' (model/bass.js)
    name: 'Untitled guitar',
    units: 'in',
    outline: seatOnPocket(JSON.parse(JSON.stringify(STARTERS.doublecut.outline)), applyNeckPreset({}, 'fender22')),
    body: { thickness, roundTop: IN / 8, roundTopOn: true, roundBack: IN / 8, roundBackOn: true, binding: { on: false, ...BINDING_START }, edgeBevel: { on: false, ...EDGE_BEVEL_START, roll: 0, purfling: false, purflingWidth: PURFLING_START.width, purflingDepth: PURFLING_START.depth }, backBevel: { on: false, ...EDGE_BEVEL_START, roll: 0, line: null }, bevelSections: [], wood: 'alder', customDensity: 500, heel: null, hollow: cleanHollow(null, thickness), carve: cleanCarve(null, thickness) },
    neck: { ...applyNeckPreset({}, 'fender22'), back: makeNeckBack('standardThin'), head: makeHeadstock(), washers: JSON.parse(JSON.stringify(WASHERS_START)), plate: { ...NECK_PLATE_START }, truss: { ...TRUSS_START }, headless: cleanHeadless(), nut: { ...NUT_START } },
    strings: { count: 6, nutSpread: 1.375 * IN, spacing: null }, // spacing: at the bridge, for a bridge that takes any (null: the usual)
    compensation: { treble: 0.03 * IN, bass: 0.09 * IN },
    setup: { ...SETUP_START }, // string height: see data/setup.js
    board: null,               // the settings of the fretboard designed for this guitar: see fretboard/board.js
    fretboard: null,           // its drawing (or that of a build file that was loaded): see model/fretboard.js
    bridge: makeBridge('hipshot'),
    pickups: [makePickup('humbucker', 'bridge'), makePickup('strat', 'middle'), makePickup('strat', 'neck')],
    controls: [makeControl('switch', 108, 3), makeControl('pot', 97, -32), makeControl('pot', 86, -66)],
    cavities: [{ ...makeCavity(98, -28, thickness), angle: -0.3 }],
    plates: [], channels: [],
    chambers: [], fholes: [], // a semi-hollow body's chambers, once drawn by hand, and the holes through its top (model/hollow.js)
    contours: {
      // arm bevel: the line through (x1, y1) and (x2, y2) on the top, running right across the body. It
      // starts fully rolled (roll 1), the shape a flat sander leaves: straight along the line, curved across it.
      arm: { on: false, x1: -164, y1: 30, x2: -70, y2: -150, drop: 12, roll: 1, blend: 0, bounded: false, fade: 0 },
      // belly cut: a wide, short cone centered on (x, y) at the body edge. angle 0 puts its length parallel
      // to the centerline. blend is the short smooth transition at its rim (a starting size: assumed).
      belly: { on: false, x: -123, y: 100, angle: 0, len: 190, reach: 71, drop: 14, blend: BELLY_BLEND_START },
    },
    tooling: {
      outline: { mode: 'bearing', bit: IN / 2, bushing: (5 / 8) * IN },
      cavity: { mode: 'bearing', bit: IN / 4, bushing: (5 / 8) * IN },
      kerf: 0, regPin: IN / 4, minWall: 5,
      layout: 'set',  // 'set' = cavities and body outline on templates of their own; 'one' = both on one, the pocket a notch
      carveSteps: true,   // a template for each topographic line of a carved top
      marks: 'one',       // 'one' = lines for the front and the back on the outline template; 'two' = the back's on a template of their own
      text: { edits: {}, added: [] }, // the builder's own words on the templates (model/sheettext.js)
      dowelPlace: 'body', // 'body' = dowel holes in the body; 'tabs' = on tabs outside it, sawn off at the end
      regHoles: null, // dowel holes: null = the app chooses the spots, a list = placed by hand, [] = none
      extras: [],     // add-on templates for other pickups and bridges (model/addons.js)
    },
    ghosts: [],
    rest: {},   // an outline a drafting curve is pushing, as it was before (model/shaping.js)
    looks: { ...LOOKS_START }, // colors, for the 3D picture only
    curves: [], // drafting curves: guide lines to shape outlines against (model/curves.js)
    verified: {}, // neck numbers the user has confirmed on the real neck: { key: the value that was confirmed }
  };
}

// The neck screws' washers as saved, with anything missing filled in. `spots`: how far each screw is moved from the
// neck plate's pattern (x across, y toward the nut) and how much deeper than the wood asks for its washer goes in.
export function cleanWashers(raw) {
  const s = WASHERS_START, r = raw && typeof raw === 'object' ? raw : {}, n = (v, d) => (Number.isFinite(v) ? v : d);
  return { on: !!r.on, type: WASHERS[r.type] ? r.type : s.type, d: Math.max(5, n(r.d, s.d)), depth: Math.max(0, n(r.depth, s.depth)), len: Math.max(0, n(r.len, 0)), spots: s.spots.map((_, i) => { const q = (Array.isArray(r.spots) && r.spots[i]) || {}; return { x: n(q.x, 0), y: n(q.y, 0), extra: Math.max(0, n(q.extra, 0)) }; }) };
}

// Bring an opened file up to the current shape of the document, filling anything missing.
export function normalizeDesign(raw) {
  const d = defaultDesign();
  if (!raw || typeof raw !== 'object') return d;
  const out = { ...d, ...raw, schema: SCHEMA };
  out.body = { ...d.body, ...(raw.body || {}) };
  out.body.binding = { ...d.body.binding, ...((raw.body || {}).binding || {}) };
  out.body.edgeBevel = { ...d.body.edgeBevel, ...((raw.body || {}).edgeBevel || {}) };
  out.body.backBevel = { ...d.body.backBevel, ...((raw.body || {}).backBevel || {}) };
  out.body.bevelSections = cleanSections((raw.body || {}).bevelSections); // see model/bevelsections.js
  out.body.heel = cleanHeel((raw.body || {}).heel); // see heel.js
  delete out.body.heelEnd;
  out.body.carve = cleanCarve((raw.body || {}).carve, out.body.thickness); // see carve.js
  out.body.hollow = cleanHollow((raw.body || {}).hollow, out.body.thickness); // see hollow.js
  out.chambers = cleanChambers(raw.chambers); out.fholes = cleanFholes(raw.fholes);
  if (out.body.carve.on) out.body.edgeBevel.on = false; // (a carved top takes the place of the bevel round the top edge, and of the arm bevel below)
  out.neck = { ...d.neck, ...(raw.neck || {}) };
  out.neck.back = { ...d.neck.back, ...((raw.neck || {}).back || {}) };
  const rawHead = (raw.neck || {}).head;
  // (a headstock saved before volutes had a shape keeps the smooth one it was drawn with)
  out.neck.head = { ...d.neck.head, ...(rawHead ? { voluteStyle: 'smooth', ...rawHead } : {}) };
  const rr = rawHead && rawHead.ridge;
  out.neck.head.levelMore = Math.max(0, Math.min(80, Number(out.neck.head.levelMore) || 0));
  out.neck.head.ridge = { ...d.neck.head.ridge, ...(rr && Array.isArray(rr.points) && rr.points.length > 1 ? rr : {}) };
  if (!rawHead || !rawHead.outline || !Array.isArray(rawHead.outline.nodes) || rawHead.outline.nodes.length < 3) out.neck.head.outline = d.neck.head.outline;
  else out.neck.head.outline = { open: true, nodes: rawHead.outline.nodes };
  out.looks = cleanLooks(raw.looks);
  out.neck.washers = cleanWashers((raw.neck || {}).washers);
  out.neck.plate = cleanNeckPlate((raw.neck || {}).plate); if (out.neck.washers.on) out.neck.plate.on = false; // (one or the other)
  out.neck.headless = cleanHeadless((raw.neck || {}).headless); if (out.neck.headless.on) out.neck.head.on = false;
  out.neck.truss = cleanTruss((raw.neck || {}).truss);
  out.neck.nut = cleanNut((raw.neck || {}).nut);
  out.kind = raw.kind === 'bass' ? 'bass' : 'guitar';
  out.strings = { ...d.strings, ...(raw.strings || {}) };
  out.strings.count = out.kind === 'bass' ? Math.max(STRINGS_MIN, Math.min(STRINGS_MAX, Math.round(out.strings.count) || 4)) : Math.max(GUITAR_STRINGS_MIN, Math.min(GUITAR_STRINGS_MAX, Math.round(out.strings.count) || 6));
  out.compensation = { ...d.compensation, ...(raw.compensation || {}) };
  out.setup = cleanSetup(raw.setup);
  out.fretboard = cleanFretboard(raw.fretboard);
  out.board = out.fretboard ? cleanBoard(raw.board) : null;
  out.bridge = raw.bridge && BRIDGES[raw.bridge.type]
    ? {
      type: raw.bridge.type, params: { ...(BRIDGES[raw.bridge.type].params || {}), ...(raw.bridge.params || {}) },
      depths: Object.fromEntries(Object.entries(raw.bridge.depths || {}).filter(([, v]) => typeof v === 'number' && v > 0)),
      heights: Object.fromEntries(Object.entries(raw.bridge.heights || {}).filter(([k, v]) => ['min', 'max', 'target'].includes(k) && typeof v === 'number' && v > 0)),
    }
    : d.bridge;
  out.pickups = (raw.pickups || d.pickups).filter((p) => PICKUPS[p.type]).map((p) => ({ ...makePickup(p.type), ...p }));
  out.cavities = (raw.cavities || d.cavities).map((c) => ({ ...makeCavity(0, 0, out.body.thickness), ...c, lid: cleanLid(c.lid, !!c.cover) }));
  // controls from before parts had sizes take the sizes of the usual part of their kind, and keep their own hole
  out.controls = (raw.controls || d.controls).filter((c) => PART_TYPES[c.type] || TYPE_FOR_KIND[c.kind]).map((c) => { const type = PART_TYPES[c.type] ? c.type : TYPE_FOR_KIND[c.kind] || 'other'; return { ...makePart(c.id, type, c.x, c.y), ...c, type, kind: PART_TYPES[type].kind }; });
  out.plates = (raw.plates || []).map((p) => { const base = makePlate(p.id); return { ...base, ...p, screws: { ...base.screws, ...(p.screws || {}) } }; });
  out.channels = (raw.channels || []).filter((c) => Array.isArray(c.pts) && c.pts.length > 1).map((c) => ({ ...makeChannel(c.id, c.pts[0], c.pts[1]), ...c }));
  for (const c of out.controls) if (c.mount && !out.plates.some((p) => p.id === c.mount)) c.mount = null;
  // a belly cut saved as two points (older files) is turned into center, angle, length and reach
  const rawBelly = (raw.contours || {}).belly || {};
  out.contours = { arm: { ...d.contours.arm, ...((raw.contours || {}).arm || {}) }, belly: { ...d.contours.belly, ...(rawBelly.x1 !== undefined && rawBelly.x === undefined ? bellyParams({ ...d.contours.belly, x: undefined, ...rawBelly }) : rawBelly) } };
  if (out.body.carve.on) out.contours.arm.on = false;
  for (const k of ['x1', 'y1', 'x2', 'y2']) delete out.contours.belly[k];
  // a file from before the arm bevel was rolled keeps the cut it was drawn with: flat (or its own curve in
  // millimeters) and kept between its two squares; and its belly cut keeps the rim it had
  const rawArm = (raw.contours || {}).arm;
  if (rawArm && rawArm.roll === undefined) { out.contours.arm.roll = null; out.contours.arm.crown = rawArm.crown || 0; out.contours.arm.bounded = rawArm.bounded !== undefined ? !!rawArm.bounded : true; }
  if (rawBelly.x !== undefined || rawBelly.x1 !== undefined) out.contours.belly.blend = rawBelly.blend || 0;
  out.tooling = {
    ...d.tooling, ...(raw.tooling || {}),
    outline: { ...d.tooling.outline, ...((raw.tooling || {}).outline || {}) },
    cavity: { ...d.tooling.cavity, ...((raw.tooling || {}).cavity || {}) },
  };
  // (a file from before the templates came as a set has no layout, and its dowels were off unless it lists some)
  const rawTool = raw.tooling || {}, spots = rawTool.regHoles;
  delete out.tooling.pocketSheet;
  out.tooling.layout = rawTool.layout === 'one' ? 'one' : 'set';
  out.tooling.dowelPlace = rawTool.dowelPlace === 'tabs' ? 'tabs' : 'body';
  out.tooling.marks = rawTool.marks === 'two' ? 'two' : 'one';
  out.tooling.carveSteps = rawTool.carveSteps !== false;
  out.tooling.text = cleanSheetText(rawTool.text);
  out.tooling.extras = cleanAddOns(rawTool.extras);
  out.tooling.regHoles = Array.isArray(spots) && (spots.length || rawTool.layout) ? out.tooling.regHoles.filter((r) => r && Number.isFinite(r.x) && Number.isFinite(r.y)) : null;
  if (!neckStandard(out.neck.preset)) out.neck.preset = 'custom';
  const rawBase = raw.neck && raw.neck.base;
  out.neck.base = rawBase && rawBase !== 'custom' && neckStandard(rawBase) ? rawBase : out.neck.preset !== 'custom' ? out.neck.preset : out.kind === 'bass' ? bassNeckKey(out.strings.count, out.neck.scale, out.neck.frets) : out.strings.count !== 6 ? guitarNeckKey(out.neck.scale, out.neck.frets, out.strings.count) : 'fender21';
  out.verified = raw.verified && typeof raw.verified === 'object' ? Object.fromEntries(Object.entries(raw.verified).filter(([, v]) => typeof v === 'number')) : {};
  if (!raw.outline || !Array.isArray(raw.outline.nodes) || raw.outline.nodes.length < 2) out.outline = d.outline;
  out.ghosts = Array.isArray(raw.ghosts) ? raw.ghosts : [];
  out.curves = cleanCurves(raw.curves);
  out.rest = cleanRest(raw.rest);
  out.units = raw.units === 'mm' ? 'mm' : 'in';
  // the pocket's sides follow the fretboard's edges; a design saved when the pocket was straight-sided has its
  // corners at the pocket a little off the new edges, so they are seated on them as it opens
  out.outline = seatOnPocket(out.outline, out.neck);
  return heelFromBefore(out, raw.body || {});
}
