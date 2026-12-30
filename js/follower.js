/* Follow me's follower (§13, from t95). Pure: no page, no imports, so the
   same file runs in the app and in the replay (tools/followme/).

   It never holds one place. It holds a likelihood for every word of the text
   it is looking at: the reader has just said word k. Each heard word moves
   all of it at once: on to the next word mostly, sometimes over a word the
   service dropped, back to a line's start, on to a later line, or anywhere.
   A word is weighed by how it SOUNDS against each word of the text. So a line
   that is nearly the same as another is told apart by where the reader has
   been and by the first word that differs, a reader who starts mid-line is
   no special case, and a wrong turn is undone by the words that follow it.

   - The newest guess counts at once. What the speech service has not settled
     is kept as open steps, and only the steps that changed are taken again.
   - "Somewhere else" is one more place with its own likelihood. When it
     grows, all of Gurbani is searched and what it finds joins the text being
     looked at, next to the place we have, and the same words decide.
   - The place shown runs on the reader's own pace between words, because
     every word arrives late (13.5). */

export const FL = {
  STEP: [0, 0.80, 0.055, 0.02, 0.01, 0.006, 0.004],   // on by 1 word, 2 (one dropped), …
  EXTRA: 0.07,          // a word that is not in the text: stay
  MERGE: 0.03, SPLIT: 0.03,
  BACK: 0.05,           // back inside the line or to the one before
  NEXT: 0.07,           // a line all but said: on to the next one, its last words not heard. Going back to its start is a tenth as likely as from the middle
  ON: 0.012,            // on to the start of one of the next lines
  JUMP: 0.0015,         // anywhere in the text being looked at
  OUT: 0.004,           // somewhere else entirely
  PAUSED: 5,            // back, on, jump and out are this much likelier after a pause
  AHEAD: 500, BEHIND: 30, REFILL: 180,   // words of text held ahead, lines behind
  PLACE_AHEAD: 60,      // …of a place that is only a candidate
  MEMORY: 14,           // heard words kept to weigh a new place with
  FIND: 0.88, FIND_FAR: 0.93,            // sure enough to show a first place
  SEEN: [0.5, 0.5, 0.55],                  // …on the screen, after 1, 2, 3 words, when no other place is half as likely: a quick guess the next words put right
  NEAR: { on: 30, back: 14, behind: 0.5, stop: 4, screen: 0.12, stanza: 0.05 },   // where a reader who stopped goes on, by words from there: falls to a third this many ahead, this many back; back against ahead; the stop itself; at least this on the screen; at least this back to the last Paudi's beginning
  VIEW: 0.006, VIEW_PAUSED: 0.06,        // to another place on the screen
  MOVE: 0.6, MOVE_SEEN: 0.52, MOVE_FAR: 0.85,             // …to move to another line, to another place
  SEARCH_AT: 0.2,       // "somewhere else" this likely: search
  QUERY_MIN: 3, QUERY_MAX: 9,
  IDLE: 20,             // s of quiet before the pill says Listening again
  LATE: 0.6,            // s a word takes to arrive, until measured
  COAST: 2,             // s the place goes on at the reader's pace with nothing heard; then it slows and holds
  REST: 5,              // s with nothing heard before the place goes to the next word to be said
  READ: 0.12, AGAIN: 0.08,               // what is already read, against what is due; a finished line said again
  OVERRUN: 1.4,         // s of reading the place may be ahead of what is heard before it goes back to it
  CHANGE: 0.2, CHANGE_FOR: 1.6,          // the pace changes when the last seconds differ this much (log), for this long
  PACE: 2.2,            // words a second, until the reader's own is known
};

/* ---------- how words sound ---------- */
const FOLD = { "ਖ਼": "ਖ", "ਗ਼": "ਗ", "ਜ਼": "ਜ", "ਫ਼": "ਫ", "ਸ਼": "ਸ", "ਲ਼": "ਲ", "ੱ": "", "੍": "", "ੑ": "", "ੵ": "ਯ", "ਃ": "", "ਁ": "ਂ", "ੰ": "ਂ", "਼": "",
  "ਆ": "ਾ", "ਇ": "ਿ", "ਈ": "ੀ", "ਉ": "ੁ", "ਊ": "ੂ", "ਏ": "ੇ", "ਐ": "ੈ", "ਓ": "ੋ", "ਔ": "ੌ", "ਅ": "", "ਙ": "ਨ", "ਞ": "ਨ", "ੲ": "", "ੳ": "" };
const VOW = "ਾਿੀੁੂੇੈੋੌ";
export function sound(w) {
  let o = "";
  for (const ch of String(w || "").normalize("NFC").replace(/ੴ/g, "ਇਕਓਅੰਕਾਰ")) { if (ch in FOLD) o += FOLD[ch]; else if (/[\u0A15-\u0A39\u0A3E-\u0A4C\u0A5C\u0A02]/.test(ch)) o += ch; }
  const s = o.length > 2 ? o.replace(/[ਿੁ]$/, "") : o;
  return s || (/[\u0A05-\u0A39]/.test(w) ? "ਾ" : "");
}
const near = {};
[["ਕਖ", .3], ["ਗਘ", .25], ["ਚਛ", .3], ["ਜਝ", .25], ["ਜਯ", .3], ["ਟਠ", .3], ["ਡਢ", .25], ["ਤਥ", .3], ["ਦਧ", .25], ["ਪਫ", .4], ["ਬਭ", .25], ["ਪਭ", .3], ["ਵਬ", .25], ["ਵਭ", .5], ["ਨਣ", .08], ["ਰੜ", .25], ["ਟਤ", .5], ["ਦਡ", .5], ["ਕਗ", .6], ["ਟਡ", .6], ["ਤਦ", .6], ["ਪਬ", .6], ["ਮਨ", .6], ["ਲਨ", .7],
  ["ਿੀ", .15], ["ੁੂ", .15], ["ੇੈ", .15], ["ੋੌ", .15], ["ਿੇ", .25], ["ੀੇ", .3], ["ੁੋ", .25], ["ੂੋ", .3], ["ਾੌ", .35], ["ਾੈ", .35]].forEach(([p, c]) => { near[p] = c; near[p[1] + p[0]] = c; });
