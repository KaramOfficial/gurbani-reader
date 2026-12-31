/* Surfaces (§7.3–7.6): Menu / Library / Search sheet, Go-to-Ang + Paath popups. */

import { $, bus, esc, paNum, latinNum, rlog, cleanText } from "./util.js?v=t136";
import { BANIS, ANG_MAX, ANG_MIN, BUILD } from "./config.js?v=t136";
import { angKey, baniKey, textKey, textTitle, parseKey, peekItem, getItem, itemPlace } from "./data.js?v=t136";
import { WORKS, SGGS_BANIS, workById } from "./texts.js?v=t136";
import { player, usesMse } from "./audio.js?v=t136";
import {
  settings, setSetting, getPaaths, addPaath, renamePaath, activeCtx, getHead, headKey, lastFreeCtx, paathById,
  getFavs, favById, addFolder, renameFolder, removeFolder, restoreFolder, removeFav, restoreFav, isReview, REVIEW, GUR_FONTS, GUR_FONTS_ADV, GUR_FONTS_ALL, GUR_ASCII, entryWords } from "./store.js?v=t136";
import * as E from "./engine.js?v=t136";
import { toast, stepFont, setLayoutChoice, sizeClass, currentLayout, paintIsland, hideCluster, showFloat } from "./ui.js?v=t136";
import { openSearchPanel, closeSearchPanel } from "./search.js?v=t136";
import { toAscii } from "./ascii.js?v=t136";
import { installKind, promptInstall } from "./install.js?v=t136";
import { SOURCES, DEFAULT_SOURCE, sourceOf, sourceName, sourceLine, sourceBadge } from "./sources.js?v=t136";
import { openSurface, closeSurface } from "./nav.js?v=t136";
import { renderHistory, fmtDur } from "./historyview.js?v=t136";
import { sessions as histSessions, todayMs } from "./history.js?v=t136";
import { soundCan, soundArmed, armSound, soundMeta, soundFile, clearSound } from "./fmsound.js?v=t136";
import { fmLogText, fmLogFile, fmLogSize, clearFmLog, restoreFmLog } from "./fmlog.js?v=t136";

const body = document.body;

/* ---------- sheet ---------- */
let panel = null;
let lastFocus = null;
export function openSheet(p) {
  fromLibrary = false;
  if (p === "search") E.takeReadingNow();              // §5.2 the line being read is the place a result jumps from
  hideCluster();
  if (body.classList.contains("popup-open")) closePopup();
  lastFocus = document.activeElement;
  if (!panel) openSurface("sheet", sheetBack);         // §7.13 Back closes it
  panel = p;
  body.classList.add("sheet-open");
  renderSheet();
  paintIsland();
  setTimeout(() => { const f = $("sheet").querySelector("input[autofocus]") || $("sheetClose"); f && f.focus({ preventScroll: true }); }, 60);
}
export function closeSheet() {
  if (!panel) return;
  if (panel === "search") closeSearchPanel();
  panel = null;
  closeSurface("sheet");
  body.classList.remove("sheet-open");
  paintIsland();
  try { lastFocus && lastFocus.focus({ preventScroll: true }); } catch {}
}
function renderSheet(keep = false) {
  const b = $("sheetBody"), top = b.scrollTop;
  $("sheetBack").hidden = true;
  $("sheetTitle").textContent = panel === "library" ? "Library" : panel === "favs" ? "Favourites" : panel === "history" ? "History" : panel === "search" ? "Search" : "Menu";
  b.innerHTML = "";
  if (panel === "menu") renderMenu(b);
  else if (panel === "library") renderLibrary(b);
  else if (panel === "favs") renderFavs(b);
  else if (panel === "history") renderHistory(b, { done: closeSheet, rerender: () => renderSheet(true), back: toLibrary });
  else if (panel === "search") openSearchPanel(b);
  b.scrollTop = keep ? top : 0;
}
function toLibrary() { panel = "library"; renderSheet(); }
/* §7.13 Back in a sheet: Favourites and History go back to the Library they
   were opened from (and stay a layer); anything else closes */
let fromLibrary = false;                              // Favourites / History were opened from the Library (not the Paath popup's dock)
function sheetBack() {
  if ((panel === "favs" || panel === "history") && fromLibrary) { panel = "library"; renderSheet(); openSurface("sheet", sheetBack); return; }
  closeSheet();
}
$("sheetClose").onclick = closeSheet;
$("sheetBack").onclick = () => { panel = "menu"; renderSheet(); };
$("scrim").onclick = () => { closeSheet(); closePopup(); };
/* §7.5 a sheet goes away at any press outside it, on every screen: the
   phone's dimmed backdrop and the wide screen's undimmed dock alike (the
   dock leaves the reading live, so it has no backdrop to catch the press).
   What the sheet raised (a popup, a notice) belongs to it, and the buttons
   that open a sheet toggle it themselves. */
const SHEET_OWN = "#sheet, #popup, #toast, #float, #menuBtn, #libraryBtn, #searchBtn, #cSearch";
document.addEventListener("pointerdown", e => {
  if (!panel || (e.target.closest && e.target.closest(SHEET_OWN))) return;
  closeSheet();
}, true);
$("menuBtn").onclick = () => panel === "menu" ? closeSheet() : openSheet("menu");
$("libraryBtn").onclick = () => panel === "library" || panel === "favs" || panel === "history" ? closeSheet() : openSheet("library");
$("searchBtn").onclick = () => panel === "search" ? closeSheet() : openSheet("search");
$("cSearch").onclick = () => openSheet("search");
window.addEventListener("keydown", e => { if (e.key === "Escape") { if (body.classList.contains("popup-open")) closePopup(); else closeSheet(); } });
bus.on("ctx", () => { if (panel === "library" || panel === "menu" || panel === "favs") renderSheet(); });
/* §14.6 History stays current while open: a new or closed session, and the
   live one's minutes */
bus.on("history", () => { if (panel === "history") renderSheet(true); });
setInterval(() => { if (panel === "history" && document.visibilityState === "visible" && histSessions().some(s => s.live)) renderSheet(true); }, 20e3);
bus.on("favs", () => { if (panel === "favs" && !editingFav) renderSheet(); if (popupKind === "folder") renderPopup(); });

