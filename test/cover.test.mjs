// Flush covers for cavities in the back (the owner, 30 December 2026: "a way to make a step down for the cover to be mounted flush ...
// magnets hold it in, or screws ... one end ... angled downward so you can push it and it pops out, or ... a little finger hole").
import test from 'node:test';
import assert from 'node:assert/strict';
import { defaultDesign, normalizeDesign, makeCavity, seatOnPocket, STARTERS } from '../src/model/design.js';
import { derive } from '../src/model/derive.js';
import { buildLayers } from '../src/model/solid.js';
import { runChecks } from '../src/model/checks.js';
import { defaultFollow } from '../src/model/controls.js';
import { placeHold, dropHold, holdLine, settleCover } from '../src/model/cover.js';
import { buildTemplates } from '../src/model/templates.js';
import { quickDesign } from '../src/model/quickstart.js';
import { buildCncVectors, cncDXF, cncReadme } from '../src/export/cnc.js';
import { buildCutPlan } from '../src/export/cutplan.js';
import { SOURCES } from '../src/data/sources.js';
import { COVER_BASIS, MAGNETS, LID_START, withMagnet, magnetListed } from '../src/data/covers.js';
import { difference, regionArea } from '../src/core/clip.js';
import { distToPoly, pointInPoly, bbox } from '../src/core/poly.js';

const SIZE = { magD: 25.4 / 4, magT: 25.4 / 8, magIn: true };
const make = (lid = {}, more = {}) => { const d = defaultDesign(), c = d.cavities[0]; d.cavities[0] = { ...c, x: c.x - 14, ...more, cover: true, lid: { ...c.lid, ...SIZE, ...lid } }; return d; };
const follow = (lid) => { const d = make(lid), c = d.cavities[0]; d.cavities[0] = { ...c, ...defaultFollow(null, c.id, c.name, 44), depth: c.depth, cover: true, lid: c.lid }; return d; };
const all = (d) => { const g = derive(d), id = d.cavities[0].id; return { g, id, m: g.covers[0], cavity: g.cuts.find((c) => c.id === id), recess: g.cuts.find((c) => c.id === id + ':cover'), notch: g.cuts.find((c) => c.id === id + ':notch') }; };
const says = (d) => { const g = derive(d); return runChecks(d, g, buildLayers(d, g)); };
const area = (a, b) => regionArea(b ? difference([a], [b]) : [{ outer: a, holes: [] }]);

test('the edge steps down by the cover’s thickness, a ledge’s width past the cavity', () => {
  for (const d of [make({ hold: 'none' }), follow({ hold: 'none' })]) {
    const { m, cavity, recess } = all(d), c = d.cavities[0];
    assert.equal(recess.depth, c.coverDepth); assert.equal(m.thickness, recess.depth);
    for (const q of recess.poly) assert.ok(Math.abs(distToPoly(q, cavity.poly).d - c.ledge) < 0.05);
    for (const q of m.outer) assert.ok(Math.abs(distToPoly(q, recess.poly).d - c.lid.gap) < 0.03, 'the cover has air all round');
  }
});

test('a design saved before this opens as it was', () => {
  const d = defaultDesign(), old = JSON.parse(JSON.stringify(d)); delete old.cavities[0].lid;
  assert.equal(derive(normalizeDesign(old)).covers.length, 0);
  Object.assign(old.cavities[0], { cover: true, ledge: 6, coverDepth: 2 });
  const { m, cavity, g } = all(normalizeDesign(old)), plain = derive(normalizeDesign({ ...old, cavities: [{ ...old.cavities[0], cover: false }] })).cuts.find((c) => c.kind === 'cavity');
  assert.equal(m.hold, 'none'); assert.deepEqual(cavity.poly, plain.poly); assert.ok(!g.holes.some((h) => /^cover/.test(h.kind)));
  const now = make({ hold: 'magnets', open: 'tip', tipDrop: 3 }); assert.deepEqual(normalizeDesign(JSON.parse(JSON.stringify(now))).cavities[0].lid, now.cavities[0].lid, 'and the new settings are kept');
  assert.equal(JSON.stringify(normalizeDesign(JSON.parse(JSON.stringify(now)))), JSON.stringify(normalizeDesign(now)), 'to the letter'); assert.equal(JSON.stringify(normalizeDesign(now).cavities), JSON.stringify(now.cavities));
});

