// The cross-section of a bevel, drawn as a curve: how deep the cut is on the way from its inner line to the body's edge.
//
// Each point of a drawn line can carry one (`cut`): the four numbers of a Bezier curve that starts at the line (0, 0) and
// ends at the edge (1, 1), x being how far out and y how much of the depth there is reached. Both of its handles stay inside
// that square, so the cut only ever gets deeper on the way out, whatever is drawn. edgebevel.js joins neighboring
// cross-sections into one skin.
export const LEAST_START = 0.1; // it leaves the line at no less than this fraction of the straight slope (see LEAST_SLOPE in edgebevel.js)
const hold = (v, a, b) => Math.max(a, Math.min(b, v));

// Handles moved to the nearest place where the curve can be cut.
export function safeCut([x1, y1, x2, y2]) {
  const a = hold(x1, 0.05, 1), b = hold(y1, LEAST_START * a, 1), c = hold(x2, 0, 0.98), d = hold(y2, 0, 1);
  return [a, b, c, d];
}
// The depth reached a fraction u of the way out, carrying on in a straight line past the edge.
export function cutShape(u, [x1, y1, x2, y2]) {
  if (u <= 0) return 0;
  if (u >= 1) return 1 + Math.min(2.5, (1 - y2) / (1 - x2)) * (u - 1);
  const X = (t) => { const m = 1 - t; return 3 * m * m * t * x1 + 3 * m * t * t * x2 + t * t * t; };
  let lo = 0, hi = 1; for (let k = 0; k < 30; k++) { const m = (lo + hi) / 2; if (X(m) < u) lo = m; else hi = m; }
  const t = (lo + hi) / 2, m = 1 - t; return 3 * m * m * t * y1 + 3 * m * t * t * y2 + t * t * t;
}
// A roll of 0 to 1 is exactly one of these curves.
export const rollAsCut = (r) => { const q = (r || 0) * (1 - LEAST_START); return [1 / 3, (1 - q) / 3, 2 / 3, (2 * (1 - q) + q) / 3]; };

// Cross-sections to start from.
export const CUTS = {
  straight: { label: 'Straight', cut: rollAsCut(0) },
  rounded: { label: 'Rounded', cut: [0.5, 0.05, 0.85, 0.5] },
  hollow: { label: 'Hollow', cut: [0.12, 0.5, 0.5, 1] },
  wave: { label: 'S-curve', cut: [0.45, 0.045, 0.55, 1] },
};
export const sameCut = (a, b) => !!a && !!b && a.every((v, i) => Math.abs(v - b[i]) < 0.006);
