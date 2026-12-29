// Semi-hollow bodies: the numbers a new one starts with.
//
// The owner, 28 December 2026: "We need to make the option to create semi-hollow builds with flat or carved tops and F-holes, both
// traditional shaped and custom."
const IN = 25.4;

export const HOLLOW_START = {
  top: 0.25 * IN,  // the wood left over the chambers, at its thinnest
  back: 0.25 * IN, // the wood left under them
  rim: 14,         // the wall left round the edge
  block: 100,      // the solid wood down the middle, across
  wood: 8,         // the wood left round each rout and screw
  r: 0.25 * IN,    // the tightest inside corner
};
export const HOLLOW_BASIS = {
  top: { basis: 'published', src: ['lfHollow'], note: 'A builder’s chambered T-style with a 1/4 in top glued on. Archtops are thinner: about 5 to 6 mm on drawings of a 1960s thin-line' },
  back: { basis: 'published', src: ['mimfThin'], note: 'A builder’s account of a thin-line T-style: the back left about 1/4 in thick' },
  rim: { basis: 'assumed', src: [], note: 'No published figure was found' },
  block: { basis: 'assumed', src: [], note: 'Wide enough for the usual bridges and pickups. No published figure was found' },
  wood: { basis: 'assumed', src: [], note: 'By judgment' },
  r: { basis: 'assumed', src: [], note: 'What a 1/2 in bit leaves' },
  fhole: { basis: 'assumed', src: [], note: 'An original shape drawn for this app, 130 mm long to start. No published length was found' },
};
export const HOLLOW_LEAST = { top: 2, over: 3, deep: 5, piece: 1500 };
export const FHOLE_START = { length: 130 };
// Drawn for this app in the manner of the shapes the owner sent on 28 December 2026 (two pictures of F-holes): model/fholeshapes.js.
export const FHOLE_SHAPES = {
  f: 'Traditional F', violin: 'Violin F', plain: 'Plain S, no points', cross: 'F with a thin cross stroke', ball: 'F with a cross stroke and round ends', bold: 'Bold F with points',
  sweep: 'Sweeping F, wide', slim: 'Sweeping F, slim', cat: 'Cat’s eye', crescent: 'Crescent', drop: 'Teardrop', slot: 'Rounded slot', free: 'Drawn with points',
};
export const FHOLE_KINDS = Object.keys(FHOLE_SHAPES).filter((k) => k !== 'free');
// the shapes that lean out at the bottom, as an F does on an archtop
export const FHOLE_LEAN = { f: 8, violin: 4, sweep: 4, slim: 4 };
