// The quick start: what it asks, in the order a guitar is decided, and what usually goes together.
// Picking a body fills in the rest with the usual choices for that kind of guitar; an answer the builder gives is never changed by a later one.
// Which parts go together is a judgment (assumed): it only decides where a new design begins.
export const HEADS = [{ value: 'flat', label: 'Flat' }, { value: 'angled', label: 'Angled back' }, { value: 'none', label: 'Headless' }];
export const tunerChoices = (n) => [{ value: '6', label: n === 6 ? 'Six in a line' : 'All in a line' }, { value: '3+3', label: n === 6 ? 'Three a side' : `${Math.ceil(n / 2)} and ${Math.floor(n / 2)}` }];

// Pickup sets, as [neck, middle, bridge]
export const PICKUP_SETS = {
  hss: { label: 'Humbucker and two single coils', set: ['strat', 'strat', 'humbucker'] },
  sss: { label: 'Three single coils', set: ['strat', 'strat', 'strat'] },
  hh: { label: 'Two humbuckers', set: ['humbucker', null, 'humbucker'] },
  hsh: { label: 'Humbucker, single, humbucker', set: ['humbucker', 'strat', 'humbucker'] },
  t: { label: 'T-style pair', set: ['teleNeck', null, 'tBridge'] },
  pp: { label: 'Two P-90s', set: ['p90', null, 'p90'] },
  ff: { label: 'Two Filter’Trons', set: ['filtertron', null, 'filtertron'] },
  h: { label: 'One humbucker', set: [null, null, 'humbucker'] },
};
// ... for a guitar with this many strings
export const guitarPickupSets = (n) => (n === 6 ? PICKUP_SETS : n === 7 || n === 8 ? { hh: { label: 'Two humbuckers', set: [`hum${n}`, null, `hum${n}`] }, h: { label: 'One humbucker', set: [null, null, `hum${n}`] } }
  : { own2: { label: 'Two, sized to the strings', set: ['custom', null, 'custom'] }, own1: { label: 'One, sized to the strings', set: [null, null, 'custom'] } });
export const bassPickupSets = (n) => (n <= 4 ? {
  pj: { label: 'P-style and J-style', set: ['bassP', null, 'bassJBridge'] }, p: { label: 'P-style', set: ['bassP', null, null] }, jj: { label: 'Two J-style', set: ['bassJNeck', null, 'bassJBridge'] }, mm: { label: 'MM-style humbucker', set: [null, null, 'bassMM'] }, soap: { label: 'Two soapbars', set: ['bassEmg35', null, 'bassEmg35'] },
} : n === 5 ? {
  jj5: { label: 'Two J-style', set: ['bassJ5Neck', null, 'bassJ5Bridge'] }, p5: { label: 'P-style', set: ['bassP5', null, null] }, mm5: { label: 'MM-style humbucker', set: [null, null, 'bassMM5'] }, soap5: { label: 'Two soapbars', set: ['bassEmg40', null, 'bassEmg40'] },
} : n <= 7 ? { soap6: { label: 'Two soapbars', set: ['bassP4', null, 'bassP4'] }, one6: { label: 'One soapbar', set: [null, null, 'bassP4'] } } : { own2: { label: 'Two, sized to the strings', set: ['custom', null, 'custom'] }, own1: { label: 'One, sized to the strings', set: [null, null, 'custom'] } });

export const ROUTS = [
  { value: 'back', label: 'From the back', note: 'A cavity in the back, under a cover' },
  { value: 'guard', label: 'From the front, pickguard', note: 'Pots and switch hang from the pickguard' },
  { value: 'plate', label: 'From the front, control plate', note: 'A T-style metal plate. It holds a switch and one or two pots' },
];
export const SWITCHES = [{ value: 'none', label: 'None' }, { value: 'toggle', label: 'Toggle' }, { value: 'blade', label: 'Blade' }];
// how many pots each has room for beside a switch
export const POTS_MAX = { back: 4, guard: 3, plate: 2 };

// The usual answers for each starting shape.
export const USUAL = {
  doublecut: { head: 'angled', tuners: '3+3', pickups: ['strat', 'strat', 'humbucker'], bridge: 'hipshot', rout: 'back', pots: 2, sw: 'toggle', guard: false },
  tstyle: { head: 'flat', tuners: '6', pickups: ['teleNeck', null, 'tBridge'], bridge: 'teleModern', rout: 'plate', pots: 2, sw: 'blade', guard: true },
  jstyle: { head: 'flat', tuners: '6', pickups: ['p90', null, 'p90'], bridge: 'trem2', rout: 'guard', pots: 2, sw: 'toggle', guard: true },
  blank: { head: 'angled', tuners: '3+3', pickups: ['humbucker', null, 'humbucker'], bridge: 'tom', rout: 'back', pots: 4, sw: 'toggle', guard: false },
};
export const USUAL_BASS = { head: 'flat', tuners: '6', rout: 'back', pots: 3, sw: 'none', guard: false };

// Where the controls land (assumed: spots clear of the hand, to drag from there). Lengths in mm.
//   inset   from the body's edge to the middle of a pot; more under a pickguard, which has its own edge and screws there
//   top     how far above the body's end the first one sits
//   low     how near the body's end the last one may sit; the row starts higher when it would pass that; `lowShort` for a body that ends at the bridge
//   plateIn how near the centerline a control plate may come
//   pitch   between two pots; `blade` from the middle of a blade switch to the pot after it
export const CONTROL_ROW = { inset: { back: 34, guard: 42 }, pitch: { back: 33, guard: 29 }, blade: { back: 46, guard: 43 }, top: { back: 174, guard: 204 }, least: 62, low: 52, lowShort: 40, plateIn: { guitar: 50, bass: 58 } };

// Bridges that need more body than most of the shapes start with, or more wood round them than the usual pickups leave: the shapes that do have the room.
export const NEEDS_ROOM = { jazzmaster: ['jstyle'], bigsbyB7: ['jstyle'], bigsbyB3: ['jstyle'], bigsbyB6: ['jstyle'], bigsbyB5: ['jstyle'], bigsbyB50: ['jstyle'], evertune: [] };

// With more strings than this the bridge and pickups are wider, which leaves no room for a control plate or a pickguard's rout beside them.
export const FRONT_ROUT_STRINGS = { guitar: 7, bass: 5 };
// Bridges with an opening for a T-style bridge pickup, which stays where it is on them.
export const T_BRIDGES = ['tStyle', 'teleVintage', 'teleModern'];
// Room in a new pickguard (assumed, by eye, about the size of an S-style one): beside the pickups' routs, round a pot's middle, from the
// body's edge, and how far past the bass-side line it reaches into the treble horn.
export const GUARD_ROOM = { beside: 13, round: 23, edge: 13, horn: 46 };
