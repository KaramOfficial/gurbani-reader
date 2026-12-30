/* Chrome: bars, taps, quick cluster, Ang unit, player controls, island,
   appearance, font size, media session, wake lock, resize settle. */

import { $, bus, fmtTime, paNum, rlog, cleanText, clamp, nextTap, TAP_GAP, islandShown } from "./util.js?v=t126";
import { player } from "./audio.js?v=t126";
import { workById } from "./texts.js?v=t126";
import { peekItem, getItem, lineAt, parseKey, nextKey, prevKey, angKey, textTitle } from "./data.js?v=t126";
import { stream, scrolling, lineEl, lineAtY, relayout, setLayout, vh, keepAnchor, lineTop, scrollToY, setFavCompact, textMode } from "./stream.js?v=t126";
import { zone, placeLine, trackerReset, stopGlide } from "./camera.js?v=t126";
import { settings, setSetting, GUR_FONTS, GUR_FONTS_ALL, GUR_FONTS_ADV, gurFonts, GUR_ASCII, speedLadder, nextSpeed, activeCtx, getHead, headKey, paathById, ctxKind, favById, moveFav, removeFav, restoreFav, folderLoops, setFolderLoop, isReview, REVIEW, markWord } from "./store.js?v=t126";
import { FONT_SIZES, COLLECTION_SGGS, baniById, ANG_MAX } from "./config.js?v=t126";
import * as E from "./engine.js?v=t126";
import { fmAvailable, fmOn, sayWord, stopWord } from "./followme.js?v=t126";

const body = document.body;
const UI_SEL = ".bar, #island, #cluster, #sheet, #popup, #angUnit, #float, #toast, #scrim, .stream-status, #selftest, .fav-tools, .fav-acts, .fav-fold, .fav-pv, .rv-sort";

/* ---------- toast / float / preview pill ---------- */
let toastT = 0;
export function toast(msg, ms = 3200) {
  const t = $("toast"); t.textContent = msg; t.classList.add("on");
  clearTimeout(toastT); toastT = setTimeout(() => t.classList.remove("on"), ms);
}
bus.on("toast", m => toast(m));
/* §7.5b a notice: its message, then its actions, each the same gold pill,
   in the order given: the way to where the change was made ("Go there",
   "Open") first, Undo last, beside the dismiss. acts: [[label, run], …].
   §7.5c notices stack: the newest on top, the older ones moved down, at
   most STACK_MAX, each closing on its own timer (ms 0 = until dismissed).
   A notice shown again under the same key is updated in place (a download's
   progress, your latest place), keeping its spot and restarting its timer.
   text: a string, or the parts of a place card [[class, text], …] (§8.8). */
export const STACK_MAX = 3;
const notes = [];                                   // newest first: { el, key, keep, t }
/* which notice gives way when one more arrives: the oldest that offers no
   Undo and would close by itself; if every one does, the oldest of all */
export function stackDrop(list) {
  for (let i = list.length - 1; i >= 0; i--) if (!list[i].keep) return i;
  return list.length - 1;
}
/* the stack moves, it never jumps: what stays slides from where it was */
function flipStack(change) {
  const box = $("float"), was = new Map([...box.children].map(c => [c, c.getBoundingClientRect().top]));
  change();
  for (const c of box.children) {
    if (!was.has(c) || c.classList.contains("out")) continue;
    const dy = was.get(c) - c.getBoundingClientRect().top; if (!dy) continue;
    c.style.transition = "none"; c.style.translate = `0 ${dy}px`;
    c.getBoundingClientRect();
    c.style.transition = ""; c.style.translate = "";
  }
}
function closeNote(n) {
  const i = notes.indexOf(n); if (i < 0) return;
  notes.splice(i, 1); clearTimeout(n.t);
  n.el.classList.add("out");
  setTimeout(() => flipStack(() => n.el.remove()), 280);
}
export function showFloat(text, acts = [], ms = 8000, key = "") {
  let n = key ? notes.find(x => x.key === key) : null;
  const fresh = !n;
  if (fresh) {
    n = { el: document.createElement("div"), key };
    n.el.className = "note in";
  }
  n.keep = !ms || acts.some(([label]) => label === "Undo");
  const f = n.el; f.innerHTML = "";
  const s = document.createElement("span"), card = Array.isArray(text);
  if (card) text.forEach(([cls, t]) => { const d = document.createElement("span"); d.className = cls; d.textContent = t; s.appendChild(d); }); else s.textContent = text;
  f.classList.toggle("place", card); f.appendChild(s);
  acts.forEach(([label, run]) => { const b = document.createElement("button"); b.className = "btn"; b.textContent = label; b.onclick = () => { closeNote(n); run(); }; f.appendChild(b); });
  const x = document.createElement("button"); x.className = "ib small"; x.setAttribute("aria-label", "Dismiss"); x.innerHTML = '<svg><use href="#i-close"/></svg>'; x.onclick = () => closeNote(n); f.appendChild(x);
  if (fresh) {
    flipStack(() => $("float").prepend(f));
    notes.unshift(n);
    while (notes.length > STACK_MAX) closeNote(notes[stackDrop(notes)]);
    requestAnimationFrame(() => requestAnimationFrame(() => f.classList.remove("in")));
  }
  clearTimeout(n.t); if (ms) n.t = setTimeout(() => closeNote(n), ms);
  return n;
}
/* close the notice shown under this key, or, with no key, every notice */
export function hideFloat(key) { notes.filter(n => !key || n.key === key).forEach(closeNote); }
/* the messages on screen, newest first (for the self-check) */
export function floatTexts() { return notes.map(n => n.el.firstChild.textContent); }
bus.on("preview", label => { const p = $("pvPill"); if (label) { p.textContent = label; p.classList.add("on"); } else p.classList.remove("on"); });

/* ---------- chrome visibility (§7.1) ----------
   One model for everything floating: the bars, the Ang unit, the quick
   cluster and the island are on screen only while called. A tap on the
   page toggles them; a forward scroll puts the bars away; during playback
   they hide by themselves (bars after BARS_MS, the island a beat later). A
   double-tap is "read along from here" and goes immersive at once. All of
   it is class flips and timers: nothing here measures layout. */
const BARS_MS = 3000, ISLAND_MS = BARS_MS + 1500;
let barsHidden = false, barsT = 0;
/* §7.10 lean full screen: from the moment full screen is entered, a tap
   only raises (or puts away) the quick cluster and nothing else comes up
   by itself (not on scroll, pause, stop or arrival); the island comes and
   goes with the cluster, so Recenter is one tap away. This lasts until the reader asks
   for the controls back with the cluster's controls button. Leaving full
   screen keeps it lean. One flag, checked where the chrome is raised. */
