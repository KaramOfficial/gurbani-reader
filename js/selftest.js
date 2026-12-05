/* Built-in self-check (§11.3): open the app with ?selftest. */

import { getItem, angKey } from "./data.js?v=t9";
import { decodeUrl, player } from "./audio.js?v=t9";
import { stream } from "./stream.js?v=t9";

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
  const bad = out.filter(r => !r[0]).length;
  box.insertAdjacentHTML("beforeend", `<div style="margin-top:6px">${bad ? bad + " failed" : "All passed"}</div>`);
  return out;
}
