/* Audio (§4): one native <audio> element.

   §4.1  The segment's mp3 is fetched whole (≈1 MB per Ang) and handed to the
         element through Media Source Extensions: the browser indexes every
         frame, so a seek lands on the mp3 frame grid. A seek starts one frame
         before the frame that holds the word (pre-roll), so playback starts
         26–52 ms before the word, never after it, and the clock reads true. No decode,
         no WAV, ~1 MB held per segment.
   §4.4  Where MSE can't take mp3 (or an append fails): decode once to PCM
         and play a WAV blob (sample-exact, more memory; built in a worker).
         Where that fails too: stream the mp3 (approximate seeks). Play waits
         up to 2.5 s for its source before streaming.
   §4.2  An item is a list of segments on one global timeline. Positions in
         this API are always global seconds. A segment may be a CLIP of its
         file (from = offset into the file; it ends after dur): a favourites
         folder is clips end to end (§12). The next clip of the same file is
         a jump inside the loaded source (no reload); the clip's end is
         watched on the frame tick, on timeupdate, and by a timer armed for
         the exact end, so it holds with the screen off (no frames then).
   §4.3  The next segment / item is fetched ahead on request (prefetch).
   §4.5  setElementRate() is the one place speed + pitch are set; it runs at
         every point a browser may drop them (a new source resets
         playbackRate), writes only what differs, and a rate we did not ask
         for is corrected; the 1× settle runs only at a start. */

import { rlog, bus } from "./util.js?v=t43";

const KEEP = 3;                 // fetched segments held (current, next, one spare)
const PLAY_WAIT = 2500;         // §4.4

/* ---------- bytes ---------- */
const files = new Map();        // url -> Promise<ArrayBuffer | null>
function bytes(url) {
  if (files.has(url)) { const p = files.get(url); files.delete(url); files.set(url, p); return p; }
  const p = fetch(url).then(r => { if (!r.ok) throw new Error("HTTP " + r.status); return r.arrayBuffer(); })
    .catch(e => { rlog("warn", "audio.fetch.fail", { url, err: String(e && e.message || e) }); files.delete(url); return null; });
  files.set(url, p);
  while (files.size > KEEP) files.delete(files.keys().next().value);
  return p;
}

/* ---------- MSE (§4.1) ---------- */
const MS = window.ManagedMediaSource || window.MediaSource;
let mseOk = !!(MS && MS.isTypeSupported && MS.isTypeSupported("audio/mpeg"));

/* the frame grid from the first frame header + the encoder delay in its
   LAME / Lavc tag. Element time = dataset time once timestampOffset = -lead
   (measured: lead = encoder delay + 14 samples in Chromium). */
function gridOf(ab) {
  const b = new Uint8Array(ab, 0, Math.min(ab.byteLength, 16384));
  let p = 0;
  if (b[0] === 0x49 && b[1] === 0x44 && b[2] === 0x33) p = 10 + ((b[6] << 21) | (b[7] << 14) | (b[8] << 7) | b[9]);
  while (p < b.length - 4 && !(b[p] === 0xff && (b[p + 1] & 0xe0) === 0xe0)) p++;
  const ver = (b[p + 1] >> 3) & 3, sri = (b[p + 2] >> 2) & 3;
  const base = [44100, 48000, 32000][sri] || 44100;
  const sr = ver === 3 ? base : ver === 2 ? base / 2 : base / 4;
  const spf = ver === 3 ? 1152 : 576;
  let delay = 576;
  for (let i = p; i < Math.min(b.length - 24, p + 400); i++) {
    if ((b[i] === 0x4c && b[i + 1] === 0x41 && b[i + 2] === 0x4d && b[i + 3] === 0x45) || (b[i] === 0x4c && b[i + 1] === 0x61 && b[i + 2] === 0x76)) {
      delay = (b[i + 21] << 4) | (b[i + 22] >> 4); break;
    }
  }
  return { frame: spf / sr, lead: (delay + 14) / sr };
}
/* a fresh MediaSource with the whole file appended */
function mseSource(ab, grid) {
  const ms = new MS();
  const url = URL.createObjectURL(ms);
  const ready = new Promise((res, rej) => {
    ms.addEventListener("sourceopen", () => {
      URL.revokeObjectURL(url);
      try {
        const sb = ms.addSourceBuffer("audio/mpeg");
        sb.mode = "sequence";
        sb.timestampOffset = -grid.lead;
        sb.addEventListener("updateend", () => { try { ms.endOfStream(); } catch {} res(); }, { once: true });
        sb.addEventListener("error", () => rej(new Error("append")), { once: true });
        sb.appendBuffer(ab);
      } catch (e) { rej(e); }
    }, { once: true });
  });
  return { url, ready };
}
/* §4.1 start one frame before the frame that contains t: an mp3 frame can
   borrow bits from the one before it (the bit reservoir), so the first frame
   after a seek may not decode — that frame is the pre-roll, never the word */
