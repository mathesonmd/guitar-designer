// Bolt-on neck standards. All lengths in mm.
// Each field in `basis` says where that number came from (see sources.js).
import { SHOP } from './shop.js';
import { bassNeckFrom } from './bass.js';

const IN = 25.4;
const FENDER_BASE = {
  scale: 647.7,                // 25.5 in
  nutToHeel: SHOP.nutToHeel,   // 466.98: nut face to the end of the heel
  heelWidth: (2 + 3 / 16) * IN, // 55.5625 at the heel end
  pocketLength: 3 * IN,        // 76.2
  pocketDepth: (5 / 8) * IN,   // 15.875
  heelStandProud: (1 / 8) * IN, // heel sits this far above the body top
  nutWidth: 41.9,              // 1.650 in; with heelWidth it sets the neck's taper, which the pocket follows
  boardPastHeel: 0,            // fretboard overhang beyond the end of the heel
  screwAcross: 1.5 * IN,       // 38.1
  screwAlong: 2 * IN,          // 50.8
  screwFromHeelEnd: SHOP.screwPattern.firstRowFromHeelEnd, // 13.49
  screwBodyHole: (3 / 16) * IN, // 4.76 clearance hole through the body
  screwNeckPilot: (1 / 8) * IN, // 3.18 pilot in the neck
};

const FENDER_BASIS = {
  scale: ['published', 'warmothNeckFit', 'Warmoth: “The standard scale length for Warmoth guitar parts is 25-1/2 in.”'],
  heelWidth: ['published', 'warmothPocket', 'Warmoth: Strat and Tele pockets are 2-3/16 in (56 mm) wide. Here that is the width at the end of the heel; from there the pocket narrows with the neck.'],
  pocketLength: ['published', 'warmothPocket', 'Warmoth: pocket length 3 in (76 mm).'],
  pocketDepth: ['published', 'warmothPocket', 'Warmoth: pocket depth 5/8 in (16 mm). Their “720 Mod” is 0.720 in.'],
  heelStandProud: ['published', 'warmothPocket', 'Warmoth’s pocket depth drawing shows the heel standing 1/8 in (3 mm) above the body.'],
  nutToHeel: ['shop', 'shop', 'Measured on the Fender-pattern neck in the Black Chapel T-style templates: 466.98 mm (18.385 in). No maker publishes this. Measure your neck before cutting.'],
  heelCornerR: ['shop', 'shop', 'Heel corner radius on the Black Chapel T-style neck template is 6.35 mm (1/4 in). Not published by Fender or Warmoth.'],
  screwAcross: ['published', 'stewmacNeckPlate', 'StewMac neck plate: mounting hole spacing 1-1/2 in x 2 in. The Black Chapel templates match.'],
  screwAlong: ['published', 'stewmacNeckPlate', 'StewMac neck plate: mounting hole spacing 1-1/2 in x 2 in.'],
  screwFromHeelEnd: ['shop', 'shop', 'First screw row is 13.49 mm from the heel end on the Black Chapel T-style template. Check against a pre-drilled neck.'],
  screwBodyHole: ['published', 'stewmacNeckPlate', 'StewMac recommends 3/16 in holes in the body and 1/8 in holes in the neck.'],
  screwNeckPilot: ['published', 'stewmacNeckPlate', 'StewMac recommends 1/8 in holes in the neck. Warmoth pre-drills necks at 1/8 in.'],
  nutWidth: ['assumed', 'shop', '1.650 in matches the Black Chapel neck template. With the heel width it sets the taper of the neck, and so how wide the pocket is at the body edge. Measure your neck.'],
  boardPastHeel: ['assumed', null, 'Fretboard overhang past the heel. Measure your neck.'],
};

