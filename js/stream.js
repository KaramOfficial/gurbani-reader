/* The stream: one continuous scroll of items (Angs, or the Bani chain).

   Design rules that remove the old drift bugs:
   - EVERY DOM mutation that can move content (prepend, prune, rehydrate,
     relayout, font change) runs inside keepAnchor(): the line at the
     reading anchor is measured before and after, and the page is
     corrected by the measured displacement in the same frame.
   - Lines are addressed by (item key, line index) only — never by DOM order
     or global flat indices — so mounting/unmounting can't desync lookups.
   - Browser scroll anchoring is off (overflow-anchor:none) so it never
     fights our own correction. */

import { getItem, peekItem, nextKey, prevKey, parseKey } from "./data.js?v=t7";
import { esc, paNum, rlog, bus } from "./util.js?v=t7";
import { settings } from "./store.js?v=t7";

const MAX_MOUNT_SCREENS = 5;     // keep sections within this many screens mounted
const LOAD_AHEAD_SCREENS = 2;    // append/prepend when this close to an edge

export const stream = {
  root: null,
  mode: null,            // "ang" | "chain" | "solo"
  sections: [],          // [{ key, item, el, mounted, height, lineEls }]
  gen: 0,                // bumps on every open(), cancels stale async work
  busyAppend: false,
  busyPrepend: false,
  layout: "lines",       // lines | para | print
  ended: { head: false, tail: false },
  programmatic: 0,       // timestamp of our last scrollTo, so scroll handlers can tell
};

export function initStream(root) {
  stream.root = root;
  let raf = 0;
  window.addEventListener("scroll", () => { if (!raf) raf = requestAnimationFrame(() => { raf = 0; maintain(); }); }, { passive: true });
  window.addEventListener("resize", () => { if (!raf) raf = requestAnimationFrame(() => { raf = 0; maintain(); }); });
}

export function vh() { return window.innerHeight || document.documentElement.clientHeight; }
export function scrollToY(y) {
  stream.programmatic = performance.now();
  window.scrollTo(0, Math.max(0, Math.round(y)));
}
export function scrollByY(dy) { if (Math.abs(dy) >= 0.5) scrollToY(window.scrollY + dy); }

/* ---------- rendering ---------- */
function wordHTML(item, li, line) {
  const parts = [];
  const W = line.words;
  let wp = 0;
  const toks = line.text.split(/\s+/).filter(Boolean);
  const wordSpan = (tok, wi) => {
    const lc = tok.charAt(tok.length - 1);
    let cls = "w", disp = tok;
    if (lc === ";" || lc === "," || lc === ".") {
      cls += lc === ";" ? " large-pause" : lc === "," ? " medium-pause" : " small-pause";
      disp = tok.slice(0, -1);
    }
        return `<span class="${cls}" data-w="${wi}">${esc(disp)}</span>`;
  };
  if (W.length) {
    // timed words may or may not carry the vishraam mark: compare bare
    const bare = s => s.replace(/[;,.]$/, "");
    for (const tok of toks) {
      if (wp < W.length && bare(tok) === bare(W[wp].word)) { parts.push(wordSpan(tok, wp)); wp++; }
      else parts.push(`<span class="p">${esc(tok)}</span>`);
    }
    while (wp < W.length) { parts.push(wordSpan(W[wp].word, wp)); wp++; }
  } else {
    toks.forEach(t => parts.push(`<span class="p">${esc(t)}</span>`));
  }
  // punctuation-only parts (॥, ॥੧॥, a verse number) glue to the word before: never a stranded ॥
  let out = "";
  parts.forEach((p, i) => {
    if (i === 0) { out = p; return; }
    const txt = p.replace(/<[^>]*>/g, "");
    out += (/^[\s॥।੦-੯]+$/.test(txt) ? " " : " ") + p;
  });
  return out;
}

