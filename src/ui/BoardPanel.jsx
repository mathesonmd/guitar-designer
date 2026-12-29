import React from 'react';
import { Group, Tip, Facts } from './panelkit.jsx';
import { Len, Num, Seg, Check, Row, Basis, memory } from './widgets.jsx';
import { STRING_SETS, RADIUS_PRESETS, UNIT_PER_IN, gaugesFor } from '../fretboard/engine.js';
import { mmPer, presetPatch, PRESET_NAMES, GUITAR_PRESETS } from '../fretboard/board.js';
import { END_START, endOf } from '../fretboard/ends.js';
import { BINDING_MATERIALS } from '../data/binding.js';
import { BOARD_HOW } from '../data/howto.js';
import { fmtLen, unitLabel } from '../core/units.js';
import OwnInlays from './OwnInlays.jsx';

const WIRE = [[0.04, 'Narrow, 0.040 in'], [0.053, 'Narrow, 0.053 in'], [0.065, 'Narrow, 0.065 in'], [0.078, 'Medium, 0.078 in'], [0.084, 'Medium, 0.084 in (Jescar FW47104)'], [0.09, 'Medium, 0.090 in'], [0.1, 'Wide, 0.100 in'], [0.11, 'Wide, 0.110 in (Jescar FW57110)']];
const BRIDGE = [['none', 'None'], ['strat6', 'Fender 6-screw tremolo'], ['strat2', 'Fender 2-point tremolo'], ['tom', 'Tune-o-matic and stopbar'], ['hardtail', 'Hardtail, strings through the body'], ['custom', 'Your own…']];
const how = (key) => <Basis kind="assumed" text={BOARD_HOW[key]} />;
const roundStart = <Basis kind="shop" text={BOARD_HOW.endRound} />;
const curveStart = how('endCurve');
const r6 = (v) => Math.round(v * 1e6) / 1e6;

