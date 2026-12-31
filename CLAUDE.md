# Black Chapel Guitar Designer: working rules

A one-page web app for Black Chapel Studios. People draw a solid-body guitar, fit an off-the-shelf
bolt-on neck, place pickups and hardware, and save true-size routing templates (DXF, SVG, tiled PDF).
It is a sibling of the Fretboard Designer and keeps the same branding. `README.md` covers the layout
of the code and the template conventions; read it before changing either.

## The owner's standing rules

The owner builds guitars and teaches guitar building; he is not a software engineer. People cut wood
from what this app produces, so these rules carry more weight than speed.

1. **No number without a source.** Every built-in dimension lives in `src/data` with a basis tag
   (`published`, `scaled`, `shop`, `assumed`) and a key into `src/data/sources.js`. Never invent a
   dimension or a shop convention. If no source exists, tag it `assumed`, let the amber mark show in the
   app, and if it affects fit add it to the "measure before you cut" list.
2. **Nothing half-finished presented as done.** If a feature is an approximation, the screen says so
   in plain words. If it cannot be done properly yet, leave it out and list it under "Not built".
3. **Report every change in three groups:** tested (what was actually run), reasoned but not tested,
   and assumed. Do not blur them.
4. **American English** everywhere: center, gray, mold, color, millimeters.
5. **Plain labels.** No shop shorthand ("op", "bore") and no programmer names on screen. A label says
   what the thing is or what it does.
6. **Explain in plain language.** When he has to do something himself, give the exact steps.

## Before saying a change is done

    npm test                  # 513 geometry and export tests (many of them build a CAD solid)
    npm run build
    node test/interact.mjs    # 87 click-through steps in headless Chromium
    node test/viewer.mjs      # 25 checks of the claude.ai artifact build

All must pass. Add a test for every new behavior and for every bug fixed. The two browser scripts need
Playwright with Chromium, which is not in `package.json`: Anthropic's cloud sessions have it installed;
on another machine install it first.

When an export changes, also run `python3 tools/check_exports.py` after the click-through. It re-reads
the files the page really saved with its own DXF, SVG and STEP readers, sharing no code with the app. That
is how the pocket width, hole diameters, curve agreement and the STEP file's holes and pocket floors were
confirmed. If the `gmsh` Python package is installed it also opens the STEP file with a second program.

## The screen (owner's request, 23 December 2026)

- In his words: "the sidebars are full or explainer text and it just looks messy and cumbersome"; "simplify the menus, order
  them and lead the user through the design process, minimize explanatory text into information bubbles, and lighten and
  modernize the UI so it doesn't look so AI created". He named gridfinitygenerator.com/en/box and LuthierXpert as models.
- README "The screen" has the design. When adding a setting: put it in the stage where a builder would look for it, put its
  explanation in a `Tip`, never as a paragraph on the panel, and keep a plain note for what must not be missed (a problem,
  something left out of a file, a number not entered). The "assumed" mark stays visible on the panel.
- 24 December 2026, about the bubbles: "Many of them don't really tell the user what to do and the 'source' part is not necessary. They
  don't have context on that. Just make the info bubbles useful instructions or leave them out." So a bubble says what to do (measure
  this, set it to that, watch for this) in a few short sentences, or is not there. No sources, tags, history or "not built yet" lists in
  one. Sources go in `src/data` and must show in the "Where the numbers come from" window: a new number needs both. The words for the
  lists are in `src/data/howto.js`; `test/howto.test.mjs` and a click-through step read every bubble.
- 24 December 2026: the checks "should toggle off or at least minimize into a thin bar maybe with warning triangles that pop up letting
  the user know they can open the side dialog to see more information": `src/ui/CheckStrip.jsx`. Only problems to fix pop up, each once.
- A stage should fit about one screen with its groups as they start. One accent color; no gradients, glows or decoration.
- File inputs belong in a group's `action` or a group that is open when they are used: a folded group is not on the page.

## Geometry

- Everything is millimeters inside the app. Inches are a display choice, and a choice of unit for the CNC
  files (DXF vectors and STL), which are scaled as they are written. STEP is always millimeters.
- x = 0 is the centerline, +x is the treble side (seen from the front, neck up).
- y = 0 is the scale line, exactly one scale length from the nut. +y points to the neck.
- z = 0 is the back face.
- A mirrored outline stores only the bass half.

## 3D: two solids, kept in agreement

- `src/model/solid.js` is a stack of flat slices. It drives the 3D picture and the weight, and never fails.
- `src/export/step.js` is the true CAD solid for the STEP file, built by OpenCascade through replicad.
  The STL is a mesh of that same solid (facets within 0.02 mm), not of the slices.
- The owner cuts guitars from Vectric Aspire, which opens STL but not STEP. He prefers STEP where a
  program takes it. Keep both.
- He always cuts pockets from 2D vectors, never from the 3D model. `src/export/cnc.js` writes those
  vectors (finished edge, true position, back file mirrored across the centerline, one layer per kind of
  cut named with its depth). The 3D model can leave pockets and holes out so it carries only contours.
  Ask him before changing the layer naming or the mirroring.
- He designs from scratch in metric, but most classic designs are imperial: every file and screen must
  work in both.
- Hole depths for bridge hardware are never built in (his decision): they vary too widely. The builder
  enters them (`design.bridge.depths`, by group); until then the hole is a circle with no depth.
- Vectors and model must share one bounding box, because Aspire users center each import. Keep guide
  lines and anything else inside the body outline's box.
- The owner's picture of the contours (November 2026): the arm bevel is what a wide flat sander leaves
  when the body is rolled against it, so it is curved in one direction only and straight in the other;
  the belly cut is a wide, short cone removed like a boolean cut, with a short smooth transition.
  Do not make the arm bevel doubly curved by default.
