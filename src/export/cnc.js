// 2D vectors for cutting pockets and holes on a CNC router: every opening at its finished edge and
// true position, with no template offsets. One DXF for work done from the top of the body, one for
// work done from the back, and one for the headstock (its outline and tuner holes) when the neck has one. Each layer is named for what it is and how deep it goes, so the depth can be
// read straight off the layer list in the CAM program.
//
// Coordinates are the design's own: x = 0 is the centerline, y = 0 is the scale line. The files are
// written in millimeters or in inches, as asked; layer names give sizes in the same unit.
// Nothing in a file reaches outside the body outline's own box unless the neck pocket has to (the
// read-me says when), so a CAM program that centers the vectors and the 3D model puts them in register.
// The back file is mirrored across the centerline, as the body looks once it is turned over like the
// page of a book.
import { topoLines, edgeDrop } from '../model/carve.js';
import { fitArcs } from '../core/arcfit.js';
import { mirrorX } from '../core/poly.js';
import { unverifiedNeckKeys } from '../model/design.js';
import { toDXF } from './dxf.js';

const IN = 25.4;
const QUARTER = Math.tan(Math.PI / 8);
const COLORS = [5, 3, 6, 4, 2, 30, 94, 210]; // AutoCAD color numbers, cycled; red is kept for the outline
const POCKET_PAST_EDGE = 12; // how far the open neck pocket runs past the body edge, as on the drawing
const mmText = (v) => (Math.round(v * 100) / 100).toFixed(2);
const both = (v) => `${mmText(v)} mm (${(v / IN).toFixed(4)} in)`;
// a size as it appears in a layer name
const sized = (v, units) => (units === 'in' ? `${(v / IN).toFixed(4)}IN` : `${mmText(v)}MM`);
const word = (s) => String(s).toUpperCase().replace(/[^A-Z0-9]+/g, '_').replace(/^_+|_+$/g, '');

const NO_DEPTH_NOTE = 'the design does not record a depth: drill to suit your hardware';

