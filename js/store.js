/* Persistent state: settings, reading contexts, Sehaj Paath list.

   ONE model replaces the old tangle of last/focus/detour/recent/mode keys:

   A reading CONTEXT is one of
     "free"           — free (Default) Ang reading
     "bani:<id>"      — one Nitnem Bani (each keeps its own place)
     "paath:<id>"     — one Sehaj Paath journey (Ang-only)
     "fav:<id>"       — one favourites folder, read and played as one item
                        (§12: its own place; never touches any other)
   Each context owns
     head  — its last focus pankti (the glf shape, sync-compatible):
             { mode:"ang"|"bani"|"fav", item: ang|baniId|folderId, idx, start, t, ts, pv }
     view  — device-local: the pankti at the reading anchor + its offset,
             so a refresh while browsing returns to the same screen.
   Exactly one context is active. Nothing else holds position.

   §5.7 Durability: localStorage is only a fast mirror — Chromium commits it
   to disk lazily, so a browser killed from the app switcher loses the last
   minute of writes. Every change is also written to IndexedDB (committed per
   transaction); at boot the newer of the two (by revision) wins. */

import { ls, rlog, bus, latinNum, paNum } from "./util.js?v=t146";
import { FONT_SIZES, SPEEDS, SPEEDS_ADV, BANIS, baniById } from "./config.js?v=t146";
import { parseTextId, workById } from "./texts.js?v=t146";
import { MOVED, textOf, shiftOf, shiftOfRange } from "./moved.js?v=t146";

/* ---------- settings ---------- */
/* §1.7 the Gurbani text's fonts: [id, name]. The Ek Type faces beyond
   Mukta Mahee (already a standard choice) sit behind Advanced mode:
   Anek Gurmukhi in its five widths, and Baloo Paaji 2. */
export const GUR_FONTS = [["noto", "Noto"], ["santlipi", "Sant Lipi"], ["mukta", "Mukta"], ["riyasti", "Riyasti"], ["puratan", "Puratan"], ["utara", "Likhti"]];
export const GUR_FONTS_ADV = [["anek-condensed", "Anek Condensed"], ["anek-semicondensed", "Anek SemiCondensed"], ["anek", "Anek"], ["anek-semiexpanded", "Anek SemiExpanded"], ["anek-expanded", "Anek Expanded"], ["baloo1", "Baloo Paaji"], ["baloo", "Baloo Paaji 2"]];
export const GUR_FONTS_ALL = GUR_FONTS.concat(GUR_FONTS_ADV);
export const gurFonts = (adv = settings.advanced) => adv ? GUR_FONTS_ALL : GUR_FONTS;
/* the hand-written (Hastlikhat) fonts are drawn in the legacy ASCII encoding:
   the text is converted for them (js/ascii.js) */
export const GUR_ASCII = new Set(["riyasti", "puratan"]);
const raw = k => ls.raw(k);
const setRaw = (k, v) => { try { localStorage.setItem("gurbani-reader:" + k, String(v)); } catch {} };

