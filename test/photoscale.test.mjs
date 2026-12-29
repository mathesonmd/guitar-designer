// Bringing a photo of a guitar to true size from its nut, 12th fret and bridge.
import test from 'node:test';
import assert from 'node:assert/strict';
import { firstLines, halfway, linesOn, photoFrame, photoMap } from '../src/core/photoscale.js';
import { squareUp } from '../src/core/marks.js';

// A camera made here from first principles, sharing nothing with the code under test: a pinhole `away` millimeters from the
// middle of the guitar, tipped `tip` degrees along it and turned `turn` degrees. Its lens looks at the photo's middle.
function camera({ w = 1200, h = 2000, away = 2000, tip = 0, turn = 0, zoom = 3200, mid = 250 } = {}) {
  const a = (tip * Math.PI) / 180, b = (turn * Math.PI) / 180;
  const see = (p) => { const X = p.x, Y = p.y - mid, z = away + Y * Math.sin(a), u = (zoom * X) / z, v = (zoom * Y * Math.cos(a)) / z; return { x: w / 2 + u * Math.cos(b) - v * Math.sin(b), y: h / 2 - (u * Math.sin(b) + v * Math.cos(b)) }; };
  return { w, h, see };
}
// the three lines as a careful person would set them
function set(cam, scale, behind = 0) {
  const nut = cam.see({ x: 0, y: scale }), bridge = cam.see({ x: 0, y: -behind }), f = cam.see({ x: 0, y: scale / 2 });
  return { nut, bridge, t: Math.hypot(f.x - nut.x, f.y - nut.y) / Math.hypot(bridge.x - nut.x, bridge.y - nut.y), scale, behind, w: cam.w, h: cam.h };
}
const places = [[-160, -120], [165, -60], [-150, 200], [140, 230], [0, -170], [25, 760], [-28, 647.7]].map(([x, y]) => ({ x, y }));
const worst = (cam, map) => Math.max(...places.map((p) => { const q = map.from(cam.see(p)); return Math.hypot(q.x - p.x, q.y - p.y); }));

test('a photo taken square on comes back exactly, upright, lying on its side, upside down or crooked', () => {
  for (const turn of [0, 90, -90, 180, 7, -33]) for (const scale of [647.7, 628.65, 609.6]) {
    const cam = camera({ turn }), map = photoMap(set(cam, scale, 1.5));
    assert.ok(worst(cam, map) < 1e-6, `${turn} degrees, ${worst(cam, map)}`);
    assert.ok(Math.abs(map.off) < 1e-6);
  }
});

test('a camera tipped along the guitar is put right by the 12th fret line', () => {
  for (const turn of [0, 90, 12]) for (const [tip, most] of [[3, 0.4], [-3, 0.4], [6, 1.2], [-6, 1.2], [10, 3], [-10, 3]]) {
    const cam = camera({ tip, turn }), s = set(cam, 647.7, 1.5), map = photoMap(s);
    assert.ok(worst(cam, map) < most, `tipped ${tip}: ${worst(cam, map).toFixed(2)} mm`);
    // along the neck it is exact: only the width is left to the lens
    for (const y of [-170, 0, 120, 485.8, 760]) assert.ok(Math.abs(map.from(cam.see({ x: 0, y })).y - y) < 1e-6);
    assert.ok(Math.abs(map.off) > 1);
    // two lines alone would have been much farther out
    const flat = photoMap({ ...s, t: halfway(647.7, 1.5) }); assert.ok(worst(cam, flat) > 3 * worst(cam, map), `${tip}`);
  }
});

test('there and back again gives the same point, and the frets fall by the rule', () => {
  const cam = camera({ tip: 8, turn: 95 }), map = photoMap(set(cam, 635, 0));
  for (const p of places) { const q = map.from(map.at(p)); assert.ok(Math.hypot(q.x - p.x, q.y - p.y) < 1e-8); }
  for (const n of [3, 5, 7, 12, 17, 22]) { const y = 635 * 2 ** (-n / 12), a = map.at({ x: 0, y }), b = cam.see({ x: 0, y }); assert.ok(Math.hypot(a.x - b.x, a.y - b.y) < 1e-6, `fret ${n}`); }
});

test('the treble side stays on the right, with the neck up, whichever way the photo lies', () => {
  for (const turn of [0, 90, 180, 270]) { const cam = camera({ turn }), map = photoMap(set(cam, 647.7)), q = map.from(cam.see({ x: 40, y: 0 })); assert.ok(Math.abs(q.x - 40) < 1e-6 && Math.abs(q.y) < 1e-6); }
});