export const NECK_PRESETS = {
  fender21: {
    label: 'Fender-pattern, 25.5 in, 21 frets, rounded heel',
    note: 'Fits Strat-style replacement necks from Fender, Warmoth and others built to the same pocket.',
    values: { ...FENDER_BASE, frets: 21, heelCornerR: SHOP.heelCornerR },
    basis: FENDER_BASIS,
  },
  fender22: {
    label: 'Fender-pattern, 25.5 in, 22 frets with overhang',
    note: 'Same heel and pocket as a 21-fret neck; the fretboard extends past the heel to carry the 22nd fret.',
    values: { ...FENDER_BASE, frets: 22, heelCornerR: SHOP.heelCornerR, boardPastHeel: 10.8 },
    basis: {
      ...FENDER_BASIS,
      boardPastHeel: ['assumed', null, 'Assumes the board runs as far past the 22nd fret as a 21-fret board runs past the 21st (11.8 mm). Measure your neck.'],
    },
  },
  tele21: {
    label: 'Fender-pattern, 25.5 in, 21 frets, squared heel',
    note: 'Tele-style heel. Warmoth: a squared heel will not seat in a rounded pocket, so the pocket corners must be squared too.',
    values: { ...FENDER_BASE, frets: 21, heelCornerR: 0 },
    basis: {
      ...FENDER_BASIS,
      heelCornerR: ['published', 'warmothNeckFit', 'Warmoth: “A Tele neck has a squared heel, while a Strat neck’s heel is rounded.”'],
    },
  },
  custom: {
    label: 'Custom: measured from my neck',
    note: 'Enter every dimension from the neck you have in hand.',
    values: { ...FENDER_BASE, frets: 22, heelCornerR: SHOP.heelCornerR },
    basis: {},
  },
};

// A bolt-on guitar neck of another scale or number of frets, for the same body and pocket: 'guitar-<scale in mm>-<frets>'.
// Its heel stays where it is and the nut moves, which is how Warmoth's 24-3/4 in conversion necks fit a 25-1/2 in body with
// the bridge left alone. The end of the fretboard is worked out from the last fret.
export const GUITAR_SCALES = [
  { mm: 609.6, label: '24 in, short' }, { mm: 628.65, label: '24-3/4 in, Gibson style' }, { mm: 635, label: '25 in' }, { mm: 647.7, label: '25-1/2 in, Fender style' }, { mm: 673.1, label: '26-1/2 in, long' }, { mm: 685.8, label: '27 in, baritone' },
];
export const GUITAR_FRETS = [21, 22, 24];
// Any number of strings. Ibanez publishes its seven- and eight-string necks (RG7421: 48 mm at the nut and 68 at the 24th fret; RG8: 55 and
// 80); six is the neck above; the rest go on from those by 7 mm a string at the nut (assumed). The outer strings sit 3.5 mm in from the edge.
export const GUITAR_STRINGS_MIN = 5, GUITAR_STRINGS_MAX = 9;
const NUTS = { 6: FENDER_BASE.nutWidth, 7: 48, 8: 55 }, AT_24 = { 7: 68, 8: 80 };
export const guitarNut = (n) => NUTS[n] || (n < 6 ? NUTS[6] - 7 * (6 - n) : NUTS[8] + 7 * (n - 8));
export const guitarNutSpread = (n) => (n === 6 ? 1.375 * IN : guitarNut(n) - 7);
export const GUITAR_SPACING = 10.5; // between strings at the bridge
export function guitarHeel(n, t) { // t: the end of the heel, as a share of the scale
  if (n === 6) return FENDER_BASE.heelWidth;
  const w = AT_24[n] ? guitarNut(n) + ((AT_24[n] - guitarNut(n)) * t) / 0.75 : guitarNutSpread(n) + ((n - 1) * GUITAR_SPACING - guitarNutSpread(n)) * t + 2 * (n < 6 ? 4 : 6.4);
  return Math.round(w * 10) / 10;
}
const PAST_LAST_FRET = 11.8; // fretboard left past the last fret (the 21-fret neck above has this much)
export const guitarNeckKey = (scale, frets, n = 6) => (n !== 6 ? `guitar-${Math.round(scale * 1000) / 1000}-${frets}-${n}` : Math.abs(scale - FENDER_BASE.scale) < 0.01 && (frets === 21 || frets === 22) ? `fender${frets}` : `guitar-${Math.round(scale * 1000) / 1000}-${frets}`);
export function guitarNeckFrom(key) {
  const m = /^guitar-([\d.]+)-(\d+)(?:-(\d+))?$/.exec(key || ''); if (!m) return null;
  const scale = +m[1], frets = +m[2], n = m[3] ? +m[3] : 6; if (!(n >= GUITAR_STRINGS_MIN && n <= GUITAR_STRINGS_MAX && scale >= 500 && scale <= 800 && frets >= 12 && frets <= 27)) return null;
  const heelY = FENDER_BASE.scale - FENDER_BASE.nutToHeel, end = scale * 2 ** (-frets / 12) - PAST_LAST_FRET, listed = GUITAR_SCALES.some((s) => Math.abs(s.mm - scale) < 0.01);
  const values = { ...FENDER_BASE, scale, frets, nutToHeel: Math.round((scale - heelY) * 1000) / 1000, heelCornerR: SHOP.heelCornerR, boardPastHeel: Math.max(0, Math.round((heelY - end) * 10) / 10) };
  if (n !== 6) Object.assign(values, { nutWidth: guitarNut(n), heelWidth: guitarHeel(n, values.nutToHeel / scale) });
  const wide = (words) => (AT_24[n] ? ['scaled', n === 7 ? 'ibanez7' : 'ibanez8', words] : ['assumed', null, 'Worked out from the strings: their spacing, and a margin beside the outer two. Measure your neck.']), model = n === 7 ? 'Ibanez RG7421: 48 mm at the nut, 68 mm at the 24th fret.' : 'Ibanez RG8: 55 mm at the nut, 80 mm at the 24th fret.';
  const basis = {
    ...FENDER_BASIS,
    ...(n === 6 ? {} : { nutWidth: wide(model), heelWidth: wide(`${model} This is that taper where the heel ends. Measure your neck.`) }),
    scale: Math.abs(scale - 628.65) < 0.01 ? ['published', 'warmothConversion', 'Warmoth sells 24-3/4 in necks that bolt to a 25-1/2 in body, with the bridge where it was.'] : listed ? ['published', 'guitarScales', 'One of the scale lengths in Stringjoy’s guide.'] : null,
    nutToHeel: ['assumed', 'warmothConversion', 'The heel stays where a 25-1/2 in neck has it and the nut moves, as on Warmoth’s conversion necks. Measure your neck.'],
    boardPastHeel: ['assumed', null, 'Leaves 11.8 mm of fretboard past the last fret, as a 21-fret neck does. Measure your neck.'],
  };
  return { label: `${n === 6 ? 'Bolt-on' : `${n} strings`}, ${+(scale / IN).toFixed(2)} in, ${frets} frets`, ...(n === 6 ? {} : { strings: n }), values, basis };
}

