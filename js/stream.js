/* The stream: one continuous scroll of items (Angs, or the Bani chain).

   Design rules that remove the old drift bugs:
   - EVERY DOM mutation that can move content (prepend, prune, rehydrate,
     relayout, font change) runs inside keepAnchor(): the line at the
     reading anchor is measured before and after, and the page is
     corrected by the measured displacement in the same frame.
   - Lines are addressed by (item key, line index) only — never by DOM order
     or global flat indices — so adding/removing items can't desync lookups.
   - Bounded (§3.3): at most MAX_ITEMS items; the farthest is removed.
   - Browser scroll anchoring is off (overflow-anchor:none) so it never
     fights our own correction.
   - Nothing above the reader changes while the page is moving (§9.5):
     prepend and trim wait for the scroll to settle, because a correcting
     scrollTo during a fling fights the fling and the text jumps. Append
     only adds below and runs at once. */

import { getItem, peekItem, nextKey, prevKey, parseKey, itemPlace, sungMark, emptyMark, FOOT } from "./data.js?v=t148";
import { esc, paNum, rlog, bus, cleanText } from "./util.js?v=t148";
import { toAscii } from "./ascii.js?v=t148";
import { settings, isReview, GUR_ASCII } from "./store.js?v=t148";
import { sourceBadge } from "./sources.js?v=t148";

const MAX_ITEMS = 7;             // §3.3
const LOAD_AHEAD_SCREENS = 2;    // append/prepend when this close to an edge

export const stream = {
  root: null,
  mode: null,            // "ang" | "chain" | "solo"
  sections: [],          // [{ key, item, el, lineEls, first }]
  gen: 0,                // bumps on every open(), cancels stale async work
  busyAppend: false,
  busyPrepend: false,
  layout: "lines",       // lines | para | print
  ended: { head: false, tail: false },
  only: null,            // [{ key, from, to }]: these lines alone are the page, and all the text there is (13.3, from t125; ReadGurbani's Shabad view)
  onto: null,            // key → key or null: what this page goes on into where its text ends (from t133; ReadGurbani: a Sehaj Paath into Japji Sahib). Asked by the page, the voice and Follow me, never by what means the next Ang
  pins: null,            // [{ key, idx }], by hand (13.3)
  programmatic: 0,       // timestamp of our last scrollTo, so scroll handlers can tell
};
/* what comes after an item, and before it, on this page */
const inOnly = (k, d) => { const P = stream.only, i = P.findIndex(p => p.key === k); return i >= 0 && P[i + d] ? P[i + d].key : null; };
export const nextIn = k => stream.only ? inOnly(k, 1) : nextKey(k) || (stream.onto ? stream.onto(k) : null), prevIn = k => stream.only ? inOnly(k, -1) : prevKey(k);

export function initStream(root) {
  stream.root = root;
  let raf = 0;
  window.addEventListener("scroll", () => {
    lastScroll = performance.now();
    clearTimeout(idleT); idleT = setTimeout(maintain, SETTLE_MS + 10);
    if (!raf) raf = requestAnimationFrame(() => { raf = 0; maintain(); });
  }, { passive: true });
  window.addEventListener("resize", () => { if (!raf) raf = requestAnimationFrame(() => { raf = 0; maintain(); }); });
}

const SETTLE_MS = 160;
let lastScroll = -Infinity, idleT = 0;
const moving = () => performance.now() - lastScroll < SETTLE_MS;
/* the page is scrolling (a hand, a fling, a glide): read from the timestamp the scroll listener already keeps */
export const scrolling = moving;
export function vh() { return window.innerHeight || document.documentElement.clientHeight; }
export function scrollToY(y) {
  stream.programmatic = performance.now();
  window.scrollTo(0, Math.max(0, Math.round(y)));
}
export function scrollByY(dy) { if (Math.abs(dy) >= 0.5) scrollToY(window.scrollY + dy); }

/* ---------- rendering ---------- */
/* A verse number (॥੨॥੬੬॥੮੯॥) is glued to the word before it, so a ॥ never
   starts a line; at large text sizes the two together can be wider than the
   screen. Such a token may break after an inner ॥, and only when it must
   (§3.4), so no line ever overflows. */