function readSettings() {
  const fsRaw = raw("fontsize-v1");
  let fs = fsRaw == null ? (window.innerWidth >= 1280 ? 3 : 2) : parseInt(fsRaw, 10);
  if (!(fs >= 0 && fs < FONT_SIZES.length)) fs = 2;
  const adv = raw("advanced-v1") === "1";
  let speed = parseFloat(raw("speed-v1"));
  speed = snapSpeed(speed);
  const hl = raw("hlmode-v1");
  const ap = raw("appearance-v1");
  const ph = raw("parahead-v1");
  const fo = raw("falloff-v1");
  const gfRaw = raw("gurfont-v1") === "likhit" ? "utara" : raw("gurfont-v1");
  const normLayout = v => (v === "para" || v === "paragraph" || v === "paragraphs") ? "para" : v === "print" ? "print" : v === "lines" ? "lines" : null;
  return {
    fontIdx: fs,
    advanced: adv,
    speed,
    hlMode: hl === "sentence" || hl === "word" ? hl : "off",
    autoScroll: raw("autoscroll-v1") !== "0",
    vishraam: raw("vishraam-v1") !== "0",                     // §1.3 colours on unless turned off
    gurFont: (adv ? GUR_FONTS_ALL : GUR_FONTS).some(f => f[0] === gfRaw) ? gfRaw : "noto",   // §1.7, advanced faces only in Advanced mode
    appearance: ap === "day" || ap === "night" ? ap : "auto",
    nightLift: ["1", "2"].includes(raw("nightlift-v1")) ? +raw("nightlift-v1") : 0,   // §7.7 Night, Brighter, Brightest
    layoutWide: normLayout(raw("layout-wide-v1")) || "para",
    layoutNarrow: normLayout(raw("layout-narrow-v1")) || "lines",
    paraHead: ph === "own" ? "own" : "inline",
    falloff: fo === "partial" || fo === "full" ? fo : "none",      // §7.7 off unless chosen
    nitnemOpen: raw("nitnem-open") === "1",
    paathsOpen: raw("paaths-open") === "1",
    favsOpen: raw("favs-open") === "1",
    textsOpen: raw("texts-open") === "1",
    favCompact: raw("fav-compact") === "1",
    reviewSort: ["new", "ang", "own"].includes(raw("review-sort")) ? raw("review-sort") : "new",   // §12.11 newest first unless chosen
  };
}
const SETTING_KEYS = {
  fontIdx: ["fontsize-v1", v => v], advanced: ["advanced-v1", v => v ? "1" : "0"], speed: ["speed-v1", v => v],
  hlMode: ["hlmode-v1", v => v], autoScroll: ["autoscroll-v1", v => v ? "1" : "0"], vishraam: ["vishraam-v1", v => v ? "1" : "0"], gurFont: ["gurfont-v1", v => v], appearance: ["appearance-v1", v => v],
  layoutWide: ["layout-wide-v1", v => v], layoutNarrow: ["layout-narrow-v1", v => v], paraHead: ["parahead-v1", v => v],
  falloff: ["falloff-v1", v => v], nitnemOpen: ["nitnem-open", v => v ? "1" : "0"], paathsOpen: ["paaths-open", v => v ? "1" : "0"],
  favsOpen: ["favs-open", v => v ? "1" : "0"], textsOpen: ["texts-open", v => v ? "1" : "0"], favCompact: ["fav-compact", v => v ? "1" : "0"],
  reviewSort: ["review-sort", v => v], nightLift: ["nightlift-v1", v => String(v)],
};
export const settings = readSettings();
export function setSetting(name, value) {
  if (settings[name] === value) return;
  settings[name] = value;
  const k = SETTING_KEYS[name]; if (k) setRaw(k[0], k[1](value));
  bus.emit("setting", name, value);
}
export function speedLadder(adv = settings.advanced) { return adv ? SPEEDS_ADV : SPEEDS; }
/* §4.5 a saved speed is kept if any ladder has it (switching mode never
   changes the speed); one from an older build (2.25×) goes to the nearest
   step of either */
export function snapSpeed(v) {
  const L = [...new Set(SPEEDS.concat(SPEEDS_ADV))];
  if (!(v > 0)) return 1;
  return L.reduce((b, s) => Math.abs(s - v) < Math.abs(b - v) ? s : b, L[0]);
}
/* §4.5 the next speed on the current ladder: the first step above the
   current speed, wrapping to the bottom (the current speed may sit off the
   ladder after a mode switch) */
