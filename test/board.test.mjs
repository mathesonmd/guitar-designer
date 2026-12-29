// The fretboard designed here: its settings, and how it and the neck follow each other.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { defaultDesign, normalizeDesign, neckHalfAt } from '../src/model/design.js';
import { derive } from '../src/model/derive.js';
import { runChecks } from '../src/model/checks.js';
import { DEFAULTS, computeDesign, toBuildFile } from '../src/fretboard/engine.js';
import {
  cleanBoard, toUnits, patchBoard, presetPatch, whyNotOnGuitar, widthsAt, fitWidths, boardForNeck, applyBoard, changeBoard, changeNeck, pickNeckStandard, removeBoard, openBuildFile, buildFile, boardLive,
  PRESET_NAMES, GUITAR_PRESETS,
} from '../src/fretboard/board.js';

const IN = 25.4;
const near = (a, b, tol, msg) => assert.ok(Math.abs(a - b) <= tol, `${msg || 'value'}: expected ${b} ± ${tol}, got ${a}`);
const file = (name) => JSON.parse(fs.readFileSync(new URL(`./fixtures/${name}.json`, import.meta.url), 'utf8'));
const guitar = () => { const d = defaultDesign(); return applyBoard(d, boardForNeck(d, derive(d).saddleSpread)); };
const warnings = (d) => runChecks(d, derive(d), null).filter((c) => c.level === 'warn' || c.level === 'error').map((c) => c.title);
// what must always hold: the drawing is the settings' drawing, and the neck is exactly under it
const agree = (d, msg) => {
  const g = derive(d), p = d.board, k = IN / { in: 1, mm: 25.4, cm: 2.54 }[p.units];
  assert.ok(g.board && g.board.usable, `${msg}: the fretboard is in use`);
  near(d.neck.scale, p.scaleTreble * k, 0.011, `${msg}: scale`); assert.equal(d.neck.frets, p.numFrets, `${msg}: frets`);
  near(g.board.widthNut, d.neck.nutWidth, 0.02, `${msg}: nut width`); near(g.board.widthHeel, d.neck.heelWidth, 0.02, `${msg}: heel width`);
  near(d.strings.nutSpread, p.nutSpread * k, 1e-6, `${msg}: strings at the nut`);
  for (const n of d.outline.nodes.filter((q) => q.k === 'c' && q.y > g.heelY + 5 && q.y < g.heelY + d.neck.pocketLength + 25)) near(Math.abs(n.x), neckHalfAt(d.neck, n.y), 1e-6, `${msg}: the body's corner is on the pocket's edge`);
};

test('a fretboard made for the neck a guitar has leaves that neck, its pocket and the body where they were', () => {
  const a = defaultDesign(), d = guitar();
  assert.ok(boardLive(d) && !boardLive(a));
  for (const k of ['scale', 'frets', 'nutWidth', 'heelWidth', 'nutToHeel', 'boardPastHeel', 'preset']) assert.equal(d.neck[k], a.neck[k], k);
  assert.deepEqual(d.outline, a.outline); agree(d, 'made for the neck');
  const g = derive(d);
  near(d.board.saddleSpread * IN, g.saddleSpread, 1e-4, 'set out for this bridge’s string spacing');
  assert.equal(g.board.slots.length, 22); assert.equal(g.board.dots.length, 10); assert.deepEqual(warnings(d), []);
});

test('changing the fretboard changes the neck', () => {
  let d = changeBoard(guitar(), { scaleTreble: 24.75, numFrets: 24 });
  near(d.neck.scale, 24.75 * IN, 1e-6); assert.equal(d.neck.frets, 24); assert.equal(d.neck.preset, 'custom'); assert.equal(d.board.scaleBass, 24.75, 'a single scale has one length'); agree(d, 'scale and frets');
  const w = d.neck.nutWidth; d = changeBoard(d, { overhangBass: d.board.overhangBass + 0.05, overhangTreble: d.board.overhangTreble + 0.05 });
  near(d.neck.nutWidth, w + 0.1 * IN, 0.006, 'more margin, a wider neck'); agree(d, 'margins');
  d = changeBoard(d, { boardThickness: 0.2, nutThickness: 0.15, compBass: 0.12 });
  near(d.neck.back.board, 0.2 * IN, 1e-6); near(d.neck.nut.thickness, 0.15 * IN, 1e-6); near(d.compensation.bass, 0.12 * IN, 1e-6);
  d = changeBoard(d, { inlayStyle: 'blocks' }); assert.equal(derive(d).board.blocks.length, 10); assert.equal(derive(d).board.dots.length, 0);
});

