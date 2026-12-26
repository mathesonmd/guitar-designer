import React, { useRef, useState, useEffect, useMemo } from 'react';
import * as THREE from 'three';
import { useSize, Seg } from './widgets.jsx';
import { attachOrbit, clampPole } from './orbit.js';
import PointBar from './PointBar.jsx';
import { fmtWithUnit } from '../core/units.js';
import { neckTriangles } from '../model/neckmesh.js';
import { backUnder } from '../model/truss.js';
import { setRidgePoint, addRidgePoint, removeRidgePoint, ridgePoints, ridgePointName } from './ridgeEdit.js';

// The ridge volute shaped by hand, on the neck itself in 3D. Three guide lines lie on the wood: the ridge, the
// foot of the ramp and the end of the cove (model/neck.js, ridgeSurface). At each of the ridge's points there
// is a round handle that slides on the wood, and an arrow that lifts it; the foot and the cove's end have a
// smaller handle each. The picture has no perspective, so the side view is true and a drag is the same size everywhere.
const RIDGE = '#ff7a3c', RAMP = '#d86bc4', COVE = '#4fc3b8';
const VIEWS = { three: [2.45, 1.0], back: [Math.PI, Math.PI / 2 - 0.001], side: [Math.PI / 2, Math.PI / 2 - 0.001], under: [Math.PI, 0.55] };

// The three directions of a picture taken from there: out toward the eye, and the screen's right and up.
function eyeOf(cam) {
  const sp = Math.sin(cam.pol), cp = Math.cos(cam.pol), out = [sp * Math.sin(cam.az), -cp, sp * Math.cos(cam.az)];
  const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]], unit = (a) => { const l = Math.hypot(...a) || 1; return a.map((v) => v / l); };
  const right = unit(cross([0, 1, 0], out));
  return { out, right, up: cross(out, right) };
}
// Where the volute was last looked at from: it stays put while its shape, or its style, is changed.
let held = { az: VIEWS.three[0], pol: VIEWS.three[1], half: 46, at: [0, 0, 0] };

