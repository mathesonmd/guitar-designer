import React from 'react';
import { fmtWithUnit } from '../core/units.js';
import { Triangle } from './CheckStrip.jsx';

// The line under the drawing: whether the build checks found anything, and the numbers that tie the
// neck and the bridge together. Both ends open the list beside the drawing (Rail.jsx).
export default function FitBar({ design, g, findings, checking, open, onOpen }) {
  const u = design.units, L = (mm) => fmtWithUnit(mm, u), nk = design.neck, fit = g.fit;
  const fix = findings.filter((f) => f.level === 'warn' || f.level === 'error'), confirm = findings.filter((f) => f.level === 'note').length;
  const items = [
    ['Scale', L(nk.scale)], ['Frets', String(nk.frets)], ['Nut', L(nk.nutWidth)], ['Body', `${L(g.bbox.h)} × ${L(g.bbox.w)}`],
    fit && ['Saddle height', L(fit.saddle)],
  ].filter(Boolean);
  return (
    <div className="fitbar" data-k="fitbar" aria-label="Fit summary">
      <button type="button" className={'st ' + (checking ? 'wait' : fix.length ? 'bad' : 'good')} data-k="fit-status" aria-expanded={open === 'checks'} onClick={() => onOpen('checks')}>
        {fix.length && !checking ? <Triangle level="fix" /> : <span className="dot" aria-hidden="true" />}
        {checking ? 'Checking…' : fix.length ? `${fix.length} to fix: ${fix[0].title}` : `Nothing to fix${confirm ? `, ${confirm} to confirm` : ''}`}
      </button>
      <button type="button" className="nums" aria-label="Measurements" aria-expanded={open === 'measure'} onClick={() => onOpen('measure')}>{items.map(([k, v]) => <span key={k}><i>{k}</i> {v}</span>)}</button>
    </div>
  );
}
