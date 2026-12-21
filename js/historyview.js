/* §14.6 the History screen, in the Library sheet: the week at a glance, then
   every session by day, newest first. A card says what was read, for how
   long and how; tapped, it opens to where it started and stopped, with the
   way back there and Remove. */

import { esc, paNum, cleanText } from "./util.js?v=t48.5";
import { BANIS, ANG_MAX, baniById } from "./config.js?v=t48.5";
import { peekItem, getItem, itemPlace } from "./data.js?v=t48.5";
import { paathById, favById, isReview } from "./store.js?v=t48.5";
import { workById } from "./texts.js?v=t48.5";
import * as E from "./engine.js?v=t48.5";
import { showFloat } from "./ui.js?v=t48.5";
import { sessions, summary, angSpans, kindOf, removeSession, restoreSession, clearHistory, restoreHistory } from "./history.js?v=t48.5";

let openId = null;          // the card that is open, kept across re-renders

function h(tag, attrs = {}, html = "") {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) { if (k === "on") Object.entries(v).forEach(([e, f]) => el.addEventListener(e, f)); else if (v !== false && v != null) el.setAttribute(k, v === true ? "" : v); }
  if (html) el.innerHTML = html;
  return el;
}
const svg = (d, extra = "") => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"${extra}>${d}</svg>`;
const ICO = {
  paath: svg('<path d="M4 19.5A2.5 2.5 0 0 1 6.5 17H20V4H6.5A2.5 2.5 0 0 0 4 6.5v13z"/><path d="M4 19.5A2.5 2.5 0 0 0 6.5 22H20v-5"/><path d="M9 8h7"/>'),
  free: svg('<path d="M2.5 5.5c3-1.2 6.2-1 9.5 1 3.3-2 6.5-2.2 9.5-1v13c-3-1.2-6.2-1-9.5 1-3.3-2-6.5-2.2-9.5-1z"/><path d="M12 6.5v13"/>'),
  nitnem: svg('<path d="M3 18h18"/><path d="M6.5 18a5.5 5.5 0 0 1 11 0"/><path d="M12 5v3M5.2 8.2l1.6 1.6M18.8 8.2l-1.6 1.6M2.5 13.5h2M19.5 13.5h2"/>'),
  fav: svg('<path d="M12 20.5s-7.5-4.6-9.2-9.4C1.6 7.7 3.9 4.5 7.3 4.5c2 0 3.6 1.1 4.7 2.8 1.1-1.7 2.7-2.8 4.7-2.8 3.4 0 5.7 3.2 4.5 6.6-1.7 4.8-9.2 9.4-9.2 9.4z"/>'),
  review: svg('<path d="M4 12a8 8 0 1 0 2.4-5.7"/><path d="M4 4v4.5h4.5"/>'),
  audio: svg('<path d="M4 9.5h3.5L12 5.5v13l-4.5-4H4z"/><path d="M15.5 9a4 4 0 0 1 0 6M18 6.5a7.5 7.5 0 0 1 0 11"/>'),
  follow: svg('<rect x="9" y="3" width="6" height="11" rx="3"/><path d="M5.5 11a6.5 6.5 0 0 0 13 0M12 17.5V21"/>'),
  hand: svg('<path d="M2 12s3.6-6.5 10-6.5S22 12 22 12s-3.6 6.5-10 6.5S2 12 2 12z"/><circle cx="12" cy="12" r="2.8"/>'),
  check: svg('<path d="M5 12.5l4.2 4.2L19 7"/>', ' stroke-width="2.4"'),
};
const HOW = { audio: "Listened", follow: "Follow me", hand: "Read" };

/* ---------- words for times ---------- */
export function fmtDur(ms) {
  const m = Math.round(ms / 60e3);
  if (ms < 60e3) return Math.max(1, Math.round(ms / 1000)) + " s";
  if (m < 60) return m + " min";
  return Math.floor(m / 60) + " h" + (m % 60 ? " " + String(m % 60).padStart(2, "0") + " min" : "");
}
function durHTML(ms) {
  const m = Math.round(ms / 60e3);
  if (ms < 60e3) return `${Math.max(1, Math.round(ms / 1000))}<small> s</small>`;
  if (m < 60) return `${m}<small> min</small>`;
  return `${Math.floor(m / 60)}<small> h </small>${String(m % 60).padStart(2, "0")}<small> min</small>`;
}
const clock = t => new Date(t).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" });
const dayStart = t => { const d = new Date(t); d.setHours(0, 0, 0, 0); return d.getTime(); };
function dayLabel(t) {
  const d0 = dayStart(Date.now()), d = dayStart(t);
  if (d === d0) return "Today";
  if (d0 - d < 36 * 3600e3 && d < d0) return "Yesterday";
  const opt = { weekday: "long", day: "numeric", month: "short" };
  if (new Date(t).getFullYear() !== new Date().getFullYear()) opt.year = "numeric";
  return new Date(t).toLocaleDateString([], opt);
}

