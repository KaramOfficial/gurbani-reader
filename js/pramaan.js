/* A pankti quoted from another Shabad while one is sung (a Pramaan; §13.15, from t141). The Shabad on the page is the place, and stays it: this never moves it, and is asked nothing by it.

   One more follower listens beside the reader's own, to the same words, with all of Gurbani as its text (follower.js, unchanged). Where that one surely is and the reader's own is not, what is
   sung is a Pramaan. It weighs its place by the whole pankti, for the same pankti can stand on several Angs. Pure, like the followers: no page, so it runs in the replay too. */
import { Follower } from "./follower.js?v=t144";

export const PR = {
  SURE: 0.95,           // of all it could be, this pankti
  AWAY: 0.3,            // …while the reader's own follower has it at least this likely that they are nowhere in the Shabad
  OWN: [0.3, 0.6],      // back in the Shabad: that is less likely than this, and their place there surer than that
  TAIL: 5,              // the newest words are looked for by themselves too: older ones can be of the pankti before
  BESIDE: 2,            // the next one sung, this near in the same text, joins the one shown
};
export class Pramaan extends Follower {
  /* d: as the Follower's, and own(key, li): is it on the page; onShow({ key, li, more } | null): the pankti sung; more: another of its Shabad was, just before */
  constructor(d) {
    super({ ...d, view: () => null, stopped: () => null, onPhase: () => {}, log: () => {}, search: async q => {
      const W = q.split(" "), [a, b] = await Promise.all([d.search(q), W.length > PR.TAIL + 1 ? d.search(W.slice(-PR.TAIL).join(" ")) : []]), all = new Map();
      for (const r of [...a || [], ...b || []]) { const k = r.key + ":" + r.li, o = all.get(k); if (!o || r.score > o.score) all.set(k, r); } return [...all.values()].sort((x, y) => y.score - x.score);
    } }); this.say = d.log || (() => {}); this.shown = null; this.away = false;
  }
  /* the same words the reader's own follower was just given, and what it made of them: out, how likely they are nowhere in its text, and sure, of its place there */
  hears(done, open, t, out, sure) {
    this.away = out > PR.AWAY; if (out < PR.OWN[0] && sure > PR.OWN[1]) this.shows(null); this.hear(done, open, t);
  }
  decide(t, grew) { super.decide(t, grew); this.weighed(); }
  /* the panktis by their words: which of the text each stretch holds is the same as which */
  texts() {
    if (this.tx && this.tx.S === this.S) return this.tx; const S = this.S, at = new Int32Array(S.length), ids = new Map(); let a = 0;
    for (let i = 1; i <= S.length; i++) if (i === S.length || S[i].li !== S[a].li || S[i].key !== S[a].key || S[i].seg !== S[a].seg) { const k = S.slice(a, i).map(w => w.s).join(" "); let n = ids.get(k); if (n == null) ids.set(k, n = ids.size); at.fill(n, a, i); a = i; }
    return this.tx = { S, at, n: ids.size };
  }
  weighed() {
    const s = this.now(), S = this.S; if (!s || !S.length) return; const { at, n } = this.texts(), m = new Float64Array(n), top = new Int32Array(n).fill(-1), mine = new Uint8Array(n);
    for (let i = 0; i < S.length; i++) { const a = s.al[i], k = at[i]; m[k] += a; if (top[k] < 0 || a > s.al[top[k]]) top[k] = i; }
    let b = 0; for (let k = 1; k < n; k++) if (m[k] > m[b]) b = k; if (m[b] < PR.SURE) return; const w = S[top[b]];
    for (let i = 0; i < S.length && !mine[b]; i++) if (at[i] === b && this.d.own(S[i].key, S[i].li)) mine[b] = 1;
    if (mine[b]) this.shows(null); else if (this.away && !w.hdr) this.shows(w, m[b]);
  }
  shows(w, sure) {
    const was = this.shown; if (!w) { if (was) { this.shown = null; this.say("pramaan", { off: 1 }); this.d.onShow(null); } return; } if (was && was.key === w.key && was.li === w.li) return;
    const near = !!was && was.key === w.key && Math.abs(was.li - w.li) <= PR.BESIDE; this.shown = { key: w.key, li: w.li, more: near }; this.say("pramaan", { at: w.key + ":" + w.li, sure: +sure.toFixed(2), more: near ? 1 : undefined }); this.d.onShow(this.shown);
  }
}
