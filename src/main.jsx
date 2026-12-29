import React from 'react';
import { createRoot } from 'react-dom/client';
import Root from './ui/Root.jsx';
import { ReportBox } from './ui/Beta.jsx';
import { saveDesign, saveFile } from './ui/files.js';

// what this browser still holds, as a file, so that nothing is lost by starting fresh
async function rescue(board) {
  const text = localStorage.getItem(board ? 'bcs.gd.boardonly' : 'bcs.gd.design'); if (!text) return 'There is no stored design in this browser.';
  if (board) return (await saveFile('blackchapel-fretboard-rescued.json', text)).message;
  let name = 'rescued'; try { name = JSON.parse(text).name || name; } catch (e) { /* keep the plain name */ }
  return (await saveDesign(name, text)).message;
}

class Boundary extends React.Component {
  constructor(p) { super(p); this.state = { error: null }; }
  static getDerivedStateFromError(error) { return { error }; }
  render() {
    if (!this.state.error) return this.props.children;
    return (
      <div className="loadfail">
        <h2>Something in the designer stopped working</h2>
        <p>Your last design is still stored in this browser. Save it to a file first, then reload the page. If it stops again, start fresh, which clears the stored design.</p>
        <div className="rowbtns">
          <button className="btn primary" data-k="rescue" onClick={async () => { let said; try { said = await rescue(location.hash === '#fretboard'); } catch (e) { said = 'It could not be saved: ' + e.message; } this.setState({ said }); }}>Save my design to a file</button>
          <button className="btn" onClick={() => location.reload()}>Reload the page</button>
          <button className="btn" onClick={() => { try { localStorage.removeItem(location.hash === '#fretboard' ? 'bcs.gd.boardonly' : 'bcs.gd.design'); } catch (e) { /* ignore */ } location.reload(); }}>Start fresh</button>
        </div>
        <p className="note" role="status">{this.state.said || ''}</p>
        <h3>Please tell us what happened</h3>
        <ReportBox place="The page stopped" error={String(this.state.error && this.state.error.message)} />
      </div>
    );
  }
}

createRoot(document.getElementById('root')).render(<Boundary><Root /></Boundary>);
