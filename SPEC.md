# Gurbani Reader — Specification

This is the one document of record. Every rule has a number; the code cites
it (`// §4.2`) where the rule is implemented. If code and spec disagree, one
of them is a bug — fix whichever is wrong in the same commit. The old corpus
(`archive/CONTEXT.md`, `archive/design/`) is history, not spec.

Live: https://karamofficial.github.io/gurbani-reader/ · Data:
https://karamofficial.github.io/gurbani-checker/

**Where a rule goes.** Each thing is specified in exactly one place; every
other mention is a pointer (`see 7.4`), never a second description that can
drift. Behaviour lives here; the look lives in the stylesheet, and only the
look that carries meaning is written down (vishraam colours, what a folded
button does). Rule numbers are stable because the code cites them: a new
rule takes the next free number in its section, a moved rule leaves no gap
that is reused, and the citations move with it in the same commit.

| Section | Holds |
|---|---|
| 0 Principles | what every change must keep |
| 1 Content · 2 Data | what is shown, where it comes from |
| 3 Stream · 4 Audio · 5 Place · 6 Camera | the reading engine |
| 7 Interface | chrome, taps, the island, menus, appearance |
| 8 Sync · 9 Performance | across devices, within budget |
| 10 Removed · 11 Build | what is gone on purpose, how it ships |
| 12 Favourites | folders, Review and its order, loop, downloads |
| 13 Follow me | reading aloud from your own gutka: the page listens and follows (experimental) |
| 14 History | what you read, when, for how long, and how |

---

## 0. Principles

Every change is checked against these. A fix that breaks one is the wrong
fix: change the design so the case is covered, never patch around it.

0.1 **True to the dataset.** Text, names (1.1), timings and audio are the
source's own; nothing is coined, re-timed or re-encoded.

0.2 **Snappy, always.** Nothing on a scroll frame or an audio frame does
work it doesn't need (9.2, 9.3); nothing slow sits on the boot path (9.1).
No feature is worth a dropped frame.

0.3 **The page belongs to the reader.** The pankti under the eye never moves
on its own (3.2, 9.5); the hand beats auto-scroll (6.3); taps belong to the
reader, not the browser (7.2).

0.4 **The UI appears only when called** (7.1), and comes and goes as one:
no control appears, leaves or jumps on its own. A control that isn't wanted
right now folds in place among its neighbours (7.4), it doesn't pop.

0.5 **Your place is never lost**: durable on the device (5.7), synced where
it should be (8), and moved only by what the reader does: listening,
reading (by hand or aloud) or a deliberate act (5.2).

0.6 **One thing, one way.** A folder is an item (12.1), Review is a folder
(12.9), a download is the player's own clip (12.7): new features reuse the
engine instead of growing a parallel one.

## 1. Content

1.1 **Bani names are source-exact**, never coined or shortened:
ਜਪੁਜੀ ਸਾਹਿਬ · ਜਾਪੁ ਸਾਹਿਬ · ਤ੍ਵਪ੍ਰਸਾਦਿ ਸ੍ਵਯੇ · ਚੌਪਈ ਸਾਹਿਬ · ਅਨੰਦੁ ਸਾਹਿਬ ·
ਰਹਰਾਸਿ ਸਾਹਿਬ · ਕੀਰਤਨ ਸੋਹਿਲਾ · ਸੁਖਮਨੀ ਸਾਹਿਬ · ਆਸਾ ਦੀ ਵਾਰ. Collections:
ਸ੍ਰੀ ਗੁਰੂ ਗ੍ਰੰਥ ਸਾਹਿਬ ਜੀ (Angs), ਨਿਤਨੇਮ (Banis), and the text-only works of 2.5
(ਦਸਮ ਗ੍ਰੰਥ, ਵਾਰਾਂ ਭਾਈ ਗੁਰਦਾਸ, ਕਬਿੱਤ ਸਵੱਯੇ, ਭਾਈ ਨੰਦ ਲਾਲ ਜੀ's works, ਅਰਦਾਸ), named as
Shabad OS names them.

1.2 **Text is the Gursevak vishraam text** (readgurbani.com; sources, 2.4),
except the text-only works, which are Shabad OS text (2.5). Lines render
from `text` tokens, so the dandi (॥ ।) always renders, glued to the word
before it. Tokens that match the timed words (compared without vishraam
marks) are tappable.

1.3 **Vishraams: the symbol is hidden, the word is coloured** — `;` large
`#A0728E`, `,` medium `#C9A634`, `.` small `#D18D5B` (the day palette
adjusts the shade; at Night they are shades of the ink, 7.7). The quick
cluster's vishraam button (three stepped dots, next to Appearance), or Menu →
Display → Vishraam colours, turns the
colours off and on, in every mode; off, the word reads in the ink like its
neighbours (the symbol stays hidden), and the button's dots are struck through. The choice is kept
on the device and applied before the first paint.

1.7 **Gurbani font:** the reading text is set in one of six fonts:
**Noto Serif Gurmukhi** (the default), **Sant Lipi** (Shabad OS, SIL OFL,
served from `vendor/fonts` with its licence), **Mukta Mahee** (SIL OFL, Google
Fonts), the hand-written **Riyasti** and **Puratan Hastlikhat** (from
readgurbani.com, served from `vendor/fonts`; owner's choice, Dec 8 — the
files name their makers, Uday Singh Nihung Singh / Tat Khalsa and Kulbir
Singh Thind, and carry no licence), and **Likhti** (owner-supplied Dec 21,
served from `vendor/fonts` as woff2 with the ttf as fallback; the files' internal family name is GursevakLikhti, edited by the owner Dec 21).
**Advanced mode** adds Ek Type's other Gurmukhi faces (owner's choice,
Dec 21, downloaded from ektype.in, SIL OFL, served from `vendor/fonts`
with their licences): **Anek Gurmukhi** in its five widths (Condensed,
SemiCondensed, regular, SemiExpanded, Expanded — one variable file, the
width axis carried into the reading text), **Baloo Paaji** (the original,
one weight, from EkType/Baloo) and **Baloo Paaji 2** (one variable
file). Mukta Mahee is Ek Type's too and stays a standard choice.
Ek Type's other Gurmukhi faces are licensed, so none is included:
**Sama Gurmukhi**, **Naatak Gurmukhi** and **Kodai Gurmukhi** (rent/buy
via Fontstand or Ek Type), and **Role Sans Gurmukhi** (Morisawa
subscription). Adding any of them needs a licence that allows the files
to be served from this public reader. With Advanced mode off the Ek Type
faces are not offered anywhere (picker or the ੳ cycle), and turning it
off while one is in use returns the text to Noto.
Likhti is a Unicode font, so it needs no conversion; its file carries
Gurmukhi and dandas but no Latin, so Noto remains its fallback for any
Latin or punctuation. The hand-written fonts are drawn in the
legacy ASCII encoding, so with one of them the text is converted
(`js/ascii.js`, a port of Shabad OS gurmukhi-utils' to_ascii, MIT; it passes
that library's own 84 conversion tests); the conversion is cached per word.
Chosen in Menu → Display → Gurbani font — a closed field naming the
current font, which drops down to the choices grouped (Fonts, then
Advanced · Ek Type), each previewed in its own face at the one visual
size with the current one checked; with Advanced mode off the list's
foot offers to turn it on for the Ek Type faces — or by cycling the
quick cluster's ੳ button (in the text-size group; the ੳ shows the
current font, and the cycle runs only over the faces the mode offers). A new font is
loaded first, then the text re-flows once around the line being read. Every
font is drawn at one visual size: a per-font factor brings its letters
(headline to baseline) to Noto's height at the chosen text size (Puratan's
letters are ~1.6× Noto's, so it is set at 0.63), and a width factor keeps the
longest-word cap (3.4) true in that font. Line spacing follows the letters, not
the font size, so the gap between lines is the same in every font. Only the
reading text changes; the chrome keeps its own type. The choice is kept on
the device and applied before the first paint. GuruGranthUni and
AnmolUniBani (readgurbani.com's other two) are not included: their files say
"requires express written permission for any internet use".

1.4 **Gurmukhi digits** for every Ang number in the UI (ਅੰਗ ੧੬੫).

1.5 The Mool Mantar pankti (ੴ … ਗੁਰਪ੍ਰਸਾਦਿ ॥) is set as a display line: its
own centred line with air above and below (in every layout), at the reading
size, the whole mantar, its dandis too, in the theme's heading gold. ੴ, wherever it occurs, is
drawn in the reader's own Gurbani font, and fitted to it: its height is
measured against that font's letters: its ੧ਓ body (without the loop drawn
over it) reads at the size the standard ੴ does, never below the text, the
same in every line (about 1.29x in Puratan, 1.2x in Riyasti, 1x in the
Unicode fonts). It never stretches its line; a line that starts with ੴ (the
Mool Mantar, ੴ ਸਤਿਗੁਰ ਪ੍ਰਸਾਦਿ) gets the room above that this font's whole
drawing rises past the line, plus a quarter line of air. It stays the
line's first word, styled in place. Headings keep their own look.
A header pankti is a section start. The dataset has no header flag, so a
header is recognised by its words:
- ਮਹਲਾ followed by a numeral (ਗਉੜੀ ਮਹਲਾ ੧ ॥, ਮਹਲਾ ਪਹਿਲਾ ੧, the long Vaar titles).
  ਮਹਲਾ alone is also a word ("palaces": ਦਰ ਘਰ ਮਹਲਾ ਸੇਜ ਸੁਖਾਲੀ) and stays a verse.
- Or a line made only of heading words, at least one of them a strong one: a raag,
  a form or a label (ਸਲੋਕੁ ਮਃ ੧, ਪਉੜੀ, ਅਸਟਪਦੀ, ਛੰਤੁ, ਆਸਾ, ਗਉੜੀ ਕਬੀਰ ਜੀ,
  ਰਾਗੁ ਸੋਰਠਿ ਬਾਣੀ ਭਗਤ ਰਵਿਦਾਸ ਜੀ ਕੀ, ੴ ਸਤਿਗੁਰ ਪ੍ਰਸਾਦਿ, ਭੁਜੰਗ ਪ੍ਰਯਾਤ ਛੰਦ,
  ਪਾਤਸਾਹੀ ੧੦). A raag name is also a word (ਆਸਾ = hope), but a verse that uses
  it has other words too, so it stays a verse.
The word lists are in js/data.js. The rule was checked against every line of the
1430 Angs and 9 Banis: 5352 headers, none carrying a verse number ॥N॥. The
selftest checks known lines both ways.

## 2. Data

2.1 Text + timings come from the Checker repo's **slim reader files**,
generated by `pipeline/build_reader_v6fast.py`: `reader-v6fast/ang/<N>.json`
(~5 KB compressed) and `reader-v6fast/bani/<id>.json`. Their word timings are
the **v6 fast** dataset (Gurbani Timestamper's fast aligner, `lib/fastalign.py`,
branch `claude/v5-fast` at 75f6999, where only the known repeats give a
verse marker time: ਵਾਹੁ ਵਾਹੁ on Angs 947–956, SGGS's last line and Jaap
Sahib's last couplet; over the saved model output; full files in the Checker's
`data/backup/v6fast/`). Text, line counts, audio segments and durations are
those of the V4 files in `reader/` (from `pipeline/build_reader_data.py`),
unchanged; an item v6 fast has no file for keeps its V4 timings, listed in
`reader-v6fast/index.json` (`"v4"`).
Line shape: `[start, end, text, [[word, start, end(, sung(, foot))], …]]`, seconds into that
item's audio. The Reader never loads the 100-Ang chunks.

2.1a A verse marker (॥N॥) is one of a line's words but has time only when
spoken but unwritten words are folded into it (a Vaar's refrain such as ਵਾਹੁ
ਵਾਹੁ ਸਚੇ ਪਾਤਿਸਾਹ, a repeated last line); then it is lit while they are sung.
A marker with no time of its own is never lit: in the pause after a line the
last sung word stays lit until the next word starts.

2.1b Such a marker (one with time of its own, 2.1a) is drawn in the theme's
heading gold (the Mool Mantar's, 1.5), so the refrain after every pauri of
the Vaar on Angs 947–956, SGGS's last line sung again on Ang 1430, and the
end of ਜਾਪੁ ਸਾਹਿਬ (॥੧੯੯॥: the last couplet again, then the full Fateh; from t97)
show where unwritten words are sung. While it is being read or tapped it shows
as any word. A marker with no time keeps the text colour.

2.1c **A small number at a word's foot** (ਤਿਪਦੇ₁₅, from t93) is part of its
word. Where the number is itself sung, the word's 5th element is the time it
starts (the 4th, the sung form, is 0 when there is none), and the word's end
is the number's end: `["ਤਿਪਦੇ₁₅", start, end, 0, foot]`. The word is lit until
that time, then the number alone. They stay one word for everything else:
never wrapped apart, tapped, played, marked in Review and followed together.
Without the 5th element the word is drawn and lit whole.

2.2 Ang audio: `gurbani-audio-<1|2|3>/ang<N>.mp3` (Angs 1–500, 501–1000,
1001–1430), CORS-open mirrors. Fallback: the gursevak origin stream.
Bani audio: the segments listed in the Bani file (`seg`) under
`gurbani-checker/data/<folder>/` — 5-minute pieces cut at pankti silences
for the long Banis, one joined file for the short ones.

2.3 Streams: Angs 1→1430 form one stream. The Bani chain ਜਪੁਜੀ → ਜਾਪੁ →
ਤ੍ਵਪ੍ਰਸਾਦਿ ਸ੍ਵਯੇ → ਚੌਪਈ → ਅਨੰਦੁ → ਸੁਖਮਨੀ forms another. ਰਹਰਾਸਿ, ਕੀਰਤਨ ਸੋਹਿਲਾ
and ਆਸਾ ਦੀ ਵਾਰ stand alone.

2.4 **Sources: one per text, never two.** Every text comes from exactly one
source, and so does its audio; a second copy of a text from another source
is never added (the ਜਪੁਜੀ ਸਾਹਿਬ the app has is Gursevak's, so a collection
that also holds it opens that one instead). Gursevak comes first; another
source is used only for a text Gursevak doesn't publish, after its licence
is checked. `js/sources.js` is the record (`SOURCES`, `sourceOf(key)`); each
Bani names its source in `config.js` (`src`, `audioBy`), and the search
index is built from the same catalog. Today (13 Dec 2026):

| Text | Text | Audio | Word timings |
|---|---|---|---|
| ਸ੍ਰੀ ਗੁਰੂ ਗ੍ਰੰਥ ਸਾਹਿਬ ਜੀ, Angs 1–1430 | Gursevak (GursevakDB, readgurbani.com) | Gursevak: Sehaj Paath, Bhagat Jaswant Singh Ji | Gurbani Checker v6 fast |
| ਜਪੁਜੀ, ਅਨੰਦੁ, ਸੁਖਮਨੀ, ਆਸਾ ਦੀ ਵਾਰ | Gursevak (Learn Shudh Gurbani app) | Gursevak: Sehaj Paath Angs, joined | Gurbani Checker v6 fast (ਆਸਾ ਦੀ ਵਾਰ: V4, no v6 fast run) |
| ਜਾਪੁ, ਤ੍ਵਪ੍ਰਸਾਦਿ ਸ੍ਵਯੇ, ਚੌਪਈ, ਰਹਰਾਸਿ, ਕੀਰਤਨ ਸੋਹਿਲਾ | Gursevak (Learn Shudh Gurbani app) | Gursevak: Sundar Gutka, Bhagat Jaswant Singh Ji | Gurbani Checker v6 fast |
| ਦਸਮ ਗ੍ਰੰਥ (rest), ਵਾਰਾਂ ਭਾਈ ਗੁਰਦਾਸ, ਕਬਿੱਤ ਸਵੱਯੇ, ਭਾਈ ਨੰਦ ਲਾਲ ਜੀ, ਅਰਦਾਸ (2.5) | Shabad OS database 5.0.0-next.0 (MIT) | none yet | none (even spacing) |

Gursevak publishes no licence for its text; it is used exactly as it
stands (0.1). Angs 1 and 917 were checked word for word against
readgurbani.com on 13 Dec 2026. **A Bani holds all that its recording
sings** (checked start to end for all nine, 27 Dec 2026): from t97 ਕੀਰਤਨ ਸੋਹਿਲਾ
opens with the two saloks of its ਰੱਖਿਆ ਦੇ ਸਬਦ (Angs 1358 ॥੫੨॥ and 1355 ॥੧੮॥)
and ਸੁਖਮਨੀ ਸਾਹਿਬ with the ਗੁਰਦੇਵ salok (Ang 262), their words from Gursevak's own
Ang text. Sound that only runs on from or into a neighbouring Bani (a joined
Ang's first or last lines) is not part of it. **Shown in the app:** the default source
is named once, at the foot of the Library (with a link). A text from any
other source carries the source's name on its Library button. The Menu's
**Source** row (above Version) names the text, audio and timing sources of
what is being read, with a link to the text source; in a favourites folder
it names the sources of its lines' own Angs and Banis. The self-check
(11.4) confirms every text has one known source.

Not added, on purpose: Sarbloh Granth (Shabad OS holds only 78 lines of it)
and Sri Gur Pratap Suraj Granth (no open source with a licence). The app's
SGGS Banis that are not Nitnem (Shabad Hazare, Barah Maha, Bavan Akhri,
Sidh Gosht, Oankaar, Raamkali Sadd, Alahnian, Lavan, Salok Mahalla 9) are
places in the Gursevak Angs, not copies (2.5).

2.5 **Text-only works (from t48).** Texts Gursevak does not publish come
from the Shabad OS database (npm `@shabados/database` 5.0.0-next.0, MIT,
licence copied in `data/texts/LICENSE-shabados.md`), converted once by
`tools/texts/convert.py` into `data/texts/<work>/<n>.json`:
`{l: [line | {link: "jaap"}], g: [[lineIdx, title]]}`. Works (`js/texts.js`,
`WORKS`, generated from `tools/texts/texts.head.js`): ਦਸਮ ਗ੍ਰੰਥ by page
(`dg`, 1428 pages, its contents list and its Banis Akal Ustat, Tav Prasad
Doheray, Shabad Hazare Patshahi 10 and Chandi Di Vaar), ਵਾਰਾਂ ਭਾਈ ਗੁਰਦਾਸ
(`vbg`, 40 Vaars, long ones in parts), ਕਬਿੱਤ ਸਵੱਯੇ (`ks`), ਗੰਜ ਨਾਮਾ (`gn`),
ਦੀਵਾਨ-ਏ-ਗੋਯਾ (`dv`), ਜੋਤ ਬਿਗਾਸ (`jb`), ਜ਼ਿੰਦਗੀ ਨਾਮਾ (`zn`) and ਅਰਦਾਸ (`ardas`);
1526 units. A unit's key is `t:<work>:<n>`; its context is `text:<work>`,
which chains unit to unit like the Angs and keeps its own place (5).
*One source, no repeats:* the Dasam Granth panktis of ਜਾਪੁ ਸਾਹਿਬ,
ਤ੍ਵਪ੍ਰਸਾਦਿ ਸ੍ਵਯੇ and ਚੌਪਈ ਸਾਹਿਬ (matched by Shabad OS's Bani lists and by the
Gursevak text, runs of 5+ lines) are not shown from Shabad OS; each run is
one line, the Bani's name with "Open it with audio ›", which opens the
Gursevak Bani (pages 1–10 are only that link). *No audio:* these units have
no recording and no word timings; words are spaced evenly in time (4 s a
pankti) so Follow-along, the camera and History work, but Play says
"There's no recording of this text yet, so it's here to read." They can't be
saved to favourites or Review yet. Search covers them once its index is
rebuilt from this catalog (7.14). Self-check 2.5.
*ਅਰਦਾਸ opens with ਵਾਰ ਸ੍ਰੀ ਭਗਉਤੀ ਜੀ ਕੀ's first pauri* (from t107): Shabad OS's
own Ardas section begins after it, so `convert.py` puts its four headings and
six panktis (ੴ ਵਾਹਿਗੁਰੂ ਜੀ ਕੀ ਫ਼ਤਹ ॥ to ਸਭ ਥਾਈਂ ਹੋਇ ਸਹਾਇ ॥) before it, letter
for letter from the same database's Dasam Granth (page 119, which keeps
them), without the pauri's number ॥੧॥, as Ardas is printed.

## 3. The stream

3.1 One continuous scroll in **both directions**: the next and previous
items load as the reader nears either edge; the first item has the book
head (ornament, ਅੰਗ N, "Sri Guru Granth Sahib Ji · Ang N"), every later one a
hairline separator `ਅੰਗ N · Ang N`, with equal space above and below it.

3.2 **The pankti under the eye never moves** when content changes above it
(prepend, removal, relayout, font change): every such mutation measures a
reference line before and after and corrects the scroll in the same frame.
Browser scroll anchoring is off so it cannot fight this.

3.3 **Bounded:** at most 7 items stay in the stream; the farthest item on
the side away from the reader is removed (with 3.2). Lines are addressed by
(item, line index) only.

3.4 **Every line fits the screen.** The page is never wider than the screen
(`overflow-x: clip` on html and body): a wider page opens zoomed in on
phones, with the bars cut off. A verse number (॥੨॥੬੬॥੮੯॥) stays glued to
the word before it, so a ॥ never starts a line, but the glue gives way when
the pair doesn't fit (`overflow-wrap: anywhere` on the line), and a long
number may break after an inner ॥. The reading size is capped at (screen
width − 64 px) ÷ 6, because the widest word in Gurbani
(ਨਿਰਗੁਣਿਆਰਿਆ) is 5.9 em. The text-size steps run 20–77 px (20, 22, 24, 26,
29, 32, 36, 40, 44, 48, 53, 58, 64, 70, 77); a portrait phone tops out at its
cap (about 58 px at 412 px wide), landscape and wider screens go further. A
step always changes what is seen: steps the cap would swallow are passed
over, and at the cap A+ says it is the largest that fits (turn the phone for
bigger) instead of doing nothing. The self-check (11.4)
renders the stream at the largest text size, plus that worst word glued to
a long verse number, and fails if anything runs past the edge.

## 4. Audio

4.1 **Seeks are true to the dataset.** Each audio file is fetched whole
(≈1 MB per Ang) and given to the browser's own media element through Media
Source Extensions, unchanged. The browser indexes every mp3 frame, so a
seek lands on the frame grid, and the app aligns that grid to the dataset's
timeline (`timestampOffset` = −(encoder delay + 14 samples), read from the
file's LAME/Lavc header). A seek starts **one frame before the frame that
holds the word**: an mp3 frame can borrow bits from the one before it, so
the first frame after a seek may not decode, and that frame must be the
pre-roll, never the word. Playback therefore begins 26–52 ms before the
word, never after it, and the clock reads true. The native element keeps
pitch natural at every speed, plays with the screen locked and drives the
media notification. No decoding, no WAV, ~1 MB held per segment.

Measured in Chromium (heard audio cross-correlated with the decoded
reference the dataset is timed against), at 8 points per file: Angs 2, 900
and 1400, Japji, Rehraas, Anand, Chaupai, Sukhmani and Jaap all within
1 ms. Kirtan Sohila is one frame (27 ms) late in some regions of its file:
the bitstream itself is clean, so this is Chromium's frame index disagreeing
by one frame with the reference decoder there; accepted (≤ 1 frame).
For comparison, a plain streamed seek on the variable-bitrate Ang mp3s
lands 70–500 ms off.

4.2 A Bani with several segments is one virtual track: positions are global
seconds; crossing a segment boundary swaps the element's source (the cut
sits in a silence). The current, next and one spare file are held (~3 MB).
A segment may be a **clip** of its file (`from` = offset into the file, ends
after `dur`): a favourites folder is clips end to end (§12). The next clip of
the same file is a jump inside the loaded source, with no reload. A clip's
end is watched on the frame tick, on `timeupdate`, and by a timer armed for
the exact end, so it holds with the screen off (no frames then).

4.3 The next segment/item is fetched ahead when playback is within 45 s of
the end, so rollover is a source swap, not a download.

4.4 Fallbacks. Where MSE can't take mp3 (or an append fails, after which
the app stops trying MSE): decode the file once to PCM and play it as a WAV
blob (sample-exact; built in a worker; two held). Where decoding fails too:
stream the mp3 directly (approximate seeks). If play is pressed before the
source is ready, play waits for it up to 2.5 s, then streams. The
self-check names the path a device uses.

4.5 **Speed ladders**, one per mode, never mixed: Normal 0.75–2× in quarter
steps (0.75 · 1 · 1.25 · 1.5 · 1.75 · 2); Advanced 1–4×, quarter steps to 2×
and half steps beyond (1 · 1.25 · 1.5 · 1.75 · 2 · 2.5 · 3 · 3.5 · 4), where a
quarter is barely heard. **Switching mode never changes the speed**: it only
changes which speeds the next change can pick. A speed off the new ladder
stays (and stays listed in the picker) until changed; the speed button then
steps to the first speed above it, wrapping to the bottom. A saved speed
from an older build (2.25×) goes to the nearest step of either ladder. The
rate lives in one variable. One function sets an element's speed: it asserts pitch
preservation and sets both `defaultPlaybackRate` and `playbackRate` (a new
source resets `playbackRate` to the default). It runs at construction, after
every source change, on metadata, play and "playing"; a rate the element
reports but the app did not ask for is corrected.

Once playback is running ("playing"), the speed is changed again: 1× for
60 ms, then the chosen speed. On Kiwi (Android), starting with 1.5× already
set raised the pitch, while changing the speed during playback kept it
natural; this makes every start the case that works. A tapped measurement
can't settle this one (routing the element through Web Audio to measure it
changes the path: the measured pitch passed on the same phone that heard it
raised), so the self-check (11.4) also offers a listening test.

