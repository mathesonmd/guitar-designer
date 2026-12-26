import React, { useRef, useState, useEffect, useMemo } from 'react';
import * as THREE from 'three';
import { useSize, Seg } from './widgets.jsx';
import { attachOrbit, clampPole } from './orbit.js';
import PointBar from './PointBar.jsx';
import { fmtWithUnit } from '../core/units.js';
import { flattenNodes, setHandle, setKind } from '../core/path.js';
import { pointInPoly } from '../core/poly.js';
import { smooth } from '../model/snap.js';
import { buildBodyMesh } from '../model/mesh.js';
import { neckTriangles } from '../model/neckmesh.js';
import { heelPatch } from '../model/heelpatch.js';
import { heelOf } from '../model/heel.js';
import { cutShape, safeCut } from '../model/profile.js';
import { partNodes, putNodes, movePoint, addPoint, dropPoint, depthOf, cutOf } from './heelEdit.js';

// The neck heel shaped by hand on the wood itself, seen from the back. Three kinds of line lie on it: the inner line of the
// contour, where the carve leaves the flat of the back; the rounded end of the heel; and at each point of the inner line a
// cross-section (model/profile.js) running out to the body's edge, with an arrow for its depth there and two handles that
// bend it. No perspective, so a drag is the same size everywhere.
const LINE = '#ff7a3c', END = '#4f8fd8', RIB = '#d86bc4';
const VIEWS = { three: [Math.PI - 0.5, 2.05], back: [Math.PI, Math.PI / 2 - 0.001], neck: [Math.PI, 2.35], treble: [Math.PI / 2 + 0.35, 1.45], bass: [-Math.PI / 2 - 0.35, 1.45] };
function eyeOf(cam) {
  const sp = Math.sin(cam.pol), cp = Math.cos(cam.pol), out = [sp * Math.sin(cam.az), -cp, sp * Math.cos(cam.az)];
  const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]], unit = (a) => { const l = Math.hypot(...a) || 1; return a.map((v) => v / l); };
  const right = unit(cross([0, 1, 0], out));
  return { out, right, up: cross(out, right) };
}
const KEY = eyeOf({ az: VIEWS.three[0], pol: VIEWS.three[1] }); // where the main light is set from
let held = { az: VIEWS.three[0], pol: VIEWS.three[1], half: 105, at: [0, 0, 0] }; // it stays put while the heel is changed

