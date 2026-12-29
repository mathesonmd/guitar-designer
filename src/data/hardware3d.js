// Sizes of the hardware in the 3D picture. The picture is all they are for: no hole, rout or file is made from them.
const IN = 25.4;

export const KNOB_SHAPES = {
  flat: { label: 'Flat top, knurled', d: 0.75 * IN, h: 0.75 * IN, basis: 'published', source: 'stewmacFlatKnob' },
  dome: { label: 'Dome top, knurled', d: 19, h: 20.5, basis: 'published', source: 'homeOfToneDome' },
  bell: { label: 'Skirted, S-style', d: 25, h: 13, basis: 'published', source: 'nextGenSKnob' },
};

export const PICKUP_LOOK = {
  above: 4,               // how far a pickup stands above the top
  poleSpread: 50,         // outer pole pieces of a humbucker, center to center (published, cedistCover)
  rows: 18,               // the two rows of a humbucker
  poleScrew: 5,           // across the head of an adjustable pole piece
  magnet: 4.8,            // across a single coil's rod magnet
  screw: 5,               // across the head of the screw at each end
};

export const BRIDGE_LOOK = {
  plate: 2,               // thickness of a bridge plate
  saddleLong: 19,         // a block saddle, front to back
  gap: 0.5,               // between two saddles
  barrel: (5 / 16) * IN,  // across a barrel saddle (published, plutBarrel)
  screw: 0.138 * IN,      // a 6-32 length screw, across its threads (published, plutBarrel)
  arm: 6,                 // across the tremolo's arm
  armLong: 212.73,        // how far the arm of an offset tremolo reaches (published, stewmacOffsetTrem)
};

export const SCREW_HEAD = { small: 5.7, bridge: 6.4 }; // across the head: a pickguard's screw, a bridge's
