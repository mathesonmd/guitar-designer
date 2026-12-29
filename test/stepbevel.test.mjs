// The bevel around the top edge in the true CAD solid and in the sliced one. (In a file of its own because the CAD engine
// runs out of memory after dozens of builds in one process.) Run with: node --test test/stepbevel.test.mjs
import { test, before } from 'node:test';
import assert from 'node:assert/strict';
import * as rc from 'replicad';
import start from 'replicad-opencascadejs';
import { defaultDesign, normalizeDesign, edgeRounds, bindingChannel, STARTERS, makeBridge } from '../src/model/design.js';
import { segmentsOf } from '../src/core/path.js';
import { cubicDeriv } from '../src/core/bezier.js';
import { EdgeIndex } from '../src/core/edgeindex.js';
import { bevelShape } from '../src/model/edgebevel.js';
import { derive } from '../src/model/derive.js';
import { buildLayers } from '../src/model/solid.js';
import { buildBodySolid } from '../src/export/step.js';

let oc;
before(async () => { oc = await start(); rc.setOC(oc); });
const build = (d, opts) => { const g = derive(d, { tol: 0.005 }); return { g, cad: buildBodySolid(rc, oc, d, g, opts), slices: buildLayers(d, g) }; };
const pct = (a, b) => Math.abs(a / b - 1) * 100;
const bare = () => { const d = defaultDesign(); d.pickups = []; d.cavities = []; d.controls = []; d.bridge = makeBridge('none'); return d; };

// ---- the bevel around the top edge, shaped from an inner line ----
test('edge bevel: on every starting shape the inner line is clean and the CAD solid matches the sliced solid', () => {
  for (const key of Object.keys(STARTERS)) for (const width of [15, 30]) {
    const d = bare(); d.outline = JSON.parse(JSON.stringify(STARTERS[key].outline));
    const before = build(d);
    d.body.edgeBevel = { ...d.body.edgeBevel, on: true, width, drop: 6 };
    const r = build(d), e = r.g.bevelEdge, name = `${key} at ${width} mm`;
    assert.equal(e.crosses, false, `${name}: the inner line does not cross itself`);
    const so = segmentsOf(e.outer, true), si = segmentsOf(e.inner, true);
    so.forEach((a, i) => assert.ok((a.p3.x - a.p0.x) * (si[i].p3.x - si[i].p0.x) + (a.p3.y - a.p0.y) * (si[i].p3.y - si[i].p0.y) > 0, `${name}: the inner line runs the same way as the outline at segment ${i}`));
    assert.equal(r.cad.valid, true, name);
    assert.ok(pct(r.cad.volume, r.slices.volume) < 0.01, `${name}: volume differs by ${pct(r.cad.volume, r.slices.volume).toFixed(4)}%`);
    assert.ok(before.cad.volume - r.cad.volume > 30000, `${name}: the bevel takes a real amount of wood`);
  }
});

test('edge bevel: flat from the inner line down to its depth at the body edge', () => {
  const d = bare(); d.outline = JSON.parse(JSON.stringify(STARTERS.blank.outline)); d.body.edgeBevel = { ...d.body.edgeBevel, on: true, width: 20, drop: 8 };
  const g = derive(d, { tol: 0.005 }), e = g.bevelEdge, T = d.body.thickness;
  // bottom of the body (the outline's lowest point, on the centerline): the inner line sits 20 mm in
  const low = e.handles.find((h) => Math.abs(h.outer.x) < 1e-6 && h.outer.y < 0);
  assert.ok(Math.abs(low.width - 20) < 1e-9 && Math.abs(low.inner.y - (low.outer.y + 20)) < 1e-6 && Math.abs(low.inner.x) < 1e-6);
  // halfway down the bevel the body's edge is halfway between the inner line and the outline: a straight slope
  const lowest = (z) => Math.min(...e.shapeAt(z).map((p) => p.y));
  assert.ok(Math.abs(lowest(T - 4) - (low.outer.y + 10)) < 0.05);
  assert.ok(Math.abs(lowest(T - 8) - low.outer.y) < 0.05 && Math.abs(lowest(T) - low.inner.y) < 0.05);
  // the slices carry it between T - drop and T
  const s = buildLayers(d, g), band = s.layers.filter((L) => L.tag.edges);
  assert.ok(band.length >= 12 && Math.abs(band[0].z0 - (T - 8)) < 1e-6 && Math.abs(band[band.length - 1].z1 - T) < 1e-6);
  assert.ok(band.every((L, i) => i === 0 || L.area < band[i - 1].area), 'the body narrows steadily toward the top');
});

