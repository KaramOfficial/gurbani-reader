/* The engine: contexts, the head, playback, landing, Recenter, jump history.

   Laws (each one replaces a class of old bugs):
   1. The current pankti is DERIVED from the audio clock + timestamps.
   2. A context's head moves only by: playback, Follow me, a seek, a
      double-tap, a deliberate navigation landing, assign-to-Paath,
      undo/redo, sync, or reading by hand (no audio playing, Follow me off):
      once the page comes to rest, the line being read becomes the head
      (§5.2). Scrolling while audio plays or Follow me listens never moves it.
   3. Every landing goes through land(): one function, one placement rule,
      a cancellable verify pass, and a landing token so stale async work
      (a slow fetch, a late verify) can never move the page afterwards.
   4. The reader's hand always wins: any gesture cancels pending
      placements and holds auto-scroll; once the page is still, a glance
      (spoken line still on screen) glides back, a real departure waits
      for Recenter (§6.3). */

import { player } from "./audio.js?v=t150";
import { getItem, peekItem, lineAt, wordAt, nextLitWord, emptyMark, nextKey, prevKey, parseKey, angKey, baniKey, forgetItem } from "./data.js?v=t150";
import { stream, nextIn, open as openStream, ensureItem, hasItem, lineEl, wordEl, lineTop, lineAtY, sectionAtY, maintain, setAnchorFn, vh, scrollToY, replaceItem } from "./stream.js?v=t150";
import { zone, placeLine, lineInZone, lineDirection, follow, anchorWord, trackerReset, stopGlide, isGliding } from "./camera.js?v=t150";
import {
  settings, activeCtx, setActiveCtx, getHead, setHead, headKey, ctxForItem, lastAngCtx,
  getView, setView, clearView, validCtxId, paathById, favById, addFav,
  folderLoops, REVIEW, reviewEntryOf, entryWords, markWord,
} from "./store.js?v=t150";
import { bus, rlog, cleanText, previewText } from "./util.js?v=t150";
import { baniById, BANI_CHAIN } from "./config.js?v=t150";
import { noteCtxSwitch, setCtxBack } from "./nav.js?v=t150";

export const app = {
  manualHold: false,
  landing: 0,          // landing token
  landingUntil: 0,     // saves stand down until this time
  markLine: null,      // { key, idx } held "this was the one" mark
  hist: {},            // ctx -> { undo: [], redo: [] }
  preview: null,       // { end, rate }
  lastTapLine: null,
};

setAnchorFn(() => zone().top + 2);

/* ---------- small derived facts ---------- */
/* §12.6 the player asks whether what it plays loops: a folder, by its own choice */
player.loopFn = key => key.startsWith("f:") && folderLoops(key.slice(2));
/* §5.2 reading by hand: no audio playing (a preview plays too) and Follow me off */
export function handReading() { return player.paused && !document.body.classList.contains("fm-on"); }
export function following() { return !player.paused && settings.autoScroll && !app.manualHold && !!player.key && ctxForItem(player.key) === activeCtx(); }
export function headRef(ctx = activeCtx()) { const h = getHead(ctx); return h ? { key: headKey(h), idx: h.idx } : null; }
function headFromLine(key, idx, item, t) {
  const k = parseKey(key); const l = item && item.lines[idx];
  return { mode: k.kind, item: k.id, idx, start: l ? l.start : null, t: t != null ? t : (l ? l.start : 0), ts: Date.now(), pv: l ? previewText(l.text) : null };
}
const textCtx = key => "text:" + key.slice(2).split(":")[0];
export function ctxOfKey(key) {
  if (key.startsWith("b:")) return "bani:" + key.slice(2);
  if (key.startsWith("f:")) return "fav:" + key.slice(2);
  if (key.startsWith("t:")) return textCtx(key);
  const a = activeCtx();
  return (a === "free" || a.startsWith("paath:")) ? a : lastAngCtx();
}
export function defaultHead(ctx) {
  if (ctx.startsWith("bani:")) return { mode: "bani", item: ctx.slice(5), idx: 0 };
  if (ctx.startsWith("fav:")) return { mode: "fav", item: ctx.slice(4), idx: 0 };
  if (ctx.startsWith("text:")) return { mode: "text", item: ctx.slice(5) + ":1", idx: 0 };
  return { mode: "ang", item: 1, idx: 0 };
}

/* ---------- marks & flashes ---------- */
export function clearMark() {
  if (!app.markLine) return;
  const el = lineEl(app.markLine.key, app.markLine.idx);
  if (el) el.classList.remove("mark");
  app.markLine = null;
}
export function setMark(key, idx) {
  clearMark();
  app.markLine = { key, idx };
  const el = lineEl(key, idx); if (el) el.classList.add("mark");
}
bus.on("stream:mounted", key => { if (app.markLine && app.markLine.key === key) { const el = lineEl(key, app.markLine.idx); if (el) el.classList.add("mark"); } paintHighlight(true); });

/* ---------- landing ---------- */
/* opts: { mark, smooth, offset (px below section top), park } */
export async function land(key, idx, opts = {}) {
  const token = ++app.landing;
  app.landingUntil = Date.now() + 1500;
  app.manualHold = false;
  stopGlide();
  const z0 = zone();
  const off = opts.offset || 0;
  const place = smooth => {
    const el = lineEl(key, idx); if (!el) return false;
    const target = window.scrollY + lineTop(el) - zone().top - off;
    if (smooth) placeLine(key, idx, { smooth: true }); else scrollToY(target);
    return true;
  };
  let item;
  try {
    if (hasItem(key) && lineEl(key, idx)) { item = peekItem(key) || await getItem(key); if (token !== app.landing) return false; place(!!opts.smooth); }
    else {
      showStatus("loading");
      item = await openStream(key);
      if (token !== app.landing) return false;
      if (!item) return false;
      showStatus(null);
      idx = Math.max(0, Math.min(idx, item.lines.length - 1));
      place(false);
    }
  } catch (e) {
    if (token === app.landing) showStatus("error", () => land(key, idx, opts));
    rlog("error", "land.fail", { key, err: String(e && e.message || e) });
    return false;
  }
  if (opts.mark !== false) setMark(key, idx);
  bus.emit("landed", key, idx);
  // verify passes: layout can shift (webfonts, prepends) — re-place only on measured drift
  const verify = () => {
    if (token !== app.landing || app.manualHold || following()) return;
    const el = lineEl(key, idx); if (!el) return;
    const drift = lineTop(el) - (zone().top + off);
    if (Math.abs(drift) > 2) scrollToY(window.scrollY + drift);
  };
  [120, 450, 1200].forEach(ms => setTimeout(verify, ms));
  if (document.fonts && document.fonts.ready) document.fonts.ready.then(() => setTimeout(verify, 30));
  requestAnimationFrame(maintain);
  if (opts.park !== false) parkAudio(key, idx, item);
  return true;
}
/* any hand gesture: the reader owns the page now */
export function cancelLanding() { app.landing++; app.landingUntil = 0; }

