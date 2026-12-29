// Triangle mesh of the layered body solid (see solid.js), with shading normals that follow the true
// roundover and bevel surfaces so the thin slices read as smooth curves.
import { ShapeUtils, Vector2 } from 'three';
import { difference, intersect } from '../core/clip.js';
import { bbox, pointInPoly, signedArea } from '../core/poly.js';
import { EdgeIndex } from '../core/edgeindex.js';
import { roundIn } from './neckplate.js';

const ccw = (p) => (signedArea(p) < 0 ? p.slice().reverse() : p);
const cw = (p) => (signedArea(p) > 0 ? p.slice().reverse() : p);

export function buildBodyMesh(solid, outline) {
  const pos = [], nor = [];
  const idx = new EdgeIndex(outline, 12), ccwIdx = signedArea(outline) > 0;
  const { layers, arm, dish, heel, carve, T } = solid;
  const push = (x, y, z, nx, ny, nz) => { pos.push(x, y, z); nor.push(nx, ny, nz); };

  const seen = [new Map(), new Map()]; // (most points are asked about several times over)
  const onTop = new Map(), idxRim = carve ? new EdgeIndex(carve.rim, 12) : null;
  const NEAR = 0.12; // the same for the neck heel, whose level curves are read off a grid
  const ON = 6e-3; // how close a slice edge must sit to a contour's own depth to count as part of it

  for (let k = 0; k < layers.length; k++) {
    const L = layers[k];
    const { z0, z1, tag } = L;

    // ---- walls ----
    for (const e of L.region) {
      for (const loop of [ccw(e.outer), ...e.holes.map(cw)]) {
        const n = loop.length;
        // segment normals (pointing away from the material), then blended per vertex unless the corner is sharp
        const sn = new Array(n);
        for (let i = 0; i < n; i++) {
          const a = loop[i], b = loop[(i + 1) % n];
          const dx = b.x - a.x, dy = b.y - a.y, l = Math.hypot(dx, dy) || 1;
          sn[i] = { x: dy / l, y: -dx / l };
        }
        for (let i = 0; i < n; i++) {
          const a = loop[i], b = loop[(i + 1) % n];
          const pv = sn[(i - 1 + n) % n], cu = sn[i], nx = sn[(i + 1) % n];
          const na = blend(cu, pv), nb = blend(cu, nx);
          let A0, A1, B0, B1; // normals at a/b, bottom/top
          const mid = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
          let done = false, on = null;
          if (tag.carve && [a, mid, b].every((p) => onCarve(p, tag.carve))) continue; // (the steps of the carved top are closed by the caps, below)
          if (tag.arm && Math.abs(arm.depth(a.x, a.y) - tag.arm.dz) < ON && Math.abs(arm.depth(b.x, b.y) - tag.arm.dz) < ON && Math.abs(arm.depth(mid.x, mid.y) - tag.arm.dz) < 0.05) {
            A0 = A1 = arm.normal(a.x, a.y); B0 = B1 = arm.normal(b.x, b.y); done = true;
          } else if (tag.dish && Math.abs(dish.depth(a.x, a.y) - tag.dish.z) < ON && Math.abs(dish.depth(b.x, b.y) - tag.dish.z) < ON) {
            A0 = A1 = dish.normal(a.x, a.y); B0 = B1 = dish.normal(b.x, b.y); done = true;
          } else if (tag.heel && [a, mid, b].every((p) => onHeel(p, tag))) {
            A0 = A1 = backNormal(a, tag); B0 = B1 = backNormal(b, tag); done = true;
          } else if (tag.edges && (on = tag.edges.map((e) => [edgeNormal(a, e, 'low'), edgeNormal(b, e, 'low'), edgeNormal(a, e, 'high'), edgeNormal(b, e, 'high')]).find((v) => v.every(Boolean)))) {
            [A0, B0, A1, B1] = on; done = true;
          } else if (tag.round && tag.round.eased) {
            if (onEased(mid, tag.round)) { [A0, B0, A1, B1] = [easedNormal(a, z0, tag.round), easedNormal(b, z0, tag.round), easedNormal(a, z1, tag.round), easedNormal(b, z1, tag.round)]; done = true; }
          } else if (tag.round && Math.abs(idx.nearest(mid.x, mid.y).d - tag.round.inset) < 0.06) {
            const r = tag.round;
            const c0 = Math.cos(r.th0), s0 = Math.sin(r.th0) * r.dir, c1 = Math.cos(r.th1), s1 = Math.sin(r.th1) * r.dir;
            A0 = [na.x * c0, na.y * c0, s0]; B0 = [nb.x * c0, nb.y * c0, s0];
            A1 = [na.x * c1, na.y * c1, s1]; B1 = [nb.x * c1, nb.y * c1, s1];
            done = true;
          }
          if (!done) { A0 = A1 = [na.x, na.y, 0]; B0 = B1 = [nb.x, nb.y, 0]; }
          push(a.x, a.y, z0, ...A0); push(b.x, b.y, z0, ...B0); push(b.x, b.y, z1, ...B1);
          push(a.x, a.y, z0, ...A0); push(b.x, b.y, z1, ...B1); push(a.x, a.y, z1, ...A1);
        }
      }
    }

    // ---- caps: the part of this slice not covered by its neighbor ----
    const above = layers[k + 1], below = layers[k - 1];
    const topCap = above ? (above.region.length ? difference(L.region, above.region) : L.region) : L.region;
    const botCap = below ? (below.region.length ? difference(L.region, below.region) : L.region) : L.region;
    emitCap(topCap, z1, 1, above ? above.tag : {}, carve && (tag.carve || (above && above.tag.carve)) ? Math.max(z1 - z0, above ? above.z1 - above.z0 : 0) : 0);
    emitCap(botCap, z0, -1, below ? below.tag : {});
  }

  // `slack`: this cap may belong to the carved top, whose places are set at their true height when that is no farther off than this
  function emitCap(region, z, dir, ntag, slack = 0) {
    for (const e of region) {
      const outer = ccw(e.outer), holes = e.holes.map(cw);
      if (outer.length < 3 || Math.abs(signedArea(outer)) < 1e-4) continue;
      for (const { all, tris } of triangles(outer, holes)) for (const t of tris) {
        let [a, b, c] = [all[t[0]], all[t[1]], all[t[2]]];
        const area = (b.x - a.x) * (c.y - a.y) - (c.x - a.x) * (b.y - a.y);
        if (Math.abs(area) < 1e-9) continue;
        if ((area > 0) !== (dir > 0)) [b, c] = [c, b];
        const put = (tri) => { for (const p of tri) { const up = slack && carveAt(p); if (up && Math.abs(T - up.d - z) < slack) push(p.x, p.y, T - up.d, ...up.n); else { const nn = capNormal(p, dir, ntag); push(p.x, p.y, z, nn[0], nn[1], nn[2]); } } };
        // (the steps of the neck heel come out as long slivers, and the skin turns along them: they are halved until its shading shows no streaks)
        if (dir < 0 && ntag.heel) halved([a, b, c], (tri) => { const n = tri.filter((p) => inHeel(p, dir, ntag)); if (!n.length) return Infinity; const r = n.filter((p) => backNormal(p, ntag).round).length; return r && r < 3 ? 0.7 : 1.6; }, put); else put([a, b, c]);
      }
    }
  }

  // The carved top at a place: its depth and which way it faces. Null past its rim, which is level.
  function carveAt(p) {
    const key = Math.round(p.x * 1e3) * 2 ** 24 + Math.round(p.y * 1e3); let v = onTop.get(key);
    if (v === undefined) { v = idxRim.nearest(p.x, p.y).d < 0.02 || pointInPoly(p, carve.rim) ? { d: Math.max(0, carve.depth(p.x, p.y)), n: carve.normal(p.x, p.y) } : null; onTop.set(key, v); } return v;
  }
  function onCarve(p, tag) { const v = carveAt(p); return !!v && Math.abs(v.d - tag.d) < Math.max(0.05, tag.half * 0.6); }

  // Shading normal for a point on a horizontal step. Steps that belong to a roundover or bevel take
  // that surface's normal; true flats (top, back, cavity floors) face straight up or down.
  // Shading normal on the bevel around the top edge. `side` is the slice's bottom ('low') or top ('high'):
  // there the bevel's edge moves in by `run` while it rises by `dz`, so the surface leans by that much.
  // Null when the point is not on the bevel.
  function edgeNormal(p, e, side, reach = 0.05) {
    if (!e.index) e.index = new EdgeIndex(e.pts, 12);
    const q = e.index.nearest(p.x, p.y);
    if (q.i < 0) return null;
    // between two of the bevel's points its lean runs evenly from one to the other
    const j = (q.i + 1) % e.pts.length, m = e.pts[q.i], n = e.pts[j], L = (n.x - m.x) ** 2 + (n.y - m.y) ** 2, t = L > 1e-9 ? Math.max(0, Math.min(1, ((p.x - m.x) * (n.x - m.x) + (p.y - m.y) * (n.y - m.y)) / L)) : 0;
    const u = e[side].out[q.i], v = e[side].out[j], o = { x: u.x + (v.x - u.x) * t, y: u.y + (v.y - u.y) * t }, run = Math.hypot(o.x, o.y);
    if (!(run > 1e-4) || q.d > reach + (reach > 0.05 ? run : 0)) return null;
    const l = Math.hypot(e.dz, run);
    return [(o.x / run) * (e.dz / l), (o.y / run) * (e.dz / l), (e.dir * run) / l];
  }

  // Where the neck heel's contour meets the roundover of the back edge, a place belongs to whichever of them goes deeper there.
  function roundAt(p, tag) {
    const r = tag.round && tag.round.dir < 0 ? tag.round.r : 0; if (!r) return null;
    const q = idx.nearest(p.x, p.y), s = Math.max(0, Math.min(1, (r - q.d) / r)); return s > 0 ? { depth: r * (1 - Math.sqrt(1 - s * s)), s, x: (q.x - p.x) / (q.d || 1), y: (q.y - p.y) / (q.d || 1), d: q.d } : null;
  }
  function backNormal(p, tag) {
    const by = seen[tag.round && tag.round.dir < 0 ? 1 : 0], key = Math.round(p.x * 1e3) * 2 ** 24 + Math.round(p.y * 1e3), had = by.get(key); if (had) return had;
    const o = roundAt(p, tag), own = heel.normal(p.x, p.y); let n = own;
    if (o && o.d > 1e-6) { // (softened over the last fraction of a millimeter, or the line where the two meet shows the slices as teeth)
      const f = Math.max(0, Math.min(1, 0.5 + (o.depth - heel.depth(p.x, p.y)) / 0.6)), c = Math.sqrt(1 - o.s * o.s); if (f > 0) n = Object.assign(unit(own[0] * (1 - f) + o.x * o.s * f, own[1] * (1 - f) + o.y * o.s * f, own[2] * (1 - f) - c * f), { round: f > 0.5 });
    }
    by.set(key, n); return n;
  }
  // Whether a slice's edge there is the contour's (or the roundover's, close beside it) and not the body's own edge or a pocket's.
  function onHeel(p, tag) {
    const o = roundAt(p, tag), z = tag.heel.z, d = heel.depth(p.x, p.y); if (!(d > -NEAR)) return false;
    return Math.abs(Math.max(d, o ? o.depth : 0) - z) < NEAR && (o ? o.d : idx.nearest(p.x, p.y).d) > 0.015;
  }
  function inHeel(p, dir, ntag) { return dir < 0 && !!ntag.heel && heel.depth(p.x, p.y) > ntag.heel.z - NEAR; }
  // Where the back's roundover changes its radius along the edge (neckplate.js), it is read at the nearest place on that edge.
  function easedAt(p, r) { const q = idx.nearest(p.x, p.y), rad = r.eased.radiusOn(outline, q); return { q, rad }; }
  function onEased(p, r) { const { q, rad } = easedAt(p, r); return Math.abs(q.d - roundIn(rad, r.zm)) < 0.12 && r.zm < rad; }
  function easedNormal(p, z, r) {
    const { q, rad } = easedAt(p, r), s = Math.max(0, Math.min(1, (rad - z) / rad)), c = Math.sqrt(1 - s * s), l = q.d > 1e-4 ? q.d : 0; if (!l) { const e = idx.p[q.i], f = idx.p[(q.i + 1) % idx.p.length], m = Math.hypot(f.x - e.x, f.y - e.y) || 1, k = ccwIdx ? 1 : -1; return [(k * (f.y - e.y) * c) / m, (-k * (f.x - e.x) * c) / m, -s]; }
    return [((q.x - p.x) / l) * c, ((q.y - p.y) / l) * c, -s];
  }
  function capNormal(p, dir, ntag) {
    if (dir > 0 && ntag.edges && !(ntag.arm && arm.depth(p.x, p.y) > ntag.arm.dz - ON)) for (const e of ntag.edges) if (e.dir > 0) { const n = edgeNormal(p, e, 'low', 0.3); if (n) return n; }
    if (dir < 0 && ntag.edges && !(ntag.dish && dish.depth(p.x, p.y) > ntag.dish.z - ON)) for (const e of ntag.edges) if (e.dir < 0) { const n = edgeNormal(p, e, 'high', 0.3); if (n) return n; }
    if (dir > 0 && ntag.arm && arm.depth(p.x, p.y) > ntag.arm.dz - ON) return arm.normal(p.x, p.y);
    if (dir < 0 && ntag.dish && dish.depth(p.x, p.y) > ntag.dish.z - ON) return dish.normal(p.x, p.y);
    if (inHeel(p, dir, ntag)) return backNormal(p, ntag);
    if (dir < 0 && ntag.round && ntag.round.eased) {
      const { q, rad } = easedAt(p, ntag.round), z = ntag.round.z1; return q.d < roundIn(rad, ntag.round.zm) + 0.12 && z < rad + 1e-6 ? easedNormal(p, z, ntag.round) : [0, 0, dir];
    }
    if (ntag.round && ntag.round.dir === dir) {
      const q = idx.nearest(p.x, p.y);
      if (q.d < ntag.round.inset + 0.08 && q.d > 1e-6) {
        const th = dir > 0 ? ntag.round.th0 : ntag.round.th1;
        const c = Math.cos(th), s = Math.sin(th) * dir;
        return [((q.x - p.x) / q.d) * c, ((q.y - p.y) / q.d) * c, s];
      }
      if (q.d <= 1e-6) return [0, 0, dir];
    }
    return [0, 0, dir];
  }

  return { positions: new Float32Array(pos), normals: new Float32Array(nor), T };
}

