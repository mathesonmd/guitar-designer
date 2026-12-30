// How a body is cut on a CNC router: the starting numbers for the cutting plan (src/export/cutplan.js). Lengths in mm.
// They belong to the shop, not to a guitar, so the page remembers them for the next design and they are not saved in it.
//   'shop'    how Black Chapel Studios cuts bodies (the owner's own words, December 2026: 1/2 in upcut bit to rough,
//             1/2 in ball nose to finish, 1/4 in bit for tight corners; 1/2 in dowels on the centerline into the
//             spoilboard, the blank flipped on them; blanks 14 to 15 in wide and 18 to 20 in long)
//   'assumed' no source: a starting value to set for your own machine
// No feed, speed or depth per pass is built in: they come from the bits in the builder's own tool list in Aspire, or are typed in
// for our own G-code (cleanBit). Until they are, no G-code is made.
//   'published' the wood left for the last pass round a wall, and the way that pass runs (woodwebCurves); the spacing of the ball
//             nose's passes (cookbookStepover)
const IN = 25.4;

export const CAM_START = {
  blankW: null, blankL: null, // null: the smallest that does, in half inches, from CAM_BLANK up
  align: 'dowels',      // 'dowels' on the centerline, or 'blocks' at the bottom left corner
  dowel: IN / 2,
  dowelInto: IN / 4,    // how deep the dowels go into the spoilboard
  first: 'top',         // the side cut first
  rough: IN / 2, finish: IN / 2, small: IN / 4,
  outline: 'second',    // the outline: all of it from the second side, or half from each ('both')
  tabs: 4, tabLen: 12, tabThick: 3,
  past: 0.5,            // how far a cut that goes right through runs past the far face
  leave: 0.5,           // wood the roughing pass leaves for the ball nose
  safe: 10,             // how high the bit travels between cuts
  zero: 'top',          // where Z is zero: the 'top' of the blank or the machine 'bed'
  // our own G-code
  how: 'gcode',         // 'gcode', or 'aspire' for the add-on
  passes: 'auto',       // the ball nose's passes: 'auto' (along the slope, or round the edge), 'grain' or 'edge'
  oneWay: false,        // every finishing pass cut in the same direction
  finishStep: null,     // between finishing passes; null: a tenth of the ball nose
  skin: 0.45,           // wood left on walls for a last light pass (0.015 to 0.02 in)
  wall: 'conventional', // the way round that pass runs: 'conventional' or 'climb'
  clearStep: 0.45,      // between clearing passes, as a part of the bit's diameter
  slope: 0.05,          // how steeply the bit goes down into solid wood (about 3 degrees)
  changer: true, lengths: true, control: 'other', // 'centroid' (CNC12) or 'other': src/cam/gcode.js says what differs
  centroidLengths: false, // G43 for a Centroid control: a setting of its own, off, as in a file the owner's router has cut
  ext: 'nc', bits: {},
};
export const CAM_BLANK = { w: 14 * IN, l: 18 * IN, step: IN / 2, most: 60 * IN };
// Solid wood kept between a dowel, or the edge of the blank, and the path of the outline's bit; and outside a dowel. (assumed)
export const CAM_KEEP = 2, CAM_WALL = 4;
export const CAM_BASIS = { blankW: 'shop', blankL: 'shop', align: 'shop', dowel: 'shop', rough: 'shop', finish: 'shop', small: 'shop', dowelInto: 'assumed', first: 'assumed', outline: 'assumed', tabs: 'assumed', tabLen: 'assumed', tabThick: 'assumed', past: 'assumed', leave: 'assumed', safe: 'assumed', zero: 'assumed', finishStep: 'published', skin: 'published', wall: 'published', passes: 'assumed', clearStep: 'assumed', slope: 'assumed' };
export const CAM_SOURCE = 'shopCnc';
export const CAM_LIMITS = { blankW: [150, 1000], blankL: [200, 1600], dowel: [3, 30], dowelInto: [2, 40], rough: [3, 25], finish: [2, 25], small: [1, 13], tabs: [0, 12], tabLen: [3, 60], tabThick: [0.5, 15], past: [0, 3], leave: [0, 3], safe: [2, 60], finishStep: [0.05, 6], skin: [0, 2], clearStep: [0.1, 0.5], slope: [0.01, 0.2] };

export const CAM_LABELS = {
  blankW: 'Blank width', blankL: 'Blank length', dowel: 'Dowel diameter', dowelInto: 'Dowel depth in the spoilboard',
  rough: 'Roughing bit, flat end', finish: 'Finishing bit, ball nose', small: 'Bit for tight corners, flat end',
  tabs: 'Number of tabs', tabLen: 'Tab length', tabThick: 'Tab thickness', past: 'How far through cuts go past the wood', leave: 'Wood left for the finishing bit', safe: 'Height between cuts',
  finishStep: 'Between finishing passes', skin: 'Wood left on walls for the last pass',
};
// A bit's own numbers, typed in by the builder: tool number, speed, feeds (mm a minute), depth per pass and cutting length.
export const BIT_LIMITS = { n: [1, 999], rpm: [100, 60000], feed: [10, 30000], plunge: [10, 15000], pass: [0.1, 80], flute: [2, 150] };
export const cleanBit = (raw) => Object.fromEntries(Object.keys(BIT_LIMITS).map((k) => { const v = raw ? Number(raw[k]) : 0; return [k, Number.isFinite(v) && v > 0 ? Math.max(BIT_LIMITS[k][0], Math.min(BIT_LIMITS[k][1], v)) : 0]; }));

// Any settings, however old or odd, made whole.
export function cleanCam(raw) {
  const s = { ...CAM_START };
  for (const k of Object.keys(CAM_LIMITS)) { const v = raw && Number(raw[k]); if (raw && raw[k] !== null && raw[k] !== '' && Number.isFinite(v)) s[k] = Math.max(CAM_LIMITS[k][0], Math.min(CAM_LIMITS[k][1], v)); }
  s.tabs = Math.round(s.tabs);
  const pick = (k, list) => { if (raw && list.includes(raw[k])) s[k] = raw[k]; };
  pick('align', ['dowels', 'blocks']); pick('first', ['top', 'back']); pick('outline', ['second', 'both']); pick('zero', ['top', 'bed']); pick('how', ['gcode', 'aspire']); pick('passes', ['auto', 'grain', 'edge']); pick('wall', ['conventional', 'climb']); pick('ext', ['nc', 'tap', 'gcode', 'ngc', 'txt', 'cnc']); pick('oneWay', [true, false]); pick('changer', [true, false]); pick('control', ['other', 'centroid']); pick('lengths', [true, false]); pick('centroidLengths', [true, false]);
  s.bits = Object.fromEntries(Object.entries((raw && raw.bits) || {}).filter(([k]) => /^(rough|finish|small|drill-[\d.]+)$/.test(k)).map(([k, v]) => [k, cleanBit(v)]));
  return s;
}
