/* Audio (§4): one native <audio> element playing decoded PCM.

   §4.1  Each segment's mp3 is fetched whole and decoded once (as the Checker
         does), then encoded as a 16-bit WAV blob and given to the media
         element. PCM seeks are sample-exact in every browser; the element
         keeps pitch natural at any speed, plays with the screen locked and
         drives the media notification.
   §4.2  An item is a list of segments on one global timeline. Positions in
         this API are always global seconds.
   §4.3  The next segment / item is decoded ahead on request (prefetch).
   §4.4  No WebAudio, or a decode failure → stream the mp3 (approximate
         seeks). Play waits up to 2.5 s for a decode before streaming.
   §4.5  The rate lives in one variable. It and pitch preservation are
         re-asserted at every point a browser may drop them: a new source
         (load() resets playbackRate), metadata, play and "playing"; a rate
         the element reports but we did not ask for is corrected.
   §9.4  The WAV is built in a worker, so the main thread never runs the
         per-sample loop; only the current and next segment are held. */

import { rlog, bus } from "./util.js?v=t10";

const RATE = 22050;             // decode rate (the Checker's), mono
const KEEP = 2;                 // decoded segments held (current, next)
const PLAY_WAIT = 2500;         // §4.4

/* ---------- decode → WAV blob url ---------- */
const pcm = new Map();          // mp3 url -> Promise<blob url | null>
let queue = Promise.resolve();  // one decode at a time keeps the memory peak flat
const canDecode = !!(window.OfflineAudioContext || window.webkitOfflineAudioContext) && typeof fetch === "function";

function decodeBuffer(ab) {
  const Off = window.OfflineAudioContext || window.webkitOfflineAudioContext;
  const ctx = new Off(1, 1, RATE);
  return new Promise((res, rej) => {
    let p;
    try { p = ctx.decodeAudioData(ab, res, rej); } catch (e) { rej(e); }
    if (p && p.catch) p.catch(rej);
  });
}
/* float PCM → 16-bit mono WAV; runs inside the worker (and inline as a fallback) */
function wavFromFloat(c0, c1, sr) {
  const n = c0.length, data = new Int16Array(n);
  for (let i = 0; i < n; i++) {
    let v = c1 ? (c0[i] + c1[i]) * 0.5 : c0[i];
    v = v < -1 ? -1 : v > 1 ? 1 : v;
    data[i] = v < 0 ? v * 0x8000 : v * 0x7fff;
  }
  const h = new DataView(new ArrayBuffer(44));
  const str = (o, s) => { for (let i = 0; i < 4; i++) h.setUint8(o + i, s.charCodeAt(i)); };
  str(0, "RIFF"); h.setUint32(4, 36 + n * 2, true); str(8, "WAVE"); str(12, "fmt ");
  h.setUint32(16, 16, true); h.setUint16(20, 1, true); h.setUint16(22, 1, true);
  h.setUint32(24, sr, true); h.setUint32(28, sr * 2, true); h.setUint16(32, 2, true); h.setUint16(34, 16, true);
  str(36, "data"); h.setUint32(40, n * 2, true);
  return new Blob([h.buffer, data.buffer], { type: "audio/wav" });
}
let worker = null, wseq = 0;
const waiting = new Map();
function wavWorker() {
  if (worker !== null) return worker;
  try {
    const src = wavFromFloat.toString() + ";onmessage=e=>{const d=e.data;postMessage({id:d.id,blob:wavFromFloat(d.c0,d.c1,d.sr)})}";
    worker = new Worker(URL.createObjectURL(new Blob([src], { type: "text/javascript" })));
    worker.onmessage = e => { const w = waiting.get(e.data.id); if (w) { waiting.delete(e.data.id); w(e.data.blob); } };
    worker.onerror = () => { worker = false; waiting.forEach(w => w(null)); waiting.clear(); };
  } catch { worker = false; }
  return worker;
}
function wavBlob(buf) {
  const copy = i => { const a = new Float32Array(buf.length); buf.copyFromChannel(a, i); return a; };
  const c0 = copy(0), c1 = buf.numberOfChannels > 1 ? copy(1) : null, sr = buf.sampleRate;
  const w = wavWorker();
  if (!w) return Promise.resolve(wavFromFloat(c0, c1, sr));
  return new Promise(res => {
    const id = ++wseq;
    waiting.set(id, b => res(b || wavFromFloat(c0, c1, sr)));
    w.postMessage({ id, c0, c1, sr }, c1 ? [c0.buffer, c1.buffer] : [c0.buffer]);
  });
}
export function decodeUrl(url) {
  if (!canDecode) return Promise.resolve(null);
  if (pcm.has(url)) { const p = pcm.get(url); pcm.delete(url); pcm.set(url, p); return p; }
  const p = (queue = queue.catch(() => {}).then(async () => {
    const t0 = performance.now();
    const r = await fetch(url);
    if (!r.ok) throw new Error("HTTP " + r.status);
    const buf = await decodeBuffer(await r.arrayBuffer());
    const blobUrl = URL.createObjectURL(await wavBlob(buf));
    rlog("info", "audio.decoded", { url: url.split("/").slice(-2).join("/"), s: Math.round(buf.duration), ms: Math.round(performance.now() - t0) });
    return blobUrl;
  })).catch(e => { rlog("warn", "audio.decode.fail", { url, err: String(e && e.message || e) }); pcm.delete(url); return null; });
  p.then(b => { p.__v = b; });                    // settled value, readable synchronously
  pcm.set(url, p);
  while (pcm.size > KEEP) {
    const [old, op] = pcm.entries().next().value;
    pcm.delete(old);
    op.then(b => { if (b && player.el.src !== b) URL.revokeObjectURL(b); });
  }
  return p;
}
/* §4.5 the one place an element's speed + pitch are set (the self-check uses it too) */
export function setElementRate(a, r) {
  try { a.preservesPitch = true; } catch {}
  try { if ("webkitPreservesPitch" in a) a.webkitPreservesPitch = true; if ("mozPreservesPitch" in a) a.mozPreservesPitch = true; } catch {}
  try { a.defaultPlaybackRate = r; if (a.playbackRate !== r) a.playbackRate = r; } catch {}
}
export { wavFromFloat };
const timeout = ms => new Promise(r => setTimeout(() => r("timeout"), ms));

