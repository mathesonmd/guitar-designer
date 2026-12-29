// Will the strings and the bridge meet? The height of everything between the body's top and the strings.
//
// This is the owner's own Black Chapel Neck Angle Calculator (the `solve` function in the Fretboard
// Designer), run on this guitar's numbers. Its picture, seen from the side:
//   - The tops of the frets lie on a straight line. Where the neck enters the body that line is
//     `fretTop` above the body's top: the heel's height above the body, the fretboard's thickness at its
//     center, and the height of a fret.
//   - The strings rise above that line from the nut to the saddles, in a straight line: `nutSlot` above
//     it at the nut and `action12` above it at the 12th fret, so at the saddles they are
//         gain = nutSlot + (action12 - nutSlot) x (nut to saddles) / (nut to 12th fret)
//     above it. With low action that is about twice the action at the 12th fret.
//   - With a flat pocket the line of the frets is level, so the top of a saddle sits fretTop + gain above
//     the body. A bridge can only be set between its lowest and highest height.
//   - Tilting the neck back about the place where it enters the body raises the line of the frets at the
//     bridge by tan(angle) x (that place to the saddles).
// Nothing here changes the drawing or any file: an angled pocket is not built yet. It says what is needed.
import { cleanSetup, saddleRange } from './design.js';

const DEG = 180 / Math.PI;

// Returns null when the design has no neck shape, otherwise:
//   fretTop, gain, saddle   as above (saddle: the height the saddles' tops must sit at, with a flat pocket)
//   range                   { min, max, target, row, own } or null with no bridge chosen
//   status                  'ok', 'near' (within 15% of either end of the range) or 'out'; null with no bridge
//   side                    'low' when the saddles must sit low in (or below) the range, 'high' when high
//   raise                   how far the neck must stand higher (+) or lower (-) for the height to aim for
//   pocketDepth             the flat pocket depth that would do that, with the same heel
//   angle                   { target, min, max } in degrees: the tilt that puts the saddles at the height to
//                           aim for, and the tilts at which they reach the bridge's lowest and highest
//   pivot                   distance from the nut to the place the neck enters the body
export function buildFit(design, g) {
  const nk = design.neck, b = nk.back;
  if (!b) return null;
  const s = cleanSetup(design.setup);
  const fretless = !!(g.board && g.board.usable && g.board.stored.fretless);
  const fretHeight = fretless ? 0 : s.fretHeight;
  const comp = (design.compensation.treble + design.compensation.bass) / 2;
  const toSaddles = nk.scale + comp, to12 = nk.scale / 2;
  const fretTop = nk.heelStandProud + Math.max(0, b.board) + fretHeight;
  const gain = s.nutSlot + (s.action12 - s.nutSlot) * (toSaddles / to12);
  const saddle = fretTop + gain;
  const pivot = g.mouthY !== null && g.mouthY !== undefined ? g.nutY - g.mouthY : nk.nutToHeel - nk.pocketLength;
  const run = Math.max(1, toSaddles - pivot);
  const range = saddleRange(design);
  const out = { fretTop, gain, saddle, fretHeight, fretless, setup: s, board: Math.max(0, b.board), proud: nk.heelStandProud, pivot, run, range, status: null };
  if (!range) return out;
  const frac = (saddle - range.min) / (range.max - range.min);
  const angleFor = (h) => Math.atan2(h - saddle, run) * DEG;
  const raise = range.target - saddle;
  return {
    ...out, frac, side: frac < 0.5 ? 'low' : 'high',
    status: frac < 0 || frac > 1 ? 'out' : frac < 0.15 || frac > 0.85 ? 'near' : 'ok',
    raise, pocketDepth: nk.pocketDepth - raise,
    angle: { target: angleFor(range.target), min: angleFor(range.min), max: angleFor(range.max) },
  };
}
