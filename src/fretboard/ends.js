// The end of the fretboard toward the bridge: square, with rounded corners, or curved, and binding that goes
// around it. The standalone Fretboard Designer ends every board square with binding along its two sides only.
// engine.js is that program's code word for word and stays as it is, so the end is worked out here and put into
// the files it writes. A fretboard that uses none of this gets the engine's own files, untouched.
//
//   p.endShape   'round': rounded corners; 'curve': one curve from side to side; not there: square
//   p.endSize    the corners' radius, or how far the curve rises or falls between the sides (below 0 it is hollow)
//   p.bindEnd    the binding goes around the end as well as along the sides (only with room left for binding)
//
// The size set for the fretboard is its finished size, binding included. The end never reaches past the length that
// is set: a curve that bulges has its middle there and its corners farther back, a hollow one has its corners there.
// `size` is held to what leaves the last fret its full width; endOf(...).held says so.
import { computeDesign, toSTL, toSTEP, buildOCCSolid, UNIT_PER_IN } from './engine.js';
import { boardDXF, boardSVG, boardBuildFile } from './inlays.js';

export const END_START = { round: 6.35, curve: 4 }; // mm; see the marks beside them in BoardPanel.jsx
const add = (a, b) => ({ x: a.x + b.x, y: a.y + b.y }), sub = (a, b) => ({ x: a.x - b.x, y: a.y - b.y }), mul = (a, s) => ({ x: a.x * s, y: a.y * s });
const dot = (a, b) => a.x * b.x + a.y * b.y, cross = (a, b) => a.x * b.y - a.y * b.x, len = (a) => Math.hypot(a.x, a.y), unit = (a) => mul(a, 1 / (len(a) || 1));
const meet = (a, u, b, v) => add(a, mul(u, cross(sub(b, a), v) / cross(u, v))); // where two lines, each a point and a direction, cross
const finite = (v) => typeof v === 'number' && Number.isFinite(v);

const bound = (p) => (p.bindingCompensate ? Math.max(Number(p.bindingWidth) || 0, 0) : 0);
export const endAround = (p) => !!p.bindEnd && bound(p) > 0;
const shaped = (p) => (p.endShape === 'round' || p.endShape === 'curve') && Math.abs(Number(p.endSize) || 0) > 1e-6;
export const ownEnd = (p) => shaped(p) || endAround(p);

// The settings from a file or from storage, checked. Those that say nothing are left out, so a plain fretboard's
// settings are the ones the standalone page writes.
export function cleanEnd(raw, p) {
  for (const k of ['endShape', 'endSize', 'bindEnd']) delete p[k];
  if (raw.endShape === 'round' || raw.endShape === 'curve') { p.endShape = raw.endShape; p.endSize = finite(raw.endSize) ? (raw.endShape === 'round' ? Math.max(0, raw.endSize) : raw.endSize) : (END_START[raw.endShape] * UNIT_PER_IN[p.units]) / 25.4; }
  if (raw.bindEnd === true) p.bindEnd = true;
  return p;
}

// The circle through three points.
function circle(a, m, b) {
  const ab = sub(b, a), am = sub(m, a), k = 2 * cross(ab, am), B = dot(ab, ab), M = dot(am, am), c = add(a, { x: (am.y * B - ab.y * M) / k, y: (ab.x * M - am.x * B) / k });
  return { c, rad: len(sub(a, c)) };
}
// Points along the arc from a to b through m, both ends included.
export function arcPoints(a, m, b, tol) {
  if (Math.abs(cross(sub(b, a), sub(m, a))) < 1e-12) return [a, b];
  const { c, rad: r } = circle(a, m, b);
  const t0 = Math.atan2(a.y - c.y, a.x - c.x), turn = (q) => Math.atan2(q.y - c.y, q.x - c.x) - t0, wrap = (v) => ((v % (2 * Math.PI)) + 2 * Math.PI) % (2 * Math.PI);
  const tm = wrap(turn(m)), tb = wrap(turn(b)), sweep = tm <= tb ? tb : tb - 2 * Math.PI, n = Math.max(4, Math.ceil(Math.abs(sweep) / (2 * Math.acos(Math.max(0, 1 - tol / r)) || 1)));
  return Array.from({ length: n + 1 }, (_, i) => (i === 0 ? a : i === n ? b : add(c, { x: r * Math.cos(t0 + (sweep * i) / n), y: r * Math.sin(t0 + (sweep * i) / n) })));
}
// A run of corners, each perhaps with `mid`, the middle of the arc from it to the next one, as plain points.
export const flatRun = (verts, tol) => verts.flatMap((v, i) => { const n = verts[i + 1]; if (!n) return [{ x: v.x, y: v.y }]; return v.mid ? arcPoints(v, v.mid, n, tol).slice(0, -1).map(({ x, y }) => ({ x, y })) : [{ x: v.x, y: v.y }]; });

