/* Follow me (§13, experimental from t44): for reading Gurbani aloud from a
   gutka, a screen or memory, not from the app's audio. The island's mic
   listens all the time; the page finds where the reader is and then
   scrolls and highlights along with them, until the ✕ on the island's
   Listening pill closes it.

   This file is the page side: the microphone, the screen and the island.
   The follower itself knows nothing of the page: keeper.js from t100, which
   keeps its place (its Stayer, from t108, is ReadGurbani's); follower.js, t96 to t99, which it is built on (NEW below:
   either); or followcore.js, the Cracker window they replaced (config.js
   FOLLOWER says which). What only the new one needs is under "the new
   follower"; everything else serves both. */

import { $, bus, rlog } from "./util.js?v=t147";
import { BUILD, FOLLOWER, NEW_FOLLOW as NEW, SEARCH_BASE } from "./config.js?v=t147";
import { player } from "./audio.js?v=t147";
import { getItem, peekItem, nextKey, emptyMark } from "./data.js?v=t147";
import { hasItem, lineEl, ensureItem, lineAtY, vh, stream, nextIn } from "./stream.js?v=t147";
import { follow as camFollow, trackerReset, stopGlide, softGlides, steady, lowered, reduced, zone } from "./camera.js?v=t147";
import * as E from "./engine.js?v=t147";
import { searchPlaces, warmSearch, searchMicStop } from "./search.js?v=t147";
import { FollowCore, textKey } from "./followcore.js?v=t147";
import { Follower, Ear } from "./follower.js?v=t147";
import { Keeper, Stayer } from "./keeper.js?v=t147";
import { openSearch, searchAway, restSearch } from "./fmsearch.js?v=t147";
import { activeCtx } from "./store.js?v=t147";
import { soundBegin, soundWord, soundEnd } from "./fmsound.js?v=t147";
import { flog } from "./fmlog.js?v=t147";

let SR = window.SpeechRecognition || window.webkitSpeechRecognition;
export const fmAvailable = !!SR;
/* §11.4 the self-check's made-up reader speaks in place of the microphone; null gives it back */
export function fmListenWith(Rec) { SR = Rec || window.SpeechRecognition || window.webkitSpeechRecognition; }
const body = document.body;
const HOLD_MS = 1200;                     // §13.6 the hand's hold, as in §6.3

let on = false, core = null, fol = null, recog = null, tickT = 0, phase = "off";
let recogState = {}, lastFinal = {}, lastFeedAt = 0;
let pos = null, painted = { line: null, said: [], next: null };
let handUntil = 0, handDown = false, heldPos = null, arriving = 0, opening = false;

/* §9.1-style lazy vendor load: the Cracker aligner, unedited */
let alignerP = null;
function loadAligner() {
  if (window.CrackerAligner) return Promise.resolve();
  if (alignerP) return alignerP;
  alignerP = new Promise((res, rej) => { const s = document.createElement("script"); s.src = "vendor/cracker-aligner.js?v=" + BUILD; s.onload = res; s.onerror = rej; document.head.appendChild(s); })
    .catch(e => { alignerP = null; throw e; });
  return alignerP;
}

function near() { return E.viewedItemKey() || (pos && pos.key) || null; }
/* §13.2 the pankti heard, in the item the reader is already in: a Bani's line
   is also on its Ang, and Sohila closes Rehras, so a hit elsewhere is moved
   to the same text here (nearest the last place) when here has it */
async function twin(pick) {
  const ctx = activeCtx(), homes = [];
  const add = k => { if (k && !homes.includes(k)) homes.push(k); };
  add(pos && pos.key); add(E.viewedItemKey());
  if (ctx.startsWith("bani:")) add("b:" + ctx.slice(5));
  if (homes.includes(pick.key)) return null;
  const want = textKey(pick.text); if (!want) return null;
  for (const k of homes) {
    const it = peekItem(k) || await getItem(k).catch(() => null);
    if (!it) continue;
    let best = -1;
    const from = pos && pos.key === k ? pos.li : 0;
    it.lines.forEach((l, i) => { if (textKey(l.text) === want && (best < 0 || Math.abs(i - from) < Math.abs(best - from))) best = i; });
    if (best >= 0) return { key: k, li: best };
  }
  return null;
}

/* ---------- start / stop ---------- */
export async function start() {
  if (on) return;
  if (!SR) { bus.emit("toast", "Follow me needs a browser that can listen, such as Chrome."); return; }
  if (!player.paused) player.pause();          // §13.7 the app's own audio and the mic never run together
  searchMicStop();
  on = true; setPhase("search"); paintBtn();
  bus.emit("fm", { on: true, phase });
  if (NEW) { if (AWAY) warmAudio(); startNew(); return; }
  try { await loadAligner(); } catch { failStart("Follow me couldn't load — check your connection and try again."); return; }
  if (!on) return;
  const A = window.CrackerAligner;
  core = new FollowCore({
    Tracker: A.Tracker, foldWord: A.foldWord, sim: A.sim,
    search: t => searchPlaces(t),
    getItem: k => getItem(k).catch(() => null),
    nextKey, near, twin, now: listenNow,
    onPos: p => show(p), onPhase: p => { setPhase(p); },
    log: flog,
  });
  core.start();
  warmSearch();
  trackerReset();
  startRecog();
  tickT = setInterval(() => { core && core.tick(); watchMic(); }, 1000);
  flog("start", { near: near(), view: E.viewedItemKey(), online: navigator.onLine, build: BUILD });
}
export function stop(reason) {
  if (!on) return;
  on = false;
  clearInterval(tickT); tickT = 0;
  stopRecog();
  if (core) { core.stop(); core = null; }
  if (fol) stopNew();
  soundEnd();
  clearPaint(); pos = null; heldPos = null; lastAt = null;
  bus.emit("fm:at", null);
  if (playSince) { playSince = 0; body.classList.remove("fm-playing"); }
  setPhase("off"); paintBtn();
  E.scheduleViewSave();
  bus.emit("fm", { on: false, phase });
  flog("stop", { why: reason || "close", at: lastAt });
}
function failStart(msg) { bus.emit("toast", msg); stop("fail"); }

function setPhase(p) {
  if (phase === p) return;
  phase = p;
  body.classList.toggle("fm-on", p !== "off");
  body.classList.toggle("fm-following", p === "follow");
  paintBtn();
  if (on) bus.emit("fm", { on: true, phase: p });
}

