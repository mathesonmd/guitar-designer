// A trial: the body as a project file for PureCut CNC (github.com/PureCutCNC/purecutcnc, Apache 2.0), an
// open-source CAM program that makes toolpaths and G-code. The file carries the same shapes as the CNC
// vectors (src/export/cnc.js), already placed in a block of stock and already given their depths, so
// nothing has to be imported layer by layer and no depth has to be typed again.
//
// It carries shapes and depths only. No bit, feed, speed or toolpath is written: those have no source
// here, and they are the builder's to choose in PureCut.
//
// How PureCut stores a project (read from its source, December 2026; it writes format 3.7 and still opens
// 3.3, the format of its own example files, which is what this writes):
//   - Everything is seen from the top of the stock, with y running DOWN the screen, in the project's units.
//   - Heights run from 0 at the bottom face of the stock to its thickness at the top face. A shape is a
//     profile plus the heights it runs between, so a pocket cut from the back is stored in its true
//     position seen from the top, running from height 0 up to its depth. It is not mirrored.
//   - 'add' is solid, 'subtract' is cut away, 'construction' is a guide that cuts nothing.
//   - A setup says which face is up. The back is a half turn about the stock's long (y) axis, the same
//     page-of-a-book turn as the mirrored back DXF.
// PureCut is not yet at version 1.0 and its file format is still changing: a later version may not open
// this file. test/purecut.test.mjs checks the file's shape; the real check is PureCut's own reader.

const IN = 25.4;
const FORMAT = '3.3';
const GUIDE_LAYER = /^(GUIDE_|TOP_EDGE_BEVEL_|TOP_BEVEL_SECTION_|TOP_PURFLING_|TOP_BINDING_|BACK_EDGE_BEVEL_|BACK_BEVEL_SECTION_|BACK_NECK_HEEL_|BACK_\w+_COVER_SLOPED_END_)/;
const THROUGH_LAYER = /^THROUGH_|_THROUGH$/;
const r6 = (v) => Math.round(v * 1e6) / 1e6 || 0;
const pad = (n) => String(n).padStart(4, '0');
const title = (s) => s.charAt(0).toUpperCase() + s.slice(1);

// PureCut's own starting values for a new project (its src/types/project.ts), copied so the file opens the
// way a project made inside PureCut does. They are PureCut's numbers, not ours, and are said so in the read-me.
const PURECUT_NEW_PROJECT = {
  mm: { maxTravelZ: 50, operationClearanceZ: 5, clampClearanceXY: 2, clampClearanceZ: 5, grid: { majorSpacing: 10, minorSpacing: 2, snapIncrement: 1 } },
  inch: { maxTravelZ: 2, operationClearanceZ: 0.2, clampClearanceXY: 0.08, clampClearanceZ: 0.2, grid: { majorSpacing: 1, minorSpacing: 0.25, snapIncrement: 0.125 } },
};

