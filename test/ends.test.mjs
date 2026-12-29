// The end of the fretboard and binding around it (src/fretboard/ends.js).
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { createRequire } from 'node:module';
import * as E from '../src/fretboard/engine.js';
import { endOf, endPoints, endDXF, endSVG, endBuildFile, endSTL, endSTEP, endSolid, endTriangles, volumeOf, facetedStep } from '../src/fretboard/ends.js';
import { boardForNeck, applyBoard, cleanBoard, toUnits, changeBoard } from '../src/fretboard/board.js';
import { defaultDesign, normalizeDesign } from '../src/model/design.js';
import { derive } from '../src/model/derive.js';
import { signedArea as polyArea } from '../src/core/poly.js';

const area = (r) => Math.abs(r.reduce((s, q, i) => { const n = r[(i + 1) % r.length]; return s + q.x * n.y - n.x * q.y; }, 0)) / 2;
const near = (a, b, tol, what) => assert.ok(Math.abs(a - b) <= tol, `${what}: ${a} for ${b}`);
const base = { ...E.DEFAULTS, spaceAfterLast: 0.5, bindingCompensate: true };
const SHAPES = [{ endShape: 'round', endSize: 0.25 }, { endShape: 'round', endSize: 0.05 }, { endShape: 'curve', endSize: 0.2 }, { endShape: 'curve', endSize: -0.15 }, {}];
const KINDS = [{}, { scaleMode: 'multi', scaleBass: 27, perpDistance: 0.5 }];

test('a fretboard that uses none of it gets the standalone page’s files, byte for byte', () => {
  for (const p of [E.DEFAULTS, base, { ...E.DEFAULTS, bindEnd: true }, { ...base, endShape: 'round', endSize: 0 }]) {
    const d = E.computeDesign(p);
    assert.equal(endDXF(d, p), E.toDXF(d, p)); assert.equal(endDXF(d, p, true), E.toDXF(d, p, true)); assert.equal(endSVG(d, p), E.toSVG(d, p)); assert.equal(endSTL(d, p), E.toSTL(d, p)); assert.equal(endSTEP(d, p), E.toSTEP(d, p)); assert.equal(endBuildFile(p, d), E.toBuildFile(p, d));
  }
});

test('wood and binding together fill the finished board, which is as long as was set', () => {
  for (const kind of KINDS) for (const s of SHAPES) for (const bindEnd of [false, true]) {
    const p = { ...base, ...kind, ...s, ...(bindEnd ? { bindEnd } : {}) }, d = E.computeDesign(p), e = endOf(d, p), w = p.bindingWidth, [TL, TR, BR, BL] = d.outline;
    if (!e) { assert.ok(!s.endShape && !bindEnd); continue; }
    const wood = [...endPoints(e.wood, p), TR, TL], whole = [...endPoints(e.finished, p), { x: TR.x + w, y: TR.y }, { x: TL.x - w, y: TL.y }], strips = e.strips.map((r) => endPoints(r, p));
    near(area(wood) + strips.reduce((t, r) => t + area(r), 0), area(whole), 2e-4, 'areas');
    assert.equal(strips.length, bindEnd ? 1 : 2);
    assert.ok(Math.max(...whole.map((q) => q.y)) <= Math.max(BL.y, BR.y) + 1e-9, 'never longer than set');
    if (!kind.scaleMode) near(Math.max(...whole.map((q) => q.y)), BL.y, 3e-4, 'as long as set');
    if (bindEnd) { // the strip is the binding's thickness all the way around the end
      const fin = endPoints(e.finished, p), inner = endPoints(e.wood, p);
      const toLine = (q, l) => Math.min(...l.slice(1).map((b, i) => { const a = l[i], v = { x: b.x - a.x, y: b.y - a.y }, t = Math.max(0, Math.min(1, ((q.x - a.x) * v.x + (q.y - a.y) * v.y) / (v.x * v.x + v.y * v.y || 1))); return Math.hypot(q.x - a.x - v.x * t, q.y - a.y - v.y * t); }));
      for (const q of inner.slice(1, -1)) near(toLine(q, fin), w, 0.002, 'binding thickness');
    }
  }
});

