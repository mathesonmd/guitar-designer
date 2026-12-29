// The neck heel on the Contours stage: the contour carved into the back where the neck meets the body (model/heel.js), and the
// neck screws: under a flat neck plate, with the back roundover getting small beside it (model/neckplate.js), or in cup washers.
import React from 'react';
import { Group, Tip, Facts } from './panelkit.jsx';
import { Len, Row, Basis, Seg, Check } from './widgets.jsx';
import HeelSide from './HeelSide.jsx';
import { newHeel, heelAt, lobeOf, setLobe, setYellow, setRed, buildHeel } from '../model/heel.js';
import { WASHERS, WASHER_PLACES, HEEL_START, NECK_PLATE_START } from '../data/washers.js';
import { plateSits, clearBevel, LEAST_ROUND } from '../model/neckplate.js';
import { makeSection } from '../model/bevelsections.js';
import { newId } from '../model/design.js';
import { fmtWithUnit } from '../core/units.js';

const sentence = (s) => s.replace(/^on the /, '').replace(/^./, (c) => c.toUpperCase());
const PLACES = [['all', 'Whole heel'], ['t', 'Treble'], ['m', 'Middle'], ['b', 'Bass']];
// The red line moved by `by` beside the place `near`: its nearest point that is free to move goes along. `from`: the design
// as the drag found it.
export function moveRed(from, by, near) {
  const h = buildHeel(from); if (!h || h.why) return from; let best = 1; h.red.forEach((q, i) => { if (i && i < h.red.length - 1 && Math.hypot(q.x - near.x, q.y - near.y) < Math.hypot(h.red[best].x - near.x, h.red[best].y - near.y)) best = i; });
  return setRed(from, h.red.map((q, i) => (i === best ? { ...q, x: q.x + by.x, y: q.y + by.y } : q)));
}

