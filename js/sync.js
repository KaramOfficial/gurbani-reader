/* Cloud sync (optional): Google sign-in, one Firestore doc per user
   (progress/{uid}, shared with the Nitnem Tracker — merge writes only,
   never touching its fields). Wire-compatible with the previous Reader:

     rec_paaths        {"list":[{id,name}]}
     rec_ctx_<paathId> {"glf":{mode:"ang",item,idx,start,ts,pv}}
     rec_free          {"glf":{...}}            (free Ang reading's head)
     <field>_at / _by  server stamp / writer device id
     pres_<paathId>    {cid:{name,playing,at}}  screens on a Paath
     stop_<paathId>    {n,by,name}              "pause other screens"

   Rules: per-record last-writer-wins on the server stamp, plus one
   guard — a head older in READING time (glf.ts) never displaces a newer
   local one (the local one is republished instead). A device never
   applies its own writes. Pushes wait for the first server snapshot.
   One write in flight; a write that never settles is abandoned after
   25 s and the connection is recovered. Applying a record never moves
   the reader's view (the Recenter pill offers the new place). */

import { FIREBASE, BUILD } from "./config.js?v=t7";
import { ls, bus, rlog, paNum, esc } from "./util.js?v=t7";
import { player } from "./audio.js?v=t7";
import {
  getPaaths, applyPaathList, getHead, setHead, activeCtx, exportDataset, importDataset, paathById,
} from "./store.js?v=t7";
import * as E from "./engine.js?v=t7";
import { showFloat, toast } from "./ui.js?v=t7";

const META_KEY = "sync-v2";
const meta = Object.assign({ cid: null, ownerUid: null, everAccount: false, sent: {}, seen: {} }, ls.get(META_KEY, {}) || {});
if (!meta.cid) { const old = ls.get("sync-v1", null); meta.cid = (old && old.cid) || ("c" + Date.now().toString(36) + Math.random().toString(36).slice(2, 8)); }
const CID = meta.cid;
function saveMeta() { ls.set(META_KEY, meta); }
saveMeta();

let auth = null, db = null, user = null, unsub = null;
let hydrated = false, firstSnap = true, lastDoc = {};
let inFlight = false, wanted = false, flightSeq = 0, flightTimer = 0, lastPush = 0, retryT = 0;
let noteText = "", noteKind = "";
const stopSeen = {};

function sessionName() {
  const ua = navigator.userAgent;
  const b = /Edg\//.test(ua) ? "Edge" : /Firefox\//.test(ua) ? "Firefox" : /SamsungBrowser/.test(ua) ? "Samsung" : /Chrome\//.test(ua) ? "Chrome" : /Safari\//.test(ua) ? "Safari" : "Browser";
  const p = /Android/.test(ua) ? "Android" : /iPhone|iPad|iPod/.test(ua) ? "iOS" : /Mac/.test(ua) ? "Mac" : /Windows/.test(ua) ? "Windows" : /Linux/.test(ua) ? "Linux" : "";
  return b + (p ? " · " + p : "");
}
function setNote(text, kind = "") { noteText = text; noteKind = kind; const el = document.getElementById("syncNote"); if (el) el.textContent = text; }
function errCode(e) { return (e && (e.code || e.name)) || "error"; }

/* ---------- records ---------- */
function canonHead(g) { if (!g) return null; const o = { mode: g.mode, item: g.item, idx: g.idx, start: g.start ?? null, ts: g.ts || 0 }; if (g.pv) o.pv = g.pv; return o; }
function localRecords() {
  const out = {};
  const P = getPaaths();
  out.rec_paaths = { list: P.list.map(p => ({ id: p.id, name: p.name })) };
  P.list.forEach(p => { const h = getHead("paath:" + p.id); if (h) out["rec_ctx_" + p.id] = { glf: canonHead(h) }; });
  const f = getHead("free"); if (f) out.rec_free = { glf: canonHead(f) };
  return out;
}
function stampMs(v) { try { return v && typeof v.toMillis === "function" ? v.toMillis() : (typeof v === "number" ? v : null); } catch { return null; } }

