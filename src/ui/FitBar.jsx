import React from 'react';
import { fmtWithUnit } from '../core/units.js';

// The line under the drawing: the numbers that tie the neck, the pocket and the bridge together, and
// whether the build checks found anything to fix. It only reports: the checks themselves are in the
// list on the right (model/checks.js), and pressing the status goes to the first thing to fix.
export default function FitBar({ design, g, findings, checking, onGo }) {
  const u = design.units, L = (mm) => fmtWithUnit(mm, u), nk = design.neck, fit = g.fit;
  const fix = findings.filter((f) => f.level === 'warn' || f.level === 'error'), confirm = findings.filter((f) => f.level === 'note').length;
  const items = [
    ['Scale', L(nk.scale)], ['Frets', String(nk.frets)], ['Nut', L(nk.nutWidth)], ['Heel', L(nk.heelWidth)], ['Nut to heel', L(nk.nutToHeel)], ['Pocket depth', L(nk.pocketDepth)],
    fit && ['Fret tops above the body', L(fit.fretTop)],
    fit && ['Saddle tops above the body', L(fit.saddle) + (fit.range ? ` (bridge ${L(fit.range.min)} to ${L(fit.range.max)})` : '')],
  ].filter(Boolean);
  return (
    <div className="fitbar" data-k="fitbar" aria-label="Fit summary">
      <div className="nums">{items.map(([k, v]) => <span key={k}><i>{k}</i> {v}</span>)}</div>
      {checking ? <span className="st wait" data-k="fit-status">Checking…</span>
        : fix.length ? <button type="button" className="st bad" data-k="fit-status" onClick={() => onGo(fix[0])} title={fix[0].title}>{fix.length} to fix: {fix[0].title}</button>
          : <span className="st good" data-k="fit-status">Checks: nothing to fix{confirm ? `, ${confirm} to confirm` : ''}</span>}
    </div>
  );
}
