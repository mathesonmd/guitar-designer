// Our own toolpaths, worked out from the cutting plan (src/export/cutplan.js): what each bit does, move by move.
// README "Toolpaths and G-code" has the reasoning. Millimeters, from the bottom left corner of the blank as it lies on the
// machine; z = 0 is the face that is down and z = T the face that is up. A move is one of
//   { k: 'over', x, y }          lift to the safe height, travel, and stand above the place
//   { k: 'down', z }             straight down through air already cut, to just above the wood or to z
//   { k: 'cut', x, y, z, slow }  a straight cut (`slow`: at the plunge rate)
//   { k: 'arc', x, y, z, i, j, ccw }  a level arc about (i, j)
// A bit turning clockwise climbs when the wood it leaves is on its right.
import { offset, opening, intersect, difference, toRegion, loops } from '../core/clip.js';
import { signedArea, pointInPoly, bbox, nest } from '../core/poly.js';
import { nearestCell } from '../export/cutplan.js';
import { fitArcs, expandArcs, arcOf } from '../core/arcfit.js';

const ARC = 0.01, AIR = 1; // how far above the wood a fast descent stops
const inRegion = (reg, q) => reg.some((e) => pointInPoly(q, e.outer) && !e.holes.some((h) => pointInPoly(q, h)));
const dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);

// ---- closed level loops ----
// A loop turned to start at the point nearest `from`, running the way asked for. `ccw`: counterclockwise.
function ring(poly, ccw, from) {
  const p = signedArea(poly) > 0 === ccw ? poly : [...poly].reverse(); if (!from) return p;
  let b = 0, d = Infinity; p.forEach((q, i) => { const e = dist(q, from); if (e < d) { d = e; b = i; } }); return [...p.slice(b), ...p.slice(0, b)];
}
const lengthOf = (p) => p.reduce((t, q, i) => t + dist(q, p[(i + 1) % p.length]), 0);
// Once round at one height, as arcs and lines.
function fitted(p) { return fitArcs([...p, p[0]], ARC, false).slice(0, -1); } // (always from p[0] itself, never from the nearest end of an arc)
function round(out, p, z, v = fitted(p)) {
  if (p.length < 3) return; const n = v.length;
  for (let i = 0; i < n; i++) { const a = v[i], b = v[(i + 1) % n]; if (Math.abs(a.bulge || 0) < 1e-6) out.push({ k: 'cut', x: b.x, y: b.y, z }); else { const m = arcOf(a, b); out.push({ k: 'arc', x: b.x, y: b.y, z, i: m.cx, j: m.cy, ccw: a.bulge > 0 }); } }
}
// Down along a loop from z0 to z1 at the ramp's slope, ending wherever it has got to; returns the loop turned to start there.
function rampRound(out, p, z0, z1, slope) {
  const n = p.length; let z = z0, i = 0, at = p[0]; const end = 200000;
  for (let c = 0; z > z1 + 1e-6 && c < end; c++) {
    const b = p[(i + 1) % n], l = dist(at, b), dz = l * slope;
    if (z - dz <= z1) { const t = (z - z1) / dz; at = { x: at.x + (b.x - at.x) * t, y: at.y + (b.y - at.y) * t }; z = z1; } else { at = b; z -= dz; i++; }
    if (l > 1e-9) out.push({ k: 'cut', x: at.x, y: at.y, z, slow: true });
  }
  const k = (i + 1) % n; return dist(at, p[i % n]) < 1e-6 ? [...p.slice(i % n), ...p.slice(0, i % n)] : [at, ...p.slice(k), ...p.slice(0, k)];
}
const depths = (top, bottom, pass) => { const n = Math.max(1, Math.ceil((top - bottom) / pass - 1e-6)), o = []; for (let i = 1; i <= n; i++) o.push(top - ((top - bottom) * i) / n); return o; };