function paraBreaks(lines) {
  const brk = {}; let count = 0;
  lines.forEach((l, i) => {
    if (l.hdr || l.groupStart) { if (count > 0 && i > 0) brk[i - 1] = true; count = 0; }
    count++;
    if (l.text.includes("ਰਹਾਉ")) { brk[i] = true; count = 0; }
    else if (count >= 5 && /[੦-੯]\s*॥\s*$/.test(l.text)) { brk[i] = true; count = 0; }
  });
  return brk;
}

export function sepHTML(item) {
  return `<div class="ang-sep" id="sep-${esc(item.key)}" role="separator" aria-label="${esc(item.titleEn)}"><span class="ang-sep-rule l"></span><span class="ang-sep-label"><b>${esc(item.titlePa)}</b> · ${esc(item.titleEn)}</span><span class="ang-sep-rule r"></span></div>`;
}
function headHTML(item) {
  const en = item.kind === "ang" ? "Sri Guru Granth Sahib Ji · " + item.titleEn : item.titleEn;
  return `<header class="book-head"><div class="ornament" aria-hidden="true">· · ·</div><div class="pa-title">${esc(item.titlePa)}</div><div class="en-title">${esc(en)}</div>${item.location ? `<div class="loc">${esc(item.location)}</div>` : ""}<div class="rule" aria-hidden="true"></div></header>`;
}
function sectionHTML(item, first) {
  let h = first ? headHTML(item) : sepHTML(item);
  const flow = stream.layout !== "lines";
  const brk = stream.layout === "para" ? paraBreaks(item.lines) : {};
  const ownHead = stream.layout === "para" && settings.paraHead === "own";
  h += `<div class="lines section">`;
  item.lines.forEach((l, i) => {
    if (l.groupStart && l.groupTitle && item.kind === "bani") h += `<div class="section-head"><h2>${esc(l.groupTitle)}</h2></div>`;
    let cls = "line";
    if (l.mool) cls += " mool";
    if (l.hdr && flow) cls += ownHead ? " hdr own" : " hdr";
    h += `<p class="${cls}" data-i="${i}">${wordHTML(item, i, l)}</p>`;
    if (flow) h += brk[i] ? `<span class="pbrk"></span>` : " ";
  });
  h += `</div>`;
  if (item.kind === "ang") h += endNav(item);
  return h;
}

function endNav(item) {
  if (stream.mode !== "ang") return "";
  return "";
}

function makeSection(item, first) {
  const el = document.createElement("section");
  el.className = "item " + (stream.layout === "lines" ? "lay-lines" : stream.layout === "para" ? "lay-para" : "lay-print");
  el.dataset.k = item.key;
  el.innerHTML = sectionHTML(item, first);
  return { key: item.key, item, el, mounted: true, height: 0, lineEls: null, first };
}
function lineEls(sec) {
  if (!sec.mounted) return null;
  if (!sec.lineEls) sec.lineEls = Array.from(sec.el.querySelectorAll("p.line"));
  return sec.lineEls;
}

