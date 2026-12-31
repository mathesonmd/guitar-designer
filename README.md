# Black Chapel Guitar Designer

A single-page web app for drawing a solid-body guitar, fitting an off-the-shelf bolt-on neck,
placing pickups and hardware, and exporting true-size routing templates (DXF, SVG, tiled PDF), 2D vectors
for cutting pockets and holes on a CNC router, and a 3D model of the body (STEP or STL).

## Run, build, test

    npm install
    npm run build          # writes dist/index.html and dist/artifact.html
    npm test               # 513 geometry and export tests (Node, no browser)
    npm run test:browser   # builds, then clicks through the page in headless Chromium
    python3 tools/check_exports.py   # re-reads the files the click-through saved, with its own parsers

The browser scripts need Playwright with Chromium installed; it is not listed in `package.json`.
`CLAUDE.md` holds the working rules for anyone, person or AI, who changes this project.

- `.github/workflows/publish.yml` publishes `dist/` with GitHub Pages whenever the main branch changes,
  after running `npm test`. It needs Pages switched on once in the repository's settings (Source: GitHub
  Actions). It does nothing on other branches. The public address is https://mathesonmd.github.io/guitar-designer/.
- The public page is a beta (`src/ui/Beta.jsx`): the button at the top says what that means and holds a report to copy into the studio's
  contact page. Nothing is sent from the page. The version in the report is the one in `package.json`: raise it when a release matters.
  If the page stops, the last design can be saved to a file before starting fresh (`src/main.jsx`).
- `dist/index.html` is one complete file, like the Fretboard Designer's `index.html`. Point the host at
  `dist/`, or copy that file to wherever the site is served from.
- `dist/artifact.html` is the same page without document tags, for publishing as a claude.ai artifact.
- React, three.js, Clipper and jsPDF load from public CDNs at fixed versions (listed in `build.mjs`).
  Everything else, including the logo, is inside the file.
- The 3D engine (replicad and its OpenCascade build) is not part of the page. It is fetched from
  jsDelivr the first time someone saves a 3D model, at the versions pinned under `devDependencies` in
  `package.json`; `build.mjs` passes those versions to `src/ui/cadEngine.js`.

## How it is put together

| Folder | What is in it |
| --- | --- |
| `src/core` | Geometry with no guitar knowledge: Bézier outlines, polygon offsets and booleans, arc fitting, units, engraved lettering |
| `src/data` | Every built-in number, each tagged with where it came from (`sources.js` lists the sources) |
| `src/model` | The design document, derived geometry, build checks, the layered 3D solid, the template sheets |
| `src/export` | DXF, SVG, PDF and zip writers, the CNC vectors, and the CAD solid for the STEP and STL files |
| `src/cam` | Our own toolpaths and G-code for a CNC router, and the check that cuts them on screen |
| `src/fretboard` | The Fretboard Designer's own calculations and file writers, and what joins them to the neck |
| `src/ui` | The React interface (see "The screen", below) |
| `test` | Unit tests, the browser click-through, and the viewer check |
| `tools` | `make_shop_data.mjs` regenerates `src/data/shop.js` from the class-template DXF geometry; `import_fretboard.mjs` regenerates `src/fretboard/engine.js`; `import_logo.py` regenerates `src/assets/brand.js` from the logo drawings in `src/assets/logo`; `check_exports.py` independently measures saved files |

All geometry is in millimeters. x = 0 is the centerline (+x is the treble side, seen from the front
with the neck up). y = 0 is the scale line: exactly one scale length from the nut. +y points to the neck.
Inches are a display choice only.

## The screen

One stage of the work at a time, in building order down the left edge: Body, Neck, Headstock, Bridge, Pickups, Controls,
Contours, Export (`src/ui/Stages.jsx`). Any stage can be opened at any time; Back and Next walk the list, and picking a
part on the drawing opens the stage that holds its settings (`stageOf`). `Panels.jsx` holds the settings of each stage,
made from the pieces in `panelkit.jsx`:

- `Group`: a titled group that folds away and remembers it. The ones most people need start open.
- `Tip`: an instruction: what to do here, in a sentence or three. It is written beside its setting and shows in the bubble behind the "i" on the group's title.
- A plain note stays on the panel only when a builder must not miss it: a problem, a warning, something left out of a file,
  or a number that has not been entered.
- `Basis` (`widgets.jsx`): the small round mark beside a number: how to measure or choose it. An amber "!" is an assumed
  number, a gray "i" any other. With no useful instruction there is no mark. The words for the bridges, parts, pickups,
  neck and fretboard are together in `src/data/howto.js`.
- No bubble says where a number came from, how a thing was built, or what is planned: an instruction, or nothing.

The build checks and measurements sit beside the drawing, shrunk to a thin bar (`CheckStrip.jsx`) until they are opened from
the bar or from the line under the drawing. The bar counts what is to fix (red triangle) and to confirm (amber triangle); a new
problem also pops up beside it by name for a few seconds. Open or shrunk is remembered. Colors are variables at the top of
`src/styles.css`: a light screen with one blue accent. Red, amber and green are kept for problems, things to confirm and good.

**The 3D views** share one set of controls (`src/ui/orbit.js`), those of most model viewers on the web: left-drag turns, right-drag
(or Shift) slides, the wheel comes closer to what is under the pointer. A view keeps where it was looked at from when a
setting changes and after a look at another view. The headstock stage holds the shape, tuners and drafting curves together;
`src/data/headstocks.js` has the starting shapes, original outlines drawn around their tuners until a point is moved.

**Quick start** (`src/ui/NewDialog.jsx`, `src/model/quickstart.js`, `src/data/quickstart.js`): what a first visit and File, New guitar
or bass open with. One window, questions in build order, a live picture beside them (`QuickPreview.jsx`, drawn from the design itself).
Everything is answered from the start with what usually goes with the body picked (`USUAL`), so Start works at any point; `answersFor`
keeps the builder's own answers when the body changes. Pickups move only as far as the bridge and the end of the fretboard ask; the
controls follow the body's edge; a bridge with no room on that body is grayed out (`NEEDS_ROOM`). `test/quickstart.test.mjs` holds
every choice to starting with nothing to fix. A neck of another scale (`guitar-<mm>-<frets>` in `necks.js`) keeps its heel where it is
and moves the nut, as Warmoth's conversion necks do, so one body and pocket serve every scale.

The number of strings is asked first, for a guitar as for a bass, and every later question follows it. "Headless" is one of the headstocks: it
leaves out the tuners, offers headless bridges only, and ends the body at the bridge (`shortened`) unless told not to. A pickguard routed from
a bass's front is shaped round its own parts (`snugGuard`). A guitar's is the S-style guard of `src/model/sguard.js`: the pots start
beside the bridge pickup and step outward (`sSpots`), sliding down and turning steeper on a body that has no room for that, and the guard
(`sRing`) runs round them, with a lobe beside the bridge, two waists and a slim tip in the treble horn. Its proportions were measured off a
replacement guard of published size (`guardSize`). Adding the S-style one in the Controls stage moves loose parts onto it the same way
(`withSGuard`). `test/sguard.test.mjs` tries every shape, pot count and switch.

A design is saved as `<name>.bcguitar` (JSON inside); older `.guitar.json` files still open. The claude.ai
viewer refuses the ending, so there the file is `<name>.bcguitar.json`. The lights of the 3D picture are in
`src/data/lights.js`: together they never pass full brightness on any face, or light wood burns out (`test/lights.test.mjs`).

## Where the numbers come from

Each number in `src/data` carries one of four tags and its source. The app lists them all under "Where the numbers come from" in its menu, and marks the assumed ones on the panel with an amber "!":

- **published**: stated by the maker or supplier named in the source
- **scaled**: the overall size is published; inner details were measured off the maker's drawing
- **shop**: read from the Black Chapel class templates (`src/data/shop.js`)
- **assumed**: a starting value with no published source

`src/data/shop.js` is generated. To rebuild it, `tools/make_shop_data.mjs` needs the T-style and J-style
template geometry as JSON; those files are not part of this folder.

## Template conventions

- Layers and colors: `ENGRAVE` (black), `CUT_INSIDE` (blue, cut first), `CUT_OUTSIDE` (red, cut last).
- Bearing-guided bit: the template edge is the finished edge.
- Guide bushing: openings grow, and the body outline shrinks, by (bushing − bit) ÷ 2.
- Laser kerf: outside edges grow by half the kerf; openings and holes shrink by half.
- Back sheets are mirrored so they read correctly lying on the back of the body.
- Round holes are written as true circles. Long straight edges are kept exactly; curves are fitted with
  lines and arcs to within 0.01 mm.