/* ---------- the player ---------- */
class Player {
  constructor() {
    const a = new Audio();
    a.preload = "auto";
    this.el = a;
    this.key = null; this.segs = []; this.seg = -1;
    this.streaming = false;     // current source is the mp3 stream (no PCM)
    this.urlTry = 0;
    this.seq = 0;
    this.pendingAt = 0;         // global position while no source is ready
    this.switching = false;
    this.wantPlay = false;
    this.rate = 1; this.override = null;
    this.raf = 0; this.tick = this.tick.bind(this);
    this.wire();
    this.applyRate();
  }
  get paused() { return this.el.paused; }
  get currentTime() {
    if (this.switching || this.seg < 0) return this.pendingAt;
    return this.segs[this.seg].start + (this.el.currentTime || 0);
  }
  get duration() { const L = this.segs[this.segs.length - 1]; return L ? L.start + L.dur : 0; }
  get exact() { return !this.streaming; }

  wire() {
    const el = this.el;
    el.addEventListener("loadedmetadata", () => { this.applyRate(); });
    el.addEventListener("play", () => { this.applyRate(); this.startTick(); bus.emit("audio:play"); });
    el.addEventListener("playing", () => this.applyRate());
    el.addEventListener("ratechange", () => {          // a rate we did not ask for (once per 0.5 s, so a clamping browser can't loop)
      const r = this.override || this.rate;
      if (Math.abs(this.el.playbackRate - r) > 0.001 && Date.now() - (this.rcT || 0) > 500) { this.rcT = Date.now(); this.applyRate(); }
    });
    el.addEventListener("pause", () => { if (this.switching) return; this.stopTick(); bus.emit("audio:pause"); });
    el.addEventListener("timeupdate", () => { if (!this.switching) bus.emit("audio:progress", this.currentTime); });
    el.addEventListener("ended", () => this.onEnded());
    el.addEventListener("error", () => this.onError());
  }
  applyRate() { setElementRate(this.el, this.override || this.rate); }
  setRate(r) { this.rate = r; if (!this.override) this.applyRate(); }
  setOverride(r) { this.override = r; this.applyRate(); }

  startTick() { if (!this.raf) this.raf = requestAnimationFrame(this.tick); }
  stopTick() { if (this.raf) cancelAnimationFrame(this.raf); this.raf = 0; }
  tick() {
    this.raf = 0;
    if (this.el.paused) return;
    bus.emit("audio:time", this.currentTime);
    this.raf = requestAnimationFrame(this.tick);
  }

  segAt(t) {
    const S = this.segs; let i = 0;
    while (i < S.length - 1 && t >= S[i + 1].start) i++;
    return i;
  }