/* ---------- the microphone ----------
   Cracker's stable-word feeding: an interim transcript is a forecast that
   keeps changing, so a word goes to the follower only once two snapshots
   in a row agree on it; the rest lands when the result is final, and a
   final delivered twice feeds nothing (§13.3).

   §13.9 The browser's speech service ends a session on its own: after a
   silence, after about a minute, and every few minutes with a "network"
   error even on a good connection. None of that stops Follow me: the mic
   restarts quietly, sooner the first time and backing off after repeated
   failures, the window and the place kept. Only a mic that is blocked or
   missing stops it at once; a service that keeps failing with no word heard
   in between stops it after RETRY_MAX tries, with a notice. Offline, it
   waits for the connection to come back. The time the mic is down does
   not count toward the quiet that drops the window (13.4). */
const RETRY_MAX = 14;                      // failed restarts in a row, no word heard (about 1½ minutes of trying), before giving up
const BACKOFF = [250, 600, 1200, 2500, 4000, 6000, 8000, 10000];
const FATAL = { "not-allowed": "The microphone is blocked for this site — allow it, then tap Follow me again.",
  "service-not-allowed": "The microphone is blocked for this site — allow it, then tap Follow me again.",
  "audio-capture": "No microphone found — check the device's mic, then tap Follow me again.",
  "language-not-supported": "This browser can't listen in Punjabi — try Chrome." };
let fails = 0, retryT = 0, live = false, downMs = 0, downSince = 0, heardAt = 0, playMs = 0, playSince = 0;
const MUTE_MS = 40000;                     // a live mic with no result this long may have gone deaf: restart it
const WAKE_MS = 3500, WAKE_AGE = 15000;      // from t120, follower 4: in full flow a silence is nearly always the service's, so its mic starts anew this soon; once for each silence, and never one just started
let woken = false;
/* §13.9 now and then the speech service keeps the session open but stops
   sending anything: restart a mic that has been live and silent this long */
function watchMic() {
  if (AWAY && on && live && recog && !playSince && fol && fol.flow && fol.flow() > 0.25) {
    const n = Date.now(), quiet = n - heardAt;
    if (!woken && quiet >= WAKE_MS && n - (recog.__on || n) >= WAKE_AGE) { woken = true; flog("mic.wake", { silentMs: quiet }); heardAt = n; const r = recog; try { r.abort ? r.abort() : r.stop(); } catch {} return; }
  }
  if (on && live && recog && Date.now() - heardAt > MUTE_MS) {
    flog("mic.mute", { silentMs: Date.now() - heardAt });
    const r = recog; heardAt = Date.now();
    try { r.abort ? r.abort() : r.stop(); } catch {}          // its onend reopens it, no failure counted
  }
}
/* §13.9 the speech service ends a session after about five minutes wherever the
   reader is: end it ourselves a little sooner, in a breath, so no words are lost */
const RENEW_MS = 240000, BREATH_MS = 900, REST_MS = 2600, RENEW_BY = 40000;      // from t112, follower 4: at a rest of theirs, the longer the sooner it is, for a second of nothing comes in the middle of reading too
function renewMic() {
  if (!on || !live || !recog || playSince || Date.now() - (recog.__on || Date.now()) < RENEW_MS || Date.now() - heardAt < (AWAY ? Math.max(BREATH_MS, REST_MS - (REST_MS - BREATH_MS) * (Date.now() - recog.__on - RENEW_MS) / RENEW_BY) : BREATH_MS)) return;
  flog("mic.renew", {}); const r = recog; r.__on = Date.now(); try { r.stop(); } catch {}
}
/* the follower's clock: wall time minus the time the mic was down and the
   time the app's own audio played (13.7) */
function listenNow() { const n = Date.now(); return n - downMs - (downSince ? n - downSince : 0) - playMs - (playSince ? n - playSince : 0); }
function micDown() { if (!downSince) downSince = Date.now(); live = false; ears(false); bus.emit("fm:mic", { live: false, online: navigator.onLine !== false, fails }); }
const ears = (v, failed) => { if (fol && fol.ears) fol.ears(v, nowS(), failed); };      // follower 4 (13.3): a time nobody listened is not the reader's pause
function micUp() { if (downSince) { downMs += Date.now() - downSince; downSince = 0; } live = true; ears(true); paintBtn(); bus.emit("fm:mic", { live: true, online: navigator.onLine !== false, fails }); }
function startRecog() {
  fails = 0; downMs = 0; downSince = Date.now(); playMs = 0; playSince = 0;
  openRecog();
}
function openRecog() {
  clearTimeout(retryT); retryT = 0;
  if (!on) return;
  recogState = {}; lastFinal = {};
  const r = recog = new SR();
  r.lang = "pa-IN"; r.continuous = true; r.interimResults = true; r.maxAlternatives = 1;
  r.onstart = () => { if (recog === r) { const down = downSince ? Date.now() - downSince : 0; flog("mic.on", { downMs: down, fails }); heardAt = r.__on = Date.now(); micUp(); if (fol) { newSession(down); soundBegin(() => { if (recog) try { recog.abort(); } catch {} }); } } };
  if (fol) r.onspeechstart = () => { if (recog === r && fol) { fol.speech(); flog("speech", {}); if (!playSince && Date.now() >= hushUntil) bus.emit("fm:speech", { on: true, t: Date.now() }); } };
  if (fol) for (const e of ["soundstart", "speechend", "soundend"]) r["on" + e] = () => { if (recog === r) { flog("ear", { e }); if (e === "speechend" && !playSince && Date.now() >= hushUntil) bus.emit("fm:speech", { on: false, t: Date.now() }); } };      // logged only, to learn whether they tell a pause
  r.onresult = ev => {
    if (recog !== r) return;
    heardAt = Date.now(); woken = false;
    if (fol) { for (let i = ev.resultIndex; i < ev.results.length; i++) if (ev.results[i][0].transcript.trim()) fails = 0; soundWord(); hearNew(ev); return; }
    for (let i = ev.resultIndex; i < ev.results.length; i++) {
      const tr = ev.results[i][0].transcript.trim();
      if (tr) { fails = 0; if (ev.results[i].isFinal && lastFinal[i] !== tr) flog("heard", tr); feedStable(i, tr, ev.results[i].isFinal); }
    }
  };
  r.onerror = ev => {
    if (recog !== r) return;
    if (FATAL[ev.error]) { flog("mic.error", { err: ev.error, fatal: 1 }); bus.emit("toast", FATAL[ev.error]); stop("mic:" + ev.error); return; }
    if (ev.error !== "no-speech" && ev.error !== "aborted") fails++, ears(false, true);   // silence is not a failure
    flog("mic.error", { err: ev.error, fails });
  };
  r.onend = () => { if (recog === r) { if (fol) settle(); flog("mic.off", { liveMs: Date.now() - (r.__t || Date.now()) }); micDown(); reopen(); } };
  r.__t = Date.now();
  try { r.start(); } catch (e) { flog("mic.error", { err: "start: " + String(e && e.message || e) }); micDown(); fails++; reopen(); }
}
function reopen() {
  if (!on || retryT) return;
  if (fails >= RETRY_MAX) {
    flog("mic.gaveUp", { fails });
    bus.emit("toast", "Follow me keeps losing the speech service — check the connection, then tap Follow me again.");
    stop("mic:gave-up"); return;
  }
  paintBtn();
  if (navigator.onLine === false) { flog("mic.offline", {}); window.addEventListener("online", onOnline); return; }
  const wait = fails ? BACKOFF[Math.min(fails - 1, BACKOFF.length - 1)] : 0;
  if (fails) flog("mic.retry", { inMs: wait, fails });
  retryT = setTimeout(openRecog, wait);
}
function onOnline() { window.removeEventListener("online", onOnline); flog("mic.online", {}); if (on && !live && !retryT) { fails = 0; openRecog(); } }
function stopRecog() {
  clearTimeout(retryT); retryT = 0; window.removeEventListener("online", onOnline);
  live = false; downSince = 0;
  if (recog) { const r = recog; recog = null; r.onend = null; r.onerror = null; r.onresult = null; try { r.abort ? r.abort() : r.stop(); } catch {} }
}
function feedStable(i, tr, isFinal) {
  const ws = tr.split(/\s+/);
  if (isFinal && lastFinal[i] === tr) { delete recogState[i]; return; }
  const st = recogState[i] || (recogState[i] = { last: [], fed: 0 });
  if (isFinal) {
    ws.slice(st.fed).forEach(hear);
    lastFinal[i] = tr; delete recogState[i];
  } else {
    let stable = 0;
    while (stable < st.last.length && stable < ws.length && st.last[stable] === ws[stable]) stable++;
    if (stable > st.fed) { ws.slice(st.fed, stable).forEach(hear); st.fed = stable; }
    st.last = ws;
  }
}
function hear(w) {
  if (!core) return;
  const now = Date.now(), pause = lastFeedAt && now - lastFeedAt > 1000;
  // §13.7, §13.11 the app's own voice (the audio playing, a tapped word) is not the reader
  if (playSince || now < hushUntil) { flog("word.hushed", { w }); return; }
  if (lastFeedAt && now - lastFeedAt > 1500) core.gap(now - lastFeedAt);      // Cracker's grace for words arriving late (13.3)
  lastFeedAt = now;
  core.heard(w, pause);
}

