// The neck as a solid: the shaft, the heel and (when it is on) an angled headstock with a volute. No fretboard.
//
// What it is, plainly:
//   - Its top is flat. That face is where the fretboard is glued on. The fretboard, its radius and the
//     frets are not part of this shape (the Fretboard Designer makes those).
//   - Seen from above it tapers in a straight line from the nut width to the pocket's width where the neck
//     enters the body, so it fills the pocket; from there the heel is the pocket's own outline.
//   - Its back is a curve across the neck. Thickness figures for necks include the fretboard, so the
//     wood here is that much thinner: depth of the back = thickness - fretboard thickness.
//   - Thickness is held at the 1st-fret figure from the nut to the 1st fret, runs straight to the
//     12th-fret figure, and is held from there on.
//   - Toward the body the round back turns, over the blend length, into a square block. It stays round most
//     of the way: flat sides start as nothing at the neck's edges and climb as the round runs out, so it is
//     only square where it meets the heel, which is as
//     deep as the pocket plus the amount the heel stands above the body. The heel block itself has the
//     pocket's own outline, corner radii included, so it fills the pocket.
//
//   - The headstock is a flat slab, tilted back from the nut by its angle. Its outline is drawn flat, at
//     its true shape, and its two ends are pinned to the corners of the nut. Its face meets the neck's
//     top along the nut line.
//   - The back of the neck and the back of the headstock are one continuous surface, with no joins.
//     Seen from the side, the line of the neck's back bends smoothly into the line of the headstock's
//     back, starting a third of the transition length behind the nut and finishing one transition length
//     past it. Over that length past the nut the cross-section widens and flattens, from the neck's
//     round back to the headstock's flat one.
//   - The headstock's edges are square to its face, as if sawn to the outline before the back was
//     carved: at the nut the edge is thin, and it reaches full thickness as the carve runs out.
//   - The volute is a broad swell across the back, highest under the nut, where the web between thumb and
//     first finger sits. It holds most of its height across most of the neck's width (`voluteWidth`), the
//     shoulders fill out with it, and its foot toward the heel is a wide U. It dies away to nothing at the
//     neck's edges and toward the headstock. "Smooth" is rounded over the top; "peaked" comes to a ridge.
//   - The neck's sides start to square up a little behind the nut and reach the headstock's full thickness
//     at the end of the transition, in one smooth climb with nothing to mark the nut line on the back.
//
// Both the 3D picture and the CAD solid are built from `sections`: cross-sections at stations along the
// neck, each a closed outline in a plane across the neck (`p3` holds its points in space).
//
// Frame: the body's own. x across (0 on the centerline), y along (toward the nut), z up from the body's
// back. The glue face sits at z = body thickness + how far the heel stands proud.
import { fretDistance } from '../core/fret.js';
import { signedArea } from '../core/poly.js';
import { flattenNodes } from '../core/path.js';
import { cleanNut } from './truss.js';
import { buildTuners } from './tuners.js';

// The CAD surface joins each cross-section to the next with straight lines, so where the shape is changing
// the sections sit this close together. At 1 mm the straight lines stay within about 0.01 mm of the true
// curve. (A single smooth surface through the sections was tried: on some settings the engine made it ripple.)
const STRIP = 1;
const SQUARE = 24; // fullness of the cross-section where the shaft meets the heel block: all but square

// A step from 0 to 1 that starts and ends with no slope and no bend, so nothing shows where it begins or stops.
const glide = (u) => { const s = Math.max(0, Math.min(1, u)); return s * s * s * (10 - 15 * s + 6 * s * s); };
// The fullness part way (`u`, 0 to 1) from one fullness to another. Halving the bend in the corner takes a far
// bigger change of the number at 12 than at 2, so the number is not moved evenly: the corner of the section is
// (2 ** (-1 / n) is how far out along the diagonal it sits).
const fuller = (from, to, u) => { const a = 2 ** (-1 / from), b = 2 ** (-1 / to); return -Math.LN2 / Math.log(a + (b - a) * Math.max(0, Math.min(1, u))); };
// How wide to draw a section of fullness n so that, sawn off at `half`, its cut edge is `share` of its depth.
const drawnWide = (half, n, share) => (share <= 0 ? half : half / (1 - Math.min(share, 0.99999) ** n) ** (1 / n));

// Half the cross-section's back curve, as points from the bass edge round to the treble edge.
// |x / halfWidth|^n + |z / depth|^n = 1, a "superellipse": n = 2 is a half ellipse.
// `right` is the treble half-width when the two sides differ (a headstock need not be even).
export function backCurve(halfWidth, depth, n, count = 48, right = halfWidth) {
  const pts = [];
  for (let i = 0; i <= count; i++) {
    const a = (Math.PI * i) / count, c = Math.cos(a), s = Math.sin(a);
    pts.push({ x: -(c >= 0 ? halfWidth : right) * Math.sign(c) * Math.abs(c) ** (2 / n), z: -depth * s ** (2 / n) });
  }
  pts[0] = { x: -halfWidth, z: 0 }; pts[count] = { x: right, z: 0 };
  return pts;
}

