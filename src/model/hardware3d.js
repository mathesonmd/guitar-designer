// The hardware of the 3D picture, as a list of simple solids for the view to draw (src/ui/View3D.jsx). For looks only: the sizes are in
// src/data/hardware3d.js, and nothing here reaches a file. Each solid names the part whose color it takes ('dark' and 'bone' keep their own).
//   turn   a shape turned on a lathe: `profile` is [radius, height] pairs from the bottom up, standing at `at`
//   slab   a flat outline `poly` from z0 to z1, its top edge eased by `ease`, with `holes`
//   bar    a round bar from a to b
//   tube   a round bar bent smoothly through `pts`
import { place, roundRect, bbox, distToPoly, signedArea } from '../core/poly.js';
import { triangles } from './mesh.js';
import { FLOAT_BRACKET } from '../data/controls.js';
import { KNOB_SHAPES, PICKUP_LOOK as P, BRIDGE_LOOK as B, SCREW_HEAD } from '../data/hardware3d.js';

const six = (spread) => Array.from({ length: 6 }, (_, i) => (i / 5 - 0.5) * spread);

// The head of a screw on a surface at z: a low dome with a cross in it (or a slot).
export function screwHead(x, y, z, d, { slot = false, turn = 0, part = 'metal' } = {}) {
  const r = d / 2, h = d * 0.22, arm = (a) => ({ k: 'slab', part: 'dark', z0: z + h * 0.7, z1: z + h + 0.03, poly: roundRect(d * (slot ? 0.92 : 0.5), d * 0.13, 0.02).map((q) => ({ x: x + q.x * Math.cos(a) - q.y * Math.sin(a), y: y + q.x * Math.sin(a) + q.y * Math.cos(a) })) });
  return [{ k: 'turn', part, at: [x, y, z], profile: [[r, 0], [r * 0.97, h * 0.35], [r * 0.8, h * 0.72], [r * 0.45, h * 0.94], [0, h]] }, arm(turn), ...(slot ? [] : [arm(turn + Math.PI / 2)])];
}

export function knobSolids(shape, x, y, z) {
  const s = KNOB_SHAPES[shape] || KNOB_SHAPES.flat, r = s.d / 2, h = s.h, at = [x, y, z];
  if (shape === 'bell') return [{ k: 'turn', part: 'knobs', at, profile: [[r, 0], [r, 1.2], [r * 0.86, 2.6], [r * 0.7, 4.4], [r * 0.62, 6.2], [r * 0.58, h - 0.8], [r * 0.52, h - 0.15], [r * 0.44, h], [0, h]] }];
  // the knurl: fine teeth round the side, between two smooth bands
  const teeth = 60, gear = Array.from({ length: teeth * 2 }, (_, i) => { const a = (i * Math.PI) / teeth, q = r - (i % 2 ? 0.35 : 0); return { x: x + q * Math.cos(a), y: y + q * Math.sin(a) }; }), top = h - (shape === 'dome' ? 4.5 : 1.6), cap = [[r - 0.2, 0]];
  if (shape === 'dome') for (let i = 0; i <= 8; i++) { const a = (i / 8) * (Math.PI / 2); cap.push([(r - 0.3) * Math.cos(a), 0.5 + 4 * Math.sin(a)]); } else cap.push([r - 0.2, 0.7], [r - 0.6, 1.3], [r - 1.3, 1.6], [0, 1.6]);
  return [{ k: 'turn', part: 'knobs', at, profile: [[r - 1, 0], [r - 0.2, 0.4], [r - 0.2, 1.6]] }, { k: 'slab', part: 'knobs', poly: gear, z0: z + 1.6, z1: z + top }, { k: 'turn', part: 'knobs', at: [x, y, z + top], profile: cap }];
}

// Where a point of a pickup's own frame lies on the body. Its slant is kept in radians, the way its rout is placed.
export const pickupFrame = (p) => (q) => place([q], p.x, p.y, p.angle || 0)[0];