/* the audio waits at the head when paused, so Play starts exactly there */
function parkAudio(key, idx, item) {
  if (!player.paused) return;
  const h = getHead();
  if (!h || headKey(h) !== key || h.idx !== idx) return;
  if (!item) return;
  const l = item.lines[idx]; if (!l) return;
  const nextStart = item.lines[idx + 1] ? item.lines[idx + 1].start : Infinity;
  const t = (h.t != null && h.t >= l.start && h.t < nextStart) ? h.t : l.start;
  if (player.key !== key) player.park(key, item.segs, t);
  else if (!(player.currentTime >= l.start && player.currentTime < nextStart)) player.seek(t);
}

/* stream status line (loading / failed with retry) */
function showStatus(kind, retry) {
  const el = document.getElementById("streamStatus");
  if (!kind) { el.hidden = true; el.innerHTML = ""; return; }
  el.hidden = false;
  if (kind === "loading") { if (!stream.sections.length) el.textContent = "Loading…"; else el.hidden = true; return; }
  el.innerHTML = "Couldn't load this page — check your connection.<br>";
  const b = document.createElement("button"); b.className = "btn"; b.textContent = "Try again";
  b.onclick = () => { showStatus(null); retry && retry(); };
  el.appendChild(b);
}

/* ---------- entering a context ---------- */
/* opts: { target: {key, idx}, noView } */
export async function enterCtx(ctx, opts = {}) {
  if (!validCtxId(ctx)) ctx = "free";
  const prev = activeCtx();
  if (prev !== ctx && !player.paused) player.pause();
  if (prev !== ctx) { saveViewNow(); noteCtxSwitch(prev, ctx); setActiveCtx(ctx); }   // §7.13 the way back
  let h = getHead(ctx);
  if (opts.target) {
    const it = await getItem(opts.target.key).catch(() => null);
    setHead(ctx, headFromLine(opts.target.key, opts.target.idx, it));
    h = getHead(ctx);
  }
  if (!h) {
    const d = defaultHead(ctx), dk = headKey(d);
    const it = await getItem(dk).catch(() => null);
    setHead(ctx, { ...(it ? headFromLine(dk, 0, it) : d), ts: 1 }); h = getHead(ctx);   // §8.3 not read yet: any real place is later
  }
  const v = !opts.target && !opts.noView ? getView(ctx) : null;
  const vk = v && v.key;
  // §8.4 a screen remembered before a newer place arrived by sync never wins over it
  const viewOk = vk && !(h.rat && !(v.at > h.rat)) && (ctx.startsWith("bani:") ? vk === "b:" + ctx.slice(5) || BANI_CHAIN.includes(vk.slice(2)) && BANI_CHAIN.includes(ctx.slice(5))
    : ctx.startsWith("fav:") ? vk === "f:" + ctx.slice(4) : ctx.startsWith("text:") ? vk.startsWith("t:") && textCtx(vk) === ctx : vk.startsWith("a:"));
  rlog("info", "ctx.enter", { ctx, head: headKey(h) + "/" + h.idx, view: viewOk ? vk + "/" + v.idx : null });
  bus.emit("ctx:entered", ctx);
  if (viewOk) {
    await land(vk, v.idx, { offset: v.off || 0, mark: false, park: false });
    parkHead();
  } else {
    await land(headKey(h), h.idx, { mark: true });
  }
  evaluate();
}
async function parkHead() {
  const h = getHead(); if (!h || !player.paused) return;
  const key = headKey(h);
  const item = await getItem(key).catch(() => null);
  if (item) parkAudio(key, h.idx, item);
}

/* ---------- deliberate navigation (steppers, switcher, chevrons) ---------- */
export async function gotoItem(key) {
  const ctx = ctxOfKey(key);
  if (ctx !== activeCtx()) {
    if (!player.paused) player.pause();
    saveViewNow(); noteCtxSwitch(activeCtx(), ctx); setActiveCtx(ctx);
  }
  const h = getHead(ctx);
  if (h && headKey(h) === key) { await land(key, h.idx, { mark: true }); bus.emit("arrive", key); evaluate(); return; }
  const wasPlaying = !player.paused;
  const item = await getItem(key).catch(() => null);
  if (!item) { showStatus("error", () => gotoItem(key)); return; }
  noteJump({ key, idx: 0 });
  setHead(ctx, headFromLine(key, 0, item));
  clearView(ctx);
  await land(key, 0, { mark: true, park: !wasPlaying });
  if (wasPlaying) startAt(key, item, item.lines[0] ? item.lines[0].start : 0);
  bus.emit("arrive", key);
  evaluate();
}
/* §7.13 Back re-enters the context left, at the screen it was left on */
setCtxBack(ctx => enterCtx(ctx), validCtxId);
export function openBani(id) {
  const b = baniById(id); if (!b) return;
  return enterCtx("bani:" + id);
}
/* §2.5 a text-only work: at its own place, or at a unit and line (its contents) */
export function openText(work, n, idx = 0) {
  const ctx = "text:" + work; if (!validCtxId(ctx)) return;
  if (n == null) return enterCtx(ctx);
  const key = "t:" + work + ":" + n;
  if (!player.paused) player.pause();
  noteJump({ key, idx }, ctx);
  return enterCtx(ctx, { target: { key, idx } });
}
const NO_AUDIO = "There's no recording of this text yet, so it's here to read.";
/* §12 a favourites folder opens on its own, at its own place */
export function openFav(id) { if (!favById(id)) return; return enterCtx("fav:" + id); }
/* §12.10 a folder opened at one of its entries (from the folder peek) */
export async function openFavAt(id, eid) {
  if (!favById(id)) return;
  const key = "f:" + id, it = await getItem(key).catch(() => null);
  const idx = it ? it.lines.findIndex(l => l.eid === eid) : -1;
  if (idx < 0) return openFav(id);
  if (!player.paused) player.pause();
  noteJump({ key, idx }, "fav:" + id);
  await enterCtx("fav:" + id, { target: { key, idx } });
}

