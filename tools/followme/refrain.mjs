/* The pankti come back to, while a Shabad is sung (13.3, from t126): is the one held the right one, and how soon. A Shabad alone on the page, its refrain first and twice, then its other panktis with the refrain between.
   node tools/followme/refrain.mjs [Shabads a kind] [words a second]   (GC, GS as in run.mjs). Simulated readings (sim.mjs): no real voice
   one: two panktis, one sung twice, then the refrain; each: the refrain after each; abab: two panktis in turn, twice; two: the pankti before the refrain sung with it every time; change: another refrain from the third time on (then "another" counts it) */
import { rng, readAloud, listen, spoken } from "./sim.mjs"; import { item, items } from "./data.mjs"; import { WAYS, Stayer } from "./new.mjs";
const N = +process.argv[2] || 12, wps = +process.argv[3] || 1.2; let H = [], cur = null;
const probe = K => { const k0 = K.prototype.keep; K.prototype.keep = function (t, g) { k0.call(this, t, g); const r = this.refrain(), k = r ? r.k + (r.mate ? "+" + r.mate.k : "") : null; if (k !== cur) { cur = k; H.push([t, k]); } }; }; probe(Stayer);
function shabad(r) { for (;;) { const k = "a:" + (60 + Math.floor(r() * 1250)), L = item(k).lines, h = L.map((l, i) => l.hdr ? i : -1).filter(i => i >= 0), z = Math.floor(r() * (h.length - 1)); if (z < 0 || h.length < 2) continue; const a = h[z] + 1, b = h[z + 1]; if (b - a < 6 || b - a > 16) continue; const P = []; for (let i = a; i < b; i++) if (spoken(L[i]).length > 3) P.push(i); if (P.length > 5) return { k, P, only: [{ key: k, from: a - 1, to: b - 1 }] }; } }
for (const kind of ["one", "each", "abab", "two", "change"]) {
  let all = 0, right = 0, none = 0, wrong = 0, changes = 0, pairs = 0; const first = [];
  for (let g = 0; g < N; g++) {
    const r = rng(3300 + g), { k, P, only } = shabad(r), plan = [], one = li => plan.push({ key: k, li, lines: 1, pause: plan.length ? 0.3 + r() : 0 }), A = P[1]; one(A); one(A);
    for (let i = 2; i + 1 < Math.min(P.length, 12); i += 2) { const Q = kind === "change" && i >= 6 ? P[4] : A; one(P[i]); if (kind === "abab") { one(P[i + 1]); one(P[i]); one(P[i + 1]); } else { one(P[i]); if (kind === "each") one(A); one(P[i + 1]); } if (kind === "two") one(P[0]); one(Q); if (Q !== A) { one(P[i]); one(Q); } if (r() < 0.5) one(Q); }
    const w = readAloud(plan, items, { wps, r: rng(500 + g) }), { ev, end } = listen(w, { r: rng(5500 + g), style: "phone", live: 1 }); H = []; cur = null; await WAYS.stay(ev, end, { key: k, li: A, only });
    const is = k + ":" + A, back = w.findIndex((x, i) => i && x.li === A && w[i - 1].li !== A); let i = -1; for (let t = w[back].t0; t < end; t += 0.2) { while (i + 1 < H.length && H[i + 1][0] <= t) i++; const h = i < 0 || !H[i][1] ? null : H[i][1].split("+"); all++; if (h && h.includes(is)) right++; else if (h) wrong++; else none++; }
    if (H.some(x => x[1] && x[1].includes("+"))) pairs++; const f = H.find(x => x[1] && x[1].split("+").includes(is)); first.push(f ? f[0] - w[back].t0 : 999); changes += Math.max(0, H.length - 1);
  }
  first.sort((a, b) => a - b); const p = x => (100 * x / all).toFixed(0) + "%"; console.log(kind.padEnd(8), "right", p(right), "none", p(none), "another", p(wrong), "| held after the first coming back, half and 9 in 10:", first[N >> 1].toFixed(0), first[Math.floor(N * 0.9)].toFixed(0), "s | changes", changes, "| held two in", pairs, "of", N);
}
process.exit(0);
