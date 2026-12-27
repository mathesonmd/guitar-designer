// A page that draws a guitar of known size and looks at it the way a camera would: tipped, turned, on a wooden bench.
// The browser takes the "photo". The perspective is the browser's own, sharing no code with the app.
import { STARTERS } from '../src/model/design.js';
import { flattenNodes, expandOutline } from '../src/core/path.js';

export const SHOT = { w: 1500, h: 950 };
// `scale` in millimeters; `behind` is how far the middle of the saddles sits behind the scale line; `tip` in degrees.
export function guitarPage({ scale = 628.65, behind = 1.5, tip = 9, turn = 90 } = {}) {
  const body = flattenNodes(expandOutline(STARTERS.jstyle ? STARTERS.jstyle.outline : STARTERS.tstyle.outline), true, 0.1), d = `M${body.map((p) => `${p.x.toFixed(2)} ${p.y.toFixed(2)}`).join('L')}Z`;
  const fret = (n) => scale * 2 ** (-n / 12), half = (y) => 21.5 + (28 - 21.5) * (scale - y) / 475, end = fret(22.4), strings = [-2.5, -1.5, -0.5, 0.5, 1.5, 2.5];
  const frets = Array.from({ length: 22 }, (_, i) => { const y = fret(i + 1), x = half(y); return `<path d="M${-x} ${y}H${x}" stroke="#d9d6cc" stroke-width="2"/>`; }).join('');
  const dots = [3, 5, 7, 9, 15, 17, 19, 21].map((n) => `<circle cx="0" cy="${(fret(n) + fret(n - 1)) / 2}" r="3.2" fill="#f2efe6"/>`).join('') + [-9, 9].map((x) => `<circle cx="${x}" cy="${(fret(12) + fret(11)) / 2}" r="3.2" fill="#f2efe6"/>`).join('');
  const svg = `<svg width="1000" height="1500" viewBox="-500 -1050 1000 1500" style="position:absolute;left:0;top:0"><g transform="scale(1 -1)">
    <path d="${d}" fill="#7c2f1e" stroke="#3a140c" stroke-width="2"/>
    <path d="M-24 ${scale + 3}C-30 ${scale + 40} -42 ${scale + 60} -40 ${scale + 160}L0 ${scale + 185}L40 ${scale + 160}C42 ${scale + 60} 30 ${scale + 40} 24 ${scale + 3}Z" fill="#5a2114" stroke="#2c0f08" stroke-width="1.5"/>
    <path d="M${-half(scale)} ${scale}L${-half(end)} ${end}H${half(end)}L${half(scale)} ${scale}Z" fill="#2c211b"/><rect x="${-half(scale)}" y="${scale}" width="${2 * half(scale)}" height="5" fill="#f3eee0"/>${frets}${dots}
    <rect x="-37" y="120" width="74" height="34" rx="3" fill="#1b1b1b"/><rect x="-37" y="24" width="74" height="34" rx="3" fill="#1b1b1b"/>
    <rect x="-41" y="${-behind - 9}" width="82" height="18" rx="4" fill="#b9bcc0"/>${strings.map((k) => `<rect x="${k * 10.4 - 3}" y="${-behind - 2.5}" width="6" height="5" fill="#6c7075"/><path d="M${k * 7} ${scale}L${k * 10.4} ${-behind}" stroke="#c9ccd1" stroke-width="1"/>`).join('')}
    <circle cx="105" cy="-55" r="11" fill="#d7b26a"/><circle cx="120" cy="-95" r="11" fill="#d7b26a"/></g></svg>`;
  return `<body style="margin:0;width:${SHOT.w}px;height:${SHOT.h}px;overflow:hidden;background:repeating-linear-gradient(4deg,#cdb591 0 46px,#c4aa84 46px 92px)"><div style="position:absolute;left:0;top:0;width:${SHOT.w}px;height:${SHOT.h}px;perspective:2600px;perspective-origin:50% 50%">
    <div style="position:absolute;left:${SHOT.w / 2 - 500}px;top:${SHOT.h / 2 - 800}px;width:1000px;height:1500px;transform-origin:500px 800px;transform:rotate(${turn}deg) rotateX(${tip}deg) scale(1.28)">${svg}
    ${[['nut', 0, scale], ['fret', 0, scale / 2], ['bridge', 0, -behind], ['left', -120, 60], ['right', 120, 60]].map(([k, x, y]) => `<i data-at="${k}" style="position:absolute;left:${500 + x}px;top:${1050 - y}px;width:0;height:0"></i>`).join('')}</div></div></body>`;
}
