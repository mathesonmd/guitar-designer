// The second routs, from the Roswell drawings the owner sent and the rest of that set; pickups added with them; and a
// pickguard's holes for the pickups that hang from it. Run with: node --test test/pickuprouts.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { defaultDesign, makePickup, normalizeDesign, makeBridge } from '../src/model/design.js';
import { derive } from '../src/model/derive.js';
import { buildTemplates } from '../src/model/templates.js';
import { withSGuard } from '../src/model/sguard.js';
import { startingGuard, withGuard } from '../src/model/controls.js';
import { PICKUPS, routOf, routChoices, HANG_HOLE } from '../src/data/pickups.js';
import { PICKUP_ROUTS } from '../src/data/pickuprouts.js';
import { SOURCES } from '../src/data/sources.js';
import { bbox, pointInPoly, distToPoly, minDistPolys, signedArea } from '../src/core/poly.js';
import { MM_PER_IN as IN } from '../src/core/units.js';

const near = (a, b, tol, msg) => assert.ok(Math.abs(a - b) <= tol, `${msg || 'value'}: expected ${b} +/- ${tol}, got ${a}`);
const with1 = (type, patch = {}) => ({ ...defaultDesign(), pickups: [{ ...makePickup(type), y: 100, ...patch }] });
let n = 0; const id = (p) => `${p}pr${n++}`;

test('each Roswell rout has the sizes and the depth printed on its drawing', () => {
  const said = { humbucker: [86, 40.6, 13 / 16], strat: [88.9, 28.3, 11 / 16], teleNeck: [82.5, 24.4, 11 / 16], tBridge: [73.9, 47.3, 7 / 8], p90: [88.5, 36.6, 3 / 4], bassJBridge: [97, 21, 3 / 4], bassJNeck: [94.4, 21, 11 / 16], bassP: [93.5, 57.3, 11 / 16] };
  assert.deepEqual(Object.keys(PICKUP_ROUTS).sort(), Object.keys(said).sort());
  for (const [type, [w, h, depth]] of Object.entries(said)) {
    const r = routOf({ type, rout: 'roswell' }), poly = r.route({}), b = bbox(poly); near(r.depth / IN, depth, 1e-9, type); assert.ok(r.src.every((s) => SOURCES[s]) && r.words && signedArea(poly) > 0, type);
    if (type.startsWith('bassJ')) { near(b.w, w, 0.02, type); near(b.h, 2 * (8.6 + 6.9), 0.05); assert.ok(pointInPoly({ x: 0, y: 10.4 }, poly) && !pointInPoly({ x: 0, y: 10.6 }, poly), `${type}: ${h} wide between its ears`); }
    else if (type === 'bassP') { near(b.h, h, 0.05, type); near(b.w, 104, 0.1); } // (the drawing measures 93.5 without the outer ears)
    else { near(b.w, w, 0.15, `${type} long`); near(b.h, h, 0.15, `${type} wide`); }
    assert.deepEqual(routChoices(type).map((q) => q.value), ['roswell']);
  }
  for (const [type, w, h, d] of [['filtertron', 73.5, 37, 13 / 16], ['charlie', 100, 38, 1]]) { const b = bbox(PICKUPS[type].route({})); near(b.w, w, 0.02); near(b.h, h, 0.02); near(PICKUPS[type].depth, d * IN, 1e-9); }
  assert.equal(routOf({ type: 'strat', rout: 'nonsense' }), PICKUPS.strat); assert.equal(routOf({ type: 'miniHum' }), PICKUPS.miniHum);
});

test('every pickup fits its rout, whichever rout is chosen', () => {
  for (const [type, def] of Object.entries(PICKUPS)) for (const rout of [null, ...routChoices(type).map((q) => q.value)]) for (const flip of def.hasFlip ? [false, true] : [false]) {
    const body = def.outline({ flip }); if (!body || type === 'custom') continue; if (type === 'bassDark') continue; // (its chrome mount sits on top of the wood)
    if (type === 'p90' && rout) continue; // (its corners are rounder than those the cover is drawn with, which are scaled: said in its note)
    if (type === 'teleNeck' && !rout) continue; // (the rout scaled from Warmoth's diagram is narrower than the cover: said in its note)
    const poly = routOf({ type, rout }).route({ flip }); for (const p of body) assert.ok(pointInPoly(p, poly) || distToPoly(p, poly, true).d < 0.05, `${type} ${rout}: at ${p.x.toFixed(1)}, ${p.y.toFixed(1)}`);
  }
});

