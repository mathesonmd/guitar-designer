import { KNOB_SHAPES } from './hardware3d.js';
// Colors for the 3D picture only. They are picked by eye: no maker's paint code is matched, and nothing here reaches a file.
export const BODY_FINISHES = { natural: 'Natural wood', tint: 'See-through color', solid: 'Solid color', metallic: 'Metallic color' };
export const METALS = { chrome: ['Chrome', '#d9dde2', 0.1], nickel: ['Nickel', '#d6cbb4', 0.16], brushed: ['Brushed steel', '#b9bcc0', 0.42], gold: ['Gold', '#e2b85c', 0.14], black: ['Black', '#26272a', 0.4] };
// The parts that take a color, as [key, label, swatches]. 'metal' follows the metal chosen for the hardware.
export const COLORED = [
  ['guard', 'Pickguard', ['#e9e4d8', '#ffffff', '#141414', '#7a2f22', '#cfe0cf']],
  ['pickups', 'Pickups', ['#151515', '#f3efe4', '#ece0c0', 'metal']],
  ['knobs', 'Knobs', ['#151515', '#f3efe4', '#c79a4b', 'metal']],
  ['neck', 'Neck', ['#dcc394', '#c9964f', '#7c4a33', '#141414']],
  ['board', 'Fretboard', ['#3a281d', '#1b1715', '#d9b77c', '#5a3322']],
];
export const BODY_SWATCHES = ['#c8922e', '#a3201d', '#7fc4bd', '#8fb7d6', '#f1ead6', '#151515', '#2d4a7c', '#5f6b3a'];
export const LOOKS_START = { knobShape: 'flat', finish: 'natural', body: '#c8922e', metal: 'chrome', guard: '#e9e4d8', pickups: '#151515', knobs: '#151515', neck: '#dcc394', board: '#3a281d' };
const hex = (v) => typeof v === 'string' && /^#[0-9a-f]{6}$/i.test(v);
export function cleanLooks(raw) {
  const r = raw && typeof raw === 'object' ? raw : {}, out = { ...LOOKS_START };
  if (Object.hasOwn(BODY_FINISHES, r.finish || '')) out.finish = r.finish; if (Object.hasOwn(METALS, r.metal || '')) out.metal = r.metal; if (hex(r.body)) out.body = r.body; if (Object.hasOwn(KNOB_SHAPES, r.knobShape || '')) out.knobShape = r.knobShape;
  for (const [k, , list] of COLORED) if (hex(r[k]) || (r[k] === 'metal' && list.includes('metal'))) out[k] = r[k];
  return out;
}
