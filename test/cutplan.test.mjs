// The cutting plan (src/export/cutplan.js), the contours as heights, and the add-on that makes it into an Aspire job, run
// against a stand-in for Aspire (aspire.mjs). Aspire itself cannot be run here: these tests say the plan is right and that the
// add-on follows Vectric's documentation, not that Aspire has made the toolpaths.
import { test, before } from 'node:test';
import assert from 'node:assert/strict';
import * as rc from 'replicad';
import start from 'replicad-opencascadejs';
import { defaultDesign, normalizeDesign, STARTERS } from '../src/model/design.js';
import { derive } from '../src/model/derive.js';
import { blankFor, buildCutPlan, contourSolid, reliefOf } from '../src/export/cutplan.js';
import { gadgetFile, gadgetReadme, planFile, GADGET } from '../src/export/gadgetfiles.js';
import { cleanCam, CAM_START, CAM_BASIS, CAM_LABELS } from '../src/data/cam.js';
import { CAM_HOW } from '../src/data/howto.js';
import { bevelPlane, bellyDish } from '../src/model/solid.js';
import { pointInPoly, signedDist, minDistPolys, circlePoly } from '../src/core/poly.js';
import { SCRIPT, runGadget } from './aspire.mjs';

let cad; before(async () => { const oc = await start(); rc.setOC(oc); cad = { rc, oc }; });
const shaped = (key, more = () => {}) => { const d = normalizeDesign({ ...defaultDesign(), outline: JSON.parse(JSON.stringify(STARTERS[key].outline)) }); more(d); return d; };
const curves = (d) => { d.contours.arm.on = true; d.contours.belly.on = true; };
const GRID = 2; // (a coarser grid than the page uses: the interpreter these tests run the add-on in is slow)
const make = (d, shop = {}, skin = false) => { const g = derive(d, { tol: 0.005 }), bare = buildCutPlan(d, g, shop), relief = skin ? reliefOf(contourSolid(cad, d, g), bare, GRID) : null; return { d, g, relief, plan: skin ? buildCutPlan(d, g, shop, relief) : bare }; };
const picks = (plan) => plan.bits.map((b) => b.d);

