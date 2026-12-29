import React, { useRef, useState, useEffect, useMemo } from 'react';
import { useSize } from './widgets.jsx';
import { fmtWithUnit, MM_PER_IN } from '../core/units.js';
import { TRUSS_START, backUnder } from '../model/truss.js';

// The truss rod channel, its pocket and its adjuster, drawn like a shop drawing: a cut lengthwise down the
// middle of the neck (seen from its bass side, heel to the left), the neck's top face below it at the same
// scale so the two line up, and a cut straight across at a place that can be slid along. Every edge drags.
// The wood comes from the same cross-sections the 3D picture and the CAD solid are built from.
const C = { wood: 'var(--body)', line: 'var(--bone-dim)', cut: 'var(--torch)', part: 'var(--steel, #9aa0a6)', brass: 'var(--brass)', ink: 'var(--ink)', board: 'rgba(110,74,50,.55)' };

export default function TrussView({ design, g, setSel, edit, begin, commit }) {
  const wrap = useRef(null), svg = useRef(null), drag = useRef(null), held = useRef(null);
  const size = useSize(wrap);
  const [span, setSpan] = useState('end'); // 'end' = close up at the adjuster, 'all' = the whole channel
  const [slice, setSlice] = useState(null); // where the crosswise cut is, along from the nut (null = at the adjuster)
  const [, redraw] = useState(0);
  const u = design.units, neck = g.neck, tr = g.truss, raw = { ...TRUSS_START, ...(design.neck.truss || {}) };
  const L = (v) => fmtWithUnit(v, u);

  useEffect(() => {
    const key = (e) => { if (e.key === 'Escape' && !(e.target && /INPUT|TEXTAREA|SELECT/.test(e.target.tagName))) setSel(null); };
    window.addEventListener('keydown', key);
    return () => window.removeEventListener('keydown', key);
  }, [setSel]);

  // the wood: its top, its back on the centerline, and its two sides, by distance from the nut
  const wood = useMemo(() => {
    if (!neck) return null;
    const hd = neck.head, lead = neck.lead, back = backUnder(neck), rings = hd ? hd.sections.slice(1) : [];
    const end = hd ? Math.min(rings[rings.length - 1].p3[0][1] - g.nutY + 40, lead + hd.length * hd.cos - 1) : lead;
    const face = (s) => (hd ? hd.faceZ(g.nutY + s) - neck.top : 0);
    const half = (s) => {
      if (s <= lead) return [-g.neckHalf(g.nutY + s), g.neckHalf(g.nutY + s)];
      let a = null, b = null;
      for (const q of rings) { const p = q.p3, y = p[0][1] - g.nutY; if (y <= s) a = q; else { b = q; break; } }
      const at = (q) => [q.p3[0][0], q.p3[q.p3.length - 1][0]];
      if (a && b) { const ya = a.p3[0][1] - g.nutY, yb = b.p3[0][1] - g.nutY, t = (s - ya) / (yb - ya || 1), p = at(a), q = at(b); return [p[0] + (q[0] - p[0]) * t, p[1] + (q[1] - p[1]) * t]; }
      if (b) { const h = g.neckHalf(neck.headY), yb = b.p3[0][1] - g.nutY, t = (s - lead) / (yb - lead || 1), q = at(b); return [-h + (q[0] + h) * t, h + (q[1] - h) * t]; }
      // past the transition: the headstock's own outline
      const v = (s - lead) / hd.cos, P = hd.poly; let x0 = Infinity, x1 = -Infinity;
      for (let i = 0; i < P.length; i++) { const p = P[i], q = P[(i + 1) % P.length]; if ((p.y > v) === (q.y > v)) continue; const x = p.x + ((q.x - p.x) * (v - p.y)) / (q.y - p.y); x0 = Math.min(x0, x); x1 = Math.max(x1, x); }
      return x1 > x0 ? [x0, x1] : [0, 0];
    };
    return { end, face, half, under: (x, s) => back(x, g.nutY + s) - neck.top };
  }, [neck, g]);

  if (!neck || !tr || !tr.ready || !wood) return <div ref={wrap} style={{ position: 'absolute', inset: 0 }} />;

  const ac = tr.access, ad = tr.adjuster, head = tr.adjust !== 'heel', heelS = g.heelY - g.nutY;
  const S = (y) => y - g.nutY;
  // ---- what is in view (held still while something is dragged, so the drawing does not move under the pointer) ----
  const tip = head ? S(tr.yHead) : S(tr.yHeel);
  const parts = [tip, ac && S(ac.y0), ac && S(ac.y1), ad && S(ad.y0), ad && S(ad.y1), head ? 0 : heelS].filter((v) => v !== null && v !== undefined);
  let win = span === 'all' ? [heelS - 12, Math.min(wood.end, Math.max(30, ...parts) + 20)] : [Math.min(...parts) - 34, Math.max(...parts) + 26];
  if (drag.current && held.current) win = held.current; else held.current = win;
  const [s0, s1] = win;
  const boardT = neck.board, zHigh = boardT + 5, tall = span === 'all' ? 3 : 1;
  let zLow = -10; for (let s = Math.max(s0, heelS); s <= Math.min(s1, wood.end); s += 3) zLow = Math.min(zLow, wood.under(0, s));
  zLow -= 3;
  const narrow = size.w < 620, padL = 20, padR = 20, topY = 74, footY = 56, gap = 44;
  const crossW = narrow ? 0 : Math.min(300, size.w * 0.3);
  const W = size.w - padL - padR - (crossW ? crossW + 24 : 0), H = size.h - topY - footY - gap;
  let half = 24; for (let s = Math.max(s0, heelS); s <= Math.min(s1, wood.end); s += 5) { const h = wood.half(s); half = Math.max(half, -h[0], h[1]); }
  half = Math.min(half, 46) + 3;
  const k = Math.max(0.4, Math.min(12, W / (s1 - s0), H / ((zHigh - zLow + 2 * half) * tall))), kz = k * tall;
  const ox = padL + (W - (s1 - s0) * k) / 2, spare = Math.max(0, H - (zHigh - zLow + 2 * half) * kz);
  const oz = topY + spare / 3, op = oz + (zHigh - zLow) * kz + gap + half * kz;
  const X = (s) => ox + (s - s0) * k, Z = (z) => oz + (zHigh - z) * kz, P = (x) => op + x * kz; // bass side on top, as in the cut above it
  const path = (l, y) => l.map((p, i) => (i ? 'L' : 'M') + X(p[0]).toFixed(1) + ' ' + y(p[1]).toFixed(1)).join('');
  const a0 = Math.max(s0, heelS), a1 = Math.min(s1, wood.end), along = [];
  for (let s = a0; s < a1; s += span === 'all' ? 2 : 0.5) along.push(s);
  along.push(a1);
  const face = along.map((s) => [s, wood.face(s)]), under = along.map((s) => [s, wood.under(0, s)]);
  // a pocket seen in the lengthwise cut: open upward to the wood's own face
  const box = (ya, yb, depth) => { const a = Math.max(S(ya), a0), b = Math.min(S(yb), a1); if (b <= a) return ''; const roof = along.filter((s) => s > a && s < b); return path([[a, -depth], ...[a, ...roof, b].map((s) => [s, Math.max(-depth, wood.face(s))]), [b, -depth]], Z) + 'Z'; };
  const boardTo = g.nut ? S(g.nut.boardEnd) : 0, boardFrom = Math.max(s0, S(g.boardEndY));

  // ---- dragging ----
  const snap = (v) => { const q = u === 'in' ? MM_PER_IN / 200 : 0.1; return Math.round(v / q) * q; };
  const set = (patch) => edit((d) => { const next = { ...TRUSS_START, ...(d.neck.truss || {}), ...patch }; return { ...d, neck: { ...d.neck, truss: next } }; });
  const grab = (fn) => (e) => {
    e.stopPropagation(); e.preventDefault();
    svg.current.setPointerCapture(e.pointerId);
    begin(); drag.current = { fn, x: e.clientX, y: e.clientY, r: raw, tr, slice: at };
    redraw((n) => n + 1);
  };
  const move = (e) => { const d = drag.current; if (d) d.fn(d, (e.clientX - d.x) / k, (e.clientY - d.y) / kz); };
  const up = () => { if (drag.current) { drag.current = null; commit(); redraw((n) => n + 1); } };
  const lim = (v, a, b) => snap(Math.max(a, Math.min(b, v)));
  const shift = (d, ds) => set({ fromNut: lim(d.r.fromNut - ds, 0, 300) });
  const lengthen = (d, ds) => set({ length: lim(d.r.length - ds, 20, 700) });
  const pocketEnd = (d, ds) => set({ accessLength: lim(d.r.accessLength + (head ? ds : -ds), 0.5, 120) });
  const placePart = (d, ds, dz) => set({ adjAt: snap(Math.max(-60, Math.min(120, d.r.adjAt + (head ? ds : -ds)))), adjDeep: lim((d.tr.adjuster ? d.tr.adjuster.c : d.r.depth / 2) + dz, 0.5, 30) });

  // ---- the crosswise cut ----
  const auto = ad ? (S(ad.y0) + S(ad.y1)) / 2 : ac ? (S(ac.y0) + S(ac.y1)) / 2 : tip + (head ? -10 : 10);
  const at = Math.max(a0 + 0.2, Math.min(a1 - 0.2, slice === null ? auto : slice));
  const [hx0, hx1] = wood.half(at), roof = wood.face(at), inside = (a, b) => at >= S(a) - 1e-6 && at <= S(b) + 1e-6;
  const inPocket = ac && inside(ac.y0, ac.y1), inChannel = inside(tr.yHeel, tr.yHead), inPart = ad && inside(ad.y0, ad.y1);
  const ck = crossW ? Math.min((crossW - 16) / Math.max(30, hx1 - hx0), 11) : 0, cx = size.w - padR - crossW / 2 - ((hx0 + hx1) / 2) * ck, cz = topY + 40 + boardT * ck;
  const cp = (x, z) => `${(cx + x * ck).toFixed(1)} ${(cz - z * ck).toFixed(1)}`;
  const bottom = []; for (let i = 0; i <= 48; i++) { const x = hx0 + ((hx1 - hx0) * (0.5 - 0.5 * Math.cos((Math.PI * i) / 48))); bottom.push([x, wood.under(Math.max(hx0 + 0.02, Math.min(hx1 - 0.02, x)), at)]); }
  const slot = (w, d) => (roof > -d ? `M${cp(-w / 2, roof)}L${cp(-w / 2, -d)}L${cp(w / 2, -d)}L${cp(w / 2, roof)}Z` : '');
  const floorHere = Math.min(roof, inPocket ? -ac.depth : 0, inChannel ? -tr.depth : 0), leftHere = floorHere - wood.under(0, at);

  const handle = (key, x, y, fn, cursor, label, side = 'above') => (
    <g key={key} data-k="truss-handle" data-h={key} onPointerDown={grab(fn)} style={{ cursor }}>
      <circle cx={x} cy={y} r="13" fill="transparent" />
      <rect x={x - 4.5} y={y - 4.5} width="9" height="9" rx="2" fill={C.ink} stroke={C.brass} strokeWidth="1.6" />
      {label && <text x={side === 'right' ? x + 11 : side === 'left' ? x - 11 : x} y={side === 'above' ? y - 11 : side === 'below' ? y + 19 : y + 4} textAnchor={side === 'right' ? 'start' : side === 'left' ? 'end' : 'middle'} fontSize="11" fill={C.brass} style={{ paintOrder: 'stroke', stroke: C.ink, strokeWidth: 3 }}>{label}</text>}
    </g>
  );
  const inView = (s) => s >= s0 && s <= s1;
  const floorS = Math.max(s0 + 14, Math.min(s1, span === 'all' ? (S(tr.yHead) + S(tr.yHeel)) / 2 : head ? tip - 16 : tip + 16));
  const yMid = ad && (S(ad.y0) + S(ad.y1)) / 2, hex = (a, b) => path(a, b) + 'Z';
  const plan = (poly) => hex(poly.map((q) => [S(q.y), q.x]).map(([s, x]) => [Math.max(s0, Math.min(s1, s)), x]), P);
  const planSides = [along.map((s) => [s, wood.half(s)[0]]), along.map((s) => [s, wood.half(s)[1]])];

  // the fit in words, beside the drawing
  const facts = [];
  if (ad) {
    const gap = (q, yes, no) => (!q ? ['is in solid wood', true] : q.v < -0.005 ? [`${no} ${L(-q.v)}`, true] : q.v < 0.005 ? ['just touching', false] : [`${L(q.v)} ${yes}`, false]);
    facts.push(['Each side of the adjuster', ...gap(ad.side, 'of air', 'too tight by')], ['Under it', ...gap(ad.below, 'of air', 'too deep by')]);
    if (ad.loose > 0.01) facts.push(['Buried in solid wood', `${L(ad.loose)} of its length`, true]);
    if (ac) facts.push([head ? 'From it to the pocket’s far end' : 'From it to the pocket’s end', ad.beyond < -0.005 ? `sticks out ${L(-ad.beyond)}` : L(Math.max(0, ad.beyond)), ad.beyond < -0.005]);
    if (ad.tool) facts.push(['A key goes in', ad.tool.straight ? 'straight, along the rod' : `tipped up ${ad.tool.tip.toFixed(0)}° or more`, false]);
  }

  // a pocket that just touches the adjuster all round, to be dragged out from there: no clearance is made up
  const wrapPart = () => {
    begin();
    const r = ad.dia / 2, far = head ? ad.y1 - (ac && ac.boardEnd ? ac.boardEnd : g.nut.boardEnd) : tr.yHeel - ad.y0;
    set({ accessWidth: Math.max(ad.dia, tr.width), accessDepth: Math.max(ad.c + r, tr.depth), accessLength: Math.max(0.5, far) });
    commit();
  };

  return (
    <div ref={wrap} style={{ position: 'absolute', inset: 0 }}>
      <svg ref={svg} data-k="trussview" width={size.w} height={size.h} style={{ display: 'block', touchAction: 'none' }} onPointerMove={move} onPointerUp={up} onPointerCancel={up}>
        <defs><clipPath id="tv-long"><rect x={X(s0)} y={0} width={(s1 - s0) * k} height={size.h} /></clipPath></defs>
        <g clipPath="url(#tv-long)">
          {/* lengthwise, down the middle */}
          <path data-k="tv-wood" d={path(face, Z) + under.slice().reverse().map((p) => 'L' + X(p[0]).toFixed(1) + ' ' + Z(p[1]).toFixed(1)).join('') + 'Z'} fill={C.wood} stroke={C.line} strokeWidth="1.2" />
          <rect x={X(boardFrom)} y={Z(boardT)} width={Math.max(0, X(Math.min(s1, boardTo)) - X(boardFrom))} height={boardT * kz} fill={C.board} stroke={C.line} strokeWidth="1" />
          {g.nut && <rect x={X(S(g.nut.front))} y={Z(boardT + 3)} width={(g.nut.back - g.nut.front) * k} height={3 * kz} fill="var(--bone)" opacity=".8" />}
          <path data-k="tv-channel" d={box(tr.yHeel, tr.yHead, tr.depth)} fill={C.ink} stroke={C.cut} strokeWidth="1.6" />
          {ac && <path data-k="tv-pocket" d={box(ac.y0, ac.y1, ac.depth)} fill={C.ink} stroke={C.cut} strokeWidth="1.6" />}
          {/* the top face, seen from above */}
          <path d={path(planSides[0], P) + planSides[1].slice().reverse().map((p) => 'L' + X(p[0]).toFixed(1) + ' ' + P(p[1]).toFixed(1)).join('') + 'Z'} fill={C.wood} stroke={C.line} strokeWidth="1.2" />
          <line x1={X(s0)} x2={X(s1)} y1={P(0)} y2={P(0)} stroke={C.line} strokeWidth=".8" strokeDasharray="12 4 2 4" opacity=".6" />
          <path data-k="tv-plan-channel" d={plan(tr.channel)} fill={C.ink} stroke={C.cut} strokeWidth="1.6" />
          {ac && <path data-k="tv-plan-pocket" d={plan(ac.poly)} fill={C.ink} stroke={C.cut} strokeWidth="1.6" />}
          <line x1={X(boardTo)} x2={X(boardTo)} y1={P(-half)} y2={P(half)} stroke={C.brass} strokeWidth="1" strokeDasharray="4 4" opacity=".7" />
          {/* where the crosswise cut is taken */}
          {crossW > 0 && <g data-k="tv-slice" onPointerDown={grab((d, ds) => { setSlice(Math.max(a0, Math.min(a1, d.slice + ds))); })} style={{ cursor: 'ew-resize' }}>
            <line x1={X(at)} x2={X(at)} y1={Z(zHigh) - 2} y2={P(half)} stroke="transparent" strokeWidth="12" />
            <line x1={X(at)} x2={X(at)} y1={Z(zHigh) - 2} y2={P(half)} stroke={C.brass} strokeWidth="1" strokeDasharray="10 4" />
          </g>}
          {ad && <g data-k="tv-part" onPointerDown={grab(placePart)} style={{ cursor: 'move' }}>
            <rect x={X(S(ad.y0))} y={Z(-ad.c + ad.r)} width={ad.len * k} height={ad.dia * kz} rx="2" fill={C.part} fillOpacity=".55" stroke={C.part} strokeWidth="1.4" />
            <line x1={X(S(ad.y0)) - 6} x2={X(S(ad.y1)) + 6} y1={Z(-ad.c)} y2={Z(-ad.c)} stroke={C.part} strokeWidth="1" strokeDasharray="8 3 2 3" />
          </g>}
          {ad && <rect data-k="tv-part-plan" onPointerDown={grab((d, ds) => placePart(d, ds, 0))} x={X(S(ad.y0))} y={P(-ad.r)} width={ad.len * k} height={ad.dia * kz} rx="2" fill={C.part} fillOpacity=".55" stroke={C.part} strokeWidth="1.4" style={{ cursor: 'ew-resize' }} />}
        </g>
        {crossW > 0 && <text x={X(at)} y={P(half) + 14} textAnchor="middle" fontSize="11" fill={C.brass}>Cut across here</text>}
        <line x1={X(0)} x2={X(0)} y1={Z(boardT) - 14} y2={Z(boardT)} stroke={C.brass} strokeWidth="1.2" />
        {inView(0) && <text x={X(0)} y={Z(boardT) - 18} textAnchor="middle" fontSize="11" fill={C.brass}>Nut line</text>}
        <text x={X(s0)} y={Z(zHigh) - 8} fontSize="11" fill={C.line}>Cut lengthwise down the middle{tall > 1 ? ', heights ×3' : ''}</text>
        <text x={X(s0)} y={P(-half) - 6} fontSize="11" fill={C.line}>From above, fretboard off{tall > 1 ? ', widths ×3' : ''}</text>
        {/* the edges that drag */}
        {inView(S(tr.yHead)) && handle('start', X(S(tr.yHead)), P(0), (d, ds) => shift(d, ds), 'ew-resize', ac && head ? '' : `starts ${L(tr.fromNut)}`, 'below')}
        {inView(S(tr.yHeel)) && handle('length', X(S(tr.yHeel)), P(0), (d, ds) => lengthen(d, ds), 'ew-resize', `length ${L(tr.length)}`, 'below')}
        {inView(floorS) && handle('depth', X(floorS), Z(-tr.depth), (d, ds, dz) => set({ depth: lim(d.r.depth + dz, 0.5, 30) }), 'ns-resize', L(tr.depth), 'below')}
        {inView(floorS) && handle('width', X(floorS), P(tr.width / 2), (d, ds, dx) => set({ width: lim(d.r.width + 2 * dx, 0.5, 20) }), 'ns-resize', L(tr.width), 'below')}
        {ac && (() => { const e = head ? S(ac.y1) : S(ac.y0), m = ad ? (head ? (S(ad.y1) + e) / 2 : (S(ad.y0) + e) / 2) : (S(ac.y0) + S(ac.y1)) / 2, c = 0.2929 * ac.r; return [
          handle('pocket-end', X(e), P(0), (d, ds) => pocketEnd(d, ds), 'ew-resize', L(ac.length), head ? 'right' : 'left'),
          handle('pocket-depth', X(m), Z(-ac.depth), (d, ds, dz) => set({ accessDepth: lim(d.r.accessDepth + dz, 0.5, 30) }), 'ns-resize', L(ac.depth), 'below'),
          handle('pocket-width', X(m), P(ac.width / 2), (d, ds, dx) => set({ accessWidth: lim(d.r.accessWidth + 2 * dx, 0.5, 30) }), 'ns-resize', L(ac.width), 'below'),
          handle('pocket-corner', X(e + (head ? -c : c)), P(-ac.width / 2 + c), (d, ds, dx) => set({ accessR: lim((d.tr.access ? d.tr.access.r : 0) + ((head ? -ds : ds) + dx) / 2 / 0.2929, 0, d.r.accessWidth / 2) }), 'move', ac.r > 0 ? `corner ${L(ac.r)}` : 'corner', 'above'),
        ]; })()}
        {/* crosswise */}
        {crossW > 0 && <g data-k="tv-cross">
          <text x={size.w - padR - crossW} y={topY} fontSize="11" fill={C.line}>Cut across, {Math.abs(at) < 0.05 ? 'at the nut' : `${L(Math.abs(at))} ${at < 0 ? 'behind' : 'past'} the nut`}</text>
          {at <= boardTo && at >= boardFrom && <path d={`M${cp(hx0, 0)}L${cp(hx0, boardT)}L${cp(hx1, boardT)}L${cp(hx1, 0)}Z`} fill={C.board} stroke={C.line} />}
          <path d={`M${cp(hx0, roof)}` + bottom.map((p) => 'L' + cp(p[0], Math.min(roof, p[1]))).join('') + `L${cp(hx1, roof)}Z`} fill={C.wood} stroke={C.line} strokeWidth="1.2" />
          {inChannel && <path d={slot(tr.width, tr.depth)} fill={C.ink} stroke={C.cut} strokeWidth="1.6" />}
          {inPocket && <path d={slot(ac.width, ac.depth)} fill={C.ink} stroke={C.cut} strokeWidth="1.6" />}
          {inPart && <circle cx={cx} cy={cz + ad.c * ck} r={ad.r * ck} fill={C.part} fillOpacity=".55" stroke={C.part} strokeWidth="1.4" />}
          <text data-k="tv-left" x={cx} y={cz - wood.under(0, at) * ck + 18} textAnchor="middle" fontSize="11" fill={leftHere > 0 ? 'var(--bone)' : C.cut}>{leftHere > 0 ? `${L(leftHere)} of wood under it here` : 'cut right through here'}</text>
        </g>}
        {crossW > 0 && facts.map(([what, says, bad], i) => { const y = cz - wood.under(0, at) * ck + 54 + i * 34; return (
          <g key={what} data-k="tv-fact"><text x={size.w - padR - crossW} y={y} fontSize="11" fill={C.line}>{what}</text><text x={size.w - padR - crossW} y={y + 15} fontSize="12.5" fill={bad ? C.cut : 'var(--bone)'}>{says}</text></g>
        ); })}
      </svg>
      <div className="viewopts" style={{ left: 12, right: 'auto', justifyContent: 'flex-start' }}>
        <button className="btn" onClick={() => setSel(null)}>Done: back to the drawing</button>
        <div className="seg" role="group" aria-label="How much of the channel to show">
          <button type="button" className={span === 'end' ? 'on' : ''} onClick={() => setSpan('end')}>Close up at the adjuster</button>
          <button type="button" className={span === 'all' ? 'on' : ''} onClick={() => setSpan('all')}>Whole channel</button>
        </div>
        {ad && <button className="btn" data-k="wrap-part" onClick={wrapPart}>{ac ? 'Fit the pocket to the adjuster' : 'Add a pocket around the adjuster'}</button>}
        {slice !== null && <button className="btn" onClick={() => setSlice(null)}>Cut across at the adjuster</button>}
      </div>
      <div className="hintline"><span>{ad ? 'Drag any square, or the adjuster itself · fit makes the pocket just touch the adjuster: drag it out for room' : 'Drag any square · choose the adjuster and type its sizes at left to see it here'}</span></div>
    </div>
  );
}
