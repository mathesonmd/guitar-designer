// "Cut it on a CNC router": sets up the cutting plan (src/export/cutplan.js), shows it on the blank, and then either makes our own
// toolpaths and G-code from it (src/cam), cut on screen and checked before they can be saved, or saves the plan with the add-on
// that makes the job in Vectric Aspire. The shop's sizes are remembered on this computer, not in the design.
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { derive } from '../model/derive.js';
import { buildCutPlan, contourSolid, reliefOf, hasContours } from '../export/cutplan.js';
import { gadgetFile, gadgetReadme, planFile, GADGET } from '../export/gadgetfiles.js';
import SCRIPT from '../export/gadget/Black_Chapel_Guitar.lua';
import { makeZip } from '../export/zip.js';
import { makeJob, missing, clash, readme, fileNames } from '../cam/job.js';
import { cleanCam, cleanBit, CAM_BASIS, CAM_LABELS, CAM_LIMITS } from '../data/cam.js';
import { CAM_HOW } from '../data/howto.js';
import { fmtWithUnit } from '../core/units.js';
import { loadCadEngine } from './cadEngine.js';
import { saveFile, slug, inViewer } from './files.js';
import { Basis, Check, Dialog, Len, memory, Num, Row, Seg } from './widgets.jsx';

const KEY = 'bcs-guitar-cam';
const pathOf = (p) => {
  const v = p.verts, n = v.length; let d = `M${v[0].x} ${v[0].y}`;
  for (let i = 0; i < (p.closed ? n : n - 1); i++) { const a = v[i], b = v[(i + 1) % n], u = a.bulge || 0; if (Math.abs(u) < 1e-6) d += `L${b.x} ${b.y}`; else { const c = Math.hypot(b.x - a.x, b.y - a.y), r = (c * (1 + u * u)) / (4 * Math.abs(u)); d += `A${r} ${r} 0 ${Math.abs(u) > 1 ? 1 : 0} ${u > 0 ? 1 : 0} ${b.x} ${b.y}`; } }
  return p.closed ? d + 'Z' : d;
};

// One side of the blank as it lies on the machine. `lit` is the cut being pointed at.
function Blank({ plan, side, lit }) {
  const used = new Map(side.layers.map((q) => [q.name, q.use])), on = lit ? new Set(lit.layers) : null, pad = Math.max(plan.W, plan.L) * 0.02;
  const kind = (p) => used.get(p.layer), order = ['outline', 'area', 'pocket', 'done', 'hole', 'nodepth', 'guide', 'hold'];
  return (
    <svg className="blankpic" data-k="blank" viewBox={`${-pad} ${-pad} ${plan.W + 2 * pad} ${plan.L + 2 * pad}`} role="img" aria-label={`The ${side.title.toLowerCase()} of the body in its blank`}>
      <g transform={`translate(0 ${plan.L}) scale(1 -1)`}>
        <rect className="wood" x="0" y="0" width={plan.W} height={plan.L} />
        {side.paths.filter((p) => kind(p) === 'outline').map((p, i) => <path key={i} className="kerf" d={pathOf(p)} style={{ strokeWidth: plan.shop.rough * 2 }} />)}
        {[...side.paths].sort((a, b) => order.indexOf(kind(a)) - order.indexOf(kind(b))).map((p, i) => { const c = `k-${kind(p)}${on ? (on.has(p.layer) ? ' lit' : ' dim') : ''}`; return p.circle ? <circle key={i} className={c} cx={p.circle.x} cy={p.circle.y} r={p.circle.r} /> : <path key={i} className={c} d={pathOf(p)} />; })}
        {side.ops.flatMap((o) => o.tabs || []).map((t, i) => <circle key={i} className="tab" cx={t.x} cy={t.y} r={plan.shop.tabLen / 2} />)}
      </g>
    </svg>
  );
}

