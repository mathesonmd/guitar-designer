// The settings of the flush cover over a cavity in the back, on that cavity's card.
import React from 'react';
import { Len, Num, Seg, Check, Row, Basis } from './widgets.jsx';
import { COVER_HOW } from '../data/howto.js';
import { COVER_BASIS, HOLDS, OPENS, ENDS, MAGNETS, magnetListed, withMagnet } from '../data/covers.js';
import { fmtWithUnit } from '../core/units.js';

const badge = (b, text) => <Basis kind={b[0]} text={text} />;

// The recess cut through along the cover, back face up. Not to scale: depths are drawn much larger than lengths.
function CoverCut({ made, lid }) {
  const W = 268, x0 = 34, x1 = 234, y0 = 20, th = 13, floor = y0 + th, inX0 = x0 + 34, inX1 = x1 - 34, wood = 'rgba(200,147,90,.28)', line = 'var(--bone-dim)';
  const tip = made.tip, px = x1 - (tip ? Math.max(24, ((x1 - x0) * tip.run) / (tip.s1 - tip.s0)) : 0), low = floor + 11, hole = made.way === 'hole', notch = made.way === 'notch', mag = made.hold === 'magnets', R = Math.max(inX1, tip ? px : 0);
  const right = tip ? (tip.step ? `H${px}V${low}H${x1}` : `H${px}L${x1} ${low}`) : `H${x1}`;
  const ends = [[x0 + 17, 1], [tip ? px - 12 : x1 - (notch ? 24 : 17), 2]], hx = inX1 - 22, cav = Math.min(inX1, tip ? px - 24 : inX1, notch ? x1 - 42 : inX1);
  return (
    <svg data-k="cover-cut" viewBox={`0 0 ${W} 92`} width="100%" style={{ display: 'block', margin: '6px 0' }} role="img" aria-label="The cover in its recess, cut through along its length. Not to scale.">
      <path d={`M0 ${y0}H${x0}V${floor}H${inX0}V78H${cav}V${floor}${right}V${y0}H${W}V92H0Z`} fill={wood} />
      {notch && <path d={`M${x1 - 14} ${floor}V${floor + 15}H${x1 + 16}V${y0}H${x1}V${floor}Z`} fill="var(--paper)" stroke="none" />}
      <path d={`M0 ${y0}H${x0}V${floor}H${inX0}V78H${cav}V${floor}${notch ? `H${x1 - 14}V${floor + 15}H${x1 + 16}V${y0}H${W}` : `${right}V${y0}H${W}`}`} fill="none" stroke={line} strokeWidth="1.2" />
      {tip && <path d={`M${x0 + 1.5} ${y0 - 14}L${px} ${floor - th}L${x1 - 2} ${y0 + 8}`} fill="none" stroke="var(--torch)" strokeWidth="1.3" strokeDasharray="4 3" />}
      {(hole ? [[x0 + 1.5, hx - 13], [hx + 13, x1 - 1.5]] : [[x0 + 1.5, x1 - 1.5]]).map(([a, b]) => <rect key={a} x={a} y={y0} width={b - a} height={th - 0.6} fill="var(--bone)" opacity=".82" />)}
      {made.hold !== 'none' && ends.filter(([x]) => x < R + 40).map(([x, k]) => (mag
        ? <g key={k}><rect x={x - 6} y={floor} width="12" height="10" fill="var(--steel)" />{lid.mate && <rect x={x - 6} y={floor - 6} width="12" height="5.4" fill="var(--steel)" />}</g>
        : <path key={k} d={`M${x - 6} ${y0}H${x + 6}L${x + 2} ${y0 + 5}V${floor + 16}L${x} ${floor + 20}L${x - 2} ${floor + 16}V${y0 + 5}Z`} fill="var(--steel)" />))}
      {tip && <path d={`M${x1 - 12} 2V13M${x1 - 16} 9L${x1 - 12} 14L${x1 - 8} 9`} fill="none" stroke="var(--torch)" strokeWidth="1.5" />}
      <text x={W / 2} y="89" textAnchor="middle" fontSize="9" fill="var(--bone-dim)">Cut through its length. Not to scale.</text>
    </svg>
  );
}

