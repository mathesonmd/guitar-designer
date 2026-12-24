// Inlays the standalone Fretboard Designer does not have: trapezoids with their wide end toward the nut, and
// shapes from a drawing. engine.js is that program's code word for word and stays as it is, so these are
// worked out here and added to the files it writes. A fretboard that uses neither gets the engine's own file,
// untouched.
//
//   p.inlayTrapFlip   the wide end of a trapezoid is the one toward the nut
//   p.inlayStyle      'custom': p.inlayArt = {
//       shapes: [{ name, polys: [[{x, y}…]…] }]   millimeters about the middle of each shape, +y toward the nut
//       frets:  [3, 5, …]                         the frets that carry one
//       picks:  { 5: 2, 7: -1 }                   which shape a fret gets, where it is not simply the next one (-1: none)
//       fit:    true to size each to its fret gap, false for the size it was drawn at
//       len, inset (millimeters), scale, turn     length as a part of the gap; margin to each edge; size when not fitted; degrees
//     }
import { computeDesign, inlayGeom, toDXF, toSVG, toBuildFile, UNIT_PER_IN } from './engine.js';

export const MARKER_FRETS = [3, 5, 7, 9, 12, 15, 17, 19, 21, 24];
export const ART_START = { fit: true, len: 0.62, inset: 4, scale: 1, turn: 0 };
export const ownInlays = (p) => (p.inlayStyle === 'custom' && !!p.inlayArt) || (p.inlayStyle === 'trapezoids' && !!p.inlayTrapFlip);

const add = (a, b) => ({ x: a.x + b.x, y: a.y + b.y }), mul = (a, s) => ({ x: a.x * s, y: a.y * s }), sub = (a, b) => ({ x: a.x - b.x, y: a.y - b.y });
const len = (a) => Math.hypot(a.x, a.y), unit = (a) => mul(a, 1 / (len(a) || 1));

// The space in front of a fret: its middle, which way the neck runs there, and the two frets' directions and half widths.
function gapAt(d, m) {
  const a = d.frets.find((f) => f.n === m - 1), b = d.frets.find((f) => f.n === m);
  const near = a || (m === 1 && d.nutLine ? { left: d.nutLine[0], right: d.nutLine[1] } : null);
  if (!near || !b) return null;
  const mid = (f) => mul(add(f.left, f.right), 0.5), c0 = mid(near), c1 = mid(b);
  return { center: mul(add(c0, c1), 0.5), along: unit(sub(c1, c0)), gap: len(sub(c1, c0)), acrossN: unit(sub(near.right, near.left)), acrossS: unit(sub(b.right, b.left)), halfN: len(sub(near.right, near.left)) / 2, halfS: len(sub(b.right, b.left)) / 2 };
}

function flippedTrapezoid(p, q) {
  const small = 0.04 * UNIT_PER_IN[p.units], half = (q.gap / 2) * Math.min(Math.max(Number(p.inlayBlockLen) || 0.62, 0.1), 0.96), t = Math.min(Math.max(Number(p.inlayTrapTaper) || 0.7, 0.15), 1);
  const wn = Math.max(Math.min(q.halfN, q.halfS) - (Number(p.inlayBlockInset) || 0.18), small), ws = wn * t;
  const n = sub(q.center, mul(q.along, half)), s = add(q.center, mul(q.along, half));
  return [sub(n, mul(q.acrossN, wn)), add(n, mul(q.acrossN, wn)), add(s, mul(q.acrossS, ws)), sub(s, mul(q.acrossS, ws))];
}