// The end's line from the left side to the right one. L and R: { at, up } a point on each side and the way the side
// runs toward the nut; A and B, the two corners a square end would have; `inside`: how much farther in the wood is.
function runOf(mode, size, A, B, uL, uR, inX, inEnd) {
  const e = unit(sub(B, A)), out = unit({ x: -e.y, y: e.x }), n = dot(out, uL) < 0 ? out : mul(out, -1); // n: away from the nut
  const sideL = add(A, { x: inX, y: 0 }), sideR = add(B, { x: -inX, y: 0 }), line = add(A, mul(n, -inEnd));
  const C1 = meet(sideL, uL, line, e), C2 = meet(sideR, uR, line, e);
  if (mode === 'round') {
    const r = size - inEnd, wide = len(sub(C2, C1)); // (binding of one thickness: its inner corners are rounder by it)
    if (r <= 1e-6) return [C1, C2];
    const corner = (C, u, d) => {
      const th = Math.acos(Math.max(-1, Math.min(1, dot(u, d)))), t = r / Math.tan(th / 2);
      const bis = unit(add(u, d)), c = add(C, mul(bis, r / Math.sin(th / 2)));
      return { c, side: add(C, mul(u, t)), end: add(C, mul(d, t)), mid: add(c, mul(bis, -r)), t };
    };
    let a = corner(C1, uL, e), b = corner(C2, uR, mul(e, -1));
    if (a.t + b.t > wide) return null; // the two corners would run into each other
    return [{ ...a.side, mid: a.mid }, a.end, { ...b.end, mid: b.mid }, b.side];
  }
  // one arc: its middle at the set length when it bulges, its corners there when it is hollow
  const b = Math.abs(size), back = size > 0 ? add(A, mul(n, -b)) : A, P = meet(A, uL, back, e), Q = meet(B, uR, back, e), h = len(sub(Q, P)) / 2, m = mul(add(P, Q), 0.5);
  if (b > h) return null;
  const R = (h * h + b * b) / (2 * b), s = Math.sign(size), top = add(m, mul(n, s * b)), c = add(top, mul(n, -s * R)), r = R - s * inEnd;
  if (r <= 0) return null;
  const hit = (o, u, near) => { const w = sub(o, c), bb = dot(w, u), q = bb * bb - (dot(w, w) - r * r); if (q < 0) return null; const t = [-bb - Math.sqrt(q), -bb + Math.sqrt(q)].map((v) => add(o, mul(u, v))); return len(sub(t[0], near)) < len(sub(t[1], near)) ? t[0] : t[1]; };
  const p1 = hit(sideL, uL, P), p2 = hit(sideR, uR, Q);
  return p1 && p2 && [{ ...p1, mid: add(c, mul(n, s * r)) }, p2];
}
const reversed = (r) => r.map((_, i) => { const j = r.length - 1 - i, v = r[j]; return { x: v.x, y: v.y, ...(j > 0 && r[j - 1].mid ? { mid: r[j - 1].mid } : {}) }; });
const onArc = (q, a, m, b) => cross(sub(b, a), sub(q, a)) * cross(sub(b, a), sub(m, a)) >= -1e-9; // (every arc here is less than half a circle)
const between = (a, b, { c, rad }) => add(c, mul(unit(sub(mul(add(a, b), 0.5), c)), rad)); // the middle of the arc between two points of a circle
// The finished end cut off by the inside of the two side strips, when the binding stops at the end.
function cutRun(run, A, B, uL, uR, w) {
  if (!(w > 0)) return { wood: run, capL: [], capR: [] };
  const one = (r, o, u, side) => { // the part of the run outside the line through o along u, and the rest of it
    for (let i = 0; i + 1 < r.length; i++) {
      const a = r[i], b = r[i + 1];
      if (side * cross(u, sub(b, o)) <= 1e-9) continue;
      if (!a.mid) { const q = meet(o, u, a, unit(sub(b, a))); return { cap: [...r.slice(0, i + 1), q], rest: [q, ...r.slice(i + 1)] }; }
      const k = circle(a, a.mid, b), v = sub(o, k.c), h = dot(v, u), root = Math.sqrt(Math.max(0, h * h - (dot(v, v) - k.rad * k.rad)));
      const at = [-h - root, -h + root].map((t) => add(o, mul(u, t))), q = onArc(at[0], a, a.mid, b) ? at[0] : at[1];
      return { cap: [...r.slice(0, i), { x: a.x, y: a.y, mid: between(a, q, k) }, q], rest: [{ ...q, mid: between(q, b, k) }, ...r.slice(i + 1)] };
    }
    return { cap: [], rest: r };
  };
  const side = Math.sign(cross(uL, sub(B, A))), l = one(run, add(A, { x: w, y: 0 }), uL, side), r = one(reversed(l.rest), add(B, { x: -w, y: 0 }), uR, -side);
  return { wood: reversed(r.rest), capL: l.cap, capR: r.cap };
}

