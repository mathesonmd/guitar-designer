import test from 'node:test';
import assert from 'node:assert/strict';
import { NECK_PRESETS, NECK_FIELDS } from '../src/data/necks.js';
import { BRIDGES } from '../src/data/bridges.js';
import { PART_TYPES } from '../src/data/controls.js';
import { SETUP_LABELS } from '../src/data/setup.js';
import * as how from '../src/data/howto.js';

test('every bridge, bridge setting, neck number and part has an instruction for its bubble', () => {
  for (const [k, b] of Object.entries(BRIDGES)) {
    assert.ok(how.BRIDGE_HOW[k], `bridge ${k}`);
    for (const q of Object.keys(b.params || {})) assert.ok(how.BRIDGE_PARAM_HOW[q], `${k}: ${q}`);
  }
  for (const k of Object.keys(NECK_PRESETS)) assert.ok(how.PRESET_HOW[k], `neck ${k}`);
  for (const [k] of NECK_FIELDS) if (k !== 'frets') assert.ok(how.NECK_HOW[k], `neck number ${k}`);
  for (const k of Object.keys(SETUP_LABELS)) assert.ok(how.SETUP_HOW[k], `setup ${k}`);
  for (const [k, t] of Object.entries(PART_TYPES)) for (const w of ['dia', 'box', 'depth', 'hole', 'slot', 'bush', 'knob']) assert.ok(how.partHow(w, t.kind), `${k}: ${w}`);
});

test('the instructions are short and never say where a number came from', () => {
  const texts = [], walk = (v) => { if (typeof v === 'string') texts.push(v); else if (v && typeof v === 'object') Object.values(v).forEach(walk); };
  Object.values(how).forEach(walk);
  assert.ok(texts.length > 80);
  for (const t of texts) {
    assert.ok(t.length <= 330 && /[.]$/.test(t), t);
    assert.ok(!/source|starting (value|size)|published|Warmoth|StewMac|Fralin|Hipshot|Black Chapel/i.test(t), t);
  }
});
