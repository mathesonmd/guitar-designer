// The quick start: a few questions in the order a guitar is decided, with the guitar they make beside them.
// Everything is answered from the start with what usually goes with the body picked, so Start works at any point.
import React, { useMemo, useState } from 'react';
import { Check, Dialog, Len, Num, Seg } from './widgets.jsx';
import QuickPreview from './QuickPreview.jsx';
import { STARTERS, applyNeckPreset } from '../model/design.js';
import { bassOutline } from '../model/bass.js';
import { answersFor, bridgesFor, quickDesign } from '../model/quickstart.js';
import { BASS_SCALES, bassNeckKey, STRINGS_MIN, STRINGS_MAX } from '../data/bass.js';
import { GUITAR_SCALES, GUITAR_FRETS, GUITAR_STRINGS_MIN, GUITAR_STRINGS_MAX } from '../data/necks.js';
import { BRIDGES } from '../data/bridges.js';
import { PICKUPS, pickupFamilies } from '../data/pickups.js';
import { guitarPickupSets, bassPickupSets, HEADS, tunerChoices, ROUTS, SWITCHES, POTS_MAX, FRONT_ROUT_STRINGS } from '../data/quickstart.js';
import { expandOutline, nodesToSvgPath } from '../core/path.js';

export function ShapePicker({ shapes, onPick, value }) {
  return (
    <div className="starters">
      {Object.entries(shapes).map(([key, s]) => {
        const nodes = expandOutline(s.outline), xs = nodes.map((n) => n.x), ys = nodes.map((n) => n.y);
        const x0 = Math.min(...xs) - 12, x1 = Math.max(...xs) + 12, y0 = Math.min(...ys) - 12, y1 = Math.max(...ys) + 12;
        return (
          <button key={key} className={`starter ${value === key ? 'on' : ''}`} aria-pressed={value === undefined ? undefined : value === key} onClick={() => onPick(key, s)}>
            <svg viewBox={`${x0} ${-y1} ${x1 - x0} ${y1 - y0}`} aria-hidden="true"><g transform="scale(1,-1)"><path d={nodesToSvgPath(nodes, true)} fill="var(--well)" stroke="var(--text)" strokeWidth="2" vectorEffect="non-scaling-stroke" /></g></svg>
            <b>{s.label}</b>{s.note && <span>{s.note}</span>}
          </button>
        );
      })}
    </div>
  );
}


const Part = ({ title, children }) => <section className="qpart"><h3>{title}</h3>{children}</section>;
const Ask = ({ label, htmlFor, children }) => <div className="qask">{htmlFor ? <label htmlFor={htmlFor}>{label}</label> : <span>{label}</span>}<div>{children}</div></div>;
const same = (a, b) => a.every((v, i) => v === b[i]);