// Clears everything a bit can reach when its center keeps to `reg`, from the middle outward, level by level. `solid`: the
// rings are close enough together that nothing is left between them.
function clear(out, reg, { top, bottom, pass, step, slope, climb }) {
  for (const part of reg) {
    // rings inside rings: each one hangs from the ring round it, so islands of path are finished before the next is begun
    const grow = (e, d) => ({ e, kids: d > 400 ? [] : offset([e], -step, ARC).map((q) => grow(q, d + 1)) }), tree = grow(part, 0);
    const list = []; const walk = (t) => { t.kids.forEach(walk); list.push(t.e); }; walk(tree);
    let was = top;
    for (const z of depths(top, bottom, pass)) {
      let at = null;
      list.forEach((e) => [e.outer, ...e.holes].forEach((raw, h) => {
        // (round the outside of a hole in the region the wood stands inside the loop, so the way round is turned)
        let p = ring(raw, h === 0 === climb, at); if (lengthOf(p) < 0.05) p = [p[0], { x: p[0].x + 0.05, y: p[0].y }, { x: p[0].x + 0.025, y: p[0].y + 0.04 }];
        const link = at && dist(at, p[0]) < step * 2.5 && [0.25, 0.5, 0.75].every((t) => inRegion([part], { x: at.x + (p[0].x - at.x) * t, y: at.y + (p[0].y - at.y) * t }));
        if (link) out.push({ k: 'cut', x: p[0].x, y: p[0].y, z });
        else { out.push({ k: 'over', x: p[0].x, y: p[0].y }, { k: 'down', z: was + AIR }); out.push({ k: 'cut', x: p[0].x, y: p[0].y, z: was, slow: true }); p = rampRound(out, p, was, z, slope); }
        round(out, p, z); at = p[0];
      }));
      was = z;
    }
  }
}
// One light pass round the walls, no deeper at a time than the bit's cutting length. It comes in and leaves on a small curve,
// so the bit never stops against the finished wall.
function walls(out, reg, { top, bottom, flute, ccwOuter, room }) {
  let last = null; for (const z of depths(top, bottom, flute)) for (const e of reg) [e.outer, ...e.holes].forEach((raw, h) => {
    const ccw = h === 0 === ccwOuter, v = fitted(startFlat(ring(raw, ccw, last))), p = expandArcs(v, true, 0.002), a = p[0], b = p[1], l = dist(a, b) || 1, t = { x: (b.x - a.x) / l, y: (b.y - a.y) / l };
    // toward the open side: inside for an outer loop, outside for the loop round an island
    const side = (h === 0) === ccw ? 1 : -1, n = { x: -t.y * side, y: t.x * side }; let r = Math.min(3, l * 4 + 1); while (r > 0.2 && !room({ x: a.x + n.x * r - t.x * r, y: a.y + n.y * r - t.y * r })) r *= 0.6;
    const s = { x: a.x + n.x * r - t.x * r, y: a.y + n.y * r - t.y * r }, f = { x: a.x + n.x * r + t.x * r, y: a.y + n.y * r + t.y * r }, c = { x: a.x + n.x * r, y: a.y + n.y * r }, turn = side > 0, ok = room(s) && room(f) && r > 0.2;
    if (ok) { out.push({ k: 'over', x: s.x, y: s.y }, { k: 'down', z: bottom + AIR > z ? z : z, gentle: true }, { k: 'arc', x: a.x, y: a.y, z, i: c.x, j: c.y, ccw: turn }); round(out, p, z, v); out.push({ k: 'arc', x: f.x, y: f.y, z, i: c.x, j: c.y, ccw: turn }); } else { out.push({ k: 'over', x: a.x, y: a.y }, { k: 'down', z, gentle: true }); round(out, p, z, v); }
    last = a;
  });
}
// (a loop started in the middle of its longest straight run, where a mark shows least)
function startFlat(p) { let b = 0, L = 0; p.forEach((q, i) => { const l = dist(q, p[(i + 1) % p.length]); if (l > L) { L = l; b = i; } }); const a = p[b], c = p[(b + 1) % p.length], m = { x: (a.x + c.x) / 2, y: (a.y + c.y) / 2 }; return [m, ...p.slice(b + 1), ...p.slice(0, b + 1)]; }

