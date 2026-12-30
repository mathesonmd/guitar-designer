// The two files that go to Aspire: the cutting plan as text (what the add-on reads) and the add-on itself, packed the way
// Vectric's programs install one: a zip, ending in .vgadget, that holds a folder with a script of the same name.
import { makeZip } from './zip.js';
import { GRID } from './cutplan.js';

export const GADGET = 'Black_Chapel_Guitar', PLAN_VERSION = 1;
// The add-on shows its words in an older code page, so nothing outside plain ASCII is sent to it.
const plain = (s) => String(s).replace(/[\u2018\u2019]/g, "'").replace(/[\u201c\u201d]/g, '"').replace(/[\u2013\u2014]/g, '-').normalize('NFKD').replace(/[^\x20-\x7e]/g, '');
const n4 = (v) => String(+v.toFixed(4) || 0);
const COLORS = { outline: [0.85, 0.1, 0.1], guide: [0.6, 0.6, 0.6], area: [0.1, 0.55, 0.3], hold: [0.9, 0.5, 0], nodepth: [0.6, 0.6, 0.6], done: [0.6, 0.6, 0.6], pocket: [0.1, 0.3, 0.85], hole: [0.5, 0.2, 0.7] };

// A path as the add-on reads it. An arc is given by its center and direction, so there is no doubt which way it bulges.
function spans(p) {
  const v = p.verts, out = [n4(v[0].x), n4(v[0].y)], n = v.length;
  for (let i = 0; i < (p.closed ? n : n - 1); i++) {
    const a = v[i], b = v[(i + 1) % n], u = a.bulge || 0;
    if (Math.abs(u) < 1e-6) { out.push('L', n4(b.x), n4(b.y)); continue; }
    const h = (1 - u * u) / (4 * u); out.push('A', n4(b.x), n4(b.y), n4((a.x + b.x) / 2 - (b.y - a.y) * h), n4((a.y + b.y) / 2 + (b.x - a.x) * h), u > 0 ? '1' : '0');
  }
  return out.join(' ');
}
const row = (z, from, n) => { const out = []; for (let i = 0; i < n;) { const v = Math.round(z[from + i] * 100); let k = 1; while (i + k < n && Math.round(z[from + i + k] * 100) === v) k++; out.push(k > 1 ? `${v}*${k}` : String(v)); i += k; } return out.join(' '); };

export function planFile(plan) {
  const L = [['BLACK CHAPEL CUTTING PLAN', PLAN_VERSION], ['name', plain(plan.name) || 'Guitar'], ['blank', n4(plan.W), n4(plan.L), n4(plan.T)], ['units', plan.units], ['zero', plan.shop.zero], ['safe', n4(plan.shop.safe)], ['leave', n4(plan.shop.leave)]];
  for (const b of plan.bits) L.push(['bit', b.key, n4(b.d), n4(b.depth), b.key === 'finish' ? 'ball' : b.key.startsWith('drill') ? 'drill' : 'flat', plain(b.what)]);
  for (const t of plan.notes) L.push(['note', plain(t)]);
  for (const s of plan.sides) {
    L.push(['side', s.side, s.title]);
    for (const q of s.layers) L.push(['layer', q.name, ...COLORS[q.use]]);
    for (const p of s.paths) L.push(p.circle ? ['circle', p.layer, n4(p.circle.x), n4(p.circle.y), n4(p.circle.r)] : ['path', p.layer, p.closed ? 1 : 0, spans(p)]);
    for (const o of s.ops) {
      L.push(['op', `${String(o.n).padStart(2, '0')} ${plain(o.name)}`, o.kind, o.bits.join('+'), n4(o.depth), o.layers[0]]);
      if (o.kind === 'outline') { L.push(['tabs', n4(plan.shop.tabLen), n4(o.tabThick)]); for (const t of o.tabs) L.push(['tab', n4(t.x), n4(t.y)]); }
    }
    const r = plan.relief && plan.relief[s.side];
    if (r && s.ops.some((o) => o.kind === 'finish3d')) { L.push(['relief', r.nx, r.ny]); for (let j = 0; j < r.ny; j++) L.push(['row', row(r.z, j * r.nx, r.nx)]); }
  }
  L.push(['end']);
  return L.map((q) => q.join('\t')).join('\r\n') + '\r\n';
}

export const gadgetFile = (script) => makeZip([{ name: `${GADGET}/${GADGET}.lua`, data: script.replace(/\r?\n/g, '\r\n') }, { name: `${GADGET}/${GADGET}.txt`, data: 'Makes a two-sided Aspire job, with its toolpaths, from a cutting plan saved in the Black Chapel Guitar Designer.\r\n' }]);

export function gadgetReadme(plan, planName) {
  const size = (v) => (plan.units === 'in' ? `${(v / 25.4).toFixed(3)} in` : `${v.toFixed(2)} mm`), both = plan.order.length > 1, dow = plan.dowels.length > 0;
  return [
    plan.name, 'Cutting plan for Vectric Aspire, from the Black Chapel Studios Guitar Designer', '',
    'THIS IS A FIRST VERSION',
    'The add-on has been checked against Vectric\'s own documentation, with a stand-in for Aspire. It has not yet been run in',
    'Aspire itself, and nothing has been cut from it. Preview every toolpath before you cut.', '',
    'INSTALL THE ADD-ON (ONCE)',
    `1. Unzip this folder.`, '2. In Aspire, open the Gadgets menu and choose Install Gadget.', `3. Pick ${GADGET}.vgadget. If it is not in the Gadgets menu afterward, close Aspire and open it again.`, '',
    'MAKE THE JOB', '1. In the Gadgets menu, choose Black Chapel Guitar.', `2. Pick ${planName}.`, '3. Pick each bit from your own tool list. Its feed, speed and depth per pass come with it.', '4. Press "Make the job", then preview each side.', '',
    'THE BLANK',
    `  ${size(plan.W)} wide, ${size(plan.L)} long, planed to exactly ${size(plan.T)} thick. Every depth is measured from its face.`,
    '  The guitar\'s centerline runs up the middle of the blank.',
    `  X and Y are zero at the bottom left corner. Z is zero ${plan.shop.zero === 'bed' ? 'at the bottom of the blank' : 'on the face that is up'}. You can move them in Aspire's Job Setup.`,
    ...(both && dow ? [`  Dowels: ${size(plan.shop.dowel)}, on the centerline, ${plan.dowels.map((d) => size(d.y)).join(' and ')} up from the bottom edge.`, '  The first cut drills them through the blank and into the spoilboard. Push dowels in, below the surface of the wood,', '  before you go on. After the first side, lift the blank off, turn it over like the page of a book, and set it back on', '  the same dowels.'] : []),
    ...(both && !dow ? ['  Push the blank into the same blocks at the bottom left corner on both sides. This works only if the blank is square', '  and exactly the width given here, because turning it over swaps its left and right edges.'] : []), '',
    'THE CUTS, IN ORDER',
    ...plan.ordered.flatMap((s) => [`  ${s.title}${both ? (s.first ? ', cut first' : ', after turning over') : ''}`, ...s.ops.map((o) => `    ${String(o.n).padStart(2, '0')} ${o.name}: ${size(o.depth)} deep${o.what ? `, ${o.what}` : ''}`)]), '',
    ...(plan.notes.length ? ['GOOD TO KNOW', ...plan.notes.map((t) => `  - ${t}`), ''] : []),
    `The contours are a grid of heights ${GRID} mm apart, measured off the same 3D model the STEP file holds.`, '', 'Black Chapel Studios. blackchapelstudios.com', '',
  ].map(plain).join('\r\n');
}
