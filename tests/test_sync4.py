import asyncio, json, re, sys, os, time
import os as _os
sys.path.insert(0, _os.path.dirname(_os.path.abspath(__file__)))
from test_modes import browser, URL, LS, CH, JAPJI, V2, SILENT
from playwright.async_api import async_playwright

# sync4 regression suite — the hostile-condition tests sync3's suite
# could not express. The stub here models what the field actually did:
#   * a set() that NEVER resolves and never rejects (wedged transport)
#   * per-account documents (doc per uid), so account isolation is
#     observable on both sides of the wire
#   * disableNetwork/enableNetwork + settings + enablePersistence
#     hooks, so connection recovery and transport hardening are
#     observable instead of assumed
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

fails = []
def check(name, cond, extra=""):
    print(("PASS " if cond else "FAIL ") + name + ((" | " + str(extra)) if extra else ""))
    if not cond: fails.append(name)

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

async def setcalls(pg): return await pg.evaluate("() => window.__fakeDb.setCalls")

async def core_head(pg, sec):
    return await pg.evaluate("() => { const r = window.__readerSync.core.get(%s); return r ? {item: r.item, idx: r.idx, actTs: r.actTs} : null; }" % json.dumps(sec))

async def set_head(pg, sec, item, idx, reason="assign"):
    await pg.evaluate("() => window.__readerSync.core.setHead(%s, {mode: 'ang', item: %d, idx: %d, start: 0, pv: null}, %s)" % (json.dumps(sec), item, idx, json.dumps(reason)))

async def doc_sec(pg, uid, field):
    doc = await pg.evaluate("() => window.__fakeDb.docs[%s]" % json.dumps(uid))
    return J(doc.get(field)) if doc else None
async def note(pg): return await pg.evaluate("() => document.getElementById('syncNote').textContent")

