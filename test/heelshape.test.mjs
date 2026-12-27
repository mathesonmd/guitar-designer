// The neck heel's three lines (src/model/heel.js): green on the body's outline, red across the back, yellow between them seen
// from the side. The CAD solid has its own file (heelsolid.test.mjs). Run with: node --test test/heelshape.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { defaultDesign, normalizeDesign, seatOnPocket, STARTERS } from '../src/model/design.js';
import { derive } from '../src/model/derive.js';
import { buildLayers } from '../src/model/solid.js';
import { buildBodyMesh, meshVolume } from '../src/model/mesh.js';
import { heelField } from '../src/model/heelfield.js';
import { heelPatch } from '../src/model/heelpatch.js';
import { newHeel, buildHeel, setRed, slideEnd, setYellow, lobeOf, setLobe, heelAt, SPOTS } from '../src/model/heel.js';
import { cutShape, safeCut, rollAsCut, CUTS, LEAST_START } from '../src/model/profile.js';
import { bevelShape } from '../src/model/edgebevel.js';
import { outlinePolygon, flattenNodes } from '../src/core/path.js';
import { signedArea, pointInPoly, distToPoly } from '../src/core/poly.js';
import { buildCncVectors } from '../src/export/cnc.js';
import { runChecks } from '../src/model/checks.js';

const KEYS = Object.keys(STARTERS), copy = (d) => JSON.parse(JSON.stringify(d));
const starter = (key, lobe = 18) => { const d = defaultDesign(); d.outline = seatOnPocket(copy(STARTERS[key].outline), d.neck); d.neck.washers.on = true; d.body.heel = newHeel(); return lobe ? setLobe(d, lobe) : d; };
const dice = (seed) => { const r = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; }; return { r, off: (a) => (r() * 2 - 1) * a }; };
const edge = (d) => outlinePolygon(d.outline, 0.01);
// What must hold wherever the lines are dragged: green on the outline, red inside it, and a surface that is neither lost nor crossed.
function whole(d, tag) {
  const h = buildHeel(d); assert.ok(h && !h.why, `${tag}: ${h && h.why}`); const O = edge(d);
  for (let i = 0; i < h.outer.length; i++) assert.ok(distToPoly(h.outer[i], O).d < 0.03, `${tag}: green lies on the outline`);
  const red = flattenNodes(h.red, false, 0.2); for (const p of red.slice(3, -3)) assert.ok(pointInPoly(p, O), `${tag}: red stays on the wood`);
  const e = derive(d, { tol: 0.1 }).backParts.find((p) => p.heel); assert.ok(e && !e.lost && !e.crosses, `${tag}: one clean surface`); smooth(d, h, tag); return h;
}
// The surface itself: as deep along green as asked and at nothing along red, with no jump from one millimeter to the next. (The
// owner, 26 December 2026: "when I try the Shape it in 3D mode it gets all weird again". Beside the neck the depth jumped by
// several millimeters, and the surface was creased.) What it was off by, at most, comes back.
function smooth(d, h, tag, near = 1, step = 1.2) {
  const f = heelField(d, h), off = f.rim.map((p) => f.depth(p.x, p.y) - p.d), most = Math.max(...off.map(Math.abs)), jump = Math.max(...off.slice(1).map((v, i) => Math.abs(v - off[i])));
  assert.ok(most < near, `${tag}: ${most.toFixed(2)} mm off along green`); assert.ok(jump < step, `${tag}: jumps ${jump.toFixed(2)} mm along green`);
  const red = Math.max(...h.foot.map((p) => Math.abs(f.depth(p.x, p.y)))); assert.ok(red < near, `${tag}: ${red.toFixed(2)} mm off along red`); assert.ok(f.z.every(Number.isFinite)); return f;
}

