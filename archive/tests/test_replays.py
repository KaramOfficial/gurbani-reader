import asyncio, json, re, sys, os, time
import os as _os
sys.path.insert(0, _os.path.dirname(_os.path.abspath(__file__)))
from test_modes import browser, URL, LS, CH, JAPJI, V2, SILENT
from playwright.async_api import async_playwright

# STUB4 / route_stub4 / spage4 copied verbatim from test_sync4.py
# (that file runs its suite at import, so it cannot be imported).
STUB4 = b"""
if(!window.firebase){
  window.__fakeDb = { docs: {}, listeners: {}, presDocs: {}, presListeners: {}, setCalls: 0, setCallsByUid: {}, updCalls: 0, hangNextSets: 0,
                      netOff: 0, netOn: 0, settingsSeen: null, persistenceSeen: false, txGetDoc: null, txCommits: 0, failNextSets: 0, failCode: null };
  window.__fakeUser = { uid: "uid-a", email: "a@example.com" };
  window.__fakeClock = 1900000000000;
  /* DESIGN-FINAL floor stub (v5): collection-aware -- progress/{uid}
     stays the alias of __fakeDb.docs[uid] so every pre-floor test's
     observability survives; presence/{uid} lives in presDocs. Adds
     update() with dot-notation leaf paths (rejecting not-found on an
     absent doc, like Firestore) and runTransaction with a
     __fakeDb.txGetDoc override hook (a function(coll, uid) returning
     the data the transaction's get() should see, or null) so the
     reseed race is testable. */
  function fakeStore(coll){ return coll === "presence" ? window.__fakeDb.presDocs : window.__fakeDb.docs; }
  function fakeListeners(coll){ return coll === "presence" ? window.__fakeDb.presListeners : window.__fakeDb.listeners; }
  function fakeSnapOf(coll, uid){ var d = fakeStore(coll)[uid] || null; return { exists: !!d, metadata: { hasPendingWrites: false, fromCache: false }, data: function(){ return d || {}; } }; }
  function fakeNotifyOf(coll, uid){ var s = fakeSnapOf(coll, uid); (fakeListeners(coll)[uid] || []).slice().forEach(function(cb){ cb(s); }); }
  window.__fakeSnap = function(uid){ return fakeSnapOf("progress", uid); };
  window.__fakeNotify = function(uid){ fakeNotifyOf("progress", uid); };
  window.__fakePresSnap = function(uid){ return fakeSnapOf("presence", uid); };
  window.__fakePresNotify = function(uid){ fakeNotifyOf("presence", uid); };
  function fakeApply(cur, obj){
    for(var k in obj){
      var v = obj[k];
      if(k.indexOf(".") >= 0){
        var parts = k.split("."), node = cur;
        for(var i = 0; i < parts.length - 1; i++){ if(!node[parts[i]] || typeof node[parts[i]] !== "object") node[parts[i]] = {}; node = node[parts[i]]; }
        if(v === "__DELETE__") delete node[parts[parts.length - 1]]; else node[parts[parts.length - 1]] = v;
      } else if(v === "__DELETE__") delete cur[k];
      else cur[k] = v;
    }
    return cur;
  }
  function fakeDoc(coll, uid){
    return {
      __coll: coll, __uid: uid,
      get: function(){ return Promise.resolve(fakeSnapOf(coll, uid)); },
      set: function(obj){ window.__fakeDb.setCalls++; window.__fakeDb.setCallsByUid[uid] = (window.__fakeDb.setCallsByUid[uid] || 0) + 1;
        if(window.__fakeDb.failNextSets > 0){ window.__fakeDb.failNextSets--; return Promise.reject({ code: window.__fakeDb.failCode || "unavailable", message: "injected failure" }); }
        if(window.__fakeDb.hangNextSets > 0){ window.__fakeDb.hangNextSets--; return new Promise(function(){}); }
        var store = fakeStore(coll); store[uid] = fakeApply(store[uid] || {}, obj);
        fakeNotifyOf(coll, uid); return Promise.resolve(); },
      update: function(obj){ window.__fakeDb.updCalls++;
        var store = fakeStore(coll);
        if(!store[uid]) return Promise.reject({ code: "not-found", message: "No document to update" });
        store[uid] = fakeApply(store[uid], obj);
        fakeNotifyOf(coll, uid); return Promise.resolve(); },
      delete: function(){ window.__fakeDb.delCalls = (window.__fakeDb.delCalls || 0) + 1;
        var store = fakeStore(coll); delete store[uid];
        fakeNotifyOf(coll, uid); return Promise.resolve(); },
      onSnapshot: function(a, b, c){ var cb = (typeof a === 'function') ? a : b; var L = fakeListeners(coll); (L[uid] = L[uid] || []).push(cb); setTimeout(function(){ cb(fakeSnapOf(coll, uid)); }, 0); return function(){}; }
    };
  }
  var authFn = function(){ return {
    onAuthStateChanged: function(cb){ window.__authCb = cb; setTimeout(function(){ cb(window.__fakeUser); }, 0); },
    signInWithPopup: function(){ return Promise.resolve(); },
    signInWithRedirect: function(){ return Promise.resolve(); },
    signOut: function(){ window.__authCb(null); }
  }; };
  authFn.GoogleAuthProvider = function(){};
  var fsFn = function(){ return {
    settings: function(s){ window.__fakeDb.settingsSeen = s; },
    enablePersistence: function(o){ window.__fakeDb.persistenceSeen = o; return Promise.resolve(); },
    disableNetwork: function(){ window.__fakeDb.netOff++; return Promise.resolve(); },
    enableNetwork: function(){ window.__fakeDb.netOn++; return Promise.resolve(); },
    collection: function(name){ return { doc: function(uid){ return fakeDoc(name || "progress", uid); } }; },
    runTransaction: function(fn){
      var staged = [];
      var tx = {
        get: function(ref){
          if(typeof window.__fakeDb.txGetDoc === "function"){ var d = window.__fakeDb.txGetDoc(ref.__coll, ref.__uid); return Promise.resolve({ exists: !!d, data: function(){ return d || {}; } }); }
          return Promise.resolve(fakeSnapOf(ref.__coll, ref.__uid));
        },
        set: function(ref, obj){ staged.push({ ref: ref, obj: obj }); }
      };
      return Promise.resolve().then(function(){ return fn(tx); }).then(function(res){
        staged.forEach(function(st){ var store = fakeStore(st.ref.__coll); store[st.ref.__uid] = fakeApply(store[st.ref.__uid] || {}, st.obj); window.__fakeDb.txCommits++; window.__fakeDb.setCalls++; fakeNotifyOf(st.ref.__coll, st.ref.__uid); });
        return res;
      });
    }
  }; };
  fsFn.FieldValue = { serverTimestamp: function(){ window.__fakeClock += 1000; return window.__fakeClock; }, delete: function(){ return "__DELETE__"; } };
  window.firebase = { initializeApp: function(){}, auth: authFn, firestore: fsFn };
}
"""