test('edge bevel: each outline point has its own width, mirrored outlines mirror it, and tight places are held narrower', () => {
  const d = bare(); d.outline = JSON.parse(JSON.stringify(STARTERS.blank.outline)); d.body.edgeBevel = { ...d.body.edgeBevel, on: true, width: 12, drop: 6 };
  d.outline.nodes[1].bw = 40; // the upper bout point on the bass side (stored half)
  const e = derive(d, { tol: 0.005 }).bevelEdge;
  const wide = e.handles.filter((h) => Math.abs(h.asked - 40) < 1e-9);
  assert.equal(wide.length, 2, 'the mirrored half gets the same width');
  assert.ok(Math.abs(wide[0].outer.x + wide[1].outer.x) < 1e-6 && Math.abs(wide[0].inner.x + wide[1].inner.x) < 1e-6);
  assert.ok(e.handles.filter((h) => Math.abs(h.asked - 12) < 1e-9).length === e.handles.length - 2);
  // a horn tip cannot take a wide bevel: the width there is held to the room the horn has
  const h = bare(); h.body.edgeBevel = { ...h.body.edgeBevel, on: true, width: 30, drop: 6 };
  const eh = derive(h, { tol: 0.005 }).bevelEdge;
  assert.ok(eh.widths.some((w, i) => w < eh.asked[i] - 5), 'held narrower somewhere');
  assert.ok(Math.max(...eh.widths) > 29, 'and full width where there is room');
});

test('edge bevel and the other edge treatments: the binding channel gives way, the top roundover stays where there is no bevel', () => {
  const d = defaultDesign(); d.body.binding.on = true;
  assert.ok(bindingChannel(d));
  d.body.edgeBevel.on = true;
  assert.equal(bindingChannel(d), null);
  assert.deepEqual(edgeRounds(d), { top: 3.175, back: 3.175 });
  assert.equal(derive(d).binding, null);
  assert.equal(normalizeDesign({ schema: 'blackchapel.guitar/v1', outline: d.outline }).body.edgeBevel.on, false, 'older files open with the bevel off');
  // a bevel of no width anywhere leaves the body exactly as it was, roundover and all
  const plain = build(bare());
  const none = bare(); none.body.edgeBevel = { ...none.body.edgeBevel, on: true, width: 0 };
  const r = build(none);
  assert.ok(Math.abs(r.cad.volume - plain.cad.volume) < 1 && Math.abs(r.slices.volume - plain.slices.volume) < 1);
});

test('edge bevel: the inner line is the same whether the outline is worked out finely or coarsely', () => {
  // the 3D view derives the body with a coarser outline than the saved files do
  for (const key of Object.keys(STARTERS)) {
    const d = bare(); d.outline = JSON.parse(JSON.stringify(STARTERS[key].outline)); d.body.edgeBevel = { ...d.body.edgeBevel, on: true, width: 15, drop: 6 };
    const fine = derive(d, { tol: 0.005 }).bevelEdge;
    for (const tol of [0.02, 0.03, 0.1]) { // the tolerances the page uses for the drawing, the checks and the 3D view
      const coarse = derive(d, { tol }).bevelEdge;
      assert.equal(coarse.widths.length, fine.widths.length);
      const worst = Math.max(...coarse.widths.map((w, i) => Math.abs(w - fine.widths[i])));
      assert.ok(worst < 1.5, `${key} at outline tolerance ${tol}: widths differ by up to ${worst.toFixed(2)} mm`);
      assert.ok(Math.min(...coarse.widths) > 1 || Math.min(...fine.widths) <= 1, `${key}: no point pinched to nothing by a coarse outline`);
    }
  }
});

const shaped = (fn, eb = {}) => { const d = bare(); d.body.edgeBevel = { ...d.body.edgeBevel, on: true, width: 15, drop: 6, ...eb }; if (fn) fn(d); return d; };
const taperOff = (d) => { [0, 1, 2, 3, 4, 9, 10, 11, 12, 13, 14, 15].forEach((i) => { d.outline.nodes[i].bw = 0; }); d.outline.nodes[7].bw = 50; d.outline.nodes[7].bd = 10; };

