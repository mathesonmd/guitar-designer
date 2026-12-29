// Semi-hollow bodies: chambers, sound holes, the files and the checks (model/hollow.js).
import test from 'node:test';
import assert from 'node:assert/strict';
import { defaultDesign, normalizeDesign, STARTERS } from '../src/model/design.js';
import { derive } from '../src/model/derive.js';
import { buildLayers, partVolume } from '../src/model/solid.js';
import { buildTemplates } from '../src/model/templates.js';
import { buildCncVectors } from '../src/export/cnc.js';
import { runChecks } from '../src/model/checks.js';
import { partFits, wiring } from '../src/model/controls.js';
import { setHollow, startFhole, chambersToPoints, fholeToPoints, fholePolys, fholesFromLines, fholeRoom } from '../src/model/hollow.js';
import { regionArea, intersect, difference, union } from '../src/core/clip.js';
import { minDistPolys, bbox, roundRect, signedArea } from '../src/core/poly.js';
import { FHOLE_KINDS } from '../src/data/hollow.js';

let n = 0; const id = (p) => p + ++n;
const make = (key, patch = (d) => d) => { let d = defaultDesign(); if (key) d.outline = STARTERS[key].outline; d = normalizeDesign(patch(setHollow(d, { on: true }))); return { d, g: derive(d, { tol: 0.01 }) }; };
const holed = (q) => { const f = startFhole(q.d, q.g, id('fh')); const d = { ...q.d, fholes: [f] }; return { d, g: derive(d, { tol: 0.01 }), f }; };

test('chambers keep the rim, the center block and the wood round every rout, on every shape, flat or carved', () => {
  for (const k of Object.keys(STARTERS)) for (const on of [false, true]) {
    const { d, g } = make(k, (q) => ({ ...q, body: { ...q.body, carve: { ...q.body.carve, on } } })), h = d.body.hollow; assert.ok(g.hollow.chambers.length >= 2, k);
    for (const c of g.chamberCuts) {
      assert.ok(minDistPolys(c.poly, g.outline).d > h.rim - 0.1, `${k}: rim`); assert.ok(regionArea(intersect(c.poly, roundRect(h.block - 0.2, 900, 0))) < 0.5, `${k}: block`);
      for (const q of g.cuts) assert.ok(regionArea(intersect(q.poly, c.poly)) < 0.01 && minDistPolys(q.poly, c.poly).d > h.wood - 0.15, `${k}: ${q.label}`);
    }
    assert.ok(Math.abs(g.hollow.ceiling + g.hollow.topDepth - d.body.thickness) < 1e-9); assert.ok(g.hollow.topDepth >= h.top);
  }
});

test('chambers stay out from under a belly cut and an arm bevel', () => {
  const { g } = make('doublecut', (q) => ({ ...q, contours: { arm: { ...q.contours.arm, on: true }, belly: { ...q.contours.belly, on: true } } }));
  assert.ok(!runChecks(make('doublecut').d, g).some((c) => /breaks into a chamber/.test(c.title)));
});

test('the slices lose the chambers and the holes, and split into a core and a top', () => {
  const q = holed(make('tstyle')), full = buildLayers(q.d, { ...q.g, chamberCuts: [], cuts: q.g.cuts.filter((c) => c.kind !== 'fhole') }).volume, L = buildLayers(q.d, q.g), h = q.g.hollow;
  const due = regionArea(q.g.chamberCuts.map((c) => ({ outer: c.poly, holes: [] }))) * h.depth + fholePolys(q.f).reduce((s, p) => s + regionArea([{ outer: p, holes: [] }]), 0) * h.topDepth;
  assert.ok(Math.abs(full - L.volume - due) / due < 0.002); assert.ok(Math.abs(partVolume(L, 'core', h.ceiling) + partVolume(L, 'top', h.ceiling) - L.volume) < 1);
});

