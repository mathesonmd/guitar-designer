// Basses: the neck, pocket, bridge, tuners and body for any number of strings and any common scale.
import test from 'node:test';
import assert from 'node:assert/strict';
import { newDesign, setStrings, shapesFor, stringLines, isBass } from '../src/model/bass.js';
import { defaultDesign, normalizeDesign, neckHalfAt, neckBasis } from '../src/model/design.js';
import { derive } from '../src/model/derive.js';
import { runChecks } from '../src/model/checks.js';
import { buildLayers } from '../src/model/solid.js';
import { applyBoard, boardForNeck, boardLive, changeStrings, changeNeck, whyNotOnGuitar } from '../src/fretboard/board.js';
import { BRIDGES, bridgeFits, bridgeFamilies } from '../src/data/bridges.js';
import { pickupFamilies } from '../src/data/pickups.js';
import { BASS_SCALES, bassNeckFrom, bassNeckKey } from '../src/data/bass.js';
import { changeTuners } from '../src/model/tuners.js';
import { inlineOutline } from '../src/model/tuners.js';
import { pointInPoly, bbox } from '../src/core/poly.js';

const near = (a, b, tol, m) => assert.ok(Math.abs(a - b) <= tol, `${m || ''}: ${a} not within ${tol} of ${b}`);
const SHAPES = ['doublecut', 'tstyle', 'jstyle', 'blank'];

test('the published bass figures come through as published, in the right places', () => {
  const four = newDesign({ kind: 'bass', strings: 4 }), five = newDesign({ kind: 'bass', strings: 5 });
  near(four.neck.scale, 863.6, 1e-9); near(four.neck.heelWidth, 63.5, 1e-9); near(four.neck.pocketLength, 98.425, 1e-9); near(four.neck.pocketDepth, 15.875, 1e-9);
  near(four.neck.nutToHeel, 23.89 * 25.4, 0.1, 'a 20-fret, 34 in neck ends where the builder says');
  near(five.neck.heelWidth, 73.81, 0.01); assert.equal(neckBasis(four, 'heelWidth')[0], 'published');
  // for a number of strings or a scale nobody published a pocket for, the number is marked to be measured
  for (const o of [{ strings: 6 }, { strings: 4, scale: 762 }, { strings: 7, scale: 889 }]) assert.equal(neckBasis(newDesign({ kind: 'bass', ...o }), 'heelWidth')[0], 'assumed');
  const g = derive(four), screws = g.holes.filter((h) => h.kind === 'mount'), through = g.holes.filter((h) => h.kind === 'through');
  assert.equal(screws.length, 4); assert.equal(through.length, 4); near(screws[0].y - through[0].y, (1.675 - 1.301) * 25.4, 1e-6); near(bbox(g.bridge.outlines[0]).x1 * 2, 86, 0.05);
  const five5 = derive({ ...four, bridge: { ...four.bridge, type: 'bassFive4', params: { ...BRIDGES.bassFive4.params } } }).holes.filter((h) => h.kind === 'mount');
  assert.equal(five5.length, 5); near(five5[4].x - five5[0].x, 70, 0.2, 'the usual five-screw row is 70 mm wide');
});