function drill(out, spots, { top, bottom, pass }) {
  let at = { x: 0, y: 0 }; const left = [...spots];
  while (left.length) { let b = 0; left.forEach((q, i) => { if (dist(q, at) < dist(left[b], at)) b = i; }); at = left.splice(b, 1)[0]; out.push({ k: 'over', x: at.x, y: at.y }, { k: 'down', z: top + AIR }); depths(top, bottom, pass).forEach((z, i, all) => { if (i) out.push({ k: 'lift', z: top + AIR }, { k: 'down', z: all[i - 1] + AIR }); out.push({ k: 'cut', x: at.x, y: at.y, z, slow: true }); }); }
}

// ---- the outline, with tabs ----
function outline(out, body, { R, skin, top, bottom, pass, flute, slope, tabs, tabTop, tabHalf, climb, finish }) {
  const loop = (d) => offset(body, d, ARC).map((e) => e.outer), hold = (q, z) => (tabs.some((t) => dist(t, q) < tabHalf) ? Math.max(z, tabTop) : z);
  const run = (p, z) => { // once round, lifting over the tabs
    if (z >= tabTop || !tabs.length) { round(out, p, z); return; } const d = fine(p, 1); d.push(d[0]); let was = z; for (const q of d) { const h = hold(q, z); if (h !== was) { const o = out[out.length - 1]; out.push({ k: 'cut', x: o.x, y: o.y, z: h, slow: h < was }); was = h; } out.push({ k: 'cut', x: q.x, y: q.y, z: h }); }
  };
  // tabs are given on the body's own edge; the bit runs R outside it
  let was = top; for (const z of depths(top, bottom, pass)) { for (const raw of loop(R + skin)) { let p = clearStart(ring(raw, !climb), tabs, tabHalf); out.push({ k: 'over', x: p[0].x, y: p[0].y }, { k: 'down', z: was + AIR }, { k: 'cut', x: p[0].x, y: p[0].y, z: was, slow: true }); p = z < tabTop && tabs.length ? (out.push({ k: 'cut', x: p[0].x, y: p[0].y, z, slow: true }), p) : rampRound(out, p, was, z, slope); run(p, z); } was = z; }
  if (finish) for (const z of depths(top, bottom, flute)) for (const raw of loop(R)) { const p = clearStart(ring(raw, !(finish === 'climb')), tabs, tabHalf), a = p[0], b = p[1], l = dist(a, b), nx = (b.y - a.y) / l, ny = -(b.x - a.x) / l, out1 = signedArea(p) > 0 ? 1 : -1; const s = { x: a.x + nx * out1 * skin, y: a.y + ny * out1 * skin }; out.push({ k: 'over', x: s.x, y: s.y }, { k: 'down', z, gentle: true }, { k: 'cut', x: a.x, y: a.y, z }); run(p, z); out.push({ k: 'cut', x: s.x, y: s.y, z }); }
}
const fine = (p, step) => p.flatMap((a, i) => { const b = p[(i + 1) % p.length], n = Math.max(1, Math.ceil(dist(a, b) / step)); return Array.from({ length: n }, (_, k) => ({ x: a.x + ((b.x - a.x) * k) / n, y: a.y + ((b.y - a.y) * k) / n })); });
const clearStart = (p, tabs, half) => { const d = fine(p, 5); let b = 0, far = -1; d.forEach((q, i) => { const e = Math.min(1e9, ...tabs.map((t) => dist(t, q))); if (e > far) { far = e; b = i; } }); return [...d.slice(b), ...d.slice(0, b)]; };