let lean = false;
function enterLean() {
  if (lean) return;
  lean = true; body.classList.add("lean");
  hideCluster(); dropIsland(); hideUnit(); setBars(false);
}
function leaveLean() { lean = false; body.classList.remove("lean"); }
export function setBars(show, { auto = false } = {}) {
  if (show && lean) return;
  clearTimeout(barsT);
  barsHidden = !show;
  body.classList.toggle("bars-hidden", barsHidden);
  if (show) { hideCluster(); showUnit(0); callIsland(); if (!scrolling()) E.takeReadingNow(); E.parkIfDue(); }   // §5.2 a short pause is taken (never mid-fling), §4.8 the seek bar catches up
  else if (!clusterOn) hideUnit();
  if (show && !player.paused && auto) barsT = setTimeout(() => { if (!anySurface()) setBars(false); }, BARS_MS);
  E.evaluateSoon(); paintIsland();
}
/* a double-tap: with auto-scroll carrying the reading, everything floating
   goes away now, not at the bars' timer or the next glide */
function immerse() {
  fullForReading();
  hideCluster(); dropIsland();
  if (settings.autoScroll) setBars(false);
  else if (!barsHidden) setBars(true, { auto: true });
}
function anySurface() { return body.classList.contains("sheet-open") || body.classList.contains("popup-open"); }

/* ---------- quick cluster ---------- */
let clusterOn = false, clusterT = 0;
function showCluster() {
  clusterOn = true; body.classList.add("cluster-on"); $("cluster").setAttribute("aria-hidden", "false");
  showUnit(0); armCluster(); paintIsland();
}
function armCluster() { clearTimeout(clusterT); if (!player.paused) clusterT = setTimeout(hideCluster, 5000); }
function hideCluster() {
  if (!clusterOn) return;
  clusterOn = false; body.classList.remove("cluster-on"); $("cluster").setAttribute("aria-hidden", "true");
  clearTimeout(clusterT); if (barsHidden) hideUnit(); paintIsland();
}
function immersive() { return !player.paused && settings.autoScroll && barsHidden; }

/* ---------- Ang unit (pill + chevrons) ---------- */
let unitT = 0, unitKey = null;
function itemLabel(key) {
  const k = parseKey(key); if (!k) return "";
  return k.kind === "ang" ? "ਅੰਗ " + paNum(k.id) : k.kind === "fav" ? favById(k.id).name : k.kind === "text" ? textTitle(k.id).pa : baniById(k.id).pa;
}
function paintUnit(key) {
  key = key || E.viewedItemKey() || (getHead() && headKey(getHead()));
  if (!key) return;
  unitKey = key;
  $("angPillText").textContent = itemLabel(key);
  const solo = stream.mode === "solo";
  $("prevItem").disabled = solo || !prevKey(key);
  $("nextItem").disabled = solo || !nextKey(key);
}
export function showUnit(ms = 1600, key) {
  if (lean && !clusterOn) return;
  raiseUnit(ms, key);
}
/* the unit itself, unconditionally: crossing into another Ang or bani by
   hand says where you are even in lean full screen (§7.10) */
function raiseUnit(ms, key) {
  paintUnit(key);
  body.classList.add("unit-on");
  clearTimeout(unitT);
  if (ms) unitT = setTimeout(() => { if (barsHidden && !clusterOn) hideUnit(); }, ms);
}
function hideUnit() { clearTimeout(unitT); body.classList.remove("unit-on"); }
function flashPill() { const p = $("angPill"); p.classList.remove("flash"); void p.offsetWidth; p.classList.add("flash"); }
bus.on("arrive", key => { showUnit(1600, key); flashPill(); });

/* hand-browsing: the unit drops in when the item on screen changes */
let viewedKey = null;
function trackView() {
  const k = E.viewedItemKey();
  if (k && k !== viewedKey) {
    const first = viewedKey == null; viewedKey = k;
    if (!first && (handActive() || !E.following())) raiseUnit(1600, k);
    else if (body.classList.contains("unit-on")) paintUnit(k);
  }
}

/* ---------- island (§7.4) ----------
   Chrome like the rest: shown while the bars are, or while called. A call
   comes when Recenter first becomes needed (the head leaves the band), when
   the chrome is raised, and when the reader touches the island; it lapses
   ISLAND_MS later, so reading by hand never keeps it pinned on screen. */
let rec = { show: false, dir: 0, hasHead: false };
let loopFor = null;                                  // the folder whose audio has played since it was opened (§12.6)
let islandCalled = false, islandT = 0;
function callIsland() {
  islandCalled = true; clearTimeout(islandT);
  islandT = setTimeout(() => { islandCalled = false; handJump = false; paintIsland(); }, ISLAND_MS);
}
function dropIsland() { islandCalled = false; clearTimeout(islandT); }
bus.on("recenter", r => { if (r.show && !rec.show) callIsland(); rec = r; paintIsland(); });
/* walking the jump history is a reason for the island in its own right:
   Undo / Redo land on a line the reader jumped from or to, where Recenter is
   no longer needed, and the way back must not leave with it (§5.5, §7.4) */
const walking = () => E.walking();
bus.on("hist", () => { if (walking()) callIsland(); paintIsland(); });
let handJump = false;                                            // §5.5 a far fling: a reason for the island while its call lasts
bus.on("hand:jump", () => { handJump = true; callIsland(); paintIsland(); });
$("island").addEventListener("pointerdown", () => { callIsland(); }, { passive: true });
/* every island button's presence, in one table: a button that is not
   wanted folds (.out) rather than being hidden, so nothing on the island
   ever appears or leaves on its own (§7.4) */
let outT = 0;
let fm = { on: false, phase: "off" };                     // Follow me (§13), told by followme.js
bus.on("fm", f => { fm = f; paintIsland(); });
/* §13.4 Follow me hears another place clearly: the place card (§8.8) offers it. One that was dismissed is not offered again until Follow me is started anew */
{ let card = null; const refused = new Set();
  bus.on("fm", f => { if (!f.on) refused.clear(); });
  bus.on("fm:offer", o => {
    if (!o) { if (card) { if (!card.taken && !card.el.isConnected) refused.add(card.key); card = null; hideFloat("fm-offer"); } return; }
    const text = c => getItem(o.key).then(it => { const l = it.lines[o.li]; if (l) c.line.textContent = cleanText(l.text); }).catch(() => {});
    if (card && card.key === o.key) { card.take = o.take; if (card.el.isConnected) text(card); return; }
    if (refused.has(o.key)) return;
    const b = o.key.startsWith("b:") && baniById(o.key.slice(2)), c = card = { key: o.key, take: o.take };
    c.el = showFloat([["pl-top", "You seem to be here"], ["pl-sec", b ? b.pa : "ਅੰਗ " + paNum(o.key.slice(2))], ["pl-line", ""]], [["Go there", () => { c.taken = true; c.take(); }]], 0, "fm-offer").el;
    c.line = c.el.querySelector(".pl-line"); text(c);
  }); }
