// Builds the routing template sheets from a design, the way the owner makes them: one template with the neck pocket,
// the other cavities and the holes, its neck end carried past the body so the pocket is fully enclosed; a second one
// for the outside shape, which also carries the lines to scribe on the front and, turned over, on the back; one for the
// back if anything is routed there; and small add-on templates. All share the same dowel holes and centerline.
// (tooling.layout 'one' puts the outline and the cavities in one template instead, the pocket a notch in its edge.)
// Sheets are in body coordinates (mm); back sheets are mirrored so they read correctly lying on the back of the guitar.
//
// Template offsets:
//   bearing-guided bit: the template edge IS the finished edge.
//   guide bushing:      the cut lands (bushing - bit) / 2 away from the template edge, so a cavity
//                       opening is made that much larger and a body outline that much smaller.
import { ENDS } from '../data/covers.js';
import { offset, offsetLine, difference, union, closing, intersect, largestOuter } from '../core/clip.js';
import { bbox, bboxOfMany, pointInPoly, circlePoly, distToPoly, minDistPolys, signedArea, roundRect, translate, convexHull } from '../core/poly.js';
import { textStrokes, textWidth } from '../core/text.js';
import { fmtLen, fractionLabel, MM_PER_IN } from '../core/units.js';
import { bevelPlane, bellyDish } from './solid.js';
import { unverifiedNeckKeys } from './design.js';
import { topoLines } from './carve.js';
import { dowelsOf, onTabs, withTabs } from './dowels.js';
import { addOnDesign, addOnName, pickupPlace } from './addons.js';
import { makePlacer } from './placer.js';
import { brandMark } from './brand.js';
import { wordsOf, addedText } from './sheettext.js';
import { POCKET_SHEET, SCRIBE, ADDON_SHEET, LETTER, DEEPEST } from '../data/templates.js';

export const toolOffset = (t) => (t.mode === 'bushing' ? (t.bushing - t.bit) / 2 : 0);

const lenLabel = (mm, units) => {
  if (units === 'mm') return `${fmtLen(mm, 'mm', 1)} mm`;
  const f = fractionLabel(mm / MM_PER_IN);
  return f ? `${f} in` : `${fmtLen(mm, 'in')} in`;
};
const toolLabel = (t, units) => (t.mode === 'bushing'
  ? `${lenLabel(t.bushing, units)} bushing + ${lenLabel(t.bit, units)} bit`
  : `${lenLabel(t.bit, units)} bearing-guided bit`);

