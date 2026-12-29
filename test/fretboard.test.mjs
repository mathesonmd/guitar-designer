// The fretboard read from a Fretboard Designer build file (src/model/fretboard.js), and the checks that
// tie the fretboard, the neck, the pocket and the bridge together (src/model/fit.js, src/model/checks.js).
// The build files in test/fixtures were written by the Fretboard Designer's own code, not made up here.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { defaultDesign, normalizeDesign, makeBridge, neckHalfAt, checkedValue, isVerified, saddleRange, unverifiedNeckKeys } from '../src/model/design.js';
import { derive } from '../src/model/derive.js';
import { runChecks } from '../src/model/checks.js';
import { fretboardFromFile, applyFretboardFile, cleanFretboard, fretboardInUse } from '../src/model/fretboard.js';
import { SETUP_START, SADDLE_HEIGHTS } from '../src/data/setup.js';
import { SOURCES } from '../src/data/sources.js';
import { fretDistance } from '../src/core/fret.js';

const IN = 25.4;
const file = (name) => JSON.parse(fs.readFileSync(new URL(`./fixtures/${name}.json`, import.meta.url), 'utf8'));
const near = (a, b, tol, msg) => assert.ok(Math.abs(a - b) <= tol, `${msg || ''} expected ${b} ± ${tol}, got ${a}`);
const loaded = (name = 'fretboard-default') => applyFretboardFile(defaultDesign(), file(name)).design;
const checks = (d) => runChecks(d, derive(d, { tol: 0.03 }));
const has = (list, re, level) => list.some((c) => re.test(c.title) && (!level || c.level === level));
const xs = (poly) => poly.map((q) => q.x), ys = (poly) => poly.map((q) => q.y);

test('a build file is read as the Fretboard Designer wrote it: frets, slots, inlays, radius and thickness, in millimeters from the nut', () => {
  const j = file('fretboard-default'), { board: b } = fretboardFromFile(j);
  assert.equal(b.frets, 22); assert.equal(b.fretLines.length, 22); assert.equal(b.slots.length, 22);
  near(b.scale, 647.7, 1e-6); near(b.thickness, 6.35, 1e-6); near(b.radiusNut, 9.5 * IN, 1e-6); near(b.slotWidth, 0.023 * IN, 1e-4);
  assert.equal(b.inlayStyle, 'dots'); assert.equal(b.dots.length, 10, 'nine marker frets, two dots at the 12th'); assert.equal(b.sideDots.length, 10);
  assert.equal(b.binding, 0); assert.equal(b.blind, false); assert.equal(b.method, 'et');
  // every number is the file's own number, moved to the nut and turned into millimeters
  const G = j.geometry, y0 = G.midline.nut.y;
  b.fretLines.forEach(([n, x0, s0, x1, s1], i) => {
    const f = G.frets[i];
    assert.equal(n, f.n); near(x0, f.left.x * IN, 2e-4); near(x1, f.right.x * IN, 2e-4); near(s0, (f.left.y - y0) * IN, 2e-4); near(s1, s0, 1e-9, 'a straight fret');
  });
  // the Fretboard Designer measures the scale along the leaning outer strings, so its frets sit a few
  // hundredths of a millimeter nearer the nut than equal temperament along the centerline
  for (const [n, , s] of b.fretLines) { const d = fretDistance(647.7, n) - s; assert.ok(d > -0.003 && d < 0.06, `fret ${n} is ${d} mm from equal temperament`); }
  near(b.fretLines[11][2], 647.7 / 2, 0.04, 'the 12th fret is half the scale from the nut');
  // a dot sits midway between its two frets, on the centerline
  const [dx, ds, dr] = b.dots[0];
  near(dx, 0, 1e-6); near(ds, (b.fretLines[1][2] + b.fretLines[2][2]) / 2, 2e-3); near(dr, 0.125 * IN, 1e-4);
  // the wood: 1/8 in of nut behind the nut line, half an inch past the last fret
  near(Math.min(b.outline[1], b.outline[3]), -0.125 * IN, 3e-3); near(Math.max(b.outline[5], b.outline[7]), b.fretLines[21][2] + 0.5 * IN, 3e-3);
});

