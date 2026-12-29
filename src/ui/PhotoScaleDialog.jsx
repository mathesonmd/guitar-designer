import React, { useEffect, useRef, useState } from 'react';
import { Check, Dialog, Len, Row, Seg } from './widgets.jsx';
import { fmtWithUnit } from '../core/units.js';
import { photoMap } from '../core/photoscale.js';
import { scaledGhost } from './sheetPhoto.js';

const LINES = [['nut', 'Nut'], ['fret', '12th fret'], ['bridge', 'Bridge']];
const HOW = {
  all: 'Type the scale length of the guitar in the photo. Then drag each line onto its place, with its ring on the middle of the neck. The buttons above the photo bring you in close.',
  nut: 'Put this line on the edge of the nut where the fretboard starts, with the ring on the middle of the neck.',
  fret: 'Put this line on the middle of the 12th fret wire. The fret, not the dots beside it.',
  bridge: 'Put this line where the strings bend over the saddles, halfway between the nearest and the farthest saddle, with the ring midway between the two middle strings.',
};
const GUIDE_FRETS = [3, 5, 7, 9, 15, 17];

// Setting a photo of a guitar to true size: its scale length, and a line each on the nut, the 12th fret and the bridge.
// `photo` has the picture, where the lines start and `behind`, how far the saddles sit behind the scale line.
export function PhotoScaleDialog({ photo, design, onUse, onByHand, onClose }) {
  const { w, h, behind } = photo, u = design.units;
  const [at, setAt] = useState(photo.lines), [scale, setScale] = useState(photo.scale), [match, setMatch] = useState(true), [near, setNear] = useState('all'), [frets, setFrets] = useState(true), [busy, setBusy] = useState(false);
  const all = { x: 0, y: 0, w, h }, [view, setView] = useState(all), svg = useRef(null), held = useRef(null);
  useEffect(() => () => { if (photo.url.startsWith('blob:')) URL.revokeObjectURL(photo.url); }, [photo]);

  const map = photoMap({ ...at, scale, behind, w, h });
  const dx = at.bridge.x - at.nut.x, dy = at.bridge.y - at.nut.y, len = Math.hypot(dx, dy) || 1, ex = dx / len, ey = dy / len;
  const mid = { nut: at.nut, fret: { x: at.nut.x + dx * at.t, y: at.nut.y + dy * at.t }, bridge: at.bridge };
  const px = Math.max(view.w / 900, view.h / (typeof window === 'undefined' ? 480 : window.innerHeight * 0.54));   // one screen pixel, in the photo's
  const inside = (p) => ({ x: Math.max(0, Math.min(w, p.x)), y: Math.max(0, Math.min(h, p.y)) });
  const put = (k, p) => setAt((a) => (k === 'fret' ? { ...a, t: Math.max(0.05, Math.min(0.95, ((p.x - a.nut.x) * (a.bridge.x - a.nut.x) + (p.y - a.nut.y) * (a.bridge.y - a.nut.y)) / (Math.hypot(a.bridge.x - a.nut.x, a.bridge.y - a.nut.y) ** 2 || 1))) } : { ...a, [k]: inside(p) }));
  const look = (k) => { setNear(k); if (k === 'all') { setView(all); return; } const s = Math.max(w, h) / 9, p = mid[k]; setView({ x: p.x - s / 2, y: p.y - s / 2, w: s, h: s }); };
  const spot = (e, m) => new DOMPoint(e.clientX, e.clientY).matrixTransform(m || svg.current.getScreenCTM().inverse());

  // the wheel zooms about the pointer (added by hand, so that the page behind does not scroll)
  useEffect(() => {
    const el = svg.current, wheel = (e) => { e.preventDefault(); const p = spot(e); setView((v) => { const k = Math.min(Math.max(w, h) * 1.2 / Math.max(v.w, v.h), Math.max(Math.max(w, h) / 40 / Math.max(v.w, v.h), Math.exp(e.deltaY * 0.0015))); return { x: p.x - (p.x - v.x) * k, y: p.y - (p.y - v.y) * k, w: v.w * k, h: v.h * k }; }); };
    el.addEventListener('wheel', wheel, { passive: false }); return () => el.removeEventListener('wheel', wheel);
  }, []); // eslint-disable-line

  const grab = (e, k) => { if (e.button) return; e.stopPropagation(); const p = spot(e); held.current = { k, x: mid[k].x - p.x, y: mid[k].y - p.y }; svg.current.setPointerCapture(e.pointerId); };
  const pan = (e) => { if (e.button) return; held.current = { from: spot(e), m: svg.current.getScreenCTM().inverse(), view }; svg.current.setPointerCapture(e.pointerId); };
  const move = (e) => {
    const d = held.current; if (!d) return;
    if (d.k) { const p = spot(e); put(d.k, { x: p.x + d.x, y: p.y + d.y }); return; }
    const p = spot(e, d.m); setView({ ...d.view, x: d.view.x - (p.x - d.from.x), y: d.view.y - (p.y - d.from.y) });
  };
  const drop = () => { held.current = null; };
  const nudge = (e, k) => { const d = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[e.key]; if (!d) return; e.preventDefault(); const n = e.shiftKey ? 10 : 1; put(k, { x: mid[k].x + d[0] * n, y: mid[k].y + d[1] * n }); };

  const differs = Math.abs(scale - design.neck.scale) > 0.05, off = map && Math.abs(map.off), far = map && off > 0.07 * scale;
  const said = !map ? 'These lines cannot be right yet: the 12th fret belongs about halfway between the nut and the bridge.'
    : far ? `The 12th fret line is ${fmtWithUnit(off, u)} from halfway. That is a lot: check that each line is on the right place. If they all are, the camera was tilted, and widths may be off.`
      : off > 3 ? `The 12th fret line is ${fmtWithUnit(off, u)} from halfway, so the camera was tilted a little. The picture will be straightened to match.`
        : 'The 12th fret line is where it belongs, so the photo was taken straight on.';
  const use = () => { setBusy(true); setTimeout(async () => { let g = null; try { g = await scaledGhost(photo, { ...at, scale, behind }); } catch (e) { g = null; } setBusy(false); if (g) onUse(g, differs && match ? scale : null); }, 30); };
  const across = Math.min(w, h) * 0.5, label = (p, side) => ({ x: p.x + ey * side, y: p.y - ex * side });
  const cross = (p, half) => `M${p.x + ey * half} ${p.y - ex * half}L${p.x - ey * half} ${p.y + ex * half}`;
  // the lines' names stand clear of the ring, on the side with room for them
  const upright = Math.abs(ey) > Math.abs(ex), reach = 78 * px;

  return (
    <Dialog title="Scale a photo of a guitar" onClose={onClose} wide>
      <div className="filelay">
        <Row label="Scale length of the guitar in the photo" htmlFor="ph-scale"><Len id="ph-scale" units={u} value={scale} min={300} max={1000} onChange={setScale} /></Row>
        {differs && <Check id="ph-match" checked={match} onChange={setMatch}>Give this design the same scale length (it is {fmtWithUnit(design.neck.scale, u)} now)</Check>}
      </div>
      <div className="photobar">
        <Seg label="Look closely" value={near} onChange={look} options={[{ value: 'all', label: 'Whole photo' }, ...LINES.map(([value, l]) => ({ value, label: l }))]} />
        <button className="btn small" data-k="ph-swap" onClick={() => { setAt((a) => ({ nut: a.bridge, bridge: a.nut, t: 1 - a.t })); setNear('all'); setView(all); }}>Swap nut and bridge</button>
        <Check id="ph-frets" checked={frets} onChange={setFrets}>Show other frets</Check>
      </div>
      <p className="photohow" data-k="ph-how">{HOW[near]}</p>
      <svg ref={svg} className="photocheck scaling" viewBox={`${view.x} ${view.y} ${view.w} ${view.h}`} onPointerDown={pan} onPointerMove={move} onPointerUp={drop} onPointerCancel={drop}>
        <image href={photo.url} width={w} height={h} preserveAspectRatio="none" />
        <path d={`M${at.nut.x - dx} ${at.nut.y - dy}L${at.bridge.x + dx} ${at.bridge.y + dy}`} stroke="#fff" strokeWidth="3" opacity=".6" vectorEffect="non-scaling-stroke" />
        <path d={`M${at.nut.x - dx} ${at.nut.y - dy}L${at.bridge.x + dx} ${at.bridge.y + dy}`} stroke="var(--blue)" strokeWidth="1" strokeDasharray="8 5" vectorEffect="non-scaling-stroke" />
        {frets && map && GUIDE_FRETS.map((n) => { const y = scale * 2 ** (-n / 12), a = map.at({ x: -30, y }), b = map.at({ x: 30, y }); return (
          <g key={n} data-fret={n} style={{ pointerEvents: 'none' }}><path d={`M${a.x} ${a.y}L${b.x} ${b.y}`} stroke="#fff" strokeWidth="3" opacity=".6" vectorEffect="non-scaling-stroke" /><path d={`M${a.x} ${a.y}L${b.x} ${b.y}`} stroke="var(--blue)" strokeWidth="1.2" vectorEffect="non-scaling-stroke" />
            <text x={b.x + (b.x - a.x) * 0.02 + ey * 9 * px} y={b.y - ex * 9 * px + 4 * px} fontSize={11 * px} textAnchor="middle" fill="var(--blue)" stroke="#fff" strokeWidth={3 * px} paintOrder="stroke">{n}</text></g>); })}
        {LINES.map(([k, name]) => { const p = mid[k], q = label(p, -reach); return (
          <g key={k} data-line={k} tabIndex={0} role="button" aria-label={`${name} line. Arrow keys move it.`} style={{ cursor: k === 'fret' ? (upright ? 'ns-resize' : 'ew-resize') : 'move' }} onPointerDown={(e) => grab(e, k)} onKeyDown={(e) => nudge(e, k)}>
            <path d={cross(p, across)} stroke="transparent" strokeWidth="18" vectorEffect="non-scaling-stroke" />
            <path d={cross(p, across)} stroke="#fff" strokeWidth="4" opacity=".65" vectorEffect="non-scaling-stroke" />
            <path d={cross(p, across)} stroke="var(--torch)" strokeWidth="1.6" vectorEffect="non-scaling-stroke" />
            <circle cx={p.x} cy={p.y} r={16 * px} fill="transparent" /><circle cx={p.x} cy={p.y} r={9 * px} fill="none" stroke="#fff" strokeWidth="4.5" opacity=".65" vectorEffect="non-scaling-stroke" /><circle cx={p.x} cy={p.y} r={9 * px} fill="none" stroke="var(--torch)" strokeWidth="2" vectorEffect="non-scaling-stroke" />
            <text x={q.x} y={q.y + (upright ? -6 * px : 4 * px)} fontSize={14 * px} textAnchor="middle" fill="var(--torch)" stroke="#fff" strokeWidth={4 * px} paintOrder="stroke">{name}</text>
          </g>); })}
      </svg>
      <p data-k="ph-said" className={!map || far ? 'warnline' : undefined}>{said}</p>
      <p><button className="btn primary" data-k="ph-use" disabled={busy || !map} onClick={use}>{busy ? 'Working…' : 'Put it behind the guitar'}</button>{onByHand && <> <button className="btn" data-k="ph-byhand" onClick={onByHand}>Size it by hand instead</button></>}</p>
      <p className="note">Widths come out best from a photo taken straight on and from a distance. Afterward, check one width you know.</p>
    </Dialog>
  );
}