// The end of this fretboard, in the drawing's own coordinates, or null for a square one with no binding around it.
//   wood, finished   runs of corners from the left side to the right one (see flatRun)
//   strips           the binding, as closed runs: one that goes around, or one along each side
//   size, held       the size used, and whether that is less than was asked for
export function endOf(d, p) {
  if (!ownEnd(p)) return null;
  const w = bound(p), [TL, TR, BR, BL] = d.outline, around = endAround(p), uL = unit(sub(TL, BL)), uR = unit(sub(TR, BR));
  const A = add(BL, { x: -w, y: 0 }), B = add(BR, { x: w, y: 0 }), last = d.frets[d.frets.length - 1], room = last ? p.tangWidth / 2 || 0 : 0;
  const square = [A, B].map((q) => ({ ...q })), mode = shaped(p) ? p.endShape : null, want = Number(p.endSize) || 0;
  // the wood has to be there for the whole of the last fret
  const e = last && unit(sub(last.right, last.left)), nn = last && { x: -e.y, y: e.x }, past = last && (dot(nn, uL) < 0 ? nn : mul(nn, -1));
  const make = (size) => {
    const finished = mode && Math.abs(size) > 1e-6 ? runOf(mode, size, A, B, uL, uR, 0, 0) : square;
    if (!finished) return null;
    const cut = around ? { wood: mode && Math.abs(size) > 1e-6 ? runOf(mode, size, A, B, uL, uR, w, w) : runOf('round', 0, A, B, uL, uR, w, w) } : cutRun(finished, A, B, uL, uR, w);
    return cut.wood && { finished, ...cut };
  };
  const fine = (m) => m && (!last || flatRun(m.wood, 0.01 * UNIT_PER_IN[p.units]).every((q) => dot(sub(q, last.left), past) >= room - 1e-9) && dot(sub(m.finished[0], last.left), past) >= 0);
  let size = want, made = make(size), held = false;
  if (mode && !fine(made)) { held = true; let lo = 0, hi = want; for (let i = 0; i < 40; i++) { const s = (lo + hi) / 2; if (fine(make(s))) lo = s; else hi = s; } size = lo; made = make(size); }
  const top = [TL, TR], outT = [add(TL, { x: -w, y: 0 }), add(TR, { x: w, y: 0 })];
  const strips = !(w > 0) ? [] : around ? [[outT[0], ...made.finished, outT[1], top[1], ...reversed(made.wood), top[0]]] : [[outT[0], ...made.capL, top[0]], [outT[1], ...made.capR, top[1]]];
  return { ...made, around, strips, size, held };
}
export const endPoints = (run, p) => flatRun(run, (0.005 * UNIT_PER_IN[p.units]) / 25.4);

