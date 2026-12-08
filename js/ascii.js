/* §1.7 Unicode Gurmukhi → the legacy ASCII encoding the hand-written
   (Hastlikhat) fonts are drawn in (the GurbaniAkhar / AnmolLipi layout).
   A faithful port of to_ascii and normalize_unicode from Shabad OS's
   gurmukhi-utils (src/ascii.rs, src/unicode/normalize.rs), MIT licensed:
   see vendor/gurmukhi-utils-LICENSE.txt. Pure and cached per token: the
   stream converts each word once per render. */

/* ---------- normalize (sort diacritics, sanitize precomposed forms) ---------- */
const order = s => { const m = new Map(); [...s].forEach((c, i) => m.set(c, i)); return m; };
const BASE_MODS = "਼ੑੵ", VOWELS = "ਿੇੈੋੌੁੂਾੀ", REST = "ਁੱਂੰਃ", ZW = "‌‍";
const VIRAMA = "੍", BELOW = "ਹਰਵਟਤਨਚ";
const MARKS = `[${BASE_MODS}${VOWELS}${REST}${ZW}]*`;
const DIA_RE = new RegExp(`(${MARKS})?(${VIRAMA}[${BELOW}])?(${MARKS})?`, "gu");
const DIA_ORDER = order(BASE_MODS + VIRAMA + BELOW + VOWELS + REST);
const BINDI_BIHARI = "ਂ‍ੀ";
function sortDiacritics(s) {
  return s.replace(DIA_RE, m => {
    if ([...m].length <= 1) return m;
    let seg = m, bb = false;
    if (seg.includes(BINDI_BIHARI)) { seg = seg.split(BINDI_BIHARI).join(""); bb = true; }
    const sorted = [...seg].sort((a, b) => (DIA_ORDER.has(a) ? DIA_ORDER.get(a) : 1e9) - (DIA_ORDER.has(b) ? DIA_ORDER.get(b) : 1e9)).join("");
    return bb ? sorted + BINDI_BIHARI : sorted;
  });
}
const VS = "︀︁︂︃︄︅︆︇︈︉︊︋︌︍", VS_ORDER = order(VS);
const VS_RE = new RegExp(`([${VS}]*)[਀-੿]`, "gu");
const sortVS = s => s.replace(VS_RE, (m, vs) => vs ? m.replace(vs, [...vs].sort((a, b) => VS_ORDER.get(a) - VS_ORDER.get(b)).join("")) : m);
const SANITIZE = [["ੳੋ", "ਓ"], ["ਅਾ", "ਆ"], ["ੲਿ", "ਇ"], ["ੲੀ", "ਈ"], ["ੳੁ", "ਉ"], ["ੳੂ", "ਊ"], ["ੲੇ", "ਏ"], ["ਅੈ", "ਐ"], ["ਅੌ", "ਔ"],
  ["\u0a32\u0a3c", "\u0a33"], ["\u0a38\u0a3c", "\u0a36"], ["\u0a16\u0a3c", "\u0a59"], ["\u0a17\u0a3c", "\u0a5a"], ["\u0a1c\u0a3c", "\u0a5b"], ["\u0a2b\u0a3c", "\u0a5e"], ["\u0a71\u0a02", "\u0a01"]];
const replaceAll = (s, pairs) => pairs.reduce((t, [a, b]) => t.split(a).join(b), s);
const normalize = s => replaceAll(sortVS(sortDiacritics(s)), SANITIZE);

/* ---------- to ASCII ---------- */
const REPL = [["︀︁ਯ", "î"], ["︀ਯ", "Î"], ["︁ਯ", "ï"], ["੍ਯ", "Î"], ["ਂ‍ੀ", "ˆØI"],
  ["੍ਰ", "R"], ["੍ਵ", "Í"], ["੍ਹ", "H"], ["੍ਚ", "ç"], ["੍ਟ", "†"], ["੍ਤ", "œ"], ["੍ਨ", "˜"]];
