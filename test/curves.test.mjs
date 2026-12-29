import test from 'node:test';
import assert from 'node:assert/strict';
import { defaultDesign, normalizeDesign } from '../src/model/design.js';
import { derive } from '../src/model/derive.js';
import { flattenNodes, expandOutline } from '../src/core/path.js';
import { distToPoly, signedArea } from '../src/core/poly.js';
import * as K from '../src/model/curves.js';
import { buildCncVectors, cncDXF } from '../src/export/cnc.js';

// "some sort of French curve like tools to get organic shapes when placing Bezier curves" (the owner, 23 December 2026)
const DEG = Math.PI / 180;
// how sharply a drawn curve bends at each place, from three points in a row
const bends = (P) => P.slice(1, -1).map((b, i) => { const a = P[i], c = P[i + 2], h = Math.hypot(b.x - a.x, b.y - a.y), k = Math.hypot(c.x - b.x, c.y - b.y); return (2 * ((b.x - a.x) * (c.y - b.y) - (b.y - a.y) * (c.x - b.x))) / (h * k * Math.hypot(c.x - a.x, c.y - a.y)); });

test('a sweep bends at a steadily changing rate, turns as far as it says, and is as long end to end as it says', () => {
  for (const [turn, even] of [[55, 3], [190, 5], [20, 1], [280, 12]]) {
    const m = K.buildCurve({ ...K.makeCurve('a', 'sweep', 10, 20), chord: 150, turn: turn * DEG, even, angle: 0.7 }), b = bends(m.pts), n = b.length;
    assert.ok(Math.abs(Math.hypot(m.ends[1].x - m.ends[0].x, m.ends[1].y - m.ends[0].y) - 150) < 1e-6);
    assert.ok(Math.abs(1 / (2 * b[0] - b[1]) - m.tight) < 0.01 * m.tight && Math.abs(1 / (2 * b[n - 1] - b[n - 2]) - m.wide) < 0.01 * m.wide, 'its two radii');
    const step = b.slice(1).map((v, i) => v - b[i]); for (const s of step) assert.ok(Math.abs(s - step[0]) < 0.002 * Math.abs(b[0]) + 1e-6, 'an even change all along');
    let total = 0; for (let i = 1; i < m.pts.length; i++) { const p = m.pts[i - 1], q = m.pts[i]; total += Math.atan2(p.tx * q.ty - p.ty * q.tx, p.tx * q.tx + p.ty * q.ty); }
    assert.ok(Math.abs(total - turn * DEG) < 1e-6, 'it turns that far');
  }
  const s = bends(K.buildCurve(K.makeCurve('s', 's', 0, 0)).pts); assert.ok(s[0] * s[s.length - 1] < 0 && s.filter((v, i) => i && v * s[i - 1] < 0).length === 1, 'an S bends one way and then the other, once');
});

test('the handles: an end keeps the other end and the shape, the middle bows it through the pointer, flipping when it crosses over', () => {
  const c = { ...K.makeCurve('a', 'sweep', 10, 20), angle: 0.4 }, m = K.buildCurve(c), to = { x: 150, y: 90 }, d = K.buildCurve(K.dragEnd(c, 1, to));
  assert.ok(Math.hypot(d.ends[0].x - m.ends[0].x, d.ends[0].y - m.ends[0].y) < 1e-6 && Math.hypot(d.ends[1].x - 150, d.ends[1].y - 90) < 1e-6);
  assert.ok(Math.abs(d.tight / m.tight - d.curve.chord / c.chord) < 1e-9, 'the same shape, scaled');
  for (const side of [1, -1]) {
    const want = 40 * side, p = { x: 10 - Math.sin(0.4) * want, y: 20 + Math.cos(0.4) * want }, b = K.buildCurve(K.dragBow(c, p));
    const got = -Math.sin(0.4) * (b.bow.x - 10) + Math.cos(0.4) * (b.bow.y - 20); assert.ok(Math.abs(got - want) < 0.05, `bowed to ${got}`);
    assert.ok(Math.hypot(b.ends[0].x - m.ends[0].x, b.ends[0].y - m.ends[0].y) < 1e-6);
  }
});

test('a point set down on a curve sits on it with its handles along it; a corner only moves', () => {
  const m = K.buildCurve({ ...K.makeCurve('c', 'circle', 0, 0), d: 100 }), at = K.snapToCurves([m], { x: 36, y: 36 }, 5), n = { x: 36, y: 36, ix: -10, iy: 1, ox: 20, oy: -2, k: 's' };
  assert.ok(Math.abs(Math.hypot(at.x, at.y) - 50) < 0.01); assert.equal(K.snapToCurves([m], { x: 0, y: 0 }, 5), null);
  const p = K.seatOnCurve(n, at); assert.ok(Math.abs(p.ox * p.x + p.oy * p.y) < 0.5 && Math.abs(Math.hypot(p.ox, p.oy) - Math.hypot(20, 2)) < 1e-9 && p.ox > 0, 'along the circle, the same way and length as before');
  assert.equal(K.seatOnCurve({ ...n, k: 'c' }, at).ox, 20);
});

