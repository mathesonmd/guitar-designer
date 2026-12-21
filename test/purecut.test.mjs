// The trial project file for PureCut CNC (src/export/purecut.js): the same shapes as the CNC vectors,
// seen from the top with y running down, each with the heights it runs between. These tests check the
// file against the design and against the vectors. Whether PureCut itself opens it was checked by hand
// with PureCut's own reader and app (December 2026); PureCut's code is not in this repository.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { defaultDesign, makeBridge } from '../src/model/design.js';
import { derive } from '../src/model/derive.js';
import { buildCncVectors } from '../src/export/cnc.js';
import { buildPureCutProject, pureCutFile, pureCutReadme } from '../src/export/purecut.js';
import { expandArcs } from '../src/core/arcfit.js';
import { signedArea } from '../src/core/poly.js';

const make = (d = defaultDesign(), units = 'mm') => { const g = derive(d, { tol: 0.005 }), v = buildCncVectors(d, g, { units }), b = buildPureCutProject(d, v); return { d, g, v, b, P: b.project }; };
const named = (P, re) => P.features.filter((f) => re.test(f.name));
const shape = (P, f) => P.featureDefinitions[f.definitionId];
const inFolder = (P, f) => P.featureFolders.find((q) => q.id === f.folderId).name;
// A profile as points, read the way PureCut reads it (sampleProfilePoints in its src/types/project.ts): along a
// 'clockwise' arc the angle from the center, worked out from the stored numbers, goes down.
const points = (pr) => {
  const out = [pr.start]; let at = pr.start;
  for (const s of pr.segments) {
    if (s.type === 'circle') { const r = Math.hypot(pr.start.x - s.center.x, pr.start.y - s.center.y); return Array.from({ length: 720 }, (_, i) => ({ x: s.center.x + r * Math.cos((i * Math.PI) / 360), y: s.center.y + r * Math.sin((i * Math.PI) / 360) })); }
    if (s.type === 'arc') {
      const r = Math.hypot(at.x - s.center.x, at.y - s.center.y), a0 = Math.atan2(at.y - s.center.y, at.x - s.center.x); let a1 = Math.atan2(s.to.y - s.center.y, s.to.x - s.center.x);
      if (s.clockwise) { while (a1 >= a0) a1 -= 2 * Math.PI; } else { while (a1 <= a0) a1 += 2 * Math.PI; }
      const n = Math.max(2, Math.ceil(Math.abs(a1 - a0) / 0.004));
      for (let i = 1; i < n; i++) out.push({ x: s.center.x + r * Math.cos(a0 + ((a1 - a0) * i) / n), y: s.center.y + r * Math.sin(a0 + ((a1 - a0) * i) / n) });
    }
    out.push(s.to); at = s.to;
  }
  return out;
};
const box = (pts) => pts.reduce((b, q) => ({ x0: Math.min(b.x0, q.x), x1: Math.max(b.x1, q.x), y0: Math.min(b.y0, q.y), y1: Math.max(b.y1, q.y) }), { x0: Infinity, x1: -Infinity, y0: Infinity, y1: -Infinity });
const area = (pts) => Math.abs(signedArea(pts));
const near = (a, b, tol = 1e-6) => Math.abs(a - b) <= tol;

