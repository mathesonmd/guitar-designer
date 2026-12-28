// Bass guitars: scale lengths, necks for any number of strings, and the starting positions of their parts. Lengths in mm.
//
// Published figures were found for four and five strings only (the two neck pockets below). A neck for any other number is
// worked out from its strings: their spacing at the nut and at the bridge, and the margin beside the outer two. All of that is
// tagged `assumed`, so the app marks it and asks for the real neck to be measured.
import { fretDistance } from '../core/fret.js';
import { SHOP } from './shop.js';

const IN = 25.4, r3 = (v) => Math.round(v * 1000) / 1000;
export const STRINGS_MIN = 3, STRINGS_MAX = 12;

// The common scale lengths (Stringjoy’s guide). Any other can be typed in.
export const BASS_SCALES = [
  { mm: r3(30 * IN), label: '30 in, short' }, { mm: r3(32 * IN), label: '32 in, medium' }, { mm: r3(34 * IN), label: '34 in, long (most basses)' }, { mm: r3(35 * IN), label: '35 in, extra long' },
];
export const BASS_FRETS = (n) => (n <= 4 ? 20 : n === 5 ? 22 : 24);

// Nut widths: 1-5/8, 1-7/8 and 2-1/4 in are Warmoth’s for four, five and six strings. Beyond those each string adds as much again.
const NUT = { 4: 1.625 * IN, 5: 1.875 * IN, 6: 2.25 * IN };
const nutWidth = (n) => (NUT[n] || (n < 4 ? NUT[4] - 8 * (4 - n) : NUT[6] + 9 * (n - 6)));
// Between neighboring strings at the bridge: Hipshot’s usual spacing for four, and the ones Warmoth fits for five and six.
export const bassSpacing = (n) => (n <= 4 ? 0.75 * IN : n === 5 ? 0.687 * IN : 0.656 * IN);
const EDGE = { nut: 3.5, heel: 6.5 }; // from the outer strings to the edge of the neck (assumed; 6.5 is what the two published heels leave)
export const bassNutSpread = (n) => nutWidth(n) - 2 * EDGE.nut;

const POCKET = { 4: { heelWidth: 2.5 * IN, pocketLength: 3.875 * IN }, 5: { heelWidth: 2.906 * IN, pocketLength: 3.94 * IN } };

// The key of a bass neck says what it is for: 'bass-<strings>-<scale in mm>-<frets>'.
export const bassNeckKey = (n, scale, frets = BASS_FRETS(n)) => `bass-${n}-${r3(scale)}-${frets}`;
export function bassNeckFrom(key) {
  const m = /^bass-(\d+)-([\d.]+)-(\d+)$/.exec(key || '');
  if (!m) return null;
  const n = +m[1], scale = +m[2], frets = +m[3];
  if (!(n >= STRINGS_MIN && n <= STRINGS_MAX && scale >= 400 && scale <= 1200 && frets >= 12 && frets <= 36)) return null;
  const nutToHeel = r3(fretDistance(scale, frets + 1)), t = nutToHeel / scale, spread = bassNutSpread(n), long = Math.abs(scale - 34 * IN) < 0.5, known = long ? POCKET[n] : null;
  const at = spread + (bassSpacing(n) * (n - 1) - spread) * t;
  const heelWidth = known ? known.heelWidth : Math.round((at + 2 * EDGE.heel) * 10) / 10;
  const values = {
    scale, frets, nutToHeel, heelWidth, pocketLength: known ? known.pocketLength : 3.94 * IN, pocketDepth: (5 / 8) * IN, heelStandProud: (1 / 8) * IN, nutWidth: nutWidth(n), boardPastHeel: 0,
    heelCornerR: SHOP.heelCornerR, screwAcross: 1.5 * IN, screwAlong: 2 * IN, screwFromHeelEnd: SHOP.screwPattern.firstRowFromHeelEnd, screwBodyHole: (3 / 16) * IN, screwNeckPilot: (1 / 8) * IN,
  };
  const guess = (words) => ['assumed', null, words], same = 'Taken over from the Fender-pattern guitar neck: measure your bass neck.';
  const pocket = (words) => (known ? ['published', 'warmothBassPocket', words] : guess('No published pocket was found for this many strings at this scale.'));
  const basis = {
    scale: ['published', 'bassScales', 'Short 30 in, medium 32 in, long 34 in, extra long 35 in and up.'],
    nutToHeel: ['assumed', 'bassHeel', 'The heel’s end at the line where the next fret would be. A builder gives 23.89 in for a 20-fret, 34 in neck, which is that line. Measure your neck.'],
    heelWidth: known ? pocket(n === 4 ? 'Warmoth: 2-1/2 in (63.45 mm) for four strings.' : 'Warmoth: 2.906 in (74 mm) for a Deluxe 5 neck.') : guess('The outer strings’ spacing at the heel and 6.5 mm outside each of them, which is what the two published heels leave.'),
    pocketLength: pocket(n === 4 ? 'Warmoth: 3.875 in (98.4 mm).' : 'Warmoth: 3.94 in (100 mm).'),
    pocketDepth: pocket('Warmoth: 5/8 in (16 mm).'),
    heelStandProud: guess(same), heelCornerR: guess(same), screwFromHeelEnd: guess(same),
    screwAcross: ['assumed', 'stewmacNeckPlate', 'The usual neck plate’s spacing, 1-1/2 x 2 in.'], screwAlong: ['assumed', 'stewmacNeckPlate', 'The usual neck plate’s spacing, 1-1/2 x 2 in.'],
    screwBodyHole: ['published', 'stewmacNeckPlate', 'StewMac recommends 3/16 in holes in the body.'], screwNeckPilot: ['published', 'stewmacNeckPlate', 'StewMac recommends 1/8 in holes in the neck.'],
    nutWidth: ['assumed', NUT[n] ? 'warmothBassNut' : null, NUT[n] ? 'One of Warmoth’s nut widths for this many strings.' : 'Carried on from the nut widths for four, five and six strings.'],
    boardPastHeel: guess('The fretboard ends with the heel.'),
  };
  const inches = +(scale / IN).toFixed(2);
  return { label: `${n} strings, ${inches} in, ${frets} frets`, bass: true, strings: n, values, basis };
}

// Pickup positions as a share of the scale, from the scale line toward the neck (assumed: a tone choice, only where a new one lands).
export const BASS_PICKUP_HOME = { bridge: 0.072, middle: 0.115, neck: 0.165 };
export const bassPickups = (n) => (n <= 4 ? [['bassP', 'neck'], ['bassJBridge', 'bridge']] : n === 5 ? [['bassJ5Neck', 'neck'], ['bassJ5Bridge', 'bridge']] : n <= 7 ? [['bassP4', 'neck'], ['bassP4', 'bridge']] : [['custom', 'neck'], ['custom', 'bridge']]);

// How far behind the scale line the saddles start (assumed).
export const BASS_COMPENSATION = { treble: 0.1 * IN, bass: 0.22 * IN };
// Tuners: the hole and the post are Hipshot’s for its 1/2 in post; where they sit on the headstock is assumed.
export const BASS_TUNERS = { hole: 17.5, post: 12.7, edge: 22, bass: true };
export const BASS_TUNER_LAYOUTS = { '3+3': { first: 48, pitch: 52, inFirst: 30, inLast: 36 }, 6: { first: 46, pitch: 44, inFirst: 8, inLast: 30 } };