export function nextSpeed(cur = settings.speed) {
  const L = speedLadder();
  return L.find(s => s > cur + 1e-9) ?? L[0];
}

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
function savePaaths() { writePaaths(); bus.emit("paaths"); bus.emit("dirty", "paaths"); }
function writePaaths() { ls.set("paaths-v1", paaths); bump(); }
export function addPaath() {
  let n = paaths.list.length + 1, name;
  do { name = "ਸਹਜ ਪਾਠ " + paNum(n++); } while (paaths.list.some(p => p.name.toLowerCase() === name.toLowerCase()));
  const p = { id: "p" + Date.now().toString(36) + Math.random().toString(36).slice(2, 5), name };
  paaths.list.push(p); savePaaths(); return p;
}
/* returns an error message, or null when renamed */
export function renamePaath(id, name) {
  if (isReview(id)) return "Review keeps its name.";
  const nm = normalizeName(name);
  if (!nm) return "A name can't be empty.";
  if (nm.length > 40) return "Keep the name under 40 characters.";
  if (nm.toLowerCase() === "default") return "“Default” is the name of free reading.";
  if (paaths.list.some(p => p.id !== id && normalizeName(p.name).toLowerCase() === nm.toLowerCase())) return "Another Paath already has that name.";
  const p = paathById(id); if (!p) return "That Paath no longer exists.";
  p.name = nm; savePaaths(); return null;
}
export function setCurrentPaath(id) { if (paathById(id) && paaths.current !== id) { paaths.current = id; writePaaths(); bus.emit("paaths"); } }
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

/* ---------- favourites (§12) ----------
   { folders: [{ id, name, used, items: [entry] }] }
   entry = { id, parts: [{ key, from, to }], ts, pv }
     parts: line ranges in source items (an entry may cross an Ang edge);
     the array order is the reading and playing order (drag to reorder);
     ts: when saved (the folder preview shows the newest); pv: its preview;
     used: when the folder was last saved to (the save list shows the most
     used first). */
/* §12.9 the words marked in a Review entry, in line order: ws when it has
   several, else w (the only field older builds know, kept = ws[0]) */
export function entryWords(e) {
  const a = Array.isArray(e && e.ws) ? e.ws : e && e.w != null ? [e.w] : [];
  return [...new Set(a.filter(w => Number.isInteger(w) && w >= 0))].sort((x, y) => x - y);
}
function setWords(e, ws) {
  ws = [...new Set(ws)].sort((x, y) => x - y);
  delete e.w; delete e.ws;
  if (ws.length) { e.w = ws[0]; if (ws.length > 1) e.ws = ws; }
}
/* add (on) or take out one marked word of a folder entry */
export function markWord(folderId, entryId, w, on) {
  const f = favById(folderId); const e = f && f.items.find(x => x.id === entryId);
  if (!e || !Number.isInteger(w) || w < 0) return false;
  const ws = entryWords(e), has = ws.includes(w);
  if (has === !!on) return false;
  setWords(e, on ? ws.concat(w) : ws.filter(x => x !== w)); saveFavs(folderId); return true;
}
const cleanPart = p => p && typeof p.key === "string" && /^(a|b):/.test(p.key) ? { key: p.key, from: Math.max(0, p.from | 0), to: Math.max(p.from | 0, p.to | 0) } : null;
export function cleanFolder(f) {
  if (!f || !f.id) return null;
  const items = (Array.isArray(f.items) ? f.items : []).map(e => {
    const parts = (Array.isArray(e && e.parts) ? e.parts : []).map(cleanPart).filter(Boolean);
    if (!parts.length) return null;
    const c = { id: String(e.id || "e" + Math.random().toString(36).slice(2, 9)), parts, ts: +e.ts || 0, pv: e.pv ? String(e.pv) : "" };
    const ws = entryWords(e); if (ws.length) { c.w = ws[0]; if (ws.length > 1) c.ws = ws; }  // §12.9 the words marked
    for (const k of ["done", "hard", "n"]) if (+e[k] > 0) c[k] = +e[k];      // §12.13 kept for the app that sets them
    return c;
  }).filter(Boolean);
  return { id: String(f.id), name: String(f.name || "ਮਨਪਸੰਦ"), used: +f.used || 0, loop: f.loop !== false, items };
}
/* §12.9 Review: a built-in folder with a fixed id, fed by the reading
   gestures. It is a folder like any other (reads, plays, loops, downloads,
   folds, reorders, syncs with the list), except it can't be renamed or
   deleted and isn't offered in the save list. Always present. */
