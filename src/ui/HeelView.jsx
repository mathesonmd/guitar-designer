import React, { useRef, useState, useEffect, useMemo } from 'react';
import * as THREE from 'three';
import { useSize, Seg } from './widgets.jsx';
import { attachOrbit, clampPole } from './orbit.js';
import PointBar from './PointBar.jsx';
import { fmtWithUnit } from '../core/units.js';
import { flattenNodes, setHandle, setKind, insertNode, removeNode } from '../core/path.js';
import { pointInPoly } from '../core/poly.js';
import { smooth } from '../model/snap.js';
import { buildBodyMesh } from '../model/mesh.js';
import { neckTriangles } from '../model/neckmesh.js';
import { heelPatch } from '../model/heelpatch.js';
import { buildHeel, setRed, slideEnd, setYellow, heelAt, SPOTS } from '../model/heel.js';
import { cutShape, safeCut } from '../model/profile.js';

// The neck heel shaped by hand on the wood itself, seen from the back, with the same three lines as the drawing (model/heel.js):
// green on the body's edge, red across the back, and yellow curves between them. No perspective, so a drag is the same size
// everywhere.
const GREEN = '#2fae57', LINE = '#ee3b32', RIB = '#f0b400';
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
  const u = design.units, T = design.body.thickness, heel = design.body.heel, h = g.heel, L = (v) => fmtWithUnit(v, u);
  const nodes = h.red, last = nodes.length - 1, made = g.backParts.find((p) => p.heel);
  // what is picked: a point of the red line, or a yellow line ('all': the middle one, standing for the whole heel)
  const point = typeof sel.i === 'number' ? Math.max(0, Math.min(sel.i, last)) : -1, rib = point >= 0 ? null : SPOTS.includes(sel.i) ? sel.i : 'm', own = SPOTS.includes(sel.i) ? sel.i : null;
  const choose = (i) => setSel({ kind: 'heel', i });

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
  const wood = useMemo(() => (settled ? buildBodyMesh(slow.solid, slow.g3.outline) : heelPatch(design, g)), [settled, settled ? slow.solid : g]); // eslint-disable-line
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
  const ribs = useMemo(() => Object.fromEntries(SPOTS.map((q) => { const i = h.spots[q], a = h.inner[i], o = h.outer[i]; return [q, { a, o, d: made ? made.depths[i] : 0, cut: heelAt(heel, q).cut }]; })), [h, made, heel]);
  const onRib = (r, cut, x, y) => [r.a.x + (r.o.x - r.a.x) * x, r.a.y + (r.o.y - r.a.y) * x, r.d * (y === undefined ? cutShape(x, cut) : y)];
  const D = (pts) => pts.map((p, i) => (i ? 'L' : 'M') + p[0].toFixed(1) + ' ' + p[1].toFixed(1)).join('');
  const rim = useMemo(() => heelPatch(design, g).rim, [g]); // eslint-disable-line
  const linePts = useMemo(() => flattenNodes(nodes, false, 0.3).map((p) => [p.x, p.y, 0]), [nodes]);

  // ---- dragging ----
  const world = (e) => { const r = wrap.current.getBoundingClientRect(); return [e.clientX - r.left, e.clientY - r.top]; };
  const flush = () => { const q = waiting.current; waiting.current = null; if (q) q(); };
  const later = (fn) => { if (!waiting.current) requestAnimationFrame(flush); waiting.current = fn; };
  const grab = (what, i, ways, was) => (e) => { e.stopPropagation(); e.preventDefault(); wrap.current.setPointerCapture(e.pointerId); if (i !== undefined) choose(i); begin(); drag.current = { what, i, from: world(e), ways: ways.map(flat), was }; };
  const move = (e) => {
    const dr = drag.current; if (!dr) return;
    // how far along each of the handle's own two directions, in space, brings it nearest the pointer
    const w = world(e), dx = w[0] - dr.from[0], dy = w[1] - dr.from[1], [A, B] = dr.ways, soft = (0.1 * k) ** 2, len = (v) => v[0] * v[0] + v[1] * v[1];
    let s = 0, t = 0;
    if (!B) s = (A[0] * dx + A[1] * dy) / Math.max(len(A), (0.2 * k) ** 2);
    else { const la = Math.max(1e-6, len(A)), lb = Math.max(1e-6, len(B)), aa = la + (dr.what === 'cut' ? 0.004 * k * k : soft), bb = lb + (dr.what === 'cut' ? 0.004 * k * k : soft), ab = A[0] * B[0] + A[1] * B[1], ra = A[0] * dx + A[1] * dy, rb = B[0] * dx + B[1] * dy, det = aa * bb - ab * ab; s = (ra * bb - rb * ab) / det; t = (rb * aa - ra * ab) / det; }
    const { i, was } = dr, red = (fn) => later(() => edit((ds) => setRed(ds, buildHeel(ds).red.map((n, q) => (q === i ? fn(n) : n)))));
    if (dr.what === 'end') later(() => edit((ds) => slideEnd(ds, i ? 'b' : 't', { x: was.x + s, y: was.y + t })));
    else if (dr.what === 'point') red((n) => ({ ...n, x: was.x + s, y: was.y + t }));
    else if (dr.what === 'depth') later(() => edit((ds) => setYellow(ds, own, { drop: Math.round(Math.max(0, Math.min(T - 3, was.d + s)) * 10) / 10 })));
    else if (dr.what === 'cut') { const c = was.cut.slice(); c[was.h] += s; c[was.h + 1] += t; later(() => edit((ds) => setYellow(ds, own, { cut: safeCut(c.map((v) => Math.max(0, Math.min(1, v)))).map((v) => Math.round(v * 1000) / 1000) }))); }
    else red(() => setHandle(was.n, dr.what, dr.what === 'in' ? was.n.ix + s : was.n.ox + s, dr.what === 'in' ? was.n.iy + t : was.n.oy + t));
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

  const cur = point >= 0 ? nodes[point] : null, isEnd = point === 0 || point === last, R = rib ? ribs[rib] : null, val = rib ? heelAt(heel, own) : null, cut = val && val.cut;
  // (the line lies on the skin; its handles are the curve's own, as in the side view)
  const ribLine = (r, c) => Array.from({ length: 41 }, (_, q) => { const p = onRib(r, c, q / 40); return seen(made && q && q < 40 ? [p[0], p[1], Math.max(0, made.field.depth(p[0], p[1]))] : p); });
  const foot = R ? seen([R.o.x, R.o.y, R.d]) : null, tip = R ? seen([R.o.x, R.o.y, R.d + 34 / k]) : null, bends = R ? [0, 2].map((z) => ({ h: z, p: seen(onRib(R, cut, cut[z], cut[z + 1])), from: seen(onRib(R, cut, z ? 1 : 0, z ? 1 : 0)) })) : [];
  const at = cur ? seen([cur.x, cur.y, 0]) : seen(onRib(R, cut, 0.5));
  const bend = !cur ? [] : ['in', 'out'].map((w) => ({ w, x: w === 'in' ? cur.ix : cur.ox, y: w === 'in' ? cur.iy : cur.oy })).filter((q) => Math.hypot(q.x, q.y) > 0.5).map((q) => ({ ...q, p: seen([cur.x + q.x, cur.y + q.y, 0]) }));
  const xy = [[1, 0, 0], [0, 1, 0]], P2 = ([x, y]) => ({ x, y });
  const arrow = (a, b) => { const d = [b[0] - a[0], b[1] - a[1]], l = Math.hypot(...d) || 1, x = d[0] / l, y = d[1] / l; return `M${b[0] + 7 * x} ${b[1] + 7 * y}L${b[0] - 4 * y} ${b[1] + 4 * x}L${b[0] + 4 * y} ${b[1] - 4 * x}Z`; };
  return (
    <div ref={wrap} data-k="heelview" style={{ position: 'absolute', inset: 0, touchAction: 'none', userSelect: 'none', WebkitUserSelect: 'none', cursor: 'grab' }} onPointerMove={move} onPointerUp={up} onPointerCancel={up}>
      <canvas ref={canvas} data-settled={settled ? '1' : '0'} aria-label="The back of the body at the neck heel, in 3D, with handles to shape it" style={{ position: 'absolute', inset: 0, width: '100%', height: '100%' }} />
      {failed && <div className="toast">3D needs WebGL, which this browser or device has turned off. The drawing and the numbers on the left still shape the heel.</div>}
      <svg width={size.w} height={size.h} style={{ position: 'absolute', inset: 0 }} fill="none">
        <path data-k="heelgreen" d={D(rim.map(seen))} stroke={GREEN} strokeWidth="3.2" strokeLinejoin="round" />
        <path data-k="heelline" d={D(linePts.map(seen))} stroke={LINE} strokeWidth="2.6" strokeLinejoin="round" />
        {SPOTS.map((q) => { const line = D(ribLine(ribs[q], ribs[q].cut)); return <g key={q}><path data-k="rib" d={line} stroke={RIB} strokeWidth={q === rib ? 3.4 : 2.2} /><path d={line} stroke="transparent" strokeWidth="16" data-k="ribpick" data-part={q} style={{ cursor: 'pointer' }} onPointerDown={(e) => { e.stopPropagation(); choose(q); }} /></g>; })}
        {bend.map((q) => <g key={q.w}><line x1={at[0]} y1={at[1]} x2={q.p[0]} y2={q.p[1]} stroke={LINE} strokeWidth="1" /><g data-k={'heel' + q.w} data-part="red" onPointerDown={grab(q.w, point, xy, { n: { ...cur } })} style={{ cursor: 'crosshair' }}><circle cx={q.p[0]} cy={q.p[1]} r="11" fill="transparent" /><circle cx={q.p[0]} cy={q.p[1]} r="4" fill="var(--forge)" stroke={LINE} strokeWidth="1.5" /></g></g>)}
        {R && bends.map(({ h: z, p, from }) => <g key={'b' + z}><line x1={from[0]} y1={from[1]} x2={p[0]} y2={p[1]} stroke={RIB} strokeWidth="1" strokeDasharray="2 3" /><g data-k="ribbend" data-part="yellow" data-h={z} onPointerDown={grab('cut', undefined, [[R.o.x - R.a.x, R.o.y - R.a.y, 0], [0, 0, R.d]], { cut, h: z })} style={{ cursor: 'move' }}><circle cx={p[0]} cy={p[1]} r="12" fill="transparent" /><rect x={p[0] - 5} y={p[1] - 5} width="10" height="10" transform={`rotate(45 ${p[0]} ${p[1]})`} fill="var(--forge)" stroke={RIB} strokeWidth="2" /></g></g>)}
        {R && Math.hypot(...flat([0, 0, 1])) > 0.2 * k && <g data-k="ribdepth" data-part="yellow" onPointerDown={grab('depth', undefined, [[0, 0, 1]], { d: val.drop })} style={{ cursor: 'move' }}>
          <line x1={foot[0]} y1={foot[1]} x2={tip[0]} y2={tip[1]} stroke="var(--ink)" strokeWidth="5" strokeLinecap="round" /><line x1={foot[0]} y1={foot[1]} x2={tip[0]} y2={tip[1]} stroke="var(--text)" strokeWidth="2" /><circle cx={tip[0]} cy={tip[1]} r="13" fill="transparent" /><path d={arrow(foot, tip)} fill="var(--text)" stroke="var(--ink)" strokeWidth="1.5" paintOrder="stroke" />
        </g>}
        {nodes.map((n, i) => { const q = seen([n.x, n.y, 0]), on = i === point, end = i === 0 || i === last; return <g key={i} data-k="heelpoint" data-part="red" data-i={i} onPointerDown={grab(end ? 'end' : 'point', i, xy, { x: n.x, y: n.y })} style={{ cursor: 'move' }}><circle cx={q[0]} cy={q[1]} r="13" fill="transparent" />{end || n.k === 'c' ? <rect x={q[0] - 6} y={q[1] - 6} width="12" height="12" fill={on ? LINE : 'var(--forge)'} stroke={LINE} strokeWidth="2" /> : <circle cx={q[0]} cy={q[1]} r={on ? 7 : 5.5} fill={on ? LINE : 'var(--forge)'} stroke={LINE} strokeWidth="2" />}</g>; })}
      </svg>
      <div className="viewopts" style={{ left: 12, right: 'auto', justifyContent: 'flex-start' }}>
        <button className="btn" data-k="heel-done" onClick={() => setSel(null)}>Done: back to the drawing</button>
        <Seg label="Look from" value="" onChange={(v) => setCam((c) => ({ ...c, az: VIEWS[v][0], pol: VIEWS[v][1], at: [0, 0, 0] }))} options={[{ value: 'three', label: 'Three-quarter' }, { value: 'back', label: 'Back' }, { value: 'treble', label: 'Treble side' }, { value: 'bass', label: 'Bass side' }, { value: 'neck', label: 'Along the neck' }]} />
        <div className="seg" role="group" aria-label="Zoom"><button type="button" aria-label="Closer" onClick={() => zoom(0.8)}>+</button><button type="button" aria-label="Farther" onClick={() => zoom(1.25)}>−</button></div>
        <button className={'btn' + (neckOn ? ' on' : '')} data-k="heel-neck" aria-pressed={neckOn} onClick={() => setNeckOn(!neckOn)}>{neckOn ? 'Hide the neck' : 'Show the neck'}</button>
      </div>
      <PointBar wrap={wrap} size={size} point={cur ? `red:${point}` : `yellow:${rib}`} at={P2(at)} lines={[linePts, rim].map((l) => l.map((p) => P2(seen(p)))).concat(R ? [ribLine(R, cut).map(P2)] : [])} points={[at, tip, foot, ...bends.map((q) => q.p), ...bend.map((q) => q.p)].filter(Boolean).map(P2)}>
        <span className="mono" style={{ fontSize: 11, padding: '0 4px', whiteSpace: 'nowrap' }}>{cur ? (isEnd ? 'End of the red line' : 'Red line') : `${L(R.d)} deep at the edge`}</span>
        {cur && !isEnd && <div className="seg" role="group" aria-label="Point type">
          <button type="button" className={cur.k === 's' ? 'on' : ''} onClick={() => doChange((ds) => setRed(ds, buildHeel(ds).red.map((n, i, all) => (i === point ? smooth(all, i, false) : n))))}>Smooth</button>
          <button type="button" className={cur.k === 'c' ? 'on' : ''} onClick={() => doChange((ds) => setRed(ds, buildHeel(ds).red.map((n, i) => (i === point ? setKind(n, 'c') : n))))}>Corner</button>
        </div>}
        {cur && <button type="button" className="btn small" data-k="heel-add" disabled={nodes.length >= 9} onClick={() => { const r = insertNode(nodes, Math.min(point, last - 1), 0.5, false); doChange((ds) => setRed(ds, r.nodes)); choose(r.index); }}>Add a point after it</button>}
        {cur && !isEnd && nodes.length > 3 && <button type="button" className="btn small" onClick={() => { doChange((ds) => setRed(ds, removeNode(buildHeel(ds).red, point))); choose(point - 1); }}>Delete point</button>}
      </PointBar>
      <div className="hintline"><span><b style={{ color: GREEN }}>━</b> edge of the body · <b style={{ color: LINE }}>━</b> where the carve ends · <b style={{ color: RIB }}>━</b> its curve · <b>△</b> its depth</span><span>Drag to turn · Shift-drag to slide · scroll to zoom</span></div>
    </div>
  );
}
