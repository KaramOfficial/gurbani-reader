/* Follow me replay: a simulated reader and a simulated speech service (SPEC 13.13).

   NOTHING HERE IS A REAL VOICE. A reader is made from the reader app's own
   lines and word timings (sped up, slowed, paused, skipping, repeating,
   starting mid-line), and what the browser's speech service would send back
   is made up around it: modern spellings, misheard, dropped, merged and split
   words, a delay, guesses that change, sessions that end. It compares two
   followers on the same readings; it does not say how either does with a
   person. Pure: no page, no imports. */

export function rng(seed) { let a = seed >>> 0; return () => { a |= 0; a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }
const norm = r => Math.sqrt(-2 * Math.log(1 - r())) * Math.cos(2 * Math.PI * r());
const between = (r, a, b) => a + (b - a) * r();
const pick = (r, a) => a[Math.floor(r() * a.length)];
const bare = s => s.replace(/[\s;.,।॥੦-੯₀-₉'"\-:]/g, "");

/* ---------- what is said ---------- */
/* a line's spoken words: [{ w, tok, ref }], the sung form where there is one */
export function spoken(line) {
  const out = [], W = line.words || []; let wp = 0;
  String(line.text || "").split(/\s+/).filter(Boolean).forEach((t, tok) => {
    let tw = null;
    if (wp < W.length && t.replace(/[;,.]$/, "") === W[wp].word.replace(/[;,.]$/, "")) tw = W[wp++];
    const say = tw && tw.sung ? tw.sung.split(/\s+/) : bare(t) ? [t] : [];
    say.forEach(w => { if (bare(w)) out.push({ w: bare(w), tok, ref: tw ? Math.max(0.15, (tw.end - tw.start) / say.length) : 0.5, brk: /;$/.test(t) ? 2 : /,$/.test(t) ? 1 : 0 }); });
  });
  return out;
}
/* plan: [{ key, li, tok?, words?, lines?, pause? }] stretches read one after another.
   → [{ key, li, tok, w, t0, t1, ev? }], ev names what the reader just did.
   breath: the seconds of quiet at a line's end. rests: [[after s, s of quiet]], a breath at the first line's end after that time. speed: word number → how much faster than wps. */
export function readAloud(plan, items, { wps: base = 2.2, r, headers = 0.85, jitter = 0.2, breath = null, rests = null, speed = null }) {
  const due = (rests || []).slice();
  const out = []; let t = 1, wps = base;
  const syl = w => 0.6 + (w.match(/[ਾੀੇੈੋੌੂਆਈਏਐਓਔਊ]/g) || []).length * 0.55 + (w.match(/[ਕ-ੜਅੳੲੴ]/g) || []).length * 0.35;
  for (const st of plan) {
    t += st.pause || 0;
    let li = st.li, n = 0, first = true, lines = 0; const it = items[st.key];
    while (li < it.lines.length && n < (st.words || 1e9) && lines < (st.lines || 1e9)) {
      const L = it.lines[li], ws = spoken(L);
      if (L.hdr && r() > headers && !first) { li++; lines++; continue; }
      ws.forEach((x, i) => {
        if (first && st.tok && i < st.tok) return;
        if (n >= (st.words || 1e9) || st.until && lines === st.lines - 1 && i >= st.until) return;
        if (speed) wps = base * speed(out.length);
        const d = 0.5 * syl(x.w) / 1.9 + 0.5 * Math.min(2.2, x.ref) / 0.95;
        const dur = Math.max(0.11, 0.8 / wps * d * Math.exp(jitter * norm(r)));
        out.push({ key: st.key, li, tok: x.tok, w: x.w, t0: t, t1: t + dur, ev: first ? st.ev || null : null });
        first = false; n++; t += dur;
        if (x.brk) t += between(r, 0.02, 0.22) * x.brk * Math.min(1.4, 2.2 / wps);
        if (r() < 0.03) t += between(r, 0.2, 0.5);
      });
      if (ws.length) t += breath ? between(r, breath[0], breath[1]) : between(r, 0.12, 0.65) * Math.min(1.5, 2.2 / wps);
      if (due.length && t >= due[0][0]) t += due.shift()[1];
      li++; lines++;
    }
  }
  return out;
}

/* ---------- what the speech service hears ---------- */
const MODERN = "ਹੈ ਦੇ ਨੂੰ ਵਿੱਚ ਕਰ ਦੀ ਦਾ ਅਤੇ ਤੋਂ ਇਹ ਨਾਲ ਲਈ ਹੋ ਗਿਆ ਵੀ ਇੱਕ ਕੀ ਜੀ ਨਹੀਂ ਸੀ ਤੇ ਹਨ ਮੈਂ ਤੂੰ ਉਹ ਜਾ ਰਿਹਾ ਕਿਹਾ ਵਾਲੇ ਆਪਣੇ ਕੋਈ ਸਭ ਬਾਅਦ ਸਿੰਘ ਪਰ ਜਦੋਂ ਹੁਣ ਕਿਉਂ ਦਿਨ ਘਰ ਪੰਜਾਬ ਰਾਤ ਲੋਕ".split(" ");
const PAIRS = [["ਵ", "ਬ", .12], ["ਬ", "ਵ", .04], ["ਯ", "ਜ", .25], ["ਜ", "ਯ", .02], ["ਣ", "ਨ", .2], ["ਨ", "ਣ", .04], ["ੜ", "ਰ", .12], ["ਰ", "ੜ", .03], ["ਧ", "ਦ", .08], ["ਭ", "ਪ", .06], ["ਭ", "ਬ", .05], ["ਘ", "ਗ", .08], ["ਝ", "ਜ", .1], ["ਢ", "ਡ", .1], ["ਥ", "ਤ", .07], ["ਠ", "ਟ", .1], ["ਛ", "ਚ", .08], ["ਖ", "ਕ", .05],
  ["ੈ", "ੇ", .12], ["ੇ", "ੈ", .05], ["ੋ", "ੌ", .04], ["ੌ", "ੋ", .15], ["ੁ", "ੂ", .06], ["ੂ", "ੁ", .08], ["ਿ", "ੀ", .05], ["ੀ", "ਿ", .05], ["ੰ", "", .12], ["ਂ", "", .25], ["ਁ", "", .8], ["ਹ", "", .1], ["ੁ", "", .06], ["ਿ", "", .06], ["ਉ", "ਓ", .2], ["ਇ", "ਏ", .15], ["ਐ", "ਏ", .15], ["ਅ", "", .04], ["੍ਰ", "ਰ", .2]];
const CONS = "ਸਹਕਖਗਘਚਛਜਝਟਠਡਢਣਤਥਦਧਨਪਫਬਭਮਯਰਲਵੜ";
function mishear(w, r, noise) {
  let s = w.replace(/[ਿੁ]$/, m => r() < 0.93 ? "" : m).replace(/ੴ/, "ਇੱਕ ਓਅੰਕਾਰ");
  if (!s) s = w;
  let o = "";
  for (const ch of s) {
    let c = ch;
    for (const [a, b, p] of PAIRS) if (a === ch && r() < p * noise) { c = b; break; }
    if (r() < 0.02 * noise) c = "";
    else if (CONS.includes(ch) && r() < 0.025 * noise) c = pick(r, CONS);
    o += c;
  }
  if (r() < 0.12) o = o.replace(/^(.[ਿੁ]?)([ਕ-ਹ])/, "$1ੱ$2");      // the addak modern spelling adds
  return o || s;
}
/* spoken words → the service's events in time order:
   { t, type: "start" } { t, type: "end", err? } { t, type: "result", index, results: [{ text, final, conf }] }
   style: "desk"  one long session, a changing guess, then a final with a confidence
          "phone" each pause ends the session; the mic takes a moment to come back
          "cum"   as phone, and every guess arrives as another "final" result holding all of it so far, confidence 0
                  (how Chrome on Android is widely reported to behave)
   live: 1, as Chrome on Karam's phone sent his own reading on Dec 27, 2026: a phrase stays open for half a minute and more, over pauses; most words come
          as their beginning first; every 9 s or so the last 2 to 6 words are taken back, half the time for good; every 14 s or so nothing is heard
          for 1.5 to 6 s, and what was said then never comes
   deaf: with live, the s nothing is heard for each time, [6, 11] as the longest in his log
   conf: what a real final's confidence is (some browsers always say 0). stalls: how often a slow moment comes, up to `stall` s */
const N0 = w => w.length ? w[w.length - 1].t1 : 0;
export function listen(words, { r, noise = 1, style = "desk", drop = 0.045, wrong = 0.05, lag = 0.45, sessions = [55, 200], net = 0, conf = 0.85, stalls = 0.02, stall: slow = 1.6, live = 0, deaf: hush = null }) {
  const deaf = [], split = live ? 4 : 0.55; if (live) for (let d = between(r, 4, 20); d < (N0(words)); d += between(r, 8, 20)) deaf.push([d, d += hush ? between(r, hush[0], hush[1]) : 1.5 + 4.5 * r() * r()]);
  const ev = [], N = words.length, end = N ? words[N - 1].t1 + 3 : 0; let i = 0, t = 0.2;
  while (i < N) {
    const live = t; ev.push({ t: live, type: "start" });
    { let j = i; while (j < N && words[j].t1 < live) j++; if (j < N) ev.push({ t: Math.max(live, words[j].t0) + 0.08, type: "speech" }); }
    const until = live + (net ? between(r, 12, 40) : between(r, sessions[0], sessions[1])); let results = [], idx = 0, over = false, last = live, err = null;
    while (i < N && words[i].t0 < live - 0.05) i++;                                  // said while the mic was down: lost
    while (i < N && !over) {
      const cap = words[i].t0 + (live ? between(r, 20, 45) : between(r, 7, 16)), utt = [];
      do { utt.push(words[i]); i++; } while (i < N && words[i].t0 - words[i - 1].t1 < split && words[i].t0 < cap && words[i].t0 < until);
      if (i < N && words[i].t0 >= until) { over = true; err = net ? "network" : null; }
      if (style !== "desk" && (i >= N || words[i].t0 - words[i - 1].t1 >= split)) over = true;
      /* each heard piece: text, when it first shows, its first wrong guess and when that is put right */
      const bits = [];
      for (let k = 0; k < utt.length; k++) {
        const u = utt[k]; if (r() < drop * noise || deaf.some(d => u.t1 > d[0] && u.t1 < d[1])) continue;
        let txt = r() < wrong * noise ? pick(r, MODERN) : mishear(u.w, r, noise), t1 = u.t1;
        if (k + 1 < utt.length && r() < 0.05) { k++; txt += mishear(utt[k].w, r, noise); t1 = utt[k].t1; }
        else if (txt.length >= 5 && r() < 0.05) { const c = 2 + Math.floor(r() * (txt.length - 3)); txt = txt.slice(0, c) + " " + txt.slice(c); }
        const show = t1 + Math.max(0.18, lag + 0.13 * norm(r)), g = r();
        bits.push({ txt, show, first: g < (live ? 0.6 : 0.2) ? txt.slice(0, Math.max(1, Math.ceil(txt.length * 0.6))) : g < (live ? 0.7 : 0.33) ? mishear(u.w, r, noise * 3) : null, fix: show + between(r, 0.2, 0.75) });
      }
      if (!bits.length) continue;
      if (live) for (let k = 4 + Math.floor(20 * r()); k < bits.length; k += 8 + Math.floor(35 * r())) { const from = bits[k].show + between(r, 0.1, 0.6), to = r() < 0.5 ? 1e9 : from + between(r, 0.2, 1.8); for (let q = k - 1 - Math.floor(5 * r()); q <= k; q++) if (q >= 0) bits[q].off = [from, to]; }
      const lastSaid = utt[utt.length - 1].t1, fin = Math.max(bits[bits.length - 1].show, lastSaid + 0.3) + between(r, 0.15, 0.6);
      let g = Math.max(last, bits[0].show), prev = null, stall = 0;
      while (g < fin) {
        const now = bits.filter(b => b.show <= g && !(b.off && g >= b.off[0] && g < b.off[1])).map(b => b.first && b.fix > g ? b.first : b.txt).join(" ");
        if (now && now !== prev) {
          if (style === "cum") { results = results.concat([{ text: now, final: true, conf: 0 }]); ev.push({ t: g, type: "result", index: results.length - 1, results }); }
          else { results = results.slice(0, idx).concat([{ text: now, final: false, conf: 0 }]); ev.push({ t: g, type: "result", index: idx, results }); }
          prev = now;
        }
        if (r() < stalls) stall = between(r, 0.5, slow);                                  // a slow moment on the connection
        g += between(r, 0.12, 0.34) + stall; stall = 0;
      }
      const ft = Math.max(g, fin), full = bits.filter(b => !b.off || b.off[1] < 1e9).map(b => r() < 0.03 * noise ? mishear(b.txt, r, noise) : b.txt).join(" ");
      if (style === "cum") { results = results.concat([{ text: full, final: true, conf }]); ev.push({ t: ft, type: "result", index: results.length - 1, results }); }
      else { results = results.slice(0, idx).concat([{ text: full, final: true, conf }]); ev.push({ t: ft, type: "result", index: idx, results }); idx++; }
      last = ft + 0.01;
      if (over) break;
    }
    const off = last + between(r, 0.03, 0.25); if (i >= N) break;
    ev.push({ t: off, type: "end", err });
    t = off + (style === "desk" ? between(r, 0.2, 0.6) : between(r, 0.3, 0.8)) + (err ? between(r, 0.3, 2) : 0);
  }
  return { ev: ev.sort((a, b) => a.t - b.t), end };
}

/* ---------- how a follower did ----------
   shown: [{ t, key, li, tok }] each change of the place on screen (key null: none) */
export function score(words, shown) {
  const speak = (a, b) => a.key === b.key && a.li === b.li;
  const at = t => { let lo = 0, hi = shown.length - 1, k = -1; while (lo <= hi) { const m = lo + hi >> 1; if (shown[m].t <= t) { k = m; lo = m + 1; } else hi = m - 1; } return k < 0 ? null : shown[k].key ? shown[k] : null; };
  /* when each spoken word was first shown as reached */
  const lags = [];
  const reach = (p, k) => { for (let j = k; j < Math.min(words.length, k + 40); j++) { const w = words[j]; if (speak(w, p)) { if (j === k || !speak(w, words[k])) return p.tok >= w.tok; if (p.tok >= words[k].tok) return true; } } return false; };
  const n = words.length; let find = null, k0 = 0;
  for (let k = 0; k < n && find == null; k++) for (const p of shown) if (p.key && p.t >= words[k].t0 && p.t < (words[k + 1] ? words[k + 1].t0 : 1e9) && words.slice(Math.max(0, k - 5), k + 2).some(w => speak(w, p))) { find = p.t - words[0].t0; k0 = k + 1; break; }
  for (let k = k0; k < n; k++) {
    const w = words[k]; let lag = 8;
    const s0 = at(w.t0 - 1.5); if (s0 && reach(s0, k)) { lags.push(-1.5); continue; }
    for (const p of shown) { if (p.t <= w.t0 - 1.5) continue; if (p.t > w.t0 + 8) break; if (p.key && reach(p, k)) { lag = p.t - w.t0; break; } }
    lags.push(lag);
  }
  /* ten looks a second while the reader reads */
  let old = 0, ahead = 0, still = 0, held = 0, heldAt = null, over = 0, looks = 0, right = 0, near = 0, wrongRun = 0, stuck = 0, jumps = 0, cand = null, lastSpot = null, lastP = null, k = 0, idle = 0;
  const t0 = find == null ? Infinity : words[0].t0 + find;
  for (let t = t0; t < words[n - 1].t1; t += 0.1) {
    while (k + 1 < n && words[k + 1].t0 <= t) k++;
    if (t > words[k].t1 + 1.2) { idle++; held = 0; const p = at(t); if (p && p.key === words[k].key) { let j = k; while (j + 1 < n && !speak(words[j], p) && j < k + 30) j++; while (j + 1 < n && speak(words[j], p) && words[j].tok < p.tok) j++; if (speak(words[j], p)) over = Math.max(over, j - k - 1); } continue; }                               // the reader is silent
    looks++; const p = at(t), nw = t > words[k].t1 && k + 1 < n && !words[k + 1].ev ? words[k + 1] : null, on = p && speak(p, words[k]) ? words[k] : p && nw && speak(p, nw) ? nw : null, ok = !!on;      // between two lines, the one about to be said is right too
    if (ok) { right++; wrongRun = 0; if (Math.abs(p.tok - on.tok) <= 1) near++; } else { wrongRun += 0.1; stuck = Math.max(stuck, wrongRun); }
    if (p && !ok && p.key === words[k].key) { if (p.li < words[k].li) old++; else ahead++; }
    const h = p && p.key + p.li + "." + p.tok; held = h === heldAt ? held + 0.1 : 0; heldAt = h; still = Math.max(still, held);
    /* a wrong jump: the place goes, not to the line after, to a line the reader is nowhere near */
    const spot = p && p.key + ":" + p.li;
    if (p && spot !== lastSpot) { const next = lastP && lastP.key === p.key && p.li - lastP.li >= 0 && p.li - lastP.li <= 1 || lastP && lastP.key !== p.key && p.li === 0; cand = !next && !words.slice(Math.max(0, k - 14), k + 15).some(w => speak(w, p)) ? t : null; lastSpot = spot; lastP = p; }
    if (cand != null && t - cand > 0.25) { jumps++; cand = null; }
  }
  /* finding the reader again after what they did */
  const back = [];
  words.forEach((w, k) => { if (!w.ev || k === 0) return; let ok = null; for (let t = w.t0; t < w.t0 + 25; t += 0.1) { let j = k; while (j + 1 < n && words[j + 1].t0 <= t) j++; const p = at(t); if (p && speak(p, words[j])) { if (ok == null) ok = t; if (t - ok >= 1) break; } else ok = null; } back.push({ ev: w.ev, s: ok == null ? 25 : ok - w.t0 }); });
  /* from t100, over the whole session, the quiet and the other voices after it too: steps back on the screen the reader did not take
     (one to where they are while they are silent is not one),
     times it went to a text the reader is not in, and the panktis it went on or back while the reader was silent */
  let backs = 0, away = 0, drift = 0; { const own = new Set(words.map(w => w.key)); for (const k of [...own]) if (k[0] === "a") own.add("a:" + (+k.slice(2) + 1)); let p = null, j = 0, from = null; for (const s of shown) { if (s.t < t0 || !s.key) continue; while (j + 1 < n && words[j + 1].t0 <= s.t) j++; const w = words[j];
    if (p && p.key === s.key && s.li < p.li && !(s.t > w.t1 + 1 && s.key === w.key && s.li >= w.li) && !words.some(x => x.ev && s.t - x.t0 > -0.5 && s.t - x.t0 < 12)) backs++;
    if (!own.has(s.key) && (!p || p.key !== s.key)) away++;
    if (s.t > w.t1 + 1) { if (own.has(s.key) && s.key === w.key && (j + 1 >= n || s.t < words[j + 1].t0)) drift = Math.max(drift, Math.abs(s.li - w.li)); } p = s; } }
  return { old, ahead, still, over, find, lags, looks, right, near, stuck, jumps, back, backs, away, drift, mins: n ? (words[n - 1].t1 - words[0].t0) / 60 : 0 };
}
