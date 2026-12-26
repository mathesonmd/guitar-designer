// Bevel sections (src/model/bevelsections.js): stretches of the edge with a bevel of their own, deeper or shallower,
// blended into the bevel around the edge or cut separately. Both solids have to agree on every one of them.
import { test, before } from 'node:test';
import assert from 'node:assert/strict';
import * as rc from 'replicad';
import start from 'replicad-opencascadejs';
import { defaultDesign, STARTERS, normalizeDesign } from '../src/model/design.js';
import { derive } from '../src/model/derive.js';
import { cutaways, makeSection, sectionLine, stretchAt, moveEnd, unmirrored } from '../src/model/bevelsections.js';
import { outlinesOf } from '../src/model/shaping.js';
import { drawnLine } from '../src/model/bevelline.js';
import { buildLayers } from '../src/model/solid.js';
import { buildBodySolid } from '../src/export/step.js';
import { buildCncVectors } from '../src/export/cnc.js';
import { expandOutline, flattenNodes, setSymmetric } from '../src/core/path.js';
import { distToPoly, pointInPoly } from '../src/core/poly.js';
import { regionArea } from '../src/core/clip.js';

let oc;
before(async () => { oc = await start(); rc.setOC(oc); });
const body = (key, eb = {}) => {
  const d = defaultDesign(); d.pickups = []; d.controls = []; d.cavities = []; d.bridge.type = 'none';
  if (key) d.outline = JSON.parse(JSON.stringify(STARTERS[key].outline));
  d.body.edgeBevel = { ...d.body.edgeBevel, on: true, width: 15, drop: 6, ...eb };
  return d;
};
const cuts = (d) => { const g = derive(d, { tol: 0.02 }); return cutaways(expandOutline(d.outline), g.neckHalf(g.heelY + 38), g.heelY); };
const put = (d, ...list) => ({ ...d, body: { ...d.body, bevelSections: list } });
const depthAt = (e, p) => { let k = 0; e.outer.forEach((q, i) => { if (Math.hypot(q.x - p.x, q.y - p.y) < Math.hypot(e.outer[k].x - p.x, e.outer[k].y - p.y)) k = i; }); return { depth: e.depths[k], width: e.widths[k] }; };
const midOf = (e, id) => e.views.find((v) => v.id === id).mid.edge;

test('the cutaways are found on each starting shape, and only where there is one', () => {
  const found = Object.fromEntries(Object.keys(STARTERS).map((k) => [k, Object.keys(cuts(body(k))).sort().join()]));
  assert.deepEqual(found, { doublecut: 'bass,treble', tstyle: 'treble', jstyle: 'bass,treble', blank: '' });
  for (const k of ['doublecut', 'tstyle', 'jstyle']) { const d = body(k), O = derive(d, { tol: 0.01 }).outline; for (const [side, s] of Object.entries(cuts(d))) for (const p of [s.a, s.b]) assert.ok(distToPoly(p, O).d < 0.15 && Math.sign(p.x) === (side === 'treble' ? 1 : -1), `${k} ${side}`); }
});

test('a blended section has its own width and depth in the middle, and the main bevel’s everywhere else', () => {
  for (const drop of [14, 2]) for (const drawn of [false, true]) {
    const plain = body(null), c = cuts(plain).bass;
    if (drawn) plain.body.edgeBevel.line = drawnLine(plain, derive(plain, { tol: 0.02 }).bevelEdge);
    const was = derive(plain, { tol: 0.02 }).bevelEdge, d = put(plain, makeSection('s', 'Bass', c.a, c.b, { width: 22, drop, taper: 20 })), g = derive(d, { tol: 0.02 }), e = g.bevelEdge;
    assert.equal(g.bevelParts.length, 0); const m = depthAt(e, midOf(e, 's')); assert.ok(Math.abs(m.depth - drop) < 0.01 && Math.abs(m.width - 22) < 0.3, `${drop} ${drawn}: ${JSON.stringify(m)}`);
    const tail = { x: 0, y: g.bbox.y0 }; assert.ok(Math.abs(depthAt(e, tail).depth - 6) < 0.01);
    const far = e.innerPoly.filter((p) => p.y < 100); assert.ok(Math.max(...far.map((p) => distToPoly(p, was.innerPoly).d)) < 0.05, 'the line has not moved elsewhere');
    // and the depth runs from one to the other without a step
    e.depths.forEach((v, i) => { const j = (i + 1) % e.depths.length, far2 = Math.hypot(e.outer[i].x - e.outer[j].x, e.outer[i].y - e.outer[j].y); assert.ok(Math.abs(v - e.depths[j]) < 0.5 + 1.8 * far2 || e.widths[i] < 8 || e.widths[j] < 8); });
    assert.equal(drawnLine(d, e).nodes.length, drawnLine(plain, was).nodes.length, 'the main line to reshape is the one without the section');
  }
});