- The bevel around the top edge (`src/model/edgebevel.js`, `g.bevelEdge`) defines its surface once, as
  sections that pair up point for point; both solids join matching points with straight lines, so they
  agree to about 0.002%. The owner's first sample had a wavy inner line: the line must be a smooth curve
  through the moved points (never the outline's own handles carried across), and widths must blend
  smoothly between points. `test/stepbevel.test.mjs` checks for kinks and for wobble.
- Never save a CAD solid unchecked. `buildBodySolid` takes `expectVolume` (the sliced solid's volume for
  the same body) and refuses, or falls back, when they disagree. OpenCascade has silently returned wrong
  solids three times so far: overlapping pocket cutters, a purfling channel on the bevel's crease, and a
  fully rolled bevel that only touched the top face. Avoid cuts where two surfaces merely touch.
- Do not cut the purfling channel in the CAD solid along the bevel's crease: OpenCascade returned flawed
  solids, wrong volumes and a crash on some outlines, and took about 20 seconds when it worked. The 3D
  view derives the body with a coarser outline (tol 0.1) than the files do: anything that measures
  against the outline polygon must allow for that, or the picture and the file will differ.
- The neck (`src/model/neck.js`) is cross-sections along its length; the CAD solid joins them with
  straight lines and must match their volume within 1.5%. Draw every cross-section with the same pieces,
  point for point, or the skin fails. After dozens of builds in one process the engine starts failing on shapes it
  normally builds (the neck tests have their own file for that reason); the dialog tells people to
  reload the page.
- The neck pocket (owner's rule, 22 November 2026): "the neck pocket should always follow the contour of
  the fretboard shape... It should always be a direct cutout of the overlying fretboard shape", and the
  body's corners there "snap to the edges of the fretboard". The pocket's sides are the neck's taper; there
  is no separate pocket width (`mouthWidth` is gone). Corner points within 3 mm of the pocket's edge are
  seated on it (`seatedCorner`, `seatOnPocket` in `design.js`); smooth points are never moved. The starting
  shape is his own double-cut, sent the same day (he called the old one "weird around the cutouts").
- Bodies are drawn to the fretboard's edge, so the pocket's wall often lies on the body's own edge (a
  seated corner; the T-style's whole treble side). That is a touching cut. In `step.js` the pocket's cutter
  steps 1 mm outward where the body's edge comes within 0.1 mm of it (`clearOfEdge`); a straight outline
  edge between two sharp corners is never rolled (`squareEdges`, said in the save dialog); the binding
  channel's cutter goes in as two overlapping pieces. Each was a silent wrong solid first:
  `test/pocket.test.mjs`. After any change to the pocket or the outline's corners, build all four
  starting shapes at 1 mm and 1/8 in roundovers, with and without contours, and check the STL for holes.
- Contours live in `solid.js` as depth functions (`bevelPlane`, `bevelProfile`, `bellyDish`); `step.js`
  builds its cutters from the same profile pieces, so change the math in `solid.js` first. The belly rim
  blend is the one place the two differ on purpose: true rolled radius in CAD, close approximation in the
  slices, stated on screen. The arm bevel never cuts past either end of its line, in either solid.
- `test/step.test.mjs` holds their volumes within 0.1% of each other. A new contour or cut goes into both,
  and that test is how a mistake in either one shows up. Check volume after every engine change: a faster
  way of cutting pockets once gave a body 7% too heavy with no error at all.
- No depth without a source applies here too: a hole with no recorded depth is left out of the STEP file
  and named in the save dialog, never drilled to a guess.
- The neck's headstock (owner's decision, 13 November 2026): angled with a volute first (built), its
  outline drawn in the app the way the body outline is; a flat (Fender-style) headstock is needed as well
  (built 14 November 2026).
  The drawing edits whichever outline the selection names (`sel.of === 'head'`); the headstock's points
  are stored from the nut line and shown `g.nutY` higher.
  He said the first neck models "look really good for a first try".
- He called the first headstock "unusable": a slab stuck on a shaft, "glued to the other with no shaping".
  The second still looked to him "like 3 independent shapes, each with a clunky transition": a seam at
  the nut and a step where the flat began. His picture of it (13 November 2026): the back of the neck and
  headstock is one surface; the volute is highest on the crown of the back and runs out completely flat
  into the sides of the neck (no raised seam at the neck's edge); its slope toward the heel can be
  shallower than its slope toward the headstock; its heel side is rounded like a U for the hand; many
  have a peak under the nut; a Fender neck is "more of a transition to the headstock shape".
- How the neck is built now (`neck.js`, `buildNeckSolid`): cross-sections every 1 mm where the shape
  changes, joined by straight lines, with the heel block and the flat of the headstock stitched on edge
  to edge. No cuts, no fuses. Do not go back to a smooth loft through many sections (it rippled on some
  settings and still passed the engine's validity check), to trimming a lofted surface with cuts (wrong
  one time in three), or to fusing blocks on (flawed one time in four). After any change to the neck,
  run a sweep of randomized settings, not just the starting neck.
- After the third version he said "getting closer on the volute" and sent photos of tongue and dart
  volutes: a flat with a crisp U or pointed edge standing on the back of the neck, a cove outside it.
  That is the "Tongue" volute shape (`head.tongue`). He would model this in CAD by drawing several guide
  lines and lofting between them, and asked for the side view next: built (`head.side`, the side view
  editor). Then both the tongue's outline as a drawn line (`head.tongueLine`, the tongue outline editor)
  and the flat Fender-style headstock (`head.kind === 'flat'`: level, face stepped down, a scoop from the
  nut) on 14 November 2026.
- He found the drawn side view "wavy in places and you can't fix it" and asked for Bezier curves
  (17 November 2026): both drawn lines now have handles on every point (`handleCurve`, `lineEdit.js`).
  A point without its own handles keeps the automatic smooth line.
  His first try of them: "they aren't right. They should be tangential to the line". Two causes, both
  fixed: handles were drawn without the slope of the plain line under them, and the neck was not built
  to exactly the curve shown (sections past the nut lean). Now every section's crown lies on the drawn
  curve (`head.centerOut`, tested by `onCurve` in `test/neck.test.mjs`) and a handle lies along it.
  Check any change to the side view by measuring, on the picture, the angle between a handle and the curve.
- Tuner holes (his go-ahead, 17 November 2026): from numbers, in the headstock's own vector file
  (`...-cnc-headstock.dxf`, a third file in the pack, layers `HEADSTOCK_OUTLINE`,
  `GUIDE_CENTERLINE_AND_NUT_LINE`, `THROUGH_TUNER_<size>_HOLE`). He has not yet seen that file or its
  layer names: ask before changing them, as with the body's. The hole size has no source (assumed, on
  the measure-before-you-cut list).
- Truss rod channel (asked for 23 November 2026, "the nut slot and truss rod channel next"; his answers:
  a two-way rod, the adjusting end as a choice in the app). `src/model/truss.js`. He said to take the
  numbers "from the fretboard designer", but the Fretboard Designer has no truss rod at all, so no size is
  built in: every number is 0 (not entered) and nothing is drawn or saved until width, depth and length
  are typed. It is in the neck's own vector file (`...-cnc-neck.dxf`, layers `NECK_OUTLINE`,
  `GUIDE_CENTERLINE_AND_NUT_LINE`, `TOP_TRUSS_ROD_CHANNEL_<w>_WIDE_<d>_DEEP`,
  `TOP_TRUSS_ROD_ADJUSTER_POCKET_<w>_WIDE_<d>_DEEP`), not in the 3D model. He has not seen that file or
  its layer names: ask before changing them. If he gives the sizes of the rod he uses, they go in as
  `shop` numbers with a source.
- His four-part list (22 December 2026), all built 23 December. In his words: six-in-line tuners "need to fall in line
  with the strings. The post of the tuner should align on its treble side with each string's line" (other side when
  reversed): `src/model/tuners.js`. The back of the neck must "smoothly transition into the heel, only becoming squared
  off just as they meet the body", and the volute was "almost pyramidal ... rather than a wider, U-shaped area that
  cradles the rounded area between the thumb and first finger": `neck.js`, drawn as one skin by `neckmesh.js`. The truss
  rod needs "a way to see the truss rod channel in 2D and 3D to manually adjust it, especially near the adjuster barrel
  or wheel": `src/ui/TrussView.jsx`, and the channel is cut in the 3D picture. Controls need "exact sizes and depth of
  pots and switches with a graphical representation", a pickguard that shows "how that would then dictate how the routs
  ... would need to be placed", and to "upload an SVG of the same and place it": the next entry.
