// The fretboard, as a Black Chapel Fretboard Designer build file describes it.
//
// What it is, plainly:
//   - Nothing about the fretboard's frets, slots or inlays is worked out here. The Fretboard Designer has
//     already placed every one of them and written them into its build file; this reads them and puts
//     them on the guitar, so what is drawn is what that file will cut.
//   - The file is kept inside the design (`design.fretboard`), in millimeters, measured from the nut:
//     `x` across (0 on the centerline, + toward the treble side) and `s` along the neck from the nut
//     line toward the bridge. Points are stored as short lists of numbers to keep the design file small.
//   - It is used only while it still fits the guitar: same scale length, same number of frets. Change
//     either here and the file is set aside (and said so) until a new one is loaded.
//   - A fanned-fret (two scale) file and a left-handed file are refused: neither is built here yet.
//
// The Fretboard Designer measures the scale along the outer strings, which lean a little, so its frets
// sit a few hundredths of a millimeter nearer the nut than "scale x ratio" along the centerline gives
// (0.04 mm at the 22nd fret of a 25.5 in scale). The file's own positions are the ones drawn.
import { fretDistance } from '../core/fret.js';
import { nutFromFretboardFile } from './truss.js';
import { seatOnPocket } from './design.js';

const r4 = (v) => Math.round(v * 1e4) / 1e4;
const ok = (v) => typeof v === 'number' && Number.isFinite(v);
const pt = (q) => q && ok(q.x) && ok(q.y);
export const unitsPerFile = (j) => (j.units === 'mm' ? 1 : j.units === 'cm' ? 10 : 25.4);
const METHOD_WORDS = { et: 'equal temperament', rule18: 'the Rule of 18', constant: 'a divide-by constant' };
export const INLAY_WORDS = { none: 'no inlays', dots: 'dots', blocks: 'blocks', trapezoids: 'trapezoids', custom: 'your own shapes' };

