// Two things done to a pickguard's drawn line once and for all: trimming it to the part of it that shows, and cutting it in
// two along a line. Both keep every point of the line that is not touched, with its handles, exactly where it was.
import { signedArea, distToPoly, pointInPoly, centroid } from '../core/poly.js';
import { intersect, difference, offset, largestOuter, regionArea } from '../core/clip.js';
import { flattenNodes, nodesFromSegments, segmentsOf } from '../core/path.js';
import { splitCubic } from '../core/bezier.js';
import { fitOpen, findCorners } from '../core/fit.js';
import { flatTop, NEAR_EDGE } from './controls.js';

const STEPS = 48;
// How closely the new points follow the trimmed edge, mm. Looser means fewer points to work with; whatever still runs past the
// edge is cut off there as before, so the plate itself never does.
const LOOSE = 0.2;
const at = (s, t) => { const u = 1 - t, a = u * u * u, b = 3 * u * u * t, c = 3 * u * t * t, d = t * t * t; return { x: a * s.p0.x + b * s.p1.x + c * s.p2.x + d * s.p3.x, y: a * s.p0.y + b * s.p1.y + c * s.p2.y + d * s.p3.y }; };
const spot = (segs, u) => { const n = segs.length, i = Math.min(Math.floor(u), n - 1); return at(segs[i], u - i); };
// The stretch of a line from place u to place v (a place is segment + how far along it), as curves. Round the end of a
// closed line when v is before u.
function stretch(segs, u, v) {
  const n = segs.length, out = [], end = v <= u + 1e-9 ? v + n : v;
  for (let i = Math.floor(u); i < end - 1e-9; i++) {
    const a = Math.max(0, u - i), b = Math.min(1, end - i); if (b - a < 1e-6) continue;
    const s = segs[i % n]; let q = [s.p0, s.p1, s.p2, s.p3];
    if (b < 1) q = splitCubic(...q, b)[0];
    if (a > 0) q = splitCubic(...q, a / b)[1];
    out.push(q);
  }
  return out;
}
const kindAt = (nodes) => new Map(nodes.map((n) => [`${n.x.toFixed(6)},${n.y.toFixed(6)}`, n.k]));
// Curves back into points. A joint that was a point keeps its kind; a new one is smooth only where the line runs straight on.
function pointsOf(curves, kinds) {
  const n = curves.length, dir = (p, q, r, s) => { const e = [q, r, s].find((m) => Math.hypot(m.x - p.x, m.y - p.y) > 1e-4) || p, l = Math.hypot(e.x - p.x, e.y - p.y) || 1; return { x: (e.x - p.x) / l, y: (e.y - p.y) / l }; };
  return nodesFromSegments(curves, curves.map((c, i) => {
    const k = kinds.get(`${c[0].x.toFixed(6)},${c[0].y.toFixed(6)}`); if (k) return k === 'c';
    const b = curves[(i - 1 + n) % n], out = dir(...c), back = dir(b[3], b[2], b[1], b[0]);
    return out.x * back.x + out.y * back.y > -0.995;
  }));
}
// A run of points as the fewest curves that stay within `err` of it: each one reaches as far along as a single curve can.
function fewest(p, err) {
  const last = p.length - 1, way = (i) => { const a = p[Math.max(0, i - 1)], b = p[Math.min(last, i + 1)], l = Math.hypot(b.x - a.x, b.y - a.y) || 1; return { x: (b.x - a.x) / l, y: (b.y - a.y) / l }; };
  const one = (i, j) => { const e = way(j), c = fitOpen(p.slice(i, j + 1), err, way(i), { x: -e.x, y: -e.y }); return c.length === 1 ? c[0] : null; }, out = [];
  for (let i = 0; i < last;) {
    let good = i + 1, bad = last + 1, step = 2;
    while (good < last) { const j = Math.min(last, i + step); if (j <= good) break; if (one(i, j)) { good = j; step *= 2; } else { bad = j; break; } }
    while (bad - good > 1) { const m = (good + bad) >> 1; if (one(i, m)) good = m; else bad = m; }
    out.push(...(one(i, good) ? [one(i, good)] : fitOpen(p.slice(i, good + 1), err))); i = good;
  }
  return out;
}
const curvesFor = (run, err) => {
  if (run.length < 2) return [];
  // (points along the long straight parts, or the fit leans where one meets a curve)
  const p = run.flatMap((q, i) => { const r = run[i + 1]; if (!r) return [q]; const n = Math.max(1, Math.ceil(Math.hypot(r.x - q.x, r.y - q.y) / 2)); return Array.from({ length: n }, (_, k) => ({ x: q.x + ((r.x - q.x) * k) / n, y: q.y + ((r.y - q.y) * k) / n })); });
  const first = p[0], last = p[p.length - 1], edges = [0, ...findCorners(p).filter((i) => Math.hypot(p[i].x - first.x, p[i].y - first.y) > 1 && Math.hypot(p[i].x - last.x, p[i].y - last.y) > 1), p.length - 1];
  return edges.slice(1).flatMap((e, i) => fewest(p.slice(edges[i], e + 1), err));
};
// A closed line as the fewest points to drag that follow it within `err`, in the coordinates it is given in.
export function fewPoints(poly, err) {
  const way = signedArea(poly) < 0 ? poly.slice().reverse() : poly, c = findCorners(way)[0] || 0, curves = curvesFor([...way.slice(c), ...way.slice(0, c), way[c]], err);
  return pointsOf(curves.map((q, i) => { const b = curves[(i - 1 + curves.length) % curves.length][3]; return [{ x: b.x, y: b.y }, q[1], q[2], q[3]]; }), new Map());
}
const drawn = (p) => { // the plate's line in body coordinates, running counterclockwise
  let nodes = p.outline.nodes.map((n) => ({ ...n, x: n.x + p.x, y: n.y + p.y }));
  if (signedArea(flattenNodes(nodes, true, 0.05)) < 0) nodes = nodes.slice().reverse().map((n) => ({ ...n, ix: n.ox, iy: n.oy, ox: n.ix, oy: n.iy }));
  return nodes;
};
const stored = (nodes, p) => ({ symmetric: false, nodes: nodes.map((n) => ({ ...n, x: n.x - p.x, y: n.y - p.y })) });

