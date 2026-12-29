import React, { useMemo, useRef, useState, useEffect } from 'react';
import { derive } from '../model/derive.js';
import { buildTemplates } from '../model/templates.js';
import { prepare, LAYERS } from '../export/prepare.js';
import { toSVG, pathData } from '../export/svg.js';
import { toDXF } from '../export/dxf.js';
import { toPDF } from '../export/pdf.js';
import { makeZip } from '../export/zip.js';
import { saveFile, slug, inViewer } from './files.js';
import { fmtWithUnit } from '../core/units.js';
import { useSize } from './widgets.jsx';
import { WordsPanel } from './WordsPanel.jsx';
import { TEXT_SIZE } from '../model/sheettext.js';
import { newId } from '../model/design.js';

const HINT = 30; // room under the preview for the hint line
const SHOWN = [...LAYERS].reverse(); // the outline's filled shape goes under everything that is cut or engraved in it
const COLORS = { ENGRAVE: 'var(--bone-dim)', CUT_INSIDE: 'var(--ghost)', CUT_OUTSIDE: 'var(--torch)' };

export function buildPack(design) {
  const g = derive(design, { tol: 0.005 });
  const templates = buildTemplates(design, g);
  const prep = prepare(templates, { tol: 0.01 });
  return { g, templates, prep };
}

// The order of work, for the read-me.
function howToUse(t) {
  const has = (id) => t.sheets.some((s) => s.id === id), pins = t.dowels.length > 1, back = has('back');
  const pinWords = t.tabs ? 'Leave wood for the two tabs when you saw the blank. Drill the two dowel holes through the template into them, and right through: the back template uses the same two holes.' : null;
  const last = t.tabs ? ['When all the routing is done, saw the two tabs off along the engraved body edge and sand that spot flush. Nothing is left of the holes.'] : [];
  const deep = t.sheets.some((s) => s.labels.some((l) => /DEEPEST/.test(l.text.join(' ')))) ? ['Scribe the short slot marked DEEPEST too, and carry its line to the edge and square down the side of the body. Measure the depth on its label down from that face and mark it there. Draw the side reference line through that mark, up to where the dashed line meets the edge at each end, and shape to it.'] : [];
  const carve = has('carve1') ? ['For the carved top, rout every pocket first, with its depth measured from the flat middle. Then work through the carving templates in order: cut the wood outside each shape to the depth on it. Carve and sand the steps away until only their inside corners are left. Those corners lie on the finished surface.'] : [];
  const hollow = has('core') ? ['For the semi-hollow body, plane the core to the thickness on the chamber template. Clamp the top on it and drill the dowel holes through both, so the two go back in the same place. Take them apart, rout the chambers to their depth, and glue the top on with the dowels in. Then go on with the other templates.'] : [];
  if (t.layout === 'one') return [
    ...hollow,
    'The neck pocket is a notch in the edge of the top template. Rout it to pocket depth only. When you trim the body outline, stop at each side of the notch: following it would cut the pocket right through the body.',
    ...(pins ? [pinWords || 'Drill the dowel holes through the top template into the body, and put a dowel in each to bring a template back to the same place.'] : []),
    ...(t.sheets.some((s) => s.sides) ? ['The top template marks both faces. With its lettering up, use the long dashes and the FRONT labels. Turn it over on the same dowels for the back, and use the short dashes, whose labels say BACK.'] : []),
    ...deep, ...carve, ...last,
  ];
  return [
    ...hollow,
    'Draw a centerline on the blank. Lay the cavity template on it, line to line, and fix it down while the blank is still oversize.',
    ...(pins ? [pinWords ? `${pinWords} Put a dowel in each, so every other template goes back in the same place.` : `Drill the two dowel holes through the template into the blank. Put a dowel in each, so every other template goes back in the same place.${back ? ' The back template uses the same two spots: drill them right through the body to use dowels there too, or line the back template up by its edge and centerline.' : ''}`] : []),
    'Rout each opening to the depth on its label, and mark or drill the holes. For the neck pocket, start the bit in the open part past the body edge line, clear of the wood, and work in from there.',
    `Change to the body outline template on the same dowels. Trace it, saw outside the line${t.tabs ? ', tabs and all' : ''}, and rout to the edge.`,
    ...(t.sheets.some((s) => s.slots.length) ? ['Scribe through the dashed slots with a pencil or a knife to mark where each contour starts. Where a slot would come too near an edge or a hole, the line is engraved instead: carry it across by eye.'] : []),
    ...(t.sheets.some((s) => s.sides) ? ['The outline template marks both faces. With its lettering up, use the long dashes and the FRONT labels. Turn it over on the same dowels for the back, and use the short dashes, whose labels say BACK.'] : []),
    ...deep, ...carve,
    ...(t.sheets.some((s) => s.id.startsWith('add-')) ? ['Use an add-on template in place of the cavity template for that one pickup or bridge, on the same dowels.'] : []),
    ...last,
  ];
}