function h(tag, attrs = {}, html = "") {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) { if (k === "on") Object.entries(v).forEach(([e, f]) => el.addEventListener(e, f)); else if (v !== false && v != null) el.setAttribute(k, v === true ? "" : v); }
  if (html) el.innerHTML = html;
  return el;
}
function seg(options, value, onPick, label, id) {
  const s = h("div", { class: "seg", role: "group", "aria-label": label || "", id: id || null });
  options.forEach(([v, t]) => s.appendChild(h("button", { class: v === value ? "active" : null, "aria-pressed": v === value ? "true" : "false", on: { click: () => { onPick(v); renderSheet(); } } }, esc(t))));
  return s;
}
function row(lbl, control, sub) {
  const r = h("div", { class: "menu-row" });
  r.appendChild(h("div", {}, `<span class="menu-label">${esc(lbl)}</span>${sub ? `<p class="menu-note">${esc(sub)}</p>` : ""}`));
  r.appendChild(h("span", { class: "menu-spacer" }));
  r.appendChild(control); return r;
}
const CHEV = '<span class="menu-navrow-chev" aria-hidden="true">›</span>';
const LIB_ICO = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 19.5A2.5 2.5 0 0 1 6.5 17H20V4H6.5A2.5 2.5 0 0 0 4 6.5v13z"/><path d="M4 19.5A2.5 2.5 0 0 0 6.5 22H20v-5"/></svg>';
function navrow(icon, label, note, onClick) {
  return h("button", { class: "menu-navrow", on: { click: onClick } }, `${icon}<span class="menu-navrow-text"><span class="menu-label">${esc(label)}</span><span class="menu-note">${esc(note)}</span></span>${CHEV}`);
}

/* ---------- Menu ---------- */
const INSTALL_ICO = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="6" y="2.5" width="12" height="19" rx="2.6"/><path d="M12 7.5v7"/><path d="M9 11.8l3 3 3-3"/><path d="M10.5 18.6h3"/></svg>';
/* §11.5 offered first, only while the browser can install it */
function installRow() {
  const k = installKind();
  if (k === "prompt") return navrow(INSTALL_ICO, "Install the app", "Its own icon and window, no browser bar", async () => {
    const r = await promptInstall();
    if (r === "accepted") toast("Installing — it will open from your home screen.");
    renderSheet();
  });
  if (k === "ios") return navrow(INSTALL_ICO, "Add to Home Screen", "Opens like an app, full screen", () => {
    toast("In Safari, tap Share (the square with the arrow), then “Add to Home Screen”.", 7000);
  });
  return null;
}
bus.on("install", () => { if (panel === "menu" && document.body.classList.contains("sheet-open")) renderSheet(); });
/* §1.7 the Gurbani font picker: a closed field naming the current font;
   tapping it drops down the choices, each previewed in its own face at
   the one visual size, so the difference is what is on show. The Ek Type
   faces are listed only in Advanced mode; with it off the foot of the
   list offers to turn it on. */
