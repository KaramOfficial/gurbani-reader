/* The replay's readings, in groups. Each: { group, near, plan, wps, listen } */
import { rng } from "./sim.mjs"; import { item } from "./data.mjs";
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
  return out;
}