function applyDoc(data, fromCache) {
  lastDoc = data || {};
  const fields = Object.keys(lastDoc);
  let moved = null;
  for (const f of fields) {
    if (!(f === "rec_paaths" || f === "rec_free" || f.startsWith("rec_ctx_")) || /_(at|by)$/.test(f)) continue;
    const at = stampMs(lastDoc[f + "_at"]), by = lastDoc[f + "_by"];
    if (at == null) continue;                       // pending echo
    if (by === CID) { meta.seen[f] = Math.max(meta.seen[f] || 0, at); continue; }
    if ((meta.seen[f] || 0) >= at) continue;
    let rec = null; try { rec = JSON.parse(lastDoc[f]); } catch { continue; }
    meta.seen[f] = at;
    if (f === "rec_paaths") {
      if (rec && Array.isArray(rec.list) && rec.list.length) { applyPaathList(rec.list); meta.sent[f] = JSON.stringify({ list: rec.list.map(p => ({ id: p.id, name: p.name })) }); }
      continue;
    }
    const ctx = f === "rec_free" ? "free" : "paath:" + f.slice(8);
    if (ctx !== "free" && !paathById(ctx.slice(6))) continue;
    const g = rec && rec.glf; if (!g) continue;
    const local = getHead(ctx);
    if (local && (local.ts || 0) > (g.ts || 0)) { wanted = true; continue; }     // stale republication: ours is newer
    if (ctx === activeCtx() && !player.paused) { wanted = true; continue; }      // the playing device supersedes
    const same = local && local.mode === g.mode && local.item === g.item && local.idx === g.idx;
    setHead(ctx, { ...g, t: g.start }, { remote: true });
    meta.sent[f] = JSON.stringify({ glf: canonHead(getHead(ctx)) });
    rlog("info", "sync.apply", { f, item: g.item, idx: g.idx, by });
    if (!same && ctx === activeCtx()) moved = g;
  }
  // presence + stop commands
  const pres = {};
  const now = Date.now();
  for (const f of fields) {
    if (f.startsWith("pres_") && !/_(at|by)$/.test(f)) {
      let m = {}; try { m = JSON.parse(lastDoc[f]) || {}; } catch {}
      const id = f.slice(5); let others = 0, playing = false;
      Object.entries(m).forEach(([cid, e]) => { if (cid === CID || !e) return; if (now - (e.at || 0) < 150000) { others++; if (e.playing && now - (e.at || 0) < 60000) playing = true; } });
      pres[id] = { others, playing };
    }
    if (f.startsWith("stop_") && !/_(at|by)$/.test(f)) {
      let s = null; try { s = JSON.parse(lastDoc[f]); } catch {}
      const id = f.slice(5);
      if (!s || s.by === CID) { if (s) stopSeen[id] = Math.max(stopSeen[id] || 0, s.n || 0); continue; }
      if (firstSnap || stopSeen[id] == null) { stopSeen[id] = s.n || 0; continue; }   // history, not a command
      if ((s.n || 0) > stopSeen[id]) {
        stopSeen[id] = s.n;
        if (activeCtx() === "paath:" + id && !player.paused) {
          player.pause();
          rlog("info", "stop.received", { id, from: s.name });
          showFloat("⏸ Paused here — stopped from " + (s.name || "another screen"), null, null, 10000);
        }
      }
    }
  }
  bus.emit("presence", pres);
  if (!fromCache) firstSnap = false;
  saveMeta();
  if (moved) {
    E.evaluate();
    const lbl = moved.mode === "ang" ? "ਅੰਗ " + paNum(moved.item) : "";
    showFloat("Your place moved on another screen" + (lbl ? " · " + lbl : ""), () => E.recenter(), "Go there", 9000);
  }
}

/* ---------- push ---------- */
function push() {
  if (!user || !db || !hydrated) return;
  if (inFlight) { wanted = true; return; }
  const recs = localRecords();
  const upd = {}; const sentNow = {};
  const FV = firebase.firestore.FieldValue;
  for (const [f, rec] of Object.entries(recs)) {
    const json = JSON.stringify(rec);
    if (meta.sent[f] === json) continue;
    upd[f] = json; upd[f + "_at"] = FV.serverTimestamp(); upd[f + "_by"] = CID; sentNow[f] = json;
  }
  // Paaths removed from the list lose their cloud record
  const ids = new Set(getPaaths().list.map(p => p.id));
  Object.keys(lastDoc).forEach(f => {
    if (f.startsWith("rec_ctx_") && !/_(at|by)$/.test(f) && !ids.has(f.slice(8))) {
      upd[f] = FV.delete(); upd[f + "_at"] = FV.delete(); upd[f + "_by"] = FV.delete();
    }
  });
  wanted = false;
  if (!Object.keys(upd).length) return;
  inFlight = true; lastPush = Date.now();
  const flight = ++flightSeq;
  clearTimeout(flightTimer);
  flightTimer = setTimeout(() => {
    if (flight !== flightSeq || !inFlight) return;
    flightSeq++; inFlight = false; wanted = true;
    rlog("warn", "sync.wedged", {});
    setNote("Still syncing — will keep trying.");
    recover();
  }, 25000);
  const slowT = setTimeout(() => { if (inFlight && flight === flightSeq) setNote("Still syncing — will keep trying."); }, 12000);
  db.collection("progress").doc(user.uid).set(upd, { merge: true }).then(() => {
    clearTimeout(slowT);
    if (flight !== flightSeq) return;
    clearTimeout(flightTimer); inFlight = false;
    Object.assign(meta.sent, sentNow); saveMeta();
    rlog("info", "sync.push", { recs: Object.keys(sentNow) });
    setNote("Synced across your devices.");
    if (wanted) setTimeout(push, 300);
  }).catch(e => {
    clearTimeout(slowT);
    if (flight !== flightSeq) return;
    clearTimeout(flightTimer); inFlight = false; wanted = true;
    rlog("error", "sync.error", { tag: "push", code: errCode(e) });
    console.error("[reader-sync]", e);
    setNote("Couldn't sync (" + errCode(e) + ") — your reading is safe on this device and will retry.", "err");
    clearTimeout(retryT); retryT = setTimeout(push, 20000);
  });
}
let dirtyT = 0;
bus.on("dirty", () => { if (!user) return; clearTimeout(dirtyT); dirtyT = setTimeout(push, Math.max(0, 1500 - (Date.now() - lastPush))); });
setInterval(() => { if (user && hydrated && (wanted || !inFlight)) push(); }, 5000);

