// The semi-hollow body as CAD solids: in one piece, and its core and its top on their own (export/step.js).
import test from 'node:test';
import assert from 'node:assert/strict';
import * as rc from 'replicad';
import start from 'replicad-opencascadejs';
import { defaultDesign, normalizeDesign, STARTERS } from '../src/model/design.js';
import { derive } from '../src/model/derive.js';
import { buildLayers, partVolume } from '../src/model/solid.js';
import { buildBodySolid } from '../src/export/step.js';
import { setHollow, startFhole } from '../src/model/hollow.js';
const oc = await start(); rc.setOC(oc);
for (const [key, carved, part, bevel] of [['tstyle', false, null], ['blank', true, null], ['doublecut', false, 'core'], ['doublecut', false, 'top'], ['blank', true, 'core'], ['blank', true, 'top'], ['doublecut', false, null, true], ['jstyle', false, 'top', true]]) test(`semi-hollow ${key}, ${carved ? 'carved' : 'flat'}${bevel ? ', beveled front and back' : ''}: ${part || 'whole'}`, () => {
  let d = defaultDesign(); d.outline = STARTERS[key].outline; d.body.carve.on = carved; if (bevel) for (const k of ['edgeBevel', 'backBevel']) d.body[k].on = true; d = normalizeDesign(setHollow(d, { on: true })); d = { ...d, fholes: [startFhole(d, derive(d, { tol: 0.01 }), 'f1')] };
  const g = derive(d, { tol: 0.005 }), L = buildLayers(d, { ...g, holes: g.holes.filter((h) => h.side === 'through' || h.depth > 0) }), want = part ? partVolume(L, part, g.hollow.ceiling) : L.volume, got = buildBodySolid(rc, oc, d, g, { expectVolume: want, part });
  assert.ok(got.valid); assert.ok(Math.abs(got.volume / want - 1) < 0.0015, `${((got.volume / want - 1) * 100).toFixed(3)}%`);
  const b = got.shape.boundingBox.bounds; if (part === 'core') assert.ok(Math.abs(b[1][2] - g.hollow.ceiling) < 0.01); if (part === 'top') assert.ok(Math.abs(b[0][2] - g.hollow.ceiling) < 0.01);
});
