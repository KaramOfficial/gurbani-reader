/* Cloud sync (§8): optional Google sign-in, one Firestore doc per user
   (progress/{uid}, shared with the Nitnem Tracker — merge writes only).

     rec_paaths        {"list":[{id,name}]}
     rec_ctx_<paathId> {"glf":{mode:"ang",item,idx,start,ts,pv}}
     rec_free          {"glf":{...}}
     rec_favs          {"folders":[{id,name,used,items:[{id,parts,ts,pv}]}]}   §12
     rec_fctx_<folder> {"glf":{mode:"fav",item,idx,start,ts,pv}}
     rec_last          {ctx,glf,ts,dev}  the reading last used, on any device  §8.8
     <field>_at / _by  server stamp / writer device id                  §8.2
     hist_<sessionId>  one History session, or {"del":t} once removed   §8.7

   §8.3 the Paath list: last writer wins (server stamp). A head: the newest
        in reading time (ts) wins, whichever device wrote it — this one
        included, so a place this device pushed but lost locally comes back.
        The playing device keeps its own place.
   §8.4 applying never moves the screen.
   §8.5 deliberate moves push after ~1.5 s, playback at most once a minute,
        pause and hide push at once; one write in flight.
   §8.6 the SDK loads only for a device that signed in before, or on tap. */

import { FIREBASE, BUILD } from "./config.js?v=t125";
import { ls, bus, rlog, paNum, esc, cleanText } from "./util.js?v=t125";
import { player } from "./audio.js?v=t125";
import { itemPlace, getItem } from "./data.js?v=t125";
import { getPaaths, applyPaathList, getHead, setHead, activeCtx, paathById, getFavs, applyFavs, favById, validCtxId } from "./store.js?v=t125";
import * as E from "./engine.js?v=t125";
import { showFloat } from "./ui.js?v=t125";
import { MOVED, shiftOf } from "./moved.js?v=t125";
import { histRecords, applyHistRecords } from "./history.js?v=t125";

const META_KEY = "sync-v2";
const meta = Object.assign({ cid: null, ownerUid: null, sent: {}, seen: {} }, ls.get(META_KEY, {}) || {});
meta.base = meta.base || {};          // §8.3 per place record: the ts last in step with the cloud
if (meta.signedIn == null) meta.signedIn = !!meta.ownerUid;     // earlier builds: an owner meant signed in
if (!meta.cid) { const old = ls.get("sync-v1", null); meta.cid = (old && old.cid) || ("c" + Date.now().toString(36) + Math.random().toString(36).slice(2, 8)); }
const CID = meta.cid;
const saveMeta = () => ls.set(META_KEY, meta);
saveMeta();

let authKnown = false;                               // Google has said whether this device is signed in
let auth = null, db = null, user = null, unsub = null, sdk = null;
let hydrated = false, lastDoc = {};
let inFlight = false, wanted = false, lastPush = 0, pushT = 0;
let note = { text: "", err: false };

function setNote(text, err = false) { note = { text, err }; const el = document.getElementById("syncNote"); if (el) el.textContent = text; }
const errCode = e => (e && (e.code || e.name)) || "error";

/* ---------- the SDK, on demand (§8.6) ---------- */
function loadScript(src) {
  return new Promise((res, rej) => { const s = document.createElement("script"); s.src = src; s.async = false; s.onload = res; s.onerror = () => rej(new Error("load " + src)); document.head.appendChild(s); });
}
function loadSdk() {
  if (sdk) return sdk;
  const base = "firebasejs/10.12.5/firebase-";
  sdk = Promise.all(["app", "auth", "firestore"].map(n => loadScript(base + n + "-compat.js")))   // fetched together, run in this order
    .then(() => {
      firebase.initializeApp(FIREBASE);
      auth = firebase.auth(); db = firebase.firestore();
      try { db.settings({ experimentalAutoDetectLongPolling: true, merge: true }); } catch {}
      auth.getRedirectResult().catch(e => setNote("Sign-in failed (" + errCode(e) + ").", true));
      auth.onAuthStateChanged(onAuth);
      return true;
    })
    .catch(e => { rlog("warn", "sync.sdk", String(e && e.message)); sdk = null; setNote("Sync couldn't load — check your connection.", true); return false; });
  return sdk;
}