test('loading a build file puts the fretboard on the guitar, and the neck and its pocket take the fretboard’s width', () => {
  const before = defaultDesign(), res = applyFretboardFile(before, file('fretboard-default'), (mm) => `${(mm / IN).toFixed(3)} in`), d = res.design, g = derive(d);
  assert.ok(res.board && fretboardInUse(d));
  assert.match(res.message, /Fretboard loaded/); assert.match(res.message, /1\.611 in at the nut and 2\.107 in at the end of the heel \(the heel was 2\.188 in\)/);
  // 1.375 in of strings and 0.118 in each side at the nut; the edges run on toward strings 2.063 in apart at the saddles
  near(d.neck.nutWidth, (1.375 + 2 * 0.118) * IN, 0.01);
  const at = d.neck.nutToHeel / 647.7, span = 1.375 + (2.063 - 1.375) * at;
  near(d.neck.heelWidth, (span + 2 * 0.118) * IN, 0.08, 'the width of the file’s board at the end of the heel');
  near(d.neck.scale - d.neck.nutToHeel, before.neck.scale - before.neck.nutToHeel, 1e-9, 'the heel stays where it was');
  near(d.neck.back.board, 6.35, 1e-6, 'the neck’s back is carved for the file’s board thickness');
  assert.equal(d.neck.preset, 'custom');
  // the pocket is a direct cutout of the fretboard: same half-width all the way along
  for (const y of [g.heelY, g.heelY + 30, g.heelY + d.neck.pocketLength, g.nutY]) near(g.pocketHalf(y), g.board.half(y), 1e-6, `pocket and fretboard at y ${y}`);
  // and the body's corners at the pocket are on its new edges
  const corners = d.outline.nodes.filter((n) => n.k === 'c' && n.y > g.heelY + 5 && n.y < g.heelY + d.neck.pocketLength + 25);
  assert.ok(corners.length >= 2); for (const n of corners) near(Math.abs(n.x), neckHalfAt(d.neck, n.y), 1e-6, 'a corner seated on the pocket');
  // what is drawn is the file: its frets, its slots, its end
  assert.equal(g.frets.length, 22); near(g.frets[21].y, g.nutY - d.fretboard.fretLines[21][2], 1e-9);
  near(g.boardEndY, g.nutY - (d.fretboard.fretLines[21][2] + 0.5 * IN), 3e-3, 'the fretboard ends half an inch past the last fret');
  near(g.heelY - g.boardEndY, d.neck.boardPastHeel, 1e-6); assert.ok(d.neck.boardPastHeel > 5);
  near(Math.min(...ys(g.fretboard)), g.boardEndY, 1e-9); near(Math.max(...ys(g.fretboard)), g.nutY, 1e-9);
  assert.equal(g.board.slots.length, 22); assert.equal(g.board.dots.length, 10); assert.equal(g.board.sideDots, 10);
  const slot = g.board.slots[4]; near(Math.max(...ys(slot)) - Math.min(...ys(slot)), 0.023 * IN, 1e-3, 'a slot is as wide as the file says'); near((Math.max(...ys(slot)) + Math.min(...ys(slot))) / 2, g.frets[4].y, 1e-3);
  assert.ok(g.board.dots.every((c) => Math.abs(c.x) <= g.board.half(c.y) && c.y < g.nutY && c.y > g.boardEndY), 'every inlay is on the fretboard');
  // with the file in use, the fretboard's end is not a number left to confirm
  assert.ok(unverifiedNeckKeys(before).includes('boardPastHeel')); assert.ok(!unverifiedNeckKeys(d).includes('boardPastHeel'));
  const c = checks(d);
  assert.ok(has(c, /The neck and its fretboard are the same width/, 'ok'));
  assert.ok(has(c, /drawn for strings .* apart at the saddles; this bridge spaces them/, 'note'), 'the file’s 2.063 in saddle spread is not this bridge’s 2.150 in');
  assert.ok(!c.some((x) => x.level === 'warn' || x.level === 'error'), 'nothing to fix on the starting guitar with the starting fretboard');
});

