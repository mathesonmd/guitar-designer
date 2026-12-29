// The nearest-edge search (src/core/edgeindex.js), which every bevel leans on, against going over every edge.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { EdgeIndex } from '../src/core/edgeindex.js';
import { distToPoly } from '../src/core/poly.js';
import { defaultDesign } from '../src/model/design.js';
import { derive } from '../src/model/derive.js';

test('the nearest place on the outline is the true one, from inside, on the edge and far outside', () => {
  const o = derive(defaultDesign(), { tol: 0.1 }).outline, idx = new EdgeIndex(o, 12); let a = 7; const rnd = () => { a = (a * 16807) % 2147483647; return a / 2147483647; };
  for (let i = 0; i < 4000; i++) { const x = (rnd() - 0.5) * (i % 10 ? 420 : 2400), y = -160 + rnd() * (i % 10 ? 520 : 2400), q = idx.nearest(x, y); assert.ok(Math.abs(q.d - distToPoly({ x, y }, o, true).d) < 1e-9, `${x}, ${y}`); assert.ok(Math.abs(Math.hypot(q.x - x, q.y - y) - q.d) < 1e-9); }
  assert.equal(idx.nearest(o[5].x, o[5].y).d, 0);
});
