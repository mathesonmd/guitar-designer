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

export const PART_TYPES = {
  pot: {
    kind: 'pot', label: 'Pot, full size', word: 'Pot', shape: 'round', dia: 23.8, depth: 0.45 * IN, d: (3 / 8) * IN, bush: (3 / 8) * IN, knob: 19,
    basis: {
      body: ['published', 'ctsPot', 'CTS gives a 23.8 mm (15/16 in) body for its 450 series. The solder lugs stick out past it on one side: leave room for them.'],
      depth: ['published', 'ampPots', 'The seller gives 0.45 in for the body. Push-pull pots are much deeper: measure yours.'],
      hole: ['published', 'ctsPot', 'For the 3/8 in threaded bushing. It comes 1/4 in or 3/8 in long; the long one is filled in here.'],
      knob: KNOB,
    },
  },
  potMini: {
    kind: 'pot', label: 'Pot, 16 mm', word: 'Pot', shape: 'round', dia: 16.5, depth: 9.1, d: (9 / 32) * IN, bush: 6.5, knob: 19,
    basis: {
      body: ['published', 'alphaPot', 'The Alpha 16 mm pot’s case. The solder lugs stick out past it on one side: leave room for them.'],
      depth: ['published', 'alphaPot', 'The Alpha 16 mm pot’s body.'],
      hole: ['published', 'alphaPot', 'For its 7 mm bushing, 6.5 mm long.'],
      knob: KNOB,
    },
  },
  blade: {
    kind: 'switch', label: 'Blade switch', word: 'Blade switch', shape: 'box', w: 19.81, l: 47.68, off: 0, depth: 33.53, d: 0, slot: { w: (1 / 16) * IN, l: (17 / 16) * IN }, gap: (13 / 8) * IN, screw: 3.2, bush: 0, knob: 8,
    basis: {
      body: ['published', 'oakBlade', 'An Oak Grigsby blade switch. Box-shaped imported switches differ: measure yours.'],
      depth: ['published', 'oakBlade', 'An Oak Grigsby blade switch. Its seller asks for a cavity 1-3/8 in deep.'],
      hole: ['published', 'tPlate', 'A slot 1/16 in by 1-1/16 in with two screws 1-5/8 in apart. The screws’ own hole size is a starting value.'],
      knob: ['assumed', null, 'The tip on the lever, for the picture.'],
    },
  },
  toggle: {
    kind: 'switch', label: 'Toggle switch, straight', word: 'Toggle switch', shape: 'round', dia: 20, depth: 23.5, d: IN / 2, bush: (11 / 32) * IN, knob: 19,
    basis: {
      body: ['assumed', null, 'No published width was found: a starting value. Measure yours.'],
      depth: ['published', 'toggleShort', 'A short straight Switchcraft toggle. The long kind is deeper: StewMac shows 1-1/2 in.'],
      hole: ['published', 'toggleShort', 'A 1/2 in hole, for a threaded neck 11/32 in long.'],
      knob: ['assumed', null, 'The washer under the lever, for the picture.'],
    },
  },
  toggleRight: {
    kind: 'switch', label: 'Toggle switch, right angle', word: 'Toggle switch', shape: 'box', w: 20, l: 40, off: 10, depth: (13 / 16) * IN, d: IN / 2, bush: (11 / 32) * IN, knob: 19,
    basis: {
      body: ['assumed', null, 'No published length or width was found: starting values. Measure yours.'],
      depth: ['published', 'toggleRight', 'StewMac asks for a cavity 13/16 in deep for a Switchcraft right-angle toggle.'],
      hole: ['published', 'toggleRight', 'A 1/2 in hole. The threaded length is taken from the straight kind.'],
      knob: ['assumed', null, 'The washer under the lever, for the picture.'],
    },
  },
  mini: {
    kind: 'switch', label: 'Mini toggle switch', word: 'Mini toggle', shape: 'box', w: 8, l: 13, off: 0, depth: (9 / 16) * IN, d: IN / 4, bush: 0, knob: 6,
    basis: {
      body: ['assumed', null, 'No published length or width was found: starting values. Measure yours.'],
      depth: ['published', 'miniToggle', 'StewMac asks for a cavity 9/16 in deep.'],
      hole: ['published', 'miniToggle', 'A 1/4 in hole.'],
      knob: ['assumed', null, 'For the picture.'],
    },
  },
  jack: {
    kind: 'jack', label: 'Output jack', word: 'Output jack', shape: 'round', dia: 0.75 * IN, depth: 1.25 * IN, d: (3 / 8) * IN, bush: 0, knob: 15,
    basis: {
      body: ['published', 'jack', 'A Switchcraft mono jack is 3/4 in across. With a plug in it the springs move outward: leave room.'],
      depth: ['published', 'jack', 'Its whole length, 1-1/4 in, is filled in, so this is on the safe side. A plug can reach past the end of the jack.'],
      hole: ['published', 'jack', 'A 3/8 in hole.'],
      knob: ['assumed', null, 'The nut and washer, for the picture.'],
    },
  },
  other: {
    kind: 'pot', label: 'Other part', word: 'Part', shape: 'box', w: 20, l: 30, off: 0, depth: 15, d: 6, bush: 0, knob: 0,
    basis: { body: ['assumed', null, 'Measure your part.'], depth: ['assumed', null, 'Measure your part.'], hole: ['assumed', null, 'Measure your part.'], knob: KNOB },
  },
};
export const TYPE_FOR_KIND = { pot: 'pot', switch: 'toggle', jack: 'jack' };

// A rout that follows its parts: how much room it leaves beside them and under them.
//   room: a starting value (assumed). under: what is left under an Oak Grigsby blade switch in the 1-3/8 in cavity its
//   seller asks for (34.93 - 33.53).
export const FOLLOW_START = { room: 2, under: 1.4, r: 3.2 };
export const FOLLOW_BASIS = {
  room: ['assumed', null, 'Air left between each part and the wall of the rout. Solder lugs and wires need room too.'],
  r: ['assumed', null, 'The tightest corner of the rout: a 1/4 in bit leaves 3.2 mm (1/8 in).'],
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
// The T-style control plate: Fender publishes 6.27 x 1.26 x 0.05 in; StewMac's drawing gives screws 5-7/8 in apart and
// pots about 2-11/32 in apart. Where the three parts sit along the plate, and its rounded ends, are not published: assumed.
export const T_PLATE = { w: 1.26 * IN, h: 6.27 * IN, thickness: 0.05 * IN, screwsApart: 5.875 * IN, potsApart: (75 / 32) * IN, blade: 43, pot: 2.5 };

// Wiring channels between routs: starting sizes only (assumed).
export const CHANNEL_START = { w: 9.5, depth: 15 };
export const CHANNEL_KINDS = { top: 'Routed in the top', back: 'Routed in the back', drilled: 'Drilled' };
