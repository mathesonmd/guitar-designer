// Semi-hollow bodies: chambers inside the wood, and the F-holes that open into them.
//
// The body is a core and a top. The chambers are routed into the core's face, `back` short of the back; the top, `top` thick where
// it is thinnest, is glued over them. (Under a carved top the chambers' ceiling is level, so the middle of the top is thicker.)
// Left to the app, a chamber fills each side between the rim and the center block and keeps clear of every rout and screw.
// Drawn ones are kept exactly as drawn, and the checks say what they run into.
import { offset, union, difference, intersect, opening, largestOuter, regionArea, toRegion } from '../core/clip.js';
import { bbox, circlePoly, place, roundRect, signedArea, pointInPoly, distToPoly, minDistPolys } from '../core/poly.js';
import { flattenNodes, transformNodes } from '../core/path.js';
import { bevelPlane, bellyDish } from './solid.js';
import { bevelDepthAt } from './backside.js';
import { levels } from './heelfield.js';
import { fewPoints } from './platecut.js';
import { HOLLOW_START, HOLLOW_LEAST, FHOLE_START, FHOLE_SHAPES, FHOLE_LEAN } from '../data/hollow.js';
import { soundHole } from './fholeshapes.js';

const num = (v, d) => (Number.isFinite(v) ? v : d), hold = (v, a, b) => Math.max(a, Math.min(b, v));
const drawnList = (raw) => (Array.isArray(raw) ? raw : []).filter((c) => c && c.id && Number.isFinite(c.x) && Number.isFinite(c.y) && c.outline && Array.isArray(c.outline.nodes) && c.outline.nodes.length > 2);
export function cleanHollow(raw, T) {
  const c = { on: false, ...HOLLOW_START, ...(raw || {}) }, S = HOLLOW_START;
  return { on: !!c.on, drawn: !!c.drawn, top: hold(num(c.top, S.top), HOLLOW_LEAST.top, T - 10), back: hold(num(c.back, S.back), HOLLOW_LEAST.top, T - 10), rim: hold(num(c.rim, S.rim), 4, 80), block: hold(num(c.block, S.block), 0, 300), wood: hold(num(c.wood, S.wood), 0, 40), r: hold(num(c.r, S.r), 0.5, 30) };
}
export const cleanChambers = (raw) => drawnList(raw).map((c) => ({ ...c, shape: 'free', name: c.name || 'Chamber' }));
export const cleanFholes = (raw) => (Array.isArray(raw) ? raw : []).filter((f) => f && f.id && Number.isFinite(f.x) && Number.isFinite(f.y) && FHOLE_SHAPES[f.shape] && (f.shape !== 'free' || drawnList([f]).length))
  .map((f) => ({ id: f.id, name: f.name || 'F-hole', shape: f.shape, x: f.x, y: f.y, length: hold(num(f.length, FHOLE_START.length), 20, 300), angle: num(f.angle, 0), twin: f.twin !== false, ...(f.outline ? { outline: f.outline } : {}) }));

export const setHollow = (d, patch) => ({ ...d, body: { ...d.body, hollow: { ...d.body.hollow, ...patch } } });

