import { bridgeSolids, clampSolids, pickupFrame, pickupSolids, knobSolids, controlTop, plateScrews, floatSolids, hardwareTriangles } from '../model/hardware3d.js';
import Colors from './Colors.jsx';
import { METALS, LOOKS_START } from '../data/colors.js';
import { LIGHTS, PAINT_ROUGH } from '../data/lights.js';
import { bindingColor } from '../data/binding.js';
import { partFits, footprint } from '../model/controls.js';
import { edgeDrop } from '../model/carve.js';
import { difference } from '../core/clip.js';
import { circlePoly, nest, pointInPoly } from '../core/poly.js';
import React, { useRef, useEffect, useState } from 'react';
import * as THREE from 'three';
import { buildBodyMesh } from '../model/mesh.js';
import { neckTriangles } from '../model/neckmesh.js';
import { useSize, Seg, Check } from './widgets.jsx';
import { attachOrbit, clampPole } from './orbit.js';

const WOOD_COLOR = { alder: 0xb68a5c, basswood: 0xd6bf97, poplar: 0xc4b98a, mahogany: 0x7c4a33, walnut: 0x5d4333, ash: 0xd8bd8c, maple: 0xe2c898, custom: 0xb68a5c };

// What a chrome plate has to reflect: a bright room with soft light and gray bands running across it, wide
// enough apart that a round bar shows a few of them and not a screen of fine stripes.
function studio(renderer) {
  const w = 512, h = 256, px = new Uint8Array(w * h * 4), soft = (t) => t * t * (3 - 2 * t);
  for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) {
    const a = (i / w - 0.5) * 2 * Math.PI, e = ((j + 0.5) / h - 0.5) * Math.PI, x = Math.cos(e) * Math.cos(a), y = Math.sin(e), t = (y * 0.85 + x * 0.5) / 0.7 + 0.2, f = Math.abs(((t % 1) + 1) % 1 - 0.5) * 2;
    const v = 0.42 + 0.58 * soft(Math.min(1, f * 1.5)), k = 4 * (j * w + i); px[k] = 250 * v; px[k + 1] = 252 * v; px[k + 2] = 255 * v; px[k + 3] = 255;
  }
  const seen = new THREE.DataTexture(px, w, h, THREE.RGBAFormat); seen.mapping = THREE.EquirectangularReflectionMapping; seen.colorSpace = THREE.SRGBColorSpace; seen.magFilter = seen.minFilter = THREE.LinearFilter; seen.needsUpdate = true;
  const maker = new THREE.PMREMGenerator(renderer), made = maker.fromEquirectangular(seen); maker.dispose(); seen.dispose();
  return made;
}

// Where the picture was last looked at from, kept while another view is on screen.
let held = null, side = false; // side: the drawing's back was the side last shown here

// Put the chosen colors on everything in the picture. Each material carries the part it belongs to in `userData.part`.
function paint(st, looks, wood) {
  const L = looks || LOOKS_START, [, metal, rough] = METALS[L.metal] || METALS.nickel;
  const set = (m, color, roughness, metalness, env) => { m.color.set(color); m.roughness = roughness; m.metalness = metalness; const map = env > 0 ? st.studio() : null; if (m.envMap !== map) { m.envMap = map; m.needsUpdate = true; } m.envMapIntensity = env; };
  for (const group of [st.body, st.extras]) group.traverse((o) => {
    const m = o.material, part = m && m.userData.part; if (!part) return;
    if (part === 'body') {
      if (L.finish === 'solid') set(m, L.body, PAINT_ROUGH, 0, 0.35); else if (L.finish === 'metallic') { set(m, L.body, 0.58, 0.4, 0.35); m.color.multiplyScalar(0.62); }
      else { m.color.set(wood); if (L.finish === 'tint') { const c = m.color.clone(); set(m, L.body, PAINT_ROUGH, 0, 0.3); m.color.lerp(c, 0.25); } else set(m, wood, 0.56, 0.02, 0); }
    } else if (part === 'steel') set(m, '#c9ccd0', 0.3, 1, 0.9);
    else if (part === 'metal' || L[part] === 'metal') set(m, metal, rough, 1, 0.8);
    else set(m, L[part], part === 'board' ? 0.7 : 0.45, 0, 0);
  });
}

