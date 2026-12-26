// The neck heel on the Contours stage: shapes to start from (model/heelshapes.js), its rounded end (model/heelend.js), the
// contour carved into the back where the neck meets the body (model/heel.js),
// and the cup washers that take the neck screws' heads in place of a neck plate.
import React, { useEffect, useState } from 'react';
import { Group, Tip, Facts } from './panelkit.jsx';
import { Len, Row, Basis } from './widgets.jsx';
import CutEditor from './CutEditor.jsx';
import { cutOf } from './heelEdit.js';
import { heelOf, neckSides } from '../model/heel.js';
import { ledgeDepth } from '../model/heelend.js';
import { heelShape, HEEL_KINDS } from '../model/heelshapes.js';
import { derive } from '../model/derive.js';
import { WASHERS, WASHER_PLACES } from '../data/washers.js';
import { expandOutline } from '../core/path.js';
import { fmtWithUnit } from '../core/units.js';

const sentence = (s) => s.replace(/^on the /, '').replace(/^./, (c) => c.toUpperCase());

// Small pictures of the starting shapes, worked out for this body once and kept until its outline or its neck changes.
const KEPT = { key: '', made: null };
function useShapes(design, g) {
  const key = JSON.stringify([design.outline, design.neck, design.body.thickness, design.tooling && design.tooling.minWall]), [, again] = useState(0);
  useEffect(() => {
    if (KEPT.key === key) return undefined;
    const t = setTimeout(() => {
      const made = HEEL_KINDS.map((kind) => {
        try {
          const s = heelShape(kind, design, g); if (!s) return null;
          const d = derive({ ...design, pickups: [], controls: [], plates: [], cavities: [], channels: [], body: { ...design.body, backBevel: { ...design.body.backBevel, on: false }, heelEnd: s.end, bevelSections: s.heel ? [s.heel] : [] } }, { tol: 0.2 });
          return { kind, s, front: d.outline, back: d.backOutline, bands: d.backParts.flatMap((p) => [0, 0.25, 0.5, 0.75].map((f) => p.shapeAt(design.body.thickness - p.deepest * f))) };
        } catch (e) { return null; }
      }).filter(Boolean);
      Object.assign(KEPT, { key, made }); again((n) => n + 1);
    }, 60);
    return () => clearTimeout(t);
  }, [key]); // eslint-disable-line
  return KEPT.key === key ? KEPT.made : null;
}
const NAMES = { slant: 'Slanted corner', scoop: 'Scooped cutaway', round: 'Rounded end', both: 'Rounded, carved both sides', deep: 'Rounded, deep treble scoop' };
const D = (p) => 'M' + p.map((q) => `${(-q.x).toFixed(1)} ${(-q.y).toFixed(1)}`).join('L') + 'Z';