test('an outline follows a curve: exactly on it between the two places they meet, untouched elsewhere', () => {
  const box = [[-100, -80], [100, -80], [100, 80], [-100, 80]].map(([x, y]) => ({ x, y, ix: 0, iy: 0, ox: 0, oy: 0, k: 'c' }));
  const cases = { circle: { ...K.makeCurve('a', 'circle', 0, 40), d: 130 }, sweep: { ...K.makeCurve('a', 'sweep', 0, 80), chord: 150 }, flipped: { ...K.makeCurve('a', 'sweep', 0, 80), chord: 150, flip: true }, hook: { ...K.makeCurve('a', 'hook', 98, 0), angle: Math.PI / 2 }, s: { ...K.makeCurve('a', 's', 0, 81), chord: 140 }, ellipse: { ...K.makeCurve('a', 'ellipse', 0, 60) , h: 70 } };
  for (const [name, c] of Object.entries(cases)) for (const turned of [false, true]) {
    const src = turned ? box.slice().reverse() : box, m = K.buildCurve(c), r = K.followCurve(src, true, [m]);
    assert.ok(r.nodes, `${name}: ${r.why}`);
    const part = flattenNodes(r.nodes.slice(r.from, r.to + 1), false, 0.005); assert.ok(part.length > 5);
    for (const q of part) assert.ok(K.nearestOnCurve(m, q).d < 0.05, `${name}: on the curve`);
    const before = flattenNodes(src, true, 0.01), after = flattenNodes(r.nodes, true, 0.005);
    // (where the two already nearly line up, the join is made smooth, which turns the old line's handle there a little)
    const eased = [r.from, r.to].some((i) => r.nodes[i].k === 's') ? 4 : name === 's' ? 1.1 : 0.05; // (the S starts 1 mm above the edge: its ends reach for it)
    for (const q of after) assert.ok(K.nearestOnCurve(m, q).d < 0.05 || distToPoly(q, before).d < eased, `${name}: the rest is where it was`);
    assert.equal(Math.sign(signedArea(after)), Math.sign(signedArea(before)), 'and it still runs the same way');
    assert.equal(K.followCurve(r.nodes, true, [m]).why, 'already', `${name}: doing it again changes nothing`);
  }
  assert.equal(K.followCurve(box, true, [K.buildCurve({ ...K.makeCurve('a', 'circle', 0, 0), d: 20 })]).why, 'none');
});

test('two points set on a curve are enough, and a mirrored body follows a circle on its centerline', () => {
  const d = defaultDesign(), full = expandOutline(d.outline), closed = true;
  const m = K.buildCurve({ ...K.makeCurve('a', 'circle', 0, 0), d: 90 }), on = (a) => ({ x: 45 * Math.cos(a), y: 45 * Math.sin(a) });
  const tri = [on(0.2), on(1.4), { x: -60, y: -40 }].map((q) => ({ ...q, ix: 0, iy: 0, ox: 0, oy: 0, k: 'c' })), r = K.followCurve(tri, closed, [m]);
  assert.ok(r.nodes); for (const q of flattenNodes(r.nodes.slice(r.from, r.to + 1), false, 0.01)) assert.ok(Math.abs(Math.hypot(q.x, q.y) - 45) < 0.05);
  // the lower bout of a mirrored body, against a circle a little deeper than it is
  const half = [{ x: 0, y: 150, ix: 0, iy: 0, ox: -40, oy: 0, k: 's' }, { x: -120, y: 0, ix: 0, iy: 60, ox: 0, oy: -60, k: 's' }, { x: 0, y: -130, ix: -60, iy: 0, ox: 0, oy: 0, k: 's' }];
  const c = { ...K.makeCurve('a', 'circle', 0, -20), d: 236 }, h = K.followCurve(half, false, [K.buildCurve(c)], { half: true });
  assert.ok(h.nodes, h.why); const out = h.nodes, end = h.from === 0 ? out[0] : out[out.length - 1]; assert.equal(end.x, 0); assert.ok(Math.abs(Math.abs(end.y + 20) - 118) < 0.05);
  assert.ok(out.every((q, i) => i === 0 || i === out.length - 1 ? q.x === 0 : q.x < 0)); assert.ok(full.length > 3);
});

test('drafting curves are kept with the design, change nothing on the guitar, and are in no file', () => {
  const d = defaultDesign(), c = Object.keys(K.CURVE_TYPES).map((k, i) => K.makeCurve('k' + i, k, 10 * i, 5)), e = normalizeDesign(JSON.parse(JSON.stringify({ ...d, curves: c })));
  assert.deepEqual(e.curves, c); assert.deepEqual(normalizeDesign({ ...d, curves: undefined }).curves, []); assert.equal(normalizeDesign({ ...d, curves: [{ type: 'nonsense' }] }).curves.length, 0);
  const dxf = (q) => { const g = derive(q); return buildCncVectors(q, g).files.map((f) => cncDXF(f, 'mm')); };
  assert.equal(JSON.stringify(dxf(e)), JSON.stringify(dxf(d)));
});