/* ---- the files ---- */
// The square fretboard the files are first made of: as long as the wood is at its longest.
function squareFor(d, p) {
  if (!endAround(p)) return d;
  const [TL, , BR, BL] = d.outline, e = unit(sub(BR, BL)), axis = unit(sub(d.midline.saddle, d.midline.nut));
  return TL && computeDesign({ ...p, spaceAfterLast: p.spaceAfterLast - bound(p) / Math.abs(cross(axis, e)) });
}
const plainEnd = (run) => run.length === 2 && !run[0].mid;

export function endDXF(d, p, sections) {
  const E = endOf(d, p); if (!E) return boardDXF(d, p, sections);
  const q = squareFor(d, p), dxf = boardDXF(q, p, sections);
  if (plainEnd(E.wood)) return dxf;
  // the outline is swapped for the shaped one, its arcs as true arcs, wherever the engine's rules put the drawing
  const a = dxf.indexOf('0\r\nPOLYLINE\r\n8\r\nOUTLINE'), b = dxf.indexOf('0\r\nSEQEND', a), xy = [...dxf.slice(a, b).matchAll(/\r\n10\r\n(\S+)\r\n20\r\n(\S+)/g)].slice(-4).map((m) => ({ x: +m[1], y: +m[2] }));
  const [c0, c1, c2] = q.outline, sx = (xy[1].x - xy[0].x) / (c1.x - c0.x), sy = (xy[2].y - xy[1].y) / (c2.y - c1.y), T = (v) => ({ x: xy[0].x + (v.x - c0.x) * sx, y: xy[0].y + (v.y - c0.y) * sy });
  const ring = [...E.wood, q.outline[1], q.outline[0]], out = ['0', 'POLYLINE', '8', 'OUTLINE', '66', '1', '70', '1'];
  ring.forEach((v, i) => {
    const t = T(v); out.push('0', 'VERTEX', '8', 'OUTLINE', '10', String(t.x), '20', String(t.y), '30', '0');
    if (v.mid) { const n = T(ring[i + 1]), m = T(v.mid), half = len(sub(n, t)) / 2, side = cross(sub(n, t), sub(m, t)) / (2 * half); out.push('42', String(-side / half)); }
  });
  return dxf.slice(0, a) + out.join('\r\n') + '\r\n' + dxf.slice(b);
}
export function endSVG(d, p) {
  const E = endOf(d, p); if (!E) return boardSVG(d, p);
  const q = squareFor(d, p), svg = boardSVG(q, p); if (plainEnd(E.wood)) return svg;
  const n = (v) => (+v).toFixed(3), ring = [...E.wood, q.outline[1], q.outline[0]];
  const path = ring.map((v, i) => (i ? '' : `M${n(v.x)},${n(v.y)}`) + (i + 1 === ring.length ? 'Z' : v.mid ? (() => { const b = ring[i + 1], r = circle(v, v.mid, b).rad; return `A${n(r)},${n(r)} 0 0 ${cross(sub(b, v), sub(v.mid, v)) < 0 ? 1 : 0} ${n(b.x)},${n(b.y)}`; })() : `L${n(ring[i + 1].x)},${n(ring[i + 1].y)}`)).join('');
  return svg.replace(/<polygon points="[^"]*" fill="none" stroke="#1a1a1a"([^>]*)\/>/, `<path d="${path}" fill="none" stroke="#1a1a1a"$1/>`);
}
export function endBuildFile(p, d = computeDesign(p)) {
  const E = endOf(d, p); if (!E) return boardBuildFile(p, d);
  const j = JSON.parse(boardBuildFile(p, d)), r = (v) => Math.round(v * 1e4) / 1e4, flat = (run) => endPoints(run, p).map((q) => ({ x: r(q.x), y: r(q.y) }));
  j.geometry.end = { wood: flat(E.wood), binding: E.strips.map(flat) };
  return JSON.stringify(j, null, 2);
}