test('changing the neck changes the fretboard', () => {
  let d = changeNeck(guitar(), 'frets', 24); assert.equal(d.board.numFrets, 24); agree(d, 'frets');
  d = changeNeck(d, 'scale', 24.75 * IN); near(d.board.scaleTreble, 24.75, 1e-6); agree(d, 'scale');
  const heel = d.neck.heelWidth; d = changeNeck(d, 'nutWidth', 1.75 * IN);
  assert.equal(d.neck.nutWidth, 1.75 * IN); near(d.neck.heelWidth, heel, 0.011, 'the heel keeps its width'); agree(d, 'nut width');
  d = changeNeck(d, 'heelWidth', 2.25 * IN); assert.equal(d.neck.heelWidth, 2.25 * IN); near(d.neck.nutWidth, 1.75 * IN, 0.011, 'the nut keeps its width'); agree(d, 'heel width');
  const g = derive(d); near(d.board.saddleSpread * IN, g.saddleSpread, 1e-4, 'the bridge’s spacing is never moved to suit the wood');
  d = changeNeck(d, 'boardPastHeel', 30); near(g.heelY - derive(d).boardEndY, 30, 0.02); agree(d, 'overhang');
  d = changeNeck(d, 'nutToHeel', d.neck.nutToHeel - 10); agree(d, 'a shorter neck'); assert.ok(d.neck.heelWidth < 2.25 * IN, 'the heel sits further up the taper');
  d = pickNeckStandard(d, 'fender21'); assert.equal(d.neck.preset, 'fender21'); assert.equal(d.board.numFrets, 21); agree(d, 'a neck standard');
  assert.deepEqual(warnings(d), []);
  // a neck change that has nothing to do with the fretboard leaves it alone
  assert.equal(changeNeck(d, 'pocketDepth', 14).board, d.board);
});

test('widths no fretboard could have are met as nearly as they can be, never with a margin below zero', () => {
  const p = fitWidths(cleanBoard({ ...DEFAULTS }), 1.2 * IN, 1.4 * IN, 470);
  assert.ok(p.overhangBass >= 0 && p.overhangTreble >= 0);
  const d = changeNeck(guitar(), 'heelWidth', 1.5 * IN); agree(d, 'held to what is possible'); assert.ok(d.neck.heelWidth > 1.5 * IN);
  const lean = fitWidths(cleanBoard({ ...DEFAULTS, overhangBass: 0.14, overhangTreble: 0.1 }), 42, 55, 470);
  near(lean.overhangBass - lean.overhangTreble, 0.04, 1e-5, 'uneven margins stay uneven'); near(widthsAt(lean, 470).at, 55, 1e-3); near(widthsAt(lean, 470).nut, 42, 1e-3);
});

test('two hundred random changes from either side never leave the neck and the fretboard apart', () => {
  let s = 7; const rnd = () => (s = (s * 16807) % 2147483647) / 2147483647, of = (a, b) => a + (b - a) * rnd();
  let d = guitar();
  for (let i = 0; i < 200; i++) {
    const pick = Math.floor(rnd() * 9);
    d = [
      () => changeNeck(d, 'nutWidth', of(40, 46)), () => changeNeck(d, 'heelWidth', of(54, 60)), () => changeNeck(d, 'scale', of(600, 690)), () => changeNeck(d, 'frets', Math.round(of(20, 24))),
      () => changeBoard(d, { nutSpread: of(1.3, 1.45) }), () => changeBoard(d, { overhangBass: of(0.08, 0.2), overhangTreble: of(0.08, 0.2) }), () => changeBoard(d, { zeroFret: rnd() > 0.5, nutMount: rnd() > 0.5 ? 'shelf' : 'flush' }),
      () => changeBoard(d, { bindingCompensate: rnd() > 0.5 }), () => changeNeck(d, 'boardPastHeel', of(2, 14)),
    ][pick]();
    agree(d, `change ${i} (${pick})`);
  }
});

