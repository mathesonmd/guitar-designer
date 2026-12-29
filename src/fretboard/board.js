// The fretboard as something to design here, by itself or as part of a guitar.
//
// A fretboard is its settings: the same named list the standalone Fretboard Designer keeps (`params` in its
// build file), in the unit named by `units`. engine.js, that program's own code, turns the settings into a
// drawing and into files. Nothing about frets, slots or inlays is worked out a second time here.
//
// On a guitar the settings live in `design.board`, and everything the rest of the app reads (the neck's
// scale, frets and width, the nut, the strings' spacing, `design.fretboard`) is worked out from them each
// time one changes: applyBoard. The other way round, a change to the neck is turned into the settings that
// give it: changeNeck. So there is one fretboard, whichever side it is changed from.
import { computeDesign, DEFAULTS, LENGTH_FIELDS, UNIT_PER_IN, STRING_SETS, PRESETS } from './engine.js';
import { cleanArt } from './inlays.js';
import { cleanEnd, endBuildFile } from './ends.js';
import { applyFretboardFile, fretboardFromFile } from '../model/fretboard.js';
import { applyNeckPreset, seatOnPocket } from '../model/design.js';
import { setStrings, spacingOf } from '../model/bass.js';
import { neckStandard } from '../data/necks.js';
import { NUT_START } from '../model/truss.js';

export const mmPer = (units) => 25.4 / UNIT_PER_IN[units];
const r6 = (v) => Math.round(v * 1e6) / 1e6;
const CHOICES = {
  units: ['in', 'mm', 'cm'], scaleMode: ['single', 'multi'], fretMethod: ['et', 'rule18', 'constant'], handed: ['right', 'left'],
  nutAdjustBy: ['outer', 'center', 'edge'], bridgeAdjustBy: ['outer', 'center', 'edge'], nutMount: ['flush', 'shelf'], slotEnds: ['radiused', 'square'],
  fretStyle: ['line', 'slot', 'wire'], bridge: ['none', 'strat6', 'strat2', 'tom', 'hardtail', 'custom'], inlayStyle: ['none', 'dots', 'blocks', 'trapezoids', 'custom'],
  inlayDotAlign: ['center', 'bass', 'treble', 'split'], cadAlign: ['match', 'legacy'], exportOrigin: ['nut', 'corner', 'design'], exportScope: ['board', 'full'],
};
const LIMITS = { numStrings: [1, 18], numFrets: [1, 48], neckJoinFret: [1, 48], perpDistance: [0, 1], scallopFrom: [1, 48], scallopTo: [1, 48], fretConstant: [2, 100] };
const POSITIVE = ['scaleTreble', 'scaleBass'];

// Settings from a file or from storage, with anything missing or not usable filled from the starting values
// (as the standalone page does), or null when there are none. A file with no scale mode has it read off its scales.
export function cleanBoard(raw) {
  if (!raw || typeof raw !== 'object' || !(raw.scaleTreble > 0)) return null;
  const units = CHOICES.units.includes(raw.units) ? raw.units : 'in', base = toUnits(DEFAULTS, units), p = { ...raw, units };
  for (const k of Object.keys(DEFAULTS)) {
    const v = raw[k], d = base[k];
    if (CHOICES[k]) p[k] = CHOICES[k].includes(v) ? v : d;
    else if (typeof d === 'number') p[k] = typeof v === 'number' && Number.isFinite(v) ? v : d;
    else if (typeof d === 'boolean') p[k] = typeof v === 'boolean' ? v : d;
    else p[k] = typeof v === 'string' ? v : d;
    if (LIMITS[k]) p[k] = Math.max(LIMITS[k][0], Math.min(LIMITS[k][1], p[k]));
  }
  for (const k of ['numStrings', 'numFrets']) p[k] = Math.round(p[k]);
  for (const k of POSITIVE) if (!(p[k] > 0)) p[k] = p.scaleTreble;
  // files from before the two edges had their own margins carry one for both
  if (typeof raw.overhang === 'number') for (const k of ['overhangBass', 'overhangTreble']) if (typeof raw[k] !== 'number') p[k] = raw.overhang;
  if (!CHOICES.scaleMode.includes(raw.scaleMode)) p.scaleMode = Math.abs(p.scaleBass - p.scaleTreble) > 1e-6 ? 'multi' : 'single';
  // the settings of this app's own inlays (inlays.js) are there only when used, so other files stay as the standalone page writes them
  if (raw.inlayTrapFlip === true) p.inlayTrapFlip = true; else delete p.inlayTrapFlip;
  const art = cleanArt(raw.inlayArt); if (art) p.inlayArt = art; else delete p.inlayArt;
  return cleanEnd(raw, p);
}

