// The slab of the body with a roundover of changing size along its back edge (model/neckplate.js), as a CAD solid.
//
// The engine can roll a radius that changes along an edge, but between two sizes it follows a curve of its own, which came out
// as much as 4 mm away from the one asked for. So the edge is not rolled: the slab is put together from its faces, with no cut
// at all. The flat back, one smooth surface through a few cross-sections of the roundover, the wall, and the top.
import { segmentsOf } from '../core/path.js';
import { cubicAt } from '../core/bezier.js';

const SECTIONS = 8, LONGEST = 45, MOST_TURN = 0.7, FIT = 14;
const sub = (a, b) => ({ x: a.x - b.x, y: a.y - b.y }), add = (a, b, k = 1) => ({ x: a.x + b.x * k, y: a.y + b.y * k }), dot = (a, b) => a.x * b.x + a.y * b.y, size = (a) => Math.hypot(a.x, a.y), unit = (a) => { const l = size(a) || 1; return { x: a.x / l, y: a.y / l }; };
const slope = (s, t) => { const u = 1 - t, a = 3 * u * u, b = 6 * u * t, c = 3 * t * t; return { x: a * (s.p1.x - s.p0.x) + b * (s.p2.x - s.p1.x) + c * (s.p3.x - s.p2.x), y: a * (s.p1.y - s.p0.y) + b * (s.p2.y - s.p1.y) + c * (s.p3.y - s.p2.y) }; };
const inward = (d) => { const l = size(d) || 1; return { x: -d.y / l, y: d.x / l }; }; // (counterclockwise: the wood is on the left)