export function buildTemplates(design, g) {
  const tool = design.tooling;
  const u = design.units;
  const k = (tool.kerf || 0) / 2;
  const oOut = toolOffset(tool.outline), oCav = toolOffset(tool.cavity);
  const problems = [];
  if (tool.outline.mode === 'bushing' && oOut <= 0) problems.push('Body outline: the guide bushing must be larger than the bit.');
  if (tool.cavity.mode === 'bushing' && oCav <= 0) problems.push('Cavities: the guide bushing must be larger than the bit.');
  const one = tool.layout === 'one';

  // the edge that guides the router round the body, and round the tabs when the dowels are on tabs outside it
  const tabs = onTabs(design) && dowelsOf(design).length > 0, withEars = withTabs(design, g.outline, Math.max(0, oOut));
  const edgeRegion = oOut > 0 ? offset(withEars, -oOut, 0.004) : [{ outer: withEars, holes: [] }];
  const edge = largestOuter(edgeRegion);
  if (!edge) problems.push('The body outline is too small for this bushing setup.');
  else if (edgeRegion.length > 1) problems.push('Body outline: part of the body is too narrow for this bushing and bit, so the template would lose it. Use a smaller bushing, or a bearing-guided bit.');

  const unverified = unverifiedNeckKeys(design);
  const dowels = dowelsOf(design);

  // o: { id, name, tag, side, cuts, holes, lines, marks, scribe, notes, outer, toolLines, pins, checks }
  // Everything is turned over first for a back sheet, so all that follows works in the sheet's own coordinates.
  function makeSheet(o, size, problems, first = [], own = (design.tooling.text ? design.tooling.text.added : []).filter((t) => t.sheet === o.id && t.text.trim())) {
    const { id, name, side } = o, flip = side === 'back';
    const T = flip ? (p) => ({ ...p, x: -p.x }) : (p) => p, P = flip ? (p) => p.map(T).reverse() : (p) => p;
    const items = [], features = [], labels = [];
    const outer0 = o.outer && P(o.outer);
    if (!outer0) return { id, name, side, items, bbox: bbox(g.outline), legend: [], features, labels, words: [], added: [], slots: [], legendBox: null, brandBox: null, textHeight: 0, labelHeight: 0, missed: [], unverified };
    const engrave = (line) => items.push({ type: 'engrave', layer: 'ENGRAVE', line });
    const inside = (poly) => { const hole = k > 0 ? largestOuter(offset(poly, -k, 0.004)) : poly; if (hole) items.push({ type: 'cut', layer: 'CUT_INSIDE', poly: hole }); return !!hole; };

    // openings, grown for the bushing, merged where they touch
    const cuts = o.cuts.map((c) => { const poly = P(c.poly); return { ...c, open: oCav > 0 ? largestOuter(offset(poly, oCav, 0.004)) : poly }; }).filter((c) => c.open);
    // sheet = edge minus openings; an opening that runs off the edge becomes a notch
    let sheet = cuts.length ? difference([outer0], union(cuts.map((c) => c.open))) : [{ outer: outer0, holes: [] }];
    sheet = sheet.filter((e) => Math.abs(signedArea(e.outer)) > 400); // drop slivers
    for (const e of sheet) {
      const outer = k > 0 ? largestOuter(offset(e.outer, k, 0.004)) : e.outer;
      if (outer) items.push({ type: 'cut', layer: 'CUT_OUTSIDE', poly: outer });
      e.holes.forEach(inside);
    }
    const solidAt = (p) => sheet.some((e) => pointInPoly(p, e.outer) && !e.holes.some((h) => pointInPoly(p, h)));
    // (a hole inside an opening or off the sheet is left out)
    const drilled = o.holes.map(T).filter(solidAt);
    const pins = (o.pins === false ? [] : dowels).map((r) => T({ x: r.x, y: r.y, d: tool.regPin, label: 'Dowel', pin: true })).filter((q) => solidAt(q) && Array.from({ length: 12 }, (_, i) => i * Math.PI / 6).every((a) => solidAt({ x: q.x + (q.d / 2 + 0.5) * Math.cos(a), y: q.y + (q.d / 2 + 0.5) * Math.sin(a) })));
    if (o.pins !== false && !o.few && pins.length < dowels.length) problems.push(`${name}: a dowel hole runs into an opening or off the template, so it was left out there. Drag the dowels to solid spots on the drawing.`);
    const allHoles = [...drilled, ...pins];
    for (const h of allHoles) items.push(holeItem(h.x, h.y, Math.max(0.3, h.d / 2 - k)));
    let solid = allHoles.length ? difference(sheet, allHoles.map((h) => circlePoly(h.x, h.y, h.d / 2, 0.05))) : sheet;

    // dashed slots to scribe a contour's line through; where one would leave a thin wall the line is engraved instead
    // Lines for the front and lines for the back may cross: where their slots meet they become one opening.
    let slots = []; const engraved = [], toEdge = [], r = SCRIBE.width / 2;
    const scribe = (o.scribe || []).map((s) => ({ ...s, line: s.point ? s.line.map(T) : P(s.line) })).sort((p, q) => !!q.point - !!p.point); // (the short marks have first call on their spots)
    if (scribe.length) {
      const room = offset(solid, -(r + SCRIBE.wall), 0.02), okAt = (p) => room.some((e) => pointInPoly(p, e.outer) && !e.holes.some((h) => pointInPoly(p, h)));
      const cut = (s, slot) => {
        if (!slot || slots.some((q) => q.sides.has(!!s.back) && closer(q.poly, slot, SCRIBE.wall))) return false;
        const met = slots.filter((q) => closer(q.poly, slot, SCRIBE.join) || intersect([q.poly], [slot]).length);
        let poly = slot;
        if (met.length) {
          const one = closing(union([slot, ...met.map((q) => q.poly)]), SCRIBE.join / 2 + 0.05, 0.004);
          if (one.length !== 1 || one[0].holes.some((h) => Math.abs(signedArea(h)) > 4)) return false; // it would let a piece of the template fall out
          poly = one[0].outer;
        }
        slots = [...slots.filter((q) => !met.includes(q)), { poly, sides: new Set([!!s.back, ...met.flatMap((q) => [...q.sides])]) }];
        s.made.push(slot);
        return true;
      };
      for (const s of scribe) {
        const pts = evenly(s.line, 0.5, s.closed), S = s.back ? SCRIBE.back : SCRIBE; s.made = [];
        if (s.point) { // one short slot square to the edge (two shorter ones for the back), and a line on from it to the edge itself
          const first = Math.max(0, pts.findIndex(okAt)), start = Math.max(0, oOut > 0 ? pts.findIndex(solidAt) : 0);
          const a = pts[first], b = pts[pts.length - 1], on = (t) => ({ x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t }), half = s.back ? 0.5 - (SCRIBE.wall + SCRIBE.width) / 2 / Math.hypot(b.x - a.x, b.y - a.y) : 0;
          const made = pts.slice(first).every(okAt) ? (s.back && half > 0.1 ? [[a, on(half)], [on(1 - half), b]] : [[a, b]]).map((q) => largestOuter(offsetLine(q, r, 0.004))) : [];
          let ok = made.length > 0; const before = slots; for (const [i, q] of made.entries()) if (ok && !cut(i ? { back: s.back, made: [] } : s, q)) { if (i && closer(made[0], q, SCRIBE.wall + 0.1)) { slots = [...slots, { poly: q, sides: new Set([!!s.back]) }]; } else ok = false; }
          if (ok) toEdge.push([pts[start], pts[Math.max(start, pts.findIndex((p) => pointInPoly(p, made[0])) - 1)]]); else { slots = before; s.made = []; toEdge.push([pts[start], pts[pts.length - 1]]); }
          continue;
        }
        for (const run of runsOf(pts, okAt, s.closed)) {
          if (!run.ok) { engraved.push(run.pts); continue; }
          for (const dash of dashes(run.pts, s.closed && run.pts.length > pts.length, S)) if (!cut(s, largestOuter(offsetLine(thin(dash, 0.005), r, 0.004)))) engraved.push(dash);
          if (run.pts.length * 0.5 < 8) engraved.push(run.pts);
        }
      }
      slots = slots.map((q) => q.poly).filter(inside);
      if (slots.length) solid = difference(solid, slots);
    }

    // ---- lettering: each opening, then each contour, then each set of holes, gets a label with an arrow to it ----
    const placer = makePlacer(solid, 3);
    const arrows = [], words = [], used = {}; // `words`: every piece of text on the sheet, for the builder to change
    const say = (name, lines) => { const n = (used[name] = (used[name] || 0) + 1); const w = { id: n > 1 ? `${name} ${n}` : name, lines: null, box: null }; w.lines = wordsOf(design.tooling, id, w.id, lines); words.push(w); return w; };
    // the builder's own lines go down first, exactly where they were put
    const added = own.map((t) => {
      const q = addedText(t), room = (p) => solid.some((e) => pointInPoly(p, e.outer) && !e.holes.some((h) => pointInPoly(p, h)));
      const clear = q.strokes.every((l) => l.every(room));
      if (!clear) problems.push(`${name}: your text \u201c${t.text.split('\n')[0].slice(0, 30)}\u201d runs over an opening or off the template. Drag it to a solid spot.`);
      for (const l of q.strokes) if (clear) engrave(l); else runsInside(evenly(l, 0.4), room).forEach(engrave);
      placer.claim(q.box);
      return { id: t.id, box: q.box, corners: q.corners };
    });
    const label = (text, target, others = []) => {
      const near = nearest(target), all = bboxOfMany(target), mid = target.length === 1 ? bbox(target[0]) : null;
      let made = null;
      for (const lines of layouts(text)) {
        const w = Math.max(...lines.map((str) => textWidth(str, size))), h = (lines.length * 1.5 - 0.5) * size;
        const spot = placer.best(w, h, (x, y, top) => {
          const least = gapTo(all, x, y, w, h); if (least > 130 || least - 12 >= top) return Infinity; // too far to be worth measuring
          const from = clampTo(near({ x: x + w / 2, y: y + h / 2 }), x, y, w, h), to = near(from), len = Math.hypot(to.x - from.x, to.y - from.y);
          // near, off the centerline, and pointing at the middle of the opening's side rather than a corner
          const aside = mid ? Math.min(Math.abs(to.x - mid.cx), Math.abs(to.y - mid.cy)) * 0.3 : 0;
          const c = Math.abs(len - 12) + aside + (x < 3 && x + w > -3 ? 30 : 0) + (lines.length - text.length) * 4
            + (others.some((q) => gapTo(q, x, y, w, h) < len + 4) ? 25 : 0); // and not as near to another opening, which it could be read as naming
          if (len < 9 || len > 130 || c >= top) return Infinity;
          for (let t = 0; t < len - 3; t += 1.5) { const p = { x: from.x + ((to.x - from.x) * t) / len, y: from.y + ((to.y - from.y) * t) / len }; if (!placer.onSheet(p) || placer.isTaken(p)) return Infinity; }
          for (const t of [2.4, 1.8, 1.2]) { const p = { x: to.x - ((to.x - from.x) * t) / len, y: to.y - ((to.y - from.y) * t) / len }; if (!solid.some((e) => pointInPoly(p, e.outer) && !e.holes.some((q) => pointInPoly(p, q)))) return Infinity; } // (a small hole can stand close beside the opening)
          return c;
        });
        if (spot && (!made || spot.c < made.c)) made = { ...spot, lines, w, h };
      }
      if (!made) return false;
      let y = made.y + made.h;
      for (const str of made.lines) { y -= size; textStrokes(str, made.x + made.w / 2, y, size, 0, 'center').forEach(engrave); y -= size * 0.5; }
      const from = clampTo(near({ x: made.x + made.w / 2, y: made.y + made.h / 2 }), made.x, made.y, made.w, made.h), to = near(from), len = Math.hypot(to.x - from.x, to.y - from.y), ux = (to.x - from.x) / len, uy = (to.y - from.y) / len;
      const a = { x: from.x + ux * 1.5, y: from.y + uy * 1.5 }, tip = { x: to.x - ux * 0.8, y: to.y - uy * 0.8 };
      engrave([a, tip]);
      engrave([{ x: tip.x - ux * 4 - uy * 1.8, y: tip.y - uy * 4 + ux * 1.8 }, tip, { x: tip.x - ux * 4 + uy * 1.8, y: tip.y - uy * 4 - ux * 1.8 }]);
      const box = { x0: made.x, y0: made.y, x1: made.x + made.w, y1: made.y + made.h };
      placer.claim({ x0: made.x - 2, y0: made.y - 2, x1: made.x + made.w + 2, y1: made.y + made.h + 2 },
        ...Array.from({ length: Math.ceil(len / 3) + 1 }, (_, i) => Math.min(len, i * 3)).map((t) => ({ x0: from.x + ux * t - 2, y0: from.y + uy * t - 2, x1: from.x + ux * t + 2, y1: from.y + uy * t + 2 })));
      arrows.push({ from: a, to: tip });
      labels.push({ text: made.lines, size, box, tip });
      return box;
    };
    const missed = [], todo = []; // (told of in order; put down with any that found no room before going first)
    const tell = (words, text, target, others) => { features.push(words); todo.push({ words, text, target, others }); };
    for (const c of cuts.slice().sort((a, b) => Math.abs(signedArea(b.open)) - Math.abs(signedArea(a.open)))) {
      const deep = `${lenLabel(c.depth, u)} ${c.through ? 'thick' : 'deep'}`;
      tell(`${c.label}: ${deep}`, [(c.short || c.label).toUpperCase(), ...(o.pins === false ? [] : [deep.toUpperCase()])], [evenly(c.open, 3, true)], cuts.filter((q) => q !== c).map((q) => bbox(q.open)));
    }
    for (const s of scribe) { const to = s.made.length ? s.made.map((q) => evenly(q, 3, true)) : [evenly(s.line, 3, s.closed).filter(solidAt)]; const words = s.words || s.text.join(' '); if (s.words) features.push(words); if (to[0].length) todo.push({ words, text: s.text.map((q) => q.toUpperCase()), target: to }); }
    for (const h of groupHoles(allHoles)) {
      const n = h.pts.length > 1 ? ` x${h.pts.length}` : '', size = `${lenLabel(h.d, h.units || u)} hole${h.depth ? `, ${lenLabel(h.depth, h.units || u)} deep` : ''}`;
      tell(`${h.label}${n}: ${size}`, [`${h.short || h.label}${n}`.toUpperCase(), size.toUpperCase()], h.pts.map((p) => circlePoly(p.x, p.y, p.d / 2, 0.1)));
    }

    for (const q of [...todo.filter((q) => first.includes(q.words)), ...todo.filter((q) => !first.includes(q.words))]) {
      const w = say(q.text[0], q.text), text = w.lines.map((l) => l.text).filter((t) => t.trim()); if (!text.length) continue; // (all its words taken off)
      w.box = label(text, q.target, q.others) || null; if (!w.box) missed.push(text.join(' ') === q.text.join(' ') ? q.words : text.join(', '));
    }

    // The title block: what this template is, the routing setup, anything to check, and two bars to measure.
    const title = (design.name || 'Untitled').toUpperCase(), short = title.length > 30 ? title.slice(0, 28) + '...' : title;
    const setup = o.toolLines || [`Outline: ${toolLabel(tool.outline, u)}`, `Cavities: ${toolLabel(tool.cavity, u)}`];
    const checkText = unverified.length && o.checks ? `CHECK before cutting: ${unverified.map((key) => CHECK_TEXT[key] || key).join(', ')}` : null;
    const block = say('Title block', [o.tag, short, ...setup, ...(o.notes || []), ...(flip && !o.bare ? ['Lay it on the back of the body, this side up'] : []), ...missed, ...(checkText ? [checkText] : [])]);
    const said = block.lines.map((l) => l.text.trim()), tag = said[0], head = [tag, ...said.slice(1, 2 + setup.length).filter(Boolean)], rest = said.slice(2 + setup.length).filter(Boolean);
    let lines = [], th = 0, spot = null, W = 0, H = 0;
    for (th of LETTER.title) {
      W = Math.max(56, ...head.slice(1).map((str) => textWidth(str, th)), textWidth(tag, th * 1.7));
      lines = [...head.slice(1), ...rest.flatMap((str) => wrapText(str, W, th))];
      W += 1; H = lines.length * th * 1.62 + th * 3 + 14;
      spot = placer.best(W, H, (x, y) => y - placer.box.y0 + (x < 3 && x + W > -3 ? 500 : 0) + Math.abs(x + W / 2) * 0.1);
      if (spot) break;
    }
    let legendBox = null;
    if (spot) {
      const put = (str, x, y, h, al) => textStrokes(str, x, y, h, 0, al).forEach(engrave), x0 = spot.x;
      put(tag, x0, spot.y + H - th * 1.9, th * 1.7);
      lines.forEach((str, i) => put(str, x0, spot.y + H - th * 2.2 - (i + 1) * th * 1.62, th));
      const long = W >= 104 ? 100 : 50, ry = spot.y + 6;
      engrave([{ x: x0, y: ry }, { x: x0 + long, y: ry }]);
      for (let t = 0; t <= long; t += 10) engrave([{ x: x0 + t, y: ry }, { x: x0 + t, y: ry + (t % 50 === 0 ? 3.5 : 2) }]);
      engrave([{ x: x0, y: ry - 3 }, { x: x0 + 2 * MM_PER_IN, y: ry - 3 }]);
      for (const t of [0, MM_PER_IN, 2 * MM_PER_IN]) engrave([{ x: x0 + t, y: ry - 3 }, { x: x0 + t, y: ry - 5 }]);
      if (long === 100) { put('100 mm', x0 + 100, ry - 5, 2, 'right'); put('2 in', x0 + 2 * MM_PER_IN + 2.5, ry - 5, 2); } else { put('50 mm', x0 + 48, ry + 4, 2, 'right'); put('2 in', x0 + 27.5, ry - 5.6, 2); }
      legendBox = { x0: spot.x - 2.5, y0: spot.y - 2.5, x1: spot.x + W + 2.5, y1: spot.y + H + 2.5 };
      placer.claim(legendBox); block.box = legendBox;
    } else if (!o.bare) problems.push(`${name}: no clear area large enough for the engraved title block, so it was left off.`);

    // the logo, as large as the room allows, off the centerline unless that would make it small
    let brandBox = null;
    for (const [kind, w, across] of [['wide', 130, 0], ['compact', 90, 0], ['wide', 110, 0], ['compact', 74, 0], ['wide', 90, 0], ['tall', 60, 0], ['compact', 90, 1], ['wide', 90, 1], ['compact', 60, 0], ['compact', 60, 1],
      ['wide', 65, 0], ['tall', 42, 0], ['compact', 42, 0], ['compact', 42, 1], ['tall', 30, 0], ['wide', 40, 0], ['compact', 26, 0], ['compact', 26, 1], ['tall', 18, 0], ['tall', 18, 1], ['tall', 13, 1]]) {
      const m = brandMark(kind, w), at = placer.best(m.w, m.h, (x, y) => (!across && x < 3 && x + m.w > -3 ? Infinity : Math.abs(y + m.h / 2 - placer.box.cy) * 0.3 + Math.abs(x + m.w / 2) * 0.1));
      if (!at) continue;
      m.strokes(at.x, at.y).forEach(engrave);
      brandBox = { x0: at.x, y0: at.y, x1: at.x + m.w, y1: at.y + m.h };
      placer.claim({ x0: at.x - 2, y0: at.y - 2, x1: at.x + m.w + 2, y1: at.y + m.h + 2 });
      break;
    }
    // the logo is on every template: text that leaves it no room at all gives way to it
    if (!brandBox && own.length) { problems.push(`${name}: your text left no room for the logo, so the last piece you added was left off. Make it smaller or shorter.`); return makeSheet(o, size, problems, first, own.slice(0, -1)); }

    const spare = placer.best(46, 9, (x, y) => (x < 3 && x + 46 > -3 ? 500 : 0) + Math.hypot(x + 23, y + 4 - placer.box.cy)); // where a new line of text would go
    // engraved guide lines stop at openings, holes, slots and lettering
    const clear = offset(solid, -1.5, 0.02), onSheet = (p) => clear.some((e) => pointInPoly(p, e.outer) && !e.holes.some((h) => pointInPoly(p, h))) && !placer.isTaken(p);
    const guide = (pts, straight) => runsInside(pts, onSheet).forEach((q) => engrave(straight ? [q[0], q[q.length - 1]] : thin(q, 0.01)));
    const sb = bbox(outer0);
    guide(evenly([{ x: 0, y: sb.y0 - 5 }, { x: 0, y: sb.y1 + 5 }], 0.5), true);
    if (o.pins !== false) guide(evenly([{ x: -22, y: 0 }, { x: 22, y: 0 }], 0.5), true);
    for (const m of o.marks || []) guide(evenly(P(m), 0.5, true));
    if (tabs && !o.marks && o.pins !== false) { // where the tabs come off
      const by = dowels.map(T), edgeLine = evenly(P(g.outline), 0.5, true);
      for (const run of runsInside(edgeLine, (p) => by.some((q) => Math.hypot(p.x - q.x, p.y - q.y) < 60))) guide(run);
    }
    for (const m of engraved) guide(m);
    toEdge.forEach(engrave);

    const polys = items.filter((i) => i.type === 'cut').map((i) => i.poly);
    return { id, name, side, sides: !!o.sides, items, bbox: bboxOfMany(polys), legend: spot ? [tag, ...lines] : [], features: [...features, ...(o.notes || [])], labels, words, added, spare: spare && { x: spare.x + 23, y: spare.y + 4.5 }, arrows, slots, legendBox, brandBox, textHeight: spot ? th : 0, labelHeight: size, missed, unverified };
  }

  // ---- lines to carry over to the wood ----
  const ca = design.contours.arm, maxDrop = design.body.thickness - 3;
  const arm = bevelPlane(ca, g.outline, g.centroid, maxDrop), dish = bellyDish(design.contours.belly, maxDrop);
  const topLines = [], backLines = [];
  // where the cut runs deepest at the body's edge, as a short line square to the edge to scribe and carry down the side
  const deepest = (name, depth) => {
    const at = evenly(g.outline, 1, true).slice(0, -1).map((p) => ({ ...p, d: depth(p.x, p.y) })), top = Math.max(...at.map((p) => p.d));
    if (top < DEEPEST.least) return null;
    // (along a level stretch, its middle)
    const n = at.length, from = at.findIndex((p, i) => p.d > top - 0.01 && at[(i + n - 1) % n].d <= top - 0.01);
    let len = 0; while (from >= 0 && len < n && at[(from + len) % n].d > top - 0.01) len++;
    const i = from < 0 ? 0 : (from + (len >> 1)) % n, p = at[i], a = at[(i + n - 2) % n], b = at[(i + 2) % n], l = Math.hypot(b.x - a.x, b.y - a.y);
    let nx = -(b.y - a.y) / l, ny = (b.x - a.x) / l;
    if (!pointInPoly({ x: p.x + nx, y: p.y + ny }, g.outline)) { nx = -nx; ny = -ny; }
    const long = DEEPEST.length + oOut;
    return { depth: top, mark: { point: true, line: [{ x: p.x, y: p.y }, { x: p.x + nx * long, y: p.y + ny * long }], text: [`${name} deepest`, `${lenLabel(top, u)} at edge`] } };
  };
  const atEdge = (mm) => `${lenLabel(mm, u)} deep at edge`;
  if (arm) {
    const low = deepest('Arm cut', arm.depth);
    if (low) topLines.push(low.mark);
    topLines.push({ line: arm.ends, text: ['Arm cut', 'Starts here'],
      words: `Arm cut: ${arm.roll >= 0.99 ? 'rolled' : arm.crown > 0 ? 'curved' : 'flat'}, from the line to ${lenLabel(low ? low.depth : arm.drop, u)} deep at the edge${low ? ', where the short line points' : ''}${arm.blend > 0 ? `, crease rounded to a ${lenLabel(arm.blend, u)} radius` : ''}${arm.fade > 0 ? `, running out over ${lenLabel(arm.fade, u)} at each end` : ''}` });
  }
  const bevels = (e, list) => {
    if (e && e.deepest > 0 && !e.crosses) list.push({ line: e.innerPoly, closed: true, text: ['Edge bevel', `Up to ${lenLabel(e.deepest, u)} deep`], words: `Edge bevel: from the line to ${lenLabel(e.deepest, u)} deep at the edge where it is deepest` });
  };
  const parts = (all, list) => { for (const e of all) if (e.deepest > 0 && !e.crosses && !e.heel) for (const v of e.views) list.push({ line: v.line, text: ['Bevel section', atEdge(e.deepest)], words: `Bevel section: from the line to ${lenLabel(e.deepest, u)} deep at the edge` }); };
  bevels(g.bevelEdge, topLines); parts(g.bevelParts, topLines);
  if (dish) {
    const low = deepest('Belly cut', dish.depth), mid = pointInPoly(dish, g.outline) && (!low || dish.drop - low.depth > 0.5);
    if (low) backLines.push(low.mark);
    backLines.push({ line: dish.ellipse(1, 180), closed: true, text: ['Belly cut', 'Starts here'], words: `Belly cut: a shallow cone, inside the curve, ${low ? `${lenLabel(low.depth, u)} deep at the edge where the short line points` : 'short of the edge'}${mid ? `, ${lenLabel(dish.drop, u)} deep at its middle` : ''}${dish.blend > 0 ? `, rim rounded to a ${lenLabel(dish.blend, u)} radius` : ''}` });
  }
  const heel = g.backParts.find((e) => e.heel && e.deepest > 0 && !e.crosses);
  if (heel) for (const v of heel.views) backLines.push({ line: v.line, text: ['Neck heel', atEdge(heel.deepest)], words: `Neck heel: carve from the line to ${lenLabel(heel.deepest, u)} deep at the edge. Drill the washer recesses first` });
  bevels(g.backEdge, backLines); parts(g.backParts, backLines);

  // ---- what each template carries ----
  const named = (c) => { // pickups are called by where they sit
    const place = c.kind === 'pickup' && pickupPlace(design, c.ref);
    return place ? { ...c, label: `${place} (${c.label.charAt(0).toLowerCase()}${c.label.slice(1)})`, short: place } : c;
  };
  const topCuts = g.cuts.filter((c) => c.side === 'top' && c.kind !== 'partslot' && c.kind !== 'fhole' && c.kind !== 'pickupPart' && c.kind !== 'bridgePart').map(named);
  // a pickup's own screw holes: beside its rout they go on the cavity template, in the floor of it on one of their own
  const inRout = (h) => topCuts.some((c) => pointInPoly(h, c.poly)), covered = (h) => h.ring && g.plates.some((p) => pointInPoly(h, p.outer));
  const pickupHoles = g.pickupHoles.filter((h) => !covered(h)), floorHoles = pickupHoles.filter(inRout);
  const backCuts = g.cuts.filter((c) => c.side === 'back' && c.kind !== 'cover' && c.kind !== 'bridgePart');
  const coverCuts = g.cuts.filter((c) => c.kind === 'cover' && !c.id.endsWith(':notch')), slopes = coverCuts.filter((c) => c.tip && !c.tip.step);
  const topHoles = [...g.holes.filter((h) => h.side === 'top' || h.side === 'through'), ...pickupHoles.filter((h) => !inRout(h))];
  // (a neck screw with a washer has the washer's recess here instead: its own hole is drilled from the top)
  // (the holes in a cover's ledge are drilled through the cover's own pattern, laid in the recess)
  const backHoles = g.holes.filter((h) => (h.side === 'back' && h.kind !== 'covermagnet' && h.kind !== 'coverscrew') || (h.side === 'through' && h.kind !== 'through' && !(h.kind === 'neckscrew' && g.washers.length)));
  const cavityOnly = [`Cavities: ${toolLabel(tool.cavity, u)}`], outlineOnly = [`Outline: ${toolLabel(tool.outline, u)}`];
  const body = one ? edge : withEars; // the back template also trims the body in the one-template layout
  // The lines to scribe on the front and on the back share the outline template (it is turned over for the back), unless
  // the builder wants them apart. Holes drilled from the back go with them when nothing is routed there.
  const shared = tool.marks !== 'two' && (backLines.length > 0 || (backHoles.length > 0 && !backCuts.length)), holesToo = shared && !one && !backCuts.length;
  const sided = (list, back) => list.map((s) => ({ ...s, back, text: [`${back ? 'Back' : 'Front'}: ${s.text[0]}`, ...s.text.slice(1)], words: s.words && `${back ? 'Back' : 'Front'}: ${s.words.charAt(0).toLowerCase()}${s.words.slice(1)}` }));
  const allLines = shared ? [...sided(topLines, false), ...sided(backLines, true)] : topLines;
  const turned = holesToo ? backHoles.map((h) => ({ ...h, short: `Back: ${h.kind === 'washer' ? 'washer recess' : h.label.toLowerCase()}`, fromBack: true })) : [];
  const sideNotes = shared && backLines.length ? ['Marks for the front: long dashes, this side up', 'Marks for the back: short dashes, template turned over'] : [];
  const specs = [], sawOff = tabs ? ['Saw the tabs off at the line when all is routed'] : [];

  if (one) specs.push({ id: 'top', name: 'Top template', tag: 'TOP', checks: true, side: 'top', outer: edge, cuts: topCuts, holes: topHoles, sides: shared, scribe: allLines, notes: [...sideNotes, ...sawOff] });
  else {
    const enclosed = pocketTab(design, g, oCav, withEars);
    specs.push({ id: 'top', name: 'Cavity template', tag: 'TOP CAVITIES', checks: true, side: 'top', outer: enclosed.outer, toolLines: cavityOnly, holes: topHoles, marks: [g.outline],
      cuts: topCuts.map((c) => (c.kind === 'pocket' ? { ...c, poly: g.pocketTo(enclosed.top) } : c)), notes: ['Neck pocket: start the bit past the body edge line, clear of the wood'] });
    specs.push({ id: 'outline', name: 'Body outline template', tag: 'BODY OUTLINE', side: 'top', outer: edge, toolLines: outlineOnly, checks: turned.some((h) => h.kind === 'neckscrew' || h.kind === 'washer'), cuts: [], holes: turned, sides: shared, scribe: allLines, notes: ['Rout the cavities first, then this', ...sideNotes, ...sawOff] });
  }
  if (floorHoles.length) specs.push({ id: 'pickup-holes', name: 'Pickup screw template', tag: 'PICKUP SCREW HOLES', side: 'top', outer: body, cuts: [], holes: floorHoles, toolLines: ['Drill through this one after the pickups are routed'] });
  if (backCuts.length || (!shared && (backHoles.length || backLines.length)) || (one && backHoles.length)) specs.push({ id: 'back', name: 'Back template', tag: 'BACK', checks: backHoles.some((h) => h.kind === 'neckscrew' || h.kind === 'washer'), side: 'back', outer: body, cuts: backCuts, holes: backHoles, scribe: shared ? [] : backLines, toolLines: one ? undefined : cavityOnly });
  if (coverCuts.length) specs.push({ id: 'cover', name: 'Cover recess template', tag: 'BACK, COVER RECESS', side: 'back', outer: body, cuts: coverCuts, holes: [], toolLines: cavityOnly,
    notes: slopes.map((c) => `${slopes.length > 1 ? `${c.label}: slope` : 'Then slope'} the end ${ENDS[c.tip.end].toLowerCase()} by hand, from ${lenLabel(c.depth, u)} to ${lenLabel(c.depth + c.tip.drop, u)} deep over its last ${lenLabel(c.tip.run, u)}`) });
  // the low end a cover is pressed down at, and a finger notch, each go on after the recess
  for (const c of g.cuts.filter((q) => q.kind === 'cover')) {
    const step = c.tip && c.tip.step ? { ...c, id: c.id.replace(/:cover$/, ':low'), label: c.label.replace(/recess$/, 'end to press'), poly: c.tip.poly, depth: c.depth + c.tip.drop } : c.id.endsWith(':notch') ? c : null;
    if (step) specs.push({ id: `cover-${step === c ? 'notch' : 'low'}${g.covers.findIndex((q) => q.id === c.ref) + 1}`, name: `${step.label} template`, tag: `BACK, ${step.label.toUpperCase()}`, side: 'back', outer: body, cuts: [step], holes: [], toolLines: ['Rout the cover’s recess first', ...cavityOnly] });
  }

  // a deeper step inside a bridge's rout has a template of its own, to go on after the first
  const steps = (from, id, outer) => { for (const c of from.filter((q) => q.kind === 'bridgePart')) specs.push({ id: id + c.id.replace(':', '-'), name: `${c.label} template`, tag: `${c.side === 'back' ? 'BACK, ' : ''}${c.label.toUpperCase()}`, side: c.side, outer: outer || body, cuts: [c], holes: [], toolLines: cavityOnly }); };
  steps(g.cuts, '');

  // a semi-hollow body: the chambers, routed into the core before its top goes on, and the holes through the top
  if (g.chamberCuts.length) specs.unshift({ id: 'core', name: 'Chamber template', tag: 'CORE CHAMBERS', side: 'top', outer: body, cuts: g.chamberCuts, holes: [], toolLines: [`Core ${lenLabel(g.hollow.ceiling, u)} thick: rout before the top is glued on`, ...cavityOnly] });
  const sound = g.cuts.filter((c) => c.kind === 'fhole');
  if (sound.length) specs.push({ id: 'sound', name: 'Sound hole template', tag: 'TOP, SOUND HOLES', side: 'top', outer: body, cuts: sound, holes: [], toolLines: ['Cut through the top only, before or after it is glued on', 'Corners tighter than your bit: finish them with a file'] });

  // a carved top, roughed out in steps: a template for each line, the deepest first (the rim), all on the same dowels
  if (g.carve && !g.carve.why && tool.carveSteps) {
    const f = g.carve, ds = topoLines(f).map((t) => t.d).filter((d) => d < f.drop - 0.02).reverse(), grown = (p) => (oOut > 0 ? largestOuter(offset(p, -oOut, 0.004)) : p);
    [f.drop, ...ds].forEach((d, i) => {
      const area = i ? largestOuter(difference([f.rim], f.region(d))) : f.rim, outer = area && grown(area); if (!outer) return;
      specs.push({ id: `carve${i + 1}`, name: `Carving template ${i + 1}`, tag: `TOP CARVE ${i + 1} OF ${ds.length + 1}`, side: 'top', outer, cuts: [], holes: [], few: true, toolLines: [`Outside this shape: rout ${lenLabel(d, u)} deep, from the flat middle`, `Edge: ${toolLabel(tool.outline, u)}`, ...(i === ds.length ? ['Then smooth the steps down to their inside corners'] : [])] });
    });
  }

  // the add-on templates: one other pickup or bridge each, on the same dowels
  for (const e of tool.extras) {
    const a = addOnDesign(design, e, 0.005); if (!a) continue;
    const what = addOnName(design, e), all = [...a.cuts.map((c) => c.poly), ...a.holes.map((h) => circlePoly(h.x, h.y, h.d / 2, 0.5))];
    const outer = addOnOuter(all, dowels, tool.regPin, tabs);
    if (!outer) continue;
    for (const side of ['top', 'back']) {
      const cs = a.cuts.filter((c) => c.side === side && !['pickupPart', 'bridgePart', 'cover'].includes(c.kind)).map((c) => (e.kind === 'pickup' ? { ...c, short: pickupPlace(design, e.at) } : c));
      const hs = a.holes.filter((h) => h.side === side || h.side === 'through');
      if (cs.length || (side === 'top' && hs.length)) specs.push({ id: `add-${e.id}${side === 'back' ? '-back' : ''}`, name: `${what}, add-on${side === 'back' ? ' for the back' : ''}`, tag: `${side === 'back' ? 'BACK, ' : ''}${what.toUpperCase()}`, side, outer, cuts: cs, holes: hs, marks: [g.outline], toolLines: cavityOnly });
    }
    steps(a.cuts, `add-${e.id}-`, outer);
  }

  // a pattern for each pickguard or control plate, at its finished edge like the others
  g.plates.forEach((p, i) => {
    specs.push({ id: `plate${i + 1}`, name: `${p.name} pattern`, tag: p.name.toUpperCase(), side: 'top', outer: p.outer,
      cuts: p.open.map((o, j) => ({ id: `${p.id}:${j}`, kind: 'opening', label: o.what, poly: o.poly, depth: p.thickness, through: true })),
      holes: p.holes.map((h) => ({ x: h.x, y: h.y, d: h.d, label: h.what, kind: 'plate' })), toolLines: [`${lenLabel(p.thickness, u)} thick`, `Openings: ${toolLabel(tool.cavity, u)}`], pins: false });
  });

  // a pattern for each flush cover: the cover's own edge, and a hole for each screw or magnet to drill the ledge through
  g.covers.forEach((m, i) => {
    const lid = m.lid, mag = m.hold === 'magnets', into = mag ? lid.magT : lid.pilotDeep, holes = m.spots.map((q) => ({ x: q.x, y: q.y, ...(mag ? { units: lid.magIn ? 'in' : 'mm' } : {}), d: mag ? lid.magD : lid.screwD, label: mag ? 'Magnet' : 'Screw', kind: 'plate', ...(into > 0 ? { depth: into } : {}) })); // (a narrow cover has no room for a title block, so the label says how deep)
    if (m.finger) holes.push({ ...m.finger, label: 'Finger hole', kind: 'plate' });
    specs.push({ id: `cover${i + 1}`, name: `${m.name} pattern`, tag: m.name.toUpperCase(), side: 'back', bare: true, outer: m.outer, cuts: [], holes, pins: false,
      toolLines: [`${lenLabel(m.thickness, u)} thick`], notes: m.spots.length ? [`Lay it in the recess to drill the ledge${into > 0 ? `, ${lenLabel(into, mag ? (lid.magIn ? 'in' : 'mm') : u)} deep` : ''}`] : [] });
  });

  // Every label in the set has one height: the largest at which all of them find room. The small patterns for pickguards
  // and plates have one of their own, so a crowded little plate does not shrink the lettering everywhere else.
  const letter = (list, sizes) => {
    for (const size of sizes) {
      const said = [], made = list.map((o) => {
        const mine = [], a = makeSheet(o, size, mine);
        const b = a.missed.length ? makeSheet(o, size, [], a.missed) : a; // once more, the ones left over going first
        said.push(...mine); return b.missed.length < a.missed.length ? b : a;
      });
      if (size === sizes[sizes.length - 1] || made.every((s) => !s.missed.length)) { problems.push(...said); return made; }
    }
    return [];
  };
  const done = [...letter(specs.filter((o) => o.pins !== false), LETTER.label), ...letter(specs.filter((o) => o.pins === false), LETTER.plate)];
  const sheets = specs.map((o) => done.find((s) => s.id === o.id));

  return { sheets, problems: [...new Set(problems)], offsets: { outline: oOut, cavity: oCav, kerf: tool.kerf || 0 }, unverified, dowels, tabs: tabs && dowels.length > 0, layout: one ? 'one' : 'set' };
}

