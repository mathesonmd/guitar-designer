// The cover over a cavity in the back: the ledge it sits on, what holds it, and how it comes off again. Matheson, 30 December 2026: "a way to
// make a step down for the cover to be mounted flush ... magnets hold it in, or screws ... they make one end of the secondary cutout where the
// back cover sits a little angled downward so you can push it and it pops out, or they make a little finger hole to just lift it out".
// Everything is in millimeters. Sources are keys of sources.js.
const IN = 25.4;

// ledge: StewMac's template set routs a cavity 3 in wide under a cover 3-5/8 in wide. thickness: StewMac's cover plate.
export const LEDGE_START = (5 / 16) * IN, COVER_THICK_START = IN / 8;

export const LID_START = {
  hold: 'screws',      // 'screws', 'magnets' or 'none'
  n: 4, at: null,      // how many; `at`: their places once moved by hand (model/cover.js)
  inset: 4.5, post: 3,   // from the edge of the recess to the middle of each, and the wood left round its hole
  gap: 0.25,           // air round the cover
  screwD: 3.2, pilotD: 2, pilotDeep: 0, // the hole through the cover, the hole in the ledge, and how deep that is below the ledge (0: not entered)
  magD: 0, magT: 0, magIn: false, magOwn: false, // the magnet in the ledge, across and thick (0: not picked yet); sold in inches; a size that is typed in
  mate: false, mateDeep: 2, // `mate`: a pocket in the cover over each
  open: 'none',        // how a cover with no screws comes off: 'none', 'tip', 'notch' or 'hole'
  end: 'down',         // at which end: 'up' (toward the neck), 'down', 'in' (toward the centerline) or 'out'
  tipLong: 20, tipDrop: 2, tipStep: false, // the end that is pressed: how long, how much lower it is at its edge, and whether it is a flat step
  fingerD: 20, notchDeep: 5, // the notch or hole, across; how far the notch goes below the ledge
};

// The disc magnets to pick from, [across, thick], in the unit they are sold in. The owner, 30 December 2026: "have it ask for magnet size.
// Most magnets people use are metric sized, but imperial size should be optional."
export const MAGNETS = {
  mm: [[5, 2], [5, 3], [6, 2], [6, 3], [8, 2], [8, 3], [10, 2], [10, 3]].map(([d, t]) => ({ label: `${d} x ${t} mm`, d, t })),
  in: [['1/4', '1/16', 4, 16], ['1/4', '1/8', 4, 8], ['5/16', '1/8', 16 / 5, 8]].map(([a, b, x, y]) => ({ label: `${a} x ${b} in`, d: IN / x, t: IN / y })),
};
export const MAGNET_RIM = 1; // the least from a magnet's hole to the edge of the recess, when its size is picked
export const magnetListed = (lid) => MAGNETS[lid.magIn ? 'in' : 'mm'].find((m) => Math.abs(m.d - lid.magD) < 0.005 && Math.abs(m.t - lid.magT) < 0.005) || null;
export const withMagnet = (lid, d, t) => ({ ...lid, magD: d, magT: t, inset: Math.max(lid.inset, Math.round((d / 2 + MAGNET_RIM) * 100) / 100) });

export const HOLDS = [{ value: 'screws', label: 'Screws' }, { value: 'magnets', label: 'Magnets' }, { value: 'none', label: 'Nothing' }];
export const OPENS = { none: 'Nothing added', tip: 'Press one end down', notch: 'A finger notch beside it', hole: 'A finger hole through it' };
export const ENDS = { down: 'Away from the neck', up: 'Toward the neck', out: 'Toward the edge', in: 'Toward the middle' };

export const COVER_BASIS = {
  thick: ['published', 'stewmacCover', 'StewMac’s control cavity cover plate is 1/8 in thick, held by four screws.'],
  ledge: ['published', 'stewmacCavity', 'StewMac’s cavity template set: a cavity 3 in wide under a cover 3-5/8 in wide, which leaves about 5/16 in at each side.'],
  magnet: ['published', ['supermagnete', 'kjD41', 'kjD42', 'kjD52'], 'The magnet sizes to pick from are stock sizes of these two sellers. None is picked to start.'],
  mate: ['published', 'supermagnete', 'The pocket in the cover starts as deep as a 2 mm magnet.'],
  screw: ['assumed', null, 'The holes for a #4 screw, in the cover and in the wood.'],
  spare: ['assumed', null, 'The air round the cover, how far in the screws or magnets sit, and the wood left round each.'],
  open: ['assumed', null, 'The size of the end that is pressed down, and of the finger notch or hole.'],
};

// What was saved, with anything missing filled in. A recess from before covers could be held by anything keeps the plain ledge it had.
export function cleanLid(raw, had = false) {
  if (!raw || typeof raw !== 'object') return { ...LID_START, ...(had ? { hold: 'none' } : {}) };
  const s = LID_START, n = (k, lo, hi) => (Number.isFinite(raw[k]) ? Math.max(lo, Math.min(hi, raw[k])) : s[k]), one = (k, all) => (all.includes(raw[k]) ? raw[k] : s[k]);
  const made = {
    hold: one('hold', HOLDS.map((h) => h.value)), n: Math.round(n('n', 1, 12)), inset: n('inset', 1, 40), post: n('post', 0, 20), gap: n('gap', 0, 3),
    at: Array.isArray(raw.at) && raw.at.length ? raw.at.filter((q) => q && Number.isFinite(q.x) && Number.isFinite(q.y)).map((q) => ({ x: q.x, y: q.y })) : null,
    screwD: n('screwD', 0.5, 10), pilotD: n('pilotD', 0.5, 8), pilotDeep: n('pilotDeep', 0, 40), magD: raw.magD > 0 ? n('magD', 1, 30) : 0, magT: raw.magT > 0 ? n('magT', 0.3, 15) : 0, magIn: !!raw.magIn, magOwn: !!raw.magOwn, mate: !!raw.mate, mateDeep: n('mateDeep', 0.2, 12),
    open: one('open', Object.keys(OPENS)), end: one('end', Object.keys(ENDS)), tipLong: n('tipLong', 3, 100), tipDrop: n('tipDrop', 0.2, 15), tipStep: !!raw.tipStep, fingerD: n('fingerD', 5, 50), notchDeep: n('notchDeep', 0.5, 30),
  };
  return Object.fromEntries(Object.keys(s).map((k) => [k, made[k]])); // (in the order of a new one, so that a saved file opens as exactly what was saved)
}
