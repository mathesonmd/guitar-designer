// A flush cover over a cavity in the back: the recess it drops into, the screws or magnets in its ledge, the way it comes off again,
// and the cover itself as a part to cut. The settings are `cavity.lid` (data/covers.js), with `cavity.ledge` and `cavity.coverDepth`.
import { offset, difference, intersect, opening, largestOuter, regionArea } from '../core/clip.js';
import { circlePoly, convexHull, pointInPoly, distToPoly, minDistPolys, bbox, densify, roundRect } from '../core/poly.js';
import { cleanLid, ENDS } from '../data/covers.js';
import { edgeScrews, footprint } from './controls.js';
import { edgeRounds } from './design.js';
import { bellyDish } from './solid.js';

const dot = (p, u) => p.x * u.x + p.y * u.y;
const spun = (q, a) => ({ x: q.x * Math.cos(a) - q.y * Math.sin(a), y: q.x * Math.sin(a) + q.y * Math.cos(a) });
const PART_AIR = 1; // between a part and the wood left for a screw or magnet
const MOST_TIP = 0.45; // the most of the cover's length that the end to press may take

// The way a shape lies: the directions of its tightest box, named as the builder sees them, and the middle of that box.
export function lieOf(poly) {
  const h = convexHull(poly); let best = null;
  for (let i = 0; i < h.length; i++) {
    const a = h[i], b = h[(i + 1) % h.length], l = Math.hypot(b.x - a.x, b.y - a.y); if (l < 1e-6) continue;
    const u = { x: (b.x - a.x) / l, y: (b.y - a.y) / l }, v = { x: -u.y, y: u.x }, S = h.map((q) => dot(q, u)), W = h.map((q) => dot(q, v));
    const s0 = Math.min(...S), s1 = Math.max(...S), w0 = Math.min(...W), w1 = Math.max(...W), area = (s1 - s0) * (w1 - w0);
    if (!best || area < best.area * 0.999) best = { area, u, v, c: { x: (u.x * (s0 + s1) + v.x * (w0 + w1)) / 2, y: (u.y * (s0 + s1) + v.y * (w0 + w1)) / 2 } };
  }
  const flip = (q, on) => (on ? { x: -q.x, y: -q.y } : q), [a, b] = Math.abs(best.u.y) >= Math.abs(best.v.y) ? [best.u, best.v] : [best.v, best.u];
  const up = flip(a, a.y < 0), out = flip(b, b.x * (best.c.x < 0 ? -1 : 1) < 0);
  return { c: best.c, up, down: flip(up, true), out, in: flip(out, true) };
}
// Where a line from inside a shape leaves it, going one way.
function edgeFrom(c, u, poly) {
  let far = 0;
  poly.forEach((a, i) => { const b = poly[(i + 1) % poly.length], dx = b.x - a.x, dy = b.y - a.y, k = u.x * dy - u.y * dx; if (Math.abs(k) < 1e-12) return; const t = ((a.x - c.x) * dy - (a.y - c.y) * dx) / k, s = ((a.x - c.x) * u.y - (a.y - c.y) * u.x) / k; if (s >= -1e-9 && s <= 1 + 1e-9 && t > far) far = t; });
  return { x: c.x + u.x * far, y: c.y + u.y * far };
}

// The line the screws or magnets sit on.
export const holdLine = (recess, lid) => largestOuter(offset(recess, -Math.max(0.05, lid.inset), 0.01));

