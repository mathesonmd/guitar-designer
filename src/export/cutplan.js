// The cutting plan: how the body is cut on a CNC router, worked out here and turned into toolpaths by an add-on for
// Vectric Aspire (src/export/gadget). It says where the body lies in the blank, how the blank is held in the same place on
// both sides, and every cut in order: its shape, its depth and the bit it needs. It never says how fast to feed or how deep
// each pass goes: those come from the bits in the builder's own tool list.
//
// The shapes are those of the CNC vectors (cnc.js): finished edges, no offset for the bit. The contours are a grid of heights
// (reliefOf) measured off the same CAD solid that is saved as a STEP file.
//
// Everything is in millimeters from the bottom left corner of the blank, as the blank lies on the machine: for the back, that
// is after it has been turned over like the page of a book, so the back's shapes are mirrored, as in the CNC file.
import { buildCncVectors } from './cnc.js';
import { offset, opening, closing, regionArea, intersect, difference, toRegion } from '../core/clip.js';
import { signedDist, signedArea, bbox, mirrorX, nest } from '../core/poly.js';
import { expandArcs } from '../core/arcfit.js';
import { levels } from '../model/heelfield.js';
import { bevelsOf, backBevelsOf, buildLayers } from '../model/solid.js';
import { buildBodySolid, STL_TOLERANCE } from './step.js';
import { edgeRounds } from '../model/design.js';
import { cleanCam, CAM_BLANK, CAM_KEEP, CAM_WALL } from '../data/cam.js';

const GUIDE = /^(GUIDE_|TOP_EDGE_BEVEL_|TOP_BEVEL_SECTION_|TOP_CARVE_|TOP_PURFLING_|TOP_BINDING_|BACK_EDGE_BEVEL_|BACK_BEVEL_SECTION_|BACK_NECK_HEEL_|BACK_\w+_COVER_SLOPED_END_)/;
const SAME = 0.3;          // a bit this close to a hole's size drills it
const CORNER = 0.6;        // wood left in corners, in square millimeters, small enough not to mention
export const GRID = 0.5;   // the spacing of the grid of heights
const cap = (s) => s.charAt(0).toUpperCase() + s.slice(1);

// Does this design have anything only a 3D cut can make?
export const hasContours = (design, g) => !!((design.contours.arm && design.contours.arm.on) || (design.contours.belly && design.contours.belly.on) || (g.carve && !g.carve.why) || bevelsOf(g).length || backBevelsOf(g).length);

// Is anything cut from the back?
export const needsBack = (design, g) => g.cuts.some((c) => c.side === 'back' && c.depth > 0) || g.holes.some((h) => h.side === 'back' && h.depth > 0) || !!(design.contours.belly && design.contours.belly.on) || backBevelsOf(g).length > 0;

// Where the body lies in a blank, or null. The guitar's centerline is the middle of the blank, so turning the blank over
// turns the body over about its own centerline. `y` is what to add to the design's own y.
function lay(g, s, W, L) {
  const out = g.outline, b = bbox(out), band = s.rough + CAM_KEEP, r = s.dowel / 2, bottom = CAM_WALL + r, top = L - CAM_WALL - r;
  if (Math.max(-b.x0, b.x1) + band > W / 2 + 1e-6 || b.y1 - b.y0 + 2 * band > L + 1e-6) return null;
  const mid = L / 2 - (b.y0 + b.y1) / 2, slack = (L - (b.y1 - b.y0)) / 2 - band;
  if (s.align !== 'dowels') return { y: mid, dowels: [] };
  const pocket = g.pocketTo(g.mouthY + 12), clear = (y, shift) => signedDist({ x: 0, y: y - shift }, out) >= r + band - 1e-6 && signedDist({ x: 0, y: y - shift }, pocket) >= r + CAM_KEEP;
  if (bottom + 2 * r > top) return null;
  for (let k = 0; k <= slack * 2 + 1; k++) { // from the middle outward, half a millimeter at a time
    for (const way of k ? [1, -1] : [1]) { const shift = mid + (way * Math.min(k / 2, Math.max(0, slack))); if (clear(bottom, shift) && clear(top, shift)) return { y: shift, dowels: [{ x: W / 2, y: bottom, d: s.dowel }, { x: W / 2, y: top, d: s.dowel }] }; }
  }
  return null;
}
const smallest = (from, ok) => { for (let v = from; v <= CAM_BLANK.most; v += CAM_BLANK.step) if (ok(v)) return v; return null; };

