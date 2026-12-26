// The browser's half of bringing a photo in: reading its pixels, squaring it up and tracing it. The working out is in
// src/core/marks.js and src/core/trace.js.
import { findMarks, grayOf, matchMarks, perspective, squareUp } from '../core/marks.js';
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

// Traces the black line in a photo that is on the drawing, wherever the photo has been put.
export async function tracePhoto(gh) {
  const img = await loaded(gh.image), tall = gh.w * gh.aspect, per = Math.min(2.5, 1600 / Math.max(gh.w, tall), img.naturalWidth / gh.w), w = Math.round(gh.w * per), h = Math.round(tall * per);
  const a = ((gh.rot || 0) * Math.PI) / 180, place = (p) => { const x = p.x / per - gh.w / 2, y = tall / 2 - p.y / per; return { x: (gh.x || 0) + x * Math.cos(a) - y * Math.sin(a), y: (gh.y || 0) + x * Math.sin(a) + y * Math.cos(a) }; };
  return traceLine(grayOf(pixels(img, w, h)), w, h, per, place);
}
