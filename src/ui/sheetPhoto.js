// The browser's half of bringing a photo in: reading its pixels, squaring it up and tracing it. The working out is in
// src/core/marks.js and src/core/trace.js.
import { findMarks, grayOf, matchMarks, perspective, squareUp } from '../core/marks.js';
import { photoFrame, photoMap, firstLines } from '../core/photoscale.js';
import { traceLine } from '../core/trace.js';
import { MARKS, SHEET, VIEW } from '../model/gridsheet.js';

const loaded = (url) => new Promise((res, rej) => { const i = new Image(); i.onload = () => res(i); i.onerror = rej; i.src = url; });
function pixels(img, w, h) {
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  const x = c.getContext('2d', { willReadFrequently: true }); x.fillStyle = '#fff'; x.fillRect(0, 0, w, h); x.drawImage(img, 0, 0, w, h);
  return x.getImageData(0, 0, w, h).data;
}

// Reads a photo and looks for the sheet's marks. `corners` are in the photo's pixels, going round from the top left.
export async function openPhoto(file) {
  const url = URL.createObjectURL(file);
  try {
    const img = await loaded(url), k = Math.min(1, 2600 / Math.max(img.naturalWidth, img.naturalHeight)), w = Math.round(img.naturalWidth * k), h = Math.round(img.naturalHeight * k);
    if (!w || !h) throw new Error('empty');
    const rgba = pixels(img, w, h), gray = grayOf(rgba), found = findMarks(gray, w, h);
    const dark = (p) => { const x = Math.round(p.x), y = Math.round(p.y); if (x < 1 || y < 1 || x >= w - 1 || y >= h - 1) return false; let paper = 0; for (let a = 0; a < 8; a++) { const m = found[0] ? found[0].size * 0.42 : 8, X = Math.round(x + m * Math.cos(a * 0.785)), Y = Math.round(y + m * Math.sin(a * 0.785)); if (X >= 0 && Y >= 0 && X < w && Y < h) paper = Math.max(paper, gray[Y * w + X]); } return gray[y * w + x] < paper * 0.55; };
    const match = matchMarks(found, MARKS, dark), d = 0.12;
    return { url, w, h, rgba, found, match, corners: match ? match.corners.map(({ x, y }) => ({ x, y })) : [{ x: w * d, y: h * d }, { x: w * (1 - d), y: h * d }, { x: w * (1 - d), y: h * (1 - d) }, { x: w * d, y: h * (1 - d) }] };
  } catch (e) { URL.revokeObjectURL(url); throw e; }
}

// The squared-up picture as a reference for the drawing. `moved` says the corners were set by hand; `bar` is what the
// 6 in bar really measures on the paper, which puts right a printer that shrank the page.
export function photoGhost(ph, corners, moved, bar) {
  const pairs = !moved && ph.match ? ph.match.all : corners.map((at, i) => ({ at, on: MARKS.corners[i] }));
  const see = perspective(pairs.map((p) => p.on), pairs.map((p) => p.at)); if (!see) return null;
  const s = squareUp(ph.rgba, ph.w, ph.h, see, VIEW), c = document.createElement('canvas'); c.width = s.w; c.height = s.h;
  c.getContext('2d').putImageData(new ImageData(s.data, s.w, s.h), 0, 0);
  const k = bar / SHEET.bar, round = (v) => Math.round(v * 1000) / 1000;
  return { image: c.toDataURL('image/jpeg', 0.82), aspect: s.h / s.w, w: round(VIEW.width * k), x: round((VIEW.x0 + VIEW.width / 2) * k), y: round((VIEW.y1 - VIEW.height / 2) * k), rot: 0, sheet: true };
}

// Reads a photo of a guitar, no larger than it needs to be. `url` shows it; `lines` are where its three lines start.
export async function openGuitarPhoto(file) {
  const url = URL.createObjectURL(file);
  try {
    const img = await loaded(url), k = Math.min(1, 3200 / Math.max(img.naturalWidth, img.naturalHeight)), w = Math.round(img.naturalWidth * k), h = Math.round(img.naturalHeight * k);
    if (!w || !h) throw new Error('empty');
    return { url, w, h, lines: firstLines(w, h) };
  } catch (e) { URL.revokeObjectURL(url); throw e; }
}

const asJpeg = (data, w, h) => { const c = document.createElement('canvas'); c.width = w; c.height = h; c.getContext('2d').putImageData(new ImageData(data, w, h), 0, 0); return c.toDataURL('image/jpeg', 0.85); };

// The photo upright and at true size, as a reference for the drawing.
export async function scaledGhost(ph, lines) {
  const map = photoMap({ ...lines, w: ph.w, h: ph.h }), F = map && photoFrame(map, { w: ph.w, h: ph.h, scale: lines.scale }); if (!F) return null;
  const s = squareUp(pixels(await loaded(ph.url), ph.w, ph.h), ph.w, ph.h, map.at, F), round = (v) => Math.round(v * 1000) / 1000;
  return { image: asJpeg(s.data, s.w, s.h), aspect: s.h / s.w, w: round(s.w / F.per), x: round(F.x0 + s.w / F.per / 2), y: round(F.y1 - s.h / F.per / 2), rot: 0, scaled: round(lines.scale) };
}

// The same photo as it is, for sizing by hand. A phone's photo is made smaller, or the browser could not keep the design.
export async function plainPhoto(ph) {
  const k = Math.min(1, 2000 / Math.max(ph.w, ph.h)), w = Math.max(1, Math.round(ph.w * k)), h = Math.max(1, Math.round(ph.h * k));
  return { image: asJpeg(pixels(await loaded(ph.url), w, h), w, h), aspect: ph.h / ph.w };
}

// A picture already on the drawing, opened again to set its lines.
export async function reopenPhoto(gh) { const img = await loaded(gh.image); return { url: gh.image, w: img.naturalWidth, h: img.naturalHeight, lines: firstLines(img.naturalWidth, img.naturalHeight) }; }

// Traces the black line in a photo that is on the drawing, wherever the photo has been put.
export async function tracePhoto(gh) {
  const img = await loaded(gh.image), tall = gh.w * gh.aspect, per = Math.min(2.5, 1600 / Math.max(gh.w, tall), img.naturalWidth / gh.w), w = Math.round(gh.w * per), h = Math.round(tall * per);
  const a = ((gh.rot || 0) * Math.PI) / 180, place = (p) => { const x = p.x / per - gh.w / 2, y = tall / 2 - p.y / per; return { x: (gh.x || 0) + x * Math.cos(a) - y * Math.sin(a), y: (gh.y || 0) + x * Math.sin(a) + y * Math.cos(a) }; };
  return traceLine(grayOf(pixels(img, w, h)), w, h, per, place);
}