let lastRecover = 0;
function recover() {
  if (!db || Date.now() - lastRecover < 30000) return;
  lastRecover = Date.now();
  db.disableNetwork().catch(() => {}).then(() => db.enableNetwork()).catch(() => {});
}

/* ---------- presence ---------- */
function writePresence(remove = false) {
  if (!user || !db || !hydrated) return;
  const ctx = activeCtx(); if (!ctx.startsWith("paath:")) return;
  const id = ctx.slice(6), f = "pres_" + id;
  let m = {}; try { m = JSON.parse(lastDoc[f] || "{}") || {}; } catch {}
  const now = Date.now();
  Object.keys(m).forEach(k => { if (!m[k] || now - (m[k].at || 0) > 600000) delete m[k]; });
  if (remove) delete m[CID]; else m[CID] = { name: sessionName(), playing: !player.paused, at: now };
  const FV = firebase.firestore.FieldValue;
  db.collection("progress").doc(user.uid).set({ [f]: JSON.stringify(m), [f + "_at"]: FV.serverTimestamp(), [f + "_by"]: CID }, { merge: true }).catch(e => rlog("warn", "presence.error", { code: errCode(e) }));
}
bus.on("audio:play", () => writePresence());
bus.on("audio:pause", () => writePresence());
bus.on("ctx", () => writePresence());
setInterval(() => { if (document.visibilityState === "visible") writePresence(); }, 90000);
bus.on("presence:stop", id => {
  if (!user || !db) return;
  const FV = firebase.firestore.FieldValue;
  const f = "stop_" + id, n = Date.now();
  stopSeen[id] = n;
  db.collection("progress").doc(user.uid).set({ [f]: JSON.stringify({ n, by: CID, name: sessionName() }), [f + "_at"]: FV.serverTimestamp(), [f + "_by"]: CID }, { merge: true })
    .then(() => rlog("info", "stop.sent", { id })).catch(e => toast("Couldn't reach the other screens (" + errCode(e) + ")."));
});

/* ---------- reactivation: pull before writing again ---------- */
function rehydrate() {
  if (!user || !db) return;
  hydrated = false;
  const gate = setTimeout(() => { hydrated = true; }, 8000);
  db.collection("progress").doc(user.uid).get({ source: "server" }).then(s => { applyDoc(s.data() || {}, false); }).catch(() => {}).then(() => { clearTimeout(gate); hydrated = true; push(); writePresence(); });
}
document.addEventListener("visibilitychange", () => {
  if (document.visibilityState === "hidden") { if (user && hydrated) push(); }
  else rehydrate();
});
window.addEventListener("online", rehydrate);
window.addEventListener("pagehide", () => { if (user && hydrated) { push(); writePresence(true); } });

/* ---------- identity: per-account datasets ---------- */
function acctKey(uid) { return "acct:" + (uid || "guest"); }
function switchIdentity(newUid) {
  if ((meta.ownerUid || null) === (newUid || null)) return false;
  const neverOwned = !meta.everAccount && !meta.ownerUid;
  if (newUid && neverOwned) {
    // the first account ever adopts the data already here
    meta.ownerUid = newUid; meta.everAccount = true; meta.sent = {}; meta.seen = {}; saveMeta();
    return false;
  }
  ls.set(acctKey(meta.ownerUid), exportDataset());
  const incoming = ls.get(acctKey(newUid), null);
  meta.ownerUid = newUid || null; if (newUid) meta.everAccount = true;
  meta.sent = {}; meta.seen = {}; saveMeta();
  importDataset(incoming);
  rlog("info", "sync.identity", { to: newUid ? "account" : "guest", restored: !!incoming });
  return true;
}