// ---- the contours ----
// Heights the tip of a bit may go down to without touching the surface anywhere under it: `ball` for a round nose, else flat.
export function reachOf(skin, d, ball, leave, mask) {
  const { nx, ny, dx, dy, z, T } = skin, r = d / 2, a = Math.ceil(r / dx), b = Math.ceil(r / dy), near = [];
  for (let j = -b; j <= b; j++) for (let i = -a; i <= a; i++) { const q = Math.hypot(i * dx, j * dy); if (q <= r) near.push([i, j, ball ? Math.sqrt(r * r - q * q) - r : 0]); }
  const o = new Float32Array(nx * ny).fill(T);
  for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) { const c = j * nx + i; if (!mask[c]) continue; let h = -1e9; for (const [p, q, e] of near) { const x = i + p, y = j + q; if (x < 0 || y < 0 || x >= nx || y >= ny) continue; const v = z[y * nx + x] + e; if (v > h) h = v; } o[c] = Math.min(T, h + leave); }
  return o;
}
// Which cells of the grid lie in a region, a row at a time.
const maskOf = (skin, reg) => { const m = new Uint8Array(skin.nx * skin.ny); for (const e of reg) for (let j = 0; j < skin.ny; j++) { const y = (j + 0.5) * skin.dy, cut = []; for (const l of [e.outer, ...e.holes]) for (let i = 0; i < l.length; i++) { const a = l[i], b = l[(i + 1) % l.length]; if (a.y <= y !== b.y <= y) cut.push(a.x + ((b.x - a.x) * (y - a.y)) / (b.y - a.y)); } cut.sort((a, b) => a - b); for (let c = 0; c + 1 < cut.length; c += 2) for (let i = Math.max(0, Math.ceil(cut[c] / skin.dx - 0.5)); i < skin.nx && (i + 0.5) * skin.dx <= cut[c + 1]; i++) m[j * skin.nx + i] = 1; } return m; };
const under = (skin, m) => (q) => { const i = Math.floor(q.x / skin.dx), j = Math.floor(q.y / skin.dy); return i >= 0 && j >= 0 && i < skin.nx && j < skin.ny && m[j * skin.nx + i] === 1; };
export const heightAt = (s, f) => (q) => { const x = Math.max(0, Math.min(s.nx - 1.001, q.x / s.dx - 0.5)), y = Math.max(0, Math.min(s.ny - 1.001, q.y / s.dy - 0.5)), i = Math.floor(x), j = Math.floor(y), u = x - i, v = y - j, o = j * s.nx + i; return (f[o] * (1 - u) + f[o + 1] * u) * (1 - v) + (f[o + s.nx] * (1 - u) + f[o + s.nx + 1] * u) * v; };