/* ---------- lookups ---------- */
export function sectionOf(key) { return stream.sections.find(s => s.key === key) || null; }
export function hasItem(key) { return !!sectionOf(key); }
export function lineEl(key, idx) {
  const s = sectionOf(key); if (!s || !s.mounted) return null;
  const els = lineEls(s); return els && els[idx] || null;
}
export function wordEl(key, idx, wi) {
  const l = lineEl(key, idx); return l ? l.querySelector(`.w[data-w="${wi}"]`) : null;
}
export function lineTop(el) {
  if (!el) return null;
  const w = el.querySelector(".w,.p");
  return (w || el).getBoundingClientRect().top;
}
/* the line whose first row starts at or above viewport y (binary search) */
export function lineAtY(y) {
  for (const s of stream.sections) {
    const r = s.el.getBoundingClientRect();
    if (r.bottom < y) continue;
    if (r.top > y) {
      // y is above this section (in a gap or its header) → its first line
      if (!s.mounted) return null;
      return { key: s.key, idx: 0 };
    }
    if (!s.mounted) return null;
    const els = lineEls(s);
    if (!els.length) return { key: s.key, idx: 0 };
    let lo = 0, hi = els.length - 1;
    while (lo < hi) { const mid = (lo + hi + 1) >> 1; if (lineTop(els[mid]) <= y + 1) lo = mid; else hi = mid - 1; }
    return { key: s.key, idx: lo };
  }
  const last = stream.sections[stream.sections.length - 1];
  if (last && last.mounted) { const els = lineEls(last); return { key: last.key, idx: Math.max(0, els.length - 1) }; }
  return null;
}
/* the section on screen at viewport y */
export function sectionAtY(y) {
  for (const s of stream.sections) { const r = s.el.getBoundingClientRect(); if (r.bottom >= y) return s; }
  return stream.sections[stream.sections.length - 1] || null;
}
export function lineHeightPx() {
  const fs = parseFloat(getComputedStyle(document.documentElement).getPropertyValue("--reader-fs")) || 24;
  // sample a real line when one exists
  for (const s of stream.sections) {
    if (!s.mounted) continue;
    const p = s.el.querySelector("p.line:not(.mool) .w");
    if (p) { const lh = parseFloat(getComputedStyle(p.parentElement).lineHeight); if (lh) return lh; }
  }
  return fs * 1.75;
}

/* ---------- anchor-preserving mutation ---------- */
let anchorY = () => vh() * 0.35;
export function setAnchorFn(fn) { anchorY = fn; }
export function keepAnchor(mutate, ref) {
  // reference: an explicit line, else the line at the anchor, else the first mounted element
  let refEl = ref ? lineEl(ref.key, ref.idx) : null;
  if (!refEl) { const at = lineAtY(anchorY()); if (at) { refEl = lineEl(at.key, at.idx); ref = at; } }
  const before = refEl ? lineTop(refEl) : null;
  mutate();
  if (before == null || !ref) return;
  const after = lineEl(ref.key, ref.idx);
  if (!after) return;
  const dy = lineTop(after) - before;
  if (Math.abs(dy) >= 0.5) { scrollByY(dy); bus.emit("stream:shift", dy); }
}

/* ---------- open / grow ---------- */
export function streamModeFor(key) {
  const k = parseKey(key);
  if (!k) return null;
  if (k.kind === "ang") return "ang";
  return (nextKey(key) || prevKey(key)) ? "chain" : "solo";
}

/* replace the stream with one item; resolves once it is in the DOM */
export async function open(key) {
  const gen = ++stream.gen;
  const item = await getItem(key);
  if (gen !== stream.gen) return null;
  stream.mode = streamModeFor(key);
  stream.root.innerHTML = "";
  stream.sections = [];
  stream.ended = { head: !prevKey(key), tail: !nextKey(key) };
  stream.busyAppend = stream.busyPrepend = false;
  const sec = makeSection(item, true);
  stream.sections.push(sec);
  stream.root.appendChild(sec.el);
  bus.emit("stream:changed");
  return item;
}

export async function append() {
  if (stream.busyAppend || stream.ended.tail || !stream.sections.length) return;
  const last = stream.sections[stream.sections.length - 1];
  const nk = nextKey(last.key);
  if (!nk) { stream.ended.tail = true; return; }
  if (stream.mode === "solo") return;
  stream.busyAppend = true;
  const gen = stream.gen;
  try {
    const item = await getItem(nk);
    if (gen !== stream.gen || hasItem(nk)) return;
    const sec = makeSection(item, false);
    stream.sections.push(sec);
    stream.root.appendChild(sec.el);
    bus.emit("stream:changed");
  } catch (e) {
    rlog("warn", "stream.append.fail", { key: nk });
  } finally { if (gen === stream.gen) stream.busyAppend = false; }
}