// Takes the design and the CNC vectors built for it (buildCncVectors, in the units wanted).
// Returns { project, units, stock: { width, length, thickness } (in the file's units), parts: [{ group, name, count, depth (mm or null) }], backWork }.
export function buildPureCutProject(design, vectors) {
  const units = vectors.units === 'in' ? 'inch' : 'mm';
  const k = vectors.units === 'in' ? 1 / IN : 1;
  const T = r6(design.body.thickness * k);
  const x0 = vectors.box.x0 * k, y1 = vectors.box.y1 * k;
  const W = r6((vectors.box.x1 - vectors.box.x0) * k), H = r6((vectors.box.y1 - vectors.box.y0) * k);
  // from the design's own position (x from the centerline, y up from the scale line) to PureCut's
  // (from the stock's top left corner, y down)
  const at = (q) => ({ x: r6(q.x - x0), y: r6(y1 - q.y) });

  // One path of a vector file to a PureCut profile. `mirrored` un-mirrors a path of the back file.
  const profile = (p, mirrored) => {
    const sx = mirrored ? -1 : 1;
    if (p.circle) {
      const c = at({ x: sx * p.circle.x, y: p.circle.y }), start = { x: r6(c.x + p.circle.r), y: c.y };
      return { start, segments: [{ type: 'circle', center: c, to: start, clockwise: true }], closed: true };
    }
    const v = p.verts.map((q) => ({ x: sx * q.x, y: q.y, bulge: sx * (q.bulge || 0) }));
    const n = v.length, segments = [];
    for (let i = 0; i < (p.closed ? n : n - 1); i++) {
      const a = v[i], b = v[(i + 1) % n], to = at(b);
      if (!a.bulge) { segments.push({ type: 'line', to }); continue; }
      // a bulge is the tangent of a quarter of the arc's angle, positive for an arc that turns to the left
      const dx = b.x - a.x, dy = b.y - a.y, h = (1 - a.bulge * a.bulge) / (4 * a.bulge);
      const center = at({ x: (a.x + b.x) / 2 - dy * h, y: (a.y + b.y) / 2 + dx * h });
      // PureCut calls an arc clockwise when the angle from its center, worked out from the stored (y down)
      // numbers, goes down along it. An arc that turns to the left with y up is that once y is turned over.
      segments.push({ type: 'arc', to, center, clockwise: a.bulge > 0 });
    }
    return { start: at(v[0]), segments, closed: !!p.closed };
  };

  const folders = [], features = [], definitions = {}, parts = [];
  const folder = (name, section) => {
    let f = folders.find((q) => q.name === name);
    if (!f) { f = { id: `fd${pad(folders.length + 1)}`, name, collapsed: false, section, grouped: false }; folders.push(f); }
    return f.id;
  };
  const add = (group, section, name, prof, operation, zTop, zBottom, face) => {
    const id = `f${pad(features.length + 1)}`;
    const kind = prof.segments.length === 1 && prof.segments[0].type === 'circle' ? 'circle' : prof.segments.every((s) => s.type === 'line') ? 'polygon' : 'composite';
    definitions[id] = { id, kind, profile: prof, dimensions: [], text: null, stl: null, operation };
    features.push({ id, name, definitionId: id, transform: { a: 1, b: 0, c: 0, d: 1, e: 0, f: 0 }, textLayout: null, constraints: [], z_top: r6(zTop), z_bottom: r6(zBottom), authoringFace: face, folderId: folder(group, section), visible: true, locked: false });
  };
  const size = (mm) => (units === 'inch' ? `${(mm / IN).toFixed(4)} in` : `${(Math.round(mm * 100) / 100).toFixed(2)} mm`);

  const G = { body: 'Body', top: 'Cut from the top', back: 'Cut from the back', through: 'Right through the body', noDepth: 'Holes with no depth entered: guides only', guide: 'Guides: these cut nothing' };
  const topFile = vectors.files.find((f) => f.side === 'top'), backFile = vectors.files.find((f) => f.side === 'back');
  let backWork = false;
  const take = (file, side) => {
    if (!file) return;
    const seen = new Map();
    for (const p of file.paths) {
      const L = file.layers.find((q) => q.name === p.layer);
      // the back file repeats the outline, the guides and the through holes: only its own work is taken
      if (side === 'back' && !L.name.startsWith('BACK_')) continue;
      const i = (seen.get(L.name) || 0) + 1; seen.set(L.name, i);
      const count = file.paths.filter((q) => q.layer === L.name).length;
      const nth = count > 1 ? ` ${i}` : '';
      const prof = profile(p, side === 'back');
      const note = (group, depth) => { if (i === 1) parts.push({ group, name: L.what, count, depth }); };
      if (L.name === 'BODY_OUTLINE') { add(G.body, 'features', 'Body outline', prof, 'add', T, 0, 'top'); note(G.body, design.body.thickness); }
      else if (GUIDE_LAYER.test(L.name)) { add(G.guide, 'construction', `${title(L.what)}${nth}`, prof, 'construction', T, 0, 'top'); note(G.guide, null); }
      else if (L.depth === null) { add(G.noDepth, 'construction', `${title(L.what)}${nth}, no depth entered`, prof, 'construction', T, 0, side === 'back' ? 'bottom' : 'top'); note(G.noDepth, null); }
      else if (THROUGH_LAYER.test(L.name)) { add(G.through, 'features', `${title(L.what)}${nth}`, prof, 'subtract', T, 0, 'top'); note(G.through, design.body.thickness); }
      else {
        const d = Math.min(L.depth * k, T);
        if (side === 'back') { backWork = true; add(G.back, 'features', `${title(L.what)}${nth}, ${size(L.depth)} deep`, prof, 'subtract', d, 0, 'bottom'); }
        else add(G.top, 'features', `${title(L.what)}${nth}, ${size(L.depth)} deep`, prof, 'subtract', T, T - d, 'top');
        note(side === 'back' ? G.back : G.top, L.depth);
      }
    }
  };
  take(topFile, 'top');
  take(backFile, 'back');

  const setups = [{ id: 'setup-top', name: 'Top', orientation: { axis: 'x', angleDeg: 0 }, indexing: 'manual', registration: [], notes: '', operationIds: [] }];
  if (backWork) setups.push({ id: 'su0002', name: 'Back', orientation: { axis: 'y', angleDeg: 180 }, indexing: 'manual', registration: [], notes: 'The body turned over like the page of a book, about its long axis.', operationIds: [] });
  const now = new Date().toISOString(), base = PURECUT_NEW_PROJECT[units];
  const project = {
    version: FORMAT,
    meta: {
      name: design.name, created: now, modified: now, units, projectType: 'milling', showFeatureInfo: true, showDimensions: true, copyMode: 'reference',
      maxTravelZ: base.maxTravelZ, operationClearanceZ: base.operationClearanceZ, clampClearanceXY: base.clampClearanceXY, clampClearanceZ: base.clampClearanceZ,
      machineDefinitions: [], selectedMachineId: null,
    },
    grid: { extent: Math.ceil(Math.max(W, H) * 1.2), ...base.grid, snapEnabled: true, visible: true },
    // the stock is the body's own box, exactly: the size of the real blank is not known here
    stock: { profile: { start: { x: 0, y: 0 }, segments: [{ type: 'line', to: { x: W, y: 0 } }, { type: 'line', to: { x: W, y: H } }, { type: 'line', to: { x: 0, y: H } }, { type: 'line', to: { x: 0, y: 0 } }], closed: true }, thickness: T, material: 'wood', color: '#b9a83c', visible: true, origin: { x: 0, y: 0 } },
    // where PureCut puts the origin of a new project: the front left corner, on the top face
    origin: { name: 'Origin', x: 0, y: H, z: T, visible: true },
    backdrop: null, dimensions: {}, annotations: [], modelAssets: {},
    featureDefinitions: definitions, features, featureFolders: folders, featureTree: folders.map((f) => ({ type: 'folder', folderId: f.id })),
    global_constraints: [], tools: [], operations: [], setups, activeSetupId: 'setup-top', tabs: [], clamps: [], ai_history: [],
  };
  return { project, units, stock: { width: W, length: H, thickness: T }, parts, backWork };
}

