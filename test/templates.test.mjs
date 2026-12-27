// The routing templates as a set: the enclosed neck pocket, the outline on its own, dowels every sheet shares, add-ons,
// labels with arrows, the logo, and slots to scribe through. Run with: node --test test/templates.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { defaultDesign, normalizeDesign, makeBridge, seatOnPocket, STARTERS } from '../src/model/design.js';
import { derive } from '../src/model/derive.js';
import { buildTemplates, toolOffset } from '../src/model/templates.js';
import { dowelsOf, withAddOn, clearanceAt, isHidden } from '../src/model/dowels.js';
import { addOnName } from '../src/model/addons.js';
import { startingGuard, withGuard } from '../src/model/controls.js';
import { newHeel } from '../src/model/heel.js';
import { runChecks } from '../src/model/checks.js';
import { POCKET_SHEET, SCRIBE, ADDON_SHEET } from '../src/data/templates.js';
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
const guarded = () => { const d = from('doublecut'); d.cavities = []; d.bridge = makeBridge('trem2'); return withGuard(d, startingGuard(d, 's', id('pl')), id); };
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
  const list = [...Object.keys(PICKUPS).filter((k) => k !== 'custom').map((type) => ({ id: `p${type}`, kind: 'pickup', at: neck, type })), ...Object.keys(BRIDGES).filter((k) => k !== 'none').map((type) => ({ id: `b${type}`, kind: 'bridge', type }))];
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
    assert.ok(sheet(t, 'top').labels.find((l) => /POCKET/.test(l.text.join(' '))).size >= 6, 'large lettering');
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
    const { t } = make(d);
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
