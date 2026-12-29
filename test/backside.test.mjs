// The bevels on the back of the body, the contour of the neck heel and the neck screws' washers. The back is bevelled with
// the top's own code (src/model/backside.js), so the tests here are about what turning it over could get wrong, and
// about the two solids agreeing. Run with: node --test test/backside.test.mjs
import { test, before } from 'node:test';
import assert from 'node:assert/strict';
import * as rc from 'replicad';
import start from 'replicad-opencascadejs';
import { defaultDesign, normalizeDesign, seatOnPocket, makeBridge, STARTERS } from '../src/model/design.js';
import { derive } from '../src/model/derive.js';
import { buildLayers } from '../src/model/solid.js';
import { buildBodyMesh, meshVolume } from '../src/model/mesh.js';
import { makeSection, cutaways } from '../src/model/bevelsections.js';
import { newHeel } from '../src/model/heel.js';
import { outlinesOf } from '../src/model/shaping.js';
import { WASHERS } from '../src/data/washers.js';
import { SOURCES } from '../src/data/sources.js';
import { expandOutline } from '../src/core/path.js';
import { pointInPoly } from '../src/core/poly.js';
import { buildBodySolid } from '../src/export/step.js';
import { buildCncVectors } from '../src/export/cnc.js';
import { buildTemplates } from '../src/model/templates.js';
import { runChecks } from '../src/model/checks.js';

let oc;
before(async () => { oc = await start(); rc.setOC(oc); });
const body = (key, patch = {}) => { const d = defaultDesign(); d.outline = seatOnPocket(JSON.parse(JSON.stringify(STARTERS[key].outline)), d.neck); d.pickups = []; d.cavities = []; d.controls = []; d.bridge = makeBridge('none'); d.body = { ...d.body, ...patch }; return d; };
const withHeel = (key, patch = {}) => { const d = body(key); d.body.heel = { ...newHeel(), drop: 12, ...patch }; d.neck.washers.on = true; return d; };
const agree = (d, least = 1) => { const g = derive(d, { tol: 0.005 }), s = buildLayers(d, g), cad = buildBodySolid(rc, oc, d, g, { expectVolume: s.volume }); assert.equal(cad.valid, true); const off = Math.abs(cad.volume / s.volume - 1) * 100; assert.ok(off < 0.1, `${off.toFixed(4)}% apart`); return { g, s, cad }; };

test('a bevel on the back takes exactly what the same bevel takes off the top, from the other face', () => {
  const eb = { on: true, width: 16, drop: 9, roll: 0.5, line: null }, square = { roundTopOn: false, roundBackOn: false };
  const top = body('doublecut', { ...square, edgeBevel: eb }), back = body('doublecut', { ...square, backBevel: eb });
  for (const d of [top, back]) d.neck.pocketDepth = 0.01;
  const a = buildLayers(top, derive(top)), b = buildLayers(back, derive(back)), T = top.body.thickness;
  assert.ok(Math.abs(a.volume / b.volume - 1) < 1e-4, `${a.volume} ${b.volume}`);
  assert.ok(Math.abs(a.center.z + b.center.z - T) < 0.01, 'one is the other turned over');
  assert.ok(Math.abs(a.center.x - b.center.x) < 0.01, 'and not mirrored left to right');
  const m = buildBodyMesh(b, derive(back).outline); assert.ok(Math.abs(meshVolume(m) / b.volume - 1) < 1e-3, 'the picture is a closed body of the same size');
  let down = 0, up = 0; for (let i = 0; i < m.normals.length; i += 3) if (Math.abs(m.normals[i + 2]) > 0.05 && Math.abs(m.normals[i + 2]) < 0.95) { if (m.normals[i + 2] < 0) down++; else up++; }
  assert.ok(down > 1000 && up < down * 0.01, `the sloped faces are lit as facing the back: ${down} down, ${up} up`);
});