const wt = c => c === "ਂ" ? 0.2 : c === "ਹ" ? 0.45 : c === "ਾ" ? 0.4 : VOW.includes(c) ? 0.3 : c === "ਯ" || c === "ਵ" ? 0.7 : 1;
const sub = (a, b) => { if (a === b) return 0; const k = near[a + b]; if (k != null) return VOW.includes(a) ? k : k; const va = VOW.includes(a), vb = VOW.includes(b); return va && vb ? 0.45 : va !== vb ? 1 : 1; };
const W = {}; export const weight = s => { let n = W[s]; if (n == null) { n = 0; for (const c of s) n += wt(c); W[s] = n; } return n; };
let row0 = new Float64Array(64), row1 = new Float64Array(64);
/* 0 … 1; part: a is the start of a word still being said */
export function alike(a, b, part = false) {
  if (a === b) return 1;
  const la = a.length, lb = b.length; if (!la || !lb || la > 60 || lb > 60) return 0;
  let p = row0, q = row1; p[0] = 0; for (let j = 1; j <= lb; j++) p[j] = p[j - 1] + wt(b[j - 1]);
  for (let i = 1; i <= la; i++) { const ca = a[i - 1], wa = wt(ca); q[0] = p[0] + wa; for (let j = 1; j <= lb; j++) { const cb = b[j - 1]; let v = p[j - 1] + sub(ca, cb); if (p[j] + wa < v) v = p[j] + wa; if (q[j - 1] + wt(cb) < v) v = q[j - 1] + wt(cb); q[j] = v; } const t = p; p = q; q = t; }
  const whole = 1 - p[lb] / Math.max(weight(a), weight(b), 1);
  if (!part) return Math.max(0, whole);
  let best = p[lb]; for (let j = 1; j < lb; j++) if (p[j] < best) best = p[j];
  return Math.max(0, whole, 0.92 * (1 - best / Math.max(weight(a), 1)));
}
/* how much likelier a word this alike is when it IS that word than when it is any word (1: no telling) */
const TELL = [[0, 0.08], [0.25, 0.1], [0.35, 0.25], [0.45, 1], [0.55, 3.5], [0.65, 10], [0.75, 28], [0.85, 60], [1, 160]].map(([s, v]) => [s, Math.log(v)]);
export const fits = s => { let i = 1; while (i < TELL.length - 1 && s > TELL[i][0]) i++; const [a, x] = TELL[i - 1], [b, y] = TELL[i]; return Math.exp(x + (y - x) * Math.min(1, (s - a) / (b - a))); };

/* ---------- the ear: what the speech service sends → words ----------
   A result may be sent again, longer; one marked final may be sent twice; and
   some phones send every guess as a new "final" result that holds all of the
   phrase so far, with a confidence of 0. So a result that begins with what an
   unsettled one before it said takes its place instead of adding to it. */
const starts = (long, short) => { if (long.length < short.length) return false; for (let i = 0; i < short.length; i++) if (long[i] !== short[i] && !(i >= short.length - 2 && alike(sound(short[i]), sound(long[i]), true) > 0.5) && alike(sound(short[i]), sound(long[i])) < 0.75) return false; return true; };
export class Ear {
  constructor() { this.reset(); }
  reset() { this.res = []; this.base = 0; }              // a new listening session
  /* the same words again: the service saying more of what it said, or the reader singing the pankti a second time?
     A longer guess comes at once; a second singing takes time to say, and starts from its first word */
  said(p, r) {
    const gap = r.t0 - p.t, n = p.w.length, m = r.w.length;
    if (n < 3) return gap > 1.5;
    if (m <= n - 2 || m <= n / 2) return gap > 0.25;      // far shorter: a new beginning
    return m <= n + 1 && gap > Math.max(1.2, 0.22 * m);    // as long, and late enough to have been said again
  }
  /* → { done: words settled now, open: words still open } */
  take(results, index, t = 0) {
    for (let i = index; i < results.length; i++) { const r = results[i]; const old = this.res[i], w = String(r.text || "").split(/\s+/).filter(Boolean);
      this.res[i] = { w, final: !!r.final, sure: !!r.final && r.conf > 0, t, t0: old && old.t0 != null ? old.t0 : t, again: old ? old.again : null }; }
    this.res.length = results.length;
    const units = [];
    for (let i = this.base; i < this.res.length; i++) {
      const r = this.res[i]; if (!r || !r.w.length) continue;
      const p = units[units.length - 1];
      if (p && r.again == null) r.again = this.said(p, r);
      if (p && !p.sure && !r.again && (starts(r.w, p.w) || r.w.length < p.w.length && r.final && starts(p.w, r.w))) units[units.length - 1] = { ...r, t0: p.t0, at: i, w: r.w.length >= p.w.length ? r.w : p.w }; else units.push({ ...r, at: i });
    }
    const done = []; let k = 0;
    while (k < units.length && (units[k].sure || k < units.length - 1 && units[k].final)) { done.push(...units[k].w); this.base = units[k].at + 1; k++; }
    const open = []; for (; k < units.length; k++) open.push(...units[k].w);
    return { done, open };
  }
}

/* ---------- the text being looked at ---------- */
const bareTok = s => s.replace(/[;,.]$/, "");
/* a line's words as they are said: [{ s, key, li, tok, opt }]. opt: may be said or not
   (a verse marker's sung words, §13.12) */
