// The Black Chapel Studios logo as strokes to engrave on a template, at any width, in any of its three layouts.
import { BRAND } from '../assets/brand.js';

// Lines finer than this many mm close up when engraved, so the small lines of a small logo are left off. How wide the
// thinnest strokes of the "Studios" line and the last line are, in each drawing's own units:
const FINEST = 0.55, STROKE = { wide: 4.9, compact: 4.2, tall: 4.2 };
const loop = (l) => { const p = []; for (let i = 0; i < l.length; i += 2) p.push({ x: l[i], y: l[i + 1] }); return [...p, p[0]]; };
const parts = {};
function drawing(kind, small) {
  const key = kind + small;
  if (!parts[key]) {
    const b = BRAND[kind], loops = [...b.arch, ...b.name, ...(small ? [...b.studios, ...b.line] : [])].map(loop), all = loops.flat();
    const x0 = Math.min(...all.map((p) => p.x)), y0 = Math.min(...all.map((p) => p.y));
    parts[key] = { loops, x0, y0, w: Math.max(...all.map((p) => p.x)) - x0, h: Math.max(...all.map((p) => p.y)) - y0 };
  }
  return parts[key];
}

// kind: 'wide' (the arch beside the name), 'compact' (above it) or 'tall' (a large arch above it)
export function brandMark(kind, width) {
  const d = drawing(kind, (STROKE[kind] * width) / BRAND[kind].w >= FINEST), k = width / d.w;
  return { w: width, h: d.h * k, strokes: (x, y) => d.loops.map((l) => l.map((p) => ({ x: x + (p.x - d.x0) * k, y: y + (p.y - d.y0) * k }))) };
}
