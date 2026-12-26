// The heel's rounded end, its drawn cross-sections and the shapes to start from: everything but the CAD solid, which has its
// own file (heelsolid.test.mjs). Run with: node --test test/heelshape.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { defaultDesign, normalizeDesign, seatOnPocket, STARTERS } from '../src/model/design.js';
import { derive } from '../src/model/derive.js';
import { buildLayers } from '../src/model/solid.js';
import { buildBodyMesh, meshVolume } from '../src/model/mesh.js';
import { heelPatch } from '../src/model/heelpatch.js';
import { heelShape, HEEL_KINDS } from '../src/model/heelshapes.js';
import { cutShape, safeCut, rollAsCut, CUTS, LEAST_START } from '../src/model/profile.js';
import { bevelShape } from '../src/model/edgebevel.js';
import { heelOf } from '../src/model/heel.js';
import { outlinesOf } from '../src/model/shaping.js';
import { signedArea } from '../src/core/poly.js';
import { buildCncVectors } from '../src/export/cnc.js';
import { buildTemplates } from '../src/model/templates.js';
import { runChecks } from '../src/model/checks.js';
import { movePoint, addPoint, dropPoint, partNodes, depthOf, cutOf } from '../src/ui/heelEdit.js';

const starter = (key) => { const d = defaultDesign(); d.outline = seatOnPocket(JSON.parse(JSON.stringify(STARTERS[key].outline)), d.neck); d.neck.washers.on = true; return d; };
const shaped = (key, kind) => { const d = starter(key), s = heelShape(kind, d, derive(d)); return s && normalizeDesign(JSON.parse(JSON.stringify({ ...d, body: { ...d.body, heelEnd: s.end, bevelSections: s.heel ? [s.heel] : [] } }))); };
const area = (p) => Math.abs(signedArea(p));

test('a cross-section only ever gets deeper on the way out, whatever its two handles are set to', () => {
  let seed = 7; const R = () => { seed = (seed * 16807) % 2147483647; return (seed / 2147483647) * 1.6 - 0.3; };
  for (let k = 0; k < 400; k++) {
    const c = safeCut([R(), R(), R(), R()]); assert.deepEqual(safeCut(c), c, 'already safe'); let last = 0;
    assert.equal(cutShape(0, c), 0); assert.ok(Math.abs(cutShape(1, c) - 1) < 1e-9);
    for (let i = 1; i <= 50; i++) { const v = cutShape(i / 50, c); assert.ok(v >= last - 1e-9 && v <= 1 + 1e-9, `${c} at ${i}`); last = v; }
    assert.ok(cutShape(0.01, c) > 0, 'and leaves its line at a slope');
  }
});
test('the older rolled bevel is exactly one of these curves, so a design keeps its shape when it gets handles', () => {
  for (const roll of [0, 0.3, 0.6, 1]) for (let i = 0; i <= 20; i++) assert.ok(Math.abs(cutShape(i / 20, rollAsCut(roll)) - bevelShape(i / 20, roll * (1 - LEAST_START))) < 1e-6, `roll ${roll} at ${i / 20}`);
});
test('a heel given the curve of its roll takes the same wood', () => {
  const d = shaped('doublecut', 'slant'), S = d.body.bevelSections[0], vol = (sec) => { const e = { ...d, body: { ...d.body, bevelSections: [sec] } }; return buildLayers(e, derive(e, { tol: 0.05 })).volume; };
  const { cut, ...old } = S, plain = { ...old, roll: 0.6 }; assert.ok(Math.abs(vol({ ...plain, cut: rollAsCut(0.6) }) / vol(plain) - 1) < 2e-5);
});
test('the presets differ in the way their names say', () => {
  const at = (k) => cutShape(0.5, CUTS[k].cut); assert.ok(at('rounded') < 0.42 && at('hollow') > 0.7 && Math.abs(at('straight') - 0.5) < 1e-6);
  assert.ok(cutShape(0.2, CUTS.wave.cut) < 0.2 && cutShape(0.8, CUTS.wave.cut) > 0.8, 'an S is shallow first and deep last');
});

for (const key of Object.keys(STARTERS)) test(`every shape on ${key}: sound, smooth and with wood left under the pocket and the washers`, () => {
  for (const kind of HEEL_KINDS) {
    const d = shaped(key, kind); if (!d) { assert.ok(key === 'blank' && ['scoop', 'deep'].includes(kind), `${kind} needs a cutaway`); continue; }
    const g = derive(d, { tol: 0.05 }), solid = buildLayers(d, g), e = g.backParts[0]; assert.ok(!g.heelEndWhy);
    if (e) assert.ok(!e.lost && !e.crosses && Math.abs(e.deepest - Math.max(...e.askedDepth)) < 0.1, `${kind}: cut as deep as asked`);
    const m = buildBodyMesh(solid, g.outline, g.backOutline); assert.ok(Math.abs(meshVolume(m) / solid.volume - 1) < 2e-3, `${kind}: the picture is a closed body of the same size (${meshVolume(m)} ${solid.volume})`);
    const least = d.tooling.minWall > 0 ? d.tooling.minWall : 3; assert.ok(g.washers.every((w) => w.wood >= least), `${kind}: wood under the washers`);
    assert.ok(!runChecks(d, g, solid).some((c) => c.level === 'error' && c.ref === 'heel'), kind);
    if (['round', 'both', 'deep'].includes(kind)) { assert.ok(g.ledge > d.body.thickness - d.neck.pocketDepth && Math.abs(area(g.outline) - area(derive(starter(key), { tol: 0.05 }).outline)) < 1e-6, `${kind}: the front keeps its own outline`); assert.ok(g.wings.length > 0 || g.lobe.length > 0); }
    const p = heelPatch(d, g); assert.ok(p.positions.length > 3000 && p.positions.every(Number.isFinite), `${kind}: the quick picture for dragging`);
  }
});