const outs = () => {
  const fid = folderOfCtx();
  return [
    ["undoBtn", fm.on || !((rec.show || walking() || E.handReading()) && E.canUndo())],   // §5.5 reading by hand there is no Recenter to ride with
    ["recenterBtn", !rec.show],                             // §13.6 in Follow me too: back to the line it last heard
    ["assignBtn", !!fid],                                   // a folder needs no saving…
    ["loopBtn", !(fid && loopFor === fid && player.key === "f:" + fid)],   // …its audio loops instead (§12.6)
    ["followBtn", !fmAvailable],                            // §13.1 only where the browser can listen
    ["redoBtn", fm.on || !((rec.show || walking()) && E.canRedo())],
  ];
};
const outsPending = () => outs().some(([id, o]) => $(id).classList.contains("out") !== o);
function settleOuts() { outs().forEach(([id, o]) => { const el = $(id); if (el.classList.contains("out") !== o) el.classList.toggle("out", o); }); }
export function paintIsland() {
  paintLoop();
  // §13.1 while Follow me is on, the island stays: its ✕ is the way to stop
  const on = fm.on && !anySurface() || (lean ? clusterOn && !anySurface() : islandShown({ calm: !anySurface() && !clusterOn, barsHidden, need: rec.show || walking() || handJump, hasHead: rec.hasHead, called: islandCalled }));
  // §9.3 runs on every scroll frame: write only what changed
  const was = body.classList.contains("island-on");
  if (was !== on) body.classList.toggle("island-on", on);
  // the island comes and goes as one: no button leaves ahead of the
  // island's fade (it would pull its neighbours in mid-fade). While the
  // island is on, buttons fold in or out in place; while it is off they
  // settle once the fade is over; arriving, they are already in place
  // under the fade-in (§7.4)
  if (on) {
    if (outT) { clearTimeout(outT); outT = 0; }
    if (!was) { const isl = $("island"); isl.classList.add("snap"); requestAnimationFrame(() => requestAnimationFrame(() => isl.classList.remove("snap"))); }
    settleOuts();
  } else if (!outT && outsPending()) {
    outT = setTimeout(() => { outT = 0; if (!body.classList.contains("island-on")) settleOuts(); }, 340);
  }
}

/* ---------- gestures: the reader's hand ---------- */
let lastGesture = -Infinity, touchY = null;
function handActive() { return performance.now() - lastGesture < 450; }
function gesture() { lastGesture = performance.now(); E.userGesture(); }
window.addEventListener("touchstart", e => { touchY = e.touches[0] ? e.touches[0].clientY : null; E.setHandDown(true); }, { passive: true });
["touchend", "touchcancel"].forEach(ev => window.addEventListener(ev, e => { if (!e.touches.length) E.setHandDown(false); }, { passive: true }));
window.addEventListener("touchmove", e => {
  if (e.target.closest && e.target.closest("#sheet, #popup, .fav-grip")) return;
  const y = e.touches[0] ? e.touches[0].clientY : null;
  if (touchY != null && y != null && Math.abs(y - touchY) > 6) gesture();
}, { passive: true });
window.addEventListener("wheel", e => { if (!e.target.closest || !e.target.closest("#sheet, #popup")) gesture(); }, { passive: true });
window.addEventListener("keydown", e => {
  if (e.target.matches && e.target.matches("input, textarea, select")) return;
  if (["ArrowDown", "ArrowUp", "PageDown", "PageUp", "Home", "End"].includes(e.key) || (e.key === " " && e.shiftKey)) gesture();
});

let lastY = window.scrollY;
let scrollIdle = 0;
function onScrollFrame() {
  const y = window.scrollY, dy = y - lastY; lastY = y;
  if (handActive() && Math.abs(dy) > 2 && !lean) {
    if (dy > 0 && !barsHidden && !anySurface()) setBars(false);
    else if (dy < -8 && barsHidden && !anySurface()) setBars(true, { auto: true });
  }
  trackView();
  if (dy) E.handMoved();                       // §6.3 momentum keeps the hand's hold alive
  E.evaluate();
  clearTimeout(scrollIdle);
  scrollIdle = setTimeout(() => { if (!E.following()) E.scheduleViewSave(); }, 250);
}
let sRaf = 0;
window.addEventListener("scroll", () => { if (!sRaf) sRaf = requestAnimationFrame(() => { sRaf = 0; onScrollFrame(); }); }, { passive: true });

/* ---------- tap model (word & line): 1 = feedback, 2 = play, 3 = preview ---------- */
let tap = { key: null, idx: -1, wi: 0, x: 0, y: 0, n: 0, t: 0 };
/* Inside a tap run the gesture is the reader's alone: no browser text
   selection (Android/iOS select a word or paragraph on repeated taps, desktop
   on double/triple click). Zoom is already off via touch-action (styles.css).
   A long press outside a run still selects text for copying. */
const inTapRun = () => tap.n > 0 && performance.now() - tap.t < TAP_GAP;
const inStream = e => { const t = e.target; const el = t && (t.nodeType === 1 ? t : t.parentElement); return !!(el && el.closest("#stream")); };
document.addEventListener("selectstart", e => { if (inTapRun() && inStream(e)) e.preventDefault(); });
document.addEventListener("mousedown", e => { if (e.detail > 1 && inStream(e)) e.preventDefault(); });
document.addEventListener("dblclick", e => { if (inStream(e)) e.preventDefault(); });
let liteEl = null, liteT = 0;
function lite(el) {
  if (liteEl) liteEl.classList.remove("lite");
  liteEl = el; if (!el) return;
  el.classList.add("lite"); clearTimeout(liteT);
  liteT = setTimeout(() => { el.classList.remove("lite"); if (liteEl === el) liteEl = null; }, 1000);
}
document.addEventListener("click", e => {
  if (e.target.closest(UI_SEL)) return;
  const bl = e.target.closest("#stream .bani-link");      // §2.5 a Gursevak Bani inside Dasam Granth
  if (bl) { E.openBani(bl.dataset.b); return; }
  const lineE = e.target.closest("#stream p.line");
  const now = performance.now();
  if (lineE) {
    const sec = lineE.closest("section.item"); const key = sec && sec.dataset.k; const idx = +lineE.dataset.i;
    const wEl = e.target.closest(".w:not(.part)"); const wi = wEl ? +wEl.dataset.w : 0;
    const mk = !!e.target.closest(".p.mk");                         // §2.1a an empty verse marker: like empty space, nothing lights
    tap = nextTap(tap, { key, idx, wi, mk, x: e.clientX, y: e.clientY }, now);
    E.clearMark();
    if (tap.n >= 2) { try { getSelection().removeAllRanges(); } catch {} }
    /* §13.11 while Follow me is on, a single tap on a word plays that word
       alone; a second tap within the double-tap window cuts it and is the
       ordinary double tap (play from here, the active line set), and every
       other gesture is the ordinary one: none of them stops Follow me */
    /* §7.2 §12.9 §13.11 a single tap on a word, while Follow me is on or while
       reading by hand, plays that word alone at 1× and, once the double-tap
       window has passed with no second tap, marks it in Review; a second tap
       cuts the word and is the ordinary double tap (which marks it itself) */
    clearTimeout(wordMark);
    const wordTaps = fmOn() || E.handReading();
    if (wordTaps) {
      if (tap.n === 1 && wEl && wEl.dataset.w != null) {
        byHand = player.paused || !settings.autoScroll; lite(wEl); if (!player.paused) player.pause();
        sayWord(key, idx, wi, wEl, { free: true });
        wordMark = setTimeout(() => toReview(key, idx, wi), TAP_GAP);
        return;
      }
      stopWord();
    }
    if (tap.n === 1) { byHand = player.paused || !settings.autoScroll; lite(mk ? null : wEl || lineE); toggleChrome(); return; }
    if (tap.n === 2) { lite(null); paintTap(tap.key, tap.idx, tap.wi); E.playFrom(tap.key, tap.idx, tap.wi); immerse(); if (byHand) toReview(tap.key, tap.idx, tap.mk ? undefined : tap.wi); return; }
    if (tap.n === 3) { E.playFrom(tap.key, tap.idx, tap.wi, { preview: true }); if (!byHand) toReview(tap.key, tap.idx, tap.mk ? undefined : tap.wi); return; }
    return;
  }
  tap.n = 0;
  E.clearMark();
  toggleChrome();
});
/* §12.9 the marking tap: the third while listening (audio playing with
   auto-scroll on), the second while reading by hand (audio paused, or
   auto-scroll off). Judged at the run's first tap, before its own play. */