// The cavity template's edge: the body, with its neck end carried past the body so the pocket's opening is closed all
// round and the router stands on template on every side. `top` is how far up the opening runs.
function pocketTab(design, g, grow, body) {
  const S = POCKET_SHEET, mouth = g.mouthY !== null && g.mouthY !== undefined ? g.mouthY : g.heelY + design.neck.pocketLength;
  const top = mouth + S.runout, half = Math.max(g.pocketHalf(g.heelY), g.pocketHalf(top)) + grow + S.side, low = g.heelY - 5;
  const tab = [{ x: -half, y: low }, { x: half, y: low }, { x: half, y: top + grow + S.rim }, { x: -half, y: top + grow + S.rim }];
  const both = union([body, tab]);
  // fill the notches beside the horns, but leave the rest of the body's edge exactly as it is
  const filled = intersect(closing(both, S.fill, 0.01), [[{ x: -2000, y: low - 60 }, { x: 2000, y: low - 60 }, { x: 2000, y: 2000 }, { x: -2000, y: 2000 }]]);
  const outer = largestOuter(union(both, filled));
  return { outer: largestOuter(offset(offset([outer], -8, 0.01), 8, 0.01)) || outer, top };
}

// The edge of an add-on template: room for the router round the new opening, and both dowels.
function addOnOuter(polys, dowels, pin, tabs) {
  if (!polys.length) return null;
  const A = ADDON_SHEET, c = bboxOfMany(polys), d = dowels.map((p) => ({ x0: p.x - A.dowel - pin / 2, x1: p.x + A.dowel + pin / 2, y0: p.y - A.dowel - pin / 2, y1: p.y + A.dowel + pin / 2 }));
  // (dowels outside the body are far apart: only the shape stretched round them all, not a sheet as large as the guitar)
  if (tabs) return convexHull([...translate(roundRect(c.x1 - c.x0 + 2 * A.side, c.y1 - c.y0 + 2 * A.side, A.corner, 0.005), (c.x0 + c.x1) / 2, (c.y0 + c.y1) / 2), ...dowels.flatMap((p) => circlePoly(p.x, p.y, A.dowel + pin / 2, 0.005))]);
  const b = [{ x0: c.x0 - A.side, x1: c.x1 + A.side, y0: c.y0 - A.side, y1: c.y1 + A.side }, ...d];
  const x0 = Math.min(...b.map((q) => q.x0)), x1 = Math.max(...b.map((q) => q.x1)), y0 = Math.min(...b.map((q) => q.y0)), y1 = Math.max(...b.map((q) => q.y1));
  return translate(roundRect(x1 - x0, y1 - y0, A.corner, 0.005), (x0 + x1) / 2, (y0 + y1) / 2);
}