// A pickup standing in its opening. `at` places a point of the pickup's own frame on the body.
export function pickupSolids(p, def, at, T, covered, towardBridge) {
  const out = [], z = T + P.above, spot = (x, y) => at({ x, y }), z0 = T - 3, body = def.body || {};
  const pole = (x, y, d, slot, up = 0.5) => { const q = spot(x, y), r = d / 2; out.push({ k: 'turn', part: 'steel', at: [q.x, q.y, z - 0.5], profile: [[r, 0], [r, up + 0.2], [r - 0.35, up + 0.5], [0, up + 0.5]] }); if (slot) { const e = spot(x + 1, y), a = Math.atan2(e.y - q.y, e.x - q.x) + 0.6; out.push({ k: 'slab', part: 'dark', z0: z - 0.3, z1: z + up + 0.03, poly: roundRect(d * 0.88, 0.7, 0.02).map((c) => ({ x: q.x + c.x * Math.cos(a) - c.y * Math.sin(a), y: q.y + c.x * Math.sin(a) + c.y * Math.cos(a) })) }); } };
  const ends = (s, w) => { if (s) for (const x of [-s / 2, s / 2]) { const q = spot(x, 0); if (w) out.push(...screwHead(q.x, q.y, T + 0.4, P.screw)); else out.push(...screwHead(q.x, q.y, z, P.screw)); } };
  const slab = (poly, top, ease, part = 'pickups') => out.push({ k: 'slab', part, poly: poly.map(at), z0, z1: top, ease });
  const six = (w) => Array.from({ length: def.poles || 6 }, (_, i) => (i / ((def.poles || 6) - 1) - 0.5) * w), spread = Math.min(def.poleSpread || P.poleSpread, (body.length || 70) - 10);
  if (p.type === 'humbucker') {
    const side = towardBridge ? -1 : 1, row = P.rows / 2;
    if (covered) { slab(roundRect(body.length, body.width, 3), z, 1.4); for (const x of six(spread)) pole(x, side * row, P.poleScrew, true); }
    else { // two bobbins over the base plate: screws on one side, plain slugs on the other
      slab(roundRect(body.length, body.width, 3), z - 3, 0.3);
      for (const s of [-1, 1]) { const bob = roundRect(body.length - 2, body.width / 2 - 1.2, 2.5).map((q) => ({ x: q.x, y: q.y + (s * body.width) / 4 })); slab(bob, z, 0.8); for (const x of six(spread)) pole(x, (s * body.width) / 4, s === side ? P.poleScrew : P.magnet, s === side, s === side ? 0.6 : 0.1); }
    }
    ends(body.mountSpacing, true);
  } else if (p.type === 'p90') { slab(def.outline(p), z, 1.2); for (const x of six(spread)) pole(x, 0, P.poleScrew, true); for (const i of [1, 3]) { const x = (six(spread)[i] + six(spread)[i + 1]) / 2, q = spot(x, 0); out.push(...screwHead(q.x, q.y, z, 4)); }
  } else if (p.type === 'lipstick') { // a plain tube with round ends, half of it above the top
    const r = body.width / 2, x = body.length / 2 - r, a = spot(-x, 0), b = spot(x, 0);
    out.push({ k: 'bar', part: 'metal', a: [a.x, a.y, T], b: [b.x, b.y, T], r });
    for (const q of [a, b]) out.push({ k: 'turn', part: 'metal', at: [q.x, q.y, T], profile: Array.from({ length: 13 }, (_, k) => { const t = (k / 12) * Math.PI - Math.PI / 2; return [r * 0.999 * Math.cos(t), r * 0.999 * Math.sin(t)]; }) });
  } else if (p.type === 'slot' || p.type === 'custom' || !def.poles || !def.outline(p)) return null; // (no poles show, or nothing is known of it)
  else {
    slab(def.outline(p), z, 1.2);
    if (!(covered && p.type === 'teleNeck')) for (const x of six(spread)) pole(x, 0, P.magnet, false, 0.7); // (a metal T-style neck cover is plain)
    ends(body.mountSpacing);
  }
  return out;
}