export default function HeelView({ design, g, slow, sel, setSel, edit, begin, commit }) {
  const wrap = useRef(null), canvas = useRef(null), three = useRef(null), drag = useRef(null), waiting = useRef(null);
  const size = useSize(wrap);
  const [cam, setCam] = useState(held); held = cam;
  const [failed, setFailed] = useState(false), [neckOn, setNeckOn] = useState(true);
  const u = design.units, T = design.body.thickness, sec = heelOf(design), L = (v) => fmtWithUnit(v, u);
  const line = partNodes(design, 'line'), end = partNodes(design, 'end'), made = line ? g.backParts.find((p) => p.heel) : null;
  const part = sel.part === 'end' && end ? 'end' : line ? 'line' : 'end', nodes = part === 'end' ? end : line, pick = Math.max(0, Math.min(sel.i === undefined ? 1 : sel.i, nodes.length - 1));
  const choose = (p, i) => setSel({ kind: 'heel', part: p, i });

  useEffect(() => {
    let renderer;
    try { renderer = new THREE.WebGLRenderer({ canvas: canvas.current, antialias: true, alpha: true }); } catch (e) { setFailed(true); return undefined; }
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    const scene = new THREE.Scene(), camera = new THREE.OrthographicCamera(-1, 1, 1, -1, 1, 6000);
    scene.add(new THREE.AmbientLight(0xffffff, 0.42));
    const light = new THREE.DirectionalLight(0xffffff, 0.62), front = new THREE.DirectionalLight(0xffffff, 0.24); scene.add(light, light.target, front, front.target);
    const body = new THREE.Mesh(new THREE.BufferGeometry(), new THREE.MeshPhongMaterial({ color: 0xc2976a, shininess: 38, specular: 0x222222 })), neck = new THREE.Mesh(new THREE.BufferGeometry(), new THREE.MeshPhongMaterial({ color: 0xe3cfa6, shininess: 25, specular: 0x1c1c1c }));
    scene.add(body, neck); three.current = { renderer, scene, camera, light, front, body, neck };
    return () => { for (const m of [body, neck]) { m.geometry.dispose(); m.material.dispose(); } renderer.dispose(); three.current = null; };
  }, []);
  useEffect(() => {
    const key = (e) => { if (e.key === 'Escape' && !(e.target && /INPUT|TEXTAREA|SELECT/.test(e.target.tagName))) setSel(null); };
    window.addEventListener('keydown', key); return () => window.removeEventListener('keydown', key);
  }, [setSel]);

  // ---- the camera ----
  const eye = useMemo(() => eyeOf(cam), [cam.az, cam.pol]); // eslint-disable-line
  const k = Math.max(0.3, Math.min(size.w, size.h) / (2 * cam.half)), base = [0, g.heelY + design.neck.pocketLength * 0.62, T * 0.3], target = base.map((v, i) => v + cam.at[i]);
  const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2], flat = (v) => [dot(v, eye.right) * k, -dot(v, eye.up) * k];
  const seen = (p) => { const q = flat([p[0] - target[0], p[1] - target[1], p[2] - target[2]]); return [size.w / 2 + q[0], size.h / 2 + q[1]]; };

  // ---- the wood: the whole body when the hand is still, a quick skin of the back while something is being dragged ----
  const settled = slow.of === design && slow.solid && slow.g3;
  const wood = useMemo(() => (settled ? buildBodyMesh(slow.solid, slow.g3.outline, slow.g3.backOutline) : heelPatch(design, g)), [settled, settled ? slow.solid : g]); // eslint-disable-line
  const shaft = useMemo(() => (g.neck ? neckTriangles(g.neck) : null), [g.neck]);
  const put = (mesh, m) => { mesh.geometry.dispose(); const geo = new THREE.BufferGeometry(); if (m) { geo.setAttribute('position', new THREE.BufferAttribute(m.positions, 3)); geo.setAttribute('normal', new THREE.BufferAttribute(m.normals, 3)); } mesh.geometry = geo; };
  useEffect(() => { if (three.current) put(three.current.body, wood); }, [wood]);
  useEffect(() => { if (three.current) { put(three.current.neck, shaft); } }, [shaft]);
  useEffect(() => {
    const st = three.current; if (!st || !size.w || !size.h) return;
    st.neck.visible = neckOn; st.renderer.setSize(size.w, size.h, false);
    const c = st.camera, w = size.w / 2 / k, h = size.h / 2 / k; c.left = -w; c.right = w; c.top = h; c.bottom = -h; c.updateProjectionMatrix();
    c.position.set(...target.map((v, i) => v + eye.out[i] * 2500)); c.up.set(0, 1, 0); c.lookAt(...target);
    // the main light stays put on the back of the guitar, low and to one side, so a hollow and a swell shade differently from any side and the
    // back is never in the dark; a weaker one follows the eye
    for (const [l, e, o, r, u] of [[st.light, KEY, 400, 430, 120], [st.front, eye, 400, 0, 0]]) { l.position.set(...target.map((v, i) => v + e.out[i] * o - e.right[i] * r - e.up[i] * u)); l.target.position.set(...target); l.target.updateMatrixWorld(); }
    st.renderer.render(st.scene, c);
  });

  // ---- the lines, on the wood ----
  const ribs = useMemo(() => {
    if (!made || !made.lines) return [];
    return line.map((n, i) => { const p = made.lines.indexOf(i); if (p < 0 || n.seat) return null; const a = made.inner[p], o = made.outer[p], d = made.depths[p]; return made.widths[p] > 0.5 ? { a: { x: a.x, y: a.y }, o: { x: o.x, y: o.y }, d } : null; });
  }, [made, line]);
  const onRib = (r, cut, x, y) => [r.a.x + (r.o.x - r.a.x) * x, r.a.y + (r.o.y - r.a.y) * x, r.d * (y === undefined ? cutShape(x, cut) : y)];
  const D = (pts) => pts.map((p, i) => (i ? 'L' : 'M') + p[0].toFixed(1) + ' ' + p[1].toFixed(1)).join('');
  // how high the wood is at a point of the heel's end: down in the contour, where that reaches it
  const endZ = (p) => (g.backAt ? g.backAt(p.x + (0 - p.x) * 0.02, p.y - 0.6) : 0);
  const endPts = useMemo(() => (end ? flattenNodes(end, false, 0.3).map((p) => [p.x, p.y, endZ(p)]) : []), [end, g]); // eslint-disable-line
  const linePts = useMemo(() => (line ? flattenNodes(line, false, 0.3).map((p) => [p.x, p.y, 0]) : []), [line]);

  // ---- dragging ----
  const world = (e) => { const r = wrap.current.getBoundingClientRect(); return [e.clientX - r.left, e.clientY - r.top]; };
  const flush = () => { const q = waiting.current; waiting.current = null; if (q) q(); };
  const later = (fn) => { if (!waiting.current) requestAnimationFrame(flush); waiting.current = fn; };
  const grab = (what, p, i, ways, was) => (e) => { e.stopPropagation(); e.preventDefault(); wrap.current.setPointerCapture(e.pointerId); choose(p, i); begin(); drag.current = { what, part: p, i, from: world(e), ways: ways.map(flat), was }; };
  const move = (e) => {
    const dr = drag.current; if (!dr) return;
    // how far along each of the handle's own two directions, in space, brings it nearest the pointer
    const w = world(e), dx = w[0] - dr.from[0], dy = w[1] - dr.from[1], [A, B] = dr.ways, soft = (0.1 * k) ** 2, len = (v) => v[0] * v[0] + v[1] * v[1];
    let s = 0, t = 0;
    if (!B) s = (A[0] * dx + A[1] * dy) / Math.max(len(A), (0.2 * k) ** 2);
    else { const la = Math.max(1e-6, len(A)), lb = Math.max(1e-6, len(B)), aa = la + (dr.what === 'cut' ? 0.004 * k * k : soft), bb = lb + (dr.what === 'cut' ? 0.004 * k * k : soft), ab = A[0] * B[0] + A[1] * B[1], ra = A[0] * dx + A[1] * dy, rb = B[0] * dx + B[1] * dy, det = aa * bb - ab * ab; s = (ra * bb - rb * ab) / det; t = (rb * aa - ra * ab) / det; }
    const { part: P, i, was } = dr, r = (v) => Math.round(v * 100) / 100;
    const patch = (fn) => later(() => edit((ds) => putNodes(ds, P, partNodes(ds, P).map((n, q) => (q === i ? fn(n) : n)))));
    if (dr.what === 'point') later(() => edit((ds) => movePoint(ds, P, i, { x: was.x + s, y: was.y + t })));
    else if (dr.what === 'depth') patch((n) => ({ ...n, bd: r(Math.max(0, Math.min(T - 3, was.d + s))) }));
    else if (dr.what === 'cut') { const c = was.cut.slice(); c[was.h] += s; c[was.h + 1] += t; patch((n) => ({ ...n, cut: safeCut(c.map((v) => Math.max(0, Math.min(1, v)))).map((v) => Math.round(v * 1000) / 1000) })); }
    else patch(() => setHandle(was.n, dr.what, dr.what === 'in' ? was.n.ix + s : was.n.ox + s, dr.what === 'in' ? was.n.iy + t : was.n.oy + t));
  };
  const up = () => { if (!drag.current) return; drag.current = null; flush(); commit(); setCam((c) => ({ ...c })); };
  useEffect(() => {
    const px = () => { const r = wrap.current.getBoundingClientRect(); return Math.max(1, Math.min(r.width, r.height)); };
    const slid = (c, dx, dy, mm) => { const e = eyeOf(c); return c.at.map((v, i) => Math.max(-260, Math.min(260, v - (e.right[i] * dx - e.up[i] * dy) * mm))); };
    return attachOrbit(wrap.current, {
      skip: (e) => !!e.target.closest('.viewopts,.float') || (e.type === 'pointerdown' && !!e.target.closest('[data-part]')),
      turn: (da, dp) => setCam((c) => ({ ...c, az: c.az + da, pol: clampPole(c.pol + dp) })),
      slide: (dx, dy) => setCam((c) => ({ ...c, at: slid(c, dx, dy, (2 * c.half) / px()) })),
      zoom: (f, x, y) => setCam((c) => { const half = Math.max(12, Math.min(320, c.half * f)), q = half / c.half; return { ...c, half, at: slid(c, -x * (1 - q), -y * (1 - q), (2 * c.half) / px()) }; }),
    });
  }, []);
  const zoom = (f) => setCam((c) => ({ ...c, half: Math.max(12, Math.min(320, c.half * f)) }));
  const doChange = (fn) => { begin(); edit(fn); commit(); };

  const cur = nodes[pick], last = nodes.length - 1, isEnd = pick === 0 || pick === last, rib = part === 'line' ? ribs[pick] : null, cut = rib ? cutOf(sec, cur) : null;
  const zOf = (p, n) => (p === 'end' ? endZ(n) : 0), curZ = zOf(part, cur), at = seen([cur.x, cur.y, curZ]);
  const ribLine = (r, c) => Array.from({ length: 25 }, (_, q) => seen(onRib(r, c, q / 24)));
  const foot = rib ? seen([rib.o.x, rib.o.y, rib.d]) : null, tip = rib ? seen([rib.o.x, rib.o.y, rib.d + 34 / k]) : null, bends = rib ? [0, 2].map((h) => ({ h, p: seen(onRib(rib, cut, cut[h], cut[h + 1])), from: seen(onRib(rib, cut, h ? 1 : 0, h ? 1 : 0)) })) : [];
  const bend = ['in', 'out'].map((w) => ({ w, x: w === 'in' ? cur.ix : cur.ox, y: w === 'in' ? cur.iy : cur.oy })).filter((q) => Math.hypot(q.x, q.y) > 0.5).map((q) => ({ ...q, p: seen([cur.x + q.x, cur.y + q.y, curZ]) }));
  const xy = [[1, 0, 0], [0, 1, 0]], P2 = ([x, y]) => ({ x, y });
  const dotAt = (p, n, i, color) => { const q = seen([n.x, n.y, zOf(p, n)]), on = p === part && i === pick; return <g key={p + i} data-k="heelpoint" data-part={p} data-i={i} onPointerDown={grab('point', p, i, xy, { x: n.x, y: n.y })} style={{ cursor: 'move' }}><circle cx={q[0]} cy={q[1]} r="13" fill="transparent" />{n.k === 'c' && i && i < (p === 'end' ? end : line).length - 1 ? <rect x={q[0] - 6} y={q[1] - 6} width="12" height="12" fill={on ? color : 'var(--forge)'} stroke={color} strokeWidth="2" /> : <circle cx={q[0]} cy={q[1]} r={on ? 7 : 5.5} fill={on ? color : 'var(--forge)'} stroke={color} strokeWidth="2" />}</g>; };
  const arrow = (a, b) => { const d = [b[0] - a[0], b[1] - a[1]], l = Math.hypot(...d) || 1, x = d[0] / l, y = d[1] / l; return `M${b[0] + 7 * x} ${b[1] + 7 * y}L${b[0] - 4 * y} ${b[1] + 4 * x}L${b[0] + 4 * y} ${b[1] - 4 * x}Z`; };
  return (
    <div ref={wrap} data-k="heelview" style={{ position: 'absolute', inset: 0, touchAction: 'none', userSelect: 'none', WebkitUserSelect: 'none', cursor: 'grab' }} onPointerMove={move} onPointerUp={up} onPointerCancel={up}>
      <canvas ref={canvas} data-settled={settled ? '1' : '0'} aria-label="The back of the body at the neck heel, in 3D, with handles to shape it" style={{ position: 'absolute', inset: 0, width: '100%', height: '100%' }} />
      {failed && <div className="toast">3D needs WebGL, which this browser or device has turned off. The drawing and the numbers on the left still shape the heel.</div>}
      <svg width={size.w} height={size.h} style={{ position: 'absolute', inset: 0 }} fill="none">
        {end && <path d={D(endPts.map(seen))} stroke={END} strokeWidth="2.2" strokeLinejoin="round" />}
        {line && <path data-k="heelline" d={D(linePts.map(seen))} stroke={LINE} strokeWidth="2.2" strokeLinejoin="round" />}
        {ribs.map((r, i) => r && <path key={'r' + i} data-k="rib" d={D(ribLine(r, cutOf(sec, line[i])))} stroke={RIB} strokeWidth={part === 'line' && i === pick ? 2.6 : 1.4} strokeDasharray={part === 'line' && i === pick ? undefined : '5 4'} />)}
        {bend.map((q) => <g key={q.w}><line x1={at[0]} y1={at[1]} x2={q.p[0]} y2={q.p[1]} stroke={part === 'end' ? END : LINE} strokeWidth="1" /><g data-k={'heel' + q.w} data-part={part} onPointerDown={grab(q.w, part, pick, xy, { n: { ...cur } })} style={{ cursor: 'crosshair' }}><circle cx={q.p[0]} cy={q.p[1]} r="11" fill="transparent" /><circle cx={q.p[0]} cy={q.p[1]} r="4" fill="var(--forge)" stroke={part === 'end' ? END : LINE} strokeWidth="1.5" /></g></g>)}
        {rib && bends.map(({ h, p, from }) => <g key={'b' + h}><line x1={from[0]} y1={from[1]} x2={p[0]} y2={p[1]} stroke={RIB} strokeWidth="1" strokeDasharray="2 3" /><g data-k="ribbend" data-part="line" data-h={h} onPointerDown={grab('cut', 'line', pick, [[rib.o.x - rib.a.x, rib.o.y - rib.a.y, 0], [0, 0, rib.d]], { cut, h })} style={{ cursor: 'move' }}><circle cx={p[0]} cy={p[1]} r="12" fill="transparent" /><rect x={p[0] - 5} y={p[1] - 5} width="10" height="10" transform={`rotate(45 ${p[0]} ${p[1]})`} fill="var(--forge)" stroke={RIB} strokeWidth="2" /></g></g>)}
        {rib && Math.hypot(...flat([0, 0, 1])) > 0.2 * k && <g data-k="ribdepth" data-part="line" onPointerDown={grab('depth', 'line', pick, [[0, 0, 1]], { d: depthOf(sec, cur) })} style={{ cursor: 'move' }}>
          <line x1={foot[0]} y1={foot[1]} x2={tip[0]} y2={tip[1]} stroke="var(--ink)" strokeWidth="5" strokeLinecap="round" /><line x1={foot[0]} y1={foot[1]} x2={tip[0]} y2={tip[1]} stroke="var(--text)" strokeWidth="2" /><circle cx={tip[0]} cy={tip[1]} r="13" fill="transparent" /><path d={arrow(foot, tip)} fill="var(--text)" stroke="var(--ink)" strokeWidth="1.5" paintOrder="stroke" />
        </g>}
        {end && end.map((n, i) => dotAt('end', n, i, END))}
        {line && line.map((n, i) => dotAt('line', n, i, LINE))}
      </svg>
      <div className="viewopts" style={{ left: 12, right: 'auto', justifyContent: 'flex-start' }}>
        <button className="btn" data-k="heel-done" onClick={() => setSel(null)}>Done: back to the drawing</button>
        <Seg label="Look from" value="" onChange={(v) => setCam((c) => ({ ...c, az: VIEWS[v][0], pol: VIEWS[v][1], at: [0, 0, 0] }))} options={[{ value: 'three', label: 'Three-quarter' }, { value: 'back', label: 'Back' }, { value: 'treble', label: 'Treble side' }, { value: 'bass', label: 'Bass side' }, { value: 'neck', label: 'Along the neck' }]} />
        <div className="seg" role="group" aria-label="Zoom"><button type="button" aria-label="Closer" onClick={() => zoom(0.8)}>+</button><button type="button" aria-label="Farther" onClick={() => zoom(1.25)}>−</button></div>
        <button className={'btn' + (neckOn ? ' on' : '')} data-k="heel-neck" aria-pressed={neckOn} onClick={() => setNeckOn(!neckOn)}>{neckOn ? 'Hide the neck' : 'Show the neck'}</button>
      </div>
      <PointBar wrap={wrap} size={size} point={`${part}:${pick}`} at={P2(at)} lines={[linePts, endPts].filter((l) => l.length).map((l) => l.map((p) => P2(seen(p)))).concat(rib ? [ribLine(rib, cut).map(P2)] : [])} points={[at, tip, foot, ...bends.map((q) => q.p), ...bend.map((q) => q.p)].filter(Boolean).map(P2)}>
        <span className="mono" style={{ fontSize: 11, padding: '0 4px', whiteSpace: 'nowrap' }}>{part === 'end' ? 'Heel end' : isEnd ? 'End of the contour' : `${L(rib ? rib.d : 0)} deep at the edge`}</span>
        {!isEnd && <div className="seg" role="group" aria-label="Point type">
          <button type="button" className={cur.k === 's' ? 'on' : ''} onClick={() => doChange((ds) => putNodes(ds, part, partNodes(ds, part).map((n, i, all) => (i === pick ? smooth(all, i, false) : n))))}>Smooth</button>
          <button type="button" className={cur.k === 'c' ? 'on' : ''} onClick={() => doChange((ds) => putNodes(ds, part, partNodes(ds, part).map((n, i) => (i === pick ? setKind(n, 'c') : n))))}>Corner</button>
        </div>}
        <button type="button" className="btn small" data-k="heel-add" disabled={nodes.length >= 12} onClick={() => { const r = addPoint(design, part, pick); doChange(() => r.design); choose(part, r.index); }}>Add a point after it</button>
        {!isEnd && nodes.length > 3 && <button type="button" className="btn small" onClick={() => { doChange((ds) => dropPoint(ds, part, pick)); choose(part, pick - 1); }}>Delete point</button>}
      </PointBar>
      <div className="hintline"><span>{line && <><b style={{ color: LINE }}>●</b> start of the carve · <b style={{ color: RIB }}>◆</b> its curve · <b>△</b> its depth</>}{line && end && ' · '}{end && <><b style={{ color: END }}>●</b> end of the heel</>}</span><span>Drag to turn · Shift-drag to slide · scroll to zoom</span></div>
    </div>
  );
}
