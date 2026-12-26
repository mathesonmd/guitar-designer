// One way of moving a 3D picture about, shared by every 3D view, the way three.js's own OrbitControls
// (and most model viewers on the web) do it:
//   drag with the left button            turn it: one full turn for a drag as long as the picture is tall
//   drag with the right or middle one,
//     or the left with Shift or Ctrl     slide it: what is under the pointer stays under the pointer
//   wheel, or two fingers apart          closer or farther, toward the place under the pointer
//   one finger / two fingers             turn / slide and pinch
// `on` holds what the picture does about it: turn(da, dp) in radians, slide(dx, dy) in pixels, and
// zoom(f, x, y): f below 1 is closer, x and y are the pointer from the picture's center, in pixels.
// `on.skip(event)` true leaves a press to whatever is under it (a button, a handle).
const POLE = 0.06; // the picture never tips right over the top or the bottom
export const clampPole = (p) => Math.max(POLE, Math.min(Math.PI - POLE, p));

export function attachOrbit(el, on) {
  const ptrs = new Map();
  let mode = null, was = null;
  const spot = () => { const a = [...ptrs.values()], x = a.reduce((s, p) => s + p.x, 0) / a.length, y = a.reduce((s, p) => s + p.y, 0) / a.length; return { x, y, d: a.length > 1 ? Math.hypot(a[0].x - a[1].x, a[0].y - a[1].y) : 0 }; };
  const about = (x, y) => { const r = el.getBoundingClientRect(); return [x - r.left - r.width / 2, y - r.top - r.height / 2]; };
  const down = (e) => {
    if (on.skip && on.skip(e)) return;
    // without this the browser starts to select or drag the page itself, and takes the pointer away with a "no entry" sign
    e.preventDefault();
    if (document.activeElement && document.activeElement !== document.body && document.activeElement.blur) document.activeElement.blur();
    try { el.setPointerCapture(e.pointerId); } catch (x) { /* the pointer has already gone */ }
    ptrs.set(e.pointerId, { x: e.clientX, y: e.clientY });
    mode = ptrs.size > 1 ? 'pinch' : e.button === 2 || e.button === 1 || e.shiftKey || e.ctrlKey || e.metaKey ? 'slide' : 'turn';
    was = spot();
    el.style.cursor = mode === 'turn' ? 'grabbing' : 'move';
  };
  const move = (e) => {
    if (!ptrs.has(e.pointerId)) return;
    ptrs.set(e.pointerId, { x: e.clientX, y: e.clientY });
    const now = spot(), dx = now.x - was.x, dy = now.y - was.y;
    if (mode === 'turn') { const t = (2 * Math.PI) / Math.max(300, el.clientHeight); on.turn(-dx * t, -dy * t); } else on.slide(dx, dy);
    if (mode === 'pinch' && was.d > 0 && now.d > 0) on.zoom(was.d / now.d, ...about(now.x, now.y));
    was = now;
  };
  const up = (e) => {
    if (!ptrs.delete(e.pointerId)) return;
    if (ptrs.size) { mode = ptrs.size > 1 ? 'pinch' : 'turn'; was = spot(); } else { mode = null; el.style.cursor = ''; }
  };
  const wheel = (e) => {
    if (on.skip && on.skip(e)) return;
    e.preventDefault();
    const d = e.deltaY * (e.deltaMode === 1 ? 16 : e.deltaMode === 2 ? 100 : 1); // (some mice count lines or pages, not pixels)
    on.zoom(Math.exp(Math.max(-240, Math.min(240, d)) * (e.ctrlKey ? 0.01 : 0.0015)), ...about(e.clientX, e.clientY));
  };
  const no = (e) => e.preventDefault();
  const list = [['pointerdown', down], ['pointermove', move], ['pointerup', up], ['pointercancel', up], ['wheel', wheel], ['contextmenu', no], ['dragstart', no], ['selectstart', no]];
  for (const [k, f] of list) el.addEventListener(k, f, { passive: false });
  return () => { for (const [k, f] of list) el.removeEventListener(k, f); };
}
