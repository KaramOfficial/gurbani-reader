/* Data: the Checker's slim reader files (§2.1), normalised into one Item.

   Item = { key, kind: "ang"|"bani", id, titlePa, titleEn, location,
            duration, segs: [{ urls, start, dur }], lines, sectionStarts }
   Line = { text, start, end, words: [{ word, start, end }], mool, hdr,
            groupStart, groupTitle }
   Keys: "a:<ang>" and "b:<baniId>". */

import { ANG_MIN, ANG_MAX, angDataUrl, angAudioUrl, angAudioFallback, baniById, baniDataUrl, baniSegUrl, chainNext, chainPrev } from "./config.js?v=t14";
import { paNum, rlog } from "./util.js?v=t14";

const KEEP = 40;
const cache = new Map();        // key -> Promise<Item>
const resolved = new Map();     // key -> Item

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

/* §1.5 */
/* a header names the Guru: ਮਹਲਾ + a numeral (ਮਹਲਾ ੧, ਮਹਲਾ ਪਹਿਲਾ ੧). Plain ਮਹਲਾ is
   also a word ("palaces": ਦਰ ਘਰ ਮਹਲਾ ਸੇਜ ਸੁਖਾਲੀ), so the numeral is required.
   Checked on all 1430 Angs and 9 Banis: 2661 headers, none ending in ॥N॥. */
const isHeader = t => /ਮਹਲਾ\s*(ਪਹਿਲਾ\s*)?[੧-੯]/.test(t.replace(/[^\u0A00-\u0A7F\s]/g, "").replace(/\s+/g, " "));
const isMool = t => t.indexOf("ੴ") === 0 && t.indexOf("ਕਰਤਾਪੁਰਖੁ") > 0 && t.indexOf("ਗੁਰਪ੍ਰਸਾਦਿ") > 0;

function line(r) {
  const [start, end, text, ws] = r;
  return { text, start, end, words: ws.map(w => ({ word: w[0], start: w[1], end: w[2] })), mool: isMool(text), hdr: isHeader(text) };
}
function finish(item) {
  const ss = [];
  let prev = 0;
  item.lines.forEach((l, i) => {
    if (i === 0 || l.groupStart || l.hdr) ss.push(i);
    if (l.start < prev) l.start = prev;              // monotonic, so binary search is sound
    if (l.end < l.start) l.end = l.start;
    prev = l.start;
  });
  item.sectionStarts = ss;
  return item;
}

function buildAng(ang, j) {
  const lines = j.l.map(line);
  if (lines[0]) lines[0].groupStart = true;
  return finish({
    key: angKey(ang), kind: "ang", id: ang,
    titlePa: "ਅੰਗ " + paNum(ang), titleEn: "Ang " + ang, location: "",
    duration: j.d, lines,
    segs: [{ urls: [angAudioUrl(ang), angAudioFallback(ang)], start: 0, dur: j.d }],
  });
}
function buildBani(b, j) {
  const lines = [];
  j.g.forEach(([title, ls]) => ls.forEach((r, i) => {
    const l = line(r);
    if (i === 0) { l.groupStart = true; l.groupTitle = title; }
    lines.push(l);
  }));
  return finish({
    key: baniKey(b.id), kind: "bani", id: b.id,
    titlePa: b.pa, titleEn: b.en, location: j.loc || "",
    duration: j.d, lines,
    segs: j.seg.map(([file, start, dur]) => ({ urls: [baniSegUrl(b, file)], start, dur })),
  });
}

function load(key) {
  const k = parseKey(key);
  if (!k) return Promise.reject(new Error("bad item " + key));
  const p = k.kind === "ang"
    ? fetchJSON(angDataUrl(k.id)).then(j => buildAng(k.id, j))
    : fetchJSON(baniDataUrl(baniById(k.id))).then(j => buildBani(baniById(k.id), j));
  return p.catch(e => { cache.delete(key); rlog("error", "data.load", { key, err: String(e.message || e) }); throw e; });
}
function touch(map, key, val) { map.delete(key); map.set(key, val); while (map.size > KEEP) map.delete(map.keys().next().value); }

export function getItem(key) {
  let p = cache.get(key);
  if (!p) p = load(key).then(it => { touch(resolved, key, it); return it; });
  touch(cache, key, p);
  return p;
}
/* synchronous peek for an item already loaded */
export function peekItem(key) { return resolved.get(key) || null; }

/* neighbours in a stream (§2.3) */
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

/* the line / word whose start is the last one at or before t (§5.2: derived, never stored) */
function lastAtOrBefore(arr, t) {
  if (!arr.length) return -1;
  if (t < arr[0].start) return 0;
  let lo = 0, hi = arr.length - 1;
  while (lo < hi) { const mid = (lo + hi + 1) >> 1; if (arr[mid].start <= t) lo = mid; else hi = mid - 1; }
  return lo;
}
export function lineAt(item, t) { return lastAtOrBefore(item.lines, t); }
export function wordAt(line, t) { return lastAtOrBefore(line.words, t); }
