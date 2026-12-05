/* Static facts: data locations, Bani names (source-exact), ladders. */

export const BUILD = "t7";

export const DATA_BASE = "https://karamofficial.github.io/gurbani-checker";
export const SEARCH_BASE = "https://karamofficial.github.io/gurbani-voice-search/data/";

export const ANG_MIN = 1;
export const ANG_MAX = 1430;

/* Ang text lives in 100-Ang chunks (the 501–550 chunk is the odd one) */
export const CHUNKS = [[1,100],[101,200],[201,300],[301,400],[401,500],[501,550],[551,650],[651,750],[751,850],[851,950],[951,1050],[1051,1150],[1151,1250],[1251,1350],[1351,1430]];

/* Names exactly as the trusted source names them — never coined or shortened */
export const BANIS = [
  { id: "japji",    folder: "japji-sahib",        file: "japji_sahib",        pa: "ਜਪੁਜੀ ਸਾਹਿਬ",      en: "Japji Sahib",        chunked: true },
  { id: "jaap",     folder: "jaap-sahib",         file: "jaap_sahib",         pa: "ਜਾਪੁ ਸਾਹਿਬ",       en: "Jaap Sahib",         chunked: true },
  { id: "tav",      folder: "tav-prasad-savaiye", file: "tav_prasad_savaiye", pa: "ਤ੍ਵਪ੍ਰਸਾਦਿ ਸ੍ਵਯੇ",  en: "Tav Prasad Savaiye" },
  { id: "chaupai",  folder: "chaupai-sahib",      file: "chaupai_sahib",      pa: "ਚੌਪਈ ਸਾਹਿਬ",       en: "Chaupai Sahib" },
  { id: "anand",    folder: "anand-sahib",        file: "anand_sahib",        pa: "ਅਨੰਦੁ ਸਾਹਿਬ",      en: "Anand Sahib",        chunked: true },
  { id: "rehraas",  folder: "rehraas-sahib",      file: "rehraas_sahib",      pa: "ਰਹਰਾਸਿ ਸਾਹਿਬ",     en: "Rehraas Sahib",      chunked: true },
  { id: "sohila",   folder: "kirtan-sohila",      file: "kirtan_sohila",      pa: "ਕੀਰਤਨ ਸੋਹਿਲਾ",     en: "Kirtan Sohila" },
  { id: "sukhmani", folder: "sukhmani-sahib",     file: "sukhmani_sahib",     pa: "ਸੁਖਮਨੀ ਸਾਹਿਬ",     en: "Sukhmani Sahib",     chunked: true },
  { id: "asa",      folder: "asa-di-vaar",        file: "asa_di_vaar",        pa: "ਆਸਾ ਦੀ ਵਾਰ",       en: "Asa Di Vaar",        chunked: true },
];

/* One continuous scroll through these; the rest stand alone */
export const BANI_CHAIN = ["japji", "jaap", "tav", "chaupai", "anand", "sukhmani"];

export const COLLECTION_SGGS = "ਸ੍ਰੀ ਗੁਰੂ ਗ੍ਰੰਥ ਸਾਹਿਬ ਜੀ";
export const COLLECTION_NITNEM = "ਨਿਤਨੇਮ";

/* New sizes are only ever appended: a saved index keeps its meaning */
export const FONT_SIZES = [20, 22, 24, 26, 29, 32, 36, 40, 44, 48];
export const SPEEDS = [0.75, 1, 1.25, 1.5, 1.75, 2];
export const SPEEDS_ADV = [2.25, 2.5, 2.75, 3, 3.25, 3.5, 3.75, 4];

export const FIREBASE = {
  apiKey: "AIzaSyADH6-AzMWjDLPzoxu7WZy1-vvYNsHXtxk",
  authDomain: "nitnem-tracker.firebaseapp.com",
  projectId: "nitnem-tracker",
  storageBucket: "nitnem-tracker.firebasestorage.app",
  messagingSenderId: "712584913445",
  appId: "1:712584913445:web:a7f0fd0d2082fc6e7755cc",
};

export function baniById(id) { return BANIS.find(b => b.id === id) || null; }
export function chainNext(id) { const i = BANI_CHAIN.indexOf(id); return i >= 0 && i < BANI_CHAIN.length - 1 ? BANI_CHAIN[i + 1] : null; }
export function chainPrev(id) { const i = BANI_CHAIN.indexOf(id); return i > 0 ? BANI_CHAIN[i - 1] : null; }

export function chunkFor(ang) { return CHUNKS.find(c => ang >= c[0] && ang <= c[1]) || null; }
export function chunkUrl(c) { return `${DATA_BASE}/chunks/chunk-${c[0]}-${c[1]}.json`; }
export function angAudioUrl(ang) {
  const shard = ang <= 500 ? 1 : ang <= 1000 ? 2 : 3;
  return `https://karamofficial.github.io/gurbani-audio-${shard}/ang${ang}.mp3`;
}
export function angAudioFallback(ang) {
  return `https://media.gursevak.com/media/Sehaj_Paath_Pagewise/Sehaj_Paath_16kbps/${String(ang).padStart(4, "0")}.mp3`;
}
export function baniDataUrl(b) { return `${DATA_BASE}/data/${b.folder}/${b.file}.json`; }
export function baniAudioUrl(b) { return `${DATA_BASE}/data/${b.folder}/${b.file}.mp3`; }
