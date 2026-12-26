import React, { useLayoutEffect, useRef, useState } from 'react';
import { clearOf, placeBar } from './barPlace.js';

// The small bar with the buttons for the point being adjusted, the same one in every view that has a line to shape.
// It finds a spot that is off the line, its points and its handles (barPlace.js), stays there for as long as that
// spot is clear, and has a tab at its end to drag it anywhere. Where it is dragged to, it stays while that point is
// picked; the next point uses the same place when it is clear there.
export default function PointBar({ wrap, size, point, at, lines, points, others, children }) {
  const box = useRef(null), mine = useRef(null), auto = useRef(null), grab = useRef(null);
  const [, again] = useState(0);
  const [held, setHeld] = useState(false);
  const pos = useRef({ x: 8, y: 8, ready: false });

  // measured after it is drawn, and moved before the screen is painted
  useLayoutEffect(() => {
    const el = box.current; if (!el || !size.w || grab.current) return;
    const bar = { w: el.offsetWidth, h: el.offsetHeight };
    const within = (p) => ({ x: Math.max(4, Math.min(size.w - bar.w - 4, p.x)), y: Math.max(4, Math.min(size.h - bar.h - 4, p.y)) });
    const base = wrap.current.getBoundingClientRect(), boxes = [...wrap.current.querySelectorAll('.zoomctl,.hintline > span,.viewopts > *')].map((q) => { const r = q.getBoundingClientRect(); return { x: r.left - base.left, y: r.top - base.top, w: r.width, h: r.height }; }).filter((b) => b.w > 0);
    const must = { lines, points: [at, ...points], boxes };
    const clear = (p, room) => clearOf({ ...p, ...bar }, must, room);
    let next;
    if (mine.current && mine.current.point === point) next = within(mine.current);
    else if (mine.current && clear(within(mine.current), 12)) next = within(mine.current);
    else if (auto.current && auto.current.point === point && auto.current.x + bar.w <= size.w && auto.current.y + bar.h <= size.h && clear(auto.current, Math.min(30, auto.current.room))) next = auto.current;
    else { next = placeBar({ at, size, bar, must, rather: others && others.length ? { lines: others } : null }); auto.current = { ...next, point }; }
    if (!pos.current.ready || Math.abs(next.x - pos.current.x) > 0.5 || Math.abs(next.y - pos.current.y) > 0.5) { pos.current = { x: next.x, y: next.y, ready: true }; again((n) => n + 1); }
  });

  const down = (e) => {
    e.preventDefault(); e.stopPropagation();
    e.currentTarget.setPointerCapture(e.pointerId); setHeld(true);
    grab.current = { x: e.clientX - pos.current.x, y: e.clientY - pos.current.y };
  };
  const move = (e) => {
    if (!grab.current) return;
    const el = box.current, x = Math.max(4, Math.min(size.w - el.offsetWidth - 4, e.clientX - grab.current.x)), y = Math.max(4, Math.min(size.h - el.offsetHeight - 4, e.clientY - grab.current.y));
    pos.current = { x, y, ready: true }; mine.current = { x, y, point }; again((n) => n + 1);
  };
  const up = () => { grab.current = null; setHeld(false); };
  const nudge = (e) => { // the tab can be moved with the arrow keys as well
    const d = { ArrowLeft: [-16, 0], ArrowRight: [16, 0], ArrowUp: [0, -16], ArrowDown: [0, 16] }[e.key]; if (!d) return;
    e.preventDefault(); e.stopPropagation(); mine.current = { x: pos.current.x + d[0], y: pos.current.y + d[1], point }; again((n) => n + 1);
  };
  return (
    <div ref={box} className="float pointbar" data-k="pointbar" style={{ left: pos.current.x, top: pos.current.y, visibility: pos.current.ready ? 'visible' : 'hidden' }}>
      {children}
      <button type="button" className={`grip${held ? ' held' : ''}`} aria-label="Drag this menu out of the way" title="Drag to move this menu" onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={up} onKeyDown={nudge}>
        <svg width="8" height="16" viewBox="0 0 8 16" aria-hidden="true">{[3, 8, 13].map((y) => [2, 6].map((x) => <circle key={x + '-' + y} cx={x} cy={y} r="1.2" fill="currentColor" />))}</svg>
      </button>
    </div>
  );
}
