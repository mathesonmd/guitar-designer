// The semi-hollow body on the Body stage (model/hollow.js): its chambers, how thick the wood round them is, and the holes in its top.
import React, { useRef } from 'react';
import { Group, Tip, AddMenu, Facts } from './panelkit.jsx';
import { Len, Num, Row, Basis, Check } from './widgets.jsx';
import { setHollow, chambersToPoints, fholeToPoints, startFhole, scaleFhole, fholeShape } from '../model/hollow.js';
import { HOLLOW_BASIS, FHOLE_SHAPES, FHOLE_START } from '../data/hollow.js';
import { bbox } from '../core/poly.js';
import { newId } from '../model/design.js';
import { fmtWithUnit, fmtLen } from '../core/units.js';

const HOW = {
  top: 'Set how thick the top is where it is thinnest. Under a carved top the middle comes out thicker.',
  back: 'Set how much wood to leave under the chambers.',
  rim: 'Set how wide a wall to leave round the edge. Leave more where you want a big roundover or binding.',
  block: 'Set how wide the solid middle is. It has to hold the bridge, the pickups and the neck.',
  wood: 'Set how much wood to leave round each rout and screw.',
  r: 'Use half the width of the bit you will rout the chambers with, or more.',
};
export default function HollowPanel({ design, g, sel, setSel, change, onImport }) {
  const file = useRef(null), u = design.units, T = design.body.thickness, h = design.body.hollow, made = g.hollow, set = (patch) => change((d) => setHollow(d, patch));
  const badge = (k) => <Basis kind={HOLLOW_BASIS[k].basis} text={HOW[k]} />, setHole = (id, fn) => change((d) => ({ ...d, fholes: d.fholes.map((f) => (f.id === id ? fn(f) : f)) }));
  const add = (shape) => { const id = newId('fh'), f = startFhole(design, g, id, shape) || { id, name: 'F-hole', shape, x: -85, y: 0, length: FHOLE_START.length, angle: shape === 'f' ? FHOLE_START.angle : 0, twin: false }; change((d) => ({ ...d, fholes: [...d.fholes, f] })); setSel({ kind: 'fhole', id }); };
  const shaping = sel && sel.of === 'chamber' ? sel.id : null, chamber = sel && (sel.kind === 'chamber' || sel.of === 'chamber') ? design.chambers.find((c) => c.id === sel.id) : null;
  return (
    <>
      <Group id="shape-hollow" title="Semi-hollow" check={{ checked: h.on, onChange: (v) => { set({ on: v }); setSel(null); } }}>
        {!h.on && <Tip>Turn this on for chambers inside the body. You rout them into a core, then glue a top over it.</Tip>}
        {h.on && made && made.why === 'thin' && <p className="note" style={{ color: 'var(--torch)' }}>There is no room for a chamber between the top and the back. Make the body thicker, or one of them thinner.</p>}
        {h.on && made && made.why === 'none' && <p className="note" style={{ color: 'var(--torch)' }}>No chamber fits. Make the center block or the rim narrower.</p>}
        {h.on && <>
          <Row label="Top, over the chambers" htmlFor="ho-top" basis={badge('top')}><Len id="ho-top" units={u} value={h.top} min={2} max={T - 10} onChange={(v) => set({ top: v })} /></Row>
          <Row label="Back, under them" htmlFor="ho-back" basis={badge('back')}><Len id="ho-back" units={u} value={h.back} min={2} max={T - 10} onChange={(v) => set({ back: v })} /></Row>
          {!h.drawn && <>
            <Row label="Center block, width" htmlFor="ho-block" basis={badge('block')}><Len id="ho-block" units={u} value={h.block} min={0} max={300} onChange={(v) => set({ block: v })} /></Row>
            <Row label="Rim, width" htmlFor="ho-rim" basis={badge('rim')}><Len id="ho-rim" units={u} value={h.rim} min={4} max={80} onChange={(v) => set({ rim: v })} /></Row>
            <Row label="Wood round each rout" htmlFor="ho-wood" basis={badge('wood')}><Len id="ho-wood" units={u} value={h.wood} min={0} max={40} onChange={(v) => set({ wood: v })} /></Row>
            <Row label="Tightest corner radius" htmlFor="ho-r" basis={badge('r')}><Len id="ho-r" units={u} value={h.r} min={0.5} max={30} onChange={(v) => set({ r: v })} /></Row>
          </>}
          {made && !made.why && <Facts items={[['Chambers', `${made.chambers.length}, ${fmtWithUnit(made.depth, u)} deep`], ['Core, planed to', fmtWithUnit(made.ceiling, u)], ...(made.topDepth > h.top + 0.01 ? [['Top, before carving', fmtWithUnit(made.topDepth, u)]] : [])]} />}
          <div className="addrow">
            {!h.drawn && made && made.chambers.length > 0 && <button className="btn small" data-k="chambers-points" onClick={() => { const next = chambersToPoints(design, g, newId); change(() => next); if (next.chambers[0]) setSel({ kind: 'outline', of: 'chamber', id: next.chambers[0].id }); }}>Shape the chambers by hand</button>}
            {h.drawn && <button className="btn small" data-k="chambers-auto" onClick={() => { change((d) => ({ ...setHollow(d, { drawn: false }), chambers: [] })); setSel(null); }}>Let the app fit them again</button>}
            {h.drawn && chamber && <button className="btn small" onClick={() => setSel(shaping ? { kind: 'chamber', id: chamber.id } : { kind: 'outline', of: 'chamber', id: chamber.id })}>{shaping ? 'Done with this chamber' : 'Reshape its outline'}</button>}
            {h.drawn && chamber && <button className="btn small" onClick={() => { change((d) => ({ ...d, chambers: d.chambers.filter((c) => c.id !== chamber.id) })); setSel(null); }}>Remove this chamber</button>}
          </div>
          <Tip>{h.drawn ? 'Click a chamber to pick it, then reshape its outline. The app no longer keeps it clear of the routs, so watch the checks.' : 'The chambers move out of the way as you place pickups, cavities and the bridge. Shape them by hand once those are settled.'}</Tip>
          <Tip>Make the top and the core separately. Rout the chambers into the core first, glue the top on, then cut everything else.</Tip>
        </>}
      </Group>
      {h.on && <Group id="shape-fholes" title="F-holes" fixed action={<><input ref={file} data-k="fhole-input" type="file" accept=".svg,.dxf" hidden onChange={(e) => { if (e.target.files[0]) onImport(e.target.files[0], { x: -85, y: 0 }); e.target.value = ''; }} /><AddMenu>
        {['f', 'cat', 'slot'].map((k) => <button key={k} role="menuitem" data-fhole={k} onClick={() => add(k)}>{FHOLE_SHAPES[k]}</button>)}
        <button role="menuitem" onClick={() => file.current.click()}>Your own shape…<small>SVG or DXF, a closed line for each hole</small></button>
      </AddMenu></>}>
        {design.fholes.map((f) => {
          const on = sel && sel.id === f.id, free = f.shape === 'free', b = bbox(fholeShape(f)), shapingIt = on && sel.of === 'fhole';
          return <div key={f.id} className={'card' + (on ? ' sel' : '')} data-card="fhole">
            <div className="head" onClick={() => setSel(on ? null : { kind: 'fhole', id: f.id })}><span className="t">{free ? f.name : FHOLE_SHAPES[f.shape]}{f.twin ? ', a pair' : ''}</span><span className="s">{fmtLen(b.h, u)} long</span><button className="x" aria-label="Remove this hole" onClick={(e) => { e.stopPropagation(); change((d) => ({ ...d, fholes: d.fholes.filter((q) => q.id !== f.id) })); setSel(null); }}>×</button></div>
            {on && <div className="body">
              {!free && <Row label="Shape" wide><select aria-label="Shape of the hole" value={f.shape} onChange={(e) => setHole(f.id, (q) => ({ ...q, shape: e.target.value }))}>{['f', 'cat', 'slot'].map((k) => <option key={k} value={k}>{FHOLE_SHAPES[k]}</option>)}</select></Row>}
              <Row label="Length" htmlFor="fh-len"><Len id="fh-len" units={u} value={free ? b.h : f.length} min={20} max={300} onChange={(v) => setHole(f.id, (q) => scaleFhole(q, v / (free ? b.h : f.length)))} /></Row>
              {!free && <Row label="Lean" htmlFor="fh-angle"><Num id="fh-angle" value={f.angle} min={-90} max={90} step={1} digits={1} suffix="°" onChange={(v) => setHole(f.id, (q) => ({ ...q, angle: v }))} /></Row>}
              <Row label="Across, from the centerline" htmlFor="fh-x"><Len id="fh-x" units={u} value={f.x} onChange={(v) => setHole(f.id, (q) => ({ ...q, x: v }))} /></Row>
              <Row label="Along, from the scale line" htmlFor="fh-y"><Len id="fh-y" units={u} value={f.y} onChange={(v) => setHole(f.id, (q) => ({ ...q, y: v }))} /></Row>
              <Row label=""><Check checked={f.twin} onChange={(v) => setHole(f.id, (q) => ({ ...q, twin: v }))}>The same on the other side</Check></Row>
              <div className="addrow"><button className="btn small" data-k="fhole-points" onClick={() => { if (!free) change((d) => fholeToPoints(d, f.id)); setSel(shapingIt ? { kind: 'fhole', id: f.id } : { kind: 'outline', of: 'fhole', id: f.id }); }}>{shapingIt ? 'Done reshaping' : 'Reshape its outline'}</button></div>
            </div>}
          </div>;
        })}
        {!design.fholes.length && <p className="note">None yet. Press Add.</p>}
        <Tip>Press Add and pick a shape, or load your own line. Drag it on the drawing and keep it over a chamber. Watch the checks for a hole that runs off its chamber.</Tip>
      </Group>}
    </>
  );
}
