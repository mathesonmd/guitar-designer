// The quick start: answers in, a whole design out, with nothing on it that has to be fixed first.
import test from 'node:test';
import assert from 'node:assert/strict';
import { quickDesign, answersFor, bridgesFor } from '../src/model/quickstart.js';
import { PICKUP_SETS, bassPickupSets, POTS_MAX, ROUTS, NEEDS_ROOM } from '../src/data/quickstart.js';
import { GUITAR_SCALES, GUITAR_FRETS, neckStandard } from '../src/data/necks.js';
import { BRIDGES } from '../src/data/bridges.js';
import { SOURCES } from '../src/data/sources.js';
import { STARTERS, neckBasis, normalizeDesign, makeBridge } from '../src/model/design.js';
import { derive } from '../src/model/derive.js';
import { runChecks } from '../src/model/checks.js';

const SHAPES = Object.keys(STARTERS), toFix = (d) => runChecks(d, derive(d, { tol: 0.05 })).filter((f) => f.level === 'warn' || f.level === 'error').map((f) => f.title);
const clean = (o) => assert.deepEqual(toFix(quickDesign(o)), [], JSON.stringify(o));

test('every body starts clean with its usual parts, and with every bridge that is offered on it', () => {
  for (const shape of SHAPES) { clean({ shape }); clean({ shape, kind: 'bass' }); for (const [, l] of bridgesFor(answersFor({ shape }))) for (const q of l) if (q.ok) clean({ shape, bridge: q.key }); }
});

test('a bridge is only held back where it really has no room', () => {
  for (const [key, has] of Object.entries(NEEDS_ROOM)) for (const shape of SHAPES) if (!has.includes(shape)) { const d = quickDesign({ shape, pickups: [null, null, null], pots: 0, sw: 'none', rout: 'back', guard: false }); assert.ok(toFix({ ...d, bridge: makeBridge(key) }).length, `${key} on ${shape}`); }
});

test('every way to rout the controls has room for all the pots it offers', () => {
  for (const shape of SHAPES) for (const { value: rout } of ROUTS) for (const sw of ['toggle', 'blade', 'none']) { clean({ shape, rout, sw, pots: POTS_MAX[rout], pickups: PICKUP_SETS.hss.set, bridge: 'hipshot' }); const d = quickDesign({ shape, rout, sw, pots: 1 }); assert.equal(d.controls.length, sw === 'none' ? 1 : 2); }
});

test('pickups keep clear of the bridge, the neck and one another at every scale and number of frets', () => {
  let i = 0; const sets = Object.values(PICKUP_SETS);
  for (const { mm: scale } of GUITAR_SCALES) for (const frets of GUITAR_FRETS) { const shape = SHAPES[i % 4], q = sets[i++ % sets.length].set; clean({ shape, scale, frets, pickups: q }); clean({ shape, scale, frets, pickups: PICKUP_SETS.hsh.set, arm: true, belly: true }); }
});

test('basses: every pickup set, for each number of strings', () => {
  for (const strings of [4, 5, 6, 7, 9]) for (const s of Object.values(bassPickupSets(strings))) clean({ kind: 'bass', strings, pickups: s.set, shape: SHAPES[strings % 4] });
  const many = answersFor({ kind: 'bass', strings: 6, rout: 'plate', guard: true }); assert.equal(many.rout, 'back'); assert.equal(many.guard, false);
});

test('an answer of the builder’s own outlives a change of body, and the rest follows the body', () => {
  const a = answersFor({ shape: 'doublecut', bridge: 'trem6' }), b = answersFor({ shape: 'tstyle', bridge: 'trem6' });
  assert.equal(a.rout, 'back'); assert.equal(b.bridge, 'trem6'); assert.equal(b.rout, 'plate'); assert.equal(b.head, 'flat');
  assert.equal(answersFor({ kind: 'bass', bridge: 'trem6' }).bridge, 'bassA4', 'a guitar bridge is not carried to a bass');
});

test('a neck of another scale keeps its heel in place, says where its numbers come from, and is saved and opened unchanged', () => {
  const at = (d) => d.neck.scale - d.neck.nutToHeel, home = quickDesign({});
  for (const { mm: scale } of GUITAR_SCALES) for (const frets of GUITAR_FRETS) {
    const d = quickDesign({ scale, frets }); assert.ok(Math.abs(at(d) - at(home)) < 0.002); assert.ok(neckStandard(d.neck.preset)); assert.equal(d.neck.preset === 'custom', false);
    for (const k of ['scale', 'nutToHeel', 'boardPastHeel', 'heelWidth']) { const b = neckBasis(d, k); if (k === 'boardPastHeel' && !d.neck.boardPastHeel) continue; assert.ok(b, `${k} at ${scale}`); if (b[1]) assert.ok(SOURCES[b[1]], b[1]); }
    const g = derive(d), last = g.frets[g.frets.length - 1]; assert.equal(last.n, frets); assert.ok(last.y - g.boardEndY > 5, 'fretboard past the last fret');
    const back = normalizeDesign(JSON.parse(JSON.stringify(d))); assert.equal(JSON.stringify(back.neck), JSON.stringify(d.neck)); assert.equal(JSON.stringify(back.controls), JSON.stringify(d.controls));
  }
  for (const s of Object.values(PICKUP_SETS)) assert.ok(s.set.some(Boolean)); assert.ok(BRIDGES.teleModern);
});
