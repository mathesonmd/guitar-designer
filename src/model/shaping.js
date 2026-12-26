// Which outlines the drafting curves can shape, and shaping them: an outline made to run along a curve once
// (followOn), or pushed by it for as long as the curve is there (settle; the deformation itself is in push.js).
import { buildCurves, followCurve } from './curves.js';
import { pushLine, REACH } from './push.js';
import { drawnLine } from './bevelline.js';
import { asBack, bevelKeys } from './backside.js';

const lines = new WeakMap();
function lineOf(design, g, back) { const b = g[bevelKeys(back).made]; if (!b) return null; if (!lines.has(b)) lines.set(b, drawnLine(back ? asBack(design) : design, b)); return lines.get(b); }

// Every outline a drafting curve can shape: the body, the headstock, and any drawn plate or rout.
export function outlinesOf(design, g) {
  const list = [{ key: 'body', of: undefined, label: 'The body', word: 'body', nodes: design.outline.nodes, dx: 0, dy: 0, half: design.outline.symmetric, closed: !design.outline.symmetric, open: false,
    put: (d, nodes) => ({ ...d, outline: { ...d.outline, nodes } }) }];
  const h = design.neck.head;
  if (h && h.on) list.push({ key: 'head', of: 'head', label: 'The headstock', word: 'headstock', nodes: h.outline.nodes, dx: 0, dy: g.neck ? g.neck.headY : g.nutY, closed: false, open: true, put: (d, nodes) => ({ ...d, neck: { ...d.neck, head: { ...d.neck.head, outline: { ...d.neck.head.outline, nodes } } } }) });
  // (the bevel's line is drawn as its widths give it until something first changes it)
  for (const back of [false, true]) {
  const at = bevelKeys(back).store, eb = design.body[at], bl = eb && eb.on && (eb.line || lineOf(design, g, back));
  if (bl) list.push({ key: back ? 'back' : 'bevel', ...(back ? { id: 'back' } : {}), of: 'bevel', label: back ? 'The back bevel’s inner line' : 'The bevel’s inner line', word: 'bevel', nodes: bl.nodes, dx: 0, dy: 0, half: bl.symmetric, closed: !bl.symmetric, open: false, put: (d, nodes) => ({ ...d, body: { ...d.body, [at]: { ...d.body[at], line: { ...(d.body[at].line || bl), nodes } } } }) });
  }
  // a bevel section whose own line is drawn: an open line, its ends on the body's edge
  for (const s of design.body.bevelSections || []) if (s.on !== false && s.line && s.join === 'own') list.push({ key: s.id, id: s.id, of: 'bsec', label: s.name, word: 'bevel section', nodes: s.line.nodes, dx: 0, dy: 0, closed: false, open: true, put: (d, nodes) => ({ ...d, body: { ...d.body, bevelSections: d.body.bevelSections.map((q) => (q.id === s.id ? { ...q, line: { nodes } } : q)) } }) });
  if (design.body.heelEnd && design.body.heelEnd.on) list.push({ key: 'heelend', of: 'heelend', label: 'The heel’s rounded end', word: 'heel', nodes: design.body.heelEnd.line.nodes, dx: 0, dy: 0, closed: false, open: true, put: (d, nodes) => ({ ...d, body: { ...d.body, heelEnd: { ...d.body.heelEnd, line: { nodes } } } }) });
  for (const [lk, of, word] of [['plates', 'plate', 'plate'], ['cavities', 'cavity', 'rout']]) for (const q of design[lk]) if (q.shape === 'free' && q.outline) list.push({ key: q.id, id: q.id, of, label: q.name || `The drawn ${word}`, word, nodes: q.outline.nodes, dx: q.x, dy: q.y, closed: true, open: false,
    put: (d, nodes) => ({ ...d, [lk]: d[lk].map((r) => (r.id === q.id ? { ...r, outline: { ...r.outline, nodes } } : r)) }) });
  return list;
}

