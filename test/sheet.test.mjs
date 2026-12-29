// The printable grid sheet, squaring a photo of it up, and tracing the black line.
import test from 'node:test';
import assert from 'node:assert/strict';
import { MARKS, PAPERS, SHEET, VIEW, pagesOf } from '../src/model/gridsheet.js';
import { sheetPDF } from '../src/export/sheet.js';
import { findMarks, grayOf, matchMarks, perspective, squareUp } from '../src/core/marks.js';
import { traceLine } from '../src/core/trace.js';
import { STARTERS } from '../src/model/design.js';
import { flattenNodes, expandOutline } from '../src/core/path.js';
import { distToPoly } from '../src/core/poly.js';
import { camera, drawn, photo } from './sheet-photo.mjs';

const pixel = (p) => ({ x: (p.x - VIEW.x0) * VIEW.per, y: (VIEW.y1 - p.y) * VIEW.per });
const place = (p) => ({ x: VIEW.x0 + p.x / VIEW.per, y: VIEW.y1 - p.y / VIEW.per });
function read(cam, lines, opts) {
  const f = photo(cam, lines, opts), gray = grayOf(f.rgba), dark = (p) => { const x = Math.round(p.x), y = Math.round(p.y); return x >= 0 && y >= 0 && x < f.w && y < f.h && gray[y * f.w + x] < 100; };
  const found = findMarks(gray, f.w, f.h), m = matchMarks(found, MARKS, dark); if (!m) return { found };
  const sq = squareUp(f.rgba, f.w, f.h, perspective(m.all.map((a) => a.on), m.all.map((a) => a.at)), VIEW);
  return { found, m, sq, gray: grayOf(sq.data) };
}
const apart = (A, B) => Math.max(...A.map((p) => distToPoly(p, B).d));

test('every mark is printed whole on one page, on both papers, and every starting body fits the drawing space', () => {
  for (const paper of Object.keys(PAPERS)) {
    const L = pagesOf(paper); assert.equal(L.pages.length, 6);
    for (const p of [...MARKS.corners, ...MARKS.others, MARKS.dot]) assert.ok(L.pages.some((g) => p.x - 9 >= g.x0 && p.x + 9 <= g.x0 + g.w && p.y + 9 <= g.y1 && p.y - 9 >= g.y1 - g.h), `${paper} ${p.x},${p.y}`);
    assert.ok(L.W / 2 >= SHEET.frame.x && L.H / 2 >= SHEET.frame.y);
    // the pages together leave no gap
    for (const g of L.pages) { if (g.col) assert.ok(g.x0 < L.pages[0].x0 + g.w - 9.9); }
  }
  for (const s of Object.values(STARTERS)) for (const p of flattenNodes(expandOutline(s.outline), true, 0.1)) assert.ok(Math.abs(p.x) < SHEET.frame.x && Math.abs(p.y - SHEET.mid) < SHEET.frame.y, s.label);
});

test('the PDF has six pages lying on their side at the paper’s true size, with the marks where the layout says', () => {
  for (const [paper, grid, box] of [['letter', 'in', [792, 612]], ['a4', 'mm', [841.89, 595.28]]]) {
    const r = sheetPDF({ paper, grid }); assert.equal(r.pages, 6);
    const text = Buffer.from(r.data).toString('latin1'), boxes = [...text.matchAll(/MediaBox \[0 0 ([\d.]+) ([\d.]+)\]/g)]; assert.equal(boxes.length, 6);
    for (const b of boxes) { assert.ok(Math.abs(b[1] - box[0]) < 0.1 && Math.abs(b[2] - box[1]) < 0.1, b[0]); }
  }
});

test('a perspective is found from four points and from many', () => {
  const see = (p) => ({ x: (300 * p.x + 20 * p.y + 5000) / (0.1 * p.x + 0.3 * p.y + 400), y: (-10 * p.x + 280 * p.y + 9000) / (0.1 * p.x + 0.3 * p.y + 400) });
  for (const P of [MARKS.corners, [...MARKS.corners, ...MARKS.others]]) { const f = perspective(P, P.map(see)); for (const q of [{ x: 0, y: 0 }, { x: 100, y: -80 }]) assert.ok(Math.hypot(f(q).x - see(q).x, f(q).y - see(q).y) < 1e-6); }
  assert.equal(perspective(MARKS.corners.slice(0, 3), MARKS.corners.slice(0, 3)), null);
});

