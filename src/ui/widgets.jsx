import React, { useState, useRef, useEffect, useLayoutEffect } from 'react';
import { fmtLen, parseLen, unitLabel, fractionLabel, MM_PER_IN } from '../core/units.js';

// Length field. Stores millimeters; shows and accepts the chosen unit, including fractions (2-3/16).
// `digits` shows more decimals than usual, without trailing zeros.
export function Len({ value, onChange, units, min = -1e6, max = 1e6, id, disabled, title, digits }) {
  const show = (v) => (digits ? String(+fmtLen(v, units, digits)) : fmtLen(v, units));
  const [text, setTextState] = useState(null); // null = not editing
  const live = useRef(null);                   // the same text, readable at once (Enter commits, then blur fires)
  const setText = (t) => { live.current = t; setTextState(t); };
  const typed = useRef(false);                 // a box that was only clicked into, not typed in, changes nothing when left
  const [bad, setBad] = useState(false);
  const shown = text !== null ? text : show(value);
  const commit = () => {
    const t = live.current;
    if (t === null) return;
    setText(null);
    if (!typed.current) return;
    typed.current = false;
    const v = parseLen(t, units);
    if (Number.isNaN(v)) { setBad(true); setTimeout(() => setBad(false), 700); return; }
    const c = Math.max(min, Math.min(max, v));
    // Typing back the number already shown is not a change (the stored value can be finer than the display).
    if (show(c) !== show(value)) onChange(c);
  };
  const nudge = (dir, big) => {
    const step = units !== 'in' ? (big ? 1 : 0.1) : (big ? MM_PER_IN / 16 : MM_PER_IN / 64);
    onChange(Math.max(min, Math.min(max, value + dir * step)));
  };
  const frac = units === 'in' ? fractionLabel(value / MM_PER_IN) : null;
  return (
    <span className="len" title={title || (frac && frac.includes('/') ? `${frac} in` : undefined)}>
      <input id={id} type="text" inputMode="decimal" className={bad ? 'bad' : ''} disabled={disabled} value={shown}
        onFocus={(e) => { typed.current = false; setText(show(value)); requestAnimationFrame(() => e.target.select()); }}
        onChange={(e) => { typed.current = true; setText(e.target.value); }} onBlur={commit}
        onKeyDown={(e) => {
          if (e.key === 'Enter') { commit(); e.target.blur(); }
          else if (e.key === 'Escape') { setText(null); e.target.blur(); }
          else if (e.key === 'ArrowUp' || e.key === 'ArrowDown') { e.preventDefault(); setText(null); nudge(e.key === 'ArrowUp' ? 1 : -1, e.shiftKey); }
        }} />
      <span className="unit">{unitLabel(units)}</span>
    </span>
  );
}

// Plain number field (angles, counts).
export function Num({ value, onChange, min = -1e9, max = 1e9, step = 1, id, suffix, digits = 0 }) {
  const [text, setTextState] = useState(null);
  const live = useRef(null);
  const setText = (t) => { live.current = t; setTextState(t); };
  const typed = useRef(false);                 // a box that was only clicked into, not typed in, changes nothing when left
  const commit = () => {
    const t = live.current;
    if (t === null) return;
    setText(null);
    if (!typed.current) return;
    typed.current = false;
    const v = parseFloat(t);
    if (!Number.isFinite(v)) return;
    const c = Math.max(min, Math.min(max, v));
    if (c.toFixed(digits) !== value.toFixed(digits)) onChange(c);
  };
  return (
    <span className="len num">
      <input id={id} type="text" inputMode="decimal" value={text !== null ? text : value.toFixed(digits)}
        onFocus={(e) => { typed.current = false; setText(value.toFixed(digits)); requestAnimationFrame(() => e.target.select()); }}
        onChange={(e) => { typed.current = true; setText(e.target.value); }} onBlur={commit}
        onKeyDown={(e) => {
          if (e.key === 'Enter') { commit(); e.target.blur(); }
          else if (e.key === 'Escape') { setText(null); e.target.blur(); }
          else if (e.key === 'ArrowUp' || e.key === 'ArrowDown') { e.preventDefault(); setText(null); onChange(Math.max(min, Math.min(max, value + (e.key === 'ArrowUp' ? step : -step)))); }
        }} />
      <span className="unit">{suffix || ''}</span>
    </span>
  );
}

export function Seg({ value, onChange, options, wide, label }) {
  return (
    <div className={'seg' + (wide ? ' wide' : '')} role="group" aria-label={label}>
      {options.map((o) => (
        <button key={o.value} type="button" className={o.value === value ? 'on' : ''} aria-pressed={o.value === value} onClick={() => onChange(o.value)}>{o.label}</button>
      ))}
    </div>
  );
}

export function Check({ checked, onChange, children, id }) {
  return <label className="check"><input id={id} type="checkbox" checked={!!checked} onChange={(e) => onChange(e.target.checked)} />{children}</label>;
}

// How faded something is: 0% as it is, higher is fainter. `value` is how solid it is drawn (1 is solid). The picture follows
// while the slider moves (`onLive`), and it is kept on letting go (`onDone`).
export function Fade({ id, label = 'Fade', value, onLive, onDone }) {
  const f = Math.round((1 - value) * 100);
  return <label className="fade" htmlFor={id}><span>{label}</span><input id={id} data-k="fade" type="range" min="0" max="95" step="5" value={f} aria-valuetext={`${f}%`} onChange={(e) => onLive((100 - e.target.value) / 100)} onPointerUp={onDone} onKeyUp={onDone} onBlur={onDone} /><b>{f}%</b></label>;
}