test('edge bevel: the inner line is smooth, with no kink where the width changes', () => {
  const d = shaped((q) => { q.outline.nodes[6].bw = 38; q.outline.nodes[7].bw = 55; q.outline.nodes[8].bw = 38; q.outline.nodes[5].bw = 14; q.outline.nodes[9].bw = 14; }, { width: 10 });
  const e = derive(d, { tol: 0.005 }).bevelEdge, segs = segmentsOf(e.inner, true);
  let smooth = 0;
  segs.forEach((s, i) => {
    const nx = segs[(i + 1) % segs.length], a = cubicDeriv(s.p0, s.p1, s.p2, s.p3, 1), b = cubicDeriv(nx.p0, nx.p1, nx.p2, nx.p3, 0);
    const turn = (Math.acos(Math.max(-1, Math.min(1, (a.x * b.x + a.y * b.y) / (Math.hypot(a.x, a.y) * Math.hypot(b.x, b.y))))) * 180) / Math.PI;
    if (turn < 20) { smooth++; assert.ok(turn < 0.01, `the inner line turns ${turn.toFixed(3)} degrees at point ${i + 1}`); } // anything sharper is one of the outline's own corners
  });
  assert.ok(smooth > segs.length - 8, 'nearly every point is a smooth one');
  // and no stretch of it wobbles: its direction never swings back and forth from one sample to the next
  const pts = e.innerPoly, turnAt = (i) => { const a = pts[(i - 1 + pts.length) % pts.length], b = pts[i], c = pts[(i + 1) % pts.length]; return Math.atan2((b.x - a.x) * (c.y - b.y) - (b.y - a.y) * (c.x - b.x), (b.x - a.x) * (c.x - b.x) + (b.y - a.y) * (c.y - b.y)); };
  let flips = 0; for (let i = 0; i < pts.length; i++) { const t0 = turnAt(i), t1 = turnAt((i + 1) % pts.length); if (Math.abs(t0) > 0.004 && Math.abs(t1) > 0.004 && t0 * t1 < 0) flips++; }
  assert.ok(flips < 16, `the inner line changes the way it bends ${flips} times; a wavy line would do so far more`);
});

test('edge bevel at one width all round: the inner line stays that far from the body edge', () => {
  const d = shaped(null, { width: 12 }); d.outline = JSON.parse(JSON.stringify(STARTERS.blank.outline));
  const g = derive(d, { tol: 0.005 }), idx = new EdgeIndex(g.outline, 12);
  const off = g.bevelEdge.innerPoly.map((p) => idx.nearest(p.x, p.y).d);
  assert.ok(Math.min(...off) > 11.3 && Math.max(...off) < 12.3, `inner line is ${Math.min(...off).toFixed(2)} to ${Math.max(...off).toFixed(2)} mm from the outline`);
});

test('edge bevel: width and depth run smoothly between points and a width of 0 tapers the bevel to nothing', () => {
  const d = shaped(taperOff), g = derive(d, { tol: 0.005 }), e = g.bevelEdge, T = d.body.thickness;
  assert.ok(e.widths.every((w) => w >= 0) && e.depths.every((v) => v >= 0), 'nothing overshoots below zero');
  assert.ok(e.widths.filter((w) => w < 1e-6).length > 30, 'no bevel along the stretch set to 0');
  assert.ok(Math.abs(Math.max(...e.widths) - 50) < 1e-6 && Math.abs(e.deepest - 10) < 1e-6, 'full size at the point given its own width and depth');
  // widths rise steadily from nothing to full and fall again: one hump, no ripples
  let rises = 0; for (let i = 0; i < e.widths.length; i++) { const a = e.widths[i], b = e.widths[(i + 1) % e.widths.length], c = e.widths[(i + 2) % e.widths.length]; if (b > a + 1e-9 && b > c + 1e-9) rises++; }
  assert.equal(rises, 1);
  // the depth is never more than three times the width, so the bevel fades out as it narrows
  assert.ok(e.depths.every((v, i) => v <= 3 * e.widths[i] + 1e-9));
  // at a point with no bevel the body is whole right up to the top
  const top = e.shapeAt(T - 0.01), idx = new EdgeIndex(g.outline, 12);
  const upperHorn = top.filter((p) => p.y > 250);
  assert.ok(upperHorn.length > 20 && upperHorn.every((p) => !(idx.nearest(p.x, p.y).d > 0.05 && pointInOutline(p, g.outline))), 'no wood is taken near the horns');
});
const pointInOutline = (p, poly) => { let c = false; for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) { const a = poly[i], b = poly[j]; if ((a.y > p.y) !== (b.y > p.y) && p.x < ((b.x - a.x) * (p.y - a.y)) / (b.y - a.y) + a.x) c = !c; } return c; };