// Every setting of the fretboard. `p` holds them (see fretboard/board.js), `d` is the drawing they give, `u`
// the unit on screen, and `set(patch)` records one change. On a guitar (`guitar` is set) what the guitar
// decides is left out: the number of strings, the bridge, and the two kinds not built there yet.
export default function BoardPanel({ p, d, u, set, guitar }) {
  const k = mmPer(p.units), uw = unitLabel(u), digits = u === 'mm' ? 3 : 4;
  const L = (v) => `${fmtLen(v * k, u, u === 'mm' ? 2 : 3)} ${uw}`;
  // plain functions (not components) so the boxes keep focus while typing
  const len = (key, label, o = {}) => (
    <Row label={label} htmlFor={`fb-${key}`} basis={o.basis}>
      <Len id={`fb-${key}`} units={u} digits={digits} value={(o.show ? o.show(p[key]) : p[key]) * k} min={o.min === undefined ? 0 : o.min} max={o.max || 2000} onChange={(mm) => set({ [key]: r6(o.read ? o.read(mm / k) : mm / k) })} />
    </Row>
  );
  const num = (key, label, min, max, o = {}) => <Row label={label} htmlFor={`fb-${key}`} basis={o.basis}><Num id={`fb-${key}`} value={p[key]} min={min} max={max} step={o.step || 1} digits={o.digits || 0} suffix={o.suffix} onChange={(v) => set({ [key]: o.digits ? v : Math.round(v) })} /></Row>;
  const tick = (key, label) => <Row label=""><Check id={`fb-${key}`} checked={p[key]} onChange={(v) => set({ [key]: v })}>{label}</Check></Row>;
  const pick = (key, label, options) => <Row label={label} wide htmlFor={`fb-${key}`}><select id={`fb-${key}`} value={p[key]} onChange={(e) => set({ [key]: e.target.value })}>{options.map(([v, t]) => <option key={v} value={v}>{t}</option>)}</select></Row>;
  const seg = (key, label, options) => <Row label={label}><Seg label={label} value={p[key]} onChange={(v) => set({ [key]: v })} options={options.map(([value, l]) => ({ value, label: l }))} /></Row>;

  const n = p.numStrings, gaps = Math.max(1, n - 1), margins = p.overhangBass + p.overhangTreble, info = d.info;
  const by = (mode) => ({ show: (v) => (mode === 'center' ? v / gaps : mode === 'edge' ? v + margins : v), read: (v) => (mode === 'center' ? v * gaps : mode === 'edge' ? Math.max(0, v - margins) : v) });
  const end = endOf(d, p), multi = p.scaleMode === 'multi', gauges = gaugesFor(p), wire = WIRE.find(([w]) => Math.abs((w * 25.4) / k - p.fretWireWidth) < 1e-3);
  // An acoustic guitar's two numbers (where its neck joins the body, and its bridge pins) stay out of the way until asked for
  const [acoustic, setAcousticNow] = React.useState(() => !!memory.get('bcs.gd.acoustic', false));
  const setAcoustic = (v) => { setAcousticNow(v); memory.set('bcs.gd.acoustic', v); };
  const setPreset = (name) => {
    const q = presetPatch(name, p.units);
    if (guitar) { delete q.saddleSpread; delete q.numStrings; }
    set(q);
  };
  return (
    <>
      <Group id="fb-size" title="Scale and strings" defaultOpen>
        {!(guitar && guitar.bass) && <Row label="Start from" wide htmlFor="fb-preset" basis={how('preset')}>
          <select id="fb-preset" value="" onChange={(e) => { if (e.target.value) setPreset(e.target.value); }}>
            <option value="">Choose a common fretboard…</option>
            {(guitar ? (guitar.bass ? [] : GUITAR_PRESETS) : PRESET_NAMES).map((name) => <option key={name} value={name}>{name}</option>)}
          </select>
        </Row>}
        {!guitar && num('numStrings', 'Strings', 1, 18)}
        {num('numFrets', 'Frets', 1, guitar ? 27 : 48)}
        {!guitar && <Row label="Scale lengths"><Seg label="Scale lengths" value={p.scaleMode} onChange={(v) => set({ scaleMode: v })} options={[{ value: 'single', label: 'One' }, { value: 'multi', label: 'Two (fanned)' }]} /></Row>}
        {len('scaleTreble', multi ? 'Scale, treble side' : 'Scale length', { min: 25 })}
        {multi && len('scaleBass', 'Scale, bass side', { min: 25 })}
        {multi && <Row label="Fret that runs straight across" htmlFor="fb-perp"><Num id="fb-perp" value={Math.min(info.perpFret, 99)} min={0} max={48} step={1} digits={1} onChange={(v) => set({ perpDistance: r6(Math.min(0.9999, 1 - Math.pow(2, -v / 12))) })} /></Row>}
        {multi && <Tip>Pick the fret that stays square to the neck. 0 keeps the nut straight; 12 keeps the octave straight.</Tip>}
        {tick('zeroFret', 'Zero fret')}
        {tick('fretless', 'Fretless (no slots)')}
        {!guitar && seg('handed', 'Made for', [['right', 'Right hand'], ['left', 'Left hand']])}
        {guitar && <Tip>Change these here or under Neck: the other follows. For fanned frets, a left-handed fretboard or another number of strings than this instrument has, use “Fretboard only” at the top of the screen.</Tip>}
      </Group>

      <Group id="fb-width" title="Width and string spacing" defaultOpen>
        {pick('nutAdjustBy', 'Spacing at the nut, measured', [['outer', 'Between the two outer strings'], ['center', 'From each string to the next'], ['edge', 'Across the whole fretboard']])}
        {len('nutSpread', 'At the nut', { ...by(p.nutAdjustBy), basis: how(p.nutAdjustBy === 'edge' ? 'nutSpreadWhole' : p.nutAdjustBy === 'center' ? 'nutSpreadEach' : 'nutSpread') })}
        {pick('bridgeAdjustBy', 'Spacing at the bridge, measured', [['outer', 'Between the two outer strings'], ['center', 'From each string to the next'], ['edge', 'Across the whole width']])}
        {len('saddleSpread', 'At the bridge', { ...by(p.bridgeAdjustBy), basis: guitar ? undefined : how(p.bridgeAdjustBy === 'edge' ? 'saddleSpreadWhole' : p.bridgeAdjustBy === 'center' ? 'saddleSpreadEach' : 'saddleSpread') })}
        {guitar && guitar.saddleSpread > 0 && Math.abs(p.saddleSpread * k - guitar.saddleSpread) > 0.05 && (
          <><p className="note">This guitar’s bridge spaces its outer strings {fmtLen(guitar.saddleSpread, u)} {uw} apart.</p>
            <div className="addrow"><button className="btn small" data-k="fb-bridge" onClick={guitar.useBridge}>Set it out for this bridge</button></div></>
        )}
        {len('overhangBass', 'Margin beside the bass string', { basis: how('overhangBass') })}
        {len('overhangTreble', 'Margin beside the treble string', { basis: how('overhangTreble') })}
        {len('spaceAfterLast', 'Past the last fret', { basis: how('spaceAfterLast') })}
        <Facts title="Finished width" items={[['Nut', L(info.nutWidth + bind(p))], ['12th fret', L(info.width12 + bind(p))], ['Last fret', L(info.lastWidth + bind(p))], ['Length, end to end', L(info.boardLength)]]} />
        <Tip>Set the string spacing first, then the margins outside it. Together they give the finished widths above.</Tip>
        {guitar && <Tip>You can also type a width for the nut or the heel under Neck. The margins and the spacing at the nut change to fit it.</Tip>}
      </Group>

      <Group id="fb-frets" title="Frets and slots" hint={p.fretless ? 'fretless' : ''}>
        {pick('fretStyle', 'Drawn and cut as', [['slot', 'Slots for the fret’s tang'], ['wire', 'The width of the fret’s crown'], ['line', 'Single lines (no slots)']])}
        {p.fretStyle === 'wire' && <Row label="Fret wire" wide htmlFor="fb-wire"><select id="fb-wire" value={wire ? wire[0] : ''} onChange={(e) => e.target.value && set({ fretWireWidth: r6((+e.target.value * 25.4) / k) })}>{!wire && <option value="">Your own, {L(p.fretWireWidth)}</option>}{WIRE.map(([v, t]) => <option key={v} value={v}>{t}</option>)}</select></Row>}
        {p.fretStyle === 'wire' && len('fretWireWidth', 'Crown width')}
        {p.fretStyle !== 'line' && len('tangWidth', 'Slot width', { basis: how('tangWidth') })}
        {p.fretStyle !== 'line' && seg('slotEnds', 'Slot ends', [['radiused', 'Round'], ['square', 'Square']])}
        {p.fretStyle !== 'line' && tick('blindSlots', 'Stop the slots short of the edges')}
        {p.fretStyle !== 'line' && p.blindSlots && len('slotRelief', 'Short of each edge by', { basis: how('slotRelief') })}
        {pick('fretMethod', 'Fret positions', [['et', 'Equal temperament (12th root of 2)'], ['rule18', 'Rule of 18 (historical)'], ['constant', 'Divide by a number of your own']])}
        {p.fretMethod === 'constant' && num('fretConstant', 'Divide by', 2, 100, { step: 0.001, digits: 3 })}
        <Tip>Leave this on Equal temperament for a modern guitar. Use the Rule of 18 only to copy an old instrument.</Tip>
      </Group>

      <Group id="fb-inlays" title="Inlays" hint={{ none: 'none', dots: 'dots', blocks: 'blocks', trapezoids: 'trapezoids', custom: 'your own' }[p.inlayStyle]}>
        {pick('inlayStyle', 'On the face', [['none', 'None'], ['dots', 'Dots'], ['blocks', 'Blocks'], ['trapezoids', 'Trapezoids'], ['custom', 'Your own shapes (from a file)']])}
        {p.inlayStyle === 'dots' && <>
          {len('inlayDotDia', 'Dot diameter', { basis: how('inlayDotDia') })}
          {pick('inlayDotAlign', 'Dots sit', [['center', 'On the centerline'], ['bass', 'Toward the bass edge'], ['treble', 'Toward the treble edge'], ['split', 'Bass edge up to the 12th fret, then treble']])}
          {p.inlayDotAlign !== 'center' && num('inlayEdgeInset', 'In from the edge', 0, 95, { suffix: '%' })}
          {len('inlayDoubleSpacing', 'Between double dots', { basis: how('inlayDoubleSpacing') })}
        </>}
        {(p.inlayStyle === 'blocks' || p.inlayStyle === 'trapezoids') && <>
          {len('inlayBlockInset', 'In from each edge', { basis: how('inlayBlockInset') })}
          {num('inlayBlockLen', 'Length, as a part of the fret gap', 0.1, 0.96, { step: 0.02, digits: 2, basis: how('inlayBlockLen') })}
          {p.inlayStyle === 'trapezoids' && <>
            <Row label="Wide end toward"><Seg label="Wide end toward" value={p.inlayTrapFlip ? 'nut' : 'bridge'} onChange={(v) => set({ inlayTrapFlip: v === 'nut' ? true : undefined })} options={[{ value: 'bridge', label: 'The bridge' }, { value: 'nut', label: 'The nut' }]} /></Row>
            {num('inlayTrapTaper', 'Narrow end, as a part of the wide end', 0.15, 1, { step: 0.05, digits: 2, basis: how('inlayTrapTaper') })}
          </>}
        </>}
        {p.inlayStyle === 'custom' && <OwnInlays p={p} d={d} u={u} set={set} />}
        {tick('inlaySideDots', 'Side dots')}
        {p.inlaySideDots && len('inlaySideDia', 'Side dot diameter', { basis: how('inlaySideDia') })}
        <Tip>Pick a style, then set its size. {p.inlayStyle === 'dots' && p.inlayDotAlign !== 'center' ? 'Go lower on “In from the edge” to move the dots closer to it. ' : ''}Side dots go in the bass edge.</Tip>
      </Group>

      <Group id="fb-radius" title="Radius and thickness" hint={Math.abs(p.radiusNut - p.radiusTail) < 1e-6 ? L(p.radiusNut) : 'compound'}>
        <Row label="Common radius" wide htmlFor="fb-radius">
          <select id="fb-radius" value="" onChange={(e) => { const r = RADIUS_PRESETS[e.target.value], c = UNIT_PER_IN[p.units]; if (r) set({ radiusNut: Math.round(r.n * c * 1e4) / 1e4, radiusTail: Math.round(r.t * c * 1e4) / 1e4 }); }}>
            <option value="">Choose a radius…</option>{Object.keys(RADIUS_PRESETS).map((name) => <option key={name} value={name}>{name}</option>)}
          </select>
        </Row>
        {len('radiusNut', 'Radius at the nut end', { basis: how('radiusNut'), max: 50000 })}
        {len('radiusTail', 'Radius at the other end', { basis: how('radiusTail'), max: 50000 })}
        {len('boardThickness', 'Thickness at its center', { basis: how('boardThickness'), min: 0.5 })}
        <Tip>Use the same radius at both ends for a plain radius, or two different ones for a compound radius. To cut it, use the 3D files: the flat drawing does not carry it.</Tip>
      </Group>

      <Group id="fb-nut" title="Nut">
        {seg('nutMount', 'The fretboard ends', [['flush', 'Behind the nut'], ['shelf', 'Further on']])}
        {p.nutMount === 'shelf' && len('spaceBeforeNut', 'Fretboard past the nut line', { basis: how('spaceBeforeNut') })}
        {len('nutThickness', 'Nut thickness', { basis: how('nutThickness') })}
        {p.zeroFret && len('nutZeroGap', 'Nut behind the zero fret by', { basis: how('nutZeroGap') })}
        <Tip>Choose “Further on” if your nut sits in a slot with wood behind it, or “Behind the nut” if the fretboard stops there.</Tip>
      </Group>

      <Group id="fb-end" title="End of the fretboard" hint={p.endShape === 'round' ? 'rounded corners' : p.endShape === 'curve' ? 'curved' : 'square'}>
        <Row label="Toward the bridge"><Seg label="End toward the bridge" value={p.endShape || 'square'} onChange={(v) => set(v === 'square' ? { endShape: undefined, endSize: undefined } : { endShape: v, endSize: r6(END_START[v] / k) })} options={[{ value: 'square', label: 'Square' }, { value: 'round', label: 'Round corners' }, { value: 'curve', label: 'Curved' }]} /></Row>
        {p.endShape === 'round' && len('endSize', 'Corner radius', { basis: roundStart })}
        {p.endShape === 'curve' && len('endSize', 'Curve, corner to middle', { basis: curveStart, min: -200 })}
        {end && end.held && <p className="note">Drawn with {L(end.size)}, the most that leaves the last fret its full width. More space after the last fret gives the end more room.</p>}
        <Tip>Set the space past the last fret first: the end’s shape stays inside it. A curve below 0 is hollow.{end && p.endShape ? ' Do not open this build file on the older, separate Fretboard Designer page: it would make the end square.' : ''}</Tip>
      </Group>

      <Group id="fb-binding" title="Binding" hint={p.bindingCompensate ? 'room left' : ''}>
        {tick('bindingCompensate', 'Cut the wood narrower to leave room for binding')}
        {len('bindingWidth', 'Binding thickness', { basis: how('bindingWidth') })}
        {p.bindingCompensate && <Row label="At the bridge end"><Seg label="At the bridge end" value={p.bindEnd ? 'around' : 'sides'} onChange={(v) => set({ bindEnd: v === 'around' ? true : undefined })} options={[{ value: 'sides', label: 'Sides only' }, { value: 'around', label: 'Goes around' }]} /></Row>}
        {pick('bindingMaterial', 'Shown as', BINDING_MATERIALS)}
        <Tip>Turn on the room for binding if you will add some: the wood is cut narrower so the finished size comes out as set. To run it around the end too, choose “Goes around”.</Tip>
      </Group>

      <Group id="fb-strings" title="Strings">
        {pick('stringSet', 'String set', [['none', 'None (thin lines)'], ...(STRING_SETS[n] || []).map((e) => [e[0], e[1]]), ['custom', 'Your own gauges…']])}
        {p.stringSet === 'custom' && <Row label="Gauges, treble to bass" wide htmlFor="fb-gauges"><GaugeBox value={p.customGauges} onChange={(v) => set({ customGauges: v })} /></Row>}
        {gauges && <p className="note">Drawn at their real thickness: {gauges.map((v) => +(v * 1000).toFixed(1)).join(' · ')}</p>}
        {!guitar && len('compTreble', 'Compensation, treble', { basis: how('compTreble'), min: -50 })}
        {!guitar && len('compBass', 'Compensation, bass', { basis: how('compBass'), min: -50 })}
        {!guitar && <Row label=""><Check id="fb-acoustic" checked={acoustic} onChange={setAcoustic}>Acoustic: neck joint and bridge pins</Check></Row>}
        {!guitar && acoustic && num('neckJoinFret', 'Neck joins the body at fret', 1, 48)}
        {!guitar && acoustic && len('bridgePinSetback', 'Bridge pins behind the saddle', { basis: how('bridgePinSetback') })}
        <Facts items={[['Outer strings at the nut', L(info.nutStringSpan)], ['Outer strings at the saddle', L(info.saddleStringSpan)], ...(!guitar && acoustic ? [[`Outer strings, fret ${info.joinFret}`, L(info.joinStringSpan)], [`Fretboard width, fret ${info.joinFret}`, L(info.joinWidth + bind(p))], ['Outer bridge pins', L(info.pinSpan)]] : [])]} />
        <Tip>{guitar ? 'Pick a string set to see the strings at their real thickness. Set the saddles’ distance behind the scale line under Bridge.' : 'Pick a string set to see the strings at their real thickness. Then set the compensation: the solid red line on the drawing is where the saddles go, and the dashed line is the scale length.'}</Tip>
      </Group>

      {!guitar && (
        <Group id="fb-bridge" title="Bridge holes" hint={p.bridge === 'none' ? '' : 'on the drawing'}>
          {pick('bridge', 'Bridge', BRIDGE)}
          {p.bridge !== 'none' && len('bridgeAlong', 'Moved toward the body by', { min: -200 })}
          {p.bridge === 'custom' && <>
            {num('bMountCount', 'Mounting holes', 0, 24)}
            {len('bMountSpacing', 'Between the outer two')}
            {len('bMountDia', 'Hole diameter')}
            {len('bMountSetback', 'Ahead of the saddles by', { min: -200 })}
            {tick('bStringThru', 'Holes for strings through the body')}
            {p.bStringThru && len('bStringBack', 'Behind the saddles by', { min: -200 })}
            {p.bStringThru && len('bStringDia', 'String hole diameter')}
            {tick('bBodyShow', 'Outline of the plate')}
            {p.bBodyShow && len('bBodyW', 'Plate width')}
            {p.bBodyShow && len('bBodyL', 'Plate length')}
          </>}
          {p.bridge !== 'none' && <p className="note">Measure your own bridge before you drill. These holes go into the DXF and SVG only when their contents are set to “everything”.</p>}
        </Group>
      )}
    </>
  );
}
// what the binding adds to the width of the wood
const bind = (p) => (p.bindingCompensate ? 2 * p.bindingWidth : 0);

// Typed text that is taken when the box is left, so a half-typed list is never drawn.
function GaugeBox({ value, onChange }) {
  const [text, setText] = React.useState(null);
  const done = () => { if (text !== null && text !== value) onChange(text); setText(null); };
  return <input id="fb-gauges" type="text" value={text === null ? value : text} placeholder="10, 13, 17, 26, 36, 46" onChange={(e) => setText(e.target.value)} onBlur={done} onKeyDown={(e) => { if (e.key === 'Enter') e.target.blur(); }} />;
}