let byHand = true, wordMark = 0;
async function toReview(key, idx, wi) {
  const r = await E.addReview(key, idx, wi).catch(() => null);
  if (!r) return;
  const card = lineEl(key, idx); if (card) { card.classList.remove("marked"); void card.offsetWidth; card.classList.add("marked"); setTimeout(() => card.classList.remove("marked"), 1200); }
  const peek = () => import("./sheets.js?v=t126").then(m => m.openFolderPeek(REVIEW, r.e.id));
  /* §12.9 marking it again is the way back once Undo has gone: the notice
     offers Remove (itself undoable); its text opens the peek */
  if (r.word != null) {
    const wi = r.word;
    showFloat("Word marked in Review", [["Open", peek], ["Undo", () => markWord(REVIEW, r.e.id, wi, false)]], 6000);
    return;
  }
  if (r.dup) {
    showFloat("Already in Review", [["Open", peek], ["Remove", () => {
      const u = removeFav(REVIEW, r.e.id); if (!u) return;
      showFloat("Removed from Review", [["Undo", () => restoreFav(REVIEW, u)]], 6000);
    }]], 6000);
    return;
  }
  showFloat("Added to Review", [["Open", peek], ["Undo", () => removeFav(REVIEW, r.e.id)]], 6000);
}
function paintTap(key, idx, wi) {
  const w = lineEl(key, idx) && lineEl(key, idx).querySelector(`.w[data-w="${wi}"]`);
  if (!w) return;
  w.classList.add("tap");
  const item = peekItem(key); const end = item && item.lines[idx].words[wi] ? item.lines[idx].words[wi].num || item.lines[idx].words[wi].end : 0;
  let unsub = null, timer = 0;
  const clear = () => { w.classList.remove("tap"); if (unsub) { unsub(); unsub = null; } clearTimeout(timer); };
  unsub = bus.on("audio:time", t => { if (player.key !== key || t > end + 0.05) clear(); });
  timer = setTimeout(clear, 15000);
}
function toggleChrome() {
  if (anySurface()) return;
  if (immersive() || lean) { if (clusterOn) hideCluster(); else { showCluster(); E.revealReading(); } return; }
  hideCluster();
  if (!barsHidden) dropIsland(); // a tap that puts the chrome away takes the island with it
  else E.revealReading();        // §5.8 a touch that asks for the UI lights the active line again
  setBars(barsHidden, { auto: true });
}

/* ---------- player controls ---------- */
const playUse = $("playUse"), cPlayUse = $("cPlayUse");
function paintPlay() {
  const ic = player.paused ? "#i-play" : "#i-pause";
  playUse.setAttribute("href", ic); cPlayUse.setAttribute("href", ic);
  $("playBtn").setAttribute("aria-label", player.paused ? "Play" : "Pause");
}
let clusterToggleAt = 0;
$("playBtn").onclick = () => { if (player.paused) fullForReading(); E.togglePlay(); };
$("cPlay").onclick = () => { clusterToggleAt = performance.now(); if (player.paused) fullForReading(); E.togglePlay(); armCluster(); };
$("back5").onclick = () => E.nudge(-5);
$("fwd5").onclick = () => E.nudge(5);
$("prevSecBtn").onclick = () => E.skipSection(-1);
$("nextSecBtn").onclick = () => E.skipSection(1);
$("cPrevSec").onclick = () => { clusterToggleAt = performance.now(); E.skipSection(-1); armCluster(); };
$("cNextSec").onclick = () => { clusterToggleAt = performance.now(); E.skipSection(1); armCluster(); };
$("autoBtn").onclick = () => setSetting("autoScroll", !settings.autoScroll);
/* §12.6 loop: on the island in place of the save bookmark (a folder needs
   no saving), once the folder's audio has started; the folder's own choice */
function folderOfCtx() { const c = activeCtx(); return c.startsWith("fav:") ? c.slice(4) : null; }
function paintLoop() {                                // runs on scroll frames (§9.3): write only what changed
  const id = folderOfCtx(), b = $("loopBtn");
  if (id && player.key === "f:" + id && !player.paused) loopFor = id;
  const lp = id ? (folderLoops(id) ? "true" : "false") : null;
  if (lp && b.getAttribute("aria-pressed") !== lp) { b.setAttribute("aria-pressed", lp); b.setAttribute("aria-label", lp === "true" ? "Loop on — tap to stop at the end" : "Loop off — tap to repeat the folder"); }
}
$("loopBtn").onclick = () => {
  const id = folderOfCtx(); if (!id) return;
  const on = !folderLoops(id); setFolderLoop(id, on);
  toast(on ? "Loop on — the folder repeats" : "Loop off — stops at the end");
};
bus.on("ctx", () => { loopFor = null; paintIsland(); });
["favs", "favs:loop", "audio:loaded", "audio:play"].forEach(ev => bus.on(ev, paintIsland));
function paintAuto() { $("autoBtn").setAttribute("aria-pressed", settings.autoScroll ? "true" : "false"); }

const seek = $("seek");
let seeking = false;
function curDuration() {
  const key = player.key || (getHead() && headKey(getHead()));
  const it = key && peekItem(key);
  return player.duration || (it && it.duration) || 0;
}
function paintSeek(t) {
  if (seeking) return;
  const d = curDuration();
  const p = d ? clamp(t / d, 0, 1) : 0;
  seek.value = Math.round(p * 1000);
  seek.style.setProperty("--p", (p * 100).toFixed(2) + "%");
  $("tCur").textContent = fmtTime(t); $("tDur").textContent = fmtTime(d);
}
seek.addEventListener("input", () => { seeking = true; const d = curDuration(); $("tCur").textContent = fmtTime(seek.value / 1000 * d); seek.style.setProperty("--p", seek.value / 10 + "%"); });
seek.addEventListener("change", () => { const d = curDuration(); seeking = false; if (d) E.seekTo(seek.value / 1000 * d); });

function fillSpeed() {
  const sel = $("speed"); sel.innerHTML = "";
  // the current speed stays listed (in place) even when this mode's ladder
  // lacks it, so the picker shows what is playing (§4.5)
  const L = speedLadder().slice();
  if (!L.includes(settings.speed)) { L.push(settings.speed); L.sort((a, b) => a - b); }
  L.forEach(s => { const o = document.createElement("option"); o.value = s; o.textContent = s + "×"; sel.appendChild(o); });
  sel.value = settings.speed; $("cSpeed").textContent = settings.speed + "×";
}
$("speed").addEventListener("change", e => setSetting("speed", parseFloat(e.target.value) || 1));
$("cSpeed").onclick = () => {
  setSetting("speed", nextSpeed()); armCluster();
};

