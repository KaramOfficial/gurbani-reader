/* How soon the line lights: from the first word the reader says of what is on the page to that line shown and kept (SPEC 13.13).
   node tools/followme/starts.mjs [readings per kind] [seed] [kind filter]   (GC, GS as in run.mjs). Simulated readings (sim.mjs).
   service: when the speech service first sends anything of it, which no follower can beat; two: when it has sent two words */
import { rng, readAloud, listen, spoken } from "./sim.mjs"; import { items, item } from "./data.mjs"; import { repeats } from "./cases.mjs"; import { WAYS } from "./new.mjs"; const follow = WAYS[process.env.WAYS || "stay"];
const per = +process.argv[2] || 12, seed = +process.argv[3] || 1, only = process.argv[4], R = rng(seed * 104729), VIEW = 14;
const some = a => a[Math.floor(R() * a.length)], int = (a, b) => a + Math.floor(R() * (b - a + 1)), n = (k, li) => spoken(item(k).lines[li] || {}).length;
const at = (back = 3, tok = 0) => { for (;;) { const key = "a:" + int(3, 1420), L = item(key).lines.length, top = int(0, Math.max(0, L - VIEW - 8)), li = top + int(0, VIEW - 1); if (li + 9 < L && li >= back && n(key, li) >= 4 + tok) return { key, top, li }; } };
const rep = a => { for (;;) { const x = some(a), top = Math.max(0, x.li - int(0, 6)); if (x.li + 8 < item(x.key).lines.length && n(x.key, x.li) >= 3) return { ...x, top }; } };
/* the same places begun at the line's first word and in the middle of it (from t103 they are to come out alike): on any Ang, and in Japji's Paudis 8 to 19 */
const PAIRS = {}, pair = (j, i) => (PAIRS[j + ":" + i] = PAIRS[j + ":" + i] || (() => { let x; if (!j) x = at(3, 3); else for (;;) { const li = int(63, 158); if (n("b:japji", li) >= 4) { x = { key: "b:japji", li, top: li - int(0, 9) }; break; } } return { ...x, tok: int(1, n(x.key, x.li) - 1) }; })());
const begin = (j, mid) => i => { const x = pair(j, i); return { x, plan: [{ key: x.key, li: x.li, tok: mid ? x.tok : 0, words: 20 }] }; };
const resume = (j, mid) => i => { const x = pair(j, i), pause = 3 + i % 7; return mid ? { x, plan: [{ key: x.key, li: x.li - 3, lines: 4, until: x.tok }, { key: x.key, li: x.li, tok: x.tok, words: 16, ev: "on", pause }] } : { x, plan: [{ key: x.key, li: x.li - 3, lines: 3 }, { key: x.key, li: x.li, words: 16, ev: "on", pause }] }; };
/* goes on somewhere near where they stopped, mid-line, in Japji's Paudis 8 to 19: just after the stop, some words ahead, some back, the Paudi before from its beginning.
   again: Follow me was closed at the stop and opened again */
const stanza = li => { let n = 0, l = li; while (l > 0 && !(/॥\s*[੦-੯]+\s*॥\s*$/.test(item("b:japji").lines[l - 1].text) && ++n === 2)) l--; return l; };
const near = (where, again) => i => { const x = pair(1, i), L = item("b:japji").lines, pause = 4 + i % 6; let li = x.li, tok = x.tok; if (where === "ahead") { li += int(1, 3); tok = int(1, n("b:japji", li) - 1); } if (where === "back") { li -= int(1, 3); tok = int(1, n("b:japji", li) - 1); } if (where === "paudi") { li = stanza(x.li); tok = i % 2; }
  return { x, again, plan: [{ key: x.key, li: x.li - 3, lines: 4, until: x.tok }, { key: x.key, li, tok, words: 18, ev: "on", pause }] }; };