/* a targeted arrival (search result / deep link): free world, that exact pankti.
   §14.6 from History, an Ang opens inside the Sehaj Paath it was read in (in): when that
   Paath still exists, the pankti becomes its place, as a jump Undo can walk back */
export async function openTarget(key, idx, inCtx) {
  const paath = key.startsWith("a:") && inCtx && inCtx.startsWith("paath:") && paathById(inCtx.slice(6)) ? inCtx : null;
  const ctx = key.startsWith("b:") ? "bani:" + key.slice(2) : key.startsWith("t:") ? textCtx(key) : paath || "free";
  if (!player.paused) player.pause();
  noteJump({ key, idx }, ctx);
  await enterCtx(ctx, { target: { key, idx } });
}

/* §13.6 Follow me heard the reader somewhere off the screen: arrive there
   inside the reading it was started in. An Ang stays in the Sehaj Paath (or
   Default) being read; from a Bani, folder or text, an Ang is Default, never
   a Paath, whose place a misheard line must not move. */
/* §8.3 the place another device had, offered after a sync kept this one's:
   arrive there inside that reading, as a jump Undo can walk back */
export async function arriveIn(ctx, key, idx) {
  if (!validCtxId(ctx)) return;
  if (!player.paused) player.pause();
  noteJump({ key, idx }, ctx);
  await enterCtx(ctx, { target: { key, idx } });
}
export async function fmArrive(key, idx) {
  const a = activeCtx();
  const ctx = key.startsWith("b:") ? "bani:" + key.slice(2) : key.startsWith("t:") ? textCtx(key)
    : (a === "free" || a.startsWith("paath:")) ? a : "free";
  if (!player.paused) player.pause();
  noteJump({ key, idx }, ctx);
  await enterCtx(ctx, { target: { key, idx } });
}

/* ---------- playback ---------- */
function startAt(key, item, t) {
  app.manualHold = false;
  if (player.key !== key) player.load(key, item.segs, t, true);
  else { player.seek(t); player.play(); }
}
export async function togglePlay() {
  if (!player.paused) { player.pause(); return; }
  await playFromHead();
}
export async function playFromHead() {
  takeReadingNow();                                               // §5.2 Play starts where the reader is reading
  const h = getHead() || (setHead(activeCtx(), defaultHead(activeCtx())), getHead());
  const key = headKey(h);
  const item = await getItem(key).catch(() => null);
  if (!item) { bus.emit("toast", "Couldn't load this page — check your connection, then tap play."); return; }
  if (item.kind === "text") { bus.emit("toast", NO_AUDIO); return; }
  if (!item.lines.length || !item.segs.length) { bus.emit("toast", "This folder is empty — save a pankti to it first."); return; }
  const l = item.lines[Math.min(h.idx, item.lines.length - 1)];
  const nextStart = item.lines[h.idx + 1] ? item.lines[h.idx + 1].start : Infinity;
  let t = l ? l.start : 0;
  if (player.key === key && player.currentTime >= (l ? l.start : 0) && player.currentTime < nextStart) t = player.currentTime;
  else if (h.t != null && l && h.t >= l.start && h.t < nextStart) t = h.t;
  clearMark();
  trackerReset();
  if (!lineEl(key, h.idx)) await land(key, h.idx, { mark: false, park: false });
  app.manualHold = false;
  rlog("info", "play", { key, idx: h.idx, t: Math.round(t * 100) / 100 });
  startAt(key, item, t);
}

/* double-tap: play from this word */
export async function playFrom(key, idx, wi = 0, { preview = false } = {}) {
  const item = peekItem(key) || await getItem(key).catch(() => null);
  if (!item || !item.lines[idx]) return;
  const ctx = ctxOfKey(key);
  if (ctx !== activeCtx()) { saveViewNow(); setActiveCtx(ctx); }
  noteJump({ key, idx });
  const line = item.lines[idx];
  const w = line.words[wi] || line.words[0];
  const t = w ? w.start : line.start;
  setHead(ctx, headFromLine(key, idx, item, t));
  if (item.kind === "text") { setMark(key, idx); bus.emit("toast", NO_AUDIO); return; }   // §2.5 the place moves; nothing plays
  clearMark(); clearView(ctx);
  cancelLanding();
  app.manualHold = false;
  trackerReset();
  tapped = { key, idx, wi, t };                                   // after the reset, which drops an earlier one
  const t0 = preview ? leadIn(item, idx, wi, t) : t;
  rlog("info", "play.from", { key, idx, wi, lead: Math.round((t - t0) * 100) / 100 });
  if (preview) { startPreview(item, idx, wi, t0); if (app.preview) { app.preview.at = t; app.preview.idx = idx; } }   // set before the seek: its first time update is already the lead-in
  startAt(key, item, t0);
}
/* §4.6 a preview starts two words before the tapped one; if that is less
   than 2 s early, one more word back, and so on until it is (titles too) */
const LEAD_WORDS = 2, LEAD_S = 2;
function leadIn(item, idx, wi, t) {
  let i = idx, j = wi, n = 0, at = t;
  while (n < LEAD_WORDS || t - at < LEAD_S) {
    while (--j < 0) { if (--i < 0) return at; j = item.lines[i].words.length; }
    const w = item.lines[i].words[j];
    if (w) { at = w.start; n++; }
  }
  return at;
}