- Controls, plates and routs (`src/model/controls.js`; README has the design). A part on a plate has its hole in the
  plate, never in the wood. No S-style pickguard is built in: no published figures were found, so people draw one or
  load a file. The T-style plate's length, width, thickness and spacings are published; where the parts sit along it is
  assumed. Solder lugs, wires and an inserted plug are not in the fit numbers, and the screen says so.
- 23 December 2026, with a sketch: the volute "is a complex, lofted shape. It is essentially a U-shaped line with the bottom of
  the U representing the high spot on the volute and the upper arms of the U transitioning into the sides of the headstock", and it
  "needs some 3D granular controls". His sketch, from the side: a ramp up from the neck, a sharp peak under the nut, a hollow cove
  onto the headstock's back. Built as the "U ridge" (`ridgeSurface` in `neck.js`, `src/ui/VoluteView.jsx`), the start for new designs;
  older designs keep the shape they had. Do not let the crest wander between the points of a cross-section, or its line goes ragged.
- Same message: a pickguard "should also cut out around the body the same way and not run off", "move inward far enough to not sit
  over the roundover at all with a margin", and in the horns "crop to their shape, minus any roundover": `flatTop` in `controls.js`.
- Same message: "some sort of French curve like tools ... like construction line guides, only rounded shapes": the drafting curves
  (`src/model/curves.js`; README). Guide lines only: they must never reach a file. No maker's French-curve set is copied.
- His fourteen points (24 December 2026), all built that day. In his words: binding "you don't see it on the actual model, just its gap";
  the fret where the neck joins the body "is mostly just for acoustics and should be turned off by default"; trapezoids "wider at the
  top than the bottom as well", and "upload an SVG of an inlay or multiple inlays and have them laid out (i.e. PRS style birds)"; on
  changing the volute "keep it in the same view"; the 3D controls should be like the Gridfinity generator's, "intuitive and I was able to
  use them without thinking"; "the tuner layout and headstock shape should be next to each other"; better starting headstocks (six in a
  line, in the old Bigsby and Spanish-guitar family) with the French curves there too; "many more bridge options", "all the bass pickup
  options you can find", "an extensive list of pots and switches", "default pickguards from the guitars listed on Electric Herald";
  "pickguard screws should avoid routs automatically, not be static"; "bevel controls should have the same Bezier options as all other
  contour drawings have". So: no acoustic setting on by default, and every line that can be drawn gets the full set of point tools.
- Bridges, bass pickups, parts and pickguards (24 December 2026): README "Bridges and pickups" and "Controls, plates and routs". Numbers
  marked "scaled" were measured off Warmoth's diagrams. Warmoth's, StewMac's and Fralin's sites turn away scripted downloads of their
  pages: do not work around that. Headstock and pickguard shapes are original drawings; keep them so. After any change to a bridge's
  routs, `test/bridges.test.mjs` builds each one as a CAD solid.
- The nut: he pointed out that "the fretboard designer already has a function to cut a nut slot", then
  asked (23 November 2026) to "read the nut from the Fretboard Designer file and draw it". Built: loading
  a Fretboard Designer build file stores `design.neck.nut` (thickness, a zero fret's gap, where the
  fretboard ends: `nutMount` 'flush' or 'shelf'), and the nut and the board's end are drawn. No nut size
  is built in, nothing is cut for it in the neck, and it is in no file.
  Then "make the scoop and truss rod pocket follow the nut" (same day): with a nut loaded, the flat
  headstock's scoop and the truss rod's headstock-end pocket start at the end of the fretboard
  (`boardPast` beyond the nut line), not at the nut line. The pocket's length is now what is left open
  past the fretboard.
- Room for the nut (26 December 2026), in his words: "no compensation for the length of the neck and the start of it angle to
  allow space for the nut to rest beyond the end of the fretboard ... A floating nut right at the angle with nowhere for it to
  mount. The angle should begin where the fretboard ends by default, including the space for the nut to rest, or further if
  specified." So every headstock, angled or flat, begins at `neck.headY`, and everything about it is measured from there. With no
  fretboard the nut is 1/8 in, the Fretboard Designer's starting value (assumed): this replaces "no nut size is built in".
- Number boxes (`Len`, `Num` in `widgets.jsx`) write nothing unless typed in. Before that, a box that
  still held focus could re-apply its old text after another control changed its value (a thickness
  typed, then a profile picked): it showed up as a click-through step failing one run in three.