// A cross-section ready to build from: its two top corners, and between them the back as 49 points, with
// the direction the curve arrives at and leaves each one (`din`, `dout`: they differ only at a crease).
// From the crown outward each side is: a flat of FLAT_STEPS steps, then OUTER_STEPS steps evenly spaced
// along the rest of the curve to where the edge begins. The flat is the tongue where there is one, and a
// bare EDGE wide where there is not, so that every section is made of the same pieces and a tongue's
// edge is always the same point of every section (which is what keeps that edge a crisp line).
// Even spacing matters when the section is nearly square: points spread by angle bunch in the corners
// and leave the flat between them to sag in the CAD surface.
//   shift(p, s) moves each point of a fine tracing before the points are picked (the volute, the tongue)
//   to3(p)      places a point in space
//   limit(q, s) for a point in space on side s (-1 bass, +1 treble): how far out the section may reach
//               there (the headstock's outline); left out, the section is not trimmed
//   flat        { l, r, near }: half-widths of the flat, and extra places (distances from the centerline)
//               to trace finely, where the shape turns sharply
// Each side ends with a straight edge from where the back stops up to the top corner: the headstock's
// sawn edge where the section is trimmed, and a bare EDGE of the curve itself where it is not.
const EDGE = 0.05, FLAT_STEPS = 6, OUTER_STEPS = 18;
function sampled(left, depth, n, right, shift, to3, limit, flat) {
  const FINE = 150, c = 2 ** (-1 / n); // the curve is traced by x across its crown and by z down its sides
  const dist = (a, b) => Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]);
  const half = (w, sign, wide, near) => {
    const base = (x) => ({ x: sign * x, z: -depth * (1 - Math.min(1, x / w) ** n) ** (1 / n) });
    const moved = (p) => { if (shift) shift(p, sign); return p; };
    const crown = moved(base(0));
    // the flat: from the crown out to its edge, kept a little inside the section's own edge
    let f = Math.max(EDGE, Math.min(wide || 0, w - 4 * EDGE));
    if (limit) f = Math.max(EDGE, Math.min(f, limit(to3({ x: sign * f, z: crown.z }), sign) - 2 * EDGE));
    // (a tongue is level right across, so its edge is as deep as its crown)
    const lip = wide > 0 ? { x: sign * f, z: crown.z } : moved(base(f));
    // the rest: traced finely from the flat's edge to the section's edge
    const xs = [];
    for (let i = 0; i <= FINE; i++) { const x = (c * w * i) / FINE; if (x > f + 1e-9) xs.push(x); }
    for (const x of near || []) if (x > f + 1e-9 && x < c * w) xs.push(x);
    xs.sort((a, b) => a - b);
    const run = [lip, ...xs.map((x) => moved(base(x)))];
    for (let i = 1; i <= FINE; i++) { const z = c * (1 - i / FINE), x = w * (1 - z ** n) ** (1 / n); if (x > f + 1e-9) run.push(moved({ x: sign * x, z: -depth * z })); }
    let q = run.map(to3), end = run.length - 1, corner = { x: sign * w, z: 0 }, trimmed = false;
    const cutAt = (i, t) => { // keep up to a point part way along the step from i to i + 1
      const p = { x: run[i].x + (run[i + 1].x - run[i].x) * t, z: run[i].z + (run[i + 1].z - run[i].z) * t };
      run.length = i + 1; run.push(p); q = run.map(to3);
    };
    if (limit) {
      const over = (i) => sign * q[i][0] - limit(q[i], sign);
      for (let i = 0; i < end; i++) if (over(i + 1) > 0) { const a = over(i), b = over(i + 1); cutAt(i, a >= 0 ? 0 : -a / (b - a)); trimmed = true; break; }
      end = run.length - 1;
      if (trimmed) corner = { x: sign * limit(to3({ x: run[end].x, z: 0 }), sign), z: 0 };
    }
    if (!trimmed) { // leave a bare EDGE of the curve as the straight edge
      let back = 0;
      for (let i = end; i > 0; i--) { const d = dist(q[i], q[i - 1]); if (back + d >= EDGE) { cutAt(i - 1, 1 - (EDGE - back) / d); break; } back += d; }
    }
    const len = [0];
    for (let i = 1; i < q.length; i++) len.push(len[i - 1] + dist(q[i], q[i - 1]));
    const outer = [];
    for (let k = 0, i = 0; k <= OUTER_STEPS; k++) {
      const want = (len[len.length - 1] * k) / OUTER_STEPS;
      while (i < q.length - 2 && len[i + 1] < want) i++;
      const t = Math.max(0, Math.min(1, (want - len[i]) / (len[i + 1] - len[i] || 1))), a = q[i], b = q[i + 1], l = dist(a, b) || 1, dir = [(b[0] - a[0]) / l, (b[1] - a[1]) / l, (b[2] - a[2]) / l];
      outer.push({ p: { x: run[i].x + (run[i + 1].x - run[i].x) * t, z: run[i].z + (run[i + 1].z - run[i].z) * t }, p3: a.map((v, j) => v + (b[j] - v) * t), a: dir, b: dir });
    }
    // the flat itself: straight from the crown to its edge
    const c3 = to3(crown), l3 = to3(lip), fl = dist(c3, l3) || 1, fdir = l3.map((v, j) => (v - c3[j]) / fl), out = [];
    for (let k = 0; k < FLAT_STEPS; k++) { const t = k / FLAT_STEPS; out.push({ p: { x: crown.x + (lip.x - crown.x) * t, z: crown.z + (lip.z - crown.z) * t }, p3: c3.map((v, j) => v + (l3[j] - v) * t), a: fdir, b: fdir }); }
    outer[0].a = fdir; // at the flat's edge the curve arrives along the flat and leaves along the rest
    return { out: [...out, ...outer], corner }; // crown to edge; a = direction arriving (from the crown side), b = leaving
  };
  const L = half(left, -1, flat && flat.l, flat && flat.near), R = half(right, 1, flat && flat.r, flat && flat.near);
  // bass side, round to the crown, round to the treble side; directions all run bass to treble
  const neg = (d) => d.map((v) => -v);
  const all = [...L.out.slice(1).reverse().map((q) => ({ p: q.p, p3: q.p3, din: neg(q.b), dout: neg(q.a) })), { p: R.out[0].p, p3: R.out[0].p3, din: neg(L.out[0].b), dout: R.out[0].b }, ...R.out.slice(1).map((q) => ({ p: q.p, p3: q.p3, din: q.a, dout: q.b }))];
  const pts = [L.corner, ...all.map((q) => q.p), R.corner];
  return { pts, p3: [to3(L.corner), ...all.map((q) => q.p3), to3(R.corner)], din: all.map((q) => q.din), dout: all.map((q) => q.dout) };
}

// Turns a section that is square in all but name into an exact one, with square corners and a straight back, so
// that a block can be stitched on edge to edge. Every point stays where it was across the neck and only moves
// onto the back: a section with points spread afresh would twist the skin between it and the one before.
function squareOff(pts, p3, din, dout, left, right, depth, to3) {
  const m = pts.length - 1;
  pts.forEach((p, i) => { pts[i] = i === 0 ? { x: -left, z: 0 } : i === m ? { x: right, z: 0 } : { x: i === 1 ? -left : i === m - 1 ? right : Math.max(-left, Math.min(right, p.x)), z: -depth }; p3[i] = to3(pts[i]); });
  din.forEach((_, i) => { din[i] = dout[i] = [1, 0, 0]; });
}