test('the screw holes that go with a rout are on the templates: beside it on the cavity template, in it on one of their own', () => {
  const d = with1('bassP', { rout: 'roswell' }), g = derive(d, { tol: 0.005 }), t = buildTemplates(d, g), s = t.sheets.find((q) => q.id === 'pickup-holes');
  assert.equal(g.pickupHoles.length, 12); assert.ok(g.pickupHoles.every((h) => pointInPoly(h, g.pickups[0].route)), 'all in the floor of the rout');
  assert.equal(s.items.filter((i) => i.hole).length, 12 + 2, 'with the dowels'); assert.ok(s.labels.some((l) => /PICKUP SCREW X4 1\/16|PICKUP SCREW X4/.test(l.text.join(' '))), JSON.stringify(s.labels.map((l) => l.text))); assert.ok(s.labels.some((l) => /1-1\/4 IN DEEP/.test(l.text.join(' '))));
  const xs = g.pickupHoles.filter((h) => h.d < 2 && h.y > 100).map((h) => h.x); near(Math.max(...xs) - Math.min(...xs), 61, 1e-6, 'screws on one half');
  const flip = derive(with1('bassP', { rout: 'roswell', flip: true }), { tol: 0.005 }); assert.ok(flip.pickupHoles.every((h) => pointInPoly(h, flip.pickups[0].route)));
  const h = with1('humbucker', { rout: 'roswell', legExtra: IN / 4 }), gh = derive(h, { tol: 0.005 }), th = buildTemplates(h, gh); assert.ok(!th.sheets.some((q) => q.id === 'pickup-holes')); assert.ok(th.sheets[0].labels.some((l) => /RING SCREW X4/.test(l.text.join(' '))));
  assert.equal(gh.cuts.filter((c) => c.kind === 'pickupPart').length, 2, 'a leg pocket at each end');
  assert.equal(derive(with1('bassP')).pickupHoles.length, 0);
});

test('a pickguard has two holes for each pickup that hangs from it, at that pickup\u2019s own spacing, and its screws keep off them', () => {
  let d = defaultDesign(); d.cavities = []; d.bridge = makeBridge('trem2'); d = withSGuard(d, id);
  const plate = derive(d, { tol: 0.005 }).plates[0], held = plate.holes.filter((h) => h.what === 'Pickup screw');
  assert.equal(held.length, 2 * d.pickups.length);
  for (const p of d.pickups) {
    const two = held.filter((h) => h.pickup === p.id), open = plate.open.find((o) => o.pickup === p.id); near(Math.hypot(two[0].x - two[1].x, two[0].y - two[1].y), PICKUPS[p.type].hang, 1e-6, p.type);
    for (const h of two) { assert.equal(h.d, HANG_HOLE); assert.ok(!pointInPoly(h, open.poly) && distToPoly(h, open.poly, true).d - h.d / 2 > 0.6, `${p.type}: the hole is in the pickguard, not in the opening`); }
  }
  for (const s of plate.holes.filter((h) => h.what === 'Screw')) for (const h of held) assert.ok(Math.hypot(s.x - h.x, s.y - h.y) > (s.d + h.d) / 2 + 1);
  const sheet = buildTemplates(d, derive(d, { tol: 0.005 })).sheets.find((s) => s.id === 'plate1'); assert.ok(sheet.labels.some((l) => /PICKUP SCREW X6/.test(l.text.join(' '))), 'they are on the pickguard\u2019s pattern');
  // a slanted one keeps them in line with it, and one screwed to the wood has none
  d.pickups[1].angle = 0.2; d.pickups[2].hang = false; const g2 = derive(d, { tol: 0.005 }).plates[0].holes.filter((h) => h.pickup); assert.equal(g2.length, 4);
  const [a, b] = g2.filter((h) => h.pickup === d.pickups[1].id); near(Math.abs(Math.atan2(b.y - a.y, b.x - a.x)), 0.2, 1e-6);
  assert.equal(normalizeDesign({ ...defaultDesign(), pickups: [{ id: 'x', type: 'strat', x: 0, y: 90 }] }).pickups[0].rout, null);
});