// `poly` is the cavity as drawn; `holes` are those already in the body. Returns null when there is no cover, otherwise
//   { cuts, holes, poly (the cavity with wood left standing for each screw or magnet), recess, made (the cover: g.covers) }
export function buildCover(design, c, poly, holes, tol = 0.02) {
  if (!c.cover || c.side !== 'back' || !(c.ledge > 0) || !(c.coverDepth > 0)) return null;
  const recess = largestOuter(offset(poly, c.ledge, tol / 2)); if (!recess) return null;
  const lid = cleanLid(c.lid, true), T = design.body.thickness, thick = Math.min(c.coverDepth, T - 1), lie = lieOf(recess), u = lie[lid.end], way = lid.hold === 'screws' ? 'none' : lid.open;
  const S = recess.map((q) => dot(q, u)), s0 = Math.min(...S), s1 = Math.max(...S), v = { x: -u.y, y: u.x };
  const made = { id: c.id, lid, name: `${c.name} cover`, thickness: thick, hold: lid.hold, way, end: lid.end, holes: [], pockets: [], tip: null, notch: null, finger: null, spots: [] };
  const cuts = [], bored = [];

  if (way === 'tip') { // past the pivot the floor of the recess drops away, so the cover rocks over it
    const run = Math.min(lid.tipLong, (s1 - s0) * MOST_TIP), at = s1 - run, drop = Math.min(lid.tipDrop, Math.max(0.1, T - 1 - thick)), B = 2000;
    const beyond = (s) => { const p = (a, b) => ({ x: u.x * a + v.x * b, y: u.y * a + v.y * b }); return largestOuter(intersect([recess], [[p(s, -B), p(s + B, -B), p(s + B, B), p(s, B)]])); };
    made.tip = { u, v, end: lid.end, at, run, drop, step: lid.tipStep, s0, s1, beyond, poly: beyond(at), rise: (drop * (at - s0)) / run, wanted: lid.tipLong };
  }
  cuts.push({ id: c.id + ':cover', kind: 'cover', label: `${c.name} cover recess`, side: 'back', poly: recess, depth: thick, ref: c.id, ...(made.tip && made.tip.poly ? { tip: made.tip } : {}) });
  const r = lid.fingerD / 2;
  if (way === 'notch') {
    const q = edgeFrom(lie.c, u, recess); made.notch = { ...q, d: lid.fingerD, depth: Math.min(T, thick + lid.notchDeep) };
    cuts.push({ id: c.id + ':notch', kind: 'cover', label: `${c.name} finger notch`, side: 'back', poly: circlePoly(q.x, q.y, r, tol / 2), depth: made.notch.depth, ref: c.id });
  }
  if (way === 'hole') { // over the cavity, so there is room under it for a finger
    const q = edgeFrom(lie.c, u, poly), k = Math.min(r + 1, Math.hypot(q.x - lie.c.x, q.y - lie.c.y)); made.finger = { x: q.x - u.x * k, y: q.y - u.y * k, d: lid.fingerD };
    made.holes.push({ ...made.finger, what: 'Finger hole' });
  }

  let inner = poly;
  made.unsized = lid.hold === 'magnets' && !(lid.magD > 0 && lid.magT > 0); // nothing is drawn or cut for magnets until their size is picked
  if (lid.hold !== 'none' && !made.unsized) {
    const mag = lid.hold === 'magnets', d = mag ? lid.magD : lid.pilotD, line = holdLine(recess, lid);
    // each keeps clear of the parts in the cavity, of holes already there, of the end that is pressed, and of the notch or finger hole
    const parts = design.controls.filter((q) => !q.mount).map((q) => footprint(q, 0, 0.1)), near = parts.filter((p) => regionArea(intersect(p, recess)) > 1), extra = lid.post - 2.5;
    const wood = (q, extra) => {
      let m = 60;
      for (const p of near) { const e = distToPoly(q, p).d; m = Math.min(m, (pointInPoly(q, p) ? -e : e) - extra); }
      for (const h of holes) if (h.d > 0 && h.kind !== 'control') m = Math.min(m, Math.hypot(h.x - q.x, h.y - q.y) - h.d / 2);
      if (made.tip) m = Math.min(m, made.tip.at - dot(q, u) + 1.5);
      const f = made.notch || made.finger; if (f) m = Math.min(m, Math.hypot(f.x - q.x, f.y - q.y) - f.d / 2);
      return m;
    };
    const center = bbox(recess), mid = { x: center.cx, y: center.cy };
    if (line) {
      const { up, out, c: m } = lie, ray = (w) => edgeFrom(m, w, line), corner = (a, b) => { const L = line.map((q) => a * dot(q, up) + b * dot(q, out)); return line[L.indexOf(Math.max(...L))]; };
      const starts = lid.n === 1 ? [ray({ x: -u.x, y: -u.y })] : lid.n === 2 ? [ray(up), ray({ x: -up.x, y: -up.y })] : lid.n === 4 ? [corner(1, 1), corner(1, -1), corner(-1, -1), corner(-1, 1)] : null;
      made.spots = lid.at ? lid.at.map((q) => { const p = spun(q, c.angle || 0), e = distToPoly({ x: mid.x + p.x, y: mid.y + p.y }, line); return { x: e.x, y: e.y }; }) : edgeScrews(recess, { n: lid.n, d, inset: Math.max(0.05, lid.inset) }, (q) => wood(q, extra), starts);
      made.spots = made.spots.map((q, i) => ({ i, x: q.x, y: q.y, room: wood(q, PART_AIR + 0.5) - d / 2 })); // (at least half a millimeter of wood between it and a part's air)
    }
    const post = d / 2 + lid.post, bit = design.tooling.cavity.bit / 2, round = (w) => made.spots.map((q) => circlePoly(q.x, q.y, w, tol / 2));
    if (made.spots.length) {
      // the cavity gives way to them; what the bit could not reach beside one is left as wood too
      const stand = near.length ? difference(round(post), near.flatMap((p) => offset([p], PART_AIR, tol / 2).map((e) => e.outer))) : null; // (a part keeps its air, and the wood beside it is that much thinner)
      const left = stand ? difference([poly], stand.map((e) => e.outer)) : difference([poly], round(post)); let next = left;
      if (regionArea(left) < regionArea([{ outer: poly, holes: [] }]) - 0.01) { const slivers = intersect(difference(left, opening(left, bit, tol / 2)), round(post + 2 * bit)); if (slivers.length) next = difference(left, slivers.flatMap((e) => offset([e.outer], 0.002, 0.01).map((o) => o.outer))); }
      inner = largestOuter(next) || poly; made.lost = regionArea(next) - regionArea([{ outer: inner, holes: [] }]);
    }
    for (const q of made.spots) {
      bored.push({ id: `${c.id}:hold${q.i}`, kind: mag ? 'covermagnet' : 'coverscrew', label: `${c.name} cover ${mag ? 'magnet' : 'screw'}`, short: mag ? 'Magnet' : 'Cover screw', side: 'back', x: q.x, y: q.y, d, ref: c.id, depth: mag ? Math.min(T, thick + lid.magT) : lid.pilotDeep > 0 ? Math.min(T, thick + lid.pilotDeep) : null });
      if (!mag) made.holes.push({ x: q.x, y: q.y, d: lid.screwD, what: 'Screw' });
      else if (lid.mate) made.pockets.push({ x: q.x, y: q.y, d, depth: lid.mateDeep, what: 'Magnet pocket' });
    }
  }
  made.outer = lid.gap > 0 ? largestOuter(offset(recess, -lid.gap, tol / 2)) || recess : recess;
  made.recess = recess;
  return { cuts, holes: bored, poly: inner, recess, made };
}