// A neck standard by its name: one of those above, or one whose name says its scale and frets (and, for a bass, its strings).
export const neckStandard = (key) => NECK_PRESETS[key] || guitarNeckFrom(key) || bassNeckFrom(key);

export const NECK_FIELDS = [
  ['scale', 'Scale length'],
  ['frets', 'Frets'],
  ['nutToHeel', 'Nut to end of heel'],
  ['heelWidth', 'Heel width at the end'],
  ['heelCornerR', 'Heel corner radius'],
  ['pocketDepth', 'Pocket depth'],
  ['boardPastHeel', 'Fretboard overhang past heel'],
  ['nutWidth', 'Nut width'],
];

// Plain names for every neck number, for the sources table.
export const NECK_LABELS = {
  scale: 'Scale length',
  heelWidth: 'Heel width at the end',
  pocketLength: 'Pocket length',
  pocketDepth: 'Pocket depth',
  heelStandProud: 'Heel height above the body top',
  nutToHeel: 'Nut to end of heel',
  heelCornerR: 'Heel corner radius',
  screwAcross: 'Neck screws, spacing across',
  screwAlong: 'Neck screws, spacing along',
  screwFromHeelEnd: 'First screw row, from the heel end',
  screwBodyHole: 'Screw hole through the body',
  screwNeckPilot: 'Pilot hole in the neck',
  nutWidth: 'Nut width',
  boardPastHeel: 'Fretboard overhang past the heel',
};