// A flat face as triangles, [{ all: points, tris: [[i, j, k]] }], checked by their area. Round a thin strip that runs all the way
// round the body the triangulator sometimes lays a triangle right across a curve, which showed as a flat slab bridging the
// cutaway beside a horn (the owner's picture, 27 December 2026). A face it gets wrong is cut in two and each half tried again.
export function triangles(outer, holes, depth = 0) {
  const v2 = (pts) => pts.map((q) => new Vector2(q.x, q.y)), all = outer.concat(...holes), due = Math.abs(signedArea(outer)) - holes.reduce((v, h) => v + Math.abs(signedArea(h)), 0); // (three's triangulator wants its own Vector2 points)
  let tris = [], got = NaN; try { tris = ShapeUtils.triangulateShape(v2(outer), holes.map(v2)); got = tris.reduce((v, [i, j, k]) => v + Math.abs((all[j].x - all[i].x) * (all[k].y - all[i].y) - (all[k].x - all[i].x) * (all[j].y - all[i].y)) / 2, 0); } catch (err) { /* tried again in halves */ }
  if (Math.abs(got - due) <= 2e-3 + 1e-6 * due || depth > 16) return [{ all, tris }];
  const b = bbox(outer), wide = b.w > b.h, m = wide ? (b.x0 + b.x1) / 2 : (b.y0 + b.y1) / 2, box = (x0, y0, x1, y1) => [{ x: x0, y: y0 }, { x: x1, y: y0 }, { x: x1, y: y1 }, { x: x0, y: y1 }];
  const halves = wide ? [box(b.x0 - 1, b.y0 - 1, m, b.y1 + 1), box(m, b.y0 - 1, b.x1 + 1, b.y1 + 1)] : [box(b.x0 - 1, b.y0 - 1, b.x1 + 1, m), box(b.x0 - 1, m, b.x1 + 1, b.y1 + 1)];
  return halves.flatMap((h) => intersect([{ outer, holes }], h).flatMap((e) => triangles(ccw(e.outer), e.holes.map(cw), depth + 1)));
}

