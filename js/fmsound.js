/* The reader's own voice, recorded beside what the speech service hears (§13.14,
   from t105). Only for the one reading the Menu's switch was turned on for. It
   answers whether this device can give the page the sound while the service
   listens, which some phones refuse: a level goes to the Follow me log four times
   a second, and the recording's own times are the log's clock.

   Following comes first. When words stop coming while a voice is loud in the
   recording, or the recording is silence, the recording ends and the service
   keeps the mic. Kept on this device, in pieces of a few seconds, until it is
   cleared or the next one is made; handed over only by the log row's Send. */

import { ls, bus } from "./util.js?v=t124";
import { flog } from "./fmlog.js?v=t124";

const DB = "fm-sound", META = "fm-sound-v1", PIECE_MS = 4000, MOST_MS = 90 * 60000, BITS = 24000;
const SILENT = -95, SILENT_S = 8, STARVED_S = 15;      // dB; s of nothing but silence; s without a word while a voice is heard
let armed = false, run = null;
export const soundCan = () => !!(window.MediaRecorder && window.indexedDB && navigator.mediaDevices && navigator.mediaDevices.getUserMedia);
export const soundArmed = () => armed;
export function armSound(v) { armed = !!v; }
export const soundMeta = () => ls.get(META, null);

const open = () => new Promise((ok, no) => { const r = indexedDB.open(DB, 1); r.onupgradeneeded = () => r.result.createObjectStore("p"); r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error); });
async function store(mode, f) { const db = await open(); try { return await new Promise((ok, no) => { const t = db.transaction("p", mode), q = f(t.objectStore("p")); t.oncomplete = () => ok(q && q.result); t.onerror = t.onabort = () => no(t.error); }); } finally { db.close(); } }
/* t0: only the recording begun then, not one made since */
export async function clearSound(t0) { const m = soundMeta(); if (t0 && (!m || m.t0 !== t0)) return; ls.set(META, null); await store("readwrite", s => s.clear()).catch(() => {}); }
/* the recording as a file, or null */
export async function soundFile() {
  const m = soundMeta(); if (!m || !m.pieces) return null;
  const all = await store("readonly", s => s.getAll()).catch(() => null); if (!all || !all.length) return null;
  const type = m.type.split(";")[0]; return new File(all, "follow-me-sound-" + m.day + (/mp4/.test(type) ? ".m4a" : ".weba"), { type });
}

/* Follow me is on and the service is listening. restart: gives the mic back to the service */
export async function soundBegin(restart) {
  if (!armed || run || !soundCan()) return; armed = false; const me = run = { words: 0, wordAt: Date.now(), n: 0, bytes: 0, L: [], loud: 0, all: 0, restart };
  try {
    me.stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false, channelCount: 1 } });
    if (run !== me) { me.stream.getTracks().forEach(t => t.stop()); return; }
    await clearSound(); if (run !== me) { me.stream.getTracks().forEach(t => t.stop()); return; }
    const type = ["audio/mp4;codecs=mp4a.40.2", "audio/webm;codecs=opus", ""].find(t => !t || MediaRecorder.isTypeSupported(t)), r = me.rec = new MediaRecorder(me.stream, { ...(type ? { mimeType: type } : {}), audioBitsPerSecond: BITS });
    r.ondataavailable = e => { if (!e.data || !e.data.size) return; const n = me.n++; me.bytes += e.data.size; me.saving = store("readwrite", s => s.put(e.data, n)).then(() => meta(me), err => flog("sound.error", { err: String(err) })); };
    r.onstart = () => { me.t0 = Date.now(); const s = me.stream.getAudioTracks()[0].getSettings(); flog("sound.start", { type: r.mimeType, rate: s.sampleRate }); };
    r.start(PIECE_MS); me.wordAt = Date.now();
    try { const c = me.ctx = new (window.AudioContext || window.webkitAudioContext)(), a = c.createAnalyser(); a.fftSize = 2048; c.createMediaStreamSource(me.stream).connect(a); c.resume && c.resume(); me.buf = new Float32Array(2048); me.an = a; } catch {}
    me.tick = setInterval(() => listen(me), 250);
  } catch (e) { flog("sound.error", { err: String(e && e.name || e) }); if (run === me) finish(me, "none"); }
}
const dayOf = t => { const d = new Date(t), p = n => String(n).padStart(2, "0"); return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`; };
function meta(me, said) { if (me.t0) ls.set(META, { t0: me.t0, day: dayOf(me.t0), type: me.rec.mimeType || "audio/webm", pieces: me.n, bytes: me.bytes, secs: Math.round(((me.t1 || Date.now()) - me.t0) / 1000), said: said || null }); }
function listen(me) {
  if (!me.t0) return; let db = null;
  if (me.an && me.ctx.state === "running") { me.an.getFloatTimeDomainData(me.buf); let s = 0; for (const x of me.buf) s += x * x; db = Math.max(-120, Math.round(10 * Math.log10(s / me.buf.length + 1e-12))); }
  me.L.push(db); if (db != null) { me.all++; if (db > SILENT) me.loud++; } if (me.L.length % 8 === 0) flog("sound", { l: me.L.slice(-8) });
  if (me.L.length % 4) return; const now = Date.now(), last = s => me.L.slice(-4 * s).filter(x => x != null);
  if (now - me.t0 > MOST_MS) { finish(me, "long"); return; }
  const q = last(SILENT_S); if (q.length >= 4 * SILENT_S && q.every(x => x <= SILENT)) { finish(me, "silent"); return; }
  const w = last(STARVED_S), top = Math.max(...w), low = Math.min(...w);
  if (now - me.wordAt > STARVED_S * 1000 && w.length >= 4 * STARVED_S && top > -55 && top - low > 12 && w.filter(x => x > top - 15).length > w.length * 0.4) finish(me, "starved");
}
/* the service sent words */
export function soundWord() { if (run) { run.wordAt = Date.now(); if (run.t0) run.words++; } }
export function soundEnd() { if (run) finish(run, "end"); }
async function finish(me, why) {
  if (run !== me) return; run = null; clearInterval(me.tick); me.t1 = Date.now(); const r = me.rec;
  if (r && r.state !== "inactive") await new Promise(ok => { r.onstop = ok; setTimeout(ok, 1500); try { r.stop(); } catch { ok(); } });
  if (me.stream) me.stream.getTracks().forEach(t => t.stop()); if (me.ctx) me.ctx.close().catch(() => {}); await me.saving;
  const sound = me.all ? me.loud / me.all > 0.5 : me.bytes > 0, words = me.words >= 5 && why !== "starved", secs = me.t0 ? Math.round((me.t1 - me.t0) / 1000) : 0;
  const said = !me.t0 ? "This phone wouldn't record while Follow me listens." : sound && words ? "Sound and words both worked." : words ? "The words came, but the recording is silent." : sound ? "The sound was recorded, but the words stopped." : "Neither the sound nor the words came.";
  flog("sound.end", { why, secs, words: me.words, sound: me.all ? +(me.loud / me.all).toFixed(2) : null, bytes: me.bytes, pieces: me.n }); meta(me, said);
  bus.emit("toast", said + (why === "starved" || why === "silent" ? " Recording is off, Follow me goes on." : me.n && sound ? " Send it from the Menu, Follow me log." : ""));
  if (why === "starved" && me.restart) me.restart();
}
