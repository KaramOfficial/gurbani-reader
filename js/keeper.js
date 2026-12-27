/* Follow me's follower that keeps its place (§13.3, from t100). Pure, like
   follower.js, which it is built on: the same file runs in the app and in the
   replay (tools/followme/).

   Finding and keeping are two jobs. follower.js finds: every place is open and
   the newest words decide. Once the reader has been followed for a while the
   place is theirs, and this file keeps it:

   - Two likelihoods for every word of the text: the reader has just said it, or
     the reader waits there and what is heard is somebody else, or nothing that
     can be told. So words that don't fit leave the place where it is.
   - The place goes on by itself at the reader's pace. A result that comes late
     is not a pause, and a pause changes nothing but to wait.
   - Going on needs little. Going back, skipping or beginning elsewhere on the
     page needs words that fit only there, more than one of them.
   - After a pause the word they stopped at is the likeliest place, then what
     follows it, then the words before, back to the Paudi before (rest() in
     follower.js). By words: a line's beginning counts for nothing more.
   - It never leaves the text being read. When what is heard is clearly somewhere
     else in Gurbani, that place is offered (onOffer) and the reader decides. */

import { Follower, FL, sound, alike, fits, weight } from "./follower.js?v=t103";

export const KL = {
  SETTLE: 4,            // words followed before the place is the reader's
  STAY: [0.07, 0.24],   // a word that is not in the text, the reader still reading: for a reader heard well, and one of whom half the words come wrong
  BACK: 0.02, ON: 0.010, FAR: 0.0012, SEEN: 0.006,       // while reading: back in the pankti or to the one before; to one of the next; anywhere in the text; on the screen
  LED: [0.14, 0.05],    // …where the light has gone on to at their pace while nothing could be told; once waiting
  WAIT: 0.03,           // …or they have stopped
  WAITS: 0.90,          // still waiting at the next word heard
  GO: [0.42, 0.10, 0.05], NEAR: 0.35, OPEN: 0.12, UNHEARD: [0.4, 0.18], ANY: 0.02,   // after waiting: the next words; a word near where they stopped (rest() in follower.js), or, the page moved away from there, on the screen; where they'd be by now had they read on unheard (…when nobody else was heard); anywhere in the text
  LATE: 0.45,           // share of the steps that go by the time gone, when more was due than was heard
  GOES: 0.4, GOES_SOON: 0.5, GOES_ON: 0.7, GOES_FAR: 0.85, GOES_LED: 0.62,                             // sure enough to go on; …after a quiet; …after words that were somebody else's; …over more than a few words; …to where the light is already
  TURN_NEAR: 0.9,       // after a pause, somewhere near where they stopped: one sure word, or two less so
  TURN_ON: 1.3, TURN: 1.65, TURN_FAR: 2.7, TURN_SEEN: 0.9,             // how sure, summed over the words heard there one after another, to skip ahead; to turn back or begin elsewhere on the screen; to go to a pankti that is not on it; to begin on a page the reader's hand has moved to
  COAST: [1.5, 4.5],    // s the place goes on with nothing that fits, by how far apart this reader's words come
  UNTOLD: [2.5, 9],     // …and how much longer when words come that can't be told: the reader, badly heard. By how many of theirs come wrong
  LULL: [1.3, 1.4],     // a quiet this long, and this many times as long as this reader's words are apart, may be a pause
  AFTER: [0.8, 3],      // …and after one, words that can't be told are more likely somebody else's: only this much longer
  STOPS: 0.6, FIRM: 2,  // …and this likely waiting is enough to hold; until so many words are surely the reader's again
  WALL: 2.5,            // with nothing heard there it stops at the end of the next pankti, or, for a fast reader, the first pankti's end this many s on
  HOLD: 0.6,            // this likely waiting, or this long after the coast: waiting
  HOLD_AFTER: 1.2,
  REST: [5, 11],        // s with nothing at all heard before a light that ran on goes back to where they stopped, for a reader heard well and badly
  LISTEN: 6,            // s of waiting before the pill says Listening again
  ASK_AT: 4,            // words that don't fit before the rest of Gurbani is searched
  OFFER: 0.93, OFFER_WORDS: 7, OFFER_FOR: 3, OFFER_S: 14,        // sure enough to offer a place, after so many words, holding for so many; how long an offer stands with nothing more heard there
};

