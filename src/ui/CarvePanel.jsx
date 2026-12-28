// The carved top on the Contours stage (model/carve.js): its numbers, its slope from the side, and the ways into shaping its lines.
import React, { useRef } from 'react';
import { Group, Tip } from './panelkit.jsx';
import { Len, Row, Basis, Seg } from './widgets.jsx';
import { setCarve, turnCarve, carveDepth } from '../model/carve.js';
import { CUTS, safeCut, sameCut } from '../model/profile.js';
import { fmtWithUnit } from '../core/units.js';

const W = 250, PAD = 10, r3 = (v) => Math.round(v * 1000) / 1000, three = (c) => c.map(r3), hold = (v, a, b) => Math.max(a, Math.min(b, v));
const SLOPES = { wave: { label: 'S-curve', cut: [0.38, 0.04, 0.62, 1] }, long: { label: 'Long dome', cut: [0.6, 0.06, 0.92, 0.7] }, ...{ straight: CUTS.straight }, hollow: CUTS.hollow };

// From the flat middle, at the left, down to the rim at the right. Heights are drawn three times too tall, to be able to shape them.
function CarveSide({ c, onBegin, onCommit, onCut, onDrop }) {
  const svg = useRef(null), drag = useRef(null), deep = c.drop + c.dip, end = c.dip > 0.01 ? c.dipAt : 1, S = Math.min(7, 88 / Math.max(6, deep)), H = 34 + deep * S + 16, x = (t) => PAD + 34 + t * 172, y = (d) => 22 + d * S;
  const pull = (e) => { const q = drag.current; if (!q) return; const m = W / svg.current.getBoundingClientRect().width, dx = (e.clientX - q.from[0]) * m, dy = (e.clientY - q.from[1]) * m; if (q.z === 'drop') onDrop(Math.round(Math.max(0.5, q.drop + dy / S) * 10) / 10); else { const n = q.cut.slice(); n[q.z] = hold(n[q.z] + dx / (172 * end), 0, 1); n[q.z + 1] = hold(n[q.z + 1] + dy / (deep * S), 0, 1); onCut(three(safeCut(n))); } };
  const grab = (z) => (e) => { e.preventDefault(); svg.current.setPointerCapture(e.pointerId); drag.current = { z, from: [e.clientX, e.clientY], cut: c.cut, drop: c.drop }; onBegin(); }, done = () => { if (drag.current) { drag.current = null; onCommit(); } };
  const line = Array.from({ length: 61 }, (_, k) => `L${x(k / 60).toFixed(1)} ${y(carveDepth(c, k / 60)).toFixed(1)}`).join(''), spot = (z) => [x(c.cut[z] * end), y(c.cut[z + 1] * deep)];
  const nudge = (z) => (e) => { const m = { ArrowLeft: [-0.02, 0], ArrowRight: [0.02, 0], ArrowUp: [0, -0.02], ArrowDown: [0, 0.02] }[e.key]; if (!m) return; e.preventDefault(); onBegin(); const n = c.cut.slice(); n[z] = hold(n[z] + m[0], 0, 1); n[z + 1] = hold(n[z + 1] + m[1], 0, 1); onCut(three(safeCut(n))); onCommit(); };
  return (
    <div className="cutedit" data-k="carveside">
      <svg ref={svg} viewBox={`0 0 ${W} ${H.toFixed(1)}`} role="group" aria-label="The slope of the top from the side: the flat middle at the left, the rim at the right" onPointerMove={pull} onPointerUp={done} onPointerCancel={done}>
        <path d={`M0 ${y(0)}H${x(0)}${line}H${W}V${H}H0Z`} fill="var(--body)" /><path data-k="carve-slope" d={`M0 ${y(0)}H${x(0)}${line}H${W}`} stroke="var(--bone)" strokeWidth="2" fill="none" strokeLinejoin="round" />
        <text x="6" y={14} fontSize="10.5" fill="var(--muted)">Flat middle</text><text x={W - 6} y={14} textAnchor="end" fontSize="10.5" fill="var(--muted)">Rim</text>
        {[0, 2].map((z) => { const p = spot(z), a = z ? [x(end), y(deep)] : [x(0), y(0)]; return <g key={z} data-k="carve-bend" tabIndex={0} role="button" aria-label={z ? 'Bend the slope near the rim' : 'Bend the slope near the middle'} onPointerDown={grab(z)} onKeyDown={nudge(z)} style={{ cursor: 'move', touchAction: 'none' }}><line x1={a[0]} y1={a[1]} x2={p[0]} y2={p[1]} stroke="var(--yellow)" /><circle cx={p[0]} cy={p[1]} r="12" fill="transparent" /><circle cx={p[0]} cy={p[1]} r="5" fill="var(--forge)" stroke="var(--yellow)" strokeWidth="2" /></g>; })}
        <g data-k="carve-drop-dot" onPointerDown={grab('drop')} style={{ cursor: 'ns-resize', touchAction: 'none' }}><circle cx={x(1)} cy={y(c.drop)} r="12" fill="transparent" /><circle cx={x(1)} cy={y(c.drop)} r="5.5" fill="var(--green)" stroke="var(--forge)" strokeWidth="1.5" /></g>
      </svg>
      <Seg label="Slope" value={Object.keys(SLOPES).find((k) => sameCut(three(safeCut(SLOPES[k].cut)), c.cut)) || ''} onChange={(k) => { onBegin(); onCut(three(safeCut(SLOPES[k].cut))); onCommit(); }} options={Object.entries(SLOPES).map(([value, q]) => ({ value, label: q.label }))} />
    </div>
  );
}