/* ---------- names ---------- */
function titleOf(s) {
  const k = kindOf(s.g);
  if (k === "nitnem") return { name: "ਨਿਤਨੇਮ", kind: "Nitnem", ico: ICO.nitnem };
  if (k === "free") return { name: "Default reading", kind: "Just reading", ico: ICO.free, latin: true };
  if (k === "text") { const w = workById(s.g.slice(5)); return { name: w ? w.pa : "", kind: w ? w.en : "", ico: ICO.free }; }
  if (k === "paath") { const p = paathById(s.g.slice(6)); return { name: p ? p.name : s.name || "ਸਹਜ ਪਾਠ", kind: "Sehaj Paath", ico: ICO.paath }; }
  const id = s.g.slice(4), f = favById(id);
  if (isReview(id)) return { name: "Review", kind: "Panktis to review", ico: ICO.review, latin: true };
  return { name: f ? f.name : s.name || "ਮਨਪਸੰਦ", kind: "Favourites", ico: ICO.fav };
}
function spansText(angs) {
  return angSpans(angs).map(([a, b]) => a === b ? paNum(a) : paNum(a) + "–" + paNum(b)).join(", ");
}
function placeOf(p) {
  if (!p) return "";
  if (p.key.startsWith("f:")) return "ਪੰਕਤੀ " + paNum(p.idx + 1);
  return itemPlace(p.key) + " · ਪੰਕਤੀ " + paNum(p.idx + 1);
}

/* ---------- the week ---------- */
function weekBlock(all) {
  const d0 = dayStart(Date.now()), days = [];
  for (let i = 6; i >= 0; i--) days.push({ t: d0 - i * 86400e3, ms: 0 });
  const from = days[0].t, wk = all.filter(s => s.start >= from);
  wk.forEach(s => { const d = days.find(x => x.t === dayStart(s.start)); if (d) d.ms += s.act; });
  const total = wk.reduce((a, s) => a + s.act, 0);
  const angs = new Set(), banis = { n: 0 };
  wk.forEach(s => { const sm = summary(s); sm.angs.forEach(a => angs.add(a)); banis.n += sm.banis.filter(b => b.done).length; });
  const max = Math.max(...days.map(d => d.ms), 1);
  const box = h("section", { class: "hist-week", "aria-label": "The last seven days" });
  box.appendChild(h("div", { class: "hist-week-top" }, `<span class="hist-k">Last 7 days</span><span class="hist-total">${total ? durHTML(total) : "—"}</span>`));
  const bars = h("div", { class: "hist-bars" });
  days.forEach((d, i) => {
    const pct = d.ms ? Math.max(6, Math.round(d.ms / max * 100)) : 0;
    const wd = new Date(d.t).toLocaleDateString([], { weekday: "narrow" });
    bars.appendChild(h("div", { class: "hist-bar" + (i === 6 ? " today" : "") + (d.ms ? "" : " none"), title: new Date(d.t).toLocaleDateString([], { weekday: "long" }) + (d.ms ? " · " + fmtDur(d.ms) : "") },
      `<span class="hb-col"><i style="height:${pct}%"></i></span><span class="hb-day">${esc(wd)}</span>`));
  });
  box.appendChild(bars);
  const st = (v, l) => `<span class="hist-stat"><b>${esc(v)}</b>${esc(l)}</span>`;
  box.appendChild(h("div", { class: "hist-stats" },
    st(paNum(wk.length), wk.length === 1 ? "session" : "sessions") + st(paNum(angs.size), angs.size === 1 ? "Ang" : "Angs") + st(paNum(banis.n), banis.n === 1 ? "Bani done" : "Banis done")));
  return box;
}

