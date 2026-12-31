// The moves of toolpaths.js written as G-code: plain G0, G1, G2 and G3 with absolute coordinates, and arc centers as I and J
// from the start of the arc. No canned cycles, no subroutines and no cutter compensation, so there is little for one control to
// read differently from another. Tool changes are "T3 M6", with "G43 H3" after them when the control keeps tool lengths. For `control: 'centroid'` the file follows the post that Avid CNC
// publishes for its Centroid (EX) controllers, version 1.2: comments after a semicolon, and "G53 Z0", which sends Z all the way up, at the
// start, after each change of bit and at the end. The bit then goes across while it is up there, clear of a tool rack and clamps, and
// only then down. The start of the file is that post's too, word for word: no G54 and no G49. A file the owner cut on his own router (Aspire, that post)
// changes bits with "T6 M6" and writes no G43, so there the control's own tool change sets the length. A G49 of ours would switch that length off, and a
// G54 would leave a work zero kept in another place, so neither is written for it. G43 stays a choice (`post.lengths`).

const plain = (s) => String(s).normalize('NFKD').replace(/[\u2018\u2019]/g, "'").replace(/[^\x20-\x7e]/g, '').replace(/[()]/g, ' ').replace(/ +/g, ' ').trim();

// `sides` from toolpaths(), `tools` { key: { n, rpm, feed, plunge } } in mm and minutes. `post`: { units, changer, lengths, zero,
// wait, control }. With no changer each bit has a file of its own. Returns [{ side, title, bits, text, minutes, name }].
export function writeGcode(sides, plan, tools, post) {
  const inch = post.units === 'in', k = inch ? 1 / 25.4 : 1, dp = inch ? 4 : 3, zero = post.zero === 'bed' ? 0 : plan.T, num = (v) => { const s = (v * k).toFixed(dp); return +s === 0 ? '0.0' : s.replace(/0+$/, '').replace(/\.$/, '.0'); }, fnum = (v) => (v * k).toFixed(inch ? 1 : 0), sizes = new Map(plan.bits.map((b) => [b.key, b])), high = plan.T + plan.shop.safe, files = [], cen = post.control === 'centroid';
  sides.forEach((side, at) => {
    const groups = []; for (const s of side.steps) { const g = groups[groups.length - 1]; if (g && (post.changer || g.bit === s.bit)) g.steps.push(s); else groups.push({ bit: s.bit, steps: [s] }); }
    groups.forEach((grp, gi) => {
      const L = [], say = (s) => L.push(cen ? `; ${plain(s)}` : `(${plain(s)})`), bits = [...new Set(grp.steps.map((s) => s.bit))]; let pos = { x: null, y: null, z: null }, f = null, minutes = 0, mode = '';
      const same = (a, b) => num(a) === num(b);
      const go = (g, to, feed, arc) => {
        // An arc whose ends round to the same point would be run as a whole circle. One that short is written as a line, or not at all.
        if (arc && ((same(to.x, pos.x) && same(to.y, pos.y)) || Math.hypot(to.x - pos.x, to.y - pos.y) < 0.1)) { go('G1', to, feed); return; }
        const w = []; if (g !== mode) { w.push(g); mode = g; } for (const a of ['x', 'y', 'z']) if (to[a] !== undefined && (pos[a] === null || num(to[a] - (a === 'z' ? zero : 0)) !== num(pos[a] - (a === 'z' ? zero : 0)))) w.push(a.toUpperCase() + num(to[a] - (a === 'z' ? zero : 0)));
        if (arc) { w.push(`I${num(arc.i - pos.x)}`, `J${num(arc.j - pos.y)}`); if (!w.some((q) => q[0] === 'X')) w.push('X' + num(to.x)); if (!w.some((q) => q[0] === 'Y')) w.push('Y' + num(to.y)); if (mode === g && !/^G/.test(w[0])) w.unshift(g); }
        const moves = w.some((q) => /^[XYZ]/.test(q)); if (!moves) { if (w[0] === g) mode = ''; return; }
        if (feed && fnum(feed) !== f) { f = fnum(feed); w.push('F' + f); }
        if (pos.x !== null) { const l = arc ? Math.abs(turn(pos, to, arc)) * Math.hypot(pos.x - arc.i, pos.y - arc.j) : Math.hypot((to.x ?? pos.x) - pos.x, (to.y ?? pos.y) - pos.y, (to.z ?? pos.z) - (pos.z ?? high)); minutes += l / (feed || post.rapid || 5000); }
        L.push(w.sort((p, q) => 'GXYZIJF'.indexOf(p[0]) - 'GXYZIJF'.indexOf(q[0])).join(' ')); pos = { ...pos, ...Object.fromEntries(Object.entries(to).filter(([, v]) => v !== undefined)) };
      };
      say(`${plan.name || 'Guitar'}: ${side.title}${sides.length > 1 ? `, cut ${at ? 'second' : 'first'}` : ''}${groups.length > 1 ? `, file ${gi + 1} of ${groups.length}` : ''}`); say('Black Chapel Studios Guitar Designer');
      say(`Blank ${num(plan.W)} x ${num(plan.L)} x ${num(plan.T)} ${inch ? 'inches' : 'mm'}`); say(`X0 Y0 is the bottom left corner of the blank. Z0 is the ${post.zero === 'bed' ? 'machine bed' : 'face that is up'}`);
      for (const b of bits) say(`T${tools[b].n}: ${num(sizes.get(b).d)} ${sizes.get(b).what}`); say('BETA. Run it in the air first');
      if (cen) L.push('G53 Z0', 'G17 G40', inch ? 'G20' : 'G21', 'G80', 'G90'); else L.push(`${inch ? 'G20' : 'G21'} G17 G90 G40${post.lengths ? ' G49' : ''} G80 G94`, 'G54'); let spindle = null, aloft = false;
      for (const s of grp.steps) {
        const t = tools[s.bit];
        if (spindle !== s.bit) { if (spindle) { go('G0', { z: high }); L.push('M5'); } mode = ''; f = null; if (post.changer) { L.push(`T${t.n} M6`); if (cen) L.push('G53 Z0'); } if (post.lengths) L.push(`G43 H${t.n}`); L.push(`S${Math.round(t.rpm)} M3`); if (post.wait > 0) L.push(`G4 P${post.wait}`); spindle = s.bit; pos = { x: null, y: null, z: null }; minutes += (post.change || 0) / 60; aloft = cen; if (!aloft) go('G0', { z: high }); }
        say(`${s.op.n}. ${s.name}`);
        for (const m of s.moves) {
          if (m.k === 'over') { if (aloft) { go('G0', { x: m.x, y: m.y }); go('G0', { z: high }); aloft = false; } else { go('G0', { z: high }); go('G0', { x: m.x, y: m.y }); } }
          else if (m.k === 'down') { if (m.gentle) { go('G0', { z: Math.max(m.z, Math.min(high, plan.T + 1)) }); go('G1', { z: m.z }, t.plunge); } else go('G0', { z: Math.min(m.z, high) }); }
          else if (m.k === 'lift') go('G0', { z: m.z });
          else if (m.k === 'cut') go('G1', { x: m.x, y: m.y, z: m.z }, m.slow && pos.z !== null && m.z < pos.z - 1e-6 ? (Math.hypot(m.x - pos.x, m.y - pos.y) > 1e-6 ? Math.min(t.feed, t.plunge * 2) : t.plunge) : t.feed);
          else if (m.k === 'arc') go(m.ccw ? 'G3' : 'G2', { x: m.x, y: m.y, z: m.z }, t.feed, m);
        }
        // the dowels go in before anything else is cut
        if (s.op.layers.includes('DOWELS')) { go('G0', { z: high }); if (cen) { L.push('G53 Z0'); aloft = true; mode = ''; pos = { ...pos, z: null }; } L.push('M5'); say('Push the dowels in, below the surface of the wood, then press start'); L.push('M0', `S${Math.round(t.rpm)} M3`); }
      }
      go('G0', { z: high }); if (cen) L.push('G53 Z0'); L.push('M5'); if (post.lengths && !cen) L.push('G49'); L.push('M30', '');
      files.push({ side: side.side, title: side.title, order: at, bits, minutes, text: L.join('\r\n') });
    });
  });
  return files;
}
function turn(a, b, m) { let t = Math.atan2(b.y - m.j, b.x - m.i) - Math.atan2(a.y - m.j, a.x - m.i); if (m.ccw) { while (t <= 1e-9) t += 2 * Math.PI; } else while (t >= -1e-9) t -= 2 * Math.PI; return t; }
