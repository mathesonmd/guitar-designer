// Tuner holes: where they sit on the headstock, and the line each string takes to its post.
//
// Lined up with the strings (the owner's rule for six in a line, 23 December 2026): "The post of the tuner
// should align on its treble side with each string's line so the strings stay in a straight line from the
// bridge, across the nut, to the treble side of post where they'd wrap around counter-clockwise." So with the
// tuners along the bass side, a post's center sits its own radius to the bass side of its string's line. With
// them along the treble side the tuners are flipped over and it is all mirrored: the string runs to the bass
// side of the post and winds the other way.
//
// The string nearest the tuners' side goes to the first post, the one closest to the nut, so that every
// other string passes that post on its open side.
//
//   { x, v }  the hole's center: x across, v along the headstock's face from the nut line
//   string    which string winds on it (0 = the bass-most)
//   touch     where that string meets the post: { x, v }
//   bend      degrees the string turns, seen from the front, at the nut (0 when the post is lined up)
//   gap       wood left between the hole and the nearest place on the headstock's edge (negative: it breaks out)
import { distToPoly, pointInPoly } from '../core/poly.js';

const num = (v, lo, hi, d) => (Number.isFinite(+v) && v !== null && v !== '' ? Math.max(lo, Math.min(hi, +v)) : d);
export const tunersAligned = (tn) => (tn && String(tn.layout) === '6' ? tn.align !== false : !!(tn && tn.layout === '3+3' && tn.align === true));

// A string's line carried straight on past the nut: x at a distance v along the headstock's face. (The face tilts
// back from the nut, so a step along it is a shorter step along the neck: `cos` of the angle.)
export function stringPast(s, v, cos) {
  const slope = (s.nut.x - s.saddle.x) / (s.nut.y - s.saddle.y);
  return s.nut.x + slope * v * cos;
}

export function buildTuners(tn, { strings, cos, poly, length }) {
  const six = tn && String(tn.layout) === '6';
  if (!tn || !(six || tn.layout === '3+3')) return [];
  const d = num(tn.hole, 3, 16, 10), post = num(tn.post, 2, 12, 6.35) / 2, aligned = tunersAligned(tn);
  const first = num(tn.first, 10, 300, 38), pitch = num(tn.pitch, 12, 80, 40), a = num(tn.inFirst, 0, 90, 24), b = num(tn.inLast, 0, 90, 30);
  const rows = six ? [[tn.side === 'treble' ? 1 : -1, 6]] : [[-1, 3], [1, 3]], last = strings.length - 1, out = [];
  for (const [sign, count] of rows) for (let k = 0; k < count; k++) {
    const v = first + k * pitch, si = sign < 0 ? k : last - k, s = si >= 0 && si <= last ? strings[si] : null;
    const x = aligned && s ? stringPast(s, v, cos) + sign * post : sign * (a + ((b - a) * k) / (count - 1));
    const touch = s ? { x: x - sign * post, v } : null;
    let bend = 0;
    if (s) { const was = Math.atan2(s.nut.x - s.saddle.x, s.nut.y - s.saddle.y), now = Math.atan2(touch.x - s.nut.x, v * cos); bend = Math.abs(((now - was) * 180) / Math.PI); }
    const at = { x, y: v }, away = distToPoly(at, poly).d;
    out.push({ x, v, d, post, side: sign < 0 ? 'bass' : 'treble', n: k + 1, string: s ? si : null, touch, bend, aligned: aligned && !!s, past: v > length, gap: (pointInPoly(at, poly) ? away : -away) - d / 2 });
  }
  // where a string runs over another string's post on its way to its own: how much air is left between them
  // (seen from the front; negative means it would touch)
  for (const t of out) {
    if (t.string === null) continue;
    const n = strings[t.string].nut;
    t.clear = Infinity;
    for (const o of out) {
      if (o === t || o.v >= t.v) continue;
      const u = o.v / t.v, sx = n.x + (t.touch.x - n.x) * u;
      const off = Math.abs(sx - o.x) - o.post;
      if (off < t.clear) { t.clear = off; t.over = o.n; }
    }
  }
  return out;
}

// A headstock outline to start from that suits six tuners in a line: the edge beside the tuners runs straight,
// level with the line of posts and `edge` millimeters outside their centers, and the rest is a plain shape to redraw.
// It is an original outline, not any maker's.
export function inlineOutline(tuners, nutWidth, edge) {
  if (tuners.length !== 6) return null;
  const s = tuners[0].side === 'treble' ? -1 : 1; // drawn for the bass side, then mirrored
  const A = { x: s * tuners[0].x, y: tuners[0].v }, B = { x: s * tuners[5].x, y: tuners[5].v };
  const L = Math.hypot(B.x - A.x, B.y - A.y), ux = (B.x - A.x) / L, uy = (B.y - A.y) / L; // along the row
  const beside = (p, t) => ({ x: p.x + ux * t - uy * edge, y: p.y + uy * t + ux * edge });
  const p1 = beside(A, -0.45 * edge), p2 = beside(B, 0.55 * edge), hw = nutWidth / 2, h = Math.min(12, p1.y * 0.45);
  const tip = { x: B.x + ux * 1.25 * edge + 0.35 * edge, y: B.y + uy * 1.6 * edge }, far = { x: Math.max(B.x + 1.35 * edge, hw + 6), y: B.y + 0.1 * edge };
  const waist = { x: hw + 1.5, y: Math.max(28, 0.3 * B.y) };
  const N = (x, y, ix, iy, ox, oy, k = 's') => ({ x: s * x, y, ix: s * ix, iy, ox: s * ox, oy, k });
  const nodes = [
    N(-hw, 0, 0, 0, 0, h, 'c'),
    N(p1.x, p1.y, -ux * h, -uy * h, ux * L * 0.3, uy * L * 0.3),
    N(p2.x, p2.y, -ux * L * 0.3, -uy * L * 0.3, ux * 0.7 * edge, uy * 0.7 * edge),
    N(tip.x, tip.y, -0.7 * edge, 0, 0.55 * edge, 0),
    N(far.x, far.y, 0, 0.8 * edge, 0, -0.25 * (far.y - waist.y)),
    N(waist.x, waist.y, 0.5, 0.35 * (far.y - waist.y), -0.3, -0.4 * waist.y),
    N(hw, 0, 0, 0.35 * waist.y, 0, 0, 'c'),
  ];
  const r = (v) => Math.round(v * 100) / 100;
  const out = nodes.map((n) => ({ ...n, x: r(n.x), y: r(n.y), ix: r(n.ix), iy: r(n.iy), ox: r(n.ox), oy: r(n.oy) }));
  // (the outline is stored from the bass corner of the nut round to the treble one)
  return { open: true, nodes: s > 0 ? out : out.reverse().map((n) => ({ ...n, ix: n.ox, iy: n.oy, ox: n.ix, oy: n.iy })) };
}
