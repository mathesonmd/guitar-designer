// Drawing cleanly (src/model/snap.js): what points and handles settle on, and one side made straight, level or upright.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { snapSpot, snapHandle, marksFor, setSide, sideIs, smooth, keepRunning, runsOn, gridStep, GRID_STEPS, SNAP_START } from '../src/model/snap.js';
import { setKind, flattenNodes } from '../src/core/path.js';
import { defaultDesign } from '../src/model/design.js';
import { derive } from '../src/model/derive.js';

const N = (x, y, ix = 0, iy = 0, ox = 0, oy = 0, k = 's') => ({ x, y, ix, iy, ox, oy, k });
// a rough pickguard: four points, all curves
const guard = () => [N(-40, 3, -5, -12, 6, 14), N(-36, 90, -10, -9, 12, 8), N(42, 96, -14, 3, 9, -5), N(47, -2, 6, 20, -20, -8)];

test('a point settles on the nearest mark each way, or on the grid, or stays where it is', () => {
  const marks = [{ x: 10, from: { x: 10, y: 50 } }, { y: 20, from: { x: 0, y: 20 } }];
  assert.deepEqual((({ x, y }) => [x, y])(snapSpot({ x: 11, y: 35 }, { marks, reach: 2 })), [10, 35]);
  const both = snapSpot({ x: 11, y: 19 }, { marks, reach: 2 }); assert.deepEqual([both.x, both.y, both.guides.length], [10, 20, 2]);
  assert.deepEqual((({ x, y }) => [x, y])(snapSpot({ x: 13, y: 38 }, { marks, step: 5, reach: 2 })), [15, 40]);
  assert.equal(snapSpot({ x: 10.4, y: 0 }, { marks: [{ x: 10.6, from: null }], step: 5, reach: 2 }).x, 10.6, 'a mark nearer than the grid line wins');
  assert.equal(snapSpot({ x: 10.1, y: 0 }, { marks: [{ x: 11.9, from: null }], step: 5, reach: 2 }).x, 10, 'and one farther off does not');
  assert.deepEqual((({ x, y }) => [x, y])(snapSpot({ x: 33.3, y: 7.7 }, { marks })), [33.3, 7.7]);
});

test('it can line up with the centerline, its own points, the pickups and the bridge', () => {
  const d = defaultDesign(), g = derive(d), marks = marksFor(g, guard(), 1), has = (k, v) => marks.some((m) => m[k] !== undefined && Math.abs(m[k] - v) < 1e-6);
  assert.ok(has('x', 0) && has('x', 42) && has('y', 96) && has('x', -42) && !has('y', 90), 'not with itself');
  const cut = g.cuts.find((c) => c.kind === 'pickup'), top = Math.max(...cut.poly.map((p) => p.y)); assert.ok(has('y', top), 'a pickup’s edge');
  const b = g.bridge.outlines[0]; assert.ok(has('y', Math.min(...b.map((p) => p.y))), 'the bridge’s edge');
});

test('a handle settles level, upright or straight at its neighbor, and only when it is close', () => {
  const l = snapHandle({ x: 20, y: 1 }); assert.ok(l.held && l.y === 0 && Math.abs(l.x - Math.hypot(20, 1)) < 1e-9);
  const u = snapHandle({ x: -0.8, y: -20 }); assert.ok(u.held && u.x === 0 && u.y < 0);
  assert.ok(!snapHandle({ x: 20, y: 5 }).held); assert.ok(snapHandle({ x: 20, y: 10.2 }, { toward: [{ x: 40, y: 20 }] }).held);
  const t = snapHandle({ x: 20, y: 12 }, { turn: true }); assert.ok(Math.abs(t.x - t.y) < 1e-9, 'held to an eighth of a turn');
  assert.ok(Math.abs(snapHandle({ x: 21, y: 0.4 }, { step: 5 }).x - 20) < 1e-9);
});