export const REVIEW = "review";
export const isReview = id => id === REVIEW;
function withReview(folders) {
  const r = folders.find(f => f.id === REVIEW);
  if (r) r.name = "Review";
  else folders.push({ id: REVIEW, name: "Review", used: 0, loop: true, items: [] });
  return folders;
}
function seedFavs() { return { folders: [{ id: "f" + Date.now().toString(36), name: "ਮਨਪਸੰਦ " + paNum(1), used: 0, loop: true, items: [] }] }; }
let favs = ls.get("favs-v1", null);
favs = favs && Array.isArray(favs.folders) ? { folders: favs.folders.map(cleanFolder).filter(Boolean) } : seedFavs();
withReview(favs.folders);
ls.set("favs-v1", favs);
const newId = p => p + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);

export function getFavs() { return favs; }
export function favById(id) { return favs.folders.find(f => f.id === id) || null; }
function saveFavs(id) { ls.set("favs-v1", favs); bump(); bus.emit("favs", id || null); bus.emit("dirty", "favs"); }
export function addFolder() {
  let n = favs.folders.length + 1, name;
  do { name = "ਮਨਪਸੰਦ " + paNum(n++); } while (favs.folders.some(f => f.name === name));
  const f = { id: newId("f"), name, used: Date.now(), loop: true, items: [] };
  favs.folders.push(f); saveFavs(f.id); return f;
}
/* §12.6 a folder loops by default; the choice is the folder's and syncs with it.
   Its own event: the folder's contents did not change, so nothing re-renders */
export function folderLoops(id) { const f = favById(id); return !f || f.loop !== false; }
export function setFolderLoop(id, on) {
  const f = favById(id); if (!f) return;
  f.loop = !!on; ls.set("favs-v1", favs); bump(); bus.emit("favs:loop", id); bus.emit("dirty", "favs");
}
/* returns an error message, or null when renamed */
export function renameFolder(id, name) {
  if (isReview(id)) return "Review keeps its name.";
  const nm = normalizeName(name);
  if (!nm) return "A name can't be empty.";
  if (nm.length > 40) return "Keep the name under 40 characters.";
  if (favs.folders.some(f => f.id !== id && normalizeName(f.name).toLowerCase() === nm.toLowerCase())) return "Another folder already has that name.";
  const f = favById(id); if (!f) return "That folder no longer exists.";
  f.name = nm; saveFavs(id); return null;
}
/* removes the folder and its place; returns what Undo needs */
export function removeFolder(id) {
  if (isReview(id)) return null;
  const i = favs.folders.findIndex(f => f.id === id); if (i < 0) return null;
  const [f] = favs.folders.splice(i, 1);
  const head = ctx.heads["fav:" + id];
  delete ctx.heads["fav:" + id]; delete ctx.views["fav:" + id];
  if (ctx.active === "fav:" + id) ctx.active = lastFreeCtx();
  saveCtx(); saveFavs(id);
  return { f, i, head };
}
export function restoreFolder(u) {
  if (!u || favById(u.f.id)) return;
  favs.folders.splice(Math.min(u.i, favs.folders.length), 0, u.f);
  if (u.head) ctx.heads["fav:" + u.f.id] = u.head;
  saveCtx(); saveFavs(u.f.id);
}
export function addFav(folderId, parts, pv, w) {
  const f = favById(folderId); if (!f) return null;
  const e = { id: newId("e"), parts: parts.map(cleanPart).filter(Boolean), ts: Date.now(), pv: pv || "" };
  if (Number.isInteger(w) && w >= 0) e.w = w;
  if (!e.parts.length) return null;
  f.items.push(e); f.used = Date.now(); saveFavs(folderId); return e;
}
/* §12.11 the order Review is read, played and downloaded in: newest first
   (the default), by position (the Angs in order, then the Banis, each by
   line), or the reader's own (the stored order, which drag changes). Any
   other folder is always its stored order. Pure apart from the setting. */
