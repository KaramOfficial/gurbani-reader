/* The camera: focus section geometry + the auto-scroll glides.

   Focus section = a fixed band of the SCREEN (upper-centre), sized in whole
   lines (2–4) from the measured line height and the viewport shape. It is
   derived fresh from live geometry whenever asked (cheap), keyed on
   width/height/line-height, so rotation and font changes can never leave
   stale boundaries behind.

   Glides (Model C): G1 lands a new pankti's first row at the section top;
   G2 shifts by one row when the spoken word's row reaches the section bottom;
   G0 (reset) places without a glide on loads. One glide at a time. */

import { vh, scrollToY, lineHeightPx, lineEl, wordEl, lineTop, stream } from "./stream.js?v=t99";
import { bus } from "./util.js?v=t99";

const calm = window.matchMedia ? matchMedia("(prefers-reduced-motion: reduce)") : { matches: false };
let zoneCache = null;
export function zone() {
  const w = window.innerWidth, h = vh(), lh = lineHeightPx();
  const key = w + "x" + h + ":" + lh.toFixed(1);
  if (zoneCache && zoneCache.key === key) return zoneCache;
  let budget, topF;
  if (w >= 1024 && h >= 700) { budget = 0.36; topF = 0.24; }
  else if (w > h && h < 700) { budget = 0.46; topF = 0.18; }
  else { budget = 0.34; topF = 0.26; }
  const lines = Math.max(2, Math.min(4, Math.floor((budget * h) / lh)));
  const top = Math.round(h * topF);
  let bottom = Math.min(top + lines * lh, h - 120);
  bottom = Math.max(bottom, top + 1.2 * lh);
  zoneCache = { key, top, bottom, lh, lines };
  bus.emit("zone", zoneCache);
  return zoneCache;
}

/* ---------- glide engine ---------- */
let glide = null;   // { target, raf, done }
bus.on("stream:shift", dy => { if (glide) { glide.target += dy; if (glide.y != null) glide.y += dy; } });
/* §13.6 Follow me's glides: a spring that starts and stops softly and carries
   its speed into the next one, so line after line is one movement. Off for
   everything else. */
let soft = false;
export function softGlides(on) { soft = on; }
const STIFF = 6.2;                               // settles in about 0.6 s
function springTo(targetY, done) {
  const v0 = glide && glide.y != null ? glide.v : 0; if (glide) { cancelAnimationFrame(glide.raf); glide = null; }
  const g = { target: targetY, done, raf: 0, y: window.scrollY, v: v0 }; let last = performance.now();
  const step = now => {
    if (glide !== g) return;
    let dt = Math.min(0.05, Math.max(0, (now - last) / 1000)); last = now;
    if (Math.abs(window.scrollY - g.y) > 2) g.y = window.scrollY;             // something else moved the page
    const x = g.y - g.target, e = Math.exp(-STIFF * dt), c = g.v + STIFF * x;  // critically damped: never past the target
    g.y = g.target + (x + c * dt) * e; g.v = (g.v - STIFF * c * dt) * e;
    if (Math.abs(g.y - g.target) < 0.6 && Math.abs(g.v) < 12) { scrollToY(g.target); glide = null; done && done(); return; }
    stream.programmatic = now; window.scrollTo(0, g.y);
    g.raf = requestAnimationFrame(step);
  };
  glide = g; g.raf = requestAnimationFrame(step);
}
export function isGliding() { return !!glide; }
export function stopGlide() { if (glide) { cancelAnimationFrame(glide.raf); const d = glide.done; glide = null; d && d(); } }
export function glideTo(targetY, done) {
  if (!soft) stopGlide();
  const maxY = Math.max(0, document.documentElement.scrollHeight - vh());
  targetY = Math.max(0, Math.min(maxY, Math.round(targetY)));
  if (soft && Math.abs(targetY - window.scrollY) < 1.5 * vh() && !calm.matches) return springTo(targetY, done);
  if (soft) { stopGlide(); if (calm.matches) { scrollToY(targetY); done && done(); return; } }
  if (Math.abs(targetY - window.scrollY) < 1) { done && done(); return; }
  let last = performance.now();
  const g = { target: targetY, done, raf: 0 };
  const step = now => {
    if (glide !== g) return;
    const dt = Math.min(64, now - last); last = now;
    const diff = g.target - window.scrollY;
    if (Math.abs(diff) < 6) { scrollToY(g.target); glide = null; done && done(); return; }
    const k = 1 - Math.pow(1 - 0.16, dt / 16.67);      // time-normalised easing
    let move = diff * k;
    const cap = 130 * (dt / 16.67);
    move = Math.max(-cap, Math.min(cap, move));
    if (Math.abs(move) < 1) move = Math.sign(diff);
    scrollToY(window.scrollY + move);
    g.raf = requestAnimationFrame(step);
  };
  glide = g;
  g.raf = requestAnimationFrame(step);
}

