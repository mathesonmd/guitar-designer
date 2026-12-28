// Small add-on templates: the same guitar with one pickup or its bridge changed, of which only that part's own
// routs and holes are kept. They go on the same dowels as the full templates. `tooling.extras` lists them.
import { derive } from './derive.js';
import { makeBridge } from './design.js';
import { PICKUPS } from '../data/pickups.js';
import { BRIDGES } from '../data/bridges.js';

// Where a pickup sits, in a builder's words.
export function pickupPlace(design, id) {
  const all = design.pickups.slice().sort((a, b) => b.y - a.y), i = all.findIndex((p) => p.id === id), n = all.length;
  if (i < 0) return null;
  if (n === 1) return 'Pickup';
  if (n === 2) return ['Neck pickup', 'Bridge pickup'][i];
  if (n === 3) return ['Neck pickup', 'Middle pickup', 'Bridge pickup'][i];
  return `Pickup ${i + 1} from the neck`;
}

export const addOnName = (design, e) => (e.kind === 'bridge' ? BRIDGES[e.type].label : `${PICKUPS[e.type].label.replace(/ pickup$/, '')}, ${(pickupPlace(design, e.at) || 'pickup').toLowerCase()}`);

export function addOnDesign(design, e, tol) {
  let d;
  if (e.kind === 'bridge') d = { ...design, bridge: makeBridge(e.type) };
  else {
    if (!design.pickups.some((p) => p.id === e.at)) return null; // its pickup has been taken off the guitar
    d = { ...design, pickups: design.pickups.map((p) => (p.id === e.at ? { ...p, type: e.type, rout: null, depth: PICKUPS[e.type].depth } : p)) };
  }
  const g = derive(d, { tol }), ref = e.kind === 'bridge' ? 'bridge' : e.at;
  return { design: d, g, cuts: g.cuts.filter((c) => c.ref === ref), holes: e.kind === 'bridge' ? g.holes.filter((h) => /^bridge\d/.test(h.id)) : [] };
}

export const cleanAddOns = (list) => (Array.isArray(list) ? list : []).filter((e) => e && e.id && (e.kind === 'bridge' ? BRIDGES[e.type] && e.type !== 'none' : e.kind === 'pickup' && PICKUPS[e.type] && e.type !== 'custom' && e.at));
