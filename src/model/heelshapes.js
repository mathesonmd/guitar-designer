// Shapes for the neck heel to start from, after the six photos of built guitars the owner sent on 26 December 2026. Each is
// drawn fresh for the body and neck on screen, from its own cutaways and screws, and every point of it can then be moved.
// The sizes are set by eye (basis: assumed).
//
// A shape is two lines (the heel's end, heelend.js, and the inner line of its contour, heel.js) and a cross-section at each
// point of the second (profile.js).
import { expandOutline, flattenNodes } from '../core/path.js';
import { pointInPoly } from '../core/poly.js';
import { heelStart, neckSides, along } from './heel.js';
import { heelEnd, heelEndStart } from './heelend.js';
import { cutaways, makeSection } from './bevelsections.js';
import { derive } from './derive.js';
import { CUTS, rollAsCut } from './profile.js';
import { HEEL_SHAPES } from '../data/washers.js';

export const HEEL_KINDS = ['slant', 'scoop', 'round', 'both', 'deep'];
const r = (v) => Math.round(v * 100) / 100, S0 = (kind) => HEEL_SHAPES[kind] || {};

// A smooth open line through these places, each keeping what else it carries.
export function lineThrough(list) {
  return list.map((q, k) => {
    const p = list[k - 1], m = list[k + 1], n = { ...q, x: r(q.x), y: r(q.y), ix: 0, iy: 0, ox: 0, oy: 0, k: 's' }, far = (c) => Math.hypot(c.x - q.x, c.y - q.y) * 0.36;
    if (!p) return { ...n, ox: r((m.x - q.x) * 0.3), oy: r((m.y - q.y) * 0.3), k: 'c', seat: true, bd: 0 };
    if (!m) return { ...n, ix: r((p.x - q.x) * 0.3), iy: r((p.y - q.y) * 0.3), k: 'c', seat: true, bd: 0 };
    const l = Math.hypot(m.x - p.x, m.y - p.y) || 1, u = (m.x - p.x) / l, v = (m.y - p.y) / l;
    return { ...n, ix: r(-u * far(p)), iy: r(-v * far(p)), ox: r(u * far(m)), oy: r(v * far(m)) };
  });
}
export const nearScrewY = (design, g) => g.heelY + design.neck.screwFromHeelEnd + design.neck.screwAlong; // the pair of screws nearest the nut

