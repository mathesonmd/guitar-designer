// The ridge volute: a U-shaped crest line lofted down to the back of the neck and up to the back of the headstock
// (the owner's sketch, 23 December 2026). Run with: node --test test/ridge.test.mjs
import { test, before } from 'node:test';
import assert from 'node:assert/strict';
import * as rc from 'replicad';
import start from 'replicad-opencascadejs';
import { defaultDesign, normalizeDesign } from '../src/model/design.js';
import { derive } from '../src/model/derive.js';
import { buildNeckSolid } from '../src/export/step.js';
import * as E from '../src/ui/ridgeEdit.js';

let oc;
before(async () => { oc = await start(); rc.setOC(oc); });
const make = (ridge = {}, head = {}) => { const d = defaultDesign(); d.neck.head = { ...d.neck.head, ...head, ridge: { ...d.neck.head.ridge, ...ridge } }; return derive(d, { tol: 0.005 }); };

test('new designs start with it; an older file with no volute shape keeps its smooth swell', () => {
  const d = defaultDesign(); assert.equal(d.neck.head.voluteStyle, 'ridge');
  const old = JSON.parse(JSON.stringify(d)); delete old.neck.head.voluteStyle; delete old.neck.head.ridge;
  const n = normalizeDesign(old); assert.equal(n.neck.head.voluteStyle, 'smooth'); assert.equal(n.neck.head.ridge.points.length, 4);
});

test('the crest is a U: highest at its bottom on the centerline, its arms running toward the headstock and dying into the sides', () => {
  const h = make().neck.head, R = h.ridge, S = R.side.l, P = R.points;
  for (const p of P) assert.ok(Math.abs(S.s(p.a) - p.s) < 1e-9 && Math.abs(S.out(p.a) - p.out) < 1e-9, 'the crest runs through every point given');
  let s = -Infinity, out = Infinity; for (let a = 0; a <= 1.0001; a += 0.02) { const q = Math.min(1, a); assert.ok(S.s(q) >= s - 1e-9 && S.out(q) <= out + 1e-9, 'no dips or wiggles between them'); s = S.s(q); out = S.out(q); }
  assert.equal(S.out(1), 0);
  // along any line up the neck: nothing, a ramp up to the crest, then a cove down to nothing, and a peak where they meet
  for (const a of [0, 0.3, 0.6]) {
    const at = S.s(a), top = S.out(a), f = (d) => R.out(a, at + d, 'l');
    assert.ok(Math.abs(f(0) - top) < 1e-6 && Math.abs(f(-S.ramp(a) - 0.01)) < 1e-9 && Math.abs(f(S.cove(a) + 0.01)) < 1e-9);
    for (let d = -S.ramp(a); d < 0; d += 0.5) assert.ok(f(d) <= f(Math.min(0, d + 0.5)) + 1e-9); for (let d = 0; d < S.cove(a); d += 0.5) assert.ok(f(d) + 1e-9 >= f(d + 0.5));
  }
  assert.ok(R.out(0, S.s(0) + 0.25 * S.cove(0), 'l') < 0.62 * S.out(0), 'the headstock side is hollow: a cove, not a straight slope');
});

test('every cross-section of the built neck lies on it, at the crown and across the width', () => {
  for (const kind of ['angled', 'flat']) {
    const g = make({ round: 0 }, { kind }), h = g.neck.head;
    for (const q of [...g.neck.sections.filter((c) => c.y > g.neck.headY - 60), ...h.sections]) { const c = q.p3[25], want = h.backZ(c[1]) - h.centerOut(c[1] - g.neck.headY); assert.ok(Math.abs(c[0]) < 1e-9 && Math.abs(c[2] - want) < 1e-6, `${kind}: ${(c[1] - g.neck.headY).toFixed(1)} mm from the nut the crown is ${(c[2] - want).toFixed(3)} mm off`); }
  }
});

test('the two sides together or apart; every point can be moved, added and taken out within its limits', () => {
  const raw = defaultDesign().neck.head.ridge, R = make().neck.head.ridge;
  const up = E.setRidgePoint(raw, R, 'l', 2, { out: 6, s: 5 }); assert.deepEqual([up.points[2].out, up.points[2].s], [6, 5]);
  assert.ok(E.setRidgePoint(raw, R, 'l', 1, { s: 500 }).points[1].s < R.points[2].s, 'a point stops at its neighbor');
  assert.equal(E.setRidgePoint(raw, R, 'l', 0, { a: 0.5 }).points[0].a, 0);
  const add = E.addRidgePoint(raw, R, 'l', 1), B = make(add.ridge).neck.head.ridge; assert.equal(add.ridge.points.length, 5);
  assert.ok(Math.abs(B.side.l.out(add.ridge.points[2].a) - R.side.l.out(add.ridge.points[2].a)) < 0.02, 'a new point starts on the surface as it is');
  assert.equal(E.removeRidgePoint(add.ridge, B, 'l', 2).points.length, 4); assert.equal(E.removeRidgePoint(raw, R, 'l', 0), null);
  const apart = E.ridgeApart(raw, R, true), A = make(apart).neck.head.ridge, moved = E.setRidgePoint(apart, A, 'r', 2, { out: 7 }), M = make(moved).neck.head.ridge;
  assert.ok(Math.abs(M.side.r.out(0.75) - 7) < 1e-6 && Math.abs(M.side.l.out(0.75) - R.side.l.out(0.75)) < 1e-6, 'one side alone');
  const both = E.setRidgePoint(moved, M, 'r', 0, { out: 6 }); assert.equal(both.points[0].out, 6); assert.equal(both.treble[0].out, 6);
});

test('the CAD solid is sound and matches: start, flat headstock, sides apart, a tall sharp one', () => {
  const start = defaultDesign().neck.head.ridge, tall = { round: 0, points: start.points.map((p, i) => ({ ...p, out: [9, 8, 5, 0][i] })) };
  const cases = { start: make(), flat: make({}, { kind: 'flat' }), apart: make({ apart: true, treble: start.points.map((p, i) => ({ ...p, out: [5, 3, 1, 0][i], s: p.s + (i ? 5 : 0) })) }), tall: make(tall) };
  for (const [name, g] of Object.entries(cases)) { const n = g.neck, r = buildNeckSolid(rc, oc, n, { expectVolume: n.volume }); assert.ok(r.valid, name); assert.ok(Math.abs(r.volume / n.volume - 1) < 0.003, `${name}: ${(100 * (r.volume / n.volume - 1)).toFixed(3)}%`); }
});

test('a neck is worked out once and kept, and worked out again when anything it depends on changes', () => {
  const d = defaultDesign(), a = derive(d).neck; assert.equal(derive({ ...d, outline: { ...d.outline } }).neck, a, 'reshaping the body leaves the neck alone');
  assert.notEqual(derive(d, { tol: 0.1 }).neck, a, 'a coarser drawing is another neck');
  for (const change of [{ scale: 628 }, { pocketDepth: d.neck.pocketDepth + 1 }, { heelWidth: d.neck.heelWidth + 1 }]) { const n = derive({ ...d, neck: { ...d.neck, ...change } }).neck; assert.ok(Math.abs(n.volume - a.volume) > 1, JSON.stringify(change)); }
  assert.notEqual(derive({ ...d, body: { ...d.body, thickness: 40 } }).neck.top, a.top);
});
