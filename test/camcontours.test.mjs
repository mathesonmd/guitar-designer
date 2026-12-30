// The contours cut by our own toolpaths (src/cam): arm and belly cuts, bevels round the edge, deep cutaways at the horns, a carved
// top and a shaped heel, each cut on paper from its G-code and held against the CAD solid the heights were measured from.
import { test, before } from 'node:test';
import assert from 'node:assert/strict';
import * as rc from 'replicad';
import start from 'replicad-opencascadejs';
import { shaped, job } from './cam-help.mjs';
import { contourSolid, reliefOf } from '../src/export/cutplan.js';
import { cutaways, makeSection } from '../src/model/bevelsections.js';
import { newHeel } from '../src/model/heel.js';
import { expandOutline } from '../src/core/path.js';
import { derive } from '../src/model/derive.js';
import { signedDist, signedArea as area } from '../src/core/poly.js';
import { expandArcs } from '../src/core/arcfit.js';
import { readGcode } from '../src/cam/simulate.js';

let cad; before(async () => { const oc = await start(); rc.setOC(oc); cad = { rc, oc }; });
const skin = (d, g, bare) => reliefOf(contourSolid(cad, d, g), bare, 0.5);
const arms = (d) => { d.contours.arm.on = true; d.contours.belly.on = true; };
const horns = (d) => { d.body.edgeBevel = { ...d.body.edgeBevel, on: true, width: 12, drop: 5 }; const g = derive(d, { tol: 0.02 }), c = cutaways(expandOutline(d.outline), g.neckHalf(g.heelY + 38), g.heelY); d.body.bevelSections = Object.entries(c).map(([k, s]) => makeSection(k, k, s.a, s.b, { width: 26, drop: 14 })); };
const ways = (r) => Object.fromEntries(r.sides.map((s) => [s.side, s.steps.flatMap((q) => (q.how || []).map((h) => h.way))]));
// `left`: how much wood may stand where a round nose cannot reach into a corner the drawing has
const clean = (r, name, left) => { for (const c of r.checks) { assert.deepEqual(c.bad, [], name); assert.deepEqual(c.crashes, [], `${name}: a fast move meets wood`); assert.ok(c.deep < 0.12, `${name}, ${c.title}: ${c.deep} mm too deep at ${JSON.stringify(c.deepAt)}`); assert.ok(c.proud < left, `${name}, ${c.title}: ${c.proud} mm left standing at ${JSON.stringify(c.proudAt)}`); assert.ok(c.proudArea < 120, `${name}, ${c.title}: ${c.proudArea} square mm left standing`); } assert.ok(r.ok, name); };

test('arm and belly cuts: level passes along the arm bevel, passes round the edge in the belly', () => {
  const { r } = job(shaped('doublecut', arms), {}, skin), w = ways(r); clean(r, 'doublecut', 0.35); assert.deepEqual(w, { top: ['level'], back: ['edge'] });
  // along the bevel, a pass hardly rises or falls: that is what leaves few marks
  const f = r.files[0], ball = readGcode(f.text).moves.filter((m) => m.tool === 2 && m.g === 1 && m.from.z < 0 && m.to.z < 0); let flat = 0, all = 0; for (const m of ball) { const l = Math.hypot(m.to.x - m.from.x, m.to.y - m.from.y); all += l; if (Math.abs(m.to.z - m.from.z) < 0.1 * l) flat += l; } assert.ok(flat > 0.6 * all, `${((100 * flat) / all).toFixed(0)}% of it near level`);
});
test('with the grain, or one way only, the same shape comes out', () => {
  const { r } = job(shaped('jstyle', arms), { passes: 'grain', oneWay: true }, skin); clean(r, 'jstyle', 0.35); assert.deepEqual(ways(r), { top: ['grain'], back: ['grain'] });
});
test('a bevel all round with deep cutaways at the horns', () => { const { r } = job(shaped('doublecut', horns), {}, skin); clean(r, 'cutaways', 0.9); assert.ok(ways(r).top.includes('edge')); });
test('a carved top', () => { const { r } = job(shaped('tstyle', (d) => { d.body.carve = { ...d.body.carve, on: true }; }), {}, skin); clean(r, 'carved', 0.35); });
test('a shaped heel on the back', () => { const { r } = job(shaped('jstyle', (d) => { d.body.heel = newHeel(); }), {}, skin); clean(r, 'heel', 0.9); });
test('the last strip before the edge, which the app\'s own check passes over, is as good as the rest', () => {
  const { r, plan } = job(shaped('jstyle', (d) => { d.body.heel = newHeel(); }), {}, skin), k = r.sides.findIndex((s) => s.side === 'back'), s = plan.relief.back, c = r.checks[k].cut, body = plan.body.map((q) => ({ x: plan.W - q.x, y: q.y })), sign = Math.sign(signedDist({ x: plan.W / 2, y: plan.L / 2 }, body)), e = [];
  const at = (q, X, Y) => { const a = X / q.dx - 0.5, b = Y / q.dy - 0.5, i = Math.floor(a), j = Math.floor(b), u = a - i, v = b - j, z = (m, n) => q.z[n * q.nx + m]; return (1 - v) * ((1 - u) * z(i, j) + u * z(i + 1, j)) + v * ((1 - u) * z(i, j + 1) + u * z(i + 1, j + 1)); };
  for (let Y = 2; Y < plan.L - 2; Y += 0.7) for (let X = 2; X < plan.W - 2; X += 0.7) { const w = at(s, X, Y); if (w > plan.T - 0.3) continue; const sd = sign * signedDist({ x: X, y: Y }, body); if (sd < 0.8 || sd > 3) continue; const v = at(c, X, Y); if (v > w - 3) e.push(v - w); }
  assert.ok(e.length > 500); const rms = Math.sqrt(e.reduce((a, v) => a + v * v, 0) / e.length); assert.ok(rms < 0.04, `${rms.toFixed(3)} mm`);
});
test('a bevel all round leaves the flat middle alone', () => {
  const { plan } = job(shaped('doublecut', horns), {}, skin), loops = plan.ordered.find((q) => q.side === 'top').paths.filter((q) => q.layer === 'TOP_CONTOUR_AREA').map((q) => Math.abs(area(expandArcs(q.verts, true, 0.01)))).sort((x, y) => y - x);
  assert.ok(loops.length >= 2, `${loops.length} lines`); assert.ok(loops[1] > 0.4 * loops[0], 'the flat is a hole in the area that is cut');
});
