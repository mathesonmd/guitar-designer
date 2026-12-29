// The words on the templates, one template at a time: every line the app engraves can be typed over or left empty, and
// lines of the builder's own added. The logo is not in the list: it stays on every template.
import React, { useEffect, useRef, useState } from 'react';
import { setWords, TEXT_SIZE } from '../model/sheettext.js';
import { Len, Num } from './widgets.jsx';

// A line that is put on the template when Enter is pressed or the box is left, not at every key: the sheets take a moment.
function Line({ value, was, onDone, label, area, focus }) {
  const [v, setV] = useState(value), ref = useRef(null);
  useEffect(() => { setV(value); }, [value]);
  useEffect(() => { if (focus && ref.current) { ref.current.focus(); ref.current.select(); ref.current.scrollIntoView({ block: 'center' }); } }, [focus]);
  const done = () => { if (v !== value) onDone(v); }, T = area ? 'textarea' : 'input';
  return <T ref={ref} aria-label={label} value={v} rows={area ? 2 : undefined} placeholder={was ? `Left off: ${was}` : ''} maxLength={area ? 400 : 200} onChange={(e) => setV(e.target.value)} onBlur={done}
    onKeyDown={(e) => { if (e.key === 'Enter' && !(area && e.shiftKey)) { e.preventDefault(); e.currentTarget.blur(); } if (e.key === 'Escape') setV(value); }} />;
}

export function WordsPanel({ sheets, at, design, pick, setOpen, change, setText, addText }) {
  const put = (key, words) => change((d) => ({ ...d, tooling: setWords(d.tooling, at.id, key, words) }));
  const own = design.tooling.text.added.filter((t) => t.sheet === at.id), changed = Object.keys(design.tooling.text.edits[at.id] || {}).length;
  const drop = (id) => change((d) => ({ ...d, tooling: { ...d.tooling, text: { ...d.tooling.text, added: d.tooling.text.added.filter((t) => t.id !== id) } } }));
  return (
    <aside className="wordspanel" aria-label="Words on the templates" data-k="words-panel">
      <div className="whead"><b>Words on the templates</b><button className="btn small" aria-label="Close the words" onClick={() => setOpen(null)}>✕</button></div>
      <select aria-label="Which template" value={at.id} onChange={(e) => setOpen({ sheet: e.target.value, pick: null })}>{sheets.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}</select>
      <div className="wlist">
        <h4>Your own text</h4>
        {own.map((t) => <div key={t.id} className={'word' + (pick === t.id ? ' on' : '')} data-k="own-line">
          <Line area label="Your text" value={t.text} focus={pick === t.id} onDone={(v) => (v.trim() ? setText(t.id, { text: v }) : drop(t.id))} />
          <div className="wrow"><label>Height <Len units={design.units} value={t.size} min={TEXT_SIZE.min} max={TEXT_SIZE.max} title="Height of the letters" onChange={(v) => setText(t.id, { size: v })} /></label>
            <label>Turned <Num value={t.angle} min={-180} max={180} step={15} suffix="°" onChange={(v) => setText(t.id, { angle: v })} /></label>
            <button className="btn small" onClick={() => drop(t.id)}>Remove</button></div>
        </div>)}
        <button className="btn small" data-k="add-text" onClick={() => addText(at.id)}>Add text</button>
        {own.length > 0 && <p className="note">Drag it on the template to place it. Shift and Enter starts a new line.</p>}
        <h4>Labels</h4>
        {at.words.map((w) => <div key={w.id} className={'word' + (pick === w.id ? ' on' : '')} data-k="label-lines">
          {w.lines.map((l, i) => <div className="wline" key={l.key}><Line label={`${w.id}, line ${i + 1}`} value={l.text} was={l.was} focus={pick === w.id && i === 0} onDone={(v) => put(l.key, v)} />
            {l.text !== l.was && <button className="btn small" title={`Put back: ${l.was}`} aria-label={`Put back: ${l.was}`} onClick={() => put(l.key, null)}>↺</button>}</div>)}
        </div>)}
        <p className="note">Leave a line empty to take it off. If you type over a depth or size and it later changes in the design, the new number shows again.</p>
        {changed > 0 && <button className="btn small" data-k="words-back" onClick={() => change((d) => { const edits = { ...d.tooling.text.edits }; delete edits[at.id]; return { ...d, tooling: { ...d.tooling, text: { ...d.tooling.text, edits } } }; })}>Put all these words back</button>}
      </div>
    </aside>
  );
}