bus.on("audio:play", () => { paintPlay(); setBars(barsHidden ? false : true, { auto: true }); paintMedia(); });
bus.on("audio:pause", () => {
  paintPlay(); paintMedia();
  if (performance.now() - clusterToggleAt > 600 && !clusterOn) setBars(true);
  clearTimeout(clusterT);
});
bus.on("audio:stopped", () => { paintPlay(); setBars(true); });
bus.on("audio:progress", t => { paintSeek(t); mediaPosition(); });
bus.on("audio:loading", on => document.body.classList.toggle("audio-loading", !!on));
bus.on("audio:blocked", name => { paintPlay(); if (name === "NotAllowedError") toast("Tap play to start the audio."); else if (name === "NotSupportedError") toast("Audio couldn't load — check your connection, then tap play."); });

/* ---------- settings reactions ---------- */
export function applyFont() {
  document.documentElement.style.setProperty("--reader-fs", FONT_SIZES[settings.fontIdx] + "px");
}
/* §3.4 the size a step really shows: the step, capped so the widest word fits */
function shownSize(i) {
  const cs = getComputedStyle(document.documentElement);
  const gs = parseFloat(cs.getPropertyValue("--gs")) || 1, gw = parseFloat(cs.getPropertyValue("--gw")) || 1;
  return Math.min(FONT_SIZES[i] * gs, (window.innerWidth - 64) / 6 / gw);
}
/* a step always changes what is seen: steps the screen's cap would swallow
   are passed over, and at the cap A+ says so instead of doing nothing */
export function stepFont(d) {
  const cur = shownSize(settings.fontIdx);
  let i = settings.fontIdx;
  do i += d; while (i >= 0 && i < FONT_SIZES.length && Math.abs(shownSize(i) - cur) < 0.5);
  if (i < 0 || i >= FONT_SIZES.length) { if (d > 0) toast(window.innerWidth < window.innerHeight ? "Largest text that fits this screen — turn the phone for bigger." : "Largest text size."); return; }
  const ref = settleRef();
  setSetting("fontIdx", i);
  applyFont();
  relayout(ref.line);
  settle(ref);
}
/* §1.7 a new Gurbani font is loaded first, then the text re-flows once
   around the line being read, like a text-size step: it never jumps twice */
const GUR_FACE = { santlipi: '"Sant Lipi"', mukta: '"Mukta Mahee"', riyasti: '"Riyasti Hastlikhat"', puratan: '"Puratan Hastlikhat"', utara: '"Utara"', "anek-condensed": '"Anek Gurmukhi"', "anek-semicondensed": '"Anek Gurmukhi"', anek: '"Anek Gurmukhi"', "anek-semiexpanded": '"Anek Gurmukhi"', "anek-expanded": '"Anek Gurmukhi"', baloo1: '"Baloo Paaji"', baloo: '"Baloo Paaji 2"' };
let gfSeq = 0;
/* §1.5 fit ੴ to the font: its ink height against the font's own letter
   height picks the Mool Mantar size; whatever then rises above the line's
   own room becomes padding above the line (in em, so every text size fits) */
let ikCtx = null;
function fitIk() {
  const root = document.documentElement, cs = getComputedStyle(root);
  const fam = cs.getPropertyValue("--gur-font").trim() || '"Noto Serif Gurmukhi"';
  const gs = parseFloat(cs.getPropertyValue("--gs")) || 1;
  const ascii = GUR_ASCII.has(settings.gurFont);
  ikCtx = ikCtx || document.createElement("canvas").getContext("2d");
  ikCtx.font = "600 100px " + fam;
  // an ASCII font draws ੴ as two glyphs: "<" the ੧ਓ body, ">" the loop over it
  const ik = ikCtx.measureText(ascii ? "<>" : "ੴ"), body = ikCtx.measureText(ascii ? "<" : "ੴ"), ref = ikCtx.measureText(ascii ? "k" : "ਕ");
  const A = ik.actualBoundingBoxAscent, B = body.actualBoundingBoxAscent, fA = ik.fontBoundingBoxAscent, fD = ik.fontBoundingBoxDescent, la = ref.actualBoundingBoxAscent;
  if (!(A > 0 && B > 0 && la > 0 && fA > 0)) return;
  // the body reads at the standard ੴ's size against its letters (Noto's is
  // 1.48 letter heights); never below the text
  const s = Math.min(1.6, Math.max(1, 1.48 * la / B));
  const room = (2.05 / gs * 100 - (fA + fD)) / 2 + fA;           // baseline to the top of a line's box
  const over = s * A - room;                                      // how far the drawing rises past it
  const pad = over > 0 ? (over + 25) / 100 : 0;                   // all of that, and air above it
  root.style.setProperty("--ik-s", s.toFixed(3));
  root.style.setProperty("--ik-pad", pad.toFixed(3) + "em");
}
async function switchGurFont() {
  const seq = ++gfSeq, face = GUR_FACE[settings.gurFont];
  if (face) { try { await document.fonts.load("500 24px " + face, GUR_ASCII.has(settings.gurFont) ? "a" : "ੳ"); } catch {} }
  if (seq !== gfSeq) return;
  const ref = settleRef();
  textMode.ascii = GUR_ASCII.has(settings.gurFont);
  applyAppearance();
  fitIk();
  relayout(ref.line);
  settle(ref);
}
["fsUpBtn", "cFsUp"].forEach(id => $(id).onclick = () => { stepFont(1); armCluster(); });
["fsDownBtn", "cFsDown"].forEach(id => $(id).onclick = () => { stepFont(-1); armCluster(); });

