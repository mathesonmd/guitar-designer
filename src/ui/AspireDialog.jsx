// "Cut it with Vectric Aspire": sets up the cutting plan (src/export/cutplan.js), shows it on the blank, and saves it with the
// add-on that turns it into toolpaths. The shop's sizes are remembered on this computer, not in the design.
import React, { useMemo, useState } from 'react';
import { derive } from '../model/derive.js';
import { buildCutPlan, contourSolid, reliefOf, hasContours } from '../export/cutplan.js';
import { gadgetFile, gadgetReadme, planFile, GADGET } from '../export/gadgetfiles.js';
import SCRIPT from '../export/gadget/Black_Chapel_Guitar.lua';
import { makeZip } from '../export/zip.js';
import { cleanCam, CAM_BASIS, CAM_LABELS, CAM_LIMITS } from '../data/cam.js';
import { CAM_HOW } from '../data/howto.js';
import { fmtWithUnit } from '../core/units.js';
import { loadCadEngine } from './cadEngine.js';
import { saveFile, slug, inViewer } from './files.js';
import { Basis, Dialog, Len, memory, Num, Row, Seg } from './widgets.jsx';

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

export default function AspireDialog({ design, onClose, toast }) {
  const g = useMemo(() => derive(design, { tol: 0.005 }), [design]), u = design.units;
  const [raw, setRaw] = useState(() => memory.get(KEY, {})), shop = useMemo(() => cleanCam(raw), [raw]), [skin, setSkin] = useState(null), [face, setFace] = useState(null), [lit, setLit] = useState(null), [busy, setBusy] = useState(''), [said, setSaid] = useState(null);
  // the contours were measured for one place in one blank: anything that moves the body needs them measured again
  const bare = useMemo(() => buildCutPlan(design, g, shop), [design, g, shop]), place = `${bare.W} ${bare.L} ${bare.y}`, plan = useMemo(() => (skin && skin.place === place ? buildCutPlan(design, g, shop, skin.relief) : bare), [bare, skin, place, design, g, shop]);
  const set = (patch) => { const next = { ...raw, ...patch }; setRaw(next); memory.set(KEY, next); setSaid(null); };
  const side = plan.sides.find((q) => q.side === face) || plan.ordered[0], size = (v) => fmtWithUnit(v, u), curved = hasContours(design, g), stuck = curved && inViewer();
  const len = (k, extra = {}) => <Row key={k} label={CAM_LABELS[k]} htmlFor={`cam-${k}`} basis={<Basis kind={CAM_BASIS[k] === 'assumed' ? 'assumed' : ''} text={CAM_HOW[k]} />}><Len id={`cam-${k}`} units={u} value={shop[k]} min={CAM_LIMITS[k][0]} max={CAM_LIMITS[k][1]} onChange={(v) => set({ [k]: v })} {...extra} /></Row>;

  const save = async () => {
    setSaid(null);
    try {
      let made = plan; const paint = () => new Promise((r) => setTimeout(r, 60));
      if (plan.contours === 'waiting') {
        setBusy('Fetching the 3D engine…');
        let cad; try { cad = await loadCadEngine(); } catch (e) { throw new Error('The 3D engine could not be fetched. Check your connection and try again.'); }
        setBusy('Measuring the contours…'); await paint();
        const relief = reliefOf(contourSolid(cad, design, g), plan); setSkin({ place, relief }); made = buildCutPlan(design, g, shop, relief);
      }
      const name = slug(design.name), file = `${name}.bcplan`;
      const res = await saveFile(`${name}-aspire.zip`, new Blob([makeZip([{ name: 'READ ME FIRST.txt', data: gadgetReadme(made, file) }, { name: file, data: planFile(made) }, { name: `${GADGET}.vgadget`, data: gadgetFile(SCRIPT) }])], { type: 'application/zip' }));
      setSaid(res); toast(res.message);
    } catch (e) { setSaid({ ok: false, message: e instanceof Error && e.message ? e.message : 'The cutting plan could not be made from this design.' }); }
    setBusy('');
  };

  const blank = (k, need) => (
    <Row label={CAM_LABELS[k]} htmlFor={`cam-${k}`} basis={<Basis text={CAM_HOW[k]} />}>
      <Len id={`cam-${k}`} units={u} value={k === 'blankW' ? plan.W : plan.L} min={CAM_LIMITS[k][0]} max={CAM_LIMITS[k][1]} onChange={(v) => set({ [k]: v })} />
      {shop[k] && Math.abs(shop[k] - need) > 0.01 ? <button className="btn small" data-k={`${k}-need`} onClick={() => set({ [k]: null })}>Use {size(need)}</button> : null}
    </Row>
  );
  return (
    <Dialog wide title="Cut it with Vectric Aspire" onClose={onClose} foot={<>
      <p role="status" data-k="aspire-status" style={said && !said.ok ? { color: 'var(--torch)' } : undefined}>{said ? said.message : stuck ? 'This view can’t work out the contours. Open the designer on its own page to save this plan.' : 'Preview every toolpath in Aspire before you cut.'}</p>
      <button className="btn primary" data-k="save-aspire" disabled={!!busy || !plan.ok || stuck} onClick={save}>{busy || 'Save the plan and the add-on (.zip)'}</button>
    </>}>
      <p>This saves a cutting plan for the body, and an add-on that turns it into a finished Aspire job: the shapes on their layers, the contours, and every toolpath in order. You pick the bits from your own tool list, with your own feeds and speeds.</p>
      <p className="note warn" data-k="aspire-new">New and not yet run in Aspire itself. It has only been tested against Vectric’s documentation, and nothing has been cut from it. The neck is not in it yet.</p>
      <p className="note" data-k="aspire-vcarve">VCarve Pro runs add-ons too, but one can’t make 3D shapes there, so the contours would be left out. VCarve Desktop doesn’t run add-ons.</p>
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
          <h4>Outline</h4>
          {!plan.one && <Row label="Cut from" wide><Seg wide label="Cut the outline from" value={shop.outline} onChange={(v) => set({ outline: v })} options={[{ value: 'second', label: 'The second side' }, { value: 'both', label: 'Half from each side' }]} /></Row>}
          <Row label={CAM_LABELS.tabs} htmlFor="cam-tabs" basis={<Basis kind="assumed" text={CAM_HOW.tabs} />}><Num id="cam-tabs" value={shop.tabs} min={0} max={12} onChange={(v) => set({ tabs: v })} /></Row>
          {shop.tabs > 0 && <>{len('tabLen')}{len('tabThick')}</>}
          <details><summary>More settings</summary>
            {len('leave')}{len('past')}{len('safe')}
            <Row label="Z is zero at" wide><Seg wide label="Z is zero at" value={shop.zero} onChange={(v) => set({ zero: v })} options={[{ value: 'top', label: 'Top of the blank' }, { value: 'bed', label: 'Bottom of the blank' }]} /></Row>
          </details>
        </div>
        <div>
          {plan.ordered.length > 1 && <Seg wide label="Side shown" value={side.side} onChange={(v) => { setFace(v); setLit(null); }} options={plan.ordered.map((q, i) => ({ value: q.side, label: `${q.title}, cut ${i ? 'second' : 'first'}` }))} />}
          <Blank plan={plan} side={side} lit={lit && side.ops.find((o) => o.n === lit)} />
          <h4>The cuts, in order</h4>
          <ol className="cuts" data-k="cuts" start={side.ops.length ? side.ops[0].n : 1}>
            {side.ops.map((o) => <li key={o.n} tabIndex={0} onMouseEnter={() => setLit(o.n)} onMouseLeave={() => setLit(null)} onFocus={() => setLit(o.n)} onBlur={() => setLit(null)}><b>{o.name}</b><span>{size(o.depth)} deep{o.count > 1 ? `, ${o.count} of them` : ''}{o.what ? `, ${o.what}` : ''}</span></li>)}
          </ol>
          {plan.contours === 'waiting' && <p className="note" data-k="contours-wait">The arm, belly and edge contours are worked out when you save, and then join this list.</p>}
        </div>
      </div>
      <h4>Bits you need, and how far they have to reach</h4>
      <table data-k="cam-bits"><tbody>{plan.bits.map((b) => <tr key={b.key}><td className="v">{size(b.d)}</td><td>{b.what}</td><td className="v">reaches {size(b.depth)}</td></tr>)}</tbody></table>
      {plan.notes.length > 0 && <><h4>Good to know</h4><ul className="plain">{plan.notes.map((t) => <li key={t}>{t}</li>)}</ul></>}
      <h4>How to use it</h4>
      <ol className="howto">
        <li>Unzip the file. In Aspire, open the Gadgets menu, choose Install Gadget and pick {GADGET}.vgadget. You do this once.</li>
        <li>In the Gadgets menu, choose Black Chapel Guitar, and pick the file that ends in .bcplan.</li>
        <li>Pick each bit from your tool list, then press “Make the job”.</li>
        <li>Preview both sides. Check each depth against the length of your bit.</li>
        {!plan.one && shop.align === 'dowels' && <li>On the machine, the first cut drills the dowel holes through the blank and into the spoilboard. Push the dowels in below the surface before you go on. For the second side, turn the blank over like the page of a book, onto the same dowels.</li>}
      </ol>
    </Dialog>
  );
}
