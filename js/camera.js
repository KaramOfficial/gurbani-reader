/* The camera: focus section geometry + the auto-scroll glides.

   Focus section = a fixed band of the SCREEN (upper-centre), sized in whole
   lines (2–4) from the measured line height and the viewport shape. It is
   derived fresh from live geometry whenever asked (cheap), keyed on
   width/height/line-height, so rotation and font changes can never leave
   stale boundaries behind.

   Glides (Model C): G1 lands a new pankti's first row at the section top;
   G2 shifts by one row when the spoken word's row reaches the section bottom;
   G0 (reset) places without a glide on loads. One glide at a time. */

import { vh, scrollToY, lineHeightPx, lineEl, wordEl, lineTop, stream } from "./stream.js?v=t148";
import { bus } from "./util.js?v=t148";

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
/* §13.6 from t100: the page goes at the reader's pace. steady() is told every
   frame where in its pankti the voice is, and the point of the text being
   read stays at one height of the screen: a row takes as long to pass as it
   takes to say. It never goes back for a small correction, it waits; only a
   place well above moves the page back. */
const GO = 2.6, TO = 5;                          // how closely it keeps: along with the voice; to a place it was moved to
let rows = null, rows2 = null;      // of the pankti being said, and of the one last heard
bus.on("stream:shift", dy => { [rows, rows2].forEach(R => R && R.forEach(r => { r.y += dy; })); });
["stream:changed", "stream:mounted"].forEach(ev => bus.on(ev, () => { rows = rows2 = null; }));
function rowsOf(el, key, idx) {
  const n = performance.now(); if (rows2 && rows2.el === el) [rows, rows2] = [rows2, rows]; if (rows && rows.el === el && rows.w === window.innerWidth && n - rows.on < 700) return rows; if (rows && rows.el !== el) rows2 = rows;
  const out = [], top = window.scrollY; el.querySelectorAll(":scope > .w, :scope > .p").forEach((s, i) => {
    const r = s.getBoundingClientRect(); if (!r.height) return; const y = r.top + top, l = out[out.length - 1];
    if (l && Math.abs(l.y - y) < r.height * 0.6) { l.to = i; l.x1 = r.right; l.at[i] = [r.left, r.right]; } else out.push({ y, h: r.height, from: i, to: i, x0: r.left, x1: r.right, at: { [i]: [r.left, r.right] } });
  });
  const nx = lineEl(key, idx + 1), last = out[out.length - 1]; if (last) { const y = nx ? lineTop(nx) + top : 0; last.next = y > last.y && y < last.y + 6 * lineHeightPx() ? y : last.y + lineHeightPx(); }
  for (let i = 0; i + 1 < out.length; i++) out[i].next = out[i + 1].y;
  out.el = el; out.w = window.innerWidth; out.on = n; return rows = out;
}
/* What was heard says where the page rests (follower 4, from t131), as it says what is dimmed (13.5): the pankti the last word was heard in stands at
   its height until a word of the next one is heard; a longer one goes up by its rows as they are said, and its last row stays. The light, which goes
   on at the reader's pace, only sees to it that the word being said never stands low on the screen: so a silence in fast reading is read on through
   (13.3), and at a stop the page is where it should be. With words heard again some way on the page goes there calmly: they are in view already. */
const LOW = [0.75, 0.6], CALM = 3; let less = 0, was = null, bot = LOW[0];      // how low the word may stand, in screens: read calmly, where a silence is mostly a stop, and fast, where it is mostly read through; rows a second, at most, for a word that is in view
bus.on("stream:shift", dy => { if (was) was.y += dy; }); bus.on("stream:changed", () => { was = null; });
export const lowered = () => less;                             // how much lower than its usual height the word stands for that
function rest(y, r, stay, now) {
  const el = stay && lineEl(stay.key, stay.li), R = el ? rowsOf(el, stay.key, stay.li) : [], k = R.findIndex(x => stay.tok <= x.to), q = k < 0 ? R[R.length - 1] : R[k]; let top = y;
  if (q) { const a = q.at[stay.tok] || [q.x0, q.x0]; top = q.y + (q === R[R.length - 1] ? 0 : (a[1] - q.x0) / Math.max(1, q.x1 - q.x0) * (q.next - q.y)) - zone().top - 0.8 * lineHeightPx(); }
  const low = r.y - bot * vh(); let to = Math.min(y, Math.max(top, low)); if (was && now - was.t < 300 && to > was.y) to = Math.min(to, Math.max(low, was.y + CALM * lineHeightPx() * (now - was.t) / 1000));
  was = el ? { y: to, t: now } : null; less = y - to; return Math.max(0, to);
}
/* tok: the word being said; part: how much of it is said, 0 … 1; moved: the place was put somewhere else; stay: the word last heard; fast: 0 … 1 */
export function steady(key, idx, tok, part, moved, stay = null, fast = 0) {
  const el = lineEl(key, idx); if (!el) return false; const R = rowsOf(el, key, idx); if (!R.length) return false;
  const r = R.find(x => tok <= x.to) || R[R.length - 1], a = r.at[tok] || [r.x0, r.x0], w = Math.max(1, r.x1 - r.x0), f = Math.max(0, Math.min(1, (a[0] + (a[1] - a[0]) * part - r.x0) / w));
  bot = LOW[0] + (LOW[1] - LOW[0]) * fast; const t0 = performance.now(), lh = lineHeightPx(), max = Math.max(0, document.documentElement.scrollHeight - vh()), y = rest(Math.max(0, Math.min(max, r.y + f * (r.next - r.y) - zone().top - 0.8 * lh)), r, stay, t0), now = window.scrollY, dy = y - now, far = stay ? r.y - now > bot * vh() + lh : dy > 2.5 * lh; if (stay && dy > 0) moved = false;      // a word in view: no hurry
  const g = glide && glide.steady ? glide : null;
  if (Math.abs(dy) > 1.5 * vh()) { if (!glide) glideTo(y); return true; }
  if (glide && !g) return true;                                              // another glide is on its way: this one takes over from where it ends
  if (g) { if (moved) g.back = dy < 0; if (dy >= 0 || dy < -1.7 * lh || g.back) { g.target = y; if (dy >= 0) g.back = false; } else g.target = Math.max(g.y, y); if (moved || far || dy < -1.7 * lh) g.k = TO; return true; }
  if (Math.abs(dy) < 0.5 || dy < 0 && dy > -1.7 * lh && !moved) return true;
  const n = { steady: true, target: y, y: now, v: 0, k: moved || far || dy < 0 ? TO : GO, back: dy < 0, raf: 0 }; let last = performance.now();
  const step = t => {
    if (glide !== n) return; const dt = Math.min(0.05, Math.max(0, (t - last) / 1000)); last = t; if (Math.abs(window.scrollY - n.y) > 2) n.y = window.scrollY;
    const x = n.y - n.target, e = Math.exp(-n.k * dt), c = n.v + n.k * x; n.y = n.target + (x + c * dt) * e; n.v = (n.v - n.k * c * dt) * e;
    if (n.k > GO && Math.abs(n.y - n.target) < lh * 0.5) n.k = Math.max(GO, n.k - 4 * dt);
    if (Math.abs(n.y - n.target) < 0.3 && Math.abs(n.v) < 1.5) { glide = null; return; }
    stream.programmatic = t; window.scrollTo(0, n.y); n.raf = requestAnimationFrame(step);
  };
  glide = n; n.raf = requestAnimationFrame(step); return true;
}
export const reduced = () => calm.matches;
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
