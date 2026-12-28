// Carved tops: the numbers a new one starts with.
//
// The owner, 28 December 2026: "We need to start building carved tops and use some clever 3D drawing to make creating and editing
// them easy (I can see topo lines that can be easily adjusted to create a carved top)."
const IN = 25.4;

export const CARVE_START = {
  drop: 0.375 * IN, // how far the rim sits below the flat middle
  rim: 5,           // the level band left all round the edge
  dip: 0,           // how far the top dips below the rim before it rises
  dipAt: 0.82,      // where on the way out the dip is lowest
  cut: [0.38, 0.04, 0.62, 1], // the slope, seen from the side (model/profile.js)
  reach: 45,        // how far round it a moved line carries the wood
  step: 1.5,        // between one line and the next
};
export const CARVE_BASIS = {
  drop: { basis: 'published', src: ['lfCarve'], note: 'A builder working from plans of a 1959 single-cut: a 5/8 in cap with 1/4 in left at the binding gives a dome of about 3/8 in' },
  rim: { basis: 'assumed', src: [], note: 'Wide enough for a 1/8 in roundover or a binding channel' },
  dip: { basis: 'assumed', src: [], note: 'None to start. No published figure was found' },
  flat: { basis: 'assumed', src: [], note: 'Drawn round the bridge and pickups, 92 mm wide' },
  cut: { basis: 'assumed', src: [], note: 'An S-shaped slope, by eye' },
};
export const CARVE_LEAST = { wall: 3, flatToRim: 8 };
