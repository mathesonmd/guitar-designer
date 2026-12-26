// The neck heel on the Contours stage: the contour carved into the back where the neck meets the body (model/heel.js),
// and the cup washers that take the neck screws' heads in place of a neck plate.
import React from 'react';
import { Group, Tip, Facts } from './panelkit.jsx';
import { Len, Num, Check, Row, Basis } from './widgets.jsx';
import { heelStart, heelOf } from '../model/heel.js';
import { WASHERS, WASHER_PLACES } from '../data/washers.js';
import { expandOutline } from '../core/path.js';
import { fmtWithUnit } from '../core/units.js';

const sentence = (s) => s.replace(/^on the /, '').replace(/^./, (c) => c.toUpperCase());

export default function HeelPanel({ design, g, sel, setSel, change }) {
  const u = design.units, T = design.body.thickness, heel = heelOf(design), on = !!heel && heel.on !== false, id = heel && heel.id;
  const setAll = (fn) => change((d) => ({ ...d, body: { ...d.body, bevelSections: fn(d.body.bevelSections || []) } }));
  const setHeel = (patch) => setAll((all) => all.map((s) => (s.heel ? { ...s, ...patch } : s)));
  const fresh = () => heelStart(expandOutline(design.outline), g.neckHalf, g.heelY), start = heel ? null : fresh();
  const shaping = on && sel && sel.of === 'bsec' && sel.id === id, nodes = on && heel.line ? heel.line.nodes : null;
  const j = shaping && sel.kind === 'node' && nodes && sel.i > 0 && sel.i < nodes.length - 1 ? sel.i : -1;
  const part = g.backParts.find((p) => p.id === id), assumed = (text) => <Basis kind="assumed" text={text} />;
  const w = design.neck.washers, setW = (patch) => change((d) => ({ ...d, neck: { ...d.neck, washers: { ...d.neck.washers, ...patch } } }));
  const setSpot = (i, patch) => change((d) => ({ ...d, neck: { ...d.neck, washers: { ...d.neck.washers, spots: d.neck.washers.spots.map((q, k) => (k === i ? { ...q, ...patch } : q)) } } }));
  const picked = w.on && sel && sel.kind === 'nscrew' ? sel.i : -1, moved = w.spots.some((q) => q.x || q.y || q.extra), type = WASHERS[w.type];
  const under = design.neck.pocketDepth + design.neck.heelStandProud; // the neck's own wood, from the pocket's floor to the fretboard
  const least = g.washers.length ? Math.min(...g.washers.map((q) => q.grip)) + under : 0;
  return (
    <>
      <Group id="cont-heel" title="Neck heel contour" check={{ checked: on, onChange: (v) => { if (heel) setHeel({ on: v }); else if (v && start) setAll((all) => [...all, start]); setSel(v && (heel || start) ? { kind: 'outline', of: 'bsec', id: (heel || start).id } : null); } }}>
        {!on && <Tip>Turn this on to carve the back of the body where the neck meets it, so your hand reaches the highest frets. Then drag its line on the drawing.</Tip>}
        {!heel && !start && <p className="note">The body’s edge does not meet both sides of the neck, so there is no heel to shape. Bring the outline up to the neck first.</p>}
        {on && <Row label="Depth at the body edge" htmlFor="heel-d" basis={assumed('Set how much wood to take off at the edge. Watch the wood left under each washer as you go deeper.')}><Len id="heel-d" units={u} value={heel.drop} min={0} max={T - 3} onChange={(v) => setHeel({ drop: v })} /></Row>}
        {on && <Row label="How far it is rolled" htmlFor="heel-r"><Num id="heel-r" value={Math.round((heel.roll || 0) * 100)} min={0} max={100} step={5} suffix="%" onChange={(v) => setHeel({ roll: v / 100 })} /></Row>}
        {on && <div className="addrow">
          <button className={'btn small' + (shaping ? ' on' : '')} data-k="heel-reshape" onClick={() => setSel(shaping ? { kind: 'bsec', id } : { kind: 'outline', of: 'bsec', id })}>{shaping ? 'Done with its line' : 'Reshape its line'}</button>
          <button className="btn small" data-k="heel-again" onClick={() => { const s = fresh(); if (s) { setHeel({ ...s, id, drop: heel.drop, roll: heel.roll }); setSel({ kind: 'bsec', id }); } }}>Start its line over</button>
        </div>}
        {j > 0 && <Row label="This point: depth at the edge" htmlFor="heel-pd"><Len id="heel-pd" units={u} value={nodes[j].bd !== undefined ? nodes[j].bd : heel.drop} min={0} max={T - 3} onChange={(v) => setHeel({ line: { nodes: nodes.map((q, k) => (k === j ? { ...q, bd: v } : q)) } })} /></Row>}
        {on && part && part.lost && <p className="note" style={{ color: 'var(--torch)' }}>The line you drew folds back on itself, so it cannot be used. Undo, or move its points back into order.</p>}
        {on && part && part.crosses && <p className="note" style={{ color: 'var(--torch)' }}>The heel’s line crosses itself. Move its points; it cannot be cut as drawn.</p>}
        {on && <Tip>Press <b>Reshape its line</b>, then drag points, bend handles and double-click to add points. Slide its two ends along the body’s edge. Pick a point to make the carve deeper or shallower beside it.</Tip>}
        {on && <Tip><b>Rolled 0%</b> is a flat slope with a crease along the line. <b>100%</b> leaves the back smoothly and steepens toward the edge. Look at it from the back in the 3D view.</Tip>}
        {on && !w.on && <p className="note">A flat neck plate will not sit on this. Turn on the washers below.</p>}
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
