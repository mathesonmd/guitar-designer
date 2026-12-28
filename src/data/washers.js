// The cup washers (ferrules, bushings) that take a neck screw's head when there is no neck plate, and the screws. In mm.
const IN = 25.4;
export const WASHERS = {
  stewmac: { label: 'StewMac ferrules, 5/8 in recess', d: (5 / 8) * IN, depth: (3 / 16) * IN, basis: 'published', source: 'stewmacFerrules', note: 'StewMac: “5/8 in-diameter counterbored holes required”, 3/16 in standard depth.' },
  m15: { label: '15 mm washers, 4 mm high', d: 15, depth: 4, basis: 'published', source: 'musiclily15', note: 'Musiclily: 15 mm across, 4 mm high. The recess is the washer’s own size: allow for your finish.' },
  m14: { label: '14 mm washers, 5 mm high', d: 14, depth: 5, basis: 'published', source: 'musiclily14', note: 'Musiclily: 14 mm across, 5 mm high. The recess is the washer’s own size: allow for your finish.' },
  own: { label: 'My own washers', d: 15, depth: 4, basis: 'assumed', source: null, note: 'Starts at a common 15 x 4 mm washer. Measure yours.' },
};
export const WASHERS_START = { on: false, type: 'stewmac', d: WASHERS.stewmac.d, depth: WASHERS.stewmac.depth, len: 0, spots: [{ x: 0, y: 0, extra: 0 }, { x: 0, y: 0, extra: 0 }, { x: 0, y: 0, extra: 0 }, { x: 0, y: 0, extra: 0 }] };

// The contour of the neck heel: starting numbers only (basis: assumed, set by eye against the owner's sketch and photos of
// built guitars). `drop` is its depth at the body's edge and `cut` its curve seen from the side (model/profile.js). Its line
// across the back passes `below` past the bottom of the lower cutaway and at least `reach` in from the end of the body. Each
// end lies a fraction `up` of the way up the horn from the bottom of its cutaway, or `beside` past the neck where there is no
// cutaway. The depth comes in over `taper` from each end. `lobe`: how far the end of the body rounds out under the neck.
export const HEEL_START = { drop: 16, cut: [0.5, 0.05, 0.85, 0.5], below: 22, reach: 55, up: 0.45, beside: 45, taper: 38, lobe: 18 };
// Which screw is which, in the order derive.js makes them.
export const WASHER_PLACES = ['on the bass side toward the bridge', 'on the treble side toward the bridge', 'on the bass side toward the nut', 'on the treble side toward the nut'];

// The flat plate under the neck screws' heads, for a back with no contour at the heel. `margin`: how far it reaches past the
// screws' centers. A 2 x 2.5 in plate on a 1.5 x 2 in pattern reaches 1/4 in all round. `round`: what the back edge's roundover
// comes down to beside it, `taper`: how far it takes to get there, `clear`: how far from the plate the full roundover stays.
export const NECK_PLATE_START = { on: false, margin: IN / 4, corner: IN / 8, thickness: 0.065 * IN, ease: true, round: IN / 16, taper: 30, from: null, to: null };
export const NECK_PLATE_CLEAR = 1;
