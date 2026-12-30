import HollowPanel from './HollowPanel.jsx';
import { drawnLine } from '../model/bevelline.js';
import { bbox, distToPoly, pointInPoly } from '../core/poly.js';
import { BINDING_MATERIALS } from '../data/binding.js';
import React, { useMemo, useRef, useState } from 'react';
import { Group, Tip, TipArea, Facts, AddMenu, MenuGroup } from './panelkit.jsx';
import ControlsPanel from './ControlsPanel.jsx';
import { stretched } from './Canvas2D.jsx';
import BevelSections from './BevelSections.jsx';
import CurvesPanel from './CurvesPanel.jsx';
import BoardPanel from './BoardPanel.jsx';
import { changeNeck, pickNeckStandard, mmPer, changeStrings } from '../fretboard/board.js';
import { Len, Num, Seg, Check, Fade, Row, Basis } from './widgets.jsx';
import { NECK_PRESETS, NECK_FIELDS, neckStandard, GUITAR_STRINGS_MIN, GUITAR_STRINGS_MAX } from '../data/necks.js';
import { BASS_SCALES, bassNeckKey, STRINGS_MIN, STRINGS_MAX } from '../data/bass.js';
import { isBass, spacingOf, setHeadless } from '../model/bass.js';
import { isHeadless, cleanHeadless } from '../model/headless.js';
import { BRIDGES, bridgeFamilies, HOLE_DEPTH_GROUPS } from '../data/bridges.js';
import { PICKUPS, pickupFamilies, routOf, routChoices } from '../data/pickups.js';
import { WOODS, BITS, BUSHINGS, BUSHING_LABELS } from '../data/parts.js';
import { TUNER_START } from '../data/neckprofiles.js';
import { TRUSS_START, NUT_START, cleanNut } from '../model/truss.js';
import { newId, makeBridge, makePickup, neckBasis, makeNeckBack, makeHeadstock, makeSideLine, makeTongueLine, makeRidge, seatOnPocket, saddleRange } from '../model/design.js';
import { setRidgePoint, addRidgePoint, removeRidgePoint, ridgeApart, ridgePoints, ridgePointName, RIDGE_LIMITS } from './ridgeEdit.js';
import { layoutStart, tunersAligned, changeTuners, pickShape, untouchedShape } from '../model/tuners.js';
import { unmirrored } from '../model/bevelsections.js';
import { asBack, bevelKeys } from '../model/backside.js';
import HeelPanel from './HeelPanel.jsx';
import CarvePanel from './CarvePanel.jsx';
import { HEADSTOCK_SHAPES } from '../data/headstocks.js';
import { INLAY_WORDS } from '../model/fretboard.js';
import { SETUP_LABELS, SETUP_BASIS, SADDLE_BASIS } from '../data/setup.js';
import { NECK_PROFILES, NECK_PROFILE_BASIS } from '../data/neckprofiles.js';
import { NECK_HOW, PRESET_HOW, BACK_HOW, BRIDGE_HOW, BRIDGE_PARAM_HOW, PICKUP_HOW, SETUP_HOW, SADDLE_HOW } from '../data/howto.js';
import { setSymmetric } from '../core/path.js';
import { fmtWithUnit, fmtLen, unitLabel } from '../core/units.js';
import { toolOffset } from '../model/templates.js';
import { dowelsOf, isHidden, onTabs, withAddOn } from '../model/dowels.js';
import { addOnName, pickupPlace } from '../model/addons.js';
import { bevelPlane, bellyDish } from '../model/solid.js';

const DEG = 180 / Math.PI;

