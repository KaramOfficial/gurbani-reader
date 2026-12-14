/* History (§14): what was read, when, for how long, and how.

   A SESSION is one stretch of one kind of reading: a Sehaj Paath, Default
   (free) reading, Nitnem (every Bani in it, one after another), or a
   favourites folder. It records when it started and ended, the reading time
   (idle time left out), how it was read (listening to the audio, Follow me,
   or by hand), where it began and where it stopped, and which panktis of
   each Ang or Bani it went through.

   The core (open / step / close / summarise) is pure: it is given the time,
   the reading line and each item's size, so the self-check drives it with
   made-up readings. The page side samples the reading line every 2 s.

   Kept on this device only (14.5, 8.1): never synced. */

import { bus, ls, rlog, previewText } from "./util.js?v=t48.1";
import { player } from "./audio.js?v=t48.1";
import { peekItem, lineAt, nextKey } from "./data.js?v=t48.1";
import { lineAtY, stream } from "./stream.js?v=t48.1";
import { zone } from "./camera.js?v=t48.1";
import { activeCtx, ctxForItem, paathById, favById, isReview } from "./store.js?v=t48.1";
import { flog } from "./fmlog.js?v=t48.1";

/* ---------- the rules (§14.2, §14.3, §14.4) ---------- */
export const HIST = {
  TICK_MS: 2000,           // how often the reading line is read
  IDLE_MS: 4 * 60e3,       // reading by hand with no touch for this long is idle
  GRACE_MS: 30e3,          // what an idle stretch keeps of the time after the last touch
  GAP_MS: 10 * 60e3,       // a pause up to this long continues the same session
  MIN_MS: 60e3,            // a session shorter than this is kept only if…
  MIN_LINES: 8,            // …it went through at least this many panktis
  MAX_TICK_MS: 75e3,       // one sample never credits more (a throttled timer, a sleep)
  KEEP: 400,               // sessions kept, newest first
  // §14.3 how fast panktis can be gone through, per way of reading: a forward
  // move within this budget is read through; beyond it, it is a jump
  PACE: { audio: 0.25, follow: 1, hand: 1.2 },   // seconds per pankti
  BUDGET_MAX: 60,          // panktis the budget can save up
};

/* §14.1 the kind of reading a context belongs to: all the Banis are one Nitnem */
export function groupOf(ctx) {
  if (!ctx) return null;
  if (ctx.startsWith("bani:")) return "nitnem";
  return ctx;                                   // free, paath:<id>, fav:<id>, text:<work>
}
export function kindOf(group) {
  return group === "nitnem" ? "nitnem" : group === "free" ? "free" : group.startsWith("paath:") ? "paath" : group.startsWith("text:") ? "text" : "fav";
}

/* ---------- ranges: sorted, merged [from, to] pankti spans ---------- */
export function addRange(r, a, b) {
  if (b < a) [a, b] = [b, a];
  const out = []; let placed = false;
  for (const [x, y] of r) {
    if (y < a - 1) out.push([x, y]);
    else if (x > b + 1) { if (!placed) { out.push([a, b]); placed = true; } out.push([x, y]); }
    else { a = Math.min(a, x); b = Math.max(b, y); }
  }
  if (!placed) out.push([a, b]);
  return out;
}
export const rangeCount = r => r.reduce((s, [a, b]) => s + b - a + 1, 0);

/* ---------- the session core ---------- */
let seq = 0;
export function openSession(group, ctx, now, name) {
  return { id: "h" + now.toString(36) + (seq++).toString(36), g: group, ctx, name: name || "", start: now, end: now, act: 0,
    how: { audio: 0, follow: 0, hand: 0 }, items: {}, order: [], from: null, to: null, jumps: 0, bud: 0, pos: null };
}
function touchItem(s, key, n) {
  let it = s.items[key];
  if (!it) { it = s.items[key] = { n: n || 0, r: [], last: 0 }; s.order.push(key); }
  if (n) it.n = n;
  return it;
}
function mark(s, key, n, a, b) { const it = touchItem(s, key, n); it.r = addRange(it.r, a, b); }
/* credit reading time to a session */
export function credit(s, ms, mode, at) {
  if (!(ms > 0)) return;
  s.act += ms; s.how[mode] = (s.how[mode] || 0) + ms;
  s.end = Math.max(s.end, at);
  s.bud = Math.min(HIST.BUDGET_MAX, s.bud + ms / 1000 / HIST.PACE[mode]);
}
/* §14.3 the reading line moved: what it went through counts as read.
   at = { key, idx, n, pv }; size(key) gives an item's pankti count;
   next(key) its next item in the stream (the next Ang, the next Bani). */
