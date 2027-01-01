/* Data: the Checker's slim reader files (§2.1), normalised into one Item.

   Item = { key, kind: "ang"|"bani"|"fav"|"text", id, titlePa, titleEn, location,
            duration, segs: [{ urls, start, dur, from? }], lines, sectionStarts }
   Line = { text, start, end, words: [{ word, start, end }], mool, hdr,
            groupStart, groupTitle, src?, eid? }
   Keys: "a:<ang>", "b:<baniId>", "f:<folderId>" (a favourites folder,
   built from its source items: §12), and "t:<work>:<n>" (a unit of a
   text-only work, §2.5: no recording, so segs is empty; a line that is a
   Gursevak Bani is a link line, { link: "b:<id>" }). */

import { ANG_MIN, ANG_MAX, angDataUrl, angAudioUrl, angAudioFallback, baniById, baniDataUrl, baniSegUrl, chainNext, chainPrev } from "./config.js?v=t150";
import { paNum, rlog } from "./util.js?v=t150";
import { favById, entryWords, folderOrder, reviewGroup, isReview, settings } from "./store.js?v=t150";
import { parseTextId, workById, textDataUrl, unitName } from "./texts.js?v=t150";

const KEEP = 40;
const cache = new Map();        // key -> Promise<Item>
const resolved = new Map();     // key -> Item

export function angKey(ang) { return "a:" + ang; }
export function baniKey(id) { return "b:" + id; }
export function textKey(id) { return "t:" + id; }
export function parseKey(key) {
  if (typeof key !== "string") return null;
  if (key.startsWith("a:")) { const n = parseInt(key.slice(2), 10); return n >= ANG_MIN && n <= ANG_MAX ? { kind: "ang", id: n } : null; }
  if (key.startsWith("b:")) { const b = baniById(key.slice(2)); return b ? { kind: "bani", id: b.id } : null; }
  if (key.startsWith("f:")) { const f = favById(key.slice(2)); return f ? { kind: "fav", id: f.id } : null; }
  if (key.startsWith("t:")) { const t = parseTextId(key.slice(2)); return t ? { kind: "text", id: t.w.id + ":" + t.n } : null; }
  return null;
}
/* §2.5 a text unit's names: Dasam Granth by page, the rest by its part */
export function textTitle(id) {
  const t = parseTextId(id); if (!t) return { pa: "", en: "" };
  const { w, n } = t;
  return w.units
    ? { pa: w.pa + (w.n > 1 ? " · " + paNum(n) : ""), en: w.en + (w.n > 1 ? " · " + unitName(w, n) : "") }
    : { pa: w.pa + " · " + w.unitPa + " " + paNum(n), en: w.en + " · " + unitName(w, n) };
}
/* where a source item sits, in words a reader knows */
export function itemPlace(key) {
  const k = parseKey(key); if (!k) return "";
  return k.kind === "ang" ? "ਅੰਗ " + paNum(k.id) : k.kind === "bani" ? baniById(k.id).pa : k.kind === "text" ? textTitle(k.id).pa : "";
}

function fetchJSON(url, tries = 2) {
  return fetch(url).then(r => { if (!r.ok) throw new Error("HTTP " + r.status); return r.json(); })
    .catch(e => { if (tries > 1) return new Promise(res => setTimeout(res, 800)).then(() => fetchJSON(url, tries - 1)); throw e; });
}