// The bridge, its saddles under the strings, and a tremolo's arm. `zs` is the height the strings leave the saddles at.
export function bridgeSolids(g, type, T, zs, apart = 0) {
  const out = [], def = g.bridgeDef, holes = g.bridge.holes || [], strings = g.strings.map((s) => s.saddle), outlines = g.bridge.outlines;
  if (type === 'none' || !strings.length) return out;
  // (one small bridge to a string: each is drawn by itself)
  if (type === 'bassSolo' && !apart) { const wide = (bbox(outlines[0]).x1 - bbox(outlines[0]).x0) - 1; return outlines.flatMap((o, i) => { const b = bbox(o), s = g.strings[i]; return s ? bridgeSolids({ ...g, strings: [s], bridge: { ...g.bridge, outlines: [o], holes: holes.filter((h) => h.x > b.x0 && h.x < b.x1) } }, type, T, zs, wide) : []; }); }
  const pitch = apart || Math.abs(strings[strings.length - 1].x - strings[0].x) / Math.max(1, strings.length - 1), screws = holes.filter((h) => h.kind === 'mount'), studs = holes.filter((h) => h.kind === 'stud');
  const slab = (poly, z0, z1, ease, part = 'metal') => out.push({ k: 'slab', part, poly, z0, z1, ease }), rect = (x0, y0, x1, y1, r) => roundRect(x1 - x0, y1 - y0, r).map((q) => ({ x: q.x + (x0 + x1) / 2, y: q.y + (y0 + y1) / 2 }));
  const post = (h, r, z1) => out.push({ k: 'turn', part: 'metal', at: [h.x, h.y, T - 1], profile: [[r, 0], [r, z1 - T], [r - 0.6, z1 - T + 0.8], [0, z1 - T + 0.8]] });
  const heads = (z, list = screws) => { for (const h of list) out.push(...screwHead(h.x, h.y, z, SCREW_HEAD.bridge)); };
  // small saddles on a bar, as a tune-o-matic has: a ridge under each string with its screw in front
  const onBar = (z) => strings.forEach((s) => { slab(rect(s.x - 3.6, s.y - 3.6, s.x + 3.6, s.y + 3.6, 1.2), z - 1, zs - 1.6, 0.9); out.push({ k: 'bar', part: 'metal', a: [s.x - 3.4, s.y, zs - 1.6], b: [s.x + 3.4, s.y, zs - 1.6], r: 1.3 }); });
  const vib = g.bridge.vibrato; if (vib) { bigsbySolids(out, g, vib, T, strings); outlines.length = Math.min(outlines.length, 2); }
  if (type === 'tom' || type === 'wrap' || vib) {
    const top = zs - 3; slab(outlines[0], top - (type === 'wrap' ? 9 : 5.5), top, 1.6); onBar(top);
    const [bar] = vib ? [] : outlines.slice(1); if (bar) slab(bar, T + 1.5, T + 11, 2.5);
    for (const h of studs) post(h, 4.2, bar && h.y < bbox(bar).y1 ? T + 11.5 : top + 0.4);
    return out;
  }
  if (type === 'jazzmaster') {
    // the bridge: a trough with threaded barrels in it, one to a string; the tremolo's plate, its string bar and its arm
    const b = bbox(outlines[0]), t = bbox(outlines[1]), top = zs - 5;
    slab(outlines[0], top - 5, top - 4, 0.3); for (const [y0, y1] of [[b.y0, b.y0 + 1.6], [b.y1 - 1.6, b.y1]]) slab(rect(b.x0, y0, b.x1, y1, 0.5), top - 5, zs - 2, 0.4);
    for (const s of strings) { out.push({ k: 'bar', part: 'metal', a: [s.x - pitch / 2 + 0.5, s.y, zs - 3.2], b: [s.x + pitch / 2 - 0.5, s.y, zs - 3.2], r: 3.1 }, { k: 'bar', part: 'metal', a: [s.x, b.y0 - 1, zs - 3.4], b: [s.x, s.y, zs - 3.4], r: 1.2 }); }
    for (const h of studs) post(h, 3.4, top + 1);
    slab(outlines[1], T + 0.02, T + B.plate, 0.6); heads(T + B.plate);
    slab(rect(-34, t.y1 - 15, 34, t.y1 - 5, 2), T + B.plate, zs - 1, 1.4); for (const s of strings) out.push({ k: 'turn', part: 'dark', at: [s.x, t.y1 - 10, zs - 1.2], profile: [[1.6, 0], [1.6, 0.24], [0, 0.24]] });
    const ax = 20, ay = t.y1 - 32; out.push({ k: 'turn', part: 'metal', at: [ax, ay, T + B.plate - 0.2], profile: [[6, 0], [6, 3.6], [5.2, 4.4], [0, 4.4]] }); out.push(...arm(ax, ay, T + B.plate));
    return out;
  }
  const tSide = /^t(Style|ele)/.test(type), barrels = type === 'tStyle' || type === 'teleVintage';
  const knobs = g.bridge.knobs; if (knobs) { // headless: a plate, a block under each string with its saddle, and a tuning knob at the rear of each
    const zp = T + B.plate, rear = knobs.rear; slab(outlines[0], T + 0.02, zp, 0.6);
    for (const s of strings) { const w = pitch / 2 - 0.6, y0 = rear + 13; slab(rect(s.x - w, y0, s.x + w, Math.min(s.y + 6, bbox(outlines[0]).y1 - 0.8), 1.2), zp + 0.2, zs - 1.4, 0.9); out.push({ k: 'bar', part: 'metal', a: [s.x - w + 0.6, s.y, zs - 1.5], b: [s.x + w - 0.6, s.y, zs - 1.5], r: 1.5 }, { k: 'bar', part: 'steel', a: [s.x, y0, T + 5.6], b: [s.x, rear + 9, T + 5.6], r: 1.6 }, { k: 'bar', part: 'metal', a: [s.x, rear + 10, T + 5.6], b: [s.x, rear, T + 5.6], r: Math.min(4.4, w) }); }
    return out;
  }
  let plate = outlines[0];
  if (!plate) { if (!tSide) return out; const ys = screws.map((h) => h.y); plate = rect(-43, Math.min(...ys, strings[0].y - 14) - 8, 43, strings[0].y + 14, 2); }
  const b = bbox(plate), z = T + B.plate, back = Math.max(b.y0 + 1.6, strings[0].y - 30);
  slab(plate, T + 0.02, z, 0.6);
  if (barrels) slab(rect(b.x0, b.y0, b.x0 + 1.4, b.y1, 0.5), T, z + 6, 0.4), slab(rect(b.x1 - 1.4, b.y0, b.x1, b.y1, 0.5), T, z + 6, 0.4);
  slab(rect(b.x0, back - 1.6, b.x1, back, 0.5), T, z + 6.5, 0.4); // the lip the length screws go through
  const long = (x, y) => { out.push({ k: 'bar', part: 'metal', a: [x, back - 1.6, z + 3.6], b: [x, y, z + 3.6], r: B.screw / 2 }, { k: 'bar', part: 'metal', a: [x, back - 3.4, z + 3.6], b: [x, back - 1.6, z + 3.6], r: B.screw * 0.95 }); };
  if (barrels) for (const i of [0, 2, 4]) { const m = strings[i], n = strings[i + 1], y = (m.y + n.y) / 2, x = (m.x + n.x) / 2; out.push({ k: 'bar', part: 'metal', a: [x - pitch + 0.4, y, zs - B.barrel / 2], b: [x + pitch - 0.4, y, zs - B.barrel / 2], r: B.barrel / 2 }); long(x, y); }
  else for (const s of strings) {
    const w = pitch / 2 - B.gap / 2, y0 = Math.max(back + 1, s.y - B.saddleLong + 4);
    slab(rect(s.x - w, y0, s.x + w, s.y + 3, 1.1), z + 0.6, zs - 1.2, 0.8); out.push({ k: 'bar', part: 'metal', a: [s.x - w + 0.6, s.y, zs - 1.5], b: [s.x + w - 0.6, s.y, zs - 1.5], r: 1.4 }); long(s.x, y0);
    for (const e of [-1, 1]) out.push({ k: 'turn', part: 'dark', at: [s.x + e * w * 0.55, y0 + (s.y - y0) * 0.45, zs - 1.21], profile: [[0.9, 0], [0.9, 0.06], [0, 0.06]] });
  }
  heads(z, screws.filter((h) => h.y < back - 2 || h.y > strings[0].y + 5));
  for (const h of studs) post(h, 4.4, z + 2.5);
  if (def.family === 'Tremolos') { const ax = b.x1 - 2.5, ay = strings[0].y - 14; out.push({ k: 'turn', part: 'metal', at: [ax, ay, z], profile: [[4.4, 0], [4.4, 3], [3.8, 3.8], [0, 3.8]] }, ...arm(ax, ay, z)); }
  return out;
}