let fontPickerOpen = false;
function fontPicker(b) {
  const cur = GUR_FONTS_ALL.find(f => f[0] === settings.gurFont) || GUR_FONTS[0];
  const field = h("button", { class: "font-field", "aria-expanded": fontPickerOpen ? "true" : "false", "aria-haspopup": "listbox",
    on: { click: () => { fontPickerOpen = !fontPickerOpen; renderSheet(true); } } },
    `<span class="font-field-pill">${esc(cur[1])}<span class="font-field-chev" aria-hidden="true">▾</span></span>`);
  b.appendChild(row("Gurbani font", field));
  if (!fontPickerOpen) return;
  const list = h("div", { class: "font-list", role: "listbox", "aria-label": "Gurbani font" });
  const group = (label, fonts) => {
    list.appendChild(h("div", { class: "font-group" }, esc(label)));
    fonts.forEach(([id, name]) => {
      const sample = GUR_ASCII.has(id) ? toAscii("ਸਤਿਨਾਮੁ") : "ਸਤਿਨਾਮੁ";
      list.appendChild(h("button", { class: "font-opt" + (id === settings.gurFont ? " active" : ""), role: "option",
        "aria-selected": id === settings.gurFont ? "true" : "false",
        on: { click: () => { fontPickerOpen = false; setSetting("gurFont", id); renderSheet(true); } } },
        `<span class="font-sample" data-font="${id}" aria-hidden="true">${esc(sample)}</span><span class="font-opt-name">${esc(name)}</span><span class="font-opt-check" aria-hidden="true">${id === settings.gurFont ? "✓" : ""}</span>`));
    });
  };
  group("Fonts", GUR_FONTS);
  if (settings.advanced) group("Advanced · Ek Type", GUR_FONTS_ADV);
  else list.appendChild(h("button", { class: "font-more", on: { click: () => { setSetting("advanced", true); renderSheet(true); } } },
    `<span>More fonts from Ek Type</span><span class="font-more-note">Turn on Advanced mode</span>`));
  b.appendChild(list);
}
function renderMenu(b) {
  const inst = installRow(); if (inst) { inst.classList.add("menu-install"); b.appendChild(inst); }
  b.appendChild(h("h3", {}, "Display"));
  const fs = h("span", { style: "display:flex;gap:4px" });
  fs.appendChild(h("button", { class: "fbtn small", "aria-label": "Smaller text", on: { click: () => stepFont(-1) } }, "A−"));
  fs.appendChild(h("button", { class: "fbtn large", "aria-label": "Larger text", on: { click: () => stepFont(1) } }, "A+"));
  b.appendChild(row("Text size", fs));
  b.appendChild(row("Layout", seg([["lines", "Lines"], ["para", "Paragraphs"], ["print", "Print"]], currentLayout(), setLayoutChoice, "Layout"),
    currentLayout() === "lines" ? "One pankti per line." : currentLayout() === "para" ? "Panktis flow into paragraphs." : "Flows like print."));
  if (currentLayout() === "para") b.appendChild(row("Paragraph headers", seg([["inline", "Inline"], ["own", "Own line"]], settings.paraHead, v => setSetting("paraHead", v), "Paragraph headers")));
  b.appendChild(row("Appearance", seg([["day", "Day"], ["auto", "Auto"], ["night", "Night"]], settings.appearance, v => setSetting("appearance", v), "Appearance")));
  if (settings.appearance === "night") b.appendChild(row("Night brightness", seg([["0", "Dim"], ["1", "Brighter"], ["2", "Brightest"]], String(settings.nightLift), v => setSetting("nightLift", +v), "Night brightness")));
  if (settings.appearance === "night") b.appendChild(row("Dim outside focus", seg([["none", "Off"], ["partial", "Partial"], ["full", "Full"]], settings.falloff, v => setSetting("falloff", v), "Dim outside focus")));

  fontPicker(b);
  b.appendChild(row("Vishraam colours", seg([[true, "On"], [false, "Off"]], settings.vishraam, v => setSetting("vishraam", v), "Vishraam colours"), "Colour the word before each pause."));

  b.appendChild(h("h3", {}, "Reading"));
  b.appendChild(row("Follow-along highlight", seg([["off", "Off"], ["sentence", "Sentence"], ["word", "Word"]], settings.hlMode, v => setSetting("hlMode", v), "Follow-along highlight")));
  b.appendChild(row("Auto-scroll", seg([[false, "Off"], [true, "On"]], settings.autoScroll, v => setSetting("autoScroll", v), "Auto-scroll"), "Follow the audio."));
  b.appendChild(row("Advanced mode", seg([[false, "Off"], [true, "On"]], settings.advanced, v => setSetting("advanced", v), "Advanced mode"), "Speeds 1× to 4×, and the Ek Type fonts."));

  b.appendChild(h("h3", {}, "Account"));
  const acct = h("div", { id: "acctBox" });
  b.appendChild(acct);
  bus.emit("account:render", acct);

  b.appendChild(navrow(LIB_ICO, "Library", "Sri Guru Granth Sahib Ji · Nitnem · Dasam Granth and more", () => { panel = "library"; renderSheet(); }));

  const src = sourceRow(); if (src) b.appendChild(src);

  // §13.14 record the reader's voice with the next Follow me; §13.10 the Follow me log: hand the last day and the recording over as files, copy the log as text, or clear both
  const snd = soundMeta(), mins = snd && snd.pieces ? Math.max(1, Math.round(snd.secs / 60)) + " min of sound" : "";
  if (soundCan()) b.appendChild(row("Record my next Follow me", seg([[false, "Off"], [true, "On"]], soundArmed(), armSound, "Record my next Follow me"), snd && snd.said ? "Last time: " + snd.said : "Your voice beside the words it hears, to make following better. Stays on this device until you send it."));
  if (fmLogSize()) {
    const lg = h("span", { style: "display:flex;gap:4px" });
    const voice = mins ? soundFile() : null;      // read before the tap: a share must follow it at once
    lg.appendChild(h("button", { class: "fbtn", on: { click: async () => {
      const files = [fmLogFile()].concat(await voice || []);
      if (navigator.canShare && navigator.canShare({ files })) { try { await navigator.share({ files }); return; } catch (e) { if (e && e.name === "AbortError") return; } }
      for (const f of files) { const a = h("a", { href: URL.createObjectURL(f), download: f.name }); document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 60000); }
      toast("Saved to your downloads: " + files.map(f => f.name).join(", "));
    } } }, "Send"));
    lg.appendChild(h("button", { class: "fbtn", on: { click: async () => {
      const txt = fmLogText();
      let ok = false;
      try { await navigator.clipboard.writeText(txt); ok = true; } catch {}
      if (!ok && navigator.share) { try { await navigator.share({ title: "Follow me log", text: txt }); ok = true; } catch {} }
      toast(ok ? "Follow me log copied — " + fmLogSize() + " entries." : "Couldn't copy the log on this device.");
    } } }, "Copy"));
    lg.appendChild(h("button", { class: "fbtn", on: { click: () => {
      const old = clearFmLog(); let gone = mins ? setTimeout(() => clearSound(snd.t0), 7500) : 0; renderSheet();
      showFloat(mins ? "Follow me log and recording cleared" : "Follow me log cleared", [["Undo", () => { clearTimeout(gone); restoreFmLog(old); if (panel === "menu") renderSheet(); }]], 7000);
    } } }, "Clear"));
    b.appendChild(row("Follow me log", lg, fmLogSize() + " entries" + (mins ? " and " + mins : "") + " · kept on this device only"));
  }

  // §11.1 which build is running, and the audio path this device uses (§4.1, §4.4);
  // the refresh button beside it pulls the latest build, like the
  // new-version notice's Refresh
  const ver = h("span", { style: "display:flex;align-items:center;gap:4px" });
  ver.appendChild(h("span", { class: "menu-version" }, esc(BUILD)));
  ver.appendChild(h("button", { class: "fbtn version-refresh", "aria-label": "Refresh to the latest version", title: "Refresh to the latest version",
    on: { click: () => location.reload() } },
    `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M21 12a9 9 0 1 1-2.64-6.36"/><path d="M21 3v6h-6"/></svg>`));
  b.appendChild(row("Version", ver, "Audio: " + (usesMse() ? "Media Source (mp3)" : "decoded PCM")));
}

/* §2.4 the Menu's Source row: where the text being read comes from. A
   folder's lines come from their own Angs and Banis, so it names those. */
function sourceRow() {
  const k = E.viewedItemKey(); if (!k) return null;
  let note = sourceLine(k), id = (sourceOf(k) || {}).text;
  if (!note && k.startsWith("f:")) {
    const f = favById(k.slice(2));
    const ids = [...new Set((f ? f.items : []).flatMap(e => e.parts.map(p => (sourceOf(p.key) || {}).text)).filter(Boolean))];
    if (!ids.length) return null;
    id = ids[0];
    note = "Text: " + ids.map(sourceName).join(", ") + " · each line from its own Ang or Bani";
  }
  const s = SOURCES[id]; if (!s) return null;
  const link = h("a", { class: "menu-version menu-source", href: s.url, target: "_blank", rel: "noopener" }, esc(s.name) + " ↗");
  return row("Source", link, note);
}

