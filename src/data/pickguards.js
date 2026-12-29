// Starting shapes for pickguards, named for the kind of guitar each one is usually seen on.
//
// The owner, 24 December 2026: "Default pickguards from the guitars listed on Electric Herald for common guitars."
// Electric Herald's drawings are other people's and carry no license, and no maker's published dimensions were found,
// so these are original shapes drawn here by eye (basis: assumed): the same idea as the guard each is named for, never
// a copy of it. They will not fit a factory body or its screw holes, and the screen says so.
//
// Each is a ring of points [x, y] in the guitar's own place: x from the centerline (treble side +), y from the scale
// line toward the neck. A point with 'c' is a corner; the others are smooth. Where a guard follows the body, its ring
// runs well past the body's edge: the app crops every plate to the body, so it follows whatever outline is drawn.
// `n` is how many screws it starts with; they place themselves around the edge, clear of the routs.
const G = (label, like, n, ring, more) => ({ label, like, n, ring, ...more });

// The S-style one is laid out on the design it goes on (src/model/sguard.js). Its proportions were measured off a straight-on photo of a
// replacement guard whose length and width are published (source `guardSize`); the points are our own. Lengths in mm: the first pot's
// middle from the centerline and above the guard's edge at the bridge, the step between pots, the switch out from the first pot; how near a
// pot, or a switch, may come to the body's edge; room between a pot's middle and a rout, and a switch's and a pot's middles; the guard's edge
// beyond the bass side's pickups, beyond that again on the treble side, round a pot, from the body's edge; the treble waist below the heel.
export const S_GUARD = { first: { x: 60, up: 22 }, pitch: 35, switchOut: 32, potIn: 34, switchIn: 38, clear: 20, switchClear: 38, beside: 9, treble: 37, round: 20, edge: 18, waist: 138 };

