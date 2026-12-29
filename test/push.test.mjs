// Drafting curves that push an outline, and the outline springing back (src/model/push.js, shaping.js).
import test from 'node:test';
import assert from 'node:assert/strict';
import { pushLine } from '../src/model/push.js';
import { settle, outlinesOf, keepShape, removeCurve } from '../src/model/shaping.js';
import { makeCurve, buildCurve, nearestOnCurve } from '../src/model/curves.js';
import { flattenNodes, nearestOnNodes, expandOutline, segmentsOf } from '../src/core/path.js';
import { cubicAt } from '../src/core/bezier.js';
import { pointInPoly } from '../src/core/poly.js';
import { defaultDesign, normalizeDesign } from '../src/model/design.js';
import { derive } from '../src/model/derive.js';

const D = defaultDesign(), N = D.outline.nodes, X0 = Math.min(...flattenNodes(N, true, 0.05).map((p) => p.x));
const curve = (kind, x, y, o = {}) => ({ ...makeCurve('c', kind, x, y), ...o });
// the largest change of direction at a point between two pieces, in degrees
const kink = (nodes, closed = true) => Math.max(...nodes.filter((n, i) => n.k === 's' && (closed || (i && i < nodes.length - 1))).map((n) => { const a = Math.atan2(-n.iy, -n.ix), b = Math.atan2(n.oy, n.ox); return Math.abs(Math.atan2(Math.sin(a - b), Math.cos(a - b))) * 57.3; }));
// the tightest radius within the pushed part, to catch a pinch
const tightest = (nodes) => { let r = Infinity; for (const s of segmentsOf(nodes, true)) for (let i = 1; i < 20; i++) { const h = 0.02, t = i / 20, a = cubicAt(s.p0, s.p1, s.p2, s.p3, t - h), b = cubicAt(s.p0, s.p1, s.p2, s.p3, t), c = cubicAt(s.p0, s.p1, s.p2, s.p3, t + h), A = Math.hypot(b.x - a.x, b.y - a.y), B = Math.hypot(c.x - b.x, c.y - b.y), C = Math.hypot(c.x - a.x, c.y - a.y), k = Math.abs((b.x - a.x) * (c.y - a.y) - (b.y - a.y) * (c.x - a.x)); if (k > 1e-9) r = Math.min(r, (A * B * C) / (2 * k)); } return r; };

test('a curve that does not reach the line leaves it alone; one that does is taken, smoothly', () => {
  for (const [kind, o, off] of [['circle', {}, 60], ['circle', { d: 250 }, 125], ['sweep', { angle: Math.PI / 2 }, 16], ['s', { angle: Math.PI / 2 }, 20], ['ellipse', {}, 100]]) {
    let was = null, moved = 0;
    for (const st of [-8, 1, 3, 6, 10, 15, 20, 28]) {
      const m = buildCurve(curve(kind, X0 - off + st, -50, o)), r = pushLine(N, 'closed', m, { was }); was = { side: r.side, at: r.at };
      assert.ok(r.nodes, `${kind} at ${st}: ${r.why}`);
      if (st < 0) { assert.equal(r.nodes, N); assert.equal(r.side, 'out'); continue; }
      if (!r.touch.length) continue; moved++;
      assert.ok(kink(r.nodes) < 0.05, `${kind} ${st}: no corner, ${kink(r.nodes)}`);
      for (const t of r.touch) for (const q of t.points.filter((_, i) => i % 5 === 0)) assert.ok(nearestOnNodes(r.nodes, q).d < 0.08, `${kind} ${st}: the line lies on the curve, ${nearestOnNodes(r.nodes, q).d}`);
      // nothing of a circle is left inside the line, and the line is never outside where it was by more than a hair
      const poly = flattenNodes(r.nodes, true, 0.02), rest = flattenNodes(N, true, 0.02);
      if (kind === 'circle') for (const q of poly) assert.ok(Math.hypot(q.x - m.at.x, q.y - m.at.y) > (o.d || 120) / 2 - 0.15, 'the line stays out of the circle');
      for (const q of poly) assert.ok(pointInPoly(q, rest) || nearestOnNodes(N, q).d < 0.15, `${kind} ${st}: pushed one way only`);
      assert.ok(r.nodes.length <= N.length + 10, `${kind} ${st}: few points (${r.nodes.length})`);
      assert.ok(tightest(r.nodes) > 5, `${kind} ${st}: no pinch, ${tightest(r.nodes)}`);
    }
    assert.ok(moved >= 4, kind);
  }
});

