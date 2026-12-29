// Room for the nut: the neck stays level past the nut line to the end of the fretboard, and the headstock begins there
// (the owner's report of 26 December 2026: the nut floated at the bend). Run with: node --test test/nutroom.test.mjs
import { test, before } from 'node:test';
import assert from 'node:assert/strict';
import * as rc from 'replicad';
import start from 'replicad-opencascadejs';
import { defaultDesign, normalizeDesign } from '../src/model/design.js';
import { derive } from '../src/model/derive.js';
import { buildNeckSolid } from '../src/export/step.js';
import { buildCncVectors } from '../src/export/cnc.js';
import { neckTriangles } from '../src/model/neckmesh.js';
import { applyBoard, boardForNeck, changeBoard } from '../src/fretboard/board.js';

const near = (a, b, tol, msg) => assert.ok(Math.abs(a - b) <= tol, `${msg || ''} expected ${b} ± ${tol}, got ${a}`);
const withHead = (head = {}, nut = null) => { const d = defaultDesign(); d.neck.head = { ...d.neck.head, ...head }; if (nut) d.neck.nut = nut; return d; };
const SHELF = { thickness: 3.175, gap: 0, boardPast: 19.05, mount: 'shelf', zeroFret: false }; // 3/4 in past the nut line, as in the report

let oc;
before(async () => { oc = await start(); rc.setOC(oc); });

test('the angle, or the scoop, begins where the fretboard ends, or farther on when asked', () => {
  for (const kind of ['angled', 'flat']) for (const [nut, more, lead] of [[null, 0, 3.175], [SHELF, 0, 19.05], [SHELF, 10, 29.05], [{ ...SHELF, mount: 'flush', gap: 1.5, boardPast: 0 }, 0, 4.675]]) {
    const g = derive(withHead({ kind, levelMore: more }, nut)), n = g.neck, h = n.head, name = `${kind}, ${lead}`;
    near(n.lead, lead, 1e-9, name); near(n.headY, g.nutY + lead, 1e-9, name);
    for (let v = 0; v <= lead; v += 0.5) near(h.faceZ(g.nutY + v), n.top, 1e-9, `${name}: level ${v} past the nut line`);
    assert.ok(h.faceZ(n.headY + 2) < n.top - 0.3, `${name}: and falls away straight after`);
    // the nut and the end of the fretboard lie on the level stretch, no wider than the neck there
    assert.ok(g.nut.back <= n.headY + 1e-9 && g.nut.boardEnd <= n.headY + 1e-9, name);
    for (const q of [...g.nut.poly, ...g.nut.board]) near(Math.abs(q.x), n.halfAt(q.y), 1e-9, name);
    // the neck's own sections run on to there, with their full depth of wood
    near(n.sections[0].y, n.headY, 1e-9, name); assert.ok(n.at(g.nutY + lead / 2).depth >= n.d1 - 1e-9, name);
  }
});

test('changing how far the fretboard runs past the nut moves the headstock with it, tuners and all', () => {
  let d = withHead({ tuners: { ...defaultDesign().neck.head.tuners, layout: '3+3' } });
  d = applyBoard(d, boardForNeck(d, 52));
  const a = derive(d), b = derive(changeBoard(d, { nutMount: 'shelf', spaceBeforeNut: 0.75 }));
  near(a.neck.lead, 3.175, 1e-6); near(b.neck.lead, 19.05, 1e-6);
  near(b.neck.head.length, a.neck.head.length, 1e-9, 'the headstock itself is the same');
  const pa = a.neck.head.spot(0, a.neck.head.tuners[2].v, 0), pb = b.neck.head.spot(0, b.neck.head.tuners[2].v, 0);
  near(pb.y - pa.y, 15.875, 1e-6, 'its tuners are that much farther from the nut'); near(pb.z, pa.z, 1e-6);
  // laid flat for cutting, the headstock's file has the level stretch in it, measured from the nut line
  const f = buildCncVectors(d, b).files.find((q) => q.side === 'headstock'), ys = f.paths.filter((p) => p.circle).map((p) => p.circle.y);
  near(Math.min(...ys), 19.05 + 38, 1e-6);
});

test('posts lined up with the strings stay lined up however far the fretboard runs on', () => {
  for (const nut of [null, SHELF]) {
    const g = derive(withHead({ tuners: { ...defaultDesign().neck.head.tuners, layout: '6', first: 32, pitch: 25 } }, nut)), h = g.neck.head;
    for (const t of h.tuners) {
      const s = g.strings[t.string], y = g.neck.lead + t.v * h.cos;
      near(t.touch.x, s.nut.x + ((s.nut.x - s.saddle.x) / (s.nut.y - s.saddle.y)) * y, 1e-9); near(t.bend, 0, 1e-6);
    }
  }
});

test('an older design opens with no extra level stretch and a place for its nut', () => {
  const raw = JSON.parse(JSON.stringify(defaultDesign())); delete raw.neck.head.levelMore; delete raw.neck.nut;
  const d = normalizeDesign(raw); assert.equal(d.neck.head.levelMore, 0); near(derive(d).neck.lead, 3.175, 1e-9); assert.ok(derive(d).nut.assumed);
  for (const [v, want] of [[-4, 0], ['x', 0], [500, 80]]) { raw.neck.head.levelMore = v; assert.equal(normalizeDesign(raw).neck.head.levelMore, want); }
});

test('the neck comes out as a sound solid of the right volume, and the picture as a closed skin, with the level stretch in it', () => {
  for (const [head, nut] of [[{}, SHELF], [{ kind: 'flat', levelMore: 10 }, SHELF], [{ voluteStyle: 'tongue', levelMore: 30 }, null], [{ voluteStyle: 'smooth', angle: 17 }, { ...SHELF, boardPast: 40 }]]) {
    const n = derive(withHead(head, nut), { tol: 0.005 }).neck, r = buildNeckSolid(rc, oc, n, { expectVolume: n.volume });
    assert.ok(r.valid && Math.abs(r.volume / n.volume - 1) < 0.005, JSON.stringify(head));
    const [[, y0], [, y1]] = r.shape.boundingBox.bounds;
    near(y1, Math.max(...n.head.poly.map((p) => Math.max(n.head.place(0, p.y, 0).y))), 0.1); near(y0, n.heel.reduce((m, p) => Math.min(m, p.y), 1e9), 1e-3);
    const vol = neckTriangles(n).tris.reduce((s, [a, b, c]) => s + (a[0] * (b[1] * c[2] - b[2] * c[1]) - a[1] * (b[0] * c[2] - b[2] * c[0]) + a[2] * (b[0] * c[1] - b[1] * c[0])) / 6, 0);
    near(vol / n.volume, 1, 0.005, 'the picture encloses the same volume');
    r.shape.delete();
  }
});