// The same settings in another unit, rounded as the standalone page rounds them.
export function toUnits(p, units) {
  if (p.units === units) return p;
  const f = UNIT_PER_IN[units] / UNIT_PER_IN[p.units], n = { ...p, units };
  for (const k of LENGTH_FIELDS) if (typeof n[k] === 'number') n[k] = Math.round(n[k] * f * 1e4) / 1e4;
  if (typeof n.endSize === 'number') n.endSize = Math.round(n.endSize * f * 1e4) / 1e4;
  return n;
}

// Settings with some of them changed, and what has to follow: a single scale has one length, and the string
// set has to be one for this many strings.
export function patchBoard(p, patch) {
  const n = { ...p, ...patch };
  if (n.scaleMode === 'single') n.scaleBass = n.scaleTreble;
  if (patch.numStrings !== undefined && n.stringSet !== 'none' && n.stringSet !== 'custom') {
    const list = STRING_SETS[n.numStrings] || [];
    if (!list.some((e) => e[0] === n.stringSet)) n.stringSet = list.length ? list[0][0] : 'none';
  }
  return n;
}

// One of the standalone page's starting fretboards, as a change to these settings.
export function presetPatch(name, units) {
  const q = PRESETS[name], f = UNIT_PER_IN[units], out = { ...q };
  for (const k of LENGTH_FIELDS) if (typeof out[k] === 'number' && f !== 1) out[k] = Math.round(out[k] * f * 1e4) / 1e4;
  return { ...out, scaleMode: Math.abs(q.scaleBass - q.scaleTreble) > 1e-6 ? 'multi' : 'single' };
}
export const PRESET_NAMES = Object.keys(PRESETS);
// ... of which these can go on a guitar here: six strings, one scale
export const GUITAR_PRESETS = PRESET_NAMES.filter((k) => PRESETS[k].numStrings === 6 && PRESETS[k].scaleBass === PRESETS[k].scaleTreble);

export const buildFile = (p) => endBuildFile(p);
// Why this fretboard cannot go on the guitar or bass being designed, or null when it can.
export function whyNotOnGuitar(p, d = null) {
  const bass = !!d && d.kind === 'bass', count = d ? d.strings.count : 6;
  if (p.numStrings !== count) return bass ? `It has ${p.numStrings} strings, and this bass has ${count}.` : d ? `It has ${p.numStrings} strings, and this guitar has ${count}.` : `It has ${p.numStrings} strings, and a new guitar has six.`;
  return fretboardFromFile({ units: p.units, params: p, geometry: JSON.parse(buildFile(p)).geometry }).why || null;
}

// The finished widths (binding included) at the nut line and at a distance from it, in millimeters.
export function widthsAt(p, distance) {
  const d = computeDesign(p), k = mmPer(p.units), [TL, TR, BR, BL] = d.outline, y0 = d.midline.nut.y;
  const wide = (y) => { const t = (y - TL.y) / (BL.y - TL.y); return TR.x + (BR.x - TR.x) * t - (TL.x + (BL.x - TL.x) * t); };
  const bind = p.bindingCompensate ? 2 * Math.max(0, p.bindingWidth) : 0;
  return { nut: (wide(y0) + bind) * k, at: (wide(y0 + distance / k) + bind) * k, toSaddle: (d.midline.saddle.y - y0) * k, lastFret: d.frets.length ? ((d.frets[d.frets.length - 1].left.y + d.frets[d.frets.length - 1].right.y) / 2 - y0) * k : 0 };
}

