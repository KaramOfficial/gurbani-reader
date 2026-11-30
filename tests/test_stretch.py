import asyncio, re, os
from playwright.async_api import async_playwright

READER_DIR = os.environ.get("READER_DIR", os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
FX = os.environ.get("READER_FX", os.path.join(os.path.dirname(os.path.abspath(__file__)), "fixtures"))
SHARDS = "/home/hatch/workspace/gurbani-audio-shards"
CHECKER = "/home/hatch/workspace/gurbani-checker-repo"
CH = { n: open(f"{FX}/chunk-{n}.json","rb").read() for n in ["1-100","101-200","201-300","301-400"] }
JAPJI_JSON = open(f"{FX}/japji.json","rb").read()
V2 = open(f"{FX}/ang1.v2.json","rb").read()
ACAO = {"Access-Control-Allow-Origin": "*"}

def mp3_bytes(url):
    m = re.search(r"gurbani-audio-(\d)/ang(\d+)\.mp3", url)
    if m: return open(f"{SHARDS}/s{m.group(1)}/ang{m.group(2)}.mp3","rb").read()
    if "japji_sahib.mp3" in url: return open(f"{CHECKER}/data/japji-sahib/japji_sahib.mp3","rb").read()
    if "tav_prasad_savaiye.mp3" in url: return open(f"{CHECKER}/data/tav-prasad-savaiye/tav_prasad_savaiye.mp3","rb").read()
    return None

async def route_fn(route):
    u = route.request.url
    m = re.search(r"chunk-(\d+-\d+)\.json", u)
    if m and m.group(1) in CH: await route.fulfill(status=200, content_type="application/json", headers=ACAO, body=CH[m.group(1)]); return
    if "japji_sahib.json" in u: await route.fulfill(status=200, content_type="application/json", headers=ACAO, body=JAPJI_JSON); return
    mj = re.search(r"/data/([a-z0-9\-]+)/([a-z0-9_]+)\.json", u)
    if mj:
        fp = f"{CHECKER}/data/{mj.group(1)}/{mj.group(2)}.json"
        if os.path.isfile(fp): await route.fulfill(status=200, content_type="application/json", headers=ACAO, body=open(fp,"rb").read()); return
    if re.search(r"ang\d+\.v2\.json", u): await route.fulfill(status=200, content_type="application/json", headers=ACAO, body=V2); return
    if re.search(r"ang\d+\.v3\.json", u): await route.fulfill(status=404, body=b""); return
    if "firebasejs" in u:
        rel = u.split("firebasejs/")[1].split("?")[0]; fp = f"{READER_DIR}/firebasejs/{rel}"
        if os.path.isfile(fp): await route.fulfill(status=200, content_type="application/javascript", body=open(fp,"rb").read()); return
        await route.fulfill(status=404, body=b""); return
    if u.endswith(".mp3") or ".mp3" in u:
        body = mp3_bytes(u)
        if body is None: await route.fulfill(status=404, body=b""); return
        if route.request.method == "HEAD":
            await route.fulfill(status=200, content_type="audio/mpeg", headers={**ACAO, "Content-Length": str(len(body)), "Accept-Ranges": "bytes"}, body=b""); return
        await route.fulfill(status=200, content_type="audio/mpeg", headers={**ACAO, "Accept-Ranges": "bytes"}, body=body); return
    if u.startswith("https://fonts.g"): await route.abort(); return
    await route.continue_()

URL = f"file://{READER_DIR}/index.html"
fails = []
def check(name, cond, extra=""):
    print(("PASS " if cond else "FAIL ") + name + ((" | " + str(extra)) if extra else ""))
    if not cond: fails.append(name)

async def wait_pitch(pg, want, rate, timeout_s=60):
    for _ in range(timeout_s * 2):
        info = await pg.evaluate("() => window.__readerAudio && window.__readerAudio.stretchInfo()")
        if info and info["pitch"] == want and abs(info["rate"] - rate) < 0.001:
            return info
        await pg.wait_for_timeout(500)
    return await pg.evaluate("() => window.__readerAudio && window.__readerAudio.stretchInfo()")

async def main():
    async with async_playwright() as pw:
        b = await pw.chromium.launch(args=["--no-sandbox","--disable-gpu","--disable-dev-shm-usage","--single-process","--no-zygote","--autoplay-policy=no-user-gesture-required"])
        ctx = await b.new_context(viewport={"width":412,"height":880})
        pg = await ctx.new_page()
        errors = []
        pg.on("pageerror", lambda e: errors.append(str(e)))
        await pg.route("**/*", route_fn)
        await pg.goto(URL + "?ang=196")
        await pg.wait_for_timeout(4000)
        nlines = await pg.evaluate("() => document.querySelectorAll('.line').length")
        check("Ang 196 rendered", nlines > 40, nlines)

        await pg.evaluate("() => document.getElementById('playBtn').click()")
        # wait for the buffer engine to adopt the decoded track
        dur = None
        for _ in range(40):
            dur = await pg.evaluate("() => window.__readerAudio && window.__readerAudio.duration")
            if dur and dur == dur and dur > 100: break
            await pg.wait_for_timeout(500)
        check("WA engine adopted the track", bool(dur and dur > 100), dur)
        info = await pg.evaluate("() => window.__readerAudio.stretchInfo()")
        check("1x pitch mode is native WA", info["transport"] == "wa" and info["pitch"] == "native", info)

        # baseline advance at 1x (headless audio clock may run off
        # realtime, so rates are judged by RATIO, not wall seconds)
        a1 = await pg.evaluate("() => window.__readerAudio.currentTime")
        await pg.wait_for_timeout(6000)
        a2 = await pg.evaluate("() => window.__readerAudio.currentTime")
        d1 = a2 - a1
        check("1x: position advances", d1 > 1.0, f"Δ{d1:.2f} in 6s")

        # speed up to 1.75x while playing
        await pg.evaluate("""() => { const s = document.getElementById('speed'); s.value = '1.75'; s.dispatchEvent(new Event('change', {bubbles:true})); }""")
        info = await wait_pitch(pg, "stretch", 1.75)
        check("1.75x: stretcher engaged on WA path", info["pitch"] == "stretch" and info["transport"] == "wa", info)
        el = await pg.evaluate("() => { const e = document.getElementById('audio'); return { paused: e.paused, src: e.getAttribute('src') }; }")
        check("1.75x: native element is NOT the transport", el["paused"] is True, el)

        # buffer-time advance at 1.75x must be ~1.75x the 1x advance
        t1 = await pg.evaluate("() => window.__readerAudio.currentTime")
        await pg.wait_for_timeout(6000)
        t2 = await pg.evaluate("() => window.__readerAudio.currentTime")
        adv = t2 - t1
        ratio = adv / d1 if d1 else 0
        check("1.75x: advance ratio ~1.75 vs 1x", 1.5 <= ratio <= 2.0, f"Δ1x={d1:.2f} Δ1.75x={adv:.2f} ratio={ratio:.2f}")

        # sample-exact seek while stretched: pause, seek to 100.0, position must be exact
        await pg.evaluate("() => document.getElementById('playBtn').click()")  # pause
        await pg.wait_for_timeout(300)
        await pg.evaluate("() => { window.__readerAudio.currentTime = 100; }")
        await pg.wait_for_timeout(200)
        ct = await pg.evaluate("() => window.__readerAudio.currentTime")
        check("stretched seek lands exact (100.0)", abs(ct - 100) <= 0.05, ct)
        info = await pg.evaluate("() => window.__readerAudio.stretchInfo()")
        check("still WA after stretched seek", info["transport"] == "wa", info)

        # resume and change speed mid-playback: 1.5x must re-engage the stretcher
        await pg.evaluate("() => document.getElementById('playBtn').click()")
        await pg.wait_for_timeout(300)
        await pg.evaluate("""() => { const s = document.getElementById('speed'); s.value = '1.5'; s.dispatchEvent(new Event('change', {bubbles:true})); }""")
        info = await wait_pitch(pg, "stretch", 1.5)
        check("1.5x mid-playback: stretcher re-engaged", info["pitch"] == "stretch" and info["transport"] == "wa", info)

        check("no page errors", not errors, errors[:3])
        await b.close()
    print("ALL PASS" if not fails else f"FAILURES: {fails}")
    raise SystemExit(1 if fails else 0)

asyncio.run(main())
