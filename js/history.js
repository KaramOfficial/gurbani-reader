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

   Kept on this device, and when signed in synced to the account (14.5,
   8.7): each session once, the one under way as it stands, merged by its id, so readings from
   several devices come together without duplicates or losses. */

import { bus, ls, rlog, previewText } from "./util.js?v=t148";
import { player } from "./audio.js?v=t148";
import { peekItem, lineAt, nextKey } from "./data.js?v=t148";
import { lineAtY, stream } from "./stream.js?v=t148";
import { zone } from "./camera.js?v=t148";
import { activeCtx, ctxForItem, paathById, favById, isReview } from "./store.js?v=t148";
import { flog } from "./fmlog.js?v=t148";
import { moveSession } from "./moved.js?v=t148";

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
  // §14.7 a jump away is a PEEK until it settles: back within PEEK_MS to where
  // it left (from BACK panktis before it to AHEAD after) and it was a look, a
  // misheard place or a stop and restart: one session, the jump noted, what the
  // peek "read" not counted. Away longer, it was a real move.
  PEEK_MS: 3 * 60e3,
  BACK: 8,
  AHEAD: 40,
  JUMPS_KEEP: 30,          // jumps noted per session
  // §14.7 a FALSE START: a reading that went through no more than this, then
  // jumped, did not start there (Follow me's first guess, an app that opened
  // on an old place): it starts where it went
  FALSE_LINES: 4,
  FALSE_MS: 60e3,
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
// a few letters of this device, so two devices never make the same session id
const DEV = (() => { let d = ls.get("history-dev", null); if (!d) { d = Math.random().toString(36).slice(2, 5); ls.set("history-dev", d); } return d; })();
export function openSession(group, ctx, now, name) {
  return { id: "h" + now.toString(36) + (seq++).toString(36) + DEV, g: group, ctx, name: name || "", start: now, end: now, act: 0,
    how: { audio: 0, follow: 0, hand: 0 }, items: {}, order: [], from: null, to: null, jumps: 0, jl: [], bud: 0, pos: null, exc: null };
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
/* ---------- §14.7 peeks: one reading, however it wandered ---------- */
/* how many panktis on from p to at (Infinity when not in reach, negative back) */
function ahead(p, at, { size = () => 0, next = () => null }, nOf) {
  if (!p) return Infinity;
  if (p.key === at.key) return at.idx - p.idx;
  const pn = nOf(p.key) || size(p.key) || 0;
  if (next(p.key) === at.key && pn) return (pn - 1 - p.idx) + at.idx + 1;
  // back over the start of an Ang (or Bani) into the end of the one before
  const an = next(at.key) === p.key ? nOf(at.key) || size(at.key) || 0 : 0;
  return an ? -((an - at.idx) + p.idx) : Infinity;
}
const nOfS = s => k => (s.items[k] && s.items[k].n) || 0;
/* a move far enough to be a jump: not a small step back, not within the budget */
export function isFar(s, at, deps) {
  if (!s.pos) return false;
  const d = ahead(s.pos, at, deps, nOfS(s));
  return !(d >= -HIST.BACK && d <= Math.max(s.bud, 1));
}
const clone = o => JSON.parse(JSON.stringify(o));
const placeRef = p => p ? { key: p.key, idx: p.idx, pv: p.pv || "" } : null;
/* a jump starts a peek: the session as it was is kept to go back to */
export function peekStart(s, at, g, now) {
  s.exc = { t0: now, g, ctx: at.ctx || g, from: { ...s.pos, pv: (s.to && s.to.pv) || "" }, land: placeRef(at),
    items: clone(s.items), order: s.order.slice(), to: s.to && { ...s.to }, bud: s.bud, act: s.act, how: { ...s.how }, end: s.end,
    path: g !== s.g ? [placeRef(at)] : [] };
}
function note(s, j) { s.jl.push(j); if (s.jl.length > HIST.JUMPS_KEEP) s.jl.shift(); s.jumps = s.jl.length; }
/* one sample during a peek. Returns null (carry on), "back" (merged), or
   { split } (it was a real move to another kind of reading: the caller ends
   this session as it was and starts the next from the peek's start) */
export function peekStep(s, at, g, now, deps) {
  const e = s.exc;
  const d = g === s.g ? ahead(e.from, at, deps, k => (e.items[k] && e.items[k].n) || 0) : Infinity;
  if (d >= -HIST.BACK && d <= HIST.AHEAD) {
    // back where it left (or a little on): the peek was not reading
    s.items = e.items; s.order = e.order; s.to = e.to; s.bud = e.bud; s.pos = { key: e.from.key, idx: e.from.idx };
    // a look at another kind of reading on the very same pankti is no jump
    const away = e.g !== s.g ? ahead(e.from, e.land, deps, k => (e.items[k] && e.items[k].n) || 0) : Infinity;
    if (!(away >= -HIST.BACK && away <= HIST.BACK)) note(s, { t: e.t0, from: placeRef(e.from), to: e.land, back: 1, ms: now - e.t0 });
    s.exc = null;
    if (d > 0) s.bud = Math.max(s.bud, d);         // what was read on from where it left counts
    step(s, at, deps);
    return "back";
  }
  if (now - e.t0 > HIST.PEEK_MS) return peekSettle(s, now);
  if (g === s.g) step(s, at, deps);
  else { const l = e.path[e.path.length - 1]; if (!l || l.key !== at.key || l.idx !== at.idx) { e.path.push(placeRef(at)); if (e.path.length > 300) e.path.shift(); } }
  return null;
}
/* the peek stayed away: a real jump (same kind), or a real move (another kind) */
export function peekSettle(s, now) {
  const e = s.exc; if (!e) return null;
  s.exc = null;
  note(s, { t: e.t0, from: placeRef(e.from), to: e.land, back: 0, ms: now - e.t0 });
  if (e.g === s.g) return null;
  // another kind: this session ends where the peek began; the time since goes to the next
  const moved = { act: s.act - e.act, how: {} };
  for (const m in s.how) moved.how[m] = (s.how[m] || 0) - (e.how[m] || 0);
  s.items = e.items; s.order = e.order; s.to = e.to; s.bud = e.bud; s.act = e.act; s.how = e.how; s.end = e.end;
  s.jl.pop(); s.jumps = s.jl.length;                // the move is the next session's start, not a jump in this one
  return { split: { g: e.g, ctx: e.ctx, t0: e.t0, path: e.path, moved } };
}
/* §14.7 the reading so far is a false start: hardly anything read, then a jump */
const linesOf = s => Object.values(s.items).reduce((a, it) => a + rangeCount(it.r), 0);
export function falseStart(s, at, g, deps) {
  if (s.exc || s.jl && s.jl.length || s.act > HIST.FALSE_MS || linesOf(s) > HIST.FALSE_LINES) return false;
  const d = g === s.g ? ahead(s.pos, at, deps, nOfS(s)) : Infinity;
  return !(d >= -HIST.BACK && d <= HIST.AHEAD);      // reading on from it is no false start
}
/* start it again where it went: the time stays, the false place goes. A wrong
   first match of Follow me is noted as a jump, so it can be seen; any other
   false start (the app opened on an old place) is simply dropped */
export function restartAt(s, at, g, name, deps) {
  const was = s.pos && { key: s.pos.key, idx: s.pos.idx, pv: (s.to && s.to.pv) || "" };
  const byVoice = (s.how.follow || 0) >= Math.max(s.how.audio || 0, s.how.hand || 0) && s.how.follow > 0;
  s.items = {}; s.order = []; s.from = null; s.to = null; s.pos = null; s.bud = 0;
  if (g !== s.g) { s.g = g; s.ctx = at.ctx || g; s.name = name || ""; }
  if (was && byVoice) note(s, { t: s.start, from: placeRef(was), to: placeRef(at), back: 0, ms: 0, start: 1 });
  step(s, at, deps);
}
/* the next session, from a peek that turned out to be a move */
export function fromSplit(sp, ctx, name, deps) {
  const n = openSession(sp.g, ctx, sp.t0, name);
  n.act = Math.max(0, sp.moved.act);
  for (const m in sp.moved.how) n.how[m] = Math.max(0, sp.moved.how[m]);
  n.bud = HIST.BUDGET_MAX;
  sp.path.forEach(at => step(n, { ...at, n: deps.size(at.key) }, deps));
  return n;
}

/* §14.2 a session worth keeping */
export function keepable(s) {
  if (!s) return false;
  const lines = Object.values(s.items).reduce((a, it) => a + rangeCount(it.r), 0);
  return s.act >= HIST.MIN_MS || lines >= HIST.MIN_LINES && s.act > 0;
}
/* what is stored: the working fields dropped */
function sealed(s) { const { bud, pos, exc, pub, ...rest } = s; return rest; }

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

/* ---------- §14.5 account sync: one record per finished session ----------
   A session's record is the session itself with `w`, when it was last
   written (sealed or restored), or a tombstone { del: when } once removed.
   Merging takes, per id, whichever record is newer; nothing is ever summed,
   so a record seen twice changes nothing. */
export const HSYNC = { KEEP: 200, DEL_DAYS: 120 };
/* merge remote records { id: record } into a store { list, del } (pure) */
export function mergeHist(st, remote, now = Date.now()) {
  const list = st.list.slice(), del = { ...st.del };
  const at = new Map(list.map((s, i) => [s.id, i]));
  let changed = false;
  for (const [id, r] of Object.entries(remote || {})) {
    if (!r || typeof r !== "object") continue;
    const i = at.has(id) ? at.get(id) : -1;
    const mine = i >= 0 ? (list[i].w || list[i].end || 0) : (del[id] || -1);
    if (r.del) {
      if (r.del <= mine) continue;
      if (i >= 0) { list[i] = null; at.delete(id); }
      del[id] = r.del; changed = true;
    } else if (r.id === id && r.start) {
      const w = r.w || r.end || 0;
      if (w <= mine) continue;
      if (i >= 0) list[i] = r; else { list.push(r); at.set(id, list.length - 1); }
      delete del[id]; changed = true;
    }
  }
  const out = list.filter(Boolean).sort((a, b) => b.start - a.start);
  if (out.length > HIST.KEEP) out.length = HIST.KEEP;
  for (const id in del) if (now - del[id] > HSYNC.DEL_DAYS * 864e5) delete del[id];
  return { list: out, del, changed };
}
/* what this device offers the account: the newest sessions and the tombstones */
export function histRecords() {
  const out = {};
  rec.list.slice(0, HSYNC.KEEP).forEach(s => { out[s.id] = s; });
  for (const id in rec.del) out[id] = { del: rec.del[id] };
  const live = liveRecord();
  if (live) { out[live.id] = live; if (!cur.pub) { cur.pub = 1; persist(); } }
  return out;
}
/* §8.7 the session under way goes up too, as it stands: the app may be closed
   on this device long before the session ends here. The next copy, or the
   finished one, is written later (w) and takes its place everywhere */
function liveRecord() {
  if (!cur) return null;
  const s = { ...sealed(cur), act: cur.act + pend, how: { ...cur.how, hand: (cur.how.hand || 0) + pend }, end: pend > 0 ? Math.max(cur.end, lastTick) : cur.end, w: cur.w || cur.end };
  return keepable(s) ? s : null;
}
export function applyHistRecords(remote) {
  Object.values(remote || {}).forEach(moveSession);  // §5.9 written by a device on an older build
  const mine = cur && remote[cur.id];
  if (mine) {                                        // our own session under way, come back: this device has the real one
    remote = { ...remote }; delete remote[cur.id];
    if (mine.del > Math.max(cur.w || 0, cur.end)) { rec.del[cur.id] = mine.del; cur = null; pend = 0; persist(); bus.emit("history"); }   // removed on another device since
  }
  const m = mergeHist({ list: rec.list, del: rec.del }, remote);
  if (!m.changed) return false;
  rec.list = m.list; rec.del = m.del;
  persist(); bus.emit("history");
  return true;
}

/* ---------- the store ---------- */
const KEY = "history-v1";
let rec = ls.get(KEY, null);
if (!rec || !Array.isArray(rec.list)) rec = { list: [], cur: null };
rec.list = rec.list.filter(s => s && s.id && s.start);
rec.del = rec.del && typeof rec.del === "object" ? rec.del : {};
let cur = rec.cur && rec.cur.id ? rec.cur : null;
rec.list.forEach(moveSession); if (cur) moveSession(cur);      // §5.9
if (cur) { cur.bud = cur.bud || 0; cur.how = cur.how || { audio: 0, follow: 0, hand: 0 }; cur.jl = cur.jl || []; }
let saveT = 0;
function persist() { clearTimeout(saveT); saveT = 0; rec.cur = cur; ls.set(KEY, rec); }
function saveSoon() { if (!saveT) saveT = setTimeout(persist, 10e3); }

export function closeCurrent() {
  if (!cur) return;
  commitHand(true);
  let s = cur; cur = null;
  // §14.7 a peek still open when the reading ends: settled now
  const r = s.exc && peekSettle(s, Date.now());
  if (r && r.split) { seal(s); s = fromSplit(r.split, r.split.ctx, nameOf(r.split.g), deps); s.end = Math.max(s.end, s.start + s.act); }
  seal(s);
  persist(); bus.emit("history");
}
function seal(s) {
  const kept = keepable(s);
  if (kept) { delete rec.del[s.id]; rec.list.unshift({ ...sealed(s), w: Date.now() }); if (rec.list.length > HIST.KEEP) rec.list.length = HIST.KEEP; }
  else if (s.pub) rec.del[s.id] = Date.now();        // it went up while under way, and is not history after all
  // §13.10 History's decisions go in the Follow me log too, so a reading that went missing can be traced
  flog("history.close", { kind: s.g, kept: kept ? 1 : 0, readS: Math.round(s.act / 1000), followS: Math.round((s.how.follow || 0) / 1000), lines: Object.values(s.items).reduce((a, it) => a + rangeCount(it.r), 0), jumps: s.jl ? s.jl.length : 0 });
}
/* the sessions, newest first; the one under way (if any) first, marked live */
export function sessions() {
  const out = rec.list.slice();
  const live = cur && { ...sealed(cur), act: cur.act + pend, live: Date.now() - Math.max(cur.end, lastInput) < HIST.GAP_MS };
  if (live && keepable(live)) out.unshift(live);
  return out;
}
/* (from t139) an app that keeps older sittings in a way of its own takes them out of the list by itself, once it has them: no removal, so the account and other devices keep theirs. It sets HIST.KEEP */
export function dropSessions(ids) { rec.list = rec.list.filter(s => !ids.has(s.id)); persist(); }
export const removed = () => rec.del;
export function removeSession(id) {
  if (cur && cur.id === id) { const s = cur; cur = null; if (s.pub) rec.del[id] = Date.now(); persist(); bus.emit("history"); return { s: sealed(s), i: 0 }; }
  const i = rec.list.findIndex(s => s.id === id); if (i < 0) return null;
  const [s] = rec.list.splice(i, 1); rec.del[id] = Date.now(); persist(); bus.emit("history"); return { s, i };
}
export function restoreSession(u) {
  if (!u || rec.list.some(s => s.id === u.s.id)) return;
  delete rec.del[u.s.id];
  rec.list.splice(Math.min(u.i, rec.list.length), 0, { ...u.s, w: Date.now() });
  rec.list.sort((a, b) => b.start - a.start);
  persist(); bus.emit("history");
}
export function clearHistory() {
  const u = { list: rec.list, cur };
  const t = Date.now(); rec.list.forEach(s => { rec.del[s.id] = t; }); if (cur && cur.pub) rec.del[cur.id] = t;
  rec.list = []; cur = null; persist(); bus.emit("history"); return u;
}
export function restoreHistory(u) {
  if (!u) return;
  const have = new Set(rec.list.map(s => s.id));
  const t = Date.now();
  rec.list = rec.list.concat(u.list.filter(s => !have.has(s.id)).map(s => { delete rec.del[s.id]; return { ...s, w: t }; })).sort((a, b) => b.start - a.start);
  if (!cur && u.cur) { cur = u.cur; cur.w = t; delete rec.del[cur.id]; }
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
  cur.end = Math.max(cur.end, ms < pend ? lastInput + ms : Date.now()); cur.w = Date.now();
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
  const it = peekItem(key), l = it && it.lines[idx], no = it && it.hist;      // §14.3 a list shown in parts numbers its panktis over all of them
  return { key, idx: no ? no.at[idx] ?? idx : idx, n: no ? no.n : it ? it.lines.length : 0, pv: l ? previewText(l.text, 6) : "" };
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
const size = key => { const it = peekItem(key); return it ? it.hist ? it.hist.n : it.lines.length : 0; };
const deps = { size, next: k => nextKey(k) };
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
  // §14.2 a long pause starts a new session; §14.7 another kind of reading
  // starts as a peek, and becomes the next session only if it stays
  if (cur && now - cur.end > HIST.GAP_MS) closeCurrent();
  if (cur && !cur.exc && (cur.g !== g || isFar(cur, at, deps)) && falseStart(cur, at, g, deps)) {
    flog("history.restart", { from: cur.pos ? cur.pos.key + ":" + cur.pos.idx : null, to: at.key + ":" + at.idx, kind: g !== cur.g ? g : undefined });
    restartAt(cur, at, g, nameOf(g), deps);
    touchCredit(cur, dt, mode, now); saveSoon(); bus.emit("history"); return;
  }
  if (cur && !cur.exc && (cur.g !== g || isFar(cur, at, deps))) {
    peekStart(cur, at, g, now);
    flog("history.peek", { from: cur.exc.from.key + ":" + cur.exc.from.idx, to: at.key + ":" + at.idx, kind: g !== cur.g ? g : undefined });
    if (g === cur.g) { touchCredit(cur, dt, mode, now); step(cur, at, deps); saveSoon(); return; }
  }
  if (!cur) { cur = openSession(g, at.ctx, now, nameOf(g)); bus.emit("history"); flog("history.open", { kind: g, how: mode, at: at.key + ":" + at.idx }); }
  touchCredit(cur, dt, mode, now);
  if (cur.exc) {
    const r = peekStep(cur, at, g, now, deps);
    if (r === "back") { const j = cur.jl[cur.jl.length - 1]; flog("history.back", { after: Math.round(j.ms / 1000) + " s", from: j.from.key + ":" + j.from.idx, to: j.to.key + ":" + j.to.idx }); }
    else if (r && r.split) {
      flog("history.moved", { to: r.split.g, after: Math.round((now - r.split.t0) / 1000) + " s" });
      const old = cur; commitHand(false); seal(old);
      cur = fromSplit(r.split, r.split.ctx, nameOf(r.split.g), deps); cur.end = now;
      bus.emit("history");
    }
  } else step(cur, at, deps);
  saveSoon();
}
function touchCredit(s, dt, mode, now) {
  s.w = now;
  if (mode === "hand") { pend += dt; s.bud = Math.min(HIST.BUDGET_MAX, s.bud + dt / 1000 / HIST.PACE.hand); }
  else credit(s, dt, mode, now);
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