export function lineWords(line, key, li) {
  const out = [], T = line.words || [], toks = String(line.text || "").split(/\s+/).filter(Boolean); let wp = 0;
  toks.forEach((t, tok) => {
    let sung = null;
    if (wp < T.length && bareTok(t) === bareTok(T[wp].word)) sung = T[wp++].sung || null;
    const own = sound(t), say = (sung ? sung.split(/\s+/) : [t]).map(sound).filter(Boolean), end = /;$/.test(t) ? 2 : /[,.]$/.test(t) ? 1 : 0;
    say.forEach((s, i) => out.push({ s, key, li, tok, opt: !!sung && !own, brk: end === 2 && i === say.length - 1, hdr: !!line.hdr, u: 0.35 + 0.3 * (s.match(/[ਕ-ਹੜ]/g) || []).length + 0.22 * (s.match(/[ਾੀੂੇੈੋੌ]/g) || []).length + (i === say.length - 1 ? 0.2 * end : 0) }));
  });
  if (out.length) { out[0].first = true; if (/॥\s*[੦-੯]+\s*॥(\s*ਰਹਾਉ\s*॥)?\s*$/.test(line.text)) out[out.length - 1].ends = true; out[out.length - 1].u += 0.35; }
  return out;
}

export class Follower {
  /* d: { search(text) → Promise<[{ key, li, score, text }]>, getItem(key) → Promise<item>, nextKey(key),
          near() → { key, li } | null, view() → { from: { key, li }, to: { key, li } } | null (what is on the screen), now() → seconds, onPhase(phase), log(event, details) } */
  constructor(d) { this.d = d; this.log = d.log || (() => {}); this.phase = "off"; this.clear(); }
  clear() {
    this.gen = (this.gen || 0) + 1; this.segs = []; this.join();
    this.trail = []; this.open = []; this.start0 = null; this.place = null; this.sure = 0;
    this.searching = false; this.looking = false; this.sawAt = null; this.sinceQuery = 0; this.lastT = -1e9; this.hole = 0; this.outside = 1; this.wander = 0;
    this.obs = null; this.pace = FL.PACE; this.long = { u: FL.PACE * 1.5, t: 1.5 }; this.brief = { u: FL.PACE * 1.5, t: 1.5 }; this.odd = 0; this.setBack = 0; this.breaths = [0.2, 0.2]; this.breath = 0.2; this.head = null; this.filling = false; this.quiet = false;
  }
  setPhase(p) { if (p !== this.phase) { this.log("phase", { from: this.phase, to: p }); this.phase = p; this.d.onPhase && this.d.onPhase(p); } }
  async start() {
    this.clear(); this.setPhase("search"); const gen = this.gen, p = this.stopped(), n = p && this.close(p, this.d.view && this.d.view()) ? p : this.d.near && this.d.near();
    if (n) await this.look(n.key, n.li, { page: true }).catch(() => {});      // the page in front of the reader is the likeliest place
    if (gen !== this.gen) return false;
    if (this.start0) this.weigh(); else this.join();                          // words may have come in meanwhile
    return true;
  }
  /* is the stop still on the page, or all but? */
  close(p, v) { if (!v) return true; const one = v.from.key === v.to.key, a = p.key === v.from.key && p.li >= v.from.li - 2, b = p.key === v.to.key && p.li <= v.to.li + 2; return one ? a && b : a || b; }
  stop() { this.clear(); this.setPhase("off"); }

  /* a stretch of text: from `back` lines before li, `ahead` words on. enough: with
     this many words, stop at the item's end instead of waiting for the next one */
  async stretch(key, li, back, ahead, enough = Infinity) {
    const words = []; let k = key, it = await this.d.getItem(k), l = Math.max(0, li - back), n = 0, over = false;      // over: into the next one, which can be the same Bani again (a round)
    while (it) {
      for (; l < it.lines.length; l++) { const w = lineWords(it.lines[l], k, l); words.push(...w); if (over || l >= li) n += w.length; if (n >= ahead) return { words, next: l + 1 < it.lines.length ? { key: k, li: l + 1 } : this.after(k) }; }
      const a = this.after(k); if (!a || n >= enough) return { words, next: a };
      const ni = await this.d.getItem(a.key).catch(() => null); if (!ni) return { words, next: a };
      k = a.key; it = ni; l = 0; over = true;
    }
    return { words, next: null };
  }
  after(k) { const n = this.d.nextKey(k); return n ? { key: n, li: 0 } : null; }
  async look(key, li, { page = false, prior = 1, score = 0 } = {}) {
    const gen = this.gen, s = await this.stretch(key, li, page ? FL.BEHIND : 2, page ? 260 : FL.PLACE_AHEAD, 25);
    if (gen !== this.gen || !s.words.length || this.covers(key, li)) return false;
    this.segs.push({ ...s, prior, page, hit: li, hitKey: key, score, age: 0 }); return true;
  }
  covers(key, li) { return this.segs.some(g => g.words.some(w => w.key === key && w.li === li)); }

  /* one array over all stretches; what the steps know moves with it */
  join() {
    const old = this.at0 || [], S = [];
    this.segs.forEach(g => { const from = old.indexOf(g) >= 0 ? g.off : -1; g.was = from; g.cut = g.cut || 0; g.off = S.length; g.words.forEach((w, i) => { w.i = S.length; S.push(w); w.seg = g; w.k = i; }); g.end = S.length; });
    const N = S.length, ids = new Map(); this.S = S; this.id = new Int32Array(N); this.vocab = [];
    this.first = new Int32Array(N); this.cnt = [];
    for (let i = 0; i < N; i++) { let v = ids.get(S[i].s); if (v == null) { v = this.vocab.length; ids.set(S[i].s, v); this.vocab.push(S[i].s); this.cnt.push(0); } this.id[i] = v; this.cnt[v]++; this.first[i] = S[i].first || i === S[i].seg.off ? i : this.first[i - 1]; }
    /* the pace's measure: how much is said by the end of word i */
    this.U = new Float64Array(N + 1); for (let i = 0; i < N; i++) this.U[i + 1] = i === S[i].seg.off ? S[i].u : this.U[i] + S[i].u;
    this.heardCache = new Map(); this.at0 = this.segs.slice();
    const move = al => { const n = new Float64Array(N); if (al) this.segs.forEach(g => { if (g.was < 0) return; const len = Math.min(g.lenWas, g.words.length + g.cut) - g.cut; for (let i = 0; i < len; i++) n[g.off + i] = al[g.was + g.cut + i]; }); return n; };
    if (this.start0) this.start0.al = move(this.start0.al);
    for (const s of (this.trail || []).concat(this.open || [])) s.al = move(s.al);
    if (this.place) { const p = this.S.find(w => w.key === this.place.key && w.li === this.place.li && w.tok === this.place.tok && w.seg === this.place.seg) || null; this.place = p; }
    this.segs.forEach(g => { g.lenWas = g.words.length; g.cut = 0; });
  }