test('a cross-section only ever gets deeper on the way out, whatever its two handles are set to', () => {
  let seed = 7; const R = () => { seed = (seed * 16807) % 2147483647; return (seed / 2147483647) * 1.6 - 0.3; };
  for (let k = 0; k < 400; k++) {
    const c = safeCut([R(), R(), R(), R()]); assert.deepEqual(safeCut(c), c, 'already safe'); let last = 0;
    assert.equal(cutShape(0, c), 0); assert.ok(Math.abs(cutShape(1, c) - 1) < 1e-9);
    for (let i = 1; i <= 50; i++) { const v = cutShape(i / 50, c); assert.ok(v >= last - 1e-9 && v <= 1 + 1e-9, `${c} at ${i}`); last = v; }
    assert.ok(cutShape(0.01, c) > 0, 'and leaves its line at a slope');
  }
});
test('the older rolled bevel is exactly one of these curves, so a design keeps its shape when it gets handles', () => {
  for (const roll of [0, 0.3, 0.6, 1]) for (let i = 0; i <= 20; i++) assert.ok(Math.abs(cutShape(i / 20, rollAsCut(roll)) - bevelShape(i / 20, roll * (1 - LEAST_START))) < 1e-6, `roll ${roll} at ${i / 20}`);
});
test('the presets differ in the way their names say', () => {
  const at = (k) => cutShape(0.5, CUTS[k].cut); assert.ok(at('rounded') < 0.42 && at('hollow') > 0.7 && Math.abs(at('straight') - 0.5) < 1e-6);
  assert.ok(cutShape(0.2, CUTS.wave.cut) < 0.2 && cutShape(0.8, CUTS.wave.cut) > 0.8, 'an S is shallow first and deep last');
});

for (const key of KEYS) test(`${key}: the three lines fit it as they come, square ended or rounded, and the picture is one closed body`, () => {
  for (const lobe of [0, 9, 18, 35]) {
    const d = starter(key, lobe), h = whole(d, `lobe ${lobe}`), g = derive(d, { tol: 0.05 }), solid = buildLayers(d, g); assert.ok(h.given && (!lobe || Math.abs(lobeOf(d) - lobe) < 0.6), `the end rounds out ${lobe}: ${lobeOf(d)}`);
    assert.ok(Math.abs(g.backParts[0].deepest - d.body.heel.drop) < 0.1); const m = buildBodyMesh(solid, g.outline); assert.ok(Math.abs(meshVolume(m) / solid.volume - 1) < 2e-3);
    const p = heelPatch(d, g); assert.ok(p.positions.length > 3000 && p.positions.every(Number.isFinite), 'and so is the quick one for dragging');
    const O = edge(d); assert.ok(p.rim.length > 10 && p.rim.every((q) => distToPoly({ x: q[0], y: q[1] }, O).d < 0.2), 'its green line is on the edge'); assert.ok(p.rim[0][2] < 0.2 && p.rim.at(-1)[2] < 0.2 && Math.max(...p.rim.map((q) => q[2])) > d.body.heel.drop - 1, 'from one end of the carve to the other');
    const mid = p.rim.slice(Math.floor(p.rim.length * 0.28), Math.ceil(p.rim.length * 0.72)).map((q) => q[2]); assert.ok(Math.min(...mid) > 13.5 && Math.max(...mid) < 16.1, `about as deep as asked all the way along green, beside the neck too: ${Math.min(...mid)} to ${Math.max(...mid)}`);
    assert.ok(!runChecks(d, g, solid).some((c) => c.ref === 'heel'));
  }
});

for (const key of KEYS) test(`${key}: dragged hard, the red line stops, it never tangles`, () => {
  const { r, off } = dice(KEYS.indexOf(key) + 5); let d = starter(key), moved = 0;
  for (let i = 0; i < 24; i++) {
    const n = buildHeel(d).red.map((q) => ({ ...q })), j = 1 + Math.floor(r() * (n.length - 2)); if (r() < 0.7) { n[j].x += off(90); n[j].y += off(120); } else { n[0].ox += off(60); n[0].oy += off(60); }
    const e = setRed(d, n); if (e !== d) moved++; d = e; const h = whole(d, `drag ${i}`); assert.ok(h.given, 'and it is where it was put, not eased');
    if (i % 3 === 0) { const k = r() < 0.5 ? 't' : 'b', was = buildHeel(d), f = slideEnd(d, k, { x: was.ends[k].x + off(40), y: was.ends[k].y + off(40) }); const now = whole(f, `end ${i}`); assert.ok(Math.abs(now.len[k === 't' ? 'b' : 't'] - was.len[k === 't' ? 'b' : 't']) < 0.02, 'the other end stays'); d = f; }
  }
  assert.ok(moved > 12, `it does follow: ${moved} of 24`);
});

