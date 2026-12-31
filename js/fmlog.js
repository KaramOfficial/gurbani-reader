/* The Follow me log (§13.10, from t48.1): a detailed record of what Follow me
   heard and did — every word and where it put the place, each search and its
   scores, each lock, refill, falling behind, losing the place and finding it
   again, the mic's restarts and errors, and History's sessions — so a
   stretch where it fell behind can be looked at afterwards.

   Kept on this device only (in this browser's storage, the newest MAX
   entries), never synced or sent anywhere by itself. The Menu's Follow me log
   row hands the last day's readings over as a file, copies all of it as plain
   text, or clears it. Each entry also goes to the browser console (§10). */

import { ls, rlog, full } from "./util.js?v=t140";
import { BUILD } from "./config.js?v=t140";

const KEY = "fm-log-v1";
export const FMLOG_MAX = 40000, LETTERS = 3e6;      // over an hour of Follow me; and no more than so many letters, some half of what a site may keep here: the reader's places are kept there too
let buf = ls.get(KEY, []);
if (!Array.isArray(buf)) buf = [];
let saveT = 0;
function persist() { clearTimeout(saveT); saveT = 0; if (!ls.set(KEY, buf, true) && full.make) full.make(KEY); }
/* the whole log is written each time: wait for a moment the page is not busy */
const quietly = window.requestIdleCallback ? f => window.requestIdleCallback(f, { timeout: 2000 }) : f => f();
function saveSoon() { if (!saveT) saveT = setTimeout(() => quietly(persist), buf.length > 4000 ? 15000 : 4000); }

/* A guess (`res`) holds the whole phrase so far, some thousand letters by its end, and comes several times a second. Kept is only what it
   changed (from t114): its first k words are as they were in the guess before it. said: that guess, for each of the mic's phrases */
const said = [];
function shorter(ev, d, said) {
  if (ev === "mic.on") said.length = 0; if (ev !== "res" || !d || typeof d.t !== "string") return d;
  const w = d.k ? (said[d.i] || []).slice(0, d.k).concat(d.t ? d.t.split(/\s+/) : []) : d.t.split(/\s+/), p = said[d.i] || []; let k = 0; while (k < w.length && k < p.length && w[k] === p[k]) k++;
  said[d.i] = w; said.length = d.i + 1; return d.k || !k ? d : { ...d, k, t: w.slice(k).join(" ") };
}
/* the oldest go, some at a time, and with them the guesses that were short for one that went */
function drop(n) { let cut = false; buf = buf.slice(n).filter(([, ev, x]) => { if (cut || ev !== "res") return true; cut = !x.k; return cut; }); }
const weigh = ([, , x]) => 60 + (x && x.t ? String(x.t).length : 0); let letters = -1;      // about: an entry's own, and a guess's
/* one entry: [time ms, event, details] */
export function flog(ev, d) {
  if (letters < 0) { const was = []; buf = buf.map(([t, ev, x]) => [t, ev, shorter(ev, x, was)]); letters = buf.reduce((n, e) => n + weigh(e), 0); }      // what was kept before t114, once
  buf.push([Date.now(), ev, d === undefined ? null : shorter(ev, d, said)]);
  letters += weigh(buf[buf.length - 1]); if (buf.length > FMLOG_MAX || letters > LETTERS) { drop(1000); letters = buf.reduce((n, e) => n + weigh(e), 0); }
  rlog("info", "fm." + ev, d);
  saveSoon();
}
/* (from t138) half of it given up, the older one, for something that has to be kept; false when there is next to nothing left of it */
export function easeFmLog() { if (buf.length < 50) return false; drop(Math.ceil(buf.length / 2)); letters = -1; clearTimeout(saveT); saveT = 0; ls.del(KEY); ls.set(KEY, buf, true); return true; }
export const fmLogSize = () => buf.length;
export const fmLogLast = () => buf.length ? buf[buf.length - 1][0] : 0;
export function clearFmLog() { const old = buf; buf = []; said.length = 0; letters = -1; persist(); return old; }
export function restoreFmLog(old) { if (Array.isArray(old)) { buf = old.concat(buf); if (buf.length > FMLOG_MAX) drop(buf.length - FMLOG_MAX); letters = -1; persist(); } }

const pad = (n, w = 2) => String(n).padStart(w, "0");
function stamp(t) {
  const d = new Date(t);
  return `${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}.${pad(d.getMilliseconds(), 3)}`;
}
function day(t) { const d = new Date(t); return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`; }
/* the day Follow me was last on: every entry of it. For one reading at a time the log would have to know which one is meant */
export function fmLogDay() {
  let i = buf.length - 1; while (i > 0 && buf[i][1] !== "start") i--; if (i < 0) return { day: "", list: [] };
  const dy = day(buf[i][0]); return { day: dy, list: buf.filter(e => day(e[0]) === dy) };
}
/* the last day as a text file; what was kept before t114 is made short here */
export function fmLogFile() {
  const d = fmLogDay(), said = [], list = d.list.map(([t, ev, x]) => [t, ev, shorter(ev, x, said)]);
  return new File([fmLogText(list)], `follow-me-log-${d.day}.txt`, { type: "text/plain" });
}
/* the log as plain text, oldest first, a date line wherever the day changes */
export function fmLogText(list = buf) {
  const out = [`Gurbani reader ${BUILD} · Follow me log · ${list.length} entries · ${navigator.userAgent}`];
  let lastDay = "";
  for (const [t, ev, d] of list) {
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