/* ---------- records ---------- */
function canonHead(g) { if (!g) return null; const o = { mode: g.mode, item: g.item, idx: g.idx, start: g.start ?? null, ts: g.ts || 0 }; if (g.pv) o.pv = g.pv; return o; }
function localRecords() {
  const out = {}, P = getPaaths();
  out.rec_paaths = { list: P.list.map(p => ({ id: p.id, name: p.name })) };
  P.list.forEach(p => { const h = getHead("paath:" + p.id); if (h) out["rec_ctx_" + p.id] = { glf: canonHead(h) }; });
  const f = getHead("free"); if (f) out.rec_free = { glf: canonHead(f) };
  const F = getFavs();
  out.rec_favs = { folders: F.folders.map(x => ({ id: x.id, name: x.name, used: x.used || 0, loop: x.loop !== false, items: x.items })) };
  F.folders.forEach(x => { const hh = getHead("fav:" + x.id); if (hh) out["rec_fctx_" + x.id] = { glf: canonHead(hh) }; });
  if (act) out.rec_last = act;                                                    // §8.8
  for (const [id, r] of Object.entries(histRecords())) out["hist_" + id] = r;     // §8.7
  return out;
}
const stampMs = v => { try { return v && typeof v.toMillis === "function" ? v.toMillis() : (typeof v === "number" ? v : null); } catch { return null; } };
const isRecord = f => (f === "rec_paaths" || f === "rec_free" || f === "rec_favs" || f.startsWith("rec_ctx_") || f.startsWith("rec_fctx_")) && !/_(at|by)$/.test(f);

/* §8.3 a place from the cloud against this device's. base is the reading time
   (ts) of the place this device last had in step with the cloud for that
   reading. A side has moved when its ts is no longer base, compared for
   equality only, so a wrong device clock never decides it. Only when both
   moved does the later reading win, and the other place is then offered, so
   no place is ever dropped unseen. No base yet (before this build): the later
   reading wins, as before, without an offer. */
export function decide(local, g, base) {
  const lt = local ? local.ts || 0 : 0, gt = g.ts || 0;
  if (!local) return "take";
  if (lt === gt) return "same";
  if (base == null) return lt > gt ? "push" : "take";
  const remoteMoved = gt !== base, localMoved = lt !== base;
  if (!remoteMoved) return "push";
  if (!localMoved) return "take";
  const samePlace = local.mode === g.mode && String(local.item) === String(g.item) && local.idx === g.idx;
  return lt > gt ? (samePlace ? "push" : "push-offer") : (samePlace ? "take" : "take-offer");
}
const refOf = h => ({ key: h.mode === "ang" ? "a:" + h.item : h.mode === "fav" ? "f:" + h.item : h.mode === "text" ? "t:" + h.item : "b:" + h.item, idx: h.idx });
const lblOf = g => g.mode === "ang" ? " · ਅੰਗ " + paNum(g.item) : g.mode === "fav" && favById(g.item) ? " · " + favById(g.item).name : "";
const ctxName = ctx => ctx.startsWith("paath:") && paathById(ctx.slice(6)) ? paathById(ctx.slice(6)).name : ctx.startsWith("fav:") && favById(ctx.slice(4)) ? favById(ctx.slice(4)).name : "";
/* this device's newer place was kept; the other device's stays one tap away */
function offerOther({ ctx, ref, g }, eng = E) {
  const n = ctxName(ctx);
  return showFloat("Another device was at" + (n ? " " + n : "") + lblOf(g), [["Go there", () => eng.arriveIn(ctx, ref.key, ref.idx)]], 12000, "other:" + ctx);
}
/* a reading that moved by sync while closed: say so when it is opened */
const arrived = {};
bus.on("ctx:entered", ctx => {
  const lbl = arrived[ctx]; if (lbl == null) return;
  delete arrived[ctx];
  showFloat("Opened at your latest place" + lbl, E.canUndo() ? [["Undo", () => { if (activeCtx() === ctx) E.undo(); }]] : [], 8000, "place");
});

