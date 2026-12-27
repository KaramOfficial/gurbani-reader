/* A real reading's log against where the reader truly was, worked out by hand from it: node tools/followme/real.mjs <log> <truth: "s  pankti.word" a line, "stop" where nothing tells> [new,keep]
   Prints, from the first anchor on: how far the light is from the reader in words, seconds lost (more than 8 words off), and each time the light went back. */
import fs from "fs"; import { items } from "./data.mjs"; import { runNew, runKeep } from "./new.mjs"; import { reading } from "./log.mjs";
const [, , file, truth, ways = "new,keep"] = process.argv, R = reading(file), key = R.near.key, L = items[key].lines, base = []; let n = 0; for (const l of L) { base.push(n); n += l.text.split(/\s+/).length; }
const ix = (li, tok) => base[li] + tok, parts = [[]]; for (const l of fs.readFileSync(truth, "utf8").split("\n")) { if (/^stop/.test(l)) parts.push([]); else if (/^\d/.test(l)) { const [t, p] = l.split(/\s+/), [a, b] = p.split("."); parts[parts.length - 1].push([+t, ix(+a, +b)]); } }
const at = t => { for (const P of parts) for (let i = 0; i + 1 < P.length; i++) if (t >= P[i][0] && t < P[i + 1][0]) return P[i][1] + (P[i + 1][1] - P[i][1]) * (t - P[i][0]) / (P[i + 1][0] - P[i][0]); return null; };
for (const w of ways.split(",")) {
  const sh = await (w === "new" ? runNew : runKeep)(R.ev, R.end, R.near), off = [], back = []; let lost = 0, run = null, p = null; const lostAt = [];
  for (let t = parts[0][0][0], k = 0; t < R.end; t += 0.1) { const a = at(t); while (k + 1 < sh.length && sh[k + 1].t <= t) k++; const y = sh[k]; if (a == null) { if (run != null) { lostAt.push([run, t]); run = null; } continue; } const d = y && y.key === key ? ix(y.li, y.tok) - a : 99; off.push(d); if (Math.abs(d) > 8) { lost += 0.1; if (run == null) run = t; } else if (run != null) { lostAt.push([run, t]); run = null; } }
  for (const y of sh) { if (!y.key) continue; if (p && p.key === y.key && ix(y.li, y.tok) < ix(p.li, p.tok)) back.push(`${y.t.toFixed(1)}s ${p.li}.${p.tok}→${y.li}.${y.tok}`); p = y; }
  const q = off.slice().sort((a, b) => a - b), g = x => q[Math.floor(x * q.length)].toFixed(1);
  console.log(w.padEnd(5), "words off, 1/10 half 9/10:", g(.1), g(.5), g(.9), "| within 3 words", Math.round(100 * off.filter(d => Math.abs(d) <= 3).length / off.length) + "%", "| lost", lost.toFixed(1) + "s", lostAt.filter(x => x[1] - x[0] > 0.7).map(x => x[0].toFixed(0) + "-" + x[1].toFixed(0)).join(" "), "| back", back.length, back.join("; "));
}