export default function NewDialog({ first, units, onMake, onClose }) {
  const [own, setOwn] = useState({ kind: 'guitar' }), [typed, setTyped] = useState(false), [each, setEach] = useState(false);
  const a = useMemo(() => answersFor(own), [own]), bass = a.kind === 'bass';
  const design = useMemo(() => quickDesign(own, units), [own, units]);
  const set = (patch) => setOwn((o) => ({ ...o, ...patch }));
  const neckKey = bass ? bassNeckKey(a.strings, a.scale, a.frets) : '', usual = bass ? [4, 5, 6] : [6, 7, 8];
  const strings = (n) => set({ strings: n, pickups: undefined, bridge: undefined, ...(bass ? { frets: undefined } : {}) }), odd = !usual.includes(a.strings);
  const shapes = useMemo(() => {
    const neck = neckKey ? applyNeckPreset({}, neckKey) : null;
    return Object.fromEntries(Object.entries(STARTERS).map(([k, s]) => [k, { label: s.label, note: '', outline: neck ? bassOutline(k, neck) : s.outline }]));
  }, [neckKey]);
  const scales = bass ? BASS_SCALES : GUITAR_SCALES, sets = bass ? bassPickupSets(a.strings) : guitarPickupSets(a.strings);
  const setKey = Object.keys(sets).find((k) => same(sets[k].set, a.pickups)) || '', ownPickups = each || !setKey;
  const front = a.strings <= FRONT_ROUT_STRINGS[a.kind], counts = Array.from({ length: POTS_MAX[a.rout] + (a.rout === 'plate' ? 0 : 1) }, (_, i) => i + (a.rout === 'plate' ? 1 : 0));
  const noRoom = bridgesFor(a).flatMap(([, l]) => l).some((q) => !q.ok);
  const families = pickupFamilies(a.kind, a.strings).map(([name, keys]) => [name, keys.filter((k) => k !== 'custom')]).filter(([, keys]) => keys.length);
  return (
    <Dialog title="Quick start" onClose={onClose} wide foot={<>
      <p>{first ? 'You can change all of this later.' : 'This replaces the design on screen. Undo brings it back.'}</p>
      <button className="btn primary" data-k="quick-start" onClick={() => onMake(design)}>Start designing</button></>}>
      {first && <p className="note">This is a beta. Measure your real parts before you cut anything, and use the Beta button at the top to tell us what goes wrong.</p>}
      <div className="quick">
        <div className="qasks">
          <div className="kinds" role="group" aria-label="Guitar or bass">
            <button className={`kind ${!bass ? 'on' : ''}`} data-k="new-guitar" aria-pressed={!bass} onClick={() => { if (bass) { setOwn({ kind: 'guitar', shape: own.shape }); setTyped(false); setEach(false); } }}><b>Guitar</b></button>
            <button className={`kind ${bass ? 'on' : ''}`} data-k="new-bass" aria-pressed={bass} onClick={() => { if (!bass) { setOwn({ kind: 'bass', shape: own.shape }); setTyped(false); setEach(false); } }}><b>Bass</b></button>
          </div>
          <Ask label="Strings"><Seg label="Strings" value={odd ? 'more' : String(a.strings)} onChange={(v) => strings(v === 'more' ? (bass ? 7 : 9) : +v)} options={[...usual.map((n) => ({ value: String(n), label: String(n) })), { value: 'more', label: 'Other' }]} />
            {odd && <Num id="new-strings" value={a.strings} min={bass ? STRINGS_MIN : GUITAR_STRINGS_MIN} max={bass ? STRINGS_MAX : GUITAR_STRINGS_MAX} onChange={strings} />}</Ask>
          <Part title="Body">
            <p className="note">Pick the closest body. The rest fills in with what usually goes with it, so change only what you want different.</p>
            <ShapePicker shapes={shapes} value={a.shape} onPick={(shape) => set({ shape })} />
            <Ask label="Comfort cuts"><Check id="qs-arm" checked={a.arm} onChange={(arm) => set({ arm })}>Arm bevel</Check><Check id="qs-belly" checked={a.belly} onChange={(belly) => set({ belly })}>Belly cut</Check></Ask>
          </Part>
          <Part title="Neck and headstock">
            <Ask label="Scale length" htmlFor="new-scale"><select id="new-scale" value={typed ? 'own' : a.scale} onChange={(e) => { if (e.target.value === 'own') setTyped(true); else { setTyped(false); set({ scale: +e.target.value }); } }}>
              {scales.map((s) => <option key={s.mm} value={s.mm}>{s.label}</option>)}<option value="own">Another length…</option></select>
              {typed && <Len id="new-own" units={units} value={a.scale} min={bass ? 500 : 560} max={bass ? 1100 : 760} onChange={(scale) => set({ scale })} />}</Ask>
            <Ask label="Frets" htmlFor={bass ? 'new-frets' : undefined}>{bass ? <Num id="new-frets" value={a.frets} min={12} max={30} onChange={(v) => set({ frets: Math.round(v) })} /> : <Seg label="Frets" value={String(a.frets)} onChange={(v) => set({ frets: +v })} options={GUITAR_FRETS.map((n) => ({ value: String(n), label: String(n) }))} />}</Ask>
            <Ask label="Headstock"><Seg label="Headstock" value={a.head} onChange={(head) => set({ head, bridge: undefined })} options={HEADS} /></Ask>
            {a.head === 'none' ? <Ask label="Body"><Check id="qs-short" checked={a.short} onChange={(short) => set({ short })}>End the body at the bridge, for your fingers on its tuning knobs</Check></Ask> : <Ask label="Tuners"><Seg label="Tuners" value={a.tuners} onChange={(tuners) => set({ tuners })} options={tunerChoices(a.strings)} /></Ask>}
          </Part>
          <Part title="Pickups and bridge">
            <Ask label="Pickups" htmlFor="qs-pickups"><select id="qs-pickups" value={ownPickups ? 'each' : setKey} onChange={(e) => { if (e.target.value === 'each') setEach(true); else { setEach(false); set({ pickups: sets[e.target.value].set }); } }}>
              {Object.entries(sets).map(([k, q]) => <option key={k} value={k}>{q.label}</option>)}{(bass ? a.strings <= 7 : a.strings <= 8) && <option value="each">Choose each one…</option>}</select></Ask>
            {ownPickups && ['Neck', 'Middle', 'Bridge'].map((name, i) => <Ask key={name} label={`${name} pickup`} htmlFor={`qs-pu${i}`}><select id={`qs-pu${i}`} value={a.pickups[i] || ''} onChange={(e) => set({ pickups: a.pickups.map((v, j) => (j === i ? e.target.value || null : v)) })}>
              <option value="">None</option>{families.map(([fam, keys]) => <optgroup key={fam} label={fam}>{keys.map((k) => <option key={k} value={k}>{PICKUPS[k].label}</option>)}</optgroup>)}</select></Ask>)}
            <Ask label="Bridge" htmlFor="qs-bridge"><select id="qs-bridge" value={a.bridge} onChange={(e) => set({ bridge: e.target.value })}>
              {bridgesFor(a).map(([fam, keys]) => <optgroup key={fam} label={fam}>{keys.map((q) => <option key={q.key} value={q.key} disabled={!q.ok}>{BRIDGES[q.key].label}</option>)}</optgroup>)}<option value="none">No bridge yet</option></select></Ask>
            {noRoom && <p className="note">Grayed out bridges need a longer body or more room around them. Shape the body first, then pick one in the Bridge stage.</p>}
          </Part>
          <Part title="Controls">
            <Ask label="Routed"><div className="qpick" role="radiogroup" aria-label="Where the controls are routed from">{ROUTS.map((r) => <label key={r.value} className={!front && r.value !== 'back' ? 'off' : ''}><input type="radio" name="qs-rout" value={r.value} checked={a.rout === r.value} disabled={!front && r.value !== 'back'} onChange={() => set({ rout: r.value, guard: undefined })} /><span><b>{r.label}</b><small>{r.note}</small></span></label>)}</div></Ask>
            {!front && <p className="note">With this many strings there is only room for controls from the back.</p>}
            <Ask label="Pots"><Seg label="Pots" value={String(a.pots)} onChange={(v) => set({ pots: +v })} options={counts.map((n) => ({ value: String(n), label: String(n) }))} /></Ask>
            <Ask label="Pickup switch"><Seg label="Pickup switch" value={a.sw} onChange={(sw) => set({ sw })} options={SWITCHES} /></Ask>
            {front && a.rout !== 'guard' && !(a.short && a.rout === 'plate') && <Ask label="Pickguard"><Check id="qs-guard" checked={a.guard} onChange={(guard) => set({ guard })}>Add a pickguard</Check></Ask>}
          </Part>
        </div>
        <div className="qside"><QuickPreview design={design} label={`The ${a.kind} these answers make`} /></div>
      </div>
    </Dialog>
  );
}
