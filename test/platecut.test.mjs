// A pickguard trimmed to the body's edge, cut in two along a line, and screws placed by hand.
import test from 'node:test';
import assert from 'node:assert/strict';
import { STARTERS, defaultDesign, normalizeDesign, seatOnPocket } from '../src/model/design.js';
import { derive } from '../src/model/derive.js';
import { makePlate, startingGuard, withGuard, turnPlate, movePlate, scalePlate, footprint } from '../src/model/controls.js';
import { trimPlate, splitPlate, placeScrew, addScrew, dropScrew, screwsByThemselves, screwsOf, screwLine, onScrewLine, setScrewInset, screwsOffLine } from '../src/model/platecut.js';
import { throughSpots } from '../src/model/laying.js';
import { buildCncVectors } from '../src/export/cnc.js';
import { buildTemplates } from '../src/model/templates.js';
import { PICKGUARDS } from '../src/data/pickguards.js';
import { flattenNodes } from '../src/core/path.js';
import { difference, regionArea, union } from '../src/core/clip.js';
import { signedArea, distToPoly, pointInPoly } from '../src/core/poly.js';

const ids = () => { let n = 0; return (p) => `${p}${++n}`; };
const area = (p) => Math.abs(signedArea(p));
const apart = (a, b) => regionArea(difference(a, b)) + regionArea(difference(b, a));
// a loose blob: corners and smooth points well past the bass edge and the horn, as someone would click them
const BLOB = [[-60, 40, 'c'], [60, 38, 'c'], [66, -30, 's'], [60, -95, 's'], [150, -120, 's'], [230, -20, 's'], [190, 90, 's'], [150, 210, 's'], [40, 230, 's'], [-60, 230, 's'], [-190, 240, 's'], [-230, 90, 's']];
const blob = (ds, spots = BLOB) => {
  const line = throughSpots(spots.map(([x, y, k]) => ({ x, y, k })), true);
  const way = signedArea(flattenNodes(line, true, 0.1)) < 0 ? throughSpots(spots.slice().reverse().map(([x, y, k]) => ({ x, y, k })), true) : line;
  return { ...ds, plates: [makePlate('pl', { shape: 'free', x: 10, y: 60, outline: { symmetric: false, nodes: way.map((n) => ({ ...n, x: n.x - 10, y: n.y - 60 })) }, screws: { n: 11, inset: 5, d: 3.5 } })] };
};
const bodies = Object.entries(STARTERS).map(([k, s]) => { const d = defaultDesign(); return [k, { ...d, outline: seatOnPocket(JSON.parse(JSON.stringify(s.outline)), d.neck) }]; });

