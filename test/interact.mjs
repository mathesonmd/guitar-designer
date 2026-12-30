// Drives the built page the way a person would, in headless Chromium, and checks what the design
// document, the screen and the downloaded files end up as. Usage: node test/interact.mjs [outdir]
import fs from 'node:fs';
import path from 'node:path';
import { open, out, fetched } from './browser.mjs';
import * as E from '../src/fretboard/engine.js';
import { WRITERS } from './fretboard-cases.mjs';
import { STARTERS, neckHalfAt, defaultDesign } from '../src/model/design.js';
import { throughSpots } from '../src/model/laying.js';
import { flattenNodes, nodesToSvgPath } from '../src/core/path.js';
import { distToPoly } from '../src/core/poly.js';
import { camera, drawn, photo } from './sheet-photo.mjs';
import { guitarPage, SHOT } from './guitar-photo.mjs';

fs.mkdirSync(out, { recursive: true });
const dl = path.join(out, 'downloads');
fs.rmSync(dl, { recursive: true, force: true });
fs.mkdirSync(dl, { recursive: true });

const results = [];
let page, browser, errors;
const assert = (cond, msg) => { if (!cond) throw new Error(msg); };
const near = (a, b, tol, msg) => assert(Math.abs(a - b) <= tol, `${msg || 'value'}: expected ${b} ± ${tol}, got ${a}`);
// ONLY="some words" runs just the steps whose names hold those words, for working on one of them (most stand on
// their own; some need the ones before them). A run that counts is always the whole file.
const only = process.env.ONLY ? new RegExp(process.env.ONLY) : null;
async function step(name, fn) {
  if (only && !only.test(name)) return;
  const before = errors.length;
  try {
    const note = await fn();
    const fresh = errors.slice(before);
    if (fresh.length) throw new Error('console: ' + fresh.join(' | '));
    results.push({ name, ok: true, note: note || '' });
  } catch (e) {
    results.push({ name, ok: false, note: String(e && e.message ? e.message : e).split('\n')[0] });
    try { await page.screenshot({ path: path.join(out, 'fail-' + results.length + '.png') }); } catch (x) { /* ignore */ }
    // a dialog left open by the failure would fail every step after it
    for (let i = 0; i < 2; i++) await page.keyboard.press('Escape');
  }
}
const settle = (ms = 900) => page.waitForTimeout(ms);
// (the wait runs in the page, so that on a busy machine it starts only once the change itself has been worked out)
const state = async () => { await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(() => setTimeout(r, 800))))); return page.evaluate(() => JSON.parse(localStorage.getItem('bcs.gd.design'))); };
const view = () => page.evaluate(() => {
  const svg = document.querySelector('.stage svg.draw');
  const m = svg.querySelector('g').getAttribute('transform').match(/translate\(([-\d.e]+) ([-\d.e]+)\) scale\(([-\d.e]+)/);
  const r = svg.getBoundingClientRect();
  return { tx: +m[1], ty: +m[2], s: Math.abs(+m[3]), way: Math.sign(+m[3]), /* -1 when the drawing shows the back */ left: r.left, top: r.top, w: r.width, h: r.height };
});
const toScreen = async (x, y) => { const v = await view(); return { x: v.left + v.tx + x * v.s * v.way, y: v.top + v.ty - y * v.s, s: v.s }; };
const dragWorld = async (from, to, opts = {}) => {
  const a = await toScreen(from.x, from.y), b = await toScreen(to.x, to.y);
  await page.mouse.move(a.x, a.y);
  if (opts.alt) await page.keyboard.down('Alt');
  await page.mouse.down();
  for (let i = 1; i <= 6; i++) await page.mouse.move(a.x + ((b.x - a.x) * i) / 6, a.y + ((b.y - a.y) * i) / 6);
  await page.mouse.up();
  if (opts.alt) await page.keyboard.up('Alt');
};
// opens the stage that holds a group of settings and unfolds every group in it
const openSec = async (id) => {
  await page.click(`.stages [data-stage="${{ curves: 'shape' }[id] || id}"]`);
  await page.waitForTimeout(150); // (a group with a photo in it opens by itself, a moment after its stage does)
  const folded = page.locator('.panel .gh h3 button[aria-expanded="false"]');
  while (await folded.count()) await folded.first().click();
};
// everything a panel says, the explanations in its information bubbles included
const says = (id) => page.locator(`section[data-sec="${id}"]`).evaluate((el) => el.textContent);
// picks something from a group's Add menu
const addFrom = async (group, what) => { await page.click(`[data-grp="${group}"] .gh .menuwrap > button`); await page.click(`[data-grp="${group}"] .menu ${what}`); };
const openCnc = async () => { await openSec('routing'); await page.click('[data-k="open-cnc"]'); await page.evaluate(() => document.querySelectorAll('.dialog details').forEach((d) => { d.open = true; })); };
const tab = (label) => page.click(`.top .seg[aria-label="View"] button:has-text("${label}")`);
const toastText = async () => { try { return await page.locator('.toast').first().innerText({ timeout: 2500 }); } catch (e) { return ''; } };
// waits for a message matching the pattern; returns the last message seen either way
const waitToast = async (re) => {
  let last = '';
  for (let i = 0; i < 30; i++) {
    last = await page.evaluate(() => { const t = document.querySelector('.toast'); return t ? t.innerText : ''; });
    if (re.test(last)) return last;
    await page.waitForTimeout(100);
  }
  throw new Error(`message not shown: wanted ${re}, last saw "${last}"`);
};
const setField = async (selector, text) => { const f = page.locator(selector); await f.click(); await f.fill(text); await f.press('Enter'); };
const saveDownload = async (trigger, timeout = 20000) => {
  const [d] = await Promise.all([page.waitForEvent('download', { timeout }), trigger()]);
  const p = path.join(dl, d.suggestedFilename());
  await d.saveAs(p);
  return p;
};
const findings = () => page.evaluate(() => [...document.querySelectorAll('.rail .find')].map((f) => ({ level: f.className.replace('find ', ''), title: f.querySelector('.ti').innerText })));

({ page, browser, errors } = await open());
page.setDefaultTimeout(8000);
await page.click('[data-k="fit-status"]'); // the list of build checks, open for the whole run
page.on('console', (m) => { if (m.type() === 'warning' && /React|Warning/.test(m.text())) errors.push('warning: ' + m.text()); });

/* ------------------------------------------------------------------ outline editing */
await step('page loads with the default design and no problems to fix', async () => {
  const d = await state();
  assert(d && d.schema === 'blackchapel.guitar/v1', 'design saved to browser storage');
  const f = await findings();
  assert(f.length > 8, 'checks listed');
  assert(f.filter((x) => x.level === 'warn').length === 0, 'no warnings on the starting design: ' + f.filter((x) => x.level === 'warn').map((x) => x.title).join('; '));
  return `${f.length} checks, 0 to fix`;
});

await step('clicking the outline shows its points; dragging a point reshapes it; undo and redo work', async () => {
  const d0 = await state();
  const n7 = d0.outline.nodes[7];
  const p = await toScreen(n7.x, n7.y);
  await page.mouse.click(p.x, p.y);
  const count = await page.locator('.stage [data-k="node"]').count();
  assert(count === d0.outline.nodes.length, `expected ${d0.outline.nodes.length} points on screen, saw ${count}`);
  await dragWorld(n7, { x: n7.x + 12, y: n7.y - 20 });
  const d1 = await state();
  near(d1.outline.nodes[7].x, n7.x + 12, 0.8, 'dragged x'); near(d1.outline.nodes[7].y, n7.y - 20, 0.8, 'dragged y');
  await page.click('button[aria-label="Undo"]');
  const d2 = await state();
  near(d2.outline.nodes[7].y, n7.y, 1e-6, 'undo restores');
  await page.click('button[aria-label="Redo"]');
  const d3 = await state();
  near(d3.outline.nodes[7].y, n7.y - 20, 0.8, 'redo reapplies');
  await page.click('button[aria-label="Undo"]');
  return `point moved ${(d1.outline.nodes[7].y - n7.y).toFixed(1)} mm and back`;
});

await step('a corner of the body dragged near the neck pocket snaps onto the fretboard\u2019s edge; dragged well away it stays put', async () => {
  const d0 = await state(), nk = d0.neck, c = d0.outline.nodes[0];
  const half = (y) => (nk.nutWidth + ((nk.heelWidth - nk.nutWidth) * (nk.scale - y)) / nk.nutToHeel) / 2;
  near(c.x, -half(c.y), 1e-6, 'the starting corner is on the pocket edge');
  const p = await toScreen(d0.outline.nodes[7].x, d0.outline.nodes[7].y);
  await page.mouse.click(p.x, p.y); // select the outline so its points show
  await dragWorld(c, { x: c.x - 1.6, y: c.y + 7 });
  const d1 = await state(), c1 = d1.outline.nodes[0];
  near(c1.y, c.y + 7, 0.8, 'the corner went up with the pointer');
  near(c1.x, -half(c1.y), 1e-6, 'and sat on the pocket edge at that height');
  assert(Math.abs(c1.x - (c.x - 1.6)) > 0.5, 'it did not stay where the pointer left it');
  await dragWorld(c1, { x: c1.x - 12, y: c1.y }, { alt: true }); // (Alt: no lining up with another point on the way)
  const d2 = await state();
  near(d2.outline.nodes[0].x, c1.x - 12, 0.8, 'well away from the pocket it is left where it was put');
  const warned = await page.evaluate(() => document.body.innerText.includes('corner at the neck pocket'));
  await page.click('button[aria-label="Undo"]'); await page.click('button[aria-label="Undo"]');
  near((await state()).outline.nodes[0].x, c.x, 1e-6, 'undo twice restores the corner');
  return `snapped to ${c1.x.toFixed(2)} at y ${c1.y.toFixed(1)}; 12 mm away it stays${warned ? ' (and the build check names it)' : ''}`;
});

await step('double-click adds a point without changing the shape; Delete removes it; Smooth and Corner switch', async () => {
  const d0 = await state();
  const area0 = await page.evaluate(() => document.querySelector('section[data-sec="shape"] .facts').innerText);
  const a = d0.outline.nodes[7], b = d0.outline.nodes[8];
  // a point part-way along the curve between nodes 7 and 8
  const bez = (t) => { const p0 = a, p1 = { x: a.x + a.ox, y: a.y + a.oy }, p2 = { x: b.x + b.ix, y: b.y + b.iy }, p3 = b, u = 1 - t; return { x: u * u * u * p0.x + 3 * u * u * t * p1.x + 3 * u * t * t * p2.x + t * t * t * p3.x, y: u * u * u * p0.y + 3 * u * u * t * p1.y + 3 * u * t * t * p2.y + t * t * t * p3.y }; };
  const m = bez(0.5), s = await toScreen(m.x, m.y);
  await page.mouse.click(s.x, s.y); // make sure the outline is selected
  await page.mouse.dblclick(s.x, s.y);
  const d1 = await state();
  assert(d1.outline.nodes.length === d0.outline.nodes.length + 1, 'one point added');
  near(d1.outline.nodes[8].x, m.x, 1.2, 'new point x'); near(d1.outline.nodes[8].y, m.y, 1.2, 'new point y');
  const area1 = await page.evaluate(() => document.querySelector('section[data-sec="shape"] .facts').innerText);
  assert(area0 === area1, 'body size unchanged by adding a point');
  assert(await page.locator('.float .seg button.on').innerText() === 'Smooth', 'new point is smooth');
  await page.click('.float .seg button:has-text("Corner")');
  assert((await state()).outline.nodes[8].k === 'c', 'made a corner');
  await page.click('.float .seg button:has-text("Smooth")');
  assert((await state()).outline.nodes[8].k === 's', 'made smooth again');
  await page.locator('.stage svg.draw').focus();
  await page.keyboard.press('Delete');
  const d2 = await state();
  assert(d2.outline.nodes.length === d0.outline.nodes.length, 'point removed with Delete');
  for (let i = 0; i < 4; i++) await page.click('button[aria-label="Undo"]');
  const d3 = await state();
  assert(JSON.stringify(d3.outline) === JSON.stringify(d0.outline), 'four undos return to the starting outline');
});

await step('dragging a curve handle bends the outline and keeps a smooth point smooth', async () => {
  const d0 = await state();
  const n = d0.outline.nodes[7];
  const p = await toScreen(n.x, n.y);
  await page.mouse.click(p.x, p.y); // select outline
  await page.mouse.click(p.x, p.y); // select the point
  assert(await page.locator('.stage [data-k="hout"]').count() === 1, 'handle shown');
  await dragWorld({ x: n.x + n.ox, y: n.y + n.oy }, { x: n.x + n.ox + 10, y: n.y + n.oy + 15 });
  const m = (await state()).outline.nodes[7];
  near(m.ox, n.ox + 10, 1, 'handle x'); near(m.oy, n.oy + 15, 1, 'handle y');
  const cross = m.ox * m.iy - m.oy * m.ix, dot = m.ox * m.ix + m.oy * m.iy;
  assert(Math.abs(cross) < 1e-6 * Math.hypot(m.ox, m.oy) * Math.hypot(m.ix, m.iy) + 1e-6 && dot < 0, 'opposite handle stays in line');
  await page.click('button[aria-label="Undo"]');
});

await step('arrow keys nudge the selected point by 0.5 mm, 5 mm with Shift', async () => {
  const d0 = await state();
  const n = d0.outline.nodes[4];
  const p = await toScreen(n.x, n.y);
  await page.mouse.click(p.x, p.y); await page.mouse.click(p.x, p.y);
  await page.keyboard.press('ArrowLeft');
  await page.keyboard.press('Shift+ArrowUp');
  const m = (await state()).outline.nodes[4];
  near(m.x, n.x - 0.5, 1e-6, 'nudge x'); near(m.y, n.y + 5, 1e-6, 'nudge y');
  await page.click('button[aria-label="Undo"]'); await page.click('button[aria-label="Undo"]');
  near((await state()).outline.nodes[4].x, n.x, 1e-6, 'undone');
});

await step('"Mirror left and right" keeps the bass half and mirrors it; turning it off gives back a full outline', async () => {
  const d0 = await state();
  await page.check('#sym');
  const d1 = await state();
  assert(d1.outline.symmetric === true, 'symmetric on');
  assert(d1.outline.nodes[0].x === 0 && d1.outline.nodes[d1.outline.nodes.length - 1].x === 0, 'ends on the centerline');
  assert(d1.outline.nodes.slice(1, -1).every((n) => n.x < 0), 'stored half is the bass side');
  const size = await page.evaluate(() => document.querySelector('section[data-sec="shape"] .facts').innerText);
  await page.uncheck('#sym');
  const d2 = await state();
  assert(d2.outline.symmetric === false && d2.outline.nodes.length === 2 * d1.outline.nodes.length - 2, 'full outline restored with mirrored points');
  await page.click('button[aria-label="Undo"]'); await page.click('button[aria-label="Undo"]');
  assert(JSON.stringify((await state()).outline) === JSON.stringify(d0.outline), 'undo returns the original');
  return 'mirrored body ' + size.replace(/\s+[−+-]$/, '');
});

/* ------------------------------------------------------------------ starting shapes and references */
await step('each starting shape loads, keeps the pocket on the body and can be undone', async () => {
  const d0 = await state();
  const seen = [];
  for (const label of ['T-style', 'Offset (J-style)', 'Symmetric blank', 'Double-cut']) {
    await page.click('section[data-sec="shape"] button:has-text("Choose a starting shape")');
    await page.waitForSelector('.dialog');
    assert(await page.locator('.dialog .starter').count() === 4, 'four starting shapes offered');
    await page.click(`.dialog .starter:has(b:text-is("${label}"))`);
    await page.waitForSelector('.dialog', { state: 'detached' });
    const d = await state();
    const f = await findings();
    assert(!f.some((x) => /neck pocket is not on the body|neck screw lands off|bridge lands off/i.test(x.title)), `${label}: ` + f.filter((x) => x.level === 'warn').map((x) => x.title).join('; '));
    seen.push(`${label} ${d.outline.nodes.length} pts, ${f.filter((x) => x.level === 'warn').length} to fix`);
  }
  for (let i = 0; i < 4; i++) await page.click('button[aria-label="Undo"]');
  assert(JSON.stringify((await state()).outline) === JSON.stringify(d0.outline), 'back to the first outline');
  return seen.join(' · ');
});

await step('Escape closes a dialog', async () => {
  await page.click('section[data-sec="shape"] button:has-text("Choose a starting shape")');
  await page.waitForSelector('.dialog');
  await page.keyboard.press('Escape');
  await page.waitForSelector('.dialog', { state: 'detached' });
});

await step('a built-in reference outline can be shown, faded, traced into an editable outline and removed', async () => {
  const d0 = await state();
  await addFrom('shape-ref', 'button:has-text("T-style")');
  await page.waitForSelector('section[data-sec="shape"] .card');
  assert(await page.locator('.stage path[stroke-dasharray="5 4"]').count() === 1, 'ghost drawn');
  await addFrom('shape-ref', 'button:has-text("T-style")');
  await waitToast(/already on the drawing/);
  await page.click('section[data-sec="shape"] .card button:has-text("Use as my outline")');
  const d1 = await state();
  assert(d1.outline.nodes.length >= 20 && d1.outline.nodes.length <= 45, `traced into ${d1.outline.nodes.length} points`);
  await waitToast(/editable points/);
  await page.click('button[aria-label="Undo"]');
  assert(JSON.stringify((await state()).outline) === JSON.stringify(d0.outline), 'undo restores my outline');
  await page.click('section[data-sec="shape"] .card button[aria-label^="Remove"]');
  assert((await state()).ghosts.length === 0, 'reference removed');
  return `traced to ${d1.outline.nodes.length} points`;
});

await step('an SVG and a DXF file can be added as true-size references', async () => {
  const svg = '<svg xmlns="http://www.w3.org/2000/svg" width="200mm" height="100mm" viewBox="0 0 200 100"><rect x="10" y="10" width="180" height="80" rx="20"/></svg>';
  await page.setInputFiles('section[data-sec="shape"] input[type=file]', { name: 'my-shape.svg', mimeType: 'image/svg+xml', buffer: Buffer.from(svg) });
  await waitToast(/Added my-shape: 7\.087 in × 3\.150 in/);
  const dxf = ['0', 'SECTION', '2', 'HEADER', '9', '$INSUNITS', '70', '4', '0', 'ENDSEC', '0', 'SECTION', '2', 'ENTITIES',
    '0', 'LWPOLYLINE', '8', '0', '90', '4', '70', '1', '10', '0', '20', '0', '10', '300', '20', '0', '10', '300', '20', '400', '10', '0', '20', '400',
    '0', 'CIRCLE', '8', '0', '10', '150', '20', '200', '40', '25', '0', 'ENDSEC', '0', 'EOF'].join('\r\n');
  await page.setInputFiles('section[data-sec="shape"] input[type=file]', { name: 'plate.dxf', mimeType: 'application/dxf', buffer: Buffer.from(dxf) });
  await waitToast(/Added plate: 11\.811 in × 15\.748 in/);
  const d = await state();
  assert(d.ghosts.length === 2 && d.ghosts[1].polys.length === 2, 'both shapes of the DXF kept');
  assert(await page.locator('.stage path[stroke-dasharray="5 4"]').count() === 3, 'three reference paths drawn');
  await page.setInputFiles('section[data-sec="shape"] input[type=file]', { name: 'notes.svg', mimeType: 'image/svg+xml', buffer: Buffer.from('this is not an svg') });
  await waitToast(/could not be read|No outlines/);
  for (let i = 0; i < 2; i++) await page.locator('section[data-sec="shape"] .card button[aria-label^="Remove"]').first().click();
  assert((await state()).ghosts.length === 0, 'references removed');
});

await step('a photo can be added as a reference and sized to real dimensions', async () => {
  // a 4 x 2 pixel PNG
  const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAQAAAACCAYAAAB/qH1jAAAAEklEQVR4nGP8z8Dwn4EBCTAyAAAUAwEBgB0pYQAAAABJRU5ErkJggg==', 'base64');
  await page.setInputFiles('section[data-sec="shape"] input[type=file]', { name: 'sketch.png', mimeType: 'image/png', buffer: png });
  await page.click('[data-k="ph-byhand"]'); await waitToast(/Photo added/);
  let d = await state();
  assert(d.ghosts.length === 1 && d.ghosts[0].image.startsWith('data:image/jpeg') && Math.abs(d.ghosts[0].aspect - 0.5) < 1e-9, 'photo stored with its proportions');
  assert(await page.locator('.stage image').count() === 1, 'photo drawn');
  const id = d.ghosts[0].id;
  await setField(`#gw-${id}`, '10');
  d = await state();
  near(d.ghosts[0].w, 254, 1e-6, 'width set to 10 in');
  const box = await page.locator('.stage image').evaluate((el) => ({ w: +el.getAttribute('width'), h: +el.getAttribute('height') }));
  // "The photo should have fade controls": a long file name must not push them off the panel, and one drag is one step to undo
  const fadeAt = () => page.locator('.stage g[opacity]:has(> image), .stage g[opacity]:has(image)').first().evaluate((e) => +e.getAttribute('opacity'));
  await page.evaluate(() => { document.querySelector('section[data-sec="shape"] .card .head .t').textContent = '010d7a62-b0e0-41e0-9d61-28141f8ce386-a-very-long-file-name'; });
  const inside = await page.evaluate(() => { const c = document.querySelector('section[data-sec="shape"] .card'), r = c.getBoundingClientRect(); return [...c.querySelectorAll('.head .x, [data-k="fade"]')].map((e) => e.getBoundingClientRect()).every((q) => q.width > 10 && q.right <= r.right && q.left >= r.left); });
  assert(inside, 'the fade slider and the remove button stay on the panel');
  const slide = async (loc, to) => { const b = await loc.boundingBox(), n = +(await loc.inputValue()); await page.mouse.move(b.x + 8 + (b.width - 16) * (n / 95), b.y + b.height / 2); await page.mouse.down(); await page.mouse.move(b.x + b.width * 0.5, b.y + b.height / 2, { steps: 4 }); await page.mouse.move(b.x + 8 + (b.width - 16) * to, b.y + b.height / 2, { steps: 4 }); };
  const was = d.ghosts[0].opacity; await slide(page.locator(`#fade-${id}`), 0.9); assert(await fadeAt() < 0.25, 'the photo fades while the slider moves'); near((await state()).ghosts[0].opacity, was, 1e-9, 'kept only on letting go'); await page.mouse.up(); await settle(700);
  assert((await state()).ghosts[0].opacity < 0.25, 'kept'); await page.click('button[aria-label="Undo"]'); near((await state()).ghosts[0].opacity, was, 1e-9, 'one step to undo');
  await page.click('.top button:text-is("Show")'); await slide(page.locator('#show-fade'), 0); await page.mouse.up(); await settle(700); near((await state()).ghosts[0].opacity, 1, 1e-9, 'the Show menu has it too'); await page.screenshot({ path: path.join(out, 'fade.png') }); await page.keyboard.press('Escape'); await page.mouse.click(700, 8);
  near(box.w, 254, 1e-6, 'drawn width'); near(box.h, 127, 1e-6, 'drawn height keeps the proportions');
  await page.locator('section[data-sec="shape"] .card button[aria-label^="Remove"]').click();
  assert((await state()).ghosts.length === 0, 'photo removed');
});

// "tell the scale length of the guitar in the image, then place a guideline at nut, the 12th fret and the bridge and it will accurately scale it"
await step('a photo of a guitar comes to true size from its scale length, nut, 12th fret and bridge', async () => {
  const before = await state(), scale = 628.65, behind = (before.compensation.treble + before.compensation.bass) / 2;
  const cam = await page.context().browser().newPage({ viewport: { width: SHOT.w, height: SHOT.h } }); await cam.setContent(guitarPage({ scale, behind }));
  const file = path.join(out, 'guitar.jpg'); await cam.screenshot({ path: file, type: 'jpeg', quality: 92 });
  const where = await cam.evaluate(() => Object.fromEntries([...document.querySelectorAll('[data-at]')].map((e) => { const r = e.getBoundingClientRect(); return [e.dataset.at, { x: r.x, y: r.y }]; }))); await cam.close();
  await openSec('shape'); await page.setInputFiles('[data-k="guitar-photo"]', file); await page.waitForSelector('.photocheck.scaling');
  await setField('#ph-scale', before.units === 'in' ? '24.75' : '628.65');
  const on = (p) => page.evaluate(([x, y]) => { const q = new DOMPoint(x, y).matrixTransform(document.querySelector('.photocheck').getScreenCTM()); return { x: q.x, y: q.y }; }, [p.x, p.y]);
  const ring = (k) => page.locator(`[data-line="${k}"] circle`).last().evaluate((c) => ({ x: +c.getAttribute('cx'), y: +c.getAttribute('cy') }));
  const drag = async (k) => { const a = await on(await ring(k)), b = await on(where[k]); await page.mouse.move(a.x, a.y); await page.mouse.down(); await page.mouse.move((a.x + b.x) / 2, (a.y + b.y) / 2); await page.mouse.move(b.x, b.y); await page.mouse.up(); };
  if (where.nut.x > where.bridge.x) await page.click('[data-k="ph-swap"]');
  for (const k of ['nut', 'bridge', 'fret']) await drag(k);
  await page.screenshot({ path: path.join(out, 'photo-lines.png') });
  for (const [k, name] of [['nut', 'Nut'], ['bridge', 'Bridge'], ['fret', '12th fret']]) { await page.click(`.photobar button:text-is("${name}")`); await drag(k); if (k === 'nut') await page.screenshot({ path: path.join(out, 'photo-close.png') }); }
  const said = await page.locator('[data-k="ph-said"]').innerText(); assert(/camera was tilted a little/.test(said), said);
  // the wheel zooms, the arrow keys move a line by one pixel
  const r0 = await ring('nut'); await page.locator('[data-line="nut"]').focus(); await page.keyboard.press('ArrowRight'); near((await ring('nut')).x - r0.x, 1, 1e-6, 'arrow key'); await page.keyboard.press('ArrowLeft');
  await page.click('.photobar button:text-is("Whole photo")'); await page.click('[data-k="ph-use"]'); await waitToast(/behind the guitar at true size/);
  const d = await state(), gh = d.ghosts[d.ghosts.length - 1]; near(d.neck.scale, scale, 0.01, 'the design took the scale length'); near(gh.scaled, scale, 0.01, 'kept with the photo');
  assert(!/corner at the neck pocket/.test(await page.locator('.side, aside').allInnerTexts().then((t) => t.join(' '))), 'the body’s corners moved with the pocket');
  // two brass knobs of known place, found again in the picture on the drawing
  const knobs = await page.evaluate(async (g) => { const i = new Image(); i.src = g.image; await i.decode(); const c = document.createElement('canvas'); c.width = i.width; c.height = i.height; const x = c.getContext('2d'); x.drawImage(i, 0, 0); const D = x.getImageData(0, 0, c.width, c.height).data, per = c.width / g.w; return [[105, -55], [120, -95]].map(([X, Y]) => { let sx = 0, sy = 0, n = 0; for (let b = 0; b < c.height; b++) for (let a = 0; a < c.width; a++) { const k = (b * c.width + a) * 4, u = a / per - g.w / 2 + g.x, v = g.w * g.aspect / 2 - b / per + g.y; if (Math.hypot(u - X, v - Y) < 19 && D[k + 1] > 140) { sx += u; sy += v; n++; } } return n > 200 ? Math.hypot(sx / n - X, sy / n - Y) : 99; }); }, gh);
  assert(Math.max(...knobs) < 2.5, `knobs land ${knobs.map((v) => v.toFixed(2)).join(' and ')} mm from their places`);
  await settle(400); await page.screenshot({ path: path.join(out, 'photo-behind.png') });
  // opened again, the lines are where they were left
  await page.click('[data-k="rescale"]'); await page.waitForSelector('.photocheck.scaling'); assert(/where it belongs/.test(await page.locator('[data-k="ph-said"]').innerText()), 'reopened'); await page.click('.dialog header .btn');
  for (let i = 0; i < 6 && JSON.stringify(await state()) !== JSON.stringify(before); i++) await page.click('button[aria-label="Undo"]');
  assert(JSON.stringify(await state()) === JSON.stringify(before), 'undo walks all of it back');
  return `knobs within ${Math.max(...knobs).toFixed(2)} mm`;
});

/* ------------------------------------------------------------------ units and fields */
await step('units switch converts every field; fractions and unit suffixes are accepted', async () => {
  await openSec('neck');
  assert(await page.inputValue('#nk-scale') === '25.500', 'scale shows 25.500 in');
  await page.click('.top .seg[aria-label="Units"] button:has-text("mm")');
  assert(await page.inputValue('#nk-scale') === '647.70', 'scale shows 647.70 mm, got ' + await page.inputValue('#nk-scale'));
  await page.click('.top .seg[aria-label="Units"] button:has-text("in")');
  await setField('#nk-heelWidth', '2-1/4');
  let d = await state();
  near(d.neck.heelWidth, 57.15, 1e-6, '2-1/4 in'); assert(d.neck.preset === 'custom', 'changing a standard number marks the neck custom');
  await setField('#nk-heelWidth', '56mm');
  d = await state(); near(d.neck.heelWidth, 56, 1e-6, '56mm typed in inch mode');
  await setField('#nk-heelWidth', 'abc');
  d = await state(); near(d.neck.heelWidth, 56, 1e-6, 'nonsense is ignored');
  await setField('#nk-heelWidth', '2-3/16');
  d = await state(); near(d.neck.heelWidth, 55.5625, 1e-6, 'back to 2-3/16');
  const f = await findings();
  assert(f.some((x) => /Measure before you cut: nut to end of heel/.test(x.title)), 'unconfirmed numbers are still listed after an edit');
  await page.selectOption('#neck-preset', 'fender22');
});

await step('choosing a squared-heel neck warns that the pocket corners will not match', async () => {
  await openSec('neck');
  await page.selectOption('#neck-preset', 'tele21');
  await settle(700);
  const f = await findings();
  assert(f.some((x) => x.level === 'warn' && /corners will be rounder than the heel/.test(x.title)), 'warning shown: ' + f.map((x) => x.title).join('; '));
  assert(!f.some((x) => /heel corner radius/.test(x.title)), 'published squared heel is not on the measure list');
  await page.selectOption('#neck-preset', 'fender22');
  await settle(700);
  assert(!(await findings()).some((x) => x.level === 'warn'), 'clean again');
});

await step('confirming a measurement removes it from the list and from the template CHECK notes', async () => {
  await openSec('neck');
  const before = (await findings()).filter((x) => /Measure before you cut/.test(x.title)).length;
  assert(before === 6, 'six numbers to confirm (nut width is one: it sets the pocket\u2019s taper; the bridge\u2019s height range is another), saw ' + before);
  await page.locator('.rail .find:has-text("nut to end of heel") input[type=checkbox]').click();
  await settle(700);
  const d = await state();
  near(d.verified.nutToHeel, 466.98, 1e-6, 'stored the confirmed value');
  assert((await findings()).filter((x) => /Measure before you cut/.test(x.title)).length === 5, 'five left');
  await setField('#nk-nutToHeel', '18.4');
  await setField('#nk-nutToHeel', '18.385');
  await page.click('button[aria-label="Undo"]'); await page.click('button[aria-label="Undo"]'); await page.click('button[aria-label="Undo"]');
  await settle(700);
  assert((await findings()).filter((x) => /Measure before you cut/.test(x.title)).length === 6, 'undo brings the item back');
  assert((await state()).neck.preset === 'fender22', 'neck is the standard again');
});

/* ------------------------------------------------------------------ parts */
await step('pickups can be added, dragged along the strings, slanted and removed', async () => {
  await openSec('pickups');
  const d0 = await state();
  await addFrom('pickups-list', 'button:has-text("P-90")');
  let d = await state();
  assert(d.pickups.length === 4 && d.pickups[3].type === 'p90', 'P-90 added');
  const id = d.pickups[3].id, y0 = d.pickups[3].y;
  const f = await findings();
  assert(f.some((x) => /Strings span .* over the P-90 soapbar/.test(x.title)), 'string spread over the pole pieces is reported');
  await dragWorld({ x: 0, y: y0 + 2 }, { x: 25, y: y0 - 28 });
  d = await state();
  let p = d.pickups.find((q) => q.id === id);
  near(p.y, y0 - 30, 1, 'moved along the strings'); near(p.x, 0, 1e-9, 'stays on the centerline without Alt');
  await page.locator(`#pu-y-${id}`).click(); await page.locator(`#pu-y-${id}`).fill('5'); await page.keyboard.press('Enter');
  d = await state(); p = d.pickups.find((q) => q.id === id);
  near(p.y, 127, 1e-6, 'typed position');
  await page.locator('section[data-sec="pickups"] .card.sel .row:has-text("Slant") input').click();
  await page.keyboard.press('ArrowUp'); await page.keyboard.press('ArrowUp');
  d = await state(); p = d.pickups.find((q) => q.id === id);
  near(p.angle * 180 / Math.PI, 2, 1e-6, 'slant from the arrow keys');
  await page.click('section[data-sec="pickups"] .card.sel button[aria-label^="Remove"]');
  d = await state();
  assert(d.pickups.length === 3, 'removed');
  assert(JSON.stringify(d.pickups) === JSON.stringify(d0.pickups), 'the other pickups were not touched');
});

await step('moving a control off its cavity is flagged, and the flag clears when it goes back', async () => {
  const d0 = await state();
  const c = d0.controls[2];
  await dragWorld(c, { x: c.x - 70, y: c.y });
  await settle(700);
  let f = await findings();
  assert(f.some((x) => x.level === 'warn' && /Pot has no cavity behind it/.test(x.title)), 'warning: ' + f.filter((x) => x.level === 'warn').map((x) => x.title).join('; '));
  assert(await page.locator('.stage circle[r="9"]').count() >= 1, 'problem marker on the drawing');
  await page.click('button[aria-label="Undo"]');
  await settle(700);
  f = await findings();
  assert(!f.some((x) => x.level === 'warn'), 'clear after undo');
});

await step('bridge choices change the hole pattern and the notes', async () => {
  await openSec('bridge');
  await page.selectOption('#bridge-type', 'tom');
  await settle(700);
  let d = await state();
  assert(d.bridge.type === 'tom' && d.bridge.params.tailDistance === 39.5, 'tune-o-matic chosen');
  let f = await findings();
  assert(f.some((x) => /The bridge is near its lowest setting/.test(x.title)), 'the tune-o-matic is near the bottom of its range on this neck: ' + f.map((x) => x.title).join('; '));
  await page.selectOption('#bridge-type', 'tStyle');
  await settle(500);
  await page.selectOption('#bridge-type', 'none');
  await settle(500);
  await page.selectOption('#bridge-type', 'hipshot');
  await settle(700);
  f = await findings();
  assert(f.some((x) => /Saddle travel covers your compensation/.test(x.title)), 'saddle travel check');
  await setField('#br-frontAhead', '0.1');
  await settle(700);
  f = await findings();
  assert(f.some((x) => x.level === 'warn' && /Saddles cannot reach/.test(x.title)), 'moving the bridge too far back is caught');
  await setField('#br-frontAhead', '0.304');
  await settle(700);
  assert(!(await findings()).some((x) => x.level === 'warn'), 'clean');
});

/* ------------------------------------------------------------------ routing setup */
await step('guide-bushing mode shows the offset; a bushing smaller than the bit is refused', async () => {
  await openSec('routing');
  await page.click('section[data-sec="routing"] .seg[aria-label="Cavities and neck pocket"] button:has-text("Guide bushing")');
  let note = await says('routing');
  assert(/Template edge sits 0\.188 in outside each cavity/.test(note), 'offset note: (5/8 - 1/4)/2 = 0.1875');
  await setField('#bush-cavity', '3/16');
  await settle(700);
  note = await says('routing');
  assert(/bushing must be larger than the bit/i.test(note), 'panel says so');
  assert((await findings()).some((x) => x.level === 'warn' && /guide bushing must be larger/.test(x.title)), 'check says so');
  await setField('#bush-cavity', '5/8');
  await page.click('section[data-sec="routing"] .seg[aria-label="Cavities and neck pocket"] button:has-text("Bearing-guided bit")');
  await settle(600);
});

await step('two dowel holes are on the drawing from the start, can be dragged, kept or handed back, and are flagged on a part', async () => {
  await tab('Drawing');
  assert((await state()).tooling.regHoles === null, 'the app chooses the spots');
  const spots = () => page.locator('.stage [data-k="reg"] circle').evaluateAll((l) => l.map((c) => ({ x: +c.getAttribute('cx'), y: +c.getAttribute('cy') })));
  const first = await spots();
  assert(first.length === 2, 'two crosshairs');
  assert(!(await findings()).some((x) => /Dowel/.test(x.title)), 'starting spots are clear');
  await dragWorld(first[0], { x: 0, y: 40 });
  await settle(700);
  const d = await state(); near(d.tooling.regHoles[0].y, 40, 0.6, 'dragged'); near(d.tooling.regHoles[1].y, first[1].y, 1e-6, 'the other stayed');
  assert((await findings()).some((x) => x.level === 'warn' && /Dowel hole 1 sits in the humbucker/.test(x.title)), 'a dowel in a cavity is flagged');
  await openSec('routing'); await tab('Drawing'); await openSec('routing');
  await page.click('button:has-text("Let the app choose the spots")'); assert((await state()).tooling.regHoles === null, 'handed back');
  await page.click('button:has-text("Keep these spots")'); assert(JSON.stringify((await state()).tooling.regHoles) === JSON.stringify(first), 'kept');
  await page.click('button[aria-label="Undo"]'); await page.click('button[aria-label="Undo"]'); await page.click('button[aria-label="Undo"]');
  await settle(600); assert((await state()).tooling.regHoles === null, 'undone');
  return 'dowels at y = ' + first.map((p) => p.y).join(' and ') + ' mm';
});

await step('dowels can go on tabs outside the body: drawn, slid along the edge, on every template in the pack, and put back', async () => {
  await openSec('routing'); await page.click('.seg[aria-label="Where the dowels go"] button:has-text("On tabs outside it")');
  await tab('Drawing');
  const spots = () => page.locator('.stage [data-k="reg"] circle').evaluateAll((l) => l.map((c) => ({ x: +c.getAttribute('cx'), y: +c.getAttribute('cy') })));
  const first = await spots(); near(first[0].x, 0, 1e-6, 'one on the centerline'); assert(await page.locator('.stage [data-k="tabs"]').count() === 1, 'the tabs are drawn');
  assert(!(await findings()).some((x) => /Dowel/.test(x.title)), 'both are clear');
  await page.screenshot({ path: path.join(out, 'dowel-tabs.png') });
  await dragWorld(first[1], { x: first[1].x - 25, y: first[1].y - 25 }); await settle(700);
  const moved = await spots(); assert(moved[1].y < first[1].y - 8 && Math.abs(moved[1].x - first[1].x) < 20, `it settles beside the edge: ${JSON.stringify(moved[1])}`);
  assert(!(await findings()).some((x) => /Dowel/.test(x.title)), 'still clear');
  await tab('Templates'); await settle(1500); await page.screenshot({ path: path.join(out, 'templates-tabs.png') });
  const [d] = await Promise.all([page.waitForEvent('download', { timeout: 40000 }), page.click('.tbar button:has-text("Save template pack")')]);
  await d.saveAs(path.join(dl, d.suggestedFilename().replace('.zip', '-tabs.zip')));
  await openSec('routing'); await page.click('.seg[aria-label="Where the dowels go"] button:has-text("In the body")');
  const t = (await state()).tooling; assert(t.dowelPlace === 'body' && t.regHoles === null, 'put back');
});

/* ------------------------------------------------------------------ body and 3D */
await step('body thickness, bevels and wood change the weight; the 3D view draws', async () => {
  await openSec('body');
  const w0 = await page.locator('section[data-sec="body"] .note:has-text("Estimated body weight")').innerText();
  await page.locator('section[data-sec="body"] label.check:has-text("Arm bevel") input').check();
  await page.locator('section[data-sec="body"] label.check:has-text("Belly cut") input').check();
  await settle(900);
  const w1 = await page.locator('section[data-sec="body"] .note:has-text("Estimated body weight")').innerText();
  assert(w0 !== w1, 'weight changed with bevels');
  assert(await page.locator('.stage [data-k="bevel"]').count() === 3, 'three squares for the belly cut, on the back'); await page.click('.facepick button:text-is("Front")'); await settle(200);
  assert(await page.locator('.stage [data-k="bevel"]').count() === 2, 'two for the arm bevel, on the front');
  await openSec('shape');
  await page.selectOption('#b-wood', 'mahogany');
  await settle(900);
  const w2 = await page.locator('section[data-sec="shape"] .note:has-text("Estimated body weight")').innerText();
  const lb = (s) => parseFloat(s.match(/([\d.]+) lb/)[1]);
  near(lb(w2) / lb(w1), 590 / 450, 0.01, 'weight scales with density');
  await tab("3D"); await settle(1500);
  const px = await page.evaluate(() => { const c = document.querySelector('.stage canvas'); const g = c.getContext('webgl2') || c.getContext('webgl'); return !!g && c.width > 100; });
  assert(px, '3D canvas has a WebGL context');
  await page.click('.viewopts button:has-text("Back")'); await settle(500);
  await page.screenshot({ path: path.join(out, '3d-back.png') });
  await page.click('.viewopts button:has-text("Edge")'); await settle(500);
  await page.screenshot({ path: path.join(out, '3d-edge.png') });
  await page.click('.viewopts button:has-text("Angle")'); await settle(500);
  await page.screenshot({ path: path.join(out, '3d-angle.png') });
  await page.locator('.viewopts label.check input').uncheck(); await settle(500);
  await page.screenshot({ path: path.join(out, '3d-body-only.png') });
  await page.locator('.viewopts label.check input').check();
  await tab('Drawing'); await settle(500);
  await page.screenshot({ path: path.join(out, 'design-bevels-pins.png') });
  return `${w0.match(/[\d.]+ lb/)[0]} → ${w1.match(/[\d.]+ lb/)[0]} with bevels → ${w2.match(/[\d.]+ lb/)[0]} in mahogany`;
});

/* ------------------------------------------------------------------ templates and files */
let files = {};
await step('template files download: pack, SVG, PDF (Letter and A4) and DXF', async () => {
  await tab('Templates'); await settle(1500);
  const names = async () => (await page.locator('.sheetwrap svg text').allTextContents()).join('|');
  assert(await names() === 'Cavity template|Body outline template|Back template', 'sheets: ' + await names());
  await page.screenshot({ path: path.join(out, 'templates-set.png') });
  const set = await saveDownload(() => page.click('.tbar button:has-text("Save template pack")'));
  const packed = fs.readFileSync(set).toString('latin1'); assert(/\.bcguitar/.test(packed) && !/\.guitar\.json/.test(packed), 'the design in the pack is a .bcguitar file');
  fs.renameSync(set, set.replace('.zip', '-set.zip'));
  // and everything on one template, the pocket a notch in its edge: the rest of the files are of that one
  await openSec('routing'); await page.click('.seg[aria-label="Templates to make"] button:has-text("All in one")'); await tab('Templates'); await settle(1500);
  assert(await names() === 'Top template|Back template', 'sheets: ' + await names());
  await page.screenshot({ path: path.join(out, 'templates-notch.png') });
  files.zip = await saveDownload(() => page.click('.tbar button:has-text("Save template pack")'));
  fs.renameSync(files.zip, files.zip.replace('.zip', '-notch.zip')); files.zip = files.zip.replace('.zip', '-notch.zip');
  await settle(600);
  files.svg = await saveDownload(() => page.click('.tbar button:text-is("SVG")'));
  await settle(600);
  files.pdf = await saveDownload(() => page.click('.tbar button:text-is("PDF, Letter")'));
  await settle(600);
  files.pdfA4 = await saveDownload(() => page.click('.tbar button:text-is("PDF, A4")'));
  await settle(600);
  files.dxf = await saveDownload(() => page.click('.tbar button:text-is("DXF")'));
  for (const [k, p] of Object.entries(files)) assert(fs.statSync(p).size > 2000, `${k} is ${fs.statSync(p).size} bytes`);
  await page.click('.seg[aria-label="Templates to make"] button:has-text("Cavities and outline apart")');
  return Object.entries(files).map(([k, p]) => `${path.basename(p)} ${(fs.statSync(p).size / 1024).toFixed(0)} KB`).join(' · ');
});

await step('a 3D model of the body saves as STEP (rolled or square edges) and as STL; the 3D engine is fetched only then', async () => {
  await tab('3D'); await settle(1200);
  await openCnc();
  const dlg = page.locator('.dialog[aria-label="Files for CNC and 3D models"]');
  await dlg.waitFor({ timeout: 3000 });
  // the click-through's later checks read millimeter files
  await dlg.locator('.seg[aria-label="Units in the files"] button:has-text("Millimeters")').click();
  const said = await dlg.innerText();
  assert(/arm bevel, rolled so it leaves the top with no crease, straight along its line right across the body/i.test(said) && /belly cut, as a shallow cone with a rounded rim/i.test(said), 'the dialog lists the arm bevel and belly cut');
  assert(/Not in the 3D file/i.test(said) && /No depth has been entered/i.test(said), 'the dialog names the holes that are left out');
  assert(/has not been opened in Fusion or a CAM program/.test(said) && /Vectric Aspire does not/.test(said), 'the dialog says what the STEP file has and has not been checked in, and that Aspire does not open it');
  assert(fetched.length === 0, 'no 3D engine file was fetched before Save was clicked');
  await page.screenshot({ path: path.join(out, 'model3d-dialog.png') });
  const t0 = Date.now();
  files.step = await saveDownload(() => dlg.locator('button:has-text("Save 3D model (.step)")').click(), 120000);
  const first = Date.now() - t0;
  assert(fetched.length === 3, `three engine files fetched, got ${fetched.length}`);
  const head = fs.readFileSync(files.step, 'utf8').slice(0, 200);
  assert(head.startsWith('ISO-10303-21;'), 'file starts as a STEP file: ' + head.slice(0, 30));
  await dlg.locator('[role="status"]:has-text("body.step")').waitFor({ timeout: 5000 });
  // square edges: a second save, with no second fetch of the engine
  await dlg.locator('label.check:has-text("Roll the edge roundovers") input').uncheck();
  assert(/Square edges/.test(await dlg.innerText()), 'the list now says the edges are square');
  const rolled = files.step.replace('.step', '-rolled.step'); fs.renameSync(files.step, rolled); files.step = rolled;
  const t1 = Date.now();
  files.stepSquare = await saveDownload(() => dlg.locator('button:has-text("Save 3D model (.step)")').click(), 120000);
  const second = Date.now() - t1;
  const square = files.stepSquare.replace('.step', '-square.step'); fs.renameSync(files.stepSquare, square); files.stepSquare = square;
  assert(fetched.length === 3, 'the engine was not fetched again');
  assert(fs.statSync(files.stepSquare).size < fs.statSync(files.step).size, 'the square-edged file is the smaller one');
  // contours only: no pockets or holes in the model
  await dlg.locator('label.check:has-text("Put the pockets and holes in the 3D model") input').uncheck();
  assert(/Pockets and holes\. Cut them from the 2D vectors/.test(await dlg.innerText()), 'the list says pockets and holes are left out');
  files.stepPlain = await saveDownload(() => dlg.locator('button:has-text("Save 3D model (.step)")').click(), 120000);
  const plain = files.stepPlain.replace('.step', '-nopockets.step'); fs.renameSync(files.stepPlain, plain); files.stepPlain = plain;
  // the rolled arm bevel is itself part of a cylinder; holes and pocket corners would add dozens more
  assert((fs.readFileSync(plain, 'utf8').match(/CYLINDRICAL_SURFACE/g) || []).length <= 1, 'the contours-only model has no hole or corner cylinders');
  await dlg.locator('label.check:has-text("Put the pockets and holes in the 3D model") input').check();
  // the 2D vectors for pockets and holes
  files.cnc = await saveDownload(() => dlg.locator('button:has-text("Save CNC vectors (.zip)")').click());
  assert(fs.statSync(files.cnc).size > 5000, 'vector pack has content');
  // later steps save packs under the same name and move them: keep this one under a name of its own for the independent check
  const firstPack = files.cnc.replace('-cnc-vectors.zip', '-first-cnc-vectors.zip'); fs.renameSync(files.cnc, firstPack); files.cnc = firstPack;
  assert(fetched.length === 3, 'saving vectors needs no engine');
  // the same pack in inches
  await dlg.locator('.seg[aria-label="Units in the files"] button:has-text("Inches")').click();
  assert(/Inch files have not been opened in any program/.test(await dlg.innerText()), 'the dialog says the files are in inches');
  files.cncInch = await saveDownload(() => dlg.locator('button:has-text("Save CNC vectors (.zip)")').click());
  const inchPack = files.cncInch.replace('.zip', '-inch.zip'); fs.renameSync(files.cncInch, inchPack); files.cncInch = inchPack;
  await dlg.locator('.seg[aria-label="Units in the files"] button:has-text("Millimeters")').click();
  // the trial project file for PureCut CNC: the same shapes, placed in stock with their depths
  const pcSaid = await dlg.innerText();
  assert(/Project file for PureCut CNC \(trial\)/i.test(pcSaid) && /not part of the Guitar Designer/.test(pcSaid) && /Not in it: any bit, feed, speed or toolpath/.test(pcSaid), 'the dialog says what the PureCut file is and that it carries no bits or toolpaths');
  assert(/No toolpath or G-code has been made from one, and nothing has been cut/.test(pcSaid) && /a later version may not open this file/.test(pcSaid), 'and what has and has not been checked');
  files.pureCut = await saveDownload(() => dlg.locator('button:has-text("Save PureCut CNC project (.zip)")').click());
  assert(/-purecut-project\.zip$/.test(files.pureCut) && fs.statSync(files.pureCut).size > 3000, 'the PureCut project pack saved');
  assert(fetched.length === 3, 'saving the PureCut project needs no engine');
  // STL, for programs that do not read STEP (rolled edges again)
  await dlg.locator('label.check:has-text("Roll the edge roundovers") input').check();
  await dlg.locator('.seg[aria-label="File type"] button:has-text("STL")').click();
  const stlSaid = await dlg.innerText();
  assert(/within 0\.02 mm of the true surface/.test(stlSaid) && /choose millimeters/.test(stlSaid), 'the STL choice states its facet tolerance and its units');
  assert(/millimeter STL from here opened in Vectric Aspire 12\.5/.test(stlSaid) && /Nothing has been cut/.test(stlSaid), 'the STL choice says what has and has not been checked');
  files.stl = await saveDownload(() => dlg.locator('button:has-text("Save 3D model (.stl)")').click(), 120000);
  const stl = fs.readFileSync(files.stl);
  assert(stl.length === 84 + stl.readUInt32LE(80) * 50 && stl.readUInt32LE(80) > 10000, `binary STL with ${stl.readUInt32LE(80)} facets`);
  assert(fetched.length === 3, 'the engine was not fetched again for the STL');
  await page.keyboard.press('Escape'); await settle(300);
  assert(await dlg.count() === 0, 'Escape closes the dialog');
  return `STL ${(stl.length / 1e6).toFixed(1)} MB, ${stl.readUInt32LE(80)} facets · rolled ${(fs.statSync(files.step).size / 1024).toFixed(0)} KB in ${(first / 1000).toFixed(1)} s (with the engine fetch) · square ${(fs.statSync(files.stepSquare).size / 1024).toFixed(0)} KB in ${(second / 1000).toFixed(1)} s`;
});

await step('roundover switches, a binding channel and hole depths for the hardware change the body and what the CNC dialog says', async () => {
  await tab('Drawing'); await settle(400);
  await openSec('body');
  const weight = async () => { await settle(900); return page.locator('section[data-sec="body"] .note:has-text("Estimated body weight")').innerText(); };
  const w0 = await weight();
  await page.locator('section[data-sec="body"] label.check:has-text("Round over the back edge") input').uncheck();
  assert(await page.locator('#b-rb').count() === 0, 'the back radius field goes away when the roundover is off');
  const w1 = await weight();
  assert(w0 !== w1, 'weight changed when the back roundover was switched off');
  await page.locator('section[data-sec="body"] label.check:has-text("Round over the back edge") input').check();
  await page.locator('section[data-sec="body"] label.check:has-text("Binding channel around the top edge") input').check();
  await setField('#bind-w', '2 mm'); await setField('#bind-d', '7 mm');
  assert(await page.locator('.stage [data-k="binding"]').count() === 1, 'the channel\'s inner edge is drawn');
  assert(/Left out while the binding channel is on/.test(await says('body')), 'the panel says the top roundover is left out');
  const s1 = await state();
  assert(s1.body.binding.on && Math.abs(s1.body.binding.width - 2) < 1e-6 && Math.abs(s1.body.binding.depth - 7) < 1e-6, 'binding stored');
  await openSec('bridge');
  const depthField = page.locator('section[data-sec="bridge"] input[id^="hd-"]').first();
  const group = (await depthField.getAttribute('id')).slice(3);
  await setField('#hd-' + group, '12 mm');
  const s2 = await state();
  assert(Math.abs(s2.bridge.depths[group] - 12) < 1e-6, 'hole depth stored');
  await tab('3D'); await settle(1200);
  await openCnc();
  const dlg = page.locator('.dialog[aria-label="Files for CNC and 3D models"]');
  const said = await dlg.innerText();
  assert(/binding channel around the top edge, 2 mm/i.test(said), 'the dialog lists the binding channel: ' + said.slice(0, 80));
  await page.keyboard.press('Escape');
  // back to how it was, so later steps see the same body
  await tab('Drawing'); await openSec('bridge'); await setField('#hd-' + group, '0');
  await openSec('body');
  await page.locator('section[data-sec="body"] label.check:has-text("Binding channel around the top edge") input').uncheck();
  const s3 = await state();
  assert(!s3.body.binding.on && !(group in s3.bridge.depths), 'binding off and depth cleared');
  return `${w0.match(/[\d.]+ lb/)[0]} → ${w1.match(/[\d.]+ lb/)[0]} with the back edge square; binding 2 × 7 mm; ${group} holes 12 mm deep`;
});

await step('the belly cut is sized with three squares, and the arm bevel can be rolled less, blended, and kept between its squares with a run-out', async () => {
  await tab('Drawing'); await settle(400); await openSec('body');
  const b0 = (await state()).contours.belly;
  assert(b0.on && b0.angle === 0, 'belly cut is on and parallel to the centerline');
  const handle = async (i) => { const bb = await page.locator(`.stage [data-k="bevel"][data-id="belly"][data-i="${i}"]`).boundingBox(); return { x: bb.x + bb.width / 2, y: bb.y + bb.height / 2 }; };
  const drag = async (i, dx, dy) => { const p = await handle(i); await page.mouse.move(p.x, p.y); await page.mouse.down(); for (let k = 1; k <= 6; k++) await page.mouse.move(p.x + (dx * k) / 6, p.y + (dy * k) / 6); await page.mouse.up(); };
  assert(await page.locator('.stage [data-id="belly"]').count() === 0, 'it is not on the drawing’s front'); await page.click('.facepick button:text-is("Back")'); await settle(300);
  const v = await view();
  // the end square, pulled straight up the screen (toward the neck): longer, still parallel to the centerline
  await drag('l', 0, -20 * v.s);
  const b1 = (await state()).contours.belly;
  near(b1.len, b0.len + 40, 1.5, 'length grew by twice the drag'); assert(b1.angle === 0 && Math.abs(b1.reach - b0.reach) < 1e-9, 'it stayed parallel and its reach did not change');
  // the side square, pulled toward the centerline: wider, same length
  const toward = (b1.x < 0 ? 1 : -1) * v.way;
  await drag('w', toward * 15 * v.s, 0);
  const b2 = (await state()).contours.belly;
  near(b2.reach, b1.reach + 15, 1, 'reach grew by the drag'); assert(Math.abs(b2.len - b1.len) < 1e-9 && b2.angle === 0, 'length and angle did not change');
  // the middle square moves the whole bowl
  await drag('c', 0, 10 * v.s);
  const b3 = (await state()).contours.belly;
  near(b3.y, b2.y - 10, 1, 'center moved down'); assert(Math.abs(b3.len - b2.len) < 1e-9 && Math.abs(b3.reach - b2.reach) < 1e-9, 'size kept');
  // pulling the end square sideways turns the bowl
  await drag('l', 30 * v.s, 0);
  const b4 = (await state()).contours.belly;
  assert(Math.abs(b4.angle) > 0.1, 'the bowl turned: ' + b4.angle);
  await page.keyboard.press('Control+z'); await settle(300);
  await setField('#belly-blend', '40 mm');
  const fresh = (await state()).contours.arm;
  assert(fresh.roll === 1 && fresh.bounded === false, 'the arm bevel starts fully rolled and runs across the body');
  assert(await page.locator('#arm-blend').count() === 0 && await page.locator('#arm-fade').count() === 0, 'blend and run-out are not offered where they would do nothing');
  await setField('#arm-roll', '60'); await setField('#arm-blend', '30 mm');
  await page.locator('section[data-sec="body"] label.check:has-text("Keep the cut between the two squares") input').check();
  await setField('#arm-fade', '50 mm');
  const s = await state();
  assert(Math.abs(s.contours.belly.blend - 40) < 1e-6 && Math.abs(s.contours.arm.roll - 0.6) < 1e-6 && Math.abs(s.contours.arm.blend - 30) < 1e-6 && s.contours.arm.bounded && Math.abs(s.contours.arm.fade - 50) < 1e-6, 'contour settings stored');
  assert(/Judge the rim by the saved 3D model/.test(await says('body')), 'the panel says the 3D view shows the rim blend approximately');
  await tab("3D"); await settle(1500);
  await page.screenshot({ path: path.join(out, '3d-smooth-contours.png') });
  await openCnc();
  const dlg = page.locator('.dialog[aria-label="Files for CNC and 3D models"]');
  const said = await dlg.innerText();
  assert(/arm bevel, as a curved cut, with its crease rounded, running out to nothing at each end of its line/i.test(said) && /shallow cone with a rounded rim/i.test(said), 'the dialog describes the contours as set');
  files.stepSmooth = await saveDownload(() => dlg.locator('button:has-text("Save 3D model (.step)")').click(), 120000);
  const smooth = files.stepSmooth.replace('.step', '-smooth.step'); fs.renameSync(files.stepSmooth, smooth); files.stepSmooth = smooth;
  assert(fs.readFileSync(smooth, 'utf8').startsWith('ISO-10303-21;'), 'a STEP file with the smooth contours saved');
  await page.keyboard.press('Escape');
  // back to plain contours for the steps that follow
  await tab('Drawing'); await openSec('body');
  await setField('#arm-fade', '0');
  await page.locator('section[data-sec="body"] label.check:has-text("Keep the cut between the two squares") input').uncheck();
  await setField('#arm-blend', '0'); await setField('#arm-roll', '100');
  return `length ${b0.len.toFixed(0)} → ${b1.len.toFixed(0)} mm, reach ${b1.reach.toFixed(0)} → ${b2.reach.toFixed(0)} mm, turned ${(b4.angle * 180 / Math.PI).toFixed(0)}° then undone; smooth STEP ${(fs.statSync(smooth).size / 1024).toFixed(0)} KB`;
});

await step('a bevel around the top edge: its inner line has points, handles and corners like any outline, runs out to nothing at the edge, rolls, and takes purfling', async () => {
  await tab('Drawing'); await settle(400); await openSec('body');
  await page.locator('section[data-sec="body"] label.check:has-text("Bevel around the top edge") input').check(); await settle(500);
  await setField('#eb-width', '15 mm'); await setField('#eb-drop', '6 mm'); await settle(600);
  const O = (await state()).outline.nodes, lineOf = async () => (await state()).body.edgeBevel.line, dots = page.locator('.stage [data-k="node"]');
  assert(await page.locator('.stage [data-k="edgeline"]').count() === 1 && await dots.count() === O.length && !(await lineOf()), `the line shows a point beside each of the outline’s ${O.length}`);
  assert(/takes the place of the binding channel/.test(await says('body')), 'the panel says what the bevel replaces');
  // drag the lowest point 20 mm farther into the body
  const low = O.reduce((q, n, k) => (n.y < O[q].y ? k : q), 0), v = await view();
  const pull = async (loc, dx, dy, opt) => { const c = await loc.boundingBox(), x = c.x + c.width / 2, y = c.y + c.height / 2; await page.mouse.move(x, y); await page.mouse.down(); for (let k = 1; k <= 6; k++) await page.mouse.move(x + (dx * k) / 6, y + (dy * k) / 6); await page.mouse.up(); await settle(300); };
  const lowDot = page.locator(`.stage [data-k="node"][data-i="${low}"]`);
  await pull(lowDot, 0, -20 * v.s);
  const l1 = await lineOf(); near(l1.nodes[low].y - O[low].y, 35, 1.5, 'the point is 15 + 20 mm in');
  assert(l1.nodes.length === O.length && JSON.stringify((await state()).outline.nodes) === JSON.stringify(O), 'the body’s own outline has not moved');
  near(parseFloat(await page.locator('#eb-pt-w').inputValue()) * ((await state()).units === 'mm' ? 1 : 25.4), 35, 2, 'and the panel gives its distance from the edge');
  // corner, handle, smooth
  await page.click('[data-k="pointbar"] button:text-is("Corner")'); await settle(200); assert((await lineOf()).nodes[low].k === 'c', 'a corner');
  await pull(page.locator('.stage [data-k="hout"]').first(), 25, 30); const c1 = (await lineOf()).nodes[low]; assert(Math.abs(c1.ox * c1.iy - c1.oy * c1.ix) > 1, 'its two handles go their own ways');
  await page.click('[data-k="pointbar"] button:text-is("Smooth")'); await settle(200); const c2 = (await lineOf()).nodes[low]; assert(Math.abs(c2.ox * c2.iy - c2.oy * c2.ix) < 0.01, 'and line up again');
  await setField('#eb-pt-d', '10 mm'); near((await lineOf()).nodes[low].bd, 10, 1e-6, 'its own depth');
  // a point added on the line, then deleted
  const mid = await page.evaluate((i) => { const el = document.querySelector('.stage [data-k="outline"][data-of="bevel"]'), at = [...document.querySelectorAll('.stage [data-k="node"]')].map((q) => q.getBoundingClientRect()).map((q) => ({ x: q.x + q.width / 2, y: q.y + q.height / 2 })), m = el.getScreenCTM(), L = el.getTotalLength(); let best = null; for (let s = 0; s < L; s += 3) { const q = el.getPointAtLength(s), x = q.x * m.a + m.e, y = q.y * m.d + m.f, d = Math.min(...at.map((r) => Math.hypot(r.x - x, r.y - y))); if (!best || d > best.d) best = { x, y, d }; } return best; }, low);
  await page.mouse.dblclick(mid.x, mid.y); await settle(300); assert((await lineOf()).nodes.length === O.length + 1, 'double-click adds a point');
  await page.click('[data-k="pointbar"] button:text-is("Delete point")'); await settle(300); assert((await lineOf()).nodes.length === O.length, 'and it can be deleted');
  // two neighbors put on the body's edge
  const a = (low + 2) % O.length, b = (low + 3) % O.length;
  for (const i of [a, b]) { await page.locator(`.stage [data-k="node"][data-i="${i}"]`).click(); await settle(200); await setField('#eb-pt-w', '0'); await settle(200); }
  const l2 = await lineOf(); assert(l2.nodes[a].seat && l2.nodes[b].seat, 'they stay on it');
  await page.screenshot({ path: path.join(out, 'bevel-line.png') });
  await setField('#eb-roll', '100');
  await page.locator('section[data-sec="body"] label.check:has-text("Purfling channel along the inner line") input').check();
  await settle(500);
  assert(await page.locator('.stage [data-k="purfling"]').count() >= 1, 'the purfling channel\'s second line is drawn');
  assert(/not in the saved 3D model/.test(await says('body')), 'the panel says the channel is not in the 3D model');
  await tab("3D"); await settle(1500);
  await page.locator('.viewopts label.check input').uncheck(); await settle(500);
  await page.screenshot({ path: path.join(out, '3d-edge-bevel.png') });
  await page.locator('.viewopts label.check input').check();
  await openCnc();
  const dlg = page.locator('.dialog[aria-label="Files for CNC and 3D models"]');
  const eSaid = await dlg.innerText();
  assert(/bevel around the top edge, rolled 100%/i.test(eSaid) && /tapering to nothing/i.test(eSaid), 'the dialog describes the edge bevel');
  assert(/purfling channel\. It cannot yet be cut reliably into the 3D model/i.test(eSaid), 'the dialog says the purfling channel is not in the 3D file');
  files.stepEdge = await saveDownload(() => dlg.locator('button:has-text("Save 3D model (.step)")').click(), 120000);
  const edge = files.stepEdge.replace('.step', '-smooth-edge.step'); fs.renameSync(files.stepEdge, edge); files.stepEdge = edge;
  assert(fs.readFileSync(edge, 'utf8').startsWith('ISO-10303-21;'), 'a STEP file with the edge bevel saved');
  await page.keyboard.press('Escape');
  await tab('Drawing'); await openSec('body');
  await page.locator('section[data-sec="body"] button:has-text("One width all the way around")').click();
  // (the save to the browser's storage can lag behind a heavy 3D save, so wait for it instead of a fixed pause)
  let s2 = await state();
  for (let i = 0; i < 8 && s2.body.edgeBevel.line; i++) s2 = await state();
  assert(!s2.body.edgeBevel.line, 'back to one width');
  await setField('#eb-roll', '0');
  await page.locator('section[data-sec="body"] label.check:has-text("Purfling channel along the inner line") input').uncheck();
  await page.locator('section[data-sec="body"] label.check:has-text("Bevel around the top edge") input').uncheck();
  return `STEP ${(fs.statSync(edge).size / 1024).toFixed(0)} KB`;
});

await step('the neck: a back from a thickness profile, a headstock redrawn on the drawing, and a 3D model that sits in the pocket', async () => {
  await tab('Drawing'); await settle(400); await openSec('neck');
  const n0len = (await state()).outline.nodes.length;
  const b0 = (await state()).neck.back;
  assert(b0.profile === 'standardThin' && Math.abs(b0.t1 - 20.32) < 1e-6, 'starts on the Standard Thin profile, 0.800 in at the 1st fret');
  await page.selectOption('#nb-profile', 'roundback59');
  const b1 = (await state()).neck.back;
  near(b1.t1, 0.86 * 25.4, 1e-6, '1st fret'); near(b1.t12, 0.96 * 25.4, 1e-6, '12th fret');
  await setField('#nb-t1', '21 mm');
  assert(await page.locator('#nb-profile').inputValue() === 'own', 'typing a thickness shows it is your own, not the published profile');
  await page.selectOption('#nb-profile', 'standardThin');
  await setField('#nb-full', '2.4');
  const b2 = (await state()).neck.back;
  assert(Math.abs(b2.t1 - 20.32) < 1e-6 && Math.abs(b2.fullness - 2.4) < 1e-6, `profile restored, fullness stored (1st fret ${b2.t1}, fullness ${b2.fullness}, profile ${b2.profile})`);
  // a number box that is clicked into and left without typing writes nothing (it once re-applied its old text after a profile was picked)
  await setField('#nb-t1', '21 mm'); await page.locator('#nb-t1').click(); await page.selectOption('#nb-profile', 'standardThin'); await page.locator('#nb-full').click(); await page.keyboard.press('Escape');
  const b3 = (await state()).neck.back;
  assert(Math.abs(b3.t1 - 20.32) < 1e-9 && b3.profile === 'standardThin', `a box left without typing changes nothing (1st fret ${b3.t1})`);
  const note = await says('neck');
  assert(/do not use it for a one-way rod/.test(note) && /drill the screw holes in the neck’s heel yourself/.test(note), 'the panel says what the neck does not have yet');
  // the headstock: its outline is on the drawing above the nut, and its points drag like the body outline's
  const h0 = (await state()).neck.head;
  assert(h0.on && h0.angle === 14 && h0.outline.nodes.length === 9, 'starts with an angled headstock and its starting outline');
  await openSec('head');
  await page.locator('section[data-sec="head"] button:has-text("Reshape the headstock outline")').click();
  await settle(400);
  const nut = h0 && (await state()).neck.scale + 3.175; // (the headstock begins at the back of the nut)
  const count = await page.locator('.stage [data-k="node"]').count();
  assert(count === 9, `the headstock's nine points are shown (${count})`);
  const before = (await state()).neck.head.outline.nodes;
  await dragWorld({ x: before[4].x, y: before[4].y + nut }, { x: before[4].x + 12, y: before[4].y + nut + 25 });
  const after = (await state()).neck.head.outline.nodes;
  near(after[4].x, before[4].x + 12, 0.8, 'tip moved across'); near(after[4].y, before[4].y + 25, 0.8, 'tip moved along');
  // the Smooth / Corner / Delete bar must not sit on the point being adjusted
  const bar = await page.locator('.stage [data-k="pointbar"]').boundingBox(), dot = await page.locator('.stage [data-k="node"]').nth(4).boundingBox();
  assert(bar && dot, 'the point bar is shown for the selected point');
  const cx = dot.x + dot.width / 2, cy = dot.y + dot.height / 2, gapX = Math.max(bar.x - cx, cx - (bar.x + bar.width), 0), gapY = Math.max(bar.y - cy, cy - (bar.y + bar.height), 0);
  assert(Math.hypot(gapX, gapY) > 60, `the point bar stays clear of the point (${Math.hypot(gapX, gapY).toFixed(0)} px away)`);
  await dragWorld({ x: before[0].x, y: nut }, { x: before[0].x - 20, y: nut + 15 });
  const pinned = (await state()).neck.head.outline.nodes;
  assert(pinned[0].x === before[0].x && pinned[0].y === before[0].y, 'the end at the corner of the nut does not move');
  assert((await state()).outline.nodes.length === n0len, 'the body outline was not touched');
  await page.keyboard.press('Escape');
  // the side view of the back, drawn: points to drag in place of the volute's numbers
  assert((await state()).neck.head.voluteStyle === 'ridge', 'a new design starts with the U ridge'); await page.locator('section[data-sec="head"] button:text-is("Smooth")').click(); await settle(400);
  await page.locator('section[data-sec="head"] button:has-text("Draw the side view of the back")').click(); await settle(500);
  const sp = page.locator('.stage [data-k="sidept"]');
  assert(await page.locator('.stage [data-k="sideview"]').count() === 1 && await sp.count() === 5, 'the side view opens with five points');
  const side0 = (await state()).neck.head.side;
  assert(side0.on && side0.points.length === 5 && side0.points[2].s === 0 && side0.points[2].out === 4, 'it starts from the volute as the numbers had it');
  assert(await page.locator('#hs-vh').count() === 0 && /The side view of the back is drawn/.test(await says('head')), 'the panel says the line is in charge and hides the numbers it replaces');
  const grab = async (i, dx, dy) => { const b = await sp.nth(i).boundingBox(); await page.mouse.move(b.x + b.width / 2, b.y + b.height / 2); await page.mouse.down(); await page.mouse.move(b.x + b.width / 2 + dx, b.y + b.height / 2 + dy, { steps: 6 }); await page.mouse.up(); await settle(300); };
  await grab(2, 0, 30); // the point under the nut, pulled away from the fretboard: more wood
  const side1 = (await state()).neck.head.side;
  assert(side1.points[2].out > 5 && Math.abs(side1.points[2].s) < 0.5, `the point under the nut now stands ${side1.points[2].out} mm out`);
  await grab(0, -40, 40); // an end point slides along the plain line and stays on it
  const side2 = (await state()).neck.head.side;
  assert(side2.points[0].s < -42 && side2.points[0].out === 0, 'an end point slides along the plain line and stays on it');
  await sp.nth(2).click(); await settle(300);
  const sbar = await page.locator('.stage [data-k="pointbar"]').boundingBox(), sdot = await sp.nth(2).boundingBox();
  const scx = sdot.x + sdot.width / 2, scy = sdot.y + sdot.height / 2;
  assert(Math.hypot(Math.max(sbar.x - scx, scx - (sbar.x + sbar.width), 0), Math.max(sbar.y - scy, scy - (sbar.y + sbar.height), 0)) > 60, 'the point bar stays clear of the point here too');
  // a handle lies along the curve at its point: measured on the picture, past the nut, where the back slopes away
  await sp.nth(3).click(); await settle(300);
  const offCurve = await page.evaluate(() => {
    const d = document.querySelector('[data-k="sideline"]').getAttribute('d').replace(/[ML]/g, ' ').trim().split(/\s+/).map(Number), P = [];
    for (let i = 0; i < d.length; i += 2) P.push([d[i], d[i + 1]]);
    return [...document.querySelectorAll('[data-k="sidehandle"]')].map((g) => {
      const l = g.querySelector('line'), x1 = +l.getAttribute('x1'), y1 = +l.getAttribute('y1'), x2 = +l.getAttribute('x2'), y2 = +l.getAttribute('y2');
      const dir = x2 > x1 ? 1 : -1, near = (x) => P.reduce((b, q) => (Math.abs(q[0] - x) < Math.abs(b[0] - x) ? q : b)), a = near(x1), q = near(x1 + dir * 4);
      return Math.abs(Math.atan2((x2 - x1) * (q[1] - a[1]) - (y2 - y1) * (q[0] - a[0]), (x2 - x1) * (q[0] - a[0]) + (y2 - y1) * (q[1] - a[1]))) * 180 / Math.PI;
    });
  });
  assert(offCurve.length === 2 && offCurve.every((a) => a < 6), `each handle lies along the curve at its point (${offCurve.map((a) => a.toFixed(1)).join(' and ')} degrees off)`);
  await sp.nth(2).click(); await settle(300);
  // the selected point shows its two handles; dragging one reshapes the curve beside the point
  const hd2 = page.locator('.stage [data-k="sidehandle"]');
  assert(await hd2.count() === 2, 'the selected point shows a handle on each side');
  const hb = await page.locator('.stage [data-k="sidehandle"][data-w="ho"] circle').last().boundingBox();
  await page.mouse.move(hb.x + hb.width / 2, hb.y + hb.height / 2); await page.mouse.down(); await page.mouse.move(hb.x + hb.width / 2 + 24, hb.y + hb.height / 2 + 30, { steps: 6 }); await page.mouse.up(); await settle(300);
  const hp = (await state()).neck.head.side.points[2];
  assert(Array.isArray(hp.ho) && hp.ho[1] > 0.5 && Array.isArray(hp.hi) && hp.hi[1] < -0.2 && Math.abs(hp.hi[0] * hp.ho[1] - hp.hi[1] * hp.ho[0]) < 0.2, `dragging a handle sets it, and the one opposite stays in line with it (${JSON.stringify(hp.ho)} and ${JSON.stringify(hp.hi)})`);
  assert(hp.s === side2.points[2].s && hp.out === side2.points[2].out, 'the point itself did not move');
  await page.locator('.stage [data-k="pointbar"] button:has-text("Automatic handles")').click();
  assert(!(await state()).neck.head.side.points[2].ho, 'Automatic handles hands them back to the app');
  await page.locator('.stage [data-k="pointbar"] button:has-text("Corner")').click();
  assert((await state()).neck.head.side.points[2].k === 'c', 'a point can be made a corner, for a peak');
  const lineBox = await page.locator('.stage [data-k="sideline"]').boundingBox(), pa = await sp.nth(1).boundingBox(), pb = await sp.nth(2).boundingBox();
  await page.mouse.dblclick((pa.x + pb.x) / 2 + pa.width / 2, (pa.y + pb.y) / 2 + pa.height / 2); await settle(300);
  assert(lineBox && (await state()).neck.head.side.points.length === 6, 'a double-click adds a point');
  await page.locator('.stage [data-k="pointbar"] button:has-text("Delete point")').click(); await settle(300);
  assert((await state()).neck.head.side.points.length === 5, 'and it can be deleted again');
  await page.locator('.stage button:has-text("Done: back to the drawing")').click(); await settle(300);
  assert(await page.locator('.stage [data-k="sideview"]').count() === 0, 'Done returns to the drawing');
  await page.locator('section[data-sec="head"] button:has-text("Back to the numbers")').click();
  assert((await state()).neck.head.side.on === false && await page.locator('#hs-vh').count() === 1, 'Back to the numbers switches the drawn line off and brings the numbers back');
  // a tongue: the flat of the headstock's back carried down the neck
  await page.locator('section[data-sec="head"] button:has-text("Tongue")').click();
  await setField('#hs-cv', '10 mm'); await setField('#hs-vl', '30 mm');
  await page.locator('section[data-sec="head"] button:has-text("Pointed")').click();
  const ht = (await state()).neck.head;
  assert(ht.voluteStyle === 'tongue' && ht.tongueTip === 'point' && Math.abs(ht.tongueCove - 10) < 1e-6 && Math.abs(ht.voluteLength - 30) < 1e-6, 'tongue, its tip and its cove stored');
  assert(/Set how far the flat of the tongue stands out/.test(await says('head')) && await page.locator('#hs-va').count() === 0, 'the panel describes the tongue and hides the volute-only setting');
  // the tongue's outline, drawn: the first point is the tip, the others give its width
  await page.locator('section[data-sec="head"] button:has-text("Draw the tongue’s outline")').click(); await settle(500);
  const tp = page.locator('.stage [data-k="tonguept"]');
  assert(await page.locator('.stage [data-k="tongueview"]').count() === 1 && await tp.count() === 3, 'the tongue\'s outline opens with three points');
  const tl0 = (await state()).neck.head.tongueLine;
  assert(tl0.on && tl0.points[0].s === -30 && tl0.points[0].w === 0 && tl0.points[0].k === 'c' && tl0.points[2].s === 0, 'it starts from the tongue as the numbers had it: tip 30 mm behind the nut, pointed');
  assert(await page.locator('#hs-vl').count() === 0, 'the panel hides the tip setting the drawn outline replaces');
  const pull = async (i, dx, dy) => { const b = await tp.nth(i).boundingBox(); await page.mouse.move(b.x + b.width / 2, b.y + b.height / 2); await page.mouse.down(); await page.mouse.move(b.x + b.width / 2 + dx, b.y + b.height / 2 + dy, { steps: 6 }); await page.mouse.up(); await settle(300); };
  await pull(1, 0, 20); // the middle point, pulled toward the centerline: narrower there
  const tl1 = (await state()).neck.head.tongueLine;
  assert(tl1.points[1].w < tl0.points[1].w - 1.5, `the tongue is narrower where the point was pulled in (${tl0.points[1].w} to ${tl1.points[1].w} mm)`);
  await pull(0, -30, 25); // the tip slides along the centerline only
  const tl2 = (await state()).neck.head.tongueLine;
  assert(tl2.points[0].s < -33 && tl2.points[0].w === 0, 'the tip slides along the centerline and stays on it');
  await tp.nth(0).click(); await settle(300);
  await page.locator('.stage [data-k="pointbar"] button:has-text("Round tip")').click();
  assert((await state()).neck.head.tongueLine.points[0].k === 's', 'the tip can be made round');
  await page.locator('.stage button:has-text("Done: back to the drawing")').click(); await settle(300);
  await page.locator('section[data-sec="head"] button:has-text("Outline back to the numbers")').click();
  assert((await state()).neck.head.tongueLine.on === false && await page.locator('#hs-vl').count() === 1, 'back to the numbers switches the drawn outline off');
  // a flat headstock: level with the neck, its face stepped down, with a scoop from the nut
  await page.locator('section[data-sec="head"] button:has-text("Flat")').click();
  await setField('#hs-drop', '6 mm'); await setField('#hs-scoop', '25 mm');
  const hf = (await state()).neck.head;
  assert(hf.kind === 'flat' && Math.abs(hf.drop - 6) < 1e-6 && Math.abs(hf.scoop - 25) < 1e-6 && await page.locator('#hs-angle').count() === 0, 'flat, with its face 6 mm down and a 25 mm scoop; the angle setting is hidden');
  assert(/Set how far its face drops below the neck’s top/.test(await says('head')), 'the panel describes the flat headstock');
  await page.locator('section[data-sec="head"] button:has-text("Angled back")').click();
  assert((await state()).neck.head.kind === 'angled' && await page.locator('#hs-angle').count() === 1, 'and back to angled');
  // tuner holes: a layout, then numbers; shown on the drawing and listed in the build checks
  await page.locator('section[data-sec="head"] button:has-text("3 a side")').click(); await settle(300);
  await setField('#tu-hole', '8.73 mm'); await setField('#tu-first', '50 mm');
  const tu = (await state()).neck.head.tuners;
  assert(tu.layout === '3+3' && Math.abs(tu.hole - 8.73) < 1e-6 && Math.abs(tu.first - 50) < 1e-6 && tu.pitch === 40 && tu.inFirst === 24 && tu.inLast === 30, 'three a side, with the hole and the first hole\'s place as typed');
  assert(await page.locator('.stage [data-k="tuner"]').count() === 6, 'six holes are on the drawing');
  assert(/Drill from the headstock’s vector file/.test(await says('head')), 'the panel says what the holes are and where they are saved');
  await settle(1800);
  const checksText = await page.locator('aside.rail').evaluate((el) => el.textContent);
  assert(/Every tuner hole is inside the headstock/.test(checksText) && /Measure before you cut: tuner hole/.test(checksText), 'the build checks cover the tuner holes');
  await page.locator('section[data-sec="head"] button:has-text("Peaked")').click();
  await setField('#hs-angle', '12'); await setField('#hs-vh', '5 mm'); await setField('#hs-tr', '50 mm'); await setField('#hs-va', '30 mm'); await setField('#hs-vl', '40 mm');
  const h1 = (await state()).neck.head;
  assert(h1.angle === 12 && Math.abs(h1.voluteHeight - 5) < 1e-6 && Math.abs(h1.transition - 50) < 1e-6 && Math.abs(h1.voluteAhead - 30) < 1e-6 && h1.voluteStyle === 'peak', 'angle, transition length, volute height, its length toward the headstock and its shape stored');
  assert(/Look at “Back of headstock” in the 3D view/.test(await says('head')), 'the panel says where to look at how the neck meets the headstock');
  await tab("3D"); await settle(1500);
  await page.click('.viewopts button:has-text("Back")'); await settle(600);
  await page.screenshot({ path: path.join(out, '3d-neck-back.png') });
  await page.click('.viewopts button:has-text("Angle")');
  await openCnc();
  const dlg = page.locator('.dialog[aria-label="Files for CNC and 3D models"]');
  await dlg.locator('.seg[aria-label="Units in the files"] button:has-text("Millimeters")').click();
  assert(/3D model of the neck/i.test(await dlg.innerText()) && /The headstock: .* tilted back 12°, .* It begins .* past the nut line/.test(await dlg.innerText()) && /Not in the file: tuner holes/.test(await dlg.innerText()) && /The volute: peaked, standing out/.test(await dlg.innerText()) && /one continuous surface from the heel to the tip of the headstock/.test(await dlg.innerText()), 'the dialog describes the neck model and what it leaves out');
  files.neck = await saveDownload(() => dlg.locator('button:has-text("Save neck model (.step)")').click(), 120000);
  assert(fs.readFileSync(files.neck, 'utf8').startsWith('ISO-10303-21;'), 'a STEP file of the neck saved');
  fs.writeFileSync(path.join(dl, 'neck-design.json'), JSON.stringify(await state()));
  // the vector pack again, now that the headstock has tuner holes, for the independent check
  await dlg.locator('button:has-text("Save CNC vectors (.zip)")').scrollIntoViewIfNeeded();
  const tunerPack = await saveDownload(() => dlg.locator('button:has-text("Save CNC vectors (.zip)")').click());
  fs.renameSync(tunerPack, path.join(dl, 'tuners-cnc-pack.zip'));
  assert(/third file holds the headstock/.test(await dlg.innerText()) && /its 6 tuner holes/.test(await dlg.innerText()), 'the dialog says the headstock has its own file with the tuner holes'); // the design this neck was saved from, for the independent check
  await dlg.locator('[data-k="neck-status"]:has-text("neck.step")').waitFor({ timeout: 5000 });
  await page.keyboard.press('Escape');
  await tab('Drawing'); await openSec('neck'); await setField('#nb-full', '2'); await openSec('head');
  await page.selectOption('#hs-shape', 'rounded'); await settle(400);
  await setField('#hs-angle', '14'); await setField('#hs-vh', '4 mm'); await setField('#hs-tr', '45 mm'); await setField('#hs-va', '25 mm');
  await page.locator('section[data-sec="head"] button:has-text("Smooth")').click();
  return `neck STEP ${(fs.statSync(files.neck).size / 1024).toFixed(0)} KB`;
});

await step('six tuners in a line: the posts line up with the strings on either side, a drag moves the row or its spacing, and an outline is drawn around them', async () => {
  await tab('Drawing'); await openSec('head');
  const sec = page.locator('section[data-sec="head"]'), before = (await state()).neck.head;
  await sec.locator('button:has-text("6 in a line")').click(); await settle(300);
  assert(await page.locator('#tu-align').isChecked() && await page.locator('#tu-in1').count() === 0, 'lined up with the strings from the start, so there are no distances from the centerline to type');
  assert(await page.locator('#hs-shape').inputValue() === 'sweep', 'choosing six in a line brings a six-in-a-line headstock with it');
  await sec.locator('button:has-text("Reshape the headstock outline")').click(); await settle(500);
  const drawn = () => page.evaluate(() => ({ posts: [...document.querySelectorAll('.stage [data-k="post"]')].map((c) => ({ x: +c.getAttribute('cx'), y: +c.getAttribute('cy'), r: +c.getAttribute('r') })), lines: document.querySelector('.stage [data-k="string-to-post"]').getAttribute('d').split('M').slice(1).map((q) => q.split(/[ L]/).map(Number)) }));
  const check = async (s, what) => { const { posts, lines } = await drawn(); assert(posts.length === 6 && lines.length === 6, 'six posts, six strings'); posts.forEach((p, i) => near(lines[i][2], p.x + s * p.r, 1e-3, `${what}: string ${i + 1} meets its post at the side`)); return posts; };
  const at = await check(1, 'tuners on the bass side');
  assert(at[0].x < -15 && at[5].x > at[0].x + 25, 'the row crosses the headstock with the strings');
  await dragWorld(at[2], { x: at[2].x, y: at[2].y + 4 });
  near((await state()).neck.head.tuners.pitch, 27, 0.3, 'dragging the third hole 4 mm along opens the spacing by 2 mm');
  const p0 = (await drawn()).posts[0];
  await dragWorld(p0, { x: p0.x, y: p0.y + 6 });
  near((await state()).neck.head.tuners.first, 38, 0.4, 'dragging the first hole moves the row');
  await sec.locator('.seg button:has-text("Treble side")').click(); await settle(300);
  const other = await check(-1, 'tuners on the treble side'); assert(other[0].x > 15, 'and on the treble side it is mirrored');
  await sec.locator('.seg button:has-text("Bass side")').click(); await settle(1800);
  assert(/The strings run straight to the tuners/.test(await page.locator('aside.rail').evaluate((el) => el.textContent)), 'the build checks say so');
  await page.screenshot({ path: path.join(out, 'six-in-line.png') });
  await page.locator('#tu-align').uncheck(); await settle(1800);
  assert(await page.locator('#tu-in1').count() === 1 && /The strings turn up to [\d.]+° at the nut/.test(await page.locator('aside.rail').evaluate((el) => el.textContent)), 'switched off, the distances are back and the turn at the nut is reported');
  const same = async () => JSON.stringify((await state()).neck.head) === JSON.stringify(before);
  for (let i = 0; i < 12 && !(await same()); i++) await page.locator('.top button[aria-label="Undo"]').click();
  assert(await same(), 'undo brings everything back');
});

await step('a truss rod channel: nothing until its sizes are typed, then on the drawing, in the build checks and in a vector file of the neck\u2019s own', async () => {
  await tab('Drawing'); await openSec('neck');
  const sec = page.locator('section[data-sec="neck"]');
  const t0 = (await state()).neck.truss;
  assert(t0 && t0.on === false && t0.width === 0 && t0.depth === 0 && t0.length === 0, 'starts off, with no size filled in');
  await sec.locator('label:has-text("Truss rod channel") input[type=checkbox]').check(); await settle(1800);
  assert(await page.locator('.stage [data-k="truss"]').count() === 0, 'nothing is drawn before the sizes are in');
  assert(/Enter the channel’s width, depth, length to draw it/.test(await sec.evaluate((el) => el.textContent)), 'the panel asks for the sizes');
  assert(/The truss rod channel needs its width, depth and length/.test(await page.locator('aside.rail').evaluate((el) => el.textContent)), 'so do the build checks');
  // made-up sizes for the test, in millimeters
  await setField('#tr-width', '6 mm'); await setField('#tr-depth', '9 mm'); await setField('#tr-length', '400 mm'); await setField('#tr-from', '12 mm');
  await settle(1800);
  assert(await page.locator('.stage [data-k="truss"]').count() === 1, 'the channel is on the drawing');
  const rail = await page.locator('aside.rail').evaluate((el) => el.textContent);
  assert(/of wood is left under the truss rod channel at its thinnest/.test(rail), 'the build checks give the wood left under it');
  assert(/the neck’s 3D model, STEP and STL, leaves it out/.test(await sec.evaluate((el) => el.textContent)), 'the panel says where the channel is and is not');
  await setField('#tr-aw', '10 mm'); await setField('#tr-al', '30 mm'); await setField('#tr-ad', '11 mm'); await settle(900);
  assert(await page.locator('.stage [data-k="truss"]').count() === 2, 'the adjuster\u2019s pocket is drawn too');
  // the adjuster, and the cut-away view where the pocket is fitted to it
  await sec.locator('.seg button:text-is("Barrel")').click();
  await setField('#tr-pd', '8 mm'); await setField('#tr-pl', '12 mm'); await setField('#tr-pc', '5.5 mm'); await setField('#tr-from', '0 mm');
  await sec.locator('[data-k="truss-view"]').click(); await settle(300);
  assert(await page.locator('[data-k="trussview"] [data-k="tv-part"]').count() === 1 && await page.locator('[data-k="tv-cross"]').count() === 1, 'the cut-away view shows the adjuster and a cut across');
  await page.locator('[data-k="wrap-part"]').click(); await settle(200);
  const fit = (await state()).neck.truss;
  near(fit.accessWidth, 8, 1e-6, 'the pocket fitted to the barrel is as wide as it is'); near(fit.accessDepth, 9.5, 1e-6, 'and reaches its underside'); near(fit.accessLength, 12 - 3.175, 1e-6, 'and its far end, past the end of the fretboard');
  assert(/just touching/.test(await page.locator('[data-k="trussview"]').innerHTML()), 'the view says it just touches');
  const pull = async (h, dx, dy) => { const b = await page.locator(`[data-h="${h}"] rect`).boundingBox(), x = b.x + b.width / 2, y = b.y + b.height / 2; await page.mouse.move(x, y); await page.mouse.down(); await page.mouse.move(x + dx / 2, y + dy / 2); await page.mouse.move(x + dx, y + dy); await page.mouse.up(); await settle(200); };
  await pull('pocket-width', 0, 20); await pull('pocket-depth', 0, 12); await pull('pocket-end', 40, 0); await pull('pocket-corner', -10, 10); await pull('depth', 0, -8); await pull('width', 0, -5);
  const now = (await state()).neck.truss;
  assert(now.accessWidth > 9 && now.accessDepth > 10 && now.accessLength > 15 && now.accessR > 0.5 && now.depth < 9 && now.width < 6, 'every edge drags: ' + JSON.stringify(now));
  const part = await page.locator('[data-k="tv-part"] rect').boundingBox();
  await page.mouse.move(part.x + part.width / 2, part.y + part.height / 2); await page.mouse.down(); await page.mouse.move(part.x + part.width / 2 + 15, part.y + part.height / 2 + 4); await page.mouse.up(); await settle(200);
  const moved = (await state()).neck.truss; assert(moved.adjAt > 0.5 && moved.adjDeep > 5.6, 'the adjuster itself drags');
  await page.screenshot({ path: path.join(out, 'truss-view.png') });
  await page.locator('button:has-text("Whole channel")').click(); await settle(200);
  const len0 = moved.length; await pull('length', 15, 0); assert((await state()).neck.truss.length < len0 - 3, 'the far end drags in the whole view');
  await tab("3D"); await settle(1500); await page.locator('[data-k="look-rod"]').click(); await settle(500);
  assert(!(await page.locator('#v3-board').isChecked()), 'the 3D view takes the fretboard off to show the channel');
  await page.screenshot({ path: path.join(out, 'truss-3d.png') });
  await tab('Drawing'); await page.locator('button:has-text("Done: back to the drawing")').click(); await settle(300);
  assert(await page.locator('.stage [data-k="truss-part"]').count() === 1, 'and the adjuster is on the drawing');
  await sec.locator('.seg button:text-is("Not shown")').click(); await setField('#tr-width', '6 mm'); await setField('#tr-depth', '9 mm'); await setField('#tr-length', '400 mm'); await setField('#tr-from', '12 mm'); await setField('#tr-aw', '10 mm'); await setField('#tr-al', '30 mm'); await setField('#tr-ad', '11 mm'); await setField('#tr-ar', '0 mm');
  await setField('#tr-depth', '30 mm'); await settle(1800);
  assert(/cuts through the back of the neck/.test(await page.locator('aside.rail').evaluate((el) => el.textContent)), 'a channel deeper than the neck is an error');
  await setField('#tr-depth', '9 mm'); await settle(900);
  const t1 = (await state()).neck.truss;
  assert(t1.on && t1.adjust === 'head' && Math.abs(t1.width - 6) < 1e-6 && Math.abs(t1.depth - 9) < 1e-6 && Math.abs(t1.length - 400) < 1e-6 && Math.abs(t1.fromNut - 12) < 1e-6 && Math.abs(t1.accessLength - 30) < 1e-6, 'the sizes are stored as typed');
  fs.writeFileSync(path.join(dl, 'truss-design.json'), JSON.stringify(await state()));
  await tab('3D'); await settle(1200);
  await openCnc();
  const dlg = page.locator('.dialog[aria-label="Files for CNC and 3D models"]');
  await dlg.locator('.seg[aria-label="Units in the files"] button:has-text("Millimeters")').click();
  assert(/A file for the neck holds the truss rod channel and the pocket for its adjuster/.test(await dlg.innerText()), 'the dialog says the neck has its own file');
  await dlg.locator('button:has-text("Save CNC vectors (.zip)")').scrollIntoViewIfNeeded();
  const pack = await saveDownload(() => dlg.locator('button:has-text("Save CNC vectors (.zip)")').click());
  fs.renameSync(pack, path.join(dl, 'truss-cnc-pack.zip'));
  await page.keyboard.press('Escape');
  await tab('Drawing'); await openSec('neck');
  await sec.locator('label:has-text("Truss rod channel") input[type=checkbox]').uncheck(); await settle(900);
  assert(await page.locator('.stage [data-k="truss"]').count() === 0, 'switched off, it leaves the drawing');
  return `6 x 9 x 400 mm channel, 12 mm from the nut, with a 10 x 30 x 11 mm pocket; pack ${Math.round(fs.statSync(path.join(dl, 'truss-cnc-pack.zip')).size / 1024)} KB`;
});

await step('controls are real parts on plates: a T-style plate, a loaded SVG and a drawn pickguard carry their parts, the routs follow, and what does not fit is named', async () => {
  const C = 'section[data-sec="controls"]', mark = await state();
  const back = async () => { for (let i = 0; i < 80; i++) { if (JSON.stringify(await page.evaluate(() => JSON.parse(localStorage.getItem('bcs.gd.design')))) === JSON.stringify(mark)) return; const u = page.locator('button[aria-label="Undo"]'); if (await u.isDisabled()) return; await u.click(); await settle(750); } };
  await openSec('controls');
  await addFrom('ctl-plates', '[data-k="plate-t"]');
  let d = await state();
  assert(d.plates.length === 1 && d.controls.length === 3 && d.controls.every((c) => c.mount === d.plates[0].id), 'the plate comes with its three parts');
  assert(d.cavities.length === 1 && d.cavities[0].shape === 'follow' && d.cavities[0].side === 'top', 'and a rout in the top that follows them');
  assert(!(await findings()).some((x) => x.level === 'warn'), 'everything fits as it comes');
  // the plate is dragged by its face, and its parts go with it
  const p0 = d.plates[0], c0 = d.controls[2], grab = { x: p0.x + 13, y: p0.y - 30 };
  await dragWorld(grab, { x: grab.x + 4, y: grab.y - 6 });
  d = await state();
  near(d.plates[0].x - p0.x, 4, 0.7, 'plate x'); near(d.controls[2].x - c0.x, d.plates[0].x - p0.x, 1e-6, 'its part went along'); near(d.controls[2].y - c0.y, d.plates[0].y - p0.y, 1e-6, 'its part went along');
  // a part dragged by its body, seen through the plate; its exact place can be typed
  const pot = d.controls[2];
  await dragWorld({ x: pot.x + 9, y: pot.y }, { x: pot.x + 9, y: pot.y + 10 });
  d = await state(); near(d.controls[2].y, pot.y + 10, 0.8, 'dragged'); assert(d.plates[0].y < p0.y, 'the plate stayed');
  assert(await page.locator('[data-k="spacing"] text').count() >= 2, 'the distance to its neighbors is on the drawing');
  await setField('#ct-y', '-90 mm'); d = await state(); near(d.controls[2].y, -90, 1e-6, 'typed');
  // a deeper part makes a following rout deeper; one that is too deep for the body is refused in words
  const deep = () => page.locator(`${C} .card[data-card="cavity"] .s`).first().innerText();
  const was = await deep(); await setField('#ct-depth', '40 mm'); await settle(300);
  assert(await deep() !== was, 'the rout got deeper: ' + was + ' to ' + await deep());
  assert(await page.locator('[data-k="part-cut"]').count() === 1 && /under it/.test(await page.locator('[data-k="part-cut-words"]').innerText()), 'the part is shown cut through the middle');
  await setField('#ct-depth', '50 mm'); await settle(700);
  assert((await findings()).some((x) => /Pot is .* too deep/.test(x.title)), 'too deep for the body: ' + (await findings()).map((x) => x.title).join('; '));
  assert(await page.locator('.stage [data-bad="1"]').count() === 1, 'and marked on the drawing');
  // 3D: the plate can be lifted off
  await tab('3D'); await settle(900);
  assert(await page.locator('#v3-plate').isChecked(), 'a switch for the plate'); await page.locator('#v3-plate').uncheck(); await settle(400); await page.locator('#v3-plate').check();
  await tab('Drawing');
  await back(); d = await state(); assert(JSON.stringify(d) === JSON.stringify(mark), 'undone');

  // a plate drawn elsewhere: 90 x 50 mm, two pot holes, a switch slot, four screws
  const svg = '<svg xmlns="http://www.w3.org/2000/svg" width="50mm" height="90mm" viewBox="0 0 50 90"><rect width="50" height="90" rx="4"/><circle cx="25" cy="50" r="4.8"/><circle cx="25" cy="76" r="4.8"/><rect x="24" y="8" width="2" height="26"/><circle cx="4" cy="4" r="1.7"/><circle cx="46" cy="4" r="1.7"/><circle cx="4" cy="86" r="1.7"/><circle cx="46" cy="86" r="1.7"/></svg>';
  await page.setInputFiles('[data-k="plate-input"]', { name: 'my plate.svg', mimeType: 'image/svg+xml', buffer: Buffer.from(svg) });
  await waitToast(/Added my plate: .* with 6 round holes and 1 other opening/);
  d = await state(); assert(d.plates[0].holes.length === 6 && d.plates[0].cutouts.length === 1, 'its holes came with it');
  assert(d.plates[0].holes.filter((h) => h.d > 5).every((h) => h.y < 0), 'the right way up');
  const kept = d.controls.length; await page.click('[data-k="plate-parts"]'); d = await state();
  assert(d.controls.length === kept + 3 && d.controls.filter((c) => c.type === 'blade').length === 1, 'two pots and a blade switch in its holes');
  await page.click('[data-k="plate-rout"]'); d = await state(); assert(d.cavities.some((c) => c.follow === d.plates[0].id), 'a rout for them');
  await page.setInputFiles('[data-k="plate-input"]', { name: 'open.svg', mimeType: 'image/svg+xml', buffer: Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" width="50mm" height="90mm" viewBox="0 0 50 90"><path d="M0 0L20 0L20 20"/></svg>') });
  await waitToast(/No closed outline was found/);
  await back();

  // a pickguard around everything, reshaped by its points; the rout turned into points as well
  await addFrom('ctl-plates', '[data-k="plate-around"]'); d = await state();
  assert(d.controls.every((c) => c.mount === d.plates[0].id) && !d.cavities.some((c) => c.side === 'back'), 'the controls hang from it and the back cavity gives way to a top rout');
  await page.click('[data-k="plate-reshape"]'); await settle(300);
  assert(await page.locator('.stage [data-k="node"]').count() === d.plates[0].outline.nodes.length, 'its points are on the drawing');
  const p1 = d.plates[0], n1 = p1.outline.nodes[2], at = { x: p1.x + n1.x, y: p1.y + n1.y };
  await dragWorld(at, { x: at.x + 5, y: at.y - 4 }, { alt: true }); d = await state();
  near(d.plates[0].outline.nodes[2].x, n1.x + 5, 0.8, 'point x'); near(d.plates[0].outline.nodes[2].y, n1.y - 4, 0.8, 'point y');
  assert(JSON.stringify(d.outline) === JSON.stringify(mark.outline), 'the body did not change');
  await page.locator(`${C} .card[data-card="cavity"] .head`).first().click();
  await page.selectOption('#cv-shape', 'free'); await settle(200); d = await state();
  assert(d.cavities[0].shape === 'free' && d.cavities[0].outline.nodes.length > 3, 'a drawn rout');
  assert(await page.locator('.stage [data-k="node"]').count() === d.cavities[0].outline.nodes.length, 'with its own points on the drawing');

  // wires: a channel from the controls to the pickups, dragged by its end
  assert((await findings()).some((x) => /No path for the wires/.test(x.title)), 'no path yet');
  await page.click('[data-k="add-channel"]'); d = await state(); const ch = d.channels[0], end = ch.pts[1];
  await dragWorld(end, { x: end.x, y: end.y + 120 }); d = await state(); near(d.channels[0].pts[1].y, end.y + 120, 0.8, 'its end moved'); near(d.channels[0].pts[0].y, ch.pts[0].y, 1e-6, 'its other end did not');

  // and out to the files: a pattern for the pickguard, and its own vector file
  await tab('Templates'); await settle(900);
  assert(await page.locator('text=Pickguard pattern').count() >= 1, 'a pattern sheet');
  await tab('3D'); await settle(700); await openCnc(); await settle(500);
  const zip = await saveDownload(() => page.locator('.dialog button:has-text("vectors")').first().click());
  assert(fs.readFileSync(zip).includes('-cnc-plate1.dxf'), 'a file for the pickguard');
  // kept beside the design it came from, for tools/check_exports.py
  fs.mkdirSync(path.join(dl, 'plates'), { recursive: true }); fs.renameSync(zip, path.join(dl, 'plates', 'plates.zip')); fs.writeFileSync(path.join(dl, 'plates', 'design.json'), JSON.stringify(await state()));
  await page.keyboard.press('Escape'); await tab('Drawing'); await back();
});

await step('the template preview zooms with the wheel, pans with a drag and refits on double-click', async () => {
  await tab('Templates'); await settle(800);
  const vb = () => page.locator('.sheetwrap svg').evaluate((el) => el.getAttribute('viewBox').split(' ').map(Number));
  const v0 = await vb();
  const r = await page.locator('.sheetwrap svg').boundingBox();
  await page.mouse.move(r.x + r.width / 2, r.y + r.height / 2);
  await page.mouse.wheel(0, -500); await settle(300);
  const v1 = await vb();
  assert(v1[2] < v0[2] * 0.6, `zoomed in: view width ${v0[2].toFixed(0)} -> ${v1[2].toFixed(0)} mm`);
  await page.mouse.down(); await page.mouse.move(r.x + r.width / 2 + 80, r.y + r.height / 2 + 40, { steps: 4 }); await page.mouse.up(); await settle(200);
  const v2 = await vb();
  assert(v2[0] < v1[0] - 5 && v2[1] < v1[1] - 2, 'panned');
  await page.mouse.dblclick(r.x + r.width / 2, r.y + r.height / 2); await settle(300);
  const v3 = await vb();
  assert(Math.abs(v3[2] - v0[2]) < 1e-6 && Math.abs(v3[0] - v0[0]) < 1e-6, 'double-click shows everything again');
});

await step('the words on the templates can be changed, added and dragged; the logo is not among them', async () => {
  await page.keyboard.press('Escape'); await tab('Templates'); await settle(1200);
  await page.locator('rect[data-k="words"][data-sheet="top"][data-id="NECK POCKET"]').click(); const box = page.locator('.wordspanel .word.on input').first();
  assert(await box.inputValue() === 'NECK POCKET', 'the panel opens at the words that were clicked'); await box.fill('Heel here'); await box.press('Enter'); await settle(1500);
  let t = (await state()).tooling.text; assert(Object.values(t.edits.top)[0] === 'Heel here', JSON.stringify(t.edits));
  await page.click('[data-k="add-text"]'); await settle(1500); const mine = page.locator('.wordspanel .word.on textarea'); await mine.fill('For Sam'); await mine.press('Enter'); await settle(1500);
  const r = await page.locator('rect[data-k="own-text"]').boundingBox(); await page.mouse.move(r.x + r.width / 2, r.y + r.height / 2); await page.mouse.down(); await page.mouse.move(r.x + 20, r.y - 20, { steps: 4 }); await page.mouse.up(); await settle(1500);
  const was = (await state()).tooling.text.added[0]; assert(was.text === 'For Sam' && was.y > -200, JSON.stringify(was)); await page.screenshot({ path: path.join(out, 'template-words.png') });
  assert(!/black chapel/i.test(await page.locator('.wordspanel').innerText()), 'the logo cannot be edited');
  await page.locator('.wordspanel [data-k="own-line"] button:has-text("Remove")').click(); await settle(900); await page.click('[data-k="words-back"]'); await settle(900);
  t = (await state()).tooling.text; assert(!t.added.length && !Object.keys(t.edits).length, 'all back as it was'); await page.click('[aria-label="Close the words"]'); await tab('Drawing');
  return `moved to ${was.x.toFixed(0)}, ${was.y.toFixed(0)}`;
});

await step('a pickup can take the Roswell rout, and a single coil hangs from the pickguard by two screws', async () => {
  await page.keyboard.press('Escape'); await tab('Drawing'); const was = await state(); await openSec('pickups'); const p = was.pickups.find((q) => q.type === 'strat');
  await page.locator('[data-grp="pickups-list"] .card .head').nth(was.pickups.indexOf(p)).click(); await page.selectOption('[data-k="pickup-rout"]', 'roswell'); await settle();
  let q = (await state()).pickups.find((x) => x.id === p.id); assert(q.rout === 'roswell', 'chosen'); near(q.depth, (11 / 16) * 25.4, 1e-6, 'its printed depth');
  await page.screenshot({ path: path.join(out, 'pickup-rout.png') }); await page.selectOption('[data-k="pickup-rout"]', ''); await settle(); q = (await state()).pickups.find((x) => x.id === p.id); assert(q.rout === null && Math.abs(q.depth - 19.05) < 1e-6, 'and back');
});

await step('add-on templates for another pickup and another bridge, on the same dowels; contours add slots to scribe through', async () => {
  await tab('Drawing'); await openSec('routing');
  const spots = () => page.locator('.stage [data-k="reg"] circle').evaluateAll((l) => l.map((c) => [+c.getAttribute('cx'), +c.getAttribute('cy')]).join());
  const was = await spots(), place = await page.locator('#addon-place option').allTextContents();
  assert(place.join('|') === 'Neck pickup|Middle pickup|Bridge pickup', 'places: ' + place.join('|'));
  await page.selectOption('#addon-place', { label: 'Middle pickup' }); await page.selectOption('#addon-pickup', 'p90');
  assert(await spots() === was, 'the dowels stay where they were');
  await page.selectOption('#addon-bridge', 'tom');
  const d = await state(); assert(d.tooling.extras.map((e) => e.type).join() === 'p90,tom', 'two add-ons');
  const loops = () => page.locator('.sheetwrap svg path[stroke="var(--ghost)"]').count();
  await tab('Templates'); await settle(1500);
  const names = await page.locator('.sheetwrap svg text').allTextContents(), before = await loops();
  assert(names.length === 5 && /middle pickup, add-on$/.test(names[3]) && /add-on$/.test(names[4]), 'sheets: ' + names.join('|'));
  await page.screenshot({ path: path.join(out, 'templates-addons.png') });
  const belly = page.locator('section[data-sec="body"] label.check:has-text("Belly cut") input');
  // the belly cut turned on, or off if it was on already, and then put back
  await openSec('body'); const on = await belly.isChecked(); await belly.setChecked(!on);
  await tab('Templates'); await settle(1500); const more = ((await loops()) - before) * (on ? -1 : 1); assert(more >= 5, `the belly cut has ${more} slots`);
  await openSec('body'); await belly.setChecked(on);
  await openSec('routing');
  for (let i = 0; i < 2; i++) await page.locator('[data-k="addon"] button').first().click();
  assert((await state()).tooling.extras.length === 0, 'removed');
  await tab('Drawing');
  await page.click('.facepick button:text-is("Front")'); // turning the belly cut on had turned the drawing to the back
});

await step('a design saves to a file and opens again exactly; a wrong file is refused', async () => {
  await page.locator('.top input.name').fill('Test Guitar One');
  await page.locator('.top input.name').blur();
  const before = await state();
  await page.click('.menuwrap > button');
  files.design = await saveDownload(() => page.click('.menu button:has-text("Save this design")'));
  assert(path.basename(files.design) === 'test-guitar-one.bcguitar', 'file name from the design name: ' + path.basename(files.design));
  // change things, then open the saved file
  await openSec('neck');
  await page.selectOption('#neck-preset', 'tele21');
  await page.setInputFiles('.top input[type=file]', files.design);
  await waitToast(/Opened Test Guitar One/);
  const after = await state();
  assert(JSON.stringify(after) === JSON.stringify(before), 'opened design equals the saved one');
  await page.setInputFiles('.top input[type=file]', { name: 'other.json', mimeType: 'application/json', buffer: Buffer.from('{"schema":"something/else"}') });
  await waitToast(/not a Guitar Designer file/);
  assert(JSON.stringify(await state()) === JSON.stringify(before), 'design untouched by the refused file');
});

await step('a Fretboard Designer build file sets scale, frets, nut and compensation', async () => {
  const fb = { schema: 'blackchapel.fretboard/v1', units: 'in', params: { scaleTreble: 24.75, scaleBass: 24.75, scaleMode: 'single', numFrets: 24, nutSpread: 1.4, overhangBass: 0.14, overhangTreble: 0.14, compTreble: 0.04, compBass: 0.1 } };
  const before = await state();
  await openSec('neck');
  await page.setInputFiles('section[data-sec="neck"] input[type=file]', { name: 'board.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(fb)) });
  await waitToast(/Scale, frets, nut and compensation loaded/);
  const d = await state();
  near(d.neck.scale, 24.75 * 25.4, 1e-6, 'scale'); assert(d.neck.frets === 24, 'frets');
  near(d.strings.nutSpread, 1.4 * 25.4, 1e-6, 'nut spread'); near(d.neck.nutWidth, 1.68 * 25.4, 1e-6, 'nut width');
  near(d.compensation.treble, 0.04 * 25.4, 1e-6, 'treble comp'); near(d.compensation.bass, 0.1 * 25.4, 1e-6, 'bass comp');
  near(d.neck.scale - d.neck.nutToHeel, before.neck.scale - before.neck.nutToHeel, 1e-6, 'heel stays the same distance from the bridge');
  assert(d.neck.preset === 'custom', 'neck marked custom');
  assert(d.neck.nut.thickness === 0 && await page.locator('.stage [data-k="nut"]').count() === 1 && await page.locator('[data-k="nut-note"]').count() === 0, 'a file with no nut thickness leaves the starting nut, and room for it');
  await page.click('button[aria-label="Undo"]');
  assert(JSON.stringify((await state()).neck) === JSON.stringify(before.neck), 'undo restores the neck');
  // the nut, in the Fretboard Designer's own field names: flush end first, then a zero fret with a shelf
  const load = async (extra) => { await page.setInputFiles('section[data-sec="neck"] input[type=file]', { name: 'board.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify({ ...fb, params: { ...fb.params, ...extra } })) }); await waitToast(/the nut is drawn at its thickness/); return state(); };
  const flush = await load({ nutThickness: 0.125, nutMount: 'flush', zeroFret: false, nutZeroGap: 0.0625, spaceBeforeNut: 0.3 });
  near(flush.neck.nut.thickness, 3.175, 1e-6, 'nut thickness'); near(flush.neck.nut.gap, 0, 1e-9, 'no zero fret, no gap'); near(flush.neck.nut.boardPast, 3.175, 1e-6, 'the board ends at the back of the nut');
  assert(await page.locator('.stage [data-k="nut"]').count() === 1 && await page.locator('.stage [data-k="board-past-nut"]').count() === 1, 'the nut and the end of the fretboard are on the drawing');
  const box = await page.locator('.stage [data-k="nut"]').boundingBox(), sc = (await view()).s;
  // (the box on screen includes the 1 px line around the nut)
  near((box.height - 1) / sc, 3.175, 0.4, 'the nut is drawn at its thickness'); near((box.width - 1) / sc, 1.68 * 25.4, 0.6, 'and as wide as the neck at the nut');
  assert(/Nut: 0\.125 in thick, its front face on the nut line/.test(await page.locator('[data-k="nut-note"]').innerText()), 'the panel says what was loaded');
  const shelf = await load({ nutThickness: 0.125, nutMount: 'shelf', zeroFret: true, nutZeroGap: 0.0625, spaceBeforeNut: 0.3 });
  near(shelf.neck.nut.gap, 0.0625 * 25.4, 1e-6, 'behind the zero fret'); near(shelf.neck.nut.boardPast, 0.3 * 25.4, 1e-6, 'the board runs on to its shelf'); assert(shelf.neck.nut.mount === 'shelf' && shelf.neck.nut.zeroFret, 'shelf, zero fret');
  assert(/behind the zero fret/.test(await page.locator('[data-k="nut-note"]').innerText()) && /leaving a shelf behind the nut/.test(await page.locator('[data-k="nut-note"]').innerText()), 'the panel describes the zero fret and the shelf');
  await page.locator('[data-k="nut-note"] button:has-text("Reset the nut")').click(); await settle(600);
  assert(await page.locator('[data-k="nut-note"]').count() === 0 && (await state()).neck.nut.thickness === 0, 'the nut can be put back to its start');
  for (let i = 0; i < 3; i++) await page.click('button[aria-label="Undo"]');
  assert(JSON.stringify((await state()).neck) === JSON.stringify(before.neck), 'undo restores the neck again');
});

await step('a fretboard file whose drawing does not match its settings is drawn as the file has it, the neck takes its width, and the line under the drawing reports the fit', async () => {
  const before = await state(), mm = before.units === 'mm', len = (inches) => (mm ? (inches * 25.4).toFixed(3) : String(inches));
  await openSec('bridge');
  await page.selectOption('#bridge-type', 'hipshot'); await settle(500);
  const start = await state();
  await openSec('neck');
  // (one fret line in the file is moved, as a file another version wrote might have it: such a file is kept, not re-worked)
  const odd = JSON.parse(fs.readFileSync(new URL('./fixtures/fretboard-default.json', import.meta.url), 'utf8')); for (const e of ['left', 'right']) odd.geometry.frets[4][e].y += 0.01;
  await page.setInputFiles('section[data-sec="neck"] input[type=file]', { name: 'odd.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(odd)) });
  await waitToast(/Fretboard loaded: its frets, slots, inlays and nut are drawn as the file has them.*kept as the file drew it/s);
  assert((await state()).board === null, 'and it is not one to change here');
  let d = await state();
  assert(d.fretboard && d.fretboard.frets === 22 && d.fretboard.fretLines.length === 22, 'the fretboard is stored in the design');
  near(d.neck.nutWidth, 1.611 * 25.4, 0.02, 'nut width from the file'); near(d.neck.heelWidth, 2.107 * 25.4, 0.02, 'heel width from the file'); near(d.neck.back.board, 6.35, 1e-6, 'board thickness from the file');
  assert(await page.locator('.stage [data-k="fret-slot"]').count() === 22, 'twenty-two slots drawn');
  assert(await page.locator('.stage [data-k="inlay"]').count() === 10, 'ten dots drawn');
  // a dot is drawn at its true size, and the 12th slot at the file's own distance from the nut
  const sc = (await view()).s, dot = await page.locator('.stage [data-k="inlay"]').first().boundingBox();
  near((dot.width - 1) / sc, 0.25 * 25.4, 0.5, 'a 1/4 in dot');
  const slot = await page.locator('.stage [data-k="fret-slot"]').nth(11).boundingBox(), want = await toScreen(0, d.neck.scale - d.fretboard.fretLines[11][2]);
  near(slot.y + slot.height / 2, want.y, 1.5, 'the 12th slot is where the file puts it'); near(slot.x + slot.width / 2, want.x, 1.5, 'and centered on the neck');
  near(d.fretboard.fretLines[11][2], d.neck.scale / 2, 0.05, 'which is half the scale from the nut');
  const note = await page.locator('[data-k="board-note"]').innerText();
  assert(/22 frets, slots .* wide; inlays: dots, and 10 side dots/.test(note) && /thick at its center/.test(note), 'the panel says what was read: ' + note);
  assert(await page.locator('#nk-boardPastHeel').isDisabled(), 'the fretboard\u2019s end is the file\u2019s, not a number to type');
  let f = await findings();
  assert(f.some((x) => x.level === 'ok' && /The neck and its fretboard are the same width/.test(x.title)), 'widths agree');
  assert(f.some((x) => x.level === 'ok' && /The bridge reaches the strings/.test(x.title)), 'the bridge reaches');
  assert(!f.some((x) => x.level === 'warn'), 'nothing to fix: ' + f.filter((x) => x.level === 'warn').map((x) => x.title).join('; '));
  const bar = (await page.locator('[data-k="fitbar"]').innerText()).replace(/\s+/g, ' ');
  assert(/^Nothing to fix/.test(bar) && /Frets 22/.test(bar) , 'the line under the drawing: ' + bar);
  // the numbers open the measurements, which hold the rest (with that column open the line itself has no room for the saddle height)
  assert(/Saddle height/.test(await page.locator('[data-k="fitbar"]').evaluate((e) => e.textContent)), 'the saddle height is on the line too');
  await page.click('.fitbar .nums');
  const measured = await page.locator('.rail').innerText();
  assert(/Fret tops above the body/.test(measured) && /Bridge adjusts from/.test(measured) && /Pocket depth/.test(measured), 'the measurements: ' + measured.replace(/\s+/g, ' ').slice(0, 200));
  await page.click('[data-k="fit-status"]');
  await page.screenshot({ path: path.join(out, 'fretboard.png') });
  // widen the heel by hand: the check fires, the line under the drawing says so, and one button puts it right
  await setField('#nk-heelWidth', len(2.1875)); await settle(900);
  f = await findings();
  assert(f.some((x) => x.level === 'warn' && /The neck is not as wide as its fretboard/.test(x.title)), 'the mismatch is found');
  const st = await page.locator('[data-k="fit-status"]').innerText();
  assert(/^\d+ to fix: /i.test(st), 'and shown under the drawing: ' + st + ' | ' + f.filter((x) => x.level === 'warn').map((x) => x.title).join('; '));
  await page.locator('[data-k="board-width"]').click(); await settle(900);
  near((await state()).neck.heelWidth, 2.107 * 25.4, 0.02, 'the button makes the neck as wide as the fretboard again');
  assert(!(await findings()).some((x) => x.level === 'warn') && await page.locator('[data-k="board-width"]').count() === 0, 'clean again, and the button is gone');
  // a different number of frets sets the file aside
  await setField('#nk-frets', '21'); await settle(900);
  assert(/set aside/.test(await page.locator('[data-k="board-note"]').innerText()) && await page.locator('.stage [data-k="fret-slot"]').count() === 0, 'with 21 frets the file is set aside and not drawn');
  assert((await findings()).some((x) => x.level === 'warn' && /The fretboard file no longer fits this guitar/.test(x.title)), 'and the checks say why');
  await setField('#nk-frets', '22'); await settle(900);
  assert(await page.locator('.stage [data-k="fret-slot"]').count() === 22, 'back at 22 frets it is drawn again');
  // a bridge that cannot be set low enough: said under the drawing, with what to change
  await openSec('bridge');
  await page.selectOption('#bridge-type', 'tom'); await settle(700);
  await setField('#sh-min', len(0.55)); await settle(900);
  d = await state();
  near(d.bridge.heights.min, 0.55 * 25.4, 0.01, 'his own lowest saddle height is stored');
  f = await findings();
  assert(f.some((x) => x.level === 'warn' && /The bridge cannot go low enough/.test(x.title)), 'out of reach: ' + f.map((x) => x.title).join('; '));
  assert(/to fix: The bridge cannot go low enough/.test(await page.locator('[data-k="fit-status"]').innerText()), 'shown under the drawing');
  assert(/This bridge cannot be set that low/.test(await page.locator('[data-k="fit-note"]').innerText()), 'and beside the numbers');
  const detail = await page.locator('.rail .find:has-text("cannot go low enough") .de').innerText();
  assert(/tilt the pocket back \d\.\d°/.test(detail) && /An angled pocket is not built here yet/.test(detail), 'the fix is spelled out: ' + detail);
  // the tick box for the bridge's heights
  await page.locator('.rail .find:has-text("how high this bridge adjusts") input[type=checkbox]').click(); await settle(900);
  assert(!(await findings()).some((x) => /how high this bridge adjusts/.test(x.title)) && typeof (await state()).verified.saddleRange === 'number', 'ticked, it leaves the list');
  // remove the fretboard
  await openSec('neck');
  await page.locator('[data-k="board-remove"]').click(); await settle(900);
  assert((await state()).fretboard === null && await page.locator('.stage [data-k="inlay"]').count() === 0, 'the fretboard can be removed');
  // back to where this step began
  for (let i = 0; i < 14 && JSON.stringify(await state()) !== JSON.stringify(start); i++) await page.click('button[aria-label="Undo"]');
  assert(JSON.stringify(await state()) === JSON.stringify(start), 'undo walks all of it back');
  if (JSON.stringify(start) !== JSON.stringify(before)) await page.click('button[aria-label="Undo"]');
  assert(JSON.stringify(await state()) === JSON.stringify(before), 'and the bridge');
});

// "It makes sense to combine it with the neck since they inform each other."
await step('a fretboard designed on the guitar and the neck are one: a change to either changes the other', async () => {
  const before = await state(), mm = before.units === 'mm', len = (inches) => (mm ? (inches * 25.4).toFixed(3) : String(inches));
  await openSec('neck');
  await page.click('.parts button:text-is("Fretboard")');
  await page.click('[data-k="board-start"]'); await settle(700);
  let d = await state();
  assert(d.board && d.fretboard && JSON.stringify(d.outline) === JSON.stringify(before.outline), 'it starts without moving the body');
  for (const k of ['scale', 'frets', 'nutWidth', 'heelWidth', 'nutToHeel']) near(d.neck[k], before.neck[k], 1e-9, 'the neck keeps its ' + k);
  assert(await page.locator('[data-k="boardview"] [data-k="fb-fret"]').count() === before.neck.frets, 'its own drawing is on screen');
  assert(!(await findings()).some((x) => /not as wide as its fretboard/.test(x.title)), 'the widths agree');
  // from the fretboard to the neck
  await setField('#fb-numFrets', '24'); await setField('#fb-scaleTreble', len(25)); await setField('#fb-overhangBass', len(0.15)); await settle(700);
  d = await state();
  assert(d.neck.frets === 24 && Math.abs(d.neck.scale - 635) < 1e-3, `the neck follows: ${d.neck.frets} frets, ${d.neck.scale} mm`);
  assert(d.neck.nutWidth > before.neck.nutWidth + 0.3, 'and it is wider at the nut');
  await openSec('neck'); await page.selectOption('#fb-inlayStyle', 'blocks'); await settle(700);
  // ... and to the drawing of the guitar
  await page.click('[data-k="board-close"]'); await settle(700);
  assert(await page.locator('.stage [data-k="fret-slot"]').count() === 24 && (await state()).fretboard.inlayStyle === 'blocks', 'the guitar shows it');
  // from the neck to the fretboard
  await openSec('neck');
  await setField('#nk-frets', '21'); await setField('#nk-heelWidth', len(2.25)); await setField('#nk-boardPastHeel', len(0.3)); await settle(900);
  d = await state();
  assert(d.board.numFrets === 21 && d.fretboard.fretLines.length === 21, 'the fretboard follows');
  near(d.neck.heelWidth, 2.25 * 25.4, 0.011, 'the heel asked for'); near(d.neck.boardPastHeel, 0.3 * 25.4, 0.011, 'the overhang asked for');
  assert(!(await findings()).some((x) => /not as wide as its fretboard|no longer fits/.test(x.title)), 'never out of step');
  await openSec('bridge'); await setField('#comp-b', len(0.12)); await settle(500);
  d = await state(); near(d.compensation.bass, 0.12 * 25.4, 0.011); near(d.board.compBass * (d.board.units === 'in' ? 25.4 : 1), 0.12 * 25.4, 0.011, 'the bridge’s compensation is the fretboard’s too');
  // its files, from the Export stage
  await page.click('[data-k="export"]'); await page.click('[data-k="out-board"]');
  const csv = fs.readFileSync(await saveDownload(() => page.click('[data-file="csv"]')), 'utf8');
  assert(csv.trim().split('\n').filter((l) => /^\d+,/.test(l)).length === 21, 'the fret table has 21 rows: ' + csv.slice(0, 80));
  await page.keyboard.press('Escape'); await tab('Drawing');
  for (let i = 0; i < 20 && JSON.stringify(await state()) !== JSON.stringify(before); i++) await page.click('button[aria-label="Undo"]');
  assert(JSON.stringify(await state()) === JSON.stringify(before), 'undo walks all of it back');
});

// "The angle should begin where the fretboard ends by default, including the space for the nut to rest, or further if specified."
await step('a fretboard that runs on past the nut carries the headstock with it, and the neck can stay level farther still', async () => {
  const before = await state(), IN = 25.4, len = (inches) => (before.units === 'mm' ? (inches * IN).toFixed(3) : String(inches));
  const begins = async () => { const t = await page.locator('section[data-sec="head"]').evaluate((el) => (el.textContent.match(/begins past the nut line\s*([\d.]+)\s*(in|mm)/) || []).slice(1)); return t[1] === 'in' ? t[0] * IN : +t[0]; };
  const level = async () => { const a = await page.locator('.stage [data-k="level"]').boundingBox(); return a.height / (await view()).s; };
  await openSec('head');
  near(await begins(), 3.175, 0.05, 'with no fretboard, room for a nut 1/8 in thick');
  await setField('#hs-nut', len(0.25)); await settle(500); near(await begins(), 0.25 * IN, 0.05, 'or for the nut typed in');
  await openSec('neck'); await page.click('.parts button:text-is("Fretboard")'); await page.click('[data-k="board-start"]'); await settle(700);
  await openSec('neck'); await page.click('[data-grp="fb-nut"] button:text-is("Further on")'); await setField('#fb-spaceBeforeNut', len(0.75)); await settle(700);
  await page.click('[data-k="board-close"]'); await openSec('head'); await settle(500);
  near(await begins(), 0.75 * IN, 0.05, 'the headstock begins where the fretboard ends'); near(await level(), 0.75 * IN, 1, 'and the drawing shows the neck level up to there');
  assert(await page.locator('#hs-nut').count() === 0, 'the nut is the fretboard’s now');
  await setField('#hs-level', len(0.5)); await settle(500);
  near(await begins(), 1.25 * IN, 0.05, 'farther on when asked'); near(await level(), 1.25 * IN, 1, 'on the drawing too');
  await tab('3D'); await settle(1200); await page.click('.viewopts button:has-text("Back of headstock")'); await settle(500);
  await page.screenshot({ path: path.join(out, 'nut-room.png') });
  await tab('Drawing');
  for (let i = 0; i < 20 && JSON.stringify(await state()) !== JSON.stringify(before); i++) await page.click('button[aria-label="Undo"]');
  assert(JSON.stringify(await state()) === JSON.stringify(before), 'undo walks all of it back');
});

// "if someone just needs a fretboard, they have that option to create one and export it exactly as the standalone site now does"
await step('a fretboard by itself: every file is the standalone Fretboard Designer’s, byte for byte', async () => {
  const before = await state();
  await page.click('.mode button:text-is("Fretboard only")'); await page.waitForSelector('[data-k="boardview"]');
  const p = async () => { await settle(200); return page.evaluate(() => JSON.parse(localStorage.getItem('bcs.gd.boardonly'))); };
  assert(JSON.stringify(E.computeDesign(await p())) === JSON.stringify(E.computeDesign(E.DEFAULTS)), 'it opens on the standalone page’s starting fretboard');
  // the smooth solid, made in the page by the same engine: these are the sizes the standalone page's files have
  await page.click('[data-k="fb-files"]');
  for (const [k, size, start] of [['smooth-step', 19783, 'ISO-10303-21;'], ['smooth-iges', 21627, '']]) {
    const f = fs.readFileSync(await saveDownload(() => page.click(`[data-file="${k}"]`), 90000), 'latin1');
    assert(f.length === size && f.startsWith(start), `${k}: ${f.length} characters`);
  }
  await page.keyboard.press('Escape');
  // seven strings, fanned, left-handed, metric
  await page.click('.top .seg[aria-label="Units"] button:text-is("mm")');
  await setField('#fb-numStrings', '7'); await page.click('button:text-is("Two (fanned)")'); await setField('#fb-scaleBass', '685.8'); await page.click('button:text-is("Left hand")');
  const now = await p(); assert(now.numStrings === 7 && now.scaleBass === 685.8 && now.handed === 'left' && now.units === 'mm', 'the settings took: ' + JSON.stringify(now).slice(0, 160));
  assert(await page.locator('[data-k="fb-string"]').count() === 7, 'seven strings drawn');
  await page.screenshot({ path: path.join(out, 'fretboard-only.png') });
  await page.click('[data-k="fb-files"]');
  const d = E.computeDesign(now);
  // (the expected files are made in this same browser: Node's own arithmetic can differ in the last digit of a sine)
  const src = 'data:text/javascript;base64,' + fs.readFileSync(new URL('../src/fretboard/engine.js', import.meta.url)).toString('base64');
  const want = await page.evaluate(async ({ src, now, writers }) => { const M = await import(src), q = M.computeDesign(now); return Object.fromEntries(Object.entries(writers).map(([k, code]) => [k, (0, eval)(code)(M, q, now)])); }, { src, now, writers: Object.fromEntries(Object.entries(WRITERS).map(([k, w]) => [k, w.toString()])) });
  for (const k of Object.keys(WRITERS)) assert(fs.readFileSync(await saveDownload(() => page.click(`[data-file="${k}"]`)), 'utf8') === want[k], k + ' is the standalone page’s file');
  const zip = fs.readFileSync(await saveDownload(() => page.click('[data-file="all"]')));
  assert(zip.subarray(0, 2).toString() === 'PK' && ['blackchapel-fretboard.dxf', 'blackchapel-fretboard-3D.dxf', 'BlackChapel_Fretboard3D.vgadget'].every((n) => zip.includes(n)), 'and all of them in one zip');
  await page.keyboard.press('Escape');
  await page.click('[data-k="fb-use"]'); await waitToast(/cannot go on a guitar here yet\. It has 7 strings/);
  // undo, and open again what was saved
  const saved = path.join(dl, 'blackchapel-fretboard.json');
  for (let i = 0; i < 4; i++) await page.click('button[aria-label="Undo"]');
  assert((await p()).numStrings === 6, 'undone');
  await page.setInputFiles('.top input[type=file]', saved); await waitToast(/Opened blackchapel-fretboard\.json/);
  assert(JSON.stringify(E.computeDesign(await p())) === JSON.stringify(d), 'the saved file opens as the same fretboard');
  await page.setInputFiles('.top input[type=file]', { name: 'x.json', mimeType: 'application/json', buffer: Buffer.from('{"schema":"blackchapel.guitar/v1"}') }); await waitToast(/whole guitar/);
  // one that fits goes on the guitar; the guitar was waiting as it was left
  await page.click('button[aria-label="Undo"]'); await setField('#fb-numFrets', '23');
  await page.click('[data-k="fb-use"]'); await waitToast(/The fretboard is on the guitar/);
  const g = await state(); assert(g.neck.frets === 23 && g.board.numFrets === 23 && g.name === before.name, 'on the guitar');
  await page.click('button[aria-label="Undo"]'); await settle(700);
  assert(JSON.stringify(await state()) === JSON.stringify(before), 'and Undo takes it off again');
  await page.click('.mode button:text-is("Fretboard only")'); await page.waitForSelector('[data-k="boardview"]');
  assert((await p()).numFrets === 23, 'the fretboard is still there too');
  await page.click('.mode button:text-is("Guitar or bass")'); await page.waitForSelector('.stages');
  await page.click('[data-k="fit-status"]').catch(() => {});
  if (!(await page.locator('.rail').count())) await page.click('[data-k="fit-status"]');
  await tab('Drawing');
});

// "the volute ... really needs some 3D granular controls ... It is essentially a U-shaped line with the bottom of the U representing the high spot"
await step('a volute can be shaped by dragging its U ridge in 3D', async () => {
  const before = await state(), pull = async (sel, dx, dy) => { const b = await page.locator(sel).first().boundingBox(), x = b.x + b.width / 2, y = b.y + b.height / 2; await page.mouse.move(x, y); await page.mouse.down(); for (let i = 1; i <= 4; i++) await page.mouse.move(x + (dx * i) / 4, y + (dy * i) / 4); await page.mouse.up(); await settle(700); };
  const pts = async () => (await state()).neck.head.ridge.points;
  await openSec('head');
  const hd = page.locator('section[data-sec="head"]'), had = before.neck.head.on;
  if (!had) await hd.locator('label:has-text("Headstock") input[type=checkbox], label:has-text("Headstock")').first().click();
  await page.locator('section[data-sec="head"] button:text-is("U ridge")').click(); await settle();
  await page.click('[data-k="volute-view"]'); await page.waitForSelector('[data-k="voluteview"]'); await settle(600);
  assert(await page.locator('[data-k="ridge"]').count() === 7, 'the center and three points up each arm');
  const p0 = await pts();
  await page.click('.viewopts button:text-is("Side")'); await settle(400); await pull('[data-k="lift"][data-i="0"]', 18, 0);
  const p1 = await pts(); assert(Math.abs(p1[0].out - p0[0].out) > 0.5 && p1[0].s === p0[0].s, `its arrow changes only the height: ${p0[0].out} to ${p1[0].out}`);
  await page.click('.viewopts button:text-is("Back")'); await settle(400); await pull('[data-k="ridge"][data-i="2"][data-side="r"]', -10, -20);
  const p2 = await pts(); assert(p2[2].s !== p1[2].s && Math.abs(p2[2].out - p1[2].out) < 0.011 && JSON.stringify(p2[0]) === JSON.stringify(p1[0]), 'a shoulder slides along and across');
  await pull('[data-k="ramp"][data-i="0"]', 0, 25); await pull('[data-k="cove"][data-i="0"]', 0, -25);
  const p3 = await pts(); assert(p3[0].ramp > p2[0].ramp && p3[0].cove > p2[0].cove, 'the foot of the ramp and the end of the cove');
  await page.fill('#rv-out', '6 mm'); await page.press('#rv-out', 'Enter'); await settle(500); assert((await pts()).some((q) => Math.abs(q.out - 6) < 0.01), 'or a typed number');
  await page.screenshot({ path: path.join(out, 'ridge.png') });
  await page.click('button:has-text("Done: back to the drawing")'); await settle(400); assert(await page.locator('.stage svg.draw').count() === 1);
  for (let i = 0; i < 20 && JSON.stringify(await state()) !== JSON.stringify(before); i++) await page.click('button[aria-label="Undo"]');
  assert(JSON.stringify(await state()) === JSON.stringify(before), 'undo walks all of it back');
});

// His fourteen points of 24 December 2026, as a builder meets them on the screen
await step('tremolos and other bridges bring their routs, and the 3D view stays where it was turned while the volute changes', async () => {
  const before = await state(); await openSec('bridge');
  assert(await page.locator('#bridge-type optgroup').count() === 6, 'the bridges are in six groups');
  for (const [k, n] of [['trem6', 3], ['floydRecessed', 5], ['evertune', 5], ['hipshot', 0]]) {
    await page.selectOption('#bridge-type', k); await settle(500);
    const got = await page.evaluate(() => document.querySelectorAll('.stage path[data-id="bridge"]').length); assert(got === n, `${k}: ${got} routs drawn, expected ${n}`);
  }
  await page.selectOption('#bridge-type', 'floydRecessed'); await settle(300);
  await page.screenshot({ path: path.join(out, 'floyd.png') });
  await tab('3D'); await settle(1200);
  const from = () => page.evaluate(() => document.querySelector('.stage canvas').dataset.from), c = await page.locator('.stage canvas').boundingBox(), x = c.x + c.width / 2, y = c.y + c.height / 2, a = await from();
  const pull = async (button, dx, dy) => { await page.mouse.move(x, y); await page.mouse.down({ button }); for (let i = 1; i <= 5; i++) await page.mouse.move(x + (dx * i) / 5, y + (dy * i) / 5); await page.mouse.up({ button }); await settle(200); return (await from()).split(' ').map(Number); };
  const b = await pull('left', 160, 40); assert(b[0] !== +a.split(' ')[0] && b[2] === +a.split(' ')[2], 'the left button turns it');
  const d = await pull('right', 90, -30); assert(d[0] === b[0] && d[1] === b[1] && d[3] !== b[3], 'the right button slides it');
  await page.mouse.wheel(0, -300); await settle(300); const seen = await from(); assert(+seen.split(' ')[2] < d[2], 'the wheel comes closer');
  await page.screenshot({ path: path.join(out, 'floyd3d.png') });
  await openSec('head');
  for (const v of ['Tongue', 'Smooth', 'U ridge']) { await page.locator(`section[data-sec="head"] button:text-is("${v}")`).click(); await settle(900); assert(await from() === seen, `the picture moved when ${v} was picked`); }
  await tab('Drawing'); await tab('3D'); await settle(900); assert(await from() === seen, 'and it is still there after a look at the drawing');
  await tab('Drawing');
  for (let i = 0; i < 20 && JSON.stringify(await state()) !== JSON.stringify(before); i++) await page.click('button[aria-label="Undo"]');
});

await step('bass pickups, more pots and switches, and starting pickguards are in their menus and work on the guitar', async () => {
  const before = await state(); await openSec('pickups');
  assert(!(await page.locator('[data-add="bassP"]').count()), 'a guitar is not offered bass pickups');
  await openSec('controls');
  await addFrom('ctl-parts', '[data-add="potPushPull"]'); await settle(400); near((await state()).controls.at(-1).depth, 25.4, 0.01, 'a push-pull pot at its depth');
  await page.click('button[aria-label="Undo"]');
  await addFrom('ctl-plates', '[data-guard="s"]'); await settle(700);
  const d = await state(); assert(d.plates.length === 1 && d.controls.every((c) => c.mount === d.plates[0].id), 'the controls hang from the new pickguard');
  assert(/not a copy of any maker/.test(await page.locator('[data-k="guard-note"]').innerText()), 'and it says what it is');
  await page.screenshot({ path: path.join(out, 'pickguard.png') });
  for (let i = 0; i < 20 && JSON.stringify(await state()) !== JSON.stringify(before); i++) await page.click('button[aria-label="Undo"]');
  assert(JSON.stringify(await state()) === JSON.stringify(before), 'undo walks all of it back');
});

await step('binding shows as a strip of its own; an acoustic’s numbers stay away until asked for; an SVG becomes the inlays', async () => {
  const before = await state(); await openSec('body');
  assert(await page.locator('[data-k="binding-strip"]').count() === 0);
  await page.locator('[data-grp="cont-binding"] input[type=checkbox]').first().click(); await settle(500);
  assert(await page.locator('.stage [data-k="binding-strip"]').count() === 1, 'the binding is drawn, not only its channel');
  await page.click('button[aria-label="Undo"]');
  await page.click('.mode button:text-is("Fretboard only")'); await page.waitForSelector('[data-k="boardview"]'); await settle(400);
  const groups = page.locator('.panel .gh h3 button[aria-expanded="false"]'); while (await groups.count()) await groups.first().click();
  const asks = () => page.locator('.panel label:has-text("Neck joins the body at fret")').count();
  assert(!(await page.locator('#fb-acoustic').isChecked()) && await asks() === 0, 'nothing asks where the neck joins');
  await page.click('#fb-acoustic'); await settle(300); assert(await asks() === 1, 'until it is asked for'); await page.click('#fb-acoustic');
  await page.selectOption('[data-grp="fb-inlays"] select', 'trapezoids'); await settle(300); await page.click('[data-grp="fb-inlays"] button:text-is("The nut")'); await settle(300);
  const p = () => page.evaluate(() => JSON.parse(localStorage.getItem('bcs.gd.boardonly'))); await settle(500); assert((await p()).inlayTrapFlip === true, 'the wide end can point to the nut');
  await page.selectOption('[data-grp="fb-inlays"] select', 'custom'); await settle(300);
  await page.setInputFiles('[data-k="inlay-input"]', { name: 'birds.svg', mimeType: 'image/svg+xml', buffer: Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" width="60mm" height="20mm" viewBox="0 0 60 20"><path d="M2 10 L10 2 L18 10 L10 7 Z"/><path d="M32 12 L44 3 L56 12 L44 9 Z"/></svg>') });
  await settle(900); assert(/2 shapes read from birds\.svg/.test(await page.locator('[data-k="own-inlays"]').innerText()), 'both shapes are read');
  assert((await p()).inlayArt.shapes.length === 2 && await page.locator('.inlayrow').count() > 6, 'and laid out along the board');
  await page.screenshot({ path: path.join(out, 'birds.png') });
  await page.selectOption('[data-grp="fb-inlays"] select', 'dots'); await settle(400);
  await page.click('.mode button:text-is("Guitar or bass")'); await page.waitForSelector('.stages'); await tab('Drawing');
  assert(JSON.stringify(await state()) === JSON.stringify(before), 'the guitar is as it was');
});

// "should also cut out around the body the same way and not run off ... If you drag it up into the horns, it should crop to their shape"
await step('a plate dragged off the body follows the body’s edge, inside its roundover', async () => {
  const before = await state();
  await openSec('controls');
  await addFrom('ctl-plates', '[data-k="plate-blank"]'); await settle(700);
  const box = () => page.evaluate(() => { const b = [...document.querySelectorAll('path[data-k="plate"]')].pop().getBBox(); return { x0: b.x, x1: b.x + b.width, w: b.width }; }), a = await box();
  const right = await page.evaluate(() => { const b = document.querySelector('path[data-k="outline"]:not([data-of])').getBBox(); return b.x + b.width; });
  await page.fill('#pl-x', `${right} mm`); await page.press('#pl-x', 'Enter'); await settle(700);
  const b = await box();
  assert(b.x1 < right - 2 + 0.01 && b.w < a.w - 5, `it stops ${(right - b.x1).toFixed(2)} mm inside the body’s widest place`);
  await page.click('#pl-body'); await settle(700); assert((await box()).x1 > right, 'and the switch lets it run off');
  for (let i = 0; i < 12 && JSON.stringify(await state()) !== JSON.stringify(before); i++) await page.click('button[aria-label="Undo"]');
  assert(JSON.stringify(await state()) === JSON.stringify(before), 'undo walks all of it back');
});

// "some sort of French curve like tools to get organic shapes when placing Bezier curves"
await step('drafting curves: lay one across an outline and the outline follows it; points settle onto one', async () => {
  const before = await state();
  await page.click('.zoomctl button.z'); await openSec('curves');
  await addFrom('curves', '[data-k="add-curve-circle"]'); await settle(300);
  const c = (await state()).curves[0]; assert(c.type === 'circle' && c.d === 120);
  await page.click('[data-grp="curves"] button:has-text("Only a guide")'); await settle(300);
  await dragWorld({ x: c.x, y: c.y }, { x: c.x + 25, y: c.y }); const c1 = (await state()).curves[0]; near(c1.x, c.x + 25, 0.6, 'dragged by its middle');
  assert(JSON.stringify((await state()).outline) === JSON.stringify(before.outline), 'a guide moves nothing by itself');
  await page.click('[data-k="curve-follow"]'); await settle(500);
  const said = await page.locator('[data-k="curve-said"]').innerText(); assert(/^Done/.test(said), said);
  const after = await state(), on = after.outline.nodes.filter((n) => Math.abs(Math.hypot(n.x - c1.x, n.y - c1.y) - 60) < 0.05).length; assert(on >= 2, `${on} points of the outline are on the circle`);
  await page.click('button[aria-label="Undo"]'); assert(JSON.stringify((await state()).outline) === JSON.stringify(before.outline), 'one undo brings the old edge back');
  // a point dragged near it settles exactly onto it
  const n = before.outline.nodes.map((q, i) => ({ ...q, i })).sort((p, q) => Math.hypot(p.x - c1.x, p.y - c1.y) - Math.hypot(q.x - c1.x, q.y - c1.y))[0];
  const ang = Math.atan2(n.y - c1.y, n.x - c1.x), to = { x: c1.x + 62 * Math.cos(ang), y: c1.y + 62 * Math.sin(ang) };
  const v = await toScreen(before.outline.nodes[0].x, before.outline.nodes[0].y); await page.mouse.click(v.x, v.y); await settle(300);
  await dragWorld(n, to); const q = (await state()).outline.nodes[n.i]; near(Math.hypot(q.x - c1.x, q.y - c1.y), 60, 0.02, 'settled onto the circle');
  await page.screenshot({ path: path.join(out, 'curves.png') });
  for (let i = 0; i < 12 && JSON.stringify(await state()) !== JSON.stringify(before); i++) await page.click('button[aria-label="Undo"]');
  assert(JSON.stringify(await state()) === JSON.stringify(before), 'undo walks all of it back');
  await page.keyboard.press('Escape');
});

// "as I drag it into contact, it rounds out that shape and then smoothly transitions past it ... and would spring back if I pull it back"
await step('a drafting curve pushes the outline as it is dragged in, the line springs back when it is pulled away, and the shape can be kept', async () => {
  const before = await state();
  await page.click('.zoomctl button.z'); await openSec('curves');
  await addFrom('curves', '[data-k="add-curve-circle"]'); await settle(300);
  const start = await state(), c = start.curves[0]; assert(JSON.stringify(start.outline) === JSON.stringify(before.outline), 'it starts clear of the body');
  await dragWorld({ x: c.x, y: c.y }, { x: c.x + 28, y: c.y });
  let d = await state(), q = d.curves[0]; const on = (o) => o.nodes.filter((n) => Math.abs(Math.hypot(n.x - q.x, n.y - q.y) - q.d / 2) < 0.05).length;
  assert(on(d.outline) >= 2, `${on(d.outline)} points of the outline lie on the circle`); assert(await page.locator('[data-k="restline"]').count() === 1, 'the line as it was shows dashed');
  await page.screenshot({ path: path.join(out, 'push.png') });
  await dragWorld({ x: q.x, y: q.y }, { x: c.x - 4, y: c.y }); d = await state();
  assert(JSON.stringify(d.outline) === JSON.stringify(before.outline), 'pulled away, the line is exactly as it was');
  await page.click('button[aria-label="Undo"]'); d = await state(); q = d.curves[0]; assert(on(d.outline) >= 2, 'one undo takes back one drag');
  const pushed = JSON.stringify(d.outline); await page.locator('[data-grp="curves"]').getByText('Circle', { exact: true }).click(); await page.click('[data-k="push-keep"]', { timeout: 7000 }); d = await state();
  assert(!d.curves.length && JSON.stringify(d.outline) === pushed, 'the curve is gone and the shape stays');
  for (let i = 0; i < 12 && JSON.stringify(await state()) !== JSON.stringify(before); i++) await page.click('button[aria-label="Undo"]');
  assert(JSON.stringify(await state()) === JSON.stringify(before), 'undo walks all of it back');
  await page.keyboard.press('Escape');
});

// "give it a small tab on end so it can be dragged out of the way while the point is still selected"
await step('the point menu keeps off the outline and drags out of the way by its tab with the point still picked', async () => {
  const before = await state(), n = before.outline.nodes[0];
  await page.click('.zoomctl button.z'); await openSec('shape'); const v = await toScreen(n.x, n.y); await page.mouse.click(v.x, v.y); await settle(300); await page.mouse.click(v.x, v.y); await settle(300);
  const clear = () => page.evaluate(() => { const b = document.querySelector('.pointbar').getBoundingClientRect(), o = document.querySelector('path[data-k="outline"]:not([data-of])'), m = o.getScreenCTM(), L = o.getTotalLength(); let d = 1e9; for (let i = 0; i < 1500; i++) { const p = o.getPointAtLength((L * i) / 1500), x = m.a * p.x + m.c * p.y + m.e, y = m.b * p.x + m.d * p.y + m.f; d = Math.min(d, Math.hypot(Math.max(b.left - x, 0, x - b.right), Math.max(b.top - y, 0, y - b.bottom))); } return d; });
  const d = await clear(); assert(d > 5, `${d.toFixed(0)} px from the line`);
  const a = await page.locator('.pointbar').boundingBox(), g = await page.locator('.pointbar .grip').boundingBox();
  await page.mouse.move(g.x + g.width / 2, g.y + g.height / 2); await page.mouse.down(); await page.mouse.move(g.x + 60, g.y + 90, { steps: 5 }); await page.mouse.up();
  const b = await page.locator('.pointbar').boundingBox(); assert(Math.hypot(b.x - a.x, b.y - a.y) > 60, 'it moved');
  assert(await page.locator('.pointbar button:has-text("Corner")').count() === 1, 'the point is still picked'); assert(JSON.stringify(await state()) === JSON.stringify(before), 'nothing in the design changed');
  await page.keyboard.press('Escape'); await page.keyboard.press('Escape');
});

// "wrap around the end of the fretboard whether it is curved or has squared off ends"
await step('the end of the fretboard can be square, rounded or curved, with the binding going round it', async () => {
  const before = await state();
  await openSec('neck'); await tab('Drawing');
  if (!(await page.locator('[data-grp="fb-end"]').count())) { const go = page.locator('[data-k="board-start"]'); assert(await go.count(), 'there is a way to design the fretboard here'); await go.first().click(); await settle(700); await openSec('neck'); }
  const at = '[data-grp="fb-end"]'; await page.click(`${at} button:has-text("Round corners")`); await settle(500);
  assert((await state()).board.endShape === 'round', 'rounded'); await page.click(`${at} button:has-text("Curved")`); await settle(500); assert((await state()).board.endShape === 'curve', 'curved');
  await page.screenshot({ path: path.join(out, 'board-end.png') });
  await page.click(`${at} button:has-text("Square")`); await settle(500); assert(!(await state()).board.endShape, 'square again');
  await page.click('section[data-sec="neck"] .seg button:text-is("Neck")');
  for (let i = 0; i < 12 && JSON.stringify(await state()) !== JSON.stringify(before); i++) await page.click('button[aria-label="Undo"]');
  assert(JSON.stringify(await state()) === JSON.stringify(before), 'undo walks all of it back');
});

// "a printable template with graph outlines ... draw their design on paper, then photograph and upload ... a vector tracing of it"
await step('the grid sheet: print it, bring a photo back at true size, trace the black line into the outline', async () => {
  const before = await state();
  await openSec('shape'); await addFrom('shape-ref', '[data-k="print-sheet"]');
  const [dl] = await Promise.all([page.waitForEvent('download'), page.click('[data-k="save-sheet"]')]); assert(/^guitar-grid-sheet-.*\.pdf$/.test(dl.suggestedFilename()), dl.suggestedFilename());
  const pdf = fs.readFileSync(await dl.path(), 'latin1'); assert((pdf.match(/MediaBox/g) || []).length === 6, 'six pages');
  await page.click('.dialog header .btn');
  const nodes = STARTERS.tstyle.outline.nodes, shot = photo(camera({}), [drawn(nodes)]), file = path.join(out, 'sheet-photo.jpg');
  const jpg = await page.evaluate(([b, w, h]) => { const c = document.createElement('canvas'); c.width = w; c.height = h; const s = atob(b), a = new Uint8ClampedArray(s.length); for (let i = 0; i < s.length; i++) a[i] = s.charCodeAt(i); c.getContext('2d').putImageData(new ImageData(a, w, h), 0, 0); return c.toDataURL('image/jpeg', 0.85).split(',')[1]; }, [Buffer.from(shot.rgba).toString('base64'), shot.w, shot.h]);
  fs.writeFileSync(file, Buffer.from(jpg, 'base64'));
  await page.setInputFiles('[data-k="sheet-photo"]', file); await page.waitForSelector('.photocheck');
  const said = await page.locator('[data-k="photo-said"]').innerText(); assert(/Found 10 of the 10/.test(said), said);
  await page.click('[data-k="use-photo"]'); await page.waitForSelector('[data-k="trace-ink"]'); await settle(300);
  await page.click('[data-k="trace-ink"]'); await waitToast(/Your line is now the body outline/);
  const d = await state(), truth = flattenNodes(nodes, true, 0.05), far = Math.max(...flattenNodes(d.outline.nodes, true, 0.1).filter((p) => p.y < 240).map((p) => distToPoly(p, truth).d));
  assert(far < 1.5, `within ${far.toFixed(2)} mm of the line drawn`); await page.screenshot({ path: path.join(out, 'traced.png') });
  // a photo with no sheet in it asks for the corners
  await page.click('button[aria-label^="Remove "]');
  await page.setInputFiles('[data-k="sheet-photo"]', path.join(out, 'push.png')); await page.waitForSelector('.photocheck'); assert(/could not all be found/.test(await page.locator('[data-k="photo-said"]').innerText()), 'it says the corners were not found');
  await page.click('.dialog header .btn');
  for (let i = 0; i < 12 && JSON.stringify(await state()) !== JSON.stringify(before); i++) await page.click('button[aria-label="Undo"]');
  assert(JSON.stringify(await state()) === JSON.stringify(before), 'undo walks all of it back');
  return `within ${far.toFixed(2)} mm`;
});

/* ------------------------------------------------------------------ finding your way around */
await step('Next and Back walk the eight stages in order, one stage on screen at a time, ending at the templates', async () => {
  const before = await state(), order = ['shape', 'neck', 'head', 'bridge', 'pickups', 'controls', 'body', 'routing'];
  const now = () => page.evaluate(() => [...document.querySelectorAll('section[data-sec]')].map((s) => s.dataset.sec).join());
  assert(await page.locator('.stages [data-stage]').evaluateAll((b) => b.map((x) => x.dataset.stage).join()) === order.join(), 'eight stages in order');
  await page.click('.stages [data-stage="shape"]');
  assert(await page.locator('[data-k="back"]').count() === 0, 'nothing before the first stage');
  for (const k of order.slice(1)) { await page.click('[data-k="next"]'); assert(await now() === k, `Next goes to ${k}, got ${await now()}`); }
  assert(await page.locator('[data-k="next"]').count() === 0, 'nothing after the last stage');
  assert(await page.locator('.tbar button:has-text("Save template pack")').count() === 1, 'the Export stage shows the templates');
  for (const k of order.slice(0, -1).reverse()) { await page.click('[data-k="back"]'); assert(await now() === k, `Back goes to ${k}, got ${await now()}`); }
  await page.click('[data-k="export"]'); assert(await now() === 'routing', 'the Export button opens the Export stage');
  await page.click('.stages [data-stage="shape"]'); await settle(300);
  assert(JSON.stringify(await state()) === JSON.stringify(before), 'looking around changes nothing in the design');
});

await step('picking a part on the drawing opens its stage; an explanation shows in its bubble; the checks column opens and closes', async () => {
  const d = await state(), pu = d.pickups[0];
  await page.click('.stages [data-stage="neck"]'); await tab('Drawing'); await page.click('.zoomctl button.z'); await settle(500);
  const p = await toScreen(pu.x || 0, pu.y); await page.mouse.click(p.x, p.y); await settle(300);
  assert(await page.locator('section[data-sec="pickups"]').count() === 1, 'a pickup opens the Pickups stage');
  await page.keyboard.press('Escape');
  await page.click('.stages [data-stage="neck"]');
  const i = page.locator('[data-grp="neck-size"] .tipwrap'), pop = i.locator('.pop');
  assert(!(await pop.isVisible()), 'the explanation is hidden at first');
  await i.locator('button').hover(); await settle(400);
  assert(await pop.isVisible() && (await pop.innerText()).length > 20, 'pointing at the i shows it');
  const b = await pop.boundingBox(), vw = page.viewportSize(); assert(b.x >= 0 && b.y >= 0 && b.x + b.width <= vw.width && b.y + b.height <= vw.height, 'and all of it is on the screen');
  await page.mouse.move(700, 400); await settle(400); assert(!(await pop.isVisible()), 'it goes away again');
  assert(await page.locator('.rail').count() === 1, 'the checks are open'); await page.click('[data-k="fit-status"]'); assert(await page.locator('.rail').count() === 0, 'the status under the drawing closes them');
  await page.click('[data-k="fit-status"]'); assert(await page.locator('.rail').count() === 1, 'and opens them');
});

await step('the build checks shrink to a thin bar; a new problem pops up beside it once, and the triangle counts it until it is fixed', async () => {
  const before = await state(), strip = page.locator('[data-k="strip"]'), news = page.locator('[data-k="strip-news"]');
  assert(await strip.count() === 0, 'no thin bar while the list is open');
  await page.click('[data-k="shrink"]');
  assert(await page.locator('.rail').count() === 0 && (await strip.boundingBox()).width <= 48, 'shrunk to a thin bar');
  const calm = await strip.getAttribute('aria-label'); assert(!/to fix/.test(calm) && /to confirm/.test(calm), 'nothing to fix yet: ' + calm);
  await settle(300); assert(await news.count() === 0, 'and nothing pops up');
  // a pot dragged off its rout: a real problem
  await page.click('.stages [data-stage="neck"]'); await tab('Drawing'); await page.click('.zoomctl button.z'); await settle(400);
  const c = before.controls[0]; await dragWorld({ x: c.x, y: c.y }, { x: c.x - 70, y: c.y }); await news.waitFor();
  const said = await news.innerText(); assert(/cavity|rout/i.test(said) && /See what to do/.test(said), 'the message names the problem: ' + said);
  assert(/^\D*\d+ to fix/.test(await strip.getAttribute('aria-label')) && await strip.locator('.tri.fix').count() === 1, 'a red triangle with its count is on the bar');
  const b = await news.boundingBox(), s = await strip.boundingBox(); assert(b.x + b.width <= s.x, 'the message sits beside the bar');
  await page.screenshot({ path: path.join(out, 'check-strip.png') });
  await news.locator('button[aria-label="Dismiss"]').click(); assert(await news.count() === 0, 'it can be dismissed'); assert(await strip.locator('.tri.fix').count() === 1, 'and the triangle stays');
  await strip.click(); assert(await page.locator('.rail .find.warn').count() >= 1, 'the bar opens the list');
  await page.click('[data-k="shrink"]'); await settle(500); assert(await news.count() === 0, 'a problem already seen in the list is not announced again');
  await page.click('button[aria-label="Undo"]'); await settle(900); assert(await strip.locator('.tri.fix').count() === 0, 'fixed, the triangle goes');
  await page.reload(); await page.waitForSelector('.app'); await settle(900); assert(await strip.count() === 1, 'still shrunk after a reload');
  await strip.click(); assert(await page.locator('.rail').count() === 1);
  assert(JSON.stringify(await state()) === JSON.stringify(before), 'the design is as it was');
});

await step('the sources dialog lists every built-in number with its basis', async () => {
  await page.click('.menuwrap > button');
  await page.click('.menu button:has-text("Where the numbers come from")');
  await page.waitForSelector('.dialog');
  const text = await page.locator('.dialog').innerText();
  for (const s of ['Warmoth', 'Fralin', 'Hipshot', 'StewMac', 'Gotoh', 'Wood Database', 'Not tested', 'Neck Angle Calculator', 'Fender-style hardtail', 'Blade switch', 'CTS']) assert(text.includes(s), 'mentions ' + s);
  await page.screenshot({ path: path.join(out, 'sources.png') });
  await page.click('.dialog button:has-text("Close")');
});

await step('work survives a reload', async () => {
  const before = await state();
  await page.reload();
  await page.waitForSelector('.app');
  await settle(900);
  assert(await page.inputValue('.top input.name') === 'Test Guitar One', 'name restored');
  assert(JSON.stringify(await state()) === JSON.stringify(before), 'design restored from browser storage');
});

await browser.close();

/* ------------------------------------------------------------------ small screens */
for (const [w, h, label] of [[400, 860, 'phone'], [820, 1180, 'tablet']]) {
  ({ page, browser, errors } = await open({ width: w, height: h }));
  await step(`${label} width (${w}px): no sideways scrolling, every view reachable`, async () => {
    for (const t of ['Drawing', '3D', 'Templates']) {
      await tab(t); await settle(900);
      const m = await page.evaluate(() => ({ sw: document.documentElement.scrollWidth, iw: window.innerWidth, bw: document.body.scrollWidth }));
      assert(m.sw <= m.iw && m.bw <= m.iw, `${t}: page is ${Math.max(m.sw, m.bw)}px wide in a ${m.iw}px window`);
      const st = await page.evaluate(() => { const r = document.querySelector('.stage').getBoundingClientRect(); return { w: r.width, h: r.height }; });
      assert(st.w >= w - 2 - 40 && st.h >= 240, `${t}: drawing area is ${st.w.toFixed(0)} × ${st.h.toFixed(0)}`);
      await page.screenshot({ path: path.join(out, `${label}-${t.toLowerCase()}.png`), fullPage: false });
    }
    await tab('Drawing');
    await page.click('[data-k="fit-status"]');
    const reach = await page.evaluate(() => { const p = document.querySelector('.panel'), r = document.querySelector('.rail'); return { p: !!p && p.getBoundingClientRect().height > 60, r: !!r && r.getBoundingClientRect().height > 60 }; });
    assert(reach.p && reach.r, 'controls and checks are on the page');
    await page.click('.mode button:text-is("Fretboard only")'); await settle(500);
    const wide = await page.evaluate(() => ({ sw: Math.max(document.documentElement.scrollWidth, document.body.scrollWidth), iw: window.innerWidth, d: document.querySelector('.bvdraw').getBoundingClientRect().height }));
    assert(wide.sw <= wide.iw && wide.d > 200, `the fretboard by itself fits too: ${wide.sw}px, drawing ${wide.d}px high`);
    await page.screenshot({ path: path.join(out, `${label}-fretboard.png`) });
  });
  await browser.close();
}

/* ------------------------------------------------------------------ the information bubbles */
({ page, browser, errors } = await open({ width: 1440, height: 900 }));
await step('bevel sections: a cutaway deeper than the rest, its ends and width dragged, blended in or a cut of its own with a line to reshape', async () => {
  await tab('Drawing'); await settle(300); await openSec('body');
  const S = async () => (await state()).body.bevelSections, sw = page.locator('section[data-sec="body"] label.check:has-text("Bevel around the top edge") input');
  if (!(await sw.isChecked())) await sw.check();
  await page.click('.zoomctl .z'); await settle(300);
  const had = (await S()).length;
  await addFrom('cont-sections', '[data-k="bsec-treble"]'); let s = (await S()).at(-1);
  assert((await S()).length === had + 1 && s.name === 'Treble cutaway' && s.join === 'blend' && s.a.x > 0 && s.b.x > 0, 'a section in the treble cutaway');
  assert(await page.locator('.stage [data-k="section"]').count() === 1 && await page.locator('.stage [data-k="bsec"][data-p="a"]').count() === 1, 'drawn, with its ends');
  await setField(`#bs-d-${s.id}`, '18 mm'); await setField(`#bs-w-${s.id}`, '24 mm'); s = (await S()).at(-1); near(s.drop, 18, 1e-6, 'its own depth');
  const pull = async (loc, dx, dy) => { const c = await loc.boundingBox(), x = c.x + c.width / 2, y = c.y + c.height / 2; await page.mouse.move(x, y); await page.mouse.down(); for (let k = 1; k <= 6; k++) await page.mouse.move(x + (dx * k) / 6, y + (dy * k) / 6); await page.mouse.up(); await settle(300); };
  // an end slides along the edge; the diamond sets the width
  const b0 = s.b, a0 = s.a, O = flattenNodes((await state()).outline.nodes, true, 0.05);
  await pull(page.locator('.stage [data-k="bsec"][data-p="a"]'), -5, 34); s = (await S()).at(-1);
  assert(Math.hypot(s.a.x - a0.x, s.a.y - a0.y) > 1.5 && s.b.x === b0.x && distToPoly(s.a, O).d < 0.1, `one end moved, still on the edge, the other did not: ${JSON.stringify([a0, s.a, b0, s.b, distToPoly(s.a, O).d])}`);
  await pull(page.locator('.stage [data-k="bsec"][data-p="w"]'), -4, 14); const w1 = (await S()).at(-1).width; assert(w1 > 25 && w1 < 60, `the diamond widened it: ${w1}`);
  await page.screenshot({ path: path.join(out, 'section-blend.png') });
  // a cut of its own, with a line to shape
  assert(await page.locator('[data-k="bsec-reshape"]').count() === 0, 'a blended one has no line of its own');
  await page.click('.card.sel .seg[aria-label="Beside the main bevel"] button:text-is("Separate cut")'); await settle(300);
  await page.click('[data-k="bsec-reshape"]'); await settle(300); s = (await S()).at(-1);
  assert(s.join === 'own' && s.line.nodes.length >= 4 && await page.locator('.stage [data-k="node"]').count() === s.line.nodes.length, 'its points are on the drawing');
  const k = 2, n0 = s.line.nodes[k]; await dragWorld(n0, { x: n0.x + 6, y: n0.y - 9 }, { alt: true }); let n1 = (await S()).at(-1).line.nodes[k]; near(n1.x, n0.x + 6, 0.8, 'point x'); near(n1.y, n0.y - 9, 0.8, 'point y');
  await setField(`#bs-pd-${s.id}`, '22 mm'); assert((await S()).at(-1).line.nodes[k].bd === 22, 'and its own depth');
  await page.screenshot({ path: path.join(out, 'section-own.png') });
  // a second one, shallow, at the tail
  await addFrom('cont-sections', '[data-k="bsec-any"]'); const t = (await S()).at(-1); await setField(`#bs-d-${t.id}`, '2 mm'); assert((await S()).length === had + 2, 'two of them');
  await tab('3D'); await settle(1800); await page.locator('.viewopts label.check input').first().uncheck().catch(() => {}); await settle(500); await page.screenshot({ path: path.join(out, 'section-3d.png') });
  await openCnc(); const dlg = page.locator('.dialog[aria-label="Files for CNC and 3D models"]'), words = await dlg.evaluate((e) => e.textContent);
  assert(/Treble cutaway: a bevel cut of its own/.test(words) && /Bevel section: the bevel changes to/.test(words), 'the save dialog names both');
  await page.keyboard.press('Escape'); await tab('Drawing');
});

await step('the back edge: a bevel of its own with its own line, and a section on the back, on the drawing’s back', async () => {
  await tab('Drawing'); await openSec('body'); const S = async () => (await state()).body.bevelSections || [], before = (await state()).body.edgeBevel, had = (await S()).length;
  await page.locator('[data-grp="cont-backbevel"] input[type="checkbox"]').first().check(); await setField('#bb-width', '13 mm'); await setField('#bb-drop', '5 mm');
  let b = (await state()).body; near(b.backBevel.width, 13, 1e-6, 'width on the back'); near(b.backBevel.drop, 5, 1e-6, 'depth on the back'); assert(JSON.stringify(b.edgeBevel) === JSON.stringify(before), 'the top keeps its own');
  assert(await page.locator('.stage [data-k="backline"]').count() >= 1, 'its line is drawn, dashed');
  if (!(await page.locator('.stage [data-k="node"]').count())) await page.click('[data-k="backbevel-line"]'); await settle(300); const dots = page.locator('.stage [data-k="node"]'), boxes = await dots.evaluateAll((all) => all.map((e) => { const r = e.getBoundingClientRect(); return { x: r.x + r.width / 2, y: r.y + r.height / 2 }; }));
  assert(boxes.length > 6, 'its points show'); const low = boxes.reduce((a, q) => (q.y > a.y ? q : a)), v = await view();
  assert((await view()).way === -1, 'and the drawing turned to the back for it');
  await page.keyboard.down('Alt'); await page.mouse.move(low.x, low.y); await page.mouse.down(); for (let k = 1; k <= 5; k++) await page.mouse.move(low.x, low.y - (6 * v.s * k) / 5); await page.mouse.up(); await page.keyboard.up('Alt'); await settle(300);
  b = (await state()).body; assert(b.backBevel.line && !b.edgeBevel.line, 'a point of the back line was dragged, and only the back has a drawn line');
  await page.screenshot({ path: path.join(out, 'back-line.png') });
  await addFrom('cont-sections', '[data-k="bsec-back-bass"]'); const s = (await S()).at(-1); assert((await S()).length === had + 1 && s.side === 'back', 'a section on the back');
  assert(await page.locator('.stage [data-side="back"]').count() >= 1, 'and it is drawn'); await page.click('.facepick button:text-is("Front")'); await settle(200); assert(await page.locator('.stage [data-side="back"]').count() === 0, 'but not on the front');
  await tab("3D"); await settle(1500); await page.click('.viewopts button:has-text("Back")'); await settle(600); await page.screenshot({ path: path.join(out, 'back-3d.png') });
  await openCnc(); const words = await page.locator('.dialog[aria-label="Files for CNC and 3D models"]').evaluate((e) => e.textContent); assert(/back edge/i.test(words), 'the save dialog names the back bevel');
  await page.keyboard.press('Escape'); await tab('Drawing');
});

const greenOnEdge = async () => page.evaluate(() => { // how far the green line strays from the body's own outline, on the screen
  const at = (p) => { const m = p.getScreenCTM(), L = p.getTotalLength(), n = Math.ceil(L); return Array.from({ length: n + 1 }, (_, i) => p.getPointAtLength((L * i) / n).matrixTransform(m)); };
  const g = at(document.querySelector('.stage [data-k="heel3"] path[data-k="green"]')), all = [...document.querySelectorAll('.stage svg.draw path')].filter((p) => !p.closest('[data-k="heel3"]')).map(at).filter((o) => o.length > 200);
  return Math.min(...all.map((o) => Math.max(...g.filter((_, i) => i % 9 === 0).map((p) => Math.min(...o.map((q) => Math.hypot(p.x - q.x, p.y - q.y)))))));
});
await step('the neck heel: green stays on the body’s edge, red is dragged and never tangles, and the screws’ washers sit at their own heights', async () => {
  await tab('Drawing'); await openSec('body'); const heel = async () => (await state()).body.heel, sw = page.locator('[data-grp="cont-heel"] input[type="checkbox"]').first();
  await sw.check(); await settle(500); let h = await heel(); assert(h.on && !h.line && (await view()).way === -1, 'switched on, and seen from the back'); await setField('#heel-d', '14 mm'); near((await heel()).drop, 14, 1e-6, 'its depth');
  assert((await greenOnEdge()) < 1.5, `green is the outline: ${await greenOnEdge()}`); const dots = page.locator('.stage [data-k="node"]'); assert(await dots.count() === 3, 'the red line has two ends and a middle');
  const spot = async (i) => { const q = await dots.nth(i).boundingBox(); return { x: q.x + q.width / 2, y: q.y + q.height / 2 }; }, pull = async (i, dx, dy) => { const p = await spot(i); await page.keyboard.down('Alt'); await page.mouse.move(p.x, p.y); await page.mouse.down(); for (let k = 1; k <= 5; k++) await page.mouse.move(p.x + (dx * k) / 5, p.y + (dy * k) / 5); await page.mouse.up(); await page.keyboard.up('Alt'); await settle(350); const q = await spot(i); return { x: q.x - p.x, y: q.y - p.y }; };
  let m = await pull(1, 14, 18); near(m.x, 14, 2, 'its middle goes with the pointer'); near(m.y, 18, 2, 'both ways'); h = await heel(); assert(h.line && !h.ends, `and only that is stored: ${JSON.stringify(h)}`);
  m = await pull(1, 0, -420); assert(m.y > -300, `pulled through the end of the body, it stops: ${m.y}`); assert(!(await page.locator('[data-grp="cont-heel"] .note').allTextContents()).some((t) => /no room|too tight/.test(t)), 'and nothing is broken'); await page.keyboard.press('Control+z'); await settle(300);
  const was = await heel(); m = await pull(0, 4, 26); h = await heel(); assert(h.ends && Math.hypot(m.x, m.y) > 5, 'an end slides'); assert((await greenOnEdge()) < 1.5, 'along the edge');
  // the body's outline changed: green goes with it, and nothing of the heel is stored anew
  await setField('#heel-lobe', '26 mm'); await settle(400); assert(JSON.stringify(await heel()) === JSON.stringify(h), 'the heel’s own settings are untouched'); assert((await greenOnEdge()) < 1.5, 'green follows a longer end of the body');
  await page.screenshot({ path: path.join(out, 'heel-line.png') });
  await page.locator('[data-grp="cont-washers"] input[type="checkbox"]').first().check(); await settle(300);
  assert(await page.locator('[data-card="washer"]').count() === 4 && await page.locator('.stage [data-k="nscrew"]').count() === 4, 'four washers');
  const depths = await page.locator('[data-card="washer"] .head .s').allTextContents(); assert(new Set(depths).size > 1, `at different heights: ${depths}`);
  const c = await page.locator('.stage [data-k="nscrew"]').nth(1).boundingBox(), x = c.x + c.width / 2, y = c.y + c.height / 2, v = await view();
  await page.keyboard.down('Alt'); await page.mouse.move(x, y); await page.mouse.down(); for (let k = 1; k <= 5; k++) await page.mouse.move(x - (4 * v.way * v.s * k) / 5, y); await page.mouse.up(); await page.keyboard.up('Alt'); await settle(300);
  near((await state()).neck.washers.spots[1].x, -4, 0.8, 'a washer dragged 4 mm toward the centerline'); assert(await page.locator('#ws-x').count() === 1, 'and its card opened');
  await setField('#ws-len', '60 mm'); await settle(400); near((await state()).neck.washers.len, 60, 1e-6, 'the screw’s length');
  await page.screenshot({ path: path.join(out, 'heel-washers.png') });
  await page.click('[data-k="ws-home"]'); assert((await state()).neck.washers.spots.every((q) => !q.x && !q.y), 'back to the plate’s pattern');
  await setField('#ws-len', '35 mm');
  await tab("3D"); await settle(1500); await page.click('.viewopts button:has-text("Back")'); await settle(600); await page.screenshot({ path: path.join(out, 'heel-3d.png') });
  await openCnc(); const words = await page.locator('.dialog[aria-label="Files for CNC and 3D models"]').evaluate((e) => e.textContent); assert(/heel/i.test(words) && /washer/i.test(words), 'the save dialog names the heel and the recesses');
  await page.keyboard.press('Escape'); await tab('Drawing');
});

await step('the back of the drawing: uncluttered, turned over like the guitar, and shown when something on it is picked', async () => {
  await tab('Drawing'); await page.click('.stages [data-stage="pickups"]'); await settle(300); assert((await view()).way === 1, 'pickups are on the front');
  const things = () => page.locator('.stage').evaluate((e) => ['pickup', 'plate', 'control', 'bridge'].filter((k) => e.querySelector(`[data-kind="${k}"], [data-k="${k}"]`))), nodes = () => page.locator('.stage svg.draw').evaluate((e) => e.querySelectorAll('*').length - e.querySelectorAll('[data-k="heel3"] *').length), front = await nodes();
  await page.click('.facepick button:text-is("Back")'); await settle(300); const v = await view(); assert(v.way === -1, 'mirrored'); assert((await nodes()) < front * 0.75, `much less is drawn: ${await nodes()} of ${front}`); assert(!(await things()).length, `none of ${await things()}`);
  await page.screenshot({ path: path.join(out, 'back-drawing.png') });
  await page.click('.stages [data-stage="bridge"]'); await settle(300); assert((await view()).way === 1, 'the bridge stage turns it to the front again');
  // a rout in the back, taken hold of on the front: it goes with the pointer, and the drawing turns only when it is let go
  const rear = async () => (await state()).cavities.find((c) => c.side === 'back'), c0 = await rear(); assert(c0, 'there is a rear cavity'); const w = await view(), at = await toScreen(c0.x, c0.y), hold = await page.evaluate(([id, x, y]) => { for (let r = 4; r < 160; r += 6) for (let a = 0; a < 24; a++) { const p = { x: x + r * Math.cos(a / 3.82), y: y + r * Math.sin(a / 3.82) }, e = document.elementFromPoint(p.x, p.y); if (e && e.dataset.id === id) return p; } return null; }, [c0.id, at.x, at.y]); assert(hold, 'it can be taken hold of');
  const to = { x: c0.x - 6, y: c0.y + 5 }; await page.keyboard.down('Alt'); await page.mouse.move(hold.x, hold.y); await page.mouse.down(); for (let k = 1; k <= 5; k++) await page.mouse.move(hold.x - (6 * w.s * k) / 5, hold.y - (5 * w.s * k) / 5); await page.mouse.up(); await page.keyboard.up('Alt'); const c1 = await rear(); near(c1.x, to.x, 1, 'the rear rout moved with the pointer across'); near(c1.y, to.y, 1, 'and along'); assert((await view()).way === -1, 'then the drawing turned to the back'); await page.keyboard.press('Control+z');
});

await step('the heel’s curve: bent in the side view, given to one side only, and all three lines dragged in 3D', async () => {
  await tab('Drawing'); await openSec('body'); const heel = async () => (await state()).body.heel, sw = page.locator('[data-grp="cont-heel"] input[type="checkbox"]').first(); if (!(await sw.isChecked())) await sw.check(); await settle(300);
  if (await page.locator('[data-k="heel-again"]').count()) { await page.click('[data-k="heel-again"]'); await settle(300); }
  const mid = async (sel) => { const l = page.locator(sel).first(); await l.scrollIntoViewIfNeeded(); const b = await l.boundingBox(); return { x: b.x + b.width / 2, y: b.y + b.height / 2 }; };
  const pull = async (sel, dx, dy, follows = true) => { const a = await mid(sel); await page.mouse.move(a.x, a.y); await page.mouse.down(); for (let k = 1; k <= 4; k++) await page.mouse.move(a.x + (dx * k) / 4, a.y + (dy * k) / 4); await page.mouse.up(); await settle(500); const b = await mid(sel); if (follows) assert(Math.hypot(b.x - a.x - dx, b.y - a.y - dy) < 3, `${sel} follows the pointer: ${b.x - a.x}, ${b.y - a.y}`); return b; };
  let h = await heel(); await pull('[data-k="side-green"]', 0, 8); let g = await heel(); assert(g.drop > h.drop + 2 && !Object.keys(g.at).length, `the green dot sets the depth: ${g.drop}`);
  await pull('[data-k="side-bend"]', -10, 4, false); h = await heel(); assert(JSON.stringify(h.cut) !== JSON.stringify(g.cut), 'a hollow dot bends the curve');
  await pull('[data-k="side-red"]', -12, 0, false); g = await heel(); assert(g.line, 'the red dot moves the red line'); await page.keyboard.press('Control+z'); h = await heel(); assert(!h.line, `undone in one step: ${JSON.stringify(h)} after ${JSON.stringify(g)}`);
  const rib = await page.evaluate(() => { const p = document.querySelector('.stage [data-k="heelrib"][data-id="t"]'), q = p.getPointAtLength(p.getTotalLength() / 2).matrixTransform(p.getScreenCTM()); return { x: q.x, y: q.y }; }); await page.mouse.click(rib.x, rib.y); await settle(300); // a yellow line picked on the drawing
  await page.locator('[data-grp="cont-heel"] .seg[aria-label="Curve"] button:text-is("Hollow")').click(); await settle(300); g = await heel(); assert(g.at.t && !g.at.m && !g.at.b && g.at.t.cut[1] > 0.4 && JSON.stringify(g.cut) === JSON.stringify(h.cut), 'its curve alone changes'); await page.screenshot({ path: path.join(out, 'heel-one-side.png') });
  await page.click('[data-k="heel-same"]'); await settle(300); g = await heel(); assert(!Object.keys(g.at).length && g.cut[1] > 0.4, 'or is used everywhere');
  await page.locator('[data-grp="cont-heel"] .seg[aria-label="Which part of the heel to shape"] button:text-is("Whole heel")').click(); await page.click('[data-k="heel-3d"]'); await page.waitForSelector('[data-k="heelview"]'); await settle(1500); await page.screenshot({ path: path.join(out, 'heel-shape-3d.png') });
  for (const k of ['heelgreen', 'heelline', 'rib']) assert((await page.locator(`[data-k="${k}"]`).first().getAttribute('d')).length > 100, `${k} is drawn`);
  h = await heel(); await pull('[data-k="ribbend"][data-h="0"]', 6, -10, false); g = await heel(); assert(JSON.stringify(g.cut) !== JSON.stringify(h.cut), 'yellow bends in 3D');
  await page.click('.viewopts button:text-is("Along the neck")'); await settle(400); h = g; await pull('[data-k="ribdepth"]', 0, 12, false); g = await heel(); assert(Math.abs(g.drop - h.drop) > 1, `its depth: ${h.drop} to ${g.drop}`);
  await page.click('.viewopts button:text-is("Back")'); await settle(400); await pull('[data-k="heelpoint"][data-i="1"]', 10, 16); g = await heel(); assert(g.line && !g.ends, 'red, in 3D'); await pull('[data-k="heelpoint"][data-i="0"]', 2, -14, false); assert((await heel()).ends, 'and its end, along the edge');
  const n = (await heel()).line.nodes.length; await page.click('[data-k="heel-add"]'); assert((await heel()).line.nodes.length === n + 1, 'a point added'); await page.keyboard.press('Control+z'); assert((await heel()).line.nodes.length === n && await page.locator('[data-k="heelview"]').count() === 1, 'and undone, without leaving the view');
  await page.screenshot({ path: path.join(out, 'heel-shaped-3d.png') }); await page.click('[data-k="heel-done"]'); await settle(300);
  await tab('3D'); await settle(2000); await page.screenshot({ path: path.join(out, 'heel-shape-guitar.png') }); await openCnc(); const words = await page.locator('.dialog[aria-label="Files for CNC and 3D models"]').evaluate((e) => e.textContent); assert(/contour of the neck heel/i.test(words), 'the save dialog names it');
  await page.keyboard.press('Escape'); await tab('Drawing'); await openSec('body'); await page.click('[data-k="heel-again"]'); await settle(300); h = await heel(); assert(!h.line && !h.ends && h.drop === 16, 'started again');
});

await step('drawing cleanly: points settle on the grid, line up with each other, and one side is made level, upright or straight', async () => {
  await tab('Drawing'); await settle(300); await openSec('controls');
  for (let i = 0; i < 6 && (await state()).plates.length; i++) await page.locator('.card[data-card="plate"] .x').first().click();
  await addFrom('ctl-plates', '[data-k="plate-around"]'); await page.click('[data-k="plate-reshape"]'); await settle(300);
  const P = async () => { const p = (await state()).plates[0]; return p.outline.nodes.map((n) => ({ ...n, x: n.x + p.x, y: n.y + p.y })); };
  let n = await P(); const i = 2, up = async () => { n = await P(); return n; };
  // the grid, from the Snap menu
  await page.click('.top .menuwrap > button:text-is("Snap")'); await page.locator('#snap-line').uncheck(); await page.locator('#snap-grid').check(); await page.click('.menu .seg[aria-label="Grid spacing"] button:last-child');
  const units = (await state()).units, step = units === 'mm' ? 10 : 12.7; await page.keyboard.press('Escape'); await page.mouse.click(5, 500); await settle(200);
  if (!(await page.locator('.stage [data-k="node"]').count())) { await page.click('[data-k="plate-reshape"]'); await settle(200); }
  await dragWorld(n[i], { x: n[i].x + 8, y: n[i].y + 7 }); await up();
  for (const v of [n[i].x, n[i].y]) assert(Math.abs(v / step - Math.round(v / step)) < 1e-3, `on the grid: ${v}`);
  await dragWorld(n[i], { x: n[i].x + 3, y: n[i].y + 2 }, { alt: true }); await up(); assert(Math.abs(n[i].x / step - Math.round(n[i].x / step)) > 0.01, 'Alt passes the grid by');
  await page.screenshot({ path: path.join(out, 'snap-grid.png') });
  // lining up, with the grid off
  await page.click('.top .menuwrap > button:text-is("Snap")'); await page.locator('#snap-grid').uncheck(); await page.locator('#snap-line').check(); await page.mouse.click(5, 500); await settle(200);
  const j = i + 1, a = await toScreen(n[j].x, n[j].y), v = await view(), goal = await toScreen(n[j].x + 11, n[i].y + 2 / v.s);
  await page.mouse.move(a.x, a.y); await page.mouse.down(); for (let q = 1; q <= 5; q++) await page.mouse.move(a.x + ((goal.x - a.x) * q) / 5, a.y + ((goal.y - a.y) * q) / 5);
  assert(await page.locator('.stage [data-k="guide"]').count() >= 1, 'a guide line shows what it lines up with'); await page.screenshot({ path: path.join(out, 'snap-guide.png') }); await page.mouse.up(); await up();
  near(Math.min(...n.filter((_, q) => q !== j).map((q) => Math.abs(q.y - n[j].y))), 0, 1e-3, 'level with another point'); near(n[j].y, n[i].y, 0.5, 'by the one it was brought to');
  // one side, picked by a click on it
  const pick = async (seg) => { const A = n[seg], B = n[(seg + 1) % n.length], at = (t) => { const m = 1 - t; return ['x', 'y'].map((c) => m * m * m * A[c] + 3 * m * m * t * (A[c] + A['o' + c]) + 3 * m * t * t * (B[c] + B['i' + c]) + t * t * t * B[c]); }, [x, y] = at(0.5), s = await toScreen(x, y); await page.mouse.click(s.x, s.y); await settle(300); };
  const long = n.map((p, q) => [Math.hypot(n[(q + 1) % n.length].x - p.x, n[(q + 1) % n.length].y - p.y), q]).sort((p, q) => q[0] - p[0])[0][1];
  await pick(long); assert(await page.locator('.stage [data-k="span"]').count() === 1, 'the side is marked');
  const flat = Math.abs(n[(long + 1) % n.length].x - n[long].x) > Math.abs(n[(long + 1) % n.length].y - n[long].y);
  await page.click(`[data-k="side-${flat ? 'level' : 'upright'}"]`); await up(); const c = flat ? 'y' : 'x', A = n[long], B = n[(long + 1) % n.length];
  near(A[c], B[c], 1e-6, 'its two ends agree'); assert(!A.ox && !A.oy && !B.ix && !B.iy, 'and it is a straight line'); await page.screenshot({ path: path.join(out, 'snap-side.png') });
  const bar = await page.locator('[data-k="pointbar"]').boundingBox(); assert(bar && bar.width > 100, 'its buttons are on the drawing');
  await page.click('[data-k="side-curved"]'); await up(); assert(Math.abs(n[long].ox) + Math.abs(n[long].oy) > 1, 'its handles come back');
  await page.click('[data-k="side-add"]'); const m = await P(); assert(m.length === n.length + 1, 'and a point can be added to it');
});

/* ------------------------------------------------------------------ copying a guitar from a photo behind the drawing */
// An offset guitar drawn for this test: what a true-size photo of one would show, its headstock lying back 13 degrees.
const COPY = {
  body: [[-26, 268, 'c'], [-46, 254], [-72, 292], [-104, 338], [-140, 330], [-150, 270], [-136, 190], [-124, 110], [-140, 20], [-172, -70], [-160, -150], [-80, -196], [40, -178], [128, -130], [160, -50], [142, 40], [112, 110], [116, 180], [122, 240], [96, 266], [58, 228], [28, 246, 'c']],
  guard: [[-60, 36, 'c'], [62, 32, 'c'], [66, -40], [74, -108], [150, -130], [200, 0], [170, 200], [140, 300], [0, 330], [-160, 370], [-190, 240], [-175, 100]],
  head: [[-30, 40], [-44, 80], [-38, 130], [-18, 178], [22, 188], [38, 150], [36, 80], [28, 30]],
};
let kept = null;
await step('copying a photo: a new body is laid down point by point, with corners on the fretboard’s edges, then edited like any outline', async () => {
  await tab('Drawing'); await settle(300); kept = await state();
  const D = (list, close = true, k = 1, up = 0) => { const n = throughSpots(list.map(([x, y, c]) => ({ x, y: up + y * k, k: c || 's' })), close); return nodesToSvgPath(n, close); }, nutY = kept.neck.scale, top = nutY + 6, lean = Math.cos((kept.neck.head.angle * Math.PI) / 180);
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="1000" height="2400" viewBox="-250 -950 500 1200"><rect x="-250" y="-950" width="500" height="1200" fill="#e9e6e0"/><g transform="scale(1 -1)"><path d="${D(COPY.body)}" fill="#c08a4e"/><path d="M-28 180L-21 ${top}H21L28 180Z" fill="#3a2a20"/><path d="M-21 ${top}${D(COPY.head, false, lean, top).replace('M', 'L')}L21 ${top}Z" fill="#b57f45"/></g></svg>`;
  const next = { ...kept, plates: [], ghosts: [{ id: 'ghcopy', name: 'Photo', image: `data:image/svg+xml;base64,${Buffer.from(svg).toString('base64')}`, aspect: 2.4, w: 500, x: 0, y: 350, rot: 0, opacity: 0.6, visible: true, scaled: nutY }] };
  await page.evaluate((s) => localStorage.setItem('bcs.gd.design', s), JSON.stringify(next)); await page.reload(); await page.waitForSelector('svg.draw'); await settle(600);
  await openSec('shape'); await page.click('.zoomctl button.z'); await page.click('[data-k="lay-body"]'); await settle(200);
  const put = async ([x, y, c]) => { const p = await toScreen(x, y); if (c) await page.click('.laybar button:text-is("Corner")'); await page.mouse.click(p.x, p.y); if (c) await page.click('.laybar button:text-is("Curve")'); };
  for (const q of COPY.body.slice(0, 9)) await put(q);
  await page.screenshot({ path: path.join(out, 'lay-body.png') });
  await page.keyboard.press('Control+z'); assert(await page.locator('[data-k="spot"]').count() === 8, 'undo takes back the last point');
  for (const q of COPY.body.slice(8)) await put(q);
  assert(await page.locator('[data-k="spot"]').count() === COPY.body.length, 'one point for each click');
  const first = await toScreen(COPY.body[0][0], COPY.body[0][1]); await page.mouse.click(first.x, first.y); await settle(300);
  const d = await state(), n = d.outline.nodes; assert(n.length === COPY.body.length, `the outline has the points placed: ${n.length}`);
  const seats = n.filter((q) => q.k === 'c'); assert(seats.length === 2, 'two corners'); for (const q of seats) near(Math.abs(q.x), neckHalfAt(d.neck, q.y), 1e-6, 'corner on the fretboard’s edge');
  assert(await page.locator('.stage [data-k="node"]').count() === n.length, 'its points are ready to drag'); await page.screenshot({ path: path.join(out, 'lay-body-done.png') });
  await page.click('button[aria-label="Undo"]'); assert((await state()).outline.nodes.length === kept.outline.nodes.length, 'one undo brings the old body back'); await page.click('button[aria-label="Redo"]');
  return `${n.length} points`;
});
await step('a loosely drawn pickguard is trimmed to what shows, and keeps points to shape', async () => {
  await openSec('controls'); await addFrom('ctl-plates', '[data-k="lay-plate"]');
  for (const [x, y, c] of COPY.guard) { const p = await toScreen(x, y); if (c) await page.click('.laybar button:text-is("Corner")'); await page.mouse.click(p.x, p.y); if (c) await page.click('.laybar button:text-is("Curve")'); }
  await page.screenshot({ path: path.join(out, 'guard-loose.png') }); await page.click('[data-k="lay-finish"]'); await settle(500);
  const shown = () => page.locator('path[data-k="plate"]').first().evaluate((e) => { const b = e.getBBox(); return [b.x, b.y, b.width, b.height]; }), was = await shown();
  await page.screenshot({ path: path.join(out, 'guard-clipped.png') }); await page.click('[data-k="plate-trim"]'); await settle(500);
  const now = await shown(); was.forEach((v, i) => near(now[i], v, 0.4, 'the plate looks the same')); assert(!(await page.locator('[data-k="plate-trim"]').count()), 'nothing is left to trim');
  await page.screenshot({ path: path.join(out, 'guard-trimmed.png') }); const n = (await state()).plates[0].outline.nodes.length; assert(n > 8 && n < 40, `${n} points`); return `${n} points`;
});
await step('pickguard screws are dragged, added and removed by hand, and can be spaced evenly again', async () => {
  const S = () => page.locator('[data-k="pscrew"]'), count = await S().count(), spot = async (i) => S().nth(i).evaluate((e) => ({ x: +e.querySelector('circle').getAttribute('cx'), y: +e.querySelector('circle').getAttribute('cy') }));
  await page.locator('.card[data-card="plate"] .head .t').first().click(); await settle(200); const a = await spot(3), other = await spot(5); await dragWorld(a, { x: a.x * 0.85, y: a.y - 6 }, { alt: true }); await settle(300);
  const b = await spot(3), o2 = await spot(5); near(b.x, a.x * 0.85, 0.2, 'it went where it was dragged'); near(b.y, a.y - 6, 0.2, 'it went where it was dragged'); near(o2.x, other.x, 0.01, 'the others stayed');
  // "it just needs to snap them to a fixed distance from the edge": dragged without Alt it settles on the dashed line
  assert(await page.locator('[data-k="screws-off"]').count() === 1, 'the panel says one is at another distance'); assert(await page.locator('[data-k="screw-line"]').count() === 1, 'the line shows');
  const gap = async (i) => { const q = await spot(i); return page.evaluate((at) => { const L = document.querySelector('[data-k="screw-line"]'), n = L.getTotalLength(); let least = Infinity; for (let s = 0; s < n; s += 0.05) { const q = L.getPointAtLength(s); least = Math.min(least, Math.hypot(q.x - at.x, q.y - at.y)); } return least; }, q); };
  assert(await gap(3) > 3, 'off the line'); await dragWorld(b, { x: a.x - 2, y: a.y + 3 }); await settle(300); near(await gap(3), 0, 0.06, 'on the line'); assert(!(await page.locator('[data-k="screws-off"]').count()), 'and the note is gone');
  await page.screenshot({ path: path.join(out, 'screw-picked.png') }); await page.click('[data-k="screw-remove"]'); assert(await S().count() === count - 1, 'one removed');
  await page.click('[data-k="plate-screw"]'); const p = await toScreen(-60, 120); await page.mouse.click(p.x, p.y); assert(await S().count() === count, 'one added by a click'); await page.click('[data-k="lay-done"]');
  const at = (await state()).plates[0].screws.at; near(at.length, count, 0, 'stored'); await page.click('[data-k="screws-auto"]'); assert(!(await state()).plates[0].screws.at, 'spaced by themselves again');
});
await step('a pickguard is cut in two along a line; the control piece is chrome on the drawing and in 3D', async () => {
  await page.click('[data-k="plate-cut"]'); for (const [x, y] of [[50, 27], [105, 24], [185, 36]]) { const p = await toScreen(x, y); await page.mouse.click(p.x, p.y); }
  await page.screenshot({ path: path.join(out, 'guard-cut-line.png') }); await page.keyboard.press('Enter'); await settle(300);
  const d = await state(); assert(d.plates.length === 2, 'two plates'); const metal = d.plates.find((p) => p.finish === 'chrome'); assert(metal && metal.name === 'Control plate', 'one is chrome');
  assert(d.controls.filter((c) => c.mount === metal.id).length > 1, 'the controls went with it'); assert(await page.locator('path[data-chrome="1"]').count() === 1, 'it is gray on the drawing');
  await page.screenshot({ path: path.join(out, 'guard-cut.png') }); await tab('3D'); await settle(1800); await page.screenshot({ path: path.join(out, 'guard-chrome-3d.png') }); await tab('Drawing'); await settle(300);
  // "You should be able to turn off the pickguard to see the cavities below": on the drawing and in 3D, from the same menu
  const menu = () => page.click('.top button:text-is("Show")'), plates = page.locator('.stage path[data-k="plate"]'); await menu(); await page.locator('#show-plates').uncheck(); await settle(200);
  assert(!(await plates.count()) && await page.locator('.stage path[data-k="pickup"], .stage path[data-k="cavity"]').count() > 0, 'the plates are gone and the cavities are there'); await menu(); await page.screenshot({ path: path.join(out, 'guard-hidden.png') });
  await tab("3D"); await settle(1500); assert(!(await page.locator('#v3-plate').isChecked()), 'hidden in 3D too'); await menu(); assert(!(await page.locator('#show-grid').count()), 'only what the 3D picture has is listed'); await page.locator('#show-hardware').uncheck(); await settle(500); await menu(); await page.screenshot({ path: path.join(out, 'guard-hidden-3d.png') });
  await tab('Drawing'); await settle(300); await menu(); assert(await page.locator('#show-hardware').isChecked(), 'the drawing keeps its own hardware'); await menu(); await tab('3D'); await settle(1200); await menu(); await page.locator('#show-hardware').check(); await menu(); await tab('Drawing'); await settle(300); await openSec('controls'); await page.locator('[data-grp="ctl-plates"] .card .head').first().click(); await settle(300);
  assert(await plates.count() === 2, 'picking one brings them back');
});
// "make a cavity that is an inward offset of the control plate and/or pickguard, with points that can be further refined"
await step('a cavity is made to fit under the control plate, keeps wood at its screws, and is refined by its points', async () => {
  await openSec('controls'); await settle(200); const was = await state(), metal = was.plates.find((p) => p.finish === 'chrome'), menu = () => page.click('.top button:text-is("Show")');
  await page.locator('[data-grp="ctl-plates"] .card .head', { hasText: metal.name }).click(); await settle(200); await page.click('[data-k="plate-under"]'); await settle(400);
  let d = await state(), c = d.cavities.find((q) => q.shape === 'under'); assert(c && c.within === metal.id && d.cavities.length === was.cavities.length, 'it takes the place of the one around the parts');
  assert(!(await findings()).some((f) => /shows past|over a rout|No room/.test(f.title)), 'covered, with its screws in wood'); await menu(); await page.locator('#show-plates').uncheck(); await menu(); await settle(200); await page.screenshot({ path: path.join(out, 'under-plate.png') });
  const size = () => page.locator(`.stage path[data-k="cavity"][data-id="${c.id}"]`).first().evaluate((e) => { const b = e.getBBox(); return b.width * b.height; }), full = await size();
  await setField('#cv-rim', '8 mm'); await settle(200); assert(await size() < full, 'more wood under the edge'); await setField('#cv-rim', '3 mm');
  await page.click('[data-k="cavity-points"]'); await settle(300); d = await state(); c = d.cavities.find((q) => q.id === c.id); assert(c.shape === 'free' && c.within === metal.id, 'its points, still under the plate');
  assert(await page.locator('.stage [data-k="node"]').count() === c.outline.nodes.length && c.outline.nodes.length < 25, `${c.outline.nodes.length} points`); await page.screenshot({ path: path.join(out, 'under-plate-points.png') });
  const n = c.outline.nodes.reduce((m, q) => (q.x > m.x ? q : m)); await dragWorld({ x: c.x + n.x, y: c.y + n.y }, { x: c.x + n.x + 25, y: c.y + n.y }, { alt: true }); await settle(300);
  near(await size(), full, full * 0.06, 'pulled past the plate, it stops at the wood left there'); assert(await page.locator('[data-k="cavity-drawn"]').count() === 1, 'and what was drawn shows dotted'); await page.screenshot({ path: path.join(out, 'under-plate-pulled.png') });
  await menu(); await page.locator('#show-plates').check(); await menu(); const many = c.outline.nodes.length;
  await addFrom('ctl-routs', '[data-k="cavity-under-all"]'); await settle(400); d = await state(); assert(d.cavities.some((q) => q.shape === 'under' && q.within === 'all'), 'and one under both plates together'); await page.screenshot({ path: path.join(out, 'under-all.png') });
  for (let i = 0; i < 12 && JSON.stringify(await state()) !== JSON.stringify(was); i++) await page.click('button[aria-label="Undo"]'); assert(JSON.stringify(await state()) === JSON.stringify(was), 'undone');
  return `${many} points`;
});
await step('the photo is stretched over an angled headstock, and the headstock is laid down on it', async () => {
  await openSec('head'); await settle(300); const d = await state(), ang = (d.neck.head.angle * Math.PI) / 180, img = page.locator('[data-k="photo-head"] > g');
  const k = +(await img.getAttribute('transform')).match(/scale\(1 ([\d.]+)\)/)[1]; near(k, 1 / Math.cos(ang), 1e-6, 'stretched by its angle');
  await page.locator('#lean-ghcopy').uncheck(); assert(!(await img.count()), 'it can be switched off'); await page.locator('#lean-ghcopy').check();
  await page.click('[data-k="lay-head"]'); await settle(200); const up = d.neck.scale + 6; for (const [x, y] of COPY.head) { const p = await toScreen(x, up + y); await page.mouse.click(p.x, p.y); }
  await page.screenshot({ path: path.join(out, 'lay-head.png') }); await page.click('[data-k="lay-finish"]'); await settle(500);
  const n = (await state()).neck.head.outline.nodes; assert(n.length === COPY.head.length + 2, `${n.length} points`); await page.screenshot({ path: path.join(out, 'lay-head-done.png') });
});
// "stop the round over before it gets to where the rear plate would land ... and then just do a small roundover"
await step('a flat neck plate: the back roundover shrinks beside it, by numbers and by dragging its ends', async () => {
  const mine = await state(), load = async (d) => { for (let i = 0; i < 2; i++) { await page.evaluate((q) => localStorage.setItem('bcs.gd.design', q), JSON.stringify(d)); if (!i) await settle(800); } await page.reload(); await page.waitForSelector('svg.draw'); await settle(600); if (!(await page.locator('.rail').count())) await page.click('[data-k="fit-status"]'); };
  await load(defaultDesign()); const was = await state(); await openSec('body'); const rb = page.locator('#b-rb'); await rb.fill('12 mm'); await rb.press('Enter'); await settle(300);
  await page.locator('[data-grp="cont-plate"] .gh input[type="checkbox"]').check(); await settle(500);
  assert(await page.locator('[data-k="neckplate"]').count() === 1, 'the plate is drawn'); assert(await page.locator('[data-k="ease"]').count() === 2, 'with a mark at each end of the small part');
  assert(!(await page.locator('[data-k="plate-not-flat"]').count()), 'it sits flat'); await page.screenshot({ path: path.join(out, 'plate-back.png') });
  const at = () => page.locator('[data-k="ease"][data-part="to"] circle').evaluate((e) => ({ x: +e.getAttribute('cx'), y: +e.getAttribute('cy') })), a = await at(); await dragWorld(a, { x: a.x - 25, y: a.y - 6 }); await settle(300); const b = await at();
  assert(Math.hypot(b.x - a.x, b.y - a.y) > 8, 'dragged along the edge'); assert((await state()).neck.plate.to, 'stored'); await page.click('[data-k="np-auto"]'); await settle(200); near((await at()).x, a.x, 0.05, 'and back to where the plate puts it');
  await page.locator('#np-ease').uncheck(); await settle(300); assert(await page.locator('[data-k="plate-not-flat"]').count() === 1, 'with the full roundover it would not sit flat'); await page.locator('#np-ease').check();
  const s = await page.locator('[data-k="nscrew"][data-i="3"]').evaluate((e) => ({ x: +e.getAttribute('cx'), y: +e.getAttribute('cy') })); await dragWorld(s, { x: s.x, y: s.y - 8 }); await settle(300); near((await state()).neck.washers.spots[3].y, -8, 0.5, 'a screw is dragged'); await page.click('[data-k="np-home"]');
  await tab('3D'); await settle(2500); await page.click('.viewopts button:has-text("Neck joint")'); await settle(500); await page.screenshot({ path: path.join(out, 'plate-3d.png') }); await page.click('.viewopts button:has-text("Back")'); await settle(500); await page.screenshot({ path: path.join(out, 'plate-3d-back.png') });
  await tab('Drawing'); await openSec('body'); await page.locator('[data-grp="cont-washers"] .gh input[type="checkbox"]').check(); await settle(300); assert(!(await state()).neck.plate.on, 'washers take the place of the plate'); await page.locator('[data-grp="cont-washers"] .gh input[type="checkbox"]').uncheck();
  assert(was.body.roundBack < 12, 'from the usual roundover'); await load(mine);
});
await step('colors for the 3D picture', async () => {
  await tab('3D'); await settle(2000); const seen = () => page.locator('canvas').first().evaluate((c) => c.dataset.from); await page.click('.viewopts button:has-text("Angle")'); await settle(500); const from = await seen(); await page.screenshot({ path: path.join(out, 'colors-start.png') }); await page.click('[data-k="colors"]'); await page.selectOption('[data-k="color-finish"]', 'metallic'); await page.locator('[data-k="color-body"]').first().click();
  await page.locator('[data-k="color-guard"][data-c="#141414"]').click(); await page.locator('[data-k="color-knobs"][data-c="metal"]').click(); await page.locator('[data-k="color-pickups"][data-c="metal"]').click(); await settle(700); await page.screenshot({ path: path.join(out, 'colors.png') });
  let d = await state(); assert(d.looks.finish === 'metallic' && d.looks.guard === '#141414' && d.looks.knobs === 'metal', 'stored'); assert(await seen() === from, 'the view stayed where it was');
  await page.selectOption('[data-k="knob-shape"]', 'bell'); await settle(500); assert((await state()).looks.knobShape === 'bell', 'another knob'); assert(await seen() === from, 'and still the same view'); await page.selectOption('[data-k="knob-shape"]', 'flat');
  await page.locator('[data-k="own-body"]').fill('#2244aa'); await settle(300); d = await state(); assert(d.looks.body === '#2244aa', 'any color'); await page.selectOption('[data-k="color-finish"]', 'solid'); await settle(400); await page.screenshot({ path: path.join(out, 'colors-solid.png') });
  await page.selectOption('[data-k="color-finish"]', 'tint'); await settle(400); await page.screenshot({ path: path.join(out, 'colors-tint.png') }); await page.selectOption('[data-k="color-finish"]', 'natural'); await page.click('[data-k="colors"]'); await tab('Drawing');
});
// "It is very laggy so editing points is slow": 0.6 s a step with a photo and a pickguard, before
await step('dragging a point stays quick with a photo and a pickguard on the drawing', async () => {
  await openSec('shape'); await page.click('.zoomctl button.z'); const n = (await state()).outline.nodes[9]; let p = await toScreen(n.x, n.y);
  if (!(await page.locator('.stage [data-k="node"]').count())) { await page.mouse.click(p.x, p.y); await settle(200); } p = await toScreen(n.x, n.y);
  await page.mouse.move(p.x, p.y); await page.mouse.down(); const took = [];
  for (let i = 1; i <= 24; i++) { const t = Date.now(); await page.mouse.move(p.x + 10 * Math.sin(i / 4), p.y + 10 * Math.sin(i / 5)); await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => r()))); took.push(Date.now() - t); }
  await page.mouse.up(); took.sort((a, b) => a - b); assert(took[12] < 200, `half the steps took over ${took[12]} ms`);
  await page.evaluate((s) => localStorage.setItem('bcs.gd.design', s), JSON.stringify(kept)); await settle(800); await page.evaluate((s) => localStorage.setItem('bcs.gd.design', s), JSON.stringify(kept)); await page.reload(); await page.waitForSelector('svg.draw'); await settle(600);
  if (!(await page.locator('.rail').count())) await page.click('[data-k="fit-status"]');
  return `${took[12]} ms a step`;
});

await step('quick start: a body fills in the usual parts, an answer of one’s own is kept, and the design begins with all of it', async () => {
  const before = await state(), pick = (label, text) => page.locator(`.dialog .seg[aria-label="${label}"] button:text-is("${text}")`).click(), said = () => page.locator('.dialog .qpic path').evaluateAll((l) => l.map((e) => e.getAttribute('d')).join('|'));
  await page.locator('header button:has-text("File"), .topbar button:has-text("File")').first().click(); await page.locator('[role="menuitem"]:has-text("New guitar or bass")').click();
  await page.selectOption('#new-scale', '628.65'); await page.click('.dialog .starter:has(b:text-is("T-style"))');
  assert(await page.inputValue('#qs-bridge') === 'teleModern' && await page.inputValue('#qs-pickups') === 't' && await page.isChecked('input[value="plate"]'), 'a T-style body brings its usual parts');
  assert(await page.inputValue('#new-scale') === '628.65', 'the scale picked first is kept'); await page.screenshot({ path: path.join(out, 'quick-start.png') });
  const one = await said(); await pick('Frets', '21'); await pick('Headstock', 'Angled back'); await pick('Tuners', 'Three a side'); await page.check('input[value="back"]'); await pick('Pots', '3'); await pick('Pickup switch', 'Toggle'); await page.check('#qs-belly');
  await page.selectOption('#qs-pickups', 'each'); await page.selectOption('#qs-pu0', 'p90'); await page.selectOption('#qs-bridge', 'trem2'); assert(await said() !== one, 'the picture follows the answers');
  assert(await page.locator('#qs-bridge option:disabled').count() > 0, 'bridges with no room are grayed out');
  await page.click('[data-k="quick-start"]'); await page.waitForSelector('.dialog', { state: 'detached' }); const d = await state(), kinds = d.controls.map((c) => c.type).join();
  assert(d.neck.scale === 628.65 && d.neck.frets === 21 && d.neck.head.kind === 'angled' && d.neck.head.tuners.layout === '3+3', 'the neck as asked'); assert(kinds === 'toggle,pot,pot,pot' && d.cavities.length === 1 && d.cavities[0].side === 'back', kinds);
  assert(d.bridge.type === 'trem2' && d.pickups[0].type === 'p90' && d.contours.belly.on && !d.contours.arm.on, 'bridge, pickup and belly cut'); if (!(await page.locator('.rail').count())) await page.click('[data-k="fit-status"]'); await settle(300); const all = await findings(), bad = all.filter((f) => f.level === 'warn' || f.level === 'error'); assert(all.length && !bad.length, bad.map((f) => f.title).join('; '));
  await openSec('neck'); assert(/24\.75 in, 21 frets/.test(await page.locator('#neck-preset option:checked').innerText()), 'the neck is named in its menu');
  await page.click('button[aria-label="Undo"]'); assert(JSON.stringify(await state()) === JSON.stringify(before), 'one undo brings the old design back');
});

await step('quick start: an eight-string guitar, then a headless one that goes back to a headstock', async () => {
  const before = await state(), open = async () => { await page.locator('.topbar button:has-text("File"), header button:has-text("File")').first().click(); await page.locator('[role="menuitem"]:has-text("New guitar or bass")').click(); }, pick = (label, text) => page.locator(`.dialog .seg[aria-label="${label}"] button:text-is("${text}")`).click();
  await open(); await pick('Strings', '8'); assert(await page.locator('#qs-pickups option').first().innerText() === 'Two humbuckers', 'pickups for eight strings'); assert(await page.locator('input[value="plate"]').isDisabled(), 'no room for a control plate'); await page.click('[data-k="quick-start"]'); await settle(700);
  let d = await state(); assert(d.strings.count === 8 && d.neck.nutWidth === 55 && d.pickups[0].type === 'hum8' && await page.locator('[data-k="post"]').count() === 8, 'eight of everything');
  await openSec('neck'); await setField('#neck-strings', '7'); await settle(500); d = await state(); assert(d.strings.count === 7 && d.neck.nutWidth === 48, `${d.strings.count} strings`);
  await open(); await pick('Headstock', 'Headless'); assert(await page.locator('.dialog .seg[aria-label="Tuners"]').count() === 0 && await page.isChecked('#qs-short'), 'no tuners to ask about'); assert(await page.inputValue('#qs-bridge') === 'headless6', 'a headless bridge'); await page.screenshot({ path: path.join(out, 'quick-headless.png') });
  await page.click('[data-k="quick-start"]'); await settle(700); assert(await page.locator('[data-k="clamp"]').count() === 1 && await page.locator('[data-k="post"]').count() === 0, 'the clamp is drawn');
  if (!(await page.locator('.rail').count())) await page.click('[data-k="fit-status"]'); await settle(300); const all = await findings(), bad = all.filter((f) => f.level === 'warn' || f.level === 'error'); assert(all.length && !bad.length, all.length ? bad.map((f) => f.title).join('; ') : 'the checks are open');
  await openSec('head'); await setField('#hl-stub', before.units === 'mm' ? '10' : '0.4'); await settle(500); assert((await findings()).some((f) => /clamp is longer/.test(f.title)), `a short end is found: ${(await findings()).map((f) => f.title).join('; ')}`); await page.locator('.seg[aria-label="End of the neck"] button:text-is("Headstock")').click(); await settle(300);
  d = await state(); assert(d.neck.head.on && !d.neck.headless.on && d.bridge.type === 'hipshot', 'the headstock and a plain bridge are back'); await page.evaluate((s) => localStorage.setItem('bcs.gd.design', s), JSON.stringify(before)); await page.reload(); await page.waitForSelector('svg.draw'); await settle(600);
  if (!(await page.locator('.rail').count())) await page.click('[data-k="fit-status"]');
});

await step('a new design asks for a guitar or a bass, and a bass is offered bass parts', async () => {
  const before = await state();
  await page.locator('.topbar button:has-text("File"), header button:has-text("File")').first().click(); await page.locator('[role="menuitem"]:has-text("New guitar or bass")').click();
  await page.click('[data-k="new-bass"]'); await page.locator('.seg[aria-label="Strings"] button:text-is("5")').click(); await page.selectOption('#new-scale', { index: 0 }); await settle(200);
  await page.screenshot({ path: path.join(out, 'new-bass.png') }); await page.locator('.starters .starter').first().click(); await page.click('[data-k="quick-start"]'); await settle(900);
  let d = await state(); assert(d.kind === 'bass' && d.strings.count === 5, `${d.kind}, ${d.strings.count} strings`);
  await openSec('pickups'); await page.locator('[data-grp="pickups-list"] button:has-text("Add")').first().click(); await settle(200);
  const offered = await page.locator('[data-add]').evaluateAll((l) => l.map((e) => e.dataset.add)); assert(offered.length > 5 && offered.every((k) => /^bass|^mm|^soap/i.test(k) || !['humbucker', 'strat', 'tele'].includes(k)), offered.join()); await page.keyboard.press('Escape');
  await openSec('neck'); await page.fill('#neck-strings', '6'); await page.press('#neck-strings', 'Enter'); await settle(900); d = await state(); assert(d.strings.count === 6 && d.neck.head.tuners, 'six strings'); await page.screenshot({ path: path.join(out, 'bass.png') });
  for (let i = 0; i < 20 && JSON.stringify(await state()) !== JSON.stringify(before); i++) { await page.click('button[aria-label="Undo"]'); await settle(120); }
  assert((await state()).kind === before.kind, 'undo brings the guitar back');
});
await step('from the neck to the templates and on to the body: the drawing comes back showing the body', async () => {
  await openSec('neck'); await settle(400); await openSec('routing'); await settle(400); await openSec('body'); await settle(400);
  const v = await view(), b = await toScreen(0, 0); assert(b.y > v.top && b.y < v.top + v.h * 0.85, `the scale line sits at ${b.y.toFixed(0)}`);
});
await step('cut it with Aspire: the blank, the order of cuts, both sides, a blank too small, and the zip', async () => {
  await openSec('routing'); await page.click('[data-k="open-aspire"]'); await page.locator('.dialog .seg[aria-label="How to cut it"] button:text-is("Vectric Aspire")').click(); await settle(500);
  const list = () => page.locator('[data-k="cuts"]').innerText(); assert(/Dowel holes/.test(await list()) && /Neck pocket/.test(await list()), await list());
  assert(await page.locator('[data-k="cam-bits"] tr').count() >= 3, 'the bits are listed'); assert(/not yet run in Aspire/i.test(await page.locator('[data-k="aspire-new"]').innerText()), 'says it is new');
  for (const t of await page.locator('.dialog .basis').evaluateAll((l) => l.map((e) => e.getAttribute('aria-label') || ''))) assert(t.length > 10 && t.length <= 260 && !/source|assumed from/i.test(t), t);
  await page.screenshot({ path: path.join(out, 'aspire.png') });
  await page.click('.dialog button:has-text("Back, cut second")'); await settle(300); assert(/outline/i.test(await list()), 'the outline is cut last, from the back: ' + await list()); await page.screenshot({ path: path.join(out, 'aspire-back.png') });
  const box = page.locator('#cam-blankL'), was = await box.inputValue(); await box.fill('16'); await box.press('Tab'); await settle(400);
  assert(await page.locator('[data-k="aspire-problem"]').count() >= 1 && await page.locator('[data-k="save-aspire"]').isDisabled(), 'a short blank is refused'); await page.click('[data-k="blankL-need"]'); await settle(400); assert(await box.inputValue() === was, 'and the size that works comes back');
  await page.evaluate(() => { document.querySelector('.dialog .content').scrollTop = 0; });
  const [d] = await Promise.all([page.waitForEvent('download', { timeout: 90000 }), page.click('[data-k="save-aspire"]')]); assert(/-aspire\.zip$/.test(d.suggestedFilename()), d.suggestedFilename());
  const file = path.join(dl, d.suggestedFilename()); await d.saveAs(file); const raw = fs.readFileSync(file).toString('latin1'); for (const n of ['READ ME FIRST.txt', '.bcplan', 'Black_Chapel_Guitar.vgadget']) assert(raw.includes(n), n);
  await page.keyboard.press('Escape'); await settle(200); assert(await page.locator('.dialog').count() === 0, 'closed');
  await openSec('body'); const arm = page.locator('[data-grp="cont-arm"] .gh input'), on = await arm.isChecked(); if (!on) { await arm.click(); await settle(700); }
  await openSec('routing'); await page.click('[data-k="open-aspire"]'); await page.locator('.dialog .seg[aria-label="How to cut it"] button:text-is("Vectric Aspire")').click(); await settle(500); assert(await page.locator('[data-k="contours-wait"]').count() === 1, 'the contours are said to join when saved');
  const [e] = await Promise.all([page.waitForEvent('download', { timeout: 180000 }), page.click('[data-k="save-aspire"]')]); await e.saveAs(path.join(dl, 'contours-' + e.suggestedFilename())); await settle(500);
  assert(/contours/i.test(await list()) || await page.locator('[data-k="contours-wait"]').count() === 0, 'and they are in the list'); await page.screenshot({ path: path.join(out, 'aspire-contours.png') }); await page.keyboard.press('Escape');
  if (!on) { await openSec('body'); await arm.click(); await settle(500); }
});
await step('G-code from here: nothing without the bits\' numbers, no two bits under one number, then made, checked, looked at and saved', async () => {
  await openSec('body'); const arm = page.locator('[data-grp="cont-arm"] .gh input'), on = await arm.isChecked(); if (!on) { await arm.click(); await settle(700); }
  await openSec('routing'); await page.click('[data-k="open-aspire"]'); await page.locator('.dialog .seg[aria-label="How to cut it"] button:text-is("G-code from here")').click(); await settle(500);
  assert(/^Beta.*never on a router/.test(await page.locator('[data-k="cut-new"]').innerText()), 'says it has never been on a router');
  const rows = page.locator('[data-k="own-bits"] tbody tr'), n = await rows.count(); assert(n >= 4, `${n} bits`); assert((await rows.locator('input').evaluateAll((l) => l.every((e) => !(Number(e.value) > 0)))), 'no number of a bit is filled in for the builder');
  assert(await page.locator('[data-k="make-gcode"]').isDisabled(), 'nothing is made without them');
  for (let i = 0; i < n; i++) { const b = rows.nth(i).locator('input'); for (let j = 0; j < await b.count(); j++) { await b.nth(j).fill(String([i ? i + 1 : 2, 18000, 120, 30, 0.25, 1.25][j])); await b.nth(j).press('Tab'); } }
  await settle(300); assert(await page.locator('[data-k="make-gcode"]').isDisabled(), 'two bits with one tool number are refused'); const first = rows.nth(0).locator('input').first(); await first.fill('1'); await first.press('Tab'); await settle(300);
  for (const t of await page.locator('.dialog .basis').evaluateAll((l) => l.map((e) => e.getAttribute('aria-label') || ''))) assert(t.length > 10 && t.length <= 260 && !/source|assumed from/i.test(t), t);
  await page.locator('.dialog .seg[aria-label="Router control"] button:text-is("Centroid CNC12")').click(); await settle(200); assert(!(await page.locator('.dialog .row:has-text("Write G43 after each change of bit") input').isChecked()), 'G43 starts off for a Centroid control'); await page.click('[data-k="make-gcode"]'); await page.waitForSelector('[data-k="cutpic"]', { timeout: 180000 }); assert(/It matches your design/.test(await page.locator('[data-k="cut-check"]').innerText()), await page.locator('[data-k="cut-check"]').innerText()); await page.screenshot({ path: path.join(out, 'gcode.png') });
  await page.click('.dialog button:has-text("Back, cut second")'); await settle(300); assert(/outline/i.test(await page.locator('[data-k="cuts"]').innerText()), 'the outline is on the back'); await page.screenshot({ path: path.join(out, 'gcode-back.png') });
  const [d] = await Promise.all([page.waitForEvent('download', { timeout: 60000 }), page.click('[data-k="save-gcode"]')]); assert(/\.zip$/.test(d.suggestedFilename()), d.suggestedFilename()); const file = path.join(dl, 'gcode-' + d.suggestedFilename()); await d.saveAs(file); const raw = fs.readFileSync(file).toString('latin1'); for (const w of ['READ ME FIRST.txt', '-top.cnc', '-back.cnc']) assert(raw.includes(w), w);
  const box = page.locator('#cam-blankL'); await box.fill('21'); await box.press('Tab'); await settle(400); assert(await page.locator('[data-k="save-gcode"]').count() === 0 || await page.locator('[data-k="save-gcode"]').isDisabled(), 'a change means making it again before it can be saved'); await page.keyboard.press('Escape'); await settle(200);
  if (!on) { await openSec('body'); await arm.click(); await settle(500); }
});
await step('a carved top: turned on, a line dragged on the drawing keeps its place, and the step templates follow', async () => {
  const before = await state(); await openSec('body'); await page.locator('[data-grp="cont-carve"] .gh input').click(); await settle(900);
  let d = await state(); assert(d.body.carve.on && !d.body.edgeBevel.on, 'on'); assert(await page.locator('[data-k="topo"]').count() >= 4, 'topographic lines on the drawing');
  const h = await page.locator('[data-k="topo"]').nth(2).evaluate((p) => { const l = p.getTotalLength(), q = p.getPointAtLength(l * 0.45), m = p.getScreenCTM(); return [q.x * m.a + q.y * m.c + m.e, q.x * m.b + q.y * m.d + m.f]; });
  await page.mouse.move(...h); await page.mouse.down(); await page.mouse.move(h[0] + 14, h[1] - 4, { steps: 5 }); await page.mouse.up(); await settle(900);
  d = await state(); assert(d.body.carve.pulls.length === 1, `${d.body.carve.pulls.length} pulled places`); await page.screenshot({ path: path.join(out, 'carve.png') });
  await page.click('[data-k="carve-3d"]'); await settle(3000); await page.screenshot({ path: path.join(out, 'carve3d.png') }); await page.click('[data-k="carve-3d"]'); await settle(300);
  await page.click('button:text-is("Templates")'); await page.waitForSelector('text=/Carving template 1/', { timeout: 60000 }); await page.click('button:text-is("Drawing")');
  for (let i = 0; i < 9 && JSON.stringify(await state()) !== JSON.stringify(before); i++) { await page.click('button[aria-label="Undo"]'); await settle(150); }
  assert(JSON.stringify(await state()) === JSON.stringify(before), 'undo walks it back');
});
await step('a semi-hollow body: chambers, an F-hole that drags, its points, and a loaded shape', async () => {
  const before = await state(); await openSec('shape'); await page.locator('[data-grp="shape-hollow"] .gh input').click(); await settle(700);
  assert(await page.locator('[data-chamber]').count() >= 2, 'chambers on the drawing'); await addFrom('shape-fholes', '[data-fhole="f"]'); await settle(700);
  let d = await state(); assert(d.fholes.length === 1 && d.fholes[0].shape === 'f', 'an F-hole'); const x0 = d.fholes[0].x, y0 = d.fholes[0].y, p = await toScreen(x0, y0);
  await page.mouse.move(p.x, p.y); await page.mouse.down(); await page.mouse.move(p.x + 6, p.y + 12, { steps: 4 }); await page.mouse.up(); await settle(500);
  d = await state(); assert(d.fholes[0].x > x0 && d.fholes[0].y < y0, 'it was dragged'); await page.screenshot({ path: path.join(out, 'semi-hollow.png') });
  await page.click('[data-k="fhole-points"]'); await settle(400); assert(await page.locator('.stage [data-k="node"]').count() > 8, 'its points'); await page.click('[data-k="fhole-points"]');
  await page.locator('[data-k="fhole-input"]').setInputFiles({ name: 'hole.svg', mimeType: 'image/svg+xml', buffer: Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" width="40mm" height="90mm" viewBox="0 0 40 90"><path d="M5 5H25V85H5Z"/></svg>') }); await settle(700);
  d = await state(); assert(d.fholes.length === 2 && d.fholes[1].shape === 'free' && d.fholes[1].twin, 'a loaded shape comes as a pair'); near(Math.max(...d.fholes[1].outline.nodes.map((n) => n.y)), 40, 0.2, 'at its true size');
  await page.click('[data-k="chambers-points"]'); await settle(600); d = await state(); assert(d.body.hollow.drawn && d.chambers.length >= 2, 'chambers as points');
  for (let i = 0; i < 12 && JSON.stringify(await state()) !== JSON.stringify(before); i++) { await page.click('button[aria-label="Undo"]'); await settle(150); }
  assert(JSON.stringify(await state()) === JSON.stringify(before), 'undo walks it back');
});

await step('a Bigsby, lipstick pickups and a floating pickguard on its clip, on the drawing and in 3D; more F-hole shapes', async () => {
  const before = await state(); await openSec('bridge'); await page.selectOption('#bridge-type', 'bigsbyB7'); await settle(700);
  assert(await page.locator('[data-k="vibrato"]').count() === 1, 'its bars and hinge on the drawing'); await setField('#br-tip', '170 mm'); let d = await state(); near(d.bridge.params.tip, 170, 0.01, 'its reach can be measured and typed');
  await openSec('pickups'); await addFrom('pickups-list', '[data-add="lipstick"]'); await settle(500); d = await state(); assert(d.pickups.some((p) => p.type === 'lipstick'), 'a lipstick pickup');
  await openSec('controls'); await addFrom('ctl-plates', '[data-guard="floating"]'); await settle(700); d = await state(); const own = d.plates[d.plates.length - 1];
  assert(own.float && own.float.lift === 4 && d.controls.every((c) => c.mount !== own.id), 'it floats, and takes no parts out of the wood'); assert(await page.locator('[data-k="clip"]').count() === 1, 'its clip');
  const clip = () => page.locator('[data-k="clip"]').getAttribute('d'), was = await clip(), n = await page.locator(`[data-k="pscrew"][data-id="${own.id}"]`).last().evaluate((e) => { const b = e.getBoundingClientRect(); return [b.x + b.width / 2, b.y + b.height / 2]; });
  await page.mouse.move(...n); await page.mouse.down(); await page.mouse.move(n[0] - 2, n[1] - 14, { steps: 4 }); await page.mouse.up(); await settle(600); assert(await clip() !== was, 'the clip goes with its screw');
  await page.screenshot({ path: path.join(out, 'floating.png') });
  await page.locator(`[data-k="plate"][data-id="${own.id}"]`).first().click({ position: { x: 25, y: 40 } }); if (!(await page.locator('#pl-float').count())) await page.locator('[data-card="plate"] .head, .card .head').last().click();
  await setField('#pl-lift', '6 mm'); d = await state(); near(d.plates.find((p) => p.id === own.id).float.lift, 6, 0.01, 'its height');
  await page.click('.tabs button:text-is("3D"), button:text-is("3D")'); await settle(2500); await page.screenshot({ path: path.join(out, 'bigsby3d.png') }); await page.click('button:text-is("Drawing")');
  await openSec('shape'); await page.locator('[data-grp="shape-hollow"] .gh input').click(); await settle(700); await addFrom('shape-fholes', '[data-fhole="violin"]'); await settle(1200);
  d = await state(); assert(d.fholes[0].shape === 'violin', 'a violin F'); await page.selectOption('select[aria-label="Shape of the hole"]', 'sweep'); await settle(500); d = await state(); assert(d.fholes[0].shape === 'sweep', 'changed to another'); assert(await page.locator('select[aria-label="Shape of the hole"] option').count() === 12, 'twelve shapes');
  for (let i = 0; i < 25 && JSON.stringify(await state()) !== JSON.stringify(before); i++) { await page.click('button[aria-label="Undo"]'); await settle(120); }
  assert(JSON.stringify(await state()) === JSON.stringify(before), 'undo walks it back');
});

await step('every bubble says what to do: no sources, none empty, none long', async () => {
  page.setDefaultTimeout(15000);
  const seen = new Map(), stage = async (k) => { await page.click(`.stages [data-stage="${k}"]`); await settle(250); };
  const read = async (where) => {
    for (const b = page.locator('.panel .gh h3 button[aria-expanded="false"]'); await b.count();) await b.first().click();
    await settle(150);
    const got = await page.evaluate(() => ({ marks: [...document.querySelectorAll('.panel .basis')].map((e) => e.getAttribute('aria-label') || ''), tips: [...document.querySelectorAll('.panel .tipwrap .pop')].map((e) => [...e.querySelectorAll('.tip')].map((p) => p.textContent.trim())).filter((q) => q.length) }));
    for (const t of got.marks) seen.set(t, { where, max: 260 });
    for (const q of got.tips) { assert(q.join(' ').length <= 620, `${where}: a bubble of ${q.join(' ').length} characters: ${q.join(' ')}`); for (const t of q) seen.set(t, { where, max: 330 }); }
  };
  const all = async (grp) => { for (const c of await page.locator(`[data-grp="${grp}"] .gh label.switch input:not(:checked)`).all()) { await c.click(); await settle(150); } };
  for (const k of await page.locator('.stages [data-stage]').evaluateAll((l) => l.map((e) => e.getAttribute('data-stage')))) {
    await stage(k); await read(k);
    for (const id of await page.locator('.panel [data-grp]').evaluateAll((l) => l.map((e) => e.getAttribute('data-grp')))) await all(id);
    await read(k + ', all on');
    for (const sel of await page.locator('.panel select').evaluateAll((l) => l.filter((e) => e.id === 'bridge-type' || e.id === 'neck-preset').map((e) => '#' + e.id))) {
      const was = await page.inputValue(sel);
      for (const v of await page.locator(sel + ' option').evaluateAll((l) => l.map((e) => e.value))) { await page.selectOption(sel, v); await settle(120); await read(`${k}, ${v}`); }
      await page.selectOption(sel, was);
    }
    for (const seg of ['Volute shape', 'Kind']) for (const b of await page.locator(`.panel .row:has(> label:text-is("${seg}")) .seg button`).all()) { if (await b.isVisible()) { await b.click(); await settle(200); await read(`${k}, ${seg}`); } }
    for (const c of await page.locator('.panel .card .head').all()) { if (await c.isVisible()) { await c.click(); await settle(200); await read(k + ', a card'); await c.click(); } }
  }
  await stage('neck'); await page.locator('.parts button:text-is("Fretboard")').click(); await settle(300); await read('fretboard');
  await page.click('[data-k="board-start"]').catch(() => {}); await settle(600); await read('fretboard, live');
  for (const v of ['blocks', 'trapezoids', 'dots']) { await page.selectOption('#fb-inlayStyle', v); await settle(150); await read('inlays, ' + v); }
  await page.click('.mode button:text-is("Fretboard only")'); await settle(600); await read('fretboard only');
  assert(seen.size > 90, `${seen.size} bubble texts read`);
  fs.writeFileSync(path.join(out, 'bubbles.txt'), [...seen].map(([t, w]) => `[${w.where}] ${t}`).join('\n'));
  for (const [t, w] of seen) {
    assert(t.length > 10, `${w.where}: an empty bubble`);
    assert(t.length <= w.max, `${w.where}: ${t.length} characters: ${t}`);
    assert(!/\bsources?\b|starting value|starting size|published|Warmoth|StewMac|Fralin|Black Chapel|assumed/i.test(t), `${w.where}: says where a number came from: ${t}`);
  }
  // and one on the screen: no heading, no source line
  await page.click('.mode button:not(:text-is("Fretboard only"))'); await settle(400); await stage('neck');
  await page.locator('.panel .basis').first().hover(); await settle(300);
  const pop = page.locator('.basis .pop'); assert(await pop.count() === 1 && await pop.locator('.src, .k').count() === 0, 'the bubble holds only the instruction');
  await page.screenshot({ path: path.join(out, 'bubble.png') });
});
await step('a back cavity steps down for a flush cover: screws or magnets dragged along the ledge, an end to press, a notch or a hole', async () => {
  await openSec('controls'); await settle(200); const was = await state();
  await addFrom('ctl-routs', 'button:text-is("Back cavity")'); await settle(500); let d = await state(); const id = d.cavities[d.cavities.length - 1].id, mine = async () => (await state()).cavities.find((q) => q.id === id);
  assert(d.cavities.length === was.cavities.length + 1 && (await mine()).cover, 'it starts with a flush cover'); assert(await page.locator('.facepick button.on').innerText() === 'Back', 'the drawing turns to the back');
  assert(await page.locator('.stage [data-k="cfix"]').count() === 4 && await page.locator('[data-k="cover-nodepth"]').count() === 1, 'four screws, their depth still to enter'); await page.screenshot({ path: path.join(out, 'cover-screws.png') });
  await setField('#cv-pilotdeep', '9 mm'); await settle(200); assert(await page.locator('[data-k="cover-nodepth"]').count() === 0, 'entered');
  await page.click('[aria-label="Held in by"] button:text-is("Magnets")'); await settle(200);
  assert(await page.locator('[data-k="cover-nomagnet"]').count() === 1 && await page.locator('.stage [data-k="cfix"]').count() === 0, 'it asks for the size first'); await page.screenshot({ path: path.join(out, 'cover-ask.png') });
  assert(/^5 x 2 mm/.test(await page.locator('#cv-magnet option').nth(1).innerText()), 'metric sizes first'); await page.click('[aria-label="Magnets sold in"] button:text-is("Inches")'); await page.selectOption('#cv-magnet', '1/4 x 1/8 in'); await settle(200); near((await mine()).lid.magD, 6.35, 0.001, 'inches');
  await page.selectOption('#cv-magnet', 'own'); await page.click('[aria-label="Magnets sold in"] button:text-is("Millimeters")'); await setField('#cv-magd', '7'); await setField('#cv-magt', '2.5'); await settle(200); near((await mine()).lid.magD, 7, 0.001, 'a size of their own, in millimeters'); near((await mine()).lid.magT, 2.5, 0.001);
  await page.selectOption('#cv-magnet', '6 x 3 mm'); await settle(200); assert(await page.locator('[data-k="cover-nomagnet"]').count() === 0 && await page.locator('#cv-magd').count() === 0, 'picked'); await page.selectOption('#cv-open', 'tip'); await settle(300);
  assert(await page.locator('[data-k="cover-tip"]').count() === 1 && /lifts about/.test(await page.locator('[data-k="cover-rise"]').innerText()), 'the end to press shows, and what it does');
  const spot = (i) => page.locator(`.stage [data-k="cfix"][data-i="${i}"] circle`).last().evaluate((e) => ({ x: +e.getAttribute('cx'), y: +e.getAttribute('cy') })), a = await spot(0), b = await spot(1);
  await dragWorld(a, { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 + 20 }); await settle(300); const c = await spot(0); assert(Math.hypot(c.x - a.x, c.y - a.y) > 8, 'dragged'); assert((await mine()).lid.at.length === 4, 'and kept where it was put');
  await page.screenshot({ path: path.join(out, 'cover-tip.png') }); await page.click('[data-k="hold-remove"]'); await settle(300); assert((await mine()).lid.n === 3 && await page.locator('.stage [data-k="cfix"]').count() === 3, 'one taken away');
  await page.click('[data-k="cover-even"]'); await settle(200); assert((await mine()).lid.at === null, 'spaced evenly again');
  await page.click('[aria-label="Its floor"] button:text-is("Flat step")'); await page.selectOption('#cv-open', 'notch'); await settle(300); await page.screenshot({ path: path.join(out, 'cover-notch.png') });
  await page.selectOption('#cv-open', 'hole'); await settle(300); assert(await page.locator('[data-k="cover-finger"]').count() === 1, 'the finger hole shows'); assert((await mine()).lid.tipStep === true, 'and the step is remembered');
  await page.selectOption('#cv-open', 'tip'); await tab("3D"); await settle(1500); await page.click('.viewopts [aria-label="View"] button:text-is("Back")'); await settle(1200); assert(await page.locator('#v3-plate').isChecked(), 'the cover is in the 3D picture'); await page.screenshot({ path: path.join(out, 'cover-3d.png') });
  await page.locator('#v3-plate').uncheck(); await settle(800); await page.screenshot({ path: path.join(out, 'cover-3d-off.png') }); await page.locator('#v3-plate').check(); await tab("Drawing"); await settle(400);
  for (let i = 0; i < 25 && JSON.stringify(await state()) !== JSON.stringify(was); i++) await page.click('button[aria-label="Undo"]'); assert(JSON.stringify(await state()) === JSON.stringify(was), 'undone');
});
// "Let's get this published on blackchapelstudios.com as a beta. I want to get some people using it and testing it."
await step('the page says it is a beta, and a problem can be reported in words that are copied, never sent', async () => {
  for (const mode of ['guitar', 'fretboard']) {
    if (mode === 'fretboard') await page.evaluate(() => { location.hash = '#fretboard'; }); await settle(500);
    await page.click('[data-k="beta"]'); const words = await page.inputValue('#beta-report'); assert(/Version: \d+\.\d+\.\d+/.test(words) && /Browser: Mozilla/.test(words) && (mode === 'guitar' ? /Where: Guitar or bass/ : /Where: Fretboard only/).test(words), words);
    assert(await page.getAttribute('[data-k="contact"]', 'href') === 'https://www.blackchapelstudios.com/contact', 'the contact page'); await page.click('[data-k="copy-report"]'); await settle(200); assert(/Copied|Press Ctrl/.test(await page.locator('.report [role="status"]').innerText()), 'it says what to do next');
    if (mode === 'guitar') await page.screenshot({ path: path.join(out, 'beta.png') }); await page.keyboard.press('Escape');
  }
  await page.evaluate(() => { location.hash = '#design'; }); await settle(500);
});
await browser.close();

await step('when the page stops, the design can still be saved to a file and the error reported', async () => {
  const mine = JSON.stringify({ ...defaultDesign(), name: 'Rescue me' });
  const o = await open({ init: `if (!sessionStorage.getItem('x')) { sessionStorage.setItem('x', '1'); localStorage.setItem('bcs.gd.design', ${JSON.stringify(mine)}); const was = Array.prototype.flatMap; window.__stop = () => { Array.prototype.flatMap = function () { throw new Error('made to stop by the test'); }; setTimeout(() => { Array.prototype.flatMap = was; }, 1500); }; }` });
  try {
    await o.page.evaluate(() => window.__stop()); await o.page.fill('.top input.name', 'Rescue me too').catch(() => {}); await o.page.waitForSelector('[data-k="rescue"]', { timeout: 8000 }); await o.page.waitForTimeout(1700);
    assert(/made to stop by the test/.test(await o.page.inputValue('#beta-report')), 'the error is in the report'); await o.page.screenshot({ path: path.join(out, 'stopped.png') });
    const [d] = await Promise.all([o.page.waitForEvent('download'), o.page.click('[data-k="rescue"]')]); assert(/\.bcguitar$/.test(d.suggestedFilename()), d.suggestedFilename());
    const kept = JSON.parse(fs.readFileSync(await d.path(), 'utf8')); assert(/^Rescue me/.test(kept.name) && kept.outline.nodes.length > 3, 'the whole design');
  } finally { await o.browser.close(); }
});

const pass = results.filter((r) => r.ok).length;
for (const r of results) console.log(`${r.ok ? 'PASS' : 'FAIL'}  ${r.name}${r.note ? '\n      ' + r.note : ''}`);
console.log(`\n${pass} of ${results.length} passed`);
fs.writeFileSync(path.join(out, 'interact-results.json'), JSON.stringify({ results, files }, null, 1));
process.exit(pass === results.length ? 0 : 1);