// Which shape sits at each fret: the next one in the file each time, or the one picked for it.
export function artAt(art) {
  const n = art.shapes.length;
  return art.frets.map((fret, i) => { const own = art.picks[fret]; return { fret, shape: own === undefined ? i % n : own < n ? own : 0 }; });
}
function placedArt(p, q, art, shape) {
  const k = UNIT_PER_IN[p.units] / 25.4, a = (art.turn * Math.PI) / 180, c = Math.cos(a), s = Math.sin(a);
  const turned = shape.polys.map((r) => r.map((v) => ({ x: v.x * c - v.y * s, y: v.x * s + v.y * c })));
  const xs = turned.flat().map((v) => v.x), ys = turned.flat().map((v) => v.y), x0 = Math.min(...xs), x1 = Math.max(...xs), y0 = Math.min(...ys), y1 = Math.max(...ys);
  const wide = Math.max(0.5, 2 * (Math.min(q.halfN, q.halfS) / k - art.inset));
  const f = (art.fit ? Math.min((q.gap / k) * art.len / Math.max(y1 - y0, 1e-6), wide / Math.max(x1 - x0, 1e-6)) : art.scale) * k;
  const cross = unit(add(q.acrossN, q.acrossS)), up = { x: cross.y, y: -cross.x }; // toward the nut
  return turned.map((r) => r.map((v) => add(q.center, add(mul(cross, (v.x - (x0 + x1) / 2) * f), mul(up, (v.y - (y0 + y1) / 2) * f)))));
}

// Every inlay, face and side, in the drawing's own coordinates: the engine's, or these.
export function inlaysOf(d, p) {
  if (!ownInlays(p)) return inlayGeom(d, p.inlayStyle === 'custom' ? { ...p, inlayStyle: 'none' } : p);
  const base = inlayGeom(d, { ...p, inlayStyle: 'none' }), face = [], poly = (pts, fret) => face.push({ type: 'poly', pts, fret });
  if (p.inlayStyle === 'trapezoids') for (const m of MARKER_FRETS) { const q = m <= p.numFrets && gapAt(d, m); if (q) poly(flippedTrapezoid(p, q), m); }
  if (p.inlayStyle === 'custom') for (const { fret, shape } of artAt(p.inlayArt)) { const q = shape >= 0 && gapAt(d, fret); if (q) for (const r of placedArt(p, q, p.inlayArt, p.inlayArt.shapes[shape])) poly(r, fret); }
  return { face, side: base ? base.side : [] };
}

// Inlays drawn from a file that reach past the fretboard's edge or over a fret, by fret number.
export function inlayTrouble(d, p) {
  if (!ownInlays(p) || p.inlayStyle !== 'custom') return [];
  const [TL, TR, BR, BL] = d.outline, bad = new Set();
  const side = (a, b, v) => (b.x - a.x) * (v.y - a.y) - (b.y - a.y) * (v.x - a.x);
  for (const s of inlaysOf(d, p).face) {
    const a = d.frets.find((f) => f.n === s.fret - 1), b = d.frets.find((f) => f.n === s.fret);
    for (const v of s.pts) if (side(TL, BL, v) > 1e-6 || side(TR, BR, v) < -1e-6 || (a && side(a.left, a.right, v) < 0) || side(b.left, b.right, v) > 0) { bad.add(s.fret); break; }
  }
  return [...bad];
}