// A round hole. It keeps its center and radius so the exports can write a true circle, not a fitted one.
const holeItem = (x, y, r) => ({ type: 'cut', layer: 'CUT_INSIDE', poly: circlePoly(x, y, r, 0.003), hole: true, circle: { x, y, r } });

const CHECK_TEXT = { nutToHeel: 'nut-to-heel length', nutWidth: 'nut width', heelCornerR: 'heel corner radius', screwFromHeelEnd: 'neck screw position', boardPastHeel: 'fretboard overhang' };

// Holes of the same kind, size and depth share one label.
function groupHoles(holes) {
  const map = new Map();
  for (const h of holes) {
    const key = [h.label, h.d.toFixed(2), h.depth ? h.depth.toFixed(1) : ''].join('|');
    if (!map.has(key)) map.set(key, { label: h.label, short: h.short || (h.kind === 'washer' ? 'Washer recess' : null), units: h.units, d: h.d, depth: h.depth, pts: [] });
    map.get(key).pts.push(h);
  }
  return [...map.values()];
}

// The ways a label can be broken into lines: as given, or its first line split near the middle.
function layouts(text) {
  const words = text[0].split(' ');
  if (words.length < 2) return [text];
  let cut = 1;
  for (let i = 1; i < words.length; i++) if (Math.abs(words.slice(0, i).join(' ').length - text[0].length / 2) < Math.abs(words.slice(0, cut).join(' ').length - text[0].length / 2)) cut = i;
  return [text, [words.slice(0, cut).join(' '), words.slice(cut).join(' '), ...text.slice(1)]];
}

