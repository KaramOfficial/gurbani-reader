/* A Shabad sung (13.3, from t123): the refrain two or three times, a pankti, its second half again and again, back to the refrain, music between, slow or quicker.
   node tools/followme/kirtan.mjs [Shabads a tempo] [seed]   (GC, GS as in run.mjs). Simulated readings (sim.mjs): no real voice
   right: of the time after each first word, how long the pankti sung is the one shown; ahead: a later one is; turn: s from a pankti's first word to that pankti shown; asks: offers a minute; next: times the light went into another Shabad */
import { rng, readAloud, listen, spoken } from "./sim.mjs"; import { item, items } from "./data.mjs"; import { WAYS } from "./new.mjs";
const per = +process.argv[2] || 12, seed = +process.argv[3] || 1, way = WAYS[process.env.WAYS || "stay"], n = (k, li) => spoken(item(k).lines[li]).length;
const q = (A, p) => { A = A.slice().sort((x, y) => x - y); return A.length ? A[Math.min(A.length - 1, Math.floor(p * A.length))].toFixed(1) : "-"; };
/* a Shabad of 5 to 14 panktis on one Ang, with its Rahao */
function shabad(r) { for (;;) { const k = "a:" + (90 + Math.floor(r() * 1200)), L = item(k).lines, H = L.map((l, i) => l.hdr ? i : -1).filter(i => i >= 0), z = Math.floor(r() * (H.length - 1)); if (z < 0 || H.length < 2) continue; let a = H[z] + 1; const b = H[z + 1]; const ref = L.findIndex((l, i) => i >= a && i < b && /ਰਹਾਉ/.test(l.text)); if (b - a < 5 || b - a > 14 || ref < 0) continue; let ok = true; for (let i = a; i < b; i++) if (n(k, i) < 4) ok = false; if (ok) return { k, a, b, ref: r() < 0.3 ? a : ref }; } }
function plan(x, r) {
  const P = [], gap = () => { const z = r(); return z < 0.6 ? 0.3 + r() : z < 0.9 ? 2 + 4 * r() : 8 + 14 * r(); }, half = li => { const t = item(x.k).lines[li].text.split(/\s+/); const i = t.findIndex(w => /;$/.test(w)); return i > 0 && i < t.length - 3 ? i + 1 : 0; };
  const sing = (li, times, tail) => { for (let i = 0; i < times; i++) P.push({ key: x.k, li, lines: 1, pause: P.length ? gap() : 0 }); const h = tail && half(li); if (h) for (let i = 0; i < tail; i++) P.push({ key: x.k, li, tok: h, lines: 1, pause: gap() }); };
  const some = m => Math.floor(r() * (m + 1)); sing(x.ref, 2 + some(1), some(1)); let c = 0;
  for (let li = x.a; li < x.b; li++) { if (li === x.ref) continue; sing(li, 1 + some(1), some(2)); if (++c % 2 === 0) sing(x.ref, 1 + some(1), 0); } return P;
}
for (const [name, wps] of [["slow, 0.8 a second", 0.8], ["1.3 a second", 1.3], ["quick, 2.2 a second", 2.2]]) {
  const c = { all: 0, right: 0, ahead: 0, turn: [], never: 0, asks: 0, min: 0, next: 0 };
  for (let i = 0; i < per; i++) {
    const r = rng(seed * 7919 + i), x = shabad(r), P = plan(x, r), w = readAloud(P, items, { wps, r: rng(seed * 31 + i) }), { ev, end } = listen(w, { r: rng(seed * 97 + i), style: "phone", live: 1 }), sh = await way(ev, end, { key: x.k, li: x.ref });
    c.min += end / 60; c.asks += sh.offers.length; let j = 0, z = -1, from = 0, got = true, out = false;
    for (let t = w[0].t0; t < w.at(-1).t1; t += 0.1) { while (j + 1 < w.length && w[j + 1].t0 <= t) { j++; if (w[j].li !== w[j - 1].li) { if (!got) c.never++; got = false; from = w[j].t0; } } while (z + 1 < sh.length && sh[z + 1].t <= t) z++; if (t > w[j].t1 + 1.5) continue;      // music
      const p = sh[z]; if (!p || !p.key) continue; c.all++; const d = p.key === x.k ? p.li - w[j].li : 99; if (!d) { c.right++; if (!got) { got = true; c.turn.push(t - from); } } else if (d > 0) c.ahead++; const o = p.key !== x.k || p.li < x.a - 1 || p.li >= x.b; if (o && !out) c.next++; out = o; }
  }
  console.log(name.padEnd(20), "right", (100 * c.right / c.all).toFixed(0) + "%", "ahead", (100 * c.ahead / c.all).toFixed(0) + "%", "| turn, half and 9 in 10:", q(c.turn, .5), q(c.turn, .9), "s; never", c.never, "of", c.never + c.turn.length, "| asks", (c.asks / c.min).toFixed(2), "| into another Shabad", c.next, "| min", c.min.toFixed(0));
}
process.exit(0);
