// Cavities kept under a plate (the owner, 28 December 2026: "have the cavities crop to inside the plate and pickguard, also leaving
// wood for the screws ... an inward offset of the control plate and/or pickguard, with points that can be further refined").
import test from 'node:test';
import assert from 'node:assert/strict';
import { defaultDesign, normalizeDesign, makeCavity } from '../src/model/design.js';
import { derive } from '../src/model/derive.js';
import { runChecks } from '../src/model/checks.js';
import { withSGuard } from '../src/model/sguard.js';
import * as C from '../src/model/controls.js';
import { cavityUnder, cavityPoints } from '../src/model/underplate.js';
import { splitPlate, placeScrew } from '../src/model/platecut.js';
import { throughSpots } from '../src/model/laying.js';
import { buildCncVectors } from '../src/export/cnc.js';
import { buildTemplates } from '../src/model/templates.js';
import { PICKGUARDS } from '../src/data/pickguards.js';
import { difference, regionArea, offset, opening } from '../src/core/clip.js';
import { distToPoly, pointInPoly, signedArea } from '../src/core/poly.js';

const ids = () => { let n = 0; return (p) => `${p}-${++n}`; };
const area = (p) => Math.abs(signedArea(p));
const newId = ids();
const tPlate = () => { const d = defaultDesign(), t = C.tStylePlate(newId, 92, -40); return { ...d, controls: t.parts, plates: [t.plate], cavities: [C.defaultFollow(t.plate.id, newId('cv'), 'Control cavity', 44)] }; };
const guarded = (k) => { const d = defaultDesign(); return k === 's' ? withSGuard(d, newId, 'guard') : C.withGuard(d, C.startingGuard(d, k, 'guard'), newId); };
const cav = (d, id) => derive(d).cavities.find((c) => c.id === id);
// every plate screw keeps its wood, and the plate's edge its rim
const holds = (d, id, slack = 0.03) => {
  const g = derive(d), c = d.cavities.find((q) => q.id === id), v = g.cavities.find((q) => q.id === id); assert.ok(v.poly, 'there is a cavity');
  for (const p of g.plates.filter((q) => c.within === 'all' || q.id === c.within)) for (const h of p.holes.filter((q) => q.screw !== undefined)) {
    assert.ok(!pointInPoly(h, v.poly), 'no screw over the cavity'); const w = distToPoly(h, v.poly).d - h.d / 2; assert.ok(w >= c.post - slack, `${w} of wood by a screw`);
  }
  if (c.within !== 'all') { const p = g.plates.find((q) => q.id === c.within); assert.ok(regionArea(difference(v.poly, p.outer)) < 1e-3, 'covered'); const lip = Math.min(...v.poly.map((q) => distToPoly(q, p.outer).d)); assert.ok(lip >= c.rim - slack, `${lip} of rim`); }
  return v;
};

test('a cavity fills the room under any plate: covered all round, wood at every screw, cut by the bit', () => {
  for (const make of [tPlate, ...Object.keys(PICKGUARDS).map((k) => () => guarded(k))]) {
    const d = make(), r = cavityUnder(d, d.plates[0].id, newId), v = holds(r.design, r.id), g = derive(r.design);
    assert.ok(regionArea(difference(v.poly, offset(opening([v.poly], 3.175, 0.005), 0.05).map((e) => e.outer))) < 0.02, 'no corner a 1/4 in bit cannot reach');
    assert.ok(regionArea(difference(v.poly, offset([g.pocket], 4.95, 0.01).map((e) => e.outer))) > area(v.poly) - 0.05, 'the least wall is left beside the neck pocket');
    assert.ok(!d.cavities.some((c) => c.follow === d.plates[0].id) || r.design.cavities.length === d.cavities.length, 'it takes the place of the one around the parts');
  }
});

test('on the T-style plate every part still fits, and the cavity goes with the plate and its screws', () => {
  const d = tPlate(), r = cavityUnder(d, d.plates[0].id, newId), g = derive(r.design); holds(r.design, r.id);
  assert.ok(C.partFits(r.design, g).every((f) => !f.open && f.gap > 0 && f.under > 0), 'all fit');
  assert.ok(!runChecks(r.design, g).some((f) => /shows past|lands? over|runs? into/.test(f.title)), 'nothing to fix about it');
  const was = g.cavities[0].poly[0], moved = derive(C.movePlate(r.design, d.plates[0].id, -6, 4)).cavities[0].poly;
  assert.ok(distToPoly({ x: was.x - 6, y: was.y + 4 }, moved).d < 0.02, 'moved along');
  const s = g.plates[0].holes.find((h) => h.screw === 0), by = placeScrew(r.design, g, d.plates[0].id, 0, { x: s.x + 6, y: s.y - Math.sign(s.y + 40) * 8 }); holds(by, r.id);
});