// One of the shapes on this guitar: { end, heel }, either null when the shape has none. Null when the body does not reach
// the neck, or when a shape made for a cutaway finds none.
export function heelShape(kind, design, g, id = 'heel') {
  // Made shallower a step at a time until it leaves enough wood under the pocket and under the washers.
  const least = design.tooling && design.tooling.minWall > 0 ? design.tooling.minWall : 3, floor = design.body.thickness - design.neck.pocketDepth;
  let s = null;
  for (let k = 0; k < 9; k++) {
    s = shapeAt(kind, design, g, id, 1 - k * 0.08); if (!s || !s.heel) return s;
    const t = derive({ ...design, pickups: [], controls: [], plates: [], cavities: [], channels: [], body: { ...design.body, heelEnd: s.end, bevelSections: [s.heel] } }, { tol: 0.1 });
    if (t.backParts[0] && !t.backParts[0].lost && t.washers.every((w) => w.wood >= least + 0.2) && t.pocket.every((p) => !pointInPoly(p, t.backOutline) || floor - t.backAt(p.x, p.y) >= least + 0.2)) break;
  }
  return s;
}
function shapeAt(kind, design, g, id, ease) {
  const drop = (S0(kind).drop || 0) * ease;
  const own = expandOutline(design.outline), S = HEEL_SHAPES, half = g.neckHalf;
  if (kind === 'slant') { const heel = heelStart(own, half, g.heelY, id); return heel && { end: null, heel: { ...heel, cut: rollAsCut(heel.roll) } }; }
  let end = null, edge = own;
  if (kind !== 'scoop') {
    const line = heelEndStart(own, half, g.heelY, nearScrewY(design, g)); if (!line) return null;
    end = { on: true, depth: 0, line }; const made = heelEnd({ ...design, body: { ...design.body, heelEnd: end } }); if (!made || made.why) return null;
    edge = made.nodes;
    if (kind === 'round') return { end, heel: null };
  }
  const sides = neckSides(edge, half, g.heelY); if (!sides) return null;
  const { pts, t, b } = sides, N = pts.length, poly = flattenNodes(edge, true, 0.1), cuts = cutaways(own, half(g.heelY + 38), g.heelY); if (kind !== 'both' && !cuts.treble) return null;
  const { width, reach, nose, noseDrop } = S[kind];
  // a place `len` along the edge from the neck's corner, and another `into` the body from it
  const run = (s, len) => along(pts, s > 0 ? t : b, -s, len);
  const inward = (s, len, into) => { const p = run(s, len), i = pts.indexOf(p), a = pts[(i - 4 + N) % N], c = pts[(i + 4) % N], l = Math.hypot(c.x - a.x, c.y - a.y) || 1; let q = { x: p.x - ((c.y - a.y) / l) * into, y: p.y + ((c.x - a.x) / l) * into }; if (!pointInPoly(q, poly)) q = { x: 0.5 * (p.x + q.x), y: 0.5 * (p.y + q.y) }; return q; };
  // the length of each cutaway's edge, from the neck to where a section on it would end
  const long = (s, key) => { const far = cuts[key] && (s > 0 ? cuts[key].a : cuts[key].b); if (!far) return S.noCutaway / reach; let len = 0, best = Infinity, at = 60, i = s > 0 ? t : b; for (let k = 0; k < N / 2; k++) { const j = (i - s + N) % N; len += Math.hypot(pts[j].x - pts[i].x, pts[j].y - pts[i].y); i = j; const d = Math.hypot(pts[i].x - far.x, pts[i].y - far.y); if (d < best) { best = d; at = len; } } return at; };
  const lt = long(1, 'treble') * reach, lb = long(-1, 'bass') * reach, y0 = nearScrewY(design, g), deep = Math.min(drop, end ? Infinity : design.body.thickness - design.neck.pocketDepth - S.keep);
  // (the middle of a cutaway: the place on its edge farthest from a straight line across it)
  const bottom = (s, len) => { const a = run(s, 0), c = run(s, len), l = Math.hypot(c.x - a.x, c.y - a.y) || 1; let best = -1, at = len / 2; for (let k = 1; k < 24; k++) { const p = run(s, (len * k) / 24), d = Math.abs((c.x - a.x) * (p.y - a.y) - (c.y - a.y) * (p.x - a.x)) / l; if (d > best) { best = d; at = (len * k) / 24; } } return at; };
  const mid = (s, key, len) => ({ ...inward(s, bottom(s, len), cuts[key] ? width : width * 0.55), bd: cuts[key] ? deep : r(deep * 0.6), cut: CUTS.hollow.cut });
  let list;
  if (kind === 'scoop') { const top = Math.min(pts[t].y, pts[b].y), e = [...pts].filter((p) => p.y > g.heelY + 20 && Math.abs(p.x) < half(top)).reduce((q, p) => (Math.abs(p.x - half(top) * 0.3) < Math.abs(q.x - half(top) * 0.3) ? p : q)); list = [run(1, lt), mid(1, 'treble', lt), { x: half(top) * 0.72, y: top - width * 0.62, bd: r(deep * 0.75), cut: CUTS.rounded.cut }, e]; }
  else if (kind === 'both') list = [run(1, lt), mid(1, 'treble', lt), { x: 0, y: y0 - nose, bd: r(noseDrop * ease), cut: CUTS.wave.cut }, mid(-1, 'bass', lb), run(-1, lb)];
  else list = [run(1, lt), mid(1, 'treble', lt), { x: half(y0) * 0.35, y: y0 - nose, bd: r(noseDrop * ease), cut: CUTS.wave.cut }, [...pts].filter((p) => p.y > y0 && p.x < 0).reduce((q, p) => (Math.abs(p.x + half(y0) * 0.6) < Math.abs(q.x + half(y0) * 0.6) ? p : q))];
  const nodes = lineThrough(list), at = (q) => ({ x: q.x, y: q.y });
  return { end, heel: makeSection(id, 'Neck heel', at(nodes[0]), at(nodes[nodes.length - 1]), { side: 'back', heel: true, join: 'own', both: false, drop: deep, roll: 0.6, line: { nodes } }) };
}