test('the blank is the smallest that holds the body, the bit round it and the dowels, and never smaller than a body needs', () => {
  for (const key of Object.keys(STARTERS)) {
    const { g, plan } = make(shaped(key)); assert.ok(plan.ok, `${key}: ${plan.problems}`);
    assert.ok(plan.W >= 14 * 25.4 && plan.L >= 18 * 25.4, 'no smaller than the blanks he uses');
    const edge = Math.max(-g.bbox.x0, g.bbox.x1); assert.ok(plan.W / 2 - edge >= plan.shop.rough, `${key}: the outline’s bit stays inside the blank`);
    assert.equal(plan.dowels.length, 2);
    for (const q of plan.dowels) { assert.equal(q.x, plan.W / 2, 'on the centerline'); const gap = minDistPolys(circlePoly(q.x, q.y, q.d / 2), plan.body).d; assert.ok(gap >= plan.shop.rough + 1.9, `${key}: ${gap} mm from a dowel to the body leaves room for the bit`); assert.ok(signedDist(q, plan.body) > 0); }
    assert.ok(Math.min(...plan.dowels.map((q) => Math.min(q.y, plan.L - q.y))) > plan.shop.dowel / 2 + 3, 'wood outside the dowels');
  }
});
test('a blank that is too small is a problem that says what size would do', () => {
  const d = shaped('jstyle'), g = derive(d, { tol: 0.005 }), plan = buildCutPlan(d, g, { blankW: 300, blankL: 450 });
  assert.equal(plan.ok, false); assert.match(plan.problems[0], /at least 15\.5 in wide and 21 in long/);
  assert.ok(blankFor(g, cleanCam({ blankW: 15.5 * 25.4, blankL: 21 * 25.4 })).at, 'and that size does');
  assert.ok(buildCutPlan(d, g, { align: 'blocks', blankW: 15.5 * 25.4 }).need.L < plan.need.L, 'without dowels a shorter blank will do');
});
test('the order of cuts: dowels first, contours before pockets, the outline last and with tabs, from the second side', () => {
  const { plan } = make(shaped('doublecut', curves), {}, true), kinds = plan.ordered.map((s) => s.ops.map((o) => o.kind));
  assert.deepEqual(plan.ordered.map((s) => s.side), ['top', 'back']); assert.equal(plan.ordered[0].ops[0].name, 'Dowel holes, into the spoilboard');
  assert.deepEqual(kinds[0].slice(1, 3), ['rough3d', 'finish3d']); assert.deepEqual(kinds[1].slice(0, 2), ['rough3d', 'finish3d']);
  assert.ok(!kinds[0].includes('outline')); assert.equal(kinds[1].at(-1), 'outline');
  const all = plan.ordered.flatMap((s) => s.ops); assert.deepEqual(all.map((o) => o.n), all.map((_, i) => i + 1));
  assert.equal(all.at(-1).tabs.length, 4); assert.ok(all.at(-1).depth > plan.T);
  const back = make(shaped('doublecut'), { first: 'back', outline: 'both' }).plan, o = back.ordered.flatMap((s) => s.ops.filter((q) => q.kind === 'outline'));
  assert.equal(back.ordered[0].side, 'back'); assert.equal(o.length, 2); assert.ok(o[0].depth + o[1].depth > back.T, 'the two halves meet'); assert.equal(o[0].tabs.length, 0);
});
test('tabs stand where the face that is down still has its edge', () => {
  const { plan } = make(shaped('doublecut', curves), { tabs: 8 }, true), skin = plan.relief.top, cut = plan.ordered[1].ops.at(-1);
  for (const t of cut.tabs) { const i = Math.floor((plan.W - t.x) / skin.dx), j = Math.floor(t.y / skin.dy); assert.ok(skin.T - skin.z[j * skin.nx + i] <= 0.6, 'no tab where the arm bevel has taken the edge'); }
  assert.ok(Math.abs(cut.tabThick - 3) < 0.01);
  const all = make(shaped('doublecut', (d) => { d.body.edgeBevel = { ...d.body.edgeBevel, on: true }; }), {}, true); assert.ok(all.relief.top.deepest > 1);
  const c2 = all.plan.ordered[1].ops.at(-1), s2 = all.plan.relief.top; for (const t of c2.tabs) { const i = Math.floor((all.plan.W - t.x) / s2.dx), j = Math.floor(t.y / s2.dy); assert.ok(c2.tabThick >= 3 + s2.T - s2.z[j * s2.nx + i] - 0.6, 'thicker where a bevel runs all the way round'); }
});
test('bits: the roughing bit alone where its corners fit, the small one where they do not, drills for small holes', () => {
  const { plan } = make(shaped('doublecut')), op = (re) => plan.sides.flatMap((s) => s.ops).find((o) => re.test(o.name));
  assert.deepEqual(op(/^Neck pocket/).bits, ['rough']); assert.deepEqual(op(/^String hole/).bits, ['drill-3.2']); assert.deepEqual(op(/^Pot/).bits, ['small']);
  const tight = make(shaped('doublecut', (d) => { d.neck.heelCornerR = 3.2; })).plan; assert.deepEqual(tight.sides[0].ops.find((o) => /^Neck pocket/.test(o.name)).bits, ['small', 'rough']);
  const sharp = make(shaped('doublecut', (d) => { d.neck.heelCornerR = 0; })).plan; assert.ok(sharp.notes.some((t) => /left round: Neck pocket/.test(t)), 'corners no bit can make are said');
  // a hole into a cavity only has to reach the cavity
  assert.ok(Math.abs(op(/^Pot/).depth - (44.45 - 38.1 + 0.5)) < 0.01); assert.ok(op(/^String hole/).depth > 44.45);
});
test('nothing is cut to a depth nobody entered, and what is left out is said', () => {
  const { plan } = make(shaped('doublecut')); assert.ok(plan.sides.every((s) => s.ops.every((o) => o.depth > 0 && Number.isFinite(o.depth))));
  assert.ok(plan.notes.some((t) => /No depth has been entered for bridge screw/.test(t))); assert.ok(!plan.sides.some((s) => s.ops.some((o) => /bridge screw/i.test(o.name))));
  assert.ok(plan.notes.some((t) => /rounded edges are left square/.test(t)));
  const hollow = make(shaped('doublecut', (d) => { d.body.hollow = { ...d.body.hollow, on: true }; })); if (hollow.g.hollow) assert.equal(hollow.plan.ok, false);
});
test('a body with nothing cut from the back is cut from the top alone, with no dowels', () => {
  const d = shaped('tstyle'), g = derive(d, { tol: 0.005 }), alone = { ...g, cuts: g.cuts.filter((c) => c.side === 'top'), holes: g.holes.filter((h) => h.side !== 'back') }, plan = buildCutPlan(d, alone, {});
  assert.equal(plan.one, true); assert.equal(plan.sides.length, 1); assert.equal(plan.dowels.length, 0); assert.equal(plan.sides[0].ops.at(-1).kind, 'outline'); assert.equal(plan.sides[0].ops.at(-1).tabs.length, 4);
  const r = runGadget(planFile(plan), { tools: picks(plan) }); assert.equal(r.jobs[0].two, false); assert.equal(r.sides.length, 1);
});
test('the contours as heights agree with the depth functions they come from, and carry on level past the edge', () => {
  const { d, g, plan, relief } = make(shaped('doublecut', curves), {}, true), T = plan.T, arm = bevelPlane(d.contours.arm, g.outline, g.centroid, T - 3), belly = bellyDish(d.contours.belly, T - 3);
  assert.ok(Math.abs(relief.top.deepest - arm.drop) < 0.5, `arm bevel ${relief.top.deepest}`); assert.ok(Math.abs(relief.back.deepest - d.contours.belly.drop) < 0.8, `belly cut ${relief.back.deepest}`);
  const at = (s, x, y) => s.T - s.z[Math.floor(y / s.dy) * s.nx + Math.floor(x / s.dx)]; let seen = 0;
  for (let j = 0; j < relief.top.ny; j += 3) for (let i = 0; i < relief.top.nx; i += 3) { const x = (i + 0.5) * relief.top.dx, y = (j + 0.5) * relief.top.dy; if (signedDist({ x, y }, plan.body) > -2) continue; const inTop = at(relief.top, x, y), inBack = at(relief.back, plan.W - x, y); assert.ok(inTop + inBack < T - 2.5); if (inTop > 0.5) { seen++; assert.ok(x < plan.W / 2, 'the arm bevel is on the bass side from the front'); } if (inBack > 0.5) assert.ok(x < plan.W / 2, 'and so is the belly cut, once the blank is turned back over'); }
  assert.ok(seen > 50); assert.ok(belly);
  assert.ok(relief.top.z.every((z) => z >= T - arm.drop - 0.3), 'no stray deep spots along the body’s wall');
});