export function readme(design, templates, prep) {
  const u = design.units, o = templates.offsets;
  const L = (mm) => fmtWithUnit(mm, u);
  const lines = [
    `${design.name}`,
    `Routing templates from the Black Chapel Studios Guitar Designer`,
    `Made ${new Date().toISOString().slice(0, 10)}. All files are true size, in millimeters.`,
    '',
    'BEFORE YOU CUT WOOD',
    '1. Cut or print the templates, then measure the two engraved scale bars. Each is labeled with the length it must measure.',
    templates.unverified.length
      ? `2. These neck numbers have not been confirmed against a real neck and are engraved as CHECK notes: ${templates.unverified.map((k) => ({ nutToHeel: 'nut to end of heel', nutWidth: 'nut width', heelCornerR: 'heel corner radius', screwFromHeelEnd: 'neck screw position', boardPastHeel: 'fretboard overhang' }[k] || k)).join(', ')}. Measure them before cutting.`
      : '2. Check the neck and hardware you will use against the template before cutting.',
    '3. Make a test cut in scrap. These templates have been checked in software, not on a router.',
    ...howToUse(templates).map((t, i) => `${i + 4}. ${t}`),
    '',
    'FILES',
    '  *.dxf   for CAM and laser software (R12; arcs are arcs and round holes are circles)',
    '  *.svg   for laser software and vector editors',
    '  *.pdf   tiled pages to print at 100% and tape together',
    '  *.guitar.json   the design itself: open it in the Guitar Designer to keep working',
    '',
    'LAYERS (same names and colors in the DXF and SVG)',
    ...LAYERS.map((l) => `  ${l.name.padEnd(12)} ${l.color}  ${l.note}`),
    '',
    'ROUTING SETUP THESE TEMPLATES WERE MADE FOR',
    `  Body outline: ${design.tooling.outline.mode === 'bushing' ? `guide bushing ${L(design.tooling.outline.bushing)} with a ${L(design.tooling.outline.bit)} bit. Template edge is ${L(o.outline)} inside the finished outline.` : `bearing-guided ${L(design.tooling.outline.bit)} bit. Template edge is the finished edge.`}`,
    `  Cavities:     ${design.tooling.cavity.mode === 'bushing' ? `guide bushing ${L(design.tooling.cavity.bushing)} with a ${L(design.tooling.cavity.bit)} bit. Openings are ${L(o.cavity)} larger all round than the finished cavity.` : `bearing-guided ${L(design.tooling.cavity.bit)} bit. Openings are the finished cavity.`}`,
    `  Laser kerf allowance: ${o.kerf > 0 ? L(o.kerf) : 'none'}`,
    '',
    'SHEETS',
  ];
  for (const sh of templates.sheets) {
    const p = prep.sheets.find((s) => s.id === sh.id);
    lines.push(`  ${sh.name}${p ? `  (${L(p.w)} x ${L(p.h)})` : ''}${sh.side === 'back' ? '  mirrored, to lie on the back of the body' : ''}`);
    for (const l of sh.features) lines.push(`      ${l}`);
  }
  if (templates.problems.length) { lines.push('', 'PROBLEMS'); templates.problems.forEach((p) => lines.push('  ' + p)); }
  lines.push('', 'Black Chapel Studios. blackchapelstudios.com', '');
  return lines.join('\r\n');
}

