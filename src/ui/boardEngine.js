// Fetches the CAD engine the smooth fretboard files are made with, the first time one is saved. It is the one
// the standalone Fretboard Designer uses (opencascade.js), not the one the body and neck are built with
// (cadEngine.js), so the files come out the same. About 60 MB before compression: nothing is fetched until asked.
/* global __BOARD_ENGINE_VERSION__ */
export const BOARD_ENGINE = `https://cdn.jsdelivr.net/npm/opencascade.js@${__BOARD_ENGINE_VERSION__}/dist/`;

async function load(say) {
  say('Fetching the 3D engine…');
  const [code, wasm] = await Promise.all(['opencascade.wasm.js', 'opencascade.wasm.wasm'].map(async (f) => {
    const res = await fetch(BOARD_ENGINE + f);
    if (!res.ok) throw new Error('fetch ' + res.status);
    return f.endsWith('.js') ? res.text() : res.arrayBuffer();
  }));
  // the engine is a JavaScript module; run from a Blob it can hand over its starter
  const url = URL.createObjectURL(new Blob([code.replace(/export\s+default\s+(\w+)\s*;?\s*$/, 'window.__bcsBoardCad = $1;')], { type: 'text/javascript' }));
  await new Promise((resolve, reject) => {
    const s = document.createElement('script');
    s.type = 'module'; s.src = url; s.onload = resolve; s.onerror = () => reject(new Error('script'));
    document.head.appendChild(s);
  });
  URL.revokeObjectURL(url);
  say('Starting the 3D engine…');
  if (typeof window.__bcsBoardCad !== 'function') throw new Error('engine');
  const oc = await window.__bcsBoardCad({ wasmBinary: wasm, locateFile: (f) => BOARD_ENGINE + (f.endsWith('.wasm') ? 'opencascade.wasm.wasm' : f) });
  if (!oc || typeof oc.BRepOffsetAPI_ThruSections !== 'function') throw new Error('engine');
  return oc;
}

let pending = null;
// A failed try is forgotten, so the next click tries again.
export function loadBoardEngine(say = () => {}) {
  if (!pending) pending = load(say).catch((e) => { pending = null; throw e; });
  return pending;
}
