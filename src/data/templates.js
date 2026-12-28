// Sizes used to lay out the routing templates (not the guitar). Each has a basis, like every built-in number.
import { MM_PER_IN as IN } from '../core/units.js';

// Around the enclosed neck pocket, from the Black Chapel J-style neck pocket template: the opening runs 74 mm past
// the body's edge so the bit starts and leaves clear of the wood, with a 17 mm rim beyond it and about 45 mm of
// template on either side to carry the router. The notches beside it are filled to a 40 mm radius (assumed).
export const POCKET_SHEET = { runout: 74, rim: 17, side: 45, fill: 40 };

// Slots to scribe through: 1/8 in wide is the owner's own; how long each dash is and the bridge between dashes are assumed.
// On a template used from both sides the back's lines have shorter dashes, to be told apart with the template turned over;
// `join`: slots for the two sides that come nearer than this are run together, as a thinner wall would snap (assumed).
export const SCRIBE = { width: IN / 8, dash: 25, gap: 12, wall: 3, back: { dash: 11, gap: 9 }, join: 1.5 };

// A small add-on template: solid material kept around its opening for the router, and around each dowel (assumed).
export const ADDON_SHEET = { side: POCKET_SHEET.side, dowel: 15, corner: 12 };

// Dowel holes: the least left between one and any opening, hole or pickguard edge; the least to the body's edge, where the
// outline is still to be routed; how close together two may sit; and the spread past which more gains nothing and only
// makes the add-on templates larger (all assumed).
export const DOWEL = { show: 3, inset: 8, apart: 90, spread: 180 };

// Dowels on tabs outside the body: the solid left between the hole and the body's edge, round the rest of the hole, and
// the radius where the tab's sides run into the body, large enough for a 3/4 in bit to follow (all assumed).
export const TAB = { gap: 6, rim: 9, fillet: 10 };

// Lettering heights. Every label in a set has one height, the first of these at which all of them fit; the title blocks
// have one of their own, and so do the small patterns for pickguards and plates (all assumed).
export const LETTER = { label: [4.5, 4, 3.5, 3], plate: [3, 2.6, 2.2], title: [3, 2.6, 2.2, 2] };

// The short slot that points at the deepest spot on the edge of an arm or belly cut, and the least depth worth one (assumed).
export const DEEPEST = { length: 22, least: 0.5 };
