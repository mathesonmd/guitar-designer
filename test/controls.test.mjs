import test from 'node:test';
import assert from 'node:assert/strict';
import { defaultDesign, normalizeDesign, newId } from '../src/model/design.js';
import { derive } from '../src/model/derive.js';
import { runChecks } from '../src/model/checks.js';
import { buildCncVectors, cncDXF } from '../src/export/cnc.js';
import { buildTemplates } from '../src/model/templates.js';
import { buildLayers } from '../src/model/solid.js';
import { PART_TYPES } from '../src/data/controls.js';
import { SOURCES } from '../src/data/sources.js';
import * as C from '../src/model/controls.js';
import { bbox, signedArea, pointInPoly, minDistPolys, circlePoly } from '../src/core/poly.js';
import { intersect, difference, regionArea } from '../src/core/clip.js';

const near = (a, b, e, m) => assert.ok(Math.abs(a - b) <= e, `${m}: ${a} vs ${b}`);
const tStyle = (x = 92, y = -40) => {
  const d = defaultDesign(), t = C.tStylePlate(newId, x, y);
  return { ...d, plates: [t.plate], controls: t.parts, cavities: [C.defaultFollow(t.plate.id, 'cvT', 'Control cavity', d.body.thickness)] };
};
const titles = (d, level) => runChecks(d, derive(d)).filter((f) => !level || level.includes(f.level)).map((f) => f.title);

test('every part size says where it came from', () => {
  for (const [k, t] of Object.entries(PART_TYPES)) for (const [f, b] of Object.entries(t.basis)) {
    assert.ok(['published', 'assumed', 'shop', 'scaled'].includes(b[0]), `${k}.${f}`);
    if (b[0] === 'published') assert.ok(SOURCES[b[1]] && SOURCES[b[1]].url, `${k}.${f} has a source`);
    assert.ok(b[2].length > 5, `${k}.${f} has words`);
  }
});

test('a design from before parts had sizes opens with its holes and positions unchanged', () => {
  const d = normalizeDesign({ ...defaultDesign(), plates: undefined, channels: undefined, controls: [{ id: 'a', kind: 'pot', x: 100, y: -40, d: 9.9 }, { id: 'b', kind: 'switch', x: 90, y: 10, d: 12 }] });
  assert.equal(d.controls[0].type, 'pot'); assert.equal(d.controls[0].d, 9.9); assert.equal(d.controls[0].dia, 23.8);
  assert.equal(d.controls[1].type, 'toggle'); assert.equal(d.controls[1].d, 12);
  assert.deepEqual([d.plates, d.channels], [[], []]);
  assert.equal(derive(d).holes.filter((h) => h.kind === 'control').length, 2);
});

test('the T-style plate has its published sizes, and the rout under it is worked out from the parts', () => {
  const d = tStyle(), g = derive(d), p = g.plates[0], b = bbox(p.outline);
  near(b.h, 6.27 * 25.4, 0.02, 'length'); near(b.w, 1.26 * 25.4, 0.02, 'width');
  const s = p.holes.filter((h) => h.what === 'Screw');
  assert.equal(s.length, 2); near(Math.hypot(s[0].x - s[1].x, s[0].y - s[1].y), 5.875 * 25.4, 0.05, 'plate screws apart');
  const pots = d.controls.filter((c) => c.type === 'pot'); near(pots[0].y - pots[1].y, 75 / 32 * 25.4, 1e-9, 'pots apart');
  near(g.cavities[0].depth, 33.53 + 1.4, 1e-9, 'as deep as the blade switch needs');
  assert.ok(!g.holes.some((h) => h.kind === 'control' || h.kind === 'partscrew'), 'nothing is drilled in the wood for parts on a plate');
  assert.deepEqual(titles(d, ['error', 'warn']), []);
  // every part has at least the room asked for, and no corner is tighter than asked
  for (const f of C.partFits(d, g)) { assert.ok(f.gap > 2 - 0.55, `${f.part.type} ${f.gap}`); assert.ok(f.under >= 1.4 - 1e-6); }
});

