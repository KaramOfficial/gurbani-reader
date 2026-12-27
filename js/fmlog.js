/* The Follow me log (§13.10, from t48.1): a detailed record of what Follow me
   heard and did — every word and where it put the place, each search and its
   scores, each lock, refill, falling behind, losing the place and finding it
   again, the mic's restarts and errors, and History's sessions — so a
   stretch where it fell behind can be looked at afterwards.

   Kept on this device only (in this browser's storage, the newest MAX
   entries), never synced or sent anywhere. The Menu's Follow me log row
   copies it as plain text, or clears it. Each entry also goes to the
   browser console (§10). */

import { ls, rlog } from "./util.js?v=t102";
import { BUILD } from "./config.js?v=t102";

const KEY = "fm-log-v1";
export const FMLOG_MAX = 4000;
let buf = ls.get(KEY, []);
if (!Array.isArray(buf)) buf = [];
let saveT = 0;
function persist() { clearTimeout(saveT); saveT = 0; ls.set(KEY, buf); }
/* the whole log is written each time: wait for a moment the page is not busy */
const quietly = window.requestIdleCallback ? f => window.requestIdleCallback(f, { timeout: 2000 }) : f => f();
function saveSoon() { if (!saveT) saveT = setTimeout(() => quietly(persist), 4000); }

/* one entry: [time ms, event, details] */
export function flog(ev, d) {
  buf.push([Date.now(), ev, d === undefined ? null : d]);
  if (buf.length > FMLOG_MAX) buf.splice(0, buf.length - FMLOG_MAX);
  rlog("info", "fm." + ev, d);
  saveSoon();
}
export const fmLogSize = () => buf.length;
export const fmLogLast = () => buf.length ? buf[buf.length - 1][0] : 0;
export function clearFmLog() { const old = buf; buf = []; persist(); return old; }
export function restoreFmLog(old) { if (Array.isArray(old)) { buf = old.concat(buf).slice(-FMLOG_MAX); persist(); } }

const pad = (n, w = 2) => String(n).padStart(w, "0");
function stamp(t) {
  const d = new Date(t);
  return `${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}.${pad(d.getMilliseconds(), 3)}`;
}
function day(t) { const d = new Date(t); return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`; }
/* the log as plain text, oldest first, a date line wherever the day changes */
export function fmLogText() {
  const out = [`Gurbani reader ${BUILD} · Follow me log · ${buf.length} entries · ${navigator.userAgent}`];
  let lastDay = "";
  for (const [t, ev, d] of buf) {
    const dy = day(t);
    if (dy !== lastDay) { out.push("— " + dy + " —"); lastDay = dy; }
    let s = "";
    if (d != null) { try { s = typeof d === "string" ? d : JSON.stringify(d); } catch { s = String(d); } }
    out.push(stamp(t) + " " + ev + (s ? " " + s : ""));
  }
  return out.join("\n");
}

document.addEventListener("visibilitychange", () => { if (document.visibilityState === "hidden" && saveT) persist(); });
window.addEventListener("pagehide", () => { if (saveT) persist(); });