/* ---------- the new follower (§13.3) ----------
   The speech service's results go through the Ear (which words are settled,
   which are still a guess) to the Follower, all of them at once; a frame
   loop asks it where the reader is now and shows that. */
const KEEP = NEW && FOLLOWER >= 3, AWAY = NEW && FOLLOWER > 3;      // AWAY (from t110): a hand that scrolls takes the page until it is given back, and a tapped word is the reader's place
const lulls = [];                         // what this reader's silences have been, for as long as the app is open (13.3)
let ear = null, muted = 0, openN = 0, frame = 0, hereAt = "", shownAt = "", shownFrame = 0;
const nowS = () => { const n = Date.now(); return (n - playMs - (playSince ? n - playSince : 0)) / 1000; };
function nearPlace() {
  if (pos) return { key: pos.key, li: pos.li };
  const a = lineAtY(E.readingY()); return a ? { key: a.key, li: a.idx } : null;
}
/* §13.2 the first and last lines on the screen: where a reader most likely begins */
let viewAt = 0, viewIs = null;
function viewNow() {
  const n = performance.now(); if (viewIs && n - viewAt < 250) return viewIs; viewAt = n;
  const a = lineAtY(70), b = lineAtY(vh() - 110); return viewIs = a && b ? { from: { key: a.key, li: a.idx }, to: { key: b.key, li: b.idx } } : null;
}
/* §13.2 the text there is: all of Gurbani; or, when the page holds some lines alone (stream.only, from t125), those lines, going on into their own beginning */
const NONE = { text: "", words: [] }; let cutOf = new Map(), cutBy = null;
async function textOf(k) {
  const it = await getItem(k).catch(() => null), P = AWAY && stream.only; if (!it || !P) return it; if (cutBy !== P) { cutBy = P; cutOf = new Map(); }
  if (!cutOf.has(k)) { const p = P.find(x => x.key === k); cutOf.set(k, p ? { ...it, lines: it.lines.map((l, i) => i >= p.from && i <= p.to ? l : NONE) } : null); } return cutOf.get(k);
}
const alone = () => { const P = AWAY && stream.only; return P ? { parts: P, key: P[0].key, li: P[0].from } : null; }, holds = p => { const P = AWAY && stream.only; return !P || P.some(x => x.key === p.key && p.li >= x.from && p.li <= x.to); };
/* the page is to hold another text (false), and holds it (true): the follower lets go of the old one, and begins on the new one as when it is opened */
bus.on("fm:text", ready => {
  if (!AWAY || !on || !fol) return; flog("text", { ready: ready ? 1 : 0, of: stream.only ? stream.only[0].key + ":" + stream.only[0].from : "all" });
  if (ready) { muted = openN; fol.start(); return; }
  if (fol.kept && fol.place) stoppedAt = { key: fol.place.key, li: fol.place.li, tok: fol.place.tok }; fol.stop(); offerPlace(null); clearPaint(); pos = heldPos = lastAt = null; unheld(); unquote(); hereAt = shownAt = ""; viewIs = null; handAway(false); stopGlide(); setPhase("search"); bus.emit("fm:at", null);
});
async function startNew() {
  viewIs = null;
  playMs = 0; playSince = 0; muted = openN = 0; hereAt = ""; shownAt = "";
  ear = new Ear(); softGlides(true); trackerReset();
  const away = openSearch(new URL(SEARCH_BASE, location.href).href, BUILD); if (!away) warmSearch();
  const f = fol = new (KEEP ? FOLLOWER > 3 ? Stayer : Keeper : Follower)({ lulls, onOffer: offerPlace, search: t => alone() ? Promise.resolve([]) : searchAway(t, searchPlaces), getItem: textOf, nextKey: k => nextIn(k) || (AWAY && stream.only ? stream.only[0].key : null), alone, near: nearPlace, view: viewNow, stopped: () => stoppedAt && holds(stoppedAt) ? stoppedAt : null, now: nowS, onPhase: p => { if (p === "off") return; setPhase(p); if (p === "search") bus.emit("fm:at", null); }, log: (e, d) => { flog(e, d); if (e === "aside" || e === "sings" || e === "jaap") bus.emit("fm:" + e, d); } });      // from t133: an app may note a hukam by them, from t140 show what is sung (§13.3)
  flog("start", { near: nearPlace(), view: E.viewedItemKey(), online: navigator.onLine, build: BUILD, follower: FOLLOWER, thread: away });
  startRecog();
  tickT = setInterval(() => { if (fol) fol.tick(); if (quote) quote.tick(); watchMic(); renewMic(); }, 1000);
  frame = requestAnimationFrame(look);
  await f.start();
}
/* §13.3 where the reader was when Follow me was closed: opened again, it begins from there (while the app is open) */
let stoppedAt = null;
function stopNew() { unquote(); if (fol.kept && fol.place) stoppedAt = { key: fol.place.key, li: fol.place.li, tok: fol.place.tok }; fol.stop(); fol = null; ear = null; cancelAnimationFrame(frame); frame = 0; unheld(); softGlides(false); stopGlide(); restSearch(); body.classList.remove("fm-unsure"); }
function newSession(downMs) { ear.reset(); muted = openN = 0; if (nowS() - fol.lastT < downMs / 1000 + 1.5) fol.lost(downMs / 1000); }
function lineLeft(f) {
  const p = f && f.place, S = f && f.S; if (!p || !S) return 0;
  let n = 0;
  for (let i = p.i + 1; i < p.seg.end && S[i].key === p.key && S[i].li === p.li; i++) if (!S[i].opt) n++;
  return n;
}
function hearNew(ev) {
  const res = new Array(ev.results.length);
  let anyFinal = false;
  for (let i = ev.resultIndex; i < ev.results.length; i++) { const x = ev.results[i], t = x[0].transcript.trim(); res[i] = { text: t, final: x.isFinal, conf: x[0].confidence }; if (t) { if (x.isFinal) anyFinal = true; flog("res", { i, t, f: x.isFinal ? 1 : undefined, c: x[0].confidence ? +x[0].confidence.toFixed(2) : undefined }); } }      // §13.10 all of it, so a reading can be played to the follower again
  let { done, open } = ear.take(res, ev.resultIndex, nowS());
  openN = open.length;
  // §13.7, §13.11 the app's own voice is not the reader: those words are left out, now and when they settle
  if (playSince || Date.now() < hushUntil) { muted = open.length; return; }
  if (muted) { const d = Math.min(muted, done.length); done = done.slice(d); muted -= d; open = open.slice(Math.min(muted, open.length)); if (!open.length && !done.length) return; }
  const was = fol.lastT; fol.hear(done, open); quoted(done, open);
  const changed = fol.lastT !== was;
  if (changed) beat();
  if (changed || done.length || open.length) bus.emit("fm:heard", { t: Date.now(), phase, kept: !!fol.kept, key: fol.place ? fol.place.key : null, idx: fol.place ? fol.place.li : -1, left: lineLeft(fol), pace: fol.pace || 2, final: anyFinal && !open.length, changed, flow: fol.flow ? fol.flow() : 0, aside: fol.asideWas || "", sings: !!(fol.sings && fol.sings()) });
}
/* §13.4 heard clearly somewhere else while the reader's place waits: ui.js offers it on the app's place card; never taken without a tap */
const offerPlace = o => bus.emit("fm:offer", o ? { key: o.key, li: o.li, here: !!o.here, take: () => { if (fol) { flog("offer.tap", { at: o.at }); fol.take(); } } } : null);
/* a guess with nothing more to come is as settled as it will be */
function settle() { if (fol && fol.open.length) { const W = fol.open.map(s => s.w); fol.hear(W, []); quoted(W, []); } }
/* §13.15 a Pramaan (from t141): once a Shabad alone on the page is being sung, a second follower hears the same words with all of Gurbani as its text, and says which pankti of another Shabad is sung
   (`fm:pramaan`). The place, the page and what is offered know nothing of it. It is fetched when it is first needed. Jaap and Fateh are none (jaap.js) */