export function step(s, at, { size = () => 0, next = () => null } = {}) {
  if (!at) return;
  const p = s.pos;
  const n = at.n || size(at.key) || 0;
  if (!s.from) s.from = { key: at.key, idx: at.idx, pv: at.pv || "" };
  if (!p) mark(s, at.key, n, at.idx, at.idx);
  else if (p.key === at.key) {
    const d = at.idx - p.idx;
    if (d > 0 && d <= s.bud) { mark(s, at.key, n, p.idx, at.idx); s.bud -= d; }
    else { if (d > 0) s.jumps++; mark(s, at.key, n, at.idx, at.idx); }
  } else {
    const pn = (s.items[p.key] && s.items[p.key].n) || size(p.key) || 0;
    const d = next(p.key) === at.key && pn ? (pn - 1 - p.idx) + at.idx + 1 : Infinity;
    if (d <= s.bud) { if (pn) mark(s, p.key, pn, p.idx, pn - 1); mark(s, at.key, n, 0, at.idx); s.bud -= d; }
    else { s.jumps++; mark(s, at.key, n, at.idx, at.idx); }
  }
  touchItem(s, at.key, n).last = at.idx;
  s.pos = { key: at.key, idx: at.idx };
  s.to = { key: at.key, idx: at.idx, pv: at.pv || (s.to && s.to.key === at.key && s.to.idx === at.idx ? s.to.pv : "") };
}
/* §14.2 a session worth keeping */
export function keepable(s) {
  if (!s) return false;
  const lines = Object.values(s.items).reduce((a, it) => a + rangeCount(it.r), 0);
  return s.act >= HIST.MIN_MS || lines >= HIST.MIN_LINES && s.act > 0;
}
/* what is stored: the working fields dropped */
function sealed(s) { const { bud, pos, ...rest } = s; return rest; }

/* ---------- summaries for the screen ---------- */
export const angOf = key => key && key.startsWith("a:") ? parseInt(key.slice(2), 10) : null;
export function summary(s) {
  const angs = s.order.filter(k => k.startsWith("a:") && s.items[k].r.length).map(angOf);
  const banis = s.order.filter(k => k.startsWith("b:")).map(k => {
    const it = s.items[k], read = rangeCount(it.r);
    const pct = it.n ? Math.min(100, Math.round(read / it.n * 100)) : 0;
    return { id: k.slice(2), key: k, read, n: it.n, pct, done: it.n > 0 && read >= it.n * 0.95, last: it.last };
  });
  const lines = s.order.reduce((a, k) => a + rangeCount(s.items[k].r), 0);
  return { angs, banis, lines, lo: angs.length ? Math.min(...angs) : null, hi: angs.length ? Math.max(...angs) : null };
}
/* Angs as spans: [1, 2, 3, 7] → [[1, 3], [7, 7]] */
export function angSpans(angs) {
  const a = [...new Set(angs)].sort((x, y) => x - y), out = [];
  a.forEach(n => { const l = out[out.length - 1]; if (l && n === l[1] + 1) l[1] = n; else out.push([n, n]); });
  return out;
}

/* ---------- the store (device only) ---------- */
const KEY = "history-v1";
let rec = ls.get(KEY, null);
if (!rec || !Array.isArray(rec.list)) rec = { list: [], cur: null };
rec.list = rec.list.filter(s => s && s.id && s.start);
let cur = rec.cur && rec.cur.id ? rec.cur : null;
if (cur) { cur.bud = cur.bud || 0; cur.how = cur.how || { audio: 0, follow: 0, hand: 0 }; }
let saveT = 0;
function persist() { clearTimeout(saveT); saveT = 0; rec.cur = cur; ls.set(KEY, rec); }
function saveSoon() { if (!saveT) saveT = setTimeout(persist, 10e3); }