/* ---------------- the shapes of a sound hole ---------------- */
// The traditional F, standing upright, 1 long, for the bass side as seen from the front: an eye at each end of an S-shaped
// stem, the upper one toward the strings, and a nick in each side at the middle. An original drawing, no instrument's copy.
const EASE = (t) => t * t * (3 - 2 * t);
function upperHalf() { // from the eye, over the top and down to the middle: [x, y, half its width]
  const out = [], cx = 0.052, cy = 0.418, rx = 0.066, ry = 0.066;
  for (let k = 0; k <= 60; k++) { const a = ((-28 + (208 * k) / 60) * Math.PI) / 180; out.push([cx + rx * Math.cos(a), cy + ry * Math.sin(a), 0.011 + 0.017 * EASE(k / 60)]); }
  for (let k = 1; k <= 60; k++) { const t = k / 60, m = 1 - t; out.push([m ** 3 * (cx - rx) + 3 * m * m * t * (cx - rx) + 3 * m * t * t * -0.007, m ** 3 * cy + 3 * m * m * t * (cy - 0.14) + 3 * m * t * t * 0.14, 0.028 + 0.01 * EASE(t)]); }
  return out;
}
let made = null;
function letterF() {
  if (made) return made;
  const half = upperHalf(), line = [...half, ...half.slice(0, -1).reverse().map(([x, y, w]) => [-x, -y, w])], K = 1000, L = [], R = [];
  line.forEach(([x, y, w], i) => { const a = line[Math.max(0, i - 1)], b = line[Math.min(line.length - 1, i + 1)], l = Math.hypot(b[0] - a[0], b[1] - a[1]), nx = -(b[1] - a[1]) / l, ny = (b[0] - a[0]) / l; L.push({ x: (x + nx * w) * K, y: (y + ny * w) * K }); R.push({ x: (x - nx * w) * K, y: (y - ny * w) * K }); });
  const quads = L.slice(1).map((q, i) => [L[i], q, R[i + 1], R[i]]).map((q) => (signedArea(q) < 0 ? q.reverse() : q)), nick = (s) => [{ x: s * 26, y: -15 }, { x: s * 58, y: 0 }, { x: s * 26, y: 15 }].slice()[s > 0 ? 'slice' : 'reverse']();
  const all = union([...quads, circlePoly(82, 368, 44, 0.3), circlePoly(-84, -360, 53, 0.3), nick(1), nick(-1)]), f = largestOuter(offset(offset(all, 2.5, 0.1), -2.5, 0.1)), b = bbox(f);
  made = f.map((q) => ({ x: q.x / b.h, y: (q.y - b.cy) / b.h })); return made;
}
function cat() { const n = 40, w = 0.115, p = []; for (let i = 0; i < n; i++) { const t = i / n; p.push({ x: w * Math.sin(Math.PI * t) ** 1.25, y: -0.5 + t }); } for (let i = 0; i < n; i++) { const t = i / n; p.push({ x: -w * Math.sin(Math.PI * t) ** 1.25, y: 0.5 - t }); } return p; }
// A hole's edge about its own middle. `side` is -1 on the bass side and 1 on the treble side, where the shape is turned over.
export function fholeShape(f) {
  if (f.shape === 'free') { const p = flattenNodes(f.outline.nodes, true, 0.02); return signedArea(p) < 0 ? p.reverse() : p; }
  const L = f.length, s = f.x > 0 ? -1 : 1, p = f.shape === 'f' ? letterF().map((q) => ({ x: q.x * L * s, y: q.y * L })) : f.shape === 'cat' ? cat().map((q) => ({ x: q.x * L, y: q.y * L })) : f.shape === 'slot' ? roundRect(L * 0.1, L, L * 0.05, 0.01) : soundHole(f.shape).map((q) => ({ x: q.x * L * s, y: q.y * L }));
  return place(signedArea(p) < 0 ? p.reverse() : p, 0, 0, (s * -(f.angle || 0) * Math.PI) / 180);
}
const turned = (p) => p.map((q) => ({ x: -q.x, y: q.y })).reverse();
export const fholePolys = (f) => { const p = place(fholeShape(f), f.x, f.y); return f.twin && Math.abs(f.x) > 1 ? [p, turned(p)] : [p]; };

