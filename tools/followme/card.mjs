/* The scorecard for Follow me's five goals (SPEC 13.13): every reading of cases.mjs, judged by what a person sees.
   WAYS=new, keep or stay node tools/followme/card.mjs [readings per group] [seed] [group filter]   → one JSON line a kind, card.py adds them up. Simulated readings (sim.mjs).
   1 where the reader is: right pankti, lag in s, share of the time the light stands still while words are said
   2 stops: words past the stop, s till it stands, s to be right again after going on
   3 never leaves or goes back by itself: steps back of the light and times taken elsewhere, a minute; and a true repeat, skip or jump, s to follow it
   4 starts: starts.mjs
   6 leaps (t108): more than 3 panktis at once by itself, a minute, once it follows; how many of them, and of any 2 or more, were to where the reader was not; offers
   5 the page: panktis back by two or more, and forward by two or more at once, a minute */
import { rng, readAloud, listen, score } from "./sim.mjs"; import { items } from "./data.mjs"; import { cases } from "./cases.mjs"; import { WAYS } from "./new.mjs";
const go = WAYS[process.env.WAYS || "stay"], per = +process.argv[2] || 6, seed = +process.argv[3] || 101, only = process.argv[4];
const kindOf = g => /for minutes/.test(g) ? "for minutes" : /nothing heard|same Bani/.test(g) ? "nothing heard for long" : /his phone/.test(g) ? "as on his phone" : /other|jumps/.test(g) ? "others or another Ang" : /^Japji.*very fast|stops now and then, very/.test(g) ? "very fast, Japji" : /noisy|patches|poor|badly|Japji/.test(g) ? "badly heard" : /skips|says|pauses/.test(g) ? "repeats and skips" : "everyday";
const K = {}, at = {}; const ix = p => (at[p.key] = at[p.key] || (() => { const m = new Map(); let n = 0; items[p.key].lines.forEach((l, li) => l.text.split(/\s+/).forEach((_, tok) => m.set(li + "." + tok, n++))); return m; })()).get(p.li + "." + p.tok);
/* where the reader is, in panktis, at t: the ones said within 3 s before and 1 s after */
function leaps(w, sh, g, c) {
  let p = null, t0 = null; const by = (g.by = g.by || {});
  for (const x of sh) { if (!x.key) continue; if (t0 == null) t0 = x.t; const q = p; p = x; if (!q || x.t < t0 + 6 || q.key === x.key && q.li === x.li) continue;
    const next = q.key[0] === "a" && x.key === "a:" + (+q.key.slice(2) + 1), d = q.key === x.key ? x.li - q.li : next ? items[q.key].lines.length - q.li + x.li : 99; if (Math.abs(d) < 2) continue;
    let j = 0; while (j + 1 < w.length && w[j + 1].t0 <= x.t) j++; const near = w.slice(Math.max(0, j - 6), j + 4).some(z => z.key === x.key && Math.abs(z.li - x.li) <= 1 && z.t0 < x.t + 1);
    if (Math.abs(d) > 3) { g.leaps++; if (!near) g.badLeaps++; if (process.env.SHOW) console.error(c.group, c.seed, x.t.toFixed(1), q.key + ":" + q.li, "→", x.key + ":" + x.li, "reader", w[j].key + ":" + w[j].li, near ? "" : "WRONG"); } if (!near) g.badMoves++; }
}
for (const c of cases(per, seed)) {
  if (only && !new RegExp(only).test(c.group)) continue;
  const w = readAloud(c.plan, items, { wps: c.wps, r: rng(c.seed), ...c.read }), all = c.bg ? c.bg(w, rng(c.seed + 5)) : w, { ev, end } = listen(all, { r: rng(c.seed + 17), ...c.listen }), sh = await go(ev, end + (c.quiet || 0), c.near, w), s = score(w, sh);
  const g = K[kindOf(c.group)] = K[kindOf(c.group)] || { n: 0, min: 0, lags: [], right: 0, looks: 0, still: 0, said: 0, past: [], stands: [], again: [], back: 0, away: 0, turns: [], pageBack: 0, pageOn: 0, leaps: 0, badLeaps: 0, badMoves: 0, offers: 0 };
  g.offers += (sh.offers || []).length; leaps(w, sh, g, c);
  g.n++; g.min += s.mins; g.right += s.right; g.looks += s.looks; g.away += s.away; if (!/jumps/.test(c.group)) g.lags.push(...s.lags.filter((_, i) => i % 3 === 0)); g.turns.push(...s.back.filter(x => x.ev !== "resume").map(x => x.s));
  let p = null; for (const x of sh) { if (!x.key) continue; if (p && p.key === x.key) { const d = ix(x) - ix(p), own = w.some(z => z.ev && z.ev !== "resume" && x.t - z.t0 > -0.5 && x.t - z.t0 < 12); if (d < 0 && !own) g.back++; if (x.li < p.li - 1 && !own) g.pageBack++; if (x.li > p.li + 1 && !own) g.pageOn++; } p = x; }
  const stop = (x, till) => { let far = 0, last = x.t1; for (const y of sh) if (y.key === x.key && y.t > x.t0 && y.t < till) { far = Math.max(far, ix(y) - ix(x)); if (ix(y) > ix(x)) last = y.t; } g.past.push(far); g.stands.push(last - x.t1); };
  w.forEach((x, k) => { const nx = w[k + 1]; if (!nx) { if (/stops$/.test(c.group) || /stops/.test(c.group) && !/with a stop/.test(c.group)) stop(x, 1e9); return; } if (nx.ev !== "resume") return; stop(x, nx.t0);
    let ok = 25; for (let t = nx.t0; t < nx.t0 + 25; t += 0.1) { let j = k + 1; while (j + 1 < w.length && w[j + 1].t0 <= t) j++; const y = sh.filter(z => z.t <= t).pop(); if (y && y.key === w[j].key && y.li === w[j].li && Math.abs(y.tok - w[j].tok) <= 2) { ok = t - nx.t0; break; } } g.again.push(ok); });
  let j = 0; for (let i = 0; i + 1 < sh.length; i++) { const a = sh[i], d = sh[i + 1].t - a.t; if (!a.key || a.t < w[0].t0 + 3) continue; while (j + 1 < w.length && w[j + 1].t0 <= a.t) j++; const busy = w.reduce((n, z) => n + Math.max(0, Math.min(z.t1, a.t + d) - Math.max(z.t0, a.t)), 0); if (busy < 0.8 * d) continue; g.said += d; if (d > Math.max(1, 3 * (w[Math.min(w.length - 1, j + 3)].t1 - w[Math.max(0, j - 3)].t0) / 7)) g.still += d; }
}
for (const k in K) console.log(JSON.stringify({ kind: k, ...K[k] }));