let quote = null, quoteN = 0;
function quoted(done, open) {
  const A = AWAY && fol && alone(); if (!A) { if (quote) unquote(); return; }
  if (!quote && fol.sings()) { const my = ++quoteN; quote = { hears() {}, tick() {}, stop() {}, shows() {} }; import("./pramaan.js?v=t147").then(async m => {
    if (my !== quoteN || !fol) return; const own = holds, q = new m.Pramaan({ search: t => searchAway(t, searchPlaces), getItem: k => getItem(k).catch(() => null), nextKey, near: nearPlace, now: nowS, log: flog, own: (key, li) => own({ key, li }),
      onShow: x => bus.emit("fm:pramaan", x ? { key: x.key, idx: x.li, more: x.more } : null) }); await q.start(); if (my === quoteN) quote = q; }).catch(e => { flog("pramaan.fail", { err: String(e && e.message || e) }); }); return; }
  if (quote) { const s = fol.now(); quote.hears(done, open, nowS(), s && !fol.asideWas ? s.out : fol.asideWas ? 0 : 1, fol.asideWas ? 0 : fol.sings() ? fol.sure : 1); }
}
function unquote() { quoteN++; if (quote) quote.stop(); quote = null; bus.emit("fm:pramaan", null); }
/* each word heard shows at once as a beat of the pill's dot, before there is a place to show */
const still = window.matchMedia ? matchMedia("(prefers-reduced-motion: reduce)") : { matches: false }; let beatAt = 0;
function beat() {
  const b = $("followBtn"), d = b && b.querySelector(".fm-dot"), n = performance.now(); if (!d || !d.animate || still.matches || n - beatAt < 160) return; beatAt = n;
  d.animate([{ transform: "scale(1.75)", opacity: 1 }, { transform: "scale(1)", opacity: 1 }], { duration: 320, easing: "cubic-bezier(.2,.7,.3,1)" });
}
function look(t) {
  frame = on && fol ? requestAnimationFrame(look) : 0; if (!frame || t - shownFrame < 30) return; shownFrame = t;
  if (playSince) return;
  const p = fol.at(); if (!p) return;
  const unsure = phase !== "follow" || !KEEP && p.out > 0.5; if (body.classList.contains("fm-unsure") !== unsure) body.classList.toggle("fm-unsure", unsure);
  if (AWAY) comesBack(p);
  if (AWAY && p.heard) { const h = p.heard.key + ":" + p.heard.li; if (h !== hereAt) { hereAt = h; bus.emit("fm:at", { key: p.heard.key, idx: p.heard.li, held: held ? 1 : undefined }); } }      // §13.5 the pankti last heard, at once: what is dimmed goes by it
  const at = p.key + ":" + p.li + "." + p.tok; const same = at === shownAt && !p.moved; shownAt = at; if (!same) showNew(p); if (AWAY) wordLight(p);
  if (handOff && !handDown && Date.now() >= handUntil && inBand()) fmBack();      // the light is where the page would hold it: nothing to go back to
  if (held && !reduced() && !opening && !handHeld()) steady(held.key, held.li, held.tok, held.part, false, held.stay, p.fast);
  else if (KEEP && !reduced() && !opening && !handHeld()) steady(p.key, p.li, p.tok, p.part, p.moved, AWAY ? p.heard : null, p.fast);      // §13.6 the page at the reader's pace
}
/* Kirtan (from t126; §13.3, §13.6): the pankti they come back to is held. Left for another and come back to, it is lit where it stands, the app shows it over the page (`fm:refrain`), and the page
   itself waits at the pankti sung before it (`held`). The first time they come back the page goes there, as ever: it is held from when they leave it again. A refrain of two panktis (from t127) is one refrain:
   both are held, and when the second joins the page stays where it is */
