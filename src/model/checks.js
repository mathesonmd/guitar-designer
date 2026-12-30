// Buildability checks. Everything here is geometry: what the chosen router bit can and cannot cut,
// how much wood is left between features, and whether parts land on the body.
// Each finding: { level: 'warn' | 'note' | 'ok', title, detail, at?: {x, y}, ref? }
import { coverChecks } from './cover.js';
import { isHeadless, fingerRoom } from './headless.js';
import { FINGER_ROOM } from '../data/headless.js';
import { fholeRoom } from './hollow.js';
import { bevelPlane, bellyDish } from './solid.js';
import { partFits, clashes, uncovered, wiring, partType, footprint } from './controls.js';
import { intersect, offset, opening, closing, difference, regionArea, loops, largestOuter } from '../core/clip.js';
import { pointInPoly, minDistPolys, distToPoly, bbox, densify } from '../core/poly.js';
import { bevelDepthAt } from './backside.js';
import { WASHER_PLACES } from '../data/washers.js';
import { plateSits } from './neckplate.js';
import { dowelsOf, onTabs } from './dowels.js';
import { TAB } from '../data/templates.js';
import { FLOAT_BRACKET } from '../data/controls.js';
import { edgeRounds, unverifiedNeckKeys, neckBasis, neckHalfAt, POCKET_SNAP, isVerified } from './design.js';
import { methodWords } from './fretboard.js';
import { fmtWithUnit } from '../core/units.js';

// The outline a router actually produces for a given template setup.
// kind 'outside' = routing around a body; 'inside' = routing a cavity.
export function achievable(poly, tool, kind) {
  const rb = tool.bit / 2;
  if (tool.mode === 'bushing') {
    const o = (tool.bushing - tool.bit) / 2;
    if (o <= 0) return { region: [], offset: o, invalid: true };
    const rB = tool.bushing / 2;
    if (kind === 'outside') {
      const tmpl = offset(poly, -o, 0.01);
      return { region: offset(offset(tmpl, rB, 0.01), -rb, 0.01), template: tmpl, offset: o };
    }
    const tmpl = offset(poly, o, 0.01);
    return { region: offset(offset(tmpl, -rB, 0.01), rb, 0.01), template: tmpl, offset: o };
  }
  // bearing-guided bit: the template is the shape itself
  return { region: kind === 'outside' ? closing(poly, rb, 0.01) : opening(poly, rb, 0.01), template: [{ outer: poly, holes: [] }], offset: 0 };
}

// Largest gap between the wanted shape and what gets cut, and where it is.
function deviation(want, got) {
  const a = difference([want], got), b = difference(got, [want]);
  let worst = { d: 0, at: null, area: regionArea(a) + regionArea(b) };
  const gotLoops = loops(got);
  for (const piece of loops(a)) for (const p of piece) {
    let d = Infinity;
    for (const l of gotLoops) d = Math.min(d, distToPoly(p, l, true).d);
    if (d < Infinity && d > worst.d) worst = { ...worst, d, at: p };
  }
  for (const piece of loops(b)) for (const p of piece) {
    const d = distToPoly(p, want, true).d;
    if (d > worst.d) worst = { ...worst, d, at: p };
  }
  return worst;
}

// a name in the middle of a sentence: 'Humbucker' becomes 'humbucker', 'S-style' and 'EverTune' stay
export const low = (name) => name.replace(/^[A-Z](?=[a-z])(?!ver[A-Z])/, (c) => c.toLowerCase());

// a bridge's boxes that hold our starting value, not a maker's number
const startsAs = (def) => { const own = Object.keys(def.params || {}).filter((k) => (def.paramBasis || {})[k] === 'assumed').map((k) => def.paramLabels[k].toLowerCase()); return own.length ? ` Starting values with no maker’s number behind them: ${own.join(', ')}. Measure and enter your own.` : ''; };