/* §1.5 headers. The data has no header flag, so a header is recognised by its words.
   1. ਮਹਲਾ + a numeral (ਗਉੜੀ ਮਹਲਾ ੧, ਮਹਲਾ ਪਹਿਲਾ ੧, long Vaar titles). Plain ਮਹਲਾ is
      also a word ("palaces": ਦਰ ਘਰ ਮਹਲਾ ਸੇਜ ਸੁਖਾਲੀ), so the numeral is required.
   2. Or a line made only of heading words with at least one from HEAD_STRONG:
      ਸਲੋਕੁ ਮਃ ੧, ਪਉੜੀ, ਅਸਟਪਦੀ, ਆਸਾ, ਗਉੜੀ ਕਬੀਰ ਜੀ, ਰਾਗੁ ਸੋਰਠਿ ਬਾਣੀ ਭਗਤ ਰਵਿਦਾਸ ਜੀ ਕੀ,
      ੴ ਸਤਿਗੁਰ ਪ੍ਰਸਾਦਿ, ਭੁਜੰਗ ਪ੍ਰਯਾਤ ਛੰਦ. Raag names are words too (ਆਸਾ = hope), so a
      verse that uses one has other words and stays a verse.
   Checked on every line of the 1430 Angs and 9 Banis: 5352 headers, none with a verse
   number ॥N॥. Add a word here only after re-running that check. */
const HEAD_STRONG = new Set(("ਮਃ ਮਹਲਾ ਸਲੋਕ ਸਲੋਕੁ ਸਲੋਕਾ ਪਉੜੀ ਪਵੜੀ ਅਸਟਪਦੀ ਅਸਟਪਦੀਆ ਛੰਤ ਛੰਤੁ ਛੰਤਾ ਡਖਣੇ ਡਖਣਾ ਦੋਹਰਾ ਚੌਪਈ ਸਵਈਏ ਸਵਯੇ ਸਵੈਯਾ " +
  "ਚਉਪਦੇ ਦੁਪਦੇ ਤਿਪਦੇ ਪੰਚਪਦੇ ਪੰਚਪਦਾ ਦੁਪਦਾ ਸੋਲਹੇ ਪੜਤਾਲ ਦੁਤੁਕੇ ਇਕਤੁਕੇ ਤਿਤੁਕੇ ਚਉਤੁਕੇ ਚੌਤੁਕੇ " +
  "ਰਾਗੁ ਸਿਰੀਰਾਗੁ ਸਿਰੀਰਾਗ ਸ੍ਰੀਰਾਗੁ ਮਾਝ ਮਾਂਝ ਗਉੜੀ ਗੌੜੀ ਆਸਾ ਗੂਜਰੀ ਦੇਵਗੰਧਾਰੀ ਬਿਹਾਗੜਾ ਵਡਹੰਸੁ ਵਡਹੰਸ ਸੋਰਠਿ ਧਨਾਸਰੀ ਧਨਾਸਿਰੀ " +
  "ਜੈਤਸਰੀ ਟੋਡੀ ਬੈਰਾੜੀ ਤਿਲੰਗ ਸੂਹੀ ਬਿਲਾਵਲੁ ਬਿਲਾਵਲ ਗੋਂਡ ਗੌਡ ਰਾਮਕਲੀ ਨਟ ਨਾਰਾਇਨ ਮਾਲੀਗਉੜਾ ਮਾਰੂ ਤੁਖਾਰੀ ਕੇਦਾਰਾ ਭੈਰਉ " +
  "ਬਸੰਤੁ ਬਸੰਤ ਹਿੰਡੋਲ ਸਾਰਗ ਸਾਰੰਗ ਮਲਾਰ ਕਾਨੜਾ ਕਲਿਆਨ ਕਲਿਆਨੁ ਪ੍ਰਭਾਤੀ ਪਰਭਾਤੀ ਬਿਭਾਸ ਜੈਜਾਵੰਤੀ ਗੁਆਰੇਰੀ ਪੂਰਬੀ ਬੈਰਾਗਣਿ " +
  "ਆਸਾਵਰੀ ਦਖਣੀ ਚੇਤੀ ਕਾਫੀ ਦੀਪਕੀ ਛੰਦ ਪਾਤਸਾਹੀ ਸ੍ਵੈਯਾ ਬਾਚ ਅੜਿੱਲ ੴ").split(" "));
