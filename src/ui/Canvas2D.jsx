import { FLOAT_BRACKET } from '../data/controls.js';
import { changeTuners } from '../model/tuners.js';
import { besideBody, dowelsOf, onTabs, withTabs } from '../model/dowels.js';
import { bindingColor } from '../data/binding.js';
import React, { useRef, useState, useEffect, useLayoutEffect, useMemo, useCallback } from 'react';
import { topoLines, grabPull, movePull, setCarve } from '../model/carve.js';
import { seatedCorner } from '../model/design.js';
import { expandOutline, flattenNodes, nodesToSvgPath, outlinePolygon, nearestOnNodes, insertNode, removeNode, setHandle, setKind } from '../core/path.js';
import { fmtLen, unitLabel } from '../core/units.js';
import { buildCurves, snapToCurves, seatOnCurve, dragEnd, dragBow } from '../model/curves.js';
import { outlinesOf, settle, removeCurve } from '../model/shaping.js';
import { PUSH_WHY } from '../model/push.js';
import PointBar from './PointBar.jsx';
import { placeHold, dropHold, holdLine } from '../model/cover.js';
import { useSize, Seg } from './widgets.jsx';
import { partFits, movePlate, removePlate, moveCavity, snapToHole, partType } from '../model/controls.js';
import { drawnLine } from '../model/bevelline.js';
import { distToPoly, nest, pointInPoly } from '../core/poly.js';
import { bellyDish, bevelPlane } from '../model/solid.js';
import { gridStep, marksFor, snapSpot, snapHandle, setSide, sideIs, smooth, straightAcross, runsOn, keepRunning } from '../model/snap.js';
import { moveEnd } from '../model/bevelsections.js';
import { asBack, bevelKeys } from '../model/backside.js';
import { pocketSpot, throughSpots } from '../model/laying.js';
import { placeScrew, dropScrew, screwsOf, screwLine, onScrewLine } from '../model/platecut.js';
import Laying, { layHint } from './Laying.jsx';
import { heelOf, buildHeel, setRed, slideEnd } from '../model/heel.js';
import { betweenPoints } from '../model/bevelsections.js';

// (written once for each shape: most of them stay the same while one line is dragged, and while the drawing is moved or zoomed)
const WRITTEN = new WeakMap();
const polyD = (p) => { if (!p || !p.length) return ''; let d = WRITTEN.get(p); if (!d) { d = 'M' + p.map((q) => `${+q.x.toFixed(3)} ${+q.y.toFixed(3)}`).join('L') + 'Z'; WRITTEN.set(p, d); } return d; };
const lineD = (p) => (p && p.length ? 'M' + p.map((q) => `${+q.x.toFixed(3)} ${+q.y.toFixed(3)}`).join('L') : '');

let obeyed = null; // the last request to show a part that was carried out
let left = null; // where the drawing was last looked at, and how big its window was

// Whether a photo is drawn longer over the headstock: a photo scaled from its nut and bridge is, until that is switched off.
export const stretched = (gh) => !!gh.image && !gh.sheet && (gh.lean === undefined ? !!gh.scaled : gh.lean);

// Where the pointer is, in the drawing's own measure. It keeps this to itself, so moving the mouse redraws one line of text.
function Whereabouts({ tell, units }) {
  const [at, setAt] = useState(null); tell.current = setAt;
  return <span>{at ? `${fmtLen(at.x, units)}, ${fmtLen(at.y, units)} ${unitLabel(units)} from centerline, scale line` : ''}</span>;
}