// Reads a build file. Returns { board } or { why } (a plain sentence saying why its drawing cannot be used).
export function fretboardFromFile(j) {
  const p = j && j.params, G = j && j.geometry;
  if (!p) return { why: 'The file has no settings in it.' };
  if (p.scaleMode !== 'single' && Math.abs(p.scaleBass - p.scaleTreble) > 1e-6) return { why: 'It is a fanned-fret (two scale) fretboard, which is not built here yet.' };
  if (p.handed === 'left') return { why: 'It is a left-handed fretboard, and left-handed bodies are not built here yet.' };
  if (!G) return { why: 'The file holds settings only, with no drawing of the frets.' };
  const k = unitsPerFile(j);
  const mid = G.midline;
  if (!mid || !pt(mid.nut) || !pt(mid.saddle) || !Array.isArray(G.outline) || G.outline.length !== 4 || !G.outline.every(pt) || !Array.isArray(G.frets) || !G.frets.length || G.frets.length > 60) return { why: 'The drawing in the file is incomplete.' };
  // along the neck: from the middle of the nut toward the middle of the saddles; across: toward the treble side
  const ax = mid.saddle.x - mid.nut.x, ay = mid.saddle.y - mid.nut.y, al = Math.hypot(ax, ay);
  if (!(al > 1e-6)) return { why: 'The drawing in the file is incomplete.' };
  const ux = ax / al, uy = ay / al;
  let cx = uy, cy = -ux;
  const tre = Array.isArray(G.strings) && G.strings[0] && pt(G.strings[0].nut) ? G.strings[0].nut : null;
  if (tre && (tre.x - mid.nut.x) * cx + (tre.y - mid.nut.y) * cy < 0) { cx = -cx; cy = -cy; }
  const X = (q) => r4(((q.x - mid.nut.x) * cx + (q.y - mid.nut.y) * cy) * k), S = (q) => r4(((q.x - mid.nut.x) * ux + (q.y - mid.nut.y) * uy) * k);
  const flat = (list) => list.flatMap((q) => [X(q), S(q)]);
  const frets = [];
  for (const f of G.frets) { if (!f || !pt(f.left) || !pt(f.right) || !ok(f.n)) return { why: 'The drawing in the file is incomplete.' }; const a = [X(f.left), S(f.left)], b = [X(f.right), S(f.right)]; frets.push(a[0] <= b[0] ? [f.n, ...a, ...b] : [f.n, ...b, ...a]); }
  const slots = (Array.isArray(G.slots) ? G.slots : []).filter((s) => s && Array.isArray(s.outline) && s.outline.length === 4 && s.outline.every(pt)).map((s) => [s.n, ...flat(s.outline)]);
  const face = G.inlays && Array.isArray(G.inlays.face) ? G.inlays.face : [], side = G.inlays && Array.isArray(G.inlays.side) ? G.inlays.side : [];
  const num = (v) => (ok(Number(v)) ? Number(v) : 0);
  const lines = p.fretStyle === 'line';
  const count = Math.round(num(p.numFrets));
  return {
    board: {
      scale: r4(num(p.scaleTreble) * k), frets: count, zeroFret: !!p.zeroFret, fretless: !!p.fretless, lines,
      method: METHOD_WORDS[p.fretMethod] ? p.fretMethod : 'et',
      slotWidth: r4((p.fretStyle === 'wire' ? num(p.fretWireWidth) || num(p.tangWidth) : num(p.tangWidth)) * k),
      blind: !!p.blindSlots, relief: p.blindSlots ? r4(num(p.slotRelief) * k) : 0,
      radiusNut: r4(num(p.radiusNut) * k), radiusTail: r4(num(p.radiusTail) * k), thickness: r4(num(p.boardThickness) * k),
      binding: p.bindingCompensate ? r4(Math.max(0, num(p.bindingWidth)) * k) : 0,
      bindingMaterial: typeof p.bindingMaterial === 'string' ? p.bindingMaterial : 'cream',
      nutSpread: r4(num(p.nutSpread) * k), saddleSpread: r4(num(p.saddleSpread) * k), strings: Math.max(1, Math.round(num(p.numStrings)) || 6),
      outline: flat(G.outline), ...(G.end && Array.isArray(G.end.wood) && G.end.wood.length > 1 && G.end.wood.every(pt) && Array.isArray(G.end.binding) && G.end.binding.every((r) => Array.isArray(r) && r.every(pt)) ? { end: { wood: flat(G.end.wood), binding: G.end.binding.map(flat) } } : {}), fretLines: frets, slots,
      inlayStyle: INLAY_WORDS[p.inlayStyle] ? p.inlayStyle : 'none',
      dots: face.filter((s) => s && s.type === 'dot' && pt(s) && ok(s.r)).map((s) => [X(s), S(s), r4(s.r * k)]),
      blocks: face.filter((s) => s && s.type === 'poly' && Array.isArray(s.pts) && s.pts.length >= 3 && s.pts.every(pt)).map((s) => flat(s.pts)),
      sideDots: side.filter((s) => pt(s) && ok(s.r)).map((s) => [X(s), S(s), r4(s.r * k)]),
    },
  };
}

// A stored fretboard, checked: anything that is not the shape written above comes back as null.
export function cleanFretboard(raw) {
  if (!raw || typeof raw !== 'object') return null;
  const nums = (a, n) => Array.isArray(a) && (n === undefined || a.length === n) && a.every(ok);
  if (!ok(raw.scale) || !ok(raw.frets) || !nums(raw.outline, 8) || !Array.isArray(raw.fretLines) || !raw.fretLines.length || !raw.fretLines.every((f) => nums(f, 5))) return null;
  const list = (a, test) => (Array.isArray(a) ? a.filter(test) : []);
  const n0 = (v) => (ok(v) ? v : 0);
  return {
    scale: raw.scale, frets: Math.round(raw.frets), zeroFret: !!raw.zeroFret, fretless: !!raw.fretless, lines: !!raw.lines,
    method: METHOD_WORDS[raw.method] ? raw.method : 'et', slotWidth: n0(raw.slotWidth), blind: !!raw.blind, relief: n0(raw.relief),
    radiusNut: n0(raw.radiusNut), radiusTail: n0(raw.radiusTail), thickness: n0(raw.thickness), binding: Math.max(0, n0(raw.binding)),
    bindingMaterial: typeof raw.bindingMaterial === 'string' ? raw.bindingMaterial : 'cream',
    nutSpread: n0(raw.nutSpread), saddleSpread: n0(raw.saddleSpread), strings: Math.max(1, Math.round(n0(raw.strings)) || 6),
    outline: raw.outline.slice(), ...(raw.end && nums(raw.end.wood) && raw.end.wood.length > 3 && raw.end.wood.length % 2 === 0 && Array.isArray(raw.end.binding) && raw.end.binding.every((r) => nums(r) && r.length % 2 === 0) ? { end: { wood: raw.end.wood.slice(), binding: raw.end.binding.map((r) => r.slice()) } } : {}), fretLines: raw.fretLines.map((f) => f.slice()), slots: list(raw.slots, (s) => nums(s, 9)),
    inlayStyle: INLAY_WORDS[raw.inlayStyle] ? raw.inlayStyle : 'none',
    dots: list(raw.dots, (s) => nums(s, 3)), blocks: list(raw.blocks, (s) => nums(s) && s.length >= 6 && s.length % 2 === 0), sideDots: list(raw.sideDots, (s) => nums(s, 3)),
  };
}

