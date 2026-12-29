// Neck back profiles: how thick the neck is, fretboard included, at the 1st and 12th frets. Lengths in mm.
// The thicknesses are Warmoth's published figures. Warmoth publishes no numbers for the shape of the
// curve itself (how full the shoulders are), so that is a separate setting with no source: see
// NECK_SHAPE_START.
const IN = 25.4;
export const NECK_PROFILES = {
  standardThin: { label: 'Standard Thin', t1: 0.8 * IN, t12: 0.85 * IN, note: 'Warmoth: 0.800 in at the 1st fret, 0.850 in at the 12th. Similar to a modern American Standard Strat or Tele.' },
  roundback59: { label: '’59 Roundback', t1: 0.86 * IN, t12: 0.96 * IN, note: 'Warmoth: 0.860 in at the 1st fret, 0.960 in at the 12th. Based on early Les Paul neck dimensions.' },
  wizard: { label: 'Wizard', t1: 0.75 * IN, t12: 0.82 * IN, note: 'Warmoth: 0.750 in at the 1st fret, 0.820 in at the 12th. A thin, flat shape.' },
  fatback: { label: 'Fatback', t1: 0.965 * IN, t12: 0.965 * IN, note: 'Warmoth: 0.965 in at both frets, with no taper. Their thickest, roundest profile.' },
  boatneck: { label: 'Boatneck', t1: 0.965 * IN, t12: 0.965 * IN, note: 'Warmoth: 0.965 in at both frets. Smaller shoulders than the Fatback.' },
  bassStandard: { label: 'Bass, standard', bass: true, t1: 0.872 * IN, t12: 0.975 * IN, note: 'Warmoth, four-string bass: 0.872 in at the 1st fret, 0.975 in at the 12th.' },
  bassSlim: { label: 'Bass, slim taper', bass: true, t1: 0.79 * IN, t12: 0.92 * IN, note: 'Warmoth, four-string bass: 0.790 in at the 1st fret, 0.920 in at the 12th.' },
  bassFive: { label: 'Bass, five strings', bass: true, t1: 0.865 * IN, t12: 0.975 * IN, note: 'Warmoth, Deluxe 5: 0.865 in at the 1st fret, 0.975 in at the 12th.' },
  bassShort: { label: 'Bass, short scale', bass: true, t1: 0.82 * IN, t12: 0.96 * IN, note: 'Warmoth, short scale: 0.820 in at the 1st fret, 0.960 in at the 12th.' },
  bassWide: { label: 'Bass, six strings', bass: true, t1: 0.875 * IN, t12: 0.975 * IN, note: 'Warmoth, Gecko: 0.875 in at the 1st fret, 0.975 in at the 12th.' },
};
export const NECK_PROFILE_BASIS = ['published', ['warmothNeckProfiles', 'warmothBassProfiles']];

// Starting values with no published source (basis: assumed). Measure a neck you like and set these.
//   board    thickness of the fretboard at its center, which the back carve does not include
//   fullness how full the shoulders are: 2 is a half ellipse; higher is fuller, lower is slimmer
//   blend    length over which the round back turns into the square heel
export const NECK_SHAPE_START = { board: 0.25 * IN, fullness: 2, blend: 45 };