/* ---------- §8.8 pick up where another device left off ----------
   act: what this device last read, listened to or followed, in any reading
   (Banis and texts too). Only the reader's own moves count: opening the app,
   a place arriving by sync and a rebuilt folder do not. It goes up with the
   other records; opening the app reads it before anything is pushed. */
const ACT_KEY = "last-act";
let act = ls.get(ACT_KEY, null);
let opening = null;                                  // set on opening the app, until the cloud has answered
function noteAct() {
  const ctx = activeCtx(), h = getHead(ctx); if (!h) return;
  act = { ctx, glf: canonHead(h), ts: Date.now(), dev: DEV };
  ls.set(ACT_KEY, act);
}
/* "Pixel 6, Chrome": the model where the browser tells it (Android), else the
   kind of device, then the browser. Pure, for the self-check */
export function deviceName(ua, { model = "", brave = false, touch = 0 } = {}) {
  const android = /Android/i.test(ua);
  if (android && !model) { const m = /Android[^;)]*;\s*(?:[a-z]{2}[-_][a-z]{2};\s*)?([^;)]+?)(?:\s+Build\/[^;)]*)?[;)]/i.exec(ua); if (m && !/^(K|Mobile|Tablet|wv|rv:.*)$/i.test(m[1])) model = m[1]; }
  model = String(model).trim().slice(0, 28);
  if (/^SM-/i.test(model)) model = "Samsung " + model;
  const kind = /iPhone/.test(ua) ? "iPhone" : /iPad/.test(ua) || (/Macintosh/.test(ua) && touch > 1) ? "iPad"
    : android ? model || (/Mobile/i.test(ua) ? "Android phone" : "Android tablet")
    : /Macintosh/.test(ua) ? "Mac" : /Windows/.test(ua) ? "Windows PC" : /CrOS/.test(ua) ? "Chromebook" : /Linux/.test(ua) ? "Linux computer" : "Device";
  const br = brave ? "Brave" : /Edg(e|A|iOS)?\//.test(ua) ? "Edge" : /SamsungBrowser\//.test(ua) ? "Samsung Internet" : /OPR\/|OPT\/|Opera/.test(ua) ? "Opera"
    : /Firefox\/|FxiOS\//.test(ua) ? "Firefox" : /Chrome\/|CriOS\//.test(ua) ? "Chrome" : /Safari\//.test(ua) ? "Safari" : "";
  return br ? kind + ", " + br : kind;
}
const devOpts = { brave: !!navigator.brave, touch: navigator.maxTouchPoints || 0 };
let DEV = deviceName(navigator.userAgent || "", devOpts);
try {                                                // the model comes a moment later, and only from some browsers
  const d = navigator.userAgentData;
  if (d && d.getHighEntropyValues) d.getHighEntropyValues(["model"]).then(v => { if (v && v.model) DEV = deviceName(navigator.userAgent || "", { ...devOpts, model: v.model }); }).catch(() => {});
} catch {}
function actState() { return { ts: act ? act.ts : 0, sent: !act || meta.sent.rec_last === JSON.stringify(act) }; }
function startOpening() { opening = { at: Date.now(), ...actState() }; }
/* is the other device's activity the later one? What this device did is
   already up: whatever another device wrote since is later, whatever the
   clocks say. Not yet up (read offline): the later time */
