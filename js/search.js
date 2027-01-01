/* Pankti Search: the vendored Pankti Search matcher over its served index
   (all 1430 Angs + the Banis). Typing (roman or Gurmukhi) or the mic.
   What was heard is never displayed. A hit opens the pankti as a free
   reading detour — no Sehaj Paath is ever disturbed. */

import { SEARCH_BASE, BUILD, baniById } from "./config.js?v=t148";
import { esc, paNum, cleanText, rlog, debounce, bus, ls } from "./util.js?v=t148";
import { angKey, baniKey } from "./data.js?v=t148";
import * as E from "./engine.js?v=t148";

let matcher = null, panktis = [], shardRanges = [], shardLoaded = {}, shardPromises = {}, initPromise = null;
let ui = null;   // { input, mic, status, results, modes, foot }
/* §7.14 the panel's two kinds of search: "words" (Pankti Search, this file) or "meaning" (meaning.js) */
let mode = ls.get("search-mode-v1", "words") === "meaning" ? "meaning" : "words";
let meaningMod = null;
const loadMeaningMod = () => meaningMod ? Promise.resolve(meaningMod) : import("./meaning.js?v=t148").then(m => (meaningMod = m));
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
/* An app on this engine (11.6) may search on a thread of its own: { ready(say): Promise, find(text, n): Promise<{ raw, rows, len }> }, the same
   matcher over the same index. The rest of Search is as it is. Where that fails, and here, the search is this file's own */
let away = null;
export function searchWith(engine) { away = engine; }
const gone = e => { away = null; rlog("warn", "search.away", String(e && e.message)); };
async function findAway(text, n) { const r = await away.find(text, n); r.rows.forEach(p => { panktis[p.id] = p; }); return r; }
function ensureIndex() {
  if (away) return away.ready(setStatus).then(() => true, e => { gone(e); return ensureIndex(); });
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
      import("./sheets.js?v=t148").then(m => m.closeSheet());
      if (r.bani) E.openTarget(baniKey(r.bani), r.line);
      else E.openTarget(angKey(r.ang), r.line);
    };
    ui.results.appendChild(b);
  });
}

async function runSearch(text, show = render) {
  if (mode === "meaning") return runMeaning(text);
  text = (text || "").trim();
  const my = ++seq;
  if (!text) { ui && (ui.results.innerHTML = ""); setStatus(matcher ? "Type a few words, or tap the mic and recite." : ""); return; }
  if (!(await ensureIndex()) || my !== seq) return;
  if (away) {
    let r; try { r = await findAway(text, 30); } catch (e) { gone(e); return my === seq ? runSearch(text, show) : undefined; }
    if (my !== seq || !ui) return;
    const groups = groupResults(r.raw); show(groups, r.len); return groups.length ? groups[0].best.score : 0;
  }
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
  const groups = groupResults(raw);
  show(groups, heard.join("").length);
  return groups.length ? groups[0].best.score : 0;
}
const debounced = debounce(t => runSearch(t), 260);
const debouncedMeaning = debounce(t => runSearch(t), 700);   // each meaning query is a model run: wait for a pause