const HEAD_WORDS = new Set(("ਘਰੁ ਘਰਿ ਕੀ ਕੇ ਕਾ ਕੈ ਜੀ ਜੀਉ ਬਾਣੀ ਭਗਤ ਭਗਤਾ ਭਗਤਾਂ ਸ੍ਰੀ ਕਬੀਰ ਕਬੀਰੁ ਨਾਮਦੇਵ ਨਾਮਦੇਉ ਨਾਮਦੇ ਰਵਿਦਾਸ ਤ੍ਰਿਲੋਚਨ " +
  "ਧੰਨਾ ਧੰਨੇ ਬੇਣੀ ਸੈਣ ਪੀਪਾ ਸਧਨਾ ਰਾਮਾਨੰਦ ਪਰਮਾਨੰਦ ਜੈਦੇਵ ਜੈਦੇਉ ਭੀਖਨ ਸੂਰਦਾਸ ਫਰੀਦ ਸੇਖ ਮਰਦਾਨਾ ਸੁੰਦਰ ਸਤਾ ਸਤੈ " +
  "ਬਲਵੰਡਿ ਬਲਵੰਡ ਡੂਮਿ ਰਾਇ ਤਥਾ ਆਖੀ ਪਹਿਲਾ ਦੂਜਾ ਤੀਜਾ ਚਉਥਾ ਪੰਜਵਾ ਮਹਲੁ ਮਹਲੇ ਪਹਿਲੇ ਦੂਜੇ ਤੀਜੇ ਚਉਥੇ ਪੰਜਵੇ " +
  "ਸਤ ਸੋਲਹ ਸਤਾਰਹ ਕੀਆ ਨਵੀ ਵਾਰ ਵਾਰਾਂ ਤੇ ਵਧੀਕ ਇਕ ਏਕੁ ਨਾਲਿ ਧੁਨਿ ਧੁਨੀ ਬਿਰਹੜੇ ਸਤਿਗੁਰ ਪ੍ਰਸਾਦਿ ਸੁਖਮਨੀ ਦੋਹਾ ਕਬਿ " +
  "ਮਾਲਾ ਰਹੋਏ ਚਾਰਤੁਕੇ ਪਦਾ ਪਦੇ ਪੈਤੀਸ ਭੀ ਬਾਵਨ ਅਖਰੀ ਥਿਤੀ ਥਿਤੰੀ ਕੰੀ ਤਿਪਦਾ ਇਕਤੁਕਾ ਲਲਿਤ ਸਦੁ ਹਿੰਡੋਲੁ ਸੁਆਨੁ ਗਾਵਣਾ " +
  "ਭੁਜੰਗ ਪ੍ਰਯਾਤ ਚਾਚਰੀ ਚਰਪਟ ਮਧੁਭਾਰ ਤ੍ਵਪ੍ਰਸਾਦਿ ਕਬ੍ਯੋ ਬੇਨਤੀ ਵਾਹਿਗੁਰੂ ਫ਼ਤਹ ਫਤਹ ਛਪੈ ਰੂਆਲ ਭਗਵਤੀ ਕਥਤੇ ਰਸਾਵਲ ਹਰਿਬੋਲਮਨਾ ਏਕ ਅਛਰੀ ਤੇਰਾ ਜੋਰੁ").split(" "));
const gurmukhi = t => t.replace(/[^\u0A00-\u0A7F\s]/g, "").replace(/\s+/g, " ");
export function isHeader(t) {
  const g = gurmukhi(t);
  if (/ਮਹਲਾ\s*(ਪਹਿਲਾ\s*)?[੧-੯]/.test(g)) return true;
  const w = g.replace(/[੦-੯]/g, " ").split(" ").filter(Boolean);
  return w.length > 0 && w.some(x => HEAD_STRONG.has(x)) && w.every(x => HEAD_STRONG.has(x) || HEAD_WORDS.has(x));
}
const isMool = t => t.indexOf("ੴ") === 0 && t.indexOf("ਕਰਤਾਪੁਰਖੁ") > 0 && t.indexOf("ਗੁਰਪ੍ਰਸਾਦਿ") > 0;

