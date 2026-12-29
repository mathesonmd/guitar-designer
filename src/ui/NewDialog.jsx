// Starting something new: a guitar or a bass, and for a bass its strings and scale, then the body to begin from.
import React, { useMemo, useState } from 'react';
import { Dialog, Len, Num, Row, Seg } from './widgets.jsx';
import { STARTERS } from '../model/design.js';
import { bassOutline, newDesign, cleanStrings } from '../model/bass.js';
import { applyNeckPreset } from '../model/design.js';
import { BASS_SCALES, BASS_FRETS, bassNeckKey, STRINGS_MIN, STRINGS_MAX } from '../data/bass.js';
import { expandOutline, nodesToSvgPath } from '../core/path.js';

export function ShapePicker({ shapes, onPick }) {
  return (
    <div className="starters">
      {Object.entries(shapes).map(([key, s]) => {
        const nodes = expandOutline(s.outline), xs = nodes.map((n) => n.x), ys = nodes.map((n) => n.y);
        const x0 = Math.min(...xs) - 12, x1 = Math.max(...xs) + 12, y0 = Math.min(...ys) - 12, y1 = Math.max(...ys) + 12;
        return (
          <button key={key} className="starter" onClick={() => onPick(key, s)}>
            <svg viewBox={`${x0} ${-y1} ${x1 - x0} ${y1 - y0}`} aria-hidden="true"><g transform="scale(1,-1)"><path d={nodesToSvgPath(nodes, true)} fill="var(--well)" stroke="var(--text)" strokeWidth="2" vectorEffect="non-scaling-stroke" /></g></svg>
            <b>{s.label}</b><span>{s.note}</span>
          </button>
        );
      })}
    </div>
  );
}

export default function NewDialog({ first, units, onMake, onClose }) {
  const [kind, setKind] = useState(''), [strings, setCount] = useState(4), [scale, setScale] = useState(863.6), [own, setOwn] = useState(false), [frets, setFrets] = useState(BASS_FRETS(4));
  const shapes = useMemo(() => {
    if (kind !== 'bass') return STARTERS;
    const neck = applyNeckPreset({}, bassNeckKey(strings, scale, frets));
    return Object.fromEntries(Object.entries(STARTERS).map(([k, s]) => [k, { label: s.label, note: '', outline: bassOutline(k, neck) }]));
  }, [kind, strings, scale, frets]);
  const count = (v) => { const n = cleanStrings(v); setCount(n); setFrets(BASS_FRETS(n)); };
  return (
    <Dialog title="What are you building?" onClose={onClose}>
      {first && <p className="note">This is a beta. Measure your real parts before you cut anything, and use the Beta button at the top to tell us what goes wrong.</p>}
      <div className="kinds" role="group" aria-label="Guitar or bass">
        <button className={`kind ${kind === 'guitar' ? 'on' : ''}`} data-k="new-guitar" aria-pressed={kind === 'guitar'} onClick={() => setKind('guitar')}><b>Guitar</b><span>Six strings</span></button>
        <button className={`kind ${kind === 'bass' ? 'on' : ''}`} data-k="new-bass" aria-pressed={kind === 'bass'} onClick={() => setKind('bass')}><b>Bass</b><span>Any number of strings</span></button>
      </div>
      {kind === 'bass' && <div className="newset">
        <Row label="Strings" htmlFor="new-strings"><Seg label="Strings" value={strings <= 6 && strings >= 4 ? String(strings) : 'more'} onChange={(v) => count(v === 'more' ? 7 : +v)} options={[{ value: '4', label: '4' }, { value: '5', label: '5' }, { value: '6', label: '6' }, { value: 'more', label: 'Other' }]} /></Row>
        {!(strings >= 4 && strings <= 6) && <Row label="How many" htmlFor="new-strings"><Num id="new-strings" value={strings} min={STRINGS_MIN} max={STRINGS_MAX} onChange={count} /></Row>}
        <Row label="Scale length" htmlFor="new-scale"><select id="new-scale" value={own ? 'own' : scale} onChange={(e) => { if (e.target.value === 'own') setOwn(true); else { setOwn(false); setScale(+e.target.value); } }}>
          {BASS_SCALES.map((s) => <option key={s.mm} value={s.mm}>{s.label}</option>)}<option value="own">Another length…</option>
        </select></Row>
        {own && <Row label="Nut to bridge" htmlFor="new-own"><Len id="new-own" units={units} value={scale} min={500} max={1100} onChange={setScale} /></Row>}
        <Row label="Frets" htmlFor="new-frets"><Num id="new-frets" value={frets} min={12} max={30} onChange={(v) => setFrets(Math.round(v))} /></Row>
      </div>}
      {kind && <><p className="note">Pick the body to start from. {first ? 'You can reshape all of it.' : 'This replaces the design on screen. Undo brings it back.'}</p>
        <ShapePicker shapes={shapes} onPick={(shape) => onMake(newDesign({ kind, strings, scale, frets, shape, units }))} /></>}
    </Dialog>
  );
}