let held = null, last = null, refAt = "", refSaid = "";
function comesBack(p) {
  if (stream.pins && stream.only) { pinned(p, stream.pins); return; } if (byHand) unheld();
  const R = fol.refrain ? fol.refrain() : null, k = R ? R.k : "", M = R && R.mate, on = (x, a) => !!x && !!a && x.key === a.key && x.li === a.li, by = a => on(p, a) && on(p.heard || p, a); if (k !== refAt) { refAt = k; last = null; }
  const now = by(R) ? R : by(M) ? M : null; if (R && !now) last = { key: p.key, li: p.li, tok: p.tok, part: p.part, stay: p.heard }; held = now ? last : null;
  const from = now && fol.since ? fol.since(now) : 0, say = last ? k + "+" + (M ? M.k : "") + (now ? " " + now.k + "." + from : "") : ""; if (say !== refSaid) { refSaid = say; bus.emit("fm:refrain", say ? { key: R.key, idx: R.li, on: !!now, with: M ? { key: M.key, idx: M.li } : null, at: now ? { key: now.key, idx: now.li, from } : null } : null); }
}
/* …and those pinned by hand (from t129; §13.3, §13.6): none is found beside them. The page waits till another is heard, unless the pinned one is come to in the text's own order */
let byHand = false;
function pinned(p, P) {
  if (!byHand) { unheld(); byHand = true; } const h = p.heard || p, lit = P.find(x => x.key === p.key && x.idx === p.li) || null, said = P.find(x => x.key === h.key && x.idx === h.li) || null, now = said && (said === lit || held) ? said : null;
  const next = now && last && (last.key === now.key ? now.idx - last.li >= 0 && now.idx - last.li < 3 : nextIn(last.key) === now.key && now.idx < 2);
  if (!now || next || !last) { if (!lit || next) last = { key: p.key, li: p.li, tok: p.tok, part: p.part, stay: p.heard }; held = null; } else held = last;
  const from = now && fol.since ? fol.since({ key: now.key, li: now.idx }) : 0, say = "hand" + (now ? " " + now.key + ":" + now.idx + "." + from + (held ? "+" : "") : ""); if (say !== refSaid) { refSaid = say; bus.emit("fm:refrain", { hand: true, on: !!held, at: now && { ...now, from } }); }
}
function unheld() { byHand = false; held = last = null; refAt = ""; if (refSaid) { refSaid = ""; bus.emit("fm:refrain", null); } }
async function showNew(p) {
  const h = p.heard, line = p.key + ":" + p.li, said = []; for (let i = 0; i < p.tok; i++) said.push(i);
  bus.emit("fm:at", { key: h.key, idx: h.li, held: held ? 1 : undefined });             // §14.3 the pankti heard, not the one the light has run on to
  if (line !== lastAt || p.moved) {
    if (p.moved) { lockAt = line; headOk = false; } else if (line !== lockAt && p.out < 0.3) headOk = true;
    const moved = headOk && p.out < 0.3 && E.fmHead(p.key, p.li);   // the lit line: what the page is centred on, so Recenter never shows for the word just gone
    flog("place", { at: h.key + ":" + h.li, shown: shownAt, moved: p.moved || undefined, sure: +p.sure.toFixed(2), pace: +p.pace.toFixed(1), hand: handHeld() ? 1 : undefined, head: moved ? 1 : undefined });
    lastAt = line;
  }
  const q = pos = { key: p.key, li: p.li, tok: p.tok, said, arrive: p.moved, mode: "following", takes: Math.max(0.16, Math.min(1.3, p.takes)) };
  if (p.moved && handOff && !held && !onScreen(painted.line) && onScreen(lineEl(p.key, p.li))) handAway(false);      // they read on where they went: the page is with them again
  if (handHeld()) { heldPos = q; paint(q); return; }         // the light goes on under the reader's hand; only the page waits
  await place(q);
}

/* ---------- the screen ---------- */
let lastAt = null, lockAt = null, headOk = false;
async function show(p) {
  if (!on) return;
  bus.emit("fm:at", p ? { key: p.key, idx: p.li } : null);   // §14.3 History counts the pankti being read
  if (!p) { pos = null; clearPaint(); return; }      // dropped: the screen stays where it is (§13.4)
  const at = p.key + ":" + p.li;
  if (at !== lastAt || p.arrive) {
    // §13.6 the head follows once the reader has been followed through a line from where it locked
    if (p.arrive) { lockAt = at; headOk = false; }
    else if (at !== lockAt && p.mode !== "diverged") headOk = true;
    const moved = headOk && p.mode !== "diverged" && E.fmHead(p.key, p.li);
    flog("place", { at, tok: p.tok, said: p.said.length, mode: p.mode, arrive: p.arrive || undefined, hand: handHeld() ? 1 : undefined, head: moved ? 1 : undefined });
    lastAt = at;
  }
  pos = p;
  if (handHeld()) { heldPos = p; return; }
  await place(p);
}
async function place(p) {
  const my = ++arriving; if (held) { paint(p); E.scheduleViewSave(); return; }      // the page stays with the pankti before
  if (!hasItem(p.key) || !lineEl(p.key, p.li)) {
    // the next Ang or Bani just past the stream's end: grow the stream
    if (opening) return;                            // an arrival is under way: it places the newest position
    if (!(await ensureItem(p.key))) {
      // somewhere else entirely: arrive there like a search hit (§7.6)
      opening = true;
      flog("arrive.far", { at: p.key + ":" + p.li, from: E.viewedItemKey() });
      try { await E.fmArrive(p.key, p.li); } finally { opening = false; }
      trackerReset();
      if (on && pos && pos !== p) { place(pos); return; }
    }
    if (my !== arriving || !on || pos !== p) return;
  }
  paint(p);
  const w = wordIndexAt(p.key, p.li, p.tok);
  if (!KEEP || reduced()) camFollow(p.key, p.li, w);
  E.scheduleViewSave();
}
/* the token's span → its data-w (timed words), else −1 (the line is placed, not the row) */
function tokEls(key, li) { const el = lineEl(key, li); return el ? el.querySelectorAll(":scope > .w, :scope > .p") : []; }
function wordIndexAt(key, li, tok) {
  if (tok < 0) return -1;
  const s = tokEls(key, li)[tok];
  return s && s.dataset.w != null ? +s.dataset.w : -1;
}
/* §13.5 the reader's line holds the highlight band; the words of it
   already said step back; the next word to say carries a soft underline */