/* ---- the files ---- */
const plain = (p) => ({ ...p, inlayStyle: 'none' });
// The engine places a DXF by its own rules (origin, unit, direction); two corners of the fretboard show what they were.
function placedBy(dxf, d) {
  const L = dxf.slice(dxf.indexOf('ENTITIES')).split('\r\n'), v = [];
  for (let i = 0; i < L.length && v.length < 3; i++) if (L[i] === 'VERTEX') { let x, y; for (let j = i + 1; y === undefined; j += 2) { if (L[j] === '10') x = +L[j + 1]; if (L[j] === '20') y = +L[j + 1]; } v.push({ x, y }); }
  const [a, b, c] = d.outline, sx = (v[1].x - v[0].x) / (b.x - a.x), sy = (v[2].y - v[1].y) / (c.y - b.y);
  return { scale: Math.abs(sx), at: (q) => ({ x: v[0].x + (q.x - a.x) * sx, y: v[0].y + (q.y - a.y) * sy }) };
}
export function boardDXF(d, p, sections) {
  if (!ownInlays(p)) return toDXF(d, p.inlayStyle === 'custom' ? plain(p) : p, sections);
  const dxf = toDXF(d, plain(p), sections), { at } = placedBy(dxf, d), out = [], end = dxf.lastIndexOf('0\r\nENDSEC');
  for (const s of inlaysOf(d, p).face) {
    out.push('0', 'POLYLINE', '8', 'INLAY', '66', '1', '70', '1');
    for (const v of s.pts) { const t = at(v); out.push('0', 'VERTEX', '8', 'INLAY', '10', String(t.x), '20', String(t.y), '30', '0'); }
    out.push('0', 'SEQEND');
  }
  return dxf.slice(0, end) + (out.length ? out.join('\r\n') + '\r\n' : '') + dxf.slice(end);
}
export function boardSVG(d, p) {
  if (!ownInlays(p)) return toSVG(d, p.inlayStyle === 'custom' ? plain(p) : p);
  const svg = toSVG(d, plain(p)), by = new Map(), n = (v) => (+v).toFixed(3);
  for (const s of inlaysOf(d, p).face) by.set(s.fret, (by.get(s.fret) || '') + `M${s.pts.map((q) => `${n(q.x)},${n(q.y)}`).join('L')}Z`);
  return svg.replace(/\n<\/svg>$/, `${[...by.values()].map((q) => `\n<path d="${q}" fill="#d8c074" fill-rule="evenodd"/>`).join('')}\n</svg>`);
}
export function boardBuildFile(p, d = computeDesign(p)) {
  if (!ownInlays(p)) return toBuildFile(p, d);
  const j = JSON.parse(toBuildFile(p, d)), r = (v) => Math.round(v * 1e4) / 1e4, ig = inlaysOf(d, p);
  j.geometry.inlays = { face: ig.face.map((s) => ({ type: 'poly', pts: s.pts.map((q) => ({ x: r(q.x), y: r(q.y) })) })), side: ig.side.map((s) => ({ x: r(s.x), y: r(s.y), r: r(s.r) })) };
  return JSON.stringify(j, null, 2);
}

/* ---- from a drawing ---- */
const boxOf = (a) => { let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity; for (const q of a) { x0 = Math.min(x0, q.x); x1 = Math.max(x1, q.x); y0 = Math.min(y0, q.y); y1 = Math.max(y1, q.y); } return { x0, x1, y0, y1 }; };
// Points a line does not need, left out: none of it moves by more than `tol`.
function thin(pts, tol) {
  const keep = new Uint8Array(pts.length), ring = [...pts, pts[0]];
  let far = 0; pts.forEach((q, i) => { if (len(sub(q, pts[0])) > len(sub(pts[far], pts[0]))) far = i; });
  keep[0] = keep[far] = 1;
  const todo = [[0, far], [far, pts.length]];
  while (todo.length) {
    const [i, j] = todo.pop(), a = ring[i], b = ring[j], e = sub(b, a), L2 = e.x * e.x + e.y * e.y || 1;
    let worst = tol, at = -1;
    for (let k = i + 1; k < j; k++) { const t = Math.max(0, Math.min(1, ((ring[k].x - a.x) * e.x + (ring[k].y - a.y) * e.y) / L2)), o = Math.hypot(ring[k].x - a.x - e.x * t, ring[k].y - a.y - e.y * t); if (o > worst) { worst = o; at = k; } }
    if (at >= 0) { keep[at] = 1; todo.push([i, at], [at, j]); }
  }
  return pts.filter((_, i) => keep[i]);
}