export function otherIsLater(mine, theirs) { return mine.sent || theirs.ts > mine.ts; }
export function agoText(ms) {
  const m = Math.floor(ms / 60000), h = Math.floor(m / 60), d = Math.floor(h / 24);
  return m < 2 ? "just now" : m < 60 ? m + " min ago" : h < 24 ? h + (h === 1 ? " hour ago" : " hours ago") : d + (d === 1 ? " day ago" : " days ago");
}
function lastName(ctx, key) {
  const n = ctxName(ctx);
  return ctx.startsWith("paath:") ? n + " · " + itemPlace(key) : n || itemPlace(key);
}
const offered = new Set();                           // one offer per activity while the app stays loaded
/* true when the notice was shown */
function applyLast(data) {
  if (!opening || document.visibilityState === "hidden") return false;
  const mine = Date.now() - opening.at < 20000 ? opening : actState();   // a touch right after opening is not yet reading
  opening = null;
  const at = stampMs(data.rec_last_at);
  if (at == null || data.rec_last_by === CID) return false;
  let r; try { r = JSON.parse(data.rec_last); } catch { return false; }
  if (!r || !r.glf || !validCtxId(r.ctx) || !otherIsLater(mine, r)) return false;
  if (act && act.ts === mine.ts) meta.sent.rec_last = JSON.stringify(act);   // ours is the older one: it never goes up over theirs
  if (!player.paused || document.body.classList.contains("fm-on") || offered.has(at)) return false;
  const to = refOf(r.glf), here = E.hereRef();
  if (r.ctx === activeCtx() && here && here.key === to.key && Math.abs(here.idx - to.idx) <= 3) return false;
  if (E.app.placeless && E.app.placeless(r.ctx, to.idx, at)) return false;      // ReadGurbani: a Bani completed there has no place to go back to
  offered.add(at);
  const name = lastName(r.ctx, to.key);
  const d = typeof r.dev === "string" && r.dev ? r.dev.slice(0, 50) : "device";
  const dev = r.dev === DEV ? "Another " + d : d.includes(", ") ? "On " + d : "On your " + d;   // t78 and t79 sent only the kind
  const n = showFloat([["pl-top", "You were here"], ["pl-sec", name], ["pl-line", r.glf.pv || ""], ["pl-meta", dev + " · " + agoText(Date.now() - at)]],
    [["Go there", () => resumeAt(r.ctx, to, name)]], 20000, "place");
  // the record carries only the pankti's first words: the whole of it from its page
  const line = n.el.querySelector(".pl-line");
  getItem(to.key).then(it => { if (MOVED[to.key]) to.idx += shiftOf(it.lines, MOVED[to.key].by, to.idx, r.glf.pv, r.glf.start); const l = it.lines[to.idx]; if (l) line.textContent = cleanText(l.text); }).catch(() => {});
  rlog("info", "sync.last.offer", { ctx: r.ctx, at: to.key + ":" + to.idx });
  return true;
}
async function resumeAt(ctx, to, name) {
  const from = activeCtx(), h = E.headRef();
  if (ctx === from && h && h.key === to.key && h.idx === to.idx) return goThere();   // its place is already here: §8.4
  await E.arriveIn(ctx, to.key, to.idx);
  if (activeCtx() !== ctx) return;
  showFloat("Moved to " + name, [["Undo", () => { if (activeCtx() !== ctx) return; if (from === ctx) E.undo(); else E.enterCtx(from); }]], 8000, "place");
}

