// The routing templates as a set: the enclosed neck pocket, the outline on its own, dowels every sheet shares, add-ons,
// labels with arrows, the logo, and slots to scribe through. Run with: node --test test/templates.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { defaultDesign, normalizeDesign, makeBridge, seatOnPocket, STARTERS } from '../src/model/design.js';
import { derive } from '../src/model/derive.js';
import { buildTemplates, toolOffset } from '../src/model/templates.js';
import { dowelsOf, withAddOn, clearanceAt, isHidden, besideBody } from '../src/model/dowels.js';
import { addOnName } from '../src/model/addons.js';
import { bevelPlane, bellyDish } from '../src/model/solid.js';
import { brandMark } from '../src/model/brand.js';
import { withSGuard } from '../src/model/sguard.js';
import { startingGuard, withGuard } from '../src/model/controls.js';
import { setWords } from '../src/model/sheettext.js';
import { newHeel } from '../src/model/heel.js';
import { runChecks } from '../src/model/checks.js';
import { POCKET_SHEET, SCRIBE, ADDON_SHEET, TAB, LETTER, DEEPEST } from '../src/data/templates.js';
import { BRIDGES } from '../src/data/bridges.js';
import { PICKUPS } from '../src/data/pickups.js';
import { bbox, pointInPoly, distToPoly, minDistPolys, signedArea } from '../src/core/poly.js';
import { MM_PER_IN as IN } from '../src/core/units.js';

const near = (a, b, tol, msg) => assert.ok(Math.abs(a - b) <= tol, `${msg || 'value'}: expected ${b} +/- ${tol}, got ${a}`);
const from = (key, patch = {}) => { const d = defaultDesign(); d.outline = seatOnPocket(JSON.parse(JSON.stringify(STARTERS[key].outline)), d.neck); return { ...d, ...patch }; };
const make = (d) => { const g = derive(d, { tol: 0.005 }); return { g, t: buildTemplates(d, g) }; };
const sheet = (t, id) => t.sheets.find((s) => s.id === id);
const outside = (s) => s.items.filter((i) => i.layer === 'CUT_OUTSIDE').map((i) => i.poly);
const openings = (s) => s.items.filter((i) => i.layer === 'CUT_INSIDE' && !i.hole && !s.slots.includes(i.poly)).map((i) => i.poly);
let made = 0; const id = (p) => `${p}test${made++}`;
const guarded = () => { const d = from('doublecut'); d.cavities = []; d.bridge = makeBridge('trem2'); return withSGuard(d, id); };
const everything = (d) => { d.contours.arm.on = true; d.contours.belly.on = true; d.body.heel = newHeel(); return d; };

test('the cavity template closes the neck pocket all round and leaves room to start the router off the wood', () => {
  for (const key of Object.keys(STARTERS)) for (const bushing of [false, true]) {
    const d = from(key); if (bushing) d.tooling.cavity = { mode: 'bushing', bit: IN / 4, bushing: (5 / 8) * IN };
    const { g, t } = make(d), s = sheet(t, 'top'), grow = toolOffset(d.tooling.cavity);
    assert.deepEqual(t.problems, [], key);
    const [outer, ...more] = outside(s); assert.equal(more.length, 0, `${key}: one piece`);
    const pocket = openings(s).find((p) => pointInPoly({ x: 0, y: g.mouthY + 20 }, p)); assert.ok(pocket, `${key}: the opening runs past the body`);
    const b = bbox(pocket); near(b.y0, g.heelY - grow, 0.01, `${key}: end wall`); near(b.y1, g.mouthY + POCKET_SHEET.runout + grow, 0.01, `${key}: run-out`);
    for (const p of pocket) assert.ok(pointInPoly(p, outer) && distToPoly(p, outer, true).d > POCKET_SHEET.rim - 0.5, `${key}: a rim all round`);
    assert.ok(pocket.filter((p) => p.y > g.heelY + d.neck.heelCornerR + 0.5 && p.y < g.mouthY + 60).every((p) => Math.abs(Math.abs(p.x) - g.neckHalf(p.y) - grow) < 0.02), `${key}: sides on the fretboard's edges`);
    // template on both sides of the pocket's mouth to carry the router
    for (const x of [-1, 1]) for (const y of [g.heelY + 5, g.mouthY, g.mouthY + 50]) assert.ok(pointInPoly({ x: x * (g.neckHalf(y) + POCKET_SHEET.side - 9), y }, outer), `${key}: support beside the pocket at ${y}`);
    // the body lies inside it, and well below the pocket its edge is the body's own
    for (let i = 0; i < g.outline.length; i += 5) { const q = g.outline[i], off = distToPoly(q, outer, true).d; assert.ok(pointInPoly(q, outer) || off < 0.03, `${key}: covers the body`); if (q.y < g.heelY - 80) assert.ok(off < 0.03, `${key}: the edge is the body's at y=${q.y}`); }
  }
});

