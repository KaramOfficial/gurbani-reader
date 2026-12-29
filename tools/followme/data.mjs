/* The reader's items and the Pankti Search matcher, read from checkouts, for the replay (no page).
   GC = a gurbani-checker checkout, GS = a gurbani-voice-search checkout */
import fs from "fs"; import { createRequire } from "module"; import { fileURLToPath } from "url"; import path from "path";
const here = path.dirname(fileURLToPath(import.meta.url)), GR = path.join(here, "../.."), GC = process.env.GC || path.join(GR, "../gurbani-checker"), GS = process.env.GS || path.join(GR, "../gurbani-voice-search");
const src = fs.readFileSync(GR + "/js/data.js", "utf8"), grab = (a, b) => src.slice(src.indexOf(a), src.indexOf(b));
/* the header rule and the timed word, from the app's own file, so they never drift */
const { isHeader, timedWord } = new Function(grab("const HEAD_STRONG", "const isMool").replace(/export /g, "") + grab("export function timedWord", "function line(r)").replace(/export /g, "") + ";return { isHeader, timedWord };")();
const line = ([start, end, text, ws]) => ({ text, start, end, words: ws.map(timedWord), hdr: isHeader(text) });
const cache = new Map(), CHAIN = ["japji", "jaap", "tav", "chaupai", "anand", "sukhmani"];
export function item(key) {
  if (cache.has(key)) return cache.get(key);
  /* x:<ang> is made up: that Ang with its fifth line written three times running (the texts hold one such line) */
  if (key[0] === "x") { const b = item("a:" + key.slice(2)); const it = { key, lines: [...b.lines.slice(0, 5), b.lines[4], ...b.lines.slice(4)].map(l => ({ ...l })) }; cache.set(key, it); return it; }
  const f = `${GC}/reader-v6fast/${key[0] === "a" ? "ang" : "bani"}/${key.slice(2)}.json`; let it = null;
  if (fs.existsSync(f)) { const j = JSON.parse(fs.readFileSync(f, "utf8")); it = { key, lines: j.l ? j.l.map(line) : j.g.flatMap(g => g[1].map(line)) }; }
  cache.set(key, it); return it;
}
export const items = new Proxy({}, { get: (_, k) => item(k) });
/* LOOP=b:japji: that Bani goes on into itself, as a daily goal in ReadGurbani does */
export const nextKey = k => (process.env.LOOP || "").split(",").includes(k) ? k : k[0] === "a" ? (+k.slice(2) < 1430 ? "a:" + (+k.slice(2) + 1) : null) : CHAIN[CHAIN.indexOf(k.slice(2)) + 1] && CHAIN.includes(k.slice(2)) ? "b:" + CHAIN[CHAIN.indexOf(k.slice(2)) + 1] : null;
const req = createRequire(import.meta.url);
const MEMO = process.env.MEMO && process.env.MEMO + "-" + process.pid; let m = null; const memo = new Map();
if (process.env.MEMO) for (const f of fs.readdirSync(path.dirname(process.env.MEMO))) if (f.startsWith(path.basename(process.env.MEMO))) for (const l of fs.readFileSync(path.join(path.dirname(process.env.MEMO), f), "utf8").split("\n")) if (l) { const [k, v] = JSON.parse(l); memo.set(k, v); }     // searches already done by an earlier run
 export const cost = { n: 0, ms: 0 };
export function search(text, n = 30) {
  const id = n + text; if (memo.has(id)) return memo.get(id);
  if (!m) { fs.writeFileSync(`/tmp/fm-matcher-${process.pid}.cjs`, fs.readFileSync(GR + "/vendor/search-matcher.js")); m = req(`/tmp/fm-matcher-${process.pid}.cjs`).Matcher.loadFromDir(GS + "/data"); }
  const t = performance.now();
  const out = m.search(text, n).filter(r => (r.bani || r.src !== "D" && r.ang != null) && r.line != null).map(r => ({ key: r.bani ? "b:" + r.bani : "a:" + r.ang, li: r.line, score: r.score, text: r.text || (m.panktis[r.id] || {}).t || "" }));
  cost.n++; cost.ms += performance.now() - t; memo.set(id, out); if (MEMO) fs.appendFileSync(MEMO, JSON.stringify([id, out.slice(0, 30)]) + "\n"); return out;
}
