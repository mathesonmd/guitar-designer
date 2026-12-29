// Carved tops: the surface, its topographic lines, the pulls, the files and the checks (model/carve.js).
import test from 'node:test';
import assert from 'node:assert/strict';
import { defaultDesign, normalizeDesign, STARTERS } from '../src/model/design.js';
import { derive } from '../src/model/derive.js';
import { buildLayers } from '../src/model/solid.js';
import { topoLines, grabPull, movePull, turnCarve, carveDepth, valueAt } from '../src/model/carve.js';
import { buildTemplates } from '../src/model/templates.js';
import { buildCncVectors } from '../src/export/cnc.js';
import { runChecks } from '../src/model/checks.js';
import { pointInPoly, distToPoly } from '../src/core/poly.js';

const make = (key, carve = {}, more = (d) => d) => { let d = defaultDesign(); if (key) d.outline = STARTERS[key].outline; d.body.carve = { ...d.body.carve, on: true, ...carve }; d = normalizeDesign(more(d)); return { d, g: derive(d, { tol: 0.01 }) }; };
let seed = 7; const rnd = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
const crosses = (a, b) => { const s = (p, q, r) => (q.x - p.x) * (r.y - p.y) - (q.y - p.y) * (r.x - p.x); for (let i = 1; i < a.length; i++) for (let j = 1; j < b.length; j++) { const p = a[i - 1], q = a[i], r = b[j - 1], t = b[j]; if (Math.max(p.x, q.x) < Math.min(r.x, t.x) || Math.max(r.x, t.x) < Math.min(p.x, q.x) || Math.max(p.y, q.y) < Math.min(r.y, t.y) || Math.max(r.y, t.y) < Math.min(p.y, q.y)) continue; if (s(p, q, r) * s(p, q, t) < 0 && s(r, t, p) * s(r, t, q) < 0) return true; } return false; };

test('every starting shape can be carved: flat in the middle, level at the rim, and only ever lower on the way out', () => {
  for (const k of Object.keys(STARTERS)) {
    const { g } = make(k), f = g.carve; assert.ok(!f.why, `${k}: ${f.why}`);
    for (const p of f.rim) assert.ok(Math.abs(f.depth(p.x, p.y) - f.drop) < 0.01, `${k}: the rim is ${f.depth(p.x, p.y)} down`);
    assert.ok(g.topAt(0, 20) < 0.02, `${k}: flat at the bridge`);
    for (const t of topoLines(f)) for (const l of t.lines) for (const p of l) assert.ok(Math.abs(f.depth(p.x, p.y) - t.d) < 0.06, `${k}: the ${t.d} line is at ${f.depth(p.x, p.y)}`);
  }
});

test('turning it on puts away the top bevel and the arm bevel', () => {
  let d = defaultDesign(); d.body.edgeBevel.on = true; d.contours.arm.on = true; d = normalizeDesign(turnCarve(d, true));
  assert.equal(d.body.edgeBevel.on, false); assert.equal(d.contours.arm.on, false); assert.equal(defaultDesign().body.carve.on, false);
});

test('a pulled line passes through the place it was pulled to, and hard pulls never cross or crease the lines', () => {
  const { d, g } = make('doublecut'), f = g.carve, line = topoLines(f)[2], from = line.lines[0][Math.floor(line.lines[0].length * 0.3)];
  const got = grabPull(f, [], from, 1), to = { x: from.x + 7, y: from.y + 3 }, pulls = movePull(f, got.pulls, got.i, to), again = make('doublecut', { pulls }).g.carve;
  assert.ok(Math.abs(again.depth(pulls[0].x, pulls[0].y) - line.d) < 0.08, `the line is ${again.depth(pulls[0].x, pulls[0].y)} down where it was put`);
  for (let n = 0; n < 12; n++) {
    let list = [], h = f; for (let k = 0; k < 3; k++) { const all = topoLines(h).flatMap((t) => t.lines), l = all[Math.floor(rnd() * all.length)], p = l[Math.floor(rnd() * l.length)], q = grabPull(h, list, p, 2); if (!q) continue; list = movePull(h, q.pulls, q.i, { x: p.x + (rnd() - 0.5) * 70, y: p.y + (rnd() - 0.5) * 70 }); }
    h = make('doublecut', { pulls: list }).g.carve; const T = topoLines(h);
    for (let i = 1; i < T.length; i++) for (const a of T[i - 1].lines) for (const b of T[i].lines) assert.ok(!crosses(a, b), `lines ${T[i - 1].d} and ${T[i].d} cross (${JSON.stringify(list)})`);
    for (const p of h.rim) assert.ok(Math.abs(h.depth(p.x, p.y) - h.drop) < 0.01);
  }
  assert.ok(d.body.carve.pulls.length === 0);
});