test('a design without a rounded end is the body it always was', () => {
  const d = starter('doublecut'), g = derive(d); assert.ok(!d.body.heelEnd); assert.ok(!g.ledge && !g.heelEndWhy); assert.equal(area(g.backOutline), area(g.outline));
  const old = JSON.parse(JSON.stringify(d)); delete old.body.heelEnd; assert.ok(!normalizeDesign(old).body.heelEnd);
  const bad = JSON.parse(JSON.stringify(d)); bad.body.heelEnd = { on: true, line: { nodes: [{ x: 'a' }] } }; assert.doesNotThrow(() => derive(normalizeDesign(bad)));
});
test('a rounded end that cannot be cut is said so, and the body is left whole', () => {
  const d = shaped('doublecut', 'round'), n = d.body.heelEnd.line.nodes, put = (nodes) => ({ ...d, body: { ...d.body, heelEnd: { ...d.body.heelEnd, line: { nodes } } } }), why = (nodes) => { const e = put(nodes), g = derive(e); assert.equal(area(g.backOutline), area(g.outline)); assert.ok(runChecks(e, g, buildLayers(e, g)).some((c) => /rounded heel end cannot/.test(c.title))); return g.heelEndWhy; };
  assert.equal(why(n.map((p, i) => (i === 1 ? { ...p, x: -p.x } : i === 3 ? { ...p, x: -p.x } : p))), 'crosses');
  assert.equal(why(n.map((p, i) => (i === 2 ? { ...p, y: p.y + 160 } : p))), 'past');
});

test('dragging: points follow, ends keep to the edge, a new point changes nothing until it is moved', () => {
  let d = shaped('doublecut', 'both'); const before = derive(d, { tol: 0.05 }), vol = buildLayers(d, before).volume;
  const n = partNodes(d, 'line')[1], e = movePoint(d, 'line', 1, { x: n.x + 5, y: n.y - 6 }), m = partNodes(e, 'line')[1]; assert.ok(Math.abs(m.x - n.x - 5) < 0.02 && Math.abs(m.y - n.y + 6) < 0.02); assert.deepEqual(m.cut, n.cut, 'and keeps its cross-section');
  const r = addPoint(d, 'line', 1), a = partNodes(r.design, 'line'); assert.equal(a.length, partNodes(d, 'line').length + 1); assert.ok(a[r.index].bd > 0 && a[r.index].cut);
  const g = derive(r.design, { tol: 0.05 }); assert.ok(Math.abs(buildLayers(r.design, g).volume / vol - 1) < 2e-3, 'a point added leaves the shape close to what it was');
  assert.equal(partNodes(dropPoint(r.design, 'line', r.index), 'line').length, partNodes(d, 'line').length);
  const f = movePoint(d, 'end', 0, { x: 70, y: 235 }), q = partNodes(f, 'end')[0], away = Math.min(...before.outline.map((p) => Math.hypot(p.x - q.x, p.y - q.y))); assert.ok(away < 0.6, `the end stays on the edge: ${away}`); assert.ok(!derive(f).heelEndWhy);
  const sec = heelOf(d); assert.equal(depthOf(sec, sec.line.nodes[2]), sec.line.nodes[2].bd); assert.deepEqual(cutOf(sec, sec.line.nodes[1]), sec.line.nodes[1].cut);
});
test('the rounded end can be pushed by a drafting curve like every other drawn line', () => {
  const d = shaped('doublecut', 'round'), t = outlinesOf(d, derive(d)).find((q) => q.of === 'heelend'); assert.ok(t); const e = t.put(d, t.nodes.map((n, i) => (i === 2 ? { ...n, y: n.y - 3 } : n))); assert.equal(e.body.heelEnd.line.nodes[2].y, d.body.heelEnd.line.nodes[2].y - 3); assert.ok(!derive(e).heelEndWhy);
});

test('the files: the body’s blank holds the lobe, and each side names what is cut away there with its depth', () => {
  const d = shaped('doublecut', 'both'), g = derive(d, { tol: 0.005 }), v = buildCncVectors(d, g, { units: 'mm' }), names = (f) => f.layers.map((l) => l.name);
  const all = v.files.flatMap(names); assert.ok(all.some((n) => /^BACK_NECK_HEEL_END_.*_DEEP$/.test(n)), all.join()); assert.ok(all.some((n) => /^TOP_NECK_HEEL_END_.*_DEEP$/.test(n)));
  assert.ok(area(g.blank) > area(g.outline) + 50, 'the lobe reaches past the front');
  const plain = buildCncVectors(starter('doublecut'), derive(starter('doublecut')), { units: 'mm' }).files.flatMap(names); assert.ok(!plain.some((n) => /HEEL_END/.test(n)));
  const words = JSON.stringify(buildTemplates(d, g)); assert.ok(/heel end/i.test(words), 'and the back template says so');
});
test('its depth: a shallower one is used as typed, one past the pocket is not', () => {
  const d = shaped('doublecut', 'round'), floor = d.body.thickness - d.neck.pocketDepth, at = (depth) => derive({ ...d, body: { ...d.body, heelEnd: { ...d.body.heelEnd, depth } } }).ledge;
  assert.equal(at(18), 18); assert.ok(Math.abs(at(0) - floor - 0.25) < 1e-9 && at(floor + 5) === at(0));
});
