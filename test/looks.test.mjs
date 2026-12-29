// The 3D picture: its colors (src/data/colors.js) and that its faces cover what they should (src/model/mesh.js).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ShapeUtils, Vector2 } from 'three';
import { defaultDesign, normalizeDesign, STARTERS } from '../src/model/design.js';
import { derive } from '../src/model/derive.js';
import { buildLayers } from '../src/model/solid.js';
import { triangles } from '../src/model/mesh.js';
import { difference } from '../src/core/clip.js';
import { signedArea } from '../src/core/poly.js';
import { cleanLooks, LOOKS_START, COLORED, METALS, BODY_SWATCHES } from '../src/data/colors.js';

test('colors: a design keeps the ones picked, an older design starts plain, and nonsense is dropped', () => {
  assert.deepEqual(normalizeDesign({}).looks, LOOKS_START);
  const d = defaultDesign(); d.looks = { ...LOOKS_START, finish: 'metallic', body: '#123abc', metal: 'gold', knobs: 'metal' };
  assert.deepEqual(normalizeDesign(JSON.parse(JSON.stringify(d))).looks, d.looks);
  assert.deepEqual(cleanLooks({ finish: 'glitter', body: 'red; x', metal: 'constructor', guard: 'metal', neck: 7 }), LOOKS_START);
  for (const c of [...BODY_SWATCHES, ...COLORED.flatMap((q) => q[2]).filter((q) => q !== 'metal'), ...Object.values(METALS).map((q) => q[1])]) assert.match(c, /^#[0-9a-f]{6}$/);
});

// "Seeing a weird rendering issue here": a flat piece across the cutaway beside the horn. The triangulator filled part of the opening.
const covered = (all, tris) => tris.reduce((s, [i, j, k]) => s + Math.abs((all[j].x - all[i].x) * (all[k].y - all[i].y) - (all[k].x - all[i].x) * (all[j].y - all[i].y)) / 2, 0);
test('no face of the 3D picture reaches across a cutaway, on bodies where the plain triangulator does', () => {
  let plainBad = 0;
  for (const seed of [1, 4, 20]) {
    let a = seed; const rnd = () => { a = (a * 16807) % 2147483647; return a / 2147483647; };
    const d = defaultDesign(); d.outline = JSON.parse(JSON.stringify(STARTERS.doublecut.outline)); for (const n of d.outline.nodes) { n.x += (rnd() - 0.5) * 16; n.y += (rnd() - 0.5) * 16; }
    const L = buildLayers(d, derive(d, { tol: 0.1 })).layers;
    for (let k = 1; k < L.length; k++) for (const e of [...difference(L[k].region, L[k - 1].region), ...difference(L[k - 1].region, L[k].region)]) {
      const turn = (p, way) => (signedArea(p) * way < 0 ? p.slice().reverse() : p), o = turn(e.outer, 1), h = e.holes.map((q) => turn(q, -1)), v = (p) => p.map((q) => new Vector2(q.x, q.y));
      const due = signedArea(o) + h.reduce((s, q) => s + signedArea(q), 0);
      if (Math.abs(covered(o.concat(...h), ShapeUtils.triangulateShape(v(o), h.map(v))) - due) > 5) plainBad++;
      const got = triangles(o, h).reduce((s, q) => s + covered(q.all, q.tris), 0); assert.ok(Math.abs(got - due) < 0.3, `seed ${seed}, slice ${k}: ${got} for ${due}`);
    }
  }
  assert.ok(plainBad >= 3, 'these bodies still show the fault without the check');
});