  /* how well a heard word fits each word of the text */
  fit(f, part) {
    const k = f + (part ? "…" : ""); let e = this.heardCache.get(k);
    if (!e) {
      const V = this.vocab, tell = Math.min(1, 0.45 + weight(f) / 4); e = new Float64Array(V.length); let same = 0;      // a word of one letter tells little
      for (let v = 0; v < V.length; v++) { const a = alike(f, V[v], part); e[v] = fits(a); if (a > 0.8) same += this.cnt[v]; }
      const common = Math.min(1, 0.006 / Math.max(1e-6, same / Math.max(400, this.S.length)));       // a word that is everywhere tells less
      for (let v = 0; v < V.length; v++) if (e[v] > 1) e[v] = Math.max(1, Math.pow(e[v], tell) * common);
      this.heardCache.set(k, e); if (this.heardCache.size > 60) this.heardCache.delete(this.heardCache.keys().next().value);
    }
    return e;
  }
  /* one heard word: the likelihoods before it → after it */
  step(prev, word, { part = false, paused = false, hole = 0, two = null } = {}) {
    const S = this.S, N = S.length, al = prev.al, id = this.id, f = sound(word), E = this.fit(f, part), n = new Float64Array(N), k = paused ? FL.PAUSED : 1;
    const jump = Math.min(0.05, FL.JUMP * k) , back = FL.BACK * k, on = FL.ON * k, leave = FL.OUT * k;
    const far = hole > 0 ? Math.min(40, Math.ceil(hole * 1.6) + 2) : 0;
    let sum = 0;
    for (let i = 0; i < N; i++) {
      const a = al[i]; if (a < 1e-7) continue; sum += a; const g = S[i].seg, end = g.end;
      n[i] += a * FL.EXTRA;
      /* on: the next words, over ones that need not be said */
      let d = 0; const reach = far || FL.STEP.length - 1;
      for (let j = i + 1; j < end && d < reach; j++) {
        const w = S[j];
        if (w.opt) { if (d === 0) n[j] += a * 0.3 * E[id[j]]; continue; }
        d++; const p = far ? 0.85 / far : FL.STEP[d]; n[j] += a * p * E[id[j]];
        if (d === 1 && a > 1e-3 && j + 1 < end && !S[j + 1].opt) { const m = fits(alike(f, S[j].s + S[j + 1].s)); if (m > 3) n[j + 1] += a * FL.MERGE * m; }
        if (w.hdr && d === 1 && w.first) { let z = j; while (z < end && S[z].li === w.li && S[z].key === w.key) z++; if (z < end) n[z] += a * 0.12 * E[id[z]]; }   // a heading that is not read
      }
      if (S[i].opt) { let z = i; while (z > g.off && S[z - 1].opt && S[z - 1].tok === S[i].tok && S[z - 1].li === S[i].li) z--; n[z] += a * 0.25 * E[id[z]]; }      // a refrain sung again
      if (a > 1e-4) {
        const ls = this.first[i], pl = ls > g.off ? this.first[ls - 1] : ls; const len = i - pl + 1;
        let nx = i + 1, left = 0; while (nx < end && !S[nx].first && left < 3) { if (!S[nx].opt) left++; nx++; }
        const over = left < 3 && i - ls >= 2;                                                  // this line is all but said
        if (over && left && nx < end) n[nx] += a * FL.NEXT * E[id[nx]];
        n[ls] += a * back * (over ? FL.AGAIN : 0.4) * E[id[ls]]; if (pl !== ls) n[pl] += a * back * (over ? 0.08 : 0.15) * E[id[pl]];
        for (let j = pl; j <= i; j++) n[j] += a * back * (over ? 0.15 : 0.45) / len * E[id[j]];
        let z = i + 1, m = 0; for (; z < end && m < 6; z++) if (S[z].first) { m++; n[z] += a * on / 6 * E[id[z]]; }
      }
    }
    if (two && two.al) for (let i = 0; i < N; i++) { const a = two.al[i]; if (a < 1e-3) continue; let j = i + 1; while (j < S[i].seg.end && S[j].opt) j++; if (j >= S[i].seg.end) continue; const m = fits(alike(two.f + f, S[j].s)); if (m > 3) n[j] += a * FL.SPLIT * m / two.c; }
    const o = prev.out, each = (jump * sum + 0.06 * o) / Math.max(1, N); let c = 0;
    for (let i = 0; i < N; i++) { n[i] += each * E[id[i]]; c += n[i]; }
    const V = this.phase !== "follow" && this.rest() || this.seen(); if (V) { const q = (paused ? FL.VIEW_PAUSED : FL.VIEW) * sum / V.sum; for (let i = 0; i < N; i++) if (V.w[i]) { const x = q * V.w[i] * E[id[i]]; n[i] += x; c += x; } }
    let out = o * 0.94 + sum * leave; c += out; if (!(c > 0)) c = 1e-300;
    for (let i = 0; i < N; i++) n[i] /= c;
    return { w: word, f, al: n, out: out / c, c, part };
  }

