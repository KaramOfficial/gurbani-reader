/* Follow me — the follower itself (§13). Pure: no DOM, no imports, so the
   same file runs in the page and in a Node test. Everything it needs comes
   in through the constructor.

   Two phases (§13.2):
   - SEARCH: every heard word goes into a short rolling buffer; every couple
     of words the last ~10 are sent to the Pankti Search matcher over all of
     Gurbani (the same quick search as the mic in Search). A confident hit
     LOCKS: the reader's place is found.
   - FOLLOW: a Cracker tracker (vendor/cracker-aligner.js, unedited) runs
     over a WINDOW only: a couple of lines behind the found pankti and about
     two Angs ahead. Each heard word moves it; the window is refilled ahead
     as the reader nears its end. If nothing moves the place forward for
     IDLE_MS, the window is dropped and it is back to SEARCH, listening,
     until the reader speaks again. While following, words that keep not
     fitting also run the outside search, so a jump to another place is
     found without waiting for the idle drop; and LOST words in a row that
     reach no new ground mean the place is lost (the Cracker tracker can
     freeze its display when the reader skips ahead): the window goes and
     the newest words search again at once (§13.4). */

export const FM = {
  QUERY_MAX: 10,       // words sent to the search
  QUERY_MIN: 4,        // fewer than this never search
  QUERY_EVERY: 2,      // new words between searches
  LOCK_HIGH: 0.78,     // the matcher's "high" band: locks on a clear or repeated hit
  LOCK_MED: 0.62,      // "medium": locks only when it repeats and stands clear
  CLEAR_BY: 0.06,      // a different pankti this close to the top is a rival
  STANDS_OUT: 0.15,    // a medium hit this far above any rival is no accident
  NEAR_PREF: 0.04,     // a twin near the reader wins over a far one within this much
  BEHIND_LINES: 2,     // window starts this many lines before the found pankti
  AHEAD: 650,          // window holds about this many words ahead (~2 Angs)
  REFILL: 200,         // refill when this close to the window's end
  IDLE_MS: 20000,      // no forward progress this long: back to SEARCH
  STRAY: 8,            // words without progress before the outside search runs
  LOST: 24,            // words heard with no new ground: the place is lost, search again now
  KEEP: 8,             // of those, the newest words kept to search with
  SEARCH_MS: 8000,     // a search that takes longer than this is given up
  RELOCATE: 0.6,       // outside hit needed to move a following window (repeated,
  RELOCATE_BY: 0.2,    //   and this far above any rival)
};

export const textKey = t => String(t || "").replace(/[\s;,.॥।੦-੯]+/g, "");

/* §13.12 what is sung where it differs from what is written: each text token's
   sung form, or null. The timed words carry it (ਮਃ → ਮਹਲਾ, ੫ → ਪੰਜਵਾ, a verse
   marker's refrain or repeated line); tokens and timed words pair as the
   screen pairs them (vishraam marks aside). */
const bareTok = s => s.replace(/[;,.]$/, "");
export function sungTokens(line) {
  const W = line.words || [], toks = String(line.text || "").split(/\s+/).filter(Boolean);
  let wp = 0;
  return toks.map(t => {
    if (wp < W.length && bareTok(t) === bareTok(W[wp].word)) return W[wp++].sung || null;
    return null;
  });
}