// The whole way through: design, plan, file, add-on, and then what its toolpaths would leave, worked out from what the stand-in
// recorded, against what the design says should be left.
const polyOf = (spans, k) => { const out = []; let at = null; for (const s of spans) { const p = { x: s[1] * k, y: s[2] * k }; if (s[0] === 'A') { const m = { x: s[3] * k, y: s[4] * k }, r = Math.hypot(at.x - m.x, at.y - m.y), a0 = Math.atan2(at.y - m.y, at.x - m.x); let a1 = Math.atan2(p.y - m.y, p.x - m.x); if (s[5]) { while (a1 <= a0) a1 += 2 * Math.PI; } else while (a1 >= a0) a1 -= 2 * Math.PI; const n = Math.max(2, Math.ceil(Math.abs(a1 - a0) / 0.05)); for (let i = 1; i < n; i++) out.push({ x: m.x + r * Math.cos(a0 + ((a1 - a0) * i) / n), y: m.y + r * Math.sin(a0 + ((a1 - a0) * i) / n) }); } out.push(p); at = p; } return out; };
for (const [units, shop, tools] of [['in', {}, {}], ['mm', { first: 'back', zero: 'bed' }, { inch_tools: true, other_spelling: true }]]) {
  test(`the add-on’s toolpaths, in a job in ${units === 'in' ? 'inches' : 'millimeters'}, leave exactly the body that was designed`, () => {
    const d = shaped(units === 'in' ? 'doublecut' : 'tstyle', (q) => { curves(q); q.units = units; }), { g, plan, relief } = make(d, shop, true), k = units === 'in' ? 25.4 : 1, r = runGadget(planFile(plan), { tools: picks(plan), ...tools });
    assert.equal(r.result, true); const J = r.jobs[0]; assert.equal(J.two, true); assert.equal(J.in_mm, units === 'mm'); assert.ok(Math.abs(J.thick * k - plan.T) < 0.01 && Math.abs(J.x1 * k - plan.W) < 0.01 && Math.abs(J.y1 * k - plan.L) < 0.01); assert.equal(J.on_surface, units === 'in'); assert.equal(r.flip, 2, 'turned over about the y axis, like the page of a book');
    assert.equal(r.sides.reduce((n, s) => n + s.toolpaths.length, 0), plan.ordered.flatMap((s) => s.ops).length, r.dialogs.at(-1).html);
    const cuts = [0, 1].map((i) => { const s = r.sides[i], rel = s.reliefs[0]; return s.toolpaths.map((t) => ({ ...t, polys: t.selected.map((o) => polyOf(o.spans, k)), rel })); });
    // how deep side i is cut at a point of its own view (the body's own waste apart)
    const depth = (i, x, y) => { let deep = 0; for (const t of cuts[i]) { const inside = t.polys.reduce((n, p) => n + (pointInPoly({ x, y }, p) ? 1 : 0), 0) % 2 === 1; if (t.what === 'profile') continue; if (!inside) continue; if (t.what === 'finish') { const q = t.rel, ix = Math.min(q.nx - 1, Math.floor((x / k / q.w) * q.nx)), iy = Math.min(q.ny - 1, Math.floor((y / k / q.h) * q.ny)); deep = Math.max(deep, plan.T - q.z[iy * q.nx + ix] * k); } else if (t.what !== 'rough') deep = Math.max(deep, t.data.CutDepth * k); } return deep; };
    const want = (side, X, Y) => { const p = { x: X, y: Y }, s = relief[side], x = side === 'top' ? X + plan.W / 2 : plan.W / 2 - X, y = Y + plan.y; let w = s.T - s.z[Math.floor(y / s.dy) * s.nx + Math.floor(x / s.dx)]; for (const c of g.cuts) if (c.side === side && c.depth > 0 && pointInPoly(p, c.poly)) w = Math.max(w, c.depth); for (const h of g.holes) if (Math.hypot(h.x - X, h.y - Y) < h.d / 2) { if (h.side === side && h.depth > 0) w = Math.max(w, h.depth); } return w; };
    // points near an edge of anything are left alone: this is about what is cut where, and how deep
    const lines = [...g.cuts.map((c) => c.poly), g.outline], order = [plan.sides.findIndex((s) => s.side === 'top'), plan.sides.findIndex((s) => s.side === 'back')]; assert.deepEqual(order, [0, 1]);
    let n = 0, cutPts = 0; for (let X = g.bbox.x0; X < g.bbox.x1; X += 5.3) for (let Y = g.bbox.y0; Y < g.bbox.y1; Y += 5.3) {
      const p = { x: X, y: Y }; if (!pointInPoly(p, g.outline) || lines.some((l) => Math.abs(signedDist(p, l)) < 1.5) || g.holes.some((h) => Math.abs(Math.hypot(h.x - X, h.y - Y) - h.d / 2) < 1.5 || (h.side === 'through' && Math.hypot(h.x - X, h.y - Y) < h.d / 2))) continue;
      const a = depth(0, X + plan.W / 2, Y + plan.y), b = depth(1, plan.W / 2 - X, Y + plan.y), wa = want('top', X, Y), wb = want('back', X, Y); n++; if (wa > 1 || wb > 1) cutPts++;
      assert.ok(Math.abs(a - wa) < 0.35, `top at ${X.toFixed(0)}, ${Y.toFixed(0)}: ${a} cut, ${wa} wanted`); assert.ok(Math.abs(b - wb) < 0.35, `back at ${X.toFixed(0)}, ${Y.toFixed(0)}: ${b} cut, ${wb} wanted`);
    }
    assert.ok(n > 2000 && cutPts > 400, `${n} points, ${cutPts} of them cut`);
    // the outline goes outside the body's own line, through, with its tabs
    const last = cuts.flat().find((t) => t.what === 'profile' && t.data.UseTabs); assert.equal(last.data.ProfileSide, 1); assert.ok(last.data.CutDepth * k > plan.T); assert.equal(last.selected[0].tabs.length, 4); assert.ok(Math.abs(last.data.TabThickness * k - 3) < 0.01);
    // the dowels are drilled once, on the side cut first, and are in the same place turned over
    const drilled = cuts.map((c) => c.filter((t) => /Dowel/.test(t.name)).length); assert.deepEqual(drilled, units === 'in' ? [1, 0] : [0, 1]);
  });
}
test('what goes wrong in Aspire is said, not hidden', () => {
  const { plan } = make(shaped('doublecut', curves), {}, true), text = planFile(plan), all = picks(plan), last = (r) => r.dialogs.at(-1).html, count = (r) => r.sides.reduce((n, s) => n + s.toolpaths.length, 0), whole = plan.ordered.flatMap((s) => s.ops).length;
  const vcarve = runGadget(text, { tools: all, aspire: false }); assert.match(last(vcarve), /contours need Aspire/); assert.equal(count(vcarve), whole - 4);
  const none = runGadget(text, { tools: all.map((v, i) => (plan.bits[i].key === 'small' ? null : v)) }); assert.match(last(none), /10 Pot: not made, because no 0\.250 in bit was picked/);
  const no = runGadget(text, { tools: all, refuse: 'Humbucker' }); assert.match(last(no), /Humbucker: Aspire did not make this toolpath/); assert.equal(count(no), whole - 1);
  const tabs = runGadget(text, { tools: all, no_tabs: true }), cut = tabs.sides[1].toolpaths.at(-1); assert.equal(cut.data.UseTabs, false); assert.ok(Math.abs(cut.data.CutDepth * 25.4 - (plan.T - 3)) < 0.01, 'the body is never cut loose with nothing holding it'); assert.match(last(tabs), /tabs could not be placed/);
  const wrong = runGadget(text, { tools: all, wrong_first: true }); assert.equal(wrong.messages.length, 1); assert.match(wrong.messages[0], /not the size the plan was made for/); assert.equal(count(wrong), whole);
  for (const [answers, bad] of [[{ no_file: true }, text], [{ cancel: true }, text], [{}, text.slice(0, text.length / 2)], [{}, 'something else'], [{}, text.replace('PLAN\t1', 'PLAN\t9')]]) { const r = runGadget(bad, { tools: all, ...answers }); assert.equal(r.result, false); assert.ok(!r.jobs[0], 'no job is made'); }
});
test('the plan and the add-on are plain text Aspire can show, and the add-on is packed the way Vectric installs one', () => {
  const { plan } = make(shaped('doublecut', (d) => { d.name = 'Zoë’s “No. 1”\tnew'; })), text = planFile(plan); assert.match(text, /^[\x20-\x7e\t\r\n]*$/); assert.match(text, /\r\nname\tZoe's "No\. 1"new\r\n/); assert.match(SCRIPT, /^[\x20-\x7e\t\r\n]*$/);
  const zip = Buffer.from(gadgetFile(SCRIPT)); assert.ok(zip.includes(`${GADGET}/${GADGET}.lua`)); assert.ok(gadgetReadme(plan, 'x.bcplan').includes('has not yet been run in\r\nAspire itself'));
  assert.ok(!/feed|speed|rpm/i.test(text), 'no feeds or speeds are ever written');
});
test('settings: every one has a label, a basis and an instruction, and nonsense is put right', () => {
  for (const k of Object.keys(CAM_LABELS)) { assert.ok(CAM_HOW[k], k); assert.ok(CAM_BASIS[k], k); assert.ok(k in CAM_START, k); }
  assert.deepEqual(cleanCam(null), CAM_START); const s = cleanCam({ blankW: 'x', dowel: 900, tabs: 3.7, first: 'left', rough: '9.5' }); assert.equal(s.blankW, null); assert.equal(s.dowel, 30); assert.equal(s.tabs, 4); assert.equal(s.first, 'top'); assert.equal(s.rough, 9.5);
});
