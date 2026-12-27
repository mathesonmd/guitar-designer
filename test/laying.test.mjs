// A line laid down point by point: the curve through the points, the corners of the neck pocket, and the headstock's ends.
import test from 'node:test';
import assert from 'node:assert/strict';
import { STARTERS, defaultDesign, neckHalfAt, seatOnPocket } from '../src/model/design.js';
import { derive } from '../src/model/derive.js';
import { throughSpots, pocketSpot, laidOutline, laidHead } from '../src/model/laying.js';
import { flattenNodes, outlinePolygon } from '../src/core/path.js';
import { signedArea, distToPoly } from '../src/core/poly.js';

test('a few smooth spots on a circle give a circle, and corners give straight sides', () => {
  for (const n of [4, 6, 9]) { const c = flattenNodes(throughSpots(Array.from({ length: n }, (_, i) => ({ x: 100 * Math.cos((2 * Math.PI * i) / n), y: 100 * Math.sin((2 * Math.PI * i) / n), k: 's' })), true), true, 0.01); for (const q of c) assert.ok(Math.abs(Math.hypot(q.x, q.y) - 100) < 0.1, `${n}: ${Math.hypot(q.x, q.y)}`); }
  assert.equal(flattenNodes(throughSpots([[0, 0], [10, 0], [10, 5], [0, 5]].map(([x, y]) => ({ x, y, k: 'c' })), true), true, 0.01).length, 4);
});
test('spots put where a body’s own points are come out close to that body, whichever way round they are clicked', () => {
  for (const [name, s] of Object.entries(STARTERS)) {
    const d = defaultDesign(), body = seatOnPocket(JSON.parse(JSON.stringify(s.outline)), d.neck), poly = outlinePolygon(body), full = body.symmetric ? null : body.nodes; if (!full) continue;
    for (const list of [full, full.slice().reverse()]) {
      const out = laidOutline(list.map((n) => ({ x: n.x, y: n.y, k: n.k }))), p = flattenNodes(out.nodes, true, 0.05);
      assert.ok(signedArea(p) > 0, 'counterclockwise'); assert.ok(Math.max(...p.map((q) => distToPoly(q, poly).d)) < 25, name);
    }
  }
  assert.equal(laidOutline([{ x: 0, y: 0, k: 's' }, { x: 5, y: 5, k: 's' }]), null);
});
test('a spot near the fretboard’s edge at the pocket becomes a corner on that edge; elsewhere it is left alone', () => {
  const { neck } = defaultDesign(), heel = neck.scale - neck.nutToHeel, y = heel + 60, half = neckHalfAt(neck, y);
  assert.deepEqual(pocketSpot({ x: half + 3, y }, neck, 5), { x: half, y, k: 'c' }); assert.equal(pocketSpot({ x: -half + 2, y }, neck, 5).x, -half);
  assert.equal(pocketSpot({ x: half + 8, y }, neck, 5), null); assert.equal(pocketSpot({ x: half, y: heel - 30 }, neck, 5), null);
});
test('a headstock laid from either side starts and ends on the neck’s corners, and the neck can be built from it', () => {
  const d = defaultDesign(), g = derive(d), own = d.neck.head.outline.nodes, ends = [own[0], own[own.length - 1]], lift = g.neck.headY, L = [[-34, 40], [-36, 110], [-20, 175], [20, 175], [36, 110], [34, 40]].map(([x, y]) => ({ x, y: y + lift, k: 's' }));
  for (const list of [L, L.slice().reverse()]) {
    const nodes = laidHead(list, ends, lift); assert.equal(nodes.length, 8); assert.ok(Math.hypot(nodes[0].x - ends[0].x, nodes[0].y - ends[0].y) < 1e-9);
    assert.ok(Math.hypot(nodes[1].x - own[0].x, nodes[1].y) < 60 && Math.sign(nodes[1].x) === Math.sign(own[0].x));
    const h = derive({ ...d, neck: { ...d.neck, head: { ...d.neck.head, outline: { open: true, nodes } } } }); assert.ok(h.neck.head && h.neck.head.length > 150);
  }
});