export function runChecks(design, g, solid) {
  const out = [];
  const u = design.units;
  const L = (mm) => fmtWithUnit(mm, u);
  const tool = design.tooling;
  const T = design.body.thickness;
  const minWall = tool.minWall;

  /* ---- tooling sanity ---- */
  for (const [key, label] of [['outline', 'Body outline'], ['cavity', 'Cavity']]) {
    const t = tool[key];
    if (t.mode === 'bushing' && t.bushing <= t.bit) {
      out.push({ level: 'warn', title: `${label} routing: the guide bushing must be larger than the bit`, detail: `Bushing ${L(t.bushing)}, bit ${L(t.bit)}. Pick a larger bushing or a smaller bit.` });
    }
  }

  /* ---- body outline vs the outline bit ---- */
  const ao = achievable(g.outline, tool.outline, 'outside');
  if (!ao.invalid) {
    const dev = deviation(g.outline, ao.region);
    if (dev.d > 0.15) {
      out.push({
        level: 'warn', at: dev.at,
        title: `Outline has a curve tighter than your setup can cut`,
        detail: tool.outline.mode === 'bushing'
          ? `With a ${L(tool.outline.bushing)} bushing and ${L(tool.outline.bit)} bit, the routed body would differ from the drawing by up to ${L(dev.d)} here. Open up the curve or change the bushing and bit.`
          : `A ${L(tool.outline.bit)} bit cannot reach into this inside curve; it would leave up to ${L(dev.d)} of wood. Open up the curve, use a smaller bit, or plan to finish it by hand.`,
      });
    } else out.push({ level: 'ok', title: 'Outline can be routed as drawn', detail: `Checked against a ${L(tool.outline.bit)} bit${tool.outline.mode === 'bushing' ? ` with a ${L(tool.outline.bushing)} bushing` : ''}.` });
  }

  /* ---- each cavity vs the cavity bit ---- */
  const nk = design.neck;
  for (const c of g.cuts) {
    if (c.kind === 'partslot' || c.kind === 'fhole') continue; // a switch's slot is cut with a small bit or a saw, not with the cavity bit
    const ac = achievable(c.poly, tool.cavity, 'inside');
    if (ac.invalid) continue;
    if (!ac.region.length) {
      out.push({ level: 'warn', ref: c.ref || c.id, title: `${c.label}: the bit does not fit in this cavity`, detail: `A ${L(tool.cavity.bit)} bit is wider than the cavity.` });
      continue;
    }
    const dev = deviation(c.poly, ac.region);
    if (c.kind === 'pocket') {
      const rGot = tool.cavity.bit / 2;
      if (rGot > nk.heelCornerR + 0.05) {
        out.push({
          level: 'warn', ref: 'pocket', at: dev.at,
          title: 'Neck pocket corners will be rounder than the heel',
          detail: nk.heelCornerR < 0.1
            ? `This neck has a squared heel. A ${L(tool.cavity.bit)} bit leaves ${L(rGot)} radius corners, so the neck will not seat until you square the corners by hand.`
            : `A ${L(tool.cavity.bit)} bit leaves ${L(rGot)} radius corners; the heel corners are ${L(nk.heelCornerR)}. The neck will stop ${L(dev.d)} short of seating. Use a bit no larger than ${L(nk.heelCornerR * 2)} or ease the corners by hand.`,
        });
      } else out.push({ level: 'ok', ref: 'pocket', title: 'Neck pocket corners clear the heel', detail: `Bit radius ${L(rGot)}, heel corner radius ${L(nk.heelCornerR)}.` });
    } else if (dev.d > 0.2) {
      out.push({
        level: dev.d > 0.3 ? 'warn' : 'note', ref: c.ref || c.id, at: dev.at,
        title: `${c.label}: corners will come out rounder than drawn`,
        detail: `A ${L(tool.cavity.bit)} bit leaves up to ${L(dev.d)} in the corners. The part may not drop in. Use a smaller bit for this cavity or square the corners by hand.`,
      });
    }
  }

  /* ---- wood left around and under cavities ---- */
  const topCuts = g.cuts.filter((c) => c.side === 'top' && c.kind !== 'partslot'), backCuts = g.cuts.filter((c) => c.side === 'back');
  for (const c of g.cuts) {
    if (c.kind === 'pocket' || c.kind === 'pickupPart' || c.kind === 'cover' || c.kind === 'partslot' || c.kind === 'bridgePart') continue;
    if (c.kind === 'fhole' && c.twin && !pointInPoly(c.poly[0], g.outline)) { out.push({ level: 'warn', ref: c.ref, title: 'The other side’s sound hole runs off the body', detail: 'Move the hole, or turn off its twin.' }); continue; }
    const inside = c.poly.every((p) => pointInPoly(p, g.outline));
    if (!inside) {
      out.push({ level: 'warn', ref: c.ref || c.id, title: `${c.label} runs off the body`, detail: 'Move it inward or reshape the outline.' });
      continue;
    }
    const e = minDistPolys(c.poly, g.outline);
    if (e.d < minWall) out.push({ level: 'warn', ref: c.ref || c.id, at: e.a, title: `${c.label} is ${L(e.d)} from the body edge`, detail: `Your minimum wall is set to ${L(minWall)}.` });
    const floor = T - c.depth;
    if (floor < minWall && c.kind !== 'bridge') out.push({ level: 'warn', ref: c.ref || c.id, title: `${c.label}: only ${L(Math.max(0, floor))} of wood left under it`, detail: `Body is ${L(T)} thick and the cavity is ${L(c.depth)} deep.` });
  }
  const pairs = (list) => {
    for (let i = 0; i < list.length; i++) for (let j = i + 1; j < list.length; j++) {
      const a = list[i], b = list[j];
      if ((a.ref || a.id) === (b.ref || b.id)) continue;
      if (a.kind === 'cover' || b.kind === 'cover' || a.kind === 'pickupPart' || b.kind === 'pickupPart' || a.kind === 'bridgePart' || b.kind === 'bridgePart') continue;
      const m = minDistPolys(a.poly, b.poly);
      const overlap = a.poly.some((p) => pointInPoly(p, b.poly)) || b.poly.some((p) => pointInPoly(p, a.poly));
      if (!overlap && m.d < minWall) out.push({ level: 'warn', ref: a.ref || a.id, at: m.a, title: `${a.label} and ${low(b.label)} are ${L(m.d)} apart`, detail: `Your minimum wall is set to ${L(minWall)}.` });
    }
  };
  pairs(topCuts); pairs(backCuts);
  for (const a of topCuts) for (const b of backCuts) {
    if (a.kind === 'pocket' || b.kind === 'cover' || (a.ref && a.ref === b.ref)) continue; // (a tremolo's own routs are meant to meet)
    const overlap = a.poly.some((p) => pointInPoly(p, b.poly)) || b.poly.some((p) => pointInPoly(p, a.poly));
    if (!overlap) continue;
    const left = T - a.depth - b.depth;
    if (left <= 0) out.push({ level: 'note', ref: a.ref || a.id, title: `${a.label} opens into the ${low(b.label)}`, detail: 'The two cavities meet. Fine if you want a wiring path there; otherwise make one shallower.' });
    else if (left < minWall) out.push({ level: 'warn', ref: a.ref || a.id, title: `Only ${L(left)} between ${low(a.label)} and ${low(b.label)}`, detail: `They overlap from opposite faces. Your minimum wall is ${L(minWall)}.` });
  }

  /* ---- parts, plates and wiring (model/controls.js) ---- */
  const fits = partFits(design, g), many = new Map();
  for (const c of design.controls) { const w = partType(c).word; many.set(w, (many.get(w) || 0) + 1); }
  for (const f of fits) {
    const c = f.part, word = partType(c).word, at = { x: c.x, y: c.y }, say = (level, title, detail) => out.push({ level, ref: c.id, at, title, detail });
    if (f.offPlate) say('error', `${word}: its hole runs off the ${low(f.plate.name)}`, 'Move the part in, or make the plate bigger there.');
    if (f.open) {
      if (f.host === 'plate') say('warn', `${word} has no rout under it`, `It hangs ${L(c.depth)} below the ${low(f.plate.name)}. Add a rout that follows the plate’s parts, or move it over one.`);
      else say('warn', `${word} has no cavity behind it`, 'Move it over a control cavity, or add a cavity on the back.');
      continue;
    }
    const where = low(f.cut.label);
    if (f.under < -0.005) say('error', `${word} is ${L(-f.under)} too deep for the ${where}`, `It reaches ${L(c.depth)} ${f.host === 'plate' ? 'below the plate' : 'into the cavity'}, and there is ${L(c.depth + f.under)} for it. Make the rout deeper, or use a shallower part.`);
    if (f.gap < -0.005) {
      const hole = c.d / 2, wall = f.host === 'body' ? distToPoly(c, f.cut.poly, true).d - hole : 1;
      say('warn', f.host === 'body' && (wall < 2 || !pointInPoly(c, f.cut.poly)) ? `${word} sits on the cavity wall` : `${word} does not fit beside the wall of the ${where}`, `Its body runs ${L(-f.gap)} into the wood. Move it, or make the rout bigger there.`);
    }
    // the threaded neck has to come through the wood or the plate and take a nut
    if (c.bush > 0 && f.panel >= c.bush) say('warn', `${word}: its threads do not reach through the ${f.host === 'plate' ? 'plate' : 'wood'}`, `${L(f.panel)} to pass through, and ${L(c.bush)} of thread. Leave less wood there, or use a part with a longer bushing.`);
    else if (f.under >= -0.005 && f.gap >= -0.005) say('ok', f.host === 'body' ? `${word}: ${L(f.panel)} of wood for the bushing to pass through` : `${word} fits under the ${low(f.plate.name)}`,
      `${f.gap < 0.005 ? 'It touches the wall' : `${L(f.gap)} of air beside it`} and ${f.under < 0.005 ? 'touches the floor' : `${L(f.under)} under it`}.${c.bush > 0 ? ` ${L(c.bush - f.panel)} of thread is left for the washer and nut.` : f.host === 'body' ? ' Check that this is less than the threaded length of your part.' : ''} Solder lugs and wires are not in these numbers.`);
  }
  const { bodies, knobs } = clashes(design);
  for (const [a, b] of bodies) out.push({ level: 'error', ref: a.id, at: { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 }, title: `${partType(a).word} and ${partType(b).word.toLowerCase()} run into each other`, detail: 'Their bodies overlap behind the panel. Move them apart, or use smaller parts.' });
  for (const [a, b, gap] of knobs) if (!bodies.some((q) => q[0] === a && q[1] === b)) out.push({ level: 'note', ref: a.id, title: `Two knobs overlap by ${L(-gap)}`, detail: `The ${partType(a).word.toLowerCase()} and ${partType(b).word.toLowerCase()}, with the knob sizes entered. Move them apart or use smaller knobs.` });
  for (const v of uncovered(design, g)) {
    if (v.area > 0) out.push({ level: 'warn', ref: v.cut.ref, at: v.at, title: `${v.cut.label} shows past the ${low(v.plate.name)}`, detail: 'Part of the rout is not covered. Move the plate, make it bigger, or make the rout smaller.' });
    else if (v.lip < 1.5) out.push({ level: 'note', ref: v.cut.ref, title: `Only ${L(v.lip)} of plate rests on wood beside the ${low(v.cut.label)}`, detail: 'At its narrowest. Measure your plate and check that its screws still land in wood.' });
  }
  for (const p of g.plates) {
    const past = difference(p.outer, g.outline);
    if (regionArea(past) > 0.05) out.push({ level: 'warn', ref: p.id, at: past[0].outer[0], title: `${p.name} hangs over the edge of the body`, detail: 'Move it in or reshape it, or switch on “Follow the edge of the body” for it.' });
    const torn = p.holes.filter((h) => !pointInPoly(h, p.outer) || distToPoly(h, p.outer).d < h.d / 2 + 0.5);
    if (p.cropped && torn.length) out.push({ level: 'warn', ref: p.id, at: torn[0], title: `${torn.length === 1 ? 'A hole' : `${torn.length} holes`} of the ${low(p.name)} ${torn.length === 1 ? 'is' : 'are'} off its edge`, detail: 'The plate is cut back to follow the body, and that is where the hole was. Move the plate or the part.' });
    if (!p.cropped && !p.float && g.flat && regionArea(difference(p.outer, g.flat.polys)) > 0.05 && !(regionArea(past) > 0.05)) out.push({ level: 'warn', ref: p.id, title: `${p.name} sits over ${g.flat.edge}`, detail: 'It would stand off the wood there. Move it in, or switch on “Follow the edge of the body” for it.' });
    const loose = p.holes.filter((h) => h.what === 'Screw' && !(p.float && p.float.bracket && p.float.bracket.screw === h.screw) && topCuts.some((c) => pointInPoly(h, c.poly)));
    if (loose.length) out.push({ level: 'warn', ref: p.id, at: loose[0], title: `${loose.length === 1 ? 'A screw of' : `${loose.length} screws of`} the ${low(p.name)} ${loose.length === 1 ? 'lands' : 'land'} over a rout`, detail: 'There is no wood under it to hold, and no clear place left along the edge for it to move to. Change the number of screws or how far in they sit, or move the rout. (A hole that came in with a loaded file stays where the file has it.)' });
    if (p.lost > 20) out.push({ level: 'warn', ref: p.id, title: `${p.name} is cut in two`, detail: 'The neck, the bridge or the edge of the body cuts a piece right off it. Only the larger piece is drawn and saved. Reshape its outline.' });
    if (!p.clearsBridge && g.bridge.outlines.some((o) => regionArea(intersect(o, p.outer)) > 1)) out.push({ level: 'note', ref: p.id, title: `${p.name} runs under the bridge`, detail: `The bridge would sit ${L(p.thickness)} higher there. Reshape the plate, or switch on “Cut it away around the bridge”.` });
    if (nk.heelStandProud < p.thickness + (p.float ? p.float.lift : 0) && regionArea(intersect(g.fretboard, p.outer)) > 1) out.push({ level: 'warn', ref: p.id, title: `The end of the fretboard hits the ${low(p.name)}`, detail: `It hangs ${L(nk.heelStandProud)} above the body and the plate is ${L(p.thickness)} thick. Reshape the plate, or set the neck higher.` });
    const under = p.holes.filter((h) => h.what === 'Screw').find((h) => p.parts.some((c) => distToPoly(h, footprint(c)).d < h.d / 2 || pointInPoly(h, footprint(c))));
    if (under) out.push({ level: 'warn', ref: p.id, at: under, title: `A screw of the ${low(p.name)} runs into a part`, detail: 'Move the part or change the screws.' });
  }
  // a floating pickguard: does its clip reach, and does the clip's side screw find the side of the body
  for (const p of g.plates) if (p.float) {
    const f = p.float, b = f.bracket, B = FLOAT_BRACKET; if (!b) { out.push({ level: 'warn', ref: p.id, title: `Nothing holds the ${low(p.name)} up`, detail: 'Give it two screws: one for the clip and one near the neck.' }); continue; }
    const drop = g.topAt(b.edge.x, b.edge.y), below = B.hole - f.lift - drop, need = Math.max(edgeRounds(design).top, g.binding ? g.binding.depth : 0);
    if (!b.ok) out.push({ level: 'warn', ref: p.id, at: b, title: `The clip of the ${low(p.name)} does not reach`, detail: `Its screw is ${L(b.reach)} from the edge of the body; the slot takes ${L(b.from)} to ${L(b.to)}. Drag that screw, or reshape the pickguard.` });
    if (below - 2 < need) out.push({ level: 'warn', ref: p.id, at: b.edge, title: `The clip’s side screw sits too near the top edge`, detail: `It would go in ${below > 0 ? `only ${L(below)} below` : 'above'} the edge, into the roundover or binding. Lower the pickguard.` });
    else if (b.ok) out.push({ level: 'ok', ref: p.id, title: `The ${low(p.name)} floats ${L(f.lift)} above the top, and its clip reaches`, detail: `The clip’s screw is ${L(b.reach)} from the edge, and its side screw goes in ${L(below)} below the top edge. Drill that hole by hand: it is in no file.` });
  }
  out.push(...coverChecks(design, g, L));
  for (const v of g.cavities) if (v.tight) out.push({ level: 'warn', ref: v.id, title: `No room for the ${low((design.cavities.find((c) => c.id === v.id) || {}).name || 'cavity')} under its plate`, detail: 'Nothing is left between the plate’s edge and its screws. Leave less wood there, move the cavity under the plate, or make the plate bigger. Until then it is in no file.' });
    else if (v.lost > 20) out.push({ level: 'note', ref: v.id, title: `Part of the ${low((design.cavities.find((c) => c.id === v.id) || {}).name || 'cavity')} is cut off`, detail: 'The wood left for the plate’s edge and screws cuts it into pieces. Only the piece with the parts, or the largest, is drawn and saved.' });
    else if (!v.poly) out.push({ level: 'note', ref: v.id, title: `${(design.cavities.find((c) => c.id === v.id) || {}).name || 'A rout'} has no parts to follow`, detail: 'It is drawn once parts are mounted there. Until then it is in no file.' });
  if (design.controls.length) {
    const w = wiring(design, g, fits);
    if (w.main) {
      const words = [...new Set(w.loose.map((q) => low(q.label)))].join(', ').replace(/, ([^,]*)$/, ' and $1');
      if (w.loose.length) out.push({ level: 'note', ref: w.loose[0].id, title: `No path for the wires between the controls and the ${words}`, detail: `${w.loose.length === 1 ? 'Its rout does' : 'Their routs do'} not open into the control cavity. Add a wiring channel under Controls and routs, or drill one.` });
      else out.push({ level: 'ok', title: 'Every pickup and control can be wired together', detail: 'Their routs open into one another, directly or through the wiring channels drawn. The path to the output jack is checked when a jack is on the drawing; the ground wire to the bridge is not checked.' });
    }
  }

  /* ---- neck ---- */
  const mouthOk = pointInPoly({ x: 0, y: g.heelY + 2 }, g.outline) && !pointInPoly({ x: 0, y: g.bbox.y1 + 5 }, g.outline);
  const topAtCenter = g.mouthY;
  if (!mouthOk || topAtCenter === null) {
    out.push({ level: 'warn', ref: 'pocket', at: { x: 0, y: g.heelY }, title: 'The neck pocket is not on the body', detail: 'The end of the heel must sit inside the outline with the body edge crossing the neck. Drag the outline or change the neck.' });
  } else {
    const len = topAtCenter - g.heelY;
    out.push({
      level: len < 50 ? 'warn' : 'ok', ref: 'pocket',
      title: `Neck sits ${L(len)} into the body`,
      detail: len < 50 ? 'That is a short pocket. Warmoth’s standard is 3 in (76 mm).' : 'Measured along the centerline. Warmoth’s standard pocket is 3 in (76 mm) long.',
    });
  }
  for (const h of g.holes.filter((x) => x.kind === 'neckscrew')) {
    if (!pointInPoly(h, g.outline)) { out.push({ level: 'warn', ref: 'pocket', at: { x: h.x, y: h.y }, title: 'A neck screw lands off the body', detail: 'Extend the body under the heel or shorten the screw pattern.' }); break; }
  }
  if (nk.pocketDepth > T - minWall) out.push({ level: 'warn', ref: 'pocket', title: 'Neck pocket is nearly as deep as the body', detail: `Pocket ${L(nk.pocketDepth)}, body ${L(T)}.` });

  /* ---- contours on the back, and the neck screws' washers ---- */
  const hollows = [design.contours.belly.on, g.backEdge, g.backParts.length].some(Boolean);
  if (g.hollow) {
    const h = g.hollow, rooms = g.chamberCuts;
    if (h.why === 'thin') out.push({ level: 'warn', ref: 'hollow', title: 'The body is too thin to be hollow', detail: `${g.carve && !g.carve.why ? 'The carve, the' : 'The'} wood over the chambers and the wood under them leave no room between. Make the body thicker, or the top or back thinner.` });
    else if (h.why === 'none') out.push({ level: 'warn', ref: 'hollow', title: 'There is no room for a chamber', detail: 'Make the center block or the rim narrower, or leave less wood round the routs.' });
    if (rooms.length && design.body.hollow.drawn) for (const c of rooms) {
      const e = minDistPolys(c.poly, g.outline), out0 = regionArea(difference([c.poly], [g.outline])) > 0.5;
      if (out0) out.push({ level: 'warn', ref: 'hollow', at: e.a, title: `${c.label} runs out of the body`, detail: 'Drag its points in from the edge.' });
      else if (e.d < minWall) out.push({ level: 'warn', ref: 'hollow', at: e.a, title: `Only ${L(e.d)} of rim beside ${low(c.label)}`, detail: `Your minimum wall is set to ${L(minWall)}.` });
      for (const q of g.cuts) if (!['partslot', 'fhole', 'cavity', 'channel', 'cover'].includes(q.kind) && regionArea(intersect(q.poly, c.poly)) > 1 && q.depth > (q.side === 'back' ? h.floor : h.topDepth) - 1) out.push({ level: q.kind === 'pocket' ? 'warn' : 'note', ref: q.ref || q.id, title: `The ${low(q.label)} opens into ${low(c.label)}`, detail: q.kind === 'pocket' ? 'The neck needs solid wood all round it. Move the chamber’s edge away.' : 'That is a way through for its wires. Leave wood there if you want it closed.' });
    }
    if (rooms.length) {
      const bad = g.holes.find((q) => ['neckscrew', 'mount', 'stud'].includes(q.kind) && rooms.some((c) => pointInPoly(q, c.poly))); if (bad) out.push({ level: 'warn', ref: bad.kind === 'neckscrew' ? 'pocket' : 'bridge', at: bad, title: `A ${low(bad.label)} hole is over a chamber`, detail: `There is only ${L(h.topDepth)} of wood there to hold it. Move the chamber’s edge away.` });
      let least = Infinity, at = null; const T0 = T - h.ceiling, seen = [g.bevelEdge, ...g.bevelParts].filter((e) => e && e.deepest > 0), arm = bevelPlane(design.contours.arm, g.outline, g.centroid, T - 3), dish = bellyDish(design.contours.belly, T - 3); let rear = Infinity, rearAt = null;
      for (const c of rooms) for (const p of densify(c.poly, 6)) { if (!pointInPoly(p, g.outline)) continue; const up = T0 - Math.max(g.topAt(p.x, p.y), arm ? arm.depth(p.x, p.y) : 0, ...seen.map((e) => bevelDepthAt(e, T, p))), dn = h.floor - Math.max(g.backAt(p.x, p.y), dish ? dish.depth(p.x, p.y) : 0); if (up < least) { least = up; at = p; } if (dn < rear) { rear = dn; rearAt = p; } }
      for (const [v, q, face] of [[least, at, 'top'], [rear, rearAt, 'back']]) if (v < 2) out.push({ level: 'warn', ref: 'hollow', at: q, title: v <= 0 ? `A contour on the ${face} breaks into a chamber` : `Only ${L(v)} of wood between a chamber and the contour on the ${face}`, detail: 'Move the chamber’s edge away from there, or make the contour shallower.' });
    }
    for (const c of g.cuts.filter((q) => q.kind === 'fhole')) {
      const room = fholeRoom(c.poly, rooms.map((q) => q)); if (room < 0) out.push({ level: 'warn', ref: c.ref, at: c.poly[0], title: `${c.label}${c.twin ? ' on the other side' : ''} is not all over a chamber`, detail: 'Move it, make it shorter, or make the chamber larger there. Where there is no chamber it ends as a pocket in the wood.' });
      else if (room < 2) out.push({ level: 'note', ref: c.ref, at: c.poly[0], title: `${c.label}${c.twin ? ' on the other side' : ''} comes within ${L(room)} of the chamber’s wall`, detail: 'The wall will show through it.' });
    }
  } else if (design.fholes.length) out.push({ level: 'note', ref: 'hollow', title: 'The sound holes are waiting for a chamber', detail: 'They are cut only while the body is semi-hollow.' });
  if (g.carve && g.carve.why) out.push({ level: 'warn', ref: 'carve', title: g.carve.why === 'flat' ? 'The carved top’s flat middle comes too close to the edge' : 'The carved top’s level rim fills the body', detail: 'The top is left flat until this is mended on the Contours stage.' });
  if (g.carve && !g.carve.why) {
    const most = (poly) => { let d = 0, at = null; for (const p of densify(poly, 4)) { if (!pointInPoly(p, g.outline)) continue; const v = g.topAt(p.x, p.y); if (v > d) { d = v; at = p; } } return { d, at }; };
    // the wood left between a rout in the back and the carved face
    for (const c of backCuts.filter((q) => q.depth < T - 1e-6)) {
      const m = most(c.poly), left = T - c.depth - m.d;
      if (m.d > 0.05 && left < minWall) out.push({ level: 'warn', ref: c.ref || c.id, at: m.at, title: left <= 0 ? `The carved top breaks into the ${low(c.label)}` : `Only ${L(left)} of wood between the ${low(c.label)} and the carved top`, detail: `Make that cavity shallower, move it toward the middle, or drag the lines there toward the edge. Your minimum wall is set to ${L(minWall)}.` });
    }
    // what sits on the top has to sit on its flat middle
    for (const c of topCuts.filter((q) => q.kind === 'pickup')) { const m = most(c.poly); if (m.d > 0.3) out.push({ level: 'warn', ref: c.ref || c.id, at: m.at, title: `${c.label} runs onto the carved slope`, detail: `The top is ${L(m.d)} lower there, so a ring or cover will not sit flat. Reshape the flat middle to take it in.` }); }
    { let d = 0, at = null; for (const h of g.bridge.holes) { const v = g.topAt(h.x, h.y); if (v > d) { d = v; at = h; } } if (d > 0.3) out.push({ level: 'warn', ref: 'bridge', at, title: 'The bridge sits on the carved slope', detail: `The top is ${L(d)} lower there than at the flat middle. Reshape the flat middle to take the bridge in.` }); }
    for (const p of g.plates.filter((q) => !q.float)) { const m = most(p.outer); if (m.d > 0.3) out.push({ level: 'note', ref: p.id, at: m.at, title: `${p.name} hangs over the carved slope`, detail: `A flat plate stands ${L(m.d)} off the top there. Reshape the flat middle, make the plate smaller, or hold it up on a bracket.` }); }
    { const pocket = g.cuts.find((c) => c.kind === 'pocket'), m = most(pocket ? pocket.poly : []); if (m.d > design.neck.pocketDepth - 4) out.push({ level: 'warn', ref: 'carve', at: m.at, title: `The carve leaves only ${L(Math.max(0, design.neck.pocketDepth - m.d))} of wall beside the neck pocket`, detail: 'Drag the lines there toward the edge, or make the rim higher.' }); }
  }
  if (hollows) for (const c of topCuts.filter((q) => q.depth < T - 1e-6)) {
    let least = Infinity, at = null;
    const mid = { x: c.poly.reduce((v, p) => v + p.x, 0) / c.poly.length, y: c.poly.reduce((v, p) => v + p.y, 0) / c.poly.length };
    for (const q of densify(c.poly, 5)) {
      // half a millimeter in from the cut's own edge: a neck pocket's edge lies on the body's
      const far = Math.hypot(mid.x - q.x, mid.y - q.y) || 1, p = { x: q.x + (0.5 * (mid.x - q.x)) / far, y: q.y + (0.5 * (mid.y - q.y)) / far }; if (!pointInPoly(p, g.outline)) continue;
      const off = g.backAt(p.x, p.y), left = T - c.depth - off; if (off > 0.05 && left < least) { least = left; at = p; }
    }
    if (least < minWall) out.push({ level: 'warn', ref: c.kind === 'pocket' ? 'pocket' : c.ref || c.id, at, title: least <= 0 ? `The carved back breaks into the ${low(c.label)}` : `Only ${L(least)} of wood between the ${low(c.label)} and the carved back`, detail: `Make the contour on the back shallower there, or move its line away. Your minimum wall is set to ${L(minWall)}.` });
  }
  if (g.heel && g.heel.why) out.push({ level: 'warn', ref: 'heel', title: HEEL_WHY[g.heel.why][0], detail: HEEL_WHY[g.heel.why][1] });
  const tops = [g.bevelEdge, ...g.bevelParts].filter((e) => e && e.deepest > 0), backs = [g.backEdge, ...g.backParts].filter((e) => e && e.deepest > 0);
  if (tops.length && backs.length) {
    let most = 0, at = null;
    for (const p of densify(g.outline, 12)) { const v = Math.max(...tops.map((e) => bevelDepthAt(e, T, p))) + Math.max(...backs.map((e) => bevelDepthAt(e, T, p))); if (v > most) { most = v; at = p; } }
    if (T - most < 3) out.push({ level: 'warn', ref: 'body', at, title: T - most <= 0 ? 'The top and back bevels meet and cut into the outline' : `Only ${L(T - most)} of the body’s edge is left between the bevels`, detail: 'Make one of them shallower along that stretch.' });
  }
  if (g.neckPlate) {
    const s = plateSits(g, T), ref = 'neckplate';
    if (s.flat) out.push({ level: 'ok', ref, title: 'The neck plate sits flat on the back', detail: 'It clears the edge of the body, the roundover and the contours.' });
    else if (s.off >= 0.05) out.push({ level: 'warn', ref, at: s.at.off, title: `The neck plate reaches ${L(s.off)} past the edge of the body`, detail: 'Make it reach less far past the screws, or drag the screws farther in.' });
    else if (s.carved >= 0.05) out.push({ level: 'warn', ref, at: s.at.carved, title: 'The neck plate lies over a carved part of the back', detail: `The back is ${L(s.carved)} lower there, so the plate would not sit flat. ${g.heel && !g.heel.why ? 'Use washers with a heel contour, or turn the contour off.' : 'Bring the bevel or contour to nothing before it reaches the plate.'}` });
    else out.push({ level: 'warn', ref, at: s.at.round, title: 'The neck plate lies over the back roundover', detail: `It hangs ${L(s.round)} over it. ${design.neck.plate.ease ? 'Make the small roundover smaller, or make the plate reach less far past the screws.' : 'Turn on “Shrink the back roundover beside the plate”.'}` });
  }
  for (const w of g.washers) {
    const name = `The washer ${WASHER_PLACES[w.i]}`, edge = pointInPoly(w, g.outline) ? distToPoly(w, g.outline).d - w.d / 2 : -1, off = pointInPoly(w, g.pocket) ? distToPoly(w, g.pocket).d - nk.screwBodyHole / 2 : -1;
    const near = g.washers.find((q) => q.i > w.i && Math.hypot(q.x - w.x, q.y - w.y) < w.d);
    if (off < 0) out.push({ level: 'warn', ref: 'washers', at: w, title: `The neck screw ${WASHER_PLACES[w.i]} misses the neck`, detail: 'Drag it back inside the neck pocket.' });
    else if (edge < 0) out.push({ level: 'warn', ref: 'washers', at: w, title: `${name} runs off the edge of the body`, detail: 'Drag it farther in, or use a smaller washer.' });
    else if (edge < 1) out.push({ level: 'warn', ref: 'washers', at: w, title: `${name} comes within ${L(edge)} of the edge of the body`, detail: 'That edge would break out. Drag the screw farther in, or use a smaller washer.' });
    else if (w.wood < minWall) out.push({ level: 'warn', ref: 'washers', at: w, title: w.wood <= 0 ? `${name} breaks into the neck pocket` : `Only ${L(w.wood)} of wood under the washer ${WASHER_PLACES[w.i]}`, detail: `Make the heel’s contour shallower there, or move the screw to where the wood is thicker. Your minimum wall is set to ${L(minWall)}.` });
    if (near) out.push({ level: 'warn', ref: 'washers', at: w, title: 'Two neck screw washers overlap', detail: 'Move one of them.' });
    if (w.into !== null) {
      const wood = nk.pocketDepth + nk.heelStandProud;
      if (w.into > wood) out.push({ level: 'warn', ref: 'washers', at: w, title: `The neck screw ${WASHER_PLACES[w.i]} is too long`, detail: `It would go ${L(w.into)} into the neck, where there is ${L(wood)} of wood under the fretboard. Use one no longer than ${L(w.grip + wood)} here.` });
      else if (w.into <= 0) out.push({ level: 'warn', ref: 'washers', at: w, title: `The neck screw ${WASHER_PLACES[w.i]} is too short`, detail: 'It does not reach the neck.' });
    }
  }

  /* ---- bridge ---- */
  const bh = g.bridge.holes.filter((h) => !pointInPoly(h, g.outline));
  if (bh.length) out.push({ level: 'warn', ref: 'bridge', at: { x: bh[0].x, y: bh[0].y }, title: 'Part of the bridge lands off the body', detail: 'Extend the lower bout or check the scale and neck settings.' });
  const bare = isHeadless(design), tuning = g.bridge.knobs;
  if (bare && !tuning && design.bridge.type !== 'none') out.push({ level: 'warn', ref: 'bridge', title: 'This bridge cannot tune the strings', detail: 'With no headstock there are no tuners on the neck. Pick one of the headless bridges, which have a tuning knob for each string.' });
  if (!bare && tuning) out.push({ level: 'note', ref: 'bridge', title: 'This bridge tunes the strings itself', detail: 'It is made for a neck with no headstock. Choose Headless in the Headstock stage, or pick another bridge.' });
  if (tuning) {
    const room = fingerRoom(g);
    if (room.over > 12) out.push({ level: 'warn', ref: 'bridge', at: { x: 0, y: tuning.rear }, title: `The bridge hangs ${L(room.over)} past the end of the body`, detail: 'Make the lower bout longer, so there is wood under its screws.' });
    else if (room.behind > FINGER_ROOM.most && !room.rout) out.push({ level: 'warn', ref: 'bridge', at: { x: 0, y: tuning.rear }, title: 'No room for fingers behind the tuning knobs', detail: `The body runs on ${L(room.behind)} behind the bridge. End the body at the bridge, or make it longer and enter a finger rout in the Bridge stage.` });
    else out.push({ level: 'ok', ref: 'bridge', title: room.rout ? 'A finger rout opens behind the tuning knobs' : 'Fingers can reach the tuning knobs', detail: 'Try it with the real bridge laid on the body.' });
  }
  if (g.clamp) {
    const c = g.clamp;
    if (c.longer) out.push({ level: 'warn', ref: 'neck', title: 'The string clamp is longer than the wood past the fretboard', detail: `There is ${L(c.to - c.from)} past the fretboard. Leave more, or use a shorter clamp.` });
    else if (c.w > c.wide + 3) out.push({ level: 'note', ref: 'neck', title: `The string clamp is ${L(c.w - c.wide)} wider than the neck`, detail: 'It hangs over at the sides. Compare it with your clamp.' });
  }
  const vib = g.bridge.vibrato;
  if (vib) {
    const room = Math.min(...g.bridge.outlines[0].map((q) => q.y)) - vib.front, end = !Number.isFinite(vib.rear) ? 0 : regionArea(difference(vib.frame, g.outline));
    if (room < 3) out.push({ level: 'warn', ref: 'bridge', at: { x: 0, y: vib.front }, title: room < 0 ? 'The Bigsby runs into the bridge' : 'The Bigsby almost touches the bridge', detail: vib.end ? 'The body is too short behind the bridge for this one. Make the lower bout longer, or pick a shorter model.' : 'Set its front farther behind the bridge.' });
    else out.push({ level: 'ok', ref: 'bridge', title: `The Bigsby’s casting ends ${L(room)} behind the bridge`, detail: `Its strings run ${L(g.bridge.outlines[0].reduce((s, q) => s + q.y, 0) / g.bridge.outlines[0].length - vib.barY)} from the bridge to the bar.` });
    if (vib.plate) { const rows = new Map(); for (const [x, z] of vib.plate.holes) rows.set(z, [...(rows.get(z) || []), x]); out.push({ level: 'note', ref: 'bridge', title: 'Drill the end of the body for the Bigsby’s hinge plate', detail: `Measured on its maker’s drawing: ${[...rows].map(([z, xs]) => (xs.length > 1 ? `two holes ${L(xs[1] - xs[0])} apart, ${L(z)} below the hinge line` : `one on the centerline, ${L(z)} below it`)).join('; ')}. The plate reaches ${L(vib.plate.h)} down${vib.plate.h > design.body.thickness + 0.5 ? `, more than this body’s ${L(design.body.thickness)}` : ''}. These are not in any file: mark them through the plate itself.` }); }
    if (!vib.end && end > 1) { const rear = g.bbox.y0, over = Math.max(0, rear - vib.rear); out.push({ level: 'warn', ref: 'bridge', at: { x: 0, y: vib.rear }, title: 'The Bigsby hangs over the end of the body', detail: `It passes the end by about ${L(over)}. Set its front nearer the bridge, or make the lower bout longer.` }); }
    if (!vib.end) { const m = Math.max(...vib.frame.map((q) => (pointInPoly(q, g.outline) ? g.topAt(q.x, q.y) : 0))); if (m > 0.3) out.push({ level: 'warn', ref: 'bridge', at: { x: 0, y: vib.rear }, title: 'This Bigsby needs a flat top', detail: `The carved top falls away ${L(m)} under it. Pick a B7, which hinges on the end of the body, or widen the flat middle.` }); }
  }
  const band = g.bridge.saddleBand;
  if (band) {
    const c = design.compensation;
    const need0 = -Math.max(c.bass, c.treble), need1 = -Math.min(c.bass, c.treble);
    if (need0 < band.y0 - 1e-6 || need1 > band.y1 + 1e-6) {
      out.push({ level: 'warn', ref: 'bridge', title: 'Saddles cannot reach the intonation points', detail: `The saddles travel from ${L(-band.y1)} to ${L(-band.y0)} behind the scale line; your compensation needs ${L(-need1)} to ${L(-need0)}. Move the bridge.` });
    } else {
      out.push({ level: 'ok', ref: 'bridge', title: 'Saddle travel covers your compensation', detail: `Room to spare: ${L(band.y1 - need1)} forward, ${L(need0 - band.y0)} back.` });
    }
  }
  /* ---- will the bridge reach the strings? (the Neck Angle Calculator's math: see model/fit.js) ---- */
  const fit = g.fit;
  if (fit && fit.range) {
    const r = fit.range, deg = (a) => `${a.toFixed(1)}°`;
    const from = `Worked from the heel standing ${L(fit.proud)} above the body, a fretboard ${L(fit.board)} thick${fit.fretless ? ', no frets' : `, frets ${L(fit.fretHeight)} high`}, and strings ${L(fit.setup.action12)} over the 12th fret.`;
    const reach = `This bridge adjusts from ${L(r.min)} to ${L(r.max)} (${r.own ? 'your own heights' : `starting heights for a ${r.row} bridge`}).`;
    const gotoh = design.bridge.type === 'tom' ? ' Gotoh’s own sheet for this bridge calls for 1-1/2 to 3 degrees.' : '';
    const flatDepth = fit.pocketDepth > 2 && fit.pocketDepth < T - minWall;
    if (fit.status === 'ok') {
      out.push({ level: 'ok', ref: 'bridge', title: `The bridge reaches the strings: its saddles sit ${L(fit.saddle)} above the body`, detail: `${reach} ${from}` });
    } else if (fit.side === 'low') {
      const fix = `${flatDepth ? `Either stand the neck ${L(fit.raise)} higher (a flat pocket ${L(fit.pocketDepth)} deep with this heel), or tilt` : 'Tilt'} the pocket back ${deg(fit.angle.target)} (anything from ${deg(Math.max(0, fit.angle.min))} to ${deg(fit.angle.max)} keeps the bridge in its range).${gotoh} An angled pocket is not built here yet: its outline on the templates would not change, but its floor would.`;
      out.push(fit.status === 'out'
        ? { level: 'warn', ref: 'bridge', title: `The bridge cannot go low enough: its saddles would need to sit ${L(fit.saddle)} above the body`, detail: `${reach} The strings would sit too high to play. ${fix} ${from}` }
        : { level: 'note', ref: 'bridge', title: `The bridge is near its lowest setting: its saddles sit ${L(fit.saddle)} above the body`, detail: `${reach} There is little room left to lower the action. ${fix} ${from}` });
    } else {
      const fix = `${flatDepth ? `Sink the neck ${L(-fit.raise)} deeper (a flat pocket ${L(fit.pocketDepth)} deep with this heel), or use` : 'Use'} a thinner fretboard, lower frets or a taller bridge.`;
      out.push(fit.status === 'out'
        ? { level: 'warn', ref: 'bridge', title: `The bridge cannot go high enough: its saddles would need to sit ${L(fit.saddle)} above the body`, detail: `${reach} The strings would lie on the frets. ${fix} ${from}` }
        : { level: 'note', ref: 'bridge', title: `The bridge is near its highest setting: its saddles sit ${L(fit.saddle)} above the body`, detail: `${reach} There is little room left to raise the action. ${fix} ${from}` });
    }
    if (!isVerified(design, 'saddleRange')) out.push({ level: 'note', ref: 'bridge', verify: 'saddleRange', title: `Measure before you cut: how high this bridge adjusts (${L(r.min)} to ${L(r.max)})`, detail: r.own ? 'Your own heights. Tick this once they are measured on the bridge itself.' : `Starting heights from the Black Chapel Neck Angle Calculator for a ${r.row} bridge, not from this bridge’s maker. Measure the top of a saddle above the body at its lowest and highest setting, and enter them under Bridge.` });
  }
  if (g.bridgeDef.basis !== 'published' || Object.values(g.bridgeDef.paramBasis || {}).includes('assumed')) {
    out.push({ level: 'note', ref: 'bridge', title: 'Confirm the bridge position against the real part', detail: g.bridgeDef.placementNote + startsAs(g.bridgeDef) });
  }
  for (const p of g.pickups) {
    for (const o of g.bridge.outlines) {
      const overlap = p.route.some((q) => pointInPoly(q, o)) || o.some((q) => pointInPoly(q, p.route));
      if (overlap) { out.push({ level: 'warn', ref: p.id, title: `${p.def.label} runs under the bridge`, detail: 'Move the pickup toward the neck.' }); break; }
    }
    if (p.route.some((q) => pointInPoly(q, g.pocket))) out.push({ level: 'warn', ref: p.id, title: `${p.def.label} cuts into the neck pocket`, detail: 'Move the pickup toward the bridge.' });
    else if (design.neck.boardPastHeel > 0 && bbox(p.route).y1 > g.boardEndY) out.push({ level: 'note', ref: p.id, title: `${p.def.label} sits under the fretboard overhang`, detail: 'The end of the fretboard covers part of this cavity. Check the pickup clears it.' });
    if (p.def.poleSpread) out.push({ level: 'note', ref: p.id, title: `Strings span ${L(p.stringSpread)} over the ${low(p.def.label)}`, detail: `Its outer pole pieces are ${L(p.def.poleSpread)} apart (Fralin).` });
  }

  /* ---- the fretboard file, and the strings on the fretboard ---- */
  const bd = g.board;
  if (bd && !bd.usable) {
    out.push({ level: 'warn', ref: 'neck', title: `The fretboard file no longer fits this guitar: the ${bd.why} changed`, detail: `The file was made for a ${L(bd.scale)} scale with ${bd.count} frets; this guitar now has ${L(nk.scale)} and ${nk.frets}. Its frets, slots and inlays are not drawn. Set the neck back to the file’s numbers, or change the fretboard in the Fretboard Designer, save its build file and load it again under Neck.` });
  } else if (bd) {
    const fb = bd.stored;
    if (Math.abs(bd.widthNut - nk.nutWidth) > 0.05 || Math.abs(bd.widthHeel - nk.heelWidth) > 0.05) {
      out.push({ level: 'warn', ref: 'neck', at: { x: nk.heelWidth / 2, y: g.heelY }, title: 'The neck is not as wide as its fretboard', detail: `The fretboard is ${L(bd.widthNut)} wide at the nut and ${L(bd.widthHeel)} at the end of the heel${fb.binding > 0 ? ' (binding included)' : ''}; the neck is ${L(nk.nutWidth)} and ${L(nk.heelWidth)}. The pocket is cut to the neck’s width, so one of them will not fit. Under Neck, press “Make the neck as wide as the fretboard”, or change the fretboard and load its file again.` });
    } else out.push({ level: 'ok', ref: 'neck', title: 'The neck and its fretboard are the same width', detail: `${L(bd.widthNut)} at the nut and ${L(bd.widthHeel)} at the end of the heel${fb.binding > 0 ? `, with ${L(fb.binding)} of binding on each edge` : ''}. The pocket follows them.` });
    if (bd.tailY > g.heelY + 0.05) out.push({ level: 'note', ref: 'neck', at: { x: 0, y: g.heelY }, title: `The fretboard stops ${L(bd.tailY - g.heelY)} short of the end of the heel`, detail: `The end of the heel will show past the end of the fretboard. Lengthen the fretboard ${design.board ? '(“Past the last fret”, under Neck, Fretboard)' : 'in the Fretboard Designer (“space after the last fret”)'}, or shorten “Nut to end of heel”.` });
    if (fb.strings !== design.strings.count) out.push({ level: 'warn', ref: 'bridge', title: `The fretboard file is for ${fb.strings} strings; this guitar has ${design.strings.count}`, detail: 'Its width and inlays were set out for a different number of strings.' });
    if (g.bridgeDef.stringSpacing > 0 && Math.abs(fb.saddleSpread - g.saddleSpread) > 0.25) out.push({ level: 'note', ref: 'bridge', title: `The fretboard was drawn for strings ${L(fb.saddleSpread)} apart at the saddles; this bridge spaces them ${L(g.saddleSpread)}`, detail: `The fretboard’s edges follow the outer strings of its own ${design.board ? 'settings' : 'file'}, so the strings here do not run parallel to its edges. To make the fretboard follow this bridge, ${design.board ? 'press “Set it out for this bridge” under Neck, Fretboard, Width and string spacing.' : `set the saddle spread to ${L(g.saddleSpread)} in the Fretboard Designer, save its build file and load it again.`}` });
    if (fb.method !== 'et') out.push({ level: 'note', ref: 'neck', title: `The file places its frets by ${methodWords(fb.method)}`, detail: 'They are drawn where the file has them, not by equal temperament.' });
  }
  if (g.strings.length > 1 && g.frets.length) {
    const lastF = g.frets[g.frets.length - 1], nS = g.strings.length - 1;
    const halfAt = bd && bd.usable ? bd.half : g.neckHalf, mid = bd && bd.usable ? bd.center : () => 0;
    const margin = (y) => Math.min(halfAt(y) - (g.stringXAt(nS, y) - mid(y)), halfAt(y) + (g.stringXAt(0, y) - mid(y)));
    const mNut = margin(g.nutY), mLast = margin(lastF.y);
    if (Math.min(mNut, mLast) < 0) out.push({ level: 'warn', ref: 'bridge', at: { x: g.stringXAt(nS, lastF.y), y: mLast < 0 ? lastF.y : g.nutY }, title: `The outer strings run off the edge of the fretboard ${mLast < 0 ? 'at the last fret' : 'at the nut'}`, detail: `They are ${L(Math.abs(Math.min(mNut, mLast)))} outside it. Bring the strings closer together, or widen the neck.` });
    else out.push({ level: 'ok', ref: 'bridge', title: `The outer strings sit ${L(mNut)} inside the fretboard’s edge at the nut and ${L(mLast)} at the last fret`, detail: 'No least distance is built in. The Fretboard Designer starts with 0.118 in (3 mm) at each edge.' });
  }

  /* ---- dowel holes ---- */
  const pins = dowelsOf(design), grow = tool.cavity.mode === 'bushing' ? Math.max(0, (tool.cavity.bushing - tool.cavity.bit) / 2) : 0; // (a bushing makes the openings larger)
  const rp = tool.regPin / 2, far = rp + TAB.gap;
  pins.forEach((r, i) => {
    const name = `Dowel hole ${i + 1}`;
    if (onTabs(design)) { // on a tab outside the body: the app sets it beside the edge, but the body may have changed since
      const off = pointInPoly(r, g.outline) ? 0 : distToPoly(r, g.outline, true).d;
      if (off < far - 0.5) out.push({ level: 'warn', at: r, title: `${name} is too close to the body`, detail: `Its tab leaves ${L(TAB.gap)} between the hole and the body’s edge, so sawing it off does not reach the hole. Drag the dowel along the edge and it settles there.` });
      else if (off > far + 10) out.push({ level: 'warn', at: r, title: `${name} stands ${L(off)} off the body`, detail: 'The body has changed since it was placed. Drag it back to the edge, or let the app choose the spots.' });
      if (r.y > g.heelY - 5 && Math.abs(r.x) < g.pocketHalf(g.heelY) + grow + rp + 5) out.push({ level: 'warn', at: r, title: `${name} is in the way of the neck pocket`, detail: 'The cavity template is open there. Drag the dowel round to the side of a horn.' });
      return;
    }
    const cut = g.cuts.find((c) => !['pickupPart', 'bridgePart', 'cover'].includes(c.kind) && pointInPoly(r, c.poly));
    const near = g.cuts.find((c) => !['pickupPart', 'bridgePart', 'cover'].includes(c.kind) && distToPoly(r, c.poly, true).d < rp + 2 + grow);
    const hole = g.holes.find((h) => Math.hypot(h.x - r.x, h.y - r.y) < h.d / 2 + rp + 2);
    if (!pointInPoly(r, g.outline)) out.push({ level: 'warn', at: r, title: `${name} is off the body`, detail: 'Drag it onto the body.' });
    else if (cut) out.push({ level: 'warn', at: r, title: `${name} sits in the ${low(cut.label)}`, detail: 'A template has an opening there, so it cannot carry the dowel hole. Drag the dowel to solid wood.' });
    else if (hole) out.push({ level: 'warn', at: r, title: `${name} runs into a ${low(hole.label)} hole`, detail: `The two holes would be less than ${L(2)} apart. Drag the dowel clear.` });
    else if (near) out.push({ level: 'warn', at: r, title: `${name} is too close to the ${low(near.label)}`, detail: `Less than ${L(2)} of template would be left between them. Drag the dowel clear.` });
    else if (distToPoly(r, g.outline, true).d < rp + 3) out.push({ level: 'warn', at: r, title: `${name} is too close to the body edge`, detail: 'Drag it inward.' });
  });
  if (pins.length === 1) out.push({ level: 'note', title: 'One dowel cannot stop a template turning', detail: 'Use two, spaced well apart.' });

  /* ---- the body's corners at the neck pocket ---- */
  if (!design.outline.symmetric) {
    const heelY0 = nk.scale - nk.nutToHeel;
    for (const n of design.outline.nodes) {
      if (n.k !== 'c' || n.y < heelY0 + 5 || n.y > heelY0 + nk.pocketLength + 25 || Math.abs(n.x) < 1) continue;
      const off = Math.abs(n.x) - neckHalfAt(nk, n.y);
      if (Math.abs(off) > 0.05 && Math.abs(off) <= POCKET_SNAP + 5) {
        out.push({ level: 'warn', at: { x: n.x, y: n.y }, ref: 'outline', title: `The body’s corner at the neck pocket is ${L(Math.abs(off))} ${off > 0 ? 'outside' : 'inside'} the pocket’s edge`,
          detail: off > 0 ? 'That leaves a thin sliver of wood beside the neck. Drag the corner toward the pocket: it snaps onto the edge.' : 'The pocket’s wall runs outside the body there. Drag the corner toward the pocket: it snaps onto the edge.' });
      }
    }
  }

  /* ---- truss rod channel ---- */
  const tr = g.truss;
  if (tr && !tr.ready) {
    const words = { width: 'width', depth: 'depth', length: 'length' };
    out.push({ level: 'note', ref: 'neck', title: `The truss rod channel needs its ${tr.missing.map((k) => words[k]).join(', ').replace(/, ([^,]*)$/, ' and $1')}`, detail: 'No size is built in, because rods differ by maker. Measure your rod and enter the sizes under Neck. Until then the channel is not drawn and not in any file.' });
  } else if (tr) {
    if (tr.beside <= 0) out.push({ level: 'error', ref: 'neck', title: 'The truss rod channel is wider than the neck', detail: 'Make the channel narrower.' });
    if (tr.under && tr.under.t <= 0) out.push({ level: 'error', ref: 'neck', title: 'The truss rod channel cuts through the back of the neck', detail: `It is ${L(tr.depth)} deep, and ${L(tr.under.fromNut)} from the nut the neck has only ${L(tr.under.t + tr.depth)} of wood under the fretboard. Make the channel shallower or the neck thicker.` });
    else if (tr.under) out.push({ level: 'note', ref: 'neck', title: `${L(tr.under.t)} of wood is left under the truss rod channel at its thinnest`, detail: `That place is ${L(tr.under.fromNut)} from the nut. No least thickness is built in: rod makers say how much wood to leave under their rod, so check this against yours.` });
    const pu = tr.pocketUnder, place = (v) => (Math.abs(v) < 0.05 ? 'at the nut' : `${L(Math.abs(v))} ${v < 0 ? 'past' : 'behind'} the nut`);
    if (pu && pu.t <= 0) out.push({ level: 'error', ref: 'neck', title: 'The adjuster’s pocket cuts through the back of the neck', detail: `It is deeper than the wood ${place(pu.fromNut)}. Make it shallower, narrower or shorter, or raise the volute.` });
    else if (pu) out.push({ level: 'note', ref: 'neck', title: `${L(pu.t)} of wood is left under the adjuster’s pocket at its thinnest`, detail: `That place is ${place(pu.fromNut)}${Math.abs(pu.x) > 0.01 ? ', under the pocket’s edge' : ''}, measured to the carved back. This is where necks break: no least thickness is built in, so judge it against necks you trust.` });
    const ad = tr.adjuster;
    if (tr.adjPartly) out.push({ level: 'note', ref: 'neck', title: 'The truss rod’s adjuster needs its sizes', detail: 'Enter its diameter and its length (a wheel’s thickness) to see it in the pocket and have its clearance checked.' });
    if (ad) {
      const name = ad.kind === 'wheel' ? 'adjusting wheel' : 'adjusting barrel', tight = [];
      if (ad.loose > 0.01) tight.push(`${L(ad.loose)} of its length lies outside the channel and the pocket`);
      if (ad.side && ad.side.v < 0) tight.push(`it is ${L(-2 * ad.side.v)} wider than the ${ad.side.of}`);
      if (ad.below && ad.below.v < 0) tight.push(`it reaches ${L(-ad.below.v)} below the ${ad.below.of}’s floor`);
      if (tight.length) out.push({ level: 'error', ref: 'neck', title: `The ${name} does not fit where it sits`, detail: `As drawn, ${tight.join('; ')}. Drag the pocket or the adjuster in the truss rod view until it clears.` });
      else out.push({ level: 'ok', ref: 'neck', title: `The ${name} fits its pocket`, detail: `${ad.side.v < 0.005 ? 'It touches both sides' : `${L(ad.side.v)} of air on each side`} and ${ad.below.v < 0.005 ? 'rests on the floor' : `${L(ad.below.v)} under it`}. Check the sizes against the rod in your hand.` });
      const board = g.nut.boardEnd;
      if (ad.above < 0 && (tr.adjust === 'heel' ? ad.y1 > g.boardEndY : ad.y0 < board)) out.push({ level: 'error', ref: 'neck', title: `The ${name} runs into the fretboard`, detail: `It stands ${L(-ad.above)} above the face the fretboard is glued to, and part of it is under the fretboard. Sit it lower, or move it out from under the board.` });
      if (ad.tool && !ad.tool.straight) out.push({ level: 'note', ref: 'neck', title: `The key has to tip up at least ${ad.tool.tip.toFixed(0)}° to reach the adjuster`, detail: `${ad.tool.out === null ? 'The headstock’s face never drops as low as the adjuster’s middle' : `Along the rod, the key would come out of the wood ${L(ad.tool.out)} past the nut, and the pocket ends before that`}. That angle is to the key’s centerline, with no allowance for its thickness. A longer pocket lowers it.` });
    }
    if (tr.pastHeel > 0.01 && tr.adjust === 'head') out.push({ level: 'warn', ref: 'neck', title: `The truss rod channel runs ${L(tr.pastHeel)} past the end of the heel`, detail: 'It would be open at the end of the neck. Shorten it, or start it nearer the nut.' });
    if (tr.pastHeel > 0.01 && tr.adjust === 'heel') out.push({ level: 'note', ref: 'neck', title: 'The truss rod channel is open at the end of the heel', detail: `It runs ${L(tr.pastHeel)} past the end of the heel, so the rod is reached from there.` });
    if (tr.adjust === 'heel' && tr.pastHeel <= 0.01 && !(tr.access && tr.accessShort <= 0.01)) out.push({ level: 'note', ref: 'neck', title: 'The rod adjusts at the heel, but nothing opens at the end of the heel', detail: `The channel stops ${L(-tr.pastHeel)} short of the end of the heel${tr.access ? `, and its pocket ${L(tr.accessShort)} short` : ''}. If the adjuster is to be reached from the end of the neck, lengthen one of them.` });
    if (tr.accessPartly) out.push({ level: 'note', ref: 'neck', title: 'The pocket for the truss rod\u2019s adjuster needs all three of its sizes', detail: 'Enter its width, length and depth, or set all three to 0 for no pocket. Until then it is not drawn and not in any file.' });
    if (tr.screws) out.push({ level: 'warn', ref: 'neck', title: `${tr.screws === 1 ? 'A neck screw comes' : `${tr.screws} neck screws come`} up under the truss rod channel`, detail: 'The screws go into the heel from the back. Narrow the channel or its pocket, or move the screws.' });
  }

  /* ---- tuner holes ---- */
  const tuners = g.neck && g.neck.head ? g.neck.head.tuners : [];
  if (tuners.length) {
    const out2 = tuners.filter((t) => t.gap < 0), tight = tuners.reduce((m, t) => Math.min(m, t.gap), Infinity);
    if (out2.length) out.push({ level: 'error', ref: 'neck', title: `${out2.length === 1 ? 'A tuner hole breaks' : `${out2.length} tuner holes break`} out of the headstock’s outline`, detail: 'Move the holes toward the centerline or along the headstock, or redraw the outline around them.' });
    else out.push({ level: 'ok', ref: 'neck', title: 'Every tuner hole is inside the headstock', detail: `The hole nearest the edge has ${L(tight)} of wood outside it. Check that against the body of your tuner and its washer.` });
    const bent = tuners.reduce((m, t) => Math.max(m, t.bend), 0), rub = tuners.filter((t) => t.clear < 0.5);
    if (rub.length) out.push({ level: 'warn', ref: 'neck', title: `${rub.length === 1 ? 'A string runs' : `${rub.length} strings run`} into another string’s tuner post`, detail: `Seen from the front, the string to post ${rub[0].n} on the ${rub[0].side} side ${rub[0].clear < 0 ? 'crosses' : 'all but touches'} post ${rub[0].over}. Line the posts up with the strings, or move the holes.` });
    if (bent < 0.05) out.push({ level: 'ok', ref: 'neck', title: 'The strings run straight to the tuners', detail: 'Each string keeps one straight line from its saddle, across the nut, to the side of its post.' });
    else out.push({ level: 'note', ref: 'neck', title: `The strings turn up to ${bent.toFixed(1)}° at the nut`, detail: 'Seen from the front, they do not run in a straight line to their posts. “Line the posts up with the strings” places the holes so that they do.' });
    const hdk = g.neck.head, early = tuners.filter((t) => t.v - t.d / 2 < hdk.reach);
    if (early.length) out.push({ level: 'note', ref: 'neck', title: `${early.length === 1 ? 'A tuner hole sits' : `${early.length} tuner holes sit`} where the back is still carved`, detail: `The back of the headstock is not flat until ${L(hdk.reach)} past where the headstock begins (the transition length), so a tuner there has no flat to sit on. Move the first hole farther from the nut, or shorten the transition.` });
    if (!isVerified(design, 'tunerHole')) out.push({ level: 'note', ref: 'neck', verify: 'tunerHole', title: `Measure before you cut: tuner hole (${L(tuners[0].d)} across)`, detail: 'Use the hole size your tuners’ maker gives.' });
  }

  /* ---- numbers that still need a tape measure ---- */
  for (const key of unverifiedNeckKeys(design)) {
    out.push({ level: 'note', ref: 'neck', verify: key, title: `Measure before you cut: ${labelFor(key)} (${L(nk[key])})`, detail: neckBasis(design, key)[2] });
  }
  return out;
}

const HEEL_WHY = {
  neck: ['The neck heel cannot be shaped', 'The edge of the body does not cross the neck. Bring the outline up to the neck.'],
  room: ['The neck heel cannot be shaped between its two ends', 'There is no room for its line there. Slide the two ends along the edge of the body, or give the body more room below the neck.'],
};
const LABELS = { nutToHeel: 'nut to end of heel', nutWidth: 'nut width', heelCornerR: 'heel corner radius', screwFromHeelEnd: 'first neck screw row from the heel end', boardPastHeel: 'fretboard overhang past the heel' };
const labelFor = (k) => LABELS[k] || k;