// The clamp on the end of a headless neck: a base, a bar across the strings and a screw between them.
export function clampSolids(g, z) {
  const c = g.clamp, xs = g.strings.map((s) => s.nut.x * (g.neckHalf(c.y) / g.neckHalf(g.nutY))), flat = (l, z0, z1, ease) => ({ k: 'slab', part: 'metal', poly: roundRect(c.w, l, 1.5).map((q) => ({ x: q.x, y: q.y + c.y })), z0, z1, ease });
  return [flat(c.l, z, z + c.high * 0.55, 0.8), flat(c.l * 0.62, z + c.high * 0.6, z + c.high * 0.9, 0.8), ...xs.flatMap((x, i) => screwHead(x, c.y, z + c.high * 0.9, Math.min(5, xs.length > 1 ? Math.abs(xs[1] - xs[0]) * 0.85 : 5), { turn: i }))];
}

// A Bigsby: its casting with the raised panel, the bar the strings wind on (and the one that holds them down), the hinge at the
// end of the body, the spring, and the flat arm that swings out over the controls. Its heights are for the picture only.
export const BIGSBY_LOOK = { lift: 2, plate: 5, arms: 13, bar: 4, barUp: 7 };
function bigsbySolids(out, g, v, T, strings) {
  const K = BIGSBY_LOOK, top = (g.topAt ? g.topAt(0, -4) : 0) + T, z = top - (g.topAt ? Math.min(6, g.topAt(0, v.front)) : 0), wide = Math.max(...v.frame.map((q) => q.x)), box = (x0, y0, x1, y1, r) => roundRect(x1 - x0, y1 - y0, r).map((q) => ({ x: q.x + (x0 + x1) / 2, y: q.y + (y0 + y1) / 2 }));
  const slab = (poly, z0, z1, ease, part = 'metal') => out.push({ k: 'slab', part, poly, z0, z1, ease });
  slab(v.frame, z + K.lift, z + K.lift + K.plate, 1.2);
  // the panel: the casting's own taper, moved in, short of the opening
  const reach = v.rear + v.open - 7, y0 = v.rear + 14, half = (y) => 22 + ((wide - 22) * (y - v.rear)) / (v.open + 12) - 8;
  if (reach - y0 > 15) { const round = Array.from({ length: 13 }, (_, k) => { const a = Math.PI + (k / 12) * Math.PI, r = half(y0); return { x: r * Math.cos(a), y: y0 + 8 + 8 * Math.sin(a) }; }); slab([...round, { x: half(reach), y: reach }, { x: -half(reach), y: reach }], z + K.lift + K.plate - 0.5, z + K.lift + K.plate + 1.2, 1); }
  const arms = v.treble[1], from = v.barY - 10; slab(box(-v.bass[1], from, -v.bass[0], v.rear + v.bassFront, 3), z + 0.2, z + K.arms, 2); slab(box(v.treble[0], from, arms, v.tensionY === null ? v.barY + 9 : v.tensionY + 9, 3), z + 0.2, z + K.arms, 2);
  for (const [px, u] of v.holes) out.push(...screwHead(px, v.rear + u, z + (u > v.open + 24 && Math.abs(v.rear + u - v.barY) > 10 && px < 0 ? K.arms : K.lift + K.plate), 7));
  out.push({ k: 'bar', part: 'metal', a: [-arms + 2, v.barY, z + K.barUp], b: [arms + 5, v.barY, z + K.barUp], r: K.bar });
  if (v.tensionY !== null) out.push({ k: 'bar', part: 'metal', a: [-arms + 2, v.tensionY, z + K.barUp - 1], b: [arms - 2, v.tensionY, z + K.barUp - 1], r: 3.6 });
  for (const s of strings) out.push({ k: 'bar', part: 'metal', a: [s.x, v.barY, z + K.barUp], b: [s.x, v.barY, z + K.barUp + K.bar + 1.6], r: 0.9 });
  if (v.hinge) { // the plate down the end of the body, its screws, and the pin it swings on
    const e = v.rear - 3; slab(box(-v.plate.half, e, v.plate.half, v.rear - 0.05, 1), z - v.plate.h, z + 2, 0.8); out.push({ k: 'bar', part: 'metal', a: [-22, v.rear - 1, z + 4], b: [22, v.rear - 1, z + 4], r: 3.5 });
    for (const [px, d] of v.plate.holes) out.push({ k: 'bar', part: 'steel', a: [px, e + 0.5, z - d], b: [px, e - 1.2, z - d], r: 3 });
  }
  // the arm's bracket on the treble side, its spring, and the arm
  const x = arms + 2, sy = v.rear + v.boss, turns = 3; slab(box(x - 1, v.barY - 7, x + 11, sy + 9, 5), z + K.arms - 4, z + K.arms, 1);
    for (let i = 0; i < turns; i++) out.push({ k: 'turn', part: 'steel', at: [x + 4, sy, z + K.lift + K.plate + i * 1.7], profile: [[7, 0], [8.2, 0.8], [7, 1.6], [0, 1.6]] });
  const reach5 = [[x + 4, sy, 5.5], [x + 22, sy + 14, 5], [x + 46, sy + 27, 5], [x + 70, sy + 34, 6], [x + 88, sy + 36, 7]], line = [], L = [], R = []; // (a smooth line through these, with half its width)
  for (let i = 0; i < 4; i++) { const p = reach5[i - 1] || reach5[i], q = reach5[i], r = reach5[i + 1], u = reach5[i + 2] || r; for (let k = 0; k < 8; k++) { const t = k / 8; line.push([0, 1, 2].map((e) => 0.5 * (2 * q[e] + (r[e] - p[e]) * t + (2 * p[e] - 5 * q[e] + 4 * r[e] - u[e]) * t * t + (3 * q[e] - p[e] - 3 * r[e] + u[e]) * t ** 3))); } }
  line.push(reach5[4]); const w = line.map((q) => q[2]), last = line.length - 1;
  line.forEach(([px, py], i) => { const a = line[Math.max(0, i - 1)], b = line[Math.min(line.length - 1, i + 1)], l = Math.hypot(b[0] - a[0], b[1] - a[1]), nx = -(b[1] - a[1]) / l, ny = (b[0] - a[0]) / l; L.push({ x: px + nx * w[i], y: py + ny * w[i] }); R.push({ x: px - nx * w[i], y: py - ny * w[i] }); });
  const turn = (i, j) => Math.atan2(line[j][1] - line[i][1], line[j][0] - line[i][0]), cap = ([cx, cy], r, from) => Array.from({ length: 9 }, (_, k) => { const a = from + ((k + 1) / 10) * Math.PI; return { x: cx + r * Math.cos(a), y: cy + r * Math.sin(a) }; });
  slab([...R, ...cap(line[last], 7, turn(last - 1, last) - Math.PI / 2), ...L.slice().reverse(), ...cap(line[0], 5.5, turn(0, 1) + Math.PI / 2)], z + K.arms + 0.1, z + K.arms + 2.6, 0.8);
  out.push(...screwHead(line[0][0], line[0][1], z + K.arms + 2.6, 9, { slot: true }));
}

