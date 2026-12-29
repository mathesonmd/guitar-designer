// The pieces every settings panel is made of: a stage's groups, the information bubbles that hold the
// explanations, small read-outs, and the Add menu.
import React, { createContext, useContext, useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { memory, usePop, Menu } from './widgets.jsx';

// Where the explanations written inside a group end up: in the bubble behind the "i" on its title line.
const Slot = createContext(null);

// An explanation. It is written next to the setting it explains and shown in the bubble, so the panel
// itself holds only settings. What a builder must not miss (a problem, something left out of a file)
// stays on the panel as a plain note instead.
export function Tip({ children, ...rest }) {
  const host = useContext(Slot);
  return host ? createPortal(<p className="tip" {...rest}>{children}</p>, host) : null;
}

// The "i" and its bubble. It opens on hover, on keyboard focus and on a tap; it shows only if a Tip fills it.
function Bubble({ setHost, about, word }) {
  const { ref, pos, open, on } = usePop(300);
  return (
    <span className="tipwrap" {...on}>
      <button type="button" ref={ref} className={'info' + (word ? ' worded' : '')} aria-label={`About ${about}`} aria-expanded={open} data-k="info"><i aria-hidden="true">i</i>{word}</button>
      <span className="pop" ref={setHost} role="tooltip" style={open ? pos : { display: 'none' }} />
    </span>
  );
}

// One titled group of settings. Plain groups fold away and remember it; `fixed` ones are always open;
// `check` puts a switch on the title line for a feature that is either on or off.
export function Group({ id, title, hint, defaultOpen = false, open: forced, fixed, check, action, children }) {
  const [host, setHost] = useState(null);
  const [stored, setStored] = useState(() => memory.get('bcs.gd.grp.' + id, defaultOpen));
  // `forced` opens the group when something in it is picked; it can still be folded by hand after that
  useEffect(() => { if (forced) setStored(true); }, [forced]);
  const open = fixed || check ? true : stored;
  const toggle = () => { setStored(!stored); memory.set('bcs.gd.grp.' + id, !stored); };
  return (
    <Slot.Provider value={host}>
      <section className={'group' + (open ? ' open' : '')} data-grp={id}>
        <div className="gh">
          {check ? <label className="check switch"><input type="checkbox" checked={!!check.checked} onChange={(e) => check.onChange(e.target.checked)} />{title}</label>
            : fixed ? <h3>{title}</h3>
              : <h3><button type="button" aria-expanded={open} onClick={toggle}><svg className="chev" viewBox="0 0 12 12" aria-hidden="true"><path d="M4 2.5 7.5 6 4 9.5" /></svg>{title}</button></h3>}
          <Bubble setHost={setHost} about={String(title).toLowerCase()} />
          <span className="fill" />
          {hint !== undefined && hint !== '' && <span className="hint">{hint}</span>}
          {action}
        </div>
        {open && <div className="gb">{children}</div>}
      </section>
    </Slot.Provider>
  );
}

// A smaller area with its own bubble: the open card of one pickup, part, plate or rout.
export function TipArea({ children, className, about = 'this part' }) {
  const [host, setHost] = useState(null);
  return <Slot.Provider value={host}><div className={className}>{children}<Bubble setHost={setHost} about={about} word={`About ${about}`} /></div></Slot.Provider>;
}

// Numbers the app works out, as opposed to boxes to fill in.
export function Facts({ items, title }) {
  return (
    <div className="facts">
      {title && <div className="ft">{title}</div>}
      <dl>{items.map(([k, v]) => <div key={k}><dt>{k}</dt><dd>{v}</dd></div>)}</dl>
    </div>
  );
}

export function AddMenu({ children, label = 'Add' }) {
  return <Menu label={label} plus>{children}</Menu>;
}

// One group of a long Add menu, under a small heading.
export function MenuGroup({ label, children }) {
  return <div className="mgroup" role="group" aria-label={label}><div className="mh" aria-hidden="true">{label}</div>{children}</div>;
}