- The Smooth / Corner / Delete bar must never cover the line being adjusted (his complaint, twice; 24 December 2026: "never over
  any part of the line being adjusted", with "a small tab on end so it can be dragged out of the way"): `barPlace.js` finds the clear
  place and `PointBar.jsx` is the one bar for every drawn line. A new editor uses it and hands it its lines.
- His four changes (24 December 2026, second message), all built that day: the point bar; binding "wrap around the end of the
  fretboard whether it is curved or has squared off ends" (`src/fretboard/ends.js`); "a printable template with graph outlines in
  metric or imperial and reference markers for scale" to draw on, photograph, see behind the guitar and trace from "black sharpie",
  "kind of like what Shaper Trace does" (`gridsheet.js`, `sheet.js`, `marks.js`, `trace.js`); and drafting curves that push a line
  "like a smooth deformation is occurring and would spring back if I pull it back" (`push.js`, `shaping.js`). README has each design.
  After a change to `push.js`, try hundreds of random pushes: look for lines that cross themselves, pinches, and jumps between
  one half millimeter of drag and the next.
- Bevel sections (26 December 2026), in his words: the bevels around the edges work great, "but where we need some more flexibility is
  around the cutaways. Oftentimes, those can be deeper than the bevels on other parts of the body. Or they need to be modeled just
  completely separately. We need a solution for multiple sections of bevels, some going deeper, some going shallower, period."
  So a section is blended in or a cut of its own: `src/model/bevelsections.js`; README "The 3D model". After any change to it, build a
  few dozen random bodies with sections as CAD solids: the engine hands a body back uncut, with no error, about one time in ten.
- Same message, on drawing a pickguard: "it was difficult to get straight horizontal or vertical lines, which normally we need around
  the bridge and pickups ... a grid in the background that you can snap those points to, or just some way to be able to design more
  cleanly ... I love the Bezier curves, but they need some way to also snap and clean them up": `src/model/snap.js`; README
  "Drawing cleanly". A new editor of points uses it. Clicking a side of a line already being edited picks that side.
- The back and the heel (26 December 2026), in his words: "let's add the same options for the back. Also we need to start adding a way
  to curve the area where the heel of the neck meets the body. Most custom guitars shape this and add holes for screws and inset
  countersunk washers that may be at different heights to account for the contour and make a smooth transition. This makes reaching the
  highest frets more comfortable." The back runs through the top's own code (`backside.js`): fix a bevel once, in `edgebevel.js` or
  `bevelsections.js`, never in a copy. The heel is `heel.js`; washers in `data/washers.js`. README has each.
- Heel shapes (26 December 2026), with six photos of built guitars: "this is a good start on the back, but we need more organic shaping
  options, kind of like the volute, and we need to be able to see a back view, uncluttered with the pickups and pickguard, etc. ... In a full
  CAD program this is a complex shaping relying on multiple lines drawn along intersecting planes and then joined together in a solid."
- His answer to the first version of that, the same day, with a sketch: "Trying this heel editing and it goes from bad to really bad pretty
  quick. So what I meant by lines making the contour is you would draw one line (green) where the contour starts, which should default to the
  outside guitar profile and remain locked there. The second line would be where it finishes tapering into the back of the body (red) and
  the yellow lines would describe the curvature when seen from the side." Built as exactly those three lines (README "Neck heel contour").
  Never give green points of its own, or the back an outline of its own: that is what fell apart. A line stops, it never tangles. After any
  change, drag it hard on all four bodies (`test/heelshape.test.mjs`), build them (`test/heelsolid.test.mjs`), and look at the 3D view.
- His next word on it, the same day: "It's a lot better. We are on the right track. However, when I try the Shape it in 3D mode it gets all
  weird again", with a ragged green line and a crease beside the neck. The surface is now one settled skin (`heelfield.js`; README). Do not go
  back to joining green to red with straight lines. The tests had allowed the depth along green to be 5 mm out: measure smoothness, not only
  that nothing crosses.
- Routing templates (27 December 2026), in his words: "I like to make the neck pocket fully surrounded so the router base has plenty of
  support. I usually make a template with the neck pocket, pick up and control cavities and drill holes for the bridge, then a second
  template for the whole body outline. I line them up with alignment holes for dowels and a center line. I hide the alignment holes under
  the pickguard if possible. This allows also the ability to make smaller templates to just rout other pickup hole or bridge options";
  "larger labels with arrows pointing to each pocket with the depth they should be routed. I also want my branding on each one. If there
  is a belly or arm cut or bevels, I put small 1/8" cut out dashes so you can scribe them on the guitar body through the template." Built
  that day; README "Template conventions". He sent a photo of a StewMac set as a pattern only: copy none of its artwork. Dowels must never
  move by themselves once a template may have been cut from them. After a change, look at all four bodies with every contour on.
- His next word on them, the same day, with his logo as three SVG drawings (`src/assets/logo`): "make the lettering for the labels a little smaller
  so it can always fit and be consistent" (one height for the whole set, `LETTER`); "scribe a line pointing to the deepest spot it would
  be cut had it been cut perfectly true to the 3D model so they can mark the side of the guitar at that point and draw their side
  reference line for shaping" (`deepest` in `templates.js`); and, for a guitar with direct mount pickups, no pickguard and rear mounted
  electronics, "guide dowels just outside the outer body contour ... a bulge out at two locations, usually ... at the centerline on the lower
  bout and the side of one of the upper horns with room for a 1/4" dowel hole. This would later be cut off the guitar": `dowelPlace: 'tabs'`.
- Photos (27 December 2026), as he sets out to copy a boutique guitar with the app: "I need an easy way to scale it as a ghost image. How
  about an importer that you can then tell the scale length of the guitar in the image, then place a guideline at nut, the 12th fret and
  the bridge and it will accurately scale it and place it as a faded ghost image." README "Copying a guitar from a photo".
- His five points from that copying (27 December 2026): "It is very laggy so editing points is slow"; "no template and just put in a bunch of
  points at all the major junctions and bends and then edit them"; a pickguard drawn as "a loose blob of points, then commit to the edge
  clipping and have the points then trim to the clipped area"; screws "draggable and placeable"; "draw a line that cuts the pickguard into
  two pieces and the control plate takes on a light grey color, and is rendered as chrome"; and "Laid back headstocks need to be drawn
  flat, but then rendered as angled ... when reshaping the headstock, the photo need to compensate for this". README "Drawing over a photo,
  point by point" and "Controls, plates and routs". Nothing slow may run on every pointer move: put it behind `calm` or `settled`.
- 28 December 2026: pickguard screws need to "snap ... to a fixed distance from the edge so they all end up with a consistent distance"; with a
  flat neck plate "we need to be able to stop the round over before it gets to where the rear plate would land ... they would taper off the
  round over before the heel and then just do a small roundover to accomodate the flat neck plate": README "Flat neck plate". A "weird
  rendering issue" across a cutaway was the 3D picture's triangulator, never the files. "I'd like to be able to apply colors to render":
  built. "How do we go about getting more accurate and realistic hardware models and knobs?": he was told that common parts will be modeled
  from real measurements, starting with those on the guitar he is copying, and that a maker's STEP or STL could be loaded for the picture.
- 28 December 2026: "The photo should have fade controls. You should be able to turn off the pickguard to see the cavities below." Both are in
  the Show menu, which the drawing and the 3D picture share (`show` in `App.jsx`). A long file name must never push a control off a panel.
- Same day: "It would be nice to have the cavities crop to inside the plate and pickguard, also leaving wood for the screws, so you can easily
  create them and be sure they are covered and can be screwed in solid. Let's have the option to make a cavity that is an inward offset of the
  control plate and/or pickguard, with points that can be further refined": `src/model/underplate.js`; README "Controls, plates and routs".
- 28 December 2026, five points: "The templates can combine the 2nd and third ... noting which side they would be on (mainly for the tick marks). Also,
  the user should be able to edit any of the text on them and add custom text. They cannot remove our branding when creating free templates (at some
  point we may offer paid templates they can make without branding)"; "more routing options for pickups, including for bass pickups" with "appropriate
  holes in the pickguard for single coils that are mounted to pickguard"; "carved tops ... I can see topo lines that can be easily adjusted"; "semi-hollow
  builds with flat or carved tops and F-holes, both traditional shaped and custom"; "bass guitars in the most common scale lengths, whatever number of
  strings users want. When starting a new guitar/bass, it will ask which they want and tailor the UI to only offer appropriate hardware options".
- 28 December 2026, six points, with drawings, a 3D model and pictures: lipstick pickups, "I just want the original routing option"; "save files as
  .bcguitar files"; "a floating pickguard option like on a Les Paul with the little clip over the edge to hold it"; "We need Bigsby trems"; "The 3D
  lighting is a bit blown out"; "More F-hole options". README has each. Copy no shape from the model or the pictures he sent: measure, then draw our own.
- 28 December 2026, on opening the beta: "offer a quick start that asks a few more questions ... like shape, scale length, pickups, bridge type,
  front or back control rout, number of pots, flat or angled neck, 6-inline or 3 by 3 ... This way they start partially underway and don't have to
  find all those options along the way. If you have a more organized way to do this, suggest it." Built as one window where the body fills in the
  rest: README "Quick start". A new kind of part that beginners would choose first belongs in it. "Flat or angled neck" was read as the headstock.
- 29 December 2026, on the quick start: "Makes no sense to say guitar 6 strings, bass any number. Ask Guitar or bass and how many strings for each";
  the six-in-line headstock was "so ugly. Make it closer to the Fender shape, but smooth it out or add a small flourish" (`sweep`; the old `scroll` is
  kept only for designs saved with it); the pickguard was "massive and unnecessary, pare it down to closer to a Strat size, same on a tele and J-style";
  "We need headless guitar options and bridges." README "Guitars with five to nine strings" and "Headless guitars and basses".
- Same day, on the pickguard that came of it: "still too big and irregular looking. Can you mimic the strat or silver sky more closely?" Its pots had
  followed the body's edge, which pulled the guard out with them. Now `src/model/sguard.js`: pots beside the bridge pickup, stepping outward.
- 29 December 2026, CAM: "I think we need to lean heavily into CAM outputs next." How he cuts: "1/2 upcut endmill for roughing and a 1/2 ball nose for
  finishing. 1/4" bit for tighter corner like in the neck pocket corners. I align the blank with dowels into the spoilboard and flip it using these dowels";
  "1/2" dowels on the centerline but others use 1/4" or align using blocks at the bottom left corner. I use blanks around 14-15" wide and 18-20" long."
  Built first as an add-on for Aspire (README "Cutting it with Vectric Aspire"). Never build in or suggest a feed, speed or pass depth: the builder types them. After any change to the plan or
  the Lua, run `test/cutplan.test.mjs`; the stand-in must only accept what Vectric's documentation says. Lua stays plain ASCII.
- 30 December 2026: "when we cut out rear control cavities, a way to make a step down for the cover to be mounted flush. Normally we don't worry about
  this on the front of the guitar, but on the back we do ... magnets hold it in, or screws ... they make one end of the secondary cutout where the back
  cover sits a little angled downward so you can push it and it pops out, or they make a little finger hole to just lift it out. These are all options
  people are going to want." Then: "have it ask for magnet size. Most magnets people use are metric sized, but imperial size should be optional", so no
  magnet size is ever assumed. `src/model/cover.js`; README "Controls, plates and routs". After a change, run `test/coversolid.test.mjs` as well.
- 30 December 2026, on toolpaths: "toolpaths are the biggest challenge. I normally cut out the arm and belly cuts, 3D cutaways at the horns, all with roughing and
  finishing toolpaths"; roundovers "tend to not come out well ... it is often easier to cut them as 2D and then use a handheld router"; cavities and
  the neck pocket "with 2D operations to get clean edges. If our tool can create good toolpaths that minimize tool marks, account for wood grain, and make the
  whole operation more automatic, that would make a great app. Also, maximizing the ATC use is a plus." He does not want to buy Aspire 13. Built as
  `src/cam`; README "Toolpaths and G-code of our own". Never save G-code that has not been read back and cut on screen, and never loosen that check to
  get a file out. After any change, run both `cam` tests and look at the picture of both sides.
- Same day, on publishing it: "I'll create a full guitar and create files to run in the next few days and we can vet all this. We can mark all this as
  beta until then. My AvidCNC runs on g-code exported by any software post-processor. I've run it mostly with Aspire, but also with our ski designer
  directly. I'm on Centroid 12." So the CNC window, its files and the Aspire add-on say beta until he has cut with them, and "Router control" has Centroid.
  That choice follows Avid CNC's published post for its Centroid controllers (`gcode.js`). He sent a file his router cut that day (Aspire,
  that post, `T6 M6`): no G43, G49 or G54, so our Centroid files write none (his changer's own macro sets the length) and G43 is a choice. Never add G49 or G54 there.
- Look at the neck before sending him any change: the "Back of headstock" view in the app, and a shaded
  rendering of the saved STL itself (he judges the STL in a shiny viewer, where seams show that the app's
  picture hides). The first headstock was sent checked by numbers only.
- Electric Herald is a collection of other people's drawings, mostly 1:1 PDFs, "left intact with respect
  to original publishers", with accuracy not guaranteed and no license granting reuse. Do not bundle its
  files or take built-in numbers from them. When he asked for default pickguards for the guitars listed there (24 December 2026), the
  answer was our own starting shapes, said plainly on the panel, because its drawings cannot be copied. People can load their own downloads as reference overlays.
- PureCut CNC (github.com/PureCutCNC/purecutcnc, Apache 2.0, one main developer, not yet at 1.0): the owner
  found it on 21 December 2026 and asked whether to fork or integrate it. Advice given and taken: do not fork
  (about 548,000 lines, changing daily, not a guitar tool); use it as a place our files go. He asked for a
  trial: `src/export/purecut.js` writes the body as a PureCut project file (shapes and depths only, never
  bits, feeds or toolpaths). How PureCut stores things is written at the top of that file. Its format is
  still changing: before telling him the file works, open one in the current PureCut (clone it, `npm install
  --ignore-scripts`, run its `decodeProjectFormat` on the file, and open it in its app with `npx vite`).
  None of PureCut's code is in this repository; keep it that way unless he decides otherwise.
- LuthierXpert (luthierxpert.com, 2nd Element SAS, France; Windows only, needs its servers for every file):
  on 22 December 2026 the owner asked to "match and exceed all they offer". The gaps found, in the order
  agreed: the fretboard and the checks its maker calls a solver (he chose this first; built, below); then a
  carved top, tremolos and basses; then G-code (finish testing the PureCut route before building our own);
  then woods, stains and a realistic picture. Where we are already ahead: runs in a browser with no account
  or server, free DXF, STL and STEP, routing templates with offsets, a source for every number.
- The fretboard (`src/model/fretboard.js`, 22 December 2026): a Fretboard Designer build file is kept whole
  in `design.fretboard` (millimeters from the nut) and drawn as the file has it: frets, slots, inlays. Do
  not re-work frets or inlays here: the file's own numbers are what gets cut. Because the pocket is a
  direct cutout of the fretboard, loading a file gives the neck the fretboard's width at the nut and the
  heel (binding included) and reseats the body's corners. The file is used only while scale and fret count
  still match; fanned and left-handed files are refused. The Fretboard Designer measures the scale along the
  leaning outer strings, so its frets sit up to 0.06 mm nearer the nut than ours placed along the centerline.
  The build files in `test/fixtures` were written by the Fretboard Designer's own code (its repository,
  `mathesonmd/Fretboard-Designer`, is one `index.html`; cloud sessions can attach it read-only). Its
  calculating code is copied here whole and must not be edited here: see the next entry.