// The clip that holds up a floating pickguard: a strip under the guard, bent down over the edge of the body and screwed to its side,
// with the screw and nut in its slot; and the post under each of the guard's other screws. Sizes in data/controls.js.
export function floatSolids(p, T, topAt) {
  const f = p.float, B = FLOAT_BRACKET, out = [], z = T + f.lift; if (!f) return out;
  const b = f.bracket; if (b) {
    const at = (u, v) => ({ x: b.edge.x + b.dir.x * u - b.dir.y * v, y: b.edge.y + b.dir.y * u + b.dir.x * v }), w = B.width / 2, flat = (u0, u1, v0, v1) => [at(u0, v0), at(u1, v0), at(u1, v1), at(u0, v1)];
    const strip = (u0, u1, v0, v1, z0, z1) => out.push({ k: 'slab', part: 'metal', poly: flat(u0, u1, v0, v1), z0, z1, ease: 0.2 }), t = B.thick, s = B.slotW / 2, s0 = B.long - B.slotIn - B.slotL, s1 = B.long - B.slotIn;
    strip(-t, s0, -w, w, z - t, z - 0.02); strip(s1, B.long, -w, w, z - t, z - 0.02); strip(s0, s1, -w, -s, z - t, z - 0.02); strip(s0, s1, s, w, z - t, z - 0.02);
    strip(-t, -0.02, -w, w, z - B.side, z - t);
    const n = at(-t, 0), o = at(-t - 1.6, 0); out.push({ k: 'bar', part: 'metal', a: [n.x, n.y, z - B.hole], b: [o.x, o.y, z - B.hole], r: 3 });
    out.push({ k: 'turn', part: 'metal', at: [b.x, b.y, z - t - 2.4], profile: [[3.6, 0], [3.6, 2.4], [0, 2.4]] });
  }
  for (const h of f.posts) { const low = T - (topAt ? topAt(h.x, h.y) : 0); out.push({ k: 'turn', part: 'dark', at: [h.x, h.y, low], profile: [[3.2, 0], [3.2, Math.max(0.3, z - low)], [0, Math.max(0.3, z - low)]] }); }
  return out;
}

