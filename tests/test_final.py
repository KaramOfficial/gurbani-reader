import asyncio, json, re, sys, os, time
import os as _os
sys.path.insert(0, _os.path.dirname(_os.path.abspath(__file__)))
from test_modes import browser, URL, LS, CH, JAPJI, V2, SILENT
from playwright.async_api import async_playwright

# DESIGN-FINAL implementation-release suite (build floor 2026-11-29-v4.0).
# Covers the matrix rows whose mechanisms are NEW in DESIGN-FINAL and
# have no pre-floor home: SS2.1 settings scope (row 24), the SS2.7
# playback lease (stream classification; rows 104-106: the play-press
# choice, dual-play self-stop, the playing-section remote move), the
# SS10.4 live notification (row 102),
# SS2.1 server-anchored time (row 75), the old-build note (row 76),
# SS5.7 boot integrity + quota (row 77), SS4.4 conditional reseed
# (row 78), the SS5.4 journal cap formula (row 79), the SS5.3 swap
# generation guard (row 80), the floor itself (row 81), safety floats
# at night (row 83), the speed domain (row 49) -- plus the coverage
# block carrying the still-live properties of the retired sync3-era
# suite test_sync.py (see tests/README for the mapping).
#
# The Firestore stub is read from test_sync4.py at runtime (that file
# runs its suite at import, so it cannot be imported) -- one stub
# source for the whole corpus.
_STUB_SRC = open(_os.path.join(_os.path.dirname(_os.path.abspath(__file__)), "test_sync4.py")).read()
STUB4 = re.search(r'STUB4 = b"""(.*?)"""', _STUB_SRC, re.S).group(1).encode()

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

async def spage4(pw, seed=None, url=URL):
    b = await browser(pw)
    ctx = await b.new_context(viewport={"width": 412, "height": 880})
    pg = await ctx.new_page()
    init = "sessionStorage.setItem('__loads', String((+sessionStorage.getItem('__loads') || 0) + 1));"
    if seed:
        init += "(() => { if(!sessionStorage.getItem('__tseed')){ sessionStorage.setItem('__tseed','1'); const s = %s; for (const k in s) localStorage.setItem(k, s[k]); } })()" % json.dumps(seed)
    await pg.add_init_script(init)
    await pg.route("**/*", route_stub4)
    await pg.goto(url)
    await pg.wait_for_timeout(4500)
    return b, pg

def J(s): return json.loads(s) if s else None

def head(ang, idx, ts, start=40.0):
    return {"mode": "ang", "item": ang, "idx": idx, "start": start, "t": 0, "ts": ts, "pv": None}

PAATHS = json.dumps({"list": [{"id": "p1", "name": "Sehaj Paath ੧"}, {"id": "p2", "name": "Sehaj Paath ੨"}, {"id": "p3", "name": "Sehaj Paath ੩"}, {"id": "p4", "name": "Sehaj Paath ੪"}], "current": "p1"})

def seed_base(ctx_g, focus_g):
    return {
        "gurbani-reader:paaths-v1": PAATHS,
        "gurbani-reader:mode-v1": "paath",
        "gurbani-reader:recent-v1": json.dumps({"world": "paath", "mode": "ang", "id": "p1", "ts": 1760000000000}),
        "gurbani-reader:ctx-p1": json.dumps({"glf": ctx_g}),
        "gurbani-reader:focus-v1": json.dumps(focus_g),
    }

def sec_rec(item, idx, act_ts, dev="dforeignphone", reason="assign", **kw):
    r = {"v": 3, "mode": "ang", "item": item, "idx": idx, "start": 40.0, "pv": None,
         "actTs": act_ts, "dev": dev, "reason": reason, "intentTs": act_ts}
    r.update(kw)
    return r

async def inject_sec(pg, rec, field="sec_paath_p1", stamp=1900000099000, by=None):
    js = ("() => { const d = window.__fakeDb.docs['uid-a'] = window.__fakeDb.docs['uid-a'] || {};"
          " d['%s'] = %s; d['%s_at'] = %d; d['%s_by'] = '%s';"
          " window.__fakeNotify('uid-a'); }") % (field, json.dumps(json.dumps(rec)), field, stamp, field, by or rec.get("dev") or "dforeignphone")
    await pg.evaluate(js)

async def core_head(pg, sec):
    return await pg.evaluate("() => { const r = window.__readerSync.core.get(%s); return r ? {item: r.item, idx: r.idx, actTs: r.actTs, soff: (typeof r.soff === 'number' ? r.soff : null), rawTs: r.rawTs || null, reason: r.reason} : null; }" % json.dumps(sec))

async def log_entries(pg):
    ls = await pg.evaluate(LS)
    return J(ls.get("gurbani-reader:log-v1")) or []

async def libnotes(pg):
    return await pg.evaluate("() => document.getElementById('libNotes') ? document.getElementById('libNotes').textContent : ''")

# --- helpers for the SS2.7 lease rows (104-106) and SS10.4 (row 102) ---
async def mycid(pg):
    return await pg.evaluate("() => { const m = JSON.parse(localStorage.getItem('gurbani-reader:sync-v1') || '{}'); return m.cid; }")

async def pres_doc(pg):
    return await pg.evaluate("() => window.__fakeDb.presDocs['uid-a']") or {}

async def inject_pres(pg, cid, entry):
    await pg.evaluate("""(args) => { const d = window.__fakeDb.presDocs['uid-a'] = window.__fakeDb.presDocs['uid-a'] || {};
      d['p_' + args[0]] = args[1]; window.__fakePresNotify('uid-a'); }""", [cid, entry])

async def my_pres(pg):
    cid = await mycid(pg)
    pres = await pres_doc(pg)
    return pres.get("p_" + cid) if cid else None

async def wait_playing(pg, want, tries=16):
    # poll this device's own presence entry until its playing flag
    # matches -- the entry is the lease's public face, so it is the
    # honest witness for "playback started / stopped"
    for _ in range(tries):
        mp = await my_pres(pg)
        if mp is not None and bool(mp.get("playing")) == want: return mp
        await pg.wait_for_timeout(600)
    return await my_pres(pg)

async def poll_head(pg, sec, item, idx, tries=16):
    for _ in range(tries):
        ch = await core_head(pg, sec)
        if ch and ch["item"] == item and ch["idx"] == idx: return True
        await pg.wait_for_timeout(400)
    return False

async def float_state(pg):
    return await pg.evaluate("""() => { const f = document.getElementById('headFloat');
      return { show: f ? f.classList.contains('show') : null, text: f ? f.textContent : '',
               recenter: f ? f.classList.contains('can-recenter') : null }; }""")

async def wait_log(pg, ev, key=None, val=None, tries=14):
    # the log flush is debounced -- poll for the witness entry, as
    # the corpus does wherever the log is the witness
    for _ in range(tries):
        entries = await log_entries(pg)
        hits = [e for e in entries if e.get("ev") == ev and (key is None or (e.get("d") or {}).get(key) == val)]
        if hits: return hits
        await pg.wait_for_timeout(600)
    return []

async def poll_toast(pg, tries=14):
    for _ in range(tries):
        ts = await toast_state(pg)
        if ts["show"]: return ts
        await pg.wait_for_timeout(300)
    return await toast_state(pg)

async def toast_state(pg):
    return await pg.evaluate("""() => { const t = document.getElementById('msgToast');
      return { show: t ? t.classList.contains('show') : null, text: t ? t.textContent : '' }; }""")