async def route_stub4(route):
    u = route.request.url
    if "firebasejs" in u: await route.fulfill(status=200, content_type="application/javascript", body=STUB4); return
    m = re.search(r"chunk-(\d+-\d+)\.json", u)
    if m and m.group(1) in CH: await route.fulfill(status=200, content_type="application/json", headers={"Access-Control-Allow-Origin": "*"}, body=CH[m.group(1)]); return
    if "japji_sahib.json" in u: await route.fulfill(status=200, content_type="application/json", headers={"Access-Control-Allow-Origin": "*"}, body=JAPJI); return
    if re.search(r"ang\d+\.v2\.json", u): await route.fulfill(status=200, content_type="application/json", headers={"Access-Control-Allow-Origin": "*"}, body=V2); return
    if u.endswith(".mp3"): await route.fulfill(status=200, headers={"Accept-Ranges": "bytes"}, content_type="audio/mpeg", body=SILENT); return
    if u.startswith("https://fonts.g"): await route.abort(); return
    await route.continue_()

async def spage4(pw, seed=None):
    b = await browser(pw)
    ctx = await b.new_context(viewport={"width": 412, "height": 880})
    pg = await ctx.new_page()
    init = "sessionStorage.setItem('__loads', String((+sessionStorage.getItem('__loads') || 0) + 1));"
    if seed:
        init += "(() => { if(!sessionStorage.getItem('__tseed')){ sessionStorage.setItem('__tseed','1'); const s = %s; for (const k in s) localStorage.setItem(k, s[k]); } })()" % json.dumps(seed)
    await pg.add_init_script(init)
    await pg.route("**/*", route_stub4)
    await pg.goto(URL)
    await pg.wait_for_timeout(4500)
    return b, pg

def J(s): return json.loads(s) if s else None

def focus_rec(ang, ts, t=55, idx=7):
    return {"mode": "ang", "item": ang, "idx": idx, "start": 40.0, "t": t, "ts": ts, "pv": None}

# Incident replays for the 2026-11-29 v2 rewrite — the seven hostile
# sequences from the design review, scripted end-to-end against the
# same fake-Firestore stub as test_sync4. Each replay names the
# failure it re-enacts. Run with READER_DIR pointed at the repo:
#   READER_DIR=~/workspace/gurbani-reader-repo qa-venv/bin/python test_replays.py

fails = []
def check(name, cond, extra=""):
    print(("PASS " if cond else "FAIL ") + name + ((" | " + str(extra)) if extra else ""))
    if not cond: fails.append(name)

PAATHS = json.dumps({"list": [{"id": "p1", "name": "Sehaj Paath ੧"}, {"id": "p2", "name": "Sehaj Paath ੨"}, {"id": "p3", "name": "Sehaj Paath ੩"}, {"id": "p4", "name": "Sehaj Paath ੪"}], "current": "p1"})

