// The files a fretboard saves as: the standalone Fretboard Designer's, under the names it gives them.
import { computeDesign, toCSV, occWrite } from './engine.js';
import { endDXF, endSVG, endBuildFile, endSTL, endSTEP, endSolid, facetedStep } from './ends.js';
import { GADGET_B64 } from './gadget.js';

const bytes = (b64) => { const s = atob(b64), a = new Uint8Array(s.length); for (let i = 0; i < s.length; i++) a[i] = s.charCodeAt(i); return a; };

export const BOARD_FILES = {
  dxf: { name: 'blackchapel-fretboard.dxf', make: (p, d) => endDXF(d, p) },
  svg: { name: 'blackchapel-fretboard.svg', make: (p, d) => endSVG(d, p) },
  loft: { name: 'blackchapel-fretboard-3D.dxf', make: (p, d) => endDXF(d, p, true) },
  stl: { name: 'blackchapel-fretboard.stl', make: (p, d) => endSTL(d, p) },
  step: { name: 'blackchapel-fretboard.step', make: (p, d) => endSTEP(d, p) },
  csv: { name: 'blackchapel-frets.csv', make: (p, d) => toCSV(d, p) },
  json: { name: 'blackchapel-fretboard.json', make: (p, d) => endBuildFile(p, d) },
  gadget: { name: 'BlackChapel_Fretboard3D.vgadget', make: () => bytes(GADGET_B64) },
};
// The faceted STEP is written only for a board that ends square: a shaped end is in the smooth one.
export const canMake = (key, p) => key !== 'step' || facetedStep(computeDesign(p), p);
export const makeBoardFile = (key, p) => ({ name: BOARD_FILES[key].name, data: BOARD_FILES[key].make(p, computeDesign(p)) });

// The smooth solid, with true curved surfaces. `oc` is the running OpenCascade engine (ui/boardEngine.js).
export function makeSmoothFile(oc, kind, p) {
  const data = occWrite(oc, endSolid(oc, computeDesign(p), p), kind);
  if (!data || data.length < 200) throw new Error('empty file');
  return { name: `blackchapel-fretboard-smooth.${kind}`, data };
}