// The arm: up out of the plate, over in a bend, and along to a tip, swung out toward the controls.
function arm(x, y, z) {
  const a = -1.02, L = B.armLong * 0.86, on = (d, up) => [x + d * Math.cos(a), y + d * Math.sin(a), z + up], tip = [on(L - 14, 25), on(L, 24)];
  return [{ k: 'tube', part: 'metal', r: B.arm / 2, pts: [[x, y, z], [x, y, z + 8], on(5, 15), on(18, 19), on(60, 22), on(L * 0.7, 26), tip[0]] }, { k: 'bar', part: 'bone', a: tip[0], b: tip[1], r: B.arm / 2 + 1.1 }];
}

// The heads of the screws in a pickguard or control plate.
export const plateScrews = (made, T) => made.holes.filter((h) => h.d > 0 && h.what === 'Screw' && distToPoly(h, made.outer).d > h.d / 2).flatMap((h, i) => screwHead(h.x, h.y, T + made.thickness, Math.max(SCREW_HEAD.small, h.d + 1.2), { turn: i * 0.9 }));

// What shows of a switch or jack: nut and washer, and the lever with its tip.
export function controlTop(c, on) {
  const at = [c.x, c.y, on], hex = Array.from({ length: 6 }, (_, i) => ({ x: c.x + (c.d * 0.82) * Math.cos((i * Math.PI) / 3), y: c.y + (c.d * 0.82) * Math.sin((i * Math.PI) / 3) }));
  if (c.kind === 'jack') return [{ k: 'turn', part: 'metal', at, profile: [[c.d * 0.95, 0], [c.d * 0.95, 0.7], [0, 0.7]] }, { k: 'slab', part: 'metal', poly: hex, z0: on + 0.7, z1: on + 3, ease: 0.4 }, { k: 'turn', part: 'dark', at: [c.x, c.y, on + 3], profile: [[3.2, 0], [3.2, 0.05], [0, 0.05]] }];
  const a = c.angle || 0, lean = [Math.sin(a) * -4, Math.cos(a) * 4];
  if (c.d > 0) return [{ k: 'turn', part: 'metal', at, profile: [[c.d * 0.8, 0], [c.d * 0.8, 0.8], [c.d * 0.62, 1], [c.d * 0.62, 3.4], [c.d * 0.5, 3.8], [0, 3.8]] }, { k: 'bar', part: 'metal', a: [c.x, c.y, on + 3], b: [c.x + lean[0], c.y + lean[1], on + 12], r: 1.6 }, { k: 'tube', part: 'bone', r: 3.6, pts: [[c.x + lean[0] * 0.8, c.y + lean[1] * 0.8, on + 11], [c.x + lean[0] * 1.3, c.y + lean[1] * 1.3, on + 15], [c.x + lean[0] * 1.7, c.y + lean[1] * 1.7, on + 19]] }];
  return [{ k: 'bar', part: 'metal', a: [c.x, c.y, on - 2], b: [c.x, c.y, on + 7], r: 1.2 }, { k: 'turn', part: 'bone', at: [c.x, c.y, on + 5], profile: [[3, 0], [3.9, 1], [4, 6], [3.2, 9], [1.8, 10], [0, 10]] }];
}