test('the file is a PureCut project with the body in a block of stock exactly its own size, and no bits or toolpaths', () => {
  const { d, g, b, P } = make();
  assert.equal(P.version, '3.3');
  assert.equal(P.meta.units, 'mm'); assert.equal(P.meta.projectType, 'milling'); assert.equal(P.meta.name, d.name);
  assert.deepEqual(P.tools, []); assert.deepEqual(P.operations, []); assert.deepEqual(P.tabs, []);
  const sb = box(points(P.stock.profile));
  assert.ok(sb.x0 === 0 && sb.y0 === 0 && Math.abs(sb.x1 - g.bbox.w) < 1e-5 && Math.abs(sb.y1 - g.bbox.h) < 1e-5, 'the stock is the body outline\'s box');
  assert.ok(near(P.stock.thickness, d.body.thickness));
  assert.ok(Math.abs(b.stock.width - g.bbox.w) < 1e-5 && Math.abs(b.stock.length - g.bbox.h) < 1e-5 && near(b.stock.thickness, d.body.thickness));
  // the origin is PureCut's own for a new project: front left corner, top face
  assert.ok(P.origin.x === 0 && near(P.origin.z, d.body.thickness) && near(P.origin.y, g.bbox.h, 1e-5));
  // every feature has one shape, one folder, and an id of its own; every folder is on the tree
  assert.equal(new Set(P.features.map((f) => f.id)).size, P.features.length);
  for (const f of P.features) { assert.ok(shape(P, f), f.name); assert.ok(P.featureFolders.some((q) => q.id === f.folderId), f.name); assert.ok(f.z_top >= f.z_bottom && f.z_bottom >= 0 && f.z_top <= d.body.thickness + 1e-6); }
  assert.deepEqual(P.featureTree.map((e) => e.folderId), P.featureFolders.map((f) => f.id));
  assert.deepEqual(JSON.parse(pureCutFile(b)), P, 'the saved text is the project');
});

test('the body outline is the solid, the full thickness, at the vectors\' own size and area', () => {
  const { d, g, v, P } = make();
  const [body] = named(P, /^Body outline$/);
  assert.equal(shape(P, body).operation, 'add'); assert.ok(near(body.z_top, d.body.thickness) && body.z_bottom === 0);
  const pts = points(shape(P, body).profile), bb = box(pts);
  assert.ok(Math.abs(bb.x1 - bb.x0 - g.bbox.w) < 0.02 && Math.abs(bb.y1 - bb.y0 - g.bbox.h) < 0.02 && bb.x0 > -0.01 && bb.y0 > -0.01);
  const src = v.files[0].paths.find((p) => p.layer === 'BODY_OUTLINE');
  // an arc bent the wrong way, or taken the long way round, would change the area
  assert.ok(Math.abs(area(pts) - area(expandArcs(src.verts, true, 1e-5))) < 0.5, 'same area as the DXF outline');
  for (const s of shape(P, body).profile.segments.filter((q) => q.type === 'arc')) assert.ok(s.center && typeof s.clockwise === 'boolean');
});

test('every arc\'s center is the same distance from both of its ends, and every closed shape ends where it starts', () => {
  const { P } = make();
  for (const f of P.features) {
    const pr = shape(P, f).profile; let at = pr.start;
    for (const s of pr.segments) {
      if (s.type === 'arc') assert.ok(Math.abs(Math.hypot(at.x - s.center.x, at.y - s.center.y) - Math.hypot(s.to.x - s.center.x, s.to.y - s.center.y)) < 1e-4, f.name);
      at = s.to;
    }
    if (pr.closed) assert.ok(Math.hypot(at.x - pr.start.x, at.y - pr.start.y) < 1e-9, `${f.name} closes`);
  }
});

test('pockets cut from the top run from the top face down to their depth, in their true place', () => {
  const { d, g, v, P } = make();
  const T = d.body.thickness;
  const [pocket] = named(P, /^Neck pocket/);
  assert.equal(shape(P, pocket).operation, 'subtract'); assert.equal(pocket.authoringFace, 'top');
  assert.ok(near(pocket.z_top, T) && Math.abs(pocket.z_bottom - (T - d.neck.pocketDepth)) < 1e-6);
  assert.match(pocket.name, new RegExp(`${d.neck.pocketDepth.toFixed(2)} mm deep`));
  assert.equal(inFolder(P, pocket), 'Cut from the top');
  // its end wall is on the heel line: y runs down from the top of the body's box
  const pb = box(points(shape(P, pocket).profile));
  assert.ok(Math.abs(pb.y1 - (g.bbox.y1 - g.heelY)) < 1e-4, 'end wall on the heel line');
  assert.ok(Math.abs((pb.x0 + pb.x1) / 2 - (0 - g.bbox.x0)) < 1e-3, 'centered on the centerline');
  // same area as the DXF pocket
  const src = v.files[0].paths.find((p) => /^TOP_NECK_POCKET/.test(p.layer));
  assert.ok(Math.abs(area(points(shape(P, pocket).profile)) - area(expandArcs(src.verts, true, 1e-5))) < 0.05);
  for (const pu of d.pickups) assert.ok(P.features.some((f) => f.authoringFace === 'top' && shape(P, f).operation === 'subtract' && Math.abs(f.z_bottom - (T - pu.depth)) < 1e-6), 'a pocket at each pickup\'s depth');
});

