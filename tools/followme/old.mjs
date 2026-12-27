/* Follow me as it was at t94, driven the way js/followme.js drove it: words two guesses agree on, the
   Cracker window, the outside search. The follower and the aligner are the app's own files. */
import fs from "fs"; import path from "path"; import { fileURLToPath } from "url"; import { createRequire } from "module"; import { items, nextKey, search } from "./data.mjs";
const here = path.dirname(fileURLToPath(import.meta.url)), GR = path.join(here, "../..");
fs.writeFileSync(`/tmp/fm-aligner-${process.pid}.cjs`, fs.readFileSync(GR + "/vendor/cracker-aligner.js")); fs.writeFileSync(`/tmp/fm-core-${process.pid}.mjs`, fs.readFileSync(GR + "/js/followcore.js"));
const A = createRequire(import.meta.url)(`/tmp/fm-aligner-${process.pid}.cjs`), { FollowCore, textKey } = await import(`/tmp/fm-core-${process.pid}.mjs`);
export async function runOld(ev, end, near) {
  let T = 0, pos = null, last = 0; const shown = [], view = () => pos ? pos.key : near.key;
  const twin = async pick => { const homes = [...new Set([pos && pos.key, view()].filter(Boolean))]; if (homes.includes(pick.key)) return null; const want = textKey(pick.text); if (!want) return null;
    for (const k of homes) { const it = items[k]; let best = -1; const from = pos && pos.key === k ? pos.li : 0; it.lines.forEach((l, i) => { if (textKey(l.text) === want && (best < 0 || Math.abs(i - from) < Math.abs(best - from))) best = i; }); if (best >= 0) return { key: k, li: best }; } return null; };
  let kept = null;
  const core = new FollowCore({ Tracker: A.Tracker, foldWord: A.foldWord, sim: A.sim, search: async t => search(t), getItem: async k => items[k], nextKey, near: view, twin, now: () => T * 1000,
    onPos: p => { if (p) { pos = p; kept = p; } else pos = null; shown.push(p ? { t: T, key: p.key, li: p.li, tok: p.tok < 0 ? 999 : p.tok } : { t: T, key: null }); }, onPhase() {} });
  core.start(); let st = {}, lf = {};
  const breathe = () => new Promise(r => setImmediate(r));
  const hear = async w => { const pause = last && T - last > 1; if (last && T - last > 1.5) core.gap((T - last) * 1000); last = T; core.heard(w, pause); await breathe(); };
  const feed = async (i, tr, fin) => { const ws = tr.split(/\s+/); if (fin && lf[i] === tr) { delete st[i]; return; } const s = st[i] || (st[i] = { last: [], fed: 0 });
    if (fin) { for (const w of ws.slice(s.fed)) await hear(w); lf[i] = tr; delete st[i]; } else { let k = 0; while (k < s.last.length && k < ws.length && s.last[k] === ws[k]) k++; if (k > s.fed) { const n = ws.slice(s.fed, k); s.fed = k; for (const w of n) await hear(w); } s.last = ws; } };
  let tick = 1;
  for (const e of ev) { while (tick < e.t) { T = tick; core.tick(); tick++; } T = e.t; if (e.type === "start") { st = {}; lf = {}; } if (e.type === "result") for (let i = e.index; i < e.results.length; i++) await feed(i, e.results[i].text.trim(), e.results[i].final); }
  core.stop(); shown.pop(); return shown;
}
