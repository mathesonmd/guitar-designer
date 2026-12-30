// What the information bubbles say about the settings that come from the lists in this folder. Each one tells the
// builder what to do: measure this, set it to that, watch out for this. Where a number came from is never said here
// (the owner's request, 24 December 2026): that is in the lists' own notes and in "Where the numbers come from".

export const NECK_HOW = {
  scale: 'Measure from the front of the nut to the middle of the 12th fret, and double it.',
  nutToHeel: 'Measure your neck from the front of the nut to the end of the heel. The pocket is placed by this number.',
  heelWidth: 'Measure across the end of the heel. The pocket is cut to this width.',
  heelCornerR: 'Hold a radius gauge or a drill bit against the corner of your neck’s heel. Enter 0 for a squared heel.',
  pocketDepth: 'Set how deep to rout the pocket. Deeper brings the strings closer to the body.',
  nutWidth: 'Measure across your neck at the nut. This and the heel’s width set the taper of the neck and its pocket.',
  boardPastHeel: 'Measure how far the fretboard runs past the end of the heel. Enter 0 if it stops there.',
};
const FITS = 'Pick the standard your neck was made to. Then measure your neck and correct the numbers here and under Heel and pocket before you cut.';
// The flush cover over a cavity in the back.
export const COVER_HOW = {
  thick: 'Measure the plate or wood your cover is made from. The recess is cut this deep, so the cover ends up level with the back.',
  ledge: 'Set how far the recess runs past the cavity. Leave room for the screws or magnets.',
  n: 'Set how many, then drag each one along the ledge on the drawing of the back. The cavity leaves wood under each.',
  inset: 'Set how far in from the edge of the recess the middle of each one sits.',
  post: 'Set how much wood to leave round each hole. Where the ledge is too narrow for it, the cavity bends round it. Beside a pot or switch there is less.',
  screwD: 'Make this just bigger than your screw’s thread. Countersink the outside of the cover if your screws have cone-shaped heads.',
  pilotD: 'Match this to the core of your screw, without its thread. Try it in scrap of the same wood first.',
  pilotDeep: 'Measure your screw and take off the thickness of the cover. This is how deep to drill below the ledge.',
  magnet: 'Pick the size on the packet of your magnets, across first and then thick. The holes in the ledge are made to it.',
  magD: 'Measure your magnet across. Drill a test hole in scrap: it should press in snugly or leave a little room for glue.',
  magT: 'Measure how thick your magnet is. Its hole is this deep, so it ends up level with the ledge.',
  mate: 'Make this as deep as the magnet or steel disc you glue in the cover. Check that each pair pulls together before the glue sets.',
  gap: 'Leave a little room all round so the cover drops in. Leave more if it will get a thick finish.',
  tipLong: 'Set how much of the cover’s length has nothing under it. The cover rocks where this ends, so shorter lifts the far end higher.',
  tipDrop: 'Set how much deeper the recess is at that end. Deeper lets you press it farther.',
  step: 'A slope is carved by hand or in 3D. A flat step is easier: one more pass with the same router bit.',
  finger: 'Make it wide enough for your fingertip.',
  notch: 'Set how far the notch goes below the ledge, so a fingertip can get under the cover’s edge.',
};
export const PRESET_HOW = {
  fender21: FITS,
  fender22: FITS,
  tele21: `${FITS} This heel is square, so square up the pocket’s corners with a chisel after routing.`,
  guitar: 'Measure your neck from the nut to the end of the heel, and how far the fretboard runs past the heel, then type both below.',
  strings: 'Measure your neck at the nut and at the end of the heel, and type both here and under Heel and pocket before you cut. Necks with this many strings vary from maker to maker.',
  bass: 'Pick the scale you want, then measure your neck and correct the numbers here and under Heel and pocket before you cut. Bass necks vary more than guitar necks.',
  custom: 'Measure your neck and fill in every number here and under Heel and pocket.',
};
export const BACK_HOW = 'Put calipers on a neck you like at this fret, fretboard included, and type what they read.';

