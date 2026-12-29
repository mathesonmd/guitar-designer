import React, { useState } from 'react';
import { Dialog, Row, Seg } from './widgets.jsx';
import { BOARD_FILES, canMake, makeBoardFile, makeSmoothFile } from '../fretboard/files.js';
import { ownEnd } from '../fretboard/ends.js';
import { makeZip } from '../export/zip.js';
import { saveFile, inViewer } from './files.js';
import { loadBoardEngine } from './boardEngine.js';

const VIEWER_SAVES = ['svg', 'csv', 'json']; // what a page inside claude.ai may save as it is; the rest go in a .zip
const inches = { in: 'inches', mm: 'millimeters', cm: 'centimeters' };

// Saving the fretboard's files. `p` is the fretboard in the unit on screen; `set` changes how the files are laid out.
export default function BoardFilesDialog({ p, set, onClose }) {
  const [busy, setBusy] = useState(''), [said, setSaid] = useState(null);
  const viewer = inViewer(), faceted = canMake('step', p), own = ownEnd(p), old = p.cadAlign === 'legacy';
  const give = async ({ name, data }) => {
    const plain = !viewer || VIEWER_SAVES.includes(name.split('.').pop());
    setSaid(await (plain ? saveFile(name, data) : saveFile(`${name}.zip`, new Blob([makeZip([{ name, data }])], { type: 'application/zip' }))));
  };
  const save = (key) => give(makeBoardFile(key, p));
  const saveAll = async () => setSaid(await saveFile('blackchapel-fretboard-files.zip', new Blob([makeZip(Object.keys(BOARD_FILES).filter((k) => canMake(k, p)).map((k) => makeBoardFile(k, p)))], { type: 'application/zip' })));
  const smooth = async (kind) => {
    setSaid(null); setBusy('Working…');
    try {
      const oc = await loadBoardEngine(setBusy);
      setBusy('Building the solid…'); await new Promise((r) => setTimeout(r, 30));
      await give(makeSmoothFile(oc, kind, p));
    } catch (e) {
      setSaid({ ok: false, message: `The smooth solid could not be made here. The 3D engine did not load or could not build this shape. ${kind === 'step' && faceted ? 'The faceted STEP' : 'The STL'} above does not need it.` });
    }
    setBusy('');
  };
  const card = (title, about, buttons) => <section className="filecard"><div><h4>{title}</h4><p>{about}</p></div><div className="fcbtns">{buttons.map(([label, key, run]) => <button key={key} className="btn" data-file={key} disabled={!!busy} onClick={run || (() => save(key))}>{label}</button>)}</div></section>;
  return (
    <Dialog title="Save the fretboard’s files" onClose={onClose}>
      <p>These are the Fretboard Designer’s own files, under the same names.</p>
      {(busy || said) && <p className={'filesaid' + (said && !said.ok ? ' bad' : '')} role="status" data-k="fb-said">{busy || said.message}</p>}
      {card('Flat drawing', 'The outline, slots, inlays, nut and strings at true size, for CNC, a laser or a drawing program.', [['DXF', 'dxf'], ['SVG', 'svg']])}
      {card('3D model', 'The board with its radius, without slots or inlays. ' + (faceted ? 'These two are made of small flat facets.' : 'Made of small flat facets. With this end shape, the STEP is the smooth one below.'), faceted ? [['STL', 'stl'], ['STEP', 'step']] : [['STL', 'stl']])}
      {!viewer && card('Smooth 3D model', 'The same board with true curved surfaces. It fetches a large 3D engine the first time, which can take a minute.', [['STEP', 'smooth-step', () => smooth('step')], ['IGES', 'smooth-iges', () => smooth('iges')]])}
      {viewer && <p className="note">The smooth 3D model cannot be made inside claude.ai. Use the copy on the Black Chapel site for that one.</p>}
      {card('End shapes for lofting', 'The flat drawing with a cross-section of each end beside it. Stand them up and loft between them.' + (faceted ? '' : ' The loft ends square: trim it to the outline.'), [['DXF', 'loft']])}
      {card('Fret table', 'Every fret’s distance from the nut, as a spreadsheet.', [['CSV', 'csv']])}
      {card('Vectric Aspire and VCarve', 'The build file is read by the gadget, which rebuilds the whole board there' + (own ? ', with a square end and binding along the sides only' : '') + '. It also opens again here.', [['Build file', 'json'], ['Gadget', 'gadget']])}
      {card('Everything', 'All of the above in one .zip, except the smooth model.', [['Save all', 'all', saveAll]])}
      <h4>How the files are laid out</h4>
      <div className="filelay">
        <Row label="Layout" wide><Seg wide label="Layout" value={p.cadAlign} onChange={(v) => set({ cadAlign: v })} options={[{ value: 'match', label: 'Millimeters, 2D and 3D line up' }, { value: 'legacy', label: `Older: 2D in ${inches[p.units]}` }]} /></Row>
        {!old && <Row label="Zero point" wide><Seg wide label="Zero point" value={p.exportOrigin} onChange={(v) => set({ exportOrigin: v })} options={[{ value: 'nut', label: 'Middle of the nut' }, { value: 'corner', label: 'Corner of the overall box' }, { value: 'design', label: 'Drawing’s own' }]} /></Row>}
        {!old && <Row label="In the flat drawing" wide><Seg wide label="In the flat drawing" value={p.exportScope} onChange={(v) => set({ exportScope: v })} options={[{ value: 'board', label: 'The fretboard only' }, { value: 'full', label: 'Everything, with bridge and saddles' }]} /></Row>}
      </div>
      <p className="note">{old ? 'The older layout: the DXF is flipped so the nut is at the top, and the flat drawing will not sit on the 3D model.' : 'Across the fretboard is X, toward the bridge is Y, and the face that is glued down is at zero height. The flat drawing and the 3D model land on top of each other.'}</p>
    </Dialog>
  );
}
