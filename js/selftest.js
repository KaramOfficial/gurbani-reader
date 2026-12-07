/* Built-in self-check (§11.4): open the app with ?selftest.
   The first checks run at once; the audio checks need a tap (a browser only
   plays sound after a gesture) and measure what really comes out of the
   speaker path on this device. */

import { getItem, angKey, baniKey, buildFav } from "./data.js?v=t45";
import { favRange } from "./engine.js?v=t45";
import { decodeUrl, setElementRate, wavFromFloat, gridOf, snap, mseSource, usesMse, player } from "./audio.js?v=t45";
import { flushPlace, favById, REVIEW, renameFolder, removeFolder, settings } from "./store.js?v=t45";
import { stream } from "./stream.js?v=t45";
import { nextTap, TAP_GAP, islandShown, paHTML } from "./util.js?v=t45";
import { FONT_SIZES } from "./config.js?v=t45";
import { screenKeptOn, screenLockError } from "./ui.js?v=t45";

export async function runSelfTest() {
  const out = [];
  const box = document.createElement("div"); box.id = "selftest"; document.body.appendChild(box);
  const res = document.createElement("div"); box.appendChild(res);
  let tail = "";
  const paint = () => { res.innerHTML = "<div><b>Self-check</b></div>" + out.map(([ok, n, d]) => `<div><b class="${ok ? "ok" : "bad"}">${ok ? "PASS" : "FAIL"}</b> ${n}${d ? " — " + d : ""}</div>`).join("") + tail; };
  const check = async (name, fn) => {
    try { const r = await fn(); out.push([true, name, r || ""]); }
    catch (e) { out.push([false, name, String(e && e.message || e)]); }
    paint();
  };
  const summary = () => { const n = out.filter(r => !r[0]).length; tail = `<div style="margin-top:6px">${n ? n + " failed" : "All passed"}</div>`; paint(); };

  await check("§2.1 Ang data loads from the slim files", async () => {
    const a = await getItem(angKey(1)), b = await getItem(angKey(1430));
    assert(a.lines.length > 10 && b.lines.length > 5, "too few lines");
    return a.lines.length + " + " + b.lines.length + " lines";
  });
  await check("§1.5 headers recognised from their words", async () => {
    const at = async (ang, i) => (await getItem(angKey(ang))).lines[i];
    const want = [[83, 13, true, "ਪਉੜੀ"], [83, 8, true, "ਮਃ ੩"], [323, 40, true, "ਗਉੜੀ ਕਬੀਰ ਜੀ"], [508, 22, true, "ਗੂਜਰੀ ਕੀ ਵਾਰ"],
                  [225, 26, false, "ਦਰ ਘਰ ਮਹਲਾ"], [379, 25, false, "ਗ੍ਰਿਹੁ ਮੰਦਰ ਮਹਲਾ"], [263, 6, false, "ਪੂਰਨ ਆਸਾ"]];
    for (const [ang, i, h, what] of want) { const l = await at(ang, i); assert(!!l.hdr === h, `Ang ${ang}: "${what}" should ${h ? "" : "not "}be a header`); }
    return want.length + " known lines";
  });
  await check("§1.3 vishraam words coloured, symbols hidden", async () => {
    const it = await getItem(angKey(2));
    assert(it.lines.some(l => /;/.test(l.text)), "no marks in data");
    const n = document.querySelectorAll("#stream .w.large-pause, #stream .w.medium-pause, #stream .w.small-pause").length;
    assert(n > 0, "no coloured words on screen");
    const lines = [...document.querySelectorAll("#stream p.line")].map(p => p.textContent).join(" ");
    assert(!/[;,.](\s|$)/.test(lines), "a mark is visible");
    return n + " coloured words";
  });
  await check("§1.6 subscript numerals drawn in Gurmukhi, not boxes", async () => {
    const l = (await getItem(angKey(247))).lines.find(x => /ਗਉੜੀ₁ ਛੰਤ/.test(x.text));
    assert(l, "Ang 247 heading with ₁ not found in data");
    const html = paHTML(l.text);
    assert(/<sub class="sb">੧<\/sub>/.test(html) && !/[₀-₉]/.test(html), "drawn as " + html);
    const shown = document.querySelector("#stream") ? document.querySelector("#stream").textContent : "";
    assert(!/[₀-₉]/.test(shown), "a raw subscript numeral is on screen");
    return "ਗਉੜੀ₁ → ਗਉੜੀ੧ (small)";
  });
  await check("§4.1 audio source on this browser", async () => {
    const it = await getItem(angKey(1));
    const ab = await (await fetch(it.segs[0].urls[0])).arrayBuffer();
    if (usesMse()) {
      const a = new Audio(), m = mseSource(ab, gridOf(ab)); a.src = m.url; await m.ready;
      await new Promise(r => { if (a.readyState >= 1) r(); else a.onloadedmetadata = r; });
      assert(Math.abs(a.duration - it.duration) < 1, "duration " + a.duration.toFixed(1) + " vs " + it.duration);
      return "Media Source (mp3, " + Math.round(ab.byteLength / 1024) + " KB, frame-snapped)";
    }
    assert(await decodeUrl(it.segs[0].urls[0]), "decode failed — would stream (approximate)");
    return "decoded PCM (no mp3 Media Source here)";
  });
  await check("§4.7 the screen stays on while the reader is open", async () => {
    if (!("wakeLock" in navigator)) return "this browser has no Wake Lock (the screen follows its own timeout)";
    if (document.visibilityState !== "visible") return "page not on screen now: the lock is taken on return";
    for (let i = 0; i < 10 && !screenKeptOn(); i++) await new Promise(r => setTimeout(r, 100));
    if (screenKeptOn()) return "held, " + (player.paused ? "paused" : "playing");
    return screenLockError() === "NotAllowedError" ? "this browser denies Wake Lock (asked again on each touch)" : "not granted yet: taken on the next touch";
  });
  await check("§7.2 double and triple taps belong to the reader", () => {
    assert(getComputedStyle(document.documentElement).touchAction === "manipulation", "browser double-tap zoom is not off");
    const run = (...taps) => taps.reduce((r, [x, y, idx, wi, dt]) => nextTap(r, { key: "a:1", idx, wi, x, y }, r.t + dt), { n: 0, t: 0 });
    let r = run([100, 300, 4, 2, 0], [104, 302, 4, 2, 180]);
    assert(r.n === 2, "a plain double-tap was not counted");
    r = run([100, 300, 4, 2, 0], [108, 326, 5, 0, 200], [96, 318, 5, 1, 220]);
    assert(r.n === 3 && r.idx === 4 && r.wi === 2, "a triple-tap drifting onto the next line lost its word");
    r = run([100, 300, 4, 2, 0], [100, 300, 4, 2, TAP_GAP + 50]);
    assert(r.n === 1, "slow taps were counted as a double-tap");
    r = run([100, 300, 4, 2, 0], [100, 420, 9, 0, 150]);
    assert(r.n === 1 && r.idx === 9, "taps far apart were counted as a double-tap");
    return "zoom off; 2, 3, slow and far taps counted right";
  });
  await check("§7.4 the island shows only when called", () => {
    const base = { calm: true, barsHidden: true, need: true, hasHead: true, called: false };
    assert(!islandShown(base), "pinned on while reading by hand away from the spoken line");
    assert(islandShown({ ...base, called: true }), "not shown when Recenter is first needed or a tap calls it");
    assert(islandShown({ ...base, barsHidden: false }), "not shown with the bars");
    assert(!islandShown({ ...base, called: true, calm: false }), "shown over a sheet or the cluster");
    assert(!islandShown({ ...base, need: false, called: true }), "shown with the bars away and nothing to recenter");
    return "hand-reading, called, with bars, behind sheets: all right";
  });
  await check("§3.4 no line is wider than the screen, even at the largest text", async () => {
    const root = document.documentElement, was = root.style.getPropertyValue("--reader-fs");
    const frame = () => new Promise(r => { requestAnimationFrame(() => requestAnimationFrame(r)); setTimeout(r, 120); }); // a background tab pauses frames
    root.style.setProperty("--reader-fs", Math.max(...FONT_SIZES) + "px"); await frame();
    try {
      const W = root.clientWidth;
      // the dataset's worst case: its widest word, glued to a long verse number
      const real = document.querySelector("#stream p.line"), probe = real && real.cloneNode(false);
      if (probe) { probe.innerHTML = '<span class="w">ਮਿਲਾਵਣਹਾਰੀਆ</span> <span class="w">ਨਿਰਗੁਣਿਆਰਿਆ</span>&nbsp;<span class="w num">॥੨॥<wbr>੨੨॥<wbr>੧੦੦॥</span>'; probe.removeAttribute("data-i"); probe.dataset.probe = "1"; real.before(probe); }
      await frame();
      const bad = [...document.querySelectorAll("#stream .w, #stream .p")].find(e => e.getBoundingClientRect().right > W + 0.5);
      assert(!bad, `"${bad && bad.textContent}" runs past the edge at ${Math.max(...FONT_SIZES)} px`);
      assert(window.innerWidth <= W + 0.5, "the page grew wider than the screen");
      return document.querySelectorAll("#stream .w, #stream .p").length + " words fit at " + Math.max(...FONT_SIZES) + " px, worst case included";
    } finally { document.querySelectorAll("#stream [data-probe]").forEach(p => p.remove()); if (was) root.style.setProperty("--reader-fs", was); else root.style.removeProperty("--reader-fs"); }
  });
  await check("§12.1 a favourites folder plays its panktis as one track", async () => {
    const keys = [angKey(225), angKey(226), baniKey("japji")];
    const items = {}; for (const k of keys) items[k] = await getItem(k);
    const folder = { id: "selftest", name: "t", items: [
      { id: "e1", parts: [{ key: keys[0], from: 55, to: 55 }, { key: keys[1], from: 0, to: 1 }] },
      { id: "e2", parts: [{ key: keys[2], from: 5, to: 6 }] },
      { id: "e3", parts: [{ key: keys[0], from: 3, to: 3 }] }] };
    const f = buildFav(folder, items);
    assert(f.lines.length === 6, f.lines.length + " lines, want 6");
    let t = 0;
    f.segs.forEach((sg, i) => { assert(Math.abs(sg.start - t) < 0.002, "gap before clip " + i); t += sg.dur; });
    assert(Math.abs(t - f.duration) < 0.002, "clips don't add up to the folder");
    for (const l of f.lines) {                       // every line and word lands on its source time
      const sg = f.segs.find(x => l.start >= x.start - 0.002 && l.start < x.start + x.dur);
      const src = items[l.src.key].lines[l.src.idx];
      const ss = items[l.src.key].segs.find(x => sg.urls[0] === x.urls[0]);
      assert(sg && ss, "a line has no clip");
      assert(Math.abs(ss.start + sg.from + (l.start - sg.start) - src.start) < 0.002, "line off its source time");
      if (l.words[0]) assert(Math.abs((l.words[0].start - l.start) - (src.words[0].start - src.start)) < 0.002, "word off");
    }
    const sh = await favRange({ key: keys[0], idx: 26 }, "shabad");
    assert(sh.length === 1 && sh[0].from === 14 && sh[0].to === 40, "whole shabad on Ang 225 is " + JSON.stringify(sh));
    return f.segs.length + " clips, " + f.lines.length + " lines on their source times; shabad 14–40";
  });
  await check("§12.9 Review is always there and stays itself", () => {
    const r = favById(REVIEW);
    assert(r && r.name === "Review", "no Review folder");
    assert(renameFolder(REVIEW, "x") && r.name === "Review", "Review could be renamed");
    assert(removeFolder(REVIEW) === null && favById(REVIEW), "Review could be deleted");
    assert(!document.querySelector("#player #loopBtn") && document.querySelector("#island #loopBtn"), "the loop button is not on the island");
    assert(![...document.querySelectorAll("#island > button")].some(b => b.hidden), "an island button is hidden instead of folded (§7.4)");
    return r.items.length + " to review";
  });
  await check("§12.7 a download is the clip cut from its mp3", async () => {
    const { buildAudio } = await import("./download.js?v=t45");
    const it = await getItem(angKey(225));
    const a = it.lines[3].start, b = it.lines[4].start;
    const s = it.segs[0], clip = { urls: s.urls, start: 0, dur: b - a, from: (s.from || 0) + a - s.start };
    const r = await buildAudio([clip]);
    assert(r.ext === "mp3", "joined as " + r.ext);
    const Off = window.OfflineAudioContext || window.webkitOfflineAudioContext;
    const buf = await new Off(1, 1, 22050).decodeAudioData(await r.blob.arrayBuffer());
    const extra = buf.duration - clip.dur;
    assert(extra > -0.03 && extra < 0.12, "clip is " + buf.duration.toFixed(2) + " s, want " + clip.dur.toFixed(2));
    return clip.dur.toFixed(2) + " s → " + buf.duration.toFixed(2) + " s mp3, " + Math.round(r.blob.size / 1024) + " KB";
  });
  await check("§3.3 stream is bounded", async () => {
    assert(stream.sections.length <= 7, stream.sections.length + " items");
    return stream.sections.length + " items in the stream";
  });
  await check("§5.7 your place is written durably (IndexedDB)", async () => {
    await flushPlace();
    const rec = await new Promise((res, rej) => {
      const r = indexedDB.open("gurbani-reader", 1);
      r.onsuccess = () => { const g = r.result.transaction("kv").objectStore("kv").get("place"); g.onsuccess = () => res(g.result); g.onerror = () => rej(new Error("read failed")); };
      r.onerror = () => rej(new Error("IndexedDB unavailable"));
    });
    const lsRev = parseInt(localStorage.getItem("gurbani-reader:rev"), 10) || 0;
    assert(rec && rec.rev === lsRev, "stored rev " + (rec && rec.rev) + " ≠ " + lsRev);
    return "rev " + rec.rev + ", active " + rec.ctx.active;
  });
  summary();

  const btn = document.createElement("button");
  btn.textContent = "Check audio on this device (plays ~8 s quietly)";
  btn.onclick = async () => {
    btn.remove();
    const ctx = new (window.AudioContext || window.webkitAudioContext)({ sampleRate: 22050 });
    await ctx.resume();
    await check("§4.1 seeks land on the dataset timing", () => seekCheck(ctx));
    await check("§4.5 pitch is natural at 1.5×", () => pitchCheck(ctx));
    ctx.close();
    summary();
  };
  box.appendChild(btn);
  listenTest(box);
  clickTest(box);
  return out;
}