const CHECK = 'Before you drill, check the holes on the drawing against your own bridge.';
const FERRULES = 'The string holes are 5/16 in at the back for ferrules: check that yours fit.';
const SPRINGS = 'Drill the two holes for the spring claw’s screws yourself: they are not drawn.';
export const BRIDGE_HOW = {
  none: 'Pick the bridge you are fitting. Its holes and routs appear on the drawing.',
  ...Object.fromEntries(['hipshot', 'tStyle', 'hipshotMetric', 'stratHardtail', 'stratHardtailModern', 'gotoh101'].map((k) => [k, `${CHECK} ${FERRULES}`])),
  ...Object.fromEntries(['teleVintage', 'teleModern'].map((k) => [k, `${CHECK} ${FERRULES} The plate around the pickup is not drawn, so check that your plate covers the pickup’s rout.`])),
  tom: `${CHECK} The tailpiece holes only mark the spot: drill them to fit your bushings. This bridge often needs a neck angle of 1-1/2 to 3 degrees, and an angled pocket cannot be cut here yet.`,
  ...Object.fromEntries(['bigsbyB7', 'bigsbyB3', 'bigsbyB6'].map((k) => [k, 'Screw its hinge plate to the end of the body, on the centerline. Lay it in place with the strings on before you drill, and see the checks for the plate’s holes. It often needs a neck angle of 1-1/2 to 3 degrees: an angled pocket cannot be cut here yet.'])),
  ...Object.fromEntries(['bigsbyB5', 'bigsbyB50'].map((k) => [k, 'It needs a flat top all the way under it. Lay it in place with the strings on, and check its four holes against the drawing before you drill. It often needs a neck angle of 1-1/2 to 3 degrees: an angled pocket cannot be cut here yet.'])),
  trem6: `${CHECK} ${SPRINGS}`,
  trem2: `${CHECK} ${SPRINGS}`,
  gotoh510: `${CHECK} ${SPRINGS} On a thin body, check that the block does not reach the back cover.`,
  vs100: `${CHECK} Measure between the studs above all: this one is sold in slightly different sizes. ${SPRINGS}`,
  floyd: `${CHECK} ${SPRINGS} The locking nut is not drawn either.`,
  floydRecessed: `${CHECK} ${SPRINGS} The locking nut is not drawn either.`,
  evertune: `${CHECK} Use a body 1-3/4 in (44.45 mm) thick. Cut the small ramp in front of the pocket and drill the back plate’s holes yourself: they are not drawn.`,
  ...Object.fromEntries(['headless6', 'headless7', 'headless8', 'headlessOwn'].map((k) => [k, 'Lay the bridge on the body with the strings on, then mark its screw holes from the bridge itself: they are not drawn. Leave room behind it for your fingers on the knobs.'])),
  guitarOwn: 'Measure your bridge’s plate and type it in. Mark and drill its screw holes from the bridge itself: they are not drawn.',
  wrap: CHECK,
  ...Object.fromEntries(['bassA4', 'bassA5', 'bassA5Wide', 'bassA6'].map((k) => [k, `${CHECK} The row of string holes is only for stringing through the body: leave them out if you load from the back of the bridge.`])),
  ...Object.fromEntries(['bassFive4', 'bassDual4', 'bassHeavy4', 'bassB5'].map((k) => [k, CHECK])),
  bassSolo: `${CHECK} Set the spacing between the strings below, and each bridge moves to its string.`,
  bassOwn: 'Measure your bridge’s plate and type it in. Mark and drill its screw holes from the bridge itself: they are not drawn.',
  jazzmaster: `${CHECK} Lay the tremolo on the body with the strings on to find its place.`,
};
const SADDLES = 'Set each saddle a quarter of the way into its travel.';
const PIVOTS = `${SADDLES} Then measure from the saddles forward to the pivots and type it here.`;
const HARD = `${SADDLES} Then measure from the saddles back to the string holes and type it here.`;
const COVER = 'Measure your springs and claw. Keep the cavity smaller than your cover plate.';
export const BRIDGE_PARAM_HOW = {
  frontAhead: `${SADDLES} Then measure from the saddles forward to the plate’s front edge and type it here.`,
  screwsBehind: `${SADDLES} Then measure from the saddles back to the screws and type it here.`,
  plateMargin: 'Measure from the middle of an outer string to the side of the plate.',
  fingerLong: 'Set how much room your fingers need behind the knobs. It is cut only where the body runs on past the bridge. 0 leaves it out.',
  fingerDeep: 'Go deep enough to get a fingertip under the knobs. 0 leaves it out.',
  plateLong: 'Measure the plate from front to back.',
  tip: 'Measure from the end of the body to the front end of the longer side arm, with the hinge plate held in place.',
  frontBehind: 'Measure from the middle of the bridge back to the front of the casting. Farther back bends the strings less.',
  tailDistance: 'Set how far behind the bridge the tailpiece sits. Farther back bends the strings less over the saddles.',
  stringsBehind: HARD,
  pivotAhead: PIVOTS,
  springWidth: COVER,
  springLength: COVER,
  recessFront: 'Go only as deep as the bridge needs here: the studs need the wood.',
  recessRear: 'Go deep enough for the back of the bridge to tip down when you pull up on the bar.',
  move: 'Leave this at 0 to put the front pair of holes on the scale line, where this bridge is made to go.',
  studsBehind: 'Leave this at 0 to use your compensation alone. Raise it if your bridge needs its studs farther back.',
  tremBehind: 'Lay the tremolo on the body with the strings on, mark its place, and measure from the bridge posts to the front of its cavity.',
  tremDepth: 'Measure how far the tremolo reaches below its plate, and go a little deeper.',
};

