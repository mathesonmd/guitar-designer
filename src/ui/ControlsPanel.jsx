import React, { useRef } from 'react';
import { Len, Num, Seg, Check, Row, Basis } from './widgets.jsx';
import { Group, Tip, TipArea, AddMenu, MenuGroup } from './panelkit.jsx';
import { partHow, PLATE_HOW, ROUT_HOW } from '../data/howto.js';
import { fmtWithUnit, fmtLen } from '../core/units.js';
import { withSGuard } from '../model/sguard.js';
import { PICKGUARDS, PICKGUARD_NOTE } from '../data/pickguards.js';
import { low } from '../model/checks.js';
import { PART_TYPES, PART_FAMILIES, FOLLOW_BASIS, PLATE_BASIS, FLOAT_BASIS, FLOAT_START, CHANNEL_KINDS } from '../data/controls.js';
import { newId, makeCavity } from '../model/design.js';
import { makePart, partSizes, partFits, partType, makePlate, plateAround, startingGuard, withGuard, tStylePlate, turnPlate, movePlate, scalePlate, partsForHoles, defaultFollow, makeChannel, pointsFor, removePlate } from '../model/controls.js';
import { trimPlate, screwsByThemselves, setScrewInset, screwsOffLine } from '../model/platecut.js';
import { cavityUnder, cavityPoints } from '../model/underplate.js';
import { bbox } from '../core/poly.js';

const DEG = 180 / Math.PI;

// One part cut through the middle: the panel it passes through, its body in the rout, and the air around it.
export function PartCut({ c, fit, units, thickness }) {
  const L = (v) => fmtWithUnit(v, units), half = c.shape === 'round' ? c.dia / 2 : c.w / 2;
  if (!fit || fit.open) return <p className="note">There is no rout {fit && fit.host === 'plate' ? 'under' : 'behind'} this part yet, so there is nothing to show it in.</p>;
  const plate = fit.host === 'plate', panel = Math.max(0.6, fit.panel), room = c.depth + fit.under, side = Math.max(0, fit.gap);
  const wall = half + side, W = 268, wide = 2 * (wall + 14), high = panel + Math.max(room, c.depth) + 22, k = Math.min(W / wide, 170 / high), red = (on) => (on ? { color: bad } : null), H = high * k;
  const X = (x) => W / 2 + x * k, Y = (z) => (13 + z) * k; // z down from the outer face
  const wood = 'rgba(200,147,90,.28)', bad = 'var(--torch)', steel = 'var(--steel)', under = plate ? Math.max(0, thickness - room) : 0, bot = H + 2;
  const woodTop = plate ? panel : 0;
  return (
    <><svg data-k="part-cut" viewBox={`0 0 ${W} ${H + 4}`} width="100%" style={{ display: 'block', margin: '8px 0' }} role="img" aria-label="The part cut through the middle, in its rout">
      <path d={`M0 ${Y(woodTop)}H${X(-wall)}V${Math.min(bot, Y(panel + room))}${plate ? `H${X(wall)}V${Y(woodTop)}H${W}V${bot}H0` : `V${bot}H0`}Z`} fill={wood} />
      {!plate && <path d={`M${W} ${Y(0)}H${X(wall)}V${bot}H${W}Z`} fill={wood} />}
      {!plate && <rect x={X(-wall)} y={Y(0)} width={2 * wall * k} height={panel * k} fill={wood} />}
      {plate && <rect x={X(-wall - 9)} y={Y(0)} width={(2 * wall + 18) * k} height={panel * k} fill="rgba(237,230,216,.7)" />}
      <rect x={X(-half)} y={Y(panel)} width={2 * half * k} height={c.depth * k} fill="rgba(154,160,166,.5)" stroke={fit.under < -0.005 || fit.gap < -0.005 ? bad : steel} strokeWidth="1.4" />
      <rect x={X(-Math.max(1.2, (c.d || c.slotW) / 2 - 0.4))} y={Y(panel - Math.max(c.bush, panel + 4))} width={2 * Math.max(1.2, (c.d || c.slotW) / 2 - 0.4) * k} height={Math.max(c.bush, panel + 4) * k} fill="rgba(154,160,166,.8)" />
      {!plate && <line x1={X(-wall)} x2={X(wall)} y1={Y(panel + room)} y2={Y(panel + room)} stroke="var(--bone-dim)" strokeDasharray="4 4" />}
      <g fontSize="10" fontFamily="var(--mono)" fill="var(--bone)">
        <text x={X(-half) + 4} y={Y(panel + c.depth / 2) + 3}>{L(c.depth)}</text>
      </g>
    </svg>
    <p className="note" data-k="part-cut-words">
      <span style={red(fit.gap < -0.005)}>{fit.gap < -0.005 ? `Runs ${L(-fit.gap)} into the wall` : `${L(fit.gap)} of air beside it`}</span> · <span style={red(fit.under < -0.005)}>{fit.under < -0.005 ? `${L(-fit.under)} too deep` : `${L(fit.under)} under it`}</span> · {plate ? `${L(panel)} of plate above it, ${L(under)} of wood below the rout` : `${L(panel)} of wood above it`}
    </p></>
  );
}