export class Keeper extends Follower {
  clear() { super.clear(); this.kept = false; this.lull = false; this.good = 0; this.miss = 0.1; this.waiting = false; this.waitAt = 0; this.turn = null; this.gaps = []; this.gap = 0.8; this.odds = 0; this.away = null; this.offered(null); }
  stopped() { return this.kept && this.place ? this.place : super.stopped(); }
  offered(o) { const was = this.offer; this.offer = o; if ((was && was.at) !== (o && o.at)) { if (o) this.log("offer", { at: o.at, sure: o.sure }); else if (was) this.log("offer.gone", { at: was.at }); this.d.onOffer && this.d.onOffer(o); } }
  stop() { super.stop(); }

  /* the waiting likelihoods move with the text, as the reading ones do */
  join() {
    const old = this.at0 || [], S = [this.start0, ...(this.trail || []), ...(this.open || [])].filter(s => s && s.wait);
    const kept = S.map(s => [s, this.segs.filter(g => old.includes(g)).map(g => [g, s.wait.slice(g.off + (g.cut || 0), g.off + g.lenWas)])]);
    super.join();
    for (const [s, parts] of kept) { s.wait = new Float64Array(this.S.length); for (const [g, a] of parts) s.wait.set(a.subarray(0, g.end - g.off), g.off); }
  }

