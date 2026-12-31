/* Panktis quoted from other Shabads while one is sung (Pramaans; 13.15, from t127): how many are shown, how soon, how many wrongly, and how soon they are gone. A Shabad alone on the page, its refrain first and
   twice, its other panktis with the refrain between, and after every second one or two or three Pramaans from anywhere, a third of them going on for a pankti or two.
   node tools/followme/pramaan.mjs [Shabads] [words a second] [seed]   |   node tools/followme/pramaan.mjs log <file> <reading> a:671:18-27   (GC, GS as in run.mjs). Simulated readings (sim.mjs): no real voice */
import { rng, readAloud, listen, spoken } from "./sim.mjs"; import { item, items, search, nextKey } from "./data.mjs"; import { WAYS, Stayer } from "./new.mjs"; import { reading } from "./log.mjs"; import { textKey } from "../../js/follower.js"; import { Pramaan } from "../../js/pramaan.js";
const LAG = +process.env.LAG || 0.4, inn = (P, k, l) => P.some(p => p.key === k && l >= p.from && l <= p.to), tk = z => textKey(item(z.key).lines[z.li].text), rest = () => new Promise(r => setImmediate(r));
/* what the reader's own follower heard and made of it, word by word; then the same words again to the one beside it, with the search's own time */
let heard = [], sang = false; const H = Stayer.prototype.hear; Stayer.prototype.hear = function (d, o, t = this.d.now()) { H.call(this, d, o, t); const s = this.now(), p = this.place; sang = sang || this.sings(); heard.push({ d: d.slice(), o: o.slice(), t, out: this.asideWas ? 0 : s ? s.out : 1, sure: this.asideWas ? 0 : this.sure || 0, at: p && { key: p.key, li: p.li }, on: sang }); };
export async function beside(ev, end, near, P) {
  heard = []; sang = false; await WAYS.stay(ev, end, { ...near, only: P }); const all = heard.slice(), out = []; let T = 0, due = [], f = null, at = near;
  const mk = () => new Pramaan({ search: q => new Promise(r => due.push({ at: T + LAG, q, r })), getItem: async k => items[k] || null, nextKey, near: () => at, now: () => T, own: (k, l) => inn(P, k, l), onShow: x => out.push({ t: T, x: x && { key: x.key, li: x.li }, more: x && x.more }) });
  const until = async t => { while (T < t) { T = Math.min(t, T + 0.1); for (const d of due.filter(d => d.at <= T)) { due.splice(due.indexOf(d), 1); d.r(search(d.q)); for (let i = 0; i < 8; i++) await rest(); } if (f && Math.floor(T) !== Math.floor(T - 0.1)) f.tick(T); } };
  for (const w of all) { await until(w.t); at = w.at || at; if (!w.on) continue; if (!f) { f = mk(); await f.start(); } f.hears(w.d, w.o, w.t, w.out, w.sure); for (let i = 0; i < 8; i++) await rest(); } await until(end + 2); return out;
}
if (process.argv[2] === "log") {
  const [, , , file, n, on] = process.argv, m = /^(\w+:[\w]+):(\d+)-(\d+)$/.exec(on), P = [{ key: m[1], from: +m[2], to: +m[3] }], R = reading(file, +n); for (const o of await beside(R.ev, R.end, { key: m[1], li: +m[2] }, P)) console.log(o.t.toFixed(1), o.x ? o.x.key + ":" + o.x.li + " " + item(o.x.key).lines[o.x.li].text : "gone"); console.log(R.end.toFixed(0), "s in all");
} else if (process.argv[1].endsWith("pramaan.mjs")) {
  const N = +process.argv[2] || 12, wps = +process.argv[3] || 1.2, seed = +process.argv[4] || 1, c = { n: 0, right: 0, before: 0, soon: [], gone: [], own: 0, wrong: 0, stays: 0, turns: 0 }, q = (A, p) => { A = A.slice().sort((x, y) => x - y); return A.length ? A[Math.min(A.length - 1, Math.floor(p * A.length))].toFixed(1) : "-"; };
  for (let g = 0; g < N; g++) {
    const r = rng(seed * 7919 + g); let k, a, b, L; for (;;) { k = "a:" + (60 + Math.floor(r() * 1250)); const X = item(k).lines, h = X.map((l, i) => l.hdr ? i : -1).filter(i => i >= 0), z = Math.floor(r() * (h.length - 1)); if (z < 0 || h.length < 2) continue; a = h[z]; b = h[z + 1] - 1; L = []; for (let i = a + 1; i <= b; i++) if (spoken(X[i]).length > 3) L.push(i); if (L.length >= 6 && L.length <= 16) break; }
    const P = [{ key: k, from: a, to: b }], plan = [], one = (key, li, pause) => plan.push({ key, li, lines: 1, pause: plan.length ? pause : 0 }), ref = L[1]; one(k, ref, 0); one(k, ref, 1);
    for (let i = 2; i < Math.min(L.length, 9); i++) {
      one(k, L[i], 0.6 + r()); one(k, L[i], 0.6 + r()); one(k, ref, 0.8); if (i % 2) continue;
      for (let z = 1 + Math.floor(r() * 3); z--;) { let x, li; do { x = "a:" + (14 + Math.floor(r() * 1380)); li = Math.floor(r() * item(x).lines.length); } while (item(x).lines[li].hdr || spoken(item(x).lines[li]).length < 5 || inn(P, x, li)); const on = r() < 0.35 ? 1 + Math.floor(r() * 2) : 0; for (let y = 0; y <= on && li + y < item(x).lines.length && !item(x).lines[li + y].hdr; y++) { one(x, li + y, 0.5 + r()); if (r() < 0.4) one(x, li + y, 0.5); } } one(k, ref, 1);
    }
    const w = readAloud(plan, items, { wps, r: rng(500 + seed * 100 + g) }), { ev, end } = listen(w, { r: rng(5500 + seed * 100 + g), style: "phone", live: 1 }), out = await beside(ev, end, { key: k, li: ref }, P), S = [];
    for (const x of w) { const p = S.at(-1); if (p && p.key === x.key && p.li === x.li) p.t1 = x.t1; else S.push({ key: x.key, li: x.li, t0: x.t0, t1: x.t1 }); }
    const at = t => { let v = null; for (const o of out) if (o.t <= t) v = o; return v && v.x; }, mine = x => inn(P, x.key, x.li); c.turns += S.length;
    S.forEach((x, i) => { const nx = S[i + 1] ? S[i + 1].t0 + 1.2 : end, p = S[i - 1]; if (mine(x)) { c.own++; if (p && !mine(p) && at(x.t0)) { const o = out.find(o => o.t > x.t0 && !o.x); if (o) c.gone.push(o.t - x.t0); else c.stays++; } return; } c.n++; for (let t = x.t0; t < nx; t += 0.1) { const v = at(t); if (v && tk(v) === tk(x)) { c.right++; c.soon.push(t - x.t0); if (t < x.t1) c.before++; break; } } });
    for (const o of out) if (o.x) { const i = S.findLastIndex(s => s.t0 <= o.t), near = S.slice(Math.max(0, i - 2), i + 2); if (!near.some(z => tk(z) === tk(o.x) || z.key === o.x.key && Math.abs(z.li - o.x.li) < 3)) c.wrong++; }
  }
  console.log(`${wps} a second: ${c.right} of ${c.n} Pramaans shown (${(100 * c.right / c.n).toFixed(0)}%), ${c.before} before they were over; half within ${q(c.soon, 0.5)} s, 9 in 10 within ${q(c.soon, 0.9)} s | one nobody sang ${c.wrong} times in ${c.turns} panktis | gone after ${q(c.gone, 0.5)} s, 9 in 10 within ${q(c.gone, 0.9)} s, still there ${c.stays}`);
}
process.exit(0);