export async function prepend() {
  if (stream.busyPrepend || stream.ended.head || !stream.sections.length) return;
  const first = stream.sections[0];
  const pk = prevKey(first.key);
  if (!pk) { stream.ended.head = true; return; }
  if (stream.mode === "solo") return;
  stream.busyPrepend = true;
  const gen = stream.gen;
  try {
    const item = await getItem(pk);
    if (gen !== stream.gen || hasItem(pk)) return;
    const sec = makeSection(item, false);
    // the old first section loses its book-head and gains a separator
    keepAnchor(() => {
      if (first.first && first.mounted) {
        first.first = false;
        const head = first.el.querySelector(":scope > header.book-head");
        if (head) head.outerHTML = sepHTML(first.item);
      }
      sec.first = true;
      stream.sections.unshift(sec);
      stream.root.insertBefore(sec.el, stream.root.firstChild);
    }, firstVisibleRef());
    bus.emit("stream:changed");
  } catch (e) {
    rlog("warn", "stream.prepend.fail", { key: pk });
  } finally { if (gen === stream.gen) stream.busyPrepend = false; }
}

function firstVisibleRef() {
  const at = lineAtY(Math.min(vh() * 0.35, vh() - 1));
  return at;
}

/* make sure an item is in the stream (adjacent growth only, else reopen) */
export async function ensureItem(key) {
  if (hasItem(key)) { const s = sectionOf(key); if (!s.mounted) mount(s); return true; }
  const first = stream.sections[0], last = stream.sections[stream.sections.length - 1];
  if (last && nextKey(last.key) === key) { await append(); return hasItem(key); }
  if (first && prevKey(first.key) === key) { await prepend(); return hasItem(key); }
  return false;
}

/* ---------- windowing ---------- */
function unmount(s) {
  if (!s.mounted) return;
  s.height = s.el.getBoundingClientRect().height;
  s.el.style.height = s.height + "px";
  s.el.innerHTML = "";
  s.el.classList.add("spacer");
  s.mounted = false; s.lineEls = null;
}
function mount(s) {
  if (s.mounted) return;
  s.el.innerHTML = sectionHTML(s.item, s.first);
  s.el.style.height = "";
  s.el.classList.remove("spacer");
  s.mounted = true; s.lineEls = null;
  bus.emit("stream:mounted", s.key);
}

let maintaining = false;
export function maintain() {
  if (maintaining || !stream.sections.length) return;
  maintaining = true;
  try {
    const H = vh();
    // window: unmount far sections, remount near ones (anchor-preserving)
    const changes = [];
    for (const s of stream.sections) {
      const r = s.el.getBoundingClientRect();
      const dist = r.bottom < 0 ? -r.bottom : r.top > H ? r.top - H : 0;
      if (s.mounted && dist > H * MAX_MOUNT_SCREENS) changes.push(() => unmount(s));
      else if (!s.mounted && dist < H * LOAD_AHEAD_SCREENS) changes.push(() => mount(s));
    }
    if (changes.length) keepAnchor(() => changes.forEach(f => f()));
    // growth
    const doc = document.documentElement;
    const below = doc.scrollHeight - (window.scrollY + H);
    if (below < H * LOAD_AHEAD_SCREENS) append();
    if (window.scrollY < H * LOAD_AHEAD_SCREENS) prepend();
  } finally { maintaining = false; }
}

/* re-render every mounted section (layout / header style change), keeping the anchor line */
export function relayout(ref) {
  keepAnchor(() => {
    for (const s of stream.sections) {
      s.el.className = "item " + (stream.layout === "lines" ? "lay-lines" : stream.layout === "para" ? "lay-para" : "lay-print");
      // spacers measured under the old geometry are stale: every section is re-rendered fresh
      s.mounted = false;
      mount(s);
    }
  }, ref);
  bus.emit("stream:changed");
  requestAnimationFrame(maintain);
}
export function setLayout(l) { stream.layout = l; }
export function itemKeys() { return stream.sections.map(s => s.key); }
