// The carved top as a CAD solid: sound, and the same volume as the slices (export/step.js, carveTop).
import test from 'node:test';
import assert from 'node:assert/strict';
import * as rc from 'replicad';
import start from 'replicad-opencascadejs';
import { defaultDesign, normalizeDesign, STARTERS } from '../src/model/design.js';
import { derive } from '../src/model/derive.js';
import { buildLayers } from '../src/model/solid.js';
import { buildBodySolid } from '../src/export/step.js';
const oc = await start(); rc.setOC(oc);
// (a hard pull beside the neck pocket's corner once left the rim's edge ragged, and the engine refused the body)
const HARD = [{ x: 6.4, y: 219.66, t: 0.6853 }, { x: -122.13, y: 61.51, t: 0.8422 }, { x: -21.25, y: 242.52, t: 0.24755 }];
for (const [key, carve, pockets, bind] of [['doublecut', {}, false], ['doublecut', { pulls: HARD }, false], ['tstyle', { dip: 1.2 }, false, true], ['jstyle', {}, false], ['blank', {}, true]]) test(`carved top as a solid: ${key}${carve.pulls ? ', pulled hard' : carve.dip ? ', dipped, with binding' : pockets ? ', with its pockets' : ''}`, () => {
  let d = defaultDesign(); d.outline = STARTERS[key].outline; d.body.carve = { on: true, ...carve }; if (bind) d.body.binding.on = true; d = normalizeDesign(d);
  const g = derive(d, { tol: 0.005 }), want = buildLayers(d, pockets ? g : { ...g, cuts: [], holes: [] }).volume, got = buildBodySolid(rc, oc, d, g, { pockets, roundovers: true, expectVolume: want });
  const v = got.volume ?? rc.measureVolume(got.solid || got.shape); assert.ok(Math.abs(v / want - 1) < 0.0013, `${((v / want - 1) * 100).toFixed(3)}%`);
});