/* ---------- Library ---------- */
const HEART = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linejoin="round" aria-hidden="true"><path d="M12 20.5s-7.5-4.6-9.2-9.4C1.6 7.7 3.9 4.5 7.3 4.5c2 0 3.6 1.1 4.7 2.8 1.1-1.7 2.7-2.8 4.7-2.8 3.4 0 5.7 3.2 4.5 6.6-1.7 4.8-9.2 9.4-9.2 9.4z"/></svg>';
const CLOCK = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" aria-hidden="true"><circle cx="12" cy="12" r="8.5"/><path d="M12 7.5V12l3 2"/></svg>';
const REVIEW_ICO = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 12a8 8 0 1 0 2.4-5.7"/><path d="M4 4v4.5h4.5"/></svg>';
/* §7.5 the Library's three doors: Favourites, History (§14), Review (§12.9) */
function libTabs() {
  const t = h("div", { class: "lib-tabs", role: "group", "aria-label": "Your collections" });
  const n = getFavs().folders.filter(f => !isReview(f.id)).length;
  const rv = favById(REVIEW), rn = rv ? rv.items.length : 0;
  t.appendChild(h("button", { class: "lib-tab", on: { click: () => { fromLibrary = true; panel = "favs"; renderSheet(); } } }, `${HEART}<span class="lib-tab-label">Favourites</span><span class="lib-tab-note">${paNum(n)} ${n === 1 ? "folder" : "folders"}</span>`));
  const today = todayMs(), hn = histSessions().length;
  t.appendChild(h("button", { class: "lib-tab", on: { click: () => { fromLibrary = true; panel = "history"; renderSheet(); } } }, `${CLOCK}<span class="lib-tab-label">History</span><span class="lib-tab-note">${today >= 60e3 ? esc(fmtDur(today)) + " today" : hn ? paNum(hn) + (hn === 1 ? " session" : " sessions") : "Empty"}</span>`));
  t.appendChild(h("button", { class: "lib-tab" + (activeCtx() === "fav:" + REVIEW ? " current" : ""), on: { click: () => { closeSheet(); E.openFav(REVIEW); } } }, `${REVIEW_ICO}<span class="lib-tab-label">Review</span><span class="lib-tab-note">${rn ? paNum(rn) + " to review" : "Empty"}</span>`));
  return t;
}
/* §7.4a the Paath popup's dock: the Library's doors, one row of small tiles,
   so the popup stays a Paath picker and never a long Library to scroll */
function quickDock() {
  const d = h("div", { class: "quick-dock", role: "group", "aria-label": "Library" });
  const rv = favById(REVIEW), rn = rv ? rv.items.length : 0;
  const tile = (ico, label, note, cls, go) => d.appendChild(h("button", { class: "quick-tile" + cls, on: { click: () => { closePopup(); go(); } } },
    `${ico}<span class="qt-label">${label}</span>${note ? `<span class="qt-note">${note}</span>` : ""}`));
  tile(HEART, "Favourites", "", "", () => openSheet("favs"));
  tile(CLOCK, "History", "", "", () => openSheet("history"));
  tile(REVIEW_ICO, "Review", rn ? paNum(rn) : "", activeCtx() === "fav:" + REVIEW ? " current" : "", () => E.openFav(REVIEW));
  tile(LIB_ICO, "Library", "", "", () => openSheet("library"));
  return d;
}
/* §7.4a the Nitnem Banis as one row of chips that scrolls sideways */
function nitnemStrip() {
  const w = h("div", { class: "quick-nitnem" });
  w.appendChild(h("h3", { class: "pop-h" }, "ਨਿਤਨੇਮ · Nitnem"));
  const row = h("div", { class: "qn-row" });
  const act = activeCtx();
  BANIS.forEach(b => row.appendChild(h("button", { class: "qn-chip" + (act === "bani:" + b.id ? " active" : ""), title: b.en, on: { click: () => { closePopup(); E.openBani(b.id); } } }, esc(b.pa))));
  w.appendChild(row);
  return w;
}
function renderLibrary(b) {
  b.appendChild(h("button", { class: "menu-back", on: { click: () => { panel = "menu"; renderSheet(); } } }, "‹ Menu"));
  b.appendChild(libTabs());
  b.appendChild(h("h3", {}, "Go to Ang"));
  b.appendChild(gotoBlock(() => closeSheet(), false));
  b.appendChild(nitnemBlock(() => closeSheet()));
  b.appendChild(textsBlock(() => closeSheet()));
  b.appendChild(paathBlock(() => closeSheet()));
  // §2.4 the default source is named once, here
  const d = SOURCES[DEFAULT_SOURCE];
  b.appendChild(h("p", { class: "ang-hint lib-source", style: "margin-top:12px" }, `Text and audio from <a href="${esc(d.url)}" target="_blank" rel="noopener">${esc(d.name)}</a>, as in the Learn Shudh Gurbani app. Sehaj Paath by Bhagat Jaswant Singh Ji.`));
}

