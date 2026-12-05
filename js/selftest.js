/* Built-in self-check (§11.3): open the app with ?selftest. */

import { getItem, angKey } from "./data.js?v=t10";
import { decodeUrl, player, setElementRate, wavFromFloat } from "./audio.js?v=t10";
import { flushPlace } from "./store.js?v=t10";
import { stream } from "./stream.js?v=t10";

export async function runSelfTest() {
  const out = [];
  const check = async (name, fn) => {
    try { const r = await fn(); out.push([true, name, r || ""]); }
    catch (e) { out.push([false, name, String(e && e.message || e)]); }
    paint();
  };
  const box = document.createElement("div"); box.id = "selftest"; document.body.appendChild(box);
  const paint = () => { box.innerHTML = "<div><b>Self-check</b></div>" + out.map(([ok, n, d]) => `<div><b class="${ok ? "ok" : "bad"}">${ok ? "PASS" : "FAIL"}</b> ${n}${d ? " — " + d : ""}</div>`).join(""); };
  const assert = (c, m) => { if (!c) throw new Error(m); };

  await check("§2.1 Ang data loads from the slim files", async () => {
    const a = await getItem(angKey(1)), b = await getItem(angKey(1430));
    assert(a.lines.length > 10 && b.lines.length > 5, "too few lines");
    return a.lines.length + " + " + b.lines.length + " lines";
  });
  await check("§1.3 vishraam words coloured, symbols hidden", async () => {
    const it = await getItem(angKey(2));
    assert(it.lines.some(l => /;/.test(l.text)), "no marks in data");
    const n = document.querySelectorAll("#stream .w.large-pause, #stream .w.medium-pause, #stream .w.small-pause").length;
    assert(n > 0, "no coloured words on screen");
    assert(!/[;,.](\s|$)/.test(document.getElementById("stream").textContent), "a mark is visible");
    return n + " coloured words";
  });
  await check("§4.1 seeks are sample-exact (decoded PCM)", async () => {
    const it = await getItem(angKey(1));
    const blob = await decodeUrl(it.segs[0].urls[0]);
    assert(blob, "decode failed — would stream (approximate)");
    const a = new Audio(blob);
    await new Promise((r, j) => { a.onloadedmetadata = r; a.onerror = () => j(new Error("wav did not load")); });
    const targets = it.lines.slice(2, 8).map(l => l.words[0].start);
    let worst = 0;
    for (const t of targets) {
      await new Promise(r => { a.onseeked = r; a.currentTime = t; });
      worst = Math.max(worst, Math.abs(a.currentTime - t));
    }
    assert(worst < 0.005, "worst seek error " + worst.toFixed(4) + " s");
    return "worst error " + (worst * 1000).toFixed(2) + " ms over " + targets.length + " word starts";
  });
  await check("§3.3 stream is bounded", async () => {
    assert(stream.sections.length <= 7, stream.sections.length + " items");
    return stream.sections.length + " items in the stream";
  });
  await check("§4.5 rate held in one place", async () => {
    assert(player.rate > 0, "no rate"); return player.rate + "×";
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
  const bad = out.filter(r => !r[0]).length;
  box.insertAdjacentHTML("beforeend", `<div style="margin-top:6px">${bad ? bad + " failed" : "All passed"}</div>`);
  // §4.5 pitch needs a tap (audio may only start from a gesture)
  const btn = document.createElement("button");
  btn.textContent = "Check audio pitch at 1.5× (plays a short tone)";
  btn.onclick = async () => { btn.remove(); await check("§4.5 pitch is natural at 1.5× — decoded PCM", () => pitchCheck("pcm")); await check("§4.5 pitch is natural at 1.5× — mp3 stream", () => pitchCheck("mp3"));
    const n = out.filter(r => !r[0]).length; box.insertAdjacentHTML("beforeend", `<div style="margin-top:6px">${n ? n + " failed" : "All passed"}</div>`); };
  box.appendChild(btn);
  return out;
}

/* plays a 440 Hz tone at 1.5× in the player's own order (rate, source, load,
   re-assert) and measures the pitch that comes out: 440 = natural, 660 = raised */
async function pitchCheck(kind) {
  let url;
  if (kind === "pcm") {
    const sr = 22050, n = sr * 3, c0 = new Float32Array(n);
    for (let i = 0; i < n; i++) c0[i] = Math.sin(2 * Math.PI * 440 * i / sr) * 0.4;
    url = URL.createObjectURL(wavFromFloat(c0, null, sr));
  } else url = "selftest-tone.mp3";
  const a = new Audio();
  a.preload = "auto";
  setElementRate(a, 1.5);
  a.src = url; a.load(); setElementRate(a, 1.5);
  const ctx = new (window.AudioContext || window.webkitAudioContext)();
  const an = ctx.createAnalyser(); an.fftSize = 8192;
  const g = ctx.createGain(); g.gain.value = 0.15;
  ctx.createMediaElementSource(a).connect(an); an.connect(g); g.connect(ctx.destination);
  await ctx.resume();
  await a.play();
  await new Promise(r => setTimeout(r, 1200));
  const f = new Float32Array(an.frequencyBinCount); an.getFloatFrequencyData(f);
  let bi = 1; for (let i = 2; i < f.length; i++) if (f[i] > f[bi]) bi = i;
  const hz = Math.round(bi * ctx.sampleRate / an.fftSize), rate = a.playbackRate;
  a.pause(); ctx.close();
  if (Math.abs(hz - 440) > 25) throw new Error(hz + " Hz at " + rate + "× (440 = natural)");
  return hz + " Hz at " + rate + "×";
}
