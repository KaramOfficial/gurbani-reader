import asyncio, json, re, sys
import os as _os
sys.path.insert(0, _os.path.dirname(_os.path.abspath(__file__)))
from test_modes import browser, URL, LS, CH, JAPJI, V2, SILENT
from playwright.async_api import async_playwright

# Harness pieces copied from test_replays.py (which runs its suite at
# import and so cannot be imported): the STUB4 fake-Firestore route.
STUB4 = b"""
if(!window.firebase){
  window.__fakeDb = { docs: {}, listeners: {}, setCalls: 0, setCallsByUid: {}, hangNextSets: 0,
                      netOff: 0, netOn: 0, settingsSeen: null, persistenceSeen: false };
  window.__fakeUser = { uid: "uid-a", email: "a@example.com" };
  window.__fakeClock = 1900000000000;
  window.__fakeSnap = function(uid){ var d = window.__fakeDb.docs[uid] || null; return { exists: !!d, metadata: { hasPendingWrites: false, fromCache: false }, data: function(){ return d || {}; } }; };
  window.__fakeNotify = function(uid){ var s = window.__fakeSnap(uid); (window.__fakeDb.listeners[uid] || []).slice().forEach(function(cb){ cb(s); }); };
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
    collection: function(){ return { doc: function(uid){ return {
      get: function(){ return Promise.resolve(window.__fakeSnap(uid)); },
      set: function(obj){ window.__fakeDb.setCalls++; window.__fakeDb.setCallsByUid[uid] = (window.__fakeDb.setCallsByUid[uid] || 0) + 1;
        if(window.__fakeDb.hangNextSets > 0){ window.__fakeDb.hangNextSets--; return new Promise(function(){}); }
        var cur = window.__fakeDb.docs[uid] || {}; for(var k in obj){ if(obj[k] === "__DELETE__") delete cur[k]; else cur[k] = obj[k]; } window.__fakeDb.docs[uid] = cur;
        window.__fakeNotify(uid); return Promise.resolve(); },
      onSnapshot: function(a, b, c){ var cb = (typeof a === 'function') ? a : b; (window.__fakeDb.listeners[uid] = window.__fakeDb.listeners[uid] || []).push(cb); setTimeout(function(){ cb(window.__fakeSnap(uid)); }, 0); return function(){}; }
    }; }}; }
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
    js = ("() => { const d = window.__fakeDb.docs['uid-a'] = window.__fakeDb.docs['uid-a'] || {};"
          " d['rec_ctx_p1'] = %s; d['rec_ctx_p1_at'] = %d; d['rec_ctx_p1_by'] = '%s';"
          " window.__fakeNotify('uid-a'); }") % (json.dumps(json.dumps({"glf": glf})), stamp, by)
    return pg.evaluate(js)

async def ctx_focus(pg):
    ls = await pg.evaluate(LS)
    c = J(ls.get("gurbani-reader:ctx-p1")); f = J(ls.get("gurbani-reader:focus-v1"))
    return (c and c.get("glf")), f

async def cloud_ctx(pg):
    doc = await pg.evaluate("() => window.__fakeDb.docs['uid-a']")
    if not doc or not doc.get("rec_ctx_p1"): return None
    return J(doc["rec_ctx_p1"]).get("glf")

# PHASE 0 BLOCKING REPLAY — incident #2 (2026-11-29 evening):
# the desktop's head (local + cloud) is {199,44}; its saved VIEW is
# {196,39}. On v3.1.1 a boot wrote the view line as the head through
# the jump-landing path and pushed the clobber. The design law
# (§10.9): a landing is a CONFIRM — it can never move the head or
# reach the cloud — and a boot renders AT THE HEAD.

fails = []
def check(name, cond, extra=""):
    print(("PASS " if cond else "FAIL ") + name + ((" | " + str(extra)) if extra else ""))
    if not cond: fails.append(name)

async def log_entries(pg):
    ls = await pg.evaluate("() => localStorage.getItem('gurbani-reader:log-v1')")
    try: return json.loads(ls) if ls else []
    except Exception: return []


# STUB5 for R-freshland: the canonical v5 stub (copied from
# test_replays.py) plus two harness hooks -- __fakeSeedDocs /
# __fakeSeedPres pre-populate the fake cloud BEFORE the app's
# listeners attach (modelling Firestore's first server snapshot,
# which IS the household picture), and __fakeUserPreset can hold
# the page signed out until the test signs it in. The incident
# replay above keeps its own reduced stub untouched.
STUB5 = b"""
if(!window.firebase){
  window.__fakeDb = { docs: {}, listeners: {}, presDocs: {}, presListeners: {}, setCalls: 0, setCallsByUid: {}, updCalls: 0, hangNextSets: 0,
                      netOff: 0, netOn: 0, settingsSeen: null, persistenceSeen: false, txGetDoc: null, txCommits: 0, failNextSets: 0, failCode: null };
  if(window.__fakeSeedDocs){ for(var sk in window.__fakeSeedDocs) window.__fakeDb.docs[sk] = window.__fakeSeedDocs[sk]; }
  if(window.__fakeSeedPres){ for(var sk2 in window.__fakeSeedPres) window.__fakeDb.presDocs[sk2] = window.__fakeSeedPres[sk2]; }
  window.__fakeUser = ("__fakeUserPreset" in window) ? window.__fakeUserPreset : { uid: "uid-a", email: "a@example.com" };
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

async def route_stub5(route):
    u = route.request.url
    if "firebasejs" in u: await route.fulfill(status=200, content_type="application/javascript", body=STUB5); return
    m = re.search(r"chunk-(\d+-\d+)\.json", u)
    if m and m.group(1) in CH: await route.fulfill(status=200, content_type="application/json", headers={"Access-Control-Allow-Origin": "*"}, body=CH[m.group(1)]); return
    if "japji_sahib.json" in u: await route.fulfill(status=200, content_type="application/json", headers={"Access-Control-Allow-Origin": "*"}, body=JAPJI); return
    if re.search(r"ang\d+\.v2\.json", u): await route.fulfill(status=200, content_type="application/json", headers={"Access-Control-Allow-Origin": "*"}, body=V2); return
    if u.endswith(".mp3"): await route.fulfill(status=200, headers={"Accept-Ranges": "bytes"}, content_type="audio/mpeg", body=SILENT); return
    if u.startswith("https://fonts.g"): await route.abort(); return
    await route.continue_()

async def spage5(pw, docs=None, signed_out=False, wait=4500, seed=None):
    b = await browser(pw)
    ctx = await b.new_context(viewport={"width": 412, "height": 880})
    pg = await ctx.new_page()
    init = ""
    if docs is not None: init += "window.__fakeSeedDocs = %s;" % json.dumps(docs)
    if signed_out: init += "window.__fakeUserPreset = null;"
    if seed:
        init += "(() => { if(!sessionStorage.getItem('__tseed')){ sessionStorage.setItem('__tseed','1'); const s = %s; for (const k in s) localStorage.setItem(k, s[k]); } })()" % json.dumps(seed)
    if init: await pg.add_init_script(init)
    await pg.route("**/*", route_stub5)
    await pg.goto(URL)
    await pg.wait_for_timeout(wait)
    return b, pg

async def main():
    async with async_playwright() as pw:
        view196 = {"mode": "ang", "id": None, "ang": 196, "y": 1200, "t": 0, "ts": 1760000000000,
                   "fl": {"item": 196, "idx": 39, "start": 236.7, "src": "view"}}
        b, pg = await spage4(pw, seed=seed_base(head(199, 44, 1760003600000, 300.0), head(199, 44, 1760003600000, 300.0), view196))
        # the cloud already holds 199/44 (the phone pushed it; the
        # desktop applied it before this refresh)
        await inject_ctx(pg, head(199, 44, 1760003600000, 300.0))
        await pg.wait_for_timeout(4000)
        doc0 = await pg.evaluate("() => window.__fakeDb.docs['uid-a']['rec_ctx_p1']")
        calls0 = await pg.evaluate("() => window.__fakeDb.setCalls")
        # the refresh that clobbered on v3.1.1
        await pg.reload(); await pg.wait_for_timeout(6000)
        doc1 = await pg.evaluate("() => window.__fakeDb.docs['uid-a'] && window.__fakeDb.docs['uid-a']['rec_ctx_p1']")
        calls1 = await pg.evaluate("() => window.__fakeDb.setCalls")
        # idle window: nothing may be written late either
        await pg.wait_for_timeout(20000)
        doc2 = await pg.evaluate("() => window.__fakeDb.docs['uid-a'] && window.__fakeDb.docs['uid-a']['rec_ctx_p1']")
        calls2 = await pg.evaluate("() => window.__fakeDb.setCalls")
        c, f = await ctx_focus(pg); cl = await cloud_ctx(pg)
        entries = await log_entries(pg)
        moves = [e for e in entries if e.get("ev") == "head.move" and ((e.get("d") or {}).get("to") or {}).get("item") == 196]
        pushes = [e for e in entries if e.get("ev") == "sync.push" and "196" in json.dumps(e.get("d") or {})]
        bootland = [e for e in entries if e.get("ev") == "land.head" and (e.get("d") or {}).get("decision") == "boot-at-head"]
        screen_ang = await pg.evaluate("() => { var el = document.querySelector('[id^=\"ang-sep-\"]'); return el ? el.id : null; }")
        check("R-bootclobber: head stays 199/44 locally (ctx + focus)",
              bool(c and c["item"] == 199 and c["idx"] == 44 and f and f["item"] == 199 and f["idx"] == 44), (c, f))
        # the harness's fake cloud is per-page-load, so across the
        # reload the assertion is: whatever the refreshed tab writes
        # (or leaves) in the cloud is the true head or nothing —
        # never the view line. (Pre-reload cloud held 199/44: doc0.)
        check("R-bootclobber: cloud never carries the clobber (post-refresh head absent or 199/44)",
              bool(doc0 and (cl is None or (cl["item"] == 199 and cl["idx"] == 44))), (doc0, cl))
        check("R-bootclobber: no head.move toward 196 in the log", not moves, moves[:2])
        check("R-bootclobber: no sync.push carrying 196 in the log", not pushes, pushes[:2])
        check("R-bootland: boot landed at the head (land.head boot-at-head logged)", bool(bootland), bootland[:1])
        check("R-bootland: screen renders the head's Ang (199), not the view's (196)",
              screen_ang == "ang-sep-199", screen_ang)
        print("setCalls boot=%s after-refresh=%s after-idle=%s" % (calls0, calls1, calls2))
        await b.close()

        # ---------- R-freshland (row 95): a fresh device opens on the Library and lands on the household's latest place ----------
        T_OLD, T_NEW = 1760000000000, 1760003600000
        household = {"uid-a": {
            "rec_paaths": json.dumps({"list": [{"id": "p1", "name": "Sehaj Paath ੧"}, {"id": "p2", "name": "Sehaj Paath ੨"}], "current": "p1", "deleted": {}}),
            "rec_paaths_at": 1900000099000, "rec_paaths_by": "dphone",
            "sec_paath_p1": json.dumps({"v": 3, "mode": "ang", "item": 210, "idx": 5, "start": 30.0, "pv": None, "actTs": T_NEW, "dev": "dphone", "reason": "follow", "intentTs": T_NEW}),
            "sec_paath_p1_at": 1900000099000, "sec_paath_p1_by": "dphone",
            "sec_bani_japji": json.dumps({"v": 3, "mode": "bani", "item": "japji", "idx": 12, "start": 100.0, "pv": None, "actTs": T_OLD, "dev": "dphone", "reason": "follow", "intentTs": T_OLD}),
            "sec_bani_japji_at": 1900000098000, "sec_bani_japji_by": "dphone",
        }}
        b, pg = await spage5(pw, docs=household)
        entries = await log_entries(pg)
        check("R-freshland the fresh device's first screen is the Library (land.fresh.open)",
              any(e.get("ev") == "land.fresh.open" for e in entries), [e.get("ev") for e in entries][-6:])
        landed = [e for e in entries if e.get("ev") == "land.fresh"]
        check("R-freshland at settle it lands on the max-actTs section (paath:p1)",
              bool(landed and (landed[0].get("d") or {}).get("section") == "paath:p1"), landed[:1])
        ch = await pg.evaluate("() => { const r = window.__readerSync.core.get('paath:p1'); return r ? {item: r.item, idx: r.idx, actTs: r.actTs, dev: r.dev} : null; }")
        check("R-freshland it arrives AT the household head, adopted not minted (actTs/dev unchanged)",
              bool(ch and ch["item"] == 210 and ch["idx"] == 5 and ch["actTs"] == T_NEW and ch["dev"] == "dphone"), ch)
        sheet_open = await pg.evaluate("() => document.getElementById('sheet').classList.contains('open')")
        screen_ang = await pg.evaluate("() => !!document.querySelector('#ang-sep-210')")
        check("R-freshland the Library closes and the screen renders the landed Ang (210)",
              sheet_open is False and screen_ang is True, (sheet_open, screen_ang))
        moves = [e for e in entries if e.get("ev") == "head.move" and (e.get("d") or {}).get("section") == "paath:p1" and (e.get("d") or {}).get("reason") != "remote-apply"]
        pushes = [e for e in entries if e.get("ev") == "sync.push" and "210" in json.dumps((e.get("d") or {}).get("heads") or {})]
        check("R-freshland the landing mints no head and pushes nothing for the landed section",
              not moves and not pushes, (moves[:1], pushes[:1]))
        await b.close()

        # the reader navigates before the settle: no landing
        b, pg = await spage5(pw, docs=household, signed_out=True, wait=3500)
        await pg.evaluate("() => { const r = document.querySelector('#sheet [data-paath-row]'); if(r) r.click(); }")
        await pg.evaluate("() => { window.__fakeUser = {uid: 'uid-a', email: 'a@example.com'}; window.__authCb(window.__fakeUser); }")
        await pg.wait_for_timeout(5000)
        entries = await log_entries(pg)
        check("R-freshland a reader who navigates first is never landed on",
              any(e.get("ev") == "land.fresh.skip" and (e.get("d") or {}).get("why") == "navigated" for e in entries)
              and not any(e.get("ev") == "land.fresh" for e in entries),
              [e.get("ev") for e in entries][-8:])
        await b.close()

        # an empty household: stays on the Library, first Paath offered
        b, pg = await spage5(pw, docs={})
        entries = await log_entries(pg)
        offered = await pg.evaluate("() => { const r = document.querySelector('#sheet [data-paath-row]'); return r ? r.classList.contains('offered') : null; }")
        sheet_open = await pg.evaluate("() => document.getElementById('sheet').classList.contains('open')")
        check("R-freshland an empty household stays on the Library with the first Paath offered",
              any(e.get("ev") == "land.fresh.empty" for e in entries) and offered is True and sheet_open is True,
              (offered, sheet_open, [e.get("ev") for e in entries][-6:]))
        await b.close()

        # ---------- R-bootworld (row 101): boot-world (B) for established devices ----------
        # An established device boots into its own world (p1, Ang 210,
        # head stamped T0). At the first settle the household picture
        # is compared: the max-actTs head wins the boot world whenever
        # it is a different section — NO margin, no recency test of
        # any kind (row 101 as amended 2026-11-30, §15 item 1: the
        # 1 h close-call guard is deleted; devices stay in sync,
        # simply). The winner here is a Bani — the owner's commonest
        # case, and the one the fresh landing's kind derivation used
        # to misroute.
        T0 = 1760000000000
        def seed_est(recent=True):
            s = {
                "gurbani-reader:paaths-v1": PAATHS,
                "gurbani-reader:mode-v1": "paath",
                "gurbani-reader:ctx-p1": json.dumps({"glf": head(210, 5, T0, 30.0)}),
                "gurbani-reader:focus-v1": json.dumps(head(210, 5, T0, 30.0)),
            }
            if recent: s["gurbani-reader:recent-v1"] = json.dumps({"world": "paath", "mode": "ang", "id": "p1", "ts": T0})
            else: s["gurbani-reader:last-v1"] = json.dumps({"mode": "ang", "id": None, "ang": 210, "y": 0, "t": 0, "ts": T0, "fl": {"item": 210, "idx": 5, "start": 30.0, "src": "view"}})
            return s
        def cloud_bw(japji_ts):
            d = {
                "rec_paaths": json.dumps({"list": [{"id": "p1", "name": "Sehaj Paath ੧"}, {"id": "p2", "name": "Sehaj Paath ੨"}, {"id": "p3", "name": "Sehaj Paath ੩"}, {"id": "p4", "name": "Sehaj Paath ੪"}], "current": "p1"}),
                "rec_paaths_at": 1900000099000, "rec_paaths_by": "dphone",
                "sec_paath_p1": json.dumps({"v": 3, "mode": "ang", "item": 210, "idx": 5, "start": 30.0, "pv": None, "actTs": T0, "dev": "ddesk", "reason": "follow", "intentTs": T0}),
                "sec_paath_p1_at": 1900000099000, "sec_paath_p1_by": "ddesk",
            }
            if japji_ts is not None:
                d["sec_bani_japji"] = json.dumps({"v": 3, "mode": "bani", "item": "japji", "idx": 12, "start": 100.0, "pv": None, "actTs": japji_ts, "dev": "dphone", "reason": "follow", "intentTs": japji_ts})
                d["sec_bani_japji_at"] = 1900000099500; d["sec_bani_japji_by"] = "dphone"
            return {"uid-a": d}

        # clearly newer (3 h), in a Bani: the boot lands there, at its head
        b, pg = await spage5(pw, docs=cloud_bw(T0 + 3 * 3600000), seed=seed_est(), wait=7000)
        entries = await log_entries(pg)
        landed = [e for e in entries if e.get("ev") == "land.bootworld"]
        cur = await pg.evaluate("() => window.__readerSync.core.curSection()")
        jh = await pg.evaluate("() => { const r = window.__readerSync.core.get('bani:japji'); return r ? {idx: r.idx, actTs: r.actTs, dev: r.dev} : null; }")
        rc = await pg.evaluate("() => localStorage.getItem('gurbani-reader:v3-recent')")
        check("R-bootworld a clearly newer household place (Bani, +3 h) takes the boot world",
              bool(landed and (landed[0].get("d") or {}).get("section") == "bani:japji" and cur == "bani:japji"),
              (landed[:1], cur))
        check("R-bootworld the landing arrives AT the head — adopted, not minted (actTs/dev unchanged)",
              bool(jh and jh["idx"] == 12 and jh["actTs"] == T0 + 3 * 3600000 and jh["dev"] == "dphone"), jh)
        check("R-bootworld the landed section becomes this device's recent",
              bool(rc and J(rc).get("section") == "bani:japji"), rc)
        await b.close()

        # minutes-newer (10 min): NO margin remains — the boot lands
        # on the household's latest section, exactly as the hours-
        # newer case does (row 101 as amended: the close-call case
        # is deleted from the design, so it is deleted here; a
        # "close-call" skip must never appear again)
        b, pg = await spage5(pw, docs=cloud_bw(T0 + 600000), seed=seed_est(), wait=7000)
        entries = await log_entries(pg)
        landed = [e for e in entries if e.get("ev") == "land.bootworld"]
        cur = await pg.evaluate("() => window.__readerSync.core.curSection()")
        check("R-bootworld a minutes-newer household place (10 min) takes the boot world — no margin",
              bool(landed and (landed[0].get("d") or {}).get("section") == "bani:japji" and cur == "bani:japji")
              and not any((e.get("d") or {}).get("why") == "close-call" for e in entries),
              (cur, landed[:1], [e.get("ev") for e in entries if "bootworld" in str(e.get("ev"))]))
        await b.close()

        # this device's own world IS the household's latest: stays
        b, pg = await spage5(pw, docs=cloud_bw(T0 - 3600000), seed=seed_est(), wait=7000)
        entries = await log_entries(pg)
        cur = await pg.evaluate("() => window.__readerSync.core.curSection()")
        check("R-bootworld the device's own world being the household's latest stays (same-world)",
              not any(e.get("ev") == "land.bootworld" for e in entries)
              and any(e.get("ev") == "land.bootworld.skip" and (e.get("d") or {}).get("why") == "same-world" for e in entries)
              and cur == "paath:p1",
              (cur, [e.get("ev") for e in entries if "bootworld" in str(e.get("ev"))]))
        await b.close()

        # absent recent: no device-local continuity to honour — the household latest wins
        b, pg = await spage5(pw, docs=cloud_bw(T0 + 3 * 3600000), seed=seed_est(recent=False), wait=7000)
        entries = await log_entries(pg)
        cur = await pg.evaluate("() => window.__readerSync.core.curSection()")
        check("R-bootworld absent recent reduces to the household's latest place",
              any(e.get("ev") == "land.bootworld" and (e.get("d") or {}).get("section") == "bani:japji" for e in entries) and cur == "bani:japji",
              (cur, [e.get("ev") for e in entries if "bootworld" in str(e.get("ev"))]))
        await b.close()

        # the reader navigates before the settle: no landing fires
        b, pg = await spage5(pw, docs=cloud_bw(T0 + 3 * 3600000), seed=seed_est(), signed_out=True, wait=3500)
        await pg.evaluate("() => document.getElementById('libraryBtn').click()")
        await pg.evaluate("() => { const n = document.getElementById('libraryNav'); if(n) n.click(); }")
        await pg.evaluate("() => { const r = document.querySelector('#sheet [data-paath-row=\"p2\"]'); if(r) r.click(); }")
        await pg.evaluate("() => { window.__fakeUser = {uid: 'uid-a', email: 'a@example.com'}; window.__authCb(window.__fakeUser); }")
        await pg.wait_for_timeout(6000)
        entries = await log_entries(pg)
        # the boot-world assertions are the skip + the absent landing;
        # the world he ends in after sign-in belongs to the separate
        # first-contact claim (Nov 26 ruling: the claim installs the
        # account's most recently heard-from Paath), not to this rule
        check("R-bootworld a reader who navigates first is never landed on",
              any(e.get("ev") == "land.bootworld.skip" and (e.get("d") or {}).get("why") == "navigated" for e in entries)
              and not any(e.get("ev") == "land.bootworld" for e in entries),
              [e.get("d") for e in entries if e.get("ev") == "land.bootworld.skip"])
        await b.close()
        # ---------- R-recenterback (row 103): Recenter is a returnable jump (SS10.9) ----------
        # (a) a remote apply displaces this device's head -> the
        # displaced head is archived at apply time; Recenter lands
        # on the new head (writing no head); Undo returns to the
        # pre-apply head. (b) the reader sits on a non-head view
        # line -> the PRESS archives the view line first; Undo
        # returns to it. (c) Recenter at the head records nothing.
        # Cases (a) and (b) run for a Paath and a Bani.
        async def inject_sec5(pg, rec, field, stamp=1900000099000, by=None):
            js = ("() => { const d = window.__fakeDb.docs['uid-a'] = window.__fakeDb.docs['uid-a'] || {};"
                  " d['%s'] = %s; d['%s_at'] = %d; d['%s_by'] = '%s';"
                  " window.__fakeNotify('uid-a'); }") % (field, json.dumps(json.dumps(rec)), field, stamp, field, by or rec.get("dev") or "dphone")
            await pg.evaluate(js)
        async def head5(pg, sec):
            return await pg.evaluate("() => { const r = window.__readerSync.core.get(%s); return r ? {item: r.item, idx: r.idx, actTs: r.actTs, dev: r.dev} : null; }" % json.dumps(sec))
        async def view5(pg, sec):
            # the view slice is keyed by WORLD (§1.1 viewRecord: per
            # worldKey "paath"|"free"), not by section; the place lives
            # in the record's fl {item, idx, start, src}. A Bani is read
            # in the detour world -> "free"; a Paath -> "paath".
            world = "paath" if sec.startswith("paath") else "free"
            return await pg.evaluate("() => { const v = window.__readerSync.core.viewGet(%s); return v && v.fl ? {item: v.fl.item, idx: v.fl.idx} : null; }" % json.dumps(world))
        async def poll_view5(pg, sec, item, idx, tries=12):
            for _ in range(tries):
                v = await view5(pg, sec)
                if v and v["item"] == item and v["idx"] == idx: return True
                await pg.wait_for_timeout(500)
            return False
        async def poll_view_near5(pg, sec, item, idx, tries=16):
            # a landing parks the target line at the focus zone's top;
            # the view record's fl is the app's own sample of the line
            # AT the 35% anchor, which reads the target or the line
            # after it — so a landing is witnessed by item + idx ± 1,
            # never by exact idx (that witness can never pass a
            # correct landing).
            for _ in range(tries):
                v = await view5(pg, sec)
                if v and v["item"] == item and abs(v["idx"] - idx) <= 1: return True
                await pg.wait_for_timeout(500)
            return False
        async def poll_head5(pg, sec, item, idx, tries=12):
            # a genuine undo/redo restore writes the head to the
            # restored line (landJumpFocus under jumpIntent) — the
            # head record is the exact witness for where Undo went.
            for _ in range(tries):
                h = await head5(pg, sec)
                if h and h["item"] == item and h["idx"] == idx: return True
                await pg.wait_for_timeout(500)
            return False
        async def jumps_u5(pg):
            raw = await pg.evaluate("() => localStorage.getItem('gurbani-reader:v3-jumps')")
            out = []
            try:
                for st in (J(raw) or {}).values(): out.extend(st.get("u") or [])
            except Exception: pass
            return out
        def cloud_p1(item, idx, act_ts):
            return {"uid-a": {
                "rec_paaths": PAATHS, "rec_paaths_at": 1900000099000, "rec_paaths_by": "ddesk",
                "sec_paath_p1": json.dumps({"v": 3, "mode": "ang", "item": item, "idx": idx, "start": 40.0, "pv": None, "actTs": act_ts, "dev": "ddesk", "reason": "follow", "intentTs": act_ts}),
                "sec_paath_p1_at": 1900000099000, "sec_paath_p1_by": "ddesk"}}
        T9 = 1760000000000

        # (a) Paath
        b, pg = await spage5(pw, docs=cloud_p1(196, 38, T9), seed=seed_base(head(196, 38, T9, 232.3), head(196, 38, T9, 232.3)), wait=7000)
        await inject_sec5(pg, {"v": 3, "mode": "ang", "item": 200, "idx": 9, "start": 56.2, "pv": None, "actTs": T9 + 7200000, "dev": "dphone", "reason": "assign", "intentTs": T9 + 7200000}, "sec_paath_p1", stamp=1900000099500, by="dphone")
        await pg.wait_for_timeout(3000)
        h = await head5(pg, "paath:p1")
        u = await jumps_u5(pg)
        rc = await pg.evaluate("() => document.getElementById('recenterBtn').classList.contains('show')")
        check("R-recenterback (a) Paath: the remote apply displaces the head and archives the old head at apply time",
              bool(h and h["item"] == 200 and h["idx"] == 9) and any(e.get("item") == 196 and e.get("idx") == 38 for e in u) and rc is True, (h, u, rc))
        await pg.click("#recenterBtn")
        landed = await poll_view_near5(pg, "paath:p1", 200, 9)
        h = await head5(pg, "paath:p1")
        check("R-recenterback (a) Paath: Recenter lands on the new head and the move writes no head",
              landed and bool(h and h["item"] == 200 and h["idx"] == 9 and h["actTs"] == T9 + 7200000 and h["dev"] == "dphone"), (landed, h))
        await pg.evaluate("() => document.getElementById('jumpUndo').click()")
        back = await poll_head5(pg, "paath:p1", 196, 38)
        check("R-recenterback (a) Paath: Undo returns to the pre-apply head", back, await head5(pg, "paath:p1"))
        await b.close()

        # (b) Paath: sitting on a non-head view line
        b, pg = await spage5(pw, docs=cloud_p1(196, 38, T9), seed=seed_base(head(196, 38, T9, 232.3), head(196, 38, T9, 232.3)), wait=7000)
        await pg.mouse.move(200, 400)
        await pg.mouse.wheel(0, 4200)
        await pg.wait_for_timeout(1800)
        v0 = await view5(pg, "paath:p1")
        u0 = await jumps_u5(pg)
        check("R-recenterback (b) Paath: the reader is sitting on a non-head view line",
              bool(v0 and (v0["item"] != 196 or v0["idx"] != 38)), v0)
        await pg.click("#recenterBtn")
        landed = await poll_view_near5(pg, "paath:p1", 196, 38)
        u = await jumps_u5(pg)
        h = await head5(pg, "paath:p1")
        check("R-recenterback (b) Paath: the press archives the view line, lands on the head, writes no head",
              landed and bool(v0) and any(e.get("item") == v0["item"] and e.get("idx") == v0["idx"] for e in u) and len(u) == len(u0) + 1
              and bool(h and h["actTs"] == T9), (landed, v0, u, h))
        await pg.evaluate("() => document.getElementById('jumpUndo').click()")
        back = await poll_head5(pg, "paath:p1", v0["item"], v0["idx"]) if v0 else False
        check("R-recenterback (b) Paath: Undo returns to the view line he was sitting on", back, await head5(pg, "paath:p1"))
        await b.close()

        # (c) Paath: Recenter at the head records nothing
        b, pg = await spage5(pw, docs=cloud_p1(196, 38, T9), seed=seed_base(head(196, 38, T9, 232.3), head(196, 38, T9, 232.3)), wait=7000)
        u0 = await jumps_u5(pg)
        await pg.evaluate("() => document.getElementById('recenterBtn').click()")
        await pg.wait_for_timeout(1500)
        u = await jumps_u5(pg)
        check("R-recenterback (c) Paath: Recenter pressed while already at the head creates no undo entry",
              len(u) == len(u0), (u0, u))
        await b.close()

        # (a) Bani: reach the Bani world via the boot-world landing
        b, pg = await spage5(pw, docs=cloud_bw(T9 + 3 * 3600000), seed=seed_est(), wait=7000)
        cur = await pg.evaluate("() => window.__readerSync.core.curSection()")
        await inject_sec5(pg, {"v": 3, "mode": "bani", "item": "japji", "idx": 20, "start": 300.0, "pv": None, "actTs": T9 + 4 * 3600000, "dev": "dphone", "reason": "assign", "intentTs": T9 + 4 * 3600000}, "sec_bani_japji", stamp=1900000099600, by="dphone")
        await pg.wait_for_timeout(3000)
        h = await head5(pg, "bani:japji")
        u = await jumps_u5(pg)
        check("R-recenterback (a) Bani: the remote apply displaces the Bani head and archives the old head",
              cur == "bani:japji" and bool(h and h["item"] == "japji" and h["idx"] == 20) and any(e.get("item") == "japji" and e.get("idx") == 12 for e in u), (cur, h, u))
        await pg.click("#recenterBtn")
        landed = await poll_view_near5(pg, "bani:japji", "japji", 20)
        check("R-recenterback (a) Bani: Recenter lands on the new Bani head", landed, await view5(pg, "bani:japji"))
        await pg.evaluate("() => document.getElementById('jumpUndo').click()")
        back = await poll_head5(pg, "bani:japji", "japji", 12)
        check("R-recenterback (a) Bani: Undo returns to the pre-apply Bani head", back, await head5(pg, "bani:japji"))
        await b.close()

        # (b) Bani: sitting on a non-head view line of the Bani
        b, pg = await spage5(pw, docs=cloud_bw(T9 + 3 * 3600000), seed=seed_est(), wait=7000)
        await pg.mouse.move(200, 400)
        await pg.mouse.wheel(0, 4200)
        await pg.wait_for_timeout(1800)
        v0 = await view5(pg, "bani:japji")
        check("R-recenterback (b) Bani: the reader is sitting on a non-head view line",
              bool(v0 and v0["idx"] != 12), v0)
        await pg.click("#recenterBtn")
        landed = await poll_view_near5(pg, "bani:japji", "japji", 12)
        u = await jumps_u5(pg)
        check("R-recenterback (b) Bani: the press archives the view line and lands on the Bani head",
              landed and bool(v0) and any(e.get("item") == "japji" and e.get("idx") == v0["idx"] for e in u), (landed, v0, u))
        await pg.evaluate("() => document.getElementById('jumpUndo').click()")
        back = await poll_head5(pg, "bani:japji", "japji", v0["idx"]) if v0 else False
        check("R-recenterback (b) Bani: Undo returns to the view line he was sitting on", back, await head5(pg, "bani:japji"))
        await b.close()

    print("\nRESULT: " + ("ALL PASS" if not fails else "FAILURES: " + ", ".join(fails)))
    return 1 if fails else 0

sys.exit(asyncio.run(main()))