test('the slope is smooth: no kink anywhere along a walk across it', () => {
  const f = make('blank').g.carve; let worst = 0;
  for (let k = 0; k < 24; k++) { const a = (k / 24) * 2 * Math.PI, z = []; for (let r = 0; r < 260; r += 0.5) { const p = { x: r * Math.cos(a), y: 10 + r * Math.sin(a) }; if (!pointInPoly(p, f.rim) || distToPoly(p, f.rim).d < 1) break; z.push(f.depth(p.x, p.y)); } for (let i = 2; i < z.length; i++) worst = Math.max(worst, Math.abs(z[i] - 2 * z[i - 1] + z[i - 2]) / 0.25); }
  assert.ok(worst < 0.09, `curvature ${worst} per mm`);
});

test('the slope drawn from the side is the slope that is built, dip and all', () => {
  const { g } = make('tstyle', { dip: 1.5 }), c = g.carve.c;
  assert.equal(carveDepth(c, 0), 0); assert.ok(Math.abs(carveDepth(c, 1) - c.drop) < 1e-6); assert.ok(Math.abs(carveDepth(c, c.dipAt) - (c.drop + 1.5)) < 0.02);
  assert.ok(Math.abs(carveDepth(c, valueAt(c, 3)) - 3) < 0.01);
});

test('the sliced solid loses the wood above the carve', () => {
  const { d, g } = make('jstyle'), bare = { ...g, cuts: [], holes: [] }, flat = { ...bare, carve: null }, lost = buildLayers(d, flat).volume - buildLayers(d, bare).volume; let sum = 0, f = g.carve;
  for (let x = g.bbox.x0 + 1; x < g.bbox.x1; x += 2) for (let y = g.bbox.y0 + 1; y < g.bbox.y1; y += 2) if (pointInPoly({ x, y }, g.outline)) sum += 4 * f.at(x, y);
  assert.ok(Math.abs(lost - sum) / sum < 0.015, `${lost} against ${sum}`);
});

test('the CNC file carries the lines as guides, named with their depth, inside the body', () => {
  const { d, g } = make('blank'), top = buildCncVectors(d, g).files.find((q) => q.side === 'top'), names = top.layers.map((l) => l.name);
  assert.ok(names.includes('TOP_CARVE_FLAT_MIDDLE') && names.includes('TOP_CARVE_LINE_1.50MM_DEEP') && names.some((n) => /^TOP_CARVE_RIM_/.test(n)));
  for (const l of top.layers.filter((q) => /CARVE/.test(q.name))) assert.equal(top.paths.filter((p) => p.layer === l.name).length, l.count, l.name);
  for (const p of top.paths.filter((q) => /CARVE/.test(q.layer))) for (const v of p.verts) assert.ok(pointInPoly(v, g.outline), p.layer);
});

test('a template for each step: the rim first, each one inside the last, and none when turned off', () => {
  const { d, g } = make('blank'), of = (t) => t.sheets.filter((s) => s.id.startsWith('carve')), list = of(buildTemplates(d, g)), area = (s) => (s.bbox.x1 - s.bbox.x0) * (s.bbox.y1 - s.bbox.y0);
  assert.equal(list.length, topoLines(g.carve).length + 1);
  for (let i = 1; i < list.length; i++) assert.ok(area(list[i]) < area(list[i - 1]), list[i].id);
  assert.equal(of(buildTemplates({ ...d, tooling: { ...d.tooling, carveSteps: false } }, g)).length, 0);
});

test('the checks speak up: a back cavity under thin wood, and a bridge off the flat', () => {
  const said = (q) => runChecks(q.d, q.g).filter((c) => c.level !== 'ok').map((c) => c.title).join('\n');
  assert.match(said(make('doublecut')), /carved top/);
  const small = { nodes: [[-20, 40], [20, 40], [20, 120], [-20, 120]].map(([x, y]) => ({ x, y, type: 'corner' })) };
  assert.match(said(make('doublecut', { flat: small })), /bridge sits on the carved slope/);
});

test('the starting flat holds two humbuckers and a tune-o-matic on every starting body', async () => {
  const { STARTERS: S, makePickup, makeBridge, defaultDesign: start, normalizeDesign: tidy } = await import('../src/model/design.js'), { runChecks } = await import('../src/model/checks.js'), { derive: make } = await import('../src/model/derive.js');
  for (const k of Object.keys(S)) {
    const d = start(); d.outline = JSON.parse(JSON.stringify(S[k].outline)); d.body.carve.on = true; d.controls = []; d.cavities = []; d.bridge = makeBridge('tom');
    d.pickups = [{ ...makePickup('humbucker'), x: 0, y: 34 }, { ...makePickup('humbucker'), x: 0, y: 132 }];
    const t = tidy(d); assert.deepEqual(runChecks(t, make(t)).filter((c) => /carved slope/.test(c.title)).map((c) => c.title), [], k);
  }
});
