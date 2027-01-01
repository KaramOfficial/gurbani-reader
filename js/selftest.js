/* Built-in self-check (§11.4): open the app with ?selftest.
   The first checks run at once; the audio checks need a tap (a browser only
   plays sound after a gesture) and measure what really comes out of the
   speaker path on this device. */

import { getItem, angKey, baniKey, textKey, buildFav, nextKey, prevKey, parseKey, wordAt, nextLitWord, sungMark, timedWord } from "./data.js?v=t150";
import { wordStop, fmListenWith, start as fmStart, stop as fmStop, fmOn } from "./followme.js?v=t150";
import { Follower, Ear, FL } from "./follower.js?v=t150";
import { Keeper, KL } from "./keeper.js?v=t150";
import { WORKS } from "./texts.js?v=t150";
import { FollowCore, FM } from "./followcore.js?v=t150";
import { favRange, app, handReading, userGesture, saveViewNow, evaluate, readingY, revealReading, paintReading } from "./engine.js?v=t150";
import { decodeUrl, setElementRate, wavFromFloat, gridOf, snap, mseSource, usesMse, player } from "./audio.js?v=t150";
import { getPaaths, getHead, setHead, headKey, activeCtx, settings, flushPlace, favById, REVIEW, renameFolder, removeFolder, cleanFolder, entryWords, folderOrder, reviewGroup } from "./store.js?v=t150";
import { switchLayers } from "./nav.js?v=t150";
import { stream, paraBreaks, lineAtY, scrollToY, lineEl } from "./stream.js?v=t150";
import { zone } from "./camera.js?v=t150";
import { bus, nextTap, TAP_GAP, islandShown, previewText } from "./util.js?v=t150";
import { FONT_SIZES, BUILD, BANIS, MEANING_BASE, baniById } from "./config.js?v=t150";
import { SOURCES, sourceOf } from "./sources.js?v=t150";
import { offerPlace, decide, otherIsLater, agoText, deviceName } from "./sync.js?v=t150";
import { app as engApp, noteJumpFrom, keepWayBack, walking, canUndo } from "./engine.js?v=t150";
import { MOVED, shiftOf, moveSession } from "./moved.js?v=t150";
import { activeCtx as actCtx } from "./store.js?v=t150";
import { mergeHist, HSYNC, openSession as openS2 } from "./history.js?v=t150";
import { HIST, openSession, credit, step, keepable, summary as histSummary, groupOf, angSpans, isFar, peekStart, peekStep, fromSplit, falseStart, restartAt } from "./history.js?v=t150";
import { screenKeptOn, screenLockError, showFloat, hideFloat, floatTexts, STACK_MAX, stackDrop } from "./ui.js?v=t150";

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
  await check("§13.11 a tapped word stops where the next word begins", () => {
    const w = (word, start, end) => ({ word, start, end });
    const it = { lines: [{ words: [w("ਸਾਝਾ", 298, 298.42), w("ਕਰੈ", 298.58, 299), w("ਇਕ", 299.5, 299.55), w("ਦੋ", 299.6, 300), w("॥੧॥", 300, 300)] }, { words: [w("ਅਗਲਾ", 300.1, 301)] }] };
    const got = [[0, 0], [0, 1], [0, 2], [0, 3], [1, 0]].map(([l, i]) => wordStop(it, l, i).toFixed(2)).join();
    assert(got === "298.58,299.22,299.60,300.10,301.22", "stops at " + got);
    return "next word, 0.22 s tail, a very short word, past an empty marker into the next line, the last word";
  });
  await check("§2.1c a word's foot number has its own time only when the data gives one", () => {
    const got = [["ਤਿਪਦੇ₁₅", 1, 3, 0, 2], ["ਤਿਪਦੇ₁₅", 1, 3], ["ਤਿਪਦੇ₁₅", 1, 3, 0, 3], ["ਤਿਪਦੇ", 1, 3, 0, 2]].map(x => timedWord(x).num || "-").join();
    assert(got === "2,-,-,-" && timedWord(["ਤਿਪਦੇ₁₅", 1, 3, "ਤਿਪਦੇ ਪੰਦਰਾਂ", 2]).sung, got);
    return "sung number timed; untimed, out of range and numberless words whole";
  });
  await check("§2.1a a verse marker is lit only when spoken words are folded into it", () => {
    const L = { words: [{ word: "ਕਾਹੇ", start: 1, end: 2 }, { word: "ਮਾਨਿਆ", start: 2, end: 3 }, { word: "॥੧॥", start: 3, end: 3 }] };
    assert(wordAt(L, 2.5) === 1 && wordAt(L, 3) === 1 && wordAt(L, 9) === 1, "an empty ॥੧॥ took the highlight");
    assert(nextLitWord(L, 1) === -1, "an empty ॥੧॥ counted as the next word");
    const R = { words: [{ word: "ਪਿਆਈ", start: 1, end: 2 }, { word: "॥੯॥", start: 2, end: 8 }] };
    assert(wordAt(R, 5) === 1, "a ॥N॥ holding the refrain was not lit");
    return "empty markers skipped, folded refrain kept";
  });
  await check("§2.1b a verse marker holding sung words is in the theme's gold", () => {
    assert(sungMark({ word: "॥੯॥", start: 2, end: 8 }) && !sungMark({ word: "॥੧॥", start: 3, end: 3 }) && !sungMark({ word: "ਪਿਆਈ", start: 1, end: 2 }), "sung marker test is wrong");
    const box = document.createElement("div"); box.style.cssText = "position:absolute;left:-9999px";
    box.innerHTML = '<span class="w num sung">॥੯॥</span><span class="w num">॥੧॥</span><span style="color:var(--accent-strong)">x</span>';
    document.body.appendChild(box);
    const [g, n, ref] = [...box.children].map(e => getComputedStyle(e).color);
    box.remove();
    assert(g === ref, "a sung marker is not in the theme's gold");
    assert(n !== ref, "a plain marker turned gold");
    return "sung ॥N॥ gold, plain ॥N॥ not";
  });
  await check("§5.9 a place saved before a Bani was given its missing verses stays on its pankti", async () => {
    let n = 0;
    for (const [key, m] of Object.entries(MOVED)) {
      const L = (await getItem(key)).lines, by = m.by;
      assert(L.length === m.was + by, key + " has " + L.length + " panktis, not " + (m.was + by));
      for (let i = 0; i < m.was; i++, n++) {
        const pv = previewText(L[i + by].text);                    // pankti i, as the older build kept it
        assert(shiftOf(L, by, i, pv) === by && shiftOf(L, by, i + by, pv) === 0, key + " pankti " + i + " goes to the wrong place");
      }
    }
    const s = { items: { "b:sohila": { n: 80, r: [[0, 5]], last: 5 } }, to: { key: "b:sohila", idx: 5 } };
    assert(moveSession(s) && !moveSession(s) && s.to.idx === 11 && s.items["b:sohila"].r[0][0] === 6 && s.items["b:sohila"].n === 86, "a History session moved wrongly");
    const a = { items: { "t:ardas:1": { n: 17, r: [[2, 7]], last: 7 } }, to: { key: "t:ardas:1", idx: 7 } };
    assert(moveSession(a) && !moveSession(a) && a.to.idx === 17 && a.items["t:ardas:1"].r[0][0] === 12 && a.items["t:ardas:1"].n === 27, "a session in ਅਰਦਾਸ moved wrongly");
    return n + " places, each moved once; a History session too";
  });
  await check("§2.4 every text has exactly one known source", () => {
    const keys = [angKey(1), angKey(1430), ...BANIS.map(b => baniKey(b.id))];
    for (const k of keys) { const s = sourceOf(k); assert(s && SOURCES[s.text] && SOURCES[s.audio] && SOURCES[s.timings], k + " has no known source"); }
    const tk = WORKS.map(w => textKey(w.id + ":1"));
    for (const k of tk) { const s = sourceOf(k); assert(s && s.text === "shabados" && !s.audio, k + " should be Shabad OS text with no recording"); }
    return keys.length + tk.length + " texts · " + [...new Set(keys.concat(tk).map(k => sourceOf(k).text))].join(", ");
  });
  await check("§2.5 text-only works load, chain, and link to the Gursevak Banis", async () => {
    const p1 = await getItem(textKey("dg:1")), p12 = await getItem(textKey("dg:12")), v = await getItem(textKey("vbg:2"));
    assert(p1.kind === "text" && !p1.segs.length, "Dasam page 1 should be text with no audio");
    assert(p1.lines.some(l => l.link === "b:jaap"), "Dasam page 1 should link to Jaap Sahib");
    assert(p12.lines.some(l => l.link === "b:tav"), "Dasam page 12 should link to Tav Prasad Savaiye");
    assert(v.lines.length > 20 && v.lines[1].words.length > 0, "Vaar 2 should have lines with words");
    assert(nextKey(textKey("dg:1")) === textKey("dg:2") && prevKey(textKey("dg:1")) === null && nextKey(textKey("dg:1428")) === null, "page chain");
    assert(parseKey(textKey("dg:1429")) === null && parseKey(textKey("xx:1")) === null, "bad keys are refused");
    for (let i = 1; i < p12.lines.length; i++) assert(p12.lines[i].start > p12.lines[i - 1].start, "times must rise");
    return WORKS.length + " works · " + WORKS.reduce((a, w) => a + w.n, 0) + " units";
  });
  await check("§1.5 headers recognised from their words", async () => {
    const at = async (ang, i) => (await getItem(angKey(ang))).lines[i];
    const want = [[83, 13, true, "ਪਉੜੀ"], [83, 8, true, "ਮਃ ੩"], [323, 40, true, "ਗਉੜੀ ਕਬੀਰ ਜੀ"], [508, 22, true, "ਗੂਜਰੀ ਕੀ ਵਾਰ"],
                  [225, 26, false, "ਦਰ ਘਰ ਮਹਲਾ"], [379, 25, false, "ਗ੍ਰਿਹੁ ਮੰਦਰ ਮਹਲਾ"], [263, 6, false, "ਪੂਰਨ ਆਸਾ"]];
    for (const [ang, i, h, what] of want) { const l = await at(ang, i); assert(!!l.hdr === h, `Ang ${ang}: "${what}" should ${h ? "" : "not "}be a header`); }
    return want.length + " known lines";
  });
  await check("§7.5d every verse and ਰਹਾਉ is its own paragraph, titles stay together", async () => {
    const ends = async (k) => { const it = await getItem(k), b = paraBreaks(it.lines); return it.lines.map((l, i) => b[i] ? i : -1).filter(i => i >= 0).join(","); };
    let verses = 0;
    for (const a of [26, 611]) {
      const L = (await getItem(angKey(a))).lines, b = paraBreaks(L);
      L.forEach((l, i) => {
        if (l.hdr) { assert(!b[i] || b[i] === "row" || L[i + 1].groupStart, `Ang ${a} line ${i}: a title is cut from what it opens`); return; }
        if (i + 1 < L.length && /॥\s*[੦-੯]+\s*॥\s*$/.test(l.text)) { verses++; assert(b[i], `Ang ${a} line ${i}: a verse end with no gap`); }
        if (i + 1 < L.length && /ਰਹਾਉ/.test(l.text)) assert(b[i], `Ang ${a} line ${i}: a ਰਹਾਉ with no gap`);
      });
      assert(!b[L.length - 1], `Ang ${a}: a gap after its last line`);
    }
    return verses + " verse ends · Ang 611 breaks after " + await ends(angKey(611));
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
  await check("§7.5c notices stack, none lost early", async () => {
    const wait = ms => new Promise(r => setTimeout(r, ms));
    const k = list => list.map(keep => ({ keep }));
    assert(stackDrop(k([false, true, false, true])) === 2, "the oldest without Undo did not give way");
    assert(stackDrop(k([true, true, true, true])) === 3, "with Undo on every one, the oldest did not give way");
    hideFloat(); await wait(320);
    const none = () => {};
    showFloat("st-undo", [["Undo", none]], 4000);
    showFloat("st-a", [], 4000); showFloat("st-b", [], 4000); showFloat("st-c", [], 4000);
    let on = floatTexts();
    assert(on.length === STACK_MAX, on.length + " on screen, not " + STACK_MAX);
    assert(on.join() === "st-c,st-b,st-undo", "stack is " + on.join() + ": the newest must be on top and the Undo kept");
    const box = document.getElementById("float"); await wait(400);
    const tops = [...box.querySelectorAll(".note:not(.out)")].map(n => n.getBoundingClientRect().top);
    assert(tops.length === STACK_MAX && tops[0] < tops[1] && tops[1] < tops[2], "cards overlap: tops " + tops.map(Math.round).join(", "));
    hideFloat(); await wait(320);
    showFloat("st-early", [], 450); await wait(250); showFloat("st-late", [], 450);
    on = floatTexts(); assert(on.join() === "st-late,st-early", "a new notice closed the one before it");
    await wait(300); on = floatTexts(); assert(on.join() === "st-late", "timers are not their own: " + on.join());
    showFloat("st-dl 1", [], 0, "st-key"); showFloat("st-dl 2", [], 0, "st-key");
    on = floatTexts(); assert(on.filter(t => t.startsWith("st-dl")).join() === "st-dl 2", "a keyed notice was stacked, not updated in place");
    hideFloat(); await wait(320);
    return STACK_MAX + " at most, newest on top, Undo kept, own timers, keyed in place";
  });
  await check("§8.4 Go there on a synced place always offers Undo back", async () => {
    const wait = ms => new Promise(r => setTimeout(r, ms));
    hideFloat(); await wait(320);
    const calls = [];
    const fake = { ctx: () => "st-ctx", hereRef: () => ({ key: "a:5", idx: 3 }), headRef: () => ({ key: "a:900", idx: 7 }),
      recenter: async () => { calls.push("recenter"); }, noteJumpFrom: f => calls.push("from " + f.key + ":" + f.idx), undo: () => calls.push("undo"), keepWayBack: () => calls.push("island") };
    const n = offerPlace(" · st", fake);
    const go = [...n.el.querySelectorAll("button.btn")].find(b => b.textContent === "Go there");
    assert(go, "the notice offers no Go there");
    go.click(); await wait(50);
    assert(calls.join() === "from a:5:3,recenter,island", "Go there did " + calls.join() + ": the place left must be noted before the move");
    const on = floatTexts();
    assert(on[0] === "Moved to your latest place", "after Go there the notice is " + on.join(" | "));
    const box = document.getElementById("float");
    const undo = [...box.querySelectorAll(".note:not(.out) button.btn")].find(b => b.textContent === "Undo");
    assert(undo, "no Undo after Go there");
    undo.click(); await wait(20);
    assert(calls[calls.length - 1] === "undo", "Undo did not go back");
    // already there: nothing to undo, no Undo offered
    calls.length = 0; fake.hereRef = fake.headRef;
    offerPlace("", fake).el.querySelector("button.btn").click(); await wait(50);
    assert(calls.join() === "recenter" && !floatTexts().includes("Moved to your latest place"), "Undo offered with nowhere to go back to");
    // the engine keeps the noted place as the first Undo of that context
    noteJumpFrom({ key: "a:5", idx: 3 }, "st-ctx");
    const top = engApp.hist["st-ctx"].undo.slice(-1)[0]; delete engApp.hist["st-ctx"];
    assert(top && top.key === "a:5" && top.idx === 3, "the place left is not the Undo");
    // the island keeps its Undo: walking() is what shows it with Recenter away (§7.4)
    const ac = actCtx(), H0 = engApp.hist[ac] ? JSON.parse(JSON.stringify(engApp.hist[ac])) : null;
    noteJumpFrom({ key: "a:5", idx: 3 }, ac); keepWayBack();
    const shown = walking() && canUndo();
    if (H0) engApp.hist[ac] = H0; else delete engApp.hist[ac]; keepWayBack(false);
    assert(shown, "the island's Undo is not kept after Go there");
    hideFloat(); await wait(320);
    return "the place left noted, Undo offered and taken; none when already there";
  });
  await check("§8.3 sync: a place from another device never erases one unseen", () => {
    const P = (item, idx, ts) => ({ mode: "ang", item, idx, ts });
    const cases = [
      [null, P(9, 1, 50), 10, "take", "nothing here yet"],
      [P(5, 1, 10), P(5, 1, 10), 10, "same", "our own echo"],
      [P(5, 1, 10), P(9, 1, 50), 10, "take", "only the other device read on"],
      [P(5, 1, 10), P(9, 1, 5), 10, "take", "only the other device read on, its clock behind"],
      [P(7, 1, 60), P(5, 1, 10), 10, "push", "only this device read on"],
      [P(7, 1, 5), P(5, 1, 10), 10, "push", "only this device read on, its clock behind"],
      [P(7, 1, 60), P(9, 1, 50), 10, "push-offer", "both read on, this one later: the other is offered"],
      [P(7, 1, 40), P(9, 1, 50), 10, "take-offer", "both read on, the other later: this one stays on Undo"],
      [P(9, 1, 60), P(9, 1, 50), 10, "push", "both read on to the same line: nothing to offer"],
      [P(7, 1, 60), P(9, 1, 50), undefined, "push", "before this build: the later reading, as before"],
      [P(7, 1, 40), P(9, 1, 50), undefined, "take", "before this build: the later reading, as before"],
    ];
    for (const [l, g, b, want, why] of cases) { const got = decide(l, g, b); assert(got === want, why + ": " + got + ", not " + want); }
    return cases.length + " cases";
  });
  await check("§8.8 opening the app: is another device's reading the later one", () => {
    assert(otherIsLater({ sent: true, ts: 900 }, { ts: 500 }), "ours already up: a later write wins whatever its clock");
    assert(otherIsLater({ sent: false, ts: 100 }, { ts: 500 }), "read offline here, but earlier");
    assert(!otherIsLater({ sent: false, ts: 900 }, { ts: 500 }), "read offline here since: nothing to offer");
    const M = 60000, t = [M, 5 * M, 60 * M, 180 * M, 1440 * M, 4320 * M].map(agoText).join();
    assert(t === "just now,5 min ago,1 hour ago,3 hours ago,1 day ago,3 days ago", t);
    const ch = "Mozilla/5.0 (Linux; Android 10; K) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0.0.0 Mobile Safari/537.36";
    const names = [[ch, { model: "Pixel 6" }, "Pixel 6, Chrome"], [ch, {}, "Android phone, Chrome"], [ch, { brave: true }, "Android phone, Brave"],
      [ch.replace("10; K", "14; Pixel 6"), {}, "Pixel 6, Chrome"], [ch, { model: "SM-S918B" }, "Samsung SM-S918B, Chrome"],
      ["Mozilla/5.0 (Android 14; Mobile; rv:131.0) Gecko/131.0 Firefox/131.0", {}, "Android phone, Firefox"],
      ["Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1", {}, "iPhone, Safari"],
      ["Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Safari/605.1.15", { touch: 5 }, "iPad, Safari"],
      ["Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0.0.0 Safari/537.36", { brave: true }, "Mac, Brave"],
      ["Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0.0.0 Safari/537.36 Edg/130.0.0.0", {}, "Windows PC, Edge"]];
    for (const [ua, o, want] of names) assert(deviceName(ua, o) === want, deviceName(ua, o) + ", not " + want);
    return "3 cases, 6 ages, " + names.length + " device names; this one: " + deviceName(navigator.userAgent, { touch: navigator.maxTouchPoints });
  });
  await check("§8.4 a remembered screen never wins over a newer synced place", () => {
    const p = getPaaths().list.map(x => "paath:" + x.id).find(id => id !== actCtx());
    if (!p) return "only one reading: nothing to try on";            // never the open one: a sync there holds hand reading (§8.4)
    const h0 = getHead(p), copy = h0 ? { ...h0 } : null;
    const base = h0 || { mode: "ang", item: 1, idx: 0, ts: 1 };
    setHead(p, { ...base, idx: base.idx + 1, ts: Date.now() + 1 }, { remote: true });
    const r = getHead(p).rat;
    setHead(p, { ...base, idx: base.idx + 2 });
    const cleared = !getHead(p).rat;
    if (copy) { delete copy.rat; setHead(p, copy, { remote: true }); const hh = getHead(p); if (!h0.rat) delete hh.rat; }
    assert(r > 0, "a synced place carries no arrival time");
    assert(cleared, "a place read here still carries the sync mark");
    return "arrival noted, dropped once read here";
  });
  await check("§14.5 History merges across devices: no duplicates, no losses, removals kept", () => {
    const mk = (id, start, w) => ({ id, start, end: start + 1000, w, act: 1000 });
    const A = { list: [mk("x1", 100, 110), mk("x2", 200, 210)], del: {} };
    const remote = { x2: mk("x2", 200, 210), y1: mk("y1", 150, 160) };
    let m = mergeHist(A, remote, 1e6);
    assert(m.list.map(s => s.id).join() === "x2,y1,x1", "merged " + m.list.map(s => s.id).join() + ", want x2,y1,x1 (newest first, x2 once)");
    const again = mergeHist(m, remote, 1e6);
    assert(!again.changed && again.list.length === 3, "a record seen twice changed the list");
    m = mergeHist(m, { y1: { del: 300 } }, 1e6);
    assert(!m.list.some(s => s.id === "y1") && m.del.y1 === 300, "a removal on another device did not remove it here");
    const back = mergeHist(m, { y1: mk("y1", 150, 160) }, 1e6);
    assert(!back.changed, "an older copy brought back a removed session");
    const restored = mergeHist(m, { y1: mk("y1", 150, 400) }, 1e6);
    assert(restored.list.some(s => s.id === "y1"), "a restore (newer) on another device was lost");
    const stale = mergeHist({ list: [], del: { z: 1 } }, {}, 1 + HSYNC.DEL_DAYS * 864e5 + 5);
    assert(!("z" in stale.del), "old removals are never forgotten");
    const a = openS2("free", "free", 5), b = openS2("free", "free", 5);
    assert(a.id !== b.id, "two sessions at the same moment got one id");
    return "union by id, newest record wins, removals and restores travel";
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
      // the clip the player picks (audio.js segAt): the last one starting at or before the line
      const sg = f.segs.filter(x => x.start <= l.start + 0.002).pop();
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
    // the words marked in one pankti survive the sync's cleaning, and an old entry keeps its one word
    const parts = [{ key: "a:1", from: 2, to: 2 }];
    const many = cleanFolder({ id: "t", items: [{ id: "e", parts, ws: [5, 1, 5, -1] }] }).items[0];
    assert(entryWords(many).join() === "1,5" && many.w === 1, "marked words lost: " + JSON.stringify(many));
    const old = cleanFolder({ id: "t", items: [{ id: "e", parts, w: 3 }] }).items[0];
    assert(entryWords(old).join() === "3" && !old.ws, "an older entry's word changed");
    return r.items.length + " to review";
  });
  await check("§12.12 Review's groups: by day and by source", async () => {
    const now = new Date(2026, 11, 24, 15).getTime(), H = 36e5, e = (key, ts) => ({ parts: [{ key, from: 0, to: 0 }], ts });
    const day = ts => reviewGroup(e("a:1", ts), "new", now).name;
    assert(day(now - H) === "Today" && day(now - 24 * H) === "Yesterday", "today / yesterday: " + day(now - H) + " / " + day(now - 24 * H));
    assert(day(now - 3 * 24 * H) === "Monday" && day(now - 20 * 24 * H) === "4 Dec" && day(0) === "Earlier", "weekday / date / undated: " + [day(now - 3 * 24 * H), day(now - 20 * 24 * H), day(0)]);
    const src = k => reviewGroup(e(k, now), "ang", now);
    assert(src("a:296").sub === "Sehaj Paath" && src("b:japji").sub.startsWith("Nitnem") && src("b:japji").id !== src("b:jaap").id, "sources");
    assert(reviewGroup(e("a:1", now), "own", now) === null, "your order has no groups");
    return "Today, Yesterday, Monday, 4 Dec, Earlier; Sehaj Paath, each Nitnem Bani; none in your order";
  });
  await check("§12.11 Review is read in the order chosen", async () => {
    const rv = { id: REVIEW, name: "Review", items: [
      { id: "x1", parts: [{ key: "a:225", from: 3, to: 3 }], ts: 300 },
      { id: "x2", parts: [{ key: "b:japji", from: 10, to: 10 }], ts: 500 },
      { id: "x3", parts: [{ key: "a:5", from: 6, to: 6 }], ts: 100 },
      { id: "x4", parts: [{ key: "a:5", from: 2, to: 2 }], ts: 400 }] };
    const ids = sort => folderOrder(rv, sort).map(e => e.id).join();
    assert(ids("new") === "x2,x4,x1,x3", "newest first is " + ids("new"));
    assert(ids("ang") === "x4,x3,x1,x2", "by Ang is " + ids("ang"));
    assert(ids("own") === "x1,x2,x3,x4", "your order is " + ids("own"));
    assert(folderOrder({ ...rv, id: "other" }, "new").map(e => e.id).join() === "x1,x2,x3,x4", "another folder was sorted");
    const items = {}; for (const k of ["a:225", "b:japji", "a:5"]) items[k] = await getItem(k);
    const f = buildFav(rv, items, "ang");
    assert(f.lines.map(l => l.eid).join() === "x4,x3,x1,x2", "the track is not in the chosen order");
    return "newest · by Ang · your order";
  });
  await check("§7.13 Back returns the way the reader came, never in a loop", () => {
    const ctxs = ls => ls.filter(l => l.kind === "ctx").map(l => l.ctx).join();
    let ls = switchLayers([], "paath:a", "fav:review");
    ls = switchLayers(ls, "fav:review", "free");
    assert(ctxs(ls) === "paath:a,fav:review", "Paath → Review → a pankti: " + ctxs(ls));
    assert(ctxs(switchLayers(ls, "free", "paath:a")) === "", "going home by hand left a way back: " + ctxs(switchLayers(ls, "free", "paath:a")));
    assert(ctxs(switchLayers(ls, "free", "fav:review")) === "paath:a", "returning to Review left it on the stack");
    const sheet = { kind: "surface", id: "sheet" };
    assert(switchLayers([sheet], "free", "bani:japji").includes(sheet), "an open sheet was dropped");
    assert(!document.getElementById("backBtn"), "the island still has a Back pill (removed in t48.3)");
    return "the stack walks back and never loops";
  });
  await check("§13.3 the follower: from the page, mid-line, the same pankti twice, and back again", async () => {
    let t = 0; const it = await getItem(angKey(2)), f = new Follower({ search: async () => [], getItem, nextKey, near: () => ({ key: "a:2", li: 20 }), now: () => t });
    await f.start();
    const words = (li, from = 0) => it.lines[li].text.replace(/[॥;,.੦-੯]/g, "").split(/\s+/).filter(Boolean).slice(from);
    const say = ws => { for (let i = 1; i <= ws.length; i++) { t += 0.45; f.hear([], ws.slice(0, i)); } f.hear(ws, []); return f.at(); };
    const at = n => it.lines.findIndex((l, i) => i > n && words(i).join(" ").startsWith("ਗੁਰਾ ਇਕ ਦੇਹਿ")), twin = at(-1), again = at(twin);
    assert(twin > 0 && again > twin, "Ang 2's twin panktis were not found");
    say(words(again - 2, 3)); say(words(again - 1));                       // begins mid-line
    assert(f.phase === "follow" && f.place.li === again - 1, "a start mid-line was not found (" + f.phase + ", " + (f.place && f.place.li) + ")");
    say(words(again)); assert(f.place.li === again, "the second of two same panktis was taken for the first (" + f.place.li + ")");
    say(words(again + 1)); say(words(again)); assert(f.place.li === again, "a pankti said again was not followed back (" + f.place.li + ")");
    t += FL.IDLE + 1; f.tick(); assert(f.phase === "search" && f.place, "the place was lost in a silence");
    say(words(again + 1)); assert(f.phase === "follow" && f.place.li === again + 1, "reading on after a silence was not followed");
    /* §13.3 the pace leads: with nothing heard the place goes on, then holds */
    { const p0 = f.at(); const seen = new Set(); for (let i = 0; i < 80; i++) { t += 0.05; const p = f.at(); seen.add(p.li + "." + p.tok); if (i === 25) assert(seen.size > 2, "the place stopped with the voice (" + seen.size + ")"); } const n = seen.size; assert(p0 && n < 14, "the place ran away in a silence (" + n + ")"); }
    f.stop();
    /* a pankti that comes three times running: a breath, its last word lost, and it is the next one, not the one just said */
    { const L = [again - 1, again, again, again, again + 1].map(i => it.lines[i]), rep = { key: "a:2", lines: L }, g = new Follower({ search: async () => [], getItem: async () => rep, nextKey: () => null, near: () => ({ key: "a:2", li: 0 }), view: () => ({ from: { key: "a:2", li: 0 }, to: { key: "a:2", li: 4 } }), now: () => t });
      await g.start(); const go = ws => { for (let i = 1; i <= ws.length; i++) { t += 0.45; g.hear([], ws.slice(0, i)); g.at(); } g.hear(ws, []); };
      const on = words(again); go(words(again - 1)); assert(g.phase === "follow", "a pankti on the screen was not found");
      go(on.slice(0, -1)); t += 1.3; go(on.slice(0, 3)); assert(g.place.li === 2, "the light went back to the pankti just said (" + g.place.li + ")");
      go(on.slice(3)); t += 1.3; go(on); assert(g.place.li === 3, "the third of three same panktis was not reached (" + g.place.li + ")"); g.stop(); }
    const e = new Ear(), R = (text, conf) => ({ text, final: true, conf });
    e.take([R("ਗਾਵੈ", 0)], 0); let r = e.take([R("ਗਾਵੈ", 0), R("ਗਾਵੈ ਕੋ", 0)], 1); assert(r.done.length === 0 && r.open.join(" ") === "ਗਾਵੈ ਕੋ", "a phone's growing guesses were taken as new words");
    r = e.take([R("ਗਾਵੈ", 0), R("ਗਾਵੈ ਕੋ", 0), R("ਗਾਵੈ ਕੋ ਵੇਖੈ", 0.9)], 2); assert(r.done.join(" ") === "ਗਾਵੈ ਕੋ ਵੇਖੈ" && !r.open.length, "the settled phrase was not taken once");
    const e2 = new Ear(), P = "ਗਾਵੈ ਕੋ ਵੇਖੈ ਹਾਦਰਾ"; e2.take([R(P, 0)], 0, 10); r = e2.take([R(P, 0), R("ਗਾਵੈ", 0)], 1, 11); r = { done: r.done.concat(e2.take([R(P, 0), R("ਗਾਵੈ", 0), R(P, 0)], 2, 12.5).open) };
    assert(r.done.length === 8, "a pankti sung twice was heard once (" + r.done.length + ")");
    return "found from the page mid-line, second twin kept, back a pankti, on after a silence; goes on by itself, then holds; three the same in a row; sung twice heard twice";
  });
  await check("§13.4 the place is kept: other Gurbani in a pause, a word that fits elsewhere, a true repeat, the offer, and on from where it stopped", async () => {
    let t = 0, offer = null; const it = await getItem(angKey(2)), far = await getItem(angKey(700)), words = (item, li, from = 0) => item.lines[li].text.replace(/[॥;,.੦-੯]/g, "").split(/\s+/).filter(Boolean).slice(from);
    const f = new Keeper({ search: async () => [{ key: "a:700", li: 12, score: 1, text: far.lines[12].text }], getItem, nextKey, near: () => ({ key: "a:2", li: 4 }), view: () => ({ from: { key: "a:2", li: Math.max(0, (f.place ? f.place.li : 4) - 5) }, to: { key: "a:2", li: (f.place ? f.place.li : 4) + 8 } }), now: () => t, onOffer: o => { offer = o; } });
    await f.start(); const say = async ws => { for (let i = 1; i <= ws.length; i++) { for (let k = 0; k < 9; k++) { t += 0.05; f.at(); } f.hear([], ws.slice(0, i)); await new Promise(r => setTimeout(r, 0)); } f.hear(ws, []); await new Promise(r => setTimeout(r, 0)); return f.at(); };
    for (let li = 4; li < 8; li++) await say(words(it, li)); assert(f.kept && f.place.li === 7, "the reader was not followed (" + f.kept + ", " + f.place.li + ")");
    await say([words(it, 4)[0]]); assert(f.at().li >= 7, "one word of an earlier pankti took the light back");
    for (let i = 0; i < 160; i++) { t += 0.05; f.at(); if (i % 20 === 0) f.tick(); } const held = f.at(); for (let i = 0; i < 2400; i++) { t += 0.05; f.at(); } assert(f.phase === "follow" && !f.waiting && held.key === "a:2" && held.li <= 9 && f.at().li === held.li && f.at().tok === held.tok, "a pause was not stood through, still following (" + held.li + ", then " + f.at().li + ")");
    for (let li = 12; li < 16; li++) await say(words(far, li)); const p = f.at(); assert(p.key === "a:2" && p.li >= held.li && p.li - held.li <= 1, "other Gurbani moved the place to " + p.key + ":" + p.li);
    assert(offer && offer.key === "a:700", "the other place was not offered");
    await say(words(it, 8)); await say(words(it, 9)); assert(f.place.li === 9 && !f.waiting && !offer, "reading on after it was not followed (" + f.place.li + (offer ? ", still offered" : "") + ")");
    await say(words(it, 8)); assert(f.place.li === 8, "a pankti said again was not followed back (" + f.place.li + ")");
    for (let i = 0; i < 160; i++) { t += 0.05; f.at(); } for (let li = 12; li < 16; li++) await say(words(far, li)); assert(offer, "no second offer"); const to = await f.take(); assert(to && to.key === "a:700" && f.at().key === "a:700" && !offer, "the offered place was not taken");
    /* the service takes its last words back and sends others: the light does not go back for it, and reading on is followed */
    { let now = 0; const g = new Keeper({ search: async () => [], getItem, nextKey, near: () => ({ key: "a:2", li: 4 }), view: () => null, now: () => now }); await g.start(); const all = [4, 5, 6].flatMap(li => words(it, li)); let i = 1, low = 0, back = 0; const hear = async ws => { for (let k = 0; k < 9; k++) { now += 0.05; const q = g.at(); if (q) { const n = q.li * 100 + q.tok; if (n < low) back++; low = n; } } g.hear([], ws); await new Promise(r => setTimeout(r, 0)); };
      for (; i <= all.length - 6; i++) await hear(all.slice(0, i)); assert(g.kept, "the reader was not followed by one long result"); const n = all.length - 6; await hear(all.slice(0, n - 3)); await hear(all.slice(0, n - 3).concat("ਕਖਗ")); for (i = n + 1; i <= all.length; i++) await hear(all.slice(0, i)); assert(!back, "words taken back took the light back " + back + " times"); assert(g.place.li === 6, "after words taken back, reading on was not followed (" + g.place.li + ")"); g.stop(); }
    /* stopped in Japji's ਸੁਣਿਐ, Follow me closed and opened: the refrain that comes four times is the one just after the stop, from the middle of it too */
    const jp = await getItem("b:japji"), at = jp.lines.findIndex(l => /ਸੁਣਿਐ.*ਸਹਜਿ ਧਿਆਨੁ/.test(l.text)), again = async ws => { t += 5; const g = new Keeper({ search: async () => [], getItem, nextKey, near: () => ({ key: "b:japji", li: at - 4 }), stopped: () => ({ key: "b:japji", li: at, tok: 3 }), view: () => ({ from: { key: "b:japji", li: at - 11 }, to: { key: "b:japji", li: at + 8 } }), now: () => t }); await g.start(); for (let i = 1; i <= ws.length; i++) { t += 0.45; g.hear([], ws.slice(0, i)); await new Promise(r => setTimeout(r, 0)); } const p = g.place; g.stop(); return p && p.li - at; };
    assert(at > 0 && await again(["ਨਾਨਕ", "ਭਗਤਾ", "ਸਦਾ"]) === 1, "from the stop, the refrain just after it was not the one taken"); assert(await again(["ਭਗਤਾ", "ਸਦਾ", "ਵਿਗਾਸ"]) === 1, "the same from the middle of the line was not");
    f.stop(); return "held at pankti " + held.li + " through a pause and another Ang, offered it, read on, back a pankti, then taken";
  });
  await check("§13 Follow me finds a pankti and follows it", async () => {
    const b = document.querySelector("#island > #followBtn");
    assert(b, "the Follow me button is not on the island");
    const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
    assert(b.classList.contains("out") === !SR, SR ? "Follow me is folded on a browser that can listen" : "Follow me shows on a browser that cannot listen");
    if (!window.CrackerAligner) await new Promise((res, rej) => { const s = document.createElement("script"); s.src = "vendor/cracker-aligner.js?v=" + BUILD; s.onload = res; s.onerror = rej; document.head.appendChild(s); });
    const A = window.CrackerAligner, it = await getItem(angKey(2));
    const li = it.lines.findIndex((l, i) => i > 2 && !l.hdr && l.text.split(/\s+/).length >= 6);
    let last = null, t = 0; const logged = [];
    const core = new FollowCore({ Tracker: A.Tracker, foldWord: A.foldWord, getItem, nextKey, near: () => "a:2", now: () => t,
      search: async () => [{ key: "a:2", li, score: 0.9, text: it.lines[li].text }], onPos: p => { last = p; }, onPhase: () => {}, log: ev => logged.push(ev) });
    core.start();
    const say = async l => { for (const w of it.lines[l].text.split(/\s+/)) { t += 400; core.heard(w); await new Promise(r => setTimeout(r, 0)); } };
    await say(li);
    for (let i = 0; i < 80 && core.phase !== "follow"; i++) await new Promise(r => setTimeout(r, 100));     // the lock waits for two more Angs to load
    assert(core.phase === "follow" && last && last.key === "a:2", "no lock on Ang 2 line " + li + " (" + core.phase + ")");
    await say(li + 1);
    assert(last.li >= li + 1, "did not follow to the next pankti (at " + last.li + ")");
    t += FM.IDLE_MS + 1; core.tick();
    assert(core.phase === "search" && core.win === null, "the window was not dropped after the quiet");
    core.stop();
    // §13.10 the log saw the search, the lock, each word followed and the drop
    ["search", "lock", "word", "drop"].forEach(ev => assert(logged.includes(ev), "the Follow me log has no " + ev));
    return "locked on Ang 2 line " + li + ", followed on, dropped after quiet; logged " + logged.length + " entries";
  });
  await check("§13.10 The last day of the Follow me log is a text file", async () => {
    const L = await import("./fmlog.js?v=t150"), n = L.fmLogSize(); if (!n) return "no log on this device";
    const d = L.fmLogDay(), f = L.fmLogFile(), txt = await f.text(); assert(L.fmLogSize() === n, "the stored log changed");
    assert(txt.split("\n").length >= d.list.length + 1 && f.name.endsWith(".txt"), "entries are missing from the file");
    return d.list.length + " of " + n + " entries, " + Math.round(f.size / 1024) + " KB" + (navigator.canShare && navigator.canShare({ files: [f] }) ? ", can be shared" : ", downloads");
  });
  await check("§13.12 Follow me follows what is sung where it is not written", async () => {
    if (!window.CrackerAligner) await new Promise((res, rej) => { const s = document.createElement("script"); s.src = "vendor/cracker-aligner.js?v=" + BUILD; s.onload = res; s.onerror = rej; document.head.appendChild(s); });
    const A = window.CrackerAligner, REF = "ਵਾਹੁ ਵਾਹੁ ਸਚੇ ਪਾਤਿਸਾਹ ਤੂ ਸਚੀ ਨਾਈ";
    const mk = (text, sung) => { const t = text.split(" "); return { text, words: t.map((w, i) => ({ word: w, start: i, end: i + 1, ...(sung && sung[i] ? { sung: sung[i] } : {}) })) }; };
    const lines = [mk("ਸਲੋਕ ਮਃ ੩", [0, "ਮਹਲਾ", "ਤੀਜਾ"]), mk("ਘਟ ਅੰਤਰਿ ਅੰਮ੍ਰਿਤੁ ਰਖਿਓਨੁ; ਗੁਰਮੁਖਿ ਕਿਸੈ ਪਿਆਈ ॥੯॥", [0, 0, 0, 0, 0, 0, 0, REF]),
      mk("ਸਲੋਕ ਮਃ ੩", [0, "ਮਹਲਾ", "ਤੀਜਾ"]), mk("ਬਾਬਾਣੀਆ ਕਹਾਣੀਆ; ਪੁਤ ਸਪੁਤ ਕਰੇਨਿ"), mk("ਜਿ ਸਤਿਗੁਰ ਭਾਵੈ ਸੁ ਮੰਨਿ ਲੈਨਿ; ਸੇਈ ਕਰਮ ਕਰੇਨਿ ॥੧॥")];
    const item = { lines }, far = { key: "a:947", li: 29, score: 0.95, text: REF + " ॥੧॥ ਰਹਾਉ" };
    let last = null, t = 0; const logged = [];
    const core = new FollowCore({ Tracker: A.Tracker, foldWord: A.foldWord, sim: A.sim, getItem: async k => k === "a:951" ? item : null, nextKey: () => null, near: () => "a:951", now: () => t,
      search: async q => /ਪਾਤਿਸਾਹ/.test(q) ? [far] : [{ key: "a:951", li: 1, score: 0.9, text: lines[1].text }], onPos: p => { last = p; }, onPhase: () => {}, log: ev => logged.push(ev) });
    core.start();
    const say = async ws => { for (const w of ws) { t += 400; core.heard(w); await new Promise(r => setTimeout(r, 0)); } };
    await say("ਘਟ ਅੰਤਰਿ ਅੰਮ੍ਰਿਤੁ ਰਖਿਓਨੁ ਗੁਰਮੁਖਿ ਕਿਸੈ ਪਿਆਈ".split(" ")); await new Promise(r => setTimeout(r, 30));
    assert(core.phase === "follow", "no lock (" + core.phase + ")");
    await say((REF + " " + REF).split(" "));
    assert(last.key === "a:951" && last.li === 1 && last.tok === 7, "the sung refrain moved the place to " + last.key + ":" + last.li + "." + last.tok);
    await say("ਸਲੋਕ ਮਹਲਾ ਤੀਜਾ ਬਾਬਾਣੀਆ ਕਹਾਣੀਆ ਪੁਤ ਸਪੁਤ ਕਰੇਨਿ ਜਿ ਸਤਿਗੁਰ".split(" "));
    assert(last.key === "a:951" && last.li === 4, "after the refrain the next lines were not followed (at " + last.key + ":" + last.li + ")");
    assert(logged.includes("sung") && !logged.includes("search.outside"), "the refrain was not taken as sung, or ran an outside search");
    core.stop();
    return "refrain sung twice held on ॥੯॥, ਮਹਲਾ ਤੀਜਾ followed, no jump to Ang 947";
  });
  await check("§14 History: a session counts what was read, not what was skipped", () => {
    const sizes = { "a:10": 20, "a:11": 18, "a:40": 22, "b:japji": 100, "b:jaap": 200 };
    const size = k => sizes[k] || 0, next = k => k.startsWith("a:") ? "a:" + (parseInt(k.slice(2), 10) + 1) : k === "b:japji" ? "b:jaap" : null;
    const at = (key, idx) => ({ key, idx, n: size(key), pv: "" });
    // listening runs on across an Ang's edge: every pankti in between is read
    let t = 0; const s = openSession("paath:p1", "paath:p1", t, "ਪਾਠ");
    step(s, at("a:10", 15), { size, next });
    for (let i = 0; i < 5; i++) { t += 2000; credit(s, 2000, "audio", t); }
    step(s, at("a:11", 4), { size, next });
    let sm = histSummary(s);
    assert(sm.angs.join() === "10,11" && sm.lines === 10, "audio across the edge read " + sm.lines + " panktis on Angs " + sm.angs);
    // a jump far ahead is not read through
    t += 2000; credit(s, 2000, "audio", t);
    step(s, at("a:40", 6), { size, next });
    sm = histSummary(s);
    assert(sm.lines === 11 && s.jumps === 1 && angSpans(sm.angs).length === 2, "the jump to Ang 40 was filled in (" + sm.lines + " panktis)");
    assert(s.from.key === "a:10" && s.from.idx === 15 && s.to.key === "a:40" && s.to.idx === 6, "start or stop pankti wrong");
    assert(s.act < HIST.MIN_MS && sm.lines >= HIST.MIN_LINES && keepable(s), "a short session that went through " + sm.lines + " panktis was not kept");
    // Nitnem: all the Banis are one session, each with its share read
    assert(groupOf("bani:japji") === "nitnem" && groupOf("bani:sohila") === "nitnem" && groupOf("paath:x") === "paath:x", "groups");
    const n = openSession("nitnem", "bani:japji", 0, "");
    step(n, at("b:japji", 0), { size, next });
    for (let i = 1; i <= 99; i++) { credit(n, 1000, "follow", i * 1000); step(n, at("b:japji", i), { size, next }); }
    for (let i = 0; i < 60; i++) { credit(n, 1000, "follow", 1e5 + i * 1000); step(n, at("b:jaap", i), { size, next }); }
    const nb = histSummary(n).banis;
    assert(nb.length === 2 && nb[0].done && nb[0].pct === 100 && nb[1].pct === 30 && !nb[1].done, "Nitnem shares " + nb.map(b => b.id + " " + b.pct + "%").join(", "));
    // too short and too little is not kept
    const tiny = openSession("free", "free", 0, ""); step(tiny, at("a:10", 0), { size, next }); credit(tiny, 5000, "hand", 5000);
    assert(!keepable(tiny), "a five-second glance was kept");
    return "audio fills 10 panktis across an Ang, a jump is not filled, Japji 100% and Jaap 30% in one Nitnem";
  });
  await check("§14.7 one reading stays one session: a misheard place or a look elsewhere is a jump, not a new session", () => {
    const sizes = { "a:10": 20, "a:11": 18, "a:300": 25, "b:japji": 100 };
    const size = k => sizes[k] || 0, next = k => k.startsWith("a:") ? "a:" + (parseInt(k.slice(2), 10) + 1) : null, deps = { size, next };
    const at = (key, idx, ctx = "paath:p") => ({ key, idx, n: size(key), pv: "", ctx });
    // drive samples the way the page does: a far move or another kind starts a peek
    const drive = (s, a, g, t) => {
      if (!s.exc && (g !== s.g || isFar(s, a, deps)) && falseStart(s, a, g, deps)) { restartAt(s, a, g, "", deps); credit(s, 2000, "follow", t); return "restart"; }
      if (!s.exc && (g !== s.g || isFar(s, a, deps))) { peekStart(s, a, g, t); credit(s, 2000, "follow", t); if (g === s.g) step(s, a, deps); return null; }
      credit(s, 2000, "follow", t);
      if (s.exc) return peekStep(s, a, g, t, deps);
      step(s, a, deps); return null;
    };
    let t = 0; const s = openSession("paath:p", "paath:p", 0, "ਪਾਠ");
    for (let i = 0; i <= 10; i++) drive(s, at("a:10", i), "paath:p", t += 2000);
    // misheard: Ang 300 for 20 s, then a Bani for 10 s, then back two panktis on
    for (let i = 0; i < 10; i++) drive(s, at("a:300", 5 + i), "paath:p", t += 2000);
    for (let i = 0; i < 5; i++) drive(s, at("b:japji", 40 + i, "bani:japji"), "nitnem", t += 2000);
    const r = drive(s, at("a:10", 12), "paath:p", t += 2000);
    for (let i = 13; i < 20; i++) drive(s, at("a:10", i), "paath:p", t += 2000);
    const sm = histSummary(s);
    assert(r === "back" && !s.exc, "the return was not seen (" + r + ")");
    assert(sm.angs.join() === "10" && s.items["a:10"].r.length === 1 && s.items["a:10"].r[0][0] === 0 && s.items["a:10"].r[0][1] === 19, "Ang 300 counted or a gap left: " + JSON.stringify(s.items));
    assert(s.jl.length === 1 && s.jl[0].back === 1 && s.jl[0].to.key === "a:300" && s.jl[0].from.idx === 10, "the jump was not noted: " + JSON.stringify(s.jl));
    assert(s.act === 2000 * 34, "time during the jump was not kept (" + s.act + ")");
    // a real move: another kind for longer than a peek
    const m = openSession("paath:p", "paath:p", 0, "ਪਾਠ"); t = 0;
    for (let i = 0; i <= 10; i++) drive(m, at("a:10", i), "paath:p", t += 2000);
    let sp = null;
    for (let i = 0; !sp && i < 200; i++) { const x = drive(m, at("b:japji", i, "bani:japji"), "nitnem", t += 2000); if (x && x.split) sp = x.split; }
    assert(sp && sp.g === "nitnem" && m.act === 2000 * 11 && m.jl.length === 0, "the move to Japji did not end the Paath session where it began");
    const n = fromSplit(sp, sp.ctx, "", deps);
    assert(n.start === sp.t0 && n.act > HIST.PEEK_MS && histSummary(n).banis[0].read > 50, "the Japji session did not start at the move");
    // a false start: Follow me's first match on Ang 736, corrected to Ang 1314 a few seconds later
    sizes["a:1314"] = 38; sizes["a:1315"] = 30;
    const f = openSession("paath:p", "paath:p", 0, "ਪਾਠ"); t = 0;
    drive(f, at("a:736", 13), "paath:p", t += 2000); drive(f, at("a:736", 14), "paath:p", t += 2000);
    const fr = drive(f, at("a:1314", 5), "paath:p", t += 2000);
    for (let i = 6; i < 38; i++) drive(f, at("a:1314", i), "paath:p", t += 2000);
    for (let i = 0; i < 3; i++) drive(f, at("a:1315", i), "paath:p", t += 2000);
    // read back over the Ang's start: two panktis of Ang 1314 again, then on
    drive(f, at("a:1314", 36), "paath:p", t += 2000);
    for (let i = 3; i < 6; i++) drive(f, at("a:1315", i), "paath:p", t += 2000);
    const fs = histSummary(f);
    assert(fr === "restart" && f.from.key === "a:1314" && f.from.idx === 5, "the session still starts at the wrong first match: " + JSON.stringify(f.from));
    assert(fs.angs.join() === "1314,1315" && !f.exc, "Ang 736 counted, or a step back over the Ang's start made a jump: " + fs.angs.join() + (f.exc ? " (a peek)" : ""));
    assert(f.jl.length === 1 && f.jl[0].start === 1 && f.jl[0].from.key === "a:736", "the corrected first match was not noted once: " + JSON.stringify(f.jl));
    return "Ang 300 and Japji were peeks: one session, Ang 10 read 0–19, one jump noted; a 3-minute stay became its own session; a wrong first match was dropped and noted; a step back over an Ang's start is no jump";
  });
  await check("§7.14 Search by meaning: its index, tokenizer and pankti places", async () => {
    const { makeTokenizer } = await import("./meaningmodel.js?v=t150");
    const get = (f, how) => fetch(MEANING_BASE + f, { cache: "no-cache" }).then(r => { assert(r.ok, f + " HTTP " + r.status); return r[how](); });
    const ix = await get("index.json", "json");
    assert(ix.vectors.rows >= ix.docs.n && ix.vectors.dim > 0 && ix.model.bytes > 1e6, "index sizes");
    const enc = makeTokenizer(await get(ix.model.vocab, "text"));
    const ids = enc("Waheguru's Naam — the Guru's grace, naïvely!", 128).join();
    assert(ids === "101,22894,13910,14129,1005,1055,6583,3286,1517,1996,11972,1005,1055,4519,1010,15743,2135,999,102", "tokens " + ids);
    const last = Math.floor((ix.docs.n - 1) / ix.docs.perShard);
    const rows = [...await get("docs/0.json", "json"), ...await get("docs/" + last + ".json", "json")];
    for (const [locs] of [rows[0], rows[rows.length - 1]]) for (const [k, li] of locs) {
      assert(/^a:\d+$/.test(k) || baniById(k.slice(2)), "unknown place " + k);
      const it = await getItem(k); assert(li >= 0 && li < it.lines.length, k + " has no line " + li);
    }
    let q = "";
    const m = await import("./meaning.js?v=t150");
    if (m.meaningAgreed()) {     // downloaded on this device: one real query (no new download)
      await m.loadMeaning();
      const res = await m.searchMeaning("air is the guru, water the father and the earth the great mother");
      assert(res && res.slice(0, 3).some(r => r.locs[0][0] === "a:8"), "Pavan guru… not in the top 3: " + (res || []).slice(0, 3).map(r => r.locs[0][0]));
      q = " · a test query finds Ang 8";
    }
    return ix.docs.n + " panktis, " + Math.round((ix.model.bytes + ix.vectors.bytes) / 1e6) + " MB" + q;
  });
  await check("§12.7 a download is the clip cut from its mp3", async () => {
    const { buildAudio } = await import("./download.js?v=t150");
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
  await check("§5.2 §5.8 reading by hand moves the head and lights its line; with Follow me on it never does", async () => {
    assert(player.paused, "pause the audio and run it again");
    while (Date.now() < app.landingUntil) await new Promise(r => setTimeout(r, 200));
    const ctx = activeCtx(), before = getHead(ctx), y0 = window.scrollY;
    const frames = () => new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r)));
    const same = (h, at) => h && at && headKey(h) === at.key && h.idx === at.idx;
    let verdict = null; const onRec = r => { verdict = r; }; bus.on("recenter", onRec);
    const hl0 = settings.hlMode; settings.hlMode = "sentence";       // §5.8 lit only with the highlight on (restored below, never saved)
    try {
      document.body.classList.add("fm-on");                       // Follow me: the hand's scroll is not reading
      assert(!handReading(), "Follow me on should not count as reading by hand");
      userGesture(); scrollToY(y0 + zone().lh * 4); await frames(); saveViewNow();
      const h1 = getHead(ctx);
      assert(h1 === before || same(h1, before && { key: headKey(before), idx: before.idx }), "the head moved while Follow me was on");
      document.body.classList.remove("fm-on");
      userGesture(); scrollToY(y0 + zone().lh * 8); await frames(); saveViewNow();
      const at = lineAtY(readingY());
      assert(same(getHead(ctx), at), "the head should be the line being read, " + (at && at.key + ":" + at.idx));
      evaluate();
      assert(verdict && !verdict.show, "Recenter should not be offered while reading by hand");
      // §5.8 the head's line is lit, and only that line; no band is drawn
      assert(document.body.classList.contains("hand"), "body.hand should be on while reading by hand");
      assert(!document.getElementById("readBand"), "no reading band should be drawn");
      // §5.8 after a hand scroll the highlight is quiet; a touch that raises the UI lights the active line
      const litNow = () => document.querySelectorAll("#stream .line.read");
      assert(!litNow().length, "the highlight should stay hidden after a hand scroll (" + litNow().length + " lit)");
      revealReading();
      const lit = litNow();
      assert(lit.length === 1 && lit[0] === lineEl(at.key, at.idx), "a touch should light the line read (" + lit.length + " lit)");
      settings.hlMode = "off"; paintReading();
      assert(!litNow().length, "highlight Off: nothing lit while reading by hand");
      // §5.5 a far rest is a jump: the line left behind goes on Undo
      let far = "far case skipped (page too short)";
      const near = getHead(ctx), n0 = (app.hist[ctx] || { undo: [] }).undo.length;
      const yFar = window.scrollY + window.innerHeight * 2.5;
      if (document.documentElement.scrollHeight - window.innerHeight > yFar) {
        userGesture(); scrollToY(yFar); await frames(); saveViewNow();
        const u = (app.hist[ctx] || { undo: [] }).undo, top = u[u.length - 1];
        assert(top && top.key === headKey(near) && top.idx === near.idx, "a far fling should put the line left behind on Undo");
        u.pop(); if (u.length > n0) u.length = n0;               // leave the reader's Undo as it was
        far = "far fling went on Undo";
      }
      return "took " + at.key + ":" + at.idx + ", quiet after the scroll, lit on touch, none with Off; " + far;
    } finally {
      settings.hlMode = hl0; paintReading();
      document.body.classList.remove("fm-on");
      bus.off("recenter", onRec);
      if (before) setHead(ctx, before);
      scrollToY(y0); await frames(); saveViewNow();
    }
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
  return out;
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
  { /* §13.13 the whole of Follow me on the page, with a made-up reader in place of the microphone */
    const b = document.createElement("button"); b.id = "fmDemo"; b.textContent = "▶ Watch Follow me with a made-up reader";
    b.onclick = async () => {
      if (fmOn()) { fmStop("demo"); fmListenWith(null); return; }
      const { reader } = await import("../tools/followme/demo.mjs?v=" + BUILD), how = new URLSearchParams(location.search).get("selftest"), a = how === "far" ? { key: "a:700", idx: 12 } : lineAtY(readingY());
      const items = {}; for (let k = a.key, i = 0; k && i < 3; k = nextKey(k), i++) items[k] = await getItem(k);
      if (how === "other") items["a:700"] = await getItem("a:700");
      fmListenWith(reader(items, a.key, a.idx, how)); box.style.display = "none"; fmStart();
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