export default function HeelPanel({ design, g, sel, setSel, change, edit, begin, commit }) {
  const u = design.units, T = design.body.thickness, heel = heelOf(design), on = !!heel && heel.on !== false, id = heel && heel.id, end = design.body.heelEnd, endOn = !!end && end.on;
  const setAll = (fn) => change((d) => ({ ...d, body: { ...d.body, bevelSections: fn(d.body.bevelSections || []) } }));
  const withHeel = (d, patch) => ({ ...d, body: { ...d.body, bevelSections: d.body.bevelSections.map((s) => (s.heel ? { ...s, ...patch } : s)) } });
  const setHeel = (patch) => change((d) => withHeel(d, patch)), setEnd = (patch) => change((d) => ({ ...d, body: { ...d.body, heelEnd: { ...d.body.heelEnd, ...patch } } }));
  const shapes = useShapes(design, g), touches = !!neckSides(expandOutline(design.outline), g.neckHalf, g.heelY);
  const inThree = !!sel && sel.kind === 'heel', shaping = on && sel && sel.of === 'bsec' && sel.id === id, ending = endOn && sel && sel.of === 'heelend';
  // a shape to start from takes the place of both lines; the view stays the one that was open
  const start = (s) => {
    change((d) => { const others = (d.body.bevelSections || []).filter((q) => !q.heel); return { ...d, body: { ...d.body, heelEnd: s.end ? JSON.parse(JSON.stringify(s.end)) : null, bevelSections: s.heel ? [...others, JSON.parse(JSON.stringify(s.heel))] : others } }; });
    setSel(inThree ? { kind: 'heel', part: s.heel ? 'line' : 'end', i: 1 } : s.heel ? { kind: 'outline', of: 'bsec', id: s.heel.id } : { kind: 'outline', of: 'heelend' });
  };
  const nodes = on && heel.line ? heel.line.nodes : null, at = inThree && sel.part !== 'end' ? (sel.i === undefined ? 1 : sel.i) : shaping && sel.kind === 'node' ? sel.i : -1, j = nodes && at > 0 && at < nodes.length - 1 ? at : -1;
  const part = g.backParts.find((p) => p.id === id), assumed = (text) => <Basis kind="assumed" text={text} />;
  // the cross-section of the picked point, or with none picked the one every point without its own has
  const cut = on ? cutOf(heel, j > 0 ? nodes[j] : null) : null, ownCuts = !!nodes && nodes.some((n) => n.cut);
  const withCut = (d, c) => { const h = heelOf(d); return j > 0 ? withHeel(d, { line: { nodes: h.line.nodes.map((n, k) => (k === j ? { ...n, cut: c } : n)) } }) : withHeel(d, { cut: c, line: { nodes: h.line.nodes.map(({ cut: _, ...n }) => n) } }); };
  const w = design.neck.washers, setW = (patch) => change((d) => ({ ...d, neck: { ...d.neck, washers: { ...d.neck.washers, ...patch } } }));
  const setSpot = (i, patch) => change((d) => ({ ...d, neck: { ...d.neck, washers: { ...d.neck.washers, spots: d.neck.washers.spots.map((q, k) => (k === i ? { ...q, ...patch } : q)) } } }));
  const picked = w.on && sel && sel.kind === 'nscrew' ? sel.i : -1, moved = w.spots.some((q) => q.x || q.y || q.extra), type = WASHERS[w.type];
  const under = design.neck.pocketDepth + design.neck.heelStandProud; // the neck's own wood, from the pocket's floor to the fretboard
  const least = g.washers.length ? Math.min(...g.washers.map((q) => q.grip)) + under : 0;
  const b = { x: -78, y: -(g.heelY + design.neck.pocketLength + 44), w: 156, h: 130 };
  return (
    <>
      <Group id="cont-heelshape" title="Neck heel shape" fixed action={(on || endOn) && <button className={'btn small' + (inThree ? ' on' : '')} data-k="heel-3d" onClick={() => setSel(inThree ? null : { kind: 'heel', part: on ? 'line' : 'end', i: 1 })}>{inThree ? 'Done shaping' : 'Shape it in 3D'}</button>}>
        {!touches && <p className="note">The body’s edge does not meet both sides of the neck, so there is no heel to shape. Bring the outline up to the neck first.</p>}
        {touches && <Tip>Pick a shape to start from, seen here from the back, then press <b>Shape it in 3D</b> and pull its lines about on the wood. A new shape replaces the last one; Undo brings it back.</Tip>}
        {touches && (shapes ? <div className="shapes">{shapes.map((q) => (
          <button key={q.kind} type="button" data-k={`heel-${q.kind}`} onClick={() => start(q.s)}>
            <svg viewBox={`${b.x} ${b.y} ${b.w} ${b.h}`} aria-hidden="true"><path d={D(q.front)} fill="var(--wing)" stroke="var(--bone-dim)" vectorEffect="non-scaling-stroke" /><path d={D(q.back)} fill="var(--body)" stroke="none" />
              <clipPath id={`hs-${q.kind}`}><path d={D(q.back)} /></clipPath><g clipPath={`url(#hs-${q.kind})`}>{q.bands.map((p, i) => <path key={i} d={`M-400 -900H400V400H-400Z${D(p)}`} fillRule="evenodd" fill="#8a6a45" fillOpacity=".17" />)}</g>
              <path d={D(q.back)} fill="none" stroke="var(--bone)" strokeWidth="1.2" vectorEffect="non-scaling-stroke" /></svg>
            <span>{NAMES[q.kind]}</span>
          </button>))}</div> : <p className="note">Drawing the starting shapes…</p>)}
        {(on || endOn) && <div className="addrow"><button className="btn small" data-k="heel-none" onClick={() => { change((d) => ({ ...d, body: { ...d.body, heelEnd: null, bevelSections: d.body.bevelSections.filter((s) => !s.heel) } })); setSel(null); }}>Back to a plain heel</button></div>}
      </Group>
      {end && <Group id="cont-heelend" title="Rounded heel end" check={{ checked: endOn, onChange: (v) => { setEnd({ on: v }); setSel(v ? { kind: 'outline', of: 'heelend' } : null); } }}>
        {endOn && g.heelEndWhy && <p className="note" style={{ color: 'var(--torch)' }}>{{ ends: 'The two ends of its line are too close together, so it cannot be used. Move them apart, one on each side of the neck.', crosses: 'Its line crosses itself or the body’s edge, so it cannot be used. Move its points.', past: 'Its line reaches too far past the body, so it cannot be used. Pull it in.' }[g.heelEndWhy]}</p>}
        {endOn && <div className="addrow"><button className={'btn small' + (ending ? ' on' : '')} data-k="heelend-reshape" onClick={() => setSel(ending ? null : { kind: 'outline', of: 'heelend' })}>{ending ? 'Done with its line' : 'Reshape its line'}</button></div>}
        {endOn && <Row label="Depth of the wood cut away beside it" htmlFor="he-d" wide basis={assumed('Leave this level with the pocket’s floor, or set less to leave the body thicker beside the neck.')}><Len id="he-d" units={u} value={ledgeDepth(design)} min={8} max={T} onChange={(v) => setEnd({ depth: v < T - design.neck.pocketDepth - 0.5 ? v : 0 })} /></Row>}
        {endOn && <Tip>Drag its points to make the end of the heel rounder, narrower or longer. Keep it clear of the neck screws, and slide its two ends along the cutaways to thin more of the body beside the neck.</Tip>}
      </Group>}
      {heel && <Group id="cont-heel" title="Neck heel contour" check={{ checked: on, onChange: (v) => { setHeel({ on: v }); setSel(v ? { kind: 'outline', of: 'bsec', id: heel.id } : null); } }}>
        {on && <div className="addrow">
          <button className={'btn small' + (shaping ? ' on' : '')} data-k="heel-reshape" onClick={() => setSel(shaping ? { kind: 'bsec', id } : { kind: 'outline', of: 'bsec', id })}>{shaping ? 'Done with its line' : 'Reshape its line'}</button>
        </div>}
        {on && j < 0 && <Row label="Depth at the body edge" htmlFor="heel-d" basis={assumed('Set how much wood to take off at the edge. Watch the wood left under each washer as you go deeper.')}><Len id="heel-d" units={u} value={heel.drop} min={0} max={T - 3} onChange={(v) => setHeel({ drop: v })} /></Row>}
        {j > 0 && <Row label="This point: depth at the edge" htmlFor="heel-pd"><Len id="heel-pd" units={u} value={nodes[j].bd !== undefined ? nodes[j].bd : heel.drop} min={0} max={T - 3} onChange={(v) => setHeel({ line: { nodes: nodes.map((q, k) => (k === j ? { ...q, bd: v } : q)) } })} /></Row>}
        {on && <Row label={j > 0 ? 'This point: cross-section' : ownCuts ? 'Cross-section, for every point' : 'Cross-section'} wide />}
        {on && <CutEditor id={j > 0 ? 'point' : 'all'} cut={cut} onBegin={begin} onCommit={commit} onEdit={(c) => edit((d) => withCut(d, c))} onPick={(c) => change((d) => withCut(d, c))} />}
        {j > 0 && <div className="addrow"><button className="btn small" data-k="heel-same" onClick={() => change((d) => withHeel(d, { cut, line: { nodes: heelOf(d).line.nodes.map(({ cut: _, ...n }) => n) } }))}>Use this cross-section everywhere</button></div>}
        {on && part && part.lost && <p className="note" style={{ color: 'var(--torch)' }}>The line you drew folds back on itself, so it cannot be used. Undo, or move its points back into order.</p>}
        {on && part && part.crosses && <p className="note" style={{ color: 'var(--torch)' }}>The heel’s line crosses itself. Move its points; it cannot be cut as drawn.</p>}
        {on && part && !part.lost && Math.max(...part.askedDepth) < Math.max(heel.drop, ...(nodes || []).map((n) => (n.seat ? 0 : n.bd || 0))) - 0.1 && <p className="note">Held to {fmtWithUnit(Math.max(...part.askedDepth), u)} deep, just short of the ledge beside the heel’s end.</p>}
        {on && <Tip>Pick a point of the line to give it its own depth and cross-section. The carve flows from each point’s shape into the next. Add a point wherever you want it to change.</Tip>}
        {on && <Tip>Drag the two handles in the picture. Pull the left one down for a hollow scoop, or keep it up near the back and pull the right one down for a rounded edge.</Tip>}
        {on && !w.on && <p className="note">A flat neck plate will not sit on this. Turn on the washers below.</p>}
      </Group>}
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