// Which way a patch of contour slopes: the direction its slope mostly takes (radians), and how much it keeps to it (0 to 1).
export function lie(skin, part) {
  let xx = 0, yy = 0, xy = 0; const b = bbox(part.outer), { nx, ny, dx, dy, z } = skin, k = Math.max(1, Math.round(2 / dx)), on = under(skin, maskOf(skin, [part]));
  for (let j = Math.max(k, Math.floor(b.y0 / dy)); j < Math.min(ny - k, b.y1 / dy); j += k) for (let i = Math.max(k, Math.floor(b.x0 / dx)); i < Math.min(nx - k, b.x1 / dx); i += k) { if (!on({ x: (i + 0.5) * dx, y: (j + 0.5) * dy })) continue; const o = j * nx + i, gx = (z[o + k] - z[o - k]) / (2 * k * dx), gy = (z[o + k * nx] - z[o - k * nx]) / (2 * k * dy); xx += gx * gx; yy += gy * gy; xy += gx * gy; }
  const t = xx + yy; return t < 1e-9 ? { way: 0, sure: 0 } : { way: 0.5 * Math.atan2(2 * xy, xx - yy), sure: Math.hypot(xx - yy, 2 * xy) / t };
}
// Straight passes over a patch, `along` radians from the x axis. `space` is the distance between passes measured on the wood, so
// where it falls away sideways the passes close up. Returns runs of { x, y }.
function straight(part, along, space, slopeAt, sample) {
  const u = { x: Math.cos(along), y: Math.sin(along) }, w = { x: -u.y, y: u.x }, P = part.outer.map((q) => ({ x: q.x * u.x + q.y * u.y, y: q.x * w.x + q.y * w.y })), H = part.holes.map((h) => h.map((q) => ({ x: q.x * u.x + q.y * u.y, y: q.x * w.x + q.y * w.y }))), b = bbox(P), runs = [];
  for (let c = b.y0 + space * 0.25, n = 0; c < b.y1 && n < 20000; n++) {
    const cut = []; for (const l of [P, ...H]) l.forEach((q, i) => { const e = l[(i + 1) % l.length]; if (q.y <= c !== e.y <= c) cut.push(q.x + ((e.x - q.x) * (c - q.y)) / (e.y - q.y)); }); cut.sort((p, q) => p - q);
    const row = [], tilt = []; for (let i = 0; i + 1 < cut.length; i += 2) { const L = cut[i + 1] - cut[i], m = Math.max(1, Math.ceil(L / sample)), r = []; for (let k = 0; k <= m; k++) { const t = cut[i] + (L * k) / m, q = { x: t * u.x + c * w.x, y: t * u.y + c * w.y }; r.push(q); tilt.push(slopeAt(q, w)); } if (L > 0.2) row.push(r); }
    if (row.length) runs.push(row); tilt.sort((p, q) => p - q); const s = tilt.length ? tilt[Math.floor(tilt.length * 0.95)] : 0; c += space / Math.sqrt(1 + s * s);
  }
  return runs;
}
// Passes that follow the body's edge, from outside it inward.
function follow(on_, exact, past, space, slopeAt, sample) {
  const runs = [], body = exact.map((e) => ({ outer: expandArcs(fitArcs(e.outer, 0.02, true), true, 0.02), holes: [] })); let miss = 0;
  for (let d = past - 0.3, n = 0; n < 4000 && miss < 40; n++) {
    const row = [], tilt = [];
    const ringsHere = offset(body, d, 0.02); if (!ringsHere.length) break;
    for (const { outer: l } of ringsHere) { const p = fine(l, sample), on = p.map(on_), s = on.findIndex((v, i) => v && !on[(i - 1 + p.length) % p.length]); if (s < 0) { if (on[0]) { row.push([...p, p[0]]); } } else { let r = []; for (let k = 0; k <= p.length; k++) { const i = (s + k) % p.length; if (k < p.length && on[i]) r.push(p[i]); else { if (r.length > 1) row.push(r); r = []; } } } p.forEach((q, i) => { if (on[i]) { const a = p[(i + 1) % p.length], L = dist(a, q) || 1; tilt.push(slopeAt(q, { x: -(a.y - q.y) / L, y: (a.x - q.x) / L })); } }); }
    if (row.length) { runs.push(row); miss = 0; } else miss++;
    tilt.sort((p, q) => p - q); const s = tilt.length ? tilt[Math.floor(tilt.length * 0.95)] : 0; d -= space / Math.sqrt(1 + s * s);
  }
  return runs;
}
// Drops the points a straight line between their neighbors already goes through.
function lean(p, tol) { const keep = new Uint8Array(p.length); keep[0] = keep[p.length - 1] = 1; const st = [[0, p.length - 1]]; while (st.length) { const [a, b] = st.pop(), A = p[a], B = p[b], L = (B.x - A.x) ** 2 + (B.y - A.y) ** 2 + (B.z - A.z) ** 2 || 1e-12; let f = -1, d = tol * tol; for (let i = a + 1; i < b; i++) { const q = p[i], t = Math.max(0, Math.min(1, ((q.x - A.x) * (B.x - A.x) + (q.y - A.y) * (B.y - A.y) + (q.z - A.z) * (B.z - A.z)) / L)), e = (A.x + (B.x - A.x) * t - q.x) ** 2 + (A.y + (B.y - A.y) * t - q.y) ** 2 + (A.z + (B.z - A.z) * t - q.z) ** 2; if (e > d) { d = e; f = i; } } if (f > 0) { keep[f] = 1; st.push([a, f], [f, b]); } } return p.filter((_, i) => keep[i]); }