// Trim a plate's line to what shows of it: what would hang past the body's flat top (less the plate's margin) or lie over
// the neck is taken off, and the line then runs along that edge. Returns the design, or null when nothing hangs over.
export function trimPlate(design, g, id) {
  const p = design.plates.find((q) => q.id === id); if (!p || p.shape !== 'free' || !p.outline) return null;
  const nodes = drawn(p), poly = flattenNodes(nodes, true, 0.01), k = Math.max(0, p.edge || 0), top = (g.flat || flatTop(design, g, 0.01)).polys;
  const air = offset([g.pocket], p.gap, 0.01), over = air.length && regionArea(intersect(poly, air)) > 0.02 ? air : [];
  const shown = difference(p.body ? intersect(poly, k > 0 ? offset(top, -k, 0.01).map((e) => e.outer) : top) : [poly], over), R = largestOuter(shown);
  // (a line that has been trimmed already weaves along the edge: nothing to trim)
  if (!R || regionArea(difference(poly, offset([R], NEAR_EDGE, 0.01).map((e) => e.outer))) < 0.05) return null;
  const segs = segmentsOf(nodes, true), n = segs.length, N = n * STEPS, on = (u) => distToPoly(spot(segs, ((u % n) + n) % n), R).d < 0.03;
  const kept = Array.from({ length: N }, (_, i) => on(i / STEPS));
  const change = (i, want) => { let a = (i - 1) / STEPS, b = i / STEPS; for (let j = 0; j < 30; j++) { const m = (a + b) / 2; if (on(m) === want) b = m; else a = m; } return (((a + b) / 2) % n + n) % n; };
  // the stretches of the line that show, each from where it comes in to where it goes out
  const runs = [], from = kept.findIndex((v, i) => v && !kept[(i - 1 + N) % N]);
  if (from >= 0) for (let i = from, open = null; i <= from + N; i++) {
    const now = i < from + N && kept[i % N], before = i > from && kept[(i - 1) % N];
    if (now && !before) open = change(i % N, true);
    if (!now && before) { const u = open, v = change(i % N, false); if (stretch(segs, u, v).reduce((l, c) => l + Math.hypot(c[3].x - c[0].x, c[3].y - c[0].y), 0) > 0.5) runs.push([u, v]); }
  }
  const way = signedArea(R) < 0 ? R.slice().reverse() : R, m = way.length;
  const along = (a, b) => { // the trimmed edge from one place to another, the way the line runs
    const A = distToPoly(a, way), B = distToPoly(b, way), out = [{ x: a.x, y: a.y }], ahead = (q, r) => Math.hypot(q.x - way[A.i].x, q.y - way[A.i].y) <= Math.hypot(r.x - way[A.i].x, r.y - way[A.i].y);
    let i = A.i; if (!(A.i === B.i && ahead(A, B))) do { i = (i + 1) % m; const q = way[i], l = out[out.length - 1]; if (Math.hypot(q.x - l.x, q.y - l.y) > 0.01) out.push(q); } while (i !== B.i);
    const l = out[out.length - 1]; if (Math.hypot(l.x - b.x, l.y - b.y) < 0.01 && out.length > 1) out.pop(); out.push({ x: b.x, y: b.y }); return out;
  };
  let curves;
  if (runs.length) curves = runs.flatMap(([u, v], i) => { const own = stretch(segs, u, v), next = runs[(i + 1) % runs.length]; return [...own, ...curvesFor(along(own[own.length - 1][3], spot(segs, next[0])), LOOSE)]; });
  else { const c = findCorners(way)[0] || 0; curves = curvesFor([...way.slice(c), ...way.slice(0, c), way[c]], LOOSE); } // (all of the line lay outside)
  // (each curve starts exactly where the one before it ends)
  curves = curves.map((c, i) => { const b = curves[(i - 1 + curves.length) % curves.length][3]; return [{ x: b.x, y: b.y }, c[1], c[2], c[3]]; });
  const out = pointsOf(curves, kindAt(nodes));
  return { ...design, plates: design.plates.map((q) => (q.id === id ? { ...q, outline: stored(out, p) } : q)) };
}

