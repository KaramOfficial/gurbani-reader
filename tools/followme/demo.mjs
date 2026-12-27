/* A made-up reader for the page (SPEC 13.13): a stand-in for the browser's speech service that "hears"
   the panktis from where the page is. Opened from the self-check only. how, from ?selftest=…: fast, slow, phone, skip, or far (reads Ang 700 whatever is on the page) */
import { rng, readAloud, listen } from "./sim.mjs";
export function reader(items, key, li, how) {
  const wps = how === "fast" ? 3.8 : how === "slow" ? 1.5 : 2.4;
  const plan = how === "skip" ? [{ key, li, lines: 4 }, { key, li: li + 9, lines: 4 }, { key, li: li + 9, lines: 5 }] : [{ key, li, words: 160 }];
  const words = readAloud(plan, items, { wps, r: rng(7) }), { ev } = listen(words, { r: rng(8), style: how === "phone" ? "cum" : "desk" });
  let now = null, t0 = 0;
  const give = e => { const r = now; if (!r) return; if (e.type === "start") r.onstart && r.onstart({}); else if (e.type === "speech") r.onspeechstart && r.onspeechstart({}); else if (e.type === "end") r.onend && r.onend({});
    else if (r.onresult) r.onresult({ resultIndex: e.index, results: e.results.map(x => Object.assign([{ transcript: x.text, confidence: x.conf }], { isFinal: x.final })) }); };
  const run = i => { if (i < ev.length) setTimeout(() => { give(ev[i]); run(i + 1); }, Math.max(0, t0 + ev[i].t * 1000 - performance.now())); };
  /* what is really being said, for a look at how close the light is */
  window.fmSaid = () => { const t = (performance.now() - t0) / 1000; let k = -1; while (k + 1 < words.length && words[k + 1].t0 <= t) k++; return words[k] || null; };
  return class { start() { now = this; if (!t0) { t0 = performance.now(); run(0); } } stop() {} abort() { if (now === this) now = null; } };
}