export const PICKGUARDS = {
  s: G('S-style', 'Stratocaster-like double-cutaways', 11, [
    [-29, 227.9, 'c'], [-48.4, 233.9], [-57.4, 221.9], [-54.4, 176.9], [-56.4, 134.9], [-62.4, 68.5], [-66.4, 38.5], [-58.4, 13.5], [-42, 6.5, 'c'], [-38, 6.5, 'c'], [-38, 18.5, 'c'], [38, 18.5, 'c'], [38, 6.5, 'c'], [68.4, 5.5], [71.5, 2], [101.4, -23.2], [120.6, -26.1], [132.9, -14.3], [110.2, 68.5], [88.4, 118.9], [92.4, 175.4], [99.7, 231.9], [90.7, 251.9], [69.7, 244.9, 'c'], [69.7, 316.9, 'c'], [29, 316.9, 'c'],
  ]),
  t: G('T-style', 'Telecaster-like single-cutaways', 5, [
    [-29, 206, 'c'], [-56, 201], [-69, 166], [-64, 112], [-50, 70], [-42, 52, 'c'], [54, 52, 'c'], [76, 68], [87, 104], [91, 160], [84, 215], [66, 330, 'c'], [29, 330, 'c'], [0, 206, 'c'],
  ]),
  offset: G('Offset, large', 'Jazzmaster and Jaguar-like bodies', 13, [
    [-30, 330, 'c'], [-98, 330, 'c'], [-96, 244], [-85, 184], [-74, 112], [-66, 50], [-56, 18], [-49, -14], [-26, -26], [26, -26], [52, -22], [64, -58], [80, -90], [104, -92], [124, -56], [130, -10], [118, 44], [106, 104], [110, 170], [108, 330, 'c'],
  ]),
  mustang: G('Offset, short scale', 'Mustang and Cyclone-like bodies', 11, [
    [-30, 330, 'c'], [-110, 330, 'c'], [-111, 250], [-86, 178], [-74, 96], [-62, 28], [-44, 18, 'c'], [44, 18, 'c'], [58, 30], [96, 34], [240, 28, 'c'], [240, 330, 'c'],
  ]),
  single: G('Single-cutaway, beside the strings', 'Les Paul-like bodies', 3, [
    [30, 178, 'c'], [52, 176], [84, 140], [92, 88], [80, 44], [58, 26], [42, 30, 'c'], [42, 128, 'c'], [30, 136, 'c'],
  ]),
  floating: G('Floating, on a clip', 'Les Paul-like bodies with a carved top', 2, [
    [33, 196, 'c'], [33, 14, 'c'], [84, 14], [103, 24], [106, 44], [92, 100], [78, 158], [66, 186], [48, 204, 'c'],
  ], { float: true }),
  singleSmall: G('One piece for pickup and controls', 'Melody Maker-like bodies', 8, [
    [-26, 180, 'c'], [-52, 158], [-56, 92], [-50, 38], [-38, 26, 'c'], [40, 26, 'c'], [62, 2], [72, -46], [92, -92], [122, -96], [139, -62], [132, 6], [104, 70], [78, 130], [52, 170], [26, 184, 'c'],
  ]),
  sgSmall: G('Thin double-cutaway, small', 'SG-like bodies, one side', 6, [
    [-26, 180, 'c'], [-52, 164], [-53, 136], [-38, 120, 'c'], [38, 120, 'c'], [41, 32, 'c'], [60, 24], [88, 46], [96, 96], [86, 142], [60, 176], [28, 190, 'c'],
  ]),
  sgLarge: G('Thin double-cutaway, both sides', 'SG-like bodies, wing shaped', 10, [
    [-26, 192, 'c'], [-62, 180], [-92, 142], [-98, 90], [-84, 42], [-58, 22], [-42, 24, 'c'], [42, 24, 'c'], [58, 22], [84, 42], [98, 90], [92, 142], [62, 180], [26, 192, 'c'],
  ]),
  hollow: G('Long, beside the strings', 'ES-335-like bodies', 3, [
    [30, 182, 'c'], [66, 180], [90, 152], [92, 96], [82, 30], [66, -8], [48, -14], [42, 0, 'c'], [42, 130, 'c'], [30, 138, 'c'],
  ]),
  explorer: G('Angular, long on the treble side', 'Explorer-like bodies', 9, [
    [26, 196, 'c'], [72, 172, 'c'], [90, 96], [122, 20], [138, -66, 'c'], [124, -90], [92, -92], [62, -20], [42, 26, 'c'], [-40, 26, 'c'], [-50, 60], [-51, 150, 'c'], [-26, 178, 'c'],
  ]),
  vee: G('V-shaped', 'Flying V-like bodies', 11, [
    [-26, 190, 'c'], [-52, 160], [-66, 100], [-76, 30, 'c'], [-54, 24, 'c'], [54, 24, 'c'], [70, -14], [92, -84], [112, -100], [131, -84], [126, -36], [96, 60], [68, 140], [26, 190, 'c'],
  ]),
  bird: G('Short, around the neck pickup', 'Firebird-like bodies', 7, [
    [-26, 200, 'c'], [-60, 196], [-74, 168], [-66, 124], [-42, 112, 'c'], [42, 112, 'c'], [48, 60], [64, 32], [90, 42], [100, 92], [92, 152], [66, 196], [26, 206, 'c'],
  ]),
  seal: G('Wide and round at the bottom', 'Danelectro-like bodies', 9, [
    [-26, 182, 'c'], [-52, 160], [-53, 104], [-44, 46], [-38, 28, 'c'], [38, 28, 'c'], [54, 8], [58, -44], [78, -90], [114, -96], [134, -60], [126, -8], [98, 38], [88, 92], [72, 146], [26, 184, 'c'],
  ]),
  pbass: G('P-style bass', 'Precision Bass-like bodies', 12, [
    [-30, 440, 'c'], [-84, 440, 'c'], [-88, 270], [-78, 205], [-72, 130], [-68, 72], [-50, 46], [-34, 42, 'c'], [40, 42, 'c'], [60, 30], [68, -4], [84, -30], [108, -34], [126, -10], [122, 50], [108, 110], [104, 190], [100, 270], [82, 440, 'c'],
  ]),
  jbass: G('J-style bass', 'Jazz Bass-like bodies', 10, [
    [-30, 440, 'c'], [-98, 440, 'c'], [-96, 262], [-70, 208], [-58, 150], [-60, 104], [-50, 74], [-36, 70, 'c'], [36, 70, 'c'], [66, 62], [92, 50], [116, 58], [122, 92], [111, 150], [110, 220], [104, 440, 'c'],
  ]),
};
export const PICKGUARD_NOTE = 'A starting shape drawn for this app, not a copy of any maker’s guard: it will not fit a factory body or its screw holes. It is cropped to your body, opened around the neck, the bridge and the pickups, and you can drag its points.';
