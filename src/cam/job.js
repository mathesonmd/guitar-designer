// From the cutting plan and the shop's bits to files a router can run, each one cut on paper and compared with the design first.
import { toolpaths } from './toolpaths.js';
import { writeGcode } from './gcode.js';
import { cutBlank, wanted, check } from './simulate.js';
import { expandArcs } from '../core/arcfit.js';
import { circlePoly } from '../core/poly.js';
import { cleanBit } from '../data/cam.js';

export const shapesOf = (side) => (op) => side.paths.filter((p) => op.layers.includes(p.layer)).map((p) => (p.circle ? circlePoly(p.circle.x, p.circle.y, p.circle.r) : expandArcs(p.verts, true, 0.01)));
export const bitsOf = (plan, shop) => Object.fromEntries(plan.bits.map((b) => [b.key, cleanBit(shop.bits && shop.bits[b.key])]));
// What still has to be typed in before any G-code can be made: [{ key, field }].
export function missing(plan, shop) {
  const t = bitsOf(plan, shop), out = []; for (const b of plan.bits) for (const f of ['n', 'rpm', 'feed', 'plunge', 'pass', 'flute']) if (!(t[b.key][f] > 0) && !(f === 'flute' && b.key.startsWith('drill'))) out.push({ key: b.key, field: f }); return out;
}
// Two bits with one number would send the wrong one into the wood.
export const clash = (plan, shop) => { const t = bitsOf(plan, shop), seen = new Map(); for (const b of plan.bits) { const n = t[b.key].n; if (n > 0) { if (seen.has(n)) return n; seen.set(n, b.key); } } return null; };

const BAD_AREA = 3; // square millimeters cut more than 0.15 mm below the design before a job is refused
export function* makeJob(plan, shop, units) {
  const tools = bitsOf(plan, shop); for (const b of plan.bits) if (!tools[b.key].flute) tools[b.key].flute = 1000;
  yield 'Working out the toolpaths…';
  const sides = toolpaths(plan, { tools, clearStep: shop.clearStep, finishStep: shop.finishStep || shop.finish / 10, skin: shop.skin, slope: shop.slope, passes: shop.passes, oneWay: shop.oneWay, wall: shop.wall });
  yield 'Writing the G-code…';
  const files = writeGcode(sides, plan, tools, { units, changer: shop.changer, lengths: shop.control === 'centroid' ? shop.centroidLengths : shop.lengths, zero: shop.zero, wait: 0, control: shop.control }), numbers = Object.fromEntries(plan.bits.map((b) => [tools[b.key].n, { d: b.d, ball: b.key === 'finish' }])), checks = [];
  for (const side of plan.ordered) {
    yield `Cutting the ${side.title.toLowerCase()} on screen…`;
    const mine = files.filter((f) => f.side === side.side), cut = cutBlank(mine.map((f) => ({ text: f.text, tool: shop.changer ? null : tools[f.bits[0]].n })), { W: plan.W, L: plan.L, T: plan.T, z0: shop.zero === 'bed' ? 0 : plan.T, bits: numbers, grid: 0.6 }), r = check(cut, wanted(plan, side, cut, shapesOf(side)));
    checks.push({ side: side.side, title: side.title, cut, ...r, crashes: cut.crashes, bad: cut.bad, left: r.proudArea > BAD_AREA && r.proud > 0.5, /* (less than that is sanding, and its height is given) */ ok: r.deepArea <= BAD_AREA && !cut.crashes.length && !cut.bad.length, minutes: mine.reduce((t, f) => t + f.minutes, 0), changes: sides.find((q) => q.side === side.side).steps.reduce((n, s, i, a) => n + (i && a[i - 1].bit !== s.bit ? 1 : 0), 0) });
  }
  return { sides, files, checks, ok: checks.every((c) => c.ok) };
}

const EOL = '\r\n', ways = { level: 'along the slope, so each pass stays close to level', edge: 'following the edge of the body', grain: 'with the grain, along the length of the body' };
export const fileNames = (job, name, ext) => job.files.map((f) => { const same = job.files.filter((q) => q.side === f.side), k = same.indexOf(f); return `${f.order + 1}-${name}-${f.side}${same.length > 1 ? `-${k + 1}-${f.bits[0]}` : ''}.${ext}`; });
export function readme(job, plan, shop, units, names) {
  const k = units === 'in' ? 25.4 : 1, u = units === 'in' ? 'in' : 'mm', s = (v) => `${+(v / k).toFixed(units === 'in' ? 3 : 1)} ${u}`, t = bitsOf(plan, shop), off = (v) => (v < 0.0005 * 25.4 ? `under ${s(0.0254)}` : s(v)), L = [];
  L.push(`${plan.name || 'Guitar'}`, 'G-code for the body, from the Black Chapel Studios Guitar Designer', '', 'THIS IS A BETA', 'The files were cut on screen and compared with the design. They have not been run on a router. Look at them in your', 'control\'s own preview, then run them in the air above the blank, before you cut wood you care about.', '');
  L.push('THE BLANK', `  ${s(plan.W)} wide, ${s(plan.L)} long, planed to exactly ${s(plan.T)} thick. The grain runs along its length.`, `  X0 Y0 is the bottom left corner of the blank, for both sides. Z0 is the ${shop.zero === 'bed' ? 'machine bed under the blank' : 'face that is up'}.`);
  if (plan.dowels.length) L.push(`  Dowels: ${s(shop.dowel)}, on the centerline, ${plan.dowels.map((d) => s(d.y)).join(' and ')} up from the bottom edge. The first cut drills them`, '  through the blank and into the spoilboard. The router then stops: push the dowels in below the surface of the wood, and press start.', '  For the second side, turn the blank over like the page of a book, onto the same dowels.');
  else if (!plan.one) L.push('  Blocks at the bottom left corner. Turn the blank over like the page of a book, against the same blocks.');
  L.push('', 'THE BITS'); for (const b of plan.bits) L.push(`  T${t[b.key].n}  ${s(b.d)} ${b.what.toLowerCase()}: ${t[b.key].rpm} rpm, feed ${s(t[b.key].feed)} a minute, plunge ${s(t[b.key].plunge)} a minute, ${s(t[b.key].pass)} a pass. Reaches ${s(b.depth)}.`);
  L.push('', 'THE FILES, IN ORDER'); job.files.forEach((f, i) => { const side = job.sides.find((q) => q.side === f.side), steps = side.steps.filter((q) => f.bits.includes(q.bit)); L.push(`  ${names[i]}`, `    about ${Math.max(1, Math.round(f.minutes))} minutes at your feeds, not counting tool changes or slowing down for corners`); steps.forEach((q) => L.push(`    T${t[q.bit].n}  ${q.name}${q.how && q.how.length ? `: ${[...new Set(q.how.map((h) => ways[h.way]))].join('; ')}` : ''}`)); });
  L.push('', 'THE CHECK'); for (const c of job.checks) L.push(`  ${c.title}: the deepest cut below the design is ${off(c.deep)}, and the most wood left above it is ${off(c.proud)}, away from edges.${c.left ? ' That wood is in corners or narrow places the bits cannot reach: clean it out by hand.' : ''}`);
  if (plan.notes.length) { L.push('', 'GOOD TO KNOW'); plan.notes.forEach((n) => L.push('  - ' + n)); }
  L.push('', 'Black Chapel Studios. blackchapelstudios.com', ''); return L.join(EOL).replace(/[\u2018\u2019]/g, "'").replace(/[\u201c\u201d]/g, '"');
}