/* triple-tap: hear this word and the next few one notch clearer */
function startPreview(item, idx, wi, from) {
  const flat = [];
  for (let i = idx; i < item.lines.length && flat.length < 5; i++) {
    const W = item.lines[i].words;
    for (let j = i === idx ? wi : 0; j < W.length && flat.length < 5; j++) flat.push(W[j]);
  }
  if (!flat.length) return;
  const cur = settings.speed;
  const rate = cur > 1 ? 1 : cur > 0.75 ? 0.75 : 0.5;
  app.preview = { end: flat[flat.length - 1].end, rate, key: item.key, start: Math.min(flat[0].start, from != null ? from : Infinity) };
  player.setOverride(rate);
  bus.emit("preview", rate === 1 ? "Normal speed preview · 1×" : (rate === 0.75 ? "Slow preview · 0.75×" : "Slow preview · 0.5×"));
}
export function endPreview() {
  if (!app.preview) return;
  app.preview = null;
  player.setOverride(null);
  bus.emit("preview", null);
}

export function seekTo(t, { jump = true } = {}) {
  const h = getHead();
  const key = player.key || (h && headKey(h));
  if (!key) return;
  const item = peekItem(key);
  if (jump && item) noteJump({ key, idx: lineAt(item, t) });
  if (app.preview && (t < app.preview.start - 0.1 || t > app.preview.end)) endPreview();
  if (!player.key && item) { player.park(key, item.segs, t); return; }
  player.seek(t);
  trackerReset();
}
export function nudge(dt) {
  if (!player.key) return;
  player.seek(player.currentTime + dt);
}

/* shabad skip: previous restarts the current section when into it */
export function skipSection(dir) {
  const h = getHead(); if (!h) return;
  const key = headKey(h); const item = peekItem(key); if (!item) return;
  const ss = item.sectionStarts;
  let target = null;
  if (dir > 0) target = ss.find(i => i > h.idx);
  else {
    const curStart = [...ss].reverse().find(i => i <= h.idx);
    const intoIt = curStart != null && (h.idx > curStart || (player.key === key && player.currentTime - item.lines[curStart].start > 2));
    target = intoIt ? curStart : [...ss].reverse().find(i => i < h.idx);
  }
  if (target == null) return;
  const playing = !player.paused;
  noteJump({ key, idx: target });
  setHead(activeCtx(), headFromLine(key, target, item));
  const t = item.lines[target].start;
  if (playing) { trackerReset(); player.key === key ? player.seek(t) : player.load(key, item.segs, t, true); }
  else { land(key, target, { mark: true, smooth: true }); }
}

/* ---------- audio events ---------- */
/* §9.2: the heavy work runs only when the spoken word changes */
let gate = { key: null, from: 0, to: -1 };
let onsetPending = true, prefetched = { item: null, seg: -1 };
// a fresh load is placed without a glide (G0); audio that ran on by itself glides on (G1)
bus.on("audio:loaded", (k, runOn) => { onsetPending = !runOn; gate.to = -1; });
/* §6.2 the word playback was asked to start from. The sound starts a frame or
   two before it (§4.1), often still inside the pankti before: until the word
   itself is reached neither the head nor the camera moves; then the camera
   takes the word's row to the band top, once */
const PRE_ROLL = 0.5;
let tapped = null;
bus.on("tracker:reset", () => { gate.to = -1; tapped = null; });
bus.on("audio:time", t => {
  if (app.preview && t >= app.preview.end) endPreview();
  const key = player.key; if (!key) return;
  if (key === gate.key && t >= gate.from && t < gate.to) return;
  const item = peekItem(key); if (!item) return;
  const li = lineAt(item, t); if (li < 0) return;
  const L = item.lines[li], wi = wordAt(L, t), nk = wi >= 0 ? nextLitWord(L, wi) : -1;
  const nextLine = item.lines[li + 1];
  gate = {
    key,
    from: wi >= 0 ? L.words[wi].start : L.start,
    to: nk >= 0 ? L.words[nk].start : (nextLine ? nextLine.start : Infinity),   // §2.1a an empty marker never ends the gate
  };
  const foot = wi >= 0 && L.words[wi].num;           // §2.1c the highlight moves from the word to its foot number
  if (foot) { if (t < foot) gate.to = Math.min(gate.to, foot); else gate.from = foot; }
  if (t < gate.from) gate.from = -Infinity;          // before the first word
  const ctx = ctxForItem(key, activeCtx());
  // §5.2 the head follows the audio of the active context; §4.6 a preview's lead-in moves neither the head nor the camera off the tapped word
  const early = tapped && tapped.key === key && t < tapped.t && t > tapped.t - PRE_ROLL;
  const leadIn = early || app.preview && app.preview.key === key && t < app.preview.at - 0.05;
  if (!leadIn && (ctx === activeCtx() || (key.startsWith("b:") && activeCtx().startsWith("bani:") && !player.paused))) {
    if (ctx !== activeCtx()) setActiveCtx(ctx);   // chain rollover into another Bani
    const h = getHead(ctx);
    if (!h || headKey(h) !== key || h.idx !== li) setHead(ctx, headFromLine(key, li, item, t), { follow: true });
  }
  if (!leadIn && following()) {
    if (!hasItem(key)) ensureItem(key);
    const onset = onsetPending; onsetPending = false;
    const at = tapped; tapped = null;
    if (!(at && at.key === key && at.idx === li && anchorWord(key, li, at.wi))) follow(key, li, wi, { onset });
    if (app.markLine && (app.markLine.key !== key || app.markLine.idx !== li)) clearMark();
  }
  paintHighlight();
  // §4.3 fetch what comes next, once
  if (!player.paused) {
    const seg = player.segs[player.seg];
    if (seg && seg.start + seg.dur - t < 45 && (prefetched.item !== key || prefetched.seg !== player.seg)) {
      prefetched = { item: key, seg: player.seg };
      if (player.nextIndex() >= 0) player.prefetchNextSeg();
      else {
        const nk = stream.mode !== "solo" ? nextIn(key) : null;
        if (nk) getItem(nk).then(it => player.prefetch(it.segs)).catch(() => {});
      }
    }
  }
  evaluateSoon();
});
bus.on("audio:pause", () => {
  // seal the head with the exact second
  const key = player.key; const item = key && peekItem(key);
  if (item && ctxForItem(key) === activeCtx()) {
    const t = player.currentTime, pv = app.preview;
    if (pv && pv.key === key && t < pv.at) setHead(activeCtx(), headFromLine(key, pv.idx, item, pv.at));   // §4.6 paused in a lead-in: the tapped pankti
    else setHead(activeCtx(), headFromLine(key, lineAt(item, t), item, t));
    bus.emit("dirty", activeCtx());
  }
  endPreview();
  saveViewNow();
  evaluate();
});
bus.on("audio:play", () => { clearMark(); evaluate(); });
bus.on("audio:ended", async key => {
  endPreview();
  const nk = stream.mode !== "solo" ? nextIn(key) : null;
  if (!nk) { rlog("info", "audio.end", { key }); evaluate(); bus.emit("audio:stopped"); return; }
  try {
    const item = await getItem(nk);
    const ctx = ctxOfKey(nk);
    if (ctx !== activeCtx()) setActiveCtx(ctx);
    setHead(ctx, headFromLine(nk, 0, item, 0));
    rlog("info", "audio.rollover", { from: key, to: nk });
    player.load(nk, item.segs, 0, true, { runOn: true });
    ensureItem(nk);
  } catch (e) {
    bus.emit("toast", "Couldn't load the next page — check your connection, then tap play.");
  }
});
bus.on("audio:error", () => bus.emit("toast", "Audio couldn't load — check your connection, then tap play."));

