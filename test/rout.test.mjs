// Routs in the top for parts on a plate, and wiring channels that cross them, in the CAD solid: held against the
// sliced solid, with no hole in the STL. (Its own file for the reason given in test/pocket.test.mjs.)
import { test, before } from 'node:test';
import assert from 'node:assert/strict';
import * as rc from 'replicad';
import start from 'replicad-opencascadejs';
import { defaultDesign, newId } from '../src/model/design.js';
import { derive } from '../src/model/derive.js';
import { buildLayers } from '../src/model/solid.js';
import { buildBodySolid, toSTL } from '../src/export/step.js';
import { tStylePlate, defaultFollow, makeChannel, plateAround, makePart, pointsFor, withGuard, startingGuard } from '../src/model/controls.js';
import { cavityUnder, cavityPoints } from '../src/model/underplate.js';
import { bbox } from '../src/core/poly.js';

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
const sound = (d, name) => {
  const g = derive(d, { tol: 0.005 }), s = buildLayers(d, g), cad = buildBodySolid(rc, oc, d, g, { expectVolume: s.volume }), off = Math.abs(cad.volume / s.volume - 1) * 100;
  assert.equal(cad.valid, true, name); assert.ok(off < 0.1, `${name}: volume differs by ${off.toFixed(3)}%`); assert.equal(gaps(cad.shape), 0, `${name}: a hole in the STL`);
};
const mid = (p) => ({ x: p.x, y: p.y });

test('a T-style plate’s rout, joined to the pickups by a routed channel', () => {
  const d = defaultDesign(), t = tStylePlate(newId, 92, -40), P = d.pickups;
  sound({ ...d, plates: [t.plate], controls: t.parts, cavities: [defaultFollow(t.plate.id, 'cv', 'Control cavity', d.body.thickness)], channels: [{ ...makeChannel('c1', { x: 92, y: 10 }, mid(P[P.length - 1])), depth: 20 }, makeChannel('c2', mid(P[0]), mid(P[P.length - 1]))] }, 'T-style');
});
test('a pickguard’s rout turned into drawn points, with a bent channel as deep as the pickup cavity', () => {
  const d = defaultDesign(), p = plateAround(d, 'pg'), base = { ...d, plates: [p], controls: d.controls.map((c) => ({ ...c, mount: 'pg' })), cavities: [defaultFollow('pg', 'cv', 'Control cavity', d.body.thickness)] }, poly = derive(base).cavities[0].poly, b = bbox(poly), P = d.pickups;
  sound({ ...base, cavities: [{ ...base.cavities[0], shape: 'free', x: b.cx, y: b.cy, depth: 26, outline: pointsFor(poly, b.cx, b.cy) }], channels: [{ ...makeChannel('c1', { x: b.cx, y: b.cy }, mid(P[0])), depth: derive(d).cuts.find((c) => c.kind === 'pickup').depth, pts: [{ x: b.cx, y: b.cy }, { x: 60, y: 40 }, mid(P[0])] }] }, 'pickguard');
});
test('a blade switch mounted in the wood, and a back channel out of the back cavity', () => {
  const d = defaultDesign(), c = d.cavities[0];
  sound({ ...d, controls: [makePart('b', 'blade', c.x, c.y)], channels: [{ ...makeChannel('c1', mid(c), { x: c.x - 50, y: c.y + 30 }, 'back'), depth: 25 }] }, 'blade in wood');
});
test('a cavity that fits under a plate, with its wood at the screws, is the same in both solids', () => {
  const newOne = (p) => newId(p), d0 = defaultDesign(), t = tStylePlate(newOne, 92, -40), tele = { ...d0, controls: t.parts, plates: [t.plate], cavities: [] };
  const guard = withGuard(d0, startingGuard(d0, 'singleSmall', 'guard'), newOne), points = (r) => { const g = derive(r.design); return { ...r.design, cavities: r.design.cavities.map((c) => (c.id === r.id ? { ...c, ...cavityPoints(r.design, g, c), depth: g.cavities.find((v) => v.id === c.id).depth } : c)) }; };
  for (const [name, r] of [['control plate', cavityUnder(tele, t.plate.id, newOne)], ['pickguard', cavityUnder(guard, 'guard', newOne)]]) for (const [how, d] of [['filled', r.design], ['as points', points(r)]]) sound(d, `${name}, ${how}`);
});
