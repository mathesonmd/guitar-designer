// The printable grid sheet (src/model/gridsheet.js has its layout), as a PDF of six pages to tape together.
import { jsPDF } from 'jspdf';
import { GRIDS, MARKS, PAPERS, SHEET, pagesOf } from '../model/gridsheet.js';

const BLUE = { faint: [205, 226, 244], mid: [178, 210, 238], strong: [138, 184, 226], word: [110, 160, 208] };

// `neck` (optional) is what to draw faintly for the neck: { lines: [[a, b], ...], words: [{ x, y, text }] }.
export function sheetPDF({ paper = 'letter', grid = 'in', neck = null } = {}) {
  const L = pagesOf(paper), G = GRIDS[grid] || GRIDS.in, F = SHEET.frame, y0 = SHEET.mid - F.y, y1 = SHEET.mid + F.y, m = L.margin;
  const doc = new jsPDF({ unit: 'mm', format: PAPERS[paper] ? paper : 'letter', orientation: 'landscape', compress: true });
  L.pages.forEach((pg, n) => {
    if (n) doc.addPage(PAPERS[paper] ? paper : 'letter', 'landscape');
    const X = (x) => m + (x - pg.x0), Y = (y) => m + (pg.y1 - y), line = (a, b) => doc.line(X(a.x), Y(a.y), X(b.x), Y(b.y));
    doc.saveGraphicsState(); doc.rect(m, m, pg.w, pg.h, null); doc.clip(); doc.discardPath();
    // the grid, counted from the centerline and the scale line
    for (const pass of ['faint', 'mid', 'strong']) {
      doc.setDrawColor(...BLUE[pass]); doc.setLineWidth(pass === 'strong' ? 0.3 : pass === 'mid' ? 0.18 : 0.12);
      const kind = (k) => (k % G.major === 0 ? 'strong' : k % G.mid === 0 ? 'mid' : 'faint');
      for (let k = Math.ceil(-F.x / G.step); k * G.step <= F.x; k++) if (kind(k) === pass) line({ x: k * G.step, y: y0 }, { x: k * G.step, y: y1 });
      for (let k = Math.ceil(y0 / G.step); k * G.step <= y1; k++) if (kind(k) === pass) line({ x: -F.x, y: k * G.step }, { x: F.x, y: k * G.step });
    }
    doc.setTextColor(...BLUE.word); doc.setFontSize(7);
    const big = G.step * G.major;
    for (let k = Math.ceil(-F.x / big); k * big <= F.x; k++) for (const y of [0, y0 + 2, y1 - 4]) doc.text(G.number(Math.abs(k * big)), X(k * big + 0.8), Y(y + 0.8));
    for (let k = Math.ceil(y0 / big); k * big <= y1; k++) if (k) for (const x of [0, -F.x, F.x - 6]) doc.text(G.number(k * big), X(x + 0.8), Y(k * big + 0.8));
    // the centerline, the scale line and the edge of the drawing space
    doc.setDrawColor(...BLUE.word); doc.setLineWidth(0.5);
    line({ x: 0, y: y0 }, { x: 0, y: y1 }); line({ x: -F.x, y: 0 }, { x: F.x, y: 0 });
    doc.setLineWidth(0.3); doc.rect(X(-F.x), Y(y1), 2 * F.x, 2 * F.y, 'S');
    doc.setFontSize(9); doc.text('Scale line: the bridge saddles', X(-F.x + 12), Y(2)); doc.text('Centerline', X(6.5), Y(y0 + 12));
    if (neck) { doc.setLineWidth(0.4); neck.lines.forEach(([a, b]) => line(a, b)); neck.words.forEach((w) => doc.text(w.text, X(w.x), Y(w.y))); }
    // the marks the photo is squared up from
    for (const p of [...MARKS.corners, ...MARKS.others]) {
      doc.setFillColor(0, 0, 0); doc.circle(X(p.x), Y(p.y), SHEET.mark.ring, 'F');
      doc.setFillColor(255, 255, 255); doc.circle(X(p.x), Y(p.y), SHEET.mark.white, 'F');
      doc.setFillColor(0, 0, 0); doc.circle(X(p.x), Y(p.y), MARKS.corners.includes(p) ? SHEET.mark.dot : SHEET.mark.side, 'F');
    }
    doc.setFillColor(0, 0, 0); doc.circle(X(MARKS.dot.x), Y(MARKS.dot.y), MARKS.dotR, 'F');
    doc.restoreGraphicsState();

    // where the pages lie over each other: a dashed line at the edge of the shared strip, and crosses that both pages print
    const right = pg.col < L.cols - 1, left = pg.col > 0, below = pg.row < L.rows - 1, above = pg.row > 0, o = L.overlap;
    doc.setDrawColor(...BLUE.word); doc.setLineWidth(0.15); doc.setLineDashPattern([1.5, 1.5], 0);
    if (right) doc.line(m + pg.w - o, m, m + pg.w - o, m + pg.h); if (left) doc.line(m + o, m, m + o, m + pg.h);
    if (below) doc.line(m, m + pg.h - o, m + pg.w, m + pg.h - o); if (above) doc.line(m, m + o, m + pg.w, m + o);
    doc.setLineDashPattern([], 0); doc.setLineWidth(0.25);
    const cross = (x, y) => { doc.line(x - 4, y, x + 4, y); doc.line(x, y - 4, x, y + 4); doc.circle(x, y, 2, 'S'); };
    for (const x of [left ? m + o / 2 : null, right ? m + pg.w - o / 2 : null]) if (x !== null) for (const f of [0.25, 0.75]) cross(x, m + pg.h * f);
    for (const y of [above ? m + o / 2 : null, below ? m + pg.h - o / 2 : null]) if (y !== null) for (const f of [0.2, 0.8]) cross(m + pg.w * f, y);
    doc.setDrawColor(...BLUE.strong); doc.setLineWidth(0.1); doc.rect(m, m, pg.w, pg.h, 'S');
    // which page this is, and the bar to measure
    const tx = m + (left ? o + 14 : 44), by = m + pg.h - (below ? o + 14 : 30);
    doc.setFontSize(8); doc.setTextColor(...BLUE.word); doc.setDrawColor(...BLUE.word); doc.setLineWidth(0.4);
    doc.text(`Page ${n + 1} of ${L.pages.length}: row ${pg.row + 1}, ${pg.col ? 'right' : 'left'}. Print at 100%, on its side. ${G.say}`, tx, by + 5);
    doc.line(tx, by, tx + SHEET.bar, by); for (const x of [tx, tx + SHEET.bar]) doc.line(x, by - 2, x, by + 2);
    doc.text('This bar is 6 in (152.4 mm) long', tx + 40, by - 1.5);
  });
  return { data: doc.output('arraybuffer'), pages: L.pages.length };
}

// What to draw faintly for the neck: the fretboard's edges, its end and the pocket's end.
export function neckGuide(halfAt, { heelY, top }) {
  const a = halfAt(heelY), b = halfAt(top);
  return { lines: [[{ x: -a, y: heelY }, { x: -b, y: top }], [{ x: a, y: heelY }, { x: b, y: top }], [{ x: -a, y: heelY }, { x: a, y: heelY }]], words: [{ x: 6.5, y: heelY + 3, text: 'End of the neck' }] };
}