export default function TemplatesView({ design, toast, change, edit, begin, commit }) {
  const { templates, prep } = useMemo(() => buildPack(design), [design]);
  const wrap = useRef(null), svgRef = useRef(null);
  const size = useSize(wrap);
  const [busy, setBusy] = useState('');
  const [vb, setVb] = useState(null);
  const full = { x: 0, y: 0, w: prep.width, h: prep.height };
  const box = vb || full;
  useEffect(() => { setVb(null); }, [prep.width, prep.height]);
  const drag = useRef(null);
  // the words: which template's list is open, which line is picked, and a line of the builder's own on its way somewhere
  const [open, setOpen] = useState(null), [held, setHeld] = useState(null);
  const sheets = templates.sheets.filter((s) => prep.sheets.some((q) => q.id === s.id));
  const at = open && sheets.find((s) => s.id === open.sheet), added = design.tooling.text.added;
  const setText = (id, patch, live) => (live ? edit : change)((d) => ({ ...d, tooling: { ...d.tooling, text: { ...d.tooling.text, added: d.tooling.text.added.map((t) => (t.id === id ? { ...t, ...patch } : t)) } } }));
  const addText = (sheet) => {
    const s = sheets.find((q) => q.id === sheet), b = s.bbox, id = newId('tx'), to = s.spare || { x: b.x0 + b.w * 0.3, y: b.y0 + b.h * 0.45 };
    change((d) => ({ ...d, tooling: { ...d.tooling, text: { ...d.tooling.text, added: [...d.tooling.text.added, { id, sheet, text: 'Your text', ...to, size: TEXT_SIZE.start, angle: 0 }] } } }));
    setOpen({ sheet, pick: id });
  };
  const base = slug(design.name);

  useEffect(() => {
    const el = svgRef.current;
    if (!el) return undefined;
    const wheel = (e) => {
      e.preventDefault();
      const r = el.getBoundingClientRect();
      setVb((cur) => {
        const b = cur || { x: 0, y: 0, w: prep.width, h: prep.height };
        const scale = Math.min(r.width / b.w, r.height / b.h);
        const ox = (r.width - b.w * scale) / 2, oy = (r.height - b.h * scale) / 2;
        const px = b.x + (e.clientX - r.left - ox) / scale, py = b.y + (e.clientY - r.top - oy) / scale;
        const k = Math.exp(e.deltaY * 0.0015), w = Math.max(20, Math.min(prep.width * 1.5, b.w * k)), f = w / b.w;
        return { x: px - (px - b.x) * f, y: py - (py - b.y) * f, w, h: b.h * f };
      });
    };
    el.addEventListener('wheel', wheel, { passive: false });
    return () => el.removeEventListener('wheel', wheel);
  }, [prep.width, prep.height]);

  const run = async (label, fn) => {
    setBusy(label);
    await new Promise((r) => setTimeout(r, 30));
    try { const res = await fn(); toast(res.message); } catch (e) { toast('Could not build that file: ' + (e && e.message ? e.message : 'unknown error')); }
    setBusy('');
  };
  const meta = { title: `${design.name}: routing templates`, desc: 'Black Chapel Studios Guitar Designer. Units: millimeters, true size.' };
  const pack = () => run('pack', () => {
    const files = [
      { name: 'README.txt', data: readme(design, templates, prep) },
      { name: `${base}-templates.dxf`, data: toDXF(prep) },
      { name: `${base}-templates.svg`, data: toSVG(prep, meta) },
      { name: `${base}-templates-letter.pdf`, data: toPDF(prep, { paper: 'letter', title: design.name }).data },
      { name: `${base}-templates-a4.pdf`, data: toPDF(prep, { paper: 'a4', title: design.name }).data },
      { name: `${base}.guitar.json`, data: JSON.stringify(design, null, 1) },
    ];
    return saveFile(`${base}-template-pack.zip`, new Blob([makeZip(files)], { type: 'application/zip' }));
  });

  const scaleNow = size.w ? Math.min((size.w - (at ? 324 : 0)) / box.w, Math.max(1, size.h - HINT) / box.h) : 1;
  return (
    <div className={'tview' + (at ? ' wording' : '')}>
      <div className="sheetwrap" ref={wrap}>
        <svg ref={svgRef} className="draw" viewBox={`${box.x} ${box.y} ${box.w} ${box.h}`} preserveAspectRatio="xMidYMid meet" role="img" aria-label="Template sheets preview"
          style={{ position: 'absolute', left: 0, top: 0, width: at ? 'calc(100% - 324px)' : '100%', height: `calc(100% - ${HINT}px)`, cursor: 'grab' }}
          onPointerDown={(e) => { e.currentTarget.setPointerCapture(e.pointerId); drag.current = { x: e.clientX, y: e.clientY, b: box }; }}
          onPointerMove={(e) => { const d = drag.current; if (!d) return;
            const far = Math.hypot(e.clientX - d.x, e.clientY - d.y); d.moved = d.moved || far > 3;
            if (d.own) { if (d.moved) setHeld({ id: d.word, dx: (e.clientX - d.x) / scaleNow, dy: (e.clientY - d.y) / scaleNow }); return; }
            if (d.word && !d.moved) return;
            setVb({ ...d.b, x: d.b.x - (e.clientX - d.x) / scaleNow, y: d.b.y - (e.clientY - d.y) / scaleNow }); }}
          onPointerUp={(e) => {
            const d = drag.current; drag.current = null; setHeld(null); if (!d || !d.word) return;
            if (!d.moved || d.own) setOpen({ sheet: d.sheet, pick: d.word });
            if (d.own && d.moved) { const t = added.find((q) => q.id === d.word); if (t) setText(t.id, { x: t.x + (e.clientX - d.x) / scaleNow, y: t.y - (e.clientY - d.y) / scaleNow }); }
          }}
          onPointerCancel={() => { drag.current = null; setHeld(null); }} onDoubleClick={() => setVb(null)}>
          {prep.sheets.map((s) => (
            <g key={s.id}>
              {SHOWN.map((L) => s.paths.filter((p) => p.layer === L.name).map((p, i) => (
                <path key={L.name + i} d={pathData(p.verts, p.closed, prep.height)} fill={L.name === 'CUT_OUTSIDE' ? 'var(--body)' : L.name === 'CUT_INSIDE' ? 'var(--forge)' : 'none'}
                  stroke={COLORS[L.name]} strokeWidth={L.name === 'ENGRAVE' ? 0.9 : 1.4} vectorEffect="non-scaling-stroke" strokeLinejoin="round" />
              )))}
              <text x={s.x + s.w / 2} y={prep.height - 2.5} textAnchor="middle" fontSize="5.5" fill="var(--bone-dim)" fontFamily="var(--font)">{s.name}</text>
            </g>
          ))}
          {sheets.map((s) => { // the words can be clicked, and the builder's own dragged
            const q = prep.sheets.find((p) => p.id === s.id), X = (x) => x - s.bbox.x0 + q.x, Y = (y) => prep.height - (y - s.bbox.y0 + q.y);
            const area = (b, k, own) => <rect key={k} className={'words' + (open && open.sheet === s.id && open.pick === k ? ' on' : '')} data-k={own ? 'own-text' : 'words'} data-sheet={s.id} data-id={k}
              x={X(b.x0) + (held && held.id === k ? held.dx : 0)} y={Y(b.y1) + (held && held.id === k ? held.dy : 0)} width={b.x1 - b.x0} height={b.y1 - b.y0} rx="1" vectorEffect="non-scaling-stroke"
              onDoubleClick={(e) => e.stopPropagation()}
              onPointerDown={(e) => { e.stopPropagation(); e.currentTarget.setPointerCapture(e.pointerId); drag.current = { word: k, own, sheet: s.id, x: e.clientX, y: e.clientY, b: box }; }}><title>{own ? 'Drag to move your text, click to change it' : 'Click to change these words'}</title></rect>;
            return <g key={'w' + s.id}>{s.words.filter((w) => w.box).map((w) => area(w.box, w.id))}{s.added.map((t) => area(t.box, t.id, true))}</g>;
          })}
        </svg>
        {at && <WordsPanel sheets={sheets} at={at} design={design} pick={open.pick} setOpen={setOpen} change={change} begin={begin} commit={commit} setText={setText} addText={addText} />}
        <div className="hintline"><span>Click any words to change them · drag to pan · scroll to zoom · double-click to fit</span><span>Shown at the size they will cut. Back sheets are mirrored.</span></div>
      </div>
      <div className="tbar">
        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
          <button className="btn primary" disabled={!!busy} onClick={pack}>{busy === 'pack' ? 'Building…' : 'Save template pack (.zip)'}</button>
          <button className="btn" disabled={!!busy} onClick={() => run('svg', () => saveFile(`${base}-templates.svg`, toSVG(prep, meta)))}>SVG</button>
          <button className="btn" disabled={!!busy} onClick={() => run('pdf', () => saveFile(`${base}-templates-letter.pdf`, new Blob([toPDF(prep, { paper: 'letter', title: design.name }).data], { type: 'application/pdf' })))}>PDF, Letter</button>
          <button className="btn" disabled={!!busy} onClick={() => run('pdfa4', () => saveFile(`${base}-templates-a4.pdf`, new Blob([toPDF(prep, { paper: 'a4', title: design.name }).data], { type: 'application/pdf' })))}>PDF, A4</button>
          <button className="btn" data-k="open-words" aria-expanded={!!at} onClick={() => setOpen(at ? null : { sheet: sheets[0].id, pick: null })}>Words on the templates</button>
          {!inViewer() && <button className="btn" disabled={!!busy} onClick={() => run('dxf', () => saveFile(`${base}-templates.dxf`, toDXF(prep)))}>DXF</button>}
        </div>
        <div className="legendkey">
          <span><i style={{ background: 'var(--torch)' }} />Cut last: template outline</span>
          <span><i style={{ background: 'var(--ghost)' }} />Cut first: openings, holes and scribing slots</span>
          <span><i style={{ background: 'var(--bone-dim)' }} />Engrave: centerline, labels, logo, scale bar</span>
        </div>
        <div style={{ flexBasis: '100%', color: 'var(--bone-dim)', fontSize: 11.5, lineHeight: 1.55 }}>
          <span title={prep.sheets.map((s) => s.name).join(', ')}>{prep.sheets.map((s) => `${s.name}: ${fmtWithUnit(s.w, design.units)} × ${fmtWithUnit(s.h, design.units)}`).join('   ·   ')}</span>
          {inViewer() && <span> · The pack holds the DXF, SVG, both PDFs, a read-me and the design file.</span>}
          {templates.problems.map((p, i) => <div key={i} style={{ color: 'var(--torch)' }}>{p}</div>)}
          {templates.unverified.length > 0 && <div style={{ color: 'var(--check)' }}>{templates.unverified.length} neck {templates.unverified.length === 1 ? 'dimension is' : 'dimensions are'} still unconfirmed and will be engraved as CHECK notes. Confirm them in the build checks (bottom left).</div>}
        </div>
      </div>
    </div>
  );
}