test('a section by itself needs no bevel around the edge, and is nothing outside its own stretch', () => {
  const d0 = body(null, { on: false }), c = cuts(d0).treble, d = put(d0, makeSection('s', 'Treble', c.a, c.b, { width: 25, drop: 14 })), g = derive(d, { tol: 0.02 });
  assert.equal(g.bevelEdge, null); assert.equal(g.bevelParts.length, 1); const [p] = g.bevelParts;
  assert.equal(p.area.length, 1); for (const q of p.area[0]) assert.ok(q.y > 150 && q.x > 0);
  const off = buildLayers(d0, derive(d0, { tol: 0.02 })).volume - buildLayers(d, g).volume; assert.ok(off > 4000, `takes ${off.toFixed(0)}`);
  // the binding channel stays where the sections are not
  const b = { ...d, body: { ...d.body, binding: { on: true, width: 1.5, depth: 6 } } }; assert.ok(derive(b).binding);
});

test('its line can be drawn: the same place at first, then any shape, with a depth at a point', () => {
  const d = body(null), c = cuts(d).treble, s = makeSection('s', 'Treble', c.a, c.b, { width: 25, drop: 14, join: 'own' }), one = derive(put(d, s), { tol: 0.02 }).bevelParts[0], line = sectionLine(one);
  assert.ok(line.nodes.length >= 4 && line.nodes[0].seat && line.nodes.at(-1).seat);
  assert.ok(Math.hypot(line.nodes[0].x - c.a.x, line.nodes[0].y - c.a.y) < 0.5 && Math.hypot(line.nodes.at(-1).x - c.b.x, line.nodes.at(-1).y - c.b.y) < 0.5, 'from its first end to its last');
  const two = derive(put(d, { ...s, line }), { tol: 0.02 }).bevelParts[0]; assert.ok(two.drawn && !two.lost && !two.crosses);
  assert.ok(Math.max(...two.views[0].line.map((p) => distToPoly(p, one.innerPoly).d)) < 2.2, 'where the numbers put it');
  const curve = flattenNodes(line.nodes, false, 0.01); assert.ok(Math.max(...two.views[0].line.slice(1, -1).map((p) => distToPoly(p, curve, false).d)) < 0.1, 'and what is cut is the curve that is drawn');
  const nodes = line.nodes.map((n, i) => (i === 2 ? { ...n, x: n.x - 6, y: n.y - 10, bd: 20 } : n)), three = derive(put(d, { ...s, line: { nodes } }), { tol: 0.02 }).bevelParts[0];
  assert.ok(regionArea([{ outer: three.area[0], holes: [] }]) > regionArea([{ outer: two.area[0], holes: [] }]) + 100); assert.ok(three.deepest > 18);
});

test('a drafting curve can shape a section’s own line', () => {
  const d0 = body(null), c = cuts(d0).treble, s = makeSection('s', 'Treble', c.a, c.b, { width: 25, drop: 14, join: 'own' }); s.line = sectionLine(derive(put(d0, s), { tol: 0.02 }).bevelParts[0]);
  const d = put(d0, s), t = outlinesOf(d, derive(d, { tol: 0.02 })).find((q) => q.key === 's'); assert.ok(t && t.open && t.label === 'Treble');
  const moved = t.put(d, t.nodes.map((n, i) => (i === 1 ? { ...n, x: n.x + 1 } : n))); assert.equal(moved.body.bevelSections[0].line.nodes[1].x, s.line.nodes[1].x + 1);
});

test('an end slides along the edge, and a section cannot be turned round on itself', () => {
  const d = body(null), own = expandOutline(d.outline), O = derive(d, { tol: 0.01 }).outline, { a, b } = stretchAt(own, { x: 170, y: -40 }), s = makeSection('s', 'x', a, b);
  const t = moveEnd(own, s, 'a', { x: a.x + 5, y: a.y - 12 }); assert.notDeepEqual(t.a, a); assert.deepEqual(t.b, b); assert.ok(distToPoly(t.a, O).d < 0.05);
  assert.equal(moveEnd(own, s, 'a', b), s, 'not onto its other end'); assert.equal(moveEnd(own, s, 'a', { x: b.x, y: b.y + 30 }), s, 'nor past it');
});

test('on a mirrored body a section is cut on both sides, and stays so when mirroring is switched off', () => {
  const d0 = body('blank'), { a, b } = stretchAt(expandOutline(d0.outline), { x: 160, y: -40 }), d = put(d0, makeSection('s', 'Side', a, b, { join: 'own' })), g = derive(d, { tol: 0.02 });
  assert.equal(g.bevelParts.length, 2); const [p, q] = g.bevelParts.map((e) => regionArea([{ outer: e.area[0], holes: [] }])); assert.ok(Math.abs(p / q - 1) < 0.01);
  const free = { ...d, outline: setSymmetric(d.outline, false), body: { ...d.body, bevelSections: unmirrored(d, false) } }; assert.equal(free.body.bevelSections.length, 2);
  assert.ok(Math.abs(buildLayers(free, derive(free, { tol: 0.02 })).volume - buildLayers(d, g).volume) < 60);
});

