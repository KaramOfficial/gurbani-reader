/* Static facts: data locations, Bani names (source-exact), ladders. */

export const BUILD = "t138";

/* local development serves a checkout of the Checker repo at /_gc */
export const DATA_BASE = location.hostname === "localhost" ? "/_gc" : "https://karamofficial.github.io/gurbani-checker";
export const SEARCH_BASE = "https://karamofficial.github.io/gurbani-voice-search/data/";
/* §7.14 Search by meaning: built by tools/meaning/, served with the app */
export const MEANING_BASE = "meaning/";

/* §13.3 which follower Follow me uses. 3: js/keeper.js, which keeps its place
   (on from t101). 2: js/follower.js alone, as it was from t96 to t100. 1: the
   Cracker window (js/followcore.js), as it was to t95. This one number turns
   it back. Only the reader itself has the new ones: an app that runs on this
   engine (§11.6, ReadGurbani) keeps the Cracker window. */
export const FOLLOWER = +new URLSearchParams(location.search).get("follower") || 3;   // ?follower=1, 2, 3 or 4 tries another for one visit; 4 (t108) is what ReadGurbani follows with
export const NEW_FOLLOW = FOLLOWER >= 2 && (location.hostname === "localhost" || /^\/gurbani-reader(\/|$)/.test(location.pathname));

export const ANG_MIN = 1;
export const ANG_MAX = 1430;

/* Names exactly as the trusted source names them — never coined or shortened.
   src: the one text source (§2.4, js/sources.js); audioBy: whose recording. */
export const BANIS = [
  { id: "japji",    folder: "japji-sahib",        file: "japji_sahib",        pa: "ਜਪੁਜੀ ਸਾਹਿਬ",      en: "Japji Sahib", src: "gursevak", audioBy: "Sehaj Paath by Bhagat Jaswant Singh Ji" },
  { id: "jaap",     folder: "jaap-sahib",         file: "jaap_sahib",         pa: "ਜਾਪੁ ਸਾਹਿਬ",       en: "Jaap Sahib", src: "gursevak", audioBy: "Sundar Gutka recording by Bhagat Jaswant Singh Ji" },
  { id: "tav",      folder: "tav-prasad-savaiye", file: "tav_prasad_savaiye", pa: "ਤ੍ਵਪ੍ਰਸਾਦਿ ਸ੍ਵਯੇ",  en: "Tav Prasad Savaiye", src: "gursevak", audioBy: "Sundar Gutka recording by Bhagat Jaswant Singh Ji" },
  { id: "chaupai",  folder: "chaupai-sahib",      file: "chaupai_sahib",      pa: "ਚੌਪਈ ਸਾਹਿਬ",       en: "Chaupai Sahib", src: "gursevak", audioBy: "Sundar Gutka recording by Bhagat Jaswant Singh Ji" },
  { id: "anand",    folder: "anand-sahib",        file: "anand_sahib",        pa: "ਅਨੰਦੁ ਸਾਹਿਬ",      en: "Anand Sahib", src: "gursevak", audioBy: "Sehaj Paath by Bhagat Jaswant Singh Ji" },
  { id: "rehraas",  folder: "rehraas-sahib",      file: "rehraas_sahib",      pa: "ਰਹਰਾਸਿ ਸਾਹਿਬ",     en: "Rehraas Sahib", src: "gursevak", audioBy: "Sundar Gutka recording by Bhagat Jaswant Singh Ji" },
  { id: "sohila",   folder: "kirtan-sohila",      file: "kirtan_sohila",      pa: "ਕੀਰਤਨ ਸੋਹਿਲਾ",     en: "Kirtan Sohila", src: "gursevak", audioBy: "Sundar Gutka recording by Bhagat Jaswant Singh Ji" },
  { id: "sukhmani", folder: "sukhmani-sahib",     file: "sukhmani_sahib",     pa: "ਸੁਖਮਨੀ ਸਾਹਿਬ",     en: "Sukhmani Sahib", src: "gursevak", audioBy: "Sehaj Paath by Bhagat Jaswant Singh Ji" },
  { id: "asa",      folder: "asa-di-vaar",        file: "asa_di_vaar",        pa: "ਆਸਾ ਦੀ ਵਾਰ",       en: "Asa Di Vaar", src: "gursevak", audioBy: "Sehaj Paath by Bhagat Jaswant Singh Ji" },
];

/* One continuous scroll through these; the rest stand alone */
export const BANI_CHAIN = ["japji", "jaap", "tav", "chaupai", "anand", "sukhmani"];

export const COLLECTION_SGGS = "ਸ੍ਰੀ ਗੁਰੂ ਗ੍ਰੰਥ ਸਾਹਿਬ ਜੀ";

/* New sizes are only ever appended: a saved index keeps its meaning */
export const FONT_SIZES = [20, 22, 24, 26, 29, 32, 36, 40, 44, 48, 53, 58, 64, 70, 77];
/* §4.5 one ladder per mode, never mixed: fine quarter steps where the ear
   reads closely (up to 2×), half steps beyond it, where a quarter is
   barely heard */
export const SPEEDS = [0.75, 1, 1.25, 1.5, 1.75, 2];
export const SPEEDS_ADV = [1, 1.25, 1.5, 1.75, 2, 2.5, 3, 3.5, 4];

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

/* §2.1 slim reader files, §2.2 audio */
export function angDataUrl(ang) { return `${DATA_BASE}/reader-v6fast/ang/${ang}.json`; }
export function baniDataUrl(b) { return `${DATA_BASE}/reader-v6fast/bani/${b.id}.json`; }
export function angAudioUrl(ang) {
  const shard = ang <= 500 ? 1 : ang <= 1000 ? 2 : 3;
  return `https://karamofficial.github.io/gurbani-audio-${shard}/ang${ang}.mp3`;
}
export function angAudioFallback(ang) {
  return `https://media.gursevak.com/media/Sehaj_Paath_Pagewise/Sehaj_Paath_16kbps/${String(ang).padStart(4, "0")}.mp3`;
}
export function baniSegUrl(b, file) { return `${DATA_BASE}/data/${b.folder}/${file}`; }