test('screws and magnets stand in solid wood, clear of the parts and of the end that opens', () => {
  for (const base of [make, follow]) for (const n of [1, 2, 3, 4, 6]) for (const lid of [{ hold: 'screws' }, { hold: 'magnets' }, { hold: 'magnets', open: 'tip' }, { hold: 'magnets', open: 'notch' }, { hold: 'magnets', open: 'hole', end: 'up' }]) {
    const d = base({ ...lid, n }), { m, cavity, recess, g } = all(d), hs = g.holes.filter((h) => h.ref === m.id && /^cover/.test(h.kind)), said = `${JSON.stringify(lid)} ${n}`;
    assert.equal(hs.length, n, said);
    for (const h of hs) {
      assert.ok(!pointInPoly(h, cavity.poly) && distToPoly(h, cavity.poly).d >= h.d / 2 + 0.5, `${said}: wood round it`);
      assert.ok(pointInPoly(h, recess.poly) && Math.abs(distToPoly(h, recess.poly).d - m.lid.inset) < 0.05, said);
      if (m.tip) assert.ok(h.x * m.tip.u.x + h.y * m.tip.u.y < m.tip.at, `${said}: off the end that is pressed`);
    }
    assert.ok(m.spots.every((q) => q.room > 0), `${said}: ${m.spots.map((q) => q.room.toFixed(1))}`);
  }
});

test('a magnet’s hole is as deep as the magnet below the ledge; a screw’s only once it is entered', () => {
  const deep = (lid) => all(make(lid)).g.holes.find((h) => /^cover/.test(h.kind)).depth, t = make().cavities[0].coverDepth;
  assert.equal(deep({ hold: 'magnets', magT: 4 }), t + 4); assert.equal(deep({ hold: 'screws' }), null); assert.equal(deep({ hold: 'screws', pilotDeep: 9 }), t + 9);
});

test('the end that is pressed is lower, and pressing it lifts the other end', () => {
  for (const tipStep of [false, true]) {
    const d = make({ hold: 'none', open: 'tip', tipLong: 20, tipDrop: 2, tipStep }), { m, cavity } = all(d), vol = (q) => buildLayers(q, derive(q, { tol: 0.005 })).volume;
    const long = m.tip.s1 - m.tip.s0; assert.ok(Math.abs(m.tip.rise - (2 * (long - 20)) / 20) < 1e-6 && m.tip.rise > 5);
    const less = vol(make({ hold: 'none' })) - vol(d), full = area(m.tip.poly, cavity.poly) * 2;
    assert.ok(tipStep ? Math.abs(less / full - 1) < 0.01 : less > full * 0.5 && less < full * 0.95, `${tipStep}: ${less} of ${full}`);
  }
  for (const [end, on] of [['down', (b, t) => t.cy < b.cy], ['up', (b, t) => t.cy > b.cy], ['out', (b, t) => t.cx > b.cx], ['in', (b, t) => t.cx < b.cx]]) { const { m } = all(make({ hold: 'none', open: 'tip', end })); assert.ok(on(bbox(m.recess), bbox(m.tip.poly)), end); }
});

