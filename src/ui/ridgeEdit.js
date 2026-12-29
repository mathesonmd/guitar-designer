// Changes to a ridge volute's points (model/neck.js, ridgeSurface), shared by the 3D handles and the number boxes.
// `raw` is design.neck.head.ridge as stored; `made` is what ridgeSurface built from it, whose points are in
// order and inside their limits. `key` is the side: 'l' bass, 'r' treble (only different when the sides are apart).
const r2 = (v) => Math.round(v * 100) / 100, r3 = (v) => Math.round(v * 1000) / 1000;
const pack = (p) => ({ a: r3(p.a), s: r2(p.s), out: r2(p.out), ramp: r2(p.ramp), cove: r2(p.cove) });
export const RIDGE_LIMITS = { s: [-40, 60], out: [0, 15], ramp: [2, 80], cove: [2, 80] };

export const ridgePoints = (made, key) => (key === 'r' && made.treble ? made.treble : made.points);

function write(raw, made, key, list) {
  const out = list.map(pack);
  if (raw.apart && key === 'r') return { ...raw, treble: out, points: made.points.map((p, i) => (i ? pack(p) : { ...out[0] })) };
  // the point on the centerline belongs to both sides
  return { ...raw, points: out, treble: raw.apart ? ridgePoints(made, 'r').map((p, i) => (i ? pack(p) : { ...out[0] })) : raw.treble || null };
}

// One point changed. A point stays between its neighbors: across the neck, and along it (the arms only run toward the headstock).
export function setRidgePoint(raw, made, key, i, patch) {
  const list = ridgePoints(made, key).map((p) => ({ ...p })), last = list.length - 1, p = { ...list[i], ...patch };
  const lim = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
  p.a = i === 0 ? 0 : i === last ? 1 : lim(p.a, list[i - 1].a + 0.05, list[i + 1].a - 0.05);
  p.s = lim(p.s, i ? list[i - 1].s + 0.6 : RIDGE_LIMITS.s[0], i < last ? list[i + 1].s - 0.6 : RIDGE_LIMITS.s[1]);
  for (const k of ['out', 'ramp', 'cove']) p[k] = lim(p[k], ...RIDGE_LIMITS[k]);
  list[i] = p;
  return write(raw, made, key, list);
}

// A new point halfway between point i and the next one out (or the one before, from the edge), on the surface as it is.
export function addRidgePoint(raw, made, key, i) {
  const list = ridgePoints(made, key).map((p) => ({ ...p })), j = Math.min(i, list.length - 2), a = (list[j].a + list[j + 1].a) / 2, g = made.side[key];
  if (list.length >= 8 || list[j + 1].a - list[j].a < 0.12) return null;
  list.splice(j + 1, 0, { a, s: g.s(a), out: g.out(a), ramp: g.ramp(a), cove: g.cove(a) });
  return { ridge: write(raw, made, key, list), index: j + 1 };
}
export function removeRidgePoint(raw, made, key, i) {
  const list = ridgePoints(made, key);
  if (i <= 0 || i >= list.length - 1) return null;
  return write(raw, made, key, list.filter((p, j) => j !== i));
}
export const ridgeApart = (raw, made, on) => ({ ...raw, apart: on, points: made.points.map(pack), treble: on ? (raw.treble ? raw.treble.map((p, i) => (i ? p : pack(made.points[0]))) : made.points.map(pack)) : raw.treble || null });
export const ridgePointName = (i, n) => (i === 0 ? 'Center' : i === n - 1 ? 'Edge' : n === 4 ? ['', 'Quarter', 'Shoulder'][i] : `Point ${i + 1}`);
