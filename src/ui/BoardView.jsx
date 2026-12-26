import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Check, Menu, memory } from './widgets.jsx';
import { bridgeGeom, sideViewGeom, gaugesFor, BINDING_COLORS, VIEW_PRESETS, UNIT_PER_IN } from '../fretboard/engine.js';
import { inlaysOf } from '../fretboard/inlays.js';
import { endOf, endPoints } from '../fretboard/ends.js';

// The fretboard by itself, close up: the standalone Fretboard Designer's drawing. The nut is at the top, the
// bass side on the left (for a right-handed one). `p` and `d` are in the unit on screen.
const LAYERS = [['strings', 'Strings'], ['slots', 'Frets or slots'], ['centerlines', 'Fret lines'], ['center', 'Centerline'], ['nut', 'Nut'], ['saddleTheo', 'Scale line'], ['saddleComp', 'Saddles, compensated'], ['bridge', 'Bridge holes'],
  ['inlays', 'Inlays'], ['sidedots', 'Side dots'], ['fretnums', 'Fret numbers'], ['dims', 'Measurements'], ['bbox', 'Overall box'], ['xsection', 'Radius, end views'], ['sideprofile', 'Side views'], ['edgemargin', 'Edge margins'],
  ['centers', 'Between the strings'], ['ruler', 'Ruler'], ['scallops', 'Scallops'], ['binding', 'Binding']];
const VIEWS = [['Design', 'Working drawing'], ['Build sheet', 'Build sheet'], ['Presentation', 'For showing'], ['Minimal', 'Plain'], ['Everything', 'Everything']];
const minus = (a, b) => ({ x: a.x - b.x, y: a.y - b.y }), plus = (a, b) => ({ x: a.x + b.x, y: a.y + b.y }), times = (a, s) => ({ x: a.x * s, y: a.y * s });
const long = (a) => Math.hypot(a.x, a.y), unit = (a) => times(a, 1 / (long(a) || 1));
const pts = (a) => a.map((q) => `${q.x},${q.y}`).join(' ');