test('a finger notch opens beside the cover and a finger hole over the cavity; screws need neither', () => {
  const a = all(make({ hold: 'magnets', open: 'notch', notchDeep: 5 })), t = a.m.thickness; assert.equal(a.notch.depth, t + 5);
  const past = area(a.notch.poly, a.recess.poly); assert.ok(past > 100 && past < area(a.notch.poly) * 0.7, 'part of it is beside the cover');
  const b = all(make({ hold: 'magnets', open: 'hole' })); assert.ok(pointInPoly(b.m.finger, b.cavity.poly) && distToPoly(b.m.finger, b.cavity.poly).d > b.m.finger.d / 2); assert.ok(b.m.holes.some((h) => h.what === 'Finger hole'));
  assert.equal(all(make({ hold: 'screws', open: 'notch' })).notch, undefined);
});

test('one dragged slides along the ledge, stays there when the cavity moves or turns, and can be taken away', () => {
  const d = make({ hold: 'magnets' }), { g, id, m } = all(d), to = { x: m.spots[0].x - 30, y: m.spots[0].y + 25 }, e = placeHold(d, g, id, 0, to), b = all(e);
  assert.ok(Math.hypot(b.m.spots[0].x - m.spots[0].x, b.m.spots[0].y - m.spots[0].y) > 3); for (const k of [1, 2, 3]) assert.ok(Math.hypot(b.m.spots[k].x - m.spots[k].x, b.m.spots[k].y - m.spots[k].y) < 0.05, 'the others stay');
  assert.ok(distToPoly(b.m.spots[0], holdLine(b.m.recess, b.m.lid)).d < 0.01);
  const f = { ...e, cavities: [{ ...e.cavities[0], x: e.cavities[0].x - 6, y: e.cavities[0].y + 4 }] }, c = all(f); c.m.spots.forEach((q, i) => assert.ok(Math.hypot(q.x - b.m.spots[i].x + 6, q.y - b.m.spots[i].y - 4) < 0.05));
  assert.equal(all(dropHold(e, b.g, id, 1)).m.spots.length, 3);
});

test('the checks speak up when it cannot work, and are content when it can', () => {
  const list = (d) => says(d).filter((r) => r.ref === d.cavities[0].id && r.level !== 'ok').map((r) => r.title).join(' | ');
  assert.ok(!/cover/.test(list(make({ hold: 'screws' }))), list(make({ hold: 'screws' }))); assert.ok(says(make()).some((r) => r.level === 'ok' && /cover sits flush/.test(r.title)));
  assert.match(list(make({ hold: 'magnets' })), /Nothing helps you lift/); assert.ok(!/Nothing helps/.test(list(make({ hold: 'magnets', open: 'tip' }))));
  assert.match(list(make({}, { x: 120 })), /runs off the body|from the body edge/); assert.match(list(make({}, { coverDepth: 12, depth: 12 })), /as deep as the cavity/);
  assert.match(list(make({ hold: 'magnets', mate: true, mateDeep: 3 })), /go through/); assert.match(list(make({ open: 'tip', hold: 'none', tipLong: 90 })), /shortened/);
});

test('the CNC files carry the ledge, the holes, the end to press, and the cover as a part of its own', () => {
  const names = (d, side = 'back', units = 'mm') => { const v = buildCncVectors(d, derive(d), { units }), f = v.files.find((q) => q.side === side); return f ? f.layers.map((l) => l.name) : null; };
  const slope = names(make({ hold: 'magnets', open: 'tip', mate: true })), step = names(make({ hold: 'magnets', open: 'tip', tipStep: true }));
  for (const n of ['BACK_CONTROL_CAVITY_COVER_RECESS_3.18MM_DEEP', 'BACK_CONTROL_CAVITY_COVER_MAGNET_6.35MM_HOLE_6.35MM_DEEP', 'BACK_CONTROL_CAVITY_COVER_SLOPED_END_DOWN_TO_5.18MM_DEEP']) assert.ok(slope.includes(n), `${n} in ${slope}`);
  assert.ok(step.includes('BACK_CONTROL_CAVITY_COVER_LOW_END_5.18MM_DEEP')); assert.ok(names(make()).includes('BACK_CONTROL_CAVITY_COVER_SCREW_2.00MM_HOLE_DEPTH_TO_SUIT'));
  assert.deepEqual(names(make({ hold: 'magnets', open: 'hole', mate: true }), 'cover1'), ['COVER_OUTLINE', 'THROUGH_FINGER_HOLE_20.00MM_HOLE', 'INSIDE_MAGNET_POCKET_6.35MM_HOLE_2.00MM_DEEP']);
  assert.ok(names(make(), 'cover1', 'in').includes('THROUGH_SCREW_0.1260IN_HOLE')); assert.equal(names(defaultDesign(), 'cover1'), null);
  const d = make({ hold: 'magnets', open: 'notch' }), v = buildCncVectors(d, derive(d)), f = v.files.find((q) => q.cover); assert.match(cncDXF(f), /COVER_OUTLINE/); assert.match(cncReadme(d, v, v.files.map((q) => q.side)), /Each cover file is a separate part/);
});