const nearest = (polys) => { const pts = polys.flat(); return (p) => { let b = pts[0], d = Infinity; for (const q of pts) { const e = (q.x - p.x) ** 2 + (q.y - p.y) ** 2; if (e < d) { d = e; b = q; } } return b; }; };
const clampTo = (p, x, y, w, h) => ({ x: Math.max(x, Math.min(x + w, p.x)), y: Math.max(y, Math.min(y + h, p.y)) });

const closer = (a, b, d) => { const p = bbox(a), q = bbox(b); return p.x0 - d < q.x1 && p.x1 + d > q.x0 && p.y0 - d < q.y1 && p.y1 + d > q.y0 && minDistPolys(a, b).d < d; };
const gapTo = (b, x, y, w, h) => Math.hypot(Math.max(0, b.x0 - x - w, x - b.x1), Math.max(0, b.y0 - y - h, y - b.y1));

// Points every `step` mm along a line (its corners are kept too).
function evenly(line, step, closed = false) {
  const out = [], n = line.length;
  for (let i = 0; i < (closed ? n : n - 1); i++) {
    const a = line[i], b = line[(i + 1) % n], m = Math.max(1, Math.ceil(Math.hypot(b.x - a.x, b.y - a.y) / step));
    for (let j = 0; j < m; j++) out.push({ x: a.x + ((b.x - a.x) * j) / m, y: a.y + ((b.y - a.y) * j) / m });
  }
  out.push(closed ? out[0] : line[n - 1]);
  return out;
}

