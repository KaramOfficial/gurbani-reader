/* Pankti Search: the vendored Pankti Search matcher over its served index
   (all 1430 Angs + the Banis). Typing (roman or Gurmukhi) or the mic.
   What was heard is never displayed. A hit opens the pankti as a free
   reading detour — no Sehaj Paath is ever disturbed. */

import { SEARCH_BASE, BUILD, baniById } from "./config.js?v=t44.1";
import { esc, paNum, cleanText, rlog, debounce, bus } from "./util.js?v=t44.1";
import { angKey, baniKey } from "./data.js?v=t44.1";
import * as E from "./engine.js?v=t44.1";

let matcher = null, panktis = [], shardRanges = [], shardLoaded = {}, shardPromises = {}, initPromise = null;
let ui = null;   // { input, mic, status, results }
let seq = 0;

function setStatus(m) { if (ui) ui.status.textContent = m || ""; }
function fetchJSON(url) { return fetch(url).then(r => { if (!r.ok) throw new Error("HTTP " + r.status); return r.json(); }); }

/* §9.1: the matcher scripts load the first time Search opens (vendor/ files are never edited) */
let vendorPromise = null;
function loadVendor() {
  if (window.PanktiMatcher) return Promise.resolve();
  if (vendorPromise) return vendorPromise;
  const one = f => new Promise((res, rej) => { const s = document.createElement("script"); s.src = "vendor/" + f + "?v=" + BUILD; s.onload = res; s.onerror = rej; document.head.appendChild(s); });
  vendorPromise = one("search-transliterate.js").then(() => one("search-skeleton.js")).then(() => one("search-matcher.js"))
    .catch(e => { vendorPromise = null; throw e; });
  return vendorPromise;
}
function ensureIndex() {
  if (matcher) return Promise.resolve(true);
  if (initPromise) return initPromise;
  setStatus("Loading search…");
  initPromise = loadVendor().then(() => { if (!window.PanktiMatcher) throw new Error("matcher missing"); }).then(() => Promise.all([fetchJSON(SEARCH_BASE + "manifest.json"), fetchJSON(SEARCH_BASE + "vocab.json"), fetchJSON(SEARCH_BASE + "trigrams.json")]))
    .then(([manifest, vocab, tri]) => {
      let next = 0; shardRanges = [];
      manifest.shards.forEach(sh => { shardRanges.push({ file: sh.file, fromId: next, toId: next + sh.panktis - 1 }); next += sh.panktis; });
      matcher = new window.PanktiMatcher.Matcher(vocab, panktis, tri);
      setStatus("Type a few words, or tap the mic and recite.");
      return true;
    })
    .catch(e => { initPromise = null; rlog("warn", "search.index.fail", String(e && e.message)); setStatus("Search couldn't load — check your connection and try again."); return false; });
  return initPromise;
}
function shardForId(id) { return shardRanges.find(s => id >= s.fromId && id <= s.toId) || null; }
function loadShard(file) {
  if (shardLoaded[file]) return Promise.resolve();
  if (shardPromises[file]) return shardPromises[file];
  shardPromises[file] = fetchJSON(SEARCH_BASE + file)
    .then(rows => { rows.forEach(r => { panktis[r.id] = r; }); shardLoaded[file] = true; })
    .catch(e => { delete shardPromises[file]; throw e; });
  return shardPromises[file];
}

