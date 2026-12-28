import React from 'react';
import { Seg } from './widgets.jsx';

// A whole guitar, or just a fretboard. Each keeps its own work while the other is on screen.
export default function ModeSwitch({ mode, setMode }) {
  return <nav className="mode" aria-label="What to design"><Seg label="What to design" value={mode} onChange={setMode} options={[{ value: 'guitar', label: 'Guitar or bass' }, { value: 'fretboard', label: 'Fretboard only' }]} /></nav>;
}
