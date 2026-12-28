// The flat neck plate and the back roundover that gets small beside it (src/model/neckplate.js, src/export/easedslab.js).
import { test, before } from 'node:test';
import assert from 'node:assert/strict';
import * as rc from 'replicad';
import start from 'replicad-opencascadejs';
import { defaultDesign, normalizeDesign, seatOnPocket, STARTERS } from '../src/model/design.js';
import { derive } from '../src/model/derive.js';
import { buildLayers } from '../src/model/solid.js';
import { buildBodyMesh, meshVolume } from '../src/model/mesh.js';
import { runChecks } from '../src/model/checks.js';
import { plateSits, easedRound } from '../src/model/neckplate.js';
import { buildBodySolid, toSTL } from '../src/export/step.js';
import { bbox, distToPoly, pointInPoly } from '../src/core/poly.js';

let oc;
before(async () => { oc = await start(); rc.setOC(oc); });
const IN = 25.4, KEYS = Object.keys(STARTERS);
const body = (key, R, plate = {}) => { const d = defaultDesign(); d.outline = seatOnPocket(JSON.parse(JSON.stringify(STARTERS[key].outline)), d.neck); d.body.roundBack = R; d.neck.plate = { ...d.neck.plate, on: true, ...plate }; return d; };
const loopsAt = (layers, z) => { const L = layers.layers.find((l) => z > l.z0 && z < l.z1); return { z: (L.z0 + L.z1) / 2, region: L.region }; };

test('the body stays one piece at every height beside the plate: no hairs of wood are left along the edge', () => {
  for (const kind of KEYS) { const d = body(kind, 12); const g = derive(d, { tol: 0.1 }); for (const L of buildLayers(d, g).layers) if (L.z1 <= 12) assert.equal(L.region.length, 1, `${kind} at ${L.z0}`); }
});