export default function View3D({ design, g, solid, back: fromBack = false, looks, change, edit, begin, commit, show, showLayer }) {
  const wrap = useRef(null), canvas = useRef(null);
  const size = useSize(wrap);
  const three = useRef(null);
  // what is shown on the body, chosen in the Show menu or here: the neck, the hardware, and the pickguards and control plates
  // that hide the routs under them
  const { neck3: neckOn, hardware3: hardOn, plates: plateOn } = show, parts = neckOn || hardOn;
  const [boardOn, setBoardOn] = useState(true); // the fretboard, nut and strings, which hide the truss rod channel
  const rod = g.truss && g.truss.ready ? g.truss : null, bare = !neckOn || (!!rod && !boardOn);
  const [failed, setFailed] = useState(false);

  // one-time scene setup
  const looksNow = useRef(looks); looksNow.current = looks;
  useEffect(() => {
    let renderer;
    try { renderer = new THREE.WebGLRenderer({ canvas: canvas.current, antialias: true, alpha: true }); } catch (e) { setFailed(true); return undefined; }
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(32, 1, 10, 8000);
    // (data/lights.js: bright enough to see every side by, and never past the color itself)
    const ground = new THREE.Color(0x2a2622); ground.multiplyScalar(LIGHTS.ground / LIGHTS.sky / Math.max(ground.r, ground.g, ground.b));
    scene.add(new THREE.HemisphereLight(LIGHTS.color, ground, LIGHTS.sky));
    for (const [bright, ...at] of Object.values(LIGHTS.from)) { const lamp = new THREE.DirectionalLight(LIGHTS.color, bright); lamp.position.set(...at); scene.add(lamp); }
    const body = new THREE.Group(), extras = new THREE.Group();
    scene.add(body, extras);
    // (turned over on the drawing since the last look: this view follows)
    if (fromBack !== side) { side = fromBack; held = { target: [0, 60, 20], r: 1150, ...held, az: side ? Math.PI - 0.5 : -0.5, pol: side ? 1.75 : 1.22 }; }
    const st = { renderer, scene, camera, body, extras, target: new THREE.Vector3(...(held ? held.target : [0, 60, 20])), r: held ? held.r : 1150, az: held ? held.az : -0.5, pol: held ? held.pol : 1.22, placed: !!held, raf: 0 };
    st.render = () => {
      if (st.raf) return;
      st.raf = requestAnimationFrame(() => {
        st.raf = 0;
        const sp = Math.sin(st.pol), cp = Math.cos(st.pol);
        camera.position.set(st.target.x + st.r * sp * Math.sin(st.az), st.target.y - st.r * cp, st.target.z + st.r * sp * Math.cos(st.az));
        camera.up.set(0, 1, 0);
        camera.lookAt(st.target);
        renderer.render(scene, camera);
        renderer.domElement.dataset.from = [st.az, st.pol, st.r, st.target.x, st.target.y, st.target.z].map((v) => v.toFixed(3)).join(' '); // where it is seen from
      });
    };
    three.current = st;

    // the camera's own right and up, in space, and how many millimeters a pixel is at the place it turns about
    const X = new THREE.Vector3(), Y = new THREE.Vector3(), Z = new THREE.Vector3();
    const shift = (px, py) => { camera.updateMatrixWorld(); camera.matrixWorld.extractBasis(X, Y, Z); const k = (2 * st.r * Math.tan((camera.fov * Math.PI) / 360)) / Math.max(1, canvas.current.clientHeight); st.target.addScaledVector(X, px * k).addScaledVector(Y, -py * k); };
    st.studio = () => { if (!st.room) st.room = studio(renderer); return st.room.texture; };
    st.zoom = (f, px = 0, py = 0) => { const r = Math.max(60, Math.min(4000, st.r * f)), g = r / st.r; shift(px * (1 - g), py * (1 - g)); st.r = r; st.render(); };
    const off = attachOrbit(canvas.current, {
      turn: (da, dp) => { st.az += da; st.pol = clampPole(st.pol + dp); st.render(); },
      slide: (dx, dy) => { shift(-dx, -dy); st.render(); },
      zoom: st.zoom,
    });
    return () => {
      off(); held = { target: st.target.toArray(), r: st.r, az: st.az, pol: st.pol };
      cancelAnimationFrame(st.raf); clear(body); clear(extras); if (st.room) st.room.dispose(); renderer.dispose(); three.current = null;
    };
  }, []);

  useEffect(() => {
    const st = three.current;
    if (!st || !size.w || !size.h) return;
    st.renderer.setSize(size.w, size.h, false);
    st.camera.aspect = size.w / size.h;
    st.camera.updateProjectionMatrix();
    st.render();
  }, [size.w, size.h]);

  // rebuild the body whenever the design changes
  useEffect(() => {
    const st = three.current;
    if (!st || !solid) return;
    clear(st.body);
    const m = buildBodyMesh(solid, g.outline);
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(m.positions, 3));
    geo.setAttribute('normal', new THREE.BufferAttribute(m.normals, 3));
    const mat = new THREE.MeshStandardMaterial({ userData: { part: 'body' }, color: WOOD_COLOR[design.body.wood] || WOOD_COLOR.alder, roughness: 0.56, metalness: 0.02 }); // the mesh is closed and wound outward, so back faces are never needed
    st.body.add(new THREE.Mesh(geo, mat));
    if (g.binding) { // the binding itself, filling its channel around the top edge
      // (a bevel section cut by itself takes the edge there, and the binding with it)
      const taken = (g.bevelParts || []).flatMap((p) => p.area), vec = (p) => p.map((q) => new THREE.Vector2(q.x, q.y));
      const rings = (taken.length ? difference(difference([g.outline], g.binding.inner), taken) : [{ outer: g.outline, holes: g.binding.inner }]).map((e) => { const r = new THREE.Shape(vec(e.outer)); r.holes = e.holes.map((q) => new THREE.Path(vec(q))); return r; });
      const strip = new THREE.Mesh(new THREE.ExtrudeGeometry(rings, { depth: g.binding.depth, bevelEnabled: false, curveSegments: 1 }), new THREE.MeshStandardMaterial({ color: bindingColor(design.body.binding.material), roughness: 0.45 }));
      strip.position.z = solid.T - edgeDrop(design) - g.binding.depth + 0.02; st.body.add(strip);
    }
    // inside a semi-hollow body it is dark: what shows through its F-holes
    for (const c of g.cuts) if (c.kind === 'fhole' && g.hollow) { const dark = new THREE.Mesh(new THREE.ShapeGeometry(new THREE.Shape(c.poly.map((q) => new THREE.Vector2(q.x, q.y))), 1), new THREE.MeshBasicMaterial({ color: 0x17110c })); dark.position.z = g.hollow.ceiling + 0.3; st.body.add(dark); }
    st.home = [0, (g.bbox.y0 + g.bbox.y1) / 2 + (parts ? 90 : 0), solid.T / 2]; st.nut = [0, (g.neck ? g.neck.headY : g.nutY) + (g.clamp ? -35 : 25), solid.T]; st.joint = [0, g.neckScrews.reduce((v, q) => v + q.y, 0) / 4 + 10, 0];
    if (!st.placed) { st.target.set(...st.home); st.placed = true; } // after that only the person moves it: a change to the design never does
    paint(st, looksNow.current, WOOD_COLOR[design.body.wood] || WOOD_COLOR.alder); st.render();
  }, [solid, g, design.body.wood, design.body.binding.material, parts]);

  // neck and hardware, for looks only
  useEffect(() => {
    const st = three.current;
    if (!st || !solid) return;
    clear(st.extras);
    const T = solid.T, nk = design.neck;
    const zHeelTop = T + nk.heelStandProud, zBoardTop = zHeelTop + (g.neck ? g.neck.board : 5);
    const mat = (color, rough = 0.6, metal = 0, part) => new THREE.MeshStandardMaterial({ color, roughness: rough, metalness: metal, ...(part ? { userData: { part } } : {}) });
    const maple = mat(0xdcc394, 0.55, 0, 'neck'), board = mat(0x3a281d, 0.7, 0, 'board'), metal = mat(0x8f949a, 0.42, 0.35, 'metal'), knob = mat(0x151515, 0.5, 0, 'knobs'), cover = mat(0x151515, 0.5, 0, 'pickups'), black = mat(0x151515, 0.5), bone = mat(0xede6d8, 0.5);
    const ex = (poly, z0, z1, material, holes = []) => {
      const ring = (r) => r.map((p) => new THREE.Vector2(p.x, p.y)), shape = new THREE.Shape(ring(poly));
      for (const q of holes) shape.holes.push(new THREE.Path(ring(q)));
      const geo = new THREE.ExtrudeGeometry(shape, { depth: z1 - z0, bevelEnabled: false, curveSegments: 1 });
      const mesh = new THREE.Mesh(geo, material);
      mesh.position.z = z0;
      st.extras.add(mesh);
    };
    // the neck's own shape (model/neck.js): the heel block in the pocket, the shaft and the
    // headstock, as one skin (model/neckmesh.js)
    const h = g.neckHalf;
    const neck = g.neck, zTop = neck ? neck.top : zHeelTop;
    if (neck && neckOn) {
      const hd = neck.head, skin = neckTriangles(neck, rod ? [{ poly: rod.channel, z: neck.top - rod.depth }, ...(rod.access ? [{ poly: rod.access.poly, z: neck.top - rod.access.depth }] : [])] : []);
      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.BufferAttribute(skin.positions, 3)); geo.setAttribute('normal', new THREE.BufferAttribute(skin.normals, 3));
      st.extras.add(new THREE.Mesh(geo, maple));
      if (hd) {
        // tuner holes, shown as dark plugs right through the headstock (for looks: the holes themselves are cut from the vectors)
        for (const t of hd.tuners) {
          const plug = new THREE.Mesh(new THREE.CylinderGeometry(t.d / 2, t.d / 2, hd.thick + 0.5, 24), black);
          const c = hd.spot(t.x, t.v, hd.thick / 2);
          plug.position.set(c.x, c.y, c.z); plug.rotation.x = Math.PI / 2 - hd.ang;
          st.extras.add(plug);
          // the post the string winds on, standing out of the face (its height is only for the picture)
          const post = new THREE.Mesh(new THREE.CylinderGeometry(t.post, t.post, 9, 24), metal), p = hd.spot(t.x, t.v, -4.5);
          post.position.set(p.x, p.y, p.z); post.rotation.x = Math.PI / 2 - hd.ang;
          st.extras.add(post);
        }
      }
    }
    if (neckOn && rod && rod.adjuster) { // the rod's adjuster, lying along the neck
      const a = rod.adjuster, m = new THREE.Mesh(new THREE.CylinderGeometry(a.r, a.r, a.len, 32), metal);
      m.position.set(0, (a.y0 + a.y1) / 2, zTop - a.c); st.extras.add(m);
    }
    if (!bare) {
      ex(g.fretboard, zHeelTop, zBoardTop, board);
      // past the nut line: the fretboard on to its end, with the nut standing in its slot
      const band = (a, b) => [{ x: -h(a), y: a }, { x: h(a), y: a }, { x: h(b), y: b }, { x: -h(b), y: b }];
      for (const [a, b] of [[g.nutY, g.nut.front], [g.nut.back, g.nut.boardEnd]]) if (b - a > 0.01) ex(band(a, b), zHeelTop, zBoardTop, board);
      ex(g.nut.poly, zHeelTop, zBoardTop + 2.7, bone);
    }
    // its binding, along both edges, and its inlays, a hair proud of the wood so they show
    const fb = !bare && g.board && g.board.usable ? g.board : null;
    if (fb) {
      if (fb.bindings.length) { const strip = mat(bindingColor(fb.stored.bindingMaterial), 0.45); for (const b of fb.bindings) ex(b, zHeelTop, zBoardTop + 0.02, strip); }
      const pearl = mat(0xe9e2d2, 0.35, 0.05);
      for (const b of nest(fb.blocks)) ex(b.outer, zBoardTop - 0.5, zBoardTop + 0.06, pearl, b.holes);
      for (const c of fb.dots) ex(circlePoly(c.x, c.y, c.r, 0.05), zBoardTop - 0.5, zBoardTop + 0.06, pearl);
    }
    if (!bare) for (const f of g.frets) { const m = new THREE.Mesh(new THREE.BoxGeometry(f.half * 2, 2.2, 1.1), metal); m.position.set(0, f.y, zBoardTop + 0.5); st.extras.add(m); }
    // bridge, pickups, knobs
    const lowAt = (x, y) => g.topAt(x, y); // (how far a carved top has fallen away there)
    const solids = [], thick = plateOn ? Math.max(0, ...g.plates.filter((p) => !p.float).map((p) => p.thickness)) : 0, onTop = T + Math.max(0, thick - 2.5), L = looksNow.current || LOOKS_START;
    const zSaddle = T + (g.bridgeDef.tall ? g.bridgeDef.tall + 2 : 8), halfway = g.fretboard ? Math.min(...g.fretboard.map((q) => q.y)) / 2 : 100;
    if (hardOn) solids.push(...bridgeSolids(g, design.bridge.type, T - lowAt(0, -4), zSaddle - lowAt(0, -4)));
    if (neckOn && g.clamp) solids.push(...clampSolids(g, zHeelTop));
    if (hardOn) for (const p of g.pickups) {
      const own = design.pickups.find((q) => q.id === p.id), at = pickupFrame(own);
      const dip = lowAt(own.x, own.y), made = pickupSolids(own, p.def, at, onTop - dip, L.pickups === 'metal', own.y < halfway); if (made) solids.push(...made); else if (p.body) solids.push({ k: 'slab', part: 'pickups', poly: p.body, z0: T - dip - 2, z1: onTop - dip + 4, ease: 1.2 });
    }
    if (plateOn) for (const p of g.plates) solids.push(...plateScrews(p, T + (p.float ? p.float.lift : 0)), ...(p.float ? floatSolids(p, T, lowAt) : []));
    // the neck screws' washers and heads, in their recesses in the back
    if (hardOn) for (const w of g.washers) for (const [r0, r1, deep, at] of [[w.d / 2 - 0.3, w.d / 2 - 0.3, w.floor - w.head, 0], [design.neck.screwBodyHole * 0.95, design.neck.screwBodyHole * 0.55, 1, -0.6]]) {
      if (!(deep > 0.05)) continue; const k = new THREE.Mesh(new THREE.CylinderGeometry(r1, r0, deep, 32), at ? black : metal); k.rotation.x = Math.PI / 2; k.position.set(w.x, w.y, w.head + at + deep / 2); st.extras.add(k);
    }
    // the flat neck plate on the back, and its screws' heads
    if (hardOn && g.neckPlate) {
      const pl = g.neckPlate, ease = Math.min(0.5, pl.thickness / 3), m = new THREE.Mesh(new THREE.ExtrudeGeometry(new THREE.Shape(pl.outline.map((q) => new THREE.Vector2(q.x, q.y))), { depth: pl.thickness - 2 * ease, bevelEnabled: true, bevelThickness: ease, bevelSize: ease, bevelOffset: -ease, bevelSegments: 2, curveSegments: 1 }), metal);
      m.name = 'neckplate'; m.position.z = -pl.thickness - 0.02 + ease; st.extras.add(m);
      for (const q of pl.screws) { const r = design.neck.screwBodyHole * 0.95; for (const [r0, r1, h, z, what] of [[r, r, 0.4, -pl.thickness - 0.42, metal], [r * 0.45, r * 0.45, 0.1, -pl.thickness - 0.5, black]]) { const k = new THREE.Mesh(new THREE.CylinderGeometry(r0, r1, h, 32), what); k.rotation.x = Math.PI / 2; k.position.set(q.x, q.y, z + h / 2); st.extras.add(k); } }
    }
    // pickguards and control plates, with everything that comes through them
    const outlinePath = (Kind, pts) => new Kind(pts.map((q) => new THREE.Vector2(q.x, q.y)));
    if (plateOn) for (const p of g.plates) for (const e of p.region) {
      const shape = outlinePath(THREE.Shape, e.outer);
      shape.holes = [...e.holes.map((q) => outlinePath(THREE.Path, q)), ...p.holes.filter((q) => q.d > 0 && pointInPoly(q, e.outer)).map((q) => outlinePath(THREE.Path, circlePoly(q.x, q.y, q.d / 2, 0.1)))];
      const ease = p.chrome ? Math.min(0.5, p.thickness / 3) : 0; // (metal shows its broken edge as a bright line)
      const m = new THREE.Mesh(new THREE.ExtrudeGeometry(shape, { depth: p.thickness - 2 * ease, bevelEnabled: ease > 0, bevelThickness: ease, bevelSize: ease, bevelOffset: -ease, bevelSegments: 2, curveSegments: 1 }), p.chrome ? new THREE.MeshStandardMaterial({ color: 0xf2f4f7, roughness: 0.08, metalness: 1, envMap: st.studio(), userData: { part: 'metal' } }) : mat(0xe9e4d8, 0.45, 0, 'guard')); if (p.chrome) m.name = 'chrome';
      m.position.z = T + 0.02 + ease + (p.float ? p.float.lift : 0); st.extras.add(m);
    }
    // the flush covers over the cavities in the back, and what holds them
    for (const c of g.covers) {
      const disc = (q, r, z0, z1, what) => { const k = new THREE.Mesh(new THREE.CylinderGeometry(r, r, z1 - z0, 28), what); k.rotation.x = Math.PI / 2; k.position.set(q.x, q.y, (z0 + z1) / 2); st.extras.add(k); };
      if (plateOn) {
        const shape = outlinePath(THREE.Shape, c.outer); shape.holes = c.holes.filter((q) => pointInPoly(q, c.outer)).map((q) => outlinePath(THREE.Path, circlePoly(q.x, q.y, q.d / 2, 0.1)));
        const m = new THREE.Mesh(new THREE.ExtrudeGeometry(shape, { depth: c.thickness - 0.04, bevelEnabled: false, curveSegments: 1 }), mat(0x1c1c1e, 0.5)); m.name = 'cover'; m.position.z = 0.02; st.extras.add(m);
        if (c.hold === 'screws') for (const q of c.spots) { disc(q, c.lid.screwD * 0.95, -0.25, 0.6, metal); disc(q, c.lid.screwD * 0.38, -0.3, 0, black); }
      }
      if (c.hold === 'magnets') for (const q of c.spots) disc(q, c.lid.magD / 2 - 0.05, c.thickness - 0.01, c.thickness + c.lid.magT - 0.05, metal);
    }
    // each pot, switch and jack at its real size: its body behind the panel, its threads through it, its knob on top
    if (hardOn) for (const f of partFits(design, g)) {
      const c = f.part, on = f.host === 'plate' ? T + f.panel + (f.plate.float ? f.plate.float.lift : 0) : T - lowAt(f.part.x, f.part.y), under = f.host === 'plate' ? T : f.cut ? f.cut.depth : null;
      if (under !== null) {
        ex(footprint(c, 0, 0.1), Math.max(0.2, under - c.depth), under - 0.05, metal);
        const r = (c.d > 0 ? c.d : c.slotW) / 2 - 0.2, z1 = Math.max(on, under + c.bush);
        if (r > 0.3 && z1 > under) { const k = new THREE.Mesh(new THREE.CylinderGeometry(r, r, z1 - under, 24), metal); k.rotation.x = Math.PI / 2; k.position.set(c.x, c.y, (under + z1) / 2); st.extras.add(k); }
      }
      if (c.kind === 'pot') { if (c.knob > 0) solids.push({ k: 'turn', part: 'metal', at: [c.x, c.y, on], profile: [[5.5, 0], [5.5, 2], [0, 2]] }, ...knobSolids(L.knobShape, c.x, c.y, on + 1.5)); } else if (c.kind === 'switch' || c.kind === 'jack') solids.push(...controlTop(c, on));
    }
    // all of it as one mesh for each kind of material
    const own = { metal, pickups: cover, knobs: knob, dark: black, bone, steel: mat(0xc9ccd0, 0.3, 1, 'steel') };
    for (const [part, t] of Object.entries(hardwareTriangles(solids))) {
      const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.Float32BufferAttribute(t.positions, 3)); geo.setAttribute('normal', new THREE.Float32BufferAttribute(t.normals, 3));
      const m = new THREE.Mesh(geo, own[part]); m.name = 'hardware-' + part; st.extras.add(m);
    }
    // strings
    const sp = [];
    if (!bare) for (const s of g.strings) sp.push(s.nut.x, s.nut.y, zBoardTop + 2.6, s.saddle.x, s.saddle.y, zSaddle);
    // to the clamp of a headless neck
    if (!bare && g.clamp) { const c = g.clamp, z = zHeelTop, k = g.neckHalf(c.y) / g.neckHalf(g.nutY); for (const s of g.strings) sp.push(s.nut.x, s.nut.y, zBoardTop + 2.6, s.nut.x * k, c.y + c.l / 2, z + c.high * 0.62); }
    // and back, over the saddles, down to a vibrato's bar
    const vib = hardOn && g.bridge.vibrato, vz = vib ? T - Math.min(6, lowAt(0, vib.front)) + 7 : 0;
    if (!bare && vib) for (const { saddle: s } of g.strings) { const pts = [[s.x, s.y, zSaddle], ...(vib.tensionY === null ? [] : [[s.x, vib.tensionY, vz - 4.8]]), [s.x, vib.barY, vz + (vib.tensionY === null ? 4 : -4)]]; for (let i = 0; i + 1 < pts.length; i++) sp.push(...pts[i], ...pts[i + 1]); }
    // and on, past the nut, to the posts
    if (!bare && neck && neck.head) for (const t of neck.head.tuners) if (t.touch) {
      const p = neck.head.spot(t.touch.x, t.touch.v, -3), from = [g.strings[t.string].nut.x, g.nutY, zBoardTop + 2.6], end = g.nut.boardEnd, u = (end - g.nutY) / (p.y - g.nutY);
      // (over the end of the fretboard, where it would lie on it)
      if (u > 0 && u < 1 && from[2] + (p.z - from[2]) * u < zBoardTop + 0.2) { const over = [from[0] + (p.x - from[0]) * u, end, zBoardTop + 0.2]; sp.push(...from, ...over, ...over, p.x, p.y, p.z); } else sp.push(...from, p.x, p.y, p.z);
    }
    const sg = new THREE.BufferGeometry(); sg.setAttribute('position', new THREE.Float32BufferAttribute(sp, 3));
    st.extras.add(new THREE.LineSegments(sg, new THREE.LineBasicMaterial({ color: 0xd9dde2 })));
    paint(st, looksNow.current, WOOD_COLOR[design.body.wood] || WOOD_COLOR.alder); st.render();
  }, [solid, g, neckOn, hardOn, bare, plateOn, design.neck, design.bridge.type, looks && looks.knobShape, looks && looks.pickups === 'metal']);

  // a color changed: nothing is built again for that
  useEffect(() => { const st = three.current; if (st) { paint(st, looks, WOOD_COLOR[design.body.wood] || WOOD_COLOR.alder); st.render(); } }, [looks]); // eslint-disable-line

  const look = (az, pol, close) => { const st = three.current; if (st) { st.az = az; st.pol = pol; st.target.set(...(close ? st[close] : st.home)); st.r = close === 'joint' ? 330 : close ? 430 : 1150; st.render(); } };

  // close up on the end the rod is adjusted from, from above and a little to one side
  const st3 = () => {
    const st = three.current; if (!st || !rod) return;
    const a = rod.adjuster, p = rod.access, y = a ? (a.y0 + a.y1) / 2 : p ? (p.y0 + p.y1) / 2 : rod.adjust === 'heel' ? rod.yHeel : rod.yHead;
    st.az = 0.6; st.pol = 1.05; st.target.set(0, y, g.neck ? g.neck.top : solid.T); st.r = 190; st.render();
  };

  return (
    <div ref={wrap} style={{ position: 'absolute', inset: 0 }}>
      <canvas ref={canvas} aria-label="3D view of the body. Drag to turn it, scroll to zoom." />
      {failed && <div className="toast">3D needs WebGL, which this browser or device has turned off. The drawing and templates still work.</div>}
      <div className="viewopts">
        <Colors looks={looks || LOOKS_START} change={change} edit={edit} begin={begin} commit={commit} />
        <Seg label="View" value="" onChange={(v) => look(...{ front: [0, Math.PI / 2 - 0.001], back: [Math.PI, Math.PI / 2 - 0.001], angle: [-0.5, 1.22], edge: [Math.PI / 2, Math.PI / 2 - 0.001], joint: [Math.PI - 0.35, 1.2, 'joint'], head: [Math.PI - 0.75, 1.15, 'nut'], clamp: [-0.55, 0.95, 'nut'] }[v])}
          options={[{ value: 'angle', label: 'Angle' }, { value: 'front', label: 'Front' }, { value: 'back', label: 'Back' }, { value: 'edge', label: 'Edge' }, { value: 'joint', label: 'Neck joint' }, ...(g.neck && g.neck.head && neckOn ? [{ value: 'head', label: 'Back of headstock' }] : g.clamp && neckOn ? [{ value: 'clamp', label: 'End of the neck' }] : [])]} />
        <div className="float" style={{ position: 'static' }}><Check checked={parts} onChange={(v) => { showLayer('neck3', v); showLayer('hardware3', v); }}>Neck and hardware</Check></div>
        {rod && neckOn && <div className="float" style={{ position: 'static' }}><Check id="v3-board" checked={boardOn} onChange={setBoardOn}>Fretboard and strings</Check></div>}
        {g.plates.length + g.covers.length > 0 && <div className="float" style={{ position: 'static' }}><Check id="v3-plate" checked={plateOn} onChange={(v) => showLayer('plates', v)}>{g.covers.length ? (g.plates.length ? 'Plates and covers' : g.covers.length > 1 ? 'Back covers' : 'Back cover') : g.plates.length > 1 ? 'Plates' : g.plates[0].name}</Check></div>}
        {rod && neckOn && <button className="btn" data-k="look-rod" onClick={() => { setBoardOn(false); st3(); }}>Look at the truss rod</button>}
      </div>
      <div className="zoomctl"><button type="button" aria-label="Closer" onClick={() => three.current && three.current.zoom(0.8)}>+</button><button type="button" aria-label="Farther" onClick={() => three.current && three.current.zoom(1.25)}>−</button><button type="button" className="z" aria-label="See the whole guitar" onClick={() => { const st = three.current; if (st) look(st.az, st.pol); }}>fit</button></div>
      <div className="hintline"><span>Drag to turn · right-drag or Shift-drag to slide · scroll to zoom</span><span>The fretboard and hardware are shown for looks</span></div>
    </div>
  );
}

function clear(group) {
  for (const c of [...group.children]) {
    group.remove(c);
    if (c.geometry) c.geometry.dispose();
    if (c.material) c.material.dispose();
  }
}