// A plain rectangular plate becomes a drawn line, with points; one that is drawn already stays as it is.
const drawnOut = (d, p, made) => (p.shape === 'free' ? d : { ...d, plates: d.plates.map((q) => { if (q.id !== p.id) return q; const a = q.angle || 0, turn = (h) => ({ ...h, x: h.x * Math.cos(a) - h.y * Math.sin(a), y: h.x * Math.sin(a) + h.y * Math.cos(a) }); return { ...q, shape: 'free', angle: 0, outline: pointsFor(made.outline, p.x, p.y), holes: q.holes.map(turn), cutouts: q.cutouts.map((c) => c.map(turn)), ...(q.screws.at ? { screws: { ...q.screws, at: q.screws.at.map(turn) } } : {}) }; }) });

export default function ControlsPanel({ design, g, sel, setSel, change, onImportPlate, onLay }) {
  const u = design.units, file = useRef(null);
  const setItem = (key, id, patch) => change((d) => ({ ...d, [key]: d[key].map((q) => (q.id === id ? { ...q, ...patch } : q)) }));
  const add = (key, it, kind) => { change((d) => ({ ...d, [key]: [...d[key], it] })); setSel({ kind, id: it.id }); };
  const fits = partFits(design, g), plates = design.plates, topRouts = design.cavities.filter((c) => c.side === 'top');
  const middle = () => { const b = g.bbox; return { x: b.x0 + b.w * 0.72, y: Math.min(-20, b.y0 + b.h * 0.3) }; };
  const badge = (b, text) => <Basis kind={b[0]} text={text} />;
  const card = (key, kind, it, title, side, body) => {
    const on = sel && (sel.id === it.id);
    return (
      <div className={'card' + (on ? ' sel' : '')} key={it.id} data-card={kind}>
        <div className="head" onClick={() => setSel(on ? null : { kind, id: it.id })}>
          <span className="t">{title}</span><span className="s">{side}</span>
          <button className="x" aria-label={`Remove ${title.toLowerCase()}`} onClick={(e) => { e.stopPropagation(); remove(key, it.id); }}>×</button>
        </div>
        {on && <TipArea className="body" about={{ control: 'this part', plate: 'this plate', cavity: 'this rout', channel: 'this channel' }[kind]}>{body()}</TipArea>}
      </div>
    );
  };
  const remove = (key, id) => { change((d) => (key === 'plates' ? removePlate(d, id) : { ...d, [key]: d[key].filter((q) => q.id !== id) })); setSel(null); };
  const newPart = (type) => {
    const host = sel && sel.kind === 'plate' ? sel.id : sel && sel.kind === 'control' ? (design.controls.find((c) => c.id === sel.id) || {}).mount || null : null, p = host && plates.find((q) => q.id === host);
    const mates = design.controls.filter((c) => (c.mount || null) === host), last = mates[mates.length - 1];
    const at = last ? { x: last.x, y: last.y - 32 } : p ? { x: p.x, y: p.y } : { x: 100, y: -40 };
    add('controls', makePart(newId('ct'), type, at.x, at.y, { mount: host }), 'control');
  };
  // a cavity that fills the room under a plate ('all': under every plate together)
  const fitUnder = (within) => { const id = cavityUnder(design, within, () => made).id; change((d) => cavityUnder(d, within, () => made).design); setSel({ kind: 'cavity', id }); }, made = newId('cv');
  const mount = (c, id) => change((d) => ({ ...d, controls: d.controls.map((q) => (q.id === c.id ? { ...q, mount: id || null } : q)) }));
  const startPlate = (p, parts, extra) => { change((d) => ({ ...d, plates: [...d.plates, p], ...extra(d, parts) })); setSel({ kind: 'plate', id: p.id }); };

  return (
    <>
      <Group id="ctl-parts" title="Pots, switches and jacks" fixed action={<AddMenu>{PART_FAMILIES.map(([name, keys]) => <MenuGroup key={name} label={name}>{keys.map((k) => <button key={k} role="menuitem" data-add={k} onClick={() => newPart(k)}>{PART_TYPES[k].label}</button>)}</MenuGroup>)}</AddMenu>}>
      {design.controls.map((c) => {
        const t = partType(c), fit = fits.find((f) => f.id === c.id), P = t.basis, bad = fit && (fit.offPlate || fit.open || fit.gap < -0.005 || fit.under < -0.005), set = (patch) => setItem('controls', c.id, patch);
        const host = plates.find((p) => p.id === c.mount);
        return card('controls', 'control', c, t.label, <>{bad ? <span style={{ color: 'var(--torch)' }}>does not fit</span> : host ? low(host.name) : 'in the wood'}</>, () => <>
          <Row label="Part" wide><select id="ct-type" aria-label="Part" value={c.type} onChange={(e) => { const type = e.target.value; set({ type, kind: PART_TYPES[type].kind, ...partSizes(type) }); }}>{PART_FAMILIES.map(([name, keys]) => <optgroup key={name} label={name}>{keys.map((k) => <option key={k} value={k}>{PART_TYPES[k].label}</option>)}</optgroup>)}</select></Row>
          <Row label="Mounted on" wide><select id="ct-mount" aria-label="Mounted on" value={c.mount || ''} onChange={(e) => mount(c, e.target.value)}><option value="">The body’s wood, in a back cavity</option>{plates.map((p) => <option key={p.id} value={p.id}>{p.name}, on the top</option>)}</select></Row>
          <PartCut c={c} fit={fit} units={u} thickness={design.body.thickness} />
          <Row label="Across, from the centerline" htmlFor="ct-x"><Len id="ct-x" units={u} value={c.x} onChange={(v) => set({ x: v })} /></Row>
          <Row label="Along, from the scale line" htmlFor="ct-y"><Len id="ct-y" units={u} value={c.y} onChange={(v) => set({ y: v })} /></Row>
          {(c.shape === 'box' || c.slotL > 0) && <Row label="Turn" htmlFor="ct-a"><Num id="ct-a" value={(c.angle || 0) * DEG} step={1} digits={1} suffix="°" min={-360} max={360} onChange={(v) => set({ angle: v / DEG })} /></Row>}
          {c.shape === 'round' && <Row label="Body, across" htmlFor="ct-dia" basis={badge(P.body, partHow('dia', t.kind))}><Len id="ct-dia" units={u} value={c.dia} min={2} max={80} onChange={(v) => set({ dia: v })} /></Row>}
          {c.shape === 'box' && <Row label="Body length" htmlFor="ct-l" basis={badge(P.body, partHow('box'))}><Len id="ct-l" units={u} value={c.l} min={2} max={120} onChange={(v) => set({ l: v })} /></Row>}
          {c.shape === 'box' && <Row label="Body width" htmlFor="ct-w" basis={badge(P.body, partHow('box'))}><Len id="ct-w" units={u} value={c.w} min={2} max={80} onChange={(v) => set({ w: v })} /></Row>}
          <Row label="Body depth" htmlFor="ct-depth" basis={badge(P.depth, partHow('depth', t.kind))}><Len id="ct-depth" units={u} value={c.depth} min={1} max={80} onChange={(v) => set({ depth: v })} /></Row>
          {c.slotL > 0 ? <>
            <Row label="Slot length" htmlFor="ct-sl" basis={badge(P.hole, partHow('slot'))}><Len id="ct-sl" units={u} value={c.slotL} min={5} max={80} onChange={(v) => set({ slotL: v })} /></Row>
            <Row label="Slot width" htmlFor="ct-sw"><Len id="ct-sw" units={u} value={c.slotW} min={0.5} max={15} onChange={(v) => set({ slotW: v })} /></Row>
            <Row label="Screws apart" htmlFor="ct-gap"><Len id="ct-gap" units={u} value={c.gap} min={0} max={90} onChange={(v) => set({ gap: v })} /></Row>
            <Row label="Screw holes" htmlFor="ct-screw"><Len id="ct-screw" units={u} value={c.screw} min={0} max={8} onChange={(v) => set({ screw: v })} /></Row>
          </> : <Row label="Hole diameter" htmlFor="ct-d" basis={badge(P.hole, partHow('hole'))}><Len id="ct-d" units={u} value={c.d} min={2} max={30} onChange={(v) => set({ d: v })} /></Row>}
          {!(c.slotL > 0) && <Row label="Threaded length" htmlFor="ct-bush" basis={<Basis kind={c.bush > 0 ? P.hole[0] : 'assumed'} text={partHow('bush')} />}><Len id="ct-bush" units={u} value={c.bush} min={0} max={40} onChange={(v) => set({ bush: v })} /></Row>}
          <Row label="Knob, across" htmlFor="ct-knob" basis={badge(P.knob, partHow('knob'))}><Len id="ct-knob" units={u} value={c.knob} min={0} max={60} onChange={(v) => set({ knob: v })} /></Row>
          <div className="addrow"><button className="btn small" onClick={() => add('controls', { ...c, id: newId('ct'), y: c.y - 32 }, 'control')}>Copy this part</button></div>
        </>);
      })}
      {!design.controls.length && <p className="note">No parts yet. Press Add.</p>}
      <Tip>Press Add for each pot, switch and jack, then drag it into place. A new part goes on the plate you have selected, or into the wood. Leave room for solder lugs and wires: they are not drawn.</Tip>

      </Group>

      <Group id="ctl-plates" title="Pickguards and plates" hint={plates.length || ''} open={!!(sel && plates.some((p) => p.id === sel.id)) || undefined} action={<><input ref={file} data-k="plate-input" type="file" accept=".svg,.dxf" hidden onChange={(e) => { if (e.target.files[0]) onImportPlate(e.target.files[0], middle()); e.target.value = ''; }} /><AddMenu>
        <MenuGroup label="Make one">
        <button role="menuitem" data-k="lay-plate" onClick={() => onLay('plate')}>Place its points one by one<small>Run past the body’s edge where it should follow it</small></button>
        <button role="menuitem" data-k="plate-around" onClick={() => { const p = plateAround(design, newId('pl')); startPlate(p, null, (d) => ({ controls: d.controls.map((c) => (c.mount ? c : { ...c, mount: p.id })), cavities: [...d.cavities.filter((c) => c.side !== 'back' || c.shape === 'free'), defaultFollow(p.id, newId('cv'), 'Control cavity', d.body.thickness)] })); }}>Pickguard around the parts</button>
        <button role="menuitem" data-k="plate-blank" onClick={() => { const m = middle(), p = makePlate(newId('pl'), { name: 'Control plate', x: m.x, y: m.y, w: 34, h: 140, r: 10, pickups: false }); startPlate(p, null, () => ({})); }}>Blank plate</button>
        <button role="menuitem" data-k="plate-file" onClick={() => file.current.click()}>From an SVG or DXF</button>
        <button role="menuitem" data-k="plate-t" onClick={() => { const m = middle(), t = tStylePlate(newId, m.x, m.y - 5); startPlate(t.plate, t.parts, (d) => ({ controls: t.parts, cavities: [...d.cavities.filter((c) => c.shape === 'free'), defaultFollow(t.plate.id, newId('cv'), 'Control cavity', d.body.thickness)] })); }}>T-style control plate</button>
        </MenuGroup>
        {design.kind !== 'bass' && <MenuGroup label="Starting pickguards, drawn for this app">
        {Object.entries(PICKGUARDS).map(([k, q]) => <button key={k} role="menuitem" data-guard={k} onClick={() => { const next = k === 's' ? withSGuard(design, newId) : withGuard(design, startingGuard(design, k, newId('pl')), newId); change(() => next); setSel({ kind: 'plate', id: next.plates[next.plates.length - 1].id }); }}>{q.label}<small>{q.like}</small></button>)}
        </MenuGroup>}
      </AddMenu></>}>
      {!plates.length && <p className="note">Hang the controls from a pickguard or plate, not the wood.</p>}
      {plates.map((p) => {
        const set = (patch) => setItem('plates', p.id, patch), b = g.plates.find((q) => q.id === p.id), size = b ? bbox(b.outline) : { w: 0, h: 0 }, free = p.shape === 'free', rout = topRouts.find((c) => c.shape === 'follow' && c.follow === p.id);
        const holes = (p.holes || []).filter((h) => h.d >= 5.8 && h.d <= 14).length + (p.cutouts || []).length;
        return card('plates', 'plate', p, p.name, `${fmtLen(size.w, u)} × ${fmtLen(size.h, u)}`, () => <>
          {p.from && PICKGUARDS[p.from] && <p className="note" data-k="guard-note">{PICKGUARD_NOTE}</p>}
          <Row label="Name" wide><input id="pl-name" type="text" value={p.name} onChange={(e) => set({ name: e.target.value || 'Plate' })} /></Row>
          {free ? <Row label="Width" htmlFor="pl-w"><Len id="pl-w" units={u} value={size.w} min={10} max={600} onChange={(v) => change((d) => ({ ...d, plates: d.plates.map((q) => (q.id === p.id ? scalePlate(q, v / size.w) : q)) }))} title="Changing it scales the whole plate, holes included" /></Row> : <>
            <Row label="Width" htmlFor="pl-w"><Len id="pl-w" units={u} value={p.w} min={5} max={400} onChange={(v) => set({ w: v })} /></Row>
            <Row label="Length" htmlFor="pl-h"><Len id="pl-h" units={u} value={p.h} min={5} max={400} onChange={(v) => set({ h: v })} /></Row>
            <Row label="Corner radius" htmlFor="pl-r"><Len id="pl-r" units={u} value={p.r} min={0} max={200} onChange={(v) => set({ r: v })} /></Row>
          </>}
          <Row label="Thickness" htmlFor="pl-t" basis={badge(PLATE_BASIS.thickness, PLATE_HOW.thickness)}><Len id="pl-t" units={u} value={p.thickness} min={0.3} max={12} onChange={(v) => set({ thickness: v })} /></Row>
          <Row label="Finish"><Seg label="Finish" value={p.finish === 'chrome' ? 'chrome' : 'plain'} onChange={(v) => set({ finish: v })} options={[{ value: 'plain', label: 'Plastic' }, { value: 'chrome', label: 'Chrome' }]} /></Row>
          <Row label="Across, from the centerline" htmlFor="pl-x"><Len id="pl-x" units={u} value={p.x} onChange={(v) => change((d) => movePlate(d, p.id, v - p.x, 0))} /></Row>
          <Row label="Along, from the scale line" htmlFor="pl-y"><Len id="pl-y" units={u} value={p.y} onChange={(v) => change((d) => movePlate(d, p.id, 0, v - p.y))} /></Row>
          <Row label="Turn it by"><span className="seg" role="group" aria-label="Turn the plate">{[-5, -1, 1, 5].map((a) => <button key={a} type="button" onClick={() => change((d) => turnPlate(d, p.id, a / DEG))}>{a > 0 ? '+' : '−'}{Math.abs(a)}°</button>)}</span></Row>
          <Row label=""><Check id="pl-float" checked={!!p.float} onChange={(v) => set(v ? { float: { lift: FLOAT_START.lift }, pickups: false, screws: { ...p.screws, n: 2, at: undefined } } : { float: null, pickups: true, screws: { ...p.screws, n: PICKGUARDS[p.from] && !PICKGUARDS[p.from].float ? PICKGUARDS[p.from].n : 5, at: undefined } })}>Floats above the top on a clip</Check></Row>
          {p.float && <Row label="Height above the top" htmlFor="pl-lift" basis={badge(FLOAT_BASIS.lift, PLATE_HOW.lift)}><Len id="pl-lift" units={u} value={p.float.lift} min={0.5} max={30} onChange={(v) => set({ float: { ...p.float, lift: v } })} /></Row>}
          {p.float && b && b.float && b.float.bracket && <Tip>Drag the screw nearest the body’s edge to move the clip: it hooks over the edge there and screws into the side. Drag the other screw to where the guard is held near the neck.</Tip>}
          {p.screws.at ? <p className="note" data-k="screws-by-hand">{p.screws.at.length} {p.screws.at.length === 1 ? 'screw' : 'screws'}, placed by hand. <button type="button" className="btn small" data-k="screws-auto" onClick={() => change((d) => screwsByThemselves(d, p.id))}>{p.float ? 'Put them back' : 'Space them evenly'}</button></p>
            : !p.float && <Row label="Screws around the edge" htmlFor="pl-n" basis={badge(PLATE_BASIS.screws, PLATE_HOW.screws)}><Num id="pl-n" value={p.screws.n} min={0} max={24} onChange={(v) => set({ screws: { ...p.screws, n: Math.round(v) } })} /></Row>}
          {(p.screws.at ? p.screws.at.length > 0 : p.screws.n > 0) && <Row label="Screws in from the edge" htmlFor="pl-i"><Len id="pl-i" units={u} value={p.screws.inset} min={0.5} max={40} onChange={(v) => change((d) => setScrewInset(d, g, p.id, v))} /></Row>}
          {p.screws.at && (() => { const off = screwsOffLine(g.plates.find((q) => q.id === p.id), p.screws.inset); return off > 0 && <p className="note" data-k="screws-off">{off === 1 ? '1 screw is' : `${off} screws are`} at another distance from the edge. <button type="button" className="btn small" data-k="screws-line" onClick={() => change((d) => setScrewInset(d, g, p.id, p.screws.inset, true))}>Move {off === 1 ? 'it' : 'them'} to this distance</button></p>; })()}
          {(p.screws.at || p.screws.n > 0) && <Row label="Screw holes" htmlFor="pl-d"><Len id="pl-d" units={u} value={p.screws.d} min={0.5} max={10} onChange={(v) => set({ screws: { ...p.screws, d: v } })} /></Row>}
          <Row label=""><Check id="pl-pu" checked={p.pickups} onChange={(v) => set({ pickups: v })}>Cut openings for the pickups</Check></Row>
          <Row label=""><Check id="pl-br" checked={p.bridge} onChange={(v) => set({ bridge: v })}>Cut it away around the bridge</Check></Row>
          <Row label=""><Check id="pl-body" checked={!!p.body} onChange={(v) => set({ body: v })}>Follow the edge of the body</Check></Row>
          {p.body && <Row label={b && b.edge ? `Margin inside ${b.edge}` : 'Margin inside the body’s edge'} htmlFor="pl-edge" basis={badge(PLATE_BASIS.edge, PLATE_HOW.edge)}><Len id="pl-edge" units={u} value={p.edge} min={0} max={60} onChange={(v) => set({ edge: v })} /></Row>}
          <Row label="Air around pickups, neck, bridge" htmlFor="pl-gap" basis={badge(PLATE_BASIS.gap, PLATE_HOW.gap)}><Len id="pl-gap" units={u} value={p.gap} min={0} max={10} onChange={(v) => set({ gap: v })} /></Row>
          <div className="addrow">
            <button className="btn small" data-k="plate-reshape" onClick={() => { if (!free) change((d) => drawnOut(d, p, b)); setSel({ kind: 'outline', of: 'plate', id: p.id }); }}>Reshape its outline</button>
            {b && b.cropped && <button className="btn small" data-k="plate-trim" onClick={() => { change((d) => { const f = drawnOut(d, p, b); return trimPlate(f, g, p.id) || f; }); setSel({ kind: 'outline', of: 'plate', id: p.id }); }}>Trim its points to what shows</button>}
            <button className="btn small" data-k="plate-cut" onClick={() => { if (!free) change((d) => drawnOut(d, p, b)); onLay('cut', p.id); }}>Cut it in two…</button>
            <button className="btn small" data-k="plate-screw" onClick={() => onLay('screw', p.id)}>Add screws by hand…</button>
            {holes > 0 && <button className="btn small" data-k="plate-parts" onClick={() => change((d) => partsForHoles(d, p.id, newId))}>Put a part in each large hole</button>}
            <button className="btn small" data-k="plate-under" onClick={() => fitUnder(p.id)}>Make a cavity that fits under it</button>
            {!rout && <button className="btn small" data-k="plate-rout" onClick={() => add('cavities', defaultFollow(p.id, newId('cv'), 'Control cavity', design.body.thickness), 'cavity')}>Make a cavity around its parts</button>}
          </div>
          <Tip>Drag the plate on the drawing: its parts, and any rout that follows them, go with it. Drag any screw to place it yourself. If it runs past the body, press “Trim its points to what shows”, then shape the rest.{(p.holes || []).length ? ` Its file brought ${p.holes.length} holes: press “Put a part in each large hole” to fit your controls.` : ''}</Tip>
        </>);
      })}
      
      <Tip>Press Add to start one. “Pickguard around the parts” fits the controls you already have. The T-style plate replaces them and their cavity; Undo brings them back.</Tip>

      </Group>

      <Group id="ctl-routs" title="Control cavities" hint={design.cavities.length || ''} open={!!(sel && design.cavities.some((c) => c.id === sel.id)) || undefined} defaultOpen action={<AddMenu>
        {plates.map((p) => <button key={p.id} role="menuitem" data-k="cavity-under" onClick={() => fitUnder(p.id)}>Under the {low(p.name)}<small>Its shape moved in, with wood left for the screws</small></button>)}
        {plates.length > 1 && <button role="menuitem" data-k="cavity-under-all" onClick={() => fitUnder('all')}>Under all the plates together<small>Runs on from one plate to the next</small></button>}
        <button role="menuitem" onClick={() => add('cavities', makeCavity(95, -30, design.body.thickness), 'cavity')}>Back cavity</button>
        <button role="menuitem" data-k="rout-follow" onClick={() => add('cavities', { ...defaultFollow(null, newId('cv'), 'Control cavity', design.body.thickness), depth: makeCavity(0, 0, design.body.thickness).depth, room: 6 }, 'cavity')}>Back cavity that follows the parts</button>
        <button role="menuitem" onClick={() => { const p = plates.find((q) => sel && q.id === sel.id) || plates[0]; add('cavities', { ...makeCavity(p ? p.x : 95, p ? p.y : -30, design.body.thickness), side: 'top', w: 36, h: 100, r: 8, within: p ? p.id : null }, 'cavity'); }}>Top rout</button>
      </AddMenu>}>
      {design.cavities.map((c) => {
        const set = (patch) => setItem('cavities', c.id, patch), v = g.cavities.find((q) => q.id === c.id), follow = c.shape === 'follow', fills = c.shape === 'under', free = c.shape === 'free', top = c.side === 'top', auto = (fills || (follow && c.follow !== 'body')) && c.deepest, hung = design.controls.some((q) => (c.within === 'all' ? q.mount : q.mount === c.within));
        const toPoints = () => { const f = cavityPoints(design, g, c); if (!f) return; set({ ...f, depth: v.depth }); setSel({ kind: 'outline', of: 'cavity', id: c.id }); };
        return card('cavities', 'cavity', c, `${c.name} (${top ? 'top' : 'back'})`, v && v.poly ? `${fmtLen(v.depth, u)} deep` : v && v.tight ? 'no room' : 'no parts', () => <>
          <Row label="Name" wide><input id="cv-name" type="text" value={c.name} onChange={(e) => set({ name: e.target.value || 'Cavity' })} /></Row>
          <Row label="Cut from the"><Seg label="Cut from the" value={c.side} onChange={(s) => set({ ...(s === 'back' && fills ? { ...(cavityPoints(design, g, c) || {}), shape: v.poly ? 'free' : 'rect', depth: v.depth } : {}), side: s, within: null, cover: s === 'top' ? false : c.cover, ...(follow ? { follow: s === 'top' ? (plates[0] ? plates[0].id : c.follow) : 'body', deepest: s === 'top' } : {}) })} options={[{ value: 'top', label: 'Top' }, { value: 'back', label: 'Back' }]} /></Row>
          <Row label="Shape" wide><select id="cv-shape" aria-label="Shape" value={c.shape || 'rect'} onChange={(e) => { const s = e.target.value;
            if (s === 'free') toPoints();
            else if (s === 'under') set({ shape: 'under', within: c.within || (follow && c.follow !== 'body' ? c.follow : plates[0].id), deepest: true, cover: false });
            else if (s === 'follow') { const f = defaultFollow(top ? (plates[0] || {}).id : null, c.id, c.name, design.body.thickness); set({ ...f, side: c.side, follow: top ? (plates[0] ? plates[0].id : 'body') : 'body', deepest: top, depth: v ? v.depth : c.depth, cover: c.cover, ledge: c.ledge, coverDepth: c.coverDepth }); }
            else { const b = v && v.poly ? bbox(v.poly) : null; set({ shape: 'rect', depth: v ? v.depth : c.depth, ...(b ? { x: b.cx, y: b.cy, w: b.w, h: b.h, angle: 0 } : {}), r: Math.max(c.r, 6) }); }
          }}>{top && plates.length > 0 && <option value="under">Fills the room under a plate</option>}<option value="follow">Follows its parts</option><option value="rect">Rectangle</option><option value="free">Drawn with points</option></select></Row>
          {top && plates.length > 0 && <Row label={fills ? 'Fits under' : 'Keep it under'} wide><select id="cv-within" aria-label={fills ? 'Fits under' : 'Keep it under'} value={c.within || ''} onChange={(e) => set({ within: e.target.value || null })}>{!fills && <option value="">Nothing: leave it as drawn</option>}{plates.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}{plates.length > 1 && <option value="all">All the plates together</option>}</select></Row>}
          {top && c.within && <Row label="Wood under the plate’s edge" htmlFor="cv-rim" basis={badge(FOLLOW_BASIS.rim, ROUT_HOW.rim)}><Len id="cv-rim" units={u} value={c.rim} min={0} max={60} onChange={(q) => set({ rim: q })} /></Row>}
          {top && c.within && <Row label="Wood around each screw" htmlFor="cv-post" basis={badge(FOLLOW_BASIS.post, ROUT_HOW.post)}><Len id="cv-post" units={u} value={c.post} min={0} max={30} onChange={(q) => set({ post: q })} /></Row>}
          {v && v.drawn && !follow && <p className="note" data-k="cavity-cut-back">Cut back to stay under the plate and clear of its screws. The dotted line is what you drew.</p>}
          {follow && top && plates.length > 1 && <Row label="Parts on" wide><select value={c.follow} aria-label="Follows the parts on" onChange={(e) => set({ follow: e.target.value })}>{plates.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}</select></Row>}
          {follow && <Row label="Room beside the parts" htmlFor="cv-room" basis={badge(FOLLOW_BASIS.room, ROUT_HOW.room)}><Len id="cv-room" units={u} value={c.room} min={0} max={60} onChange={(q) => set({ room: q })} /></Row>}
          {(follow || fills) && <Row label="Tightest corner radius" htmlFor="cv-r" basis={badge(FOLLOW_BASIS.r, ROUT_HOW.r)}><Len id="cv-r" units={u} value={c.r} min={0} max={60} onChange={(q) => set({ r: q })} /></Row>}
          {!follow && !fills && !free && <>
            <Row label="Length" htmlFor="cv-h"><Len id="cv-h" units={u} value={c.h} min={5} max={400} onChange={(q) => set({ h: q })} /></Row>
            <Row label="Width" htmlFor="cv-w"><Len id="cv-w" units={u} value={c.w} min={5} max={400} onChange={(q) => set({ w: q })} /></Row>
            <Row label="Corner radius" htmlFor="cv-r"><Len id="cv-r" units={u} value={c.r} min={0} max={150} onChange={(q) => set({ r: q })} /></Row>
            <Row label="Turn" htmlFor="cv-a"><Num id="cv-a" value={c.angle * DEG} step={1} digits={1} suffix="°" min={-180} max={180} onChange={(q) => set({ angle: q / DEG })} /></Row>
          </>}
          {!follow && !fills && <Row label="Across, from the centerline" htmlFor="cv-x"><Len id="cv-x" units={u} value={c.x} onChange={(q) => set({ x: q })} /></Row>}
          {!follow && !fills && <Row label="Along, from the scale line" htmlFor="cv-y"><Len id="cv-y" units={u} value={c.y} onChange={(q) => set({ y: q })} /></Row>}
          {((follow && c.follow !== 'body') || (fills && hung)) && <Row label=""><Check id="cv-deepest" checked={c.deepest} onChange={(q) => set({ deepest: q, depth: v ? v.depth : c.depth })}>As deep as the deepest part needs</Check></Row>}
          {auto && (follow || hung) && <Row label="Room under it" htmlFor="cv-under" basis={badge(FOLLOW_BASIS.under, ROUT_HOW.under)}><Len id="cv-under" units={u} value={c.under} min={0} max={30} onChange={(q) => set({ under: q })} /></Row>}
          {(!auto || (fills && !hung)) && <Row label={`Depth from the ${top ? 'top' : 'back'}`} htmlFor="cv-depth" basis={<Basis kind="shop" text={ROUT_HOW.depth} />}><Len id="cv-depth" units={u} value={c.depth} min={1} max={design.body.thickness} onChange={(q) => set({ depth: q })} /></Row>}
          {!top && <Row label=""><Check checked={c.cover} onChange={(q) => set({ cover: q })}>Recess for a cover plate</Check></Row>}
          {!top && c.cover && <>
            <Row label="Ledge width" basis={<Basis kind="assumed" text="Set how far the recess extends past the cavity. Leave enough for the cover’s screws." />}><Len units={u} value={c.ledge} min={1} max={30} onChange={(q) => set({ ledge: q })} /></Row>
            <Row label="Recess depth" basis={<Basis kind="assumed" text="Measure the thickness of your cover plate." />}><Len units={u} value={c.coverDepth} min={0.5} max={12} onChange={(q) => set({ coverDepth: q })} /></Row>
          </>}
          {v && v.poly && <div className="addrow"><button className="btn small" data-k="cavity-points" onClick={() => (free ? setSel({ kind: 'outline', of: 'cavity', id: c.id }) : toPoints())}>Reshape its outline</button></div>}
          <Tip>{fills ? 'It changes with the plate and its screws. Press “Reshape its outline” to pull its points in where you want to keep more wood. It still cannot run past the plate or into its screws.' : follow ? 'Move a part and this rout changes with it. Press “Reshape its outline” to shape it by hand.' : free ? 'Drag its points on the drawing, or drag inside it to move it.' : 'Drag it on the drawing to move it.'}</Tip>
        </>);
      })}
      

      </Group>

      <Group id="ctl-wires" title="Wiring channels" hint={design.channels.length || ''} open={!!(sel && design.channels.some((c) => c.id === sel.id)) || undefined} action={<button className="btn small add" data-k="add-channel" onClick={() => {
        const main = g.cavities.find((c) => c.poly), a = main ? { x: bbox(main.poly).cx, y: bbox(main.poly).cy } : { x: 80, y: -20 }, near = design.pickups.length ? design.pickups.reduce((m, p) => (p.y < m.y ? p : m)) : { x: 0, y: 40 };
        const top = !main || design.cavities.find((c) => c.id === main.id).side === 'top';
        add('channels', makeChannel(newId('ch'), a, { x: near.x, y: near.y }, top ? 'top' : 'drilled'), 'channel');
      }}>Add<svg viewBox="0 0 12 12" aria-hidden="true"><path d="M6 2v8M2 6h8" /></svg></button>}>
      {!design.channels.length && <p className="note">None yet.</p>}
      {design.channels.map((c) => {
        const set = (patch) => setItem('channels', c.id, patch), drilled = c.side === 'drilled';
        return card('channels', 'channel', c, c.name, `${fmtLen(c.w, u)} ${drilled ? 'hole' : 'wide'}`, () => <>
          <Row label="Name" wide><input id="ch-name" type="text" value={c.name} onChange={(e) => set({ name: e.target.value || 'Wiring channel' })} /></Row>
          <Row label="How" wide><select id="ch-side" aria-label="How the channel is made" value={c.side} onChange={(e) => set({ side: e.target.value })}>{Object.entries(CHANNEL_KINDS).map(([k, t]) => <option key={k} value={k}>{t}</option>)}</select></Row>
          <Row label={drilled ? 'Drill size' : 'Width'} htmlFor="ch-w" basis={<Basis kind="assumed" text="Make it big enough for your wires and, if you rout it, for your bit." />}><Len id="ch-w" units={u} value={c.w} min={2} max={60} onChange={(v) => set({ w: v })} /></Row>
          <Row label={drilled ? 'Middle of the hole, below the top' : `Depth from the ${c.side}`} htmlFor="ch-d" basis={<Basis kind="assumed" text="Set this to reach the routs it joins." />}><Len id="ch-d" units={u} value={c.depth} min={1} max={design.body.thickness} onChange={(v) => set({ depth: v })} /></Row>
          <div className="addrow"><button className="btn small" onClick={() => { const a = c.pts[c.pts.length - 2], b = c.pts[c.pts.length - 1]; set({ pts: [...c.pts.slice(0, -1), { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 }, b] }); }} disabled={drilled}>Add a bend</button>{c.pts.length > 2 && <button className="btn small" onClick={() => set({ pts: [c.pts[0], c.pts[c.pts.length - 1]] })}>Make it straight</button>}</div>
          <Tip>{drilled ? 'Drill this one by hand: it is not in the templates, the vectors or the 3D model. Drag an end past the body’s edge to drill in from the side.' : 'Drag the squares at its ends and bends so it reaches both routs.'}</Tip>
        </>);
      })}
      
      <Tip>Press Add, then drag the ends of the channel into the two routs it joins. The build checks name any pickup or part whose wires have no way through.</Tip>
    </Group>
    </>
  );
}