def head(ang, idx, ts, start=40.0):
    return {"mode": "ang", "item": ang, "idx": idx, "start": start, "t": 0, "ts": ts, "pv": None}

def seed_base(ctx_g, focus_g, view=None):
    s = {
        "gurbani-reader:paaths-v1": PAATHS,
        "gurbani-reader:mode-v1": "paath",
        "gurbani-reader:recent-v1": json.dumps({"world": "paath", "mode": "ang", "id": "p1", "ts": 1760000000000}),
        "gurbani-reader:ctx-p1": json.dumps({"glf": ctx_g}),
        "gurbani-reader:focus-v1": json.dumps(focus_g),
    }
    if view: s["gurbani-reader:last-v1"] = json.dumps(view)
    return s

def inject_ctx(pg, glf, stamp=1900000099000, by="dforeignphone"):
    # DESIGN-FINAL floor: the foreign head arrives as a v3 section
    # record on the sec_* channel (the rec_ctx_* channel is dead —
    # a delivery there must change nothing; see test_final R-legacyfloor)
    rec = {"v": 3, "mode": glf["mode"], "item": glf["item"], "idx": glf["idx"], "start": glf["start"],
           "pv": glf.get("pv"), "actTs": glf["ts"], "dev": by, "reason": "assign", "intentTs": glf["ts"]}
    js = ("() => { const d = window.__fakeDb.docs['uid-a'] = window.__fakeDb.docs['uid-a'] || {};"
          " d['sec_paath_p1'] = %s; d['sec_paath_p1_at'] = %d; d['sec_paath_p1_by'] = '%s';"
          " window.__fakeNotify('uid-a'); }") % (json.dumps(json.dumps(rec)), stamp, by)
    return pg.evaluate(js)

async def ctx_focus(pg):
    ls = await pg.evaluate(LS)
    c = J(ls.get("gurbani-reader:ctx-p1")); f = J(ls.get("gurbani-reader:focus-v1"))
    return (c and c.get("glf")), f

async def cloud_ctx(pg):
    doc = await pg.evaluate("() => window.__fakeDb.docs['uid-a']")
    if not doc or not doc.get("sec_paath_p1"): return None
    return J(doc["sec_paath_p1"])

