// Runs the Aspire add-on (src/export/gadget) in a Lua interpreter against the stand-in for Aspire beside this file.
import fs from 'node:fs';
import fengari from 'fengari';
const { lua, lauxlib, lualib, to_luastring: L, to_jsstring: J } = fengari;
export const SCRIPT = fs.readFileSync(new URL('../src/export/gadget/Black_Chapel_Guitar.lua', import.meta.url), 'utf8');
const STAND = fs.readFileSync(new URL('./aspire-stand-in.lua', import.meta.url), 'utf8');

const push = (S, v) => {
  if (v === null || v === undefined) lua.lua_pushnil(S); else if (typeof v === 'boolean') lua.lua_pushboolean(S, v); else if (typeof v === 'number') lua.lua_pushnumber(S, v); else if (typeof v === 'string') lua.lua_pushstring(S, L(v));
  else { lua.lua_newtable(S); if (Array.isArray(v)) v.forEach((q, i) => { push(S, q); lua.lua_rawseti(S, -2, i + 1); }); else for (const [k, q] of Object.entries(v)) { push(S, q); lua.lua_setfield(S, -2, L(k)); } }
};
// a Lua value as a JavaScript one; tables with 1, 2, 3... become arrays
const pull = (S, i, deep = 0) => {
  lua.lua_checkstack(S, 20); const at = lua.lua_absindex(S, i);
  switch (lua.lua_type(S, at)) {
    case lua.LUA_TNUMBER: return lua.lua_tonumber(S, at); case lua.LUA_TSTRING: return J(lua.lua_tostring(S, at)); case lua.LUA_TBOOLEAN: return !!lua.lua_toboolean(S, at);
    case lua.LUA_TTABLE: {
      if (deep > 12) return '...'; let use = at, popped = 0; if (lua.lua_getmetatable(S, at)) { lua.lua_pushstring(S, L('__data')); lua.lua_rawget(S, -2); use = lua.lua_gettop(S); popped = 2; if (lua.lua_type(S, use) !== lua.LUA_TTABLE) { lua.lua_pop(S, 2); return null; } }
      const o = {}; let arr = true; lua.lua_pushnil(S); while (lua.lua_next(S, use)) { const k = lua.lua_type(S, -2) === lua.LUA_TNUMBER ? lua.lua_tonumber(S, -2) : J(lua.lua_tostring(S, -2)); if (typeof k !== 'number') arr = false; o[k] = pull(S, -1, deep + 1); lua.lua_pop(S, 1); }
      if (popped) lua.lua_pop(S, popped); const n = Object.keys(o).length, from = o[0] === undefined ? 1 : 0; return arr && n && o[from] !== undefined ? Array.from({ length: n }, (_, q) => o[q + from]) : o; // (a relief counts from 0, everything else from 1)
    }
    default: return null;
  }
};
// `tools`: the bit sizes picked, in the order the plan lists them (null: none picked). Returns what the stand-in recorded.
export function runGadget(planText, answers = {}) {
  const S = lauxlib.luaL_newstate(); lualib.luaL_openlibs(S);
  const go = (code, name) => { if (lauxlib.luaL_loadbuffer(S, L(code), null, L('@' + name)) || lua.lua_pcall(S, 0, 0, 0)) throw new Error(J(lua.lua_tostring(S, -1))); };
  push(S, { aspire: true, tools: [], ...answers }); lua.lua_setglobal(S, L('ANSWERS')); push(S, planText); lua.lua_setglobal(S, L('PLAN_TEXT'));
  go(STAND, 'stand-in'); go(SCRIPT, 'gadget');
  lua.lua_getglobal(S, L('main')); push(S, 'C:\\gadgets'); if (lua.lua_pcall(S, 1, 1, 0)) throw new Error(J(lua.lua_tostring(S, -1)));
  const result = pull(S, -1); lua.lua_pop(S, 1); lua.lua_getglobal(S, L('LOG')); return { result, ...pull(S, -1) };
}
