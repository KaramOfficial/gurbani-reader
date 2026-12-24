/* On-device speech recognition, for browsers whose own SpeechRecognition is
   missing or cannot reach its speech service (Brave strips Chrome's: it
   starts, then ends at once with "network"). Free and private: Whisper runs
   in a worker (asrworker.js), the model comes down once and is cached.

   LocalSR has the shape of SpeechRecognition (lang, continuous, start, stop,
   abort, onstart / onresult / onerror / onend), so Follow me and voice search
   use it unchanged. It hears in phrases: the mic is cut at each pause and the
   phrase comes back as one final result, a second or two after it is said.

   getSR() picks the engine: the browser's own wherever it works. */

import { BUILD } from "./config.js?v=t72";

const NATIVE = window.SpeechRecognition || window.webkitSpeechRecognition;
/* the browser's own engine first, always (Brave on a phone listens fine; Brave
   on a laptop doesn't). Once it has failed on this device, remember that, so
   the next visit goes straight to ours instead of failing first again. */
const KEY = "sr-native-broken";
let nativeBroken = (() => { try { return localStorage.getItem(KEY) === "1"; } catch { return false; } })();
export const srAvailable = !!(NATIVE || (navigator.mediaDevices && window.AudioContext && window.Worker && window.WebAssembly));
export function getSR() { return NATIVE && !nativeBroken ? NATIVE : LocalSR; }
export function isLocalSR() { return getSR() === LocalSR; }
/* a "network" error from the browser's own engine: switch to ours for the
   rest of the visit. Returns true if it switched (the caller then retries). */
export function nativeFailed(err) {
  if (err !== "network" || nativeBroken || !NATIVE) return false;
  nativeBroken = true; try { localStorage.setItem(KEY, "1"); } catch {} return true;
}

/* ---- the worker, shared by every recognizer ---- */
let worker = null, seq = 0;
const pending = new Map(), loadWatchers = new Set();
let loadState = { state: "idle" };
function getWorker() {
  if (worker) return worker;
  worker = new Worker("js/asrworker.js?v=" + BUILD, { type: "module" });
  worker.onmessage = ({ data: m }) => {
    if (m.type === "progress" || m.type === "ready" || m.type === "loaderror") {
      loadState = m.type === "ready" ? { state: "ready" } : m.type === "loaderror" ? { state: "error", msg: m.msg } : { state: "loading", pct: m.pct, cached: !!m.cached };
      loadWatchers.forEach(f => f(loadState));
      if (m.type === "loaderror") { pending.forEach(p => p.rej(new Error(m.msg))); pending.clear(); worker.terminate(); worker = null; }
      return;
    }
    const p = pending.get(m.id); if (!p) return;
    pending.delete(m.id);
    m.type === "text" ? p.res(m.text) : p.rej(new Error(m.msg));
  };
  worker.onerror = e => { loadState = { state: "error", msg: e.message || "worker" }; loadWatchers.forEach(f => f(loadState)); pending.forEach(p => p.rej(new Error("worker"))); pending.clear(); worker = null; };
  worker.postMessage({ type: "load" });
  return worker;
}
export const localState = () => loadState;
export function onLocalLoad(f) { loadWatchers.add(f); f(loadState); return () => loadWatchers.delete(f); }
export function warmLocalSR() { if (isLocalSR()) getWorker(); }
function transcribe(audio, lang) {
  const w = getWorker(), id = ++seq;
  return new Promise((res, rej) => { pending.set(id, { res, rej }); w.postMessage({ type: "run", id, audio, lang }, [audio.buffer]); });
}

/* ---- the mic and the pauses ---- */
const RATE = 16000;
const FRAME = 0.03;            // seconds per level reading
const PAUSE = 0.7;             // this much quiet ends a phrase
const MAX_PHRASE = 12;         // a phrase is cut here even without a pause
const MIN_SPEECH = 0.35;       // shorter than this is a cough, not a phrase
const PRE = 0.3;               // audio kept from before the voice began

