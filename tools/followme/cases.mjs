/* The replay's readings, in groups. Each: { group, near, plan, wps, listen, read?, bg?(words, r) → the words with other voices among them, quiet?: s of silence after } */
import { rng, spoken, readAloud } from "./sim.mjs"; import { item, items } from "./data.mjs";
const A = n => "a:" + n;
/* two different panktis on one Ang that share most of their words: where close matches bite */
const TWINS = [[7, 0], [515, 3], [1083, 5], [6, 25], [262, 10], [1137, 5], [917, 30], [324, 12], [12, 1], [1402, 4]];
export function cases(per = 6, seed = 1) {
  const out = [], R = rng(seed * 7919), ang = () => 3 + Math.floor(R() * 1420), rl = (k, pad = 12) => Math.max(1, Math.floor(R() * Math.max(2, item(k).lines.length - pad)));
  const add = (group, f) => { for (let i = 0; i < per; i++) { const c = f(i); out.push({ group, seed: seed * 1e5 + out.length, wps: 2.4, listen: {}, near: { key: c.plan[0].key, li: Math.max(0, c.plan[0].li - 1) }, ...c }); } };
  const page = (n = 90, o = {}) => { const k = A(ang()); return { plan: [{ key: k, li: rl(k), words: n }], ...o }; };
  add("slow reader", () => page(70, { wps: 1.5 }));
  add("ordinary reader", () => page(110));
  add("fast reader", () => page(150, { wps: 3.8 }));
  add("badly heard", () => page(110, { listen: { noise: 2, wrong: 0.08, drop: 0.06 } }));
  add("phone, mic ends at each pause", () => page(110, { listen: { style: "phone" } }));
  add("phone, every guess sent as final", () => page(110, { listen: { style: "cum" } }));
  add("poor connection", () => page(110, { listen: { net: 1, lag: 0.8 } }));
  add("skips 2 to 5 lines", () => { const k = A(ang()), li = rl(k, 20); return { plan: [{ key: k, li, lines: 4 }, { key: k, li: li + 6 + Math.floor(R() * 4), lines: 4, ev: "skip", pause: R() < 0.5 ? 0.8 : 0 }, { key: k, li: li + 15, lines: 4, ev: "skip" }] }; });
  add("says a line again", () => { const k = A(ang()), li = rl(k, 14); return { plan: [{ key: k, li, lines: 4 }, { key: k, li: li + 3, lines: 3, ev: "repeat", pause: 0.4 }, { key: k, li: li + 4, lines: 5, ev: "repeat", pause: 0.3 }] }; });
  add("jumps to another Ang", () => { const a = A(ang()), b = A(ang()); return { plan: [{ key: a, li: rl(a), words: 40 }, { key: b, li: rl(b), words: 60, ev: "jump", pause: 1.5 }] }; });
  add("close matches", i => { const [n, l] = TWINS[(i + seed) % TWINS.length], k = A(n); return { plan: [{ key: k, li: Math.min(l, item(k).lines.length - 8), words: 120 }] }; });
  add("starts mid-line", () => { const k = A(ang()); let li = rl(k); while (item(k).lines[li].text.split(/\s+/).length < 7 && li < item(k).lines.length - 6) li++; return { plan: [{ key: k, li, tok: 3 + Math.floor(R() * 3), words: 60 }] }; });
  add("starts mid-line, another Ang on screen", () => { const k = A(ang()); let li = rl(k); while (item(k).lines[li].text.split(/\s+/).length < 7 && li < item(k).lines.length - 6) li++; return { near: { key: A(ang()), li: 0 }, plan: [{ key: k, li, tok: 3 + Math.floor(R() * 3), words: 60 }] }; });
  add("pauses, goes on mid-line", () => { const k = A(ang()), li = rl(k, 14); return { plan: [{ key: k, li, lines: 4 }, { key: k, li: li + 4, tok: 3, lines: 4, ev: "resume", pause: 5 }, { key: k, li: li + 6, tok: 2, lines: 4, ev: "resume", pause: 28 }] }; });
  add("another Ang on screen", () => { const k = A(ang()); return { near: { key: A(ang()), li: 3 }, plan: [{ key: k, li: rl(k), words: 70 }] }; });
  add("Nitnem", i => { const k = "b:" + ["japji", "jaap", "chaupai", "anand", "rehraas", "sukhmani", "sohila", "asa", "tav"][(i + seed) % 9]; return { plan: [{ key: k, li: i % 3 ? Math.floor(R() * (item(k).lines.length - 14)) : 0, words: 130 }], wps: 3 }; });
  /* from t99: the text's own repeats, and the reader's speed. A real breath at each line's end. */
  const P = repeats(), B = [0.4, 1.4], some = a => a[Math.floor(R() * a.length)], from = (x, before, lines, o = {}) => ({ plan: [{ key: x.key, li: Math.max(0, x.li - before), lines }], read: { breath: B }, ...o });
  const STY = [{}, { style: "phone" }, { style: "cum" }, { conf: 0 }];
  add("a line comes back soon after", i => { const x = P.back[i % 3 ? "b" : "a"], y = some(x); return from(y, 1, y.d + 5, { listen: STY[i % 4] }); });
  add("lines that open alike", i => from(some(P.open[i % 3 ? "b" : "a"]), 2, 11, { listen: STY[i % 4] }));
  add("lines that close alike, or twice running", i => from(some(P.close), 2, 8, { listen: STY[i % 4] }));
  add("one line three times in the text", i => ({ ...from({ key: "x:" + some(P.open.a).key.slice(2), li: 4 }, 2, 9), listen: STY[i % 4] }));
  add("says a line again among its likes", i => { const x = some(P.open.b); return { plan: [{ key: x.key, li: Math.max(0, x.li - 1), lines: 4 }, { key: x.key, li: Math.max(0, x.li - 1) + 3, lines: 6, ev: "repeat" }], read: { breath: B }, listen: STY[i % 4] }; });
  add("steady", i => page(120, { read: { jitter: 0.08, breath: [0.2, 0.5] }, wps: [1.6, 2.4, 3.4][i % 3] }));
  add("speeds up or slows little by little", i => page(140, { read: { breath: [0.2, 0.7], speed: n => i % 2 ? 1 + 0.8 * Math.min(1, n / 100) : 1 - 0.45 * Math.min(1, n / 100) }, wps: i % 2 ? 1.9 : 3.2 }));
  add("speed changes at once", i => page(140, { read: { breath: [0.2, 0.7], speed: n => n > 45 && n < 95 ? (i % 2 ? 1.8 : 0.55) : 1 }, wps: i % 2 ? 1.9 : 3 }));
  add("results come late", () => page(110, { listen: { lag: 0.7, stalls: 0.09, stall: 2.6 }, read: { breath: [0.2, 0.9] } }));
  add("long breaths and real stops", () => { const k = A(ang()), li = rl(k, 16); return { plan: [{ key: k, li, lines: 3 }, { key: k, li: li + 3, lines: 3, ev: "rest", pause: 2.5 }, { key: k, li: li + 6, lines: 3, ev: "rest", pause: 6 }, { key: k, li: li + 9, lines: 3, ev: "rest", pause: 11 }], read: { breath: [0.6, 1.8] } }; });
  /* from t100: slow singing, and what is heard that is not the reader. bg: other Gurbani, from another Ang, laid over the reading */
  const LIVE = [{ style: "cum" }, {}, { style: "phone" }], bani = i => "b:" + ["japji", "japji", "anand", "sukhmani", "asa", "rehraas"][i % 6];
  const other = (r, at, n, wps = 1.3) => readAloud([{ key: A(100 + Math.floor(r() * 1200)), li: 4, words: n }], items, { wps, r }).map(w => ({ ...w, t0: w.t0 + at - 1, t1: w.t1 + at - 1, bg: true }));
  add("slow, long breaths, a noisy room", i => { const k = i % 2 ? bani(i) : "b:japji"; return { plan: [{ key: k, li: rl(k, 16), lines: 12 }], wps: 1.5, read: { breath: [0.6, 1.8] }, listen: { ...LIVE[i % 3], noise: 1.8, wrong: 0.1, drop: 0.1 } }; });
  add("sung slowly, heard in patches", i => { const k = i % 2 ? bani(i) : "b:japji"; return { plan: [{ key: k, li: rl(k, 14), lines: 9 }], wps: 1.05, read: { breath: [0.8, 2.4] }, listen: { ...LIVE[i % 3], noise: 1.5, wrong: 0.1, drop: 0.2, lag: 0.8, stalls: 0.1, stall: 2.8 } }; });
  add("other voices between the words", i => { const k = bani(i); return { plan: [{ key: k, li: rl(k, 14), lines: 8 }], wps: 1.7, read: { breath: [0.4, 1.4] }, listen: { ...LIVE[i % 3], noise: 1.4 }, bg: (w, r) => { const o = other(r, 6, 400, 1.6), out = []; let j = 0; for (const x of w) { out.push(x); while (j < o.length && o[j].t0 < x.t1) j++; if (r() < 0.16 && o[j]) out.push({ ...o[j], t0: x.t1 - 0.02, t1: x.t1 + 0.12 }); } return out; } }; });
  add("other Gurbani in a pause, then reads on", i => { const k = i % 2 ? A(ang()) : bani(i), li = rl(k, 16); return { plan: [{ key: k, li, lines: 5 }, { key: k, li: li + 5, lines: 5, ev: "resume", pause: 16 }], wps: 1.8, read: { breath: [0.3, 1.2] }, listen: { ...LIVE[i % 3], noise: 1.4 }, bg: (w, r) => { const e = w.findIndex(x => x.ev === "resume"), a = w[e - 1].t1; return w.slice(0, e).concat(other(r, a + 1.5, 60).filter(x => x.t1 < w[e].t0 - 0.6), w.slice(e)); } }; });
  add("stops, other Gurbani is heard", i => { const k = i % 2 ? A(ang()) : bani(i); return { plan: [{ key: k, li: rl(k, 14), lines: 5 }], wps: 1.6, read: { breath: [0.5, 1.2] }, listen: { ...LIVE[i % 3], noise: 1.6, wrong: 0.1, drop: 0.1 }, bg: (w, r) => w.concat(other(r, w[w.length - 1].t1 + 2, 34)) }; });
  add("stops", i => { const k = i % 2 ? A(ang()) : bani(i); return { plan: [{ key: k, li: rl(k, 14), lines: 5 }], wps: 1.8, listen: LIVE[i % 3], quiet: 25 }; });
  /* The two stretches of Japji Karam named on Dec 27, 2026. Paudis 16 to 19 are his recording: 63 panktis, 293 words, as long as it is
     (69.5 s) and with the breaths its sound shows. Paudis 8 to 15 are where t99 kept going back on him, nearly every pankti opening alike
     and each Paudi closing alike; their speed is not known, so both that one and a slower. The words heard are made up here as everywhere. */
  const ROOM = i => ({ ...LIVE[i % 3], noise: 1.6, wrong: 0.09, drop: 0.1, stalls: 0.08, stall: 1.8 }), REST = [[24, 0.9], [28, 0.95], [40, 0.95], [49, 0.6], [61, 0.85]];
  add("Japji 16 to 19, very fast, a live room", i => ({ plan: [{ key: "b:japji", li: 108, lines: 63 }], wps: 5.05, read: { breath: [0, 0.06], rests: REST }, listen: ROOM(i) }));
  add("Japji 8 to 15, very fast, a live room", i => ({ plan: [{ key: "b:japji", li: 60, lines: 48 }], wps: 5.05, read: { breath: [0, 0.06], rests: REST }, listen: ROOM(i) }));
  add("Japji 8 to 15, slower, a live room", i => ({ plan: [{ key: "b:japji", li: 60, lines: 48 }], wps: i % 2 ? 1.7 : 2.6, read: { breath: [0.2, 0.9] }, listen: ROOM(i) }));
  /* …and stops half way for 12 s, every other time with other Gurbani in the room meanwhile, then reads on */
  add("Japji 8 to 19, very fast, with a stop", i => { const li = i % 4 < 2 ? 60 : 108, n = 20 + i % 5; return { plan: [{ key: "b:japji", li, lines: n }, { key: "b:japji", li: li + n, lines: 20, ev: "resume", pause: 12 }], wps: 5.05, read: { breath: [0, 0.06] }, listen: ROOM(i), bg: i % 2 ? (w, r) => { const e = w.findIndex(x => x.ev === "resume"); return w.slice(0, e).concat(other(r, w[e - 1].t1 + 1.2, 60).filter(x => x.t1 < w[e].t0 - 0.6), w.slice(e)); } : null }; });
  /* …and stops for 2 to 6 s every few panktis, mid-pankti too, as a person does: very fast, ordinary, slow */
  for (const [n, wps, br] of [["very fast", 5.05, [0, 0.06]], ["ordinary", 2.6, [0.1, 0.6]], ["slow", 1.6, [0.2, 0.9]]]) add("stops now and then, " + n, i => {
    const k = i % 3 === 2 ? A(ang()) : "b:japji", r = rng(seed * 77 + i), plan = []; let li = k === "b:japji" ? 60 + Math.floor(r() * 60) : rl(k, 30), tok = 0;
    for (let j = 0; j < 5; j++) { const lines = 4 + Math.floor(r() * 4), L = spoken(item(k).lines[li + lines - 1] || item(k).lines[0]).length, mid = r() < 0.6 && L > 3 ? 1 + Math.floor(r() * (L - 1)) : 0; plan.push({ key: k, li, tok, lines, until: mid || undefined, ...(j ? { ev: "resume", pause: 2 + r() * 4 } : {}) }); li += lines - (mid ? 1 : 0); tok = mid; }
    return { plan, wps, read: { breath: br }, listen: { ...LIVE[(i >> 1) % 3], noise: 1.3 } }; });
  /* from t105: the service as it was on his phone (live, in sim.mjs) */
  const JAP = i => ({ key: "b:japji", li: [0, 60, 108, 30][i % 4] });
  add("as on his phone, very fast", i => ({ plan: [{ ...JAP(i), lines: 50 }], wps: 4.4, read: { breath: [0, 0.3] }, listen: { live: 1, noise: 1.2 } }));
  add("as on his phone, ordinary", i => { const k = i % 2 ? A(ang()) : "b:japji"; return { plan: [{ key: k, li: i % 2 ? rl(k, 24) : JAP(i).li, lines: 24 }], wps: 2.6, read: { breath: [0.1, 0.7] }, listen: { live: 1, noise: 1.2 } }; });
  add("as on his phone, with stops", i => { const r = rng(seed * 91 + i), plan = []; let li = JAP(i).li; for (let j = 0; j < 5; j++) { const lines = 5 + Math.floor(r() * 5); plan.push({ key: "b:japji", li, lines, ev: j ? "resume" : undefined, pause: j ? between(r, 3, 12) : 0 }); li += lines; } return { plan, wps: i % 2 ? 4.4 : 2.8, read: { breath: [0, 0.3] }, listen: { live: 1, noise: 1.2 }, quiet: 12 }; });
  /* from t108: a reading of some minutes, past the text first looked at. And he reads on and nothing is heard for 6 to 11 s, as at times in his log; and the same in Japji's ਸੁਣਿਐ and ਮੰਨੈ Paudis, where most panktis are alike;
     and somebody else says the same Bani, further on, in his pauses or under his reading */
  add("reads on for minutes", i => { const k = i % 2 ? "b:" + ["japji", "anand", "sukhmani"][(i >> 1) % 3] : A(ang()); return { plan: k[0] === "b" ? [{ key: k, li: Math.floor(R() * 20), lines: 130 }] : [0, 1, 2].map(d => ({ key: A(+k.slice(2) + d), li: 0, words: 1e4 })), wps: [2.4, 3.6][i % 2], read: { breath: [0, 0.5] } }; });
  add("nothing heard for 6 to 11 s, reads on", i => { const k = i % 2 ? A(ang()) : "b:japji"; return { plan: [{ key: k, li: i % 2 ? rl(k, 30) : 100 + Math.floor(R() * 60), lines: 30 }], wps: [2, 2.8, 4.2][i % 3], read: { breath: [0, 0.5] }, listen: { live: 1, noise: 1.2, deaf: [6, 11] } }; });
  add("nothing heard for 6 to 11 s, ਸੁਣਿਐ and ਮੰਨੈ", i => ({ plan: [{ key: "b:japji", li: 58 + Math.floor(R() * 20), lines: 32 }], wps: [2, 2.8, 4.2][i % 3], read: { breath: [0, 0.5] }, listen: { live: 1, noise: 1.2, deaf: [6, 11] } }));
  add("the same Bani from elsewhere in the room", i => { const li = 60 + Math.floor(R() * 50), n = 12 + i % 6; return { plan: [{ key: "b:japji", li, lines: n }, { key: "b:japji", li: li + n, lines: 14, ev: "resume", pause: 9 }], wps: i % 2 ? 2 : 3, read: { breath: [0.1, 0.7] }, listen: { live: 1, noise: 1.2 }, bg: (w, r) => { const e = w.findIndex(x => x.ev === "resume"), a = w[e - 1].t1, o = readAloud([{ key: "b:japji", li: li + n + 15 + Math.floor(r() * 20), words: 40 }], items, { wps: 1.6, r }).map(x => ({ ...x, t0: x.t0 + a + 0.5, t1: x.t1 + a + 0.5, bg: true })); return w.slice(0, e).concat(o.filter(x => x.t1 < w[e].t0 - 0.4), w.slice(e)); } }; });
  return out;
}
const between = (r, a, b) => a + (b - a) * r();
/* where the texts themselves repeat: found, not written down */
let REP = null;
export function repeats() {
  if (REP) return REP; const r = { back: { a: [], b: [] }, open: { a: [], b: [] }, close: [] };
  const keys = Array.from({ length: 1428 }, (_, i) => A(i + 1)).concat(["japji", "jaap", "chaupai", "anand", "rehraas", "sukhmani", "asa", "tav"].map(b => "b:" + b));
  for (const key of keys) {
    const L = item(key).lines.map(l => l.hdr ? [] : spoken(l).map(w => w.w)), J = L.map(x => x.join(" "));
    for (let i = 1; i < L.length - 6; i++) {
      const a = L[i - 1], b = L[i]; if (a.length < 3 || b.length < 3) continue; const x = { key, li: i - 1 };
      if (J[i] === J[i - 1]) { r.close.push(x); continue; }
      let p = 0, s = 0; while (p < a.length && p < b.length && a[p] === b[p]) p++; while (s < a.length && s < b.length && a[a.length - 1 - s] === b[b.length - 1 - s]) s++;
      if (p >= 3 && p >= b.length * 0.45) r.open[key[0]].push(x);
      if (s >= 2 && s >= b.length * 0.4) r.close.push(x);
      for (let d = 2; d <= 12 && i - d >= 0; d++) if (J[i] === J[i - d]) { r.back[key[0]].push({ key, li: i - d, d }); break; }
    }
  }
  return REP = r;
}