test('the plate is made round the screws: 2 x 2 1/2 in on the usual pattern, and it follows a screw that is moved', () => {
  const d = body('tstyle', 3), g = derive(d), b = bbox(g.neckPlate.outline);
  assert.ok(Math.abs(b.w - 2 * IN) < 0.02 && Math.abs(b.h - 2.5 * IN) < 0.02, `${b.w} x ${b.h}`);
  const e = JSON.parse(JSON.stringify(d)); e.neck.washers.spots[3] = { x: 0, y: -9, extra: 0 };
  const h = derive(e), was = g.neckScrews[3]; assert.ok(pointInPoly(was, g.neckPlate.outline) && !pointInPoly(was, h.neckPlate.outline), 'its end is slanted with the screws'); for (const s of h.neckScrews) assert.ok(distToPoly(s, h.neckPlate.outline).d > IN / 4 - 0.02 && pointInPoly(s, h.neckPlate.outline));
  assert.equal(derive(defaultDesign()).neckPlate, null); assert.equal(derive(defaultDesign()).backRound.eased, null);
});
test('the back roundover is small beside the plate, full away from it, and changes evenly between, on every body', () => {
  for (const key of KEYS) for (const R of [6.35, 12.7]) {
    const d = body(key, R), g = derive(d, { tol: 0.01 }), e = g.backRound.eased; assert.ok(e, key); assert.ok(plateSits(g, d.body.thickness).flat, `${key} ${R}: ${JSON.stringify(plateSits(g, 44))}`);
    let was = null; for (let s = 0; s <= e.S + 1; s += 1) { const r = e.radiusAt(s); assert.ok(r >= e.small - 1e-9 && r <= R + 1e-9); if (was !== null) assert.ok(Math.abs(r - was) < (1.7 * (R - e.small)) / e.taper, 'no jump'); was = r; }
    // measured on the sliced solid itself, on the back's flat
    const { z, region } = loopsAt(buildLayers(d, { ...g, cuts: [], holes: [] }), 0.02); let small = 0, full = 0;
    for (const q of region[0].outer) { const at = distToPoly(q, g.outline), r = e.radiusOn(g.outline, at), want = r - Math.sqrt(r * r - (r - z) ** 2); if (r === e.small) small++; if (r === R) full++; if (r === e.small) assert.ok(Math.abs(at.d - want) < 0.05, `${key} ${R}: ${at.d} for ${want}`); else assert.ok(at.d > want - 0.6 && at.d < want + 0.8, `${key} ${R}: ${at.d} for ${want}`); }
    assert.ok(small > 5 && full > 20);
  }
});
test('the 3D picture holds the same wood as the slices, and more than with the full roundover all round', () => {
  for (const key of KEYS) { const d = body(key, 12.7), g = derive(d, { tol: 0.05 }), s = buildLayers(d, g), m = meshVolume(buildBodyMesh(s, g.outline)); assert.ok(Math.abs(m / s.volume - 1) < 1e-4, `${key} ${m / s.volume}`);
    const plain = { ...d, neck: { ...d.neck, plate: { ...d.neck.plate, ease: false } } }, p = derive(plain, { tol: 0.05 }); assert.equal(p.backRound.eased, null); assert.ok(s.volume > buildLayers(plain, p).volume + 2000); }
});
test('where the roundover ends can be put by hand on either side, and never past the end of the body under the neck', () => {
  const d = body('doublecut', 12.7), g = derive(d), e = g.backRound.eased, further = e.point(e.from + e.len + 40);
  const h = derive(body('doublecut', 12.7, { to: further })).backRound.eased; assert.ok(Math.abs(h.len - e.len - 40) < 0.5); assert.ok(Math.abs(h.from - e.from) < 0.01);
  const over = e.point(e.from + 5), k = derive(body('doublecut', 12.7, { to: over })).backRound.eased; assert.ok(k.len < e.len && k.len > 10, `${k.len}`);
  const c = normalizeDesign({ ...d, neck: { ...d.neck, plate: { on: true, from: { x: 'a' }, taper: 1e9 } } }).neck.plate; assert.equal(c.from, null); assert.equal(c.taper, 200);
});
test('the checks say when a plate would not sit flat', () => {
  const says = (d) => runChecks(d, derive(d)).filter((f) => f.ref === 'neckplate').map((f) => f.level + ' ' + f.title);
  assert.match(says(body('jstyle', 12.7))[0], /^ok .*flat/); assert.match(says(body('jstyle', 12.7, { ease: false }))[0], /^warn .*roundover/);
  const b = body('jstyle', 3); b.body.backBevel = { ...b.body.backBevel, on: true, width: 25, drop: 8 }; assert.match(says(b)[0], /^warn .*carved/);
  assert.match(says(body('jstyle', 3, { margin: 20 }))[0], /^warn .*edge of the body/); assert.equal(says(defaultDesign()).length, 0);
});
for (const key of KEYS) test(`${key}: the CAD solid with a changing roundover is sound and matches the slices`, async () => {
  for (const R of [3.175, 6.35, 12.7]) {
    const d = body(key, R), g = derive(d, { tol: 0.005 }), slices = buildLayers(d, g), cad = buildBodySolid(rc, oc, d, g, { expectVolume: slices.volume });
    assert.ok(cad.valid); assert.ok(Math.abs(cad.volume / slices.volume - 1) < 0.001, `${key} ${R}: ${((cad.volume / slices.volume - 1) * 100).toFixed(3)}%`);
    if (R === 6.35) await sound(cad, slices.volume);
  }
});
test('with a bevel on both edges and contours on, it still builds', () => {
  const d = body('jstyle', 6.35); d.body.edgeBevel = { ...d.body.edgeBevel, on: true, width: 14, drop: 6 }; d.contours.arm.on = true; d.contours.belly.on = true;
  const g = derive(d, { tol: 0.005 }), s = buildLayers(d, g), cad = buildBodySolid(rc, oc, d, g, { expectVolume: s.volume }); assert.ok(cad.valid && Math.abs(cad.volume / s.volume - 1) < 0.001);
});
test('a back roundover too large for the engine to roll is built into the slab instead', () => {
  const d = body('tstyle', 6.35, { on: false }), g = derive(d, { tol: 0.005 }), s = buildLayers(d, g), cad = buildBodySolid(rc, oc, d, g, { expectVolume: s.volume });
  assert.ok(cad.valid && Math.abs(cad.volume / s.volume - 1) < 0.001); assert.ok(cad.held < 0.99 && cad.held > 0.1);
});
// every edge of the mesh is shared by exactly two triangles, and it holds the volume it should
async function sound(cad, volume) {
  const out = toSTL(cad.shape).data, v = new DataView(out.buffer), n = v.getUint32(80, true), seen = new Map(); let vol = 0;
  const at = (o) => [v.getFloat32(o, true), v.getFloat32(o + 4, true), v.getFloat32(o + 8, true)], id = (p) => p.map((q) => Math.round(q * 1e3)).join();
  for (let i = 0; i < n; i++) { const o = 84 + i * 50 + 12, t = [at(o), at(o + 12), at(o + 24)], k = t.map(id); vol += (t[0][0] * (t[1][1] * t[2][2] - t[1][2] * t[2][1]) - t[0][1] * (t[1][0] * t[2][2] - t[1][2] * t[2][0]) + t[0][2] * (t[1][0] * t[2][1] - t[1][1] * t[2][0])) / 6; if (new Set(k).size < 3) continue; for (const [a, b] of [[0, 1], [1, 2], [2, 0]]) { const e = k[a] < k[b] ? `${k[a]}|${k[b]}` : `${k[b]}|${k[a]}`; seen.set(e, (seen.get(e) || 0) + (k[a] < k[b] ? 1 : -1)); } }
  assert.equal([...seen.values()].filter((q) => q !== 0).length, 0, 'no holes'); assert.ok(Math.abs(vol / volume - 1) < 0.002);
}
