// Bigsby vibratos, the floating pickguard on its clip, and the lipstick pickup.
import test from 'node:test';
import assert from 'node:assert/strict';
import { defaultDesign, normalizeDesign, makeBridge, makePickup, STARTERS } from '../src/model/design.js';
import { derive } from '../src/model/derive.js';
import { runChecks } from '../src/model/checks.js';
import { startingGuard } from '../src/model/controls.js';
import { placeScrew } from '../src/model/platecut.js';
import { pickupSolids, bridgeSolids, floatSolids, hardwareTriangles } from '../src/model/hardware3d.js';
import { buildTemplates } from '../src/model/templates.js';
import { FLOAT_BRACKET as B } from '../src/data/controls.js';
import { PICKUPS } from '../src/data/pickups.js';
import { buildCncVectors } from '../src/export/cnc.js';
import { bbox, distToPoly, pointInPoly } from '../src/core/poly.js';
import { intersect, regionArea } from '../src/core/clip.js';

// a single-cutaway with a lower bout as long as the guitars these are made for
const longer = () => { const o = structuredClone(STARTERS.tstyle.outline); for (const q of o.nodes) if (q.y < -20) { q.y = -20 + (q.y + 20) * 1.34; q.iy *= 1.34; q.oy *= 1.34; } return o; };
const make = (type, patch = (d) => d) => { let d = defaultDesign(); d.outline = longer(); d.pickups = [makePickup('humbucker', 'bridge'), makePickup('humbucker', 'neck')]; d.bridge = makeBridge(type); d = normalizeDesign(patch(d)); return { d, g: derive(d, { tol: 0.01 }) }; };
const titles = (q) => runChecks(q.d, q.g).map((c) => `${c.level}: ${c.title}`);

test('a hinged Bigsby is placed from the end of the body, a top-mounted one from the bridge', () => {
  const { g } = make('bigsbyB7'), v = g.bridge.vibrato, end = Math.min(...g.outline.filter((q) => Math.abs(q.x) < 3).map((q) => q.y));
  assert.ok(Math.abs(v.rear - end) < 0.3); assert.ok(Math.abs(v.front - v.rear - 177.8) < 1e-6);
  const b = make('bigsbyB5'), w = b.g.bridge.vibrato, mid = (b.d.compensation.treble + b.d.compensation.bass) / 2; assert.ok(Math.abs(w.front + mid + 63.5) < 1e-6 && Math.abs(w.front - w.rear - 109.5) < 1e-6);
for (const [k, n] of [['bigsbyB7', 2], ['bigsbyB3', 0], ['bigsbyB6', 0], ['bigsbyB5', 4], ['bigsbyB50', 4]]) {
    const q = make(k), screws = q.g.bridge.holes.filter((h) => h.kind === 'mount'), u = q.g.bridge.vibrato; assert.equal(q.g.bridge.holes.length, 2 + n, `${k}: the bridge posts and the casting's screws`); assert.ok(!q.g.cuts.some((c) => c.ref === 'bridge')); assert.ok(q.g.fit.range, `${k}: saddle height`);
    for (const h of screws) assert.ok(pointInPoly(h, u.frame) && distToPoly(h, u.frame).d > h.d / 2 + 1, `${k}: each screw goes through the casting`);
    assert.ok(Math.abs(bbox(u.frame).w - (k === 'bigsbyB5' || k === 'bigsbyB50' ? 93.8 : 92.1)) < 0.4, `${k}: as wide as its maker says`); assert.ok(Math.abs(bbox(u.frame).y1 - u.front) < 0.5, `${k}: as long`);
    for (const [x, z] of u.plate ? u.plate.holes : []) assert.ok(Math.abs(x) < u.plate.half && z < u.plate.h);
  }
});

test('a Bigsby’s screw holes are on the template and in the vector file, and its hinge plate’s are spelled out', () => {
  const q = make('bigsbyB50'), t = buildTemplates(q.d, q.g), at = q.g.bridge.holes.filter((h) => h.kind === 'mount'); assert.equal(at.length, 4); assert.ok(t.sheets.length > 0);
  const top = JSON.stringify(buildCncVectors(q.d, q.g)); for (const h of at) assert.ok(top.includes('"r":' + h.d / 2) || top.includes('"d":' + h.d), 'its circle: ' + top.slice(0, 0)); assert.ok(/4\.37/.test(top), 'on a layer of its size');
  const b7 = make('bigsbyB7'), say = runChecks(b7.d, b7.g).find((c) => /Drill the end of the body/.test(c.title)); assert.ok(/33\.1 mm|1\.303 in/.test(say.detail) && /not in any file/.test(say.detail), say.detail);
});

