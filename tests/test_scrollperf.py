import asyncio, json, sys
import os as _os
sys.path.insert(0, _os.path.dirname(_os.path.abspath(__file__)))
from playwright.async_api import async_playwright
import test_modes
from test_modes import route_fn
_src = open("/home/hatch/workspace/test_bootland.py").read()
STUB4 = _src.split('STUB4 = b"""', 1)[1].split('"""', 1)[0].encode()

# R-scrollperf + R-resource (design §10.10 / §10.11): the paused scroll
# path performs no synchronous storage writes and no per-frame forced
# layouts; idle CPU stays at the designed heartbeats.
# Protocol (row 71 as amended): a preload fling loads the stream, then
# the MEASURED fling oscillates inside already-rendered content, so
# Ang-append renders (load work, budgeted separately) cannot pollute
# the handler-chain numbers. Baselines on shipped v3.2, same harness:
# gBCR ~2,650 / 10s fling -> gate <= 300; handler longtasks 13-21 ->
# gate <= 5; view writes only at genuine settles.

INSTR = r"""
window.__perf = { gbcr: 0, longtasks: [], ltTotal: 0, viewWrites: [], ySamples: [] };
(() => {
  const P = window.__perf;
  const origGBCR = Element.prototype.getBoundingClientRect;
  Element.prototype.getBoundingClientRect = function(){ P.gbcr++; return origGBCR.call(this); };
  const origSet = Storage.prototype.setItem;
  Storage.prototype.setItem = function(k, v){ if (k === "gurbani-reader:v3-view") P.viewWrites.push(Math.round(performance.now())); return origSet.call(this, k, v); };
  try{ new PerformanceObserver((l) => { for (const e of l.getEntries()){ P.longtasks.push(Math.round(e.duration)); P.ltTotal += e.duration; } }).observe({ type: "longtask", buffered: true }); }catch(e){}
  P._sampler = setInterval(() => { P.ySamples.push([Math.round(performance.now()), Math.round(window.scrollY)]); }, 50);
})();
"""

MEASURED = r"""
async () => {
  const P = window.__perf;
  const b = { gbcr: P.gbcr, lt: P.longtasks.length, vw: P.viewWrites.length, ys: P.ySamples.length };
  await new Promise((resolve) => {
    const t0 = performance.now();
    const step = (now) => {
      const ph = (now - t0) % 5000;               /* oscillate: 2.5s down, 2.5s up — stays inside rendered content */
      window.scrollBy(0, ph < 2500 ? 45 : -45);
      if (now - t0 < 10000) requestAnimationFrame(step); else resolve();
    };
    requestAnimationFrame(step);
  });
  const duringWrites = P.viewWrites.length - b.vw;
  await new Promise(r => setTimeout(r, 1300)); /* settle: savePlace debounce 350ms + view coalesce 750ms */
  const totalWrites = P.viewWrites.length - b.vw;
  /* a write is lawful only if scrollY was still for >= 300ms before it */
  const ys = P.ySamples.slice(b.ys);
  const lawful = (tw) => { let lastMove = -1e9; for (const [t, y] of ys){ if (t > tw) break; } let prev = null; for (const [t, y] of ys){ if (t > tw - 300) break; if (prev !== null && y !== prev) lastMove = t; prev = y; } return tw - lastMove >= 300; };
  const writeTimes = P.viewWrites.slice(b.vw);
  return { gbcr: P.gbcr - b.gbcr, ltCount: P.longtasks.length - b.lt, duringWrites, totalWrites,
    unlawfulWrites: writeTimes.filter(t => !lawful(t)).length, scrollY: Math.round(window.scrollY) };
}
"""

fails = []
def check(name, cond, extra=""):
    print(("PASS " if cond else "FAIL ") + name + ((" | " + str(extra)) if extra else ""))
    if not cond: fails.append(name)

