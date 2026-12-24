import React, { useState, useEffect } from 'react';
import { Len, Num, Seg, Check, Row } from './widgets.jsx';
import { Group, Tip, AddMenu } from './panelkit.jsx';
import { fmtWithUnit } from '../core/units.js';
import { flattenNodes, expandOutline } from '../core/path.js';
import { pointInPoly, distToPoly } from '../core/poly.js';
import { newId } from '../model/design.js';
import { CURVE_TYPES, TURN_MAX, FOLLOW_WHY, makeCurve, buildCurve, isClosed, curveName } from '../model/curves.js';
import { PUSH_WHY, REACH } from '../model/push.js';
import { outlinesOf, followOn, settle, keepShape, removeCurve } from '../model/shaping.js';

const DEG = 180 / Math.PI;

export default function CurvesPanel({ design, g, sel, setSel, change, home }) {
  const u = design.units, [said, setSaid] = useState(null), c = sel && sel.kind === 'curve' ? design.curves.find((q) => q.id === sel.id) : null;
  const targets = outlinesOf(design, g), wanted = c && c.push ? c.push.on : sel && sel.on ? (sel.on.id || sel.on.of || 'body') : home || 'body', target = targets.find((t) => t.key === wanted) || targets[0];
  useEffect(() => setSaid(null), [sel, design.curves]);
  const set = (patch) => change((d) => settle({ ...d, curves: d.curves.map((q) => (q.id === c.id ? { ...q, ...patch } : q)) }, g, c.id));
  const add = (kind) => {
    // it starts just outside the left edge of the outline being worked on, halfway up, ready to be pushed in
    const on = sel && sel.of ? { of: sel.of, id: sel.id } : sel && sel.kind === 'curve' ? sel.on : home ? { of: home } : null, t = targets.find((q) => q.key === (on ? on.id || on.of : 'body')) || targets[0];
    const xs = t.nodes.map((n) => n.x + t.dx), ys = t.nodes.map((n) => n.y + t.dy), small = t.key === 'body' ? 1 : Math.min(1, (Math.max(...ys) - Math.min(...ys)) / 300), mid = (Math.max(...ys) + Math.min(...ys)) / 2, flat = flattenNodes(t.half ? expandOutline({ symmetric: true, nodes: t.nodes }) : t.nodes, true, 0.5).map((p) => ({ x: p.x + t.dx, y: p.y + t.dy }));
    const edge = Math.min(Math.max(...xs), ...flat.flatMap((p, i) => { const q = flat[(i + 1) % flat.length]; return (p.y > mid) !== (q.y > mid) ? [p.x + ((q.x - p.x) * (mid - p.y)) / (q.y - p.y)] : []; })), n = makeCurve(newId('dc'), kind, Math.round(edge * 10) / 10, Math.round(mid * 10) / 10);
    for (const k of ['chord', 'd', 'w', 'h']) if (n[k]) n[k] = Math.round(n[k] * small);
    if (!isClosed(n)) n.angle = Math.PI / 2; if (kind !== 's' && kind !== 'line') n.flip = false;
    for (let i = 0; i < 80; i++) { const m = buildCurve(n); if (m.pts.every((q) => !pointInPoly(q, flat)) && (i > 0 || !isClosed(n)) && Math.min(...m.pts.map((q) => distToPoly(q, flat).d)) > 5) break; n.x -= isClosed(n) && !i ? (n.d || n.w) / 2 : 4; }
    n.push = { on: t.key, reach: Math.max(8, Math.round(REACH * small)) };
    change((d) => ({ ...d, curves: [...d.curves, n] })); setSel({ kind: 'curve', id: n.id, on });
  };
  const follow = () => {
    const r = followOn(design, g, c, target);
    if (r.design) { change((d) => followOn(d, g, c, outlinesOf(d, g).find((t) => t.key === target.key)).design || d); setSaid({ ok: true }); } else setSaid({ why: FOLLOW_WHY[r.why] });
  };
  const made = c ? buildCurve(c) : null;
  return (
    <Group id="curves" title="Drafting curves" hint={design.curves.length || ''} open={!!c || undefined} action={<AddMenu>
        {Object.keys(CURVE_TYPES).map((k) => <button key={k} role="menuitem" data-k={`add-curve-${k}`} onClick={() => add(k)}>{CURVE_TYPES[k].label}</button>)}
      </AddMenu>}>
      <Tip>Circles and French-curve edges to shape an outline against. They are guide lines: nothing cuts them and they are in no file.</Tip>
      {!design.curves.length && <p className="note">Circles and French curves to shape an outline against.</p>}
      {design.curves.map((q) => (
        <div className={'card' + (c === q ? ' sel' : '')} key={q.id} data-card="curve">
          <div className="head" onClick={() => setSel(c === q ? null : { kind: 'curve', id: q.id, on: sel && sel.of ? { of: sel.of, id: sel.id } : sel && sel.on ? sel.on : home ? { of: home } : null })}>
            <span className="t">{curveName(q)}</span><span className="s">{fmtWithUnit(q.type === 'circle' ? q.d : q.type === 'ellipse' ? q.w : q.chord, u)}{q.both ? ', both sides' : ''}</span>
            <button className="x" aria-label={`Remove this ${curveName(q).toLowerCase()}`} onClick={(e) => { e.stopPropagation(); change((d) => removeCurve(d, q.id)); if (c === q) setSel(null); }}>×</button>
          </div>
          {c === q && (
            <div className="body">
              {targets.length > 1 && <Row label="Shapes" htmlFor="dc-on"><select id="dc-on" value={target.key} onChange={(e) => { const t = targets.find((r) => r.key === e.target.value); setSel({ ...sel, on: t.of ? { of: t.of, id: t.id } : null }); if (c.push) change((d) => settle({ ...keepShape(d, c.push.on), curves: d.curves.map((q) => (q.id === c.id ? { ...q, push: { on: t.key, reach: c.push.reach } } : q)) }, g, c.id)); }}>{targets.map((t) => <option key={t.key} value={t.key}>{t.label}</option>)}</select></Row>}
              <Row label="When it meets the line"><Seg label="When it meets the line" value={c.push ? 'push' : 'guide'} onChange={(v) => change((d) => (v === 'push' ? settle({ ...d, curves: d.curves.map((q) => (q.id === c.id ? { ...q, push: { on: target.key, reach: REACH } } : q)) }, g, c.id) : { ...keepShape(d, c.push.on), curves: d.curves.map((q) => { if (q.id !== c.id) return q; const { push, ...o } = q; return o; }) }))} options={[{ value: 'push', label: 'Push it' }, { value: 'guide', label: 'Only a guide' }]} /></Row>
              {c.push && <Row label="Spreads past it, up to" htmlFor="dc-reach"><Len id="dc-reach" units={u} value={c.push.reach || REACH} min={2} max={400} onChange={(v) => set({ push: { ...c.push, reach: v } })} /></Row>}
              {c.push && c.push.why && <p className="note" data-k="push-said"><b>{PUSH_WHY[c.push.why]}</b></p>}
              {c.push && design.rest[target.key] && <div className="addrow"><button className="btn small" data-k="push-keep" onClick={() => change((d) => removeCurve(d, c.id))}>Keep the shape, take the curve away</button></div>}
              {!c.push && <div className="addrow"><button className="btn small primary" data-k="curve-follow" onClick={follow}>Make the {target.word} follow it</button></div>}
              {said && (said.ok ? <p className="note" data-k="curve-said">Done: the {target.word} now runs along the curve between the two places they met. Undo brings the old line back.</p> : <p className="note" data-k="curve-said"><b>{said.why}</b></p>)}
              {c.type === 'circle' && <Row label="Diameter" htmlFor="dc-d"><Len id="dc-d" units={u} value={c.d} min={2} max={1500} onChange={(v) => set({ d: v })} /></Row>}
              {c.type === 'ellipse' && <Row label="One way across" htmlFor="dc-w"><Len id="dc-w" units={u} value={c.w} min={2} max={1500} onChange={(v) => set({ w: v })} /></Row>}
              {c.type === 'ellipse' && <Row label="The other way across" htmlFor="dc-h"><Len id="dc-h" units={u} value={c.h} min={2} max={1500} onChange={(v) => set({ h: v })} /></Row>}
              {!isClosed(c) && <Row label="Length, end to end" htmlFor="dc-c"><Len id="dc-c" units={u} value={c.chord} min={3} max={1500} onChange={(v) => set({ chord: v })} /></Row>}
              {(c.type === 'sweep' || c.type === 's') && <Row label={c.type === 's' ? 'How much it bends in all' : 'How far it turns'} htmlFor="dc-t"><Num id="dc-t" value={c.turn * DEG} step={5} digits={0} suffix="°" min={2} max={Math.round(TURN_MAX[c.type] * DEG)} onChange={(v) => set({ turn: v / DEG })} /></Row>}
              {(c.type === 'sweep' || c.type === 's') && <Row label="One end tighter by" htmlFor="dc-e"><Num id="dc-e" value={c.even} step={0.5} digits={1} suffix="×" min={1} max={20} onChange={(v) => set({ even: v })} /></Row>}
              {made.tight && <p className="note">Its radius goes smoothly from <b className="mono">{fmtWithUnit(made.tight, u)}</b> at one end to <b className="mono">{fmtWithUnit(made.wide, u)}</b> at the other{c.type === 's' ? ', bending the other way' : ''}.</p>}
              {c.type !== 'circle' && <Row label="Turned" htmlFor="dc-a"><Num id="dc-a" value={c.angle * DEG} step={5} digits={1} suffix="°" min={-180} max={180} onChange={(v) => set({ angle: v / DEG })} /></Row>}
              <Row label="From the centerline" htmlFor="dc-x"><Len id="dc-x" units={u} value={c.x} min={-1000} max={1000} onChange={(v) => set({ x: v })} /></Row>
              <Row label="From the scale line" htmlFor="dc-y"><Len id="dc-y" units={u} value={c.y} min={-1000} max={1500} onChange={(v) => set({ y: v })} /></Row>
              <Row label=""><Check id="dc-both" checked={!!c.both} onChange={(v) => set({ both: v })}>Same curve on the other side</Check></Row>
              <div className="addrow">
                {(c.type === 'sweep' || c.type === 's') && <button className="btn small" data-k="curve-flip" onClick={() => set({ flip: !c.flip })}>Turn it over</button>}
                {(c.type === 'sweep' || c.type === 's') && <button className="btn small" onClick={() => set({ angle: Math.atan2(Math.sin(c.angle + Math.PI), Math.cos(c.angle + Math.PI)), flip: !c.flip })}>Swap its ends</button>}
                <button className="btn small" onClick={() => { const n = { ...c, id: newId('dc'), x: c.x + 15, y: c.y - 15 }; if (c.push) n.push = { on: c.push.on, reach: c.push.reach }; change((d) => settle({ ...d, curves: [...d.curves, n] }, g, n.id)); setSel({ ...sel, id: n.id }); }}>Copy it</button>
              </div>
            </div>
          )}
        </div>
      ))}
      <Tip>Drag a curve into a line and the line takes its shape there, then runs smoothly back into itself. Drag the curve away and the line springs back, until you move one of the line’s own points: from then on it starts from that shape. The dashed line is where it was. “Spreads past it” is how far the smoothing may run on either side; a light touch uses less. Taking the curve away leaves the line as it is. It pushes from outside or from inside.</Tip>
      <Tip>As only a guide, lay a curve across an outline so the two meet in two places, then press the button: the outline takes the curve between them. Or drag an outline point near a curve and it settles onto it, its handles along it. Hold Alt to pass by.</Tip>
    </Group>
  );
}