const isHist = f => f.startsWith("hist_");
function applyDoc(data, pending = false) {
  lastDoc = data || {};
  let moved = null; const offers = [];
  // §8.7 History: per session, the newer record wins; our own echo changes nothing
  const hist = {};
  for (const f of Object.keys(lastDoc)) if (isHist(f)) { try { hist[f.slice(5)] = JSON.parse(lastDoc[f]); meta.sent[f] = lastDoc[f]; } catch {} }
  if (Object.keys(hist).length && applyHistRecords(hist)) wanted = true;
  for (const f of Object.keys(lastDoc)) {
    if (!isRecord(f)) continue;
    const at = stampMs(lastDoc[f + "_at"]), by = lastDoc[f + "_by"];
    if (at == null) continue;                                     // our own pending echo
    let rec; try { rec = JSON.parse(lastDoc[f]); } catch { continue; }
    if (f === "rec_paaths") {
      if (by === CID) { meta.seen[f] = Math.max(meta.seen[f] || 0, at); continue; }
      if ((meta.seen[f] || 0) >= at) continue;
      meta.seen[f] = at;
      if (rec && Array.isArray(rec.list) && rec.list.length) { applyPaathList(rec.list); meta.sent[f] = JSON.stringify({ list: rec.list.map(p => ({ id: p.id, name: p.name })) }); }
      continue;
    }
    if (f === "rec_favs") {                                        // §12 the folder list: last writer wins
      if (by === CID) { meta.seen[f] = Math.max(meta.seen[f] || 0, at); continue; }
      if ((meta.seen[f] || 0) >= at) continue;
      meta.seen[f] = at;
      if (rec && Array.isArray(rec.folders)) { applyFavs(rec); meta.sent[f] = JSON.stringify(localRecords().rec_favs); }
      continue;
    }
    const ctx = f === "rec_free" ? "free" : f.startsWith("rec_fctx_") ? "fav:" + f.slice(9) : "paath:" + f.slice(8);
    if (ctx.startsWith("paath:") && !paathById(ctx.slice(6))) continue;
    if (ctx.startsWith("fav:") && !favById(ctx.slice(4))) continue;
    const g = rec && rec.glf; if (!g) continue;
    const local = getHead(ctx), base = meta.base[f];
    let d = decide(local, g, base);
    if ((d === "take" || d === "take-offer") && ctx === activeCtx() && !player.paused) d = "push";   // the playing device keeps its place
    if (d === "same") { meta.base[f] = g.ts || 0; continue; }
    if (d === "push" || d === "push-offer") {                     // ours stands; the cloud gets it
      wanted = true;
      if (d === "push-offer") offers.push({ ctx, ref: refOf(g), g });
      continue;
    }
    const was = local && refOf(local);
    const same = local && local.mode === g.mode && local.item === g.item && local.idx === g.idx;
    setHead(ctx, { ...g, t: g.start }, { remote: true });
    meta.sent[f] = JSON.stringify({ glf: canonHead(getHead(ctx)) });
    meta.base[f] = g.ts || 0;
    rlog("info", "sync.apply", { f, item: g.item, idx: g.idx, d });
    if (same) continue;
    if (ctx === activeCtx()) moved = g;
    else if (was) { E.noteJumpFrom(was, ctx); arrived[ctx] = lblOf(g); }   // §8.4 told, with Undo, when that reading is opened
  }
  const resumed = !pending && applyLast(lastDoc);                 // §8.8, after the Paaths and folders it may name
  saveMeta();
  if (wanted) schedule(1500);
  if (moved) {                                                    // §8.4
    E.evaluate();
    if (!resumed) offerPlace(lblOf(moved));
  }
  offers.forEach(o => offerOther(o));

}
/* §8.4 "Go there" always offers the way back: the place the reader was
   looking at is noted as a jump, and a notice with Undo follows the move
   (the island's Undo may be away, on a wide screen or with the bars down) */
export function offerPlace(lbl = "", eng = E) {
  return showFloat("Your latest place" + lbl, [["Go there", () => goThere(eng)]], 9000, "place");
}
export async function goThere(E2 = E) {
  const E = E2, was = E.hereRef(), ctx = E.ctx ? E.ctx() : activeCtx();
  const to = E.headRef(ctx);
  const away = was && to && (was.key !== to.key || was.idx !== to.idx);
  if (away) E.noteJumpFrom(was, ctx);
  await E.recenter();
  if (away) E.keepWayBack();
  if (away) showFloat("Moved to your latest place", [["Undo", () => { if ((E.ctx ? E.ctx() : activeCtx()) === ctx) E.undo(); }]], 8000, "place");
}

