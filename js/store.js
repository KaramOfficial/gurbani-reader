/* Persistent state: settings, reading contexts, Sehaj Paath list.

   ONE model replaces the old tangle of last/focus/detour/recent/mode keys:

   A reading CONTEXT is one of
     "free"           — free (Default) Ang reading
     "bani:<id>"      — one Nitnem Bani (each keeps its own place)
     "paath:<id>"     — one Sehaj Paath journey (Ang-only)
   Each context owns
     head  — its last focus pankti (the glf shape, sync-compatible):
             { mode:"ang"|"bani", item: ang|baniId, idx, start, t, ts, pv }
     view  — device-local: the pankti at the reading anchor + its offset,
             so a refresh while browsing returns to the same screen.
   Exactly one context is active. Nothing else holds position. */

import { ls, rlog, bus, latinNum, paNum } from "./util.js?v=t7";
import { FONT_SIZES, SPEEDS, SPEEDS_ADV, baniById } from "./config.js?v=t7";

/* ---------- settings ---------- */
const raw = k => ls.raw(k);
const setRaw = (k, v) => { try { localStorage.setItem("gurbani-reader:" + k, String(v)); } catch {} };

function readSettings() {
  const fsRaw = raw("fontsize-v1");
  let fs = fsRaw == null ? (window.innerWidth >= 1280 ? 3 : 2) : parseInt(fsRaw, 10);
  if (!(fs >= 0 && fs < FONT_SIZES.length)) fs = 2;
  const adv = raw("advanced-v1") === "1";
  let speed = parseFloat(raw("speed-v1"));
  const ladder = adv ? SPEEDS.concat(SPEEDS_ADV) : SPEEDS;
  if (!ladder.includes(speed)) speed = 1;
  const hl = raw("hlmode-v1");
  const ap = raw("appearance-v1");
  const ph = raw("parahead-v1");
  const fo = raw("falloff-v1");
  const normLayout = v => (v === "para" || v === "paragraph" || v === "paragraphs") ? "para" : v === "print" ? "print" : v === "lines" ? "lines" : null;
  return {
    fontIdx: fs,
    advanced: adv,
    speed,
    hlMode: hl === "sentence" || hl === "word" ? hl : "off",
    autoScroll: raw("autoscroll-v1") !== "0",
    appearance: ap === "day" || ap === "night" ? ap : "auto",
    layoutWide: normLayout(raw("layout-wide-v1")) || "para",
    layoutNarrow: normLayout(raw("layout-narrow-v1")) || "lines",
    paraHead: ph === "own" ? "own" : "inline",
    falloff: fo === "partial" || fo === "none" ? fo : "full",
    nitnemOpen: raw("nitnem-open") === "1",
    paathsOpen: raw("paaths-open") === "1",
  };
}
const SETTING_KEYS = {
  fontIdx: ["fontsize-v1", v => v], advanced: ["advanced-v1", v => v ? "1" : "0"], speed: ["speed-v1", v => v],
  hlMode: ["hlmode-v1", v => v], autoScroll: ["autoscroll-v1", v => v ? "1" : "0"], appearance: ["appearance-v1", v => v],
  layoutWide: ["layout-wide-v1", v => v], layoutNarrow: ["layout-narrow-v1", v => v], paraHead: ["parahead-v1", v => v],
  falloff: ["falloff-v1", v => v], nitnemOpen: ["nitnem-open", v => v ? "1" : "0"], paathsOpen: ["paaths-open", v => v ? "1" : "0"],
};
export const settings = readSettings();
export function setSetting(name, value) {
  if (settings[name] === value) return;
  settings[name] = value;
  const k = SETTING_KEYS[name]; if (k) setRaw(k[0], k[1](value));
  bus.emit("setting", name, value);
}
export function speedLadder() { return settings.advanced ? SPEEDS.concat(SPEEDS_ADV) : SPEEDS; }

/* ---------- Sehaj Paath list ---------- */
function seedPaaths() {
  return { list: [1, 2, 3, 4].map(n => ({ id: "p" + n + "-" + Math.random().toString(36).slice(2, 7), name: "ਸਹਜ ਪਾਠ " + paNum(n) })), current: null };
}
export function normalizeName(n) { return String(n || "").replace(/\s+/g, " ").trim().replace(/[0-9]/g, d => paNum(d)); }

let paaths = ls.get("paaths-v1", null);
if (!paaths || !Array.isArray(paaths.list) || !paaths.list.length) {
  paaths = seedPaaths(); paaths.current = paaths.list[0].id;
}
paaths.list = paaths.list.filter(p => p && p.id).map(p => ({ id: String(p.id), name: String(p.name || "ਸਹਜ ਪਾਠ") }));
if (!paaths.list.length) paaths = seedPaaths();
if (!paaths.list.some(p => p.id === paaths.current)) paaths.current = paaths.list[0].id;
delete paaths.defName;
ls.set("paaths-v1", paaths);