function attach() {
  if (unsub) { unsub(); unsub = null; }
  hydrated = false; firstSnap = true; lastDoc = {};
  setNote("Syncing…");
  unsub = db.collection("progress").doc(user.uid).onSnapshot({ includeMetadataChanges: true }, snap => {
    const fromCache = snap.metadata.fromCache;
    if (!fromCache || hydrated) applyDoc(snap.data() || {}, fromCache);
    if (!fromCache && !hydrated) { hydrated = true; rlog("info", "sync.hydrated", {}); push(); writePresence(); }
    if (!snap.metadata.hasPendingWrites && !fromCache && noteKind !== "err") setNote("Synced across your devices.");
  }, e => {
    rlog("error", "sync.error", { tag: "listen", code: errCode(e) });
    console.error("[reader-sync]", e);
    setNote("Couldn't sync (" + errCode(e) + ") — your reading is safe on this device and will retry.", "err");
    setTimeout(() => { if (user) attach(); }, 20000);
  });
}

/* ---------- account UI ---------- */
bus.on("account:render", box => {
  const logBtn = `<p class="menu-note"><button class="ang-go" id="logBtn" type="button" style="flex:none">View app logs</button></p>`;
  if (!auth) { box.innerHTML = `<div class="menu-row"><div><span class="menu-label">Sync</span><p class="menu-note">Cloud sync isn't available in this browser — your reading is kept on this device.</p>${logBtn}</div></div>`; return; }
  if (user) {
    box.innerHTML = `<div class="menu-row"><div style="min-width:0"><span class="menu-label">Sync</span><p class="menu-note">${esc(user.email || "Signed in")}</p><p class="menu-note" id="syncNote">${esc(noteText)}</p>${logBtn}</div><span class="menu-spacer"></span><button class="ang-go" id="signOut" style="flex:none">Sign out</button></div>`;
    box.querySelector("#signOut").onclick = () => auth.signOut().catch(() => {});
  } else {
    box.innerHTML = `<div class="menu-row"><div><span class="menu-label">Sync</span><p class="menu-note" id="syncNote">${esc(noteText || "Optional — sync your place & Sehaj Paaths across devices.")}</p>${logBtn}</div><span class="menu-spacer"></span><button id="syncBtn" style="flex:none">Sign in with Google</button></div>`;
    box.querySelector("#syncBtn").onclick = signIn;
  }
});
function signIn() {
  const provider = new firebase.auth.GoogleAuthProvider();
  auth.signInWithPopup(provider).catch(e => {
    const c = errCode(e);
    if (c === "auth/popup-blocked" || c === "auth/cancelled-popup-request" || c === "auth/operation-not-supported-in-this-environment") auth.signInWithRedirect(provider).catch(err => setNote("Sign-in failed (" + errCode(err) + ")."));
    else if (c !== "auth/popup-closed-by-user") setNote("Sign-in failed (" + c + ").", "err");
  });
}
function rerenderAccount() { const box = document.getElementById("acctBox"); if (box) bus.emit("account:render", box); }

/* ---------- build freshness ---------- */
let lastBuildCheck = 0;
function checkBuild() {
  if (Date.now() - lastBuildCheck < 600000) return;
  lastBuildCheck = Date.now();
  fetch(location.pathname, { cache: "no-store" }).then(r => r.text()).then(t => {
    const m = /reader-build:([\w.-]+)/.exec(t);
    if (!m || m[1] === BUILD) return;
    if (ls.raw("upd-seen") === m[1]) return;
    try { localStorage.setItem("gurbani-reader:upd-seen", m[1]); } catch {}
    showFloat("A newer Reader version is ready", () => location.reload(), "Refresh", 0);
  }).catch(() => {});
}
window.addEventListener("focus", checkBuild);

/* ---------- init ---------- */
export function initSync(onDataset) {
  setTimeout(checkBuild, 5000);
  if (!window.firebase || !firebase.initializeApp) { rlog("warn", "sync.unavailable", {}); return; }
  try {
    firebase.initializeApp(FIREBASE);
    auth = firebase.auth();
    db = firebase.firestore();
    try { db.settings({ experimentalAutoDetectLongPolling: true, merge: true }); } catch {}
    try { db.enablePersistence({ synchronizeTabs: true }).catch(() => {}); } catch {}
  } catch (e) { rlog("error", "sync.init", String(e && e.message)); auth = db = null; return; }
  auth.getRedirectResult().catch(e => setNote("Sign-in failed (" + errCode(e) + ").", "err"));
  auth.onAuthStateChanged(u => {
    const prevUser = user;
    if (prevUser && unsub && (!u || u.uid !== prevUser.uid)) { writePresence(true); unsub(); unsub = null; }
    user = u || null;
    const changed = switchIdentity(user ? user.uid : null);
    if (changed) onDataset();
    if (user) attach(); else { hydrated = false; setNote(""); }
    rlog("info", "sync.auth", { signedIn: !!user });
    rerenderAccount();
  });
}