// Runs of { x, y, z } joined up: back and forth where the next one is close, otherwise over the top. `before(q)` is how high
// the wood still stands at q. A run that starts in solid wood goes down along itself first.
function sweep(out, rows, { reach, slope, before, oneWay, link, gentle }) {
  let at = null, flip = false;
  for (const row of rows) { const order = flip && !oneWay ? [...row].reverse().map((r) => [...r].reverse()) : row; flip = !flip;
    for (let r of order) {
      if (!oneWay && at && dist(at, r[r.length - 1]) < dist(at, r[0])) r = [...r].reverse(); const a = r[0], near = at && dist(at, a) <= link && !oneWay;
      if (near) { const n = Math.max(1, Math.ceil(dist(at, a))); for (let k = 1; k <= n; k++) { const q = { x: at.x + ((a.x - at.x) * k) / n, y: at.y + ((a.y - at.y) * k) / n }; out.push({ k: 'cut', ...q, z: Math.max(reach(q), k === n ? a.z : 0) }); } } else {
        const h = gentle ? a.z : before(a); out.push({ k: 'over', x: a.x, y: a.y }, gentle ? { k: 'down', z: a.z, gentle } : { k: 'down', z: Math.max(h, a.z) + AIR });
        if (!gentle && h - a.z > 0.3) { // down along the run, and back to its start
          let z = h, i = 0, dir = 1; const back = []; out.push({ k: 'cut', x: a.x, y: a.y, z, slow: true });
          for (let c = 0; c < 100000 && r.length > 1; c++) { if (i + dir < 0 || i + dir >= r.length) dir = -dir; const q = r[i + dir]; z -= dist(q, r[i]) * slope; i += dir; const zz = Math.max(z, q.z); out.push({ k: 'cut', x: q.x, y: q.y, z: zz, slow: true }); if (z <= q.z) break; }
          for (let k = i - 1; k >= 0; k--) back.push({ k: 'cut', ...r[k] }); out.push(...back);
        } else out.push({ k: 'cut', ...a, slow: true });
      }
      for (const q of r.slice(1)) out.push({ k: 'cut', ...q }); at = r[r.length - 1];
    }
  }
}

