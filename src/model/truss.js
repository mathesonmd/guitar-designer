import { headlessStub } from './headless.js';
import { filletPoly } from '../core/poly.js';
import { NUT_THICKNESS_START } from '../data/neckprofiles.js';

// The truss rod channel: a straight slot with a flat bottom down the middle of the neck's top face, cut
// before the fretboard is glued on, for a two-way rod. With it, an optional wider pocket at the end where
// the rod is adjusted (the headstock end or the heel end).
//
// No size is built in (the owner's Fretboard Designer has no truss rod, and rods differ by maker): every
// number starts at 0, which means "not entered", and nothing is drawn or saved for the channel until its
// width, depth and length are in. The same rule as hole depths for bridge hardware.
//   on            whether the neck has a channel
//   adjust        'head' or 'heel': the end the rod is adjusted from
//   width, depth  the channel, across and down from the neck's top face (the face the fretboard is glued to)
//   length        the channel's length
//   fromNut       from the nut line to the channel's end nearest the headstock (0 = it starts at the nut line)
//   accessWidth, accessLength, accessDepth   the pocket for the adjuster. All 0 = no pocket.
//                 At the heel it carries on `accessLength` from the channel's end toward the end of the heel.
//                 At the headstock it runs from the channel's end to `accessLength` past the end of the
//                 fretboard past the nut (the back of the nut, or the end of its shelf: see nutSpace). So `accessLength` is the length of pocket left open on the headstock.
//   accessR       the radius of the pocket's corners, seen from above (0 = square)
//   ends          'square' or 'round': the channel's ends (round = half its width, as a bit that wide leaves them)
//   adjKind       'none', 'barrel' (a round nut turned with a key along the rod) or 'wheel' (a spoke wheel turned
//                 from the side). The adjuster itself is never cut: it is drawn so the pocket can be fitted to it.
//   adjDia, adjLen   its diameter, and its length along the neck (for a wheel, its thickness)
//   adjAt         from the channel's end to the near face of the adjuster (0 = right at the channel's end)
//   adjDeep       from the neck's top face down to the adjuster's middle (0 = not entered: the middle of the channel)
export const TRUSS_START = { on: false, adjust: 'head', width: 0, depth: 0, length: 0, fromNut: 0, accessWidth: 0, accessLength: 0, accessDepth: 0, accessR: 0, ends: 'square', adjKind: 'none', adjDia: 0, adjLen: 0, adjAt: 0, adjDeep: 0 };
export const TRUSS_LABELS = { width: 'channel width', depth: 'channel depth', length: 'channel length' };

const num = (v) => (typeof v === 'number' && Number.isFinite(v) && v > 0 ? v : 0);
export function cleanTruss(raw) {
  const r = raw && typeof raw === 'object' ? raw : {};
  return {
    on: !!r.on, adjust: r.adjust === 'heel' ? 'heel' : 'head',
    width: num(r.width), depth: num(r.depth), length: num(r.length), fromNut: num(r.fromNut),
    accessWidth: num(r.accessWidth), accessLength: num(r.accessLength), accessDepth: num(r.accessDepth),
    accessR: num(r.accessR), ends: r.ends === 'round' ? 'round' : 'square',
    adjKind: ['barrel', 'wheel'].includes(r.adjKind) ? r.adjKind : 'none', adjDia: num(r.adjDia), adjLen: num(r.adjLen),
    adjAt: typeof r.adjAt === 'number' && Number.isFinite(r.adjAt) ? r.adjAt : 0, adjDeep: num(r.adjDeep),
  };
}

const rect = (half, ya, yb) => [{ x: -half, y: Math.min(ya, yb) }, { x: half, y: Math.min(ya, yb) }, { x: half, y: Math.max(ya, yb) }, { x: -half, y: Math.max(ya, yb) }];