test('the end stays clear of the last fret, and says when it was held back', () => {
  for (const s of [{ endShape: 'round', endSize: 3 }, { endShape: 'curve', endSize: 3 }, { endShape: 'curve', endSize: -3 }]) for (const kind of KINDS) {
    const p = { ...base, ...kind, ...s, bindEnd: true }, d = E.computeDesign(p), e = endOf(d, p), f = d.frets[d.frets.length - 1];
    assert.ok(e.held && Math.abs(e.size) > 0.05 && Math.abs(e.size) < 3);
    const v = { x: f.right.x - f.left.x, y: f.right.y - f.left.y }, side = Math.sign(v.x);
    for (const q of endPoints(e.wood, p)) assert.ok(side * (v.x * (q.y - f.left.y) - v.y * (q.x - f.left.x)) > 0, 'past the last fret');
  }
});

// the outline of a DXF, its arcs (bulges) as points
function outlineOf(dxf) {
  const a = dxf.indexOf('0\r\nPOLYLINE\r\n8\r\nOUTLINE'), t = dxf.slice(a, dxf.indexOf('0\r\nSEQEND', a)).split('0\r\nVERTEX').slice(1).map((v) => { const L = v.split('\r\n'), g = (c) => { for (let i = 1; i < L.length; i += 2) if (L[i] === c) return +L[i + 1]; return 0; }; return { x: g('10'), y: g('20'), b: g('42') }; });
  return t.flatMap((p, i) => {
    if (!p.b) return [p];
    const q = t[(i + 1) % t.length], th = 4 * Math.atan(p.b), c = Math.hypot(q.x - p.x, q.y - p.y), r = c / 2 / Math.sin(th / 2), m = { x: (p.x + q.x) / 2, y: (p.y + q.y) / 2 }, h = r * Math.cos(th / 2), C = { x: m.x - ((q.y - p.y) / c) * h, y: m.y + ((q.x - p.x) / c) * h }, a0 = Math.atan2(p.y - C.y, p.x - C.x);
    return Array.from({ length: 200 }, (_, k) => ({ x: C.x + Math.abs(r) * Math.cos(a0 + (th * k) / 200), y: C.y + Math.abs(r) * Math.sin(a0 + (th * k) / 200) }));
  });
}
test('the files carry the shape: flat drawings, STL and build file agree', () => {
  for (const kind of KINDS) for (const s of SHAPES) for (const cadAlign of ['match', 'legacy']) {
    const p = { ...base, ...kind, ...s, bindEnd: true, cadAlign }, d = E.computeDesign(p), e = endOf(d, p), k = cadAlign === 'legacy' ? 1 : 25.4, want = area([...endPoints(e.wood, p), d.outline[1], d.outline[0]]);
    const o = outlineOf(endDXF(d, p)); near(area(o) / k / k, want, 1e-3, 'DXF outline');
    const y = o.map((q) => q.y); if (!kind.scaleMode && !(s.endSize < 0)) near((Math.max(...y) - Math.min(...y)) / k, d.outline[3].y - d.outline[0].y - p.bindingWidth, 1e-5, 'DXF length');
    assert.equal(endDXF(d, p).split('OUTLINE\r\n66').length, 2, 'one outline');
    if (cadAlign === 'match') {
      const stl = endSTL(d, p), v = [...stl.matchAll(/vertex (\S+) (\S+) (\S+)/g)].map((m) => ({ x: +m[1], y: +m[2], z: +m[3] })), floor = []; for (let i = 0; i < v.length; i += 3) if (v[i].z === 0 && v[i + 1].z === 0 && v[i + 2].z === 0) floor.push(area(v.slice(i, i + 3)));
      near(floor.reduce((a, b) => a + b, 0) / k / k, want, 0.003, 'STL footprint');
      const seen = new Map(), key = (q) => `${q.x},${q.y},${q.z}`; for (let i = 0; i < v.length; i += 3) for (const [a, b] of [[0, 1], [1, 2], [2, 0]]) { const A = key(v[i + a]), B = key(v[i + b]); if (A === B) continue; seen.set(A + '|' + B, (seen.get(A + '|' + B) || 0) + 1); }
      let open = 0; for (const [q, n] of seen) { const [a, b] = q.split('|'); if ((seen.get(b + '|' + a) || 0) !== n) open++; }
      if (s.endShape && s.endSize !== 0.05) assert.equal(open, 0, 'the STL is closed, every facet facing out');
    }
    const back = cleanBoard({ ...JSON.parse(endBuildFile(p)).params });
    assert.equal(back.endShape, s.endShape); assert.equal(back.endSize, s.endSize); assert.equal(back.bindEnd, true);
    assert.equal(facetedStep(d, p), !s.endShape || s.endSize === 0.05);
  }
});
test('the SVG has the shape as arcs', () => {
  const p = { ...base, ...SHAPES[0] }, svg = endSVG(E.computeDesign(p), p);
  assert.match(svg, /<path d="M[^"]*A[^"]*A[^"]*Z" fill="none" stroke="#1a1a1a"/); assert.ok(!/<polygon points="[^"]*" fill="none" stroke="#1a1a1a"/.test(svg));
});