// The settings that make the fretboard `nut` wide at the nut and `heel` wide at `distance` from it. The
// strings' spacing at the bridge belongs to the bridge and stays; what gives is the margin beside the outer
// strings and their spacing at the nut. Any difference between the two margins is kept. When the widths ask
// for less than no margin, the margin stops at zero and the fretboard comes out as near as it can.
export function fitWidths(p, nut, heel, distance) {
  const k = mmPer(p.units), lean = (p.overhangBass - p.overhangTreble) / 2;
  let q = p;
  for (let i = 0; i < 5; i++) {
    const t = distance / widthsAt(q, distance).toSaddle, saddle = nut + (heel - nut) / t;
    const margin = Math.max(Math.abs(lean), (saddle / k - q.saddleSpread) / 2);
    q = { ...q, overhangBass: r6(margin + lean), overhangTreble: r6(margin - lean), nutSpread: r6(Math.max(0.1, nut / k - 2 * margin)) };
  }
  return q;
}

/* ---- on a guitar ---- */
export const boardLive = (d) => !!(d.board && d.fretboard);
const SAME = 0.01; // mm: a width worked out from the fretboard this near the one it was asked for is that width

// The guitar with this fretboard on it.
export function applyBoard(d, p) {
  const res = applyFretboardFile(d, JSON.parse(buildFile(p)));
  if (!res.board) return d;
  const neck = { ...res.design.neck };
  for (const k of ['scale', 'nutWidth', 'heelWidth', 'boardPastHeel']) if (Math.abs(neck[k] - d.neck[k]) < SAME) neck[k] = d.neck[k];
  if (neck.scale === d.neck.scale) neck.nutToHeel = d.neck.nutToHeel;
  // a neck standard stays named while the fretboard still has its numbers
  if (['scale', 'frets', 'nutWidth', 'heelWidth', 'boardPastHeel'].every((k) => neck[k] === d.neck[k])) neck.preset = d.neck.preset;
  return { ...res.design, neck, outline: seatOnPocket(d.outline, neck), board: p };
}
export const changeBoard = (d, patch) => applyBoard(d, patchBoard(d.board, patch));

// A fretboard for the neck this guitar already has: its scale, frets, widths and overhang, and the bridge's
// string spacing. Everything else is the standalone page's starting values. The neck and its pocket stay put.
export function boardForNeck(d, saddleSpread) {
  const nk = d.neck, start = toUnits(DEFAULTS, d.units === 'mm' ? 'mm' : 'in'), k = mmPer(start.units), mm = (v) => r6(v / k);
  const p = {
    ...start, scaleTreble: mm(nk.scale), scaleBass: mm(nk.scale), numFrets: nk.frets, saddleSpread: saddleSpread > 0 ? mm(saddleSpread) : start.saddleSpread,
    compTreble: mm(d.compensation.treble), compBass: mm(d.compensation.bass), boardThickness: nk.back.board > 0 ? mm(nk.back.board) : start.boardThickness,
    nutThickness: nk.nut.thickness > 0 ? mm(nk.nut.thickness) : start.nutThickness,
  };
  if (d.kind === 'bass') { // (the standalone page's own bass: wider slots, and a flatter face)
    const q = presetPatch('Bass 34" (4)', start.units);
    Object.assign(p, { numStrings: d.strings.count, tangWidth: q.tangWidth, radiusNut: q.radiusNut, radiusTail: q.radiusTail }, d.strings.count === 4 ? {} : { stringSet: 'none' });
    if (!(STRING_SETS[p.numStrings] || []).some((e) => e[0] === p.stringSet)) p.stringSet = 'none';
  }
  else if (d.strings.count !== 6) {
    p.numStrings = d.strings.count;
    if (!(STRING_SETS[p.numStrings] || []).some((e) => e[0] === p.stringSet)) p.stringSet = 'none';
  }
  return endAt(fitWidths(p, nk.nutWidth, nk.heelWidth, nk.nutToHeel), nk.nutToHeel + nk.boardPastHeel);
}
const endAt = (p, distance) => ({ ...p, spaceAfterLast: r6(Math.max(0, distance - widthsAt(p, 0).lastFret) / mmPer(p.units)) });