async def main():
    async with async_playwright() as pw:
        b = await pw.chromium.launch(args=["--no-sandbox","--disable-gpu","--disable-dev-shm-usage","--single-process","--no-zygote"])
        ctx = await b.new_context(viewport={"width":390,"height":844})
        pg = await ctx.new_page()
        await pg.add_init_script(STUB4.decode())
        await pg.add_init_script(INSTR)
        await pg.route("**/*", route_fn)
        cdp = await ctx.new_cdp_session(pg)
        await cdp.send("Performance.enable")
        await cdp.send("Emulation.setCPUThrottlingRate", {"rate": 6})
        await pg.goto(test_modes.URL + "?ang=150")
        await pg.wait_for_timeout(5000)
        # a fresh device opens on the Library by design (row 95) and
        # view tracking is suspended while the sheet is open -- this
        # suite measures reading, so close it like a reader would
        await pg.evaluate("() => { if(document.getElementById('sheet').classList.contains('open')) document.getElementById('libraryBtn').click(); }")
        await pg.wait_for_timeout(600)
        paused = await pg.evaluate("() => { const a = document.querySelector('audio'); return a ? a.paused : 'no-audio'; }")
        check("gate state is paused manual scroll", paused is True, paused)
        # preload fling (unmeasured): render several Angs of stream
        await pg.evaluate("""async () => { await new Promise((resolve) => { const t0 = performance.now();
          const step = (now) => { window.scrollBy(0, 45); if (now - t0 < 8000) requestAnimationFrame(step); else resolve(); };
          requestAnimationFrame(step); }); }""")
        await pg.wait_for_timeout(1500)
        loaded = await pg.evaluate("() => ({ lines: document.querySelectorAll('.line').length, secs: document.querySelectorAll('section[data-ang]').length })")
        print("preloaded:", loaded)
        check("preload rendered a multi-Ang stream", loaded["secs"] >= 5, loaded)
        r = await pg.evaluate(MEASURED)
        print("measured metrics:", json.dumps(r))
        check("R-scrollperf: getBoundingClientRect <= 300 per 10s scroll (was ~2,650)", r["gbcr"] <= 300, r["gbcr"])
        check("R-scrollperf: handler longtasks <= 5 per 10s scroll in rendered content (was 13-21)", r["ltCount"] <= 5, r["ltCount"])
        check("R-scrollperf: zero view-slice writes while scrollY is moving", r["duringWrites"] == 0, r["duringWrites"])
        check("R-scrollperf: every view write follows >= 300ms of scroll stillness", r["unlawfulWrites"] == 0, r["unlawfulWrites"])
        check("R-scrollperf: view writes <= 1 across the measured scroll + its settle", r["totalWrites"] <= 1, r["totalWrites"])
        view = await pg.evaluate("() => { try{ return JSON.parse(localStorage.getItem('gurbani-reader:v3-view') || 'null'); }catch(e){ return null; } }")
        fl = (view or {}).get("free") or (view or {}).get("paath") or {}
        flItem = (fl.get("fl") or {}).get("item")
        check("R-scrollperf: view tracking still lands (persisted view focus is past Ang 150)", isinstance(flItem, (int, float)) and flItem >= 151, flItem)
        # R-resource (§10.11's own protocol: 60s idle, UNthrottled — the
        # x6 throttle is a scroll-segment tool; TaskDuration under it is
        # wall-clock at 1/6 CPU and is not the design's number). Idle is
        # measured after a 10s quiescence so post-scroll dirty work
        # drains first; the probe's own 50ms sampler stops here too —
        # the bound is on the APP's idle cost.
        await pg.evaluate("() => { if (window.__perf._sampler) clearInterval(window.__perf._sampler); }")
        await cdp.send("Emulation.setCPUThrottlingRate", {"rate": 1})
        await pg.wait_for_timeout(10000)
        m0 = {x["name"]: x["value"] for x in (await cdp.send("Performance.getMetrics"))["metrics"]}
        lt0 = await pg.evaluate("() => window.__perf.longtasks.length")
        await pg.wait_for_timeout(60000)
        m1 = {x["name"]: x["value"] for x in (await cdp.send("Performance.getMetrics"))["metrics"]}
        lt1 = await pg.evaluate("() => window.__perf.longtasks.length")
        task = m1.get("TaskDuration", 0) - m0.get("TaskDuration", 0)
        print(f"idle 60s (quiesced, unthrottled): TaskDuration {task:.3f}s, longtasks +{lt1 - lt0}")
        check("R-resource: idle TaskDuration <= 0.5s per 60s (§10.11)", task <= 0.5, round(task, 3))
        check("R-resource: zero longtasks while idle", lt1 - lt0 == 0, lt1 - lt0)
        await b.close()
    print("\nRESULT:", "ALL PASS" if not fails else f"FAILURES: {fails}")
    return 1 if fails else 0

sys.exit(asyncio.run(main()))