/* ---------- follow-along highlight ---------- */
let hlLine = null, hlWord = null, hlCard = null;
export function paintHighlight(force) {
  const mode = settings.hlMode;
  const key = player.key, item = key && peekItem(key);
  let lineE = null, wordE = null, cardE = null;
  if (item) {
    const t = player.currentTime, li = lineAt(item, t);
    const el = lineEl(key, li);
    if (item.kind === "fav" && el) cardE = el.closest(".fav-card");   // §12.8 the playing card, whatever the highlight style
    if (mode !== "off") lineE = el;
    if (mode === "word" && !player.paused || mode === "word" && force) { const wi = wordAt(item.lines[li], t); wordE = wordEl(key, li, wi); const nt = wi >= 0 && item.lines[li].words[wi].num; if (nt && wordE) wordE = wordE.children[t < nt ? 0 : 1] || wordE; }
  }
  if (hlCard !== cardE) { hlCard && hlCard.classList.remove("playing"); cardE && cardE.classList.add("playing"); hlCard = cardE; }
  if (hlLine !== lineE) { hlLine && hlLine.classList.remove("cur"); lineE && mode === "sentence" && lineE.classList.add("cur"); hlLine = mode === "sentence" ? lineE : null; }
  if (hlWord !== wordE) { hlWord && hlWord.classList.remove("cur"); wordE && wordE.classList.add("cur"); hlWord = wordE; }
}
bus.on("stream:changed", () => { if (hlCard && !hlCard.isConnected) hlCard = null; paintHighlight(true); });   // a folder re-rendered
bus.on("setting", n => { if (n === "hlMode") { hlLine && hlLine.classList.remove("cur"); hlWord && hlWord.classList.remove("cur"); hlLine = hlWord = null; paintHighlight(true); } });

/* ---------- Recenter verdict ---------- */
let evalRaf = 0;
export function evaluateSoon() { if (!evalRaf) evalRaf = requestAnimationFrame(() => { evalRaf = 0; evaluate(); }); }
export function evaluate() {
  const h = getHead();
  const ref = h && { key: headKey(h), idx: h.idx };
  let show = false, dir = 0, rendered = false;
  if (ref) {
    rendered = !!lineEl(ref.key, ref.idx);
    if (following()) show = false;
    else if (handReading()) show = false;                         // §6.4 reading by hand, the head is the line being read
    else if (!rendered) show = true;
    else { show = !lineInZone(ref.key, ref.idx); dir = lineDirection(ref.key, ref.idx); }
  }
  bus.emit("recenter", { show, dir: rendered ? dir : 0, hasHead: !!ref });
}

/* §13.6 Follow me's place is the reader's place: once it has followed the
   reader through a line, the head moves to the line it last heard, as it
   does when playback follows the audio, so Recenter and Play go there */
export function fmHead(key, idx) {
  const item = peekItem(key); if (!item || !item.lines[idx]) return false;
  const ctx = ctxOfKey(key);
  if (ctx !== activeCtx()) return false;
  const h = getHead(ctx);
  if (h && headKey(h) === key && h.idx === idx) return false;
  setHead(ctx, headFromLine(key, idx, item));
  evaluateSoon();
  return true;
}

export async function recenter() {
  const h = getHead(); if (!h) return;
  const key = headKey(h);
  rlog("info", "recenter.click", { key, idx: h.idx });
  app.manualHold = false;
  cancelLanding();
  clearView(activeCtx());
  if (lineEl(key, h.idx)) {
    trackerReset();
    const fm = document.body.classList.contains("fm-on");            // Follow me paints its own line (§13.5)
    placeLine(key, h.idx, { smooth: true, done: () => { if (player.paused && !fm) setMark(key, h.idx); evaluate(); } });
    if (player.paused) { const it = peekItem(key); it && parkAudio(key, h.idx, it); }
  } else {
    await land(key, h.idx, { mark: player.paused && !document.body.classList.contains("fm-on") });
    trackerReset();
  }
  evaluate();
}

/* ---------- the reader's hand (§6.3) ----------
   A scroll gesture takes the page: auto-scroll holds, and nothing pulls the
   page back while the hand is on it (finger down, wheel turning, momentum
   still running). Only once the page has been still for SETTLE_MS does the
   hold decide: if the spoken line is still on screen the reader only
   glanced away, so the page glides back and follows again; if it has left
   the screen, the hold stays and Recenter brings it back. */
const SETTLE_MS = 1200;
let settleT = 0, handDown = false;
function armSettle() { clearTimeout(settleT); settleT = app.manualHold ? setTimeout(settle, SETTLE_MS) : 0; }
export function setHandDown(v) { handDown = v; if (!v) armSettle(); }
export function handMoved() { if (app.manualHold) armSettle(); }   // any scroll frame while held
function settle() {
  settleT = 0;
  if (!app.manualHold || handDown || player.paused || !settings.autoScroll) return;
  const h = getHead(); if (!h) return;
  const key = headKey(h), el = lineEl(key, h.idx);
  if (!el || !player.key || ctxForItem(player.key) !== activeCtx()) return;
  const t = lineTop(el), lh = zone().lh;
  if (t < -lh || t > vh()) return;                                // gone too far: Recenter's job
  app.manualHold = false; trackerReset();
  placeLine(key, h.idx, { smooth: true, done: () => evaluate() });
  evaluate();
}
export function userGesture() {
  if (handReading()) { readMoved = true; handAt = Date.now(); quietReading(); }        // §5.2 the next rest takes the line being read; §5.8 its highlight waits for a touch
  cancelLanding();
  clearMark();
  if (!player.paused && settings.autoScroll) { app.manualHold = true; stopGlide(); armSettle(); }
  evaluateSoon();
}