const BANI_ORDER = BANIS.map(b => b.id);
function entryPlace(e) {
  const p = e.parts[0], k = p ? p.key : "";
  if (k.startsWith("a:")) return [0, parseInt(k.slice(2), 10) || 0, p.from];
  const b = BANI_ORDER.indexOf(k.slice(2));
  return [1, b < 0 ? BANI_ORDER.length : b, p ? p.from : 0];
}
export function folderOrder(f, sort = settings.reviewSort) {
  if (!f || !isReview(f.id) || sort === "own") return f ? f.items : [];
  const at = f.items.map((e, i) => ({ e, i }));
  if (sort === "ang") at.sort((x, y) => { const a = entryPlace(x.e), b = entryPlace(y.e); return a[0] - b[0] || a[1] - b[1] || a[2] - b[2] || x.i - y.i; });
  else at.sort((x, y) => (y.e.ts || 0) - (x.e.ts || 0) || y.i - x.i);   // newest first; undated (older builds) by their stored order, latest first
  return at.map(x => x.e);
}
/* §12.12 Review's groups, by the order chosen: by day (Newest) or by source
   (By Ang: Sri Guru Granth Sahib Ji, then each Nitnem Bani); none in your own
   order. Each order keeps a group's entries together, so a group is a run. */
const DAY = 864e5, WEEKDAYS = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
export function reviewGroup(e, sort, now = Date.now()) {
  if (sort === "ang") {
    const k = e.parts[0] ? e.parts[0].key : "";
    if (k.startsWith("b:")) { const b = baniById(k.slice(2)); return { id: k, name: b ? b.pa : k.slice(2), sub: "Nitnem" + (b ? " · " + b.en : "") }; }
    return { id: "sggs", name: "ਸ੍ਰੀ ਗੁਰੂ ਗ੍ਰੰਥ ਸਾਹਿਬ ਜੀ", sub: "Sehaj Paath" };
  }
  if (sort !== "new") return null;
  if (!e.ts) return { id: "old", name: "Earlier", sub: "" };
  const d = new Date(e.ts), today = new Date(now); today.setHours(0, 0, 0, 0);
  const day = new Date(d); day.setHours(0, 0, 0, 0);
  const ago = Math.round((today - day) / DAY);
  const id = "d" + day.getFullYear() + "-" + day.getMonth() + "-" + day.getDate();
  if (ago <= 0) return { id, name: "Today", sub: "" };
  if (ago === 1) return { id, name: "Yesterday", sub: "" };
  const date = day.getDate() + " " + MONTHS[day.getMonth()] + (day.getFullYear() !== today.getFullYear() ? " " + day.getFullYear() : "");
  if (ago < 7) return { id, name: WEEKDAYS[day.getDay()], sub: date };
  return { id, name: date, sub: "" };
}
/* §12.13 (from t142) what another app of the same account notes on saved entries: done, since when it is learned; hard, since when it was called so; n, how often it was asked
   for again. 0 takes it off. Several at once are one change. Nothing here reads them: this app's lists are as without them */
