// The shaped heel as a CAD solid, held against the sliced one. In a file of its own because each file starts a fresh 3D
// engine, which gives out after a few dozen builds. Run with: node --test test/heelsolid.test.mjs
import { test, before } from 'node:test';
import assert from 'node:assert/strict';
import * as rc from 'replicad';
import start from 'replicad-opencascadejs';
import { defaultDesign, seatOnPocket, STARTERS } from '../src/model/design.js';
import { derive } from '../src/model/derive.js';
import { buildLayers } from '../src/model/solid.js';
import { newHeel, setLobe, setRed, slideEnd, setYellow, buildHeel, SPOTS } from '../src/model/heel.js';
import { buildBodySolid } from '../src/export/step.js';

let oc; before(async () => { oc = await start(); rc.setOC(oc); });
let seed = 11; const r = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; }, off = (a) => (r() * 2 - 1) * a;
for (const key of Object.keys(STARTERS)) test(`CAD against slices: ${key}, its heel as it comes and dragged about, with washers and pockets`, () => {
  for (const lobe of [18, 0, 30]) {
    let d = defaultDesign(); d.outline = seatOnPocket(JSON.parse(JSON.stringify(STARTERS[key].outline)), d.neck); d.neck.washers.on = true; d.body.heel = newHeel(); if (lobe) d = setLobe(d, lobe);
    if (lobe !== 18) { const h = buildHeel(d); d = setRed(d, h.red.map((n, i) => (i === 1 ? { ...n, x: n.x + off(25), y: n.y + off(35) } : n))); d = slideEnd(d, 't', { x: h.ends.t.x + off(20), y: h.ends.t.y + off(20) }); for (const k of SPOTS) d = setYellow(d, k, { drop: 6 + r() * 16, cut: [r(), r() * 0.6, r(), r()] }); }
    const g = derive(d, { tol: 0.005 }), sl = buildLayers(d, g), cad = buildBodySolid(rc, oc, d, g, { expectVolume: sl.volume }), apart = Math.abs(cad.volume / sl.volume - 1) * 100;
    assert.ok(cad.valid && !cad.bevelStrips && apart < 0.1, `lobe ${lobe}: ${apart.toFixed(4)}% apart`);
  }
});
