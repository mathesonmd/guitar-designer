// Guitars with more or fewer than six strings, and necks with no headstock.
import test from 'node:test';
import assert from 'node:assert/strict';
import { quickDesign, answersFor, bridgesFor } from '../src/model/quickstart.js';
import { guitarPickupSets } from '../src/data/quickstart.js';
import { neckStandard, guitarNeckKey } from '../src/data/necks.js';
import { BRIDGES, bridgeFits } from '../src/data/bridges.js';
import { pickupFamilies } from '../src/data/pickups.js';
import { SOURCES } from '../src/data/sources.js';
import { STRING_CLAMP } from '../src/data/headless.js';
import { BRIDGE_HOW, BRIDGE_PARAM_HOW } from '../src/data/howto.js';
import { STARTERS, defaultDesign, normalizeDesign, neckHalfAt, neckBasis } from '../src/model/design.js';
import { newDesign, setStrings, setHeadless, spacingOf, stringLines } from '../src/model/bass.js';
import { isHeadless } from '../src/model/headless.js';
import { applyBoard, boardForNeck, changeStrings, whyNotOnGuitar } from '../src/fretboard/board.js';
import { derive } from '../src/model/derive.js';
import { runChecks } from '../src/model/checks.js';
import { untouchedShape, changeTuners, pickShape } from '../src/model/tuners.js';
import { clampSolids, bridgeSolids } from '../src/model/hardware3d.js';
import { bbox, pointInPoly } from '../src/core/poly.js';

const SHAPES = Object.keys(STARTERS), near = (a, b, t, m) => assert.ok(Math.abs(a - b) <= t, `${m || ''}: ${a}, not ${b}`), again = (d) => normalizeDesign(JSON.parse(JSON.stringify(d)));
const toFix = (d, g = derive(d, { tol: 0.05 })) => runChecks(d, g).filter((f) => f.level === 'warn' || f.level === 'error').map((f) => f.title);

test('guitars of five to nine strings start with nothing to fix, headed or headless, on every body', () => {
  for (const shape of SHAPES) for (const strings of [5, 6, 7, 8, 9]) for (const head of ['flat', 'angled', 'none']) for (const s of Object.values(guitarPickupSets(strings)).slice(0, 2)) {
    const o = { shape, strings, head, pickups: s.set }, d = quickDesign(o), g = derive(d, { tol: 0.05 }), name = JSON.stringify(o);
    assert.deepEqual(toFix(d, g), [], name); assert.equal(g.strings.length, strings, name); assert.equal((g.neck.head ? g.neck.head.tuners : []).length, head === 'none' ? 0 : strings, name);
    for (const y of [g.nutY, g.heelY]) assert.ok(neckHalfAt(d.neck, y) - g.stringXAt(strings - 1, y) > 2.5, `${name}: the outer string is on the fretboard`);
    assert.equal(again(d).strings.count, strings); assert.equal(JSON.stringify(again(d).neck), JSON.stringify(d.neck), name);
  }
});

test('seven and eight strings have the published neck, and the parts made for them', () => {
  for (const [n, nut, last] of [[7, 48, 68], [8, 55, 80]]) {
    const std = neckStandard(guitarNeckKey(647.7, 24, n)); assert.equal(std.values.nutWidth, nut); assert.equal(std.basis.heelWidth[0], 'scaled'); assert.ok(SOURCES[std.basis.nutWidth[1]]);
    near(nut + (std.values.heelWidth - nut) * (0.75 * 647.7) / std.values.nutToHeel, last, 0.2, 'the width at the 24th fret');
    assert.deepEqual(pickupFamilies('guitar', n).map(([, k]) => k), [[`hum${n}`], ['custom']]);
  }
  assert.ok(!pickupFamilies('guitar', 6)[0][1].some((k) => /^hum[78]$/.test(k)));
  assert.equal(neckBasis(quickDesign({ strings: 9 }), 'heelWidth')[0], 'assumed');
  assert.equal(guitarNeckKey(647.7, 22), 'fender22'); assert.equal(guitarNeckKey(635, 24), 'guitar-635-24', 'the names saved designs use');
});