const numTok = t => /^[॥।੦-੯]+$/.test(t) && /[॥।]./.test(t);
const uniHTML = t => numTok(t) ? esc(t).replace(/([॥।])(?=.)/g, "$1<wbr>") : esc(t);
/* §1.7 with a hand-written font the text is drawn in its ASCII encoding (॥ → ],
   । → [); textMode flips together with the font, never ahead of it */
export const textMode = { ascii: GUR_ASCII.has(settings.gurFont) };
const SUBS = "₀₁₂₃₄₅₆₇₈₉";
const asciiHTML = t => { const s = esc(toAscii(t)); return numTok(t) ? s.replace(/([\]\[])(?=.)/g, "$1<wbr>") : s.replace(/[₀-₉]+/g, m => `<sub class="sb">${[...m].map(c => SUBS.indexOf(c)).join("")}</sub>`); };
const numHTML = t => textMode.ascii ? asciiHTML(t) : uniHTML(t);
/* §1.5 ੴ in the reader's own Gurbani font, wrapped so it can be fitted */
const tokHTML = t => t === "ੴ" ? `<span class="ik">${numHTML(t)}</span>` : numHTML(t);
const plainSpan = (t, cls = "") => `<span class="p${cls}${numTok(t) ? " num" : ""}">${tokHTML(t)}</span>`;
function wordHTML(item, li, line) {
  const parts = [];
  const W = line.words;
  let wp = 0;
  const toks = line.text.split(/\s+/).filter(Boolean);
  const wordSpan = (tok, wi) => {
    if (emptyMark(W[wi])) return plainSpan(tok, " mk");   // §2.1a a marker nobody sings is not a word: no glow, no tap of its own
    const lc = tok.charAt(tok.length - 1);
    let cls = "w", disp = tok;
    if (lc === ";" || lc === "," || lc === ".") {
      cls += lc === ";" ? " large-pause" : lc === "," ? " medium-pause" : " small-pause";
      disp = tok.slice(0, -1);
    }
    if (line.mw && line.mw.includes(wi)) cls += " mw"; // §12.9 the words marked when it went into Review
    if (sungMark(W[wi])) cls += " sung"; // §2.1b a verse marker holding sung words, in the theme's gold
    const ft = W[wi].num && FOOT.exec(disp);           // §2.1c the word and its sung foot number: one word, lit in turn
    if (ft) return `<span class="${cls}" data-w="${wi}"><span class="w part">${tokHTML(ft[1])}</span><span class="w part">${tokHTML(ft[2])}</span></span>`;
    return `<span class="${cls}${numTok(disp) ? " num" : ""}" data-w="${wi}">${tokHTML(disp)}</span>`;
  };
  if (W.length) {
    // timed words may or may not carry the vishraam mark: compare bare
    const bare = s => s.replace(/[;,.]$/, "");
    for (const tok of toks) {
      if (wp < W.length && bare(tok) === bare(W[wp].word)) { parts.push(wordSpan(tok, wp)); wp++; }
      else parts.push(plainSpan(tok));
    }
    while (wp < W.length) { parts.push(wordSpan(W[wp].word, wp)); wp++; }
  } else {
    toks.forEach(t => parts.push(plainSpan(t)));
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

/* §7.5d where paragraphs end: at every verse end (॥੧॥), at every ਰਹਾਉ, and before
   a title; a run of titles (the ਰਾਗੁ ਮਹਲਾ line, its ੴ under it) stays with what it
   opens, each on its own row and close together ("row") */
const VERSE_END = /॥\s*[੦-੯]+\s*॥\s*$/, RAHAO_END = /ਰਹਾਉ[^॥]*॥[\s੦-੯॥]*$/;
export function paraBreaks(lines) {
  const brk = {};
  lines.forEach((l, i) => {
    const next = lines[i + 1]; if (!next) return;
    if (l.hdr) { if (next.hdr) brk[i] = "row"; else if (next.groupStart) brk[i] = true; return; }
    if (next.hdr || next.groupStart || VERSE_END.test(l.text) || RAHAO_END.test(l.text)) brk[i] = true;
  });
  return brk;
}

export function sepHTML(item) {
  return `<div class="ang-sep" id="sep-${esc(item.key)}" role="separator" aria-label="${esc(item.titleEn)}"><span class="ang-sep-rule l"></span><span class="ang-sep-label"><b>${esc(item.titlePa)}</b> · ${esc(item.titleEn)}</span><span class="ang-sep-rule r"></span></div>`;
}
function headHTML(item) {
  const n = item.kind === "fav" ? new Set(item.lines.map(l => l.eid)).size : 0;
  const en = item.kind === "ang" ? "Sri Guru Granth Sahib Ji · " + item.titleEn : item.kind === "text" ? item.titleEn + " · " + sourceBadge(item.key) : item.kind === "fav" ? (isReview(item.id) ? "Review · " + n + " to review" : "Favourites · " + n + " saved") : item.titleEn;
  const rv = item.kind === "fav" && isReview(item.id);
  const acts = !n ? "" : rv ? `<div class="fav-acts"><button class="fav-dl-all"><svg aria-hidden="true"><use href="#i-download"/></svg>Download all</button></div>${rvSortHTML()}${rvJumpHTML(item)}` : `<div class="fav-acts"><button class="fav-dl-all"><svg aria-hidden="true"><use href="#i-download"/></svg>Download folder</button><button class="fav-fold-all" aria-pressed="${settings.favCompact}"><span class="when-full"><svg aria-hidden="true"><use href="#i-fold-in"/></svg>Collapse</span><span class="when-compact"><svg aria-hidden="true"><use href="#i-fold-out"/></svg>Expand</span></button></div>`;
  return `<header class="book-head"><div class="ornament" aria-hidden="true">· · ·</div><div class="pa-title">${esc(item.titlePa)}</div><div class="en-title">${esc(en)}</div>${item.location ? `<div class="loc">${esc(item.location)}</div>` : ""}${acts}<div class="rule" aria-hidden="true"></div></header>`;
}
/* §12.11 Review's order: newest first (the default), by Ang, or your own
   (the only one that can be dragged) */
const RV_SORTS = [["new", "By day"], ["ang", "By source"], ["own", "Your order"]];
function rvSortHTML() {
  return `<div class="rv-sort" role="radiogroup" aria-label="Order">${RV_SORTS.map(([v, l]) => `<button role="radio" data-sort="${v}" aria-checked="${settings.reviewSort === v}">${l}</button>`).join("")}</div>`;
}
/* §12.12 Review's groups: a row of chips under the order, one per group with
   its count, that jumps to it (only with two or more); and a heading over
   each group in the list */
function rvJumpHTML(item) {
  const gs = item.lines.filter(l => l.rvGroup).map(l => l.rvGroup);
  if (gs.length < 2) return "";
  return `<nav class="rv-jump" aria-label="Groups">${gs.map(g => `<button data-g="${esc(g.id)}"><span class="${/[\u0A00-\u0A7F]/.test(g.name) ? "pa" : ""}">${esc(g.name)}</span><b>${g.n}</b></button>`).join("")}</nav>`;
}
function rvGroupHTML(g) {
  return `<div class="rv-group" data-g="${esc(g.id)}"><h3 class="${/[\u0A00-\u0A7F]/.test(g.name) ? "pa" : ""}">${esc(g.name)}</h3>${g.sub ? `<span class="rv-group-sub">${esc(g.sub)}</span>` : ""}<span class="rv-group-n">${g.n} ${g.n === 1 ? "pankti" : "panktis"}</span></div>`;
}
/* §12 a favourites folder: one card per saved entry (where it is from, how
   many panktis, download, remove, drag to reorder); the panktis inside are ordinary
   stream lines, so double-tap, follow-along and the camera work as anywhere */
const GRIP = '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="9" cy="6" r="1.6"/><circle cx="15" cy="6" r="1.6"/><circle cx="9" cy="12" r="1.6"/><circle cx="15" cy="12" r="1.6"/><circle cx="9" cy="18" r="1.6"/><circle cx="15" cy="18" r="1.6"/></svg>';
const DEL = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18"/></svg>';
function favCardHead(item, i) {
  const eid = item.lines[i].eid;
  let n = 0; const places = [];
  for (let j = i; j < item.lines.length && item.lines[j].eid === eid; j++) { n++; const p = itemPlace(item.lines[j].src.key); if (!places.includes(p)) places.push(p); }
  const where = places.length > 1 ? places[0] + " – " + places[places.length - 1].replace(/^ਅੰਗ /, "") : places[0];
  let pv = item.lines[i];                            // the preview: the first pankti that is not a title
  for (let j = i; j < item.lines.length && item.lines[j].eid === eid; j++) if (!item.lines[j].hdr) { pv = item.lines[j]; break; }
  return `<div class="fav-card" data-e="${esc(eid)}"><div class="fav-meta"><button class="fav-fold" aria-label="Collapse or expand the folder"><svg class="fold-chev" aria-hidden="true"><use href="#i-chev-r"/></svg><span class="fav-place">${esc(where)} · ${paNum(n)} ${n === 1 ? "ਪੰਕਤੀ" : "ਪੰਕਤੀਆਂ"}</span></button><span class="fav-tools"><button class="fav-dl" aria-label="Download this as audio"><svg aria-hidden="true"><use href="#i-download"/></svg></button><button class="fav-del" aria-label="Remove from this folder">${DEL}</button><button class="fav-grip" aria-label="Drag to reorder">${GRIP}</button></span></div><button class="fav-pv" aria-label="Open this one">${esc(cleanText(pv.text))}</button>`;
}
/* §12.9 a Review row: always one pankti, so no header, no fold — the pankti,
   then where it is from (Ang or Bani, and its line) with the tools, like a
   search result. The meta comes first in the markup and sits below by CSS
   order, so the card's lines stay its last children as in every folder */
function rvCardHead(item, i) {
  const l = item.lines[i];
  const where = itemPlace(l.src.key) + " · ਪੰਕਤੀ " + paNum(l.src.idx + 1);
  return `<div class="fav-card rv-card" data-e="${esc(l.eid)}"><div class="fav-meta"><span class="fav-place">${esc(where)}</span><span class="fav-tools"><button class="fav-dl" aria-label="Download this as audio"><svg aria-hidden="true"><use href="#i-download"/></svg></button><button class="fav-del" aria-label="Remove from Review">${DEL}</button>${settings.reviewSort === "own" ? `<button class="fav-grip" aria-label="Drag to reorder">${GRIP}</button>` : ""}</span></div>`;
}
function sectionHTML(item, first) {
  let h = first ? headHTML(item) : sepHTML(item);
  const fav = item.kind === "fav";
  const flow = stream.layout !== "lines";
  const brk = stream.layout === "para" ? paraBreaks(item.lines) : {};
  const ownHead = stream.layout === "para" && settings.paraHead === "own";
  const rv = fav && isReview(item.id);
  h += `<div class="lines section${rv ? " fav-list rv" : fav ? " fav-list" + (settings.favCompact ? " compact" : "") : ""}">`;
  item.lines.forEach((l, i) => {
    if (fav && l.groupStart) h += (i ? `</div>` : "") + (rv && l.rvGroup ? rvGroupHTML(l.rvGroup) : "") + (rv ? rvCardHead(item, i) : favCardHead(item, i));
    if (l.groupStart && l.groupTitle && (item.kind === "bani" || item.kind === "text")) h += `<div class="section-head"><h2>${esc(l.groupTitle)}</h2></div>`;
    if (l.link) { h += `<p class="line link-line" data-i="${i}"><button class="bani-link" data-b="${esc(l.link.slice(2))}"><span class="p">${tokHTML(l.text)}</span><span class="bani-link-note">Open it with audio ›</span></button></p>`; if (flow) h += " "; return; }
    let cls = "line";
    if (l.mool) cls += " mool";
    else if (l.text.charAt(0) === "ੴ") cls += " ikl";
    if (l.hdr && flow) cls += ownHead ? " hdr own" : " hdr";
    h += `<p class="${cls}" data-i="${i}">${wordHTML(item, i, l)}</p>`;
    if (flow) h += brk[i] ? `<span class="pbrk${brk[i] === "row" ? " tie" : ""}"></span>` : " ";
  });
  if (fav && item.lines.length) h += `</div>`;
  if (fav && !item.lines.length) h += isReview(item.id)
    ? `<p class="fav-empty">Nothing to review yet.<br>Tap a word while reading by hand, or triple-tap a pankti while the audio plays, and it lands here.</p>`
    : `<p class="fav-empty">Nothing saved here yet.<br>Tap the bookmark on the island while reading to save a pankti, a few, or a whole shabad here.</p>`;
  h += `</div>`;
  return h;
}

function makeSection(item, first) {
  const el = document.createElement("section");
  el.className = "item " + (stream.layout === "lines" ? "lay-lines" : stream.layout === "para" ? "lay-para" : "lay-print");
  el.dataset.k = item.key;
  el.innerHTML = sectionHTML(item, first);
  return { key: item.key, item, el, lineEls: null, first };
}
function lineEls(sec) {
  if (!sec.lineEls) sec.lineEls = Array.from(sec.el.querySelectorAll("p.line"));
  return sec.lineEls;
}

/* ---------- lookups ---------- */
export function sectionOf(key) { return stream.sections.find(s => s.key === key) || null; }
export function hasItem(key) { return !!sectionOf(key); }
export function lineEl(key, idx) {
  const s = sectionOf(key); if (!s) return null;
  const els = lineEls(s); return els && els[idx] || null;
}
export function wordEl(key, idx, wi) {
  const l = lineEl(key, idx); return l ? l.querySelector(`.w[data-w="${wi}"]`) : null;
}
export function lineTop(el) {
  if (!el) return null;
  const w = el.querySelector(".w,.p");
  const r = (w || el).getBoundingClientRect();
  // §12.8 a pankti folded away inside a compact card stands where its card stands,
  // so anchoring, Recenter and the camera work card by card there
  if (!r.height && !r.width) { const c = el.closest(".fav-card"); if (c) return c.getBoundingClientRect().top; }
  return r.top;
}
/* §12.8 fold or unfold every folder on screen, holding the card at the anchor steady */
export function setFavCompact(on, refCard) {
  const lists = document.querySelectorAll("#stream .fav-list:not(.rv)");       // Review rows are one line already
  if (!lists.length) return;
  const cards = [...document.querySelectorAll("#stream .fav-list:not(.rv) > .fav-card")];
  const y = anchorY();
  const ref = refCard || cards.find(c => c.getBoundingClientRect().bottom > y) || cards[0];
  const before = ref ? ref.getBoundingClientRect().top : null;
  lists.forEach(l => l.classList.toggle("compact", on));
  document.querySelectorAll("#stream .fav-fold-all").forEach(b => b.setAttribute("aria-pressed", on));
  if (ref && ref.isConnected) { const dy = ref.getBoundingClientRect().top - before; if (Math.abs(dy) >= 0.5) { scrollByY(dy); bus.emit("stream:shift", dy); } }
  bus.emit("stream:changed");
}
/* the line whose first row starts at or above viewport y (binary search) */
export function lineAtY(y) {
  for (const s of stream.sections) {
    const r = s.el.getBoundingClientRect();
    if (r.bottom < y) continue;
    if (r.top > y) return { key: s.key, idx: 0 };   // in a gap or a header → its first line
    const els = lineEls(s);
    if (!els.length) return { key: s.key, idx: 0 };
    let lo = 0, hi = els.length - 1;
    while (lo < hi) { const mid = (lo + hi + 1) >> 1; if (lineTop(els[mid]) <= y + 1) lo = mid; else hi = mid - 1; }
    return { key: s.key, idx: lo };
  }
  const last = stream.sections[stream.sections.length - 1];
  if (last) { const els = lineEls(last); return { key: last.key, idx: Math.max(0, els.length - 1) }; }
  return null;
}
/* the section on screen at viewport y */
export function sectionAtY(y) {
  for (const s of stream.sections) { const r = s.el.getBoundingClientRect(); if (r.bottom >= y) return s; }
  return stream.sections[stream.sections.length - 1] || null;
}
/* §9.3 measured once per layout, not per scroll frame */
let lhCache = 0;
const dropLH = () => { lhCache = 0; };
window.addEventListener("resize", dropLH);
bus.on("setting", dropLH);
if (document.fonts) document.fonts.addEventListener("loadingdone", dropLH);
export function lineHeightPx() {
  if (lhCache) return lhCache;
  // sample a real line when one exists
  for (const s of stream.sections) {
    const p = s.el.querySelector("p.line:not(.mool) .w");
    if (p) { const lh = parseFloat(getComputedStyle(p.parentElement).lineHeight); if (lh) return (lhCache = lh); }
  }
  const fs = parseFloat(getComputedStyle(document.documentElement).getPropertyValue("--reader-fs")) || 24;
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
  if (k.kind === "fav") return "solo";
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
  stream.ended = { head: !prevIn(key), tail: !nextIn(key) };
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
  const nk = nextIn(last.key);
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
    bus.emit("stream:changed"); bus.emit("stream:mounted", nk);
  } catch (e) {
    rlog("warn", "stream.append.fail", { key: nk });
  } finally { if (gen === stream.gen) stream.busyAppend = false; }
}

export async function prepend() {
  if (stream.busyPrepend || stream.ended.head || !stream.sections.length) return;
  const first = stream.sections[0];
  const pk = prevIn(first.key);
  if (!pk) { stream.ended.head = true; return; }
  if (stream.mode === "solo") return;
  stream.busyPrepend = true;
  const gen = stream.gen;
  try {
    const item = await getItem(pk);
    if (gen !== stream.gen || hasItem(pk)) return;
    const sec = makeSection(item, !prevIn(pk));      // the stream's true start keeps its book head
    // the old first section loses its book-head and gains a separator
    keepAnchor(() => {
      if (first.first) {
        first.first = false;
        const head = first.el.querySelector(":scope > header.book-head");
        if (head) head.outerHTML = sepHTML(first.item);
      }
      stream.sections.unshift(sec);
      stream.root.insertBefore(sec.el, stream.root.firstChild);
    }, firstVisibleRef());
    bus.emit("stream:changed"); bus.emit("stream:mounted", pk);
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
  if (hasItem(key)) return true;
  const first = stream.sections[0], last = stream.sections[stream.sections.length - 1];
  if (last && nextIn(last.key) === key) { await append(); return hasItem(key); }
  if (first && prevIn(first.key) === key) { await prepend(); return hasItem(key); }
  return false;
}

/* ---------- bounds + growth (§3.1, §3.3) ---------- */
function render(sec) {
  sec.el.innerHTML = sectionHTML(sec.item, sec.first);
  sec.lineEls = null;
  bus.emit("stream:mounted", sec.key);
}
function trim() {
  if (stream.sections.length <= MAX_ITEMS) return;
  // drop from the side away from the reader
  const mid = vh() / 2;
  let at = stream.sections.findIndex(s => s.el.getBoundingClientRect().bottom >= mid);
  if (at < 0) at = stream.sections.length - 1;
  const fromEnd = at < stream.sections.length / 2;
  keepAnchor(() => {
    while (stream.sections.length > MAX_ITEMS) {
      const s = fromEnd ? stream.sections.pop() : stream.sections.shift();
      s.el.remove();
      if (fromEnd) stream.ended.tail = false; else stream.ended.head = false;
    }
  });
  bus.emit("stream:changed");
}

let maintaining = false;
export function maintain() {
  if (maintaining || !stream.sections.length) return;
  maintaining = true;
  try {
    const H = vh();
    const below = document.documentElement.scrollHeight - (window.scrollY + H);
    const trimIfStill = () => { if (!moving()) trim(); };   // when moving, the idle timer comes back
    if (below < H * LOAD_AHEAD_SCREENS) append().then(trimIfStill);
    // above the reader: only once the page is still, unless the top is right here
    if (window.scrollY < H * LOAD_AHEAD_SCREENS && (!moving() || window.scrollY < H * 0.25)) prepend().then(trimIfStill);
    trimIfStill();
  } finally { maintaining = false; }
}

/* re-render every section (layout / header style change), keeping the anchor line (§3.2) */
export function relayout(ref) {
  dropLH();
  keepAnchor(() => {
    for (const s of stream.sections) {
      s.el.className = "item " + (stream.layout === "lines" ? "lay-lines" : stream.layout === "para" ? "lay-para" : "lay-print");
      render(s);
    }
  }, ref);
  bus.emit("stream:changed");
  requestAnimationFrame(maintain);
}
export function setLayout(l) { stream.layout = l; }
/* an item changed (a favourites folder): re-render it in place, keeping the reader's line */
export function replaceItem(key, item, mapIdx) {
  const sec = sectionOf(key); if (!sec) return;
  // a reorder renumbers lines: hold the same PANKTI steady, mapped to its new index
  const at = lineAtY(anchorY());
  const el0 = at && at.key === key ? lineEl(key, at.idx) : null;
  const before = el0 ? lineTop(el0) : null, to = el0 && mapIdx ? mapIdx(at.idx) : null;
  sec.item = item; render(sec);
  const el1 = to != null ? lineEl(key, to) : null;
  if (before != null && el1) { const dy = lineTop(el1) - before; if (Math.abs(dy) >= 0.5) { scrollByY(dy); bus.emit("stream:shift", dy); } }
  bus.emit("stream:changed");
}