async def main():
    async with async_playwright() as pw:
        # ---------- T-pending: a set() that never settles ----------
        b, pg = await spage4(pw)
        base = await setcalls(pg)
        check("T-pending setup: initial pushes landed", base >= 1, base)
        st = await pg.evaluate("() => window.__fakeDb.settingsSeen")
        check("T-pending init: long-polling auto-detect requested", bool(st and st.get("experimentalAutoDetectLongPolling") is True), st)
        check("T-pending init: offline persistence requested", bool(await pg.evaluate("() => !!window.__fakeDb.persistenceSeen")))
        # wedge exactly one write, then move a head so a push is owed
        # (DESIGN-FINAL floor: settings are device-local and never push;
        # a head move is the owed change with a wire record)
        await pg.evaluate("() => { window.__fakeDb.hangNextSets = 1; }")
        await set_head(pg, "paath:p1", 201, 3)
        await pg.wait_for_timeout(7000)   # several reconcile rounds against the hanging write
        during = await setcalls(pg)
        check("T-pending no duplicate writes stack behind a hanging set()", during - base == 1, (base, during))
        # the 25s in-flight watchdog must fire connection recovery
        await pg.wait_for_timeout(30000)
        net = await pg.evaluate("() => ({off: window.__fakeDb.netOff, on: window.__fakeDb.netOn})")
        check("T-pending wedged write triggers connection recovery (disable/enable network)", net["off"] >= 1 and net["on"] >= 1, net)
        await pg.wait_for_timeout(6000)
        n = await note(pg)
        check("T-pending sync settles after recovery — no silent stuck note", "Synced" in n, n)
        doc = await pg.evaluate("() => window.__fakeDb.docs['uid-a']")
        srec = J(doc.get("sec_paath_p1")) if doc else None
        check("T-pending the owed change lands after recovery", bool(srec and srec["item"] == 201 and srec["idx"] == 3), doc and list(doc.keys()))
        check("T-pending no rec_settings field is ever written (settings are device-local)", bool(doc) and "rec_settings" not in doc, doc and list(doc.keys()))
        await b.close()

        # ---------- T-churn: echoes and same-line follow saves push nothing ----------
        b, pg = await spage4(pw)
        await pg.evaluate("() => { window.__fakeDb.presDocs['uid-a'] = {}; }")   # presence doc exists: presence writes use update(), never set()
        # give Paath p1 a head (Ang 300) through the store and let it push + settle
        await set_head(pg, "paath:p1", 300, 7)
        await pg.wait_for_timeout(4500)
        srec = await doc_sec(pg, "uid-a", "sec_paath_p1")
        check("T-churn setup: head pushed (Ang 300)", bool(srec and srec["item"] == 300), srec)
        check("T-churn pushed head carries no volatile audio position", bool(srec and "t" not in srec), srec and list(srec.keys()))
        base = await setcalls(pg)
        # playback churn: follow saves on the SAME line are confirms, not moves
        for i in range(3):
            await set_head(pg, "paath:p1", 300, 7, reason="follow")
            await pg.wait_for_timeout(1200)
        # snapshot echo churn: re-deliver the same doc repeatedly
        await pg.evaluate("() => { for(var i=0;i<3;i++) window.__fakeNotify('uid-a'); }")
        await pg.wait_for_timeout(6000)
        after = await setcalls(pg)
        check("T-churn same-line follow saves + echoes cause zero pushes", after == base, (base, after))
        # a genuine head move DOES push, exactly once
        await set_head(pg, "paath:p1", 301, 7)
        await pg.wait_for_timeout(4500)
        after2 = await setcalls(pg)
        srec = await doc_sec(pg, "uid-a", "sec_paath_p1")
        check("T-churn a real head move pushes once and lands (Ang 301)", after2 - after == 1 and bool(srec and srec["item"] == 301), (after, after2, srec))
        await b.close()

        # ---------- T-accounts: datasets are per-account ----------
        seed = {
            "gurbani-reader:paaths-v1": json.dumps({"list": [{"id": "p1", "name": "A Paath"}, {"id": "p2", "name": "Sehaj Paath ੨"}, {"id": "p3", "name": "Sehaj Paath ੩"}, {"id": "p4", "name": "Sehaj Paath ੪"}], "current": "p1"}),
            "gurbani-reader:ctx-p1": json.dumps({"glf": focus_rec(300, 1760000000000, t=10)}),
            "gurbani-reader:mode-v1": "free",
        }
        b, pg = await spage4(pw, seed=seed)
        docA = await pg.evaluate("() => window.__fakeDb.docs['uid-a']")
        check("T-accounts setup: A's progress pushed to A's doc", bool(docA and (J(docA.get("sec_paath_p1") or "null") or {}).get("item") == 300), docA and list(docA.keys()))
        # switch to account B in the same browser
        await pg.evaluate("() => { window.__fakeUser = {uid: 'uid-b', email: 'b@example.com'}; window.__authCb(window.__fakeUser); }")
        await pg.wait_for_timeout(4000)
        ls = await pg.evaluate(LS)
        pd = J(ls.get("gurbani-reader:paaths-v1"))
        check("T-accounts B opens with a fresh library (no 'A Paath')", bool(pd and all(p["name"] != "A Paath" for p in pd["list"])), pd and [p["name"] for p in pd["list"]])
        ch = await core_head(pg, "paath:p1")
        check("T-accounts A's head is not visible under B", not (ch and ch["item"] == 300), ch)
        stash = J(ls.get("gurbani-reader:acct:uid-a"))
        stash_secs = J(stash.get("gurbani-reader:v3-sections") or "null") if stash else None
        check("T-accounts A's dataset is parked under A's slot", bool(stash_secs and (stash_secs.get("paath:p1") or {}).get("item") == 300), stash and list(stash.keys()))
        docB = await pg.evaluate("() => window.__fakeDb.docs['uid-b']")
        check("T-accounts nothing of A's was uploaded to B's doc", not (docB and docB.get("sec_paath_p1")), docB and list(docB.keys()))
        docA2 = await pg.evaluate("() => window.__fakeDb.docs['uid-a']")
        check("T-accounts A's cloud doc untouched by the switch", bool(docA2 and (J(docA2.get("sec_paath_p1") or "null") or {}).get("item") == 300), docA2 and list(docA2.keys()))
        loads = await pg.evaluate("() => +sessionStorage.getItem('__loads') || 0")
        check("T-accounts switch happened in place — no reload", loads == 1, loads)
        # sign out -> guest dataset (fresh), then back into A -> A's library restored
        await pg.evaluate("() => window.__authCb(null)")
        await pg.wait_for_timeout(2500)
        ls = await pg.evaluate(LS)
        pd = J(ls.get("gurbani-reader:paaths-v1"))
        check("T-accounts sign-out returns to the guest dataset (A's library parked)", bool(pd and all(p["name"] != "A Paath" for p in pd["list"])), pd and [p["name"] for p in pd["list"]])
        await pg.evaluate("() => { window.__fakeUser = {uid: 'uid-a', email: 'a@example.com'}; window.__authCb(window.__fakeUser); }")
        await pg.wait_for_timeout(4000)
        ls = await pg.evaluate(LS)
        pd = J(ls.get("gurbani-reader:paaths-v1"))
        ch = await core_head(pg, "paath:p1")
        check("T-accounts back in A: library and head restored intact", bool(pd and pd["list"][0]["name"] == "A Paath" and ch and ch["item"] == 300), (pd and pd["list"][0]["name"], ch))
        loads = await pg.evaluate("() => +sessionStorage.getItem('__loads') || 0")
        check("T-accounts whole journey without a reload", loads == 1, loads)
        await b.close()

        # ---------- T-clobber: the 2026-11-29 Ang 200/9 incident ----------
        # Phone read p1 from Ang 196/38 up to Ang 200/9; the cloud held
        # 200/9. The desktop applied it but its VIEW stayed on Ang 196;
        # on refresh the view place (196/39) was restored and the old
        # landing gate promoted the viewed line to head, then pushed
        # the clobber over the cloud. Every layer is exercised here.
        def head(ang, idx, ts, start=40.0):
            return {"mode": "ang", "item": ang, "idx": idx, "start": start, "t": 0, "ts": ts, "pv": None}
        PAATHS = json.dumps({"list": [{"id": "p1", "name": "Sehaj Paath ੧"}, {"id": "p2", "name": "Sehaj Paath ੨"}, {"id": "p3", "name": "Sehaj Paath ੩"}, {"id": "p4", "name": "Sehaj Paath ੪"}], "current": "p1"})
        view196_39 = {"mode": "ang", "id": None, "ang": 196, "y": 1200, "t": 0, "ts": 1760000000000, "fl": {"item": 196, "idx": 39, "start": 236.7, "src": "view"}}
        seed_clob = {
            "gurbani-reader:paaths-v1": PAATHS,
            "gurbani-reader:mode-v1": "paath",
            "gurbani-reader:recent-v1": json.dumps({"world": "paath", "mode": "ang", "id": "p1", "ts": 1760000000000}),
            "gurbani-reader:ctx-p1": json.dumps({"glf": head(196, 38, 1760000000000, 232.3)}),
            "gurbani-reader:focus-v1": json.dumps(head(196, 38, 1760000000000, 232.3)),
            "gurbani-reader:last-v1": json.dumps(view196_39),
        }
        # the floor's wire shape: a v3 section record (DESIGN-FINAL SS2.1)
        foreign200 = {"v": 3, "mode": "ang", "item": 200, "idx": 9, "start": 56.2, "pv": None,
                      "actTs": 1760003600000, "dev": "dforeignphone", "reason": "assign", "intentTs": 1760003600000}
        inject200 = ("() => { const d = window.__fakeDb.docs['uid-a'] = window.__fakeDb.docs['uid-a'] || {};"
                     " d['sec_paath_p1'] = %s; d['sec_paath_p1_at'] = 1900000099000; d['sec_paath_p1_by'] = 'dforeignphone';"
                     " window.__fakeNotify('uid-a'); }") % json.dumps(json.dumps(foreign200))
        b, pg = await spage4(pw, seed=seed_clob)
        await pg.evaluate(inject200)
        await pg.wait_for_timeout(3500)
        ls = await pg.evaluate(LS)
        ch = await core_head(pg, "paath:p1"); f1 = J(ls.get("gurbani-reader:focus-v1"))
        check("T-clobber setup: foreign Ang 200/9 applied to the store head + focus",
              bool(ch and ch["item"] == 200 and ch["idx"] == 9 and f1 and f1["item"] == 200 and f1["idx"] == 9),
              (ch, f1))
        # heal: a rogue local writer clobbers the PROJECTIONS (the
        # ctx/focus keys — at the floor no local path can write the
        # store head itself, which is the stronger guarantee), then a
        # wake pull re-delivers the SAME (already-seen) cloud record:
        # the apply re-asserts the projections from the store (SS1.4
        # project-on-decision), the store head never moved, and the
        # cloud is never overwritten by the clobber
        await pg.evaluate("""() => {
          localStorage.setItem('gurbani-reader:ctx-p1', %s);
          localStorage.setItem('gurbani-reader:focus-v1', %s);
          window.dispatchEvent(new Event('online'));
        }""" % (json.dumps(json.dumps({"glf": head(196, 39, 1760000001000, 236.7)})),
                json.dumps(json.dumps(head(196, 39, 1760000001000, 236.7)))))
        await pg.wait_for_timeout(4000)
        ls = await pg.evaluate(LS)
        c1 = J(ls.get("gurbani-reader:ctx-p1")); f1 = J(ls.get("gurbani-reader:focus-v1"))
        ch = await core_head(pg, "paath:p1")
        srec = await doc_sec(pg, "uid-a", "sec_paath_p1")
        check("T-clobber heal: already-seen cloud record heals a locally clobbered head",
              bool(ch and ch["item"] == 200 and c1 and c1["glf"]["item"] == 200 and f1 and f1["item"] == 200 and srec and srec["item"] == 200),
              (ch, c1 and c1["glf"], srec))
        # reload: the old page's exit save re-plants the VIEW place
        # (Ang 196/39); the reboot must restore the view WITHOUT
        # touching the head, and no push may carry 196/39 to the cloud
        await pg.evaluate("() => localStorage.setItem('gurbani-reader:last-v1', %s)" % json.dumps(json.dumps(view196_39)))
        await pg.reload()
        await pg.wait_for_timeout(2500)
        await pg.evaluate(inject200)   # fresh fake DB after reload: re-deliver the same cloud record
        await pg.wait_for_timeout(6000)
        ls = await pg.evaluate(LS)
        ch = await core_head(pg, "paath:p1"); f1 = J(ls.get("gurbani-reader:focus-v1"))
        srec = await doc_sec(pg, "uid-a", "sec_paath_p1")
        check("T-clobber reload: head survives a view restore on another Ang (store + focus still 200/9)",
              bool(ch and ch["item"] == 200 and ch["idx"] == 9 and f1 and f1["item"] == 200 and f1["idx"] == 9),
              (ch, f1))
        check("T-clobber reload: no push carries the viewed line over the cloud head",
              bool(srec and srec["item"] == 200 and srec["idx"] == 9), srec)
        log = ls.get("gurbani-reader:log-v1") or ""
        check("T-clobber logging: boot.restore + land.head decision are in the app log",
              '"boot.restore"' in log and '"land.head"' in log and ("boot-at-head" in log or "head-elsewhere" in log or '"confirm"' in log),
              log[-300:] if log else None)
        # push log carries the head value (SS12 disposition: the
        # assertion is order-insensitive — a genuine head move is
        # driven through the store, then the session log is POLLED
        # for the sync.push entry naming that head, within a
        # deadline; no fixed sleep, no last-entry assumption)
        await set_head(pg, "paath:p1", 201, 3)
        named = None
        for _ in range(30):
            await pg.wait_for_timeout(500)
            ls = await pg.evaluate(LS)
            entries = J(ls.get("gurbani-reader:log-v1")) or []
            for e in entries:
                if e.get("ev") == "sync.push":
                    h = ((e.get("d") or {}).get("heads") or {}).get("paath:p1")
                    if h and h.get("item") == 201 and h.get("idx") == 3: named = h
            if named: break
        srec = await doc_sec(pg, "uid-a", "sec_paath_p1")
        check("T-clobber logging: sync.push names the head it carried (201/3)",
              bool(srec and srec["item"] == 201 and named),
              (srec, named))
        await b.close()

        # ---------- T-seed: a landing with NO head anywhere still seeds it ----------
        seed_pos = {
            "gurbani-reader:paaths-v1": PAATHS,
            "gurbani-reader:mode-v1": "paath",
            "gurbani-reader:recent-v1": json.dumps({"world": "paath", "mode": "ang", "id": "p1", "ts": 1760000000000}),
            "gurbani-reader:last-v1": json.dumps({"mode": "ang", "id": None, "ang": 196, "y": 0, "t": 0, "ts": 1760000000000, "fl": {"item": 196, "idx": 39, "start": 236.7, "src": "view"}}),
        }
        b, pg = await spage4(pw, seed=seed_pos)
        ls = await pg.evaluate(LS)
        f1 = J(ls.get("gurbani-reader:focus-v1"))
        check("T-seed: no head anywhere — the restore landing seeds the head (196/39)",
              bool(f1 and f1["item"] == 196 and f1["idx"] == 39), f1)
        await b.close()

        # ---------- R-budgetcount (row 90): the counter counts ISSUED writes of every verb ----------
        b, pg = await spage4(pw)
        await pg.evaluate("() => { window.__fakeDb.presDocs['uid-a'] = {}; }")
        await pg.wait_for_timeout(2500)
        async def issued(pg):
            c = await pg.evaluate("() => ({set: window.__fakeDb.setCalls, upd: window.__fakeDb.updCalls, tx: window.__fakeDb.txCommits || 0})")
            return c["set"] + c["upd"] + c["tx"]
        async def budget_used(pg):
            ls = await pg.evaluate(LS)
            m = J(ls.get("gurbani-reader:sync-v1")) or {}
            return m.get("budgetUsed")
        i0, u0 = await issued(pg), await budget_used(pg)
        check("R-budgetcount setup: counter exists and tracks issued writes at settle", isinstance(u0, int) and u0 >= 1, (i0, u0))
        # a presence ping (an update verb) + a head move (a set verb)
        await pg.evaluate("() => window.__readerSync.presPing()")
        await pg.wait_for_timeout(2500)
        await set_head(pg, "paath:p1", 310, 2)
        for _ in range(20):
            await pg.wait_for_timeout(500)
            srec = await doc_sec(pg, "uid-a", "sec_paath_p1")
            if srec and srec.get("item") == 310: break
        i1, u1 = await issued(pg), await budget_used(pg)
        check("R-budgetcount counter delta equals issued-write delta across verbs (set + update + tx)",
              u1 is not None and u0 is not None and (u1 - u0) == (i1 - i0) and (i1 - i0) >= 2, (i0, i1, u0, u1))
        check("R-budgetcount counter exceeds the set() count alone (non-set verbs are counted)",
              u1 is not None and u1 > await setcalls(pg), (u1, await setcalls(pg)))
        await b.close()

        # ---------- R-seekflush (row 91): seek-class commits ride the 5 s floor; urgent flushes keep the 2 s rule ----------
        b, pg = await spage4(pw)
        await set_head(pg, "paath:p1", 320, 1)
        for _ in range(24):
            await pg.wait_for_timeout(500)
            srec = await doc_sec(pg, "uid-a", "sec_paath_p1")
            if srec and srec.get("item") == 320: break
        check("R-seekflush setup: baseline head pushed (Ang 320)", bool(srec and srec.get("item") == 320), srec)
        t0 = time.time()
        await pg.evaluate("() => window.__readerSync.seekFlush()")
        await set_head(pg, "paath:p1", 321, 4)
        landed = None
        for _ in range(30):
            await pg.wait_for_timeout(250)
            srec = await doc_sec(pg, "uid-a", "sec_paath_p1")
            if srec and srec.get("item") == 321: landed = time.time() - t0; break
        check("R-seekflush a seek-class commit waits for the 5 s floor (not the 1.5 s debounce)",
              landed is not None and landed >= 3.2, landed)
        check("R-seekflush the seek commit still lands promptly after the floor", landed is not None and landed <= 10.0, landed)
        # an urgent flush inside a fresh seek-hold window publishes at once
        await pg.evaluate("() => window.__readerSync.seekFlush()")
        await set_head(pg, "paath:p1", 322, 4)
        t1 = time.time()
        await pg.evaluate("() => window.__readerSync.flushPush()")
        landed2 = None
        for _ in range(16):
            await pg.wait_for_timeout(250)
            srec = await doc_sec(pg, "uid-a", "sec_paath_p1")
            if srec and srec.get("item") == 322: landed2 = time.time() - t1; break
        check("R-seekflush an urgent flush inside the hold window publishes per the 2 s rule",
              landed2 is not None and landed2 <= 3.0, landed2)
        await b.close()

        # ---------- R-projection (row 92): the tracker's projected line advances between pushes; it never writes a head ----------
        seed_proj = {
            "gurbani-reader:paaths-v1": json.dumps({"list": [{"id": "p1", "name": "Sehaj Paath ੧"}], "current": "p1"}),
            "gurbani-reader:mode-v1": "paath",
            "gurbani-reader:recent-v1": json.dumps({"world": "paath", "mode": "ang", "id": "p1", "ts": 1760000000000}),
        }
        b, pg = await spage4(pw, seed=seed_proj)
        cur = await pg.evaluate("() => window.__readerSync.core.curSection ? window.__readerSync.core.curSection() : null")
        check("R-projection setup: tracker is live in paath:p1", cur == "paath:p1", cur)
        head0 = await core_head(pg, "paath:p1")
        ls0 = int(time.time() * 1000) - 60000
        await pg.evaluate("""(ls0) => {
          window.__fakeDb.presDocs['uid-a'] = { 'p_holderx': { cid: 'holderx', name: 'Holder', section: 'paath:p1', playing: true, itemKind: 'ang', item: 1, idx: 0, at: Date.now(), pos: { lineStart: ls0, rate: 1.5 } } };
          window.__fakePresNotify('uid-a');
        }""", ls0)
        await pg.wait_for_timeout(3000)
        st1 = await pg.evaluate("() => window.__readerProj.state()")
        check("R-projection a calibrated holder's line projects onto the tracker", bool(st1 and (st1.get("idx") or 0) >= 1), st1)
        dom1 = await pg.evaluate("() => !!document.querySelector('.line.projected')")
        check("R-projection the projected line is painted in the DOM (visually distinct class)", dom1, st1)
        await pg.wait_for_timeout(2200)
        st2 = await pg.evaluate("() => window.__readerProj.state()")
        check("R-projection the projection advances between pushes (no new presence delivery)",
              bool(st2 and st1 and (st2.get("idx") or 0) > (st1.get("idx") or 0)), (st1, st2))
        head1 = await core_head(pg, "paath:p1")
        check("R-projection projection never writes a head (local head untouched)",
              (head0 or {}).get("actTs") == (head1 or {}).get("actTs") and (head0 or {}).get("idx") == (head1 or {}).get("idx"), (head0, head1))
        # holder pauses mid-line: the display freezes where it is
        await pg.evaluate("""() => {
          const d = window.__fakeDb.presDocs['uid-a']['p_holderx']; d.playing = false; d.at = Date.now();
          window.__fakePresNotify('uid-a');
        }""")
        await pg.wait_for_timeout(1200)
        stp = await pg.evaluate("() => window.__readerProj.state()")
        await pg.wait_for_timeout(2000)
        stp2 = await pg.evaluate("() => window.__readerProj.state()")
        check("R-projection a paused holder freezes the projected display",
              bool(stp and stp2 and stp.get("idx") == stp2.get("idx") and stp2.get("frozen")), (stp, stp2))
        await b.close()

        # an uncalibrated holder publishes no pos: nothing projects at all
        b, pg = await spage4(pw, seed=seed_proj)
        await pg.evaluate("""() => {
          window.__fakeDb.presDocs['uid-a'] = { 'p_holderx': { cid: 'holderx', name: 'Holder', section: 'paath:p1', playing: true, itemKind: 'ang', item: 1, idx: 0, at: Date.now() } };
          window.__fakePresNotify('uid-a');
        }""")
        await pg.wait_for_timeout(2500)
        stu = await pg.evaluate("() => window.__readerProj.state()")
        domu = await pg.evaluate("() => !!document.querySelector('.line.projected')")
        check("R-projection an uncalibrated holder (no pos) projects nothing — the pushed line only",
              bool(stu and stu.get("idx") is None and not domu), (stu, domu))
        await b.close()

    print("\n%d FAILURES" % len(fails) if fails else "\nALL PASS")
    return 1 if fails else 0

sys.exit(asyncio.run(main()))
