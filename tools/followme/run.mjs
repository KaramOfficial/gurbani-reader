/* node tools/followme/run.mjs [readings per group] [seed] [group filter]
   GC=<gurbani-checker checkout> GS=<gurbani-voice-search checkout>. Simulated readings (sim.mjs). */
import { rng, readAloud, listen, score } from "./sim.mjs"; import { items, cost } from "./data.mjs"; import { cases } from "./cases.mjs";
const per = +process.argv[2] || 6, seed = +process.argv[3] || 1, only = process.argv[4], ways = (process.env.WAYS || "old,new").split(",");
const run = { old: ways.includes("old") && (await import("./old.mjs")).runOld, new: ways.includes("new") && (await import("./new.mjs")).runNew };
const q = (a, p) => { if (!a.length) return NaN; a = a.slice().sort((x, y) => x - y); return a[Math.min(a.length - 1, Math.floor(p * a.length))]; }, f = (x, d = 1) => x == null || Number.isNaN(x) ? "-" : x.toFixed(d);
const G = {};
const OVER = process.env.OVER ? JSON.parse(process.env.OVER) : {};      // the same readings, heard or read otherwise
for (const c of cases(per, seed)) {
  c.listen = { ...c.listen, ...OVER.listen }; c.read = { ...c.read, ...OVER.read }; if (OVER.wps) c.wps = OVER.wps;
  if (only && !new RegExp(only).test(c.group)) continue;
  const words = readAloud(c.plan, items, { wps: c.wps, r: rng(c.seed), ...c.read }), { ev, end } = listen(words, { r: rng(c.seed + 17), ...c.listen });
  for (const w of ways) { const s = score(words, await run[w](ev, end, c.near, words)), g = ((G[c.group] = G[c.group] || {})[w] = G[c.group][w] || { n: 0, lost: 0, find: [], lags: [], looks: 0, right: 0, near: 0, stuck: [], jumps: 0, back: [], old: 0, ahead: 0, still: [], over: [] });
    g.n++; if (s.find == null) g.lost++; g.find.push(s.find == null ? 30 : s.find); g.lags.push(...s.lags); g.looks += s.looks; g.right += s.right; g.near += s.near; g.stuck.push(s.stuck); g.jumps += s.jumps; g.back.push(...s.back.map(x => x.s)); g.old += s.old; g.ahead += s.ahead; g.still.push(s.still); g.over.push(s.over);
    if (process.env.V) console.log(c.group, c.seed, w, c.plan.map(p => p.key + ":" + p.li + (p.tok ? "." + p.tok : "")).join(" "), "find", f(s.find), "lag", f(q(s.lags, .5), 2), "right", f(100 * s.right / s.looks, 0), "stuck", f(s.stuck), "jumps", s.jumps, "back", s.back.map(x => f(x.s)).join(",")); }
}
const row = (n, w, g) => console.log(n.padEnd(40), w.padEnd(4), f(q(g.find, .5)).padStart(6), f(q(g.find, .9)).padStart(6), String(g.lost).padStart(4), f(q(g.lags, .5), 2).padStart(7), f(q(g.lags, .9), 2).padStart(6), (f(100 * g.right / g.looks, 0) + "%").padStart(6), (f(100 * g.near / g.looks, 0) + "%").padStart(6), f(q(g.stuck, .5)).padStart(6), f(Math.max(...g.stuck)).padStart(6), String(g.jumps).padStart(5), f(q(g.back, .5)).padStart(6), f(q(g.back, .9)).padStart(6), (f(100 * g.old / g.looks, 0) + "%").padStart(6), (f(100 * g.ahead / g.looks, 0) + "%").padStart(6), f(q(g.still, .5)).padStart(6), String(q(g.over, .9)).padStart(5));
console.log("group".padEnd(40), "way ", " find", " find9", " never", " lag", " lag9", "line ok", "word ok", "stuck", "worst", "jumps", " back", " back9", "  old", " ahead", " still", " over");
const all = {}; for (const n in G) for (const w of ways) { row(n, w, G[n][w]); const a = all[w] = all[w] || { find: [], lags: [], looks: 0, right: 0, near: 0, stuck: [], jumps: 0, back: [], lost: 0, old: 0, ahead: 0, still: [], over: [] }; for (const k in a) Array.isArray(a[k]) ? a[k].push(...G[n][w][k]) : a[k] += G[n][w][k]; }
if (!only) for (const w of ways) row("ALL", w, all[w]);
if (ways.includes("new")) { const { spent } = await import("./new.mjs"); console.log("new: ms per speech event, average", f(spent.ms / spent.n, 2), "worst", f(spent.max, 1)); }
console.log("searches", cost.n, "avg ms", f(cost.ms / Math.max(1, cost.n), 0));