test('a tilted, turned, shadowed photo is squared up and its black line traced to within half a millimeter', () => {
  const nodes = STARTERS.doublecut.outline.nodes, truth = flattenNodes(nodes, true, 0.05);
  for (const cam of [{}, { turn: 93, tilt: -14, lean: 10, w: 1900, h: 1500, per: 2.2 }, { turn: 181, tilt: 22, lean: 6, per: 2.3 }]) {
    const r = read(camera(cam), [drawn(nodes)]);
    assert.ok(r.m, `marks matched, ${r.found.length} seen: ${JSON.stringify(r.found.map((q) => [q.x | 0, q.y | 0, q.ratio]))}`); assert.equal(r.m.all.length, 10); assert.ok(r.m.off < 0.6, `off ${r.m.off}`);
    const t = traceLine(r.gray, r.sq.w, r.sq.h, VIEW.per, place); assert.ok(t); assert.equal(t.gap, 0);
    const got = flattenNodes(t.nodes, true, 0.05), far = Math.max(apart(got, truth), apart(truth, got));
    assert.ok(far < 1.6, `furthest ${far}`); const mean = got.reduce((s, p) => s + distToPoly(p, truth).d, 0) / got.length; assert.ok(mean < 0.35, `mean ${mean}`);
    assert.ok(t.nodes.length < 40, `${t.nodes.length} points`);
  }
});

test('what is drawn inside, beside or lightly in pencil does not get into the outline; small breaks are closed; an open line is refused', () => {
  const nodes = STARTERS.doublecut.outline.nodes, truth = flattenNodes(nodes, true, 0.05), ring = (x, y, r) => Array.from({ length: 40 }, (_, i) => ({ x: x + r * Math.cos(i / 6.3662), y: y + r * Math.sin(i / 6.3662) })), cam = camera({});
  const extra = [{ pts: ring(0, 60, 25), closed: true, width: 1.5, shade: 35 }, { pts: ring(-190, 250, 12), closed: true, width: 1.5, shade: 35 }, { pts: ring(40, 60, 120), closed: true, width: 0.7, shade: 160 }];
  let r = read(cam, [drawn(nodes), ...extra]), t = traceLine(r.gray, r.sq.w, r.sq.h, VIEW.per, place); assert.ok(t);
  assert.ok(apart(flattenNodes(t.nodes, true, 0.05), truth) < 1.6);
  const n = truth.length, cut = (mm) => { let L = 0, i = 0; while (L < mm) { L += Math.hypot(truth[i + 1].x - truth[i].x, truth[i + 1].y - truth[i].y); i++; } return truth.slice(i, n).concat(truth[0]); };
  r = read(cam, [{ pts: cut(4), closed: false, width: 2, shade: 35 }]); t = traceLine(r.gray, r.sq.w, r.sq.h, VIEW.per, place); assert.ok(t && t.gap > 0, 'break closed'); assert.ok(apart(flattenNodes(t.nodes, true, 0.05), truth) < 2.2);
  r = read(cam, [{ pts: cut(40), closed: false, width: 2, shade: 35 }]); assert.equal(traceLine(r.gray, r.sq.w, r.sq.h, VIEW.per, place), null);
});

test('a photo without the sheet, or with a corner cut off, is not guessed at', () => {
  const blank = new Uint8ClampedArray(400 * 300).fill(200); assert.deepEqual(findMarks(blank, 400, 300), []); assert.equal(matchMarks([], MARKS, () => false), null);
  assert.ok(!read(camera({ per: 4.2 }), []).m);
  // one side or one corner just outside the picture: nine or eight targets are seen, and it still has to say no
  const all = [...MARKS.corners, ...MARKS.others], see = (p) => ({ x: 700 + p.x * 2.5 + p.y * 0.1, y: 900 - p.y * 2.5 + p.x * 0.05, size: 45, ratio: MARKS.corners.includes(p) ? 2.9 : 2.3 }), dot = see(MARKS.dot), dark = (p) => Math.hypot(p.x - dot.x, p.y - dot.y) < 9;
  assert.equal(matchMarks(all.map(see), MARKS, dark).all.length, 10);
  for (let i = 0; i < 4; i++) for (let j = -1; j < 10; j++) assert.equal(matchMarks(all.map(see).filter((_, k) => k !== i && k !== j), MARKS, dark), null, `without ${i} and ${j}`);
  for (let j = 4; j < 10; j++) assert.equal(matchMarks(all.map(see).filter((_, k) => k !== j), MARKS, dark).all.length, 9);
});