// How high the back of the neck is at a place seen from above (x across, y along): the same cross-sections the 3D
// picture and the CAD solid are built from, so wood left under a pocket is measured to the real carved back.
export function backUnder(neck) {
  const hd = neck.head, rings = hd ? [...hd.sections.slice(1).reverse(), ...neck.sections] : neck.sections;
  const across = (ring, x) => {
    const P = ring.p3; let i = 1; while (i < P.length - 1 && P[i][0] < x) i++;
    const a = P[i - 1], b = P[i], t = Math.max(0, Math.min(1, (x - a[0]) / (b[0] - a[0] || 1)));
    return { y: a[1] + (b[1] - a[1]) * t, z: a[2] + (b[2] - a[2]) * t };
  };
  return (x, y) => {
    if (y <= neck.shaftEnd) return neck.heelBottom;
    let lo = 0, hi = rings.length - 1; // from the headstock down to the heel
    if (y >= across(rings[0], x).y) return hd ? hd.faceZ(y) - hd.thick / hd.cos : across(rings[0], x).z;
    while (hi - lo > 1) { const m = (lo + hi) >> 1; if (across(rings[m], x).y > y) lo = m; else hi = m; }
    const a = across(rings[lo], x), b = across(rings[hi], x);
    return a.z + (b.z - a.z) * Math.max(0, Math.min(1, (a.y - y) / (a.y - b.y || 1)));
  };
}

// Returns null when the channel is switched off. Otherwise, in the design's own coordinates (y = 0 at the
// scale line, the nut at g.nutY):
//   { ready, missing, adjust, width, depth, length, yHead, yHeel, channel, access, under, beside, screws, ... }
// `ready` is false, and there are no shapes, until width, depth and length have been entered.
export function buildTruss(design, g) {
  const t = cleanTruss(design.neck.truss);
  if (!t.on) return null;
  const missing = ['width', 'depth', 'length'].filter((k) => !(t[k] > 0));
  if (missing.length) return { ready: false, missing, adjust: t.adjust };
  const yHead = g.nutY - t.fromNut, yHeel = yHead - t.length;
  // the adjuster's pocket: all three of its sizes, or none
  const accessSizes = ['accessWidth', 'accessLength', 'accessDepth'].filter((k) => t[k] > 0);
  let access = null;
  if (accessSizes.length === 3) {
    const boardEnd = g.nutY + nutSpace(design.neck.nut).boardPast;
    const a = t.adjust === 'heel' ? yHeel : yHead, b = t.adjust === 'heel' ? yHeel - t.accessLength : boardEnd + t.accessLength;
    const r = Math.min(t.accessR, t.accessWidth / 2, Math.abs(b - a) / 2);
    access = { poly: r > 0 ? filletPoly(rect(t.accessWidth / 2, a, b), r, 0.005) : rect(t.accessWidth / 2, a, b), r, width: t.accessWidth, length: t.accessLength, depth: t.accessDepth, y0: Math.min(a, b), y1: Math.max(a, b), ...(t.adjust === 'heel' ? {} : { boardEnd, pastNut: boardEnd - g.nutY, underBoard: boardEnd - yHead }) };
  }
  // The channel. Where the pocket meets it, its end stays square and carries on past the pocket's rounded
  // corners, so no sliver of wood is left standing between the two.
  const atHead = t.adjust !== 'heel', into = access ? access.r : 0, round = t.ends === 'round' ? t.width / 2 : 0;
  const cy0 = yHeel - (access && !atHead ? into : 0), cy1 = yHead + (access && atHead ? into : 0);
  const rHeel = access && !atHead ? 0 : round, rHead = access && atHead ? 0 : round;
  const channel = round > 0 ? filletPoly(rect(t.width / 2, cy0, cy1), [rHeel, rHeel, rHead, rHead], 0.005) : rect(t.width / 2, cy0, cy1);
  const adjuster = buildAdjuster(t, { yHead, yHeel, access, g });
  // wood left under the channel: the neck's depth on the centerline (the fretboard is not part of it), less
  // the channel's depth, at its thinnest place between the nut and the end of the heel
  let under = null;
  const neck = g.neck;
  if (neck) {
    const from = Math.max(yHeel, g.heelY), to = Math.min(yHead, g.nutY), steps = Math.max(1, Math.ceil((to - from) / 2));
    for (let i = 0; i <= steps && to > from; i++) {
      const y = from + ((to - from) * i) / steps, left = neck.at(y).depth - t.depth;
      if (!under || left < under.t) under = { t: left, y, fromNut: g.nutY - y };
    }
  }
  // wood left beside it, at the narrowest place the channel reaches (the neck is narrowest toward the nut)
  const beside = g.neckHalf(Math.min(yHead, g.nutY)) - t.width / 2;
  // neck screws come up into the heel from the back: one is in the way only if it lies under the channel or pocket
  const screws = (g.holes || []).filter((h) => h.kind === 'neckscrew').filter((h) => {
    const hit = (half, y0, y1) => Math.abs(h.x) - h.d / 2 < half && h.y + h.d / 2 > y0 && h.y - h.d / 2 < y1;
    return hit(t.width / 2, yHeel, yHead) || (access && hit(access.width / 2, access.y0, access.y1));
  }).length;
  let thin;
  return {
    ready: true, missing: [], adjust: t.adjust, width: t.width, depth: t.depth, length: t.length, fromNut: t.fromNut,
    ends: t.ends, yHead, yHeel, channel, access, adjuster, adjPartly: t.adjKind !== 'none' && !adjuster, accessPartly: accessSizes.length > 0 && accessSizes.length < 3,
    under, beside, screws,
    // the thinnest wood under the adjuster's pocket, on the neck and on the headstock (worked out only when asked for)
    get pocketUnder() {
      if (!access || !g.neck) return null;
      if (thin === undefined) {
        const back = backUnder(g.neck), hd = g.neck.head, floor = g.neck.top - access.depth, half = access.width / 2, end = g.neck.headY + (hd ? hd.length * hd.cos : 0);
        thin = null;
        for (let y = Math.max(access.y0, g.heelY); y <= Math.min(access.y1, end) + 1e-9; y += 0.5) {
          const face = hd ? hd.faceZ(y) : g.neck.top;
          for (const x of [-half, -half / 2, 0, half / 2, half]) { const left = Math.min(floor, face) - back(x, y); if (!thin || left < thin.t) thin = { t: left, x, y, fromNut: g.nutY - y }; }
        }
      }
      return thin;
    },
    pastHeel: g.heelY - yHeel,                                   // > 0: the channel runs out of the end of the heel
    accessShort: access && t.adjust === 'heel' ? access.y0 - g.heelY : 0, // > 0: the pocket stops short of the end of the heel
  };
}