// Drops the points a straight line makes needless.
function thin(p, tol) {
  if (p.length < 3) return p;
  const a = p[0], b = p[p.length - 1]; let far = 0, d = tol;
  for (let i = 1; i < p.length - 1; i++) { const e = distToPoly(p[i], [a, b], false).d; if (e > d) { d = e; far = i; } }
  return far ? [...thin(p.slice(0, far + 1), tol).slice(0, -1), ...thin(p.slice(far), tol)] : [a, b];
}

// Splits a line into stretches that pass a test and stretches that do not. A closed line starts where the test changes,
// so no stretch is broken at an arbitrary point.
function runsOf(pts, test, closed) {
  const ok = pts.map(test); let from = 0;
  if (closed) { const i = ok.findIndex((v, j) => j && v !== ok[j - 1]); if (i > 0) from = i; else return [{ ok: ok[0], pts: ok[0] ? [...pts, pts[1]] : pts }]; }
  const n = closed ? pts.length - 1 : pts.length, out = [];
  for (let k = 0; k < (closed ? n + 1 : n); k++) {
    const i = (from + k) % (closed ? n : Infinity), last = out[out.length - 1];
    if (last && last.ok === ok[i]) last.pts.push(pts[i]); else out.push({ ok: ok[i], pts: last ? [last.pts[last.pts.length - 1], pts[i]] : [pts[i]] });
  }
  return out.filter((q) => q.pts.length > 1);
}