// The outline as curves that can be moved in evenly, each { p0..p3, r0, r1 }: no handle of nothing, and none too long.
function pieces({ nodes, radii }) {
  const out = [];
  segmentsOf(nodes, true).forEach((s, i) => {
    let { p0, p1, p2, p3 } = s; const chord = sub(p3, p0), bare = (a, b) => size(sub(a, b)) < 1e-6; if (size(chord) < 1e-6) return;
    if (bare(p0, p1) && bare(p2, p3)) { p1 = add(p0, chord, 1 / 3); p2 = add(p0, chord, 2 / 3); } else { if (bare(p0, p1)) p1 = add(p0, sub(p2, p0), 0.02); if (bare(p2, p3)) p2 = add(p3, sub(p1, p3), 0.02); }
    const r0 = radii[i], r1 = radii[(i + 1) % radii.length], whole = { p0, p1, p2, p3 }, spot = (t) => (t <= 0 ? p0 : t >= 1 ? p3 : cubicAt(p0, p1, p2, p3, t)), straight = [p1, p2].every((p) => Math.abs((p.x - p0.x) * chord.y - (p.y - p0.y) * chord.x) < 1e-6);
    // (cut again wherever it is long or turns far, so that a tight bend is a short piece of its own; a straight one is moved in exactly)
    const cut = (a, b, deep) => {
      const P = spot(a), Q = spot(b), l = size(sub(Q, P)); let turn = 0, was = unit(slope(whole, a)); for (let k = 1; k <= 8; k++) { const d = unit(slope(whole, a + ((b - a) * k) / 8)); turn += Math.acos(Math.max(-1, Math.min(1, dot(d, was)))); was = d; }
      if (!straight && deep < 7 && (l > LONGEST || (turn > MOST_TURN && l > 1.5))) { const m = (a + b) / 2; cut(a, m, deep + 1); cut(m, b, deep + 1); return; }
      const h = (b - a) / 3; out.push({ p0: P, p1: add(P, slope(whole, a), h), p2: add(Q, slope(whole, b), -h), p3: Q, r0: r0 + (r1 - r0) * a, r1: r0 + (r1 - r0) * b });
    };
    cut(0, 1, 0);
  });
  return out;
}
// The outline moved in by `share` of the radius at each place, as curves that pair up with the outline's own.
function movedIn(segs, share) {
  const n = segs.length, at = (s, t) => add(cubicAt(s.p0, s.p1, s.p2, s.p3, t), inward(slope(s, t)), share * (s.r0 + (s.r1 - s.r0) * t));
  // where two of them meet: at a corner, where the two moved lines cross
  const joint = segs.map((s, i) => { const b = segs[(i - 1 + n) % n], u = inward(slope(b, 1)), v = inward(slope(s, 0)); return add(s.p0, add(u, v), (share * s.r0) / Math.max(0.05, 1 + dot(u, v))); });
  return segs.map((s, i) => {
    const P = joint[i], Q = joint[(i + 1) % n], meet = (t, p) => { for (let k = 0; k < 8; k++) { const q = at(s, t), d = sub(at(s, t + 1e-4), at(s, t - 1e-4)), g = { x: d.x / 2e-4, y: d.y / 2e-4 }; t += dot(sub(p, q), g) / Math.max(1e-9, dot(g, g)); } return t; };
    const a = meet(0, P), b = meet(1, Q), way = (t) => unit(sub(at(s, t + 1e-4), at(s, t - 1e-4))), d0 = way(a), d1 = way(b);
    // the curve from P to Q, leaving and arriving in those directions, that comes closest to the moved line
    let A = 0, B = 0, C = 0, E = 0, F = 0;
    for (let k = 1; k < FIT; k++) {
      const t = k / FIT, u = 1 - t, b0 = u * u * u + 3 * u * u * t, b3 = t * t * t + 3 * u * t * t, x = { x: 3 * u * u * t * d0.x, y: 3 * u * u * t * d0.y }, y = { x: -3 * u * t * t * d1.x, y: -3 * u * t * t * d1.y }, m = at(s, a + (b - a) * t), w = { x: m.x - b0 * P.x - b3 * Q.x, y: m.y - b0 * P.y - b3 * Q.y };
      A += dot(x, x); B += dot(x, y); C += dot(y, y); E += dot(x, w); F += dot(y, w);
    }
    const det = A * C - B * B, l = size(sub(Q, P)) / 3; let f = l, g = l; if (Math.abs(det) > 1e-9) { f = (E * C - F * B) / det; g = (A * F - B * E) / det; } if (!(f > 0.05 * l && g > 0.05 * l)) { f = l; g = l; }
    return { p0: P, p1: add(P, d0, f), p2: add(Q, d1, -g), p3: Q, back: b <= a };
  });
}
// Round a curve tighter than the roundover the moved lines would fold over: there the radius is brought down until they do
// not (a router bit leaves a crease there instead). Returns the smallest share of its radius any place was left with.
function heldIn(segs) {
  const n = segs.length, asked = segs.map((c) => c.r0), long = segs.map((c) => size(sub(c.p3, c.p0)));
  // the curves whose moved lines cross each other, or themselves
  const folds = (inner) => {
    const p = inner.flatMap((c, of) => Array.from({ length: 12 }, (_, k) => ({ ...cubicAt(c.p0, c.p1, c.p2, c.p3, k / 12), of }))), N = p.length, side = (a, b, c) => (b.x - a.x) * (c.y - a.y) - (b.y - a.y) * (c.x - a.x), out = new Set();
    for (let i = 0; i < N; i++) for (let j = i + 2; j < N; j++) {
      const a = p[i], b = p[(i + 1) % N], c = p[j], d = p[(j + 1) % N]; if ((i === 0 && j === N - 1) || Math.min(a.x, b.x) > Math.max(c.x, d.x) || Math.max(a.x, b.x) < Math.min(c.x, d.x) || Math.min(a.y, b.y) > Math.max(c.y, d.y) || Math.max(a.y, b.y) < Math.min(c.y, d.y)) continue;
      if (side(a, b, c) * side(a, b, d) < 0 && side(c, d, a) * side(c, d, b) < 0) { out.add(a.of); out.add(c.of); }
    }
    return out;
  };
  for (let pass = 0; ; pass++) {
    const inner = movedIn(segs, 1), over = folds(inner), tight = inner.map((c, i) => c.back || over.has(i) || size(sub(c.p3, c.p0)) < 0.06 * long[i]);
    if (!tight.some(Boolean)) return Math.min(...segs.map((c, i) => c.r0 / asked[i]));
    if (pass > 16) throw new Error('crosses');
    const r = segs.map((c) => c.r0); tight.forEach((v, i) => { if (v) for (const j of [i, (i + 1) % n]) r[j] = Math.min(r[j], segs[j].r0 * 0.88); }); segs.forEach((c, i) => { c.r0 = r[i]; c.r1 = r[(i + 1) % n]; });
  }
}
// `chain`: { nodes, radii }, the outline counterclockwise and the back roundover's radius at each of its points. `top`: the
// top roundover's radius, 0 for a square edge. Returns { solid, least, leastTop }: how much of each radius was kept where it is tightest.
export function easedSlab(rc, oc, chain, T, top = 0) {
  const back = pieces(chain), front = back.map((c) => ({ ...c, r0: top, r1: top })), least = heldIn(back), leastTop = top > 0 ? heldIn(front) : 1;
  const line = (c, z0, z1) => rc.makeBezierCurve([[c.p0.x, c.p0.y, z0], [c.p1.x, c.p1.y, z0 + (z1 - z0) / 3], [c.p2.x, c.p2.y, z0 + (2 * (z1 - z0)) / 3], [c.p3.x, c.p3.y, z1]]);
  // one edge's roundover: its cross-sections as closed curves, from the flat out to the wall
  const edge = (segs, z) => Array.from({ length: SECTIONS + 1 }, (_, k) => {
    const a = (k / SECTIONS) * (Math.PI / 2), curves = k === SECTIONS ? segs : movedIn(segs, 1 - Math.sin(a));
    return rc.assembleWire(curves.map((c, i) => line(c, z(segs[i].r0 * (1 - Math.cos(a))), z(segs[i].r1 * (1 - Math.cos(a))))));
  });
  const under = edge(back, (d) => d), over = top > 0 ? edge(front, (d) => T - d) : [rc.assembleWire(back.map((c) => line(c, T, T)))];
  const skin = (wires, ruled) => rc.loft(wires, { ruled }, true);
  const solid = rc.makeSolid([rc.makeFace(under[0]), skin(under, false), skin([under[SECTIONS], over[over.length - 1]], true), ...(top > 0 ? [skin(over.slice().reverse(), false)] : []), rc.makeFace(over[0])]);
  oc.BRepLib.OrientClosedSolid(solid.wrapped);
  if (!(rc.measureVolume(solid) > 0)) throw new Error('inside out');
  return { solid, least, leastTop };
}