// A triangle cut in half across its longest side until no side is longer than `size` says it may be.
function halved(tri, size, put) {
  const [a, b, c] = tri, l = [[a, b], [b, c], [c, a]].map(([p, q]) => Math.hypot(q.x - p.x, q.y - p.y)), k = l[0] >= l[1] && l[0] >= l[2] ? 0 : l[1] >= l[2] ? 1 : 2;
  if (l[k] <= 0.7 || l[k] <= size(tri)) { put(tri); return; }
  const p = tri[k], q = tri[(k + 1) % 3], r = tri[(k + 2) % 3], m = { x: (p.x + q.x) / 2, y: (p.y + q.y) / 2 }; halved([p, m, r], size, put); halved([m, q, r], size, put);
}
function unit(x, y, z) { const l = Math.hypot(x, y, z) || 1; return [x / l, y / l, z / l]; }
// Smooth the shading across neighboring wall segments, but keep a segment's own normal at sharp corners.
function blend(own, other) {
  if (own.x * other.x + own.y * other.y < 0.75) return own;
  const x = own.x + other.x, y = own.y + other.y, l = Math.hypot(x, y) || 1;
  return { x: x / l, y: y / l };
}

// Volume enclosed by the mesh (divergence theorem). Used to check the mesh against the slice volume.
export function meshVolume(mesh) {
  const p = mesh.positions;
  let v = 0;
  for (let i = 0; i < p.length; i += 9) {
    v += (p[i] * (p[i + 4] * p[i + 8] - p[i + 5] * p[i + 7])
      - p[i + 1] * (p[i + 3] * p[i + 8] - p[i + 5] * p[i + 6])
      + p[i + 2] * (p[i + 3] * p[i + 7] - p[i + 4] * p[i + 6])) / 6;
  }
  return v;
}