// Returns { units, files: [{ side, name, layers, paths }], unverified: [neck keys], box, pocketOverrun }.
// A layer is { name, aci, what, count, depth (mm, or null), note }. Path coordinates are in `units`;
// `box` (the body outline's box) and `pocketOverrun` stay in millimeters.
export function buildCncVectors(design, g, { units = 'mm' } = {}) {
  const T = design.body.thickness;
  const k = units === 'in' ? 1 / IN : 1;
  const S = (verts) => verts.map((q) => ({ ...q, x: q.x * k, y: q.y * k }));
  // the neck pocket stops a short way past the body edge it opens through
  const pocketTop = g.mouthY !== null && g.mouthY !== undefined ? g.mouthY + POCKET_PAST_EDGE : null;
  const pocketOverrun = pocketTop !== null ? Math.max(0, pocketTop - g.bbox.y1) : 0;
  const make = (side) => {
    const flip = side === 'back';
    const layers = new Map();
    const paths = [];
    const layer = (name, what, depth, note, aci) => {
      if (!layers.has(name)) layers.set(name, { name, aci: aci || COLORS[layers.size % COLORS.length], what, count: 0, depth, note: note || '' });
      const L = layers.get(name); L.count++;
      return name;
    };
    const poly = (name, p) => paths.push({ layer: name, closed: true, verts: S(fitArcs(flip ? mirrorX(p) : p, 0.01, true)) });
    const circle = (name, h) => {
      const c = { x: (flip ? -h.x : h.x) * k, y: h.y * k, r: (h.d / 2) * k };
      paths.push({ layer: name, closed: true, circle: c, verts: [[-1, 0], [0, -1], [1, 0], [0, 1]].map(([ux, uy]) => ({ x: c.x + ux * c.r, y: c.y + uy * c.r, bulge: QUARTER })) });
    };
    const line = (name, a, b) => paths.push({ layer: name, closed: false, verts: S([a, b].map((q) => ({ x: flip ? -q.x : q.x, y: q.y, bulge: 0 }))) });

    poly(layer('BODY_OUTLINE', 'Body outline', T, 'cut right through, last', 1), g.outline);
    const guide = layer('GUIDE_CENTERLINE_AND_SCALE_LINE', 'Centerline and scale line', null, 'for lining up only: do not cut', 8);
    line(guide, { x: 0, y: g.bbox.y0 }, { x: 0, y: g.bbox.y1 });
    line(guide, { x: g.bbox.x0, y: 0 }, { x: g.bbox.x1, y: 0 });

    if (!flip && g.bevelEdge) {
      const name = `TOP_EDGE_BEVEL_INNER_LINE_UP_TO_${sized(g.bevelEdge.deepest, units)}_DEEP_AT_THE_BODY_EDGE`;
      poly(layer(name, 'Bevel around the top edge, inner line', g.bevelEdge.deepest, 'the bevel runs from this line, at the top, down to the body outline, where it is that deep at its deepest; a guide for 3D work, not a pocket'), g.bevelEdge.innerPoly);
    }
    // a carved top: its topographic lines, each named with its depth below the flat middle
    if (!flip && g.carve && !g.carve.why) {
      const f = g.carve, why = 'a guide for 3D work, not a pocket';
      poly(layer('TOP_CARVE_FLAT_MIDDLE', 'Carved top, flat middle', null, `the top is flat inside this line; ${why}`), f.flat);
      for (const t of topoLines(f)) { const name = layer(`TOP_CARVE_LINE_${sized(t.d, units)}_DEEP`, `Carved top, line ${both(t.d)} below the flat middle`, t.d, `the finished top is this deep along the line; ${why}`); layers.get(name).count += t.lines.length - 1; for (const l of t.lines) { const shut = Math.hypot(l[0].x - l[l.length - 1].x, l[0].y - l[l.length - 1].y) < 1e-6; paths.push({ layer: name, closed: shut, verts: S(fitArcs(shut ? l.slice(0, -1) : l, 0.02, shut)) }); } }
      poly(layer(`TOP_CARVE_RIM_${sized(f.drop, units)}_DEEP`, 'Carved top, inner edge of the level rim', f.drop, `from here to the body outline the top is level, this deep; ${why}`), f.rim);
    }
    // a bevel section that is a cut of its own: the part of the top it takes, a guide like the line above
    if (!flip) (g.bevelParts || []).filter((e) => e.deepest > 0 && e.area.length).forEach((e, i) => {
      const name = `TOP_BEVEL_SECTION_${i + 1}_AREA_UP_TO_${sized(e.deepest, units)}_DEEP_AT_THE_BODY_EDGE`;
      for (const p of e.area) poly(layer(name, `Bevel section, ${e.name}${e.twin ? ' (other side)' : ''}`, e.deepest, 'the part of the top this section covers, from its inner line out to the body outline, where it is that deep at its deepest; a guide for 3D work, not a pocket'), p);
    });
    // the same from the back: the bevel around its edge, its sections, and the contour of the neck heel
    if (flip && g.backEdge) {
      const name = `BACK_EDGE_BEVEL_INNER_LINE_UP_TO_${sized(g.backEdge.deepest, units)}_DEEP_AT_THE_BODY_EDGE`;
      poly(layer(name, 'Bevel around the back edge, inner line', g.backEdge.deepest, 'the bevel runs from this line, at the back face, to the body outline, where it is that deep at its deepest; a guide for 3D work, not a pocket'), g.backEdge.innerPoly);
    }
    if (flip) { let k = 0; for (const e of g.backParts.filter((q) => q.deepest > 0 && q.area.length)) {
      const heel = e.heel, name = `BACK_${heel ? 'NECK_HEEL_CONTOUR' : `BEVEL_SECTION_${++k}`}_AREA_UP_TO_${sized(e.deepest, units)}_DEEP_AT_THE_BODY_EDGE`;
      for (const p of e.area) poly(layer(name, heel ? 'Contour of the neck heel' : `Bevel section, ${e.name}${e.twin ? ' (other side)' : ''}`, e.deepest, 'the part of the back this covers, from its inner line out to the body outline, where it is that deep at its deepest; a guide for 3D work, not a pocket'), p);
    } }
    if (!flip && g.purfling) {
      const name = `TOP_PURFLING_CHANNEL_${sized(g.purfling.width, units)}_WIDE_${sized(g.purfling.depth, units)}_DEEP`;
      for (const p of [...g.purfling.outer, ...g.purfling.inner]) poly(layer(name, 'Purfling channel, both edges', g.purfling.depth, `the channel is the ${both(g.purfling.width)} between these two lines`), p);
    }
    if (!flip && g.binding) {
      const name = `TOP_BINDING_CHANNEL_INNER_EDGE_${sized(g.binding.width, units)}_WIDE_${sized(g.binding.depth, units)}_DEEP`;
      for (const inner of g.binding.inner) poly(layer(name, 'Binding channel, inner edge', g.binding.depth, `${edgeDrop(design) ? 'its depth is measured from the carved rim, not from the flat middle; ' : ''}the channel is the ${both(g.binding.width)} between this line and the body outline`), inner);
    }

    const SIDE = flip ? 'BACK' : 'TOP';
    for (const c of g.cuts) {
      const d = Math.min(c.depth, T);
      if (c.side !== side || !(d > 0)) continue;
      const through = d >= T - 1e-6;
      const name = through ? `${SIDE}_${word(c.label)}_THROUGH` : `${SIDE}_${word(c.label)}_${sized(d, units)}_DEEP`;
      const shape = c.open && pocketTop !== null && g.pocketTo ? g.pocketTo(pocketTop) : c.poly;
      poly(layer(name, c.label, d, [through ? 'goes right through' : '', c.kind === 'fhole' ? 'through the top only, into the chamber under it' : '', c.open ? `runs ${both(POCKET_PAST_EDGE)} past the body edge so the bit can leave the pocket` : ''].filter(Boolean).join('; ')), shape);
      if (c.tip) { // the end of a cover's recess that is pressed down: a pocket when it is a flat step, a guide when it slopes
        const to = sized(d + c.tip.drop, units), what = c.label.replace(/recess$/, 'end to press'), cav = word(c.label.replace(/ cover recess$/, ''));
        if (c.tip.step) poly(layer(`${SIDE}_${cav}_COVER_LOW_END_${to}_DEEP`, what, d + c.tip.drop, 'a flat step at the end of the recess, so the cover can be pressed down there; measured from the back face'), c.tip.poly);
        else poly(layer(`${SIDE}_${cav}_COVER_SLOPED_END_DOWN_TO_${to}_DEEP`, what, d + c.tip.drop, `slopes from ${both(d)} deep at its straight inner line to ${both(d + c.tip.drop)} at the far edge, so the cover can be pressed down there; a guide for a chisel or for 3D work, not a pocket`), c.tip.poly);
      }
    }
    for (const h of g.holes) {
      const dia = `${sized(h.d, units)}_HOLE`;
      if (h.side === 'through') circle(layer(`THROUGH_${word(h.label)}_${dia}`, h.label, T, `${both(h.d)} across, right through; in both files, drill from one side only`), h);
      else if (h.side === side && h.depth > 0) circle(layer(`${SIDE}_${word(h.label)}_${dia}_${sized(h.depth, units)}_DEEP`, h.label, h.depth, h.kind === 'washer' ? `${both(h.d)} across, flat bottom; measured from the back face before any contour is carved` : /^cover/.test(h.kind) ? `${both(h.d)} across; measured from the back face, not from the ledge` : `${both(h.d)} across`), h);
      else if (h.side === side) circle(layer(`${SIDE}_${word(h.label)}_${dia}_DEPTH_TO_SUIT`, h.label, null, `${both(h.d)} across; ${NO_DEPTH_NOTE}`), h);
    }
    return { side, name: flip ? 'Back of the body (mirrored)' : 'Top of the body', layers: [...layers.values()], paths };
  };
  const top = make('top'), back = make('back');
  // a back file is only worth saving when something is cut from the back
  const backWork = back.layers.some((L) => L.name.startsWith('BACK_'));
  // The headstock, when the neck has one: its front face laid flat at its true shape, as a part of its
  // own (x across, y along from the nut line). It carries the tuner holes. It has its own box and does not
  // line up with the body files.
  const files = backWork ? [top, back] : [top];
  // The core of a semi-hollow body: its chambers, routed into the face the top is then glued to.
  if (g.chamberCuts && g.chamberCuts.length) {
    const h = g.hollow, name = `CORE_CHAMBER_${sized(h.depth, units)}_DEEP`, shut = (p) => S(fitArcs(p, 0.01, true));
    files.push({ side: 'core', name: 'Core of the semi-hollow body, before its top is glued on', layers: [
      { name: 'BODY_OUTLINE', aci: 1, what: 'Body outline', count: 1, depth: T, note: 'for lining up; cut the outline after the top is glued on' },
      { name: 'GUIDE_CENTERLINE_AND_SCALE_LINE', aci: 8, what: 'Centerline and scale line', count: 2, depth: null, note: 'for lining up only: do not cut' },
      { name, aci: 5, what: 'Chamber', count: g.chamberCuts.length, depth: h.depth, note: `measured from the core’s face, with the core planed to ${both(h.ceiling)} thick; leaves ${both(h.floor)} at the back` },
    ], paths: [
      { layer: 'BODY_OUTLINE', closed: true, verts: shut(g.outline) },
      ...[[{ x: 0, y: g.bbox.y0 }, { x: 0, y: g.bbox.y1 }], [{ x: g.bbox.x0, y: 0 }, { x: g.bbox.x1, y: 0 }]].map((l) => ({ layer: 'GUIDE_CENTERLINE_AND_SCALE_LINE', closed: false, verts: S(l.map((q) => ({ ...q, bulge: 0 }))) })),
      ...g.chamberCuts.map((c) => ({ layer: name, closed: true, verts: shut(c.poly) })),
    ] });
  }
  const hd = g.neck && g.neck.head;
  if (hd) {
    const layers = [], paths = [], thick = hd.thick, lead = g.neck.lead;
    // laid flat, the level stretch between the nut line and the headstock is part of it
    const half = g.neckHalf(g.nutY), flat = [{ x: -half, y: 0 }, ...hd.poly.map((q) => ({ x: q.x, y: q.y + lead })), { x: half, y: 0 }];
    const layer = (name, what, depth, note, aci) => { let L = layers.find((q) => q.name === name); if (!L) { L = { name, aci, what, count: 0, depth, note }; layers.push(L); } L.count++; return name; };
    paths.push({ layer: layer('HEADSTOCK_OUTLINE', 'Headstock outline', thick, `cut right through, last; ${both(thick)} thick; the straight edge is the nut line`, 1), closed: true, verts: S(fitArcs(flat, 0.01, true)) });
    layers.push({ name: 'GUIDE_CENTERLINE_AND_NUT_LINE', aci: 8, what: 'Centerline and nut line', count: 0, depth: null, note: 'for lining up only: do not cut' });
    for (const [a, b] of [[{ x: 0, y: 0 }, { x: 0, y: lead + hd.length }], [{ x: -half, y: 0 }, { x: half, y: 0 }]]) paths.push({ layer: layer('GUIDE_CENTERLINE_AND_NUT_LINE'), closed: false, verts: S([a, b].map((q) => ({ x: q.x, y: q.y, bulge: 0 }))) });
    for (const t of hd.tuners) {
      const name = layer(`THROUGH_TUNER_${sized(t.d, units)}_HOLE`, 'Tuner holes', thick, `${both(t.d)} across, right through the headstock, square to its face`, 5);
      const c = { x: t.x * k, y: (t.v + lead) * k, r: (t.d / 2) * k };
      paths.push({ layer: name, closed: true, circle: c, verts: [[-1, 0], [0, -1], [1, 0], [0, 1]].map(([ux, uy]) => ({ x: c.x + ux * c.r, y: c.y + uy * c.r, bulge: QUARTER })) });
    }
    files.push({ side: 'headstock', name: 'Front of the headstock, laid flat at its true shape', layers, paths });
  }
  // The top face of the neck, when it has a truss rod channel with its sizes entered: the face the fretboard
  // is glued to, as a part of its own (x across, y along from the nut line, so the neck lies below y = 0 and
  // the headstock above, the same way round as the headstock's file).
  const tr = g.truss && g.truss.ready ? g.truss : null;
  if (tr) {
    const layers = [], paths = [], ny = g.nutY, endY = g.neck ? g.neck.headY : ny;
    const layer = (name, what, depth, note, aci) => { let L = layers.find((q) => q.name === name); if (!L) { L = { name, aci, what, count: 0, depth, note }; layers.push(L); } L.count++; return name; };
    const shift = (poly) => poly.map((q) => ({ x: q.x, y: q.y - ny, bulge: q.bulge || 0 }));
    paths.push({ layer: layer('NECK_OUTLINE', 'Edge of the neck\u2019s top face', null, 'the fretboard\u2019s edges, from the end of the heel past the nut line (y = 0) to where the fretboard ends and the headstock begins; for lining up, or for your own outline toolpath', 1), closed: true, verts: S(shift(fitArcs(g.pocketTo(endY), 0.01, true))) });
    layers.push({ name: 'GUIDE_CENTERLINE_AND_NUT_LINE', aci: 8, what: 'Centerline and nut line', count: 0, depth: null, note: 'for lining up only: do not cut' });
    const reach = tr.access && tr.adjust === 'head' ? tr.access.y1 - ny : 0, nutHalf = g.neckHalf(ny);
    for (const [a, b] of [[{ x: 0, y: g.heelY - ny }, { x: 0, y: Math.max(0, reach) }], [{ x: -nutHalf, y: 0 }, { x: nutHalf, y: 0 }]]) paths.push({ layer: layer('GUIDE_CENTERLINE_AND_NUT_LINE'), closed: false, verts: S([a, b].map((q) => ({ x: q.x, y: q.y, bulge: 0 }))) });
    paths.push({ layer: layer(`TOP_TRUSS_ROD_CHANNEL_${sized(tr.width, units)}_WIDE_${sized(tr.depth, units)}_DEEP`, 'Truss rod channel', tr.depth, `${both(tr.width)} wide, ${both(tr.length)} long, flat bottom, ${tr.ends === 'round' ? 'round ends' : 'square ends as drawn: a round bit leaves round ends, so allow for that against your rod'}${tr.access && tr.access.r > 0 ? `; it carries on ${both(tr.access.r)} into the adjuster\u2019s pocket, past the pocket\u2019s rounded corners` : ''}`, 5), closed: true, verts: S(shift(tr.ends === 'round' ? fitArcs(tr.channel, 0.01, true) : tr.channel)) });
    if (tr.access) paths.push({ layer: layer(`TOP_TRUSS_ROD_ADJUSTER_POCKET_${sized(tr.access.width, units)}_WIDE_${sized(tr.access.depth, units)}_DEEP`, 'Pocket for the truss rod\u2019s adjuster', tr.access.depth, `${both(tr.access.width)} wide, ${both(tr.access.length)} long${tr.access.r > 0 ? `, corners rounded to ${both(tr.access.r)}` : ''}, at the ${tr.adjust === 'heel' ? 'heel end' : 'headstock end'} of the channel${tr.adjust === 'head' ? '; it is drawn in the plane of the neck\u2019s top face, so on an angled headstock its depth is measured from that plane, not from the headstock\u2019s face' : ''}`, 3), closed: true, verts: S(shift(tr.access.r > 0 ? fitArcs(tr.access.poly, 0.01, true) : tr.access.poly)) });
    files.push({ side: 'neck', name: 'Top face of the neck, before the fretboard is glued on', layers, paths });
  }
  // Each pickguard or control plate, as a part of its own, in the place it has on the body (so it can be laid over
  // the top file): its edge, and a hole or opening for everything that comes through it.
  g.plates.forEach((p, i) => {
    const layers = [], paths = [], th = p.thickness;
    const layer = (name, what, note, aci) => { let L = layers.find((q) => q.name === name); if (!L) { L = { name, aci, what, count: 0, depth: th, note }; layers.push(L); } L.count++; return name; };
    paths.push({ layer: layer('PLATE_OUTLINE', `${p.name}, outline`, `cut right through, last; ${both(th)} thick${p.clearsNeck ? '; cut away around the neck' : ''}`, 1), closed: true, verts: S(fitArcs(p.outer, 0.01, true)) });
    for (const o of p.open) paths.push({ layer: layer(`THROUGH_${word(o.what)}`, o.what, 'right through', 3), closed: true, verts: S(fitArcs(o.poly, 0.01, true)) });
    for (const h of p.holes) {
      const c = { x: h.x * k, y: h.y * k, r: (h.d / 2) * k };
      paths.push({ layer: layer(`THROUGH_${word(h.what)}_${sized(h.d, units)}_HOLE`, `${h.what} holes`, `${both(h.d)} across, right through`, 5), closed: true, circle: c, verts: [[-1, 0], [0, -1], [1, 0], [0, 1]].map(([ux, uy]) => ({ x: c.x + ux * c.r, y: c.y + uy * c.r, bulge: QUARTER })) });
    }
    files.push({ side: `plate${i + 1}`, plate: p.name, name: `${p.name}, seen from the front`, layers, paths });
  });
  // Each flush cover over a cavity in the back, with the face that goes inside up, so a magnet's pocket is cut from the
  // same side as everything else: that way round it lies as it does in the body seen from the front.
  g.covers.forEach((m, i) => {
    const layers = [], paths = [], th = m.thickness;
    const layer = (name, what, depth, note, aci) => { let L = layers.find((q) => q.name === name); if (!L) { L = { name, aci, what, count: 0, depth, note }; layers.push(L); } L.count++; return name; };
    const hole = (name, h) => { const c = { x: h.x * k, y: h.y * k, r: (h.d / 2) * k }; paths.push({ layer: name, closed: true, circle: c, verts: [[-1, 0], [0, -1], [1, 0], [0, 1]].map(([ux, uy]) => ({ x: c.x + ux * c.r, y: c.y + uy * c.r, bulge: QUARTER })) }); };
    paths.push({ layer: layer('COVER_OUTLINE', `${m.name}, outline`, th, `cut right through, last; ${both(th)} thick`, 1), closed: true, verts: S(fitArcs(m.outer, 0.01, true)) });
    for (const h of m.holes) hole(layer(`THROUGH_${word(h.what)}_${sized(h.d, units)}_HOLE`, h.what, th, `${both(h.d)} across, right through${h.what === 'Screw' ? '; countersink the other face if your screws need it' : ''}`, 5), h);
    for (const h of m.pockets) hole(layer(`INSIDE_${word(h.what)}_${sized(h.d, units)}_HOLE_${sized(h.depth, units)}_DEEP`, h.what, h.depth, `${both(h.d)} across, cut from this face, the one that goes inside`, 3), h);
    files.push({ side: `cover${i + 1}`, cover: m.name, name: `${m.name}, with the face that goes inside up`, layers, paths });
  });
  return { units, files, unverified: unverifiedNeckKeys(design), box: g.bbox, pocketOverrun };
}

