/* Follow me's belief (§13.3, from t106). Pure, like follower.js, which it is
   built on: the same file runs in the app and in the replay (tools/followme/).

   Somebody reads a text that is known word for word. So there is one question,
   which word have they said last, and are they reading, and one answer to it: a
   likelihood for every word, twice, for a reader who is reading and for one
   who is not. The light, the page, the pill and the offer are views of it.

   - Only a heard word moves it, and every heard word in the same way. The
     reader said the next word; or said it and it was heard wrong; or is not
     reading, and it was somebody else; or began again somewhere, likeliest
     where people do: near the place (rest() in follower.js), then on the
     screen, then anywhere. Going on, a pause, a repeat, a skip and a start in
     the middle of a pankti are that one step, not cases of it.
   - A quiet moves nothing. It only makes it likelier that they have stopped, by
     how far apart this reader's words have been coming (reading()): a gap
     they often leave says nothing, one they never leave says all there is to
     say, and a longer one no more.
   - The light runs at their pace for as long as they are likely reading, and
     never back for having run ahead.
   - It never leaves the text being read. When what is heard is clearly somewhere
     else in Gurbani, that place is offered (onOffer) and the reader decides.

   follower.js finds the first place; this file has it from then on. */

import { Follower, FL, sound, alike, fits, weight, apart, lineWords } from "./follower.js?v=t146";
import { Jaap } from "./jaap.js?v=t146";

export const KL = {
  SKIP: 0.4, SPREAD: 0.5,      // words passed unheard: how fast the next ones fall off in likelihood; and how much wider when time has gone by in which more were due
  WRONG: [0.1, 0.5],           // a word heard wrong: at least, at most. Between them, this reader's own share
  EXTRA: 0.03,                 // a word they didn't say
  ELSE: 0.008,                 // while reading, that the next word is not the next one
  STOP: 0.005,                 // …or that they have stopped without a quiet
  LAST: 0.06,                  // that a word is the last before a quiet
  OTHERS: 0.3,                 // …and that what is heard after one is somebody else
  OLD: 0.3,                    // that the service was right before it took words back, not after, all else equal
  START: 0.15,                 // not reading, that the next heard word is the reader's again
  NEXT: 0.6, ANY: 0.04,        // …and then the one after their last; anywhere in the text. The rest: near, or on the screen
  GO: 0.5, LEAVE: 0.98,        // how likely a place must be: to go on to it; to go anywhere else
  SETTLE: 4,                   // words followed before the place is the reader's
  ASK_AT: 4,                   // words that aren't the reader's before the rest of Gurbani is searched
  OFFER: 0.93, OFFER_WORDS: 7, OFFER_FOR: 3, OFFER_S: 14,        // sure enough to offer a place, after so many words, holding for so many; how long an offer stands with nothing more heard there
};

export class Keeper extends Follower {
  clear() { super.clear(); this.kept = false; this.good = 0; this.miss = 0.1; this.waiting = false; this.tail = null; this.gaps = []; this.gone = 0; this.on = 1; this.amiss = 0; this.odds = 0; this.away = null; this.offered(null); }
  stopped() { return this.kept && this.place ? this.place : super.stopped(); }
  offered(o) { const was = this.offer; this.offer = o; if ((was && was.at) !== (o && o.at)) { if (o) this.log("offer", { at: o.at, sure: o.sure }); else if (was) this.log("offer.gone", { at: was.at }); this.d.onOffer && this.d.onOffer(o); } }

  /* what stands now: after a word taken back, what stood when it was heard, as far as that still holds */
  now() { return this.tail || super.now(); }
  /* the likelihoods of a reader who is not reading move with the text, as the others do; so do the ones a word was weighed from */
  join() {
    const old = this.at0 || [], own = [this.start0, ...(this.trail || []), ...(this.open || [])], all = new Set(own.concat(this.tail, (this.open || []).map(s => s.from)).filter(s => s && s.wait)), cut = (g, x) => x.slice(g.off + (g.cut || 0), g.off + g.lenWas);
    const kept = [...all].map(s => [s, this.segs.filter(g => old.includes(g)).map(g => [g, cut(g, s.wait), own.includes(s) ? null : cut(g, s.al)])]);
    super.join(); const put = (g, x) => x.subarray(0, g.end - g.off);
    for (const [s, parts] of kept) { s.wait = new Float64Array(this.S.length); if (!own.includes(s)) s.al = new Float64Array(this.S.length); for (const [g, w, a] of parts) { s.wait.set(put(g, w), g.off); if (a) s.al.set(put(g, a), g.off); } }
  }

  /* ---------- from finding to keeping ---------- */
  settle(s) {
    this.kept = true; this.sawAt = null; const g = this.place.seg; this.segs = this.segs.filter(x => x === g); this.join();
    const own = x => { if (!x) return; let m = 0; for (const a of x.al) m += a; if (!(m > 1e-9)) { x.al[this.place.i] = 1; m = 1; } for (let i = 0; i < x.al.length; i++) x.al[i] /= m; x.out = 0; x.wait = x.wait || new Float64Array(x.al.length); };
    this.open.forEach((x, i) => { x.from = this.open[i - 1] || this.trail[this.trail.length - 1] || this.start0; }); [this.start0, ...this.trail, ...this.open].forEach(own); this.outside = 0; this.on = 1; this.waiting = false; this.gone = 0; if (this.trail.length > 3) this.miss = this.trail.filter(x => x.c < 0.6).length / this.trail.length; this.log("kept", { at: this.name(this.place), miss: +this.miss.toFixed(2) });
  }
  decide(t, grew) {
    if (this.kept) return this.keep(t, grew);
    const n0 = this.phase; super.decide(t, grew); const s = this.now();
    if (this.phase !== "follow" || !s) { this.good = 0; return; }
    if (n0 !== "follow") { this.good = 0; this.from0 = this.place; }
    if (grew) this.good = this.sure > 0.75 && s.out < 0.15 ? this.good + 1 : Math.max(0, this.good - 1);
    const f = this.from0, on = this.place && f && f.key === this.place.key && this.place.li - f.li >= 2 && this.place.li - f.li < 8 && this.sure > 0.7 && s.out < 0.3;      // or badly heard, and still followed over two panktis
    if (this.place && (this.good >= KL.SETTLE && s.out < 0.1 || on)) this.settle(s);
  }

  /* ---------- one heard word ----------
     quiet: how likely they had stopped before it, by this quiet alone (they may begin elsewhere); still: and by what their quiets have been; due: how many more words they had time for than were heard */
  step(prev, word, o = {}) {
    if (!this.kept) return super.step(prev, word, o);
    const { part = false, two = null, quiet = 0, still = quiet, due = 0, wrong = KL.WRONG[0] } = o, S = this.S, N = S.length, al = prev.al, wt = prev.wait, id = this.id, f = sound(word), E = this.fit(f, part), n = new Float64Array(N), h = new Float64Array(N);
    const stop = 1 - (1 - KL.OTHERS * quiet) * (1 - KL.STOP), off = KL.ELSE + quiet * (1 - KL.NEXT), next = 1 - wrong - KL.EXTRA - off; let A = 0, B = 0;      // having stopped, they go on from there or begin elsewhere, as after somebody else
    /* the word they may have said now, having said word i: the next one; or, when time has gone by, as far on as they read in it, or anywhere
       between, for the service hears nothing for seconds together while they read on */
    const ways = late => { const w = KL.SKIP + KL.SPREAD * late, p = [0]; let z = 0; for (let d = 1; d <= late + 6 * w + 1; d++) z += p[d] = Math.exp(-Math.abs(d - 1 - late) / w); return p.map(x => x / z); }, again = ways(1).slice(0, 7);
    const on = ways(due); if (due && still) for (let d = 1, near = ways(0); d < on.length; d++) on[d] = on[d] * (1 - still) + still * ((near[d] || 0) + (d <= due + 1 ? 1 / (due + 1) : 0)) / 2;
    const go = (i, a, p) => { const g = S[i].seg, end = g.end;
      for (let j = i + 1, d = 0; j < end && d < p.length - 1; j++) {
        const w = S[j]; if (w.opt) { if (d === 0) n[j] += a * 0.3 * E[id[j]]; continue; }
        n[j] += a * p[++d] * E[id[j]];
        if (d === 1) {
          if (j + 1 < end && !S[j + 1].opt && a > 1e-3) { const m = fits(alike(f, S[j].s + S[j + 1].s)); if (m > 3) n[j + 1] += a * FL.MERGE * m; }      // two words heard as one
          if (w.hdr && w.first) { let z = j; while (z < end && S[z].li === w.li && S[z].key === w.key) z++; if (z < end) n[z] += a * 0.12 * E[id[z]]; }      // a heading that is not read
        }
      }
      if (S[i].opt) { let z = i; while (z > g.off && S[z - 1].opt && S[z - 1].tok === S[i].tok && S[z - 1].li === S[i].li) z--; n[z] += a * 0.25 * E[id[z]]; } };      // a refrain sung again
    for (let i = 0; i < N; i++) {
      const a = al[i] * (1 - stop), b = wt[i] + al[i] * stop; A += a; B += b;
      if (a > 1e-7) { go(i, a * next, on); n[i] += a * KL.EXTRA; for (let j = i + 1, d = 0; j < S[i].seg.end && d < on.length - 1; j++) if (!S[j].opt) n[j] += a * wrong * on[++d]; if (i + 1 >= S[i].seg.end) n[i] += a * wrong; }
      if (b > 1e-7) { h[i] = b * (1 - KL.START); go(i, b * KL.START * KL.NEXT, again); }
    }
    if (two && two.al) for (let i = 0; i < N; i++) { const a = two.al[i]; if (a < 1e-3) continue; let j = i + 1; while (j < S[i].seg.end && S[j].opt) j++; if (j >= S[i].seg.end) continue; const m = fits(alike(two.f + f, S[j].s)); if (m > 3) n[j] += a * FL.SPLIT * m / two.c; }      // one word heard as two
    this.reread(A, E, n);
    /* or they began somewhere else */
    const R = this.rest() || this.seen(), els = A * off + B * KL.START * (1 - KL.NEXT), any = els * (R ? KL.ANY / (1 - KL.NEXT) : 1) / N, by = R ? els * (1 - KL.ANY / (1 - KL.NEXT)) / R.sum : 0; let c = 0, W = 0;
    for (let i = 0; i < N; i++) { n[i] += (any + (by ? by * R.w[i] : 0)) * E[id[i]]; c += n[i] + h[i]; W += h[i]; }
    if (!(c > 0)) c = 1e-300; for (let i = 0; i < N; i++) { n[i] /= c; h[i] /= c; }
    return { w: word, f, al: n, wait: h, out: W / c, c, part };
  }

