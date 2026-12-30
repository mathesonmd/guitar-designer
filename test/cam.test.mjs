// Our own toolpaths and G-code (src/cam): every body is cut on paper from the words of the G-code file, both sides, and what is
// left is compared with the design. The contours have a file of their own (camcontours.test.mjs), for time.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { shaped, job, cam } from './cam-help.mjs';
import { makeJob, missing, clash, readme, fileNames } from '../src/cam/job.js';
import { fewestChanges } from '../src/cam/toolpaths.js';
import { readGcode, cutBlank } from '../src/cam/simulate.js';
import { cleanCam, cleanBit, CAM_START } from '../src/data/cam.js';
import { derive } from '../src/model/derive.js';
import { buildCutPlan } from '../src/export/cutplan.js';
import { withMagnet } from '../src/data/covers.js';
import { defaultDesign, STARTERS } from '../src/model/design.js';

const clean = (r, name) => { for (const c of r.checks) { assert.deepEqual(c.bad, [], name); assert.deepEqual(c.crashes, [], `${name}: no fast move meets wood`); assert.ok(c.deep < 0.05, `${name}, ${c.title}: ${c.deep} mm too deep`); assert.ok(c.proud < 0.05, `${name}, ${c.title}: ${c.proud} mm left standing`); } assert.ok(r.ok, name); };
for (const key of Object.keys(STARTERS)) test(`${key}: pockets, holes and outline leave exactly the body drawn`, () => { const d = shaped(key); clean(job(d).r, key); });
test('and so with every other way of setting it up', () => {
  clean(job(shaped('tstyle', (d) => { d.units = 'mm'; }), { zero: 'bed', wall: 'climb', outline: 'both', first: 'back', align: 'blocks', lengths: false }).r, 'millimeters from the bed, climbing, half from each side');
  clean(job(shaped('doublecut', (d) => { d.neck.heelCornerR = 3.2; }), { changer: false, tabs: 0, skin: 0, rough: 9.525 }).r, 'tight pocket corners, bits changed by hand, no tabs, no last pass');
});
test('the waste is cut free all round but for the tabs, which stand as thick as asked', () => {
  const { r, plan } = job(shaped('doublecut'), { tabs: 4, tabThick: 4 }), c = r.checks.find((q) => q.side === 'back').cut, at = (x, y) => c.z[Math.floor(y / c.dy) * c.nx + Math.floor(x / c.dx)], cut = plan.ordered[1].ops.at(-1), R = plan.shop.rough / 2;
  const p = plan.body.map((q) => ({ x: plan.W - q.x, y: q.y })).reverse(); let open = 0, held = 0; // (counterclockwise again once mirrored)
  p.forEach((a, i) => { const b = p[(i + 1) % p.length], l = Math.hypot(b.x - a.x, b.y - a.y); if (l < 1e-6) return; const m = { x: (a.x + b.x) / 2 + ((b.y - a.y) / l) * R, y: (a.y + b.y) / 2 - ((b.x - a.x) / l) * R }, t = Math.min(...cut.tabs.map((q) => Math.hypot(q.x - m.x, q.y - m.y))), z = at(m.x, m.y); if (t < 7) { held++; assert.ok(Math.abs(z - 4) < 0.05, `a tab ${z} mm thick`); } else if (t > 25) { open++; assert.ok(z <= 0, `${z} mm of wood left in the cut`); } });
  assert.ok(open > 100 && held > 2, `${open} open, ${held} held`);
});
test('the dowels go in while the router waits, before anything else is cut', () => {
  const { r } = job(shaped('doublecut')), t = r.files[0].text, stop = t.indexOf('\r\nM0\r\n'); assert.ok(stop > 0); assert.equal((t.slice(0, stop).match(/^\(\d+\. /gm) || []).length, 1, 'one cut before the stop'); assert.match(t.slice(0, stop), /M5\r\n\(Push the dowels in/); assert.match(t.slice(stop), /^\r\nM0\r\nS\d+ M3/); assert.ok(!r.files[1].text.includes('M0\r\n'));
});
test('all a bit can do is done before it is changed, and the next side starts with the bit already in', () => {
  const j = (bit, ...after) => ({ bit, after }), a = j('A'), b = j('B', a), c = j('A'), d = j('C'), e = j('A', b, d), order = fewestChanges([a, b, c, d, e], 'C').map((q) => q.bit).join('');
  assert.equal(order, 'CAABA'); const { r } = job(shaped('doublecut')); for (const s of r.sides) { const runs = s.steps.map((q) => q.bit).filter((q, i, l) => i === 0 || q !== l[i - 1]); assert.ok(runs.length <= new Set(runs).size + 1, `${s.title}: ${runs.join(' ')}`); assert.equal(s.steps.at(-1).name === 'Outline', s.side === 'back'); }
});
test('without a changer every file has one bit; with one, each change is written with its length', () => {
  const by = job(shaped('doublecut'), { changer: false }).r; assert.ok(by.files.length > 4); for (const f of by.files) { assert.equal(f.bits.length, 1); assert.ok(!/M6/.test(f.text)); } assert.equal(new Set(fileNames(by, 'x', 'nc')).size, by.files.length);
  const { r, plan, shop } = job(shaped('doublecut')); for (const m of r.files[0].text.matchAll(/T(\d+) M6\r\n(.*)\r\n(.*)\r\n/g)) { assert.equal(m[2], `G43 H${m[1]}`); assert.match(m[3], /^S\d+ M3$/); } assert.match(r.files[0].text, /\r\nM30\r\n$/); assert.match(r.files[0].text, /^[\x20-\x7e\r\n]*$/);
  const text = readme(r, plan, shop, 'in', fileNames(r, 'x', 'nc')); assert.match(text, /not been run on a router/); assert.match(text, /1-x-top\.nc/);
});
test('no number of a bit is ever made up: without them nothing is made, and two bits cannot share one', () => {
  const d = shaped('doublecut'), g = derive(d, { tol: 0.005 }), shop = cleanCam({}), plan = buildCutPlan(d, g, shop); assert.equal(missing(plan, shop).length, plan.bits.reduce((n, b) => n + (b.key.startsWith('drill') ? 5 : 6), 0)); assert.deepEqual(CAM_START.bits, {});
  assert.deepEqual(cleanBit({ n: 2, feed: -4, rpm: 'x' }), { n: 2, rpm: 0, feed: 0, plunge: 0, pass: 0, flute: 0 }); const two = cam(plan); two.bits.small.n = two.bits.rough.n; assert.equal(clash(plan, two), two.bits.rough.n); assert.equal(clash(plan, cam(plan)), null);
});
test('an arc whose ends round to one point is never written, since a control would run it as a whole circle', () => {
  for (const units of ['in', 'mm']) for (const f of job(shaped('jstyle', (d) => { d.units = units; })).r.files) for (const m of readGcode(f.text).moves) if (m.g > 1) assert.ok(Math.hypot(m.to.x - m.from.x, m.to.y - m.from.y) > 0.05);
});
test('the check sees what it is there to see: a cut too deep, a fast move through wood, words it does not know', () => {
  const d = shaped('blank'), { plan, shop } = job(d), it = makeJob(plan, shop, 'in'); let r = it.next(); while (!r.done) r = it.next(); const box = { W: plan.W, L: plan.L, T: plan.T, z0: plan.T, bits: { [shop.bits.rough.n]: { d: 12.7 } } }, t = `T${shop.bits.rough.n} M6\nS1 M3\nG21 G90\nG0 Z10\nX100 Y100\n`;
  assert.equal(cutBlank([t + 'G0 Z-5'], box).crashes.length > 0, true); assert.equal(cutBlank([t + 'G1 Z-5 F100'], box).crashes.length, 0); assert.ok(readGcode('G90\nG81 X1').bad.length); assert.ok(readGcode('G90\nG1 X1').bad.length, 'cutting with the spindle off');
});
test('wood no bit can reach is said, not called a match', () => {
  const { r } = job(shaped('doublecut')); for (const c of r.checks) assert.equal(c.left, false, c.title);
  const { r: big } = job(shaped('doublecut', (q) => { q.cavities[0].w = 10; }), { rough: 12.7, small: 12.7 }); assert.ok(big.checks.some((c) => c.left), 'a cavity narrower than either bit stays uncut'); assert.ok(big.checks.every((c) => c.ok), 'which spoils nothing');
});
const lidded = (lid) => { const d = defaultDesign(), c = d.cavities[0]; d.cavities[0] = { ...c, x: c.x - 14, cover: true, lid: lid({ ...c.lid }) }; return d; };
test('flush covers: the recess, a finger notch and magnets are cut as drawn, and a magnet with no size is not cut', () => {
  const names = (r) => r.sides[1].steps.map((s) => s.name).join(', ');
  for (const [name, lid, has] of [['screws', (l) => l, /cover recess/], ['notch', (l) => ({ ...l, open: 'notch' }), /cover recess/], ['magnets, sloped end', (l) => withMagnet({ ...l, hold: 'magnets', open: 'tip' }, 6, 3), /cover magnet/]]) { const { r } = job(lidded(lid)); clean(r, name); assert.match(names(r), has, name); }
  const { r, plan } = job(lidded((l) => ({ ...l, hold: 'magnets' }))); clean(r, 'no size'); assert.ok(!/magnet/.test(names(r)), names(r)); assert.ok(plan.ok);
});
test('a stepped end to press is cut, and the slivers a round bit leaves in its corners are said', () => {
  const { r } = job(lidded((l) => withMagnet({ ...l, hold: 'magnets', open: 'tip', tipStep: true }, 6, 3))), c = r.checks[1]; assert.match(r.sides[1].steps.map((s) => s.name).join(), /end to press/); assert.ok(c.ok); assert.ok(c.deep < 0.05); assert.ok(c.proudArea < 25, `${c.proudArea} square mm`); assert.equal(c.left, c.proudArea > 3);
});
test('Centroid: the files follow Avid\'s own post, Z goes all the way up before the bit crosses, and the cut is the same', () => {
  const d = shaped('doublecut'), { r } = job(d, { control: 'centroid' }), { r: other } = job(d); clean(r, 'Centroid');
  for (const f of r.files) { const L = f.text.split('\r\n'), code = L.filter((l) => l && l[0] !== ';'); assert.ok(!/[()]/.test(f.text), 'no brackets'); assert.match(L[0], /^; /); assert.deepEqual(code.slice(0, 5), ['G53 Z0', 'G17 G40', 'G20', 'G80', 'G90']); assert.deepEqual(code.slice(-3), ['G53 Z0', 'M5', 'M30']); assert.ok(!/G43|G49|G54/.test(f.text), 'nothing that touches the length or the work zero the control has set'); const n = (f.text.match(/M6/g) || []).length; assert.equal((f.text.match(/M6\r\nG53 Z0\r\nS\d+ M3\r\n; .*\r\nG0 X\S+ Y\S+\r\nZ\S+/g) || []).length, n, 'after every change: up, across, down'); assert.ok(n > 0); }
  assert.match(r.files[0].text, /G53 Z0\r\nM5\r\n; Push the dowels.*\r\nM0\r\nS\d+ M3\r\n; .*\r\n/); assert.match(r.files[0].text, /M0\r\n(?:[^G].*\r\n)+?(?:G53 Z0\r\n|T\d+ M6|G0 X)/, 'and it crosses high after the dowels go in'); assert.ok(!/G53/.test(other.files[0].text)); assert.match(other.files[0].text, /\(BETA\. Run it in the air first\)/);
  const { r: long } = job(d, { control: 'centroid', centroidLengths: true }); clean(long, 'with G43'); for (const f of long.files) { assert.equal((f.text.match(/T(\d+) M6\r\nG53 Z0\r\nG43 H\1\r\n/g) || []).length, f.text.match(/M6/g).length); assert.ok(!/G49/.test(f.text)); }
  assert.equal(cleanCam({ control: 'centroid', lengths: true }).centroidLengths, false, 'settings kept from before start with it off'); const { r: bare } = job(d, { lengths: false }); assert.ok(!/G43|G49/.test(bare.files[0].text), 'no lengths of ours: none switched off either'); assert.match(other.files[0].text, /G49/);
  const { r: hand } = job(d, { control: 'centroid', changer: false }); clean(hand, 'by hand'); for (const f of hand.files) assert.ok(f.text.includes('G53 Z0') && !f.text.includes('M6'));
  assert.ok(readGcode('G21 G90\nG53 Z5').bad.length, 'nothing but Z0 is ever asked for in the machine\'s own place');
});
