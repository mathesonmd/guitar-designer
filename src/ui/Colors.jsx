// The colors of the 3D picture: a small panel over it (data/colors.js).
import React, { useRef, useState } from 'react';
import { KNOB_SHAPES } from '../data/hardware3d.js';
import { BODY_FINISHES, BODY_SWATCHES, COLORED, METALS, LOOKS_START } from '../data/colors.js';

export default function Colors({ looks, change, edit, begin, commit }) {
  const [open, setOpen] = useState(false), live = useRef(false);
  const put = (patch) => (d) => ({ ...d, looks: { ...(d.looks || LOOKS_START), ...patch } }), set = (patch) => change(put(patch));
  // (the browser's own color window sends a color for every move in it: they make one step to undo)
  const end = () => { if (live.current) { live.current = false; commit(); } };
  const swatches = (key, label, list, more = {}) => (
    <div className="sws" role="group" aria-label={label}>
      {list.map((c) => { const on = looks[key] === c, metal = c === 'metal'; return <button key={c} type="button" className={'sw' + (on ? ' on' : '')} data-k={`color-${key}`} data-c={c} aria-pressed={on} aria-label={metal ? `${label}: metal, like the hardware` : `${label}: ${c}`} title={metal ? 'Metal, like the hardware' : undefined} style={{ background: metal ? `linear-gradient(135deg,#fff,${METALS[looks.metal][1]} 45%,#777)` : c }} onClick={() => set({ ...more, [key]: c })} />; })}
      <label className={'sw own' + (list.includes(looks[key]) ? '' : ' on')} title="Any color" style={list.includes(looks[key]) ? undefined : { background: looks[key] }}>
        <input type="color" aria-label={`${label}: any color`} data-k={`own-${key}`} value={looks[key] === 'metal' ? METALS[looks.metal][1] : looks[key]} onChange={(e) => { if (!live.current) { live.current = true; begin(); } const v = e.target.value; edit(put({ ...more, [key]: v })); }} onBlur={end} />
        {list.includes(looks[key]) && <span aria-hidden="true">+</span>}
      </label>
    </div>
  );
  return (
    <div className="colorbox">
      <button type="button" className={'btn' + (open ? ' on' : '')} data-k="colors" aria-expanded={open} onClick={() => setOpen(!open)}>Colors</button>
      {open && <div className="colors" data-k="color-panel">
        <label className="crow"><span>Body finish</span><select data-k="color-finish" value={looks.finish} onChange={(e) => set({ finish: e.target.value })}>{Object.entries(BODY_FINISHES).map(([k, t]) => <option key={k} value={k}>{t}</option>)}</select></label>
        {looks.finish !== 'natural' && <div className="crow"><span>Body</span>{swatches('body', 'Body', BODY_SWATCHES)}</div>}
        {COLORED.map(([k, label, list]) => <div className="crow" key={k}><span>{label}</span>{swatches(k, label, list)}</div>)}
        <label className="crow"><span>Knob shape</span><select data-k="knob-shape" value={looks.knobShape} onChange={(e) => set({ knobShape: e.target.value })}>{Object.entries(KNOB_SHAPES).map(([k, q]) => <option key={k} value={k}>{q.label}</option>)}</select></label>
        <label className="crow"><span>Metal parts</span><select data-k="color-metal" value={looks.metal} onChange={(e) => set({ metal: e.target.value })}>{Object.entries(METALS).map(([k, [t]]) => <option key={k} value={k}>{t}</option>)}</select></label>
      </div>}
    </div>
  );
}