// What the cut leaves, seen from above in low light, so the marks of the bit show.
function Cut({ cut, body, line, W, L }) {
  const at = useRef(null);
  useEffect(() => {
    const c = at.current, { nx, ny, dx, dy, z, T } = cut, x = c.getContext('2d'), im = x.createImageData(nx, ny); c.width = nx; c.height = ny;
    for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) {
      const o = j * nx + i, l = z[i ? o - 1 : o], r = z[i < nx - 1 ? o + 1 : o], d = z[j ? o - nx : o], u = z[j < ny - 1 ? o + nx : o], gx = Math.max(-4, Math.min(4, (r - l) / (2 * dx))), gy = Math.max(-4, Math.min(4, (u - d) / (2 * dy))), n = Math.sqrt(1 + gx * gx + gy * gy), lit = Math.max(0, (0.5 * gx - 0.5 * gy + 0.7) / n), deep = 1 - 0.45 * Math.min(1, (T - z[o]) / T), k = (0.35 + 0.9 * lit) * deep, p = ((ny - 1 - j) * nx + i) * 4, through = z[o] <= 0;
      im.data[p] = through ? 92 : Math.min(255, 214 * k); im.data[p + 1] = through ? 96 : Math.min(255, 176 * k); im.data[p + 2] = through ? 102 : Math.min(255, 128 * k); im.data[p + 3] = 255;
    }
    x.putImageData(im, 0, 0);
  }, [cut]);
  return <div className="cutpic" data-k="cutpic" role="img" aria-label={`The ${body} as the G-code leaves it`}><canvas ref={at} /><svg viewBox={`0 0 ${W} ${L}`}><path transform={`translate(0 ${L}) scale(1 -1)`} d={`M${line.map((q) => `${q.x.toFixed(2)} ${q.y.toFixed(2)}`).join('L')}Z`} /></svg></div>;
}
// One of a bit's own numbers: empty until it is typed in.
function BitBox({ id, value, digits, label, onChange }) {
  const [text, setText] = useState(null), shown = value > 0 ? String(+value.toFixed(digits)) : '';
  const done = () => { if (text !== null && text !== shown) { const v = parseFloat(text); onChange(Number.isFinite(v) && v > 0 ? v : 0); } setText(null); };
  return <input id={id} type="text" inputMode="decimal" aria-label={label} className={value > 0 ? undefined : 'todo'} value={text === null ? shown : text} onChange={(e) => setText(e.target.value)} onBlur={done} onKeyDown={(e) => { if (e.key === 'Enter') e.target.blur(); }} />;
}
const WAYS = { level: 'level passes along the slope', edge: 'passes round the edge', grain: 'passes with the grain' };
const FIELDS = [['n', 'Tool number', 0], ['rpm', 'Speed', 0, 'rpm'], ['feed', 'Feed', 1, 'min'], ['plunge', 'Plunge', 1, 'min'], ['pass', 'Depth per pass', 3, 'len'], ['flute', 'Cutting length', 3, 'len']];