// A neck number changed while the guitar has a fretboard of its own: the fretboard is changed to give it.
export function changeNeck(d, key, value) {
  const std = (neckStandard(d.neck.preset) || neckStandard('custom')).values || {};
  const mark = { ...d.neck, [key]: value, preset: key !== 'frets' && std[key] !== undefined && Math.abs(std[key] - value) > 1e-6 ? 'custom' : d.neck.preset };
  if (!boardLive(d)) return { ...d, neck: mark, outline: key === 'frets' || key === 'scale' ? seatOnPocket(d.outline, mark) : d.outline };
  const set = (nk) => ({ ...d, neck: nk, outline: seatOnPocket(d.outline, nk) });
  const p = d.board, k = mmPer(p.units), nk = d.neck;
  if (key === 'scale') return changeBoard(d, { scaleTreble: r6(value / k) });
  if (key === 'frets') return changeBoard(d, { numFrets: Math.round(value) });
  if (key === 'nutWidth') return applyBoard(set(mark), fitWidths(p, value, nk.heelWidth, nk.nutToHeel));
  if (key === 'heelWidth') return applyBoard(set(mark), fitWidths(p, nk.nutWidth, value, nk.nutToHeel));
  if (key === 'boardPastHeel') return applyBoard(set(mark), endAt(p, nk.nutToHeel + value));
  return key === 'nutToHeel' ? applyBoard(set(mark), p) : set(mark);
}
export function pickNeckStandard(d, key) {
  const neck = applyNeckPreset(d.neck, key), next = { ...d, neck, outline: seatOnPocket(d.outline, neck) };
  if (!boardLive(d) || key === 'custom') return next;
  const mm = (v) => r6(v / mmPer(d.board.units));
  const p = patchBoard(d.board, { scaleTreble: mm(neck.scale), numFrets: neck.frets });
  return applyBoard(next, endAt(fitWidths(p, neck.nutWidth, neck.heelWidth, neck.nutToHeel), neck.nutToHeel + neck.boardPastHeel));
}
// Another number of strings, the fretboard along with the rest.
export function changeStrings(d, count) {
  const next = setStrings(d, count), nk = next.neck;
  if (next === d || !boardLive(d)) return next;
  const p = patchBoard(d.board, { numStrings: next.strings.count, saddleSpread: r6((spacingOf(next) * (next.strings.count - 1)) / mmPer(d.board.units)) });
  return applyBoard(next, endAt(fitWidths(p, nk.nutWidth, nk.heelWidth, nk.nutToHeel), nk.nutToHeel + nk.boardPastHeel));
}
export const removeBoard = (d) => ({ ...d, board: null, fretboard: null, neck: { ...d.neck, nut: { ...NUT_START } } });

// Opening a build file on a guitar. Its settings become this guitar's fretboard, to go on changing here. If
// what they give is not what the file has drawn in it (a file another version wrote), the file's own drawing
// is used as it stands instead, and cannot be changed here.
export function openBuildFile(d, j, fmt) {
  const res = applyFretboardFile(d, j, fmt), p = cleanBoard({ ...j.params, units: j.units || (j.params || {}).units });
  const next = { ...res, design: { ...res.design, board: null } };
  if (!res.board || !p) return next;
  const live = applyBoard(d, p), a = res.design.fretboard, b = live.fretboard;
  const same = !!b && a.fretLines.length === b.fretLines.length && [[a.outline, b.outline], ...a.fretLines.map((f, i) => [f, b.fretLines[i]])].every(([x, y]) => x.every((v, i) => Math.abs(v - y[i]) < 0.02));
  return same ? { ...res, design: live } : { ...next, message: `${res.message} Its settings give a slightly different fretboard here, so it is kept as the file drew it and cannot be changed here.` };
}
