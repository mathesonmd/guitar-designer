// The cup washers (ferrules, bushings) that take a neck screw's head when there is no neck plate, and the screws. In mm.
const IN = 25.4;
export const WASHERS = {
  stewmac: { label: 'StewMac ferrules, 5/8 in recess', d: (5 / 8) * IN, depth: (3 / 16) * IN, basis: 'published', source: 'stewmacFerrules', note: 'StewMac: “5/8 in-diameter counterbored holes required”, 3/16 in standard depth.' },
  m15: { label: '15 mm washers, 4 mm high', d: 15, depth: 4, basis: 'published', source: 'musiclily15', note: 'Musiclily: 15 mm across, 4 mm high. The recess is the washer’s own size: allow for your finish.' },
  m14: { label: '14 mm washers, 5 mm high', d: 14, depth: 5, basis: 'published', source: 'musiclily14', note: 'Musiclily: 14 mm across, 5 mm high. The recess is the washer’s own size: allow for your finish.' },
  own: { label: 'My own washers', d: 15, depth: 4, basis: 'assumed', source: null, note: 'Starts at a common 15 x 4 mm washer. Measure yours.' },
};
export const WASHERS_START = { on: false, type: 'stewmac', d: WASHERS.stewmac.d, depth: WASHERS.stewmac.depth, len: 0, spots: [{ x: 0, y: 0, extra: 0 }, { x: 0, y: 0, extra: 0 }, { x: 0, y: 0, extra: 0 }, { x: 0, y: 0, extra: 0 }] };

// The contour of the neck heel: starting numbers only (basis: assumed). `drop` is its depth at the edge of the body,
// `reach` how far its line starts from the end of the body, measured toward the bridge.
export const HEEL_START = { drop: 12, roll: 0.6, reach: 58 };
// Which screw is which, in the order derive.js makes them.
export const WASHER_PLACES = ['on the bass side toward the bridge', 'on the treble side toward the bridge', 'on the bass side toward the nut', 'on the treble side toward the nut'];
// The shaped end of the heel, seen from the back (basis: assumed, set by eye against photos of built guitars). `wider`: how
// much wider than the neck it is on each side, `past`: how far its end reaches past the middle of the screws nearest the nut,
// `back`: how far it may stop short of the body's own end, `run`: how far along each cutaway from the neck it runs out into
// the body's edge.
export const HEEL_END_START = { wider: 4, past: 26, back: 3, run: 42 };
// The shapes the neck heel can start from (basis: assumed, by eye from the same photos). For each: how wide and how deep the
// carve is in the cutaways, how much of the cutaway's edge it covers, and at the middle of the heel how far its line starts
// behind the front screws and how deep it goes there. `keep`: wood left under the pocket when the carve runs beneath it.
export const HEEL_SHAPES = {
  scoop: { width: 40, drop: 22, reach: 0.85 },
  both: { width: 34, drop: 20, reach: 0.72, nose: 19, noseDrop: 9 },
  deep: { width: 46, drop: 26, reach: 0.85, nose: 19, noseDrop: 9 },
  keep: 6, noCutaway: 34,
};