export function closeCurrent() {
  if (!cur) return;
  commitHand(true);
  const s = cur; cur = null;
  const kept = keepable(s);
  if (kept) { rec.list.unshift(sealed(s)); if (rec.list.length > HIST.KEEP) rec.list.length = HIST.KEEP; }
  // §13.10 History's decisions go in the Follow me log too, so a reading that went missing can be traced
  flog("history.close", { kind: s.g, kept: kept ? 1 : 0, readS: Math.round(s.act / 1000), followS: Math.round((s.how.follow || 0) / 1000), lines: Object.values(s.items).reduce((a, it) => a + rangeCount(it.r), 0) });
  persist(); bus.emit("history");
}
/* the sessions, newest first; the one under way (if any) first, marked live */
export function sessions() {
  const out = rec.list.slice();
  const live = cur && { ...sealed(cur), act: cur.act + pend, live: Date.now() - Math.max(cur.end, lastInput) < HIST.GAP_MS };
  if (live && keepable(live)) out.unshift(live);
  return out;
}
export function removeSession(id) {
  if (cur && cur.id === id) { const s = cur; cur = null; persist(); bus.emit("history"); return { s: sealed(s), i: 0 }; }
  const i = rec.list.findIndex(s => s.id === id); if (i < 0) return null;
  const [s] = rec.list.splice(i, 1); persist(); bus.emit("history"); return { s, i };
}
export function restoreSession(u) {
  if (!u || rec.list.some(s => s.id === u.s.id)) return;
  rec.list.splice(Math.min(u.i, rec.list.length), 0, u.s);
  rec.list.sort((a, b) => b.start - a.start);
  persist(); bus.emit("history");
}
export function clearHistory() {
  const u = { list: rec.list, cur };
  rec.list = []; cur = null; persist(); bus.emit("history"); return u;
}
export function restoreHistory(u) {
  if (!u) return;
  const have = new Set(rec.list.map(s => s.id));
  rec.list = rec.list.concat(u.list.filter(s => !have.has(s.id))).sort((a, b) => b.start - a.start);
  if (!cur && u.cur) cur = u.cur;
  persist(); bus.emit("history");
}

/* ---------- the page side: what is being read now ---------- */
const OFF = new URLSearchParams(location.search).has("selftest");   // the self-check's readings are not history
let lastInput = 0, lastTick = 0, fmIsOn = false, pend = 0, fmAt = null;
const input = () => { if (OFF) return; commitHand(false); lastInput = Date.now(); };
["pointerdown", "keydown", "wheel", "touchstart"].forEach(ev => window.addEventListener(ev, input, { passive: true, capture: true }));
// the page's own glides (following the audio or the voice) are not the reader's hand
window.addEventListener("scroll", () => { if (player.paused && !fmIsOn && Date.now() - lastInput > 500) input(); }, { passive: true });
["landed", "ctx:entered", "arrive"].forEach(ev => bus.on(ev, input));     // a deliberate arrival is a start of reading
bus.on("fm", f => { fmIsOn = !!(f && f.on); if (!fmIsOn) fmAt = null; tick(); });
bus.on("fm:at", a => { fmAt = a || null; });      // §14.3 the pankti Follow me has the reader on
["audio:play", "audio:pause", "ctx"].forEach(ev => bus.on(ev, () => tick()));

/* §14.4 reading by hand counts between touches: the time since the last
   touch waits, and is kept in full at the next touch, or only GRACE_MS of it
   once the page has been left alone for IDLE_MS */
