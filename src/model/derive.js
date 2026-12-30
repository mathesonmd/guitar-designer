// Turns a design document into geometry: outline polygon, neck pocket, frets, strings, every cavity
// and every hole, all in body coordinates (mm).
import { outlinePolygon } from '../core/path.js';
import { bbox, filletPoly, place, roundRect, signedArea, centroid } from '../core/poly.js';
import { difference, offset, toRegion, union } from '../core/clip.js';
import { fretDistance, fretAt } from '../core/fret.js';
import { BRIDGES, holeDepthGroup } from '../data/bridges.js';
import { bindingChannel, purflingChannel, edgeRounds } from './design.js';
import { buildNeckPlate, easedRound } from './neckplate.js';
import { buildEdgeBevel, buildBevelParts } from './edgebevel.js';
import { asBack, backSurface } from './backside.js';
import { buildHeel } from './heel.js';
import { heelPart } from './heelfield.js';
import { buildCarve } from './carve.js';
import { buildHollow, fholeCuts } from './hollow.js';
import { buildNeck } from './neck.js';
import { buildTruss, buildNut } from './truss.js';
import { buildClamp } from './headless.js';
import { buildFretboard } from './fretboard.js';
import { buildFit } from './fit.js';
import { PICKUPS, routOf } from '../data/pickups.js';
import { spacingOf } from './bass.js';
import { buildCover } from './cover.js';
import { fitUnder } from './underplate.js';
import { flatTop, buildPlates, cavityShape, cavityDepth, channelPoly, openings, partType, footprint, followed } from './controls.js';