test('the deformation grows steadily: no jumps as the curve moves', () => {
  let was = null, last = null;
  for (let st = 0; st <= 30; st += 0.5) {
    const r = pushLine(N, 'closed', buildCurve(curve('circle', X0 - 60 + st, -50)), { was }); was = { side: r.side, at: r.at }; const poly = flattenNodes(r.nodes, true, 0.05);
    if (last) { let far = 0; for (let i = 0; i < poly.length; i += 3) far = Math.max(far, nearestOnNodes(last, poly[i]).d); assert.ok(far < 1.6, `half a millimeter of curve moved the line ${far.toFixed(2)} mm at ${st}`); }
    last = r.nodes;
  }
});

test('from inside it pushes outward, and a wider reach spreads farther', () => {
  const at = (reach) => pushLine(N, 'closed', buildCurve(curve('circle', X0 + 60 - 12, -50, { d: 120 })), { reach, was: { side: 'in', at: null } }), a = at(20), b = at(120);
  assert.equal(a.side, 'in'); assert.ok(Math.min(...flattenNodes(a.nodes, true, 0.05).map((p) => p.x)) < X0 - 11);
  const span = (r) => { const p = flattenNodes(r.nodes, true, 0.05).filter((q) => nearestOnNodes(N, q).d > 0.2); return Math.max(...p.map((q) => q.y)) - Math.min(...p.map((q) => q.y)); };
  assert.ok(span(b) > span(a) + 10, `${span(a)} then ${span(b)}`);
});