test('the smooth solid is cut to the same shape', async () => {
  globalThis.__dirname = '.'; globalThis.require = createRequire(import.meta.url);
  const init = (await import('opencascade.js/dist/opencascade.wasm.js')).default, oc = await init({ wasmBinary: fs.readFileSync(new URL('../node_modules/opencascade.js/dist/opencascade.wasm.wasm', import.meta.url)) });
  for (const kind of KINDS) for (const s of SHAPES) for (const bindEnd of [false, true]) {
    const p = { ...base, ...kind, ...s, bindEnd }, d = E.computeDesign(p), shape = endSolid(oc, d, p), props = new oc.GProp_GProps_1();
    oc.BRepGProp.VolumeProperties_1(shape, props, false, false, false);
    near(Math.abs(props.Mass()) / 25.4 ** 3, Math.abs(volumeOf(endTriangles(d, p, 80, 60))), 0.03, `volume ${JSON.stringify(s)} ${bindEnd}`);
    assert.ok(new oc.BRepCheck_Analyzer(shape, true).IsValid_2(), 'a sound solid');
    assert.ok(E.occWrite(oc, shape, 'step').length > 1000);
  }
});

test('on the guitar: the fretboard and its binding take the shape, the neck keeps its widths', () => {
  const d0 = defaultDesign(), b0 = applyBoard(d0, { ...boardForNeck(d0, 52), bindingCompensate: true }), g0 = derive(b0);
  for (const s of [{ endShape: 'round', endSize: 6 }, { endShape: 'curve', endSize: 4 }, {}]) {
    const k = b0.board.units === 'mm' ? 1 : 1 / 25.4, d = changeBoard(b0, { ...s, ...(s.endSize ? { endSize: s.endSize * k } : {}), bindEnd: true }), g = derive(d), w = d.fretboard.binding;
    assert.equal(g.board.bindings.length, 1);
    near(polyArea(g.board.face) < 0 ? -polyArea(g.board.face) : polyArea(g.board.face), area(g.fretboard), 1e-6, 'the face is the fretboard');
    near(Math.min(...g.board.bindings[0].map((q) => q.y)), g0.board.tailY, 0.02, 'finished end where it was');
    near(Math.min(...g.board.face.map((q) => q.y)), g0.board.tailY + w, 0.02, 'wood shorter by the binding');
    assert.ok(Math.max(...g.board.bindings[0].map((q) => q.y)) <= g.nutY + 1e-6, 'it starts at the nut line');
    assert.equal(d.neck.heelWidth, b0.neck.heelWidth); assert.equal(d.neck.boardPastHeel, b0.neck.boardPastHeel);
    const again = normalizeDesign(JSON.parse(JSON.stringify(d))); assert.deepEqual(again.fretboard, d.fretboard); assert.equal(again.board.endShape, d.board.endShape); assert.equal(again.board.bindEnd, true);
  }
});

test('the size follows the unit', () => { const p = cleanBoard({ ...base, endShape: 'round', endSize: 0.25 }); near(toUnits(p, 'mm').endSize, 6.35, 1e-6, 'mm'); });
