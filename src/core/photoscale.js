// Bringing a photo of a guitar to true size from three lines set on it: the nut, the 12th fret and the bridge.
//
// The nut and the bridge give the size and the direction. The 12th fret is half a scale length from the nut, so where its
// line falls between the other two says how far the camera was tipped along the guitar: the end nearer the camera is
// stretched. The photo is then seen through the one perspective that puts all three lines where they belong.
//
// `nut` and `bridge` are points on the middle of the strings, in the photo's pixels from the top left, y down. `t` is how
// far along from the nut to the bridge the 12th fret line sits, 0 to 1. `scale` is the scale length of the guitar in the
// photo, and `behind` how far its saddles sit behind the scale line, both in millimeters.

export const LINES = { tMin: 0.32, tMax: 0.68, minLength: 40 };   // outside these the lines cannot be right, and nothing is made

// Where the 12th fret line would sit in a photo taken square on.
export const halfway = (scale, behind) => scale / 2 / (scale + behind);

// Returns { at, from, off, tip, per } or null. `at(p)` is the photo's pixel for a point on the drawing (x across, y up from
// the scale line) and `from(q)` the way back, null for what is past the horizon. `off` is how far the 12th fret line is
// from where a square photo has it, in millimeters toward the bridge. `per` is pixels per millimeter.
export function photoMap({ nut, bridge, t, scale, behind = 0, w, h }) {
  const len = Math.hypot(bridge.x - nut.x, bridge.y - nut.y), R = scale + behind;
  if (!(len >= LINES.minLength) || !(scale > 0) || !(t >= LINES.tMin && t <= LINES.tMax)) return null;
  const m = halfway(scale, behind), c = (t - m) / (m * (1 - t));      // s = (1 + c) u / (1 + c u): 0 at the nut, t at the 12th fret, 1 at the bridge
  const ex = (bridge.x - nut.x) / len, ey = (bridge.y - nut.y) / len, rx = ey, ry = -ex;   // along to the bridge, and across to the treble side
  // Across the guitar nothing on the photo is measured. Its size there is taken from the size along it at the middle of the
  // photo, where a lens looks straight ahead; that is right to the cosine of the camera's tip.
  const s0 = Math.max(-0.5, Math.min(1.5, (w / 2 - nut.x) * ex / len + (h / 2 - nut.y) * ey / len)), u0 = s0 / (1 + c - c * s0);
  const k = ((len / R) * (1 + c)) / (1 + c * u0);
  return {
    per: len / R, tip: c, off: (t - m) * R,
    at: (p) => { const u = (scale - p.y) / R, d = 1 + c * u, s = (len * (1 + c) * u) / d, a = (p.x * k) / d; return { x: nut.x + ex * s + rx * a, y: nut.y + ey * s + ry * a }; },
    from: (q) => { const dx = q.x - nut.x, dy = q.y - nut.y, s = (dx * ex + dy * ey) / len, a = dx * rx + dy * ry, v = 1 + c - c * s; if (v < 0.25) return null; const u = s / v; if (1 + c * u < 0.25) return null; return { x: (a * (1 + c * u)) / k, y: scale - u * R }; },
  };
}

// The part of the drawing the photo covers, kept to what a guitar can fill, and how finely to draw it.
export function photoFrame(map, { w, h, scale }) {
  const P = [], n = 24;
  for (let i = 0; i <= n; i++) for (const q of [{ x: (w * i) / n, y: 0 }, { x: (w * i) / n, y: h }, { x: 0, y: (h * i) / n }, { x: w, y: (h * i) / n }]) { const p = map.from(q); if (p) P.push(p); }
  if (!P.length) return null;
  const x0 = Math.max(-0.5 * scale, Math.min(...P.map((p) => p.x))), x1 = Math.min(0.5 * scale, Math.max(...P.map((p) => p.x)));
  const y0 = Math.max(-0.6 * scale, Math.min(...P.map((p) => p.y))), y1 = Math.min(1.6 * scale, Math.max(...P.map((p) => p.y)));
  if (!(x1 - x0 > 5 && y1 - y0 > 5)) return null;
  return { x0, y1, width: x1 - x0, height: y1 - y0, per: Math.min(2.5, map.per * 1.15, 2400 / Math.max(x1 - x0, y1 - y0)) };
}

// Where to start the lines on a photo nothing is known about: along its longer side, the neck up or to the left.
export function firstLines(w, h) {
  return h >= w ? { nut: { x: w / 2, y: h * 0.22 }, bridge: { x: w / 2, y: h * 0.8 }, t: 0.5 } : { nut: { x: w * 0.22, y: h / 2 }, bridge: { x: w * 0.8, y: h / 2 }, t: 0.5 };
}

// Where the lines fall on a picture that is already on the drawing, or null when they would be off it.
export function linesOn(gh, w, h, scale, behind) {
  const a = ((gh.rot || 0) * Math.PI) / 180, per = w / gh.w;
  const px = (x, y) => { const X = x - (gh.x || 0), Y = y - (gh.y || 0); return { x: w / 2 + (X * Math.cos(a) + Y * Math.sin(a)) * per, y: h / 2 - (-X * Math.sin(a) + Y * Math.cos(a)) * per }; };
  const nut = px(0, scale), bridge = px(0, -behind);
  return [nut, bridge].every((p) => p.x >= 0 && p.y >= 0 && p.x <= w && p.y <= h) ? { nut, bridge, t: halfway(scale, behind) } : null;
}