function viewedAng() {
  const k = E.viewedItemKey() || (getHead() && headKey(getHead()));
  const p = k && parseKey(k);
  return p && p.kind === "ang" ? p.id : null;
}
function curLabel() {
  const vk = E.viewedItemKey(); const vp = vk && parseKey(vk);
  if (!vp) return "";
  return vp.kind === "ang" ? "ਹੁਣ · ਅੰਗ " + paNum(vp.id) + " · Ang " + vp.id : vp.kind === "text" ? "ਹੁਣ · " + textTitle(vp.id).pa : vp.kind === "fav" ? "" : "ਹੁਣ · " + BANIS.find(x => x.id === vp.id).pa;
}
function gotoBlock(done, steps) {
  const wrap = h("div");
  const g = h("form", { class: "ang-row" });
  const inp = h("input", { type: "number", inputmode: "numeric", min: String(ANG_MIN), max: String(ANG_MAX), placeholder: "Ang number · 1 – 1430", "aria-label": "Ang number", autocomplete: "off" });
  g.appendChild(inp);
  g.appendChild(h("button", { class: "ang-go", type: "submit" }, "Read Ang"));
  g.addEventListener("submit", e => {
    e.preventDefault();
    const n = parseInt(latinNum(inp.value.trim()), 10);
    if (!(n >= ANG_MIN && n <= ANG_MAX)) { toast("Type an Ang number from 1 to 1430."); return; }
    done(); E.gotoItem(angKey(n));
  });
  wrap.appendChild(g);
  const a = viewedAng();
  if (steps && a) {
    const st = h("div", { class: "step-row" });
    st.appendChild(h("button", { class: "step-btn", disabled: a <= ANG_MIN, on: { click: () => { done(); E.gotoItem(angKey(a - 1)); } } }, "‹ −1"));
    st.appendChild(h("button", { class: "step-btn", disabled: a >= ANG_MAX, on: { click: () => { done(); E.gotoItem(angKey(a + 1)); } } }, "+1 ›"));
    wrap.appendChild(st);
  }
  return wrap;
}
function expander(title, note, open, onToggle, fill) {
  const sec = h("div", { class: "nitnem" });
  const head = h("button", { class: "nitnem-head" + (open ? " open" : ""), "aria-expanded": open ? "true" : "false" }, `<span class="nitnem-title">${esc(title)}</span><span class="nitnem-note">${esc(note)}</span><span class="nitnem-chev" aria-hidden="true">▾</span>`);
  const bodyEl = h("div", { class: "nitnem-body" }); bodyEl.hidden = !open;
  head.onclick = () => { const o = bodyEl.hidden; bodyEl.hidden = !o; head.classList.toggle("open", o); head.setAttribute("aria-expanded", o ? "true" : "false"); onToggle(o); if (o && !bodyEl.childNodes.length) fill(bodyEl); };
  if (open) fill(bodyEl);
  sec.appendChild(head); sec.appendChild(bodyEl);
  return sec;
}
/* §2.4 a text from a non-default source names it on its button */
function srcTag(key) { const n = sourceBadge(key); return n ? `<span class="src-tag">${esc(n)}</span>` : ""; }
function nitnemBlock(done) {
  return expander("ਨਿਤਨੇਮ", "Nitnem Banis · " + BANIS.length, settings.nitnemOpen, v => setSetting("nitnemOpen", v), el => {
    const g = h("div", { class: "bani-grid" });
    const act = activeCtx();
    BANIS.forEach(b => g.appendChild(h("button", { class: "bani-btn" + (act === "bani:" + b.id ? " active" : ""), on: { click: () => { done(); E.openBani(b.id); } } }, `<span class="pa">${esc(b.pa)}</span><span class="en">${esc(b.en)}</span>${srcTag(baniKey(b.id))}`)));
    el.appendChild(g);
  });
}

/* §2.5 More Banis and Granths. Banis of Sri Guru Granth Sahib Ji open at the
   Ang where they begin (Gursevak text and audio); Dasam Granth, Bhai Gurdas,
   Bhai Nand Lal and Ardas are Shabad OS text, read without audio, and say so */
function textBtn(pa, en, tag, active, onClick) {
  return h("button", { class: "bani-btn" + (active ? " active" : ""), on: { click: onClick } }, `<span class="pa">${esc(pa)}</span><span class="en">${esc(en)}</span>${tag ? `<span class="src-tag">${esc(tag)}</span>` : ""}`);
}
function textsBlock(done) {
  const n = SGGS_BANIS.length + WORKS.length;
  return expander("ਹੋਰ ਬਾਣੀਆਂ ਤੇ ਗ੍ਰੰਥ", "More Banis and Granths · " + n, settings.textsOpen, v => setSetting("textsOpen", v), el => {
    const act = activeCtx(), so = sourceName("shabados");
    el.appendChild(h("h4", { class: "lib-sub" }, "Banis in Sri Guru Granth Sahib Ji"));
    const g1 = h("div", { class: "bani-grid" });
    SGGS_BANIS.forEach(b => g1.appendChild(textBtn(b.pa, b.en + " · Ang " + b.ang, "", false, () => { done(); E.openTarget(angKey(b.ang), b.idx || 0); })));
    el.appendChild(g1);
    const dg = workById("dg");
    if (dg) {
      el.appendChild(h("h4", { class: "lib-sub" }, esc(dg.pa) + " · " + esc(dg.en)));
      const f = h("form", { class: "ang-row" });
      const inp = h("input", { type: "number", inputmode: "numeric", min: "1", max: String(dg.n), placeholder: "Page · 1 – " + dg.n, "aria-label": "Dasam Granth page", autocomplete: "off" });
      f.appendChild(inp); f.appendChild(h("button", { class: "ang-go", type: "submit" }, "Read page"));
      f.addEventListener("submit", e => {
        e.preventDefault();
        const p = parseInt(latinNum(inp.value.trim()), 10);
        if (!(p >= 1 && p <= dg.n)) { toast("Type a page number from 1 to " + dg.n + "."); return; }
        done(); E.openText("dg", p, 0);
      });
      el.appendChild(f);
      const g2 = h("div", { class: "bani-grid", style: "margin-top:9px" });
      g2.appendChild(textBtn(dg.pa, act === "text:dg" ? "Where you left off" : "From where you left off", so, act === "text:dg", () => { done(); E.openText("dg"); }));
      dg.banis.forEach(b => g2.appendChild(textBtn(b.pa, b.en + " · page " + b.unit, so, false, () => { done(); E.openText("dg", b.unit, b.idx); })));
      dg.toc.forEach(([name, p, i]) => g2.appendChild(textBtn(name, "Page " + p, so, false, () => { done(); E.openText("dg", p, i); })));
      el.appendChild(g2);
      el.appendChild(h("p", { class: "ang-hint" }, "Where Dasam Granth has Jaap Sahib, Tav Prasad Savaiye or Chaupai Sahib, the page opens those Banis above, with audio."));
    }
    el.appendChild(h("h4", { class: "lib-sub" }, "Bhai Gurdas · Bhai Nand Lal · Ardas"));
    const g3 = h("div", { class: "bani-grid" });
    WORKS.filter(w => w.id !== "dg").forEach(w => g3.appendChild(textBtn(w.pa, w.en, so, act === "text:" + w.id, () => { done(); E.openText(w.id); })));
    el.appendChild(g3);
    el.appendChild(h("p", { class: "ang-hint" }, "Text from " + so + ". There's no recording of these yet, so they're read without audio."));
  });
}

/* ---------- Sehaj Paath list (Library, switcher, Paath popup) ---------- */
let editing = null;     // paath id being renamed