export function noteFavs(folderId, notes) {
  const f = favById(folderId); if (!f) return false; let any = false;
  for (const [id, o] of notes) { const e = f.items.find(x => x.id === id); if (e) for (const k of ["done", "hard", "n"]) if (k in o && (e[k] || 0) !== (+o[k] || 0)) { any = true; if (+o[k] > 0) e[k] = +o[k]; else delete e[k]; } }
  if (any) saveFavs(folderId); return any;
}
/* the Review entry that is exactly this one pankti, if any */
export function reviewEntryOf(key, idx) {
  const f = favById(REVIEW);
  return f ? f.items.find(e => e.parts.length === 1 && e.parts[0].key === key && e.parts[0].from === idx && e.parts[0].to === idx) || null : null;
}
export function removeFav(folderId, entryId) {
  const f = favById(folderId); if (!f) return null;
  const i = f.items.findIndex(e => e.id === entryId); if (i < 0) return null;
  const [e] = f.items.splice(i, 1); saveFavs(folderId); return { e, i };
}
export function restoreFav(folderId, u) {
  const f = favById(folderId); if (!f || !u || f.items.some(e => e.id === u.e.id)) return;
  f.items.splice(Math.min(u.i, f.items.length), 0, u.e); saveFavs(folderId);
}
export function moveFav(folderId, from, to) {
  const f = favById(folderId); if (!f || from === to || !f.items[from]) return;
  const [e] = f.items.splice(from, 1); f.items.splice(Math.max(0, Math.min(to, f.items.length)), 0, e); saveFavs(folderId);
}
/* applied from sync: the whole folder list, last writer wins (like the Paath list) */
export function applyFavs(rec) {
  if (!rec || !Array.isArray(rec.folders)) return;
  const clean = withReview(rec.folders.map(cleanFolder).filter(Boolean));
  const keep = new Set(clean.map(f => f.id));
  favs.folders.forEach(f => { if (!keep.has(f.id)) { delete ctx.heads["fav:" + f.id]; delete ctx.views["fav:" + f.id]; } });
  favs = { folders: clean };
  if (ctx.active.startsWith("fav:") && !keep.has(ctx.active.slice(4))) ctx.active = lastFreeCtx();
  ls.set("favs-v1", favs); saveCtx(); bus.emit("favs", null);
  settleMoved();                                                    // §5.9 a device on an older build may have saved it
}
/* §5.9 places saved before a Bani was given its missing verses go back on their
   pankti: the Bani's own place (and screen), and every saved range in a folder.
   Once done on this device it is not looked at again on opening (nothing is
   fetched), only when folders arrive by sync. */
const MOVED_KEY = "moved-v1";
export async function settleMoved(opening) {
  const done = ls.get(MOVED_KEY, null) || {};
  for (const [key, m] of Object.entries(MOVED)) {
    if (opening && done[key] === m.by) continue;
    const id = ctxForItem(key), parts = () => favs.folders.flatMap(f => f.items.filter(e => e.parts.some(p => p.key === key)));
    if (!ctx.heads[id] && !parts().length) { done[key] = m.by; continue; }
    let lines; try { lines = await textOf(key); } catch { continue; }          // no connection: the next opening does it
    if (lines.length !== m.was + m.by) continue;                                // the browser still has the Bani as it was
    let moved = 0;
    const h = ctx.heads[id], d = h ? shiftOf(lines, m.by, h.idx, h.pv, h.start) : 0;
    if (d) { h.idx += d; h.start = lines[h.idx].start; moved++; const v = ctx.views[id]; if (v && v.key === key) v.idx += d; }
    let fav = 0;
    parts().forEach(e => {
      const p0 = e.parts.find(p => p.key === key), by = shiftOfRange(lines, m.by, p0.from, p0.to, e.pv);
      if (by) { e.parts.forEach(p => { if (p.key === key) { p.from += by; p.to += by; } }); fav++; }
    });
    if (d) saveCtx();
    if (fav) saveFavs();
    done[key] = m.by;
    if (moved + fav) rlog("info", "store.moved", { key, by: m.by, place: moved, saved: fav });
  }
  ls.set(MOVED_KEY, done);
}

/* ---------- contexts ---------- */
const CTX_KEY = "contexts-v2";

