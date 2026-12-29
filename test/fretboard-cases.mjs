// The fretboards whose files are compared with the standalone Fretboard Designer's (see
// tools/import_fretboard.mjs, which records them, and fretboard-files.test.mjs, which checks them).
import crypto from 'node:crypto';

const plain = (o) => JSON.parse(JSON.stringify(o));
export function inUnits(E, p, units) {
  const f = E.UNIT_PER_IN[units] / E.UNIT_PER_IN[p.units], n = { ...p, units };
  for (const k of E.LENGTH_FIELDS) if (typeof n[k] === 'number') n[k] = Math.round(n[k] * f * 1e4) / 1e4;
  return n;
}

export function goldenCases(E) {
  const D = plain(E.DEFAULTS), out = [];
  const add = (name, patch, units) => { const p = { ...D, ...patch }; out.push({ name, p: units ? inUnits(E, p, units) : p }); };
  for (const [name, q] of Object.entries(plain(E.PRESETS))) {
    const p = { ...q, scaleMode: Math.abs(q.scaleBass - q.scaleTreble) > 1e-6 ? 'multi' : 'single' };
    for (const un of ['in', 'mm', 'cm']) add(`${name}, ${un}`, p, un);
  }
  const each = {
    'left-handed': { handed: 'left' }, 'zero fret and shelf': { zeroFret: true, nutMount: 'shelf' }, fretless: { fretless: true },
    'lines only': { fretStyle: 'line' }, 'fret wire': { fretStyle: 'wire', fretWireWidth: 0.084 }, 'blind, square slots': { blindSlots: true, slotEnds: 'square' },
    'rule of 18': { fretMethod: 'rule18' }, 'constant divisor': { fretMethod: 'constant', fretConstant: 17.835 },
    blocks: { inlayStyle: 'blocks' }, 'trapezoids, no side dots': { inlayStyle: 'trapezoids', inlaySideDots: false }, 'no inlays at all': { inlayStyle: 'none', inlaySideDots: false },
    'dots to the bass': { inlayDotAlign: 'bass' }, 'dots split at the 12th': { inlayDotAlign: 'split', numFrets: 24 }, 'room for binding': { bindingCompensate: true },
    'compound radius': { radiusNut: 10, radiusTail: 16 }, 'uneven margins': { overhangBass: 0.1, overhangTreble: 0.14 },
    'older layout': { cadAlign: 'legacy' }, 'corner origin': { exportOrigin: 'corner' }, 'design origin, everything drawn': { exportOrigin: 'design', exportScope: 'full' },
  };
  for (const [name, patch] of Object.entries(each)) add(name, patch);
  for (const bridge of ['strat6', 'strat2', 'tom', 'hardtail', 'custom']) add(`bridge ${bridge}, everything drawn`, { bridge, exportScope: 'full' }, bridge === 'tom' ? 'mm' : 'in');
  add('older layout, mm', { cadAlign: 'legacy', bridge: 'hardtail' }, 'mm');
  add('fanned, left-handed, blocks, mm', { scaleMode: 'multi', scaleBass: 27, handed: 'left', inlayStyle: 'blocks', zeroFret: true, exportScope: 'full' }, 'mm');
  return out;
}

export const WRITERS = {
  dxf: (E, d, p) => E.toDXF(d, p), loft: (E, d, p) => E.toDXF(d, p, true), svg: (E, d, p) => E.toSVG(d, p), stl: (E, d, p) => E.toSTL(d, p),
  step: (E, d, p) => E.toSTEP(d, p), csv: (E, d, p) => E.toCSV(d, p), json: (E, d, p) => E.toBuildFile(p, d),
};
export function fingerprint(E, p) {
  const d = E.computeDesign(p);
  return Object.fromEntries(Object.entries(WRITERS).map(([k, w]) => [k, crypto.createHash('sha256').update(w(E, d, p)).digest('hex').slice(0, 24)]));
}