test('the outline is a template of its own: the whole body, dowels and slots, and no cavities', () => {
  const { g, t } = make(everything(from('jstyle'))), s = sheet(t, 'outline');
  assert.deepEqual(t.sheets.map((q) => q.id), ['top', 'outline', 'back']);
  near(Math.abs(signedArea(outside(s)[0])), g.area, 0.5, 'the whole body');
  assert.equal(openings(s).length, 0); assert.equal(s.items.filter((i) => i.hole).length, 2); assert.ok(s.slots.length > 3);
  const d = from('jstyle'); d.tooling.outline = { mode: 'bushing', bit: IN / 2, bushing: (3 / 4) * IN };
  const b = make(d), oO = toolOffset(d.tooling.outline);
  for (const p of outside(sheet(b.t, 'outline'))[0]) near(distToPoly(p, b.g.outline, true).d, oO, 0.02, 'the bushing offset is on the outline template');
});

test('every template has the dowels in the same two spots, solid all round', () => {
  for (const d of [everything(from('doublecut')), guarded(), from('tstyle', { bridge: makeBridge('tom') })]) {
    const { t } = make(d), want = dowelsOf(d); assert.equal(want.length, 2);
    for (const s of t.sheets.filter((q) => !q.id.startsWith('plate'))) {
      const turn = s.side === 'back' ? -1 : 1;
      for (const p of want) {
        const hole = s.items.find((i) => i.circle && Math.hypot(i.circle.x - turn * p.x, i.circle.y - p.y) < 1e-6 && Math.abs(i.circle.r - d.tooling.regPin / 2) < 1e-6); assert.ok(hole, `${s.id}: a dowel hole at ${p.x}, ${p.y}`);
        for (const i of s.items) if (i.type === 'cut' && i !== hole) assert.ok(minDistPolys(i.poly, hole.poly).d > 1.9, `${s.id}: solid round the dowel`);
      }
    }
  }
});

test('with a pickguard both dowels hide under it', () => {
  const d = guarded(), g = derive(d), both = dowelsOf(d);
  assert.ok(both.every((p) => g.plates.some((q) => pointInPoly(p, q.outer)) && isHidden(p, g)));
  assert.ok(Math.hypot(both[0].x - both[1].x, both[0].y - both[1].y) >= 90);
  assert.ok(!runChecks(d, g).some((r) => /Dowel/.test(r.title)));
});

test('a guide bushing\u2019s larger openings keep off the dowels', () => {
  const d = from('tstyle'); d.tooling.cavity = { mode: 'bushing', bit: IN / 4, bushing: (5 / 8) * IN };
  const g = derive(d); for (const p of dowelsOf(d)) assert.ok(clearanceAt(p, g, [], toolOffset(d.tooling.cavity)) >= d.tooling.regPin / 2 + 2);
  assert.deepEqual(make(d).t.problems, []);
  const bad = { ...d, tooling: { ...d.tooling, regHoles: [{ x: 0, y: 1.5 }, { x: 0, y: g.heelY - 7 }] } };
  assert.match(make(bad).t.problems.join(), /dowel hole runs into an opening/); assert.ok(runChecks(bad, g).some((r) => /Dowel hole 2 is too close/.test(r.title)));
});

