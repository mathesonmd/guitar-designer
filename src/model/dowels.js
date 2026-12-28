// The dowel (alignment pin) holes every template shares. `tooling.regHoles` is null while the app chooses the two
// spots, a list once the builder has moved them, and an empty list when they are switched off.
import { derive } from './derive.js';
import { addOnDesign } from './addons.js';
import { bbox, circlePoly, pointInPoly, distToPoly, convexHull } from '../core/poly.js';
import { union, closing, intersect, difference, offset, largestOuter } from '../core/clip.js';
import { DOWEL, TAB } from '../data/templates.js';

// Wood between a point and the nearest hole edge, cavity edge or body edge (0 when it sits in or on one). With a guide
// bushing the template's openings are larger than the cavities: `grow` is by how much.
export function clearanceAt(p, g, extra = [], grow = 0) {
  if (!pointInPoly(p, g.outline)) return 0;
  let d = distToPoly(p, g.outline, true).d;
  for (const c of [...g.cuts, ...(g.chamberCuts || []), ...extra]) {
    if (c.kind === 'pickupPart' || c.kind === 'bridgePart') continue;
    if (pointInPoly(p, c.poly)) return 0;
    d = Math.min(d, Math.max(0, distToPoly(p, c.poly, true).d - grow));
  }
  for (const h of g.holes) d = Math.min(d, Math.max(0, Math.hypot(h.x - p.x, h.y - p.y) - h.d / 2));
  return d;
}

const growth = (design) => { const t = design.tooling.cavity; return t.mode === 'bushing' ? Math.max(0, (t.bushing - t.bit) / 2) : 0; };

// Two spots on the centerline: one 7 mm below the end of the neck pocket, as on the Black Chapel T-style template,
// the other under the bridge plate when there is one. Both move to the clearest spot near by if something is in the way.
export function centerlineDowels(design, g, extra = []) {
  const r = design.tooling.regPin / 2, grow = growth(design);
  const clearest = (y0, y1, prefer) => {
    if (prefer !== undefined && clearanceAt({ x: 0, y: prefer }, g, extra, grow) >= r + DOWEL.show) return { x: 0, y: Math.round(prefer * 100) / 100 };
    let best = { y: prefer !== undefined ? prefer : y1, c: -1 };
    for (let y = y0; y <= y1 + 1e-9; y += 0.5) { const c = clearanceAt({ x: 0, y }, g, extra, grow); if (c > best.c + 1e-9) best = { y, c }; }
    return { x: 0, y: Math.round(best.y * 2) / 2 };
  };
  const plate = g.bridge.outlines.map((o) => bbox(o)).find((b) => b.x0 < 0 && b.x1 > 0 && b.h > 2 * r + 12);
  const lowest = Math.min(...g.cuts.filter((c) => c.ref === 'bridge').map((c) => bbox(c.poly).y0));
  // a bridge with routs of its own: below them, or between its parts where nothing is left below
  const tail = g.bbox.y0 + r + 10, below = Math.min(lowest, 0) - r - 5;
  let bridgePin = Number.isFinite(lowest) ? clearest(tail, below > tail ? below : 6) : plate ? clearest(plate.y0 + r + 3, plate.y1 - r - 3) : clearest(-12, 6);
  let neckPin = clearest(g.heelY - 30, g.heelY - 6, g.heelY - 7);
  if (clearanceAt(neckPin, g, extra, grow) < r + DOWEL.show) neckPin = clearest(Math.min(g.heelY - 30, bridgePin.y + DOWEL.apart), g.heelY - 6); // no room there: farther down
  if (clearanceAt(bridgePin, g, extra, grow) < r + DOWEL.show) bridgePin = clearest(tail, neckPin.y - DOWEL.apart);
  return [bridgePin, neckPin];
}

