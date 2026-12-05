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

# v3.1 replays (DESIGN-V3.1 §8 rows 39/40/41, intent-xdev, budget, chain-scroll) — the seven hostile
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
    # DESIGN-FINAL floor: foreign heads arrive as v3 section records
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

        # ---------- R-multitab (row 39) ----------
        # Two tabs share one localStorage. Tab A moves the head; the
        # stale tab B must converge via the storage event and must not
        # clobber A's head when it dispatches an unrelated action.
        b, pgA = await spage4(pw, seed=seed_base(head(196, 38, 1760000000000, 232.3), head(196, 38, 1760000000000, 232.3)))
        ctx = pgA.context
        pgB = await ctx.new_page()
        await pgB.goto(URL); await pgB.wait_for_timeout(3500)
        await pgA.evaluate("() => window.__readerSync.core.setHead('paath:p1', {mode:'ang', item:210, idx:12, start:200.0, pv:null}, 'follow')")
        await pgB.wait_for_timeout(1200)
        bSec = await pgB.evaluate("() => { const r = window.__readerSync.core.get('paath:p1'); return r ? {item: r.item, idx: r.idx} : null; }")
        check("R-multitab: tab B's store converges to tab A's head (210/12)", bool(bSec and bSec["item"] == 210 and bSec["idx"] == 12), bSec)
        # tab B (stale in-memory) writes an UNRELATED pref; A's head must survive in the shared store
        await pgB.evaluate("() => { window.__readerSync.core.prefSet('hlmode', 'word'); }")
        await pgA.wait_for_timeout(800)
        aSec = await pgA.evaluate("() => { const s = JSON.parse(localStorage.getItem('gurbani-reader:v3-sections') || '{}'); const r = s['paath:p1']; return r ? {item: r.item, idx: r.idx} : null; }")
        check("R-multitab: stale tab's unrelated dispatch does not clobber the head", bool(aSec and aSec["item"] == 210 and aSec["idx"] == 12), aSec)
        # row 39 variant (SS1.4, Gemini fold-in): tab B's storage event
        # is SUPPRESSED -- B's in-memory store stays stale while the
        # stored slices move on (simulated by writing the sections
        # slice directly in B: a tab's own writes never fire its own
        # storage event). B then dispatches a head move on ANOTHER
        # section; compare-at-dispatch must reload the slice first,
        # so A's p1 head survives AND B's p2 move lands.
        await pgA.evaluate("() => window.__readerSync.core.setHead('paath:p1', {mode:'ang', item:220, idx:5, start:10.0, pv:null}, 'assign')")
        await pgA.wait_for_timeout(600)
        secsA = await pgA.evaluate("() => localStorage.getItem('gurbani-reader:v3-sections')")
        await pgB.evaluate("(s) => localStorage.setItem('gurbani-reader:v3-sections', s)", secsA)
        await pgB.evaluate("() => window.__readerSync.core.setHead('paath:p2', {mode:'ang', item:99, idx:1, start:0, pv:null}, 'assign')")
        await pgB.wait_for_timeout(600)
        both = await pgB.evaluate("() => { const s = JSON.parse(localStorage.getItem('gurbani-reader:v3-sections') || '{}'); const g = (k) => { const r = s[k]; return r ? {item: r.item, idx: r.idx} : null; }; return {p1: g('paath:p1'), p2: g('paath:p2')}; }")
        check("R-multitab (event suppressed): compare-at-dispatch preserves A's head and lands B's own move",
              bool(both["p1"] and both["p1"]["item"] == 220 and both["p1"]["idx"] == 5 and both["p2"] and both["p2"]["item"] == 99),
              both)
        await b.close()

        # ---------- R-intent-xdev (row 8, cross-device) ----------
        # Local undo anchors intent at 196/38. A skewed second device
        # republishes the abandoned 200/9 with actTs INSIDE the +30s
        # clamp allowance of the kill stamp: kept off. A genuinely
        # newer foreign intent (actTs far beyond) still wins.
        b, pg = await spage4(pw, seed=seed_base(head(196, 38, 1760000000000, 232.3), head(196, 38, 1760000000000, 232.3)))
        await inject_ctx(pg, head(200, 9, 1760003600000, 56.2))
        await pg.wait_for_timeout(3500)
        kill = await pg.evaluate("""() => {
          window.__readerSync.core.setHead('paath:p1', {mode:'ang', item:196, idx:38, start:232.3, pv:null}, 'undo');
          const a = JSON.parse(localStorage.getItem('gurbani-reader:v3-anchors') || '{}');
          return a['paath:p1'] ? a['paath:p1'].actTs : 0;
        }""")
        check("R-intent-xdev setup: undo recorded an intent anchor", bool(kill), kill)
        # skewed republication: actTs = kill + 10s (inside the allowance), dev sorts AFTER local dev
        await inject_ctx(pg, head(200, 9, kill + 10000, 56.2), stamp=1900000099500, by="zzzzskewed")
        await pg.wait_for_timeout(3500)
        c, f = await ctx_focus(pg)
        check("R-intent-xdev: skewed republication of the abandoned place is kept off",
              bool(c and c["item"] == 196 and c["idx"] == 38), (c, f))
        # genuinely newer foreign intent wins and propagates
        await inject_ctx(pg, head(205, 3, kill + 3600000, 100.0), stamp=1900000099600, by="dforeignphone")
        await pg.wait_for_timeout(3500)
        c, f = await ctx_focus(pg)
        check("R-intent-xdev: a genuinely newer foreign read still wins",
              bool(c and c["item"] == 205 and c["idx"] == 3), (c, f))
        await b.close()

        # ---------- R-errclass (row 41) ----------
        # permission-denied suspends pushes (no retry storm) and the
        # Library note names the sign-in problem; unavailable backs
        # off without suspending.
        b, pg = await spage4(pw, seed=seed_base(head(196, 38, 1760000000000, 232.3), head(196, 38, 1760000000000, 232.3)))
        await pg.wait_for_timeout(1500)
        out = await pg.evaluate("""() => {
          const cls = window.__readerSync.errClass('push', 'permission-denied');
          const m = JSON.parse(localStorage.getItem('gurbani-reader:sync-v1') || '{}');
          const note = document.getElementById('syncNote');
          return { cls, blocked: m.syncBlocked || null, note: note ? note.textContent : '' };
        }""")
        check("R-errclass: permission-denied classifies + suspends + names the sign-in problem",
              out["cls"] == "permission" and out["blocked"] == "permission" and "sign-in" in out["note"], out)
        out2 = await pg.evaluate("""() => {
          const cls = window.__readerSync.errClass('push', 'unavailable');
          const m = JSON.parse(localStorage.getItem('gurbani-reader:sync-v1') || '{}');
          return { cls, blocked: m.syncBlocked || null };
        }""")
        check("R-errclass: unavailable is transient and does NOT lift the permission suspension",
              out2["cls"] == "transient" and out2["blocked"] == "permission", out2)
        out3 = await pg.evaluate("""() => {
          window.__authCb(window.__fakeUser);
          return new Promise(res => setTimeout(() => {
            const m = JSON.parse(localStorage.getItem('gurbani-reader:sync-v1') || '{}');
            res({ blocked: m.syncBlocked || null });
          }, 800));
        }""")
        check("R-errclass: an auth-state change clears the suspension", out3["blocked"] is None, out3)
        await b.close()

        # ---------- R-budget (rows 29/30) ----------
        # Seeding the counter at the cap puts the engine in Exhausted:
        # further setHead activity produces NO progress-doc writes
        # (except a probe whose time has come — probeNext is seeded
        # far future, so zero writes at all).
        seed = seed_base(head(196, 38, 1760000000000, 232.3), head(196, 38, 1760000000000, 232.3))
        import datetime
        today_pt = datetime.datetime.now(datetime.timezone(datetime.timedelta(hours=-8))).strftime("%Y-%m-%d")
        seed["gurbani-reader:sync-v1"] = json.dumps({"budgetDay": today_pt, "budgetUsed": 6000, "budgetProbeNext": 1999999999999})
        b, pg = await spage4(pw, seed=seed)
        await pg.wait_for_timeout(1500)
        res = await pg.evaluate("""() => {
          const before = window.__fakeDb.setCalls;
          window.__readerSync.core.setHead('paath:p1', {mode:'ang', item:220, idx:5, start:10.0, pv:null}, 'follow');
          return new Promise(res => setTimeout(() => res({ before, after: window.__fakeDb.setCalls }), 4000));
        }""")
        check("R-budget: exhausted budget stills progress writes (local head still moves)",
              res["after"] == res["before"], res)
        loc = await pg.evaluate("() => { const s = JSON.parse(localStorage.getItem('gurbani-reader:v3-sections') || '{}'); const r = s['paath:p1']; return r ? r.item : null; }")
        check("R-budget: exhaustion is a publication state, never a reading state (head moved locally)", loc == 220, loc)
        await b.close()

        # ---------- R-chain-scroll (row 4) ----------
        # Passive scroll in the Nitnem chain writes no head and does
        # not move `recent`: assert the store is untouched by a
        # scroll gesture while a Bani is on screen.
        b, pg = await spage4(pw, seed=seed_base(head(196, 38, 1760000000000, 232.3), head(196, 38, 1760000000000, 232.3)))
        await pg.wait_for_timeout(1000)
        snap = await pg.evaluate("""() => {
          const before = localStorage.getItem('gurbani-reader:v3-sections');
          const beforeR = localStorage.getItem('gurbani-reader:v3-recent');
          window.scrollTo(0, 800);
          window.dispatchEvent(new Event('scroll'));
          return new Promise(res => setTimeout(() => res({ before, after: localStorage.getItem('gurbani-reader:v3-sections'), beforeR, afterR: localStorage.getItem('gurbani-reader:v3-recent') }), 1500));
        }""")
        check("R-chain-scroll: passive scroll never writes a head", snap["before"] == snap["after"], None)
        check("R-chain-scroll: passive scroll never moves recent", snap["beforeR"] == snap["afterR"], None)
        await b.close()

        # ---------- R-buildnotice (row 42) ----------
        # Build identity: ONE representation, ONE parser, announced
        # at most once per distinct build. (a) served token == BUILD
        # (a dotted token, parsed whole) -> no notice. (b) a
        # genuinely newer served token -> notice exactly once, and
        # NOT again after a reload.
        # HARNESS NOTE: the build check FETCHES the page's own URL --
        # fetch() to a file:// URL never dispatches in Chromium, so
        # this block serves the repo over a local HTTP server and
        # loads the page from there; every other route (firebase
        # stub, chunks, audio) is scheme-agnostic and unchanged.
        import os, threading, http.server, functools
        rdir = os.environ.get("READER_DIR", "/home/hatch/workspace/gurbani-reader-repo")
        served_html = open(os.path.join(rdir, "index.html"), encoding="utf-8").read()
        m = re.search(r"reader-build:([a-z0-9.-]+)", served_html)
        cur_token = m.group(1) if m else None
        httpd = http.server.ThreadingHTTPServer(("127.0.0.1", 0), functools.partial(http.server.SimpleHTTPRequestHandler, directory=rdir))
        threading.Thread(target=httpd.serve_forever, daemon=True).start()
        http_url = "http://127.0.0.1:%d/index.html" % httpd.server_address[1]
        b = await browser(pw)
        # service_workers blocked: over HTTP the SW would register
        # and its network-first shell handler would serve the build
        # check's fetch itself, bypassing the route under test; the
        # mechanism on trial here is the page's fetch+parse+latch
        ctx2 = await b.new_context(viewport={"width": 412, "height": 880}, service_workers="block")
        pg = await ctx2.new_page()
        seed_b = seed_base(head(196, 38, 1760000000000, 232.3), head(196, 38, 1760000000000, 232.3))
        await pg.add_init_script("(() => { const s = %s; for (const k in s) localStorage.setItem(k, s[k]); })()" % json.dumps(seed_b))
        await pg.route("**/*", route_stub4)
        await pg.goto(http_url)
        await pg.wait_for_timeout(7000)   # the 5 s build check has run against the served file
        shown_a = await pg.evaluate("() => { const f = document.getElementById('updFloat'); return f ? f.classList.contains('show') : null; }")
        check("R-buildnotice (a): served token == BUILD (dotted, parsed whole) shows no notice", shown_a is False, (cur_token, shown_a))
        newer_html = served_html.replace("reader-build:" + cur_token, "reader-build:2099-01-01-v9.9")
        fetches = {"n": 0}
        async def build_route(route):
            if route.request.resource_type == "fetch" and "index.html" in route.request.url:
                fetches["n"] += 1
                await route.fulfill(status=200, content_type="text/html", body=newer_html); return
            await route.fallback()
        await pg.route("**/index.html", build_route)
        # SS12 disposition (rewritten to SS10.1's designed semantics):
        # the focus check inside the 10-minute window is THROTTLED --
        # no fetch is even made, so no notice can appear
        await pg.evaluate("() => window.dispatchEvent(new Event('focus'))")
        await pg.wait_for_timeout(2500)
        shown_b0 = await pg.evaluate("() => { const f = document.getElementById('updFloat'); return f ? f.classList.contains('show') : null; }")
        check("R-buildnotice (b): focus inside the 10-minute window is throttled (no fetch, no notice)", shown_b0 is False and fetches["n"] == 0, (shown_b0, fetches["n"]))
        # a fresh BOOT check (reload re-arms it) with the newer token
        # served announces the update exactly once
        await pg.reload(); await pg.wait_for_timeout(7000)
        shown_b = await pg.evaluate("() => { const f = document.getElementById('updFloat'); return f ? f.classList.contains('show') : null; }")
        check("R-buildnotice (b): a genuinely newer served token shows the notice at the boot check", shown_b is True, shown_b)
        await pg.reload(); await pg.wait_for_timeout(7000)
        shown_c = await pg.evaluate("() => { const f = document.getElementById('updFloat'); return f ? f.classList.contains('show') : null; }")
        check("R-buildnotice (b): the same build is never announced twice (reload, latch persisted)", shown_c is False, shown_c)
        await b.close()
        httpd.shutdown()

    print()
    print("FAILURES:" if fails else "ALL PASS", *fails, sep="\n")

asyncio.run(main())