// The adjuster as a part, in the channel and pocket: where it sits and the air around it. null until its kind,
// diameter and length are in.
//   y0, y1     its two ends along the neck        c   its middle's depth below the neck's top face
//   side       air on each side of it             below, above   under it, and over it up to the neck's top face
//              (`above` below 0: it stands proud of the face the fretboard is glued to)
//   loose      length of it that lies outside both the channel and the pocket: it is in solid wood there
//   beyond     from its far face to the far end of the pocket: room for the key, or to turn a wheel
//   tool       headstock end only: { straight, out, tip }. A key held along the rod leaves the wood `out` past the nut
//              line, where the headstock's face drops below the adjuster's middle. `straight`: the pocket runs at least that
//              far, so the key goes in along the rod. Otherwise the key has to tip up by at least `tip` degrees.
function buildAdjuster(t, { yHead, yHeel, access, g }) {
  if (t.adjKind === 'none' || !(t.adjDia > 0) || !(t.adjLen > 0)) return null;
  const dir = t.adjust === 'heel' ? -1 : 1, near = (dir > 0 ? yHead : yHeel) + dir * t.adjAt, far = near + dir * t.adjLen;
  const y0 = Math.min(near, far), y1 = Math.max(near, far), r = t.adjDia / 2, c = t.adjDeep > 0 ? t.adjDeep : t.depth / 2;
  const cover = (a, b) => Math.max(0, Math.min(y1, b) - Math.max(y0, a));
  const inPocket = access ? cover(access.y0, access.y1) : 0, inChannel = cover(yHeel, yHead);
  const rooms = [];
  if (inPocket > 1e-6) rooms.push({ width: access.width, depth: access.depth, of: 'pocket' });
  if (inChannel > 1e-6) rooms.push({ width: t.width, depth: t.depth, of: 'channel' });
  const least = (f) => rooms.reduce((m, q) => (!m || f(q) < m.v ? { v: f(q), of: q.of } : m), null);
  const side = least((q) => (q.width - t.adjDia) / 2), below = least((q) => q.depth - (c + r));
  let tool = null;
  const hd = g.neck && g.neck.head;
  if (hd && dir > 0 && t.adjKind === 'barrel') {
    const end = access ? access.y1 : yHead, faceAt = (y) => hd.faceZ(y) - g.neck.top;
    let out = null; for (let y = y1; y <= g.neck.headY + hd.length * hd.cos; y += 0.25) if (faceAt(y) <= -c) { out = y; break; }
    const run = end - y1;
    tool = { straight: out !== null && end >= out - 0.25, out: out === null ? null : out - g.nutY, tip: run > 0.01 ? Math.max(0, (Math.atan2(faceAt(end) + c, run) * 180) / Math.PI) : 90 };
  }
  return {
    kind: t.adjKind, dia: t.adjDia, len: t.adjLen, r, c, y0, y1, dir, ownDepth: t.adjDeep > 0,
    poly: rect(r, y0, y1), side, below, above: c - r, loose: Math.max(0, t.adjLen - inPocket - inChannel),
    beyond: access ? (dir > 0 ? access.y1 - y1 : y0 - access.y0) : 0, tool,
  };
}