// Is the stored fretboard the one this guitar is drawn with? Only while scale and fret count still match.
export function fretboardInUse(design) {
  const b = design.fretboard, nk = design.neck;
  return !!b && Math.abs(b.scale - nk.scale) < 0.01 && b.frets === nk.frets;
}
export const methodWords = (m) => METHOD_WORDS[m] || METHOD_WORDS.et;

// Half the width of the wood at a distance s from the nut line: the file's two edges, carried on as
// straight lines past either end.
function halfWidths(b) {
  const [x0, s0, x1, s1, x2, s2, x3, s3] = b.outline; // nut-end bass, nut-end treble, tail treble, tail bass
  const at = (xa, sa, xb, sb, s) => xa + ((xb - xa) * (s - sa)) / (sb - sa || 1);
  return { left: (s) => at(x0, s0, x3, s3, s), right: (s) => at(x1, s1, x2, s2, s), headS: Math.min(s0, s1), tailS: Math.max(s2, s3) };
}

// The stored fretboard placed on the guitar. `g` needs nutY and heelY. Returns null when the design has
// no fretboard file, { usable: false, why } when it no longer fits, and otherwise the drawing:
//   face        the fretboard from the nut line to its tail, as a polygon
//   frets       [{ n, y, half, x0, x1 }] (half: half the fret's length, for drawings that center it)
//   slots       polygons, one per fret slot (empty for a fretless board, or one marked with lines only)
//   dots        [{ x, y, r }], blocks: polygons; sideDots: how many, since they are in the board's edge
//   bindings    the binding strips, one along each edge of the wood, as polygons (none when it has no binding)
//   tailY       where the fretboard ends, toward the bridge
//   woodHalf(y), half(y)   half the width of the wood, and of the finished board with its binding
//   widthNut, widthHeel    finished width at the nut line and at the end of the heel
//   fretOff     the largest distance between a fret in the file and the same fret placed by equal
//               temperament along the centerline
export function buildFretboard(design, g) {
  const b = design.fretboard, nk = design.neck;
  if (!b) return null;
  if (!fretboardInUse(design)) {
    const what = [Math.abs(b.scale - nk.scale) >= 0.01 ? 'scale length' : null, b.frets !== nk.frets ? 'number of frets' : null].filter(Boolean).join(' and ');
    return { usable: false, why: what, scale: b.scale, count: b.frets };
  }
  const { left, right, headS, tailS } = halfWidths(b);
  const Y = (s) => g.nutY - s, P = (x, s) => ({ x, y: Y(s) });
  const poly = (a) => { const out = []; for (let i = 0; i + 1 < a.length; i += 2) out.push(P(a[i], a[i + 1])); return out; };
  const frets = b.fretLines.map(([n, x0, s0, x1, s1]) => ({ n, y: Y((s0 + s1) / 2), half: (x1 - x0) / 2, x0, x1, s: (s0 + s1) / 2 }));
  const woodHalf = (y) => (right(g.nutY - y) - left(g.nutY - y)) / 2, half = (y) => woodHalf(y) + b.binding;
  let fretOff = 0;
  if (b.method === 'et') for (const f of frets) fretOff = Math.max(fretOff, Math.abs(f.s - fretDistance(b.scale, f.n)));
  const shown = !b.fretless && !b.lines;
  // an end that is not simply square (fretboard/ends.js): its line across, and the binding, which starts here at the nut line
  const pairs = (a) => a.reduce((out, v, i) => (i % 2 ? out : [...out, [v, a[i + 1]]]), []), tail = b.end ? pairs(b.end.wood) : null;
  const fromNut = ([x, s]) => { if (s > 0.5) return P(x, s); const e = Math.abs(x - left(s)) < Math.abs(x - right(s)) ? left : right; return P(x + e(0) - e(s), 0); };
  const spread = (list) => (list.length > 1 && list[0][0] > list[list.length - 1][0] ? list : list.slice().reverse()); // from the treble side to the bass side
  return {
    usable: true, stored: b,
    face: [P(left(0), 0), P(right(0), 0), ...(tail ? spread(tail).map(([x, s]) => P(x, s)) : [P(right(tailS), tailS), P(left(tailS), tailS)])],
    outline: poly(b.outline), frets,
    bindings: b.end && b.binding > 0 ? b.end.binding.map((r) => pairs(r).map(fromNut)) : b.binding > 0 ? [[left, -b.binding], [right, b.binding]].map(([e, w]) => [P(e(0), 0), P(e(0) + w, 0), P(e(tailS) + w, tailS), P(e(tailS), tailS)]) : [],
    slots: shown ? b.slots.map((s) => poly(s.slice(1))) : [],
    dots: b.dots.map(([x, s, r]) => ({ x, y: Y(s), r })), blocks: b.blocks.map(poly), sideDots: b.sideDots.length,
    tailY: Y(tailS), tailS, headS, woodHalf, half,
    widthNut: 2 * half(g.nutY), widthHeel: 2 * half(g.heelY), center: (y) => (right(g.nutY - y) + left(g.nutY - y)) / 2,
    fretOff, lastFretS: frets.length ? frets[frets.length - 1].s : 0,
  };
}