test('a metric file with a zero fret, a nut shelf, blind slots, block inlays, a compound radius and binding comes through', () => {
  const j = file('fretboard-metric-blocks'), d = loaded('fretboard-metric-blocks'), b = d.fretboard, g = derive(d);
  assert.equal(j.units, 'mm'); near(b.scale, 628.65, 1e-6); assert.equal(b.frets, 24); assert.ok(b.zeroFret);
  assert.equal(b.fretLines.length, 25, 'frets 0 to 24'); assert.equal(b.fretLines[0][0], 0); near(b.fretLines[0][2], 0, 1e-3, 'the zero fret is on the nut line');
  assert.equal(b.inlayStyle, 'blocks'); assert.equal(b.blocks.length, 10); assert.equal(b.dots.length, 0);
  near(b.radiusNut, 254, 1e-6); near(b.radiusTail, 406.4, 1e-6);
  // blind slots stop short of each edge by the file's relief
  assert.ok(b.blind); near(b.relief, 0.06 * IN, 1e-3);
  const s = g.board.slots[5], f = g.board.frets[5];
  near(Math.min(...xs(s)), f.x0 + b.relief, 2e-3); near(Math.max(...xs(s)), f.x1 - b.relief, 2e-3);
  // the wood is cut narrower for binding; the finished board, and so the neck and pocket, include it
  near(b.binding, 0.08 * IN, 1e-3);
  near(g.board.widthNut, 2 * g.board.woodHalf(g.nutY) + 2 * b.binding, 1e-9); near(d.neck.nutWidth, g.board.widthNut, 1e-9); near(d.neck.heelWidth, g.board.widthHeel, 1e-9);
  near(d.neck.nutWidth, (1.375 + 2 * 0.118) * IN, 0.02, 'binding included, the board is as wide as the strings and their margins ask');
  // the nut: behind the zero fret, on a shelf (read by the same file, as before)
  assert.equal(d.neck.nut.mount, 'shelf'); assert.ok(d.neck.nut.zeroFret); near(d.neck.nut.boardPast, 0.3 * IN, 1e-3);
  assert.ok(g.board.blocks.every((q) => q.every((p) => Math.abs(p.x) <= g.board.woodHalf(p.y) + 1e-6)), 'the blocks are inside the wood');
});

test('a fanned-fret file and a left-handed file are refused in plain words; a file with settings only loads as before', () => {
  const fan = fretboardFromFile(file('fretboard-fanned')), left = fretboardFromFile(file('fretboard-left'));
  assert.ok(!fan.board); assert.match(fan.why, /fanned-fret/); assert.ok(!left.board); assert.match(left.why, /left-handed/);
  const r1 = applyFretboardFile(defaultDesign(), file('fretboard-fanned'));
  assert.equal(r1.design.fretboard, null); assert.match(r1.message, /Fanned-fret necks are not supported here yet/);
  const r2 = applyFretboardFile(defaultDesign(), file('fretboard-left'));
  assert.equal(r2.design.fretboard, null); assert.match(r2.message, /was not drawn: It is a left-handed fretboard/);
  near(r2.design.neck.heelWidth, defaultDesign().neck.heelWidth, 1e-9, 'a file that is not drawn does not change the heel');
  const only = { schema: 'blackchapel.fretboard/v1', units: 'in', params: { scaleTreble: 24.75, scaleBass: 24.75, scaleMode: 'single', numFrets: 24, nutSpread: 1.4, overhangBass: 0.14, overhangTreble: 0.14, compTreble: 0.04, compBass: 0.1 } };
  const r3 = applyFretboardFile(defaultDesign(), only);
  assert.equal(r3.design.fretboard, null); assert.match(r3.message, /^Scale, frets, nut and compensation loaded\. The heel was kept/);
  near(r3.design.neck.nutWidth, 1.68 * IN, 1e-9); assert.equal(r3.design.neck.frets, 24);
  // a drawing with a piece missing is not half-used
  const cut = file('fretboard-default'); cut.geometry.frets[3].left = { x: 'a', y: 1 };
  assert.match(fretboardFromFile(cut).why, /incomplete/);
});