test('the back’s sections stay on the back, and older files open with none', () => {
  const d = body('doublecut'), g = derive(d), c = cutaways(expandOutline(d.outline), g.neckHalf(g.heelY + 38), g.heelY);
  d.body.bevelSections = [makeSection('a', 'Top', c.treble.a, c.treble.b, { join: 'own', side: 'top' }), makeSection('b', 'Back', c.treble.a, c.treble.b, { join: 'own', side: 'back', drop: 9 })];
  const r = derive(normalizeDesign(JSON.parse(JSON.stringify(d))));
  assert.deepEqual([r.bevelParts.map((p) => p.id), r.backParts.map((p) => p.id)], [['a'], ['b']]);
  const old = JSON.parse(JSON.stringify(d)); delete old.body.backBevel; delete old.neck.washers; for (const s of old.body.bevelSections) delete s.side;
  const n = normalizeDesign(old); assert.equal(n.body.backBevel.on, false); assert.equal(n.neck.washers.on, false); assert.ok(n.body.bevelSections.every((s) => s.side === 'top'));
  assert.equal(derive(n).washers.length, 0);
});

test('the back bevel’s line can be reshaped and pushed by a drafting curve like the top’s', () => {
  const d = body('doublecut', { backBevel: { on: true, width: 14, drop: 6, roll: 0, line: null } }), t = outlinesOf(d, derive(d)).find((q) => q.key === 'back');
  assert.ok(t && t.id === 'back' && t.of === 'bevel'); const e = t.put(d, t.nodes.map((n) => ({ ...n, y: n.y + 1 })));
  assert.ok(e.body.backBevel.line && !e.body.edgeBevel.line); const g = derive(e); assert.ok(g.backEdge.drawn && !g.backEdge.lost && !g.backEdge.crosses);
});

for (const key of Object.keys(STARTERS)) test(`CAD against slices: ${key}, its heel shaped, with washers`, () => {
  const { g } = agree(withHeel(key)), e = g.backParts[0]; assert.ok(e.heel && !e.lost && !e.crosses && e.deepest === 12);
});
test('CAD against slices: bevels on both edges with sections on both, a heel and the washers', () => {
  const d = withHeel('doublecut', { drop: 14 }), g = derive(d), c = cutaways(expandOutline(d.outline), g.neckHalf(g.heelY + 38), g.heelY);
  d.body.edgeBevel = { ...d.body.edgeBevel, on: true, width: 14, drop: 6, roll: 0.3 }; d.body.backBevel = { ...d.body.backBevel, on: true, width: 12, drop: 5, roll: 0.3 };
  d.body.bevelSections.push(makeSection('t', 'Treble cutaway', c.treble.a, c.treble.b, { join: 'own', side: 'top', drop: 12 }), makeSection('u', 'Bass cutaway, back', c.bass.a, c.bass.b, { side: 'back', drop: 11 }));
  const { g: r } = agree(d); assert.equal(r.backEdge.views.length, 1); assert.equal(r.bevelParts.length, 1); assert.equal(r.backParts.length, 1);
});

