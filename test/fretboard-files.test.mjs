// The fretboard's files against the standalone Fretboard Designer's, byte for byte.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import * as E from '../src/fretboard/engine.js';
import { GADGET_B64 } from '../src/fretboard/gadget.js';
import { fingerprint, goldenCases } from './fretboard-cases.mjs';

const golden = JSON.parse(fs.readFileSync(new URL('./fixtures/fretboard-golden.json', import.meta.url), 'utf8'));

test('every file is the one the standalone Fretboard Designer writes, for every recorded fretboard', () => {
  assert.equal(golden.length, goldenCases(E).length);
  for (const { name, p, files } of golden) assert.deepEqual(fingerprint(E, p), files, name);
});

test('the Vectric gadget is a zip with its licence in it', () => {
  const b = Buffer.from(GADGET_B64, 'base64');
  assert.equal(b.subarray(0, 4).toString('hex'), '504b0304');
  assert.ok(b.includes('BlackChapel_Fretboard3D/Licence.txt') && b.includes('BlackChapel_Fretboard3D.lua'));
});