export default function BoardView({ p, d, set, table = true, onClose }) {
  const svg = useRef(null), drag = useRef(null);
  const [own, setOwn] = useState(null); // the view, once it has been moved; null = all of it
  const [show, setShowNow] = useState(() => ({ ...VIEW_PRESETS.Design, binding: 1, ...memory.get('bcs.gd.boardlayers', {}) }));
  const setShow = (s) => { setShowNow(s); memory.set('bcs.gd.boardlayers', s); };
  const [open, setOpenNow] = useState(() => memory.get('bcs.gd.boardtable', table));
  const setOpen = (v) => { setOpenNow(v); memory.set('bcs.gd.boardtable', v); };
  useEffect(() => { setOwn(null); }, [p.units]);

  const bg = useMemo(() => bridgeGeom(d, p), [d, p]), ig = useMemo(() => inlaysOf(d, p), [d, p]), sv = useMemo(() => (show.sideprofile ? sideViewGeom(d, p, ig) : null), [d, p, ig, show.sideprofile]);
  const end = useMemo(() => endOf(d, p), [d, p]);
  const bb = d.info.bbox, pad = Math.max(bb.w, bb.h) * 0.05, ex = sv ? sv.reach * 1.3 : 0;
  const view = own || { x: bb.x - pad - ex, y: bb.y - pad, w: bb.w + 2 * (pad + ex), h: bb.h + 2 * pad };
  const live = useRef(null); live.current = view;
  const measure = () => { const r = svg.current.getBoundingClientRect(), v = live.current, s = Math.min(r.width / v.w, r.height / v.h); return { s, x: r.left + (r.width - v.w * s) / 2, y: r.top + (r.height - v.h * s) / 2 }; };
  const zoom = (f, cx, cy) => { const v = live.current, x = cx === undefined ? v.x + v.w / 2 : cx, y = cy === undefined ? v.y + v.h / 2 : cy; setOwn({ w: v.w * f, h: v.h * f, x: x - (x - v.x) * f, y: y - (y - v.y) * f }); };
  // (bound by hand because the page would scroll otherwise)
  useEffect(() => {
    const el = svg.current;
    const wheel = (e) => {
      e.preventDefault();
      const m = measure(), v = live.current, dy = e.deltaMode === 1 ? e.deltaY * 16 : e.deltaMode === 2 ? e.deltaY * 100 : e.deltaY;
      zoom(Math.exp(Math.max(-260, Math.min(260, dy)) * 0.003), (e.clientX - m.x) / m.s + v.x, (e.clientY - m.y) / m.s + v.y);
    };
    el.addEventListener('wheel', wheel, { passive: false });
    return () => el.removeEventListener('wheel', wheel);
  }, []);
  const down = (e) => { drag.current = { x: e.clientX, y: e.clientY, v: view, s: measure().s }; svg.current.setPointerCapture(e.pointerId); };
  const move = (e) => { const g = drag.current; if (g) setOwn({ ...g.v, x: g.v.x - (e.clientX - g.x) / g.s, y: g.v.y - (e.clientY - g.y) / g.s }); };
  const up = () => { drag.current = null; };

  const S = Math.max(view.w, view.h), fs = S * 0.016, uw = p.units, nf = (v) => (+v).toFixed(uw === 'mm' ? 1 : uw === 'cm' ? 2 : 3);
  const gauges = gaugesFor(p), perIn = UNIT_PER_IN[uw];
  const NS = { vectorEffect: 'non-scaling-stroke' };
  const text = (key, at, words, o = {}) => <text key={key} x={at.x} y={at.y} fontSize={fs * (o.size || 1)} fill={o.color || 'var(--muted)'} textAnchor={o.anchor || 'middle'} dominantBaseline="central">{words}</text>;
  const line = (key, a, b, o = {}) => <line key={key} x1={a.x} y1={a.y} x2={b.x} y2={b.y} stroke={o.color || 'var(--muted)'} strokeWidth={o.w || 1} strokeDasharray={o.dash} strokeOpacity={o.o} data-k={o.k} {...NS} />;
  const lined = p.fretStyle === 'line';
  const table5 = d.info.multiscale;
  return (
    <div className="boardview" data-k="boardview">
      <div className="bvdraw">
        <svg ref={svg} className="draw" viewBox={`${view.x} ${view.y} ${view.w} ${view.h}`} preserveAspectRatio="xMidYMid meet" style={{ cursor: 'grab' }} role="img" aria-label="The fretboard, seen from the front"
          onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={up} onDoubleClick={() => setOwn(null)}>
          <polygon data-k="fb-outline" points={pts(end ? [d.outline[0], d.outline[1], ...endPoints(end.wood, p).reverse()] : d.outline)} fill="var(--board)" stroke="var(--text)" strokeWidth="1.5" strokeLinejoin="round" {...NS} />
          {show.binding && p.bindingCompensate && p.bindingWidth > 0 && (() => { if (end) return end.strips.map((r, i) => <polygon key={'bind' + i} data-k="fb-binding" points={pts(endPoints(r, p))} fill={BINDING_COLORS[p.bindingMaterial]} stroke="var(--text)" strokeWidth="1" {...NS} />); const [TL, TR, BR, BL] = d.outline, w = times(unit(minus(TR, TL)), p.bindingWidth); return [[TL, BL, minus(BL, w), minus(TL, w)], [TR, BR, plus(BR, w), plus(TR, w)]].map((q, i) => <polygon key={'bind' + i} data-k="fb-binding" points={pts(q)} fill={BINDING_COLORS[p.bindingMaterial]} stroke="var(--text)" strokeWidth="1" {...NS} />); })()}
          {show.scallops && d.frets.slice(0, -1).map((f, i) => { const g = d.frets[i + 1]; return f.n < p.scallopFrom || f.n >= p.scallopTo ? null : <polygon key={'sc' + i} points={pts([f.left, f.right, g.right, g.left])} fill="var(--brass)" fillOpacity={i % 2 ? 0.16 : 0.26} />; })}
          {show.inlays && ig && ig.face.map((s, i) => (s.type === 'dot' ? <circle key={'if' + i} data-k="fb-inlay" cx={s.x} cy={s.y} r={s.r} fill="var(--inlay)" stroke="var(--brass)" strokeWidth="1" {...NS} /> : i > 0 && s.fret && ig.face[i - 1].fret === s.fret ? null : <path key={'if' + i} data-k="fb-inlay" d={(s.fret ? ig.face.filter((q) => q.fret === s.fret) : [s]).map((q) => `M${pts(q.pts)}Z`).join('')} fillRule="evenodd" fill="var(--inlay)" stroke="var(--brass)" strokeWidth="1" {...NS} />))}
          {show.slots && !p.fretless && (lined ? d.frets.map((f) => line('fl' + f.n, f.left, f.right, { color: 'var(--steel)', w: 1.4, k: 'fb-fret' }))
            : d.slots.map((s) => <line key={'sl' + s.n} data-k="fb-fret" x1={s.A.x} y1={s.A.y} x2={s.B.x} y2={s.B.y} stroke="var(--steel)" strokeWidth={2 * s.hw} strokeLinecap={s.radiused ? 'round' : 'butt'} />))}
          {show.centerlines && d.frets.map((f) => line('fc' + f.n, f.left, f.right, { color: 'var(--ghost)', w: 0.8 }))}
          {show.strings && d.strings.map((s, i) => (gauges ? <line key={'s' + i} data-k="fb-string" x1={s.nut.x} y1={s.nut.y} x2={s.sadComp.x} y2={s.sadComp.y} stroke="var(--steel)" strokeOpacity=".55" strokeWidth={Math.max(gauges[i] * perIn, S * 0.0007)} />
            : line('s' + i, s.nut, s.sadComp, { color: 'var(--steel)', o: 0.6, k: 'fb-string' })))}
          {show.strings && show.dims && gauges && d.strings.map((s, i) => text('sg' + i, plus(s.nut, times(unit(minus(s.nut, s.sadComp)), S * 0.012)), +(gauges[i] * 1000).toFixed(1), { size: 0.62 }))}
          {show.center && line('center', d.centerline[0], d.centerline[1], { dash: '12 5 2 5', o: 0.7 })}
          {show.nut && <polygon data-k="fb-nutshape" points={pts(d.nut.poly)} fill="var(--well2)" stroke="var(--text)" strokeWidth="1.2" {...NS} />}
          {show.saddleTheo && line('st', d.saddleTheoretical[0], d.saddleTheoretical[1], { color: 'var(--brass)', dash: '7 5', w: 1.3 })}
          {show.saddleComp && line('sc', d.saddleCompensated[0], d.saddleCompensated[1], { color: 'var(--scale)', w: 1.6 })}
          {show.saddleComp && d.strings.map((s, i) => <circle key={'sd' + i} cx={s.sadComp.x} cy={s.sadComp.y} r={S * 0.0028} fill="var(--scale)" />)}
          {show.sidedots && ig && ig.side.map((s, i) => <circle key={'is' + i} data-k="fb-sidedot" cx={s.x} cy={s.y} r={s.r} fill="var(--brass)" />)}
          {show.bridge && bg && bg.outline && <polygon points={pts(bg.outline)} fill="none" stroke="var(--ghost)" strokeWidth="1.2" strokeDasharray="6 4" {...NS} />}
          {show.bridge && bg && bg.holes.map((h, i) => <circle key={'bh' + i} data-k="fb-hole" cx={h.x} cy={h.y} r={h.r} fill="none" stroke="var(--ghost)" strokeWidth="1.2" {...NS} />)}
          {show.bbox && <rect x={bb.x} y={bb.y} width={bb.w} height={bb.h} fill="none" stroke="var(--muted)" strokeWidth="1" strokeDasharray="7 5" {...NS} />}
          {sv && sv.strips.map((st, i) => (
            <g key={'sv' + i}>
              <polygon points={pts(st.quad)} fill="var(--board)" stroke="var(--muted)" strokeWidth="1" {...NS} />
              <polygon points={pts(st.nut)} fill="var(--well2)" stroke="var(--text)" strokeWidth="1" {...NS} />
              {!p.fretless && st.ticks.map((t) => line('t' + t.n, t.a, t.b, { color: 'var(--steel)', w: t.n % 12 === 0 ? 2 : 1 }))}
              {st.dots.map((q, j) => <circle key={j} cx={q.x} cy={q.y} r={q.r} fill="var(--brass)" />)}
              {text('sl', st.labelAt, st.label, { size: 0.62 })}
            </g>
          ))}
          {show.fretnums && d.frets.map((f) => text('fn' + f.n, plus(f.left, times(unit(minus(f.left, f.right)), S * 0.012)), f.n, { size: 0.72, anchor: 'end' }))}
          {show.dims && <>
            {text('dn', { x: d.centerline[0].x, y: d.centerline[0].y - S * 0.026 }, `Outer strings ${nf(d.info.nutStringSpan)} ${uw}`, { color: 'var(--text)' })}
            {text('ds', { x: d.centerline[1].x, y: d.centerline[1].y + S * 0.03 }, `Scale ${nf(p.scaleTreble)}${d.info.multiscale ? ` and ${nf(p.scaleBass)}` : ''} ${uw}`, { color: 'var(--text)' })}
            {d.frets.length >= 12 && text('dt', { x: d.frets[11].right.x + S * 0.012, y: d.frets[11].right.y }, `12th fret ${nf(d.info.width12)} ${uw}`, { anchor: 'start', size: 0.85 })}
          </>}
          {show.edgemargin && [d.strings[0], d.strings[d.strings.length - 1]].map((s, i) => line('em' + i, s.nut, s.sadComp, { color: 'var(--ghost)', dash: '7 5' }))}
          {show.centers && d.strings.slice(0, -1).map((s, i) => line('ce' + i, times(plus(s.nut, d.strings[i + 1].nut), 0.5), times(plus(s.sadComp, d.strings[i + 1].sadComp), 0.5), { dash: '3 4', o: 0.7 }))}
          {show.ruler && (() => {
            const a = d.outline[1], e = unit(minus(d.outline[2], a)), total = long(minus(d.outline[2], a)), step = uw === 'mm' ? 10 : 1, out = [];
            for (let i = 0; i * step <= total + 1e-6; i++) {
              const q = plus(a, times(e, i * step)), big = uw === 'in' || i % 5 === 0;
              out.push(line('r' + i, q, { x: q.x + S * (big ? 0.012 : 0.007), y: q.y }));
              if (big) out.push(text('rt' + i, { x: q.x + S * 0.015, y: q.y }, i * step, { anchor: 'start', size: 0.6 }));
            }
            return out;
          })()}
        </svg>
        <div className="viewopts">
          {onClose && <button className="btn small" data-k="board-close" onClick={onClose}>Back to the guitar</button>}
          <Menu label="Show" keep>
            <div className="chips">{VIEWS.map(([k, label]) => <button key={k} type="button" onClick={() => setShow({ ...Object.fromEntries(LAYERS.map(([l]) => [l, 0])), ...VIEW_PRESETS[k], binding: 1 })}>{label}</button>)}</div>
            <div className="sep" />
            {LAYERS.map(([k, label]) => <Check key={k} checked={!!show[k]} onChange={(v) => setShow({ ...show, [k]: v ? 1 : 0 })}>{label}</Check>)}
          </Menu>
        </div>
        {show.scallops && <div className="scallops"><label>Scallop from fret <input type="number" min="1" max="48" value={p.scallopFrom} onChange={(e) => e.target.value && set({ scallopFrom: +e.target.value })} /></label><label>to <input type="number" min="1" max="48" value={p.scallopTo} onChange={(e) => e.target.value && set({ scallopTo: +e.target.value })} /></label><span>In the picture only</span></div>}
        {show.xsection && <div className="ends" data-k="fb-ends">{[['Nut end', d.info.nutWidth, p.radiusNut], ['Other end', d.info.lastWidth, p.radiusTail]].map(([label, w, r]) => <EndView key={label} label={`${label}, radius ${nf(r)} ${uw}`} w={w} r={r} />)}</div>}
        <div className="zoomctl">
          <button onClick={() => zoom(1 / 1.25)} aria-label="Zoom in">+</button><button onClick={() => zoom(1.25)} aria-label="Zoom out">−</button><button className="z" onClick={() => setOwn(null)}>Fit</button>
        </div>
        <div className="hintline"><span>Drag to move · scroll to zoom · double-click to fit</span></div>
      </div>
      <div className={'frettable' + (open ? ' open' : '')}>
        <button type="button" className="fthead" data-k="fret-table" aria-expanded={open} onClick={() => setOpen(!open)}><svg className="chev" viewBox="0 0 12 12" aria-hidden="true"><path d="M4 2.5 7.5 6 4 9.5" /></svg>Fret positions<span>{d.frets.length} frets, measured from the nut in {{ in: 'inches', mm: 'millimeters', cm: 'centimeters' }[uw]}</span></button>
        {open && <div className="ftbody"><table><thead><tr><th>Fret</th>{(table5 ? ['Treble side', 'From the one before', 'Bass side', 'From the one before'] : ['From the nut', 'From the one before', 'To the saddle']).map((h, i) => <th key={i}>{h}</th>)}</tr></thead>
          <tbody>{d.frets.map((f, i) => {
            const q = d.frets[i - 1], v = (x) => x.toFixed(uw === 'mm' ? 3 : 4), step = (a, b) => (q ? v(a - b) : i === 0 && f.n === 1 ? v(a) : '');
            return <tr key={f.n}><td>{f.n === 0 ? 'Zero fret' : f.n}</td>{(table5 ? [v(f.distTreble), step(f.distTreble, q && q.distTreble), v(f.distBass), step(f.distBass, q && q.distBass)] : [v(f.distTreble), step(f.distTreble, q && q.distTreble), v(p.scaleTreble - f.distTreble)]).map((c, j) => <td key={j}>{c}</td>)}</tr>;
          })}</tbody></table></div>}
      </div>
    </div>
  );
}

// One end of the fretboard seen square on, its top curve at true proportion.
function EndView({ label, w, r }) {
  const half = w / 2, R = Math.max(r || half * 20, half + 1e-4), k = 130 / w, sag = (R - Math.sqrt(R * R - half * half)) * k;
  return <figure><svg viewBox="0 0 150 30" width="150" height="30" aria-hidden="true"><path d={`M10 24 A${R * k} ${R * k} 0 0 1 140 24`} fill="none" stroke="var(--brass)" strokeWidth="1.8" /><path d={`M10 24H140M75 24V${24 - sag}`} stroke="var(--edge)" fill="none" /></svg><figcaption>{label}</figcaption></figure>;
}