test('being one pixel out moves the body by about a pixel, not more', () => {
  const cam = camera({}), s = set(cam, 647.7, 1.5), one = 1 / Math.hypot(s.bridge.x - s.nut.x, s.bridge.y - s.nut.y), px = 1 / photoMap(s).per;
  assert.ok(worst(cam, photoMap({ ...s, t: s.t + one })) < 2.2 * px);
  assert.ok(worst(cam, photoMap({ ...s, bridge: { x: s.bridge.x, y: s.bridge.y + 1 } })) < 2.2 * px);
});

test('lines that cannot be right make nothing', () => {
  const s = set(camera({}), 647.7);
  for (const bad of [{ t: 0.1 }, { t: 0.9 }, { t: NaN }, { bridge: s.nut }, { scale: 0 }]) assert.equal(photoMap({ ...s, ...bad }), null, JSON.stringify(bad));
});

test('the finished picture holds a known shape at its true size and place, and is never huge', () => {
  // a photo of a dark 300 x 400 mm block and a dark bar at the nut, on a light table, lying on its side and tipped
  const cam = camera({ w: 1400, h: 800, zoom: 2400, tip: 5, turn: 90 }), s = set(cam, 647.7, 1.5), back = photoMap(s), rgba = new Uint8ClampedArray(cam.w * cam.h * 4).fill(235);
  const inside = (p) => (Math.abs(p.x) < 150 && p.y > -170 && p.y < 230) || (Math.abs(p.x) < 21 && Math.abs(p.y - 650.7) < 3);
  // drawn from the camera's own rays, worked out by stepping toward the answer
  const ray = (q) => { let p = { x: 0, y: 250 }; for (let i = 0; i < 12; i++) { const a = cam.see(p), dx = cam.see({ x: p.x + 1, y: p.y }), dy = cam.see({ x: p.x, y: p.y + 1 }), A = dx.x - a.x, B = dy.x - a.x, C = dx.y - a.y, D = dy.y - a.y, e = q.x - a.x, f = q.y - a.y, det = A * D - B * C; p = { x: p.x + (e * D - B * f) / det, y: p.y + (A * f - C * e) / det }; if (Math.abs(e) + Math.abs(f) < 0.01) break; } return p; };
  for (let j = 0; j < cam.h; j++) for (let i = 0; i < cam.w; i++) if (inside(ray({ x: i + 0.5, y: j + 0.5 }))) rgba.set([30, 30, 30], (j * cam.w + i) * 4);
  const F = photoFrame(back, { w: cam.w, h: cam.h, scale: 647.7 }), pic = squareUp(rgba, cam.w, cam.h, back.at, F);
  assert.ok(pic.w <= 2500 && pic.h <= 2500);
  const dark = (x, y) => { const i = Math.floor((x - F.x0) * F.per), j = Math.floor((F.y1 - y) * F.per); return i >= 0 && j >= 0 && i < pic.w && j < pic.h && pic.data[(j * pic.w + i) * 4] < 130; };
  const edge = (at, from, to) => { let a = from, b = to; for (let i = 0; i < 20; i++) { const m = (a + b) / 2; if (at(m)) a = m; else b = m; } return a; };
  for (const [got, want, what] of [[edge((x) => dark(x, 30), 0, 260), 150, 'treble edge'], [edge((x) => dark(x, 30), 0, -260), -150, 'bass edge'], [edge((y) => dark(60, y), 0, 320), 230, 'top'], [edge((y) => dark(60, y), 0, -260), -170, 'bottom'], [edge((y) => dark(0, y), 650.7, 690), 653.7, 'nut']]) assert.ok(Math.abs(got - want) < 1.3, `${what}: ${got.toFixed(2)} for ${want}`);
});

test('a picture already on the drawing opens with its lines where it was put', () => {
  const gh = { w: 400, x: 12, y: 300, rot: 4 }, l = linesOn(gh, 800, 2000, 647.7, 1.5);
  const place = (q) => { const a = (4 * Math.PI) / 180, X = q.x / 2 - 200, Y = 500 - q.y / 2; return { x: 12 + X * Math.cos(a) - Y * Math.sin(a), y: 300 + X * Math.sin(a) + Y * Math.cos(a) }; };
  for (const [q, y] of [[l.nut, 647.7], [l.bridge, -1.5]]) { const p = place(q); assert.ok(Math.hypot(p.x, p.y - y) < 1e-9); }
  assert.equal(linesOn({ w: 200, x: 0, y: 0 }, 400, 400, 647.7, 0), null);
  for (const [w, h] of [[400, 900], [900, 400]]) { const f = firstLines(w, h); assert.ok(photoMap({ ...f, scale: 647.7, w, h })); }
});