test('work on the back is in its true place seen from the top (not mirrored), runs up from the back face, and has a setup that turns the body over', () => {
  const { d, g, P, b } = make();
  const cav = d.cavities.find((c) => c.side === 'back');
  const [f] = named(P, new RegExp(`^${cav.name}`, 'i'));
  assert.ok(f, 'the back cavity is in the file');
  assert.equal(f.authoringFace, 'bottom'); assert.equal(shape(P, f).operation, 'subtract');
  assert.ok(f.z_bottom === 0 && Math.abs(f.z_top - Math.min(cav.depth, d.body.thickness)) < 1e-6, 'from the back face up to its depth');
  const bb = box(points(shape(P, f).profile));
  assert.ok(Math.abs((bb.x0 + bb.x1) / 2 - (cav.x - g.bbox.x0)) < 0.02, 'on the side of the centerline the design puts it, seen from the top');
  assert.ok(Math.abs((bb.y0 + bb.y1) / 2 - (g.bbox.y1 - cav.y)) < 0.02);
  assert.ok(Math.abs(area(points(shape(P, f).profile)) - (cav.w * cav.h - (4 - Math.PI) * cav.r ** 2)) < 0.5, 'its own size');
  assert.equal(b.backWork, true);
  assert.deepEqual(P.setups.map((s) => [s.name, s.orientation.axis, s.orientation.angleDeg]), [['Top', 'x', 0], ['Back', 'y', 180]]);
  // nothing cut from the back: one setup
  const d2 = defaultDesign(); d2.cavities = []; d2.bridge = makeBridge('tom');
  const m2 = make(d2);
  assert.equal(m2.b.backWork, false); assert.equal(m2.P.setups.length, 1);
  assert.ok(!m2.P.features.some((q) => q.authoringFace === 'bottom' && shape(m2.P, q).operation === 'subtract'));
});

test('through holes are true circles, once each, the full thickness, at the design\'s places and sizes', () => {
  const { d, g, P } = make();
  const through = P.features.filter((f) => inFolder(P, f) === 'Right through the body');
  assert.equal(through.length, g.holes.filter((h) => h.side === 'through').length, 'not doubled from the back file');
  for (const h of g.holes.filter((q) => q.side === 'through')) {
    const hit = through.find((f) => { const pr = shape(P, f).profile, c = pr.segments[0].center; return Math.abs(c.x - (h.x - g.bbox.x0)) < 1e-5 && Math.abs(c.y - (g.bbox.y1 - h.y)) < 1e-5 && Math.abs(Math.hypot(pr.start.x - c.x, pr.start.y - c.y) - h.d / 2) < 1e-5; });
    assert.ok(hit, `${h.label} at its place and size`);
    assert.equal(shape(P, hit).kind, 'circle'); assert.equal(shape(P, hit).profile.segments.length, 1);
    assert.ok(near(hit.z_top, d.body.thickness) && hit.z_bottom === 0);
  }
});

test('a hole with no depth entered cuts nothing; once its depth is entered it is cut to that depth', () => {
  const { g, P } = make();
  const none = g.holes.filter((h) => h.side !== 'through' && !(h.depth > 0));
  assert.ok(none.length > 0, 'the starting design has holes with no depth');
  const guides = P.features.filter((f) => /no depth entered$/.test(f.name));
  assert.equal(guides.length, none.length);
  for (const f of guides) { assert.equal(shape(P, f).operation, 'construction'); assert.equal(P.featureFolders.find((q) => q.id === f.folderId).section, 'construction'); }
  const d = defaultDesign(); d.bridge.depths = { mount: 12, ferrule: 9.5 };
  const m = make(d), T = d.body.thickness;
  assert.equal(m.P.features.filter((f) => /no depth entered$/.test(f.name)).length, 0);
  const cut = m.P.features.filter((f) => shape(m.P, f).operation === 'subtract' && shape(m.P, f).kind === 'circle' && f.z_top - f.z_bottom < T - 1e-6);
  assert.equal(cut.length, none.length);
  for (const f of cut) assert.ok(f.authoringFace === 'top' ? near(f.z_top, T) && [12, 9.5].some((q) => Math.abs(T - f.z_bottom - q) < 1e-6) : f.z_bottom === 0 && [12, 9.5].some((q) => Math.abs(f.z_top - q) < 1e-6), f.name);
});

