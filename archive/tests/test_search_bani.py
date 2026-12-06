import asyncio, json, os, re, sys
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from test_modes import browser, URL, LS, CH, JAPJI, V2, SILENT
from playwright.async_api import async_playwright

# All-Banis search (2026-11-30): the ?bani=<id>&line=<l> boot detour and
# the in-Reader popup's Bani hit path. The search index is served from
# the LOCAL gurbani-voice-search data/ tree (the same files the live
# popup fetches), and Jaap Sahib from the Reader's own play source in
# the checker repo — so this suite proves the wiring end to end.
READER_DIR = os.environ.get("READER_DIR", os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
VS_DATA = os.path.expanduser("~/workspace/gurbani-voice-search/data")
JAAP = open(os.path.expanduser("~/workspace/gurbani-checker-repo/data/jaap-sahib/jaap_sahib.json"), "rb").read()
# A Dasam-only Jaap Sahib line (verified top-1 against the live index).
JAAP_QUERY = "ਕਿ ਰਾਜਕ ਰਹੀਮ ਹੈਂ ॥ ਕਿ ਕਰਮੰ ਕਰੀਮ ਹੈਂ ॥"
JAAP_LINE = 248

async def route_fn(route):
    u = route.request.url
    if "gurbani-voice-search/data/" in u:
        name = u.split("gurbani-voice-search/data/")[1].split("?")[0]
        fp = os.path.join(VS_DATA, name)
        if os.path.isfile(fp):
            await route.fulfill(status=200, content_type="application/json",
                                headers={"Access-Control-Allow-Origin": "*"}, body=open(fp, "rb").read())
            return
        await route.fulfill(status=404, body=b"")
        return
    m = re.search(r"chunk-(\d+-\d+)\.json", u)
    if m and m.group(1) in CH:
        await route.fulfill(status=200, content_type="application/json", headers={"Access-Control-Allow-Origin": "*"}, body=CH[m.group(1)])
        return
    if "jaap_sahib.json" in u:
        await route.fulfill(status=200, content_type="application/json", headers={"Access-Control-Allow-Origin": "*"}, body=JAAP)
        return
    if "japji_sahib.json" in u:
        await route.fulfill(status=200, content_type="application/json", headers={"Access-Control-Allow-Origin": "*"}, body=JAPJI)
        return
    if re.search(r"ang\d+\.v2\.json", u):
        await route.fulfill(status=200, content_type="application/json", headers={"Access-Control-Allow-Origin": "*"}, body=V2)
        return
    if "firebasejs" in u:
        rel = u.split("firebasejs/")[1].split("?")[0]
        fp = f"{READER_DIR}/firebasejs/{rel}"
        if os.path.isfile(fp):
            await route.fulfill(status=200, content_type="application/javascript", body=open(fp, "rb").read())
            return
        await route.fulfill(status=404, body=b"")
        return
    if u.endswith(".mp3"):
        await route.fulfill(status=200, headers={"Accept-Ranges": "bytes"}, content_type="audio/mpeg", body=SILENT)
        return
    if u.startswith("https://fonts.g"):
        await route.abort()
        return
    await route.continue_()

async def page(pw, url=URL):
    b = await browser(pw)
    ctx = await b.new_context(viewport={"width": 412, "height": 880})
    pg = await ctx.new_page()
    await pg.route("**/*", route_fn)
    await pg.goto(url)
    await pg.wait_for_timeout(4000)
    return b, pg

fails = []
def check(name, cond, extra=""):
    print(("PASS " if cond else "FAIL ") + name + ((" | " + str(extra)) if extra else ""))
    if not cond:
        fails.append(name)

async def main():
    html = open(os.path.join(READER_DIR, "index.html"), encoding="utf-8").read()
    check("static: boot parses ?bani=", 'qs.get("bani")' in html and "linkBani" in html)
    check("static: popup has openBaniHit wired to loadBani",
          "function openBaniHit" in html and "openBaniHit(r.bani, r.line)" in html)
    check("static: grouping collects banis locations", "banis: []" in html and "g.banis" in html)

    async with async_playwright() as pw:
        # 1) Boot deep link ?bani=jaap&line=10 lands as a Bani detour.
        # (Line count is read inside the Jaap section itself: landing
        # near a Bani's head lets the chain stream prepend the previous
        # Bani above it — pre-existing stream behaviour, not this change.)
        b, pg = await page(pw, url=URL + "?bani=jaap&line=10")
        title = await pg.evaluate("() => document.querySelector('.pa-title') ? document.querySelector('.pa-title').textContent : ''")
        nlines = await pg.evaluate("() => [...document.querySelectorAll('.line')].filter(el => Number(el.getAttribute('data-li')) < 443).length")
        lite = await pg.evaluate("() => { const el = document.querySelector('.line.lite'); return el ? el.getAttribute('data-li') : null; }")
        search = await pg.evaluate("() => location.search")
        detour = await pg.evaluate("() => localStorage.getItem('gurbani-reader:detour-v1')")
        slot = {}
        try:
            slot = (json.loads(detour) or {}).get("banis", {}).get("jaap", {})
        except Exception:
            pass
        glf = slot.get("glf") or {}
        check("boot ?bani=jaap opens Jaap Sahib (443 lines)", "ਜਾਪੁ ਸਾਹਿਬ" in title and nlines == 443, (title, nlines))
        check("boot ?bani=jaap&line=10 lands on line 10 (lite mark)", lite == "10", lite)
        check("boot ?bani= writes jaap slot head idx 10", glf.get("item") == "jaap" and glf.get("idx") == 10, glf)
        check("boot ?bani= strips params after landing", search == "", search)
        await b.close()

        # 2) Popup: a Jaap-only query returns a Jaap hit; tapping it lands.
        b, pg = await page(pw)
        await pg.evaluate("() => document.getElementById('searchBtn').click()")
        await pg.wait_for_timeout(500)
        await pg.fill("#searchInput", JAAP_QUERY)
        await pg.wait_for_function(
            "() => [...document.querySelectorAll('.search-hit .sh-meta')].some(m => m.textContent.includes('ਜਾਪੁ ਸਾਹਿਬ'))",
            timeout=30000)
        metas = await pg.evaluate("() => [...document.querySelectorAll('.search-hit .sh-meta')].map(m => m.textContent)")
        check("popup Jaap query returns a Jaap Sahib hit", any("ਜਾਪੁ ਸਾਹਿਬ" in m for m in metas), metas[:3])
        await pg.evaluate("""() => {
          const hits = [...document.querySelectorAll('.search-hit')];
          const hit = hits.find(h => h.querySelector('.sh-meta').textContent.includes('ਜਾਪੁ ਸਾਹਿਬ'));
          hit.click();
        }""")
        await pg.wait_for_timeout(3500)
        title = await pg.evaluate("() => document.querySelector('.pa-title') ? document.querySelector('.pa-title').textContent : ''")
        nlines = await pg.evaluate("() => [...document.querySelectorAll('.line')].filter(el => Number(el.getAttribute('data-li')) < 443).length")
        # The durable landing proof is the slot head (below) + the hit
        # line sitting in the viewport after the landing scrolls settle.
        # (The lite mark itself is a landing wash that the landing's own
        # later settle-scroll clears on deep lines — pre-existing
        # behaviour for Ang hits too — so it is not asserted here.)
        in_view = await pg.evaluate("""(li) => {
          const el = document.querySelector('.line[data-li="' + li + '"]');
          if (!el) return false;
          const r = el.getBoundingClientRect();
          return r.bottom > 0 && r.top < window.innerHeight;
        }""", str(JAAP_LINE))
        detour = await pg.evaluate("() => localStorage.getItem('gurbani-reader:detour-v1')")
        slot = {}
        try:
            slot = (json.loads(detour) or {}).get("banis", {}).get("jaap", {})
        except Exception:
            pass
        glf = slot.get("glf") or {}
        check("popup Jaap hit lands in Jaap Sahib (443 lines)", "ਜਾਪੁ ਸਾਹਿਬ" in title and nlines == 443, (title, nlines))
        check(f"popup Jaap hit lands on line {JAAP_LINE}", in_view and glf.get("idx") == JAAP_LINE, (in_view, glf))
        await b.close()

    print("\n" + ("ALL PASS" if not fails else f"{len(fails)} FAILURES: {fails}"))
    sys.exit(1 if fails else 0)

if __name__ == "__main__":
    asyncio.run(main())
