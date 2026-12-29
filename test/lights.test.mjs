import test from 'node:test';
import assert from 'node:assert/strict';
import { brightness } from '../src/data/lights.js';

test('no face of the 3D picture is lit past full brightness, and none is left dark', () => {
  let most = 0, least = 9;
  for (let i = 0; i < 4000; i++) { const z = 1 - (2 * (i + 0.5)) / 4000, a = i * 2.39996, r = Math.sqrt(1 - z * z), v = brightness([r * Math.cos(a), r * Math.sin(a), z]); most = Math.max(most, v); least = Math.min(least, v); }
  assert.ok(most <= 1 && most > 0.85, `brightest ${most.toFixed(3)}`); assert.ok(least > 0.2, `darkest ${least.toFixed(3)}`);
  const front = brightness([0, 0, 1]), bevel = brightness([-0.5, 0, Math.sqrt(0.75)]);
  assert.ok(front > 0.7 && brightness([0, 0, -1]) > 0.6); assert.ok(front - bevel > 0.1, 'a bevel still reads against the flat');
});
