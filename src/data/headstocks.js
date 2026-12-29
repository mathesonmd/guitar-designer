// Starting shapes for the headstock, each drawn around its tuner holes, so shape and tuners always arrive as a pair.
//
// These are original outlines (basis: assumed): drawn here by eye, not traced or measured from any maker's headstock.
// The first belongs to an old family: a row of six tuners on one side and a scroll at the end. (The owner, 23 December
// 2026: "a shape similar to Fender's, which they borrowed from Bigsby and Bigsby borrowed from older Spanish guitars".)
// Makers register their own headstock outlines as trademarks, so a guitar for sale should not carry a copy of one.
//
//   layout   the tuners the shape is drawn for: '6' (in a line) or '3+3'
//   tuners   where the holes go to suit it (see TUNER_START in neckprofiles.js)
//   draw     (row, hw, edge) => points. For six in a line, `row` has the row's two ends A and B and its direction;
//            the shape is drawn for the bass side and turned over for the treble side. hw: half the nut's width.
//
// A point is at(x, y, the direction the edge runs there in degrees (0 is toward the treble side, 90 away from the
// nut), the handle's length behind it, the handle's length ahead of it, 'c' for a corner).
const D = Math.PI / 180;
const at = (x, y, dir, back, ahead, k = 's', dirIn = dir) => ({ x, y, ix: -Math.cos(dirIn * D) * back, iy: -Math.sin(dirIn * D) * back, ox: Math.cos(dir * D) * ahead, oy: Math.sin(dir * D) * ahead, k });
const nutBass = (hw, dir, len) => at(-hw, 0, dir, 0, len, 'c'), nutTreble = (hw, dir, len) => at(hw, 0, dir, len, 0, 'c');
const THREE = { first: 38, pitch: 40, inFirst: 24, inLast: 30 };