/* ---------- push (§8.5) ---------- */
function schedule(ms) {
  if (!user) return;
  clearTimeout(pushT);
  pushT = setTimeout(push, Math.max(0, ms));
}
function push() {
  clearTimeout(pushT); pushT = 0;
  if (!user || !db || !hydrated) return;
  if (inFlight) { wanted = true; return; }
  const upd = {}, sentNow = {};
  const FV = firebase.firestore.FieldValue;
  for (const [f, rec] of Object.entries(localRecords())) {
    const json = JSON.stringify(rec);
    if (meta.sent[f] === json) continue;
    upd[f] = json; sentNow[f] = json;
    if (!isHist(f)) { upd[f + "_at"] = FV.serverTimestamp(); upd[f + "_by"] = CID; }
  }
  const mine = localRecords();                                      // §8.7 sessions no device keeps any more leave the doc
  Object.keys(lastDoc).forEach(f => { if (isHist(f) && !(f in mine)) { upd[f] = FV.delete(); delete meta.sent[f]; } });
  const ids = new Set(getPaaths().list.map(p => p.id));            // removed Paaths and folders lose their record
  const fids = new Set(getFavs().folders.map(x => x.id));
  const gone = f => (f.startsWith("rec_ctx_") && !ids.has(f.slice(8))) || (f.startsWith("rec_fctx_") && !fids.has(f.slice(9)));
  Object.keys(lastDoc).forEach(f => { if (isRecord(f) && gone(f)) { upd[f] = FV.delete(); upd[f + "_at"] = FV.delete(); upd[f + "_by"] = FV.delete(); } });
  wanted = false;
  if (!Object.keys(upd).length) return;
  inFlight = true; lastPush = Date.now();
  const giveUp = setTimeout(() => { if (!inFlight) return; inFlight = false; wanted = true; setNote("Still syncing — will keep trying."); schedule(20000); }, 25000);
  db.collection("progress").doc(user.uid).set(upd, { merge: true }).then(() => {
    clearTimeout(giveUp); inFlight = false;
    Object.assign(meta.sent, sentNow);
    for (const [f, j] of Object.entries(sentNow)) if (/^rec_(ctx_|fctx_|free$)/.test(f)) { try { meta.base[f] = JSON.parse(j).glf.ts || 0; } catch {} }   // §8.3 now in step
    saveMeta();
    rlog("info", "sync.push", { recs: Object.keys(sentNow) });
    setNote("Synced across your devices.");
    if (wanted) schedule(1500);
  }).catch(e => {
    clearTimeout(giveUp); inFlight = false; wanted = true;
    rlog("error", "sync.push.fail", { code: errCode(e) });
    setNote("Couldn't sync (" + errCode(e) + ") — your reading is safe on this device and will retry.", true);
    schedule(20000);
  });
}
bus.on("dirty", (id, opts = {}) => {
  if (!user) return;
  if (opts.follow) { if (!pushT) schedule(60000 - (Date.now() - lastPush)); }  // playback: ≤ once a minute
  else schedule(1500);
});
bus.on("audio:pause", () => schedule(300));
bus.on("history", () => { if (user) schedule(3000); });          // §8.7 a session sealed, removed or restored
document.addEventListener("visibilitychange", () => {
  if (document.visibilityState === "hidden") { E.saveViewNow(); push(); }   // the line being read is taken before it goes up
  else if (user && db) pull();
});
window.addEventListener("pagehide", () => { E.saveViewNow(); push(); });
window.addEventListener("online", () => { if (user && db) pull(); else if (meta.signedIn && !sdk) { setNote("Connecting…"); loadSdk(); } });

/* reactivation: read the server before writing again */
function pull() {
  hydrated = false; startOpening();
  const open = setTimeout(() => { hydrated = true; }, 8000);
  db.collection("progress").doc(user.uid).get({ source: "server" })
    .then(s => applyDoc(s.data() || {})).catch(() => {})
    .then(() => { clearTimeout(open); hydrated = true; push(); });
}

