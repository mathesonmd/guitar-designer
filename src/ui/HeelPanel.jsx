// The neck heel on the Contours stage: the contour carved into the back where the neck meets the body (model/heel.js), and the
// cup washers that take the neck screws' heads in place of a neck plate.
import React from 'react';
import { Group, Tip, Facts } from './panelkit.jsx';
import { Len, Row, Basis, Seg } from './widgets.jsx';
import HeelSide from './HeelSide.jsx';
import { newHeel, heelAt, lobeOf, setLobe, setYellow, setRed, buildHeel } from '../model/heel.js';
import { WASHERS, WASHER_PLACES, HEEL_START } from '../data/washers.js';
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
      <Group id="cont-washers" title="Neck screws with washers" check={{ checked: w.on, onChange: (v) => { setW({ on: v }); if (!v && sel && sel.kind === 'nscrew') setSel(null); } }}>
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
