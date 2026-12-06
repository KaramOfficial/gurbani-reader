import asyncio, re, json, os, sys
from playwright.async_api import async_playwright
FX = os.environ.get("READER_FX", os.path.join(os.path.dirname(os.path.abspath(__file__)), "fixtures"))
READER_DIR = os.environ.get("READER_DIR", os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
CH = { n: open(f"{FX}/chunk-{n}.json","rb").read() for n in ["1-100","101-200","201-300","301-400"] }
JAPJI = open(f"{FX}/japji.json","rb").read(); V2 = open(f"{FX}/ang1.v2.json","rb").read(); SILENT = open(f"{FX}/silent.mp3","rb").read()
async def route_fn(route):
    u = route.request.url
    m = re.search(r"chunk-(\d+-\d+)\.json", u)
    if m and m.group(1) in CH: await route.fulfill(status=200, content_type="application/json", headers={"Access-Control-Allow-Origin": "*"}, body=CH[m.group(1)]); return
    if "japji_sahib.json" in u: await route.fulfill(status=200, content_type="application/json", headers={"Access-Control-Allow-Origin": "*"}, body=JAPJI); return
    if re.search(r"ang\d+\.v2\.json", u): await route.fulfill(status=200, content_type="application/json", headers={"Access-Control-Allow-Origin": "*"}, body=V2); return
    if "firebasejs" in u:
        rel = u.split("firebasejs/")[1].split("?")[0]; fp = f"{READER_DIR}/firebasejs/{rel}"
        if os.path.isfile(fp): await route.fulfill(status=200, content_type="application/javascript", body=open(fp,"rb").read()); return
        await route.fulfill(status=404, body=b""); return
    if u.endswith(".mp3"): await route.fulfill(status=200, headers={"Accept-Ranges": "bytes"}, content_type="audio/mpeg", body=SILENT); return
    if u.startswith("https://fonts.g"): await route.abort(); return
    await route.continue_()
URL = f"file://{READER_DIR}/index.html"
async def browser(pw):
    return await pw.chromium.launch(args=["--no-sandbox","--disable-gpu","--disable-dev-shm-usage","--single-process","--no-zygote"])
async def page(pw, seed=None, url=URL):
    b = await browser(pw)
    ctx = await b.new_context(viewport={"width":412,"height":880})
    pg = await ctx.new_page()
    if seed:
        await pg.add_init_script("(() => { const s = %s; for (const k in s) localStorage.setItem(k, s[k]); })()" % json.dumps(seed))
    await pg.route("**/*", route_fn)
    await pg.goto(url)
    await pg.wait_for_timeout(4000)
    return b, pg
LS = "() => { const o = {}; for (let i=0;i<localStorage.length;i++){ const k = localStorage.key(i); if(k.startsWith('gurbani-reader:')) o[k] = localStorage.getItem(k); } return o; }"
fails = []
def check(name, cond, extra=""):
    print(("PASS " if cond else "FAIL ") + name + ((" | " + str(extra)) if extra else ""))
    if not cond: fails.append(name)
async def main():
    async with async_playwright() as pw:
        # S1 fresh install -> free mode, Japji, popup says Default current
        b, pg = await page(pw)
        ls = await pg.evaluate(LS)
        nlines = await pg.evaluate("() => document.querySelectorAll('.line').length")
        print("S1 mode:", ls.get("gurbani-reader:mode-v1"), "| lines:", nlines)
        check("S1 fresh install in free mode with Japji (385 lines)", ls.get("gurbani-reader:mode-v1") == "free" and nlines == 385, (ls.get("gurbani-reader:mode-v1"), nlines))
        await pg.evaluate("() => document.getElementById('paathBtn').click()")
        await pg.wait_for_timeout(600)
        popcur = await pg.evaluate("() => document.getElementById('paathPopCur').textContent")
        print("S1 popup cur:", popcur)
        check("S1 popup names Nitnem while reading Japji", "Nitnem" in popcur, popcur)
        rows = await pg.evaluate("() => [...document.querySelectorAll('[data-pop-row]')].map(r => r.getAttribute('data-pop-row') + (r.classList.contains('current') ? '*' : ''))")
        print("S1 rows:", rows)
        check("S1 popup rows are free* + p1..p4", rows == ["free*", "p1", "p2", "p3", "p4"], rows)
        await pg.screenshot(path="/home/hatch/workspace/reader-shots/mode-popup-free.png")
        await b.close()
        # S2 assign current pankti to Paath p2 from free mode.
        # The reader must be on an ANG: a Bani pankti is refused by design
        # (Nitnem is never assigned into a Sehaj Paath).
        b, pg = await page(pw, url=URL + "?ang=165")
        ls = await pg.evaluate(LS)
        check("S2 plain Ang link lands in free mode", ls.get("gurbani-reader:mode-v1") == "free", ls.get("gurbani-reader:mode-v1"))
        await pg.evaluate("() => document.getElementById('saveBtn').click()")
        await pg.wait_for_timeout(600)
        atitle = await pg.evaluate("() => document.getElementById('paathPopTitle').textContent")
        print("S2 assign title:", atitle)
        check("S2 assign popup title", atitle == "Set a Paath to this pankti", atitle)
        await pg.evaluate("() => document.querySelector('[data-pop-row=\"p2\"]').click()")
        await pg.wait_for_timeout(600)
        ls = await pg.evaluate(LS)
        ctx2 = json.loads(ls.get("gurbani-reader:ctx-p2") or "null")
        toast = await pg.evaluate("() => document.getElementById('msgToast').textContent")
        print("S2 ctx-p2 glf:", ctx2 and ctx2["glf"], "| toast:", toast)
        check("S2 assign wrote p2 snapshot head at Ang 165", bool(ctx2 and ctx2["glf"] and ctx2["glf"]["item"] == 165), ctx2 and ctx2["glf"])
        check("S2 assign toast confirms", "set to this pankti" in toast, toast)
        # S2b go to p2 -> lands on assigned pankti in Paath world
        await pg.evaluate("() => document.getElementById('paathBtn').click()")
        await pg.wait_for_timeout(500)
        await pg.evaluate("() => document.querySelector('[data-pop-row=\"p2\"]').click()")
        await pg.wait_for_timeout(4000)
        ls = await pg.evaluate(LS)
        last = json.loads(ls.get("gurbani-reader:last-v1") or "null")
        print("S2b mode:", ls.get("gurbani-reader:mode-v1"), "| last place fl:", last and last["fl"], "| lines:", await pg.evaluate("() => document.querySelectorAll('.line').length"))
        check("S2b p2 opens in Paath world at the assigned pankti", ls.get("gurbani-reader:mode-v1") == "paath" and bool(last and last["fl"] and last["fl"]["item"] == 165), (ls.get("gurbani-reader:mode-v1"), last and last["fl"]))
        # S2c back to Default (free) -> free place intact, p2 snapshot untouched
        await pg.evaluate("() => document.getElementById('paathBtn').click()")
        await pg.wait_for_timeout(500)
        await pg.evaluate("() => document.querySelector('[data-pop-row=\"free\"]').click()")
        await pg.wait_for_timeout(4000)
        ls = await pg.evaluate(LS)
        ds = json.loads(ls.get("gurbani-reader:detour-v1") or "null")
        ctx2b = json.loads(ls.get("gurbani-reader:ctx-p2") or "null")
        print("S2c mode:", ls.get("gurbani-reader:mode-v1"), "| free place:", ds and ds["place"] and (ds["place"]["mode"], ds["place"]["fl"]), "| p2 still:", ctx2b and ctx2b["glf"])
        check("S2c back in free mode, p2 snapshot untouched", ls.get("gurbani-reader:mode-v1") == "free" and bool(ctx2b and ctx2b["glf"] and ctx2b["glf"]["item"] == 165), ls.get("gurbani-reader:mode-v1"))
        await b.close()
        # S3 existing user: Paath place, no mode key -> Paath world preserved
        seed = { "gurbani-reader:last-v1": json.dumps({"mode":"ang","id":None,"ang":165,"y":0,"t":0,"ts":1,"fl":{"item":165,"idx":20,"start":155.29,"src":"view"}}) }
        b, pg = await page(pw, seed=seed)
        ls = await pg.evaluate(LS)
        print("S3 mode key:", ls.get("gurbani-reader:mode-v1"), "| title:", await pg.evaluate("() => document.title"), "| h1:", await pg.evaluate("() => (document.querySelector('.book-title')||{}).textContent"))
        await pg.evaluate("() => document.getElementById('paathBtn').click()")
        await pg.wait_for_timeout(500)
        popcur3 = await pg.evaluate("() => document.getElementById('paathPopCur').textContent")
        print("S3 popup cur:", popcur3)
        check("S3 existing user stays in Paath world (Sehaj Paath ੧ current)", "Current · Sehaj Paath ੧" in popcur3, popcur3)
        await b.close()
        # S4 link detour: Paath place seeded, link to Ang1 line0 -> free; back via the Paath row
        b, pg = await page(pw, seed=seed, url=URL + "?ang=1&line=0")
        ls = await pg.evaluate(LS)
        last = json.loads(ls.get("gurbani-reader:last-v1") or "null")
        mool = await pg.evaluate("() => document.querySelectorAll('.line.mool').length")
        print("S4 mode:", ls.get("gurbani-reader:mode-v1"), "| Paath place untouched:", last and last["ang"], "| mool:", mool)
        check("S4 pankti link lands in free mode, Paath place untouched, Mool Mantar present", ls.get("gurbani-reader:mode-v1") == "free" and bool(last and last["ang"] == 165) and mool == 1, (ls.get("gurbani-reader:mode-v1"), last and last["ang"], mool))
        await pg.evaluate("() => document.getElementById('paathBtn').click()")
        await pg.wait_for_timeout(500)
        await pg.evaluate("() => document.querySelector('[data-pop-row=\"p1\"]').click()")
        await pg.wait_for_timeout(4000)
        ls = await pg.evaluate(LS)
        last = json.loads(ls.get("gurbani-reader:last-v1") or "null")
        print("S4 back: mode:", ls.get("gurbani-reader:mode-v1"), "| place ang:", last and last["ang"])
        check("S4 back in Paath world at Ang 165", ls.get("gurbani-reader:mode-v1") == "paath" and bool(last and last["ang"] == 165), (ls.get("gurbani-reader:mode-v1"), last and last["ang"]))
        await b.close()
        # R-pin (row 100): pinning writes the section's media to Cache Storage; the loaders consult it offline
        b, pg = await page(pw)
        ctx = pg.context
        st0 = await pg.evaluate("() => window.__readerPins.state('bani:japji')")
        check("R-pin an unpinned Bani starts not-cached", st0 is False, st0)
        ok = await pg.evaluate("() => window.__readerPins.pin('bani:japji')")
        st1 = await pg.evaluate("() => window.__readerPins.state('bani:japji')")
        check("R-pin pinning lands the Bani's audio + data in Cache Storage", ok is True and st1 is True, (ok, st1))
        await pg.evaluate("() => document.getElementById('libraryBtn').click()")
        await pg.wait_for_timeout(1500)
        lbl = await pg.evaluate("() => { const el = document.querySelector('[data-pin-state=\"bani:japji\"]'); return el ? el.textContent : null; }")
        check("R-pin the Library row shows the cached state read from Cache Storage", bool(lbl and "kept on this device" in lbl), lbl)
        # offline: a new page in the same context (Cache Storage is
        # shared) with the network dead for the data/audio hosts --
        # the boot itself loads Japji, so a full render proves the
        # data loader consulted the cache before the network
        pg2 = await ctx.new_page()
        async def route_off(route):
            u = route.request.url
            if "firebasejs" in u:
                rel = u.split("firebasejs/")[1].split("?")[0]; fp = f"{READER_DIR}/firebasejs/{rel}"
                if os.path.isfile(fp): await route.fulfill(status=200, content_type="application/javascript", body=open(fp, "rb").read()); return
                await route.fulfill(status=404, body=b""); return
            if u.startswith("https://") and ("karamofficial.github.io" in u or "gursevak" in u):
                await route.abort(); return
            if u.startswith("https://fonts.g"): await route.abort(); return
            await route.continue_()
        await pg2.route("**/*", route_off)
        await pg2.goto(URL)
        await pg2.wait_for_timeout(4000)
        nlines = await pg2.evaluate("() => document.querySelectorAll('.line').length")
        check("R-pin the pinned Bani renders offline from cache (385 Japji lines, network dead)", nlines == 385, nlines)
        aud = await pg2.evaluate("() => caches.open('reader-audio-v1').then(c => c.keys()).then(ks => ks.length)")
        check("R-pin the pinned audio file is in Cache Storage for the loader's cache-first read", aud >= 1, aud)
        # an unpinned, never-played section offline: not-cached, by name
        st_sukh = await pg2.evaluate("() => window.__readerPins.state('bani:sukhmani')")
        lbl2 = await pg2.evaluate("() => { const el = document.querySelector('[data-pin-state=\"bani:sukhmani\"]'); return el ? el.textContent : null; }")
        check("R-pin an unpinned section shows not-cached", st_sukh is False and bool(lbl2 and "not kept" in lbl2), (st_sukh, lbl2))
        ok2 = await pg.evaluate("() => window.__readerPins.unpin('bani:japji')")
        st2 = await pg.evaluate("() => window.__readerPins.state('bani:japji')")
        check("R-pin unpinning removes the section's files", ok2 is True and st2 is False, (ok2, st2))
        await b.close()
    print("\nRESULT:", "ALL PASS" if not fails else f"FAILURES: {fails}")
    sys.exit(1 if fails else 0)
if __name__ == "__main__":
    asyncio.run(main())