test('moving or turning a plate carries its parts and rout; removing it leaves the parts', () => {
  const d = tStyle(), m = C.movePlate(d, d.plates[0].id, 5, -7), a = derive(d), b = derive(m);
  near(m.controls[0].x - d.controls[0].x, 5, 1e-9, 'part x'); near(bbox(b.cavities[0].poly).cy - bbox(a.cavities[0].poly).cy, -7, 0.01, 'rout y');
  const t = C.turnPlate(d, d.plates[0].id, Math.PI / 9);
  C.partFits(t, derive(t)).forEach((f, i) => near(f.gap, C.partFits(d, a)[i].gap, 0.05, 'same air after turning'));
  const r = C.removePlate(d, d.plates[0].id); assert.ok(r.controls.every((c) => c.mount === null)); assert.equal(r.cavities.length, 0);
});

test('parts that do not fit are named: too deep, into the wall, into each other, no rout, off the plate, short threads', () => {
  const d = tStyle(), set = (i, patch) => ({ ...d, controls: d.controls.map((c, j) => (j === i ? { ...c, ...patch } : c)) }), fixed = { ...d, cavities: [{ ...d.cavities[0], shape: 'rect', x: 92, y: -40, w: 28, h: 140, r: 8, depth: 35 }] };
  assert.deepEqual(titles(fixed, ['error']), []);
  const change = (i, patch) => titles({ ...fixed, controls: fixed.controls.map((c, j) => (j === i ? { ...c, ...patch } : c)) }, ['error', 'warn']).join('|');
  assert.match(change(1, { depth: 40 }), /Pot is .* too deep for the control cavity/);
  assert.match(change(1, { dia: 34 }), /Pot does not fit beside the wall of the control cavity/);
  assert.match(change(2, { y: fixed.controls[1].y - 15 }), /Pot and pot run into each other/);
  assert.match(change(2, { x: 20 }), /Pot has no rout under it/); assert.match(change(2, { x: 20 }), /runs off the control plate/);
  assert.match(change(1, { bush: 1 }), /threads do not reach through the plate/);
  assert.ok(set);
});

test('the depth and wall numbers are the plain arithmetic', () => {
  const d0 = defaultDesign(), c = C.makePart('p', 'pot', 100, -40), d = { ...d0, controls: [c], cavities: [{ id: 'v', name: 'Cavity', side: 'back', shape: 'rect', x: 100, y: -40, w: 60, h: 60, r: 1, angle: 0, depth: 38, cover: true, ledge: 5, coverDepth: 3 }] };
  const f = C.partFits(d, derive(d))[0];
  near(f.gap, 30 - 23.8 / 2, 0.05, 'beside'); near(f.under, 38 - 3 - 0.45 * 25.4, 1e-6, 'under, inside the cover'); near(f.panel, d.body.thickness - 38, 1e-9, 'wood left');
});

test('a pickguard is cut away around the neck and the bridge, opened for the pickups, and its screws stay in wood', () => {
  const d0 = defaultDesign(), p = C.plateAround(d0, 'pg'), d = { ...d0, plates: [p], controls: d0.controls.map((c) => ({ ...c, mount: 'pg' })), cavities: [C.defaultFollow('pg', 'cv', 'Control cavity', d0.body.thickness)] }, g = derive(d), q = g.plates[0];
  assert.equal(q.open.filter((o) => o.what === 'Pickup opening').length, d0.pickups.length);
  assert.ok(q.clearsBridge); for (const o of g.bridge.outlines) assert.ok(regionArea(intersect(o, q.region)) < 0.01, 'clear of the bridge');
  assert.equal(q.holes.filter((h) => h.what === 'Screw').length, 9);
  for (const h of q.holes) { assert.ok(pointInPoly(h, q.outer)); assert.ok(minDistPolys([h], q.outer).d > h.d / 2, 'a hole keeps off the edge'); }
  assert.ok(titles({ ...d, plates: [{ ...p, bridge: false }] }).some((t) => /runs under the bridge/.test(t)));
  assert.ok(titles({ ...d, neck: { ...d.neck, heelStandProud: 1 }, plates: [{ ...p, x: p.x - 20, y: p.y + 40 }] }).some((t) => /The end of the fretboard hits the pickguard/.test(t)));
  assert.ok(titles({ ...d, plates: [{ ...p, x: p.x + 60, body: false }] }).some((t) => /hangs over the edge of the body/.test(t)));
});

