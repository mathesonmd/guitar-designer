// The bevel's inner line drawn as a line of its own (src/model/bevelline.js): points that move freely, corners,
// added and removed points, points seated on the body's edge. Both solids have to agree on every one of them.
import { test, before } from 'node:test';
import assert from 'node:assert/strict';
import * as rc from 'replicad';
import start from 'replicad-opencascadejs';
import { defaultDesign, STARTERS, normalizeDesign } from '../src/model/design.js';
import { derive } from '../src/model/derive.js';
import { drawnLine } from '../src/model/bevelline.js';
import { buildLayers } from '../src/model/solid.js';
import { buildBodySolid } from '../src/export/step.js';
import { insertNode, removeNode, expandOutline } from '../src/core/path.js';
import { distToPoly, pointInPoly } from '../src/core/poly.js';

let oc;
before(async () => { oc = await start(); rc.setOC(oc); });
const body = (key, eb = {}, fn) => {
  const d = defaultDesign(); d.pickups = []; d.controls = []; d.cavities = []; d.bridge.type = 'none';
  if (key) d.outline = JSON.parse(JSON.stringify(STARTERS[key].outline));
  d.body.edgeBevel = { ...d.body.edgeBevel, on: true, width: 15, drop: 6, ...eb };
  if (fn) fn(d);
  return d;
};
const own = (d, fn) => { const line = drawnLine(d, derive(d, { tol: 0.02 }).bevelEdge); if (fn) fn(line.nodes, line); return { ...d, body: { ...d.body, edgeBevel: { ...d.body.edgeBevel, line } } }; };
const lowest = (nodes) => nodes.reduce((b, q, i) => (q.y < nodes[b].y ? i : b), 0);
const wrap = (n, i) => n[((i % n.length) + n.length) % n.length];

test('turned into a line to reshape, the bevel stays where it was', () => {
  for (const key of Object.keys(STARTERS)) {
    const d = body(key), was = derive(d, { tol: 0.02 }).bevelEdge, now = derive(own(d), { tol: 0.02 }).bevelEdge;
    assert.ok(now.drawn && !now.lost && !now.crosses, key);
    // (at the neck pocket's corners the old line cut across in its own way, so the pocket is left out of this)
    const heel = derive(d).heelY - 30, off = now.innerPoly.filter((p) => p.y < heel).map((p) => distToPoly(p, was.innerPoly).d);
    assert.ok(Math.max(...off) < 1.5, `${key}: moved by up to ${Math.max(...off).toFixed(2)} mm`);
  }
});

test('partners run in order round both curves, and every point of the line is one of them', () => {
  for (const key of Object.keys(STARTERS)) {
    const d = own(body(key), (n) => { n[2].k = 'c'; n[2].ox *= 0.4; wrap(n, 5).y -= 3; }), g = derive(d, { tol: 0.02 }), e = g.bevelEdge;
    assert.equal(e.outer.length, e.inner.length);
    for (const p of expandOutline(d.body.edgeBevel.line)) assert.ok(Math.min(...e.inner.map((q) => Math.hypot(p.x - q.x, p.y - q.y))) < 0.01 || !pointInPoly(p, g.outline), key);
    for (const p of expandOutline(d.outline)) assert.ok(Math.min(...e.outer.map((q) => Math.hypot(p.x - q.x, p.y - q.y))) < 1e-6, `${key}: the outline keeps its own points`);
    e.outer.forEach((p, i) => { const q = e.outer[(i + 1) % e.outer.length]; assert.ok(Math.hypot(p.x - q.x, p.y - q.y) > 0.05); });
  }
});

test('a point on the body’s edge takes the bevel to nothing, and so does the stretch between two of them', () => {
  const d = own(body(null), (n) => { const i = lowest(n); n[i].seat = true; n[i + 1].seat = true; }), g = derive(d, { tol: 0.02 }), e = g.bevelEdge;
  const none = e.outer.filter((_, i) => e.widths[i] === 0);
  assert.ok(none.length > 4); assert.ok(e.depths.every((v, i) => e.widths[i] > 0 || v === 0));
  for (const p of e.innerPoly) assert.ok(pointInPoly(p, g.outline) || distToPoly(p, g.outline).d < 0.1, 'the line never leaves the body');
  assert.equal(normalizeDesign(JSON.parse(JSON.stringify(d))).body.edgeBevel.line.nodes.filter((q) => q.seat).length, 2, 'and it is saved');
});

test('a line that folds back on itself is named, not built', () => {
  const d = own(body(null), (n) => { const a = n[2], b = n[5]; [a.x, a.y, b.x, b.y] = [b.x, b.y, a.x, a.y]; }), e = derive(d, { tol: 0.02 }).bevelEdge;
  assert.ok(e.lost || e.crosses);
});

const CASES = {
  'as it was': [null, {}, null],
  'one point pulled in, one a corner': [null, {}, (n) => { const i = lowest(n); n[i].y += 30; const q = n[i + 1]; q.k = 'c'; q.ox *= 0.3; q.oy *= 0.3; q.ix *= 1.2; q.iy *= 1.2; }],
  'points added and removed': [null, {}, (n, line) => { const a = insertNode(line.nodes, 5, 0.5, true); a.nodes[a.index].x += a.nodes[a.index].x > 0 ? -9 : 9; line.nodes = removeNode(a.nodes, a.index + 2); }],
  'nothing along one side': [null, {}, (n) => { const i = lowest(n); for (const j of [i, i + 1, i + 2]) n[j % n.length].seat = true; }],
  'its own depth at a point': [null, {}, (n) => { n[lowest(n)].bd = 14; }],
  'rolled, and reshaped': [null, { roll: 1 }, (n) => { const i = lowest(n); n[i].y += 20; }],
  'rolled, nothing along one side': [null, { roll: 0.6 }, (n) => { const i = lowest(n); for (const j of [i, i + 1]) n[j % n.length].seat = true; }],
  'T-style': ['tstyle', {}, (n) => { n[lowest(n)].y += 15; }],
  'J-style': ['jstyle', { roll: 0.5 }, (n) => { n[lowest(n)].y += 15; }],
  'mirrored blank': ['blank', {}, (n) => { n[1].x += 12; }],
};
for (const [name, [key, eb, fn]] of Object.entries(CASES)) test(`both solids agree: ${name}`, () => {
  const d = own(body(key, eb), fn), g = derive(d, { tol: 0.005 }), slices = buildLayers(d, g).volume, cad = buildBodySolid(rc, oc, d, g, { expectVolume: slices });
  assert.ok(g.bevelEdge.drawn); assert.equal(cad.valid, true);
  assert.ok(Math.abs(cad.volume / slices - 1) < 0.0005, `volume differs by ${(Math.abs(cad.volume / slices - 1) * 100).toFixed(4)}%${cad.bevelStrips ? ' (in strips)' : ''}`);
  // the bevel really is there: compared with the same body without it
  const { edgeBevel, ...rest } = d.body, plain = { ...d, body: { ...rest, edgeBevel: { ...edgeBevel, on: false } } };
  assert.ok(buildLayers(plain, derive(plain, { tol: 0.005 })).volume - slices > 2000);
});