function paint(p) {
  const lineE = lineEl(p.key, p.li);
  if (painted.line !== lineE) { painted.line && painted.line.classList.remove("fm-line"); lineE && lineE.classList.add("fm-line"); painted.line = lineE; }
  const toks = tokEls(p.key, p.li);
  const said = new Set(p.said);
  const nowSaid = [];
  toks.forEach((s, i) => { if (said.has(i)) nowSaid.push(s); });
  painted.said.forEach(s => { if (!nowSaid.includes(s)) s.classList.remove("fm-said"); });
  nowSaid.forEach(s => s.classList.add("fm-said"));
  painted.said = nowSaid;
  const nx = p.tok >= 0 ? toks[p.tok] || null : null, lit = NEW ? "fm-now" : "fm-next";
  if (AWAY) painted.next = nx;      // where the light is, for the page: the word lit goes by what was heard (wordLight)
  else if (painted.next !== nx) { painted.next && painted.next.classList.remove(lit); if (nx) { if (NEW) nx.style.setProperty("--fm-t", (p.takes || 0.4).toFixed(2) + "s"); nx.classList.add(lit); } painted.next = nx; }
}
/* §13.5 the word lit goes by what was heard (from t122, follower 4), and waits with the reader; the light that goes on at their pace moves the page */
let wordAt = "", wordEl = null;
function wordLight(p) {
  const w = p.word || p, k = w.key + ":" + w.li + "." + w.tok; if (k === wordAt && wordEl && wordEl.isConnected) return; const el = tokEls(w.key, w.li)[w.tok] || null; wordAt = k; if (el === wordEl) return;
  if (wordEl) wordEl.classList.remove("fm-now"); if (wordEl = el) { el.style.setProperty("--fm-t", Math.max(0.16, Math.min(1.3, (p.word ? w.u / p.pace : p.takes) || 0.4)).toFixed(2) + "s"); el.classList.add("fm-now"); }
}
function clearPaint() {
  painted.line && painted.line.classList.remove("fm-line");
  painted.said.forEach(s => s.classList.remove("fm-said"));
  painted.next && painted.next.classList.remove("fm-next", "fm-now"); if (wordEl) { wordEl.classList.remove("fm-now"); wordEl = null; }
  painted = { line: null, said: [], next: null };
}
/* a re-rendered stream (layout, font, a prepend's re-render) drops the classes: paint again */
bus.on("stream:changed", () => { if (on && pos && painted.line && !painted.line.isConnected) { painted = { line: null, said: [], next: null }; paint(pos); } });

/* §13.6 the reader's hand: while a finger is on the page or it is moving,
   the camera holds; once still for HOLD_MS it follows again, from wherever
   the voice is by then */
function handHeld() { return handDown || handOff || parked || Date.now() < handUntil; }
/* the page is not seen at all (another screen of an app over it, from t113: `fm:hold`): following goes on, the page waits as it does for a hand, and glides to the place when it is seen again */
let parked = false;
bus.on("fm:hold", v => { if (parked === !!v) return; parked = !!v; if (parked) { if (on) stopGlide(); } else if (on && !handHeld() && heldPos) { const p = heldPos; heldPos = null; if (p === pos) place(p); } });
/* from t110 (follower 4): a hand that scrolls the light out of the reading band takes the page. Following goes on and keeps its place; the page comes
   back when it is asked to (fmBack: Recenter, §6.3), when they tap a word, when they are heard reading where they went, or when the light is in the
   band again. From t111 it is the page that is looked at, not the finger: a thumb that slips, a swipe over the bars or from the screen's edge, a
   nudge of less than a row, or a scroll before there is a light takes nothing */
let handOff = false, base = null;
const light = () => held ? tokEls(held.key, held.li)[held.tok] || lineEl(held.key, held.li) : painted.next || painted.line;
function inBand() { const el = light(); if (!el || !el.isConnected) return false; const z = zone(), t = el.getBoundingClientRect().top; return t > z.top - 0.9 * z.lh && t < z.top + 2.4 * z.lh + lowered(); }
function handStart() { const el = held ? lineEl(held.key, held.li) : painted.line; base = AWAY && on && !playSince && !handOff && el && el.isConnected ? { el, top: el.getBoundingClientRect().top } : null; }
function handMoves() { if (!base || handOff || !on || playSince || !handDown && Date.now() >= handUntil) return; if (base.el.isConnected && Math.abs(base.el.getBoundingClientRect().top - base.top) < zone().lh) return; if (!inBand()) handAway(true); }
function handAway(v) { if (handOff === v) return; handOff = v; base = null; flog(v ? "hand.off" : "hand.back", {}); bus.emit("fm:hand", v); }
const onScreen = el => { if (!el || !el.isConnected) return false; const r = el.getBoundingClientRect(); return r.bottom > 60 && r.top < vh() - 100; };
export const fmTakes = AWAY;
export function fmBack() {
  handAway(false); handUntil = 0; clearTimeout(touched.t); const p = heldPos || pos; heldPos = null; if (!on || !p) return false;
  E.fmHead(p.key, p.li); place(p); return true;
}
function touched() {
  if (!on) return;
  if (!handHeld()) flog("hand.hold", {});
  handUntil = Date.now() + HOLD_MS; stopGlide();
  clearTimeout(touched.t);
  touched.t = setTimeout(() => { if (on && !handHeld()) flog("hand.free", { follows: heldPos ? heldPos.key + ":" + heldPos.li : null }); if (on && !handHeld() && heldPos) { const p = heldPos; heldPos = null; if (p === pos) place(p); } }, HOLD_MS + 30);
}
/* from t130 (follower 4): a finger on what lies over the page (a sheet, a pop-up, the bars) is not on the page: it goes along under it */
const over = e => AWAY && !!(e.target.closest && e.target.closest("#sheet, #scrim, #popup, #count, #float, #island, #top, #way, #fdList"));
window.addEventListener("touchstart", e => { if (over(e)) return; handDown = true; touched(); if (e.touches && e.touches.length === 1) handStart(); else base = null; }, { passive: true });
["touchend", "touchcancel"].forEach(ev => window.addEventListener(ev, e => { if (!e.touches.length && (handDown || !AWAY)) { handDown = false; touched(); } }, { passive: true }));
window.addEventListener("touchmove", e => { if (!over(e) && !(e.target.closest && e.target.closest("#island, #sheet, #popup"))) touched(); }, { passive: true });
window.addEventListener("wheel", e => { if (!over(e) && !(e.target.closest && e.target.closest("#sheet, #popup"))) { if (!handHeld()) handStart(); touched(); } }, { passive: true });
window.addEventListener("scroll", handMoves, { passive: true });

