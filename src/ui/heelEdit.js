// Changes to the neck heel's two lines and to the cross-sections along its contour, shared by the drawing, the 3D view and
// the panel. `part`: 'line' (the inner line of the contour, model/heel.js) or 'end' (the rounded end, model/heelend.js).
import { expandOutline, insertNode, removeNode, nearestOnNodes, segmentsOf } from '../core/path.js';
import { cubicAt } from '../core/bezier.js';
import { heelOf } from '../model/heel.js';
import { moveEnd } from '../model/bevelsections.js';
import { asBack } from '../model/backside.js';
import { rollAsCut } from '../model/profile.js';

const r2 = (v) => Math.round(v * 100) / 100;
const setSec = (ds, fn) => ({ ...ds, body: { ...ds.body, bevelSections: ds.body.bevelSections.map((s) => (s.heel ? fn(s) : s)) } });
export const partNodes = (ds, part) => { if (part === 'end') { const h = ds.body.heelEnd; return h && h.on ? h.line.nodes : null; } const s = heelOf(ds); return s && s.on !== false && s.line ? s.line.nodes : null; };
export const putNodes = (ds, part, nodes) => (part === 'end' ? { ...ds, body: { ...ds.body, heelEnd: { ...ds.body.heelEnd, line: { nodes } } } } : setSec(ds, (s) => ({ ...s, line: { nodes } })));

// An end of the rounded heel's line, moved to the place on the body's edge nearest `q`. Its handle turns with the edge.
export function moveHeelEnd(ds, i, q) {
  const nodes = ds.body.heelEnd.line.nodes, own = expandOutline(ds.outline), hit = nearestOnNodes(own, q), other = nodes[i ? 0 : nodes.length - 1], was = nodes[i];
  if (hit.seg === undefined || Math.hypot(hit.x - other.x, hit.y - other.y) < 20) return ds;
  const segs = segmentsOf(own, true), way = (p) => { const h = nearestOnNodes(own, p), s = segs[h.seg], a = cubicAt(s.p0, s.p1, s.p2, s.p3, Math.max(0, h.t - 0.01)), b = cubicAt(s.p0, s.p1, s.p2, s.p3, Math.min(1, h.t + 0.01)); return Math.atan2(b.y - a.y, b.x - a.x); };
  let turn = way(hit) - way(was); turn = Math.atan2(Math.sin(turn), Math.cos(turn)); if (Math.abs(turn) > 0.6) turn = 0; // (round a corner of the edge the handle stays as it is)
  const c = Math.cos(turn), s = Math.sin(turn), rot = (x, y) => [r2(x * c - y * s), r2(x * s + y * c)], [ix, iy] = rot(was.ix, was.iy), [ox, oy] = rot(was.ox, was.oy);
  return putNodes(ds, 'end', nodes.map((n, k) => (k === i ? { ...n, x: r2(hit.x), y: r2(hit.y), ix, iy, ox, oy } : n)));
}
// Any point of either line moved to `q`; an end keeps to the edge.
export function movePoint(ds, part, i, q) {
  const nodes = partNodes(ds, part); if (!nodes) return ds;
  if (i === 0 || i === nodes.length - 1) return part === 'end' ? moveHeelEnd(ds, i, q) : setSec(ds, (s) => moveEnd(expandOutline(asBack(ds).outline), s, i === 0 ? 'a' : 'b', q));
  return putNodes(ds, part, nodes.map((n, k) => (k === i ? { ...n, x: r2(q.x), y: r2(q.y) } : n)));
}
// The depth and the cross-section a point of a section's line has: its own, or the section's.
export const depthOf = (sec, n) => (n && n.bd !== undefined && !n.seat ? n.bd : sec.drop);
export const cutOf = (sec, n) => (n && n.cut) || sec.cut || rollAsCut(sec.roll);

// What a point added between two others takes from them.
export function betweenPoints(sec, a, b, t) {
  const mix = (x, y) => x + (y - x) * t, solid = [a, b].filter((n) => !n.seat), own = solid.some((n) => n.cut) || sec.cut;
  const d = solid.length === 2 ? mix(depthOf(sec, a), depthOf(sec, b)) : depthOf(sec, solid[0]), ca = cutOf(sec, a.seat ? b : a), cb = cutOf(sec, b.seat ? a : b);
  return { bd: r2(d), ...(own ? { cut: ca.map((v, k) => mix(v, cb[k])) } : {}) };
}
export function addPoint(ds, part, i) {
  const nodes = partNodes(ds, part), k = Math.min(i, nodes.length - 2), made = insertNode(nodes, k, 0.5, false), list = made.nodes.slice();
  if (part === 'line') { const { seat, ...n } = list[made.index]; list[made.index] = { ...n, ...betweenPoints(heelOf(ds), nodes[k], nodes[k + 1], 0.5) }; }
  return { design: putNodes(ds, part, list), index: made.index };
}
export const dropPoint = (ds, part, i) => putNodes(ds, part, removeNode(partNodes(ds, part), i));