test('its points are few, and pulled about they never leave the plate or reach a screw', () => {
  for (const make of [tPlate, () => guarded('s'), () => guarded('mustang')]) {
    const d = make(), r = cavityUnder(d, d.plates[0].id, newId), g = derive(r.design), c = r.design.cavities.find((q) => q.id === r.id), v = g.cavities.find((q) => q.id === r.id);
    const drawn = { ...r.design, cavities: r.design.cavities.map((q) => (q === c ? { ...q, ...cavityPoints(r.design, g, c) } : q)) }, own = drawn.cavities.find((q) => q.id === r.id);
    assert.ok(own.outline.nodes.length >= 4 && own.outline.nodes.length <= 45, `${own.outline.nodes.length} points`);
    own.outline.nodes.forEach((n, i) => { const m = own.outline.nodes[(i + 1) % own.outline.nodes.length]; assert.ok(Math.hypot(n.x - m.x, n.y - m.y) > 1.5, 'no two points on top of each other'); });
    const now = holds(drawn, r.id); assert.ok(area(now.poly) > area(v.poly) * 0.97, 'the same shape');
    own.outline.nodes.forEach((n, i) => { if (i % 5) return; for (const [dx, dy] of [[25, 10], [-25, -10]]) { const pulled = { ...drawn, cavities: drawn.cavities.map((q) => (q !== own ? q : { ...q, outline: { ...q.outline, nodes: q.outline.nodes.map((m, k) => (k === i ? { ...m, x: m.x + dx, y: m.y + dy } : m)) } })) }; if (cav(pulled, r.id).poly) holds(pulled, r.id); } });
  }
});

test('any cavity can be kept under a plate; what was drawn is kept, and taking the plate away gives it back', () => {
  const d0 = tPlate(), pl = d0.plates[0].id, big = { ...makeCavity(92, -40, 44), side: 'top', w: 80, h: 200, r: 8 }, d = { ...d0, cavities: [big] };
  assert.ok(area(cav(d, big.id).poly) > 15000, 'left alone when nothing is asked');
  const kept = { ...d, cavities: [{ ...big, within: pl }] }, v = holds(kept, big.id); assert.ok(v.drawn && area(v.drawn) > 15000, 'the drawn line is still there');
  const gone = C.removePlate(kept, pl); assert.equal(gone.cavities[0].within, null); assert.ok(area(cav(gone, big.id).poly) > 15000);
  assert.equal(C.removePlate(cavityUnder(d0, pl, newId).design, pl).cavities.length, 0, 'one that filled the plate’s room goes with it');
  const small = { ...big, w: 14, h: 40, r: 5, within: pl }, s = cav({ ...d, cavities: [small] }, big.id); assert.ok(!s.drawn, 'one that fits is not touched');
  const off = { ...big, w: 14, h: 40, x: -90, within: pl }, o = { ...d, cavities: [off] }; assert.equal(cav(o, big.id).poly, null); assert.ok(runChecks(o, derive(o)).some((f) => /No room for the control cavity/.test(f.title)), 'said');
});

test('turning the plate turns a drawn cavity kept under it', () => {
  const d = tPlate(), r = cavityUnder(d, d.plates[0].id, newId), c = r.design.cavities[0], drawn = { ...r.design, cavities: [{ ...c, ...cavityPoints(r.design, derive(r.design), c) }] };
  const t = C.turnPlate(drawn, d.plates[0].id, -0.2); assert.ok(area(holds(t, r.id).poly) > area(cav(drawn, r.id).poly) * 0.99);
});

test('under both pieces of a cut pickguard, one cavity runs from one to the other', () => {
  const d = guarded('s'), r = cavityUnder(d, 'guard', newId), g = derive(r.design), line = throughSpots([{ x: 45, y: 27, k: 'c' }, { x: 185, y: 27, k: 'c' }], false), cut = splitPlate({ ...r.design }, g, 'guard', line, newId);
  assert.ok(cut.design, cut.why); const c = cut.design.cavities.find((q) => q.id === r.id); assert.equal(c.within, 'all'); const v = holds(cut.design, r.id), over = derive(cut.design).plates.filter((p) => regionArea(difference(p.outer, v.poly)) < area(p.outer) - 300); assert.equal(over.length, 2, 'it lies under both');
  const one = cavityUnder(cut.design, cut.metal, newId); holds(one.design, one.id);
});

test('it reaches the CNC file and the templates, and older designs stay as they were', () => {
  const d = tPlate(), r = cavityUnder(d, d.plates[0].id, newId), g = derive(r.design), cnc = JSON.stringify(buildCncVectors(r.design, g)); assert.ok(/CONTROL_CAVITY/i.test(cnc), 'its layer is in the file');
  assert.ok(buildTemplates(r.design, g), 'the templates are drawn');
  const old = JSON.parse(JSON.stringify(d)); old.cavities = old.cavities.map(({ within, rim, post, ...c }) => c);
  const back = normalizeDesign(old); assert.equal(back.cavities[0].within, null); assert.ok(!derive(back).cavities[0].drawn);
});
