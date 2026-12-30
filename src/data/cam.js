// How a body is cut on a CNC router: the starting numbers for the cutting plan (src/export/cutplan.js). Lengths in mm.
// They belong to the shop, not to a guitar, so the page remembers them for the next design and they are not saved in it.
//   'shop'    how Black Chapel Studios cuts bodies (the owner's own words, December 2026: 1/2 in upcut bit to rough,
//             1/2 in ball nose to finish, 1/4 in bit for tight corners; 1/2 in dowels on the centerline into the
//             spoilboard, the blank flipped on them; blanks 14 to 15 in wide and 18 to 20 in long)
//   'assumed' no source: a starting value to set for your own machine
// No feed, speed or depth per pass is here, or anywhere in the app: those come from the bits in the builder's own
// tool list in Aspire.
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
};
export const CAM_BLANK = { w: 14 * IN, l: 18 * IN, step: IN / 2, most: 60 * IN };
// Solid wood kept between a dowel, or the edge of the blank, and the path of the outline's bit; and outside a dowel. (assumed)
export const CAM_KEEP = 2, CAM_WALL = 4;
export const CAM_BASIS = { blankW: 'shop', blankL: 'shop', align: 'shop', dowel: 'shop', rough: 'shop', finish: 'shop', small: 'shop', dowelInto: 'assumed', first: 'assumed', outline: 'assumed', tabs: 'assumed', tabLen: 'assumed', tabThick: 'assumed', past: 'assumed', leave: 'assumed', safe: 'assumed', zero: 'assumed' };
export const CAM_SOURCE = 'shopCnc';
export const CAM_LIMITS = { blankW: [150, 1000], blankL: [200, 1600], dowel: [3, 30], dowelInto: [2, 40], rough: [3, 25], finish: [2, 25], small: [1, 13], tabs: [0, 12], tabLen: [3, 60], tabThick: [0.5, 15], past: [0, 3], leave: [0, 3], safe: [2, 60] };

export const CAM_LABELS = {
  blankW: 'Blank width', blankL: 'Blank length', dowel: 'Dowel diameter', dowelInto: 'Dowel depth in the spoilboard',
  rough: 'Roughing bit, flat end', finish: 'Finishing bit, ball nose', small: 'Bit for tight corners, flat end',
  tabs: 'Number of tabs', tabLen: 'Tab length', tabThick: 'Tab thickness', past: 'How far through cuts go past the wood', leave: 'Wood left for the finishing bit', safe: 'Height between cuts',
};

// Any settings, however old or odd, made whole.
export function cleanCam(raw) {
  const s = { ...CAM_START };
  for (const k of Object.keys(CAM_LIMITS)) { const v = raw && Number(raw[k]); if (raw && raw[k] !== null && raw[k] !== '' && Number.isFinite(v)) s[k] = Math.max(CAM_LIMITS[k][0], Math.min(CAM_LIMITS[k][1], v)); }
  s.tabs = Math.round(s.tabs);
  const pick = (k, list) => { if (raw && list.includes(raw[k])) s[k] = raw[k]; };
  pick('align', ['dowels', 'blocks']); pick('first', ['top', 'back']); pick('outline', ['second', 'both']); pick('zero', ['top', 'bed']);
  return s;
}