/* §7.14 Search by meaning */
const MEANING_HINT = "Describe the pankti in English, in your own words.";
function mb(n) { return Math.round(n / 1e6) + " MB"; }
function meaningOffer() {
  // the first time on this device: say what it downloads, and wait for a tap
  ui.results.innerHTML = "";
  const b = document.createElement("button");
  b.className = "search-download"; b.textContent = "Download meaning search";
  loadMeaningMod().then(m => m.meaningSize()).then(n => { if (n) b.textContent = "Download meaning search (" + mb(n) + ", once)"; });
  b.onclick = () => { b.remove(); startMeaning().then(() => ui && ui.input.value.trim() && runSearch(ui.input.value)); };
  setStatus("Search by meaning finds a pankti from what it says, in English. It needs a one-time download, kept on this device.");
  ui.results.appendChild(b);
}
async function startMeaning() {
  const m = await loadMeaningMod();
  if (!m.meaningReady()) setStatus("Getting meaning search ready…");
  try {
    await m.loadMeaning((got, total) => { if (ui && mode === "meaning" && total) setStatus("Downloading meaning search… " + mb(got) + " of " + mb(total)); });
  } catch (e) { if (ui && mode === "meaning") setStatus("Meaning search couldn't load — check your connection and try again."); return false; }
  if (ui && mode === "meaning") { setStatus(ui.input.value.trim() ? "" : MEANING_HINT); ui.foot.textContent = m.meaningCredit(); }
  return true;
}
async function runMeaning(text) {
  text = (text || "").trim();
  const my = ++seq;
  if (!ui) return;
  const m = await loadMeaningMod();
  if (!m.meaningReady() && !m.meaningAgreed()) { if (my === seq) meaningOffer(); return; }
  if (!text) { ui.results.innerHTML = ""; if (m.meaningReady()) setStatus(MEANING_HINT); else startMeaning(); return; }
  if (!m.meaningReady() && !(await startMeaning())) return;
  if (my !== seq || !ui) return;
  setStatus("Searching by meaning…");
  let res;
  try { res = await m.searchMeaning(text); } catch (e) { rlog("error", "meaning.run", String(e && e.message)); if (my === seq && ui) setStatus("Search failed — try again."); return; }
  if (!res || my !== seq || !ui || mode !== "meaning") return;
  setStatus(res.length ? "Closest in meaning:" : "Nothing found — try saying it another way.");
  m.renderMeaning(res, ui, () => import("./sheets.js?v=t148").then(s => s.closeSheet()));
}
function setMode(next) {
  if (!ui || next === mode) return;
  mode = next; ls.set("search-mode-v1", mode);
  stopMic(); seq++;
  applyMode();
  if (mode === "words") ensureIndex();
  runSearch(ui.input.value);
}
function applyMode() {
  ui.modes.querySelectorAll("button").forEach(b => b.classList.toggle("active", b.dataset.mode === mode));
  ui.input.placeholder = mode === "meaning" ? "What does the pankti say? In English…" : "Type a line — English or ਪੰਜਾਬੀ";
  ui.input.setAttribute("aria-label", mode === "meaning" ? "Describe the pankti's meaning" : "Type a line to search");
  ui.input.setAttribute("autocapitalize", mode === "meaning" ? "sentences" : "off");
  ui.mic.hidden = !SR || mode === "meaning";
  ui.results.innerHTML = ""; ui.foot.textContent = "";
  if (mode === "meaning" && meaningMod && meaningMod.meaningReady()) ui.foot.textContent = meaningMod.meaningCredit();
}

/* §13.2 Follow me's quick search: the same matcher over the same index,
   nothing displayed. Each hit is the pankti's place in the reader:
   { key: "a:N" | "b:id", li, score, text }. Loading the index sets no
   panel status (there may be no panel open). */
export async function searchPlaces(text, n = 30) {
  text = (text || "").trim();
  if (!text) return [];
  if (!(await ensureIndex())) throw new Error("search index");
  if (away) try { return placesOf((await findAway(text, n)).raw); } catch (e) { gone(e); return searchPlaces(text, n); }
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
  return placesOf(raw);
}
function placesOf(raw) {
  return raw.filter(r => (r.bani || r.src !== "D" && r.ang != null) && r.line != null)   // Dasam outside a reader Bani has no place here
    .map(r => ({ key: r.bani ? baniKey(r.bani) : angKey(r.ang), li: r.line, score: r.score, text: r.text || (panktis[r.id] || {}).t || "" }));
}
/* An app on this engine (11.6) may do the listening itself: what was heard so far is searched as what is typed is, and the groups go to `show(groups, len)`,
   which draws them with `showFound` when it likes. → the first one's score. Nothing here calls these */
export const searchHeard = (text, show) => runSearch(text, show);
export function showFound(groups, len) { if (ui) render(groups, len); }
export function searchMicStop() { stopMic(); }
export function warmSearch() { return ensureIndex(); }

/* voice: finals only, never displayed.
   §7.6 One tap keeps the mic on: the speech service ends a session after a
   second or two of silence, so while it is on each end reopens it (as Follow
   me does, 13.9), until a recited line finds a match, the mic is tapped
   again, Search closes, or MIC_MAX passes with nothing heard. */
