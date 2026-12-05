/* Audio: two native <audio> elements in ping-pong.

   The standby element pre-loads the next item, so a rollover is just a
   swap — no gap, no flash. The native element is used for everything:
   it streams long Banis, keeps pitch at any speed, plays with the screen
   locked, and drives the phone's media notification. The playback rate
   lives in ONE variable and is re-applied on every loadedmetadata and
   play (browsers reset it on each new source). */

import { rlog, bus } from "./util.js?v=t7";

function makeEl() {
  const a = new Audio();
  a.preload = "auto";
  /* no crossOrigin: nothing is decoded, and the origin fallback sends no CORS headers */
  try { a.preservesPitch = true; a.mozPreservesPitch = true; a.webkitPreservesPitch = true; } catch {}
  return a;
}

class Player {
  constructor() {
    this.els = [makeEl(), makeEl()];
    this.cur = 0;
    this.key = null;            // item key loaded in the active element
    this.urls = [];             // candidate urls for the active item
    this.standbyKey = null;
    this.rate = 1;              // the reader's speed (single source of truth)
    this.override = null;       // temporary rate (triple-tap preview)
    this.loadSeq = 0;
    this.switching = false;     // true while a load/swap is in progress
    this.wantPlay = false;
    this.els.forEach((el, i) => this.wire(el, i));
    this.raf = 0;
    this.tick = this.tick.bind(this);
  }
  get el() { return this.els[this.cur]; }
  get standby() { return this.els[1 - this.cur]; }
  get paused() { return this.el.paused; }
  get currentTime() { return this.el.currentTime || 0; }
  get duration() { const d = this.el.duration; return isFinite(d) ? d : 0; }

  wire(el, i) {
    const active = () => i === this.cur;
    el.addEventListener("loadedmetadata", () => { this.applyRate(el); if (active()) bus.emit("audio:meta"); });
    el.addEventListener("play", () => { this.applyRate(el); if (active()) { this.startTick(); bus.emit("audio:play"); } });
    el.addEventListener("pause", () => { if (active() && !this.switching) { this.stopTick(); bus.emit("audio:pause"); } });
    el.addEventListener("ended", () => { if (active()) { this.stopTick(); bus.emit("audio:ended", this.key); } });
    el.addEventListener("seeked", () => { if (active()) bus.emit("audio:time", el.currentTime); });
    el.addEventListener("error", () => {
      if (!active()) { this.standbyKey = null; return; }
      const failed = el.currentSrc || el.src;
      const idx = this.urls.indexOf(failed);
      if (idx >= 0 && idx < this.urls.length - 1) {
        rlog("warn", "audio.fallback", { key: this.key, from: failed });
        const t = this.pendingAt || 0, play = this.wantPlay;
        el.src = this.urls[idx + 1];
        this.seekWhenReady(el, t, play, this.loadSeq);
        return;
      }
      rlog("error", "audio.error", { key: this.key, code: el.error && el.error.code });
      this.switching = false;
      bus.emit("audio:error");
    });
  }
  applyRate(el = this.el) {
    const r = this.override || this.rate;
    try { if (el.playbackRate !== r) el.playbackRate = r; } catch {}
  }
  setRate(r) { this.rate = r; if (!this.override) this.applyRate(); }
  setOverride(r) { this.override = r; this.applyRate(); }

  startTick() { if (!this.raf) this.raf = requestAnimationFrame(this.tick); }
  stopTick() { if (this.raf) cancelAnimationFrame(this.raf); this.raf = 0; }
  tick() {
    this.raf = 0;
    if (this.el.paused) return;
    bus.emit("audio:time", this.el.currentTime);
    this.raf = requestAnimationFrame(this.tick);
  }

  seekWhenReady(el, t, play, seq) {
    const go = () => {
      if (seq !== this.loadSeq) return;
      try { el.currentTime = Math.max(0, t || 0); } catch {}
      this.switching = false;
      bus.emit("audio:loaded", this.key);
      bus.emit("audio:time", el.currentTime);
      if (play) this.play();
    };
    if (el.readyState >= 1) go();
    else el.addEventListener("loadedmetadata", go, { once: true });
  }

  /* load an item; resolves immediately, events report progress */
  load(key, urls, at = 0, play = false) {
    const seq = ++this.loadSeq;
    this.wantPlay = play;
    this.pendingAt = at;
    const wasPlaying = !this.el.paused;
    this.switching = true;
    if (this.standbyKey === key && this.standby.src) {
      // swap: the standby has been warming this exact item
      const old = this.el;
      this.cur = 1 - this.cur;
      this.standbyKey = null;
      try { old.pause(); } catch {}
      old.removeAttribute("src"); try { old.load(); } catch {}
    } else {
      try { this.el.pause(); } catch {}
      this.el.src = urls[0];
      try { this.el.load(); } catch {}
    }
    this.key = key; this.urls = urls;
    rlog("info", "audio.load", { key, at: Math.round(at * 100) / 100, play, wasPlaying });
    this.seekWhenReady(this.el, at, play, seq);
  }
  prefetch(key, urls) {
    if (!key || key === this.key || key === this.standbyKey) return;
    this.standbyKey = key;
    const s = this.standby;
    s.src = urls[0];
    try { s.load(); } catch {}
  }
  play() {
    this.wantPlay = true;
    this.applyRate();
    const p = this.el.play();
    if (p && p.catch) p.catch(e => {
      if (e && e.name === "AbortError") return;
      rlog("warn", "audio.play.reject", { name: e && e.name });
      bus.emit("audio:blocked", e && e.name);
    });
  }
  pause() { this.wantPlay = false; try { this.el.pause(); } catch {} }
  seek(t) {
    const el = this.el;
    t = Math.max(0, Math.min(t, (this.duration || 1e9) - 0.05));
    try { el.currentTime = t; } catch {}
    bus.emit("audio:time", t);
  }
}

export const player = new Player();
