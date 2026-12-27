/* Follow me's search, on a thread of its own (§13.2, from t95). The Pankti
   Search matcher (vendor/, unedited) takes a third of a second and more for
   each search, and on the page's own thread every one of them stopped the
   page, the highlight and the words coming in. Here it stops nothing.

   This file is both sides: opened as a Worker it is the search; imported by
   the page it is searchAway(text), which falls back to the page's own search
   where a Worker can't start. */

const inWorker = typeof WorkerGlobalScope !== "undefined" && self instanceof WorkerGlobalScope;

/* ---------- the worker ---------- */
if (inWorker) {
  const q = new URL(self.location.href).searchParams, BASE = q.get("base"), V = q.get("v");
  let ready = null; const panktis = [], got = {};
  const json = u => fetch(u).then(r => { if (!r.ok) throw new Error("HTTP " + r.status); return r.json(); });
  /* the vendor files are plain scripts that hang themselves on the global */
  const load = async () => {
    for (const f of ["transliterate", "skeleton", "matcher"]) (0, eval)(await fetch(new URL("../vendor/search-" + f + ".js?v=" + V, self.location.href)).then(r => { if (!r.ok) throw new Error("HTTP " + r.status); return r.text(); }));
    const [m, vocab, tri] = await Promise.all(["manifest", "vocab", "trigrams"].map(n => json(BASE + n + ".json")));
    let next = 0; const shards = m.shards.map(s => { const o = { file: s.file, from: next, to: next + s.panktis - 1 }; next += s.panktis; return o; });
    return { shards, matcher: new self.PanktiMatcher.Matcher(vocab, panktis, tri) };
  };
  const shard = f => got[f] || (got[f] = json(BASE + f).then(rows => { rows.forEach(r => { panktis[r.id] = r; }); }).catch(e => { delete got[f]; throw e; }));
  self.onmessage = async ev => {
    const { id, text } = ev.data;
    try {
      ready = ready || load().catch(e => { ready = null; throw e; }); const { shards, matcher } = await ready;
      if (!text) { self.postMessage({ id, res: [] }); return; }
      const ids = matcher.candidates(self.PanktiMatcher.foldHeard(text)), need = new Set(ids.map(i => shards.find(s => i >= s.from && i <= s.to)).filter(Boolean).map(s => s.file));
      await Promise.all([...need].map(shard));
      const res = matcher.search(text, 30).filter(r => panktis[r.id] && (r.bani || r.src !== "D" && r.ang != null) && r.line != null)     // Dasam outside a reader Bani has no place here
        .map(r => ({ key: r.bani ? "b:" + r.bani : "a:" + r.ang, li: r.line, score: r.score, text: r.text || panktis[r.id].t || "" }));
      self.postMessage({ id, res });
    } catch (e) { self.postMessage({ id, err: String(e && e.message || e) }); }
  };
}

/* ---------- the page ---------- */
let w = null, n = 0, restT = 0; const wait = new Map();
const KEEP_MS = 180000;                      // its index stays ready this long after Follow me stops
export function openSearch(base, v) {
  clearTimeout(restT); restT = 0; if (w) return true;
  try {
    w = new Worker(new URL("./fmsearch.js?v=" + v + "&base=" + encodeURIComponent(base), import.meta.url), { type: "module" });
    w.onmessage = ev => { const p = wait.get(ev.data.id); if (!p) return; wait.delete(ev.data.id); clearTimeout(p.t); ev.data.err ? p.no(new Error(ev.data.err)) : p.ok(ev.data.res); };
    w.onerror = () => { drop("worker failed"); };
  } catch { w = null; return false; }
  ask("").catch(() => {});                     // fetch the index now, before the first words
  return true;
}
function drop(why) { if (w) w.terminate(); w = null; wait.forEach(p => { clearTimeout(p.t); p.no(new Error(why)); }); wait.clear(); }
function ask(text, ms = 30000) { return new Promise((ok, no) => { const id = ++n; wait.set(id, { ok, no, t: setTimeout(() => { wait.delete(id); no(new Error("slow")); }, ms) }); w.postMessage({ id, text }); }); }
/* the places a stretch of heard words may be: [{ key, li, score, text }] */
export async function searchAway(text, fallback) {
  if (!w) return fallback(text);
  try { return await ask(text, 8000); } catch (e) { if (w) throw e; return fallback(text); }
}
export function restSearch() { clearTimeout(restT); restT = setTimeout(() => drop("rest"), KEEP_MS); }
