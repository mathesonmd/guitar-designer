import { BetaButton } from './Beta.jsx';
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { LOGO } from '../assets/logo.js';
import { computeDesign, DEFAULTS } from '../fretboard/engine.js';
import { cleanBoard, patchBoard, toUnits, whyNotOnGuitar, buildFile } from '../fretboard/board.js';
import { Seg, Menu, memory } from './widgets.jsx';
import { readText, saveFile } from './files.js';
import ModeSwitch from './ModeSwitch.jsx';
import BoardPanel from './BoardPanel.jsx';
import BoardView from './BoardView.jsx';
import BoardFilesDialog from './BoardFilesDialog.jsx';

export const BOARD_KEY = 'bcs.gd.boardonly';

// A fretboard on its own, with no guitar around it: what the standalone Fretboard Designer does. `keep` holds
// the fretboard and its undo steps while the guitar is on screen.
export default function BoardApp({ keep, setMode, onUse }) {
  const [p, setP] = useState(() => keep.p || cleanBoard(memory.get(BOARD_KEY, null)) || { ...DEFAULTS });
  const past = useRef(keep.past || []), future = useRef(keep.future || []), now = useRef(p), fileRef = useRef(null);
  const [files, setFiles] = useState(false), [toastMsg, setToast] = useState('');
  now.current = p;
  const toast = (m) => { setToast(m); clearTimeout(toast.t); toast.t = setTimeout(() => setToast(''), 6000); };
  const go = useCallback((n) => { now.current = n; setP(n); }, []);
  const change = useCallback((n) => { past.current.push(now.current); if (past.current.length > 120) past.current.shift(); future.current = []; go(n); }, [go]);
  const set = useCallback((patch) => change(patchBoard(now.current, patch)), [change]);
  // (as on the guitar, undo leaves the unit alone)
  const step = useCallback((from, to) => { if (!from.current.length) return; to.current.push(now.current); go(toUnits(from.current.pop(), now.current.units)); }, [go]);
  useEffect(() => {
    const key = (e) => {
      if (!(e.ctrlKey || e.metaKey) || e.target.tagName === 'INPUT') return;
      const k = e.key.toLowerCase();
      if (k === 'z') { e.preventDefault(); if (e.shiftKey) step(future, past); else step(past, future); } else if (k === 'y') { e.preventDefault(); step(future, past); }
    };
    window.addEventListener('keydown', key);
    return () => window.removeEventListener('keydown', key);
  }, [step]);
  useEffect(() => { Object.assign(keep, { p, past: past.current, future: future.current }); memory.set(BOARD_KEY, p); }, [p, keep]);

  const d = useMemo(() => computeDesign(p), [p]);
  const open = async (file) => {
    try {
      const j = JSON.parse(await readText(file)), q = j && cleanBoard({ ...j.params, units: j.units || (j.params || {}).units });
      if (!q || !String(j.schema).startsWith('blackchapel.fretboard')) { toast(j && String(j.schema).startsWith('blackchapel.guitar') ? 'That is a whole guitar. Switch to Guitar at the top, then open it there.' : 'That is not a fretboard file.'); return; }
      change(q); toast(`Opened ${file.name}.`);
    } catch (e) { toast('That file could not be read.'); }
  };
  const use = () => { const why = whyNotOnGuitar(p); if (why) toast(`This fretboard cannot go on a guitar here yet. ${why}`); else onUse(p); };
  return (
    <div className="app">
      <header className="top">
        <a className="logolink" href="https://blackchapelstudios.com" target="_blank" rel="noopener"><img className="logo" src={LOGO} alt="Black Chapel Studios" /></a>
        <BetaButton place="Fretboard only" />
        <ModeSwitch mode="fretboard" setMode={setMode} />
        <Menu label="File">
          <button role="menuitem" onClick={() => change(toUnits(DEFAULTS, now.current.units))}>New fretboard</button>
          <button role="menuitem" onClick={() => fileRef.current.click()}>Open a fretboard file…</button>
          <button role="menuitem" onClick={async () => toast((await saveFile('blackchapel-fretboard.json', buildFile(p))).message)}>Save this fretboard<small>To open again, here or in Vectric</small></button>
        </Menu>
        <div className="pair">
          <button className="btn icon" onClick={() => step(past, future)} disabled={!past.current.length} aria-label="Undo" title="Undo (Ctrl+Z)"><svg viewBox="0 0 16 16" aria-hidden="true"><path d="M6 3 2.5 6.5 6 10M3 6.5h6.5a3.5 3.5 0 0 1 0 7H7" /></svg></button>
          <button className="btn icon" onClick={() => step(future, past)} disabled={!future.current.length} aria-label="Redo" title="Redo (Ctrl+Shift+Z)"><svg viewBox="0 0 16 16" aria-hidden="true"><path d="M10 3l3.5 3.5L10 10M13 6.5H6.5a3.5 3.5 0 0 0 0 7H9" /></svg></button>
        </div>
        <div className="spacer" />
        <Seg label="Units" value={p.units} onChange={(u) => go(toUnits(now.current, u))} options={[{ value: 'in', label: 'in' }, { value: 'mm', label: 'mm' }, { value: 'cm', label: 'cm' }]} />
        <button className="btn" data-k="fb-use" onClick={use}>Put it on a guitar</button>
        <button className="btn primary cta" data-k="fb-files" onClick={() => setFiles(true)}>Export</button>
        <input ref={fileRef} type="file" accept=".json,application/json" hidden onChange={(e) => { if (e.target.files[0]) open(e.target.files[0]); e.target.value = ''; }} />
      </header>
      <div className="main boardonly">
        <aside className="panel" aria-label="Fretboard settings"><div className="scroll"><section data-sec="fretboard"><h2>Fretboard</h2><BoardPanel p={p} d={d} u={p.units} set={set} /></section></div></aside>
        <main className="stage"><div className="stagebody"><BoardView p={p} d={d} set={set} table={window.innerWidth > 820} />{toastMsg && <div className="toast" role="status" aria-live="polite">{toastMsg}</div>}</div></main>
      </div>
      {files && <BoardFilesDialog p={p} set={set} onClose={() => setFiles(false)} />}
    </div>
  );
}