// An angled headstock: starting values with no published source (basis: assumed).
//   angle         how far the headstock tilts back from the line of the neck, in degrees
//   thickness     how thick the headstock is
//   voluteHeight  how far the volute (the swell on the back, under the nut) stands out from the neck's back
//   voluteLength  how far the volute reaches from the nut toward the heel
//   voluteAhead   how far it reaches from the nut toward the headstock (often shorter, so that side is steeper)
//   voluteWidth   the share of the neck's width over which the volute still stands at least half its height
//   voluteStyle   'ridge' (the U-shaped ridge below), 'smooth' (rounded over the top), 'peak' (comes to a point under the nut) or 'tongue' (the flat of
//                 the headstock's back carried down the neck to a tip, with a crisp edge)
//   tongueTip     'round' or 'point': the shape of the tongue's tip
//   tongueCove    the width of the hollow that runs from the tongue's edge out into the neck's round back
//   side          the side view of the back when it is drawn: { on, points: [{ s, out, k }] } (see sideLine in
//                 model/neck.js); off, the volute's numbers above are used
//   tongueLine    the tongue's outline when it is drawn: { on, points: [{ s, w, k }] } (see tongueOutline in model/neck.js)
//   kind          'angled' (tilted back from where it begins) or 'flat' (level with the neck, its face stepped down)
//   drop          flat only: how far the headstock's face is below the neck's top (the face the fretboard is glued to)
//   scoop         flat only: the length over which the face curves down to that level
//   tuners        the tuner holes (see TUNER_START)
//   shape         which starting shape the outline came from (data/headstocks.js)
//   levelMore     how much farther than the fretboard's end the neck's top stays level before the headstock begins.
//                 Everything here that is measured along the headstock is measured from where it begins.
//   transition    the length past there over which the neck's round back becomes the headstock's flat one
//   ridge         the ridge volute (see ridgeSurface in model/neck.js): the ridge is a U across the back, its bottom
//                 under the nut and its arms running out at the headstock's sides. points: its stations, from the
//                 centerline (a: 0) to the edge (a: 1); treble: the treble side's own when `apart` is on
// The ridge's starting numbers are assumed: read by eye off the proportions of the owner's sketch of 23 December 2026
// (the peak under the nut, the ramp and the cove each about as long as the neck is thick), which has no figures on it.
export const RIDGE_START = {
  points: [{ a: 0, s: 0, out: 5, ramp: 18, cove: 20 }, { a: 0.4, s: 1.6, out: 4.5, ramp: 17, cove: 20 }, { a: 0.75, s: 7, out: 2.8, ramp: 15, cove: 18 }, { a: 1, s: 18, out: 0, ramp: 14, cove: 14 }],
  apart: false, treble: null, rampCurve: 1.4, coveCurve: 2, round: 0.5,
};
// Tuner holes: starting values with no published source (basis: assumed). Tuner makers publish the hole
// their tuners need and the post's size; set `hole` and `post` to those. The holes of a row lie on a straight line.
//   layout   'none', '3+3' (three a side, mirrored) or '6' (six in a line on one side)
//   side     for six in a line: 'bass' or 'treble'
//   hole     the hole's diameter
//   first    the first hole's distance from where the headstock begins, along its face
//   pitch    the distance from one hole to the next, along the headstock
//   align    whether each post lines up with its string (see model/tuners.js). Six in a line starts lined up
//            unless this is false; three a side only when it is true.
//   post     the post's diameter: the string runs to its side, so it sets how far the hole sits from the string's line
//   inFirst  not lined up: the first hole's distance from the centerline
//   inLast   not lined up: the last hole's distance from the centerline
//   edge     from the posts' centers to the headstock's edge, for the outline the app draws to suit six in a line
export const TUNER_START = { layout: 'none', side: 'bass', hole: 10, first: 38, pitch: 40, inFirst: 24, inLast: 30, post: 6.35, edge: 13 };
// what the four position numbers start at when a layout is chosen
export const TUNER_LAYOUTS = { '3+3': { first: 38, pitch: 40, inFirst: 24, inLast: 30 }, 6: { first: 32, pitch: 25, inFirst: 8, inLast: 26 } };

// The nut's thickness along the neck while none has been given: the neck needs room for it before the headstock
// begins. It is the Fretboard Designer's own starting value, 1/8 in (basis: assumed, source: fretboardDesigner).
export const NUT_THICKNESS_START = 3.175;
export const HEADSTOCK_START = { levelMore: 0, angle: 14, thickness: 15, voluteHeight: 4, voluteLength: 40, voluteAhead: 25, voluteWidth: 0.8, voluteStyle: 'ridge', tongueTip: 'round', tongueCove: 8, transition: 45, side: { on: false, points: [] }, tongueLine: { on: false, points: [] }, shape: 'rounded', kind: 'angled', drop: 5, scoop: 22, tuners: { ...TUNER_START } };

// A starting outline for the headstock: an original shape to redraw. It is drawn flat, at its true shape,
// x across and y along the headstock's face from the nut. Its two ends are pinned to the corners of the
// nut, so only the points between them are stored as drawn.
const N = (a) => a.map(([x, y, ix, iy, ox, oy, k]) => ({ x, y, ix, iy, ox, oy, k }));
export const HEADSTOCK_OUTLINE_START = N([
  [-20.95, 0, 0, 0, 0, 15, 'c'],
  [-36, 38, 4, -14, -3, 14, 's'],
  [-40, 110, 0, -25, 0, 22, 's'],
  [-24, 168, -12, -10, 10, 8, 's'],
  [0, 180, -10, 0, 10, 0, 's'],
  [24, 168, -10, 8, 12, -10, 's'],
  [40, 110, 0, 22, 0, -25, 's'],
  [36, 38, 3, 14, -4, -14, 's'],
  [20.95, 0, 0, 15, 0, 0, 'c'],
]);
