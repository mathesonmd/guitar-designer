import React, { useEffect, useRef, useState } from 'react';

export function Triangle({ level }) {
  return <svg className={'tri ' + level} viewBox="0 0 20 18" aria-hidden="true"><path className="t" d="M10 1.6 18.6 16.4H1.4Z" /><path className="m" d="M10 6.6v4.6M10 13.6v.1" /></svg>;
}

// The numbers in a title move with every drag; the problem is still the same one.
const same = (f) => f.title.replace(/[\d.]+/g, '#');

// The build checks shrunk to a thin bar at the right edge: a triangle with a count for what is to be fixed
// and what is to be confirmed. A problem that was not there before also says its name beside the bar for
// a while. Pressing either opens the full list (Rail.jsx). It stays mounted, drawing nothing, while that list
// is open (`away`), so problems already seen there are not announced again when the list is shrunk.
export default function CheckStrip({ findings, checking, away, onOpen }) {
  const fix = findings.filter((f) => f.level === 'warn' || f.level === 'error'), confirm = findings.filter((f) => f.level === 'note').length;
  const known = useRef(new Set()), [news, setNews] = useState(null), [held, setHeld] = useState(false);
  useEffect(() => {
    if (checking) return;
    const fresh = fix.find((f) => !known.current.has(same(f)));
    known.current = new Set(fix.map(same));
    // a message about a problem that has since been fixed goes away with it
    setNews((old) => (away ? null : fresh ? same(fresh) : old && known.current.has(old) ? old : null));
  }, [findings, checking, away]);
  useEffect(() => { setHeld(false); }, [news]); // a message removed from under the pointer never reports it leaving
  useEffect(() => {
    if (!news || held) return undefined;
    const t = setTimeout(() => setNews(null), 9000);
    return () => clearTimeout(t);
  }, [news, held]);
  if (away) return null;
  const shown = news && fix.find((f) => same(f) === news);
  const said = [fix.length && `${fix.length} to fix`, confirm && `${confirm} to confirm`].filter(Boolean).join(', ') || 'nothing to fix';
  return (
    <aside className="strip" aria-label="Build checks, shrunk">
      <button type="button" className="open" data-k="strip" aria-label={`Open the build checks: ${said}`} title={`Open the build checks: ${said}`} onClick={onOpen}>
        <svg className="chev" viewBox="0 0 12 12" aria-hidden="true"><path d="M8 2.5 4.5 6 8 9.5" /></svg>
        {fix.length > 0 && <span className="n fix"><Triangle level="fix" />{fix.length}</span>}
        {confirm > 0 && <span className="n confirm"><Triangle level="confirm" />{confirm}</span>}
        <span className="word">Checks</span>
      </button>
      <div role="status" aria-live="polite">
        {shown && (
          <div className="news" data-k="strip-news" onMouseEnter={() => setHeld(true)} onMouseLeave={() => setHeld(false)}>
            <Triangle level="fix" />
            <div><p>{shown.title}</p><button type="button" className="link" onClick={onOpen}>See what to do</button></div>
            <button type="button" className="x" aria-label="Dismiss" onClick={() => setNews(null)}>×</button>
          </div>
        )}
      </div>
    </aside>
  );
}