/* ---------- view memory (device-local) ---------- */
let viewTimer = 0;
let handAt = 0;
export function saveViewNow() {
  if (Date.now() < app.landingUntil || !stream.sections.length) return;
  if (following()) { clearView(activeCtx()); return; }
  { const h = getHead(); if (h && h.rat && !(handAt > h.rat)) { clearView(activeCtx()); return; } }   // §8.4 not read here since a place arrived: the screen is not kept over it
  const z = zone();
  const at = lineAtY(z.top + 2); if (!at) return;
  const ctx = activeCtx();
  if (ctxOfKeyFor(at.key, ctx) !== ctx) return;
  const el = lineEl(at.key, at.idx); if (!el) return;
  setView(ctx, { key: at.key, idx: at.idx, off: Math.round(z.top - lineTop(el)) * -1 });
  takeReadingLine(ctx);
}
/* §5.2 reading by hand: once the page is at rest after the hand moved it,
   the line at the reading spot (a third of the way down the screen) becomes
   the head: one lookup, made only when there is something to take. View
   memory, History and rotation keep the top of the reading zone. Nothing
   else is measured or painted;
   the parked audio (seek bar, paused highlight) catches up only when the
   player is on screen (§4.8). Audio or Follow me running: never. */
let readMoved = false, parkDue = false;
export const readingY = () => Math.round(vh() / 3);
function takeReadingLine(ctx) {
  if (!readMoved || !handReading() || Date.now() - remoteAt < SYNC_HOLD_MS) return;
  const at = lineAtY(readingY()); if (!at || ctxOfKeyFor(at.key, ctx) !== ctx) return;
  const item = peekItem(at.key); if (!item || !item.lines[at.idx]) return;
  readMoved = false;
  const h = getHead(ctx);
  if (h && headKey(h) === at.key && h.idx === at.idx) return;
  // §5.5 a rest far from the head (a hard fling) is a jump: the line left behind goes on Undo, and the island shows it
  if (h && ctx === activeCtx() && farFromReading(h)) { noteJump({ key: at.key, idx: at.idx }, ctx); bus.emit("hand:jump"); }
  setHead(ctx, headFromLine(at.key, at.idx, item), { follow: true });   // syncs like playback: at most once a minute (§8.5)
  if (getHead(ctx) !== h && ctx === activeCtx()) {
    if (document.body.classList.contains("bars-hidden")) parkDue = true; else parkHead();
    evaluateSoon();
  }
}
/* more than FAR_SCREENS from the reading spot, or no longer in the stream: one measure, at rest only */
const FAR_SCREENS = 2;
function farFromReading(h) {
  const el = lineEl(headKey(h), h.idx);
  return !el || Math.abs(lineTop(el) - readingY()) > FAR_SCREENS * vh();
}
/* the line being read is taken now, before it is needed (a jump, Play, Search) */
export function takeReadingNow() { if (readMoved && handReading()) saveViewNow(); }
/* §4.8 the player came on screen: the parked audio moves to the head */
export function parkIfDue() { if (parkDue) { parkDue = false; parkHead(); } }
bus.on("audio:play", () => { readMoved = false; parkDue = false; readQuiet = false; });
bus.on("fm", f => { if (f.on) { readMoved = false; parkDue = false; readQuiet = false; } });
/* a place that arrived by sync is newer than a scroll made before it: that scroll is not taken over it */
/* §8.4 while "Your latest place" is offered (9 s), reading by hand does not overwrite it, so Go there still goes there */
const SYNC_HOLD_MS = 9000;
let remoteAt = 0;
bus.on("ctx", () => { remoteAt = 0; });                          // the hold is for the reading the place arrived in
bus.on("head", (id, h, opts) => { if (opts && opts.remote && id === activeCtx()) { readMoved = false; remoteAt = Date.now(); } });

/* §5.8 reading by hand, seen: body.hand lets the line highlight of the head
   (.read) stand in for the audio's sentence highlight, when the highlight
   setting is on. Once the hand scrolls, it goes quiet: hidden, and not
   repainted at rest (the head is still tracked), until a touch raises the
   chrome or the quick cluster (revealReading). Repainted only when the head,
   the mode or the stream changes; nothing while scrolling. */
let readEl = null, readQuiet = false;
export function paintReading() {
  const on = handReading(), b = document.body;
  if (b.classList.contains("hand") !== on) b.classList.toggle("hand", on);
  let el = null;
  if (on && !readQuiet && settings.hlMode !== "off") { const h = getHead(); el = h ? lineEl(headKey(h), h.idx) : null; }
  if (el !== readEl) { readEl && readEl.classList.remove("read"); el && el.classList.add("read"); readEl = el; }
}
function quietReading() { if (!readQuiet) { readQuiet = true; paintReading(); } }
/* a touch asked for the UI: the active line is lit again, wherever it now is */
export function revealReading() { if (readQuiet) { readQuiet = false; paintReading(); } }
["head", "ctx", "fm", "audio:play", "audio:pause", "audio:stopped", "stream:mounted", "stream:changed"].forEach(ev => bus.on(ev, paintReading));
bus.on("setting", n => { if (n === "hlMode") paintReading(); });
function ctxOfKeyFor(key, ctx) {
  if (key.startsWith("b:")) return ctx.startsWith("bani:") ? ctx : "bani:" + key.slice(2);
  if (key.startsWith("f:")) return "fav:" + key.slice(2);
  if (key.startsWith("t:")) return textCtx(key);
  return ctx.startsWith("bani:") || ctx.startsWith("text:") ? lastAngCtx() : ctx;
}
export function scheduleViewSave() { clearTimeout(viewTimer); viewTimer = setTimeout(saveViewNow, 500); }