// The blank: the sizes typed in, or the smallest that will do. `need` is that smallest size, for saying so.
export function blankFor(g, s) {
  const wOk = (v) => !!lay(g, { ...s, align: 'blocks' }, v, CAM_BLANK.most), needW = smallest(CAM_BLANK.w, wOk) || CAM_BLANK.most, W = s.blankW || needW;
  const wide = Math.max(W, needW), needL = smallest(CAM_BLANK.l, (v) => !!lay(g, s, wide, v)) || CAM_BLANK.most, L = s.blankL || needL;
  return { W, L, need: { W: needW, L: needL }, at: lay(g, s, W, L) };
}

const ptsOf = (p) => (p.circle ? expandArcs(p.verts, true, 0.01) : expandArcs(p.verts, p.closed, 0.01));

// Returns { ok, problems, notes, name, W, L, T, y, dowels, shop, units, sides: [{ side, title, paths, layers, ops }], bits, contours }.
// An op is { n, side, name, kind, bits: [keys], depth, layers, ... }; `bits` lists each bit with how deep it has to reach.
// `relief` (from reliefOf) adds the contours; without it, a design that has them says so in `contours: 'waiting'`.
export function buildCutPlan(design, g, rawShop, relief = null) {
  // nothing to cut from the back: the body is cut from the top alone, with no turning over and no dowels to find the place again
  const one = !needsBack(design, g), shop = { ...cleanCam(rawShop), ...(one ? { align: 'blocks', outline: 'second', first: 'top' } : {}) }, T = design.body.thickness, problems = [], notes = [], sizeOf = (v) => (design.units === 'mm' ? `${+v.toFixed(1)} mm` : `${+(v / 25.4).toFixed(3)} in`);
  const { W, L, need, at } = blankFor(g, shop), y0 = at ? at.y : L / 2 - (g.bbox.y0 + g.bbox.y1) / 2;
  if (g.hollow) problems.push('A semi-hollow body is made from two pieces, a core and a top. This plan is for one solid blank, so it can’t cut one yet.');
  if (!at) {
    const w = W < need.W - 1e-6, l = L < need.L - 1e-6;
    problems.push(`The body, ${shop.align === 'dowels' ? 'its dowels and the path of the bit need' : 'with room for the bit around it, needs'} a blank at least ${[w ? `${sizeOf(need.W)} wide` : '', l || !w ? `${sizeOf(need.L)} long` : ''].filter(Boolean).join(' and ')}.`);
  }
  const vec = buildCncVectors(design, g, { units: 'mm' }), move = (q) => ({ ...q, x: q.x + W / 2, y: q.y + y0 });
  const dowels = at ? at.dowels : [], order = one ? ['top'] : shop.first === 'top' ? ['top', 'back'] : ['back', 'top'], lastSide = order[order.length - 1];
  const R = shop.rough / 2, r = shop.small / 2, body = toRegion([g.outline.map(move)]), flipped = toRegion([mirrorX(g.outline).map(move)]), through = T + shop.past;
  const reach = new Map(), use = (key, d, depth, what) => { const b = reach.get(key) || { key, d, what, depth: 0 }; b.depth = Math.max(b.depth, depth); reach.set(key, b); };
  const bit = (key, depth) => { if (key === 'rough') use(key, shop.rough, depth, 'Flat-end bit, for roughing and most pockets'); else if (key === 'finish') use(key, shop.finish, depth, 'Ball nose bit, for the contours'); else if (key === 'small') use(key, shop.small, depth, 'Flat-end bit, for tight corners and holes'); else use(key, drills.get(key), depth, 'Drill'); return key; }, drills = new Map();
  const noDepth = [], tight = [];

  // how a round hole is made: { kind, bits }
  const holeCut = (d) => {
    if (Math.abs(d - shop.small) <= SAME) return { kind: 'drill', bits: ['small'] };
    if (Math.abs(d - shop.rough) <= SAME) return { kind: 'drill', bits: ['rough'] };
    if (d > shop.small) return { kind: 'pocket', bits: d >= shop.rough + 3 ? ['small', 'rough'] : ['small'] };
    const key = `drill-${(Math.round(d * 10) / 10).toFixed(1)}`; drills.set(key, d); return { kind: 'drill', bits: [key] };
  };
  // how a pocket is cleared: with the roughing bit where it fits, and the small bit where the corners are too tight for it
  // (only wood inside the body counts: the neck pocket's far corners are out in the waste)
  const pocketCut = (polys, name, wood) => {
    const reg = toRegion(polys), big = opening(reg, R, 0.01), left = (cut) => regionArea(intersect(difference(reg, cut), wood));
    if (big.length && left(big) < CORNER) return ['rough'];
    if (!/ cover end to press$/.test(name) && left(opening(reg, r, 0.01)) > CORNER) tight.push(name); // (that step opens onto the rest of its recess)
    return big.length ? ['small', 'rough'] : ['small'];
  };

  // how far a hole that goes right through is spared by a pocket on the other face, which it only has to reach
  const meets = (c, side) => { const x = side === 'top' ? c.x : -c.x; return Math.max(0, ...g.cuts.filter((q) => q.side !== side && q.depth > 0 && q.depth < T && signedDist({ x, y: c.y }, q.poly) < -c.r).map((q) => q.depth)); };
  const sides = ['top', 'back'].filter((k) => order.includes(k)).map((side) => {
    const file = vec.files.find((f) => f.side === side), isFirst = order[0] === side, isLast = side === lastSide, layers = [], paths = [], ops = [];
    const layer = (name, what, use_) => { if (!layers.find((q) => q.name === name)) layers.push({ name, what, use: use_ }); };
    if (dowels.length) { layer('DOWELS', 'Dowel holes', 'hold'); for (const d of dowels) paths.push({ layer: 'DOWELS', closed: true, circle: { x: d.x, y: d.y, r: d.d / 2 } }); }
    // the back file is only written when something is cut from the back; its outline and through holes are the top's, mirrored
    const src = file || { layers: vec.files[0].layers.filter((q) => /^(BODY_OUTLINE|GUIDE_|THROUGH_)/.test(q.name)), paths: vec.files[0].paths.filter((q) => /^(BODY_OUTLINE|GUIDE_|THROUGH_)/.test(q.layer)).map((p) => (p.circle ? { ...p, circle: { ...p.circle, x: -p.circle.x } } : { ...p, verts: mirrorVerts(p.verts, p.closed) })) };
    const pockets = [], holes = [];
    for (const q of src.layers) {
      const mine = src.paths.filter((p) => p.layer === q.name), circles = mine.length > 0 && mine.every((p) => p.circle), thru = /^THROUGH_/.test(q.name);
      const kind = q.name === 'BODY_OUTLINE' ? 'outline' : GUIDE.test(q.name) ? 'guide' : q.depth === null ? 'nodepth' : thru && !isFirst ? 'done' : circles ? 'hole' : 'pocket';
      layer(q.name, q.what, kind);
      for (const p of mine) paths.push(p.circle ? { layer: q.name, closed: true, circle: { x: p.circle.x + W / 2, y: p.circle.y + y0, r: p.circle.r } } : { layer: q.name, closed: p.closed, verts: p.verts.map(move) });
      if (kind === 'nodepth') noDepth.push(q.what);
      if (kind === 'hole') holes.push({ q, d: mine[0].circle.r * 2, n: mine.length, depth: thru ? T - Math.min(...mine.map((p) => meets(p.circle, side))) + shop.past : Math.min(q.depth, T) });
      if (kind === 'pocket') pockets.push({ q, polys: mine.map((p) => ptsOf(p)), n: mine.length, depth: /_THROUGH$/.test(q.name) ? through : q.depth });
    }
    const add = (o) => { o.bits.forEach((b) => bit(b, o.reach || o.depth)); ops.push({ side, ...o }); };
    if (isFirst && dowels.length) add({ name: 'Dowel holes, into the spoilboard', what: `right through the blank and ${sizeOf(shop.dowelInto)} into the spoilboard`, ...holeCut(shop.dowel), depth: T + shop.dowelInto, layers: ['DOWELS'] });
    const skin = relief && relief[side];
    if (skin && skin.deepest > 0.05) {
      const area = contourArea(skin, side === 'top' ? body : flipped, shop.finish / 2), name = `${side.toUpperCase()}_CONTOUR_AREA`;
      if (area.length) {
        layer(name, 'The area the contours are cut in', 'area'); for (const p of area.flatMap((e) => [e.outer, ...e.holes])) paths.push({ layer: name, closed: true, verts: p.map((v) => ({ x: v.x, y: v.y, bulge: 0 })) });
        if (skin.deepest > 2 * shop.leave && skin.deepest > 1) add({ name: 'Contours, roughing', what: `leaves ${sizeOf(shop.leave)} for the ball nose`, kind: 'rough3d', bits: ['rough'], depth: skin.deepest, layers: [name] });
        add({ name: 'Contours, finishing', what: 'with the ball nose', kind: 'finish3d', bits: ['finish'], depth: skin.deepest, layers: [name] });
      }
    }
    for (const p of pockets.sort((a, b) => b.depth - a.depth)) add({ name: cap(p.q.what), kind: 'pocket', bits: pocketCut(p.polys, cap(p.q.what), side === 'top' ? body : flipped), depth: p.depth, layers: [p.q.name], count: p.n });
    for (const h of holes) add({ name: cap(h.q.what), what: `${sizeOf(h.d)} across`, ...holeCut(h.d), depth: h.depth, layers: [h.q.name], count: h.n });
    const half = shop.outline === 'both', lap = half ? T / 2 + (isLast ? 1 : 0) : through;
    const held = !isLast ? { tabs: [], more: 0 } : placeTabs(paths.find((p) => p.layer === 'BODY_OUTLINE'), shop.tabs, g, y0, half || one ? null : relief && relief[order[0]], W);
    if (isLast || half) add({ name: !isLast ? 'Outline, first half' : 'Outline', what: !isLast ? 'half the thickness' : shop.tabs ? `last, with ${shop.tabs} tabs` : 'last, with no tabs', kind: 'outline', bits: ['rough'], depth: lap, layers: ['BODY_OUTLINE'], tabs: held.tabs, tabThick: shop.tabThick + held.more, last: isLast });
    return { side, title: side === 'top' ? 'Top' : 'Back', first: isFirst, layers, paths, ops };
  });
  const ordered = order.map((k) => sides.find((q) => q.side === k)); let n = 0; for (const q of ordered) for (const o of q.ops) o.n = ++n;

  if (shop.outline === 'second' || shop.outline === 'both') { const c = regionArea(closing(body, R, 0.01)) - regionArea(body); if (c > 4) notes.push(`The ${sizeOf(shop.rough)} bit is too big for the tightest inside curve of the outline. It leaves a little wood there to file or sand away.`); }
  if (tight.length) notes.push(`Corners tighter than the ${sizeOf(shop.small)} bit are left round: ${list(tight)}. Square them with a chisel, or use a smaller bit.`);
  if (noDepth.length) notes.push(`No depth has been entered for ${list(noDepth.map((s) => s.toLowerCase()))}, so nothing cuts them. Their circles are in the file.`);
  for (const c of g.cuts) if (c.tip && !c.tip.step) notes.push(`The sloped end under the ${c.label.replace(/ recess$/, '').replace(/^./, (q) => q.toLowerCase())} is not cut. Its line is in the file: slope it with a chisel, or choose a flat step for it.`);
  const { top: rT, back: rB } = edgeRounds(design); if (rT > 0.05 || rB > 0.05) notes.push('The rounded edges are left square. Round them with a roundover bit in a router afterward.');
  if (g.binding) notes.push('The binding channel is not cut. Its line is in the file.');
  if (g.purfling) notes.push('The purfling channel is not cut. Its lines are in the file.');
  if (vec.unverified.length) notes.push('Some of the neck’s sizes have not been checked against a real neck. Measure yours before you cut the pocket.');
  const contours = !hasContours(design, g) ? 'none' : relief ? 'in' : 'waiting';
  if (contours === 'waiting') bit('finish', 0); // (it will be needed; how far it reaches is not known yet)
  return { ok: !problems.length, problems, notes, name: design.name, W, L, T, need, y: y0, dowels, shop, order, one, units: design.units === 'in' ? 'in' : 'mm', sides, ordered, bits: [...reach.values()], contours, relief, body: g.outline.map(move) };
}
const list = (a) => { const u = [...new Set(a)]; return u.length > 1 ? `${u.slice(0, -1).join(', ')} and ${u[u.length - 1]}` : u[0]; };
const mirrorVerts = (v, closed) => { const n = v.length, o = v.map((q, i) => { const prev = closed ? v[(i - 1 + n) % n] : v[i - 1]; return { x: -q.x, y: q.y, bulge: prev ? prev.bulge || 0 : 0 }; }).reverse(); return o; };

