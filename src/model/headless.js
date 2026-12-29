// A headless neck: no headstock. The fretboard ends just past the nut, the neck runs on level for a short way and is cut
// square, and a clamp screwed to that wood holds the strings, which are tuned at the bridge.
//
//   neck.headless = { on, stub, clampW, clampL }
//     stub      how much wood there is past the end of the fretboard
//     clampW/L  the string clamp's size, across and along the neck. 0 across: the usual size for this many strings
//
// While it is on the headstock is off, so everything that asks for a headstock finds none; `levelPast` (truss.js) adds the stub.
import { roundRect, translate } from '../core/poly.js';
import { STRING_CLAMP, HEADLESS_START } from '../data/headless.js';

const hold = (v, lo, hi, d) => (Number.isFinite(+v) && v !== null && v !== '' ? Math.max(lo, Math.min(hi, +v)) : d);
export const cleanHeadless = (raw) => { const r = raw && typeof raw === 'object' ? raw : {}, s = HEADLESS_START; return { on: !!r.on, stub: hold(r.stub, 5, 80, s.stub), clampW: hold(r.clampW, 0, 150, s.clampW), clampL: hold(r.clampL, 5, 60, s.clampL) }; };
export const isHeadless = (d) => !!(d && d.neck && d.neck.headless && d.neck.headless.on);
export const headlessStub = (nk) => (nk.headless && nk.headless.on ? cleanHeadless(nk.headless).stub : 0);

// The usual clamp for this many strings: a maker's sizes for six, seven and eight, and otherwise 6 mm for each string more or fewer.
export const clampFor = (n, bass = false) => (bass ? null : STRING_CLAMP.wide[n] || STRING_CLAMP.wide[6] + 6 * (n - 6));

// The clamp on the drawing: in the middle of the wood past the fretboard. Null with a headstock.
export function buildClamp(design, g) {
  if (!isHeadless(design)) return null;
  const h = cleanHeadless(design.neck.headless), from = g.nut.boardEnd, to = from + h.stub, l = Math.min(h.clampL, h.stub), y = (from + to) / 2;
  const w = h.clampW || clampFor(design.strings.count, design.kind === 'bass') || 2 * g.neckHalf(y);
  return { poly: translate(roundRect(w, l, 1.5), 0, y), y, w, l, high: STRING_CLAMP.high, from, to, wide: 2 * g.neckHalf(to), longer: h.clampL > h.stub + 0.01 };
}

// Room behind a headless bridge for fingers on its tuning knobs: how much body there is past its rear, unless a finger rout is cut there.
export function fingerRoom(g) {
  const k = g.bridge.knobs; if (!k) return null;
  const ends = []; // the body's end behind the bridge, at a few places across it
  for (const x of [-0.8, -0.4, 0.001, 0.4, 0.8].map((q) => q * k.half)) { let low = Infinity; g.outline.forEach((a, i) => { const b = g.outline[(i + 1) % g.outline.length]; if ((a.x - x) * (b.x - x) <= 0 && a.x !== b.x) low = Math.min(low, a.y + ((x - a.x) * (b.y - a.y)) / (b.x - a.x)); }); if (Number.isFinite(low)) ends.push(low); }
  const behind = ends.length ? k.rear - Math.min(...ends) : 0, over = ends.length ? Math.max(...ends) - k.rear : 0;
  return { behind, over, rout: k.rout };
}
