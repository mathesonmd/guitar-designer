import React, { useRef, useState } from 'react';
import { Tip } from './panelkit.jsx';
import { Len, Num, Seg, Row, Basis } from './widgets.jsx';
import { artAt, artFrom, inlayTrouble, shapesFrom, MARKER_FRETS } from '../fretboard/inlays.js';
import { joinLines } from '../model/controls.js';
import { parseDXF, parseSVG } from './ghostImport.js';
import { readText } from './files.js';

const start = <Basis kind="assumed" text="A starting value, not a measurement. Set it to your own taste." />;
const picture = (s) => { const v = s.polys.flat(), x = v.map((q) => q.x), y = v.map((q) => q.y), x0 = Math.min(...x), x1 = Math.max(...x), y0 = Math.min(...y), y1 = Math.max(...y), m = Math.max(x1 - x0, y1 - y0) * 0.06; return <svg viewBox={`${x0 - m} ${-y1 - m} ${x1 - x0 + 2 * m} ${y1 - y0 + 2 * m}`} width="34" height="34" aria-hidden="true"><path d={s.polys.map((r) => `M${r.map((q) => `${q.x},${-q.y}`).join('L')}Z`).join('')} fillRule="evenodd" fill="var(--brass)" /></svg>; };

// Inlay shapes from a drawing: which shape sits in front of which fret, and how big.
export default function OwnInlays({ p, d, u, set }) {
  const art = p.inlayArt, file = useRef(null), last = useRef(null), [said, setSaid] = useState('');
  const put = (patch) => set({ inlayArt: { ...art, ...patch } });
  const load = async (f) => {
    try {
      const text = await readText(f), res = /\.dxf$/i.test(f.name) ? parseDXF(text) : parseSVG(text, true), polys = joinLines(res.polys), name = f.name.replace(/\.[^.]+$/, '');
      const shapes = shapesFrom(polys, name);
      if (!shapes.length) { setSaid('No closed shape was found in that file. Turn text and strokes into outlines in your drawing program, then save it again.'); return; }
      last.current = { polys, name };
      set({ inlayArt: art ? { ...art, shapes, picks: {} } : artFrom(shapes, p.numFrets) });
      const open = polys.filter((q) => !q.closed).length;
      setSaid(`${shapes.length === 1 ? 'One shape' : `${shapes.length} shapes`} read from ${f.name}.${open ? ` ${open} ${open === 1 ? 'line that does' : 'lines that do'} not close ${open === 1 ? 'was' : 'were'} left out.` : ''}`);
    } catch (e) { setSaid('That file could not be read.'); }
  };
  const bad = art ? inlayTrouble(d, p) : [];
  return (
    <div data-k="own-inlays">
      <input ref={file} data-k="inlay-input" type="file" accept=".svg,.dxf" hidden onChange={(e) => { if (e.target.files[0]) load(e.target.files[0]); e.target.value = ''; }} />
      <div className="addrow"><button className="btn small" data-k="inlay-load" onClick={() => file.current.click()}>{art ? 'Load another file…' : 'Load an SVG or DXF…'}</button>
        {art && last.current && art.shapes.length > 1 && <button className="btn small" data-k="inlay-one" onClick={() => put({ shapes: shapesFrom(last.current.polys, last.current.name, true), picks: {} })}>Use it all as one inlay</button>}
        {art && last.current && art.shapes.length === 1 && shapesFrom(last.current.polys, 'x').length > 1 && <button className="btn small" onClick={() => put({ shapes: shapesFrom(last.current.polys, last.current.name), picks: {} })}>Use each shape by itself</button>}</div>
      {said && <p className="note" role="status">{said}</p>}
      {!art && <p className="note">No file loaded yet, so the face has no inlays.</p>}
      {art && <>
        <Row label="Size"><Seg label="Size" value={art.fit ? 'fit' : 'file'} onChange={(v) => put({ fit: v === 'fit' })} options={[{ value: 'fit', label: 'Fit each fret' }, { value: 'file', label: 'As drawn' }]} /></Row>
        {art.fit ? <>
          <Row label="Length, as a part of the fret gap" htmlFor="ia-len" basis={start}><Num id="ia-len" value={art.len} min={0.05} max={0.98} step={0.02} digits={2} onChange={(v) => put({ len: v })} /></Row>
          <Row label="At least this far from each edge" htmlFor="ia-inset" basis={start}><Len id="ia-inset" units={u} value={art.inset} min={0} max={40} onChange={(v) => put({ inset: v })} /></Row>
        </> : <Row label="Of the size in the file" htmlFor="ia-scale"><Num id="ia-scale" value={art.scale * 100} min={1} max={10000} step={5} digits={0} suffix="%" onChange={(v) => put({ scale: v / 100 })} /></Row>}
        <Row label="Turned" htmlFor="ia-turn"><Num id="ia-turn" value={art.turn} min={-360} max={360} step={15} digits={0} suffix="°" onChange={(v) => put({ turn: v })} /></Row>
        {bad.length > 0 && <p className="note warn" data-k="inlay-bad">The {bad.length === 1 ? 'inlay' : 'inlays'} at {bad.length === 1 ? 'fret' : 'frets'} {bad.join(', ')} {bad.length === 1 ? 'runs' : 'run'} over a fret or off the edge.</p>}
        <div className="inlaylist">{artAt(art).map(({ fret, shape }) => (
          <div className="inlayrow" key={fret}><label htmlFor={`ia-f${fret}`}>Fret {fret}</label>{shape >= 0 ? picture(art.shapes[shape]) : <span />}
            <select id={`ia-f${fret}`} value={shape} onChange={(e) => put({ picks: { ...art.picks, [fret]: +e.target.value } })}><option value={-1}>Nothing</option>{art.shapes.map((s, i) => <option key={i} value={i}>{s.name}</option>)}</select>
            <button type="button" className="btn small" aria-label={`Take fret ${fret} off the list`} onClick={() => put({ frets: art.frets.filter((f) => f !== fret) })}>×</button></div>
        ))}</div>
        <Row label="Add one at fret" htmlFor="ia-add"><select id="ia-add" value="" onChange={(e) => e.target.value && put({ frets: [...art.frets, +e.target.value].sort((a, b) => a - b) })}><option value="">Choose…</option>{Array.from({ length: p.numFrets }, (_, i) => i + 1).filter((f) => !art.frets.includes(f)).map((f) => <option key={f} value={f}>{f}{MARKER_FRETS.includes(f) ? ' (a usual marker)' : ''}</option>)}</select></Row>
        <Tip>One shape in the file is repeated at every marker. Several are laid out in the order they sit in the file, from the nut on, and start over when they run out. The top of the drawing points to the nut. The lines go into the DXF, SVG and build file exactly as shown.</Tip>
      </>}
    </div>
  );
}