// A drawn line: a curve through points, each with a handle on either side that sets the direction and
// reach of the curve there, as in a drawing program (cubic Bezier curves). `pts` are in order along the
// neck, each { s, v, hi, ho }: its place along from the nut, its value there, and its handles as
// [along, value] offsets from the point (`hi` reaching back toward the heel, `ho` forward). The line has
// to give one value at each place along the neck, so a handle can reach no farther along than the next
// point, and where two handles facing each other would pass, both are shortened until they meet.
// Returns value(s) for any place between the first and last point, and the handles as they are used.
function handleCurve(pts) {
  const segs = [];
  for (let i = 0; i < pts.length - 1; i++) {
    const a = pts[i], b = pts[i + 1], h = b.s - a.s;
    let o = [Math.max(0, Math.min(h, a.ho[0])), a.ho[1]], n = [Math.max(-h, Math.min(0, b.hi[0])), b.hi[1]];
    if (a.ho[0] > h) o[1] *= h / a.ho[0];
    if (b.hi[0] < -h) n[1] *= -h / b.hi[0];
    const over = (o[0] - n[0]) / h;
    if (over > 1) { o = [o[0] / over, o[1] / over]; n = [n[0] / over, n[1] / over]; }
    const S = [a.s, a.s + o[0], b.s + n[0], b.s], V = [a.v, a.v + o[1], b.v + n[1], b.v];
    const at = (c, t) => { const u = 1 - t; return u * u * u * c[0] + 3 * u * u * t * c[1] + 3 * u * t * t * c[2] + t * t * t * c[3]; };
    segs.push({ S, V, at, o, n });
  }
  const value = (sv) => {
    let i = 0; while (i < segs.length - 1 && sv > pts[i + 1].s) i++;
    const g = segs[i];
    let lo = 0, hi = 1; // the place along rises steadily from one end of the piece to the other, so halving finds it
    for (let k = 0; k < 44; k++) { const t = (lo + hi) / 2; if (g.at(g.S, t) < sv) lo = t; else hi = t; }
    return g.at(g.V, (lo + hi) / 2);
  };
  return { value, used: pts.map((p, i) => ({ hi: i ? segs[i - 1].n : null, ho: i < segs.length ? segs[i].o : null })) };
}
// a handle as stored with a point, if it has one: two finite numbers
const ownHandle = (h) => (Array.isArray(h) && h.length === 2 && Number.isFinite(+h[0]) && Number.isFinite(+h[1]) ? [+h[0], Math.max(-60, Math.min(60, +h[1]))] : null);

// The side view of the back, as drawn: a line through points, each `s` millimeters along from the nut
// (negative toward the heel) and standing `out` millimeters from the plain line of the back there (the
// line the back takes with no volute). A point may carry its own handles (`hi`, `ho`: see handleCurve);
// a point without them gets handles that make the line smooth, level where it leaves and rejoins the
// plain line, never overshooting between two points, and turning sharply only at a corner (k: 'c').
// Returns out(s): nothing outside the points.
// `freeStart` leaves the first point where it was drawn (a tongue's tip stands proud); otherwise both
// ends sit on the plain line.
export function sideLine(points, { freeStart = false, min = -150, max = 78 } = {}) {
  const pts = (points || []).map((p) => ({ s: Math.max(min, Math.min(max, +p.s || 0)), out: Math.max(-6, Math.min(15, +p.out || 0)), k: p.k === 'c' ? 'c' : 's', hi: ownHandle(p.hi), ho: ownHandle(p.ho) })).sort((a, b) => a.s - b.s);
  for (let i = pts.length - 1; i > 0; i--) if (pts[i].s - pts[i - 1].s < 1) pts.splice(i, 1); // two points on one spot
  if (pts.length < 2) return null;
  const last = pts.length - 1;
  pts[last].out = 0; if (!freeStart) pts[0].out = 0;
  // the slope arriving at and leaving each point, for a point with no handles of its own
  const sec = []; for (let i = 0; i < last; i++) sec.push((pts[i + 1].out - pts[i].out) / (pts[i + 1].s - pts[i].s));
  const run = pts.map((p, i) => {
    let din = 0, dout = 0;
    if (i > 0 && i < last) {
      if (p.k === 'c') { din = sec[i - 1]; dout = sec[i]; } else {
        const a = sec[i - 1], b = sec[i], ha = p.s - pts[i - 1].s, hb = pts[i + 1].s - p.s;
        din = dout = a * b <= 0 ? 0 : (3 * (ha + hb)) / ((2 * hb + ha) / a + (hb + 2 * ha) / b); // level over a crest, never past either neighbor
      }
    }
    const back = i ? (p.s - pts[i - 1].s) / 3 : 0, fwd = i < last ? (pts[i + 1].s - p.s) / 3 : 0;
    return { s: p.s, v: p.out, hi: p.hi || [-back, -din * back], ho: p.ho || [fwd, dout * fwd] };
  });
  const curve = handleCurve(run);
  const out = (sv) => (sv <= pts[0].s ? (freeStart ? pts[0].out : 0) : sv >= pts[last].s ? 0 : curve.value(sv));
  let crest = 0; for (let i = 1; i <= last; i++) if (Math.abs(pts[i].out) > Math.abs(pts[crest].out)) crest = i;
  return { points: pts, used: curve.used, out, from: pts[0].s, to: pts[last].s, crest: pts[crest].s };
}

