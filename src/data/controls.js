// Pots, switches and jacks as real parts: how big each one is behind the panel it is mounted on, and the hole it
// needs. Lengths in mm. Every size can be changed on the guitar; these are what a new part starts with.
//
//   shape 'round' (dia) or 'box' (w across, l along, off = how far the box's middle sits from the hole, along it)
//   depth     how far it reaches below the panel (the underside of a pickguard, or the ceiling of a back cavity)
//   d         the round hole in the panel, or 0 with `slot`: { w, l } and two screws `gap` apart, `screw` across
//   bush      threaded length above the body of the part: what is left to pass through the panel (0 = not known)
//   knob      what shows on top, across (for the picture and for spotting knobs that touch)
//   basis     for each group of sizes: [tag, source, words]
const IN = 25.4;
const KNOB = ['assumed', null, 'Knobs come in many sizes: measure yours.'];

// "Asks for a cavity": StewMac lists how deep the cavity must be, not how tall the part is. Filled in as the part's own
// depth, that is on the safe side.
const asks = (text) => `StewMac asks for a cavity ${text} deep. That is filled in as the part’s depth, which is on the safe side.`;
const CTS = ['published', 'ctsPot', 'CTS gives a 23.8 mm (15/16 in) body for its 450 series. The solder lugs stick out past it on one side: leave room for them.'];
const LEVER = ['assumed', null, 'The tip on the lever, for the picture.'];
// Blade switches share the slot and screws; most sellers give no width or length, so those of the Oak Grigsby are filled in.
const lever = (label, cavity, words, src, more = {}) => ({
  family: 'Blade switches', kind: 'switch', label, word: 'Blade switch', shape: 'box', w: 19.81, l: 47.68, off: 0, depth: cavity * IN, d: 0, slot: { w: (1 / 16) * IN, l: (17 / 16) * IN }, gap: (13 / 8) * IN, screw: 3.2, bush: 0, knob: 8,
  basis: {
    body: ['assumed', 'oakBlade', 'No width or length was found for this switch. These are an Oak Grigsby’s: starting values. Measure yours.'],
    depth: ['published', src, asks(words)],
    hole: ['published', src, 'A slot 1/16 in by 1-1/16 in with two screws 1-5/8 in apart. The screws’ own hole size is a starting value.'],
    knob: LEVER,
  }, ...more,
});
const slide = (label, l, depth, gap, slotL, words) => ({
  family: 'Slide and mini switches', kind: 'switch', label, word: 'Slide switch', shape: 'box', w: 0.5 * IN, l: l * IN, off: 0, depth: depth * IN, d: 0, slot: { w: (5 / 16) * IN, l: slotL * IN }, gap: gap * IN, screw: 3.2, bush: 0, knob: 0,
  basis: { body: ['published', 'slides', words], depth: ['published', 'slides', asks(depth === 13 / 16 ? '13/16 in' : '3/4 in')], hole: ['published', 'slides', 'The slot and the two screws are StewMac’s. The screws’ own hole size is a starting value.'], knob: ['assumed', null, 'For the picture.'] },
});