test('guide lines, the edge bevel\'s inner line, purfling and binding lines are guides that cut nothing', () => {
  const d = defaultDesign(); d.body.edgeBevel = { ...d.body.edgeBevel, on: true, width: 15, drop: 6, purfling: true };
  const { P, v } = make(d);
  const guideLayers = v.files[0].layers.filter((L) => /^(GUIDE_|TOP_EDGE_BEVEL_|TOP_PURFLING_)/.test(L.name));
  assert.ok(guideLayers.length >= 3);
  const guides = P.features.filter((f) => inFolder(P, f) === 'Guides: these cut nothing');
  assert.equal(guides.length, v.files[0].paths.filter((p) => guideLayers.some((L) => L.name === p.layer)).length);
  assert.equal(new Set(guides.map((f) => f.name)).size, guides.length, 'each has a name of its own');
  assert.ok(guides.every((f) => shape(P, f).operation === 'construction'));
  assert.ok(guides.some((f) => !shape(P, f).profile.closed), 'the centerline is an open line');
  const d2 = defaultDesign(); d2.body.binding = { on: true, width: 2, depth: 7 };
  const m2 = make(d2);
  assert.ok(m2.P.features.some((f) => /binding/i.test(f.name) && shape(m2.P, f).operation === 'construction'));
  // nothing but the outline is solid, and nothing but pockets and holes with a depth is cut
  for (const m of [{ P }, m2]) assert.equal(m.P.features.filter((f) => shape(m.P, f).operation === 'add').length, 1);
});

test('an inch project is the same body in inches', () => {
  const mm = make(), inch = make(defaultDesign(), 'in');
  assert.equal(inch.P.meta.units, 'inch');
  assert.ok(Math.abs(inch.P.stock.thickness - mm.P.stock.thickness / 25.4) < 1e-6);
  assert.equal(inch.P.features.length, mm.P.features.length);
  inch.P.features.forEach((f, i) => {
    const a = box(points(shape(inch.P, f).profile)), b = box(points(shape(mm.P, mm.P.features[i]).profile));
    for (const k of ['x0', 'x1', 'y0', 'y1']) assert.ok(Math.abs(a[k] * 25.4 - b[k]) < 2e-4, `${f.name} ${k}`);
    assert.ok(Math.abs(f.z_top * 25.4 - mm.P.features[i].z_top) < 1e-4 && Math.abs(f.z_bottom * 25.4 - mm.P.features[i].z_bottom) < 1e-4);
  });
  assert.ok(named(inch.P, /^Neck pocket, 0\.6250 in deep$/).length === 1);
  // PureCut's own starting values for an inch project
  assert.deepEqual([inch.P.meta.maxTravelZ, inch.P.meta.operationClearanceZ], [2, 0.2]);
});

test('the read-me says what is in the file, what is not, and that it is a trial', () => {
  const { d, b } = make();
  const note = pureCutReadme(d, b, 'guitar-body.camj');
  for (const re of [/THIS IS A TRIAL/, /not part of the Guitar Designer/, /No bit, feed, speed or toolpath/, /exact size of the body/, /guitar-body\.camj/, /Neck pocket: 15\.88 mm \(0\.6250 in\) deep/, /Control cavity: 38\.10 mm/, /Neck screw x4/, /no depth entered/i, /Make a test cut in scrap/, /No registration references/, /326\.00 mm wide/]) assert.match(note, re);
  assert.ok(!/colour|centre|grey/.test(note));
});
