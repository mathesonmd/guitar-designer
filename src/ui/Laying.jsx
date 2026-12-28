import React, { useState } from 'react';
import { nodesToSvgPath } from '../core/path.js';
import { neckHalfAt } from '../model/design.js';
import { throughSpots } from '../model/laying.js';
import { Seg } from './widgets.jsx';

// Laying a line down point by point: the body, a pickguard, the headstock, or the line that cuts a plate in two.
const WORDS = { body: 'New body', plate: 'New pickguard', head: 'New headstock', cut: 'Cut the plate in two', screw: 'Add screws' };
const closes = (lay) => ['body', 'plate'].includes(lay.what);

export function layHint(lay) {
  if (lay.what === 'screw') return 'Click near the dashed line where you want a screw · drag to pan · scroll to zoom';
  if (lay.what === 'cut') return 'Click from past one edge of the plate to past another · click a point to switch it between corner and curve · Enter cuts';
  const ends = lay.what === 'head' ? 'Enter finishes at the other side of the nut' : 'click the first point to close it';
  return `Click each junction and bend in order · click a point to switch it between curve and corner · ${ends}`;
}

// The line so far, drawn over everything else. `S` turns a place on the guitar into one on the screen, `tell` hears where
// the pointer is, and `neck` is given when the line's corners land on the edges of the fretboard.
export default function Laying({ lay, S, tell, neck }) {
  const [at, setAt] = useState(null); tell.current = setAt;
  const { spots } = lay, nodes = throughSpots(spots, false), last = spots[spots.length - 1], D = (list) => nodesToSvgPath(list.map((n) => { const p = S(n), a = S({ x: n.x + n.ix, y: n.y + n.iy }), b = S({ x: n.x + n.ox, y: n.y + n.oy }); return { ...n, x: p.x, y: p.y, ix: a.x - p.x, iy: a.y - p.y, ox: b.x - p.x, oy: b.y - p.y }; }), false);
  const line = (a, b, k) => { const p = S(a), q = S(b); return <line key={k} x1={p.x} y1={p.y} x2={q.x} y2={q.y} stroke="var(--torch)" strokeWidth="1.2" strokeDasharray="4 4" opacity=".8" />; };
  const heelY = neck ? neck.scale - neck.nutToHeel : 0;
  return (
    <g data-k="laying">
      <g style={{ pointerEvents: 'none' }}>
        {neck && [-1, 1].map((s) => { const y0 = heelY + 5, y1 = heelY + neck.pocketLength + 25, a = S({ x: s * neckHalfAt(neck, y0), y: y0 }), b = S({ x: s * neckHalfAt(neck, y1), y: y1 }); return <line key={s} data-k="pocket-side" x1={a.x} y1={a.y} x2={b.x} y2={b.y} stroke="var(--torch)" strokeWidth="6" opacity=".28" />; })}
        {nodes.length > 1 && <path data-k="laid" d={D(nodes)} fill="none" stroke="var(--torch)" strokeWidth="2" />}
        {last && at && line(last, at, 'next')}
        {closes(lay) && spots.length > 2 && line(last, spots[0], 'close')}
      </g>
      {spots.map((q, i) => { const p = S(q), first = i === 0 && closes(lay), look = { fill: first ? 'var(--torch)' : 'var(--forge)', stroke: 'var(--torch)', strokeWidth: 1.8 }; return (
        <g key={i} data-k="spot" data-i={i} data-kind={q.k} style={{ cursor: 'pointer' }}><circle cx={p.x} cy={p.y} r="11" fill="transparent" />{q.k === 'c' ? <rect x={p.x - 5} y={p.y - 5} width="10" height="10" {...look} /> : <circle cx={p.x} cy={p.y} r="5.4" {...look} />}</g>); })}
    </g>
  );
}

export function LayBar({ lay, setLay, onFinish }) {
  const n = lay.spots.length, least = closes(lay) ? 3 : 2;
  return (
    <div className="float laybar" role="group" aria-label={WORDS[lay.what]}>
      <b>{WORDS[lay.what]}</b>
      {lay.what !== 'screw' && <>
        <Seg label="Next point" value={lay.corner ? 'c' : 's'} onChange={(v) => setLay((l) => ({ ...l, corner: v === 'c' }))} options={[{ value: 's', label: 'Curve' }, { value: 'c', label: 'Corner' }]} />
        <button type="button" className="btn small" data-k="lay-back" disabled={!n} onClick={() => setLay((l) => ({ ...l, spots: l.spots.slice(0, -1) }))}>Take back the last point</button>
        <button type="button" className="btn small" data-k="lay-cancel" onClick={() => setLay(null)}>Cancel</button>
        <button type="button" className="btn small primary" data-k="lay-finish" disabled={n < least} onClick={onFinish}>{lay.what === 'cut' ? 'Cut' : 'Finish'}</button>
      </>}
      {lay.what === 'screw' && <button type="button" className="btn small primary" data-k="lay-done" onClick={() => setLay(null)}>Done</button>}
    </div>
  );
}