  /* what was heard: words settled now, and the open ones after them */
  hear(done, open, t = this.d.now()) {
    if (this.phase === "off") return;
    const keep = x => sound(x), all = done.filter(keep).concat(open.filter(keep)), nd = done.filter(keep).length;
    if (!this.start0) this.start0 = this.fresh();
    if (all.length) this.measure(t, all.length);
    /* the steps that are still what they were stay as they are */
    let k = 0; while (k < all.length && k < this.open.length && this.open[k].w === all[k] && this.open[k].part === (k === all.length - 1 && k >= nd)) k++;
    const grew = all.length > this.open.length, changed = k < all.length || k < this.open.length;
    this.open.length = k;
    const quietFor = t - this.lastT;
    for (let i = k; i < all.length; i++) {
      const pv = this.open[i - 1] || this.trail[this.trail.length - 1] || this.start0, pv2 = this.open[i - 2] || (i - 2 < 0 ? this.trail[this.trail.length - 2 + i] : null) || null;
      const st = { part: i === all.length - 1 && i >= nd, paused: i === k && grew && quietFor > 1.1, hole: i === 0 ? this.hole : 0 };
      const s = this.step(pv, all[i], { ...st, two: pv2 && pv.f && !st.hole ? { al: pv2.al, f: pv.f, c: pv.c } : null }); s.opt = st; this.open.push(s);
    }
    if (all.length && this.hole && k === 0) { /* the hole is behind the first open word: kept with it until it settles */ }
    if (nd) { this.trail.push(...this.open.splice(0, nd)); this.hole = 0; while (this.trail.length > FL.MEMORY) this.start0 = this.trail.shift(); }
    if (all.length && (changed || grew)) { if (grew || changed) this.lastT = t; if (grew) this.sinceQuery += 1; this.quiet = false; this.decide(t, grew); }
  }
  /* the page was moved to a text not being looked at: it joins, so a reader who begins there is found from the screen */
  async sees() {
    const v = this.d.view && this.d.view(), k = v && v.from.key + ":" + v.from.li; if (!v || this.looking || this.covers(v.from.key, v.from.li) || this.sawAt === k) return;
    this.looking = true; this.sawAt = k; const gen = this.gen, on = await this.look(v.from.key, v.from.li, { page: true, prior: 0.2 }).catch(() => false);
    if (gen !== this.gen) return; this.looking = false; if (on) { if (this.start0) this.weigh(); else this.join(); this.log("screen", { at: k }); }
  }
  /* the words on the screen, each with how likely a reader is to begin there: { w, sum } or null */
  seen() {
    const v = this.d.view && this.d.view(), S = this.S; if (!v || !S.length) return null;
    if (this.sight && this.sight.S === S && this.sight.k === v.from.key + v.from.li + v.to.key + v.to.li) return this.sight;
    const w = new Float64Array(S.length); let sum = 0;
    for (const g of this.segs) { let on = false, last = false; for (let i = g.off; i < g.end; i++) { const x = S[i], end = x.key === v.to.key && x.li === v.to.li; if (last && !end) break; if (end) on = last = true; if (x.key === v.from.key && x.li >= v.from.li) on = true; if (on) sum += w[i] = (g.page && g.hitKey === x.key ? Math.exp(-Math.min(8, Math.abs(x.li - g.hit)) / 8) : 0.6); } }
    return this.sight = { S, k: v.from.key + v.from.li + v.to.key + v.to.li, w, sum: sum || 1 };
  }
  /* where the reader stopped, and how likely each word is to be the last one said when they go on: the stop, then what follows it, then
     the words before, then back to the beginning of the Paudi before. By words, whatever line they are in. null when the reader has
     moved the page away from there: then what is on the screen comes first */
  stopped() { return this.d.stopped ? this.d.stopped() : null; }
  rest() {
    const p = this.stopped(), v = this.d.view && this.d.view(), S = this.S; if (!p || !S.length) return null;
    if (!this.close(p, v)) return null;
    const k = p.key + p.li + "." + p.tok + (v ? v.from.key + v.from.li + v.to.li : ""); if (this.resting && this.resting.S === S && this.resting.k === k) return this.resting;
    const N = FL.NEAR, V = this.seen(), w = new Float64Array(S.length); let sum = 0, at = null;
    for (const g of this.segs) {
      let s = -1; for (let i = g.off; i < g.end; i++) if (S[i].key === p.key && S[i].li === p.li && S[i].tok <= p.tok) s = i; if (s < 0) continue; if (!at) at = s;
      let from = s, ends = 0; while (from > g.off && !(S[from - 1].ends && ++ends === 2)) from--;
      for (let i = g.off; i < g.end; i++) { const d = i - s; let x = d >= 0 ? Math.exp(-d / N.on) : N.behind * Math.exp(d / N.back); if (x < 0.02) x = 0; if (V && V.w[i] && x < N.screen) x = N.screen; if (i >= from - 1 && d < 0 && x < N.stanza) x = N.stanza; if (d === 0) x *= N.stop; w[i] = x; sum += x; }
    }
    return this.resting = at == null ? null : { S, k, w, sum, at };
  }
  /* before anything is heard: the page in front of the reader, or somewhere else */
  fresh() {
    const al = new Float64Array(this.S.length), T = this.segs.reduce((a, g) => a + g.prior, 0) || 1, all = this.S.length ? this.seen() ? 0.75 : 0.5 : 0;
    const V = this.rest() || this.seen();      // where they stopped, or what is on the screen
    this.segs.forEach(g => { const m = all * g.prior / T; let z = 0;
      for (let i = g.off; i < g.end; i++) z += al[i] = V ? V.w[i] || (V.at == null ? 0.15 : 0.01) : 1; for (let i = g.off; i < g.end; i++) al[i] *= m / z; });
    return { al, out: 1 - all, c: 1 };
  }
  now() { return this.open[this.open.length - 1] || this.trail[this.trail.length - 1] || null; }
  /* the words said while the mic was down: about how many */
  lost(sec) { if (this.phase === "follow" && sec > 0.05) this.hole = Math.max(this.hole, sec * this.pace); }

