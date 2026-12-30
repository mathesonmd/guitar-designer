// The quick start: a handful of answers turned into a whole design to go on from.
import { newDesign, isBass, stringLines, cleanStrings, setHeadless, widerPosts, spacingOf, bassOutline } from './bass.js';
import { makePickup, makeBridge, makeHeadstock, newId } from './design.js';
import { SHORT_BODY } from '../data/headless.js';
import { PICKUPS } from '../data/pickups.js';
import { T_PLATE } from '../data/controls.js';
import { bridgeFamilies, bridgeFor, bridgeFits } from '../data/bridges.js';
import { BASS_PICKUP_HOME, BASS_FRETS } from '../data/bass.js';
import { USUAL, USUAL_BASS, CONTROL_ROW, NEEDS_ROOM, POTS_MAX, FRONT_ROUT_STRINGS, T_BRIDGES, GUARD_ROOM, bassPickupSets, guitarPickupSets } from '../data/quickstart.js';
import { changeTuners, pickShape } from './tuners.js';
import { makePart, tStylePlate, turnPlate, startingGuard, withGuard, defaultFollow } from './controls.js';
import { sSpots, sRing } from './sguard.js';
import { derive } from './derive.js';
import { bbox, place, pointInPoly, distToPoly } from '../core/poly.js';

const SPOTS = ['neck', 'middle', 'bridge'], WALL = 5.5;

// Every answer: the builder's own, and the usual one for this body where nothing was picked.
export function answersFor(own = {}) {
  const kind = own.kind === 'bass' ? 'bass' : 'guitar', shape = own.shape || 'doublecut';
  const base = kind === 'bass' ? { strings: 4, scale: 863.6, ...USUAL_BASS } : { strings: 6, scale: 647.7, frets: 22, ...USUAL[shape] };
  const a = { kind, shape, arm: false, belly: false, ...base, ...Object.fromEntries(Object.entries(own).filter(([, v]) => v !== undefined)) };
  const bass = kind === 'bass';
  a.strings = cleanStrings(a.strings, kind);
  if (bass && !own.frets) a.frets = BASS_FRETS(a.strings);
  if (bass || a.strings !== 6) {
    const sets = Object.values((bass ? bassPickupSets : guitarPickupSets)(a.strings)), fit = (k) => !k || k === 'custom' || sets.some((s) => s.set.includes(k));
    if (!own.pickups || !own.pickups.every(fit)) a.pickups = sets[0].set;
  }
  const bare = a.head === 'none'; a.short = bare && own.short !== false;
  if (!a.bridge || !bridgeFits(a.bridge, kind, a.strings, bare)) a.bridge = !bare && !bass && a.strings === 6 ? USUAL[shape].bridge : bridgeFor(kind, a.strings, bare);
  if (a.strings > FRONT_ROUT_STRINGS[kind]) { a.rout = 'back'; a.guard = false; }
  a.pots = Math.max(a.rout === 'plate' ? 1 : 0, Math.min(POTS_MAX[a.rout], a.pots));
  if (a.short && a.rout === 'plate') a.guard = false; // (a body that ends at the bridge has no room for both)
  if (a.rout === 'guard') a.guard = true;
  return a;
}

export function quickDesign(own, units) {
  const a = answersFor(own), bass = a.kind === 'bass';
  let d = newDesign({ kind: a.kind, strings: a.strings, scale: a.scale, frets: a.frets, shape: a.shape, units });
  // the headstock and its tuners (the bridge first: its string spacing sets where lined-up holes go)
  d = { ...d, bridge: makeBridge(a.bridge) };
  const lines = stringLines(d), was = bass ? d.neck.head : makeHeadstock();
  let head = { ...was, kind: a.head === 'flat' ? 'flat' : 'angled' };
  head = bass ? changeTuners(head, { layout: a.tuners, ...(a.tuners === '3+3' ? { first: 48, pitch: 52, inFirst: 30, inLast: 36 } : {}) }, lines, d.neck.nutWidth) : pickShape(widerPosts(pickShape(head, a.tuners === '6' ? 'sweep' : 'rounded', lines, d.neck.nutWidth), d.strings.nutSpread), a.tuners === '6' ? 'sweep' : 'rounded', lines, d.neck.nutWidth, true);
  d = { ...d, neck: { ...d.neck, head }, pickups: [], controls: [], cavities: [], plates: [] };
  d.contours = { arm: { ...d.contours.arm, on: !!a.arm }, belly: { ...d.contours.belly, on: !!a.belly } };
  if (a.head === 'none') { d = setHeadless(d, true); if (a.short) d = shortened(d, a.shape); }
  d = placePickups(d, a.pickups);
  return placeControls(d, a);
}