export default function CutDialog({ design, onClose, toast }) {
  const g = useMemo(() => derive(design, { tol: 0.005 }), [design]), u = design.units;
  const [raw, setRaw] = useState(() => memory.get(KEY, {})), shop = useMemo(() => cleanCam(raw), [raw]), [skin, setSkin] = useState(null), [face, setFace] = useState(null), [lit, setLit] = useState(null), [busy, setBusy] = useState(''), [job, setJob] = useState(null), [said, setSaid] = useState(null);
  // the contours were measured for one place in one blank: anything that moves the body needs them measured again
  const bare = useMemo(() => buildCutPlan(design, g, shop), [design, g, shop]), place = `${bare.W} ${bare.L} ${bare.y}`, plan = useMemo(() => (skin && skin.place === place ? buildCutPlan(design, g, shop, skin.relief) : bare), [bare, skin, place, design, g, shop]);
  const set = (patch) => { const next = { ...raw, ...patch }; setRaw(next); memory.set(KEY, next); setSaid(null); setJob(null); };
  const own = shop.how === 'gcode', todo = own ? missing(plan, shop) : [], twice = own ? clash(plan, shop) : null, setBit = (key, f, v) => set({ bits: { ...shop.bits, [key]: { ...cleanBit(shop.bits[key]), [f]: v } } }), k = u === 'in' ? 25.4 : 1, seen = job && job.checks.find((c) => c.side === (face || plan.ordered[0].side));
  const side = plan.sides.find((q) => q.side === face) || plan.ordered[0], size = (v) => fmtWithUnit(v, u), curved = hasContours(design, g), stuck = curved && inViewer();
  const step = shop.finishStep || shop.finish / 10, ridge = shop.finish / 2 - Math.sqrt(Math.max(0, (shop.finish / 2) ** 2 - (step / 2) ** 2)), len = (k, extra = {}) => <Row key={k} label={CAM_LABELS[k]} htmlFor={`cam-${k}`} basis={<Basis kind={CAM_BASIS[k] === 'assumed' ? 'assumed' : ''} text={CAM_HOW[k]} />}><Len id={`cam-${k}`} units={u} value={shop[k]} min={CAM_LIMITS[k][0]} max={CAM_LIMITS[k][1]} onChange={(v) => set({ [k]: v })} {...extra} /></Row>;

  const paint = () => new Promise((r) => setTimeout(r, 60));
  // the plan with its contours measured, which takes the 3D engine
  const whole = async () => {
      let made = plan;
      if (plan.contours === 'waiting') {
        setBusy('Fetching the 3D engine…');
        let cad; try { cad = await loadCadEngine(); } catch (e) { throw new Error('The 3D engine could not be fetched. Check your connection and try again.'); }
        setBusy('Measuring the contours…'); await paint();
        const relief = reliefOf(contourSolid(cad, design, g), plan); setSkin({ place, relief }); made = buildCutPlan(design, g, shop, relief);
      }
      return made;
  };
  const work = async () => {
    setSaid(null); setJob(null);
    try {
      const made = await whole(); if (missing(made, shop).length) throw new Error('needs');
      const steps = makeJob(made, shop, u); let r = steps.next(); while (!r.done) { setBusy(r.value); await paint(); r = steps.next(); }
      setJob({ ...r.value, plan: made }); setLit(null);
    } catch (e) { setSaid({ ok: false, message: e && e.message === 'needs' ? 'Another bit is needed for the contours. Fill in its numbers in the table.' : 'The toolpaths could not be worked out for this design. Nothing was saved.' }); console.warn(e); }
    setBusy('');
  };
  const saveJob = async () => {
    const name = slug(design.name), names = fileNames(job, name, shop.ext), res = await saveFile(`${name}-gcode.zip`, new Blob([makeZip([{ name: 'READ ME FIRST.txt', data: readme(job, job.plan, shop, u, names) }, ...job.files.map((f, i) => ({ name: names[i], data: f.text }))])], { type: 'application/zip' }));
    setSaid(res); toast(res.message);
  };
  const save = async () => {
    setSaid(null);
    try {
      const made = await whole();
      const name = slug(design.name), file = `${name}.bcplan`;
      const res = await saveFile(`${name}-aspire.zip`, new Blob([makeZip([{ name: 'READ ME FIRST.txt', data: gadgetReadme(made, file) }, { name: file, data: planFile(made) }, { name: `${GADGET}.vgadget`, data: gadgetFile(SCRIPT) }])], { type: 'application/zip' }));
      setSaid(res); toast(res.message);
    } catch (e) { setSaid({ ok: false, message: e instanceof Error && e.message ? e.message : 'The cutting plan could not be made from this design.' }); }
    setBusy('');
  };

  const off = (v) => (v < 0.0127 ? `under ${size(0.0254)}` : size(v)), steps = job && job.sides.find((q) => q.side === side.side).steps;
  const verdict = (c) => (c.bad.length ? 'The G-code has a line that could not be read back.' : c.crashes.length ? 'A fast move runs into the wood.' : !c.ok ? `It cuts ${size(c.deep)} too deep in places.` : c.left ? `It never cuts too deep, but it leaves up to ${size(c.proud)} of wood standing in corners or narrow places the bits can’t reach. Clean those out by hand.` : `It matches your design. Away from edges, the deepest cut below it is ${off(c.deep)} and the most wood left above it is ${off(c.proud)}.`);
  const blank = (k, need) => (
    <Row label={CAM_LABELS[k]} htmlFor={`cam-${k}`} basis={<Basis text={CAM_HOW[k]} />}>
      <Len id={`cam-${k}`} units={u} value={k === 'blankW' ? plan.W : plan.L} min={CAM_LIMITS[k][0]} max={CAM_LIMITS[k][1]} onChange={(v) => set({ [k]: v })} />
      {shop[k] && Math.abs(shop[k] - need) > 0.01 ? <button className="btn small" data-k={`${k}-need`} onClick={() => set({ [k]: null })}>Use {size(need)}</button> : null}
    </Row>
  );
  const wait = !plan.ok ? 'Fix the problem above first.' : stuck ? 'This view can’t work out the contours. Open the designer on its own page.' : twice ? `Two bits have the tool number ${twice}. Give each its own.` : todo.length ? 'Fill in every number in the table of bits to make the G-code.' : '';
  return (
    <Dialog wide title="Cut it on a CNC router" onClose={onClose} foot={own ? <>
      <p role="status" data-k="cut-status" style={(said && !said.ok) || (job && !job.ok) ? { color: 'var(--torch)' } : undefined}>{busy || (said ? said.message : job ? (job.ok ? 'Checked. Run it in the air above the blank first.' : 'The check found a problem, so these files can’t be saved.') : wait || 'The app cuts the G-code on screen and compares it with your design.')}</p>
      <button className={`btn ${job && job.ok ? '' : 'primary'}`} data-k="make-gcode" disabled={!!busy || !!wait} onClick={work}>{job ? 'Work it out again' : 'Make and check the G-code'}</button>
      {job && job.ok && <button className="btn primary" data-k="save-gcode" disabled={!!busy} onClick={saveJob}>Save the G-code (.zip)</button>}
    </> : <>
      <p role="status" data-k="aspire-status" style={said && !said.ok ? { color: 'var(--torch)' } : undefined}>{said ? said.message : stuck ? 'This view can’t work out the contours. Open the designer on its own page to save this plan.' : 'Preview every toolpath in Aspire before you cut.'}</p>
      <button className="btn primary" data-k="save-aspire" disabled={!!busy || !plan.ok || stuck} onClick={save}>{busy || 'Save the plan and the add-on (.zip)'}</button>
    </>}>
      <Seg wide label="How to cut it" value={shop.how} onChange={(v) => set({ how: v })} options={[{ value: 'gcode', label: 'G-code from here' }, { value: 'aspire', label: 'Vectric Aspire' }]} />
      {own ? <>
        <p>This makes the toolpaths and the G-code for the body, with no other program. Contours are cut in passes that follow the shape, pockets and the outline get a light last pass, and all the work for one bit is done together.</p>
        <p className="note warn" data-k="cut-new">Beta. It has only been cut on screen, never on a router. The neck is not in it yet.</p>
      </> : <>
        <p>This saves a cutting plan for the body, and an add-on that turns it into a finished Aspire job: the shapes on their layers, the contours, and every toolpath in order. You pick the bits from your own tool list, with your own feeds and speeds.</p>
        <p className="note warn" data-k="aspire-new">Beta, and not yet run in Aspire itself. It has only been tested against Vectric’s documentation, and nothing has been cut from it. The neck is not in it yet.</p>
        <p className="note" data-k="vcarve">In VCarve Pro the add-on makes everything but the arm, belly and edge contours. VCarve Desktop can’t run add-ons: use the files for CNC there.</p>
      </>}
      {plan.problems.map((t) => <p key={t} className="warnline" data-k="aspire-problem">{t}</p>)}
      <div className="camlay">
        <div>
          <h4>The blank</h4>
          {blank('blankW', plan.need.W)}{blank('blankL', plan.need.L)}
          <Row label="Thickness"><span data-k="cam-thick">{size(plan.T)}</span></Row>
          <p className="note">Plane it to exactly this. Every depth is measured from its face.</p>
          {plan.one ? <p className="note">Nothing is cut from the back, so the body is cut from the top alone.</p> : <>
            <Row label="Lined up by" wide><Seg wide label="Lined up by" value={shop.align} onChange={(v) => set({ align: v })} options={[{ value: 'dowels', label: 'Dowels on the centerline' }, { value: 'blocks', label: 'Blocks at a corner' }]} /></Row>
            {shop.align === 'dowels' ? <>{len('dowel')}{len('dowelInto')}</> : <p className="note">The blocks go at the bottom left corner. The blank has to be square and exactly as wide as this, because turning it over swaps its left and right edges.</p>}
            <Row label="Side to cut first" wide><Seg wide label="Side to cut first" value={shop.first} onChange={(v) => set({ first: v })} options={[{ value: 'top', label: 'Top' }, { value: 'back', label: 'Back' }]} /></Row>
          </>}
          <h4>Bits</h4>
          {len('rough')}{len('finish')}{len('small')}
          {own && curved && <>
            <h4>Contour finish</h4>
            <Row label="Passes" wide basis={<Basis kind="assumed" text={CAM_HOW.passes} />}><Seg wide label="Finishing passes" value={shop.passes} onChange={(v) => set({ passes: v })} options={[{ value: 'auto', label: 'Follow the shape' }, { value: 'grain', label: 'With the grain' }, { value: 'edge', label: 'Round the edge' }]} /></Row>
            <Row label={CAM_LABELS.finishStep} htmlFor="cam-finishStep" basis={<Basis text={CAM_HOW.finishStep} />}><Len id="cam-finishStep" units={u} value={step} min={CAM_LIMITS.finishStep[0]} max={CAM_LIMITS.finishStep[1]} onChange={(v) => set({ finishStep: v })} /></Row>
            <p className="note" data-k="ridge">Ridges about {u === 'in' ? `${(ridge / 25.4).toFixed(4)} in` : `${ridge.toFixed(3)} mm`} high are left to sand.</p>
            <Row label="Cut one way only" basis={<Basis text={CAM_HOW.oneWay} />}><Check checked={shop.oneWay} onChange={(v) => set({ oneWay: v })} /></Row>
          </>}
          <h4>Outline</h4>
          {!plan.one && <Row label="Cut from" wide><Seg wide label="Cut the outline from" value={shop.outline} onChange={(v) => set({ outline: v })} options={[{ value: 'second', label: 'The second side' }, { value: 'both', label: 'Half from each side' }]} /></Row>}
          <Row label={CAM_LABELS.tabs} htmlFor="cam-tabs" basis={<Basis kind="assumed" text={CAM_HOW.tabs} />}><Num id="cam-tabs" value={shop.tabs} min={0} max={12} onChange={(v) => set({ tabs: v })} /></Row>
          {shop.tabs > 0 && <>{len('tabLen')}{len('tabThick')}</>}
          <details><summary>More settings</summary>
            {len('leave')}{len('past')}{len('safe')}
            {own && <>
              {len('skin')}
              <Row label="Last pass on walls" wide basis={<Basis text={CAM_HOW.wall} />}><Seg wide label="Last pass on walls" value={shop.wall} onChange={(v) => set({ wall: v })} options={[{ value: 'conventional', label: 'Conventional' }, { value: 'climb', label: 'Climb' }]} /></Row>
              <Row label="File ending" htmlFor="cam-ext"><select id="cam-ext" value={shop.ext} onChange={(e) => set({ ext: e.target.value })}>{['nc', 'tap', 'gcode', 'ngc', 'cnc', 'txt'].map((e) => <option key={e} value={e}>.{e}</option>)}</select></Row>
            </>}
            <Row label="Z is zero at" wide><Seg wide label="Z is zero at" value={shop.zero} onChange={(v) => set({ zero: v })} options={[{ value: 'top', label: 'Top of the blank' }, { value: 'bed', label: 'Bottom of the blank' }]} /></Row>
          </details>
        </div>
        <div>
          {plan.ordered.length > 1 && <Seg wide label="Side shown" value={side.side} onChange={(v) => { setFace(v); setLit(null); }} options={plan.ordered.map((q, i) => ({ value: q.side, label: `${q.title}, cut ${i ? 'second' : 'first'}` }))} />}
          {seen ? <Cut cut={seen.cut} body={side.title.toLowerCase()} W={job.plan.W} L={job.plan.L} line={side.side === 'top' ? job.plan.body : job.plan.body.map((q) => ({ x: job.plan.W - q.x, y: q.y }))} /> : <Blank plan={plan} side={side} lit={lit && side.ops.find((o) => o.n === lit)} />}
          {seen && <div className={seen.ok ? 'note' : 'warnline'} data-k="cut-check"><p>{verdict(seen)}</p><p>About {Math.max(1, Math.round(seen.minutes))} minutes of cutting at your feeds, with {seen.changes} {seen.changes === 1 ? 'change' : 'changes'} of bit.</p></div>}
          <h4>The cuts, in order</h4>
          <ol className="cuts" data-k="cuts" start={side.ops.length ? side.ops[0].n : 1}>
            {steps ? steps.map((q, i) => <li key={i} value={i + 1}><b>{q.name}</b><span>{size(q.op.depth)} deep, bit {shop.bits[q.bit].n}{q.how && q.how.length ? `, ${WAYS[q.how[0].way]}` : ''}</span></li>) : side.ops.map((o) => <li key={o.n} tabIndex={0} onMouseEnter={() => setLit(o.n)} onMouseLeave={() => setLit(null)} onFocus={() => setLit(o.n)} onBlur={() => setLit(null)}><b>{o.name}</b><span>{size(o.depth)} deep{o.count > 1 ? `, ${o.count} of them` : ''}{o.what ? `, ${o.what}` : ''}</span></li>)}
          </ol>
          {plan.contours === 'waiting' && <p className="note" data-k="contours-wait">The arm, belly and edge contours are worked out {own ? 'when you make the G-code' : 'when you save'}, and then join this list.</p>}
        </div>
      </div>
      {own ? <>
        <h4>Your bits <Basis kind="" text={CAM_HOW.bits} /></h4>
        <div className="bitwrap"><table className="bits" data-k="own-bits"><thead><tr><th>Bit</th>{FIELDS.map(([f, name, , kind]) => <th key={f}>{name}{kind ? <span>{kind === 'rpm' ? 'rpm' : kind === 'min' ? `${u}/min` : u}</span> : null}</th>)}<th>Has to reach</th></tr></thead>
          <tbody>{plan.bits.map((b) => { const t = cleanBit(shop.bits[b.key]); return <tr key={b.key}><td>{size(b.d)} {b.what.replace(/, .*/, '').toLowerCase()}</td>{FIELDS.map(([f, name, digits, kind]) => { const c = kind === 'min' || kind === 'len' ? k : 1; return <td key={f}>{f === 'flute' && b.key.startsWith('drill') ? '' : <BitBox id={`bit-${b.key}-${f}`} label={`${name}, ${size(b.d)} ${b.what}`} value={t[f] / c} digits={digits} onChange={(v) => setBit(b.key, f, v * c)} />}</td>; })}<td className="v">{b.depth ? size(b.depth) : ''}</td></tr>; })}</tbody></table></div>
        <Row label="Router control" basis={<Basis text={CAM_HOW.control} />}><Seg label="Router control" value={shop.control} onChange={(v) => set(v === 'centroid' ? { control: v, ext: 'cnc' } : { control: v })} options={[{ value: 'centroid', label: 'Centroid CNC12' }, { value: 'other', label: 'Another' }]} /></Row>
        <Row label="My router changes its own bits" basis={<Basis text={CAM_HOW.changer} />}><Check checked={shop.changer} onChange={(v) => set({ changer: v })} /></Row>
        {shop.control === 'centroid'
          ? <Row label="Write G43 after each change of bit" basis={<Basis text={CAM_HOW.centroidLengths} />}><Check checked={shop.centroidLengths} onChange={(v) => set({ centroidLengths: v })} /></Row>
          : <Row label="The control keeps tool lengths (G43)" basis={<Basis text={CAM_HOW.lengths} />}><Check checked={shop.lengths} onChange={(v) => set({ lengths: v })} /></Row>}
      </> : <>
      <h4>Bits you need, and how far they have to reach</h4>
      <table data-k="cam-bits"><tbody>{plan.bits.map((b) => <tr key={b.key}><td className="v">{size(b.d)}</td><td>{b.what}</td><td className="v">{b.depth ? `reaches ${size(b.depth)}` : ''}</td></tr>)}</tbody></table>
      </>}
      {plan.notes.length > 0 && <><h4>Good to know</h4><ul className="plain">{plan.notes.map((t) => <li key={t}>{t}</li>)}</ul></>}
      <h4>How to use it</h4>
      {own ? <ol className="howto">
        <li>Copy your bits’ numbers from the tool list you use now, then press “Make and check the G-code”.</li>
        <li>Look at both sides, save the zip, and open the files in your control’s own preview.</li>
        <li>Set X and Y to zero at the bottom left corner of the blank, and Z on {shop.zero === 'bed' ? 'the bed under it' : 'the face that is up'}.</li>
        <li>Run each file in the air above the blank first, with a hand on the stop button.</li>
        {!plan.one && shop.align === 'dowels' && <li>The router stops after it drills the dowel holes. Push the dowels in below the surface of the wood, then press start. For the second side, turn the blank over like the page of a book, onto the same dowels.</li>}
      </ol> : <ol className="howto">
        <li>Unzip the file. In Aspire, open the Gadgets menu, choose Install Gadget and pick {GADGET}.vgadget. You do this once.</li>
        <li>In the Gadgets menu, choose Black Chapel Guitar, and pick the file that ends in .bcplan.</li>
        <li>Pick each bit from your tool list, then press “Make the job”.</li>
        <li>Preview both sides. Check each depth against the length of your bit.</li>
        {!plan.one && shop.align === 'dowels' && <li>On the machine, the first cut drills the dowel holes through the blank and into the spoilboard. Push the dowels in below the surface before you go on. For the second side, turn the blank over like the page of a book, onto the same dowels.</li>}
      </ol>}
    </Dialog>
  );
}