export const cncDXF = (file, units = 'mm') => toDXF({ sheets: [{ paths: file.paths }] }, file.layers, units);

const NECK_WORDS = { nutToHeel: 'nut to end of heel', nutWidth: 'nut width', heelCornerR: 'heel corner radius', screwFromHeelEnd: 'neck screw position', boardPastHeel: 'fretboard overhang' };

export function cncReadme(design, vectors, fileNames) {
  const T = design.body.thickness;
  const lines = [
    `${design.name}`,
    'CNC vectors from the Black Chapel Studios Guitar Designer',
    `Made ${new Date().toISOString().slice(0, 10)}. All files are true size, in ${vectors.units === 'in' ? 'inches' : 'millimeters'}.`,
    '',
    'WHAT THESE ARE',
    'Every pocket and hole as a 2D vector at its finished edge and true position, for pocketing and',
    'drilling toolpaths. No tool or template offsets are built in: let your CAM program allow for the bit.',
    'Each layer is named for what it is and how deep it goes.',
    '',
    'BEFORE YOU CUT WOOD',
    '1. These files have been checked in software only. Nothing has been cut from them. Make a test cut in scrap.',
    vectors.unverified.length
      ? `2. These neck numbers have not been confirmed against a real neck: ${vectors.unverified.map((k) => NECK_WORDS[k] || k).join(', ')}. Measure your neck before cutting the pocket or drilling for its screws.`
      : '2. Check the neck and hardware you will use against the vectors before cutting.',
    '3. Check one known size after you import: the body outline should be the size shown in the designer.',
    '',
    'HOW THEY SIT',
    '  x = 0 is the centerline of the guitar. y = 0 is the scale line (one scale length from the nut).',
    '  The 3D model from the designer uses the same origin, so the two line up.',
    `  Body thickness: ${both(T)}.`,
    `  The body outline's box runs from x = ${both(vectors.box.x0)} to ${both(vectors.box.x1)}`,
    `  and from y = ${both(vectors.box.y0)} to ${both(vectors.box.y1)}.`,
    vectors.pocketOverrun > 0
      ? `  LINING UP WITH THE 3D MODEL: the neck pocket runs ${both(vectors.pocketOverrun)} above the body outline's box, so the vectors' box is that much taller than the model's. Line them up by the body outline, not by centering both.`
      : '  LINING UP WITH THE 3D MODEL: nothing in these files reaches outside the body outline\'s box, which is also the 3D model\'s box. Centering the vectors and the model in your CAM program puts them in register.',
    vectors.files.some((f) => f.side === 'back')
      ? '  The back file is mirrored across the centerline: it shows the back as you see it after turning the body over like the page of a book.'
      : '  Nothing in this design is cut from the back, so there is no back file.',
    ...(vectors.files.some((f) => f.side === 'core') ? ['  The core file is for a semi-hollow body: rout its chambers into the core\'s face first, then glue the top on and', '  cut everything else from the top and back files. It lines up with them.'] : []),
    ...(vectors.files.some((f) => f.side === 'neck') ? ['  The neck file is a separate part: the top face of the neck (the face the fretboard is glued to), x across and', '  y along from the nut line, with the heel toward -y. It carries the truss rod channel, cut from that face before', '  the fretboard goes on. It has its own box and does not line up with the body files. The channel\u2019s sizes are the', '  ones typed into the app: check them against the rod itself before cutting.'] : []),
    ...(vectors.files.some((f) => f.plate) ? ['  Each plate file is a separate part: a pickguard or control plate seen from the front, in the place it has on the', '  body, so it can be laid over the top file. Its screws are not in the body files: drill for them through the plate.'] : []),
    ...(vectors.files.some((f) => f.cover) ? ['  Each cover file is a separate part: the flush cover for a cavity in the back, with the face that goes inside up.', '  Its screw holes match the holes in the ledge. Holes in the ledge are measured from the back face of the body.'] : []),
    ...(vectors.files.some((f) => f.side === 'headstock') ? ['  The headstock file is a separate part: its front face laid flat at its true shape, x across and y along from', '  the nut line. It has its own box and does not line up with the body files. Tuner holes go right through,', '  square to the face.'] : []),
    '',
  ];
  vectors.files.forEach((f, i) => {
    lines.push(`${fileNames[i]}   ${f.name}`);
    for (const L of f.layers) {
      lines.push(`  ${L.name}`);
      const isPocket = L.depth !== null && !/_OUTLINE$/.test(L.name) && !/_THROUGH$|^THROUGH_/.test(L.name);
      lines.push(`      ${[`${L.what}${L.count > 1 ? ' x' + L.count : ''}`, isPocket ? `${both(L.depth)} deep` : '', L.note].filter(Boolean).join(': ').replace(/deep: /, 'deep; ')}`);
    }
    lines.push('');
  });
  lines.push('Black Chapel Studios. blackchapelstudios.com', '');
  return lines.join('\r\n');
}