test('templates: the recess, whatever goes in after it, and a pattern of the cover to drill through', () => {
  const sheets = (lid) => { const d = make(lid), t = buildTemplates(d, derive(d)); assert.deepEqual(t.problems, []); return t.sheets; }, text = (s) => s.words.flatMap((w) => w.lines.map((l) => l.text)).join(' | ');
  const slope = sheets({ hold: 'magnets', open: 'tip' }), cover = slope.find((s) => s.id === 'cover'), pat = slope.find((s) => s.id === 'cover1');
  assert.match(text(cover), /slope the end away from the neck by hand, from 1\/8 in to .* deep over its last/); assert.match(text(pat), /Lay it in the recess to drill the ledge, 1\/8 in deep/); assert.equal(pat.items.filter((i) => i.type === 'cut' && i.layer === 'CUT_INSIDE').length, 4);
  assert.match(text(pat), /1\/4 IN HOLE, 1\/8 IN DEEP/);
  const narrow = quickDesign({ shape: 'doublecut', rout: 'back', guard: false }); Object.assign(narrow.cavities[0].lid, SIZE, { hold: 'magnets' }); assert.deepEqual(buildTemplates(narrow, derive(narrow)).problems, [], 'nor on a narrow cover');
  assert.ok(!text(slope.find((s) => s.id === 'back')).includes('MAGNET'), 'the ledge’s holes are drilled through the pattern');
  assert.ok(sheets({ hold: 'magnets', open: 'tip', tipStep: true }).some((s) => /end to press template/.test(s.name))); assert.ok(sheets({ hold: 'magnets', open: 'notch' }).some((s) => /finger notch template/.test(s.name)));
});

test('the cutting plan for Aspire cuts the ledge and says what it leaves', () => {
  const plan = (lid) => { const d = make(lid); return buildCutPlan(d, derive(d)); }, ops = (p) => p.sides.find((s) => s.side === 'back').ops.map((o) => `${o.name} ${o.depth.toFixed(2)}`).join(' | ');
  const a = plan({ hold: 'magnets', open: 'tip' }); assert.match(ops(a), /Control cavity cover recess 3\.17/); assert.match(ops(a), /cover magnet 6\.35/); assert.ok(!/end to press/.test(ops(a))); assert.match(a.notes.join(), /sloped end under the control cavity cover is not cut/);
  const b = plan({ hold: 'magnets', open: 'tip', tipStep: true }); assert.match(ops(b), /end to press 5\.17/); assert.ok(!/sloped/.test(b.notes.join())); assert.match(plan().notes.join(), /No depth has been entered for .*control cavity cover screw/);
});