function groupResults(raw) {
  const byKey = {}, order = [];
  raw.forEach(r => {
    const p = panktis[r.id]; const k = p ? p.t : String(r.id);
    if (!byKey[k]) { byKey[k] = { best: r, angs: [], banis: [] }; order.push(k); }
    const g = byKey[k];
    if (r.score > g.best.score) g.best = r;
    if (r.bani) { if (!g.banis.some(x => x.id === r.bani)) g.banis.push({ id: r.bani, pa: (baniById(r.bani) || {}).pa || r.bani }); }
    else if (r.ang != null && !g.angs.includes(r.ang)) g.angs.push(r.ang);
  });
  return order.map(k => byKey[k]).sort((a, b) => b.best.score - a.best.score).slice(0, 10);
}
function locLabel(r) {
  const banis = [];
  (r.bn || (r.bani ? [r.bani] : [])).forEach(id => { const b = baniById(id); if (b && !banis.includes(b.pa)) banis.push(b.pa); });
  if (r.src === "D") return "Sri Dasam Granth Sahib Ji" + (r.dp ? " · Page " + r.dp : "") + (banis.length ? " · " + banis.join(", ") : "");
  if (r.bani && r.ang == null) return (baniById(r.bani) || {}).pa || r.bani;
  if (r.bani) return (baniById(r.bani) || {}).pa + " · ਅੰਗ " + paNum(r.ang);
  return "Sri Guru Granth Sahib Ji · ਅੰਗ " + paNum(r.ang) + (banis.length ? " · " + banis.join(", ") : "");
}
function render(groups, folded) {
  ui.results.innerHTML = "";
  if (!groups.length) { setStatus("No match yet — try a few more words of the line."); return; }
  const top = groups[0].best.score;
  setStatus(folded < 8 || top < 0.5 ? "Best guesses — a few more words would sharpen it:" : groups.length + (groups.length === 1 ? " match" : " matches"));
  groups.forEach(g => {
    const p = panktis[g.best.id]; if (!p) return;
    const r = g.best;
    const others = [];
    g.angs.forEach(a => { if (r.bani || a !== r.ang) others.push("ਅੰਗ " + paNum(a)); });
    g.banis.forEach(x => { if (!r.bani || x.id !== r.bani) others.push(x.pa); });
    const b = document.createElement("button");
    b.className = "search-hit";
    b.innerHTML = `<span class="sh-text">${esc(cleanText(p.t))}</span><span class="sh-meta">${esc(locLabel(r) + (others.length ? " · also in " + others.join(", ") : ""))}</span>`;
    b.onclick = () => {
      rlog("info", "search.open", { ang: r.ang, bani: r.bani, line: r.line });
      import("./sheets.js?v=t44.1").then(m => m.closeSheet());
      if (r.bani) E.openTarget(baniKey(r.bani), r.line);
      else E.openTarget(angKey(r.ang), r.line);
    };
    ui.results.appendChild(b);
  });
}

async function runSearch(text) {
  text = (text || "").trim();
  const my = ++seq;
  if (!text) { ui && (ui.results.innerHTML = ""); setStatus(matcher ? "Type a few words, or tap the mic and recite." : ""); return; }
  if (!(await ensureIndex()) || my !== seq) return;
  setStatus("Searching…");
  const PM = window.PanktiMatcher;
  const heard = PM.foldHeard(text);
  let cand = [];
  try { cand = matcher.candidates(heard); } catch {}
  const files = new Set();
  if (PM.hasLatinToken && PM.hasLatinToken(text)) shardRanges.forEach(s => files.add(s.file));   // skeleton space needs every shard
  else cand.forEach(id => { const s = shardForId(id); if (s) files.add(s.file); });
  const list = [...files];
  const loadedNew = list.some(f => !shardLoaded[f]);
  try {
    await Promise.all(list.map(loadShard));
  } catch { if (my === seq) setStatus("Search failed — check your connection and try again."); return; }
  if (my !== seq) return;
  if (matcher._skel && loadedNew) matcher._skel = null;
  let raw = [];
  try { raw = matcher.search(text, 30).filter(r => panktis[r.id]); } catch (e) { rlog("error", "search.run", String(e && e.message)); }
  if (my !== seq || !ui) return;
  render(groupResults(raw), heard.join("").length);
}
const debounced = debounce(runSearch, 260);