test('a plate from a drawing file: its edge, holes and openings, a part for each hole, and its own files', () => {
  // the lines as the file reader hands them over: millimeters, y up (the browser click-through loads a real SVG file)
  const box = (x0, y0, x1, y1) => ({ closed: true, pts: [{ x: x0, y: y0 }, { x: x1, y: y0 }, { x: x1, y: y1 }, { x: x0, y: y1 }] }), ring = (x, y, r) => ({ closed: true, pts: circlePoly(x, y, r, 0.02) });
  const p = C.plateFromLines('f', 'mine', [box(0, 0, 100, 60), ring(20, 30, 4.8), ring(50, 30, 4.8), ring(5, 55, 1.7), box(79, 17, 81, 43)], { x: 95, y: -30 });
  const b = bbox(derive({ ...defaultDesign(), plates: [p] }).plates[0].outline); near(b.w, 100, 0.1, 'width'); near(b.h, 60, 0.1, 'height');
  assert.equal(p.holes.length, 3); assert.equal(p.cutouts.length, 1); near(p.holes[0].d, 9.6, 0.05, 'hole size');
  const small = p.holes.find((h) => h.d < 5); assert.ok(small.x < 0 && small.y > 0);
  const d = C.partsForHoles({ ...defaultDesign(), controls: [], cavities: [], plates: [p] }, 'f', newId);
  assert.deepEqual(d.controls.map((c) => c.type).sort(), ['blade', 'pot', 'pot']); assert.equal(d.plates[0].holes.length, 1); near(d.controls.find((c) => c.type === 'blade').slotL, 26, 0.1, 'slot length');
  const g = derive(d), v = buildCncVectors(d, g), f = v.files.find((q) => q.plate);
  assert.ok(f.layers.some((L) => L.name === 'PLATE_OUTLINE') && f.layers.some((L) => /^THROUGH_POT_.*_HOLE$/.test(L.name)) && f.layers.some((L) => L.name === 'THROUGH_BLADE_SWITCH_SLOT'), f.layers.map((L) => L.name).join());
  assert.ok(cncDXF(f, 'mm').includes('PLATE_OUTLINE'));
  assert.ok(buildTemplates(d, g).sheets.some((s) => s.id === 'plate1'));
  near(bbox(derive({ ...d, plates: [C.scalePlate(d.plates[0], 2)] }).plates[0].outline).w, 200, 0.2, 'scaled');
});

test('loose lines that meet are joined into a closed edge', () => {
  const L = (...p) => ({ closed: false, pts: p.map(([x, y]) => ({ x, y })) });
  const j = C.joinLines([L([0, 0], [50, 0]), L([50, 30], [50, 0]), L([0, 30], [50, 30]), L([0, 30], [0, 0]), L([5, 5], [9, 9])]);
  assert.equal(j.filter((p) => p.closed).length, 1); near(Math.abs(signedArea(j.find((p) => p.closed).pts)), 1500, 1e-6, 'area');
});

test('a part dragged near an empty hole of its plate drops into it', () => {
  const d = { plates: [{ id: 'a', x: 10, y: 0, angle: Math.PI / 2, holes: [{ x: 5, y: 0, d: 9 }] }] };
  const s = C.snapToHole(d, { mount: 'a' }, 11, 6); near(s.x, 10, 1e-9, 'x'); near(s.y, 5, 1e-9, 'y');
  assert.deepEqual(C.snapToHole(d, { mount: 'a' }, 15, 6), { x: 15, y: 6 });
});

