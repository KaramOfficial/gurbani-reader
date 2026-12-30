/* The followers in js/follower.js and js/keeper.js, driven the way js/followme.js drives it */
import fs from "fs"; import { items, nextKey, search } from "./data.mjs";
const VER = /BUILD = "([^"]+)"/.exec(fs.readFileSync(new URL("../../js/config.js", import.meta.url), "utf8"))[1];      // the same modules the follower's own imports name
const { Follower, Ear, FL } = await import("../../js/follower.js?v=" + VER), { Keeper, Stayer, KL, SL } = await import("../../js/keeper.js?v=" + VER);
if (process.env.FLO) Object.assign(FL, JSON.parse(process.env.FLO));      // other settings, to compare
if (process.env.KLO) Object.assign(KL, JSON.parse(process.env.KLO));
if (process.env.SLO) Object.assign(SL, JSON.parse(process.env.SLO));
export const spent = { ms: 0, n: 0, max: 0 }; const SLOW = +process.env.SLOW || 0.5;          // s a search takes, on its own thread
export const runNew = (ev, end, near, _, see) => run(Follower, ev, end, near, see);         // follower 2, t96 to t99
export const runKeep = (ev, end, near, _, see) => run(Keeper, ev, end, near, see);         // follower 3, from t100
export const runStay = (ev, end, near, _, see) => run(Stayer, ev, end, near, see);         // follower 4, from t108
class Fixed extends Keeper {} Fixed.prototype.join = Stayer.prototype.join;      // follower 3 with the light's place kept as the text moves on, and nothing else of 4
export { Stayer };
export const runFixed = (ev, end, near, _, see) => run(Fixed, ev, end, near, see), WAYS = { new: runNew, keep: runKeep, fixed: runFixed, stay: runStay };
const LULLS = [];      // what the reader's silences have been, kept from one start to the next as the app keeps it
async function run(Which, ev, end, near, see) {
  /* near.only: one Shabad alone on the page, [{ key, from, to }], as js/followme.js gives it to the follower */
  const P = near.only || null, cut = {}, text = k => { const it = items[k]; if (!it || !P) return it; const p = P.find(x => x.key === k); return cut[k] = cut[k] || (p ? { ...it, lines: it.lines.map((l, i) => i >= p.from && i <= p.to ? l : { text: "", words: [] }) } : null); };
  const next = k => { if (!P) return nextKey(k); const i = P.findIndex(p => p.key === k); return P[i + 1] ? P[i + 1].key : P[0].key; };
  let T = 0, stopped = null; const shown = [], due = []; let last = ""; shown.offers = [];
  const f = new Which({ lulls: process.env.ALONE ? null : LULLS, onOffer: o => { if (o) shown.offers.push({ t: T, at: o.at }); }, search: q => P ? Promise.resolve([]) : new Promise(r => due.push({ at: T + SLOW, r, q })), alone: () => P && { parts: P, key: P[0].key, li: P[0].from }, getItem: async k => text(k), nextKey: next, view: () => { const N = near.next; if (N && T >= N.t && !(f.place && f.place.key === N.key)) return { from: { key: N.key, li: N.from }, to: { key: N.key, li: N.to } }; const p = f.place || near, a = near.from != null && (!f.place || f.place.key === near.key && f.place.li >= near.from && f.place.li <= near.to) ? near.from : Math.max(0, p.li - 5); return { from: { key: p.key, li: a }, to: { key: p.key, li: a + 13 } }; }, stopped: () => stopped, near: () => f.place ? { key: f.place.key, li: f.place.li } : near, now: () => T, log: process.env.LOG ? (e, d) => console.log(T.toFixed(2), e, JSON.stringify(d)) : null }), ear = new Ear();
  const breathe = () => new Promise(r => setImmediate(r)); await f.start(); let down = null, tick = 0;
  const look = () => { const p = f.phase === "off" ? null : f.at(T), k = p ? p.key + p.li + "." + p.tok : ""; if (k !== last) { last = k; shown.push(p ? { t: T, key: p.key, li: p.li, tok: p.tok } : { t: T, key: null }); } };
  const until = async t => { while (T + 0.05 < t) { T += 0.05; for (const d of due.filter(d => d.at <= T)) { due.splice(due.indexOf(d), 1); d.r(search(d.q)); await breathe(); await breathe(); await breathe(); } if (T - tick > 1) { tick = T; f.tick(T); } look(); } T = t; };
  for (const e of ev) {
    if (near.reopen && e.t > near.reopen) { await until(near.reopen); near = { ...near, reopen: 0 }; if (f.kept) stopped = { key: f.place.key, li: f.place.li, tok: f.place.tok }; f.stop(); look(); ear.reset(); await f.start(); await breathe(); down = null; }      // Follow me closed, and opened again
    await until(e.t); const a = performance.now();
    if (e.type === "start") { if (f.ears) f.ears(true, T); ear.reset(); if (down != null && f.lastT > down - 1.5) f.lost(T - down); down = null; }
    if (e.type === "speech") f.speech(T);
    if (e.type === "error" && f.ears) f.ears(false, T, true);
    if (e.type === "tap" && f.offer) await f.take();      // they said yes to the place offered
    if (e.type === "end") { const o = f.open.map(s => s.w); if (o.length) f.hear(o, [], T); down = T; if (f.ears) f.ears(false, T); }
    if (e.type === "result") { const { done, open } = ear.take(e.results, e.index, T); f.hear(done, open, T); }
    const ms = performance.now() - a; spent.ms += ms; spent.n++; spent.max = Math.max(spent.max, ms); await breathe(); look(); if (see) see(T, f);
  }
  await until(end); f.stop(); return shown;
}
