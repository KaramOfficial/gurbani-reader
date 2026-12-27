/* The scorecard for Follow me's five goals (SPEC 13.13): every reading of cases.mjs, judged by what a person sees.
   WAYS=new or keep node tools/followme/card.mjs [readings per group] [seed] [group filter]   → one JSON line a kind, card.py adds them up. Simulated readings (sim.mjs).
   1 where the reader is: right pankti, lag in s, share of the time the light stands still while words are said
   2 stops: words past the stop, s till it stands, s to be right again after going on
   3 never leaves or goes back by itself: steps back of the light and times taken elsewhere, a minute; and a true repeat, skip or jump, s to follow it
   4 starts: starts.mjs
   5 the page: panktis back by two or more, and forward by two or more at once, a minute */
import { rng, readAloud, listen, score } from "./sim.mjs"; import { items } from "./data.mjs"; import { cases } from "./cases.mjs"; import { runNew, runKeep } from "./new.mjs";
const go = process.env.WAYS === "new" ? runNew : runKeep, per = +process.argv[2] || 6, seed = +process.argv[3] || 101, only = process.argv[4];
const kindOf = g => /his phone/.test(g) ? "as on his phone" : /other|jumps/.test(g) ? "others or another Ang" : /^Japji.*very fast|stops now and then, very/.test(g) ? "very fast, Japji" : /noisy|patches|poor|badly|Japji/.test(g) ? "badly heard" : /skips|says|pauses/.test(g) ? "repeats and skips" : "everyday";
const K = {}, at = {}; const ix = p => (at[p.key] = at[p.key] || (() => { const m = new Map(); let n = 0; items[p.key].lines.forEach((l, li) => l.text.split(/\s+/).forEach((_, tok) => m.set(li + "." + tok, n++))); return m; })()).get(p.li + "." + p.tok);
for (const c of cases(per, seed)) {
  if (only && !new RegExp(only).test(c.group)) continue;
  const w = readAloud(c.plan, items, { wps: c.wps, r: rng(c.seed), ...c.read }), all = c.bg ? c.bg(w, rng(c.seed + 5)) : w, { ev, end } = listen(all, { r: rng(c.seed + 17), ...c.listen }), sh = await go(ev, end + (c.quiet || 0), c.near, w), s = score(w, sh);
  const g = K[kindOf(c.group)] = K[kindOf(c.group)] || { n: 0, min: 0, lags: [], right: 0, looks: 0, still: 0, said: 0, past: [], stands: [], again: [], back: 0, away: 0, turns: [], pageBack: 0, pageOn: 0 };
  g.n++; g.min += s.mins; g.right += s.right; g.looks += s.looks; g.away += s.away; if (!/jumps/.test(c.group)) g.lags.push(...s.lags.filter((_, i) => i % 3 === 0)); g.turns.push(...s.back.filter(x => x.ev !== "resume").map(x => x.s));
  let p = null; for (const x of sh) { if (!x.key) continue; if (p && p.key === x.key) { const d = ix(x) - ix(p), own = w.some(z => z.ev && z.ev !== "resume" && x.t - z.t0 > -0.5 && x.t - z.t0 < 12); if (d < 0 && !own) g.back++; if (x.li < p.li - 1 && !own) g.pageBack++; if (x.li > p.li + 1 && !own) g.pageOn++; } p = x; }
  const stop = (x, till) => { let far = 0, last = x.t1; for (const y of sh) if (y.key === x.key && y.t > x.t0 && y.t < till) { far = Math.max(far, ix(y) - ix(x)); if (ix(y) > ix(x)) last = y.t; } g.past.push(far); g.stands.push(last - x.t1); };
  w.forEach((x, k) => { const nx = w[k + 1]; if (!nx) { if (/stops$/.test(c.group) || /stops/.test(c.group) && !/with a stop/.test(c.group)) stop(x, 1e9); return; } if (nx.ev !== "resume") return; stop(x, nx.t0);
    let ok = 25; for (let t = nx.t0; t < nx.t0 + 25; t += 0.1) { let j = k + 1; while (j + 1 < w.length && w[j + 1].t0 <= t) j++; const y = sh.filter(z => z.t <= t).pop(); if (y && y.key === w[j].key && y.li === w[j].li && Math.abs(y.tok - w[j].tok) <= 2) { ok = t - nx.t0; break; } } g.again.push(ok); });
  let j = 0; for (let i = 0; i + 1 < sh.length; i++) { const a = sh[i], d = sh[i + 1].t - a.t; if (!a.key || a.t < w[0].t0 + 3) continue; while (j + 1 < w.length && w[j + 1].t0 <= a.t) j++; const busy = w.reduce((n, z) => n + Math.max(0, Math.min(z.t1, a.t + d) - Math.max(z.t0, a.t)), 0); if (busy < 0.8 * d) continue; g.said += d; if (d > Math.max(1, 3 * (w[Math.min(w.length - 1, j + 3)].t1 - w[Math.max(0, j - 3)].t0) / 7)) g.still += d; }
}
for (const k in K) console.log(JSON.stringify({ kind: k, ...K[k] }));