test('the file is used only while it fits: change the scale or the fret count and it is set aside, and said so', () => {
  const d = loaded(), g0 = derive(d);
  const fewer = { ...d, neck: { ...d.neck, frets: 21 } }, g1 = derive(fewer);
  assert.ok(!fretboardInUse(fewer)); assert.equal(g1.board.usable, false); assert.match(g1.board.why, /number of frets/);
  assert.equal(g1.frets.length, 21); near(g1.frets[11].y, g1.nutY - fretDistance(d.neck.scale, 12), 1e-9, 'frets fall back to equal temperament');
  assert.ok(has(checks(fewer), /The fretboard file no longer fits this guitar: the number of frets changed/, 'warn'));
  const longer = { ...d, neck: { ...d.neck, scale: 628.65 } };
  assert.match(derive(longer).board.why, /scale length/);
  assert.ok(derive({ ...fewer, neck: { ...fewer.neck, frets: 22 } }).board.usable, 'set back, it is used again');
  // it is saved with the design and opens again the same; rubbish is not carried in
  const again = normalizeDesign(JSON.parse(JSON.stringify(d)));
  assert.deepEqual(again.fretboard, d.fretboard); near(derive(again).frets[21].y, g0.frets[21].y, 1e-9);
  assert.equal(cleanFretboard({ scale: 600, frets: 22, outline: [1, 2, 3], fretLines: [] }), null);
  assert.equal(normalizeDesign({ ...JSON.parse(JSON.stringify(d)), fretboard: { scale: 'x' } }).fretboard, null);
  assert.equal(defaultDesign().fretboard, null); assert.equal(derive(defaultDesign()).board, null);
  assert.ok(!checks(defaultDesign()).some((c) => /fretboard file/.test(c.title)), 'nothing is said about a file that was never loaded');
});

test('the checks compare the fretboard with the neck, the strings and the bridge', () => {
  const d = loaded();
  const wide = { ...d, neck: { ...d.neck, heelWidth: (2 + 3 / 16) * IN } };
  const w = checks(wide).find((c) => /The neck is not as wide as its fretboard/.test(c.title));
  assert.ok(w && w.level === 'warn'); assert.match(w.detail, /Make the neck as wide as the fretboard/);
  // strings spread wider than the board run off its edge
  const off = checks({ ...d, strings: { ...d.strings, nutSpread: 45 } });
  assert.ok(has(off, /The outer strings run off the edge of the fretboard at the nut/, 'warn'));
  const fine = checks(d).find((c) => /The outer strings sit/.test(c.title));
  assert.equal(fine.level, 'ok');
  // the margin it reports is the real one: half the board less half the string spread
  const g = derive(d), last = g.frets[21];
  const m = g.board.half(last.y) - g.stringXAt(5, last.y);
  assert.ok(m > 1.5 && m < 3, `margin at the last fret ${m}`);
  // a file for another number of strings
  assert.ok(has(checks({ ...d, fretboard: { ...d.fretboard, strings: 7 } }), /is for 7 strings; this guitar has 6/, 'warn'));
  // a board that stops short of the end of the heel
  const short = { ...d, neck: { ...d.neck, nutToHeel: d.neck.nutToHeel + 30 } };
  assert.ok(has(checks(short), /The fretboard stops .* short of the end of the heel/, 'note'));
  // without a file the strings are measured against the neck's own edge
  assert.ok(has(checks(defaultDesign()), /The outer strings sit/, 'ok'));
});