- Combining the two apps (23 December 2026): "I'd like to roll it directly in so everything happens in one place, but if
  someone just needs a fretboard, they have that option to create one and export it exactly as the standalone site now
  does. It makes sense to combine it with the neck since they inform each other." Built: README, "Designing it here".
  `src/fretboard/engine.js` is the Fretboard Designer's code, word for word. Never edit it or "improve" a file it writes:
  "exactly" is the requirement, and the tests hold every file to the original's bytes.
- Will the bridge reach the strings (`src/model/fit.js`): the owner's own Neck Angle Calculator (`solve`,
  inside the Fretboard Designer) run on this guitar. Its starting numbers are that calculator's own
  (`src/data/setup.js`, tagged `assumed`, source `neckAngleCalculator`). After any change to `fit.js`, run it
  against the calculator's `solve` again on random guitars: they agreed to fourteen decimal places. The
  Gotoh tune-o-matic uses the calculator's Nashville row (11.3 mm anchors): a judgment, said in the data file.
  The check reports a pocket angle but nothing cuts one: do not let the angle into the model or a file until
  an angled pocket is built in both solids.
- The line under the drawing (`src/ui/FitBar.jsx`) only reports the build checks. It must never say more
  than they found ("nothing to fix", not "the guitar is right").
- The direction (owner's decision, November 2026): this becomes a guitar-specific CAD/CAM tool. 2D stays
  the master for pockets so they cut crisply; 3D tools are for body contours, neck heels and volutes.
  Body first, then the neck.

## Template conventions (ask the owner before changing these)

- Layers: `ENGRAVE` black, `CUT_INSIDE` blue (cut first), `CUT_OUTSIDE` red (cut last).
- Bearing-guided bit: template edge is the finished edge. Guide bushing: (bushing − bit) ÷ 2.
- Back sheets are mirrored. Round holes are true circles. Straight edges 6 mm or longer are kept exactly.
- The neck pocket is a closed opening in the cavity template, and the body outline is a template of its own (decided 27 December 2026).
  A notch in one all-in-one template stays as a choice.
- Dowel holes on every template by default, contour lines as 1/8 in dashed slots, his logo on each one.
- Unconfirmed neck numbers are engraved as CHECK notes until confirmed on a real neck.

## State of the work (November 2026)

**Built:** outline editor with four starting shapes and reference overlays; Fender-pattern neck presets
and custom necks; a neck pocket that is a direct cutout of the neck (sides on the fretboard's edges), with
the body's corners snapping onto it; guitar and bass pickup cavities plus a custom rectangle; 18 bridges; controls and back cavity;
arm bevel (rolled like a flat-sander cut: straight along its line, curved across it; optionally flatter,
blended, or kept between its squares with a run-out) and belly cut (a wide, short cone sized by center,
length, reach and depth, with a short rim blend); a bevel around the top edge shaped from an inner line
(a width and a depth at each outline point, tapering to nothing where a width is 0, flat or rolled),
with a purfling channel along its inner line; live build checks; 3D view; templates with bearing or bushing
offsets, laser kerf, alignment pins, engraved legend; DXF, SVG, PDF and zip export; 2D CNC vectors for
pockets and holes, in millimeters or inches; a 3D model of the body as STEP (true solid) or STL (fine
mesh), with rolled or square edges and with or without the pockets; on/off switches for each edge
roundover; a binding channel; hole depths entered per hardware; the neck as a 3D model: shaft and heel
(thickness from Warmoth's published profiles, a flat top for the fretboard, a heel that fills the pocket)
and a headstock, its outline drawn in the app, its back one surface with the neck's, with a smooth or
peaked volute on the crown of the back, or a tongue (a flat with a crisp edge and a cove); the side view of the back and the tongue's
outline can each be drawn in place of the numbers; the headstock can be angled back or flat (level with
the neck, its face stepped down, with a scoop from the nut); both drawn lines have Bezier handles; tuner
holes (three a side or six in a line) on the drawing and in the headstock's own vector file; the nut read
from a Fretboard Designer file and drawn; a truss rod
channel for a two-way rod with a pocket for its adjuster at either end, from sizes the builder types in,
on the drawing, in a cut-away view where it and its adjuster can be dragged to shape, in the 3D picture and in the neck's own vector file; pots, switches and jacks at their real sizes, seen cut through in their rout, with
checks for what does not fit; pickguards and control plates (around the parts, blank, T-style, drawn, or from an SVG or
DXF) that carry their parts, with a pattern and a vector file each; routs in the top or back that follow the parts, or
are drawn; wiring channels and a check that every pickup can be wired; as a trial, the body as a project file for PureCut CNC
(shapes and depths, no bits or toolpaths); the whole fretboard read from a Fretboard Designer file and drawn
(frets, slots, dot or block inlays), with the neck and pocket taking its width; a check that the bridge
reaches the strings (the Neck Angle Calculator's math), naming the pocket depth or angle that would fix it;
checks that the neck, fretboard, strings and bridge agree; a line under the drawing with the key numbers
and the first thing to fix.

**Also built, 23 December 2026 (second round):** the U ridge volute with 3D handles; plates that follow the body's edge inside its
roundover; drafting curves (circle, ellipse, straight edge, sweep, hook, S) that outlines can follow.

**Also built, 23 December 2026 (third round):** the reworked screen: eight stages, information bubbles, a light look.

**Also built, 23 December 2026 (fourth round):** the Fretboard Designer inside this app, joined to the neck (a change to either
changes the other), and "Fretboard only" with every file the standalone page saves.

**Also built, 24 December 2026:** his fourteen points: the binding itself in the picture; inlays from an SVG or DXF, trapezoids either way;
18 bridges with their routs (tremolos, Floyd Rose, EverTune F, hardtails, wraparound, offset); 15 bass pickups; 8 pots and 14 switches; 15 starting
pickguards; screws that keep clear of routs; the bevel's line as a drawn line; headstock shapes; steadier 3D views.

**Also built, 24 December 2026 (second round):** the point bar that keeps off the line and drags by a tab; fretboard ends (square,
round, curved) with binding round them; curves that push a line and let it spring back; the printable grid sheet, squaring up a photo
of it, and tracing the black line.

**Also built, 26 December 2026:** the headstock begins where the fretboard ends, past the nut, or farther on; the nut in the 3D picture.

**Also built, 26 December 2026 (second round):** bevel sections, blended or separate, with one-click starts for the cutaways; points
that line up or settle on a grid, and sides made straight, level or upright.

**Also built, 26 December 2026 (third round):** the bevel and its sections on the back edge; a contoured neck heel; neck screws with
countersunk washers, each recessed to its own depth below the contour.

**Also built, 26 December 2026 (fourth round):** a back side of the drawing; heel shapes (replaced in the fifth round).

**Also built, 26 December 2026 (fifth round):** the neck heel rebuilt around his three lines: green on the outline, red across the back,
yellow from the side; the body's end rounding out under the neck as part of its outline.

**Also built, 26 December 2026 (sixth round):** the heel's surface as one smooth skin, the same in the 3D views, the slices and the CAD solid.

**Also built, 27 December 2026:** the routing templates as he makes them: an enclosed neck pocket, a separate outline template, dowels under
the pickguard, add-on templates for other pickups and bridges, large labels with arrows, his logo, scribing slots.

**Also built, 27 December 2026 (second round):** his logo from his own drawings, one lettering height for a set, a slot that points at the
deepest spot of the arm and belly cuts, dowels on tabs outside the body.

**Also built, 27 December 2026 (third round):** a photo of a guitar brought to true size from its scale length and three lines.

**Also built, 27 December 2026 (fourth round):** quick dragging; lines laid down point by point; pickguards trimmed to what shows and cut in
two, with a chrome control plate; screws placed by hand; the photo stretched over an angled headstock.

**Also built, 28 December 2026:** pickguard screws at one distance from the edge; a flat neck plate with the back roundover small beside it;
colors in the 3D picture.

**Also built, 28 December 2026 (second round):** hardware with its real shapes in the 3D picture: pole pieces, knobs, saddles, tremolo arms, screws;
dragging twice as quick with an edge bevel on (`EdgeIndex.nearest`).

**Also built, 28 December 2026 (third round):** a fade slider for photos, hiding the pickguard; cavities that fill the room under a plate or are
cut back to it, with wood left at its screws, as points to refine.

**Also built, 28 December 2026 (fourth round):** one outline template for both faces with words that can be changed (the logo cannot be taken off); more
pickup routs, and a pickguard's holes for the pickups that hang from it; basses; carved tops shaped by topographic lines; semi-hollow bodies with F-holes.

**Also built, 28 December 2026 (fifth round):** the original lipstick pickup rout; `.bcguitar` files; a floating pickguard on its clip; Bigsby B7, B3,
B6, B5 and B50; lights that never burn out; nine more F-hole shapes.

**Also built, 28 December 2026 (sixth round):** the quick start; bolt-on necks of six scale lengths with 21, 22 or 24 frets.

**Also built, 29 December 2026:** guitars of five to nine strings; a new six-in-line headstock; smaller pickguards; headless necks and bridges.

**Also built, 30 December 2026:** a cutting plan for the body and an Aspire add-on that makes the job and its toolpaths from it.

**Also built, 30 December 2026 (second round):** flush covers for back cavities, on screws or magnets, with an end to press, a finger notch or a finger hole.

**Also built, 30 December 2026 (third round):** our own toolpaths and G-code for the body, cut on screen and compared with the design before they can be saved.

**Not built:** a flush cover over a tremolo's spring cavity, countersinks in a cover, the sloped end of a cover's recess in the cutting plan and our G-code (it is a guide line; a flat step is cut), a cover as a 3D file, the neck, a semi-hollow body, roundovers and binding in the cutting plan and our G-code, a headless tremolo, screw holes for headless bridges and string clamps, tremolos and hole patterns for other than six strings, twelve strings in pairs, a drilling guide for the end of the body under a Bigsby's hinge plate, the Bigsby B11, B12 and B16, a floating pickguard bent to the carve, loading a maker's STEP or STL for the picture, a neck plate in any file, a gap between the two pieces of a cut pickguard, correcting a photo for a camera tipped sideways, an add-on template for another neck pocket, router-base insert plugs like the one in the StewMac set, a neck template in the set, neck screws tilted to the heel's slope, a contoured heel on the neck itself, a purfling channel on the back, rounding a corner to a radius, tracing anything but the body from a photo, correcting a lens's bending; drafting curves in the 3D volute view and the truss rod view, a side view drawn over a U ridge; the Neck Angle Calculator's own page
and templates, side dots on the guitar's drawing, the fretboard's radius in the 3D picture, a carved top's
rise in the bridge height check, a chamber that follows a carved top, linings and braces, EverTune T and G,
Mustang and Toronado bridges, a tremolo's claw screws, set necks and angled pockets, fanned frets, left-handed bodies,
dragging tuner holes on the drawing, string paths to the tuners, a truss rod channel with a curved
bottom for a one-way rod, the truss rod channel in the neck's 3D model (STEP and STL), solder lugs and wires as
shapes, drilled wiring holes and jack bores in any file, a pickguard's beveled edge, the neck's
heel screw holes, a roundover in the STEP and STL along a straight edge between two sharp corners (the
body's edge behind the heel: left square, said in the save dialog), STEP roundovers larger than the outline's
tightest outside curve, the purfling channel in the STEP and STL (it is in the 3D picture and the CNC
vectors only), the binding channel on the routing templates, whole-guitar balance, ordering cut templates; in the PureCut
project file: the contours, the neck and headstock, the purfling and binding channels as cuts (they go in as
guide lines), and any bit, feed or toolpath.

**Never checked in the real world:** our own G-code has only been cut on screen, never run on a router or opened in a control; the Aspire add-on has only run against a stand-in for Aspire, never in Aspire; no grid sheet has been printed or photographed (the photos in the tests are made by a program, those of a guitar too); nothing has been cut on a laser or routed in wood; the files have
not been opened in LightBurn, Vectric or Fusion (the owner opened a STEP file in his 3D printing slicer,
where it measured exactly right: 326.00 x 472.74 x 44.45 mm, and the STL in Vectric Aspire 12.5, where it
showed the same size and clean pockets, and the millimeter CNC vector files there too: layers, dotted
layer names and true circles all came through; he also looked at the arm bevel, belly cut and rolled edge
bevel there and found them smooth; inch files have only been re-read by our own checker);
the real CDNs serve every library file, the 3D engine included, byte for byte the same as the copies the
tests use, with the headers the loader needs (checked 13 November 2026; the engine is 5.7 MB compressed),
and on 28 December 2026 Chromium loaded them all from there on the published page and saved a STEP and an STL; the published artifact has not been opened signed in;
touch gestures, Safari and Firefox are untried; the fretboard reader has only seen build files made in a
cloud session by the Fretboard Designer's code, not one the owner saved; no bridge has been measured against
the saddle heights; LuthierXpert itself was never run (its website was read); the PureCut project file has been opened in PureCut (in a
cloud session, not by the owner), but no toolpath or G-code has been made from one.

**Waiting on the owner:**
- Flush covers (30 December 2026): his ledge width (5/16 in, from StewMac's templates), cover thickness (1/8 in), how many magnets (four);
  how long and how low his pressed end is (20 mm, 2 mm) and whether he slopes or steps it; his finger notch (20 mm); his screws' holes; the new layer names.
- Our own G-code (30 December 2026; AvidCNC, Centroid CNC12): (his changer holds 10 tools; his file has one bit, so a change between two is unproven); his usual feeds; whether
  the level passes, the 0.050 in between them and the 45 percent clearing step (assumed) suit him; then a first cut in scrap.
- The Aspire add-on (30 December 2026): run in his Aspire (does it install, do the contours sit at the right height, does the back come out the right way
  round, do the tabs appear); his tab size and count, how deep his dowels go into the spoilboard, his usual blank; whether he has Aspire 13.
- Headless and more strings (29 December 2026): Hipshot's headless and seven- and eight-string drawings saved by him, for the screw holes; which
  clamp and bridge he would use; the 25 mm of neck past the fretboard and the finger rout (32 x 20 mm), both assumed.
- The quick start (28 December 2026): whether each body's usual parts are the ones he would pick; whether wood, color, carved top and semi-hollow belong in it.
- His six points (28 December 2026, fifth round): how deep he routs for a lipstick pickup (27.9 mm assumed); how high his floating pickguards stand (4 mm,
  assumed); a real Bigsby held against the drawing (its maker's drawing of the B5 disagrees with itself); whether the F-hole shapes are the ones he wanted.
- His five points (28 December 2026): whether the topographic lines feel right; his usual rise, rim and dip for a carved top; whether stepped carving
  templates are how he roughs one out; his center block, rim, top and back thickness for a semi-hollow, and his F-hole's length; whether he makes the core
  and top as two pieces, as assumed; a real bass neck and bridge measured; the new layer names (`TOP_CARVE_...`, `CORE_CHAMBER_...`, `TOP_F_HOLE_...`).
- Cavities under a plate (28 December 2026): the wood he leaves under a plate's edge and around its screws (3 mm each, assumed).
- The neck plate (28 December 2026): its small roundover (1/16 in) and taper (30 mm), both assumed; makes or caliper sizes of the pickups, knobs,
  bridge and tremolo on the guitar he is copying.
- His five points (27 December 2026): whether dragging is quick on his computer; whether his photo's headstock lines up once its angle is
  set; whether a cut pickguard needs a gap between its pieces; his control plate's thickness.
- The photo of a guitar (27 December 2026): whether a real one lines up, and whether its frets and one known width agree.
- The neck heel (26 December 2026, fifth round): whether the three lines work as he pictured; whether three places for the yellow curve
  are enough; the starting numbers (16 mm deep, 18 mm lobe, set by eye from his sketch and photos); which washers he uses (StewMac's
  5/8 in recess to start) and his screw lengths; whether flat recesses suit him or he tilts them; the layer names on the back file.
- Bevel sections (26 December 2026): whether blended and separate cuts cover his cutaways; his usual width and depth there (26 mm,
  14 mm and 30 mm run-in to start, assumed); whether the guide layer suits him.
- Snapping (26 December 2026): whether lining up should be on to start, and the grid off; the spacing he reaches for.
- Room for the nut (26 December 2026): whether the bend, the volute under it and the first tuner sit right now that they are
  measured from where the headstock begins; the thickness of his nuts.
- His four changes (24 December 2026, second message): whether a pushed curve feels right and how far it should spread (60 mm to start,
  assumed); a real grid sheet printed, taped, drawn on and photographed with his phone; the shape and radius of the fretboard ends
  he uses (1/4 in corners to start, from his neck heel; the 4 mm curve is assumed).
- His fourteen points (24 December 2026): whether the 3D controls now feel right; his own bridge measured against its rout, and the
  spring cavity's length and width (assumed); whether the starting pickguards and headstocks are close enough to be useful; which
  bridges are still missing; whether a bass (four or five strings, its scale and bridge) should be next.
- The reworked screen (23 December 2026): the order of the eight stages, whether anything he uses often is now a click too
  far away, and the look.
- The U ridge (23 December 2026): whether it matches his sketch, whether the 3D handles give him the control he wants, and his
  numbers for its height, ramp and cove; the pickguard's margin (2 mm, assumed); whether the drafting curves feel like his
  French curves, and which sizes or shapes he reaches for.
- The four-part list (23 December 2026): whether the volute and heel now look right (his earlier designs keep their
  old 30 mm heel blend; new ones start at 45 mm); his tuners' post size and spacing; his rod's and adjuster's sizes;
  his own pots, switches, jack and pickguard thickness; whether the plate file and its layer names suit him.
- The fretboard and the fit checks (22 December 2026): whether a real build file of his loads and looks
  right; whether the neck should take the fretboard's width on loading (it does now, his pocket rule read
  that way); his real saddle heights, fret height and action; whether the Gotoh bridge belongs on the
  calculator's Nashville row; and which gap is next (carved top, tremolo, basses).
- The joined fretboard (23 December 2026): whether the two parts of the Neck stage feel like one place; whether a new
  heel or nut width should move the margins, as it does; whether this page should replace the standalone one
  (`#fretboard`); whether the Neck Angle Calculator's own page should come here too.
- The templates (27 December 2026): whether the cavity template's neck end is the shape he likes; dash length and spacing (25 mm and 12 mm,
  assumed); whether 4.5 mm lettering is the size he wants; the tabs' size (6 mm beside the hole, 9 mm round it, assumed) and whether they
  sit where he puts his; whether dowels in the body go right through, which the back template needs to use them.
- How ordering a cut template should work.
- Whether the demo copies of the app work for him (the artifact, and `dist/index.html` opened from disk).
- The headstock: whether the tongue matches his photos, whether the two drawn lines (side view, tongue
  outline) give him the control he wants, whether the flat headstock's scoop and step look right, whether
  "peak" means a point on the crown, as built; and his numbers for angle, thickness, transition, volute,
  tongue, and the flat headstock's step and scoop; whether the headstock vector file and its layer names
  suit him, and his tuner hole size and spacing.
- The truss rod: the sizes of the rod he uses (to become the starting numbers), whether the neck's
  vector file and its layer names suit him.
- PureCut CNC: whether the trial project file opens for him and is worth keeping, whether to go further
  (the 3D model inside the project for the contours; the neck and headstock; getting in touch with its
  developer), and whether he wants PureCut named in the public copy of the app.
- Electric Herald (electricherald.com): whether to ask its owner about linking to or working with the
  collection, and whether importing a PDF drawing as a reference is worth building.
- He would adjust the arm bevel and belly cut further but says they will work.
- Whether the tapered pocket and the snapping corners behave as he pictured, and whether his starting
  shape came through as he drew it (22 November 2026).
- Whether inch files import at the right size. (He confirmed in Aspire: the tapered edge bevel, the
  purfling lines, and that centering lines the vectors up with the model.)

## Things that are easy to get wrong

- `src/data/shop.js` is generated from the owner's class-template files, which are not in this
  repository. Do not edit it by hand.
- The page loads React, three.js, Clipper and jsPDF from CDNs at the exact versions pinned in
  `package.json`. Change both together, and keep `build.mjs` in step.
- Inside a claude.ai artifact a page cannot start a download. Saves go through the viewer's downloads
  capability (`src/ui/files.js`), which refuses `.dxf`; that is why the DXF travels inside the zip.
- The 3D engine (replicad and replicad-opencascadejs) is pinned under `devDependencies`. It is fetched only
  when a 3D model is saved; `build.mjs` reads the versions from `package.json`, and `test/browser.mjs`
  serves the same files from `node_modules`. Change the two packages together: they are a matched pair.
- Rebuild before committing so `dist/` matches `src/`.
- Cloud sessions for this repository use the `guitar-designer` environment, which allows electricherald.com,
  luthierxpert.com, cdn.jsdelivr.net and cdnjs.cloudflare.com. `curl` reaches them; the WebFetch tool does not.
- Publishing (asked for 22 November 2026: "published on blackchapelstudios.com ... so I can test it in
  Chrome and make changes as I find issues"): `.github/workflows/publish.yml` publishes `dist/` with GitHub
  Pages on every change to main, after `npm test`. blackchapelstudios.com itself is not served from GitHub
  (his `BlackChapelStudios` repository is empty; `Fretboard-Designer` is one `index.html` put on the site
  by hand), and cloud sessions cannot reach that site. The site is edited in Squarespace (his answer).
  His decisions that day: the T-style and J-style outlines ship in the public copy; merge the work into
  main so main is the live version. From then on each fix goes in through a small pull request to main.
  He was not sure which GitHub plan he has: Pages on a private repository needs a paid plan.
- 28 December 2026: "Let's get this published on blackchapelstudios.com as a beta. I want to get some people using it and testing it." His site shows
  each designer as a Squarespace page with a Launch button that opens the app at its own address, so this one opens the GitHub Pages address.
  Main is now what the public uses: test fully before anything goes there, and never break opening an older saved design.
- The owner's demo copy is the claude.ai artifact at https://claude.ai/artifact/5xPFL1MRmtKgMuWZZbzxC3
  (private to him). To refresh it, publish `dist/artifact.html` to that same link with the `downloads`
  capability, not as a new artifact.