// Spots a pickguard or control plate will hide, on a 4 mm grid that always includes the centerline.
function hiddenSpots(design, g, extra) {
  const r = design.tooling.regPin / 2, grow = growth(design), out = [];
  // Measuring every spot against every edge took half a second, on every change. So the places that will do are cut out as
  // shapes first, once a little too large and once a little too small: only a spot between the two is measured.
  const need = r + DOWEL.show, slack = 0.05, less = (polys, d) => (polys.length ? offset(polys, -d, 0.01) : []).flatMap((e) => [e.outer, ...e.holes]);
  const cuts = [...g.cuts, ...(g.chamberCuts || []), ...extra].filter((c) => c.kind !== 'pickupPart' && c.kind !== 'bridgePart').map((c) => c.poly), grown = (polys, d) => (polys.length ? offset(union(polys), d, 0.01) : []);
  const near = (p, by) => {
    const room = less([p.outer], r + 2 + by), body = less([g.outline], Math.max(r + DOWEL.inset, need) + by); if (!room.length || !body.length) return [];
    const off = [...grown(p.open.map((o) => o.poly), r + 2 + by), ...grown(cuts, need + grow + by), ...g.holes.map((h) => circlePoly(h.x, h.y, h.d / 2 + need + by, 0.01))];
    const kept = intersect(room, body); return off.length ? difference(kept, off) : kept;
  };
  const within = (q, R) => R.some((e) => pointInPoly(q, e.outer) && !e.holes.some((h) => pointInPoly(q, h)));
  for (const p of g.plates) {
    const b = bbox(p.outer), maybe = near(p, -slack), sure = near(p, slack);
    for (let x = Math.ceil(b.x0 / 4) * 4; x <= b.x1; x += 4) for (let y = Math.ceil(b.y0 / 4) * 4; y <= b.y1; y += 4) {
      const q = { x, y };
      if (!within(q, maybe)) continue;
      if (within(q, sure)) { out.push(q); continue; }
      if (!pointInPoly(q, p.outer) || distToPoly(q, p.outer, true).d < r + 2) continue;
      if (p.open.some((o) => pointInPoly(q, o.poly) || distToPoly(q, o.poly, true).d < r + 2)) continue;
      if (distToPoly(q, g.outline, true).d < r + DOWEL.inset) continue;
      if (clearanceAt(q, g, extra, grow) >= r + DOWEL.show) out.push(q);
    }
  }
  return out;
}

// Under the pickguard where two spots there are far enough apart, as near the centerline as that allows;
// otherwise one there and one on the centerline, or both on the centerline.
export function autoDowels(design, g, extra = []) {
  const line = centerlineDowels(design, g, extra), hid = hiddenSpots(design, g, extra);
  if (!hid.length) return line;
  const off = (p) => Math.abs(p.x) * 0.3;
  const farthest = (as, bs) => {
    const least = Math.min(...bs.map(off)); let best = null;
    for (const a of as) if (!best || DOWEL.spread - off(a) - least > best.v) for (const b of bs) { // (the rest cannot do better)
      if (best && DOWEL.spread - off(a) - off(b) <= best.v) continue;
      const d = Math.hypot(a.x - b.x, a.y - b.y), v = Math.min(d, DOWEL.spread) - off(a) - off(b);
      if (d >= DOWEL.apart && (!best || v > best.v)) best = { v, a, b };
    }
    return best && [best.a, best.b].sort((p, q) => p.y - q.y || p.x - q.x);
  };
  return farthest(hid, hid) || farthest(hid, line) || line;
}

// The routs and holes of an add-on template, as shapes a dowel has to keep clear of.
const cutsOf = (design, e) => { const a = addOnDesign(design, e, 0.02); return a ? [...a.cuts, ...a.holes.map((h) => ({ kind: 'hole', poly: circlePoly(h.x, h.y, h.d / 2, 0.05) }))] : []; };

// Adds an add-on template. The dowels stay exactly where they are, so it fits templates already cut; only when the
// new opening needs their spot is the app left to choose again.
export function withAddOn(design, e) {
  if (onTabs(design)) return { ...design, tooling: { ...design.tooling, extras: [...design.tooling.extras, e] } }; // clear of every opening
  const now = dowelsOf(design), g = derive(design, { tol: 0.02 }), cuts = cutsOf(design, e), least = design.tooling.regPin / 2 + 2;
  const stay = now.length > 0 && now.every((p) => clearanceAt(p, g, cuts, growth(design)) >= least);
  return { ...design, tooling: { ...design.tooling, extras: [...design.tooling.extras, e], ...(stay ? { regHoles: now } : {}) } };
}

// ---- dowels on tabs outside the body, for a guitar with nothing to hide them under (tooling.dowelPlace 'tabs') ----
export const onTabs = (design) => design.tooling.dowelPlace === 'tabs';
const reach = (design) => design.tooling.regPin / 2 + TAB.gap;

