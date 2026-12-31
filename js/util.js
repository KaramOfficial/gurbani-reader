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
/* (from t138) what a site may keep here is some five million letters, for all of its apps together. make(key): give something up, false when there is nothing more; lost(key): it could not be kept.
   The reader here sets neither: what can't be kept is not, as before */
export const full = { make: null, lost: null };
export const ls = {
  get(key, fallback = null) {
    try { const v = localStorage.getItem(PREFIX + key); return v == null ? fallback : JSON.parse(v); }
    catch { return fallback; }
  },
  raw(key) { try { return localStorage.getItem(PREFIX + key); } catch { return null; } },
  set(key, val, alone) {
    const v = JSON.stringify(val), put = () => { try { localStorage.setItem(PREFIX + key, v); return true; } catch { return false; } };
    if (put()) return true; if (alone) return false;
    for (let n = 0; full.make && n < 8 && full.make(key); n++) if (put()) return true;      // (from t138) no room left: an app that says what it can do without gives it up first
    if (full.lost) full.lost(key); return false;
  },
  del(key) { try { localStorage.removeItem(PREFIX + key); } catch {} },
  keys() {
    const out = [];
    try { for (let i = 0; i < localStorage.length; i++) { const k = localStorage.key(i); if (k && k.startsWith(PREFIX)) out.push(k.slice(PREFIX.length)); } } catch {}
    return out;
  },
};

/* ---------- log: the browser console only (§10) ---------- */
export function rlog(lv, ev, d) {
  try { (lv === "error" ? console.error : lv === "warn" ? console.warn : console.debug)("[reader]", ev, d ?? ""); } catch {}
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

/* Multi-tap counting (§7.2). A tap continues the run when it comes within
   TAP_GAP of the last one and lands within TAP_SLOP px of where the run
   began, even on the neighbouring line or between words; the run keeps the
   word of its first tap, the one the reader aimed at. Pure, so the
   self-check can drive it. */
export const TAP_GAP = 400, TAP_SLOP = 36;
export function nextTap(run, hit, now) {
  const near = Math.hypot(hit.x - run.x, hit.y - run.y) <= TAP_SLOP || (hit.key === run.key && hit.idx === run.idx && hit.wi === run.wi);
  if (run.n > 0 && now - run.t < TAP_GAP && near) return { ...run, n: run.n + 1, t: now };
  return { ...hit, n: 1, t: now };
}

/* Island visibility (§7.4), pure so the self-check can drive it: hidden
   behind any sheet or the quick cluster; otherwise on while the bars are,
   while there is no place yet, or while Recenter is needed AND called. */
export function islandShown({ calm, barsHidden, need, hasHead, called }) {
  return calm && (!hasHead || !barsHidden || (need && called));
}