export const PICKUP_HOW = {
  type: 'Measure your pickup and compare it with the rout on the drawing. If it does not match, choose Custom rectangle and type your own size.',
  custom: 'Type the length, width and corner radius your pickup’s maker recommends.',
  depth: 'Measure how far your pickup reaches below the top of the body, with its wires and springs. Go a little deeper than that.',
  tube: 'Hold the pickup beside the body with as much of its tube showing as you want. Measure from the top of the wood to the bottom of its bracket.',
  legs: 'Measure how far the mounting legs and height screws reach below the bottom of the pickup. That is the extra depth.',
};

// Pots, switches and jacks, by what is being measured
export const PART_HOW = {
  dia: { pot: 'Measure across the pot’s case. The solder lugs stick out past it on one side, so leave room for them.', jack: 'Measure across the widest part of the jack, with a plug in it.', switch: 'Measure across the widest part below the panel, solder lugs included.' },
  box: 'Measure the body of your part below the panel, solder lugs included.',
  depth: { jack: 'Measure how far the jack reaches below the panel, with a plug in it.', other: 'Measure from the underside of the panel to the lowest point of the part, solder lugs included.' },
  hole: 'Measure across the threads of your part. Make the hole just big enough to pass them.',
  slot: 'Measure how far the lever travels, and make the slot a little longer.',
  bush: 'Measure the threads above the part’s body. At 0, nothing checks that they come through the panel.',
  knob: 'Measure across your knob. The build checks use it to spot knobs that touch.',
};
export const partHow = (what, kind) => { const t = PART_HOW[what]; return typeof t === 'string' ? t : t[kind] || t.other || t.pot; };

export const PLATE_HOW = {
  thickness: 'Measure your pickguard sheet with calipers.',
  screws: 'Set how many screws you want. One that would land in a rout moves to solid wood by itself.',
  edge: 'Set how far the plate stops short of the body’s edge, or of its roundover, bevel or binding.',
  lift: 'Set how high the pickguard stands above the flat middle of the top. Check that the strings clear it with the bridge at its lowest.',
  gap: 'Set the gap to leave where the plate goes around the neck, the pickups and the bridge.',
};
export const ROUT_HOW = {
  room: 'Set the space to leave beside each part. Solder lugs and wires need room too.',
  r: 'Set this to the radius of your router bit, or larger.',
  under: 'Set the space to leave under the deepest part.',
  rim: 'Set how much of the plate should rest on wood all the way round.',
  post: 'Set how much wood to leave around each screw hole, so the screw bites into solid wood.',
  depth: 'Go deeper than your deepest part, and check how much wood is left on the other side.',
};

export const SETUP_HOW = {
  fretHeight: 'Use the crown height your fret wire’s maker gives, or measure a fret.',
  action12: 'Set the gap you like between the string and the top of the 12th fret.',
  nutSlot: 'Set how far the strings sit above the tops of the frets where they leave the nut.',
};
export const SADDLE_HOW = {
  min: 'Lower a saddle all the way, then measure from the body to its top.',
  max: 'Raise a saddle as far as it safely goes, then measure from the body to its top.',
  target: 'Set the height you want the saddles at when the guitar is set up. Halfway leaves room to adjust both ways.',
};