export default function HeelPanel({ design, g, sel, setSel, change, edit, begin, commit }) {
  const u = design.units, T = design.body.thickness, heel = design.body.heel, on = !!heel && heel.on !== false, made = g.heel && !g.heel.why ? g.heel : null;
  const inThree = !!sel && sel.kind === 'heel', place = sel && ['heelrib', 'heel'].includes(sel.kind) && ['t', 'm', 'b'].includes(sel.i) ? sel.i : 'all', own = place === 'all' ? null : place, v = on ? heelAt(heel, own) : null;
  const lobe = lobeOf(design), part = g.backParts.find((p) => p.heel), assumed = (text) => <Basis kind="assumed" text={text} />, apart = on && ['t', 'm', 'b'].some((k) => heel.at && heel.at[k]);
  // (switched on, the body's end is rounded out under the neck where it was square, as the red and green lines are meant to meet it)
  const turn = (yes) => { change((d) => { const first = yes && !d.body.heel, q = { ...d, body: { ...d.body, heel: yes ? { ...(d.body.heel || newHeel()), on: true } : { ...d.body.heel, on: false } } }; return first && lobe !== null && lobe < 5 ? setLobe(q, HEEL_START.lobe) : q; }); setSel(yes ? { kind: 'outline', of: 'heel' } : null); };
  const pickPlace = (k) => setSel(inThree ? { kind: 'heel', i: k } : k === 'all' ? { kind: 'outline', of: 'heel' } : { kind: 'heelrib', i: k });
  const w = design.neck.washers, setW = (patch) => change((d) => ({ ...d, neck: { ...d.neck, washers: { ...d.neck.washers, ...patch } } }));
  const setSpot = (i, patch) => change((d) => ({ ...d, neck: { ...d.neck, washers: { ...d.neck.washers, spots: d.neck.washers.spots.map((q, k) => (k === i ? { ...q, ...patch } : q)) } } }));
  // a neck plate or washers: one or the other
  const p = design.neck.plate, setNeck = (patch) => change((d) => ({ ...d, neck: { ...d.neck, ...patch(d.neck) } })), setP = (patch) => setNeck((n) => ({ plate: { ...n.plate, ...patch } }));
  const pickP = p.on && sel && sel.kind === 'nscrew' ? sel.i : -1, eased = g.backRound.eased, round = g.backRound.R, sits = p.on && !made ? plateSits(g, T) : null, movedP = w.spots.some((q) => q.x || q.y);
  const bevelled = sits && sits.carved > 0.05 && design.body.backBevel.on;
  // the back bevel brought to nothing along the plate, as a bevel section of its own to adjust
  const holdBevel = () => change((d) => { const c = clearBevel(d, g); return c ? { ...d, body: { ...d.body, bevelSections: [...d.body.bevelSections, makeSection(newId('bs'), 'Clear of the neck plate', c.a, c.b, { side: 'back', width: 0, drop: 0, both: false, taper: d.neck.plate.taper })] } } : d; });
  const picked = w.on && sel && sel.kind === 'nscrew' ? sel.i : -1, moved = w.spots.some((q) => q.x || q.y || q.extra), type = WASHERS[w.type];
  const under = design.neck.pocketDepth + design.neck.heelStandProud; // the neck's own wood, from the pocket's floor to the fretboard
  const least = g.washers.length ? Math.min(...g.washers.map((q) => q.grip)) + under : 0;
  return (
    <>
      <Group id="cont-heel" title="Neck heel contour" check={{ checked: on, onChange: turn }}>
        {!on && <Tip>Turn this on to carve the back away where the neck meets the body, so your hand reaches the highest frets.</Tip>}
        {on && g.heel && g.heel.why === 'neck' && <p className="note" style={{ color: 'var(--torch)' }}>The edge of the body does not cross the neck, so there is no heel to shape. Bring the outline up to the neck first.</p>}
        {on && g.heel && g.heel.why === 'room' && <p className="note" style={{ color: 'var(--torch)' }}>There is no room for the red line between its two ends. Give the body more room below the neck, or start the line again.</p>}
        {made && <ul className="keylines">
          <li><i style={{ background: 'var(--green)' }} />Green is the edge of the body. Change the body’s outline and it follows.</li>
          <li><i style={{ background: 'var(--red)' }} />Red is where the carve ends on the back. Drag its points on the drawing.</li>
          <li><i style={{ background: 'var(--yellow)' }} />Yellow is the curve between them, seen from the side.</li>
        </ul>}
        {made && <Row label="Shape" wide><Seg label="Which part of the heel to shape" value={place} onChange={pickPlace} options={PLACES.map(([value, label]) => ({ value, label }))} /></Row>}
        {made && <HeelSide design={design} g={g} spot={own || 'm'} cut={v.cut} drop={v.drop} onBegin={begin} onCommit={commit}
          onCut={(cut) => edit((d) => setYellow(d, own, { cut }))} onDrop={(drop) => edit((d) => setYellow(d, own, { drop }))} onRed={(from, by, near) => edit(() => moveRed(from, by, near))} onPick={(cut) => change((d) => setYellow(d, own, { cut }))} />}
        {made && <Row label={own ? 'Depth at the edge, here' : 'Depth at the edge'} htmlFor="heel-d" basis={assumed('Set how much wood to take off at the edge. Watch the wood left under each washer as you go deeper.')}><Len id="heel-d" units={u} value={v.drop} min={0} max={T - 3} onChange={(q) => change((d) => setYellow(d, own, { drop: q }))} /></Row>}
        {made && lobe !== null && <Row label="Body rounds out under the neck" htmlFor="heel-lobe" basis={assumed('Set how far the end of the body reaches past the two corners beside the neck. 0 leaves it square across.')}><Len id="heel-lobe" units={u} value={Math.max(0, Math.round(lobe * 100) / 100)} min={0} max={60} onChange={(q) => change((d) => setLobe(d, q))} /></Row>}
        {made && !made.given && heel.line && <p className="note">The outline has come too close to the red line, so it is held clear. It goes back to where you put it when there is room.</p>}
        {made && part && part.crosses && <p className="note" style={{ color: 'var(--torch)' }}>The body’s outline is too tight here to carve. Smooth it out, or undo.</p>}
        {made && <div className="addrow">
          <button className={'btn small' + (inThree ? ' on' : '')} data-k="heel-3d" onClick={() => setSel(inThree ? null : { kind: 'heel', i: place })}>{inThree ? 'Done shaping' : 'Shape it in 3D'}</button>
          {own && <button className="btn small" data-k="heel-same" onClick={() => { change((d) => setYellow(d, null, { cut: v.cut, drop: v.drop })); }}>Use this curve everywhere</button>}
        </div>}
        {on && (heel.line || heel.ends || apart) && <div className="addrow"><button className="btn small" data-k="heel-again" onClick={() => { change((d) => ({ ...d, body: { ...d.body, heel: newHeel() } })); setSel(inThree ? { kind: 'heel', i: 'all' } : { kind: 'outline', of: 'heel' }); }}>Start the heel again</button></div>}
        {made && <Tip>Slide the two ends of the red line along the edge of the body to thin more or less of the cutaways. Double-click it to add a point.</Tip>}
        {made && <Tip>In the side view, drag the green dot for the depth and the two hollow dots to bend the curve. Click a yellow line on the drawing, or pick a part above, to give that part a curve of its own.</Tip>}
        {made && !w.on && <p className="note">A flat neck plate will not sit on this. Turn on the washers below.</p>}
      </Group>
      <Group id="cont-plate" title="Flat neck plate" check={{ checked: p.on, onChange: (v) => { setNeck((n) => ({ plate: { ...n.plate, on: v }, washers: v ? { ...n.washers, on: false } : n.washers })); setSel(v ? { kind: 'neckplate' } : null); } }}>
        {!p.on && <Tip>Turn this on for a metal plate under the neck screws. The back roundover then shrinks beside it, so the plate lands on flat wood.</Tip>}
        {p.on && made && <p className="note" style={{ color: 'var(--torch)' }}>A flat plate will not sit on the neck heel contour. Turn off one of the two.</p>}
        {p.on && <Row label="Reaches past the screws" htmlFor="np-m" basis={p.margin === NECK_PLATE_START.margin ? null : assumed('Measure from the center of a corner screw hole to the edge of your plate.')}><Len id="np-m" units={u} value={p.margin} min={2} max={30} onChange={(v) => setP({ margin: v })} /></Row>}
        {p.on && !made && <Row label=""><Check id="np-ease" checked={p.ease} onChange={(v) => setP({ ease: v })}>Shrink the back roundover beside the plate</Check></Row>}
        {p.on && !made && p.ease && <Row label="Small roundover radius" htmlFor="np-r" basis={assumed('Set the radius left on the edge beside the plate. Keep it smaller than the flat between the plate and the edge.')}><Len id="np-r" units={u} value={p.round} min={LEAST_ROUND} max={25} onChange={(v) => setP({ round: v })} /></Row>}
        {p.on && !made && p.ease && <Row label="Taper length" htmlFor="np-t" basis={assumed('Set how much of the edge the roundover takes to go from full size to small.')}><Len id="np-t" units={u} value={p.taper} min={2} max={200} onChange={(v) => setP({ taper: v })} /></Row>}
        {eased && eased.small < eased.asked - 0.01 && <p className="note">Held to {fmtWithUnit(eased.small, u)}, the most that fits between the plate and the edge.</p>}
        {p.on && !made && p.ease && !eased && <p className="note">{round > p.round ? 'The full roundover already stays clear of the plate.' : 'The back roundover is already this small or smaller.'}</p>}
        {sits && !sits.flat && <p className="note" data-k="plate-not-flat" style={{ color: 'var(--torch)' }}>{sits.off > 0.05 ? 'The plate reaches past the edge of the body.' : sits.carved > 0.05 ? 'The plate lies over a carved part of the back.' : `The plate hangs ${fmtWithUnit(sits.round, u)} over the roundover.`}{bevelled && sits.off <= 0.05 && <> <button type="button" className="btn small" data-k="np-bevel" onClick={holdBevel}>Bring the back bevel to nothing here</button></>}</p>}
        {pickP >= 0 && <div className="card sel"><div className="body">
          <Row label="Screw moved across" htmlFor="np-x"><Len id="np-x" units={u} value={w.spots[pickP].x} min={-60} max={60} onChange={(v) => setSpot(pickP, { x: v })} /></Row>
          <Row label="Screw moved along" htmlFor="np-y"><Len id="np-y" units={u} value={w.spots[pickP].y} min={-80} max={80} onChange={(v) => setSpot(pickP, { y: v })} /></Row>
        </div></div>}
        {p.on && (movedP || p.from || p.to) && <div className="addrow">{movedP && <button type="button" className="btn small" data-k="np-home" onClick={() => setW({ spots: w.spots.map((q) => ({ ...q, x: 0, y: 0 })) })}>Back to the usual screw pattern</button>}{(p.from || p.to) && <button type="button" className="btn small" data-k="np-auto" onClick={() => setP({ from: null, to: null })}>Let the plate set where it shrinks</button>}</div>}
        {eased && <Tip>On the back of the drawing, drag the two blue diamonds along the edge to set where the roundover has finished shrinking.</Tip>}
        {p.on && <Tip>For a plate with a slanted end, drag its screws on the drawing: the plate is drawn round them. Drill the neck to match.</Tip>}
      </Group>
      <Group id="cont-washers" title="Neck screws with washers" check={{ checked: w.on, onChange: (v) => { setNeck((n) => ({ washers: { ...n.washers, on: v }, plate: v ? { ...n.plate, on: false } : n.plate })); if (!v && sel && sel.kind === 'nscrew') setSel(null); } }}>
        {!w.on && <Tip>Turn this on to use a countersunk washer under each neck screw in place of a neck plate. Each one is set into the back at its own height.</Tip>}
        {w.on && <Row label="Washers" wide htmlFor="ws-type"><select id="ws-type" value={w.type} onChange={(e) => setW({ type: e.target.value, d: WASHERS[e.target.value].d, depth: WASHERS[e.target.value].depth })}>{Object.entries(WASHERS).map(([k, q]) => <option key={k} value={k}>{q.label}</option>)}</select></Row>}
        {w.on && <Row label="Recess width" htmlFor="ws-d" basis={type.d === w.d && type.basis === 'published' ? null : assumed('Measure across your washer.')}><Len id="ws-d" units={u} value={w.d} min={5} max={30} onChange={(v) => setW({ d: v })} /></Row>}
        {w.on && <Row label="Recess depth" htmlFor="ws-h" basis={type.depth === w.depth && type.basis === 'published' ? null : assumed('Measure the height of your washer.')}><Len id="ws-h" units={u} value={w.depth} min={0} max={20} onChange={(v) => setW({ depth: v })} /></Row>}
        {w.on && <Row label="Screw length" htmlFor="ws-len"><Len id="ws-len" units={u} value={w.len} min={0} max={100} onChange={(v) => setW({ len: v })} /></Row>}
        {w.on && !(w.len > 0) && <p className="note">Enter your screw’s length to check it. At the shallowest spot, nothing longer than {fmtWithUnit(least, u)} stays out of the fretboard.</p>}
        {w.on && g.washers.map((q) => (
          <div className={'card' + (picked === q.i ? ' sel' : '')} key={q.i} data-card="washer">
            <div className="head" onClick={() => setSel(picked === q.i ? null : { kind: 'nscrew', i: q.i })}><span className="t">{sentence(WASHER_PLACES[q.i])}</span><span className="s">{fmtWithUnit(q.floor, u)} deep</span></div>
            {picked === q.i && <div className="body">
              <Facts items={[['Recess floor, from the back face', fmtWithUnit(q.floor, u)], ['Wood left under the washer', fmtWithUnit(Math.max(0, q.wood), u)], ...(q.into !== null ? [['Screw reaches into the neck', fmtWithUnit(Math.max(0, q.into), u)]] : [])]} />
              <Row label="Moved across" htmlFor="ws-x"><Len id="ws-x" units={u} value={w.spots[q.i].x} min={-60} max={60} onChange={(v) => setSpot(q.i, { x: v })} /></Row>
              <Row label="Moved along the neck" htmlFor="ws-y"><Len id="ws-y" units={u} value={w.spots[q.i].y} min={-80} max={80} onChange={(v) => setSpot(q.i, { y: v })} /></Row>
              <Row label="Set deeper by" htmlFor="ws-e"><Len id="ws-e" units={u} value={w.spots[q.i].extra} min={0} max={20} onChange={(v) => setSpot(q.i, { extra: v })} /></Row>
            </div>}
          </div>
        ))}
        {w.on && moved && <div className="addrow"><button className="btn small" data-k="ws-home" onClick={() => setW({ spots: w.spots.map(() => ({ x: 0, y: 0, extra: 0 })) })}>Back to the neck plate’s pattern</button></div>}
        {w.on && <Tip>Drag a washer on the drawing to move its screw. Drill the holes in the neck to match: a neck drilled for a neck plate fits only the first pattern.</Tip>}
        {w.on && <Tip>Drill each recess with a flat-bottomed bit to the depth shown, measured from the flat back, before you carve the heel. That leaves every washer just below the finished surface.</Tip>}
      </Group>
    </>
  );
}