/* ---------- identity ---------- */
function onAuth(u) {
  if (unsub) { unsub(); unsub = null; }
  user = u || null; authKnown = true;
  meta.signedIn = !!user;
  if (user) meta.email = user.email || ""; else delete meta.email;
  if (user && meta.ownerUid !== user.uid) { meta.ownerUid = user.uid; meta.sent = {}; meta.seen = {}; meta.base = {}; }   // a new account: compare everything afresh
  saveMeta();
  if (user) attach(); else { hydrated = false; setNote(""); }
  rlog("info", "sync.auth", { signedIn: !!user });
  rerender();
}
function attach() {
  hydrated = false; lastDoc = {}; startOpening();
  setNote("Syncing…");
  unsub = db.collection("progress").doc(user.uid).onSnapshot(snap => {
    if (snap.metadata.fromCache && !hydrated) return;
    applyDoc(snap.data() || {}, snap.metadata.fromCache || snap.metadata.hasPendingWrites);
    if (!hydrated) { hydrated = true; push(); }
    if (!snap.metadata.hasPendingWrites && !note.err) setNote("Synced across your devices.");
  }, e => {
    rlog("error", "sync.listen", { code: errCode(e) });
    setNote("Couldn't sync (" + errCode(e) + ") — your reading is safe on this device and will retry.", true);
    setTimeout(() => { if (user) attach(); }, 20000);
  });
}
async function signIn() {
  setNote("Opening Google sign-in…");
  if (!(await loadSdk())) return;
  const provider = new firebase.auth.GoogleAuthProvider();
  auth.signInWithPopup(provider).catch(e => {
    const c = errCode(e);
    if (c === "auth/popup-blocked" || c === "auth/cancelled-popup-request" || c === "auth/operation-not-supported-in-this-environment") {
      meta.signedIn = true; saveMeta();                            // reload after the redirect brings the SDK back
      auth.signInWithRedirect(provider).catch(err => setNote("Sign-in failed (" + errCode(err) + ").", true));
    } else if (c !== "auth/popup-closed-by-user") setNote("Sign-in failed (" + c + ").", true);
    else setNote("");
  });
}

/* ---------- account row in the Menu ---------- */
function rerender() { const box = document.getElementById("acctBox"); if (box) bus.emit("account:render", box); }
bus.on("account:render", box => {
  if (user) {
    box.innerHTML = `<div class="menu-row"><div style="min-width:0"><span class="menu-label">Sync</span><p class="menu-note">${esc(user.email || "Signed in")}</p><p class="menu-note" id="syncNote">${esc(note.text)}</p></div><span class="menu-spacer"></span><button class="ang-go" id="signOut" style="flex:none">Sign out</button></div>`;
    box.querySelector("#signOut").onclick = () => auth.signOut().catch(() => {});
  } else if (meta.signedIn && !authKnown) {                     // §8.6 signed in before: never shown as signed out while Google answers
    box.innerHTML = `<div class="menu-row"><div style="min-width:0"><span class="menu-label">Sync</span><p class="menu-note">${esc(meta.email || "Signed in")}</p><p class="menu-note" id="syncNote">${esc(note.text || "Connecting…")}</p></div></div>`;
  } else {
    box.innerHTML = `<div class="menu-row"><div><span class="menu-label">Sync</span><p class="menu-note" id="syncNote">${esc(note.text || "Optional — keep your place, Sehaj Paaths & favourites in step across your devices.")}</p></div><span class="menu-spacer"></span><button id="syncBtn" style="flex:none">Sign in with Google</button></div>`;
    box.querySelector("#syncBtn").onclick = signIn;
  }
});

/* ---------- build freshness (§11.1) ---------- */
let lastBuildCheck = 0;
function checkBuild() {
  if (Date.now() - lastBuildCheck < 600000) return;
  lastBuildCheck = Date.now();
  fetch(location.pathname, { cache: "no-store" }).then(r => r.text()).then(t => {
    const m = /reader-build:([\w.-]+)/.exec(t);
    if (!m || m[1] === BUILD || ls.raw("upd-seen") === m[1]) return;
    try { localStorage.setItem("gurbani-reader:upd-seen", m[1]); } catch {}
    showFloat("A new version is ready", [["Refresh", () => location.reload()]], 0, "version");
  }).catch(() => {});
}
window.addEventListener("focus", checkBuild);

export function initSync() {
  // §8.8 from here on (the app is open at its own place) the reader's moves count
  bus.on("ctx", () => { noteAct(); schedule(1500); });
  bus.on("head", (id, h, opts) => { if (id === activeCtx() && !(opts && (opts.remote || opts.rebuilt))) noteAct(); });
  setTimeout(checkBuild, 5000);
  if (meta.signedIn) (window.requestIdleCallback || (f => setTimeout(f, 800)))(() => loadSdk(), { timeout: 1000 });
}