test('a new F-hole lands inside a chamber; its points keep its shape; the pair is mirrored', () => {
  for (const k of Object.keys(STARTERS)) { const { d, g, f } = holed(make(k)); assert.ok(f && f.length >= 100, k); for (const p of fholePolys(f)) assert.ok(fholeRoom(p, g.hollow.chambers) >= 5, k); assert.ok(!runChecks(d, g).some((c) => /sound hole|not all over|F-hole/i.test(c.title)), k);
    const p = fholeToPoints(d, f.id).fholes[0], a = fholePolys(f)[0], b = fholePolys(p)[0]; assert.ok(regionArea(difference([a], [b])) + regionArea(difference([b], [a])) < regionArea([{ outer: a, holes: [] }]) * 0.01, `${k}: points`); assert.ok(p.outline.nodes.length < 60, `${p.outline.nodes.length} points`); }
  const two = fholePolys({ shape: 'f', x: -80, y: 0, length: 130, angle: 8, twin: true }), [a, b] = two.map(bbox); assert.ok(Math.abs(a.x0 + b.x1) < 1e-9 && Math.abs(a.y0 - b.y0) < 1e-9);
});

test('chambers turned into points are the same chambers', () => {
  const q = make('jstyle'), d = chambersToPoints(q.d, q.g, id), g = derive(normalizeDesign(JSON.parse(JSON.stringify(d))), { tol: 0.01 });
  assert.equal(g.chamberCuts.length, q.g.chamberCuts.length); g.chamberCuts.forEach((c, i) => assert.ok(regionArea(difference([c.poly], [q.g.chamberCuts[i].poly])) + regionArea(difference([q.g.chamberCuts[i].poly], [c.poly])) < 60));
});

test('holes from a drawing: one each, or a pair when there is a single line', () => {
  const sq = (x, y, w, h) => ({ closed: true, pts: roundRect(w, h, 3, 0.05).map((p) => ({ x: p.x + x, y: p.y + y })) });
  const one = fholesFromLines([sq(300, 300, 20, 90)], { x: -85, y: 0 }, id); assert.equal(one.length, 1); assert.equal(one[0].twin, true); assert.ok(Math.abs(one[0].x + 85) < 1e-6);
  const two = fholesFromLines([sq(0, 0, 20, 90), sq(100, 0, 20, 90), sq(0, 0, 5, 5)], { x: 0, y: 0 }, id); assert.equal(two.length, 2); assert.equal(two[0].twin, false); assert.ok(Math.abs(two[1].x - two[0].x - 100) < 1e-6);
});

test('CNC: a file for the core, and the holes in the top file; templates for both', () => {
  const { d, g } = holed(make('blank')), v = buildCncVectors(d, g), core = v.files.find((f) => f.side === 'core'), top = v.files.find((f) => f.side === 'top');
  assert.ok(core.layers.some((l) => /^CORE_CHAMBER_.*_DEEP$/.test(l.name) && l.count === g.chamberCuts.length)); assert.ok(top.layers.some((l) => /^TOP_F_HOLE_6\.35MM_DEEP$/.test(l.name)));
  assert.ok(!top.layers.some((l) => /CHAMBER/.test(l.name)));
  const t = buildTemplates(d, g), ids = t.sheets.map((s) => s.id); assert.equal(ids[0], 'core'); assert.ok(ids.includes('sound')); assert.deepEqual(t.problems, []);
  assert.ok(!t.sheets.find((s) => s.id === 'top').labels.some((l) => /F-hole|sound/i.test(l.text.join(' '))));
  const solid = derive(normalizeDesign(defaultDesign()), { tol: 0.01 }); assert.equal(solid.hollow, null); assert.ok(!buildCncVectors(d, solid).files.some((f) => f.side === 'core'));
});

