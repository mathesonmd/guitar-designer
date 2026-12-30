// What the toolpath tests share: a body, bits with numbers that are only for testing, and a whole job made from them.
import { defaultDesign, normalizeDesign, STARTERS } from '../src/model/design.js';
import { derive } from '../src/model/derive.js';
import { buildCutPlan } from '../src/export/cutplan.js';
import { makeJob } from '../src/cam/job.js';
import { cleanCam } from '../src/data/cam.js';
export const shaped = (key, more = () => {}) => { const d = normalizeDesign({ ...defaultDesign(), outline: JSON.parse(JSON.stringify(STARTERS[key].outline)) }); more(d); return normalizeDesign(d); };
export const cam = (plan, raw = {}) => cleanCam({ ...raw, bits: Object.fromEntries(plan.bits.map((b, i) => [b.key, { n: i + 1, rpm: 18000, feed: 3000, plunge: 800, pass: 6, flute: 30 }])) });
export function job(d, raw = {}, skin = null) {
  const g = derive(d, { tol: 0.005 }), bare = buildCutPlan(d, g, cleanCam(raw)), plan = skin ? buildCutPlan(d, g, cleanCam(raw), skin(d, g, bare)) : bare, shop = cam(plan, raw), it = makeJob(plan, shop, d.units); let r = it.next(); while (!r.done) r = it.next(); return { r: r.value, plan, shop, g };
}