for (const key of KEYS) test(`${key}: the skin is smooth, the same in every picture, and follows the yellow curve down the middle`, () => {
  for (const lobe of [0, 18, 30]) {
    const d = starter(key, lobe), h = buildHeel(d), f = smooth(d, h, `lobe ${lobe}`, 0.25, 0.2), { nx, ny, z, x0, y0, H } = f, inside = [...h.rim, ...h.foot.slice(1, -1).reverse()];
    let bend = 0; for (let j = 1; j < ny - 1; j++) for (let i = 1; i < nx - 1; i++) { const c = j * nx + i; if (pointInPoly({ x: x0 + i * H, y: y0 + j * H }, inside)) bend = Math.max(bend, Math.abs(z[c - 1] - 2 * z[c] + z[c + 1]), Math.abs(z[c - nx] - 2 * z[c] + z[c + nx])); }
    assert.ok(bend < 2, `no crease: ${bend.toFixed(2)}`);
    const { a, o } = h.pairs.m; for (let k = 1; k < 10; k++) { const v = f.depth(a.x + ((o.x - a.x) * k) / 10, a.y + ((o.y - a.y) * k) / 10), to = h.dropAt(h.at.m) * cutShape(k / 10, h.cutAt(h.at.m)); assert.ok(Math.abs(v - to) < 0.6, `lobe ${lobe}, ${k} tenths up: ${v.toFixed(2)} for ${to.toFixed(2)}`); }
    // the slices are its level curves: just inside one the surface is deeper than the slice, just outside it is not
    for (const at of [1, 5, 11]) for (const loop of f.region(at)) for (let i = 0; i < loop.length; i += 9) if (pointInPoly(loop[i], inside)) assert.ok(Math.abs(f.depth(loop[i].x, loop[i].y) - at) < 0.12, `a slice at ${at}`);
  }
});

test('green is the outline: move the outline and it goes along, while the ends keep their distance from the neck', () => {
  for (const key of KEYS) {
    const d = starter(key), n = buildHeel(d), { nodes } = d.outline, up = nodes.map((q, i) => i).filter((i) => nodes[i].y > 150 && Math.abs(nodes[i].x) > 45);
    for (const i of up) for (const [x, y] of [[5, 0], [-5, 4], [0, -6]]) { const e = { ...d, outline: { ...d.outline, nodes: nodes.map((q, k) => (k === i ? { ...q, x: q.x + x, y: q.y + y } : q)) } }, h = whole(e, `${key} point ${i}`); assert.ok(Math.abs(h.len.t - n.len.t) < 25 && Math.abs(h.len.b - n.len.b) < 25); }
  }
});

test('a red line the outline closes in on is held clear, and goes back to where it was drawn', () => {
  let d = starter('doublecut'); const h = buildHeel(d); d = setRed(d, h.red.map((n, i) => (i === 1 ? { ...n, y: n.y + 12 } : n))); const drawn = JSON.stringify(d.body.heel.line);
  const far = { ...d, outline: setLobe({ ...d, body: d.body }, 0).outline }, pinched = { ...far, outline: { ...far.outline, nodes: far.outline.nodes.map((n) => (Math.abs(n.x) < 70 && n.y > 150 ? { ...n, y: n.y - 26 } : n)) } };
  const p = whole(pinched, 'pinched'); assert.equal(JSON.stringify(pinched.body.heel.line), drawn, 'what was drawn is kept'); assert.equal(p.given, false, 'though it is not where it was put'); assert.ok(whole({ ...pinched, outline: d.outline }, 'back').given);
});

test('yellow: one curve for the whole heel, or a place of its own that leaves the others alone', () => {
  let d = starter('doublecut'); const deep = (e) => { const p = derive(e).backParts[0], s = buildHeel(e).spots; return SPOTS.map((k) => p.depths[s[k]]); };
  d = setYellow(d, null, { drop: 12 }); for (const v of deep(d)) assert.ok(Math.abs(v - 12) < 0.05); const flat = buildLayers(d, derive(d)).volume;
  const e = setYellow(d, 't', { drop: 20, cut: CUTS.hollow.cut }), v = deep(e); assert.ok(Math.abs(v[0] - 20) < 0.05 && Math.abs(v[1] - 12) < 0.05 && Math.abs(v[2] - 12) < 0.05, `${v}`); assert.ok(buildLayers(e, derive(e)).volume < flat, 'and takes more wood');
  assert.deepEqual(heelAt(e.body.heel, 'b').cut, d.body.heel.cut); const all = setYellow(e, null, { drop: 9 }); assert.deepEqual(all.body.heel.at, {}); for (const q of deep(all)) assert.ok(Math.abs(q - 9) < 0.05);
});

