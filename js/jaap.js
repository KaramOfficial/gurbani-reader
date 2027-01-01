/* Words sung in Kirtan that are of no pankti (§13.3, from t128): Jaap, and Fateh. Pure, like the followers.

   Jaap is a name with respect words round it, as Karam told it (Dec 30: "Dhann or Dhann Dhann and Sahib and Ji are respect words with Guru Sahib's
   name"; "mostly never be just the name"; "with some little variations here and there"). So the list is names, and which respect words are there is
   left open: Dhann Dhann Sri Guru Naanak Dev Ji, Dhann Guru Dhann Guru Pyaare, Dhann Dhann Baba Ajit Singh Ji. Waheguru is one by itself once it
   is said again, or with a respect word. A bare name is none: Gurbani is full of them. Fateh is Waheguru Ji Ka Khalsa, Waheguru Ji Ki Fateh, and
   is told apart from both. What the Shabad being sung has itself (Dhann with Guru, Ang 968; Waheguru, Ang 1402) is that Shabad's, never Jaap.

   Words are met by their sound, as everywhere in the follower: the service spells them as it likes, and gets one wrong now and then. */
import { sound, alike } from "./follower.js?v=t146";

const S = a => a.split(" ").map(sound), LISTS = ["ਸਤਿਨਾਮ ਸ੍ਰੀ ਬਾਬਾ ਮਾਤਾ ਦੇਵ ਸਾਹਿਬ ਜੀ ਮਹਾਰਾਜ ਪਿਆਰੇ", "ਨਾਨਕ ਅੰਗਦ ਅਮਰਦਾਸ ਰਾਮਦਾਸ ਅਰਜਨ ਹਰਿਗੋਬਿੰਦ ਹਰਿਰਾਇ ਹਰਿਕ੍ਰਿਸ਼ਨ ਤੇਗ ਬਹਾਦਰ ਗੋਬਿੰਦ ਗ੍ਰੰਥ ਅਜੀਤ ਜੁਝਾਰ ਜ਼ੋਰਾਵਰ ਗੁਜਰ ਕੌਰ ਦੀਪ ਸਿੰਘ"], LIKE = [
  ["D", 0.78, S("ਧੰਨ")], ["W", 0.66, S("ਵਾਹਿਗੁਰੂ")], ["K", 0.75, S("ਖਾਲਸਾ")], ["F", 0.8, S("ਫਤਿਹ")], ["G", 0.85, S("ਗੁਰੂ")], ["R", 0.8, S(LISTS[0])],
  ["N", 0.78, S(LISTS[1])]];
