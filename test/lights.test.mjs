import test from 'node:test';
import assert from 'node:assert/strict';
import { brightness, LIGHTS, PAINT_ROUGH } from '../src/data/lights.js';

test('no face of the 3D picture is lit past full brightness, and none is left dark', () => {
  let most = 0, least = 9;
  for (let i = 0; i < 4000; i++) { const z = 1 - (2 * (i + 0.5)) / 4000, a = i * 2.39996, r = Math.sqrt(1 - z * z), v = brightness([r * Math.cos(a), r * Math.sin(a), z]); most = Math.max(most, v); least = Math.min(least, v); }
  assert.ok(most <= 1 && most > 0.85, `brightest ${most.toFixed(3)}`); assert.ok(least > 0.2, `darkest ${least.toFixed(3)}`);
  const front = brightness([0, 0, 1]), bevel = brightness([-0.5, 0, Math.sqrt(0.75)]);
  assert.ok(front > 0.7 && brightness([0, 0, -1]) > 0.6); assert.ok(front - bevel > 0.1, 'a bevel still reads against the flat');
});

test('the shine on a painted body never burns a patch of it to white', () => {
  // three.js's own reflection at its brightest, looking straight into the mirror of the main lamp: 0.04 / (4 a^2) with a = roughness squared
  const shine = (r) => LIGHTS.from.key[0] * 0.04 / (4 * r ** 4);
  assert.ok(shine(PAINT_ROUGH) < 0.15, `shine ${shine(PAINT_ROUGH).toFixed(2)}`); assert.ok(shine(0.24) > 1, 'the old gloss did');
});
