/* The replay's readings, in groups. Each: { group, near, plan, wps, listen } */
import { rng, spoken } from "./sim.mjs"; import { item } from "./data.mjs";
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
  return out;
}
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
