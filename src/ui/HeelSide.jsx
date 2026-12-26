// The neck heel seen from the side, at one of its yellow lines: the body's thickness at its true proportions, back upward and
// the neck to the right, with the curve from the red line (on the flat of the back) down to the green one (at the body's
// edge). The green dot sets the depth, the red one moves the red line in or out, and two handles bend the curve.
import React, { useRef } from 'react';
import { Seg } from './widgets.jsx';
import { CUTS, cutShape, safeCut, sameCut } from '../model/profile.js';
import { fmtWithUnit } from '../core/units.js';
import { pointInPoly } from '../core/poly.js';

const W = 250, PAD = 8, TOP = 22, FLAT = 24, PAST = 24;
const r3 = (v) => Math.round(v * 1000) / 1000, three = (c) => c.map(r3);
export default function HeelSide({ design, g, spot, cut, drop, onBegin, onCommit, onCut, onDrop, onRed, onPick }) {
  const svg = useRef(null), drag = useRef(null), T = design.body.thickness, h = g.heel, i = h.spots[spot], part = g.backParts.find((p) => p.heel);
  const a = h.inner[i], o = h.outer[i], w = h.widths[i], d = part ? part.depths[i] : 0, s = Math.min(2.6, (W - 2 * PAD) / (FLAT + w + PAST)), H = TOP + T * s + 10;
  const x = (mm) => PAD + (FLAT + mm) * s, y = (mm) => TOP + mm * s, scale = () => W / svg.current.getBoundingClientRect().width / s; // (mm for each pixel)
  // where this line passes under the neck pocket, along it from red; the neck goes on past the edge of the body
  const at = (mm) => ({ x: a.x + ((o.x - a.x) * mm) / w, y: a.y + ((o.y - a.y) * mm) / w }), inside = []; for (let mm = -FLAT; mm <= w; mm += 0.5) if (pointInPoly(at(mm), g.pocket)) inside.push(mm);
  const from = inside.length && inside[inside.length - 1] > w - 1 ? inside[0] : null, floor = T - design.neck.pocketDepth;
  const curve = Array.from({ length: 41 }, (_, k) => `L${x((w * k) / 40).toFixed(1)} ${y(d * cutShape(k / 40, cut)).toFixed(1)}`).join(''), now = Object.keys(CUTS).find((k) => sameCut(three(CUTS[k].cut), cut)) || '';
  const pull = (e) => {
    const t = drag.current; if (!t) return; const mx = t.at[0] + (e.clientX - t.from[0]) * t.k, my = t.at[1] + (e.clientY - t.from[1]) * t.k; // (from where it was taken hold of, so the panel moving under the pointer changes nothing)
    if (t.what === 'green') onDrop(Math.round(Math.max(0, Math.min(T - 3, my)) * 10) / 10);
    else if (t.what === 'red') onRed(t.design, { x: ((o.x - a.x) / w) * mx, y: ((o.y - a.y) / w) * mx }, t.a);
    else { const c = t.cut.slice(), z = t.what; c[z] = Math.max(0, Math.min(1, mx / w)); c[z + 1] = Math.max(0, Math.min(1, my / Math.max(1, d))); onCut(three(safeCut(c))); }
  };
  const grab = (what) => (e) => { e.preventDefault(); svg.current.setPointerCapture(e.pointerId); drag.current = { what, cut, k: scale(), from: [e.clientX, e.clientY], at: what === 'green' ? [w, drop] : what === 'red' ? [0, 0] : [cut[what] * w, cut[what + 1] * d], design, a: { x: a.x, y: a.y } }; onBegin(); }, drop1 = () => { if (drag.current) { drag.current = null; onCommit(); } };
  const nudge = (z) => (e) => { const m = { ArrowLeft: [-0.02, 0], ArrowRight: [0.02, 0], ArrowUp: [0, -0.02], ArrowDown: [0, 0.02] }[e.key]; if (!m) return; e.preventDefault(); onBegin(); if (z === 'green') onDrop(Math.round(Math.max(0, Math.min(T - 3, drop + m[1] * 25)) * 10) / 10); else { const c = cut.slice(); c[z] = Math.max(0, Math.min(1, c[z] + m[0])); c[z + 1] = Math.max(0, Math.min(1, c[z + 1] + m[1])); onCut(three(safeCut(c))); } onCommit(); };
  const dot = (name, what, px, py, color, label, keys) => <g data-k={name} tabIndex={0} role="button" aria-label={label} style={{ cursor: what === 'green' ? 'ns-resize' : what === 'red' ? 'ew-resize' : 'move', touchAction: 'none' }} onPointerDown={grab(what)} onKeyDown={keys}><circle cx={px} cy={py} r="12" fill="transparent" /><circle cx={px} cy={py} r={what === 'green' || what === 'red' ? 5.5 : 4.5} fill={what === 'green' || what === 'red' ? color : 'var(--forge)'} stroke={color} strokeWidth="1.8" /></g>;
  return (
    <div className="cutedit" data-k="heelside">
      <svg ref={svg} viewBox={`0 0 ${W} ${H.toFixed(1)}`} role="group" aria-label="The heel from the side: the back of the body at the top, the neck to the right" onPointerMove={pull} onPointerUp={drop1} onPointerCancel={drop1}>
        {from !== null && <path d={`M${W} ${y(floor)}H${x(from)}V${y(T)}H${W}Z`} fill="var(--board)" fillOpacity=".5" />}
        <path d={`M0 ${y(0)}H${x(0)}${curve}V${y(T)}H0Z`} fill="var(--body)" />
        <path d={`M0 ${y(0)}H${x(0)}`} stroke="var(--bone)" strokeWidth="1.5" fill="none" /><path d={`M${x(w)} ${y(d)}V${y(T)}H0`} stroke="var(--bone)" strokeWidth="1.5" fill="none" />
        {from !== null && <path data-k="side-neck" d={`M${W} ${y(floor)}H${x(from)}V${y(T)}`} stroke="var(--bone-dim)" strokeWidth="1.2" strokeDasharray="4 3" fill="none" />}
        <path data-k="side-yellow" d={`M${x(0)} ${y(0)}${curve}`} stroke="var(--yellow)" strokeWidth="3" fill="none" strokeLinejoin="round" />
        <text x="6" y={TOP - 8} fontSize="10.5" fill="var(--muted)">Back of the body</text>{from !== null && <text x={W - 6} y={y((floor + T) / 2) + 4} textAnchor="end" fontSize="10.5" fill="var(--muted)">Neck</text>}
        {[[0, 0, 0], [2, w, d]].map(([z, mx, my]) => <g key={z}><line x1={x(mx)} y1={y(my)} x2={x(cut[z] * w)} y2={y(cut[z + 1] * d)} stroke="var(--yellow)" strokeWidth="1" />{dot('side-bend', z, x(cut[z] * w), y(cut[z + 1] * d), 'var(--yellow)', z ? 'Bend the curve near the edge of the body' : 'Bend the curve where it leaves the back', nudge(z))}</g>)}
        {dot('side-red', 'red', x(0), y(0), 'var(--red)', 'Red line: drag it in or out')}
        {dot('side-green', 'green', x(w), y(d), 'var(--green)', `Depth at the edge, ${fmtWithUnit(d, design.units)}: drag it up or down`, nudge('green'))}
      </svg>
      <Seg label="Curve" value={now} onChange={(k) => onPick(three(CUTS[k].cut))} options={Object.entries(CUTS).map(([value, q]) => ({ value, label: q.label }))} />
    </div>
  );
}