// Loading a build file into a design. Returns { design, message, board: true | false }.
// With the file's drawing: the fretboard is stored, and because the neck pocket is a direct cutout of the
// fretboard (the owner's rule), the neck takes the fretboard's width at the nut and at the end of the heel.
// The heel is kept the same distance from the bridge, as before.
export function applyFretboardFile(d, j, fmt = (mm) => `${mm.toFixed(2)} mm`) {
  const k = unitsPerFile(j), p = j.params;
  const multi = p.scaleMode !== 'single' && Math.abs(p.scaleBass - p.scaleTreble) > 1e-6;
  const scale = p.scaleTreble * k, nutToHeel = d.neck.nutToHeel + (scale - d.neck.scale);
  const nut = nutFromFretboardFile(p, k);
  let neck = { ...d.neck, nut, preset: 'custom', scale, frets: Math.round(p.numFrets), nutWidth: (p.nutSpread + p.overhangBass + p.overhangTreble) * k, nutToHeel };
  const base = { ...d, strings: { ...d.strings, nutSpread: p.nutSpread * k }, compensation: { treble: p.compTreble * k, bass: p.compBass * k } };
  const read = fretboardFromFile(j);
  if (!read.board) {
    const plain = multi ? 'Loaded the treble-side scale. Fanned-fret necks are not supported here yet.'
      : `Scale, frets, nut and compensation loaded${nut.thickness > 0 ? ', and the nut is drawn at its thickness' : ''}. The heel was kept the same distance from the bridge: check “Nut to end of heel” against your neck.`;
    return { design: { ...base, neck, fretboard: null }, board: false, message: multi || !j.geometry ? plain : `${plain} The fretboard itself was not drawn: ${read.why}` };
  }
  const b = read.board, { left, right, tailS } = halfWidths(b);
  const width = (s) => right(s) - left(s) + 2 * b.binding;
  neck = { ...neck, nutWidth: width(0), heelWidth: width(nutToHeel), boardPastHeel: Math.max(0, tailS - nutToHeel) };
  if (b.thickness > 0 && neck.back) neck = { ...neck, back: { ...neck.back, board: b.thickness } };
  const wider = Math.abs(neck.heelWidth - d.neck.heelWidth) > 0.05;
  return {
    design: { ...base, neck, fretboard: b, outline: seatOnPocket(d.outline, neck) }, board: true,
    message: `Fretboard loaded: its frets, ${b.fretless ? '' : 'slots, '}inlays and nut are drawn as the file has them. The neck now has the fretboard’s width, ${fmt(neck.nutWidth)} at the nut and ${fmt(neck.heelWidth)} at the end of the heel${wider ? ` (the heel was ${fmt(d.neck.heelWidth)})` : ''}, and the pocket follows it. The heel was kept the same distance from the bridge.`,
  };
}
