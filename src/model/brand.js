// The Black Chapel Studios logo as strokes to engrave on a template, at any width.
import { BRAND } from '../assets/brand.js';
import { textStrokes, textWidth } from '../core/text.js';

const LOOPS = BRAND.loops.map((l) => { const p = []; for (let i = 0; i < l.length; i += 2) p.push({ x: l[i], y: l[i + 1] }); p.push(p[0]); return p; });
const ARCH = LOOPS.filter((l) => l.every((p) => p.x < 70)), NAME = LOOPS.filter((l) => !ARCH.includes(l));
const right = Math.max(...ARCH.flat().map((p) => p.x));

// kinds: the whole logo; without its last line, which is too small to engrave below about 90 mm wide; the arch alone,
// with the web address under it
export function brandMark(width) {
  if (width >= 55) return { w: width, h: (width * BRAND.h) / BRAND.w, strokes: (x, y) => scaled(width >= 90 ? LOOPS : [...ARCH, ...NAME.filter((l) => l.some((p) => p.y > 23))], width / BRAND.w, x, y) };
  const k = width / right, t = Math.min(4, (3 * width) / textWidth('BLACK CHAPEL', 3));
  return { w: width, h: BRAND.h * k + 1.6 * t, strokes: (x, y) => [...scaled(ARCH, k, x, y + 1.6 * t), ...textStrokes('BLACK CHAPEL', x + width / 2, y, t, 0, 'center')] };
}
const scaled = (loops, k, x, y) => loops.map((l) => l.map((p) => ({ x: x + p.x * k, y: y + p.y * k })));