  /* where the likelihoods are gathered */
  peak(s, t) {
    const al = s.al, N = al.length, o = this.obs, g = this.phase === "follow" && this.fixed > 3 && this.place && o && this.place.seg;
    /* where the reader can be by now at their pace. It only chooses between places the words leave open: of two copies of a pankti, the one ahead */
    const from = o ? o.u - 1.5 : 0, to = o ? o.u + this.pace * Math.min(12, Math.max(0, t - o.t)) + 3 : 0;
    const due = i => { if (!g) return 1; if (i < g.off || i >= g.end) return 0.3; const u = this.U[i + 1]; return u < from ? Math.max(FL.READ, 0.5 * Math.exp((u - from) / 3)) : u > to ? Math.max(0.15, Math.exp((to - u) / 4)) : 1; };
    let best = -1, m = 0, run = 0, v = 0;
    for (let i = 0; i < N; i++) { run += al[i]; if (i >= 5) run -= al[i - 5]; if (run > 0.01) { const q = run * due(i); if (q > v) { v = q; m = run; best = i; } } }
    if (best < 0) return null;
    let two = 0; run = 0; if (this.phase === "search") for (let i = 0; i < N; i++) { run += al[i]; if (i >= 5) run -= al[i - 5]; if ((i < best - 7 || i > best + 7) && run > two) two = run; }
    let at = best; v = -1; for (let i = Math.max(0, best - 4); i <= best; i++) if (al[i] > v) { v = al[i]; at = i; }
    return { i: at, m, two, w: this.S[at], due: !!g && at >= g.off && at < g.end && this.U[at + 1] >= from && this.U[at + 1] <= to };
  }
  /* how likely it is that the reader is at the end of these three words, in any of their copies */
  copies(s, i) {
    const id = this.id, al = s.al, N = al.length; let m = 0, till = -1;
    for (let j = 2; j < N; j++) if (id[j] === id[i] && id[j - 1] === id[i - 1] && id[j - 2] === id[i - 2]) for (let z = Math.max(till + 1, j - 3); z <= Math.min(N - 1, j + 1); z++) { m += al[z]; till = z; }
    return m;
  }
  picked() { return false; }
  early() { return false; }
  decide(t, grew) {
    const s = this.now(); if (!s) return; const p = this.peak(s, t), n = this.trail.length + this.open.length;
    this.outside = s.out; s.ours = this.phase === "follow" && !s.part && !!p && s.out < 0.05 && p.m > 0.8;
    if (p) {
      const w = p.w, here = this.place, same = here && w.seg === here.seg, dl = same ? w.i - here.i : null;
      if (this.phase === "search") {
        const page = w.seg.page || here && w.key === here.key, seen = this.seen(), look = seen && seen.w[p.i] > 0 && p.m > 2 * p.two && (n > 1 || !s.part || weight(s.f) >= 1.6), enough = n >= 3 || n >= 2 && p.m > 0.985 || look;
        const tie = !page && n >= 11 && s.out < 0.08 && p.m > 0.45                           // the same words in two places: show one, keep both
          || page && n >= 3 && p.m > 0.35 && p.i > 1 && this.copies(s, p.i) >= FL.FIND || this.picked(p);
        if (enough && s.out < (look ? 0.2 : 0.12) && (p.m >= (look ? FL.SEEN[Math.min(n, 3) - 1] : page ? FL.FIND : FL.FIND_FAR) || tie)) { this.fixed = 0; this.show(w, t, true); this.setPhase("follow"); this.log("lock", { at: this.name(w), sure: +p.m.toFixed(2), after: n, tie: tie || undefined }); }
      } else {
        let go = false;
        if (same && dl >= 0 && (dl <= 10 || p.due)) go = p.m > 0.3 * (1 - s.out);
        else if (same && dl < 0 && dl >= -2) go = false;                                     // a wobble: the place waits, it never steps back for it
        else if (same && Math.abs(dl) < 90) go = p.m > (this.seen() && this.seen().w[p.i] ? FL.MOVE_SEEN : FL.MOVE);
        else go = p.m > FL.MOVE_FAR;
        if (go && !(same && dl >= 0 && dl <= 10) && this.early(w)) go = false;
        if (go) { if (!(same && dl >= 0 && dl <= 10)) this.log("move", { from: this.name(here), to: this.name(w), sure: +p.m.toFixed(2) }); this.show(w, t, !same || dl < 0 || dl > 10 && !p.due); }
        else if (same && dl < 0 && dl >= -2) this.mark(here, t);
        this.wander = go || same && Math.abs(dl) <= 10 ? 0 : this.wander + (grew ? 1 : 0);
        if (s.out > 0.75) { if (++this.wander > 5) this.setPhase("search"); }
      }
      this.sure = p.m; if (grew) this.fixed = (this.fixed || 0) + 1;
    }
    if (grew) this.log("word", { w: s.w, at: p ? this.name(p.w) : null, sure: p ? +p.m.toFixed(2) : 0, out: +s.out.toFixed(2), n });
    if (s.out > FL.SEARCH_AT || this.phase === "search") this.query();
    this.tidy(t);
  }
  name(w) { return w ? w.key + ":" + w.li + "." + w.tok : null; }