/* ---------- jump history: three per context, local, never synced ---------- */
function H(ctx = activeCtx()) { return app.hist[ctx] || (app.hist[ctx] = { undo: [], redo: [] }); }
export function noteJump(dest, ctx = activeCtx()) {
  takeReadingNow();                                               // §5.5 the line left behind is the one being read
  const cur = headRef(ctx);
  if (!cur) return;
  if (dest && cur.key === dest.key && cur.idx === dest.idx) return;
  const st = H(ctx);
  st.undo.push({ ...cur, playing: !player.paused });
  if (st.undo.length > 3) st.undo.shift();
  st.redo.length = 0;
  walked = false;
  bus.emit("hist");
}
/* §8.4 the place the reader is looking at now (the line at the top of the
   reading zone), else the head: what "Go there" leaves and Undo returns to */
export function hereRef() {
  const at = stream.sections.length ? lineAtY(zone().top + 2) : null;
  return at ? { key: at.key, idx: at.idx } : headRef();
}
/* a jump whose start is already gone from the head (a synced place applied
   while the reader stayed put): note the start given, so Undo goes back */
export function noteJumpFrom(from, ctx = activeCtx()) {
  if (!from) return;
  const st = H(ctx);
  st.undo.push({ key: from.key, idx: from.idx, playing: !player.paused });
  if (st.undo.length > 3) st.undo.shift();
  st.redo.length = 0;
  walked = false;
  bus.emit("hist");
}
/* §8.4 after Go there the reader stands on the line they were sent to, where
   Recenter is not needed: the island keeps Undo (and Redo) as after a walk */
export function keepWayBack(on = true) { walked = on; bus.emit("hist"); }
export function canUndo() { return H().undo.length > 0; }
export function canRedo() { return H().redo.length > 0; }
/* after an Undo or Redo the reader is walking the history: they stand on a
   line they jumped to, where Recenter is not needed, and both ways stay open
   until the next deliberate jump (§5.5) */
let walked = false;
export function walking() { return walked && (canUndo() || canRedo()); }
export async function undo() { return walk(H().undo, H().redo); }
export async function redo() { return walk(H().redo, H().undo); }
async function walk(from, to) {
  const e = from.pop(); if (!e) return;
  walked = true;
  const cur = headRef(); if (cur) { to.push({ ...cur, playing: !player.paused }); if (to.length > 3) to.shift(); }
  bus.emit("hist");
  const item = await getItem(e.key).catch(() => null); if (!item) return;
  const ctx = activeCtx();
  setHead(ctx, headFromLine(e.key, e.idx, item));
  const t = item.lines[e.idx] ? item.lines[e.idx].start : 0;
  const playing = !player.paused;
  clearView(ctx);
  const el = lineEl(e.key, e.idx);
  const near = el && Math.abs(lineTop(el) - zone().top) < vh() * 1.5;
  if (playing) { trackerReset(); app.manualHold = false; if (!el) await land(e.key, e.idx, { mark: false, park: false }); startAt(e.key, item, t); }
  else if (near) { placeLine(e.key, e.idx, { smooth: true, done: () => setMark(e.key, e.idx) }); parkAudio(e.key, e.idx, item); }
  else await land(e.key, e.idx, { mark: true });
  evaluate();
}

/* ---------- the pankti the island acts on ---------- */
/* the head when it is on screen or playing, else the line at the top of the
   reading zone; a line of a favourites folder answers with its source line */
function srcOf(ref) {
  if (!ref || !ref.key.startsWith("f:")) return ref;
  const it = peekItem(ref.key), l = it && it.lines[ref.idx];
  return l && l.src ? { key: l.src.key, idx: l.src.idx } : null;
}
export function capturePankti() {
  const h = getHead();
  const ref = h && { key: headKey(h), idx: h.idx };
  if (ref && (!player.paused || lineInZone(ref.key, ref.idx) || !lineEl(ref.key, ref.idx))) return srcOf(ref);
  return srcOf(lineAtY(zone().top + 2)) || srcOf(ref);
}
export function captureAssignLine() {
  const at = capturePankti();
  return at && at.key.startsWith("a:") ? at : null;
}

/* ---------- favourites (§12) ---------- */
/* what each save choice covers, from a source line. Ranges may cross into
   the next / previous Ang (Banis stay within their own item). */
const isHead = (it, i) => it.lines[i].hdr || ((it.kind === "bani" || it.kind === "text") && it.lines[i].groupStart && i > 0);
async function itemOf(key) { return peekItem(key) || await getItem(key); }
export async function favRange(line, scope, n = 2) {
  const it = await itemOf(line.key);
  if (scope === "one") return [{ key: line.key, from: line.idx, to: line.idx }];
  if (scope === "n") {
    const parts = []; let key = line.key, item = it, i = line.idx, left = Math.max(1, Math.min(n, 60));
    while (left > 0 && item) {
      const to = Math.min(item.lines.length - 1, i + left - 1);
      parts.push({ key, from: i, to }); left -= to - i + 1;
      const nk = left > 0 && key.startsWith("a:") ? nextKey(key) : null;
      if (!nk) break;
      key = nk; item = await itemOf(nk); i = 0;
    }
    return parts;
  }
  // whole shabad: from its title (the first of a run of title lines) to the line before the next title
  let sKey = line.key, sIt = it, s = line.idx;
  while (s > 0 && !isHead(sIt, s)) s--;
  if (!isHead(sIt, s) && sKey.startsWith("a:")) {                 // began on an earlier Ang (looked for up to 3 back)
    let k = sKey, found = null;
    for (let hop = 0; hop < 3 && !found; hop++) {
      const pk = prevKey(k); if (!pk) break;
      const pIt = await itemOf(pk); let j = pIt.lines.length - 1;
      while (j > 0 && !isHead(pIt, j)) j--;
      if (isHead(pIt, j)) found = { key: pk, it: pIt, s: j };
      k = pk;
    }
    if (found) { sKey = found.key; sIt = found.it; s = found.s; }
  }
  while (s > 0 && sIt.lines[s - 1].hdr) s--;
  const parts = [];
  let key = sKey, item = sIt, i = s, j = s;
  while (j < item.lines.length && item.lines[j].hdr) j++;         // the title run belongs to this shabad
  if (j === s) j = s + 1;
  for (let hop = 0; hop < 5 && item; hop++) {
    while (j < item.lines.length && !isHead(item, j)) j++;
    parts.push({ key, from: i, to: j - 1 });
    if (j < item.lines.length || !key.startsWith("a:")) break;   // ended here, or a Bani (stays in its item)
    const nk = nextKey(key); if (!nk) break;
    key = nk; item = await itemOf(nk); i = 0; j = 0;
  }
  return parts.filter(p => p.to >= p.from);
}
export async function saveFav(folderId, line, scope, n) {
  if (!line || line.key.startsWith("t:")) return null;     // §2.5 a folder plays its panktis; these have no recording
  const parts = await favRange(line, scope, n);
  if (!parts.length) return null;
  const first = await itemOf(parts[0].key);
  let pv = "";
  for (const p of parts) { const pit = await itemOf(p.key); const l = pit.lines.slice(p.from, p.to + 1).find(x => !x.hdr) || pit.lines[p.from]; if (l) { pv = previewText(l.text, 6); break; } }
  const e = addFav(folderId, parts, pv || (first.lines[parts[0].from] ? previewText(first.lines[parts[0].from].text, 6) : ""));
  rlog("info", "fav.save", { folder: folderId, scope, parts: parts.length });
  return e ? { e, count: parts.reduce((a, p) => a + p.to - p.from + 1, 0) } : null;
}
/* §12.9 a reading gesture puts this pankti in Review (once: a pankti
   already there is left where it is). A pankti read inside a folder goes in
   as its own source line; Review's own lines are already there. */
