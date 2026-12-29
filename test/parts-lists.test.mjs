// The longer lists: bass pickups, pots and switches. Published sizes come out as published, and each one works on a guitar.
import { test, before } from 'node:test';
import assert from 'node:assert/strict';
import * as rc from 'replicad';
import start from 'replicad-opencascadejs';
import { PICKUPS, PICKUP_FAMILIES } from '../src/data/pickups.js';
import { PART_TYPES, PART_FAMILIES } from '../src/data/controls.js';
import { SOURCES } from '../src/data/sources.js';
import { defaultDesign, makePickup, normalizeDesign } from '../src/model/design.js';
import { derive } from '../src/model/derive.js';
import { runChecks } from '../src/model/checks.js';
import { makePart, makePlate, partFits, defaultFollow } from '../src/model/controls.js';
import { buildLayers } from '../src/model/solid.js';
import { buildBodySolid } from '../src/export/step.js';
import { bbox, signedArea, pointInPoly } from '../src/core/poly.js';

const IN = 25.4, near = (a, b, tol, m) => assert.ok(Math.abs(a - b) <= tol, `${m}: ${a}, expected ${b}`);
let oc;
before(async () => { oc = await start(); rc.setOC(oc); });

test('every pickup and every part is in one group of its menu, with its sources', () => {
  assert.deepEqual(PICKUP_FAMILIES.flatMap(([, k]) => k).sort(), Object.keys(PICKUPS).sort());
  assert.deepEqual(PART_FAMILIES.flatMap(([, k]) => k).sort(), Object.keys(PART_TYPES).sort());
  for (const [k, p] of Object.entries(PICKUPS)) assert.ok(p.src.every((s) => SOURCES[s]) && (p.src.length || k === 'custom'), k);
  for (const [k, t] of Object.entries(PART_TYPES)) for (const f of ['body', 'depth', 'hole', 'knob']) { const [tag, src, words] = t.basis[f]; assert.ok(words && ['published', 'assumed'].includes(tag), `${k}.${f}`); assert.ok(src ? SOURCES[src] : tag === 'assumed', `${k}.${f}: a published number names its source`); }
});

test('the bass routs measure what Warmoth’s diagrams say', () => {
  const size = { bassP: [3.678 + 2 * 0.2, 2.28], bassP51: [3.34, 1.06], bassMM: [3.5 + 2 * 6.7 / IN, 1.905], bassMM5: [4.39, 1.92], bassEmg35: [3.5, 1.5], bassBC: [3.95, 1.25], bassBD: [3.95, 1.42], bassAsb5: [4.25, 1.25], bassAsb25: [4.02, 1.5] };
  for (const [k, [w, h]] of Object.entries(size)) { const b = bbox(PICKUPS[k].route({})); near(b.w, w * IN, 0.15, `${k} long`); near(b.h, h * IN, 0.15, `${k} wide`); }
  for (const [k, w] of [['bassJBridge', 3.75], ['bassJNeck', 3.625], ['bassJ5Bridge', 4.125], ['bassJ5Neck', 4]]) { const b = bbox(PICKUPS[k].route({})); near(b.w, w * IN, 0.02, k); near(b.h, (0.79 + 0.44) * IN, 0.15, `${k} with its ears`); }
  // the bass half of a split P sits nearer the neck, and the other way round when reversed
  const at = (flip, x, y) => pointInPoly({ x, y }, PICKUPS.bassP.route({ flip }));
  assert.ok(at(false, -35, 14) && !at(false, 35, 14) && at(false, 35, -14)); assert.ok(at(true, 35, 14) && !at(true, -35, 14));
});

test('every bass pickup goes on a guitar, with its body inside its rout, and both solids agree', () => {
  for (const k of Object.keys(PICKUPS).filter((q) => PICKUPS[q].bass)) {
    const d = normalizeDesign({ ...defaultDesign(), controls: [], cavities: [], pickups: [{ ...makePickup(k), y: 95 }] }), g = derive(d, { tol: 0.005 }), p = g.pickups[0];
    assert.equal(d.pickups[0].type, k); assert.ok(p.route.length > 8 && signedArea(p.route) > 0, k);
    assert.ok(k === 'bassDark' || p.body.every((q) => pointInPoly(q, p.route)), k); assert.ok(!runChecks(d, g).some((f) => f.level === 'error'), k);
    if (!['bassP', 'bassP51', 'bassJ5Bridge', 'bassMM', 'bassP5'].includes(k)) continue;
    const slices = buildLayers(d, g).volume, cad = buildBodySolid(rc, oc, d, g, { expectVolume: slices });
    assert.equal(cad.valid, true); near(cad.volume / slices, 1, 0.001, k);
  }
});

test('every pot, switch and jack fits a plate over the rout that follows it, and has its hole', () => {
  for (const k of Object.keys(PART_TYPES)) {
    const d0 = defaultDesign(), plate = makePlate('p', { x: 60, y: -40, w: 70, h: 90, r: 5, thickness: 2.5, screws: { n: 0, inset: 5, d: 3 } });
    const d = { ...d0, controls: [makePart('c', k, 60, -40, { mount: 'p' })], plates: [plate], cavities: [defaultFollow('p', 'cv', 'Control cavity', 44.45)] }, g = derive(d), f = partFits(d, g)[0], o = g.plates[0];
    assert.ok(f.gap > 1.4 && f.under > 1.3, `${k}: ${f.gap} beside, ${f.under} under`);
    assert.ok(PART_TYPES[k].slot ? o.open.length === 1 && o.holes.length === 2 : o.holes.length === 1, `${k}: its hole is in the plate`);
  }
});

test('the published sizes of the switches and pots', () => {
  const t = PART_TYPES;
  near(t.potPushPull.depth, 25.4, 1e-9, 'CTS push-pull'); near(t.potLong.bush, 19.05, 1e-9, 'long threads'); near(t.blade3.gap, 41.275, 1e-9, 'lever switch screws');
  near(t.toggleTall.depth, 38.1, 1e-9, 'tall toggle'); near(t.slide3.gap, 1.40625 * IN, 1e-9, 'slide switch screws'); near(t.slide2.l, 1.375 * IN, 1e-9, 'slide switch');
});