function validHead(h) {
  if (!h || typeof h !== "object") return null;
  if (h.mode === "ang") { const a = parseInt(h.item, 10); if (!(a >= 1 && a <= 1430)) return null; return { ...h, item: a, idx: Math.max(0, parseInt(h.idx, 10) || 0) }; }
  if (h.mode === "bani") { if (!baniById(h.item)) return null; return { ...h, idx: Math.max(0, parseInt(h.idx, 10) || 0) }; }
  if (h.mode === "fav") { if (!favById(String(h.item))) return null; return { ...h, item: String(h.item), idx: Math.max(0, parseInt(h.idx, 10) || 0) }; }
  if (h.mode === "text") { if (!parseTextId(h.item)) return null; return { ...h, item: String(h.item), idx: Math.max(0, parseInt(h.idx, 10) || 0) }; }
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
ls.set(CTX_KEY, ctx);

export function validCtxId(id) {
  if (id === "free") return true;
  if (typeof id !== "string") return false;
  if (id.startsWith("bani:")) return !!baniById(id.slice(5));
  if (id.startsWith("paath:")) return !!paathById(id.slice(6));
  if (id.startsWith("fav:")) return !!favById(id.slice(4));
  if (id.startsWith("text:")) return !!workById(id.slice(5));
  return false;
}
function saveCtx() { ls.set(CTX_KEY, ctx); bump(); }

export function activeCtx() { return ctx.active; }
export function setActiveCtx(id) {
  if (!validCtxId(id) || ctx.active === id) return;
  ctx.active = id;
  if (id.startsWith("paath:")) setCurrentPaath(id.slice(6));
  if (id === "free" || id.startsWith("bani:") || id.startsWith("text:")) ctx.lastFree = id;
  if (id === "free" || id.startsWith("paath:")) ctx.lastAngCtx = id;
  saveCtx(); bus.emit("ctx", id);
}
export function ctxKind(id) { return id === "free" ? "free" : id.startsWith("bani:") ? "bani" : id.startsWith("fav:") ? "fav" : id.startsWith("text:") ? "text" : "paath"; }
/* which context a line in an item belongs to, given the active one */
export function ctxForItem(key, active = ctx.active) {
  if (key.startsWith("b:")) return "bani:" + key.slice(2);
  if (key.startsWith("f:")) return "fav:" + key.slice(2);
  if (key.startsWith("t:")) return "text:" + key.slice(2).split(":")[0];
  return active.startsWith("paath:") ? active : (active === "free" ? "free" : (ctx.lastAngCtx && validCtxId(ctx.lastAngCtx) ? ctx.lastAngCtx : "free"));
}
export function lastFreeCtx() { return ctx.lastFree && validCtxId(ctx.lastFree) ? ctx.lastFree : "free"; }
export function lastAngCtx() { return ctx.lastAngCtx && validCtxId(ctx.lastAngCtx) ? ctx.lastAngCtx : "free"; }

export function getHead(id = ctx.active) { return ctx.heads[id] || null; }
/* opts.remote: arrived by sync (no dirty echo) */
export function setHead(id, head, opts = {}) {
  const h = validHead(head);
  if (!h) return;
  if (id.startsWith("paath:") && h.mode !== "ang") return;          // a Paath is Ang-only
  if (id.startsWith("bani:") && (h.mode !== "bani" || h.item !== id.slice(5))) return;
  if (id === "free" && h.mode !== "ang") return;
  if (id.startsWith("fav:") !== (h.mode === "fav") || (h.mode === "fav" && h.item !== id.slice(4))) return;
  if (id.startsWith("text:") !== (h.mode === "text") || (h.mode === "text" && h.item.split(":")[0] !== id.slice(5))) return;
  const prev = ctx.heads[id];
  const same = prev && prev.mode === h.mode && prev.item === h.item && prev.idx === h.idx;
  h.ts = same && !opts.remote ? (prev.ts || Date.now()) : (h.ts || Date.now());
  if (!h.pv && same && prev.pv) h.pv = prev.pv;
  // §8.4 when this device received the place by sync (this device's clock only):
  // a screen remembered before then is older than the place and does not win over it
  if (opts.remote) h.rat = Date.now(); else if (same && prev.rat) h.rat = prev.rat; else delete h.rat;
  ctx.heads[id] = h;
  saveCtx();
  if (!same) bus.emit("head", id, h, opts);
  if (!opts.remote && !same) bus.emit("dirty", id, opts);
}
export function headKey(h) { return h ? (h.mode === "ang" ? "a:" + h.item : h.mode === "fav" ? "f:" + h.item : h.mode === "text" ? "t:" + h.item : "b:" + h.item) : null; }
export function getView(id = ctx.active) { return ctx.views[id] || null; }
export function setView(id, v) { ctx.views[id] = { ...v, at: Date.now() }; saveCtx(); }
export function clearView(id) { delete ctx.views[id]; saveCtx(); }


/* ---------- durability (§5.7) ---------- */
let rev = parseInt(ls.raw("rev"), 10) || 0;
let idbP = null, idbT = 0;
function idb() {
  if (idbP) return idbP;
  idbP = new Promise(res => {
    try {
      const r = indexedDB.open("gurbani-reader", 1);
      r.onupgradeneeded = () => r.result.createObjectStore("kv");
      r.onsuccess = () => res(r.result);
      r.onerror = r.onblocked = () => res(null);
    } catch { res(null); }
  });
  return idbP;
}
function bump() {
  rev++;
  try { localStorage.setItem("gurbani-reader:rev", String(rev)); } catch {}
  if (!idbT) idbT = setTimeout(flushPlace, 120);
}
/* write the whole place record now (also on hide: the page may never come back) */
export function flushPlace() {
  clearTimeout(idbT); idbT = 0;
  const rec = { rev, ctx, paaths, favs };
  return idb().then(db => db && new Promise(res => {
    try { const tx = db.transaction("kv", "readwrite"); tx.objectStore("kv").put(JSON.parse(JSON.stringify(rec)), "place"); tx.oncomplete = tx.onerror = tx.onabort = () => res(); }
    catch { res(); }
  }));
}
/* boot: adopt the IndexedDB record when it is newer than the mirror */
export const ready = idb().then(db => db && new Promise(res => {
  try {
    const g = db.transaction("kv").objectStore("kv").get("place");
    g.onsuccess = () => res(g.result || null); g.onerror = () => res(null);
  } catch { res(null); }
})).then(rec => {
  if (!rec || !(rec.rev > rev) || !rec.ctx || !rec.ctx.heads || !rec.paaths || !Array.isArray(rec.paaths.list) || !rec.paaths.list.length) { if (!rec) flushPlace(); return; }
  paaths = rec.paaths;
  if (rec.favs && Array.isArray(rec.favs.folders)) { favs = { folders: rec.favs.folders.map(cleanFolder).filter(Boolean) }; ls.set("favs-v1", favs); }
  ctx = rec.ctx; ctx.views = ctx.views || {};
  Object.keys(ctx.heads).forEach(k => { const h = validHead(ctx.heads[k]); if (h) ctx.heads[k] = h; else delete ctx.heads[k]; });
  if (!paathById(paaths.current)) paaths.current = paaths.list[0].id;
  if (!validCtxId(ctx.active)) ctx.active = "free";
  rev = rec.rev;
  ls.set("paaths-v1", paaths); ls.set(CTX_KEY, ctx);
  try { localStorage.setItem("gurbani-reader:rev", String(rev)); } catch {}
  rlog("info", "store.recovered", { rev, active: ctx.active });
}).catch(() => {}).then(() => Promise.race([settleMoved(true).catch(() => {}), new Promise(r => setTimeout(r, 4000))]));   // §5.9, never holding the app up
document.addEventListener("visibilitychange", () => { if (document.visibilityState === "hidden") flushPlace(); });
window.addEventListener("pagehide", () => flushPlace());