async def main():
    async with async_playwright() as pw:

        # ---------- R-settings (row 24): settings are device-local ----------
        b, pg = await spage4(pw, seed=seed_base(head(196, 38, 1760000000000, 232.3), head(196, 38, 1760000000000, 232.3)))
        await pg.evaluate("() => { const c = window.__readerSync.core; c.prefSet('speed', '1.75'); c.prefSet('appearance', 'night'); c.prefSet('fontsize', '3'); }")
        await pg.wait_for_timeout(6000)
        doc = await pg.evaluate("() => window.__fakeDb.docs['uid-a']") or {}
        pres = await pg.evaluate("() => window.__fakeDb.presDocs['uid-a']") or {}
        wire = json.dumps(doc) + json.dumps(pres)
        check("R-settings: no rec_settings record is ever written", "rec_settings" not in doc, list(doc.keys()))
        check("R-settings: no setting value rides any wire field", '"1.75"' not in wire and "night" not in wire, None)
        # a foreign rec_settings delivery is ignored (and noticed as an unknown field)
        await pg.evaluate("""() => { const d = window.__fakeDb.docs['uid-a'];
          d['rec_settings'] = JSON.stringify({'gurbani-reader:speed-v1': '0.5'});
          d['rec_settings_at'] = 1900000099000; d['rec_settings_by'] = 'dforeignphone';
          window.__fakeNotify('uid-a'); }""")
        await pg.wait_for_timeout(3000)
        spd = await pg.evaluate("() => window.__readerSync.core.prefGet('speed')")
        entries = await log_entries(pg)
        check("R-settings: a foreign settings record changes nothing locally", spd == "1.75", spd)
        check("R-settings: the retired field is noticed as unknown, never silently skipped",
              any(e.get("ev") == "sync.field.unknown" and (e.get("d") or {}).get("field") == "rec_settings" for e in entries), None)
        await b.close()

        # ---------- R-lease-stream (SS2.7): follow records self-classify ----------
        b, pg = await spage4(pw, seed=seed_base(head(196, 38, 1760000000000, 232.3), head(196, 38, 1760000000000, 232.3)))
        now = await pg.evaluate("() => Date.now()")
        # a stream apply: reason follow + a LIVE leaseAt, no presence
        # data anywhere (the presence doc is empty -- classification
        # must come from the record, never the listener)
        await inject_sec(pg, sec_rec(200, 9, now + 1000, reason="follow", leaseAt=now, start=56.2))
        await pg.wait_for_timeout(3000)
        ch = await core_head(pg, "paath:p1")
        float_shown = await pg.evaluate("() => { const f = document.getElementById('headFloat'); return f ? f.classList.contains('show') : null; }")
        toast_shown = await pg.evaluate("() => { const t = document.getElementById('msgToast'); return t ? t.classList.contains('show') : null; }")
        check("R-lease-stream: the follow record applies (head tracks the player)", bool(ch and ch["item"] == 200 and ch["idx"] == 9), ch)
        check("R-lease-stream: a stream apply raises NO float and NO toast", float_shown is False and toast_shown is False, (float_shown, toast_shown))
        # a second stream line, lease proof ageing but still live
        now2 = await pg.evaluate("() => Date.now()")
        await inject_sec(pg, sec_rec(200, 10, now2 + 1000, reason="follow", leaseAt=now2, start=60.0))
        await pg.wait_for_timeout(2500)
        ch = await core_head(pg, "paath:p1")
        float_shown = await pg.evaluate("() => document.getElementById('headFloat').classList.contains('show')")
        check("R-lease-stream: the stream keeps tracking silently, line by line", bool(ch and ch["idx"] == 10) and float_shown is False, (ch, float_shown))
        # a DISCRETE apply (no lease proof) is under the float law again
        now3 = await pg.evaluate("() => Date.now()")
        await inject_sec(pg, sec_rec(205, 3, now3 + 2000, reason="assign", start=100.0))
        await pg.wait_for_timeout(3000)
        ch = await core_head(pg, "paath:p1")
        float_shown = await pg.evaluate("() => document.getElementById('headFloat').classList.contains('show')")
        check("R-lease-stream: a discrete apply lands AND floats (the float law is for discrete events)", bool(ch and ch["item"] == 205) and float_shown is True, (ch, float_shown))
        # a follow record with a DEAD leaseAt is not a stream: it is discrete
        now4 = await pg.evaluate("() => Date.now()")
        await inject_sec(pg, sec_rec(210, 1, now4 + 3000, reason="follow", leaseAt=now4 - 3600000, start=10.0))
        await pg.wait_for_timeout(3000)
        ch = await core_head(pg, "paath:p1")
        stream_applies = []
        for _ in range(10):   # the witness is the log entry; poll for the debounced flush
            entries = await log_entries(pg)
            stream_applies = [e for e in entries if e.get("ev") == "sync.apply" and (e.get("d") or {}).get("item") == 210]
            if stream_applies: break
            await pg.wait_for_timeout(700)
        check("R-lease-stream: a follow record with a dead leaseAt is treated as discrete (sync.apply logged)", bool(ch and ch["item"] == 210) and len(stream_applies) >= 1, ch)
        await b.close()

        # ---------- R-playchoice (row 104): the play press asks (SS2.7 rule 4) ----------
        # A live foreign lease on the current Paath: the press opens
        # the three-answer choice and starts NOTHING. The answers:
        # cancel (nothing written), play from here (takeover + own
        # head), continue (takeover + the holder's tracked place --
        # entry idx for an uncalibrated holder, the pos-projected
        # line for a calibrated one). Guards: different Paath, stale
        # holder, offline press are ordinary presses.
        b, pg = await spage4(pw, seed=seed_base(head(196, 38, 1760000000000, 232.3), head(196, 38, 1760000000000, 232.3)))
        now = await pg.evaluate("() => Date.now()")
        await inject_pres(pg, "dphone", {"playing": True, "section": "paath:p1", "item": 200, "idx": 9, "name": "Chrome - Android", "at": now, "build": "2026-11-29-v4.0"})
        await pg.wait_for_timeout(2000)
        # the ambient surface (SS2.3): the play affordance names the player
        pe = await pg.evaluate("() => { const el = document.getElementById('playElsewhere'); return { hidden: el.hidden, text: el.textContent }; }")
        check("R-playchoice ambient: the section's play affordance reads 'Playing on <device>'",
              pe["hidden"] is False and "Chrome - Android" in pe["text"], pe)
        fl0 = await float_state(pg)
        check("R-playchoice ambient: the state itself raises NO float", fl0["show"] is False, fl0)
        await pg.evaluate("() => document.getElementById('playBtn').click()")
        await pg.wait_for_timeout(1200)
        open_ = await pg.evaluate("() => window.__playChoice.open")
        gate = await pg.evaluate("() => window.__playChoice.gate")
        mp = await my_pres(pg)
        check("R-playchoice: a press against a live lease opens the choice and starts nothing",
              open_ is True and (mp is None or not mp.get("playing")), (open_, mp))
        check("R-playchoice: the choice names the holder and their tracked place (entry idx)",
              bool(gate and gate["name"] == "Chrome - Android" and gate["item"] == 200 and gate["idx"] == 9), gate)
        # cancel: nothing is written, the holder plays on
        await pg.evaluate("() => document.getElementById('pcCancel').click()")
        await pg.wait_for_timeout(1200)
        pres = await pres_doc(pg)
        mp = await my_pres(pg)
        check("R-playchoice cancel: no stop field, no presence change, the holder intact",
              not any(k.startswith("s_") for k in pres) and pres.get("p_dphone", {}).get("playing") is True
              and (mp is None or not mp.get("playing")), list(pres.keys()))
        # press again -> play from here: takeover on the ANSWER, from my own head
        await pg.evaluate("() => document.getElementById('playBtn').click()")
        await pg.wait_for_timeout(800)
        await pg.evaluate("() => document.getElementById('pcHere').click()")
        mp = await wait_playing(pg, True)
        pres = await pres_doc(pg)
        stop = pres.get("s_dphone")
        cid = await mycid(pg)
        ch = await core_head(pg, "paath:p1")
        check("R-playchoice play-from-here: playback starts and the holder is stopped BY CID",
              bool(mp and mp.get("playing") and stop and stop.get("by") == cid and stop.get("section") == "paath:p1"), (mp, stop))
        check("R-playchoice play-from-here: playback is from this device's own head (same Ang)",
              bool(ch and ch["item"] == 196), ch)
        await wait_log(pg, "sync.lease", "event", "takeover")
        await pg.wait_for_timeout(1500)
        entries = await log_entries(pg)
        check("R-playchoice: exactly one takeover is logged -- on the answer, never the press",
              len([e for e in entries if e.get("ev") == "sync.lease" and (e.get("d") or {}).get("event") == "takeover"]) == 1,
              [e.get("d") for e in entries if e.get("ev") == "sync.lease"])
        await b.close()

        # continue, UNcalibrated holder: the place is the pushed head
        # / entry idx. The holder's follow stream has been keeping
        # the synced head current (a stream record, silently
        # applied) -- that IS the pushed head the answer uses.
        b, pg = await spage4(pw, seed=seed_base(head(196, 38, 1760000000000, 232.3), head(196, 38, 1760000000000, 232.3)))
        now = await pg.evaluate("() => Date.now()")
        await inject_sec(pg, sec_rec(200, 9, now + 1000, reason="follow", leaseAt=now, start=88.97))
        seen0 = await poll_head(pg, "paath:p1", 200, 9)
        await inject_pres(pg, "dphone", {"playing": True, "section": "paath:p1", "item": 200, "idx": 9, "name": "Chrome - Android", "at": now, "build": "2026-11-29-v4.0"})
        await pg.wait_for_timeout(1500)
        await pg.evaluate("() => document.getElementById('playBtn').click()")
        await pg.wait_for_timeout(800)
        gate = await pg.evaluate("() => window.__playChoice.gate")
        await pg.evaluate("() => document.getElementById('pcContinue').click()")
        mp = await wait_playing(pg, True)
        await pg.wait_for_timeout(2200)   # follow has its chance to displace a wrong seek
        seen = await poll_head(pg, "paath:p1", 200, 9)
        pres = await pres_doc(pg)
        check("R-playchoice continue (uncalibrated): plays from the holder's pushed place (200/9), holder stopped",
              bool(seen0 and gate and gate["item"] == 200 and gate["idx"] == 9 and mp and mp.get("playing") and seen and pres.get("s_dphone")), (seen0, gate, mp, seen, list(pres.keys())))
        await b.close()

        # continue, CALIBRATED holder: the place is the pos-projected
        # line. The view must sit on the holder's Ang for the
        # projection to have timing data (seed carries the view
        # record at Ang 196, as a real reading device would).
        seed196 = seed_base(head(196, 38, 1760000000000, 232.3), head(196, 38, 1760000000000, 232.3))
        seed196["gurbani-reader:last-v1"] = json.dumps({"mode": "ang", "id": None, "ang": 196, "y": 0, "t": 232.3, "ts": 1760000000000, "fl": {"item": 196, "idx": 38, "start": 232.3, "src": "view"}})
        b, pg = await spage4(pw, seed=seed196)
        now = await pg.evaluate("() => Date.now()")
        est = await pg.evaluate("() => window.__readerSync.core.estServerNow()")
        # the holder entered line 5 twenty media-seconds ago (rate 1):
        # the projection on this device advances past the entry idx
        await inject_pres(pg, "dphone", {"playing": True, "section": "paath:p1", "item": 196, "idx": 5, "name": "Chrome - Android", "at": now, "build": "2026-11-29-v4.0", "pos": {"lineStart": est - 20000, "rate": 1}})
        await pg.wait_for_timeout(2500)
        await pg.evaluate("() => document.getElementById('playBtn').click()")
        await pg.wait_for_timeout(800)
        gate = await pg.evaluate("() => window.__playChoice.gate")
        check("R-playchoice continue (calibrated): the gate place is the PROJECTED line, past the entry idx",
              bool(gate and gate["item"] == 196 and gate["idx"] is not None and gate["idx"] > 5), gate)
        await pg.evaluate("() => document.getElementById('pcContinue').click()")
        mp = await wait_playing(pg, True)
        seen = await poll_head(pg, "paath:p1", 196, gate["idx"] if gate else -1)
        check("R-playchoice continue (calibrated): playback lands on the projected line and plays",
              bool(mp and mp.get("playing") and seen), (mp, seen, gate))
        await b.close()

        # different Paath: the lease is per-section -- an ordinary press
        b, pg = await spage4(pw, seed=seed_base(head(196, 38, 1760000000000, 232.3), head(196, 38, 1760000000000, 232.3)))
        now = await pg.evaluate("() => Date.now()")
        await inject_pres(pg, "dphone", {"playing": True, "section": "paath:p2", "item": 200, "idx": 9, "name": "Chrome - Android", "at": now, "build": "2026-11-29-v4.0"})
        await pg.wait_for_timeout(1500)
        await pg.evaluate("() => document.getElementById('playBtn').click()")
        await pg.wait_for_timeout(600)
        open_ = await pg.evaluate("() => window.__playChoice.open")
        mp = await wait_playing(pg, True)
        pres = await pres_doc(pg)
        check("R-playchoice different Paath: no choice, playback starts, no stop written",
              open_ is False and bool(mp and mp.get("playing")) and not any(k.startswith("s_") for k in pres), (open_, mp, list(pres.keys())))
        await b.close()

        # stale holder: no lease at all -- a plain take, noted as stale
        b, pg = await spage4(pw, seed=seed_base(head(196, 38, 1760000000000, 232.3), head(196, 38, 1760000000000, 232.3)))
        now = await pg.evaluate("() => Date.now()")
        await inject_pres(pg, "dphone", {"playing": True, "section": "paath:p1", "item": 200, "idx": 9, "name": "Chrome - Android", "at": now - 200000, "build": "2026-11-29-v4.0"})
        await pg.wait_for_timeout(1500)
        await pg.evaluate("() => document.getElementById('playBtn').click()")
        await pg.wait_for_timeout(600)
        open_ = await pg.evaluate("() => window.__playChoice.open")
        mp = await wait_playing(pg, True)
        pres = await pres_doc(pg)
        stale_hits = await wait_log(pg, "sync.lease", "event", "stale")
        check("R-playchoice stale: no choice, a plain take, no stop -- logged as a stale take",
              open_ is False and bool(mp and mp.get("playing")) and not any(k.startswith("s_") for k in pres)
              and bool(stale_hits), (open_, list(pres.keys())))
        await b.close()

        # offline press: a plain take; the stop publishes at the reconnect settle
        b, pg = await spage4(pw, seed=seed_base(head(196, 38, 1760000000000, 232.3), head(196, 38, 1760000000000, 232.3)))
        await pg.evaluate("() => Object.defineProperty(window.navigator, 'onLine', { configurable: true, get: () => false })")
        await pg.evaluate("() => document.getElementById('playBtn').click()")
        await pg.wait_for_timeout(600)
        open_ = await pg.evaluate("() => window.__playChoice.open")
        mp = await wait_playing(pg, True)
        off_hits = await wait_log(pg, "sync.lease", "via", "offline")
        check("R-playchoice offline: no choice can be known -- a plain take, registered as offline",
              open_ is False and bool(mp and mp.get("playing"))
              and any((e.get("d") or {}).get("event") == "take" for e in off_hits), (open_, mp))
        # reconnect: the holder is discovered at the settle -- the takeover publishes
        await pg.evaluate("() => Object.defineProperty(window.navigator, 'onLine', { configurable: true, get: () => true })")
        now = await pg.evaluate("() => Date.now()")
        await inject_pres(pg, "dphone", {"playing": True, "section": "paath:p1", "item": 200, "idx": 9, "name": "Chrome - Android", "at": now, "build": "2026-11-29-v4.0"})
        await pg.wait_for_timeout(2500)
        pres = await pres_doc(pg)
        entries = await log_entries(pg)
        check("R-playchoice offline: at the reconnect settle the stop publishes to the discovered holder",
              bool(pres.get("s_dphone")) and any(e.get("ev") == "sync.lease" and (e.get("d") or {}).get("event") == "takeover" and (e.get("d") or {}).get("via") == "reconnect" for e in entries), list(pres.keys()))
        await b.close()

        # ---------- R-dualplay (row 105): dual play resolves by self-stop (SS2.7 rule 6) ----------
        # Both devices live-playing the same Paath (near-simultaneous
        # presses / a partition healing into dual play -- the same
        # first-sight mechanism): the OLDER playing presence yields.
        b, pg = await spage4(pw, seed=seed_base(head(196, 38, 1760000000000, 232.3), head(196, 38, 1760000000000, 232.3)))
        await pg.evaluate("() => document.getElementById('playBtn').click()")
        mp = await wait_playing(pg, True)
        my_at = mp.get("at") if mp else 0
        await inject_pres(pg, "dwin", {"playing": True, "section": "paath:p1", "item": 200, "idx": 9, "name": "Chrome - Windows", "at": my_at + 5000, "build": "2026-11-29-v4.0"})
        mp = await wait_playing(pg, False)
        yield_hits = await wait_log(pg, "sync.lease", "event", "yield")
        sf = await pg.evaluate("() => { const f = document.getElementById('stopFloat'); return { show: f ? f.classList.contains('show') : null, text: f ? f.textContent : '' }; }")
        pres = await pres_doc(pg)
        check("R-dualplay: the older presence yields -- it pauses itself and republishes not-playing",
              bool(mp is not None and not mp.get("playing")) and bool(yield_hits), mp)
        check("R-dualplay: exactly the row-74 float, naming the winner; NO stop field is written",
              sf["show"] is True and "Chrome - Windows" in sf["text"] and not any(k.startswith("s_") for k in pres), (sf, list(pres.keys())))
        check("R-dualplay: the winner's entry is untouched",
              pres.get("p_dwin", {}).get("playing") is True and pres.get("p_dwin", {}).get("at") == my_at + 5000, pres.get("p_dwin"))
        ch1 = await core_head(pg, "paath:p1")
        await pg.wait_for_timeout(2200)
        ch2 = await core_head(pg, "paath:p1")
        check("R-dualplay: the yielded device writes no further follow records",
              bool(ch1 and ch2 and ch1["item"] == ch2["item"] and ch1["idx"] == ch2["idx"] and ch1["actTs"] == ch2["actTs"]), (ch1, ch2))
        await b.close()

        # the fresher device does nothing: an OLDER foreign entry changes nothing
        b, pg = await spage4(pw, seed=seed_base(head(196, 38, 1760000000000, 232.3), head(196, 38, 1760000000000, 232.3)))
        await pg.evaluate("() => document.getElementById('playBtn').click()")
        mp = await wait_playing(pg, True)
        my_at = mp.get("at") if mp else 0
        await inject_pres(pg, "dwin", {"playing": True, "section": "paath:p1", "item": 200, "idx": 9, "name": "Chrome - Windows", "at": my_at - 5000, "build": "2026-11-29-v4.0"})
        await pg.wait_for_timeout(2500)
        mp = await my_pres(pg)
        entries = await log_entries(pg)
        sf = await pg.evaluate("() => document.getElementById('stopFloat').classList.contains('show')")
        check("R-dualplay: the fresher device plays on untouched -- no yield, no float",
              bool(mp and mp.get("playing")) and sf is False
              and not any(e.get("ev") == "sync.lease" and (e.get("d") or {}).get("event") == "yield" for e in entries), mp)
        await b.close()

        # at tie: the CID order decides -- a greater foreign CID wins, a smaller one loses
        b, pg = await spage4(pw, seed=seed_base(head(196, 38, 1760000000000, 232.3), head(196, 38, 1760000000000, 232.3)))
        await pg.evaluate("() => document.getElementById('playBtn').click()")
        mp = await wait_playing(pg, True)
        my_at = mp.get("at") if mp else 0
        cid = await mycid(pg)
        await inject_pres(pg, cid + "z", {"playing": True, "section": "paath:p1", "item": 200, "idx": 9, "name": "Chrome - Windows", "at": my_at, "build": "2026-11-29-v4.0"})
        mp = await wait_playing(pg, False)
        check("R-dualplay tie: equal at, greater foreign CID -- this device yields",
              bool(mp is not None and not mp.get("playing")), mp)
        await b.close()
        b, pg = await spage4(pw, seed=seed_base(head(196, 38, 1760000000000, 232.3), head(196, 38, 1760000000000, 232.3)))
        await pg.evaluate("() => document.getElementById('playBtn').click()")
        mp = await wait_playing(pg, True)
        my_at = mp.get("at") if mp else 0
        cid = await mycid(pg)
        smaller = await pg.evaluate("""(cid) => { for(let i = 0; i < cid.length; i++){ const c = cid.charCodeAt(i); if(c > 48) return cid.slice(0, i) + String.fromCharCode(c - 1) + 'z'.repeat(cid.length - i - 1); } return '0'; }""", cid)
        await inject_pres(pg, smaller, {"playing": True, "section": "paath:p1", "item": 200, "idx": 9, "name": "Chrome - Windows", "at": my_at, "build": "2026-11-29-v4.0"})
        await pg.wait_for_timeout(2500)
        mp = await my_pres(pg)
        entries = await log_entries(pg)
        check("R-dualplay tie: equal at, smaller foreign CID -- this device plays on",
              bool(mp and mp.get("playing"))
              and not any(e.get("ev") == "sync.lease" and (e.get("d") or {}).get("event") == "yield" for e in entries), (mp, smaller, cid))
        await b.close()

        # rule-4 carve-out: a completed takeover is NOT undone by the
        # stopped holder's late heartbeat making its entry fresher
        b, pg = await spage4(pw, seed=seed_base(head(196, 38, 1760000000000, 232.3), head(196, 38, 1760000000000, 232.3)))
        now = await pg.evaluate("() => Date.now()")
        await inject_pres(pg, "dphone", {"playing": True, "section": "paath:p1", "item": 200, "idx": 9, "name": "Chrome - Android", "at": now, "build": "2026-11-29-v4.0"})
        await pg.wait_for_timeout(1500)
        await pg.evaluate("() => document.getElementById('playBtn').click()")
        await pg.wait_for_timeout(800)
        await pg.evaluate("() => document.getElementById('pcHere').click()")
        mp = await wait_playing(pg, True)
        now = await pg.evaluate("() => Date.now()")
        await inject_pres(pg, "dphone", {"playing": True, "section": "paath:p1", "item": 200, "idx": 9, "name": "Chrome - Android", "at": now + 5000, "build": "2026-11-29-v4.0"})
        await pg.wait_for_timeout(2500)
        mp = await my_pres(pg)
        entries = await log_entries(pg)
        check("R-dualplay carve-out: after a rule-4 takeover the taker never yields to the stopped holder's late heartbeat",
              bool(mp and mp.get("playing"))
              and not any(e.get("ev") == "sync.lease" and (e.get("d") or {}).get("event") == "yield" for e in entries), mp)
        await b.close()

        # ---------- R-playingmove (row 106): a discrete move onto the playing section (SS2.7 rule 7) ----------
        b, pg = await spage4(pw, seed=seed_base(head(196, 38, 1760000000000, 232.3), head(196, 38, 1760000000000, 232.3)))
        await pg.evaluate("() => document.getElementById('playBtn').click()")
        mp = await wait_playing(pg, True)
        ch0 = await core_head(pg, "paath:p1")
        now = await pg.evaluate("() => Date.now()")
        await inject_sec(pg, sec_rec(200, 9, now + 1000, reason="assign", start=56.2))
        seen = await poll_head(pg, "paath:p1", 200, 9)
        fl = await float_state(pg)
        mp = await my_pres(pg)
        check("R-playingmove live arrival: the record applies, exactly one float with Recenter attached, playback plays on",
              bool(seen and fl["show"] is True and fl["recenter"] is True and mp and mp.get("playing")), (seen, fl, mp))
        # Recenter pressed (the float's own tap -- it routes through
        # the Recenter island's handler): playback seeks to the
        # remote place, the place left behind is archived (SS10.9)
        await pg.evaluate("() => document.getElementById('headFloat').click()")
        await pg.wait_for_timeout(2200)
        seek_hits = await wait_log(pg, "recenter.seekplay", "item", 200)
        mp = await my_pres(pg)
        fl = await float_state(pg)
        jumps = await pg.evaluate("() => localStorage.getItem('gurbani-reader:v3-jumps')")
        archived = False
        try:
            for st in (J(jumps) or {}).values():
                for e in (st.get("u") or []):
                    if ch0 and e.get("item") == ch0["item"] and e.get("idx") == ch0["idx"]: archived = True
        except Exception: pass
        check("R-playingmove Recenter: playback seeks to the remote place and plays on",
              any((e.get("d") or {}).get("idx") == 9 for e in seek_hits)
              and bool(mp and mp.get("playing")) and fl["show"] is False, (mp, fl))
        check("R-playingmove Recenter: the place left behind is in the jump history (returnable)",
              archived, (ch0, jumps))
        await b.close()

        # Recenter NOT pressed: playback plays on; the record stands in the journal
        b, pg = await spage4(pw, seed=seed_base(head(196, 38, 1760000000000, 232.3), head(196, 38, 1760000000000, 232.3)))
        await pg.evaluate("() => document.getElementById('playBtn').click()")
        mp = await wait_playing(pg, True)
        now = await pg.evaluate("() => Date.now()")
        await inject_sec(pg, sec_rec(205, 3, now + 1000, reason="assign", start=100.0))
        seen = await poll_head(pg, "paath:p1", 205, 3)
        await pg.wait_for_timeout(2500)
        mp = await my_pres(pg)
        apply_hits = await wait_log(pg, "sync.apply", "item", 205)
        check("R-playingmove not pressed: playback plays on and the remote record stands (store + journal)",
              bool(seen and mp and mp.get("playing")) and bool(apply_hits), (seen, mp))
        await b.close()

        # reconnect-settle form: the move is met in a settle snapshot
        # (a whole-doc delivery) while playing -- the same response
        b, pg = await spage4(pw, seed=seed_base(head(196, 38, 1760000000000, 232.3), head(196, 38, 1760000000000, 232.3)))
        await pg.evaluate("() => document.getElementById('playBtn').click()")
        mp = await wait_playing(pg, True)
        now = await pg.evaluate("() => Date.now()")
        rec = sec_rec(210, 4, now + 1000, reason="assign", start=20.0)
        await pg.evaluate("""(rec) => { const d = window.__fakeDb.docs['uid-a'] = window.__fakeDb.docs['uid-a'] || {};
          d['sec_paath_p1'] = JSON.stringify(rec); d['sec_paath_p1_at'] = 1900000099000; d['sec_paath_p1_by'] = rec.dev;
          window.__fakeNotify('uid-a'); }""", rec)
        seen = await poll_head(pg, "paath:p1", 210, 4)
        fl = await float_state(pg)
        mp = await my_pres(pg)
        check("R-playingmove settle form: float once, playback uninterrupted",
              bool(seen and fl["show"] is True and mp and mp.get("playing")), (seen, fl, mp))
        await b.close()

        # ---------- R-livenotify (row 102): the SS10.4 notification, crossed ----------
        # (the on-screen Paath float is carried by R-lease-stream's
        # discrete case above; here: the other section kinds, the
        # off-screen toast, one-settle convergence, night damping)
        # off-screen section: one informational toast, no Recenter
        # (night pinned off -- the toast is priority-1 and would
        # otherwise be damped by the harness's pre-06:00 clock; the
        # night behaviour itself is staged in the night block below)
        b, pg = await spage4(pw, seed=seed_base(head(196, 38, 1760000000000, 232.3), head(196, 38, 1760000000000, 232.3)))
        await pg.evaluate("() => window.__floatQ._setNight(false)")
        now = await pg.evaluate("() => Date.now()")
        await inject_sec(pg, sec_rec(200, 9, now + 1000, reason="assign", start=56.2), field="sec_paath_p2")
        ts = await poll_toast(pg)
        fl = await float_state(pg)
        check("R-livenotify off-screen: one toast naming section + place, no head float",
              ts["show"] is True and "Sehaj Paath" in ts["text"] and "੨੦੦" in ts["text"] and fl["show"] is False, (ts, fl))
        await b.close()

        # two discrete changes in one settle: one float, for the winner
        b, pg = await spage4(pw, seed=seed_base(head(196, 38, 1760000000000, 232.3), head(196, 38, 1760000000000, 232.3)))
        now = await pg.evaluate("() => Date.now()")
        r1 = sec_rec(205, 3, now + 1000, reason="assign", start=100.0)
        r2 = sec_rec(210, 7, now + 2000, reason="assign", start=20.0)
        await pg.evaluate("""(recs) => { const d = window.__fakeDb.docs['uid-a'] = window.__fakeDb.docs['uid-a'] || {};
          d['sec_paath_p1'] = JSON.stringify(recs[0]); d['sec_paath_p1_at'] = 1900000099000; d['sec_paath_p1_by'] = recs[0].dev;
          d['sec_paath_p1'] = JSON.stringify(recs[1]); d['sec_paath_p1_at'] = 1900000099500; d['sec_paath_p1_by'] = recs[1].dev;
          window.__fakeNotify('uid-a'); }""", [r1, r2])
        seen = await poll_head(pg, "paath:p1", 210, 7)
        fl = await float_state(pg)
        check("R-livenotify one settle, two changes: the float names the WINNING record only",
              bool(seen and fl["show"] is True and "੨੧੦" in fl["text"] and "੨੦੫" not in fl["text"]), (seen, fl))
        await b.close()

        # on-screen Bani: the float law is section-kind blind
        b, pg = await spage4(pw, seed=seed_base(head(196, 38, 1760000000000, 232.3), head(196, 38, 1760000000000, 232.3)))
        await pg.evaluate("() => { const btn = document.querySelector('#baniGrid [data-bani=\"japji\"]'); if(btn) btn.click(); }")
        cur = None
        for _ in range(10):
            cur = await pg.evaluate("() => window.__readerSync.core.curSection()")
            if cur == "bani:japji": break
            await pg.wait_for_timeout(600)
        now = await pg.evaluate("() => Date.now()")
        await inject_sec(pg, {"v": 3, "mode": "bani", "item": "japji", "idx": 5, "start": 60.0, "pv": None, "actTs": now + 1000, "dev": "dforeignphone", "reason": "assign", "intentTs": now + 1000}, field="sec_bani_japji")
        await pg.wait_for_timeout(3000)
        fl = await float_state(pg)
        check("R-livenotify on-screen Bani: one head float naming the Bani",
              cur == "bani:japji" and fl["show"] is True and "ਜਪੁਜੀ" in fl["text"], (cur, fl))
        await b.close()

        # on-screen free reading: the same float
        b, pg = await spage4(pw, seed=seed_base(head(196, 38, 1760000000000, 232.3), head(196, 38, 1760000000000, 232.3)))
        await pg.evaluate("() => document.getElementById('paathBtn').click()")
        await pg.wait_for_timeout(800)
        await pg.evaluate("() => { const r = document.querySelector('#paathPop [data-pop-row=\"free\"]'); if(r) r.click(); }")
        cur = None
        for _ in range(10):
            cur = await pg.evaluate("() => window.__readerSync.core.curSection()")
            if cur == "free": break
            await pg.wait_for_timeout(600)
        now = await pg.evaluate("() => Date.now()")
        await inject_sec(pg, sec_rec(215, 2, now + 1000, reason="assign", start=10.0), field="sec_free")
        await pg.wait_for_timeout(3000)
        fl = await float_state(pg)
        check("R-livenotify on-screen free: one head float for the free section",
              cur == "free" and fl["show"] is True and "੨੧੫" in fl["text"], (cur, fl))
        await b.close()

        # night: the head float still reaches the reader; the
        # priority-1 toast is held (damped) until an interaction
        b, pg = await spage4(pw, seed=seed_base(head(196, 38, 1760000000000, 232.3), head(196, 38, 1760000000000, 232.3)))
        await pg.evaluate("() => window.__floatQ._setNight(true)")
        now = await pg.evaluate("() => Date.now()")
        await inject_sec(pg, sec_rec(200, 9, now + 1000, reason="assign", start=56.2), field="sec_paath_p2")
        await pg.wait_for_timeout(2500)
        ts = await toast_state(pg)
        q = await pg.evaluate("() => window.__floatQ.state()")
        check("R-livenotify night: the informational toast is damped (held, not shown)",
              ts["show"] is False and "toast" in (q.get("queued") or []), (ts, q))
        await pg.evaluate("() => document.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true }))")
        ts = await poll_toast(pg)
        check("R-livenotify night: the held toast is released by the next interaction",
              ts["show"] is True and "Sehaj Paath" in ts["text"], ts)
        now = await pg.evaluate("() => Date.now()")
        await inject_sec(pg, sec_rec(205, 3, now + 2000, reason="assign", start=100.0))
        await pg.wait_for_timeout(2500)
        fl = await float_state(pg)
        check("R-livenotify night: the on-screen head float is NOT damped",
              fl["show"] is True and "੨੦੫" in fl["text"], fl)
        await pg.evaluate("() => window.__floatQ._setNight(false)")
        await b.close()

        # ---------- R-clockbehind + R-uncalibrated (row 75) ----------
        b, pg = await spage4(pw, seed=seed_base(head(196, 38, 1760000000000, 232.3), head(196, 38, 1760000000000, 232.3)))
        cal0 = await pg.evaluate("() => window.__readerSync.core.calibrated()")
        check("R-uncalibrated: a device whose only stamps are unusable is uncalibrated", cal0 is False, cal0)
        await pg.evaluate("() => window.__readerSync.core.setHead('paath:p1', {mode:'ang', item:200, idx:9, start:56.2, pv:null}, 'assign')")
        ch = await core_head(pg, "paath:p1")
        check("R-uncalibrated: records written while uncalibrated carry NO soff", bool(ch and ch["soff"] is None and ch["item"] == 200), ch)
        # a calibrated foreign record lands; then an UNcalibrated
        # foreign record with a NEWER raw stamp must not displace it
        now = await pg.evaluate("() => Date.now()")
        await inject_sec(pg, sec_rec(205, 3, now + 5000, soff=42000, start=100.0))
        await pg.wait_for_timeout(3000)
        ch = await core_head(pg, "paath:p1")
        check("R-uncalibrated: the calibrated record applies", bool(ch and ch["item"] == 205 and ch["soff"] == 42000), ch)
        await inject_sec(pg, sec_rec(210, 1, now + 9000, start=10.0))   # no soff: uncalibrated writer
        await pg.wait_for_timeout(3000)
        ch = await core_head(pg, "paath:p1")
        check("R-uncalibrated: an uncalibrated record never displaces a calibrated one, even with a newer stamp",
              bool(ch and ch["item"] == 205), ch)
        await b.close()

        # server-anchored stamps: a settled stamp an hour AHEAD of the
        # device clock calibrates it; local records then carry the
        # correction (soff) and stamp corrected time -- the mechanism
        # by which a behind-clock device's genuine reading still wins
        b, pg = await spage4(pw, seed=seed_base(head(196, 38, 1760000000000, 232.3), head(196, 38, 1760000000000, 232.3)))
        now = await pg.evaluate("() => Date.now()")
        await inject_sec(pg, sec_rec(200, 9, 1760003600000, start=56.2), stamp=now + 3600000)
        await pg.wait_for_timeout(3000)
        cal = await pg.evaluate("() => window.__readerSync.core.calibrated()")
        check("R-clockbehind: a settled server stamp calibrates the device", cal is True, cal)
        await pg.evaluate("() => window.__readerSync.core.setHead('paath:p1', {mode:'ang', item:201, idx:4, start:10.0, pv:null}, 'assign')")
        ch = await core_head(pg, "paath:p1")
        check("R-clockbehind: local records carry soff and stamp corrected (server-anchored) time",
              bool(ch and ch["soff"] is not None and ch["soff"] > 3000000 and ch["rawTs"] is not None and ch["actTs"] >= ch["rawTs"] + 3000000), ch)
        notes = await libnotes(pg)
        check("R-clockbehind: a >60s skew raises the Library clock note", "clock" in notes, notes[:120])
        # a foreign record stamped in RAW time (between raw and corrected) loses to the corrected record
        await inject_sec(pg, sec_rec(210, 1, now + 1800000, soff=3600000, start=10.0), stamp=now + 3600000)
        await pg.wait_for_timeout(3000)
        ch = await core_head(pg, "paath:p1")
        check("R-clockbehind: corrected time wins the contest raw time would have lost", bool(ch and ch["item"] == 201), ch)
        await b.close()

        # ---------- R-oldbuild (row 76) ----------
        b, pg = await spage4(pw, seed=seed_base(head(196, 38, 1760000000000, 232.3), head(196, 38, 1760000000000, 232.3)))
        now = await pg.evaluate("() => Date.now()")
        await pg.evaluate("""(now) => { const d = window.__fakeDb.presDocs['uid-a'] = window.__fakeDb.presDocs['uid-a'] || {};
          d['p_dold'] = {playing: false, section: 'paath:p1', item: 100, idx: 1, name: 'Safari - iPhone', at: now, build: '2020-01-01-v0.1'};
          window.__fakePresNotify('uid-a'); }""", now)
        await pg.wait_for_timeout(2500)
        notes = await libnotes(pg)
        check("R-oldbuild: a live foreign entry on an older build is named in the Library", "older Reader" in notes and "2020-01-01-v0.1" in notes, notes[:160])
        await pg.evaluate("() => window.__fakePresNotify('uid-a')")
        await pg.wait_for_timeout(1500)
        notes2 = await libnotes(pg)
        check("R-oldbuild: the note appears once (re-delivery does not stack it)", notes2.count("older Reader") == 1, notes2[:160])
        await b.close()

        # ---------- R-bootintegrity (row 77) ----------
        # (a) sections slice missing (meta present): named, rebuilt from the cloud
        seed = seed_base(head(196, 38, 1760000000000, 232.3), head(196, 38, 1760000000000, 232.3))
        seed["gurbani-reader:v3-meta"] = json.dumps({"schemaV": 3, "migratedFrom": 2, "at": 1760000000000})
        seed["gurbani-reader:v3-journal"] = json.dumps({})
        seed["gurbani-reader:v3-prefs"] = json.dumps({})
        seed["gurbani-reader:v3-catalogue"] = json.dumps({"list": J(PAATHS)["list"], "current": "p1", "defName": None})
        b, pg = await spage4(pw, seed=seed)
        entries = await log_entries(pg)
        notes = await libnotes(pg)
        check("R-bootintegrity (a): a missing sections slice is a named event (store.slice.missing)",
              any(e.get("ev") == "store.slice.missing" and (e.get("d") or {}).get("slice") == "sections" for e in entries), None)
        check("R-bootintegrity (a): one Library note names the rebuild", "damaged or missing" in notes and "sections" in notes, notes[:160])
        now = await pg.evaluate("() => Date.now()")
        await inject_sec(pg, sec_rec(200, 9, 1760003600000, start=56.2))
        await pg.wait_for_timeout(3500)
        ch = await core_head(pg, "paath:p1")
        check("R-bootintegrity (a): the head is rebuilt from the cloud copy", bool(ch and ch["item"] == 200 and ch["idx"] == 9), ch)
        await b.close()
        # (b) sections slice corrupt: quarantined, same recovery
        seed = seed_base(head(196, 38, 1760000000000, 232.3), head(196, 38, 1760000000000, 232.3))
        seed["gurbani-reader:v3-meta"] = json.dumps({"schemaV": 3, "migratedFrom": 2, "at": 1760000000000})
        seed["gurbani-reader:v3-sections"] = "{corrupt!"
        b, pg = await spage4(pw, seed=seed)
        ls = await pg.evaluate(LS)
        entries = await log_entries(pg)
        check("R-bootintegrity (b): a corrupt slice is quarantined under a .corrupt- key",
              any(k.startswith("gurbani-reader:v3-sections.corrupt-") for k in ls.keys()), [k for k in ls.keys() if "corrupt" in k])
        check("R-bootintegrity (b): the failure is logged at boot (store.validate.fail)",
              any(e.get("ev") == "store.validate.fail" and (e.get("d") or {}).get("at") == "boot" for e in entries), None)
        await b.close()
        # (c) a genuinely fresh device starts silently
        b, pg = await spage4(pw)
        entries = await log_entries(pg)
        notes = await libnotes(pg)
        check("R-bootintegrity (c): no meta -> silent fresh start, no note, no missing event",
              "damaged or missing" not in notes and not any(e.get("ev") == "store.slice.missing" for e in entries), notes[:80])
        await b.close()

        # ---------- R-quota (row 77, mid-session form) ----------
        b, pg = await spage4(pw, seed=seed_base(head(196, 38, 1760000000000, 232.3), head(196, 38, 1760000000000, 232.3)))
        await pg.evaluate("""() => {
          // a fat log ring (300 entries, ~95 bytes each) and a view slice
          const ents = []; for(let i=0;i<300;i++) ents.push({t: 1000+i, sid: 'sq', lv: 'info', ev: 'pad', d: {x: 'xxxxxxxxxxxxxxxxxxxxxxxxxxxxxx'}});
          localStorage.setItem('gurbani-reader:log-v1', JSON.stringify(ents));
          localStorage.setItem('gurbani-reader:v3-view', JSON.stringify({paath: {mode:'ang', ang: 196}}));
        }""")
        await pg.reload()
        await pg.wait_for_timeout(4500)   # the ring is now the app's own log buffer
        await pg.evaluate("""() => {
          // storage that throws QuotaExceededError for any write while
          // the store is 'full' (log writes exempt, so the shed can
          // persist its own truncation and the retry can land)
          const orig = Storage.prototype.setItem;
          window.__quotaOrig = orig;
          Storage.prototype.setItem = function(k, v){
            let total = 0; for(let i=0;i<localStorage.length;i++){ const kk = localStorage.key(i); total += kk.length + (localStorage.getItem(kk) || '').length; }
            if(k !== 'gurbani-reader:log-v1' && total > 28000){ const e = new Error('full'); e.name = 'QuotaExceededError'; throw e; }
            return orig.call(this, k, v);
          };
        }""")
        await pg.evaluate("() => window.__readerSync.core.setHead('paath:p1', {mode:'ang', item:205, idx:2, start:10.0, pv:null}, 'assign')")
        await pg.wait_for_timeout(2500)
        st = await pg.evaluate("""() => {
          const ring = JSON.parse(localStorage.getItem('gurbani-reader:log-v1') || '[]');
          const secs = JSON.parse(localStorage.getItem('gurbani-reader:v3-sections') || '{}');
          return { ring: ring.length, view: localStorage.getItem('gurbani-reader:v3-view'), head: secs['paath:p1'] ? secs['paath:p1'].item : null,
                   shed: ring.some(e => e.ev === 'store.quota.shed') };
        }""")
        check("R-quota: the shed truncates the log ring to its newest 200 first", 200 <= st["ring"] <= 215, st)
        check("R-quota: the view slice is dropped before the head write is retried", st["view"] is None, st)
        check("R-quota: after shedding, the sections write lands (a head is never the shed)", st["head"] == 205 and st["shed"] is True, st)
        await pg.evaluate("() => { Storage.prototype.setItem = window.__quotaOrig; }")
        await b.close()

        # ---------- R-reseed (row 78) ----------
        b, pg = await spage4(pw, seed=seed_base(head(196, 38, 1760000000000, 232.3), head(196, 38, 1760000000000, 232.3)))
        await inject_sec(pg, sec_rec(200, 9, 1760003600000, start=56.2))
        await pg.wait_for_timeout(3500)
        ch = await core_head(pg, "paath:p1")
        check("R-reseed setup: the cloud head is held locally", bool(ch and ch["item"] == 200), ch)
        # the cloud copy is LOST (doc deleted); sample the toast
        # through its visible window (it hides again by design).
        # The reseed toast is a CALM toast: at night the float queue
        # damps it by design (SS6), so pin the queue to day first --
        # the gate must not depend on the wall clock.
        await pg.evaluate("() => window.__floatQ._setNight(false)")
        await pg.evaluate("() => { delete window.__fakeDb.docs['uid-a']; window.__fakeNotify('uid-a'); }")
        toast_seen = ""
        for _ in range(60):   # the toast queues behind the head float by design; poll until it promotes
            await pg.wait_for_timeout(200)
            t = await pg.evaluate("() => document.getElementById('msgToast').textContent")
            if "restored your places" in t: toast_seen = t; break
            if t: toast_seen = t
        doc = await pg.evaluate("() => window.__fakeDb.docs['uid-a']") or {}
        srec = J(doc.get("sec_paath_p1"))
        entries = await log_entries(pg)
        check("R-reseed: the owner device republishes its full picture into the empty doc",
              bool(srec and srec["item"] == 200 and srec["idx"] == 9 and doc.get("rec_paaths")), doc and list(doc.keys()))
        check("R-reseed: sync.reseed is logged",
              any(e.get("ev") == "sync.reseed" and not (e.get("d") or {}).get("suppressed") for e in entries), None)
        check("R-reseed: one calm toast names what happened", "restored your places" in toast_seen, toast_seen)
        # the race: a second wipe, but the transaction sees records at commit -> suppressed
        txc0 = await pg.evaluate("() => window.__fakeDb.txCommits")
        await pg.evaluate("() => { window.__fakeDb.txGetDoc = function(){ return {sec_paath_p1: '{}', sec_paath_p1_at: 1, sec_paath_p1_by: 'dother'}; }; delete window.__fakeDb.docs['uid-a']; window.__fakeNotify('uid-a'); }")
        await pg.wait_for_timeout(4000)
        txc1 = await pg.evaluate("() => window.__fakeDb.txCommits")
        entries = await log_entries(pg)
        check("R-reseed: a reseed that loses the race is suppressed (logged) and the transaction writes nothing",
              any(e.get("ev") == "sync.reseed" and (e.get("d") or {}).get("suppressed") is True for e in entries) and txc1 == txc0, (txc0, txc1))
        await pg.evaluate("() => { window.__fakeDb.txGetDoc = null; }")
        await b.close()
        # an empty-store device never reseeds
        b, pg = await spage4(pw)
        await pg.wait_for_timeout(3000)
        entries = await log_entries(pg)
        txc = await pg.evaluate("() => window.__fakeDb.txCommits")
        check("R-reseed: an empty-store device adopts and never reseeds", txc == 0 and not any(e.get("ev") == "sync.reseed" for e in entries), txc)
        await b.close()

        # ---------- R-journalcap (row 79) ----------
        b, pg = await spage4(pw, seed=seed_base(head(196, 38, 1760000000000, 232.3), head(196, 38, 1760000000000, 232.3)))
        res = await pg.evaluate("""() => {
          const core = window.__readerSync.core;
          const banis = ['japji','jaap','tav','chaupai','anand','rehraas','sohila','sukhmani'];
          const secs = [];
          ['p1','p2','p3','p4'].forEach(id => secs.push(['paath:' + id, 'ang']));
          banis.forEach(id => secs.push(['bani:' + id, 'bani']));
          secs.push(['free', 'ang']);
          // 13 live sections x 45 moves = 585 entries > the old flat 400;
          // the formula cap is max(400, 40 x 13) = 520
          secs.forEach(([sec, mode], si) => {
            for(let i = 0; i < 45; i++)
              core.setHead(sec, {mode: mode, item: mode === 'bani' ? sec.slice(5) : 100 + si, idx: i, start: i, pv: null}, 'follow');
          });
          const j = JSON.parse(localStorage.getItem('gurbani-reader:v3-journal') || '{}');
          const depths = {}; let total = 0;
          for(const k in j){ depths[k] = j[k].length; total += j[k].length; }
          return { depths, total };
        }""")
        await pg.wait_for_timeout(2500)
        entries = await log_entries(pg)
        trims = [e for e in entries if e.get("ev") == "journal.trim"]
        check("R-journalcap: every live section keeps its floor of 10 under the formula cap",
              all(v >= 10 for v in res["depths"].values()) and len(res["depths"]) == 13, res["depths"])
        check("R-journalcap: the total respects the formula (<= 520), not the old flat 400",
              400 < res["total"] <= 520, res["total"])
        check("R-journalcap: the trim is witnessed with per-section depths (journal.trim)",
              len(trims) >= 1 and bool((trims[-1].get("d") or {}).get("depths")), len(trims))
        await b.close()

        # ---------- R-swapplay (row 80) ----------
        seed = {
            "gurbani-reader:paaths-v1": json.dumps({"list": [{"id": "p1", "name": "A Paath"}, {"id": "p2", "name": "Sehaj Paath ੨"}, {"id": "p3", "name": "Sehaj Paath ੩"}, {"id": "p4", "name": "Sehaj Paath ੪"}], "current": "p1"}),
            "gurbani-reader:ctx-p1": json.dumps({"glf": head(300, 7, 1760000000000)}),
            "gurbani-reader:mode-v1": "paath",
            "gurbani-reader:recent-v1": json.dumps({"world": "paath", "mode": "ang", "id": "p1", "ts": 1760000000000}),
            "gurbani-reader:focus-v1": json.dumps(head(300, 7, 1760000000000)),
        }
        b, pg = await spage4(pw, seed=seed)
        await pg.evaluate("() => { const a = document.querySelector('audio'); if(a){ a.play().catch(() => {}); } }")
        await pg.wait_for_timeout(2500)
        playing = await pg.evaluate("() => { const a = document.querySelector('audio'); return a ? !a.paused : null; }")
        check("R-swapplay setup: audio is playing under account A", playing is True, playing)
        bdoc_before = await pg.evaluate("() => window.__fakeDb.docs['uid-b'] || null")
        # switch accounts mid-playback, then force the old track to play again
        await pg.evaluate("() => { window.__fakeUser = {uid: 'uid-b', email: 'b@example.com'}; window.__authCb(window.__fakeUser); }")
        await pg.wait_for_timeout(2000)
        bsecs_before = await pg.evaluate("() => localStorage.getItem('gurbani-reader:v3-sections')")
        await pg.evaluate("() => { const a = document.querySelector('audio'); if(a){ a.play().catch(() => {}); } }")
        await pg.wait_for_timeout(3500)   # several follow ticks against the resumed element
        bsecs_after = await pg.evaluate("() => localStorage.getItem('gurbani-reader:v3-sections')")
        entries = await log_entries(pg)
        follow_moves = [e for e in entries if e.get("ev") == "head.move" and (e.get("d") or {}).get("reason") == "follow"]
        check("R-swapplay: a track resumed across the swap writes NOTHING into the incoming account's heads",
              bsecs_before == bsecs_after, None)
        await b.close()

        # ---------- R-legacyfloor (row 81) ----------
        b, pg = await spage4(pw, seed=seed_base(head(196, 38, 1760000000000, 232.3), head(196, 38, 1760000000000, 232.3)))
        await pg.evaluate("""() => { const d = window.__fakeDb.docs['uid-a'] = window.__fakeDb.docs['uid-a'] || {};
          d['rec_ctx_p1'] = JSON.stringify({glf: {mode:'ang', item: 999, idx: 1, start: 0, t: 0, ts: 1999999999000, pv: null}});
          d['rec_ctx_p1_at'] = 1900000099000; d['rec_ctx_p1_by'] = 'doldbuild';
          window.__fakeNotify('uid-a'); }""")
        await pg.wait_for_timeout(3500)
        ch = await core_head(pg, "paath:p1")
        check("R-legacyfloor: a rec_ctx_* delivery changes nothing at the floor", bool(ch and ch["item"] == 196 and ch["idx"] == 38), ch)
        await b.close()
        # the row's grep audit: the W5/W6 machinery is absent from the source
        src = open(_os.path.join(_os.environ.get("READER_DIR", "/home/hatch/workspace/gurbani-reader-repo"), "index.html"), encoding="utf-8").read()
        check("R-legacyfloor (grep): W5/W6 call sites absent from the shipped source (applyCtxWinner / handleCtxDelivery / store.adopt)",
              "applyCtxWinner" not in src and "handleCtxDelivery" not in src and "store.adopt" not in src, None)

        # ---------- R-nightperm (row 83): safety floats are never night-damped ----------
        b, pg = await spage4(pw, seed=seed_base(head(196, 38, 1760000000000, 232.3), head(196, 38, 1760000000000, 232.3)))
        await pg.evaluate("() => window.__floatQ._setNight(true)")
        # the FIRST permission transition is safety-class: it shows even at night
        await pg.evaluate("() => window.__readerSync.errClass('push', 'permission-denied')")
        await pg.wait_for_timeout(800)
        toast1 = await pg.evaluate("() => { const t = document.getElementById('msgToast'); return {show: t.classList.contains('show'), text: t.textContent}; }")
        check("R-nightperm: the permission-suspension float reaches the reader at night",
              toast1["show"] is True and "suspended" in toast1["text"], toast1)
        await pg.wait_for_timeout(3500)   # let it hide
        # the budget limit is safety-class too
        await pg.evaluate("() => window.__readerSync.errClass('push', 'resource-exhausted')")
        await pg.wait_for_timeout(800)
        toast2 = await pg.evaluate("() => { const t = document.getElementById('msgToast'); return {show: t.classList.contains('show'), text: t.textContent}; }")
        check("R-nightperm: the budget-limit float reaches the reader at night",
              toast2["show"] is True and "free limit" in toast2["text"], toast2)
        await b.close()

        # ---------- R-speeddomain (row 49) ----------
        # a device-local speed outside the standard ladder survives a
        # reload on THIS device (the local prefs path re-materialises
        # the option) and is never pushed anywhere (row 24 covers the
        # wire; this covers the local application)
        seed = seed_base(head(196, 38, 1760000000000, 232.3), head(196, 38, 1760000000000, 232.3))
        seed["gurbani-reader:speed-v1"] = "1.75"
        seed["gurbani-reader:advanced-v1"] = "0"
        b, pg = await spage4(pw, seed=seed)
        await pg.wait_for_timeout(2500)
        sv = await pg.evaluate("() => { const s = document.getElementById('speed'); return s ? {value: s.value, has175: !!s.querySelector('option[value=\"1.75\"]')} : null; }")
        check("R-speeddomain: a stored 1.75x on a standard-ladder device is re-materialised and selected after reload",
              bool(sv and sv["value"] == "1.75" and sv["has175"]), sv)
        await b.close()

        # ---------- coverage block: the retired test_sync.py properties ----------
        # C-note: a failed push surfaces in the Account note WITH its code
        b, pg = await spage4(pw, seed=seed_base(head(196, 38, 1760000000000, 232.3), head(196, 38, 1760000000000, 232.3)))
        await pg.evaluate("() => { window.__fakeDb.failNextSets = 50; window.__fakeDb.failCode = 'unavailable'; window.__readerSync.core.setHead('paath:p1', {mode:'ang', item:202, idx:1, start:0, pv:null}, 'assign'); }")
        note_txt = ""
        for _ in range(20):
            await pg.wait_for_timeout(500)
            note_txt = await pg.evaluate("() => document.getElementById('syncNote').textContent")
            if "unavailable" in note_txt: break
        check("C-note: a failed push surfaces in the Account note with the error code", "Couldn't sync (unavailable)" in note_txt, note_txt)
        await pg.evaluate("() => { window.__fakeDb.failNextSets = 0; }")
        await b.close()
        # C-republish + C-applyonce + C-p3 + C-latency
        b, pg = await spage4(pw, seed=seed_base(head(196, 38, 1760000000000, 232.3), head(196, 38, 1760000000000, 232.3)))
        await pg.evaluate("() => { const d = window.__fakeDb.docs['uid-a']; if(d){ delete d['rec_paaths']; } window.__fakeNotify('uid-a'); }")
        ok = False
        for _ in range(16):
            await pg.wait_for_timeout(500)
            doc = await pg.evaluate("() => window.__fakeDb.docs['uid-a']") or {}
            if doc.get("rec_paaths"): ok = True; break
        check("C-republish: a catalogue field deleted from the doc is re-published", ok, None)
        ac0 = await pg.evaluate("() => window.__applyCount || 0")
        now = await pg.evaluate("() => Date.now()")
        rec = sec_rec(222, 4, now + 60000, start=20.0)
        await inject_sec(pg, rec, field="sec_paath_p2")
        await pg.wait_for_timeout(2500)
        await inject_sec(pg, rec, field="sec_paath_p2")
        await pg.wait_for_timeout(2500)
        ac1 = await pg.evaluate("() => window.__applyCount || 0")
        check("C-applyonce: the same foreign record delivered twice applies exactly once", ac1 - ac0 == 1, (ac0, ac1))
        # latency: a head move reaches the doc on the dirty signal, not the reconcile tick
        t0 = time.time()
        await pg.evaluate("() => window.__readerSync.core.setHead('paath:p3', {mode:'ang', item:333, idx:2, start:0, pv:null}, 'assign')")
        ok = False
        for _ in range(12):
            await pg.wait_for_timeout(400)
            doc = await pg.evaluate("() => window.__fakeDb.docs['uid-a']") or {}
            r3 = J(doc.get("sec_paath_p3"))
            if r3 and r3["item"] == 333: ok = True; break
        check("C-p3/latency: a first-ever head for Paath 3 reaches the cloud on the push signal (<%ds)" % int(time.time() - t0 + 1), ok, None)
        await b.close()
        # C-library: the Library row for a non-current Paath shows the synced Ang
        b, pg = await spage4(pw, seed=seed_base(head(196, 38, 1760000000000, 232.3), head(196, 38, 1760000000000, 232.3)))
        now = await pg.evaluate("() => Date.now()")
        await inject_sec(pg, sec_rec(640, 5, now + 60000, start=20.0), field="sec_paath_p2")
        await pg.wait_for_timeout(3000)
        await pg.evaluate("() => document.getElementById('libraryBtn').click()")
        await pg.wait_for_timeout(600)
        await pg.evaluate("() => document.getElementById('libraryNav').click()")
        await pg.wait_for_timeout(600)
        row = await pg.evaluate("() => { const r = document.querySelector('[data-paath-row=\"p2\"] .paath-sub'); return r ? r.textContent : null; }")
        check("C-library: Library label for a non-current Paath shows the synced Ang (640)", bool(row and "੬੪੦" in row), row)
        await b.close()

    print("\n%d FAILURES" % len(fails) if fails else "\nALL PASS")
    return 1 if fails else 0

if __name__ == "__main__":
    sys.exit(asyncio.run(main()))