/* ---------- the island button ---------- */
function paintBtn() {
  const b = $("followBtn"); if (!b) return;
  b.classList.toggle("live", on);
  b.classList.toggle("locked", phase === "follow");
  b.setAttribute("aria-pressed", on ? "true" : "false");
  b.setAttribute("aria-label", on ? "Stop Follow me" : "Follow me — listen and follow along as you recite");
  b.title = on ? "Stop Follow me" : "Follow me — recite from your own gutka or screen, the page follows";
  // §13.9 a restart that is taking a while shows; a quick one (most of them) does not
  const l = b.querySelector(".fm-label"); if (l) l.textContent = on && playSince ? "Paused" : on && !live && navigator.onLine === false ? "Offline" : on && !live && fails >= 2 ? "Reconnecting" : phase === "follow" ? "Following" : "Listening";
}
const btn = $("followBtn");
if (btn) btn.onclick = () => { on ? stop("close") : start(); };

/* §13.7 the app's audio inside Follow me: every ordinary way to play (Play,
   a double tap, a triple tap's preview) works as always and Follow me stays
   on. While the audio plays, what the mic hears is the app's voice, not the
   reader's, so nothing is followed and the quiet clock stands still; when it
   pauses, Follow me listens again from the reader's own place. */
bus.on("audio:play", () => {
  if (!on || playSince) return;
  endClip(); settle();
  playSince = Date.now(); body.classList.add("fm-playing"); paintBtn();
  flog("audio.play", { at: lastAt, audio: player.key });
});
bus.on("audio:pause", () => {
  if (!playSince) return;
  playMs += Date.now() - playSince; playSince = 0; body.classList.remove("fm-playing");
  hushUntil = Date.now() + HUSH_AFTER;           // words the service is still sending are the audio's
  paintBtn();
  if (on) flog("audio.pause", { at: lastAt, playedMs: playMs });
});
bus.on("fm:stop", () => stop("search-mic"));
document.addEventListener("visibilitychange", () => { if (document.visibilityState === "hidden" && on) stop("hidden"); });
window.addEventListener("online", () => { if (on) flog("net.online", {}); });
window.addEventListener("offline", () => { if (on) flog("net.offline", {}); });

/* ---------- §13.11 a tap on a word while following: hear that word alone ----------
   The word's own stretch of the recitation (its timing, a breath of 30 ms
   before and 80 ms after) plays through a separate Web Audio voice, not the
   app's player, so nothing else moves: Follow me stays on, the place, the
   highlight and the screen stay where they are, and the app's audio head
   is untouched. While it plays (and a moment after), words the mic hears
   are the app's own voice, not the reader's, so they are not followed. */
let actx = null, clip = null, clips = [], clipSeq = 0, clipEnd = null, cueHush = false, tapEl = null, hushUntil = 0;
const POST = 0.22, HUSH_AFTER = 900;                  // a word's timing can end early: a fuller tail, never into the next word
/* where a tapped word stops: at the next sung word's start (the next line's
   first, after a line's last; empty markers are not sung), or POST after its
   own end, whichever is first. Pure, for the self-check */
export function wordStop(item, li, wi) {
  const w = item.lines[li].words[wi];
  for (let i = li, j = wi + 1; i < item.lines.length && i <= li + 3; i++, j = 0)
    for (const W = item.lines[i].words; j < W.length; j++)
      if (!emptyMark(W[j]) && W[j].start > w.start + 1e-3) return Math.min(w.end + POST, W[j].start);
  return w.end + POST;
}
/* the clip's edges: in over 15 ms, quick at first so a soft ਹ is heard, and out over 12 ms, rounded */
const FADE_IN = 0.015, FADE_OUT = 0.012, CURVE = 32;
const inCurve = Float32Array.from({ length: CURVE }, (_, i) => Math.sin(Math.PI / 2 * i / (CURVE - 1)));
const outCurve = Float32Array.from({ length: CURVE }, (_, i) => i === CURVE - 1 ? 0 : Math.cos(Math.PI / 2 * i / (CURVE - 1)));
const decoded = new Map();                 // url → Promise<AudioBuffer | null>; the newest two
function bufferOf(url) {
  if (decoded.has(url)) { const p = decoded.get(url); decoded.delete(url); decoded.set(url, p); return p; }
  const p = fetch(url).then(r => { if (!r.ok) throw new Error("HTTP " + r.status); return r.arrayBuffer(); })
    .then(ab => new Promise((res, rej) => { try { const q = actx.decodeAudioData(ab, res, rej); if (q && q.catch) q.catch(rej); } catch (e) { rej(e); } }))
    .catch(e => { flog("tap.fail", { url, err: String(e && e.message || e) }); decoded.delete(url); return null; });
  decoded.set(url, p);
  while (decoded.size > 2) decoded.delete(decoded.keys().next().value);
  return p;
}
/* from t110 (follower 4): the tapped word is where the reader is, and following goes on from it. What the service still sends of before is let go,
   and so is the word the app says now */
async function putPlace(key, li, wi) {
  const tok = [...tokEls(key, li)].findIndex(s => s.dataset.w === String(wi)); if (tok < 0) return;
  hushUntil = Math.max(hushUntil, Date.now() + HUSH_AFTER); muted = openN; const f = fol;
  bus.emit("fm:put", { key, idx: li });
  unquote(); if (await f.put(key, li, tok) && f === fol) { handAway(false); E.fmHead(key, li); }
}
export const fmPut = (key, li, wi) => AWAY && on && fol ? putPlace(key, li, wi) : null;      // from t134: that alone, with no word said (ReadGurbani's hold)
export const fmLive = () => live;
export function warmAudio() {
  const Ctx = window.AudioContext || window.webkitAudioContext;
  if (!Ctx) return false;
  try { if (!actx) actx = new Ctx(); if (actx.state === "suspended") actx.resume().catch(() => {}); return true; } catch { return false; }
}
export function stopWord() { endClip(); }
function endClip() {
  clipSeq++;
  const ended = clipEnd; clipEnd = null;
  if (cueHush) { cueHush = false; if (hushUntil > Date.now() + HUSH_AFTER) hushUntil = Date.now() + HUSH_AFTER; }
  while (clips.length) { const c = clips.pop(); try { c.onended = null; c.stop(); } catch {} }
  if (clip) { const c = clip; clip = null; try { c.onended = null; c.stop(); } catch {} }
  if (tapEl) { tapEl.classList.remove("fm-tap"); tapEl = null; }
  if (ended) ended("cancel");
}
function lineSlices(item, li) {
  const l = item && item.lines && item.lines[li];
  if (!item || item.kind === "text" || !l || !item.segs || !item.segs.length || !(l.end > l.start)) return [];
  const a = l.start, b = l.end, out = [];
  for (const sg of item.segs) {
    const lo = Math.max(a, sg.start), hi = Math.min(b, sg.start + sg.dur);
    if (hi - lo > 0.02) out.push({ urls: sg.urls || [], off: Math.max(0, (sg.from || 0) + (lo - sg.start)), dur: hi - lo });
  }
  return out;
}
/* quietly decode a pankti's segment(s) ahead of time, so a pause cue starts at once */
export async function warmLine(key, li) {
  if (!on || !actx || (navigator.connection && navigator.connection.saveData)) return;
  const item = peekItem(key) || await getItem(key).catch(() => null);
  for (const sl of lineSlices(item, li)) if (sl.urls[0] && !decoded.has(sl.urls[0])) bufferOf(sl.urls[0]);
}
/* §13.16 play one pankti's audio across its segment(s), without moving the place,
   touching the main player, or showing a toast; hushes the mic while it sounds */