// The spot beside the body's edge nearest to p, as far out as a tab puts its dowel. Within 4 mm of the centerline it
// settles on it.
export function besideBody(design, outline, p) {
  const far = reach(design);
  if (Math.abs(p.x) < 4) {
    const b = bbox(outline), up = p.y > b.cy ? 1 : -1;
    let y = up > 0 ? b.y1 + far + 1 : b.y0 - far - 1;
    while (Math.abs(y - b.cy) > 1 && !pointInPoly({ x: 0, y }, outline) && distToPoly({ x: 0, y: y - up * 0.05 }, outline, true).d >= far) y -= up * 0.05;
    return { x: 0, y: Math.round(y * 100) / 100 };
  }
  const q = distToPoly(p, outline, true), out = !pointInPoly(p, outline), k = out ? 1 : -1;
  let nx = (p.x - q.x) * k, ny = (p.y - q.y) * k, l = Math.hypot(nx, ny);
  if (l < 1e-6) { nx = q.x; ny = 0; l = Math.abs(q.x) || 1; }
  return { x: Math.round((q.x + (nx / l) * far) * 100) / 100, y: Math.round((q.y + (ny / l) * far) * 100) / 100 };
}

// One at the bottom of the lower bout, on the centerline or as near it as a rout that runs off the edge there allows; one at the side of the bass horn: where the upper body is widest.
function autoTabs(design, g, extra = []) {
  const b = g.bbox, line = g.outline.flatMap((p, i) => { const q = g.outline[(i + 1) % g.outline.length], n = Math.max(1, Math.ceil(Math.hypot(q.x - p.x, q.y - p.y))); return Array.from({ length: n }, (_, k) => ({ x: p.x + ((q.x - p.x) * k) / n, y: p.y + ((q.y - p.y) * k) / n })); });
  const upper = line.filter((p) => p.x < 0 && p.y > b.cy), wide = (p) => line.every((q) => q.x > p.x - 1e-6 || Math.abs(q.y - p.y) > 20);
  const side = upper.filter(wide).sort((p, q) => p.x - q.x)[0] || upper.sort((p, q) => p.x - q.x)[0];
  const need = design.tooling.regPin / 2 + TAB.rim + 3 + growth(design), cuts = [...g.cuts, ...extra].map((c) => c.poly);
  const clear = (p) => cuts.every((c) => !pointInPoly(p, c) && distToPoly(p, c, true).d >= need);
  let low = null;
  for (let x = 0; x <= 120 && !low; x += 5) for (const s of [-1, 1]) { const p = besideBody(design, g.outline, { x: s * x, y: b.y0 - 20 }); if (!low && clear(p)) low = p; }
  return [low || besideBody(design, g.outline, { x: 0, y: b.y0 - 20 }), besideBody(design, g.outline, { x: side.x - 5, y: side.y })];
}

// The body's outline with its tabs. `more` is added round the hole (what a guide bushing takes off the template's edge).
export function withTabs(design, outline, more = 0) {
  if (!onTabs(design)) return outline;
  let all = outline;
  for (const p of dowelsOf(design)) {
    const r = design.tooling.regPin / 2 + TAB.rim + more, q = distToPoly(p, outline, true);
    const disc = (c, R) => circlePoly(c.x, c.y, R, 0.004), tab = convexHull([...disc(p, r), ...disc(q, r)]), room = convexHull([...disc(p, r + 2 * TAB.fillet), ...disc(q, r + 2 * TAB.fillet)]);
    const both = union([all, tab]);
    all = largestOuter(union(both, intersect(closing(both, TAB.fillet, 0.004), [room]))) || all;
  }
  return all;
}

const CHOSEN = new WeakMap();
// The dowel holes of a design. Every template, the drawing and the checks ask here, so they cannot disagree.
export function dowelsOf(design) {
  if (design.tooling.regHoles) return design.tooling.regHoles;
  if (!CHOSEN.has(design)) {
    const g = derive(design, { tol: 0.02 });
    const more = design.tooling.extras.flatMap((e) => cutsOf(design, e));
    CHOSEN.set(design, onTabs(design) ? autoTabs(design, g, more) : autoDowels(design, g, more));
  }
  return CHOSEN.get(design);
}
// Is this spot under a pickguard, a control plate or the bridge?
export const isHidden = (p, g) => g.plates.some((q) => pointInPoly(p, q.outer) && !q.open.some((o) => pointInPoly(p, o.poly))) || g.bridge.outlines.some((o) => pointInPoly(p, o));