const NIGHT_NAMES = ["Night", "Night · brighter", "Night · brightest"];
export function applyAppearance() {
  const r = document.documentElement;
  r.classList.toggle("day", settings.appearance === "day");
  const night = settings.appearance === "night", lift = night ? settings.nightLift : 0;
  r.classList.toggle("night", night);
  r.classList.toggle("night-2", lift === 1);                     // §7.7 Night's three levels
  r.classList.toggle("night-3", lift === 2);
  const ic = settings.appearance === "day" ? "#i-sun" : night ? "#i-moon" : "#i-auto";
  const label = night ? NIGHT_NAMES[lift] : settings.appearance === "day" ? "Day" : "Auto";
  ["appearanceBtn", "cAppearance"].forEach(id => { const b = $(id); b.querySelector("use").setAttribute("href", ic); b.classList.toggle("forced", settings.appearance !== "auto"); b.dataset.lift = night ? lift + 1 : ""; b.setAttribute("aria-label", "Appearance: " + label); b.title = "Appearance: " + label; });
  const meta = document.querySelector('meta[name="theme-color"]');
  if (meta) meta.content = getComputedStyle(r).getPropertyValue("--bg").trim() || "#f7f2e9";
  body.classList.toggle("falloff-full", settings.falloff === "full");
  r.classList.toggle("no-vis", !settings.vishraam);               // §1.3 vishraam colours off, in every mode
  GUR_FONTS_ALL.forEach(([id]) => r.classList.toggle("gf-" + id, id !== "noto" && settings.gurFont === id));   // §1.7
  $("cGurFont").textContent = GUR_ASCII.has(settings.gurFont) ? "a" : "ੳ";   // ੳ, in the font's own encoding
  $("cGurFont").setAttribute("aria-label", "Gurbani font: " + (GUR_FONTS_ALL.find(f => f[0] === settings.gurFont) || GUR_FONTS[0])[1]);
  const v = $("cVis"); v.setAttribute("aria-pressed", settings.vishraam ? "true" : "false"); v.querySelector("use").setAttribute("href", settings.vishraam ? "#i-vis" : "#i-vis-off");
  body.classList.toggle("falloff-partial", settings.falloff === "partial");
  placeVeils();
}
/* §7.7 the theme button steps Night → Brighter → Brightest → Auto → Day → Night */
function cycleAppearance() {
  const a = settings.appearance;
  if (a === "night" && settings.nightLift < 2) setSetting("nightLift", settings.nightLift + 1);
  else if (a === "night") setSetting("appearance", "auto");
  else if (a === "auto") setSetting("appearance", "day");
  else { setSetting("nightLift", 0); setSetting("appearance", "night"); }
}
["appearanceBtn", "cAppearance"].forEach(id => $(id).onclick = () => { cycleAppearance(); armCluster(); });
$("cVis").onclick = () => { setSetting("vishraam", !settings.vishraam); armCluster(); };
$("cGurFont").onclick = () => { const L = gurFonts(); const i = L.findIndex(f => f[0] === settings.gurFont); setSetting("gurFont", L[(i + 1) % L.length][0]); armCluster(); };

function placeVeils() {
  const z = zone();
  $("veilTop").style.height = Math.max(0, z.top - 4) + "px";
  $("veilBot").style.height = Math.max(0, vh() - z.bottom - 4) + "px";
}
bus.on("zone", () => requestAnimationFrame(placeVeils));

/* layout per size class */
export function sizeClass() { return window.innerWidth >= 761 && window.innerHeight >= 500 ? "wide" : "narrow"; }
export function currentLayout() { return sizeClass() === "wide" ? settings.layoutWide : settings.layoutNarrow; }
export function setLayoutChoice(l) {
  const ref = settleRef();
  setSetting(sizeClass() === "wide" ? "layoutWide" : "layoutNarrow", l);
  setLayout(currentLayout()); relayout(ref.line); settle(ref);
}

bus.on("setting", (name) => {
  if (name === "speed") { player.setRate(settings.speed); fillSpeed(); }
  if (name === "advanced") { fillSpeed();   // §4.5 the speed stays; only the choices change
    // §1.7 an advanced font goes with Advanced mode: back to Noto
    if (!settings.advanced && GUR_FONTS_ADV.some(f => f[0] === settings.gurFont)) setSetting("gurFont", "noto"); }
  if (name === "autoScroll") { paintAuto(); if (settings.autoScroll) { E.app.manualHold = false; trackerReset(); } E.evaluate(); }
  if (name === "appearance" || name === "nightLift" || name === "falloff" || name === "vishraam") applyAppearance();
  if (name === "gurFont") switchGurFont();
  if (name === "paraHead" && stream.layout === "para") { const ref = settleRef(); relayout(ref.line); settle(ref); }
});

/* ---------- universal position lock: every layout change ends here ---------- */
function settleRef() {
  const h = getHead();
  // only a page that is following the audio is pinned to the spoken line; otherwise keep what the reader sees
  if (E.following() && h && lineEl(headKey(h), h.idx)) return { line: { key: headKey(h), idx: h.idx }, head: true, off: 0 };
  const z = zone(); const at = lineAtY(z.top + 2);
  const el = at && lineEl(at.key, at.idx);
  return { line: at, head: false, off: el ? lineTop(el) - z.top : 0 };
}
function settle(ref) {
  const t0 = performance.now();
  const place = () => {
    if (!ref || !ref.line || lastGesture > t0) return;     // the reader's hand has taken over
    if (ref.head && E.following()) placeLine(ref.line.key, ref.line.idx);
    else { const el = lineEl(ref.line.key, ref.line.idx); if (el) scrollToY(window.scrollY + lineTop(el) - zone().top - ref.off); }
    E.evaluate();
  };
  place(); setTimeout(place, 300); setTimeout(place, 900);
  if (document.fonts && document.fonts.ready) document.fonts.ready.then(() => setTimeout(place, 20));
  clearTimeout(settledT); settledT = setTimeout(() => { resizing = false; stillRef = settleRef(); }, 1100);
}
/* §9.5 the place a rotation keeps is the one read while the page stood still
   before it: by the first resize event the browser has already re-wrapped the
   lines at the new width, so a place read then is some other line. It is
   noted each time scrolling comes to rest (one lookup, never per frame), and
   not while a resize is being settled. */
let stillRef = null, stillT = 0, settledT = 0, resizing = false;
window.addEventListener("scroll", () => {
  clearTimeout(stillT);
  stillT = setTimeout(() => { if (!resizing) stillRef = settleRef(); }, 180);
}, { passive: true });
let resizeT = 0, resizeRef = null, lastW = window.innerWidth, lastH = window.innerHeight;
let resizeLite = 0;
window.addEventListener("resize", () => {
  // §9.5 a height-only resize (a phone's address bar sliding, the keyboard) changes no line
  // positions, so nothing is re-placed: re-placing here is what made hand-scrolling jump
  if (!resizeRef && Math.abs(window.innerWidth - lastW) <= 2 && currentLayout() === stream.layout) {
    clearTimeout(resizeLite); resizeLite = setTimeout(() => { lastH = window.innerHeight; measurePlayer(); placeVeils(); }, 200);
    return;
  }
  if (!resizeRef) { resizeRef = E.following() || !stillRef || !stillRef.line ? settleRef() : stillRef; resizing = true; clearTimeout(stillT); stopGlide(); E.cancelLanding(); }
  clearTimeout(resizeT);
  resizeT = setTimeout(() => {
    const ref = resizeRef; resizeRef = null;
    const w = window.innerWidth, h = window.innerHeight;
    const widthChanged = Math.abs(w - lastW) > 2; lastW = w; lastH = h;
    measurePlayer();
    const lay = currentLayout();
    if (lay !== stream.layout) { setLayout(lay); relayout(ref && ref.line); }
    else if (widthChanged) relayout(ref && ref.line);
    trackerReset();
    settle(ref);
    placeVeils();
  }, 400);
});
// §7.12 the shabad jumps join the portrait player whenever the whole button row
// still fits on one line at the current control size; plain arithmetic on the
// buttons' widths, so nothing is toggled to find out
function fitSecBtns() {
  const row = document.querySelector(".ctrl-row"), avail = row.clientWidth;
  if (!avail) return;
  const gap = parseFloat(getComputedStyle(row).columnGap) || 0;
  let need = 0, n = 0;
  for (const k of row.children) {
    if (k.id === "nowPlaying") continue;
    const w = k.getBoundingClientRect().width;
    if (w) { need += w; n++; }
  }
  if (!$("prevSecBtn").getBoundingClientRect().width) { need += 2 * $("back5").getBoundingClientRect().width; n += 2; }
  document.documentElement.classList.toggle("sec-fit", need + gap * (n - 1) <= avail);
}
function measurePlayer() {
  fitSecBtns();
  const p = $("player"); const r = p.getBoundingClientRect();
  document.documentElement.style.setProperty("--player-h", Math.round(r.height) + "px");
}

