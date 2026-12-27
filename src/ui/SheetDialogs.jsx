import React, { useEffect, useRef, useState } from 'react';
import { Check, Dialog, Len, Row, Seg } from './widgets.jsx';
import { MARKS, PAPERS, SHEET } from '../model/gridsheet.js';
import { neckGuide, sheetPDF } from '../export/sheet.js';
import { neckHalfAt } from '../model/design.js';
import { perspective } from '../core/marks.js';
import { fmtWithUnit } from '../core/units.js';
import { saveFile } from './files.js';
import { photoGhost } from './sheetPhoto.js';

// Printing the grid sheet.
export function PrintSheetDialog({ design, onClose, toast }) {
  const [paper, setPaper] = useState(design.units === 'in' ? 'letter' : 'a4'), [grid, setGrid] = useState(design.units === 'in' ? 'in' : 'mm'), [neck, setNeck] = useState(true);
  const u = design.units;
  const save = async () => {
    const n = design.neck, guide = neck ? neckGuide((y) => neckHalfAt(n, y), { heelY: n.scale - n.nutToHeel, top: SHEET.mid + SHEET.frame.y }) : null;
    const r = await saveFile(`guitar-grid-sheet-${grid === 'in' ? 'inches' : 'metric'}-${paper}.pdf`, sheetPDF({ paper, grid, neck: guide }).data); toast(r.message);
  };
  return (
    <Dialog title="Print a grid sheet to draw on" onClose={onClose}>
      <p>Six pages that tape together into one true-size sheet, with room for a body up to {fmtWithUnit(SHEET.frame.y * 2, u)} long and {fmtWithUnit(SHEET.frame.x * 2, u)} wide.</p>
      <div className="filelay">
        <Row label="Grid" wide><Seg wide label="Grid" value={grid} onChange={setGrid} options={[{ value: 'in', label: 'Inches, 1/4 in squares' }, { value: 'mm', label: 'Metric, 5 mm squares' }]} /></Row>
        <Row label="Paper" wide><Seg wide label="Paper" value={paper} onChange={setPaper} options={Object.entries(PAPERS).map(([value, p]) => ({ value, label: p.label }))} /></Row>
        <Check checked={neck} onChange={setNeck}>Show this design’s neck faintly, as a guide</Check>
      </div>
      <p><button className="btn primary" data-k="save-sheet" onClick={save}>Save the sheet as a PDF</button></p>
      <h4>How to use it</h4>
      <ol className="howto">
        <li>Print all six pages at 100% (“actual size”), not “fit to page”. Measure the bar on any page: it should be 6 in (152.4 mm).</li>
        <li>Lay each page over its neighbor’s dashed strip until the small crosses sit on each other, then tape. Pages 1 and 2 are the top row.</li>
        <li>Sketch in pencil. When you like the shape, go over its outline once with a black marker, all the way round so the line closes.</li>
        <li>Lay the sheet flat and photograph it from above, with all four corner targets in the picture.</li>
        <li>Come back to Photos and outlines, choose Add, then “Photo of your grid sheet”.</li>
      </ol>
      <p className="note">The grid counts from the centerline and the scale line, so what you draw lands in the same place on the guitar.</p>
    </Dialog>
  );
}