test('every pickup and bridge can be an add-on: its own openings at true size, on the dowels', () => {
  const base = from('doublecut'), neck = base.pickups.slice().sort((a, b) => b.y - a.y)[0].id;
  const list = [...Object.keys(PICKUPS).filter((k) => k !== 'custom').map((type) => ({ id: `p${type}`, kind: 'pickup', at: neck, type })), ...Object.keys(BRIDGES).filter((k) => k !== 'none' && !/Own$/.test(k)).map((type) => ({ id: `b${type}`, kind: 'bridge', type }))];
  for (const e of list) {
    const d = withAddOn(base, e), { t } = make(d), got = t.sheets.filter((s) => s.id.startsWith(`add-${e.id}`)); assert.ok(got.length, e.type);
    const s = got[0], want = dowelsOf(d);
    assert.ok(s.brandBox && s.legendBox, `${e.type}: logo and title`);
    assert.equal(s.items.filter((i) => i.circle && want.some((p) => Math.hypot(i.circle.x - (s.side === 'back' ? -1 : 1) * p.x, i.circle.y - p.y) < 1e-6)).length, 2, `${e.type}: both dowels`);
    const swap = derive(e.kind === 'pickup' ? { ...d, pickups: d.pickups.map((p) => (p.id === neck ? { ...p, type: e.type } : p)) } : { ...d, bridge: makeBridge(e.type) }, { tol: 0.005 });
    const mine = swap.cuts.filter((c) => c.ref === (e.kind === 'pickup' ? neck : 'bridge') && c.side === s.side && c.kind !== 'pickupPart' && c.kind !== 'bridgePart');
    for (const c of mine) { const b = bbox(c.poly), x = s.side === 'back' ? -b.cx : b.cx; assert.ok(openings(s).some((p) => { const q = bbox(p); return q.x0 <= x - b.w / 2 + 0.02 && q.x1 >= x + b.w / 2 - 0.02 && q.y0 <= b.y0 + 0.02 && q.y1 >= b.y1 - 0.02; }), `${e.type}: ${c.label}`); }
    if (mine.length) { const b = bbox(outside(s)[0]), o = bbox(openings(s).flat()); assert.ok(o.x0 - b.x0 > ADDON_SHEET.side - 0.1 && b.x1 - o.x1 > ADDON_SHEET.side - 0.1, `${e.type}: room for the router`); }
  }
  assert.equal(addOnName(base, list.find((e) => e.type === 'humbucker')), 'Humbucker, neck pickup');
});

test('adding an add-on leaves the dowels where they are, unless its opening needs the spot', () => {
  const d = from('doublecut'), was = dowelsOf(d), one = withAddOn(d, { id: 'a', kind: 'pickup', at: d.pickups[0].id, type: 'p90' });
  assert.deepEqual(one.tooling.regHoles, was);
  const two = withAddOn(d, { id: 'b', kind: 'bridge', type: 'trem6' in BRIDGES ? 'trem6' : 'trem2' }); assert.deepEqual(make(two).t.problems, []);
});

test('each opening, contour and set of holes has a label, its depth, and an arrow that reaches it over solid template', () => {
  for (const d of [everything(from('doublecut')), everything(from('tstyle')), everything(guarded())]) {
    const { g, t } = make(d);
    for (const s of t.sheets) {
      const cuts = s.items.filter((i) => i.type === 'cut' && i.layer === 'CUT_INSIDE').map((i) => i.poly), outer = outside(s)[0];
      for (const [i, L] of s.labels.entries()) {
        const a = s.arrows[i], end = Math.min(...cuts.concat([outer]).map((p) => distToPoly(a.to, p, true).d)); assert.ok(end < 1.2, `${s.id}: ${L.text.join(' ')} stops ${end.toFixed(1)} mm short`);
        for (let k = 0; k <= 20; k++) { const p = { x: a.from.x + ((a.to.x - a.from.x) * k) / 20, y: a.from.y + ((a.to.y - a.from.y) * k) / 20 }; assert.ok(pointInPoly(p, outer) && !cuts.some((c) => pointInPoly(p, c)), `${s.id}: ${L.text.join(' ')}: its arrow crosses an opening`); }
        for (const q of [[L.box.x0, L.box.y0], [L.box.x1, L.box.y0], [L.box.x1, L.box.y1], [L.box.x0, L.box.y1]]) assert.ok(pointInPoly({ x: q[0], y: q[1] }, outer) && !cuts.some((c) => pointInPoly({ x: q[0], y: q[1] }, c)), `${s.id}: ${L.text.join(' ')} is on the template`);
        for (const M of s.labels.slice(i + 1)) assert.ok(L.box.x1 < M.box.x0 || M.box.x1 < L.box.x0 || L.box.y1 < M.box.y0 || M.box.y1 < L.box.y0, `${s.id}: ${L.text} over ${M.text}`);
      }
    }
    const said = sheet(t, 'top').labels.map((l) => l.text.join(' '));
    for (const want of [/^NECK POCKET 5\/8 IN DEEP$/, /^NECK PICKUP 3\/4 IN DEEP$/, /^BRIDGE PICKUP 3\/4 IN DEEP$/, /^DOWEL X2 1\/4 IN HOLE$/]) assert.ok(said.some((l) => want.test(l)), `${want} in ${said.join(' | ')}`);
    assert.ok(g);
  }
});