// ---- the solids as triangles, gathered by the part whose color they take: { metal: { positions, normals }, ... } ----
const SEG = 28, sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]], cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]], unit = (v) => { const l = Math.hypot(...v) || 1; return [v[0] / l, v[1] / l, v[2] / l]; };
export function hardwareTriangles(solids) {
  const parts = {};
  for (const s of solids) {
    const to = (parts[s.part] ||= { positions: [], normals: [] }), v = (p, n) => { to.positions.push(...p); to.normals.push(...n); };
    const quad = (a, b, c, d, na, nb, nc, nd) => { v(a, na); v(b, nb); v(c, nc); v(a, na); v(c, nc); v(d, nd); };
    if (s.k === 'turn') turned(s.profile, quad, (r, h, a) => [s.at[0] + r * Math.cos(a), s.at[1] + r * Math.sin(a), s.at[2] + h], (nr, nh, a) => [nr * Math.cos(a), nr * Math.sin(a), nh]);
    else if (s.k === 'slab') slabbed(s, quad, v); else tubed(s, quad);
  }
  return parts;
}
function turned(profile, quad, at, dir) {
  const seg = profile.slice(1).map((q, i) => { const p = profile[i], dr = q[0] - p[0], dh = q[1] - p[1], l = Math.hypot(dr, dh) || 1; return [dh / l, -dr / l]; });
  const mix = (m, n) => (n && m[0] * n[0] + m[1] * n[1] > 0.7 ? unit([m[0] + n[0], m[1] + n[1], 0]) : m); // (a sharp turn in the profile stays sharp)
  seg.forEach((n, i) => { const p = profile[i], q = profile[i + 1], a = mix(n, seg[i - 1]), b = mix(n, seg[i + 1]); for (let k = 0; k < SEG; k++) { const t = (k / SEG) * 2 * Math.PI, u = ((k + 1) / SEG) * 2 * Math.PI; quad(at(p[0], p[1], t), at(p[0], p[1], u), at(q[0], q[1], u), at(q[0], q[1], t), dir(a[0], a[1], t), dir(a[0], a[1], u), dir(b[0], b[1], u), dir(b[0], b[1], t)); } });
}
function slabbed(s, quad, v) {
  const p = signedArea(s.poly) < 0 ? s.poly.slice().reverse() : s.poly, n = p.length, ease = Math.min(s.ease || 0, (s.z1 - s.z0) * 0.9) /* (keep it under the radius of the outline's corners) */, sn = p.map((a, i) => { const b = p[(i + 1) % n], l = Math.hypot(b.x - a.x, b.y - a.y) || 1; return { x: (b.y - a.y) / l, y: -(b.x - a.x) / l }; });
  // (each corner moves in along the line that keeps both its sides at one distance)
  const inward = p.map((_, i) => { const a = sn[(i - 1 + n) % n], b = sn[i], d = Math.max(0.35, 1 + a.x * b.x + a.y * b.y); return { x: -(a.x + b.x) / d, y: -(a.y + b.y) / d }; }), ring = (d, z) => p.map((q, i) => [q.x + inward[i].x * d, q.y + inward[i].y * d, z]);
  const soft = (i, j) => (sn[i].x * sn[j].x + sn[i].y * sn[j].y > 0.8 ? unit([sn[i].x + sn[j].x, sn[i].y + sn[j].y, 0]) : [sn[i].x, sn[i].y, 0]), tilt = (m, a) => [m[0] * Math.cos(a), m[1] * Math.cos(a), Math.sin(a)];
  const steps = ease > 0 ? 4 : 0, rows = [[ring(0, s.z0), 0], [ring(0, s.z1 - ease), 0], ...Array.from({ length: steps }, (_, k) => { const a = ((k + 1) / steps) * (Math.PI / 2); return [ring(ease * (1 - Math.cos(a)), s.z1 - ease + ease * Math.sin(a)), a]; })];
  for (let r = 0; r + 1 < rows.length; r++) for (let i = 0; i < n; i++) { const j = (i + 1) % n, [A, a] = rows[r], [B, b] = rows[r + 1], m = soft(i, (i - 1 + n) % n), o = soft(i, j); quad(A[i], A[j], B[j], B[i], tilt(m, a), tilt(o, a), tilt(o, b), tilt(m, b)); }
  const top = rows[rows.length - 1][0].map(([x, y]) => ({ x, y }));
  for (const [z, dir, face] of [[s.z1, 1, top], [s.z0, -1, p]]) for (const { all, tris } of triangles(face, [])) for (const [i, j, k] of tris) { const a = all[i], b = all[j], c = all[k], up = (b.x - a.x) * (c.y - a.y) - (c.x - a.x) * (b.y - a.y) > 0; for (const q of up === dir > 0 ? [a, b, c] : [a, c, b]) v([q.x, q.y, z], [0, 0, dir]); }
}
function tubed(s, quad) {
  let pts = s.pts || [s.a, s.b];
  if (s.pts) { // a smooth line through the points
    const q = s.pts, line = []; for (let i = 0; i + 1 < q.length; i++) { const a = q[i - 1] || q[i], b = q[i], c = q[i + 1], d = q[i + 2] || c; for (let k = 0; k < 8; k++) { const t = k / 8; line.push([0, 1, 2].map((e) => 0.5 * (2 * b[e] + (c[e] - a[e]) * t + (2 * a[e] - 5 * b[e] + 4 * c[e] - d[e]) * t * t + (3 * b[e] - a[e] - 3 * c[e] + d[e]) * t ** 3))); } } line.push(q[q.length - 1]); pts = line;
  }
  const way = pts.map((_, i) => unit(sub(pts[Math.min(pts.length - 1, i + 1)], pts[Math.max(0, i - 1)]))); let u = unit(cross(way[0], Math.abs(way[0][2]) > 0.9 ? [1, 0, 0] : [0, 0, 1]));
  const frames = way.map((w) => { const v = unit(cross(w, u)); u = unit(cross(v, w)); return [u, v]; }), N = 18, round = (f, a) => [0, 1, 2].map((e) => f[0][e] * Math.cos(a) + f[1][e] * Math.sin(a)), on = (p, d, r) => [p[0] + d[0] * r, p[1] + d[1] * r, p[2] + d[2] * r];
  for (let i = 0; i + 1 < pts.length; i++) for (let k = 0; k < N; k++) { const a = (k / N) * 2 * Math.PI, b = ((k + 1) / N) * 2 * Math.PI, p = round(frames[i], a), q = round(frames[i], b), m = round(frames[i + 1], a), n = round(frames[i + 1], b); quad(on(pts[i], p, s.r), on(pts[i], q, s.r), on(pts[i + 1], n, s.r), on(pts[i + 1], m, s.r), p, q, n, m); }
  for (const [i, dir] of [[0, -1], [pts.length - 1, 1]]) { const w = way[i].map((c) => c * dir), c = pts[i]; for (let k = 0; k < N; k++) { const a = on(c, round(frames[i], (k / N) * 2 * Math.PI), s.r), b = on(c, round(frames[i], ((k + 1) / N) * 2 * Math.PI), s.r); if (dir > 0) quad(c, a, b, c, w, w, w, w); else quad(c, b, a, c, w, w, w, w); } }
}