export default function Canvas2D({ design, settled, g, sel, setSel, edit, begin, commit, show, findings, viewCmd, ghosts, snap, back = false, setBack, lay = null, setLay, onLaid }) {
  const wrap = useRef(null), svg = useRef(null);
  const size = useSize(wrap);
  const [view, setView] = useState({ s: 1.6, tx: 400, ty: 300 });
  const tell = useRef(null), setCursor = (w) => { if (tell.current) tell.current(w); };
  const drag = useRef(null), pinned = design.tooling.regHoles || !drag.current ? design : settled || design, dowels = useMemo(() => dowelsOf(pinned), [pinned]); // (choosing their places takes a moment: while a line is dragged they stay as they were)
  const tabbed = useMemo(() => { // the edges of the dowels' tabs: what lies off the body's own edge
    if (!onTabs(pinned) || !dowels.length) return null;
    const edge = outlinePolygon(pinned.outline, 0.02), p = withTabs(pinned, edge), off = (q) => distToPoly(q, edge, true).d > 0.05;
    return p.map((a, i) => [a, p[(i + 1) % p.length]]).filter(([a, b]) => off({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 })).map(([a, b]) => `M${a.x} ${a.y}L${b.x} ${b.y}`).join('');
  }, [pinned, dowels]);
  const [guides, setGuides] = useState([]); // the lines a dragged point has settled on
  const pointers = useRef(new Map());
  const units = design.units;
  // Seen from the back the body is turned over like the page of a book: x runs the other way on screen. Everything is still
  // stored as it is seen through the body from the front, so only the three places below that turn one into the other know.
  const way = back ? -1 : 1, mirror = useRef(way);
  // (the place in the middle of the window stays in the middle as the body is turned over)
  useLayoutEffect(() => { if (mirror.current !== way) { mirror.current = way; setView((v) => ({ ...v, tx: size.w - v.tx })); } }, [way]); // eslint-disable-line
  // Which outline is being edited: the body's, or the headstock's. The headstock's is drawn flat, at its
  // true shape, starting at the nut line, so on the drawing its points sit `lift` above where they are stored.
  const headOn = !!(design.neck.head && design.neck.head.on);
  // A drawn pickguard or rout is reshaped the same way; its points are stored around its own position.
  const listKey = sel && { plate: 'plates', cavity: 'cavities', chamber: 'chambers', fhole: 'fholes' }[sel.of], item = listKey ? design[listKey].find((q) => q.id === sel.id && q.shape === 'free' && q.outline) : null;
  // The bevel's inner line is reshaped the same way too. Until it is first changed it is the line its widths give.
  // (the one around the back edge is the same thing, marked by the id 'back')
  const onBack = !!(sel && sel.of === 'bevel' && sel.id === 'back'), bk = bevelKeys(onBack), bevelMade = g[bk.made], bevelSel = !!(sel && sel.of === 'bevel' && bevelMade), eb = design.body[bk.store];
  const bevelLine = useMemo(() => (!bevelSel ? null : eb.line || drawnLine(onBack ? asBack(design) : design, bevelMade)), [bevelSel, onBack, eb.line, eb.line ? null : bevelMade]); // eslint-disable-line
  // So is the inner line of a bevel section that is a cut of its own: an open line, its two ends on the body's edge.
  const secs = design.body.bevelSections || [], sec = sel && sel.of === 'bsec' ? secs.find((q) => q.id === sel.id && q.line && q.join === 'own') : null;
  // And the neck heel's red line, across the back: it is worked out for the body on screen until it is first changed.
  const heel = heelOf(design) && g.heel && !g.heel.why ? g.heel : null, heelSel = !!(sel && sel.of === 'heel' && heel);
  // A carved top's flat middle, a closed line of its own.
  const carve = g.carve || null, topped = carve && !carve.why ? carve : null, flatSel = !!(sel && sel.of === 'flat' && carve);
  const edge = g.outline; // the edge a line of this side runs to
  const of = sel && sel.of === 'head' && headOn ? 'head' : item ? sel.of : bevelSel ? 'bevel' : sec ? 'bsec' : heelSel ? 'heel' : flatSel ? 'flat' : 'body', ofId = item ? item.id : sec ? sec.id : bevelSel && onBack ? 'back' : undefined;
  const see = show.ghost && !back && ghosts.some((gh) => gh.image && gh.visible !== false) ? 0.3 : 1; // wood is seen through while a photo is behind it
  const headY = g.neck ? g.neck.headY : g.nutY; // where the headstock begins
  const lift = of === 'head' ? headY : item ? item.y : 0, over = item ? item.x : 0;
  const cur = of === 'head' ? design.neck.head.outline : item ? item.outline : bevelSel ? bevelLine : sec ? sec.line : heelSel ? { nodes: heel.red } : flatSel ? { symmetric: false, nodes: carve.flatNodes } : design.outline;
  const sym = (of === 'body' || bevelSel) && cur.symmetric;
  const open = of === 'head' || of === 'bsec' || of === 'heel'; // an open outline has two end points: the headstock's are fixed, a section's slide along the body's edge
  const closed = !sym && !open;
  const up = (n) => (lift || over ? { ...n, x: n.x + over, y: n.y + lift } : n), down = (n) => (lift || over ? { ...n, x: n.x - over, y: n.y - lift } : n);
  const nodes = useMemo(() => cur.nodes.map(up), [cur.nodes, lift, over]);
  const stored = (ds) => (item ? ds[listKey].find((q) => q.id === ofId).outline.nodes : of === 'head' ? ds.neck.head.outline.nodes : bevelSel ? (ds.body[bk.store].line || bevelLine).nodes : sec ? ds.body.bevelSections.find((q) => q.id === ofId).line.nodes : heelSel ? buildHeel(ds).red : flatSel ? (ds.body.carve.flat || carve.flatLine).nodes : ds.outline.nodes);
  // A point of the bevel's line on the body's edge is kept there (`seat`): the bevel is nothing at that point. One taken
  // past the edge lands on it, and one dragged close to the edge settles onto it.
  const seated = (ns, was) => ns.map((n, i) => {
    if (sec && (i === 0 || i === ns.length - 1)) return n;
    if (was && was.some((q) => q === n) || (was && was[i] && was[i].x === n.x && was[i].y === n.y)) return n;
    const at = distToPoly(n, edge), { seat, ...rest } = n;
    return at.d < Math.max(1, Math.min(4, 7 / view.s)) || !pointInPoly(n, edge) ? { ...rest, x: at.x, y: at.y, seat: true } : rest;
  });
  const edgeFor = (ds, s) => expandOutline((s.side === 'back' ? asBack(ds) : ds).outline);
  const setSec = (ds, id, fn) => ({ ...ds, body: { ...ds.body, bevelSections: ds.body.bevelSections.map((q) => (q.id === id ? fn(q) : q)) } });
  const store = (ds, ns) => (flatSel ? setCarve(ds, { flat: { symmetric: false, nodes: ns } }) : heelSel ? setRed(ds, ns) : sec ? setSec(ds, ofId, (q) => ({ ...q, line: { nodes: seated(ns, q.line.nodes) } })) : bevelSel ? { ...ds, body: { ...ds.body, [bk.store]: { ...ds.body[bk.store], line: { ...(ds.body[bk.store].line || bevelLine), nodes: seated(ns, stored(ds)) } } } } : item ? { ...ds, [listKey]: ds[listKey].map((q) => (q.id === ofId ? { ...q, outline: { ...q.outline, nodes: ns } } : q)) } : of === 'head'
    ? { ...ds, neck: { ...ds.neck, head: { ...ds.neck.head, outline: { ...ds.neck.head.outline, nodes: ns } } } }
    : { ...ds, outline: { ...ds.outline, nodes: ns } });
  // drafting curves: guide lines on the drawing that an outline's points settle onto
  const curves = useMemo(() => (show.curves === false ? [] : buildCurves(design.curves)), [design.curves, show.curves]);
  const curveSel = sel && sel.kind === 'curve' ? design.curves.find((c) => c.id === sel.id) : null;
  const fixed = (i, count) => of === 'head' && (i === 0 || i === count - 1);
  // dragging cleanly: what a point can line up with, and the grid's spacing when it snaps to the grid (0 when it does not)
  const step = gridStep(snap, units), lining = !snap || snap.line;
  const markList = (i) => { const d = drag.current; if (!d || !d.marks) { const list = lining ? marksFor(g, sym ? expandOutline({ symmetric: true, nodes }) : nodes, i) : []; if (d) d.marks = list; return list; } return d.marks; };
  const pick = (extra) => (item || ofId ? { ...extra, of, id: ofId } : of === 'head' || bevelSel || heelSel || flatSel ? { ...extra, of } : extra);

  const fit = useCallback(() => {
    if (!size.w || !size.h) return;
    const b = g.bbox, ears = tabbed ? dowels : [];
    const y0 = Math.min(b.y0, ...ears.map((p) => p.y - 12)) - 18, y1 = Math.max(b.y1, g.heelY + 110) + 18, x0 = Math.min(b.x0, ...ears.map((p) => p.x - 12)) - 18, x1 = Math.max(b.x1, ...ears.map((p) => p.x + 12)) + 18;
    const s = Math.min(size.w / (x1 - x0), size.h / (y1 - y0));
    setView({ s, tx: size.w / 2 - mirror.current * ((x0 + x1) / 2) * s, ty: size.h / 2 + ((y0 + y1) / 2) * s });
  }, [size.w, size.h, g.bbox, g.heelY, tabbed, dowels]);

  const frame = (hw, y0, y1) => { if (!size.w || !size.h) return; const s = Math.min(size.w / (2 * hw), size.h / (y1 - y0)); setView({ s, tx: size.w / 2, ty: size.h / 2 + ((y0 + y1) / 2) * s }); };
  const showHead = (room = 0) => { // (room: how much of its length to leave free above it)
    if (!g.neck || !g.neck.head) return;
    frame(Math.max(40, ...g.neck.head.poly.map((p) => Math.abs(p.x))) + 30, g.nutY - 50, headY + g.neck.head.length * (1 + room) + 30);
  };
  // When the headstock's outline is picked for reshaping, bring the headstock into view.
  useEffect(() => { if (of === 'head') showHead(); }, [of]); // eslint-disable-line
  // When a panel opens or closes beside the drawing, what was in the middle stays in the middle.
  const was = useRef(null);
  useEffect(() => { const p = was.current; was.current = { w: size.w, h: size.h }; if (p && p.w && p.h && size.w) setView((v) => ({ ...v, tx: v.tx + (size.w - p.w) / 2, ty: v.ty + (size.h - p.h) / 2 })); }, [size.w, size.h]);

  // The drawing opens showing the whole guitar once; after that it comes back to where it was left, also after
  // another view (the volute, the truss rod, the 3D picture) has been on screen in its place.
  const fitted = useRef(false);
  useEffect(() => {
    if (fitted.current || !(size.w > 0)) return;
    fitted.current = true;
    if (of === 'head') showHead(); else if (viewCmd && viewCmd.n !== obeyed) obey(); else if (left) setView({ s: left.s, tx: (left.way === way ? left.tx : left.w - left.tx) + (size.w - left.w) / 2, ty: left.ty + (size.h - left.h) / 2 }); else fit();
  }, [size.w, fit]); // eslint-disable-line
  useEffect(() => { if (fitted.current && size.w > 0) left = { ...view, way, w: size.w, h: size.h }; }, [view, size.w, size.h]);
  // (a request made while the templates or the 3D picture were on screen waits until the drawing is back)
  useEffect(() => { if (viewCmd && fitted.current && viewCmd.n !== obeyed) obey(); }, [viewCmd]); // eslint-disable-line
  function obey() {
    obeyed = viewCmd.n;
    if (viewCmd.type === 'fit' || viewCmd.type === 'body') fit();
    if (viewCmd.type === 'whole') frame(Math.max(-g.bbox.x0, g.bbox.x1, 0.28 * g.nutY) + 25, Math.min(g.bbox.y0, -0.3 * g.nutY) - 25, headY + (g.neck && g.neck.head ? g.neck.head.length : 0) + 30);
    if (viewCmd.type === 'lay') { const b = g.bbox, y0 = b.y0 - 45, y1 = Math.max(b.y1, g.heelY + 130) + 35, s = Math.min(size.w / (b.w + 110), (size.h - 100) / (y1 - y0)); setView({ s, tx: size.w / 2 - b.cx * s, ty: size.h - 34 + y0 * s }); }
    if (viewCmd.type === 'head') showHead(); if (viewCmd.type === 'layhead') showHead(0.25);
    if (viewCmd.type === 'neck') frame(90, g.heelY - 30, g.nutY + 25);
    if (viewCmd.type === 'focus' && viewCmd.at) setView((v) => { const s = Math.max(v.s, 2.4); return { s, tx: size.w / 2 - mirror.current * viewCmd.at.x * s, ty: size.h / 2 + viewCmd.at.y * s }; });
  }

  const toWorld = (e) => {
    const r = svg.current.getBoundingClientRect();
    return { x: (way * (e.clientX - r.left - view.tx)) / view.s, y: -(e.clientY - r.top - view.ty) / view.s };
  };
  const S = (p) => ({ x: way * p.x * view.s + view.tx, y: -p.y * view.s + view.ty });

  const zoomAt = (cx, cy, k) => setView((v) => {
    const s = Math.max(0.25, Math.min(40, v.s * k));
    const f = s / v.s;
    return { s, tx: cx - (cx - v.tx) * f, ty: cy - (cy - v.ty) * f };
  });

  useEffect(() => {
    const el = svg.current;
    if (!el) return undefined;
    const onWheel = (e) => {
      e.preventDefault();
      const r = el.getBoundingClientRect();
      zoomAt(e.clientX - r.left, e.clientY - r.top, Math.exp(-e.deltaY * (e.ctrlKey ? 0.01 : 0.0015)));
    };
    el.addEventListener('wheel', onWheel, { passive: false });
    return () => el.removeEventListener('wheel', onWheel);
  }, []);

  /* ---------------- pointer handling ---------------- */
  // a side of the line already being shaped is picked by clicking on it
  const sideAt = (w) => { const hit = nearestOnNodes(nodes, sym ? { x: -Math.abs(w.x), y: w.y } : w, closed); return hit.seg === undefined ? -1 : hit.seg; };
  const outlineSel = (t) => (t.dataset.of ? { kind: 'outline', of: t.dataset.of, ...(t.dataset.id ? { id: t.dataset.id } : {}) } : { kind: 'outline' });
  // A line being laid down point by point (Laying.jsx): a click on empty drawing puts down the next point, a click on the
  // line laid so far puts one in between, and dragging still moves the drawing.
  const bare = lay && lay.what === 'body', laid = lay && lay.what !== 'screw' ? lay.spots : [], under = useRef(null);
  const spotAt = (w, e, i) => {
    let q = { x: w.x, y: w.y }; const last = i === undefined ? laid[laid.length - 1] : null;
    if (e.shiftKey && last) { if (Math.abs(q.x - last.x) > Math.abs(q.y - last.y)) q.y = last.y; else q.x = last.x; }
    if (step && !e.altKey) q = snapSpot(q, { step, reach: 5 / view.s });
    return (bare && !e.altKey && pocketSpot(q, design.neck, Math.min(8, Math.max(3, 10 / view.s)))) || { x: q.x, y: q.y };
  };
  // Where one of a plate's screws settles (platecut.js): at the plate's own distance from its edge; away from there, in line with the others.
  const settleScrew = (id, to, i) => {
    const made = g.plates.find((q) => q.id === id), p = design.plates.find((q) => q.id === id); if (!made || !p) return null;
    const marks = lining ? screwsOf(made).filter((q) => q.screw !== i).map((q) => ({ x: q.x, y: q.y })).flatMap((from) => [{ x: from.x, from }, { y: from.y, from }]) : [];
    return onScrewLine(screwLine(made, p.screws.inset), to, { marks, reach: Math.max(p.screws.inset, 12 / view.s), along: 5 / view.s }) || snapSpot(to, { marks, step, reach: 5 / view.s });
  };
  const putSpot = (w, e) => {
    if (lay.what === 'screw') { const at = e.altKey ? null : settleScrew(lay.id, w, -1); onLaid(at ? { x: at.x, y: at.y } : w); return; }
    const near = laid.length > 1 ? nearestOnNodes(throughSpots(laid, false), w, false) : null, between = near && near.seg !== undefined && near.d < 7 / view.s ? near.seg + 1 : laid.length;
    const q = { k: lay.corner ? 'c' : 's', ...spotAt(w, e) };
    setLay((l) => ({ ...l, spots: [...l.spots.slice(0, between), q, ...l.spots.slice(between)] }));
  };
  const onDown = (e) => {
    svg.current.setPointerCapture(e.pointerId);
    pointers.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (pointers.current.size === 2) { // start pinch
      const [a, b] = [...pointers.current.values()];
      drag.current = { kind: 'pinch', d0: Math.hypot(a.x - b.x, a.y - b.y), cx: (a.x + b.x) / 2, cy: (a.y + b.y) / 2, view };
      return;
    }
    const t = e.target.closest('[data-k]');
    const w = toWorld(e);
    if (lay) {
      const i = t && t.dataset.k === 'spot' ? +t.dataset.i : -1;
      drag.current = i >= 0 && e.button === 0 ? { kind: 'spot', i, x: e.clientX, y: e.clientY, moved: false } : { kind: 'pan', x: e.clientX, y: e.clientY, view, moved: false, keepSel: true, put: e.button === 0 }; return;
    }
    if (!t || e.button === 1 || e.button === 2) { drag.current = { kind: 'pan', x: e.clientX, y: e.clientY, view, moved: false, keepSel: e.button === 2 }; return; }
    const k = t.dataset.k, id = t.dataset.id, i = t.dataset.i !== undefined ? +t.dataset.i : undefined;
    if (k === 'outline') {
      const again = editing && (t.dataset.of || 'body') === of && t.dataset.id === ofId, seg = again ? sideAt(w) : -1;
      if (!again) setSel(outlineSel(t));
      drag.current = { kind: 'pan', x: e.clientX, y: e.clientY, view, moved: false, keepSel: true, seg }; return;
    }
    begin();
    if (k === 'curve') { const c = design.curves.find((q) => q.id === id), P = t.dataset.p; setSel({ ...(sel && sel.kind === 'curve' ? sel : { on: sel && sel.of ? { of: sel.of, id: sel.id } : null }), kind: 'curve', id }); drag.current = { kind: 'curve', id, part: P, i, w0: w, c0: c, twin: t.dataset.twin === '1', a0: Math.atan2(w.y - c.y, w.x - c.x) }; }
    else if (k === 'node') { setSel(pick({ kind: 'node', i })); drag.current = { kind: 'node', i, w0: w, n0: { ...nodes[i] } }; }
    else if (k === 'hin' || k === 'hout') { setSel(pick({ kind: 'node', i })); drag.current = { kind: k, i, n0: { ...nodes[i] } }; }
    else if (k === 'pickup') { const p = design.pickups.find((q) => q.id === id); setSel({ kind: 'pickup', id }); drag.current = { kind: 'pickup', id, w0: w, p0: { ...p } }; }
    else if (k === 'control') { const c = design.controls.find((q) => q.id === id); setSel({ kind: 'control', id }); drag.current = { kind: 'control', id, w0: w, p0: { ...c } }; }
    else if (k === 'tuner') { const t = g.neck.head.tuners[i]; setSel({ kind: 'tuner', i }); drag.current = { kind: 'tuner', t, count: g.neck.head.tuners.filter((q) => q.side === t.side).length, w0: w, tn: design.neck.head.tuners }; }
    else if (k === 'fhole' || k === 'chamber') { const list = k === 'fhole' ? 'fholes' : 'chambers', c = design[list].find((q) => q.id === id); if (!c) return; if (!(item && ofId === id)) setSel({ kind: k, id }); drag.current = { kind: 'inside', list, id, w0: w, p0: { x: c.x, y: c.y }, turned: !!e.target.dataset.twin }; }
    else if (k === 'cavity') { const c = design.cavities.find((q) => q.id === id); if (!(item && ofId === id)) setSel({ kind: 'cavity', id }); drag.current = { kind: 'cavity', id, w, p0: { ...c } }; }
    else if (k === 'plate') { const p = design.plates.find((q) => q.id === id); if (!(item && ofId === id)) setSel({ kind: 'plate', id }); drag.current = { kind: 'plate', id, w0: w, p0: { x: p.x, y: p.y } }; }
    else if (k === 'pscrew') { setSel({ kind: 'pscrew', id, i }); const h = screwsOf(g.plates.find((q) => q.id === id))[i]; drag.current = { kind: 'pscrew', id, i, w0: w, p0: { x: h.x, y: h.y } }; }
    else if (k === 'cfix') { const h = g.covers.find((q) => q.id === id).spots[i]; setSel({ kind: 'cfix', id, i }); drag.current = { kind: 'cfix', id, i, w0: w, p0: { x: h.x, y: h.y } }; }
    else if (k === 'channel') { const c = design.channels.find((q) => q.id === id); setSel({ kind: 'channel', id }); drag.current = { kind: 'channel', id, i, w0: w, p0: c.pts }; }
    else if (k === 'bsec') { const s = secs.find((q) => q.id === id); if (!sec) setSel({ kind: 'bsec', id }); drag.current = { kind: 'bsec', id, part: t.dataset.p, twin: t.dataset.twin === '1', s0: s }; if (!t.dataset.p) drag.current.kind = 'none'; }
    else if (k === 'topo' || k === 'pull') { const got = k === 'pull' ? { i, pulls: design.body.carve.pulls } : grabPull(topped, design.body.carve.pulls, w, 9 / view.s); if (got) { const p = got.pulls[got.i]; setSel({ kind: 'carve', i: got.i }); drag.current = { kind: 'pull', i: got.i, pulls: got.pulls, f: topped, w0: w, off: { x: p.x - w.x, y: p.y - w.y } }; } else drag.current = { kind: 'none' }; }
    else if (k === 'heelrib') { setSel({ kind: 'heelrib', i: id }); drag.current = { kind: 'none' }; }
    else if (k === 'neckplate') setSel({ kind: 'neckplate' });
    else if (k === 'ease') { setSel({ kind: 'neckplate' }); drag.current = { kind: 'ease', part: t.dataset.part }; }
    else if (k === 'nscrew') { setSel({ kind: 'nscrew', i }); drag.current = { kind: 'nscrew', i, w0: w, p0: g.neckScrews[i], s0: design.neck.washers.spots[i] }; }
    else if (k === 'bevel') { setSel({ kind: 'bevel', id }); drag.current = { kind: 'bevel', id, i: id === 'belly' ? t.dataset.i : i }; }
    else if (k === 'reg') { drag.current = { kind: 'reg', i }; }
  };

  const onMove = (e) => {
    const w = toWorld(e);
    setCursor(w); if (lay && under.current) under.current(w);
    if (pointers.current.has(e.pointerId)) pointers.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    const d = drag.current;
    if (!d) return;
    if (d.kind === 'pinch' && pointers.current.size >= 2) {
      const [a, b] = [...pointers.current.values()];
      const k = Math.hypot(a.x - b.x, a.y - b.y) / (d.d0 || 1);
      const r = svg.current.getBoundingClientRect();
      const cx = (a.x + b.x) / 2 - r.left, cy = (a.y + b.y) / 2 - r.top, c0x = d.cx - r.left, c0y = d.cy - r.top;
      const s = Math.max(0.25, Math.min(40, d.view.s * k)), f = s / d.view.s;
      setView({ s, tx: cx - (c0x - d.view.tx) * f, ty: cy - (c0y - d.view.ty) * f });
      return;
    }
    if (d.kind === 'pan') {
      const dx = e.clientX - d.x, dy = e.clientY - d.y;
      if (Math.abs(dx) + Math.abs(dy) > 3) d.moved = true;
      setView({ ...d.view, tx: d.view.tx + dx, ty: d.view.ty + dy });
      return;
    }
    if (d.kind === 'spot') { if (Math.abs(e.clientX - d.x) + Math.abs(e.clientY - d.y) > 3) d.moved = true; if (d.moved) { const q = spotAt(w, e, d.i); setLay((l) => ({ ...l, spots: l.spots.map((p, i) => (i === d.i ? { ...p, ...q } : p)) })); } return; }
    const T = { transient: true };
    if (d.kind === 'node') {
      let dx = w.x - d.w0.x, dy = w.y - d.w0.y;
      if (e.shiftKey) { if (Math.abs(dx) > Math.abs(dy)) dy = 0; else dx = 0; }
      if (heelSel && (d.i === 0 || d.i === nodes.length - 1)) { edit((ds) => slideEnd(ds, d.i ? 'b' : 't', w), T); return; }
      if (sec && (d.i === 0 || d.i === nodes.length - 1)) { edit((ds) => setSec(ds, ofId, (q) => moveEnd(edgeFor(ds, q), q, d.i === 0 ? 'a' : 'b', w)), T); return; }
      const loose = e.altKey, held = loose ? null : snapSpot({ x: d.n0.x + dx, y: d.n0.y + dy }, { marks: markList(d.i), step, reach: 5 / view.s });
      if (held) { if (!e.shiftKey || dx) dx = held.x - d.n0.x; if (!e.shiftKey || dy) dy = held.y - d.n0.y; }
      setGuides(held ? held.guides.filter((q) => !e.shiftKey || (q.axis === 'x' ? dx : dy)).map((q) => ({ ...q, to: { x: d.n0.x + dx, y: d.n0.y + dy } })) : []);
      edit((ds) => {
        const ns = stored(ds).slice();
        if (fixed(d.i, ns.length)) return ds; // the headstock's two ends stay on the corners of the nut
        const n = { ...d.n0, x: d.n0.x + dx, y: d.n0.y + dy };
        if (sym) { if (d.i === 0 || d.i === ns.length - 1) n.x = 0; else n.x = Math.min(n.x, -0.5); }
        if (of === 'head') n.y = Math.max(n.y, lift + 1);
        // a corner of the body dragged near the neck pocket snaps onto the pocket's edge, which is the fretboard's edge
        const seat = of === 'body' && !sym ? seatedCorner(n, ds.neck, ns.filter((q, j) => j !== d.i)) : null; // (and level with the corner across the pocket when it nearly is)
        // near a drafting curve the point settles onto it, its handles along it (hold Alt to pass by)
        const on = !seat && !e.altKey && !(sym && (d.i === 0 || d.i === ns.length - 1)) ? snapToCurves(curves, n, 8 / view.s) : null;
        const before = stored(ds), put = seat || (on && !(sym && on.x > -0.5) && !(of === 'head' && on.y < lift + 1) ? seatOnCurve(n, on) : n);
        ns[d.i] = down(put); d.was = d.was || before.map((q) => ({ ...q })); // (d.was: the line as the drag found it)
        const kept = keepRunning(ns, d.was, d.i, closed);
        return store(ds, kept.map((q, j) => (q === ns[j] ? q : { ...q })));
      }, T);
    } else if (d.kind === 'hin' || d.kind === 'hout') {
      edit((ds) => {
        const ns = stored(ds).slice();
        let base = e.altKey ? { ...d.n0, k: 'c' } : d.n0;
        let hx = w.x - base.x, hy = w.y - base.y;
        const center = sym && (d.i === 0 || d.i === ns.length - 1);
        if (center && base.k === 's') hy = 0;
        else if (!e.altKey) {
          const which = d.kind === 'hout' ? 'out' : 'in', count = nodes.length, j = which === 'out' ? (d.i + 1 < count ? d.i + 1 : closed ? 0 : -1) : d.i > 0 ? d.i - 1 : closed ? count - 1 : -1;
          const line = runsOn(nodes, d.i, which, closed) ? straightAcross(nodes, d.i, which, closed) : null;
          // beside a straight side the handle keeps running on from it; otherwise it settles level, upright or straight at the next point
          if (line) { const l = Math.max(0.5, hx * line.x + hy * line.y); hx = line.x * l; hy = line.y * l; }
          else if (lining || e.shiftKey) { const r = snapHandle({ x: hx, y: hy }, { toward: j >= 0 ? [{ x: nodes[j].x - base.x, y: nodes[j].y - base.y }] : [], step, turn: e.shiftKey }); hx = r.x; hy = r.y; }
        }
        ns[d.i] = down(setHandle(base, d.kind === 'hout' ? 'out' : 'in', hx, hy));
        return store(ds, ns);
      }, T);
    } else if (d.kind === 'bsec') {
      const p = d.twin ? { x: -w.x, y: w.y } : w, end = d.twin ? { a: 'b', b: 'a' }[d.part] || d.part : d.part;
      edit((ds) => setSec(ds, d.id, (q) => {
        if (end !== 'w') return moveEnd(edgeFor(ds, q), q, end, p);
        const side = g.outline, at = distToPoly(p, side), v = pointInPoly(p, side) ? at.d : 1;
        return { ...q, width: Math.round(Math.max(1, Math.min(200, step && !e.altKey ? Math.max(step, Math.round(v / step) * step) : v)) * 100) / 100 };
      }), T);
    } else if (d.kind === 'nscrew') {
      // it lines up with its place on the neck plate's pattern and with the other screws
      let to = { x: d.p0.x + w.x - d.w0.x, y: d.p0.y + w.y - d.w0.y }; const home = { x: d.p0.x - d.s0.x, y: d.p0.y - d.s0.y };
      const held = e.altKey ? null : snapSpot(to, { marks: lining ? [home, ...g.neckScrews.filter((q) => q.i !== d.i)].map((q) => ({ x: q.x, y: q.y, from: { x: q.x, y: q.y } })).flatMap(({ x, y, from }) => [{ x, from }, { y, from }]) : [], step, reach: 5 / view.s });
      if (held) to = held; setGuides(held ? held.guides.map((q) => ({ ...q, to: { x: to.x, y: to.y } })) : []);
      const r = (v) => Math.round(v * 100) / 100;
      edit((ds) => ({ ...ds, neck: { ...ds.neck, washers: { ...ds.neck.washers, spots: ds.neck.washers.spots.map((q, j) => (j === d.i ? { ...q, x: r(to.x - home.x), y: r(to.y - home.y) } : q)) } } }), T);
    } else if (d.kind === 'pull') {
      if (d.moved || Math.hypot(w.x - d.w0.x, w.y - d.w0.y) * view.s > 3) { d.moved = true; edit((ds) => setCarve(ds, { pulls: movePull(d.f, d.pulls, d.i, { x: w.x + d.off.x, y: w.y + d.off.y }) }), T); }
    } else if (d.kind === 'ease') {
      // (it stays on the edge of the body: the nearest place there)
      const q = distToPoly(w, g.outline), r = (v) => Math.round(v * 100) / 100; edit((ds) => ({ ...ds, neck: { ...ds.neck, plate: { ...ds.neck.plate, [d.part]: { x: r(q.x), y: r(q.y) } } } }), T);
    } else if (d.kind === 'curve') {
      const m = d.twin ? { x: -w.x, y: w.y } : w, w0 = d.twin ? { x: -d.w0.x, y: d.w0.y } : d.w0, c = d.c0; // (its mirrored twin moves it the other way)
      let next = { ...c, x: c.x + m.x - w0.x, y: c.y + m.y - w0.y };
      if (d.part === 'end') {
        // an end dragged near an outline settles onto it (hold Alt to pass by)
        let at = m, best = 8 / view.s;
        if (!e.altKey && c.type !== 'circle' && c.type !== 'ellipse') for (const t of outlinesOf(design, g)) {
          const r = nearestOnNodes(t.nodes.map((n) => ({ ...n, x: n.x + t.dx, y: n.y + t.dy })), { x: t.half ? -Math.abs(m.x) : m.x, y: m.y }, t.closed);
          if (r.d < best) { best = r.d; at = { x: t.half && m.x > 0 ? -r.x : r.x, y: r.y }; }
        }
        next = dragEnd(c, d.i, at);
      }
      else if (d.part === 'bow') next = dragBow(c, m);
      else if (d.part === 'turn') { let a = c.angle + Math.atan2(m.y - c.y, m.x - c.x) - Math.atan2(w0.y - c.y, w0.x - c.x); a = Math.atan2(Math.sin(a), Math.cos(a)); if (e.shiftKey) a = Math.round(a / (Math.PI / 12)) * (Math.PI / 12); next = { ...c, angle: a }; }
      else if (Math.abs(next.x) < 4 / view.s && (c.type === 'circle' || c.type === 'ellipse')) next.x = 0; // a circle settles on the centerline
      edit((ds) => settle({ ...ds, curves: ds.curves.map((q) => (q.id === d.id ? { ...next, push: q.push } : q)) }, g, d.id), T); // (what it pushes follows it, and springs back)
    } else if (d.kind === 'pickup') {
      const free = e.altKey || Math.abs(d.p0.x) > 0.01;
      edit((ds) => ({ ...ds, pickups: ds.pickups.map((p) => (p.id === d.id ? { ...p, y: d.p0.y + (w.y - d.w0.y), x: free ? d.p0.x + (w.x - d.w0.x) : d.p0.x } : p)) }), T);
    } else if (d.kind === 'control') {
      edit((ds) => ({ ...ds, controls: ds.controls.map((c) => (c.id === d.id ? { ...c, ...snapToHole(ds, c, d.p0.x + (w.x - d.w0.x), d.p0.y + (w.y - d.w0.y)) } : c)) }), T);
    } else if (d.kind === 'plate') {
      edit((ds) => { const p = ds.plates.find((q) => q.id === d.id); return p ? movePlate(ds, d.id, d.p0.x + (w.x - d.w0.x) - p.x, d.p0.y + (w.y - d.w0.y) - p.y) : ds; }, T);
    } else if (d.kind === 'pscrew') {
      // it settles at the distance from the edge that the plate's screws have, and slides along there in line with the others
      let to = { x: d.p0.x + w.x - d.w0.x, y: d.p0.y + w.y - d.w0.y }; if (Math.hypot(w.x - d.w0.x, w.y - d.w0.y) * view.s < 2 && !d.moved) return; d.moved = true;
      const held = e.altKey ? null : settleScrew(d.id, to, d.i);
      if (held) to = { x: held.x, y: held.y }; setGuides(held ? held.guides.map((q) => ({ ...q, to })) : []);
      edit((ds) => placeScrew(ds, g, d.id, d.i, to), T);
    } else if (d.kind === 'cfix') { // it stays on the line round the ledge
      if (Math.hypot(w.x - d.w0.x, w.y - d.w0.y) * view.s < 2 && !d.moved) return; d.moved = true;
      edit((ds) => placeHold(ds, g, d.id, d.i, { x: d.p0.x + w.x - d.w0.x, y: d.p0.y + w.y - d.w0.y }), T);
    } else if (d.kind === 'channel') {
      edit((ds) => ({ ...ds, channels: ds.channels.map((c) => (c.id === d.id ? { ...c, pts: d.p0.map((q, j) => (d.i === undefined || d.i === j ? { x: q.x + (w.x - d.w0.x), y: q.y + (w.y - d.w0.y) } : q)) } : c)) }), T);
    } else if (d.kind === 'tuner') {
      // The first hole of a row carries the row along the headstock; any other sets the spacing. Lined up with
      // the strings, a hole moves only along its string; otherwise the first and last also set their distance
      // from the centerline.
      const t = d.t, v = t.v + (w.y - d.w0.y), x = Math.abs(t.x + (w.x - d.w0.x)), r = (q) => Math.round(q * 100) / 100, patch = {};
      if (t.n === 1) patch.first = r(Math.max(10, Math.min(300, v))); else patch.pitch = r(Math.max(12, Math.min(80, (v - d.tn.first) / (t.n - 1))));
      if (!t.aligned) { const count = d.count; if (t.n === 1) patch.inFirst = r(Math.min(90, x)); if (t.n === count) patch.inLast = r(Math.min(90, x)); }
      edit((ds) => ({ ...ds, neck: { ...ds.neck, head: changeTuners(ds.neck.head, patch, g.strings, ds.neck.nutWidth) } }), T);
    } else if (d.kind === 'inside') { // a chamber or a sound hole (its twin, across the centerline, moves the other way)
      const r = (v) => Math.round(v * 100) / 100, x = r(d.p0.x + (w.x - d.w0.x) * (d.turned ? -1 : 1)), y = r(d.p0.y + w.y - d.w0.y);
      edit((ds) => ({ ...ds, [d.list]: ds[d.list].map((q) => (q.id === d.id ? { ...q, x, y } : q)) }), T);
    } else if (d.kind === 'cavity') {
      const mx = w.x - d.w.x, my = w.y - d.w.y; d.w = w;
      edit((ds) => moveCavity(ds, d.id, mx, my), T);
    } else if (d.kind === 'bevel' && d.id === 'belly') {
      // the bowl: its middle moves it, the end square sets its length and turns it, the side square sets its reach
      edit((ds) => {
        const b = ds.contours.belly, vx = w.x - b.x, vy = w.y - b.y;
        let next = b;
        if (d.i === 'c') next = { ...b, x: w.x, y: w.y };
        else if (d.i === 'l') {
          let ang = Math.atan2(-vx, vy);
          if (Math.abs(ang) < 0.035) ang = 0; // within 2 degrees, settle parallel to the centerline
          next = { ...b, len: Math.max(20, 2 * Math.hypot(vx, vy)), angle: ang };
        } else if (d.i === 'w') next = { ...b, reach: Math.max(5, Math.abs(vx * Math.cos(b.angle || 0) + vy * Math.sin(b.angle || 0))) };
        return { ...ds, contours: { ...ds.contours, belly: next } };
      }, T);
    } else if (d.kind === 'bevel') {
      edit((ds) => ({ ...ds, contours: { ...ds.contours, [d.id]: { ...ds.contours[d.id], ['x' + d.i]: w.x, ['y' + d.i]: w.y } } }), T);
    } else if (d.kind === 'reg') {
      edit((ds) => ({ ...ds, tooling: { ...ds.tooling, regHoles: dowelsOf(ds).map((r, j) => (j === d.i ? (onTabs(ds) ? besideBody(ds, g.outline, w) : { x: w.x, y: w.y }) : r)) } }), T);
    }
  };

  const onUp = (e) => {
    pointers.current.delete(e.pointerId);
    const d = drag.current;
    drag.current = null; setGuides([]);
    if (!d) return;
    if (d.put && !d.moved && lay) { putSpot(toWorld(e), e); return; }
    if (d.kind === 'spot') {
      if (d.moved) return;
      if (d.i === 0 && laid.length > 2 && ['body', 'plate'].includes(lay.what)) { onLaid(); return; }
      setLay((l) => ({ ...l, spots: l.spots.map((p, i) => (i === d.i ? { ...p, k: p.k === 'c' ? 's' : 'c' } : p)) })); return;
    }
    if (d.kind === 'pan' && !d.moved && d.seg >= 0) { setSel(pick({ kind: 'span', i: d.seg })); return; }
    if (d.kind === 'pan') { if (!d.moved && !d.keepSel) setSel(null); return; }
    if (d.kind !== 'pinch') commit();
  };

  const onDouble = (e) => {
    if (lay) return;
    // the pointer is captured by the drawing while a button is down, so look up what is under it
    const el = document.elementFromPoint(e.clientX, e.clientY);
    const t = el && el.closest ? el.closest('[data-k]') : null;
    if (!t) { fit(); return; }
    if (t.dataset.k !== 'outline') return;
    const w = toWorld(e);
    if ((t.dataset.of || 'body') !== of || t.dataset.id !== ofId) { setSel(outlineSel(t)); return; }
    const hit = nearestOnNodes(nodes, sym ? { x: -Math.abs(w.x), y: w.y } : w, closed);
    if (hit.seg === undefined) return;
    addPoint(hit.seg, hit.t);
  };
  function addPoint(seg, t) {
    const hit = { seg, t };
    const r = insertNode(nodes, hit.seg, hit.t, closed);
    begin();
    if (bevelSel) { // it takes the depth of its neighbors, and the edge between two that lie on it
      const a = nodes[hit.seg], b = nodes[(hit.seg + 1) % nodes.length], deep = (q) => (q.bd === undefined ? eb.drop : q.bd), n = r.nodes[r.index];
      if (a.bd !== undefined || b.bd !== undefined) n.bd = Math.round((deep(a) + (deep(b) - deep(a)) * hit.t) * 100) / 100;
      if (a.seat && b.seat) { const at = distToPoly(n, edge); n.x = at.x; n.y = at.y; n.seat = true; }
    }
    if (sec) { const { seat, ...n } = r.nodes[r.index]; r.nodes[r.index] = { ...n, ...betweenPoints(sec, nodes[hit.seg], nodes[hit.seg + 1], hit.t) }; }
    edit((ds) => store(ds, r.nodes.map(down)));
    commit();
    setSel(pick({ kind: 'node', i: r.index }));
  }

  const onKey = (e) => {
    if (lay) {
      if (e.key === 'Enter' && lay.what !== 'screw') { e.preventDefault(); onLaid(); }
      if ((e.key === 'Backspace' || e.key === 'Delete') && laid.length) { e.preventDefault(); setLay((l) => ({ ...l, spots: l.spots.slice(0, -1) })); }
      return;
    }
    if (!sel) return;
    const step = e.shiftKey ? 5 : 0.5;
    const dir = { ArrowLeft: [-way, 0], ArrowRight: [way, 0], ArrowUp: [0, 1], ArrowDown: [0, -1] }[e.key];
    const del = e.key === 'Delete' || e.key === 'Backspace';
    if (!dir && !del) return;
    e.preventDefault();
    // work out the change from the design as drawn, then apply it as one undo step
    let next = null, nextSel;
    if (sel.kind === 'node') {
      const end = (sec || heelSel) && (sel.i === 0 || sel.i === nodes.length - 1);
      const isCenter = sym && (sel.i === 0 || sel.i === nodes.length - 1);
      const isFixed = fixed(sel.i, nodes.length);
      if (del) {
        if (isCenter || isFixed || end || nodes.length <= 3) return;
        next = store(design, removeNode(cur.nodes, sel.i));
        nextSel = pick({ kind: 'outline' });
      } else {
        if (isFixed || end) return;
        next = store(design, cur.nodes.map((n, i) => (i === sel.i ? { ...n, x: isCenter ? 0 : (sym ? Math.min(n.x + dir[0] * step, -0.5) : n.x + dir[0] * step), y: n.y + dir[1] * step } : n)));
      }
    } else if (sel.kind === 'pscrew') {
      const h = screwsOf(g.plates.find((q) => q.id === sel.id))[sel.i]; if (!h) return;
      if (del) { next = dropScrew(design, g, sel.id, sel.i); nextSel = { kind: 'plate', id: sel.id }; } else next = placeScrew(design, g, sel.id, sel.i, { x: h.x + dir[0] * step, y: h.y + dir[1] * step });
    } else if (sel.kind === 'cfix') {
      const h = (g.covers.find((q) => q.id === sel.id) || { spots: [] }).spots[sel.i]; if (!h) return;
      if (del) { next = dropHold(design, g, sel.id, sel.i); nextSel = { kind: 'cavity', id: sel.id }; } else next = placeHold(design, g, sel.id, sel.i, { x: h.x + dir[0] * step, y: h.y + dir[1] * step });
    } else if (sel.kind === 'carve') {
      const ps = design.body.carve.pulls, p = ps[sel.i]; if (!p || !topped) return;
      if (del) { next = setCarve(design, { pulls: ps.filter((_, i) => i !== sel.i) }); nextSel = { kind: 'carve' }; } else next = setCarve(design, { pulls: movePull(topped, ps, sel.i, { x: p.x + dir[0] * step, y: p.y + dir[1] * step }) });
    } else if (sel.kind === 'plate' && del) { next = removePlate(design, sel.id); nextSel = null; }
    else if (sel.kind === 'plate') next = movePlate(design, sel.id, dir[0] * step, dir[1] * step);
    else if (sel.kind === 'bsec' && del) { next = { ...design, body: { ...design.body, bevelSections: secs.filter((q) => q.id !== sel.id) } }; nextSel = null; }
    else if (sel.kind === 'cavity' && !del) next = moveCavity(design, sel.id, dir[0] * step, dir[1] * step);
    else if (sel.kind === 'channel' && !del) next = { ...design, channels: design.channels.map((c) => (c.id === sel.id ? { ...c, pts: c.pts.map((q) => ({ x: q.x + dir[0] * step, y: q.y + dir[1] * step })) } : c)) };
    else {
      const key = { pickup: 'pickups', control: 'controls', cavity: 'cavities', channel: 'channels', curve: 'curves', fhole: 'fholes', chamber: 'chambers' }[sel.kind];
      if (!key) return;
      if (del && key === 'curves') { next = removeCurve(design, sel.id); nextSel = null; }
      else if (del) { next = { ...design, [key]: design[key].filter((q) => q.id !== sel.id) }; nextSel = null; }
      else next = { ...design, [key]: design[key].map((q) => (q.id === sel.id ? { ...q, x: q.x + dir[0] * step, y: q.y + dir[1] * step } : q)) };
      if (key === 'curves' && !del) next = settle(next, g, sel.id);
    }
    begin();
    edit(() => next);
    commit();
    if (nextSel !== undefined) setSel(nextSel);
  };

  /* ---------------- drawing ---------------- */
  const full = useMemo(() => expandOutline(design.outline), [design.outline]);
  const outlineD = useMemo(() => nodesToSvgPath(full, true), [full]);
  // from the back the wood ends at the back's own outline; past it on each side is the thin wing of the front
  const world = `translate(${view.tx} ${view.ty}) scale(${way * view.s} ${-view.s})`;
  const nodeSel = sel && sel.kind === 'node' ? sel.i : -1;
  const editing = !lay && sel && (sel.kind === 'outline' || sel.kind === 'node' || sel.kind === 'span');
  // the picked side of the line, between two of its points
  const side = sel && sel.kind === 'span' && sel.i < nodes.length && (closed || sel.i < nodes.length - 1) ? [nodes[sel.i], nodes[(sel.i + 1) % nodes.length]] : null, sideNow = side ? sideIs(nodes, sel.i, closed) : null;
  const isEnd = (i) => open && (i === 0 || i === nodes.length - 1);
  const makeSide = (how) => {
    const made = setSide(nodes, sel.i, closed, how, { fixed: isEnd, center: (i) => sym && (i === 0 || i === nodes.length - 1), step }); if (!made) return;
    begin(); edit((ds) => store(ds, made.map((n, i) => (n.x === nodes[i].x && n.y === nodes[i].y && n.ix === nodes[i].ix && n.iy === nodes[i].iy && n.ox === nodes[i].ox && n.oy === nodes[i].oy ? cur.nodes[i] : down(n))))); commit();
  };

  // grid lines for the visible area
  const grid = useMemo(() => {
    if (!(show.grid || step) || !size.w) return null;
    // (snapping to the grid, the lines shown are the ones it snaps to, as far as they can be told apart)
    let minor = units === 'mm' ? 10 : 25.4 / 2; const major = units === 'mm' ? 50 : 25.4 * 2;
    if (step) minor = [step, ...(units === 'mm' ? [5, 10] : [25.4 / 8, 25.4 / 4, 25.4 / 2])].find((v) => v >= step - 1e-9 && view.s * v >= 7) || major;
    const e0 = (-way * view.tx) / view.s, e1 = (way * (size.w - view.tx)) / view.s, x0 = Math.min(e0, e1), x1 = Math.max(e0, e1), y1 = view.ty / view.s, y0 = -(size.h - view.ty) / view.s;
    const gap = view.s * minor < 7 ? major : minor;
    let dm = '', dM = '';
    for (let x = Math.ceil(x0 / gap) * gap; x <= x1; x += gap) { const seg = `M${x} ${y0}V${y1}`; if (Math.abs(x / major - Math.round(x / major)) < 1e-6) dM += seg; else dm += seg; }
    for (let y = Math.ceil(y0 / gap) * gap; y <= y1; y += gap) { const seg = `M${x0} ${y}H${x1}`; if (Math.abs(y / major - Math.round(y / major)) < 1e-6) dM += seg; else dm += seg; }
    return { dm, dM };
  }, [show.grid, step, view, size.w, size.h, units, way]);

  // the arm bevel's line: right across the body, or between its squares when the cut is kept there
  // the headstock's outline, flat and at its true shape, standing on the nut line
  const headD = useMemo(() => (g.neck && g.neck.head ? nodesToSvgPath(g.neck.head.nodes.map((n) => ({ ...n, y: n.y + headY })), false) + 'Z' : ''), [g.neck, headY]);
  // the neck between the nut line and the headstock, where its top is still level
  const levelD = headD ? `M${-g.neckHalf(g.nutY)} ${g.nutY}L${-g.neckHalf(headY)} ${headY}H${g.neckHalf(headY)}L${g.neckHalf(g.nutY)} ${g.nutY}Z` : '';
  const armLine = useMemo(() => { const m = bevelPlane(design.contours.arm, g.outline, g.centroid); return m ? m.ends : null; }, [design.contours.arm, g.outline, g.centroid]);
  // where the belly cut's three squares sit: its middle, the end of its length, and its reach toward the body
  const bellyHandles = useMemo(() => {
    const b = design.contours.belly;
    if (!b.on) return null;
    const ang = b.angle || 0, ux = Math.cos(ang), uy = Math.sin(ang);
    const toward = ((g.centroid.x - b.x) * ux + (g.centroid.y - b.y) * uy) >= 0 ? 1 : -1;
    return { c: { x: b.x, y: b.y }, l: { x: b.x - uy * (b.len / 2), y: b.y + ux * (b.len / 2) }, w: { x: b.x + ux * b.reach * toward, y: b.y + uy * b.reach * toward } };
  }, [design.contours.belly, g.centroid]);
  const bellyEdge = useMemo(() => { const d = bellyDish(design.contours.belly); return d ? d.ellipse(1, 144) : null; }, [design.contours.belly]);
  const tuners = g.neck && g.neck.head ? g.neck.head.tuners : [];
  const fits = useMemo(() => new Map(partFits(design, g).map((f) => [f.id, f])), [design, g]);
  const badFit = (id) => { const f = fits.get(id); return !!f && (f.offPlate || f.open || f.gap < -0.005 || f.under < -0.005); };
  const cutK = (c) => ({ cavity: 'cavity', pickup: 'pickup', channel: 'channel', fhole: 'fhole' }[c.kind]);
  // the picked part's distance to the two nearest others, center to center
  // every bevel section as it lies on the body: the stretch of edge it covers and its inner line there
  const bevelViews = useMemo(() => [back ? g.backEdge : g.bevelEdge, ...(back ? g.backParts : g.bevelParts)].filter((e) => e && !e.heel).flatMap((e) => e.views).map((v) => ({ ...v, back })), [back, g.bevelEdge, g.bevelParts, g.backEdge, g.backParts]);
  const picked = sel && sel.kind === 'control' ? design.controls.find((c) => c.id === sel.id) : null;
  const mates = picked ? design.controls.filter((c) => c !== picked).map((c) => ({ c, far: Math.hypot(c.x - picked.x, c.y - picked.y) })).sort((a, b) => a.far - b.far).slice(0, 2) : [];
  const channelSel = sel && sel.kind === 'channel' ? design.channels.find((c) => c.id === sel.id) : null;
  const selNode = nodeSel >= 0 ? nodes[nodeSel] : null;
  const selNodeScreen = selNode ? S(selNode) : null;
  // what the bar with the point's buttons keeps off: the line being shaped, every point on it and the picked one's
  // handles, and, when there is room, the other lines the shape is judged against
  const barLines = selNode ? [[...flattenNodes(sym ? expandOutline(cur) : nodes, !open, 0.2)].map(S)].map((l) => (open ? l : [...l, l[0]])) : [];
  const barPoints = selNode ? [...nodes.map(S), S({ x: selNode.x + selNode.ix, y: selNode.y + selNode.iy }), S({ x: selNode.x + selNode.ox, y: selNode.y + selNode.oy })] : [];
  const barOthers = selNode && of !== 'body' && of !== 'head' ? [[...g.outline, g.outline[0]].map(S)] : selNode && g.bevelEdge ? [[...g.bevelEdge.innerPoly, g.bevelEdge.innerPoly[0]].map(S)] : [];
  const isCenterNode = (i) => (sym || open) && (i === 0 || i === nodes.length - 1);
  // the heel's yellow lines: the three that carry its curve, and enough of the rest between them to show how it runs
  const topo = useMemo(() => (topped && !back ? topoLines(topped) : []), [topped, back]), onCarve = !!topped && !!sel && (sel.kind === 'carve' || sel.of === 'flat');
  const ribPick = sel && sel.kind === 'heelrib' ? sel.i : null, heelRibs = useMemo(() => {
    if (!heel) return []; const out = []; let last = null;
    heel.outer.forEach((o, i) => { if (!(heel.widths[i] > 3)) return; const a = heel.inner[i], k = heel.spot[i], r = { i, k, a: { x: a.x, y: a.y }, o: { x: o.x, y: o.y } }; if (k) { if (last && !last.k && Math.hypot(last.a.x - a.x, last.a.y - a.y) < 5) out.pop(); } else if (last && Math.hypot(last.a.x - a.x, last.a.y - a.y) < 5) return; out.push(r); last = r; });
    return out;
  }, [heel]);
  // problems worth a mark when the body is seen from the back: those of its screws and heel, and of what is cut into the back
  const onTheBack = (f) => ['washers', 'heel', 'neckplate'].includes(f.ref) || g.cuts.some((c) => c.side === 'back' && c.ref && c.ref === f.ref);
  const NS = { vectorEffect: 'non-scaling-stroke' };

  // A photo of a guitar shows a headstock that lies back shorter than it is, by the cosine of its angle. The headstock is
  // drawn here flat, at its true length, so the photo is drawn that much longer from where the angle begins.
  const lean = g.neck && g.neck.head && g.neck.head.ang > 0 ? 1 / Math.cos(g.neck.head.ang) : 1;
  const photoAt = (gh) => {
    const img = <g transform={`translate(${gh.x || 0} ${gh.y || 0}) rotate(${gh.rot || 0}) scale(1 -1)`}><image href={gh.image} x={-gh.w / 2} y={-(gh.w * gh.aspect) / 2} width={gh.w} height={gh.w * gh.aspect} preserveAspectRatio="none" /></g>;
    if (lean === 1 || !stretched(gh)) return img;
    return <><g clipPath="url(#belowhead)">{img}</g><g clipPath="url(#abovehead)" data-k="photo-head"><g transform={`translate(0 ${headY}) scale(1 ${lean}) translate(0 ${-headY})`}>{img}</g></g></>;
  };

  const hint = lay ? layHint(lay) : side ? 'This side is picked: make it straight, level or upright with the buttons · click another side or point'
    : editing
    ? (of === 'head' ? 'Headstock, drawn flat at its true shape · drag points and handles · double-click its outline to add a point · its two ends stay on the neck'
      : bevelSel ? 'Drag points and handles · double-click the line to add a point · a point on the body’s edge takes the bevel to nothing there'
      : flatSel ? 'Drag points and handles to shape the flat middle · double-click its line to add a point · keep it clear of the body’s edge'
      : heelSel ? 'Drag the red line’s points and handles · its two ends slide along the edge of the body · click a yellow line to change its curve'
      : sec ? 'Drag points and handles · double-click the line to add a point · its two ends slide along the body’s edge'
      : item ? `Drag points and handles · double-click its outline to add a point · drag inside it to move ${of === 'plate' ? 'the plate and its parts' : { chamber: 'the chamber', fhole: 'the hole' }[of] || 'the rout'}`
      : 'Drag points and handles · double-click the outline to add a point · Delete removes the selected point')
    : curveSel && curveSel.push && curveSel.push.why ? PUSH_WHY[curveSel.push.why]
    : curveSel && curveSel.push ? 'Drag it against the line to push it · drag it back and the line springs back · squares: its ends · diamond: bows it · circle: turns it'
    : curveSel ? 'Drag it to move it · squares: its ends, which settle on an outline · diamond: bows it · circle: turns it'
    : sel && sel.kind === 'bsec' ? 'Drag the two squares along the edge to set where the section begins and ends · drag the diamond to set its width'
    : sel && sel.kind === 'carve' ? 'Drag any blue line · yellow dots are places you have pulled, and Delete lets one spring back · click the red line to reshape the flat middle'
    : sel && sel.kind === 'heelrib' ? 'Shape this yellow line in the side view on the left · click the red line to move it'
    : sel && sel.kind === 'nscrew' ? (design.neck.plate.on ? 'Drag the screw · the plate is drawn round all four ·' : 'Drag the washer to move its screw ·') + ' it lines up with its first place and with the other screws · hold Alt to pass by'
    : sel && sel.kind === 'tuner' ? 'Drag the first hole to move the row along · drag any other to change the spacing'
    : sel && sel.kind === 'control' ? 'Drag it, or type its exact place in the panel · dashes show its body behind the panel · arrow keys nudge'
    : sel && sel.kind === 'cfix' ? 'Drag it along the ledge · Delete removes it'
    : sel && sel.kind === 'pscrew' ? 'Drag the screw along the dashed line · every screw on it is the same distance from the edge · Delete removes it · hold Alt to pass by'
    : sel && sel.kind === 'plate' ? 'Drag it and its parts go along · “Reshape its outline” in the panel gives it points · arrow keys nudge'
    : sel && sel.kind === 'channel' ? 'Drag the squares at its ends and bends · drag the channel to move it'
    : sel && sel.kind === 'pickup' ? 'Drag along the strings · hold Alt to move sideways · arrow keys nudge'
      : back ? 'The back, as you see it with the body turned over · click a line to edit it · drag empty space to pan · scroll to zoom'
      : 'Click the outline to edit its shape · drag parts to move them · drag empty space to pan · scroll to zoom';

  // (while the carve is being shaped its lines lie over the cavities and parts, so they can be taken hold of anywhere)
  const carveLines = <>
          {!back && topped && topo.map(({ d, lines }) => lines.map((l, i) => <g key={'topo' + d + i}><path d={lineD(l)} data-k="topoline" stroke="var(--ghost)" strokeWidth={onCarve ? 1.5 : 1} opacity={onCarve ? 1 : 0.55} fill="none" {...NS} style={{ pointerEvents: 'none' }} />{onCarve && <path d={lineD(l)} data-k="topo" stroke="transparent" strokeWidth="13" fill="none" {...NS} style={{ cursor: 'move' }} />}</g>))}
          {!back && carve && <path d={nodesToSvgPath(carve.flatNodes, true)} data-k="flatline" stroke={carve.why || onCarve || flatSel ? 'var(--torch)' : 'var(--brass)'} strokeWidth="1.5" strokeDasharray={onCarve || flatSel ? undefined : '6 4'} fill="none" {...NS} style={{ pointerEvents: 'none' }} />}
          {!back && carve && onCarve && <path d={nodesToSvgPath(carve.flatNodes, true)} data-k="outline" data-of="flat" stroke="transparent" strokeWidth="14" fill="none" {...NS} style={{ cursor: 'pointer' }} />}
          {!back && topped && onCarve && design.body.carve.pulls.map((p, i) => <circle key={'pull' + i} data-k="pull" data-i={i} cx={p.x} cy={p.y} r={(sel.i === i ? 6 : 4.5) / view.s} fill={sel.i === i ? 'var(--yellow)' : 'var(--forge)'} stroke="var(--yellow)" strokeWidth="2" {...NS} style={{ cursor: 'move' }} />)}
  </>;
  return (
    <div ref={wrap} style={{ position: 'absolute', inset: 0 }}>
      <svg ref={svg} className="draw" tabIndex={0} role="application" aria-label="Guitar drawing. Click the outline to edit it; drag parts to move them."
        onContextMenu={(e) => e.preventDefault()} onPointerDown={onDown} onPointerMove={onMove} onPointerUp={onUp} onPointerCancel={onUp} onDoubleClick={onDouble} onKeyDown={onKey}
        onPointerLeave={() => setCursor(null)} style={{ cursor: drag.current && drag.current.kind === 'pan' ? 'grabbing' : 'default' }}>
        <g transform={world} fill="none" strokeLinejoin="round" strokeLinecap="round">
          {grid && <><path d={grid.dm} stroke="var(--grid)" strokeWidth="1" {...NS} /><path d={grid.dM} stroke="var(--grid2)" strokeWidth="1" {...NS} /></>}

          {show.ghost && !back && ghosts.map((gh) => gh.visible !== false && (
            gh.image
              ? <g key={gh.id} opacity={gh.opacity ?? 0.5} style={{ pointerEvents: 'none' }}>{photoAt(gh)}</g>
              : <g key={gh.id} opacity={gh.opacity ?? 0.6} style={{ pointerEvents: 'none' }}>
                  {gh.polys.map((p, i) => <path key={i} d={gh.closedFlags && gh.closedFlags[i] === false ? lineD(p) : polyD(p)} stroke="var(--ghost)" strokeWidth="1.2" strokeDasharray="5 4" {...NS} />)}
                </g>
          ))}

          <g style={bare ? { display: 'none' } : undefined}>{/* (put away while a new body is laid down over a photo) */}
          {/* from the back the neck runs under the body as far as its heel */}
          {back && show.neck && <path data-k="neck-behind" d={`M${-g.neckHalf(g.nutY)} ${g.nutY}L${-g.neckHalf(g.heelY)} ${g.heelY}H${g.neckHalf(g.heelY)}L${g.neckHalf(g.nutY)} ${g.nutY}Z`} fill="var(--board)" stroke="var(--bone-dim)" strokeWidth="1" {...NS} style={{ pointerEvents: 'none' }} />}
          <path d={outlineD} fill={'var(--body)'} fillOpacity={see} stroke="none" />

          {show.cavities && g.cuts.filter((c) => c.side === 'back').map((c) => (
            <path key={c.id} d={polyD(c.poly)} data-k={cutK(c)} data-id={c.ref}
              stroke={sel && sel.id === c.ref ? 'var(--torch)' : 'var(--brass-dim)'} strokeWidth={sel && sel.id === c.ref ? 2 : 1.3} strokeDasharray={back ? undefined : '6 4'} fill={back ? 'var(--cut)' : 'var(--cutback)'} {...NS}
              style={{ cursor: cutK(c) ? 'move' : 'default' }} />
          ))}

          <path d={outlineD} stroke={editing && of === 'body' ? 'var(--torch)' : 'var(--bone)'} strokeWidth={editing && of === 'body' ? 1.8 : 1.6} {...NS} style={{ pointerEvents: 'none' }} />
          {levelD && <path data-k="level" d={levelD} fill="var(--body)" stroke="var(--bone)" strokeWidth="1.4" {...NS} style={{ pointerEvents: 'none' }} />}
          {headD && !(lay && lay.what === 'head') && <path d={headD} fill="var(--body)" fillOpacity={see} stroke={editing && of === 'head' ? 'var(--torch)' : 'var(--bone)'} strokeWidth={editing && of === 'head' ? 1.8 : 1.4} {...NS} style={{ pointerEvents: 'none' }} />}
          {g.clamp && <path data-k="neck-end" d={`M${-g.neckHalf(g.nutY)} ${g.nutY}L${-g.neckHalf(g.clamp.to)} ${g.clamp.to}H${g.neckHalf(g.clamp.to)}L${g.neckHalf(g.nutY)} ${g.nutY}`} fill="none" stroke="var(--bone)" strokeWidth="1.6" {...NS} style={{ pointerEvents: 'none' }} />}
          {!back && g.clamp && <path data-k="clamp" d={polyD(g.clamp.poly)} fill="var(--steel)" fillOpacity=".35" stroke="var(--steel)" strokeWidth="1.2" {...NS} style={{ pointerEvents: 'none' }} />}
          {!back && g.nut && <path data-k="board-past-nut" d={'M' + g.nut.board.map((q) => `${q.x} ${q.y}`).join('L') + 'Z'} fill="none" stroke="var(--bone)" strokeWidth="1" opacity=".55" {...NS} style={{ pointerEvents: 'none' }} />}
          {!back && g.nut && <path data-k="nut" d={'M' + g.nut.poly.map((q) => `${q.x} ${q.y}`).join('L') + 'Z'} fill="var(--bone)" fillOpacity=".85" stroke="var(--bone)" strokeWidth="1" {...NS} style={{ pointerEvents: 'none' }} />}
          {!back && g.truss && g.truss.ready && [g.truss.channel, g.truss.access && g.truss.access.poly].filter(Boolean).map((poly, i) => <path key={'truss' + i} data-k="truss" d={'M' + poly.map((q) => `${q.x} ${q.y}`).join('L') + 'Z'} fill="none" stroke={(g.truss.under && g.truss.under.t <= 0) || g.truss.beside <= 0 ? 'var(--torch)' : 'var(--bone)'} strokeWidth="1" strokeDasharray="5 3" opacity=".8" {...NS} style={{ pointerEvents: 'none' }} />)}
          {!back && g.truss && g.truss.adjuster && <path data-k="truss-part" d={'M' + g.truss.adjuster.poly.map((q) => `${q.x} ${q.y}`).join('L') + 'Z'} fill="rgba(154,160,166,.35)" stroke="var(--steel)" strokeWidth="1" {...NS} style={{ pointerEvents: 'none' }} />}
          {headD && <path d={headD} stroke="transparent" strokeWidth="14" fill="none" {...NS} data-k="outline" data-of="head" style={{ cursor: 'pointer' }} />}
          {/* (where the bevel has run out to nothing the two lines are one: whichever is being reshaped is on top) */}
          {(() => { const grabs = [<path key="o" d={outlineD} stroke="transparent" strokeWidth="14" {...NS} data-k="outline" style={{ cursor: 'pointer' }} />,
            ...[back ? [g.backEdge, true] : [g.bevelEdge, false]].map(([made, under]) => made && <path key={'b' + under} d={bevelSel && under === onBack ? nodesToSvgPath(sym ? expandOutline(cur) : cur.nodes, true) : polyD(made.innerPoly)} stroke="transparent" strokeWidth="12" fill="none" {...NS} data-k="outline" data-of="bevel" data-id={under ? 'back' : undefined} style={{ cursor: 'pointer' }} />)]; return editing && of === 'body' ? grabs.reverse() : grabs; })()}
          {bevelViews.map((v) => (sec && v.id === ofId && !v.twin ? null : <path key={'bsg' + v.id + v.twin} d={lineD(v.line)} data-k="bsec" data-id={v.id} stroke="transparent" strokeWidth="12" fill="none" {...NS} style={{ cursor: 'pointer' }} />))}
          {sec && <path d={nodesToSvgPath(cur.nodes, false)} stroke="transparent" strokeWidth="12" fill="none" {...NS} data-k="outline" data-of="bsec" data-id={ofId} style={{ cursor: 'pointer' }} />}
          {back && heel && <g data-k="heel3" style={{ pointerEvents: 'none' }}>
            <path d={polyD([...heel.green, ...flattenNodes(heel.red, false, 0.05).slice().reverse()])} fill="var(--yellow)" fillOpacity=".1" />
            {heelRibs.map((r) => <path key={r.i} data-k={r.k ? 'yellow' : undefined} data-i={r.k || undefined} d={lineD([r.a, r.o])} stroke="var(--yellow)" strokeWidth={r.k ? (ribPick === r.k ? 4 : 2.6) : 1} opacity={r.k ? 1 : 0.6} {...NS} />)}
            <path data-k="green" d={lineD(heel.green)} stroke="var(--green)" strokeWidth="3" strokeLinejoin="round" fill="none" {...NS} />
            <path data-k="red" d={nodesToSvgPath(heel.red, false)} stroke="var(--red)" strokeWidth={heelSel ? 2.6 : 2.2} fill="none" {...NS} />
          </g>}
          {back && heel && <path d={nodesToSvgPath(heel.red, false)} stroke="transparent" strokeWidth="16" fill="none" {...NS} data-k="outline" data-of="heel" style={{ cursor: 'pointer' }} />}
          {back && heelRibs.filter((r) => r.k).map((r) => <path key={'hr' + r.k} d={lineD([{ x: r.a.x + (r.o.x - r.a.x) * 0.15, y: r.a.y + (r.o.y - r.a.y) * 0.15 }, { x: r.a.x + (r.o.x - r.a.x) * 0.88, y: r.a.y + (r.o.y - r.a.y) * 0.88 }])} stroke="transparent" strokeWidth="16" fill="none" {...NS} data-k="heelrib" data-id={r.k} style={{ cursor: 'pointer' }} />)}
          {side && <path data-k="span" d={`M${side[0].x} ${side[0].y}C${side[0].x + side[0].ox} ${side[0].y + side[0].oy} ${side[1].x + side[1].ix} ${side[1].y + side[1].iy} ${side[1].x} ${side[1].y}`} stroke="var(--torch)" strokeWidth="4" opacity=".55" fill="none" {...NS} style={{ pointerEvents: 'none' }} />}
          {!(lay && lay.what === 'head') && tuners.map((t, i) => (
            <g key={'tuner' + i} data-k="tuner" data-i={i} style={{ cursor: 'move' }}>
              <circle cx={t.x} cy={t.v + headY} r={t.d / 2} fill="var(--ink)" stroke={sel && sel.kind === 'tuner' && sel.i === i ? 'var(--torch)' : t.gap < 0 ? 'var(--torch)' : 'var(--bone)'} strokeWidth="1" {...NS} />
              <circle data-k="post" cx={t.x} cy={t.v + headY} r={t.post} fill="rgba(154,160,166,.35)" stroke="var(--steel)" strokeWidth="1" {...NS} style={{ pointerEvents: 'none' }} />
            </g>
          ))}

          {!onCarve && carveLines}
          {!back && armLine && <path d={`M${armLine[0].x} ${armLine[0].y}L${armLine[1].x} ${armLine[1].y}`} data-k="armline" stroke="var(--ghost)" strokeWidth="1.4" strokeDasharray="9 4" {...NS} clipPath="url(#bodyclip)" style={{ pointerEvents: 'none' }} />}
          {back && bellyEdge && <path d={polyD(bellyEdge)} stroke="var(--ghost)" strokeWidth="1.4" strokeDasharray="2 5" {...NS} clipPath="url(#bodyclip)" />}
          {back && bellyEdge && bellyHandles && <path d={`M${bellyHandles.l.x} ${bellyHandles.l.y}L${bellyHandles.c.x} ${bellyHandles.c.y}L${bellyHandles.w.x} ${bellyHandles.w.y}`} stroke="var(--ghost)" strokeWidth="1" opacity=".6" {...NS} />}

          {!back && g.purfling && g.purfling.inner.map((p, i) => <path key={'purf' + i} d={polyD(p)} data-k="purfling" stroke="var(--brass)" strokeWidth="1" strokeDasharray="3 3" fill="none" {...NS} style={{ pointerEvents: 'none' }} />)}
          {back && g.backEdge && <path d={polyD(g.backEdge.innerPoly)} data-k="backline" stroke={bevelSel && onBack && editing ? 'var(--torch)' : 'var(--brass)'} strokeWidth={bevelSel && onBack && editing ? 1.8 : 1.3} strokeDasharray="7 4" fill="none" {...NS} style={{ pointerEvents: 'none' }} />}
          {!back && g.bevelEdge && <path d={polyD(g.bevelEdge.innerPoly)} data-k="edgeline" stroke={bevelSel && !onBack && editing ? 'var(--torch)' : 'var(--brass)'} strokeWidth={bevelSel && !onBack && editing ? 1.8 : 1.3} fill="none" {...NS} style={{ pointerEvents: 'none' }} />}
          {bevelViews.map((v) => { const on = sel && sel.id === v.id && (sel.kind === 'bsec' || sel.of === 'bsec'); return <g key={'bs' + v.id + v.twin} data-k="section" data-side={v.back ? 'back' : 'top'} style={{ pointerEvents: 'none' }}><path d={polyD([...v.edge, ...v.line.slice().reverse()])} fill={on ? 'var(--torch)' : 'var(--brass)'} fillOpacity={on ? 0.16 : 0.1} stroke="none" /><path d={lineD(v.line)} stroke={on ? 'var(--torch)' : 'var(--brass)'} strokeWidth={on ? 1.8 : 1.4} strokeDasharray={v.back ? '7 4' : undefined} fill="none" {...NS} /></g>; })}
          {!back && g.binding && <path data-k="binding-strip" d={polyD(g.outline) + g.binding.inner.map(polyD).join('')} fillRule="evenodd" fill={bindingColor(design.body.binding.material)} style={{ pointerEvents: 'none' }} />}
          {!back && g.binding && g.binding.inner.map((p, i) => <path key={'bind' + i} d={polyD(p)} data-k="binding" stroke="var(--brass)" strokeWidth="1" strokeDasharray="5 3" fill="none" {...NS} />)}
          {show.cavities && <path data-k="pocket" d={polyD(g.pocket)} stroke="var(--bone-dim)" strokeWidth={back ? 1 : 1.2} strokeDasharray={back ? '4 4' : undefined} fill={back ? 'none' : 'var(--cut)'} {...NS} clipPath="url(#bodyclip)" style={back ? { pointerEvents: 'none' } : undefined} />}
          {show.cavities && g.chamberCuts.map((c) => { const mine = design.body.hollow.drawn, on = sel && sel.id === c.id; return <path key={c.id} data-k={mine ? 'chamber' : undefined} data-id={mine ? c.id : undefined} data-chamber="" d={polyD(c.poly)} fill="rgba(120,96,64,.13)" stroke={on ? 'var(--torch)' : 'var(--bone-dim)'} strokeWidth={on ? 1.8 : 1.1} strokeDasharray="6 4" {...NS} style={mine ? { cursor: 'move' } : { pointerEvents: 'none' }} />; })}
          {show.cavities && !back && g.cuts.filter((c) => c.side === 'top' && c.kind !== 'pocket' && c.kind !== 'partslot').map((c) => (
            <path key={c.id} data-twin={c.twin ? '1' : undefined} d={polyD(c.poly)} data-k={cutK(c)} data-id={c.ref}
              stroke={sel && sel.id === c.ref ? 'var(--torch)' : 'var(--brass)'} strokeWidth={sel && sel.id === c.ref ? 2 : 1.4}
              strokeDasharray={/Part$/.test(c.kind) ? '3 3' : undefined} fill={/Part$/.test(c.kind) ? 'none' : 'var(--cut)'} {...NS} style={{ cursor: cutK(c) ? 'move' : 'default' }} />
          ))}

          {show.hardware && !back && g.pickups.map((p) => p.body && <path key={p.id} d={polyD(p.body)} stroke="var(--steel)" strokeWidth="1" opacity=".7" {...NS} style={{ pointerEvents: 'none' }} />)}
          {show.hardware && !back && g.bridge.outlines.map((o, i) => <path key={i} d={polyD(o)} stroke="var(--steel)" strokeWidth="1.2" fill="rgba(154,160,166,.10)" {...NS} style={{ pointerEvents: 'none' }} />)}
          {show.hardware && !back && g.bridge.vibrato && <path data-k="vibrato" d={`${g.bridge.vibrato.hinge ? polyD(g.bridge.vibrato.hinge) : ''}${[g.bridge.vibrato.barY, g.bridge.vibrato.tensionY].filter((y) => y !== null).map((y) => `M${-g.bridge.vibrato.half} ${y - 4}H${g.bridge.vibrato.half}V${y + 4}H${-g.bridge.vibrato.half}Z`).join('')}${g.strings.map((s) => `M${s.saddle.x} ${s.saddle.y}V${g.bridge.vibrato.barY}`).join('')}`} stroke="var(--steel)" strokeWidth="1" fill="rgba(154,160,166,.14)" {...NS} style={{ pointerEvents: 'none' }} />}
          {show.hardware && !back && g.bridge.saddleBand && (
            <rect x={-g.bridge.saddleBand.halfWidth + 3} y={g.bridge.saddleBand.y0} width={g.bridge.saddleBand.halfWidth * 2 - 6} height={g.bridge.saddleBand.y1 - g.bridge.saddleBand.y0}
              fill="rgba(216,57,43,.16)" stroke="none" style={{ pointerEvents: 'none' }} />
          )}

          {!back && g.channels.filter((c) => c.side === 'drilled').map((c) => <path key={c.id} data-k="channel" data-id={c.id} d={polyD(c.poly)} stroke={sel && sel.id === c.id ? 'var(--torch)' : 'var(--steel)'} strokeWidth="1.2" strokeDasharray="2 4" fill="rgba(154,160,166,.08)" {...NS} style={{ cursor: 'move' }} />)}
          {show.plates && !back && g.plates.map((p) => {
            const on = sel && sel.id === p.id, reshaping = on && of === 'plate';
            return <g key={p.id}>
              <path data-k="plate" data-id={p.id} fillRule="evenodd" d={p.region.map((e) => polyD(e.outer) + e.holes.map(polyD).join('')).join('')} fill={p.chrome ? 'var(--chrome)' : 'var(--plate)'} data-chrome={p.chrome ? '1' : undefined} stroke={on ? 'var(--torch)' : 'var(--bone)'} strokeWidth={on ? 1.8 : 1.2} {...NS} style={{ cursor: 'move' }} />
              {p.float && p.float.bracket && (() => { const b = p.float.bracket, B = FLOAT_BRACKET, at = (u, v) => `${b.edge.x + b.dir.x * u - b.dir.y * v} ${b.edge.y + b.dir.y * u + b.dir.x * v}`, bar = (u0, u1, w) => `M${at(u0, -w)}L${at(u1, -w)}L${at(u1, w)}L${at(u0, w)}Z`; return <path data-k="clip" d={bar(-B.thick, B.long, B.width / 2) + bar(B.long - B.slotIn - B.slotL, B.long - B.slotIn, B.slotW / 2)} fill="rgba(154,160,166,.25)" fillRule="evenodd" stroke={b.ok ? 'var(--steel)' : 'var(--torch)'} strokeWidth="1.1" strokeDasharray="4 3" {...NS} style={{ pointerEvents: 'none' }} />; })()}
              {on && p.cropped && <path d={polyD(p.outline)} fill="none" stroke="var(--bone-dim)" strokeWidth="1" strokeDasharray="3 5" {...NS} style={{ pointerEvents: 'none' }} />}
              {reshaping && <path data-k="outline" data-of="plate" data-id={p.id} d={polyD(p.outline)} fill="none" stroke="transparent" strokeWidth="14" {...NS} style={{ cursor: 'pointer' }} />}
              {((on && sel.kind === 'pscrew') || (lay && lay.what === 'screw' && lay.id === p.id)) && (() => { const line = screwLine(p, (design.plates.find((q) => q.id === p.id) || { screws: {} }).screws.inset || 0); return line && <path data-k="screw-line" d={polyD(line)} fill="none" stroke="var(--torch)" strokeWidth="1.2" strokeDasharray="5 4" {...NS} style={{ pointerEvents: 'none' }} />; })()}
              {p.holes.filter((h) => h.screw !== undefined).map((h) => { const it = on && sel.kind === 'pscrew' && sel.i === h.screw; return <g key={'s' + h.screw} data-k="pscrew" data-id={p.id} data-i={h.screw} style={{ cursor: 'move' }}><circle cx={h.x} cy={h.y} r={Math.max(h.d / 2, 9 / view.s)} fill="transparent" /><circle cx={h.x} cy={h.y} r={h.d / 2} fill={it ? 'var(--torch)' : 'var(--ink)'} stroke={it ? 'var(--torch)' : 'var(--bone)'} strokeWidth={it ? 2.4 : 1} {...NS} /></g>; })}
              {p.holes.filter((h) => !h.part && h.screw === undefined).map((h, i) => <circle key={i} data-k="plate" data-id={p.id} cx={h.x} cy={h.y} r={h.d / 2} fill="var(--ink)" stroke="var(--bone)" strokeWidth="1" {...NS} style={{ cursor: 'move' }} />)}
            </g>;
          })}
          {show.cavities && !back && g.cavities.filter((c) => c.drawn && sel && sel.id === c.id && (design.cavities.find((q) => q.id === c.id) || {}).shape !== 'follow').map((c) => <path key={'cd' + c.id} data-k="cavity-drawn" d={polyD(c.drawn)} fill="none" stroke="var(--torch)" strokeWidth="1" strokeDasharray="3 5" {...NS} style={{ pointerEvents: 'none' }} />)}
          {item && (of === 'fhole' || of === 'chamber') && <path data-k="outline" data-of={of} data-id={ofId} d={nodesToSvgPath(nodes, true)} fill="none" stroke="transparent" strokeWidth="14" {...NS} style={{ cursor: 'pointer' }} />}
          {item && of === 'cavity' && <path data-k="outline" data-of="cavity" data-id={ofId} d={polyD(((c) => (c ? c.drawn || c.poly : null))(g.cavities.find((c) => c.id === ofId)))} fill="none" stroke="transparent" strokeWidth="14" {...NS} style={{ cursor: 'pointer' }} />}
          {!back && g.parts.map(({ id, part, foot, hole, slot, screws }) => {
            const on = sel && sel.id === id, bad = badFit(id), line = on ? 'var(--torch)' : bad ? 'var(--torch)' : 'var(--steel)';
            return <g key={id} data-part={id} data-bad={bad ? '1' : undefined}>
              <path data-k="control" data-id={id} d={polyD(foot)} fill={bad ? 'rgba(226,100,47,.16)' : 'rgba(154,160,166,.14)'} stroke={line} strokeWidth={on ? 1.8 : 1.1} strokeDasharray="4 3" {...NS} style={{ cursor: 'move' }} />
              {show.hardware && part.knob > 0 && <circle cx={part.x} cy={part.y} r={part.knob / 2} stroke={line} strokeWidth=".9" opacity=".55" {...NS} style={{ pointerEvents: 'none' }} />}
              {hole && <circle data-k="control" data-id={id} cx={hole.x} cy={hole.y} r={hole.d / 2} fill="var(--hole)" stroke={line} strokeWidth={on ? 2 : 1.2} {...NS} style={{ cursor: 'move' }} />}
              {slot && <path data-k="control" data-id={id} d={polyD(slot)} fill="var(--hole)" stroke={line} strokeWidth={on ? 2 : 1.2} {...NS} style={{ cursor: 'move' }} />}
              {screws.map((s, i) => <circle key={i} cx={s.x} cy={s.y} r={s.d / 2} stroke={line} strokeWidth="1" {...NS} style={{ pointerEvents: 'none' }} />)}
            </g>;
          })}

          {onCarve && carveLines}
          {g.holes.filter((h) => h.kind !== 'control' && h.kind !== 'partscrew' && (!back || h.side !== 'top')).map((h) => (
            <circle key={h.id} cx={h.x} cy={h.y} r={h.d / 2}
              stroke={sel && sel.id === h.ref && h.ref ? 'var(--torch)' : h.kind === 'ferrule' ? 'var(--brass-dim)' : 'var(--steel)'}
              strokeWidth={sel && sel.id === h.ref && h.ref ? 2 : 1.2} strokeDasharray={h.side === 'back' && !back ? '3 3' : undefined}
              fill="none" {...NS} />
          ))}
          {!back && show.cavities !== false && g.pickupHoles.map((h, i) => <circle key={'ph' + i} cx={h.x} cy={h.y} r={h.d / 2} fill="none" stroke="var(--steel)" strokeWidth="1.1" {...NS} style={{ pointerEvents: 'none' }} />)}
          {back && show.cavities && g.covers.map((m) => { const on = sel && sel.id === m.id, line = on && sel.kind === 'cfix' && holdLine(m.recess, m.lid); return <g key={'cv' + m.id} data-k="cover" data-id={m.id} style={{ pointerEvents: 'none' }}>
            {m.tip && m.tip.poly && <path data-k="cover-tip" d={polyD(m.tip.poly)} fill="var(--torch)" fillOpacity=".14" stroke="var(--torch)" strokeWidth="1.2" strokeDasharray="5 4" {...NS} />}
            {m.finger && <circle data-k="cover-finger" cx={m.finger.x} cy={m.finger.y} r={m.finger.d / 2} fill="none" stroke="var(--torch)" strokeWidth="1.4" {...NS} />}
            {line && <path data-k="hold-line" d={polyD(line)} fill="none" stroke="var(--torch)" strokeWidth="1.2" strokeDasharray="5 4" {...NS} />}
            {m.spots.map((q) => { const it = on && sel.kind === 'cfix' && sel.i === q.i, r = (m.hold === 'magnets' ? m.lid.magD : m.lid.screwD) / 2; return <g key={q.i} data-k="cfix" data-id={m.id} data-i={q.i} style={{ cursor: 'move', pointerEvents: 'auto' }}><circle cx={q.x} cy={q.y} r={Math.max(r, 9 / view.s)} fill="transparent" /><circle cx={q.x} cy={q.y} r={r} fill={it ? 'var(--torch)' : m.hold === 'magnets' ? 'var(--chrome)' : 'var(--ink)'} stroke={it || q.room < 0 ? 'var(--torch)' : 'var(--steel)'} strokeWidth={it ? 2.4 : 1.2} {...NS} /></g>; })}
          </g>; })}
          {g.neckPlate && <path data-k="neckplate" d={polyD(g.neckPlate.outline)} fill={back ? 'var(--chrome)' : 'none'} fillOpacity=".55" stroke={sel && sel.kind === 'neckplate' ? 'var(--torch)' : 'var(--steel)'} strokeWidth={sel && sel.kind === 'neckplate' ? 1.8 : 1.2} strokeDasharray={back ? undefined : '3 3'} {...NS} style={{ cursor: 'pointer', pointerEvents: back ? undefined : 'none' }} />}
          {back && g.backRound.eased && g.backRound.eased.lines.map((l, i) => <path key={'er' + i} d={'M' + l.map((q) => `${q.x.toFixed(2)} ${q.y.toFixed(2)}`).join('L')} fill="none" stroke="var(--blue)" strokeOpacity={i === 1 ? 0.9 : 0.4} strokeWidth="4" {...NS} style={{ pointerEvents: 'none' }} />)}
          {back && g.backRound.eased && ['from', 'to'].map((k) => { const q = g.backRound.eased.ends[k], r = 6 / view.s; return <g key={'ee' + k} data-k="ease" data-part={k} style={{ cursor: 'move' }}><circle cx={q.x} cy={q.y} r={12 / view.s} fill="transparent" /><path d={`M${q.x - r} ${q.y}L${q.x} ${q.y - r}L${q.x + r} ${q.y}L${q.x} ${q.y + r}Z`} fill="var(--paper)" stroke="var(--blue)" strokeWidth="1.8" {...NS} /></g>; })}
          {g.neckPlate && back && g.neckScrews.map((q) => <circle key={'np' + q.i} data-k="nscrew" data-i={q.i} cx={q.x} cy={q.y} r={Math.max(4.5, 9 / view.s)} fill="rgba(154,160,166,.25)" stroke={sel && sel.kind === 'nscrew' && sel.i === q.i ? 'var(--torch)' : 'var(--steel)'} strokeWidth="1.4" {...NS} style={{ cursor: 'move' }} />)}
          {g.washers.map((q) => <circle key={'nw' + q.i} data-k="nscrew" data-i={q.i} cx={q.x} cy={q.y} r={q.d / 2} fill={sel && sel.kind === 'nscrew' && sel.i === q.i ? 'rgba(154,160,166,.35)' : 'transparent'} stroke={sel && sel.kind === 'nscrew' && sel.i === q.i ? 'var(--torch)' : 'none'} strokeWidth="1.8" {...NS} style={{ cursor: 'move' }} />)}
          {tabbed && <path data-k="tabs" d={tabbed} fill="none" stroke="var(--ghost)" strokeWidth="1.2" {...NS} style={{ pointerEvents: 'none' }} />}
          {dowels.map((r, i) => (
            <g key={i} data-k="reg" data-i={i} style={{ cursor: 'move' }}>
              <circle cx={r.x} cy={r.y} r={design.tooling.regPin / 2} stroke="var(--ghost)" strokeWidth="1.4" fill="rgba(111,183,255,.15)" {...NS} />
              <path d={`M${r.x - 5} ${r.y}H${r.x + 5}M${r.x} ${r.y - 5}V${r.y + 5}`} stroke="var(--ghost)" strokeWidth="1" {...NS} />
            </g>
          ))}

          </g>

          {show.neck && !back && (
            <g data-k="neck" opacity={bare ? 0.4 : undefined} style={{ pointerEvents: 'none' }}>
              <path d={polyD(g.fretboard)} stroke="var(--bone-dim)" strokeWidth="1" fill="var(--board)" {...NS} />
              {g.board && g.board.usable
                ? <g data-k="board-file">
                  {g.board.bindings.map((b, i) => <path key={'e' + i} data-k="board-binding" d={polyD(b)} fill={bindingColor(g.board.stored.bindingMaterial)} stroke="var(--bone-dim)" strokeWidth=".8" {...NS} />)}
                  {nest(g.board.blocks).map((b, i) => <path key={'b' + i} data-k="inlay" d={[b.outer, ...b.holes].map(polyD).join('')} fillRule="evenodd" fill="var(--inlay)" stroke="var(--bone)" strokeWidth="1" {...NS} />)}
                  {g.board.dots.map((c, i) => <circle key={'d' + i} data-k="inlay" cx={c.x} cy={c.y} r={c.r} fill="var(--inlay)" stroke="var(--bone)" strokeWidth="1" {...NS} />)}
                  {g.board.slots.length
                    ? g.board.slots.map((q, i) => <path key={'s' + i} data-k="fret-slot" d={polyD(q)} fill="var(--bone-dim)" stroke="var(--bone-dim)" strokeWidth="1" {...NS} opacity=".9" />)
                    : <path data-k="fret-lines" d={g.board.frets.map((f) => `M${f.x0} ${f.y}H${f.x1}`).join('')} stroke="var(--bone-dim)" strokeWidth="1" strokeDasharray={g.board.stored.fretless ? '4 3' : undefined} {...NS} opacity=".8" />}
                </g>
                : <path d={g.frets.map((f) => `M${-f.half} ${f.y}H${f.half}`).join('')} stroke="var(--bone-dim)" strokeWidth="1" {...NS} opacity=".8" />}
              <path d={`M${-g.neckHalf(g.nutY)} ${g.nutY}H${g.neckHalf(g.nutY)}`} stroke="var(--bone)" strokeWidth="2.5" {...NS} />
              <path d={g.strings.map((s) => `M${s.nut.x} ${s.nut.y}L${s.saddle.x} ${s.saddle.y}`).join('')} stroke="var(--steel)" strokeWidth=".8" {...NS} opacity=".75" />
              {g.clamp && <path data-k="string-to-clamp" d={g.strings.map((s) => `M${s.nut.x} ${s.nut.y}L${s.nut.x * (g.neckHalf(g.clamp.y) / g.neckHalf(g.nutY))} ${g.clamp.y}`).join('')} stroke="var(--steel)" strokeWidth=".8" {...NS} opacity=".75" />}
              {tuners.length > 0 && <path data-k="string-to-post" d={tuners.filter((t) => t.touch).map((t) => `M${g.strings[t.string].nut.x} ${g.nutY}L${t.touch.x} ${t.touch.v + headY}`).join('')} stroke="var(--steel)" strokeWidth=".8" {...NS} opacity=".75" />}
            </g>
          )}

          {/* the line a curve is pushing, as it was before */}
          {curveSel && curveSel.push && design.rest[curveSel.push.on] && (() => { const t = outlinesOf(design, g).find((q) => q.key === curveSel.push.on), r = t && design.rest[t.key].nodes; return r && <path data-k="restline" transform={`translate(${t.dx} ${t.dy})`} d={nodesToSvgPath(t.half ? expandOutline({ symmetric: true, nodes: r }) : r, !t.open)} stroke="var(--bone-dim)" strokeWidth="1" strokeDasharray="3 5" {...NS} style={{ pointerEvents: 'none' }} />; })()}
          {curves.map((m, i) => { const on = curveSel && curveSel.id === m.id, twin = i > 0 && curves[i - 1].id === m.id, D = m.closed ? polyD(m.pts) : lineD(m.pts); return (
            <g key={'dc' + i} data-k="curve" data-id={m.id} data-twin={twin ? '1' : undefined} style={{ cursor: 'move' }}>
              <path d={D} stroke="var(--ghost)" strokeWidth={on ? 2.2 : 1.4} opacity={on ? 1 : 0.75} {...NS} />
              <path d={D} stroke="transparent" strokeWidth={on ? 16 : 8} {...NS} />
            </g>); })}
          <g style={{ pointerEvents: 'none' }}>
            <path d={`M0 ${g.bbox.y0 - 30}V${g.nutY + 20}`} stroke="var(--bone-dim)" strokeWidth="1" strokeDasharray="10 4 2 4" {...NS} opacity=".6" />
            {!back && <path d={`M${-g.saddleSpread / 2 - 22} 0H${g.saddleSpread / 2 + 22}`} stroke="var(--scale)" strokeWidth="1.3" {...NS} />}
          </g>

        </g>

        <defs><clipPath id="bodyclip"><path d={outlineD} /></clipPath><clipPath id="belowhead"><rect x="-5000" y="-5000" width="10000" height={5000 + headY} /></clipPath><clipPath id="abovehead"><rect x="-5000" y={headY} width="10000" height="5000" /></clipPath></defs>

        {/* screen-space overlay: labels, markers and editing handles keep a constant size */}
        <g style={{ pointerEvents: 'none' }} fontFamily="var(--mono)" fontSize="10.5">
          {!back && <text x={S({ x: g.saddleSpread / 2 + 24, y: 0 }).x + 4} y={S({ x: 0, y: 0 }).y + 3.5} fill="var(--scale)">scale line</text>}
          {show.marks && !bare && findings.filter((f) => (f.level === 'warn' || f.level === 'error') && f.at && (!back || onTheBack(f))).map((f, i) => {
            const p = S(f.at);
            return <g key={i}><circle cx={p.x} cy={p.y} r="9" fill="none" stroke="var(--torch)" strokeWidth="1.6" /><circle cx={p.x} cy={p.y} r="2.2" fill="var(--torch)" /></g>;
          })}
        </g>

        {picked && !drag.current && <g fontFamily="var(--mono)" fontSize="10.5" style={{ pointerEvents: 'none' }} data-k="spacing">
          {mates.map(({ c, far }) => { const a = S(picked), b = S(c); return <g key={c.id}><line x1={a.x} y1={a.y} x2={b.x} y2={b.y} stroke="var(--ghost)" strokeWidth="1" strokeDasharray="3 3" /><text x={(a.x + b.x) / 2 + 6} y={(a.y + b.y) / 2 + 3} fill="var(--ghost)" stroke="var(--ink)" strokeWidth="3" paintOrder="stroke">{fmtLen(far, units)} {unitLabel(units)}</text></g>; })}
          {(() => { const p = S(picked); return <text x={p.x + Math.max(16, (picked.shape === 'round' ? picked.dia / 2 : picked.w / 2) * view.s + 8)} y={p.y - 8} fill="var(--bone)" stroke="var(--ink)" strokeWidth="3" paintOrder="stroke">{partType(picked).word}</text>; })()}
        </g>}
        {channelSel && channelSel.pts.map((q, i) => { const p = S(q); return <g key={'ch' + i} data-k="channel" data-id={channelSel.id} data-i={i} style={{ cursor: 'move' }}><circle cx={p.x} cy={p.y} r="12" fill="transparent" /><rect x={p.x - 5} y={p.y - 5} width="10" height="10" rx="2" fill="var(--forge)" stroke="var(--torch)" strokeWidth="1.6" /></g>; })}

        {sel && sel.kind === 'bsec' && bevelViews.filter((v) => v.id === sel.id && v.line.length > 1).map((v) => {
          const n = v.line.length - 1, own = secs.find((q) => q.id === v.id), spots = [['a', v.edge[0]], ['b', v.edge[n]]], look = { fill: 'var(--forge)', stroke: 'var(--torch)', strokeWidth: 1.8 };
          // (the outline runs clockwise on some bodies: which end is which is told by the point itself)
          const flip = own && (() => { const e = own.line && own.join === 'own' ? own.line.nodes[0] : own.a, at = v.twin ? { x: -(own.line && own.join === 'own' ? own.line.nodes[own.line.nodes.length - 1] : own.b).x, y: (own.line && own.join === 'own' ? own.line.nodes[own.line.nodes.length - 1] : own.b).y } : e; return Math.hypot(at.x - v.edge[0].x, at.y - v.edge[0].y) > Math.hypot(at.x - v.edge[n].x, at.y - v.edge[n].y); })();
          const drawn = own && own.line && own.join === 'own', m = S(v.mid.line);
          return <g key={'bse' + v.twin}>
            {spots.map(([k, q]) => { const p = S(q), part = flip ? (k === 'a' ? 'b' : 'a') : k; return <g key={k} data-k="bsec" data-id={v.id} data-p={part} data-twin={v.twin ? '1' : '0'} style={{ cursor: 'move' }}><circle cx={p.x} cy={p.y} r="12" fill="transparent" /><rect x={p.x - 5.5} y={p.y - 5.5} width="11" height="11" rx="2" {...look} /></g>; })}
            {!drawn && <g data-k="bsec" data-id={v.id} data-p="w" data-twin={v.twin ? '1' : '0'} style={{ cursor: 'move' }}><circle cx={m.x} cy={m.y} r="12" fill="transparent" /><rect x={m.x - 5} y={m.y - 5} width="10" height="10" transform={`rotate(45 ${m.x} ${m.y})`} {...look} /></g>}
          </g>;
        })}

        {!lay && ['arm', 'belly'].map((key) => {
          const c = design.contours[key];
          if (!c.on || (key === 'belly') !== back || (key === 'belly' && !bellyHandles)) return null;
          const spots = key === 'arm' ? { 1: { x: c.x1, y: c.y1 }, 2: { x: c.x2, y: c.y2 } } : bellyHandles;
          const first = S(spots[key === 'arm' ? 1 : 'c']);
          return Object.keys(spots).map((i) => {
            const p = S(spots[i]);
            return <g key={key + i} data-k="bevel" data-id={key} data-i={i} style={{ cursor: 'move' }}>
              <circle cx={p.x} cy={p.y} r="12" fill="transparent" /><rect x={p.x - 5} y={p.y - 5} width="10" height="10" rx="2" fill="var(--forge)" stroke="var(--ghost)" strokeWidth="1.6" />
            </g>;
          }).concat(<text key={key + 't'} x={first.x + 10} y={first.y + (key === 'arm' ? -8 : 20)} fill="var(--ghost)" fontSize="10.5" fontFamily="var(--mono)" style={{ pointerEvents: 'none' }}>{key === 'arm' ? 'arm bevel starts (top)' : 'belly cut, center'}</text>);
        })}

        {curveSel && curves.filter((m) => m.id === curveSel.id).slice(0, 1).map((m) => {
          const c = S(curveSel), a = -curveSel.angle, far = Math.max(46, (m.closed ? (curveSel.type === 'circle' ? curveSel.d : curveSel.h) / 2 : 0) * view.s + 34), turn = { x: c.x + Math.sin(a) * far * -way * (curveSel.flip ? -1 : 1), y: c.y + Math.cos(a) * far * (curveSel.flip ? -1 : 1) };
          const H = (part, i, p, body) => <g key={part + i} data-k="curve" data-id={m.id} data-p={part} data-i={i} style={{ cursor: part === 'turn' ? 'grab' : 'crosshair' }}><circle cx={p.x} cy={p.y} r="12" fill="transparent" />{body}</g>, look = { fill: 'var(--forge)', stroke: 'var(--ghost)', strokeWidth: 1.8 };
          return <g key="dch">
            {curveSel.type !== 'circle' && <line x1={c.x} y1={c.y} x2={turn.x} y2={turn.y} stroke="var(--ghost)" strokeDasharray="3 3" style={{ pointerEvents: 'none' }} />}
            {curveSel.type !== 'circle' && H('turn', 0, turn, <circle cx={turn.x} cy={turn.y} r="6" {...look} />)}
            <path d={`M${c.x - 6} ${c.y}H${c.x + 6}M${c.x} ${c.y - 6}V${c.y + 6}`} stroke="var(--ghost)" strokeWidth="1.4" style={{ pointerEvents: 'none' }} />
            {m.closed && H('move', 0, c, null)}
            {m.bow && H('bow', 0, S(m.bow), <rect x={S(m.bow).x - 5} y={S(m.bow).y - 5} width="10" height="10" transform={`rotate(45 ${S(m.bow).x} ${S(m.bow).y})`} {...look} />)}
            {m.ends.map((q, i) => H('end', i, S(q), <rect x={S(q).x - 5} y={S(q).y - 5} width="10" height="10" rx="2" {...look} />))}
          </g>;
        })}
        {guides.map((q, i) => { const a = S(q.from || { x: q.at, y: g.nutY + 20 }), b = S(q.to); return <g key={'gu' + i} data-k="guide" style={{ pointerEvents: 'none' }}><line x1={q.axis === 'x' ? b.x : a.x} y1={q.axis === 'x' ? a.y : b.y} x2={b.x} y2={b.y} stroke="var(--ghost)" strokeWidth="1.2" strokeDasharray="4 3" />{q.from && <circle cx={a.x} cy={a.y} r="3" fill="none" stroke="var(--ghost)" strokeWidth="1.2" />}</g>; })}
        {editing && nodes.map((n, i) => {
          const p = S(n), a = S({ x: n.x + n.ix, y: n.y + n.iy }), b = S({ x: n.x + n.ox, y: n.y + n.oy });
          const on = i === nodeSel;
          const showIn = on && !(sym && i === 0) && (Math.abs(n.ix) + Math.abs(n.iy) > 1e-6);
          const showOut = on && !(sym && i === nodes.length - 1) && (Math.abs(n.ox) + Math.abs(n.oy) > 1e-6);
          return (
            <g key={i}>
              {showIn && <><line x1={p.x} y1={p.y} x2={a.x} y2={a.y} stroke="var(--torch)" strokeWidth="1" /><g data-k="hin" data-i={i} style={{ cursor: 'crosshair' }}><circle cx={a.x} cy={a.y} r="11" fill="transparent" /><circle cx={a.x} cy={a.y} r="4" fill="var(--forge)" stroke="var(--torch)" strokeWidth="1.5" /></g></>}
              {showOut && <><line x1={p.x} y1={p.y} x2={b.x} y2={b.y} stroke="var(--torch)" strokeWidth="1" /><g data-k="hout" data-i={i} style={{ cursor: 'crosshair' }}><circle cx={b.x} cy={b.y} r="11" fill="transparent" /><circle cx={b.x} cy={b.y} r="4" fill="var(--forge)" stroke="var(--torch)" strokeWidth="1.5" /></g></>}
              <g data-k="node" data-i={i} style={{ cursor: 'move' }}>
                <circle cx={p.x} cy={p.y} r="12" fill="transparent" />
                {n.k === 'c'
                  ? <rect x={p.x - 5} y={p.y - 5} width="10" height="10" fill={on ? 'var(--torch)' : 'var(--forge)'} stroke="var(--torch)" strokeWidth="1.6" />
                  : <circle cx={p.x} cy={p.y} r="5.2" fill={on ? 'var(--torch)' : 'var(--forge)'} stroke="var(--torch)" strokeWidth="1.6" />}
              </g>
            </g>
          );
        })}
        {lay && lay.what !== 'screw' && <Laying lay={lay} S={S} tell={under} neck={bare ? design.neck : null} />}
      </svg>

      {sel && sel.kind === 'pscrew' && !lay && (() => {
        const made = g.plates.find((q) => q.id === sel.id), h = made && screwsOf(made)[sel.i]; if (!h) return null;
        return (
          <PointBar wrap={wrap} size={size} point={`screw:${sel.id}:${sel.i}`} at={S(h)} lines={[[...made.outer, made.outer[0]].map(S)]} points={screwsOf(made).map(S)} others={[]}>
            <button type="button" className="btn small" data-k="screw-remove" onClick={() => { begin(); edit((ds) => dropScrew(ds, g, sel.id, sel.i)); commit(); setSel({ kind: 'plate', id: sel.id }); }}>Remove this screw</button>
          </PointBar>
        );
      })()}
      {sel && sel.kind === 'cfix' && !lay && (() => {
        const made = g.covers.find((q) => q.id === sel.id), h = made && made.spots[sel.i]; if (!h || made.spots.length < 2) return null;
        return (
          <PointBar wrap={wrap} size={size} point={`hold:${sel.id}:${sel.i}`} at={S(h)} lines={[[...made.recess, made.recess[0]].map(S)]} points={made.spots.map(S)} others={[]}>
            <button type="button" className="btn small" data-k="hold-remove" onClick={() => { begin(); edit((ds) => dropHold(ds, g, sel.id, sel.i)); commit(); setSel({ kind: 'cavity', id: sel.id }); }}>Remove this {made.hold === 'magnets' ? 'magnet' : 'screw'}</button>
          </PointBar>
        );
      })()}
      {selNode && !lay && selNodeScreen && (
        <PointBar wrap={wrap} size={size} point={`${of}:${ofId || ''}:${nodeSel}`} at={selNodeScreen} lines={barLines} points={barPoints} others={barOthers}>
          <div className="seg" role="group" aria-label="Point type">
            <button type="button" className={selNode.k === 's' ? 'on' : ''} onClick={() => { begin(); edit((ds) => store(ds, stored(ds).map((n, i, all) => (i === nodeSel ? smooth(all, i, closed) : n)))); commit(); }}>Smooth</button>
            <button type="button" className={selNode.k === 'c' ? 'on' : ''} onClick={() => { begin(); edit((ds) => store(ds, stored(ds).map((n, i) => (i === nodeSel ? setKind(n, 'c') : n)))); commit(); }}>Corner</button>
          </div>
          {!isCenterNode(nodeSel) && !isEnd(nodeSel) && nodes.length > 3 && <button type="button" className="btn small" onClick={() => { begin(); edit((ds) => store(ds, removeNode(stored(ds), nodeSel))); setSel(pick({ kind: 'outline' })); commit(); }}>Delete point</button>}
        </PointBar>
      )}
      {side && !lay && (() => {
        const seg = [...flattenNodes([side[0], side[1]], false, 0.2)].map(S), mid = seg[seg.length >> 1] || S(side[0]);
        const line = [...flattenNodes(sym ? expandOutline(cur) : nodes, !open, 0.2)].map(S);
        return (
          <PointBar wrap={wrap} size={size} point={`${of}:${ofId || ''}:side${sel.i}`} at={mid} lines={[open ? line : [...line, line[0]]]} points={nodes.map(S)} others={[]}>
            <div className="seg" role="group" aria-label="This side">
              <button type="button" data-k="side-curved" className={!sideNow.straight ? 'on' : ''} onClick={() => sideNow.straight && makeSide('curved')}>Curved</button>
              <button type="button" data-k="side-straight" className={sideNow.straight && !sideNow.level && !sideNow.upright ? 'on' : ''} onClick={() => makeSide('straight')}>Straight</button>
              <button type="button" data-k="side-level" className={sideNow.level ? 'on' : ''} onClick={() => makeSide('level')}>Level</button>
              <button type="button" data-k="side-upright" className={sideNow.upright ? 'on' : ''} onClick={() => makeSide('upright')}>Upright</button>
            </div>
            <button type="button" className="btn small" data-k="side-add" onClick={() => addPoint(sel.i, 0.5)}>Add a point</button>
          </PointBar>
        );
      })()}

      {setBack && <div className="facepick"><Seg label="Which side of the body" value={back ? 'back' : 'front'} onChange={(v) => setBack(v === 'back')} options={[{ value: 'front', label: 'Front' }, { value: 'back', label: 'Back' }]} /></div>}
      <div className="zoomctl">
        <button type="button" aria-label="Zoom in" onClick={() => zoomAt(size.w / 2, size.h / 2, 1.3)}>+</button>
        <button type="button" aria-label="Zoom out" onClick={() => zoomAt(size.w / 2, size.h / 2, 1 / 1.3)}>−</button>
        <button type="button" className="z" aria-label="Fit the drawing to the window" onClick={fit}>fit</button>
      </div>
      <div className="hintline">
        <span>{hint}</span>
        <Whereabouts tell={tell} units={units} />
      </div>
    </div>
  );
}
