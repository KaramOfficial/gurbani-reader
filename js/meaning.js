/* §7.14 Search by meaning: describe a pankti in English, in your own words,
   and the panktis closest in meaning come back, ranked, each with its English
   meaning and where it lives. The model and the vectors run in a worker
   (meaningworker.js) and are downloaded once (stored on the device); the
   panktis' text comes in small files, only for the results shown. */

import { MEANING_BASE, baniById } from "./config.js?v=t48.2";
import { esc, paNum, cleanText, rlog, ls } from "./util.js?v=t48.2";
import * as E from "./engine.js?v=t48.2";

const SHOW = 10;
let worker = null, ready = false, readyInfo = null, loadPromise = null, seq = 0, onProgress = null;
const pending = new Map(), shards = {}, shardPromises = {};
const base = () => new URL(MEANING_BASE, document.baseURI).href;

function getWorker() {
  if (worker) return worker;
  worker = new Worker(new URL("./meaningworker.js?v=t48.2", import.meta.url), { type: "module" });
  worker.onmessage = ev => {
    const m = ev.data || {};
    if (m.type === "progress") { onProgress && onProgress(m.got, m.total); return; }
    if (m.type === "ready") { const p = pending.get("load"); pending.delete("load"); p && p.res(m); return; }
    const p = pending.get(m.type === "error" && m.id == null ? "load" : m.id);
    if (!p) return;
    pending.delete(m.type === "error" && m.id == null ? "load" : m.id);
    if (m.type === "error") p.rej(new Error(m.msg)); else p.res(m);
  };
  worker.onerror = e => { const p = pending.get("load"); if (p) { pending.delete("load"); p.rej(new Error(e.message || "worker")); } };
  return worker;
}

/* has this device agreed to the one-time download? (§7.14: asked once, with its size) */
export const meaningAgreed = () => ls.get("meaning-ok-v1", false) === true;
export function loadMeaning(progress) {
  onProgress = progress || null;
  if (ready) return Promise.resolve(readyInfo);
  if (loadPromise) return loadPromise;
  ls.set("meaning-ok-v1", true);
  loadPromise = new Promise((res, rej) => { pending.set("load", { res, rej }); getWorker().postMessage({ type: "load", base: base() }); })
    .then(m => { ready = true; readyInfo = m; return m; })
    .catch(e => { loadPromise = null; rlog("warn", "meaning.load.fail", String(e && e.message)); throw e; });
  return loadPromise;
}
export const meaningReady = () => ready;
/* the one-time download's size in bytes (from the index, before anything big is fetched) */
export function meaningSize() {
  return fetch(base() + "index.json", { cache: "no-cache" }).then(r => r.json()).then(ix => ix.model.bytes + ix.vectors.bytes).catch(() => 0);
}

function shard(n) {
  if (shards[n]) return Promise.resolve(shards[n]);
  if (!shardPromises[n]) shardPromises[n] = fetch(base() + "docs/" + n + ".json").then(r => { if (!r.ok) throw new Error("HTTP " + r.status); return r.json(); })
    .then(rows => (shards[n] = rows)).catch(e => { delete shardPromises[n]; throw e; });
  return shardPromises[n];
}
async function docsFor(ids) {
  const per = readyInfo.docs.perShard;
  await Promise.all([...new Set(ids.map(i => Math.floor(i / per)))].map(shard));
  return ids.map(i => { const r = shards[Math.floor(i / per)][i % per]; return { id: i, locs: r[0], t: r[1], en: r[2] }; });
}

/* ranked results: [{ id, score, locs, t, en }], the other half of a tuk folded into its better half */
export async function searchMeaning(text) {
  await loadMeaning(onProgress);
  const id = ++seq;
  const m = await new Promise((res, rej) => { pending.set(id, { res, rej }); worker.postMessage({ type: "search", id, q: text, k: 40 }); });
  if (id !== seq) return null;                      // a newer query is on its way
  const docs = await docsFor(m.docs.map(d => d[0]));
  const out = [];
  docs.forEach((d, i) => {
    d.score = m.docs[i][1];
    const [k, li] = d.locs[0];
    if (out.some(o => o.locs[0][0] === k && Math.abs(o.locs[0][1] - li) <= 1)) return;
    if (out.length < SHOW) out.push(d);
  });
  rlog("info", "meaning.search", { ms: m.ms, top: out[0] && out[0].score });
  return id === seq ? out : null;
}

function placeLabel(locs) {
  const [k, li] = locs[0], parts = [];
  if (k.startsWith("a:")) parts.push("Sri Guru Granth Sahib Ji · ਅੰਗ " + paNum(k.slice(2)));
  else parts.push((baniById(k.slice(2)) || {}).pa || k.slice(2));
  const also = [];
  locs.slice(1).forEach(([k2]) => { const n = k2.startsWith("b:") ? (baniById(k2.slice(2)) || {}).pa : "ਅੰਗ " + paNum(k2.slice(2)); if (n && !also.includes(n) && n !== parts[0]) also.push(n); });
  return parts[0] + (also.length ? " · also in " + also.join(", ") : "");
}

/* the results, in the Search panel's own list (same rows as a Pankti Search hit, with the meaning under the pankti) */
export function renderMeaning(results, ui, closeSheet) {
  ui.results.innerHTML = "";
  results.forEach(r => {
    const b = document.createElement("button");
    b.className = "search-hit meaning-hit";
    b.innerHTML = `<span class="sh-text">${esc(cleanText(r.t))}</span><span class="sh-en">${esc(r.en.replace(/\s*\|\|.*$/, "").replace(/\s+\d+(\.\d+)+\.?$/, ""))}</span><span class="sh-meta">${esc(placeLabel(r.locs))}</span>`;
    b.onclick = () => {
      const [k, li] = r.locs[0];
      rlog("info", "meaning.open", { key: k, line: li });
      closeSheet();
      E.openTarget(k, li);
    };
    ui.results.appendChild(b);
  });
}
export const meaningCredit = () => readyInfo ? `English: ${readyInfo.english.sggs} (Sri Guru Granth Sahib Ji), ${readyInfo.english.dasam} (Dasam Bani), from the ${readyInfo.english.via}.` : "";
