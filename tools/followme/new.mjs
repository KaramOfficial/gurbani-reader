/* The follower in js/follower.js, driven the way js/followme.js drives it */
import fs from "fs"; import path from "path"; import { fileURLToPath } from "url"; import { items, nextKey, search } from "./data.mjs";
const here = path.dirname(fileURLToPath(import.meta.url)); fs.writeFileSync("/tmp/fm-new-" + process.pid + ".mjs", fs.readFileSync(path.join(here, "../../js/follower.js")));
const { Follower, Ear, FL } = await import("/tmp/fm-new-" + process.pid + ".mjs"); fs.unlinkSync("/tmp/fm-new-" + process.pid + ".mjs");
if (process.env.FLO && FL) Object.assign(FL, JSON.parse(process.env.FLO));      // other settings, to compare
export const spent = { ms: 0, n: 0, max: 0 }; const SLOW = +process.env.SLOW || 0.5;          // s a search takes, on its own thread
export async function runNew(ev, end, near) {
  let T = 0; const shown = [], due = []; let last = "";
  const f = new Follower({ search: q => new Promise(r => due.push({ at: T + SLOW, r, q })), getItem: async k => items[k], nextKey, view: () => { const N = near.next; if (N && T >= N.t && !(f.place && f.place.key === N.key)) return { from: { key: N.key, li: N.from }, to: { key: N.key, li: N.to } }; const p = f.place || near, a = near.from != null && (!f.place || f.place.key === near.key && f.place.li >= near.from && f.place.li <= near.to) ? near.from : Math.max(0, p.li - 5); return { from: { key: p.key, li: a }, to: { key: p.key, li: a + 13 } }; }, near: () => f.place ? { key: f.place.key, li: f.place.li } : near, now: () => T, log: process.env.LOG ? (e, d) => console.log(T.toFixed(2), e, JSON.stringify(d)) : null }), ear = new Ear();
  const breathe = () => new Promise(r => setImmediate(r)); await f.start(); let down = null, tick = 0;
  const look = () => { const p = f.phase === "off" ? null : f.at(T), k = p ? p.key + p.li + "." + p.tok : ""; if (k !== last) { last = k; shown.push(p ? { t: T, key: p.key, li: p.li, tok: p.tok } : { t: T, key: null }); } };
  const until = async t => { while (T + 0.05 < t) { T += 0.05; for (const d of due.filter(d => d.at <= T)) { due.splice(due.indexOf(d), 1); d.r(search(d.q)); await breathe(); await breathe(); await breathe(); } if (T - tick > 1) { tick = T; f.tick(T); } look(); } T = t; };
  for (const e of ev) {
    await until(e.t); const a = performance.now();
    if (e.type === "start") { ear.reset(); if (down != null && f.lastT > down - 1.5) f.lost(T - down); down = null; }
    if (e.type === "speech") f.speech(T);
    if (e.type === "end") { const o = f.open.map(s => s.w); if (o.length) f.hear(o, [], T); down = T; }
    if (e.type === "result") { const { done, open } = ear.take(e.results, e.index, T); f.hear(done, open, T); }
    const ms = performance.now() - a; spent.ms += ms; spent.n++; spent.max = Math.max(spent.max, ms); await breathe(); look();
  }
  await until(end); f.stop(); return shown;
}