export const HEADSTOCK_SHAPES = {
  sweep: {
    label: 'Six in a line, swept', layout: '6',
    // A straight edge beside the tuners, a round end, a shallow dip under it, and one long curve back to the nut.
    draw: ({ A, B, u, out, tilt }, hw, e) => {
      const beside = (p, t, o = e) => ({ x: p.x + u.x * t + out.x * o, y: p.y + u.y * t + out.y * o });
      const p1 = beside(A, -0.85 * e), R = 1.08 * e, C = beside(B, 0.75 * e, e - R), on = (deg) => ({ x: C.x + R * Math.cos(deg * D), y: C.y + R * Math.sin(deg * D) }), k = 0.5523 * R;
      const left = on(tilt + 90), top = on(tilt), right = on(tilt - 82), L = Math.hypot(left.x - p1.x, left.y - p1.y), y = B.y;
      const dip = { x: right.x - 0.1 * e, y: right.y - 0.62 * e }, belly = { x: B.x + 2.2 * e, y: y - 2.15 * e };
      return [
        nutBass(hw, 101, 0.34 * p1.y),
        at(p1.x, p1.y, tilt, 0.5 * e, 0.3 * L),
        at(left.x, left.y, tilt, 0.3 * L, k),
        at(top.x, top.y, tilt - 90, k, k),
        at(right.x, right.y, tilt - 172, k, 0.22 * e),
        at(dip.x, dip.y, -68, 0.25 * e, 0.5 * e),
        at(belly.x, belly.y, -93, 0.95 * e, 0.17 * y),
        at(hw + 4.5, 0.27 * y, -108, 0.2 * y, 0.1 * y),
        nutTreble(hw, -90, 0.09 * y),
      ];
    },
  },
  // (no longer offered: kept so designs saved with it still open and redraw as they did)
  scroll: {
    label: 'Six in a line, scroll end', layout: '6', old: true,
    draw: ({ A, B, u, out, tilt }, hw, e) => {
      const beside = (p, t, o = e) => ({ x: p.x + u.x * t + out.x * o, y: p.y + u.y * t + out.y * o });
      const p1 = beside(A, -0.72 * e), R = 1.2 * e, C = beside(B, 1.35 * e, e - R), on = (deg) => ({ x: C.x + R * Math.cos(deg * D), y: C.y + R * Math.sin(deg * D) }), k = 0.5523 * R;
      const left = on(tilt + 90), top = on(tilt), right = on(tilt - 90), neck = on(tilt - 146), L = Math.hypot(left.x - p1.x, left.y - p1.y), y = B.y;
      return [
        nutBass(hw, 100, 0.3 * p1.y),
        at(p1.x, p1.y, tilt, 0.42 * e, 0.3 * L, 's'),
        at(left.x, left.y, tilt, 0.3 * L, k),
        at(top.x, top.y, tilt - 90, k, k),
        at(right.x, right.y, tilt - 180, k, 0.27 * R),
        at(neck.x, neck.y, -62, 0.3 * R, 0.45 * R, 's', -62),
        at(C.x + R + 15, 0.8 * y, -82, 1.05 * R, 17),
        at(hw + 13, 0.42 * y, -118, 19, 15),
        at(hw + 1.6, 0.17 * y, -97, 13, 9),
        nutTreble(hw, -90, 0.06 * y),
      ];
    },
  },
  point: {
    label: 'Six in a line, pointed', layout: '6',
    draw: ({ A, B, u, out, tilt }, hw, e) => {
      const beside = (p, t, o = e) => ({ x: p.x + u.x * t + out.x * o, y: p.y + u.y * t + out.y * o });
      const p1 = beside(A, -0.55 * e), tip = beside(B, 2.7 * e, 0.62 * e), L = Math.hypot(tip.x - p1.x, tip.y - p1.y), y = B.y;
      return [
        nutBass(hw, 104, 0.32 * p1.y),
        at(p1.x, p1.y, tilt, 0.4 * e, 0.34 * L),
        at(tip.x, tip.y, -40, 0.25 * L, 0.4 * e, 'c', tilt - 3),
        at(B.x + 1.75 * e, y - 0.35 * e, -84, 1.1 * e, 0.24 * y),
        at(hw + 2.5, 0.2 * y, -99, 0.24 * y, 0.08 * y),
        nutTreble(hw, -90, 0.07 * y),
      ];
    },
  },
  blade: {
    label: 'Six in a line, plain and slim', layout: '6',
    draw: ({ A, B, u, out, tilt }, hw, e) => {
      const beside = (p, t, o = e) => ({ x: p.x + u.x * t + out.x * o, y: p.y + u.y * t + out.y * o });
      const p1 = beside(A, -0.5 * e), p2 = beside(B, 0.6 * e), L = Math.hypot(p2.x - p1.x, p2.y - p1.y), y = B.y, far = { x: Math.max(B.x + 1.35 * e, hw + 6), y: y + 0.1 * e };
      return [
        nutBass(hw, 100, 0.3 * p1.y),
        at(p1.x, p1.y, tilt, 0.4 * e, 0.3 * L),
        at(p2.x, p2.y, tilt, 0.3 * L, 0.6 * e),
        at((p2.x + far.x) / 2 + 0.1 * e, y + 1.6 * e, 0, 0.6 * e, 0.6 * e),
        at(far.x, far.y, -90, 0.8 * e, 0.22 * y),
        at(hw + 1.5, 0.28 * y, -95, 0.24 * y, 0.11 * y),
        nutTreble(hw, -90, 0.08 * y),
      ];
    },
  },
  rounded: { label: 'Three a side, rounded', layout: '3+3', tuners: THREE, half: (hw) => [nutBass(hw, 90, 15), at(-36, 38, 102, 14.5, 14.5), at(-40, 110, 90, 25, 22), at(-24, 168, 39, 15.6, 12.8), at(0, 180, 0, 10, 10)] },
  crown: { label: 'Three a side, dipped crown', layout: '3+3', tuners: THREE, half: (hw) => [nutBass(hw, 96, 11), at(-35.5, 30, 110, 11, 13), at(-38.5, 100, 90, 28, 26), at(-42.5, 158, 100, 20, 9), at(-31, 172, -8, 8, 9), at(0, 164, 0, 13, 13)] },
  slab: { label: 'Three a side, straight sides', layout: '3+3', tuners: THREE, half: (hw) => [nutBass(hw, 112, 9), at(-34, 25, 100, 9, 26), at(-42, 160, 93, 40, 4), at(-36.5, 166.5, 0, 4, 12), at(0, 166.5, 0, 12, 12)] },
  spade: { label: 'Three a side, center peak', layout: '3+3', tuners: THREE, half: (hw) => [nutBass(hw, 90, 14), at(-35, 36, 104, 13, 16), at(-40.5, 118, 88, 28, 18), at(-27, 160, 22, 13, 11), at(0, 178, 38, 12, 0, 'c', 38)] },
};
// the shape a new headstock starts with
export const HEADSTOCK_SHAPE_START = 'rounded';