export class FollowCore {
  /* deps: { Tracker, foldWord, sim(a, b) (optional), search(text) -> Promise<[{key, li, score, text}]>,
             getItem(key) -> Promise<{lines:[{text}]}>, nextKey(key), near() -> key|null,
             now(), onPos(pos|null), onPhase(phase) } */
  constructor(deps) {
    this.d = deps;
    this.log = deps.log || (() => {});       // §13.10 the detailed log (the page passes flog)
    this.phase = "off";
    this.reset();
  }
  reset() {
    this.buf = []; this.newSince = 0; this.inflight = false; this.again = false;
    this.lastPick = null; this.streak = 0; this.gen = (this.gen || 0) + 1;
    this.tracker = null; this.win = null; this.maxIdx = -1; this.lastIdx = -1;
    this.sinceProgress = 0; this.lastProgressAt = 0; this.refilling = false; this.fresh = 0;
    this.inSung = null;
  }
  setPhase(p) { if (this.phase !== p) { this.log("phase", { from: this.phase, to: p }); this.phase = p; this.d.onPhase && this.d.onPhase(p); } }
  /* where the window's word i is, for the log: "a:12:4.2" = Ang 12, pankti 4, word 2 */
  at(i) { const W = this.win && this.win.words; if (!W || !W.length) return null; const w = W[Math.max(0, Math.min(i, W.length - 1))]; return w.key + ":" + w.li + "." + w.tok; }
  start() { this.reset(); this.setPhase("search"); }
  stop() { this.reset(); this.setPhase("off"); this.d.onPos && this.d.onPos(null); }
  /* back to listening: forget the window, keep the screen where it is */
  drop(why = "drop") {
    if (this.phase === "follow") this.log("drop", { why, at: this.at(this.lastIdx), furthest: this.at(this.maxIdx), quietMs: this.d.now() - this.lastProgressAt });
    this.reset(); this.setPhase("search"); this.d.onPos && this.d.onPos(null);
  }
  /* lost while the reader keeps reading: like drop, but the newest words
     stay and search at once, so the place is found again within a line */
  relost() {
    const keep = this.buf.slice(-FM.KEEP);
    this.log("lost", { words: this.fresh, at: this.at(this.lastIdx), furthest: this.at(this.maxIdx), mode: this.tracker && this.tracker.snapshot().mode, searchWith: keep.join(" ") });
    this.drop("lost");
    this.buf = keep; this.newSince = keep.length;
    this.query(false);
  }
  /* results arrived late after a gap (>1.5 s): Cracker's own grace for late, batched words */
  gap(ms) { if (this.tracker && this.tracker.noteLongGap) { this.tracker.noteLongGap(); this.log("gap", { ms }); } }

  /* one stable heard word; pause = the reader paused before it (>1 s) */
  heard(word, pause = false) {
    if (this.phase === "off" || !word) return;
    if (!this.d.foldWord(word)) return;
    this.buf.push(word);
    if (this.buf.length > FM.QUERY_MAX * 2) this.buf.shift();
    this.newSince++;
    if (this.phase === "follow") {
      if (this.sungWord(word)) return;
      this.feed(word, pause);
      if (this.sinceProgress === FM.STRAY) this.log("behind", { words: this.sinceProgress, at: this.at(this.lastIdx), heard: this.buf.slice(-FM.STRAY).join(" ") });
      if (this.fresh >= FM.LOST) { this.relost(); return; }
      if (this.sinceProgress >= FM.STRAY && this.newSince >= FM.QUERY_EVERY) this.query(true);
    } else {
      this.log("word", { w: word, p: pause ? 1 : 0, buf: this.buf.length });
      if (pause) this.newSince = Math.max(this.newSince, FM.QUERY_EVERY);
      if (this.newSince >= FM.QUERY_EVERY) this.query(false);
    }
  }
  /* call about once a second: the idle drop */
  tick() {
    if (this.phase === "follow" && this.d.now() - this.lastProgressAt > FM.IDLE_MS) this.drop("idle");
  }