**The set** (`src/model/templates.js`, the owner's own method): `tooling.layout` is `set` to start.

- *Cavity template*: neck pocket, pickups, controls, bridge holes. Its neck end is carried past the body, so the pocket is closed
  all round and the bit starts off the wood; the body's real edge is engraved underneath. The sizes are his J-style template's
  (`src/data/templates.js`). Below the pocket its edge is the body's own.
- *Body outline template*: the outside shape, with nothing cut in it but dowels and scribing slots. Only this one takes the
  outline's bushing offset. *Back template*, cover recesses (a finger notch or a flat low end goes on a template of its own, after the recess),
  flush covers (each has a pattern that is laid in its recess to drill the ledge for screws or magnets), deeper bridge steps and plate patterns follow as needed.
- **Both faces on one** (his request, 28 December 2026: "combine the 2nd and third ..., just allowing the cutouts for the front and back
  relief cuts to overlap, noting which side they would be on"): `tooling.marks: 'one'`. The outline template carries the lines for the front
  (long dashes) and, seen from the front, those for the back (short dashes, `SCRIBE.back`), and is turned over for the back. Labels start
  FRONT or BACK. Slots of the two sides that meet become one opening; two for the same side still keep 3 mm apart. With nothing routed in
  the back, its holes go there too and there is no back template. `'two'` puts the back's lines on a template of their own.
- **Words** (`src/model/sheettext.js`, `src/ui/WordsPanel.jsx`): every engraved line can be typed over or emptied, and lines of one's own added and
  dragged. An edit is kept under the line's original words, so a depth typed over shows the right number again once the design changes it.
  The logo is not text: it has no entry in the list, and text that leaves it no room is left off instead (the owner: people "cannot remove
  our branding when creating free templates").
- *Pickup screw template*: the drill holes that come with a Roswell rout and lie in its floor. Holes beside a rout go on the cavity template.
- `layout: 'one'` is the earlier way: cavities and outline on one template, the pocket a notch in its edge.

**Dowels** (`dowels.js`): two holes at the same spots on every template. `tooling.regHoles` is null while the app chooses, a list
once dragged or kept, empty when off; always ask `dowelsOf(design)`. It looks under a pickguard or control plate first, far
enough apart and near the centerline, then on the centerline (under the bridge plate, below the neck pocket).
`tooling.dowelPlace: 'tabs'` puts them outside the body instead, for a guitar with nothing to hide them under: one below the lower
bout on the centerline, one at the side of the bass horn (`autoTabs`). Every template's edge, the outline's too, then bulges round
each (`withTabs`), so the routed body keeps the tabs until they are sawn off at the engraved body edge. Dragging one slides it
along the edge (`besideBody`). An add-on template is the shape stretched round its opening and both dowels.

**Add-on templates** (`addons.js`, `tooling.extras`): one other pickup or bridge on a small template with the same dowels and
centerline. It is the same guitar with that part swapped, so its openings are the ones the part would get if it were chosen.
Adding one fixes the dowels where they are, unless its opening needs the spot.

**Lettering** (`placer.js`): each opening, contour and set of holes has a label with its depth or size and an arrow. Labels go on
solid template, clear of everything. Every label in a set has one height (`LETTER`): 4.5 mm, or the next size down at which all of them
find room; pickguard and plate patterns have one of their own. One with no room even at the smallest is listed in the title block.
The logo (`brand.js`) goes on every template, in whichever of its three layouts (`src/assets/logo`) fits largest.

**Scribing slots**: the lines of the arm cut, belly cut, bevels, bevel sections and heel are 1/8 in dashed slots on
`CUT_INSIDE`. The arm and belly cuts also get one short slot square to the edge where the cut runs deepest there (`deepest`, read from
the same depth functions as the 3D model), labeled with that depth, to carry down the side of the body. Where a slot would come within 3 mm of an edge, a hole or another slot, the line is engraved instead.

## Files for CNC

"Files for CNC and 3D models" (the Export stage, or the File menu) offers two things meant to be used together.

**2D vectors for pockets and holes** (`src/export/cnc.js`): a zip with one DXF for the top, one for the
back when anything is cut there, and a read-me.

- Every opening is at its finished edge and true position. No bit, bushing or kerf offsets.
- The back file is mirrored across the centerline, as the body looks turned over like a page.
- One layer per kind of cut, named for what it is and how deep it goes, for example
  `TOP_NECK_POCKET_15.88MM_DEEP`, `THROUGH_NECK_SCREW_4.76MM_HOLE`,
  `BACK_STRING_FERRULE_7.94MM_HOLE_DEPTH_TO_SUIT` (no depth is recorded for that hole).
- `BODY_OUTLINE` and `GUIDE_CENTERLINE_AND_SCALE_LINE` are in both files for lining up.
- Same origin as the 3D model: x = 0 is the centerline, y = 0 is the scale line.
- Written in millimeters or inches, as chosen in the dialog; layer names give sizes in the same unit.
- Nothing reaches outside the body outline's box unless the neck pocket has to (the read-me says when),
  so a CAM program that centers the vectors and the 3D model puts them in register.
- A hole takes its depth from what the builder enters under Bridge; with none entered its
  layer ends `DEPTH_TO_SUIT`.
- A binding channel adds its inner edge on a layer naming its width and depth.

**A project file for PureCut CNC, as a trial** (`src/export/purecut.js`): PureCut CNC
(github.com/PureCutCNC/purecutcnc, Apache 2.0) is an open-source CAM program by another developer that
makes toolpaths and G-code. It is not part of this app and none of its code is in this repository. The
save dialog can write the body as a PureCut project (`.camj`, zipped with a read-me): the shapes of the
CNC vectors, already placed in a block of stock and given their depths.

- PureCut stores everything seen from the top with y running down, and heights from 0 at the bottom
  face. So work on the back is written in its true place seen from the top (not mirrored), running from
  0 up to its depth, with a second setup that turns the stock over about its long axis.
- The body outline is the solid; pockets and holes with a depth are cut; guide lines, the bevel, purfling
  and binding lines, and holes with no depth entered are guides that cut nothing.
- No bit, feed, speed or toolpath is written: none has a source here. The stock is the body's own box
  because the blank's size is not known; the origin and clearance heights are PureCut's own for a new
  project. The read-me in the zip says each of these.
- The file is format 3.3, the format of PureCut's own example projects. PureCut is not at version 1.0
  and now writes 3.7: a later version may stop opening 3.3. The DXF vectors are the fallback.
- Checked by hand on 21 December 2026 against PureCut at its commit of 20 December (ef404c6): its
  project reader opened millimeter and inch files; every shape matched what its DXF importer makes from
  our vector files, point for point; the files opened in the PureCut app itself, top and back. That check
  is not part of `npm test`, which only checks the file against the design and the vectors.

**The 3D model**, with or without the pockets and holes in it. Without them it carries only the outline
and the contours, for 3D machining, while the pockets are cut from the vectors.

## Toolpaths and G-code of our own

"G-code from here" in "Cut it on a CNC router" (the Export stage) makes the toolpaths and writes the G-code with no other program. **It is a beta: it has only
been cut on screen, never on a router**, and the window says so. It cuts the same plan as the Aspire add-on (next section).

- **The builder types each bit's tool number, speed, feed, plunge, depth per pass and cutting length.** None is built in, and nothing is made
  without them.
- **Contours** (`src/cam/toolpaths.js`): a flat bit clears the waste and leaves a skin, then the ball nose finishes. Where a slope runs one way, as on
  an arm bevel, the passes run level along it; elsewhere they follow the body's edge. They can be set to run with the grain, or one way only. Passes
  close up where it is steep, so the ridges stay the height shown. Past the edge the surface carries on at its own slope, smoothed, so that the ball
  is not held off the edge by waste (`runOn`).
- **Pockets, holes, outline**: cleared from the inside out with a ramp in, then one light last pass round the wall with a curved start and finish. The
  outline is cut last with tabs. Roundovers are left square for a router.
- **Bit changes** (`fewestChanges`): all the work for one bit is done together, as far as the order allows, and the second side starts with
  the bit already in the spindle. Without a changer there is one file per bit.
- **G-code** (`gcode.js`): plain G0 to G3, T and M6, G43 if wanted, inches or millimeters. The Centroid choice follows the post Avid CNC publishes for its
  Centroid controllers: `;` comments, `.cnc`, and `G53 Z0` (Z all the way up) at the start, after each change, before the dowels go in and at the end. It writes no G43, G49 or G54: a file cut on the owner's router has none, so its tool change sets the length (G43 is there as a choice). X0 Y0 is the blank's bottom left corner and Z0 the face
  that is up. The router stops after the dowel holes.
- **The check** (`simulate.js`, `job.js`): the finished file is read back by its own reader, cut out of a blank on screen, and compared with the
  design. A cut more than 0.15 mm too deep, a fast move through wood or a line it cannot read means there is nothing to save. Wood left standing does not stop it, but is said. The 1.2 mm beside an edge
  is not compared there; `test/camcontours.test.mjs` measures it. It knows nothing of clamps, the bit's holder, bending bits or a control's habits.
- **Tests**: `test/cam.test.mjs` (pockets, holes, outline, settings, files) and `test/camcontours.test.mjs` (arm, belly, horn cutaways, carved top, heel).

## Cutting it with Vectric Aspire

"Vectric Aspire" in "Cut it on a CNC router" (the Export stage) saves a zip with a cutting plan for the body (`.bcplan`), an Aspire add-on (`.vgadget`, what
Vectric calls a gadget) and a read-me. The add-on opens the plan, sets up the two-sided job, draws every shape on its layer, adds the contours as
a 3D model and makes each toolpath in order. **It has never been run in Aspire itself**, and the window says so.

- **The plan** (`src/export/cutplan.js`): the body centered in its blank, dowels on the blank's centerline outside the path of the outline's bit
  (or blocks at a corner), the side cut first, then each side's cuts: dowels, contours roughed and finished, pockets, holes, and the outline last,
  with tabs. A tab never stands where a contour has taken the edge off the face that is down. A hole into a cavity only reaches the cavity. The
  smallest blank that works is worked out unless one is typed in. A body with nothing cut from the back is one-sided.
- **The contours** are measured off the same checked CAD solid as the STL, without its pockets, as a height every 0.5 mm. Past the body's edge the
  height carries on level, so the finishing bit runs off the edge instead of diving down the wall.
- **Bits**: a pocket is roughed with the large bit, and the small one follows only where the large one cannot reach inside the body. The add-on asks
  for each bit from the person's own tool list and refuses one of the wrong size. No feed, speed or pass depth is ever written.
- **Left out and said**: holes with no depth entered, rounded edges, binding and purfling channels, corners tighter than any bit. A semi-hollow
  body is refused, and the neck is not in the plan yet. The settings are kept on the computer, not in the design (`src/data/cam.js`).
- **The add-on** (`src/export/gadget/Black_Chapel_Guitar.lua`) is our own code, written from Vectric's documentation. If Aspire will not place
  tabs, the outline stops short of cutting through. VCarve has no 3D, so there the contours are skipped and reported.
- **Tests**: `test/aspire-stand-in.lua` is a strict stand-in for the parts of Aspire the add-on uses; it refuses any call that differs from the
  documentation. `test/cutplan.test.mjs` runs the add-on against it, works out what the recorded toolpaths leave, turns the back over, and compares
  that with the design every 5 mm. The interpreter is `fengari` (a development tool only, not part of the page).

## The 3D model (STEP and STL)

The app holds the body in two different 3D forms, on purpose:

- **The picture and the weight** (`src/model/solid.js`, `mesh.js`) use a stack of thin flat slices cut
  with the same polygon math as the templates. It is quick and never fails, but its curved surfaces are
  small steps, so it is not saved as a file.
- **The STEP file** (`src/export/step.js`) is a true solid built by OpenCascade: the outline keeps its
  Bezier curves, roundovers are rolled fillets, the arm bevel is a flat plane, the belly cut is the exact
  dish formula, pockets have upright walls, flat floors and true arcs in the corners, and through holes
  are true cylinders. Millimeters; z = 0 is the back face.

The tests hold the two to the same volume within 0.1%, which checks each against the other.

Body contours, the same in both solids:

- **Arm bevel.** The shape a wide flat sander leaves when the body is held against it and rolled:
  straight along the line drawn on the top, curved across it. The cross-section is a circular arc that,
  fully rolled, leaves the top with no crease (rolled less, it is flatter, with a crease that can be
  blended to a radius). The line runs right across the body. As an option the cut can be kept between
  its two squares, with a run-out that lifts it in a parabola at each end. The CAD solid draws the same
  cross-section with true lines and arcs.
- **Bevel around the top edge** (`src/model/edgebevel.js`). A bevel from an inner line on the top down to
  the body edge. Every outline point has a width and a depth at the edge, its own (`bw`, `bd` on the
  node) or the bevel's general ones; a width of 0 tapers the bevel to nothing there. Between points both
  run in a smooth curve that never overshoots, and the inner line is a smooth curve through the moved
  points. The surface is defined by "sections" that pair up point for point. A flat bevel has two,
  joined by straight lines. A rolled bevel follows a curve; the CAD solid runs one smooth surface through
  nine sections of it and the sliced solid reads the same curve finely. A full roll leaves the top at a
  tenth of the flat bevel's slope, not dead level, because the CAD engine cannot cut along a line where
  two surfaces only touch. A width is held to the room the body has, and
  a depth to three times the width.
- **The bevel's inner line can be drawn by itself** (`src/model/bevelline.js`, `body.edgeBevel.line`). Dragging any of its
  points makes it a line of its own, with the same tools as the body's outline: corners, handles, points added and
  removed. A point dropped on the body's edge is seated there and the bevel runs out to nothing. A line that crosses itself
  is named and not built.
- **Bevel sections** (`src/model/bevelsections.js`, `design.body.bevelSections`; asked for 26 December 2026). A stretch of the
  edge with its own width, depth and roll, from `a` to `b` counterclockwise, coming in over `taper` at each end. `join: 'blend'`
  changes the main bevel's own numbers along that stretch, so it stays one surface with no crease. `join: 'own'` is a second
  bevel, built by the same code with nothing outside its stretch, cut after the first: the deeper of the two is left. Its line can
  be drawn (`line`, an open line with its ends on the body's edge); `closedLine` runs it back round the body's edge to make the
  closed line the code expects. With the main bevel off, every section is a cut of its own (`g.bevelParts`). `cutaways` finds
  where the cutaways are for the Add menu. In the CNC vectors a separate section is a guide layer,
  `TOP_BEVEL_SECTION_<n>_AREA_UP_TO_<depth>_DEEP_AT_THE_BODY_EDGE`; a pickguard keeps off its area.
- **Bevels in the CAD solid are cut first and one at a time**, each compared with what it takes off the sliced solid. When the
  engine returns a wrong one (often the body handed back uncut, with no error), that one cut is tried again: with a little give,
  in pieces, then in flat strips. If none is right the save is refused and the section is named.
- **The back edge** (`src/model/backside.js`, `body.backBevel`, sections with `side: 'back'`; asked for 26 December 2026: "let's
  add the same options for the back"). `asBack` hands the top's own bevel code a design whose top is this body's back, so a bevel
  there is the same shape by construction; `solid.js` and `step.js` then turn it over. In the design it is `backBevel`, worked out
  it is `g.backEdge` and `g.backParts`. `g.backAt(x, y)` is how much wood is gone from the back at a place (bevels, heel, belly cut).
  On the drawing it shows on the back only. Guide layers in the back
  vector file: `BACK_EDGE_BEVEL_INNER_LINE_UP_TO_<depth>`, `BACK_BEVEL_SECTION_<n>_AREA_UP_TO_<depth>_DEEP_AT_THE_BODY_EDGE`.
- **Flat neck plate** (`src/model/neckplate.js`, `neck.plate`; asked for 28 December 2026: "stop the round over before it gets to where the
  rear plate would land ... and then just do a small roundover"). The plate is drawn round the four neck screws, so moving a screw
  slants its end. Beside it the back roundover (`easedRound`) goes down to a small radius, held to the room between plate and edge, and
  tapers back to full size; the ends sit where the plate puts them or where they are dragged (`from`, `to`). In the slices, what the full
  roundover takes off beyond the small one is a strip along the edge (`easedAway`); it starts a little outside the body, or hairs of wood
  stay standing. In CAD the engine's own changing fillet follows a law of its own (4 mm off) and fails on some bodies, so
  `src/export/easedslab.js` builds the slab from faces, both roundovers included, and holds the radius smaller where a bend is too tight.
  The same slab now stands in when the engine cannot roll a plain back roundover; the save dialog says so. A neck heel contour and a plate
  exclude each other. The plate itself is in no file: the body is.
- **The picture's faces** (`triangles` in `mesh.js`): three's triangulator filled part of a cutaway on about one body in twelve. Every face's
  area is checked, and a wrong one is cut in half until it is right.
- **Hardware** (`src/model/hardware3d.js`, sizes in `src/data/hardware3d.js`): pickups with their pole pieces, knobs in three shapes, switches,
  bridges with a saddle under every string, tremolo arms and screw heads, as simple solids (turned, flat, bar, bent bar) that the module
  turns into triangles itself, one mesh for each material. For looks only. Knobs, pole spacing, barrel saddles and the arm's reach are
  published; the rest is by eye. Pickups with a metal color are drawn with a cover. A flat solid's eased edge must stay under the radius of its corners.
- **Colors** (`src/data/colors.js`, `src/ui/Colors.jsx`, `design.looks`): for the picture only, picked by eye.
- **Neck heel contour** (`src/model/heel.js`, `body.heel`; rebuilt 26 December 2026 around the owner's sketch, after the first version
  "goes from bad to really bad pretty quick"). Three lines:
  1. **green** is the body's own outline between two places on it. It is not stored: `ends` holds only how far along the edge each place
     is from the neck, so it cannot come away from the outline;
  2. **red** (`line`) is where the carve runs out on the flat of the back. Until it is first changed it is worked out for the body on
     screen. A change that would tangle it, or take it off the wood, stops at the last place that can be cut (`setRed`). If the outline
     is moved onto it, it is held clear and goes back when there is room;
  3. **yellow** is the curve from red to green seen from the side (`cut`, `src/model/profile.js`) and its depth at green (`drop`), one for the
     whole heel or one each for the treble cutaway, the middle and the bass cutaway (`at`).
  The surface between them (`src/model/heelfield.js`) is worked out the way a stretched skin settles: 0 along red, 1 along green, even in
  between (Laplace's equation on a 1.25 mm grid). It cannot crease or fold. The yellow curves then turn that into depth, and one cubic
  B-spline surface goes through the grid. The slices are its level curves, the washers and checks read it, and the CAD solid is cut with
  that same B-spline face, so all of them agree. It runs on past green and red as smoothly as it can, so a cutter leaves cleanly.
  The first version joined green to red with straight lines; beside the neck those ran along the wall, which left the green line ragged and
  the surface creased. Along green the depth is now within about 0.2 mm of what is asked (0.5 mm on lines dragged to extremes). A treble or
  bass yellow curve that runs along the wall beside the neck is followed only as far as the skin stays smooth.
  The engine's quick volume (`measureVolume`) is several percent out on such a face; `measured` in `step.js` is the one to compare with.
  The end of the body under the neck can round out into a lobe (`setLobe`). The lobe is part of the outline, points and all, so there is one
  outline everywhere: no second one for the back, and no ledge. The panel is `src/ui/HeelPanel.jsx`, the side view `src/ui/HeelSide.jsx`, and the
  3D view `src/ui/HeelView.jsx` (`heelpatch.js` is its quick surface while something is dragged).
  A design from the first version opens with its rounded end turned into a lobe of the outline and its carve started afresh.
  Guide layer `BACK_NECK_HEEL_CONTOUR_AREA_UP_TO_<depth>`. It shapes the body only: the neck keeps its square heel in the pocket.
- **The drawing's back** (`Canvas2D.jsx`, `back`). Front / Back at the top left. The back is mirrored, as with the guitar turned over, and
  shows only what is on it. Picking a line turns the drawing to that line's side, the bridge, pickups and controls
  stages turn it to the front, and the 3D view opens on the same side.
- **Neck screws with washers** (`src/data/washers.js`, `design.neck.washers`). A countersunk washer under each screw in place of a
  neck plate. Each recess is a flat floor one washer deep below the lowest wood round its rim, so no part of a washer stands
  proud of the contour, and its depth is measured from the flat back face. Screws can be moved off the plate's pattern. Checks:
  a washer off the neck or near the body's edge, thin wood under one, two that overlap, and a screw that reaches the fretboard or
  hardly reaches the neck (once its length is typed). Holes `BACK_NECK_SCREW_WASHER_RECESS_<d>_HOLE_<depth>_DEEP`. The screws run
  square to the back, not to the contour.
- **Purfling channel.** A groove along the edge bevel's inner line. It is in the 3D picture and the CNC
  vectors only: cut along the bevel's crease, the CAD engine fails on some outlines, so it is left out of
  the STEP and STL and the save dialog says so.
- **Belly cut.** A wide, short cone, depth = drop x (1 - rho), set by a center, a length (parallel to the
  centerline unless turned), a reach and a depth, with a short blend at its rim. The rim blend is a true
  rolled radius in the CAD solid; the sliced solid works it out approximately, and the screen says so.

The same CAD solid can also be saved as a binary STL for programs that do not read STEP (Vectric Aspire
is one): a closed mesh whose flat facets stay within 0.02 mm of the true surface. STL records no units;
the numbers are millimeters.

**The saved model is checked.** OpenCascade can return a wrong solid with no error. Before a file is
saved, its volume is compared with the sliced solid of the same body. If a rolled edge bevel is the
cause, the bevel is rebuilt from flat strips and the dialog says so; if the volumes still differ by more
than 0.3%, the save is refused.

Known limits of both files, all stated in the save dialog:

- A straight edge of the outline that ends in a sharp corner at both ends is left square, not rounded
  over: on the starting shape that is the body's edge across the neck pocket (only its back edge, behind
  the heel, is left in the wood; the pocket takes the top). The engine cannot be trusted there. Depending
  on fractions of a millimeter in where the corners sat it returned a flawed face, or a face it called
  valid that could not be meshed and left a hole in the STL. The result carries `squareEdges` and the
  save dialog says to round that edge over by hand. The 3D picture and the weight still show it rolled
  (about 0.1 cm3 of wood).
- A roundover larger than the tightest outside curve of the outline cannot be rolled. Measured with the
  built-in outlines: the T-style rolls up to about 4 mm, the J-style about 6 mm, the double-cut 6.35 mm
  but not 12.7 mm. The save is refused with a plain message, and the "square edges" choice still works.
- Bridge post, tailpiece stud, string ferrule and bridge screw holes are drilled only once the builder
  has entered a depth for them. No depth is ever filled in for them.
- It is the body only. There is no neck yet.
- It does not work inside a claude.ai artifact.
- Building runs on the page's main thread, so the page pauses for a few seconds.

## The neck pocket

The pocket is a direct cutout of the neck that sits in it (the owner's rule, 22 November 2026): its sides
are the fretboard's edges, a straight taper from the heel's width at the end of the heel toward the nut's
width at the nut (`neckHalfAt` in `src/model/design.js`, `pocketHalf` in `derive.js`). There is no
separate pocket width any more: the old `mouthWidth` number is gone, and nut width joined the
measure-before-you-cut list because it now sets how wide the pocket is at the body edge.

- Corners of the body beside the pocket snap onto its edges (`seatedCorner`, `seatOnPocket`): within
  3 mm (`POCKET_SNAP`) a corner point is moved onto the fretboard's edge at its own height, and two
  corners within 0.5 mm of level (`POCKET_LEVEL`) are made level. It happens while a corner is dragged,
  when a neck number changes, when a starting shape is chosen and when a file is opened. Smooth points
  and mirrored outlines are never moved. A corner 3 to 8 mm off is named in the build checks.
- The starting shape is the owner's own double-cut (16 points, sent 22 November 2026). As he drew it the
  two corners at the neck were at -28 and 26.93 mm and 0.03 mm apart in height; seated, they are at
  +/-26.68 mm and level.
- In the CAD solid the pocket's cutter does not follow the pocket where there is no wood beside it
  (`clearOfEdge` in `src/export/step.js`): from the point where the body's edge comes within 0.1 mm of
  the pocket's side, the cutter steps 1 mm outward. On the T-style the body's treble edge runs along the
  fretboard's edge for about 15 mm; with the cutter's wall lying on that edge the engine handed back a
  body with no pocket at all and no error. Wood thinner than 0.1 mm beside the neck is not left in the
  3D file. The 2D vectors and templates keep the pocket exactly as drawn.
- The binding channel's cutter goes in as two pieces that overlap by 1 mm: as one closed ring the engine
  skipped the whole cut on the starting shape at a width of exactly 2 mm (1.9 and 2.01 mm were fine).
- `test/pocket.test.mjs` holds each of those cases against the sliced solid, in its own process.

## The neck

`src/model/neck.js` shapes the neck's shaft and heel; `buildNeckSolid` in `src/export/step.js` makes the
CAD solid; the 3D view draws the same cross-sections.

- A flat top, where the fretboard is glued. The fretboard and frets are not part of it.
- Thickness at the 1st and 12th frets comes from a profile (`src/data/neckprofiles.js`, Warmoth's
  published figures) or is typed in. The wood is thinner than that by the fretboard's thickness.
- Across, the back is a superellipse: fullness 2 is a half ellipse. No maker publishes numbers for this
  curve, so fullness, fretboard thickness and the blend length are starting values tagged "assumed".
- The round back blends into a square heel as deep as the pocket plus what stands above the body, with
  the pocket's own outline. The model sits in the pocket, in the body's own coordinates.
- The headstock begins where the fretboard ends, past the nut line, or `head.levelMore` farther on (`neck.headY`,
  `neck.lead`; `levelPast` in `truss.js`). Up to there the neck carries on: its top level, its sides on the fretboard's
  edges, so the nut and the end of the fretboard have wood under them. Everything about the headstock (its outline, its
  tuners, the volute, the tongue, the side view) is measured from there. Below, "the nut" means that line.
- The headstock is a flat slab tilted back, to an outline drawn in the app. The outline is
  drawn flat, at its true shape, above the nut on the drawing, and edits like the body outline; its two
  ends are pinned to the neck's edges where it begins (`outline.open`).
- The back of the neck and the back of the headstock are one continuous surface. Seen from the side,
  the back's line bends from the neck's line into the headstock's, starting a third of the transition
  length behind the nut. Past the nut the cross-sections lean back a little more each time (all their
  planes pass through one line 45 mm below the nut, so none cross inside the wood), widen and square up;
  at the end of the transition length the section is the flat headstock's own, exactly.
- Each section past the nut is drawn wider than the headstock and trimmed to the outline, the way a
  headstock is sawn to its outline and carved after: its edges are square to its face, thin at the nut
  and full thickness where the carve runs out.
- The volute is a mound on the crown of the back, highest on the centerline under the nut. It dies away
  to nothing, and level, at the neck's edges and along a rounded line toward the heel and toward the
  headstock; each of those sides has its own length, so the two slopes can differ. Smooth is rounded over
  the top; peaked comes to a point. It cannot reach past the end of the transition.
- **The U ridge** (`voluteStyle: 'ridge'`, what new designs start with; `ridgeSurface` in `neck.js`) is a crest line shaped
  like a U: its bottom, the high spot, is on the centerline and its arms run into the sides of the headstock. The surface is
  lofted between three guide lines through the same points: the foot of a ramp toward the heel, the crest, and the end
  of a hollow cove on the headstock's back. Each point (`head.ridge.points`) says how far out from the centerline it is
  (`a`, 0 to 1), how far past the nut (`s`), how high (`out`), and the lengths of its ramp and cove. The guides are
  monotone curves, so they never wiggle between points. The crest always falls on the same point of each cross-section,
  with extra sections at the bottom of the U, which is what keeps it a crisp line. `src/ui/VoluteView.jsx` shows the neck in 3D
  with every point draggable; `ridgeEdit.js` holds the changes, shared with the number boxes. A drawn side view does
  not apply to it. All its starting numbers are assumed.
- A tongue (the fourth volute shape) is the flat of the headstock's back carried down the back of the
  neck to a round or pointed tip, with a crisp edge, as on a dart or a tongue volute. Behind the nut it
  stands a set height out from the crown; at the nut it is four fifths of the nut's width; past the nut
  it spreads to the headstock's full width within one and a half cove widths. Outside its edge the surface
  returns to the neck's round back through a cove (a quarter circle in section, upright at the tongue's
  edge), which narrows where the tongue's edge is near the neck's edge so it never leaves a step there.
  Every section carries the tongue's edge at the same point of its outline, which is what keeps that edge
  a crisp line. Its outline comes from numbers; it cannot be drawn yet.
- Past the nut the sections lean back smoothly, from upright at the nut to square with the headstock's
  face, over a length long enough that no two cross within 30 mm of the face. (A lean that started or
  stopped abruptly left a faint line across the flat of a tongue.)
- The side view of the back can be drawn (`head.side`, `sideLine` in `neck.js`, `src/ui/SideView.jsx`).
  Each point is a distance along from the nut and how far the back stands out there from its plain line
  (the line it takes with no volute). The line through them is smooth, level where it leaves and rejoins
  the plain line, never overshoots between two points, and turns sharply only at a point marked as a
  corner. While it is drawn it replaces the volute's height, lengths and shape. Away from the centerline
  the height falls off as the mound does; where the line is lopsided about its highest point the two
  sides are blended by direction, so there is no crease between them. For a tongue the line is the height
  of the tongue's flat and its first point is the tip. Points are stored relative to the plain line, so
  changing the headstock angle or thickness keeps the drawn shape.
- The sawn edge of the headstock grows in height steadily from nothing at the nut. (When the sections'
  extra width grew in proportion to the distance from the nut, that edge jumped to about 3 mm tall within
  the first millimeter and left a line across the back.)
- The neck's cross-sections are worked out only when something asks for them (the 3D view, the save
  dialog, the side view): deriving a design for the drawing takes about 4 ms without them and 70 with.
- The tongue's outline can be drawn (`head.tongueLine`, `tongueOutline` in `neck.js`,
  `src/ui/TongueView.jsx`): points give half the tongue's width at each place along from the nut; the
  first is the tip. A tip left smooth is round (the width grows as the square root of the distance from
  it, so the outline leaves the tip square to the centerline); a tip made a corner is pointed. The two
  edges mirror each other. Past the last point the tongue spreads to the headstock's full width within
  one and a half cove widths. While drawn it replaces the tip's position and shape.
- A flat headstock (`head.kind === 'flat'`) is level with the neck with its face stepped down below
  the neck's top by `drop`. From the nut the face curves down to that level through a scoop: an arc of
  one circle seen from the side (radius = (scoop² + drop²) ÷ (2 × drop)), straight across, level where it
  meets the face. Its sections stand upright (no lean), each with its top edge on the face; its back
  curves down from the neck's line to the headstock's back, which is deeper. The transition is never
  shorter than the scoop plus 5 mm. Everything else (volute, tongue, drawn lines, the stitched solid) is
  the same code as the angled headstock with an angle of 0.
- Both drawn lines are Bezier curves (`handleCurve` in `neck.js`, `src/ui/lineEdit.js`). Each point has a
  handle on either side, stored as an [along, value] offset; a point with no handles of its own gets
  automatic ones (a third of the way to each neighbor, along the smooth never-overshooting line the
  editors had before, so older designs draw exactly as they did). Because the line must give one value at
  each place along the neck, a handle reaches no farther along than the next point, and two that would
  pass each other are shortened until they meet. Dragging a handle on a smooth point turns the opposite
  one to stay in line; on a corner it does not. "Automatic handles" drops a point's own handles.
- The side view of the back is one curve: the plain line of the back, less how far the volute or the
  tongue's flat stands out at each place along the neck (`head.centerOut`). The crown of every
  cross-section lies on it. Past the nut the sections lean, so each one's centerline meets the curve a
  little way from where the section meets the face; the section finds that place and takes its height
  there. (Before 17 November 2026 the height was looked up by the section's own place along the face,
  so the built back sat up to a few millimeters along from the line drawn.) A drawn line, the volute and
  a tongue's rise all end by `head.lineEnd`, where the last leaning section's centerline meets the back.
- In the side view editor a handle is drawn along the back's line as it really runs on the picture: its
  stored rise is combined with the slope of the plain line at its point. (Drawn without that slope,
  handles past the nut sat at an angle to the curve they were shaping: the owner's complaint.)
- Tuner holes (`head.tuners`): none, three a side, or six in a line on either side. Each row lies on a
  straight line from its first hole to its last, set by five numbers. They are on the drawing, in the 3D
  view as dark plugs, in the build checks (inside the outline, clear of the carved transition, hole size
  to measure), and in the headstock's own vector file. They are not cut into the 3D model of the neck.
- The vector pack has a third file when the neck has a headstock: `...-cnc-headstock.dxf`, the headstock's
  front face laid flat at its true shape, with the level stretch past the nut (x across, y along from the nut line), on layers
  `HEADSTOCK_OUTLINE`, `GUIDE_CENTERLINE_AND_NUT_LINE` and `THROUGH_TUNER_<size>_HOLE`. It is a separate
  part with its own box and does not line up with the body files.
- The CAD solid is built with no cutting or joining operations. The skin joins each cross-section to the
  next with straight lines; sections are 1 mm apart wherever the shape is changing (within about 0.01 mm
  of the true curve) and 10 mm apart on the plain shaft. The heel block and the flat of the headstock are
  each drawn with one end open and stitched to the skin edge to edge, so there is no step at either.
  A neck STEP file is about 17 MB for that reason.
- Tried and given up, in this order: a headstock slab fused to the shaft (the owner: "unusable"); two
  smooth surfaces sewn at the nut with the slab fused on (he saw a seam at the nut and a step at the
  slab); one smooth surface trimmed by cuts (the engine returned a wrong solid about one time in three);
  one smooth surface with stitched ends (it rippled on some settings while passing the engine's own check).
- The neck's volume is the shaft by its cross-sections, the transition as the closed shape its sections
  make when joined by straight lines, and the flat part's area times its thickness. The CAD solid must
  match it within 1.5% or it is not saved; in a sweep of 48 randomized headstocks all were within 0.2%.
- Not in the 3D model of the neck: tuner holes, nut slot, truss rod channel, heel screw holes.

## Controls, plates and routs

`src/data/controls.js` holds the parts (pots, switches, jacks: body, depth, hole, threads, each size with its basis and
source); `src/model/controls.js` does the geometry; `src/ui/ControlsPanel.jsx` is the panel.

- **A part is mounted on something** (`mount`): null is the body's own wood, with the part hanging in a back cavity, so
  its hole goes through the wood; a plate's id means it hangs in a rout in the top, and its hole is in the plate only.
- **Plates** (`design.plates`) are a rectangle, a drawn outline (the same point editor as the body), or lines loaded
  from an SVG or DXF: the biggest closed line is the edge, round ones are holes, the rest are openings. They are cut
  away around the neck and the bridge, opened for the pickups, and their screws are spaced along what is left.
- **A plate stays on the body** (`body: true`, `flatTop` in `controls.js`): it is cropped to the body's outline, less the top
  roundover, binding, edge bevel, purfling and the arm bevel's start, less a margin (`edge`, 2 mm, assumed). The drawn
  outline is kept, so dragging the plate back brings the rest of it back. Plates loaded from a file start with this off.
- **Trimming** (`trimPlate` in `src/model/platecut.js`) turns the part that shows into the drawn line, once and for all: points inside the
  body stay exactly as they were, and the body's edge and the neck's side get the fewest points that follow them within 0.2 mm. The
  plate is still cut off at its margin afterwards, so that looseness never reaches past it (`NEAR_EDGE`).
- **Cutting in two** (`splitPlate`): the line's ends run straight on past the plate, and it has to go in once and come out once. The two
  pieces share the line exactly, with no gap. Parts, holes and hand-placed screws go to the piece they lie on, and a rout that
  follows parts goes along, or is doubled. The piece with more controls becomes the control plate, `finish: 'chrome'`: gray on the
  drawing, reflecting in 3D. Finish is only a look; the thickness stays the pickguard's until it is changed.
- **Screws by hand**: dragging, adding or removing one stores them all where they are (`screws.at`), and they stop moving by themselves until
  "Space them evenly" is pressed.
- **Routs** (`design.cavities`) are a rectangle, drawn points, or `follow`: one plain shape around the parts mounted on
  a plate (or in the wood), as deep as the deepest part plus the room asked for.
- **Cavities under a plate** (`src/model/underplate.js`; the owner, 28 December 2026: "have the cavities crop to inside the plate and
  pickguard, also leaving wood for the screws", and "an inward offset of the control plate and/or pickguard, with points that can be further
  refined"). Shape `under` is the plate's edge moved in (`rim`, 3 mm), less a round of wood at each screw (`post`, 3 mm; both assumed), less
  the smallest wall beside the neck pocket, with no corner tighter than the bit. Any other top cavity can name a plate (one that follows its parts does not, to start: the air beside the parts comes first) (`within`: its id,
  or `'all'` for the plates together) and is cut back to that same room; what was drawn is kept and shows dotted. As points, the line runs
  straight past the screws, and their wood is still cut out of it afterwards: so there are few points, and moving a screw moves its wood.
  Screws of a loaded plate are its small round holes within 12 mm of the edge. Cavities are shaped after the plates (`derive.js`), so a
  plate's screws never move for one. Under a whole pickguard the cavity runs into the pickup routs and can leave no place for a dowel hole.
- **Flush covers in the back** (`src/model/cover.js`, `src/data/covers.js`, `src/ui/CoverPanel.jsx`; the owner, 30 December 2026: "a way to make a
  step down for the cover to be mounted flush ... magnets hold it in, or screws ... one end ... angled downward so you can push it and it pops
  out, or ... a little finger hole"). With `cavity.cover` on, a recess as deep as the cover is thick (`coverDepth`) runs `ledge` past the cavity,
  whatever its shape. `cavity.lid` holds the rest. Screws or magnets sit on one line `inset` from the recess's edge, placed clear of the parts, or
  by hand (`lid.at`, kept relative to the recess); the cavity gives way to them (`post`), but a part keeps 1 mm of air first. The end that is
  pressed (`tip`) has a floor that slopes away, or a flat step a router can cut; the cover rocks where it starts, so the far end lifts by drop ×
  (what is beyond) ÷ (its length). It takes at most 45% of the cover. A finger notch is a round pocket over the recess's edge; a finger hole
  goes through the cover, over the cavity. Magnets have no starting size: the panel asks, with stock sizes in millimeters first, inches as a choice,
  or a size typed in (`MAGNETS` in `src/data/covers.js`); until then no hole for them is drawn or saved, and a check says so. The pattern names
  the hole in the unit the magnet is sold in. Designs saved with the old plain recess open with `hold: 'none'`, unchanged.
  In the CAD solid a recess with a sloped or stepped end is one cutter (`tippedRecess` in `step.js`), not two that touch. The slices cut
  the slope in 12 steps, each at its middle, so the volumes agree.
  In the back's vector file: `BACK_<CAVITY>_COVER_RECESS_<d>_DEEP`, `..._COVER_MAGNET_<size>_HOLE_<d>_DEEP`, `..._COVER_SCREW_<size>_HOLE_...`,
  `..._FINGER_NOTCH_<d>_DEEP`, `..._COVER_LOW_END_<d>_DEEP` (the flat step), `..._COVER_SLOPED_END_DOWN_TO_<d>_DEEP` (a guide). Each cover has a file
  (`...-cnc-cover1.dxf`), inside face up: `COVER_OUTLINE`, `THROUGH_...`, `INSIDE_MAGNET_POCKET_...`. The owner has not seen these names yet.
- **Wiring channels** (`design.channels`) are cut in the top or back like any rout. A *drilled* one is on the drawing
  and in the wiring check only.
- **What fits** (`partFits`, `clashes`, `uncovered`, `wiring`) feeds the build checks, the colors on the drawing and
  the cut-through picture of the picked part.
- Each plate gets a pattern under Templates and its own vector file (`...-cnc-plate1.dxf`): `PLATE_OUTLINE`,
  `THROUGH_PICKUP_OPENING`, `THROUGH_<PART>_SLOT`, `THROUGH_<PART>_<size>_HOLE`, `THROUGH_SCREW_<size>_HOLE`. The owner
  has not seen these names yet.

- **The lists** are long and grouped: 8 pots, 14 blade, toggle, rotary and slide switches. Where a seller gives only the
  cavity a switch needs, that depth stands in for the part's own, which is on the safe side, and the mark says so.
- **Screws keep clear of routs** (`edgeScrews`): one that would land in a rout, a part or a hole, or within 2.5 mm of one,
  moves along the plate's edge to the nearest solid wood. Where there is none, it stays and the build checks say so.
- **Starting pickguards** (`src/data/pickguards.js`): fifteen original shapes, thirteen for guitars and two for basses, each named for the kind of
  body it is usually seen on. They run past the body's edge and are cropped to it, so they follow any outline. They are
  not copies, will not fit a factory body, and the panel says so. The parts one covers move onto it (`withGuard`).

- **A floating pickguard** (`plate.float`; the owner, 28 December 2026: "a floating pickguard option like on a Les Paul with the little clip over
  the edge to hold it"): the plate stands `lift` above the flat middle of the top (4 mm, assumed), goes round the pickups instead of opening
  for them, and is held by two screws, placed by `floatScrews` or by hand. The screw nearest the body's edge (never the one nearest the neck)
  holds the clip, square to the edge (`floatHolds`); the others stand on posts. The clip is `FLOAT_BRACKET`: StewMac's and Kluson's published
  sizes, where its slot sits assumed. The checks say when the slot does not take the screw, or its side screw comes too near the top edge.
  The guard has its pattern and vector file like any plate; the hole in the body's side is in no file.

## Bridges and pickups

`src/data/bridges.js` holds the bridges in groups, a guitar's and a bass's apart (`bass`, `counts`). Each has its holes, its routs if any, its string spacing and its
sources; `placementNote` says how its place from the scale line was found. Boxes hold what the builder should measure.

- **Routs** come from the bridge's `geometry`, given the body's thickness, so a rout measured from the top but cut from the
  back leaves the right wood. All share `ref: 'bridge'`. Kinds: `bridge`, an ordinary rout; `bridgePart`, a deeper step
  inside one, which gets a routing template of its own; `cover`, a shallow recess for a plate. Both solids and the CNC
  vectors cut them like any other rout, with layer names on the same pattern.
- **Tremolos** share one builder (`tremolo`): the opening in the top, the spring cavity and the deeper part where the block
  swings. The openings are measured from Warmoth's diagrams, the depths are StewMac's. No published length or width for the
  spring cavity was found: assumed, in boxes, and named among the checks. The claw's screw holes are not drawn.
- **EverTune F** is from EverTune's own drawing. Its small ramp ahead of the pocket and its back-plate holes are not drawn.
- **Bigsby** (`bigsby` and the `BIGSBY` table in `bridges.js`, `g.bridge.vibrato`): the Gotoh tune-o-matic without its tailpiece, and a B7, B3
  or B6 hinged on the end of the body, or a B5 or B50 screwed to a flat top. Lengths and widths are printed on the maker's drawings; the
  bars and holes were measured on them. Two of those drawings do not agree with themselves: the B5's stated length is 11% more than its
  width and height allow, so it takes the B50's sizes, and the B6's hinge plate is up to 6% off. The casting's screw holes (two on a B7,
  four on a B5 or B50) are real holes, the size of the holes in the part. The hinge plate's holes are in the end of the body, where no
  sheet or file reaches: a note in the checks gives their places. The outline is our own drawing at those sizes.
- **Lipstick tube**: the original Danelectro rout only, his choice. 83.3 x 17.8 mm off a true-size drawing of the guitar he sent, the pickup from a
  dimensioned drawing. Its depth is assumed. Its two holes go right through, for the screws that set its height from the back.
- **Hardtails**: hole patterns from Warmoth's diagrams. No published distance from the scale line to the string holes was
  found (assumed, 12 mm).
- **Bass pickups** (`src/data/pickups.js`): fifteen routs from Warmoth's bass diagrams, ears and corners scaled from them; two
  EMG soapbars have only their length from EMG. The pickup's own edge is drawn 0.8 mm inside its rout. They are offered on a bass only.

**Routs from more than one maker** (28 December 2026): `src/data/pickuprouts.js` holds the whole Roswell set (the owner sent the drawings of the
Filter'Tron, P and J bass templates; the rest came from Partsland's product pages). A pickup's `rout` names one, null is the rout in
`pickups.js`; always ask `routOf(p)`. Its holes come out as `g.pickupHoles`: on the drawing and the templates, not in the CNC files or
the 3D model. Pickups with only a published housing get 0.4 mm of air (assumed).
**Hanging from a pickguard**: `hang` on a pickup type is its height screws' spacing; a plate that opens for such a pickup gets both
holes (`HANG_HOLE`), unless the pickup's own `hang` is off. The opening is the cover's size, not the base plate's.

## Guitars with five to nine strings

Six is the usual guitar and its saved names are unchanged. Another count is part of the neck's name (`guitar-<mm>-<frets>-<strings>`, `necks.js`).
Seven and eight take Ibanez's published widths at the nut and the 24th fret; five and nine go on from those (assumed). The heel's other
numbers are the six-string neck's. Bridges are for six strings unless `counts` says otherwise, so the others start with `guitarOwn`, a plate by
its size with no holes. `hum7` and `hum8` are offered at their own counts only, and any count can have a rectangle by its size. Changing the strings in the
Neck stage carries the nut, neck, tuners, bridge, fretboard and the body's corners along (`setStrings`, `changeStrings`).

## Headless guitars and basses

`neck.headless` (`src/model/headless.js`, `src/data/headless.js`). While it is on, the headstock is off, and the neck runs on level past the end of the
fretboard by `stub` (`levelPast`) and is cut square; that is in the neck's 3D model and its vector file. `g.clamp` is the string clamp on that wood, at
Guyker's published sizes. A headless bridge has `knobs`: the checks ask that a finger can reach them, either because the body ends there or through
the finger rout, which is cut only where the body runs on far enough to hold it. Switching between the two swaps the bridge (`setHeadless`).
Hipshot's drawings could only be read as text (its site turns away downloads: do not work around that), so its bridges have a size and a string
spacing but no screw holes, and which figure is the length is a reading. The eight-string one is the seven-string one a string wider (assumed).

## Bass guitars

`design.kind` is `'guitar'` or `'bass'`; the rest of the document is the same (`src/model/bass.js`, `src/data/bass.js`). A new design asks which
(`src/ui/NewDialog.jsx`), and every menu of bridges, pickups, necks, headstocks and tuners then offers only what fits (`bridgeFits`).

- Scales: 30, 32, 34 and 35 in, or any typed length. Strings: 3 to 12 (`changeStrings` changes the neck, nut, tuners and bridge with
  them; the body's corners and cutaways beside the neck follow its new width, `carryCorners`).
- **Published figures exist for four and five strings at 34 in only.** Any other neck is worked out from its strings' spacing and an assumed margin,
  tagged `assumed`, and listed under "Measure before you cut". Bridges are Hipshot's drawings (four to six), two bent plates, one bridge for each
  string (any number), or the builder's own plate.
- The body is one of the starting shapes stretched to the scale (`bassOutline`): original, by eye.

## Carved tops

`design.body.carve`, `src/model/carve.js`. The top is flat inside one drawn line, level round the edge, and falls from one to the other.

- **The surface**: a value that is 0 on the flat and 1 on the rim is settled evenly between them (as for the neck heel) and turned into a depth by
  the slope drawn from the side (`carveDepth`). It is one cubic B-spline surface, brought onto the rim exactly.
- **The topographic lines** (`topoLines`) are where that surface is a whole number of steps deep. Pulling one stores the place and the value it
  had (`pulls`); values move on a scale with no ends, so lines can crowd but never cross. A pull keeps off the flat and the rim, never steeper
  than about 55 degrees, and one beside a tight corner is eased off until the surface still meets the rim (`soft`).
- **Both solids**: slices 0.35 mm apart in `solid.js`; in `step.js` the slab's flat top is replaced by the level band and the trimmed surface,
  sewn (`carveTop`). Do not cut the surface with a tool: it took minutes and was often wrong.
- All depths of routs are from the flat middle. It takes the place of the top edge bevel and the arm bevel.
- CNC: guide layers `TOP_CARVE_FLAT_MIDDLE`, `TOP_CARVE_LINE_<d>_DEEP`, `TOP_CARVE_RIM_<d>_DEEP`. Templates: one for each line and the rim
  (`tooling.carveSteps`); the wood outside each is routed to its depth, and the steps' inside corners lie on the finished surface.
- Checks: wood left over back cavities, a pickup, bridge or plate off the flat, the neck pocket's wall.
- Edited on the drawing or in 3D (`src/ui/CarveView.jsx`). While it is, its lines lie over the parts so that they can be taken hold of anywhere.

## Semi-hollow bodies

`design.body.hollow`, `design.chambers`, `design.fholes`, `src/model/hollow.js`. A core with chambers routed in its face, and a top glued over it.

- **Chambers** (`g.chamberCuts`) fill each side between the rim and the center block, clear of every rout, screw and contour, until they are drawn
  by hand (`hollow.drawn`). Then they are kept as drawn and the checks speak up. Under a carved top the ceiling is level, so the middle is thicker.
- **F-holes** are cuts of kind `fhole`, as deep as the top. Twelve original shapes (`src/model/fholeshapes.js` draws the F's as
  a pen would: a line with a width, round eyes, and what crosses the middle), in the manner of two pictures the owner sent; any can be turned into
  points, or an SVG or DXF loaded. `twin` repeats it across the centerline.
- **Files**: `...-cnc-core.dxf` (`CORE_CHAMBER_<d>_DEEP`, measured from the core's face), the F-holes in the top file, a chamber template and a sound
  hole template. The 3D model can be saved whole, or as the core or the top alone (`part`).
- A pot or switch over a chamber needs no back cavity, and a chamber counts as a way for the wires.

## Drafting curves

`src/model/curves.js` (geometry), `src/ui/CurvesPanel.jsx` (panel), handles in `Canvas2D.jsx`. Circles, ellipses, straight
edges and French-curve edges (`design.curves`) to shape an outline against. A sweep's bend changes at a steady rate from
one end to the other (a clothoid, the curve of railway transitions); an S does the same through zero. They are mathematics,
not a copy of any maker's set, and the screen shows both end radii. `followCurve` replaces the stretch of an outline
between two places where it meets the curve by the curve itself, within 0.03 mm; where the two nearly line up the
join is made smooth, otherwise it is a corner. Outline points dragged near a curve settle onto it; a curve's ends settle onto an
outline. Works on the body, the headstock, drawn plates, drawn routs and the bevel's line. Curves are saved with the design and are in no file.

**Pushing** (asked for 24 December 2026: "as I drag it into contact, it rounds out that shape and then smoothly transitions past
it ... and would spring back if I pull it back"), how a new curve starts. `src/model/push.js` lays the line exactly on the
curve where the curve has crossed it, then runs it back to its old shape over a stretch at each side with no kink and no jump in
how sharply it bends. How far it may run is on the panel ("Spreads past it", 60 mm to start, assumed). It is refused, and the
line left as it last was, when the push would cross itself, bend tighter than 1.5 mm, or start on a sharp corner.
`src/model/shaping.js` keeps the line as it was (`design.rest`), so every drag starts from that and pulling the curve away gives
back the very same points. Moving one of the line's own points makes that shape the new start. "Only a guide" is the older way:
lay a curve across and press the button.

## Drawing cleanly

Asked for 26 December 2026, on drawing a pickguard. `src/model/snap.js`, used by every editor of points; the Snap menu holds the switches.

- **Lining up** (on to start). Within 5 screen pixels, a dragged point takes the x or y of another point of the line, the
  centerline, or the edge or middle of a pickup or the bridge, and a dashed guide shows which. A handle within 5 degrees of level
  or upright, or 3 of straight at the next point, goes there.
- **The grid** (off to start): 1, 2, 5 or 10 mm, or 1/16 to 1/2 in, measured from the centerline and the scale line. A mark
  nearer than the grid line wins.
- **One side** of an outline, picked by a click on it when the outline is already being edited (`sel.kind === 'span'`): Curved, Straight,
  Level, Upright, Add a point. A straight side has no handles; a smooth point at its end keeps its curve running on from the
  side, also when the side moves (`keepRunning`). An end that cannot move, or that belongs to a level (upright) neighbor, stays.
- Alt passes all of it by. Shift keeps a move level or upright, and a handle to eighths of a turn.

## Drawing on paper: the grid sheet, the photo and the trace

Asked for on 24 December 2026: a sheet to "print out, tape together and draw their design on paper, then photograph and upload",
shown behind the guitar, with a tracing of the black marker line. Body stage, Photos and outlines, Add.

- `src/model/gridsheet.js` is the layout, `src/export/sheet.js` the PDF: six Letter or A4 pages on their side, a 1/4 in or 5 mm
  grid counted from the centerline and the scale line, crosses that neighboring pages both print, a 6 in bar to check the
  printer, and ten black targets. The targets and the drawing space (460 x 542 mm) are in the same places on every version, so
  a photo needs no code. No target crosses the edge of a page. The corner targets have smaller dots than the six between, and
  those are unevenly spaced: with a corner cut off the photo, evenly spaced ones were once taken for corners. The grid is pale blue so the trace can tell it from marker.
- `src/core/marks.js` finds the targets (a dot in a ring), works out which is which (a lone dot marks the top left) and squares
  the photo up. The six between the corners measure the result: the dialog says how far they land from where the corners put
  them. If the corners are not found, they are set by hand. A lens's own bending is not corrected.
- `src/core/trace.js` traces the biggest closed line that is twice as dark as the paper around it, along the middle of the
  marker's line, and closes breaks up to 5 mm. Drawings inside or beside it, pencil and the grid are left out. The
  corners at the neck pocket then snap onto the pocket like any body's.
- Photos are read in the browser and go nowhere. The squared-up picture (2.5 pixels per millimeter) is saved in the design.
- `test/sheet.test.mjs` uses pictures made from the layout by `test/sheet-photo.mjs`: tilted, turned, shadowed, noisy. Traced
  bodies come back within 0.8 mm, and the saved PDF itself, taped and warped by a program, within 0.4 mm. No sheet has been printed, drawn on and photographed yet.

## Copying a guitar from a photo

Asked for on 27 December 2026: "tell the scale length of the guitar in the image, then place a guideline at nut, the 12th fret and
the bridge and it will accurately scale it and place it as a faded ghost image." Body stage, Photos and outlines, Add, Photo of a guitar.

Each photo has a Fade slider under its name, and the Show menu has one for every photo at once (28 December 2026: "The photo should have
fade controls"; it was there before, but a long file name pushed it off the panel). 0% is the photo as it is. While the slider moves only
the picture follows; letting go keeps it, as one step to undo. The Show menu also hides the pickguard and plates by themselves, on the
drawing and in 3D ("turn off the pickguard to see the cavities below"). In 3D the menu lists only what that picture has, and
hiding the neck or the hardware there leaves the drawing as it was. Picking a
hidden plate in the panel brings the plates back.

- `src/core/photoscale.js` is the working out. The nut and bridge lines give size and direction, for a photo lying any way round. The
  12th fret is half a scale length from the nut, so where its line falls between the others says how far the camera was tipped along
  the guitar. One perspective puts all three lines where they belong, and the photo is redrawn through it, upright.
- The bridge line goes on the saddles, which is what a person can see. They sit behind the scale line by the average of the design's
  own treble and bass compensation, and that is allowed for.
- Nothing across the guitar is measured. Its size there comes from the size along it at the middle of the photo, which is right to the
  cosine of the tilt: at 10 degrees, about 3 mm at the edge of a body. A camera tipped sideways, a cropped photo of a tilted guitar and
  a lens's own bending are not corrected. The window asks for a straight-on photo and for one known width to be checked.
- `src/ui/PhotoScaleDialog.jsx` is the window. The faint frets (3, 5, 7, 9, 15, 17) are worked out from the three lines, so they are the
  check: if they lie on the photo's frets, the lines are right. If the photo's scale length differs from the design's, a box, on to
  start, gives the design the same one.
- The finished picture (at most 2.5 pixels per millimeter) is saved in the design with its scale length as `scaled`. "Set its lines
  again" opens that picture, not the first photo. Any photo on the drawing can be scaled this way, or by hand.
- `test/photoscale.test.mjs` has its own pinhole camera; the click-through step's photo (`test/guitar-photo.mjs`) is tilted by the
  browser. Neither shares code with the app. No real photo has been tried.

## Drawing over a photo, point by point

Asked for on 27 December 2026, copying a boutique guitar: "no template and just put in a bunch of points at all the major junctions
and bends and then edit them". Body stage, "Place your own points"; also for a pickguard (Add menu) and the headstock.

- `src/model/laying.js` is the working out and `src/ui/Laying.jsx` the screen. While a line is being laid it is only spots, curve or
  corner, kept in `App.jsx` (`lay`) and not in the design; Undo takes back the last one. The curve through them has handles as long as a
  circle through two neighbors would have them. The old body is put away meanwhile, so the photo is seen whole.
- A spot of the body near the fretboard's edge at the neck pocket becomes a corner on that edge (`pocketSpot`; Alt passes it by).
  Finishing drops what was shaped along the old outline: the bevel's drawn line, bevel sections and the heel.
- A headstock's first and last points stay on the corners of the neck; it may be laid from either side.
- **Pickguard screws placed by hand** settle on a line at one distance from the plate's edge (`onScrewLine` in `platecut.js`), drawn dashed
  while one is moved. Alt passes by it. Changing the distance moves the screws that are on the line; a button brings in the rest.
- **An angled headstock** is drawn flat at its true length, but a photo shows it shorter by the cosine of its angle. So a scaled photo is
  drawn 1/cos(angle) longer from where the angle begins (`photoAt` in `Canvas2D.jsx`; `lean` on the photo switches it). It follows the
  angle set in the Headstock stage, so that has to be right first. A flat headstock needs none. Not corrected: the headstock lies a
  little farther from the camera than the body, so it also looks slightly smaller all round.
- **Speed**: a drag redraws only what changed. The places of the dowels, the checks, the 3D solid and saving wait until the point is let go.
  With a photo and a pickguard on, a step took 0.6 seconds; it takes about 0.03. A click-through step holds it under 0.2.

## The truss rod channel

`src/model/truss.js`. A straight channel with a flat bottom on the centerline of the neck's top face (the
face the fretboard is glued to), for a two-way rod, with an optional wider pocket for the adjuster at the
headstock end or the heel end.

- **No size is built in.** The Fretboard Designer has no truss rod, and rods differ by maker, so every
  number starts at 0, which means "not entered". Until width, depth and length are typed in, the channel
  is not drawn and is in no file; the build checks ask for the missing ones. The adjuster's pocket needs
  all three of its sizes, or none.
- Build checks: the wood left under the channel at its thinnest place (the neck's depth on the centerline,
  volute included, less the channel's depth; an error at zero or less; no least thickness is built in),
  a channel wider than the neck, a channel running out of the end of the heel (a warning when the rod
  adjusts at the headstock, a plain note when it adjusts at the heel), a heel adjuster nothing opens to,
  and a neck screw coming up under the channel or its pocket.
- It is drawn dashed on the drawing and saved in a vector file of the neck's own, `...-cnc-neck.dxf`:
  x across, y along from the nut line (heel toward -y, the same way round as the headstock's file).
  Layers: `NECK_OUTLINE`, `GUIDE_CENTERLINE_AND_NUT_LINE`,
  `TOP_TRUSS_ROD_CHANNEL_<width>_WIDE_<depth>_DEEP`,
  `TOP_TRUSS_ROD_ADJUSTER_POCKET_<width>_WIDE_<depth>_DEEP`. The owner has not seen these names yet.
- Stated on screen: the ends are drawn square (a round bit leaves round ends); the channel is not in the
  3D picture or the 3D model; a headstock-end pocket is drawn in the plane of the neck's top face, so on
  an angled headstock its depth is measured from that plane and the wood under it there is not checked.

## The nut

The nut's slot is cut in the fretboard, and is in the fretboard's own files. On the guitar the nut is read from the
fretboard and drawn (`nutFromFretboardFile`, `buildNut` in `src/model/truss.js`;
stored as `design.neck.nut`). Until the guitar has a fretboard its thickness is the Fretboard Designer's starting value,
1/8 in (`NUT_THICKNESS_START`, assumed), which can be typed over under Headstock, so the neck always has room for one.

- Read from the file: `nutThickness`; `zeroFret` and `nutZeroGap` (the nut sits that far behind a zero
  fret); `nutMount` and `spaceBeforeNut` (a 'flush' board ends at the back of the nut, a 'shelf' board
  runs `spaceBeforeNut` past the nut line).
- Drawn: the nut as a solid bar with its front face on the nut line (or behind the zero fret), and the
  fretboard carried on past the nut line to its end, both following the fretboard's edges.
- In the 3D picture the nut stands on the neck in its slot, and the fretboard runs on to its end. Nothing is cut for it
  in the neck, and it is in no file; the panel says so. "Reset the nut" under Neck puts it back to the start.
- Two things follow the nut. Both start at the end of the fretboard, `boardPast` beyond the nut line: the headstock
  (its angle or its scoop; the owner's rule of 26 December 2026), and the truss rod's headstock-end pocket, which runs from the channel's end
  to its length past the end of the fretboard (so that length is what is left open on the headstock).

## The fretboard, and the checks that tie the guitar together

Asked for on 22 December 2026, after the owner looked at LuthierXpert (a Windows program that draws,
checks and machines a whole guitar): "match and exceed all they offer", starting with the fretboard and
the checks its maker calls a solver.

**The fretboard** (`src/model/fretboard.js`). Loading a Fretboard Designer build file now keeps the whole
file, not only its scale and nut. Nothing about frets, slots or inlays is worked out here: the Fretboard
Designer has already placed them, and this app puts them on the guitar as the file has them.

- Stored as `design.fretboard`, in millimeters from the nut (`x` across, `s` along toward the bridge):
  the board's four corners, every fret line, every slot's outline, the face inlays (dots or blocks), the
  side dots, both radii, the thickness, the slot width, and how much the wood is cut back for binding.
- The pocket is a direct cutout of the fretboard (the owner's rule), so on loading the neck takes the
  fretboard's width at the nut and at the end of the heel (binding included), and the body's corners at
  the pocket move with it. The heel stays the same distance from the bridge.
- It is used only while it fits: change the scale or the fret count here and the file is set aside, the
  frets go back to equal temperament from the scale, and a build check says so.
- A fanned-fret file and a left-handed file are refused in plain words. A file with settings only (no
  drawing in it) loads as it did before.
- The Fretboard Designer measures the scale along the outer strings, which lean, so its frets are up to
  0.06 mm nearer the nut than "scale x ratio" along the centerline. The file's positions are drawn.
- That describes a file whose drawing is not what its settings give (one written by another version). It is
  drawn as it stands and cannot be changed here. Every other file becomes a fretboard to go on designing.

**Designing it here** (`src/fretboard`, asked for 23 December 2026: "roll it directly in so everything happens in
one place"). A fretboard is its settings, the `params` of the Fretboard Designer's build file.

- `engine.js` is the Fretboard Designer's calculating code, word for word: `node tools/import_fretboard.mjs
  <its index.html>` writes it, the Vectric gadget (`gadget.js`), and fingerprints of the files of 53 fretboards made by
  the original code (`test/fixtures/fretboard-golden.json`). Do not edit it by hand: change the original and import again.
  `test/fretboard-files.test.mjs` holds every file to those fingerprints, byte for byte.
- `inlays.js` is what this app adds to it, kept outside the engine: trapezoids with the wide end toward the nut, and inlays
  from an SVG or DXF (`OwnInlays.jsx`), one shape at every marker or several laid out in order. With neither in use, every
  file is still the original's, byte for byte.
- `ends.js` adds the shape of the bridge end (square, round corners, curved out or in) and binding that goes round it. The end
  never reaches past the length set, and is held back so the last fret keeps its full width. It is in the drawing, 3D picture,
  DXF, SVG, STL and smooth STEP and IGES. The Vectric gadget and the standalone page do not know it: they open a build
  file with a square end, which the save dialog says. With a square end and side binding, every file is still the original's.
- `board.js` joins it to a guitar. The settings are `design.board`, and `design.fretboard`, the neck's scale, frets and
  widths, the nut, the string spacing at the nut and the compensation are all worked out from them (`applyBoard`). A change
  under Neck is turned into the settings that give it (`changeNeck`): a new nut or heel width moves the margins and the
  spacing at the nut, never the bridge's spacing. "Design a fretboard for this neck" leaves the neck and pocket as they are.
- The Neck stage has two parts, Neck and Fretboard (`BoardPanel.jsx`, `BoardView.jsx`).
- "Fretboard only", at the top of the page, is a fretboard with no guitar around it (`BoardApp.jsx`): any number of
  strings, fanned, left-handed, bridge holes. It is saved separately from the guitar, and an address ending in `#fretboard`
  opens it directly, for a link or an embedded frame.
- The smooth STEP and IGES use opencascade.js 1.1.1, the engine the standalone page uses, fetched when asked for. It is not
  the engine that builds the body and neck.
- The Neck Angle Calculator page inside the Fretboard Designer is not here; its math runs as the bridge check, below.

**Will the bridge reach the strings** (`src/model/fit.js`). This is the owner's own Neck Angle
Calculator (the `solve` function inside the Fretboard Designer) run on this guitar: with a flat pocket
the tops of the saddles must sit at heel height above the body + fretboard thickness + fret height + the
strings' rise from nut to saddles. That is compared with how high the bridge adjusts. When it does not
reach, the check names the flat pocket depth and the pocket angle that would fix it. The angle is not
cut: an angled pocket is not built, and the check says that too.

- The numbers it starts from are that calculator's own starting values (`src/data/setup.js`), tagged
  `assumed`: fret height 0.045 in, action 0.055 in at the 12th fret, 0.020 in at the nut, and saddle
  heights per bridge (hardtail 0.38 to 0.60 in, tune-o-matic 0.50 to 0.82 in). The bridge's range is on
  the measure-before-you-cut list, and the builder can type his own.
- Checked against the calculator's own code on 400 random guitars: the two agree to fourteen decimal
  places (saddle height, the angle, the verdict, and the pocket depth fed back through it).

**The other checks** (`src/model/checks.js`): the neck is as wide as its fretboard; the fretboard reaches
the end of the heel; the outer strings stay on the fretboard at the nut and the last fret; the file was
drawn for the same number of strings and the same saddle spread as the bridge.

**The line under the drawing** (`src/ui/FitBar.jsx`) shows whether there is anything to fix (press it
to open the list of build checks beside the drawing), then scale, frets, nut width, body size and saddle height (press them
to open the measurements, which hold the rest: heel width, nut to heel, pocket depth, fret tops). It reports the build checks; it does not check anything itself.

## Not built yet

In the cutting plan, the Aspire add-on and our own G-code: the neck and headstock, semi-hollow bodies, binding and purfling channels, roundovers. No feed or speed is suggested.
In our own G-code: a drill cycle, cutter compensation, a style of G-code for one particular control, clamps, a resting cut for what a large ball nose cannot reach.

The Neck Angle Calculator's own page and its printed templates, side dots on the guitar's drawing, the fretboard's radius in the 3D picture, cutting an angled
pocket (the angle is worked out and reported only), a carved top's rise in the bridge height check,
a flush cover over a tremolo's spring cavity, countersinks in a cover, a cover as a 3D file, the sloped end of its recess in the Aspire plan and our G-code (a guide line; a flat step is cut),
a neck plate in any file, wood grain, bursts and aged finishes, exact models of real hardware (and loading a maker's own model), the T-style bridge pickup in the 3D picture, fine tuners, engraving on a plate,
neck screws or washers tilted to follow the heel's slope, a contoured heel on the neck itself, a heel carved into a neck-through or set neck, a purfling channel on the back, rounding a drawn corner to a radius,
guitars with fewer than five or more than nine strings, and twelve in pairs, tremolos for more than six strings, a headless tremolo, the screw holes of headless bridges, string clamps and the plain bridge for other string counts, EverTune's T and G models,
a drilling guide for the end of the body under a Bigsby's hinge plate, the Bigsby B11, B12 and B16, the bridges of the Mustang and Toronado (no hole drawing found that could be read), a tremolo's claw
screws and its arm, a locking nut, set necks and angled pockets, fanned frets, left-handed bodies,
a chamber whose ceiling follows a carved top, a back carved like the top, kerfed linings and braces, a slope in a cavity's floor to follow the carve, binding round an F-hole, a floating pickguard bent to follow the carve,
3D models of the neck, roundovers larger than the outline's tightest curve in the STEP file,
whole-guitar balance (neck and hardware weight), and ordering cut templates. On the grid sheet: correcting a lens's
bending, tracing anything but the body's outline (pickups, a pickguard, a headstock), and bodies over 542 mm long.

## Third-party material

- The engraved lettering uses the Hershey Simplex single-stroke font. The Hershey fonts were originally
  created by Dr. A. V. Hershey while working at the U.S. National Bureau of Standards. The data layout in
  `src/data/simplex.js` comes from JSCAD (`@jscad/modeling`, MIT License, Copyright (c) 2017-2021 JSCAD
  Organization).
- Loaded from CDNs when the page runs, not stored here: React and ReactDOM 18.3.1 (MIT), three.js 0.147.0
  (MIT), clipper-lib 6.4.2 (Boost Software License 1.0), jsPDF 2.5.1 (MIT).
- Fetched from jsDelivr only when a 3D model is saved, not stored here: replicad 1.1.0 (MIT) and
  replicad-opencascadejs 1.1.0, a browser build of the Open CASCADE Technology kernel (LGPL-2.1 with the
  Open CASCADE exception).
- Fetched from jsDelivr only when a fretboard's smooth 3D model is saved, not stored here: opencascade.js 1.1.1 (LGPL-2.1,
  the same kernel).
- Used only by the tests: fengari 0.1.5 (MIT), a Lua interpreter.
- `src/fretboard/gadget.js` holds the Vectric gadget the Fretboard Designer hands out, with its license inside.
