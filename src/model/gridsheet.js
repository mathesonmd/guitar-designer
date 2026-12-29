// The grid sheet: paper to print, tape together, draw a guitar on, photograph and bring back at its true size.
// Everything is in the drawing's own millimeters: x = 0 is the centerline, y = 0 the scale line, y grows to the neck.
// The marks and the drawing space sit in the same places whatever the paper and the grid, so a photo needs no code to
// say which sheet it shows. These sizes are the layout of the sheet itself, not dimensions of a guitar.
export const SHEET = {
  mid: 64,                                   // the drawing's y at the middle of the sheet, so every starting body fits
  frame: { x: 230, y: 271 },                 // the space to draw in, each way from the middle
  mark: { ring: 9, white: 6, dot: 3, side: 4 }, // the radius of a mark's black ring, the white inside it and its black dot (a corner's, and the bigger one of the marks between)
  bar: 152.4,                                // the bar on every page for checking the printer: 6 in
};
const at = (x, v) => ({ x, y: SHEET.mid + v });
// Four corner marks going round from the top left, three more down each side, and a lone black dot that says which corner is the top left.
export const MARKS = {
  corners: [at(-242, 264), at(242, 264), at(242, -264), at(-242, -264)],
  // unevenly spaced, and with bigger dots, so that none of them can be taken for a corner
  others: [at(-242, 150), at(242, 120), at(-242, 30), at(242, -45), at(-242, -120), at(242, -165)],
  dot: at(-242, 236), dotR: 4,
};
// The part of the sheet that is kept from a photo: the space to draw in, with a little round it.
export const VIEW = { x0: -232, y1: SHEET.mid + 273, width: 464, height: 546, per: 2.5 };
export const PAPERS = { letter: { label: 'Letter', w: 279.4, h: 215.9 }, a4: { label: 'A4', w: 297, h: 210 } };

// The pages, each one lying on its side: two across and three down, sharing a strip `overlap` wide with the next page.
export function pagesOf(paper, { margin = 10, overlap = 10 } = {}) {
  const P = PAPERS[paper] || PAPERS.letter, w = P.w - 2 * margin, h = P.h - 2 * margin, cols = 2, rows = 3, out = [];
  const W = cols * w - (cols - 1) * overlap, H = rows * h - (rows - 1) * overlap;
  for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) out.push({ row: r, col: c, x0: -W / 2 + c * (w - overlap), y1: SHEET.mid + H / 2 - r * (h - overlap), w, h });
  return { pages: out, cols, rows, margin, overlap, W, H, PW: P.w, PH: P.h };
}

// The grid's lines: every `step` with a heavier one each `major` steps, and the numbers written on those.
export const GRIDS = {
  mm: { label: 'Metric', step: 5, mid: 2, major: 10, say: 'Squares are 5 mm. Numbers are centimeters.', number: (v) => String(Math.round(v / 10)) },
  in: { label: 'Inches', step: 6.35, mid: 2, major: 4, say: 'Squares are 1/4 in. Numbers are inches.', number: (v) => String(Math.round(v / 25.4)) },
};