// The plan's heights carry on level past the body's edge. Where the surface falls steeply toward the edge, that level waste would hold
// the ball nose off it, so here the surface carries on down at the slope it has: the height across the edge, turned over.
function runOn(skin, body) {
  const { nx, ny, z, T } = skin, on = maskOf(skin, offset(body, -0.6, 0.05)), from = nearestCell(nx, ny, (o) => on[o] === 1), out = Float32Array.from(z);
  for (let o = 0; o < z.length; o++) if (!on[o] && z[from[o]] < T - 0.02) { const s = from[o], i = 2 * (s % nx) - (o % nx), j = 2 * Math.floor(s / nx) - Math.floor(o / nx), m = j * nx + i; if (i >= 0 && j >= 0 && i < nx && j < ny && on[m]) out[o] = Math.max(1, Math.min(z[s], 2 * z[s] - z[m])); }
  // Turned over cell by cell it comes out rippled, and a bit riding on ripples leaves marks: smoothed, with the body itself held as it is.
  for (let k = 0; k < 40; k++) { const was = Float32Array.from(out); for (let j = 1; j < ny - 1; j++) for (let i = 1; i < nx - 1; i++) { const o = j * nx + i; if (!on[o]) out[o] = (was[o] * 2 + was[o - 1] + was[o + 1] + was[o - nx] + was[o + nx]) / 6; } }
  return { ...skin, z: out };
}
function contours(plan, side, op, set) {
  const body = side.side === 'top' ? toRegion([plan.body]) : toRegion([plan.body.map((q) => ({ x: plan.W - q.x, y: q.y }))]);
  const skin = runOn(plan.relief[side.side], body), area = nest(side.paths.filter((p) => op.layers.includes(p.layer)).map((p) => expandArcs(p.verts, true, 0.01))), wide = offset(area, op.kind === 'rough3d' ? 1 : 0.5, 0.05), mask = maskOf(skin, offset(wide, 1.5, 0.1)), out = [], T = plan.T, sample = Math.max(0.5, skin.dx);
  if (op.kind === 'rough3d') {
    const f = reachOf(skin, op.d, false, plan.shop.leave, mask), at = heightAt(skin, f), low = T - op.depth, hs = depths(T, low + plan.shop.leave, op.pass); let was = T;
    for (const L of hs) { for (const part of wide) { const rows = straight(part, Math.PI / 2, op.d * set.clearStep, () => 0, 1).map((row) => row.flatMap((r) => { const o = []; let c = []; for (const q of r) { const h = at(q); if (h < was - 0.02) c.push({ ...q, z: Math.max(h, L) }); else { if (c.length) { c.push({ ...q, z: Math.max(h, L) }); if (c.length > 1) o.push(lean(c, 0.02)); } c = []; } } if (c.length > 1) o.push(lean(c, 0.02)); return o; })).filter((row) => row.length); const w = was; sweep(out, rows, { reach: (q) => Math.max(at(q), L), slope: set.slope, before: (q) => Math.max(w, at(q)), oneWay: false, link: op.d }); } was = L; }
    return { moves: out, how: [] };
  }
  const f = reachOf(skin, op.d, true, 0, mask), at = heightAt(skin, f), e = Math.max(1, skin.dx * 2), slopeAt = (q, w) => Math.abs(at({ x: q.x + w.x * e, y: q.y + w.y * e }) - at({ x: q.x - w.x * e, y: q.y - w.y * e })) / (2 * e), how = [];
  for (const part of area) {
    // The passes run along the slope, not up and down it: level passes leave the fewest marks. A bevel that runs all round the body
    // slopes every way, so there they follow its edge.
    // The bit comes down at its plunge rate: the flat bit leaves a step past the body's edge that a fast move would hit.
    const s = lie(skin, part), way = set.passes === 'grain' ? 'grain' : set.passes === 'edge' ? 'edge' : s.sure > 0.6 ? 'level' : part.holes.length || s.sure < 0.35 ? 'edge' : 'grain', along = way === 'level' ? s.way + Math.PI / 2 : Math.PI / 2; how.push({ way, along, sure: s.sure });
    const rows = (way === 'edge' ? follow(under(skin, maskOf(skin, [part])), body, op.d / 2 + 1, set.finishStep, slopeAt, sample) : straight(part, along, set.finishStep, slopeAt, sample)).map((row) => row.map((r) => lean(r.map((q) => ({ ...q, z: at(q) })), 0.004)));
    sweep(out, rows, { reach: at, slope: set.slope, gentle: true, oneWay: set.oneWay, link: set.finishStep * 2.5 });
  }
  return { moves: out, how };
}

// ---- which bit when ----
// `jobs` is [{ bit, after: [jobs] }]. The order with the fewest changes of bit, beginning with the one already in the spindle if it
// can. All that a bit can do is done before it is put away.
export function fewestChanges(jobs, inSpindle) {
  const bits = [...new Set(jobs.map((j) => j.bit))]; let best = null; const go = (done, now, order, n) => {
    if (best && n >= best.n) return; if (order.length === jobs.length) { best = { n, order }; return; }
    for (const b of [...bits].sort((p, q) => (q === now) - (p === now))) { const took = [], set = new Set(done); for (let more = true; more;) { more = false; for (const j of jobs) if (j.bit === b && !set.has(j) && j.after.every((a) => set.has(a))) { set.add(j); took.push(j); more = true; } } if (took.length) go(set, b, [...order, ...took], n + (b === now ? 0 : 1)); }
  }; go(new Set(), inSpindle, [], 0); return best ? best.order : jobs;
}

