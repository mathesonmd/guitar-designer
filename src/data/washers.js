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