// The fretboard's settings, by their names in the Fretboard Designer
export const BOARD_HOW = {
  preset: 'Pick the one closest to yours to fill in its sizes. Then change what is different.',
  nutSpread: 'Measure on a nut you like, from the middle of one string slot to the middle of the other.',
  nutSpreadEach: 'Measure on a nut you like, from the middle of one string slot to the next.',
  nutSpreadWhole: 'Measure across the whole fretboard at the nut.',
  saddleSpread: 'Measure on your bridge, from the middle of one saddle to the middle of the other.',
  saddleSpreadEach: 'Measure on your bridge, from the middle of one saddle to the next.',
  saddleSpreadWhole: 'Set how wide the fretboard’s edges would be if they ran on to the bridge.',
  overhangBass: 'Set how much fretboard to leave outside the bass string. Too little and the string slips off the edge.',
  overhangTreble: 'Set how much fretboard to leave outside the treble string. Too little and the string slips off the edge.',
  spaceAfterLast: 'Set how much fretboard to leave after the last fret slot.',
  tangWidth: 'Measure the tang of your fret wire, and match it to the saw or bit you cut with.',
  slotRelief: 'Set how much solid wood to leave at each end of the slot. Trim the fret’s tang back by the same amount.',
  inlayDotDia: 'Measure your dots with calipers. Match the size to a drill or bit you have.',
  inlayDoubleSpacing: 'Set the distance between the middles of the two dots.',
  inlayBlockInset: 'Set how much wood to leave between the inlay and each edge of the fretboard.',
  inlayBlockLen: '0.5 fills half the gap between two frets. Lower it to leave more wood beside the slots.',
  inlayTrapTaper: '1 makes a plain block. Lower it to narrow one end more.',
  inlaySideDia: 'Measure your side dot rod, and match it to a drill you have.',
  radiusNut: 'Set this to the radius of your sanding block. A larger number is flatter.',
  radiusTail: 'Use the same radius as at the nut, or a larger one to flatten the fretboard as it goes up.',
  boardThickness: 'Measure your fretboard blank at its center after it is sanded to its radius.',
  spaceBeforeNut: 'Set how far the wood runs past the nut line. It has to be longer than the nut is thick.',
  nutThickness: 'Measure your nut blank with calipers. This is the width of its slot.',
  nutZeroGap: 'Set how far behind the zero fret the nut sits.',
  endRound: 'Measure the corner on a neck you like, or match it to your router bit.',
  endCurve: 'Set how far the middle stands out past the corners. A number below 0 makes a hollow curve.',
  bindingWidth: 'Measure the thickness of your binding strip.',
  compTreble: 'Set how far behind the scale line to place the treble saddle. Fine-tune it by ear once the guitar is strung.',
  compBass: 'Set how far behind the scale line to place the bass saddle. Thicker strings need more.',
  bridgePinSetback: 'Measure on your bridge from the saddle back to the middle of the pins.',
};

// Cutting the body on a CNC router (the Aspire window)
export const CAM_HOW = {
  blankW: 'Measure your blank. Leave this as it is to see the smallest size that works.',
  blankL: 'Measure your blank. Leave this as it is to see the smallest size that works.',
  dowel: 'Match the dowels you have. The bit that is closest to this size makes the holes.',
  dowelInto: 'Set how deep the dowels go into your spoilboard. Check that your bit can reach through the blank and this far past it.',
  rough: 'Measure your roughing bit. The outline is cut with it too.',
  finish: 'Measure your ball nose bit.',
  small: 'Set this to a bit no bigger than the corners of your neck pocket. Check that it can reach the depth in the list.',
  tabs: 'Set how many small bridges hold the body in the blank until you saw it free. Four is a good start.',
  tabLen: 'Go longer if the body moves as it is cut free.',
  tabThick: 'Thinner is easier to cut away. Thicker holds better.',
  past: 'Go just far enough to leave no skin of wood at the bottom.',
  leave: 'Set how much the roughing bit leaves for the ball nose to clean up.',
  safe: 'Set this higher than anything standing above the blank, such as clamps.',
  finishStep: 'Go smaller for less sanding. Halving it leaves ridges a quarter as high and takes twice as long.',
  skin: 'Leave a little for one light pass round each wall. Set it higher if the walls come out rough.',
  passes: 'Start with Follow the shape. Try With the grain if the passes leave fuzzy or torn wood.',
  oneWay: 'Turn this on if you see a stripe on every other pass. It takes longer.',
  wall: 'Start with Conventional. Try Climb on a scrap if the walls come out torn.',
  bits: 'Copy these from the tool list you use now. Use numbers you have already cut this wood with.',
  changer: 'Turn this off if you change bits by hand. Each bit then gets its own file.',
  control: 'Pick Centroid CNC12 if that is the program on your router’s computer. The files then follow Avid CNC’s own format for it, and the bit goes all the way up before it crosses to a new cut.',
  lengths: 'Leave this on if your control keeps a length for each tool. Check the first lines of a file it already runs: look for G43 after the tool change.',
  centroidLengths: 'Leave this off if the files your router runs now have no G43 after M6. Turn it on if they do.',
};