test('a guitar changes its strings and back, its fretboard with it, and an old file keeps its six', () => {
  let d = newDesign({}); const was = derive(d); d = applyBoard(d, boardForNeck(d, was.saddleSpread));
  const e = changeStrings(d, 8), g = derive(e); assert.equal(e.board.numStrings, 8); near(g.board.widthHeel, e.neck.heelWidth, 0.05); assert.equal(e.bridge.type, 'guitarOwn'); near(spacingOf(e), 10.5, 1e-9);
  assert.match(whyNotOnGuitar(d.board, e), /6 strings, and this guitar has 8/);
  const f = changeStrings(e, 6); near(f.neck.nutWidth, d.neck.nutWidth, 1e-9); near(f.neck.heelWidth, d.neck.heelWidth, 0.02);
  const own = { ...defaultDesign(), neck: { ...defaultDesign().neck, preset: 'custom', pocketDepth: 14.2, nutToHeel: 470 } }, seven = setStrings(own, 7);
  assert.equal(seven.neck.pocketDepth, 14.2, 'a measured neck keeps its own numbers'); assert.equal(seven.neck.nutToHeel, 470); assert.equal(seven.neck.nutWidth, 48);
  const old = JSON.parse(JSON.stringify(defaultDesign())); delete old.neck.headless; const o = normalizeDesign(old); assert.equal(o.strings.count, 6); assert.equal(isHeadless(o), false); assert.ok(derive(o).neck.head);
  assert.equal(normalizeDesign({ ...old, strings: { ...old.strings, count: 40 } }).strings.count, 9);
});

test('a headless neck runs on level past the fretboard, is cut square, and holds the clamp', () => {
  const d = quickDesign({ head: 'none' }), g = derive(d), c = g.clamp;
  assert.equal(g.neck.head, null); near(g.neck.headY - g.nut.boardEnd, 25, 1e-9); near(c.w, STRING_CLAMP.wide[6], 1e-9);
  const b = bbox(c.poly); assert.ok(b.y0 >= g.nut.boardEnd - 1e-6 && b.y1 <= g.neck.headY + 1e-6, 'the clamp is on the wood past the fretboard');
  const longer = derive({ ...d, neck: { ...d.neck, headless: { ...d.neck.headless, stub: 40 } } }); near(longer.neck.headY - g.neck.headY, 15, 1e-9); assert.ok(longer.neck.volume > g.neck.volume);
  assert.ok(toFix({ ...d, neck: { ...d.neck, headless: { ...d.neck.headless, stub: 12 } } }).some((t) => /clamp is longer/.test(t)));
  assert.equal(derive(quickDesign({})).clamp, null); assert.ok(clampSolids(g, 40).length > 6); assert.ok(bridgeSolids(g, d.bridge.type, 44, 53).length > 12);
  // a file that somehow has both keeps the headless neck
  assert.equal(normalizeDesign({ ...d, neck: { ...d.neck, head: { ...d.neck.head, on: true } } }).neck.head.on, false);
});

test('the bridge goes with the neck: tuning knobs without a headstock, and none with one', () => {
  const d = quickDesign({ bridge: 'trem2' }), bare = setHeadless(d, true), back = setHeadless(bare, false);
  assert.equal(bare.bridge.type, 'headless6'); assert.equal(back.bridge.type, 'hipshot'); assert.equal(back.neck.head.on, true); assert.deepEqual(back.neck.head.outline, d.neck.head.outline);
  assert.ok(toFix({ ...bare, bridge: d.bridge }).some((t) => /cannot tune/.test(t))); assert.ok(runChecks({ ...back, bridge: bare.bridge }, derive({ ...back, bridge: bare.bridge })).some((f) => /tunes the strings itself/.test(f.title)));
  for (const kind of ['guitar', 'bass']) for (const strings of [4, 5, 6, 7, 8]) for (const head of ['flat', 'none']) { const a = answersFor({ kind, strings, head }), keys = bridgesFor(a).flatMap(([, l]) => l.map((q) => q.key)); assert.ok(keys.includes(a.bridge), JSON.stringify([kind, strings, head, a.bridge])); for (const k of keys) assert.equal(!!BRIDGES[k].headless, head === 'none', k); }
  assert.ok(bridgeFits('headlessOwn', 'bass', 4, true)); assert.ok(!bridgeFits('trem2', 'guitar', 7));
  for (const [k, b] of Object.entries(BRIDGES)) if (b.headless || k === 'guitarOwn') { assert.ok(BRIDGE_HOW[k], k); for (const p of Object.keys(b.params)) assert.ok(BRIDGE_PARAM_HOW[p], `${k}: ${p}`); for (const s of b.src) assert.ok(SOURCES[s], s); }
});