export default function CarvePanel({ design, g, sel, setSel, change, edit, begin, commit }) {
  const u = design.units, T = design.body.thickness, c = design.body.carve, f = g.carve, set = (patch) => change((d) => setCarve(d, patch)), inThree = !!sel && sel.kind === 'carve' && !!sel.in3d, lineOn = !!sel && sel.of === 'flat', guess = (text) => <Basis kind="assumed" text={text} />;
  return (
    <Group id="cont-carve" title="Carved top" check={{ checked: c.on, onChange: (v) => { change((d) => turnCarve(d, v)); setSel(v ? { kind: 'carve' } : null); } }}>
      {!c.on && <Tip>Turn this on for a top that rises from its rim to a flat middle. Then drag its topographic lines, on the drawing or in 3D.</Tip>}
      {c.on && f && f.why === 'flat' && <p className="note" data-k="carve-why" style={{ color: 'var(--torch)' }}>The flat middle comes too close to the edge of the body, so the top is left flat. Move its red line in, make the rim narrower, or start the line again.</p>}
      {c.on && f && f.why === 'rim' && <p className="note" data-k="carve-why" style={{ color: 'var(--torch)' }}>The level rim fills the whole body. Make it narrower.</p>}
      {c.on && <Row label="Rim below the middle" htmlFor="carve-drop"><Len id="carve-drop" units={u} value={c.drop} min={0.5} max={T - 8} onChange={(v) => set({ drop: v })} /></Row>}
      {c.on && <CarveSide c={c} onBegin={begin} onCommit={commit} onCut={(cut) => edit((d) => setCarve(d, { cut }))} onDrop={(v) => edit((d) => setCarve(d, { drop: Math.min(T - 8, v) }))} />}
      {c.on && <Row label="Level rim, width" htmlFor="carve-rim" basis={guess('Set how wide a level band to leave at the edge for a roundover or binding.')}><Len id="carve-rim" units={u} value={c.rim} min={0} max={60} onChange={(v) => set({ rim: v })} /></Row>}
      {c.on && f && !f.why && f.land > c.rim + 0.01 && <p className="note">The rim is held to {fmtWithUnit(f.land, u)} wide, for the {design.body.binding.on ? 'binding' : 'roundover'} at the edge.</p>}
      {c.on && <Row label="Dip inside the rim" htmlFor="carve-dip" basis={guess('Set how far the top dips below the rim before it rises. 0 for none.')}><Len id="carve-dip" units={u} value={c.dip} min={0} max={8} onChange={(v) => set({ dip: v })} /></Row>}
      {c.on && c.dip > 0.01 && <Row label="Where the dip is lowest" htmlFor="carve-dipat"><input id="carve-dipat" type="range" min="40" max="95" value={Math.round(c.dipAt * 100)} aria-label="From the middle toward the rim" onPointerDown={begin} onPointerUp={commit} onChange={(e) => edit((d) => setCarve(d, { dipAt: +e.target.value / 100 }))} /></Row>}
      {c.on && <Row label="Height between lines" htmlFor="carve-step"><Len id="carve-step" units={u} value={c.step} min={0.25} max={20} onChange={(v) => set({ step: v })} /></Row>}
      {c.on && f && !f.why && <div className="addrow">
        <button className={'btn small' + (inThree ? ' on' : '')} data-k="carve-3d" onClick={() => setSel(inThree ? null : { kind: 'carve', in3d: true })}>{inThree ? 'Done shaping' : 'Shape it in 3D'}</button>
        <button className={'btn small' + (lineOn ? ' on' : '')} data-k="carve-flat" onClick={() => setSel(lineOn ? null : { kind: 'outline', of: 'flat' })}>{lineOn ? 'Done with the flat middle' : 'Reshape the flat middle'}</button>
      </div>}
      {c.on && (c.pulls.length > 0 || c.flat) && <div className="addrow">
        {c.pulls.length > 0 && <button className="btn small" data-k="carve-even" onClick={() => { set({ pulls: [] }); setSel(inThree ? { kind: 'carve', in3d: true } : null); }}>{c.pulls.length === 1 ? 'Undo the pulled place' : `Undo all ${c.pulls.length} pulled places`}</button>}
        {c.flat && <button className="btn small" data-k="carve-flat-start" onClick={() => change((d) => setCarve(d, { flat: null }))}>Start the flat middle again</button>}
      </div>}
      {c.on && c.pulls.length > 0 && <Row label="A pulled place spreads" htmlFor="carve-reach" basis={guess('Set how far round it a pulled line carries the wood along. Lower moves a smaller patch.')}><Len id="carve-reach" units={u} value={c.reach} min={15} max={150} onChange={(v) => set({ reach: v })} /></Row>}
      {c.on && <Tip>Drag any blue line toward the edge to keep the top high there, or toward the middle to carve more away. Each place you pull keeps a yellow dot: drag it again, or press Delete to let it spring back.</Tip>}
      {c.on && <Tip>Keep the bridge and pickups inside the red line, where the top is flat. Rout every pocket before you carve, with its depth measured from the flat middle.</Tip>}
      {c.on && <p className="note">A carved top takes the place of the bevel around the top edge and the arm bevel.</p>}
    </Group>
  );
}