export function getPaaths() { return paaths; }
export function paathById(id) { return paaths.list.find(p => p.id === id) || null; }
function savePaaths() { ls.set("paaths-v1", paaths); bus.emit("paaths"); bus.emit("dirty", "paaths"); }
export function addPaath() {
  let n = paaths.list.length + 1, name;
  do { name = "ਸਹਜ ਪਾਠ " + paNum(n++); } while (paaths.list.some(p => p.name.toLowerCase() === name.toLowerCase()));
  const p = { id: "p" + Date.now().toString(36) + Math.random().toString(36).slice(2, 5), name };
  paaths.list.push(p); savePaaths(); return p;
}
/* returns an error message, or null when renamed */
export function renamePaath(id, name) {
  const nm = normalizeName(name);
  if (!nm) return "A name can't be empty.";
  if (nm.length > 40) return "Keep the name under 40 characters.";
  if (nm.toLowerCase() === "default") return "“Default” is the name of free reading.";
  if (paaths.list.some(p => p.id !== id && normalizeName(p.name).toLowerCase() === nm.toLowerCase())) return "Another Paath already has that name.";
  const p = paathById(id); if (!p) return "That Paath no longer exists.";
  p.name = nm; savePaaths(); return null;
}
export function setCurrentPaath(id) { if (paathById(id) && paaths.current !== id) { paaths.current = id; ls.set("paaths-v1", paaths); bus.emit("paaths"); } }
/* applied from sync: replace the list, keep local heads for surviving ids */
export function applyPaathList(list) {
  if (!Array.isArray(list) || !list.length) return;
  const clean = list.filter(p => p && p.id).map(p => ({ id: String(p.id), name: String(p.name || "ਸਹਜ ਪਾਠ") }));
  if (!clean.length) return;
  const keep = new Set(clean.map(p => p.id));
  paaths.list.forEach(p => { if (!keep.has(p.id)) { delete ctx.heads["paath:" + p.id]; delete ctx.views["paath:" + p.id]; } });
  paaths.list = clean;
  if (!keep.has(paaths.current)) paaths.current = clean[0].id;
  if (ctx.active.startsWith("paath:") && !keep.has(ctx.active.slice(6))) ctx.active = "paath:" + paaths.current;
  ls.set("paaths-v1", paaths); saveCtx(); bus.emit("paaths");
}

/* ---------- contexts ---------- */
const CTX_KEY = "contexts-v2";

function validHead(h) {
  if (!h || typeof h !== "object") return null;
  if (h.mode === "ang") { const a = parseInt(h.item, 10); if (!(a >= 1 && a <= 1430)) return null; return { ...h, item: a, idx: Math.max(0, parseInt(h.idx, 10) || 0) }; }
  if (h.mode === "bani") { if (!baniById(h.item)) return null; return { ...h, idx: Math.max(0, parseInt(h.idx, 10) || 0) }; }
  return null;
}

function migrate() {
  /* build the v2 record from the old app's keys, once */
  const out = { active: "free", heads: {}, views: {} };
  const ps = ls.get("paaths-v1", null);
  (ps && ps.list || []).forEach(p => { const c = ls.get("ctx-" + p.id, null); const h = validHead(c && c.glf); if (h && h.mode === "ang") out.heads["paath:" + p.id] = h; });
  const mode = ls.raw("mode-v1");
  const focus = validHead(ls.get("focus-v1", null));
  if (mode === "paath" && ps && ps.current && focus && focus.mode === "ang") out.heads["paath:" + ps.current] = focus;
  const det = ls.get("detour-v1", null);
  if (det) {
    const fh = validHead(det.glf); if (fh && fh.mode === "ang") out.heads.free = fh;
    Object.entries(det.banis || {}).forEach(([id, slot]) => { const h = validHead(slot && slot.glf); if (h && h.mode === "bani" && h.item === id) out.heads["bani:" + id] = h; });
  }
  const recent = ls.get("recent-v1", null);
  if (recent && recent.world === "paath" && ps && ps.current) out.active = "paath:" + ps.current;
  else if (recent && recent.mode === "bani" && baniById(recent.id)) out.active = "bani:" + recent.id;
  else if (mode === "paath" && ps && ps.current) out.active = "paath:" + ps.current;
  else if (det && det.lastFree && det.lastFree.kind === "bani" && baniById(det.lastFree.id)) out.active = "bani:" + det.lastFree.id;
  rlog("info", "store.migrate", { active: out.active, heads: Object.keys(out.heads) });
  return out;
}

