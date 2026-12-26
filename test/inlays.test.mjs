// Inlays of this app's own (src/fretboard/inlays.js): trapezoids wide toward the nut, and shapes from a drawing.
import test from 'node:test';
import assert from 'node:assert/strict';
import { parseDXF } from '../src/ui/ghostImport.js';
import { DEFAULTS, computeDesign, toDXF, toSVG, toBuildFile, inlayGeom } from '../src/fretboard/engine.js';
import { artAt, artFrom, boardDXF, boardSVG, boardBuildFile, cleanArt, inlaysOf, inlayTrouble, shapesFrom } from '../src/fretboard/inlays.js';
import { cleanBoard, toUnits, applyBoard } from '../src/fretboard/board.js';
import { fretboardFromFile } from '../src/model/fretboard.js';
import { defaultDesign } from '../src/model/design.js';

const wide = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
const ring = (x, y, r, n = 24) => ({ closed: true, pts: Array.from({ length: n }, (_, i) => ({ x: x + r * Math.cos((2 * Math.PI * i) / n), y: y + r * Math.sin((2 * Math.PI * i) / n) })) });
const tri = (x, y, s) => ({ closed: true, pts: [{ x: x - s, y }, { x: x + s, y }, { x, y: y + 2 * s }] });
const p0 = { ...DEFAULTS, inlayStyle: 'trapezoids' }, flip = { ...p0, inlayTrapFlip: true };
// INLAY lines in a DXF, as lists of points
const inlayLines = (dxf) => dxf.slice(dxf.indexOf('ENTITIES')).split('\r\n0\r\nPOLYLINE\r\n').slice(1).filter((q) => q.startsWith('8\r\nINLAY')).map((q) => [...q.split('\r\n0\r\nSEQEND')[0].matchAll(/VERTEX\r\n8\r\nINLAY\r\n10\r\n(\S+)\r\n20\r\n(\S+)/g)].map((m) => ({ x: +m[1], y: +m[2] })));

test('a fretboard that uses none of these gets the engine\u2019s own files', () => {
  for (const p of [DEFAULTS, p0, { ...DEFAULTS, inlayStyle: 'blocks', cadAlign: 'legacy' }]) { const d = computeDesign(p); assert.equal(boardDXF(d, p), toDXF(d, p)); assert.equal(boardSVG(d, p), toSVG(d, p)); assert.equal(boardBuildFile(p), toBuildFile(p, d)); }
});

test('a trapezoid turned around is wide toward the nut, and as wide there as the ordinary one is at its wide end', () => {
  const d = computeDesign(flip), a = inlaysOf(d, flip), b = inlayGeom(d, p0);
  assert.equal(a.face.length, b.face.length); assert.deepEqual(a.side, b.side);
  a.face.forEach((s, i) => {
    const [n1, n2, s1, s2] = s.pts, nut = wide(n1, n2), sad = wide(s1, s2), q = b.face[i].pts;
    assert.ok(Math.abs(sad / nut - p0.inlayTrapTaper) < 1e-9, 'narrow end'); assert.ok(n1.y < s2.y, 'the first edge is the one by the nut');
    assert.ok(Math.abs(wide(n1, s2) / wide(q[0], q[3]) - 1) < 0.02, 'the same length'); assert.ok(nut <= wide(q[2], q[3]) && nut > 0.95 * wide(q[2], q[3]));
  });
});

for (const [name, extra] of [['set out like the 3D model', {}], ['from the corner', { exportOrigin: 'corner' }], ['the older layout', { cadAlign: 'legacy' }], ['with the bridge', { exportScope: 'full' }], ['fanned', { scaleMode: 'multi', scaleBass: 27, perpDistance: 0.5 }]]) {
  test(`added lines sit in the DXF where the engine would have put them: ${name}`, () => {
    // the engine's own trapezoids, written by us, against the engine's file
    const p = { ...p0, ...extra }, d = computeDesign(p), theirs = inlayLines(toDXF(d, p)), f = { ...p, inlayTrapFlip: true }, ours = inlayLines(boardDXF(d, f));
    assert.equal(ours.length, theirs.length); assert.ok(ours.length >= 9);
    ours.forEach((s, i) => { const mid = (r) => ({ x: r.reduce((t, q) => t + q.x, 0) / 4, y: r.reduce((t, q) => t + q.y, 0) / 4 }); assert.ok(wide(mid(s), mid(theirs[i])) < (p.cadAlign === 'legacy' ? 0.02 : 0.4), `inlay ${i} is ${wide(mid(s), mid(theirs[i]))} off`); });
    assert.ok(boardDXF(d, f).endsWith('0\r\nENDSEC\r\n0\r\nEOF'));
  });
}

