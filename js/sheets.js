/* Surfaces (§7.3–7.6): Menu / Library / Search sheet, Go-to-Ang + Paath popups. */

import { $, bus, esc, paNum, latinNum, rlog } from "./util.js?v=t16";
import { BANIS, ANG_MAX, ANG_MIN, SPEEDS_ADV, BUILD } from "./config.js?v=t16";
import { angKey, baniKey, parseKey, peekItem, getItem } from "./data.js?v=t16";
import { player, usesMse } from "./audio.js?v=t16";
import {
  settings, setSetting, getPaaths, addPaath, renamePaath, activeCtx, getHead, headKey, lastFreeCtx, paathById,
} from "./store.js?v=t16";
import * as E from "./engine.js?v=t16";
import { toast, stepFont, setLayoutChoice, sizeClass, currentLayout, paintIsland, hideCluster } from "./ui.js?v=t16";
import { openSearchPanel, closeSearchPanel } from "./search.js?v=t16";

const body = document.body;

/* ---------- sheet ---------- */
let panel = null;
let lastFocus = null;
export function openSheet(p) {
  hideCluster();
  if (body.classList.contains("popup-open")) closePopup();
  lastFocus = document.activeElement;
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
  body.classList.remove("sheet-open");
  paintIsland();
  try { lastFocus && lastFocus.focus({ preventScroll: true }); } catch {}
}
function renderSheet() {
  const b = $("sheetBody");
  $("sheetBack").hidden = true;
  $("sheetTitle").textContent = panel === "library" ? "Library" : panel === "search" ? "Search" : "Menu";
  b.innerHTML = "";
  if (panel === "menu") renderMenu(b);
  else if (panel === "library") renderLibrary(b);
  else if (panel === "search") openSearchPanel(b);
  b.scrollTop = 0;
}
$("sheetClose").onclick = closeSheet;
$("sheetBack").onclick = () => { panel = "menu"; renderSheet(); };
$("scrim").onclick = () => { closeSheet(); closePopup(); };
$("menuBtn").onclick = () => panel === "menu" ? closeSheet() : openSheet("menu");
$("libraryBtn").onclick = () => panel === "library" ? closeSheet() : openSheet("library");
$("searchBtn").onclick = () => panel === "search" ? closeSheet() : openSheet("search");
$("cSearch").onclick = () => openSheet("search");
window.addEventListener("keydown", e => { if (e.key === "Escape") { if (body.classList.contains("popup-open")) closePopup(); else closeSheet(); } });
bus.on("ctx", () => { if (panel === "library" || panel === "menu") renderSheet(); });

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
function renderMenu(b) {
  b.appendChild(h("h3", {}, "Display"));
  const fs = h("span", { style: "display:flex;gap:4px" });
  fs.appendChild(h("button", { class: "fbtn small", "aria-label": "Smaller text", on: { click: () => stepFont(-1) } }, "A−"));
  fs.appendChild(h("button", { class: "fbtn large", "aria-label": "Larger text", on: { click: () => stepFont(1) } }, "A+"));
  b.appendChild(row("Text size", fs));
  b.appendChild(row("Layout", seg([["lines", "Lines"], ["para", "Paragraphs"], ["print", "Print"]], currentLayout(), setLayoutChoice, "Layout"),
    currentLayout() === "lines" ? "One pankti per line." : currentLayout() === "para" ? "Panktis flow into paragraphs." : "Flows like print."));
  if (currentLayout() === "para") b.appendChild(row("Paragraph headers", seg([["inline", "Inline"], ["own", "Own line"]], settings.paraHead, v => setSetting("paraHead", v), "Paragraph headers")));
  b.appendChild(row("Appearance", seg([["day", "Day"], ["auto", "Auto"], ["night", "Night"]], settings.appearance, v => setSetting("appearance", v), "Appearance")));
  if (settings.appearance === "night") b.appendChild(row("Dim outside focus", seg([["full", "Full"], ["partial", "Partial"], ["none", "None"]], settings.falloff, v => setSetting("falloff", v), "Dim outside focus")));

  b.appendChild(h("h3", {}, "Reading"));
  b.appendChild(row("Follow-along highlight", seg([["off", "Off"], ["sentence", "Sentence"], ["word", "Word"]], settings.hlMode, v => setSetting("hlMode", v), "Follow-along highlight")));
  b.appendChild(row("Auto-scroll", seg([[false, "Off"], [true, "On"]], settings.autoScroll, v => setSetting("autoScroll", v), "Auto-scroll"), "Follow the audio."));
  b.appendChild(row("Advanced mode", seg([[false, "Off"], [true, "On"]], settings.advanced, v => setSetting("advanced", v), "Advanced mode"), "Speeds up to 4×."));

  b.appendChild(h("h3", {}, "Account"));
  const acct = h("div", { id: "acctBox" });
  b.appendChild(acct);
  bus.emit("account:render", acct);

  b.appendChild(navrow(LIB_ICO, "Library", "Sri Guru Granth Sahib Ji · Nitnem Banis", () => { panel = "library"; renderSheet(); }));

  // §11.1 which build is running, and the audio path this device uses (§4.1, §4.4)
  b.appendChild(row("Version", h("span", { class: "menu-version" }, esc(BUILD)), "Audio: " + (usesMse() ? "Media Source (mp3)" : "decoded PCM")));
}

