// The words on the templates as the builder wants them. `tooling.text` holds:
//   edits: { [sheet]: { [key]: words } }   words put in place of the app's own; '' leaves that line off
//   added: [{ id, sheet, text, x, y, size, angle }]   lines of the builder's own, centered on (x, y) of that sheet
// A key holds the line's own original words, so when a depth or a size changes, a line that was typed over it no longer
// matches and the right number is engraved again: an edit can never leave an old depth on a template.
// The logo is not text and has no key: nothing here can move it, change it or take it off.
import { textStrokes, textWidth } from '../core/text.js';

export const TEXT_SIZE = { start: 4.5, min: 2, max: 40 }; // lettering height, mm (the labels' own height to start)
const str = (v, n) => String(v).replace(/[^\x20-\x7e\n]/g, (c) => SAME[c] || '').slice(0, n); // the engraving font has plain letters only
const SAME = { '\u2019': "'", '\u2018': "'", '\u201c': '"', '\u201d': '"', '\u2013': '-', '\u2014': '-', '\u00d7': 'x', '\t': ' ' };
const lim = (v, d, lo, hi) => (Number.isFinite(v) ? Math.max(lo, Math.min(hi, v)) : d);

export function cleanSheetText(raw) {
  const r = raw && typeof raw === 'object' ? raw : {}, edits = {};
  for (const [sheet, list] of Object.entries(r.edits && typeof r.edits === 'object' ? r.edits : {})) {
    const own = Object.fromEntries(Object.entries(list && typeof list === 'object' ? list : {}).filter(([, v]) => typeof v === 'string').map(([k, v]) => [k, str(v, 200).replace(/\n/g, ' ')]));
    if (Object.keys(own).length) edits[sheet] = own;
  }
  const added = (Array.isArray(r.added) ? r.added : []).filter((t) => t && t.id && t.sheet && typeof t.text === 'string' && Number.isFinite(t.x) && Number.isFinite(t.y))
    .map((t) => ({ id: String(t.id), sheet: String(t.sheet), text: str(t.text, 400), x: t.x, y: t.y, size: lim(t.size, TEXT_SIZE.start, TEXT_SIZE.min, TEXT_SIZE.max), angle: lim(t.angle, 0, -180, 180) }));
  return { edits, added };
}

// Puts a builder's own words in place of one line, or (words null) gives the line its original words back.
export function setWords(tooling, sheet, key, words) {
  const t = cleanSheetText(tooling.text), own = { ...(t.edits[sheet] || {}) };
  if (words === null || words === key.slice(key.indexOf('\n') + 1)) delete own[key]; else own[key] = str(words, 200).replace(/\n/g, ' ').trim();
  return { ...tooling, text: { ...t, edits: { ...t.edits, [sheet]: own } } };
}

// The lines of one label or title block with any edits in them. `mark` tells two alike apart.
export function wordsOf(tooling, sheet, mark, lines) {
  const own = ((tooling.text || {}).edits || {})[sheet] || {};
  return lines.map((line) => { const key = `${mark}\n${line}`; return { key, was: line, text: own[key] === undefined ? line : own[key] }; });
}

// A line of the builder's own as strokes, and the box it takes up.
export function addedText(t) {
  const a = (t.angle * Math.PI) / 180, c = Math.cos(a), s = Math.sin(a), lines = t.text.split('\n'), step = t.size * 1.5, h = (lines.length - 1) * step + t.size;
  const turn = (p) => ({ x: t.x + p.x * c - p.y * s, y: t.y + p.x * s + p.y * c });
  const strokes = lines.flatMap((l, i) => textStrokes(l, 0, h / 2 - t.size - i * step, t.size, 0, 'center')).map((q) => q.map(turn));
  const w = Math.max(4, ...lines.map((l) => textWidth(l, t.size))) / 2 + 1, y = h / 2 + t.size * 0.35; // (room below for g and y)
  const corners = [[-w, -y], [w, -y], [w, y], [-w, y]].map(([px, py]) => turn({ x: px, y: py }));
  return { strokes, corners, box: { x0: Math.min(...corners.map((p) => p.x)), y0: Math.min(...corners.map((p) => p.y)), x1: Math.max(...corners.map((p) => p.x)), y1: Math.max(...corners.map((p) => p.y)) } };
}