// Make one outline run along a curve (and its mirrored twin). Returns { design } or { why }.
export function followOn(design, g, curve, target) {
  const at = (n, s) => ({ ...n, x: n.x + s * target.dx, y: n.y + s * target.dy }), made = buildCurves([curve]);
  let nodes = target.nodes.map((n) => at(n, 1)), done = 0, why = null;
  for (const set of target.half ? [made] : made.map((m) => [m])) {
    const r = followCurve(nodes, target.closed, set, { half: target.half, ends: target.open });
    if (r.nodes) { nodes = r.nodes; done++; } else if (why !== 'already') why = r.why;
  }
  return done ? { design: target.put(design, nodes.map((n) => at(n, -1))) } : { why };
}

// ---- pushing ----
// design.rest = { [target key]: { nodes, made } }: a pushed outline as it was before, and as the curves last left it.
// If it is no longer as they left it (a point was moved by hand), it is taken as it stands from there on.
const EPS = 1e-6, KEYS = ['x', 'y', 'ix', 'iy', 'ox', 'oy'];
const alike = (a, b) => a === b || (!!a && !!b && a.length === b.length && a.every((n, i) => n.k === b[i].k && KEYS.every((k) => Math.abs(n[k] - b[i][k]) < EPS)));
const keyOf = (c) => (c.push && c.push.on ? c.push.on : 'body');
const pushing = (design, key) => design.curves.filter((c) => c.push && keyOf(c) === key);

// Every outline worked out again from its rest line for where the curves now are. Call it after any change to a curve.
// `only`: the curve that changed. Each pushing curve gets `push.why` when the line could not follow it.
export function settle(design, g, only = null) {
  let d = design;
  const keys = new Set(design.curves.filter((c) => c.push && (!only || c.id === only)).map(keyOf));
  for (const key of keys) {
    const target = outlinesOf(d, g).find((t) => t.key === key); if (!target) continue;
    const kept = d.rest && d.rest[key], fits = kept && alike(kept.made, target.nodes), rest = fits ? kept.nodes : target.nodes;
    const kind = target.half ? 'half' : target.closed ? 'closed' : 'open', at = (n, s) => ({ ...n, x: n.x + s * target.dx, y: n.y + s * target.dy });
    let nodes = rest.map((n) => at(n, 1)), stuck = false; const states = {};
    for (const c of pushing(d, key)) {
      // the bass half of a mirrored outline is shaped on its own side, whichever side the curve is on
      const own = target.half ? { ...c, both: false } : c, made = buildCurves([own]).map((m) => (target.half && m.at.x > 0 ? buildCurves([{ ...own, both: true }])[1] : m));
      const was = fits && c.push.state ? c.push.state : null; let why = null; const now = [];
      made.forEach((m, i) => { const r = pushLine(nodes, kind, m, { reach: c.push.reach || REACH, was: was && was[i] }); now.push({ side: r.side, at: r.at }); if (r.nodes) nodes = r.nodes; else why = r.why; });
      states[c.id] = { state: now, why }; if (why) stuck = true;
    }
    const curves = d.curves.map((c) => { if (!states[c.id]) return c; const { state, why } = states[c.id], { why: _, ...push } = c.push; return { ...c, push: { ...push, state, ...(why ? { why } : {}) } }; });
    if (stuck) { d = { ...d, curves }; if (!fits) { const { [key]: _, ...others } = d.rest || {}; d = { ...d, rest: others }; } continue; } // the line stays as it last was
    const back = nodes.map((n) => at(n, -1)), free = Object.values(states).every((q) => q.state.every((s) => s.at === null)), result = free ? rest : back;
    const { [key]: _, ...others } = d.rest || {};
    d = { ...(alike(result, target.nodes) ? d : target.put(d, result)), curves, rest: free ? others : { ...others, [key]: { nodes: rest, made: result } } };
  }
  return d;
}
// The pushed outline as it now is becomes the outline itself: nothing springs back from here.
export function keepShape(design, key) { const { [key]: _, ...rest } = design.rest || {}; return { ...design, rest }; }
// A curve taken off the drawing leaves the line in the shape it gave it.
export function removeCurve(design, id) {
  const c = design.curves.find((q) => q.id === id), d = { ...design, curves: design.curves.filter((q) => q.id !== id) };
  return c && c.push ? keepShape(d, keyOf(c)) : d;
}