async def main():
    async with async_playwright() as pw:

        # ---------- (a) last night's clobber, replayed ----------
        # Phone reached Ang 200/9; cloud holds it. Desktop view sat on
        # Ang 196; a refresh re-planted the view place (196/39). The
        # head must survive everywhere: local ctx, live focus, cloud.
        view196 = {"mode": "ang", "id": None, "ang": 196, "y": 1200, "t": 0, "ts": 1760000000000,
                   "fl": {"item": 196, "idx": 39, "start": 236.7, "src": "view"}}
        b, pg = await spage4(pw, seed=seed_base(head(196, 38, 1760000000000, 232.3), head(196, 38, 1760000000000, 232.3), view196))
        await inject_ctx(pg, head(200, 9, 1760003600000, 56.2))
        await pg.wait_for_timeout(3500)
        await pg.evaluate("() => localStorage.setItem('gurbani-reader:last-v1', %s)" % json.dumps(json.dumps(view196)))
        await pg.reload(); await pg.wait_for_timeout(2500)
        await inject_ctx(pg, head(200, 9, 1760003600000, 56.2))
        await pg.wait_for_timeout(6000)
        c, f = await ctx_focus(pg); cl = await cloud_ctx(pg)
        check("R-a clobber: head stays 200/9 after view-restore refresh (ctx + focus + cloud)",
              bool(c and c["item"] == 200 and c["idx"] == 9 and f and f["item"] == 200 and f["idx"] == 9 and cl and cl["item"] == 200 and cl["idx"] == 9),
              (c, f, cl))
        await b.close()

        # ---------- (b) phone 03:52 reboot pattern ----------
        # The phone rebooted mid-night with the head already at 200/9
        # and a STALE view place (Ang 196) in last-v1. Boot must
        # restore the view without touching the head.
        b, pg = await spage4(pw, seed=seed_base(head(200, 9, 1760003600000, 56.2), head(200, 9, 1760003600000, 56.2), view196))
        await pg.wait_for_timeout(3000)
        c, f = await ctx_focus(pg); cl = await cloud_ctx(pg)
        check("R-b reboot: stale view place never demotes the head (200/9 kept, pushed as-is)",
              bool(c and c["item"] == 200 and c["idx"] == 9 and f and f["item"] == 200 and f["idx"] == 9 and cl and cl["item"] == 200),
              (c, f, cl))
        await b.close()

        # ---------- (c) sleep/wake: a stale device cannot overwrite ----------
        # This device slept with an OLD head (196/40) in every store,
        # including the v2 section store. The cloud meanwhile reached
        # 200/9. On wake the stale head must lose — locally and in the
        # cloud — never the other way round.
        stale_sec = {"paath:p1": {"v": 2, "mode": "ang", "item": 196, "idx": 40, "start": 243.0, "pv": None,
                                  "actTs": 1760000001000, "dev": "dstalephone", "reason": "follow", "intentTs": 0}}
        seed = seed_base(head(196, 40, 1760000001000, 243.0), head(196, 40, 1760000001000, 243.0))
        seed["gurbani-reader:v2-sections"] = json.dumps(stale_sec)
        seed["gurbani-reader:v2-meta"] = json.dumps({"migrated": 1})
        b, pg = await spage4(pw, seed=seed)
        await inject_ctx(pg, head(200, 9, 1760003600000, 56.2))
        await pg.wait_for_timeout(5000)
        c, f = await ctx_focus(pg); cl = await cloud_ctx(pg)
        check("R-c stale wake: cloud's newer head wins; the stale 196/40 never lands",
              bool(c and c["item"] == 200 and c["idx"] == 9 and f and f["item"] == 200 and cl and cl["item"] == 200 and cl["idx"] == 9),
              (c, f, cl))
        await b.close()

        # ---------- (d) offline reading, then reconnect: journal repairs the cloud ----------
        # Reading continued while the cloud never received it (the
        # cloud still holds the older 200/9). A reconcile must repair
        # the cloud to the genuinely-read position (210/12), because
        # the local activity time is newer.
        b, pg = await spage4(pw, seed=seed_base(head(196, 38, 1760000000000, 232.3), head(196, 38, 1760000000000, 232.3)))
        await inject_ctx(pg, head(200, 9, 1760003600000, 56.2))
        await pg.wait_for_timeout(3500)
        await pg.evaluate("""() => {
          const core = window.__readerSync.core;
          core.setHead('paath:p1', {mode:'ang', item:205, idx:3, start:100.0, pv:null}, 'follow');
          core.setHead('paath:p1', {mode:'ang', item:210, idx:12, start:200.0, pv:null}, 'follow');
          const d = window.__fakeDb.docs['uid-a'];
          d['sec_paath_p1'] = %s;   // the cloud never received the offline reading
          d['sec_paath_p1_at'] = 1900000099000; d['sec_paath_p1_by'] = 'dforeignphone';
        }""" % json.dumps(json.dumps({"v": 3, "mode": "ang", "item": 200, "idx": 9, "start": 56.2, "pv": None, "actTs": 1760003600000, "dev": "dforeignphone", "reason": "assign", "intentTs": 1760003600000})))
        await pg.evaluate("() => window.__readerSync.reconcile()")
        await pg.wait_for_timeout(5000)
        c, f = await ctx_focus(pg); cl = await cloud_ctx(pg)
        check("R-d offline repair: reconcile republishes the genuinely-read head (210/12) to the cloud",
              bool(cl and cl["item"] == 210 and cl["idx"] == 12 and c and c["item"] == 210 and c["idx"] == 12),
              (c, cl))
        await b.close()

        # ---------- (e) deliberate undo backward survives reconcile (Gemini §3) ----------
        # He read to 200/9, then deliberately undid back to 196/38.
        # The section store is then lost and the legacy stores are
        # restored from an old backup (200/9) — recovery must NOT
        # resurrect the abandoned 200/9: the journal's intent anchor
        # keeps the backward position.
        b, pg = await spage4(pw, seed=seed_base(head(196, 38, 1760000000000, 232.3), head(196, 38, 1760000000000, 232.3)))
        await inject_ctx(pg, head(200, 9, 1760003600000, 56.2))
        await pg.wait_for_timeout(3500)
        await pg.evaluate("""() => {
          window.__readerSync.core.setHead('paath:p1', {mode:'ang', item:196, idx:38, start:232.3, pv:null}, 'undo');
          localStorage.removeItem('gurbani-reader:v3-sections');   // the section store is lost; journal + anchors survive
          localStorage.setItem('gurbani-reader:ctx-p1', %s);
          localStorage.setItem('gurbani-reader:focus-v1', %s);
        }""" % (json.dumps(json.dumps({"glf": head(200, 9, 1760003600000, 56.2)})),
                json.dumps(json.dumps(head(200, 9, 1760003600000, 56.2)))))
        await pg.reload(); await pg.wait_for_timeout(2500)
        await inject_ctx(pg, head(200, 9, 1760003600000, 56.2))
        await pg.wait_for_timeout(6000)
        c, f = await ctx_focus(pg); cl = await cloud_ctx(pg)
        check("R-e undo anchor: the deliberate backward place (196/38) survives recovery + reconcile",
              bool(c and c["item"] == 196 and c["idx"] == 38 and f and f["item"] == 196 and f["idx"] == 38),
              (c, f, cl))
        await b.close()

        # ---------- (f) account switch with an in-flight push ----------
        # A push is wedged in flight for account A when the switch to
        # B lands. Nothing of A's may arrive in B's document, and A's
        # document stays exactly as it was.
        seed = {
            "gurbani-reader:paaths-v1": json.dumps({"list": [{"id": "p1", "name": "A Paath"}, {"id": "p2", "name": "Sehaj Paath ੨"}, {"id": "p3", "name": "Sehaj Paath ੩"}, {"id": "p4", "name": "Sehaj Paath ੪"}], "current": "p1"}),
            "gurbani-reader:ctx-p1": json.dumps({"glf": focus_rec(300, 1760000000000, t=10)}),
            "gurbani-reader:mode-v1": "free",
        }
        b, pg = await spage4(pw, seed=seed)
        docA0 = await pg.evaluate("() => JSON.stringify(window.__fakeDb.docs['uid-a'] || {})")
        await pg.evaluate("""() => {
          window.__fakeDb.hangNextSets = 1;
          window.__readerSync.core.setHead('paath:p1', {mode:'ang', item:305, idx:2, start:60.0, pv:null}, 'follow');
        }""")
        await pg.wait_for_timeout(2500)   # the push is now wedged in flight
        await pg.evaluate("() => { window.__fakeUser = {uid: 'uid-b', email: 'b@example.com'}; window.__authCb(window.__fakeUser); }")
        await pg.wait_for_timeout(5000)
        docB = await pg.evaluate("() => window.__fakeDb.docs['uid-b']")
        docA1 = await pg.evaluate("() => JSON.stringify(window.__fakeDb.docs['uid-a'] || {})")
        check("R-f switch mid-flight: B's doc receives nothing of A's; A's doc untouched",
              bool(not (docB and docB.get("sec_paath_p1")) and docA0 == docA1),
              (docB and list(docB.keys()), docA0 == docA1))
        await b.close()

        # ---------- (g) a deleted Paath is not resurrected by a stale list ----------
        # Another device deletes p2 (list without it lands). Then a
        # stale device re-delivers the OLD list (with p2). The
        # tombstone must keep p2 out of the library.
        b, pg = await spage4(pw, seed=seed_base(head(196, 38, 1760000000000, 232.3), head(196, 38, 1760000000000, 232.3)))
        lst_no_p2 = {"list": [{"id": "p1", "name": "Sehaj Paath ੧"}, {"id": "p3", "name": "Sehaj Paath ੩"}, {"id": "p4", "name": "Sehaj Paath ੪"}]}
        lst_with_p2 = {"list": [{"id": "p1", "name": "Sehaj Paath ੧"}, {"id": "p2", "name": "Sehaj Paath ੨"}, {"id": "p3", "name": "Sehaj Paath ੩"}, {"id": "p4", "name": "Sehaj Paath ੪"}]}
        await pg.evaluate("""() => { const d = window.__fakeDb.docs['uid-a'] = window.__fakeDb.docs['uid-a'] || {};
          d['rec_paaths'] = %s; d['rec_paaths_at'] = 1900000100000; d['rec_paaths_by'] = 'dother';
          window.__fakeNotify('uid-a'); }""" % json.dumps(json.dumps(lst_no_p2)))
        await pg.wait_for_timeout(4000)
        ls = await pg.evaluate(LS)
        pd1 = J(ls.get("gurbani-reader:paaths-v1"))
        check("R-g setup: remote deletion lands (p2 gone from the library)",
              bool(pd1 and all(p["id"] != "p2" for p in pd1["list"])), pd1 and [p["id"] for p in pd1["list"]])
        await pg.evaluate("""() => { const d = window.__fakeDb.docs['uid-a'];
          d['rec_paaths'] = %s; d['rec_paaths_at'] = 1900000200000; d['rec_paaths_by'] = 'dstale';
          window.__fakeNotify('uid-a'); }""" % json.dumps(json.dumps(lst_with_p2)))
        await pg.wait_for_timeout(4000)
        ls = await pg.evaluate(LS)
        pd2 = J(ls.get("gurbani-reader:paaths-v1"))
        check("R-g tombstone: the stale list cannot resurrect p2",
              bool(pd2 and all(p["id"] != "p2" for p in pd2["list"])), pd2 and [p["id"] for p in pd2["list"]])
        await b.close()

        # ---------- R-erasedata (row 97): erase completes only on a confirmed sign-out; cloud delete is the app's own ----------
        b, pg = await spage4(pw, seed=seed_base(head(210, 5, 1760000000000, 30.0), head(210, 5, 1760000000000, 30.0)))
        await pg.wait_for_timeout(3000)
        docA = await pg.evaluate("() => window.__fakeDb.docs['uid-a']")
        check("R-erasedata setup: the cloud doc exists", bool(docA and docA.get("sec_paath_p1")), docA and list(docA.keys()))
        await pg.evaluate("() => { window.__fakeDb.docs['uid-b'] = {sentinel: 1}; window.__fakeDb.presDocs['uid-a'] = window.__fakeDb.presDocs['uid-a'] || {}; }")
        await pg.evaluate("() => { const b = document.getElementById('cloudDelBtn'); b.click(); b.click(); }")
        await pg.wait_for_timeout(2500)
        gone = await pg.evaluate("() => ({prog: window.__fakeDb.docs['uid-a'] || null, pres: window.__fakeDb.presDocs['uid-a'] || null, other: window.__fakeDb.docs['uid-b'] || null, del: window.__fakeDb.delCalls || 0})")
        check("R-erasedata cloud delete removes BOTH docs for the uid — and no one else's",
              gone["prog"] is None and gone["pres"] is None and gone["other"] == {"sentinel": 1} and gone["del"] >= 2, gone)
        # erase on the signed-in device: sign-out is confirmed by the stub, so it completes
        await pg.evaluate("() => { const b = document.getElementById('eraseBtn'); b.click(); b.click(); }")
        await pg.wait_for_timeout(4000)
        h = await pg.evaluate("() => { const r = window.__readerSync.core.get('paath:p1'); return r ? {item: r.item, idx: r.idx} : null; }")
        stash = await pg.evaluate("() => { const s = localStorage.getItem('gurbani-reader:acct:uid-a'); if(!s) return null; const o = JSON.parse(s); const sec = o['gurbani-reader:v3-sections']; return sec ? JSON.parse(sec) : null; }")
        check("R-erasedata erase clears the live head", h is None, h)
        check("R-erasedata the parked copy (re-parked at sign-out) holds no erased head",
              not (stash and (stash.get("paath:p1") or {}).get("item") == 210), stash and list(stash.keys()))
        await pg.wait_for_timeout(5000)
        h2 = await pg.evaluate("() => { const r = window.__readerSync.core.get('paath:p1'); return r ? r.item : null; }")
        note2 = await pg.evaluate("() => document.getElementById('syncBtn').textContent")
        # SS8's erase claim is about the DATASET: signed out, no
        # settle may pull the cloud picture back into it. (The cloud
        # doc itself is the separate delete act's scope, above; the
        # stub re-signs-in on reload, which models a NEW sign-in --
        # a fresh sign-in restoring from the cloud is sync working,
        # not repopulation, so no reload assertion is made here.)
        check("R-erasedata the wiped dataset is not repopulated while signed out",
              h2 is None and "Sign in" in note2, (h2, note2))
        await b.close()

        # sign-out that cannot be confirmed: completion is refused, and stated
        b, pg = await spage4(pw, seed=seed_base(head(210, 5, 1760000000000, 30.0), head(210, 5, 1760000000000, 30.0)))
        await pg.wait_for_timeout(2000)
        await pg.evaluate("() => { window.__authCb = function(){}; }")   # the auth listener can no longer deliver the sign-out
        await pg.evaluate("() => { const b = document.getElementById('eraseBtn'); b.click(); b.click(); }")
        await pg.wait_for_timeout(8000)   # past the 5 s confirmation window
        notes = await pg.evaluate("() => { const el = document.getElementById('libNotes'); return el ? el.textContent : ''; }")
        check("R-erasedata an unconfirmable sign-out refuses completion — and says so",
              "Erase didn't finish" in notes, notes[:160])
        await b.close()

        # ---------- R-undelete (row 96): the tombstone is forever; a mistaken delete has a way back ----------
        # Local delete through the real Library surface: two taps on
        # the row's Delete button. The store archives {entry, head}
        # BEFORE the tombstone; the tombstone reaches the wire on
        # the next push; Undo re-creates under a NEW id.
        b, pg = await spage4(pw, seed=seed_base(head(210, 5, 1760000000000, 30.0), head(210, 5, 1760000000000, 30.0)))
        await pg.evaluate("() => window.__readerSync.core.setHead('paath:p2', {mode:'ang', item:220, idx:7, start:44.0, pv:null}, 'assign')")
        await pg.evaluate("() => document.getElementById('libraryBtn').click()")
        await pg.evaluate("() => { const n = document.getElementById('libraryNav'); if(n) n.click(); }")
        await pg.wait_for_timeout(600)
        await pg.evaluate("() => { const b = document.querySelector('#sheet [data-paath-del=\"p2\"]'); if(b) b.click(); }")
        await pg.evaluate("() => { const b = document.querySelector('#sheet [data-paath-del=\"p2\"]'); if(b) b.click(); }")
        await pg.wait_for_timeout(600)
        tomb = await pg.evaluate("() => window.__readerSync.core.tombstoneOf('paath:p2')")
        arch = await pg.evaluate("() => window.__readerSync.core.undoArchive()")
        check("R-undelete local delete tombstones at once and archives {entry, head} first",
              bool(tomb) and bool(arch) and (arch.get("entry") or {}).get("id") == "p2"
              and (arch.get("head") or {}).get("item") == 220 and (arch.get("head") or {}).get("idx") == 7,
              (tomb, arch))
        urow = await pg.evaluate("() => { const b = document.querySelector('#sheet [data-undo-delete]'); return b ? b.closest('.paath-row').textContent : null; }")
        check("R-undelete the Library shows the Deleted — Undo row while the archive stands",
              bool(urow) and "Sehaj Paath ੨" in urow, urow)
        await pg.wait_for_timeout(4000)
        doc = await pg.evaluate("() => window.__fakeDb.docs['uid-a']")
        wire = J(doc.get("rec_paaths")) if doc else None
        check("R-undelete the tombstone is on the wire (list without p2, deleted map with p2)",
              bool(wire) and all(p["id"] != "p2" for p in wire["list"]) and "p2" in (wire.get("deleted") or {}),
              wire and ([p["id"] for p in wire["list"]], wire.get("deleted")))
        # a stale list re-delivered cannot resurrect the old id
        lst_with_p2 = {"list": [{"id": "p1", "name": "Sehaj Paath ੧"}, {"id": "p2", "name": "Sehaj Paath ੨"}, {"id": "p3", "name": "Sehaj Paath ੩"}, {"id": "p4", "name": "Sehaj Paath ੪"}]}
        await pg.evaluate("""() => { const d = window.__fakeDb.docs['uid-a'];
          d['rec_paaths'] = %s; d['rec_paaths_at'] = 1900000300000; d['rec_paaths_by'] = 'dstale';
          window.__fakeNotify('uid-a'); }""" % json.dumps(json.dumps(lst_with_p2)))
        await pg.wait_for_timeout(4000)
        ls = await pg.evaluate(LS)
        pd = J(ls.get("gurbani-reader:paaths-v1"))
        check("R-undelete the old id's tombstone still filters stale applies",
              bool(pd) and all(p["id"] != "p2" for p in pd["list"]), pd and [p["id"] for p in pd["list"]])
        # Undo: a new Paath, a new id, the archived head
        await pg.evaluate("() => { const b = document.querySelector('#sheet [data-undo-delete]'); if(b) b.click(); }")
        await pg.wait_for_timeout(800)
        ls = await pg.evaluate(LS)
        pd = J(ls.get("gurbani-reader:paaths-v1"))
        newp = [p for p in (pd or {}).get("list", []) if p["name"] == "Sehaj Paath ੨"]
        nh = None
        if newp:
            nh = await pg.evaluate("(id) => { const r = window.__readerSync.core.get('paath:' + id); return r ? {item: r.item, idx: r.idx} : null; }", newp[0]["id"])
        tomb2 = await pg.evaluate("() => window.__readerSync.core.tombstoneOf('paath:p2')")
        arch2 = await pg.evaluate("() => window.__readerSync.core.undoArchive()")
        check("R-undelete Undo re-creates under a NEW id at the archived head; the old tombstone stands; the archive is spent",
              bool(len(newp) == 1 and newp[0]["id"] != "p2" and nh and nh["item"] == 220 and nh["idx"] == 7 and tomb2 and arch2 is None),
              (newp, nh, bool(tomb2), arch2))
        await b.close()

        # eviction, exactly: an unrelated LIST_SET leaves the archive
        # standing; session end (a fresh boot) clears it — and in the
        # clearing case the tombstone stands alone
        b, pg = await spage4(pw, seed=seed_base(head(210, 5, 1760000000000, 30.0), head(210, 5, 1760000000000, 30.0)))
        await pg.evaluate("() => { const c = window.__readerSync.core; c.setHead('paath:p2', {mode:'ang', item:220, idx:7, start:44.0, pv:null}, 'assign'); c.dispatch({type:'SECTION_DELETE', section:'paath:p2'}); }")
        await pg.evaluate("() => { const c = window.__readerSync.core; const cat = c.catalogue(); const l = cat.list.map(p => p.id === 'p3' ? {id:'p3', name:'Renamed Three'} : {id:p.id, name:p.name}); c.dispatch({type:'LIST_SET', data:{list:l, current:cat.current, defName:cat.defName}}); }")
        arch = await pg.evaluate("() => window.__readerSync.core.undoArchive()")
        check("R-undelete an unrelated LIST_SET leaves the archive standing",
              bool(arch) and (arch.get("entry") or {}).get("id") == "p2", arch)
        await pg.reload(); await pg.wait_for_timeout(6000)
        arch = await pg.evaluate("() => window.__readerSync.core.undoArchive()")
        tomb = await pg.evaluate("() => window.__readerSync.core.tombstoneOf('paath:p2')")
        ls = await pg.evaluate(LS)
        pd = J(ls.get("gurbani-reader:paaths-v1"))
        check("R-undelete session end clears the archive — the tombstone stands alone",
              arch is None and bool(tomb) and bool(pd) and all(p["id"] != "p2" for p in pd["list"]),
              (arch, bool(tomb), pd and [p["id"] for p in pd["list"]]))
        await b.close()

        # a conflicting catalogue apply clears it (the archived name re-created under a new id)
        b, pg = await spage4(pw, seed=seed_base(head(210, 5, 1760000000000, 30.0), head(210, 5, 1760000000000, 30.0)))
        await pg.evaluate("() => { const c = window.__readerSync.core; c.dispatch({type:'SECTION_DELETE', section:'paath:p2'}); }")
        await pg.evaluate("() => { const c = window.__readerSync.core; const cat = c.catalogue(); const l = cat.list.map(p => ({id:p.id, name:p.name})); l.push({id:'p9', name:'Sehaj Paath ੨'}); c.dispatch({type:'LIST_SET', data:{list:l, current:cat.current, defName:cat.defName}}); }")
        arch = await pg.evaluate("() => window.__readerSync.core.undoArchive()")
        tomb = await pg.evaluate("() => window.__readerSync.core.tombstoneOf('paath:p2')")
        check("R-undelete a conflicting apply (the name re-created) clears the archive; the tombstone stands",
              arch is None and bool(tomb), (arch, bool(tomb)))
        await b.close()

        # remote case (N1-companion): a tombstone arriving by remote
        # apply archives on THIS device before it lands; a tombstone
        # for a Paath this device never held archives nothing
        b, pg = await spage4(pw, seed=seed_base(head(210, 5, 1760000000000, 30.0), head(210, 5, 1760000000000, 30.0)))
        await pg.evaluate("() => window.__readerSync.core.setHead('paath:p2', {mode:'ang', item:220, idx:7, start:44.0, pv:null}, 'assign')")
        await pg.wait_for_timeout(3000)
        lst_full_del_p9 = {"list": [{"id": "p1", "name": "Sehaj Paath ੧"}, {"id": "p2", "name": "Sehaj Paath ੨"}, {"id": "p3", "name": "Sehaj Paath ੩"}, {"id": "p4", "name": "Sehaj Paath ੪"}], "deleted": {"p9": 1900000050000}}
        await pg.evaluate("""() => { const d = window.__fakeDb.docs['uid-a'] = window.__fakeDb.docs['uid-a'] || {};
          d['rec_paaths'] = %s; d['rec_paaths_at'] = 1900000050000; d['rec_paaths_by'] = 'dother';
          window.__fakeNotify('uid-a'); }""" % json.dumps(json.dumps(lst_full_del_p9)))
        await pg.wait_for_timeout(4000)
        arch = await pg.evaluate("() => window.__readerSync.core.undoArchive()")
        check("R-undelete a tombstone for a Paath this device never held archives nothing", arch is None, arch)
        lst_no_p2 = {"list": [{"id": "p1", "name": "Sehaj Paath ੧"}, {"id": "p3", "name": "Sehaj Paath ੩"}, {"id": "p4", "name": "Sehaj Paath ੪"}]}
        await pg.evaluate("""() => { const d = window.__fakeDb.docs['uid-a'];
          d['rec_paaths'] = %s; d['rec_paaths_at'] = 1900000100000; d['rec_paaths_by'] = 'dother';
          window.__fakeNotify('uid-a'); }""" % json.dumps(json.dumps(lst_no_p2)))
        await pg.wait_for_timeout(4000)
        arch = await pg.evaluate("() => window.__readerSync.core.undoArchive()")
        tomb = await pg.evaluate("() => window.__readerSync.core.tombstoneOf('paath:p2')")
        check("R-undelete a remote delete archives {entry, head} on this device before the tombstone lands",
              bool(tomb) and bool(arch) and (arch.get("entry") or {}).get("id") == "p2"
              and (arch.get("head") or {}).get("item") == 220 and (arch.get("head") or {}).get("idx") == 7,
              (bool(tomb), arch))
        await pg.evaluate("() => document.getElementById('libraryBtn').click()")
        await pg.evaluate("() => { const n = document.getElementById('libraryNav'); if(n) n.click(); }")
        await pg.wait_for_timeout(600)
        await pg.evaluate("() => { const b = document.querySelector('#sheet [data-undo-delete]'); if(b) b.click(); }")
        await pg.wait_for_timeout(800)
        ls = await pg.evaluate(LS)
        pd = J(ls.get("gurbani-reader:paaths-v1"))
        newp = [p for p in (pd or {}).get("list", []) if p["name"] == "Sehaj Paath ੨"]
        nh = None
        if newp:
            nh = await pg.evaluate("(id) => { const r = window.__readerSync.core.get('paath:' + id); return r ? {item: r.item, idx: r.idx} : null; }", newp[0]["id"])
        check("R-undelete the remote case's Undo re-creates under a new id at this device's archived head",
              bool(len(newp) == 1 and newp[0]["id"] != "p2" and nh and nh["item"] == 220 and nh["idx"] == 7), (newp, nh))
        await b.close()

    print("\n%d FAILURES" % len(fails) if fails else "\nALL PASS")
    return 1 if fails else 0

sys.exit(asyncio.run(main()))
