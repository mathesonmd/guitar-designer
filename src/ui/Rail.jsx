import React, { useState } from 'react';
import { Check, Seg } from './widgets.jsx';
import { fmtWithUnit, fmtLen, unitLabel } from '../core/units.js';

// The build checks and the measurements, opened from the status line under the drawing. A problem says
// what is wrong straight away; the rest are one line each until they are opened.
export default function Rail({ design, g, solid, findings, onGo, onVerify, checking, view, setView, onClose }) {
  const u = design.units, [open, setOpen] = useState({});
  const bad = (f) => f.level === 'warn' || f.level === 'error';
  const groups = [['To fix', findings.filter(bad)], ['To confirm on your parts', findings.filter((f) => f.level === 'note')], ['Good', findings.filter((f) => f.level === 'ok')]];
  const last = g.frets[g.frets.length - 1];
  const edge = last ? (g.board && g.board.usable ? g.board.half(last.y) : last.half) - Math.max(Math.abs(g.stringXAt(0, last.y)), Math.abs(g.stringXAt(g.strings.length - 1, last.y))) : null;
  const fret = (j) => (j ? `fret ${j.fret.toFixed(1)}` : 'not on body');
  return (
    <aside className="rail" aria-label="Checks and measurements">
      <div className="railhead">
        <Seg label="Checks or measurements" value={view} onChange={setView} options={[{ value: 'checks', label: 'Build checks' }, { value: 'measure', label: 'Measurements' }]} />
        <button type="button" className="btn icon" data-k="shrink" aria-label="Shrink to a thin bar" title="Shrink to a thin bar" onClick={onClose}><svg viewBox="0 0 16 16" aria-hidden="true"><path d="M4 3.5 8.5 8 4 12.5M12 3v10" /></svg></button>
      </div>
      {view === 'checks' ? (
        <div className={'railbody' + (checking ? ' wait' : '')} aria-live="polite">
          {groups.map(([title, list]) => list.length > 0 && (
            <div className="fgroup" key={title}>
              <h3>{title}<span>{list.length}</span></h3>
              {list.map((f) => {
                const shown = open[f.title] !== undefined ? open[f.title] : bad(f);
                return (
                  <div className={'find ' + (f.level === 'error' ? 'warn' : f.level)} key={f.title}>
                    <span className="dot" aria-hidden="true" />
                    <div className="tx">
                      <button type="button" className="go" aria-expanded={shown} onClick={() => { setOpen({ ...open, [f.title]: !shown }); if (!shown || bad(f)) onGo(f); }}><span className="ti">{f.title}</span></button>
                      <div className="de" hidden={!shown}>{f.detail}</div>
                      {f.verify && <Check checked={false} onChange={() => onVerify(f.verify)}>I measured it and it matches</Check>}
                    </div>
                  </div>
                );
              })}
            </div>
          ))}
        </div>
      ) : (
        <div className="railbody">
          <dl className="kv">
            <dt>Body length</dt><dd>{fmtWithUnit(g.bbox.h, u)}</dd>
            <dt>Body width</dt><dd>{fmtWithUnit(g.bbox.w, u)}</dd>
            {solid && <>
              <dt>Body weight (estimate)</dt><dd>{(solid.mass * 2.20462).toFixed(2)} lb</dd>
              <dt>Body balance point</dt><dd>{fmtLen(solid.center.y, u)} {unitLabel(u)} above scale line</dd>
            </>}
            <dt>Heel width</dt><dd>{fmtWithUnit(design.neck.heelWidth, u)}</dd>
            <dt>Nut to end of heel</dt><dd>{fmtWithUnit(design.neck.nutToHeel, u)}</dd>
            <dt>Pocket depth</dt><dd>{fmtWithUnit(design.neck.pocketDepth, u)}</dd>
            <dt>Pocket end to scale line</dt><dd>{fmtWithUnit(g.heelY, u)}</dd>
            <dt>Body meets neck, treble</dt><dd>{fret(g.join.treble)}</dd>
            <dt>Body meets neck, bass</dt><dd>{fret(g.join.bass)}</dd>
            <dt>Strings at the saddles</dt><dd>{fmtWithUnit(g.saddleSpread, u)}</dd>
            {edge !== null && <><dt>String to board edge, last fret</dt><dd>{fmtWithUnit(edge, u)}</dd></>}
            {g.fit && <><dt>Fret tops above the body</dt><dd>{fmtWithUnit(g.fit.fretTop, u)}</dd>
              <dt>Saddle tops above the body</dt><dd>{fmtWithUnit(g.fit.saddle, u)}</dd></>}
            {g.fit && g.fit.range && <><dt>Bridge adjusts from</dt><dd>{fmtWithUnit(g.fit.range.min, u)} to {fmtWithUnit(g.fit.range.max, u)}</dd></>}
          </dl>
          <p className="note">Weight and balance are for the body alone, not the whole guitar: its volume times the wood’s average density.</p>
        </div>
      )}
    </aside>
  );
}