test('the logo is on every template, on solid sheet', () => {
  const d = everything(guarded()); d.tooling.extras = [{ id: 'x', kind: 'bridge', type: 'tom' }];
  for (const s of make(d).t.sheets) { const B = s.brandBox; assert.ok(B && B.x1 - B.x0 >= 13, s.id); for (const i of s.items) if (i.type === 'cut') for (const p of i.poly) assert.ok(p.x < B.x0 || p.x > B.x1 || p.y < B.y0 || p.y > B.y1, `${s.id}: a cut runs through the logo`); }
});

test('contours are 1/8 in dashed slots on their line, clear of everything else', () => {
  for (const key of Object.keys(STARTERS)) {
    const d = everything(from(key)); if (key === 'tstyle') { d.contours.arm.on = false; d.contours.belly.on = false; d.body.heel = undefined; d.body.edgeBevel.on = true; d.body.backBevel = { ...d.body.edgeBevel }; }
    d.tooling.marks = 'two'; const { t } = make(d);
    for (const who of ['outline', 'back']) {
      const s = sheet(t, who), all = s.items.filter((i) => i.type === 'cut'); assert.ok(s.slots.length >= 3, `${key} ${who}: ${s.slots.length} slots`);
      for (const q of s.slots) {
        const b = bbox(q), len = (Math.abs(signedArea(q)) - Math.PI * (SCRIBE.width / 2) ** 2) / SCRIBE.width + SCRIBE.width;
        assert.ok(len > 7 && len < SCRIBE.dash * 1.7, `${key} ${who}: a dash ${len.toFixed(1)} long`); assert.ok(b.w > 3.1 && b.h > 3.1);
        for (const i of all) if (i.poly !== q) assert.ok(minDistPolys(q, i.poly).d > SCRIBE.wall - 0.15, `${key} ${who}: a thin wall, ${minDistPolys(q, i.poly).d.toFixed(2)}`);
      }
    }
  }
  const { t } = make(from('doublecut')); assert.ok(t.sheets.every((s) => !s.slots.length), 'no contours, no slots');
});

test('older files open with the new set of templates, and a choice made since is kept', () => {
  const old = (tooling) => { const d = JSON.parse(JSON.stringify(defaultDesign())); delete d.tooling.layout; delete d.tooling.extras; Object.assign(d.tooling, tooling); return normalizeDesign(d).tooling; };
  assert.equal(old({ pocketSheet: 'top', regHoles: [] }).layout, 'set'); assert.equal(old({ pocketSheet: 'top', regHoles: [] }).regHoles, null); assert.equal('pocketSheet' in old({ pocketSheet: 'own' }), false);
  assert.deepEqual(old({ regHoles: [{ x: 1, y: 2 }, { x: 'a' }] }).regHoles, [{ x: 1, y: 2 }]);
  assert.deepEqual(old({ layout: 'one', regHoles: [], extras: [{ id: 'a', kind: 'bridge', type: 'nope' }, { id: 'b', kind: 'bridge', type: 'tom' }] }).regHoles, []);
  assert.deepEqual(old({ extras: [{ id: 'a', kind: 'bridge', type: 'nope' }, { id: 'b', kind: 'bridge', type: 'tom' }, { id: 'c', kind: 'pickup', at: 'z', type: 'custom' }] }).extras.map((e) => e.id), ['b']);
  const gone = from('doublecut'); gone.tooling.extras = [{ id: 'a', kind: 'pickup', at: 'missing', type: 'p90' }]; assert.equal(make(gone).t.sheets.length, 3, 'an add-on for a pickup that is gone is left out');
});