test('sections are saved and opened again, and an older design has none', () => {
  const d = put(body(null), makeSection('s', 'Treble', { x: 1, y: 2 }, { x: 3, y: 4 }, { join: 'own', line: { nodes: [{ x: 1, y: 2, ix: 0, iy: 0, ox: 1, oy: 1, k: 'c' }, { x: 3, y: 4, ix: 0, iy: 0, ox: 0, oy: 0, k: 'c' }] } }));
  assert.deepEqual(normalizeDesign(JSON.parse(JSON.stringify(d))).body.bevelSections, d.body.bevelSections);
  const old = JSON.parse(JSON.stringify(d)); delete old.body.bevelSections; assert.deepEqual(normalizeDesign(old).body.bevelSections, []);
  old.body.bevelSections = [{ id: 'x' }, null, 7]; assert.deepEqual(normalizeDesign(old).body.bevelSections, []);
});

test('the vector file has a guide for each separate section, inside the body’s box; a pickguard keeps off it', () => {
  const d0 = body(null), c = cuts(d0), d = put(d0, makeSection('s', 'Treble cutaway', c.treble.a, c.treble.b, { join: 'own', width: 25, drop: 14 })), g = derive(d), top = buildCncVectors(d, g).files[0];
  const L = top.layers.filter((q) => q.name.startsWith('TOP_BEVEL_SECTION_1_AREA_UP_TO_')); assert.equal(L.length, 1); assert.match(L[0].note, /a guide/);
  const mid = g.bevelParts[0].views[0].mid, inside = { x: (mid.line.x * 2 + mid.edge.x) / 3, y: (mid.line.y * 2 + mid.edge.y) / 3 };
  const guard = { ...d, plates: [{ id: 'p', name: 'Pickguard', shape: 'rect', x: 0, y: 150, angle: 0, w: 400, h: 400, r: 0, thickness: 2.5, holes: [], cutouts: [], screws: { n: 0 }, pickups: false, body: true, edge: 0, gap: 0.5 }] };
  assert.ok(!derive(guard).plates[0].region.some((e) => pointInPoly(inside, e.outer)), 'no pickguard over the section');
});

const CASES = {
  'a deeper cutaway blended in': [null, {}, (c) => [['bass', { width: 24, drop: 14 }]]],
  'a shallower one, and a deeper one, rolled': [null, { roll: 0.6 }, () => [['bass', { width: 24, drop: 14, roll: 0.2 }], ['any', { width: 12, drop: 2, roll: 1 }]]],
  'a separate cut over the bevel': [null, {}, () => [['treble', { width: 28, drop: 18, join: 'own' }]]],
  'separate cuts with no bevel around the edge': ['jstyle', { on: false }, () => [['treble', { width: 24, drop: 12, roll: 1 }], ['bass', { width: 20, drop: 10 }]]],
  'a drawn one': ['tstyle', {}, () => [['treble', { width: 25, drop: 14, join: 'own', drawn: true }]]],
  'over a drawn main line': [null, { drawn: true }, () => [['bass', { width: 26, drop: 13 }], ['any', { width: 20, drop: 12, join: 'own' }]]],
  'on both sides of a mirrored body': ['blank', {}, () => [['any', { width: 25, drop: 14, join: 'own' }]]],
};
for (const [name, [key, eb, list]] of Object.entries(CASES)) test(`both solids agree: ${name}`, () => {
  const { drawn, ...rest } = eb; let d = body(key, rest); if (drawn) d.body.edgeBevel.line = drawnLine(d, derive(d, { tol: 0.02 }).bevelEdge);
  const c = { ...cuts(d), any: stretchAt(expandOutline(d.outline), { x: 170, y: -40 }) }, plain = d;
  d = put(d, ...list().map(([where, { drawn: own, ...p }]) => makeSection(where, where, c[where].a, c[where].b, p)));
  for (const s of d.body.bevelSections) if (list().find(([w, p]) => w === s.id && p.drawn)) { s.line = sectionLine(derive(d, { tol: 0.02 }).bevelParts.find((p) => p.id === s.id)); s.line.nodes[1].y -= 4; }
  const g = derive(d, { tol: 0.005 }), slices = buildLayers(d, g).volume, cad = buildBodySolid(rc, oc, d, g, { expectVolume: slices });
  assert.equal(cad.valid, true); assert.ok(g.bevelParts.every((p) => !p.lost && !p.crosses));
  assert.ok(Math.abs(cad.volume / slices - 1) < 0.0005, `volume differs by ${(Math.abs(cad.volume / slices - 1) * 100).toFixed(4)}%`);
  assert.ok(Math.abs(buildLayers(plain, derive(plain, { tol: 0.005 })).volume - slices) > 1000, 'and the sections change the body');
});
