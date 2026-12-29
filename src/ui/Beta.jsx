// The page is a public beta: a button that says so, what that means, and how to report a problem. Nothing is sent from here:
// the report is words to copy, and the person decides whether to send them.
import React, { useState } from 'react';
import { Dialog } from './widgets.jsx';

export const VERSION = typeof __APP_VERSION__ === 'undefined' ? 'dev' : __APP_VERSION__;
export const CONTACT = 'https://www.blackchapelstudios.com/contact';

export function reportText({ place = '', error = '' } = {}) {
  const nav = typeof navigator === 'undefined' ? {} : navigator, win = typeof window === 'undefined' ? {} : window;
  return ['Guitar Designer beta report', 'What I was doing:', '', 'What went wrong, or what I would like:', '', '---',
    `Version: ${VERSION}`, !!place && `Where: ${place}`, !!error && `Error: ${error}`, `Browser: ${nav.userAgent || 'unknown'}`, `Window: ${win.innerWidth || '?'} x ${win.innerHeight || '?'}`].filter((q) => q !== false && q !== undefined).join('\n');
}

export function ReportBox({ place, error }) {
  const [text, setText] = useState(() => reportText({ place, error })), [said, setSaid] = useState('');
  const copy = async () => {
    try { await navigator.clipboard.writeText(text); setSaid('Copied. Paste it into the message on the contact page.'); }
    catch (e) { const box = document.getElementById('beta-report'); if (box) { box.focus(); box.select(); } setSaid('Press Ctrl+C (Command+C on a Mac) to copy the selected words.'); }
  };
  return (
    <div className="report">
      <textarea id="beta-report" aria-label="Your report" rows={11} value={text} onChange={(e) => setText(e.target.value)} />
      <div className="rowbtns">
        <button className="btn primary" data-k="copy-report" onClick={copy}>Copy the report</button>
        <a className="btn" data-k="contact" href={CONTACT} target="_blank" rel="noopener">Open the contact page</a>
      </div>
      <p className="note" role="status">{said || 'Nothing is sent until you send it yourself.'}</p>
    </div>
  );
}

export default function BetaDialog({ place, onClose }) {
  return (
    <Dialog title="This is a beta" onClose={onClose}>
      <ul className="plainlist">
        <li><b>Measure your real parts before you cut.</b> These templates are new and have not been proven in wood yet. Compare the neck, bridge and pickups with the drawing, and try each template on scrap first.</li>
        <li><b>Save your work often.</b> Your design stays in this browser only. File, then Save this design, keeps a copy on your computer.</li>
        <li><b>Things will change.</b> A design saved today should open in later versions. If one does not, tell us.</li>
      </ul>
      <h4>Report a problem or an idea</h4>
      <ol className="plainlist">
        <li>Fill in the two lines below.</li>
        <li>Press Copy the report.</li>
        <li>Open the contact page, paste it into the message, and send it.</li>
      </ol>
      <ReportBox place={place} />
    </Dialog>
  );
}

// For the top bar: it stays in sight for as long as this is a beta.
export function BetaButton({ place }) {
  const [open, setOpen] = useState(false);
  return <><button className="btn small beta" data-k="beta" title="What beta means, and how to report a problem" onClick={() => setOpen(true)}>Beta</button>{open && <BetaDialog place={place} onClose={() => setOpen(false)} />}</>;
}