/* §4.5 clicks at speed, measured on the device: the signal the browser
   renders is tapped (captureStream, which leaves the sound as it is) and
   searched for clicks (a sample-to-sample jump far above its surroundings)
   and dropouts (runs of digital silence: the renderer ran dry). Three takes:
   the app's player at speed, the same file in a plain element at speed, and
   the app's player at 1×. Listen while it runs: pops you HEAR that the meter
   does not FIND happen after the browser (Bluetooth, the phone's output). */
function clickTest(box) {
  const wrap = document.createElement("div");
  wrap.style.marginTop = "10px";
  const b = document.createElement("button");
  const R = Math.max(1.5, settings.speed);
  b.textContent = `Check for clicks at ${R}× (~40 s, listen along)`;
  const res = document.createElement("pre");
  res.style.cssText = "white-space:pre-wrap;margin:6px 0 0;font:12px/1.5 ui-monospace,monospace";
  b.onclick = async () => {
    b.disabled = true; res.textContent = "";
    const line = t => { res.textContent += t + "\n"; };
    try {
      if (!HTMLMediaElement.prototype.captureStream && !HTMLMediaElement.prototype.mozCaptureStream) throw new Error("this browser can't tap its own audio (no captureStream)");
      const ctx = new (window.AudioContext || window.webkitAudioContext)(); await ctx.resume();
      if (!ctx.audioWorklet) throw new Error("no AudioWorklet");
      await ctx.audioWorklet.addModule(URL.createObjectURL(new Blob([`class K extends AudioWorkletProcessor{process(i){const c=i[0]&&i[0][0];if(c)this.port.postMessage(c.slice(0));return true}}registerProcessor('tap',K)`], { type: "text/javascript" })));
      const it = await getItem(angKey(2)), keep = player.rate;
      line("A · app player at " + R + "× …");
      player.setRate(R); player.load(it.key, it.segs, 30, true);
      await new Promise(r => setTimeout(r, 1500));
      line("   " + fmt(await tapClicks(ctx, player.el, 12)));
      player.pause();
      line("B · plain element at " + R + "× …");
      const a = new Audio(); a.crossOrigin = "anonymous"; a.src = it.segs[0].urls[0];
      await new Promise((ok, no) => { a.oncanplaythrough = ok; a.onerror = () => no(new Error("couldn't load the file")); });
      a.currentTime = 30; setElementRate(a, R); await a.play(); await new Promise(r => setTimeout(r, 800));
      line("   " + fmt(await tapClicks(ctx, a, 12)));
      a.pause();
      line("C · app player at 1× …");
      player.setRate(1); player.load(it.key, it.segs, 30, true);
      await new Promise(r => setTimeout(r, 1500));
      line("   " + fmt(await tapClicks(ctx, player.el, 8)));
      player.pause(); player.setRate(keep); ctx.close();
      line("Heard pops the meter didn't find → after the browser (Bluetooth / output). Found in A and B → the browser's own speed-up on this phone. Only in A → the app.");
    } catch (e) { line("couldn't measure: " + (e && e.message || e)); }
    b.disabled = false;
  };
  const fmt = m => m.secs < 2 ? "no signal captured" : `${m.clicks} clicks, ${m.gaps} dropouts in ${m.secs} s`;
  wrap.appendChild(b); wrap.appendChild(res); box.appendChild(wrap);
}
async function tapClicks(ctx, el, secs) {
  const st = el.captureStream ? el.captureStream() : el.mozCaptureStream();
  const src = ctx.createMediaStreamSource(st), n = new AudioWorkletNode(ctx, "tap"), g = ctx.createGain();
  g.gain.value = 0; const chunks = []; n.port.onmessage = e => chunks.push(e.data);
  src.connect(n); n.connect(g); g.connect(ctx.destination);
  await new Promise(r => setTimeout(r, secs * 1000));
  src.disconnect(); n.disconnect();
  const N = chunks.reduce((s, c) => s + c.length, 0), x = new Float32Array(N); let p = 0; chunks.forEach(c => { x.set(c, p); p += c.length; });
  const d = new Float32Array(N); for (let i = 2; i < N; i++) d[i] = Math.abs(x[i] - 2 * x[i - 1] + x[i - 2]);
  const B = 256, nb = Math.floor(N / B), rms = new Float32Array(nb);
  for (let k = 0; k < nb; k++) { let s = 0; for (let i = k * B; i < (k + 1) * B; i++) s += d[i] * d[i]; rms[k] = Math.sqrt(s / B) + 1e-6; }
  let clicks = 0, last = -1e9;
  for (let k = 4; k < nb - 4; k++) {
    const around = (rms[k - 4] + rms[k - 3] + rms[k + 3] + rms[k + 4]) / 4;
    let pk = 0; for (let i = k * B; i < (k + 1) * B; i++) if (d[i] > pk) pk = d[i];
    if (pk / around > 25 && pk > 0.02 && k - last > 8) { clicks++; last = k; }
  }
  let gaps = 0, run = 0, started = false;
  for (let i = 0; i < N; i++) { if (x[i] !== 0) { started = true; run = 0; } else if (started && ++run === 96) gaps++; }
  return { secs: +(N / ctx.sampleRate).toFixed(1), clicks, gaps };
}