  /* point the element at segment i, offset in seconds, optionally playing (§4.1, §4.4) */
  async setSource(i, off, play) {
    const seq = ++this.seq;
    const seg = this.segs[i]; if (!seg) return;
    this.switching = true; this.pendingAt = seg.start + off; this.wantPlay = play;
    try { this.el.pause(); } catch {}
    bus.emit("audio:loading", true);
    const p = decodeUrl(seg.urls[0]);
    let blob = p.__v;
    if (blob === undefined) {
      const r = play ? await Promise.race([p, timeout(PLAY_WAIT)]) : await p;
      if (seq !== this.seq) return;
      blob = r === "timeout" ? null : r;
    }
    if (seq !== this.seq) return;
    this.seg = i; this.urlTry = 0;
    this.streaming = !blob;
    this.el.src = blob || seg.urls[0];
    try { this.el.load(); } catch {}
    this.applyRate();
    const go = () => {
      if (seq !== this.seq) return;
      try { this.el.currentTime = Math.max(0, off); } catch {}
      this.switching = false;
      this.applyRate();
      bus.emit("audio:loading", false);
      bus.emit("audio:loaded", this.key);
      bus.emit("audio:time", this.currentTime);
      bus.emit("audio:progress", this.currentTime);
      if (this.wantPlay) this.play();
    };
    if (this.el.readyState >= 1) go(); else this.el.addEventListener("loadedmetadata", go, { once: true });
    rlog("info", "audio.source", { key: this.key, seg: i, off: Math.round(off * 100) / 100, pcm: !!blob, play });
  }

  /* load an item (segs = [{urls,start,dur}]) at global position t */
  load(key, segs, t = 0, play = false) {
    this.key = key; this.segs = segs || []; this.seg = -1;
    const i = this.segAt(t);
    this.setSource(i, t - this.segs[i].start, play);
  }
  /* §9.1: remember where Play should start without touching the network now;
     the decode is warmed once the page is idle */
  park(key, segs, t = 0) {
    this.seq++; this.switching = false; this.wantPlay = false;
    try { this.el.pause(); } catch {}
    this.key = key; this.segs = segs || []; this.seg = -1; this.pendingAt = t;
    this.el.removeAttribute("src"); try { this.el.load(); } catch {}
    const idle = window.requestIdleCallback || (f => setTimeout(f, 1200));
    idle(() => { if (this.key === key && this.seg < 0) this.warm(this.segs, this.pendingAt); }, { timeout: 4000 });
    bus.emit("audio:progress", t);
  }
  seek(t) {
    if (!this.segs.length) return;
    t = Math.max(0, Math.min(t, this.duration - 0.05));
    if (this.seg < 0 && !this.switching) { this.pendingAt = t; bus.emit("audio:time", t); bus.emit("audio:progress", t); return; }
    const i = this.segAt(t), off = t - this.segs[i].start;
    const pp = pcm.get(this.segs[i].urls[0]);
    const upgrade = this.streaming && pp && pp.__v;   // a decode finished since we started streaming
    if (i !== this.seg || this.switching || upgrade) { this.setSource(i, off, !this.el.paused || this.wantPlay); return; }
    try { this.el.currentTime = off; } catch {}
    bus.emit("audio:time", t); bus.emit("audio:progress", t);
  }
  play() {
    this.wantPlay = true;
    if (this.switching) return;                       // setSource plays when ready
    if (this.seg < 0 && this.segs.length) { this.setSource(this.segAt(this.pendingAt), this.pendingAt - this.segs[this.segAt(this.pendingAt)].start, true); return; }
    this.applyRate();
    const pr = this.el.play();
    if (pr && pr.catch) pr.catch(e => {
      if (e && e.name === "AbortError") return;
      rlog("warn", "audio.play.reject", { name: e && e.name });
      bus.emit("audio:blocked", e && e.name);
    });
  }
  pause() { this.wantPlay = false; try { this.el.pause(); } catch {} if (this.switching) { this.seq++; this.switching = false; bus.emit("audio:loading", false); bus.emit("audio:pause"); } }

  /* §4.3: decode what comes next — the next segment here, or another item's first */
  prefetchNextSeg() { const n = this.segs[this.seg + 1]; if (n) decodeUrl(n.urls[0]); }
  prefetch(segs) { if (segs && segs[0]) decodeUrl(segs[0].urls[0]); }
  /* warm the decode for a position without loading it (idle-time, §9.1) */
  warm(segs, t = 0) { if (!segs || !segs.length) return; let i = 0; while (i < segs.length - 1 && t >= segs[i + 1].start) i++; decodeUrl(segs[i].urls[0]); }

  onEnded() {
    if (this.seg < this.segs.length - 1) { this.setSource(this.seg + 1, 0, true); return; }   // §4.2
    this.stopTick();
    bus.emit("audio:ended", this.key);
  }
  onError() {
    if (!this.el.getAttribute("src")) return;
    const seg = this.segs[this.seg]; if (!seg) return;
    const at = this.el.currentTime || 0;
    if (!this.streaming) { this.streaming = true; this.el.src = seg.urls[0]; }          // PCM failed → stream
    else if (this.urlTry < seg.urls.length - 1) this.el.src = seg.urls[++this.urlTry];  // mirror failed → origin
    else { rlog("error", "audio.error", { key: this.key, code: this.el.error && this.el.error.code }); bus.emit("audio:error"); return; }
    try { this.el.load(); } catch {}
    this.applyRate();
    this.el.addEventListener("loadedmetadata", () => { try { this.el.currentTime = at; } catch {} if (this.wantPlay) this.play(); }, { once: true });
  }
}

export const player = new Player();
