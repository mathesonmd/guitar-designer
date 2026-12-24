// String height and bridge height: the numbers the fit check works from. Lengths in mm.
// Every one of them is a starting value from the owner's own Black Chapel Neck Angle Calculator (a tool
// inside the Fretboard Designer). Its own words for them: "Starting points from published specs and
// common practice - measure the actual hardware, these vary by maker, post and bushing." So they are
// tagged `assumed` here, shown with that badge, and the bridge's range is on the measure-before-you-cut list.
const IN = 25.4;

//   fretHeight  how far the top of a fret stands above the fretboard ("Fret crown height" in the calculator)
//   action12    string height above the 12th fret ("Action at 12th fret")
//   nutSlot     string height above the line of the fret tops, at the nut ("Nut slot above frets")
export const SETUP_START = { fretHeight: 0.045 * IN, action12: 0.055 * IN, nutSlot: 0.02 * IN };
export const SETUP_BASIS = ['assumed', 'neckAngleCalculator'];
export const SETUP_LABELS = {
  fretHeight: ['Fret height above the fretboard', 'How far the top of a fret stands above the fretboard. 0.045 in is the Neck Angle Calculator’s starting value. Fret wire makers publish the crown height of each wire: set it to yours.'],
  action12: ['String height over the 12th fret', 'From the top of the 12th fret to the underside of the string. 0.055 in is the Neck Angle Calculator’s starting value. Set it to the action you like.'],
  nutSlot: ['String height over the frets, at the nut', 'How far the strings sit above the line of the fret tops where they leave the nut. 0.020 in is the Neck Angle Calculator’s starting value.'],
};

// How high the top of a saddle can sit above the face the bridge is mounted on: lowest, highest, and the
// height to aim for. Keyed by this app's bridges; `row` names the row of the calculator's table used.
export const SADDLE_HEIGHTS = {
  hipshot: { min: 0.38 * IN, max: 0.6 * IN, target: 0.5 * IN, row: 'Fender-style hardtail' },
  tStyle: { min: 0.38 * IN, max: 0.6 * IN, target: 0.5 * IN, row: 'Fender-style hardtail' },
  ...Object.fromEntries(['hipshotMetric', 'stratHardtail', 'stratHardtailModern', 'teleVintage', 'teleModern', 'gotoh101'].map((k) => [k, { min: 0.38 * IN, max: 0.6 * IN, target: 0.5 * IN, row: 'Fender-style hardtail' }])),
  ...Object.fromEntries(['trem6', 'trem2', 'gotoh510', 'vs100'].map((k) => [k, { min: 0.4 * IN, max: 0.62 * IN, target: 0.5 * IN, row: 'Strat vintage tremolo' }])),
  // (the calculator has no row for a Floyd Rose standing on top of the body, or for an EverTune or an offset bridge: those get no height check)
  floydRecessed: { min: 0.36 * IN, max: 0.62 * IN, target: 0.48 * IN, row: 'Floyd Rose (recessed)' },
  wrap: { min: 0.42 * IN, max: 0.7 * IN, target: 0.55 * IN, row: 'Wraparound / stud bridge' },
  // The Gotoh bridge here has 11.3 mm anchors pressed into the body, which is the Nashville pattern.
  tom: { min: 0.5 * IN, max: 0.82 * IN, target: 0.66 * IN, row: 'Tune-o-matic · Nashville' },
};
export const SADDLE_BASIS = ['assumed', 'neckAngleCalculator'];