// The tongue's outline, as drawn: half its width at each place along from the nut, through points
// { s, w, k } that may carry their own handles (`hi`, `ho`: see handleCurve). The first point is the tip
// (no width there). Without handles of its own, a tip left smooth is round (its handle points straight
// across the neck, so the outline leaves it square to the centerline, like the end of a U) and a tip made
// a corner (k: 'c') is pointed; between the other points the line is smooth, never overshoots, and turns
// sharply only at a corner.
export function tongueOutline(points, { min = -150, max = 78 } = {}) {
  const pts = (points || []).map((p) => ({ s: Math.max(min, Math.min(max, +p.s || 0)), w: Math.max(0.5, Math.min(60, +p.w || 0)), k: p.k === 'c' ? 'c' : 's', hi: ownHandle(p.hi), ho: ownHandle(p.ho) })).sort((a, b) => a.s - b.s);
  for (let i = pts.length - 1; i > 0; i--) if (pts[i].s - pts[i - 1].s < 1) pts.splice(i, 1);
  if (pts.length < 2) return null;
  const last = pts.length - 1, round = pts[0].k !== 'c';
  pts[0].w = 0;
  const sec = []; for (let i = 0; i < last; i++) sec.push((pts[i + 1].w - pts[i].w) / (pts[i + 1].s - pts[i].s));
  const run = pts.map((p, i) => {
    const back = i ? (p.s - pts[i - 1].s) / 3 : 0, fwd = i < last ? (pts[i + 1].s - p.s) / 3 : 0;
    if (i === 0) return { s: p.s, v: 0, hi: [0, 0], ho: p.ho || (round ? [0, 0.55 * pts[1].w] : [fwd, sec[0] * fwd]) };
    let din = 0, dout = 0; // (it arrives at its last point running straight along the neck)
    if (i < last) {
      if (p.k === 'c') { din = sec[i - 1]; dout = sec[i]; } else {
        const a = sec[i - 1], b = sec[i], ha = p.s - pts[i - 1].s, hb = pts[i + 1].s - p.s;
        din = dout = a * b <= 0 ? 0 : (3 * (ha + hb)) / ((2 * hb + ha) / a + (hb + 2 * ha) / b);
      }
    }
    return { s: p.s, v: p.w, hi: p.hi || [-back, -din * back], ho: p.ho || [fwd, dout * fwd] };
  });
  const curve = handleCurve(run);
  const half = (sv) => (sv <= pts[0].s ? 0 : sv >= pts[last].s ? pts[last].w : Math.max(0, curve.value(sv)));
  return { points: pts, used: curve.used, half, from: pts[0].s, to: pts[last].s, round: pts[0].ho ? Math.abs(pts[0].ho[0]) < 0.3 * Math.abs(pts[0].ho[1]) : round };
}

// Area of that cross-section (the back curve closed by the flat top).
const sectionArea = (pts) => Math.abs(signedArea(pts.map((p) => ({ x: p.x, y: p.z }))));