export default function VoluteView({ design, g, sel, setSel, edit, begin, commit }) {
  const wrap = useRef(null), canvas = useRef(null), three = useRef(null), drag = useRef(null), waiting = useRef(null);
  const size = useSize(wrap);
  const [cam, setCam] = useState(held);
  held = cam;
  const [failed, setFailed] = useState(false);
  const u = design.units, neck = g.neck, hd = neck && neck.head, ridge = hd && hd.ridge;
  const L = (v) => fmtWithUnit(v, u);

  useEffect(() => {
    let renderer;
    try { renderer = new THREE.WebGLRenderer({ canvas: canvas.current, antialias: true, alpha: true }); } catch (e) { setFailed(true); return undefined; }
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    const scene = new THREE.Scene(), camera = new THREE.OrthographicCamera(-1, 1, 1, -1, 1, 4000);
    scene.add(new THREE.AmbientLight(0xffffff, 0.3));
    const light = new THREE.DirectionalLight(0xffffff, 0.78); scene.add(light, light.target);
    const mesh = new THREE.Mesh(new THREE.BufferGeometry(), new THREE.MeshPhongMaterial({ color: 0xc9a878, shininess: 45, specular: 0x262626 }));
    scene.add(mesh);
    three.current = { renderer, scene, camera, light, mesh };
    return () => { mesh.geometry.dispose(); mesh.material.dispose(); renderer.dispose(); three.current = null; };
  }, []);
  useEffect(() => {
    const key = (e) => { if (e.key === 'Escape' && !(e.target && /INPUT|TEXTAREA|SELECT/.test(e.target.tagName))) setSel(null); };
    window.addEventListener('keydown', key);
    return () => window.removeEventListener('keydown', key);
  }, [setSel]);

  const headY = neck ? neck.headY : 0; // where the headstock begins: the ridge is measured from there
  // ---- the camera: where a point in space lands on the screen ----
  const eye = useMemo(() => eyeOf(cam), [cam.az, cam.pol]); // eslint-disable-line
  const k = Math.max(0.5, Math.min(size.w, size.h) / (2 * cam.half)); // pixels to a millimeter
  const target = neck ? [cam.at[0], headY + 6 + cam.at[1], neck.top - 10 + cam.at[2]] : [0, 0, 0];
  const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
  const flat = (v) => [dot(v, eye.right) * k, -dot(v, eye.up) * k]; // a direction in space, on the screen
  const seen = (p) => { const q = flat([p[0] - target[0], p[1] - target[1], p[2] - target[2]]); return [size.w / 2 + q[0], size.h / 2 + q[1]]; };

  const skin = useMemo(() => (neck && hd ? neckTriangles(neck) : null), [neck, hd]);
  const back = useMemo(() => (neck && ridge ? backUnder(neck) : null), [neck, ridge]);
  useEffect(() => {
    const st = three.current; if (!st || !skin) return;
    st.mesh.geometry.dispose();
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(skin.positions, 3)); geo.setAttribute('normal', new THREE.BufferAttribute(skin.normals, 3));
    st.mesh.geometry = geo;
  }, [skin]);
  useEffect(() => {
    const st = three.current; if (!st || !size.w || !size.h) return;
    st.renderer.setSize(size.w, size.h, false);
    const c = st.camera, w = size.w / 2 / k, h = size.h / 2 / k;
    c.left = -w; c.right = w; c.top = h; c.bottom = -h; c.updateProjectionMatrix();
    c.position.set(target[0] + eye.out[0] * 1500, target[1] + eye.out[1] * 1500, target[2] + eye.out[2] * 1500); c.up.set(0, 1, 0); c.lookAt(...target);
    // the light comes from beside the eye, high and to the left, so the hollow and the ramp shade differently from any side
    st.light.position.set(...target.map((v, i) => v + eye.out[i] * 300 - eye.right[i] * 330 + eye.up[i] * 260)); st.light.target.position.set(...target); st.light.target.updateMatrixWorld();
    st.renderer.render(st.scene, c);
  });

  const raw = design.neck.head.ridge;
  const pickKey = (sel && sel.side) || 'r', pick = ridge ? Math.min((sel && sel.i) || 0, ridgePoints(ridge, pickKey).length - 1) : 0;
  const choose = (i, side) => setSel({ kind: 'volute', i, side });
  const store = (next) => edit((d) => ({ ...d, neck: { ...d.neck, head: { ...d.neck.head, ridge: next } } }));

  // ---- where things are on the wood ----
  const sign = (key) => (key === 'l' ? -1 : 1);
  const at = (a, s, key) => { const x = sign(key) * Math.min(a, 0.985) * hd.armHalf(s, key, s < 0 ? neck.halfAt(headY + s) : undefined); return [x, headY + s, back(x, headY + s)]; };
  // is the back of the neck at this place turned toward the eye?
  const facing = (a, s, key) => { const e = 0.8, p = at(a, s, key), q = at(a, s + e, key), r = at(Math.max(0, a - 0.05), s, key), m = [q[0] - p[0], q[1] - p[1], q[2] - p[2]], n = [r[0] - p[0], r[1] - p[1], r[2] - p[2]]; if (a < 0.03) return eye.out[2] < 0.15; let c = [m[1] * n[2] - m[2] * n[1], m[2] * n[0] - m[0] * n[2], m[0] * n[1] - m[1] * n[0]]; if (c[2] > 0) c = c.map((v) => -v); return dot(c, eye.out) > -0.02 * Math.hypot(...c); };
  const lineOf = (key, place) => { const runs = [[]]; for (let i = 0; i <= 36; i++) { const a = i / 36, s = place(ridge.side[key], a); if (facing(a, s, key)) runs[runs.length - 1].push(seen(at(a, s, key))); else if (runs[runs.length - 1].length) runs.push([]); } return runs.filter((r) => r.length > 1).map((r) => r.map((p, i) => (i ? 'L' : 'M') + p[0].toFixed(1) + ' ' + p[1].toFixed(1)).join('')).join(''); };

  // ---- dragging ----
  const world = (e) => { const r = wrap.current.getBoundingClientRect(); return [e.clientX - r.left, e.clientY - r.top]; };
  const flush = () => { const q = waiting.current; waiting.current = null; if (q) q(); };
  const later = (fn) => { if (!waiting.current) requestAnimationFrame(flush); waiting.current = fn; }; // at most one change of shape a frame
  const grab = (what, i, key) => (e) => {
    e.stopPropagation(); e.preventDefault(); wrap.current.setPointerCapture(e.pointerId);
    choose(i, key); begin();
    const p = ridgePoints(ridge, key)[i], n = ridgePoints(ridge, key).length, half = hd.armHalf(p.s, key);
    // which numbers this handle moves, and which way each of them carries it on the screen. The back slopes, so a
    // place farther along is also a little deeper.
    const slope = (s) => (hd.backZ(headY + s + 1) - hd.backZ(headY + s - 1)) / 2;
    const ways = what === 'lift' ? [['out', flat([0, 0, -1])]]
      : what === 'ramp' ? [['ramp', flat([0, -1, -slope(p.s - p.ramp)])]]
        : what === 'cove' ? [['cove', flat([0, 1, slope(p.s + p.cove)])]]
          : [['s', flat([0, 1, slope(p.s)])], ...(i > 0 && i < n - 1 ? [['a', flat([sign(key) * half, 0, 0])]] : [])];
    drag.current = { what, i, key, from: world(e), p: { ...p }, ways, raw, made: ridge };
  };
  const move = (e) => {
    const dr = drag.current; if (!dr) return;
    const w = world(e), dx = w[0] - dr.from[0], dy = w[1] - dr.from[1];
    // the amounts that bring the handle nearest the pointer (a way that points nearly straight at the eye moves little)
    const W = dr.ways, damp = (v) => v[0] * v[0] + v[1] * v[1]; const patch = {};
    if (W.length === 1) { const v = W[0][1]; patch[W[0][0]] = dr.p[W[0][0]] + (v[0] * dx + v[1] * dy) / Math.max(damp(v), (0.25 * k) ** 2); }
    else {
      const [A, B] = [W[0][1], W[1][1]], hx = Math.max(1, hd.armHalf(dr.p.s, dr.key)), soft = (0.12 * k) ** 2, aa = damp(A) + soft, bb = damp(B) / (hx * hx) + soft, ab = (A[0] * B[0] + A[1] * B[1]) / hx, ra = A[0] * dx + A[1] * dy, rb = (B[0] * dx + B[1] * dy) / hx, det = aa * bb - ab * ab;
      patch.s = dr.p.s + (ra * bb - rb * ab) / det; patch.a = dr.p.a + (rb * aa - ra * ab) / det / hx;
    }
    later(() => store(setRidgePoint(dr.raw, dr.made, dr.key, dr.i, patch)));
  };
  const up = () => { const dr = drag.current; if (!dr) return; drag.current = null; flush(); commit(); setCam((c) => ({ ...c })); };
  // turning, sliding and zooming (orbit.js); a press on a handle or a button is left to it
  useEffect(() => {
    const px = () => { const r = wrap.current.getBoundingClientRect(); return Math.max(1, Math.min(r.width, r.height)); };
    const slid = (c, dx, dy, mm) => { const e = eyeOf(c); return c.at.map((v, i) => Math.max(-150, Math.min(150, v - (e.right[i] * dx - e.up[i] * dy) * mm))); };
    return attachOrbit(wrap.current, {
      skip: (e) => !!e.target.closest('.viewopts,.float') || (e.type === 'pointerdown' && !!e.target.closest('[data-side]')),
      turn: (da, dp) => setCam((c) => ({ ...c, az: c.az + da, pol: clampPole(c.pol + dp) })),
      slide: (dx, dy) => setCam((c) => ({ ...c, at: slid(c, dx, dy, (2 * c.half) / px()) })),
      zoom: (f, x, y) => setCam((c) => { const half = Math.max(8, Math.min(200, c.half * f)), g = half / c.half; return { ...c, half, at: slid(c, -x * (1 - g), -y * (1 - g), (2 * c.half) / px()) }; }),
    });
  }, []);
  const zoom = (f) => setCam((c) => ({ ...c, half: Math.max(8, Math.min(200, c.half * f)) }));
  const doChange = (next) => { if (!next) return; begin(); store(next); commit(); };

  const handles = [];
  if (ridge) for (const key of ['l', 'r']) ridgePoints(ridge, key).forEach((p, i) => {
    if (!i && key === 'l') return; // the center belongs to both sides and is drawn once
    const on = pick === i && (i === 0 || pickKey === key || !ridge.treble), c = at(p.a, p.s, key);
    const tip = [c[0], c[1], c[2] - 30 / k]; // the arrow always looks the same length
    handles.push({ key, i, p, on, own: pick === i && (i === 0 || pickKey === key), ridge: facing(p.a, p.s, key) && seen(c), tip: seen(tip), ramp: p.out > 0 || i === 0 ? facing(p.a, p.s - p.ramp, key) && seen(at(p.a, p.s - p.ramp, key)) : null, cove: p.out > 0 || i === 0 ? facing(p.a, p.s + p.cove, key) && seen(at(p.a, p.s + p.cove, key)) : null });
  });
  const cur = ridge ? ridgePoints(ridge, pickKey)[pick] : null, count = ridge ? ridgePoints(ridge, pickKey).length : 0, liftShows = Math.hypot(...flat([0, 0, -1])) > 0.25 * k;
  const own = handles.find((h) => h.own), barAt = own && own.ridge ? { x: own.ridge[0], y: own.ridge[1] } : { x: size.w / 2, y: size.h };
  const barLines = ridge ? ['l', 'r'].flatMap((key) => [(s, a) => s.s(a), (s, a) => s.s(a) - (s.out(a) > 0.02 ? s.ramp(a) : 0), (s, a) => s.s(a) + (s.out(a) > 0.02 ? s.cove(a) : 0)].map((place) => Array.from({ length: 19 }, (_, i) => { const a = i / 18, q = seen(at(a, place(ridge.side[key], a), key)); return { x: q[0], y: q[1] }; }))) : [];
  const nut = [0, 1].map((i) => seen([(i ? 1 : -1) * (neck.halfAt(g.nutY) + 5), g.nutY, neck.top]));
  return (
    <div ref={wrap} data-k="voluteview" style={{ position: 'absolute', inset: 0, touchAction: 'none', userSelect: 'none', WebkitUserSelect: 'none', cursor: 'grab' }} onPointerMove={move} onPointerUp={up} onPointerCancel={up}>
      <canvas ref={canvas} aria-label="The back of the neck at the headstock, in 3D, with handles to shape the volute" style={{ position: 'absolute', inset: 0, width: '100%', height: '100%' }} />
      {failed && <div className="toast">3D needs WebGL, which this browser or device has turned off. The number boxes on the left still shape the volute.</div>}
      <svg width={size.w} height={size.h} style={{ position: 'absolute', inset: 0 }}>
        <line x1={nut[0][0]} y1={nut[0][1]} x2={nut[1][0]} y2={nut[1][1]} stroke="var(--brass)" strokeWidth="1" strokeDasharray="3 4" />
        <text x={nut[1][0] + 5} y={nut[1][1] + 4} fontSize="11" fill="var(--brass)">Nut line</text>
        {ridge && ['l', 'r'].map((key) => <g key={key} fill="none" strokeLinecap="round">
          <path d={lineOf(key, (s, a) => s.s(a) - (s.out(a) > 0.02 ? s.ramp(a) : 0))} stroke={RAMP} strokeWidth="1.5" strokeDasharray="5 4" />
          <path d={lineOf(key, (s, a) => s.s(a) + (s.out(a) > 0.02 ? s.cove(a) : 0))} stroke={COVE} strokeWidth="1.5" strokeDasharray="5 4" />
          <path data-k="ridgeline" d={lineOf(key, (s, a) => s.s(a))} stroke={RIDGE} strokeWidth="2.2" />
        </g>)}
        {handles.map((h) => (
          <g key={h.key + h.i} opacity={h.on ? 1 : 0.8}>
            {h.ramp && <g data-k="ramp" data-i={h.i} data-side={h.key} onPointerDown={grab('ramp', h.i, h.key)} style={{ cursor: 'move' }}><circle cx={h.ramp[0]} cy={h.ramp[1]} r="12" fill="transparent" /><circle cx={h.ramp[0]} cy={h.ramp[1]} r={h.on ? 5 : 3.5} fill={h.on ? RAMP : 'var(--forge)'} stroke={RAMP} strokeWidth="1.5" /></g>}
            {h.cove && <g data-k="cove" data-i={h.i} data-side={h.key} onPointerDown={grab('cove', h.i, h.key)} style={{ cursor: 'move' }}><circle cx={h.cove[0]} cy={h.cove[1]} r="12" fill="transparent" /><circle cx={h.cove[0]} cy={h.cove[1]} r={h.on ? 5 : 3.5} fill={h.on ? COVE : 'var(--forge)'} stroke={COVE} strokeWidth="1.5" /></g>}
            {h.ridge && liftShows && <g data-k="lift" data-i={h.i} data-side={h.key} onPointerDown={grab('lift', h.i, h.key)} style={{ cursor: 'move' }}>
              <line x1={h.ridge[0]} y1={h.ridge[1]} x2={h.tip[0]} y2={h.tip[1]} stroke="var(--ink)" strokeWidth="5" strokeLinecap="round" />
              <line x1={h.ridge[0]} y1={h.ridge[1]} x2={h.tip[0]} y2={h.tip[1]} stroke="var(--text)" strokeWidth="2" />
              <circle cx={h.tip[0]} cy={h.tip[1]} r="11" fill="transparent" />
              <path d={(() => { const d = [h.tip[0] - h.ridge[0], h.tip[1] - h.ridge[1]], l = Math.hypot(...d) || 1, x = d[0] / l, y = d[1] / l; return `M${h.tip[0] + 7 * x} ${h.tip[1] + 7 * y}L${h.tip[0] - 4 * y} ${h.tip[1] + 4 * x}L${h.tip[0] + 4 * y} ${h.tip[1] - 4 * x}Z`; })()} fill="var(--text)" stroke="var(--ink)" strokeWidth="1.5" paintOrder="stroke" />
            </g>}
            {h.ridge && <g data-k="ridge" data-i={h.i} data-side={h.key} onPointerDown={grab('ridge', h.i, h.key)} style={{ cursor: 'move' }}><circle cx={h.ridge[0]} cy={h.ridge[1]} r="13" fill="transparent" /><circle cx={h.ridge[0]} cy={h.ridge[1]} r={h.on ? 7 : 5.5} fill={h.on ? RIDGE : 'var(--forge)'} stroke={RIDGE} strokeWidth="2" /></g>}
          </g>
        ))}
      </svg>
      <div className="viewopts" style={{ left: 12, right: 'auto', justifyContent: 'flex-start' }}>
        <button className="btn" onClick={() => setSel(null)}>Done: back to the drawing</button>
        <Seg label="Look from" value="" onChange={(v) => setCam((c) => ({ ...c, az: VIEWS[v][0], pol: VIEWS[v][1], at: [0, 0, 0] }))} options={[{ value: 'three', label: 'Three-quarter' }, { value: 'back', label: 'Back' }, { value: 'side', label: 'Side' }, { value: 'under', label: 'From the heel' }]} />
        <div className="seg" role="group" aria-label="Zoom"><button type="button" aria-label="Closer" onClick={() => zoom(0.8)}>+</button><button type="button" aria-label="Farther" onClick={() => zoom(1.25)}>−</button></div>
      </div>
      {ridge && (
        <PointBar wrap={wrap} size={size} point={`${pickKey}:${pick}`} at={barAt} lines={barLines} points={handles.flatMap((h) => [h.ridge, h.ridge && liftShows && h.tip, h.ramp, h.cove]).filter(Boolean).map(([x, y]) => ({ x, y }))}>
          <span className="mono" style={{ fontSize: 11, padding: '0 4px', whiteSpace: 'nowrap' }}>{ridgePointName(pick, count)}{ridge.treble && pick ? (pickKey === 'l' ? ', bass side' : ', treble side') : ''}: {L(Math.abs(cur.s))} {cur.s < 0 ? 'behind' : 'past'} the headstock’s start, {L(cur.out)} high</span>
          <button type="button" className="btn small" disabled={count >= 8} onClick={() => { const r = addRidgePoint(raw, ridge, pickKey, pick); if (r) { doChange(r.ridge); choose(r.index, pickKey); } }}>Add a point beside it</button>
          {pick > 0 && pick < count - 1 && <button type="button" className="btn small" onClick={() => { doChange(removeRidgePoint(raw, ridge, pickKey, pick)); choose(pick - 1, pickKey); }}>Delete point</button>}
        </PointBar>
      )}
      <div className="hintline"><span>{ridge ? <><b style={{ color: RIDGE }}>●</b> ridge · <b>△</b> its height · <b style={{ color: RAMP }}>●</b> foot of the ramp · <b style={{ color: COVE }}>●</b> end of the cove</> : 'The numbers on the left shape this one'}</span><span>Drag to turn · right-drag or Shift-drag to slide · scroll to zoom</span></div>
    </div>
  );
}
