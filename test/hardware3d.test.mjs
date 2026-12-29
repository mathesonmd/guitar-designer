// The hardware of the 3D picture (src/model/hardware3d.js).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { defaultDesign } from '../src/model/design.js';
import { derive } from '../src/model/derive.js';
import { BRIDGES } from '../src/data/bridges.js';
import { PICKUPS } from '../src/data/pickups.js';
import { KNOB_SHAPES } from '../src/data/hardware3d.js';
import { cleanLooks, LOOKS_START } from '../src/data/colors.js';
import { bridgeSolids, pickupFrame, pickupSolids, knobSolids, controlTop, screwHead, hardwareTriangles } from '../src/model/hardware3d.js';

const volume = (t) => { let v = 0; const p = t.positions; for (let i = 0; i < p.length; i += 9) { const [a, b, c, d, e, f, g, h, j] = p.slice(i, i + 9); v += (a * (e * j - f * h) - b * (d * j - f * g) + c * (d * h - e * g)) / 6; } return v; };
const span = (t, k) => { let lo = Infinity, hi = -Infinity; for (let i = k; i < t.positions.length; i += 3) { lo = Math.min(lo, t.positions[i]); hi = Math.max(hi, t.positions[i]); } return [lo, hi]; };
// no hole in the numbers, every face turned outward, and its shading on the same side as its face
function sound(solids, what) {
  for (const s of solids) {
    const [t] = Object.values(hardwareTriangles([s])); assert.ok(t.positions.length && [...t.positions, ...t.normals].every(Number.isFinite), `${what}: ${s.k}`);
    if (s.k !== 'turn' || s.profile[s.profile.length - 1][0] === 0) { if (s.k !== 'turn') assert.ok(volume(t) > 0, `${what}: a ${s.k} turned inside out`); }
    for (let i = 0; i < t.positions.length; i += 9) { const p = t.positions.slice(i, i + 9), n = t.normals.slice(i, i + 9), u = [p[3] - p[0], p[4] - p[1], p[5] - p[2]], v = [p[6] - p[0], p[7] - p[1], p[8] - p[2]], f = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]], l = Math.hypot(...f); if (l > 1e-6) assert.ok((f[0] * (n[0] + n[3] + n[6]) + f[1] * (n[1] + n[4] + n[7]) + f[2] * (n[2] + n[5] + n[8])) / l > 0, `${what}: ${s.k} shaded from the wrong side`); }
  }
}

test('knobs are their published sizes', () => {
  for (const [k, s] of Object.entries(KNOB_SHAPES)) { const solids = knobSolids(k, 0, 0, 10), t = hardwareTriangles(solids).knobs, [a, b] = span(t, 0), [c, d] = span(t, 2); sound(solids, k); assert.ok(Math.abs(b - a - s.d) < 0.15, `${k}: ${b - a} across`); assert.ok(Math.abs(d - c - s.h) < 0.06, `${k}: ${d - c} tall`); }
  sound(screwHead(3, 4, 5, 6), 'screw');
  for (const c of [{ kind: 'jack', x: 1, y: 2, d: 9.5 }, { kind: 'switch', x: 1, y: 2, d: 12.7, angle: 30 }, { kind: 'switch', x: 1, y: 2, d: 0 }]) sound(controlTop(c, 40), c.kind);
  assert.equal(cleanLooks({ knobShape: 'dome' }).knobShape, 'dome'); assert.equal(cleanLooks({ knobShape: 'toString' }).knobShape, LOOKS_START.knobShape);
});

test('every bridge has its saddles under the strings, stands on the body, and faces outward', () => {
  for (const type of Object.keys(BRIDGES)) {
    const d = defaultDesign(); d.bridge = { ...d.bridge, type, params: { ...(BRIDGES[type].params || {}) } }; const g = derive(d), T = d.body.thickness, tall = BRIDGES[type].tall, zs = T + (tall ? tall + 2 : 8), solids = bridgeSolids(g, type, T, zs);
    if (type === 'none') { assert.equal(solids.length, 0); continue; }
    sound(solids, type); const { metal } = hardwareTriangles(solids); assert.ok(span(metal, 2)[0] >= T - (g.bridge.vibrato && g.bridge.vibrato.plate ? g.bridge.vibrato.plate.h : 1.01), type); // (a hinged Bigsby's plate hangs down the end of the body)
    for (const s of g.strings) { let top = 0; for (let i = 0; i < metal.positions.length; i += 9) { const p = metal.positions.slice(i, i + 9), xs = [p[0], p[3], p[6]], ys = [p[1], p[4], p[7]]; if (Math.min(...xs) <= s.saddle.x + 0.01 && Math.max(...xs) >= s.saddle.x - 0.01 && Math.min(...ys) <= s.saddle.y + 0.5 && Math.max(...ys) >= s.saddle.y - 0.5) top = Math.max(top, p[2], p[5], p[8]); } assert.ok(Math.abs(top - zs) < 0.35, `${type}: ${top - T} under a string at ${zs - T}`); }
  }
});

test('pickups: a pole for each string where they show, a plain cover on a T-style neck pickup, and nothing made up for the rest', () => {
  for (const [type, def] of Object.entries(PICKUPS)) for (const covered of [false, true]) {
    const solids = pickupSolids({ type }, def, (q) => q, 44, covered, true); if (!solids) { assert.ok(!def.poles || !def.outline({}) || type === 'slot', type); continue; }
    sound(solids, type); const poles = solids.filter((s) => s.part === 'steel').length; assert.equal(poles, type === 'humbucker' && !covered ? 12 : (type === 'teleNeck' && covered) || def.tube ? 0 : def.poles, type);
  }
});

test('a slanted pickup, and a turned switch, lie the way their routs do', () => {
  const d = defaultDesign(), a = -0.157; Object.assign(d.pickups[0], { type: 'lipstick', rout: null, angle: a });
  const g = derive(d), own = d.pickups[0], at = pickupFrame(own), bar = pickupSolids(own, PICKUPS.lipstick, at, 44, false, false).find((s) => s.k === 'bar');
  assert.ok(Math.abs(Math.atan2(bar.b[1] - bar.a[1], bar.b[0] - bar.a[0]) - a) < 1e-9);
  const body = g.pickups[0].body, own2 = PICKUPS.lipstick.outline(own).map(at); body.forEach((q, i) => assert.ok(Math.hypot(q.x - own2[i].x, q.y - own2[i].y) < 1e-9));
  const lever = controlTop({ type: 'toggleShort', angle: Math.PI / 2, x: 0, y: 0, d: 12 }, 'dome', 44).find((s) => s.k === 'bar'), run = [lever.b[0] - lever.a[0], lever.b[1] - lever.a[1]];
  assert.ok(Math.abs(run[0]) > 3.9 && Math.abs(run[1]) < 0.01, run.join(' '));
});