// A screw or magnet dragged to `to` settles on the line they all sit on. Moving, adding or removing one stores them all where they are.
const keep = (design, g, id, fn) => ({ ...design, cavities: design.cavities.map((c) => {
  const made = c.id === id && g.covers.find((q) => q.id === id); if (!made) return c;
  const b = bbox(made.recess), local = (q) => { const p = spun({ x: q.x - b.cx, y: q.y - b.cy }, -(c.angle || 0)); return { x: Math.round(p.x * 1000) / 1000, y: Math.round(p.y * 1000) / 1000 }; };
  const line = holdLine(made.recess, cleanLid(c.lid, true)), list = fn(made.spots.map((q) => ({ x: q.x, y: q.y })), (q) => (line ? distToPoly(q, line) : q));
  return { ...c, lid: { ...cleanLid(c.lid, true), at: list.map(local), n: list.length } };
}) });
export const placeHold = (design, g, id, i, to) => keep(design, g, id, (all, on) => all.map((q, k) => (k === i ? on(to) : q)));
export const dropHold = (design, g, id, i) => keep(design, g, id, (all) => (all.length > 1 ? all.filter((_, k) => k !== i) : all));

// A new cavity, moved in from the edge just as far as its cover's recess needs, and turned with it where that helps.
export function settleCover(design, g, c) {
  const keep = Math.max(design.tooling.minWall, edgeRounds(design).back) + 2;
  for (let back = 0; back <= 40; back += 2) for (const angle of [0, -0.15, -0.3]) {
    const e = { ...c, x: c.x - back, angle }, r = roundRect(c.w + 2 * c.ledge, c.h + 2 * c.ledge, c.r + c.ledge, 0.1).map((q) => { const p = spun(q, angle); return { x: e.x + p.x, y: e.y + p.y }; });
    if (r.every((q) => pointInPoly(q, g.outline)) && minDistPolys(r, g.outline).d >= keep) return e;
  }
  return c;
}