4.6 Triple-tap a word: hear it and the next few words one notch slower
(1× when faster, else 0.75× / 0.5×), then the speed returns. The audio starts
two words before the tapped one; if that is less than 2 s early, three
words before, and so on, one word more until it is at least 2 s (from t68).
It counts back through anything, titles and earlier panktis included.
The lead-in moves nothing: the active line and the camera stay on the
tapped pankti while the earlier words play (a pause there keeps it too), and
follow from the tapped word on (from t69). The
tapped pankti is still the one marked (and the one Review gets).

4.7 Media Session: title = the Paath / Bani / ਅੰਗ N, artist = the pankti,
artwork = the ੴ mark; play/pause/±5 s/previous/next section/seek.
**The screen stays on whenever the reader is on screen** (Wake Lock): playing
or paused, following or reading by hand, in any section. The browser drops
it while the page is hidden; it is taken again on return (and on the next
touch, where a browser only grants it inside a gesture).

4.8 **Paused, the player waits at the head.** The seek bar and the paused
highlight show where Play will start. When reading by hand moves the head
(5.2) the audio is re-parked there only when the player is on screen,
then or the next time the bars come up; until then nothing is sought or
fetched. Play starts at the head either way.

## 5. Your place

5.1 **Contexts.** `free` (free Ang reading), `bani:<id>` (each Bani keeps
its own place), `paath:<id>` (each Sehaj Paath, Angs only). Exactly one is
active.

