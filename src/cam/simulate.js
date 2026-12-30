// Cuts a blank with a G-code file, on paper. It reads the file's own words, not the toolpaths they came from, so it also catches a
// mistake in the writing. The wood is a grid of heights; `check` sets what is left beside what the design wants.
import { pointInPoly, bbox } from '../core/poly.js';
import { heightAt } from './toolpaths.js';

// `held`: the tool already in the spindle, for a file that never names one because it is changed by hand.
export function readGcode(text, held = null) {
  const moves = [], bad = []; let k = 1, g = null, pos = { x: 0, y: 0, z: 1000 }, tool = held, spin = 0, on = false, abs = false, line = 0, known = { x: false, y: false, z: false };
  for (const raw of text.split(/\r?\n/)) {
    line++; const s = raw.replace(/;.*$/, '').replace(/\([^)]*\)/g, '').trim(); if (!s) continue; const w = {}, G = [], M = [];
    for (const [, a, v] of s.matchAll(/([A-Z])(-?\d+\.?\d*|-?\.\d+)/g)) { if (a === 'G') G.push(+v); else if (a === 'M') M.push(+v); else w[a] = +v; }
    if (s.replace(/([A-Z])(-?\d+\.?\d*|-?\.\d+)/g, '').trim()) bad.push(`line ${line}: ${s}`);
    for (const c of G) { if (c === 20) k = 25.4; else if (c === 21) k = 1; else if (c === 90) abs = true; else if (c <= 3 && c >= 0) g = c; else if (![4, 17, 40, 43, 49, 53, 54, 80, 94].includes(c)) bad.push(`line ${line}: G${c}`); }
    if (w.T !== undefined) tool = w.T; if (w.S !== undefined) spin = w.S; for (const c of M) { if (c === 3) on = spin > 0; else if (c === 5) on = false; else if (![0, 6, 30].includes(c)) bad.push(`line ${line}: M${c}`); }
    if (G.includes(4) || (w.X === undefined && w.Y === undefined && w.Z === undefined)) continue;
    if (G.includes(53)) { if (s !== 'G53 Z0') bad.push(`line ${line}: ${s}`); pos = { ...pos, z: 1000 }; known = { ...known, z: true }; continue; } // Z all the way up, above everything
    const to = { x: w.X === undefined ? pos.x : w.X * k, y: w.Y === undefined ? pos.y : w.Y * k, z: w.Z === undefined ? pos.z : w.Z * k }; if (!abs) bad.push(`line ${line}: a move before G90`);
    if (g > 0 && (!on || !(w.F > 0 || moves.some((m) => m.g > 0 && m.f > 0)))) bad.push(`line ${line}: cutting with no ${on ? 'feed' : 'spindle'}`);
    const f = w.F !== undefined ? w.F * k : moves.length ? moves[moves.length - 1].f : 0, m = { g, from: pos, to, tool, f, line, sure: known.x && known.y && known.z }; if (g > 1) { m.c = { x: pos.x + (w.I || 0) * k, y: pos.y + (w.J || 0) * k }; const r0 = Math.hypot(pos.x - m.c.x, pos.y - m.c.y), r1 = Math.hypot(to.x - m.c.x, to.y - m.c.y); if (Math.abs(r0 - r1) > 0.02) bad.push(`line ${line}: an arc whose ends are ${Math.abs(r0 - r1).toFixed(3)} mm out`); }
    moves.push(m); pos = to; for (const a of ['x', 'y', 'z']) if (w[a.toUpperCase()] !== undefined) known = { ...known, [a]: true };
  }
  return { moves, bad };
}
// `bits` is { tool number: { d, ball } }; `z0` what z = 0 in the file is above the face that is down. Returns { nx, ny, dx, dy, z, crashes }.
export function cutBlank(texts, { W, L, T, z0, bits, grid = 1 }) {
  const nx = Math.round(W / grid), ny = Math.round(L / grid), dx = W / nx, dy = L / ny, z = new Float32Array(nx * ny).fill(T), crashes = [], bad = [];
  for (const file of texts) {
    const r = readGcode(file.text || file, file.tool); bad.push(...r.bad); const feet = new Map();
    for (const m of r.moves) {
      const b = bits[m.tool]; if (!b) { bad.push(`line ${m.line}: no such tool ${m.tool}`); continue; } if (!m.sure) { if (m.g > 0) bad.push(`line ${m.line}: a cut from an unknown place`); continue; }
      const ez = Math.min(m.from.z, m.to.z) + z0; if (ez >= T) continue; const R = b.d / 2; let len, at;
      if (m.g > 1) { const a0 = Math.atan2(m.from.y - m.c.y, m.from.x - m.c.x), rr = Math.hypot(m.from.y - m.c.y, m.from.x - m.c.x); let t = Math.atan2(m.to.y - m.c.y, m.to.x - m.c.x) - a0; if (m.g === 3) { while (t <= 1e-7) t += 2 * Math.PI; } else while (t >= -1e-7) t -= 2 * Math.PI; len = Math.abs(t) * rr; at = (u) => ({ x: m.c.x + rr * Math.cos(a0 + t * u), y: m.c.y + rr * Math.sin(a0 + t * u), z: m.from.z + (m.to.z - m.from.z) * u }); } else { len = Math.hypot(m.to.x - m.from.x, m.to.y - m.from.y); at = (u) => ({ x: m.from.x + (m.to.x - m.from.x) * u, y: m.from.y + (m.to.y - m.from.y) * u, z: m.from.z + (m.to.z - m.from.z) * u }); }
      const n = Math.max(1, Math.ceil(len / (b.ball ? Math.min(0.8, R / 4) : R / 4))); // (what is missed between two steps is a few hundredths)
      for (let s = len < 1e-9 ? 1 : 0; s <= n; s++) {
        const p = at(s / n), h = p.z + z0; if (h >= T) continue; const cx = p.x / dx - 0.5, cy = p.y / dy - 0.5, x0 = Math.max(0, Math.ceil(cx - R / dx)), x1 = Math.min(nx - 1, Math.floor(cx + R / dx)), y0 = Math.max(0, Math.ceil(cy - R / dy)), y1 = Math.min(ny - 1, Math.floor(cy + R / dy));
        for (let j = y0; j <= y1; j++) for (let i = x0; i <= x1; i++) { const q = ((i - cx) * dx) ** 2 + ((j - cy) * dy) ** 2; if (q > R * R) continue; const v = h + (b.ball ? R - Math.sqrt(R * R - q) : 0), o = j * nx + i; if (v < z[o]) { if (m.g === 0 && z[o] - v > 0.05 && crashes.length < 50) crashes.push({ line: m.line, x: p.x, y: p.y, deep: z[o] - v }); z[o] = v; } }
      }
    }
  }
  return { nx, ny, dx, dy, T, z, crashes, bad };
}
// The heights one side should end up with inside the body, from the plan: contours, pockets and holes. Outside it, NaN.
export function wanted(plan, side, cut, shapes) {
  const { nx, ny, dx, dy } = cut, T = plan.T, z = new Float32Array(nx * ny).fill(NaN), body = side.side === 'top' ? plan.body : plan.body.map((q) => ({ x: plan.W - q.x, y: q.y })), skin = plan.relief && plan.relief[side.side], high = skin && heightAt(skin, skin.z), near = new Float32Array(nx * ny).fill(99), inside = (p, fn) => { const b = bbox(p); for (let j = Math.max(0, Math.floor(b.y0 / dy) - 3); j < Math.min(ny, b.y1 / dy + 3); j++) for (let i = Math.max(0, Math.floor(b.x0 / dx) - 3); i < Math.min(nx, b.x1 / dx + 3); i++) fn(j * nx + i, { x: (i + 0.5) * dx, y: (j + 0.5) * dy }); };
  inside(body, (o, q) => { if (pointInPoly(q, body)) z[o] = high ? high(q) : T; });
  const edges = [body]; for (const op of side.ops) if (['pocket', 'drill'].includes(op.kind)) for (const p of shapes(op)) { edges.push(p); inside(p, (o, q) => { if (!Number.isNaN(z[o]) && pointInPoly(q, p)) z[o] = Math.min(z[o], T - op.depth); }); }
  // how near each cell is to an edge of anything, as far as it matters (3 mm)
  for (const p of edges) p.forEach((a, k) => { const b = p[(k + 1) % p.length], ux = b.x - a.x, uy = b.y - a.y, l = ux * ux + uy * uy || 1e-12; for (let j = Math.max(0, Math.floor((Math.min(a.y, b.y) - 3) / dy)); j < Math.min(ny, (Math.max(a.y, b.y) + 3) / dy); j++) for (let i = Math.max(0, Math.floor((Math.min(a.x, b.x) - 3) / dx)); i < Math.min(nx, (Math.max(a.x, b.x) + 3) / dx); i++) { const x = (i + 0.5) * dx - a.x, y = (j + 0.5) * dy - a.y, t = Math.max(0, Math.min(1, (x * ux + y * uy) / l)), d = Math.hypot(x - ux * t, y - uy * t), o = j * nx + i; if (d < near[o]) near[o] = d; } });
  return { z, near };
}
// What the cut leaves against what was wanted: `deep` is the worst cut below the design and `proud` the most wood left standing, both
// away from edges (closer than `edge` a grid cannot tell which side it is on). `where` holds the places.
export function check(cut, want, edge = 1.2) {
  let deep = 0, proud = 0, n = 0, at = null, up = null, deepN = 0, proudN = 0; const spot = (o) => ({ x: ((o % cut.nx) + 0.5) * cut.dx, y: (Math.floor(o / cut.nx) + 0.5) * cut.dy });
  for (let o = 0; o < cut.z.length; o++) { const w = want.z[o]; if (Number.isNaN(w) || want.near[o] < edge) continue; n++; const d = w - cut.z[o]; if (d > 0.15) deepN++; if (-d > 0.15) proudN++; if (d > deep) { deep = d; at = o; } if (-d > proud) { proud = -d; up = o; } }
  const cell = cut.dx * cut.dy; return { deep, proud, deepArea: deepN * cell, proudArea: proudN * cell, n, deepAt: at === null ? null : spot(at), proudAt: up === null ? null : spot(up) };
}