test('a build file opens as a fretboard to go on changing, and saves again as the same file', () => {
  const d = openBuildFile(defaultDesign(), file('fretboard-default')).design;
  assert.ok(boardLive(d)); assert.deepEqual(JSON.parse(buildFile(d.board)), file('fretboard-default')); agree(d, 'opened');
  const m = openBuildFile(defaultDesign(), file('fretboard-metric-blocks')).design;
  assert.equal(m.board.units, 'mm'); assert.deepEqual(JSON.parse(buildFile(m.board)), file('fretboard-metric-blocks')); agree(m, 'opened, metric');
  // fanned and left-handed ones cannot go on a guitar here, and say so
  assert.equal(openBuildFile(guitar(), file('fretboard-fanned')).design.board, null); assert.match(whyNotOnGuitar(cleanBoard(file('fretboard-fanned').params)), /fanned-fret/);
  assert.match(whyNotOnGuitar(cleanBoard({ ...DEFAULTS, handed: 'left' })), /left-handed/); assert.match(whyNotOnGuitar(cleanBoard({ ...DEFAULTS, numStrings: 7 })), /7 strings/);
  assert.equal(whyNotOnGuitar(cleanBoard({ ...DEFAULTS })), null);
  // a file whose drawing is not what its settings give is kept as it was drawn
  const odd = file('fretboard-default'); for (const f of odd.geometry.frets) { f.left.y += 0.01; f.right.y += 0.01; }
  const kept = openBuildFile(defaultDesign(), odd);
  assert.equal(kept.design.board, null); assert.ok(kept.design.fretboard); assert.match(kept.message, /kept as the file drew it/);
});

test('settings are saved with the guitar and open again the same; rubbish is put right or left out', () => {
  const d = guitar(), again = normalizeDesign(JSON.parse(JSON.stringify(d)));
  assert.deepEqual(again.board, d.board); assert.deepEqual(again.fretboard, d.fretboard);
  assert.equal(normalizeDesign({ ...d, board: { scaleTreble: 'x' } }).board, null); assert.equal(cleanBoard(null), null);
  const p = cleanBoard({ scaleTreble: 25, numStrings: 6.4, numFrets: 900, handed: 'up', inlayDotDia: null, overhang: 0.2 });
  assert.equal(p.numStrings, 6); assert.equal(p.numFrets, 48); assert.equal(p.handed, 'right'); assert.equal(p.inlayDotDia, 0.25); assert.equal(p.overhangBass, 0.2);
  const gone = removeBoard(d); assert.equal(gone.board, null); assert.equal(gone.fretboard, null); assert.equal(gone.neck.nut.thickness, 0); assert.equal(gone.neck.heelWidth, d.neck.heelWidth);
});

test('units and starting fretboards follow the standalone page', () => {
  const p = cleanBoard({ ...DEFAULTS });
  assert.deepEqual(p, { ...DEFAULTS });
  const m = toUnits(p, 'mm'); assert.equal(m.scaleTreble, 647.7); assert.equal(m.tangWidth, 0.5842); assert.deepEqual(toUnits(m, 'in'), p);
  assert.equal(patchBoard(p, { numStrings: 7 }).stringSet, 'ele7-9-54'); assert.equal(patchBoard(p, { numStrings: 9 }).stringSet, 'none');
  assert.equal(PRESET_NAMES.length, 9); assert.equal(GUITAR_PRESETS.length, 4);
  const fan = patchBoard(m, presetPatch('Multiscale 25.5–27"', 'mm')); assert.equal(fan.scaleMode, 'multi'); assert.equal(fan.scaleBass, 685.8); assert.ok(computeDesign(fan).info.multiscale);
  assert.equal(buildFile(p), toBuildFile(p, computeDesign(p)));
});