test('edge bevel: a rolled profile leaves the top level and takes less wood; every shaping matches in both solids', () => {
  assert.ok(bevelShape(0.5, 0) === 0.5 && Math.abs(bevelShape(0.5, 1) - 0.25) < 1e-12 && bevelShape(1, 1) === 1 && bevelShape(0, 1) === 0);
  assert.ok(bevelShape(0.01, 1) < 0.001, 'fully rolled, it leaves the top almost level');
  const plain = build(bare());
  const cases = { flat: shaped(), 'rolled 100%': shaped(null, { roll: 1 }), 'rolled 50%': shaped(null, { roll: 0.5 }), tapered: shaped(taperOff), 'tapered and rolled': shaped(taperOff, { roll: 1 }), 'deeper on one side': shaped((q) => { q.outline.nodes[6].bd = 14; q.outline.nodes[8].bd = 2; }) };
  const removed = {};
  for (const [name, d] of Object.entries(cases)) {
    const r = build(d);
    assert.equal(r.cad.valid, true, name);
    assert.ok(pct(r.cad.volume, r.slices.volume) < 0.01, `${name}: volume differs by ${pct(r.cad.volume, r.slices.volume).toFixed(4)}%`);
    removed[name] = plain.cad.volume - r.cad.volume;
    assert.ok(removed[name] > 5000, `${name}: takes a real amount of wood`);
  }
  assert.ok(removed['rolled 100%'] < removed['rolled 50%'] && removed['rolled 50%'] < removed.flat, 'the more it is rolled, the more wood it leaves');
  // a full roll uses nine tenths of the curve (it leaves the top at a tenth of the flat slope), which takes 0.7 of the flat bevel's wood
  assert.ok(Math.abs(removed['rolled 100%'] / removed.flat - 0.7) < 0.02, `a full roll takes ${(removed['rolled 100%'] / removed.flat).toFixed(3)} of what the flat bevel takes`);
});

test('purfling channel: a groove of its width and depth along the inner line, in the 3D picture but not in the CAD solid', () => {
  const d = shaped(null, { purfling: true, purflingWidth: 2, purflingDepth: 3 });
  const without = build(shaped()), r = build(d), p = r.g.purfling;
  const idx = new EdgeIndex(p.outer[0], 12), gaps = p.inner[0].map((q) => idx.nearest(q.x, q.y).d);
  assert.ok(Math.min(...gaps) > 1.9 && Math.max(...gaps) < 2.1, `the channel is ${Math.min(...gaps).toFixed(2)} to ${Math.max(...gaps).toFixed(2)} mm wide`);
  const groove = without.slices.volume - r.slices.volume, length = r.g.bevelEdge.innerPoly.reduce((s, q, i, a) => s + Math.hypot(a[(i + 1) % a.length].x - q.x, a[(i + 1) % a.length].y - q.y), 0);
  // (a little under length x width x depth: the groove's inner side is shorter, and it closes up inside the horns)
  assert.ok(groove / (length * 2 * 3) > 0.88 && groove / (length * 2 * 3) < 1.01, `groove volume ${groove.toFixed(0)} against about ${(length * 6).toFixed(0)}`);
  assert.ok(Math.abs(r.cad.volume - without.cad.volume) < 1, 'the CAD solid leaves the channel out (the save dialog says so)');
  assert.equal(derive(bare()).purfling, null, 'no purfling without the bevel');
});

test('the saved model is checked against the sliced solid: a wrong solid is never returned', () => {
  // the J-style outline with a wide, fully rolled bevel: the engine cut this one wrongly, with no error, when the whole bevel
  // went in with the other cuts. Each bevel is now cut by itself and measured, so the smooth surface comes out right.
  const d = bare(); d.outline = JSON.parse(JSON.stringify(STARTERS.jstyle.outline)); d.body.edgeBevel = { ...d.body.edgeBevel, on: true, roll: 1, width: 30 };
  const g = derive(d, { tol: 0.005 }), expectVolume = buildLayers(d, g).volume;
  const checked = buildBodySolid(rc, oc, d, g, { expectVolume });
  assert.ok(pct(checked.volume, expectVolume) < 0.05, `matches within ${pct(checked.volume, expectVolume).toFixed(4)}%`);
  assert.equal(checked.bevelStrips, undefined, 'with the smooth surface, not flat strips');
  // a body the engine handles is returned as it is, with a smooth bevel
  const easy = bare(); easy.body.edgeBevel = { ...easy.body.edgeBevel, on: true, roll: 1 };
  const ge = derive(easy, { tol: 0.005 });
  assert.equal(buildBodySolid(rc, oc, easy, ge, { expectVolume: buildLayers(easy, ge).volume }).bevelStrips, undefined);
  // and when nothing makes the volumes agree, the save is refused in plain words
  assert.throws(() => buildBodySolid(rc, oc, easy, ge, { expectVolume: buildLayers(easy, ge).volume * 1.05 }), /did not come out the same size as the body in the 3D view, so it was not saved/);
});