test('one side is made level, upright or straight, and curved again', () => {
  const g = guard(), up = setSide(g, 1, true, 'level'); assert.equal(up[1].y, up[2].y); assert.equal(up[1].y, 93); assert.deepEqual(sideIs(up, 1, true), { straight: true, level: true, upright: false });
  assert.equal(up[1].x, g[1].x); assert.deepEqual(up[0], g[0]);
  // the smooth points at its ends run on from it
  assert.ok(runsOn(up, 1, 'in', true) && runsOn(up, 2, 'out', true)); assert.ok(Math.abs(up[1].iy) < 1e-9 && up[1].ix < 0);
  const box = setSide(setSide(setSide(up, 0, true, 'upright'), 2, true, 'upright'), 3, true, 'level');
  for (const [s, k] of [[0, 'upright'], [1, 'level'], [2, 'upright'], [3, 'level']]) assert.ok(sideIs(box, s, true)[k], `side ${s} is still ${k}`);
  const poly = flattenNodes(box, true, 0.01); assert.ok(poly.every((p) => [box[0].x, box[2].x].some((x) => Math.abs(p.x - x) < 1e-6) || [box[0].y, box[1].y].some((y) => Math.abs(p.y - y) < 1e-6)), 'a true rectangle');
  const back = setSide(box, 1, true, 'curved'); assert.ok(back[1].ox > 1 && back[2].ix < -1 && back[1].oy === 0);
  assert.equal(setSide(g, 1, true, 'level', { step: 5 })[1].y, 95, 'on the grid');
  const s = setSide(g, 1, true, 'straight'); assert.deepEqual([s[1].x, s[1].y, s[2].x, s[2].y], [g[1].x, g[1].y, g[2].x, g[2].y]);
});

test('an end that cannot move stays, and the other comes to it', () => {
  const g = guard(); assert.equal(setSide(g, 0, false, 'level', { fixed: (i) => i === 0 })[1].y, 3); assert.equal(setSide(g, 0, false, 'level', { fixed: () => true }), null);
  assert.equal(setSide(g, 3, false, 'level'), null, 'an open line has no side past its last point');
  const half = [N(0, 100), N(-60, 90), N(-50, 0), N(0, -5)], center = (i) => i === 0 || i === 3;
  const u = setSide(half, 0, false, 'upright', { center }); assert.ok(u[0].x === 0); assert.equal(setSide(half, 0, false, 'level', { center })[0].x, 0);
});

test('a smooth point beside a straight side keeps running on from it when either end moves', () => {
  const g = setSide(guard(), 1, true, 'straight'), moved = g.map((n, i) => (i === 2 ? { ...n, y: n.y + 20 } : n)), kept = keepRunning(moved, g, 2, true);
  assert.ok(!runsOn(moved, 1, 'in', true) && runsOn(kept, 1, 'in', true) && runsOn(kept, 2, 'out', true)); assert.deepEqual(kept[3], moved[3]);
  // made smooth beside a straight side, its curve is turned to leave the side cleanly; without one it is as before
  const c = g.map((n, i) => (i === 2 ? { ...n, k: 'c', ox: 3, oy: -9 } : n)), sm = c.map((n, i) => (i === 2 ? smooth(c, 2, true) : n)); assert.ok(runsOn(sm, 2, 'out', true));
  const free = guard(); assert.deepEqual(smooth(free, 1, true), setKind(free[1], 's'));
  // a design from before is not turned by moving a point: its smooth point never ran on from the side
  const old = guard(); old[1].ox = 0; old[1].oy = 0; old[2].ix = 0; old[2].iy = 0; assert.deepEqual(keepRunning(old, old, 1, true), old);
});

test('the grid’s spacing follows the units, and is nothing when snapping to it is off', () => {
  assert.equal(gridStep(SNAP_START, 'mm'), 0); assert.equal(gridStep({ ...SNAP_START, grid: true }, 'mm'), 5); assert.equal(gridStep({ ...SNAP_START, grid: true }, 'in'), 6.35);
  for (const u of ['mm', 'in']) assert.ok(GRID_STEPS[u].some(([v]) => v === SNAP_START[u]));
});