test('each washer sits a full washer deep in the lowest wood around it, whatever the heel’s height there', () => {
  const d = withHeel('jstyle'), g = derive(d, { tol: 0.005 }), T = d.body.thickness;
  assert.equal(g.washers.length, 4); const floors = g.washers.map((w) => w.floor); assert.ok(Math.max(...floors) - Math.min(...floors) > 5, `different heights: ${floors.map((v) => v.toFixed(1))}`);
  // against the slices: at the height of the recess's mouth no wood is left standing lower round its rim
  const plain = JSON.parse(JSON.stringify(d)); plain.neck.washers.on = false; const s = buildLayers(plain, derive(plain, { tol: 0.005 }));
  const surface = (x, y) => { const L = s.layers.find((q) => q.region.some((e) => pointInPoly({ x, y }, e.outer) && !e.holes.some((h) => pointInPoly({ x, y }, h)))); return L ? L.z0 : T; };
  for (const w of g.washers) {
    const rim = Array.from({ length: 24 }, (_, k) => surface(w.x + (w.d / 2) * Math.cos(((k + 0.3) * Math.PI) / 12), w.y + (w.d / 2) * Math.sin(((k + 0.3) * Math.PI) / 12)));
    assert.ok(Math.abs(Math.max(...rim) + d.neck.washers.depth - w.floor) < 0.6, `recess ${w.floor.toFixed(2)}, wood at its rim ${Math.max(...rim).toFixed(2)}`); // (the slices step by up to 0.4 mm)
    assert.ok(Math.abs(w.wood - (T - d.neck.pocketDepth - w.floor)) < 1e-9);
  }
  const holes = g.holes.filter((h) => h.kind === 'washer'); assert.deepEqual(holes.map((h) => h.depth), floors);
});

test('a screw can be moved, its hole and its washer with it; the files name every recess with its depth', () => {
  const d = withHeel('doublecut'); d.neck.washers.spots[3] = { x: -6, y: -8, extra: 1 }; const g = derive(d), h = derive(withHeel('doublecut')).washers[3], w = g.washers[3];
  assert.ok(Math.abs(w.x - h.x + 6) < 1e-9 && Math.abs(w.y - h.y + 8) < 1e-9); const s = g.holes.find((q) => q.id === 'neckscrew3'); assert.deepEqual([s.x, s.y], [w.x, w.y]);
  const back = buildCncVectors(d, g).files.find((f) => f.side === 'back'), names = back.layers.map((l) => l.name);
  assert.ok(names.some((n) => /^BACK_NECK_HEEL_CONTOUR_AREA_UP_TO_12\.00MM_DEEP/.test(n)), names.join(' '));
  for (const q of g.washers) assert.ok(names.includes(`BACK_NECK_SCREW_WASHER_RECESS_15.88MM_HOLE_${q.floor.toFixed(2)}MM_DEEP`), names.join(' '));
  const sheet = buildTemplates(d, g).sheets.find((q) => q.features.join(' ').includes('washer recess')); assert.ok(sheet && sheet.id === 'outline', 'they are on the outline template, with nothing else to rout in the back');
  const apart = structuredClone(d); apart.tooling.marks = 'two'; assert.ok(buildTemplates(apart, derive(apart)).sheets.some((q) => q.id === 'back'), 'or on a back template, apart'); assert.ok(sheet.features.join(' ').includes('washer recess'), 'it names the recesses');
});

test('the checks name a heel cut too deep, a screw too long and a washer off the neck', () => {
  const said = (d) => runChecks(d, derive(d)).filter((f) => f.level === 'warn').map((f) => f.title).join(' | ');
  assert.ok(!/washer|neck screw|carved back/i.test(said(withHeel('doublecut'))), said(withHeel('doublecut')));
  assert.match(said(withHeel('blank', { drop: 27 })), /wood between the neck pocket and the carved back|breaks into the neck pocket/);
  const long = withHeel('doublecut'); long.neck.washers.len = 45; assert.match(said(long), /on the treble side toward the nut is too long/);
  const off = withHeel('doublecut'); off.neck.washers.spots[1].x = 30; assert.match(said(off), /misses the neck/);
  assert.match(said(withHeel('tstyle')), /toward the nut runs off the edge of the body/); assert.match(said(withHeel('jstyle')), /toward the nut comes within/);
  const both = body('blank', { edgeBevel: { on: true, width: 30, drop: 24, roll: 0 }, backBevel: { on: true, width: 30, drop: 24, roll: 0 } }); assert.match(said(both), /top and back bevels meet/);
});

test('every washer has a basis, and a published one its source', () => {
  for (const w of Object.values(WASHERS)) assert.ok(w.basis === 'assumed' || (w.basis === 'published' && SOURCES[w.source]), w.label);
});
