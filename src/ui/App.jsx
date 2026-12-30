import React, { useState, useRef, useEffect, useMemo, useCallback } from 'react';
import { SNAP_START, GRID_STEPS } from '../model/snap.js';
import { LOGO } from '../assets/logo.js';
import { defaultDesign, normalizeDesign, STARTERS, newId, SCHEMA, seatOnPocket, checkedValue } from '../model/design.js';
import { applyBoard, boardForNeck, boardLive, changeBoard, changeNeck, openBuildFile, removeBoard, toUnits, cleanBoard, mmPer, whyNotOnGuitar } from '../fretboard/board.js';
import { computeDesign } from '../fretboard/engine.js';
import BoardView from './BoardView.jsx';
import BoardFilesDialog from './BoardFilesDialog.jsx';
import ModeSwitch from './ModeSwitch.jsx';
import { derive } from '../model/derive.js';
import { buildLayers } from '../model/solid.js';
import { runChecks } from '../model/checks.js';
import { SHOP } from '../data/shop.js';
import { NECK_PRESETS, NECK_LABELS, neckStandard, guitarNeckKey } from '../data/necks.js';
import { STRING_CLAMP, HEADLESS_START, FINGER_ROOM, SHORT_BODY } from '../data/headless.js';
import { bassNeckFrom, bassNeckKey, BASS_TUNERS, BASS_COMPENSATION } from '../data/bass.js';
import { shapesFor, BASS_BODY } from '../model/bass.js';
import NewDialog, { ShapePicker } from './NewDialog.jsx';
import { PICKUPS, HANG_HOLE } from '../data/pickups.js';
import { PICKUP_ROUTS } from '../data/pickuprouts.js';
import { BRIDGES } from '../data/bridges.js';
import { WOODS, BEVEL_SECTION_START } from '../data/parts.js';
import { KNOB_SHAPES, PICKUP_LOOK, BRIDGE_LOOK } from '../data/hardware3d.js';
import { CARVE_BASIS } from '../data/carve.js';
import { HOLLOW_BASIS } from '../data/hollow.js';
import { fholesFromLines } from '../model/hollow.js';
import { COVER_BASIS } from '../data/covers.js';
import { WASHERS, HEEL_START, NECK_PLATE_START, NECK_PLATE_CLEAR } from '../data/washers.js';
import { POCKET_SHEET, SCRIBE, ADDON_SHEET, DOWEL, TAB, LETTER, DEEPEST } from '../data/templates.js';
import { BetaButton } from './Beta.jsx';
import { CAM_START, CAM_BLANK, CAM_KEEP, CAM_WALL, CAM_SOURCE } from '../data/cam.js';
import { SOURCES, BASIS_LABEL } from '../data/sources.js';
import { SETUP_START, SADDLE_HEIGHTS } from '../data/setup.js';
import { NUT_THICKNESS_START, TUNER_START, NECK_PROFILES, NECK_PROFILE_BASIS } from '../data/neckprofiles.js';
import { FLOAT_BASIS, PART_TYPES, PLATE_START, UNDER_START } from '../data/controls.js';
import { expandOutline, nodesToSvgPath, flattenNodes } from '../core/path.js';
import { fitClosed } from '../core/fit.js';
import { signedArea, bbox } from '../core/poly.js';
import { fmtWithUnit } from '../core/units.js';
import Canvas2D from './Canvas2D.jsx';
import Stages, { STAGES, stageOf } from './Stages.jsx';
import Rail from './Rail.jsx';
import CheckStrip from './CheckStrip.jsx';
import FitBar from './FitBar.jsx';
import View3D from './View3D.jsx';
import VoluteView from './VoluteView.jsx';
import HeelView from './HeelView.jsx';
import CarveView from './CarveView.jsx';
import SideView from './SideView.jsx';
import { plateFromLines, joinLines, makePlate, withGuard } from '../model/controls.js';
import { laidOutline, laidHead, throughSpots } from '../model/laying.js';
import { splitPlate, addScrew } from '../model/platecut.js';
import { LayBar } from './Laying.jsx';
import TongueView from './TongueView.jsx';
import TrussView from './TrussView.jsx';
import Model3DDialog from './Model3DDialog.jsx';
import CutDialog from './CutDialog.jsx';
import TemplatesView from './TemplatesView.jsx';
import { Seg, Check, Dialog, Fade, Menu, memory } from './widgets.jsx';
import { saveFile, saveDesign, readText, slug } from './files.js';
import { parseDXF, parseSVG, recenter } from './ghostImport.js';
import { openGuitarPhoto, openPhoto, plainPhoto, reopenPhoto, tracePhoto } from './sheetPhoto.js';
import { PhotoScaleDialog } from './PhotoScaleDialog.jsx';
import { linesOn } from '../core/photoscale.js';
import { PrintSheetDialog, SheetPhotoDialog } from './SheetDialogs.jsx';

const TABS = [{ value: 'design', label: 'Drawing' }, { value: 'view3d', label: '3D' }, { value: 'templates', label: 'Templates' }];
const LAYERS = [['ghost', 'Photos and outlines'], ['curves', 'Drafting curves'], ['neck', 'Neck, frets and strings'], ['hardware', 'Bridge, pickups and knobs'], ['plates', 'Pickguard, plates and covers'], ['cavities', 'Cavities'], ['marks', 'Problem markers'], ['grid', 'Grid']];
// The ones the 3D picture has too. Hiding a pickguard hides it in both; the neck and hardware are put away in each by itself.
const IN_3D = { neck: 'neck3', hardware: 'hardware3', plates: 'plates' };
const unflat = (a) => { const p = []; for (let i = 0; i < a.length; i += 2) p.push({ x: a[i], y: a[i + 1] }); return p; };
const BUILTIN_GHOSTS = { tStyle: { name: 'T-style (shop template)' }, jStyle: { name: 'J-style (shop template)' } };
const readHash = () => (typeof location !== 'undefined' ? location.hash : '').replace('#', '');
const readTab = () => { const h = (typeof location !== 'undefined' ? location.hash : '').replace('#', ''); return TABS.some((t) => t.value === h) ? h : 'design'; };

// The side of the body something picked belongs to, or null when it is on both.
function faceOf(sel, design) {
  if (!sel) return null;
  const sec = sel.kind === 'bsec' || sel.of === 'bsec' ? (design.body.bevelSections || []).find((s) => s.id === sel.id) : null, list = { cavity: 'cavities', channel: 'channels' }[sel.of || sel.kind], cut = list && design[list].find((c) => c.id === sel.id);
  if (sec) return sec.side === 'back' ? 'back' : 'front';
  if (cut) return cut.side === 'back' ? 'back' : 'front';
  if (sel.of === 'bevel') return sel.id === 'back' ? 'back' : 'front';
  if (sel.kind === 'bevel') return sel.id === 'belly' ? 'back' : 'front';
  if (sel.kind === 'nscrew' || sel.kind === 'cfix' || sel.kind === 'neckplate' || sel.kind === 'heel' || sel.kind === 'heelrib' || sel.of === 'heel') return 'back';
  if (sel.kind === 'carve' || sel.of === 'flat') return 'front';
  return ['fhole', 'pickup', 'plate', 'control', 'pscrew'].includes(sel.of || sel.kind) ? 'front' : null;
}