test('wiring: unreachable pickups are named, a channel joins them, and a drilled hole counts only at the right height', () => {
  const d = tStyle(), miss = (q) => runChecks(q, derive(q)).filter((f) => /No path for the wires/.test(f.title)).length;
  assert.equal(miss(d), 1);
  const ys = d.pickups.map((p) => p.y), lo = Math.min(...ys), hi = Math.max(...ys);
  const ch = (side, depth) => ({ ...d, channels: [{ ...C.makeChannel('c1', { x: 92, y: 0 }, { x: 0, y: lo }, side), depth }, { ...C.makeChannel('c2', { x: 0, y: lo }, { x: 0, y: hi }, side), depth }] });
  assert.equal(miss(ch('top', 15)), 0); assert.equal(miss(ch('drilled', 10)), 0); assert.equal(miss(ch('drilled', 40)), 1);
  // routed channels are wood taken away, in the solid and in the vectors; drilled ones are neither
  const wood = (q) => { const g = derive(q); return buildLayers(q, g).volume; }, base = wood(d);
  assert.ok(wood(ch('top', 15)) < base - 500, 'routed'); near(wood(ch('drilled', 10)), base, 1e-6, 'drilled');
  const g = derive(ch('top', 15)); assert.ok(buildCncVectors(ch('top', 15), g).files.find((f) => f.side === 'top').layers.some((L) => /WIRING_CHANNEL/.test(L.name)));
});

test('a blade switch in the wood cuts its slot right through and drills its screws', () => {
  const d0 = defaultDesign(), d = { ...d0, controls: [C.makePart('b', 'blade', 100, -40)] }, g = derive(d);
  assert.equal(g.cuts.filter((c) => c.kind === 'partslot' && c.depth === d.body.thickness).length, 1); assert.equal(g.holes.filter((h) => h.kind === 'partscrew').length, 2);
  assert.ok(buildCncVectors(d, g).files.find((f) => f.side === 'top').layers.some((L) => /BLADE_SWITCH_SLOT/.test(L.name)));
});

test('a drawn rout keeps the shape it was turned from', () => {
  const d = tStyle(), g = derive(d), poly = g.cavities[0].poly, b = bbox(poly);
  const free = { ...d.cavities[0], shape: 'free', x: b.cx, y: b.cy, depth: 35, outline: C.pointsFor(poly, b.cx, b.cy) };
  near(Math.abs(signedArea(C.cavityShape(d, free))), Math.abs(signedArea(poly)), Math.abs(signedArea(poly)) * 0.005, 'area');
});