// The body ending just behind a headless bridge, so fingers reach its knobs: the same shape, drawn up toward the bridge.
function shortened(d, shape) {
  const k = derive(d, { tol: 0.1 }).bridge.knobs; if (!k) return d;
  const mouth = d.neck.scale - d.neck.nutToHeel + d.neck.pocketLength, was = bbox(derive(d, { tol: 0.1 }).outline).y0; let behind = SHORT_BODY - k.rear, outline = null;
  // (a slanted body's end is not its lowest point, so it is let down until there is wood under the whole bridge)
  for (let i = 0; i < 12; i++, behind += 3) { outline = bassOutline(shape, d.neck, behind); const o = derive({ ...d, outline }, { tol: 0.1 }).outline; if ([-1, 0, 1].every((s) => pointInPoly({ x: s * (k.half - 2), y: k.rear + 6 }, o))) break; }
  const r = (mouth + behind) / (mouth - was), Y = (y) => Math.round(((y - was) * r - behind) * 10) / 10, { arm, belly } = d.contours;
  return { ...d, outline, contours: { arm: { ...arm, y1: Y(arm.y1), y2: Y(arm.y2) }, belly: { ...belly, y: Y(belly.y) } } };
}

// The pickups at their usual places, moved only as far as the bridge and the end of the fretboard ask, the middle one between them.
function placePickups(d, set) {
  const bass = isBass(d), n = d.strings.count, g = derive(d, { tol: 0.05 }), home = (k) => (bass ? BASS_PICKUP_HOME[k] * d.neck.scale : undefined);
  const make = (type, k) => { const p = makePickup(type, type === 'tBridge' ? 'tBridge' : k); return { ...p, ...(bass ? { x: 0, y: Math.round(home(k) * 10) / 10 } : {}), ...(type === 'custom' ? { len: Math.ceil((n - 1) * spacingOf(d)) + 24, wid: 38, rad: 5 } : {}) }; };
  const got = SPOTS.map((k, i) => (set[i] && PICKUPS[set[i]] ? make(set[i], k) : null));
  const reach = (p) => { const b = bbox(derive({ ...d, pickups: [{ ...p, y: 0 }] }, { tol: 0.05 }).pickups[0].route); return { up: b.y1, down: -b.y0, x0: b.x0, x1: b.x1 }; };
  const [neck, middle, bridge] = got;
  if (bridge && !(bridge.type === 'tBridge' && T_BRIDGES.includes(d.bridge.type))) {
    const r = reach(bridge), things = [...g.bridge.outlines, ...g.cuts.filter((c) => c.kind === 'bridge' && c.side === 'top').map((c) => c.poly)];
    for (const o of things) { const b = bbox(o); if (b.x1 > r.x0 && b.x0 < r.x1 && b.y0 < bridge.y) bridge.y = Math.max(bridge.y, b.y1 + r.down + WALL); }
  }
  if (neck) { const r = reach(neck), end = Math.min(g.boardEndY, g.heelY - WALL); neck.y = Math.min(neck.y, end - r.up); }
  if (middle && neck && bridge) middle.y = (neck.y - reach(neck).down + bridge.y + reach(bridge).up + reach(middle).down - reach(middle).up) / 2;
  for (const p of got) if (p) p.y = Math.round(p.y * 10) / 10;
  return { ...d, pickups: got.filter(Boolean) };
}