// Checking the photo's corners before it goes on the drawing.
export function SheetPhotoDialog({ photo, units, onUse, onClose }) {
  const [corners, setCorners] = useState(photo.corners), [moved, setMoved] = useState(!photo.match), [bar, setBar] = useState(SHEET.bar), [busy, setBusy] = useState(false), held = useRef(null), svg = useRef(null);
  useEffect(() => () => URL.revokeObjectURL(photo.url), [photo]);
  const at = (e) => { const m = svg.current.getScreenCTM().inverse(), p = new DOMPoint(e.clientX, e.clientY).matrixTransform(m); return { x: Math.max(0, Math.min(photo.w, p.x)), y: Math.max(0, Math.min(photo.h, p.y)) }; };
  const see = perspective(MARKS.corners, corners), F = SHEET.frame, R = Math.max(photo.w, photo.h) / 60, names = ['Top left', 'Top right', 'Bottom right', 'Bottom left'];
  const edge = see && [[-F.x, F.y], [F.x, F.y], [F.x, -F.y], [-F.x, -F.y]].map(([x, y]) => see({ x, y: y + SHEET.mid }));
  const move = (i, p) => { setCorners((c) => c.map((q, k) => (k === i ? p : q))); setMoved(true); };
  const use = () => { setBusy(true); setTimeout(() => { const g = photoGhost(photo, corners, moved, bar); setBusy(false); if (g) onUse(g); }, 30); };
  const off = photo.match && photo.match.off;
  return (
    <Dialog title="Square up the photo" onClose={onClose} wide>
      <p data-k="photo-said" className={photo.match ? undefined : 'warnline'}>{photo.match && !moved
        ? `Found ${photo.match.all.length} of the 10 targets. ${off <= 1.5 ? `The ones between the corners land within ${fmtWithUnit(Math.max(off, 0.1), units)} of where they belong.` : `The ones between the corners land ${fmtWithUnit(off, units)} from where they belong, so the pages may be taped a little out of line or the paper is not flat. The trace can be off by about that much.`}`
        : photo.match ? 'Set by hand. The blue outline should lie on the edge of the grid.' : 'The four corner targets could not all be found. Drag each ring onto the middle of its corner target; the lone black dot is just below the top left one.'}</p>
      <svg ref={svg} className="photocheck" viewBox={`0 0 ${photo.w} ${photo.h}`} onPointerMove={(e) => { if (held.current !== null) move(held.current, at(e)); }} onPointerUp={() => { held.current = null; }} onPointerCancel={() => { held.current = null; }}>
        <image href={photo.url} width={photo.w} height={photo.h} preserveAspectRatio="none" />
        {edge && <path d={`M${edge.map((p) => `${p.x} ${p.y}`).join('L')}Z`} fill="none" stroke="var(--blue)" strokeWidth="2" vectorEffect="non-scaling-stroke" />}
        {corners.map((p, i) => (
          <g key={i} data-corner={i} tabIndex={0} role="button" aria-label={`${names[i]} target. Arrow keys move it.`} style={{ cursor: 'grab' }}
            onPointerDown={(e) => { e.preventDefault(); held.current = i; svg.current.setPointerCapture(e.pointerId); }}
            onKeyDown={(e) => { const d = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[e.key]; if (d) { e.preventDefault(); const k = e.shiftKey ? 10 : 1; move(i, { x: p.x + d[0] * k, y: p.y + d[1] * k }); } }}>
            <circle cx={p.x} cy={p.y} r={R * 1.6} fill="transparent" /><circle cx={p.x} cy={p.y} r={R} fill="none" stroke="var(--torch)" strokeWidth="3" vectorEffect="non-scaling-stroke" />
            <path d={`M${p.x - R * 0.5} ${p.y}H${p.x + R * 0.5}M${p.x} ${p.y - R * 0.5}V${p.y + R * 0.5}`} stroke="var(--torch)" strokeWidth="1.5" vectorEffect="non-scaling-stroke" />
            <text x={p.x} y={p.y + (i < 2 ? R * 2.2 : -R * 1.5)} fontSize={R * 0.95} textAnchor="middle" fill="var(--torch)" stroke="#fff" strokeWidth={R * 0.2} paintOrder="stroke">{names[i]}</text>
          </g>))}
      </svg>
      <div className="filelay"><Row label="The 6 in bar on your print measures" htmlFor="sheet-bar"><Len id="sheet-bar" units={units} value={bar} min={100} max={200} onChange={setBar} /></Row></div>
      <p><button className="btn primary" data-k="use-photo" disabled={busy || !see} onClick={use}>{busy ? 'Working…' : 'Put it behind the guitar'}</button></p>
    </Dialog>
  );
}
