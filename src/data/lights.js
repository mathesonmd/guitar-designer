// The lights of the 3D picture (src/ui/View3D.jsx). Added together they may never pass full brightness on a face turned any way at all:
// past that, light wood and white paint burn out to a flat white or yellow and their shape is lost (test/lights.test.mjs).
//   sky, ground   the light that comes from everywhere, a little stronger from above
//   from          [brightness, x, y, z] for each lamp, where it stands. The lamps are nearly white, so a color looks like itself.
export const LIGHTS = {
  color: 0xfffaf3, sky: 0.5, ground: 0.28,
  from: {
    key: [0.48, 480, 430, 700],    // slanted, so an arm bevel or belly cut reads against the flat beside it
    fill: [0.08, -500, 200, 400],
    rim: [0.12, -420, 380, -600],
    back: [0.42, 520, -300, -430], // the back's own, low and from one side
  },
};
// How brightly a face turned toward `n` (a unit vector) is lit, 1 = the color as it was chosen.
export function brightness(n, L = LIGHTS) {
  let v = L.ground + (L.sky - L.ground) * (n[1] / 2 + 0.5);
  for (const [i, ...p] of Object.values(L.from)) v += i * Math.max(0, (n[0] * p[0] + n[1] * p[1] + n[2] * p[2]) / Math.hypot(...p));
  return v;
}

// How rough painted wood looks, 0 a mirror to 1 chalk. Below about 0.4 the main lamp's reflection turns a patch of any color white.
export const PAINT_ROUGH = 0.46;