/* however long the pause, going on from the stop comes out the same (from t104): s of quiet, on a line's start or mid-line; other: other Gurbani is heard for 25 s of it */
const quiet = (s, other) => i => { const x = pair(1, i), mid = i % 2; return { x, other, plan: [mid ? { key: x.key, li: x.li - 3, lines: 4, until: x.tok } : { key: x.key, li: x.li - 3, lines: 3 }, { key: x.key, li: x.li, tok: mid ? x.tok : 0, words: 18, ev: "on", pause: s }] }; };
const P = repeats(), KINDS = {
  "goes on after 2 s of quiet": quiet(2), "goes on after 10 s of quiet": quiet(10), "goes on after 30 s of quiet": quiet(30), "goes on after 120 s of quiet": quiet(120),
  "goes on after 30 s, other Gurbani in it": quiet(30, true), "goes on after 120 s, other Gurbani in it": quiet(120, true),
  "stopped, goes on from there": near("there"), "stopped, goes on some words ahead": near("ahead"), "stopped, goes on some lines back": near("back"), "stopped, the Paudi before again": near("paudi"),
  "closed and opened, from there": near("there", 1), "closed and opened, some words ahead": near("ahead", 1), "closed and opened, some lines back": near("back", 1), "closed and opened, the Paudi before": near("paudi", 1),
  "begins at a line's start": begin(0, false), "begins mid-line": begin(0, true),
  "Japji 8 to 19, begins at a line's start": begin(1, false), "Japji 8 to 19, begins mid-line": begin(1, true),
  "goes on at a line's start": resume(0, false), "goes on mid-line": resume(0, true),
  "Japji 8 to 19, goes on at a line's start": resume(1, false), "Japji 8 to 19, goes on mid-line": resume(1, true),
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
/* of the looks over the words said from where they begin: how many show the right line, from the first word on */
const right = (words, k, on) => { let a = 0, b = 0, j = k; for (let t = words[k].t0 + 0.6; t < words.at(-1).t1; t += 0.1) { while (j + 1 < words.length && words[j + 1].t0 <= t - 0.3) j++; const p = on(t); b++; if (p && words.slice(Math.max(k, j - 1), j + 3).some(w => w.key === p.key && w.li === p.li)) a++; } return b ? a / b : 1; };
/* the fewest words from where they begin that stand in only one place on the screen (one word of three letters or more, else two and on): no follower can know sooner */
const enough = (words, k, top) => { const key = words[k].key, flat = item(key).lines.slice(top, top + VIEW).flatMap(l => spoken(l).map(w => w.w)), said = words.slice(k, k + 8).map(w => w.w); for (let m = 1; m <= said.length; m++) { let c = 0; for (let i = 0; i + m <= flat.length; i++) if (said.slice(0, m).every((w, q) => flat[i + q] === w)) c++; if (c <= 1 && said.slice(0, m).join("").replace(/[^ਅ-ਹੜ]/g, "").length >= 3) return m; } return 8; };
const overheard = (w, r) => { const e = w.findIndex(x => x.ev === "on"), t = w[e - 1].t1 + 1.5 + 2 * r(), a = readAloud([{ key: "a:" + (100 + Math.floor(r() * 1200)), li: 5, words: 40 }], items, { wps: 1.6, r }).map(x => ({ ...x, t0: x.t0 + t, t1: x.t1 + t, bg: true })); return w.slice(0, e).concat(a.filter(x => x.t1 < Math.min(t + 25, w[e].t0 - 1)), w.slice(e)); };
let id = seed * 1e6;
for (const kind in KINDS) {
  const OK = [], NEED = [], AFTER = [], S = [], V = [], W = [], Z = []; for (let i = 0; i < per; i++) {
    const c = KINDS[kind](i), sd = ++id; if (only && !new RegExp(only).test(kind)) continue;
    if (process.env.NTH && +process.env.NTH !== i) continue; const words = readAloud(c.plan, items, { wps: [2.4, 1.7, 3.3][i % 3], r: rng(sd), breath: [0.3, 1] }), all = c.other ? overheard(words, rng(sd + 5)) : words, { ev, end } = listen(all, { r: rng(sd + 17), style: ["desk", "phone", "cum"][(i >> 1) % 3] });
    const near = { key: c.x.key, li: c.x.li, from: c.x.top, to: c.x.top + VIEW - 1 }, k = Math.max(0, words.findIndex(w => w.ev === "on")); if (c.y) near.next = { t: words[k].t0 - 2, key: c.y.key, from: c.y.top, to: c.y.top + VIEW - 1 };
    if (c.again) near.reopen = words[k].t0 - 1.5; const shown = await follow(ev, end, near, words);
    const t0 = words[k].t0, on = t => { let p = null; for (const s of shown) { if (s.t > t) break; p = s; } return p && p.key ? p : null; };
    const res = ev.filter(e => e.type === "result" && e.t > t0 + 0.1), said = e => e.results[e.results.length - 1].text.split(/\s+/).filter(Boolean).length;
    let ok = null, bad = 0; for (let t = t0; t < t0 + 20; t += 0.05) { let j = k; while (j + 1 < words.length && words[j + 1].t0 <= t) j++; const p = on(t), good = p && words.slice(Math.max(k, j - 2), j + 3).some(w => w.key === p.key && w.li === p.li); if (good) { if (ok == null) ok = t; if (t - ok > 0.8) break; } else { ok = null; if (p && (k === 0 || !(p.key === words[k - 1].key && Math.abs(p.li - words[k - 1].li) <= 1))) bad += 0.05; } }
    OK.push(right(words, k, on)); { const m = enough(words, k, c.x.top), at = words[Math.min(words.length - 1, k + m - 1)].t1; NEED.push(m); AFTER.push((ok == null ? 20 : ok) - at); } S.push(ok == null ? 20 : ok - t0); if (process.env.EACH) console.log(`CASE ${kind} ${i} from ${words[k - 1] ? words[k - 1].li + "." + words[k - 1].tok : ""} to ${words[k].li}.${words[k].tok} at ${t0.toFixed(1)} right after ${(ok == null ? 20 : ok - t0).toFixed(1)}`); V.push(res.length ? res[0].t - t0 : 20); const r2 = res.find(e => said(e) >= 2); W.push(r2 ? r2.t - t0 : 20); Z.push(bad); if (process.env.V) console.log(kind, sd, c.plan.map(p => p.key + ":" + p.li + "." + (p.tok || 0)).join(" "), "top", c.x.top, "lit", S.at(-1).toFixed(1), "two", W.at(-1).toFixed(1), "bad", bad.toFixed(1));
  }
  if (S.length) console.log(kind.padEnd(42), q(S, .5), q(S, .9), q(S, 1), " |", q(V, .5), q(W, .5), " |", (100 * Z.filter(z => z > 0.1).length / Z.length).toFixed(0).padStart(4) + "%", (Z.reduce((a, b) => a + b, 0) / Z.length).toFixed(2), " | right line", (100 * OK.reduce((a, b) => a + b, 0) / OK.length).toFixed(0) + "%", " | words that tell", (NEED.reduce((a, b) => a + b, 0) / NEED.length).toFixed(1), "lit after them", q(AFTER, .5), q(AFTER, .9));
}