  /* ---------- SEARCH ---------- */
  async query(outside) {
    if (this.buf.length < FM.QUERY_MIN) return;
    if (this.inflight) { this.again = true; return; }
    this.inflight = true; this.newSince = 0;
    const gen = this.gen, words = this.buf.slice(-FM.QUERY_MAX);
    let res = [];
    // a search that hangs (a shard that never arrives) must not stop every later one
    let slowT = 0, err = null;
    const t0 = Date.now();
    try { res = await Promise.race([this.d.search(words.join(" ")), new Promise((_, rej) => { slowT = setTimeout(() => rej(new Error("slow")), FM.SEARCH_MS); })]); } catch (e) { res = []; err = String(e && e.message || e); }
    clearTimeout(slowT);
    this.inflight = false;
    if (gen !== this.gen || this.phase === "off") { this.log("search.stale", { q: words.join(" ") }); return; }
    const pick = this.choose(res, outside);
    this.log(outside ? "search.outside" : "search", { q: words.join(" "), ms: Date.now() - t0, err: err || undefined,
      top: (res || []).slice(0, 3).map(r => r.key + ":" + r.li + " " + (Math.round(r.score * 1000) / 1000)),
      streak: this.streak, pick: pick ? pick.key + ":" + pick.li : null, why: this.why });
    if (pick) await this.lock(pick, words);
    if (this.again && gen === this.gen) { this.again = false; if (this.newSince >= FM.QUERY_EVERY) this.query(this.phase === "follow"); }
  }
  /* the best hit, its twins resolved toward the reader, and whether it locks */
  choose(res, outside) {
    this.why = "";
    if (!res || !res.length) { this.lastPick = null; this.streak = 0; this.why = "no hits"; return null; }
    const top = res[0];
    const band = res.filter(r => r.score >= top.score - FM.NEAR_PREF && textKey(r.text) === textKey(top.text));
    const near = this.d.near ? this.d.near() : null;
    const dist = r => distance(near, r.key);
    const pick = band.slice().sort((a, b) => dist(a) - dist(b) || b.score - a.score)[0];
    // a rival is another pankti somewhere else: the next line of the same
    // shabad scoring second is the same place, not a rival
    const rival = res.find(r => textKey(r.text) !== textKey(top.text) && !(r.key === top.key && Math.abs(r.li - top.li) <= 2));
    const margin = rival ? top.score - rival.score : top.score;
    const clear = margin >= FM.CLEAR_BY;
    const same = this.lastPick && this.lastPick.key === pick.key && Math.abs(this.lastPick.li - pick.li) <= 2;
    this.streak = same ? this.streak + 1 : 1;
    this.lastPick = { key: pick.key, li: pick.li };
    this.why = "margin " + Math.round(margin * 1000) / 1000;
    if (outside) {
      if (top.score < FM.RELOCATE || this.streak < 2 || margin < FM.RELOCATE_BY) { this.why += " · not enough to move"; return null; }
      // where the screen already is: the tracker's job, not a move
      const here = this.win && this.win.words[Math.max(0, Math.min(this.lastIdx, this.win.words.length - 1))];
      if (here && here.key === pick.key && Math.abs(here.li - pick.li) <= 2) { this.why += " · already here"; return null; }
      this.why += " · relocate";
      return pick;
    }
    if (top.score >= FM.LOCK_HIGH && (clear || this.streak >= 2)) { this.why += " · lock high"; return pick; }
    if (top.score >= FM.LOCK_MED && margin >= FM.STANDS_OUT && this.streak >= 2) { this.why += " · lock medium"; return pick; }
    this.why += " · not sure yet";
    return null;
  }

