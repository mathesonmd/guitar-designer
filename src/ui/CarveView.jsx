import React, { useRef, useState, useEffect, useMemo } from 'react';
import * as THREE from 'three';
import { useSize, Seg } from './widgets.jsx';
import { attachOrbit } from './orbit.js';
import PointBar from './PointBar.jsx';
import { fmtWithUnit } from '../core/units.js';
import { flattenNodes, insertNode, removeNode } from '../core/path.js';
import { buildBodyMesh, triangles } from '../model/mesh.js';
import { topoLines, grabPull, movePull, setCarve, carveDepth, valueAt, carvePatch } from '../model/carve.js';

// The carved top shaped on the wood itself, with its topographic lines (model/carve.js). A line taken hold of anywhere is pulled level, at its
// own height; the arrow at a pulled place raises or lowers the wood there instead. No perspective, so a drag is the same size everywhere.
const TOPO = '#1f6fd6', FLAT = '#ee3b32', PULL = '#f0b400';
const VIEWS = { three: [0.45, 1.98], top: [0, Math.PI / 2 - 0.001], tail: [0, 2.7], treble: [1.15, 1.75], bass: [-1.15, 1.75] };
function eyeOf(cam) {
  const sp = Math.sin(cam.pol), cp = Math.cos(cam.pol), out = [sp * Math.sin(cam.az), cp, sp * Math.cos(cam.az)], cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]], unit = (a) => { const l = Math.hypot(...a) || 1; return a.map((v) => v / l); };
  const right = unit(cross([0, 1, 0], out)); return { out, right, up: cross(out, right) };
}
let held = { az: VIEWS.three[0], pol: VIEWS.three[1], half: 235, at: [0, 0, 0] };