// Tabs, evenly round the outline and kept away from the neck's end of the body, where the wood is narrow. A tab stands on the
// face that is down, the one cut first. Where a contour has already taken that face's edge away there would be nothing for it
// to hold on to, so tabs go where the edge is whole; if it is cut back all the way round, they are made that much thicker.
function placeTabs(path, count, g, y0, taken, W) {
  if (!count || !path) return { tabs: [], more: 0 };
  const p = expandArcs(path.verts, true, 0.05), top = g.mouthY + y0 - 40, spots = [];
  const gone = (q) => { if (!taken) return 0; const i = Math.max(0, Math.min(taken.nx - 1, Math.floor((W - q.x) / taken.dx))), j = Math.max(0, Math.min(taken.ny - 1, Math.floor(q.y / taken.dy))); return taken.T - taken.z[j * taken.nx + i]; };
  p.forEach((a, i) => { const b = p[(i + 1) % p.length], l = Math.hypot(b.x - a.x, b.y - a.y), n = Math.max(1, Math.round(l)); for (let k = 0; k < n; k++) { const q = { x: a.x + ((b.x - a.x) * k) / n, y: a.y + ((b.y - a.y) * k) / n }; spots.push({ ...q, l: l / n, gone: q.y < top ? gone(q) : Infinity }); } });
  const least = Math.min(...spots.map((q) => q.gone)); if (!Number.isFinite(least)) return { tabs: [], more: 0 };
  const good = (q) => q.gone <= least + 0.5, start = Math.max(0, spots.findIndex((q, i) => good(q) && !good(spots[(i - 1 + spots.length) % spots.length]))), ring = [...spots.slice(start), ...spots.slice(0, start)].filter(good), all = ring.reduce((t, q) => t + q.l, 0), tabs = [];
  let run = 0; for (const q of ring) { run += q.l; if (tabs.length < count && run >= (all * (tabs.length + 0.5)) / count) tabs.push({ x: q.x, y: q.y }); }
  return { tabs, more: least + (least > 0.05 ? 0.5 : 0) };
}