/* ---------- a session ---------- */
function bodyOf(s, sm) {
  const k = kindOf(s.g), wrap = h("div", { class: "hc-body" });
  if (k === "nitnem") {
    sm.banis.forEach(b => {
      const bn = baniById(b.id);
      wrap.appendChild(h("div", { class: "hc-bani" + (b.done ? " done" : "") },
        `<span class="hc-bname">${esc(bn ? bn.pa : b.id)}</span><span class="hc-bar"><i style="width:${b.done ? 100 : Math.max(2, b.pct)}%"></i></span><span class="hc-pct">${b.done ? ICO.check : b.pct + "%"}</span>`));
    });
    return wrap;
  }
  if (sm.angs.length) {
    const first = sm.lo, last = sm.hi, n = sm.angs.length;
    const span = first === last ? "ਅੰਗ " + paNum(first) : "ਅੰਗ " + spansText(sm.angs).replace(/–/g, " – ");
    wrap.appendChild(h("div", { class: "hc-span" }, `<span class="hc-place">${esc(span)}</span><span class="hc-muted">${n > 1 ? paNum(n) + " Angs · " : ""}${paNum(sm.lines)} ${sm.lines === 1 ? "ਪੰਕਤੀ" : "ਪੰਕਤੀਆਂ"}</span>`));
    // where in Sri Guru Granth Sahib Ji this reading was: a locator on the whole Granth
    const g = h("div", { class: "hc-granth", "aria-hidden": "true" });
    angSpans(sm.angs).forEach(([a, b]) => g.appendChild(h("i", { style: `left:${((a - 1) / ANG_MAX * 100).toFixed(2)}%;width:${((b - a + 1) / ANG_MAX * 100).toFixed(2)}%` })));
    wrap.appendChild(g);
    return wrap;
  }
  wrap.appendChild(h("div", { class: "hc-span" }, `<span class="hc-muted">${paNum(sm.lines)} ${sm.lines === 1 ? "ਪੰਕਤੀ" : "ਪੰਕਤੀਆਂ"}</span>`));
  return wrap;
}
function hows(s) { return ["audio", "follow", "hand"].filter(m => s.how && s.how[m] >= 15e3).sort((a, b) => s.how[b] - s.how[a]); }
function pankti(label, p) {
  const row = h("div", { class: "hc-pk" }, `<span class="hc-pk-k">${esc(label)}</span><span class="hc-pk-place">${esc(placeOf(p))}</span><span class="hc-pk-text"></span>`);
  const txt = row.lastChild;
  const fill = it => { const l = it && it.lines[p.idx]; txt.textContent = l ? cleanText(l.text) : p.pv || ""; };
  const it = peekItem(p.key);
  if (it) fill(it); else { txt.textContent = p.pv || ""; getItem(p.key).then(fill).catch(() => {}); }
  return row;
}
function moreOf(s, sm, done, rerender) {
  const m = h("div", { class: "hc-more" });
  if (s.from) m.appendChild(pankti("Started", s.from));
  if (s.to && (!s.from || s.to.key !== s.from.key || s.to.idx !== s.from.idx)) m.appendChild(pankti(s.live ? "Now at" : "Stopped", s.to));
  const hw = hows(s);
  if (hw.length) m.appendChild(h("div", { class: "hc-hows" }, hw.map(x => `<span class="hc-how">${ICO[x]}${esc(HOW[x])} · ${esc(fmtDur(s.how[x]))}</span>`).join("")));
  // §14.7 the jumps inside this reading: where it went, and whether it came back
  if (s.jl && s.jl.length) {
    const jb = h("div", { class: "hc-jumps" });
    s.jl.forEach(j => jb.appendChild(h("div", { class: "hc-jump" },
      `<span class="hc-jt">${esc(clock(j.t))}</span><span class="hc-jw">${esc(placeOf(j.from))} → ${esc(placeOf(j.to))}</span>` +
      `<span class="hc-jb">${j.start ? "Follow me's first match, corrected" : j.back ? "came back after " + esc(fmtDur(Math.max(j.ms, 1000))) : "read on from there"}</span>`)));
    m.appendChild(jb);
  }
  const wall = s.end - s.start;
  m.appendChild(h("p", { class: "hc-when" }, `${esc(clock(s.start))} – ${s.live ? "now" : esc(clock(s.end))}` + (wall > s.act + 5 * 60e3 ? ` · ${esc(fmtDur(s.act))} reading in ${esc(fmtDur(wall))}` : "")));
  const acts = h("div", { class: "hc-acts" });
  const to = s.to;
  if (to && (kindOf(s.g) !== "fav" ? true : favById(s.g.slice(4)))) {
    const label = kindOf(s.g) === "fav" ? "Open folder" : "Open where you stopped";
    acts.appendChild(h("button", { class: "hc-go", on: { click: e => { e.stopPropagation(); done(); kindOf(s.g) === "fav" ? E.openFav(s.g.slice(4)) : E.openTarget(to.key, to.idx); } } }, esc(label)));
  }
  if (!s.live) acts.appendChild(h("button", { class: "hc-del", "aria-label": "Remove this session", on: { click: e => {
    e.stopPropagation();
    const u = removeSession(s.id); openId = null; rerender();
    if (u) showFloat("Removed from History", [["Undo", () => restoreSession(u)]], 7000);
  } } }, "Remove"));
  m.appendChild(acts);
  return m;
}
/* §14.6 "↷ 2 jumps, came back each time · first match corrected" */
export function jumpLine(jl) {
  const starts = jl.filter(j => j.start).length, rest = jl.filter(j => !j.start), back = rest.filter(j => j.back).length, n = rest.length;
  const parts = [];
  if (n) parts.push(`${n} ${n === 1 ? "jump" : "jumps"}` + (back === n ? (n === 1 ? ", came back" : ", came back each time") : back ? `, came back from ${back}` : ""));
  if (starts) parts.push(n ? "first match corrected" : "Follow me's first match corrected");
  return "↷ " + parts.join(" · ");
}
function card(s, done, rerender) {
  const t = titleOf(s), sm = summary(s), open = openId === s.id;
  const c = h("div", { class: "hist-card" + (s.live ? " live" : "") + (open ? " open" : ""), role: "button", tabindex: "0", "aria-expanded": open ? "true" : "false" });
  const ic = hows(s).map(x => `<span class="hc-mi" title="${esc(HOW[x])}">${ICO[x]}</span>`).join("");
  c.appendChild(h("div", { class: "hc-top" },
    `<span class="hc-ico">${t.ico}</span><span class="hc-title"><span class="hc-name${t.latin ? " latin" : ""}">${esc(t.name)}</span>` +
    `<span class="hc-sub">${s.live ? '<b class="hc-now">Now</b>' : ""}${esc(clock(s.start))}<span class="hc-mis">${ic}</span>${s.how && s.how.follow >= 15e3 ? '<span class="hc-mtag">Read with Follow me</span>' : ""}</span></span>` +
    `<span class="hc-dur">${durHTML(s.act)}</span>`));
  c.appendChild(bodyOf(s, sm));
  if (s.jl && s.jl.length) c.appendChild(h("p", { class: "hc-jline" }, jumpLine(s.jl)));
  if (open) c.appendChild(moreOf(s, sm, done, rerender));
  const toggle = () => { openId = open ? null : s.id; rerender(); };
  c.addEventListener("click", toggle);
  c.addEventListener("keydown", e => { if ((e.key === "Enter" || e.key === " ") && e.target === c) { e.preventDefault(); toggle(); } });
  return c;
}