// Every move for both sides. `set`: { tools: { key: { pass, flute } }, clearStep, finishStep, skin, slope, passes, oneWay, wall }.
// Returns [{ side, title, steps: [{ name, what, bit, moves, op }] }] in the order of cutting.
export function toolpaths(plan, set) {
  const sizes = new Map(plan.bits.map((b) => [b.key, b.d])), T = plan.T; let holding = null;
  return plan.ordered.map((side) => {
    const jobs = [], shapes = (op) => side.paths.filter((p) => op.layers.includes(p.layer)).map((p) => (p.circle ? expandArcs(circleVerts(p.circle), true, 0.003) : expandArcs(p.verts, true, 0.003))), add = (op, bit, name, make, after = []) => { const j = { op, bit, name, what: op.what || '', after, make }; jobs.push(j); return j; };
    const of = (key) => ({ d: sizes.get(key), pass: set.tools[key].pass, flute: set.tools[key].flute }); let rough3 = null;
    const first = [];
    for (const op of side.ops) {
      const bottom = T - op.depth, hold = first.slice();
      if (op.kind === 'drill') { const t = of(op.bits[0]), spots = side.paths.filter((p) => op.layers.includes(p.layer) && p.circle).map((p) => p.circle), j = add(op, op.bits[0], op.name, () => { const o = []; drill(o, spots, { top: T, bottom, pass: t.pass }); return { moves: o }; }, hold); if (op.layers.includes('DOWELS')) first.push(j); continue; }
      if (op.kind === 'rough3d' || op.kind === 'finish3d') { const t = of(op.bits[0]), j = add(op, op.bits[0], op.name, () => contours(plan, side, { ...op, d: t.d, pass: t.pass }, set), op.kind === 'finish3d' && rough3 ? [...hold, rough3] : hold); if (op.kind === 'rough3d') rough3 = j; continue; }
      if (op.kind === 'outline') { const t = of(op.bits[0]); add(op, op.bits[0], op.name, () => { const o = [], body = toRegion(shapes(op)); outline(o, body, { R: t.d / 2, skin: set.skin, top: T, bottom, pass: t.pass, flute: t.flute, slope: set.slope, tabs: op.tabs || [], tabTop: op.tabThick, tabHalf: plan.shop.tabLen / 2 + t.d / 2, climb: true, finish: set.wall }); return { moves: o }; }, jobs.slice()); continue; }
      // pockets, and holes wider than their bit: cleared with the big bit where it fits, then the small one takes what is left and the walls
      const big = op.bits.includes('rough') ? of('rough') : null, small = op.bits.includes('small') ? of('small') : null, reg = toRegion(shapes(op)), K = big && offset(reg, -(big.d / 2 + set.skin), ARC), fits = K && K.length ? K : null; let j = null; const last = small || big, key = small ? 'small' : 'rough', climbWall = set.wall === 'climb';
      const wallsOf = (o) => { const c = offset(reg, -last.d / 2, ARC), clearOf = offset(reg, -last.d / 2 + 0.02, ARC); walls(o, c, { top: T, bottom, flute: last.flute, ccwOuter: climbWall, room: (q) => inRegion(clearOf, q) }); };
      const how = (t) => ({ top: T, bottom, pass: t.pass, step: t.d * set.clearStep, slope: set.slope, climb: true });
      if (fits) j = add(op, 'rough', small ? `${op.name}, clearing` : op.name, () => { const o = []; clear(o, fits, how(big)); if (!small) wallsOf(o); return { moves: o }; }, hold);
      if (small) add(op, key, fits ? `${op.name}, corners and walls` : op.name, () => {
        const o = [], reach = offset(reg, -(small.d / 2 + set.skin), ARC); let area = reach;
        if (fits) { const rest = opening(difference(offset(reg, -set.skin, ARC), offset(fits, big.d / 2 + 0.02, ARC)), 0.05, ARC); area = rest.length ? intersect(reach, offset(rest, small.d / 2, ARC)) : []; }
        // (specks narrower than a hair are left to the pass round the walls)
        clear(o, area.filter((e) => Math.abs(signedArea(e.outer)) > 0.05 || !fits), how(small)); wallsOf(o); return { moves: o };
      }, j ? [...hold, j] : hold);
    }
    const order = fewestChanges(jobs, holding); if (order.length) holding = order[order.length - 1].bit;
    return { side: side.side, title: side.title, steps: order.map((j) => ({ op: j.op, name: j.name, what: j.what, bit: j.bit, ...j.make() })).filter((s) => s.moves.length) };
  });
}
const circleVerts = (c) => [{ x: c.x + c.r, y: c.y, bulge: 1 }, { x: c.x - c.r, y: c.y, bulge: 1 }];
export { loops };