const seen = new Map();
/* D: Dhann. W: Waheguru. K, F: Khalsa, Fateh. G: Guru. R: a respect word. N: of a name. "": none of them */
export function kind(word) {
  let k = seen.get(word); if (k !== undefined) return k; const w = sound(word), x = w && LIKE.find(([, least, L]) => L.some(l => alike(w, l) >= least));
  k = x ? x[0] : ""; if (seen.size > 5000) seen.clear(); seen.set(word, k); return k;
}
export class Jaap {
  constructor() { this.past = []; this.last = -1e9; this.is = ""; this.w = this.d = false; this.talk = []; this.text = this.form = null; }
  /* the Shabad's own panktis, each a list of words: which of these it has itself */
  own(lines) {
    this.w = this.d = false;
    for (const l of lines) { const K = l.map(kind); if (K.includes("W")) this.w = true; K.forEach((k, i) => { if (k === "D" && K.slice(i + 1, i + 5).some(x => x === "G" || x === "N")) this.d = true; }); }
  }
  /* every word heard, as the follower gets them. is: "jaap" or "fateh" while the newest word is of one, or may be the first of one; "" else */
  hear(done, open, t) {
    const K = [...this.past, ...done, ...open].map(kind), n = K.length - 1, R = this.runs(K, t - this.last < 8 ? 2 : 1), r = R[R.length - 1];
    this.is = r && n - r.to <= 1 ? r.is : n >= 0 && (K[n] === "D" && !this.d || K[n] === "W" && !this.w) ? "jaap" : ""; if (r && r.to >= this.past.length) this.last = t;
    this.talk = [...this.talk, ...done].slice(-26); this.text = this.is === "jaap" && r && r.is === "jaap" ? this.say([...this.talk, ...open], t) : null;
    this.past = [...this.past, ...done].slice(-10); return this.is;
  }
  /* the stretches of K that are one: up to `gap` words of none of these kinds within them */
  runs(K, gap) {
    const out = []; let a = -1, z = -1; const end = () => {
      if (a < 0) return; const n = {}; for (let i = a; i <= z; i++) n[K[i]] = (n[K[i]] || 0) + 1; const { D = 0, W = 0, G = 0, R = 0, N = 0, K: X = 0, F = 0 } = n;
      const is = W && X || W && F && !D ? this.w ? "" : "fateh" : !this.w && (W > 1 || W && (R || gap > 1)) || !this.d && D && (N + F && D + G + R > 1 || D > 1 && G) ? "jaap" : ""; if (is) out.push({ from: a, to: z, is }); a = -1; };
    for (let i = 0; i < K.length; i++) { if (!K[i]) { if (a >= 0 && i - z > gap) end(); continue; } if (a < 0) { if (gap < 2 && !"DWGR".includes(K[i])) continue; a = i; } z = i; } end(); return out;
  }
  /* what is sung, to be shown (from t140): { t, end: heard to its end }, or null. The phone leaves a word out here and there, and Jaap goes round; so the name is what is listened for, whole and with a Dhann before it, and the
     respect words are gathered over its rounds, each in its place: what is shown only grows to what is sung. With a word in it that is none of these, a name begun and not finished, or Gurbani that goes on after the name
     (Ang 968), nothing is shown rather than something wrong */
  say(words, t) {
    let T = []; for (let i = 0; i < words.length; i++) { const one = best(words[i]), two = i + 1 < words.length && (!one || one.k !== "N") && !kind(words[i + 1]) && best(words[i] + words[i + 1], "N", 0.86); if (two) { T.push(two); i++; } else T.push(one); }
    for (let i = T.length - 1; i > 0; i--) if (!T[i] && !T[i - 1]) { T = T.slice(i + 1); break; }      // the stretch with nothing else in it, to now: one word misheard is let go by, two are something else
    const is = (i, re) => T[i] && re.test(T[i].c), F = this.form && t - this.form.at < 60 ? this.form : null; let z = -1, f = null;
    for (let i = T.length - 1; i >= 0 && !f; i--) {
      if (!T[i] || !/[NF]/.test(T[i].k)) continue; let a = i; while (a > 0 && T[a - 1] && /[NF]/.test(T[a - 1].k)) a--; const c = T.slice(a, i + 1).map(x => x.c).join(" "), of = NAMES[c]; if (!of) { i = a; continue; }
      const x = { c, of, at: t, d: 0, sri: 0, who: "", dev: 0, sahib: 0, ji: 0, maha: 0 }; let j = a - 1, odd = 0; for (; j >= 0 && j > a - 7; j--) { if (!T[j] && !odd && x.who) odd = 1; else if (is(j, /^ਧੰਨ$/)) { x.d = is(j - 1, /^ਧੰਨ$/) ? 2 : 1; break; } if (is(j, /^ਸ੍ਰੀ$/)) x.sri = 1; else if (is(j, /^(ਗੁਰੂ|ਬਾਬਾ|ਮਾਤਾ)$/)) x.who = x.who === "ਗੁਰੂ" ? x.who : T[j].c; else break; }
      let e = i + 1; for (; e < T.length && e < i + 5; e++) { if (!T[e] && !odd && x.who && is(e + 1, /^(ਸਾਹਿਬ|ਜੀ)$/)) odd = 1; else if (is(e, /^ਦੇਵ$/)) x.dev = 1; else if (is(e, /^ਸਾਹਿਬ$/)) x.sahib = 1; else if (is(e, /^ਜੀ$/)) x.ji = 1; else if (is(e, /^ਮਹਾਰਾਜ$/)) x.maha = 1; else break; }
      if (!x.d || e < T.length && e < i + 5 && !is(e, /^(ਧੰਨ|ਵਾਹਿਗੁਰੂ|ਸਤਿਨਾਮ)$/)) { i = a; continue; } x.end = !!x.ji || e < T.length; f = x; z = i;
    }
    const W = T.slice(z + 1), w = W.filter(x => x && x.k === "W").length;
    if (w > 1 || w && W.some(x => x && x.c === "ਸਤਿਨਾਮ")) { this.form = null; const satnam = W.some(x => x && x.c === "ਸਤਿਨਾਮ"), ji = W.filter((x, i) => x && x.c === "ਜੀ" && W[i - 1] && W[i - 1].k === "W").length > 1; return { t: (satnam ? "ਸਤਿਨਾਮ " : "") + "ਵਾਹਿਗੁਰੂ" + (ji ? " ਜੀ" : ""), end: true }; }
    const p = W.findLastIndex(x => x && x.c === "ਪਿਆਰੇ"); if (p > 1 && W[p - 1] && W[p - 1].k === "G" && W[p - 2] && W[p - 2].k === "D") { this.form = null; return { t: "ਧੰਨ ਗੁਰੂ ਧੰਨ ਗੁਰੂ ਪਿਆਰੇ", end: true }; }
    if (!f) return null; if (F && F.c === f.c) for (const k of ["d", "sri", "dev", "sahib", "ji", "maha"]) f[k] = Math.max(f[k], F[k]); if (F && F.c === f.c && !(f.who && f.who !== "ਗੁਰੂ" && !F.who)) f.who = F.who === "ਗੁਰੂ" ? F.who : f.who || F.who; this.form = f;
    return { t: ["ਧੰਨ", f.d > 1 && "ਧੰਨ", f.sri && "ਸ੍ਰੀ", f.who || f.of, f.c, f.dev && /ਨਾਨਕ|ਅੰਗਦ|ਅਰਜਨ/.test(f.c) && "ਦੇਵ", f.sahib && "ਸਾਹਿਬ", "ਜੀ", f.maha && "ਮਹਾਰਾਜ"].filter(Boolean).join(" "), end: f.end };
  }
}
/* the word it is, as it is written: { k: its kind, c } */
const PUT = { "ਫਤਿਹ": "ਫ਼ਤਹਿ" }, WORDS = LIKE.map(([k, least], n) => [k, least, `ਧੰਨ|ਵਾਹਿਗੁਰੂ|ਖਾਲਸਾ|ਫਤਿਹ|ਗੁਰੂ|${LISTS[0]}|${LISTS[1]}`.split("|")[n].split(" ").map(c => [sound(c), PUT[c] || c])]);
function best(word, only = "", least = 0) { const k = only || kind(word), x = k && WORDS.find(y => y[0] === k); if (!x) return null; const w = sound(word); let c = "", top = least || x[1] - 1e-9; for (const [s, name] of x[2]) { const a = alike(w, s); if (a > top) { top = a; c = name; } } return c ? { k, c } : null; }
/* the names, and what is said before each when that word was not heard */
const NAMES = Object.fromEntries([["ਗੁਰੂ", "ਨਾਨਕ|ਅੰਗਦ|ਅਮਰਦਾਸ|ਰਾਮਦਾਸ|ਅਰਜਨ|ਹਰਿਗੋਬਿੰਦ|ਹਰਿਰਾਇ|ਹਰਿਕ੍ਰਿਸ਼ਨ|ਤੇਗ ਬਹਾਦਰ|ਗੋਬਿੰਦ ਸਿੰਘ|ਗ੍ਰੰਥ"], ["ਬਾਬਾ", "ਅਜੀਤ ਸਿੰਘ|ਜੁਝਾਰ ਸਿੰਘ|ਜ਼ੋਰਾਵਰ ਸਿੰਘ|ਫ਼ਤਹਿ ਸਿੰਘ|ਦੀਪ ਸਿੰਘ"], ["ਮਾਤਾ", "ਗੁਜਰ ਕੌਰ"]].flatMap(([w, L]) => L.split("|").map(n => [n, w])));
