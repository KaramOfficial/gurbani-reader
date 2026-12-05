/* Data: Ang chunks and Bani files, normalised into one Item shape.

   Item = {
     key: "a:165" | "b:japji", kind: "ang" | "bani", id,
     titlePa, titleEn, location,
     audio: [primaryUrl, fallbackUrl?], duration,
     lines: [{ text, start, end, words: [{word,start,end}], group, mool, hdr }],
     sectionStarts: [line idx where a titled section / shabad begins]
   }
   Line indices are per item and match the search index's `l` field
   (Angs: chunk order; Banis: head_lines, sections, paudis, lines). */

import { ANG_MIN, ANG_MAX, chunkFor, chunkUrl, angAudioUrl, angAudioFallback, baniById, baniDataUrl, baniAudioUrl } from "./config.js?v=t7";
import { paNum, rlog } from "./util.js?v=t7";

const chunkCache = new Map();      // chunk url -> Promise<json>
const CHUNK_KEEP = 3;
const itemCache = new Map();       // key -> Promise<Item>
const ITEM_KEEP = 40;

export function angKey(ang) { return "a:" + ang; }
export function baniKey(id) { return "b:" + id; }
export function parseKey(key) {
  if (typeof key !== "string") return null;
  if (key.startsWith("a:")) { const n = parseInt(key.slice(2), 10); return n >= ANG_MIN && n <= ANG_MAX ? { kind: "ang", id: n } : null; }
  if (key.startsWith("b:")) { const b = baniById(key.slice(2)); return b ? { kind: "bani", id: b.id } : null; }
  return null;
}

function fetchJSON(url, tries = 2) {
  return fetch(url).then(r => { if (!r.ok) throw new Error("HTTP " + r.status); return r.json(); })
    .catch(e => { if (tries > 1) return new Promise(res => setTimeout(res, 800)).then(() => fetchJSON(url, tries - 1)); throw e; });
}

function loadChunk(c) {
  const url = chunkUrl(c);
  if (chunkCache.has(url)) { const p = chunkCache.get(url); chunkCache.delete(url); chunkCache.set(url, p); return p; }
  const p = fetchJSON(url).catch(e => { chunkCache.delete(url); throw e; });
  chunkCache.set(url, p);
  while (chunkCache.size > CHUNK_KEEP) chunkCache.delete(chunkCache.keys().next().value);
  return p;
}

export function isHeaderText(tx) {
  if (!tx) return false;
  const s = tx.replace(/\s+/g, " ").trim();
  return s.length <= 44 && s.includes("ਮਹਲਾ");
}
export function isMoolText(tx) {
  tx = tx || "";
  return tx.indexOf("ੴ") === 0 && tx.indexOf("ਕਰਤਾਪੁਰਖੁ") > 0 && tx.indexOf("ਗੁਰਪ੍ਰਸਾਦਿ") > 0;
}

function cleanLine(l, group) {
  const words = Array.isArray(l.words) ? l.words.filter(w => w && w.word != null).map(w => ({ word: String(w.word), start: +w.start || 0, end: +w.end || 0 })) : [];
  const text = String(l.text || words.map(w => w.word).join(" "));
  let start = Number.isFinite(+l.start) ? +l.start : (words[0] ? words[0].start : 0);
  let end = Number.isFinite(+l.end) ? +l.end : (words.length ? words[words.length - 1].end : start);
  return { text, start, end, words, group: group || "", mool: isMoolText(text), hdr: isHeaderText(text) };
}

/* sections: first line of a titled group, or a header (ਮਹਲਾ) pankti */
function finish(item) {
  const ss = [];
  item.lines.forEach((l, i) => { if (i === 0 || l.groupStart || l.hdr) ss.push(i); });
  item.sectionStarts = ss;
  // keep timings monotonic so binary search is sound
  let prev = 0;
  for (const l of item.lines) { if (l.start < prev) l.start = prev; if (l.end < l.start) l.end = l.start; prev = l.start; }
  return item;
}