const MAP = {
  "ੳ": "a", "ਅ": "A", "ੲ": "e", "ਸ": "s", "ਹ": "h", "ਕ": "k", "ਖ": "K", "ਗ": "g", "ਘ": "G", "ਙ": "|", "ਚ": "c", "ਛ": "C", "ਜ": "j", "ਝ": "J",
  "ਞ": "\\", "ਟ": "t", "ਠ": "T", "ਡ": "f", "ਢ": "F", "ਣ": "x", "ਤ": "q", "ਥ": "Q", "ਦ": "d", "ਧ": "D", "ਨ": "n", "ਪ": "p", "ਫ": "P", "ਬ": "b",
  "ਭ": "B", "ਮ": "m", "ਯ": "X", "ਰ": "r", "ਲ": "l", "ਵ": "v", "ੜ": "V",
  "\u0a36": "S", "\u0a5b": "z", "\u0a59": "^", "\u0a5e": "&", "\u0a5a": "Z", "\u0a33": "L",   // nukta letters, as code points (NFC would split them)
  "਼": "æ", "ੑ": "@", "ੵ": "´", "ਃ": "Ú",
  "ਓ": "E", "ਆ": "Aw", "ਇ": "ei", "ਈ": "eI", "ਉ": "au", "ਊ": "aU", "ਏ": "ey", "ਐ": "AY", "ਔ": "AO",
  "ਾ": "w", "ਿ": "i", "ੀ": "I", "ੁ": "u", "ੂ": "U", "ੇ": "y", "ੈ": "Y", "ੋ": "o", "ੌ": "O",
  "ੰ": "M", "ਂ": "N", "ੱ": "~", "।": "[", "॥": "]",
  "੦": "0", "੧": "1", "੨": "2", "੩": "3", "੪": "4", "੫": "5", "੬": "6", "੭": "7", "੮": "8", "੯": "9", "ੴ": "<>", "☬": "Ç",
};
const translate = s => { let o = ""; for (const c of s) o += MAP[c] ?? c; return o; };
const BASE = "AeshkKgG\\|cCjJ\\\\tTfFxqQdDnpPbBmXrlvVSz\\^&ZLÎïî";
const MODS = "æ@´ÚwIuUyYoO`MNRÍHç†œ˜ü¨®µˆW~¤Ï";
const BELOW_A = "RÍHç†œ˜´@";
const NON_ABOVE = "æ@´ÚwuURÍHç†œ˜ü¨®Ï";
const CENTER = "nT";
const re = p => new RegExp(p, "gu");
const SIHARI = re(`([${BASE}][${MODS}]*)i([${MODS}]*)`);
const BELOW_U = re(`([${BELOW_A}][${MODS}]*)u([${MODS}]*)`), BELOW_UU = re(`([${BELOW_A}][${MODS}]*)U([${MODS}]*)`);
const TIPPI = re(`([${CENTER}][${MODS}]*)M([${MODS}]*)`);
const BINDI = re(`([${BASE}][${NON_ABOVE}]*)N([${NON_ABOVE}]*)`), ADHAK = re(`([${BASE}][${NON_ABOVE}]*)~([${NON_ABOVE}]*)`);
const COMBO = [["IM", "µØI"], ["Iµ", "µØI"], ["kR", "k®"], ["H¨", "§"], ["wN", "W"], ["wˆ", "W"], ["nUµ", "ƒ"]];

function convert(s) {
  s = translate(replaceAll(normalize(s), REPL));
  s = s.replace(SIHARI, "i$1$2");
  s = s.replace(BELOW_U, "$1ü$2").replace(BELOW_UU, "$1¨$2");
  s = s.replace(TIPPI, "$1µ$2");
  s = s.replace(BINDI, "$1ˆ$2").replace(ADHAK, "$1`$2");
  return replaceAll(s, COMBO);
}
const memo = new Map();
export function toAscii(s) {
  let r = memo.get(s);
  if (r === undefined) { r = convert(s); if (memo.size > 20000) memo.clear(); memo.set(s, r); }
  return r;
}