test('trimming a loose pickguard leaves the shape that was showing, as points, on every body', () => {
  for (const [name, ds] of bodies) {
    const before = blob(ds), g = derive(before), p = g.plates[0];
    assert.ok(p.cropped, name);
    const after = trimPlate(before, g, 'pl'), h = derive(after), q = h.plates[0];
    assert.ok(!q.cropped, `${name}: nothing hangs over any more`);
    assert.ok(apart(p.outer, q.outer) < 150, `${name}: ${apart(p.outer, q.outer).toFixed(2)} mm² apart`);
    for (const v of q.outer) assert.ok(distToPoly(v, p.outer).d < 0.3, `${name}: ${distToPoly(v, p.outer).d.toFixed(3)} mm off at ${v.x.toFixed(1)}, ${v.y.toFixed(1)}`);
    const nodes = after.plates[0].outline.nodes; assert.ok(nodes.length < 45, `${name}: ${nodes.length} points`);
    // the points inside the face of the body are the ones that were there, handles and all
    const was = before.plates[0].outline.nodes, inside = was.filter((n) => { const at = { x: n.x + 10, y: n.y + 60 }; return pointInPoly(at, p.outer) || distToPoly(at, p.outer).d < 1e-3; });
    for (const n of inside) assert.ok(nodes.some((m) => Math.hypot(m.x - n.x, m.y - n.y) < 1e-6 && m.k === n.k), `${name}: point ${n.x}, ${n.y} is kept`);
    assert.equal(trimPlate(after, h, 'pl'), null, `${name}: nothing left to trim`);
  }
});
test('trimming works on every starting pickguard, and one that lies wholly outside or inside is handled', () => {
  const ds = defaultDesign(), newId = ids();
  for (const key of Object.keys(PICKGUARDS)) {
    const d = withGuard({ ...ds, plates: [] }, startingGuard(ds, key, 'pl'), newId), g = derive(d), t = trimPlate(d, g, 'pl'); if (!t) continue;
    const q = derive(t).plates[0]; assert.ok(!q.cropped && apart(g.plates[0].outer, q.outer) < 150, `${key}: ${apart(g.plates[0].outer, q.outer).toFixed(2)}`);
  }
  const all = blob(ds, [[-400, -400, 'c'], [400, -400, 'c'], [400, 500, 'c'], [-400, 500, 'c']]), g = derive(all), t = trimPlate(all, g, 'pl');
  assert.ok(apart(g.plates[0].outer, derive(t).plates[0].outer) < 150);
  assert.equal(trimPlate(blob(ds, [[70, -20, 'c'], [90, -20, 'c'], [90, 0, 'c'], [70, 0, 'c']]), derive(blob(ds, [[70, -20, 'c'], [90, -20, 'c'], [90, 0, 'c'], [70, 0, 'c']])), 'pl'), null);
});
test('a line cuts a pickguard in two: nothing lost, nothing doubled, the controls on a chrome plate of their own', () => {
  const ds = defaultDesign(), newId = ids(), d = withGuard(ds, { ...blob(ds).plates[0], id: 'pl' }, newId), g = derive(d);
  assert.ok(d.controls.every((c) => c.mount === 'pl'));
  const line = throughSpots([{ x: 30, y: 25, k: 'c' }, { x: 100, y: 18, k: 's' }, { x: 170, y: 30, k: 'c' }], false), r = splitPlate(d, g, 'pl', line, newId);
  assert.ok(!r.why, r.why);
  const h = derive(r.design), [a, b] = r.pieces.map((id) => h.plates.find((p) => p.id === id));
  assert.equal(h.plates.length, 2);
  assert.ok(Math.abs(area(a.outline) + area(b.outline) - area(g.plates[0].outline)) < 0.5, `the two outlines add up to the one: ${area(a.outline)} + ${area(b.outline)}, ${area(g.plates[0].outline)}`);
  assert.ok(regionArea(union([a.outer, b.outer])) > area(a.outer) + area(b.outer) - 0.5, 'they do not overlap');
  const metal = r.design.plates.find((p) => p.id === r.metal);
  assert.equal(metal.finish, 'chrome'); assert.ok(h.plates.find((p) => p.id === r.metal).chrome); assert.equal(metal.thickness, d.plates[0].thickness);
  for (const c of r.design.controls) { const on = h.plates.find((p) => p.id === c.mount); assert.ok(pointInPoly(c, on.outline), 'each part is on the piece it lies on'); }
  for (const c of h.plates) assert.ok(screwsOf(c).length >= 3);
  // the rout still goes round all of its parts
  for (const c of r.design.controls) assert.ok(h.cuts.some((q) => q.kind === 'cavity' && footprint(c).every((v) => pointInPoly(v, q.poly))), 'every part has its rout');
  const nd = normalizeDesign(JSON.parse(JSON.stringify(r.design))); assert.deepEqual(nd.plates.map((p) => p.finish), r.design.plates.map((p) => p.finish));
});
test('a cut may have parts on both sides, may stop short of the edge, and says why when it cannot be made', () => {
  const ds = defaultDesign(), newId = ids(), d = withGuard(ds, { ...blob(ds).plates[0], id: 'pl' }, newId), g = derive(d), c = (x, y) => ({ x, y, k: 'c' }), run = (...s) => splitPlate(d, g, 'pl', throughSpots(s, false), newId);
  const short = run(c(75, -15), c(105, -15)); assert.ok(!short.why, short.why); // both ends inside: it runs on to the edges
  const both = short.design, hosts = new Set(both.controls.map((q) => q.mount)); assert.equal(hosts.size, 2);
  for (const id of hosts) assert.equal(both.cavities.filter((q) => q.shape === 'follow' && q.follow === id).length, 1, 'each piece has a rout for its own parts');
  assert.match(run(c(-300, 400), c(300, 400)).why, /does not cross/);
  assert.match(run(c(-300, 0), c(300, 100), c(-300, 200)).why, /more than twice/);
  assert.match(run(c(0, 0)).why, /at least two/);
});
test('screws placed by hand stay put, and go along when the plate is moved, turned or scaled', () => {
  const ds = blob(defaultDesign()), g = derive(ds), at = (d) => screwsOf(derive(d).plates[0]), before = at(ds);
  const moved = placeScrew(ds, g, 'pl', 2, { x: 60, y: 120 }), now = at(moved);
  assert.equal(now.length, before.length); assert.ok(Math.hypot(now[2].x - 60, now[2].y - 120) < 0.01);
  now.forEach((q, i) => i !== 2 && assert.ok(Math.hypot(q.x - before[i].x, q.y - before[i].y) < 0.01, 'the others stay where they were'));
  const more = addScrew(moved, derive(moved), 'pl', { x: -30, y: 100 }); assert.equal(at(more).length, before.length + 1);
  assert.equal(at(dropScrew(more, derive(more), 'pl', 0)).length, before.length);
  const carried = at(movePlate(moved, 'pl', 4, -7)); assert.ok(Math.hypot(carried[2].x - 64, carried[2].y - 113) < 0.01);
  const round = at(turnPlate(turnPlate(moved, 'pl', 0.3), 'pl', -0.3)); assert.ok(Math.hypot(round[2].x - 60, round[2].y - 120) < 0.01);
  const big = at({ ...moved, plates: [scalePlate(moved.plates[0], 1.1)] }); assert.ok(Math.hypot(big[2].x - (10 + 50 * 1.1), big[2].y - (60 + 60 * 1.1)) < 0.01);
  const again = at(screwsByThemselves(moved, 'pl')); again.forEach((q, i) => assert.ok(Math.hypot(q.x - before[i].x, q.y - before[i].y) < 1e-6));
  // a plate that is a plain, turned rectangle keeps them too
  const r = { ...ds, plates: [makePlate('pl', { x: 80, y: -40, angle: 0.4, w: 60, h: 120, screws: { n: 4, inset: 5, d: 3 }, body: false })] }, rp = placeScrew(r, derive(r), 'pl', 1, { x: 85, y: -30 }); assert.ok(Math.hypot(at(rp)[1].x - 85, at(rp)[1].y + 30) < 0.01);
});
test('a dragged screw settles at one distance from the edge, level with another where it can be, and the distance can be changed for all', () => {
  for (const [name, ds] of bodies) {
    const d0 = blob(ds), g = derive(d0), made = g.plates[0], line = screwLine(made, 5); let d = d0;
    screwsOf(made).forEach((h, i) => {
      // let go up to 5 mm either side of the line
      const to = { x: h.x + 3.4 * Math.cos(i * 2), y: h.y + 3.4 * Math.sin(i * 2) }, at = onScrewLine(line, to, { reach: 5 }); assert.ok(at, name); d = placeScrew(d, g, 'pl', i, at);
    });
    for (const h of screwsOf(derive(d).plates[0])) assert.ok(Math.abs(distToPoly(h, made.outer).d - 5) < 0.03, `${name}: ${distToPoly(h, made.outer).d}`);
    // level with another one: still on the line
    const s = screwsOf(made), from = s[2], near = { x: s[0].x, y: from.y + 1 }, mark = distToPoly(near, line);
    if (mark.d < 5) { const at = onScrewLine(line, near, { marks: [{ y: from.y, from }], reach: 5, along: 4 }); assert.ok(distToPoly(at, line).d < 1e-6); }
    assert.equal(onScrewLine(line, { x: made.outer[0].x, y: made.outer[0].y }, { reach: 2 }), null); // too far off: left where it is
    // a new distance takes the ones on the line along, and leaves the one put elsewhere; or takes every one
    const odd = placeScrew(d, derive(d), 'pl', 0, { x: 60, y: 60 }), go = derive(odd), some = setScrewInset(odd, go, 'pl', 8), gs = derive(some); assert.equal(screwsOffLine(go.plates[0], 5), 1); assert.equal(screwsOffLine(gs.plates[0], 8), 1);
    assert.ok(Math.hypot(screwsOf(gs.plates[0])[0].x - 60, screwsOf(gs.plates[0])[0].y - 60) < 0.01); const all = setScrewInset(some, gs, 'pl', 8, true); assert.equal(screwsOffLine(derive(all).plates[0], 8), 0);
  }
});
test('each piece is saved in a file of its own, with its own outline, holes and screws', () => {
  const ds = defaultDesign(), newId = ids(), d = withGuard(ds, { ...blob(ds).plates[0], id: 'pl' }, newId), g = derive(d);
  const r = splitPlate(d, g, 'pl', throughSpots([{ x: 30, y: 25, k: 'c' }, { x: 170, y: 30, k: 'c' }], false), newId), h = derive(r.design), files = buildCncVectors(r.design, h);
  const text = JSON.stringify(files, (k, v) => (v instanceof Map ? [...v] : v)); for (const name of ['Pickguard', 'Control plate']) assert.ok(new RegExp(name.replace(' ', '[ -]'), 'i').test(text), name);
  const sheets = buildTemplates(r.design, h).sheets.filter((s) => /pickguard|control plate/i.test(s.title || s.name || '')); assert.equal(sheets.length, 2, sheets.map((s) => s.title || s.name).join());
});