/* ---------- brand line ---------- */
export function paintBrand() {
  const ctx = activeCtx(); let s = COLLECTION_SGGS;
  if (ctx.startsWith("bani:")) s = baniById(ctx.slice(5)).pa;
  else if (ctx.startsWith("paath:")) { const p = paathById(ctx.slice(6)); s = "ਸਹਜ ਪਾਠ · " + (p ? p.name : ""); }
  else if (ctx.startsWith("fav:")) { const f = favById(ctx.slice(4)); s = isReview(ctx.slice(4)) ? "Review" : "ਮਨਪਸੰਦ · " + (f ? f.name : ""); }
  else if (ctx.startsWith("text:")) { const w = workById(ctx.slice(5)); s = w ? w.pa : ""; }
  $("brandSub").textContent = s;
  $("npTitle").textContent = s;
  paintIsland();
}
bus.on("ctx", paintBrand);
bus.on("favs", () => { paintBrand(); if (unitKey && unitKey.startsWith("f:")) paintUnit(unitKey); });
bus.on("paaths", paintBrand);

/* §7.13 Back is the phone's own (nav.js): the island has no Back pill (t48.3) */

/* ---------- favourites cards: remove, drag to reorder (§12) ---------- */
const cardFolder = el => { const sec = el.closest("section.item"); return sec && sec.dataset.k.startsWith("f:") ? sec.dataset.k.slice(2) : null; };
document.addEventListener("click", e => {
  const del = e.target.closest && e.target.closest(".fav-del"); if (!del) return;
  const card = del.closest(".fav-card"), fid = cardFolder(del); if (!card || !fid) return;
  const u = removeFav(fid, card.dataset.e); if (!u) return;
  const f = favById(fid);
  showFloat("Removed from " + (f ? f.name : "the folder"), [["Undo", () => restoreFav(fid, u)]], 6000);
});
/* §12.8 fold / unfold: a card's header or the title page's button; in the
   compact list a card's preview opens it (unfolds, that card held in place) */
document.addEventListener("click", e => {
  const t = e.target.closest && e.target.closest(".fav-fold, .fav-fold-all, .fav-pv"); if (!t) return;
  const on = t.classList.contains("fav-pv") ? false : !settings.favCompact;
  if (on === settings.favCompact) return;
  setSetting("favCompact", on);
  setFavCompact(on, t.closest(".fav-card"));
});
/* §12.11 Review's order, chosen on its title page (kept on this device) */
document.addEventListener("click", e => {
  const b = e.target.closest && e.target.closest(".rv-sort [data-sort]"); if (!b) return;
  setSetting("reviewSort", b.dataset.sort);
});
/* §12.12 a group chip: the page goes to that group's heading, just under the bars */
document.addEventListener("click", e => {
  const b = e.target.closest && e.target.closest(".rv-jump [data-g]"); if (!b) return;
  const h = [...document.querySelectorAll("#stream .rv-group")].find(x => x.dataset.g === b.dataset.g); if (!h) return;
  E.userGesture();
  scrollToY(h.getBoundingClientRect().top + window.scrollY - $("topbar").offsetHeight - 12);
});
/* §12.7 download one entry, or the whole folder (the module loads on first use) */
document.addEventListener("click", e => {
  const b = e.target.closest && e.target.closest(".fav-dl, .fav-dl-all"); if (!b) return;
  const fid = cardFolder(b); if (!fid) return;
  const card = b.closest(".fav-card");
  const ui = { progress: t => showFloat(t, [], 0, "download"), done: t => showFloat(t, [], 3500, "download"), fail: t => { hideFloat("download"); toast(t, 4500); } };
  import("./download.js?v=t126").then(m => m.downloadFav(fid, card ? card.dataset.e : null, ui)).catch(() => ui.fail("Couldn't start the download — check your connection."));
});
/* the grip lifts its card; the others slide aside as it passes their middle;
   cards are measured once at the lift, so every move is transforms only */
let drag = null;
document.addEventListener("pointerdown", e => {
  const g = e.target.closest && e.target.closest(".fav-grip"); if (!g || drag) return;
  const card = g.closest(".fav-card"), fid = cardFolder(g); if (!card || !fid) return;
  e.preventDefault();
  const cards = [...card.parentElement.querySelectorAll(":scope > .fav-card")];
  const sy = window.scrollY;
  const rects = cards.map(c => { const r = c.getBoundingClientRect(); return { top: r.top + sy, h: r.height }; });
  const from = cards.indexOf(card);
  const gap = cards.length > 1 ? Math.max(0, rects[1].top - (rects[0].top + rects[0].h)) : 8;
  drag = { pid: e.pointerId, g, card, cards, rects, from, to: from, gap, py0: e.clientY + sy, py: e.clientY, fid, raf: 0 };
  try { g.setPointerCapture(e.pointerId); } catch {}
  card.classList.add("lifted"); card.parentElement.classList.add("sorting");
  gesture();
  dragFrame();
});
function dragLayout() {
  const d = drag, sy = window.scrollY, dy = d.py + sy - d.py0;
  d.card.style.transform = `translateY(${dy}px)`;
  const r = d.rects[d.from], mid = r.top + dy + r.h / 2;
  let to = 0;
  d.rects.forEach((o, i) => { if (i !== d.from && o.top + o.h / 2 < mid) to++; });
  if (to === d.to) return;
  d.to = to;
  const span = r.h + d.gap;
  d.cards.forEach((c, i) => {
    if (i === d.from) return;
    const shift = d.from < to && i > d.from && i <= to ? -span : to < d.from && i >= to && i < d.from ? span : 0;
    c.style.transform = shift ? `translateY(${shift}px)` : "";
  });
}
function dragFrame() {                    // follows the finger, and scrolls when it rests near an edge
  if (!drag) return;
  const y = drag.py, H = window.innerHeight, edge = 90;
  const v = y < edge ? -Math.ceil((edge - y) / 6) : y > H - edge - 40 ? Math.ceil((y - (H - edge - 40)) / 6) : 0;
  if (v) scrollToY(window.scrollY + v);
  dragLayout();
  drag.raf = requestAnimationFrame(dragFrame);
}
document.addEventListener("pointermove", e => { if (drag && e.pointerId === drag.pid) drag.py = e.clientY; }, { passive: true });
function dragEnd(e) {
  if (!drag || (e && e.pointerId !== drag.pid)) return;
  const d = drag; drag = null;
  cancelAnimationFrame(d.raf);
  d.card.classList.remove("lifted"); d.card.parentElement.classList.remove("sorting");
  if (d.to !== d.from) moveFav(d.fid, d.from, d.to);     // the folder re-renders in its new order
  else d.cards.forEach(c => { c.style.transform = ""; });
}
document.addEventListener("pointerup", dragEnd);
document.addEventListener("pointercancel", dragEnd);