test('every scale, string count and starting shape makes a bass that fits together', () => {
  for (const s of BASS_SCALES) for (const n of [3, 4, 5, 6, 8, 12]) for (const shape of n < 7 ? SHAPES : ['doublecut']) {
    const name = `${n} strings, ${s.label}, ${shape}`, d = newDesign({ kind: 'bass', strings: n, scale: s.mm, shape }), g = derive(d, { tol: 0.05 });
    assert.equal(g.strings.length, n, name); assert.equal(g.neck.head.tuners.length, n, name);
    for (const t of g.neck.head.tuners) assert.ok(t.gap > 4, `${name}: a tuner hole ${t.gap} from the headstock's edge`);
    for (const o of g.bridge.outlines) for (const q of o) assert.ok(pointInPoly(q, g.outline), `${name}: the bridge is on the body`);
    for (const p of g.pickups) for (const q of p.route) assert.ok(pointInPoly(q, g.outline) && !pointInPoly(q, g.pocket), `${name}: ${p.type} is on the body, clear of the pocket`);
    // the strings run over the fretboard all the way
    for (const y of [g.nutY, g.heelY]) assert.ok(neckHalfAt(d.neck, y) - g.stringXAt(n - 1, y) > 3, `${name}: the outer string is on the board`);
    const b = bbox(g.outline); assert.ok(b.y1 - b.y0 > 360 && b.y1 - b.y0 < 540 && b.x1 - b.x0 > 300 && b.x1 - b.x0 < 420, `${name}: a body ${b.y1 - b.y0} x ${b.x1 - b.x0}`);
    const bad = runChecks(d, g).filter((f) => f.level === 'stop' || (f.level === 'warn' && !/rounder than drawn/.test(f.title)));
    assert.deepEqual(bad.map((f) => f.title), [], name);
  }
});

test('a bass is only offered what fits it, and a guitar no bass parts', () => {
  for (const n of [3, 4, 5, 6, 9]) for (const [, keys] of bridgeFamilies('bass', n)) for (const k of keys) assert.ok(BRIDGES[k].bass && (!BRIDGES[k].counts || BRIDGES[k].counts.includes(n)), `${k} for ${n}`);
  assert.ok(bridgeFamilies('bass', 9)[0][1].length >= 2, 'there is a bridge for any number of strings');
  for (const [, keys] of bridgeFamilies('guitar', 6)) for (const k of keys) assert.ok(!BRIDGES[k].bass);
  assert.deepEqual(pickupFamilies('bass').map((f) => f[0]), ['Bass pickups', 'Your own']); assert.deepEqual(pickupFamilies('guitar').map((f) => f[0]), ['Guitar pickups', 'Your own']);
});

test('changing the number of strings carries the neck, nut, bridge, tuners and fretboard along', () => {
  let d = newDesign({ kind: 'bass', strings: 4 }); d = applyBoard(d, boardForNeck(d, derive(d).saddleSpread)); assert.ok(boardLive(d)); assert.equal(d.board.numStrings, 4);
  const g4 = derive(d); near(g4.board.widthHeel, 63.5, 0.05); assert.equal(g4.frets.length, 20);
  const e = changeStrings(d, 6), g = derive(e);
  assert.equal(e.strings.count, 6); assert.equal(e.bridge.type, 'bassA6'); assert.equal(e.board.numStrings, 6); assert.equal(g.neck.head.tuners.length, 6);
  near(g.board.widthHeel, e.neck.heelWidth, 0.05); near(g.board.stored.saddleSpread, g.saddleSpread, 0.01); assert.equal(g.board.usable, true);
  assert.ok(!runChecks(e, g).some((f) => /fretboard file is for|not as wide/.test(f.title)));
  const s = changeNeck(e, 'scale', 889); near(s.fretboard.scale, 889, 0.01); assert.equal(s.strings.count, 6);
  assert.match(whyNotOnGuitar(d.board, e), /4 strings, and this bass has 6/); assert.equal(whyNotOnGuitar(d.board, d), null); assert.match(whyNotOnGuitar(d.board), /new guitar has six/);
  assert.equal(setStrings(defaultDesign(), 6).neck.preset, 'fender22', 'the same number changes nothing');
});

test('tuners: all in a line, or shared between the sides any way', () => {
  const d = newDesign({ kind: 'bass', strings: 5 }), lines = stringLines(d), head = changeTuners(d.neck.head, { layout: '3+3', split: 4, first: 48, pitch: 52, inFirst: 30, inLast: 36 }, lines, d.neck.nutWidth);
  const g = derive({ ...d, neck: { ...d.neck, head } }), sides = g.neck.head.tuners.map((t) => t.side);
  assert.equal(sides.filter((s) => s === 'bass').length, 4); assert.equal(sides.filter((s) => s === 'treble').length, 1);
  for (const t of g.neck.head.tuners) assert.ok(t.gap > 4, `hole ${t.gap} from the edge`);
  assert.ok(inlineOutline(derive(d).neck.head.tuners, d.neck.nutWidth, 22));
});

