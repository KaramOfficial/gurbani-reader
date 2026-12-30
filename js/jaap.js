/* Words sung in Kirtan that are of no pankti (§13.3, from t128): Jaap, and Fateh. Pure, like the followers.

   Jaap is a name with respect words round it, as Karam told it (Dec 30: "Dhann or Dhann Dhann and Sahib and Ji are respect words with Guru Sahib's
   name"; "mostly never be just the name"; "with some little variations here and there"). So the list is names, and which respect words are there is
   left open: Dhann Dhann Sri Guru Naanak Dev Ji, Dhann Guru Dhann Guru Pyaare, Dhann Dhann Baba Ajit Singh Ji. Waheguru is one by itself once it
   is said again, or with a respect word. A bare name is none: Gurbani is full of them. Fateh is Waheguru Ji Ka Khalsa, Waheguru Ji Ki Fateh, and
   is told apart from both. What the Shabad being sung has itself (Dhann with Guru, Ang 968; Waheguru, Ang 1402) is that Shabad's, never Jaap.

   Words are met by their sound, as everywhere in the follower: the service spells them as it likes, and gets one wrong now and then. */
import { sound, alike } from "./follower.js?v=t130";

const S = a => a.split(" ").map(sound), LIKE = [
  ["D", 0.78, S("ਧੰਨ")], ["W", 0.66, S("ਵਾਹਿਗੁਰੂ")], ["K", 0.75, S("ਖਾਲਸਾ")], ["F", 0.8, S("ਫਤਿਹ")], ["G", 0.85, S("ਗੁਰੂ")], ["R", 0.8, S("ਸਤਿਨਾਮ ਸ੍ਰੀ ਬਾਬਾ ਮਾਤਾ ਦੇਵ ਸਾਹਿਬ ਜੀ ਮਹਾਰਾਜ ਪਿਆਰੇ")],
  ["N", 0.78, S("ਨਾਨਕ ਅੰਗਦ ਅਮਰਦਾਸ ਰਾਮਦਾਸ ਅਰਜਨ ਹਰਿਗੋਬਿੰਦ ਹਰਿਰਾਇ ਹਰਿਕ੍ਰਿਸ਼ਨ ਤੇਗ ਬਹਾਦਰ ਗੋਬਿੰਦ ਗ੍ਰੰਥ ਅਜੀਤ ਜੁਝਾਰ ਜ਼ੋਰਾਵਰ ਗੁਜਰ ਕੌਰ ਦੀਪ ਸਿੰਘ")]];
const seen = new Map();
/* D: Dhann. W: Waheguru. K, F: Khalsa, Fateh. G: Guru. R: a respect word. N: of a name. "": none of them */
export function kind(word) {
  let k = seen.get(word); if (k !== undefined) return k; const w = sound(word), x = w && LIKE.find(([, least, L]) => L.some(l => alike(w, l) >= least));
  k = x ? x[0] : ""; if (seen.size > 5000) seen.clear(); seen.set(word, k); return k;
}
export class Jaap {
  constructor() { this.past = []; this.last = -1e9; this.is = ""; this.w = this.d = false; }
  /* the Shabad's own panktis, each a list of words: which of these it has itself */
  own(lines) {
    this.w = this.d = false;
    for (const l of lines) { const K = l.map(kind); if (K.includes("W")) this.w = true; K.forEach((k, i) => { if (k === "D" && K.slice(i + 1, i + 5).some(x => x === "G" || x === "N")) this.d = true; }); }
  }
  /* every word heard, as the follower gets them. is: "jaap" or "fateh" while the newest word is of one, or may be the first of one; "" else */
  hear(done, open, t) {
    const K = [...this.past, ...done, ...open].map(kind), n = K.length - 1, R = this.runs(K, t - this.last < 8 ? 2 : 1), r = R[R.length - 1];
    this.is = r && n - r.to <= 1 ? r.is : n >= 0 && (K[n] === "D" && !this.d || K[n] === "W" && !this.w) ? "jaap" : ""; if (r && r.to >= this.past.length) this.last = t;
    this.past = [...this.past, ...done].slice(-10); return this.is;
  }
  /* the stretches of K that are one: up to `gap` words of none of these kinds within them */
  runs(K, gap) {
    const out = []; let a = -1, z = -1; const end = () => {
      if (a < 0) return; const n = {}; for (let i = a; i <= z; i++) n[K[i]] = (n[K[i]] || 0) + 1; const { D = 0, W = 0, G = 0, R = 0, N = 0, K: X = 0, F = 0 } = n;
      const is = W && X || W && F && !D ? this.w ? "" : "fateh" : !this.w && (W > 1 || W && (R || gap > 1)) || !this.d && D && (N + F && D + G + R > 1 || D > 1 && G) ? "jaap" : ""; if (is) out.push({ from: a, to: z, is }); a = -1; };
    for (let i = 0; i < K.length; i++) { if (!K[i]) { if (a >= 0 && i - z > gap) end(); continue; } if (a < 0) { if (gap < 2 && !"DWGR".includes(K[i])) continue; a = i; } z = i; } end(); return out;
  }
}