export async function sayLine(key, li, { gain = 1, onStart = null, onEnd = null, hush = true } = {}) {
  const vol = Math.max(0, Math.min(1, gain));
  if (!on || playSince || !player.paused || !(vol > 0)) return false;
  const item = peekItem(key) || await getItem(key).catch(() => null);
  const slices = lineSlices(item, li);
  if (!slices.length) return false;
  if (!warmAudio() || !actx) return false;
  if (actx.state === "suspended") await Promise.race([actx.resume().catch(() => {}), new Promise(r => setTimeout(r, 150))]);
  if (!on || playSince || !player.paused || actx.state !== "running") return false;
  endClip();
  const mySeq = clipSeq;
  const parts = [];
  for (const sl of slices) {
    let buf = null;
    for (const url of sl.urls) { buf = await bufferOf(url); if (buf) break; }
    if (mySeq !== clipSeq || !on || playSince || !player.paused || actx.state !== "running") return false;
    if (!buf) return false;
    const len = Math.min(sl.dur, buf.duration - sl.off);
    if (len > 0.02) parts.push({ buf, off: sl.off, len });
  }
  const total = parts.reduce((n, p) => n + p.len, 0);
  if (!parts.length || !(total > 0.02)) return false;
  const g = actx.createGain(), t0 = actx.currentTime + 0.005;
  const fIn = Math.max(0.002, Math.min(FADE_IN, total * 0.4)), fOut = Math.max(0.002, Math.min(FADE_OUT, total * 0.4));
  const cIn = vol === 1 ? inCurve : Float32Array.from(inCurve, v => v * vol);
  const cOut = vol === 1 ? outCurve : Float32Array.from(outCurve, v => v * vol);
  g.gain.value = 0; g.connect(actx.destination);
  g.gain.setValueCurveAtTime(cIn, t0, fIn);
  g.gain.setValueCurveAtTime(cOut, t0 + total - fOut, fOut);
  let cursor = t0;
  const started = parts.map(p => { const s = actx.createBufferSource(); s.buffer = p.buf; s.connect(g); s.start(cursor, p.off, p.len); cursor += p.len; return s; });
  clips = started; clipEnd = onEnd || null;
  if (hush) { cueHush = true; hushUntil = Math.max(hushUntil, Date.now() + total * 1000 + HUSH_AFTER); muted = openN; }
  started[started.length - 1].onended = () => {
    if (mySeq !== clipSeq) return;
    clips = []; cueHush = false;
    const done = clipEnd; clipEnd = null;
    if (done) done("done");
  };
  if (onStart) onStart(total);
  return true;
}
/* §13.11 one word alone, while following; §7.2 also while reading by hand (free) */
export async function sayWord(key, li, wi, el, { free = false } = {}) {
  if (!on && !free) return;
  if (AWAY && on && fol) putPlace(key, li, wi);
  const item = peekItem(key) || await getItem(key).catch(() => null);
  const line = item && item.lines[li], w = line && line.words && line.words[wi];
  if (!item || item.kind === "text" || !w || !item.segs || !item.segs.length) { bus.emit("toast", "This has no audio to play."); flog("tap.noAudio", { at: key + ":" + li + "." + wi }); return; }
  const Ctx = window.AudioContext || window.webkitAudioContext;
  if (!Ctx) { bus.emit("toast", "This browser can't play a single word."); return; }
  if (!actx) actx = new Ctx();
  try { if (actx.state === "suspended") actx.resume(); } catch {}
  let seg = item.segs[0];
  for (const sg of item.segs) if (sg.start <= w.start + 1e-3) seg = sg;
  const off = (seg.from || 0) + (w.start - seg.start), dur = wordStop(item, li, wi) - w.start;
  endClip();
  const mySeq = clipSeq;
  tapEl = el || null; if (tapEl) tapEl.classList.add("fm-tap");
  const mine = tapEl;
  flog("tap", { at: key + ":" + li + "." + wi, word: (line.text || "").split(/\s+/)[wi] || "", t: Math.round(w.start * 100) / 100, dur: Math.round(dur * 100) / 100 });
  let buf = null;
  for (const url of seg.urls || []) { buf = await bufferOf(url); if (buf) break; }
  if (mySeq !== clipSeq || (!on && !free) || tapEl !== mine || !player.paused) { if (tapEl === mine) endClip(); return; }   // stopped, another word tapped, or the audio started meanwhile
  if (!buf) { endClip(); bus.emit("toast", "Couldn't load that word's audio — check your connection."); return; }
  const src = actx.createBufferSource();
  const from = Math.max(0, off), len = Math.min(dur, buf.duration - from);
  if (!(len > 0)) { endClip(); return; }
  const g = actx.createGain(), t0 = actx.currentTime + 0.005, k = Math.min(1, len / (FADE_IN + FADE_OUT));
  src.buffer = buf; src.connect(g); g.connect(actx.destination);
  g.gain.value = 0;
  g.gain.setValueCurveAtTime(inCurve, t0, FADE_IN * k * 0.99);
  g.gain.setValueCurveAtTime(outCurve, t0 + len - FADE_OUT * k, FADE_OUT * k);
  hushUntil = Date.now() + len * 1000 + HUSH_AFTER;
  src.onended = () => { if (clip === src) { clip = null; if (tapEl === mine) { tapEl.classList.remove("fm-tap"); tapEl = null; } } };
  clip = src;
  src.start(t0, from, len);
}
bus.on("fm", f => { if (!f || !f.on) { endClip(); hushUntil = 0; handAway(false); } });

export const fmOn = () => on;