/* §13.2 Follow me's quick search: the same matcher over the same index,
   nothing displayed. Each hit is the pankti's place in the reader:
   { key: "a:N" | "b:id", li, score, text }. Loading the index sets no
   panel status (there may be no panel open). */
export async function searchPlaces(text, n = 30) {
  text = (text || "").trim();
  if (!text) return [];
  if (!(await ensureIndex())) throw new Error("search index");
  const PM = window.PanktiMatcher;
  let cand = [];
  try { cand = matcher.candidates(PM.foldHeard(text)); } catch {}
  const files = new Set();
  cand.forEach(id => { const s = shardForId(id); if (s) files.add(s.file); });
  const list = [...files];
  const loadedNew = list.some(f => !shardLoaded[f]);
  await Promise.all(list.map(loadShard));
  if (matcher._skel && loadedNew) matcher._skel = null;
  let raw = [];
  try { raw = matcher.search(text, n).filter(r => panktis[r.id]); } catch (e) { rlog("error", "fm.search", String(e && e.message)); }
  return raw.filter(r => (r.bani || r.src !== "D" && r.ang != null) && r.line != null)   // Dasam outside a reader Bani has no place here
    .map(r => ({ key: r.bani ? baniKey(r.bani) : angKey(r.ang), li: r.line, score: r.score, text: r.text || (panktis[r.id] || {}).t || "" }));
}
export function searchMicStop() { stopMic(); }
export function warmSearch() { return ensureIndex(); }

/* voice: finals only, never displayed */
const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
let recog = null, listening = false;
function stopMic() { if (listening && recog) { try { recog.stop(); } catch {} } }

export function openSearchPanel(container) {
  container.innerHTML = `
    <div class="search-row">
      <input type="text" id="searchInput" placeholder="Type a line — English or ਪੰਜਾਬੀ" autocomplete="off" autocapitalize="off" spellcheck="false" autofocus aria-label="Type a line to search" />
      <button class="search-mic" id="searchMic" aria-label="Recite a pankti"><svg width="20" height="20"><use href="#i-mic"/></svg></button>
    </div>
    <p class="search-status" id="searchStatus" role="status"></p>
    <div class="search-results" id="searchResults"></div>`;
  ui = { input: container.querySelector("#searchInput"), mic: container.querySelector("#searchMic"), status: container.querySelector("#searchStatus"), results: container.querySelector("#searchResults") };
  ui.input.addEventListener("input", () => debounced(ui.input.value));
  ui.input.addEventListener("keydown", e => { if (e.key === "Enter") { e.preventDefault(); runSearch(ui.input.value); ui.input.blur(); } });
  ui.mic.hidden = !SR;
  if (SR) ui.mic.onclick = async () => {
    if (listening) { stopMic(); return; }
    if (!(await ensureIndex())) return;
    bus.emit("fm:stop");                                  // §13.7 one microphone at a time
    recog = new SR(); recog.lang = "pa-IN"; recog.interimResults = false; recog.continuous = false; recog.maxAlternatives = 1;
    recog.onresult = ev => { const t = Array.from(ev.results).filter(r => r.isFinal).map(r => r[0].transcript.trim()).join(" "); if (t) runSearch(t); };
    recog.onend = () => { listening = false; ui && ui.mic.classList.remove("listening"); };
    recog.onerror = ev => {
      listening = false; ui && ui.mic.classList.remove("listening");
      setStatus({ "not-allowed": "Microphone permission was denied — allow the mic, or type the line.", "no-speech": "Nothing heard — tap the mic and recite again, a little closer.", "audio-capture": "No microphone found — type the line instead.", "network": "Voice needs a network connection — check it, or type the line." }[ev.error] || "Voice didn't work that time — tap to retry, or type the line.");
    };
    try { recog.start(); listening = true; ui.mic.classList.add("listening"); setStatus("Listening… recite the line."); } catch {}
  };
  ensureIndex();
}
export function closeSearchPanel() { stopMic(); seq++; ui = null; }
