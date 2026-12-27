/* How soon the line lights: from the first word the reader says of what is on the page to that line shown and kept (SPEC 13.13).
   node tools/followme/starts.mjs [readings per kind] [seed] [kind filter]   (GC, GS as in run.mjs). Simulated readings (sim.mjs).
   service: when the speech service first sends anything of it, which no follower can beat; two: when it has sent two words */
import { rng, readAloud, listen, spoken } from "./sim.mjs"; import { items, item } from "./data.mjs"; import { repeats } from "./cases.mjs"; import { runNew, runKeep } from "./new.mjs"; const follow = process.env.WAYS === "new" ? runNew : runKeep;
const per = +process.argv[2] || 12, seed = +process.argv[3] || 1, only = process.argv[4], R = rng(seed * 104729), VIEW = 14;
const some = a => a[Math.floor(R() * a.length)], int = (a, b) => a + Math.floor(R() * (b - a + 1)), n = (k, li) => spoken(item(k).lines[li] || {}).length;
const at = (back = 3, tok = 0) => { for (;;) { const key = "a:" + int(3, 1420), L = item(key).lines.length, top = int(0, Math.max(0, L - VIEW - 8)), li = top + int(0, VIEW - 1); if (li + 9 < L && li >= back && n(key, li) >= 4 + tok) return { key, top, li }; } };
const rep = a => { for (;;) { const x = some(a), top = Math.max(0, x.li - int(0, 6)); if (x.li + 8 < item(x.key).lines.length && n(x.key, x.li) >= 3) return { ...x, top }; } };
const P = repeats(), KINDS = {
  "at a line's start": () => { const x = at(); return { x, plan: [{ key: x.key, li: x.li, words: 24 }] }; },
  "in the middle of a line": () => { const x = at(0, 3); return { x, plan: [{ key: x.key, li: x.li, tok: int(2, 4), words: 24 }] }; },
  "a line that opens like its neighbour": i => { const x = rep(P.open[i % 2 ? "a" : "b"]); return { x, plan: [{ key: x.key, li: x.li + 1, words: 24 }] }; },
  "a line that comes back in view": i => { const x = rep(P.back[i % 2 ? "a" : "b"]); return { x, plan: [{ key: x.key, li: x.li, words: 24 }] }; },
  "after a pause, the next line": () => { const x = at(); return { x, plan: [{ key: x.key, li: x.li, lines: 3 }, { key: x.key, li: x.li + 3, words: 16, ev: "on", pause: int(3, 9) }] }; },
  "after a pause, mid-line": () => { const x = at(); return { x, plan: [{ key: x.key, li: x.li, lines: 2, until: 3 }, { key: x.key, li: x.li + 1, tok: 3, words: 16, ev: "on", pause: int(3, 9) }] }; },
  "after a pause, another line on the page": () => { const x = at(); let to = x.li; while (Math.abs(to - x.li) < 4 || n(x.key, to) < 4) to = x.top + int(0, Math.min(VIEW + 4, item(x.key).lines.length - x.top - 5)); return { x, plan: [{ key: x.key, li: x.li, lines: 2 }, { key: x.key, li: to, words: 20, ev: "on", pause: int(2, 6) }] }; },
  "another line on the page, no pause": () => { const x = at(); let to = x.li; while (Math.abs(to - x.li) < 4 || n(x.key, to) < 4) to = x.top + int(0, Math.min(VIEW + 4, item(x.key).lines.length - x.top - 5)); return { x, plan: [{ key: x.key, li: x.li, lines: 2 }, { key: x.key, li: to, words: 20, ev: "on" }] }; },
  "scrolled to another Ang, begins there": () => { const x = at(), y = at(); return { x, y, plan: [{ key: x.key, li: x.li, lines: 2 }, { key: y.key, li: y.li, words: 20, ev: "on", pause: int(4, 8) }] }; },
  "another Ang is on the page": () => { const x = at(), y = at(); return { x: { ...y }, plan: [{ key: x.key, li: x.li, words: 30 }] }; },
};
const q = (a, p) => { a = a.slice().sort((x, y) => x - y); return a.length ? a[Math.min(a.length - 1, Math.floor(p * a.length))].toFixed(1).padStart(6) : "     -"; };
console.log("the line lights after (s)".padEnd(42), " half", "  9/10", " worst | service", "  two | wrong first, share and s");
let id = seed * 1e6;
for (const kind in KINDS) {
  const S = [], V = [], W = [], Z = []; for (let i = 0; i < per; i++) {
    const c = KINDS[kind](i), sd = ++id; if (only && !new RegExp(only).test(kind)) continue;
    const words = readAloud(c.plan, items, { wps: [2.4, 1.7, 3.3][i % 3], r: rng(sd), breath: [0.3, 1] }), { ev, end } = listen(words, { r: rng(sd + 17), style: ["desk", "phone", "cum"][(i >> 1) % 3] });
    const near = { key: c.x.key, li: c.x.top + 4, from: c.x.top, to: c.x.top + VIEW - 1 }, k = Math.max(0, words.findIndex(w => w.ev === "on")); if (c.y) near.next = { t: words[k].t0 - 2, key: c.y.key, from: c.y.top, to: c.y.top + VIEW - 1 };
    const shown = await follow(ev, end, near, words);
    const t0 = words[k].t0, on = t => { let p = null; for (const s of shown) { if (s.t > t) break; p = s; } return p && p.key ? p : null; };
    const res = ev.filter(e => e.type === "result" && e.t > t0 + 0.1), said = e => e.results[e.results.length - 1].text.split(/\s+/).filter(Boolean).length;
    let ok = null, bad = 0; for (let t = t0; t < t0 + 20; t += 0.05) { let j = k; while (j + 1 < words.length && words[j + 1].t0 <= t) j++; const p = on(t), good = p && words.slice(Math.max(k, j - 2), j + 3).some(w => w.key === p.key && w.li === p.li); if (good) { if (ok == null) ok = t; if (t - ok > 0.8) break; } else { ok = null; if (p && (k === 0 || !(p.key === words[k - 1].key && Math.abs(p.li - words[k - 1].li) <= 1))) bad += 0.05; } }
    S.push(ok == null ? 20 : ok - t0); V.push(res.length ? res[0].t - t0 : 20); const r2 = res.find(e => said(e) >= 2); W.push(r2 ? r2.t - t0 : 20); Z.push(bad); if (process.env.V) console.log(kind, sd, c.plan.map(p => p.key + ":" + p.li + "." + (p.tok || 0)).join(" "), "top", c.x.top, "lit", S.at(-1).toFixed(1), "two", W.at(-1).toFixed(1), "bad", bad.toFixed(1));
  }
  if (S.length) console.log(kind.padEnd(42), q(S, .5), q(S, .9), q(S, 1), " |", q(V, .5), q(W, .5), " |", (100 * Z.filter(z => z > 0.1).length / Z.length).toFixed(0).padStart(4) + "%", (Z.reduce((a, b) => a + b, 0) / Z.length).toFixed(2));
}