export default function CarveView({ design, g, slow, sel, setSel, edit, begin, commit }) {
  const wrap = useRef(null), canvas = useRef(null), three = useRef(null), drag = useRef(null), waiting = useRef(null), size = useSize(wrap), [cam, setCam] = useState(held); held = cam;
  const [failed, setFailed] = useState(false), u = design.units, L = (v) => fmtWithUnit(v, u), T = design.body.thickness, f = g.carve, c = design.body.carve, flat = f.flatNodes;
  const pull = Number.isInteger(sel.i) && c.pulls[sel.i] ? sel.i : -1, spot = Number.isInteger(sel.f) && flat[sel.f] ? sel.f : -1, choose = (q) => setSel({ kind: 'carve', in3d: true, ...q });
  useEffect(() => {
    let renderer; try { renderer = new THREE.WebGLRenderer({ canvas: canvas.current, antialias: true, alpha: true }); } catch (e) { setFailed(true); return undefined; }
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2)); const scene = new THREE.Scene(), camera = new THREE.OrthographicCamera(-1, 1, 1, -1, 1, 6000); scene.add(new THREE.AmbientLight(0xffffff, 0.4));
    const light = new THREE.DirectionalLight(0xffffff, 0.7), front = new THREE.DirectionalLight(0xffffff, 0.16); scene.add(light, light.target, front, front.target);
    const body = new THREE.Mesh(new THREE.BufferGeometry(), new THREE.MeshPhongMaterial({ color: 0xc2976a, shininess: 45, specular: 0x2c2c2c })); scene.add(body); three.current = { renderer, scene, camera, light, front, body };
    return () => { body.geometry.dispose(); body.material.dispose(); renderer.dispose(); three.current = null; };
  }, []);
  useEffect(() => { const key = (e) => { if (e.target && /INPUT|TEXTAREA|SELECT/.test(e.target.tagName)) return; if (e.key === 'Escape') setSel(null); if ((e.key === 'Delete' || e.key === 'Backspace') && pull >= 0) { e.preventDefault(); drop(pull); } }; window.addEventListener('keydown', key); return () => window.removeEventListener('keydown', key); });

  // ---- the camera, and where a place in space is on the screen ----
  const eye = useMemo(() => eyeOf(cam), [cam.az, cam.pol]), k = Math.max(0.2, Math.min(size.w, size.h) / (2 * cam.half)), target = [cam.at[0], (g.bbox.y0 + g.bbox.y1) / 2 + cam.at[1], T + cam.at[2]]; // eslint-disable-line
  const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2], way = (v) => [dot(v, eye.right) * k, -dot(v, eye.up) * k], seen = (p) => { const q = way([p[0] - target[0], p[1] - target[1], p[2] - target[2]]); return [size.w / 2 + q[0], size.h / 2 + q[1]]; };
  // the place on the level at height z that is under a place on the screen (null when that level is seen edge-on)
  const onLevel = (sx, sy, z) => { const [ax, ay] = way([1, 0, 0]), [bx, by] = way([0, 1, 0]), o = seen([0, 0, z]), dx = sx - o[0], dy = sy - o[1], det = ax * by - bx * ay; return Math.abs(det) < 0.02 * k * k ? null : { x: (dx * by - bx * dy) / det, y: (ax * dy - dx * ay) / det }; };

  // ---- the wood: the whole body when the hand is still, a quick skin of its top while something is being dragged ----
  const settled = slow.of === design && slow.solid && slow.g3, wood = useMemo(() => (settled ? buildBodyMesh(slow.solid, slow.g3.outline) : carvePatch(f, g.outline, T, triangles)), [settled, settled ? slow.solid : f]); // eslint-disable-line
  useEffect(() => { const st = three.current; if (!st) return; st.body.geometry.dispose(); const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.BufferAttribute(wood.positions, 3)); geo.setAttribute('normal', new THREE.BufferAttribute(wood.normals, 3)); st.body.geometry = geo; }, [wood]);
  useEffect(() => {
    const st = three.current; if (!st || !size.w || !size.h) return; st.renderer.setSize(size.w, size.h, false);
    const cm = st.camera, w = size.w / 2 / k, h = size.h / 2 / k; cm.left = -w; cm.right = w; cm.top = h; cm.bottom = -h; cm.updateProjectionMatrix(); cm.position.set(...target.map((v, i) => v + eye.out[i] * 2500)); cm.up.set(0, 1, 0); cm.lookAt(...target);
    // (a low light from the upper left, fixed to the guitar, so every swell and hollow shows)
    for (const [l, d] of [[st.light, [-520, 420, 360]], [st.front, eye.out.map((v) => v * 700)]]) { l.position.set(...target.map((v, i) => v + d[i])); l.target.position.set(...target); l.target.updateMatrixWorld(); }
    st.renderer.render(st.scene, cm);
  });

  // ---- the lines ----
  const topo = useMemo(() => topoLines(f), [f]), D = (pts) => pts.map((p, i) => (i ? 'L' : 'M') + p[0].toFixed(1) + ' ' + p[1].toFixed(1)).join(''), flatPts = useMemo(() => flattenNodes(flat, true, 0.3), [flat]);
  const pulls = c.pulls.map((p) => ({ ...p, d: carveDepth(c, p.t) }));

  // ---- dragging ----
  const at = (e) => { const r = wrap.current.getBoundingClientRect(); return [e.clientX - r.left, e.clientY - r.top]; }, flush = () => { const q = waiting.current; waiting.current = null; if (q) q(); }, later = (fn) => { if (!waiting.current) requestAnimationFrame(flush); waiting.current = fn; };
  const drop = (i) => { begin(); edit((d) => setCarve(d, { pulls: d.body.carve.pulls.filter((_, q) => q !== i) })); commit(); choose({}); };
  const hold = (e, dr) => { e.stopPropagation(); e.preventDefault(); wrap.current.setPointerCapture(e.pointerId); begin(); drag.current = { ...dr, from: at(e) }; };
  const onTopo = (d) => (e) => { if (e.button !== 0) return; const p = onLevel(...at(e), T - d); if (!p) return; const got = grabPull(f, c.pulls, p, 13 / k); if (!got) return; hold(e, { what: 'pull', f, z: T - carveDepth(c, got.pulls[got.i].t), i: got.i, pulls: got.pulls, off: { x: got.pulls[got.i].x - p.x, y: got.pulls[got.i].y - p.y } }); choose({ i: got.i }); };
  const move = (e) => {
    const dr = drag.current; if (!dr) return; const w = at(e);
    if (dr.what === 'high') { const v = way([0, 0, 1]), l = v[0] * v[0] + v[1] * v[1], up = ((w[0] - dr.from[0]) * v[0] + (w[1] - dr.from[1]) * v[1]) / Math.max(l, (0.15 * k) ** 2), t = valueAt(c, Math.max(0, dr.d - up)); later(() => edit((d) => setCarve(d, { pulls: d.body.carve.pulls.map((p, i) => (i === dr.i ? { ...p, t } : p)) }))); return; }
    const p = onLevel(...w, dr.z); if (!p) return;
    if (dr.what === 'pull') { if (!dr.on && Math.hypot(w[0] - dr.from[0], w[1] - dr.from[1]) < 3) return; dr.on = true; later(() => edit((d) => setCarve(d, { pulls: movePull(dr.f, dr.pulls, dr.i, { x: p.x + dr.off.x, y: p.y + dr.off.y }) }))); }
    else later(() => edit((d) => setCarve(d, { flat: { symmetric: false, nodes: dr.nodes.map((n, i) => (i === dr.i ? { ...n, x: Math.round((p.x + dr.off.x) * 100) / 100, y: Math.round((p.y + dr.off.y) * 100) / 100 } : n)) } })));
  };
  const up = () => { if (!drag.current) return; const dr = drag.current; drag.current = null; flush(); commit(); if (dr.what === 'pull' && !dr.on && dr.i >= c.pulls.length) choose({}); setCam((q) => ({ ...q })); };
  useEffect(() => {
    const px = () => { const r = wrap.current.getBoundingClientRect(); return Math.max(1, Math.min(r.width, r.height)); }, slid = (q, dx, dy, mm) => { const e = eyeOf(q); return q.at.map((v, i) => Math.max(-300, Math.min(300, v - (e.right[i] * dx - e.up[i] * dy) * mm))); };
    return attachOrbit(wrap.current, {
      skip: (e) => !!e.target.closest('.viewopts,.float') || (e.type === 'pointerdown' && !!e.target.closest('[data-part]')), turn: (da, dp) => setCam((q) => ({ ...q, az: q.az + da, pol: Math.max(0.35, Math.min(2.85, q.pol + dp)) })), slide: (dx, dy) => setCam((q) => ({ ...q, at: slid(q, dx, dy, (2 * q.half) / px()) })),
      zoom: (z, x, y) => setCam((q) => { const half = Math.max(20, Math.min(500, q.half * z)), r = half / q.half; return { ...q, half, at: slid(q, -x * (1 - r), -y * (1 - r), (2 * q.half) / px()) }; }),
    });
  }, []);
  const zoom = (z) => setCam((q) => ({ ...q, half: Math.max(20, Math.min(500, q.half * z)) })), P2 = ([x, y]) => ({ x, y });
  const P = pull >= 0 ? pulls[pull] : null, N = spot >= 0 ? flat[spot] : null, foot = P ? seen([P.x, P.y, T - P.d]) : null, tall = 30 / k, tip = P ? seen([P.x, P.y, T - P.d + tall]) : null, stands = P && Math.hypot(...way([0, 0, 1])) > 0.2 * k, place = foot || (N ? seen([N.x, N.y, T]) : null);
  const arrow = (a, b) => { const d = [b[0] - a[0], b[1] - a[1]], l = Math.hypot(...d) || 1, x = d[0] / l, y = d[1] / l; return `M${b[0] + 7 * x} ${b[1] + 7 * y}L${b[0] - 4 * y} ${b[1] + 4 * x}L${b[0] + 4 * y} ${b[1] - 4 * x}Z`; };
  const doFlat = (nodes) => { begin(); edit((d) => setCarve(d, { flat: { symmetric: false, nodes } })); commit(); };
  return (
    <div ref={wrap} data-k="carveview" style={{ position: 'absolute', inset: 0, touchAction: 'none', userSelect: 'none', WebkitUserSelect: 'none', cursor: 'grab' }} onPointerMove={move} onPointerUp={up} onPointerCancel={up}>
      <canvas ref={canvas} data-settled={settled ? '1' : '0'} aria-label="The carved top in 3D, with lines to drag" style={{ position: 'absolute', inset: 0, width: '100%', height: '100%' }} />
      {failed && <div className="toast">3D needs WebGL, which this browser or device has turned off. The same lines can be dragged on the drawing.</div>}
      <svg width={size.w} height={size.h} style={{ position: 'absolute', inset: 0 }} fill="none">
        {topo.map(({ d, lines }) => lines.map((l, i) => { const path = D(l.map((p) => seen([p.x, p.y, T - d]))), on = P && Math.abs(P.d - d) < 0.05; return <g key={d + '-' + i}><path data-k="topo" d={path} stroke={on ? PULL : TOPO} strokeWidth={on ? 2.6 : 1.5} strokeLinejoin="round" /><path d={path} stroke="transparent" strokeWidth="13" data-k="topopick" data-part="topo" style={{ cursor: 'move' }} onPointerDown={onTopo(d)} /></g>; }))}
        <path data-k="carveflat" d={D([...flatPts, flatPts[0]].map((p) => seen([p.x, p.y, T])))} stroke={FLAT} strokeWidth="2.4" strokeLinejoin="round" />
        {flat.map((n, i) => { const q = seen([n.x, n.y, T]); return <g key={i} data-k="flatpoint" data-part="flat" onPointerDown={(e) => { const p = onLevel(...at(e), T); if (!p || e.button !== 0) return; hold(e, { what: 'flat', i, z: T, nodes: flat, off: { x: n.x - p.x, y: n.y - p.y } }); choose({ f: i }); }} style={{ cursor: 'move' }}><circle cx={q[0]} cy={q[1]} r="13" fill="transparent" /><circle cx={q[0]} cy={q[1]} r={i === spot ? 7 : 5.5} fill={i === spot ? FLAT : 'var(--forge)'} stroke={FLAT} strokeWidth="2" /></g>; })}
        {pulls.map((p, i) => { const q = seen([p.x, p.y, T - p.d]); return <g key={'p' + i} data-k="pull" data-part="topo" data-i={i} onPointerDown={onTopo(p.d)} style={{ cursor: 'move' }}><circle cx={q[0]} cy={q[1]} r="13" fill="transparent" /><circle cx={q[0]} cy={q[1]} r={i === pull ? 7 : 5} fill={i === pull ? PULL : 'var(--forge)'} stroke={PULL} strokeWidth="2.4" /></g>; })}
        {stands && <g data-k="pullheight" data-part="height" onPointerDown={(e) => hold(e, { what: 'high', i: pull, d: P.d })} style={{ cursor: 'move' }}>
          <line x1={foot[0]} y1={foot[1]} x2={tip[0]} y2={tip[1]} stroke="var(--ink)" strokeWidth="5" strokeLinecap="round" /><line x1={foot[0]} y1={foot[1]} x2={tip[0]} y2={tip[1]} stroke="var(--text)" strokeWidth="2" /><circle cx={tip[0]} cy={tip[1]} r="13" fill="transparent" /><path d={arrow(foot, tip)} fill="var(--text)" stroke="var(--ink)" strokeWidth="1.5" paintOrder="stroke" />
        </g>}
      </svg>
      <div className="viewopts" style={{ left: 12, right: 'auto', justifyContent: 'flex-start' }}>
        <button className="btn" data-k="carve-done" onClick={() => setSel(null)}>Done: back to the drawing</button>
        <Seg label="Look from" value="" onChange={(v) => setCam((q) => ({ ...q, az: VIEWS[v][0], pol: VIEWS[v][1], at: [0, 0, 0] }))} options={[{ value: 'three', label: 'Three-quarter' }, { value: 'top', label: 'Above' }, { value: 'treble', label: 'Treble side' }, { value: 'bass', label: 'Bass side' }, { value: 'tail', label: 'Along the neck' }]} />
        <div className="seg" role="group" aria-label="Zoom"><button type="button" aria-label="Closer" onClick={() => zoom(0.8)}>+</button><button type="button" aria-label="Farther" onClick={() => zoom(1.25)}>−</button></div>
      </div>
      {place && <PointBar wrap={wrap} size={size} point={P ? `pull:${pull}` : `flat:${spot}`} at={P2(place)} lines={P ? topo.filter((q) => Math.abs(q.d - P.d) < 0.05).flatMap((q) => q.lines.map((l) => l.map((p) => P2(seen([p.x, p.y, T - q.d]))))) : [flatPts.map((p) => P2(seen([p.x, p.y, T])))]} points={[place, stands && tip].filter(Boolean).map(P2)} others={[]}>
        <span className="mono" style={{ fontSize: 11, padding: '0 4px', whiteSpace: 'nowrap' }}>{P ? `${L(P.d)} below the middle` : 'The flat middle'}</span>
        {P && <button type="button" className="btn small" data-k="pull-remove" onClick={() => drop(pull)}>Let it spring back</button>}
        {N && <button type="button" className="btn small" data-k="flat-add" onClick={() => { const r = insertNode(flat, spot, 0.5, true); doFlat(r.nodes); choose({ f: r.index }); }}>Add a point after it</button>}
        {N && flat.length > 3 && <button type="button" className="btn small" onClick={() => { doFlat(removeNode(flat, spot)); choose({}); }}>Delete point</button>}
      </PointBar>}
      <div className="hintline"><span><b style={{ color: TOPO }}>━</b> drag any line · <b style={{ color: FLAT }}>━</b> the flat middle · <b>△</b> raise or lower it</span><span>Drag the wood to turn · Shift-drag to slide · scroll to zoom</span></div>
    </div>
  );
}