test('a drawing is sorted into inlays: holes with their shape, a frame left out, in reading order', () => {
  const frame = { closed: true, pts: [{ x: 0, y: 0 }, { x: 100, y: 0 }, { x: 100, y: 60 }, { x: 0, y: 60 }] };
  const list = shapesFrom([frame, ring(70, 15, 5), ring(20, 45, 8), ring(20, 45, 3), tri(70, 40, 6), ring(20, 15, 4), { closed: false, pts: [{ x: 1, y: 1 }, { x: 9, y: 9 }] }], 'birds');
  assert.equal(list.length, 4); assert.deepEqual(list.map((s) => s.polys.length), [2, 1, 1, 1]); assert.equal(list[1].polys[0].length, 3, 'the triangle is second'); assert.equal(list[0].name, 'birds 1');
  assert.equal(shapesFrom([ring(0, 0, 5), tri(30, 0, 4)], 'x', true).length, 1, 'or all of it as one');
});

test('shapes repeat along the markers, stay between the frets, keep their proportions and point to the nut', () => {
  for (const units of ['in', 'mm']) {
    const p = toUnits({ ...DEFAULTS, inlayStyle: 'custom', inlayArt: artFrom(shapesFrom([ring(0, 0, 5), tri(30, 0, 6)], 'two'), DEFAULTS.numFrets) }, units), d = computeDesign(p), ig = inlaysOf(d, p), k = units === 'mm' ? 1 : 25.4;
    assert.deepEqual(artAt(p.inlayArt).slice(0, 4), [{ fret: 3, shape: 0 }, { fret: 5, shape: 1 }, { fret: 7, shape: 0 }, { fret: 9, shape: 1 }]);
    assert.deepEqual(inlayTrouble(d, p), []);
    const t = ig.face.find((s) => s.fret === 5).pts, tip = t.reduce((a, q) => (q.y < a.y ? q : a)), base = t.filter((q) => q !== tip);
    assert.equal(t.length, 3); assert.ok(Math.abs(wide(...base) / (base[0].y - tip.y) - 1) < 1e-3, 'as wide as it is tall, with its point toward the nut');
    const f = (n) => d.frets.find((q) => q.n === n), gap = (f(5).left.y + f(5).right.y - f(4).left.y - f(4).right.y) / 2;
    assert.ok(Math.abs((base[0].y - tip.y) / gap - 0.62) < 1e-3);
    const real = { ...p, inlayArt: { ...p.inlayArt, fit: false } }, c = inlaysOf(d, real).face[0].pts;
    assert.ok(Math.abs((Math.max(...c.map((q) => q.x)) - Math.min(...c.map((q) => q.x))) * k - 10) < 0.05, 'at the size it was drawn');
    assert.ok(inlayTrouble(d, { ...real, inlayArt: { ...real.inlayArt, scale: 6 } }).length > 5, 'one too big is reported');
  }
});

test('the picks, the file and the guitar all carry the shapes', () => {
  const art = { ...artFrom(shapesFrom([ring(0, 0, 5), ring(0, 0, 2), tri(30, 0, 6)], 'two'), 22), picks: { 5: 0, 7: -1 } }, p = { ...DEFAULTS, inlayStyle: 'custom', inlayArt: art }, d = computeDesign(p);
  assert.equal(inlaysOf(d, p).face.filter((s) => s.fret === 5).length, 2); assert.ok(!inlaysOf(d, p).face.some((s) => s.fret === 7));
  const j = JSON.parse(boardBuildFile(p)); assert.equal(j.geometry.inlays.face.length, inlaysOf(d, p).face.length); assert.deepEqual(j.geometry.outline, JSON.parse(toBuildFile(DEFAULTS, computeDesign(DEFAULTS))).geometry.outline);
  assert.deepEqual(cleanBoard({ ...j.params, units: j.units }).inlayArt, art, 'opened again');
  assert.equal(inlayLines(boardDXF(d, p)).length, j.geometry.inlays.face.length); assert.equal((boardSVG(d, p).match(/fill-rule="evenodd"/g) || []).length, 8);
  assert.equal(fretboardFromFile(j).board.blocks.length, j.geometry.inlays.face.length);
  assert.equal(applyBoard(defaultDesign(), p).fretboard.blocks.length, j.geometry.inlays.face.length);
  assert.equal(cleanArt({ shapes: [{ polys: [[{ x: 0, y: 'a' }]] }] }), null); assert.ok(!('inlayArt' in cleanBoard({ ...DEFAULTS, inlayArt: 4 })));
});

test('a DXF with circles and arcs is read, small ones too', () => {
  const dxf = (r) => ['0', 'SECTION', '2', 'HEADER', '9', '$INSUNITS', '70', '4', '0', 'ENDSEC', '0', 'SECTION', '2', 'ENTITIES', '0', 'CIRCLE', '8', '0', '10', '5', '20', '6', '40', String(r), '0', 'ARC', '8', '0', '10', '0', '20', '0', '40', String(r), '50', '0', '51', '90', '0', 'ENDSEC', '0', 'EOF'].join('\n');
  for (const r of [2, 25]) {
    const { polys } = parseDXF(dxf(r)); assert.equal(polys.length, 2); assert.equal(polys[0].closed, true);
    assert.ok(polys[0].pts.length >= 48 && polys[0].pts.every((q) => Math.abs(Math.hypot(q.x - 5, q.y - 6) - r) < 1e-6));
  }
});