/* ---------------- the chambers ---------------- */
// Wood standing free inside a chamber is joined to the wall, so a template of it stays in one piece.
function joined(region, w, ease) {
  let room = region;
  for (let k = 0; k < 20; k++) {
    const e = room.find((q) => q.holes.length); if (!e) break;
    const near = minDistPolys(e.holes[0], e.outer), dx = near.b.x - near.a.x, dy = near.b.y - near.a.y;
    room = ease(difference(room, [place(roundRect(w, near.d + 2 * w, 0, 0.05), (near.a.x + near.b.x) / 2, (near.a.y + near.b.y) / 2, Math.atan2(-dx, dy))]));
  }
  return room.map((e) => e.outer);
}
// Where a contour on the front or the back comes too near the chambers: everything the wood is thinner than `least` over.
function thinned(design, g, top, back, least) {
  const T = design.body.thickness, arm = bevelPlane(design.contours.arm, g.outline, g.centroid, T - 3), dish = bellyDish(design.contours.belly, T - 3), tops = [g.bevelEdge, ...g.bevelParts].filter((e) => e && e.deepest > top - least), rear = g.backEdge || g.backParts.length;
  if (!arm && !dish && !tops.length && !rear) return null;
  const b = g.bbox, H = 3, x0 = b.x0 - H, y0 = b.y0 - H, nx = Math.ceil(b.w / H) + 3, ny = Math.ceil(b.h / H) + 3, z = new Float64Array(nx * ny);
  for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) {
    const p = { x: x0 + i * H, y: y0 + j * H }; let up = arm ? arm.depth(p.x, p.y) : 0, down = dish ? dish.depth(p.x, p.y) : 0;
    if (tops.length || rear) { if (pointInPoly(p, g.outline)) { for (const e of tops) up = Math.max(up, bevelDepthAt(e, T, p)); if (rear) down = Math.max(down, g.backAt(p.x, p.y)); } }
    z[j * nx + i] = Math.max(up - (top - least), down - (back - least));
  }
  return { z, nx, ny, H, x0, y0, over: () => nested(levels(z, nx, ny, H, x0, y0, 0)) };
}
// Closed lines as an area: one lying inside another is a hole in it. (A bevel's thin wood is a ring: taken as filled in, it left no chamber.)
const nested = (loops) => loops.filter((p) => p.length > 2).sort((p, q) => Math.abs(signedArea(q)) - Math.abs(signedArea(p))).reduce((r, p, i, all) => (all.slice(0, i).filter((q) => pointInPoly(p[0], q)).length % 2 ? difference(r, [p]) : union(r, [p])), []);
// { floor, ceiling, chambers: [{ id, name, poly }], why } or null when the body is solid. `why`: 'thin' or 'none'.
export function buildHollow(design, g, tol = 0.02) {
  const h = design.body.hollow; if (!h || !h.on) return null;
  const T = design.body.thickness, low = g.carve && !g.carve.why ? g.carve.deepest : 0, floor = h.back, ceiling = T - low - h.top, base = { ...h, floor, ceiling, depth: ceiling - floor, topDepth: T - ceiling, chambers: [] };
  if (ceiling - floor < HOLLOW_LEAST.deep) return { ...base, why: 'thin' };
  if (h.drawn) { const list = (design.chambers || []).map((c) => ({ id: c.id, name: c.name, poly: place(fholeShape({ shape: 'free', outline: c.outline }), c.x, c.y) })); return { ...base, chambers: list, why: list.length ? null : 'none' }; }
  const fine = 0.05, wood = Math.max(0.01, h.wood), b = g.bbox, around = [];
  if (h.block > 0) around.push([{ x: -h.block / 2, y: b.y0 - 5 }, { x: h.block / 2, y: b.y0 - 5 }, { x: h.block / 2, y: b.y1 + 5 }, { x: -h.block / 2, y: b.y1 + 5 }]);
  for (const c of g.cuts) if (c.kind !== 'partslot' && c.kind !== 'fhole') around.push(...offset([c.poly], wood, fine).map((e) => e.outer));
  for (const q of g.holes) if (q.kind !== 'control' && q.kind !== 'partscrew') around.push(circlePoly(q.x, q.y, q.d / 2 + wood, fine));
  for (const q of g.pickupHoles) around.push(circlePoly(q.x, q.y, q.d / 2 + wood, fine));
  const thin = thinned(design, g, h.top, h.back, HOLLOW_LEAST.over), ease = (r) => opening(r, h.r + 0.02, fine);
  let room = difference(offset([g.outline], -h.rim, fine), around); if (thin) { const over = thin.over(); if (over.length) room = difference(room, offset(over, 1.5, fine)); }
  const list = joined(ease(room), Math.max(6, wood), ease).filter((p) => Math.abs(signedArea(p)) > HOLLOW_LEAST.piece).sort((p, q) => bbox(p).cx - bbox(q).cx).map((poly, i) => ({ id: 'chamber' + (i + 1), name: `Chamber ${i + 1}`, poly }));
  return { ...base, chambers: list, why: list.length ? null : 'none' };
}