test('bridges of one piece for each string follow the spacing asked for', () => {
  const d = newDesign({ kind: 'bass', strings: 7 }); assert.equal(d.bridge.type, 'bassSolo');
  const g = derive({ ...d, strings: { ...d.strings, spacing: 18 } }); near(g.saddleSpread, 108, 1e-9); assert.equal(g.bridge.outlines.length, 7);
  for (const [i, o] of g.bridge.outlines.entries()) near((bbox(o).x0 + bbox(o).x1) / 2, g.strings[i].saddle.x, 1e-6);
});

test('a bass saves and opens unchanged, and older designs are still guitars', () => {
  const d = newDesign({ kind: 'bass', strings: 5, scale: 889 }), back = normalizeDesign(JSON.parse(JSON.stringify(d)));
  assert.equal(back.kind, 'bass'); assert.equal(back.strings.count, 5); assert.equal(back.neck.preset, bassNeckKey(5, 889)); assert.deepEqual(back.outline, d.outline); assert.deepEqual(back.bridge, d.bridge);
  const old = JSON.parse(JSON.stringify(defaultDesign())); delete old.kind; old.strings = { count: 6, nutSpread: 35 }; assert.equal(normalizeDesign(old).kind, 'guitar');
  assert.equal(bassNeckFrom('bass-99-863-20'), null); assert.equal(isBass(old), false); assert.equal(Object.keys(shapesFor(d)).length, 4);
});

test('the sliced body of a bass weighs what a bass should', () => {
  const d = newDesign({ kind: 'bass' }), v = buildLayers(d, derive(d, { tol: 0.05 })).volume; // mm3
  assert.ok(v > 3.5e6 && v < 5.5e6, String(v));
});

test('one bridge to a string is drawn as that many bridges, in the 3D picture too', async () => {
  const { bridgeSolids } = await import('../src/model/hardware3d.js'), d = newDesign({ kind: 'bass', strings: 7, scale: 863.6, frets: 24, shape: 'doublecut' }), g = derive(d);
  assert.equal(d.bridge.type, 'bassSolo'); const made = bridgeSolids(g, d.bridge.type, d.body.thickness, d.body.thickness + 14);
  assert.equal(made.filter((m) => m.k === 'slab' && m.z0 === d.body.thickness + 0.02).length, 7, 'seven plates'); assert.ok(made.every((m) => !m.poly || m.poly.every((p) => Number.isFinite(p.x))));
});

test('a wider or narrower neck takes the body\'s corners at the pocket with it, and going back brings the shape back', () => {
  for (const shape of ['doublecut', 'jstyle', 'tstyle']) for (const scale of [762, 863.6]) {
    const d = newDesign({ kind: 'bass', strings: 4, scale, shape });
    for (const n of [5, 6, 8]) {
      const e = setStrings(d, n), g = derive(e, { tol: 0.05 });
      const off = runChecks(e, g).filter((c) => /corner/i.test(JSON.stringify(c)) && /pocket’s edge/.test(JSON.stringify(c)));
      assert.deepEqual(off, [], `${shape} ${scale} to ${n} strings`);
      const w = (o, m) => { const q = derive(o, { tol: 0.05 }).outline, y = m.neck.scale - m.neck.nutToHeel + m.neck.pocketLength - 3; return Math.max(...q.filter((p) => Math.abs(p.y - y) < 25 && Math.abs(p.x) < neckHalfAt(m.neck, y) + 6).map((p) => p.x)); };
      assert.ok(w(e, e) > neckHalfAt(e.neck, e.neck.scale - e.neck.nutToHeel + e.neck.pocketLength) - 2, `${shape} ${n}: the body reaches the neck’s edge`);
      const back = setStrings(e, 4).outline.nodes;
      d.outline.nodes.forEach((p, i) => { near(back[i].x, p.x, 0.1, `${shape} ${n} back`); near(back[i].y, p.y, 0.01); });
    }
  }
});