// What to look at before cutting: { level, ref, at, title, detail }. `L` writes a length.
export function coverChecks(design, g, L) {
  const out = [], T = design.body.thickness, wall = design.tooling.minWall, dish = bellyDish(design.contours.belly, T - 3), round = edgeRounds(design).back;
  for (const m of g.covers) {
    const c = design.cavities.find((q) => q.id === m.id), lid = cleanLid(c.lid, true), name = m.name.charAt(0).toLowerCase() + m.name.slice(1), n = out.length, thing = m.hold === 'magnets' ? 'magnet' : 'screw';
    const say = (level, title, detail, at) => out.push({ level, ref: m.id, title, detail, ...(at ? { at } : {}) });
    const v = g.cavities.find((q) => q.id === m.id);
    if (v.depth <= m.thickness + 0.5) say('error', `The recess for the ${name} is as deep as the cavity`, `The cavity is ${L(v.depth)} deep and the cover ${L(m.thickness)} thick. Make the cavity deeper or the cover thinner.`);
    // the recess and its notch against the edge of the body and whatever is shaped there
    const edge = [m.recess, ...(m.notch ? [circlePoly(m.notch.x, m.notch.y, m.notch.d / 2, 0.1)] : [])], outside = edge.flat().find((q) => !pointInPoly(q, g.outline));
    if (outside) say('warn', `The ${edge[0].includes(outside) ? 'recess' : 'finger notch'} for the ${name} runs off the body`, edge[0].includes(outside) ? 'Move the cavity in, or make its ledge narrower.' : 'Put it at another end, or make it smaller.', outside);
    else {
      const gap = edge.map((p) => minDistPolys(p, g.outline)), near = gap.reduce((a, b) => (b.d < a.d ? b : a)), notch = near !== gap[0], fix = notch ? 'Put it at another end, or make it smaller.' : 'Move the cavity in, or make its ledge narrower.', least = Math.max(wall, round);
      if (near.d < least) say('warn', `The ${notch ? 'finger notch' : 'recess'} for the ${name} is ${L(near.d)} from the body edge`, near.d < round ? `It cuts into the back roundover, which is ${L(round)}. ${fix}` : `Your minimum wall is set to ${L(wall)}. ${fix}`, near.a);
      let low = 0, at = null; for (const q of densify(m.recess, 4)) { const d = Math.max(g.backAt(q.x, q.y), dish ? dish.depth(q.x, q.y) : 0); if (d > low) { low = d; at = q; } }
      if (low > 0.2) say('warn', `The ${name} will not sit flush`, `The back is carved ${L(low)} away at the edge of its recess. Move the cavity, or reshape the contour there.`, at);
    }
    for (const q of g.cuts) if (q.side === 'back' && q.ref !== m.id && q.kind !== 'channel' && regionArea(intersect([m.recess], [q.poly])) > 1) say('warn', `The recess for the ${name} runs into the ${q.label.charAt(0).toLowerCase()}${q.label.slice(1)}`, 'Move one of them.');
    if (g.neckPlate && regionArea(intersect([m.recess], [g.neckPlate.outline])) > 1) say('warn', `The recess for the ${name} runs under the neck plate`, 'Move the cavity away from the neck.');
    // what holds it
    const bad = m.spots.filter((q) => q.room < 0), cutInto = m.spots.find((q) => g.cuts.some((k) => k.side === 'back' && k.ref !== m.id && (pointInPoly(q, k.poly) || distToPoly(q, k.poly).d < (thing === 'magnet' ? lid.magD : lid.pilotD) / 2)));
    if (bad.length) say('warn', `${bad.length === 1 ? `A ${thing}` : `${bad.length} ${thing}s`} of the ${name} ${bad.length === 1 ? 'has' : 'have'} no room`, `${bad.length === 1 ? 'It runs' : 'They run'} into a part, a hole, or the end that opens. Drag ${bad.length === 1 ? 'it' : 'them'} along the ledge, or move the part.`, bad[0]);
    if (cutInto) say('warn', `A ${thing} of the ${name} lands over another cut`, 'There is no ledge under it there. Drag it along the ledge.', cutInto);
    if (m.unsized) say('warn', `Pick the size of the magnets for the ${name}`, 'Open the cavity under Controls and pick a size. Until then no holes are made for them.');
    else if (m.hold === 'magnets' && lid.inset < lid.magD / 2 + 0.3) say('warn', `The magnets for the ${name} break through its edge`, 'Set them farther in from the recess’s edge, or use smaller magnets.');
    if (m.hold !== 'none' && !m.unsized && !m.spots.length) say('warn', `The ${thing}s of the ${name} do not fit on it`, 'They sit too far in from its edge. Make that distance smaller.');
    if (m.lost > 20) say('warn', `The wood for a ${thing} cuts the ${c.name.charAt(0).toLowerCase()}${c.name.slice(1)} in two`, `Only the larger piece is cut. Move the ${thing}, or leave less wood around it.`);
    if (m.hold === 'magnets' && lid.mate && lid.mateDeep > m.thickness - 0.5) say('error', `The magnet pockets go through the ${name}`, `They are ${L(lid.mateDeep)} deep and the cover is ${L(m.thickness)} thick. Use thinner magnets in the cover.`);
    if (m.hold === 'magnets' && lid.magT + m.thickness > v.depth) say('warn', `The magnets for the ${name} go deeper than the cavity`, 'Use thinner magnets.');
    if (m.hold === 'magnets' && m.way === 'none') say('note', `Nothing helps you lift the ${name} off`, 'A flush cover on magnets leaves no edge to pull. Under “Comes off by”, add an end to press, a finger notch or a finger hole.');
    if (m.tip && m.tip.run < m.tip.wanted - 0.01) say('note', `The end you press is shortened to ${L(m.tip.run)}`, 'It can take a little under half of the cover, or nothing would lift.');
    if (out.length === n) say('ok', `The ${name} sits flush on a ${L(c.ledge)} ledge`, `${m.spots.length ? `${m.spots.length} ${thing}${m.spots.length === 1 ? '' : 's'}, each with wood round it.` : 'Nothing is set to hold it in.'}${m.tip ? ` Pressing the end down ${L(m.tip.drop)} lifts the other end about ${L(m.tip.rise)}.` : ''}`);
  }
  return out;
}
export { ENDS };