export async function addReview(key, idx, wi) {
  if (key === "f:" + REVIEW) return null;
  const it = await itemOf(key).catch(() => null); const l = it && it.lines[idx];
  if (!l) return null;
  if (l.words && emptyMark(l.words[wi])) wi = undefined;           // §12.9 a verse marker nobody sings is never marked as a word
  const src = key.startsWith("f:") ? l.src : { key, idx };
  if (!src || !/^(a|b):/.test(src.key)) return null;
  const had = reviewEntryOf(src.key, src.idx);
  if (had) {
    if (Number.isInteger(wi) && wi >= 0 && !entryWords(had).includes(wi) && markWord(REVIEW, had.id, wi, true)) return { e: had, word: wi };
    return { e: had, dup: true };
  }
  const e = addFav(REVIEW, [{ key: src.key, from: src.idx, to: src.idx }], previewText(l.text, 6), wi);
  rlog("info", "review.add", { key: src.key, idx: src.idx });
  return e ? { e, dup: false } : null;
}
/* a folder changed: rebuild its item; the screen keeps its line, the head
   keeps its pankti, and a playing folder carries on in the same clip.
   A new order for Review (§12.11) is rebuilt the same way, except that the
   page stays where it is (the order is chosen at the top of the list, so the
   list stays at its top too, never chasing a pankti that moved away) */
bus.on("favs", id => rebuildFolders(id, true));
bus.on("setting", name => { if (name === "reviewSort") rebuildFolders(REVIEW, false); });
async function rebuildFolders(id, hold) {
  const keys = id ? ["f:" + id] : stream.sections.map(s => s.key).filter(k => k.startsWith("f:")).concat(player.key && player.key.startsWith("f:") ? [player.key] : []);
  for (const key of new Set(keys)) {
    const old = peekItem(key);
    forgetItem(key);
    const fid = key.slice(2);
    if (!favById(fid)) continue;
    const shown = hasItem(key), playing = player.key === key;
    if (!shown && !playing) continue;
    const it = await getItem(key).catch(() => null); if (!it) continue;
    const ctx = "fav:" + fid, h = getHead(ctx);
    const map = ref => { const l = old && ref && old.lines[ref.idx]; if (!l) return null; const n = it.lines.findIndex(x => x.eid === l.eid && x.src.key === l.src.key && x.src.idx === l.src.idx); return n >= 0 ? n : null; };
    if (h) { const n = map({ idx: h.idx }); if (n != null && n !== h.idx) setHead(ctx, { ...h, idx: n, start: it.lines[n].start, t: it.lines[n].start }, { rebuilt: true }); }
    if (playing) {
      const cur = player.segs[player.seg];
      const k = cur ? it.segs.findIndex(sg => sg.eid === cur.eid && sg.from === cur.from && sg.urls[0] === cur.urls[0]) : -1;
      if (k >= 0) { player.segs = it.segs; player.seg = k; player.armClip(); }
      else if (!player.paused && it.segs.length) { const hh = getHead(ctx); player.load(key, it.segs, hh ? it.lines[Math.min(hh.idx, it.lines.length - 1)].start : 0, true); }
      else player.segs = it.segs;
    }
    if (shown) { if (it.lines.length) replaceItem(key, it, hold ? i => map({ idx: i }) : null); else if (activeCtx() === ctx) enterCtx(ctx); }
    evaluate();
  }
}
/* returns the place it replaced ({ prev }, prev null for a Paath never begun), or null */
export async function assignTo(paathId, line) {
  if (!line || !line.key.startsWith("a:") || !paathById(paathId)) return null;
  const item = await getItem(line.key).catch(() => null); if (!item) return null;
  const ctx = "paath:" + paathId, prev = getHead(ctx);
  setHead(ctx, headFromLine(line.key, line.idx, item));
  clearView(ctx);                                     // §5.4 the Paath now opens at this pankti, not at the screen it was left on
  rlog("info", "assign", { paath: paathId, key: line.key, idx: line.idx });
  return { prev: prev ? { ...prev } : null };
}
/* Undo of assignTo: the Paath goes back to the place it had (a Paath never
   begun goes back to its start, Ang 1). Stamped now, so the undo is the
   newest place on every device (§8.3). */
export async function unassign(paathId, prev) {
  if (!paathById(paathId)) return;
  const ctx = "paath:" + paathId;
  let h = prev;
  if (!h) { const d = defaultHead(ctx), k = headKey(d); const it = await getItem(k).catch(() => null); h = it ? headFromLine(k, 0, it) : d; }
  const { ts, ...rest } = h;
  setHead(ctx, { ...rest, ts: Date.now() });
  clearView(ctx);
  if (activeCtx() === ctx) evaluate();
  rlog("info", "assign.undo", { paath: paathId, item: h.item, idx: h.idx });
}

/* names for chrome */
export function viewedItemKey() { const s = sectionAtY(zone().top); return s ? s.key : null; }
