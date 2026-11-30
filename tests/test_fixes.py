import asyncio, json, sys
import os as _os
sys.path.insert(0, _os.path.dirname(_os.path.abspath(__file__)))
from test_modes import route_fn, URL, LS, page
from playwright.async_api import async_playwright

def J(s): return json.loads(s) if s else None
fails = []
def check(name, cond, extra=""):
    print(("PASS " if cond else "FAIL ") + name + (" | " + str(extra) if extra else ""))
    if not cond: fails.append(name)

ANG165 = {"mode":"ang","id":None,"ang":165,"y":0,"t":100,"ts":1760000000000,
          "fl":{"item":165,"idx":20,"start":155.29,"src":"view"}}
GLF165 = {"mode":"ang","item":165,"idx":20,"start":155.29,"t":100,"ts":1760000000000,"pv":None}
SEEDED = [{"id":"p%d"%n,"name":"Sehaj Paath %d"%n} for n in (1,2,3,4)]

async def main():
    async with async_playwright() as pw:
        # ---- P1: fresh install naming ----
        b, pg = await page(pw)
        ls = await pg.evaluate(LS)
        pd = J(ls.get("gurbani-reader:paaths-v1"))
        check("P1 four trackers, Gurmukhi names", [x["name"] for x in pd["list"]] == ["Sehaj Paath ੧","Sehaj Paath ੨","Sehaj Paath ੩","Sehaj Paath ੪"], [x["name"] for x in pd["list"]])
        check("P1 current is p1", pd["current"] == "p1", pd["current"])
        check("P1 no defName stored", "defName" not in pd)
        check("P1 no ctx-default key", "gurbani-reader:ctx-default" not in ls)
        check("P1 fresh install lands in free mode", ls.get("gurbani-reader:mode-v1") == "free", ls.get("gurbani-reader:mode-v1"))
        await b.close()

        # ---- P2: legacy migration ----
        seed = {
          "gurbani-reader:paaths-v1": json.dumps({"list": SEEDED, "current": None, "defName": "Default"}),
          "gurbani-reader:ctx-default": json.dumps({"place": ANG165, "glf": GLF165}),
          "gurbani-reader:ctx-p2": json.dumps({"place": {"mode":"bani","id":"japji","ang":None,"y":0,"t":5,"fl":{"item":"japji","idx":5,"start":10,"src":"view"}}, "glf": None}),
          "gurbani-reader:last-v1": json.dumps(ANG165),
          "gurbani-reader:mode-v1": "paath",
        }
        b, pg = await page(pw, seed=seed)
        ls = await pg.evaluate(LS)
        pd = J(ls.get("gurbani-reader:paaths-v1"))
        check("P2 migration: current becomes p1", pd["current"] == "p1", pd["current"])
        check("P2 migration: defName dropped", "defName" not in pd)
        check("P2 migration: ctx-default removed", "gurbani-reader:ctx-default" not in ls)
        c1 = J(ls.get("gurbani-reader:ctx-p1"))
        check("P2 migration: default journey moved into p1", c1 and c1["glf"] and c1["glf"]["item"] == 165, c1 and c1["glf"])
        c2 = J(ls.get("gurbani-reader:ctx-p2"))
        check("P2 scrub: Bani place removed from p2 snapshot", c2 is None or not c2.get("place"), c2)
        check("P2 names normalised to Gurmukhi numerals", pd["list"][0]["name"] == "Sehaj Paath ੧", pd["list"][0]["name"])
        ctxp1_before = ls.get("gurbani-reader:ctx-p1")

        # ---- P3: opening a Bani leaves the Paath world untouched ----
        await pg.evaluate("() => document.getElementById('libraryBtn').click()")
        await pg.wait_for_timeout(500)
        await pg.evaluate("() => document.getElementById('libraryNav').click()")
        await pg.wait_for_timeout(300)
        await pg.evaluate("() => document.querySelector('[data-nitnem-head]').click()")
        await pg.wait_for_timeout(300)
        await pg.evaluate("() => document.querySelector('.bani-btn').click()")
        await pg.wait_for_timeout(4500)
        ls = await pg.evaluate(LS)
        check("P3 Bani opens in free mode", ls.get("gurbani-reader:mode-v1") == "free", ls.get("gurbani-reader:mode-v1"))
        check("P3 Japji rendered (385 lines)", await pg.evaluate("() => document.querySelectorAll('.line').length") == 385,
              await pg.evaluate("() => document.querySelectorAll('.line').length"))
        c1a = J(ls.get("gurbani-reader:ctx-p1"))
        check("P3 Paath snapshot still pure Ang 165 after Bani (no Nitnem leak)",
              c1a and c1a["glf"] and c1a["glf"]["item"] == 165 and c1a["glf"]["idx"] == 20
              and "bani" not in (ls.get("gurbani-reader:ctx-p1") or ""), c1a and c1a["glf"])
        check("P3 save/assign button hidden in Bani mode",
              await pg.evaluate("() => document.getElementById('saveBtn').style.display") == "none",
              await pg.evaluate("() => document.getElementById('saveBtn').style.display"))
        await pg.evaluate("() => document.getElementById('paathBtn').click()")
        await pg.wait_for_timeout(600)
        cur = await pg.evaluate("() => document.getElementById('paathPopCur').textContent")
        check("P3 popup header names Nitnem while reading a Bani", "Nitnem" in cur, cur)
        await pg.evaluate("() => document.querySelector('[data-pop-row=\"p1\"]').click()")
        await pg.wait_for_timeout(4500)
        ls = await pg.evaluate(LS)
        check("P3 back in Paath world on p1", ls.get("gurbani-reader:mode-v1") == "paath", ls.get("gurbani-reader:mode-v1"))
        last = J(ls.get("gurbani-reader:last-v1"))
        check("P3 Paath resumes at its Ang 165 place", last and last["fl"]["item"] == 165, last and last["fl"])
        await b.close()

        # ---- P4: assign rules + rename validation ----
        seed4 = {
          "gurbani-reader:paaths-v1": json.dumps({"list": [{"id":"p%d"%n,"name":"Sehaj Paath "+"੧੨੩੪"[n-1]} for n in (1,2,3,4)], "current": "p1"}),
          "gurbani-reader:detour-v1": json.dumps({"place": ANG165, "glf": GLF165}),
          "gurbani-reader:focus-v1": json.dumps(GLF165),
          "gurbani-reader:mode-v1": "free",
        }
        b, pg = await page(pw, seed=seed4)
        await pg.evaluate("() => document.getElementById('saveBtn').click()")
        await pg.wait_for_timeout(600)
        rows = await pg.evaluate("() => [...document.querySelectorAll('[data-pop-row]')].map(r => r.getAttribute('data-pop-row'))")
        check("P4 assign popup lists only real Paaths", rows == ["p1","p2","p3","p4"], rows)
        cur = await pg.evaluate("() => document.getElementById('paathPopCur').textContent")
        check("P4 assign header keeps context + instruction", "Default" in cur and "stay right here" in cur, cur)
        await pg.evaluate("() => document.querySelector('[data-pop-row=\"p3\"]').click()")
        await pg.wait_for_timeout(600)
        ls = await pg.evaluate(LS)
        c3 = J(ls.get("gurbani-reader:ctx-p3"))
        check("P4 assign from Ang writes p3 snapshot", c3 and c3["glf"] and c3["glf"]["item"] == 165, c3 and c3["glf"])
        # rename validation, via the Library list (first [data-paath-list])
        await pg.evaluate("() => document.getElementById('libraryBtn').click()")
        await pg.wait_for_timeout(400)
        await pg.evaluate("() => document.getElementById('libraryNav').click()")
        await pg.wait_for_timeout(300)
        await pg.evaluate("() => document.querySelector('[data-paath-head]').click()")
        await pg.wait_for_timeout(300)
        async def try_rename(val):
            await pg.evaluate("""() => {
              const list = document.querySelector('[data-paath-list]');
              const rows = list.querySelectorAll('[data-paath-row]');
              rows[1].querySelector('[data-paath-edit]').click();
            }""")
            await pg.wait_for_timeout(300)
            await pg.evaluate("""(v) => {
              const inp = document.querySelector('[data-paath-list] [data-paath-input]');
              inp.value = v; inp.dispatchEvent(new Event('input', {bubbles:true}));
              inp.closest('[data-paath-list]').querySelector('[data-paath-save]').click();
            }""", val)
            await pg.wait_for_timeout(300)
            ls2 = await pg.evaluate(LS)
            return J(ls2.get("gurbani-reader:paaths-v1"))["list"][1]["name"]
        check("P4 rename to 'Default' rejected", await try_rename("Default") == "Sehaj Paath ੨")
        check("P4 rename to a duplicate rejected", await try_rename("Sehaj Paath ੧") == "Sehaj Paath ੨")
        check("P4 normal rename works", await try_rename("My Paath") == "My Paath")
        await b.close()

        # ---- P5: sync meta bookkeeping while signed out (per-record design) ----
        # The redesign has NO client-clock stamping at all: the poll
        # stamps nothing, so boot/restore writes and signed-out edits
        # can never mint a "newer state" — ordering is the server's
        # alone. The meta carries only the writer id and, once signed
        # in, per-record baselines.
        b, pg = await page(pw)
        await pg.wait_for_timeout(3200)
        await pg.evaluate("() => localStorage.setItem('gurbani-reader:hlmode-v1', '\"word\"')")
        await pg.wait_for_timeout(3600)
        meta1 = J((await pg.evaluate(LS)).get("gurbani-reader:sync-v1"))
        check("P5 no localAt is ever stamped (client clocks decide nothing)", meta1 is not None and "localAt" not in meta1 and "keysJson" not in meta1, meta1)
        await pg.evaluate("() => localStorage.setItem('gurbani-reader:hlmode-v1', '\"sentence\"')")
        await pg.wait_for_timeout(3600)
        meta2 = J((await pg.evaluate(LS)).get("gurbani-reader:sync-v1"))
        check("P5 signed-out edits leave the sync meta untouched", meta2 == meta1, (meta1, meta2))
        check("P5 writer id exists and is stable across edits", bool(meta1 and meta1.get("cid") and meta2 and meta2.get("cid") == meta1.get("cid")), meta1 and meta1.get("cid"))
        await b.close()

        # ---- P6: desktop geometry ----
        from test_modes import browser
        for w, h, exp_main in ((1440, 900, 800), (1920, 1080, 840)):
            bb = await browser(pw)
            ctx = await bb.new_context(viewport={"width": w, "height": h})
            p6 = await ctx.new_page()
            # an ESTABLISHED profile: P6 measures desktop geometry,
            # and since row 95 a fresh device opens on the Library
            # by design -- its first screen is not P6's subject
            await p6.add_init_script("(() => { localStorage.setItem('gurbani-reader:paaths-v1', %s); })()" % json.dumps(json.dumps({"list": [{"id": "p1", "name": "Sehaj Paath ੧"}], "current": "p1"})))
            await p6.route("**/*", route_fn)
            await p6.goto(URL)
            await p6.wait_for_timeout(4000)
            mw = await p6.evaluate("() => document.querySelector('main').getBoundingClientRect().width")
            check(f"P6 main measure at {w}px", abs(mw - exp_main) < 2, mw)
            if w == 1440:
                mc0 = await p6.evaluate("() => { const r = document.querySelector('main').getBoundingClientRect(); return r.left + r.width / 2; }")
                await p6.evaluate("() => document.getElementById('libraryBtn').click()")
                await p6.wait_for_timeout(700)
                box = await p6.evaluate("() => { const r = document.querySelector('.sheet').getBoundingClientRect(); return {w: r.width, right: r.right, top: r.top, h: r.height}; }")
                check("P6 menu panel grows out of the right rail", abs(box["w"] - 280) < 2 and abs(box["right"] - 1372) < 2 and abs(box["top"] - 12) < 2 and box["h"] < 880, box)
                mc = await p6.evaluate("() => { const r = document.querySelector('main').getBoundingClientRect(); return r.left + r.width / 2; }")
                check("P6 the reading column NEVER moves for the dock (owner)", abs(mc - mc0) < 2, (mc0, mc))
            await bb.close()
        # phone regression
        bb = await browser(pw)
        ctx = await bb.new_context(viewport={"width": 390, "height": 844})
        p7 = await ctx.new_page()
        await p7.route("**/*", route_fn)
        await p7.goto(URL)
        await p7.wait_for_timeout(4000)
        await p7.evaluate("() => document.getElementById('libraryBtn').click()")
        await p7.wait_for_timeout(700)
        sw = await p7.evaluate("() => document.querySelector('.sheet').getBoundingClientRect().width")
        check("P6 phone sheet still full width", abs(sw - 390) < 2, sw)
        await bb.close()

        # ---- P7: a rename in the switcher shows identically in the Library (A6) ----
        b, pg = await page(pw, seed=seed4)
        await pg.evaluate("() => document.getElementById('pagerCur').click()")
        await pg.wait_for_timeout(500)
        await pg.evaluate("() => document.querySelectorAll('[data-paath-head]')[1].click()")
        await pg.wait_for_timeout(300)
        await pg.evaluate("""() => {
          const list = document.querySelectorAll('[data-paath-list]')[1];
          list.querySelectorAll('[data-paath-row]')[1].querySelector('[data-paath-edit]').click();
        }""")
        await pg.wait_for_timeout(300)
        await pg.evaluate("""() => {
          const list = document.querySelectorAll('[data-paath-list]')[1];
          const inp = list.querySelector('[data-paath-input]');
          inp.value = "Switcher Name";
          list.querySelector('[data-paath-save]').click();
        }""")
        await pg.wait_for_timeout(300)
        await pg.evaluate("() => document.getElementById('libraryBtn').click()")
        await pg.wait_for_timeout(400)
        await pg.evaluate("() => document.getElementById('libraryNav').click()")
        await pg.wait_for_timeout(300)
        lib_name = await pg.evaluate("""() => {
          const list = document.querySelectorAll('[data-paath-list]')[0];
          return list.querySelectorAll('[data-paath-row]')[1].querySelector('.paath-name').textContent;
        }""")
        check("P7 rename in switcher reflects in Library", lib_name == "Switcher Name", lib_name)
        await b.close()

        # ---- P8: assign header shows the pankti it will set (B7) ----
        b, pg = await page(pw, seed=seed4)
        await pg.evaluate("() => document.getElementById('saveBtn').click()")
        await pg.wait_for_timeout(600)
        cur = await pg.evaluate("() => document.getElementById('paathPopCur').textContent")
        check("P8 assign header names the captured pankti (dandi kept)", "॥" in cur, cur)
        await b.close()

        # ---- P9: migration matrix ----
        # (i) renamed + STARTED p1 (Ang 185) and a started ctx-default:
        # the journey goes to a NEW tracker; the renamed Paath is untouched.
        custom185 = {"mode":"ang","id":None,"ang":185,"y":0,"t":42,"ts":1760000000000,"fl":{"item":185,"idx":10,"start":90.0,"src":"view"}}
        seed9 = {
          "gurbani-reader:paaths-v1": json.dumps({"list": [{"id":"p1","name":"ਧੰਨ ਧੰਨ ਸ੍ਰੀ ਗੁਰੂ ਨਾਨਕ ਦੇਵ ਸਾਹਿਬ ਜੀ"},{"id":"p2","name":"Sehaj Paath ੨"}], "current": "p1", "defName": "Default"}),
          "gurbani-reader:ctx-p1": json.dumps({"place": custom185, "glf": None}),
          "gurbani-reader:ctx-default": json.dumps({"place": ANG165, "glf": GLF165}),
          "gurbani-reader:last-v1": json.dumps(custom185),
          "gurbani-reader:mode-v1": "paath",
        }
        b, pg = await page(pw, seed=seed9)
        ls = await pg.evaluate(LS)
        pd9 = J(ls.get("gurbani-reader:paaths-v1"))
        check("P9 renamed started p1 keeps its name", pd9["list"][0]["name"] == "ਧੰਨ ਧੰਨ ਸ੍ਰੀ ਗੁਰੂ ਨਾਨਕ ਦੇਵ ਸਾਹਿਬ ਜੀ", pd9["list"][0]["name"])
        c1_9 = J(ls.get("gurbani-reader:ctx-p1"))
        check("P9 renamed p1 keeps its own head (Ang 185), fold never touched it", bool(c1_9 and c1_9["glf"] and c1_9["glf"]["item"] == 185 and not c1_9.get("place")), c1_9)
        check("P9 default journey landed in a new tracker", len(pd9["list"]) == 3 and pd9["list"][2]["name"].startswith("Sehaj Paath"), [x["name"] for x in pd9["list"]])
        newctx = J(ls.get("gurbani-reader:ctx-" + pd9["list"][2]["id"])) if len(pd9["list"]) == 3 else None
        check("P9 new tracker holds the folded journey (Ang 165)", bool(newctx and newctx["glf"] and newctx["glf"]["item"] == 165), newctx and newctx["glf"])
        await b.close()
        # (ii) renamed but UNSTARTED p1 + a real defName: name preserved,
        # journey goes to a new tracker carrying the defName.
        seed9b = {
          "gurbani-reader:paaths-v1": json.dumps({"list": [{"id":"p1","name":"My Renamed Paath"},{"id":"p2","name":"Sehaj Paath ੨"}], "current": "p1", "defName": "Old Journey"}),
          "gurbani-reader:ctx-default": json.dumps({"place": ANG165, "glf": GLF165}),
          "gurbani-reader:last-v1": json.dumps(ANG165),
          "gurbani-reader:mode-v1": "paath",
        }
        b, pg = await page(pw, seed=seed9b)
        ls = await pg.evaluate(LS)
        pd9b = J(ls.get("gurbani-reader:paaths-v1"))
        check("P9 renamed unstarted p1 keeps its name (no defName overwrite)", pd9b["list"][0]["name"] == "My Renamed Paath", pd9b["list"][0]["name"])
        check("P9 journey went to a new tracker named by defName", len(pd9b["list"]) == 3 and pd9b["list"][2]["name"] == "Old Journey", [x["name"] for x in pd9b["list"]])
        check("P9 unstarted p1 got no ctx from the fold", ls.get("gurbani-reader:ctx-p1") is None, ls.get("gurbani-reader:ctx-p1"))
        await b.close()
        # (iii) Bani glf scrubbed from a snapshot (P2 only seeded a Bani place)
        seed9c = {
          "gurbani-reader:paaths-v1": json.dumps({"list": [{"id":"p1","name":"Sehaj Paath ੧"}], "current": "p1"}),
          "gurbani-reader:ctx-p1": json.dumps({"place": ANG165, "glf": {"mode":"bani","item":"japji","idx":3,"start":5,"t":2,"ts":1,"pv":None}}),
          "gurbani-reader:last-v1": json.dumps(ANG165),
          "gurbani-reader:mode-v1": "paath",
        }
        b, pg = await page(pw, seed=seed9c)
        ls = await pg.evaluate(LS)
        c9 = J(ls.get("gurbani-reader:ctx-p1"))
        check("P9 Bani glf scrubbed, Ang journey kept as the head (no place stored)", bool(c9 and c9["glf"] and c9["glf"]["item"] == 165 and not c9.get("place")), c9)
        await b.close()

        # ---- P10: rename boundaries ----
        b, pg = await page(pw, seed=seed4)
        await pg.evaluate("() => document.getElementById('libraryBtn').click()")
        await pg.wait_for_timeout(400)
        await pg.evaluate("() => document.getElementById('libraryNav').click()")
        await pg.wait_for_timeout(300)
        await pg.evaluate("() => document.querySelector('[data-paath-head]').click()")
        await pg.wait_for_timeout(300)
        async def try_rename2(val):
            await pg.evaluate("""() => {
              const list = document.querySelector('[data-paath-list]');
              list.querySelectorAll('[data-paath-row]')[1].querySelector('[data-paath-edit]').click();
            }""")
            await pg.wait_for_timeout(300)
            await pg.evaluate("""(v) => {
              const inp = document.querySelector('[data-paath-list] [data-paath-input]');
              inp.value = v; inp.dispatchEvent(new Event('input', {bubbles:true}));
              inp.closest('[data-paath-list]').querySelector('[data-paath-save]').click();
            }""", val)
            await pg.wait_for_timeout(300)
            ls2 = await pg.evaluate(LS)
            return J(ls2.get("gurbani-reader:paaths-v1"))["list"][1]["name"]
        check("P10 rename ' Default ' (padded) rejected", await try_rename2(" Default ") == "Sehaj Paath ੨")
        check("P10 rename 'Sehaj Paath 1' (Latin digits = ੧ after load) rejected as duplicate", await try_rename2("Sehaj Paath 1") == "Sehaj Paath ੨")
        check("P10 rename whitespace-only rejected", await try_rename2("   ") == "Sehaj Paath ੨")
        toast10 = await pg.evaluate("() => document.getElementById('msgToast').textContent")
        check("P10 empty rename explains itself", "empty" in toast10, toast10)
        check("P10 rename of exactly 40 chars works", await try_rename2("A" * 40) == "A" * 40)
        check("P10 rename of 41 chars rejected", await try_rename2("B" * 41) == "A" * 40)
        await b.close()

        # ---- P11: assign to the CURRENT Paath from free mode, then go there ----
        seed11 = dict(seed4)
        seed11["gurbani-reader:ctx-p1"] = json.dumps({"place": {"mode":"ang","id":None,"ang":100,"y":0,"t":10,"ts":1760000000000,"fl":{"item":100,"idx":5,"start":50.0,"src":"view"}}, "glf": None})
        b, pg = await page(pw, seed=seed11)
        await pg.evaluate("() => document.getElementById('saveBtn').click()")
        await pg.wait_for_timeout(600)
        await pg.evaluate("() => document.querySelector('[data-pop-row=\"p1\"]').click()")
        await pg.wait_for_timeout(600)
        ls = await pg.evaluate(LS)
        c11 = J(ls.get("gurbani-reader:ctx-p1"))
        check("P11 assign to current Paath rewrote its snapshot to Ang 165", bool(c11 and c11["glf"] and c11["glf"]["item"] == 165), c11 and c11["glf"])
        # switch AWAY first: the snapshot must survive (no stale overwrite)
        await pg.evaluate("() => document.getElementById('paathBtn').click()")
        await pg.wait_for_timeout(500)
        await pg.evaluate("() => document.querySelector('[data-pop-row=\"p2\"]').click()")
        await pg.wait_for_timeout(4000)
        ls = await pg.evaluate(LS)
        c11b = J(ls.get("gurbani-reader:ctx-p1"))
        check("P11 assigned snapshot survives switching away first", bool(c11b and c11b["glf"] and c11b["glf"]["item"] == 165), c11b and c11b["glf"])
        # now go to p1: lands on the assigned pankti
        await pg.evaluate("() => document.getElementById('paathBtn').click()")
        await pg.wait_for_timeout(500)
        await pg.evaluate("() => document.querySelector('[data-pop-row=\"p1\"]').click()")
        await pg.wait_for_timeout(4000)
        ls = await pg.evaluate(LS)
        last11 = J(ls.get("gurbani-reader:last-v1"))
        check("P11 going to the current Paath lands on the assigned pankti", ls.get("gurbani-reader:mode-v1") == "paath" and bool(last11 and last11["fl"]["item"] == 165), (ls.get("gurbani-reader:mode-v1"), last11 and last11["fl"]))
        await b.close()

        # ---- P12: sync decision helpers (pure, exposed for tests) ----
        b, pg = await page(pw)
        helpers = await pg.evaluate("""() => {
          const h = window.__readerSync; if(!h) return null;
          const rich = { "gurbani-reader:ctx-p1": JSON.stringify({place:{mode:"ang",ang:300,ts:5000}, glf:null}),
                         "gurbani-reader:last-v1": JSON.stringify({mode:"ang",ang:300,ts:4000}) };
          const fresh = { "gurbani-reader:last-v1": JSON.stringify({mode:"bani",t:0,ts:1000}) };
          return { tsRich: h.placeTsOf(rich), tsFresh: h.placeTsOf(fresh),
                   richIsRich: h.keysRich(rich), freshPristine: h.keysPristine(fresh), richPristine: h.keysPristine(rich) };
        }""")
        check("P12 sync helpers exposed", helpers is not None)
        if helpers:
            check("P12 placeTsOf reads ctx snapshots too", helpers["tsRich"] == 5000, helpers)
            check("P12 richness guards classify correctly", helpers["richIsRich"] is True and helpers["freshPristine"] is True and helpers["richPristine"] is False, helpers)
        await b.close()

        # ---- P13: toast + hint + list-current UI batch (phone) ----
        b, pg = await page(pw, seed=seed4)
        ui = await pg.evaluate("""() => {
          const list = document.querySelector('[data-paath-list]');
          const currents = list.querySelectorAll('.paath-row.current');
          const mt = document.getElementById('msgToast'), pv = document.getElementById('pvToast');
          const cs = getComputedStyle(mt);
          const scrim = document.querySelector('.scrim');
          const np = document.querySelector('.now-playing');
          const small = np.querySelector('small'), title = np.querySelector('.np-title');
          return {
            nCurrents: currents.length,
            currentIsFree: currents.length === 1 && currents[0].classList.contains('paath-free'),
            toastSeparate: !!mt && !!pv && mt !== pv,
            toastWraps: cs.whiteSpace === 'normal',
            toastAboveScrim: parseInt(cs.zIndex) > parseInt(getComputedStyle(scrim).zIndex),
            hintVisiblePhone: getComputedStyle(small).display !== 'none' && small.getBoundingClientRect().width > 0,
            titleHiddenPhone: getComputedStyle(title).display === 'none'
          };
        }""")
        check("P13 free mode: exactly one current row in the list, and it is the Default row", ui["nCurrents"] == 1 and ui["currentIsFree"], ui)
        check("P13 messages have their own wrapping toast above the scrim", ui["toastSeparate"] and ui["toastWraps"] and ui["toastAboveScrim"], ui)
        check("P13 double-tap hint visible on phone, title yielded", ui["hintVisiblePhone"] and ui["titleHiddenPhone"], ui)
        await b.close()

        # ---- P14: speed persists across reload ----
        b, pg = await page(pw)
        await pg.evaluate("""() => { const s = document.getElementById('speed'); s.value = '1.5'; s.dispatchEvent(new Event('change', {bubbles:true})); }""")
        await pg.wait_for_timeout(400)
        await pg.reload()
        await pg.wait_for_timeout(4000)
        sp = await pg.evaluate("() => document.getElementById('speed').value")
        check("P14 chosen speed survives reload", sp == "1.5", sp)
        await b.close()

        # ---- P15: geometry boundaries ----
        from test_modes import browser as _browser
        for w, h, exp_main in ((900, 800, 700), (1024, 800, 592), (1600, 900, 840)):  # 1024 landscape: the measure narrows by design so the side rails never touch the text (owner, Nov 25)
            bb = await _browser(pw)
            ctx = await bb.new_context(viewport={"width": w, "height": h})
            p15 = await ctx.new_page()
            await p15.route("**/*", route_fn)
            await p15.goto(URL)
            await p15.wait_for_timeout(4000)
            mw = await p15.evaluate("() => document.querySelector('main').getBoundingClientRect().width")
            check(f"P15 main measure at {w}px", abs(mw - exp_main) < 2, mw)
            await bb.close()
        # landscape phones: touch targets stay >= 44px despite the slim-chrome block
        bb = await _browser(pw)
        ctx = await bb.new_context(viewport={"width": 844, "height": 390})
        pl15 = await ctx.new_page()
        await pl15.route("**/*", route_fn)
        await pl15.goto(URL)
        await pl15.wait_for_timeout(4000)
        # measure the pill SHOWN: at rest the unit sits at scale(.94)
        # (its entrance state), which shrinks the rect of a chevron
        # that is a full 38px whenever it can actually be tapped
        await pl15.evaluate("() => document.getElementById('angUnit').classList.add('show')")
        await pl15.wait_for_timeout(600)
        boxes = await pl15.evaluate("""() => {
          const g = s => { const el = document.querySelector(s); if(!el) return null; const r = el.getBoundingClientRect(); return Math.min(r.width, r.height); };
          return { pagerGone: getComputedStyle(document.querySelector('.pager')).display === 'none', pillPrev: g('#angPrevPill'), play: g('.play-btn'), skip: g('.skip-btn') };
        }""")
        # owner, Nov 26: the side bar carries no Ang switcher — the pill is it
        check("P15 landscape: no pager in the side bar", boxes["pagerGone"] is True, boxes)
        check("P15 landscape touch targets >= 44px", all(boxes[k] is not None and boxes[k] >= 43.5 for k in ("play", "skip")) and boxes["pillPrev"] is not None and boxes["pillPrev"] >= 37.5, boxes)  # pill chevrons are 38px by the owner-approved pill design
        await bb.close()

        # ---- P16: the Recenter held mark lives only while idle ----
        b, pg = await page(pw, seed=seed4)
        await pg.mouse.move(200, 400)
        await pg.mouse.wheel(0, 3000)
        await pg.wait_for_timeout(1200)
        shown = await pg.evaluate("() => document.getElementById('recenterBtn').classList.contains('show')")
        check("P16 Recenter offers itself after scrolling away", shown)
        await pg.click("#recenterBtn")
        await pg.wait_for_timeout(1600)
        mark = await pg.evaluate("() => { const el = document.querySelector('.line.lite'); return el ? Number(el.getAttribute('data-li')) : -1; }")
        check("P16 Recenter landing leaves the held mark", mark >= 0, mark)
        # playback starts from another pankti -> the mark must be gone
        await pg.evaluate("""(markLi) => {
          const ln = document.querySelector('.line[data-li="' + (markLi + 6) + '"]');
          const w = ln && ln.querySelector('.w');
          if(w){ w.dispatchEvent(new PointerEvent('pointerdown', {bubbles:true})); w.dispatchEvent(new PointerEvent('pointerup', {bubbles:true})); }
        }""", mark)
        await pg.wait_for_timeout(350)
        await pg.evaluate("""(markLi) => {
          const ln = document.querySelector('.line[data-li="' + (markLi + 6) + '"]');
          const w = ln && ln.querySelector('.w');
          if(w){ w.dispatchEvent(new PointerEvent('pointerdown', {bubbles:true})); w.dispatchEvent(new PointerEvent('pointerup', {bubbles:true})); }
        }""", mark)
        await pg.wait_for_timeout(1800)
        mark2 = await pg.evaluate("() => { const el = document.querySelector('.line.lite'); return el ? Number(el.getAttribute('data-li')) : -1; }")
        playing = await pg.evaluate("() => { const a = document.getElementById('audio'); return a && !a.paused; }")
        check("P16 playback from another pankti clears the held mark", mark2 == -1, (mark, mark2, playing))
        await b.close()

        # ---- R-storagebytes (row 89): the aggregate byte budget is measured, and its shed fires from the budget ----
        b, pg = await page(pw)
        core = "() => window.__readerSync.core"
        lb0 = await pg.evaluate("() => window.__readerSync.core.lsBytes()")
        check("R-storagebytes lsBytes() reports the aggregate", isinstance(lb0, int) and lb0 > 0, lb0)
        big = "x" * 400000
        secs = ["paath:p1", "paath:p2", "paath:p3", "paath:p4", "free", "bani:japji", "bani:jaap", "bani:chaupai", "bani:anand", "bani:rehraas", "bani:sohila", "bani:sukhmani", "bani:tavprasad"]
        for i, s in enumerate(secs):
            mode = "bani" if s.startswith("bani:") else "ang"
            item = s.split(":")[1] if s.startswith("bani:") else 5
            await pg.evaluate("""(args) => { window.__readerSync.core.setHead(args[0], {mode: args[1], item: args[2], idx: 1, start: 0, pv: args[3]}, 'assign'); }""",
                              [s, mode, item, big])
        lb1 = await pg.evaluate("() => window.__readerSync.core.lsBytes()")
        check("R-storagebytes lsBytes tracks slice growth", lb1 > lb0 + 3000000, (lb0, lb1))
        shed = None
        for _ in range(20):
            ls = await pg.evaluate(LS)
            entries = J(ls.get("gurbani-reader:log-v1")) or []
            shed = [e for e in entries if e.get("ev") == "store.budget.shed"]
            if shed: break
            await pg.wait_for_timeout(400)
        check("R-storagebytes the budget shed fires from the aggregate budget (platform nowhere near throwing)", bool(shed), shed[:1])
        got = await pg.evaluate("() => { const r = window.__readerSync.core.get('paath:p1'); return r ? r.item : null; }")
        check("R-storagebytes a sections write still lands after the shed", got == 5, got)
        await b.close()

        # ---- R-export (row 93): the record file carries the whole picture, and RESTORE round-trips it ----
        b, pg = await page(pw)
        await pg.evaluate("""() => {
          const c = window.__readerSync.core;
          c.setHead('paath:p1', {mode: 'ang', item: 210, idx: 5, start: 30, pv: null}, 'assign');
          c.setHead('bani:japji', {mode: 'bani', item: 'japji', idx: 12, start: 100, pv: null}, 'assign');
          c.dispatch({type: 'SECTION_DELETE', section: 'paath:p2'});
        }""")
        exp = await pg.evaluate("() => window.__readerSync.exportRecord()")
        check("R-export the file is a Reader record carrying heads, catalogue and tombstones",
              bool(exp and exp.get("kind") == "gurbani-reader-record" and (exp.get("sections") or {}).get("paath:p1", {}).get("idx") == 5
                   and "p2" in (exp.get("deleted") or {}) and len((exp.get("catalogue") or {}).get("list") or []) >= 3),
              exp and {k: (len(v) if isinstance(v, (list, dict)) else v) for k, v in exp.items()})
        await pg.evaluate("() => localStorage.clear()")
        await pg.reload(); await pg.wait_for_timeout(4000)
        res = await pg.evaluate("(exp) => window.__readerSync.core.dispatch({type: 'RESTORE', file: exp})", exp)
        h1 = await pg.evaluate("() => { const r = window.__readerSync.core.get('paath:p1'); return r ? {item: r.item, idx: r.idx} : null; }")
        hb = await pg.evaluate("() => { const r = window.__readerSync.core.get('bani:japji'); return r ? {idx: r.idx} : null; }")
        tomb = await pg.evaluate("() => window.__readerSync.core.tombstoneOf('paath:p2')")
        check("R-export restore applies the file's heads", bool(res and res.get("ok") and h1 and h1["item"] == 210 and h1["idx"] == 5 and hb and hb["idx"] == 12), (res, h1, hb))
        check("R-export the tombstone set survives the round trip", bool(tomb), tomb)
        await pg.evaluate("() => window.__readerSync.core.setHead('paath:p2', {mode: 'ang', item: 9, idx: 1, start: 0, pv: null}, 'assign')")
        h2 = await pg.evaluate("() => window.__readerSync.core.get('paath:p2')")
        check("R-export a deleted Paath stays deleted after restore (no resurrection)", h2 is None, h2)
        res2 = await pg.evaluate("() => window.__readerSync.core.dispatch({type: 'RESTORE', file: {kind: 'something-else', sections: {}}})")
        h1b = await pg.evaluate("() => { const r = window.__readerSync.core.get('paath:p1'); return r ? r.idx : null; }")
        check("R-export an invalid file applies nothing", bool(res2 and not res2.get("ok") and h1b == 5), (res2, h1b))
        await b.close()

        # ---- R-logshare (row 94): the share-safe tier hides identifiers, keeps intervals; the full tier is unchanged ----
        import re as _re
        from datetime import datetime as _dt
        seedlog = [
            {"t": 1760000000000, "sid": "s1", "lv": "info", "ev": "sync.push", "d": {"dev": "dSECRET123", "n": 1}},
            {"t": 1760000060000, "sid": "s1", "lv": "info", "ev": "sync.push", "d": {"dev": "dSECRET123", "n": 2}},
            {"t": 1760000120000, "sid": "s1", "lv": "info", "ev": "app.boot", "d": {"ua": "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36", "v": "test"}},
        ]
        b, pg = await page(pw, seed={"gurbani-reader:log-v1": json.dumps(seedlog)})
        safe = await pg.evaluate("() => window.__readerLogSafe()")
        check("R-logshare the safe tier contains no raw device id", "dSECRET123" not in safe)
        check("R-logshare the safe tier pseudonymises consistently within the file", "device-1" in safe, safe[:200])
        check("R-logshare the safe tier drops the UA to its platform class", "Mozilla/5.0" not in safe and "Chrome · Linux" in safe)
        ts = _re.findall(r"(\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}) \[s1\] INFO sync\.push", safe)
        diffs = []
        if len(ts) >= 2:
            fmt = "%Y-%m-%d %H:%M:%S"
            diffs = [(_dt.strptime(ts[i + 1], fmt) - _dt.strptime(ts[i], fmt)).total_seconds() for i in range(len(ts) - 1)]
        check("R-logshare relative intervals are preserved under the one constant offset", diffs == [60.0], (ts, diffs))
        await pg.evaluate("() => document.getElementById('logBtn').click()")
        await pg.wait_for_timeout(600)
        full = await pg.evaluate("() => document.getElementById('logText').textContent")
        check("R-logshare the on-device full view is unchanged in structure (raw ids present)", "dSECRET123" in full)
        await b.close()

        # ---- R-privatenote (row 99): the current-boot ephemeral judgement ----
        b, pg = await page(pw)
        st = await pg.evaluate("() => window.__readerStorageJudge.state")
        check("R-privatenote a normal first boot judges durable and shows nothing", bool(st and st.get("ephemeral") is False), st)
        st2 = await pg.evaluate("""() => { const j = window.__readerStorageJudge; j._set = {probeOk: true, persisted: false, quota: 40 * 1024 * 1024}; j.rerun(); return j.state; }""")
        notes = await pg.evaluate("() => { const el = document.getElementById('libNotes'); return el ? el.textContent : ''; }")
        check("R-privatenote ephemeral signals judge THIS boot ephemeral, with the won't-keep note on this visit",
              bool(st2 and st2.get("ephemeral") is True and "won't keep your places" in notes), (st2, notes[:120]))
        st3 = await pg.evaluate("""() => { const j = window.__readerStorageJudge; j._set = {probeOk: false, persisted: null, quota: 0}; j.rerun(); return j.state; }""")
        check("R-privatenote a failed storage probe also judges ephemeral", bool(st3 and st3.get("ephemeral") is True and st3.get("why") == "probe"), st3)
        await b.close()

    print("\nRESULT:", "ALL PASS" if not fails else "FAILURES: " + ", ".join(fails))
    sys.exit(1 if fails else 0)

asyncio.run(main())