/* ---------- Library ---------- */
function renderLibrary(b) {
  b.appendChild(h("button", { class: "menu-back", on: { click: () => { panel = "menu"; renderSheet(); } } }, "‹ Menu"));
  b.appendChild(h("h3", {}, "Go to Ang"));
  b.appendChild(gotoBlock(() => closeSheet(), false));
  b.appendChild(nitnemBlock(() => closeSheet()));
  b.appendChild(paathBlock(() => closeSheet()));
  b.appendChild(h("p", { class: "ang-hint", style: "margin-top:12px" }, "Sehaj Paath audio by Bhagat Jaswant Singh Ji."));
}

function viewedAng() {
  const k = E.viewedItemKey() || (getHead() && headKey(getHead()));
  const p = k && parseKey(k);
  return p && p.kind === "ang" ? p.id : null;
}
function curLabel() {
  const vk = E.viewedItemKey(); const vp = vk && parseKey(vk);
  if (!vp) return "";
  return vp.kind === "ang" ? "ਹੁਣ · ਅੰਗ " + paNum(vp.id) + " · Ang " + vp.id : "ਹੁਣ · " + BANIS.find(x => x.id === vp.id).pa;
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
function nitnemBlock(done) {
  return expander("ਨਿਤਨੇਮ", "Nitnem Banis · " + BANIS.length, settings.nitnemOpen, v => setSetting("nitnemOpen", v), el => {
    const g = h("div", { class: "bani-grid" });
    const act = activeCtx();
    BANIS.forEach(b => g.appendChild(h("button", { class: "bani-btn" + (act === "bani:" + b.id ? " active" : ""), on: { click: () => { done(); E.openBani(b.id); } } }, `<span class="pa">${esc(b.pa)}</span><span class="en">${esc(b.en)}</span>`)));
    el.appendChild(g);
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
        const ok = await E.assignTo(p.id, line);
        done();
        toast(ok ? "Set as " + p.name + "’s place." : "Choose an Ang pankti first — a Paath only follows Angs.");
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
function rerender() { if (panel === "library") renderSheet(); if (popupKind) renderPopup(); }
function paathBlock(done) {
  const act = activeCtx();
  const cur = act.startsWith("paath:") ? (paathById(act.slice(6)) || {}).name : "Sehaj Paath";
  return expander("ਸਹਜ ਪਾਠ", cur, settings.paathsOpen, v => setSetting("paathsOpen", v), el => paathRows(el, { done }));
}

/* ---------- popup ---------- */
let popupKind = null, popupLine = null;
export function openPopup(kind) {
  hideCluster();
  if (panel) closeSheet();
  popupKind = kind;
  if (kind === "assign") popupLine = E.captureAssignLine();
  editing = null;
  body.classList.add("popup-open");
  renderPopup();
  paintIsland();
}
export function closePopup() {
  if (!popupKind) return;
  popupKind = null; editing = null;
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
  $("popup").classList.toggle("paath-pop", popupKind !== "goto");
  if (popupKind === "goto") {
    title.textContent = "Go to Ang";
    c.appendChild(h("p", { class: "ang-pop-cur" }, esc(curLabel())));
    c.appendChild(gotoBlock(closePopup, true));
    c.appendChild(nitnemBlock(closePopup));
    c.appendChild(paathBlock(closePopup));
  } else if (popupKind === "paath") {
    title.textContent = "Sehaj Paath";
    c.appendChild(h("p", { class: "ang-pop-cur" }, "Switch Paath, or go back to Default reading."));
    paathRows(c, { done: closePopup });
  } else if (popupKind === "assign") {
    title.textContent = "Set a Sehaj Paath here";
    const lt = popupLine ? "ਅੰਗ " + paNum(parseKey(popupLine.key).id) : null;
    c.appendChild(h("p", { class: "ang-pop-cur" }, lt ? `This pankti (${esc(lt)}) becomes the Paath’s resume point.\nYou stay where you are.` : "Scroll to an Ang pankti first — a Paath only follows Angs."));
    if (popupLine) paathRows(c, { assign: true, line: popupLine, done: closePopup });
  }
}
$("angPill").onclick = () => openPopup("goto");
$("paathBtn").onclick = () => openPopup("paath");
$("assignBtn").onclick = () => openPopup("assign");
$("popup").addEventListener("click", e => { if (e.target === $("popup")) closePopup(); });