// The solid with its shaped end as facets: the engine's own grid of points, its rows run up to the end's line.
function gridOf(d, p, E, NS, NV) {
  const [TL, TR, BR, BL] = d.outline, Tk = Math.max(Number(p.boardThickness) || 0.25, 0.01), Rn = Number(p.radiusNut) || 1000, Rt = Number(p.radiusTail) || 1000;
  const at = (s, v) => { const L = add(TL, mul(sub(BL, TL), s)), R = add(TR, mul(sub(BR, TR), s)), W = len(sub(R, L)), Rs = Math.max(Rn + (Rt - Rn) * s, W / 2 + 1e-4), dc = (v - 0.5) * W; return { ...add(L, mul(sub(R, L), v)), z: Tk - Rs + Math.sqrt(Math.max(Rs * Rs - dc * dc, 0)) }; };
  // where a place on the flat drawing is, as how far along and how far across
  const where = (q) => { let s = 1, v = 0.5; for (let i = 0; i < 30; i++) { const L = add(TL, mul(sub(BL, TL), s)), R = add(TR, mul(sub(BR, TR), s)), f = sub(add(L, mul(sub(R, L), v)), q), a = add(mul(sub(BL, TL), 1 - v), mul(sub(BR, TR), v)), b = sub(R, L), k = cross(a, b); s -= cross(f, b) / k; v -= cross(a, f) / k; } return { s, v }; };
  const line = flatRun(E.wood, (0.02 * UNIT_PER_IN[p.units]) / 25.4).map(where); line[0].v = 0; line[line.length - 1].v = 1;
  const vs = [...line.map((q) => q.v), ...Array.from({ length: NV }, (_, j) => j / (NV - 1))].sort((a, b) => a - b).filter((v, i, l) => !i || v - l[i - 1] > 1e-7);
  const tail = (v) => { let i = 1; while (i < line.length - 1 && line[i].v < v) i++; const a = line[i - 1], b = line[i]; return a.s + (b.s - a.s) * Math.max(0, Math.min(1, (v - a.v) / (b.v - a.v || 1))); };
  const ends = vs.map(tail), rows = Array.from({ length: NS }, (_, i) => vs.map((v, j) => at((ends[j] * i) / (NS - 1), v)));
  return { top: rows, bot: rows.map((r) => r.map((q) => ({ x: q.x, y: q.y, z: 0 }))), n: vs.length };
}
export function endTriangles(d, p, NS = 52, NV = 26) {
  const E = endOf(d, p), { top, bot, n } = gridOf(d, p, E || { wood: [d.outline[3], d.outline[2]] }, NS, NV), out = [], tri = (a, b, c) => out.push([a, b, c]);
  for (let i = 0; i < NS - 1; i++) for (let j = 0; j < n - 1; j++) {
    const a = top[i][j], b = top[i][j + 1], c = top[i + 1][j + 1], e = top[i + 1][j], A = bot[i][j], B = bot[i][j + 1], C = bot[i + 1][j + 1], F = bot[i + 1][j];
    tri(a, b, c); tri(a, c, e); tri(A, C, B); tri(A, F, C);
  }
  const wall = (gT, gB, m) => { for (let i = 0; i < m - 1; i++) { tri(gT(i), gB(i + 1), gB(i)); tri(gT(i), gT(i + 1), gB(i + 1)); } }; // (every facet faces outward)
  wall((i) => top[i][0], (i) => bot[i][0], NS); wall((i) => bot[i][n - 1], (i) => top[i][n - 1], NS);
  wall((j) => bot[0][j], (j) => top[0][j], n); wall((j) => top[NS - 1][j], (j) => bot[NS - 1][j], n);
  return out;
}
export const volumeOf = (tris) => tris.reduce((s, [a, b, c]) => s + (a.x * (b.y * c.z - b.z * c.y) + a.y * (b.z * c.x - b.x * c.z) + a.z * (b.x * c.y - b.y * c.x)) / 6, 0);
// How the engine places its solids: read off the one it writes for the square board, whose first corner is known.
function placed(d, p) {
  const MM = 25.4 / UNIT_PER_IN[p.units], first = /vertex (\S+) (\S+)/.exec(toSTL(d, p)), o = { x: d.outline[0].x - +first[1] / MM, y: d.outline[0].y - +first[2] / MM };
  return (q) => ({ x: (q.x - o.x) * MM, y: (q.y - o.y) * MM, z: q.z * MM });
}
export function endSTL(d, p) {
  const E = endOf(d, p); if (!E) return toSTL(d, p);
  const q = squareFor(d, p); if (plainEnd(E.wood)) return toSTL(q, p);
  const at = placed(d, p), f = (v, n) => v.toFixed(n), out = ['solid blackchapel_fretboard'];
  for (const t of endTriangles(d, p)) {
    const [a, b, c] = t.map(at), u = { x: b.x - a.x, y: b.y - a.y, z: b.z - a.z }, v = { x: c.x - a.x, y: c.y - a.y, z: c.z - a.z }, n = { x: u.y * v.z - u.z * v.y, y: u.z * v.x - u.x * v.z, z: u.x * v.y - u.y * v.x }, l = Math.hypot(n.x, n.y, n.z) || 1;
    out.push(` facet normal ${f(n.x / l, 6)} ${f(n.y / l, 6)} ${f(n.z / l, 6)}`, '  outer loop', ...[a, b, c].map((q3) => `   vertex ${f(q3.x, 5)} ${f(q3.y, 5)} ${f(q3.z, 5)}`), '  endloop', ' endfacet');
  }
  return out.concat('endsolid blackchapel_fretboard').join('\n');
}
// The faceted STEP is the engine's own when the wood ends square; with a shaped end there is only the smooth one.
export const facetedStep = (d, p) => { const E = endOf(d, p); return !E || plainEnd(E.wood); };
export const endSTEP = (d, p) => (endOf(d, p) ? toSTEP(squareFor(d, p), p) : toSTEP(d, p));

