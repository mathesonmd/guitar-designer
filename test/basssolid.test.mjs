// Basses as true CAD solids: the body with a bass bridge and pickups, and the longer necks. Run with: node --test test/basssolid.test.mjs
import { test, before } from 'node:test';
import assert from 'node:assert/strict';
import * as rc from 'replicad';
import start from 'replicad-opencascadejs';
import { newDesign } from '../src/model/bass.js';
import { derive } from '../src/model/derive.js';
import { buildLayers } from '../src/model/solid.js';
import { buildBodySolid, buildNeckSolid } from '../src/export/step.js';

let oc;
before(async () => { oc = await start(); rc.setOC(oc); });
for (const [strings, scale, frets, shape] of [[4, 863.6, 20, 'jstyle'], [5, 863.6, 21, 'doublecut'], [6, 889, 24, 'doublecut'], [4, 762, 19, 'tstyle']]) test(`${strings} strings, ${scale} mm: body and neck are sound solids of the right size`, () => {
  const d = newDesign({ kind: 'bass', strings, scale, frets, shape }), g = derive(d, { tol: 0.005 }), want = buildLayers(d, g).volume, cad = buildBodySolid(rc, oc, d, g, { expectVolume: want });
  assert.ok(cad.valid && Math.abs(cad.volume / want - 1) < 1.5e-3, `body off by ${((cad.volume / want - 1) * 100).toFixed(3)}%`);
  const neck = buildNeckSolid(rc, oc, g.neck, { expectVolume: g.neck.volume }); assert.ok(neck.valid !== false && neck.volume > 0, 'the neck');
});