export function Row({ label, htmlFor, children, wide, basis }) {
  return (
    <div className={'row' + (wide ? ' wide' : '') + (label ? '' : ' solo')}>
      {label && <label htmlFor={htmlFor}><span>{label}</span>{basis}</label>}
      <div className="ctl">{children}</div>
    </div>
  );
}

const memory = {
  get(k, d) { try { const v = localStorage.getItem(k); return v === null ? d : JSON.parse(v); } catch (e) { return d; } },
  set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) { /* storage unavailable */ } },
};
export { memory };

// Places a bubble beside the thing it explains and opens it on hover, focus or tap. It stays open while
// the pointer is on the bubble itself, so a long one can be scrolled and a link in it pressed.
export function usePop(w) {
  const ref = useRef(null), timer = useRef(0);
  const [pos, setPos] = useState(null);
  const show = () => {
    clearTimeout(timer.current);
    const r = ref.current.getBoundingClientRect(), panel = ref.current.closest('.panel'), side = panel ? panel.getBoundingClientRect().right + 8 : Infinity;
    // beside the settings, over the drawing, where there is room: the boxes it explains stay in view
    if (side + w < window.innerWidth - 12) { const top = Math.max(12, Math.min(r.top - 10, window.innerHeight - 280)); setPos({ left: side, top, maxHeight: window.innerHeight - top - 12 }); return; }
    const x = Math.max(12, Math.min(window.innerWidth - w - 12, r.left - 20));
    const below = window.innerHeight - r.bottom > Math.min(320, window.innerHeight / 2);
    setPos(below ? { left: x, top: r.bottom + 6, maxHeight: window.innerHeight - r.bottom - 18 } : { left: x, bottom: window.innerHeight - r.top + 6, maxHeight: r.top - 18 });
  };
  const hide = () => { clearTimeout(timer.current); timer.current = setTimeout(() => setPos(null), 260); };
  useEffect(() => () => clearTimeout(timer.current), []);
  return { ref, pos, open: !!pos, on: { onMouseEnter: show, onMouseLeave: hide, onFocus: show, onBlur: hide, onKeyDown: (e) => { if (e.key === 'Escape') setPos(null); } } };
}

// The small round mark beside a number: a short instruction for setting it. An amber "!" is a starting value to measure or
// decide for yourself, a gray "i" any other. With nothing useful to say there is no mark. Never a source here: those are in
// "Where the numbers come from" (the owner's request, 24 December 2026).
export function Basis({ kind, text }) {
  const { ref, pos, on } = usePop(300);
  if (!text) return null;
  return (
    <i ref={ref} className={'basis ' + (kind || '')} tabIndex={0} role="button" aria-label={text} {...on} onClick={(e) => e.preventDefault()}>
      {kind === 'assumed' ? '!' : 'i'}
      {pos && <span className="pop" style={pos} role="tooltip">{text}</span>}
    </i>
  );
}

export function Dialog({ title, onClose, children, wide, foot }) {
  const ref = useRef(null);
  useEffect(() => {
    const onKey = (e) => { if (e.key === 'Escape') onClose(); };
    window.addEventListener('keydown', onKey);
    if (ref.current) ref.current.focus();
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);
  return (
    <div className="scrim" onMouseDown={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <div className="dialog" role="dialog" aria-modal="true" aria-label={title} tabIndex={-1} ref={ref} style={wide ? { maxWidth: 980 } : null}>
        <header><h2>{title}</h2><button className="btn small" onClick={onClose}>Close</button></header>
        <div className="content">{children}</div>
        {foot && <footer>{foot}</footer>}
      </div>
    </div>
  );
}

export function Menu({ label, children, primary, plus, title, keep }) {
  const [open, setOpen] = useState(false);
  const ref = useRef(null);
  useEffect(() => {
    if (!open) return undefined;
    const off = (e) => { if (ref.current && !ref.current.contains(e.target)) setOpen(false); };
    window.addEventListener('pointerdown', off);
    return () => window.removeEventListener('pointerdown', off);
  }, [open]);
  return (
    <div className="menuwrap" ref={ref}>
      <button type="button" className={'btn' + (primary ? ' primary' : '') + (plus ? ' small add' : '')} title={title} aria-haspopup="menu" aria-expanded={open} onClick={() => setOpen((o) => !o)}>{label}{plus ? <svg viewBox="0 0 12 12" aria-hidden="true"><path d="M6 2v8M2 6h8" /></svg> : <svg viewBox="0 0 12 12" aria-hidden="true"><path d="M3 4.5 6 7.5l3-3" /></svg>}</button>
      {open && <div className="menu" role="menu" onClick={() => { if (!keep) setOpen(false); }}>{children}</div>}
    </div>
  );
}

export function useSize(ref) {
  const [size, setSize] = useState({ w: 0, h: 0 });
  useLayoutEffect(() => {
    if (!ref.current) return undefined;
    const el = ref.current;
    const upd = () => setSize({ w: el.clientWidth, h: el.clientHeight });
    upd();
    const ro = new ResizeObserver(upd);
    ro.observe(el);
    return () => ro.disconnect();
  }, [ref]);
  return size;
}