// The pots and the switch in a row that follows the body's edge, from the waist down, with the rout they need.
function placeControls(d, a) {
  const T = d.body.thickness, fresh = (id) => ({ cavities: [defaultFollow(id, newId('cv'), 'Control cavity', T)] });
  if (a.rout === 'plate') {
    const at = platePlace(d), t = tStylePlate(newId, at.x, at.y), parts = t.parts.filter((c, i) => i === 0 ? a.sw !== 'none' : i <= a.pots).map((c) => (c.type === 'blade' && a.sw === 'toggle' ? makePart(c.id, 'toggle', c.x, c.y, { mount: c.mount }) : c));
    d = turnPlate({ ...d, plates: [t.plate], controls: parts, ...fresh(t.plate.id) }, t.plate.id, at.angle);
    return a.guard ? { ...d, plates: [...d.plates, startingGuard(d, isBass(d) ? 'jbass' : 't', newId('pl'))] } : d;
  }
  const bassy = isBass(d), row = [...(a.sw === 'none' ? [] : [a.sw]), ...Array(a.pots).fill('pot')], spots = (a.rout === 'guard' && !bassy && sSpots(d, row)) || rowOf(d, row, a.rout, a.short);
  d = { ...d, controls: row.map((k, i) => makePart(newId('ct'), k, spots[i].x, spots[i].y, k === 'blade' ? { angle: spots[i].angle || 0 } : {})) };
  if (a.rout === 'back' && row.length) { const c = defaultFollow(null, newId('cv'), 'Control cavity', T); d = { ...d, cavities: [{ ...c, depth: T - 6.35, cover: true }] }; }
  if (!a.guard) return d;
  const key = a.rout === 'back' && a.shape !== 'doublecut' ? 't' : isBass(d) ? 'pbass' : 's';
  return withGuard(d, startingGuard(d, key, newId('pl'), key === 's' ? sRing(d, a.rout === 'back') : a.rout === 'guard' ? snugGuard(d) : undefined), newId);
}
// A pickguard no bigger than its parts need (the owner, 29 December 2026: "pare it down to closer to a Strat size"): down the bass side a
// little outside the pickups, across at the bridge, round the pots, and up into the treble horn well inside the body's edge.
function snugGuard(d) {
  const g = derive(d, { tol: 0.1 }), bass = isBass(d), top = g.bbox.y1 + 60, heel = g.heelY, routs = g.pickups.map((p) => bbox(p.route)), G = GUARD_ROOM;
  const wide = Math.max(38, ...routs.map((b) => Math.max(-b.x0, b.x1))) + G.beside, under = Math.max(...g.bridge.outlines.map((o) => bbox(o).y1).filter((y) => y < heel), 6) + 3, low = Math.max(under, routs.length ? Math.min(...routs.map((b) => b.y0)) - 6 : 24);
  const neck = g.neckHalf(heel) + 2, edge = (y) => edgeAt(g.outline, y), inside = (y, x) => Math.min(x, edge(y) - G.edge), left = wide + (bass ? 14 : 18), at = (t) => low + (heel - low) * t;
  const ring = [[-neck, top, 'c'], [-left + 6, top, 'c'], [-left, heel + 34], [-wide - 7, at(0.85)], [-wide, at(0.5)], [-wide, at(0.2)], [-wide + 12, low, 'c'], [wide - 14, low, 'c']];
  const c = d.controls.map((q) => ({ x: q.x, y: q.y })), last = c[c.length - 1], r = G.round;
  if (last) {
    const along = c.length > 1 ? { x: last.x - c[c.length - 2].x, y: last.y - c[c.length - 2].y } : { x: 8, y: -28 }, l = Math.hypot(along.x, along.y), u = { x: along.x / l, y: along.y / l }, out = { x: -u.y, y: u.x };
    const off = (q, s, k = 0) => [q.x + out.x * s + u.x * k, q.y + out.y * s + u.y * k], first = c[0];
    for (const q of c) { const [x, y] = off(q, -r); if (y < low - 6 && x > wide - 8) ring.push([x, y]); }
    ring.push(off(last, -r * 0.62, r * 0.72), off(last, r * 0.5, r * 0.82), off(last, r, r * 0.1));
    if (c.length > 2) { const m = c[Math.floor(c.length / 2)]; ring.push(off(m, r)); }
    ring.push(off(first, r, -6));
  } else ring.push([wide + 4, low + 26]);
  const from = ring[ring.length - 1][1];
  for (const [y, back] of [[heel - 45, 0], [heel, 2], [heel + 48, 15]]) if (y > from + 24) ring.push([inside(y, wide + G.horn - back), y]);
  return [...ring, [wide + G.horn - 38, top, 'c'], [neck, top, 'c']].map(([x, y, k]) => [Math.round(x * 10) / 10, Math.round(y * 10) / 10, ...(k ? [k] : [])]);
}
const edgeAt = (outline, y) => { let x = 0; for (let i = 0; i < outline.length; i++) { const p = outline[i], q = outline[(i + 1) % outline.length]; if ((p.y - y) * (q.y - y) <= 0 && p.y !== q.y) x = Math.max(x, p.x + ((y - p.y) * (q.x - p.x)) / (q.y - p.y)); } return x; };
// A place for the T-style plate: where it has the most wood round it, clear of the bridge, turned to follow the body's edge.
function platePlace(d) {
  const o = derive({ ...d, pickups: [] }, { tol: 0.4 }).outline, low = bbox(o).y0, w = T_PLATE.w / 2, h = T_PLATE.h / 2; let best = null;
  for (let y = low + 100; y <= low + 170; y += 10) for (let deg = -24; deg <= 24; deg += 6) for (let x = 70; x <= 130; x += 6) {
    const angle = (deg * Math.PI) / 180, pts = place([[-w, -h * 0.8], [w, -h * 0.8], [w, 0], [w, h * 0.8], [-w, h * 0.8], [-w, 0], [0, h], [0, -h]].map(([px, py]) => ({ x: px, y: py })), x, y, angle);
    const inner = Math.min(...pts.map((p) => p.x)); if (inner < CONTROL_ROW.plateIn[d.kind] || !pts.every((p) => pointInPoly(p, o))) continue;
    const wood = Math.min(...pts.map((p) => distToPoly(p, o).d)), score = Math.min(wood, 14) - Math.abs(deg) / 12; if (!best || score > best.score) best = { x, y, angle, score };
  }
  return best || { x: 96, y: -30, angle: 0 };
}
function rowOf(d, row, rout, short) {
  const o = derive({ ...d, pickups: [] }, { tol: 0.1 }).outline, low = bbox(o).y0, R = CONTROL_ROW, inset = R.inset[rout];
  const at = (y) => Math.max(R.least, Math.min(edgeAt(o, y - 12), edgeAt(o, y), edgeAt(o, y + 12)) - inset);
  const from = (start) => { let y = start; const out = [];
    row.forEach((k, i) => {
      if (i) { const need = row[i - 1] === 'blade' ? R.blade[rout] : R.pitch[rout], p = out[i - 1]; for (let s = 0; s < 400 && Math.hypot(at(y) - p.x, y - p.y) < need; s++) y -= 0.5; }
      out.push({ x: Math.round(at(y) * 10) / 10, y: Math.round(y * 10) / 10, angle: Math.atan2(at(y - 12) - at(y + 12), 24) });
    });
    return out;
  };
  const start = low + R.top[rout], first = from(start), over = first.length ? low + (short ? R.lowShort : R.low) - first[first.length - 1].y : 0;
  return over > 0 ? from(start + over) : first;
}

// The bridges to offer, in families: [[family, [{ key, ok }]]]. `ok` is false for one that needs more body than this shape starts with
// (test/quickstart.test.mjs builds every one of them on every shape).
export const bridgesFor = (a) => bridgeFamilies(a.kind, a.strings, a.head === 'none').map(([name, keys]) => [name, keys.map((key) => ({ key, ok: !(NEEDS_ROOM[key] && !NEEDS_ROOM[key].includes(a.shape)) }))]);