const body = (o) => ({ ...D, curves: [{ ...curve('circle', X0 - 70, -50), push: { on: 'body', reach: 60 }, ...o }] });
const moveTo = (d, x, y = -50) => settle({ ...d, curves: d.curves.map((c) => ({ ...c, x, y })) }, derive(d), 'c');
test('on a design: pushed, slid along, pulled away, and the line is back exactly', () => {
  let d = body(); for (const x of [X0 - 62, X0 - 50, X0 - 40]) d = moveTo(d, x);
  assert.notDeepEqual(d.outline.nodes, N); assert.deepEqual(d.rest.body.nodes, N); derive(d);
  d = moveTo(d, X0 - 40, -30); d = moveTo(d, X0 - 90); assert.deepEqual(d.outline.nodes, N); assert.deepEqual(d.rest, {});
  // kept with the design, and still springy after it is opened again
  d = moveTo(d, X0 - 45); const e = normalizeDesign(JSON.parse(JSON.stringify(d))); assert.deepEqual(e.outline.nodes, d.outline.nodes); assert.deepEqual(moveTo(e, X0 - 90).outline.nodes, N);
});
test('a point moved by hand becomes part of the line; taking the curve away keeps the shape', () => {
  let d = moveTo(body(), X0 - 45); const hand = { ...d, outline: { ...d.outline, nodes: d.outline.nodes.map((n, i) => (i === 8 ? { ...n, x: n.x + 9 } : n)) } }, away = moveTo(hand, X0 - 95);
  assert.deepEqual(away.outline.nodes, hand.outline.nodes);
  const gone = removeCurve(d, 'c'); assert.deepEqual(gone.outline.nodes, d.outline.nodes); assert.deepEqual([gone.rest, gone.curves], [{}, []]);
  assert.deepEqual(keepShape(d, 'body').rest, {});
});
test('a push too deep, or onto a corner, leaves the line as it last was and says why', () => {
  let d = moveTo(body(), X0 - 45); const good = d.outline.nodes; d = moveTo(d, X0 + 60); assert.ok(d.curves[0].push.why, 'too deep'); assert.deepEqual(d.outline.nodes, good);
  d = moveTo(d, X0 - 90); assert.equal(d.curves[0].push.why, undefined); assert.deepEqual(d.outline.nodes, N);
  const corner = N.find((n) => n.k === 'c'); assert.equal(pushLine(N, 'closed', buildCurve(curve('circle', corner.x, corner.y + 15, { d: 40 }))).why, 'corner');
});
test('a mirrored body, a headstock, a pickguard and the bevel’s line are all pushed', () => {
  const half = [...N.slice(8)], sym = { symmetric: true, nodes: [{ x: 0, y: 220, ix: 0, iy: 0, ox: -60, oy: 0, k: 's' }, { x: -160, y: 60, ix: 0, iy: 60, ox: 0, oy: -80, k: 's' }, { x: 0, y: -160, ix: -110, iy: 0, ox: 0, oy: 0, k: 's' }] }; assert.ok(half);
  for (const side of [-1, 1]) { const r = settle({ ...D, outline: sym, curves: [{ ...curve('circle', side * 212, 40), push: { on: 'body', reach: 50 } }] }, derive(D)); assert.ok(r.outline.nodes.length > 3 && r.outline.nodes[0].x === 0, 'half ' + JSON.stringify(r.curves)); assert.ok(Math.max(...flattenNodes(expandOutline(r.outline), true, 0.05).filter((p) => Math.abs(p.y - 40) < 2).map((p) => Math.abs(p.x))) < 153); }
  const mid = settle({ ...D, outline: sym, curves: [{ ...curve('circle', 0, -210), push: { on: 'body', reach: 50 } }] }, derive(D)), e = mid.outline.nodes[mid.outline.nodes.length - 1]; // on the centerline
  assert.ok(e.x === 0 && Math.abs(e.y + 150) < 0.05 && e.k === 's', JSON.stringify(e));
  let d = { ...D, neck: { ...D.neck, head: { ...D.neck.head, on: true } }, body: { ...D.body, edgeBevel: { ...D.body.edgeBevel, on: true } }, plates: [{ id: 'p1', kind: 'pickguard', shape: 'free', x: 40, y: 30, thickness: 2, holes: [], cutouts: [], outline: { symmetric: false, nodes: [[-50, 0], [0, 40], [50, 0], [0, -40]].map(([x, y]) => ({ x, y, ix: -y * 0.55, iy: x * 0.55, ox: y * 0.55, oy: -x * 0.55, k: 's' })) } }] };
  d = normalizeDesign(d); const g = derive(d), T = outlinesOf(d, g); assert.deepEqual(T.map((t) => t.key), ['body', 'head', 'bevel', 'p1']);
  for (const t of T.slice(1)) {
    const f = flattenNodes(t.nodes, t.closed, 0.05).map((p) => ({ x: p.x + t.dx, y: p.y + t.dy })), y = t.key === 'head' ? g.nutY + 90 : t.key === 'p1' ? 30 : -50, x = Math.min(...f.filter((p) => Math.abs(p.y - y) < 6).map((p) => p.x));
    const r = settle({ ...d, curves: [{ ...curve('circle', x - 21, y, { d: 50 }), push: { on: t.key, reach: 25 } }] }, g), now = outlinesOf(r, g).find((q) => q.key === t.key).nodes, at = flattenNodes(now, t.closed, 0.05).filter((p) => Math.abs(p.y + t.dy - y) < 1).map((p) => p.x + t.dx);
    assert.ok(!r.curves[0].push.why, `${t.key}: ${r.curves[0].push.why}`); assert.ok(Math.min(...at) > x + 2, `${t.key} moved: ${Math.min(...at) - x}`); assert.ok(kink(now, t.closed) < Math.max(0.05, kink(t.nodes, t.closed) + 0.01), `${t.key}: ${kink(now, t.closed)} was ${kink(t.nodes, t.closed)}`); derive(r);
  }
});