const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
const MIC_MAX = 60000, MIC_FAILS = 5, MIC_DONE = 0.6;   // 0.6: the matcher's medium band, a real match rather than a guess
let recog = null, listening = false, micFails = 0, micHeardAt = 0, micT = 0;
function micOff(msg) {
  listening = false; clearTimeout(micT); micT = 0;
  const r = recog; recog = null;
  if (r) { r.onend = r.onerror = r.onresult = null; try { r.abort ? r.abort() : r.stop(); } catch {} }
  ui && ui.mic.classList.remove("listening");
  if (msg != null) setStatus(msg);
}
function stopMic() { if (listening) micOff(); }
export const MIC_FATAL = { "not-allowed": "Microphone permission was denied — allow the mic, or type the line.",
  "service-not-allowed": "Microphone permission was denied — allow the mic, or type the line.",
  "audio-capture": "No microphone found — type the line instead.",
  "language-not-supported": "This browser can't listen in Punjabi — type the line instead." };
function micOpen() {
  clearTimeout(micT); micT = 0;
  if (!listening || !ui) return;
  if (Date.now() - micHeardAt > MIC_MAX) { micOff("Nothing heard — tap the mic and recite again, a little closer."); return; }
  const r = recog = new SR(); r.lang = "pa-IN"; r.interimResults = false; r.continuous = true; r.maxAlternatives = 1;
  r.onresult = async ev => {
    if (recog !== r) return;
    micFails = 0; micHeardAt = Date.now();
    let t = "";
    for (let i = ev.resultIndex; i < ev.results.length; i++) if (ev.results[i].isFinal) t += " " + ev.results[i][0].transcript.trim();
    t = t.trim(); if (!t) return;
    const top = await runSearch(t);
    if (top >= MIC_DONE && recog === r) micOff(null);    // a real match: the mic's job is done, the results stay still
  };
  r.onerror = ev => {
    if (recog !== r) return;
    if (MIC_FATAL[ev.error]) { micOff(MIC_FATAL[ev.error]); return; }
    if (ev.error !== "no-speech" && ev.error !== "aborted") micFails++;   // silence is not a failure
  };
  r.onend = () => {
    if (recog !== r || !listening) return;
    if (micFails >= MIC_FAILS) { micOff(navigator.onLine === false ? "Voice needs a network connection — check it, or type the line." : "Voice didn't work that time — tap to retry, or type the line."); return; }
    micT = setTimeout(micOpen, micFails ? 400 * micFails : 0);
  };
  try { r.start(); } catch { micFails++; micT = setTimeout(micOpen, 400 * micFails); }
}

export function openSearchPanel(container) {
  container.innerHTML = `
    <div class="seg search-modes" role="group" aria-label="Search by"><button data-mode="words">Words</button><button data-mode="meaning">Meaning</button></div>
    <div class="search-row">
      <input type="text" id="searchInput" placeholder="Type a line — English or ਪੰਜਾਬੀ" autocomplete="off" autocapitalize="off" spellcheck="false" autofocus aria-label="Type a line to search" />
      <button class="search-mic" id="searchMic" aria-label="Recite a pankti"><svg width="20" height="20"><use href="#i-mic"/></svg></button>
    </div>
    <p class="search-status" id="searchStatus" role="status"></p>
    <div class="search-results" id="searchResults"></div>
    <p class="search-foot" id="searchFoot"></p>`;
  ui = { input: container.querySelector("#searchInput"), mic: container.querySelector("#searchMic"), status: container.querySelector("#searchStatus"), results: container.querySelector("#searchResults"),
    modes: container.querySelector(".search-modes"), foot: container.querySelector("#searchFoot") };
  ui.modes.querySelectorAll("button").forEach(b => { b.onclick = () => setMode(b.dataset.mode); });
  ui.input.addEventListener("input", () => (mode === "meaning" ? debouncedMeaning : debounced)(ui.input.value));
  ui.input.addEventListener("keydown", e => { if (e.key === "Enter") { e.preventDefault(); runSearch(ui.input.value); ui.input.blur(); } });
  applyMode();
  if (SR) ui.mic.onclick = async () => {
    if (listening) { micOff(""); return; }
    if (!(await ensureIndex()) || !ui) return;
    bus.emit("fm:stop");                                  // §13.7 one microphone at a time
    listening = true; micFails = 0; micHeardAt = Date.now();
    ui.mic.classList.add("listening"); setStatus("Listening… recite the line.");
    micOpen();
  };
  if (mode === "meaning") runMeaning("");
  else ensureIndex();
}
export function closeSearchPanel() { stopMic(); seq++; ui = null; }
