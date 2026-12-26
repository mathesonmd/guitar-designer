// The back of the body, bevelled with the same tools as the top.
//
// The owner, 26 December 2026, on bevel sections: "Yes, let's add the same options for the back."
//
// Nothing is worked out twice. `asBack` gives the design as it would be with its back turned up: the bevel around the
// back edge stands where the one around the top does, and only the back's sections are in it. Everything that builds,
// draws or reshapes a bevel then works on it unchanged; its heights are measured from the back face down into the wood,
// and solid.js and step.js turn them over. x and y are never mirrored: a back line is stored as it is seen through the body
// from the front, like everything else on the drawing.
import { pointInPoly, distToPoly } from '../core/poly.js';
import { bellyDish } from './solid.js';
import { heelEnd, LEDGE_ROOM } from './heelend.js';

export const isBack = (s) => !!s && s.side === 'back';

export function asBack(design) {
  const { outline, body } = design, own = outline.nodes.some((n) => n.bw !== undefined || n.bd !== undefined), end = heelEnd(design), shaped = !!end && !end.why;
  return {
    ...design,
    // (with the heel's end shaped the back has an outline of its own, and nothing on the back may reach the ledge above it)
    outline: shaped ? { symmetric: false, mirrored: outline.symmetric, nodes: end.nodes } : own ? { ...outline, nodes: outline.nodes.map(({ bw, bd, ...n }) => n) } : outline, // (those are the top bevel's)
    body: { ...body, ...(shaped ? { hold: end.ledge - LEDGE_ROOM } : {}), edgeBevel: { ...body.backBevel, purfling: false }, bevelSections: (body.bevelSections || []).filter(isBack).map(({ side, ...s }) => s) },
  };
}
// Where each side keeps its bevel, in the design and in what is worked out from it.
export const bevelKeys = (back) => (back ? { store: 'backBevel', made: 'backEdge', parts: 'backParts' } : { store: 'edgeBevel', made: 'bevelEdge', parts: 'bevelParts' });

const STEPS = 48;
// How deep a bevel goes at a place on the body: its shapes at even depths, and between two of them in proportion.
export function bevelDepthAt(e, T, p) {
  if (!(e.deepest > 0) || !pointInPoly(p, e.samples.map((s) => s.b))) return 0;
  const cache = e.cached || (e.cached = new Map()), shape = (k) => { if (!cache.has(k)) cache.set(k, e.shapeAt(T - (e.deepest * k) / STEPS)); return cache.get(k); };
  const out = (k) => !pointInPoly(p, shape(k));
  if (!out(0)) return 0;
  if (out(STEPS)) return e.deepest;
  let lo = 0, hi = STEPS; while (hi - lo > 1) { const m = (lo + hi) >> 1; if (out(m)) lo = m; else hi = m; }
  const a = distToPoly(p, shape(lo)).d, b = distToPoly(p, shape(hi)).d;
  return (e.deepest * (lo + (a + b > 1e-9 ? a / (a + b) : 0))) / STEPS;
}
// How much wood the contours take off the back at a place (the bevels, the heel's contour and the belly cut; not the
// roundover): (x, y) => mm in from the back face.
export function backSurface(design, edges) {
  const T = design.body.thickness, dish = bellyDish(design.contours.belly, T - 3), all = edges.filter((e) => e && e.deepest > 0);
  return (x, y) => Math.max(dish ? dish.depth(x, y) : 0, ...all.map((e) => bevelDepthAt(e, T, { x, y })));
}