/* §4.5 a measurement must tap the audio, and tapping changes the path; so the
   final word is the ear. Each button plays 6 s of Ang 2 at 1.5×. */
function listenTest(box) {
  const wrap = document.createElement("div");
  wrap.style.marginTop = "8px";
  wrap.innerHTML = "<div>Listen at 1.5× — which sound raised (chipmunk)?</div>";
  const T = 30;
  const variants = [
    ["A · the app's player", async () => {
      const it = await getItem(angKey(2)), keep = player.rate;
      player.setRate(1.5); player.load(it.key, it.segs, T, true);
      return () => { player.pause(); player.setRate(keep); };
    }],
    ["B · previous build", async () => {
      const a = await plainElement(); setElementRate(a, 1.5); await a.play();
      return () => a.pause();
    }],
    ["C · through Web Audio", async () => {
      const a = await plainElement(); setElementRate(a, 1.5);
      const ctx = new (window.AudioContext || window.webkitAudioContext)(); await ctx.resume();
      ctx.createMediaElementSource(a).connect(ctx.destination); await a.play();
      return () => { a.pause(); ctx.close(); };
    }],
  ];
  async function plainElement() {
    const it = await getItem(angKey(2));
    const ab = await (await fetch(it.segs[0].urls[0])).arrayBuffer();
    const s = await appSource(ab), a = new Audio(); a.preload = "auto";
    setElementRate(a, 1.5); a.src = s.url; a.load(); setElementRate(a, 1.5);
    await s.ready; await new Promise(r => { if (a.readyState >= 1) r(); else a.onloadedmetadata = r; });
    a.currentTime = snap(T, s.grid); setElementRate(a, 1.5);
    return a;
  }
  let stop = null;
  for (const [label, run] of variants) {
    const b = document.createElement("button");
    b.textContent = "▶ " + label; b.style.marginRight = "6px";
    b.onclick = async () => {
      if (stop) { stop(); stop = null; }
      b.disabled = true;
      try { const s = await run(); stop = s; setTimeout(() => { if (stop === s) { s(); stop = null; } }, 6000); }
      catch (e) { b.textContent = label + " — " + (e && e.message || e); }
      b.disabled = false;
    };
    wrap.appendChild(b);
  }
  box.appendChild(wrap);
}
function assert(c, m) { if (!c) throw new Error(m); }