export default function App({ keep, setMode, onAlone }) {
  const [design, setDesign] = useState(() => {
    if (keep.design) return keep.design;
    const saved = memory.get('bcs.gd.design', null);
    return saved && saved.schema === SCHEMA ? normalizeDesign(saved) : defaultDesign();
  });
  const ref = useRef(design); ref.current = design;
  const hist = useRef(keep.hist || { past: [], future: [] });
  const [, bump] = useState(0);
  const [sel, setSel] = useState(null);
  const [tab, setTab] = useState(readTab);
  const [stage, setStageNow] = useState(() => (readTab() === 'templates' ? 'routing' : (STAGES.find(([k]) => k === memory.get('bcs.gd.stage', 'shape')) || STAGES[0])[0]));
  // the list beside the drawing: 'checks', 'measure', or null when it is shrunk to a thin bar; remembered
  const [side, setSideNow] = useState(() => memory.get('bcs.gd.side', null));
  const setSide = (v) => { setSideNow(v); memory.set('bcs.gd.side', v); };
  const [show, setShow] = useState({ ghost: true, curves: true, neck: true, hardware: true, plates: true, cavities: true, marks: true, grid: true, neck3: true, hardware3: true });
  // how points settle as they are dragged, on every line that can be drawn; remembered
  const [snap, setSnapNow] = useState(() => ({ ...SNAP_START, ...memory.get('bcs.gd.snap', {}) }));
  const setSnap = (patch) => { const v = { ...snap, ...patch }; setSnapNow(v); memory.set('bcs.gd.snap', v); };
  // Work on a pickguard brings it back into sight, and hiding it puts it down.
  const onPlate = (s) => !!s && (['plate', 'pscrew'].includes(s.kind) || s.of === 'plate');
  const showLayer = (k, v) => { setShow((q) => ({ ...q, [k]: v })); if (k === 'plates' && !v && onPlate(sel)) setSel(null); };
  // How faded a photo is while its slider is held: only the picture follows it. It goes into the design, as one step, on letting go.
  const [fading, setFading] = useState({}), fadingNow = useRef({});
  const fade = {
    live: (ids, opacity) => { fadingNow.current = { ...fadingNow.current, ...Object.fromEntries(ids.map((id) => [id, opacity])) }; setFading(fadingNow.current); },
    done: () => { const f = fadingNow.current; if (!Object.keys(f).length) return; fadingNow.current = {}; setFading({}); if (ref.current.ghosts.some((q) => f[q.id] !== undefined && f[q.id] !== q.opacity)) change((d) => ({ ...d, ghosts: d.ghosts.map((q) => (f[q.id] === undefined ? q : { ...q, opacity: f[q.id] })) })); },
    of: (gh) => fading[gh.id] ?? gh.opacity ?? 0.6,
  };
  const [firstTime, setFirstTime] = useState(() => !keep.design && !memory.get('bcs.gd.design', null)); // nothing made here yet: ask what it will be
  const [dialog, setDialog] = useState(firstTime && !readHash() ? 'new' : null);
  const [toastMsg, setToast] = useState('');
  const [viewCmd, setViewCmd] = useState(null);
  const openRef = useRef(null);
  const [part, setPart] = useState('neck'); // the Neck stage shows the neck, or its fretboard close up

  const toast = useCallback((m, ms = 5200) => { setToast(m); clearTimeout(toast.t); toast.t = setTimeout(() => setToast(''), ms); }, []);

  // A line being laid down point by point on the drawing: { what: 'body' | 'plate' | 'head' | 'cut' | 'screw', id, spots, corner }
  const [lay, setLay] = useState(null), laying = useRef(null); laying.current = lay;

  /* ---- history ---- */
  const begin = useCallback(() => { const h = hist.current; h.past.push(ref.current); if (h.past.length > 120) h.past.shift(); h.future = []; h.open = ref.current; }, []);
  const commit = useCallback(() => { const h = hist.current; if (h.open && h.open === ref.current) h.past.pop(); h.open = null; bump((n) => n + 1); }, []);
  // The newest design is kept in `ref` the moment it is made, so several edits in one event build on
  // each other and commit() can tell whether anything actually changed.
  const apply = useCallback((n) => { ref.current = n; setDesign(n); }, []);
  const edit = useCallback((fn) => apply(fn(ref.current)), [apply]);
  const change = useCallback((fn) => { begin(); apply(fn(ref.current)); hist.current.open = null; bump((n) => n + 1); }, [begin, apply]);
  // (a step back while shaping the heel keeps its lines and handles on the screen)
  const stay = (s) => (s && (['heel', 'heelrib'].includes(s.kind) || s.kind === 'carve' && s.in3d) ? s : s && s.of === 'heel' ? { kind: 'outline', of: 'heel' } : null);
  // undo and redo step through the design; the unit choice is a display setting and stays as it is
  const undo = useCallback(() => { if (laying.current && laying.current.spots.length) { setLay((l) => ({ ...l, spots: l.spots.slice(0, -1) })); return; } const h = hist.current; if (!h.past.length) return; h.future.push(ref.current); apply({ ...h.past.pop(), units: ref.current.units }); setSel(stay); }, [apply]);
  const redo = useCallback(() => { const h = hist.current; if (!h.future.length) return; h.past.push(ref.current); apply({ ...h.future.pop(), units: ref.current.units }); setSel(stay); }, [apply]);

  useEffect(() => {
    const onKey = (e) => {
      if (!(e.ctrlKey || e.metaKey) || (e.target.tagName === 'INPUT' && !['checkbox', 'radio', 'range'].includes(e.target.type))) return; // (a switch just clicked still has the keyboard, and must not swallow it)
      if (e.key.toLowerCase() === 'z') { e.preventDefault(); if (e.shiftKey) redo(); else undo(); }
      else if (e.key.toLowerCase() === 'y') { e.preventDefault(); redo(); }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [undo, redo]);

  // (kept while the fretboard-only page is on screen, undo steps included)
  useEffect(() => { Object.assign(keep, { design, hist: hist.current }); }, [design, keep]);
  useEffect(() => () => memory.set('bcs.gd.design', ref.current), []);
  useEffect(() => {
    const onHash = () => { const t = readTab(); setTab(t); if (t === 'templates') setStageNow('routing'); };
    window.addEventListener('hashchange', onHash);
    return () => window.removeEventListener('hashchange', onHash);
  }, []);
  // The preview of the templates belongs to the Export stage: opening either brings the other along.
  const go = (t) => { setTab(t); if (t === 'templates') setStageNow('routing'); try { history.replaceState(null, '', '#' + t); } catch (e) { /* hash not available */ } };

  // Which side of the body the drawing shows. Picking something turns the body over to the side it is on, and turning it
  // over by hand puts down whatever is only on the other side.
  const [back, setBackNow] = useState(false);
  const setBack = (v) => { setBackNow(v); const on = faceOf(sel, design); if (on && on !== (v ? 'back' : 'front')) setSel(null); };
  // (never under the pointer: something of the other side taken hold of is moved first, and the drawing turns when it is let go)
  const held = useRef(false);
  useEffect(() => { const down = (e) => { held.current = !!(e.target.closest && e.target.closest('.stage svg.draw')); }, up = () => { held.current = false; }; window.addEventListener('pointerdown', down, true); window.addEventListener('pointerup', up); window.addEventListener('pointercancel', up); return () => { window.removeEventListener('pointerdown', down, true); window.removeEventListener('pointerup', up); window.removeEventListener('pointercancel', up); }; }, []);
  useEffect(() => {
    const on = faceOf(sel, design); if (!on) return undefined;
    if (!held.current) { setBackNow(on === 'back'); return undefined; }
    const turn = () => setBackNow(on === 'back'); window.addEventListener('pointerup', turn, { once: true }); return () => window.removeEventListener('pointerup', turn);
  }, [sel]); // eslint-disable-line

  useEffect(() => calm(600, () => memory.set('bcs.gd.design', design)), [design]); // eslint-disable-line
  const setStage = (k) => {
    if (k === 'routing') setLay(null);
    if (['bridge', 'pickups', 'controls'].includes(k)) setBackNow(false);
    // The drawing moves to the part being worked on: the headstock, the whole neck, or the body.
    const part = (q) => (q === 'head' && design.neck.head && design.neck.head.on ? 'head' : q === 'neck' ? 'neck' : 'body');
    if (part(k) !== part(stage)) setViewCmd({ type: part(k), n: Date.now() });
    setStageNow(k); memory.set('bcs.gd.stage', k);
    if (k === 'routing') go('templates'); else if (tab === 'templates') go('design');
    // a close-up of the neck belongs to its own stage
    if (sel && ['side', 'tongue', 'volute', 'truss', 'heel', 'carve'].includes(sel.kind) && stageOf(sel) !== k) setSel(null);
  };
  // Picking something on the drawing opens the stage that holds its settings.
  useEffect(() => { const k = stageOf(sel, stage); if (k && k !== stage) { setStageNow(k); memory.set('bcs.gd.stage', k); } }, [sel]); // eslint-disable-line

  /* ---- geometry: fast part on every change, slow part once things settle ---- */
  const g = useMemo(() => derive(design, { tol: 0.02 }), [design]);
  const [slow, setSlow] = useState({ solid: null, g3: null, findings: [], of: null });
  // (nothing slow is started while something on the drawing is being dragged: it waits until that is let go)
  const calm = (ms, work) => { let t = 0; const off = () => { window.removeEventListener('pointerup', up); window.removeEventListener('pointercancel', up); }, up = () => { off(); t = setTimeout(go, 60); }, go = () => { if (held.current) { window.addEventListener('pointerup', up); window.addEventListener('pointercancel', up); } else work(); }; t = setTimeout(go, ms); return () => { clearTimeout(t); off(); }; };
  useEffect(() => calm(220, () => {
    const g3 = derive(design, { tol: 0.1 });
    let solid = null, findings = [];
    try { solid = buildLayers(design, g3); } catch (e) { solid = null; }
    try { findings = runChecks(design, g, solid); } catch (e) { findings = [{ level: 'warn', title: 'Checks could not run on this shape', detail: 'The outline may cross itself. Undo the last change or straighten the outline.' }]; }
    setSlow({ solid, g3, findings, of: design });
  }), [design]); // eslint-disable-line

  useEffect(() => { if (onPlate(sel) || (lay && ['plate', 'cut', 'screw'].includes(lay.what))) setShow((q) => (q.plates ? q : { ...q, plates: true })); }, [sel, lay]);
  const ghosts = useMemo(() => design.ghosts.map((q) => (fading[q.id] === undefined ? q : { ...q, opacity: fading[q.id] })).map((gh) => {
    if (gh.builtin) return { ...gh, polys: [unflat(SHOP.ghosts[gh.builtin])] };
    if (gh.image) return gh;
    return { ...gh, polys: gh.polys.map((p) => unflat(p.pts)), closedFlags: gh.polys.map((p) => p.closed) };
  }), [design.ghosts, fading]);

  const photos = design.ghosts.filter((q) => q.image && q.visible !== false);

  /* ---- the fretboard ---- */
  const live = boardLive(design);
  const board = useMemo(() => (live ? toUnits(design.board, design.units) : null), [live, design.board, design.units]);
  const boardDrawing = useMemo(() => (board ? computeDesign(board) : null), [board]);
  const boardInOwnUnit = useMemo(() => (!live ? null : design.board.units === design.units ? boardDrawing : computeDesign(design.board)), [live, design.board, design.units, boardDrawing]);
  // (the guitar keeps the fretboard in the unit it was started in: a length typed in another is turned into it)
  const setBoard = (patch) => change((d) => changeBoard(d, patch));
  const showBoard = (on) => { setPart(on ? 'board' : 'neck'); if (on) { setSel(null); if (tab !== 'design') go('design'); } else setViewCmd({ type: 'neck', n: Date.now() }); };
  const fretboard = {
    live, part, show: showBoard, p: design.board, drawing: boardInOwnUnit, set: setBoard,
    start: () => { change((d) => applyBoard(d, boardForNeck(d, g.saddleSpread))); showBoard(true); },
    remove: () => { change(removeBoard); setPart('neck'); },
    files: () => setDialog('boardfiles'), alone: () => onAlone(board),
    useBridge: () => setBoard({ saddleSpread: Math.round((g.saddleSpread / mmPer(design.board.units)) * 1e6) / 1e6 }),
  };
  // A fretboard sent over from the fretboard-only page
  useEffect(() => {
    if (!keep.put) return;
    const p = keep.put; keep.put = null;
    change((d) => applyBoard(d, p)); setStageNow('neck'); showBoard(true);
    toast('The fretboard is on the guitar. The neck and its pocket took its scale, frets and width; Undo puts them back.', 8000);
  }, []); // eslint-disable-line

  /* ---- actions ---- */
  const addGhost = async (arg) => {
    try {
      if (typeof arg === 'string') {
        const key = arg.split(':')[1];
        if (design.ghosts.some((x) => x.builtin === key)) { toast('That reference is already on the drawing.'); return; }
        change((d) => ({ ...d, ghosts: [...d.ghosts, { id: newId('gh'), name: BUILTIN_GHOSTS[key].name, builtin: key, opacity: 0.6, visible: true }] }));
        return;
      }
      const name = arg.name.replace(/\.[^.]+$/, '');
      if (/\.(svg)$/i.test(arg.name) || /\.(dxf)$/i.test(arg.name)) {
        const text = await readText(arg);
        const res = /\.dxf$/i.test(arg.name) ? parseDXF(text) : parseSVG(text);
        if (!res.polys.length) { toast('No outlines found in that file.'); return; }
        const polys = recenter(res.polys, g.bbox).map((p) => ({ closed: p.closed, pts: p.pts.flatMap((q) => [Math.round(q.x * 100) / 100, Math.round(q.y * 100) / 100]) }));
        change((d) => ({ ...d, ghosts: [...d.ghosts, { id: newId('gh'), name, polys, opacity: 0.6, visible: true }] }));
        const b = bbox(res.polys.flatMap((p) => p.pts));
        toast(`Added ${name}: ${fmtWithUnit(b.w, design.units)} × ${fmtWithUnit(b.h, design.units)}.${res.guessed ? ' The file did not say its units; inches were assumed.' : res.units === 'px' ? ' The file has no real-world units, so 96 pixels per inch was assumed.' : ''}`);
        return;
      }
      await openScaling(arg);
    } catch (e) { toast('That file could not be read as an outline or image.'); }
  };

  // A photo of a guitar: its scale length and three lines give its true size. `scaling.of` is the reference being set again.
  const [scaling, setScaling] = useState(null);
  const behind = (design.compensation.treble + design.compensation.bass) / 2;
  const openScaling = async (file) => {
    try { setScaling({ ...(await openGuitarPhoto(file)), behind, scale: design.neck.scale, name: file.name.replace(/\.[^.]+$/, '') }); toast(''); } catch (e) { toast('That photo could not be opened. If it came from an iPhone as a HEIC file, save it as a JPEG first.', 7000); }
  };
  const rescale = async (gh) => {
    try { const ph = await reopenPhoto(gh), scale = gh.scaled || design.neck.scale; setScaling({ ...ph, of: gh.id, behind, scale, lines: linesOn(gh, ph.w, ph.h, scale, behind) || ph.lines, name: gh.name }); } catch (e) { toast('That photo could not be opened again.'); }
  };
  const putPhoto = (gh, scale) => {
    change((d) => { const n = scale ? changeNeck(d, 'scale', scale) : d; return { ...n, ghosts: scaling.of ? n.ghosts.map((q) => (q.id === scaling.of ? { ...q, sheet: undefined, ...gh } : q)) : [...n.ghosts, { id: newId('gh'), name: scaling.name, opacity: 0.5, visible: true, ...gh }] }; });
    setScaling(null); setShow((v) => ({ ...v, ghost: true })); if (tab !== 'design') setTab('design'); setBackNow(false); setViewCmd({ type: 'whole', n: Date.now() });
  };
  const useScaled = (gh, scale) => { putPhoto(gh, scale); toast(`The photo is behind the guitar at true size.${scale ? ` The design’s scale length is now ${fmtWithUnit(scale, design.units)}: check the neck’s heel and pocket against your neck.` : ''} The Fade slider under its name, or in the Show menu, sets how faded it is.`, 9000); };
  const useByHand = async () => { const ph = await plainPhoto(scaling); putPhoto({ ...ph, w: g.bbox.w, x: 0, y: g.bbox.cy, rot: 0 }, null); toast('Photo added. Set its real width under Body, Photos and outlines, then line it up.'); };

  // A photo of the printed grid sheet: find its marks, let them be checked, then put it behind the guitar at true size.
  const [photo, setPhoto] = useState(null);
  const addSheetPhoto = async (file) => {
    toast('Looking for the corner targets…');
    await new Promise((r) => setTimeout(r, 30));
    try { setPhoto({ ...(await openPhoto(file)), name: file.name.replace(/\.[^.]+$/, '') }); toast(''); } catch (e) { toast('That photo could not be opened. If it came from an iPhone as a HEIC file, save it as a JPEG first.', 7000); }
  };
  const useSheetPhoto = (gh) => {
    const id = newId('gh'); change((d) => ({ ...d, ghosts: [...d.ghosts, { id, name: photo.name, opacity: 0.6, visible: true, ...gh }] }));
    setPhoto(null); setShow((v) => ({ ...v, ghost: true })); if (tab !== 'design') setTab('design');
    toast('Your drawing is behind the guitar at its true size. “Trace the black line” turns your marker line into the outline.', 8000);
  };
  const traceInk = async (gh) => {
    toast('Tracing the black line…'); await new Promise((r) => setTimeout(r, 30));
    let t = null; try { t = await tracePhoto(gh); } catch (e) { t = null; }
    if (!t) { toast('No closed black line was found. Go over the outline with a black marker so it joins up all the way round, then photograph it again in even light.', 9000); return; }
    change((d) => ({ ...d, outline: seatOnPocket({ symmetric: false, nodes: t.nodes }, d.neck), body: { ...d.body, edgeBevel: { ...d.body.edgeBevel, line: null }, backBevel: { ...d.body.backBevel, line: null } } }));
    setSel({ kind: 'outline' });
    toast(`Your line is now the body outline, with ${t.nodes.length} points to adjust.${t.gap ? ' Small breaks in the line were joined: check them.' : ''} Undo brings the old one back.`, 8000);
  };

  const traceGhost = (gh) => {
    if (gh.image) { traceInk(gh); return; }
    const src = ghosts.find((x) => x.id === gh.id);
    if (!src || !src.polys) return;
    const closed = src.polys.filter((p, i) => (src.closedFlags ? src.closedFlags[i] : true) && p.length > 8);
    if (!closed.length) { toast('That reference has no closed outline to use.'); return; }
    const big = closed.reduce((a, b) => (Math.abs(signedArea(b)) > Math.abs(signedArea(a)) ? b : a));
    const nodes = fitClosed(signedArea(big) < 0 ? big.slice().reverse() : big, 0.35);
    if (nodes.length < 3) { toast('That outline could not be converted.'); return; }
    change((d) => ({ ...d, outline: { symmetric: false, nodes }, body: { ...d.body, edgeBevel: { ...d.body.edgeBevel, line: null }, backBevel: { ...d.body.backBevel, line: null } } }));
    setSel({ kind: 'outline' });
    toast(`Outline replaced with ${nodes.length} editable points. Undo brings the old one back.`);
  };

  // Laying a line down point by point: what is started here is finished by `laid`.
  const startLay = (what, id) => {
    if (tab !== 'design') go('design'); setBackNow(false); if (part === 'board') setPart('neck'); setToast('');
    setSel(id ? { kind: 'plate', id } : null); setLay({ what, id, spots: [], corner: what === 'cut' });
    if (what === 'body') setViewCmd({ type: 'lay', n: Date.now() });
    if (what === 'head') setViewCmd({ type: 'layhead', n: Date.now() });
  };
  const laid = (at) => {
    const l = laying.current; if (!l) return;
    if (l.what === 'screw') { change((d) => addScrew(d, derive(d, { tol: 0.02 }), l.id, at)); return; }
    if (l.what === 'cut') {
      const r = splitPlate(ref.current, g, l.id, throughSpots(l.spots, false), newId); if (r.why) { toast(r.why, 8000); return; }
      change(() => r.design); setLay(null); setSel({ kind: 'plate', id: r.metal });
      toast('Cut in two. The piece with the controls is the control plate, in chrome: set its thickness to your plate’s. The two meet exactly on the line, with no gap.', 9000); return;
    }
    if (l.what === 'head') {
      const own = ref.current.neck.head.outline.nodes, nodes = laidHead(l.spots, [own[0], own[own.length - 1]], g.neck.headY); if (!nodes) { toast('Put down at least two points round the headstock.'); return; }
      change((d) => ({ ...d, neck: { ...d.neck, head: { ...d.neck.head, outline: { ...d.neck.head.outline, nodes } } } })); setLay(null); setSel({ kind: 'outline', of: 'head' }); return;
    }
    const outline = laidOutline(l.spots); if (!outline) { toast('Put down at least three points, all the way round.'); return; }
    if (l.what === 'body') {
      change((d) => freshBody(d, outline)); setSel({ kind: 'outline' });
    } else {
      const b = bbox(flattenNodes(outline.nodes, true, 0.05)), p = makePlate(newId('pl'), { shape: 'free', x: b.cx, y: b.cy, outline: { symmetric: false, nodes: outline.nodes.map((n) => ({ ...n, x: n.x - b.cx, y: n.y - b.cy })) }, screws: { n: 9, inset: PLATE_START.inset, d: PLATE_START.screwD } });
      change((d) => withGuard(d, p, newId)); setSel({ kind: 'outline', of: 'plate', id: p.id });
    }
    setLay(null);
  };
  // A new outline for the body: what was shaped along the old one goes with it.
  const freshBody = (d, outline) => ({ ...d, outline: seatOnPocket(outline, d.neck), body: { ...d.body, bevelSections: [], heel: null, edgeBevel: { ...d.body.edgeBevel, line: null }, backBevel: { ...d.body.backBevel, line: null } } });

  // A pickguard or control plate drawn elsewhere: the biggest closed line is its edge, the rest are holes and openings.
  const importFhole = async (file, at) => {
    try {
      const text = await readText(file), res = /\.dxf$/i.test(file.name) ? parseDXF(text) : parseSVG(text), made = fholesFromLines(joinLines(res.polys), at, newId);
      if (!made.length) { toast('No closed outline was found in that file. Each hole has to be one closed line.'); return; }
      change((d) => ({ ...d, fholes: [...d.fholes, ...made] })); setSel({ kind: 'fhole', id: made[0].id });
      toast(`Added ${made.length === 1 ? 'a sound hole' : `${made.length} sound holes`}.${res.guessed ? ' The file did not say its units; inches were assumed.' : ''} Check the length, and drag it over a chamber.`);
    } catch (e) { toast('That file could not be read as an outline.'); }
  };

  const importPlate = async (file, at) => {
    try {
      const text = await readText(file), res = /\.dxf$/i.test(file.name) ? parseDXF(text) : parseSVG(text);
      const name = file.name.replace(/\.[^.]+$/, ''), p = plateFromLines(newId('pl'), name, joinLines(res.polys), at);
      if (!p) { toast('No closed outline was found in that file. The plate’s edge has to be one closed line.'); return; }
      change((d) => ({ ...d, plates: [...d.plates, p] }));
      setSel({ kind: 'plate', id: p.id });
      const b = bbox(flattenNodes(p.outline.nodes, true, 0.05));
      toast(`Added ${name}: ${fmtWithUnit(b.w, design.units)} × ${fmtWithUnit(b.h, design.units)}, with ${p.holes.length} round holes and ${p.cutouts.length} other openings.${res.guessed ? ' The file did not say its units; inches were assumed.' : res.units === 'px' ? ' The file has no real-world units, so 96 pixels per inch was assumed: check its width.' : ''}`, 9000);
    } catch (e) { toast('That file could not be read as an outline.'); }
  };

  const importFretboard = async (file) => {
    try {
      const j = JSON.parse(await readText(file));
      if (!j || typeof j.schema !== 'string' || !j.schema.startsWith('blackchapel.fretboard') || !j.params) { toast('That is not a Fretboard Designer build file.'); return; }
      const p = j.geometry && cleanBoard({ ...j.params, units: j.units }), why = p && whyNotOnGuitar(p, ref.current);
      if (why) { toast(`This fretboard cannot go on this ${ref.current.kind === 'bass' ? 'bass' : 'guitar'}. ${why} Switch to “Fretboard only” at the top to open it by itself.`, 9000); return; }
      const res = openBuildFile(ref.current, j, (mm) => fmtWithUnit(mm, ref.current.units));
      change(() => res.design);
      toast(res.message, res.board ? 11000 : 5200);
    } catch (e) { toast('That file could not be read.'); }
  };

  const openDesign = async (file) => {
    try {
      const j = JSON.parse(await readText(file));
      if (!j || j.schema !== SCHEMA) { toast('That is not a Guitar Designer file.'); return; }
      change(() => normalizeDesign(j)); setLay(null);
      setSel(null); setViewCmd({ type: 'fit', n: Date.now() });
      toast(`Opened ${j.name || 'design'}.`);
    } catch (e) { toast('That file could not be read.'); }
  };

  const onGo = (f) => {
    if (part === 'board') setPart('neck');
    if (tab !== 'design') go('design');
    const ref2 = f.ref;
    if (ref2 && design.pickups.some((p) => p.id === ref2)) setSel({ kind: 'pickup', id: ref2 });
    else if (ref2 && design.controls.some((p) => p.id === ref2)) setSel({ kind: 'control', id: ref2 });
    else if (ref2 && design.cavities.some((p) => p.id === ref2)) setSel({ kind: 'cavity', id: ref2 });
    else if (ref2 && design.plates.some((p) => p.id === ref2)) setSel({ kind: 'plate', id: ref2 });
    else if (ref2 && design.channels.some((p) => p.id === ref2)) setSel({ kind: 'channel', id: ref2 });
    else if (ref2 === 'washers' && f.at) setSel({ kind: 'nscrew', i: f.at.i });
    else if (ref2 === 'neckplate') setSel({ kind: 'neckplate' });
    if (f.at) setViewCmd({ type: 'focus', at: f.at, n: Date.now() });
  };

  const stale = slow.of !== design;
  const h = hist.current;

  const nh = g.neck && g.neck.head;
  const lineView = !sel || !nh ? null : sel.kind === 'side' && nh.side ? 'side' : sel.kind === 'tongue' && nh.tongue && nh.tongue.line ? 'tongue' : null;
  const voluteView = !!sel && sel.kind === 'volute' && !!nh;
  const trussView = !!sel && sel.kind === 'truss' && !!g.neck && !!g.truss && g.truss.ready;
  const carveView = !!sel && sel.kind === 'carve' && !!sel.in3d && !!g.carve && !g.carve.why;
  const heelView = !!sel && sel.kind === 'heel' && !!g.heel && !g.heel.why;
  const boardView = tab === 'design' && stage === 'neck' && part === 'board' && live && !lineView && !trussView && !voluteView && !heelView && !carveView;
  return (
    <div className="app">
      <header className="top">
        <a className="logolink" href="https://blackchapelstudios.com" target="_blank" rel="noopener"><img className="logo" src={LOGO} alt="Black Chapel Studios" /></a>
        <BetaButton place={`Guitar or bass, ${stage}, ${tab}`} />
        <ModeSwitch mode="guitar" setMode={setMode} />
        <Menu label="File">
          <button role="menuitem" onClick={() => setDialog('new')}>New guitar or bass…</button>
          <button role="menuitem" onClick={() => openRef.current.click()}>Open a design…</button>
          <button role="menuitem" onClick={async () => toast((await saveDesign(design.name, JSON.stringify(design, null, 1))).message)}>Save this design<small>To open again later</small></button>
          <div className="sep" />
          <button role="menuitem" onClick={() => setDialog('sources')}>Where the numbers come from</button>
        </Menu>
        <input className="name" aria-label="Design name" value={design.name} onChange={(e) => edit((d) => ({ ...d, name: e.target.value }))} onFocus={begin} onBlur={commit} />
        <div className="pair">
          <button className="btn icon" onClick={undo} disabled={!h.past.length && !(lay && lay.spots.length)} aria-label="Undo" title="Undo (Ctrl+Z)"><svg viewBox="0 0 16 16" aria-hidden="true"><path d="M6 3 2.5 6.5 6 10M3 6.5h6.5a3.5 3.5 0 0 1 0 7H7" /></svg></button>
          <button className="btn icon" onClick={redo} disabled={!h.future.length} aria-label="Redo" title="Redo (Ctrl+Shift+Z)"><svg viewBox="0 0 16 16" aria-hidden="true"><path d="M10 3l3.5 3.5L10 10M13 6.5H6.5a3.5 3.5 0 0 0 0 7H9" /></svg></button>
        </div>
        <Seg label="View" value={tab} onChange={go} options={TABS} />
        <div className="spacer" />
        <Menu label="Show" keep>
          {LAYERS.filter(([k]) => tab !== 'view3d' || IN_3D[k]).map(([k, label]) => [k, label, tab === 'view3d' ? IN_3D[k] : k]).map(([k, label, as]) => <React.Fragment key={k}>
            <Check id={'show-' + k} checked={show[as]} onChange={(v) => showLayer(as, v)}>{label}</Check>
            {k === 'ghost' && show.ghost && photos.length > 0 && <Fade id="show-fade" label={photos.length > 1 ? 'Fade the photos' : 'Fade the photo'} value={fade.of(photos[0])} onLive={(v) => fade.live(photos.map((q) => q.id), v)} onDone={fade.done} />}
          </React.Fragment>)}
        </Menu>
        <Menu label="Snap" keep>
          <Check id="snap-line" checked={snap.line} onChange={(v) => setSnap({ line: v })}>Line up with points, pickups and bridge</Check>
          <Check id="snap-grid" checked={snap.grid} onChange={(v) => setSnap({ grid: v })}>Snap to the grid</Check>
          <div className="mgroup" role="group" aria-label="Grid spacing"><div className="mh" aria-hidden="true">Grid spacing</div>
            <Seg label="Grid spacing" value={String(snap[design.units])} onChange={(v) => setSnap({ [design.units]: Number(v), grid: true })} options={GRID_STEPS[design.units].map(([v, label]) => ({ value: String(v), label: label.replace(/ (in|mm)$/, '') }))} />
          </div>
          <p className="mnote">Hold Alt as you drag to pass by. Hold Shift to keep a move level or upright. Click one side of a shape to make it straight, level or upright.</p>
        </Menu>
        <Seg label="Units" value={design.units} onChange={(v) => edit((d) => ({ ...d, units: v }))} options={[{ value: 'in', label: 'in' }, { value: 'mm', label: 'mm' }]} />
        <button className="btn primary cta" data-k="export" onClick={() => setStage('routing')}>Export</button>
        <input ref={openRef} type="file" accept=".bcguitar,.json,application/json" hidden onChange={(e) => { if (e.target.files[0]) openDesign(e.target.files[0]); e.target.value = ''; }} />
      </header>

      <div className={'main' + (side ? ' withrail' : '')}>
        <Stages stage={stage} setStage={setStage} tab={tab} go={go} onSaveCnc={() => setDialog('model3d')} onAspire={() => setDialog('aspire')} design={design} g={g} sel={sel} setSel={setSel} change={change} edit={edit} begin={begin} commit={commit} solid={stale ? null : slow.solid}
          onStarter={() => setDialog('starter')} onAddGhost={addGhost} onPrintSheet={() => setDialog('sheet')} onSheetPhoto={addSheetPhoto} onGuitarPhoto={openScaling} onRescale={rescale} onTraceGhost={traceGhost} onImportFretboard={importFretboard} onImportPlate={importPlate} onImportFhole={importFhole} onLay={startLay} fade={fade} fretboard={fretboard} />
        <main className="stage">
          <div className="stagebody">
          {/* (lineView: which drawn guide line of the neck is being reshaped in place of the drawing, if any) */}
          {tab === 'design' && lineView === 'side' && <SideView snap={snap} design={design} g={g} setSel={setSel} edit={edit} begin={begin} commit={commit} />}
          {tab === 'design' && lineView === 'tongue' && <TongueView snap={snap} design={design} g={g} setSel={setSel} edit={edit} begin={begin} commit={commit} />}
          {tab === 'design' && trussView && <TrussView design={design} g={g} setSel={setSel} edit={edit} begin={begin} commit={commit} />}
          {tab === 'design' && voluteView && <VoluteView design={design} g={g} sel={sel} setSel={setSel} edit={edit} begin={begin} commit={commit} />}
          {tab === 'design' && carveView && <CarveView design={design} g={g} slow={slow} sel={sel} setSel={setSel} edit={edit} begin={begin} commit={commit} />}
          {tab === 'design' && heelView && <HeelView design={design} g={g} slow={slow} sel={sel} setSel={setSel} edit={edit} begin={begin} commit={commit} />}
          {boardView && <BoardView p={board} d={boardDrawing} set={setBoard} table={false} onClose={() => showBoard(false)} />}
          {tab === 'design' && !boardView && !lineView && !trussView && !voluteView && !heelView && !carveView && <Canvas2D design={design} settled={slow.of} g={g} sel={sel} setSel={setSel} edit={edit} begin={begin} commit={commit} show={show} findings={stale ? [] : slow.findings} viewCmd={viewCmd} ghosts={ghosts} snap={snap} back={back} setBack={lay ? null : setBack} lay={lay} setLay={setLay} onLaid={laid} />}
          {tab === 'design' && lay && <LayBar lay={lay} setLay={setLay} onFinish={() => laid()} />}
          {tab === 'view3d' && slow.solid && <View3D show={show} showLayer={showLayer} looks={design.looks} change={change} edit={edit} begin={begin} commit={commit} back={back} design={slow.of || design} g={slow.g3} solid={slow.solid} />}
          {tab === 'templates' && <TemplatesView design={design} toast={toast} change={change} edit={edit} begin={begin} commit={commit} />}
          {toastMsg && <div className="toast" role="status" aria-live="polite">{toastMsg}</div>}
          </div>
          <FitBar design={design} g={g} findings={slow.findings} checking={stale} open={side} onOpen={(v) => setSide(side === v ? null : v)} />
        </main>
        <CheckStrip findings={slow.findings} checking={stale} away={!!side} onOpen={() => setSide('checks')} />
        {side && <Rail design={design} g={g} solid={stale ? null : slow.solid} findings={slow.findings} checking={stale} onGo={onGo} view={side} setView={setSide} onClose={() => setSide(null)}
          onVerify={(key) => change((d) => ({ ...d, verified: { ...(d.verified || {}), [key]: checkedValue(d, key) } }))} />}
      </div>

      {dialog === 'new' && <NewDialog first={firstTime} units={design.units} onClose={() => setDialog(null)} onMake={(d) => { change(() => d); setLay(null); setDialog(null); setSel(null); setStageNow('shape'); setTab('design'); setFirstTime(false); setViewCmd({ type: 'fit', n: Date.now() }); }} />}
      {dialog === 'starter' && (
        <Dialog title="Start from a shape" onClose={() => setDialog(null)}>
          <p className="note">Only the body outline changes. Undo brings the old one back.</p>
          <ShapePicker shapes={shapesFor(design)} onPick={(key, q) => { change((d) => freshBody(d, JSON.parse(JSON.stringify(q.outline)))); setLay(null); setDialog(null); setSel({ kind: 'outline' }); setViewCmd({ type: 'fit', n: Date.now() }); }} />
        </Dialog>
      )}
      {dialog === 'sheet' && <PrintSheetDialog design={design} onClose={() => setDialog(null)} toast={toast} />}
      {scaling && <PhotoScaleDialog photo={scaling} design={design} onUse={useScaled} onByHand={scaling.of ? null : useByHand} onClose={() => setScaling(null)} />}
      {photo && <SheetPhotoDialog photo={photo} units={design.units} onUse={useSheetPhoto} onClose={() => setPhoto(null)} />}
      {dialog === 'model3d' && <Model3DDialog design={design} onClose={() => setDialog(null)} toast={toast} />}
      {dialog === 'aspire' && <CutDialog design={design} onClose={() => setDialog(null)} toast={toast} />}
      {dialog === 'boardfiles' && live && <BoardFilesDialog p={board} set={setBoard} onClose={() => setDialog(null)} />}
      {dialog === 'sources' && <SourcesDialog design={design} onClose={() => setDialog(null)} />}
    </div>
  );
}

function SourcesDialog({ design, onClose }) {
  const u = design.units;
  const key = (k) => <span style={{ color: k === 'assumed' ? 'var(--check)' : 'var(--text)', fontWeight: 600, whiteSpace: 'nowrap' }}>{BASIS_LABEL[k]}</span>;
  const src = (keys) => (Array.isArray(keys) ? keys : keys ? [keys] : []).map((k) => SOURCES[k]).filter(Boolean).map((s, i) => (
    <div key={i}>{s.url ? <a href={s.url} target="_blank" rel="noopener">{s.title}</a> : s.title}</div>
  ));
  const neck = NECK_PRESETS.fender21;
  return (
    <Dialog title="Where the numbers come from" onClose={onClose} wide>
      <p style={{ color: 'var(--bone-dim)' }}>Every built-in dimension is tagged with how far to trust it. The small round marks beside the settings say how to set each one: an amber “!” is a starting value to measure or decide for yourself.</p>
      <p>{key('published')} stated by the maker or supplier · {key('scaled')} overall size is published, inner details measured off their drawing · {key('shop')} read from the Black Chapel class templates · {key('assumed')} a starting point with no published source.</p>
      <h4>Neck and pocket (Fender-pattern)</h4>
      <div className="tablewrap"><table><thead><tr><th>Dimension</th><th>Value</th><th>Basis</th><th>Note and source</th></tr></thead><tbody>
        {Object.entries(neck.basis).map(([k, b]) => (
          <tr key={k}><td>{NECK_LABELS[k] || k}</td><td className="v">{typeof neck.values[k] === 'number' ? fmtWithUnit(neck.values[k], u) : ''}</td><td>{key(b[0])}</td><td>{b[2]}{src(b[1])}</td></tr>
        ))}
      </tbody></table></div>
      <h4>Guitar necks with seven and eight strings, 25-1/2 in</h4>
      <div className="tablewrap"><table><thead><tr><th>Dimension</th><th>Value</th><th>Basis</th><th>Note and source</th></tr></thead><tbody>
        {[7, 8].flatMap((n) => { const std = neckStandard(guitarNeckKey(647.7, 22, n)); return ['nutWidth', 'heelWidth'].map((k) => <tr key={k + n}><td>{NECK_LABELS[k]}, {n} strings</td><td className="v">{fmtWithUnit(std.values[k], u)}</td><td>{key(std.basis[k][0])}</td><td>{std.basis[k][2]}{src(std.basis[k][1])}</td></tr>); })}
      </tbody></table></div>
      <p>{key('assumed')} Five and nine strings go on from those by 7 mm a string at the nut. The rest of the heel and pocket is the six-string neck’s.</p>
      <h4>Headless necks</h4>
      <p>{key('published')} The string clamp starts at {fmtWithUnit(STRING_CLAMP.wide[6], u)}, {fmtWithUnit(STRING_CLAMP.wide[7], u)} or {fmtWithUnit(STRING_CLAMP.wide[8], u)} wide for six, seven and eight strings, {fmtWithUnit(STRING_CLAMP.long, u)} long and {fmtWithUnit(STRING_CLAMP.high, u)} high. {src(STRING_CLAMP.src)}</p>
      <p>{key('assumed')} The neck runs {fmtWithUnit(HEADLESS_START.stub, u)} past the fretboard. The finger rout behind the bridge starts {fmtWithUnit(FINGER_ROOM.long, u)} long and {fmtWithUnit(FINGER_ROOM.deep, u)} deep, and more than {fmtWithUnit(FINGER_ROOM.most, u)} of body behind the bridge without one gets a warning. A body ended at the bridge stops about {fmtWithUnit(SHORT_BODY, u)} behind it.</p>
      {[4, 5, 6].map((n) => { const std = bassNeckFrom(bassNeckKey(n, 863.6)); return <React.Fragment key={n}>
        <h4>Bass neck and pocket, {n} strings, 34 in</h4>
        <div className="tablewrap"><table><thead><tr><th>Dimension</th><th>Value</th><th>Basis</th><th>Note and source</th></tr></thead><tbody>
          {Object.entries(std.basis).map(([k, b]) => <tr key={k}><td>{NECK_LABELS[k] || k}</td><td className="v">{typeof std.values[k] === 'number' ? fmtWithUnit(std.values[k], u) : ''}</td><td>{key(b[0])}</td><td>{b[2]}{src(b[1])}</td></tr>)}
        </tbody></table></div></React.Fragment>; })}
      <p>{key('assumed')} Other scales and numbers of strings are worked out the same way as six strings. A bass body starts as a guitar shape stretched to end {fmtWithUnit(BASS_BODY.behind, u)} behind the scale line. The saddles start {fmtWithUnit(BASS_COMPENSATION.treble, u)} to {fmtWithUnit(BASS_COMPENSATION.bass, u)} behind the scale line, and new pickups at 7 to 17% of the scale from it.</p>
      <p>{key('published')} A bass tuner’s hole starts at {fmtWithUnit(BASS_TUNERS.hole, u)} and its post at {fmtWithUnit(BASS_TUNERS.post, u)}. {src('hipshotTuner')}</p>
      <h4>Pickup cavities</h4>
      <div className="tablewrap"><table><thead><tr><th>Pickup</th><th>Basis</th><th>Pickup size</th><th>Cavity</th></tr></thead><tbody>
        {Object.entries(PICKUPS).filter(([k]) => k !== 'custom').map(([k, p]) => (
          <tr key={k}><td>{p.label}</td><td>{key(p.basis)}</td><td>{p.bodyNote}</td><td>{p.routeNote} {p.depthNote}{src(p.src)}</td></tr>
        ))}
        {Object.entries(PICKUP_ROUTS).flatMap(([k, list]) => Object.entries(list).map(([r, v]) => <tr key={k + r}><td>{PICKUPS[k].label}, second rout</td><td>{key(v.basis)}</td><td /><td>{v.words}{src(v.src)}</td></tr>))}
        <tr><td>Pickup screw hole in a pickguard</td><td>{key('assumed')}</td><td>{fmtWithUnit(HANG_HOLE, u)}</td><td>Loose on a 6-32 screw. The spacing is each pickup’s own, above.</td></tr>
      </tbody></table></div>
      <h4>Bridges</h4>
      <div className="tablewrap"><table><thead><tr><th>Bridge</th><th>Basis</th><th>Dimensions</th><th>Placement</th></tr></thead><tbody>
        {Object.entries(BRIDGES).filter(([k]) => k !== 'none').map(([k, b]) => (
          <tr key={k}><td>{b.label}</td><td>{key(b.basis)}</td><td>{b.note} {b.holeNote}{src(b.src)}</td><td>{b.placementNote}</td></tr>
        ))}
      </tbody></table></div>
      <h4>Pots, switches and jacks</h4>
      <p>The starting size of each part behind its panel. Every one can be changed on the guitar; measure the part you bought.</p>
      <div className="tablewrap"><table><thead><tr><th>Part</th><th>Body</th><th>Depth</th><th>Hole</th></tr></thead><tbody>
        {Object.entries(PART_TYPES).filter(([k]) => k !== 'other').map(([k, t]) => (
          <tr key={k}><td>{t.label}</td>
            <td>{key(t.basis.body[0])} {t.shape === 'round' ? `${fmtWithUnit(t.dia, u)} across` : `${fmtWithUnit(t.l, u)} × ${fmtWithUnit(t.w, u)}`}. {t.basis.body[2]}{src(t.basis.body[1])}</td>
            <td>{key(t.basis.depth[0])} {fmtWithUnit(t.depth, u)}. {t.basis.depth[2]}{src(t.basis.depth[1])}</td>
            <td>{key(t.basis.hole[0])} {t.slot ? '' : `${fmtWithUnit(t.d, u)}. `}{t.basis.hole[2]}{src(t.basis.hole[1])}</td></tr>
        ))}
      </tbody></table></div>
      <p>{key('assumed')} Knob sizes, pickguard thickness ({fmtWithUnit(PLATE_START.thickness, u)}), plate screws, the air around parts, the wood left under a plate’s edge ({fmtWithUnit(UNDER_START.rim, u)}) and around its screws ({fmtWithUnit(UNDER_START.post, u)}), and the size of a wiring channel are starting values. {key('published')} The T-style control plate’s length, width, thickness and screw spacing. {src(['fenderTPlate', 'tPlate'])}</p>
      <p>A flush cover over a cavity in the back: {Object.values(COVER_BASIS).map(([b, k, words], i) => <React.Fragment key={i}>{key(b)} {words} {k && src(k)} </React.Fragment>)}</p>
      <p>A floating pickguard: {Object.values(FLOAT_BASIS).map(([b, k, words], i) => <React.Fragment key={i}>{key(b)} {words} {src(k)}</React.Fragment>)}</p>
      <h4>Tuners</h4>
      <p>{key('assumed')} The post each string winds on starts at {fmtWithUnit(TUNER_START.post, u)} across, the size in shops’ listings for one Gotoh tuner; other tuners are sold with 6 mm posts. The hole size, the spacing and the distance to the headstock’s edge are starting values. Measure your tuners.</p>
      <h4>Neck thickness</h4>
      <p>{key(NECK_PROFILE_BASIS[0])} {Object.values(NECK_PROFILES).map((q) => `${q.label}: ${q.note}`).join(' ')} {src(NECK_PROFILE_BASIS[1])}</p>
      <h4>Router bushings, pins and control cavities</h4>
      <p>{key('published')} The bushing sizes on offer are those of the common Porter-Cable-style sets: 5/16, 3/8, 7/16, 1/2, 5/8, 3/4 and 51/64 in. {src('amana')}</p>
      <p>{key('shop')} The Black Chapel templates use 1/4 in alignment pins (the dowel holes here start at that size), and rout the controls 1.5 in deep in a 1.75 in body: a new back cavity starts at the body’s thickness minus 1/4 in. A rounded fretboard end starts at the 1/4 in corner of the T-style neck template. {src('shop')}</p>
      <h4>Routing templates</h4>
      <p>{key('shop')} The cavity template runs {fmtWithUnit(POCKET_SHEET.runout, u)} past the body at the neck pocket, with {fmtWithUnit(POCKET_SHEET.rim, u)} of rim beyond that and {fmtWithUnit(POCKET_SHEET.side, u)} of template at each side, as the Black Chapel J-style neck pocket template does. The scribing slots are 1/8 in wide, the builder’s own practice. {src('shop')}</p>
      <p>{key('assumed')} The scribing dashes are about {fmtWithUnit(SCRIBE.dash, u)} long and {fmtWithUnit(SCRIBE.gap, u)} apart, at least {fmtWithUnit(SCRIBE.wall, u)} from any edge. The curve beside the neck pocket has a {fmtWithUnit(POCKET_SHEET.fill, u)} radius. An add-on template keeps {fmtWithUnit(ADDON_SHEET.side, u)} round its opening and {fmtWithUnit(ADDON_SHEET.dowel, u)} round each dowel. A dowel hole keeps {fmtWithUnit(DOWEL.show, u)} from any opening or hole.</p>
      <p>{key('shop')} The cutting plan for a CNC router starts with the bits, dowels and blank sizes Black Chapel Studios uses: a {fmtWithUnit(CAM_START.rough, u)} upcut bit to rough, a {fmtWithUnit(CAM_START.finish, u)} ball nose to finish, a {fmtWithUnit(CAM_START.small, u)} bit for tight corners, {fmtWithUnit(CAM_START.dowel, u)} dowels on the centerline, and blanks from {fmtWithUnit(CAM_BLANK.w, u)} wide and {fmtWithUnit(CAM_BLANK.l, u)} long. {src(CAM_SOURCE)}</p>
      <p>{key('assumed')} The rest of that plan: dowels {fmtWithUnit(CAM_START.dowelInto, u)} into the spoilboard; {CAM_START.tabs} tabs, {fmtWithUnit(CAM_START.tabLen, u)} long and {fmtWithUnit(CAM_START.tabThick, u)} thick; {fmtWithUnit(CAM_START.leave, u)} left by the roughing bit; through cuts {fmtWithUnit(CAM_START.past, u)} past the wood; {fmtWithUnit(CAM_START.safe, u)} between cuts; at least {fmtWithUnit(CAM_KEEP, u)} of wood beside the path of the outline’s bit and {fmtWithUnit(CAM_WALL, u)} outside a dowel. Feeds, speeds and the depth of each pass are never set here: they come from your own tool list.</p>
      <p>{key('published')} In our own toolpaths, walls keep {fmtWithUnit(CAM_START.skin, u)} for a last light pass in the conventional direction, within the 0.015 to 0.020 in a shop describes for solid wood. {src('woodwebCurves')} The ball nose’s passes start a tenth of its diameter apart. {src('cookbookStepover')} Files for a Centroid control follow the format Avid CNC publishes. {src('avidPost')}</p>
      <p>{key('assumed')} Clearing passes are {Math.round(CAM_START.clearStep * 100)}% of the bit apart, and the bit goes down into solid wood at about 3 degrees.</p>
      <p>{key('assumed')} A tab outside the body leaves {fmtWithUnit(TAB.gap, u)} between its dowel hole and the body, {fmtWithUnit(TAB.rim, u)} round the rest of the hole, and runs into the body on a {fmtWithUnit(TAB.fillet, u)} radius. Labels are {fmtWithUnit(LETTER.label[0], u)} tall, or the next size down at which every one in the set fits. The short slot at the deepest spot of an arm or belly cut is {fmtWithUnit(DEEPEST.length, u)} long with its line.</p>
      <h4>Headstock, volute, contours and channels</h4>
      <p>{key('assumed')} Until the guitar has a fretboard, the nut is {fmtWithUnit(NUT_THICKNESS_START, u)} thick, the Black Chapel Fretboard Designer’s own starting value. The neck stays level under it. Measure your nut.</p>
      <p>{key('assumed')} The headstock outlines and the starting pickguards are original shapes drawn for this app, not copied from any maker. The S-style pickguard’s proportions follow a replacement guard with a published size. {src('guardSize')} A bevel section starts {fmtWithUnit(BEVEL_SECTION_START.width, u)} wide and {fmtWithUnit(BEVEL_SECTION_START.drop, u)} deep, coming in over {fmtWithUnit(BEVEL_SECTION_START.taper, u)} at each end. The headstock’s angle, thickness and transition, the volute, the fullness of the neck’s back, the blend into the heel, the body’s contours, and the binding and purfling channels all begin at starting values with no published source. No truss rod size is built in, because rods differ by maker.</p>
      <p>The recesses for neck screw washers: {Object.values(WASHERS).map((w) => <React.Fragment key={w.label}>{key(w.basis)} {w.label}: {fmtWithUnit(w.d, u)} across, {fmtWithUnit(w.depth, u)} deep. {w.note} {w.source && src(w.source)} </React.Fragment>)}</p>
      <p>{key('assumed')} The neck heel’s contour starts {fmtWithUnit(HEEL_START.drop, u)} deep at the edge and reaches at least {fmtWithUnit(HEEL_START.reach, u)} in from the end of the body, which rounds out {fmtWithUnit(HEEL_START.lobe, u)} under the neck. Its curve, its red line and where that line’s ends start were set by eye from a builder’s sketch and photos of built guitars, not measured. How far a screw may go into the neck is the pocket’s depth plus the heel’s height above the body.</p>
      <p>{key('published')} The flat neck plate starts at 2 x 2-1/2 in and {fmtWithUnit(NECK_PLATE_START.thickness, u)} thick, which reaches {fmtWithUnit(NECK_PLATE_START.margin, u)} past the centers of its screws. {src('neckPlateSize')}</p>
      <p>{key('assumed')} The plate’s corners are drawn at a {fmtWithUnit(NECK_PLATE_START.corner, u)} radius. Beside it the back roundover starts at {fmtWithUnit(NECK_PLATE_START.round, u)}, tapers over {fmtWithUnit(NECK_PLATE_START.taper, u)}, and keeps {fmtWithUnit(NECK_PLATE_CLEAR, u)} from the plate.</p>
      <p>A carved top: {Object.entries({ drop: 'height of the rise', rim: 'level rim', dip: 'dip inside the rim', flat: 'flat middle', cut: 'slope' }).map(([k, name]) => <React.Fragment key={k}>{key(CARVE_BASIS[k].basis)} {name}: {CARVE_BASIS[k].note}. {CARVE_BASIS[k].src.map(src)} </React.Fragment>)}</p>
      <p>A semi-hollow body: {Object.entries({ top: 'wood over the chambers', back: 'wood under them', rim: 'rim', block: 'center block', wood: 'wood round the routs', r: 'inside corners', fhole: 'F-hole' }).map(([k, name]) => <React.Fragment key={k}>{key(HOLLOW_BASIS[k].basis)} {name}: {HOLLOW_BASIS[k].note}. {HOLLOW_BASIS[k].src.map(src)} </React.Fragment>)}</p>
      <h4>Hardware in the 3D picture</h4>
      <p>{key('published')} {Object.values(KNOB_SHAPES).map((k) => <React.Fragment key={k.label}>{k.label} knob: {fmtWithUnit(k.d, u)} across, {fmtWithUnit(k.h, u)} tall. {src(k.source)} </React.Fragment>)}</p>
      <p>{key('published')} A humbucker’s outer pole pieces are {fmtWithUnit(PICKUP_LOOK.poleSpread, u)} apart. {src('cedistCover')} Barrel saddles are {fmtWithUnit(BRIDGE_LOOK.barrel, u)} across with 6-32 length screws. {src('plutBarrel')} The tremolo’s arm reaches {fmtWithUnit(BRIDGE_LOOK.armLong, u)}, less its bend. {src('stewmacOffsetTrem')}</p>
      <p>{key('assumed')} Everything else about the hardware is drawn by eye: screw heads, block saddles, plate thickness, the edge of a T-style plate, how high the pickups stand, switch tips, and the shapes of the arm and the string bar. It is for looks only and goes into no file. No maker’s part is copied.</p>
      <p>{key('assumed')} The colors of the 3D picture are picked by eye. They match no maker’s paint and go into no file.</p>
      <p>Guitar makers register many headstock outlines as trademarks. Fender and Telecaster are trademarks of their owner. This app is not connected with any of the makers it names.</p>
      <h4>Fretboard</h4>
      <p>{key('assumed')} The fretboard, its files and every starting value in it are the Black Chapel Fretboard Designer’s own: margins, slot width, inlay sizes, nut and thickness. Measure your fret wire, your binding and your inlays. {src('fretboardDesigner')}</p>
      <h4>String height and bridge height</h4>
      <p>{key('assumed')} The check that the bridge reaches the strings is the Black Chapel Neck Angle Calculator’s math, and it starts from that calculator’s own starting values: fret height {fmtWithUnit(SETUP_START.fretHeight, u)}, string height over the 12th fret {fmtWithUnit(SETUP_START.action12, u)}, string height over the frets at the nut {fmtWithUnit(SETUP_START.nutSlot, u)}. The calculator’s own words for its bridge heights: “starting points from published specs and common practice: measure the actual hardware”. {src('neckAngleCalculator')}</p>
      <div className="tablewrap"><table><thead><tr><th>Bridge</th><th>Row of the calculator’s table</th><th>Lowest saddle top</th><th>Highest</th><th>To aim for</th></tr></thead><tbody>
        {Object.entries(SADDLE_HEIGHTS).map(([k, h]) => (
          <tr key={k}><td>{BRIDGES[k].label}</td><td>{h.row}</td><td className="v">{fmtWithUnit(h.min, u)}</td><td className="v">{fmtWithUnit(h.max, u)}</td><td className="v">{fmtWithUnit(h.target, u)}</td></tr>
        ))}
      </tbody></table></div>
      <h4>Wood weights</h4>
      <p>{Object.values(WOODS).filter((w) => w.lbft3).map((w) => `${w.label} ${w.lbft3} lb/ft³ (${w.density} kg/m³)`).join(' · ')}. {src('woodDb')}</p>
      <h4>What has and has not been tested</h4>
      <p><b>Tested in software:</b> offsets for bushings and kerf, arc fitting, the DXF and SVG files read back and measured, cavity sizes against the published figures, volume and weight math.</p>
      <p><b>Not tested:</b> nothing here has been cut on a laser or routed in wood yet. Bridge placement defaults are reasoned from drawings. Make a test cut in scrap and check the engraved scale bar before trusting a template.</p>
    </Dialog>
  );
}