test('fingers reach the tuning knobs: the body ends at the bridge, or a rout opens behind it', () => {
  for (const kind of ['guitar', 'bass']) for (const shape of SHAPES) {
    const short = quickDesign({ kind, shape, head: 'none' }), g = derive(short, { tol: 0.05 }), k = g.bridge.knobs, rear = g.bridge.outlines[0].filter((q) => q.y < k.rear + 3);
    assert.ok(!k.rout, shape); for (const q of rear) assert.ok(pointInPoly({ x: q.x * 0.96, y: q.y + 4 }, g.outline), `${kind} ${shape}: wood under the bridge`);
  }
  const long = quickDesign({ head: 'none', short: false }), g = derive(long, { tol: 0.05 }), cut = g.cuts.find((c) => c.id === 'bridge:fingers'); assert.ok(cut && cut.side === 'top'); assert.deepEqual(toFix(long), []);
  assert.ok(derive(quickDesign({ head: 'none' })).bbox.y0 > g.bbox.y0 + 40, 'the short body is shorter');
  const none = { ...long, bridge: { ...long.bridge, params: { ...long.bridge.params, fingerLong: 0 } } }; assert.ok(!derive(none).cuts.some((c) => c.id === 'bridge:fingers')); assert.ok(toFix(none).some((t) => /No room for fingers/.test(t)));
});

test('a new headstock is redrawn when its tuners change, whatever bridge was picked, and the old scroll still opens as drawn', () => {
  for (const o of [{ shape: 'tstyle' }, { shape: 'jstyle' }, { shape: 'doublecut', tuners: '6', bridge: 'trem6' }, { kind: 'bass' }]) {
    const d = quickDesign(o), lines = stringLines(d); assert.equal(untouchedShape(d.neck.head, lines, d.neck.nutWidth), 'sweep', JSON.stringify(o));
    const next = changeTuners(d.neck.head, { pitch: d.neck.head.tuners.pitch + 3 }, lines, d.neck.nutWidth); assert.notDeepEqual(next.outline, d.neck.head.outline);
  }
  const d = quickDesign({ shape: 'tstyle' }), old = { ...d, neck: { ...d.neck, head: pickShape(d.neck.head, 'scroll', stringLines(d), d.neck.nutWidth) } }, r = again(old);
  assert.equal(JSON.stringify(r.neck.head.outline), JSON.stringify(old.neck.head.outline)); assert.equal(untouchedShape(r.neck.head, stringLines(r), r.neck.nutWidth), 'scroll');
});

test('a new pickguard is no bigger than its parts need', () => {
  const area = (p) => p.region.reduce((s, r) => s + Math.abs(r.outer.reduce((t, a, i) => { const b = r.outer[(i + 1) % r.outer.length]; return t + a.x * b.y - b.x * a.y; }, 0) / 2), 0);
  for (const shape of SHAPES) for (const kind of ['guitar', 'bass']) {
    const g = derive(quickDesign({ shape, kind, rout: 'guard', pots: 3 }), { tol: 0.05 }), p = g.plates[0], b = bbox(p.region[0].outer), body = bbox(g.outline), wide = body.x1 - body.x0;
    assert.ok(b.x1 < body.x1 - 12 && b.x0 > body.x0 + 40, `${kind} ${shape}: clear wood at both sides`); assert.ok(b.y0 > body.y0 + 60, `${kind} ${shape}: it ends well above the end of the body`); assert.ok(b.x1 - b.x0 < wide * 0.78, `${kind} ${shape}: ${b.x1 - b.x0} of ${wide}`);
    assert.ok(area(p) < (kind === 'bass' ? 0.45 : 0.36) * area({ region: [{ outer: g.outline }] }), `${kind} ${shape}: ${(area(p) / area({ region: [{ outer: g.outline }] })).toFixed(2)} of the body`);
  }
});
