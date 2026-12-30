/* A real reading, from the app's own log (Menu > Follow me log > Send or Copy, from t100), played to the followers again (SPEC 13.13).
   node tools/followme/log.mjs <file with the log> [which: new,keep,stay] [the nth start in the log, from 1; the last one if left out]   (GC, GS as in run.mjs)
   Prints what was heard and where each follower put the place. The words and their times are real; nothing says where the reader truly was. */
import fs from "fs"; import { items } from "./data.mjs"; import { WAYS } from "./new.mjs";
/* the log's nth start, as the speech service's events */
export function reading(file, nth) {
  const L = fs.readFileSync(file, "utf8").split("\n"), all = [];
  let day = 0, last = -1; for (const l of L) { const m = /^(\d\d):(\d\d):(\d\d\.\d+) (\S+) ?(.*)$/.exec(l.trim()); if (!m) continue; let t = +m[1] * 3600 + +m[2] * 60 + +m[3]; if (t + day < last - 3600) day += 86400; t += day; last = t; let d = null; try { d = m[5] ? JSON.parse(m[5]) : null; } catch { d = m[5]; } all.push({ t, e: m[4], d }); }
  const starts = all.map((x, i) => x.e === "start" ? i : -1).filter(i => i >= 0), at = starts[nth ? nth - 1 : starts.length - 1]; if (at == null) { throw new Error("no start of Follow me in this log"); }
  const t0 = all[at].t, part = []; for (let i = at; i < all.length && !(i > at && all[i].e === "start") && all[i].e !== "stop"; i++) part.push(all[i]);
  const ev = []; let res = []; for (const x of part) { const t = x.t - t0;
    if (x.e === "mic.on") { res = []; ev.push({ t, type: "start" }); } else if (x.e === "mic.off") ev.push({ t, type: "end" }); else if (x.e === "mic.error") { if (x.d && !/no-speech|aborted/.test(x.d.err)) ev.push({ t, type: "error" }); } else if (x.e === "speech") ev.push({ t, type: "speech" });
    else if (x.e === "res") { if (x.d.k) x.d.t = res[x.d.i].text.split(/\s+/).slice(0, x.d.k).concat(x.d.t || []).join(" "); res = res.slice(0, Math.max(x.d.i, 0)); while (res.length < x.d.i) res.push({ text: "", final: true, conf: 0 }); res = res.concat([{ text: x.d.t, final: !!x.d.f, conf: x.d.c || 0 }]); ev.push({ t, type: "result", index: x.d.i, results: res }); } }
  if (!ev.some(e => e.type === "result")) { throw new Error("nothing heard in this reading, or the log is from before t100"); }
  return { ev, near: all[at].d.near || { key: "b:japji", li: 0 }, end: ev[ev.length - 1].t + 4 };
}
if (process.argv[1] && process.argv[1].endsWith("log.mjs")) {
const [, , file, ways = "keep,stay", nth] = process.argv, { ev, near, end } = reading(file, nth); if (process.env.ONLY) near.only = process.env.ONLY.split(",").map(x => { const [, key, from, to] = /^(.+):(\d+)-(\d+)$/.exec(x); return { key, from: +from, to: +to }; });      // ONLY=a:703:18-36,a:704:0-10: with that Shabad alone on the page
const rows = ev.filter(e => e.type === "result").map(e => [e.t, 0, "heard " + (e.results[e.index].final ? "" : "… ") + e.results[e.index].text]);
const text = p => { const l = items[p.key] && items[p.key].lines[p.li]; return l ? l.text : ""; };
for (const w of ways.split(",")) { const sh = await WAYS[w](ev, end, near); let p = null, back = 0, away = 0;
  for (const s of sh) { if (!s.key || p && p.key === s.key && p.li === s.li) continue; if (p && p.key === s.key && s.li < p.li) back++; if (p && p.key !== s.key) away++; rows.push([s.t, 1, w.padEnd(5) + s.key + ":" + s.li + "  " + text(s)]); p = s; }
  sh.offers.forEach(o => rows.push([o.t, 1, w.padEnd(5) + "offers " + o.at])); console.log(w, "panktis shown", rows.filter(r => r[2].startsWith(w.padEnd(5)) && !/offers/.test(r[2])).length, "steps back", back, "to another text", away); }
rows.sort((a, b) => a[0] - b[0] || a[1] - b[1]).forEach(r => console.log(r[0].toFixed(2).padStart(7), r[2]));
}