  /* ---------- from finding to keeping ---------- */
  settle(s) {
    this.kept = true; this.sawAt = null; const g = this.place.seg; this.segs = this.segs.filter(x => x === g); this.join();
    const own = x => { if (!x) return; let m = 0; for (const a of x.al) m += a; if (!(m > 1e-9)) { x.al[this.place.i] = 1; m = 1; } for (let i = 0; i < x.al.length; i++) x.al[i] /= m; x.out = 0; x.wait = x.wait || new Float64Array(x.al.length); };
    [this.start0, ...this.trail, ...this.open].forEach(own); this.outside = 0; this.waiting = false; this.turn = null; if (this.trail.length > 3) this.miss = Math.min(0.5, this.trail.filter(x => x.c < 0.6).length / this.trail.length); this.log("kept", { at: this.name(this.place), miss: +this.miss.toFixed(2) });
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

  /* ---------- one heard word, once the place is the reader's ---------- */
  step(prev, word, o = {}) {
    if (!this.kept) return super.step(prev, word, o);
    const { part = false, two = null, late = 0, quiet = 0, unheard = 0 } = o, S = this.S, N = S.length, al = prev.al, wt = prev.wait, id = this.id, f = sound(word), E = this.fit(f, part), n = new Float64Array(N), h = new Float64Array(N);
    const stop = Math.min(0.9, KL.WAIT + (quiet > 0 ? 0.85 * (1 - Math.exp(-quiet / 2.5)) : 0)), read = 1 - stop + KL.WAIT;
    const due = Math.min(30, Math.round(late)), own = 1 - (due > 0 ? KL.LATE : 0);
    const stay = o.stay || KL.STAY[0], pull = []; for (let d = 1, z = 0; d <= due + 3; d++) { pull[d] = Math.exp(-Math.abs(d - 1 - due) / (1.2 + due * 0.35)); z += pull[d]; if (d === due + 3) for (let q = 1; q <= d; q++) pull[q] *= KL.LATE / z; }
    let A = 0, B = 0; const V = this.seen();
    for (let i = 0; i < N; i++) {
      const g = S[i].seg, end = g.end, b = wt[i], a0 = al[i];
      if (a0 > 1e-7) {
        const a = a0 * read; A += a; n[i] += a * stay; h[i] += a0 * stop;
        let d = 0; const reach = Math.max(FL.STEP.length - 1, due + 3);
        for (let j = i + 1; j < end && d < reach; j++) {
          const w = S[j]; if (w.opt) { if (d === 0) n[j] += a * 0.3 * E[id[j]]; continue; }
          d++; const p = (FL.STEP[d] || 0) * own + (due > 0 && d <= due + 3 ? pull[d] : 0); if (p) n[j] += a * p * E[id[j]];
          if (d === 1 && a > 1e-3 && j + 1 < end && !S[j + 1].opt) { const m = fits(alike(f, S[j].s + S[j + 1].s)); if (m > 3) n[j + 1] += a * FL.MERGE * m; }
          if (w.hdr && d === 1 && w.first) { let z = j; while (z < end && S[z].li === w.li && S[z].key === w.key) z++; if (z < end) n[z] += a * 0.12 * E[id[z]]; }
        }
        if (S[i].opt) { let z = i; while (z > g.off && S[z - 1].opt && S[z - 1].tok === S[i].tok && S[z - 1].li === S[i].li) z--; n[z] += a * 0.25 * E[id[z]]; }
        if (a > 1e-4) {
          const ls = this.first[i], pl = ls > g.off ? this.first[ls - 1] : ls; let nx = i + 1, left = 0; while (nx < end && !S[nx].first && left < 3) { if (!S[nx].opt) left++; nx++; }
          const over = left < 3 && i - ls >= 2; if (over && left && nx < end) n[nx] += a * FL.NEXT * E[id[nx]];
          n[ls] += a * KL.BACK * (over ? 0.3 : 0.5) * E[id[ls]]; if (pl !== ls) n[pl] += a * KL.BACK * 0.2 * E[id[pl]];
          for (let j = pl; j <= i; j++) n[j] += a * KL.BACK * 0.3 / (i - pl + 1) * E[id[j]];
          let z = i + 1, m = 0; for (; z < end && m < 6; z++) if (S[z].first) { m++; n[z] += a * KL.ON / 6 * E[id[z]]; }
        }
      }
      if (b > 1e-7) {
        B += b; h[i] += b * KL.WAITS; const q = b * (1 - KL.WAITS); if (b < 1e-4) continue;
        let d = 0; for (let j = i + 1; j < end && d < 3; j++) { if (S[j].opt) continue; n[j] += q * KL.GO[d++] * E[id[j]]; }
        if (unheard > 3) { const m = Math.min(45, Math.round(unheard)); for (let j = i + 1, d = 0; j < end && d < m; j++) if (!S[j].opt) { d++; n[j] += q * (o.soon ? KL.UNHEARD[0] : KL.UNHEARD[1]) / m * E[id[j]]; } }
      }
    }
    if (two && two.al) for (let i = 0; i < N; i++) { const a = two.al[i]; if (a < 1e-3) continue; let j = i + 1; while (j < S[i].seg.end && S[j].opt) j++; if (j >= S[i].seg.end) continue; const m = fits(alike(two.f + f, S[j].s)); if (m > 3) n[j] += a * FL.SPLIT * m / two.c; }
    const q = B * (1 - KL.WAITS), each = (A * KL.FAR + q * KL.ANY) / Math.max(1, N), R = q > 1e-6 ? this.rest() : null, eye = V ? (A * KL.SEEN + (R ? 0 : q * KL.OPEN)) / V.sum : 0, by = R ? q * KL.NEAR / R.sum : 0; let c = 0;
    for (let i = 0; i < N; i++) { n[i] += each * E[id[i]]; if (eye && V.w[i]) n[i] += eye * V.w[i] * E[id[i]]; if (by && R.w[i]) n[i] += by * R.w[i] * E[id[i]]; c += n[i] + h[i]; }
    /* where the light has gone on to at the reader's pace with nothing told: as likely a place as any for them to be */
    if (o.led) { const { u, w: wide, p } = o.led, g = this.place.seg; let z = 0; const G = []; for (let i = this.place.i; i < g.end && this.U[i] < u + 3 * wide; i++) { const x = (this.U[i] - u) / wide; if (x > -3 && !S[i].opt) { G.push([i, Math.exp(-x * x / 2)]); z += G[G.length - 1][1]; } } for (const [i, x] of G) { const y = (A + B) * p * x / z * E[id[i]]; n[i] += y; c += y; } }
    if (!(c > 0)) c = 1e-300; let W = 0; for (let i = 0; i < N; i++) { n[i] /= c; h[i] /= c; W += h[i]; }
    return { w: word, f, al: n, wait: h, out: W, c, part, e: E };
  }

  hear(done, open, t = this.d.now()) {
    if (this.phase === "off") return;
    const keep = x => sound(x), D = done.filter(keep), all = D.concat(open.filter(keep)), nd = D.length, more = all.length > this.open.length ? t - this.lastT : 0;
    /* how far apart this reader's words come: a gap no longer than they are used to is only a late result */
    if (more > 0.05 && more < 6) { this.gaps = this.gaps.concat(more).slice(-15); const q = this.gaps.slice().sort((x, y) => x - y); this.gap = Math.max(0.5, q[Math.floor(q.length * 0.85)]); }
    if (!this.kept) { super.hear(done, open, t); return; }
    if (all.length) this.measure(t, all.length);
    let k = 0; while (k < all.length && k < this.open.length && this.open[k].w === all[k] && this.open[k].part === (k === all.length - 1 && k >= nd)) k++;
    const grew = all.length > this.open.length, changed = k < all.length || k < this.open.length, gap = t - this.lastT, had = this.open.length;
    if (grew && gap > Math.max(KL.LULL[0], this.gap * KL.LULL[1])) { this.lull = true; this.firm = 0; }
    this.open.length = k;
    for (let i = k; i < all.length; i++) {
      const pv = this.open[i - 1] || this.trail[this.trail.length - 1] || this.start0, pv2 = this.open[i - 2] || (i - 2 < 0 ? this.trail[this.trail.length - 2 + i] : null) || null, st = { part: i === all.length - 1 && i >= nd, stay: KL.STAY[0] + (KL.STAY[1] - KL.STAY[0]) * this.badly(), soon: this.odds < 2 };
      if (i === had && grew) { const said = gap * this.pace / 1.5 - (all.length - had); st.late = this.waiting ? 0 : Math.max(0, Math.min(this.coast() * this.pace / 1.5, said)) + this.hole / 1.5; st.quiet = Math.max(0, gap - this.coast()); }
      if (i === had && grew && this.head && t - this.obs.t > 1.8 && this.head.seg === this.place.seg) { this.run(t); st.led = { u: this.head.u - this.pace * this.late(), w: this.pace * (1 + 0.12 * Math.min(12, t - this.obs.t)), p: this.waiting ? KL.LED[1] : KL.LED[0] }; }
      if (this.waiting) st.unheard = Math.min(14, t - this.obs.t) * this.pace / 1.5;
      const s = this.step(pv, all[i], { ...st, two: pv2 && pv.f && !(st.late > 2) ? { al: pv2.al, f: pv.f, c: pv.c } : null }); s.opt = st; this.open.push(s);
    }
    if (grew) this.hole = 0;
    /* how much of this reader comes wrong, settled words only, and none while somebody else is heard */
    if (!this.waiting) for (const s of this.open.slice(0, nd)) this.miss = this.miss * 0.92 + (s.c < 0.6 ? 0.08 : 0);
    if (nd) { this.trail.push(...this.open.splice(0, nd)); while (this.trail.length > FL.MEMORY) this.start0 = this.trail.shift(); }
    if (all.length && (changed || grew)) { this.lastT = t; this.quiet = false; this.keep(t, grew); if (this.away) this.awayHears(D, open, t); }
    else if (this.away && (D.length || changed)) this.awayHears(D, open, t);
  }
  /* 0 … 1: how badly this reader is heard */
  badly() { return !this.kept ? 1 : Math.max(0, Math.min(1, (this.miss - 0.12) / 0.33)); }
  coast() { return Math.max(KL.COAST[0], Math.min(KL.COAST[1], this.gap * 1.6, 6 / this.pace)); }        // and no more than about four words

  /* ---------- where the reader is, or waits ---------- */
  keep(t, grew) {
    const s = this.now(); if (!s) return; const here = this.place, o = this.obs, al = s.al, N = al.length, g = here.seg;
    const from = o.u - 1.5, to = o.u + this.pace * Math.min(this.waiting ? 14 : 8, Math.max(0, t - o.t)) + 3, led = this.head && this.head.seg === g ? this.head.u : -1e9, by = i => i >= g.off && i < g.end && Math.abs(this.U[i] - led) < this.pace * 3.5;
    const due = i => { if (i < g.off || i >= g.end) return 0.3; const u = this.U[i + 1]; return u < from ? Math.max(FL.READ, 0.5 * Math.exp((u - from) / 3)) : u > to && !by(i) ? Math.max(0.15, Math.exp((to - u) / 4)) : 1; };
    let best = -1, m = 0, run = 0, v = 0; for (let i = 0; i < N; i++) { run += al[i]; if (i >= 5) run -= al[i - 5]; if (run > 0.01) { const q = run * due(i); if (q > v) { v = q; m = run; best = i; } } }
    this.outside = s.out; let w = null, go = false, far = false;
    if (best >= 0) {
      let at = best; v = -1; for (let i = Math.max(0, best - 4); i <= best; i++) if (al[i] > v) { v = al[i]; at = i; } w = this.S[at];
      const same = w.seg === here.seg, dl = same ? w.i - here.i : null, next = same && dl >= 0 && (dl <= 6 || this.U[at + 1] <= to || by(at));
      const V = this.seen(), eye = V && V.w[at] > 0, off = !eye && !(same && Math.abs(w.li - here.li) <= 6 && w.key === here.key);
      /* words that fit in one place, one after another, add up; words between them that fit nowhere take some of it away */
      const T = this.turn, on = T && T.seg === w.seg && w.i - T.i >= -1 && w.i - T.i <= 8;
      if (m > 0.5) { if (!on) this.turn = { seg: w.seg, i: w.i, m }; else if (grew && w.i > T.i) { T.m += m; T.i = w.i; } else T.m = Math.max(T.m, m); } else if (T && grew && m < 0.3 && (T.m -= 0.25) < 0.5) this.turn = null;
      const sum = this.turn && m > 0.5 ? this.turn.m : 0;
      if (next) {
        const over = !same || w.li === here.li ? 0 : w.li - here.li;                          // panktis passed without a word of them
        go = m > (over && by(at) ? KL.GOES_LED : over > 1 || over === 1 && s.part && weight(s.f) < 1.6 ? KL.GOES_FAR : this.waiting ? dl > 5 ? KL.GOES_FAR : this.odds >= 2 ? KL.GOES_ON : KL.GOES_SOON : KL.GOES) && !(this.waiting && s.part && weight(s.f) < 1.6) || sum >= KL.TURN_ON;
      } else if (same && dl < 0 && dl >= -2 && w.li === here.li && w.key === here.key) { if (m > 0.5 && !this.waiting) this.mark(here, t); }     // a wobble: the place waits for it
      else { const R = this.waiting ? this.rest() : null; go = far = sum >= (R && R.w[at] > 0 ? KL.TURN_NEAR : eye && !(V.w[here.i] > 0) ? KL.TURN_SEEN : off ? KL.TURN_FAR : dl > 0 ? KL.TURN_ON : KL.TURN) && m > 0.65; }
    }
    if (go) {
      if (far || this.waiting) this.log(far ? "turn" : "on", { from: this.name(here), to: this.name(w), sure: +m.toFixed(2) });
      const rested = this.waiting && this.head && this.head.seg === w.seg && !far; this.show(w, t, far);
      if (rested && this.head.u - this.U[w.i + 1] > this.pace * 0.6) this.head.u = this.said(w) + this.pace * 0.3;      // it had gone on past where they stopped: begin again from the word heard
      this.waiting = false; if (this.lull && grew && m > 0.7 && !s.part && ++this.firm >= KL.FIRM) this.lull = false; this.odds = 0; this.turn = null; if (this.phase !== "follow") this.setPhase("follow"); this.leaveAway();
    } else if (grew) { if (s.out > 0.5) this.odds++; else if (s.out < 0.2) this.odds = 0; if (this.lull && s.out > KL.STOPS) this.wait(t); }
    this.sure = m;
    if (grew) this.log("word", { w: s.w, at: this.name(w), sure: +m.toFixed(2), wait: +s.out.toFixed(2), n: this.odds || undefined });
    if (this.odds >= KL.ASK_AT && !this.away) this.look2(t);
    this.tidy(t);
  }
  wait(t) { if (this.waiting) return; this.waiting = true; this.waitAt = t; this.log("wait", { at: this.name(this.place) }); }

  /* ---------- the place on the reader's time ---------- */
  run(t) {
    const h = this.head, o = this.obs; if (!h || !o) return; const dt = Math.max(0, Math.min(1, t - h.t)); h.t = t; const v = this.pace;
    /* it goes on past the end of the pankti last heard, never past the end of the next with nothing heard there (the one after, for a reader heard badly) */
    const bad = this.badly(), more = this.lull ? KL.AFTER : KL.UNTOLD, c = this.coast() * Math.min(1, 0.5 + this.long.t / 16), heard = Math.min(Math.max(o.t, this.waiting ? 0 : this.lastT), o.t + more[0] + (more[1] - more[0]) * bad), idle = t - heard;
    const on = this.waiting ? 0 : idle <= c ? 1 : Math.exp((c - idle) / 0.4), gone = heard - o.t + (idle <= c ? Math.max(0, idle) : c + 0.4 * (1 - on));
    let aim = o.u + v * (this.late() + gone), wall = Infinity;
    for (const u of this.lineEnds(o.u + 0.01, aim)) if (u < aim) { aim = Math.max(u - 0.01, aim - v * this.breath); if (aim < u) { wall = u - 0.01; break; } }
    const ends = this.lineEnds(o.u + 0.01, o.u + v * 12); const last = bad > 0.5 ? 2 : 1; const far = ends.findIndex((u, k) => k >= last && u >= o.u + v * Math.max(KL.WALL, this.lull ? 0 : heard - o.t + 0.5)); if (far >= 0) wall = Math.min(wall, ends[far] - 0.01);
    const e = aim - h.u, was = h.u;
    if (this.waiting && e > 0) ; else if (e > 0) h.u = Math.min(aim, h.u + v * dt * (1 + Math.min(3, e * 1.2))); else h.u += v * dt * on * Math.max(0, 1 + e * 0.8);
    if (h.u > wall) h.u = Math.max(was, wall);
    if (!this.waiting && idle > c + KL.HOLD_AFTER) this.wait(t);
    /* nothing at all heard for so long: they have stopped. If the light has run on into a later pankti it goes back, once, to the word they will say next */
    if (this.waiting && this.rested !== o && t - this.lastT > KL.REST[0] + (KL.REST[1] - KL.REST[0]) * bad) {
      this.rested = o; let n = this.place.i + 1; const g = this.place.seg; while (n < g.end - 1 && this.S[n].opt) n++;
      if (n < g.end && this.U[n] < h.u) { let i = n; while (i + 1 < g.end && this.U[i + 1] <= h.u) i++; if (this.S[i].li !== this.S[n].li || this.S[i].key !== this.S[n].key) { h.u = this.U[n]; this.log("rest", { at: this.name(this.S[n]) }); } }
    }
  }
  at(t = this.d.now()) {
    if (!this.kept) { const p = super.at(t); if (p) { const g = this.place.seg; let i = this.place.i; while (i + 1 < g.end && !(this.S[i].key === p.key && this.S[i].li === p.li && this.S[i].tok === p.tok)) i++; p.part = this.into(i); } return p; } if (this.phase === "off" || !this.place || !this.head) return null;
    this.run(t); const g = this.place.seg; let i = this.place.i; const u = this.head.u + 1e-6; while (i + 1 < g.end && this.U[i + 1] <= u) i++; while (i > this.place.i && this.S[i].opt) i--;
    const w = this.S[i], moved = this.moved; this.moved = false;
    return { key: w.key, li: w.li, tok: w.tok, part: this.into(i), sure: this.sure, out: this.waiting ? 1 : this.outside, moved, heard: this.place, pace: this.pace, takes: w.u / this.pace, waiting: this.waiting };
  }
  /* how much of word i is said */
  into(i) { const w = this.S[i], g = w.seg; return Math.max(0, Math.min(1, (this.head.u - (i > g.off ? this.U[i] : 0)) / w.u)); }
  tick(t = this.d.now()) {
    if (!this.kept) return super.tick(t);
    if (this.waiting && t - this.waitAt > KL.LISTEN && this.phase === "follow") { this.quiet = true; this.log("quiet", { at: this.name(this.place) }); this.setPhase("search"); }
    if (this.offer && t - this.offer.t > KL.OFFER_S) { this.leaveAway(); this.odds = 0; }
    if (this.away) this.away.f.tick(t); this.sees();
  }
  query() { if (!this.kept) return super.query(); }

  /* ---------- somewhere else: found on the side, and only offered ---------- */
  look2(t) {
    const f = new Follower({ ...this.d, near: () => null, view: null, stopped: null, onPhase: null, log: (e, d) => { if (e === "lock" || e === "search") this.log("away." + e, d); } }); f.clear(); f.phase = "search"; f.start0 = f.fresh(); f.lastT = t;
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
    this.start0 = { al, wait: new Float64Array(al.length), out: 0, c: 1 }; this.obs = null; this.waiting = false; this.odds = 0; const t = this.d.now(); this.pace = f.pace; this.long = f.long; this.brief = f.brief;
    this.open = open.map(x => ({ ...this.start0, w: x, f: sound(x), part: false, al: al.slice(), wait: new Float64Array(al.length), opt: {} })); this.lastT = t; this.show(w, t, true); this.setPhase("follow"); this.log("offer.taken", { at: this.name(w) }); return { key: w.key, li: w.li };
  }
}