export default function CoverPanel({ c, made, units: u, set }) {
  const lid = c.lid, put = (patch) => set({ lid: { ...lid, ...patch } }), L = (v) => fmtWithUnit(v, u), mag = lid.hold === 'magnets', screws = lid.hold === 'screws', way = screws ? 'none' : lid.open, mu = lid.magIn ? 'in' : 'mm', listed = magnetListed(lid), own = lid.magOwn || (lid.magD > 0 && !listed);
  return (<>
    <Row label="Cover thickness" htmlFor="cv-thick" basis={badge(COVER_BASIS.thick, COVER_HOW.thick)}><Len id="cv-thick" units={u} value={c.coverDepth} min={0.5} max={12} onChange={(q) => set({ coverDepth: q })} /></Row>
    <Row label="Ledge width" htmlFor="cv-ledge" basis={badge(COVER_BASIS.ledge, COVER_HOW.ledge)}><Len id="cv-ledge" units={u} value={c.ledge} min={1} max={30} onChange={(q) => set({ ledge: q })} /></Row>
    <Row label="Held in by"><Seg label="Held in by" value={lid.hold} options={HOLDS} onChange={(q) => put({ hold: q, at: null })} /></Row>
    {mag && <>
      <Row label="Magnets sold in"><Seg label="Magnets sold in" value={mu} options={[{ value: 'mm', label: 'Millimeters' }, { value: 'in', label: 'Inches' }]} onChange={(q) => put({ magIn: q === 'in', ...(own ? {} : { magD: 0, magT: 0 }) })} /></Row>
      <Row label="Magnet size, across x thick" wide basis={badge(COVER_BASIS.magnet, COVER_HOW.magnet)}><select id="cv-magnet" aria-label="Magnet size, across x thick" value={own ? 'own' : listed ? listed.label : ''} onChange={(e) => { const m = MAGNETS[mu].find((q) => q.label === e.target.value); put(m ? { ...withMagnet(lid, m.d, m.t), magOwn: false } : { magOwn: true }); }}>
        {!listed && !own && <option value="">Pick your magnet’s size</option>}{MAGNETS[mu].map((m) => <option key={m.label} value={m.label}>{m.label}</option>)}<option value="own">Another size</option></select></Row>
      {own && <>
      <Row label="Magnet across" htmlFor="cv-magd" basis={badge(COVER_BASIS.magnet, COVER_HOW.magD)}><Len id="cv-magd" units={mu} value={lid.magD} min={0} max={30} onChange={(q) => put(withMagnet(lid, q, lid.magT))} /></Row>
      <Row label="Magnet thickness" htmlFor="cv-magt" basis={badge(COVER_BASIS.magnet, COVER_HOW.magT)}><Len id="cv-magt" units={mu} value={lid.magT} min={0} max={15} onChange={(q) => put({ magT: q })} /></Row>
      </>}
      {!(lid.magD > 0 && lid.magT > 0) && <p className="warnline" data-k="cover-nomagnet">{own ? 'Type both sizes.' : 'Pick the size of your magnets.'} Until then no holes are made for them.</p>}
    </>}
    {!screws && <Row label="Comes off by" wide><select id="cv-open" aria-label="Comes off by" value={lid.open} onChange={(e) => put({ open: e.target.value })}>{Object.entries(OPENS).map(([k, t]) => <option key={k} value={k}>{t}</option>)}</select></Row>}
    {way !== 'none' && <Row label={way === 'tip' ? 'End you press' : 'At the end'} wide><select id="cv-end" aria-label={way === 'tip' ? 'End you press' : 'At the end'} value={lid.end} onChange={(e) => put({ end: e.target.value })}>{Object.entries(ENDS).map(([k, t]) => <option key={k} value={k}>{t}</option>)}</select></Row>}
    {made && <CoverCut made={made} lid={lid} />}
    {way === 'tip' && <>
      <Row label="Its floor" basis={<Basis kind="assumed" text={COVER_HOW.step} />}><Seg label="Its floor" value={lid.tipStep ? 'step' : 'slope'} options={[{ value: 'slope', label: 'Slopes down' }, { value: 'step', label: 'Flat step' }]} onChange={(q) => put({ tipStep: q === 'step' })} /></Row>
      <Row label="Length of that end" htmlFor="cv-tiplong" basis={badge(COVER_BASIS.open, COVER_HOW.tipLong)}><Len id="cv-tiplong" units={u} value={lid.tipLong} min={3} max={100} onChange={(q) => put({ tipLong: q })} /></Row>
      <Row label="How much lower" htmlFor="cv-tipdrop" basis={badge(COVER_BASIS.open, COVER_HOW.tipDrop)}><Len id="cv-tipdrop" units={u} value={lid.tipDrop} min={0.2} max={15} onChange={(q) => put({ tipDrop: q })} /></Row>
      {made && made.tip && <p className="note" data-k="cover-rise">Pressed all the way down, the other end lifts about {L(made.tip.rise)}.</p>}
    </>}
    {(way === 'notch' || way === 'hole') && <Row label={way === 'hole' ? 'Hole across' : 'Notch across'} htmlFor="cv-finger" basis={badge(COVER_BASIS.open, COVER_HOW.finger)}><Len id="cv-finger" units={u} value={lid.fingerD} min={5} max={50} onChange={(q) => put({ fingerD: q })} /></Row>}
    {way === 'notch' && <Row label="How far below the ledge" htmlFor="cv-notch" basis={badge(COVER_BASIS.open, COVER_HOW.notch)}><Len id="cv-notch" units={u} value={lid.notchDeep} min={0.5} max={30} onChange={(q) => put({ notchDeep: q })} /></Row>}
    {lid.hold !== 'none' && <Row label={mag ? 'Magnets' : 'Screws'} htmlFor="cv-n" basis={badge(COVER_BASIS.spare, COVER_HOW.n)}><Num id="cv-n" value={made ? made.spots.length || lid.n : lid.n} min={1} max={12} onChange={(q) => put({ n: Math.round(q), at: null })} /></Row>}
    {mag && <>
      <Row label=""><Check id="cv-mate" checked={lid.mate} onChange={(q) => put({ mate: q })}>Pockets for magnets in the cover too</Check></Row>
      {lid.mate && <Row label="Depth of those pockets" htmlFor="cv-mated" basis={badge(COVER_BASIS.mate, COVER_HOW.mate)}><Len id="cv-mated" units={u} value={lid.mateDeep} min={0.2} max={12} onChange={(q) => put({ mateDeep: q })} /></Row>}
    </>}
    {screws && <>
      <Row label="Hole in the cover" htmlFor="cv-screwd" basis={badge(COVER_BASIS.screw, COVER_HOW.screwD)}><Len id="cv-screwd" units={u} value={lid.screwD} min={0.5} max={10} onChange={(q) => put({ screwD: q })} /></Row>
      <Row label="Hole in the wood" htmlFor="cv-pilotd" basis={badge(COVER_BASIS.screw, COVER_HOW.pilotD)}><Len id="cv-pilotd" units={u} value={lid.pilotD} min={0.5} max={8} onChange={(q) => put({ pilotD: q })} /></Row>
      <Row label="How deep in the wood" htmlFor="cv-pilotdeep" basis={<Basis kind="assumed" text={COVER_HOW.pilotDeep} />}><Len id="cv-pilotdeep" units={u} value={lid.pilotDeep} min={0} max={40} onChange={(q) => put({ pilotDeep: q })} /></Row>
      {!(lid.pilotDeep > 0) && <p className="note" data-k="cover-nodepth">Not entered yet. Until it is, these holes are circles with no depth in the CNC files and are left out of the 3D file.</p>}
    </>}
    {lid.hold !== 'none' && <>
      <Row label="In from the recess’s edge" htmlFor="cv-inset" basis={badge(COVER_BASIS.spare, COVER_HOW.inset)}><Len id="cv-inset" units={u} value={lid.inset} min={1} max={40} onChange={(q) => put({ inset: q })} /></Row>
      <Row label="Wood around each" htmlFor="cv-holdpost" basis={badge(COVER_BASIS.spare, COVER_HOW.post)}><Len id="cv-holdpost" units={u} value={lid.post} min={0} max={20} onChange={(q) => put({ post: q })} /></Row>
      {lid.at && <div className="addrow"><button className="btn small" data-k="cover-even" onClick={() => put({ at: null })}>Space them evenly again</button></div>}
    </>}
    <Row label="Air around the cover" htmlFor="cv-gap" basis={badge(COVER_BASIS.spare, COVER_HOW.gap)}><Len id="cv-gap" units={u} value={lid.gap} min={0} max={3} onChange={(q) => put({ gap: q })} /></Row>
  </>);
}