/* ---------- fullscreen ---------- */
function isFull() { return !!(document.fullscreenElement || document.webkitFullscreenElement); }
function requestFull() {
  try { const r = document.documentElement; const p = (r.requestFullscreen || r.webkitRequestFullscreen).call(r); p && p.catch && p.catch(() => {}); } catch {}
}
if (!(document.fullscreenEnabled || document.webkitFullscreenEnabled)) document.documentElement.classList.add("no-fs");
export function toggleFull() {
  if (isFull()) { fsLeft = true; try { (document.exitFullscreen || document.webkitExitFullscreen).call(document); } catch {} }
  else { fsLeft = false; requestFull(); }
}
["fullBtn", "cFull"].forEach(id => $(id).onclick = () => { toggleFull(); armCluster(); });
/* §7.9 full screen comes with the gesture that starts reading along (a
   double-tap or Play, with auto-scroll on, on a phone or tablet): requested
   inside the tap, where browsers allow it, never later on a timer. Once the
   reader leaves full screen themselves, it is not reasserted this session
   (the cluster's button still toggles it). */
let fsLeft = false, fsOurs = false;
const onFs = () => { if (isFull()) { enterLean(); return; } if (fsOurs) fsLeft = true; fsOurs = false; };
document.addEventListener("fullscreenchange", onFs); document.addEventListener("webkitfullscreenchange", onFs);
function fullForReading() {
  if (fsLeft || isFull() || !settings.autoScroll || !matchMedia("(pointer:coarse)").matches) return;
  fsOurs = true; requestFull();
}

/* ---------- wake lock (§4.7) ----------
   The screen stays on whenever the reader is on screen: playing or not,
   following or reading by hand, in any section. The browser drops the lock
   when the page is hidden; it is taken again on return, and on the next
   touch where a browser only grants it inside a gesture. */
let lock = null, asking = false, lockErr = "";
async function keepAwake() {
  if (lock || asking || !("wakeLock" in navigator) || document.visibilityState !== "visible") return;
  asking = true;
  try { lock = await navigator.wakeLock.request("screen"); lockErr = ""; lock.addEventListener("release", () => { lock = null; }); }
  catch (e) { lock = null; lockErr = e && e.name || "error"; }
  finally { asking = false; }
}
export function screenKeptOn() { return !!lock; }
export function screenLockError() { return lockErr; }
document.addEventListener("visibilitychange", keepAwake);
["pointerdown", "keydown"].forEach(ev => window.addEventListener(ev, keepAwake, { passive: true }));
keepAwake();

/* ---------- media session ---------- */
function paintMedia() {
  if (!("mediaSession" in navigator)) return;
  const key = player.key || (getHead() && headKey(getHead())); if (!key) return;
  const k = parseKey(key); const ctx = activeCtx();
  let title = k.kind === "ang" ? "ਅੰਗ " + paNum(k.id) : k.kind === "fav" ? favById(k.id).name : k.kind === "text" ? textTitle(k.id).pa : baniById(k.id).pa;
  let prefix = "";
  if (ctx.startsWith("paath:") && k.kind === "ang") { const p = paathById(ctx.slice(6)); if (p) { title = p.name; prefix = "ਅੰਗ " + paNum(k.id) + " · "; } }
  const item = peekItem(key); const h = getHead();
  const line = item && h && headKey(h) === key ? item.lines[h.idx] : null;
  const words = line ? cleanText(line.text).split(" ") : [];
  const artist = prefix + (words.length > 14 ? words.slice(0, 14).join(" ") + " …" : words.join(" "));
  try {
    navigator.mediaSession.metadata = new MediaMetadata({ title, artist, album: "Gurbani Reader", artwork: [{ src: "art-192.png", sizes: "192x192", type: "image/png" }, { src: "art-512.png", sizes: "512x512", type: "image/png" }] });
    navigator.mediaSession.playbackState = player.paused ? "paused" : "playing";
  } catch {}
}
let mpT = 0;
function mediaPosition() {
  if (!("mediaSession" in navigator) || !navigator.mediaSession.setPositionState) return;
  const now = Date.now(); if (now - mpT < 1000) return; mpT = now;
  try { const d = player.duration; if (d) navigator.mediaSession.setPositionState({ duration: d, playbackRate: player.el.playbackRate || 1, position: Math.min(player.currentTime, d) }); } catch {}
}
bus.on("head", () => paintMedia());
if ("mediaSession" in navigator) {
  const ms = navigator.mediaSession;
  const set = (a, f) => { try { ms.setActionHandler(a, f); } catch {} };
  set("play", () => E.togglePlay()); set("pause", () => player.pause());
  set("seekbackward", () => E.nudge(-5)); set("seekforward", () => E.nudge(5));
  set("previoustrack", () => E.skipSection(-1)); set("nexttrack", () => E.skipSection(1));
  set("seekto", d => { if (d && d.seekTime != null) E.seekTo(d.seekTime); });
}

/* ---------- island buttons + unit ---------- */
$("recenterBtn").onclick = () => { E.takeReadingNow(); E.recenter(); };   // §5.2 a short pause is never left behind
$("undoBtn").onclick = () => E.undo();
$("redoBtn").onclick = () => E.redo();
$("cBars").onclick = () => { leaveLean(); hideCluster(); setBars(true, { auto: true }); };
$("prevItem").onclick = () => { const k = prevKey(unitKey); if (k) E.gotoItem(k); };
$("nextItem").onclick = () => { const k = nextKey(unitKey); if (k) E.gotoItem(k); };

/* keyboard */
window.addEventListener("keydown", e => {
  if (e.target.matches && e.target.matches("input, textarea, select")) return;
  const mod = e.ctrlKey || e.metaKey;
  if (mod && e.key.toLowerCase() === "z") { e.preventDefault(); e.shiftKey ? E.redo() : E.undo(); return; }
  if (mod && e.key.toLowerCase() === "y") { e.preventDefault(); E.redo(); return; }
  if (e.key === " " && !e.shiftKey && !mod && !(e.target.closest && e.target.closest("button"))) { e.preventDefault(); E.togglePlay(); return; }
});

export function initUI() {
  applyFont(); applyAppearance(); fillSpeed(); paintAuto(); paintPlay(); paintBrand();
  player.setRate(settings.speed);
  setLayout(currentLayout());
  measurePlayer();
  new ResizeObserver(measurePlayer).observe($("player"));
  if (document.fonts && document.fonts.ready) document.fonts.ready.then(measurePlayer);
  fitIk();
  const face = GUR_FACE[settings.gurFont] || '"Noto Serif Gurmukhi"';
  if (document.fonts) document.fonts.load("600 24px " + face, GUR_ASCII.has(settings.gurFont) ? "<>k" : "ੴਕ").then(fitIk).catch(() => {});
  setBars(true);
}
export { anySurface, hideCluster };