test('a guitar begun in the quick start with rear controls has a flush cover with nothing to fix', () => {
  for (const shape of Object.keys(STARTERS)) { const d = quickDesign({ shape, rout: 'back', guard: false }), g = derive(d); assert.equal(g.covers.length, 1, shape); const bad = says(d).filter((r) => /cover/.test(r.title) && ['error', 'warn'].includes(r.level)); assert.deepEqual(bad.map((r) => r.title), [], shape); }
  for (const shape of Object.keys(STARTERS)) for (const sw of ['blade', 'none']) for (const open of ['tip', 'hole']) { // and changed to magnets, which take more room than screws, every part still fits
    const d = quickDesign({ shape, rout: 'back', guard: false, sw, pots: 2 }); d.cavities[0].lid = { ...withMagnet(d.cavities[0].lid, 6, 3), hold: 'magnets', open }; assert.deepEqual(says(d).filter((r) => ['error', 'warn'].includes(r.level)).map((r) => r.title), [], `${shape} ${sw} ${open}`);
  }
});

test('it asks for the magnet’s size: nothing is made for magnets until one is picked, metric first', () => {
  const d = make({ hold: 'magnets', magD: 0, magT: 0 }), { g, m, cavity } = all(d), plain = all(make({ hold: 'none' }));
  assert.equal(LID_START.magD, 0); assert.equal(LID_START.magIn, false); assert.equal(m.spots.length, 0); assert.ok(!g.holes.some((h) => /^cover/.test(h.kind))); assert.equal(area(cavity.poly).toFixed(3), area(plain.cavity.poly).toFixed(3));
  assert.ok(says(d).some((r) => r.level === 'warn' && /Pick the size of the magnets/.test(r.title))); assert.ok(!says(d).some((r) => /do not fit on it/.test(r.title)));
  for (const [u, list] of Object.entries(MAGNETS)) for (const s of list) {
    const e = make(); e.cavities[0].lid = { ...withMagnet({ ...e.cavities[0].lid, magIn: u === 'in' }, s.d, s.t), hold: 'magnets', open: 'tip' }; const b = all(e), hs = b.g.holes.filter((h) => h.kind === 'covermagnet');
    assert.equal(magnetListed(b.m.lid).label, s.label); assert.equal(hs.length, 4); assert.ok(hs.every((h) => h.d === s.d && Math.abs(h.depth - b.m.thickness - s.t) < 1e-9 && distToPoly(h, b.recess.poly).d >= s.d / 2 + 0.9), `${s.label}: inside the edge`);
    assert.deepEqual(says(e).filter((r) => r.ref === b.id && ['warn', 'error'].includes(r.level)).map((r) => r.title), [], s.label);
  }
  const e = make({ hold: 'magnets', magD: 6, magT: 3, magIn: false }); assert.equal(e.units, 'in'); assert.ok(buildTemplates(e, derive(e)).sheets.find((s) => s.id === 'cover1').labels.some((l) => /6\.0 MM HOLE, 3\.0 MM DEEP/.test(l.text.join(' '))), 'the pattern says a metric magnet in millimeters');
  assert.ok(says(make({ hold: 'magnets', magD: 12, magT: 3 })).some((r) => /break through its edge/.test(r.title)));
});

test('a new back cavity starts where its cover has room, on every body', () => {
  for (const k of Object.keys(STARTERS)) {
    const d = defaultDesign(); d.outline = seatOnPocket(JSON.parse(JSON.stringify(STARTERS[k].outline)), d.neck); d.cavities = []; d.controls = [];
    d.cavities = [settleCover(d, derive(d), { ...makeCavity(95, -30, 44.45), cover: true })]; const bad = says(d).filter((r) => /cover/.test(r.title) && r.level !== 'ok').map((r) => r.title); assert.deepEqual(bad, [], k);
  }
});

test('every number has a basis, and a published one a source', () => {
  for (const [k, [b, s, words]] of Object.entries(COVER_BASIS)) { assert.ok(['published', 'scaled', 'shop', 'assumed'].includes(b) && words, k); assert.ok(b === 'assumed' ? s === null : [s].flat().every((q) => SOURCES[q]), k); }
});