// The nut, as the owner's Fretboard Designer makes it: cut in the fretboard, its front face on the nut
// line (or `gap` behind a zero fret), `thickness` measured along the neck toward the headstock. `boardPast`
// is how far the fretboard itself runs past the nut line: to the back of the nut ('flush'), or further
// ('shelf'). The numbers come from the fretboard, or are typed. Until then (thickness 0) the nut still needs a
// place to sit, so `nutSpace` allows the Fretboard Designer's own starting thickness for it, marked `assumed`.
export const NUT_START = { thickness: 0, gap: 0, boardPast: 0, mount: 'flush', zeroFret: false };
export function cleanNut(raw) {
  const r = raw && typeof raw === 'object' ? raw : {};
  const thickness = num(r.thickness), gap = num(r.gap);
  return { thickness, gap, boardPast: Math.max(num(r.boardPast), thickness > 0 ? gap + thickness : 0), mount: r.mount === 'shelf' ? 'shelf' : 'flush', zeroFret: !!r.zeroFret };
}
// What a Fretboard Designer build file says about the nut, in millimeters (k = millimeters per file unit).
export function nutFromFretboardFile(params, k) {
  const p = params || {}, thickness = num(p.nutThickness) * k;
  if (!(thickness > 0)) return { ...NUT_START };
  const zeroFret = !!p.zeroFret, gap = zeroFret ? num(p.nutZeroGap) * k : 0, shelf = p.nutMount === 'shelf';
  return cleanNut({ thickness, gap, zeroFret, mount: shelf ? 'shelf' : 'flush', boardPast: shelf ? num(p.spaceBeforeNut) * k : gap + thickness });
}
export function nutSpace(raw) {
  const n = cleanNut(raw);
  return n.thickness > 0 ? { ...n, assumed: false } : { ...cleanNut({ thickness: NUT_THICKNESS_START }), assumed: true };
}
// How far past the nut line the neck's top stays level, before the headstock begins: to the end of the fretboard,
// and on by as much as the design asks for.
export function levelPast(nk) {
  const more = nk.head && nk.head.on ? num(nk.head.levelMore) : 0;
  return Math.min(120, nutSpace(nk.nut).boardPast + Math.min(80, more) + headlessStub(nk));
}
// The nut on the drawing. The nut and the end of the fretboard follow the fretboard's edges carried on past the
// nut line, as the Fretboard Designer draws them.
export function buildNut(design, g) {
  const n = nutSpace(design.neck.nut);
  const front = g.nutY + n.gap, back = front + n.thickness, end = g.nutY + n.boardPast;
  const at = (y) => g.neckHalf(y);
  return {
    ...n, front, back, boardEnd: end,
    poly: [{ x: -at(front), y: front }, { x: at(front), y: front }, { x: at(back), y: back }, { x: -at(back), y: back }],
    // the fretboard past the nut line, to its end
    board: [{ x: -at(g.nutY), y: g.nutY }, { x: at(g.nutY), y: g.nutY }, { x: at(end), y: end }, { x: -at(end), y: end }],
  };
}