5.2 **The head** is a context's last focus pankti `{mode, item, idx, start,
t, ts, pv}`. Only these move it: playback following the audio, Follow me
following the reader (13.6), reading by hand (below), a seek, a
double-tap, a deliberate landing, assign-to-Paath, Undo/Redo, sync. Play
resumes at the head.
**Reading by hand** is when no audio is playing and Follow me is off. Then
the head follows the reading: once a scroll by the hand has come to rest
(the same rest that saves view memory, 5.4), the line at the **reading
spot**, a third of the way down the screen (from t53; the top of the reading
zone before), becomes the head and its line lights up (5.8); nothing glides
or flashes. The reading spot is only for this: view memory (5.4), History
(14.3) and rotation (9.5) keep the top of the reading zone. A fling does nothing until it has come to
rest. So that a short pause is never left behind, the line is also taken at
once, with the same one lookup, on Recenter, on Play, when the player is
shown (not while the page is still moving), when Search opens, before a jump
is recorded (5.5) and when the app is hidden. A place that arrives by sync
is not overwritten by a scroll made before it, nor by reading by hand while
"Your latest place" is offered (9 s), so Go there (8.4) still goes there. It costs one lookup per rest,
reusing view memory's, and nothing per scroll frame. While
audio plays or Follow me listens, scrolling never moves the head: they keep
their own tracking (6.3, 13.6). Pausing or stopping Follow me leaves the
head where they put it until the hand next moves the page. A Sehaj Paath's
place therefore advances as it is read by hand.

5.3 **Landing:** stepping to an Ang (chevrons, Go to Ang, steppers) puts the
head on that Ang's first line and places it in the focus band; returning to
the Ang that already holds the head changes nothing. A search result lands
on its own pankti.

5.4 **View memory (this device):** while browsing by hand, the line at the
focus band and its offset are remembered per context, so a refresh returns
to the same screen. Following playback clears it.

5.5 **Undo/Redo:** every deliberate jump records the line left behind;
three per context, on this device only, never synced. Their buttons are on
the island, beside Recenter (7.4). Undo and Redo land on a line the reader
jumped from or to, where Recenter is no longer needed, so **walking the
jumps** is a reason for the island on its own: after an Undo or Redo the
island is called and both buttons stay (each while it has a jump to take),
back and forth, until the next deliberate jump, which also clears Redo. Keys: Ctrl/⌘+Z, Ctrl/⌘+Shift+Z, Ctrl+Y.
**A far move by hand is a jump.** Reading by hand (5.2), when a scroll comes
to rest more than two screens from the head, measured from the reading spot (a hard fling), or the head's
line is no longer in the stream, the line left behind goes on Undo like any
deliberate jump, and the island is called so Undo shows (7.4). The active line
still follows the reading; Undo brings back the old one and Redo returns.
It is one measure, made at rest only.

5.6 Settings (text size, speed, layout, appearance, highlight, auto-scroll,
advanced, Review's order) persist per device and never sync.

5.7 **Your place survives the browser being killed.** Every change to the
contexts, heads and Paath list is written to IndexedDB (within ~0.1 s, and
at once when the page is hidden) as well as to localStorage. localStorage is
only a fast mirror: Chromium commits it to disk lazily, so closing the
browser from the app switcher can lose the last minute of it. Each write
carries a revision number; at boot the newer record wins and repairs the
other.

5.8 **Reading by hand, seen.** No band or marker is drawn at the reading
spot (one was, in t51, and was removed in t52: the lit line is enough). The
head's line wears a line highlight when the follow-along highlight (7.5) is
on (Sentence or Word); with it Off nothing is lit while reading by hand. It
replaces the audio's sentence and word highlight while reading by hand;
those return, as the setting says, with audio and Follow me (13.5).
**It waits for a touch** (from t64): once the hand scrolls, the highlight
goes away and stays away, at rest too, while the head goes on being tracked
underneath (5.2); a tap that brings up the bars or the quick cluster (7.1,
7.2) lights the active line again, wherever it now is. Pausing the audio or
stopping Follow me starts lit, until the next scroll. It is repainted only
when the head, the mode, the stream or that touch changes it; no
IntersectionObserver, nothing per frame.

5.9 **Verses added to a Bani or a text never move a saved place** (from t97; ਅਰਦਾਸ in t107). A saved
place is a pankti's number, so when missing text is added at a Bani's start,
places saved before it go on by as many panktis (`js/moved.js`, `MOVED`): the
Bani's own place, folders and Review, History's sessions, and a place offered
from another device. Each is judged by what it holds, never by a date: the
words it was saved with (or, for a History session, the Bani's old pankti
count), so it moves once whatever device or build wrote it. Search's index,
Search by meaning's panktis and ReadGurbani's meaning map are rebuilt with the text.

## 6. The camera

6.1 **Focus band:** a band of the screen, top at 26% (portrait), 18% (short
landscape), 24% (desktop), holding 2–4 whole lines from the measured line
height. Re-derived whenever width, height or line height changes.

6.2 **Glides while following** (one at a time, time-normalised easing):
G1 — the spoken pankti changes: glide its first row to the band top
(skipped in paragraph flow when the new pankti starts on the previous one's
row). A double or triple tap (from t88) glides the tapped word's own row to
the band top instead, whether audio was playing or not; the sound starts a
frame or two before the word (4.1), often still in the pankti before, and
until the word is reached neither the head nor the page moves. G2 — within a pankti, when the spoken word's row reaches the band
bottom: shift by exactly that much, once per row. G0 — on a fresh load
(open, a seek to another file, a land): place without a glide. Audio that
runs on by itself — into its next segment, its next clip (a favourites
folder moving to another Ang's file), the next Ang, or a folder looping to
its top — is never a fresh load: the page glides on with it (G1).

6.3 **The reader's hand wins:** any scroll gesture holds auto-scroll, and
nothing pulls the page back while the hand is on it — finger down, wheel
turning, or momentum still running. Once the page has been still for 1.2 s
the hold decides: if the spoken line is **still on screen** the reader only
glanced away, so the page glides back and follows again; if it has **left
the screen**, the hold stays (no timeout) and Recenter brings it back. Play,
a double-tap and an item change also end the hold.

6.4 **Recenter** is needed when the head is out of the band, and lands it
in one tap, gliding when near. Its button is on the island (7.4). **Reading
by hand it is never shown**: the head is the line being read (5.2). It is
for listening (6.3) and Follow me (13.6).

6.5 **Layout changes are non-events:** rotation, font size, layout switch
and webfont arrival re-place the active line (or the reader's own line
while browsing by hand) at the band top, re-checked once fonts settle.

## 7. Interface (the look is the stylesheet; this is the behaviour)

7.1 **Bars** (top + player) hide on forward scroll and ~3 s after play
starts; they return on a real gesture. The UI appears only when called.
One visibility model covers everything floating (bars, Ang unit, quick
cluster, island): a tap on the page toggles it, a forward scroll puts the
bars away, playback hides it by itself (bars after 3 s, the island 1.5 s
later), and a double-tap goes immersive at once (7.2). It is class flips and
timers only, nothing that measures layout, so it never costs a frame.
(Line fitting, once here, is 3.4.)

7.2 **Tap model:** 1 tap = soft feedback + toggles the chrome, except a
tap on a word while reading by hand (5.2) or with Follow me on (13.11): that
plays the word alone at 1× and marks it in Review (12.9), and the chrome
stays as it is (a tap on a verse marker with no time of its own, 2.1a, or a tap beside the words, between lines or in the margin, still
toggles it) (from t75); 2 taps = play
from that word and, with auto-scroll on, go immersive at once (bars,
cluster and island away; not at the bars' timer or the next glide); with
auto-scroll off the bars hide on their 3 s timer; 3 taps = slow preview (4.6).
The **marking tap** also puts that pankti in Review (12.9): the third tap
while listening (audio playing, auto-scroll on), the second while reading by
hand (audio paused, or auto-scroll off). During immersive playback one
tap raises the **quick cluster** (shabad jumps, play, speed, text size, search,
Gurbani font, appearance, vishraam colours, fullscreen, bars) for 5 s: separate small orbs (40 px, 6 px
apart) at the edge, with a little more air between groups (previous shabad · play · next shabad · speed |
text size · font | search · appearance · vishraam · full screen | bars), a column on phones
and a row in short landscape. A new quick control is another orb in a group
(or starts one), at the same size.
**Double and triple taps belong to the reader, never to the browser:**
- `touch-action: manipulation` on the page, so no browser turns a double-tap
  into a zoom (Chromium browsers such as Kiwi otherwise do after a pinch, or
  with "force enable zoom"); pinch-zoom stays available.
- Inside a tap run the browser may not start a text selection (phones select
  a word or paragraph on repeated taps, desktops on double/triple click). A
  long press outside a run still selects text to copy.
- A tap continues the run when it comes within 400 ms of the last one and
  within 36 px of where the run began, even if it drifts onto the next line or
  between words; the run plays from the word of its first tap.
- The self-check (11.4) verifies all three.

7.3 **Ang unit:** the floating ਅੰਗ pill with ‹ › chevrons; tapping the pill
opens Go to Ang (number + −1/+1). It flashes on every arrival.

7.4 **Island:** the one row of floating controls, above the player. Every
button on it is listed here, with when it is present:

| Button | Present when |
|---|---|
| Undo jump | there is a jump to undo, and Recenter is, the reader is walking the jumps (5.5), or the reader is reading by hand (5.2, where there is no Recenter); never while Follow me is on |
| Sehaj Paath (book) | always; opens the Paath switcher (7.4a) |
| **Recenter** | the head is out of the band while listening or with Follow me on (6.4), never reading by hand; while Follow me is on, the head is the line it last heard (13.6) |
| Save (bookmark) | outside a folder |
| Loop | inside a folder (Review too), once its audio has started (12.6) |
| Follow me (mic) | the browser can listen (13.1); while on it is the Listening pill with ✕ |
| Redo jump | there is a jump to redo, and Recenter is or the reader is walking the jumps (5.5); never while Follow me is on |

Recenter is a small text pill (no arrow); the icon buttons are circles of
the same 36 px height, so the row reads as one set. A button that isn't
present **folds**: no width, its gap given back, so its neighbours glide
together; it is never `hidden`, and a new island button joins the same
presence table in ui.js. The self-check fails if any island button is hidden
instead of folded.

**Save this pankti** (the bookmark): the pankti (the spoken one, else the one
at the top of the reading zone), the Sehaj Paaths (make it a Paath's resume
point; Ang panktis only; the notice "<Paath> set to ਅੰਗ N" offers Go there
(opens that Paath at the pankti: setting a Paath's place clears the screen
it remembers, 5.4, so it opens at the new pankti, not where it was left) and Undo,
which puts back the place it replaced — Ang 1 for a Paath never begun —
stamped as the newest place so it syncs like any other), and below them the
favourites folders (12.3).

**When it shows.** It is chrome like the bars (7.1): on screen while the bars
are, or while **called**. It is called when Recenter first becomes needed
(the spoken line leaves the band), when reading by hand moves far (5.5),
when the chrome is raised, and when the reader touches it; the call lapses 4.5 s later (1.5 s after the bars' own
auto-hide). So reading by hand away from the spoken line shows Recenter once,
then lets the page be; a tap brings it back, and a tap that puts the chrome
away takes it too. Hidden behind any sheet and the quick cluster; always on
while there is no place yet, and always on while Follow me is on (13.1). The self-check (11.4) drives this rule.

**It comes and goes as one.** When the island hides, every button fades with
it and the folds settle only after the fade; while it stays, buttons fold in
or out in place; when it arrives, they are already in place under the
fade-in. Nothing on it ever leaves ahead of the rest.

7.4a **The Paath switcher** (the island's book) stays a Sehaj Paath picker,
small and quick, with the Library's doors at hand (from t55). On top, a dock
of four small tiles in one row: **Favourites**, **History**, **Review** (its
count in the corner) and **Library**; each opens that place and closes the
popup. Below, the Paath list as before (Default, the Paaths, New Sehaj
Paath). At the foot, **ਨਿਤਨੇਮ · Nitnem**: the Nitnem Banis as one row of
chips that scrolls sideways, the open one marked. Nothing else is added (no
Go to Ang, no More Banis and Granths: those are in the Library), so it never
becomes a long list to scroll. Favourites or History opened from the dock
close on Back (7.13), back to the reading; opened from the Library they go
back to it.

7.5 **Menu:** Display (text size, layout Lines / Paragraph / Print per size
class, paragraph header style, appearance + night falloff), Reading
(follow-along Off / Sentence / Word, auto-scroll, advanced), Account
(Google sign-in for sync). **Library:** three buttons on top —
**Favourites** (opens the folder list, §12.2), **History** (14.6) and
**Review** (12.9) — then Go to Ang, Nitnem Banis, Sehaj
Paaths (switch, rename, add, Default free reading), **More Banis and
Granths** (folded: the SGGS Banis of 2.4 as places in the Angs; ਦਸਮ ਗ੍ਰੰਥ
with Read page N, where you left off, its Banis and contents; then the other
works of 2.5, with a note that they are text only), and at its foot the
default text source (2.4). Review opens the Review
folder (12.9); its note counts what is in it. History's note is today's
reading time once it reaches a minute, else how many sessions are kept, else
"Empty".

7.5d **Paragraphs.** In Paragraph layout every verse is its own paragraph:
one ends at each verse end (॥੧॥), at each ਰਹਾਉ, and before a title. A run of
titles (the ਰਾਗੁ and ਮਹਲਾ line, its ੴ under it) stays together with the verse it
opens, a row each, with only the room the ੴ needs between them. Never a gap after an Ang's last line: the Ang edge is the gap. A verse
that runs over an Ang edge goes on after it. (Until t93 a verse end counted
only after five panktis, so short verses ran together.)

7.5a **Closing a sheet** (Menu, Library, Search): ✕, Escape, its own top-bar
button again, or **any press outside it**, on every screen. On a phone the
dimmed backdrop takes that press; on a wide screen the sheet is a panel docked
at the right with no dim and the reading live beside it, and a press anywhere
outside the panel closes it the same way (the press still acts where it
lands). A popup or notice the sheet raised counts as part of it.

7.5b **Notices** (the card at the top; several stack, 7.5c): a message, its actions, and × to
dismiss. Every action is the same gold pill, side by side (the folder peek's
Open wears it too); the message itself is never a button. **A notice about a change made somewhere other
than where the reader is looking always offers the way there**, first:
"Go there" for a place (a Paath set to a pankti, your latest place from
another device), "Open" for a list (a save to a folder or Review, which opens
the folder peek, 12.10). Undo, or Remove, comes after it, nearest the ×.
A notice about something removed offers only Undo (there is nowhere left to
go). Every notice is built by one function with this shape, so a new notice
cannot leave the way there out by accident.

7.5c **Notices stack.** A notice never covers or wipes out the one before it.
The newest comes in on top and the ones already showing move down below it,
up to **3** on screen. Each closes on its own timer, counted from when it
appeared, so a new one never cuts an older one short; × or one of its
actions closes only that one, and the rest slide up into its place. When a
fourth arrives, the one that gives way is the oldest that offers no Undo and
would close by itself; only if all three offer Undo (or stay until dismissed,
like "A new version is ready") does the oldest go. A notice that reports on
one ongoing thing (a download's progress, your latest place, a new version)
is shown again in place: its text updates and its timer restarts, rather
than stacking copies. The self-check (11.4) drives the stack.

7.6 **Search:** type English or ਪੰਜਾਬੀ, or recite into the mic; results show
where each pankti lives; a hit opens it as free reading. The matcher files
in `vendor/` are never edited. One tap keeps the mic on (it pulses) through
silence: each time the speech service ends its session the mic reopens, the
same way as Follow me's (13.9). It turns off when a recited line finds a
real match (top score 0.6 or more, not just best guesses; so the results
stay still to tap), when it is tapped again, when
Search closes, after 60 s with nothing heard, or after 5 failed reopens in
a row; a recited line with only guesses leaves it listening. Search has two
kinds, chosen at its top: **Words** (this rule) and **Meaning** (7.14).

7.7 **Appearance:** Day / Auto / Night (with three levels, 7.7a). Night is true black, the ink
washed down to the least light that still reads. Text and icons standing on
the gold (the chosen option, Play, Go, Retry, a notice's button) take the
colour that theme gives them: white on the deep gold of the light themes,
near-black on the light gold of dark Auto, black at Night. It follows the
theme in use, not the phone's own light/dark setting. **Dim outside focus**
(Night only): Off (the default), Partial (a veil below the focus band) or
Full (the same veil above the band too, as deep). Vishraams at night have
no hues of their own: they are **shades of the ink**, gentle steps of ~3 L*
around it (L* 22), each keeping the ink's warmth in proportion to its
lightness (the lifted ones lean a touch toward the amber accent) — small `.`
sinks a step (`#302d26`, L* 19), medium `,` lifts one (`#403b31`, L* 25),
large `;` lifts two (`#494136`, L* 28). The page stays one warm tone; the
spoken word is the one bright thing.

7.7a **Night's brightness** (from t77). Night has three levels, for rooms
from fully dark to dim: **Dim** (the default, as above, ink L* 22),
**Brighter** (ink about L* 36) and **Brightest** (about L* 52). All three
are true black with the same warm ink; the vishraam shades keep their steps,
scaled with the ink, and the accent lifts a little with each level so the
spoken word stays the brightest thing. Chosen in Menu → Display (Night
brightness, shown with Night) or by the theme button, top bar and quick
cluster alike, which steps **Night → Night brighter → Night brightest →
Auto → Day → Night** (coming back to Night always starts at Dim); at Night
the moon carries one, two or three small dots for the level. A setting on
this device (`nightlift-v1`), applied before the first paint like the theme.

7.8 **Layouts:** phone portrait = top bar + bottom player; phone landscape
= slim side rails; ≥1024 px = right rail + centred player card. Desktop
pointer: hover states, keyboard (Space play, Ctrl/⌘+Z).

7.9 **Full screen** comes with the gesture that starts reading along — a
double-tap on a word, or Play — with auto-scroll on, on a touch device. It is
requested inside that tap (where browsers allow it), never later on a timer.
Once the reader leaves full screen themselves it is not reasserted that
session; the quick cluster's button still toggles it. The top bar carries a
Full screen button too, in landscape and in portrait wherever the strip is
340 px or wider (after Menu, Search, Appearance; the title gives way first).
A browser without full screen (iPhone Safari) shows neither button.

7.10 **Lean full screen:** once full screen is entered (by any button or by
reading along), the reader goes lean. A tap only raises or puts away the quick
cluster, together with the Ang unit and the island (so Recenter is one tap
away; on a landscape phone the island rises above the cluster's row). Nothing else comes up by itself: no bars or
island on scroll, pause, stop or arrival. The Ang pill is the island's size
(the height of Recenter). The cluster's last button, controls, is a little
larger than the rest, centred on the column's line, and anchors the bottom
line, which sits a little above the screen's edge. With the bars away, the
island's centre is level with it on every device (cluster up or not, so the
island never jumps); its place comes from the shared control sizes and the
bottom line, not from per-device numbers. On
a landscape phone, where the cluster is a row along the bottom, the island
rises above that row. The one exception is crossing into
another Ang or bani while reading by hand: the Ang unit drops in briefly to
say where you are, as it does outside full screen. The cluster's controls button
(sliders) brings the bars back and ends lean; leaving full screen does not.

7.11 **Control size follows the screen:** on a touch screen every control
(top bar, player, quick cluster, island, Ang unit) is scaled by the screen's
shorter side: 1x at 360 px, growing to at most 1.2x (about 1.14x at 412 px).
A phone whose display settings report more pixels does not get smaller
buttons. A mouse-driven screen stays at 1x.

7.12 **Shabad jumps in the player:** previous and next shabad sit either
side of the ±5 s buttons. Wide screens and landscape phones always carry
them; a portrait phone carries them whenever the whole button row (speed,
jumps, ±5 s, play, auto-scroll) still fits on one line at its control size
(7.11), and drops them, never the other buttons, when it does not.

