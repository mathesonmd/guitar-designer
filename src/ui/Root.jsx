import React, { useCallback, useEffect, useRef, useState } from 'react';
import App from './App.jsx';
import BoardApp, { BOARD_KEY } from './BoardApp.jsx';
import { cleanBoard } from '../fretboard/board.js';
import { memory } from './widgets.jsx';

// The page is either the guitar designer or the fretboard designer by itself. The address ends in #fretboard
// for the second, so a link or an embedded frame can open it directly.
const asked = () => { const h = (typeof location !== 'undefined' ? location.hash : '').toLowerCase(); return h === '#fretboard' ? 'fretboard' : h.length > 1 ? 'guitar' : null; };

export default function Root() {
  const [mode, setNow] = useState(() => asked() || (memory.get('bcs.gd.mode', 'guitar') === 'fretboard' ? 'fretboard' : 'guitar'));
  const keep = useRef({ guitar: {}, board: {} });
  const setMode = useCallback((m) => {
    setNow(m); memory.set('bcs.gd.mode', m);
    try { history.replaceState(null, '', m === 'fretboard' ? '#fretboard' : '#design'); } catch (e) { /* address not available */ }
  }, []);
  useEffect(() => { const f = () => { const m = asked(); if (m) setNow(m); }; window.addEventListener('hashchange', f); return () => window.removeEventListener('hashchange', f); }, []);
  if (mode === 'fretboard') return <BoardApp keep={keep.current.board} setMode={setMode} onUse={(p) => { keep.current.guitar.put = p; setMode('guitar'); }} />;
  return <App keep={keep.current.guitar} setMode={setMode} onAlone={(p) => { const b = keep.current.board; const was = b.p || cleanBoard(memory.get(BOARD_KEY, null)); if (was) b.past = [...(b.past || []), was]; b.future = []; b.p = p; setMode('fretboard'); }} />;
}