test('the checks say when a Bigsby does not fit the body', () => {
  assert.ok(titles(make('bigsbyB7')).some((t) => /^ok: The Bigsby’s casting ends/.test(t)));
  assert.ok(titles(make('bigsbyB7', (d) => ({ ...d, bridge: { ...d.bridge, params: { tip: 230 } } }))).some((t) => /^warn: The Bigsby runs into the bridge/.test(t)));
  assert.ok(titles(make('bigsbyB5', (d) => ({ ...d, bridge: { ...d.bridge, params: { frontBehind: 110 } } }))).some((t) => /^warn: The Bigsby hangs over the end/.test(t)));
  const carved = (k) => titles(make(k, (d) => ({ ...d, body: { ...d.body, thickness: 50, carve: { ...d.body.carve, on: true } } })));
  assert.ok(carved('bigsbyB5').some((t) => /needs a flat top/.test(t))); assert.ok(!carved('bigsbyB7').some((t) => /needs a flat top/.test(t)));
});

const carvedGuard = () => make('bigsbyB7', (d) => ({ ...d, body: { ...d.body, thickness: 50, carve: { ...d.body.carve, on: true } }, plates: [startingGuard(d, 'floating', 'pl1')] }));
test('a floating pickguard goes round the pickups, takes no wood screws from the carve, and its clip reaches the edge', () => {
  const q = carvedGuard(), p = q.g.plates[0], b = p.float.bracket;
  for (const u of q.g.pickups) assert.ok(regionArea(intersect(u.body, p.outer)) < 0.01, 'clear of the pickups');
  assert.equal(p.holes.length, 2); assert.equal(p.float.posts.length, 1); assert.ok(p.float.posts[0].y > b.y, 'the other screw is nearer the neck');
  assert.ok(b.ok && b.reach >= b.from && b.reach <= b.to); assert.ok(distToPoly(b.edge, q.g.outline).d < 0.01); assert.ok(Math.abs(Math.hypot(b.dir.x, b.dir.y) - 1) < 1e-9);
  const say = titles(q); assert.ok(say.some((t) => /^ok: The floating pickguard floats/.test(t))); assert.ok(!say.some((t) => /hangs over the carved slope|sits over/.test(t)));
  // dragged too far in, the slot no longer takes the screw
  const far = placeScrew(q.d, q.g, 'pl1', b.screw, { x: b.x + b.dir.x * 45, y: b.y + b.dir.y * 45 }); assert.ok(titles({ d: far, g: derive(far, { tol: 0.01 }) }).some((t) => /^warn: The clip of the floating pickguard does not reach/.test(t)));
  const high = { ...q.d, plates: [{ ...q.d.plates[0], float: { lift: 16 } }] }; assert.ok(titles({ d: high, g: derive(high, { tol: 0.01 }) }).some((t) => /side screw sits too near/.test(t)));
  assert.ok(buildTemplates(q.d, q.g).sheets.some((s) => /Floating pickguard/.test(s.name)), 'and it has a pattern');
});
test('its clip is drawn at the published sizes', () => {
  const q = carvedGuard(), p = q.g.plates[0], t = hardwareTriangles(floatSolids(p, 50, q.g.topAt)), z = t.metal.positions.filter((_, i) => i % 3 === 2);
  assert.ok(Math.abs(Math.min(...z) - (50 + p.float.lift - B.side)) < 1e-6); assert.ok(z.every(Number.isFinite) && t.dark.positions.length > 0);
});

test('the lipstick pickup: the rout off the drawing, two holes 71 mm apart, a round-ended tube', () => {
  const P = PICKUPS.lipstick, d = normalizeDesign({ ...defaultDesign(), pickups: [{ ...makePickup('lipstick', 'neck'), x: 0, angle: 0 }] }), g = derive(d, { tol: 0.01 }), b = bbox(g.pickups[0].route);
  assert.ok(Math.abs(b.w - 83.3) < 0.02 && Math.abs(b.h - 17.8) < 0.02); assert.equal(g.pickupHoles.length, 2); assert.ok(Math.abs(Math.abs(g.pickupHoles[0].x - g.pickupHoles[1].x) - 71) < 1e-6);
  assert.equal(P.basis, 'scaled'); assert.equal(P.depthBasis, 'assumed');
  const t = hardwareTriangles(pickupSolids(d.pickups[0], P, (q) => q, 44, false, false)).metal.positions, x = t.filter((_, i) => i % 3 === 0), z = t.filter((_, i) => i % 3 === 2);
  assert.ok(Math.abs(Math.max(...x) - 81.95 / 2) < 0.1 && Math.abs(Math.max(...z) - 44 - 7.95) < 0.1);
  assert.ok(bridgeSolids(make('bigsbyB7').g, 'bigsbyB7', 44, 60).length > 30);
});
