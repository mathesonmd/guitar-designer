// Sizes used to lay out the routing templates (not the guitar). Each has a basis, like every built-in number.
import { MM_PER_IN as IN } from '../core/units.js';

// Around the enclosed neck pocket, from the Black Chapel J-style neck pocket template: the opening runs 74 mm past
// the body's edge so the bit starts and leaves clear of the wood, with a 17 mm rim beyond it and about 45 mm of
// template on either side to carry the router. The notches beside it are filled to a 40 mm radius (assumed).
export const POCKET_SHEET = { runout: 74, rim: 17, side: 45, fill: 40 };

// Slots to scribe through: 1/8 in wide is the owner's own; how long each dash is and the bridge between dashes are assumed.
export const SCRIBE = { width: IN / 8, dash: 25, gap: 12, wall: 3 };

// A small add-on template: solid material kept around its opening for the router, and around each dowel (assumed).
export const ADDON_SHEET = { side: POCKET_SHEET.side, dowel: 15, corner: 12 };

// Dowel holes: the least left between one and any opening, hole or pickguard edge; the least to the body's edge, where the
// outline is still to be routed; how close together two may sit; and the spread past which more gains nothing and only
// makes the add-on templates larger (all assumed).
export const DOWEL = { show: 3, inset: 8, apart: 90, spread: 180 };