// Returns null when the design has no neck shape. Otherwise:
//   { top, heelBottom, heelDepth, shaftEnd, sections: [{ y, half, depth, n, pts }], heel: polygon, volume, ... }
export function buildNeck(design, g) {
  const nk = design.neck, b = nk.back;
  if (!b) return null;
  const T = design.body.thickness;
  const top = T + nk.heelStandProud, heelDepth = nk.pocketDepth + nk.heelStandProud;
  const board = Math.max(0, b.board), fullness = Math.max(1.2, Math.min(6, b.fullness));
  const d1 = Math.max(3, b.t1 - board), d12 = Math.max(3, b.t12 - board);
  const y1 = g.nutY - fretDistance(nk.scale, 1), y12 = g.nutY - fretDistance(nk.scale, 12);
  const shaftEnd = g.heelY + nk.pocketLength; // where the neck leaves the pocket: the heel block starts here
  const blend = Math.max(5, Math.min(b.blend, g.nutY - shaftEnd - 10));
  const shaftDepth = (y) => (y >= y1 ? d1 : y <= y12 ? d12 : d1 + ((d12 - d1) * (y1 - y)) / (y1 - y12));
  // width: straight from the nut width to the pocket's width at the point where the neck enters the body
  const mouthHalf = g.pocketHalf(shaftEnd);
  const halfAt = (y) => (y <= shaftEnd ? mouthHalf : nk.nutWidth / 2 + ((mouthHalf - nk.nutWidth / 2) * (g.nutY - y)) / (g.nutY - shaftEnd));
  // 0 on the shaft, rising to 1 where the neck meets the heel block
  const toHeel = (y) => Math.max(0, Math.min(1, (shaftEnd + blend - y) / blend));
  // ---- headstock, transition and volute ----
  const h = nk.head && nk.head.on ? nk.head : null;
  const ease = (u) => { const s = Math.max(0, Math.min(1, u)); return s * s * (3 - 2 * s); };
  let head = null, zBack = null;
  if (h) {
    // Two kinds of headstock. Angled: tilted back from the nut. Flat: level with the neck, its face stepped
    // down below the neck's top, reached from the nut by a scoop (a hollow that is an arc of a circle seen
    // from the side and straight across, as a sanding drum leaves it), level where it meets the face.
    const level = h.kind === 'flat';
    const ang = level ? 0 : (Math.max(1, Math.min(25, h.angle)) * Math.PI) / 180, sin = Math.sin(ang), cos = Math.cos(ang), tan = sin / cos;
    const drop = level ? Math.max(0, Math.min(15, h.drop)) : 0, scoop = level ? Math.max(5, Math.min(60, h.scoop)) : 0;
    const scoopRadius = drop > 0 ? (scoop * scoop + drop * drop) / (2 * drop) : 0;
    // how far the face is below the neck's top at a place past the nut
    // The scoop begins where the fretboard ends. That is the nut line until a nut has been read from a
    // Fretboard Designer file; with one, it is the fretboard's end past the nut line (the back of the nut,
    // or the end of its shelf), so the face stays level under the nut and the board.
    const nut = cleanNut(nk.nut), lead = level && nut.thickness > 0 ? Math.min(nut.boardPast, 40) : 0;
    const scoopAt = (v) => (!(drop > 0) || v <= 0 ? 0 : v >= scoop ? drop : drop - (scoopRadius - Math.sqrt(scoopRadius * scoopRadius - (scoop - v) * (scoop - v))));
    const ramp = (v) => scoopAt(v - lead);
    const thick = Math.max(6, Math.min(30, h.thickness)), rise = Math.max(0, Math.min(15, h.voluteHeight)), run = Math.max(5, Math.min(120, h.voluteLength));
    // the volute's length on the headstock side of the nut (it has to be gone by the end of the transition)
    const fallAsked = Math.max(5, Math.min(120, h.voluteAhead));
    const peaked = h.voluteStyle === 'peak', flatStyle = h.voluteStyle === 'tongue';
    // the outline at its true shape, its ends pinned to the corners of the nut
    const nodes = h.outline.nodes.map((q) => ({ ...q })), last = nodes.length - 1;
    nodes[0] = { ...nodes[0], x: -nk.nutWidth / 2, y: 0 }; nodes[last] = { ...nodes[last], x: nk.nutWidth / 2, y: 0 };
    const poly = flattenNodes(nodes, false, 0.02);
    const length = Math.max(...poly.map((p) => p.y));
    // the transition length, measured along the headstock's face from the nut
    // (on a flat headstock it is never shorter than the scoop: the face must be level before the flat begins)
    const reach = Math.max(level ? lead + scoop + 5 : 0, Math.max(20, Math.min(h.transition, 80, length * 0.6)));
    // The volute, the tongue's rise and a drawn side view all have to be gone by `lineEnd`: the place along
    // the neck where the centerline of the last leaning section meets the back. (On an angled headstock
    // that is a little short of the transition length, because that section leans back toward the nut.)
    const lineEnd = Math.max(5, Math.min(reach - 2, reach * cos - thick * sin - 1));
    const fall = Math.min(fallAsked, lineEnd);
    const behind = reach / 3;                       // the back starts to turn this far behind the nut
    const ahead = Math.max(5, reach * cos - thick * sin); // and has become the headstock's back this far past it
    // a point of the headstock: x across, v along its face from the nut, w down into it from its face
    const place = (x, v, w) => ({ x, y: g.nutY + v * cos - w * sin, z: top - v * sin - w * cos });
    // the side view of the back without the volute, as a height at each place along the neck
    zBack = (y) => {
      const zn = top - shaftDepth(Math.min(y, g.nutY)), zh = top - (y - g.nutY) * tan - thick / cos - drop;
      return zn + ease((y - (g.nutY - behind)) / (behind + ahead)) * (zh - zn);
    };
    // The volute: a mound on the crown of the back, highest on the centerline under the nut. `along` is
    // the distance from the nut as a fraction of the volute's length on that side (the two sides have
    // their own lengths); `across` is the distance from the centerline as a fraction of the nut's half
    // width. It dies away to nothing, and level, all round its rim: at the neck's edges, and along a
    // rounded line toward the heel and toward the headstock.
    //
    // Across the neck it is a broad swell, not a ridge: `wide` is the share of the neck's width over which it
    // still stands at least half its height. That is what makes its foot, seen from behind, a wide U with its
    // round end toward the heel, where the web between thumb and first finger sits. (The first version fell away
    // from the centerline in a plain circle, which came out as a narrow lump on the crown.)
    const wide = Math.max(0.55, Math.min(0.92, h.voluteWidth > 0 ? h.voluteWidth : 0.8));
    const halfAcross = peaked ? 1 - 0.5 ** (1 / 1.5) : Math.sqrt(1 - Math.SQRT1_2); // where the height below falls to one half
    const power = Math.max(1, Math.log(halfAcross) / Math.log(wide)), spreadOut = (across) => Math.min(1, across) ** power;
    // and its length shortens toward the neck's edges, to half at the edge: the round end of the U
    const toe = (across) => Math.sqrt(1 - 0.75 * Math.min(1, across) ** 2);
    const bump = (along, acrossRaw) => {
      const across = spreadOut(acrossRaw), r = Math.hypot(along / toe(acrossRaw), across);
      if (!(rise > 0) || r >= 1 || flatStyle) return 0;
      return rise * (peaked ? (1 - r) ** 1.5 : (1 - r * r) ** 2);
    };
    // With the side view drawn, the drawn line takes the place of the volute's height, lengths and shape.
    // It gives how far the back stands out along the centerline; away from the centerline that falls off
    // the same way the mound does, so its foot is still a rounded line and it still arrives level at the
    // neck's edges. (For a tongue the drawn line is the height of the tongue's flat instead.)
    const side = h.side && h.side.on ? sideLine(h.side.points, { freeStart: flatStyle, max: lineEnd }) : null;
    const swell = (sv, acrossRaw) => {
      if (flatStyle) return 0; // a tongue is not a mound: its height is handled with its flat
      if (!side) return bump(sv < 0 ? -sv / run : sv / fall, acrossRaw);
      const across = spreadOut(acrossRaw);
      // The drawn line can have a different shape on each side of its highest point. Away from the
      // centerline the two are blended by direction (all heel-side shape looking toward the heel, all
      // headstock-side shape looking toward the headstock, half and half straight across), so the
      // surface has no crease where the two sides meet.
      const toHeel = side.crest - side.from, toHead = side.to - side.crest;
      const a = (sv < side.crest ? (sv - side.crest) / toHeel : (sv - side.crest) / toHead) / toe(acrossRaw), r = Math.hypot(a, across);
      if (r >= 1) return 0;
      if (r < 1e-9) return side.out(side.crest);
      const w = (1 + a / r) / 2;
      return (1 - w) * side.out(side.crest - r * toHeel) + w * side.out(side.crest + r * toHead);
    };
    // Under the volute the shoulders fill out as well as the crown, so the whole back rises to it as one and
    // not only its middle: the section goes from the neck's own fullness toward VOLUTE_FULL as the swell
    // rises. (In full at 4 mm of height, the starting volute; in proportion below that; past the nut it
    // carries on from what it has there.)
    const VOLUTE_FULL = 3.4;
    let crest = 0; if (!flatStyle) for (let q = side ? side.from : -run; q <= lineEnd; q += 0.5) crest = Math.max(crest, swell(q, 0));
    const fullAt = (sv) => (flatStyle ? fullness : fuller(fullness, Math.max(fullness, VOLUTE_FULL), Math.max(0, swell(Math.min(0, sv), 0)) / Math.max(4, crest)));
    // the outline's reach to the bass and treble sides at a place along the face
    const widths = (v) => {
      if (v <= 1e-9) return { l: nk.nutWidth / 2, r: nk.nutWidth / 2 };
      let x0 = Infinity, x1 = -Infinity;
      for (let i = 0, m = poly.length; i < m; i++) {
        const p = poly[i], q = poly[(i + 1) % m];
        if ((p.y - v) * (q.y - v) > 0 || p.y === q.y) continue;
        const x = p.x + ((q.x - p.x) * (v - p.y)) / (q.y - p.y);
        if (x < x0) x0 = x; if (x > x1) x1 = x;
      }
      return x1 > x0 ? { l: Math.max(0, -x0), r: Math.max(0, x1) } : { l: 0, r: 0 };
    };
    // Cross-sections past the nut. Each lies in a plane across the neck that leans back a little more than
    // the one before, from upright at the nut to square with the headstock's face.
    // The lean grows smoothly from nothing at the nut to the full angle over `fan`, so the sections turn
    // without a jerk at either end (a jerk shows as a faint line across a flat surface). `fan` is long
    // enough that no two sections cross anywhere within 30 mm below the face.
    const fan = ang > 0 ? Math.min(reach, (1.5 * ang) / 0.03) : 1, nutHalf = nk.nutWidth / 2;
    // Each section is drawn wider than the headstock and then trimmed to the outline, the way a headstock is
    // sawn to its outline and its back carved after: the edge of the headstock is thin at the nut and reaches
    // full thickness as the carve runs out (`edgeShare` is how much of the thickness it has reached).
    // The width a section is drawn from is not the outline's own width there but a smooth line that stays
    // outside it (`roomy`). An outline that waists in and flares out again would otherwise pull the back of
    // the neck in and out with it, which left hollows and ridges beside the volute.
    // Both start a little behind the nut, not at it (`lead2`), so the neck's sides are already squaring up as
    // they reach the nut and nothing marks the nut line on the back: a flare that began at the nut showed as a
    // hard line across it.
    const REACH = 6, grid = 0.25, lead2 = Math.max(behind, 2 * REACH), most = { l: [], r: [] };
    { let l = nutHalf, r = nutHalf; for (let v = 0; v <= reach + 4 * REACH; v += grid) { const w = widths(Math.min(v, length)); l = Math.max(l, w.l); r = Math.max(r, w.r); most.l.push(l - nutHalf); most.r.push(r - nutHalf); } }
    // how far outside the nut's own width the back is drawn from at a place along the neck, on one side
    const roomy = (sv, key) => {
      const row = most[key], at = (q) => (q <= 0 ? 0 : row[Math.min(row.length - 1, Math.ceil(q / grid))]);
      let sum = 0, weight = 0;
      for (let k = -12; k <= 12; k++) { const c = Math.cos((k * Math.PI) / 26) ** 2; sum += c * at(sv + REACH + (k * REACH) / 12); weight += c; }
      return sum / weight;
    };
    // (the power brings the edge on a little sooner, so it already has some height at the nut on a side where the
    // outline does not flare: a cut that only grazes the round back jumps in height wherever the outline waists in)
    const edgeShare = (sv) => glide((sv + lead2) / (reach + lead2)) ** 0.6;
    // half the width a section is drawn at, before it is sawn to the neck's sides or the headstock's outline
    const drawn = (sv, key, half, n) => { const e = half + roomy(sv, key); return Math.min(4 * e, drawnWide(e, n, edgeShare(sv))); };
    const SPARE = Math.min(14, 0.3 * reach);
    // (the edge is square to the headstock's face; over the first 10 mm it eases into that from the neck's own upright sides)
    const limitAt = (v) => (q, sign) => {
      const square = (q[1] - g.nutY) * cos - (q[2] - top) * sin, at = v + (square - v) * glide(v / 10), lim = at <= 0 ? { l: nutHalf, r: nutHalf } : widths(Math.min(at, reach));
      return sign < 0 ? lim.l : lim.r;
    };
    // The tongue: the flat of the headstock's back carried down the back of the neck to a rounded or
    // pointed tip, with a crisp edge. It is drawn in plan (x across, s along from the nut): from its tip
    // behind the nut it widens to most of the neck's width at the nut, then quickly on out to the
    // headstock's full width, so that the whole back of the headstock is one flat. Behind the nut it stands `rise` out from the crown of the neck's
    // back; past the nut that fades away as the back becomes the headstock's own. Outside its edge the
    // surface falls back to the neck's round back through a cove: a quarter circle in section, upright at
    // the tongue's edge and running out level into the neck.
    let tongue = null;
    const line = flatStyle && h.tongueLine && h.tongueLine.on ? tongueOutline(h.tongueLine.points, { max: reach - 2 }) : null;
    if (flatStyle) {
      const cove = Math.max(2, Math.min(25, h.tongueCove)), pw = line ? (line.round ? 2 : 1.3) : h.tongueTip === 'point' ? 1.3 : 2;
      const tip = line ? line.from : side ? Math.min(-2, side.from) : -run, atNut = line ? line.half(0) : 0.8 * nutHalf;
      const spread = Math.min(reach, Math.max(1.5 * cove, 0.95 * reach)); // past the nut (or past the end of a drawn outline) it reaches the headstock's full width within this length
      const halfOf = (sv, sign) => {
        if (sv <= tip) return 0;
        const full = (from, at) => { // in step with the headstock's own flare, from the share of its width the tongue has there out past its edge
          const W = (q) => { const w = widths(Math.min(q, reach)); return sign < 0 ? w.l : w.r; }, share = at / Math.max(1, from > 0 ? W(from) : nutHalf), t = (sv - from) / spread;
          return W(sv) * (share + (1 - share) * ease(t)) + SPARE * glide((t - 0.35) / 0.65);
        };
        if (line) return sv <= line.to ? line.half(sv) : full(line.to, line.half(line.to));
        if (sv <= 0) { const t = (sv - tip) / -tip; return atNut * (1 - (1 - t) ** pw) ** (1 / pw); }
        return full(0, atNut);
      };
      const edge = [];
      for (const sign of [-1, 1]) {
        const side = [];
        for (let k = 0; k <= 120; k++) { const sv = tip - (tip * k * k) / 14400; side.push([sign * halfOf(sv, sign), sv]); }
        for (let k = 1; k <= 40; k++) { const sv = (reach * k) / 40; side.push([sign * halfOf(sv, sign), sv]); }
        side.push([side[side.length - 1][0], reach + 50]);
        edge.push(side);
      }
      const away = (x, sv) => {
        let best = Infinity;
        for (const side of edge) for (let i = 0; i < side.length - 1; i++) {
          const a = side[i], b = side[i + 1];
          if ((a[1] > sv + cove && b[1] > sv + cove) || (a[1] < sv - cove && b[1] < sv - cove)) continue; // too far along to matter
          const dx = b[0] - a[0], dy = b[1] - a[1], t = Math.max(0, Math.min(1, ((x - a[0]) * dx + (sv - a[1]) * dy) / (dx * dx + dy * dy || 1)));
          const d = Math.hypot(x - a[0] - t * dx, sv - a[1] - t * dy);
          if (d < best) best = d;
        }
        return best;
      };
      const inside = (x, sv) => sv > tip && x > -halfOf(sv, -1) && x < halfOf(sv, 1);
      const proud = (sv) => (side ? side.out(sv) : rise * (sv <= 0 ? 1 : 1 - ease(sv / lineEnd)));
      const wall = (u) => (u >= 1 ? 0 : 1 - Math.sqrt(1 - (1 - u) * (1 - u)));
      // The cove is as wide as set where there is room, and narrower where the tongue's edge is close to
      // the edge of the neck or headstock (`room` is the half-width there), so that it always runs out
      // before that edge and never leaves a step on it.
      const coveAt = (sv, sign, room) => Math.max(0.3, Math.min(cove, room - halfOf(sv, sign) - 0.5));
      // depth of the back at a place: `round` is the neck's round back there, `crown` its depth on the centerline
      // (`lift`: how far the tongue's flat stands out there, when the caller has worked it out; left out, it is proud(sv))
      const depthAt = (x, sv, round, crown, room, lift = proud(sv)) => (inside(x, sv) ? crown + lift : round + (crown + lift - round) * wall(away(x, sv) / coveAt(sv, x < 0 ? -1 : 1, room)));
      const flatAt = (sv) => {
        const l = halfOf(sv, -1), r = halfOf(sv, 1), near = [];
        for (let k = 1; k <= 30; k++) { const d = (cove * k * k) / 900; near.push(l + d, r + d); }
        return { l, r, near };
      };
      tongue = { line, tip, cove, spread, atNut, pointed: pw < 2, halfOf, inside, away, proud, coveAt, depthAt, flatAt, from: tip - cove - 1 };
    }
    // how far the back stands out on the centerline at a place along the neck: the tongue's flat, or the volute's crown
    const centerOut = (sv) => (tongue ? (sv < tongue.tip ? tongue.depthAt(0, sv, 0, 0, nutHalf) : tongue.proud(sv)) : swell(sv, 0));
    const station = (v) => {
      const th = ang * ease(v / fan), st = Math.sin(th), ct = Math.cos(th);
      const oy = g.nutY + v * cos, oz = top - v * sin - ramp(v);
      let base;
      if (v >= reach) base = thick;
      else {
        let lo = 0, hi = 90; // where this plane's centerline meets the back
        for (let k = 0; k < 50; k++) { const t = (lo + hi) / 2; if (oz - t * ct > zBack(oy - t * st)) lo = t; else hi = t; }
        base = (lo + hi) / 2;
      }
      // How far the back stands out on the centerline here. The side view of the back is one curve: the
      // plain line of the back, less how far the volute (or the tongue's flat) stands out at each place
      // along the neck. This section leans, so its centerline meets that curve a little way from where
      // the section meets the face: find where, so that the crown of every section lies exactly on the
      // curve, and the line drawn in the side view is the line the neck is built to.
      let lift = 0, sHit = v;
      if (v < reach) {
        let lo = 0, hi = 90;
        for (let k = 0; k < 50; k++) { const t = (lo + hi) / 2, y = oy - t * st; if (oz - t * ct > zBack(y) - centerOut(y - g.nutY)) lo = t; else hi = t; }
        lift = (lo + hi) / 2 - base; sHit = oy - ((lo + hi) / 2) * st - g.nutY;
      }
      // away from the centerline the volute falls off as it does at that place along the neck, scaled so the crown is exact
      const here = swell(sHit, 0), scale = Math.abs(here) > 1e-9 ? lift / here : 1;
      const w = widths(Math.min(v, reach)), n = fuller(fullAt(0), SQUARE, ease(v / reach));
      const el = nutHalf + roomy(v, 'l'), er = nutHalf + roomy(v, 'r'), wl = drawn(v, 'l', nutHalf, n), wr = drawn(v, 'r', nutHalf, n);
      const to3 = (p) => [p.x, oy + p.z * st, oz + p.z * ct];
      const shift = tongue ? (p) => { p.z = -tongue.depthAt(p.x, v, -p.z, base, p.x < 0 ? w.l : w.r, lift); } : (p) => { p.z -= scale * swell(sHit, Math.abs(p.x) / (p.x < 0 ? el : er)); };
      const { pts, p3, din, dout } = sampled(wl, base, n, wr, shift, to3, limitAt(v), tongue ? tongue.flatAt(v) : null);
      if (v >= reach) {
        // the end of the transition is the flat part's own section, exactly
        squareOff(pts, p3, din, dout, w.l, w.r, thick, to3);
      }
      return { v, y: oy, left: w.l, right: w.r, base, depth: base + lift, lift, n, pts, din, dout, p3 };
    };
    // a section every STRIP through the transition
    const count = Math.max(8, Math.round(reach / STRIP)), vs = [];
    for (let k = 0; k <= count; k++) vs.push((reach * k) / count);
    // (worked out only when something asks for them: the drawing of the outline does not need them)
    let made = null;
    const sectionsOf = () => made || (made = vs.map((v) => station(v)));
    // the flat part: the outline from the end of the transition on
    const slab = [];
    for (let i = 0, m = poly.length; i < m; i++) {
      const p = poly[i], q = poly[(i + 1) % m], pin = p.y >= reach, qin = q.y >= reach;
      if (pin) slab.push(p);
      if (pin !== qin) slab.push({ x: p.x + ((q.x - p.x) * (reach - p.y)) / (q.y - p.y), y: reach });
    }
    // (an outline point lying exactly on that line would otherwise appear twice)
    for (let i = slab.length - 1; i >= 0; i--) { const a = slab[i], b = slab[(i + 1) % slab.length]; if (Math.hypot(a.x - b.x, a.y - b.y) < 1e-6) slab.splice(i, 1); }
    // Tuner holes: straight through the headstock, square to its face (see model/tuners.js).
    const tuners = buildTuners(h.tuners, { strings: g.strings, cos, poly, length });
    // a point of the headstock past the transition: x across, v along its face from the nut, w down into it from its face
    const spot = (x, v, w) => (level ? { x, y: g.nutY + v, z: top - ramp(v) - w } : place(x, v, w));
    head = { fullAt, wide, drawn, roomy, edgeShare, lead: lead2, lineEnd, tuners, spot, centerOut, side, swell, backFrom: Math.max(tongue ? -tongue.from : side ? -side.from : run, lead2), tongue, ang, sin, cos, tan, thick, rise, run, fall, peaked, reach, behind, ahead, backZ: zBack, bump, widths, at: (v) => station(v), nodes, poly, slab, length, place, get sections() { return sectionsOf(); }, faceZ: (y) => top - (y - g.nutY) * tan - ramp(y - g.nutY), level, drop, scoop, scoopFrom: lead, line };
  }
  const at = (y) => {
    // Into the heel: the back deepens to the heel's depth and its curve is drawn wider and wider, sawn off at
    // the neck's sides. The sides so start as nothing where the blend begins and climb as the round runs out:
    // the neck stays round for the hand most of the way and is only square where it meets the block.
    const s = toHeel(y), base = head ? top - zBack(y) : shaftDepth(y), depth = base + (heelDepth - base) * glide(s);
    const own = head ? head.fullAt(y - g.nutY) : fullness, n = fuller(own, Math.max(own, 4), glide(s)), share = glide(s) ** 1.5;
    const half = halfAt(y);
    const to3 = (p) => [p.x, y, top + p.z];
    const sv = y - g.nutY, tg = head && head.tongue && sv > head.tongue.from ? head.tongue : null;
    const flare = head && sv > -head.lead ? head : null; // the last stretch before the nut, already squaring up for the headstock
    const el = half + (flare ? head.roomy(sv, 'l') : 0), er = half + (flare ? head.roomy(sv, 'r') : 0);
    const shift = tg ? (p) => { p.z = -tg.depthAt(p.x, sv, -p.z, depth, half); } : head ? (p) => { p.z -= head.swell(sv, Math.abs(p.x) / (p.x < 0 ? el : er)); } : null;
    // half the width each side is drawn at, and whether the cut that leaves at the neck's side is tall enough to
    // be an edge yet: judged by its own height, so the edge starts as nothing and never appears all at once
    const heelTo = Math.min(4 * half, drawnWide(half, n, share)), key = { [-1]: 'l', 1: 'r' };
    const side = (sign) => { const w = Math.max(heelTo, flare ? head.drawn(sv, key[sign], half, n) : 0); return depth * (1 - (half / w) ** n) ** (1 / n) > 2 * EDGE ? w : half; };
    const L = side(-1), R = side(1);
    const { pts, p3, din, dout } = sampled(L, depth, n, R, shift, to3, L > half || R > half ? (q, sign) => ((sign < 0 ? L : R) > half ? half : Infinity) : null, tg ? tg.flatAt(sv) : null);
    if (y <= shaftEnd + 1e-9) squareOff(pts, p3, din, dout, half, half, heelDepth, to3); // the heel block's own section, exactly
    return { y, half, base: depth, depth: tg ? tg.depthAt(0, sv, depth, depth, half) : depth + (head ? head.swell(sv, 0) : 0), n, pts, p3, din, dout };
  };
  // Stations: one every STRIP where the shape is changing (the volute, the turn into the headstock, the
  // blend into the heel), and every 10 mm along the plain shaft, with one at each of the 1st and 12th
  // frets where its taper changes.
  const ys = [], blendTop = shaftEnd + blend;
  let from = g.nutY;
  if (head) {
    from = g.nutY - head.backFrom;
    const k = Math.round((g.nutY - from) / STRIP);
    for (let i = 0; i < k; i++) ys.push(g.nutY - ((g.nutY - from) * i) / k);
  }
  const plain = [y1, y12].filter((y) => y < from - 1 && y > blendTop + 1);
  for (let y = from; y > blendTop + 1e-6; y -= 10) plain.push(y);
  ys.push(...plain.sort((a, b) => b - a).filter((y, i, a) => !i || a[i - 1] - y > 0.5));
  const kb = Math.max(8, Math.round(blend / STRIP));
  for (let i = 0; i <= kb; i++) ys.push(blendTop - (blend * i) / kb);
  let shaftMade = null;
  const sectionsOf = () => shaftMade || (shaftMade = ys.map(at)); // worked out only when asked for
  // the heel block: the pocket's own outline from its end wall up to where the shaft meets it
  const heel = g.pocketTo(shaftEnd);
  // volume: the shaft by its cross-sections, plus the heel block, plus the headstock (the transition as
  // the closed shape its cross-sections make when joined by straight lines, and the slab past it)
  const measure = () => {
    let shaft = 0;
    const sections = sectionsOf();
    for (let i = 0; i < sections.length - 1; i++) {
      const a = sectionArea(sections[i].pts), c = sectionArea(sections[i + 1].pts);
      shaft += ((a + c + Math.sqrt(a * c)) / 3) * (sections[i].y - sections[i + 1].y);
    }
    let headVolume = 0;
    if (head) {
      const S = head.sections, m = S[0].p3.length, o = S[0].p3[0];
      let six = 0;
      const tri = (a, b, c) => {
        const ax = a[0] - o[0], ay = a[1] - o[1], az = a[2] - o[2], bx = b[0] - o[0], by = b[1] - o[1], bz = b[2] - o[2], cx = c[0] - o[0], cy = c[1] - o[1], cz = c[2] - o[2];
        six += ax * (by * cz - bz * cy) - ay * (bx * cz - bz * cx) + az * (bx * cy - by * cx);
      };
      for (let i = 0; i < S.length - 1; i++) {
        const a = S[i].p3, b = S[i + 1].p3;
        for (let j = 0; j < m; j++) { const k = (j + 1) % m; tri(a[j], b[j], b[k]); tri(a[j], b[k], a[k]); } // k wraps: the flat top closes it
      }
      const first = S[0].p3, end = S[S.length - 1].p3;
      for (let j = 1; j < m - 1; j++) { tri(first[0], first[j], first[j + 1]); tri(end[0], end[j + 1], end[j]); }
      headVolume = Math.abs(six) / 6 + Math.abs(signedArea(head.slab)) * head.thick;
    }
    const heelVolume = Math.abs(signedArea(heel)) * heelDepth;
    return { volume: shaft + heelVolume + headVolume, shaftVolume: shaft, heelVolume, headVolume };
  };
  let measured = null;
  return {
    top, heelBottom: top - heelDepth, heelDepth, shaftEnd, blend, board, fullness, d1, d12, y1, y12, at, get sections() { return sectionsOf(); }, heel, halfAt, head,
    length: g.nutY - g.heelY, nutY: g.nutY,
    // worked out only when asked for: it takes a moment, and the drawing does not need it
    get volume() { if (!measured) measured = measure(); return measured.volume; },
    get parts() { if (!measured) measured = measure(); return measured; },
  };
}