export function derive(design, { tol = 0.02 } = {}) {
  const outline = outlinePolygon(design.outline, tol);
  const over = asBack(design), heel = buildHeel(design);
  const ob = bbox(outline);
  const nk = design.neck;
  const scale = nk.scale;
  const nutY = scale;
  const heelY = scale - nk.nutToHeel; // pocket end wall
  // With a Fretboard Designer file in use, the fretboard is the file's: its end, its edges, its frets.
  const board = buildFretboard(design, { nutY, heelY });
  const fromFile = !!(board && board.usable);
  const boardEndY = fromFile ? board.tailY : heelY - nk.boardPastHeel;

  // neck width: straight taper from the nut to the heel end
  const neckHalf = (y) => (nk.nutWidth + (nk.heelWidth - nk.nutWidth) * ((nutY - y) / (nutY - heelY))) / 2;
  // pocket width: heel width at the end wall, mouth width one pocket-length up
  // The pocket's sides are the fretboard's edges (the owner's rule, 22 November 2026): the pocket is a direct
  // cutout of the neck that sits in it, as wide as the heel at its end and narrowing with the neck's taper.
  const pocketHalf = neckHalf;

  // The pocket outline from its end wall up to any height (it has to run past the body edge to be open).
  const pocketTo = (topY) => filletPoly([
    { x: -pocketHalf(heelY), y: heelY }, { x: pocketHalf(heelY), y: heelY },
    { x: pocketHalf(topY), y: topY }, { x: -pocketHalf(topY), y: topY },
  ], [nk.heelCornerR, nk.heelCornerR, 0, 0], tol / 2);
  const pocketTop = Math.max(ob.y1, heelY + nk.pocketLength) + 12;
  const pocket = pocketTo(pocketTop);
  // where the body edge crosses the centerline above the heel: the mouth of the pocket
  const mouthY = edgeYAbove(outline, 0, heelY);

  const fretboard = fromFile ? board.face : [
    { x: -neckHalf(boardEndY), y: boardEndY }, { x: neckHalf(boardEndY), y: boardEndY },
    { x: neckHalf(nutY), y: nutY }, { x: -neckHalf(nutY), y: nutY },
  ];
  const frets = [];
  if (fromFile) for (const f of board.frets) frets.push({ n: f.n, y: f.y, half: f.half });
  else for (let n = 1; n <= nk.frets; n++) {
    const y = nutY - fretDistance(scale, n);
    frets.push({ n, y, half: neckHalf(y) });
  }

  // strings: index 0 = bass side (-x), last = treble side (+x)
  const bdef = BRIDGES[design.bridge.type] || BRIDGES.none;
  const count = design.strings.count;
  const comp = design.compensation;
  const spacing = spacingOf(design, bdef), saddleSpread = spacing * (count - 1);
  const strings = [];
  for (let i = 0; i < count; i++) {
    const u = count > 1 ? i / (count - 1) : 0.5;
    const c = comp.bass + (comp.treble - comp.bass) * u;
    strings.push({
      nut: { x: (u - 0.5) * design.strings.nutSpread, y: nutY },
      saddle: { x: (u - 0.5) * saddleSpread, y: -c },
    });
  }
  const stringXAt = (i, y) => {
    const s = strings[i];
    return s.nut.x + ((s.saddle.x - s.nut.x) * (s.nut.y - y)) / (s.nut.y - s.saddle.y);
  };

  const endY = outline.reduce((low, a, i) => { const q = outline[(i + 1) % outline.length]; return a.x * q.x > 0 || a.x === q.x ? low : Math.min(low, a.y - (a.x * (q.y - a.y)) / (q.x - a.x)); }, Infinity); // the end of the body, on the centerline
  const bridge = bdef.geometry(design.bridge, { endY, compTreble: comp.treble, compBass: comp.bass, thickness: design.body.thickness, count, spacing });

  const cuts = [];
  const holes = [];
  cuts.push({ id: 'pocket', kind: 'pocket', label: 'Neck pocket', side: 'top', poly: pocket, depth: nk.pocketDepth, open: true });
  const sa = nk.screwAcross / 2, s0 = heelY + nk.screwFromHeelEnd;
  // (screws with washers of their own, or under a plate made around them, can be moved off the usual neck plate's pattern)
  const wash = nk.washers && nk.washers.on ? nk.washers : null, movable = wash || (nk.plate && nk.plate.on) ? nk.washers : null;
  const screws = [[-sa, s0], [sa, s0], [-sa, s0 + nk.screwAlong], [sa, s0 + nk.screwAlong]].map(([x, y], i) => ({ x: x + (movable ? movable.spots[i].x : 0), y: y + (movable ? movable.spots[i].y : 0) }));
  screws.forEach((p, i) => holes.push({ id: 'neckscrew' + i, kind: 'neckscrew', label: 'Neck screw', side: 'through', ...p, d: nk.screwBodyHole }));

  // bridge holes carry the builder's own depth for their group, or null while none has been entered
  const depths = design.bridge.depths || {};
  bridge.holes.forEach((h, i) => {
    const group = holeDepthGroup(h);
    const d = group && depths[group] > 0 ? Math.min(depths[group], design.body.thickness) : null;
    holes.push({ ...h, id: 'bridge' + i, depthGroup: group, depth: d });
  });
  for (const r of bridge.routes) cuts.push(r);

  const pickupHoles = []; // the screw holes that go with a pickup's rout
  const pickups = design.pickups.map((p) => {
    const def = PICKUPS[p.type];
    const rout = routOf(p), route = place(rout.route(p), p.x, p.y, p.angle);
    const body = def.outline(p);
    const pieces = (rout.pieces ? rout.pieces(p) : []).map((q) => ({ ...q, poly: place(q.poly, p.x, p.y, p.angle) }));
    cuts.push({ id: p.id, kind: 'pickup', label: def.label, side: 'top', poly: route, depth: p.depth, ref: p.id });
    for (const q of pieces) {
      const extra = p[q.extraDepthKey] || 0;
      if (extra > 0) cuts.push({ id: p.id + ':' + q.key, kind: 'pickupPart', label: `${def.label}: ${q.label.toLowerCase()}`, side: 'top', poly: q.poly, depth: p.depth + extra, ref: p.id });
    }
    for (const h of rout.holes ? rout.holes(p) : []) { const q = place([h], p.x, p.y, p.angle)[0]; pickupHoles.push({ ...h, x: q.x, y: q.y, kind: 'pickup', side: 'top', ref: p.id }); }
    return {
      id: p.id, type: p.type, def, rout, route, pieces,
      body: body ? place(body, p.x, p.y, p.angle) : null,
      stringSpread: Math.abs(stringXAt(count - 1, p.y) - stringXAt(0, p.y)),
    };
  });

  for (const c of design.controls) {
    if (c.mount) continue; // it hangs from a plate: its hole is in the plate, not in the wood
    const o = openings(c, tol), word = partType(c).word;
    if (o.hole && o.hole.d > 0) holes.push({ id: c.id, kind: 'control', label: word, side: 'through', x: c.x, y: c.y, d: c.d, ref: c.id });
    if (o.slot) cuts.push({ id: c.id + ':slot', kind: 'partslot', label: `${word} slot`, side: 'top', poly: o.slot, depth: design.body.thickness, ref: c.id });
    o.screws.forEach((s, i) => { if (s.d > 0) holes.push({ id: `${c.id}:screw${i}`, kind: 'partscrew', label: `${word} screw`, side: 'through', ...s }); });
  }
  const covers = [];
  const cavities = design.cavities.map((c) => {
    const poly = cavityShape(design, c, tol), depth = cavityDepth(design, c);
    if (c.within && c.side === 'top' && (design.plates || []).length) return { id: c.id, later: true, poly, cover: null, depth, parts: [] }; // (once its plate is made, below)
    if (!poly) return { id: c.id, poly: null, cover: null, depth, parts: [] }; // a rout that follows its parts, with no part to follow
    // a flush cover over it (cover.js): its recess, and the wood its screws or magnets stand in
    const lid = buildCover(design, c, poly, holes.slice(), tol), shape = lid ? lid.poly : poly;
    cuts.push({ id: c.id, kind: 'cavity', label: c.name, side: c.side, poly: shape, depth, ref: c.id });
    if (lid) { cuts.push(...lid.cuts); holes.push(...lid.holes); covers.push(lid.made); }
    return { id: c.id, poly, cover: lid && lid.recess, depth, parts: c.shape === 'follow' ? followed(design, c) : [] };
  });
  const channels = (design.channels || []).map((ch) => {
    const poly = channelPoly(ch, tol);
    if (ch.side !== 'drilled') cuts.push({ id: ch.id, kind: 'channel', label: ch.name, side: ch.side, poly, depth: ch.depth, ref: ch.id });
    return { ...ch, poly };
  });

  // Where the body edge meets the neck on each side, expressed as a fret number.
  const joinFret = (sign) => {
    const x = sign * (nk.heelWidth / 2 + 1.5);
    let best = null;
    for (let i = 0, n = outline.length; i < n; i++) {
      const a = outline[i], b = outline[(i + 1) % n];
      if ((a.x - x) * (b.x - x) > 0 || a.x === b.x) continue;
      const y = a.y + ((b.y - a.y) * (x - a.x)) / (b.x - a.x);
      if (y > heelY && (best === null || y > best)) best = y;
    }
    return best === null ? null : { y: best, fret: fretAt(scale, nutY - best) };
  };

  // binding channel: its inner edge is the outline moved in by the channel's width
  const bind = bindingChannel(design);
  const binding = bind ? { ...bind, inner: offset([outline], -bind.width, tol / 2).map((e) => e.outer) } : null;

  // bevel around the top edge, and the purfling channel that can follow its inner line
  const bevelEdge = buildEdgeBevel(design, outline, tol);
  // the bevel sections that are cuts of their own, and the part of the top each one takes
  const partsOf = (ds, edge = outline) => buildBevelParts(ds, edge, tol).map((p) => ({ ...p, area: difference(toRegion([edge]), toRegion([p.innerPoly])).filter((e) => Math.abs(signedArea(e.outer)) > 1).map((e) => e.outer) }));
  // a carved top (carve.js): its rim is at least as wide as the roundover or binding channel that runs round it
  const carve = buildCarve(design, outline, tol, Math.max(edgeRounds(design).top, bind ? bind.width : 0) + 0.3), shaped = carve && !carve.why ? carve : null;
  const bevelParts = carve ? [] : partsOf(design);
  // the same around the back edge, and the contour of the neck heel (backside.js: worked out as if the back were the top)
  const backEdge = buildEdgeBevel(over, outline, tol), backParts = [...partsOf(over, outline), ...(heel && !heel.why ? [heelPart(design, heel)] : [])], backAt = backSurface(design, [backEdge, ...backParts]);
  // each washer's recess goes in from the back until its whole rim is at least the washer's depth under the wood there
  const washers = !wash ? [] : screws.map((p, i) => {
    const r = wash.d / 2, rim = Array.from({ length: 12 }, (_, k) => backAt(p.x + r * Math.cos((k * Math.PI) / 6), p.y + r * Math.sin((k * Math.PI) / 6))), low = Math.max(backAt(p.x, p.y), ...rim), high = Math.min(...rim);
    const floor = Math.min(design.body.thickness, low + wash.depth + wash.spots[i].extra), head = floor - wash.depth; // (head: where the washer's outer face and the screw's head sit)
    const wood = design.body.thickness - nk.pocketDepth - floor, grip = design.body.thickness - nk.pocketDepth - head;
    return { i, ...p, d: wash.d, floor, low, high, head, wood, grip, into: wash.len > 0 ? wash.len - grip : null };
  });
  washers.forEach((w) => holes.push({ id: 'washer' + w.i, kind: 'washer', label: 'Neck screw washer recess', side: 'back', x: w.x, y: w.y, d: w.d, depth: w.floor }));
  const purf = bevelEdge ? purflingChannel(design) : null;
  // the channel lies between the bevel's inner line and that line moved in by the channel's width
  const purfling = purf ? { ...purf, outer: [bevelEdge.innerPoly], inner: offset([bevelEdge.innerPoly], -purf.width, tol / 2).map((e) => e.outer) } : null;

  const area = Math.abs(signedArea(outline));
  const out = {
    outline, bbox: ob, area, centroid: centroid(outline),
    scale, nutY, heelY, boardEndY, neckHalf, pocketHalf, pocketMouthWidth: 2 * neckHalf(heelY + nk.pocketLength),
    pocket, pocketTo, mouthY, fretboard, frets, board, strings, stringXAt, saddleSpread,
    bridge, bridgeDef: bdef, pickups, cavities, cuts, holes, pickupHoles, binding, bevelEdge, bevelParts, backEdge, backParts, backAt, washers, neckScrews: screws.map((p, i) => ({ i, ...p })), heel, purfling,
    carve, topAt: shaped ? shaped.at : () => 0, // (how far the top is carved away at a place)
    join: { treble: joinFret(1), bass: joinFret(-1) },
    heelToScale: heelY,
  };
  out.channels = channels; out.covers = covers;
  // the flat neck plate, and the roundover of the back edge that gets small beside it
  out.neckPlate = buildNeckPlate(design, screws, tol);
  const R = edgeRounds(design).back; out.backRound = { R, eased: out.neckPlate && !(heel && !heel.why) ? easedRound(design, out, R) : null };
  out.flat = design.plates && design.plates.length ? flatTop(design, out, tol) : null;
  out.plates = buildPlates(design, out, tol);
  // the cavities that have to fit under a plate (the plate's screws do not move for them: the wood is left where the screws are)
  cavities.forEach((v, i) => {
    if (!v.later) return;
    const c = design.cavities[i], { poly, cropped, lost } = fitUnder(design, out, c, v.poly, tol);
    cavities[i] = { id: v.id, poly, cover: null, depth: v.depth, parts: ['follow', 'under'].includes(c.shape) ? followed(design, c) : [], drawn: cropped ? v.poly : null, lost, tight: !poly && (c.shape !== 'follow' || !!v.poly) };
    if (poly) cuts.push({ id: c.id, kind: 'cavity', label: c.name, side: c.side, poly, depth: v.depth, ref: c.id });
  });
  // a semi-hollow body: its chambers keep clear of all that is cut above, and its F-holes open into them
  out.hollow = buildHollow(design, out, tol);
  out.chamberCuts = out.hollow && out.hollow.why !== 'thin' ? out.hollow.chambers.map((c) => ({ id: c.id, kind: 'chamber', label: c.name, side: 'inside', poly: c.poly, depth: out.hollow.depth, ref: 'hollow' })) : [];
  cuts.push(...fholeCuts(design, out.hollow));
  out.parts = design.controls.map((c) => ({ id: c.id, part: c, foot: footprint(c, 0, tol), ...openings(c, tol) }));
  out.neck = buildNeck(design, out);
  out.truss = buildTruss(design, out);
  out.nut = buildNut(design, out);
  out.clamp = buildClamp(design, out);
  out.fit = buildFit(design, out);
  return out;
}

// y where the outline crosses the vertical line x, above yMin (the highest crossing), or null.
export function edgeYAbove(outline, x, yMin) {
  let best = null;
  for (let i = 0, n = outline.length; i < n; i++) {
    const a = outline[i], b = outline[(i + 1) % n];
    if ((a.x - x) * (b.x - x) > 0 || a.x === b.x) continue;
    const y = a.y + ((b.y - a.y) * (x - a.x)) / (b.x - a.x);
    if (y > yMin && (best === null || y > best)) best = y;
  }
  return best;
}