/* place a line's first row at the section top (instant or glide) */
export function placeLine(key, idx, { smooth = false, done } = {}) {
  const el = lineEl(key, idx);
  if (!el) { done && done(false); return false; }
  const target = window.scrollY + lineTop(el) - zone().top;
  if (smooth) glideTo(target, () => done && done(true));
  else { stopGlide(); scrollToY(target); done && done(true); }
  return true;
}

/* is a line's first row inside the focus section (with a small tolerance)? */
export function lineInZone(key, idx) {
  const el = lineEl(key, idx);
  if (!el) return false;
  const z = zone(), t = lineTop(el);
  return t >= z.top - z.lh * 0.6 && t <= z.bottom - z.lh * 0.4;
}
export function lineDirection(key, idx) {
  const el = lineEl(key, idx);
  if (!el) return 0;
  const z = zone(), t = lineTop(el);
  return t < z.top ? -1 : t > z.bottom ? 1 : 0;
}

/* ---------- the follow tracker ---------- */
const T = { key: null, idx: -1, g2: null };
export function trackerReset() { T.key = null; T.idx = -1; T.g2 = null; bus.emit("tracker:reset"); }

/* §6.2 play from a tapped word: its own row glides to the section top, and
   the tracker counts its pankti as placed. False when it is not on the page */
export function anchorWord(key, idx, wi) {
  const el = lineEl(key, idx); if (!el) return false;
  T.key = key; T.idx = idx; T.g2 = null;
  const w = wordEl(key, idx, wi), r = w && w.getClientRects()[0];
  glideTo(window.scrollY + (r && r.height ? r.top : lineTop(el)) - zone().top);
  return true;
}

/* called every audio frame while following; returns nothing */
export function follow(key, idx, wi, { onset = false } = {}) {
  const lineChanged = key !== T.key || idx !== T.idx;
  const prevKey = T.key, prevIdx = T.idx;
  T.key = key; T.idx = idx;
  const el = lineEl(key, idx);
  if (!el) return;
  const z = zone();
  if (lineChanged) {
    T.g2 = null;
    if (onset) { // G0: account for the line without a sentence glide
      const t = lineTop(el);
      if (t < z.top - 2 || t > z.bottom) placeLine(key, idx);
      return;
    }
    // paragraph flow: entry row shared with the previous pankti's last word → no G1
    if (stream.layout !== "lines" && prevKey === key && prevIdx === idx - 1) {
      const prevEl = lineEl(key, prevIdx);
      const firstW = el.querySelector(".w,.p");
      const lastW = prevEl && prevEl.querySelectorAll(".w,.p");
      const lw = lastW && lastW[lastW.length - 1];
      if (firstW && lw && Math.abs(firstW.getBoundingClientRect().top - lw.getBoundingClientRect().top) < 4) return;
    }
    placeLine(key, idx, { smooth: true });
    return;
  }
  if (glide || wi < 0) return;
  const w = wordEl(key, idx, wi);
  if (!w) return;
  const r = w.getBoundingClientRect();
  if (!r.height) return;                        // folded away (§12.8): the line's card is placed, rows aren't
  const rowKey = Math.round(r.top + window.scrollY);
  if (r.bottom > z.bottom + 1 && T.g2 !== rowKey) {
    T.g2 = rowKey;
    glideTo(window.scrollY + (r.bottom - z.bottom));
  } else if (r.top < z.top - z.lh && T.g2 !== rowKey) {
    // recovery: a backward seek left the word above the section
    T.g2 = rowKey;
    glideTo(window.scrollY + (r.top - z.top));
  }
}