// The closed lines of a drawing sorted into inlays: lines whose boxes overlap belong to the same one, and a
// frame around several of them is left out. They come in reading order, or down the page when that is how they are laid out.
export function shapesFrom(polys, name, whole = false) {
  let L = polys.filter((q) => q.closed && q.pts.length >= 3).map((q) => ({ pts: q.pts, b: boxOf(q.pts) })).filter((q) => q.b.x1 - q.b.x0 > 0.05 && q.b.y1 - q.b.y0 > 0.05);
  L = L.filter((q, i) => !L.slice(0, i).some((o) => ['x0', 'x1', 'y0', 'y1'].every((k) => Math.abs(o.b[k] - q.b[k]) < 0.01) && o.pts.length === q.pts.length));
  const meets = (a, b) => a.x0 <= b.x1 && b.x0 <= a.x1 && a.y0 <= b.y1 && b.y0 <= a.y1;
  const sorted = (list) => {
    const g = [];
    for (const q of list) { const hit = g.filter((o) => o.some((r) => meets(r.b, q.b))); const one = [q, ...hit.flat()]; for (const h of hit) g.splice(g.indexOf(h), 1); g.push(one); }
    return g;
  };
  const area = (b) => (b.x1 - b.x0) * (b.y1 - b.y0), solid = (r) => Math.abs(r.reduce((s, q, i) => { const n = r[(i + 1) % r.length]; return s + q.x * n.y - n.x * q.y; }, 0)) / 2;
  const big = L.slice().sort((a, b) => area(b.b) - area(a.b))[0];
  if (big && L.length > 2 && solid(big.pts) > 0.98 * area(big.b) && L.every((q) => q === big || (q.b.x0 >= big.b.x0 && q.b.x1 <= big.b.x1 && q.b.y0 >= big.b.y0 && q.b.y1 <= big.b.y1)) && sorted(L.filter((q) => q !== big)).length > 1) L = L.filter((q) => q !== big);
  const groups = (whole ? (L.length ? [L] : []) : sorted(L)).map((g) => ({ g, b: boxOf(g.flatMap((q) => q.pts)) }));
  const tall = groups.length > 1 && Math.max(...groups.map((q) => (q.b.y0 + q.b.y1) / 2)) - Math.min(...groups.map((q) => (q.b.y0 + q.b.y1) / 2)), rowH = groups.length ? Math.max(...groups.map((q) => q.b.y1 - q.b.y0)) : 0;
  const cy = (q) => (q.b.y0 + q.b.y1) / 2;
  groups.sort((a, b) => (tall > rowH && Math.abs(cy(a) - cy(b)) > rowH / 2 ? cy(b) - cy(a) : a.b.x0 - b.b.x0));
  return groups.slice(0, 40).map(({ g, b }, i) => {
    const mx = (b.x0 + b.x1) / 2, my = (b.y0 + b.y1) / 2, tol = Math.max(b.x1 - b.x0, b.y1 - b.y0) / 3000, r = (v) => Math.round(v * 1e4) / 1e4 + 0;
    return { name: groups.length > 1 ? `${name} ${i + 1}` : name, polys: g.map((q) => thin(q.pts, tol).map((v) => ({ x: r(v.x - mx), y: r(v.y - my) }))).filter((q) => q.length >= 3) };
  }).filter((s) => s.polys.length);
}
export const artFrom = (shapes, frets) => ({ ...ART_START, shapes, frets: MARKER_FRETS.filter((m) => m <= frets), picks: {} });

// Stored or opened inlay shapes, checked; null when there is nothing to use.
export function cleanArt(raw) {
  if (!raw || !Array.isArray(raw.shapes)) return null;
  const ok = (v) => typeof v === 'number' && Number.isFinite(v), num = (v, d, lo, hi) => (ok(v) ? Math.max(lo, Math.min(hi, v)) : d);
  const shapes = raw.shapes.slice(0, 40).map((s) => ({ name: String((s && s.name) || 'Inlay'), polys: (Array.isArray(s && s.polys) ? s.polys : []).filter((r) => Array.isArray(r) && r.length >= 3 && r.every((q) => q && ok(q.x) && ok(q.y))) })).filter((s) => s.polys.length);
  if (!shapes.length) return null;
  const whole = (v) => Number.isInteger(v) && v >= 1 && v <= 48;
  return {
    shapes, frets: [...new Set((Array.isArray(raw.frets) ? raw.frets : MARKER_FRETS).filter(whole))].sort((a, b) => a - b),
    picks: Object.fromEntries(Object.entries(raw.picks || {}).filter(([k, v]) => whole(+k) && Number.isInteger(v) && v >= -1 && v < shapes.length)),
    fit: raw.fit !== false, len: num(raw.len, ART_START.len, 0.05, 0.98), inset: num(raw.inset, ART_START.inset, 0, 40), scale: num(raw.scale, 1, 0.01, 100), turn: num(raw.turn, 0, -360, 360),
  };
}
