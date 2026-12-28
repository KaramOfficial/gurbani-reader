/* §5.9 Verses added to a Bani or a text never move a saved place off its pankti.

   A saved place is a pankti's number in its Bani. When missing text is added
   at a Bani's start every later number grows, so places saved before then are
   put on their pankti again here: MOVED says by how many panktis (`by`), and
   how many the Bani had before (`was`). Each check looks at the place itself
   (its words, or the pankti count a History session kept), never at a flag, so
   a place is moved once, whichever device or build it comes from. */

import { baniById, baniDataUrl } from "./config.js?v=t112";
import { textDataUrl } from "./texts.js?v=t112";
import { previewText } from "./util.js?v=t112";

export const MOVED = {
  "b:sohila": { by: 6, was: 80 },       // 27 Dec 2026: the two saloks before ਗੁਰ ਕਾ ਸਬਦੁ ਰਖਵਾਰੇ
  "b:sukhmani": { by: 11, was: 2027 },  // 27 Dec 2026: the opening ਗੁਰਦੇਵ salok
  "t:ardas:1": { by: 10, was: 17 },     // 28 Dec 2026: ਅਰਦਾਸ's opening, the first pauri of ਵਾਰ ਸ੍ਰੀ ਭਗਉਤੀ ਜੀ ਕੀ
};

/* its panktis now, [{ text, start }]: only fetched when a saved place needs them
   (a text has no recording: its panktis start 4 s apart, as data.js lays them) */
const texts = {};
export function textOf(key) {
  const bani = key.startsWith("b:");
  return texts[key] || (texts[key] = fetch(bani ? baniDataUrl(baniById(key.slice(2))) : textDataUrl(...key.slice(2).split(":")))
    .then(r => { if (!r.ok) throw new Error("HTTP " + r.status); return r.json(); })
    .then(j => bani ? j.g.flatMap(g => g[1].map(l => ({ text: l[2], start: l[0] }))) : j.l.map((text, i) => ({ text, start: i * 4 })))
    .catch(e => { delete texts[key]; throw e; }));
}

/* how far a place at pankti idx has to go (0 or `by`): it moves only when the
   words it was saved with are not here and are exactly `by` panktis on. Pure. */
export function shiftOf(lines, by, idx, pv, start) {
  const says = i => {
    const l = lines[i]; if (!l) return false;
    return pv ? previewText(l.text, 5) === pv || previewText(l.text, 6) === pv : start != null && Math.abs(l.start - start) < 0.3;
  };
  return !says(idx) && says(idx + by) ? by : 0;
}
/* the same for a saved range: its words are its first pankti after any title,
   so the reading of the range that meets them soonest is the right one */
export function shiftOfRange(lines, by, from, to, pv) {
  if (!pv) return 0;
  const at = d => { for (let i = from; i <= to; i++) { const l = lines[i + d]; if (l && previewText(l.text, 6) === pv) return i - from; } return Infinity; };
  return at(by) < at(0) ? by : 0;
}

/* a History session: one that kept the old pankti count gets every number in
   it moved, and the new count. Pure; returns whether it changed. */
export function moveSession(s) {
  let changed = false;
  for (const [key, m] of Object.entries(MOVED)) {
    if (!s || !s.items || !s.items[key] || s.items[key].n !== m.was) continue;
    changed = true;
    const seen = new Set();
    (function walk(o) {
      if (!o || typeof o !== "object" || seen.has(o)) return;
      seen.add(o);
      if (o.key === key && Number.isInteger(o.idx)) o.idx += m.by;
      const it = !Array.isArray(o) && o[key];
      if (it && Array.isArray(it.r) && it.n === m.was) { it.n += m.by; it.r = it.r.map(([a, b]) => [a + m.by, b + m.by]); it.last += m.by; }
      Object.values(o).forEach(walk);
    })(s);
  }
  return changed;
}