test('every label in a set has the same height, and all of them fit, with any bridge on any body', () => {
  const types = Object.keys(BRIDGES);
  for (const [i, type] of types.entries()) {
    const d = everything(from(Object.keys(STARTERS)[i % 4])); d.bridge = makeBridge(type); if (i % 2) d.tooling.dowelPlace = 'tabs';
    const { t } = make(d); assert.deepEqual(t.problems, [], type);
    for (const s of t.sheets) { assert.deepEqual(s.missed, [], `${type}: ${s.id}`); assert.ok(s.labels.every((l) => l.size === LETTER.label[0]), `${type}: ${s.id}: ${s.labelHeight}`); }
  }
  const { t } = make(guarded()); for (const s of t.sheets) assert.equal(s.labelHeight, s.id.startsWith('plate') ? LETTER.plate[0] : LETTER.label[0], s.id);
});

test('a short slot square to the edge points at the deepest spot of the arm and belly cuts, with the depth the 3D model has there', () => {
  for (const key of Object.keys(STARTERS)) for (const bushing of [false, true]) {
    const d = everything(from(key)); d.tooling.marks = 'two'; if (bushing) d.tooling.outline = { mode: 'bushing', bit: IN / 2, bushing: (3 / 4) * IN };
    const { g, t } = make(d), T = d.body.thickness - 3;
    for (const [who, name, depth, turn] of [['outline', 'ARM', bevelPlane(d.contours.arm, g.outline, g.centroid, T).depth, 1], ['back', 'BELLY', bellyDish(d.contours.belly, T).depth, -1]]) {
      const s = sheet(t, who), i = s.labels.findIndex((l) => l.text.join(' ').startsWith(`${name} CUT DEEPEST`)); assert.ok(i >= 0, `${key}: ${name} is marked`);
      const most = Math.max(...g.outline.map((p) => depth(p.x, p.y))), slot = s.slots.slice().sort((a, b) => distToPoly(s.arrows[i].to, a, true).d - distToPoly(s.arrows[i].to, b, true).d)[0];
      // the slot's own line, carried on to the body's edge
      const pts = slot.map((p) => ({ x: turn * p.x, y: p.y })), c = { x: (bbox(pts).x0 + bbox(pts).x1) / 2, y: (bbox(pts).y0 + bbox(pts).y1) / 2 }, end = pts.slice().sort((a, b) => Math.hypot(b.x - c.x, b.y - c.y) - Math.hypot(a.x - c.x, a.y - c.y))[0], hit = distToPoly(c, g.outline, true);
      near(depth(hit.x, hit.y), most, 0.05, `${key}: ${name} deepest at the edge`);
      const l = Math.hypot(c.x - hit.x, c.y - hit.y), across = Math.abs((end.x - c.x) * (c.y - hit.y) - (end.y - c.y) * (c.x - hit.x)) / l; assert.ok(across < SCRIBE.width / 2 + 0.05, `${key}: ${name}: the slot points straight at the edge (${across.toFixed(2)})`);
      const said = s.labels[i].text.join(' ').match(/([\d.]+|\d+\/\d+|\d+-\d+\/\d+) IN AT EDGE/); assert.ok(said, s.labels[i].text.join(' ')); near(said[1].includes('/') ? eval(said[1].replace('-', '+')) : +said[1], most / IN, 0.0006, `${key}: ${name} label`);
      if (!bushing) assert.ok(s.items.some((q) => q.layer === 'ENGRAVE' && Math.hypot(q.line[0].x - turn * hit.x, q.line[0].y - hit.y) < 0.6), `${key}: ${name}: a line runs on to the edge`);
    }
  }
  const off = from('doublecut'); off.contours.belly.on = true; off.contours.belly.x = -40; off.contours.belly.reach = 30; // stops short of the edge
  assert.ok(!make(off).t.sheets.some((s) => s.labels.some((l) => /DEEPEST/.test(l.text.join(' '))))); assert.ok(DEEPEST.length > 15);
});