/* a 4th element is the word's sung form where it differs (§13.12), or 0; a 5th
   the time its small foot number starts, where that is sung (§2.1c) */
export function timedWord(w) {
  const o = { word: w[0], start: w[1], end: w[2] };
  if (w[3]) o.sung = w[3];
  if (w[4] > w[1] && w[4] < w[2] && FOOT.test(w[0])) o.num = w[4];
  return o;
}
/* §2.1c a word written with a small number at its foot (ਤਿਪਦੇ₁₅): [, word, number] */
export const FOOT = /^([^₀-₉]+)([₀-₉]+)$/;
function line(r) {
  const [start, end, text, ws] = r;
  return { text, start, end, words: ws.map(timedWord), mool: isMool(text), hdr: isHeader(text) };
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

/* §2.5 a text unit: read, not played. Its lines get even, made-up times
   (LINE_S apart, the words spread inside), only so the engine's place rules
   (lineAt, the head, the camera) work as for any item; nothing plays them. */
const LINE_S = 4;
function buildText(id, j) {
  const { w, n } = parseTextId(id);
  const names = Object.fromEntries((j.g || []).map(([i, t]) => [i, t]));
  const lines = j.l.map((x, i) => {
    const start = i * LINE_S, end = start + LINE_S - 0.1;
    if (x && typeof x === "object") {                // §2.5 a Gursevak Bani inside Dasam Granth
      const b = baniById(x.link);
      return { text: b ? b.pa : x.link, start, end, words: [], mool: false, hdr: false, link: "b:" + x.link };
    }
    const toks = x.split(" ").filter(Boolean), dw = (LINE_S - 0.1) / Math.max(1, toks.length);
    return { text: x, start, end, words: toks.map((t, k) => ({ word: t, start: start + k * dw, end: start + (k + 1) * dw })), mool: isMool(x), hdr: isHeader(x) };
  });
  lines.forEach((l, i) => { if (i in names) { l.groupStart = true; l.groupTitle = names[i]; } });
  if (lines[0]) lines[0].groupStart = true;
  const t = textTitle(id);
  return finish({
    key: textKey(id), kind: "text", id, work: w.id, n,
    titlePa: t.pa, titleEn: t.en, location: w.by || "",
    duration: lines.length * LINE_S, lines, segs: [],
  });
}

/* §12 a favourites folder as ONE item: every saved range, in the folder's
   order, laid end to end on one timeline. Each range's audio is a clip of its
   source file ({urls, start, dur, from}: global start, length, offset into
   the file); a range that crosses a Bani's chunk files becomes one clip per
   file. A clip runs from its first line's start to the next source line's
   start, so the natural pause after the last pankti is kept. Lines keep
   their source address (src) and their entry (eid). Review is laid out in
   its chosen order (§12.11). Pure apart from that setting: the self-check
   builds folders with it. */
export function buildFav(folder, items, sort) {
  const lines = [], segs = [];
  let t = 0, grp = null;
  const rvSort = sort || settings.reviewSort, now = Date.now();
  folderOrder(folder, sort).forEach(e => {
    let first = true;
    const g = isReview(folder.id) ? reviewGroup(e, rvSort, now) : null;   // §12.12 a group starts where its id changes
    const newGroup = g && (!grp || grp.id !== g.id);
    e.parts.forEach(p => {
      const src = items[p.key]; if (!src || !src.lines.length) return;
      const from = Math.min(p.from, src.lines.length - 1), to = Math.min(Math.max(p.to, from), src.lines.length - 1);
      const a = src.lines[from].start;
      const b = src.lines[to + 1] ? src.lines[to + 1].start : src.duration;
      if (!(b > a)) return;
      const shift = t - a;
      src.segs.forEach(sg => {                       // one clip per source file the range touches
        const lo = Math.max(a, sg.start), hi = Math.min(b, sg.start + sg.dur);
        if (hi - lo > 0.01) segs.push({ urls: sg.urls, start: lo + shift, dur: hi - lo, from: (sg.from || 0) + lo - sg.start, eid: e.id });
      });
      for (let i = from; i <= to; i++) {
        const l = src.lines[i];
        lines.push({
          ...l, start: l.start + shift, end: Math.min(l.end, b) + shift,
          words: l.words.map(w => ({ word: w.word, start: w.start + shift, end: w.end + shift, ...(w.num ? { num: w.num + shift } : {}) })),
          groupStart: first, groupTitle: first ? itemPlace(p.key) : null,
          ...(first && newGroup ? { rvGroup: (grp = { ...g, n: 0 }) } : {}),
          src: { key: p.key, idx: i }, eid: e.id, mw: e.parts.length === 1 && p.from === p.to ? entryWords(e) : [],
        });
        if (first && g && grp && grp.id === g.id) grp.n++;
        first = false;
      }
      t += b - a;
    });
  });
  return finish({
    key: "f:" + folder.id, kind: "fav", id: folder.id,
    titlePa: folder.name, titleEn: "Favourites", location: "",
    duration: t, lines, segs,
  });
}
async function loadFav(id) {
  const f = favById(id); if (!f) throw new Error("no folder " + id);
  const keys = [...new Set(f.items.flatMap(e => e.parts.map(p => p.key)))];
  const items = {};
  await Promise.all(keys.map(k => getItem(k).then(it => { items[k] = it; }).catch(() => {})));
  return buildFav(f, items);
}
/* a folder changed: its item is rebuilt on the next getItem */
export function forgetItem(key) { cache.delete(key); resolved.delete(key); }

function load(key) {
  const k = parseKey(key);
  if (!k) return Promise.reject(new Error("bad item " + key));
  if (k.kind === "fav") return loadFav(k.id).catch(e => { cache.delete(key); throw e; });
  const p = k.kind === "ang"
    ? fetchJSON(angDataUrl(k.id)).then(j => buildAng(k.id, j))
    : k.kind === "text"
    ? fetchJSON(textDataUrl(...k.id.split(":"))).then(j => buildText(k.id, j))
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
  if (k.kind === "fav") return null;                 // a folder is one track
  if (k.kind === "text") { const t = parseTextId(k.id); return t.n < t.w.n ? textKey(t.w.id + ":" + (t.n + 1)) : null; }
  const n = chainNext(k.id); return n ? baniKey(n) : null;
}
export function prevKey(key) {
  const k = parseKey(key); if (!k) return null;
  if (k.kind === "ang") return k.id > ANG_MIN ? angKey(k.id - 1) : null;
  if (k.kind === "fav") return null;
  if (k.kind === "text") { const t = parseTextId(k.id); return t.n > 1 ? textKey(t.w.id + ":" + (t.n - 1)) : null; }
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
/* §2.1a a verse marker (॥N॥) has time only when spoken but unwritten words are
   folded into it (a Vaar's refrain, a repeated last line); one with no time of
   its own is never lit: the last sung word stays lit through the pause */
const MARK = /^[॥।੦-੯]+$/;
export const emptyMark = w => !!w && MARK.test(w.word) && !(w.end > w.start);
/* §2.1b a verse marker that holds sung but unwritten words (the ਵਾਹੁ ਵਾਹੁ refrain,
   SGGS's last line sung again): it has its own time */
export const sungMark = w => !!w && MARK.test(w.word) && w.end > w.start;
export function wordAt(line, t) {
  const W = line.words;
  let i = lastAtOrBefore(W, t);
  while (i > 0 && emptyMark(W[i])) i--;
  return i;
}
/* the next word that can be lit after word i (skips empty markers), or -1 */
export function nextLitWord(line, i) {
  const W = line.words;
  let k = i + 1;
  while (k < W.length && emptyMark(W[k])) k++;
  return k < W.length ? k : -1;
}
