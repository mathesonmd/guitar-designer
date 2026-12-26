// The heel's shapes as CAD solids, held against the sliced ones. In a file of its own because each file starts a fresh 3D
// engine, which gives out after a few dozen builds. Run with: node --test test/heelsolid.test.mjs
import { test, before } from 'node:test';
import assert from 'node:assert/strict';
import * as rc from 'replicad';
import start from 'replicad-opencascadejs';
import { defaultDesign, seatOnPocket, STARTERS } from '../src/model/design.js';
import { derive } from '../src/model/derive.js';
import { buildLayers } from '../src/model/solid.js';
import { heelShape, HEEL_KINDS } from '../src/model/heelshapes.js';
import { buildBodySolid } from '../src/export/step.js';

let oc; before(async () => { oc = await start(); rc.setOC(oc); });
for (const key of Object.keys(STARTERS)) test(`CAD against slices: every heel shape on ${key}, with its washers and pockets`, () => {
  let made = 0;
  for (const kind of HEEL_KINDS) {
    const d = defaultDesign(); d.outline = seatOnPocket(JSON.parse(JSON.stringify(STARTERS[key].outline)), d.neck); d.neck.washers.on = true;
    const s = heelShape(kind, d, derive(d)); if (!s) continue; d.body = { ...d.body, heelEnd: s.end, bevelSections: s.heel ? [s.heel] : [] };
    const g = derive(d, { tol: 0.005 }), sl = buildLayers(d, g), cad = buildBodySolid(rc, oc, d, g, { expectVolume: sl.volume }), off = Math.abs(cad.volume / sl.volume - 1) * 100;
    assert.ok(cad.valid && !cad.bevelStrips && off < 0.1, `${kind}: ${off.toFixed(4)}% apart`); made++;
  }
  assert.ok(made >= 3);
});

test('a heel end that turns too tightly for the roundover keeps its edge square, and the result says so', () => {
  const d = defaultDesign(), s = heelShape('round', d, derive(d)), n = s.end.line.nodes, by = [[0, 0], [-4, 1.6], [2.2, -2.1], [1.3, -4.1], [0, 0]]; d.body = { ...d.body, heelEnd: { ...s.end, line: { nodes: n.map((q, i) => ({ ...q, x: q.x + by[i][0], y: q.y + by[i][1] })) } } };
  const g = derive(d, { tol: 0.005 }), sl = buildLayers(d, g), cad = buildBodySolid(rc, oc, d, g, { expectVolume: sl.volume }); assert.ok(cad.valid && cad.squareHeel && Math.abs(cad.volume / sl.volume - 1) < 1e-3);
});