test('no number without a source: string height and bridge height start from the Neck Angle Calculator’s own values', () => {
  assert.deepEqual(SETUP_START, { fretHeight: 0.045 * IN, action12: 0.055 * IN, nutSlot: 0.02 * IN });
  assert.deepEqual([SADDLE_HEIGHTS.hipshot.min, SADDLE_HEIGHTS.hipshot.max, SADDLE_HEIGHTS.hipshot.target], [0.38 * IN, 0.6 * IN, 0.5 * IN]);
  assert.deepEqual(SADDLE_HEIGHTS.tStyle, SADDLE_HEIGHTS.hipshot);
  assert.deepEqual([SADDLE_HEIGHTS.tom.min, SADDLE_HEIGHTS.tom.max, SADDLE_HEIGHTS.tom.target], [0.5 * IN, 0.82 * IN, 0.66 * IN]);
  assert.ok(SOURCES.neckAngleCalculator && SOURCES.neckAngleCalculator.title);
  assert.deepEqual(defaultDesign().setup, SETUP_START);
  assert.equal(saddleRange({ ...defaultDesign(), bridge: makeBridge('none') }), null, 'no bridge, no heights');
});

test('with a flat pocket the saddles must sit at heel height + fretboard + fret + the strings’ rise; the starting guitar lands mid-range', () => {
  const d = defaultDesign(), f = derive(d).fit;
  near(f.fretTop, (1 / 8 + 0.25 + 0.045) * IN, 1e-9, '1/8 in of heel above the body, a 1/4 in board, a 0.045 in fret');
  // strings rise from 0.020 in at the nut through 0.055 in at the 12th fret, to the saddles 0.060 in behind the scale line
  const rise = 0.02 + (0.055 - 0.02) * ((25.5 + 0.06) / 12.75);
  near(f.gain, rise * IN, 1e-9); near(f.saddle, (0.42 + rise) * IN, 1e-9);
  near(f.saddle / IN, 0.5102, 1e-4, 'the same 0.5102 in the Neck Angle Calculator gives for these numbers');
  assert.equal(f.status, 'ok'); assert.equal(f.range.row, 'Fender-style hardtail');
  const ok = checks(d).find((c) => /The bridge reaches the strings/.test(c.title));
  assert.equal(ok.level, 'ok'); assert.match(ok.title, /0\.510 in above the body/);
  // no bridge, no verdict
  const none = derive({ ...d, bridge: makeBridge('none') }).fit;
  assert.equal(none.status, null); near(none.saddle, f.saddle, 1e-9);
  assert.ok(!checks({ ...d, bridge: makeBridge('none') }).some((c) => /bridge reaches|cannot go|how high this bridge/.test(c.title)));
  // a fretless board has no frets to add
  const fl = loaded(); fl.fretboard = { ...fl.fretboard, fretless: true };
  near(derive(fl).fit.fretTop, (1 / 8 + 0.25) * IN, 1e-6);
});