/* the app's own source for an mp3: a Media Source or a WAV blob, plus its grid */
async function appSource(ab) {
  if (usesMse()) { const grid = gridOf(ab), m = mseSource(ab.slice(0), grid); return { url: m.url, ready: m.ready, grid }; }
  const Off = window.OfflineAudioContext || window.webkitOfflineAudioContext;
  const buf = await new Off(1, 1, 22050).decodeAudioData(ab.slice(0));
  return { url: URL.createObjectURL(wavFromFloat(buf.getChannelData(0), null, 22050)), ready: Promise.resolve(), grid: null };
}
/* plays an element through a recorder; returns the samples heard from play() on */
async function record(ctx, a, ms) {
  if (!ctx.audioWorklet) throw new Error("can't measure in this browser (no AudioWorklet)");
  if (!record.loaded) {
    await ctx.audioWorklet.addModule(URL.createObjectURL(new Blob([`class R extends AudioWorkletProcessor{constructor(){super();this.on=false;this.port.onmessage=e=>this.on=e.data}process(i){if(this.on&&i[0][0])this.port.postMessage(i[0][0].slice(0));return true}}registerProcessor('rec',R)`], { type: "text/javascript" })));
    record.loaded = true;
  }
  const src = ctx.createMediaElementSource(a), node = new AudioWorkletNode(ctx, "rec"), g = ctx.createGain();
  g.gain.value = 0.15;
  src.connect(node); src.connect(g); g.connect(ctx.destination); node.connect(ctx.destination);
  const chunks = []; node.port.onmessage = e => chunks.push(e.data); node.port.postMessage(true);
  await new Promise(r => setTimeout(r, 100)); await a.play(); await new Promise(r => setTimeout(r, ms));
  a.pause(); node.port.postMessage(false); await new Promise(r => setTimeout(r, 80));
  src.disconnect(); node.disconnect();
  const cap = new Float32Array(chunks.reduce((x, c) => x + c.length, 0)); let o = 0; for (const c of chunks) { cap.set(c, o); o += c.length; }
  let first = 0; while (first < cap.length && cap[first] === 0) first++;
  return cap.subarray(first);
}
/* seek to three word starts the way the player does, then compare what is
   heard at the word's time with the decoded reference (cross-correlation) */