  /* ---------- everywhere else ---------- */
  async query() {
    /* the words since the last one that surely belonged where we were: older ones only blur the search */
    const all = this.trail.concat(this.open); let from = all.length; while (from > 0 && !all[from - 1].ours) from--;
    const L = all.slice(from).filter(s => !s.part).map(s => s.w).slice(-FL.QUERY_MAX);
    if (this.searching || L.length < FL.QUERY_MIN || this.sinceQuery < 1) return;
    this.searching = true; this.sinceQuery = 0; const gen = this.gen, q = L.join(" "); let res = [], err;
    const t0 = this.d.now();
    try { res = await this.d.search(q) || []; } catch (e) { err = String(e && e.message || e); }
    if (gen !== this.gen) return; this.searching = false;
    const near = this.d.near && this.d.near(), top = res.length ? res[0].score : 0, take = [];
    const home = near && res.length ? await this.d.getItem(near.key).catch(() => null) : null; if (gen !== this.gen) return;
    for (let r of res) {
      if (home && r.key !== near.key) { const li = twin(home, r.text, this.dueLine(near)); if (li >= 0) r = { ...r, key: near.key, li }; }      // §13.2 the same pankti in what is being read: that one
      if (r.score < Math.max(0.2, top - 0.22) || take.length >= 8) break; if (!this.covers(r.key, r.li) && !take.some(x => x.key === r.key && Math.abs(x.li - r.li) < 4)) take.push(r); }
    this.log("search", { q, s: +(this.d.now() - t0).toFixed(2), err, top: res.slice(0, 3).map(r => r.key + ":" + r.li + " " + r.score.toFixed(2)), looked: take.length });
    if (!take.length) return;
    let any = false;
    for (const r of take) { const d = apart(near && near.key, r.key); if (await this.look(r.key, r.li, { prior: (d === 0 ? 8 : d <= 5 ? 3 : 1) * Math.exp(6 * (r.score - top)), score: r.score })) any = true; if (gen !== this.gen) return; }
    if (any) this.weigh();
  }
  /* the line the reader is due on: the one shown, or the next once it is all but said */
  dueLine(n) { const p = this.place, g = p && p.seg; if (!p || p.key !== n.key || p.li !== n.li) return n.li; let i = p.i + 1, left = 0; while (i < g.end && !this.S[i].first) { left++; i++; } return left < 3 && i < g.end && this.S[i].key === p.key ? this.S[i].li : p.li; }
  /* new stretches are in: take the last words again over all of them */
  weigh() {
    const fresh = this.segs.filter(g => !this.at0.includes(g)); this.join(); if (!this.start0) return;
    const T = fresh.reduce((a, g) => a + g.prior, 0), s = this.start0, room = s.out * 0.9 + 0.05;
    for (let i = 0; i < s.al.length; i++) s.al[i] *= 0.95; s.out = Math.max(0.02, s.out * 0.1);
    fresh.forEach(g => { const m = room * g.prior / T, on = g.words.filter(w => w.key === g.hitKey && w.li === g.hit).length || 1; for (let i = g.off; i < g.end; i++) s.al[i] = m * (0.4 / (g.end - g.off) + (this.S[i].key === g.hitKey && this.S[i].li === g.hit ? 0.6 / on : 0)); });
    this.redo(); this.decide(this.lastT, false);
  }
  redo() {
    const all = this.trail.concat(this.open), nt = this.trail.length; this.trail = []; this.open = []; const out = [];
    for (let i = 0; i < all.length; i++) { const pv = out[i - 1] || this.start0, pv2 = out[i - 2] || null, o = all[i].opt || {}; const s = this.step(pv, all[i].w, { ...o, two: pv2 && pv.f && !o.hole ? { al: pv2.al, f: pv.f, c: pv.c } : null }); s.opt = o; out.push(s); }
    this.trail = out.slice(0, nt); this.open = out.slice(nt);
  }
  /* stretches nobody is in go; the one the reader is in grows */
  tidy() {
    const s = this.now(); if (!s) return; let drop = false;
    for (const g of this.segs) { let m = 0; for (let i = g.off; i < g.end; i++) m += s.al[i]; g.age = m < 1e-3 ? g.age + 1 : 0; if (g.age > (g.page ? 60 : 10) && !(this.place && this.place.seg === g)) drop = g.gone = true; }
    if (drop) { this.segs = this.segs.filter(g => !g.gone); this.join(); }
    const g = this.place && this.place.seg; if (!g) return;
    if (g.next && g.words.length - this.place.k < this.span().refill && !this.filling) this.fill(g);
  }
  span() { return { ahead: FL.AHEAD, refill: FL.REFILL, behind: 300 }; }      // words of text held: ahead, at least, and behind
  async fill(g) {
    this.filling = true; const gen = this.gen, more = await this.stretch(g.next.key, g.next.li, 0, this.span().ahead).catch(() => null);
    if (gen !== this.gen) return; this.filling = false; if (!more || !this.segs.includes(g)) return;
    const cut = this.place && this.place.seg === g ? Math.max(0, this.place.k - this.span().behind) : 0;
    g.words = g.words.slice(cut).concat(more.words); g.next = more.next; g.cut = cut; this.join();
    this.log("refill", { from: this.name(g.words[0]), to: this.name(g.words[g.words.length - 1]) });
  }