let ctx = ls.get(CTX_KEY, null);
if (!ctx || typeof ctx !== "object" || !ctx.heads) ctx = migrate();
ctx.views = ctx.views || {};
Object.keys(ctx.heads).forEach(k => { const h = validHead(ctx.heads[k]); if (h) ctx.heads[k] = h; else delete ctx.heads[k]; });
if (!validCtxId(ctx.active)) ctx.active = "free";
saveCtx();

export function validCtxId(id) {
  if (id === "free") return true;
  if (typeof id !== "string") return false;
  if (id.startsWith("bani:")) return !!baniById(id.slice(5));
  if (id.startsWith("paath:")) return !!paathById(id.slice(6));
  return false;
}
function saveCtx() { ls.set(CTX_KEY, ctx); }

export function activeCtx() { return ctx.active; }
export function setActiveCtx(id) {
  if (!validCtxId(id) || ctx.active === id) return;
  ctx.active = id;
  if (id.startsWith("paath:")) setCurrentPaath(id.slice(6));
  if (id === "free" || id.startsWith("bani:")) ctx.lastFree = id;
  if (id === "free" || id.startsWith("paath:")) ctx.lastAngCtx = id;
  saveCtx(); bus.emit("ctx", id);
}
export function ctxKind(id) { return id === "free" ? "free" : id.startsWith("bani:") ? "bani" : "paath"; }
export function ctxForBani(id) { return "bani:" + id; }
/* which context a line in an item belongs to, given the active one */
export function ctxForItem(key, active = ctx.active) {
  if (key.startsWith("b:")) return "bani:" + key.slice(2);
  return active.startsWith("paath:") ? active : (active === "free" ? "free" : (ctx.lastAngCtx && validCtxId(ctx.lastAngCtx) ? ctx.lastAngCtx : "free"));
}
export function rememberAngCtx(id) { if (id === "free" || id.startsWith("paath:")) { ctx.lastAngCtx = id; saveCtx(); } }
export function lastAngCtx() { return ctx.lastAngCtx && validCtxId(ctx.lastAngCtx) ? ctx.lastAngCtx : "free"; }
/* the free world = free Ang reading + every Bani; remember which was last */
export function rememberFreeCtx(id) { if (id === "free" || id.startsWith("bani:")) { ctx.lastFree = id; saveCtx(); } }
export function lastFreeCtx() { return ctx.lastFree && validCtxId(ctx.lastFree) ? ctx.lastFree : "free"; }

export function getHead(id = ctx.active) { return ctx.heads[id] || null; }
/* opts.remote: arrived by sync (no dirty echo) */
export function setHead(id, head, opts = {}) {
  const h = validHead(head);
  if (!h) return;
  if (id.startsWith("paath:") && h.mode !== "ang") return;          // a Paath is Ang-only
  if (id.startsWith("bani:") && (h.mode !== "bani" || h.item !== id.slice(5))) return;
  if (id === "free" && h.mode !== "ang") return;
  const prev = ctx.heads[id];
  const same = prev && prev.mode === h.mode && prev.item === h.item && prev.idx === h.idx;
  h.ts = same && !opts.remote ? (prev.ts || Date.now()) : (h.ts || Date.now());
  if (!h.pv && same && prev.pv) h.pv = prev.pv;
  ctx.heads[id] = h;
  saveCtx();
  if (!same) bus.emit("head", id, h, opts);
  if (!opts.remote && !same) bus.emit("dirty", id);
}
export function headKey(h) { return h ? (h.mode === "ang" ? "a:" + h.item : "b:" + h.item) : null; }
export function getView(id = ctx.active) { return ctx.views[id] || null; }
export function setView(id, v) { ctx.views[id] = v; saveCtx(); }
export function clearView(id) { delete ctx.views[id]; saveCtx(); }
export function allHeads() { return ctx.heads; }

/* per-account datasets: park / restore the whole local reading state */
const DATASET_KEYS = ["paaths-v1", CTX_KEY];
export function exportDataset() { return { paaths: JSON.parse(JSON.stringify(paaths)), ctx: JSON.parse(JSON.stringify(ctx)) }; }
export function importDataset(ds) {
  if (ds && ds.paaths && Array.isArray(ds.paaths.list) && ds.paaths.list.length) paaths = ds.paaths;
  else { paaths = seedPaaths(); paaths.current = paaths.list[0].id; }
  ctx = ds && ds.ctx && ds.ctx.heads ? ds.ctx : { active: "free", heads: {}, views: {} };
  ctx.views = ctx.views || {};
  if (!validCtxId(ctx.active)) ctx.active = "free";
  ls.set("paaths-v1", paaths); saveCtx();
  bus.emit("paaths"); bus.emit("dataset");
}
export { DATASET_KEYS };