// The exact places two curves meet, from a good guess on each (a few steps of Newton's method).
function meet(A, B, u, v) {
  const h = 1e-5, hold = (t, n) => Math.max(0, Math.min(n - 1e-9, t));
  for (let k = 0; k < 12; k++) {
    const p = spot(A, u), q = spot(B, v), uh = u + h < A.length ? h : -h, vh = v + h < B.length ? h : -h, pu = spot(A, u + uh), qv = spot(B, v + vh);
    const ax = (pu.x - p.x) / uh, ay = (pu.y - p.y) / uh, bx = (qv.x - q.x) / vh, by = (qv.y - q.y) / vh, dx = q.x - p.x, dy = q.y - p.y, D = -ax * by + ay * bx;
    if (Math.hypot(dx, dy) < 1e-7 || Math.abs(D) < 1e-9) break;
    u = hold(u + (-dx * by + dy * bx) / D, A.length); v = hold(v + (ax * dy - ay * dx) / D, B.length);
  }
  return { u, v };
}
// Where the cut goes in and comes out: the line's two ends run straight on, past the plate, if they stop short of its edge.
function crossings(segs, cut) {
  const A = [], B = []; segs.forEach((s, i) => { for (let j = 0; j < STEPS; j++) A.push([i + j / STEPS, at(s, j / STEPS)]); }); A.push([segs.length, A[0][1]]);
  cut.forEach((s, i) => { for (let j = 0; j <= STEPS; j++) if (j || !i) B.push([i + j / STEPS, at(s, j / STEPS)]); });
  const hits = [];
  for (let i = 0; i + 1 < A.length; i++) for (let j = 0; j + 1 < B.length; j++) {
    const [u0, a] = A[i], [u1, b] = A[i + 1], [v0, c] = B[j], [v1, d] = B[j + 1], rx = b.x - a.x, ry = b.y - a.y, sx = d.x - c.x, sy = d.y - c.y, k = rx * sy - ry * sx; if (Math.abs(k) < 1e-12) continue;
    const t = ((c.x - a.x) * sy - (c.y - a.y) * sx) / k, w = ((c.x - a.x) * ry - (c.y - a.y) * rx) / k;
    if (t >= 0 && t < 1 && w >= 0 && w < 1) hits.push(meet(segs, cut, u0 + (u1 - u0) * t, v0 + (v1 - v0) * w));
  }
  return hits.sort((a, b) => a.v - b.v);
}
// Cut a plate in two along a line (an open list of points with handles, in body coordinates).
//   { design, pieces: [id, id], metal: the id of the piece that carries the controls } or { why } when it cannot be done.
export function splitPlate(design, g, id, line, newId) {
  const p = design.plates.find((q) => q.id === id), made = g.plates.find((q) => q.id === id); if (!p || !made || line.length < 2) return { why: 'Put down at least two points, one past each edge of the plate.' };
  if (p.shape !== 'free' || !p.outline) return { why: 'Press “Reshape its outline” first.' };
  const nodes = drawn(p), poly = flattenNodes(nodes, true, 0.02), segs = segmentsOf(nodes, true);
  const past = (e, q) => { const l = Math.hypot(e.x - q.x, e.y - q.y) || 1; return pointInPoly(e, poly) ? [{ x: e.x + ((e.x - q.x) / l) * 2000, y: e.y + ((e.y - q.y) / l) * 2000, ix: 0, iy: 0, ox: 0, oy: 0, k: 'c' }] : []; };
  const flat = flattenNodes(line, false, 0.05), whole = [...past(flat[0], flat[1]), ...line, ...past(flat[flat.length - 1], flat[flat.length - 2])], cut = segmentsOf(whole, false), hits = crossings(segs, cut);
  if (hits.length !== 2) return { why: hits.length < 2 ? 'That line does not cross the plate. Start past one edge and finish past another.' : 'That line crosses the plate’s edge more than twice. Draw it so it goes in once and comes out once.' };
  const [a, b] = hits, kinds = kindAt([...nodes, ...whole]), back = (cs) => cs.slice().reverse().map((c) => c.slice().reverse());
  const mid = stretch(cut, a.v, b.v); if (!mid.length) return { why: 'That line does not cross the plate.' };
  const join = (cs) => cs.map((c, i) => { const e = cs[(i - 1 + cs.length) % cs.length][3]; return [{ x: e.x, y: e.y }, c[1], c[2], c[3]]; });
  const rings = [join([...stretch(segs, b.u, a.u), ...mid]), join([...stretch(segs, a.u, b.u), ...back(mid)])].map((cs) => { const ns = pointsOf(cs, kinds); for (const e of [mid[0][0], mid[mid.length - 1][3]]) for (const q of ns) if (Math.hypot(q.x - e.x, q.y - e.y) < 1e-3) q.k = 'c'; return ns; });
  const polys = rings.map((r) => flattenNodes(r, true, 0.02)), parts = design.controls.filter((c) => c.mount === id), which = (q) => (pointInPoly(q, polys[0]) ? 0 : pointInPoly(q, polys[1]) ? 1 : distToPoly(q, polys[0]).d < distToPoly(q, polys[1]).d ? 0 : 1);
  const count = [0, 1].map((i) => parts.filter((c) => which(c) === i).length), size = polys.map((q) => Math.abs(signedArea(q))), metal = count[0] !== count[1] ? (count[0] > count[1] ? 0 : 1) : size[0] < size[1] ? 0 : 1;
  const ids = [0, 1].map((i) => (i === metal ? newId('pl') : id)), round = polys.map((q) => q.reduce((l, v, i) => { const w = q[(i + 1) % q.length]; return l + Math.hypot(w.x - v.x, w.y - v.y); }, 0));
  // screws placed by hand stay where they are; evenly spaced ones are shared out by the length of each piece's edge
  const own = (list, spotOf) => [0, 1].map((i) => (list || []).filter((h) => which(spotOf(h)) === i)), here = (h) => ({ x: h.x + p.x, y: h.y + p.y });
  const holes = own(p.holes, here), open = own(p.cutouts, (q) => here(centroid(q))), set = p.screws.at ? own(p.screws.at, here) : null;
  const pieces = [0, 1].map((i) => ({
    ...p, id: ids[i], outline: stored(rings[i], p), holes: holes[i], cutouts: open[i],
    screws: { ...p.screws, ...(set ? { at: set[i] } : { n: p.screws.n > 0 ? Math.max(3, Math.round((p.screws.n * round[i]) / (round[0] + round[1]))) : 0 }) },
    ...(i === metal ? { name: 'Control plate', finish: 'chrome', from: undefined } : {}),
  }));
  // the parts go to the piece they are on, and a rout that follows them goes along; with parts on both, each piece gets its own
  const controls = design.controls.map((c) => (c.mount === id && which(c) === metal ? { ...c, mount: ids[metal] } : c));
  const cavities = design.cavities.flatMap((c) => (c.shape !== 'follow' || c.follow !== id || !count[metal] ? [c] : count[1 - metal] ? [c, { ...c, id: newId('cv'), follow: ids[metal] }] : [{ ...c, follow: ids[metal] }]));
  // (a cavity kept under the whole plate is now kept under both pieces together)
  const kept = cavities.map((c) => (c.within !== id ? c : c.shape === 'follow' ? { ...c, within: c.follow } : { ...c, within: 'all' }));
  return { design: { ...design, controls, cavities: kept, plates: design.plates.flatMap((q) => (q.id === id ? [pieces[1 - metal], pieces[metal]] : [q])) }, pieces: [ids[1 - metal], ids[metal]], metal: ids[metal] };
}

