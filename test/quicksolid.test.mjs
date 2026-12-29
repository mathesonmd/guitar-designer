// The quick start's designs as CAD solids: necks of other scales and fret counts, and the routs the answers bring.
import test, { before } from 'node:test';
import assert from 'node:assert/strict';
import * as rc from 'replicad';
import start from 'replicad-opencascadejs';
import { quickDesign } from '../src/model/quickstart.js';
import { derive } from '../src/model/derive.js';
import { buildLayers } from '../src/model/solid.js';
import { buildBodySolid, buildNeckSolid } from '../src/export/step.js';

let oc;
before(async () => { oc = await start(); rc.setOC(oc); });
const TRY = [{ shape: 'doublecut', head: 'none' }, { shape: 'jstyle', head: 'none', strings: 8, short: false, bridge: 'headless8' }, { shape: 'tstyle', strings: 7 }, { shape: 'tstyle' }, { shape: 'jstyle', scale: 609.6, frets: 22, bridge: 'jazzmaster' }, { shape: 'doublecut', scale: 628.65, frets: 24, rout: 'guard', pots: 3, sw: 'blade', arm: true, belly: true, head: 'flat', tuners: '6' }, { shape: 'blank', scale: 685.8, frets: 24, pots: 4, bridge: 'none' }]; // (no stud holes on the last: with no depth typed they are left out of the CAD solid)
for (const o of TRY) test(`${JSON.stringify(o)}: body and neck are sound solids of the right size`, () => {
  const d = quickDesign(o), g = derive(d, { tol: 0.005 }), want = buildLayers(d, g).volume, cad = buildBodySolid(rc, oc, d, g, { expectVolume: want });
  assert.ok(cad.valid && Math.abs(cad.volume / want - 1) < 1.5e-3, `body off by ${((cad.volume / want - 1) * 100).toFixed(3)}%`);
  const neck = buildNeckSolid(rc, oc, g.neck, { expectVolume: g.neck.volume }); assert.ok(neck.valid !== false && neck.volume > 0, 'the neck');
});
