/* Small shared helpers: digits, escaping, storage, the app log, events. */

const GUR = "੦੧੨੩੪੫੬੭੮੯";
export function paNum(n) { return String(n).replace(/[0-9]/g, d => GUR[+d]); }
export function latinNum(s) { return String(s).replace(/[੦-੯]/g, d => String(GUR.indexOf(d))); }

export function esc(s) {
  return String(s == null ? "" : s).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
}

export function clamp(v, lo, hi) { return Math.max(lo, Math.min(hi, v)); }

export function fmtTime(s) {
  if (!isFinite(s) || s < 0) s = 0;
  const m = Math.floor(s / 60), ss = Math.floor(s % 60);
  return m + ":" + String(ss).padStart(2, "0");
}

/* vishraam marks are hidden on screen; previews and notifications drop them too */
export function cleanText(t) {
  return String(t || "").split(/\s+/).map(tok => tok.replace(/[;.,]/g, "")).filter(Boolean).join(" ");
}
export function previewText(t, n = 5) {
  const toks = cleanText(t).split(" ");
  return toks.length <= n ? toks.join(" ") : toks.slice(0, n).join(" ") + " …";
}

/* ---------- storage (every key namespaced; never throws) ---------- */
export const PREFIX = "gurbani-reader:";
export const ls = {
  get(key, fallback = null) {
    try { const v = localStorage.getItem(PREFIX + key); return v == null ? fallback : JSON.parse(v); }
    catch { return fallback; }
  },
  raw(key) { try { return localStorage.getItem(PREFIX + key); } catch { return null; } },
  set(key, val) {
    try { localStorage.setItem(PREFIX + key, JSON.stringify(val)); return true; }
    catch { return false; }
  },
  del(key) { try { localStorage.removeItem(PREFIX + key); } catch {} },
  keys() {
    const out = [];
    try { for (let i = 0; i < localStorage.length; i++) { const k = localStorage.key(i); if (k && k.startsWith(PREFIX)) out.push(k.slice(PREFIX.length)); } } catch {}
    return out;
  },
};

/* ---------- app log: bounded ring, merged on save so tabs never clobber ---------- */
const LOG_KEY = "log-v2", LOG_MAX = 300;
let logBuf = [];
let logTimer = 0;
export function rlog(lv, ev, d) {
  const e = { t: Date.now(), lv, ev };
  if (d !== undefined) e.d = d;
  logBuf.push(e);
  try { (lv === "error" ? console.error : lv === "warn" ? console.warn : console.debug)("[reader]", ev, d ?? ""); } catch {}
  if (!logTimer) logTimer = setTimeout(flushLog, 1500);
}
export function flushLog() {
  clearTimeout(logTimer); logTimer = 0;
  if (!logBuf.length) return;
  const stored = ls.get(LOG_KEY, []);
  const merged = (Array.isArray(stored) ? stored : []).concat(logBuf).slice(-LOG_MAX);
  logBuf = [];
  if (!ls.set(LOG_KEY, merged)) ls.set(LOG_KEY, merged.slice(-100));
}
export function readLog() { flushLog(); return ls.get(LOG_KEY, []) || []; }
export function clearLog() { logBuf = []; ls.del(LOG_KEY); }
export function logText(entries, redact) {
  return entries.map(e => {
    let d = e.d;
    if (redact && d && typeof d === "object") { d = { ...d }; for (const k of ["by", "cid", "uid", "email"]) if (k in d) d[k] = "…"; }
    return new Date(e.t).toISOString().replace("T", " ").slice(0, 19) + "Z " + e.lv.toUpperCase().padEnd(5) + " " + e.ev + (d !== undefined ? " " + JSON.stringify(d) : "");
  }).join("\n");
}

/* ---------- tiny event bus ---------- */
const handlers = {};
export const bus = {
  on(ev, fn) { (handlers[ev] = handlers[ev] || []).push(fn); return () => bus.off(ev, fn); },
  off(ev, fn) { const h = handlers[ev]; if (h) { const i = h.indexOf(fn); if (i >= 0) h.splice(i, 1); } },
  emit(ev, ...a) { (handlers[ev] || []).slice().forEach(fn => { try { fn(...a); } catch (e) { rlog("error", "bus." + ev, String(e && e.stack || e)); } }); },
};

export const $ = id => document.getElementById(id);
export function debounce(fn, ms) { let t; return (...a) => { clearTimeout(t); t = setTimeout(() => fn(...a), ms); }; }
export function throttle(fn, ms) {
  let last = 0, t = 0;
  return (...a) => {
    const now = Date.now(), wait = ms - (now - last);
    if (wait <= 0) { last = now; fn(...a); }
    else if (!t) t = setTimeout(() => { t = 0; last = Date.now(); fn(...a); }, wait);
  };
}
