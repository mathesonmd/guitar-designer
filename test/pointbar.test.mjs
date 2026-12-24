import test from 'node:test';
import assert from 'node:assert/strict';
import { clearOf, crosses, placeBar } from '../src/ui/barPlace.js';
import { defaultDesign } from '../src/model/design.js';
import { expandOutline, flattenNodes } from '../src/core/path.js';

test('a stretch of line passes through a box, or misses it', () => {
  const b = { x: 10, y: 10, w: 20, h: 10 };
  assert.ok(crosses({ x: 0, y: 15 }, { x: 50, y: 15 }, b)); // both its ends are outside
  assert.ok(crosses({ x: 15, y: 12 }, { x: 18, y: 14 }, b));
  assert.ok(!crosses({ x: 0, y: 25 }, { x: 50, y: 25 }, b));
  assert.ok(!crosses({ x: 0, y: 15 }, { x: 5, y: 15 }, b));
});

test('the point menu never covers the line, at any point, at any zoom that leaves room', () => {
  const full = expandOutline(defaultDesign().outline), line = flattenNodes(full, true, 0.05), size = { w: 900, h: 820 }, bar = { w: 260, h: 42 };
  for (const s of [1.2, 1.6, 2.4, 4, 7]) for (const at0 of full) {
    const S = (p) => ({ x: (p.x - (s > 2 ? at0.x : 0)) * s + 450, y: -(p.y - (s > 2 ? at0.y : 0)) * s + (s > 2 ? 410 : 330) });
    const lines = [[...line, line[0]].map(S)], points = full.map(S), at = S(at0);
    if (at.x < 0 || at.y < 0 || at.x > size.w || at.y > size.h) continue;
    const q = placeBar({ at, size, bar, must: { lines, points: [at, ...points] } });
    assert.ok(q.room >= 18, `room ${q.room} at zoom ${s}`);
    assert.ok(clearOf({ ...q, ...bar }, { lines, points }, 17), 'and it is really clear');
    assert.ok(q.x >= 0 && q.y >= 0 && q.x + bar.w <= size.w && q.y + bar.h <= size.h, 'and on the drawing');
  }
});

test('with the line everywhere the menu goes to the corner farthest from the point', () => {
  const lines = Array.from({ length: 60 }, (_, i) => [{ x: 0, y: i * 10 }, { x: 600, y: i * 10 }]);
  const q = placeBar({ at: { x: 50, y: 50 }, size: { w: 600, h: 500 }, bar: { w: 200, h: 40 }, must: { lines } });
  assert.equal(q.room, 0); assert.ok(q.x > 300 && q.y > 300);
});