  reread() {}
  hear(done, open, t = this.d.now()) {
    if (this.phase === "off") return;
    const keep = x => sound(x), D = done.filter(keep), all = D.concat(open.filter(keep)), nd = D.length, gap = t - this.lastT;
    if (!this.kept) { if (all.length > this.open.length) this.came(gap); super.hear(done, open, t); return; }
    if (all.length) this.measure(t, all.length); this.run(t);
    let k = 0; while (k < all.length && k < this.open.length && this.open[k].w === all[k] && this.open[k].part === (k === all.length - 1 && k >= nd)) k++;
    const was = this.open.slice(), had = was.length, grew = all.length > had, changed = k < all.length || k < had, stood = this.now(), gone = was.slice(k); let from = k < had ? was[k].from || was[k - 1] || this.trail[this.trail.length - 1] || this.start0 : stood;
    this.open.length = k; if (changed) this.tail = null;
    for (let i = k; i < all.length; i++) {
      const pv2 = this.open[i - 2] || (i - 2 < 0 ? this.trail[this.trail.length - 2 + i] : null) || null, b = i < had && was[i].opt || {};
      const st = { part: i === all.length - 1 && i >= nd, wrong: Math.max(KL.WRONG[0], Math.min(KL.WRONG[1], this.miss)), quiet: b.quiet || 0, still: b.still || 0, due: b.due || 0 };
      if (i === had) { st.quiet = 1 - this.reading(this.hushed(gap)); st.still = 1 - this.stayed(gap, t); st.due = Math.min(60, Math.round(Math.max(0, gap * this.pace / 1.5 - (all.length - had)) + this.hole / 1.5)); }
      const s = this.step(from, all[i], { ...st, two: pv2 && from.f && !(st.due > 2) ? { al: pv2.al, f: from.f, c: from.c } : null }); s.opt = st; s.from = from; this.open.push(from = s);
    }
    /* the service wrote its guess again. The words it took back were heard, at their time; the ones it has now are a later opinion of the same
       moment. So neither is thrown away: each counts by how well it fits the text from where it began */
    if (gone.length > 1 || gone.length && k === all.length) {
      const fit = q => q.reduce((a, s) => a * (s.lk || s.c), 1), a = KL.OLD * fit(gone), b = (1 - KL.OLD) * fit(this.open.slice(k)), w = a / (a + b), new1 = k < all.length, mix = (x, y) => x.map((v, i) => v * (1 - w) + y[i] * w), one = { ...from, al: mix(from.al, stood.al), wait: mix(from.wait, stood.wait), out: from.out * (1 - w) + stood.out * w };
      if (new1) { one.lk = (a + b) / Math.max(1e-300, fit(this.open.slice(k, -1))); this.open[all.length - 1] = one; } else this.tail = { ...one, part: false };
    }
    if (grew) { this.hole = 0; this.came(gap); }
    /* how much of this reader comes wrong: words that fit nowhere count as theirs once one that fits has followed */
    for (const s of this.open.slice(0, nd)) { if (s.c < 0.6) this.amiss++; else if (s.out < 0.5) { for (; this.amiss > 0; this.amiss--) this.miss = this.miss * 0.92 + 0.08; this.miss *= 0.92; } }
    if (nd) { this.trail.push(...this.open.splice(0, nd)); for (const s of this.trail) s.from = null; while (this.trail.length > FL.MEMORY) this.start0 = this.trail.shift(); }
    if (k < all.length) { this.lastT = t; this.keep(t, grew); if (this.away) this.awayHears(D, open, t); }
    else if (this.away && (D.length || changed)) this.awayHears(D, open, t);
  }
  hushed(gap) { return gap; }
  stayed(gap) { return this.reading(this.hushed(gap)); }
  /* s between this reader's words as they come. Real stops are few and stay among them: they are what a stop looks like */
  came(gap) { if (gap > 0.05 && gap < 4) this.gaps = this.gaps.concat(gap).slice(-40); }
  /* with nothing new heard for so long, are they still reading? As likely as this reader's words are later than that, against having said their last */
  reading(quiet) { let z = 4 * Math.exp(-quiet / 0.4); for (const g of this.gaps) z += quiet <= g ? 1 : Math.exp((g - quiet) / 0.15); z /= this.gaps.length + 4; return z / (z + KL.LAST); }

  /* ---------- where the reader is ---------- */
  keep(t, grew) {
    const s = this.now(); if (!s) return; const here = this.place, al = s.al, N = al.length, led = this.head && this.head.seg === here.seg ? this.head.u : -1e9;
    let best = -1, m = 0, run = 0; for (let i = 0; i < N; i++) { run += al[i]; if (i >= 5) run -= al[i - 5]; if (run > m) { m = run; best = i; } }
    /* how likely they are reading on from here: no further than they can be by now */
    const reading = not => { const p = this.place, reach = this.obs.u + this.pace * Math.min(12, t - this.obs.t) + 6; let x = 0; for (let i = Math.max(p.seg.off, p.i - 3); i < p.seg.end && this.U[i] < reach; i++) if (!(i > not - 5 && i <= not)) x += al[i]; return x; };
    this.outside = s.out; let w = null, go = false, far = false;
    if (best >= 0) {
      let at = best, v = -1; for (let i = Math.max(0, best - 4); i <= best; i++) if (al[i] > v) { v = al[i]; at = i; } w = this.S[at];
      const same = w.seg === here.seg, dl = same ? w.i - here.i : -1e9, told = this.fit(s.f, s.part)[this.id[at]] > 1;
      if (dl >= -2 && dl < 0 && w.li === here.li) { if (m > KL.GO) this.mark(here, t); }                          // the place waits for it
      else { far = !(dl >= 0 && (dl <= 6 || this.U[at + 1] <= led + 3)); go = told && m > KL.GO && !(far && m < KL.LEAVE * (m + reading(best))); }      // …to anywhere else when it is not here that they are
    }
    if (go) { if (far) this.log("turn", { from: this.name(here), to: this.name(w), sure: +m.toFixed(2) }); this.show(w, t, far); this.leaveAway(); this.odds = 0; }
    else if (grew && s.out > 0.5) this.odds++;
    this.waiting = s.out > 0.5; this.sure = m; this.on = reading();
    if (grew) this.log("word", { w: s.w, at: this.name(w), sure: +m.toFixed(2), wait: +s.out.toFixed(2), n: this.odds || undefined });
    if (this.odds >= KL.ASK_AT && !this.away) this.look2(t);
    this.tidy(t);
  }

  /* ---------- the place on the reader's time ---------- */
  mark(w, t) { super.mark(w, t); if (this.obs.t === t) this.gone = 0; }
  /* the light goes on for as long as they are likelier reading than not: from what was heard, by how late it came and the time since. It hurries when it
     is behind, eases when it is ahead, and never steps back */
  run(t) {
    const h = this.head, o = this.obs; if (!h || !o) return; if (!this.kept) return super.run(t);
    const dt = Math.max(0, Math.min(1, t - h.t)), v = this.pace, p = this.goes(t); h.t = t; this.gone += dt * p;
    let aim = o.u + v * (this.late() + this.gone);
    for (const u of this.lineEnds(o.u + 0.01, aim)) if (u < aim) { aim = Math.max(u - 0.01, aim - v * this.breath); if (aim < u) break; }      // their breath at a pankti's end
    const e = aim - h.u; h.u = e > 0 ? Math.min(aim, h.u + v * dt * (1 + Math.min(3, e * 1.2))) : h.u + v * dt * p * Math.max(0, 1 + e * 0.8);
  }
  goes(t) { return this.on * this.reading(this.hushed(t - this.lastT, t)) > 0.5 ? 1 : 0; }
  at(t = this.d.now()) {
    if (!this.kept) { const p = super.at(t); if (p) { const g = this.place.seg; let i = this.place.i; while (i + 1 < g.end && !(this.S[i].key === p.key && this.S[i].li === p.li && this.S[i].tok === p.tok)) i++; p.part = this.into(i); } return p; } if (this.phase === "off" || !this.place || !this.head) return null;
    this.run(t); const g = this.place.seg, from = this.from(); let i = from; const u = this.light.u + 1e-6; while (i + 1 < g.end && this.U[i + 1] <= u) i++; while (i > from && this.S[i].opt) i--;
    const w = this.S[i], moved = this.moved; this.moved = false;
    return { key: w.key, li: w.li, tok: w.tok, part: this.into(i), sure: this.sure, out: this.outside, moved, heard: i < this.place.i ? w : this.place, pace: this.pace, takes: w.u / this.pace, waiting: this.waiting };
  }
  from() { return this.place.i; }      // the light is never before the word last heard
  get light() { return this.head; }
  /* how much of word i is said */
  into(i) { const w = this.S[i], g = w.seg; return Math.max(0, Math.min(1, (this.light.u - (i > g.off ? this.U[i] : 0)) / w.u)); }
  tick(t = this.d.now()) {
    if (!this.kept) return super.tick(t);
    if (this.offer && t - this.offer.t > KL.OFFER_S) { this.leaveAway(); this.odds = 0; }
    if (this.away) this.away.f.tick(t); this.sees();
  }
  query() { if (!this.kept) return super.query(); }