class LocalSR {
  constructor() {
    this.lang = "pa-IN"; this.continuous = false; this.interimResults = false; this.maxAlternatives = 1;
    this.onstart = this.onresult = this.onerror = this.onend = null;
    this._on = false; this._idx = 0; this._results = []; this._busy = 0;
  }
  start() {
    if (this._on) throw new Error("already started");
    this._on = true; this._ended = false;
    getWorker();
    this._open().catch(e => {
      const err = e && (e.name === "NotAllowedError" || e.name === "SecurityError") ? "not-allowed" : e && e.name === "NotFoundError" ? "audio-capture" : "audio-capture";
      this._fail(err);
    });
  }
  async _open() {
    const stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true, channelCount: 1 } });
    if (!this._on) { stream.getTracks().forEach(t => t.stop()); return; }
    const ctx = new AudioContext();
    const src = ctx.createMediaStreamSource(stream);
    const node = ctx.createScriptProcessor(4096, 1, 1);   // AudioWorklet needs a separate file per module; this is plenty for 16 kHz phrases
    const ratio = ctx.sampleRate / RATE;
    let floor = 0.005, frame = [], frameLen = Math.round(FRAME * ctx.sampleRate);
    let speech = [], pre = [], quiet = 0, voiced = 0, inPhrase = false;
    const flush = () => {
      const n = speech.reduce((a, c) => a + c.length, 0);
      if (voiced >= MIN_SPEECH) {
        const all = new Float32Array(n); let o = 0; for (const c of speech) { all.set(c, o); o += c.length; }
        this._send(down(all, ratio));
      }
      speech = []; voiced = 0; quiet = 0; inPhrase = false;
    };
    node.onaudioprocess = ev => {
      if (!this._on) return;
      const x = ev.inputBuffer.getChannelData(0);
      for (let i = 0; i < x.length; i += frameLen) {
        const f = x.slice(i, i + frameLen);
        let s = 0; for (let j = 0; j < f.length; j++) s += f[j] * f[j];
        const rms = Math.sqrt(s / f.length), dur = f.length / ctx.sampleRate;
        const loud = rms > Math.max(0.012, floor * 3);
        if (!loud) floor = floor * 0.95 + rms * 0.05;   // the room's own noise
        if (inPhrase) {
          speech.push(f);
          if (loud) { voiced += dur; quiet = 0; } else quiet += dur;
          const len = speech.reduce((a, c) => a + c.length, 0) / ctx.sampleRate;
          if (quiet >= PAUSE || len >= MAX_PHRASE) flush();
        } else {
          pre.push(f);
          let pl = pre.reduce((a, c) => a + c.length, 0);
          while (pl > PRE * ctx.sampleRate) pl -= pre.shift().length;
          if (loud) { inPhrase = true; speech = pre; pre = []; voiced = dur; quiet = 0; }
        }
      }
    };
    src.connect(node); node.connect(ctx.destination);
    this._mic = { stream, ctx, node, src, flush: () => inPhrase && flush() };
    this.onstart && this.onstart(new Event("start"));
  }
  _send(audio) {
    this._busy++;
    transcribe(audio, this.lang).then(text => {
      text = clean(text);
      if (!text || !this._on && this._ended) return;
      const alt = { transcript: text, confidence: 0.8 };
      const res = Object.assign([alt], { isFinal: true });
      this._results.push(res);
      const ev = new Event("result"); ev.resultIndex = this._results.length - 1; ev.results = this._results.slice();
      this.onresult && this.onresult(ev);
      if (!this.continuous) this.stop();
    }, e => { if (this._on) this._fail("network", e.message); })
      .finally(() => { this._busy--; this._maybeEnd(); });
  }
  _fail(error, message) {
    const ev = new Event("error"); ev.error = error; ev.message = message || "";
    this.onerror && this.onerror(ev);
    this.abort();
  }
  _close() {
    const m = this._mic; this._mic = null;
    if (m) { try { m.node.disconnect(); m.src.disconnect(); } catch {} m.stream.getTracks().forEach(t => t.stop()); m.ctx.close().catch(() => {}); }
  }
  stop() { if (!this._on) return; if (this._mic) this._mic.flush(); this._on = false; this._close(); this._maybeEnd(); }
  abort() { if (!this._on && this._ended) return; this._on = false; this._busy = 0; this._close(); this._maybeEnd(); }
  _maybeEnd() {
    if (this._on || this._busy > 0 || this._ended) return;
    this._ended = true;
    this.onend && this.onend(new Event("end"));
  }
}

/* 48 kHz (or whatever the device gives) to Whisper's 16 kHz, averaging */
function down(x, ratio) {
  if (ratio === 1) return x;
  const n = Math.floor(x.length / ratio), out = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    const a = Math.floor(i * ratio), b = Math.min(x.length, Math.floor((i + 1) * ratio));
    let s = 0; for (let j = a; j < b; j++) s += x[j];
    out[i] = s / Math.max(1, b - a);
  }
  return out;
}

/* Whisper writes Punjabi mostly in Latin letters, with marks ("nirvae ūru"),
   now and then in another script, and on noise it can repeat itself. Keep
   Latin and Gurmukhi words, drop the marks and the repeats, and turn Latin
   into Gurmukhi with the search's own transliterator, so the matcher and
   Follow me's tracker get the Gurmukhi they read. */
function clean(text) {
  const words = String(text || "").normalize("NFD").replace(/([a-zA-Z])\p{Mn}+/gu, "$1").replace(/[ʻʼ'`]/g, "")
    .split(/\s+/).map(w => w.replace(/[^a-zA-Z\u0a00-\u0a7f]/g, "")).filter(w => w.length > 0);
  const out = [];
  for (const w of words) { if (out.length >= 2 && out[out.length - 1] === w && out[out.length - 2] === w) continue; out.push(w); }
  if (out.length > 30) out.length = 30;
  const T = window.PanktiTranslit;
  return out.map(w => T && /[a-zA-Z]/.test(w) ? T.translitWord(w.toLowerCase()) : w).join(" ");
}