// The smooth solid: the engine's square one, with the end cut to its line. The cut is checked by its volume.
export function endSolid(oc, d, p) {
  const E = endOf(d, p); if (!E) return buildOCCSolid(oc, d, p);
  const q = squareFor(d, p); if (plainEnd(E.wood)) return buildOCCSolid(oc, q, p);
  const whole = buildOCCSolid(oc, d, p), at = placed(d, p), MM = 25.4 / UNIT_PER_IN[p.units], tall = (Number(p.boardThickness) || 0.25) * MM;
  const [, , BR, BL] = d.outline, n = unit(sub(BL, d.outline[0])), far = 10 / MM, wide = unit(sub(BR, BL));
  const P = (v) => { const t = at({ ...v, z: 0 }); return new oc.gp_Pnt_3(t.x, t.y, -1); }, wire = new oc.BRepBuilderAPI_MakeWire_1();
  const edge = (curve) => wire.Add_1(new oc.BRepBuilderAPI_MakeEdge_24(new oc.Handle_Geom_Curve_2(curve.Value().get())).Edge()), line = (a, b) => edge(new oc.GC_MakeSegment_1(P(a), P(b)));
  // what is cut away: from the end's line outward. It steps out sideways first, so that it never runs along the board's sides.
  const W = E.wood, z = W.length - 1, out1 = add(W[0], mul(wide, -far)), out2 = add(W[z], mul(wide, far)), e1 = add(out1, mul(n, far * 6)), e2 = add(out2, mul(n, far * 6));
  W.forEach((v, i) => { if (i < z) { if (v.mid) edge(new oc.GC_MakeArcOfCircle_4(P(v), P(v.mid), P(W[i + 1]))); else line(v, W[i + 1]); } });
  line(W[z], out2); line(out2, e2); line(e2, e1); line(e1, out1); line(out1, W[0]);
  if (!wire.IsDone()) throw new Error('the end’s line did not close');
  const face = new oc.BRepBuilderAPI_MakeFace_15(wire.Wire(), true).Face(), tool = new oc.BRepPrimAPI_MakePrism_1(face, new oc.gp_Vec_4(0, 0, tall + 2), false, true).Shape();
  const cut = new oc.BRepAlgoAPI_Cut_3(whole, tool); cut.Build();
  const shape = cut.Shape(), props = new oc.GProp_GProps_1(); oc.BRepGProp.VolumeProperties_1(shape, props, false, false, false);
  const got = Math.abs(props.Mass()), should = volumeOf(endTriangles(d, p, 80, 60).map((t) => t.map(at)));
  if (!(Math.abs(got - should) < should * 0.003)) throw new Error(`wrong solid: ${got} for ${should}`);
  return shape;
}
