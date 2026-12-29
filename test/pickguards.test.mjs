// The starting pickguards: each one on every starting body, with its openings, its screws and the parts it takes over.
import test from 'node:test';
import assert from 'node:assert/strict';
import { PICKGUARDS } from '../src/data/pickguards.js';
import { defaultDesign, STARTERS, newId, normalizeDesign } from '../src/model/design.js';
import { derive } from '../src/model/derive.js';
import { runChecks } from '../src/model/checks.js';
import { withSGuard } from '../src/model/sguard.js';
import { startingGuard, withGuard } from '../src/model/controls.js';
import { buildCncVectors } from '../src/export/cnc.js';
import { pointInPoly, distToPoly, signedArea } from '../src/core/poly.js';

const on = (key, starter) => { const d = { ...defaultDesign(), outline: STARTERS[starter].outline }; return key === 's' ? withSGuard(d, newId, 'g') : withGuard(d, startingGuard(d, key, 'g'), newId); };
test('every starting pickguard lies on every starting body in one piece, clear of its edge, the neck and the pickups', () => {
  for (const key of Object.keys(PICKGUARDS)) for (const s of Object.keys(STARTERS)) {
    const d = normalizeDesign(JSON.parse(JSON.stringify(on(key, s)))), g = derive(d), p = g.plates[0], word = `${key} on ${s}`;
    assert.ok(p.cropped || p.region.length, word); assert.ok(signedArea(p.outer) > 1500, word);
    for (const q of p.outer) assert.ok(pointInPoly(q, g.outline) && distToPoly(q, g.outline, true).d > 2, `${word}: past the body's edge`);
    for (const u of g.pickups) assert.ok(!u.body || !p.region.some((e) => pointInPoly(d.pickups.find((q) => q.id === u.id), e.outer) && !e.holes.some((h) => pointInPoly(d.pickups.find((q) => q.id === u.id), h))), `${word}: covers a pickup`);
    assert.equal(p.holes.filter((h) => h.what === 'Screw').length, PICKGUARDS[key].n, word);
    assert.ok(!runChecks(d, g).some((f) => f.level === 'error' && f.ref === 'g'), word);
  }
});
test('the parts it covers move onto it, with a rout in the top in place of the back cavity; the others stay', () => {
  const s = on('s', 'doublecut'); assert.ok(s.controls.every((c) => c.mount === 'g')); assert.deepEqual(s.cavities.map((c) => [c.side, c.follow]), [['top', 'g']]);
  const small = on('single', 'tstyle'); assert.ok(small.controls.every((c) => !c.mount)); assert.equal(small.cavities.length, 1); assert.equal(small.cavities[0].side, 'back');
});
test('it is in a vector file of its own, like any plate', () => {
  const d = on('s', 'doublecut'), files = buildCncVectors(d, derive(d)).files;
  assert.ok(files.some((f) => f.layers.some((l) => l.name === 'PLATE_OUTLINE')));
});