/* ---------------- screws placed by hand ---------------- */
const turned = (q, a) => ({ x: q.x * Math.cos(a) - q.y * Math.sin(a), y: q.x * Math.sin(a) + q.y * Math.cos(a) });
const setPlate = (design, id, fn) => ({ ...design, plates: design.plates.map((p) => (p.id === id ? fn(p) : p)) });
const inPlate = (p, q) => { const v = turned({ x: q.x - p.x, y: q.y - p.y }, -(p.angle || 0)); return { x: Math.round(v.x * 1000) / 1000, y: Math.round(v.y * 1000) / 1000 }; };
export const screwsOf = (made) => made.holes.filter((h) => h.screw !== undefined);
// The plate's screws as its own list, each where it is now: from here on they stay where they are put.
const listed = (p, made) => p.screws.at || screwsOf(made).map((h) => inPlate(p, h));
export function placeScrew(design, g, id, i, q) { const made = g.plates.find((m) => m.id === id); return setPlate(design, id, (p) => ({ ...p, screws: { ...p.screws, at: listed(p, made).map((s, k) => (k === i ? inPlate(p, q) : s)) } })); }
export function addScrew(design, g, id, q) { const made = g.plates.find((m) => m.id === id); return setPlate(design, id, (p) => ({ ...p, screws: { ...p.screws, at: [...listed(p, made), inPlate(p, q)] } })); }
export function dropScrew(design, g, id, i) { const made = g.plates.find((m) => m.id === id); return setPlate(design, id, (p) => ({ ...p, screws: { ...p.screws, at: listed(p, made).filter((s, k) => k !== i) } })); }
// The line every screw sits on: the plate's own edge moved in by the distance set for its screws. What was asked for, 28
// December 2026: "it just needs to snap them to a fixed distance from the edge so they all end up with a consistent distance".
export const screwLine = (made, inset) => (made && made.outer ? largestOuter(offset(made.outer, -Math.max(0.01, inset), 0.01)) : null);
// Where a screw let go at `q` settles: on that line, whenever it is within `reach` of it, and there also level or in line with
// one of `marks` ({ x } or { y }) that crosses the line within `along` of it. Returns { x, y, guides }, or null when it is too far off.
export function onScrewLine(line, q, { marks = [], reach = 5, along = 2 } = {}) {
  if (!line) return null;
  const at = distToPoly(q, line); if (at.d > reach) return null;
  let best = null, far = along;
  for (const m of marks) {
    const k = m.x !== undefined ? 'x' : 'y', o = k === 'x' ? 'y' : 'x', v = m[k];
    line.forEach((a, i) => { const b = line[(i + 1) % line.length]; if ((a[k] - v) * (b[k] - v) > 0 || a[k] === b[k]) return; const t = (v - a[k]) / (b[k] - a[k]), p = { [k]: v, [o]: a[o] + (b[o] - a[o]) * t }, d = Math.hypot(p.x - at.x, p.y - at.y); if (d < far) { far = d; best = { ...p, guides: [{ axis: k, at: v, from: m.from }] }; } });
  }
  return best || { x: at.x, y: at.y, guides: [] };
}
// The distance changed: screws placed by hand that sit on the line go with it (`all`: every one of them is put on it).
export function setScrewInset(design, g, id, inset, all = false) {
  const made = g.plates.find((m) => m.id === id);
  return setPlate(design, id, (p) => {
    const next = { ...p, screws: { ...p.screws, inset } }; if (!p.screws.at || !made) return next;
    const was = screwLine(made, p.screws.inset), now = screwLine(made, inset); if (!now) return next;
    const spots = screwsOf(made); // (in body coordinates, in the list's own order)
    next.screws.at = p.screws.at.map((s, i) => { const h = spots.find((q) => q.screw === i); if (!h || !(all || (was && distToPoly(h, was).d < 0.05))) return s; const q = distToPoly(h, now); return inPlate(p, q); });
    return next;
  });
}
// How many of the plate's screws are off that line.
export const screwsOffLine = (made, inset) => { const line = screwLine(made, inset); return line ? screwsOf(made).filter((h) => distToPoly(h, line).d > 0.05).length : 0; };
export const screwsByThemselves = (design, id) => setPlate(design, id, (p) => { const { at: mine, ...screws } = p.screws; return { ...p, screws: { ...screws, n: screws.n || (mine || []).length } }; });