export const PART_TYPES = {
  pot: {
    family: 'Pots', kind: 'pot', label: 'Pot, full size (CTS)', word: 'Pot', shape: 'round', dia: 23.8, depth: 0.45 * IN, d: (3 / 8) * IN, bush: (3 / 8) * IN, knob: 19,
    basis: {
      body: ['published', 'ctsPot', 'CTS gives a 23.8 mm (15/16 in) body for its 450 series. The solder lugs stick out past it on one side: leave room for them.'],
      depth: ['published', 'ampPots', 'The seller gives 0.45 in for the body. Push-pull pots are much deeper: measure yours.'],
      hole: ['published', 'ctsPot', 'For the 3/8 in threaded bushing. It comes 1/4 in or 3/8 in long; the long one is filled in here.'],
      knob: KNOB,
    },
  },
  potMini: {
    family: 'Pots', kind: 'pot', label: 'Pot, 16 mm (Alpha)', word: 'Pot', shape: 'round', dia: 16.5, depth: 9.1, d: (9 / 32) * IN, bush: 6.5, knob: 19,
    basis: {
      body: ['published', 'alphaPot', 'The Alpha 16 mm pot’s case. The solder lugs stick out past it on one side: leave room for them.'],
      depth: ['published', 'alphaPot', 'The Alpha 16 mm pot’s body.'],
      hole: ['published', 'alphaPot', 'For its 7 mm bushing, 6.5 mm long.'],
      knob: KNOB,
    },
  },
  potLong: {
    family: 'Pots', kind: 'pot', label: 'Pot, long threads (CTS)', word: 'Pot', shape: 'round', dia: 23.8, depth: IN / 2, d: (3 / 8) * IN, bush: (3 / 4) * IN, knob: 19,
    basis: { body: CTS, depth: ['published', 'ctsPot', 'The most CTS allows for its 450 series: 0.500 in.'], hole: ['published', 'ctsPots', 'A 3/8 in hole. Its threads are 3/4 in long, for a thick or carved top.'], knob: KNOB },
  },
  potPushPull: {
    family: 'Pots', kind: 'pot', label: 'Push-pull pot (CTS)', word: 'Push-pull pot', shape: 'round', dia: 23.8, depth: IN, d: (3 / 8) * IN, bush: (3 / 8) * IN, knob: 19,
    basis: { body: ['assumed', 'ctsPot', 'The body of an ordinary CTS pot. The switch under it may stand out past that: measure yours.'], depth: ['published', 'ctsPushPull', asks('1 in')], hole: ['published', 'ctsPushPull', 'A 3/8 in hole. It comes with threads 3/8 in or 3/4 in long; the short one is filled in.'], knob: KNOB },
  },
  potPushPullSpst: {
    family: 'Pots', kind: 'pot', label: 'Push-pull pot, single switch (CTS)', word: 'Push-pull pot', shape: 'round', dia: 23.8, depth: (19 / 16) * IN, d: (3 / 8) * IN, bush: (3 / 8) * IN, knob: 19,
    basis: { body: ['assumed', 'ctsPot', 'The body of an ordinary CTS pot. The switch under it may stand out past that: measure yours.'], depth: ['published', 'ctsPushPullSpst', asks('1-3/16 in')], hole: ['published', 'ctsPushPullSpst', 'A 3/8 in hole. The threaded length is taken from the double-switch kind: measure yours.'], knob: KNOB },
  },
  potPushPullAlpha: {
    family: 'Pots', kind: 'pot', label: 'Push-pull pot (Alpha)', word: 'Push-pull pot', shape: 'round', dia: 16.5, depth: (9 / 8) * IN, d: (9 / 32) * IN, bush: (3 / 8) * IN, knob: 19,
    basis: { body: ['assumed', 'alphaPot', 'The body of an ordinary Alpha 16 mm pot. The switch under it may stand out past that: measure yours.'], depth: ['published', 'alphaPushPull', asks('1-1/8 in')], hole: ['published', 'alphaPushPull', 'A 9/32 in hole, threads 3/8 in long. The long kind needs a 3/8 in hole and has 3/4 in threads.'], knob: KNOB },
  },
  potMiniUs: {
    family: 'Pots', kind: 'pot', label: 'Pot, mini, 5/16 in hole (Alpha)', word: 'Pot', shape: 'round', dia: (5 / 8) * IN, depth: (3 / 8) * IN, d: (5 / 16) * IN, bush: (3 / 8) * IN, knob: 19,
    basis: { body: ['published', 'alphaMini', 'A 5/8 in body. The solder lugs stick out past it on one side: leave room for them.'], depth: ['published', 'alphaMini', 'A body 3/8 in tall.'], hole: ['published', 'alphaMini', 'A 5/16 in hole, threads 3/8 in long.'], knob: KNOB },
  },
  potBlend: {
    family: 'Pots', kind: 'pot', label: 'Blend pot, two gangs (Alpha)', word: 'Blend pot', shape: 'round', dia: 16.5, depth: 18, d: (9 / 32) * IN, bush: (3 / 8) * IN, knob: 19,
    basis: { body: ['assumed', 'alphaPot', 'No size was found for this pot. This is an Alpha 16 mm pot’s: a starting value. Measure yours.'], depth: ['assumed', null, 'No size was found: twice the 16 mm pot’s height, as a starting value. Measure yours.'], hole: ['published', 'alphaBlend', 'A 9/32 in hole, threads 3/8 in long.'], knob: KNOB },
  },
  blade: {
    family: 'Blade switches', kind: 'switch', label: 'Blade switch, 5-way or super switch (Oak Grigsby)', word: 'Blade switch', shape: 'box', w: 19.81, l: 47.68, off: 0, depth: 33.53, d: 0, slot: { w: (1 / 16) * IN, l: (17 / 16) * IN }, gap: (13 / 8) * IN, screw: 3.2, bush: 0, knob: 8,
    basis: {
      body: ['published', 'oakBlade', 'An Oak Grigsby blade switch. Box-shaped imported switches differ: measure yours.'],
      depth: ['published', 'oakBlade', 'An Oak Grigsby blade switch. Its seller asks for a cavity 1-3/8 in deep.'],
      hole: ['published', 'tPlate', 'A slot 1/16 in by 1-1/16 in with two screws 1-5/8 in apart. The screws’ own hole size is a starting value.'],
      knob: ['assumed', null, 'The tip on the lever, for the picture.'],
    },
  },
  blade3: lever('Blade switch, 3-way (CRL)', 11 / 8, '1-3/8 in', 'crl3'),
  blade5: lever('Blade switch, 5-way (CRL)', 11 / 8, '1-3/8 in', 'crl5'),
  blade4: lever('Blade switch, 4-way (Oak Grigsby)', 23 / 16, '1-7/16 in', 'oak4'),
  blade5ax: lever('Blade switch, 5-way (AxLabs)', 11 / 8, '1-3/8 in', 'axlabs5'),
  blade10: lever('Blade switch, 5-way with 10 positions (Free-Way)', 43 / 32, '1-11/32 in', 'freeWayBlade'),
  toggle: {
    family: 'Toggle and rotary switches', kind: 'switch', label: 'Toggle switch, short straight (Switchcraft)', word: 'Toggle switch', shape: 'round', dia: 20, depth: 23.5, d: IN / 2, bush: (11 / 32) * IN, knob: 19,
    basis: {
      body: ['assumed', null, 'No published width was found: a starting value. Measure yours.'],
      depth: ['published', 'toggleShort', 'A short straight Switchcraft toggle. The long kind is deeper: StewMac shows 1-1/2 in.'],
      hole: ['published', 'toggleShort', 'A 1/2 in hole, for a threaded neck 11/32 in long.'],
      knob: ['assumed', null, 'The washer under the lever, for the picture.'],
    },
  },
  toggleTall: {
    family: 'Toggle and rotary switches', kind: 'switch', label: 'Toggle switch, tall (Switchcraft)', word: 'Toggle switch', shape: 'round', dia: 20, depth: 1.5 * IN, d: IN / 2, bush: (7 / 32) * IN, knob: 19,
    basis: { body: ['assumed', null, 'No published width was found: a starting value. Measure yours.'], depth: ['published', 'toggles', asks('1-1/2 in')], hole: ['published', 'toggles', 'A 1/2 in hole. StewMac lists 7/32 in of thread.'], knob: ['assumed', null, 'The washer under the lever, for the picture.'] },
  },
  toggleFreeWay: {
    family: 'Toggle and rotary switches', kind: 'switch', label: 'Toggle switch, six positions (Free-Way)', word: 'Toggle switch', shape: 'box', w: (61 / 64) * IN, l: (81 / 64) * IN, off: 0, depth: (3 / 8) * IN, d: IN / 2, bush: 0, knob: 19,
    basis: { body: ['published', 'freeWayToggle', '61/64 x 1-17/64 in. That its shaft is in the middle is a guess: measure yours.'], depth: ['published', 'freeWayToggle', asks('3/8 in')], hole: ['published', 'freeWayToggle', 'A 1/2 in hole.'], knob: ['assumed', null, 'The washer under the lever, for the picture.'] },
  },
  toggleRight: {
    family: 'Toggle and rotary switches', kind: 'switch', label: 'Toggle switch, right angle (Switchcraft)', word: 'Toggle switch', shape: 'box', w: 20, l: 40, off: 10, depth: (13 / 16) * IN, d: IN / 2, bush: (11 / 32) * IN, knob: 19,
    basis: {
      body: ['assumed', null, 'No published length or width was found: starting values. Measure yours.'],
      depth: ['published', 'toggleRight', 'StewMac asks for a cavity 13/16 in deep for a Switchcraft right-angle toggle.'],
      hole: ['published', 'toggleRight', 'A 1/2 in hole. The threaded length is taken from the straight kind.'],
      knob: ['assumed', null, 'The washer under the lever, for the picture.'],
    },
  },
  rotary: {
    family: 'Toggle and rotary switches', kind: 'switch', label: 'Rotary switch, 5 positions', word: 'Rotary switch', shape: 'round', dia: 28, depth: (21 / 16) * IN, d: (3 / 8) * IN, bush: (3 / 8) * IN, knob: 19,
    basis: { body: ['assumed', null, 'No published width was found: a starting value. Measure yours.'], depth: ['published', 'rotary', asks('1-5/16 in')], hole: ['published', 'rotary', 'A 3/8 in hole, threads 3/8 in long.'], knob: KNOB },
  },
  slide3: slide('Slide switch, 3-way (Mustang style)', 1.75, 13 / 16, 45 / 32, 13 / 16, 'Switchcraft: 1/2 in wide, 1-3/4 in long.'),
  slide2: slide('Slide switch, 2-way (Jazzmaster and Jaguar style)', 1.375, 3 / 4, 9 / 8, 9 / 16, 'Switchcraft: 1/2 in wide, 1-3/8 in long.'),
  mini: {
    family: 'Slide and mini switches', kind: 'switch', label: 'Mini toggle switch', word: 'Mini toggle', shape: 'box', w: 8, l: 13, off: 0, depth: (9 / 16) * IN, d: IN / 4, bush: (11 / 32) * IN, knob: 6,
    basis: {
      body: ['assumed', null, 'No published length or width was found: starting values. Measure yours.'],
      depth: ['published', 'miniToggle', 'StewMac asks for a cavity 9/16 in deep.'],
      hole: ['published', 'miniToggles', 'A 1/4 in hole, threads 11/32 in long.'],
      knob: ['assumed', null, 'For the picture.'],
    },
  },
  jack: {
    family: 'Jacks and other parts', kind: 'jack', label: 'Output jack', word: 'Output jack', shape: 'round', dia: 0.75 * IN, depth: 1.25 * IN, d: (3 / 8) * IN, bush: 0, knob: 15,
    basis: {
      body: ['published', 'jack', 'A Switchcraft mono jack is 3/4 in across. With a plug in it the springs move outward: leave room.'],
      depth: ['published', 'jack', 'Its whole length, 1-1/4 in, is filled in, so this is on the safe side. A plug can reach past the end of the jack.'],
      hole: ['published', 'jack', 'A 3/8 in hole.'],
      knob: ['assumed', null, 'The nut and washer, for the picture.'],
    },
  },
  other: {
    family: 'Jacks and other parts', kind: 'pot', label: 'Other part', word: 'Part', shape: 'box', w: 20, l: 30, off: 0, depth: 15, d: 6, bush: 0, knob: 0,
    basis: { body: ['assumed', null, 'Measure your part.'], depth: ['assumed', null, 'Measure your part.'], hole: ['assumed', null, 'Measure your part.'], knob: KNOB },
  },
};
export const PART_FAMILIES = [...new Set(Object.values(PART_TYPES).map((t) => t.family))].map((name) => [name, Object.keys(PART_TYPES).filter((k) => PART_TYPES[k].family === name)]);
export const TYPE_FOR_KIND = { pot: 'pot', switch: 'toggle', jack: 'jack' };

