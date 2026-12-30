// "Save files for CNC": the 2D vectors for pockets and holes, and the 3D model. It builds the body as a true CAD solid and saves it as a STEP file (the exact
// solid) or an STL file (a fine mesh of the same solid, for programs that do not read STEP).
import { low } from '../model/checks.js';
import React, { useMemo, useState } from 'react';
import { derive } from '../model/derive.js';
import { buildBodySolid, buildNeckSolid, holesLeftOut, toSTEP, toSTL, STL_TOLERANCE } from '../export/step.js';
import { buildCncVectors, cncDXF, cncReadme } from '../export/cnc.js';
import { buildPureCutProject, pureCutFile, pureCutReadme } from '../export/purecut.js';
import { makeZip } from '../export/zip.js';
import { loadCadEngine } from './cadEngine.js';
import { saveFile, slug, inViewer } from './files.js';
import { fmtWithUnit } from '../core/units.js';
import { edgeRounds } from '../model/design.js';
import { bevelPlane, bellyDish, buildLayers, partVolume } from '../model/solid.js';
import { Dialog, Check, Seg } from './widgets.jsx';

const mm = (v) => `${+v.toFixed(2)} mm`;

export default function Model3DDialog({ design, onClose, toast }) {
  const g = useMemo(() => derive(design, { tol: 0.005 }), [design]);
  const [roll, setRoll] = useState(true);
  const [kind, setKind] = useState('step'); // 'step' or 'stl'
  const [withPockets, setWithPockets] = useState(true);
  const [vecResult, setVecResult] = useState(null);
  const [fileUnits, setFileUnits] = useState(design.units === 'mm' ? 'mm' : 'in');
  const vectors = useMemo(() => buildCncVectors(design, g, { units: fileUnits }), [design, g, fileUnits]);
  const [busy, setBusy] = useState('');
  const [result, setResult] = useState(null); // { ok, message }
  const T = design.body.thickness, u = design.units;
  const both = (v) => (u === 'mm' ? mm(v) : `${mm(v)} (${fmtWithUnit(v, u)})`);
  const { top: rT, back: rB } = edgeRounds(design);
  const size = (v) => (fileUnits === 'in' ? `${(v / 25.4).toFixed(3)} in` : mm(v));
  const hasRound = rT > 0.05 || rB > 0.05;
  const pockets = g.cuts.filter((c) => Math.min(c.depth, T) > 0);
  const through = g.holes.filter((h) => h.side === 'through');
  const left = holesLeftOut(g);
  const arm = bevelPlane(design.contours.arm, g.outline, g.centroid, T - 3), belly = bellyDish(design.contours.belly, T - 3);

  const [neckBusy, setNeckBusy] = useState('');
  const [neckResult, setNeckResult] = useState(null);
  const saveNeck = async () => {
    setNeckResult(null);
    try {
      setNeckBusy('Fetching the 3D engine…');
      let cad;
      try { cad = await loadCadEngine(); } catch (e) { throw new Error('The 3D engine could not be fetched. Check your connection and try again.'); }
      setNeckBusy('Building the neck…');
      await new Promise((r) => setTimeout(r, 60));
      const built = buildNeckSolid(cad.rc, cad.oc, g.neck, { expectVolume: g.neck.volume });
      const blob = kind === 'stl'
        ? new Blob([toSTL(built.shape, { units: fileUnits }).data], { type: 'model/stl' })
        : new Blob([await toSTEP(cad.rc, built.shape, `${design.name} neck`)], { type: 'model/step' });
      try { built.shape.delete(); } catch (e) { /* already released */ }
      const res = await saveFile(`${slug(design.name)}-neck.${kind}`, blob);
      setNeckResult(res);
      toast(res.message);
    } catch (e) {
      setNeckResult({ ok: false, message: e instanceof Error && e.message ? e.message : 'The neck could not be built from this design.' });
    }
    setNeckBusy('');
  };

  const [part, setPart] = useState('whole'), split = g.hollow && g.chamberCuts.length > 0, piece = split && withPockets && part !== 'whole' ? part : null;
  const save = async () => {
    setResult(null);
    const paint = () => new Promise((r) => setTimeout(r, 60));
    try {
      setBusy('Fetching the 3D engine…');
      let cad;
      try { cad = await loadCadEngine(); } catch (e) { throw new Error('The 3D engine could not be fetched. Check your connection and try again.'); }
      setBusy('Building the model…');
      await paint();
      let built;
      // the sliced solid of the very same body (same choices, no purfling channel) says what volume to expect
      const same = { ...design, body: { ...design.body, roundTopOn: roll && design.body.roundTopOn !== false, roundBackOn: roll && design.body.roundBackOn !== false } };
      // (holes with no depth entered are drilled a nominal depth in the 3D picture only, so they are left out here too)
      const sliced = buildLayers(same, { ...g, purfling: null, cuts: withPockets ? g.cuts : [], holes: withPockets ? g.holes.filter((h) => h.side === 'through' || h.depth > 0) : [], chamberCuts: withPockets ? g.chamberCuts : [] }), expectVolume = piece ? partVolume(sliced, piece, g.hollow.ceiling) : sliced.volume;
      try { built = buildBodySolid(cad.rc, cad.oc, design, g, { roundovers: roll, pockets: withPockets, expectVolume, part: piece }); } catch (e) {
        throw new Error(e instanceof Error && e.message ? e.message : 'The 3D model could not be built from this design.');
      }
      const blob = kind === 'stl'
        ? new Blob([toSTL(built.shape, { units: fileUnits }).data], { type: 'model/stl' })
        : new Blob([await toSTEP(cad.rc, built.shape, `${design.name} ${piece || 'body'}`)], { type: 'model/step' });
      try { built.shape.delete(); } catch (e) { /* already released */ }
      const res = await saveFile(`${slug(design.name)}-${piece || 'body'}.${kind}`, blob);
      if (res.ok && built.held < 0.99) res.message += ' At the tightest curves of the outline the edge roundover is smaller in this file than the size you set, because the full size would not fit round them. Finish those spots by hand.';
      if (res.ok && built.squareEdges) res.message += ' The straight edge of the body at the neck pocket was left square, not rounded over, because the 3D engine cannot be trusted to roll a roundover along a straight edge between two sharp corners. Round that edge over by hand.';
      if (res.ok && built.bevelStrips) res.message += ' The rolled edge bevel was built from 8 flat strips, within a few hundredths of a millimeter of the curve, because the engine could not cut the smooth version on this body.';
      setResult(res);
      toast(res.message);
    } catch (e) {
      setResult({ ok: false, message: e.message });
    }
    setBusy('');
  };

  const saveVectors = async () => {
    const base = slug(design.name);
    const names = vectors.files.map((f) => `${base}-cnc-${f.side}.dxf`);
    const files = [{ name: 'READ-ME.txt', data: cncReadme(design, vectors, names) }, ...vectors.files.map((f, i) => ({ name: names[i], data: cncDXF(f, fileUnits) }))];
    const res = await saveFile(`${base}-cnc-vectors.zip`, new Blob([makeZip(files)], { type: 'application/zip' }));
    setVecResult(res);
    toast(res.message);
  };
  const [pcResult, setPcResult] = useState(null);
  const pureCut = useMemo(() => buildPureCutProject(design, vectors), [design, vectors]);
  const pcCount = (group) => pureCut.parts.filter((q) => q.group === group).reduce((n, q) => n + q.count, 0);
  const savePureCut = async () => {
    const base = slug(design.name), name = `${base}-body.camj`;
    const files = [{ name: 'READ-ME.txt', data: pureCutReadme(design, pureCut, name) }, { name, data: pureCutFile(pureCut) }];
    const res = await saveFile(`${base}-purecut-project.zip`, new Blob([makeZip(files)], { type: 'application/zip' }));
    setPcResult(res);
    toast(res.message);
  };
  const cutLayers = vectors.files.reduce((n, f) => n + f.layers.filter((L) => !/^(BODY_OUTLINE|GUIDE_)/.test(L.name)).length, 0);

  return (
    <Dialog title="Files for CNC and 3D models" onClose={onClose}>
      <div style={{ margin: '12px 0 0' }}>
        <Seg label="Units in the files" value={fileUnits} onChange={setFileUnits} options={[{ value: 'mm', label: 'Millimeters' }, { value: 'in', label: 'Inches' }]} />
        <p className="note">Units for the vectors and the STL model. Set your CAM job to the same. A STEP model is always in millimeters, and says so inside the file.</p>
      </div>

      <h4>2D vectors for pockets and holes</h4>
      <p>Every pocket and hole as a 2D outline at its finished edge, on layers named with their depths.</p>
      <details><summary>What is in the vector files</summary>
<p>Every pocket and hole as a 2D outline at its finished edge and true position, for pocketing and drilling in your CAM program. No bit or template offsets are built in. {vectors.files.some((f) => f.side === 'back') ? 'There is one DXF file for the top and one for the back; the back file is mirrored across the centerline, as the body looks once it is turned over.' : 'Nothing in this design is cut from the back, so there is one DXF file, for the top.'} Each of the {cutLayers} cutting layers is named for what it is and how deep it goes, and a read-me lists them all.</p>
      {vectors.files.some((f) => f.side === 'headstock') && <p className="note">A third file holds the headstock: its front face laid flat at its true shape, with {g.neck.head.tuners.length ? `its ${g.neck.head.tuners.length} tuner holes` : 'no tuner holes (none are switched on)'}. It is a separate part with its own box and does not line up with the body files. Tuner holes are in this file only, not in the 3D model of the neck.</p>}
      {vectors.files.some((f) => f.side === 'neck') && <p className="note">A file for the neck holds the truss rod channel{g.truss.access ? ' and the pocket for its adjuster' : ''}: the top face of the neck, the face the fretboard is glued to, with the nut line at y = 0. It is a separate part with its own box and does not line up with the body files. The channel is in this file only, not in the 3D model of the neck. Its sizes are the ones you typed in: check them against the rod itself.</p>}
      {g.plates.length > 0 && <p className="note">{g.plates.length === 1 ? 'A file holds' : `${g.plates.length} files hold`} the {g.plates.map((p) => p.name.toLowerCase()).join(' and the ')}: outline, openings and holes, seen from the front, in place on the body. {g.plates.length === 1 ? 'Its' : 'Their'} screw holes are not in the body files: drill for them through the plate. The layer names are new and have not been opened in any program yet.</p>}
      {g.covers.length > 0 && <p className="note">{g.covers.length === 1 ? 'A file holds' : `${g.covers.length} files hold`} the {g.covers.map((m) => low(m.name)).join(' and the ')}, with the face that goes inside up. The holes in the ledge are in the back file, with their depths measured from the back face.{g.covers.some((m) => m.tip && !m.tip.step) ? ' The sloped end is there as a guide line: carve it by hand, or cut it from the 3D model, which has it.' : ''} The layer names are new and have not been tried in a CAM program.</p>}
      {g.channels.some((c) => c.side === 'drilled') && <p className="note">Drilled wiring holes run sideways through the wood, so they are on the drawing only: not in the vectors, the templates, or the 3D model.</p>}
      {g.truss && !g.truss.ready && <p className="note">The truss rod channel is switched on but its {g.truss.missing.join(', ')} {g.truss.missing.length === 1 ? 'has' : 'have'} not been entered, so it is not in any file.</p>}
      <p className="note">Holes with no depth entered are in the vectors as circles, on layers marked DEPTH_TO_SUIT. Enter their depths under Bridge. {vectors.pocketOverrun > 0
        ? `The neck pocket runs ${size(vectors.pocketOverrun)} above the body outline’s box, so line the vectors up with the 3D model by the body outline, not by centering both.`
        : 'Nothing in the vectors reaches outside the body outline’s box, which is also the 3D model’s box, so centering both in your CAM program puts them in register.'}</p>
      <p className="note" style={{ color: 'var(--check)' }}>Checked so far: millimeter vector files from here opened in Vectric Aspire 12.5 with their layers and true circles. {fileUnits === 'in' ? 'Inch files have not been opened in any program. ' : ''}Nothing has been cut from them.</p>
      </details>
      <p className="note">Opened in Vectric Aspire 12.5 in millimeters, not in inches. Nothing has been cut from them yet.</p>
      <div style={{ display: 'flex', gap: 12, alignItems: 'center', flexWrap: 'wrap', marginTop: 10 }}>
        <button className="btn primary" onClick={saveVectors}>Save CNC vectors (.zip)</button>
        {vecResult && <span role="status" style={{ color: vecResult.ok ? 'var(--bone)' : 'var(--torch)', fontSize: 12.5 }}>{vecResult.message}</span>}
      </div>

      <h4>Project file for PureCut CNC (trial)</h4>
      <p>The body as a project for PureCut CNC, a free program made by other people that makes toolpaths and G-code.</p>
      <details><summary>What is in the project file</summary>
<p>PureCut CNC is a free, open-source program that makes toolpaths and G-code. It is made by other people and is not part of the Guitar Designer. This saves the body as a PureCut project: the same shapes as the vectors above, already lying in a block of stock and already cut to their depths, so nothing has to be imported layer by layer and no depth has to be typed again.</p>
      <ul className="plain">
        <li>In it: the body outline, {pcCount('Cut from the top')} {pcCount('Cut from the top') === 1 ? 'pocket' : 'pockets'} cut from the top{pureCut.backWork ? `, ${pcCount('Cut from the back')} cut from the back (with a setup that turns the body over like the page of a book)` : ''}, and {pcCount('Right through the body')} {pcCount('Right through the body') === 1 ? 'hole' : 'holes'} right through.</li>
        {pcCount('Holes with no depth entered: guides only') > 0 && <li>{pcCount('Holes with no depth entered: guides only')} holes have no depth entered, so they go in as guides that cut nothing.</li>}
        <li>Not in it: any bit, feed, speed or toolpath. You choose those in PureCut.</li>
        <li>Not in it: the arm bevel, belly cut, roundovers, edge bevel and carved top (they are 3D shapes: use the 3D model below), and the neck and headstock.{split ? ' The chambers of the semi-hollow body are not in it either.' : ''}</li>
        <li>The stock is set to the exact size of the body, {size(g.bbox.w)} by {size(g.bbox.h)} by {size(T)}, because the size of your blank is not known here. Change it to your real blank in PureCut.</li>
      </ul>
      <p className="note" style={{ color: 'var(--check)' }}>Checked so far: files like this one, in millimeters and in inches, opened in PureCut CNC (the version of 20 December 2026) with every shape, depth and the back setup in place. No toolpath or G-code has been made from one, and nothing has been cut. PureCut has not reached version 1.0 and its file format is still changing, so a later version may not open this file; the DXF vectors above are the fallback.</p>
      </details>
      <p className="note">A trial: opened in PureCut CNC, but no toolpath has been made and nothing has been cut from one.</p>
      <div style={{ display: 'flex', gap: 12, alignItems: 'center', flexWrap: 'wrap', marginTop: 10 }}>
        <button className="btn primary" onClick={savePureCut}>Save PureCut CNC project (.zip)</button>
        {pcResult && <span role="status" style={{ color: pcResult.ok ? 'var(--bone)' : 'var(--torch)', fontSize: 12.5 }}>{pcResult.message}</span>}
      </div>

      <h4>3D model of the body</h4>
      <p>The body only: the neck and hardware in the 3D view are not in this file.</p>

      <div style={{ margin: '12px 0 4px' }}>
        <Seg label="File type" value={kind} onChange={setKind} options={[{ value: 'step', label: 'STEP' }, { value: 'stl', label: 'STL' }]} />
        <p className="note">{kind === 'step'
          ? 'STEP holds the exact solid, with true curves. Fusion and most CAD programs open it. Vectric Aspire does not.'
          : `STL holds the same solid as a mesh of small flat facets that stay within ${STL_TOLERANCE} mm of the true surface. Vectric Aspire and 3D printing programs open it. An STL file does not record its units: this one is in ${fileUnits === 'in' ? 'inches' : 'millimeters'}, so choose ${fileUnits === 'in' ? 'inches' : 'millimeters'} if the program asks.`}</p>
      </div>

      <div style={{ margin: '10px 0 4px' }}>
        <Check checked={withPockets} onChange={setWithPockets}>Put the pockets and holes in the 3D model</Check>
        <p className="note">Untick this to leave them out of the model and cut them from the 2D vectors above. The model then carries only the outline and the contours.</p>
      </div>

      {split && withPockets && <div style={{ margin: '10px 0 4px' }}>
        <Seg label="Which part of the semi-hollow body" value={part} onChange={setPart} options={[{ value: 'whole', label: 'Whole body' }, { value: 'core', label: 'Core' }, { value: 'top', label: 'Top' }]} />
        <p className="note">{part === 'whole' ? 'The finished body in one piece, with its chambers closed in. To cut it, save the core and the top one after the other.' : part === 'core' ? `Everything below the glue line, ${both(g.hollow.ceiling)} up from the back, with the chambers open.` : `Everything above the glue line: ${both(g.hollow.topDepth)} thick at the most. It sits at its height on the core.`}</p>
      </div>}
      {hasRound && (
        <div style={{ margin: '14px 0 4px' }}>
          <Check checked={roll} onChange={setRoll}>Roll the edge roundovers into the model</Check>
          <p className="note">Untick this to leave the edges square and round them over by hand after the body is cut. A roundover larger than the tightest outside curve of the outline cannot be rolled into the model yet.</p>
        </div>
      )}

      <details><summary>What is in the 3D model, and how it sits</summary>
<h4>In the 3D file</h4>
      <ul className="plain">
        <li>The body outline with its true curves, {both(T)} thick.</li>
        {hasRound && (roll
          ? <li>Edge roundovers rolled around the outline{rT > 0.05 ? `, top ${both(rT)}` : ''}{rB > 0.05 ? `, back ${both(rB)}` : ''}.</li>
          : <li>Square edges. The roundovers are left for you to rout by hand.</li>)}
        {g.carve && !g.carve.why && <li>The carved top, as one smooth surface, from the flat middle down to {both(g.carve.deepest)} lower. The rim is {both(g.carve.drop)} below the middle. Pocket depths are measured from the flat middle.</li>}
        {g.bevelEdge && g.bevelEdge.deepest > 0 && <li>The bevel around the top edge, {g.bevelEdge.roll > 0 ? `rolled ${Math.round(g.bevelEdge.roll * 100)}%` : 'flat'}, from the inner line you shaped down to as much as {both(g.bevelEdge.deepest)} at the body edge{g.bevelEdge.widths.some((w) => w < 0.05) ? ', tapering to nothing where you set it to' : ''}.</li>}
        {(g.bevelEdge ? g.bevelEdge.views : []).filter((v) => !v.twin).map((v) => { const s = design.body.bevelSections.find((q) => q.id === v.id); return s && <li key={s.id}>{s.name}: the bevel changes to {both(s.drop)} deep along that stretch, and back again.</li>; })}
        {(g.bevelParts || []).filter((p) => p.deepest > 0 && p.area.length && !p.twin).map((p) => <li key={p.id}>{p.name}: a bevel cut of its own, {p.rolled ? `rolled ${Math.round(p.roll * 100)}%` : 'flat'}, down to as much as {both(p.deepest)} at the body edge.</li>)}
        {g.backEdge && g.backEdge.deepest > 0 && <li>The bevel around the back edge, {g.backEdge.roll > 0 ? `rolled ${Math.round(g.backEdge.roll * 100)}%` : 'flat'}, down to as much as {both(g.backEdge.deepest)} at the body edge.</li>}
        {(g.backEdge ? g.backEdge.views : []).filter((v) => !v.twin).map((v) => { const s = design.body.bevelSections.find((q) => q.id === v.id); return s && <li key={s.id}>{s.name}: the back’s bevel changes to {both(s.drop)} deep along that stretch, and back again.</li>; })}
        {g.backParts.filter((p) => p.deepest > 0 && p.area.length && !p.twin).map((p) => <li key={p.id}>{p.heel ? 'The contour of the neck heel' : `${p.name}: a bevel cut of its own into the back`}, {p.heel ? 'following its curve' : p.cuts ? 'following its cross-sections' : p.rolled ? `rolled ${Math.round(p.roll * 100)}%` : 'flat'}, down to as much as {both(p.deepest)} at the body edge.</li>)}
        {withPockets && g.washers.length > 0 && <li>{g.washers.length} recesses for the neck screws’ washers, each at its own depth: {g.washers.map((w) => both(w.floor)).join(', ')} from the back face.</li>}
        {g.binding && <li>The binding channel around the top edge, {both(g.binding.width)} wide and {both(g.binding.depth)} deep.</li>}
        {arm && <li>The arm bevel, {arm.roll >= 0.99 ? 'rolled so it leaves the top with no crease' : arm.crown > 0 ? 'as a curved cut' : 'as a flat cut'}{arm.blend > 0 ? ', with its crease rounded' : ''}{arm.bounded ? (arm.fade > 0 ? ', running out to nothing at each end of its line' : ', stopping square at each end of its line') : ', straight along its line right across the body'}.</li>}
        {belly && <li>The belly cut, as a shallow cone{belly.blend > 0 ? ' with a rounded rim' : ' with a sharp rim'}.</li>}
        {withPockets && <li>{pockets.length} {pockets.length === 1 ? 'pocket' : 'pockets'} with upright walls, flat floors and true rounded corners: {pockets.map((c) => c.label).join(', ')}.</li>}
        {withPockets && split && <li>{g.chamberCuts.length} {g.chamberCuts.length === 1 ? 'chamber' : 'chambers'} inside the wood, {both(g.hollow.depth)} deep.</li>}
        {withPockets && <li>{through.length} round {through.length === 1 ? 'hole' : 'holes'} that go right through the body.</li>}
      </ul>

      <h4>Not in the 3D file</h4>
      <ul className="plain">
        {!withPockets && <li>Pockets and holes. Cut them from the 2D vectors.</li>}
        {g.purfling && <li>The purfling channel. It cannot yet be cut reliably into the 3D model along the bevel’s crease. Cut it from the 2D vectors, where it has its own layer.</li>}
        {withPockets && left.map((l) => <li key={l.what}>{l.what} ({l.count}). No depth has been entered for these, so they are not drilled in the model. Enter one under Bridge, or mark them from the 2D vectors.</li>)}
        <li>The neck, frets, bridge, pickups and knobs.</li>
      </ul>

      <h4>How the model sits</h4>
      <p>The back of the body lies at height 0 and the top at {both(T)}. The centerline is x = 0 and the scale line is y = 0, the same as in the vectors. After you open the file, measure the model: it should be {both(g.bbox.w)} wide, {both(g.bbox.h)} long and {both(T)} thick.</p>

            <p className="note" style={{ color: 'var(--check)' }}>{kind === 'step'
        ? 'Checked so far: a STEP file from here opened in a 3D printing program at the right size. It has not been opened in Fusion or a CAM program, and nothing has been cut from it. Make a test cut in scrap first.'
        : `Checked so far: a millimeter STL from here opened in Vectric Aspire 12.5 at the right size.${fileUnits === 'in' ? ' An inch STL has not been opened in any program.' : ''} Nothing has been cut from it. Make a test cut in scrap first.`}</p>

      </details>
      <p className="note">Nothing has been cut from a model yet. Make a test cut in scrap first.</p>
      {inViewer() ? (
        <p className="note"><b>Saving a 3D model does not work inside claude.ai.</b> Use the copy of the Guitar Designer on the Black Chapel site.</p>
      ) : (
        <>
          <div style={{ display: 'flex', gap: 12, alignItems: 'center', flexWrap: 'wrap', marginTop: 12 }}>
            <button className="btn primary" disabled={!!busy} onClick={save}>{busy || `Save 3D model (.${kind})`}</button>
            {result && <span role="status" style={{ color: result.ok ? 'var(--bone)' : 'var(--torch)', fontSize: 12.5, flex: '1 1 260px' }}>{result.message}</span>}
          </div>
          <p className="note">The first save fetches the 3D engine, a download of about 6 MB. After that, building the model takes a few seconds, and the page does not respond while it works. If a save fails that worked earlier in the same visit, reload the page and try again: after many models the 3D engine can run short of memory.</p>
        </>
      )}
      {g.neck && (
        <>
          <h4>3D model of the neck</h4>
          <p>The neck{g.neck.head ? ', with its headstock and volute' : '’s shaft and heel'}, as a {kind === 'stl' ? 'mesh (STL)' : 'solid (STEP)'} in the file type chosen above. It sits where it belongs in the pocket, in the same position as the body model, so the two fit together when both are opened.</p>
          <details><summary>What is in the neck model</summary>
<ul className="plain">
            <li>A flat top, where the fretboard is glued. The fretboard and frets are not part of it.</li>
            <li>The back: {both(g.neck.d1)} of wood at the 1st fret and {both(g.neck.d12)} at the 12th, blending over {both(g.neck.blend)} into the heel.</li>
            <li>The heel: a block {both(g.neck.heelDepth)} deep with the pocket’s own outline. It is {both(g.neck.length)} from the nut to the end of the heel.</li>
            {g.neck.head && <li>The headstock: {both(g.neck.head.thick)} thick, {g.neck.head.level ? <>level with the neck, its face {both(g.neck.head.drop)} below the neck’s top, reached by a scoop {both(g.neck.head.scoop)} long</> : <>tilted back {+((g.neck.head.ang * 180) / Math.PI).toFixed(1)}°</>}, {both(g.neck.head.length)} long, to the outline you drew. It begins {both(g.neck.lead)} past the nut line: the neck’s top stays level up to there, so the nut and the end of the fretboard have wood under them.</li>}
            {g.neck.head && <li>The back is one continuous surface from the heel to the tip of the headstock; it turns from round to flat over the first {both(g.neck.head.reach)} of the headstock.</li>}
            {g.neck.head && (g.neck.head.tongue
              ? <li>The tongue: the flat of the headstock’s back carried {both(-g.neck.head.tongue.tip)} down the neck behind the headstock’s start to a {g.neck.head.tongue.pointed ? 'pointed' : 'round'} tip{g.neck.head.tongue.line ? ', to the outline you drew' : ''}, standing out {both(g.neck.head.rise)} from the crown, with a cove {both(g.neck.head.tongue.cove)} wide outside its edge.</li>
              : g.neck.head.ridge
                ? <li>The volute: a U-shaped ridge, standing out {both(g.neck.head.ridge.points[0].out)} at the bottom of the U, {both(Math.abs(g.neck.head.ridge.bottom))} {g.neck.head.ridge.bottom < 0 ? 'behind' : 'past'} the headstock’s start, with a ramp on the heel side and a hollow on the headstock side.</li>
              : g.neck.head.rise > 0
                ? <li>The volute: {g.neck.head.peaked ? 'peaked' : 'smooth'}, standing out {both(g.neck.head.rise)} on the centerline where the headstock begins, reaching {both(g.neck.head.run)} toward the heel and {both(g.neck.head.fall)} toward the headstock.</li>
                : <li>No volute.</li>)}
          </ul>
          <p className="note"><b>Not in the file:</b> tuner holes (they are in the headstock’s vector file), the truss rod channel (it is in the neck’s vector file when its sizes are entered), the nut (its slot is cut in the fretboard, by the Fretboard Designer), and the heel’s screw holes.{g.neck.head ? '' : ' The headstock is switched off, so the neck ends square where the fretboard ends.'}</p>
          <p className="note">Where the neck’s shape is changing (the volute, the turn into the headstock, the blend into the heel) its surface is built from strips 1 mm long, each within about 0.01 mm of the true curve. A STEP file of the neck is large for that reason, around 17 MB.</p>
          <p className="note" style={{ color: 'var(--check)' }}>Not yet checked in the real world: a neck file from here has not been opened in any program, and nothing has been cut from it. The shape of the back is a starting curve with no published source: compare it with a neck you like before cutting.</p>
          </details>
          <p className="note">A neck file has not been opened in any CAM program, and nothing has been cut from one.</p>
          {inViewer() ? null : (
            <div style={{ display: 'flex', gap: 12, alignItems: 'center', flexWrap: 'wrap', marginTop: 10 }}>
              <button className="btn primary" disabled={!!neckBusy || !!busy} onClick={saveNeck}>{neckBusy || `Save neck model (.${kind})`}</button>
              {neckResult && <span role="status" data-k="neck-status" style={{ color: neckResult.ok ? 'var(--bone)' : 'var(--torch)', fontSize: 12.5, flex: '1 1 260px' }}>{neckResult.message}</span>}
            </div>
          )}
        </>
      )}
    </Dialog>
  );
}