export const pureCutFile = (built) => JSON.stringify(built.project, null, 1);

export function pureCutReadme(design, built, fileName) {
  const u = built.units === 'inch' ? 'in' : 'mm', n = (v) => `${built.units === 'inch' ? v.toFixed(4) : v.toFixed(2)} ${u}`;
  const both = (v) => `${(Math.round(v * 100) / 100).toFixed(2)} mm (${(v / IN).toFixed(4)} in)`;
  const group = (name) => built.parts.filter((p) => p.group === name);
  const list = (name, withDepth) => group(name).map((p) => `    ${title(p.name)}${p.count > 1 ? ' x' + p.count : ''}${withDepth ? `: ${both(p.depth)} deep` : ''}`);
  const section = (heading, name, withDepth) => (group(name).length ? [heading, ...list(name, withDepth), ''] : []);
  return [
    `${design.name}`,
    'A project file for PureCut CNC, from the Black Chapel Studios Guitar Designer',
    `Made ${new Date().toISOString().slice(0, 10)}. The project is in ${built.units === 'inch' ? 'inches' : 'millimeters'}.`,
    '',
    'THIS IS A TRIAL',
    'PureCut CNC is a free, open-source program that makes toolpaths and G-code (github.com/PureCutCNC/purecutcnc).',
    'It is made by other people and is not part of the Guitar Designer. It has not reached version 1.0, and its',
    'file format is still changing, so a later version of PureCut may not open this file. If it does not, use',
    'the CNC vectors (DXF) from the Guitar Designer: PureCut imports those too.',
    'Files like this one have been opened in PureCut (its version of 20 December 2026). No toolpath or G-code has',
    'been made from one, and nothing has been cut.',
    '',
    'HOW TO OPEN IT',
    `1. In PureCut CNC, open the project file ${fileName}.`,
    '2. You should see the body lying in a block of stock, with each pocket and hole already cut to its depth.',
    `3. Check one known size: the stock should measure ${n(built.stock.width)} wide, ${n(built.stock.length)} long and ${n(built.stock.thickness)} thick.`,
    '',
    'WHAT IS IN IT',
    ...section('  The body: the solid shape, the full thickness of the stock', 'Body', false),
    ...section('  Cut from the top', 'Cut from the top', true),
    ...section('  Cut from the back (shown in their true place seen from the top; PureCut turns the stock over in the Back setup)', 'Cut from the back', true),
    ...section('  Right through the body', 'Right through the body', false),
    ...section('  Holes with no depth entered. They are guides only and cut nothing. Enter their depths in the Guitar Designer, under Bridge, and save again; or give them a depth in PureCut.', 'Holes with no depth entered: guides only', false),
    ...section('  Guides. They cut nothing.', 'Guides: these cut nothing', false),
    'WHAT IS NOT IN IT, AND WHAT YOU MUST SET YOURSELF',
    '  No bit, feed, speed or toolpath. Choose your bits and add the pocket, drilling and outline cuts in PureCut.',
    '  The stock is set to the exact size of the body, because the size of your blank is not known here.',
    '  Change the stock to your real blank before making toolpaths, and move the body where you want it in it.',
    '  The stock\u2019s material is written as plain "wood". It is a label only.',
    '  The origin is where PureCut puts it in a new project: the front left corner of the stock, on the top face.',
    '  Move it to wherever you zero your machine.',
    '  Clearance heights are PureCut\u2019s own starting values for a new project. Check them against your machine and clamps.',
    '  Arm bevel, belly cut, edge roundovers and edge bevel are 3D shapes and are not in this file. Save the 3D',
    '  model (STL or STEP) from the Guitar Designer and import it into PureCut for those.',
    '  The neck and headstock are separate parts and are not in this file.',
    ...(built.backWork ? ['  For the back: the Back setup turns the stock over about its long axis, like the page of a book. Turn your', '  blank the same way, and find the same zero again before cutting. PureCut shows a warning beside that setup,', '  "No registration references". It is right to: how the blank is located after the turn is yours to decide.'] : []),
    '',
    'BEFORE YOU CUT WOOD',
    '1. Watch the simulation in PureCut and check every depth against the list above.',
    '2. Measure your neck and hardware against the shapes before cutting their pockets.',
    '3. Make a test cut in scrap.',
    '',
    'Black Chapel Studios. blackchapelstudios.com',
    '',
  ].join('\r\n');
}