/* ---------- the screen ---------- */
export function renderHistory(b, { done, rerender, back }) {
  b.appendChild(h("button", { class: "menu-back", on: { click: back } }, "‹ Library"));
  const all = sessions();
  if (!all.length) {
    b.appendChild(h("div", { class: "hist-empty" },
      `<span class="hist-empty-ico">${ICO.hand}</span><p class="hist-empty-h">Your reading will gather here</p>` +
      `<p class="ang-hint">Read, listen or use Follow me, and each session is kept: when it was, how long, and from which pankti to which, Ang by Ang or Bani by Bani.</p>`));
    return;
  }
  b.appendChild(weekBlock(all));
  let day = null, list = null;
  all.forEach(s => {
    const d = dayStart(s.start);
    if (d !== day) { day = d; b.appendChild(h("h3", { class: "hist-day" }, esc(dayLabel(s.start)))); list = b.appendChild(h("div", { class: "hist-list" })); }
    list.appendChild(card(s, done, rerender));
  });
  b.appendChild(h("button", { class: "hist-clear", on: { click: () => {
    const u = clearHistory(); openId = null; rerender();
    showFloat("History cleared", [["Undo", () => restoreHistory(u)]], 8000);
  } } }, "Clear history"));
  b.appendChild(h("p", { class: "ang-hint hist-foot" }, "Kept on this device, and synced to your account when signed in. Time counts only while you are reading, listening or following."));
}
export function historyHasLive() { return sessions().some(s => s.live); }
