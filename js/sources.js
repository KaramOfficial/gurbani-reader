/* §2.4 Sources: where each text, its audio and its word timings come from.
   One source per text, never two. The default source is named once (the
   Library's foot); a text from any other source carries that source's name
   wherever it is offered (its Library button) and in the Menu's Source row. */

import { baniById } from "./config.js?v=t47";

export const SOURCES = {
  gursevak: {
    id: "gursevak", name: "Gursevak", url: "https://www.gursevak.com/",
    text: "GursevakDB vishraam text, as in the Learn Shudh Gurbani app and on readgurbani.com",
  },
  checker: {
    id: "checker", name: "Gurbani Checker", url: "https://karamofficial.github.io/gurbani-checker/",
    text: "word timings: forced alignment, V4 (1 Dec 2026)",
  },
};
export const DEFAULT_SOURCE = "gursevak";

/* Ang text: the readgurbani.com Ang files; audio: the Gursevak Sehaj Paath */
const SGGS = { text: "gursevak", audio: "gursevak", timings: "checker", audioBy: "Sehaj Paath by Bhagat Jaswant Singh Ji" };

/* a Bani's record: config.js BANIS[i].src / .audioBy, defaults as SGGS */
function bani(b) {
  return { text: b.src || DEFAULT_SOURCE, audio: b.audioSrc || b.src || DEFAULT_SOURCE, timings: "checker", audioBy: b.audioBy || SGGS.audioBy };
}

/* key "a:N" | "b:id" -> { text, audio, timings, audioBy } (source ids), else null.
   A favourites folder is answered per line (its lines' own items), not here. */
export function sourceOf(key) {
  if (typeof key !== "string") return null;
  if (key.startsWith("a:")) return SGGS;
  if (key.startsWith("b:")) { const b = baniById(key.slice(2)); return b ? bani(b) : null; }
  return null;
}
export function sourceName(id) { return (SOURCES[id] || {}).name || id; }
/* the badge a text from a non-default source carries, else "" */
export function sourceBadge(key) {
  const s = sourceOf(key);
  return s && s.text !== DEFAULT_SOURCE ? sourceName(s.text) : "";
}
/* one line for the Menu: "Text: Gursevak · Audio: Sehaj Paath by … · Timings: Gurbani Checker" */
export function sourceLine(key) {
  const s = sourceOf(key); if (!s) return "";
  return `Text: ${sourceName(s.text)} · Audio: ${s.audioBy} (${sourceName(s.audio)}) · Timings: ${sourceName(s.timings)}`;
}