  /* ---------- somewhere else: found on the side, and only offered ---------- */
  around() { return null; }
  look2(t) {
    const f = new Follower({ ...this.d, near: () => this.around(), view: null, stopped: null, onPhase: null, log: (e, d) => { if (e === "lock" || e === "search") this.log("away." + e, d); } }); f.clear(); f.phase = "search"; f.start0 = f.fresh(); f.lastT = t;
    this.away = { f, n: 0, t0: t }; const all = this.trail.slice(-KL.ASK_AT).map(s => s.w); f.hear(all, this.open.map(s => s.w), t); this.judge(t);
  }
  awayHears(done, open, t) { const a = this.away; if (!a) return; a.n++; a.f.hear(done, open, t); this.judge(t); }
  judge(t) {
    const a = this.away, f = a && a.f, s = f && f.now(); if (!s) return;
    const p = f.place, w = f.trail.length + f.open.length, ok = f.phase === "follow" && p && s.out < 0.1 && f.sure >= KL.OFFER && w >= KL.OFFER_WORDS;
    if (!ok) { a.good = 0; return; }
    if (s !== a.last) { a.good = (a.good || 0) + 1; a.last = s; } if (a.good < KL.OFFER_FOR) return;
    if (this.covers(p.key, p.li)) return;                                                  // in the text being read: its own words decide
    this.offered({ key: p.key, li: p.li, tok: p.tok, at: p.key + ":" + p.li, sure: +f.sure.toFixed(2), t });
  }
  leaveAway() { if (this.away) { this.away.f.clear(); this.away = null; } this.offered(null); }
  /* the reader says yes: the offered place is theirs now */
  async take() {
    const o = this.offer, a = this.away; if (!o || !a) return null; const f = a.f, p = f.place || o, gen = this.gen, g0 = { key: p.key, li: p.li };
    const s = await this.stretch(g0.key, g0.li, FL.BEHIND, 260, 25); if (gen !== this.gen || !s.words.length) return null;
    const seg = { ...s, prior: 1, page: true, hit: g0.li, hitKey: g0.key, score: 1, age: 0 }; this.away = null; this.offered(null);
    const open = this.open.map(x => x.w); this.segs = [seg]; this.trail = []; this.open = []; this.start0 = null; this.place = null; this.join();
    const w = this.S.find(x => x.key === p.key && x.li === p.li && x.tok === (p.tok || 0)) || this.S.find(x => x.key === p.key && x.li === p.li) || this.S[0], al = new Float64Array(this.S.length); al[w.i] = 1;
    this.start0 = { al, wait: new Float64Array(al.length), out: 0, c: 1 }; this.obs = null; this.waiting = false; this.on = 1; this.odds = 0; const t = this.d.now(); this.pace = f.pace; this.long = f.long; this.brief = f.brief;
    this.tail = null; this.open = open.map(x => ({ ...this.start0, from: this.start0, w: x, f: sound(x), part: false, al: al.slice(), wait: new Float64Array(al.length), opt: {} })); this.lastT = t; this.show(w, t, true); this.setPhase("follow"); this.log("offer.taken", { at: this.name(w) }); return { key: w.key, li: w.li };
  }
}

/* ---------- following on (§13.3, from t108) ----------
   The same belief, with another answer to one question: what does it take for the light to be somewhere else? In Keeper two or three words
   that fit a far place better were enough, and Gurbani says the same few words in many places. Here a place costs what it takes to get
   there. Reading on is free. A few panktis on, when the reader's pace and the time passed explain it (the service heard nothing for a while),
   cost a word heard there for every three panktis passed. Anywhere else, ahead or back, costs the reader's own word: it is offered, the light stands
   where it was, and going on from there is followed as after any pause. Only two things count as their word: they moved the page there
   and read there, or they have read on there for panktis together with nothing of it fitting here. */
export const SL = {
  SURE: 0.8,            // how likely the place must be to catch up to it
  GAP: 1.2, KNOWN: 3,   // after s with nothing heard, words that fit before the place is known again. Till then they may be as far on as the time since it was last known allows
  WORDS: 2, BACK: 4, PER: 3,       // words heard there, at least: ahead, and back, where the same few words are oftenest; one for every PER panktis passed when that is more
  ROOM: 1.3, SLACK: 4, LONG: 20,      // how much faster than their pace they may have read what was not heard; and a word or two more; s of it at most
  ASK: 6,               // words heard at a place their pace doesn't explain, before it is offered
  PAGE: 4,              // …before it is theirs, when they moved the page there
  PAY: 8,             // …and for what their pace doesn't explain, ahead or back: a word heard there for each so much of it, some five words of the text
  TELL: 2, AGAIN: 6,          // …less so many, back, for words that fit nowhere from here on: they tell the two places apart. Not one the service took back within so many s and sent again
  REREAD: 0.04,               // while reading, that the next word is one of this pankti or the two above again
  HOLD: 0.4, EASE: 1.5, CALM: [4, 5.5],      // the light is held so many words back, and runs slower the less sure it is that they read on: all of it up to the first pace (words a second), none from the second on
  READ_ON: [2, 1.5], LIKE: 0.8, KEPT: 24, FADE: [3.5, 1.2, 8, 2],      // (from t112) a time with no word placed: how often they read on through it against having stopped, before this reader has shown which; which of theirs count, the ones at least so much of it long; how many are kept; and when it fades: after so many s, or that much more than the longest they read on through, up to so many; and by how many s
  FLOW: [4, 4.8], ON: 12, FAR: 20, TAIL: 0.6,      // (from t120) …in full flow, all of it from the second pace (words a second) on: read on, so many to READ_ON's second; for some so many words, and then it fades quicker, in so many s
  DEAF: 6, WAKE: 1.2, SHUT: 0.6,      // …when nobody was listening: read on, so many to one; the s until words come again once the mic is open; and how much of such a time counts towards the fading
  DUE: 1,               // (from t122) the word lit goes on until the next is due, so much of the text (a word, about), and waits there
  END: 0.6,             // the breath the light leaves at a pankti's end: longer than so many of theirs
  NEAR: 6, RUN: 1.2, CATCH: [1.5, 0.8],      // words that come again up to so many panktis on are run to, in some s; and any other small way behind is made up at most so much quicker than they read, sooner the further
  ALIKE: 0.04, OTHER: 0.02, PAST: 2, ANG: 20,      // (from t119) places the words fit alike: each at least so much as the likeliest (less, and what was said before them tells them apart); and what each of the others keeps once one is taken
  OWN: 12, OWN_LINES: 2,      // …and anywhere in the text without being asked: so many words and panktis, one after another
  SUNG: 0.05, AGAIN_S: 10, ON_S: 0.37,      // (from t123) sung, not read: how likely before anything tells; a phrase begun again is so much likelier of somebody who sings, a next pankti so much less
  SLOW: [1.4, 3], SLOW_S: [2.5, 0.33],      // …and so is every such turn at the first pace (words a second) or slower; less from the second on
  EDGE: [2, 3, 3], FATEH: 0.1,      // (from t132) with one Shabad on the page: the panktis a hukam says again, at its beginning, at its end, and of its beginning after its end; and what Fateh leaves of singing
  SURE_S: [0.02, 0.95], STAYS: 0.6,      // …at least and at most; and how much of it is left when Follow me is opened again
  GIVES: 0.8, AHEAD: 0.5,     // (from t126) what a pankti come back to keeps of that with each other one sung, and how far one is ahead of the others before it is held
  SHABAD: 40,                 // panktis of a Shabad to look at each way, when no heading ends it sooner
};
/* ---------- sung (§13.3, from t135) ----------
   Karam, Dec 30: "Differentiation with the first word itself and waiting for confirmation when repetitive matches between panktis", "sometimes refrain is a smaller pankti usually based around main vishraams".
   Who sings goes through one Shabad part by part, and after any part any other can come: so the question is only which part this is. A part begins where a pankti does or after a main vishraam (the text's own, never one we worked out).
   What was heard last is weighed over the words of that Shabad alone, from the start each time: on within the part, or, likeliest where one ends, at the beginning of another; the one sung just now, the next one and the
   ones come back to most a little likelier. A word only one part has is enough; one that several have moves nothing, and the next one tells. */
