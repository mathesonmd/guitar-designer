// The flush cover's recess in the CAD solid: held against the sliced solid, with no hole in the STL. (Its own file for the
// reason given in test/pocket.test.mjs.)
import { test, before } from 'node:test';
import assert from 'node:assert/strict';
import * as rc from 'replicad';
import start from 'replicad-opencascadejs';
import { defaultDesign, STARTERS, seatOnPocket } from '../src/model/design.js';
import { derive } from '../src/model/derive.js';
import { buildLayers } from '../src/model/solid.js';
import { buildBodySolid, toSTL } from '../src/export/step.js';
import { defaultFollow } from '../src/model/controls.js';

let oc;
before(async () => { oc = await start(); rc.setOC(oc); });
const gaps = (shape) => {
  const { data, triangles } = toSTL(shape), view = new DataView(data.buffer), edges = new Map();
  for (let i = 0; i < triangles; i++) {
    const o = 84 + i * 50, P = [0, 1, 2].map((k) => [0, 4, 8].map((j) => view.getFloat32(o + 12 + k * 12 + j, true)).join(','));
    for (const [p, q] of [[P[0], P[1]], [P[1], P[2]], [P[2], P[0]]]) { const b = q + '>' + p, k = p + '>' + q; if (edges.get(b) > 0) { if (edges.get(b) === 1) edges.delete(b); else edges.set(b, edges.get(b) - 1); } else edges.set(k, (edges.get(k) || 0) + 1); }
  }
  return edges.size;
};
const WAYS = [
  { hold: 'screws', pilotDeep: 10 }, { hold: 'screws', n: 7, pilotDeep: 0 }, { hold: 'magnets' }, { hold: 'magnets', open: 'tip' }, { hold: 'magnets', open: 'tip', tipStep: true, n: 2 },
  { hold: 'magnets', open: 'tip', end: 'up', tipDrop: 4, tipLong: 12 }, { hold: 'magnets', open: 'tip', end: 'in' }, { hold: 'magnets', open: 'notch' }, { hold: 'magnets', open: 'notch', end: 'out', n: 6 }, { hold: 'magnets', open: 'hole', mate: true }, { hold: 'none', open: 'tip' },
];
const sound = (d, name) => {
  const g = derive(d, { tol: 0.005 }), s = buildLayers(d, g), cad = buildBodySolid(rc, oc, d, g, { expectVolume: s.volume }), off = Math.abs(cad.volume / s.volume - 1) * 100;
  assert.equal(cad.valid, true, name); assert.ok(off < 0.1, `${name}: volume differs by ${off.toFixed(3)}%`); assert.equal(gaps(cad.shape), 0, `${name}: a hole in the STL`);
  return cad.volume;
};
const KINDS = Object.keys(STARTERS);
KINDS.forEach((kind, k) => test(`a flush cover is cut the same in both solids: ${kind}`, () => {
  const vols = [];
  WAYS.forEach((lid, i) => { // every way on one body or another, and an end to press on all of them
    if (i % KINDS.length !== k && !(lid.open === 'tip' && !lid.end)) return;
    const d = defaultDesign(), rect = d.cavities[0]; d.outline = seatOnPocket(JSON.parse(JSON.stringify(STARTERS[kind].outline)), d.neck);
    const base = i % 2 ? { ...rect, ...defaultFollow(null, rect.id, rect.name, d.body.thickness), depth: rect.depth } : { ...rect, x: rect.x - 14 };
    d.cavities[0] = { ...base, cover: true, lid: { ...rect.lid, magD: 6, magT: 3, ...lid } };
    vols.push(sound(d, `${kind} ${JSON.stringify(lid)}`));
  });
  assert.equal(new Set(vols.map((v) => v.toFixed(0))).size, vols.length, 'each way takes different wood away');
}));