test('dowels on tabs: every template bulges round the same two holes, outside the body, and the body is otherwise untouched', () => {
  for (const key of Object.keys(STARTERS)) for (const bushing of [false, true]) {
    const d = everything(from(key)); d.tooling.dowelPlace = 'tabs'; if (bushing) { d.tooling.outline = { mode: 'bushing', bit: IN / 2, bushing: (3 / 4) * IN }; d.tooling.cavity = { mode: 'bushing', bit: IN / 4, bushing: (5 / 8) * IN }; }
    d.tooling.extras = [{ id: 'x', kind: 'pickup', at: d.pickups[0].id, type: 'p90' }];
    const { g, t } = make(d), pins = dowelsOf(d), r = d.tooling.regPin / 2, oO = toolOffset(d.tooling.outline); assert.deepEqual(t.problems, [], key);
    assert.equal(pins[0].x, 0, 'one on the centerline'); assert.ok(pins[0].y < g.bbox.y0 && pins[1].x < 0 && pins[1].y > g.bbox.cy, `${key}: below the lower bout, and beside the bass horn`);
    for (const p of pins) { assert.ok(!pointInPoly(p, g.outline)); near(distToPoly(p, g.outline, true).d - r, TAB.gap, 0.08, `${key}: clear of the body`); }
    for (const s of t.sheets) {
      const turn = s.side === 'back' ? -1 : 1, outer = outside(s); assert.equal(outer.length, 1, `${key} ${s.id}: one piece`);
      for (const p of pins) {
        const q = { x: turn * p.x, y: p.y }; assert.ok(s.items.some((i) => i.circle && Math.hypot(i.circle.x - q.x, i.circle.y - q.y) < 1e-6), `${key} ${s.id}: the hole`);
        assert.ok(pointInPoly(q, outer[0]) && distToPoly(q, outer[0], true).d >= r + TAB.rim - 0.05, `${key} ${s.id}: solid round the hole`);
      }
    }
    for (const p of outside(sheet(t, 'outline'))[0]) if (pins.every((q) => Math.hypot(p.x - q.x, p.y - q.y) > 60)) near(distToPoly(p, g.outline, true).d, oO, 0.02, `${key}: the rest of the edge is the body's`);
    assert.ok(!runChecks(d, g).some((x) => /Dowel/.test(x.title)), key);
    const more = withAddOn(d, { id: 'y', kind: 'bridge', type: 'tom' }); assert.deepEqual(dowelsOf(more), pins, 'an add-on does not move them');
  }
});

test('a tab keeps off a rout that runs out of the tail, slides along the edge, and is flagged where it cannot work', () => {
  const d = from('tstyle', { bridge: makeBridge('jazzmaster') }); d.tooling.dowelPlace = 'tabs'; assert.deepEqual(make(d).t.problems, []); assert.ok(Math.abs(dowelsOf(d)[0].x) > 20);
  const e = from('jstyle'), g = derive(e); e.tooling.dowelPlace = 'tabs';
  for (const p of [{ x: 300, y: 0 }, { x: 60, y: 0 }, { x: -200, y: -200 }, { x: -90, y: 100 }]) { const q = besideBody(e, g.outline, p); near(distToPoly(q, g.outline, true).d, e.tooling.regPin / 2 + TAB.gap, 0.3, `beside the body from ${p.x}, ${p.y}`); assert.ok(!pointInPoly(q, g.outline)); }
  assert.equal(besideBody(e, g.outline, { x: 2, y: -300 }).x, 0, 'settles on the centerline');
  const say = (list) => runChecks({ ...e, tooling: { ...e.tooling, regHoles: list } }, g).filter((r) => /Dowel/.test(r.title)).map((r) => r.title).join();
  assert.match(say([{ x: 0, y: 0 }, { x: 0, y: g.mouthY + 15 }]), /1 is too close to the body.*2 is in the way of the neck pocket/); assert.match(say([{ x: 400, y: 0 }]), /stands .* off the body/);
  assert.equal(normalizeDesign(JSON.parse(JSON.stringify(e))).tooling.dowelPlace, 'tabs'); const old = JSON.parse(JSON.stringify(e)); delete old.tooling.dowelPlace; assert.equal(normalizeDesign(old).tooling.dowelPlace, 'body');
});