async function seekCheck(ctx) {
  const it = await getItem(angKey(2));
  const ab = await (await fetch(it.segs[0].urls[0])).arrayBuffer();
  const Off = window.OfflineAudioContext || window.webkitOfflineAudioContext;
  const ref = (await new Off(1, 1, 22050).decodeAudioData(ab.slice(0))).getChannelData(0);
  const s = await appSource(ab);
  let worst = 0, early = [];
  for (const li of [3, 9, 15]) {
    const T = it.lines[li].words[0].start;
    const a = new Audio(); a.src = s.url; await s.ready;
    await new Promise(r => { if (a.readyState >= 1) r(); else a.onloadedmetadata = r; });
    a.currentTime = snap(T, s.grid); await new Promise(r => a.addEventListener("seeked", r, { once: true }));
    const S = a.currentTime;
    const cap = await record(ctx, a, 1200);
    const at = Math.round((T - S) * 22050), seg = cap.subarray(at, at + 12000);
    let e1 = 0; for (let i = 0; i < seg.length; i++) e1 += seg[i] * seg[i];
    const c0 = Math.round(T * 22050); let best = -1, lag = 0;
    for (let L = -1200; L <= 1200; L++) { const b = c0 + L; let sum = 0, e2 = 0; for (let i = 0; i < seg.length; i += 2) { sum += seg[i] * ref[b + i]; e2 += ref[b + i] * ref[b + i]; } const nc = sum / Math.sqrt(e1 / 2 * e2 + 1e-12); if (nc > best) { best = nc; lag = L; } }
    worst = Math.max(worst, Math.abs(lag / 22.05)); early.push(Math.round((T - S) * 1000));
    if (s.grid) { const m = mseSource(ab.slice(0), s.grid); s.url = m.url; s.ready = m.ready; }   // a Media Source attaches once
  }
  assert(worst <= 5, "heard " + worst.toFixed(1) + " ms away from the dataset");
  return "within " + worst.toFixed(1) + " ms; starts " + early.join(" / ") + " ms before the word";
}
/* a 440 Hz tone at 1.5× through the same kind of source: 440 = natural, 660 = raised */
async function pitchCheck(ctx) {
  const ab = await (await fetch("selftest-tone.mp3")).arrayBuffer();
  const s = await appSource(ab);
  const a = new Audio(); a.preload = "auto";
  setElementRate(a, 1.5); a.src = s.url; a.load(); setElementRate(a, 1.5);
  await s.ready;
  await new Promise(r => { if (a.readyState >= 1) r(); else a.onloadedmetadata = r; });
  setElementRate(a, 1.5);
  const an = ctx.createAnalyser(); an.fftSize = 8192;
  const src = ctx.createMediaElementSource(a), g = ctx.createGain(); g.gain.value = 0.15;
  src.connect(an); an.connect(g); g.connect(ctx.destination);
  await a.play(); await new Promise(r => setTimeout(r, 1200));
  const f = new Float32Array(an.frequencyBinCount); an.getFloatFrequencyData(f);
  let bi = 1; for (let i = 2; i < f.length; i++) if (f[i] > f[bi]) bi = i;
  const hz = Math.round(bi * ctx.sampleRate / an.fftSize), rate = a.playbackRate;
  a.pause(); src.disconnect();
  assert(Math.abs(hz - 440) <= 25, hz + " Hz at " + rate + "× (440 = natural)");
  return hz + " Hz at " + rate + "×";
}
