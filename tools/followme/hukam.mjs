/* A hukam read with its Shabad alone on the page (13.2, from t125), as Karam told it on Dec 30: some mangal panktis, Waheguru ji ka Khalsa, the title and the first line or two twice, the whole
   Shabad, its last panktis twice, Fateh, the title and first lines, Fateh.   node tools/followme/hukam.mjs [Shabads a tempo] [seed]   (GC, GS as in run.mjs). Simulated readings (sim.mjs): no real voice
   ALL=1: the same readings with all of Gurbani as the text, as before t125.   PLAIN=1: only the Shabad, read once through
   right: of the time the Shabad is read, how long the pankti said is the one shown; ahead, behind: a later or an earlier one is; far: times the light went more than two panktis off;
   again: s from the title said again to the light being there, and how often it never was; mangal: of the time something else is said first, how long a pankti was shown; out: times outside the Shabad; asks: offers */
import { rng, readAloud, listen, spoken } from "./sim.mjs"; import { item, items } from "./data.mjs"; import { WAYS } from "./new.mjs";
const per = +process.argv[2] || 12, seed = +process.argv[3] || 1, way = WAYS[process.env.WAYS || "stay"], ALL = !!process.env.ALL, PLAIN = !!process.env.PLAIN;
const q = (A, p) => { A = A.slice().sort((x, y) => x - y); return A.length ? A[Math.min(A.length - 1, Math.floor(p * A.length))].toFixed(1) : "-"; };
const W = (text, key) => ({ key, lines: [{ text, words: text.split(" ").map(word => ({ word, start: 0, end: 0.6 })) }] }), own = { "w:1": W("ਵਾਹਿਗੁਰੂ ਜੀ ਕਾ ਖਾਲਸਾ", "w:1"), "w:2": W("ਵਾਹਿਗੁਰੂ ਜੀ ਕੀ ਫਤਿਹ", "w:2"), "w:3": W("ਸਤਿਨਾਮ ਵਾਹਿਗੁਰੂ ਸਾਹਿਬ ਜੀ", "w:3") }, all = new Proxy({}, { get: (_, k) => own[k] || items[k] });
/* a Shabad of 8 to 34 panktis, title and all, on one Ang or over two */
function shabad(r) { for (;;) { const a = 14 + Math.floor(r() * 1330), F = [a, a + 1].flatMap(x => item("a:" + x).lines.map((l, idx) => ({ key: "a:" + x, idx, l }))), T = i => F[i].l.hdr || F[i].l.text.startsWith("ੴ"), H = F.map((_, i) => i).filter(i => i && T(i) && !T(i - 1) && /ਮਹਲਾ/.test(F[i].l.text)); if (H.length < 2) continue; const z = Math.floor(r() * (H.length - 1)), L = F.slice(H[z], H[z + 1]); if (L.length < 8 || L.length > 34) continue; const only = []; for (const x of L) { const p = only[only.length - 1]; if (p && p.key === x.key) p.to = x.idx; else only.push({ key: x.key, from: x.idx, to: x.idx }); } return { L, only, t: L.findIndex(x => !(x.l.hdr || x.l.text.startsWith("ੴ"))) }; } }
function plan(x, r) {
  const P = [], say = (key, li, pause) => P.push({ key, li, lines: 1, pause: P.length ? pause : 0 }), gap = () => 0.3 + r() * (r() < 0.2 ? 5 : 1.2), L = (a, b) => { for (let i = a; i < b; i++) say(x.L[i].key, x.L[i].idx, gap()); }, n = x.L.length, some = m => 1 + Math.floor(r() * m);
  if (PLAIN) { L(0, n); return P; } const m = "a:" + (1 + Math.floor(r() * 1400)), at = Math.floor(r() * (item(m).lines.length - 3)); for (let i = 0, k = some(3); i < k; i++) say(m, at + i, gap()); say("w:3", 0, 1.5); say("w:1", 0, 0.5); say("w:2", 0, 0.4);
  const f = some(2); L(0, x.t + f); L(x.t, x.t + f); P.at(-f).mark = 1; L(x.t, n); L(n - some(2), n); if (r() < 0.6) { say("w:1", 0, 1.5); say("w:2", 0, 0.4); } P.again = P.length; L(0, x.t + f); if (r() < 0.6) { say("w:1", 0, 1.5); say("w:2", 0, 0.4); } return P;
}
for (const [name, wps] of [["slow, 1 a second", 1], ["1.5 a second", 1.5], ["2.4 a second", 2.4]]) {
  const c = { all: 0, right: 0, ahead: 0, behind: 0, far: 0, again: [], never: 0, mangal: 0, mall: 0, out: 0, asks: 0 };
  for (let i = 0; i < per; i++) {
    const r = rng(seed * 7919 + i), x = shabad(r), P = plan(x, r), w = P.flatMap((p, n) => [n]).length && readAloud(P, all, { wps, r: rng(seed * 31 + i) }), { ev, end } = listen(w, { r: rng(seed * 97 + i), style: "phone", live: 1 }), a = x.L[0];
    const sh = await way(ev, end, { key: a.key, li: a.idx, ...(ALL ? {} : { only: x.only }) }), ix = p => x.L.findIndex(l => l.key === p.key && l.idx === p.li); c.asks += sh.offers.length;
    /* where the second title begins: the last time the title is said */
    let ag = -1; if (P.again) { for (let j = w.length - 1; j >= 0; j--) if (ix(w[j]) === 0 && (j === 0 || ix(w[j - 1]) !== 0)) { ag = j; break; } } let first = w.findIndex(y => ix(y) >= 0);
    let j = 0, z = -1, off = false, out = false, got = null;
    for (let t = w[0].t0; t < w.at(-1).t1; t += 0.1) { while (j + 1 < w.length && w[j + 1].t0 <= t) j++; while (z + 1 < sh.length && sh[z + 1].t <= t) z++; if (t > w[j].t1 + 1) continue; const p = sh[z], at = ix(w[j]);
      if (at < 0) { if (j < first) { c.mall++; if (p && p.key) c.mangal++; } continue; } c.all++; if (!p || !p.key) continue; const s = ix(p); if (s < 0) { if (!out) c.out++; out = true; continue; } out = false;
      if (s === at) c.right++; else if (s > at) c.ahead++; else c.behind++; const o = Math.abs(s - at) > 2; if (o && !off && !(ag >= 0 && j >= ag && got == null)) c.far++; off = o; if (ag >= 0 && j >= ag && got == null && s <= x.t + 1) got = t - w[ag].t0; }
    if (ag >= 0) got == null ? c.never++ : c.again.push(got);
  }
  const pc = (a, b) => (100 * a / Math.max(1, b)).toFixed(0) + "%"; console.log(name.padEnd(17), "right", pc(c.right, c.all), "ahead", pc(c.ahead, c.all), "behind", pc(c.behind, c.all), "| far", c.far, "| again, half and 9 in 10:", q(c.again, .5), q(c.again, .9), "s, never", c.never, "of", per, "| mangal", pc(c.mangal, c.mall), "| out", c.out, "asks", c.asks);
}
process.exit(0);
