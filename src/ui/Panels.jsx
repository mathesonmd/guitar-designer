import { drawnLine } from '../model/bevelline.js';
import { distToPoly, pointInPoly } from '../core/poly.js';
import { BINDING_MATERIALS } from '../data/binding.js';
import React, { useRef } from 'react';
import { Group, Tip, TipArea, Facts, AddMenu, MenuGroup } from './panelkit.jsx';
import ControlsPanel from './ControlsPanel.jsx';
import CurvesPanel from './CurvesPanel.jsx';
import BoardPanel from './BoardPanel.jsx';
import { changeNeck, pickNeckStandard, mmPer } from '../fretboard/board.js';
import { Len, Num, Seg, Check, Row, Basis } from './widgets.jsx';
import { NECK_PRESETS, NECK_FIELDS } from '../data/necks.js';
import { BRIDGES, BRIDGE_FAMILIES, HOLE_DEPTH_GROUPS } from '../data/bridges.js';
import { PICKUPS, PICKUP_FAMILIES } from '../data/pickups.js';
import { WOODS, BITS, BUSHINGS, BUSHING_LABELS } from '../data/parts.js';
import { TUNER_START, TUNER_LAYOUTS } from '../data/neckprofiles.js';
import { TRUSS_START, NUT_START } from '../model/truss.js';
import { makeBridge, makePickup, neckBasis, makeNeckBack, makeHeadstock, makeSideLine, makeTongueLine, makeRidge, seatOnPocket, saddleRange } from '../model/design.js';
import { setRidgePoint, addRidgePoint, removeRidgePoint, ridgeApart, ridgePoints, ridgePointName, RIDGE_LIMITS } from './ridgeEdit.js';
import { tunersAligned, changeTuners, pickShape, untouchedShape } from '../model/tuners.js';
import { HEADSTOCK_SHAPES } from '../data/headstocks.js';
import { INLAY_WORDS } from '../model/fretboard.js';
import { SETUP_LABELS, SETUP_BASIS, SADDLE_BASIS } from '../data/setup.js';
import { NECK_PROFILES, NECK_PROFILE_BASIS } from '../data/neckprofiles.js';
import { setSymmetric } from '../core/path.js';
import { fmtWithUnit, fmtLen, unitLabel } from '../core/units.js';
import { toolOffset, defaultRegHoles } from '../model/templates.js';
import { bevelPlane, bellyDish } from '../model/solid.js';

const DEG = 180 / Math.PI;