function paathLabel(id, current) {
  const hd = getHead("paath:" + id);
  if (!hd || hd.mode !== "ang") return { meta: "Not started", pv: null };
  const pct = Math.max(0, Math.min(100, Math.round(((hd.item - 1) / ANG_MAX) * 100)));
  const pv = hd.pv || (() => { const it = peekItem(angKey(hd.item)); return it && it.lines[hd.idx] ? it.lines[hd.idx].text.split(/\s+/).slice(0, 5).join(" ").replace(/[;.,]/g, "") + " …" : null; })();
  return { meta: (current ? "" : "Resume at ") + "ਅੰਗ " + paNum(hd.item) + " · " + pct + "% complete", pv };
}
const PENCIL = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 20h9"/><path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4z"/></svg>';
function paathRows(container, { assign = false, line = null, done }) {
  const act = activeCtx();
  const inFree = !act.startsWith("paath:");
  if (!assign) {
    const d = h("button", { class: "paath-row paath-free" + (inFree ? " current" : "") }, `<span class="paath-text"><span class="paath-name">Default</span><span class="paath-sub">Just reading · not a Paath</span></span>`);
    d.onclick = () => { done(); if (!inFree) E.enterCtx(lastFreeCtx()); };
    container.appendChild(d);
  }
  const list = h("div");
  getPaaths().list.forEach(p => {
    const isCur = act === "paath:" + p.id;
    const lab = paathLabel(p.id, isCur);
    const r = h("div", { class: "paath-row" + (isCur ? " current" : ""), role: "button", tabindex: "0" });
    r.appendChild(h("span", { class: "paath-dot" }));
    const bd = h("span", { class: "paath-text" });
    if (editing === p.id) {
      const inp = h("input", { class: "paath-input", type: "text", value: p.name, maxlength: "60", "aria-label": "Paath name" });
      const commit = () => { const err = renamePaath(p.id, inp.value); if (err) { toast(err); inp.focus(); return; } editing = null; rerender(); };
      inp.addEventListener("keydown", e => { if (e.key === "Enter") { e.preventDefault(); commit(); } if (e.key === "Escape") { e.stopPropagation(); editing = null; rerender(); } });
      inp.addEventListener("blur", () => { if (editing === p.id) commit(); });
      inp.addEventListener("click", e => e.stopPropagation());
      bd.appendChild(inp);
      setTimeout(() => { inp.focus(); inp.select(); }, 30);
    } else {
      bd.innerHTML = `<span class="paath-name">${esc(p.name)}</span><span class="paath-sub">${esc(lab.meta)}</span>${lab.pv ? `<span class="paath-pv">${esc(lab.pv)}</span>` : ""}`;
    }
    r.appendChild(bd);
    if (!assign && editing !== p.id) r.appendChild(h("button", { class: "paath-edit", "aria-label": "Rename", on: { click: e => { e.stopPropagation(); editing = p.id; rerender(); } } }, PENCIL));
    const pick = async () => {
      if (editing === p.id) return;
      if (assign) {
        const r = await E.assignTo(p.id, line);
        done();
        if (!r) { toast("Choose an Ang pankti first — a Paath only follows Angs."); return; }
        const there = () => activeCtx() === "paath:" + p.id ? E.recenter() : E.enterCtx("paath:" + p.id);
        showFloat(`${p.name} set to ਅੰਗ ${paNum(line.key.slice(2))}`, [["Go there", there], ["Undo", () => E.unassign(p.id, r.prev)]], 7000);
        return;
      }
      done();
      if (!isCur) E.enterCtx("paath:" + p.id); else E.recenter();
    };
    r.addEventListener("click", pick);
    r.addEventListener("keydown", e => { if (e.key === "Enter" && e.target === r) pick(); });
    list.appendChild(r);
  });
  container.appendChild(list);
  if (!assign) container.appendChild(h("button", { class: "paath-add", on: { click: () => { const p = addPaath(); editing = p.id; rerender(); } } }, "+ New Sehaj Paath"));
}
function rerender() { if (panel === "library" || panel === "favs") renderSheet(); if (popupKind) renderPopup(); }
function paathBlock(done) {
  const act = activeCtx();
  const cur = act.startsWith("paath:") ? (paathById(act.slice(6)) || {}).name : "Sehaj Paath";
  return expander("ਸਹਜ ਪਾਠ", cur, settings.paathsOpen, v => setSetting("paathsOpen", v), el => paathRows(el, { done }));
}

/* ---------- favourites folders (§12): Library list and the save list ---------- */
let editingFav = null;
function folderLabel(f) {
  const n = f.items.length;
  const last = f.items.reduce((a, e) => (!a || e.ts > a.ts ? e : a), null);
  return { meta: n ? paNum(n) + " saved" : "Empty — save from the bookmark on the island", pv: last ? last.pv : null };
}
const TRASH = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 7h16M9 7V4.5h6V7M6.5 7l1 13h9l1-13"/></svg>';
function folderRow(f, { save = false, onPick }) {
  const isCur = !save && activeCtx() === "fav:" + f.id;
  const lab = folderLabel(f);
  const r = h("div", { class: "paath-row fav-row" + (isCur ? " current" : ""), role: "button", tabindex: "0" });
  r.appendChild(h("span", { class: "paath-dot" }));
  const bd = h("span", { class: "paath-text" });
  if (editingFav === f.id) {
    const inp = h("input", { class: "paath-input", type: "text", value: f.name, maxlength: "60", "aria-label": "Folder name" });
    const commit = () => { const err = renameFolder(f.id, inp.value); if (err) { toast(err); inp.focus(); return; } editingFav = null; rerender(); };
    inp.addEventListener("keydown", e => { if (e.key === "Enter") { e.preventDefault(); commit(); } if (e.key === "Escape") { e.stopPropagation(); editingFav = null; rerender(); } });
    inp.addEventListener("blur", () => setTimeout(() => { if (editingFav === f.id) commit(); }, 150));
    inp.addEventListener("click", e => e.stopPropagation());
    bd.appendChild(inp);
    setTimeout(() => { inp.focus(); inp.select(); }, 30);
  } else {
    bd.innerHTML = `<span class="paath-name">${esc(f.name)}</span><span class="paath-sub">${esc(lab.meta)}</span>${lab.pv ? `<span class="paath-pv">${esc(lab.pv)}</span>` : ""}`;
  }
  r.appendChild(bd);
  if (!save && editingFav === f.id) r.appendChild(h("button", { class: "paath-edit fav-trash", "aria-label": "Delete folder", on: { mousedown: e => e.preventDefault(), click: e => {
    e.stopPropagation(); editingFav = null;
    const wasActive = activeCtx() === "fav:" + f.id;
    const u = removeFolder(f.id); rerender();
    if (wasActive) E.enterCtx(activeCtx());
    showFloat("Deleted " + f.name, [["Undo", () => restoreFolder(u)]], 7000);
  } } }, TRASH));
  else if (!save) r.appendChild(h("button", { class: "paath-edit", "aria-label": "Rename", on: { click: e => { e.stopPropagation(); editingFav = f.id; rerender(); } } }, PENCIL));
  const pick = () => { if (editingFav === f.id) return; onPick(f); };
  r.addEventListener("click", pick);
  r.addEventListener("keydown", e => { if (e.key === "Enter" && e.target === r) pick(); });
  return r;
}
function renderFavs(b) {
  b.appendChild(h("button", { class: "menu-back", on: { click: () => { editingFav = null; panel = "library"; renderSheet(); } } }, "‹ Library"));
  b.appendChild(h("p", { class: "ang-hint", style: "margin:2px 0 12px" }, "Each folder reads and plays as one track, and keeps its own place."));
  const list = h("div");
  getFavs().folders.filter(f => !isReview(f.id)).forEach(f => list.appendChild(folderRow(f, { onPick: ff => { closeSheet(); E.openFav(ff.id); } })));
  b.appendChild(list);
  b.appendChild(h("button", { class: "paath-add", on: { click: () => { const f = addFolder(); editingFav = f.id; rerender(); } } }, "+ New folder"));
}

