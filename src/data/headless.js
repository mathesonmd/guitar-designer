// Headless necks and bridges: sizes in mm.
// The clamp: Guyker's string locks are 42, 48 and 54 mm wide for six, seven and eight strings, 20 mm long and 9 mm high.
export const STRING_CLAMP = { basis: 'published', src: 'guykerLock', wide: { 6: 42, 7: 48, 8: 54 }, long: 20, high: 9 };
// The wood past the fretboard is assumed: enough for that clamp and a little beside it.
export const HEADLESS_START = { stub: 25, clampW: 0, clampL: STRING_CLAMP.long };
// Fingers need about this much room behind the tuning knobs (assumed), so more body than this behind the bridge gets a warning.
export const FINGER_ROOM = { most: 12, long: 32, deep: 20 };
// A body that ends just behind a headless bridge (assumed, by eye): how far past the bridge's rear the body's end sits.
export const SHORT_BODY = 7;