// ---- the contours, as heights ----
// The body to measure them from: contours only, square edges, no pockets, holes or channels. `expectVolume` is the sliced solid's.
export function contourSolid(cad, design, g) {
  const bare = { ...g, purfling: null, binding: null, cuts: [], holes: [], chamberCuts: [] }, square = { ...design, body: { ...design.body, roundTopOn: false, roundBackOn: false } };
  const built = buildBodySolid(cad.rc, cad.oc, design, bare, { roundovers: false, pockets: false, expectVolume: buildLayers(square, bare).volume }), mesh = built.shape.mesh({ tolerance: STL_TOLERANCE, angularTolerance: 0.2 });
  try { built.shape.delete(); } catch (e) { /* already released */ }
  return mesh;
}
// `mesh` is { vertices, triangles } of the body with its contours and square edges, without pockets or holes, in the design's
// own position. Returns { top, back }, each { nx, ny, dx, dy, z (height above the face that is down), depth (below the face that
// is up), deepest }, over the whole blank. Outside the body the height carries on from the nearest point of the body's edge, so
// the bit runs off the edge level instead of diving past it; the outline is cut later.
export function reliefOf(mesh, plan, grid = GRID) {
  const { W, L, T, y: y0 } = plan, nx = Math.round(W / grid), ny = Math.round(L / grid), dx = W / nx, dy = L / ny, hi = new Float32Array(nx * ny).fill(-1), lo = new Float32Array(nx * ny).fill(1e9), v = mesh.vertices, t = mesh.triangles;
  for (let i = 0; i < t.length; i += 3) {
    const a = t[i] * 3, b = t[i + 1] * 3, c = t[i + 2] * 3, ax = (v[a] + W / 2) / dx - 0.5, ay = (v[a + 1] + y0) / dy - 0.5, bx = (v[b] + W / 2) / dx - 0.5, by = (v[b + 1] + y0) / dy - 0.5, cx = (v[c] + W / 2) / dx - 0.5, cy = (v[c + 1] + y0) / dy - 0.5;
    const D = (bx - ax) * (cy - ay) - (cx - ax) * (by - ay), ux = v[b] - v[a], uy = v[b + 1] - v[a + 1], uz = v[b + 2] - v[a + 2], wx = v[c] - v[a], wy = v[c + 1] - v[a + 1], wz = v[c + 2] - v[a + 2], up = ux * wy - uy * wx;
    if (Math.abs(up) < 0.15 * Math.hypot(uy * wz - uz * wy, uz * wx - ux * wz, up) || Math.abs(up) < 0.002 * Math.max(Math.hypot(ux, uy), Math.hypot(wx, wy), Math.hypot(wx - ux, wy - uy))) continue; // (steeper than 81 degrees is the body's wall, which has no height to give; or a facet of no width)
    const x0 = Math.max(0, Math.ceil(Math.min(ax, bx, cx) - 1e-6)), x1 = Math.min(nx - 1, Math.floor(Math.max(ax, bx, cx) + 1e-6)), ya = Math.max(0, Math.ceil(Math.min(ay, by, cy) - 1e-6)), yb = Math.min(ny - 1, Math.floor(Math.max(ay, by, cy) + 1e-6));
    for (let j = ya; j <= yb; j++) for (let k = x0; k <= x1; k++) {
      const u = ((k - ax) * (cy - ay) - (cx - ax) * (j - ay)) / D, w = ((bx - ax) * (j - ay) - (k - ax) * (by - ay)) / D; if (u < -1e-6 || w < -1e-6 || u + w > 1 + 1e-6) continue;
      const z = v[a + 2] + u * (v[b + 2] - v[a + 2]) + w * (v[c + 2] - v[a + 2]), o = j * nx + k; if (up > 0) { if (z > hi[o]) hi[o] = z; } else if (z < lo[o]) lo[o] = z;
    }
  }
  // (each face has its own edge: the back of a contour can reach a hair farther than the top)
  const topFrom = nearestCell(nx, ny, (o) => hi[o] >= 0), backFrom = nearestCell(nx, ny, (o) => lo[o] < 1e8), side = (heightAt, from) => { const z = new Float32Array(nx * ny); let deepest = 0; for (let o = 0; o < z.length; o++) { const h = Math.min(T, Math.max(0, heightAt(from[o]))); z[o] = h > T - 0.005 ? T : h; if (T - z[o] > deepest) deepest = T - z[o]; } return { nx, ny, dx, dy, T, z, deepest }; };
  const top = side((o) => hi[o], topFrom), back = side((o) => T - lo[o], backFrom);
  for (let j = 0; j < ny; j++) back.z.subarray(j * nx, (j + 1) * nx).reverse(); // the blank turned over
  return { top, back };
}
// For every cell, the nearest cell the body covers (two sweeps each way; good to a fraction of a cell).
export function nearestCell(nx, ny, has) {
  const at = new Int32Array(nx * ny).fill(-1), d2 = (o, s) => { const x = (o % nx) - (s % nx), y = Math.floor(o / nx) - Math.floor(s / nx); return x * x + y * y; };
  for (let o = 0; o < at.length; o++) if (has(o)) at[o] = o;
  const look = (o, i, j) => { if (i < 0 || j < 0 || i >= nx || j >= ny) return; const s = at[j * nx + i]; if (s >= 0 && (at[o] < 0 || d2(o, s) < d2(o, at[o]))) at[o] = s; };
  for (let pass = 0; pass < 2; pass++) {
    for (let j = 0; j < ny; j++) { for (let i = 0; i < nx; i++) { const o = j * nx + i; look(o, i - 1, j); look(o, i, j - 1); look(o, i - 1, j - 1); look(o, i + 1, j - 1); } for (let i = nx - 1; i >= 0; i--) look(j * nx + i, i + 1, j); }
    for (let j = ny - 1; j >= 0; j--) { for (let i = nx - 1; i >= 0; i--) { const o = j * nx + i; look(o, i + 1, j); look(o, i, j + 1); look(o, i + 1, j + 1); look(o, i - 1, j + 1); } for (let i = 0; i < nx; i++) look(j * nx + i, i - 1, j); }
  }
  return at;
}
// Where the surface lies below the flat face: the area the ball nose has to cover, run on past the body's edge by a little more
// than its radius so its tip clears the edge.
function contourArea(skin, body, past) {
  const f = new Float32Array(skin.z.length); for (let i = 0; i < f.length; i++) f[i] = skin.T - skin.z[i];
  const loops = levels(f, skin.nx, skin.ny, 1, 0, 0, 0.03).map((l) => l.map((q) => ({ x: (q.x + 0.5) * skin.dx, y: (q.y + 0.5) * skin.dy })));
  if (!loops.length) return [];
  // specks no bit could cut are dropped, and the line is smoothed by a hair, since it comes off a grid
  const cut = opening(intersect(nest(loops), offset(body, past + 1, 0.02)), 0.6, 0.02);
  return cut.map((e) => ({ outer: thin(e.outer), holes: e.holes.filter((h) => Math.abs(signedArea(h)) > 4).map(thin) })).filter((e) => Math.abs(signedArea(e.outer)) > 4 && e.outer.length > 2);
}
// Fewer points, none of them moving the line more than 0.1 mm.
function thin(p, tol = 0.1) {
  const keep = new Uint8Array(p.length), go = (a, b) => { let far = -1, d = tol; const A = p[a], B = p[b % p.length], l = Math.hypot(B.x - A.x, B.y - A.y) || 1e-9; for (let i = a + 1; i < b; i++) { const q = p[i], e = l < 1e-6 ? Math.hypot(q.x - A.x, q.y - A.y) : Math.abs((q.x - A.x) * (B.y - A.y) - (q.y - A.y) * (B.x - A.x)) / l; if (e > d) { d = e; far = i; } } if (far > 0) { keep[far] = 1; go(a, far); go(far, b); } };
  const h = Math.floor(p.length / 2); keep[0] = keep[h] = 1; go(0, h); go(h, p.length); return p.filter((_, i) => keep[i]);
}