/* ---------- popup ---------- */
let popupKind = null, popupLine = null, popupPankti = null, saveTo = null, favsAll = false;
let peekId = null, peekEid = null;
/* §12.10 the folder peek: a saved pankti's notice opens its folder here */
export function openFolderPeek(id, eid) {
  if (!favById(id)) return;
  peekId = id; peekEid = eid || null;
  openPopup("folder");
  const just = $("popupCard").querySelector(".peek-row.just");
  if (just) just.scrollIntoView({ block: "nearest" });
}
export function openPopup(kind) {
  hideCluster();
  if (panel) closeSheet();
  popupKind = kind;
  if (kind === "assign") { popupLine = E.captureAssignLine(); popupPankti = E.capturePankti(); saveTo = null; favsAll = false; }
  editing = null; editingFav = null;
  openSurface("popup", closePopup);                    // §7.13 Back closes it
  body.classList.add("popup-open");
  renderPopup();
  paintIsland();
}
export function closePopup() {
  if (!popupKind) return;
  popupKind = null; editing = null; editingFav = null; saveTo = null; peekId = peekEid = null;
  closeSurface("popup");
  body.classList.remove("popup-open");
  paintIsland();
}
const X_ICO = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"><path d="M5 5l14 14M19 5L5 19"/></svg>';
function renderPopup() {
  const c = $("popupCard"); c.innerHTML = "";
  const head = h("div", { class: "ang-pop-head" });
  const title = h("h2");
  head.appendChild(title);
  head.appendChild(h("button", { class: "sheet-close", "aria-label": "Close", on: { click: closePopup } }, X_ICO));
  c.appendChild(head);
  $("popup").classList.toggle("paath-pop", popupKind !== "goto" && popupKind !== "folder");
  $("popup").classList.toggle("peek-pop", popupKind === "folder");
  if (popupKind === "folder") { renderPeek(c, head, title); return; }
  if (popupKind === "goto") {
    title.textContent = "Go to Ang";
    c.appendChild(h("p", { class: "ang-pop-cur" }, esc(curLabel())));
    c.appendChild(gotoBlock(closePopup, true));
    c.appendChild(nitnemBlock(closePopup));
    c.appendChild(paathBlock(closePopup));
  } else if (popupKind === "paath") {
    title.textContent = "Sehaj Paath";
    c.appendChild(quickDock());
    paathRows(c, { done: closePopup });
    c.appendChild(nitnemStrip());
  } else if (popupKind === "assign" && saveTo) {
    renderSaveScope(c, title);
  } else if (popupKind === "assign") {
    title.textContent = "Save this pankti";
    c.appendChild(panktiCard(popupPankti));
    c.appendChild(h("h3", { class: "pop-h" }, "ਸਹਜ ਪਾਠ · resume here"));
    if (popupLine) paathRows(c, { assign: true, line: popupLine, done: closePopup });
    else c.appendChild(h("p", { class: "ang-pop-cur" }, "A Sehaj Paath follows Angs — this pankti is from a Bani."));
    favSaveList(c);
  }
}
/* §12.10 the folder peek: the folder as a list, newest first, the pankti just
   saved marked; a row opens the folder at it, Open opens the whole folder */