// The holes through the top, as cuts like any other: they go down as far as the chambers.
export const fholeCuts = (design, hollow) => (!hollow || hollow.why === 'thin' ? [] : design.fholes.flatMap((f) => fholePolys(f).map((poly, i) => ({ id: f.id + (i ? ':twin' : ''), kind: 'fhole', label: f.shape === 'f' || f.shape === 'free' ? 'F-hole' : 'Sound hole', side: 'top', poly, depth: hollow.topDepth, ref: f.id, twin: i > 0 }))));

/* ---------------- what the panel does ---------------- */
// The chambers as they are now, turned into points to drag.
export function chambersToPoints(design, g, newId) {
  if (!g.hollow || design.body.hollow.drawn) return design;
  return { ...setHollow(design, { drawn: true }), chambers: g.hollow.chambers.map((c) => { const b = bbox(c.poly); return { id: newId('hc'), name: c.name, shape: 'free', x: b.cx, y: b.cy, outline: { symmetric: false, nodes: fewPoints(c.poly.map((q) => ({ x: q.x - b.cx, y: q.y - b.cy })), 0.15) } }; }) };
}
export function fholeToPoints(design, id) {
  return { ...design, fholes: design.fholes.map((f) => (f.id !== id || f.shape === 'free' ? f : { ...f, shape: 'free', angle: 0, outline: { symmetric: false, nodes: fewPoints(fholeShape(f), 0.05) } })) };
}
// Sound holes from the closed lines of an SVG or DXF (in millimeters): one for each line, kept in the places they have to each other.
export function fholesFromLines(polys, at, newId) {
  const closed = polys.filter((p) => p.closed && p.pts.length > 2).map((p) => p.pts).filter((p) => Math.abs(signedArea(p)) > 5), all = closed.filter((p) => !closed.some((q) => q !== p && Math.abs(signedArea(q)) > Math.abs(signedArea(p)) && pointInPoly(p[0], q))).slice(0, 12); if (!all.length) return [];
  const b = bbox(all.flat()), pair = all.length === 1;
  return all.map((p) => { const c = bbox(p), q = c.cx, r = c.cy; return { id: newId('fh'), name: 'Sound hole', shape: 'free', x: at.x + (pair ? 0 : q - b.cx), y: at.y + r - b.cy, length: hold(c.h, 20, 300), angle: 0, twin: pair, outline: { symmetric: false, nodes: fewPoints(p.map((v) => ({ x: v.x - q, y: v.y - r })), 0.08) } }; }).filter((f) => f.outline.nodes.length > 2);
}
export function scaleFhole(f, k) { return f.shape === 'free' ? { ...f, outline: { ...f.outline, nodes: transformNodes(f.outline.nodes, k, k, 0, 0) } } : { ...f, length: hold(f.length * k, 20, 300) }; }
// How well a hole sits over a chamber: the wood between its edge and the chamber's wall, below 0 when it runs past it.
export const fholeRoom = (poly, chambers) => chambers.reduce((most, c) => { const out = regionArea(difference([poly], [c.poly])) > 0.05, d = minDistPolys(poly, c.poly).d; return Math.max(most, out ? (regionArea(intersect(poly, c.poly)) > 0.05 ? -0.01 : -1) : d); }, -1);
// A new hole, as large as fits (up to the usual length) in the open part of a chamber, level with the bridge if it can be.
// It comes as a pair when the other side has room for its twin.
export function startFhole(design, g, id, shape = 'f') {
  const list = g.hollow ? g.hollow.chambers : []; let best = null;
  for (const side of [-1, 1]) for (const length of [130, 115, 100, 85, 70, 55]) for (let y = 0; y <= 75 && !(best && best.length >= length); y += 15) for (const up of y ? [y, -y] : [0]) for (let x = 25; x < 190; x += 4) {
    const f = { id, name: 'F-hole', shape, x: side * x, y: up, length, angle: FHOLE_LEAN[shape] || 0, twin: false }, [p] = fholePolys(f), room = fholeRoom(p, list); if (room < 5) continue;
    const twin = fholeRoom(turned(p), list) >= 5, score = length + (twin ? 30 : 0) - Math.abs(up) * 0.2 + Math.min(room, 15) * 0.5;
    if (!best || score > best.score) best = { ...f, twin, score };
  }
  if (!best) return null; const { score, ...f } = best; return f;
}
