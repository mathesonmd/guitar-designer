// The way through a design: eight stages in building order down the left edge, and the settings of the
// one being worked on beside them. Any stage can be opened at any time; Back and Next walk the list.
import React, { useEffect, useRef } from 'react';
import Panels from './Panels.jsx';

const I = {
  shape: 'M9 4.2C7.4 3 5 4 5.2 6.4c.1 1.8 1 2.6.8 4.2-.2 1.7-1.9 2.7-1.9 5.3C4.1 19.3 7.4 21 12 21s7.9-1.7 7.9-5.1c0-2.6-1.7-3.6-1.9-5.3-.2-1.6.7-2.4.8-4.2C19 4 16.6 3 15 4.2c-.7.6-.6 2.3-1.5 2.8h-3C9.6 6.5 9.7 4.8 9 4.2Z',
  neck: 'M9.5 3h5l1 18h-7ZM9.3 7h5.4M9.1 11h5.8M8.8 15h6.4',
  head: 'M9.5 21v-5L7 12.5 8.2 4.5 12 3l3.8 1.5L17 12.5 14.5 16v5M10.2 7.5h.01M13.8 7.5h.01M10 11h.01M14 11h.01',
  bridge: 'M4 9h16v8H4ZM7 5v8M10.3 5v8M13.7 5v8M17 5v8',
  pickups: 'M6 7h12a2 2 0 0 1 2 2v6a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V9a2 2 0 0 1 2-2ZM8 12h.01M10.7 12h.01M13.3 12h.01M16 12h.01',
  controls: 'M12 4a8 8 0 1 0 0 16 8 8 0 0 0 0-16ZM12 4v6',
  body: 'M3 17c5 0 6-9 18-9M3 20.5h18V8',
  routing: 'M12 4v11M7.5 10.5 12 15l4.5-4.5M4.5 19.5h15',
};
export const STAGES = [
  ['shape', 'Body'], ['neck', 'Neck'], ['head', 'Headstock'], ['bridge', 'Bridge'], ['pickups', 'Pickups'], ['controls', 'Controls'], ['body', 'Contours'], ['routing', 'Export'],
];

// The stage that holds the settings of whatever is picked on the drawing.
export function stageOf(sel, now) {
  if (!sel) return null;
  if (sel.kind === 'outline' || sel.kind === 'node' || sel.kind === 'span') return sel.of === 'head' ? 'head' : ['fhole', 'chamber'].includes(sel.of) ? 'shape' : ['bevel', 'bsec', 'heel', 'flat'].includes(sel.of) ? 'body' : sel.of ? 'controls' : now === 'body' ? null : 'shape';
  if (sel.kind === 'curve') return now === 'head' ? null : 'shape'; // (the headstock stage has the curves too)
  return { hollow: 'shape', fhole: 'shape', chamber: 'shape', truss: 'neck', side: 'head', tongue: 'head', volute: 'head', tuner: 'head', pickup: 'pickups', control: 'controls', plate: 'controls', pscrew: 'controls', cfix: 'controls', cavity: 'controls', channel: 'controls', bevel: 'body', bsec: 'body', carve: 'body', nscrew: 'body', neckplate: 'body', heel: 'body', heelrib: 'body' }[sel.kind] || null;
}

export default function Stages({ stage, setStage, ...rest }) {
  const at = STAGES.findIndex(([k]) => k === stage), prev = STAGES[at - 1], next = STAGES[at + 1], scroller = useRef(null);
  useEffect(() => { if (scroller.current) scroller.current.scrollTop = 0; }, [stage]);
  return (
    <>
      <nav className="stages" aria-label="Design stages">
        {STAGES.map(([k, label]) => (
          <button key={k} type="button" data-stage={k} className={k === stage ? 'on' : ''} aria-current={k === stage ? 'step' : undefined} onClick={() => setStage(k)}>
            <svg viewBox="0 0 24 24" aria-hidden="true"><path d={I[k]} /></svg><span>{label}</span>
          </button>
        ))}
      </nav>
      <aside className="panel" aria-label="Design controls">
        <div className="scroll" ref={scroller}>
          <section data-sec={stage} key={stage}>
            <h2>{STAGES[at][1]}</h2>
            <Panels step={stage} {...rest} />
          </section>
        </div>
        <div className="steps">
          {prev ? <button type="button" className="btn" data-k="back" onClick={() => setStage(prev[0])}>Back</button> : <span />}
          {next && <button type="button" className="btn add" data-k="next" onClick={() => setStage(next[0])}>Next: {next[1]}</button>}
        </div>
      </aside>
    </>
  );
}