function commitHand(final) {
  if (!cur || !(pend > 0)) { pend = 0; return; }
  const idle = Date.now() - lastInput > HIST.IDLE_MS;
  const ms = idle || final && Date.now() - lastInput > HIST.GRACE_MS * 4 ? Math.min(pend, HIST.GRACE_MS) : pend;
  cur.act += ms; cur.how.hand += ms;
  cur.end = Math.max(cur.end, ms < pend ? lastInput + ms : Date.now());
  pend = 0;
}
function modeNow() {
  if (!player.paused && player.key) return "audio";
  if (fmIsOn) return "follow";
  return "hand";
}
function nameOf(group) {
  if (group.startsWith("paath:")) { const p = paathById(group.slice(6)); return p ? p.name : ""; }
  if (group.startsWith("fav:")) { const f = favById(group.slice(4)); return f ? (isReview(f.id) ? "Review" : f.name) : ""; }
  return "";
}
function lineInfo(key, idx) {
  const it = peekItem(key), l = it && it.lines[idx];
  return { key, idx, n: it ? it.lines.length : 0, pv: l ? previewText(l.text, 6) : "" };
}
function readingLine(mode) {
  if (mode === "audio") {
    const key = player.key, it = key && peekItem(key); if (!it) return null;
    return { ...lineInfo(key, Math.max(0, lineAt(it, player.currentTime))), ctx: ctxForItem(key, activeCtx()) };
  }
  // §14.3 while Follow me has the reader's place, that pankti is what is being read, wherever the screen is
  const at = mode === "follow" && fmAt ? fmAt : stream.sections.length ? lineAtY(zone().top + 2) : null;
  if (!at) return null;
  const ctx = at.key.startsWith("b:") ? "bani:" + at.key.slice(2) : at.key.startsWith("f:") ? "fav:" + at.key.slice(2) : ctxForItem(at.key, activeCtx());
  return { ...lineInfo(at.key, at.idx), ctx };
}
const size = key => { const it = peekItem(key); return it ? it.lines.length : 0; };
function tick() {
  if (OFF) return;
  const now = Date.now();
  const dt = lastTick ? Math.min(now - lastTick, HIST.MAX_TICK_MS) : 0;
  lastTick = now;
  const mode = modeNow();
  const hidden = document.visibilityState === "hidden";
  const covered = document.body.classList.contains("sheet-open") || document.body.classList.contains("popup-open");
  // §14.4 what counts as reading right now
  let active;
  if (mode === "audio") active = true;                         // listening, screen on or off
  else if (mode === "follow") active = !hidden;
  else active = !hidden && !covered && now - lastInput <= HIST.IDLE_MS;
  if (mode !== "hand" || !active) commitHand(!active);
  if (!active) { if (cur && now - cur.end > HIST.GAP_MS) closeCurrent(); return; }
  const at = readingLine(mode); if (!at) { if (mode === "follow") noteSkip("no reading line"); return; }
  const g = groupOf(at.ctx); if (!g) { if (mode === "follow") noteSkip("no kind for " + at.ctx); return; }
  // §14.2 a new kind of reading, or a long pause, starts a new session
  if (cur && (cur.g !== g || now - cur.end > HIST.GAP_MS)) closeCurrent();
  if (!cur) { cur = openSession(g, at.ctx, now, nameOf(g)); bus.emit("history"); flog("history.open", { kind: g, how: mode, at: at.key + ":" + at.idx }); }
  if (mode === "hand") { pend += dt; cur.bud = Math.min(HIST.BUDGET_MAX, cur.bud + dt / 1000 / HIST.PACE.hand); }
  else credit(cur, dt, mode, now);
  step(cur, at, { size, next: nextKey });
  saveSoon();
}
let skipNoted = "";
function noteSkip(why) { if (why !== skipNoted) { skipNoted = why; flog("history.skip", { why }); } }
if (!OFF) setInterval(tick, HIST.TICK_MS);
document.addEventListener("visibilitychange", () => { if (document.visibilityState === "hidden") { tick(); commitHand(false); persist(); } else lastTick = Date.now(); });
window.addEventListener("pagehide", () => { commitHand(false); persist(); });
/* the time spent so far today, for the Library's door */
export function todayMs() {
  const d0 = new Date(); d0.setHours(0, 0, 0, 0);
  return sessions().filter(s => s.start >= d0.getTime()).reduce((a, s) => a + s.act, 0);
}
