// The bevel sections on the Contours stage: stretches of the body's edge with a bevel of their own
// (model/bevelsections.js says how they work).
import React from 'react';
import { Group, Tip, TipArea, AddMenu, MenuGroup } from './panelkit.jsx';
import { Len, Num, Seg, Check, Row, Basis } from './widgets.jsx';
import { makeSection, sectionLine, cutaways, stretchAt } from '../model/bevelsections.js';
import { expandOutline } from '../core/path.js';
import { fmtWithUnit } from '../core/units.js';

const NAMES = { treble: 'Treble cutaway', bass: 'Bass cutaway' };
const nextId = (list) => { let k = 1; while (list.some((s) => s.id === `bs${k}`)) k++; return `bs${k}`; };

export default function BevelSections({ design, g, sel, setSel, change }) {
  const u = design.units, all = design.body.bevelSections || [], list = design.body.carve.on ? all.filter((s) => s.side === 'back') : all, half = design.outline.symmetric;
  const mainOf = (s) => (s.side === 'back' ? design.body.backBevel : design.body.edgeBevel).on;
  const setAll = (fn) => change((d) => ({ ...d, body: { ...d.body, bevelSections: fn(d.body.bevelSections || []) } }));
  const setOne = (id, patch) => setAll((all) => all.map((s) => (s.id === id ? { ...s, ...patch } : s)));
  const cuts = cutaways(expandOutline(design.outline), g.neckHalf(g.heelY + design.neck.pocketLength / 2), g.heelY);
  const add = (name, spot, side) => { const id = nextId(all), n = list.filter((s) => s.name.startsWith(name)).length; setAll((all) => [...all, makeSection(id, n ? `${name} ${n + 1}` : name, spot.a, spot.b, { side })]); setSel({ kind: 'bsec', id }); };
  // anywhere: the first starts on the treble side of the lower body, the next ones farther round
  const anywhere = (side) => { const b = g.bbox, k = list.length % 4, at = [[b.x1, b.y0 + b.h * 0.25], [b.x0, b.y0 + b.h * 0.25], [b.x1, b.y0 + b.h * 0.6], [b.x0, b.y0 + b.h * 0.6]][k]; add('Bevel section', stretchAt(expandOutline(design.outline), { x: at[0], y: at[1] }), side); };
  return (
    <Group id="cont-sections" title="Bevel sections" fixed action={(
      <AddMenu>
        {[['top', 'On the top', ''], ['back', 'On the back', 'back-']].filter(([side]) => side === 'back' || !design.body.carve.on).map(([side, label, pre]) => (
          <MenuGroup key={side} label={label}>
            {Object.entries(NAMES).map(([k, name]) => cuts[k] && <button key={k} role="menuitem" data-k={`bsec-${pre}${k}`} onClick={() => add(side === 'back' ? `${name}, back` : name, cuts[k], side)}>{name}</button>)}
            <button role="menuitem" data-k={`bsec-${pre}any`} onClick={() => anywhere(side)}>Anywhere on the edge</button>
          </MenuGroup>
        ))}
      </AddMenu>
    )}>
      <Tip>Press Add to give one stretch of the edge its own bevel, deeper or shallower than the rest. Then drag its two squares on the drawing to where it should begin and end.</Tip>
      {!list.length && <p className="note">No sections yet. Press Add for a cutaway or any other stretch of edge.</p>}
      {list.map((s) => {
        const back = s.side === 'back', main = mainOf(s), parts = back ? g.backParts : g.bevelParts, edge = back ? g.backEdge : g.bevelEdge;
        const on = !!(sel && sel.id === s.id && (sel.kind === 'bsec' || sel.of === 'bsec')), own = s.join === 'own' || !main, drawn = s.join === 'own' && !!s.line, shaping = on && sel.of === 'bsec';
        const part = parts.find((p) => p.id === s.id && !p.twin), src = part || edge, held = !drawn && s.on !== false && src && src.held.includes(s.id);
        const nodes = drawn ? s.line.nodes : null, j = shaping && sel.kind === 'node' && nodes && sel.i > 0 && sel.i < nodes.length - 1 ? sel.i : -1;
        const reshape = () => { if (!drawn) { if (!part) return; setOne(s.id, { join: 'own', line: sectionLine(part) }); } setSel({ kind: 'outline', of: 'bsec', id: s.id }); };
        const size = (text) => <Basis kind="assumed" text={text} />;
        return (
          <div className={'card' + (on ? ' sel' : '')} key={s.id} data-card="bsec">
            <div className="head" onClick={() => setSel(on ? null : { kind: 'bsec', id: s.id })}>
              <span className="t">{s.name}</span><span className="s">{back ? 'back, ' : ''}{fmtWithUnit(s.drop, u)} deep</span>
              <button className="x" aria-label={`Remove ${s.name.toLowerCase()}`} onClick={(e) => { e.stopPropagation(); setAll((all) => all.filter((q) => q.id !== s.id)); if (on) setSel(null); }}>×</button>
            </div>
            {on && (
              <TipArea className="body" about="this section">
                <Row label="Name" wide><input id={`bs-n-${s.id}`} type="text" value={s.name} onChange={(e) => setOne(s.id, { name: e.target.value || 'Bevel section' })} /></Row>
                <Row label="Cut into"><Seg label="Cut into" value={back ? 'back' : 'top'} onChange={(v) => { setOne(s.id, { side: v }); setSel({ kind: 'bsec', id: s.id }); }} options={[{ value: 'top', label: 'The top' }, { value: 'back', label: 'The back' }]} /></Row>
                {!drawn && <Row label="Width" htmlFor={`bs-w-${s.id}`} basis={size('Set how far in from the edge this section starts, or drag the diamond on the drawing.')}><Len id={`bs-w-${s.id}`} units={u} value={s.width} min={1} max={200} onChange={(v) => setOne(s.id, { width: v })} /></Row>}
                <Row label="Depth at the body edge" htmlFor={`bs-d-${s.id}`} basis={size('Set how far down this section cuts at the edge of the body.')}><Len id={`bs-d-${s.id}`} units={u} value={s.drop} min={0} max={design.body.thickness - 3} onChange={(v) => setOne(s.id, { drop: v })} /></Row>
                <Row label="How far it is rolled" htmlFor={`bs-r-${s.id}`}><Num id={`bs-r-${s.id}`} value={Math.round((s.roll || 0) * 100)} min={0} max={100} step={5} suffix="%" onChange={(v) => setOne(s.id, { roll: v / 100 })} /></Row>
                {!drawn && <Row label="Each end comes in over" htmlFor={`bs-t-${s.id}`} basis={size('Set a longer distance for a gradual start, a shorter one for a sudden start.')}><Len id={`bs-t-${s.id}`} units={u} value={s.taper} min={0} max={400} onChange={(v) => setOne(s.id, { taper: v })} /></Row>}
                {main && <Row label="Beside the main bevel" wide><Seg label="Beside the main bevel" value={s.join} onChange={(v) => { setOne(s.id, { join: v }); setSel({ kind: 'bsec', id: s.id }); }} options={[{ value: 'blend', label: 'Blends into it' }, { value: 'own', label: 'Separate cut' }]} /></Row>}
                {half && <Row label=""><Check checked={s.both} onChange={(v) => setOne(s.id, { both: v })}>The same on the other side</Check></Row>}
                {own && <div className="addrow">
                  <button className={'btn small' + (shaping ? ' on' : '')} data-k="bsec-reshape" onClick={() => (shaping ? setSel({ kind: 'bsec', id: s.id }) : reshape())}>{shaping ? 'Done with its line' : 'Reshape its line'}</button>
                  {drawn && <button className="btn small" data-k="bsec-numbers" onClick={() => { setOne(s.id, { line: null }); setSel({ kind: 'bsec', id: s.id }); }}>Back to a width</button>}
                </div>}
                {j > 0 && <Row label="This point: depth at the edge" htmlFor={`bs-pd-${s.id}`}><Len id={`bs-pd-${s.id}`} units={u} value={nodes[j].bd !== undefined ? nodes[j].bd : s.drop} min={0} max={design.body.thickness - 3} onChange={(v) => setOne(s.id, { line: { nodes: nodes.map((q, k) => (k === j ? { ...q, bd: v } : q)) } })} /></Row>}
                {held && <p className="note">Held narrower than asked in places, because the body has no room for more there.</p>}
                {part && part.lost && <p className="note" style={{ color: 'var(--torch)' }}>The line you drew folds back on itself, so it cannot be used: the section shown is the even one. Undo, or move its points back into order.</p>}
                {part && part.crosses && <p className="note" style={{ color: 'var(--torch)' }}>The line of this section crosses itself. Make it narrower, or move its points; it cannot be cut as drawn.</p>}
                {main && <Tip><b>Blends into it</b> changes the main bevel along this stretch and back again, with no crease. <b>Separate cut</b> lays its own shape over the bevel: the deeper of the two is what gets cut, and they meet in a crease.</Tip>}
                <Tip>{own ? <>Press <b>Reshape its line</b> to pull this section into any shape, with corners, curves and added points. Pick a point there to give it its own depth.</> : <>Choose <b>Separate cut</b> if you want to draw this section’s line by hand.</>}</Tip>
              </TipArea>
            )}
          </div>
        );
      })}
      {list.some((s) => s.side !== 'back') && design.body.binding.on && !design.body.edgeBevel.on && <p className="note">The binding channel runs through these sections. End your binding where a section begins.</p>}
      {list.length > 0 && <Tip>Carve these by hand, or cut them from the 3D model. The routing templates have dashed slots to scribe a separate cut’s line, or the bevel’s own line, through.</Tip>}
    </Group>
  );
}
