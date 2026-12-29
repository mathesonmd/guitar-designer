// The S-style pickguard: laid out on the design's own body, pickups, bridge and parts.
import test from 'node:test'; import assert from 'node:assert/strict';
import { quickDesign } from '../src/model/quickstart.js';
import { withSGuard } from '../src/model/sguard.js';
import { derive } from '../src/model/derive.js';
import { runChecks } from '../src/model/checks.js';
import { defaultDesign } from '../src/model/design.js';
import { bbox, signedArea } from '../src/core/poly.js';

const sss = ['strat', 'strat', 'strat'], hh = ['humbucker', null, 'humbucker'], front = (o) => quickDesign({ shape: 'doublecut', rout: 'guard', pots: 3, sw: 'blade', bridge: 'trem2', pickups: sss, ...o });
const wrong = (d, g) => runChecks(d, g).filter((f) => f.level === 'warn' || f.level === 'error').map((f) => f.title);

test('on the double-cut it is as long as a real replacement guard (279 x 228 mm) and a little slimmer', () => {
  const g = derive(front()), b = bbox(g.plates[0].region[0].outer);
  assert.ok(b.w > 195 && b.w < 215 && b.h > 268 && b.h < 285, `${b.w} x ${b.h}`);
});
test('its edge is one clean line: no lumps, only the curves such a guard has', () => {
  for (const o of [{}, { pots: 2, sw: 'toggle', pickups: hh }, { pots: 1 }, { strings: 7, pickups: undefined, bridge: undefined }]) {
    const d = front(o), out = d.plates[0].outline.nodes, p = derive(d).plates[0].region[0].outer; assert.ok(out.length <= 28, `${out.length} points`);
    // count the bends that change side along the edge, ignoring anything under 3 degrees over 12 mm
    const step = 12, line = []; let left = 0; for (let i = 0; i < p.length; i++) { const a = p[i], b = p[(i + 1) % p.length], l = Math.hypot(b.x - a.x, b.y - a.y); let t = left; while (t < l) { line.push({ x: a.x + ((b.x - a.x) * t) / l, y: a.y + ((b.y - a.y) * t) / l }); t += step; } left = t - l; }
    const turn = line.map((q, i) => { const a = line[(i + line.length - 1) % line.length], b = line[(i + 1) % line.length], v = Math.atan2(b.y - q.y, b.x - q.x) - Math.atan2(q.y - a.y, q.x - a.x); return Math.atan2(Math.sin(v), Math.cos(v)); }).filter((v) => Math.abs(v) > 0.05);
    const flips = turn.filter((v, i) => v * turn[(i + 1) % turn.length] < 0).length; assert.ok(flips <= 20, `${JSON.stringify(o)}: ${flips} changes of bend`);
  }
});
test('the pots step outward from beside the bridge pickup, and every part hangs from the guard', () => {
  for (const shape of ['doublecut', 'tstyle', 'jstyle', 'blank']) for (const pots of [0, 1, 2, 3]) for (const sw of ['none', 'toggle', 'blade']) for (const pickups of [sss, hh]) {
    const d = front({ shape, pots, sw, pickups }), g = derive(d), word = `${shape} ${pots} ${sw} ${pickups[0]}`, p = d.controls.filter((c) => c.type === 'pot');
    assert.deepEqual(wrong(d, g), [], word); assert.equal(g.plates[0].region.length, 1, word); assert.ok(d.controls.every((c) => c.mount === d.plates[0].id), word);
    for (let i = 1; i < p.length; i++) assert.ok(p[i].x > p[i - 1].x && p[i].y < p[i - 1].y && Math.hypot(p[i].x - p[i - 1].x, p[i].y - p[i - 1].y) > 34.8, word);
  }
});
test('added to a design with its controls in the wood, it brings them onto itself', () => {
  let n = 0; const d = withSGuard(defaultDesign(), (p) => `${p}-${++n}`), g = derive(d), plate = d.plates[0];
  assert.ok(d.controls.length && d.controls.every((c) => c.mount === plate.id)); assert.ok(Math.abs(signedArea(g.plates[0].outer)) > 20000); assert.deepEqual(wrong(d, g), []);
  const bare = quickDesign({ shape: 'doublecut', guard: true }); assert.ok(bare.controls.every((c) => !c.mount), 'with a rout from the back the parts stay in the wood'); assert.deepEqual(wrong(bare, derive(bare)), []);
});