test('the logo keeps its proportions in all three layouts, and small ones leave off the lines too fine to engrave', () => {
  for (const [kind, ratio] of [['wide', 698.57 / 259.46], ['compact', 500 / 382.93], ['tall', 500 / 708.79]]) {
    const big = brandMark(kind, 120), b = bbox(big.strokes(10, 20).flat()); near(b.x0, 10, 0.01); near(b.y0, 20, 0.01); near(b.w, 120, 0.01); near(b.h, big.h, 0.01); near(big.w / big.h, ratio, 0.02, kind);
    const small = brandMark(kind, 20); assert.ok(small.strokes(0, 0).length < big.strokes(0, 0).length / 2); near(bbox(small.strokes(0, 0).flat()).w, 20, 0.01);
  }
});

// "The templates can combine the 2nd and third ..., just allowing the cutouts for the front and back relief cuts to overlap,
// noting which side they would be on (mainly for the tick marks)."
test('one outline template carries the lines for both faces, each label naming its side, and crossing slots run together', () => {
  for (const key of Object.keys(STARTERS)) {
    const d = everything(from(key)); d.cavities = []; const { g, t } = make(d), s = sheet(t, 'outline'); assert.deepEqual(t.sheets.map((q) => q.id), ['top', 'outline'], key); assert.deepEqual(t.problems, [], key); assert.deepEqual(s.missed, [], key);
    const said = s.labels.map((l) => l.text.join(' ')); for (const w of ['FRONT: ARM CUT DEEPEST', 'BACK: BELLY CUT DEEPEST', 'FRONT: ARM CUT STARTS', 'BACK: BELLY CUT STARTS', 'BACK: NECK SCREW']) assert.ok(said.some((q) => q.startsWith(w)), `${key}: ${w}`);
    // the belly cut is where it is seen from the front, so it lands on the right side once the template is turned over
    const T = d.body.thickness - 3, dish = bellyDish(d.contours.belly, T), i = said.findIndex((q) => q.startsWith('BACK: BELLY CUT DEEPEST')), most = Math.max(...g.outline.map((p) => dish.depth(p.x, p.y)));
    const hit = distToPoly(s.arrows[i].to, g.outline, true); near(dish.depth(hit.x, hit.y), most, 1, `${key}: the back's mark`);
    // nothing thin is left between two slots, and no piece of the template can fall out of one
    for (const [a, q] of s.slots.entries()) for (const p of s.slots.slice(a + 1)) assert.ok(minDistPolys(q, p).d >= SCRIBE.join - 0.15, `${key}: ${minDistPolys(q, p).d}`);
  }
  // a slot for the front that crosses one for the back: one opening, larger than either
  const d = from('doublecut'); d.cavities = []; d.contours.arm.on = true; d.contours.belly = { ...d.contours.belly, on: true, x: -120, y: 30 };
  const s = sheet(make(d).t, 'outline'), size = (q) => Math.abs(signedArea(q)); assert.ok(s.slots.some((q) => size(q) > SCRIBE.dash * SCRIBE.width * 1.25), 'slots that cross are one opening');
  // anything routed in the back keeps a template of its own, without the lines
  const both = make(everything(from('doublecut'))).t; assert.deepEqual(both.sheets.map((q) => q.id), ['top', 'outline', 'back']); assert.equal(sheet(both, 'back').slots.length, 0); assert.ok(sheet(both, 'back').labels.some((l) => /NECK SCREW/.test(l.text.join(' '))));
  const one = everything(from('jstyle')); one.tooling.layout = 'one'; assert.ok(sheet(make(one).t, 'top').labels.some((l) => /^BACK: BELLY/.test(l.text.join(' '))));
});