export function normalizeBani(json) {
  const groups = [];
  const push = (title, lines) => { if (lines && lines.length) groups.push({ title: title || "", lines }); };
  if (json.head_lines && json.head_lines.length) push("", json.head_lines);
  if (json.sections && json.sections.length) json.sections.forEach(s => push(s.section || s.title || "", s.lines || []));
  if (json.paudis && json.paudis.length) json.paudis.forEach(p => {
    const t = p.paudi == null ? "" : isNaN(Number(p.paudi)) ? String(p.paudi) : "Paudi " + p.paudi;
    push(t, p.lines || []);
  });
  if (!groups.length && json.lines) push("", json.lines);
  const lines = [];
  groups.forEach(g => g.lines.forEach((l, i) => {
    const cl = cleanLine(l, g.title);
    if (i === 0) { cl.groupStart = true; cl.groupTitle = g.title; }
    lines.push(cl);
  }));
  return lines;
}

function buildAng(ang, chunk) {
  const a = chunk && chunk.angs && chunk.angs[String(ang)];
  if (!a || !Array.isArray(a.lines)) throw new Error("Ang " + ang + " missing from chunk");
  const lines = a.lines.map(l => cleanLine(l));
  if (lines[0]) lines[0].groupStart = true;
  return finish({
    key: angKey(ang), kind: "ang", id: ang,
    titlePa: "ਅੰਗ " + paNum(ang), titleEn: "Ang " + ang, location: "",
    audio: [angAudioUrl(ang), angAudioFallback(ang)],
    duration: +a.duration || (lines.length ? lines[lines.length - 1].end : 0),
    lines,
  });
}

function buildBani(b, json) {
  const lines = normalizeBani(json);
  return finish({
    key: baniKey(b.id), kind: "bani", id: b.id,
    titlePa: b.pa, titleEn: b.en, location: json.location || "",
    audio: [baniAudioUrl(b)],
    duration: +json.duration || (lines.length ? lines[lines.length - 1].end : 0),
    lines,
  });
}

export function loadItem(key) {
  const k = parseKey(key);
  if (!k) return Promise.reject(new Error("bad item " + key));
  if (itemCache.has(key)) { const p = itemCache.get(key); itemCache.delete(key); itemCache.set(key, p); return p; }
  let p;
  if (k.kind === "ang") {
    const c = chunkFor(k.id);
    p = loadChunk(c).then(ch => buildAng(k.id, ch));
  } else {
    const b = baniById(k.id);
    p = fetchJSON(baniDataUrl(b)).then(j => buildBani(b, j));
  }
  p = p.catch(e => { itemCache.delete(key); rlog("error", "data.load", { key, err: String(e.message || e) }); throw e; });
  itemCache.set(key, p);
  while (itemCache.size > ITEM_KEEP) itemCache.delete(itemCache.keys().next().value);
  return p;
}

/* synchronous peek for an item already resolved */
const resolved = new Map();
export function peekItem(key) { return resolved.get(key) || null; }
export function getItem(key) {
  return loadItem(key).then(it => { resolved.set(key, it); if (resolved.size > ITEM_KEEP) resolved.delete(resolved.keys().next().value); return it; });
}

/* neighbours in a stream */
import { chainNext, chainPrev } from "./config.js?v=t7";
export function nextKey(key) {
  const k = parseKey(key); if (!k) return null;
  if (k.kind === "ang") return k.id < ANG_MAX ? angKey(k.id + 1) : null;
  const n = chainNext(k.id); return n ? baniKey(n) : null;
}
export function prevKey(key) {
  const k = parseKey(key); if (!k) return null;
  if (k.kind === "ang") return k.id > ANG_MIN ? angKey(k.id - 1) : null;
  const p = chainPrev(k.id); return p ? baniKey(p) : null;
}

/* the line whose [start, next.start) holds t — derived from the clock, never stored */
export function lineAt(item, t) {
  const L = item.lines; if (!L.length) return -1;
  if (t < L[0].start) return 0;
  let lo = 0, hi = L.length - 1;
  while (lo < hi) { const mid = (lo + hi + 1) >> 1; if (L[mid].start <= t) lo = mid; else hi = mid - 1; }
  return lo;
}
export function wordAt(line, t) {
  const W = line.words; if (!W.length) return -1;
  if (t < W[0].start) return 0;
  let lo = 0, hi = W.length - 1;
  while (lo < hi) { const mid = (lo + hi + 1) >> 1; if (W[mid].start <= t) lo = mid; else hi = mid - 1; }
  return lo;
}