export default function Panels({ step, tab, go, onSaveCnc, design, g, sel, setSel, change, onStarter, onAddGhost, onPrintSheet, onSheetPhoto, onTraceGhost, onImportFretboard, onImportPlate, solid, fretboard }) {
  const u = design.units;
  const fileRef = useRef(null), sheetRef = useRef(null), fbRef = useRef(null);
  // change(fn) records one undo step
  const set = (key, patch) => change((d) => ({ ...d, [key]: { ...d[key], ...patch } }));
  const setItem = (key, id, patch) => change((d) => ({ ...d, [key]: d[key].map((q) => (q.id === id ? { ...q, ...patch } : q)) }));
  const delItem = (key, id) => { change((d) => ({ ...d, [key]: d[key].filter((q) => q.id !== id) })); setSel(null); };
  const nk = design.neck, preset = NECK_PRESETS[nk.preset] || NECK_PRESETS.custom;
  const verified = design.verified || {};
  // (a change to the neck can move the pocket's edges: the body's corners at the pocket go with them)
  // (and with a fretboard designed here, the fretboard is changed to match)
  const setNeck = (k, v) => change((d) => changeNeck(d, k, v));
  const live = fretboard.live;
  const bdef = BRIDGES[design.bridge.type];
  const tool = design.tooling;
  const setTool = (which, patch) => change((d) => ({ ...d, tooling: { ...d.tooling, [which]: { ...d.tooling[which], ...patch } } }));

  const basisFor = (key) => {
    const b = neckBasis(design, key);
    return b ? <Basis kind={b[0]} text={b[2]} src={b[1]} /> : null;
  };

  // plain function (not a component) so the fields keep focus while typing
  const toolRows = (which, label) => {
    const t = tool[which];
    const off = toolOffset(t);
    return (
      <>
        <Row label={label} wide>
          <Seg wide label={label} value={t.mode} onChange={(v) => setTool(which, { mode: v })} options={[{ value: 'bearing', label: 'Bearing-guided bit' }, { value: 'bushing', label: 'Guide bushing' }]} />
        </Row>
        <Row label="Bit diameter" htmlFor={`bit-${which}`}>
          <select aria-label="Common bit sizes" value="" onChange={(e) => e.target.value && setTool(which, { bit: +e.target.value })} className="tiny">
            <option value="">…</option>{BITS.map((b) => <option key={b.label} value={b.mm}>{b.label}</option>)}
          </select>
          <Len id={`bit-${which}`} units={u} value={t.bit} min={1} max={40} onChange={(v) => setTool(which, { bit: v })} />
        </Row>
        {t.mode === 'bushing' && (
          <>
            <Row label="Bushing outside diameter" htmlFor={`bush-${which}`} basis={<Basis kind="published" text="Sizes in the common Porter-Cable-style sets: 5/16, 3/8, 7/16, 1/2, 5/8, 3/4 and 51/64 in. Measure yours; they vary slightly." src="amana" />}>
              <select aria-label="Common bushing sizes" value="" onChange={(e) => e.target.value && setTool(which, { bushing: +e.target.value })} className="tiny">
                <option value="">…</option>{BUSHINGS.map((b, i) => <option key={i} value={b.mm}>{BUSHING_LABELS[i]} in</option>)}
              </select>
              <Len id={`bush-${which}`} units={u} value={t.bushing} min={2} max={60} onChange={(v) => setTool(which, { bushing: v })} />
            </Row>
            <p className="note">{off > 0
              ? <>Template edge sits <b>{fmtWithUnit(off, u)}</b> {which === 'outline' ? 'inside the body outline' : 'outside each cavity'}: (bushing − bit) ÷ 2.</>
              : <b style={{ color: 'var(--torch)' }}>The bushing must be larger than the bit.</b>}</p>
          </>
        )}
        {t.mode === 'bearing' && <Tip>Bearing-guided bit: the template’s edge is the finished edge. Inside corners can be no tighter than the bit’s radius ({fmtWithUnit(t.bit / 2, u)}).</Tip>}
      </>
    );
  };

  /* ---- the neck’s back and the headstock: shared by the Neck and Headstock stages ---- */
  const b = nk.back, made = g.neck;
  const setBack = (patch) => change((d) => ({ ...d, neck: { ...d.neck, back: { ...d.neck.back, ...patch } } }));
  const prof = NECK_PROFILES[b.profile];
  const own = !prof || Math.abs(prof.t1 - b.t1) > 1e-6 || Math.abs(prof.t12 - b.t12) > 1e-6;
  const thick = <Basis kind={own ? 'assumed' : NECK_PROFILE_BASIS[0]} text={own ? 'Your own thickness. Measure a neck you like.' : prof.note} src={own ? undefined : NECK_PROFILE_BASIS[1]} />;
  const guess = (text) => <Basis kind="assumed" text={text} />;
  const hd = nk.head, shape = g.neck && g.neck.head;
  const tu = { ...TUNER_START, ...(hd.tuners || {}) }, six = String(tu.layout) === '6', hasTuners = tu.layout === '3+3' || six, lined = tunersAligned(tu);
  const putHead = (fn) => change((d) => ({ ...d, neck: { ...d.neck, head: fn(d.neck.head, d.neck.nutWidth) } }));
  const setTuners = (patch) => putHead((h, w) => changeTuners(h, patch, g.strings, w));
  const untouched = hd.on ? untouchedShape(hd, g.strings, nk.nutWidth) : null;
  const ridged = hd.voluteStyle === 'ridge', drawn = !ridged && !!(hd.side && hd.side.on), outlined = !!(hd.voluteStyle === 'tongue' && hd.tongueLine && hd.tongueLine.on);
  const setHead = (patch) => change((d) => ({ ...d, neck: { ...d.neck, head: { ...d.neck.head, ...patch } } }));
  const mine = (text) => <Basis kind="assumed" text={`A starting value with no source. ${text}`} />;
  const weight = solid ? <p className="note">Estimated body weight: <b className="mono">{(solid.mass * 2.20462).toFixed(2)} lb ({solid.mass.toFixed(2)} kg)</b></p> : null;
  const neckRow = (key) => {
    const label = (NECK_FIELDS.find(([k]) => k === key) || [])[1];
    return (
      <Row key={key} label={label} htmlFor={`nk-${key}`} basis={basisFor(key)}>
        {key === 'frets'
          ? <Num id="nk-frets" value={nk.frets} min={12} max={27} onChange={(v) => setNeck('frets', Math.round(v))} />
          : key === 'boardPastHeel' && g.board && g.board.usable && !live
            ? <Len id="nk-boardPastHeel" units={u} value={g.heelY - g.boardEndY} disabled title="From your fretboard file" onChange={() => {}} />
          : <Len id={`nk-${key}`} units={u} value={nk[key]} min={0} max={1200} onChange={(v) => setNeck(key, v)} />}
      </Row>
    );
  };

  // a length that is the fretboard's as well as the guitar's
  const setBoardLength = (key, mm) => fretboard.set({ [key]: mm / mmPer(design.board.units) });
  const boardGroup = (
        <Group id="neck-board" title="Fretboard" hint={live ? 'designed here' : g.board ? 'from your file' : ''} {...(fretboard.part === 'board' ? { fixed: true } : {})}>
        <div className="addrow">
          {!live && <button className="btn small add" data-k="board-start" onClick={fretboard.start}>Design a fretboard for this neck</button>}
          {live && <button className="btn small add" data-k="board-files" onClick={fretboard.files}>Save its files…</button>}
          {live && <button className="btn small" data-k="board-alone" onClick={fretboard.alone}>Open a copy by itself</button>}
          <button className="btn small" onClick={() => fbRef.current.click()}>Open a fretboard file…</button>
          {design.fretboard && <button className="btn small" data-k="board-remove" onClick={fretboard.remove}>Remove the fretboard</button>}
          <input ref={fbRef} type="file" accept=".json,application/json" hidden onChange={(e) => { if (e.target.files[0]) onImportFretboard(e.target.files[0]); e.target.value = ''; }} />
        </div>
        {(() => {
          const bd = g.board, L = (mm) => <b className="mono">{fmtWithUnit(mm, u)}</b>;
          if (!bd) return <Tip data-k="board-note">Design the fretboard here and it starts from this neck’s scale, frets and width, which stay as they are. From then on the two are one: a change to either changes the other. Or open a file saved from the Fretboard Designer, and the neck takes its width. Without a fretboard, the frets are placed from the scale length by equal temperament and no inlays are drawn.</Tip>;
          if (!bd.usable) return <p className="note" data-k="board-note" style={{ color: 'var(--torch)' }}>The fretboard file is set aside: it was made for a {fmtWithUnit(bd.scale, u)} scale with {bd.count} frets, and the {bd.why} here changed. Its frets and inlays are not drawn. Set the neck back, or load a new file.</p>;
          const fb = bd.stored, off = Math.abs(bd.widthNut - nk.nutWidth) > 0.05 || Math.abs(bd.widthHeel - nk.heelWidth) > 0.05;
          if (live) {
            const len = (mm) => fmtWithUnit(mm, u);
            return (
              <>
                {fretboard.part !== 'board' && <div data-k="board-note"><Facts items={[
                  ['Frets', `${fb.frets}${fb.zeroFret ? ' and a zero fret' : ''}${fb.fretless ? ', fretless' : ''}`],
                  ['Inlays', INLAY_WORDS[fb.inlayStyle]],
                  ['Radius', Math.abs(fb.radiusNut - fb.radiusTail) < 0.01 ? len(fb.radiusNut) : `${len(fb.radiusNut)} to ${len(fb.radiusTail)}`],
                  ['Thickness', len(fb.thickness)],
                  ['Width at the nut', len(bd.widthNut)],
                  ['Width at the heel’s end', len(bd.widthHeel)],
                ]} /></div>}
                <Tip>The neck and the fretboard are one: its scale, frets and widths are the neck’s, and the pocket follows them. Its slots, inlays, radius, nut and binding are under Fretboard at the top of this stage, and its cutting files are under “Save its files”. Side dots are in its edge, so they are not on the guitar’s drawing.</Tip>
              </>
            );
          }
          return (
            <>
              <p className="note" data-k="board-note">
                Fretboard, from your Fretboard Designer file: <b className="mono">{fb.frets}</b> frets{fb.zeroFret ? ' and a zero fret' : ''}
                {fb.fretless ? ', fretless (no slots)' : fb.lines ? ', marked with lines only (no slots)' : <>, slots {L(fb.slotWidth)} wide{fb.blind ? <>, stopping {L(fb.relief)} short of each edge</> : ''}</>};
                {' '}inlays: {INLAY_WORDS[fb.inlayStyle]}{bd.sideDots ? `, and ${bd.sideDots} side dots (they are in the fretboard’s edge, so not on this drawing)` : ''};
                {' '}{Math.abs(fb.radiusNut - fb.radiusTail) < 0.01 ? <>radius {L(fb.radiusNut)}</> : <>radius {L(fb.radiusNut)} at the nut to {L(fb.radiusTail)} at its end</>}; {L(fb.thickness)} thick at its center
                {fb.binding > 0 ? <>; its wood is cut {L(fb.binding)} narrower on each edge for binding</> : ''}.
                {' '}It is {L(bd.widthNut)} wide at the nut and {L(bd.widthHeel)} at the end of the heel, and ends {g.heelY - bd.tailY >= 0 ? <>{L(g.heelY - bd.tailY)} past</> : <>{L(bd.tailY - g.heelY)} short of</>} the end of the heel.
              </p>
              {off && <div className="addrow"><button className="btn small" data-k="board-width" onClick={() => change((d) => { const neck = { ...d.neck, nutWidth: bd.widthNut, heelWidth: bd.widthHeel, preset: 'custom' }; return { ...d, neck, outline: seatOnPocket(d.outline, neck) }; })}>Make the neck as wide as the fretboard</button></div>}
              <Tip>This one is drawn exactly as its file has it, because the settings in the file would give a slightly different fretboard here. It cannot be changed here. To design one here, remove it first.</Tip>
            </>
          );
        })()}
        {g.nut && live
          ? <Tip data-k="nut-note">The nut and the fretboard’s end past it are on the drawing. The nut’s slot is cut in the fretboard, and is in the fretboard’s flat drawing. Nothing is cut for it in the neck, and it is not in the 3D picture.</Tip>
          : g.nut
          ? <p className="note" data-k="nut-note">Nut, from your Fretboard Designer file: <b className="mono">{fmtWithUnit(g.nut.thickness, u)}</b> thick, its front face {g.nut.zeroFret ? <><b className="mono">{fmtWithUnit(g.nut.gap, u)}</b> behind the zero fret</> : 'on the nut line'}. The fretboard runs <b className="mono">{fmtWithUnit(g.nut.boardPast, u)}</b> past the nut line{g.nut.mount === 'shelf' ? ', leaving a shelf behind the nut' : ', ending at the back of the nut'}. Both are on the drawing. The nut’s slot is cut in the fretboard, by the Fretboard Designer: nothing is cut for it in the neck, and it is not in the 3D picture or any file here. <button className="btn small" onClick={() => change((d) => ({ ...d, neck: { ...d.neck, nut: { ...NUT_START } } }))}>Remove the nut</button></p>
          : <Tip data-k="nut-note">A fretboard also brings its nut: its thickness and where the fretboard ends are then drawn here.</Tip>}
        </Group>
  );

  /* ---- the stages, in building order. Only the current one is on screen. ---- */
  const stages = {
    shape: () => (
      <>
        <Group id="shape-start" title="Shape" defaultOpen>
          <button className="btn block" onClick={onStarter}>Choose a starting shape…</button>
        <Row label="">
          <Check id="sym" checked={design.outline.symmetric} onChange={(v) => change((d) => { const e = d.body.edgeBevel; return { ...d, outline: setSymmetric(d.outline, v), ...(e.line ? { body: { ...d.body, edgeBevel: { ...e, line: setSymmetric(e.line, v) } } } : {}) }; })}>Mirror left and right</Check>
        </Row>
          <Tip>Click the outline on the drawing to show its points. Drag a point or its handles; double-click the line to add a point. Everything else stays put while you reshape.</Tip>
          <Facts items={[['Length', fmtWithUnit(g.bbox.h, u)], ['Width', fmtWithUnit(g.bbox.w, u)]]} />
        </Group>
        <Group id="shape-blank" title="Wood" defaultOpen>
        <Row label="Thickness" htmlFor="b-thick" basis={<Basis kind="assumed" text="1-3/4 in is the usual solid-body blank. Set this to your blank." />}><Len id="b-thick" units={u} value={design.body.thickness} min={15} max={80} onChange={(v) => set('body', { thickness: v })} /></Row>
        <Row label="Wood" htmlFor="b-wood" basis={<Basis kind="published" text="Average dried weight from The Wood Database. Individual boards vary a lot; weigh yours if the number matters." src="woodDb" />}>
          <select id="b-wood" value={design.body.wood} onChange={(e) => set('body', { wood: e.target.value })}>{Object.entries(WOODS).map(([k, w]) => <option key={k} value={k}>{w.label}{w.lbft3 ? ` · ${w.lbft3} lb/ft³` : ''}</option>)}</select>
        </Row>
        {design.body.wood === 'custom' && <Row label="Density"><Num value={design.body.customDensity} min={100} max={1300} step={10} suffix="kg/m³" onChange={(v) => set('body', { customDensity: v })} /></Row>}
          {weight}
          <Tip>The weight is an estimate of the body alone, with every cavity cut.</Tip>
        </Group>
        <Group id="shape-ref" title="Reference outlines" hint={design.ghosts.length || ''} open={design.ghosts.length > 0 || undefined}
          action={<><input ref={fileRef} type="file" accept=".svg,.dxf,.png,.jpg,.jpeg,.webp,image/*" hidden onChange={(e) => { if (e.target.files[0]) onAddGhost(e.target.files[0]); e.target.value = ''; }} /><input ref={sheetRef} data-k="sheet-photo" type="file" accept="image/*" hidden onChange={(e) => { if (e.target.files[0]) onSheetPhoto(e.target.files[0]); e.target.value = ''; }} /><AddMenu>
          <button role="menuitem" data-k="print-sheet" onClick={onPrintSheet}>Print a grid sheet…<small>Paper to draw your own shape on</small></button>
          <button role="menuitem" onClick={() => sheetRef.current.click()}>Photo of your grid sheet…<small>Squared up to true size</small></button>
          <button role="menuitem" onClick={() => onAddGhost('builtin:tStyle')}>T-style (shop template)</button>
          <button role="menuitem" onClick={() => onAddGhost('builtin:jStyle')}>J-style (shop template)</button>
          <button role="menuitem" onClick={() => fileRef.current.click()}>Your file…<small>SVG, DXF or any photo</small></button>
          </AddMenu></>}>
        {design.ghosts.map((gh) => (
          <div className="card" key={gh.id}>
            <div className="head">
              <Check checked={gh.visible !== false} onChange={(v) => setItem('ghosts', gh.id, { visible: v })}><span className="t">{gh.name}</span></Check>
              <span style={{ flex: 1 }} />
              <input type="range" min="0.1" max="1" step="0.05" aria-label={`${gh.name} opacity`} value={gh.opacity ?? 0.6} onChange={(e) => setItem('ghosts', gh.id, { opacity: +e.target.value })} style={{ width: 64 }} />
              <button className="x" aria-label={`Remove ${gh.name}`} onClick={() => delItem('ghosts', gh.id)}>×</button>
            </div>
            {gh.image && (
              <div className="body">
                <button className="btn small" data-k="trace-ink" style={{ margin: '8px 0' }} onClick={() => onTraceGhost(gh)}>Trace the black line</button>
                <Row label="Image width" htmlFor={`gw-${gh.id}`}><Len id={`gw-${gh.id}`} units={u} value={gh.w} min={10} max={3000} onChange={(v) => setItem('ghosts', gh.id, { w: v })} /></Row>
                <Row label="Across"><Len units={u} value={gh.x || 0} onChange={(v) => setItem('ghosts', gh.id, { x: v })} /></Row>
                <Row label="Along"><Len units={u} value={gh.y || 0} onChange={(v) => setItem('ghosts', gh.id, { y: v })} /></Row>
                <Row label="Rotation"><Num value={gh.rot || 0} step={0.5} digits={1} suffix="°" min={-180} max={180} onChange={(v) => setItem('ghosts', gh.id, { rot: v })} /></Row>
                {!gh.sheet && <p className="note">Set the width to the real size of what the photo shows, then line it up with the centerline.</p>}
              </div>
            )}
            {!gh.image && <div className="body"><button className="btn small" style={{ marginTop: 8 }} onClick={() => onTraceGhost(gh)}>Use as my outline</button></div>}
          </div>
        ))}
          {!design.ghosts.length && <p className="note">Draw on paper and bring it in, or lay a drawing under yours.</p>}
          <Tip>Print the grid sheet, draw your guitar on it, and photograph it: the photo is squared up to true size behind the guitar. Tracing follows the middle of the biggest closed line drawn in black marker and leaves out pencil and the blue grid. It is a starting point: expect it to be within about a millimeter of your line, and adjust the points from there. Your own file can be an SVG or DXF outline at true size, or a photo you scale to fit.</Tip>
        </Group>
        <CurvesPanel design={design} g={g} sel={sel} setSel={setSel} change={change} />
      </>
    ),
    neck: () => (
      <>
        <div className="pad parts"><Seg wide label="Part of the neck" value={fretboard.part} onChange={(v) => fretboard.show(v === 'board')} options={[{ value: 'neck', label: 'Neck' }, { value: 'board', label: 'Fretboard' }]} /></div>
        {fretboard.part === 'board' ? <>
          {live && <BoardPanel p={fretboard.p} d={fretboard.drawing} u={u} set={fretboard.set} guitar={{ saddleSpread: g.saddleSpread, useBridge: fretboard.useBridge }} />}
          {boardGroup}
        </> : <>
        <Group id="neck-size" title="Size" defaultOpen>
        <Row label="Neck standard" wide htmlFor="neck-preset">
          <select id="neck-preset" value={nk.preset} onChange={(e) => change((d) => pickNeckStandard(d, e.target.value))}>
            {Object.entries(NECK_PRESETS).map(([k, p]) => <option key={k} value={k}>{p.label}</option>)}
          </select>
        </Row>
          <Tip>{preset.note}</Tip>
          {['scale', 'frets', 'nutWidth'].map(neckRow)}
        </Group>
        <Group id="neck-pocket" title="Heel and pocket">
          {['nutToHeel', 'heelWidth', 'heelCornerR', 'pocketDepth', 'boardPastHeel'].map(neckRow)}
          <Facts items={[['Pocket end to scale line', fmtWithUnit(g.heelY, u)], ['Pocket width at the heel’s end', fmtWithUnit(nk.heelWidth, u)], [`Pocket width ${fmtWithUnit(nk.pocketLength, u)} up`, fmtWithUnit(g.pocketMouthWidth, u)]]} />
          <Tip>The pocket is a direct cutout of the neck: its sides are the fretboard’s edges, following the taper from the nut’s width to the heel’s. The body’s corners at the pocket snap to its edges.</Tip>
          <Tip>The heel’s screw holes in the neck are not built yet.</Tip>
        </Group>
        <Group id="neck-back" title="Back shape">
              <Row label="Thickness profile" wide htmlFor="nb-profile">
                <select id="nb-profile" value={own ? 'own' : b.profile} onChange={(e) => { if (e.target.value !== 'own') { const p = makeNeckBack(e.target.value); setBack({ profile: p.profile, t1: p.t1, t12: p.t12 }); } }}>
                  {Object.entries(NECK_PROFILES).map(([k, p]) => <option key={k} value={k}>{p.label}</option>)}
                  {own && <option value="own">Your own thickness</option>}
                </select>
              </Row>
              <Row label="Thickness at the 1st fret" htmlFor="nb-t1" basis={thick}><Len id="nb-t1" units={u} value={b.t1} min={12} max={35} onChange={(v) => setBack({ t1: v })} /></Row>
              <Row label="Thickness at the 12th fret" htmlFor="nb-t12" basis={thick}><Len id="nb-t12" units={u} value={b.t12} min={12} max={35} onChange={(v) => setBack({ t12: v })} /></Row>
              <Row label="Fretboard thickness" htmlFor="nb-board" basis={guess('A starting value with no source. Measure your fretboard at its center. The thicknesses above include the fretboard, so the wood under it is that much thinner.')}><Len id="nb-board" units={u} value={b.board} min={0} max={12} onChange={(v) => (live ? setBoardLength('boardThickness', v) : setBack({ board: v }))} /></Row>
              <Row label="Fullness of the shoulders" htmlFor="nb-full" basis={guess('A starting value with no source. No maker publishes numbers for the curve of a neck’s back. 2 is a half ellipse; higher fills out the shoulders, lower slims them.')}><Num id="nb-full" value={b.fullness} min={1.2} max={6} step={0.1} digits={1} onChange={(v) => setBack({ fullness: v })} /></Row>
              <Row label="Blend into the heel" htmlFor="nb-blend" basis={guess('A starting value with no source: the length over which the round back turns into the square heel. It stays round most of the way and squares off only as it meets the body. Longer is gentler.')}><Len id="nb-blend" units={u} value={b.blend} min={5} max={150} onChange={(v) => setBack({ blend: v })} /></Row>
          {made && <Facts title="Wood under the fretboard" items={[['1st fret', fmtWithUnit(made.d1, u)], ['12th fret', fmtWithUnit(made.d12, u)], ['Heel', fmtWithUnit(made.heelDepth, u)]]} />}
              <Tip>The neck has a flat top where the fretboard is glued. Thickness is held from the nut to the 1st fret, runs straight to the 12th, and is held from there until the back blends into the heel. The neck widens in a straight line from the nut to the pocket’s width where it enters the body.</Tip>
        </Group>
        {boardGroup}
        {(() => {
                      const tr = { ...TRUSS_START, ...(nk.truss || {}) }, built = g.truss;
                      const setTruss = (patch) => change((d) => ({ ...d, neck: { ...d.neck, truss: { ...TRUSS_START, ...(d.neck.truss || {}), ...patch } } }));
                      const own = (text) => <Basis kind="assumed" text={`Nothing is built in: 0 means not entered. ${text}`} />;
                      const box = (id, label, key, max, text) => <Row label={label} htmlFor={id} basis={own(text)}><Len id={id} units={u} value={tr[key]} min={0} max={max} onChange={(v) => setTruss({ [key]: v })} /></Row>;
                      return (
                        <Group id="neck-truss" title="Truss rod channel" check={{ checked: !!tr.on, onChange: (v) => setTruss({ on: v }) }}>
                          <Tip>For a two-way rod. No size is built in, because rods differ by maker. A channel with a curved bottom for a one-way rod is not built yet.</Tip>
                          {tr.on && <Row label="The rod adjusts at the"><Seg value={tr.adjust === 'heel' ? 'heel' : 'head'} onChange={(v) => setTruss({ adjust: v })} options={[{ value: 'head', label: 'Headstock end' }, { value: 'heel', label: 'Heel end' }]} /></Row>}
                          {tr.on && <div className="addrow"><button className={'btn small' + (sel && sel.kind === 'truss' ? ' on' : '')} data-k="truss-view" disabled={!(built && built.ready && g.neck)} onClick={() => setSel(sel && sel.kind === 'truss' ? null : { kind: 'truss' })}>{sel && sel.kind === 'truss' ? 'Back to the drawing' : 'Shape it in a cut-away view'}</button></div>}
                          {tr.on && box('tr-width', 'Channel width', 'width', 20, 'Measure your rod across, and add what its maker says for a sliding fit.')}
                          {tr.on && box('tr-depth', 'Channel depth', 'depth', 30, 'Measured down from the face the fretboard is glued to. Your rod’s maker gives it.')}
                          {tr.on && box('tr-length', 'Channel length', 'length', 700, 'Your rod’s length, with what its maker says to add.')}
                          {tr.on && box('tr-from', 'From the nut to the channel', 'fromNut', 300, 'How far from the nut line the channel starts. 0 starts it at the nut line.')}
                          {tr.on && <Row label="Channel ends"><Seg value={tr.ends === 'round' ? 'round' : 'square'} onChange={(v) => setTruss({ ends: v })} options={[{ value: 'square', label: 'Square' }, { value: 'round', label: 'Round' }]} /></Row>}
                          {tr.on && <h5 className="mini">The adjuster</h5>}
                          {tr.on && <Row label="Kind"><Seg value={tr.adjKind} onChange={(v) => setTruss({ adjKind: v })} options={[{ value: 'none', label: 'Not shown' }, { value: 'barrel', label: 'Barrel' }, { value: 'wheel', label: 'Wheel' }]} /></Row>}
                          {tr.on && tr.adjKind !== 'none' && box('tr-pd', tr.adjKind === 'wheel' ? 'Wheel diameter' : 'Barrel diameter', 'adjDia', 40, 'Measure the widest part of the adjuster on your rod.')}
                          {tr.on && tr.adjKind !== 'none' && box('tr-pl', tr.adjKind === 'wheel' ? 'Wheel thickness' : 'Barrel length', 'adjLen', 60, 'Measured along the rod.')}
                          {tr.on && tr.adjKind !== 'none' && <Row label="Channel’s end to the adjuster" htmlFor="tr-pa"><Len id="tr-pa" units={u} value={tr.adjAt} min={-60} max={120} onChange={(v) => setTruss({ adjAt: v })} /></Row>}
                          {tr.on && tr.adjKind !== 'none' && <Row label="Depth of its middle" htmlFor="tr-pc" basis={<Basis kind="assumed" text="Down from the face the fretboard is glued to. 0 puts it at half the channel’s depth, until you enter your rod’s." />}><Len id="tr-pc" units={u} value={tr.adjDeep} min={0} max={30} onChange={(v) => setTruss({ adjDeep: v })} /></Row>}
                          {tr.on && <h5 className="mini">Pocket for the adjuster</h5>}
                          {tr.on && box('tr-aw', 'Pocket width', 'accessWidth', 30, 'A wider pocket for the adjusting nut, if your rod needs one. Leave all three at 0 for none.')}
                          {tr.on && box('tr-al', tr.adjust === 'heel' ? 'Pocket length' : 'Pocket length past the fretboard', 'accessLength', 120, tr.adjust === 'heel' ? 'It carries on from the channel toward the end of the heel.' : 'How much of the pocket is left open on the headstock, measured from the end of the fretboard: the nut line, or the fretboard’s end past the nut once a Fretboard Designer file has brought its nut.')}
                          {tr.on && box('tr-ad', 'Pocket depth', 'accessDepth', 30, 'Measured down from the face the fretboard is glued to.')}
                          {tr.on && <Row label="Pocket corner radius" htmlFor="tr-ar"><Len id="tr-ar" units={u} value={tr.accessR} min={0} max={15} onChange={(v) => setTruss({ accessR: v })} /></Row>}
                          {tr.on && built && !built.ready && <p className="note">Enter the channel’s {built.missing.join(', ')} to draw it. No size is built in, because rods differ by maker: measure your rod.</p>}
                          {tr.on && built && built.ready && <Tip>A straight channel with a flat bottom for a two-way rod, on the centerline, from <b className="mono">{fmtWithUnit(built.fromNut, u)}</b> to <b className="mono">{fmtWithUnit(built.fromNut + built.length, u)}</b> from the nut. {built.under ? <>At its thinnest, <b className="mono">{fmtWithUnit(built.under.t, u)}</b> of wood is left under it, <b className="mono">{fmtWithUnit(built.under.fromNut, u)}</b> from the nut. </> : null}{built.ends === 'round' ? 'Its ends are round, as a bit the width of the channel leaves them.' : 'It is drawn with square ends: a round bit leaves round ends.'} It is on the drawing, in the 3D picture and in the neck’s own vector file (Export). It is not in the neck’s 3D model, STEP or STL: cut it from the vectors.</Tip>}
                          {tr.on && built && built.ready && tr.adjKind !== 'none' && <Tip>The adjuster is drawn to fit the pocket around it, and is in no file. The build checks give the air around it, the wood left under the pocket and whether a key can reach it.</Tip>}
                          {tr.on && tr.adjust === 'head' && built && built.ready && built.access && <Tip>The pocket runs from the channel’s end to <b className="mono">{fmtWithUnit(built.access.length, u)}</b> past the end of the fretboard, which is {built.access.pastNut > 0 ? <><b className="mono">{fmtWithUnit(built.access.pastNut, u)}</b> past the nut line (from your Fretboard Designer file)</> : 'the nut line (no nut has been loaded)'}. The adjuster’s pocket is drawn in the plane of the neck’s top face. On an angled headstock its depth is measured from that plane, not from the headstock’s face.</Tip>}
                        </Group>
                      );
                    })()}
        </>}
      </>
    ),
    head: () => (
      <>
        <Group id="head-shape" title="Headstock shape" check={{ checked: !!hd.on, onChange: (v) => setHead({ on: v }) }}>
          {hd.on && <Row label="Start from" wide htmlFor="hs-shape" basis={mine('An original outline drawn here by eye, not measured from any maker’s headstock.')}>
            <select id="hs-shape" value={untouched || ''} onChange={(e) => { const key = e.target.value; if (key) putHead((h, w) => pickShape(h, key, g.strings, w)); }}>
              {!untouched && <option value="">Your own shape</option>}
              {[['6', 'Six in a line'], ['3+3', 'Three a side']].map(([lay, name]) => <optgroup key={lay} label={name}>{Object.entries(HEADSTOCK_SHAPES).filter(([, q]) => q.layout === lay).map(([k, q]) => <option key={k} value={k}>{q.label}</option>)}</optgroup>)}
            </select>
          </Row>}
          {hd.on && <div className="addrow"><button className="btn small" onClick={() => setSel({ kind: 'outline', of: 'head' })}>Reshape the headstock outline</button>{!untouched && hasTuners && <button className="btn small" data-k="fit-head" onClick={() => putHead((h, w) => pickShape(h, HEADSTOCK_SHAPES[h.shape] && HEADSTOCK_SHAPES[h.shape].layout === String(tu.layout) ? h.shape : six ? 'scroll' : 'rounded', g.strings, w, true))}>Draw it again around the tuners</button>}</div>}
          {!hd.on && <p className="note">With the headstock off, the neck ends square at the nut.</p>}
          {hd.on && <Tip>Each shape comes with the tuner layout it is drawn around. Until you move one of its points, it is drawn again whenever the tuners change, so the two stay fitted. After that it is yours and only you change it. Guitar makers register their headstock outlines as trademarks: these are original shapes in the old styles.</Tip>}
        </Group>
        {hd.on && <Group id="head-tuners" title="Tuners" defaultOpen hint={tu.layout === '3+3' ? '3 a side' : six ? '6 in a line' : 'none'}>
                    {hd.on && <Row label="Layout"><Seg value={tu.layout === '3+3' ? '3+3' : String(tu.layout) === '6' ? '6' : 'none'} onChange={(v) => setTuners(v === 'none' ? { layout: 'none' } : { layout: v, align: undefined, ...TUNER_LAYOUTS[v] })} options={[{ value: 'none', label: 'None' }, { value: '3+3', label: '3 a side' }, { value: '6', label: '6 in a line' }]} /></Row>}
                    {hd.on && String(tu.layout) === '6' && <Row label="On the"><Seg value={tu.side === 'treble' ? 'treble' : 'bass'} onChange={(v) => setTuners({ side: v })} options={[{ value: 'bass', label: 'Bass side' }, { value: 'treble', label: 'Treble side' }]} /></Row>}
                    {hd.on && hasTuners && <Row label="Hole across" htmlFor="tu-hole" basis={mine('Tuner makers publish the hole their tuners need. Set it to that.')}><Len id="tu-hole" units={u} value={tu.hole} min={3} max={16} onChange={(v) => setTuners({ hole: v })} /></Row>}
                    {hd.on && hasTuners && <Row label="First hole from the nut" htmlFor="tu-first" basis={mine('Measured along the headstock.')}><Len id="tu-first" units={u} value={tu.first} min={10} max={300} onChange={(v) => setTuners({ first: v })} /></Row>}
                    {hd.on && hasTuners && <Row label="From one hole to the next" htmlFor="tu-pitch" basis={mine('Measured along the headstock. Check it against the bodies of your tuners.')}><Len id="tu-pitch" units={u} value={tu.pitch} min={12} max={80} onChange={(v) => setTuners({ pitch: v })} /></Row>}
                    {hd.on && hasTuners && <Row label="Post across" htmlFor="tu-post" basis={mine('Measure the post your string winds on. The string runs to the side of the post, so this sets how far the hole sits from the string’s line.')}><Len id="tu-post" units={u} value={tu.post} min={2} max={12} onChange={(v) => setTuners({ post: v })} /></Row>}
                    {hd.on && hasTuners && <Row label=""><Check id="tu-align" checked={lined} onChange={(v) => setTuners({ align: v })}>Line the posts up with the strings</Check></Row>}
                    {hd.on && hasTuners && !lined && <Row label="First hole from the centerline" htmlFor="tu-in1" basis={mine('Set it to suit your outline.')}><Len id="tu-in1" units={u} value={tu.inFirst} min={0} max={90} onChange={(v) => setTuners({ inFirst: v })} /></Row>}
                    {hd.on && hasTuners && !lined && <Row label="Last hole from the centerline" htmlFor="tu-in2" basis={mine('Set it to suit your outline.')}><Len id="tu-in2" units={u} value={tu.inLast} min={0} max={90} onChange={(v) => setTuners({ inLast: v })} /></Row>}
                    {hd.on && six && shape && <Row label="Posts to the headstock’s edge" htmlFor="tu-edge" basis={mine('Used only by the button below. Measure from the middle of the post to the outside of your tuner’s body, or to the edge of a headstock you like.')}><Len id="tu-edge" units={u} value={tu.edge} min={6} max={40} onChange={(v) => setTuners({ edge: v })} /></Row>}
                    {hd.on && hasTuners && shape && lined && <Tip>Each string runs in one straight line from its saddle, across the nut, to {six ? <>the {tu.side === 'treble' ? 'bass' : 'treble'} side of its post, where it winds {tu.side === 'treble' ? 'clockwise' : 'counterclockwise'} seen from the front</> : 'the side of its post nearest the centerline'}. The post nearest the nut takes the {six ? (tu.side === 'treble' ? 'treble-most' : 'bass-most') : 'outside'} string, so the others pass it on its open side. Changing the bridge, the string spacing at the nut or the post’s size moves the holes with the strings.</Tip>}
                    {hd.on && hasTuners && shape && !lined && <Tip>The holes of each row lie on a straight line between the two distances above. Seen from the front, the strings turn by up to <b className="mono">{Math.max(...shape.tuners.map((t) => t.bend)).toFixed(1)}°</b> at the nut to reach their posts.</Tip>}
                    {hd.on && hasTuners && shape && <Tip>{shape.tuners.length} holes, right through the headstock and square to its face. {shape.tuners.some((t) => t.gap < 0) ? <b>A hole breaks out of the outline.</b> : <>The hole nearest the edge has <b className="mono">{fmtWithUnit(Math.min(...shape.tuners.map((t) => t.gap)), u)}</b> of wood outside it.</>} Drag a hole on the drawing: the first moves the whole row, any other changes the spacing. They are in the 3D view and in the headstock’s own vector file with the CNC files (Export). They are not in the 3D model of the neck.</Tip>}
        </Group>}
        {hd.on && <Group id="head-build" title="Angle and thickness" hint={hd.kind === 'flat' ? 'flat' : `${+(+hd.angle).toFixed(1)}° back`}>
                    {hd.on && <Row label="Kind"><Seg value={hd.kind === 'flat' ? 'flat' : 'angled'} onChange={(v) => setHead({ kind: v })} options={[{ value: 'angled', label: 'Angled back' }, { value: 'flat', label: 'Flat' }]} /></Row>}
                    {hd.on && hd.kind !== 'flat' && <Row label="Angle back from the neck" htmlFor="hs-angle" basis={mine('Set it to the angle you build to.')}><Num id="hs-angle" value={hd.angle} min={1} max={25} step={0.5} digits={1} suffix="°" onChange={(v) => setHead({ angle: v })} /></Row>}
                    {hd.on && <Row label="Headstock thickness" htmlFor="hs-thick" basis={mine('Measure a headstock you like, or the tuners you will fit.')}><Len id="hs-thick" units={u} value={hd.thickness} min={6} max={30} onChange={(v) => setHead({ thickness: v })} /></Row>}
                    {hd.on && hd.kind === 'flat' && <Row label="Face below the neck’s top" htmlFor="hs-drop" basis={mine('How far the headstock’s face is below the face the fretboard is glued to. Measure a neck you like.')}><Len id="hs-drop" units={u} value={hd.drop} min={0} max={15} onChange={(v) => setHead({ drop: v })} /></Row>}
                    {hd.on && hd.kind === 'flat' && <Row label="Scoop length" htmlFor="hs-scoop" basis={mine('The length over which the face curves down to that level. It starts at the nut line, or at the fretboard’s end past the nut once a Fretboard Designer file has brought its nut.')}><Len id="hs-scoop" units={u} value={hd.scoop} min={5} max={60} onChange={(v) => setHead({ scoop: v })} /></Row>}
                    {hd.on && <Row label="Transition length" htmlFor="hs-tr" basis={mine('The length past the nut over which the neck’s round back becomes the headstock’s flat back.')}><Len id="hs-tr" units={u} value={hd.transition} min={20} max={80} onChange={(v) => setHead({ transition: v })} /></Row>}
                    {hd.on && <Tip>{hd.kind === 'flat' ? 'The headstock is a flat slab level with the neck, its face stepped down below the neck’s top. From ' + (shape && shape.scoopFrom > 0 ? 'the end of the fretboard (past the nut line, as your Fretboard Designer file gives it)' : 'the nut') + ' the face curves down to that level through a scoop: an arc of a circle seen from the side, straight across, as a sanding drum leaves it. The back of the neck curves down to meet the headstock’s back. The transition is never shorter than the scoop.' : 'The headstock is a flat slab tilted back from the nut.'} Its outline is on the drawing above the nut, laid flat at its true shape: click it and drag its points like the body outline. Its two ends stay on the corners of the nut. {shape ? <> It is <b className="mono">{fmtWithUnit(shape.length, u)}</b> long.</> : null}</Tip>}
                    {hd.on && <Tip>The back of the neck and the back of the headstock are one continuous surface. Seen from the side, the line of the neck’s back bends into the line of the headstock’s back, starting a third of the transition length behind the nut. Past the nut the round back widens and flattens, and by the end of the transition length it is the flat back of the headstock. The headstock’s edges are square to its face: thinner at the nut, where they grow out of the neck’s sides, and full thickness where the carve runs out.</Tip>}
        </Group>}
        {hd.on && <Group id="head-volute" title="Volute" hint={{ ridge: 'U ridge', peak: 'peaked', tongue: 'tongue' }[hd.voluteStyle] || 'smooth'}>
                    {hd.on && <Row label="Volute shape" wide><Seg value={hd.voluteStyle || 'smooth'} onChange={(v) => { setHead({ voluteStyle: v }); if (sel && ['side', 'tongue'].includes(sel.kind)) setSel({ kind: 'volute' }); }} options={[{ value: 'ridge', label: 'U ridge' }, { value: 'smooth', label: 'Smooth' }, { value: 'peak', label: 'Peaked' }, { value: 'tongue', label: 'Tongue' }]} /></Row>}
                    {hd.on && shape && (() => { const open = !!(sel && sel.kind === 'volute'); return <div className="addrow"><button className={'btn small' + (open ? ' on' : '')} data-k="volute-view" onClick={() => setSel(open ? null : { kind: 'volute', i: 0, side: 'r' })}>{open ? 'Back to the drawing' : ridged ? 'Shape the volute in 3D' : 'Look at the volute in 3D'}</button></div>; })()}
                    {hd.on && ridged && shape && shape.ridge && (() => {
                      const made = shape.ridge, raw = hd.ridge, side = sel && sel.kind === 'volute' && sel.side ? sel.side : 'r', list = ridgePoints(made, side), i = Math.min(sel && sel.kind === 'volute' ? sel.i || 0 : 0, list.length - 1), p = list[i];
                      const setRidge = (r) => r && setHead({ ridge: r }), put = (patch) => setRidge(setRidgePoint(raw, made, side, i, patch));
                      const go = (j, key = side) => setSel({ kind: 'volute', i: j, side: key });
                      return (
                        <>
                          <Row label="Point on the ridge" wide><Seg value={i} onChange={(j) => go(j)} options={list.map((q, j) => ({ value: j, label: list.length > 4 ? (j === 0 ? 'Center' : j === list.length - 1 ? 'Edge' : String(j + 1)) : ridgePointName(j, list.length) }))} /></Row>
                          {made.treble && <Row label="Side"><Seg value={side} onChange={(v) => go(Math.min(i, ridgePoints(made, v).length - 1), v)} options={[{ value: 'l', label: 'Bass' }, { value: 'r', label: 'Treble' }]} /></Row>}
                          <Row label="Past the nut" htmlFor="rv-s" basis={mine('Where the ridge is at this point, along the neck from the nut. More is farther onto the headstock; a minus is on the heel side.')}><Len id="rv-s" units={u} value={p.s} min={RIDGE_LIMITS.s[0]} max={RIDGE_LIMITS.s[1]} onChange={(v) => put({ s: v })} /></Row>
                          <Row label="Height" htmlFor="rv-out" basis={mine('How far the ridge stands out from the plain back at this point. 0 lets it run out into the wood.')}><Len id="rv-out" units={u} value={p.out} min={0} max={15} onChange={(v) => put({ out: v })} /></Row>
                          <Row label="Ramp toward the heel" htmlFor="rv-ramp" basis={mine('How far back down the neck the climb to the ridge begins at this point.')}><Len id="rv-ramp" units={u} value={p.ramp} min={2} max={80} onChange={(v) => put({ ramp: v })} /></Row>
                          <Row label="Cove toward the headstock" htmlFor="rv-cove" basis={mine('How far onto the headstock the hollow behind the ridge reaches at this point. It always ends before the transition does.')}><Len id="rv-cove" units={u} value={p.cove} min={2} max={80} onChange={(v) => put({ cove: v })} /></Row>
                          {i > 0 && i < list.length - 1 && <Row label="Out from the centerline" htmlFor="rv-a" basis={mine('How far across this point is: 0% is the centerline, 100% the edge.')}><Num id="rv-a" value={Math.round(p.a * 100)} min={5} max={95} step={1} suffix="%" onChange={(v) => put({ a: v / 100 })} /></Row>}
                          <div className="addrow"><button className="btn small" disabled={list.length >= 8} onClick={() => { const r = addRidgePoint(raw, made, side, i); if (r) { setRidge(r.ridge); go(r.index); } }}>Add a point</button>{i > 0 && i < list.length - 1 && <button className="btn small" onClick={() => { setRidge(removeRidgePoint(raw, made, side, i)); go(i - 1); }}>Delete this point</button>}<button className="btn small" onClick={() => { setHead({ ridge: makeRidge() }); }}>Starting volute</button></div>
                          <Row label=""><Check id="rv-apart" checked={!!raw.apart} onChange={(v) => setRidge(ridgeApart(raw, made, v))}>Shape the two sides separately</Check></Row>
                          <Row label="Hollow of the ramp" htmlFor="rv-rc" basis={mine('1 is a straight ramp up to the ridge; higher is more hollow, and gentler where it begins.')}><Num id="rv-rc" value={raw.rampCurve} min={1} max={4} step={0.1} digits={1} onChange={(v) => setRidge({ ...raw, rampCurve: v })} /></Row>
                          <Row label="Hollow of the cove" htmlFor="rv-cc" basis={mine('1 is a straight slope down from the ridge; higher is a deeper scoop.')}><Num id="rv-cc" value={raw.coveCurve} min={1} max={4} step={0.1} digits={1} onChange={(v) => setRidge({ ...raw, coveCurve: v })} /></Row>
                          <Row label="Softness of the ridge" htmlFor="rv-rd" basis={mine('0 leaves a crisp line. Higher rounds it over without lowering it.')}><Len id="rv-rd" units={u} value={raw.round} min={0} max={10} onChange={(v) => setRidge({ ...raw, round: v })} /></Row>
                          <Tip>The volute is a ridge shaped like a U across the back. The bottom of the U is its high spot, and the arms run out into the sides of the headstock. On the heel side the neck’s back climbs to it as a ramp; on the headstock side it falls away as a hollow. In the 3D view, drag the points, the arrows (height), and the two dashed lines (where the ramp begins and the hollow ends). The starting sizes have no source: set them by eye, or measure a neck you like.</Tip>
                        </>
                      );
                    })()}
                    {hd.on && !drawn && !ridged && hd.voluteStyle !== 'tongue' && <Row label="Volute height" htmlFor="hs-vh" basis={mine('How far the volute stands out from the back, on the centerline under the nut. 0 leaves it off.')}><Len id="hs-vh" units={u} value={hd.voluteHeight} min={0} max={15} onChange={(v) => setHead({ voluteHeight: v })} /></Row>}
                    {hd.on && !drawn && !ridged && hd.voluteStyle !== 'tongue' && hd.voluteHeight > 0 && <Row label="Volute length toward the heel" htmlFor="hs-vl" basis={mine('How far the volute reaches from the nut down the neck. Longer is a shallower slope for the hand.')}><Len id="hs-vl" units={u} value={hd.voluteLength} min={5} max={120} onChange={(v) => setHead({ voluteLength: v })} /></Row>}
                    {hd.on && !drawn && !ridged && hd.voluteStyle !== 'tongue' && hd.voluteHeight > 0 && <Row label="Volute length toward the headstock" htmlFor="hs-va" basis={mine('How far the volute reaches from the nut onto the headstock. Shorter is a steeper slope on that side.')}><Len id="hs-va" units={u} value={hd.voluteAhead} min={5} max={120} onChange={(v) => setHead({ voluteAhead: v })} /></Row>}
                    {hd.on && !ridged && hd.voluteStyle !== 'tongue' && (drawn || hd.voluteHeight > 0) && <Row label="Volute width" htmlFor="hs-vw" basis={mine('The share of the neck’s width over which the volute still stands at least half its height. Higher is a broader, flatter cradle for the web of the thumb; lower is a narrower swell on the crown.')}><Num id="hs-vw" value={Math.round((hd.voluteWidth || 0.8) * 100)} min={55} max={92} step={1} suffix="%" onChange={(v) => setHead({ voluteWidth: v / 100 })} /></Row>}
                    {hd.on && !drawn && hd.voluteStyle === 'tongue' && <Row label="Tongue stands out by" htmlFor="hs-vh" basis={mine('How far the flat of the tongue stands out from the crown of the neck’s back, behind the nut. 0 makes it level with the crown.')}><Len id="hs-vh" units={u} value={hd.voluteHeight} min={0} max={15} onChange={(v) => setHead({ voluteHeight: v })} /></Row>}
                    {hd.on && !drawn && !outlined && hd.voluteStyle === 'tongue' && <Row label="Tongue tip behind the nut" htmlFor="hs-vl" basis={mine('How far down the back of the neck the tip of the tongue reaches, measured from the nut.')}><Len id="hs-vl" units={u} value={hd.voluteLength} min={5} max={120} onChange={(v) => setHead({ voluteLength: v })} /></Row>}
                    {hd.on && !outlined && hd.voluteStyle === 'tongue' && <Row label="Tongue tip"><Seg value={hd.tongueTip === 'point' ? 'point' : 'round'} onChange={(v) => setHead({ tongueTip: v })} options={[{ value: 'round', label: 'Round' }, { value: 'point', label: 'Pointed' }]} /></Row>}
                    {hd.on && hd.voluteStyle === 'tongue' && <Row label="Cove width" htmlFor="hs-cv" basis={mine('The width of the hollow that runs from the tongue’s edge out into the neck’s round back.')}><Len id="hs-cv" units={u} value={hd.tongueCove} min={2} max={25} onChange={(v) => setHead({ tongueCove: v })} /></Row>}
                    {hd.on && shape && !drawn && !ridged && <div className="addrow"><button className="btn small" onClick={() => { setHead({ side: { on: true, points: makeSideLine(shape) } }); setSel({ kind: 'side' }); }}>Draw the side view of the back</button></div>}
                    {hd.on && shape && drawn && <div className="addrow"><button className="btn small" onClick={() => setSel({ kind: 'side' })}>Reshape the side view</button><button className="btn small" onClick={() => { setHead({ side: { ...hd.side, on: false } }); setSel(null); }}>Back to the numbers</button></div>}
                    {hd.on && shape && shape.tongue && !outlined && <div className="addrow"><button className="btn small" onClick={() => { setHead({ tongueLine: { on: true, points: makeTongueLine(shape) } }); setSel({ kind: 'tongue' }); }}>Draw the tongue’s outline</button></div>}
                    {hd.on && shape && shape.tongue && outlined && <div className="addrow"><button className="btn small" onClick={() => setSel({ kind: 'tongue' })}>Reshape the tongue’s outline</button><button className="btn small" onClick={() => { setHead({ tongueLine: { ...hd.tongueLine, on: false } }); setSel(null); }}>Outline back to the numbers</button></div>}
                    {hd.on && outlined && <p className="note">The tongue’s outline is drawn, in place of the numbers.</p>}
                    {hd.on && outlined && <Tip>Its first point is the tip: left smooth it is round, made a corner it is pointed. The other points give half the tongue’s width at each place; the two edges mirror each other. Past the last point the tongue widens with the headstock to its full width before the transition ends. The tip’s position and shape above are not used while it is drawn.</Tip>}
                    {hd.on && drawn && <p className="note">The side view of the back is drawn, in place of the numbers.</p>}
                    {hd.on && drawn && <Tip>The line you drew gives how far the back stands out from its plain line along the centerline, from where it leaves that line behind the nut to where it rejoins it on the headstock. {hd.voluteStyle === 'tongue' ? 'For a tongue it is the height of the tongue’s flat, and its first point is the tongue’s tip.' : 'Away from the centerline it falls off to nothing at the edges of the neck, as the volute does. Make its highest point a corner for a peak; Smooth and Peaked no longer differ.'} The volute’s height and lengths above are not used while it is drawn. The line starts close to the shape the numbers gave, not exactly on it.</Tip>}
                    {hd.on && !drawn && !ridged && hd.voluteStyle !== 'tongue' && <Tip>The volute is a broad swell across the back, highest under the nut, where the web between thumb and first finger sits. The shoulders of the neck fill out with it, and its foot toward the heel is a wide U. It dies away to nothing at the edges of the neck and toward the headstock, and each of those two sides has its own length. Smooth is rounded over the top. Peaked comes to a ridge. The volute cannot reach past the end of the transition: a longer one is shortened to fit.</Tip>}
                    {hd.on && hd.voluteStyle === 'tongue' && <Tip>The tongue is the flat back of the headstock carried down the back of the neck to a tip, with a crisp edge. {outlined ? 'Its outline is the one you drew; past its last point' : 'At the nut it is four fifths of the nut’s width; past the nut'} it widens with the headstock to its full width before the transition ends, so the whole back of the headstock is one flat. Outside its edge the surface drops back to the neck’s round back through a cove: upright at the tongue’s edge, running out level into the neck. </Tip>}
        </Group>}
        {hd.on && <CurvesPanel design={design} g={g} sel={sel} setSel={setSel} change={change} home="head" />}
      </>
    ),
    bridge: () => (
      <>
        <Group id="bridge-main" title="Bridge" defaultOpen>
        <Row label="Model" wide htmlFor="bridge-type" basis={<Basis kind={bdef.basis} text={bdef.holeNote || bdef.note} src={bdef.src} />}>
          <select id="bridge-type" value={design.bridge.type} onChange={(e) => change((d) => ({ ...d, bridge: makeBridge(e.target.value) }))}>
            <option value="none">{BRIDGES.none.label}</option>
            {BRIDGE_FAMILIES.map(([name, keys]) => <optgroup key={name} label={name}>{keys.map((k) => <option key={k} value={k}>{BRIDGES[k].label}</option>)}</optgroup>)}
          </select>
        </Row>
        <Tip>{bdef.note}</Tip>
        {Object.keys(bdef.params || {}).map((k) => (
          <Row key={k} label={bdef.paramLabels[k]} htmlFor={`br-${k}`} basis={<Basis kind={bdef.paramBasis[k]} text={bdef.placementNote} src={bdef.src} />}>
            <Len id={`br-${k}`} units={u} value={design.bridge.params[k]} min={-50} max={200} onChange={(v) => change((d) => ({ ...d, bridge: { ...d.bridge, params: { ...d.bridge.params, [k]: v } } }))} />
          </Row>
        ))}
        {bdef.placementNote && <Tip>{bdef.placementNote}</Tip>}
        </Group>
        {(() => {
          const groups = [...new Set(g.holes.map((h) => h.depthGroup).filter(Boolean))];
          if (!groups.length) return null;
          const depths = design.bridge.depths || {};
          const setDepth = (k, v) => change((d) => {
            const next = { ...(d.bridge.depths || {}) };
            if (v > 0) next[k] = v; else delete next[k];
            return { ...d, bridge: { ...d.bridge, depths: next } };
          });
          return (
            <Group id="bridge-depths" title="Hole depths" hint={groups.some((k) => !(depths[k] > 0)) ? 'not entered' : ''}>
              {groups.map((k) => (
                <Row key={k} label={`${HOLE_DEPTH_GROUPS[k]}: depth`} htmlFor={`hd-${k}`}>
                  <Len id={`hd-${k}`} units={u} value={depths[k] || 0} min={0} max={design.body.thickness} onChange={(v) => setDepth(k, v)} />
                </Row>
              ))}
              <Tip>Hole depths depend on the hardware you bought, so none is filled in. Measure your part and enter the depth. While a depth is 0 the hole is marked but not drilled in the 3D model, and its CNC layer says “depth to suit”.</Tip>
            </Group>
          );
        })()}
        <Group id="bridge-strings" title="String spacing and compensation">
        <Row label="Treble compensation" htmlFor="comp-t" basis={<Basis kind="assumed" text="How far behind the scale line the high-E saddle ends up. 0.030 in is the Fretboard Designer’s starting value; real intonation depends on strings and action." src="fretboardDesigner" />}>
          <Len id="comp-t" units={u} value={design.compensation.treble} min={0} max={15} onChange={(v) => (live ? setBoardLength('compTreble', v) : set('compensation', { treble: v }))} />
        </Row>
        <Row label="Bass compensation" htmlFor="comp-b" basis={<Basis kind="assumed" text="How far behind the scale line the low-E saddle ends up. 0.090 in is the Fretboard Designer’s starting value." src="fretboardDesigner" />}>
          <Len id="comp-b" units={u} value={design.compensation.bass} min={0} max={15} onChange={(v) => (live ? setBoardLength('compBass', v) : set('compensation', { bass: v }))} />
        </Row>
        <Row label="Outer strings at the nut" htmlFor="nutspread" basis={<Basis kind="assumed" text="Distance between the two outer strings at the nut. 1.375 in is the Fretboard Designer’s default for a 1.650 in nut." src="fretboardDesigner" />}>
          <Len id="nutspread" units={u} value={design.strings.nutSpread} min={20} max={70} onChange={(v) => (live ? setBoardLength('nutSpread', v) : set('strings', { nutSpread: v }))} />
        </Row>
          <Facts items={[['Outer strings at the saddles', fmtWithUnit(g.saddleSpread, u)]]} />
        </Group>
        {(() => {
          const fit = g.fit;
          if (!fit) return null;
          const st = design.setup || {}, r = saddleRange(design), L = (mm) => <b className="mono">{fmtWithUnit(mm, u)}</b>;
          const src = <Basis kind={SADDLE_BASIS[0]} text={r && r.own ? 'Your own height. Measure it on the bridge.' : `A starting height for a ${r ? r.row : ''} bridge, from the Black Chapel Neck Angle Calculator, not from this bridge’s maker. Measure the top of a saddle above the body on your bridge.`} src={r && r.own ? undefined : SADDLE_BASIS[1]} />;
          const setHeight = (k, v) => change((d) => ({ ...d, bridge: { ...d.bridge, heights: { ...(d.bridge.heights || {}), [k]: v } } }));
          return (
            <Group id="bridge-height" title="String and saddle height">
              {Object.entries(SETUP_LABELS).map(([k, [label, text]]) => (
                <Row key={k} label={label} htmlFor={`su-${k}`} basis={<Basis kind={SETUP_BASIS[0]} text={text} src={SETUP_BASIS[1]} />}>
                  <Len id={`su-${k}`} units={u} value={fit.setup[k]} min={k === 'action12' ? 0.2 : 0} max={k === 'action12' ? 8 : 4} onChange={(v) => change((d) => ({ ...d, setup: { ...(d.setup || st), [k]: v } }))} />
                </Row>
              ))}
              {r && <>
                <Row label="Bridge: lowest saddle height" htmlFor="sh-min" basis={src}><Len id="sh-min" units={u} value={r.min} min={0.5} max={60} onChange={(v) => setHeight('min', v)} /></Row>
                <Row label="Bridge: highest saddle height" htmlFor="sh-max" basis={src}><Len id="sh-max" units={u} value={r.max} min={0.6} max={80} onChange={(v) => setHeight('max', v)} /></Row>
                <Row label="Bridge: height to aim for" htmlFor="sh-target" basis={src}><Len id="sh-target" units={u} value={r.target} min={0.5} max={80} onChange={(v) => setHeight('target', v)} /></Row>
              </>}
              <p className="note" data-k="fit-note">
                With the pocket flat, the tops of the frets are {L(fit.fretTop)} above the body where the neck enters it{fit.fretless ? ' (fretless: the fretboard itself)' : ''}, so the tops of the saddles must sit {L(fit.saddle)} above the body.
                {' '}{!r ? 'Choose a bridge to see whether it reaches.' : fit.status === 'ok' ? 'This bridge reaches that with room both ways.' : fit.status === 'near' ? `That is near this bridge’s ${fit.side === 'low' ? 'lowest' : 'highest'} setting: see the build checks.` : `This bridge cannot be set that ${fit.side === 'low' ? 'low' : 'high'}: see the build checks for what to change.`}
              </p>
              <Tip>Saddle heights are measured from the body’s top to the top of a saddle. This is the Black Chapel Neck Angle Calculator’s math, worked on this guitar. The pocket is flat here: an angled pocket is not built yet.</Tip>
            </Group>
          );
        })()}
      </>
    ),
    pickups: () => (
      <>
        <Group id="pickups-list" title="Pickups" fixed action={<AddMenu>
          {PICKUP_FAMILIES.map(([name, keys]) => <MenuGroup key={name} label={name}>{keys.map((t) => (
            <button key={t} role="menuitem" data-add={t} onClick={() => { const p = makePickup(t); change((d) => ({ ...d, pickups: [...d.pickups, p] })); setSel({ kind: 'pickup', id: p.id }); }}>{PICKUPS[t].label.replace(' pickup', '')}</button>
          ))}</MenuGroup>)}
          </AddMenu>}>
        {design.pickups.map((p) => {
          const def = PICKUPS[p.type], on = sel && sel.id === p.id;
          return (
            <div className={'card' + (on ? ' sel' : '')} key={p.id}>
              <div className="head" onClick={() => setSel(on ? null : { kind: 'pickup', id: p.id })}>
                <span className="t">{def.label}</span><span className="s">{fmtLen(p.y, u)}</span>
                <button className="x" aria-label={`Remove ${def.label}`} onClick={(e) => { e.stopPropagation(); delItem('pickups', p.id); }}>×</button>
              </div>
              {on && (
                <TipArea className="body">
                  <Row label="Type" wide basis={<Basis kind={def.basis} text={def.bodyNote} src={def.src} />}><select value={p.type} aria-label="Pickup type" onChange={(e) => setItem('pickups', p.id, { type: e.target.value, depth: PICKUPS[e.target.value].depth })}>{PICKUP_FAMILIES.map(([name, keys]) => <optgroup key={name} label={name}>{keys.map((k) => <option key={k} value={k}>{PICKUPS[k].label}</option>)}</optgroup>)}</select></Row>
                  <Row label="Center, from scale line" htmlFor={`pu-y-${p.id}`}><Len id={`pu-y-${p.id}`} units={u} value={p.y} min={-50} max={400} onChange={(v) => setItem('pickups', p.id, { y: v })} /></Row>
                  <Row label="Off centerline" htmlFor={`pu-x-${p.id}`}><Len id={`pu-x-${p.id}`} units={u} value={p.x} min={-150} max={150} onChange={(v) => setItem('pickups', p.id, { x: v })} /></Row>
                  {!def.fixedAngle && <Row label="Slant"><Num value={p.angle * DEG} step={1} digits={1} suffix="°" min={-45} max={45} onChange={(v) => setItem('pickups', p.id, { angle: v / DEG })} /></Row>}
                  {def.hasFlip && <Row label=""><Check checked={p.flip} onChange={(v) => setItem('pickups', p.id, { flip: v })}>{def.flipLabel || 'Wiring tab toward the neck'}</Check></Row>}
                  {def.isCustom && <>
                    <Row label="Cavity length"><Len units={u} value={p.len} min={5} max={200} onChange={(v) => setItem('pickups', p.id, { len: v })} /></Row>
                    <Row label="Cavity width"><Len units={u} value={p.wid} min={5} max={120} onChange={(v) => setItem('pickups', p.id, { wid: v })} /></Row>
                    <Row label="Corner radius"><Len units={u} value={p.rad} min={0} max={60} onChange={(v) => setItem('pickups', p.id, { rad: v })} /></Row>
                  </>}
                  <Row label="Cavity depth" htmlFor={`pu-d-${p.id}`} basis={<Basis kind={def.isCustom ? 'assumed' : 'published'} text={def.depthNote} src={def.bass ? 'warmothBassRouts' : 'warmothPickupRouts'} />}><Len id={`pu-d-${p.id}`} units={u} value={p.depth} min={1} max={60} onChange={(v) => setItem('pickups', p.id, { depth: v })} /></Row>
                  {def.pieces && <Row label="Leg pockets, extra depth" basis={<Basis kind="assumed" text="Warmoth cuts the leg pockets deeper than the main cavity for the height screws and springs, but does not publish a depth. Measure your pickup: Fralin humbuckers are 23 mm from cover top to the bottom of the legs." src={['warmothPickupRouts', 'fralin']} />}><Len units={u} value={p.legExtra} min={0} max={30} onChange={(v) => setItem('pickups', p.id, { legExtra: v })} /></Row>}
                  {def.bass && <p className="note">This app has no bass strings, neck or bridge yet: only the pickup and its rout are right for a bass.</p>}
                  <Tip>{def.routeNote}</Tip>
                </TipArea>
              )}
            </div>
          );
        })}
          {!design.pickups.length && <p className="note">No pickups yet. Press Add.</p>}
          <Tip>Drag a pickup on the drawing to move it along the strings. Hold Alt to move it sideways.</Tip>
        </Group>
      </>
    ),
    controls: () => (
      <>
        <ControlsPanel design={design} g={g} sel={sel} setSel={setSel} change={change} onImportPlate={onImportPlate} />
      </>
    ),
    body: () => (
      <>
        {(() => {
          const bd = design.body.binding, topOn = design.body.roundTopOn !== false, backOn = design.body.roundBackOn !== false;
          const setB = (patch) => set('body', { binding: { ...bd, ...patch } });
          const size = <Basis kind="assumed" text="A starting size only. Binding strip comes in many sizes: measure the strip you have. Its thickness is the channel’s width and its height is the channel’s depth." />;
          return (
            <>
              <Group id="cont-edges" title="Edges" fixed>
              <Row label=""><Check checked={topOn} onChange={(v) => set('body', { roundTopOn: v })}>Round over the top edge</Check></Row>
              {topOn && <Row label="Top roundover radius" htmlFor="b-rt"><Len id="b-rt" units={u} value={design.body.roundTop} min={0} max={25} onChange={(v) => set('body', { roundTop: v })} /></Row>}
              {topOn && bd.on && <p className="note">Left out while the binding channel is on: the channel takes the top edge.</p>}
              <Row label=""><Check checked={backOn} onChange={(v) => set('body', { roundBackOn: v })}>Round over the back edge</Check></Row>
              {backOn && <Row label="Back roundover radius" htmlFor="b-rb"><Len id="b-rb" units={u} value={design.body.roundBack} min={0} max={25} onChange={(v) => set('body', { roundBack: v })} /></Row>}
                {!topOn && !backOn && <p className="note">Both edges are left square.</p>}
              </Group>
              <Group id="cont-binding" title="Binding channel around the top edge" check={{ checked: bd.on, onChange: (v) => setB({ on: v }) }}>

              {bd.on && <Row label="Channel width" htmlFor="bind-w" basis={size}><Len id="bind-w" units={u} value={bd.width} min={0.5} max={10} onChange={(v) => setB({ width: v })} /></Row>}
              {bd.on && <Row label="Channel depth" htmlFor="bind-d" basis={size}><Len id="bind-d" units={u} value={bd.depth} min={0.5} max={design.body.thickness - 3} onChange={(v) => setB({ depth: v })} /></Row>}
              {bd.on && <Row label="Shown as" wide htmlFor="bind-m"><select id="bind-m" value={bd.material || 'cream'} onChange={(e) => setB({ material: e.target.value })}>{BINDING_MATERIALS.map(([k, t]) => <option key={k} value={k}>{t}</option>)}</select></Row>}
              <Tip>A square ledge all the way around the top, set in from the body outline by its width. The binding is drawn in it on the drawing and in the 3D picture. The files (3D model, CNC vectors) have the channel only.</Tip>
              {bd.on && <p className="note">Not on the routing templates.</p>}
              </Group>
              {(() => {
                const eb = design.body.edgeBevel, made = g.bevelEdge;
                const setE = (patch) => set('body', { edgeBevel: { ...eb, ...patch } });
                const start = <Basis kind="assumed" text="A starting size only. This bevel is shaped by eye: set these to what you want to carve." />;
                const strip = <Basis kind="assumed" text="A starting size only. Purfling strip comes in many sizes: measure the strip you have." />;
                const narrow = made ? made.handles.filter((h) => h.width < h.asked - 0.05).length : 0;
                const shallow = made ? made.handles.filter((h) => h.depth < h.askedDepth - 0.05).length : 0;
                // the point of the inner line that is picked on the drawing
                const picked = !!(sel && sel.of === 'bevel' && made), line = picked ? eb.line || drawnLine(design, made) : null, j = line && sel.kind === 'node' && sel.i < line.nodes.length ? sel.i : -1, node = j >= 0 ? line.nodes[j] : null;
                const setNode = (fn) => change((d) => { const e = d.body.edgeBevel, l = e.line || line; return { ...d, body: { ...d.body, edgeBevel: { ...e, line: { ...l, nodes: l.nodes.map((q, k) => (k === j ? fn(q) : q)) } } } }; });
                const edgeAt = node ? distToPoly(node, g.outline) : null, off = node ? (node.seat ? 0 : edgeAt.d) : 0;
                // a width typed for a point moves it straight in from the nearest place on the body's edge
                const setOff = (v) => setNode((q) => { const { seat, ...rest } = q, at = distToPoly(q, g.outline); let nx = q.x - at.x, ny = q.y - at.y, l = Math.hypot(nx, ny); if (l < 0.2) { const a = g.outline[at.i], b = g.outline[(at.i + 1) % g.outline.length], m = Math.hypot(b.x - a.x, b.y - a.y) || 1; nx = -(b.y - a.y) / m; ny = (b.x - a.x) / m; l = 1; if (!pointInPoly({ x: at.x + nx, y: at.y + ny }, g.outline)) { nx = -nx; ny = -ny; } } const mid = line.symmetric && (j === 0 || j === line.nodes.length - 1); return v < 0.05 ? { ...rest, x: at.x, y: at.y, seat: true } : { ...rest, x: mid ? 0 : at.x + (nx / l) * v, y: at.y + (ny / l) * v }; });
                const varied = !!eb.line || design.outline.nodes.some((q) => q.bw !== undefined || q.bd !== undefined), clear = (q) => { const { bw, bd: depthHere, ...rest } = q; return rest; };
                return (
                  <Group id="cont-bevel" title="Bevel around the top edge" check={{ checked: eb.on, onChange: (v) => { setE({ on: v }); setSel(v ? { kind: 'outline', of: 'bevel' } : null); } }}>
                <Tip>A bevel carved around the top, from an inner line down to the body’s edge. You can reshape that line like any outline.</Tip>
                    {eb.on && !eb.line && <Row label="Width" htmlFor="eb-width" basis={start}><Len id="eb-width" units={u} value={eb.width} min={0} max={150} onChange={(v) => setE({ width: v })} /></Row>}
                    {eb.on && <Row label="Depth at the body edge" htmlFor="eb-drop" basis={start}><Len id="eb-drop" units={u} value={eb.drop} min={0} max={design.body.thickness - 3} onChange={(v) => setE({ drop: v })} /></Row>}
                    {eb.on && <Row label="How far the bevel is rolled" htmlFor="eb-roll"><Num id="eb-roll" value={Math.round((eb.roll || 0) * 100)} min={0} max={100} step={5} suffix="%" onChange={(v) => setE({ roll: v / 100 })} /></Row>}
                    {eb.on && <div className="addrow"><button className={'btn small' + (picked ? ' on' : '')} data-k="bevel-line" onClick={() => setSel(picked ? null : { kind: 'outline', of: 'bevel' })}>{picked ? 'Done with the inner line' : 'Reshape the inner line'}</button>{varied && <button className="btn small" onClick={() => { change((d) => ({ ...d, outline: { ...d.outline, nodes: d.outline.nodes.map(clear) }, body: { ...d.body, edgeBevel: { ...d.body.edgeBevel, line: null } } })); setSel({ kind: 'outline', of: 'bevel' }); }}>One width all the way around</button>}</div>}
                    {node && (
                      <div className="card sel" data-k="eb-point">
                        <Row label="This point: in from the edge" htmlFor="eb-pt-w"><Len id="eb-pt-w" units={u} value={off} min={0} max={200} onChange={setOff} /></Row>
                        <Row label="This point: depth at the edge" htmlFor="eb-pt-d"><Len id="eb-pt-d" units={u} value={node.bd !== undefined ? node.bd : eb.drop} min={0} max={design.body.thickness - 3} onChange={(v) => setNode((q) => ({ ...q, bd: v }))} /></Row>
                        {node.bd !== undefined && <div className="addrow"><button className="btn small" onClick={() => setNode(clear)}>Use the general depth here</button></div>}
                      </div>
                    )}
                    {eb.on && <Tip>Click the brown line on the drawing and it takes points and handles like the body’s outline: drag them, double-click the line to add a point, make a point Smooth or a Corner, or delete it. Points settle onto drafting curves too. Each point can have its own depth at the body’s edge, blended smoothly to the next.</Tip>}
                    {eb.on && <Tip><b>To make the bevel taper to nothing</b>, drag a point onto the body’s edge: it stays there, and between two such neighbors there is no bevel at all. Once you have reshaped the line it stays where you put it when the body’s outline changes. <b>Rolled 0%</b> the bevel is flat. <b>100%</b> it is a smooth curve that leaves the top almost level (at a tenth of the flat bevel’s slope, so there is the faintest crease) and steepens toward the edge.</Tip>}
                    {eb.on && made && made.lost && <p className="note" style={{ color: 'var(--torch)' }}>The line you drew folds back on itself, so it cannot be used: the bevel shown is the even one. Undo, or move the points back into order.</p>}
                    {eb.on && narrow > 0 && <p className="note">At {narrow} {narrow === 1 ? 'point' : 'points'} the bevel is held narrower than asked, because the body has no room for more there (a horn tip, a corner or a tight curve).</p>}
                    {eb.on && shallow > 0 && <p className="note">At {shallow} {shallow === 1 ? 'point' : 'points'} the depth is held to three times the width there, so the bevel is never steeper than that.</p>}
                    {eb.on && made && made.crosses && <p className="note" style={{ color: 'var(--torch)' }}>The inner line crosses itself. Make the bevel narrower where the outline turns tightly; it cannot be cut as drawn.</p>}
                    {eb.on && <Row label=""><Check checked={!!eb.purfling} onChange={(v) => setE({ purfling: v })}>Purfling channel along the inner line</Check></Row>}
                    {eb.on && eb.purfling && <Row label="Purfling width" htmlFor="pf-w" basis={strip}><Len id="pf-w" units={u} value={eb.purflingWidth} min={0.3} max={10} onChange={(v) => setE({ purflingWidth: v })} /></Row>}
                    {eb.on && eb.purfling && <Row label="Purfling depth" htmlFor="pf-d" basis={strip}><Len id="pf-d" units={u} value={eb.purflingDepth} min={0.3} max={design.body.thickness - 3} onChange={(v) => setE({ purflingDepth: v })} /></Row>}
                    {eb.on && eb.purfling && <Tip>A narrow groove in the top, between the bevel’s inner line and the dashed line just inside it. It follows the inner line all the way around, including along the body edge where the bevel has tapered to nothing. It is in the 3D view and the CNC vectors, to cut as a 2D channel.</Tip>}
                    {eb.on && eb.purfling && <p className="note">The purfling channel is not in the saved 3D model.</p>}
                    {eb.on && <Tip>Where the bevel is cut, it takes the top edge; where it has tapered to nothing, the top roundover is still there. The binding channel is left out while this bevel is on. The bevel is in the 3D view, the 3D model and the CNC vectors. It is not on the routing templates.</Tip>}
                  </Group>
                );
              })()}
            </>
          );
        })()}
        {(() => {
          const setC = (key, patch) => change((d) => ({ ...d, contours: { ...d.contours, [key]: { ...d.contours[key], ...patch } } }));
          const a = design.contours.arm, b = design.contours.belly;
          const start = <Basis kind="assumed" text="A starting size. Body contours are shaped by eye and by feel: set this to what you want to carve." />;
          return (
            <>
              <Group id="cont-arm" title="Arm bevel on the top" check={{ checked: a.on, onChange: (v) => setC('arm', { on: v }) }}>
                <Tip>The slanted cut where the forearm rests.</Tip>
              {a.on && <Row label="Depth at the body edge" htmlFor="arm-drop" basis={start}><Len id="arm-drop" units={u} value={a.drop} min={1} max={design.body.thickness - 3} onChange={(v) => setC('arm', { drop: v })} /></Row>}
              {a.on && (() => {
                const made = bevelPlane(a, g.outline, g.centroid, design.body.thickness - 3);
                const rollNow = made ? Math.round(made.roll * 100) : 0;
                return (
                  <>
                    <Row label="How far the cut is rolled" htmlFor="arm-roll"><Num id="arm-roll" value={rollNow} min={0} max={100} step={5} suffix="%" onChange={(v) => setC('arm', { roll: v / 100 })} /></Row>
                    {rollNow < 100 && <Row label="Blend where it meets the top" htmlFor="arm-blend"><Len id="arm-blend" units={u} value={a.blend || 0} min={0} max={2000} onChange={(v) => setC('arm', { blend: v })} /></Row>}
                    <Row label=""><Check checked={!!a.bounded} onChange={(v) => setC('arm', { bounded: v })}>Keep the cut between the two squares</Check></Row>
                    {a.bounded && <Row label="Run-out at each end" htmlFor="arm-fade"><Len id="arm-fade" units={u} value={a.fade || 0} min={0} max={500} onChange={(v) => setC('arm', { fade: v })} /></Row>}
                    <Tip>The shape a wide flat sander leaves when the body is held against it and rolled: straight along the dashed line, curved across it. The line runs through the two blue squares{a.bounded ? ', and the cut stops at them' : ' and on across the body'}. Drag the squares to place it.</Tip>
                    <Tip><b>Rolled 100%</b> the cut leaves the top with no crease. <b>0%</b> is a flat cut with a crease{rollNow < 100 ? <>, which <b>Blend</b> rounds to a radius{made && (a.blend || 0) > made.blend + 1e-6 ? <> (held to {fmtWithUnit(made.blend, u)} here, the most that fits)</> : null}</> : null}.{a.bounded ? <> <b>Run-out</b> is the length at each end over which the cut rises and fades to nothing; at 0 it stops square{made && (a.fade || 0) > made.fade + 1e-6 ? <> (held to {fmtWithUnit(made.fade, u)}, half the line)</> : null}.</> : null}</Tip>
                  </>
                );
              })()}
              </Group>
              <Group id="cont-belly" title="Belly cut on the back" check={{ checked: b.on, onChange: (v) => setC('belly', { on: v }) }}>
                <Tip>The hollow in the back, where the body sits against your ribs.</Tip>
              {b.on && <Row label="Depth at its center" htmlFor="belly-drop" basis={start}><Len id="belly-drop" units={u} value={b.drop} min={1} max={design.body.thickness - 3} onChange={(v) => setC('belly', { drop: v })} /></Row>}
              {b.on && <Row label="Length" htmlFor="belly-len" basis={start}><Len id="belly-len" units={u} value={b.len} min={20} max={500} onChange={(v) => setC('belly', { len: v })} /></Row>}
              {b.on && <Row label="Reach into the body" htmlFor="belly-reach" basis={start}><Len id="belly-reach" units={u} value={b.reach} min={5} max={300} onChange={(v) => setC('belly', { reach: v })} /></Row>}
              {b.on && <Row label="Turned from the centerline" htmlFor="belly-angle"><Num id="belly-angle" value={Math.round(((b.angle || 0) * 180) / Math.PI * 10) / 10} min={-90} max={90} step={1} digits={1} suffix="°" onChange={(v) => setC('belly', { angle: (v * Math.PI) / 180 })} /></Row>}
              {b.on && <Row label="Blend at the rim" htmlFor="belly-blend" basis={<Basis kind="assumed" text="A starting size for the short smooth transition where the cut meets the back. Set it to what you want to carve." />}><Len id="belly-blend" units={u} value={b.blend || 0} min={0} max={2000} onChange={(v) => setC('belly', { blend: v })} /></Row>}
              {b.on && (() => {
                const made = bellyDish(b, design.body.thickness - 3);
                return <Tip>A wide, short cone taken out of the back: deepest at the middle blue square and rising in a straight slope to its rim. Put the middle square on the body edge. Drag the square at the end of the cut to lengthen it, or to turn it; its length starts parallel to the centerline. Drag the square at its side to widen it. <b>Blend</b> is the radius of the short smooth transition where the cone meets the back{made && (b.blend || 0) > made.blend + 1e-6 ? <>; it is held to {fmtWithUnit(made.blend, u)} here, the most this cut takes</> : null}.{made && made.blend > 0 ? ' The 3D view shows the blended rim closely but not exactly; the saved 3D model rolls the true radius.' : ''}</Tip>;
              })()}
              </Group>
              {(a.on || b.on) && <p className="note pad">Contours are carved by hand. The templates carry the guide lines and the depths to work to.</p>}
            </>
          );
        })()}
        {weight && <div className="pad">{weight}</div>}
      </>
    ),
    routing: () => (
      <>
        <Group id="out-files" title="Files" fixed>
          <button className={'btn block' + (tab === 'templates' ? ' on' : ' primary')} data-k="go-templates" onClick={() => go('templates')}>Routing templates</button>
          <button className="btn block" data-k="open-cnc" onClick={onSaveCnc}>Files for CNC and 3D models…</button>
          <Tip>Routing templates are true-size patterns to cut and rout along: save them from the bar under the preview. The CNC files are 2D vectors for pockets and holes, and 3D models of the body and neck.</Tip>
        </Group>
        {live && <Group id="out-board" title="Fretboard" fixed>
          <button className="btn block" data-k="out-board" onClick={fretboard.files}>Fretboard files…</button>
          <Tip>The fretboard’s drawing, 3D model, fret table and Vectric build file, the same ones the Fretboard Designer saves.</Tip>
        </Group>}
        <Group id="out-bits" title="Router bits" defaultOpen>
        {toolRows('outline', 'Body outline')}
        {toolRows('cavity', 'Cavities and neck pocket')}
        </Group>
        <Group id="out-pocket" title="Neck pocket template">
        <Row label="Made as" wide>
          <Seg wide label="Neck pocket template" value={tool.pocketSheet === 'own' ? 'own' : 'top'} onChange={(v) => change((d) => ({ ...d, tooling: { ...d.tooling, pocketSheet: v } }))}
            options={[{ value: 'top', label: 'Notch in the top template' }, { value: 'own', label: 'Its own template' }]} />
        </Row>
        <Tip>{tool.pocketSheet === 'own'
          ? 'The pocket gets a separate template with a closed opening that runs past the body edge, so the router stays supported as the bit leaves the pocket. The top template keeps the full body outline. Sized like the Black Chapel J-style neck pocket template.'
          : 'The pocket is a notch in the edge of the top template, as on the Black Chapel T-style master. When you trim the body outline, stop at each side of the notch: following it would cut the pocket right through the body.'}</Tip>
        </Group>
        <Group id="out-pins" title="Alignment pin holes" check={{ checked: (tool.regHoles || []).length > 0, onChange: (v) => change((d) => ({ ...d, tooling: { ...d.tooling, regHoles: v ? defaultRegHoles(d, g) : [] } })) }}>
                <Tip>Pins through the templates into the wood, so every template goes back in the same place.</Tip>
        {(tool.regHoles || []).length > 0 && <>
          <Row label="Pin diameter" basis={<Basis kind="shop" text="The Black Chapel templates use 1/4 in pins on the centerline, placed where hardware or a pickguard hides the holes." src="shop" />}><Len units={u} value={tool.regPin} min={1} max={15} onChange={(v) => change((d) => ({ ...d, tooling: { ...d.tooling, regPin: v } }))} /></Row>
          {tab !== 'design' && <button className="btn small" onClick={() => go('design')}>Place them on the drawing</button>}
          <Tip>Drag the two blue crosshairs to spots that hardware, a pickguard or the fretboard will cover. The same holes are cut in every template, so each one needs solid template around it.</Tip>
        </>}
        </Group>
        <Group id="out-more" title="Kerf and wall thickness">
        <Row label="Laser kerf" htmlFor="kerf" basis={<Basis kind="assumed" text="The width of material your laser burns away. Leave at 0 to cut on the line, or enter your measured kerf and the template grows by half of it on the outside and shrinks by half on openings and holes." />}><Len id="kerf" units={u} value={tool.kerf} min={0} max={2} onChange={(v) => change((d) => ({ ...d, tooling: { ...d.tooling, kerf: v } }))} /></Row>
        <Row label="Minimum wall to flag" htmlFor="minwall" basis={<Basis kind="assumed" text="Checks warn when less wood than this is left beside or under a cavity. It is your call, not a standard." />}><Len id="minwall" units={u} value={tool.minWall} min={0} max={40} onChange={(v) => change((d) => ({ ...d, tooling: { ...d.tooling, minWall: v } }))} /></Row>
        </Group>
      </>
    ),
  };

  return stages[step] ? stages[step]() : null;
}