function renderPeek(c, head, title) {
  const f = favById(peekId); if (!f) { closePopup(); return; }
  const rv = isReview(f.id);
  title.textContent = f.name;
  const open = h("button", { class: "peek-open", "aria-label": "Open " + f.name + " in the reader", on: { click: () => { closePopup(); E.openFav(f.id); } } }, '<svg aria-hidden="true"><use href="#i-expand"/></svg>Open');
  head.insertBefore(h("span", { class: "peek-acts" }), head.lastChild).append(open, head.lastChild);
  const n = f.items.length;
  c.appendChild(h("p", { class: "ang-pop-cur" }, n ? `${paNum(n)} ${rv ? "to review" : "saved"} · newest first` : "Empty"));
  const list = h("div", { class: "peek-list" });
  [...f.items].reverse().forEach(e => {
    const p0 = e.parts[0]; if (!p0) return;
    const cnt = e.parts.reduce((a, p) => a + p.to - p.from + 1, 0);
    const where = itemPlace(p0.key) + (cnt === 1 ? " · ਪੰਕਤੀ " + paNum(p0.from + 1) : " · " + paNum(cnt) + " ਪੰਕਤੀਆਂ");
    const just = e.id === peekEid;
    const row = h("button", { class: "search-hit peek-row" + (just ? " just" : ""), on: { click: () => { closePopup(); E.openFavAt(f.id, e.id); } } },
      `<span class="sh-text"></span><span class="sh-meta">${just ? `<b class="peek-tag">${rv ? "Just added" : "Just saved"}</b>` : ""}${esc(where)}</span>`);
    const txt = row.firstChild;
    const fill = it => {
      const l = it && (it.lines.slice(p0.from, p0.to + 1).find(x => !x.hdr) || it.lines[p0.from]);
      if (!l) { txt.textContent = e.pv; return; }
      const toks = cleanText(l.text).split(" ");
      // the marked words, each matched by spelling nearest its own place in the line
      const marks = new Set();
      if (cnt === 1) entryWords(e).forEach(w => {
        const tw = l.words[w] ? l.words[w].word.replace(/[;,.]$/, "") : null; if (!tw) return;
        let mi = -1; toks.forEach((tk, k) => { if (tk === tw && !marks.has(k) && (mi < 0 || Math.abs(k - w) < Math.abs(mi - w))) mi = k; });
        if (mi >= 0) marks.add(mi);
      });
      txt.innerHTML = toks.map((tk, k) => marks.has(k) ? `<mark class="mw">${esc(tk)}</mark>` : esc(tk)).join(" ");
    };
    const it = peekItem(p0.key);
    if (it) fill(it); else { txt.textContent = e.pv; getItem(p0.key).then(fill).catch(() => {}); }
    list.appendChild(row);
  });
  c.appendChild(list);
}
/* the pankti being saved, as the reader knows it */
function panktiCard(line) {
  const it = line && peekItem(line.key), l = it && it.lines[line.idx];
  return h("p", { class: "ang-pop-cur save-pv" }, l ? `<span class="save-place">${esc(itemPlace(line.key))}</span> ${esc(cleanText(l.text))}` : "Scroll to a pankti first.");
}
/* §12 favourites in the save popup: most used first; three, then all (scrolls) */
function favSaveList(c) {
  if (!popupPankti) return;
  const fs = getFavs().folders.filter(f => !isReview(f.id)).sort((a, b) => (b.used || 0) - (a.used || 0));
  c.appendChild(h("h3", { class: "pop-h" }, "ਮਨਪਸੰਦ · save to a folder"));
  const box = h("div", { class: "fav-save-list" + (favsAll ? " all" : "") });
  (favsAll ? fs : fs.slice(0, 3)).forEach(f => box.appendChild(folderRow(f, { save: true, onPick: ff => { saveTo = ff.id; renderPopup(); } })));
  c.appendChild(box);
  if (fs.length > 3) c.appendChild(h("button", { class: "fav-more", "aria-expanded": favsAll ? "true" : "false", on: { click: () => { favsAll = !favsAll; renderPopup(); } } }, favsAll ? "Show fewer ▴" : `Show all ${paNum(fs.length)} folders ▾`));
  c.appendChild(h("button", { class: "paath-add", on: { click: () => { const f = addFolder(); saveTo = f.id; renderPopup(); } } }, "+ New folder"));
}
/* step two: how much to save */
function renderSaveScope(c, title) {
  const f = favById(saveTo); if (!f) { saveTo = null; renderPopup(); return; }
  title.textContent = "Save to " + f.name;
  c.appendChild(h("button", { class: "menu-back", on: { click: () => { saveTo = null; renderPopup(); } } }, "‹ Back"));
  c.appendChild(panktiCard(popupPankti));
  const go = async (scope, n) => {
    if (popupPankti && popupPankti.key.startsWith("t:")) { closePopup(); toast("Saving needs a recording, and this text has none yet."); return; }
    const r = await E.saveFav(f.id, popupPankti, scope, n).catch(() => null);
    closePopup();
    if (!r) { toast("Couldn't save that — check your connection and try again."); return; }
    showFloat(`Saved to ${f.name} · ${paNum(r.count)} ${r.count === 1 ? "ਪੰਕਤੀ" : "ਪੰਕਤੀਆਂ"}`, [["Open", () => openFolderPeek(f.id, r.e.id)], ["Undo", () => removeFav(f.id, r.e.id)]], 7000);
  };
  const opt = (label, sub, onClick, cls = "") => h("button", { class: "scope-row " + cls, on: { click: onClick } }, `<span class="paath-text"><span class="paath-name">${esc(label)}</span>${sub ? `<span class="paath-sub">${esc(sub)}</span>` : ""}</span>`);
  c.appendChild(opt("This pankti", "Just this one line", () => go("one")));
  c.appendChild(opt("2 panktis", "This and the next", () => go("n", 2)));
  // a chosen number
  const nRow = h("div", { class: "scope-row scope-n" });
  let n = 4;
  const val = h("span", { class: "scope-val", "aria-live": "polite" }, paNum(n));
  const step = d => { n = Math.max(2, Math.min(60, n + d)); val.textContent = paNum(n); };
  nRow.appendChild(h("span", { class: "paath-text" }, `<span class="paath-name">How many</span><span class="paath-sub">From this one on</span>`));
  nRow.appendChild(h("button", { class: "scope-step", "aria-label": "Fewer", on: { click: () => step(-1) } }, "−"));
  nRow.appendChild(val);
  nRow.appendChild(h("button", { class: "scope-step", "aria-label": "More", on: { click: () => step(1) } }, "+"));
  nRow.appendChild(h("button", { class: "ang-go scope-save", on: { click: () => go("n", n) } }, "Save"));
  c.appendChild(nRow);
  const whole = opt("Whole shabad", "From its title to the next title", () => go("shabad"), "scope-whole");
  c.appendChild(whole);
  E.favRange(popupPankti, "shabad").then(parts => {      // how long the shabad is, once known
    const cnt = parts.reduce((a, p) => a + p.to - p.from + 1, 0);
    const sub = whole.querySelector(".paath-sub"); if (sub && cnt) sub.textContent = `From its title to the next title · ${paNum(cnt)} ਪੰਕਤੀਆਂ`;
  }).catch(() => {});
}
$("angPill").onclick = () => openPopup("goto");
$("paathBtn").onclick = () => openPopup("paath");
$("assignBtn").onclick = () => openPopup("assign");
$("popup").addEventListener("click", e => { if (e.target === $("popup")) closePopup(); });