test('any words can be changed, taken off or added, a changed depth is never left wrong, and the logo cannot be removed', () => {
  const d = from('doublecut'), was = make(d).t, w = sheet(was, 'top').words, neck = w.find((q) => q.id === 'NECK POCKET'), title = w.find((q) => q.id === 'Title block'); assert.ok(neck.box && title.box);
  assert.deepEqual(neck.lines.map((l) => l.was), ['NECK POCKET', '5/8 IN DEEP']);
  d.tooling = setWords(setWords(setWords(d.tooling, 'top', neck.lines[0].key, 'Heel goes here'), 'top', neck.lines[1].key, 'to 0.62'), 'top', title.lines[0].key, 'CLASS SET');
  let s = sheet(make(d).t, 'top'); assert.ok(s.labels.some((l) => l.text.join('|') === 'Heel goes here|to 0.62')); assert.equal(s.legend[0], 'CLASS SET');
  const deeper = { ...d, neck: { ...d.neck, pocketDepth: 17.5 } }; assert.ok(sheet(make(deeper).t, 'top').labels.some((l) => l.text[0] === 'Heel goes here' && /0\.689 IN DEEP/.test(l.text[1])), 'the new depth shows again');
  d.tooling = setWords(setWords(d.tooling, 'top', neck.lines[0].key, ''), 'top', neck.lines[1].key, ''); s = sheet(make(d).t, 'top'); assert.ok(!s.labels.some((l) => /Heel|NECK POCKET/.test(l.text.join()))); assert.deepEqual(s.missed, []);
  d.tooling = setWords(d.tooling, 'top', neck.lines[0].key, null); assert.ok(sheet(make(d).t, 'top').labels.some((l) => l.text.join() === 'NECK POCKET'));
  // a line of one's own, where it was put, with the rest keeping off it
  d.tooling.text.added = [{ id: 'a', sheet: 'top', text: 'For Sam\nNo. 12', x: -70, y: 40, size: 6, angle: 0 }]; let made = make(d); s = sheet(made.t, 'top'); assert.deepEqual(made.t.problems, []);
  const b = s.added[0].box; near((b.x0 + b.x1) / 2, -70, 1e-6); near((b.y0 + b.y1) / 2, 40, 1e-6);
  for (const q of [...s.labels.map((l) => l.box), s.legendBox, s.brandBox]) assert.ok(q.x1 < b.x0 || q.x0 > b.x1 || q.y1 < b.y0 || q.y0 > b.y1);
  d.tooling.text.added[0].x = -400; assert.match(make(d).t.problems.join(), /runs over an opening or off the template/);
  // however much is written, every template keeps the logo
  d.tooling.text.added = Array.from({ length: 5 }, (_, i) => ({ id: `t${i}`, sheet: 'outline', text: Array(9).fill('W'.repeat(40)).join('\n'), x: 0, y: -110 + i * 95, size: 7.3, angle: 0 }));
  made = make(d); for (const q of made.t.sheets) assert.ok(q.brandBox, q.id); assert.match(made.t.problems.join(), /no room for the logo/);
  assert.ok(!made.t.sheets.some((q) => q.words.some((x) => /BLACK CHAPEL/i.test(x.lines.map((l) => l.was).join()))), 'the logo is not among the words');
  // what a file holds is made safe
  const t = normalizeDesign({ ...JSON.parse(JSON.stringify(d)), tooling: { ...d.tooling, text: { edits: { top: { k: 5, m: 'ok \u2019' }, bad: null }, added: [{ id: 'q', sheet: 'top', text: 'x', x: 'no', y: 1 }, { id: 'r', sheet: 'top', text: 'Caf\u00e9', x: 1, y: 1, size: 900 }] } } }).tooling.text;
  assert.deepEqual(t.edits, { top: { m: "ok '" } }); assert.deepEqual(t.added, [{ id: 'r', sheet: 'top', text: 'Caf', x: 1, y: 1, size: 40, angle: 0 }]); assert.deepEqual(normalizeDesign({}).tooling.text, { edits: {}, added: [] });
});
