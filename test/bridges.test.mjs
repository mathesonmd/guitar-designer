// Every bridge: its holes, its routs, its checks, its files, and the CAD solid with its routs cut.
import { test, before } from 'node:test';
import assert from 'node:assert/strict';
import { BRIDGES, BRIDGE_FAMILIES } from '../src/data/bridges.js';
import { SOURCES } from '../src/data/sources.js';
import { SADDLE_HEIGHTS } from '../src/data/setup.js';
import { defaultDesign, STARTERS, makeBridge, normalizeDesign } from '../src/model/design.js';
import { derive } from '../src/model/derive.js';
import { runChecks } from '../src/model/checks.js';
import { buildTemplates } from '../src/model/templates.js';
import { buildLayers } from '../src/model/solid.js';
import { buildCncVectors } from '../src/export/cnc.js';
import { buildBodySolid } from '../src/export/step.js';
import { bbox, pointInPoly } from '../src/core/poly.js';
import * as rc from 'replicad';
import start from 'replicad-opencascadejs';

let oc;
before(async () => { oc = await start(); rc.setOC(oc); });
const IN = 25.4, near = (a, b, tol, m) => assert.ok(Math.abs(a - b) <= tol, `${m}: ${a}, expected ${b}`);
const withBridge = (type, more = {}) => { const d = defaultDesign(); if (type === 'jazzmaster') d.outline = STARTERS.jstyle.outline; return { ...d, bridge: { ...makeBridge(type), ...more } }; };
const cut = (g, id) => g.cuts.find((c) => c.id === `bridge:${id}`);

test('every bridge is in one group of the menu, names its sources, and says how its places were found', () => {
  const listed = BRIDGE_FAMILIES.flatMap(([, k]) => k);
  assert.deepEqual([...listed, 'none'].sort(), Object.keys(BRIDGES).sort()); assert.equal(new Set(listed).size, listed.length);
  for (const k of listed) {
    const b = BRIDGES[k];
    assert.ok((b.src.length || k === 'bassOwn') && b.src.every((s) => SOURCES[s]), `${k}: ${b.src}`); assert.ok(b.note && b.placementNote && b.stringSpacing > (b.bass ? 15 : 9) && b.stringSpacing < (b.bass ? 21 : 12), `${k}: ${b.stringSpacing}`);
    for (const p of Object.keys(b.params)) assert.ok(b.paramLabels[p] && ['published', 'assumed', 'scaled', 'shop'].includes(b.paramBasis[p]), `${k}.${p}`);
  }
  for (const k of Object.keys(SADDLE_HEIGHTS)) assert.ok(BRIDGES[k], k);
});

test('every bridge draws, stays on the starting body, raises no error, and is in the templates and vectors', () => {
  for (const k of Object.keys(BRIDGES)) {
    const d = normalizeDesign(JSON.parse(JSON.stringify(withBridge(k)))), g = derive(d), T = d.body.thickness;
    assert.equal(d.bridge.type, k);
    // (a Bigsby screwed to the top is longer than this body has room for behind the bridge: there the checks must say so)
    if (k === 'bigsbyB5' || k === 'bigsbyB50') assert.ok(runChecks(d, g).some((f) => f.level === 'warn' && /Part of the bridge lands off the body/.test(f.title)), k);
    else for (const h of g.bridge.holes) assert.ok(pointInPoly(h, g.outline), `${k}: a hole is off the body`);
    for (const c of g.cuts.filter((q) => q.ref === 'bridge')) { assert.ok(c.poly.every((q) => pointInPoly(q, g.outline)), `${k}: ${c.label} is off the body`); assert.ok(c.depth > 0 && c.depth <= T, `${k}: ${c.label}`); }
    assert.ok(!runChecks(d, g).some((f) => f.level === 'error'), k);
    const names = buildCncVectors(d, g).files.flatMap((f) => f.layers.map((l) => l.name));
    for (const c of g.cuts.filter((q) => q.ref === 'bridge')) assert.ok(names.some((n) => n.startsWith(`${c.side === 'back' ? 'BACK' : 'TOP'}_${c.label.toUpperCase().replace(/[^A-Z0-9]+/g, '_')}`)), `${k}: ${c.label} has no layer`);
    const t = buildTemplates(d, g); assert.equal(t.sheets.filter((s) => s.id.startsWith('bridge-')).length, g.cuts.filter((c) => c.kind === 'bridgePart').length, k);
  }
});

test('the published numbers come out where the makers put them', () => {
  const at = (type) => derive(withBridge(type)), studs = (g) => g.bridge.holes.filter((h) => h.kind === 'stud');
  let g = at('floyd'), s = studs(g); near(s[1].x - s[0].x, 2.913 * IN, 1e-9, 'Floyd studs'); near(s[0].y, 12.7, 1e-9, '25 in from the nut on a 25-1/2 in scale'); near(g.saddleSpread, 2.1 * IN, 1e-9, 'strings');
  g = at('trem2'); s = studs(g); near(s[1].x - s[0].x, 2.2 * IN, 1e-9, 'studs'); const b = bbox(cut(g, 'slot').poly); near(b.w, 3.11 * IN, 1e-3, 'opening'); near(b.h, 0.69 * IN, 1e-3, 'opening');
  near(cut(g, 'slot').depth, 1.125 * IN, 1e-9, 'opening depth'); near(cut(g, 'spring').depth, 0.625 * IN, 1e-9, 'spring cavity'); near(44.45 - cut(g, 'block').depth, IN * 3 / 16, 1e-9, 'wood left over the block');
  g = at('evertune'); const p = bbox(cut(g, 'pocket').poly); near(p.w, 2.625 * IN, 1e-3, 'pocket, with the relief at one side'); near(p.x1, 1.3 * IN, 1e-3, 'and the relief is on the bass side'); near(p.y1, 0.25 * IN, 1e-3, 'ahead'); near(p.y0, -2.15 * IN, 1e-3, 'behind');
  near(44.45 - cut(g, 'back').depth, 0.85 * IN, 1e-9, 'wood over the back cavity'); near(44.45 - cut(g, 'step').depth, 0.25 * IN, 1e-9, 'and over its deeper step'); near(bbox(cut(g, 'back').poly).y1, 4 * IN, 1e-3, 'its front');
  g = at('jazzmaster'); s = studs(g); near(s[1].x - s[0].x, 2.875 * IN, 1e-9, 'posts'); const t = bbox(cut(g, 'trem').poly); near(t.w, 2.75 * IN, 1e-3, 'cavity'); near(t.h, 3.05 * IN, 0.01, 'cavity with its tongue');
});

for (const k of Object.keys(BRIDGES).filter((q) => derive(withBridge(q)).cuts.some((c) => c.ref === 'bridge'))) {
  test(`both solids agree with its routs cut: ${k}`, () => {
    const d = withBridge(k), g = derive(d, { tol: 0.005 }), slices = buildLayers(d, g).volume, cad = buildBodySolid(rc, oc, d, g, { expectVolume: slices });
    assert.equal(cad.valid, true); near(cad.volume / slices, 1, 0.001, 'volume');
    const none = { ...d, bridge: makeBridge('none') }, whole = buildLayers(none, derive(none, { tol: 0.005 })).volume;
    assert.ok(whole - slices > 30000, `the routs take ${(whole - slices).toFixed(0)} cubic mm`);
  });
}