// Dashes along a stretch of line, spaced to fill it evenly. `loop`: the stretch is a whole closed line.
function dashes(pts, loop, S = SCRIBE) {
  const at = [0]; for (let i = 1; i < pts.length; i++) at.push(at[i - 1] + Math.hypot(pts[i].x - pts[i - 1].x, pts[i].y - pts[i - 1].y));
  const L = at[at.length - 1];
  if (L < 8) return [];
  const n = Math.max(1, Math.round((L + (loop ? 0 : S.gap)) / (S.dash + S.gap))), gap = n > 1 || loop ? S.gap : 0, dash = (L - gap * (loop ? n : n - 1)) / n;
  return Array.from({ length: n }, (_, k) => { const a = k * (dash + gap) + SCRIBE.width / 2, b = k * (dash + gap) + dash - SCRIBE.width / 2; return pts.filter((_, i) => at[i] >= a && at[i] <= b); }).filter((d) => d.length > 1);
}

// Break a sentence into lines no wider than maxW at lettering height h.
function wrapText(str, maxW, h) {
  const out = [];
  let cur = '';
  for (const word of String(str).split(' ')) {
    const next = cur ? cur + ' ' + word : word;
    if (cur && textWidth(next, h) > maxW) { out.push(cur); cur = word; } else cur = next;
  }
  if (cur) out.push(cur);
  return out;
}

// Consecutive runs of points that pass a test (each run has at least two points).
function runsInside(pts, test) {
  const out = [];
  let cur = [];
  for (const p of pts) {
    if (test(p)) cur.push(p);
    else { if (cur.length > 1) out.push(cur); cur = []; }
  }
  if (cur.length > 1) out.push(cur);
  return out;
}