7.13 **Back.** Leaving a reading context for another — a Sehaj Paath left for
Review or a folder, a pankti opened from the folder peek or a search (free
reading), a Bani, another Paath — leaves a way back. The phone's own Back
(Android, a browser's back) takes it. (The island's Back pill, ‹ and the
name of where it goes, was removed in t48.3: it asked for a tap for nothing;
Undo walks jumps within a context, and the Library opens any other.) Back re-enters that context at the screen it was
left on (its view memory, 5.4); its head is untouched. The way back is a
stack, newest first: Paath → Review → a pankti, then Back, Back, is the
Paath again. It never loops: coming to a context that is already on the
stack (by Back or by hand) takes the stack back to below it, so Paath →
Review → Paath leaves nothing to go back to. An open sheet or popup is on
top of the stack: Back closes it first (Favourites or History opened from the
Library go back to it; opened from the Paath switcher's dock, 7.4a, they close). With nothing left, Back leaves the app as it always did: the
browser history holds one entry of the app's own, only while there is
somewhere to go back to. The way back lasts the session (a reload keeps it),
on this device only, never synced. The self-check (11.4) walks the stack.

7.14 **Search by meaning** (from t47). Search's top switch is Words |
Meaning (the choice is kept on the device). In Meaning you describe a pankti
in English, in your own words ("I came to dwell with the saints only because
it was the Lord's doing"), and the panktis closest in meaning come back,
best first, up to 10: the pankti, its English meaning, and where it lives
(an SGGS line that is also in a Bani says "also in" it). A tap opens it
like a search hit (7.6). The other half of a tuk already shown is folded
into it. The mic is hidden (it listens in Punjabi). Typing searches after a
0.7 s pause, or on Enter. The foot of the list names the translations.
*How:* the sentence model BAAI bge-small-en-v1.5 (MIT) runs on the device in
plain JavaScript (`js/meaningmodel.js`, int8 weights) inside a worker
(`js/meaningworker.js`), so the page never stalls (0.2). It turns the query
(with bge's query instruction in front) into a meaning vector; every pankti
has one precomputed from its English translations (Sant Singh Khalsa's and
Manmohan Singh's averaged for Sri Guru Granth Sahib Ji, Kohli's for the
Dasam Banis), projected to 192 numbers and stored as int8; the score is
their dot product. Files: `meaning/` (`index.json` first; the model and the
vectors, ~45 MB, hashed names; `docs/<n>.json`, 500 panktis each, fetched
only for the results shown). *Download:* the first time Meaning is chosen on
a device it says what it needs and waits for a tap ("Download meaning
search (45 MB, once)"); the model and vectors are then kept in IndexedDB
(`gurbani-meaning`), not re-downloaded until the index is rebuilt (a new
file name); older files are deleted. *Sources:* the translations come from
the Shabad OS database, matched to the app's own text (2.4, the Gurmukhi
shown is always Gursevak's). The English shown is one translation per text
(Sant Singh Khalsa, or Kohli for Dasam); Manmohan Singh's only helps the
search find matches and is never shown. *Rebuild:* `tools/meaning/`
(its README); the index covers whatever the reader files hold, so a new Bani
needs a rebuild. *Quality* (80 test queries in `tools/meaning/queries.py`,
own paraphrases and well-known teachings): the target pankti is first for
62% of them, in the top 5 for 84%, in the top 20 for 92%. The self-check
(11.4) checks the index, the tokenizer and the places results point to,
and runs one query where the model is already on the device.


## 8. Sync (optional, Google sign-in)

8.1 One Firestore doc per user, `progress/{uid}`, shared with the Nitnem
Tracker (merge writes only). Synced: the Paath list and each Paath's head,
free reading's head, the favourites folders and each folder's head, and
(from t48.5) the History's sessions (8.7), and (from t78) the
reading last used on any device (8.8). Not synced: each Bani's own place,
settings, view memory, undo history.

8.2 Fields (compatible with earlier Reader builds): `rec_paaths`
`{"list":[{id,name}]}`, `rec_ctx_<id>` `{"glf":head}`, `rec_free`
`{"glf":head}`, `rec_favs` `{"folders":[{id,name,used,loop,items}]}`,
`rec_fctx_<id>` `{"glf":head}`, each with `<f>_at` (server time) and
`<f>_by` (device id).

8.3 **Merge:** the Paath list and the favourites folders apply when their
server stamp is newer than the last one seen and another device wrote it
(last writer wins: two devices editing folders offline at once keep the later
edit). A head applies when it is newer
in reading time (`ts`) than the local one, **whichever device wrote it —
this one included**, so a place this device pushed but then lost locally
comes back. A reading opened for the first time starts at its first pankti
with the oldest possible time (from t78), so a new device never puts Ang 1
over a place read elsewhere. A local head that is newer is republished. The device that is
playing that context keeps its own place.

8.4 **Applying never moves the screen:** if the active context's place moved,
one notice says so ("Your latest place · ਅੰਗ N") with "Go there" (Recenter).
From t48.5 Go there always offers the way back, on any screen: the pankti the
reader was looking at (the top of the reading zone) is noted as a jump
(5.5), and the move is followed by a notice "Moved to your latest place" with
**Undo**, which returns there. Already on that pankti, nothing is noted and no
Undo is offered. The island keeps its Undo too (from t48.6), as after an
Undo or Redo walk (5.5, 7.4), until the next deliberate jump. (Before, the way back was only the island's Undo, which a
wide screen with the bars down did not show.)

8.5 **Write cadence:** a change is pushed ~1.5 s after a deliberate move
(jump, assign, rename, add); while playing or reading by hand (5.2), at
most once a minute; always on pause and when the app is hidden. One write in flight; failures retry.

8.6 The Firebase SDK loads only for a device that has signed in before, or
when Sign in is tapped. A device that was signed in shows its account and
"Connecting…" until Google answers (from t87), never "Sign in" for a moment
first; if the SDK could not load, it tries again when the device is online.

8.7 **History** (from t48.5). Each History session, **the one under way
included** (from t87), is one field,
`hist_<sessionId>`, holding the session as JSON with `w` (when it was last
written: sealed or restored), or `{"del":t}` once removed (Remove, Clear
history). Session ids carry 3 letters of the device, so two devices never
make the same id. **Merge:** per id, the newer record (`w`, or the removal
time) wins; nothing is summed, so a record applied twice changes nothing and
the readings of several devices come together without duplicates or losses.
A removal reaches the other devices; an Undo of it (newer) brings the session
back everywhere. Each device offers its newest 200 sessions; a session no
device keeps any more, and a removal older than 120 days, leaves the doc.
The session under way goes up as it stands with every push the reading
already makes (8.5), and at once when the app is hidden; it adds no pushes of
its own. It goes up once it is worth
keeping (14.2): a session ends only after 10 quiet minutes with the app open,
so a phone locked after a Bani used to keep it to itself until opened again.
Its later copies, and the finished session, are newer (`w`) and replace it.
The device reading it ignores its own copy coming back; if it ends up not
kept, it leaves a removal. These fields carry no `_at`/`_by`. A change is pushed ~3 s after a session is
sealed, removed or restored, and with every other push. Signed out, History
works on the device as before, and what was read offline goes up at the next
sign-in or reconnect.

8.8 **Pick up where another device left off** (from t78). `rec_last`
`{ctx, glf:head, ts, dev}` (with `_at`, `_by` as in 8.2) is the reading last
used, on whichever device: Default, a Sehaj Paath, a Bani, a folder or a
text, read by hand, listened to or followed. Only the reader's own moves
write it: opening the app, a place arriving by sync and a rebuilt folder do
not. When the app is opened, or comes back to the screen, the cloud's record
is read before this device's is pushed. If another device wrote it and it is
the later one, a card offers it for 20 s, wider than a plain notice (from
t79): **You were here**, the section (the Bani, the Paath and its Ang, the
folder), the active pankti in full (three rows at most; its first words
until its page has loaded), the device and how long ago ("On Pixel 6, Chrome
· 5 min ago"; "Another Pixel 6, Chrome" when it goes by the same name as this
one), and
**Go there**, which opens that reading at that
pankti, followed by "Moved to …" with **Undo** back to the reading and screen
left. Nothing moves unless Go there is tapped.
- Later: if this device's own last activity is already in the cloud, any
  write by another device since is later, whatever the clocks say; if not
  (read offline), the later time wins.
- Not offered: while audio plays or Follow me is on here; when the screen is
  already within 3 panktis of it; for a Paath or folder this device does not
  have; twice for the same activity without the app being reloaded.
- It takes the place of "Your latest place" (8.4) when both would show.
- The device's name (from t80) is what its browser tells: the phone's model
  on Android where given (Chromium browsers; a Samsung by its model code),
  else the kind (iPhone, iPad, Android phone, Mac, Windows PC, …), then the
  browser (Chrome, Brave, Safari, Edge, Firefox, Samsung Internet, Opera). It
  goes only into the reader's own sync record.
- Two devices open at once do not notify each other; the check is on opening.

## 9. Performance budget

9.1 Startup downloads only the app, the fonts and the one item on screen.
Firebase (8.6), search (loaded on first open), Search by meaning (loaded
when Meaning is chosen, downloaded once after a tap, 7.14), the Cracker
aligner (loaded when Follow me is first tapped, 13.8) and audio (fetched once the page is
idle, or on play) stay out of the first paint.

9.2 While playing, per-frame work happens only when the spoken word
changes; the seek bar repaints at the media element's own ~4 Hz.

9.3 Scroll handling is O(items in the stream), and 3.3 bounds that. Per
scroll frame nothing is written to the page unless it changed, and the line
height is measured once per layout (resize, setting, font load), not per
frame.

9.4 Memory: audio is held compressed (~1 MB per Ang, three files). Only the
PCM fallback holds decoded audio (two, ~18 MB each).

9.5 The page never moves under the reader's hand. While it is scrolling, the
only thing the app does is append below. Loading the item above and removing
far items both need a corrective scroll, so they wait until the scroll has
been still for 160 ms. The one exception is prepending when the reader is
within a quarter screen of the top. A resize that only changes the height (a
phone's address bar sliding, the keyboard) re-places nothing. A width or
layout change keeps the line the reader sees at the top of the reading zone.
That line is the one read when the page last came to rest, before the resize:
by the time a rotation is reported the lines have already re-wrapped, so a
place read then would be another line (rotating there and back returns to
the same pankti).
It keeps the spoken line only when the page is following the audio. Delayed
re-placements stop as soon as the reader's hand moves.

## 10. Removed on purpose

Book mode (to be rebuilt), screens-on-a-Paath presence and remote stop,
per-account parked datasets, the in-app log viewer, pixel-exact restore,
the WebAudio buffer engine and pitch stretcher, the offline service worker.
`sw.js` is now network-only (11.5): it caches nothing.

## 11. Build & deploy

11.1 No build step. `python3 stamp.py <token>` writes the token into every
import (`?v=<token>`) so phones never mix old and new files. Run it before
every push. An open app checks the token on focus (at most every 10 min) and
offers "A new version is ready · Refresh" (one top card: its text wraps, its buttons never shrink). The Menu ends with a
Version row: the build token, a refresh button beside it that pulls the
latest build (the same reload as the notice's Refresh), and the audio
path this device uses (after the Follow me log row, 13.10, when there
is a log).

11.2 After changing Checker data, run `pipeline/build_reader_data.py` and
then `pipeline/build_reader_v6fast.py` in the Checker repo and commit
`reader/` and `reader-v6fast/` with them.

11.3 Local development: served from `localhost`, the app reads data from
`/_gc` — a symlink to a Checker checkout — so data changes can be tried
before they are pushed.

11.3a The text-only works (2.5) live in this repo, not the Checker:
`python3 -I tools/texts/convert.py <master.sqlite> .` rebuilds `data/texts/`
and `js/texts.js` from the Shabad OS database and the Checker's Bani files
(for the Jaap, Tav Prasad and Chaupai links); it takes a few seconds.

11.5 Installing: the app is a complete installable web app. The manifest
gives its name ("Gurbani Reader", "Gurbani" under the icon), id, start and
scope, standalone display, theme colours, icons (plain and maskable, 192 and
512) and phone and wide screenshots, so Chrome shows its full install sheet.
`sw.js` is a network-only worker: pages always come from the network,
nothing is cached, and on activation it clears caches left by old builds;
it exists so every browser recognises the app as installable. When the
browser offers installing (`beforeinstallprompt`, kept by a head script so
it is never missed), the Menu opens with "Install the app", which brings up
the browser's own install sheet. On an iPhone or iPad (Safari has no such
offer) the row is "Add to Home Screen" and explains Share → Add to Home
Screen. The row is gone once installed and inside the installed app.

11.4 Self-check: open the app with `?selftest` to run the built-in checks.
Each is named by the rule it guards: 1.3, 1.5, 2.1, 2.1a, 2.1b, 2.4, 2.5, 3.3, 3.4, 4.1 (audio
path), 4.7, 5.2, 5.7, 5.8, 5.9, 7.2, 7.4, 7.5c, 7.5d, 7.13, 7.14, 12.1, 12.7, 12.9, 12.11, 13, 13.3, 13.12, 14, 8.4, 14.5.
A self-check run is never recorded in History (14.5). A rule that can break silently gets
a check when it is written. A button then measures on the device itself: it seeks to
three word starts the way the player does and compares the audio heard
with the decoded reference (pass: within 5 ms), and plays a 440 Hz tone at
1.5× through the same kind of source (440 Hz = natural, 660 Hz = raised).
Three listen buttons then play 6 s of Ang 2 at 1.5×: A through the app's
own player, B the way build t11 played (speed set before start, no
re-apply), C through Web Audio. Which ones sound raised tells which path is
at fault. Run it on any phone where something sounds or lands wrong.

11.6 **ReadGurbani runs on this engine.** The redesign at
https://karamofficial.github.io/readgurbani/ (its code, README and design
file are in the `KaramOfficial.github.io` repo, folder `readgurbani/`) loads
this app's own modules at the current build token, with its own `ui.js`,
`sheets.js`, `nav.js` and `install.js` in place of ours. New timings, texts
and engine fixes reach it by themselves. It keeps its own storage and never
touches this app's. What it leans on: the exports of the other modules, and
the names the engine asks of those four files. After renaming or removing an
export, `node readgurbani/tools/check-engine.mjs <this checkout>` in that
repo names what it would miss.
Its Search runs on a thread of its own (`searchWith` in `search.js`, from t116),
the same matcher over the same index with the same answers; nothing here calls that.
Its Search listens by itself too (`searchHeard`, `showFound`, from t118), with
Follow me's ear (13.3, `Ear`): the search and the list are this app's, and the
mic here (7.6) is as it was.
It says which place of another device is not worth offering (`placeless` in
`sync.js`, from t124): there a completed Bani begins again. Nothing here sets it.

## 12. Favourites

12.1 **A folder is one item, one track.** A favourites folder holds saved
entries. Each entry is a pankti, a few panktis, or a whole shabad: one or more
line ranges in source Angs or Banis (an entry may cross an Ang edge). The
folder is read and played as one item `f:<id>`. Its entries are laid end to
end on one timeline, and each range's audio is a clip of its source file
(4.2). A clip runs from its first line's start to the next source line's
start, so the natural pause after the last pankti is kept. So the stream,
camera, follow-along, double-tap, Recenter, skip and the player all work on
a folder unchanged, and playback runs through the folder as one track: it
loops at the folder's end (12.6) and never rolls into Angs. Each folder is its own
context `fav:<id>` with its own place and view; opening, reading or playing
a folder never moves Default, a Bani or a Paath.

12.2 **Library → Favourites** lists the folders like the Sehaj Paaths: name,
how many saved, and the newest entry's preview. Tap a folder to open it;
use the pencil to rename it (in rename, the bin deletes it, with Undo);
"+ New folder" adds one. One folder is there from the start.

12.3 **Saving** (island bookmark): the folders sit below the Sehaj Paaths.
The three most used come first; "Show all N folders" expands the list, which
scrolls when long. "+ New folder" makes one and goes straight on. Picking a
folder asks how much to save:
- **This pankti**.
- **2 panktis**: this and the next.
- **How many**: a stepper from 2 to 60, from this pankti on.
- **Whole shabad**: from its title (the first of a run of title lines) to the
  line before the next title. It is found across Ang edges, up to 3 Angs back
  for the start. Its pankti count shows once known.

Ranges continue into the next Ang; Banis stay within their own item. A save
from inside a folder saves the source pankti. "Saved to … · N ਪੰਕਤੀਆਂ"
offers Undo.

12.4 **A folder on screen** is a list of cards, one per entry (the search
result look, with full paragraphs). Each card shows where it is from (ਅੰਗ N,
ਅੰਗ N – M, or the Bani) and how many panktis, with Download (12.7), Remove
(Undo offered) and a drag grip. The header (chevron + place) folds and unfolds
the folder (12.8). Dragging the grip lifts the card and the others slide aside as
it passes their middle; near an edge the page scrolls. The cards are
measured once at the lift, so every move is transforms only. Drop saves the
order. The words inside are ordinary stream lines: double-tap plays from any
word.

12.5 **A folder that changes is rebuilt in place:** the screen holds the same
pankti, the folder's place follows its pankti, and a folder that is playing
carries on in the same clip without a gap (its segment is found by entry and
offset in the rebuilt item). The self-check (11.4) builds a folder and checks
that every line maps back to its source time, and that a whole shabad on Ang
225 is exactly its title to its last line.

12.6 **Loop.** A folder loops by default: after its last clip the player
goes straight on to its first (a jump inside the loaded file when it is the
same file, so there is no gap and no pause), and the page glides back up.
Inside a folder (Review included) the island's save bookmark gives way to
the loop button — a folder needs no saving — once the folder's audio has
started (playing, or paused partway; presence and folding: 7.4); soft gold
fill when on, a plain ring with a muted icon when off. The choice is
the folder's own and syncs with it (rec_favs). With loop off, playback stops
after the last clip.

12.7 **Downloads.** Each card's download saves that entry as audio; "Download
folder" on the folder's title page saves the whole folder as one file, in
its current order. A download is the same clips cut out of the same mp3s:
whole frames on the player's frame grid (4.1), starting one frame early
(pre-roll, so it never starts after the first word), joined without
decoding — fast, small, and the files' own sound. Only if the files differ
in format (a fallback source) are they decoded once and joined as one WAV.
The file is named after the folder (and the entry's Ang or Bani). Several
entries at once (a list of ids, from t143; this app itself never asks for it)
make one file, in the folder's order, named by how many. The code
loads on the first download, never at boot. The self-check cuts a clip from
Ang 225 and checks that the mp3 lasts the clip's length (+ at most the
pre-roll).

12.8 **Compact (fold / unfold).** A folder can be folded into a list of
one-line previews, so a long folder fits on a screen or two for reordering.
Each card keeps its header and tools and shows one line: the entry's first
pankti that is not a title, in the search-result type, cut with an ellipsis.
Fold from any card's header (chevron down = open, right = folded) or from
"Collapse" / "Expand" on the title page, beside "Download folder". The card
under the reader's eye (the one tapped, or the one at the anchor) holds its
place on screen. In the compact list, tapping a preview unfolds the folder
with that card held in place. The choice is remembered on this device
(setting `favCompact`).
Folding is a class flip: nothing re-renders, and the panktis stay in the
stream. A folded pankti stands where its card stands (lineTop), so drag,
Recenter, the place, a rebuilt folder and the camera all work card by card.
While playing compact, the camera glides from card to card (rows are not
followed), and the playing card is outlined in gold whatever the highlight
style.

12.9 **Review.** A built-in folder (fixed id `review`, named Review) for
panktis to come back to. It is a folder in every way — one track, its own
place, loop, downloads ("Download all"), drag, remove with Undo, and it
syncs inside rec_favs — but it can't be renamed or deleted,
is not listed with the Favourites folders or offered in the save list, and
is always present (a list arriving by sync without it gets it back). It is
fed by the marking tap (7.2): the third tap while listening (audio playing
with auto-scroll on), the second while reading by hand (audio paused, or
auto-scroll off), judged when the taps begin, before their own play; the
tap's own play / preview happens as
always. A single tap on a word while reading by hand or with Follow me on
marks that word too (from t75), once the double-tap window (400 ms) has
passed with no second tap, so a double tap still marks once. A verse marker
with no time of its own (2.1a) is never a marked word (from t81): a single
tap on it adds nothing, and a double or triple tap on it adds its pankti
alone. It is drawn as plain text, like ॥ (from t82): a tap on it is a tap on
empty space, with no glow, press or hover shade on it or its line; a double
or triple tap on it plays from the start of its pankti. The pankti goes in as one line (a pankti tapped inside a folder goes
in as its source line; Review's own lines are not added again), at the end,
once only: a pankti already there stays where it is. Marked on a word not
yet marked, it keeps that word too ("Word marked in Review" with Undo);
marked on a word already marked, it gives "Already in
Review" with Remove (then "Removed from Review" with Undo), so a pankti
marked by mistake can still be taken out after the first Undo has gone;
tapping the notice's text opens the folder peek (12.10). A new one pulses softly and gives "Added to Review"
with Undo. The entry keeps the words that were tapped (their word indexes,
synced with the entry: `ws`, with `w` its first for older builds); Review
marks those words in the theme's heading gold (the Mool Mantar's, 1.5) over
a highlighter stroke of the same gold, in the reader and in the folder peek
(12.10) alike. The stroke is what tells a marked word from a vishraam's
colour; with vishraam colours off a marked word keeps its gold.
Every entry is one pankti, so Review is drawn as a plain list like the
search results, not as folder cards: each row is the pankti (left-aligned,
a step under the reading size, still a stream line, so taps, follow-along
and the camera work as anywhere), and beneath it, muted, where it is from
(`ਅੰਗ N · ਪੰਕਤੀ M`, or the Bani) with download, remove and, in Your order,
drag. No card header, no fold and no Collapse/Expand; the playing row's
border turns gold. Its order is chosen on its title page (12.11).

12.10 **Folder peek.** The notice after a save ("Added to Review", "Word
marked in Review", "Already in Review", "Saved to <folder> · N ਪੰਕਤੀ") offers
**Open** (7.5b), which opens that folder in a pop-up card, the same card as the Ang switcher. It
lists the folder newest first, each row the pankti and where it is from
(Ang or Bani and its line, or how many panktis), and marks the one just
saved ("Just added" / "Just saved"). A row opens the folder in the reader
at that entry; the head's Open button opens the whole folder there; × or a
tap outside closes it. Undo while it is open updates the list in place.
The notice's own Undo and dismiss stay as they were.

12.11 **Review's order.** Under Review's "Download all", a segmented control
picks the order Review is read, played, looped and downloaded in:
**Newest** (the default: the latest marked first, as in the folder peek),
**By Ang** (by position: the Angs of Sri Guru Granth Sahib Ji in order and
each by its line, then the Banis in the Nitnem order), or **Your order** (the
stored order; the only one with drag grips, and drag changes it). The choice
is a setting on this device (5.6); the entries and the stored order sync as
before (8.2), untouched by it. Choosing an order rebuilds Review in place
like any folder change (12.5) — a playing Review carries on in the same
clip, the head stays on its pankti — but the page stays where it is, at the
top of the list where the order is chosen, rather than following a pankti
that moved. Other folders keep their stored order. The folder peek (12.10)
is always newest first. The self-check (11.4) checks the three orders.
The control reads **By day** · **By source** · **Your order** (from t76;
the same three orders, Newest and By Ang renamed for their groups, 12.12).

12.12 **Review's groups** (from t76). In By day and By source, Review is
shown in groups, the way Favourites has folders, so it can be taken a group
at a time. By day: Today, Yesterday, the weekday for the rest of the last
week (with its date beside it), then the date (with the year if not this
one); entries from builds before marks were dated go under Earlier. By
source: ਸ੍ਰੀ ਗੁਰੂ ਗ੍ਰੰਥ ਸਾਹਿਬ ਜੀ (Sehaj Paath, the Angs in order) first, then each
Nitnem Bani in the Nitnem order. Your order has no groups. Each group has a
quiet heading over its cards (its name, the source's or date's second line
muted, and how many panktis), and under the order control a row of chips,
one per group with its count, jumps to that group's heading; the chips show
only when there are two groups or more. The groups are headings only:
Review is still one track, read, played, looped and downloaded straight
through in the order chosen (12.11). Built with the folder, so a day's
label is as of the last change to Review. The self-check (11.4) checks the
day and source groups.

12.13 **Notes of another app on a saved entry** (from t142). The redesigned
app keeps three numbers on Review's entries: done (since when learned),
hard (since when called so) and n (how often asked for again). They are
kept and synced here as the rest of the entry is, set through noteFavs
(several at once are one change), and read by nothing in this app: its
lists, order and groups are as without them.

## 13. Follow me (experimental, from t44)

For reading Gurbani aloud from a gutka, another screen or memory, not from
the app's audio. The page listens, finds where the reader is, and then
scrolls and highlights along with them. Experimental: the thresholds below
were tuned on simulated speech, and real voices may need them moved.

13.1 **The button.** A mic circle on the island, after Save (7.4). It is
present wherever the browser can listen (Speech Recognition); elsewhere it
stays folded. A tap starts Follow me: the button opens into a pill, a dot
and "Listening" while it looks for the place, "Following" (the dot steady)
once it has it, and a ✕. One tap anywhere on the pill stops it. While Follow
me is on the island stays on screen (behind sheets only), and Undo and
Redo fold, because Follow me places the page itself. Recenter stays as
always: it shows once the reader's hand has taken the page away from the
line Follow me last heard, and brings it back there (13.6). While the app's
audio plays inside Follow me (13.7) the pill reads "Paused".

13.2 **Finding the place (SEARCH).** Every heard word goes into a short
rolling buffer. Every 2 new words (sooner after a pause), the last 10 (at
least 4) go to the Pankti Search matcher over all of Gurbani (7.6's index,
nothing displayed). From t96 the search runs on a
thread of its own (`js/fmsearch.js`, a Worker; the page's own search where one
can't start): each takes a third of a second and more, and on the page's
thread each one stopped the highlight and the words coming in. The rules for
a lock that follow are the Cracker window's; the follower of 13.3 weighs the
hits itself. A hit **locks** when it scores in the matcher's high band
(≥ 0.78) and stands clear of any other pankti (by 0.06) or repeats on the
next search; or in the medium band (≥ 0.62) when it repeats and stands
0.15 above any rival. The next line of the same shabad scoring second is the
same place, not a rival. When the same text is in an Ang and a Bani, the one
nearer what is on screen wins; and whatever wins, when the item being read
(the Bani on screen, the item Follow me was last on) has the same pankti,
Follow me locks there instead (from t48.3), nearest its last place: a Nitnem
Bani's line is also on its Ang, and Sohila's close Rehras, but reading a Bani
stays in that Bani.

13.3 **The follower** (`js/follower.js`, from t96). It never holds one place.
It holds a likelihood for every word of the text it is looking at: the reader
has just said this one. Each heard word moves all of them at once: mostly on
to the next word, sometimes over a word the speech service dropped, back to
the start of a pankti, on to one of the next, or anywhere. A heard word is
weighed by how it sounds against each word of the text (ਵ and ਬ, ਯ and ਜ, a
dropped ਿ or ੁ are near; a word that is everywhere tells little), split and
merged words included.
- **Close matches.** Panktis that share most of their words are told apart by
  where the reader has been and by the first word that differs, not by a
  score over the last few words.
- **Panktis that repeat** (from t99). Moving on needs no proof; going back
  does. Of the places the words leave open, the one the reader is due at by
  now, at their pace, is taken; what is already read counts an eighth of it.
  Once a pankti is all but said (at most 2 words left), the next one is likely
  even when the last words were not heard, and its own start far less than
  from its middle. A reader who does go back is followed at the first words
  that fit only there. A phrase the service sends again is taken as sung again
  when it comes late enough to have been said twice, or starts over.
- **What is on the screen** (from t99) is looked at first,
  nearer the reading height likelier. From t103 a pankti's first word counts
  for no more than any other: a start goes by the words one after another,
  over panktis' ends too, so one in the middle of a pankti is found as well as
  one at its beginning. A page scrolled to another Ang
  joins the text looked at within a second.
- **Mid-line.** Every word is as good a place to begin as a pankti's first,
  so a start in the middle of a line, first or after a pause, is no special
  case.
- **The newest guess counts at once.** Words the service has not settled are
  open steps; when it changes its guess only the steps that changed are taken
  again, so a wrong guess is taken back. A result that repeats and extends an
  earlier unsettled one replaces it (some phones send every guess as a new
  "final" result with a confidence of 0).
- **The text looked at** is the page in front of the reader from the start
  (30 panktis back, about 260 words on), then about 500 words ahead of the
  place, refilled within 180 of its end, crossing into the next Ang or Bani.
  A first place never waits for the next Ang to load.
- **Somewhere else** is one more place with its own likelihood. When it passes
  0.2, or while no place is known, the words since the last sure one (3 to 9)
  are searched over all of Gurbani (13.2); up to 8 places found join the text
  looked at, the nearer to the reader the likelier, and the last 14 words are
  weighed again over all of it. So nothing is dropped to look elsewhere, and
  the next words decide. The same pankti in the item being read is preferred
  to a copy elsewhere, as in 13.2.
- **First shown.** On the screen: at the first word heard, when it is likely
  (0.5) and no other place there is half as likely, a quick guess that the next
  words put right. Else at 0.88 on the page and 0.93 elsewhere, from 3 words;
  two copies of the same words are shown after 3 on the page and 11 elsewhere,
  both kept. It moves on at 0.3 where the reader is due, to another pankti at
  0.6 (0.52 on the screen), to another place at 0.85, and a wobble of a word
  or two back is not shown.
- **The reader's pace leads** (from t99). It is measured in what a word takes
  to say (its letters and long vowels, a little more at a vishraam and a
  pankti's end) over about 18 s, and then kept. It changes only when the last
  4 s or so say a pace a fifth faster or slower for 1.6 s of reading, never at
  one late or missing word. The quiet this reader leaves at a pankti's end is
  learned apart from it.
- **The place shown goes on at that pace by itself**, over panktis' ends too,
  ahead of the last word heard by the lateness (0.6 s, then measured each time
  the mic hears a voice begin). Words heard only correct it: it hurries when
  behind, eases when ahead. With nothing heard it goes on for 2 s (1 s until
  the pace is known), slows and holds; after 5 s it rests on the next word to
  say. It steps back only when it is more than 1.4 s of reading ahead of what
  is heard.
- **Then it keeps its place** (`js/keeper.js`, on from t101; from t106 as
  below). Finding and keeping are two jobs. Once the reader has been followed
  for 4 sure words (or, badly heard, over two panktis) the place is theirs, and
  the design below has it from then on.

**Keeping the place: the design** (from t106). *What it is for:* somebody reads
or sings aloud and looks up now and then. The light should be on the word they
are saying, stand when they stop, go on when they go on, never leave them and
never go back unless they did, and the page should move calmly with them.
*What there is to go by:* the text, known word for word and in order; the
service's words, which come late, in pieces, some wrong, some taken back again,
some never (on a phone it can hear nothing for 6 s while the reader reads on);
this reader's own pace, the gaps they leave and how much of them is misheard;
where they stopped last; what is on the screen; a tap.
*The one question* is which word they said last, and whether they are reading.
The one answer is a likelihood for every word of the text, twice: they are
reading and have just said it; or they are not reading, it was their last, and
what is heard is somebody else or nothing. The light, the page, the pill and
the offer are only views of it. There are no modes and no cases:
- *A heard word is the only thing that moves the likelihoods, and each does it
  the same way.* The reader said the next word (or one a little on, when some
  went unheard, as far as they could have read in the time); or said it and it
  was heard wrong; or it was somebody else; or they began somewhere else. That
  last is likeliest just after the stop, then a little before it, then the
  Paudi before, then on the screen, then anywhere, always by words, never by
  panktis. Going on, a pause, a repeat, a skip, a start in the middle of a
  pankti and a refrain are all that one step. Repeats don't pull back because
  going on explains them as well and was likelier; a true repeat is followed
  when the words after it fit only there.
- *Words the service takes back* were heard all the same. What stood before
  and what its new words say are both kept, each by how well it fits the text,
  so a rewritten ending no longer undoes the place.
- *A quiet moves nothing.* It only makes it likelier that the reader has said
  their last word, by how far apart this reader's words come. The light runs at
  their pace while they are likelier reading than not, so it stops by itself
  about two seconds after they do, and never steps back for having run a few
  words on. A pause of 2 s or of two minutes leaves the same likelihoods and
  the pill on Following.
- *Going on needs to be likelier than not (0.5). A turn, anywhere else, needs
  to be so much likelier than reading on from here (0.98) that it is hardly a
  guess.* A turn is not counted as fast reading.
- *It never leaves the text being read by itself* (13.4).
It has 21 numbers set by hand (`KL`), where t103 had 51; pace, breath, gaps,
lateness and the share misheard are measured from the reader.
*What does not follow from it, and is not there:* a service that hears nothing
while the reader reads on looks just like a reader who stopped; only the sound
itself could tell them apart (13.14 records it to find out). In follower 3 the
light then waits and catches up; follower 4 goes by what this reader does (above). The service's second guesses and the recitation's own
word timings are not used either: nothing yet shows that they help.
**What a move costs** (`Stayer` in `js/keeper.js`, from t108: follower 4, ReadGurbani's; the reader itself stays on 3).
Karam, Dec 28: "it never jumps ahead or back without asking only when super
confident. Once it's following, just keep following", "without making it too
rigid", "not just jumping further but jumping back as well". The belief is the
same. What changes is what it takes for the light to be somewhere else: *the
words a place needs grow with how far it is from where the reader can be.*
- Where they can be is their last known place and as far on as their pace takes
  them in the time since, up to 20 s of it: time passing is a reason to be
  ahead, never to be back. Two words heard there are enough, one for every three
  panktis passed when that is more; the light then runs there, it does not jump.
- Beyond that, ahead or back, each eight of the pace's units (some five words of
  the text) cost one more word heard there one after another, back at least four,
  up to twelve in two panktis or more, and it must be all but certain (0.98).
  Words that fit here too are no evidence for there, so panktis that open or
  close alike, and a phrase that comes twice in one pankti, cost nothing and
  move nothing. So the pankti just read, said again, is followed after some six
  words (four from t110), five panktis off after some ten, and far off in the text after some twenty.
- From six words, such a place is offered (`fm:offer` with `here`), and the light
  stays. Reading on here takes the offer away.
- A page the reader has moved there by hand is their word: four words are enough.
- Another Ang or Bani is never gone to, only offered, as in 13.4, unless they
  open it themselves or read into it.
- *Quiet* is only what the service leaves quite empty. While it still sends
  anything, its own words written again or taken back too, it hears a voice. In
  Karam's reading of Dec 28 the words stopped for over 1.2 s 97 times, for up to
  10 s while he read on; in about four of five he had read on at his pace, and
  those are caught up with; every real stop of over two seconds had a second and
  more of nothing at all.
- *The text let go.* As the place nears the end of the text held, more is added
  and what was read is let go. The light's own measure begins at the first word
  held, and until t108 it was not moved with it: the light was suddenly as far
  ahead as what was let go was long, once out of Anand Sahib into Sukhmani
  Sahib. In follower 4 it moves with it. **Follower 3 still has this fault.**
- *A pankti said again* (from t110; Karam, Dec 28: "it's hard to even switch back
  one line immediately above even when the lines are not duplicates … extra
  caution for duplicate yes but otherwise you should be more flexible"). That a
  reader goes back to this pankti, or one of the two above, is part of the
  belief (0.04 a word, most of it on their first words). And of the four words a
  place back costs, up to two are saved by words that fit nowhere from here on:
  those tell the two places apart. Not by a word the service took back in the last
  6 s and sent again. The pankti just read, said again, is then followed after
  some four words, two of them heard; one that shares its words with what comes
  next still takes some eight.
- *The light* (from t110; "it's usually seeking too far", "don't want to break on
  super fast readings"). Where they would be, reading on without a stop, is what
  following is judged by, as before. The light that is shown goes with it, held
  0.4 of a word back, and slower as a silence grows, by how likely it still is
  that they read on (to the power 1.5). All of that up to 4 words a second, less
  from there, none from 5.5: a fast reader's words go missing oftener, and a
  pankti is over in a second. `tools/followme/lead.mjs`: two words and more ahead
  of the voice 14% of an everyday reading before, 8% now; in the next pankti too
  early 11%, now 7%; and in Karam's two logs of Dec 28 two panktis past the last
  one heard 14% and 8% of the time, now 7% and 3%. The price is that a new pankti lights
  some 0.2 s later at that pace; very fast reading is followed as before.
- *A time with no word placed* (from t112; Karam, Dec 28, after fifteen Angs:
  "getting stuck and then jumping 2-3 lines forward, but getting stuck even though
  you already know the pace"). The service hears nothing for seconds, or hears
  what fits nowhere, and he reads on; or he has stopped. While it lasts the two
  look alike: in his logs of Dec 28 half and half that morning, nearly all read
  on in his fast Anand Sahib, nearly all stops in a slow reading. So it is not
  called a stop. How likely he is reading still is told by **what such times
  have been with this reader**: when words come again, on at his pace or near
  where he stopped, it is known which this one was, and the last 24 are kept for as
  long as the app is open (before any, two to one and a half that he reads on). The
  light goes on at his pace times that likelihood, words that fit nowhere
  included, fading after 3.5 s, or a fifth more than the longest they have read
  on through, 8 s at most, so that it stands some two panktis on. Three
  things follow. (1) *A mic that was closed* (`ears()`: our own renewal, the
  service's errors, and a second until words can come again) says nothing of the
  reader: he reads on, six to one, and only part of that time counts towards the
  fading. (2) *Words that come again up to six panktis on are run to*, in some
  1.2 s, and the page and what is dimmed go with the light; until t111 the light
  was on the new word at once. A place further off is still a jump. (3) Our own
  renewal waits for a rest of 2.6 s at first, less the later it gets (0.9 s after
  40 s more), as a second of nothing comes in the middle of reading too.
  Measured (`tools/followme/stuck.mjs`, against t111): his fast reading, more than
  five words behind him 80 s of 8.5 minutes before, 33 s now, most of it on the
  run; the light eight words on within 0.8 s 31 times, up to 40 words, now 9 times,
  up to a dozen. That morning's silences, laid on the real text: 6.7 words behind when
  words came again, now 2.7; leaps 12, now 1. The price: in a stop the light is
  some two words further on (half: 5 words past the last one heard, it was 3), and
  a pankti read again after a pause is found a few words later now and then. The slow
  reading is as it was.
- *In full flow* (from t120; Karam, Dec 29: "it's not keeping up with my pace",
  "stuttery scroll", "design should be resilient"). In fast Japji Sahib the
  service sent nothing for 5 to 11 s at a time while he read on; the light went at
  some half his pace, stood, and ran. **His pace says what a silence is.** Of the
  times over 4 s without a word he read on through 30 of 33 at four words a second
  and more, and through none of 24 under three. So from 4
  words a second, and wholly from 4.8, such a time is taken as read on through,
  eight to one: the light keeps its pace for some twenty words, and then stands
  sooner than it did (`flow()`). Under 4 nothing is different. And a mic that has
  sent nothing for 3.5 s in full flow is started anew then (`mic.wake`, 13.9), not
  after 40 s; if the fresh one hears nothing either, he has stopped, and the
  light stands by then. Measured on his logs to Dec 29, 49 minutes: more than
  five words behind him 42 s, it was 63; at a stop the light stands where it
  stood; readings under 4 words a second, 32 minutes of them, are the same to the
  hundredth of a second. What waking the mic gains no replay can tell: only his
  phone (`mic.wake` in the log, and how soon words come after it).
- *Sung, not read* (from t123; Karam, Dec 29, two Shabads sung as Kirtan: "You see it
  has issues. Can you figure something out"). Who reads goes on; who sings goes round
  in one Shabad: a pankti again, its second half again and again, back to the refrain,
  music between. The belief knew his pankti by the second word all along; what was
  wrong was what it took to be shown there, and a light that went on over the
  pankti's end to one he was not singing. **Which of the two it is, is one more
  likelihood** (`sung`), learned from the turns he takes: three words said again
  speak for singing, three in the next pankti for reading, and either more so
  or less by how fast those words came (one a second or slower, up to two). In his
  logs up to a sixth of the turns went back when he read, and two of three and more
  when he sang. No setting, and no switch: the first or second repeat tells, and two or
  three panktis read on end it. It starts from what it was when Follow me is opened
  again. While it is likelier than not: (1) *the Shabad is the place*: from its heading
  to the next one, 40 panktis at most, any pankti is near, ahead or back, for two words
  heard there, and none of it is asked; (2) *the light waits at the pankti's end* for
  what is sung next; (3) *the next Shabad is not one word away*: three words, one
  after another (his ਤਿਸੁ ਗੁਰ ਕੈ, heard as ਜਿਸ, opened the Shabad after). Anything
  outside the Shabad is asked, as ever. Measured on that log: the light on the pankti
  he sang 92% of the time in the first Shabad (it was 20%) and 87% in the second (48%),
  the refrain found in 1 to 3 s (14 s, or a tap), no offer (three, two of them tapped).
  Made-up Shabads (`tools/followme/kirtan.mjs`): 79% (39%) slow, 71% (27%) quick. All
  his other logs, 73 readings, and the made-up readings of `card.mjs` and `catch.mjs`
  come out the same to the hundredth of a second.
- *The pankti they come back to* (`refrain()`, from t126; Karam, Dec 30: "it will never be
  two, right? For one shabd, right?"). While a Shabad is sung one pankti of it is held:
  the refrain. Nothing says beforehand which it is, for it isn't always the Rahao. Each
  pankti has a number: come back to after another was sung, it gains 1, and with every
  other one sung it keeps 0.8 of it. The first one sung begins with 1, for Kirtan opens
  with its refrain. One is held once it has 1 and is 0.5 ahead of every other; another
  takes its place only when it is ahead of it by more than a time come back to, so two
  panktis sung together don't take turns. Two words surely heard in a pankti make it sung.
  *A refrain of two* (from t127; Karam, Dec 30: "Pinning two when needed is a good idea"):
  the pankti sung with the held one is held with it (`mate`). All that is sung of the two
  with nothing else between is one time come back. Sung in two of the last three, the same
  one of them first, and come back to from different panktis, the two are the refrain; two
  times without it, and it is let go. So a verse sung twice over with the refrain between,
  or a verse's pankti that stands now after the refrain and now before it, makes no pair.
  Never three. For the page the two are one: on either it waits, and when the second joins
  it stays where it is. `fm:refrain` then has `with`, and `at`, the one being sung (from t135 with `from`, the word it was
  begun at: 0, or the first after a main vishraam).
  Read on, or in another Shabad, none is held. It has no say in the place. Left once
  since it is held, the pankti is where the *page* no longer goes (13.6): `fm:refrain`
  {key, idx, on} tells the app, null that there is none, and `fm:at` then carries `held`.
  The reader here does nothing with it (follower 3 has none). Made-up Kirtan
  (`tools/followme/refrain.mjs`), 120 Shabads at 1.2 words a second, of the time after the first
  coming back: the right one 84 to 95%, none yet 4 to 10%, another 0 to 6% (most where the
  pankti before it is always sung with it); half of them held within 5 s of coming back.
- **Which pankti is sung** (from t135). While it is Kirtan one weighing says which part of the
  Shabad it is, in place of the cases for near, far and next panktis: a part begins with a
  pankti or after a main vishraam of the text; after one, any other can come. What was heard
  last is weighed over that Shabad alone. A word one part has takes the light there; one that
  several have moves nothing. Paath and a hukam are followed as before.
  `fm:sings` {on} says each time that it becomes Kirtan or stops being it, also when that is known
  from the start or Fateh ends it (from t137).
  Where another becomes the refrain midway the pin follows from the second or third time. His logs: 134 readings of Paath and
  hukams, never one; his two Shabads sung, one each, and it stays. Every place in all of them is
  the same as before to the hundredth of a second.
- *On into another reading* (`stream.onto`, from t133; Karam, Dec 30, of a Sehaj Paath's Bhog). An
  app may say what the page goes on into where its text ends: ReadGurbani, Ang 1430 of a Sehaj
  Paath into Japji Sahib. The page, the voice and Follow me ask it, through `nextIn`; `nextKey` and
  what is saved don't. Unset, as here, nothing is different.
- *What it takes the singing or reading for* goes out on the bus too (from t133): `fm:sings`
  {on} and `fm:aside` {is: "fateh", "jaap" or "-"}, when it changes, as in the log. ReadGurbani
  notes a hukam by them. Nothing here listens.
- *Pinned by hand* (`stream.pins`, from t129; Karam, Dec 30: "someone inside shabad mode can pin
  a pankti"). The app may say which one or two panktis of the Shabad on the page (`stream.only`)
  are held. While it does, those are and none is found beside them, in Paath too. What the
  follower hears, finds and counts is untouched; only the page goes by it (13.6). `fm:refrain`
  is then {hand, on, at}: `at` the pinned one being sung, or null, `on` that the page waits.
- *Jaap in the middle of it* (`js/jaap.js`, `aside()`, from t128; Karam, Dec 30: "there are other
  types of Jaap as well which show up sometimes during Kirtan": Waheguru; Dhann Guru Dhann Guru
  Pyaare; Dhann Dhann Baba Ajit Singh Ji). While a Shabad is sung, the newest words may be of no
  pankti at all. They are then heard as ever, and what the belief makes of them stands, but the
  light does not go by them, no pankti is counted as come back to, and nothing elsewhere is
  looked for or offered. Jaap is a name with respect words (Dhann once or twice, Sri, Guru,
  Baba, Sahib, Dev, Ji) in any order and number, "with some little variations here and there";
  never the bare name, which Gurbani is full of. Waheguru is one when it is said again, or with
  such a word. Fateh (Waheguru with Khalsa, or with Fateh) is told apart from it and treated the
  same. *Which one it is* (`say`, from t140) goes out as `fm:jaap` {t, end}: the name, heard whole and
  with a Dhann before it, and the respect words gathered over its rounds, each in its place, for a
  phone leaves one out here and there. With two words in it that are something else, or Gurbani that
  goes on after the name (Ang 968), it says nothing. `tools/followme/says.mjs`: 84 names, each three
  or four times as a phone hears singing: 54 to 60 named, none that was not sung. Nothing here
  shows it. A single Dhann or Waheguru waits for the word after it. The Shabad wins: words it has
  itself (Dhann with Guru or a name; Waheguru) are never taken for Jaap there. Only while it is
  sung, or with one Shabad on the page (t132), so other Paath is as without it. Made-up Kirtan with 1 to 3 minutes of Jaap in it
  (`tools/followme/jaap.mjs`): of 560,
  the light went off its pankti in 95, by a pankti or two (173 without it), and never out of the
  Shabad; the refrain held and the knowing of Kirtan stood in all, as before. With all of an Ang on
  the page, places offered fell from 218 to 23 in 70. Every recorded reading replays as in t127.
- *One Shabad alone on the page* (from t125; Karam, Dec 30, on a hukam in ReadGurbani's
  Shabad view: "Should stay within the same shabad, shabad view is not supposed to hop
  around"). The page can hold some lines alone (`stream.only`, set by ReadGurbani, never
  here). They are then all the text there is, for growing the page, for the audio's end
  and for Follow me, and nothing else in 13 knows of it: the follower is given those
  lines and no others, going on into their own beginning, as a Bani's rounds do. So
  nothing outside can be lit, offered or gone to, and all of Gurbani is not searched.
  What is said that isn't in it (the mangal before it, Fateh) matches nothing, and the light
  waits. Every pankti of it is near, for two words heard there, and none is asked. The
  light never runs over its last pankti by itself: what comes next is theirs to say, and
  the title said again is what stands nearest. When the page takes another text
  (`fm:text`) the follower lets go of the old one and begins on the new one, as when it
  is opened. In his log it had run on to the next Shabad's title, nearly the same words
  as this one's, and offered the right one three times; now it is at the title within two words
  of it, and with him from there. Made-up hukams (`tools/followme/hukam.mjs`: mangals,
  first panktis twice, all of it, last panktis twice, Fateh, title and first panktis
  again), at one word a second: the light on the pankti said 74% of the time (43% with all
  of Gurbani as the text), the title found again in 3 s as a rule (never, in 11 of 15),
  no offer. With no such page every reading of his logs comes out the same to the
  hundredth of a second.
- *A hukam's own returns* (`customs()`, `led()`, from t132; Karam, Dec 30). A hukam says some of
  it again too, slowly, and that alone made it look sung. But it does so by a set pattern: its first
  pankti or two and its last few, twice at the most, and after its end the first few once more.
  Kirtan has one pankti again and again. So it is the count that tells (`EDGE`), with one Shabad on
  the page: a return within the pattern speaks for neither; one time more, or a return from anywhere
  else, speaks for singing as before, and the more often one pankti has been said than the others,
  the less a pankti read on speaks of reading. Fateh leaves a tenth of the odds of singing. And
  Fateh or Jaap said there is heard as that when it is read too: the light stays where it is,
  instead of going on by itself. Made-up hukams at 1 to 2.4 words a second: 6 of 180 were at some
  time taken for Kirtan, 53 before. In made-up Kirtan the right pankti is pinned 88% of the time
  (89 before), 85% where the refrain is two (88); begun in the middle with a refrain of two it is
  known in some 53 s and not 32, and 7 of 40 were not known in the time played (1 before). His own
  Kirtan, and every other reading of his logs, comes out the same.
**The same pankti in several places** (from t119, follower 4). Karam, Dec 29,
from a page far above, said the pankti Japji Sahib has four times and was taken
to the last: "at any point it should look forward and land on the first match";
"I don't want to break anything already but ... sometimes I want to use it for
matching up to where I am". Four places alike were each a quarter likely, so none
was shown, until one word said to somebody sounded like the pauri after the
fourth. Now places whose whole pankti is the same count as one when it is asked
whether the words are known (0.88 on the page, 0.93 elsewhere), and **the one taken is the closest to where
they are, a little in favor of ahead** (`off()`, from t121; Karam: "always closest
to me but in the same baani, not getting confused by next rounds"; "this should
never worry about too far repeats"): one behind counts as twice as far. Where they
are is the pankti they stopped at while it is by the page, else the one at the
reading line; the same Bani, or within five Angs. It is a guess, and only while
nothing but those words has been heard. Where one is near them on the page, the
likeliest of them is made the closest and nothing is held back, for the next
words choose among neighbors quickest that way; where all are away from it they are
held as one, 0.98 here, 0.02 at each of the others. The next words then settle it as
ever, ahead or back; only one word alone does not take the light from one of them
to another. Reading into one from the lines before is following, not a guess: no
other place is asked for. From t146, while already following, identical copies
inside the active text are likewise pooled and resolved to the closest copy
(or the one scrolled onto the screen), so a repeated refrain heard after noise
or silence is offered, followed or caught up to instead of stalling on split
probability; continuing on from another copy's following pankti settles onto
that copy within two words. Until t120 it was the first ahead or else the last
behind, and with several on the page whichever fitted best. Panktis that only open or close alike are told
apart by their next words, as before. `copies.mjs` asks every such pankti of six
Banis from all over the text, with a goal's rounds and without: the closest in 180 of 181 with
several near them on the page (175 before), 85 of 89 between them (66). In Karam's logs of Dec 28 and 29 (all 65
starts of the last one) nothing else moves. `catch.mjs` measures it: the page
begun far from what is said, words in one place and in several, a few panktis on,
or talk after one. A pankti and then talk: the right place shown first 37 of 48
times for 19 of 48; read on from the second ahead, it is found as before, with
about a second longer on the first.
**A Bani read again and again** (from t117). In an app where a Bani goes on
into itself, round after round (ReadGurbani's daily goal; never here), the
text looked at holds the same words more than once near its end. Karam, Dec
28, 8:12 PM: the page stood for 23 s near Japji Sahib's end while every word
was heard, for the next round's same words had their share of each, and a
clear run of them was never sure enough to follow. The copies of a word are
one place: what speaks for it counts at the copy nearest to where the reader
was, so which round it is comes from where they were, never from what was
heard. Played again, his log stands nowhere, and what is read in a text that
doesn't repeat is followed exactly as before.
`node tools/followme/check.mjs` holds these, in a few seconds.
`config.js` `FOLLOWER` chooses: 4 is all of this; 3 is it without "What a move costs"; 2 is the follower alone, as
from t96 to t100; 1 is the Cracker window of t44 to t95 (`js/followcore.js`,
13.8). It is one number, and `?follower=1`, `2`, `3` or `4` tries another
for one visit. An app on this engine (11.6) keeps the Cracker
window.

13.4 **Losing and finding again.** After 20 s of quiet, or when "somewhere
else" stays likelier than any place for 6 words, the pill says Listening
again and the light goes pale (13.5), but the text and the place are kept, so
reading on is followed at the first word or two. A silence the mic was down in
counts as words missed at the reader's pace, not as a skip. A search that
takes over 8 s is given up. From t106, once the place is kept (13.3), a pause
changes nothing: the pill says Following, and the light stands where it is, not
pale, for as long as it lasts. Reading on is followed from there, a little
before or after, or a line on the screen. What is heard meanwhile is not the
reader until it fits the text here: **other Gurbani never moves the
place.** After 4 such words all of Gurbani is searched on the side by a second
follower, and when that has a place surely (0.93, from 7 words, for 3 in a
row) it is offered on the app's own place card (8.8): "You seem to be here",
the Ang or Bani, the pankti being heard, and Go there. Go there takes the
reader to it and follows on from it; reading on here takes the card away, as
does 14 s with nothing more. A place dismissed is not offered again until
Follow me is started again. (The Cracker window dropped the window at 20 s,
and searched only after 8 words without progress or 24 with no new ground.)

13.5 **The highlight.** The reader's pankti holds the highlight band
(`--line-hl`, the sentence highlight's own); the words of it already said
step back (quieter, their vishraam colours kept). One light goes with the
voice (from t96): it fills the word being said from its start to its end, in
the time this reader takes to say it, and leaves it slowly, so word after
word reads as one movement. **It goes by what was heard** (from t122, follower
4; Karam, Dec 29: "they don't know when to stop, when to pause"; "is it possible
to have multiple heads, like one being confirmed, one leading"): there are two
places, as there were for the dimming. The one that leads (13.3) goes on at the
reader's pace and moves the page. The word lit is the last one heard and what the
service is late by, and one word more, until the next is due; there it
waits with the reader. It passes quickly over words that were missed, never stands
before the leading one and never goes back. One number more beside the light, no
search, no timer. In made-up readings with known times it stands two words past a
stop (ordinary pace; five before) and is one or two behind the voice while it reads
(none before). While the place is being looked for it goes pale
and stands still. Each word heard also beats the pill's dot at once, before there
is a place to show. No fill and no beat with reduced motion. The audio's own
highlight stands down while Follow me is on.

13.6 **The page.** The camera follows Follow me's place as it follows the
audio (6): a new pankti glides into the band, a word on the next row glides
the row up. Its glides are a spring (from t96): soft at both ends, about 0.6 s,
the speed of one carried into the next. **From t101 the page goes at the
reader's pace**: the point of the text being said stays at one height of the
screen (just under the band's top), so each row takes as long to pass as it
takes to say, slow singing included, with no step from pankti to pankti; a
turn or a place taken glides there a little faster. It never scrolls back for
less than about two rows, it waits. Reduced motion keeps the step by pankti.
**What was heard says where the page rests** (follower 4, from t131; Karam, Dec 30: "if dimmed
pankti has not moved to next we still keep scrolling and take it to the top specially on
normal speed reading as well", "stopping feels lagged"). The pankti last heard, the first
one not dimmed (13.5), stands at its height until a word of the next one is heard; a longer
one goes up by its rows as they are said, and its last row stays. The dims and the page
move together. The light (13.3), which goes on at the reader's pace, no longer moves the
page by itself: it only sees that the word being said never stands lower than three
quarters of the screen, or six tenths for a fast reader (`calm()`, the same measure that
says how a silence is taken), so a silence in fast reading is read on through as before.
Once words are heard again some way on the page goes to them at three rows a second at most,
for they are in view. On Karam's logs, before and after: the pankti not dimmed yet rose a
row over its height (2.4 in one of ten), now not at all; after the last word of a slow
reading the page ran on 3.9 s, now 0.6, at normal speed 3.0, now 1.3; fast reading keeps its
run through a silence, with the word lower on the screen while it lasts. From t115 to t130
the pankti was only kept from leaving the top. **The text already looked at is not taken in a
second time** (from t131): a page that reached back over the beginning of the text held
brought it in again from there, every word then counted twice, and a place could be lost.
**A refrain moves nothing** (follower 4, from t126; Karam, Dec 30, on Kirtan). Once the
pankti come back to is held (13.3) and has been left, the page waits at the pankti sung
before it while the refrain is sung: the light goes to it, wherever it stands, the hand
(below) and Recenter go by the pankti the page waits at, and the next one sung is followed
from there. The app that shows this follower keeps the refrain in sight (`fm:refrain`).
The first time it is come back to the page goes there, as to any pankti.
For one pinned by hand (13.3) the same, from the first time; but come to in the text's own order,
from one of the two panktis before it, it is read like any other and the page goes with it.
In follower 4 (from t110) a hand that scrolls takes the page (Karam,
Dec 28: "as soon as you touch the screen it should snap out of auto scroll with
recenter"): following and its light go on, `fm:hand` says so, and the page
comes back on Recenter (`fmBack`), on a tapped word, or once they are heard
reading where they went. **What counts is the page, not the finger** (from t111;
Karam, Dec 28: "as long as I don't touch and manually scroll away, like recenter
doesn't make any sense"): the page is taken only when the hand has moved it by a
row or more and the light is out of the reading band, and it is given back when
the light is in the band again. A finger that slips or rests, a nudge, a swipe
over the bars or in from the screen's edge, a scroll before there is a light:
nothing, the page waits its 1.2 s and goes on. The light goes on under the reader's
hand while the page waits. The head is the lit pankti; History goes by the
word last heard, since the light may be a word or two on. A place in the next item grows the stream (3.1); a place
anywhere else arrives like a search hit (7.6), as a jump Undo can walk back
after Follow me stops, but **inside the reading it was started in** (from
t48.3): an Ang stays in the Sehaj Paath (or Default) being read; a Bani
opens as that Bani; from a Bani, a folder or a text, an Ang opens in Default,
never in a Paath, whose place a misheard line must not move. So History
(14) records the Paath or the Nitnem, not Default. The reader's hand holds the camera while a finger is
on the page or it is moving; once still for 1.2 s it follows the voice
again (when there is a newer place to go to). An app that shows another screen in place of the page says so (`fm:hold`,
from t113; this one doesn't): following goes on, the page waits as for a hand, and
glides to the place when it is seen again. With follower 4 (from t130) a finger on a sheet, a pop-up or a
bar is not on the page, which goes along under it. The screen's place is saved
as a view (5.4). **The active line follows the voice** (from t48.2): once
Follow me has followed the reader through one pankti past where it locked,
the head (5.2) moves to each pankti it hears next, as it does when playback
follows the audio, in the context being read (a Sehaj Paath's place moves
too). Not at the lock itself, and not while the tracker has lost the thread
(diverged), so one misheard search does not move a Paath's place. So
Recenter, Play and the place after Follow me stops are all the line last
heard, never where the Follow me reading began.

13.7 **One sound at a time, every gesture as always** (from t48.2).
Starting Follow me pauses the app's audio. While it is on, every ordinary
way to play works exactly as outside it (Play and Pause, the double tap that
sets the active line and plays from there, the triple tap's preview, the
marking tap, 12.9) and **Follow me stays on**: while the audio plays the mic
keeps running, but what it hears is the app's voice, so nothing is followed,
the 20 s quiet (13.4) does not count down, the audio's own highlight shows
and the pill reads "Paused". When the audio pauses (and 0.9 s after, for
words still arriving), Follow me listens again from the reader's place, its
window kept, so reading on from where the audio stopped is followed within a
few words. The mic in Search stops Follow me, and so does leaving the app. A blocked or missing microphone stops it with a notice saying which;
a dropped speech service does not (13.9).

13.8 **Vendor rule.** `vendor/cracker-aligner.js` is the Cracker prototype's
aligner (`gurbani-checker/cracker-prototype/aligner.js`) byte for byte; it
is never edited, like the search files (9.1). It loads the first time
Follow me is tapped where the Cracker window is the follower (13.3); the new
ones do not use it. No follower (`js/keeper.js`, `js/follower.js`, `js/followcore.js`)
has a page in it, so the same files run in the replay (13.13);
`js/followme.js` is the microphone, the screen and the island.

13.9 **The mic keeps going.** The browser's speech service ends a listening
session on its own: after a silence, after about a minute, and every few
minutes with a "network" error even on a good connection. While Follow me is
on, each end restarts the mic quietly, the window and the place kept: at
once after a normal end, then backing off (¼ s up to 10 s) while restarts
keep failing. A silence is never a failure. The pill reads "Reconnecting"
only once two restarts in a row have failed, and "Offline" while the device
has no connection, when it waits for the connection to come back instead of
retrying. After 14 failed restarts in a row with no word heard in between
(about a minute and a half of trying), Follow me stops with a notice. The time the mic is down does not count
toward the 20 s quiet that drops the window (13.4). A mic that has been
live for 40 s with nothing coming back is restarted the same way, since the
service can keep a session open and stop sending. From t120 (follower 4) that is
3.5 s while they read in full flow (13.3), once for each silence, and never
a session younger than 15 s. The service also ends every
session at about five minutes; from t96 one older than four is renewed in the
first breath of 0.9 s, so no words fall in the gap (follower 4, from t112: at a longer
rest first, 13.3). Some phones play their
own short sound each time the mic starts; the app cannot silence it.

13.10 **The Follow me log** (from t48.1). Follow me keeps a detailed record
of what it heard and did, so a stretch where it fell behind or lost the
place can be looked at afterwards: its start and stop (and why), every
result the speech service sent (from t100 every guess as it came, `res`, not
only the final ones, so that a reading can be played to the follower again,
13.13), every word fed to the follower
with where it put the place (Ang or Bani : pankti . word), the tracker's
mode (following, locked, diverged) and how many words have gone by with no
progress and with no new ground; each search with its words, time, top three
hits and scores, and whether and why it locked or relocated; each lock and
window, refill, mode change, **behind** (8 words without progress, and every
8 words without new ground), **lost** (13.4, with the words searched again),
drop (idle or lost), late-word grace, far arrival, the hand holding and
freeing the camera, each place shown; the mic's starts, ends, errors,
retries, mute restarts, offline and online; tapped words (13.11), the app's
audio playing and pausing inside Follow me (13.7) and words not followed
meanwhile; each move of the head (13.6); and History's peeks, returns
and moves (14.7) and its sessions opening and closing
(kept or not, with reading time, Follow me time and panktis) or a sample it
could not place (14.3). It is kept on this device only (`fm-log-v1`, the
newest 40,000 entries, over an hour of Follow me; 12,000 until t114, which a
Sehaj Paath's sitting outran in 23 minutes), never synced or sent by itself; each entry also goes to
the browser console (10). The Menu's **Follow me log** row (before Version,
shown once there is a log) has **Send** (from t104: the day Follow me was last
on, as a text file through the device's own share sheet, or saved to its
downloads where a file can't be shared, and from t105 the recording of 13.14
beside it; the stored log is not touched),
**Copy** (the whole log as plain text, one line per entry with its time) and
**Clear** (with Undo). A guess is written as what it changed: `k` words are as they
were in the guess before it, `t` is the rest; in the file since t105, and from t114
in what is kept and in Copy too, which makes it a quarter as large and less. `tools/followme/log.mjs` reads
both kinds.
This is not the general log viewer removed in 10.
  When the browser's storage is full (from t138) an app may give up the older half of this
  log, and again, until what has to be kept fits (`full` in util.js, `easeFmLog`). ReadGurbani
  does; the reader here sets nothing, and is as before.

13.11 **Hear one word while following** (from t48.1). While Follow me is on,
a single tap on a word plays that word alone from the app's recitation: from
its own start to the start of the next sung word (the next pankti's first,
after a pankti's last; empty verse markers, 2.1a, are not sung), or 220 ms
past its own end if that comes first (a word's timing can end a little
early) (from t83; it used to run into the next word), faded in over 15 ms and
out over 12 ms, at normal speed, the word lit while it plays; the app's audio
pauses if it was playing. It plays through a separate Web Audio voice, not
the app's player, so the place, the highlight, the screen and the head do
not move; tapping another word cuts the first short. A second tap within the
double-tap window (7.2) cuts the word and is the ordinary double tap (13.7):
play from here, the active line set, Follow me still on; a third is the
ordinary preview. A single tap that is not on a word shows or hides the bars,
as always. The single tap also marks the word in Review (12.9, from t75), and
the same word tap works while reading by hand without Follow me (7.2). Words the mic hears while a word plays and for 0.9 s after are
the app's voice, not the reader's, and are not followed. A text with no
audio says so. The first tap in an Ang loads and decodes that
Ang's mp3 (the newest two are kept), so it can take a moment.
In follower 4 (from t110) the tapped word is also where the reader is, as if it
was the last word they said: the light goes to it at once and stands there, and
following goes on from it, or from the word itself said again. What the service
still sends of before the tap, and the word the app says, count for nothing.
`fm:at` (the pankti last heard) is sent as soon as it changes, not with the
light's next word: an app that dims what was read dims by it.
`fmPut` (from t134) puts the reader at a word in the same way with no word said;
ReadGurbani's held word uses it once its preview is over.

13.12 **What is sung where it is not written** (from t63). The reader's
data carries a word's sung form where it differs from what is written (2.1:
a 4th element on the word): a digit's ordinal (ਮਹਲਾ ੫ is sung ਮਹਲਾ ਪੰਜਵਾ),
ਮਃ as ਮਹਲਾ, ੴ as ਇਕ ਓਅੰਕਾਰ, and a verse marker's unwritten words (2.1a, 2.1b:
the ਵਾਹੁ ਵਾਹੁ ਸਚੇ ਪਾਤਿਸਾਹ refrain after each pauri on Angs 947–956, SGGS's
last line sung again on Ang 1430). The screen shows only what is written;
Follow me follows the sung form underneath. A written word that is said
(ਮਃ, ੴ) is followed as its sung form. A token that is not itself said (a
verse marker, a digit) has its sung words beside the window, which may be
said or not: heard where the place stands just after that token, they hold
the place on it and count as progress, however many times they are sung, and
the next written word goes on as usual. So singing the refrain, even twice,
never sends the place to Ang 947 where the refrain is written, and reading
on without it never stalls.

13.13 **The replay** (`tools/followme/`, from t95). `node
tools/followme/run.mjs [readings] [seed]`, with `GC` and `GS` naming checkouts
of gurbani-checker and gurbani-voice-search, runs both followers over the same
made-up readings in 26 groups (slow to fast, badly heard, phones, poor
connection, skips, repeats, jumps, close matches, mid-line starts, pauses,
Nitnem; from t99 the texts' own repeats, found in the data, steady and
changing speed, late results, real stops) and prints the time to find the place, how far behind it runs, the
share of time on the right pankti and word, the longest time off it, wrong
jumps and the time to find it again. `starts.mjs` measures (from t103 the same
places begun at a pankti's start and in its middle, and going on at each
distance from a stop) how soon the line
lights from the reader's first word, beside the service's own delay. From t101
six more groups: slow with long breaths in a noisy room, sung slowly and heard
in patches, other voices between the words, other Gurbani in a pause or after
the reader stops, and a plain stop; and, from t102, the two stretches of Japji
Karam named (Paudis 8 to 15 and 16 to 19), at his recording's speed and slower,
and with a stop; and four more columns: steps back the
reader did not take, times taken to a text the reader is not in, panktis moved
while the reader was silent, and places offered. It runs followers 2 and 3
(`WAYS=old,new,keep`). `log.mjs <file>` plays a **real** reading, copied from
the Follow me log (13.10), to both. **The readers and the speech service in it
are simulated** (`sim.mjs`): it says which follower is better on the same
readings, not how either does with a person. A change to the follower ships
only if no group gets worse, or the reason is written here. t101, by choice:
it follows a true skip or repeat about a second later, because turning back
needs clear words, and it offers another Ang instead of going to it. From t106
one card is the measure for every change: `card.mjs [readings] [seed]`, added up
by `card.py`, says for each kind of reading how it does on the five goals (on
the reader's pankti and how far behind; how it stops and goes on; steps back and
turns; the page), `starts.mjs` how starts go, from a stop after 2 s to 2 minutes
too, and `real.mjs <log> <truth>` the same for a real reading whose places are
known. The simulated service can do what a real phone did in the first real log:
long results, words sent in pieces and taken back, seconds with nothing heard.
Seeds a change was tuned on are not used to judge it. t106 beside t103, on
readings not seen before, steps back a minute: as on his phone .15 for 1.6, very
fast .37 for 1.55, everyday .21 for .58, repeats and skips .45 for .61, others'
Gurbani .25 for .48, badly heard .30 for .22. After a stop it stands in about 2 s
for 3, but no sooner than t103 when other Gurbani follows the stop. The right
pankti is within 2 in 100 of what it was in every kind. By choice, going back a
few panktis after a stop is followed up to a second later in half the readings. The self-check's "Watch Follow me with a made-up
reader" button plays one through the real page (`?selftest=fast`, `slow`,
`phone`, `skip`, `far`, and from t100 `sung` and `other`). From t108 the card also counts leaps (more than 3
panktis at once by itself) and those to where the reader was not, and has
readings of some minutes, 6 to 11 s with nothing heard while the reader reads
on, and the same Bani heard from further on; `turns.mjs` says how many words a
true turn takes, near and far, and counts steps back on panktis with like
phrases; `leaps.mjs <log>` and `gaps.mjs <log>` list every leap, step back and
gap of a real reading. t108 beside t106 on readings not seen before: leaps to
where the reader was not .00 a minute in every kind (.17 in readings of some
minutes, .28 where nothing is heard for long), steps back .00 to .35 for .11 to
.47; on the right pankti 94% for 69% in readings of some minutes, within 2 in
100 in the other kinds, but 78% for 83% where the reader repeats and skips: by
choice, a turn there costs more words. Panktis with like
phrases, read straight: .07 steps back a minute for .25. In Karam's reading of Dec 28 (12 starts):
two panktis or more at once 11 for 28, to another text 0 for 2, steps back 1 for
21.


13.14 **The reader's voice beside the words** (`js/fmsound.js`, from t105).
The Menu's **Record my next Follow me** (above the Follow me log row; Off
until turned on, and Off again once a reading has begun) records the reader
during that one reading: whether a device gives a page the sound while its
speech service listens is not known beforehand, and the recording with the
log shows where a pause was and what the service never heard. Mono, 24 kbit/s
(about 11 MB an hour), in pieces of 4 s kept in this browser's own database
(`fm-sound`) as they are made, 90 minutes at most; one recording is kept, the
next takes its place. The log gets the sound's level four times a second
(`sound`, dB) and the recording's own start and end (`sound.start`,
`sound.end`), on the log's clock. **Following comes first**: 15 s without a
word while a voice is loud in the recording, or 8 s of nothing but silence in
it, end the recording and leave the mic to the speech service. At the end a
notice says whether the sound, the words or both came, and the Menu's row
says it until the next one. It leaves the device only with the log row's
**Send** (13.10), which hands over both files; **Clear** deletes both.

13.15 **A Pramaan** (`js/pramaan.js`, from t141, follower 4). Karam, Dec 30, on Kirtan:
"sometimes kirtan might have mangals played from other shabads"; "Pramaan can switch
quickly from one shabad to another". With one Shabad alone on the page (`stream.only`)
and that Shabad being sung (13.3), a second follower hears the same words with all of
Gurbani as its text. It is the Follower of t96, unchanged, on the same search and its
thread; what is looked for is the words since its last sure place, and the newest five
by themselves. It weighs panktis by their words (one can stand on many Angs). A pankti
0.95 sure, not of the Shabad on the page, while the reader's own follower has it 0.3
likely or more that they are nowhere in it, is a Pramaan: `fm:pramaan` {key, idx, more}
says so, more when another pankti of that text within two of it was sung just before;
null when they are back in the Shabad: its own follower has them there, or this one has.
Jaap and Fateh are none (13.3). It moves nothing, asks nothing and is no place, so the followers, the page and History
are as without it. It is fetched the first time a Shabad is sung, and let go when the
page takes another text, a word is tapped or Follow me closes. The reader here never
has a Shabad alone, so it never runs here. Measured (`tools/followme/pramaan.mjs`): 150
of 200 shown at 0.9 to 2.2 words a second, half within 5 s; one nobody sang once in 580 panktis (DESIGN 5q of
ReadGurbani has the rest).

13.16 **Pause-cue audio hooks** (`js/followme.js`, from t145; extended t147). For an app that prompts
the reader with the next pankti's recitation when they pause on a pankti in Follow me
(ReadGurbani): `fm:heard` goes out on the bus whenever Follow me receives unmuted
speech results (`changed`, `done`, or `open` non-empty — carrying `t`, `phase`, `kept`,
`key`, `idx`, `left` remaining words in that pankti, `pace`, `final`, `changed`, `flow`,
`aside`, `sings`), `fm:speech` when the browser's speech detector starts or ends speech
outside hush (`on`, `t`), `fm:mic` when the microphone comes up or goes down (`live`,
`online`, `fails`), and `fm:put` when a word is tapped or held (`key`, `idx`). `fmLive()`
reports whether the mic is live. `warmAudio()` unlocks the shared Web Audio context
inside the Follow me tap gesture (run automatically for follower 4), `warmLine(key, li)`
quietly decodes a pankti's segment(s) into the existing two-file cache, and `sayLine(key,
li, { gain, onStart, onEnd, hush })` plays the pankti's `[start, end]` span gaplessly
across one or more segments (including folder clips) through that same voice — with no
toast, no move of the place or head, and no change to the main player. It hushes the mic
only once playback actually starts (and for 0.9 s after; shortened if stopped early), and
cancels cleanly if Follow me stops, the audio plays, a word is tapped, or `stopWord()`
is called. An in-flight `sayWord` is cancelled the same way. Neither follower 3 nor
follower 4's matching changes, and the reader itself behaves as before.

## 14. History (from t45)

What you read, when, for how long, and how: kept as sessions on this device,
shown behind History in the Library (7.5). The core (`js/history.js`) is
pure: given the time, the reading line and each item's size, it opens,
extends and closes sessions, so the self-check drives it with made-up
readings. The screen is `js/historyview.js`.

14.1 **A session is one stretch of one kind of reading.** The kinds follow
the contexts (5.1): a Sehaj Paath (one session kind per Paath), Default free
reading, a favourites folder (Review included), and **Nitnem**: every Bani
belongs to one Nitnem kind, so Japji Sahib then Jaap Sahib then Chaupai
Sahib is one session with a share of each Bani. Moving to another kind ends
the session and starts the next.

14.2 **Start, end, kept.** A session starts at the first moment of reading
(14.4) in its kind and ends when another kind of reading has gone on for
longer than a peek (14.7), or when nothing has been read for 10 minutes; a pause shorter than that continues the same
session (a phone call in the middle of Sukhmani Sahib stays one session). It
records its start, its end (the last moment read), the **reading time**
(idle time left out, so it can be shorter than end − start), the time spent
each way (listening to the audio, Follow me, reading by hand), the pankti it
started at and the pankti it stopped at. A session is kept when it has at
least a minute of reading or went through at least 8 panktis; a glance is
not history. The newest 400 sessions are kept. An
  app that keeps older ones in a way of its own (ReadGurbani, from t139) sets
  `HIST.KEEP` aside and takes them out with `dropSessions`: no removal, so the
  account and the other devices keep theirs. Nothing here does so.

14.3 **What was read.** The reading line is sampled every 2 s: the pankti the
audio is on while playing, else the line at the top of the reading
area (the same line view memory uses, 5.4). While Follow me has the
reader's place (13.3) it is that pankti, wherever the screen is (the hand
may hold it elsewhere, 13.6), so a reading followed in any context, Default
reading included, counts the panktis actually recited. Moving forward from one sample to the next counts
every pankti in between as read, across an Ang's or a Bani's edge into the
next one in the stream (2.3), **if the time spent could have read them**:
each second of reading earns panktis at a pace for its way of reading (audio
4 a second, Follow me 1, by hand 1 every 1.2 s, saved up to 60). A move
further than that, or backwards, or to an unrelated place (a search hit,
Go to Ang) is a **jump**: only where it lands counts. An item
that carries `hist` ({ at: a number for each of its lines, n: how many there
are }, from t144) is counted by those numbers: another app shows a long list
in parts and has them count as one. This app sets none. Each Ang or Bani keeps
the panktis read as merged ranges, so reading a stretch twice counts it
once. From this a session shows the Angs it went through and how many
panktis; a Bani shows the share of its panktis read, and counts as complete
at 95% (a header or a skipped line does not leave it unfinished).

14.4 **What counts as reading.** Listening counts while the audio plays,
screen on or off. Follow me counts while it is on and the app is in front.
Reading by hand counts while the app is in front with no sheet or popup open
and the reader has touched, scrolled, tapped or arrived somewhere (a jump, a
context switch) within the last 4 minutes; after that the page is idle and
only the first 30 s after the last touch are kept. The page's own movement
(auto-scroll following the audio, the camera following Follow me) is not a
touch. One sample never credits more than 75 s, so a sleeping device or a
throttled tab adds nothing.

14.5 **On the device, and the account.** History lives in this browser's
storage (`history-v1`), and while signed in its sessions sync to the
account (8.7), so the History screen shows the readings of every device. A `?selftest` run records nothing.
The session under way is written every 10 s while reading and at once when
the app is hidden or closed, so a session survives the app being killed;
reopening within 10 minutes continues it.

14.6 **The History screen** (Library → History). On top, the last 7 days: a
bar per day for its reading time (today in the accent colour), the week's
total, its sessions, the distinct Angs read and the Banis completed. Below,
the sessions by day (Today, Yesterday, then dates), newest first; the one
under way first, marked Now and kept current while the screen is open. A
card shows the kind and name (the Paath's name, ਨਿਤਨੇਮ, Default reading, the
folder), the start time, icons for the ways it was read (a session with at
least 15 s of Follow me also says **Read with Follow me**), and the reading
time; a session with jumps (14.7) adds a line under it ("↷ 2 jumps, came
back each time", and "· first match corrected" after a false start). A Sehaj Paath or free reading card shows the Angs (ਅੰਗ ੧੦ – ੧੨), how many
Angs and panktis, and a thin bar placing them in the whole Granth (1–1430); a
Nitnem card shows each Bani read with its share, or ✓ when complete; a folder
card shows its panktis. Tapping a card opens it: the pankti it started at and
the one it stopped at (place and text), the time each way, its jumps (14.7:
each with its time, from → to, and "came back after 40 s", "read on from
there", or "Follow me's first match, corrected"), start – end, and
**Open where you stopped**, which opens that pankti in the reading the card
belongs to (from t54): a Sehaj Paath's card opens it inside that Paath, where
the pankti becomes the Paath's place, as a jump Undo walks back (5.5); a
Nitnem Bani's card opens that Bani; a text its work; Default's card, or a
Paath since removed, opens it in Default like a search hit (7.6); a folder
opens the folder. And **Remove**
(with Undo, 7.5b). At the bottom, **Clear history** (with Undo) and a line
saying it is kept on this device and synced to the account when signed in. Empty, the screen says what will
gather there.

14.7 **One reading, however it wandered** (from t48.2). A move further than a
reading pace allows (14.3: not a step of up to 3 panktis back, not within the
budget; from t48.3 not up to 8 panktis back, also across the start of an
Ang or Bani into the end of the one before), or to another kind of reading,
starts a **peek**, not a new session.
The session as it was is kept aside. If within **3 minutes** the reading comes
back to where it left, from 8 panktis before it to 40 after (reading on a
little meanwhile is fine, across into the next Ang or Bani too), the peek was
a look elsewhere, a misheard place that Follow me corrected, or a stop and a
restart: the session is restored to how it was, what the peek went through is
not counted as read, the panktis from where it left to where it came back are
(if the time allows, 14.3), the time all along stays reading time, and the
jump is noted (when, from, to, "came back"). If it stays away longer it was a
real move: within the same kind it is a jump that read on from there (noted
"read on from there", and what it read counts); to another kind, the session
ends where the peek began and the next starts there, with the time and the
panktis read since. A reading that ends while a peek is open settles it the
same way. A look at another kind of reading on the very same pankti (the
Paath opened on the line being read) is not noted. A session notes up to 30
jumps.

A **false start** (from t48.3): a session that has gone through no more than
4 panktis in its first minute and then jumps far, or to another kind, did not
start there: Follow me's first match was wrong, or the app opened on an old
place. It starts again where it went, at once: the time stays, the false
place is not counted (not its Ang, not its panktis, not the Started pankti),
and the session takes the new kind. When the false place came from Follow me
it is noted as the first jump, "Follow me's first match, corrected"; any
other false start is dropped without a note. Every peek, return and move goes in
the Follow me log (13.10).