  /* ---------- the place shown ---------- */
  show(w, t, moved) {
    const was = this.place; this.place = w; w.seg.page = w.seg.page || false;
    if (moved || !was || was.seg !== w.seg || !this.head) { this.obs = { t, u: this.said(w) }; this.head = { seg: w.seg, u: this.said(w), t }; this.moved = true; }
    this.mark(w, t);
  }
  /* how much is said, in the pace's measure, when w was the last word heard */
  said(w) { const s = this.now(); return this.U[w.i + 1] - (s && s.part ? 0.4 * w.u : 0); }
  mark(w, t) {
    const u = this.said(w), o = this.obs; if (!o) { this.obs = { t, u }; return; }
    this.run(t);
    const du = u - o.u, dt = t - o.t;
    if (du > 0 && dt > 0.02) {
      /* the pace: a quiet longer than the words need is left out. It is kept once known; the last few seconds
         change it only when they have said something else for a while, not at one late or missing word */
      const need = du / this.pace, ends = this.lineEnds(o.u, u).length, extra = dt - need;
      if (ends === 1 && dt < 6) { this.breaths = this.breaths.concat(Math.max(0, Math.min(1.5, extra))).slice(-9); const b = this.breaths.slice().sort((x, y) => x - y); this.breath = b[b.length >> 1]; }      // the quiet this reader leaves at a line's end
      const spent = Math.max(Math.min(dt, 0.6 * need), dt - ends * this.breath), used = Math.min(spent, need + 0.5 + 0.25 * need), L = this.long, B = this.brief;
      const k = Math.exp(-used / 18), q = Math.exp(-used / 4);
      L.u = L.u * k + du; L.t = L.t * k + used; B.u = B.u * q + du; B.t = B.t * q + used;
      const v = Math.max(0.6, Math.min(7, L.u / L.t)), now = Math.max(0.6, Math.min(7, B.u / B.t)), way = Math.log(now / v);
      this.odd = Math.abs(way) > FL.CHANGE && way * (this.odd || way) > 0 ? (this.odd || 0) + Math.sign(way) * used : 0;
      if (Math.abs(this.odd) > FL.CHANGE_FOR) { L.t = Math.min(L.t, 5); L.u = now * L.t; this.odd = 0; this.pace = now; this.log("pace", { from: +v.toFixed(2), to: +now.toFixed(2) }); } else this.pace = v;
      this.obs = { t, u };
    } else if (du > 0) this.obs = { t: o.t, u };
    else this.obs = { t: o.t, u: Math.max(u, o.u - 1) };
  }
  /* how late words come: from the moment the mic hears a voice to the first words back, less the time it takes to say them */
  speech(t = this.d.now()) { this.voiceAt = t; }
  measure(t, n) {
    if (this.voiceAt == null || !n) return; const L = t - this.voiceAt - n / this.pace; this.voiceAt = null;
    if (L < 0 || L > 3 || n > 6) return; const l = (this.lates = (this.lates || []).concat(Math.max(0.25, Math.min(1.5, L))).slice(-7)).slice().sort((a, b) => a - b);
    this.lateness = (l[l.length >> 1] * l.length + FL.LATE * 4) / (l.length + 4); this.log("late", { this: +L.toFixed(2), now: +this.lateness.toFixed(2) });
  }
  late() { return this.lateness || FL.LATE; }
  /* the ends of lines between two points of the text being read */
  lineEnds(a, b) { const g = this.place && this.place.seg, out = []; if (!g) return out; for (let i = this.place.i; i > g.off && this.U[i] > a; i--) if (this.S[i].first) out.unshift(this.U[i]); for (let i = this.place.i + 1; i < g.end && this.U[i] <= b; i++) if (this.S[i].first) out.push(this.U[i]); return out.filter(u => u > a + 1e-6 && u <= b); }
  /* the head goes on at the reader's pace, over line ends too, and what is heard only corrects it: it hurries when it is
     behind, eases when it is ahead, and never steps back. With nothing heard it goes on for COAST, then slows and holds */
  run(t) {
    const h = this.head, o = this.obs; if (!h || !o) return;
    const dt = Math.max(0, Math.min(1, t - h.t)); h.t = t; const v = this.pace;
    const heard = Math.min(Math.max(o.t, this.outside < 0.6 ? this.lastT : 0), o.t + 3), idle = t - heard, c = FL.COAST * Math.min(1, 0.5 + this.long.t / 16);       // words we could not place are still a reader reading
    const on = idle <= c ? 1 : Math.exp((c - idle) / 0.4), gone = heard - o.t + (idle <= c ? Math.max(0, idle) : c + 0.4 * (1 - on));
    let aim = o.u + v * (this.late() + gone), wall = Infinity;
    for (const u of this.lineEnds(o.u + 0.01, aim)) if (u < aim) { aim = Math.max(u - 0.01, aim - v * this.breath); if (aim < u) { wall = u - 0.01; break; } }      // their breath at a line's end
    const e = aim - h.u, was = h.u;
    if (e > 0) h.u = Math.min(aim, h.u + v * dt * (1 + Math.min(3, e * 1.2))); else h.u += v * dt * on * Math.max(0, 1 + e * 0.8);
    if (h.u > wall) h.u = Math.max(was, wall);
    if (e < -FL.OVERRUN * v && o.t > (this.setBack || 0)) { h.u = aim; this.setBack = t; }
  }
  /* what to show at t (once the reader has been quiet a while, the word they will say next, no further): { key, li, tok, said: [toks], sure, moved } or null */
  at(t = this.d.now()) {
    if (this.phase === "off" || !this.place || !this.head) return null;
    this.run(t); const g = this.place.seg; let i = this.place.i; const u = this.head.u + 1e-6;
    const rest = t - Math.max(this.obs.t, this.lastT) > FL.REST, last = this.now(), next = this.place.i + (last && last.part ? 0 : 1);
    while (i + 1 < g.end && this.U[i + 1] <= u && !(rest && i >= next)) i++;
    if (rest && this.head.u > this.U[i + 1]) this.head.u = this.U[i];
    while (i > this.place.i && this.S[i].opt) i--;                       // unwritten words are shown only when heard
    const w = this.S[i], moved = this.moved; this.moved = false;
    return { key: w.key, li: w.li, tok: w.tok, sure: this.sure, out: this.outside, moved, heard: this.place, pace: this.pace, takes: w.u / this.pace };
  }
  /* once a second or so */
  tick(t = this.d.now()) {
    if (this.phase === "follow" && t - this.lastT > FL.IDLE && !this.quiet) { this.quiet = true; this.log("quiet", { at: this.name(this.place) }); this.setPhase("search"); }
    this.sees();
  }
}
export const textKey = t => String(t || "").replace(/[\s;,.॥।੦-੯]+/g, "");
/* the line of an item that holds this text, nearest li (one ahead before one already read), or -1 */
export function twin(item, text, li = 0) { const want = textKey(text), far = i => i >= li ? i - li : 3 * (li - i); let best = -1; if (want) item.lines.forEach((l, i) => { if ((l.tk || (l.tk = textKey(l.text))) === want && (best < 0 || far(i) < far(best))) best = i; }); return best; }
/* how far a place is from what is on the page: the same item 0, then Angs apart */
export function apart(a, b) {
  if (!a || a === b) return a ? 0 : 1000;
  const x = /^a:(\d+)$/.exec(a), y = /^a:(\d+)$/.exec(b);
  return x && y ? Math.abs(+x[1] - +y[1]) : a[0] === "b" && b[0] === "b" ? 500 : 2000;
}
