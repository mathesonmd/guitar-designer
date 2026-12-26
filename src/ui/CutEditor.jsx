// The cross-section of a contour drawn as a curve (model/profile.js), with two handles and four shapes to start from.
import React, { useRef } from 'react';
import { Seg } from './widgets.jsx';
import { CUTS, cutShape, safeCut, sameCut } from '../model/profile.js';

const W = 236, H = 104, X0 = 34, X1 = 206, Y0 = 22, Y1 = 84;
export default function CutEditor({ cut, onEdit, onBegin, onCommit, onPick, id }) {
  const svg = useRef(null), drag = useRef(null), x = (v) => X0 + (X1 - X0) * v, y = (v) => Y0 + (Y1 - Y0) * v;
  const place = (e) => { const r = svg.current.getBoundingClientRect(), k = W / r.width; return [((e.clientX - r.left) * k - X0) / (X1 - X0), ((e.clientY - r.top) * k - Y0) / (Y1 - Y0)]; };
  const put = (h, a, b) => { const c = cut.slice(); c[h] = Math.max(0, Math.min(1, a)); c[h + 1] = Math.max(0, Math.min(1, b)); return safeCut(c).map((v) => Math.round(v * 1000) / 1000); };
  const line = Array.from({ length: 41 }, (_, i) => `${i ? 'L' : 'M'}${x(i / 40).toFixed(1)} ${y(cutShape(i / 40, cut)).toFixed(1)}`).join(''), now = Object.keys(CUTS).find((k) => sameCut(CUTS[k].cut.map((v) => Math.round(v * 1000) / 1000), cut)) || '';
  return (
    <div className="cutedit" data-k={`cut-${id}`}>
      <svg ref={svg} viewBox={`0 0 ${W} ${H}`} role="group" aria-label="Cross-section, from the start of the carve on the left to the edge of the body on the right"
        onPointerMove={(e) => { if (drag.current === null) return; const [a, b] = place(e); onEdit(put(drag.current, a, b)); }} onPointerUp={() => { if (drag.current !== null) { drag.current = null; onCommit(); } }} onPointerCancel={() => { if (drag.current !== null) { drag.current = null; onCommit(); } }}>
        <path d={`M2 ${Y0}L${line.slice(1)}V${H - 2}H2Z`} fill="var(--body)" stroke="none" />
        <path d={`M2 ${Y0}L${line.slice(1)}V${H - 2}`} fill="none" stroke="var(--bone)" strokeWidth="1.5" strokeLinejoin="round" />
        <path d={`M${X0} ${Y0}H${X1}V${Y1}`} fill="none" stroke="var(--bone-dim)" strokeDasharray="3 3" strokeWidth="1" />
        <text x="4" y={Y0 - 7} fontSize="10" fill="var(--muted)">Back of the body</text><text x={W - 2} y={Y0 - 7} textAnchor="end" fontSize="10" fill="var(--muted)">Edge</text>
        {[[0, 0, 0], [2, 1, 1]].map(([h, a, b]) => <g key={h}><line x1={x(a)} y1={y(b)} x2={x(cut[h])} y2={y(cut[h + 1])} stroke="var(--torch)" strokeWidth="1" />
          <g data-k="cuthandle" data-h={h} tabIndex={0} role="button" aria-label={h ? 'Bend the end near the body’s edge' : 'Bend the start of the carve'} style={{ cursor: 'move', touchAction: 'none' }}
            onPointerDown={(e) => { e.preventDefault(); svg.current.setPointerCapture(e.pointerId); drag.current = h; onBegin(); }}
            onKeyDown={(e) => { const d = { ArrowLeft: [-0.02, 0], ArrowRight: [0.02, 0], ArrowUp: [0, -0.02], ArrowDown: [0, 0.02] }[e.key]; if (!d) return; e.preventDefault(); onBegin(); onEdit(put(h, cut[h] + d[0], cut[h + 1] + d[1])); onCommit(); }}>
            <circle cx={x(cut[h])} cy={y(cut[h + 1])} r="11" fill="transparent" /><circle cx={x(cut[h])} cy={y(cut[h + 1])} r="4.5" fill="var(--forge)" stroke="var(--torch)" strokeWidth="1.6" /></g></g>)}
      </svg>
      <Seg label="Cross-section" value={now} onChange={(k) => onPick(CUTS[k].cut.map((v) => Math.round(v * 1000) / 1000))} options={Object.entries(CUTS).map(([value, q]) => ({ value, label: q.label }))} />
    </div>
  );
}