function snap(t, grid) {
  if (!grid) return t;
  const k = Math.floor((t + grid.lead) / grid.frame + 1e-6) - 1;
  return Math.max(0, k * grid.frame - grid.lead - 1e-4);
}

/* ---------- PCM fallback (§4.4) ---------- */
const canDecode = !!(window.OfflineAudioContext || window.webkitOfflineAudioContext);
const pcm = new Map();          // url -> Promise<blob url | null>
let queue = Promise.resolve();  // one decode at a time keeps the memory peak flat
function decodeBuffer(ab) {
  const Off = window.OfflineAudioContext || window.webkitOfflineAudioContext;
  const ctx = new Off(1, 1, 22050);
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
function wavBlob(buf) {
  const copy = i => { const a = new Float32Array(buf.length); buf.copyFromChannel(a, i); return a; };
  const c0 = copy(0), c1 = buf.numberOfChannels > 1 ? copy(1) : null, sr = buf.sampleRate;
  if (worker === null) {
    try {
      const src = wavFromFloat.toString() + ";onmessage=e=>{const d=e.data;postMessage({id:d.id,blob:wavFromFloat(d.c0,d.c1,d.sr)})}";
      worker = new Worker(URL.createObjectURL(new Blob([src], { type: "text/javascript" })));
      worker.onmessage = e => { const w = waiting.get(e.data.id); if (w) { waiting.delete(e.data.id); w(e.data.blob); } };
      worker.onerror = () => { worker = false; waiting.forEach(w => w(null)); waiting.clear(); };
    } catch { worker = false; }
  }
  if (!worker) return Promise.resolve(wavFromFloat(c0, c1, sr));
  return new Promise(res => {
    const id = ++wseq;
    waiting.set(id, b => res(b || wavFromFloat(c0, c1, sr)));
    worker.postMessage({ id, c0, c1, sr }, c1 ? [c0.buffer, c1.buffer] : [c0.buffer]);
  });
}
export function decodeUrl(url) {
  if (!canDecode) return Promise.resolve(null);
  if (pcm.has(url)) return pcm.get(url);
  const p = (queue = queue.catch(() => {}).then(async () => {
    const ab = await bytes(url); if (!ab) return null;
    const buf = await decodeBuffer(ab.slice(0));
    return URL.createObjectURL(await wavBlob(buf));
  })).catch(e => { rlog("warn", "audio.decode.fail", { url, err: String(e && e.message || e) }); pcm.delete(url); return null; });
  pcm.set(url, p);
  while (pcm.size > 2) {
    const [old, op] = pcm.entries().next().value;
    pcm.delete(old);
    op.then(b => { if (b && player.el.src !== b) URL.revokeObjectURL(b); });
  }
  return p;
}

/* a playable source for one mp3: { kind: "mse", ab, grid } | { kind: "pcm", src } | null */
function prepare(url) {
  const p = mseOk
    ? bytes(url).then(ab => ab ? { kind: "mse", ab, grid: gridOf(ab) } : null)
    : decodeUrl(url).then(src => src ? { kind: "pcm", src } : null);
  p.then(v => { p.__v = v; });                    // settled value, readable synchronously
  return p;
}
const prepared = new Map();     // url -> the prepare() promise (kept with the bytes)
function source(url) {
  let p = prepared.get(url);
  if (!p || (p.__v === null)) { p = prepare(url); prepared.set(url, p); }
  while (prepared.size > KEEP) prepared.delete(prepared.keys().next().value);
  return p;
}

/* §4.5 the one place an element's speed + pitch are set (the self-check uses it too) */
/* It writes only what differs: every write reaches the browser's
   time-stretcher, and touching it mid-play (even with the same value) can
   restart its window, which is heard as a click at high speeds. */
export function setElementRate(a, r) {
  try { if (a.preservesPitch !== true) a.preservesPitch = true; } catch {}
  try { if ("webkitPreservesPitch" in a && a.webkitPreservesPitch !== true) a.webkitPreservesPitch = true; if ("mozPreservesPitch" in a && a.mozPreservesPitch !== true) a.mozPreservesPitch = true; } catch {}
  try { if (a.defaultPlaybackRate !== r) a.defaultPlaybackRate = r; if (a.playbackRate !== r) a.playbackRate = r; } catch {}
}
/* §4.5 once playback is running, change the speed again (1× for 60 ms, then
   the chosen speed). Kiwi on Android raised the pitch when 1.5× was set before
   playback began, but kept it natural when the speed changed during playback;
   this turns every start into the case that works. Only a START gets it (play
   from pause, a new source): "playing" also fires after every seek, clip jump
   and buffering hiccup, and a speed dip there is a pop in the middle of the
   reading. */
export function settleRate(a, r, reapply) {
  if (r === 1 || a.paused) return;
  try { a.playbackRate = 1; } catch {}
  setTimeout(reapply, 60);
}
export { wavFromFloat, gridOf, snap, mseSource, decodeBuffer };
export const usesMse = () => mseOk;
const timeout = ms => new Promise(r => setTimeout(() => r("timeout"), ms));

/* ---------- the player ---------- */
class Player {
  constructor() {
    const a = new Audio();
    a.preload = "auto";
    try { a.disableRemotePlayback = true; } catch {}   // required by ManagedMediaSource
    this.el = a;
    this.key = null; this.segs = []; this.seg = -1;
    this.kind = null;           // "mse" | "pcm" | "stream"
    this.grid = null;           // frame grid of the current mse source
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
    const s = this.segs[this.seg];
    return s.start + Math.max(0, (this.el.currentTime || 0) - (s.from || 0));   // a clip's pre-roll reads as its start
  }
  get duration() { const L = this.segs[this.segs.length - 1]; return L ? L.start + L.dur : 0; }
  get exact() { return this.kind === "mse" || this.kind === "pcm"; }

  wire() {
    const el = this.el;
    el.addEventListener("loadedmetadata", () => this.applyRate());
    el.addEventListener("play", () => { this.needSettle = true; this.applyRate(); this.startTick(); bus.emit("audio:play"); });
    el.addEventListener("playing", () => {
      this.applyRate();
      if (!this.needSettle) return;                      // a seek, clip jump or rebuffer: leave the stretcher alone
      this.needSettle = false;
      this.rcT = Date.now();                             // the brief 1× is ours: the ratechange guard leaves it
      settleRate(el, this.override || this.rate, () => { this.rcT = Date.now(); this.applyRate(); });
    });
    el.addEventListener("waiting", () => { if (!el.paused && !this.switching) rlog("info", "audio.waiting", { t: +(el.currentTime || 0).toFixed(2), rate: el.playbackRate }); });
    el.addEventListener("ratechange", () => {          // a rate we did not ask for (once per 0.5 s, so a clamping browser can't loop)
      const r = this.override || this.rate;
      if (Math.abs(el.playbackRate - r) > 0.001 && Date.now() - (this.rcT || 0) > 500) { this.rcT = Date.now(); this.applyRate(); }
    });
    el.addEventListener("pause", () => { clearTimeout(this.clipT); if (this.switching) return; this.stopTick(); bus.emit("audio:pause"); });
    el.addEventListener("timeupdate", () => { if (this.switching) return; if (this.clipCheck()) return; bus.emit("audio:progress", this.currentTime); });
    ["playing", "seeked", "ratechange"].forEach(ev => el.addEventListener(ev, () => this.armClip()));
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
    if (this.clipCheck()) return;
    bus.emit("audio:time", this.currentTime);
    this.raf = requestAnimationFrame(this.tick);
  }

  /* §4.2 clips: true when the current clip has run out (and was handled) */
  clipEnd() { const s = this.segs[this.seg]; return s && s.from != null ? s.from + s.dur : null; }
  clipCheck() {
    const end = this.clipEnd();
    if (end == null || this.switching || this.el.paused) return false;
    if ((this.el.currentTime || 0) < end - 0.015) return false;
    this.nextSeg();
    return true;
  }
  armClip() {
    clearTimeout(this.clipT);
    const end = this.clipEnd();
    if (end == null || this.el.paused || this.switching) return;
    const left = (end - (this.el.currentTime || 0)) / (this.el.playbackRate || 1);
    this.clipT = setTimeout(() => { if (!this.clipCheck()) this.armClip(); }, Math.max(0, left * 1000 - 8));
  }
  /* on to the next segment: a jump inside the loaded file when it is the same
     file. After the last one an item that loops (§12.6) goes on to its first */
  get loops() { return !!(this.loopFn && this.key && this.loopFn(this.key)); }
  nextIndex() { return this.seg + 1 < this.segs.length ? this.seg + 1 : this.loops && this.segs.length ? 0 : -1; }
  nextSeg() {
    clearTimeout(this.clipT);
    const i = this.nextIndex(), n = this.segs[i];
    if (!n) { this.atEnd = true; try { this.el.pause(); } catch {} this.stopTick(); bus.emit("audio:ended", this.key); return; }
    const cur = this.segs[this.seg];
    if (cur && n.urls[0] === cur.urls[0] && this.kind) {
      this.seg = i;
      const at = (n.from || 0);
      if (Math.abs((this.el.currentTime || 0) - at) > 0.06) { try { this.el.currentTime = snap(at, this.grid); } catch {} }
      if (this.el.paused) this.play();             // the file had played to its end
      this.armClip();
      bus.emit("audio:time", this.currentTime);
      return;
    }
    this.runOn = true;
    this.setSource(i, 0, true);
  }

  segAt(t) {
    const S = this.segs; let i = 0;
    while (i < S.length - 1 && t >= S[i + 1].start) i++;
    return i;
  }

  /* point the element at segment i, offset in seconds, optionally playing */
  async setSource(i, off, play) {
    this.needSettle = true;                              // a new source is a start (§4.5)
    const seq = ++this.seq;
    const seg = this.segs[i]; if (!seg) return;
    this.switching = true; this.pendingAt = seg.start + off; this.wantPlay = play;
    try { this.el.pause(); } catch {}
    bus.emit("audio:loading", true);
    const p = source(seg.urls[0]);
    let s = p.__v;
    if (s === undefined) {
      const r = play ? await Promise.race([p, timeout(PLAY_WAIT)]) : await p;
      if (seq !== this.seq) return;
      s = r === "timeout" ? null : r;
    }
    if (seq !== this.seq) return;
    this.seg = i; this.urlTry = 0; this.grid = null;
    let ready = null;
    if (s && s.kind === "mse") {
      const m = mseSource(s.ab, s.grid);
      this.kind = "mse"; this.grid = s.grid; this.el.src = m.url; ready = m.ready;
    } else if (s && s.kind === "pcm") { this.kind = "pcm"; this.el.src = s.src; }
    else { this.kind = "stream"; this.el.src = seg.urls[0]; }
    try { this.el.load(); } catch {}
    this.applyRate();
    const go = () => {
      if (seq !== this.seq) return;
      try { this.el.currentTime = snap((seg.from || 0) + off, this.grid); } catch {}
      this.switching = false;
      this.applyRate();
      bus.emit("audio:loading", false);
      bus.emit("audio:loaded", this.key, this.runOn); this.runOn = false;
      bus.emit("audio:time", this.currentTime);
      bus.emit("audio:progress", this.currentTime);
      if (this.wantPlay) this.play();
    };
    const meta = new Promise(r => { if (this.el.readyState >= 1) r(); else this.el.addEventListener("loadedmetadata", r, { once: true }); });
    if (ready) {
      ready.then(() => meta).then(go).catch(e => {      // MSE refused this file: decode from now on (§4.4)
        if (seq !== this.seq) return;
        rlog("warn", "audio.mse.fail", { err: String(e && e.message || e) });
        mseOk = false; prepared.clear();
        this.setSource(i, off, this.wantPlay);
      });
    } else meta.then(go);
    rlog("info", "audio.source", { key: this.key, seg: i, off: Math.round(off * 100) / 100, kind: this.kind, play });
  }

  /* load an item (segs = [{urls,start,dur}]) at global position t */
  /* runOn: the audio ran on by itself (next segment, next page), so the
     page should glide on with it — not be re-placed like a fresh start */
  load(key, segs, t = 0, play = false, { runOn = false } = {}) {
    this.runOn = runOn;
    this.key = key; this.segs = segs || []; this.seg = -1;
    const i = this.segAt(t);
    this.setSource(i, t - this.segs[i].start, play);
  }
  /* §9.1: remember where Play should start without loading the element;
     the file is fetched once the page is idle */
  park(key, segs, t = 0) {
    this.seq++; this.switching = false; this.wantPlay = false;
    try { this.el.pause(); } catch {}
    this.key = key; this.segs = segs || []; this.seg = -1; this.pendingAt = t; this.kind = null;
    this.el.removeAttribute("src"); try { this.el.load(); } catch {}
    const idle = window.requestIdleCallback || (f => setTimeout(f, 1200));
    idle(() => { if (this.key === key && this.seg < 0) this.warm(this.segs, this.pendingAt); }, { timeout: 4000 });
    bus.emit("audio:progress", t);
  }
  seek(t) {
    this.runOn = false;
    if (!this.segs.length) return;
    t = Math.max(0, Math.min(t, this.duration - 0.05));
    if (this.seg < 0 && !this.switching) { this.pendingAt = t; bus.emit("audio:time", t); bus.emit("audio:progress", t); return; }
    const i = this.segAt(t), off = t - this.segs[i].start;
    const pp = prepared.get(this.segs[i].urls[0]);
    const upgrade = this.kind === "stream" && pp && pp.__v;   // its source became ready since we started streaming
    if (i !== this.seg) {                              // another clip of the same loaded file: jump, no reload
      const cur = this.segs[this.seg];
      if (!this.switching && !upgrade && cur && this.segs[i].urls[0] === cur.urls[0] && this.kind) {
        this.seg = i;
        try { this.el.currentTime = snap((this.segs[i].from || 0) + off, this.grid); } catch {}
        this.armClip(); bus.emit("audio:time", this.currentTime); bus.emit("audio:progress", this.currentTime);
        return;
      }
    }
    if (i !== this.seg || this.switching || upgrade) { this.setSource(i, off, !this.el.paused || this.wantPlay); return; }
    try { this.el.currentTime = snap((this.segs[i].from || 0) + off, this.grid); } catch {}
    bus.emit("audio:time", this.currentTime); bus.emit("audio:progress", this.currentTime);
  }
  play() {
    this.wantPlay = true; this.atEnd = false;
    if (this.switching) return;                       // setSource plays when ready
    if (this.seg < 0 && this.segs.length) { const i = this.segAt(this.pendingAt); this.setSource(i, this.pendingAt - this.segs[i].start, true); return; }
    this.applyRate();
    const pr = this.el.play();
    if (pr && pr.catch) pr.catch(e => {
      if (e && e.name === "AbortError") return;
      rlog("warn", "audio.play.reject", { name: e && e.name });
      bus.emit("audio:blocked", e && e.name);
    });
  }
  pause() { this.wantPlay = false; try { this.el.pause(); } catch {} if (this.switching) { this.seq++; this.switching = false; bus.emit("audio:loading", false); bus.emit("audio:pause"); } }

  /* §4.3: fetch what comes next — the next segment here, or another item's first */
  prefetchNextSeg() { const n = this.segs[this.nextIndex()]; if (n) source(n.urls[0]); }
  prefetch(segs) { if (segs && segs[0]) source(segs[0].urls[0]); }
  warm(segs, t = 0) { if (!segs || !segs.length) return; let i = 0; while (i < segs.length - 1 && t >= segs[i + 1].start) i++; source(segs[i].urls[0]); }

  onEnded() {
    if (this.atEnd) { this.atEnd = false; return; }                                        // a last clip already ended it
    if (this.nextIndex() >= 0) { this.nextSeg(); return; }   // §4.2, §12.6
    this.stopTick();
    bus.emit("audio:ended", this.key);
  }
  onError() {
    if (!this.el.getAttribute("src")) return;
    const seg = this.segs[this.seg]; if (!seg) return;
    const at = this.el.currentTime || 0;
    if (this.kind !== "stream") { this.kind = "stream"; this.grid = null; this.el.src = seg.urls[0]; }   // mse / pcm failed → stream
    else if (this.urlTry < seg.urls.length - 1) this.el.src = seg.urls[++this.urlTry];                   // mirror failed → origin
    else { rlog("error", "audio.error", { key: this.key, code: this.el.error && this.el.error.code }); bus.emit("audio:error"); return; }
    try { this.el.load(); } catch {}
    this.applyRate();
    this.el.addEventListener("loadedmetadata", () => { try { this.el.currentTime = at; } catch {} if (this.wantPlay) this.play(); }, { once: true });
  }
}

export const player = new Player();
