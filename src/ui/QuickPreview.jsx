// The picture beside the quick start's questions: the whole guitar as the answers make it, drawn from the design itself.
import React, { useMemo } from 'react';
import { derive } from '../model/derive.js';
import { bbox } from '../core/poly.js';

const D = (p) => (p && p.length ? 'M' + p.map((q) => `${q.x.toFixed(1)},${q.y.toFixed(1)}`).join('L') + 'Z' : '');
export default function QuickPreview({ design, label }) {
  const g = useMemo(() => derive(design, { tol: 0.15 }), [design]);
  const head = g.neck && g.neck.head, up = g.neck ? g.neck.headY : g.nutY, at = (p) => p.map((q) => ({ x: q.x, y: q.y + up }));
  const b = bbox(g.outline), top = up + (head ? head.length : 0) + 14, x0 = b.x0 - 14, w = b.x1 - b.x0 + 28, y0 = b.y0 - 14;
  // (a bridge that is only holes in the wood gets a plain plate over them, so it can be seen)
  const bh = g.bridge.outlines.length ? [] : g.bridge.holes, plate = bh.length ? { x0: Math.min(...bh.map((h) => h.x)) - 7, x1: Math.max(...bh.map((h) => h.x)) + 7, y0: Math.min(...bh.map((h) => h.y)) - 6, y1: Math.max(8, ...bh.map((h) => h.y + 6)) } : null;
  const line = { vectorEffect: 'non-scaling-stroke', strokeWidth: 1 };
  return (
    <svg className="qpic" viewBox={`${x0} ${-top} ${w} ${top - y0}`} role="img" aria-label={label}>
      <g transform="scale(1,-1)" strokeLinejoin="round">
        <path d={D(g.outline)} fill="#e3c9a4" stroke="var(--text)" {...line} strokeWidth="1.5" />
        {g.cavities.filter((c) => c.poly && design.cavities.find((q) => q.id === c.id).side === 'back').map((c) => <path key={c.id} d={D(c.poly)} fill="none" stroke="var(--muted)" strokeDasharray="4 3" {...line} />)}
        {g.plates.map((p) => p.region.map((r, i) => <path key={p.id + i} d={[r.outer, ...(r.holes || [])].map(D).join('')} fillRule="evenodd" fill={p.name === 'Control plate' ? '#ced2d8' : '#fbfbf9'} stroke="var(--muted)" {...line} />))}
        {g.bridge.outlines.map((o, i) => <path key={i} d={D(o)} fill="#ced2d8" stroke="#6b7380" {...line} />)}
        {plate && <rect x={plate.x0} y={plate.y0} width={plate.x1 - plate.x0} height={plate.y1 - plate.y0} rx="2" fill="#ced2d8" stroke="#6b7380" {...line} />}
        {g.pickups.map((p) => <path key={p.id} d={D(p.body || p.route)} fill="#23272e" stroke="#23272e" {...line} />)}
        {g.clamp && <><path d={D([{ x: -g.neckHalf(g.nutY), y: g.nutY }, { x: g.neckHalf(g.nutY), y: g.nutY }, { x: g.neckHalf(up), y: up }, { x: -g.neckHalf(up), y: up }])} fill="#ecd9ba" stroke="var(--text)" {...line} /><path d={D(g.clamp.poly)} fill="#ced2d8" stroke="#6b7380" {...line} /></>}
        {g.bridge.knobs && g.strings.map((s, i) => <circle key={'k' + i} cx={s.saddle.x} cy={g.bridge.knobs.rear + 4} r="3.6" fill="#f5f6f8" stroke="#6b7380" {...line} />)}
        {head && <path d={D(at(head.poly))} fill="#ecd9ba" stroke="var(--text)" {...line} />}
        <path d={D(g.fretboard)} fill="#4a372b" stroke="#2c211a" {...line} />
        {g.frets.map((f) => <line key={f.n} x1={-f.half} x2={f.half} y1={f.y} y2={f.y} stroke="#d9d3c7" {...line} />)}
        {g.strings.map((s, i) => <line key={i} x1={s.nut.x} y1={s.nut.y} x2={s.saddle.x} y2={s.saddle.y} stroke="#9aa1ab" {...line} strokeWidth=".8" />)}
        {head && head.tuners.map((t, i) => <circle key={i} cx={t.x} cy={t.v + up} r={t.r || 5} fill="#f5f6f8" stroke="#6b7380" {...line} />)}
        {g.parts.map((p) => (p.part.type === 'pot' ? <circle key={p.id} cx={p.part.x} cy={p.part.y} r="9.5" fill="#23272e" />
          : p.part.type === 'blade' ? <g key={p.id} transform={`translate(${p.part.x} ${p.part.y}) rotate(${((p.part.angle || 0) * 180) / Math.PI})`}><rect x="-2" y="-16" width="4" height="32" rx="2" fill="#23272e" /></g>
            : <circle key={p.id} cx={p.part.x} cy={p.part.y} r="5.5" fill="#f5f6f8" stroke="#23272e" {...line} strokeWidth="2" />))}
      </g>
    </svg>
  );
}