// His words (23 December 2026): the pickguard "should also cut out around the body the same way and not run off. And if
// you specify a body roundover, it should move inward far enough to not sit over the roundover at all with a margin. If
// you drag it up into the horns, it should crop to their shape, minus any roundover."
test('a pickguard follows the body: clear of the edge, its roundover, bevel, binding and arm bevel by the margin, horns included', () => {
  const d0 = defaultDesign(), p = { ...C.plateAround(d0, 'pg'), edge: 2 };
  const at = (dx, dy, patch = {}, q = {}) => { const d = { ...d0, ...patch, body: { ...d0.body, ...(patch.body || {}) }, plates: [{ ...p, ...q, x: p.x + dx, y: p.y + dy }] }; return { d, g: derive(d, { tol: 0.01 }) }; };
  // the least distance from the plate's edge to the body's, over a plate that is all inside it
  const clear = (g) => { const P = g.plates[0]; assert.ok(regionArea(difference(P.outer, g.outline)) < 1e-6, 'nothing past the body'); return minDistPolys(P.outer, g.outline).d; };
  for (const [name, dx, dy] of [['over the treble side', 60, 0], ['up into the treble horn', 45, 90], ['up into the bass horn', -60, 90], ['off the tail', 0, -160]]) {
    for (const r of [0, 3.175, 12.7]) {
      const { g } = at(dx, dy, { body: { roundTopOn: r > 0, roundTop: r } });
      assert.ok(g.plates[0].cropped, name); assert.ok(Math.abs(clear(g) - (r + 2)) < 0.03, `${name}, ${r} mm roundover: ${clear(g).toFixed(3)} mm in from the edge`);
      for (const h of g.plates[0].holes.filter((q) => q.what === 'Screw')) assert.ok(minDistPolys([h], g.outline).d > r + 2 + h.d / 2, 'screws follow the new edge');
    }
  }
  const bound = at(60, 0, { body: { binding: { ...d0.body.binding, on: true, width: 1.5, depth: 6 } } });
  assert.ok(Math.abs(clear(bound.g) - 3.5) < 0.03, 'inside the binding');
  const bev = at(60, 0, { body: { edgeBevel: { ...d0.body.edgeBevel, on: true, width: 10, drop: 6 } } });
  assert.ok(regionArea(difference(bev.g.plates[0].outer, bev.g.bevelEdge.innerPoly)) < 1e-6 && Math.abs(minDistPolys(bev.g.plates[0].outer, bev.g.bevelEdge.innerPoly).d - 2) < 0.03, 'inside the edge bevel');
  const arm = { on: true, x1: 40, y1: 30, x2: 90, y2: -120, drop: 10, roll: 1, blend: 0, bounded: false, fade: 0 }, l = Math.hypot(50, 150);
  const slope = at(60, 0, { contours: { ...d0.contours, arm } });
  // (the body's middle is on the other side of the line, so every point keeps the margin back from it)
  const side = (q) => ((q.x - 40) * 150 + (q.y - 30) * 50) / l, home = Math.sign(side(slope.g.centroid));
  assert.ok(Math.abs(Math.min(...slope.g.plates[0].outer.map((q) => home * side(q))) - 2) < 0.03, 'short of the arm bevel');
  // where it was already inside, it is the shape that was drawn; and switched off, it is told on instead
  const small = at(0, 0, {}, { shape: 'rect', w: 30, h: 30, x: 0, y: 0 }); small.d.plates[0].x = 0; small.d.plates[0].y = -60;
  assert.equal(derive(small.d).plates[0].cropped, false);
  assert.ok(titles(at(60, 0, {}, { body: false }).d).some((t) => /hangs over the edge of the body/.test(t)));
  assert.ok(!titles(at(60, 0).d).some((t) => /hangs over the edge/.test(t)));
  assert.equal(C.makePlate('x').body, true);
});

test('a plate\u2019s screws move off a rout by themselves, and follow it when it moves', () => {
  const d = defaultDesign();
  d.plates = [C.makePlate('pg', { x: 60, y: -40, w: 70, h: 160, r: 12, pickups: false, bridge: false, body: false, screws: { n: 8, inset: 5, d: 3.5 } })];
  const even = derive(d).plates[0].holes.filter((h) => h.what === 'Screw');
  for (const h of [even[1], even[4]]) for (const [w, l] of [[24, 24], [50, 30]]) {
    const q = { ...d, cavities: [{ ...d.cavities[0], id: 'rt', name: 'Rout', side: 'top', shape: 'rect', x: h.x, y: h.y, w, h: l, r: 6, angle: 0, depth: 20, cover: false }] };
    const g = derive(q), cut = g.cuts.find((c) => c.ref === 'rt'), now = g.plates[0].holes.filter((s) => s.what === 'Screw');
    assert.ok(cut, 'the rout is cut'); assert.equal(now.length, 8);
    for (const s of now) { assert.ok(!pointInPoly(s, cut.poly), 'over wood'); assert.ok(minDistPolys([s], cut.poly).d >= 3.5 / 2 + 2.4, 'with wood beside it'); }
    assert.ok(now.filter((s) => s.moved).length >= 1);
    // the ones with nothing under them have not moved
    now.forEach((s, i) => { if (!s.moved) assert.ok(Math.hypot(s.x - even[i].x, s.y - even[i].y) < 1e-9); });
    for (let i = 0; i < 8; i++) for (let j = 0; j < i; j++) assert.ok(Math.hypot(now[i].x - now[j].x, now[i].y - now[j].y) > 8, 'no two screws together');
  }
});