  /* ---------- FOLLOW ---------- */
  async buildWindow(key, li) {
    const D = this.d, words = [], lineFirst = {}, opts = {};
    let k = key, it = await D.getItem(k), l = Math.max(0, li - FM.BEHIND_LINES), lineNo = 0, ahead = -1, more = false;
    if (!it) return null;
    outer: for (;;) {
      for (; l < it.lines.length; l++) {
        if (k === key && l === li) ahead = 0;
        lineFirst[k + ":" + l] = words.length;
        const toks = String(it.lines[l].text || "").split(/\s+/).filter(Boolean), sung = sungTokens(it.lines[l]);
        toks.forEach((t, ti) => {
          // §13.12 the sung form of a token that is not itself said (a verse
          // marker's refrain or repeated last line, a digit's ordinal: ੩ → ਤੀਜਾ)
          // may be sung or not: it sits beside the window, keyed by the place
          // just after it. A said token's sung form (ਮਃ → ਮਹਲਾ, ੴ) is what is said there
          if (sung[ti] && !D.foldWord(t)) {
            const ws = sung[ti].split(/\s+/).map(D.foldWord).filter(Boolean);
            if (ws.length) (opts[words.length] = opts[words.length] || []).push({ ws, key: k, li: l, tok: ti });
            return;
          }
          const say = sung[ti] ? sung[ti].split(/\s+/) : [t];
          say.forEach(x => { if (D.foldWord(x)) { words.push({ w: x, line: lineNo, key: k, li: l, tok: ti }); if (ahead >= 0) ahead++; } });
        });
        lineNo++;
        if (ahead >= FM.AHEAD) { more = l + 1 < it.lines.length || !!D.nextKey(k); break outer; }
      }
      const nk = D.nextKey(k); if (!nk) break;
      const ni = await D.getItem(nk).catch(() => null); if (!ni) { more = true; break; }
      k = nk; it = ni; l = 0;
    }
    return words.length ? { words, lineFirst, opts, more } : null;
  }
  async lock(pick, qWords) {
    const gen = this.gen;
    // §13.2 the same pankti where the reader already is (a Nitnem Bani, its Ang twin) wins over a far copy
    if (this.d.twin) {
      const t = await this.d.twin(pick).catch(() => null);
      if (gen !== this.gen || this.phase === "off") return;
      if (t && (t.key !== pick.key || t.li !== pick.li)) { this.log("twin", { from: pick.key + ":" + pick.li, to: t.key + ":" + t.li }); pick = { ...pick, key: t.key, li: t.li }; }
    }
    const win = await this.buildWindow(pick.key, pick.li);
    if (!win || gen !== this.gen || this.phase === "off") return;
    const tr = new this.d.Tracker(win.words);
    tr.setEscapeMode("auto");
    tr.softReset();                         // an open re-acquisition window, as after Listen
    let snap = tr.snapshot();
    qWords.forEach(w => { snap = tr.feed(w); });
    let idx = snap.state === "searching" ? win.lineFirst[pick.key + ":" + pick.li] : snap.wordIdx;
    this.win = win; this.tracker = tr; this.inSung = null;
    this.maxIdx = idx; this.lastIdx = -1; this.sinceProgress = 0; this.newSince = 0; this.fresh = 0;
    this.lastProgressAt = this.d.now();
    this.lastPick = null; this.streak = 0;
    this.lastMode = snap.mode;
    this.log("lock", { at: this.at(idx), window: win.words.length + " words " + this.at(0) + " → " + this.at(win.words.length - 1), more: win.more, state: snap.state });
    this.setPhase("follow");
    this.emit(idx, true);
  }
  feed(word, pause) {
    const tr = this.tracker; if (!tr) return;
    if (pause) tr.notePause();
    const snap = tr.feed(word), idx = snap.wordIdx;
    // progress = the place moved forward (a line restart that then reads on counts too)
    if (idx > this.lastIdx && this.lastIdx >= 0 || idx > this.maxIdx) { this.lastProgressAt = this.d.now(); this.sinceProgress = 0; }
    else this.sinceProgress++;
    // new ground: past the furthest place reached (a repeated line reaches it again before it counts)
    if (idx > this.maxIdx) { this.maxIdx = idx; this.fresh = 0; } else this.fresh++;
    // §13.10 every word: what it was, where the place went, how far behind
    this.log("word", { w: word, p: pause ? 1 : 0, at: this.at(idx), m: snap.mode, st: snap.state, quiet: this.sinceProgress, noNew: this.fresh });
    if (snap.mode !== this.lastMode) { this.log("mode", { from: this.lastMode, to: snap.mode, at: this.at(idx), jumped: snap.jumped || undefined, suggest: snap.suggest ? this.at(snap.suggest.wordIdx) : undefined }); this.lastMode = snap.mode; }
    if (this.fresh && this.fresh % 8 === 0) this.log("behind", { noNewFor: this.fresh, at: this.at(idx), furthest: this.at(this.maxIdx), lostAt: FM.LOST });
    if (idx !== this.lastIdx) this.emit(idx, false);
    if (this.win.more && this.win.words.length - idx < FM.REFILL) this.refill(idx);
  }
  /* §13.12 a word of a verse marker's sung words (the refrain, a repeated last
     line), heard where the place stands just after them: it holds the place on
     that marker and counts as progress, without moving the tracker; any other
     word ends the run and goes to the tracker as usual */
  sungWord(word) {
    if (!this.win || !this.tracker || !this.win.opts) return false;
    const f = this.d.foldWord(word), sim = this.d.sim || ((a, b) => a === b ? 1 : 0), ok = (a, b) => sim(a, b) >= 0.7;
    let g = this.inSung;
    if (g && !(g.p < g.ws.length && ok(f, g.ws[g.p]))) g = this.inSung = null;
    if (!g) {
      const at = this.tracker.snapshot().wordIdx, o = (this.win.opts[at] || []).find(x => ok(f, x.ws[0]));
      if (!o) return false;
      g = this.inSung = { ...o, at, p: 0 };
    }
    g.p++;
    this.lastProgressAt = this.d.now(); this.sinceProgress = 0;
    this.log("sung", { w: word, at: g.key + ":" + g.li + "." + g.tok, n: g.p + "/" + g.ws.length });
    const W = this.win.words, said = [];
    for (let j = this.win.lineFirst[g.key + ":" + g.li]; j < g.at && j < W.length && W[j].li === g.li && W[j].key === g.key; j++) said.push(W[j].tok);
    this.d.onPos && this.d.onPos({ key: g.key, li: g.li, tok: g.tok, said, arrive: false, mode: this.tracker.snapshot().mode });
    return true;
  }
  /* a fresh window from where the reader is now; the old one keeps following meanwhile */
  async refill(atIdx) {
    if (this.refilling) return;
    this.refilling = true;
    const gen = this.gen, w0 = this.win.words[Math.min(atIdx, this.win.words.length - 1)];
    const win = await this.buildWindow(w0.key, w0.li).catch(() => null);
    this.refilling = false;
    if (!win || gen !== this.gen || !this.tracker) return;
    const cur = this.win.words[Math.min(this.tracker.snapshot().wordIdx, this.win.words.length - 1)];
    let at = win.words.findIndex(x => x.key === cur.key && x.li === cur.li && x.tok === cur.tok);
    if (at < 0) at = win.lineFirst[cur.key + ":" + cur.li] || 0;
    const tr = new this.d.Tracker(win.words);
    tr.setEscapeMode("auto");
    tr.setPosition(at);
    this.log("refill", { from: this.at(atIdx), window: win.words.length + " words", at: cur.key + ":" + cur.li + "." + cur.tok });
    this.win = win; this.tracker = tr; this.inSung = null;
    this.maxIdx = at; this.lastIdx = at; this.fresh = 0;
  }
  /* the place, as the screen needs it: the pankti of the next expected word
     and the words of that pankti already said */
  emit(idx, arrive) {
    this.lastIdx = idx;
    const W = this.win.words, n = W.length;
    const i = Math.max(0, Math.min(idx, n - 1)), w = W[i];
    const first = this.win.lineFirst[w.key + ":" + w.li];
    const said = [];
    for (let j = first; j < Math.min(idx, n) && W[j].li === w.li && W[j].key === w.key; j++) said.push(W[j].tok);
    this.d.onPos && this.d.onPos({ key: w.key, li: w.li, tok: idx < n ? w.tok : -1, said, arrive, mode: this.tracker.snapshot().mode });
  }
}

/* how far a hit is from where the reader is: same item 0, then Angs apart */
export function distance(nearKey, key) {
  if (!nearKey) return 0;
  if (nearKey === key) return 0;
  const a = /^a:(\d+)$/.exec(nearKey), b = /^a:(\d+)$/.exec(key);
  if (a && b) return Math.abs(+a[1] - +b[1]);
  if (nearKey.startsWith("b:") && key.startsWith("b:")) return 500;
  return 2000;
}