test('a bridge out of reach is said plainly, with the pocket depth or the pocket angle that would fix it', () => {
  // a tune-o-matic on a Fender-height neck: near the bottom of its range
  const tom = { ...defaultDesign(), bridge: makeBridge('tom') }, f = derive(tom).fit;
  assert.equal(f.status, 'near'); assert.equal(f.side, 'low');
  const n = checks(tom).find((c) => /near its lowest setting/.test(c.title));
  assert.equal(n.level, 'note'); assert.match(n.detail, /Gotoh’s own sheet for this bridge calls for 1-1\/2 to 3 degrees/); assert.match(n.detail, /An angled pocket is not built here yet/);
  assert.ok(!checks(tom).some((c) => /needs a neck angle/.test(c.title)), 'the old fixed note is gone: the angle is worked out now');
  // the angle it names does what it says: tilted about the pocket's mouth, the fret line rises to the target at the saddles
  near(f.saddle + Math.tan((f.angle.target * Math.PI) / 180) * f.run, f.range.target, 1e-9);
  near(f.saddle + Math.tan((f.angle.min * Math.PI) / 180) * f.run, f.range.min, 1e-9);
  near(f.pivot, tom.neck.scale - derive(tom).mouthY, 1e-9, 'the pivot is where the body’s edge crosses the neck');
  near(f.angle.target, 0.85, 0.01);
  // sink the neck flush with the body and the tune-o-matic cannot come down to the strings
  const low = { ...tom, neck: { ...tom.neck, heelStandProud: 0 } }, fl = derive(low).fit;
  assert.equal(fl.status, 'out');
  const w = checks(low).find((c) => /The bridge cannot go low enough/.test(c.title));
  assert.equal(w.level, 'warn'); assert.match(w.detail, /Either stand the neck .* higher \(a flat pocket .* deep with this heel\), or tilt the pocket back 1\.\d°/);
  // the flat pocket depth it names puts the saddles on the height to aim for (same heel block, shallower pocket)
  const fixed = { ...low, neck: { ...low.neck, pocketDepth: fl.pocketDepth, heelStandProud: low.neck.heelStandProud + (low.neck.pocketDepth - fl.pocketDepth) } };
  near(derive(fixed).fit.saddle, fl.range.target, 1e-9);
  // a tall neck on a low bridge: the other way
  const high = { ...defaultDesign(), neck: { ...defaultDesign().neck, heelStandProud: 9 } };
  const h = checks(high).find((c) => /The bridge cannot go high enough/.test(c.title));
  assert.equal(h.level, 'warn'); assert.match(h.detail, /Sink the neck .* deeper/); assert.ok(!/tilt/.test(h.detail));
  // string height changes the answer the way the formula says: 0.010 in more action is 0.020 in more at the saddles
  const more = derive({ ...defaultDesign(), setup: { ...SETUP_START, action12: SETUP_START.action12 + 0.01 * IN } }).fit;
  near(more.saddle - derive(defaultDesign()).fit.saddle, 0.01 * IN * ((25.5 + 0.06) / 12.75), 1e-9);
});

test('the bridge’s height range is on the measure-before-you-cut list until ticked, and the tuner hole’s tick box now works', () => {
  let d = defaultDesign();
  const title = /Measure before you cut: how high this bridge adjusts \(0\.380 in to 0\.600 in\)/;
  assert.ok(has(checks(d), title, 'note'));
  d = { ...d, verified: { saddleRange: checkedValue(d, 'saddleRange') } };
  assert.ok(isVerified(d, 'saddleRange')); assert.ok(!has(checks(d), /how high this bridge adjusts/));
  // his own heights: asked again, and named as his
  d = { ...d, bridge: { ...d.bridge, heights: { min: 9, max: 16 } } };
  const r = saddleRange(d); assert.ok(r.own); near(r.min, 9, 1e-9); near(r.max, 16, 1e-9); near(r.target, 0.5 * IN, 1e-9);
  assert.ok(!isVerified(d, 'saddleRange')); assert.ok(has(checks(d), /how high this bridge adjusts/, 'note'));
  assert.match(checks(d).find((c) => /The bridge reaches/.test(c.title)).detail, /your own heights/);
  assert.deepEqual(normalizeDesign(JSON.parse(JSON.stringify(d))).bridge.heights, { min: 9, max: 16 }, 'saved and opened again');
  assert.deepEqual(makeBridge('tom').heights, {}, 'a new bridge starts from its own starting heights');
  // tuner holes: the tick was never recorded before
  let t = defaultDesign(); t.neck.head = { ...t.neck.head, tuners: { ...t.neck.head.tuners, layout: '3+3' } };
  assert.ok(has(checks(t), /Measure before you cut: tuner hole/));
  t = { ...t, verified: { tunerHole: checkedValue(t, 'tunerHole') } };
  assert.equal(checkedValue(t, 'tunerHole'), 10); assert.ok(!has(checks(t), /Measure before you cut: tuner hole/));
  t.neck.head = { ...t.neck.head, tuners: { ...t.neck.head.tuners, hole: 8 } };
  assert.ok(has(checks(t), /Measure before you cut: tuner hole/), 'a changed hole size asks again');
});