export const SO = {
  OVER: [0.9, 0.45, 0.04], QUIET: 0.6,     // that a part begins next: after a pankti's last word, at a main vishraam, elsewhere; and after a quiet
  AGAIN: 4, NEXT: 4, BACKS: 2, HALF: 0.6, IN: 0.03,      // how much likelier the same part again, the next, one come back to (each time); a part after a vishraam against a whole pankti; and any other word
  WRONG: 0.12, SKIP: 0.06, EXTRA: 0.06, OTHER: 0.04, STAY: 0.6,      // a word heard wrong; one not heard; one said twice or drawn out; something that is none of it, and more of that after it
  SURE: 0.8, WORD: 0.6,          // how much of all that a pankti must have before the light goes there; and a place within the one it is in
};
export class Stayer extends Keeper {
  clear() { super.clear(); this.jaap = new Jaap(); this.sang = false; this.times = {}; this.asideWas = this.saysWas = ""; this.ownOf = ""; this.guess = null; this.alt = null; this.altGood = 0; this.offerAlt = null; this.took = []; this.still = false; this.there = null; this.came1 = 1; this.known = null; this.sent = -1e9; this.hush = 0; this.lulls = this.d.lulls || []; this.shut = null; this.woke = -1e9; this.deaf = 0; this.runs = this.told = false; this.rush = 0; this.sung = Math.min(SL.STAYS, Math.max(SL.SUNG, this.lulls.sung || 0)); this.turn = null; this.beyond = 0; this.visited = this.lastSung = this.begun = null; this.backs = new Map(); this.held = this.mate = null; this.sungs = []; }
  hear(done, open, t = this.d.now()) {
    this.jaap.hear(done, open, t); const now = done.concat(open).filter(x => sound(x)), n = now.length - this.open.length; let k = 0; while (k < now.length && k < this.open.length && this.open[k].w === now[k]) k++;
    this.took = this.took.filter(x => t - x.t < SL.AGAIN).concat(this.open.slice(k).map(x => ({ t, f: x.f }))); this.came1 = Math.max(1, n);      // several words can come at once
    if (n > 0) this.still = false; if (n > 0 && t - this.lastT > SL.GAP && this.there) this.there.k = 0;
    this.hush = Math.max(this.hush, t - this.sent); super.hear(done, open, t); this.sent = t; if (n > 0) this.hush = 0;
  }
  /* the service hears a voice for as long as it sends anything at all, its own words written again or taken back too: only what it leaves quite empty
     is a quiet. (In Karam's log of Dec 28 every stop had one; two gaps in five had none, and he was reading on in all of those) */
  hushed(gap, t) { return Math.min(gap, t == null ? this.hush : Math.max(0, (this.shut || t) - Math.max(this.sent, this.woke))); }
  /* the mic closed and opened again, by our own hand or by the service's failing (failed: it was deaf before it said so): a quiet in which nobody listened says nothing of the reader */
  ears(on, t = this.d.now(), failed = false) {
    if (!on) { if (failed) this.sent = t; if (this.shut == null) this.shut = t; return; } if (this.shut == null) return;
    this.deaf += t + SL.WAKE - this.shut; this.shut = null; this.woke = t + SL.WAKE;
  }
  lost() {}      // the time the mic was closed is in the time since the last word
  /* a time with no word placed: the service heard nothing, or heard it wrong, or they had stopped. Where they were when it was over says which, and
     what it has been with this reader so far says what it most likely is now */
  lull(w, t) {
    const o = this.obs, du = o ? this.said(w) - o.u : 0, dt = o ? t - o.t : 0; if (du > 0 || !dt) this.deaf = 0; if (!(du > 0)) return;
    if (dt > 1 && !this.told) { this.lulls.push({ s: dt, on: du / dt > 0.55 * this.pace }); if (this.lulls.length > SL.KEPT) this.lulls.shift(); } this.told = false;
  }
  mark(w, t) { this.lull(w, t); super.mark(w, t); }
  /* reading in full flow, 0 to 1. A slow reader's silence is a pause; a fast reader's is nearly always words the service missed (his logs of Dec 28 and 29:
     of the times over 4 s without a word he read on through 30 of 33 at such a pace, and through none of 24 when slow) */
  flow() { return this.kept ? Math.max(0, Math.min(1, (this.pace - SL.FLOW[0]) / (SL.FLOW[1] - SL.FLOW[0]))) : 0; }
  missed(t) {
    const shut = this.shut != null || t < this.woke, s = Math.max(0, t - this.obs.t - (1 - SL.SHUT) * Math.max(0, this.deaf + (this.shut != null ? t - this.shut : 0))); const f = this.flow(); let a = SL.READ_ON[0] + f * (SL.ON - SL.READ_ON[0]), b = SL.READ_ON[1], long = SL.FADE[0] + f * Math.max(0, SL.FAR / this.pace - SL.FADE[0]); for (const l of this.lulls) { if (l.s >= SL.LIKE * s) l.on ? a++ : b++; if (l.on) long = Math.max(long, Math.min(SL.FADE[2], SL.FADE[1] * l.s)); }
    return Math.max(a / b, shut ? SL.DEAF : 0) * Math.exp(-Math.max(0, s - long) / (SL.FADE[3] + f * (SL.TAIL - SL.FADE[3])));
  }
  /* are they still reading, with nothing placed since the last word that was */
  going(t) { const m = this.missed(t), k = this.either(this.reading(this.hushed(t - this.lastT, t)), m); return this.on * k + (1 - this.on) * m / (1 + m); }
  either(q, m) { const z = q / Math.max(1e-9, 1 - q) + m; return z / (1 + z); }
  goes(t) { return this.going(t); }
  stayed(gap, t) { const q = this.reading(this.hushed(gap)); return this.obs ? this.either(q, this.missed(t)) : q; }
  /* the text looked at moves on now and then, and what was read long ago is let go: the light's own measure begins later then, and what was
     measured by the old one moves with it. (Until t108 it didn't: after a few minutes the light was suddenly as far ahead as what was let go was long) */
  join() {
    const p = this.place, u = p && this.U && this.S[p.i] === p ? this.U[p.i + 1] : null; super.join(); const q = this.place;
    if (u != null && q) { const d = this.U[q.i + 1] - u; if (d) { for (const x of [this.obs, this.head, this.lamp]) if (x) x.u += d; if (this.lamp && this.lamp.w != null) this.lamp.w += d; } }
    this.rounds();
    for (const k of ["there", "known"]) if (this[k] && this.S[this[k].w.i] !== this[k].w) this[k] = null; if (this.there && this.S[this.there.from.i] !== this.there.from) this.there.from = this.there.w;
    if (this.alt) { this.alt = this.alt.filter(w => this.S[w.i] === w); if (!this.alt.length) this.alt = null; }
    if (this.offerAlt) { this.offerAlt = this.offerAlt.filter(w => this.S[w.i] === w); if (!this.offerAlt.length) this.offerAlt = null; }
  }
  /* a Bani read again and again goes on into itself, and the text looked at then holds the same words more than once. They are one place: which round it
     is comes from where the reader was, never from what was heard, so what speaks for a word counts at its nearest copy. (Until t117 the next round took
     its share of every word, and a clear run of them was never sure enough to follow) */
  rounds() {
    this.same = null; const S = this.S;
    for (const g of this.segs) {
      let again = false; for (let i = g.off + 1; i < g.end && !again; i++) again = S[i].key === S[i - 1].key ? S[i].li < S[i - 1].li : S[i].key === S[g.off].key; if (!again) continue;
      const at = new Map(); for (let i = g.off, z = i; i < g.end; i++) { if (i > g.off && (S[i].li !== S[i - 1].li || S[i].key !== S[i - 1].key)) z = i; const k = S[i].key + ":" + S[i].li + "." + (i - z), l = at.get(k); if (l) l.push(i); else at.set(k, [i]); }
      for (const l of at.values()) if (l.length > 1) (this.same = this.same || []).push(l);
    }
  }
  nearest(l) { const p = this.place ? this.place.i : 0; let b = l[0]; for (const i of l) if (Math.abs(i - p) < Math.abs(b - p)) b = i; return b; }
  /* words that fit several places alike, and all but surely one of them (from t119; Karam, Dec 29: "at any point it should look forward and land on the first match"): the first from
     where the page is on (the pankti just above it too), or the last before it. It is a guess, and only among those places: until something is said that is not in all of them they are held as one, nearly all
     of it here, a little there, and then the words go on as ever, ahead or back. One word alone does not take the light from one to another: it can be heard wrong, or be said to somebody */
  decide(t, grew) {
    if (!this.kept && this.phase === "search") this.pick();
    const was = this.place; super.decide(t, grew); const g = this.guess; if (!g) return;
    if (this.kept || this.phase !== "follow") { this.guess = null; return; }
    const s = this.now(), p = s && this.peak(s, t), at = this.place, far = (a, b) => a.seg !== b.seg || Math.abs(a.i - b.i) > 10; if (!p) return;
    if (this.alikes().here.has(p.w) || far(p.w, at)) this.good = 0; if (this.good >= 2 || was && far(was, at)) g.over = true;      // two words followed past them, or gone on to another: it is settled
  }
  /* where the page is on, and what is counted from as the closest */
  from1(v) { const stop = this.stopped(); return stop && this.close(stop, v) ? stop : this.d.near && this.d.near(); }
  /* three words that several places share, and a closer one than the likeliest among them (a longer title that begins as a short one does): the next word tells (from t135) */
  copies(s, i) { const id = this.id, S = this.S, near = this.from1(this.d.view && this.d.view()), d = near && this.off(S[i], near); if (near) for (let j = 2; j < S.length; j++) if (j !== i && id[j] === id[i] && id[j - 1] === id[i - 1] && id[j - 2] === id[i - 2] && this.off(S[j], near) < d) return 0; return super.copies(s, i); }
  picked(p) { return !!this.guess && !!p && this.alikes().here.has(p.w); }
  early(w) { return !!this.guess && this.alikes().ends.has(w); }
  /* a word's whole pankti, and which of its words it is: two that are alike are the same pankti written twice. One that only opens or closes like another is told by its next words, as ever */
  line(i) { const S = this.S, x = S[i], on = y => y && y.seg === x.seg && y.key === x.key && y.li === x.li; let a = i, b = i; while (on(S[a - 1])) a--; while (on(S[b + 1])) b++; return b - a < 2 ? null : S.slice(a, b + 1).map(y => y.s).join(" ") + "|" + (i - a); }
  pick() {
    this.guess = null; const s = this.now(), n = this.trail.length + this.open.length; if (!s || n < 3 || s.out >= 0.12) return; const p = this.peak(s, this.lastT), S = this.S, al = s.al, line = p && this.line(p.i); if (!line) return;
    const v = this.d.view && this.d.view(), near = this.from1(v); if (!near) return; let sum = 0;
    const at = new Map(); for (const i of this.holding(line, near.key)) { let m = 0; for (let z = Math.max(0, i - 3); z <= Math.min(S.length - 1, i + 1); z++) m += al[z]; sum += m; const k = S[i].key + ":" + S[i].li, l = at.get(k); if (!l || m > l.m) at.set(k, { w: S[i], m }); }
    if (sum < (p.w.seg.page ? FL.FIND : FL.FIND_FAR)) return; const top = Math.max(0, ...[...at.values()].map(x => x.m)), L = [...at.values()].filter(x => x.m > SL.ALIKE * top).map(x => x.w); if (L.length < 2) return;
    L.sort((a, b) => this.off(a, near) - this.off(b, near) || b.i - a.i);
    this.guess = { w: L[0], line, near }; const all = [...this.trail, ...this.open];
    if (v && L.some(w => this.close(w, v))) { for (const { al } of all) for (const [a, b] of this.alikes().pairs) if (al[a] > al[b]) [al[a], al[b]] = [al[b], al[a]]; this.guess = null; return; }      // near them on the page: the likeliest is the closest, and none is held back
    for (const x of all) this.hold(x); this.log("alike", { at: this.name(L[0]), of: L.length });
  }
  /* how far a place is from where they are, in panktis: one behind counts as twice as far as one ahead */
  off(w, near) { const d = (w.key === near.key ? 0 : (+w.key.slice(2) - +near.key.slice(2)) * SL.ANG) + w.li - near.li; return d < 0 ? -d * SL.PAST : d; }
  holding(line, near) { const S = this.S, w = line.slice(0, line.lastIndexOf("|")).split(" ")[+line.slice(line.lastIndexOf("|") + 1)], L = []; for (let i = 0; i < S.length; i++) if (S[i].s === w && apart(near, S[i].key) <= 5 && this.line(i) === line) L.push(i); return L; }
  /* here: the words of the one taken that the others have too; pairs: [a word of another, the same word here]; ends: the first word after them in another; twice: [i, i] of a word that two stretches
     the search found both hold, the second in the one the light is in */
  alikes() {
    const g = this.guess, S = this.S, own = this.place && this.phase === "follow" ? this.place.seg : g.w.seg; if (g.S === S && g.own === own) return g; Object.assign(g, { S, own, here: new Set(), pairs: [], ends: new Set(), twice: [] });
    const k = w => w.key + ":" + w.li + "." + w.tok + w.s, at = new Map(); for (const w of S) if (w.seg === own) at.set(k(w), w.i); for (const w of S) if (w.seg !== own) { const i = at.get(k(w)); if (i != null) g.twice.push([w.i, i]); }
    const b = at.get(k(g.w)); if (b == null) return g;
    for (const a of this.holding(g.line, g.near.key)) { if (k(S[a]) === k(S[b])) continue; let z = 0; for (; a - z >= S[a].seg.off && b - z >= own.off && S[a - z].s === S[b - z].s; z++) { g.pairs.push([a - z, b - z]); g.here.add(S[b - z]); } for (z = 1; a + z < S[a].seg.end && b + z < own.end && S[a + z].s === S[b + z].s; z++) { g.pairs.push([a + z, b + z]); g.here.add(S[b + z]); } if (a + z < S[a].seg.end) g.ends.add(S[a + z]); }
    return g;
  }
  hold(s) { const g = this.alikes(), al = s.al; for (const [a, b] of g.twice) { al[b] += al[a]; al[a] = 0; } if (!g.over) for (const [a, b] of g.pairs) { const m = al[a] + al[b]; al[a] = m * SL.OTHER; al[b] = m * (1 - SL.OTHER); } }
  step(prev, word, o) { const s = super.step(prev, word, o); if (this.guess && !this.kept) this.hold(s); if (this.same) for (const l of this.same) { const b = this.nearest(l); for (const al of [s.al, s.wait]) if (al) for (const i of l) if (i !== b) { al[b] += al[i]; al[i] = 0; } } return s; }
  seen() {
    const v = this.same && this.d.view && this.d.view(); if (!v || v.from.key !== v.to.key) return super.seen(); const S = this.S, w = new Float64Array(S.length), { li: a } = v.from, { li: b } = v.to; let sum = 0;
    const on = x => x.key === v.to.key && (a <= b ? x.li >= a && x.li <= b : x.li >= a || x.li <= b), hold = new Set(); for (const l of this.same) if (on(S[l[0]])) { const n = this.nearest(l); for (const i of l) if (i !== n) hold.add(i); }
    for (let i = 0; i < S.length; i++) if (on(S[i]) && !hold.has(i)) sum += w[i] = 0.6; return { S, w, sum: sum || 1 };
  }
  /* the word before w was the one heard before this one: it was heard there too */
  before(w, s) { const p = this.open[this.open.length - 2] || (this.open.length < 2 ? this.trail[this.trail.length - 2 + this.open.length] : null), x = this.S[w.i - 1]; return p && p.f && x && x.seg === w.seg && this.there.n < 2 && this.fit(p.f, false)[this.id[x.i]] > 1 ? 1 : 0; }
  /* read, or sung? (from t123) Who reads goes on from pankti to pankti; who sings goes round in one Shabad: a phrase again and again, and back to the refrain. In his logs up to a sixth of the turns
     went back when he read, and most of them when he sang. So each turn tells, by which way it went and how fast they are, and it is nothing but a likelihood: it needs no setting, and is over when they read on.
     A turn: three words, one after another, that were said before, or the first three in another pankti; each surely where it is taken to be */
  turns(w, m, told, t) {
    if (!told || m < SL.SURE) return; const q = this.turn, S = this.S; if (!q || S[q.w.i] !== q.w || q.w.seg !== w.seg) { this.turn = { w, n: 0, how: "" }; this.times[w.key + ":" + w.li] = this.times[w.key + ":" + w.li] || 1; return; }
    const d = w.i - q.w.i; if (d < -2) this.turn = { w, to: w, n: 1, how: "again", till: q.w, t, u: this.U[w.i + 1] }; else if (d > 0) { if (q.how === "again" && w.i > q.till.i) q.how = ""; if (q.how) q.n++; else if (w.li !== q.w.li || w.key !== q.w.key) { q.how = "on"; q.n = 1; q.t = t; q.u = this.U[w.i + 1]; } q.w = w; }
    const x = this.turn; if (!x.how || x.n < 3) return; const y = x.how === "again" ? x.to : x.w, of = y.key + ":" + y.li; this.times[of] = (this.times[of] || 0) + 1; const [a, b] = SL.SLOW, z = Math.max(0, Math.min(1, (b - (x.at = (this.U[x.w.i + 1] - x.u) / Math.max(0.2, t - x.t))) / (b - a))), slow = Math.exp(z * Math.log(SL.SLOW_S[0]) + (1 - z) * Math.log(SL.SLOW_S[1]));
    const o = this.sung / (1 - this.sung) * (x.how !== "again" ? (slow * SL.ON_S) ** (1 / this.led()) : this.customs(x) ? 1 : slow * SL.AGAIN_S); this.sung = Math.max(SL.SURE_S[0], Math.min(SL.SURE_S[1], o / (1 + o))); this.lulls.sung = this.sung; x.how = ""; x.n = 0; this.sang1(w, x.at);
  }
  sings() { return this.kept && this.sung > 0.5; }
  /* said whenever it changes (from t137): also when it is known from the start, from the singing just before, and when Fateh ends it */
  sang1(w, pace) { const on = this.sings(); if (on !== this.sang) { this.sang = on; this.log("sings", { on, at: this.name(w), pace: pace == null ? undefined : +pace.toFixed(1) }); } }
  /* a hukam says some of it again too, and by a set pattern (Karam, Dec 30): its first pankti or two and its last few, twice at the most, and after its end the first few once more. A Shabad sung has one pankti again and again. So it is
     the count that tells, with one Shabad on the page: what a hukam has says nothing of singing, a time more than that, or a return from anywhere else, does */
  customs(x) {
    if (!this.alone()) return false; const S = this.S, g = this.shabad(x.to.i), L = [], E = SL.EDGE; for (let i = g.a; i < g.b; i++) if (!S[i].hdr && (S[i].first || !L.length)) L.push(i); const n = L.length, at = i => { let k = -1; while (k + 1 < n && L[k + 1] <= i) k++; return k; };
    const to = at(x.to.i), from = at(x.till.i), most = to < E[0] && from < E[0] ? 2 : from < n - 1 ? 0 : to >= n - E[1] ? 2 : to < E[2] ? 3 : 0; return this.times[x.to.key + ":" + x.to.li] <= most;
  }
  /* how many times more one pankti has been said than the others as a rule: the more, the less a pankti read on says of reading */
  led() { if (!this.alone()) return 1; const T = Object.values(this.times).sort((a, b) => a - b); return Math.max(1, T[T.length - 1] - T[T.length >> 1]); }
  /* the pankti they come back to (from t126; Karam, Dec 30: "it will never be two, right? For one shabd, right?"). What each pankti of the Shabad has of that fades a little with every
     other one sung, and one come back to gains 1; the first one sung begins with 1, for Kirtan opens with its refrain. The one clearly ahead of all others is held, till another is ahead of it by more than a time come
     back to, so two sung together don't take turns. Those two are held both (`mate`, below) */
  comes(w, told, m, from) {
    const p = this.place, k = p.key + ":" + p.li, B = this.backs; let v = this.visited; if (this.lastSung == null) { this.lastSung = from.key + ":" + from.li; B.set(this.lastSung, 1); this.sungs = [this.lastSung]; } if (!v || v.k !== k) v = this.visited = { k, n: 0, w: null };
    if (!told || m < SL.SURE || w.key !== p.key || w.li !== p.li || w === v.w) return; v.w = w; if (++v.n !== SL.WORDS || this.lastSung === k) return; this.lastSung = k; this.sungs.push(k); if (this.sungs.length > 40) this.sungs.shift(); this.counts(k, p); this.pairs();
  }
  counts(k, p) {
    const B = this.backs;
    const g = this.shabad(p.i), of = new Set(), S = this.S, one = this.alone(); if (!one) for (let i = g.a; i < g.b; i++) of.add(S[i].key + ":" + S[i].li); for (const [x, n] of B) if (one || of.has(x)) B.set(x, n * SL.GIVES); else B.delete(x);
    const n = (B.has(k) ? B.get(k) + 1 : B.size ? 0 : 1); B.set(k, n); if (this.held && !B.has(this.held.k)) { this.held = this.mate = null; this.sungs = [k]; } if (this.held && (this.held.k === k || this.mate === k) || n < 1) return; if (this.held) { if (n <= B.get(this.held.k) + 1) return; } else for (const [x, z] of B) if (x !== k && n < z + SL.AHEAD) return;
    this.held = { k, key: p.key, li: p.li }; this.mate = null; this.log("refrain", { at: k, n: +n.toFixed(2) });
  }
  /* a refrain of two (from t127; Karam, Dec 30: "Pinning two when needed is a good idea"): the pankti sung with the one held, time after time and the same one first, when they come back from different ones. A time is all that is sung of the
     two with nothing else between. With it two of the last three times, it is held too; two times without it, and it is let go. Verses sung twice over with the refrain between come back from the same one, and a verse's own pankti stands now after it, now before: no pair */
  pairs() {
    const H = this.held, was = this.mate; if (!H) { this.mate = null; return; } const L = this.sungs, of = new Set(L); of.delete(H.k); let best = null, top = 0;
    for (const x of of) {
      const T = []; let q = null; for (let i = 0; i < L.length; i++) { const k = L[i]; if (k !== H.k && k !== x) q = null; else if (!q) T.push(q = { from: L[i - 1] || null, first: k, h: k !== x, two: false }); else { q.h = true; q.two = true; } }
      const R = T.filter(t => t.h && !(t === q && !t.two)), last = R.slice(-3).filter(t => t.two), one = L => new Set(L.map(t => t.first)).size === 1;      // the time under way counts once both are sung in it
      if (was === x) { if (R.slice(-2).some(t => t.two)) { best = x; break; } } else if (!was && last.length > Math.max(1, top) && one(last) && new Set(R.filter(t => t.two && t.from).map(t => t.from)).size > 1) { best = x; top = last.length; }
    }
    if (best !== was) { this.mate = best; const i = best ? best.lastIndexOf(":") : 0; this.held = { ...H, mate: best ? { k: best, key: best.slice(0, i), li: +best.slice(i + 1) } : null }; this.log("refrain", { at: H.k, with: best || "none" }); }
  }
  /* the Shabad's words, and where its parts begin */
  song(own) {
    const k = this.song1; if (k && k.S === this.S && k.a === own.a && k.b === own.b) return k; const S = this.S, W = [], P = [], part = []; let z = -1;
    for (let i = own.a; i < own.b; i++) { const w = S[i]; if (w.opt) continue; const q = W.length, was = W[q - 1]; if (!was || w.li !== was.li || w.key !== was.key) { P.push({ q, half: false }); z++; } else if (was.brk) { P.push({ q, half: true }); z++; } W.push(w); part.push(z); }
    return this.song1 = { S, a: own.a, b: own.b, W, P, part, over: W.map((w, q) => q + 1 === W.length || W[q + 1].li !== w.li || W[q + 1].key !== w.key ? SO.OVER[0] : part[q + 1] !== part[q] ? SO.OVER[1] : SO.OVER[2]) };
  }
  /* which of its words was said last: a likelihood for each, and out, for none of them */
  singing(own) {
    const { W, P, part, over } = this.song(own), N = W.length, H = this.trail.concat(this.open), w0 = P.map(x => (x.half ? SO.HALF : 1) * (1 + SO.BACKS * (this.backs.get(W[x.q].key + ":" + W[x.q].li) || 0))), sum = w0.reduce((a, b) => a + b, 0) + SO.IN * N;
    let al = new Float64Array(N).fill(SO.IN / sum / 2), out = 0.5; P.forEach((x, i) => { al[x.q] += w0[i] / sum / 2; });
    for (const s of H) {
      if (!s.f) continue; const E = this.fit(s.f, s.part), quiet = SO.QUIET * (s.opt && s.opt.quiet || 0), n = new Float64Array(N), B = new Float64Array(P.length); let all = 0;
      for (let q = 0; q < N; q++) { const a = al[q]; if (a < 1e-9) continue; const b = 1 - (1 - over[q]) * (1 - quiet); B[part[q]] += a * b; all += a * b; const g = a * (1 - b); if (q + 1 < N) n[q + 1] += g * (1 - SO.SKIP - SO.EXTRA - SO.OTHER); if (q + 2 < N) n[q + 2] += g * SO.SKIP; n[q] += g * SO.EXTRA; }
      const back = out * (1 - SO.STAY), z = sum + SO.AGAIN + SO.NEXT, from = all / z + back / sum; for (let i = 0; i < P.length; i++) n[P[i].q] += (from * w0[i] + (B[i] * SO.AGAIN * w0[i] + (i ? B[i - 1] : B[P.length - 1]) * SO.NEXT) / z) * (1 - SO.OTHER); for (let q = 0; q < N; q++) n[q] += from * SO.IN;
      let c = 0; for (let q = 0; q < N; q++) c += n[q] *= (1 - SO.WRONG) * E[this.id[W[q].i]] + SO.WRONG; out = out * SO.STAY + (1 - out) * SO.OTHER; c += out; for (let q = 0; q < N; q++) n[q] /= c; out /= c; al = n;
    }
    /* the pankti that has the most of it, and the word in it */
    let best = -1, m = 0; for (let q = 0; q < N;) { let x = 0, z = q; while (z < N && W[z].li === W[q].li && W[z].key === W[q].key) x += al[z++]; if (x > m) { m = x; best = q; } q = z; } if (best < 0) return null;
    let at = best; for (let q = best; q < N && W[q].li === W[best].li && W[q].key === W[best].key; q++) if (al[q] > al[at]) at = q; return { w: W[at], m, in: (al[at - 1] || 0) + al[at] + (al[at + 1] || 0), out };
  }
  /* where in its pankti what is sung now was begun: at its first word, or after a main vishraam. Going on over a vishraam is still what was begun before it */
  starts(w, own) {
    const { P, W, part } = this.song(own), q = W.indexOf(w), b = this.begun; if (q < 0) return; const here = b && b.w.li === w.li && b.w.key === w.key; let i = part[q]; const p = P[i].q;
    if (here && !(w.i < b.w.i && q - p < 2)) { b.w = w; return; } const H = this.trail.concat(this.open), n = H.length - 1 - (q - p);
    if (P[i].half && [n - 1, n - 2].some(z => H[z] && H[z].f && this.fit(H[z].f, false)[this.id[W[p - 1].i]] > 1)) while (P[i].half) i--;      // the words before that vishraam were heard just before: it was begun there
    this.begun = { w, tok: P[i].half ? W[P[i].q].tok : 0 };
  }
  since(p) { const b = this.begun; return this.sings() && b && b.w.li === p.li && b.w.key === p.key ? b.tok : 0; }
  refrain() { return this.held && this.sings() ? this.held : null; }
  /* the Shabad word i is in: from its heading to the next one */
  shabad(i) { const S = this.S, g = S[i].seg, k = this.around1; if (k && k.S === S && i >= k.a && i < k.b) return k; let a = i, b = i + 1, n = 0; while (a > g.off && !(S[a - 1].hdr && !S[a].hdr) && n <= SL.SHABAD) { if (S[a].first) n++; a--; } n = 0; while (b < g.end && !(S[b].hdr && !S[b - 1].hdr) && n <= SL.SHABAD) { if (S[b].first) n++; b++; } return this.around1 = { S, a, b }; }
  /* the end of the pankti word i is in, in the light's measure */
  ends1(i) { const S = this.S, x = S[i]; while (i + 1 < x.seg.end && S[i + 1].li === x.li && S[i + 1].key === x.key) i++; return this.U[i + 1] - 0.01; }
  /* …and the Shabad's, when it is alone: what comes after its last pankti, if anything, is theirs to say */
  ends2(i) { const g = this.S[i].seg; while (i + 1 < g.end && !this.begins(i + 1)) i++; return this.U[i + 1] - 0.01; }
  /* panktis from word a to word b */
  lines(a, b) { let n = 0; for (let i = Math.min(a, b) + 1; i <= Math.max(a, b); i++) if (this.S[i].first) n++; return n; }
  /* one Shabad alone on the page (from t125; Karam, Dec 30: "Should stay within the same shabad"). It is all the text there is, and goes on into its own beginning, as a Bani's rounds do: who has said its
     last pankti says its title and first ones again. So nothing outside it is lit, offered or gone to, what is said of something else (a mangal, Fateh) is waited through, and every pankti of it is near */
  alone() { return this.d.alone && this.d.alone() || null; }
  begins(i) { const a = this.top, w = this.S[i]; return !!a && w.first && w.key === a.key && w.li === a.li; }      // its first word, said again
  /* from word i to word j is over its end and on from its beginning */
  over(i, j) { for (let z = i + 1; z <= j; z++) if (this.begins(z)) return true; return false; }
  span() { const n = this.alone() && this.size; return n ? { ahead: n, refill: Math.ceil(n * 0.6), behind: n } : super.span(); }
  async sees() {
    if (this.alone() && this.S.length) return;      // all of it is looked at already
    const v = this.phase === "follow" && this.d.view && this.d.view(); if (v && this.covers(v.to.key, v.to.li)) return;      // the page reaches back over the beginning of what is looked at: the same text a second time would halve what every word in it is worth (t131)
    return super.sees();
  }
  async stretch(key, li, back, ahead, enough) {
    const a = this.alone(); if (!a) return super.stretch(key, li, back, ahead, enough); if (this.sized !== a.parts) { let n = 0, top = null; for (const p of a.parts) { const it = await this.d.getItem(p.key); if (it) it.lines.forEach((l, i) => { const z = lineWords(l, p.key, i).length; if (z && !n) top = { key: p.key, li: i }; n += z; }); } this.size = n; this.top = top; this.sized = a.parts; }
    return super.stretch(key, li, back, Math.max(1, this.size));      // once around
  }
  /* while already following, identical copies of a pankti share the belief mass: pool them and choose the closest (or the one on screen) */
  tied(s, at, m, here) {
    const S = this.S, al = s.al, line = this.line(at); if (!line) return null;
    const v = this.d.view && this.d.view(), near = v && !this.close(here, v) ? { key: v.from.key, li: v.from.key === v.to.key ? Math.round((v.from.li + v.to.li) / 2) : v.from.li } : here;
    const hits = this.holding(line, near.key); if (hits.length < 2) return null;
    const atMap = new Map();
    for (const i of hits) {
      const g = S[i].seg; let x = 0;
      for (let z = Math.max(g.off, i - 3); z <= Math.min(g.end - 1, i + 1); z++) x += al[z];
      const k = S[i].key + ":" + S[i].li, l = atMap.get(k); if (!l || x > l.m) atMap.set(k, { w: S[i], m: x });
    }
    const vals = [...atMap.values()], top = Math.max(0, ...vals.map(x => x.m)), L = vals.filter(x => x.m > SL.ALIKE * top); if (L.length < 2) return null;
    let sum = 0, till = -1;
    for (const x of L.slice().sort((a, b) => a.w.i - b.w.i)) {
      const g = x.w.seg, lo = Math.max(till + 1, g.off, x.w.i - 3), hi = Math.min(g.end - 1, x.w.i + 1);
      for (let z = lo; z <= hi; z++) sum += al[z];
      if (hi > till) till = hi;
    }
    const dist = w => near === here && w.seg === here.seg ? this.lines(here.i, w.i) * (w.i < here.i ? SL.PAST : 1) : this.off(w, near);
    L.sort((a, b) => dist(a.w) - dist(b.w) || b.w.i - a.w.i);
    return { w: L[0].w, m: Math.min(1, Math.max(m, sum)), alt: L.slice(1).map(x => x.w), of: L.length };
  }
  keep(t, grew) {
    const s = this.now(); if (!s) return; const here = this.place, al = s.al, N = al.length, led = this.head && this.head.seg === here.seg ? this.head.u : -1e9, alone = this.alone();
    let best = -1, m = 0, run = 0; for (let i = 0; i < N; i++) { run += al[i]; if (i >= 5) run -= al[i - 5]; if (run > m) { m = run; best = i; } }
    this.outside = s.out; let w = null, how = "", tied = null; const sings = this.sings(), own = (sings || alone) && this.shabad(here.i), jaap = own ? this.aside(own) : "", song = sings && this.singing(own);
    if (best >= 0) {
      let at = best, v = -1; for (let i = Math.max(0, best - 4); i <= best; i++) if (al[i] > v) { v = al[i]; at = i; } w = this.S[at];
      if (!song) { tied = this.tied(s, at, m, here); if (tied) { w = tied.w; at = w.i; m = tied.m; } }
      const told = this.fit(s.f, s.part)[this.id[at]] > 1, h = this.there, d = h && h.w.seg === w.seg ? w.i - h.w.i : 99;
      /* the words heard there one after another, away from the light: n; and since the last quiet: k */
      const add = told ? 1 : 0, more = grew && told ? Math.min(this.came1, Math.max(0, d)) : 0;
      const tell = more || !(d >= -2 && d <= 6 + 2 * this.came1) ? this.tells(s, w, here) * Math.min(1, more || add) : 0;
      if (d >= -2 && d <= 6 + 2 * this.came1) { h.w = w; h.n += more; h.k += more; h.tell += tell; } else this.there = { w, from: w, n: add, k: add, tell };
      if (grew) { this.turns(w, m, told, t); this.beyond = sings && w.i >= own.b && told ? this.beyond + 1 : 0; }
      const r = this.there, dl = w.i - here.i, u = this.U[w.i + 1], k = this.known || (this.known = { w: here, t: this.obs.t }), reach = this.said(k.w) + SL.ROOM * this.pace * Math.min(SL.LONG, t - k.t) + SL.SLACK;
      if (song) { const x = song.w, d = x.i - here.i, same = x.li === here.li && x.key === here.key; if (this.beyond >= SL.KNOWN && m > SL.SURE) how = dl <= 6 ? "on" : "theirs"; else if (grew || s.w !== this.sangW) { w = x; if (same && d <= 0 && d >= -2) { if (song.in > KL.GO) this.mark(here, t); } else if (same ? song.in > SO.WORD : song.m > SO.SURE) how = same && d > 0 ? "on" : "theirs"; } if (song.in > SO.WORD && (this.sangW !== s.w || grew)) this.starts(x, own); this.sangW = s.w; }      // sung: which part of this Shabad it is
      else if (w.seg !== here.seg) { if (told && m > KL.LEAVE && r.n >= SL.PAGE && this.turned(w)) how = "theirs"; }                    // another text is only ever theirs to open
      else if (dl <= 0 && dl >= -2 && w.li === here.li && w.key === here.key) { if (m > KL.GO) this.mark(here, t); }             // the place waits for it
      else if (alone && dl > 0 && this.over(here.i, w.i)) { if (told && m > SL.SURE && r.n + this.before(w, s) >= SL.WORDS) how = "theirs"; }      // its end, and on from its title: the page goes back up, and one word is not enough for that
      else if (dl > 0 && (dl <= 6 || u <= led + 3)) { if (told && m > KL.GO) how = "on"; }
      else if (told) {
        /* what their pace and the time explain is near; the rest is far, and back is always the rest */
        const rest = dl > 0 ? Math.max(0, u - reach) : this.said(here) - u, cost = Math.min(SL.OWN, Math.max(dl > 0 ? SL.WORDS : SL.BACK - Math.min(SL.TELL, r.tell), this.lines(here.i, w.i) / SL.PER, rest / SL.PAY));
        const fromAlt = !tied && this.alt && this.alt.some(x => x.seg === w.seg && w.i > x.i && w.i - x.i <= 12);
        if (alone && rest || fromAlt) { if (m > SL.SURE && r.n + this.before(w, s) >= SL.WORDS) how = "theirs"; }
        else if (m > (rest ? KL.LEAVE : SL.SURE)) how = r.n >= cost && (cost < SL.OWN || this.lines(r.from.i, w.i) >= SL.OWN_LINES) ? rest && !(dl > 0 && this.lines(here.i, w.i) <= SL.NEAR) ? "theirs" : "caught up" : rest && r.n >= SL.PAGE && this.turned(w) ? "theirs" : rest && r.n >= SL.ASK ? "ask" : "";
      }
    }
    if (jaap) { how = ""; this.odds = 0; if (this.away) this.leaveAway(); }      // sung, and no pankti's words: the light waits where it is, and they are looked for nowhere
    if (how && how !== "ask") { if (this.there.k >= SL.KNOWN) this.known = { w, t }; Object.assign(this.there, { n: 0, tell: 0, from: w }); }
    if (how === "on") { this.show(w, t, false); if (tied) { this.alt = tied.alt; this.altGood = 0; } else if (this.alt && grew && ++this.altGood >= 2) { this.alt = null; this.altGood = 0; } }
    else if (how === "caught up") { this.log("caught", { from: this.name(here), to: this.name(w), sure: +m.toFixed(2), n: this.there.n, of: tied ? tied.of : undefined }); this.alt = tied ? tied.alt : null; this.altGood = 0; this.runs = true; this.rush = 0; this.light.u = Math.max(this.light.u, this.U[here.i] + 0.01); this.lull(w, t); this.place = w; this.obs = { t, u: this.said(w) }; this.gone = 0; }      // the light runs there, quicker than they read, and the page with it
    else if (how === "theirs") { this.log("turn", { from: this.name(here), to: this.name(w), sure: +m.toFixed(2), n: this.there.n, of: tied ? tied.of : undefined }); this.alt = tied ? tied.alt : null; this.altGood = 0; this.show(w, t, true); }
    if (grew && best >= 0 && !jaap) this.comes(w, this.fit(s.f, s.part)[this.id[w.i]] > 1, m, here);
    if (how && how !== "ask") { this.leaveAway(); this.odds = 0; this.offerAlt = null; }
    else if (how === "ask") { this.offerAlt = tied ? tied.alt : null; this.offered({ key: w.key, li: w.li, tok: w.tok, at: w.key + ":" + w.li, sure: +m.toFixed(2), t, here: true }); this.odds = 0; }
    else if (grew && s.out > 0.5 && !jaap) this.odds++;
    this.waiting = s.out > 0.5; this.sure = m; this.on = this.onward(al, t);
    if (tied && w.seg === this.place.seg && w.i >= this.place.i - 3 && this.U[w.i] < this.obs.u + this.pace * Math.min(12, t - this.obs.t) + 6) this.on = Math.max(this.on, m);
    if (grew) this.log("word", { w: s.w, at: this.name(w), sure: +m.toFixed(2), wait: +s.out.toFixed(2), n: this.odds || undefined, there: this.there ? this.there.n : undefined, of: tied ? tied.of : undefined }); this.sang1(w);
    if (this.odds >= KL.ASK_AT && !this.away && !alone) this.look2(t);
    this.tidy(t);
  }
  /* Jaap or Fateh in the middle of a Shabad (jaap.js), unless the Shabad has those words itself */
  aside(own) {
    const of = own.a + "-" + own.b; if (this.ownS !== this.S || this.ownOf !== of) { this.ownS = this.S; this.ownOf = of; const L = new Map(); for (let i = own.a; i < own.b; i++) { const x = this.S[i], k = x.key + ":" + x.li; if (!L.has(k)) L.set(k, []); L.get(k).push(x.s); } this.jaap.own([...L.values()]); }
    if (this.jaap.is !== this.asideWas) { this.asideWas = this.jaap.is; this.log("aside", { is: this.asideWas || "-" }); if (this.asideWas === "fateh") { const o = this.sung / (1 - this.sung) * SL.FATEH; this.sung = Math.max(SL.SURE_S[0], o / (1 + o)); } }
    const x = this.jaap.text, s = x ? x.t + (x.end ? "." : "") : ""; if (s && s !== this.saysWas) this.log("jaap", { t: x.t, end: x.end }); if (s || !this.jaap.is) this.saysWas = s; return this.jaap.is;
  }
  /* people go back: to the start of the pankti they are in, or of the one or two above, now and then to a word within them */
  reread(A, E, n) {
    const p = this.place; if (!p || !SL.REREAD) return; const S = this.S, W = []; let z = 0, up = 0; for (let i = p.i; i >= p.seg.off && up < 3; i--) { const x = S[i]; if (!x.opt) { const w = (x.first ? 6 : 1) * (up < 2 ? 1 : 0.4); W.push(i, w); z += w; } if (x.first) up++; }
    for (let j = 0; j < W.length; j += 2) n[W[j]] += A * SL.REREAD * W[j + 1] / z * E[this.id[W[j]]];
  }
  /* a word heard at w tells it apart from going on when nothing in this pankti, or the two after it, sounds like it; one the service took back a moment
     ago and sent again tells nothing */
  tells(s, w, here) {
    if (this.took.some(x => x.f === s.f)) return 0; const E = this.fit(s.f, s.part); if (!(E[this.id[w.i]] > 1)) return 0;
    let n = 0; for (let i = here.i - 1; i < here.seg.end; i++) { if (i > here.i && this.S[i].first && ++n > 2) break; if (i >= here.seg.off && i !== w.i && E[this.id[i]] > 1) return 0; } return 1;
  }
  /* how likely they are reading on from here */
  onward(al, t) { const p = this.place, reach = this.obs.u + this.pace * Math.min(12, t - this.obs.t) + 6; let x = 0; for (let i = Math.max(p.seg.off, p.i - 3); i < p.seg.end && this.U[i] < reach; i++) x += al[i]; return x; }
  /* a place found on the side is the one in what is being read, when the same pankti is there too */
  around() { return this.place && { key: this.place.key, li: this.place.li }; }
  /* they moved the page: the light's pankti is off the screen, and this one is on it */
  turned(w) { const v = this.d.view && this.d.view(), V = this.seen(); return !!v && !!V && V.w[w.i] > 0 && !(V.w[this.place.i] > 0); }
  /* the reader put the place on a word (a tap, from t110): as if that was the last word they said. They may say it again, or the next one. What was heard
     before has no say in it, and the light stays on the word until they are heard */
  async put(key, li, tok) {
    if (this.phase === "off") return false; const gen = this.gen, is = x => x.key === key && x.li === li && x.tok === tok, at = () => this.S.find(is) || this.S.find(x => x.key === key && x.li === li); let w = at();
    if (!w) {
      const s = await this.stretch(key, li, FL.BEHIND, 260, 25); if (gen !== this.gen || !s.words.some(x => x.key === key && x.li === li)) return false;
      this.segs = [{ ...s, prior: 1, page: true, hit: li, hitKey: key, score: 1, age: 0 }]; this.trail = []; this.open = []; this.start0 = null; this.place = null; this.join(); w = at();
    }
    const t = this.d.now(); this.trail = []; this.open = []; this.tail = null; this.start0 = null; this.leaveAway(); this.place = w; if (this.segs.length > 1) { this.segs = [w.seg]; this.join(); w = this.place; }
    const al = new Float64Array(this.S.length); al[w.i] = 0.5; al[w.i > w.seg.off ? w.i - 1 : w.i] += 0.5; const s0 = () => ({ al: al.slice(), wait: new Float64Array(al.length), out: 0, c: 1 }); this.start0 = s0(); this.trail = [{ ...s0(), w: "", f: "", part: false }];
    this.kept = true; this.sawAt = null; this.there = null; this.alt = null; this.altGood = 0; this.known = { w, t }; this.took = []; this.odds = 0; this.outside = 0; this.sure = 1; this.on = 1; this.waiting = false; this.lastT = t; this.quiet = false;
    this.show(w, t, true); this.gone = 0; this.still = this.told = true; this.head.u -= 0.01; this.lamp = null; this.setPhase("follow"); this.log("put", { at: this.name(w) }); return true;
  }
  /* the light they see (from t110). `head` is where they'd be reading on without a stop, and following is judged by it; the light goes with it but is
     never sure of more than was heard: a touch behind the voice, and slower as a silence grows. The faster they read the less of that, for a fast
     reader's words go missing oftener and a pankti is over in a second */
  run(t) {
    const h0 = this.head, o = this.obs, last = h0 && h0.t; if (this.still && h0) { h0.t = t; return; } const g0 = this.gone; super.run(t); if (this.asideWas) this.gone = g0; if (!h0 || !o || !this.kept) { this.lamp = null; if (h0 && this.place && this.alone()) h0.u = Math.min(h0.u, this.ends2(this.place.i)); return; }
    const end = this.ends1(this.place.i), wall = this.sings() ? end : this.alone() ? this.asideWas ? Math.max(end, this.lamp && this.lamp.of === h0 ? this.lamp.u : 0) : this.ends2(this.place.i) : Infinity; h0.u = Math.min(h0.u, wall);      // sung (from t123): which pankti comes next is not known, and the light waits at the end of this one. Fateh or Jaap said, with one Shabad on the page (from t132): it stays where it is, and that time isn't made up afterwards, for nothing of the text was read in it (from t135)
    let h = this.lamp; if (!h || h.of !== this.head) h = this.lamp = { of: this.head, seg: this.head.seg, u: this.head.u, goes: 0, w: null };
    const dt = Math.max(0, Math.min(1, t - last)), v = this.pace, q = this.going(t), p = q, c = this.calm(); if (!this.gone || this.gone < h.gone) h.goes = 0; h.gone = this.gone; if (!this.asideWas) h.goes += dt * q ** (1 + (SL.EASE - 1) * c);
    const B = this.breaths.slice().sort((x, y) => x - y), long = B[Math.min(B.length - 1, Math.floor(B.length * SL.END))];
    const to = goes => { let aim = o.u + Math.max(0, v * (this.late() + goes) - SL.HOLD * c); for (const u of this.lineEnds(o.u + 0.01, aim)) if (u < aim) { aim = Math.max(u - 0.01, aim - v * long); if (aim < u) break; } return Math.min(aim, wall); }, aim = to(h.goes);
    const e = aim - h.u; if (this.runs && !this.rush) this.rush = Math.max(0, e) / SL.RUN; h.u = e > 0 ? Math.min(aim, h.u + dt * Math.max(this.runs ? this.rush : 0, v * (1 + Math.min(SL.CATCH[0], e * SL.CATCH[1])))) : h.u + v * dt * p * Math.max(0, 1 + e * 0.8); if (h.u > wall) h.u = wall;
    /* the word they are at (from t122): what was heard, and only what the service is late by; it waits there for the next word, and passes quickly over the ones it missed. Never before the light, never back */
    const w = Math.min(h.u, to(Math.min(h.goes, SL.DUE / v))); if (h.w == null) h.w = w; else if (w > h.w) h.w = Math.min(w, h.w + v * dt * (1 + w - h.w));
  }
  calm() { return Math.max(0, Math.min(1, (SL.CALM[1] - this.pace) / (SL.CALM[1] - SL.CALM[0]))); }      // 1: read calmly, 0: fast
  get light() { return this.lamp || this.head; }
  at(t) {
    const p = super.at(t), h = this.lamp; if (p) p.fast = 1 - this.calm(); if (!p || !this.kept || !h || h.w == null) return p; const S = this.S, g = this.place.seg; let i = this.place.i; while (i + 1 < g.end && this.U[i + 1] <= h.w + 1e-6) i++; while (i > g.off && this.U[i] > h.w + 1e-6) i--; while (i > g.off && S[i].opt) i--;
    p.word = S[i]; return p;
  }
  /* …but where words came again some way on: it runs there within some RUN s, and what is dimmed goes with it */
  from() { let i = this.place.i; const u = this.light.u, g = this.place.seg; if (!this.runs || this.U[i] - u < 0.5) { this.runs = false; return i; } while (i > g.off && this.U[i] > u) i--; return i; }
  tick(t = this.d.now()) { if (this.kept && this.offer && this.offer.here && t - this.offer.t > KL.OFFER_S) this.offered(null); super.tick(t); }
  async take() {
    const o = this.offer; if (!o || !o.here) return super.take(); const h = this.there, w = h && h.w.key === o.key && Math.abs(h.w.li - o.li) < 3 ? h.w : this.S.find(x => x.key === o.key && x.li === o.li && x.tok === o.tok); this.offered(null); if (!w) return null;
    const t = this.d.now(); this.alt = this.offerAlt || null; this.offerAlt = null; this.altGood = 0; this.show(w, t, true); this.known = { w, t }; this.odds = 0; this.on = 1; this.log("offer.taken", { at: this.name(w) }); return { key: w.key, li: w.li };
  }
}