test('a part in the wood over a chamber hangs from the top and has the chamber round it', () => {
  const { d, g } = make('blank', (q) => ({ ...q, cavities: [] })), fits = partFits(d, g); const f = fits.find((q) => !q.open); assert.ok(f, 'a pot sits over the chamber');
  assert.ok(Math.abs(f.panel - g.hollow.topDepth) < 1e-9); assert.ok(Math.abs(f.under - (g.hollow.depth - f.part.depth)) < 1e-9); assert.ok(wiring(d, g).main.parts.length > 0);
});

test('the checks: a hole off its chamber, a body too thin, a drawn chamber under the bridge', () => {
  const said = (q) => runChecks(q.d, q.g).filter((c) => c.level !== 'ok').map((c) => c.title).join('\n');
  assert.match(said(make('blank', (d) => ({ ...d, fholes: [{ id: 'a', shape: 'f', x: -30, y: 0, length: 120, angle: 0, twin: false }] }))), /not all over a chamber/);
  assert.match(said(make('blank', (d) => ({ ...d, body: { ...d.body, hollow: { on: true, top: 20, back: 20 } } }))), /too thin/);
  const box = { symmetric: false, nodes: roundRect(120, 160, 0).map((p) => ({ ...p, ix: 0, iy: 0, ox: 0, oy: 0, k: 'c' })) };
  assert.match(said(make('blank', (d) => ({ ...setHollow(d, { drawn: true }), chambers: [{ id: 'c1', x: 0, y: 0, outline: box }] }))), /over a chamber/);
});

test('a bevel round the front or back edge keeps chambers clear of its thin wood, and does not take them away', () => {
  for (const key of Object.keys(STARTERS)) for (const [name, on] of [['front', ['edgeBevel']], ['back', ['backBevel']], ['both', ['edgeBevel', 'backBevel']]]) {
    const made = (bevel, depth = 9) => { const d = defaultDesign(); d.outline = JSON.parse(JSON.stringify(STARTERS[key].outline)); if (bevel) for (const k of on) d.body[k] = { ...d.body[k], on: true, width: 16, depth }; return normalizeDesign(setHollow(normalizeDesign(d), { on: true })); };
    const plain = derive(made(false), { tol: 0.05 }).hollow.chambers, d = made(true), g = derive(d, { tol: 0.05 }), got = g.hollow.chambers, area = (l) => l.reduce((a, c) => a + regionArea([{ outer: c.poly, holes: [] }]), 0);
    assert.ok(got.length >= 2, `${key}, ${name}: ${got.length} chambers`); assert.ok(area(got) > 0.6 * area(plain) && area(got) <= area(plain) + 1, `${key}, ${name}: ${area(got)} of ${area(plain)}`);
    for (const c of got) assert.ok(minDistPolys(c.poly, g.outline).d >= d.body.hollow.rim - 0.1, `${key}, ${name}: the rim`);
  }
});

test('every F-hole shape is one clean line of its length, finds a place over a chamber, and becomes points that keep its shape', () => {
  const base = make('tstyle');
  for (const k of FHOLE_KINDS) {
    const f = startFhole(base.d, base.g, id('fh'), k); assert.ok(f && f.length >= 70, `${k}: no place`);
    const [p] = fholePolys(f), upright = bbox(fholePolys({ ...f, angle: 0 })[0]); assert.ok(Math.abs(upright.h - f.length) < 0.01, k);
    assert.equal(union([p]).length, 1, k); assert.ok(Math.abs(regionArea(union([p])) - Math.abs(signedArea(p))) < 0.01, `${k} crosses itself`);
    const q = fholeToPoints({ ...base.d, fholes: [f] }, f.id).fholes[0], a = { outer: p, holes: [] }, b = fholePolys(q)[0];
    assert.ok(q.outline.nodes.length < 60, `${k}: ${q.outline.nodes.length} points`); assert.ok(regionArea(difference([p], [b])) + regionArea(difference([b], [p])) < regionArea([a]) * 0.02, `${k}: points`);
  }
});