// A rout that follows its parts: how much room it leaves beside them and under them.
//   room: a starting value (assumed). under: what is left under an Oak Grigsby blade switch in the 1-3/8 in cavity its
//   seller asks for (34.93 - 33.53).
export const FOLLOW_START = { room: 2, under: 1.4, r: 3.2 };
// A cavity that fits under a plate: how far it stays in from the plate's edge, and the wood left round each screw's hole.
export const UNDER_START = { rim: 3, post: 3 };
export const FOLLOW_BASIS = {
  room: ['assumed', null, 'Air left between each part and the wall of the rout. Solder lugs and wires need room too.'],
  r: ['assumed', null, 'The tightest corner of the rout: a 1/4 in bit leaves 3.2 mm (1/8 in).'],
  rim: ['assumed', null, 'How much of the plate rests on wood all round.'],
  post: ['assumed', null, 'Wood left round the hole of each of the plate’s screws.'],
  under: ['published', 'oakBlade', 'What is left under an Oak Grigsby blade switch (33.5 mm) in the 1-3/8 in cavity its seller asks for.'],
};

// Pickguards and control plates.
export const PLATE_START = { thickness: 2.5, screwD: 3.5, inset: 5, gap: 0.5, edge: 2, screwWood: 2.5 };
export const PLATE_BASIS = {
  thickness: ['assumed', null, 'Pickguard sheet comes in several thicknesses: measure yours.'],
  screws: ['assumed', null, 'A starting layout, evenly spaced around the edge. A screw that would come down in a rout, or within 2.5 mm (0.098 in) of one, moves along the edge to the nearest solid wood by itself. Set the hole to your screws.'],
  edge: ['assumed', null, 'How far the plate stops short of the body’s edge, or of its roundover, bevel or binding. A starting value with no source.'],
  gap: ['assumed', null, 'Air between the plate and the neck, and around each pickup.'],
};
// A pickguard that floats above a carved top on a clip. The clip is a strip bent over the edge of the body: StewMac's is 2-1/4 in
// along the top and 1 in down the side, its side hole 3/4 in down and its slot 1/8 in wide. The width, thickness and the slot's length
// (1-19/64 in) are the Kluson contemporary bracket's. Where the slot sits along the strip is not given: `slotIn` is assumed.
export const FLOAT_BRACKET = { long: 2.25 * IN, side: 1 * IN, hole: 0.75 * IN, slotW: 0.125 * IN, slotL: 32.85, slotIn: 5, width: 11.4, thick: 1.38 };
export const FLOAT_START = { lift: 4, gap: 1.5 };
export const FLOAT_BASIS = {
  lift: ['assumed', null, 'How high a floating pickguard stands above the flat middle of the top. No published figure was found.'],
  bracket: ['published', 'stewmacBracket', '2-1/4 in along the top, 1 in down the side, its side hole 3/4 in down, its slot 1/8 in wide. That the slot stops 5 mm short of the inner end is assumed.'],
  strip: ['published', 'klusonBracket', '11.4 mm wide, 1.38 mm thick, its slot 32.85 mm long.'],
};
// The T-style control plate: Fender publishes 6.27 x 1.26 x 0.05 in; StewMac's drawing gives screws 5-7/8 in apart and
// pots about 2-11/32 in apart. Where the three parts sit along the plate, and its rounded ends, are not published: assumed.
export const T_PLATE = { w: 1.26 * IN, h: 6.27 * IN, thickness: 0.05 * IN, screwsApart: 5.875 * IN, potsApart: (75 / 32) * IN, blade: 43, pot: 2.5 };

// Wiring channels between routs: starting sizes only (assumed).
export const CHANNEL_START = { w: 9.5, depth: 15 };
export const CHANNEL_KINDS = { top: 'Routed in the top', back: 'Routed in the back', drilled: 'Drilled' };