export default function Panels({ step, tab, go, onSaveCnc, onAspire, design, g, sel, setSel, change, edit, begin, commit, onStarter, onAddGhost, onPrintSheet, onSheetPhoto, onGuitarPhoto, onRescale, onTraceGhost, onImportFretboard, onImportPlate, onImportFhole, onLay, solid, fretboard, fade }) {
  const u = design.units;
  const fileRef = useRef(null), sheetRef = useRef(null), guitarRef = useRef(null), fbRef = useRef(null);
  // change(fn) records one undo step
  const set = (key, patch) => change((d) => ({ ...d, [key]: { ...d[key], ...patch } }));
  const setItem = (key, id, patch) => change((d) => ({ ...d, [key]: d[key].map((q) => (q.id === id ? { ...q, ...patch } : q)) }));
  const delItem = (key, id) => { change((d) => ({ ...d, [key]: d[key].filter((q) => q.id !== id) })); setSel(null); };
  const nk = design.neck, preset = neckStandard(nk.preset) || NECK_PRESETS.custom, bass = isBass(design), nStr = design.strings.count;
  const odd = bass || nStr !== 6, bassNecks = bass ? BASS_SCALES.map((s) => bassNeckKey(nStr, s.mm)) : [];
  const verified = design.verified || {};
  // (a change to the neck can move the pocket's edges: the body's corners at the pocket go with them)
  // (and with a fretboard designed here, the fretboard is changed to match)
  const setNeck = (k, v) => change((d) => changeNeck(d, k, v));
  const live = fretboard.live;
  const bdef = BRIDGES[design.bridge.type];
  const tool = design.tooling;
  const dowels = useMemo(() => (step === 'routing' ? dowelsOf(design) : []), [step === 'routing' ? design : null]); // eslint-disable-line
  const [addAt, setAddAt] = useState('');
  const addExtra = (e) => change((d) => withAddOn(d, { id: newId('ad'), ...e }));
  const setTool = (which, patch) => change((d) => ({ ...d, tooling: { ...d.tooling, [which]: { ...d.tooling[which], ...patch } } }));

  const basisFor = (key) => {
    const b = neckBasis(design, key);
    return <Basis kind={b ? b[0] : undefined} text={NECK_HOW[key]} />;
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
            <Row label="Bushing outside diameter" htmlFor={`bush-${which}`} basis={<Basis kind="published" text="Measure the outside of your bushing with calipers: they vary slightly from the size they are sold as." />}>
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
        {t.mode === 'bearing' && <Tip>The template’s edge is the finished edge, so make it smooth. Inside corners come out no tighter than {fmtWithUnit(t.bit / 2, u)}: pick a smaller bit if you need them tighter.</Tip>}
      </>
    );
  };

  /* ---- the neck’s back and the headstock: shared by the Neck and Headstock stages ---- */
  const b = nk.back, made = g.neck;
  const setBack = (patch) => change((d) => ({ ...d, neck: { ...d.neck, back: { ...d.neck.back, ...patch } } }));
  const prof = NECK_PROFILES[b.profile];
  const own = !prof || Math.abs(prof.t1 - b.t1) > 1e-6 || Math.abs(prof.t12 - b.t12) > 1e-6;
  const thick = <Basis kind={own ? 'assumed' : NECK_PROFILE_BASIS[0]} text={BACK_HOW} />;
  const bare = isHeadless(design), hl = cleanHeadless(nk.headless), setBare = (patch) => change((d) => ({ ...d, neck: { ...d.neck, headless: { ...cleanHeadless(d.neck.headless), ...patch } } }));
  const hd = nk.head, shape = g.neck && g.neck.head;
  const tu = { ...TUNER_START, ...(hd.tuners || {}) }, six = String(tu.layout) === '6', hasTuners = tu.layout === '3+3' || six, lined = tunersAligned(tu), splitAt = tu.split > 0 ? Math.min(nStr - 1, tu.split) : Math.ceil(nStr / 2);
  const putHead = (fn) => change((d) => ({ ...d, neck: { ...d.neck, head: fn(d.neck.head, d.neck.nutWidth) } }));
  const setTuners = (patch) => putHead((h, w) => changeTuners(h, patch, g.strings, w));
  const untouched = hd.on ? untouchedShape(hd, g.strings, nk.nutWidth) : null;
  const ridged = hd.voluteStyle === 'ridge', drawn = !ridged && !!(hd.side && hd.side.on), outlined = !!(hd.voluteStyle === 'tongue' && hd.tongueLine && hd.tongueLine.on);
  const setHead = (patch) => change((d) => ({ ...d, neck: { ...d.neck, head: { ...d.neck.head, ...patch } } }));
  const mine = (text) => <Basis kind="assumed" text={text} />;
  const weight = <p className="note">Estimated body weight: {solid ? <b className="mono">{(solid.mass * 2.20462).toFixed(2)} lb ({solid.mass.toFixed(2)} kg)</b> : 'working it out'}</p>; // (the line stays while it is worked out, or the panel would jump under the pointer)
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
          if (!bd) return <Tip data-k="board-note">Press “Design a fretboard for this neck” to set its frets, inlays, radius and binding here. It starts from this neck’s scale, frets and width. If you already saved one from the Fretboard Designer, open its file.</Tip>;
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
                <Tip>Press “Save its files” for the drawing, 3D model and fret table to cut it from. If you change its scale, frets or width, the neck and its pocket change too.</Tip>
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
              <Tip>This fretboard stays exactly as its file has it. To change it, remove it and design one here.</Tip>
            </>
          );
        })()}
        {live
          ? <Tip data-k="nut-note">Cut the nut’s slot from the fretboard’s own files. Nothing is cut for it in the neck.</Tip>
          : !g.nut.assumed
          ? <p className="note" data-k="nut-note">Nut: <b className="mono">{fmtWithUnit(g.nut.thickness, u)}</b> thick, its front face {g.nut.zeroFret ? <><b className="mono">{fmtWithUnit(g.nut.gap, u)}</b> behind the zero fret</> : 'on the nut line'}. The fretboard runs <b className="mono">{fmtWithUnit(g.nut.boardPast, u)}</b> past the nut line{g.nut.mount === 'shelf' ? ', leaving a shelf behind the nut' : ', ending at the back of the nut'}. The neck stays level up to there. The nut’s slot is cut in the fretboard: nothing is cut for it in the neck, and it is not in any file here. <button className="btn small" onClick={() => change((d) => ({ ...d, neck: { ...d.neck, nut: { ...NUT_START } } }))}>Reset the nut</button></p>
          : null}
        </Group>
  );

  /* ---- the stages, in building order. Only the current one is on screen. ---- */
  const stages = {
    shape: () => (
      <>
        <Group id="shape-start" title="Shape" defaultOpen>
          <button className="btn block" onClick={onStarter}>Choose a starting shape…</button>
          <button className="btn block" data-k="lay-body" style={{ marginTop: 6 }} onClick={() => onLay('body')}>Place your own points…</button>
        <Row label="">
          <Check id="sym" checked={design.outline.symmetric} onChange={(v) => change((d) => { const e = d.body.edgeBevel, b = d.body.backBevel; return { ...d, outline: setSymmetric(d.outline, v), body: { ...d.body, bevelSections: unmirrored(d, v), edgeBevel: { ...e, line: e.line ? setSymmetric(e.line, v) : null }, backBevel: { ...b, line: b.line ? setSymmetric(b.line, v) : null } } }; })}>Mirror left and right</Check>
        </Row>
          <Tip>To copy a photo, press “Place your own points” and click round the guitar, one point at each junction and bend.</Tip>
          <Tip>Click the outline on the drawing to show its points. Drag a point or its handles to reshape it, and double-click the line to add a point.</Tip>
          <Facts items={[['Length', fmtWithUnit(g.bbox.h, u)], ['Width', fmtWithUnit(g.bbox.w, u)]]} />
        </Group>
        <Group id="shape-blank" title="Wood" defaultOpen>
        <Row label="Thickness" htmlFor="b-thick" basis={<Basis kind="assumed" text="Measure your blank after it is planed flat." />}><Len id="b-thick" units={u} value={design.body.thickness} min={15} max={80} onChange={(v) => set('body', { thickness: v })} /></Row>
        <Row label="Wood" htmlFor="b-wood" basis={<Basis kind="published" text="Pick your body’s wood to estimate its weight. Boards vary a lot: for a closer number, weigh your blank, divide by its volume, and choose Custom density." />}>
          <select id="b-wood" value={design.body.wood} onChange={(e) => set('body', { wood: e.target.value })}>{Object.entries(WOODS).map(([k, w]) => <option key={k} value={k}>{w.label}{w.lbft3 ? ` · ${w.lbft3} lb/ft³` : ''}</option>)}</select>
        </Row>
        {design.body.wood === 'custom' && <Row label="Density"><Num value={design.body.customDensity} min={100} max={1300} step={10} suffix="kg/m³" onChange={(v) => set('body', { customDensity: v })} /></Row>}
          {weight}
        </Group>
        <HollowPanel design={design} g={g} sel={sel} setSel={setSel} change={change} onImport={onImportFhole} />
        <Group id="shape-ref" title="Photos and outlines" hint={design.ghosts.length || ''} open={design.ghosts.length > 0 || undefined}
          action={<><input ref={fileRef} type="file" accept=".svg,.dxf,.png,.jpg,.jpeg,.webp,image/*" hidden onChange={(e) => { if (e.target.files[0]) onAddGhost(e.target.files[0]); e.target.value = ''; }} /><input ref={sheetRef} data-k="sheet-photo" type="file" accept="image/*" hidden onChange={(e) => { if (e.target.files[0]) onSheetPhoto(e.target.files[0]); e.target.value = ''; }} /><input ref={guitarRef} data-k="guitar-photo" type="file" accept="image/*" hidden onChange={(e) => { if (e.target.files[0]) onGuitarPhoto(e.target.files[0]); e.target.value = ''; }} /><AddMenu>
          <button role="menuitem" data-k="add-guitar-photo" onClick={() => guitarRef.current.click()}>Photo of a guitar…<small>True size from its nut, 12th fret and bridge</small></button>
          <button role="menuitem" data-k="print-sheet" onClick={onPrintSheet}>Print a grid sheet…<small>Paper to draw your own shape on</small></button>
          <button role="menuitem" onClick={() => sheetRef.current.click()}>Photo of your grid sheet…<small>Squared up to true size</small></button>
          <button role="menuitem" onClick={() => onAddGhost('builtin:tStyle')}>T-style (shop template)</button>
          <button role="menuitem" onClick={() => onAddGhost('builtin:jStyle')}>J-style (shop template)</button>
          <button role="menuitem" onClick={() => fileRef.current.click()}>Your file…<small>SVG or DXF drawing, or a photo</small></button>
          </AddMenu></>}>
        {design.ghosts.map((gh) => (
          <div className="card" key={gh.id}>
            <div className="head">
              <Check checked={gh.visible !== false} onChange={(v) => setItem('ghosts', gh.id, { visible: v })}><span className="t" title={gh.name}>{gh.name}</span></Check>
              <button className="x" aria-label={`Remove ${gh.name}`} onClick={() => delItem('ghosts', gh.id)}>×</button>
            </div>
            <Fade id={`fade-${gh.id}`} value={fade.of(gh)} onLive={(v) => fade.live([gh.id], v)} onDone={fade.done} />
            {gh.image && (
              <div className="body">
                <div className="acts" style={{ display: 'flex', flexWrap: 'wrap', gap: 6, margin: '8px 0' }}>
                  {!gh.sheet && <button className="btn small" data-k="rescale" onClick={() => onRescale(gh)}>{gh.scaled ? 'Set its lines again…' : 'Scale from nut and bridge…'}</button>}
                  {!gh.scaled && <button className="btn small" data-k="trace-ink" onClick={() => onTraceGhost(gh)}>Trace the black line</button>}
                </div>
                {gh.scaled && <Facts items={[['Scale length in the photo', fmtWithUnit(gh.scaled, u)]]} />}
                <Row label="Image width" htmlFor={`gw-${gh.id}`}><Len id={`gw-${gh.id}`} units={u} value={gh.w} min={10} max={3000} onChange={(v) => setItem('ghosts', gh.id, { w: v })} /></Row>
                <Row label="Across"><Len units={u} value={gh.x || 0} onChange={(v) => setItem('ghosts', gh.id, { x: v })} /></Row>
                <Row label="Along"><Len units={u} value={gh.y || 0} onChange={(v) => setItem('ghosts', gh.id, { y: v })} /></Row>
                <Row label="Rotation"><Num value={gh.rot || 0} step={0.5} digits={1} suffix="°" min={-180} max={180} onChange={(v) => setItem('ghosts', gh.id, { rot: v })} /></Row>
                {!gh.sheet && !gh.scaled && <p className="note">Set the width to the real size of what the photo shows, then line it up with the centerline.</p>}
              </div>
            )}
            {!gh.image && <div className="body"><button className="btn small" style={{ marginTop: 8 }} onClick={() => onTraceGhost(gh)}>Use as my outline</button></div>}
          </div>
        ))}
          {!design.ghosts.length && <p className="note">Lay a photo of a guitar behind yours at true size, or draw on paper and bring that in.</p>}
          <Tip>To copy a guitar, choose Add, then “Photo of a guitar”. Use one taken straight on, with the whole guitar in it from the nut to the end of the body.</Tip>
          <Tip>Print the grid sheet, draw your guitar on it in black marker and photograph it. The photo lands behind the guitar at true size. Then press “Trace the black line” and adjust the points: a trace can be off by about a millimeter.</Tip>
        </Group>
        <CurvesPanel design={design} g={g} sel={sel} setSel={setSel} change={change} />
      </>
    ),
    neck: () => (
      <>
        <div className="pad parts"><Seg wide label="Part of the neck" value={fretboard.part} onChange={(v) => fretboard.show(v === 'board')} options={[{ value: 'neck', label: 'Neck' }, { value: 'board', label: 'Fretboard' }]} /></div>
        {fretboard.part === 'board' ? <>
          {live && <BoardPanel p={fretboard.p} d={fretboard.drawing} u={u} set={fretboard.set} guitar={{ bass, saddleSpread: g.saddleSpread, useBridge: fretboard.useBridge }} />}
          {boardGroup}
        </> : <>
        <Group id="neck-size" title="Size" defaultOpen>
        <Row label="Neck standard" wide htmlFor="neck-preset">
          <select id="neck-preset" value={nk.preset} onChange={(e) => change((d) => pickNeckStandard(d, e.target.value))}>
            {bass ? <>{[...new Set([...(neckStandard(nk.preset) && nk.preset !== 'custom' ? [nk.preset] : []), ...bassNecks])].map((k) => <option key={k} value={k}>{neckStandard(k).label}</option>)}<option value="custom">{NECK_PRESETS.custom.label}</option></>
              : <>{!NECK_PRESETS[nk.preset] && neckStandard(nk.preset) && <option value={nk.preset}>{neckStandard(nk.preset).label}</option>}{Object.entries(NECK_PRESETS).map(([k, p]) => <option key={k} value={k}>{p.label}</option>)}</>}
          </select>
        </Row>
          <Tip>{PRESET_HOW[nk.preset] || (preset.bass ? PRESET_HOW.bass : preset.strings ? PRESET_HOW.strings : nk.preset !== 'custom' ? PRESET_HOW.guitar : PRESET_HOW.custom)}</Tip>
          <Row label="Strings" htmlFor="neck-strings"><Num id="neck-strings" value={nStr} min={bass ? STRINGS_MIN : GUITAR_STRINGS_MIN} max={bass ? STRINGS_MAX : GUITAR_STRINGS_MAX} onChange={(v) => change((d) => changeStrings(d, v))} /></Row>
          <Tip>Changing the strings changes the neck’s width, the nut, the tuners and the bridge with them. Check your pickups and the body’s shape afterwards.</Tip>
          {['scale', 'frets', 'nutWidth'].map(neckRow)}
        </Group>
        <Group id="neck-pocket" title="Heel and pocket">
          {['nutToHeel', 'heelWidth', 'heelCornerR', 'pocketDepth', 'boardPastHeel'].map(neckRow)}
          <Facts items={[['Pocket end to scale line', fmtWithUnit(g.heelY, u)], ['Pocket width at the heel’s end', fmtWithUnit(nk.heelWidth, u)], [`Pocket width ${fmtWithUnit(nk.pocketLength, u)} up`, fmtWithUnit(g.pocketMouthWidth, u)]]} />
          <Tip>Measure your neck before you cut the pocket. The pocket’s sides follow the edges of the fretboard, so its width comes from the width at the nut and at the heel.</Tip>
          <Tip>Lay out and drill the screw holes in the neck’s heel yourself: they are not in the neck’s files.</Tip>
        </Group>
        <Group id="neck-back" title="Back shape">
              <Row label="Thickness profile" wide htmlFor="nb-profile">
                <select id="nb-profile" value={own ? 'own' : b.profile} onChange={(e) => { if (e.target.value !== 'own') { const p = makeNeckBack(e.target.value); setBack({ profile: p.profile, t1: p.t1, t12: p.t12 }); } }}>
                  {Object.entries(NECK_PROFILES).filter(([k, p]) => !!p.bass === bass || k === b.profile).map(([k, p]) => <option key={k} value={k}>{p.label}</option>)}
                  {own && <option value="own">Your own thickness</option>}
                </select>
              </Row>
              <Row label="Thickness at the 1st fret" htmlFor="nb-t1" basis={thick}><Len id="nb-t1" units={u} value={b.t1} min={12} max={35} onChange={(v) => setBack({ t1: v })} /></Row>
              <Row label="Thickness at the 12th fret" htmlFor="nb-t12" basis={thick}><Len id="nb-t12" units={u} value={b.t12} min={12} max={35} onChange={(v) => setBack({ t12: v })} /></Row>
              <Row label="Fretboard thickness" htmlFor="nb-board" basis={mine('Measure your fretboard at its center. The two thicknesses above include it.')}><Len id="nb-board" units={u} value={b.board} min={0} max={12} onChange={(v) => (live ? setBoardLength('boardThickness', v) : setBack({ board: v }))} /></Row>
              <Row label="Fullness of the shoulders" htmlFor="nb-full" basis={mine('2 makes a half ellipse. Go higher for fuller shoulders, lower for slimmer ones.')}><Num id="nb-full" value={b.fullness} min={1.2} max={6} step={0.1} digits={1} onChange={(v) => setBack({ fullness: v })} /></Row>
              <Row label="Blend into the heel" htmlFor="nb-blend" basis={mine('Set the length over which the round back turns into the square heel. Longer is gentler.')}><Len id="nb-blend" units={u} value={b.blend} min={5} max={150} onChange={(v) => setBack({ blend: v })} /></Row>
          {made && <Facts title="Wood under the fretboard" items={[['1st fret', fmtWithUnit(made.d1, u)], ['12th fret', fmtWithUnit(made.d12, u)], ['Heel', fmtWithUnit(made.heelDepth, u)]]} />}
              <Tip>Pick the profile closest to a neck you like, then adjust its two thicknesses.</Tip>
        </Group>
        {boardGroup}
        {(() => {
                      const tr = { ...TRUSS_START, ...(nk.truss || {}) }, built = g.truss;
                      const setTruss = (patch) => change((d) => ({ ...d, neck: { ...d.neck, truss: { ...TRUSS_START, ...(d.neck.truss || {}), ...patch } } }));
                      const own = (text) => <Basis kind="assumed" text={text} />;
                      const box = (id, label, key, max, text) => <Row label={label} htmlFor={id} basis={own(text)}><Len id={id} units={u} value={tr[key]} min={0} max={max} onChange={(v) => setTruss({ [key]: v })} /></Row>;
                      return (
                        <Group id="neck-truss" title="Truss rod channel" check={{ checked: !!tr.on, onChange: (v) => setTruss({ on: v }) }}>
                          <Tip>Measure your truss rod and type its sizes. This cuts a flat-bottomed channel for a two-way rod, so do not use it for a one-way rod that needs a curved bottom.</Tip>
                          {tr.on && <Row label="The rod adjusts at the"><Seg value={tr.adjust === 'heel' ? 'heel' : 'head'} onChange={(v) => setTruss({ adjust: v })} options={[{ value: 'head', label: 'Headstock end' }, { value: 'heel', label: 'Heel end' }]} /></Row>}
                          {tr.on && <div className="addrow"><button className={'btn small' + (sel && sel.kind === 'truss' ? ' on' : '')} data-k="truss-view" disabled={!(built && built.ready && g.neck)} onClick={() => setSel(sel && sel.kind === 'truss' ? null : { kind: 'truss' })}>{sel && sel.kind === 'truss' ? 'Back to the drawing' : 'Shape it in a cut-away view'}</button></div>}
                          {tr.on && box('tr-width', 'Channel width', 'width', 20, 'Measure across your rod, and add what its maker says for a sliding fit.')}
                          {tr.on && box('tr-depth', 'Channel depth', 'depth', 30, 'Use the depth your rod’s maker gives, down from the face the fretboard is glued to.')}
                          {tr.on && box('tr-length', 'Channel length', 'length', 700, 'Measure your rod, and add what its maker says for clearance.')}
                          {tr.on && box('tr-from', 'From the nut to the channel', 'fromNut', 300, 'Set how far from the nut line the channel starts. 0 starts it at the nut line.')}
                          {tr.on && <Row label="Channel ends"><Seg value={tr.ends === 'round' ? 'round' : 'square'} onChange={(v) => setTruss({ ends: v })} options={[{ value: 'square', label: 'Square' }, { value: 'round', label: 'Round' }]} /></Row>}
                          {tr.on && <h5 className="mini">The adjuster</h5>}
                          {tr.on && <Row label="Kind"><Seg value={tr.adjKind} onChange={(v) => setTruss({ adjKind: v })} options={[{ value: 'none', label: 'Not shown' }, { value: 'barrel', label: 'Barrel' }, { value: 'wheel', label: 'Wheel' }]} /></Row>}
                          {tr.on && tr.adjKind !== 'none' && box('tr-pd', tr.adjKind === 'wheel' ? 'Wheel diameter' : 'Barrel diameter', 'adjDia', 40, 'Measure the widest part of the adjuster on your rod.')}
                          {tr.on && tr.adjKind !== 'none' && box('tr-pl', tr.adjKind === 'wheel' ? 'Wheel thickness' : 'Barrel length', 'adjLen', 60, 'Measure it along the rod.')}
                          {tr.on && tr.adjKind !== 'none' && <Row label="Channel’s end to the adjuster" htmlFor="tr-pa"><Len id="tr-pa" units={u} value={tr.adjAt} min={-60} max={120} onChange={(v) => setTruss({ adjAt: v })} /></Row>}
                          {tr.on && tr.adjKind !== 'none' && <Row label="Depth of its middle" htmlFor="tr-pc" basis={<Basis kind="assumed" text="Measure from the face the fretboard is glued to, down to the middle of the adjuster. 0 puts it halfway down the channel." />}><Len id="tr-pc" units={u} value={tr.adjDeep} min={0} max={30} onChange={(v) => setTruss({ adjDeep: v })} /></Row>}
                          {tr.on && <h5 className="mini">Pocket for the adjuster</h5>}
                          {tr.on && box('tr-aw', 'Pocket width', 'accessWidth', 30, 'Set a wider pocket for the adjusting nut if your rod needs one. Leave all three sizes at 0 for none.')}
                          {tr.on && box('tr-al', tr.adjust === 'heel' ? 'Pocket length' : 'Pocket length past the fretboard', 'accessLength', 120, tr.adjust === 'heel' ? 'Set how far the pocket runs on from the channel toward the end of the heel.' : 'Set how much of the pocket stays open past the end of the fretboard, so your key can reach the adjuster.')}
                          {tr.on && box('tr-ad', 'Pocket depth', 'accessDepth', 30, 'Measure down from the face the fretboard is glued to.')}
                          {tr.on && <Row label="Pocket corner radius" htmlFor="tr-ar"><Len id="tr-ar" units={u} value={tr.accessR} min={0} max={15} onChange={(v) => setTruss({ accessR: v })} /></Row>}
                          {tr.on && built && !built.ready && <p className="note">Enter the channel’s {built.missing.join(', ')} to draw it. No size is built in, because rods differ by maker: measure your rod.</p>}
                          {tr.on && built && built.ready && <Tip>Cut this channel from the neck’s vector file (Export): the neck’s 3D model, STEP and STL, leaves it out.{built.ends === 'round' ? '' : ' A round bit leaves round ends, so square them with a chisel.'}{built.under ? <> Check that enough wood is left under it: <b className="mono">{fmtWithUnit(built.under.t, u)}</b> at its thinnest, <b className="mono">{fmtWithUnit(built.under.fromNut, u)}</b> from the nut.</> : null}</Tip>}
                          {tr.on && built && built.ready && tr.adjKind !== 'none' && <Tip>Press “Shape it in a cut-away view” and drag the adjuster until it clears its pocket and your key can reach it.</Tip>}
                          {tr.on && tr.adjust === 'head' && built && built.ready && built.access && hd.on && hd.kind !== 'flat' && <Tip>On this angled headstock, measure the pocket’s depth from the line of the neck’s top, not from the headstock’s face.</Tip>}
                        </Group>
                      );
                    })()}
        </>}
      </>
    ),
    head: () => (
      <>
        <div className="pad parts"><Seg wide label="End of the neck" value={bare ? 'bare' : 'head'} onChange={(v) => { if ((v === 'bare') !== bare) { setSel(null); change((d) => setHeadless(d, v === 'bare')); } }} options={[{ value: 'head', label: 'Headstock' }, { value: 'bare', label: 'Headless' }]} /></div>
        {bare && <Group id="head-bare" title="String clamp" defaultOpen>
          <Row label="Neck past the fretboard" htmlFor="hl-stub" basis={mine('Set how much wood your string clamp needs behind the end of the fretboard, screws included.')}><Len id="hl-stub" units={u} value={hl.stub} min={5} max={80} onChange={(v) => setBare({ stub: v })} /></Row>
          <Row label="Clamp, across the neck" htmlFor="hl-w" basis={mine('Measure your clamp from side to side.')}><Len id="hl-w" units={u} value={g.clamp ? g.clamp.w : 0} min={10} max={150} onChange={(v) => setBare({ clampW: v })} /></Row>
          <Row label="Clamp, along the neck" htmlFor="hl-l" basis={mine('Measure your clamp from front to back.')}><Len id="hl-l" units={u} value={hl.clampL} min={5} max={60} onChange={(v) => setBare({ clampL: v })} /></Row>
          <p className="note">The clamp’s screw holes are not drawn. Mark them from the clamp itself.</p>
          <Tip>The clamp holds the strings and the bridge tunes them. Check that the strings run down from the nut to your clamp: if it stands too high, cut the wood under it lower or choose a lower clamp.</Tip>
        </Group>}
        {!bare && <Group id="head-shape" title="Headstock shape" check={{ checked: !!hd.on, onChange: (v) => setHead({ on: v }) }}>
          {hd.on && <Row label="Start from" wide htmlFor="hs-shape">
            <select id="hs-shape" value={untouched || ''} onChange={(e) => { const key = e.target.value; if (key) putHead((h, w) => pickShape(h, key, g.strings, w)); }}>
              {!untouched && <option value="">Your own shape</option>}
              {[['6', odd ? 'In a line' : 'Six in a line'], ['3+3', odd ? 'Both sides' : 'Three a side']].map(([lay, name]) => <optgroup key={lay} label={name}>{Object.entries(HEADSTOCK_SHAPES).filter(([k, q]) => q.layout === lay && (!q.old || k === hd.shape)).map(([k, q]) => <option key={k} value={k}>{odd ? q.label.replace(/^[^,]+, (.)/, (_, c) => c.toUpperCase()) : q.label}</option>)}</optgroup>)}
            </select>
          </Row>}
          {hd.on && <div className="addrow"><button className="btn small" onClick={() => setSel({ kind: 'outline', of: 'head' })}>Reshape the headstock outline</button><button className="btn small" data-k="lay-head" onClick={() => onLay('head')}>Place its points…</button>{!untouched && hasTuners && <button className="btn small" data-k="fit-head" onClick={() => putHead((h, w) => pickShape(h, HEADSTOCK_SHAPES[h.shape] && HEADSTOCK_SHAPES[h.shape].layout === String(tu.layout) ? h.shape : six ? 'sweep' : 'rounded', g.strings, w, true))}>Draw it again around the tuners</button>}</div>}
          {hd.on && g.neck.head && g.neck.head.ang > 0 && design.ghosts.filter((gh) => gh.image && !gh.sheet).map((gh) => (
            <Row key={gh.id} label=""><Check id={`lean-${gh.id}`} checked={stretched(gh)} onChange={(v) => setItem('ghosts', gh.id, { lean: v })}>Stretch the photo {((1 / Math.cos(g.neck.head.ang) - 1) * 100).toFixed(1)}% for the {+((g.neck.head.ang * 180) / Math.PI).toFixed(1)}° angle</Check></Row>
          ))}
          {hd.on && g.neck.head && g.neck.head.ang > 0 && design.ghosts.some((gh) => gh.image && !gh.sheet) && <Tip>A headstock that lies back looks shorter in a photo than it is. The drawing shows it flat, so the photo is stretched from the nut up to match. Set the angle to your guitar’s first, then trace.</Tip>}
          {!hd.on && <p className="note">With the headstock off, the neck ends square where the fretboard ends, past the nut.</p>}
          {hd.on && <Tip>Pick a shape, then press “Reshape the headstock outline” and drag its points. It is drawn again when you change the tuners, until you move a point. After that, press “Draw it again around the tuners” to refit it.</Tip>}
        </Group>}
        {hd.on && <Group id="head-tuners" title="Tuners" defaultOpen hint={tu.layout === '3+3' ? (odd ? `${splitAt} and ${nStr - splitAt}` : '3 a side') : six ? `${nStr} in a line` : 'none'}>
                    {hd.on && <Row label="Layout"><Seg value={tu.layout === '3+3' ? '3+3' : String(tu.layout) === '6' ? '6' : 'none'} onChange={(v) => setTuners(v === 'none' ? { layout: 'none' } : { layout: v, align: undefined, ...layoutStart(tu, v) })} options={[{ value: 'none', label: 'None' }, { value: '3+3', label: odd ? 'Both sides' : '3 a side' }, { value: '6', label: odd ? 'In a line' : '6 in a line' }]} /></Row>}
                    {hd.on && String(tu.layout) === '6' && <Row label="On the"><Seg value={tu.side === 'treble' ? 'treble' : 'bass'} onChange={(v) => setTuners({ side: v })} options={[{ value: 'bass', label: 'Bass side' }, { value: 'treble', label: 'Treble side' }]} /></Row>}
                    {hd.on && odd && tu.layout === '3+3' && <Row label="On the bass side" htmlFor="tu-split"><Num id="tu-split" value={splitAt} min={1} max={nStr - 1} onChange={(v) => setTuners({ split: Math.round(v) })} /></Row>}
                    {hd.on && hasTuners && <Row label="Hole across" htmlFor="tu-hole" basis={mine('Use the hole size your tuners’ maker gives.')}><Len id="tu-hole" units={u} value={tu.hole} min={3} max={24} onChange={(v) => setTuners({ hole: v })} /></Row>}
                    {hd.on && hasTuners && <Row label="First hole from the headstock’s start" htmlFor="tu-first" basis={mine('Measure along the headstock’s face, from where it begins to the middle of the first hole.')}><Len id="tu-first" units={u} value={tu.first} min={10} max={300} onChange={(v) => setTuners({ first: v })} /></Row>}
                    {hd.on && hasTuners && <Row label="From one hole to the next" htmlFor="tu-pitch" basis={mine('Measure along the headstock. Leave enough that the bodies of your tuners do not touch.')}><Len id="tu-pitch" units={u} value={tu.pitch} min={12} max={80} onChange={(v) => setTuners({ pitch: v })} /></Row>}
                    {hd.on && hasTuners && <Row label="Post across" htmlFor="tu-post" basis={mine('Measure across the post your string winds on. The hole moves so the string runs straight to the side of the post.')}><Len id="tu-post" units={u} value={tu.post} min={2} max={16} onChange={(v) => setTuners({ post: v })} /></Row>}
                    {hd.on && hasTuners && <Row label=""><Check id="tu-align" checked={lined} onChange={(v) => setTuners({ align: v })}>Line the posts up with the strings</Check></Row>}
                    {hd.on && hasTuners && !lined && <Row label="First hole from the centerline" htmlFor="tu-in1"><Len id="tu-in1" units={u} value={tu.inFirst} min={0} max={90} onChange={(v) => setTuners({ inFirst: v })} /></Row>}
                    {hd.on && hasTuners && !lined && <Row label="Last hole from the centerline" htmlFor="tu-in2"><Len id="tu-in2" units={u} value={tu.inLast} min={0} max={90} onChange={(v) => setTuners({ inLast: v })} /></Row>}
                    {hd.on && six && shape && <Row label="Posts to the headstock’s edge" htmlFor="tu-edge" basis={mine('Measure from the middle of the post to the outside of your tuner’s body. Then press “Draw it again around the tuners”.')}><Len id="tu-edge" units={u} value={tu.edge} min={6} max={40} onChange={(v) => setTuners({ edge: v })} /></Row>}
                    {hd.on && hasTuners && shape && lined && <Tip>{six ? `Wind each string ${tu.side === 'treble' ? 'clockwise' : 'counterclockwise'}, seen from the front, so it leaves the ${tu.side === 'treble' ? 'bass' : 'treble'} side of its post` : 'Wind each string so it leaves the side of its post nearest the centerline'}. Then it runs straight from the nut. Put the {six ? (tu.side === 'treble' ? 'treble-most' : 'bass-most') : 'outside'} string on the post nearest the nut.</Tip>}
                    {hd.on && hasTuners && shape && !lined && <Tip>The strings bend by up to <b className="mono">{Math.max(...shape.tuners.map((t) => t.bend)).toFixed(1)}°</b> at the nut to reach their posts. Tick “Line the posts up with the strings” to run them straight.</Tip>}
                    {hd.on && hasTuners && shape && <Tip>Drag a hole on the drawing: the first moves the whole row, any other changes the spacing. Drill from the headstock’s vector file (Export): the neck’s 3D model leaves these holes out.</Tip>}
        </Group>}
        {hd.on && <Group id="head-build" title="Angle and thickness" hint={hd.kind === 'flat' ? 'flat' : `${+(+hd.angle).toFixed(1)}° back`}>
                    {hd.on && <Row label="Kind"><Seg value={hd.kind === 'flat' ? 'flat' : 'angled'} onChange={(v) => setHead({ kind: v })} options={[{ value: 'angled', label: 'Angled back' }, { value: 'flat', label: 'Flat' }]} /></Row>}
                    {hd.on && hd.kind !== 'flat' && <Row label="Angle back from the neck" htmlFor="hs-angle" basis={mine('Use the angle you build to, or measure a headstock you like.')}><Num id="hs-angle" value={hd.angle} min={1} max={25} step={0.5} digits={1} suffix="°" onChange={(v) => setHead({ angle: v })} /></Row>}
                    {hd.on && !design.fretboard && <Row label="Nut thickness" htmlFor="hs-nut" basis={mine('Measure your nut along the neck. The fretboard ends behind it, and the neck stays level under it.')}><Len id="hs-nut" units={u} value={g.nut.thickness} min={0.5} max={15} onChange={(v) => change((d) => ({ ...d, neck: { ...d.neck, nut: cleanNut({ ...d.neck.nut, thickness: v, boardPast: d.neck.nut.mount === 'shelf' ? d.neck.nut.boardPast : 0 }) } }))} /></Row>}
                    {hd.on && <Row label="Level past the fretboard" htmlFor="hs-level" basis={mine(`Leave this at 0 to begin the ${hd.kind === 'flat' ? 'scoop' : 'angle'} right where the fretboard ends. Go higher to keep the neck level farther on.`)}><Len id="hs-level" units={u} value={hd.levelMore || 0} min={0} max={80} onChange={(v) => setHead({ levelMore: v })} /></Row>}
                    {hd.on && made && <Facts items={[[hd.kind === 'flat' ? 'Scoop begins past the nut line' : 'Angle begins past the nut line', fmtWithUnit(made.lead, u)]]} />}
                    {hd.on && <Row label="Headstock thickness" htmlFor="hs-thick" basis={mine('Check the thickness your tuners are made for, and measure a headstock you like.')}><Len id="hs-thick" units={u} value={hd.thickness} min={6} max={30} onChange={(v) => setHead({ thickness: v })} /></Row>}
                    {hd.on && hd.kind === 'flat' && <Row label="Face below the neck’s top" htmlFor="hs-drop" basis={mine('Measure a neck you like, from the face the fretboard is glued to down to the headstock’s face.')}><Len id="hs-drop" units={u} value={hd.drop} min={0} max={15} onChange={(v) => setHead({ drop: v })} /></Row>}
                    {hd.on && hd.kind === 'flat' && <Row label="Scoop length" htmlFor="hs-scoop" basis={mine('Set how far the face takes to curve down. Longer is gentler.')}><Len id="hs-scoop" units={u} value={hd.scoop} min={5} max={60} onChange={(v) => setHead({ scoop: v })} /></Row>}
                    {hd.on && <Row label="Transition length" htmlFor="hs-tr" basis={mine('Set how far onto the headstock the round back takes to become flat. Longer is gentler, and leaves more room for a volute.')}><Len id="hs-tr" units={u} value={hd.transition} min={20} max={80} onChange={(v) => setHead({ transition: v })} /></Row>}
                    {hd.on && <Tip>Click the headstock’s outline and drag its points to reshape it.{hd.kind === 'flat' ? ' Set how far its face drops below the neck’s top, then how long the scoop down to it is.' : ''} Look at “Back of headstock” in the 3D view after a change here.</Tip>}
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
                          <Row label="Past the headstock’s start" htmlFor="rv-s" basis={mine('Move this point along the neck, from where the headstock begins. More is farther onto the headstock; a minus is toward the heel.')}><Len id="rv-s" units={u} value={p.s} min={RIDGE_LIMITS.s[0]} max={RIDGE_LIMITS.s[1]} onChange={(v) => put({ s: v })} /></Row>
                          <Row label="Height" htmlFor="rv-out" basis={mine('Raise or lower the ridge at this point. 0 lets it run out into the wood.')}><Len id="rv-out" units={u} value={p.out} min={0} max={15} onChange={(v) => put({ out: v })} /></Row>
                          <Row label="Ramp toward the heel" htmlFor="rv-ramp" basis={mine('Set how far down the neck the climb to the ridge begins. Longer is a gentler slope under your hand.')}><Len id="rv-ramp" units={u} value={p.ramp} min={2} max={80} onChange={(v) => put({ ramp: v })} /></Row>
                          <Row label="Cove toward the headstock" htmlFor="rv-cove" basis={mine('Set how far onto the headstock the hollow behind the ridge reaches. It stops where the transition does.')}><Len id="rv-cove" units={u} value={p.cove} min={2} max={80} onChange={(v) => put({ cove: v })} /></Row>
                          {i > 0 && i < list.length - 1 && <Row label="Out from the centerline" htmlFor="rv-a" basis={mine('Slide this point across the neck: 0% is the centerline, 100% the edge.')}><Num id="rv-a" value={Math.round(p.a * 100)} min={5} max={95} step={1} suffix="%" onChange={(v) => put({ a: v / 100 })} /></Row>}
                          <div className="addrow"><button className="btn small" disabled={list.length >= 8} onClick={() => { const r = addRidgePoint(raw, made, side, i); if (r) { setRidge(r.ridge); go(r.index); } }}>Add a point</button>{i > 0 && i < list.length - 1 && <button className="btn small" onClick={() => { setRidge(removeRidgePoint(raw, made, side, i)); go(i - 1); }}>Delete this point</button>}<button className="btn small" onClick={() => { setHead({ ridge: makeRidge() }); }}>Starting volute</button></div>
                          <Row label=""><Check id="rv-apart" checked={!!raw.apart} onChange={(v) => setRidge(ridgeApart(raw, made, v))}>Shape the two sides separately</Check></Row>
                          <Row label="Hollow of the ramp" htmlFor="rv-rc" basis={mine('1 makes a straight ramp. Go higher for a hollow one that starts more gently.')}><Num id="rv-rc" value={raw.rampCurve} min={1} max={4} step={0.1} digits={1} onChange={(v) => setRidge({ ...raw, rampCurve: v })} /></Row>
                          <Row label="Hollow of the cove" htmlFor="rv-cc" basis={mine('1 makes a straight slope. Go higher for a deeper scoop.')}><Num id="rv-cc" value={raw.coveCurve} min={1} max={4} step={0.1} digits={1} onChange={(v) => setRidge({ ...raw, coveCurve: v })} /></Row>
                          <Row label="Softness of the ridge" htmlFor="rv-rd" basis={mine('0 leaves a crisp line. Go higher to round it over.')}><Len id="rv-rd" units={u} value={raw.round} min={0} max={10} onChange={(v) => setRidge({ ...raw, round: v })} /></Row>
                          <Tip>Press “Shape the volute in 3D” and drag a point to move the ridge. Its arrow changes the height, and the two dashed lines set where the ramp begins and the hollow ends. Make the center highest and let the edge run out to nothing.</Tip>
                        </>
                      );
                    })()}
                    {hd.on && !drawn && !ridged && hd.voluteStyle !== 'tongue' && <Row label="Volute height" htmlFor="hs-vh" basis={mine('Set how far the volute stands out where the headstock begins. 0 leaves it off.')}><Len id="hs-vh" units={u} value={hd.voluteHeight} min={0} max={15} onChange={(v) => setHead({ voluteHeight: v })} /></Row>}
                    {hd.on && !drawn && !ridged && hd.voluteStyle !== 'tongue' && hd.voluteHeight > 0 && <Row label="Volute length toward the heel" htmlFor="hs-vl" basis={mine('Set how far the volute runs down the neck. Longer is a gentler slope for the hand.')}><Len id="hs-vl" units={u} value={hd.voluteLength} min={5} max={120} onChange={(v) => setHead({ voluteLength: v })} /></Row>}
                    {hd.on && !drawn && !ridged && hd.voluteStyle !== 'tongue' && hd.voluteHeight > 0 && <Row label="Volute length toward the headstock" htmlFor="hs-va" basis={mine('Set how far the volute runs onto the headstock. Shorter is steeper.')}><Len id="hs-va" units={u} value={hd.voluteAhead} min={5} max={120} onChange={(v) => setHead({ voluteAhead: v })} /></Row>}
                    {hd.on && !ridged && hd.voluteStyle !== 'tongue' && (drawn || hd.voluteHeight > 0) && <Row label="Volute width" htmlFor="hs-vw" basis={mine('Go higher for a broad, flat cradle for the web of your thumb, lower for a narrow swell down the middle.')}><Num id="hs-vw" value={Math.round((hd.voluteWidth || 0.8) * 100)} min={55} max={92} step={1} suffix="%" onChange={(v) => setHead({ voluteWidth: v / 100 })} /></Row>}
                    {hd.on && !drawn && hd.voluteStyle === 'tongue' && <Row label="Tongue stands out by" htmlFor="hs-vh" basis={mine('Set how far the flat stands out from the back of the neck. 0 makes it level.')}><Len id="hs-vh" units={u} value={hd.voluteHeight} min={0} max={15} onChange={(v) => setHead({ voluteHeight: v })} /></Row>}
                    {hd.on && !drawn && !outlined && hd.voluteStyle === 'tongue' && <Row label="Tongue tip toward the heel" htmlFor="hs-vl" basis={mine('Set how far down the neck the tip reaches, from where the headstock begins.')}><Len id="hs-vl" units={u} value={hd.voluteLength} min={5} max={120} onChange={(v) => setHead({ voluteLength: v })} /></Row>}
                    {hd.on && !outlined && hd.voluteStyle === 'tongue' && <Row label="Tongue tip"><Seg value={hd.tongueTip === 'point' ? 'point' : 'round'} onChange={(v) => setHead({ tongueTip: v })} options={[{ value: 'round', label: 'Round' }, { value: 'point', label: 'Pointed' }]} /></Row>}
                    {hd.on && hd.voluteStyle === 'tongue' && <Row label="Cove width" htmlFor="hs-cv" basis={mine('Set how wide the hollow is between the tongue’s edge and the round back.')}><Len id="hs-cv" units={u} value={hd.tongueCove} min={2} max={25} onChange={(v) => setHead({ tongueCove: v })} /></Row>}
                    {hd.on && shape && !drawn && !ridged && <div className="addrow"><button className="btn small" onClick={() => { setHead({ side: { on: true, points: makeSideLine(shape) } }); setSel({ kind: 'side' }); }}>Draw the side view of the back</button></div>}
                    {hd.on && shape && drawn && <div className="addrow"><button className="btn small" onClick={() => setSel({ kind: 'side' })}>Reshape the side view</button><button className="btn small" onClick={() => { setHead({ side: { ...hd.side, on: false } }); setSel(null); }}>Back to the numbers</button></div>}
                    {hd.on && shape && shape.tongue && !outlined && <div className="addrow"><button className="btn small" onClick={() => { setHead({ tongueLine: { on: true, points: makeTongueLine(shape) } }); setSel({ kind: 'tongue' }); }}>Draw the tongue’s outline</button></div>}
                    {hd.on && shape && shape.tongue && outlined && <div className="addrow"><button className="btn small" onClick={() => setSel({ kind: 'tongue' })}>Reshape the tongue’s outline</button><button className="btn small" onClick={() => { setHead({ tongueLine: { ...hd.tongueLine, on: false } }); setSel(null); }}>Outline back to the numbers</button></div>}
                    {hd.on && outlined && <p className="note">The tongue’s outline is drawn, in place of the numbers.</p>}
                    {hd.on && outlined && <Tip>Drag the points to set half the tongue’s width at each place; the other edge mirrors it. Make the first point smooth for a round tip, or a corner for a pointed one.</Tip>}
                    {hd.on && drawn && <p className="note">The side view of the back is drawn, in place of the numbers.</p>}
                    {hd.on && drawn && <Tip>Drag the line to set how far the back stands out. {hd.voluteStyle === 'tongue' ? 'Its first point is the tongue’s tip.' : 'Make its highest point a corner for a peak.'} Press “Back to the numbers” to use the height and lengths again.</Tip>}
                    {hd.on && !drawn && !ridged && hd.voluteStyle !== 'tongue' && <Tip>Set the height first, then how far it runs each way. Smooth rounds it over; Peaked brings it to a ridge. If it stops short on the headstock, make the transition longer. Then look at it in 3D.</Tip>}
                    {hd.on && hd.voluteStyle === 'tongue' && <Tip>Set how far the flat of the tongue stands out and how wide the cove beside it is. {outlined ? 'Press “Reshape the tongue’s outline” to change its edge.' : 'Press “Draw the tongue’s outline” to shape its edge by hand.'}</Tip>}
        </Group>}
        {hd.on && <CurvesPanel design={design} g={g} sel={sel} setSel={setSel} change={change} home="head" />}
      </>
    ),
    bridge: () => (
      <>
        <Group id="bridge-main" title="Bridge" defaultOpen>
        <Row label="Model" wide htmlFor="bridge-type" basis={<Basis kind={bdef.basis} text={BRIDGE_HOW[design.bridge.type]} />}>
          <select id="bridge-type" value={design.bridge.type} onChange={(e) => change((d) => ({ ...d, bridge: makeBridge(e.target.value) }))}>
            <option value="none">{BRIDGES.none.label}</option>
            {bridgeFamilies(design.kind, nStr, isHeadless(design)).map(([name, keys]) => <optgroup key={name} label={name}>{keys.map((k) => <option key={k} value={k}>{BRIDGES[k].label}</option>)}</optgroup>)}
          </select>
        </Row>
        {Object.keys(bdef.params || {}).map((k) => (
          <Row key={k} label={bdef.paramLabels[k]} htmlFor={`br-${k}`} basis={<Basis kind={bdef.paramBasis[k]} text={BRIDGE_PARAM_HOW[k]} />}>
            <Len id={`br-${k}`} units={u} value={design.bridge.params[k]} min={-50} max={200} onChange={(v) => change((d) => ({ ...d, bridge: { ...d.bridge, params: { ...d.bridge.params, [k]: v } } }))} />
          </Row>
        ))}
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
              <Tip>Measure your bushing, stud or ferrule and enter how deep to drill. At 0 the hole is marked but not drilled in the 3D model, and its CNC layer says “depth to suit”.</Tip>
            </Group>
          );
        })()}
        <Group id="bridge-strings" title="String spacing and compensation">
        <Row label="Treble compensation" htmlFor="comp-t" basis={<Basis kind="assumed" text="Set how far behind the scale line to place the thinnest string’s saddle. Fine-tune it by ear once it is strung." />}>
          <Len id="comp-t" units={u} value={design.compensation.treble} min={0} max={15} onChange={(v) => (live ? setBoardLength('compTreble', v) : set('compensation', { treble: v }))} />
        </Row>
        <Row label="Bass compensation" htmlFor="comp-b" basis={<Basis kind="assumed" text="Set how far behind the scale line to place the thickest string’s saddle. Thicker strings need more." />}>
          <Len id="comp-b" units={u} value={design.compensation.bass} min={0} max={15} onChange={(v) => (live ? setBoardLength('compBass', v) : set('compensation', { bass: v }))} />
        </Row>
        <Row label="Outer strings at the nut" htmlFor="nutspread" basis={<Basis kind="assumed" text="Measure your nut, from the middle of one outer string slot to the middle of the other." />}>
          <Len id="nutspread" units={u} value={design.strings.nutSpread} min={15} max={bass ? 180 : 110} onChange={(v) => (live ? setBoardLength('nutSpread', v) : set('strings', { nutSpread: v }))} />
        </Row>
          {(bdef.ownSpacing || (bass && design.bridge.type === 'none')) && <Row label="From string to string at the bridge" htmlFor="str-space" basis={<Basis kind="assumed" text="Set how far apart you want the strings, middle to middle. Each bridge moves to its string." />}><Len id="str-space" units={u} value={spacingOf(design)} min={8} max={30} onChange={(v) => set('strings', { spacing: v })} /></Row>}
          <Facts items={[['Outer strings at the saddles', fmtWithUnit(g.saddleSpread, u)]]} />
        </Group>
        {(() => {
          const fit = g.fit;
          if (!fit) return null;
          const st = design.setup || {}, r = saddleRange(design), L = (mm) => <b className="mono">{fmtWithUnit(mm, u)}</b>;
          const src = (k) => <Basis kind={r && r.own ? undefined : SADDLE_BASIS[0]} text={SADDLE_HOW[k]} />;
          const setHeight = (k, v) => change((d) => ({ ...d, bridge: { ...d.bridge, heights: { ...(d.bridge.heights || {}), [k]: v } } }));
          return (
            <Group id="bridge-height" title="String and saddle height">
              {Object.entries(SETUP_LABELS).map(([k, label]) => (
                <Row key={k} label={label} htmlFor={`su-${k}`} basis={<Basis kind={SETUP_BASIS[0]} text={SETUP_HOW[k]} />}>
                  <Len id={`su-${k}`} units={u} value={fit.setup[k]} min={k === 'action12' ? 0.2 : 0} max={k === 'action12' ? 8 : 4} onChange={(v) => change((d) => ({ ...d, setup: { ...(d.setup || st), [k]: v } }))} />
                </Row>
              ))}
              {r && <>
                <Row label="Bridge: lowest saddle height" htmlFor="sh-min" basis={src('min')}><Len id="sh-min" units={u} value={r.min} min={0.5} max={60} onChange={(v) => setHeight('min', v)} /></Row>
                <Row label="Bridge: highest saddle height" htmlFor="sh-max" basis={src('max')}><Len id="sh-max" units={u} value={r.max} min={0.6} max={80} onChange={(v) => setHeight('max', v)} /></Row>
                <Row label="Bridge: height to aim for" htmlFor="sh-target" basis={src('target')}><Len id="sh-target" units={u} value={r.target} min={0.5} max={80} onChange={(v) => setHeight('target', v)} /></Row>
              </>}
              <p className="note" data-k="fit-note">
                With the pocket flat, the tops of the frets are {L(fit.fretTop)} above the body where the neck enters it{fit.fretless ? ' (fretless: the fretboard itself)' : ''}, so the tops of the saddles must sit {L(fit.saddle)} above the body.
                {' '}{!r ? 'Choose a bridge to see whether it reaches.' : fit.status === 'ok' ? 'This bridge reaches that with room both ways.' : fit.status === 'near' ? `That is near this bridge’s ${fit.side === 'low' ? 'lowest' : 'highest'} setting: see the build checks.` : `This bridge cannot be set that ${fit.side === 'low' ? 'low' : 'high'}: see the build checks for what to change.`}
              </p>
              <Tip>Check this before you cut the pocket. If the bridge cannot reach, change the pocket’s depth: an angled pocket cannot be cut here yet.</Tip>
            </Group>
          );
        })()}
      </>
    ),
    pickups: () => (
      <>
        <Group id="pickups-list" title="Pickups" fixed action={<AddMenu>
          {pickupFamilies(design.kind, nStr).map(([name, keys]) => <MenuGroup key={name} label={name}>{keys.map((t) => (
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
                  <Row label="Type" wide basis={<Basis kind={def.basis} text={def.isCustom ? PICKUP_HOW.custom : PICKUP_HOW.type} />}><select value={p.type} aria-label="Pickup type" onChange={(e) => setItem('pickups', p.id, { type: e.target.value, depth: PICKUPS[e.target.value].depth, rout: null, legExtra: 0 })}>{pickupFamilies(design.kind, nStr).map(([name, keys]) => <optgroup key={name} label={name}>{keys.map((k) => <option key={k} value={k}>{PICKUPS[k].label}</option>)}</optgroup>)}</select></Row>
                  {routChoices(p.type).length > 0 && <Row label="Rout" wide htmlFor={`pu-rout-${p.id}`}><select id={`pu-rout-${p.id}`} data-k="pickup-rout" value={p.rout || ''} onChange={(e) => { const rout = e.target.value || null, r = routOf({ ...p, rout }); setItem('pickups', p.id, { rout, depth: r.depth, legExtra: r.legExtra || 0 }); }}>
                    <option value="">{def.basis === 'shop' ? 'Black Chapel template' : 'Warmoth'}: {(() => { const b = bbox(def.route(p)); return `${b.w.toFixed(1)} x ${b.h.toFixed(1)} mm`; })()}</option>{routChoices(p.type).map((q) => <option key={q.value} value={q.value}>{q.label}</option>)}
                  </select></Row>}
                  <Row label="Center, from scale line" htmlFor={`pu-y-${p.id}`}><Len id={`pu-y-${p.id}`} units={u} value={p.y} min={-50} max={400} onChange={(v) => setItem('pickups', p.id, { y: v })} /></Row>
                  <Row label="Off centerline" htmlFor={`pu-x-${p.id}`}><Len id={`pu-x-${p.id}`} units={u} value={p.x} min={-150} max={150} onChange={(v) => setItem('pickups', p.id, { x: v })} /></Row>
                  {!def.fixedAngle && <Row label="Slant"><Num value={p.angle * DEG} step={1} digits={1} suffix="°" min={-45} max={45} onChange={(v) => setItem('pickups', p.id, { angle: v / DEG })} /></Row>}
                  {def.hasFlip && <Row label=""><Check checked={p.flip} onChange={(v) => setItem('pickups', p.id, { flip: v })}>{def.flipLabel || 'Wiring tab toward the neck'}</Check></Row>}
                  {def.isCustom && <>
                    <Row label="Cavity length"><Len units={u} value={p.len} min={5} max={200} onChange={(v) => setItem('pickups', p.id, { len: v })} /></Row>
                    <Row label="Cavity width"><Len units={u} value={p.wid} min={5} max={120} onChange={(v) => setItem('pickups', p.id, { wid: v })} /></Row>
                    <Row label="Corner radius"><Len units={u} value={p.rad} min={0} max={60} onChange={(v) => setItem('pickups', p.id, { rad: v })} /></Row>
                  </>}
                  <Row label="Cavity depth" htmlFor={`pu-d-${p.id}`} basis={<Basis kind={def.isCustom ? 'assumed' : def.depthBasis || 'published'} text={def.tube ? PICKUP_HOW.tube : PICKUP_HOW.depth} />}><Len id={`pu-d-${p.id}`} units={u} value={p.depth} min={1} max={60} onChange={(v) => setItem('pickups', p.id, { depth: v })} /></Row>
                  {def.hang && g.plates.some((q) => q.open.some((o) => o.pickup === p.id)) && <Row label=""><Check checked={p.hang !== false} onChange={(v) => setItem('pickups', p.id, { hang: v })}>Hangs from the pickguard, with screw holes in it</Check></Row>}
                  {def.pieces && <Row label="Leg pockets, extra depth" basis={<Basis kind="assumed" text={PICKUP_HOW.legs} />}><Len units={u} value={p.legExtra} min={0} max={30} onChange={(v) => setItem('pickups', p.id, { legExtra: v })} /></Row>}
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
        <ControlsPanel design={design} g={g} sel={sel} setSel={setSel} change={change} onImportPlate={onImportPlate} onLay={onLay} />
      </>
    ),
    body: () => (
      <>
        {(() => {
          const bd = design.body.binding, topOn = design.body.roundTopOn !== false, backOn = design.body.roundBackOn !== false;
          const setB = (patch) => set('body', { binding: { ...bd, ...patch } });
          const size = (text) => <Basis kind="assumed" text={text} />;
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
              <CarvePanel design={design} g={g} sel={sel} setSel={setSel} change={change} edit={edit} begin={begin} commit={commit} />
              <Group id="cont-binding" title="Binding channel around the top edge" check={{ checked: bd.on, onChange: (v) => setB({ on: v }) }}>

              {bd.on && <Row label="Channel width" htmlFor="bind-w" basis={size('Measure the thickness of your binding strip.')}><Len id="bind-w" units={u} value={bd.width} min={0.5} max={10} onChange={(v) => setB({ width: v })} /></Row>}
              {bd.on && <Row label="Channel depth" htmlFor="bind-d" basis={size('Measure the height of your binding strip.')}><Len id="bind-d" units={u} value={bd.depth} min={0.5} max={design.body.thickness - 3} onChange={(v) => setB({ depth: v })} /></Row>}
              {bd.on && <Row label="Shown as" wide htmlFor="bind-m"><select id="bind-m" value={bd.material || 'cream'} onChange={(e) => setB({ material: e.target.value })}>{BINDING_MATERIALS.map(([k, t]) => <option key={k} value={k}>{t}</option>)}</select></Row>}
              <Tip>Turn this on for a ledge around the top edge that your binding glues into. Measure your binding strip and match both sizes. The files hold the channel, not the binding.</Tip>
              {bd.on && <p className="note">Not on the routing templates.</p>}
              </Group>
              {/* the bevel around the top edge, and the same around the back edge (backside.js) */}
              {(design.body.carve.on ? [true] : [false, true]).map((back) => {
                const keys = bevelKeys(back), eb = design.body[keys.store], made = g[keys.made], id = (k) => (back ? 'bb-' : 'eb-') + k, word = back ? 'back' : 'top', line0 = { kind: 'outline', of: 'bevel', ...(back ? { id: 'back' } : {}) };
                const setE = (patch) => set('body', { [keys.store]: { ...eb, ...patch } });
                const strip = (text) => <Basis kind="assumed" text={text} />;
                const narrow = made ? made.handles.filter((h) => h.width < h.asked - 0.05).length : 0;
                const shallow = made ? made.handles.filter((h) => h.depth < h.askedDepth - 0.05).length : 0;
                // the point of the inner line that is picked on the drawing
                const picked = !!(sel && sel.of === 'bevel' && (sel.id === 'back') === back && made), line = picked ? eb.line || drawnLine(back ? asBack(design) : design, made) : null, j = line && sel.kind === 'node' && sel.i < line.nodes.length ? sel.i : -1, node = j >= 0 ? line.nodes[j] : null;
                const setNode = (fn) => change((d) => { const e = d.body[keys.store], l = e.line || line; return { ...d, body: { ...d.body, [keys.store]: { ...e, line: { ...l, nodes: l.nodes.map((q, k) => (k === j ? fn(q) : q)) } } } }; });
                const edgeAt = node ? distToPoly(node, g.outline) : null, off = node ? (node.seat ? 0 : edgeAt.d) : 0;
                // a width typed for a point moves it straight in from the nearest place on the body's edge
                const setOff = (v) => setNode((q) => { const { seat, ...rest } = q, at = distToPoly(q, g.outline); let nx = q.x - at.x, ny = q.y - at.y, l = Math.hypot(nx, ny); if (l < 0.2) { const a = g.outline[at.i], b = g.outline[(at.i + 1) % g.outline.length], m = Math.hypot(b.x - a.x, b.y - a.y) || 1; nx = -(b.y - a.y) / m; ny = (b.x - a.x) / m; l = 1; if (!pointInPoly({ x: at.x + nx, y: at.y + ny }, g.outline)) { nx = -nx; ny = -ny; } } const mid = line.symmetric && (j === 0 || j === line.nodes.length - 1); return v < 0.05 ? { ...rest, x: at.x, y: at.y, seat: true } : { ...rest, x: mid ? 0 : at.x + (nx / l) * v, y: at.y + (ny / l) * v }; });
                const varied = !!eb.line || !back && design.outline.nodes.some((q) => q.bw !== undefined || q.bd !== undefined), clear = (q) => { const { bw, bd: depthHere, ...rest } = q; return rest; };
                return (
                  <Group key={word} id={back ? 'cont-backbevel' : 'cont-bevel'} title={`Bevel around the ${word} edge`} check={{ checked: eb.on, onChange: (v) => { setE({ on: v }); setSel(v ? line0 : null); } }}>
                {!eb.on && <Tip>Turn this on for a bevel carved around the {word}. Then drag the brown {back ? 'dashed ' : ''}line on the drawing to set where it starts.</Tip>}
                    {eb.on && !eb.line && <Row label="Width" htmlFor={id('width')}><Len id={id('width')} units={u} value={eb.width} min={0} max={150} onChange={(v) => setE({ width: v })} /></Row>}
                    {eb.on && <Row label="Depth at the body edge" htmlFor={id('drop')}><Len id={id('drop')} units={u} value={eb.drop} min={0} max={design.body.thickness - 3} onChange={(v) => setE({ drop: v })} /></Row>}
                    {eb.on && <Row label="How far the bevel is rolled" htmlFor={id('roll')}><Num id={id('roll')} value={Math.round((eb.roll || 0) * 100)} min={0} max={100} step={5} suffix="%" onChange={(v) => setE({ roll: v / 100 })} /></Row>}
                    {eb.on && <div className="addrow"><button className={'btn small' + (picked ? ' on' : '')} data-k={back ? 'backbevel-line' : 'bevel-line'} onClick={() => setSel(picked ? null : line0)}>{picked ? 'Done with the inner line' : 'Reshape the inner line'}</button>{varied && <button className="btn small" onClick={() => { change((d) => ({ ...d, outline: back ? d.outline : { ...d.outline, nodes: d.outline.nodes.map(clear) }, body: { ...d.body, [keys.store]: { ...d.body[keys.store], line: null } } })); setSel(line0); }}>One width all the way around</button>}</div>}
                    {node && (
                      <div className="card sel" data-k={id('point')}>
                        <Row label="This point: in from the edge" htmlFor={id('pt-w')}><Len id={id('pt-w')} units={u} value={off} min={0} max={200} onChange={setOff} /></Row>
                        <Row label="This point: depth at the edge" htmlFor={id('pt-d')}><Len id={id('pt-d')} units={u} value={node.bd !== undefined ? node.bd : eb.drop} min={0} max={design.body.thickness - 3} onChange={(v) => setNode((q) => ({ ...q, bd: v }))} /></Row>
                        {node.bd !== undefined && <div className="addrow"><button className="btn small" onClick={() => setNode(clear)}>Use the general depth here</button></div>}
                      </div>
                    )}
                    {eb.on && <Tip>Click the brown {back ? 'dashed ' : ''}line to show its points. Drag them, or double-click the line to add one. Pick a point to give it its own depth here.</Tip>}
                    {eb.on && <Tip><b>To make the bevel taper to nothing</b>, drag a point onto the body’s edge. <b>Rolled 0%</b> is a flat bevel; <b>100%</b> curves down from the {word} and steepens toward the edge.</Tip>}
                    {eb.on && made && made.lost && <p className="note" style={{ color: 'var(--torch)' }}>The line you drew folds back on itself, so it cannot be used: the bevel shown is the even one. Undo, or move the points back into order.</p>}
                    {eb.on && narrow > 0 && <p className="note">At {narrow} {narrow === 1 ? 'point' : 'points'} the bevel is held narrower than asked, because the body has no room for more there (a horn tip, a corner or a tight curve).</p>}
                    {eb.on && shallow > 0 && <p className="note">At {shallow} {shallow === 1 ? 'point' : 'points'} the depth is held to three times the width there, so the bevel is never steeper than that.</p>}
                    {eb.on && made && made.crosses && <p className="note" style={{ color: 'var(--torch)' }}>The inner line crosses itself. Make the bevel narrower where the outline turns tightly; it cannot be cut as drawn.</p>}
                    {!back && eb.on && <Row label=""><Check checked={!!eb.purfling} onChange={(v) => setE({ purfling: v })}>Purfling channel along the inner line</Check></Row>}
                    {!back && eb.on && eb.purfling && <Row label="Purfling width" htmlFor="pf-w" basis={strip('Measure the thickness of your purfling strip.')}><Len id="pf-w" units={u} value={eb.purflingWidth} min={0.3} max={10} onChange={(v) => setE({ purflingWidth: v })} /></Row>}
                    {!back && eb.on && eb.purfling && <Row label="Purfling depth" htmlFor="pf-d" basis={strip('Measure the height of your purfling strip.')}><Len id="pf-d" units={u} value={eb.purflingDepth} min={0.3} max={design.body.thickness - 3} onChange={(v) => setE({ purflingDepth: v })} /></Row>}
                    {!back && eb.on && eb.purfling && <Tip>Cut this groove from the CNC vectors. It runs just inside the bevel’s inner line, all the way around.</Tip>}
                    {!back && eb.on && eb.purfling && <p className="note">The purfling channel is not in the saved 3D model.</p>}
                    {eb.on && <Tip>Carve this by hand, or cut it from the 3D model. The routing templates have dashed slots to scribe its inner line through.{back ? '' : ' It takes the place of the binding channel, so turn it off if you want binding.'}</Tip>}
                  </Group>
                );
              })}
              <BevelSections design={design} g={g} sel={sel} setSel={setSel} change={change} />
            </>
          );
        })()}
        {(() => {
          const setC = (key, patch) => change((d) => ({ ...d, contours: { ...d.contours, [key]: { ...d.contours[key], ...patch } } }));
          const a = design.contours.arm, b = design.contours.belly;
          return (
            <>
              {!design.body.carve.on && <Group id="cont-arm" title="Arm bevel on the top" check={{ checked: a.on, onChange: (v) => setC('arm', { on: v }) }}>
                {!a.on && <Tip>Turn this on for a slanted cut where your forearm rests. Then drag its two blue squares on the drawing.</Tip>}
              {a.on && <Row label="Depth at the body edge" htmlFor="arm-drop"><Len id="arm-drop" units={u} value={a.drop} min={1} max={design.body.thickness - 3} onChange={(v) => setC('arm', { drop: v })} /></Row>}
              {a.on && (() => {
                const made = bevelPlane(a, g.outline, g.centroid, design.body.thickness - 3);
                const rollNow = made ? Math.round(made.roll * 100) : 0;
                return (
                  <>
                    <Row label="How far the cut is rolled" htmlFor="arm-roll"><Num id="arm-roll" value={rollNow} min={0} max={100} step={5} suffix="%" onChange={(v) => setC('arm', { roll: v / 100 })} /></Row>
                    {rollNow < 100 && <Row label="Blend where it meets the top" htmlFor="arm-blend"><Len id="arm-blend" units={u} value={a.blend || 0} min={0} max={2000} onChange={(v) => setC('arm', { blend: v })} /></Row>}
                    <Row label=""><Check checked={!!a.bounded} onChange={(v) => setC('arm', { bounded: v })}>Keep the cut between the two squares</Check></Row>
                    {a.bounded && <Row label="Run-out at each end" htmlFor="arm-fade"><Len id="arm-fade" units={u} value={a.fade || 0} min={0} max={500} onChange={(v) => setC('arm', { fade: v })} /></Row>}
                    <Tip>Drag the two blue squares to place the cut. It is what a wide flat sander leaves: straight along the dashed line, and curved across it.</Tip>
                    <Tip><b>Rolled 100%</b> leaves the top with no crease. <b>0%</b> is a flat cut with a crease{rollNow < 100 ? <>, which <b>Blend</b> rounds over{made && (a.blend || 0) > made.blend + 1e-6 ? <> (held to {fmtWithUnit(made.blend, u)} here, the most that fits)</> : null}</> : null}.{a.bounded ? <> <b>Run-out</b> is how far each end takes to fade out; 0 stops it square{made && (a.fade || 0) > made.fade + 1e-6 ? <> (held to {fmtWithUnit(made.fade, u)}, half the line)</> : null}.</> : null}</Tip>
                  </>
                );
              })()}
              </Group>}
              <Group id="cont-belly" title="Belly cut on the back" check={{ checked: b.on, onChange: (v) => { setC('belly', { on: v }); if (v) setSel({ kind: 'bevel', id: 'belly' }); } }}>
                {!b.on && <Tip>Turn this on for a hollow in the back where the body sits against your ribs. Then drag its three blue squares on the drawing.</Tip>}
              {b.on && <Row label="Depth at its center" htmlFor="belly-drop"><Len id="belly-drop" units={u} value={b.drop} min={1} max={design.body.thickness - 3} onChange={(v) => setC('belly', { drop: v })} /></Row>}
              {b.on && <Row label="Length" htmlFor="belly-len"><Len id="belly-len" units={u} value={b.len} min={20} max={500} onChange={(v) => setC('belly', { len: v })} /></Row>}
              {b.on && <Row label="Reach into the body" htmlFor="belly-reach"><Len id="belly-reach" units={u} value={b.reach} min={5} max={300} onChange={(v) => setC('belly', { reach: v })} /></Row>}
              {b.on && <Row label="Turned from the centerline" htmlFor="belly-angle"><Num id="belly-angle" value={Math.round(((b.angle || 0) * 180) / Math.PI * 10) / 10} min={-90} max={90} step={1} digits={1} suffix="°" onChange={(v) => setC('belly', { angle: (v * Math.PI) / 180 })} /></Row>}
              {b.on && <Row label="Blend at the rim" htmlFor="belly-blend" basis={<Basis kind="assumed" text="Set how softly the hollow meets the back. Higher is softer." />}><Len id="belly-blend" units={u} value={b.blend || 0} min={0} max={2000} onChange={(v) => setC('belly', { blend: v })} /></Row>}
              {b.on && (() => {
                const made = bellyDish(b, design.body.thickness - 3);
                return <Tip>Put the middle blue square on the body’s edge. Drag the end square to lengthen or turn the cut, and the side square to widen it.{made && (b.blend || 0) > made.blend + 1e-6 ? <> The blend is held to {fmtWithUnit(made.blend, u)}, the most this cut takes.</> : null}{made && made.blend > 0 ? ' Judge the rim by the saved 3D model: the 3D view shows it only closely.' : ''}</Tip>;
              })()}
              </Group>
              <HeelPanel design={design} g={g} sel={sel} setSel={setSel} change={change} edit={edit} begin={begin} commit={commit} />
              {(a.on || b.on) && <p className="note pad">Contours are carved by hand. The templates have dashed slots to scribe the lines through, and the depths to work to.</p>}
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
          <button className="btn block" data-k="open-aspire" onClick={onAspire}>Cut it on a CNC router…</button>
          <Tip>Choose Routing templates to cut patterns and rout along them by hand. Choose the CNC files if a machine cuts your pockets or carves your contours. The last button sets up the whole cutting job, as G-code or for Vectric Aspire.</Tip>
        </Group>
        {live && <Group id="out-board" title="Fretboard" fixed>
          <button className="btn block" data-k="out-board" onClick={fretboard.files}>Fretboard files…</button>
          <Tip>Open this to save the fretboard’s drawing, 3D model, fret table and Vectric file.</Tip>
        </Group>}
        <Group id="out-bits" title="Router bits" defaultOpen>
        {toolRows('outline', 'Body outline')}
        {toolRows('cavity', 'Cavities and neck pocket')}
        </Group>
        <Group id="out-pocket" title="Templates to make" defaultOpen>
        <Row label="Made as" wide>
          <Seg wide label="Templates to make" value={tool.layout} onChange={(v) => change((d) => ({ ...d, tooling: { ...d.tooling, layout: v } }))}
            options={[{ value: 'set', label: 'Cavities and outline apart' }, { value: 'one', label: 'All in one' }]} />
        </Row>
        <Tip>{tool.layout === 'one'
          ? 'When you trim the body outline, stop at each side of the neck pocket’s notch: following it would cut the pocket right through the body.'
          : 'Rout the cavities first. Start the bit for the neck pocket in the open part past the body, then change to the outline template on the same dowels.'}</Tip>
        <Row label="Lines to scribe" wide>
          <Seg wide label="Lines to scribe" value={tool.marks} onChange={(v) => change((d) => ({ ...d, tooling: { ...d.tooling, marks: v } }))}
            options={[{ value: 'one', label: 'Both sides on one' }, { value: 'two', label: 'Back on its own' }]} />
        </Row>
        <Tip>{tool.marks === 'two' ? 'The belly cut and other lines for the back get a template of their own, with its lettering up when it lies on the back.' : 'Turn the outline template over for the back. Long dashes are for the front, short dashes for the back, and each label says which.'}</Tip>
        {g.carve && !g.carve.why && <Check checked={tool.carveSteps} onChange={(v) => change((d) => ({ ...d, tooling: { ...d.tooling, carveSteps: v } }))}>A template for each step of the carved top</Check>}
        {g.carve && !g.carve.why && tool.carveSteps && <Tip>Rout the pockets first. Then work from template 1 up, each time cutting the wood outside the shape to the depth it says. Where a template has lost its dowel holes, line up its centerline and hold it with tape. Sand the steps away last.</Tip>}
        </Group>
        <Group id="out-pins" title="Dowel holes" check={{ checked: dowels.length > 0, onChange: (v) => change((d) => ({ ...d, tooling: { ...d.tooling, regHoles: v ? null : [] } })) }}>
        {!dowels.length && <Tip>Turn this on for two holes that every template shares, so each one goes back in the same place on the wood.</Tip>}
        {dowels.length > 0 && <>
          <Row label="Placed" wide>
            <Seg wide label="Where the dowels go" value={onTabs(design) ? 'tabs' : 'body'} onChange={(v) => change((d) => ({ ...d, tooling: { ...d.tooling, dowelPlace: v, regHoles: null } }))}
              options={[{ value: 'body', label: 'In the body' }, { value: 'tabs', label: 'On tabs outside it' }]} />
          </Row>
          <Row label="Dowel diameter" basis={<Basis kind="shop" text="Use the diameter of the dowels or pins you have." />}><Len units={u} value={tool.regPin} min={1} max={15} onChange={(v) => change((d) => ({ ...d, tooling: { ...d.tooling, regPin: v } }))} /></Row>
          <p className="note" data-k="dowel-note">{onTabs(design) ? 'The body keeps two tabs until everything is routed. Saw them off last.' : dowels.every((q) => isHidden(q, g)) ? (g.plates.length ? 'Both will be hidden by the hardware or pickguard.' : 'Both will be hidden by the hardware.') : dowels.some((q) => isHidden(q, g)) ? 'One will be hidden. Plug the other, or drag it under something that covers it.' : 'Neither is under a pickguard or the bridge. Plug them, drag them under something that covers them, or put them on tabs outside the body.'}</p>
          {tab !== 'design' && <button className="btn small" onClick={() => go('design')}>Move them on the drawing</button>}
          {tool.regHoles && <button className="btn small" onClick={() => change((d) => ({ ...d, tooling: { ...d.tooling, regHoles: null } }))}>Let the app choose the spots</button>}
          {!tool.regHoles && <button className="btn small" onClick={() => change((d) => ({ ...d, tooling: { ...d.tooling, regHoles: dowelsOf(d) } }))}>Keep these spots</button>}
          <Tip>{onTabs(design) ? 'Use a blank with room for both tabs. Drag a blue crosshair along the edge to move its tab, away from the neck pocket.' : 'Drag the two blue crosshairs to spots that hardware or a pickguard will cover. With no pickguard to hide them, choose tabs.'} Once you have cut a template, press Keep these spots, so later ones match it.</Tip>
        </>}
        </Group>
        <Group id="out-extra" title="Add-on templates" defaultOpen={tool.extras.length > 0}>
          <Row label="For a pickup" htmlFor="addon-pickup" wide>
            {design.pickups.length > 1 && <select aria-label="Where the pickup goes" id="addon-place" value={design.pickups.some((p) => p.id === addAt) ? addAt : design.pickups[0].id} onChange={(e) => setAddAt(e.target.value)}>
              {design.pickups.slice().sort((a, b) => b.y - a.y).map((p) => <option key={p.id} value={p.id}>{pickupPlace(design, p.id)}</option>)}
            </select>}
            <select id="addon-pickup" value="" disabled={!design.pickups.length} onChange={(e) => e.target.value && addExtra({ kind: 'pickup', at: design.pickups.some((p) => p.id === addAt) ? addAt : design.pickups[0].id, type: e.target.value })}>
              <option value="">{design.pickups.length ? 'Add…' : 'No pickups yet'}</option>
              {pickupFamilies(design.kind, nStr).map(([name, keys]) => <optgroup key={name} label={name}>{keys.filter((k) => k !== 'custom').map((k) => <option key={k} value={k}>{PICKUPS[k].label.replace(' pickup', '')}</option>)}</optgroup>)}
            </select>
          </Row>
          <Row label="For a bridge" htmlFor="addon-bridge" wide>
            <select id="addon-bridge" value="" onChange={(e) => e.target.value && addExtra({ kind: 'bridge', type: e.target.value })}>
              <option value="">Add…</option>
              {bridgeFamilies(design.kind, nStr, isHeadless(design)).map(([name, keys]) => [name, keys.filter((k) => !/Own$/.test(k) && !BRIDGES[k].headless)]).filter(([, keys]) => keys.length).map(([name, keys]) => <optgroup key={name} label={name}>{keys.map((k) => <option key={k} value={k}>{BRIDGES[k].label}</option>)}</optgroup>)}
            </select>
          </Row>
          {tool.extras.map((e) => <div className="row" key={e.id} data-k="addon"><span>{e.kind === 'pickup' && !design.pickups.some((p) => p.id === e.at) ? `${PICKUPS[e.type].label}: its pickup is gone, so it is left out` : addOnName(design, e)}</span>
            <button className="btn small" aria-label={`Remove ${addOnName(design, e)}`} onClick={() => change((d) => ({ ...d, tooling: { ...d.tooling, extras: d.tooling.extras.filter((q) => q.id !== e.id) } }))}>Remove</button></div>)}
          {tool.extras.length > 0 && !dowels.length && <p className="note">Turn on the dowel holes above, or these have nothing to line up on.</p>}
          <Tip>Pick another pickup or bridge you may want in this body. Each gets a small template of its own that sits on the same dowels.</Tip>
        </Group>
        <Group id="out-more" title="Kerf and wall thickness">
        <Row label="Laser kerf" htmlFor="kerf" basis={<Basis kind="assumed" text="Cut a test square, measure how much smaller it comes out than it was drawn, and type that here. Leave it at 0 to cut on the line." />}><Len id="kerf" units={u} value={tool.kerf} min={0} max={2} onChange={(v) => change((d) => ({ ...d, tooling: { ...d.tooling, kerf: v } }))} /></Row>
        <Row label="Minimum wall to flag" htmlFor="minwall" basis={<Basis kind="assumed" text="Set the least wood you will accept beside or under a cavity. The build checks warn below it." />}><Len id="minwall" units={u} value={tool.minWall} min={0} max={40} onChange={(v) => change((d) => ({ ...d, tooling: { ...d.tooling, minWall: v } }))} /></Row>
        </Group>
      </>
    ),
  };

  return stages[step] ? stages[step]() : null;
}