test('the body’s end: its lobe can be set, changed and taken off again without touching the rest of the outline', () => {
  for (const key of KEYS) {
    const d = starter(key, 0), far = d.outline.nodes.filter((n) => n.y < 100); let e = setLobe(setLobe(d, 30), 12); assert.ok(Math.abs(lobeOf(e) - 12) < 0.6);
    assert.deepEqual(e.outline.nodes.filter((n) => n.y < 100), far); const n = e.outline.nodes.length; e = setLobe(e, 22); assert.equal(e.outline.nodes.length, n, 'no points pile up'); e = setLobe(e, 0); assert.ok(Math.abs(lobeOf(e)) < 0.6);
    const a = Math.abs(signedArea(edge(e))), b = Math.abs(signedArea(edge(d))); assert.ok(Math.abs(a / b - 1) < (key === 'blank' ? 0.02 : 0.004), `square again: ${a} ${b}`); assert.equal(derive(e).outline.length > 100, true);
  }
});

test('saved and opened again it is the same heel, and nonsense in a file does no harm', () => {
  let d = starter('jstyle'); d = setYellow(setRed(d, buildHeel(d).red.map((n, i) => (i === 1 ? { ...n, x: n.x + 9, y: n.y - 7 } : n))), 'b', { drop: 9 });
  const e = normalizeDesign(copy(d)); assert.deepEqual(e.body.heel, d.body.heel); assert.deepEqual(copy(buildHeel(e).red), copy(buildHeel(d).red));
  assert.equal(normalizeDesign(copy(defaultDesign())).body.heel, null, 'a plain heel stays plain');
  for (const heel of [7, { on: true, line: { nodes: [{ x: 'a' }] } }, { on: true, ends: { t: null }, drop: -4, cut: [1], at: { t: 3 } }]) { const q = copy(defaultDesign()); q.body.heel = heel; assert.doesNotThrow(() => derive(normalizeDesign(q))); }
});

test('a heel from the first version opens as the new one: its rounded end becomes the body’s outline, its carve starts afresh', () => {
  const q = copy(defaultDesign()), top = Math.max(...edge(q).filter((p) => Math.abs(p.x) < 30).map((p) => p.y)), at = (x, y) => ({ x, y, ix: 0, iy: 0, ox: 0, oy: 0, k: 's' }); delete q.body.heel;
  q.body.bevelSections = [{ id: 'heel', heel: true, on: true, side: 'back', join: 'own', name: 'Neck heel', drop: 12, width: 40, a: { x: 60, y: 200 }, b: { x: -60, y: 200 }, line: { nodes: [at(60, 200), at(0, 150), at(-60, 200)] } }]; q.body.heelEnd = { on: true, depth: 0, line: { nodes: [at(60, 200), at(0, top + 14), at(-60, 200)] } };
  const d = normalizeDesign(q); assert.ok(d.body.heel && d.body.heel.on && !d.body.heelEnd && !d.body.bevelSections.some((s) => s.heel)); assert.ok(Math.abs(Math.max(...edge(d).filter((p) => Math.abs(p.x) < 30).map((p) => p.y)) - top - 14) < 1, 'as long as it was'); whole(d, 'opened');
});

test('a heel that cannot be made is said so, and the body is left as it was', () => {
  const d = starter('doublecut', 0); d.outline = { ...d.outline, nodes: d.outline.nodes.map((n) => ({ ...n, y: n.y - 150 })) }; const g = derive(d); assert.equal(g.heel.why, 'neck'); assert.ok(!g.backParts.some((p) => p.heel)); assert.ok(runChecks(d, g, buildLayers(d, g)).some((c) => c.ref === 'heel' && /cannot be shaped/.test(c.title)));
});

test('the files: one outline, the contour as a guide with its depth, and no separate heel end', () => {
  const d = starter('doublecut'), names = buildCncVectors(d, derive(d, { tol: 0.005 }), { units: 'mm' }).files.flatMap((f) => f.layers.map((l) => l.name));
  assert.ok(names.includes('BODY_OUTLINE') && names.some((n) => /^BACK_NECK_HEEL_CONTOUR_AREA_UP_TO_16\.00MM_DEEP/.test(n)), names.join()); assert.ok(!names.some((n) => /HEEL_END/.test(n)));
});
