import asyncio, json, re, sys, os, time
import os as _os
sys.path.insert(0, _os.path.dirname(_os.path.abspath(__file__)))
from test_modes import browser, URL, LS, CH, JAPJI, V2, SILENT
from playwright.async_api import async_playwright

# DESIGN-FINAL implementation-release suite (build floor 2026-11-29-v4.0).
# Covers the matrix rows whose mechanisms are NEW in DESIGN-FINAL and
# have no pre-floor home: SS2.1 settings scope (row 24), the SS2.7
# playback lease (stream classification, takeover, stale, partition),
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

        # ---------- R-lease-takeover / stale / take (SS2.7) ----------
        b, pg = await spage4(pw, seed=seed_base(head(196, 38, 1760000000000, 232.3), head(196, 38, 1760000000000, 232.3)))
        now = await pg.evaluate("() => Date.now()")
        await pg.evaluate("""(now) => { const d = window.__fakeDb.presDocs['uid-a'] = window.__fakeDb.presDocs['uid-a'] || {};
          d['p_dphone'] = {playing: true, section: 'paath:p1', item: 200, idx: 9, name: 'Chrome - Android', at: now, build: '2026-11-29-v4.0'};
          window.__fakePresNotify('uid-a'); }""", now)
        await pg.wait_for_timeout(2500)
        await pg.evaluate("() => window.__readerSync.leasePlay('paath:p1')")
        await pg.wait_for_timeout(2500)
        pres = await pg.evaluate("() => window.__fakeDb.presDocs['uid-a']") or {}
        stop = pres.get("s_dphone")
        mycid = await pg.evaluate("() => { const m = JSON.parse(localStorage.getItem('gurbani-reader:sync-v1') || '{}'); return m.cid; }")
        entries = await log_entries(pg)
        check("R-lease-takeover: pressing play stops the live holder BY CID on the presence doc",
              bool(stop and stop.get("by") == mycid and stop.get("section") == "paath:p1"), stop)
        check("R-lease-takeover: the takeover is logged (sync.lease takeover)",
              any(e.get("ev") == "sync.lease" and (e.get("d") or {}).get("event") == "takeover" for e in entries), None)
        # stale claim: the holder's entry is older than the window
        await pg.evaluate("""(now) => { const d = window.__fakeDb.presDocs['uid-a'];
          d['p_dphone'] = {playing: true, section: 'paath:p1', item: 200, idx: 9, name: 'Chrome - Android', at: now - 200000, build: '2026-11-29-v4.0'};
          delete d['s_dphone'];
          window.__fakePresNotify('uid-a'); }""", now)
        await pg.wait_for_timeout(2000)
        await pg.evaluate("() => { window.__readerSync.leasePlay('paath:p2'); }")   # different section first: resets myPres playing state for p1 purposes
        await pg.evaluate("() => window.__readerSync.leasePlay('paath:p1')")
        await pg.wait_for_timeout(2000)
        pres = await pg.evaluate("() => window.__fakeDb.presDocs['uid-a']") or {}
        entries = await log_entries(pg)
        check("R-lease-stale: a stale claim is NOT stopped (no s_ field) and the take is logged as stale",
              "s_dphone" not in pres and any(e.get("ev") == "sync.lease" and (e.get("d") or {}).get("event") == "stale" for e in entries), list(pres.keys()))
        await b.close()

        # partition: no presence data at all -- pressing play is a plain take, nothing is stopped
        b, pg = await spage4(pw, seed=seed_base(head(196, 38, 1760000000000, 232.3), head(196, 38, 1760000000000, 232.3)))
        await pg.evaluate("() => window.__readerSync.leasePlay('paath:p1')")
        await pg.wait_for_timeout(2000)
        pres = await pg.evaluate("() => window.__fakeDb.presDocs['uid-a']") or {}
        entries = await log_entries(pg)
        check("R-lease-partition: with the holder partitioned away, play is a take and no stop is written",
              not any(k.startswith("s_") for k in pres.keys()) and any(e.get("ev") == "sync.lease" and (e.get("d") or {}).get("event") == "take" for e in entries), list(pres.keys()))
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
