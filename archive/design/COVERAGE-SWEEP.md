# COVERAGE SWEEP — shipped Gurbani Reader v3.1 (`index.html` 8,904 lines + `sw.js` 157 lines)

**Date:** 2026-11-29 · **Method:** grep-driven enumeration of every user-visible / user-affecting mechanism in the shipped tree, each checked against DESIGN-V3.md §8 (41 matrix rows) and the design sections (§1–§7, §9). Read-only on the repo; findings only.

**Why:** the build-update float loop shipped because the update checker was an inherited mechanism the design's property inventory never claimed — matrix row 31 mentions "build check" with no property about the token's format, one parser, or notify-once. This sweep assumes the same class of gap exists elsewhere and goes looking for it.

## Counts

| | Count |
|---|---|
| Mechanisms enumerated | **82** |
| COVERED (design section + stated property + guaranteeing mechanism / matrix row with a real path) | **23** |
| COVERED-WEAK (named in design or a matrix row, but no stated property, no guaranteeing mechanism, or the shipped path diverges from the designed one) | **47** |
| UNCOVERED (no design section, no matrix row) | **12** |
| Format-contract pairs held together by convention only (no single shared definition) | **12** (listed separately, §3) |

The pattern matches the shipped bug exactly: the headline flows (heads, sync, media) are covered; the long tail of auxiliary mechanisms — notices, timers, parsers, exit paths, cache maintenance — is weak or uncovered.

---

## 1. Full table

Status key: **C** covered · **W** covered-weak · **U** uncovered. Line refs are to the shipped `index.html` unless marked `sw.js`.

### A. Surfaces, floats, notices, user-visible strings

| # | Mechanism | Design | St | Failure it could produce |
|---|---|---|---|---|
| A1 | Heal/remote-apply float `headFloat` + `showHeadFloat` (2810), 10 s fixed timer | Row 7, §6 | C | — (property + mechanism stated) |
| A2 | Update float `updFloat` + `checkBuild` fetch-parse (8476–8519) | Row 31 | **W** | **The shipped bug:** token-format/parser mismatch → false "newer Reader" loop. Row 31 states no token property, no once-only latch |
| A3 | SW update detection (`reg.waiting` / `updatefound` → `setNote`, 8488–8491, 8524) | Row 31 | **W** | Second, independent update signal with different wording/surface than A2; the two can disagree or double-notify |
| A4 | Update *application*: `updFloat` click = `location.reload()` only (2823); page never sends the `skipWaiting` message `sw.js` listens for | — | **U** | A waiting SW survives reloads → even a correctly-detected update may not apply on tap; float re-fires until every tab fully closes |
| A5 | `msgToast` / `toastMsg` (3494): single toast, own 2.4 s timer, ~20 call sites | §6 (floats generally) | **W** | Rapid successive toasts overwrite each other (assign confirm, presence note, undo "Back to…"); no queue, no priority vs A1/A2 |
| A6 | `stopFloat` — "stopped by another screen" notice | Row 25 (presence) | **W** | Stop-received surface itself has no stated lifetime/dismissal property |
| A7 | Sync dot `syncDot` + `paintSyncHealth` state machine (7191) | §6 rule 6, row 30 | C | — |
| A8 | `syncNote` text inside the sheet — ~10 `setNote` writers (7196–7201, 7501–7525, 7702, 7821, 8393, 8458) | §7 (events only) | **W** | Writers overwrite each other by call order; last-writer is whichever async callback lands last — note can state a stale sync class |
| A9 | Triple-tap preview pill `pvToast` + preview state machine (8540+) | Row 13 | C | — (behaviour ruled + tested; pill is part of the path) |
| A10 | Ang pill/island entrance show-once + auto-hide (1021, 3098) | §9 untouched-era | **U** | Pill timing glitches are unowned; no property for when it must/mustn't appear |
| A11 | Bars auto-hide + quick-controls orb (`scheduleAutoHide` 4356, `showBars`, orb latch) | — | **U** | Bars/orb can hide mid-interaction or latch open; no stated property |
| A12 | §6 float law: one-at-a-time queue by priority, ≥6 s, night damping 22:00–06:00 | §6 rules 1–3 | **W** | Designed as law, **not implemented as a mechanism**: A1/A2/A5/A6 are four independent surfaces that can stack/overlap; no hour check exists anywhere — night damping is absent from code |
| A13 | Log viewer overlay: open/copy/download/clear (3387–3403) | §7 (log events) | **W** | Viewer UI itself unowned; "Clear" wipes the forensic ring with one tap, no confirm |
| A14 | Load-failure retry surface (`retryBtn` 4480, `streamFetchFailed` 30 s toast throttle 5020, audio error toast 5670) | Rows 27/34 | **W** | Throttle is a bare timestamp; a second, different failure inside 30 s is silently swallowed |

### B. Timers, intervals, throttles, latches

| # | Mechanism | Design | St | Failure it could produce |
|---|---|---|---|---|
| B1 | Media ticker 250 ms: `timeupdate` emit + next-chunk prefetch at <45 s remaining (1402) | §3.3 | **W** | Prefetch threshold is a magic constant; at 4×, 45 media-seconds ≈ 11 real seconds of decode headroom — chunk gap risk lives here, untested by any row |
| B2 | Follow interval 300 ms: syncProgress + follow + highlight expiry + `saveFocus` (6201) | Rows 1/35, §5.1 | C | — (§5.1 explicitly demotes it to render-only) |
| B3 | Stream prune interval 1.5 s (5577) | §5.6 | **W** | Prune/rehydrate cadence + spacer geometry versioning stated in §5.6; no test row names the interval path |
| B4 | `pushNow` interval 2.5 s (7834) | §2.2 | C | — |
| B5 | Presence interval 45 s, visible-only (8200) | Row 25, §2.3 | C | — |
| B6 | `holdAutoUntilSettled` 100 ms scroll-stability poll, 30-tick cap (5131) | — | **U** | If scroll never "settles" the cap releases `autoScrolling` anyway → tail of a programmatic scroll misread as the reader's own (bars pop, follow pauses) — the exact failure its comment says it prevents |
| B7 | `landJumpFocus` poll: 120 ms × 24 tries, then silent give-up (5917) | Row 4 (arrivals) | **U** | On a slow load (>~2.9 s) a jump/search/deep-link arrival's focus **never lands and nothing logs the failure** — view sits on the line, head stays elsewhere; next follow/seek writes from the wrong anchor |
| B8 | `checkBuild` throttle 600 s, triggered on focus + 5 s after boot (8519, 8545) | Row 31, §5.2 | **W** | §5.2 promises boot + focus + **1 h interval**; shipped code has **no interval** — a desktop tab that never loses focus never learns of a new build |
| B9 | Budget probe: `budgetProbeNext = now + 30 min` (7244) | Row 30 | **W** | §2.5/row 30 specify a **jittered (±5 min)** probe; shipped is a fixed 30 min — synchronised probes across devices at rollover |
| B10 | Highlight expiry (`clearExpiredHighlight`, in B2's interval) | — | **U** | Word/line highlight lifetime has no stated property; expiry bugs are invisible to every row |
| B11 | Assign "playing elsewhere — tap again" latch `assignWarnedFor` (3527) | Row 25 (presence) | **W** | Latch has no time expiry in any stated rule; a warning seen hours ago may still count as "already warned" (or the reverse after reload) |
| B12 | Regate debounce 3 s on online/offline (7829) | Row 41 | C | — |
| B13 | Pause → `flushPush` at +350 ms (7837) | §5.3 rule 4 | **W** | Magic delay; a kill inside 350 ms relies on pagehide path instead — two mechanisms, no stated precedence |

### C. Parsers, regexes, format contracts (see also §3)

| # | Mechanism | Design | St | Failure it could produce |
|---|---|---|---|---|
| C1 | Build-token extraction #1: `/reader-build:([a-z0-9.-]+)/` on fetched HTML (8490) | Row 31 | **W** | Charset is convention vs the token's actual grammar — **this is the shipped bug's site** (fixed charset, still no single definition) |
| C2 | Build-token extraction #2: `/BUILD = "([^"]+)"/` (8508) | Row 31 | **W** | A *second* parser for the same identity, with different rules than C1; the two can extract different values from the same page |
| C3 | Settings-key mapper: `/gurbani-reader:(\w+)-v1/` applied to `SETTINGS_KEYS` (8057, 8061) | Row 24 | **W** | `\w` excludes `-`: any future key like `night-mode-v1` silently fails to map → that setting syncs but never applies, no error logged |
| C4 | `sec_*` field-name construction + slicing: `"sec_paath_" + recId.slice(4)`, `f.slice(10)`, `f.slice(9)` (7743, 8305, 8355) | §2.1 | **W** | Prefix lengths are hand-counted constants at ≥6 sites; one miscount or a new section kind corrupts field↔section mapping silently |
| C5 | `rec_ctx_*` legacy field parse (8303) | §9 migration | **W** | Fallback-read contract with the retired v2 field grammar; a v2-era field that matches neither prefix is dropped without a log |
| C6 | Section-id grammar `paath:` / `bani:` / `free` + `slice(6)` / `slice(5)` in `secName` (2640) | §1.1 | **W** | Same grammar re-derived by slicing at every consumer; no single constructor/parser pair |
| C7 | Head-reason closed enum `REASONS` (2316), enforced in `setHead` (2542) | §1.2 | C | — (enforced, logged on violation — the model the other contracts should follow) |
| C8 | Record version guard `v` | Row 32 | C | — |
| C9 | Audio shard rule: `ang ≤500→1, ≤1000→2, else 3` in `angAudioUrl` (5272) vs URL recogniser `/gurbani-audio-[123]\/ang(\d+)\.mp3/` (1587) | Row 34 | **W** | Two sites must agree on the shard map; re-sharding the audio repos breaks one silently (wrong-repo 404s or unrecognised URLs) |
| C10 | Chunk-JSON URL `BASE + "/chunks/chunk-A-B.json"` constructed at **5 sites** (5177, 5225, 5605, 6184, 8626) | §3.3 | **W** | One format, five copies; a range/format change must be made five times, grep is the only guard |
| C11 | Search-index manifest contract: `VS_BASE` (voice-search repo), `shards[].panktis` cumulative ID ranges (8773–8795) | Row 23 (matcher only) | **W** | External format owned by another repo; a manifest change there shifts every shard boundary here — wrong panktis returned, no version handshake |
| C12 | Deep-link grammar `?ang=1..1430&line=0..500` + strip-after-landing (6947) | Row 4 | **W** | `line ≤ 500` cap is an unexplained constant; arrival still routes through legacy detour machinery (`detourGlf`, `writeFreeAngSlot`) that §1.3 said would be deleted as a stored object |
| C13 | Log export format: local-time stamps (3379) + local-time filename (3394) | §7 | **W** | §7 states exports render in **UTC** with device offset in the header; shipped formatter uses device-local getters — two devices' exports can't be interleaved reliably, the Nov-29 forensic case |
| C14 | Budget day key: `toLocaleDateString("en-CA", {timeZone:"America/Los_Angeles"})` (7219) | §2.4 | **U** | No design rule names the budget day boundary or its timezone. A hardcoded Pacific day + a locale-format string as a *key*: devices/personas outside that assumption, or a browser whose en-CA format differs, split the household day and derate caps wrongly |
| C15 | Paath-name grammar: `/^Sehaj Paath (\d+)$/` normalisation at catalogue load (4014) and rename (4266); rename validation rules (empty/Default/>40/dup, 4259–4271) | — | **U** | Two copies of the name grammar; Gurmukhi-digit or spacing variants in a synced name silently fail normalisation → duplicate numbering |
| C16 | Firestore field/doc naming: progress doc fields, prefs payload, presence fields incl. stop-command | §2.1/§2.3 | **W** | Field names are string literals at each writer/reader; the stop-other-screens command is a convention field — a rename on one side silently kills the feature |

### D. Storage keys — writer/reader pairs

| # | Mechanism | Design | St | Failure it could produce |
|---|---|---|---|---|
| D1 | v3 slices: `v3-sections/journal/anchors/prefs/recent/meta/view/catalogue` via ReaderStore | §1.1 | C | — |
| D2 | Legacy keys still written as projections: `mirror()` (2494), `lsW(PAATHS_KEY)` catalogue projection (2731), `FOCUS_KEY`, `LAST_KEY`, `MODE_KEY`, `RECENT_KEY`, `DETOUR_KEY`, per-ctx keys | §1.4 / §9.2 | **W** | Design §1.4's end-state is mirrors *deleted*; shipped tree keeps projection writers. Two representations of catalogue/focus remain — a future reader of the wrong one re-opens the Nov-29 two-truths class |
| D3 | Log ring `gurbani-reader:log-v1`, cap 1200, append-merge save | §7, §5.4 | C | — |
| D4 | Sync meta (in `META`): `cid` generation/persistence (2329), budget counters, server offset | §2/§7 | **W** | `cid` is the identity behind every "from your phone" float, but the CID→human-name mapping (`byName`) has no stated source or property — floats can misname or always say "another device" |
| D5 | Account park stash keys `acct:<slot>:tmp` / stash, write→read-back-verify (7304–7310) | Row 40, §5.3 | C | — |
| D6 | Multi-tab `storage` invalidation, filter `key.indexOf("gurbani-reader:v3-") === 0` (2769) | Row 39 | C | — (but see D7) |
| D7 | Cross-tab writes to *legacy* keys (D2) by an old build in a second tab | Row 39 | **W** | Invalidation only watches `v3-` keys; an old-build tab writing legacy focus/paaths keys is invisible to the new store until reload |
| D8 | `meta.schemaV` migration gate — literal `3` at write (2429) and check (2441), `CMETA` shape | §9.1 | **W** | Version literal duplicated, not a shared constant; a future bump that touches one site wedges migration |
| D9 | Per-key layout persistence: `layoutKey()` per width class (5035), `parahead-v1`, `fontsize-v1` etc. as raw localStorage outside the store | Row 20/24 | **W** | A parallel prefs universe bypassing `PREF_SET` — these keys don't sync and don't appear in `prefs.change` logs, so "settings don't apply" reports are unreconstructable for them |

### E. Event listeners that can change state

| # | Mechanism | Design | St | Failure it could produce |
|---|---|---|---|---|
| E1 | `storage` (multi-tab) | Row 39 | C | — |
| E2 | Exit paths: **three** `pagehide` handlers (2921 saveFocus-commit, 3371 rlogSave, 7833 flushPush) + `pagehide` presLeave (3493) + **four** `visibilitychange` handlers (2920, 3492, 6902, 7827) | §5.1 | **W** | §5.1 states the *rule* (persist at transition, forced exit flush) but no ordering contract across 7 independent registrations — execution order is registration order by accident. This is the Nov-29 clobber's home class |
| E3 | `online`/`offline` ×5 registrations (7204, 7205, 7829, 7830, 7831) | Row 41 | C | — |
| E4 | `focus` → `checkBuild` + `schedulePush` (7832, 8545) | Rows 29/31 | **W** | Focus is doing double duty as a sync and update trigger; neither row owns the pairing |
| E5 | Keyboard map #1: Space/arrows/Escape→closeSheet (6876); Escape→close pops (4332); Escape→close search (8925); Book keys (8738); jump keys (5973) | — | **U** | **Three separate Escape handlers** + layered surfaces (sheet/search/popup/Book): one Escape can close the wrong layer, two layers, or none, depending on registration order and which surfaces are open |
| E6 | Gesture→`manualHold` listeners: touchstart/touchmove/wheel/keydown (4414–4417), pointerdown clears focus mark (4421) | §9 (position lock) | C | — |
| E7 | Content tap disambiguation: single/double/triple-tap timing on `contentEl` click (4818) + preview handlers on the audio facade (8605–8610) | Rows 4/13 | **W** | Tap-count timing thresholds are constants with no design statement; OS-level click delays or slow devices shift classification (a double read as two singles moves nothing; a triple read as double jumps) |
| E8 | Audio-facade event fan-in: `play/pause/ended/error/seeked/timeupdate/loadedmetadata` registered at ≥6 sites (5988–6176, 8605–8610) on one element | §3.2 | **W** | MediaCore is the designed single machine, but legacy listeners still hang off the same element; a new listener added at the wrong site bypasses the machine's transition log (§7's "a transition that does not emit does not exist" is unenforceable here) |
| E9 | Fullscreen: toggle + `fullscreenchange`→`paintFsBtn` (6935, 6939) + a second `fullscreenchange` timestamp listener (3616) | — | **U** | Fullscreen state feeds the position-lock settle path via a timestamp global set in a different module — an unowned coupling |

### F. Fallbacks and the service worker

| # | Mechanism | Design | St | Failure it could produce |
|---|---|---|---|---|
| F1 | Data fallback chain V4→V3→V2 chunk JSON (4990) | Row 34 | **W** | Chain order stated in a comment; no row tests a mid-chain partial failure (V4 200-but-wrong-shape) |
| F2 | Engine ladder: WebAudio ⇄ element hand-offs (`handToEl`/`handToWa`), streaming path for >25 min | Rows 11/12/19 | C | — |
| F3 | Bani audio second source (mirror host) | Row 34 | **W** | Row 34 promises it; shipped `registerChunks`/audio URLs resolve to `BASE` + the three audio repos only — the mirror path is a test assertion away from being discovered absent |
| F4 | `sw.js` install: per-file `c.add(u).catch(function(){})` (sw.js 39–47) | §4.1 | **W** | Comment/design say a partial shell is worse than none (atomic `addAll`); shipped code **swallows each failure individually** → a shell missing Firebase or the matcher activates happily, and offline cold start (row 26) breaks in ways that only appear offline |
| F5 | `sw.js` `trimCache`: sizes from `content-length` header only (sw.js 84–105) | §4.1/§5.4 caps | **W** | Opaque/cross-origin responses have no readable content-length → counted as **0 bytes** → the 400 MB / 50 MB caps are unenforceable; caches grow until the OS evicts storage — potentially including localStorage heads (rows 1/36) |
| F6 | `sw.js` shell cache: every same-origin GET is `put` into `reader-shell-<BUILD>` with **no trim at all** (sw.js 143–157) | §4.1 | **U** | Unbounded growth within a build's lifetime; combined with F5, storage pressure is unmeasured (`storage.estimate` is a §7 event — no code acts on it) |
| F7 | `sw.js` audio/data match with `ignoreSearch: true` (sw.js 112, 130) | — | **U** | Query-string variants collapse to one cache entry; a future cache-busting `?v=` on audio/data URLs would silently serve the stale copy forever (audio is cache-first, never revalidated) |
| F8 | `sw.js` data path: stale-while-revalidate, network failure returns hit (sw.js 128–141) | §4.2 | C | — |
| F9 | Firestore offline-persistence rejection handling; localStorage write-probe banner | §5.5 table | **W** | §5.5 names both detections; neither a probe nor a banner was found as a distinct mechanism — private-mode/evicted-storage place loss would be silent, the "one unforgivable silence" §5.5 itself names |

### G. Settings, playback conveniences, platform surfaces

| # | Mechanism | Design | St | Failure it could produce |
|---|---|---|---|---|
| G1 | Font steps `FS=[20…48]`, `applyFs`, remote apply via `PREF_SET` | Row 24 | C | — |
| G2 | Speed lists `SPEED_BASE` / `SPEED_ADV` gated by the Advanced toggle (6066); stored speed is a bare string in prefs | Rows 11/24 | **W** | **Value-domain contract across devices:** a synced speed of `3.5` on a device with Advanced off has no matching `<option>` — the control can show blank/reset while the store holds 3.5; no row tests cross-device value domains |
| G3 | Appearance pref vs pure `prefers-color-scheme` CSS (39, 421…) | Row 24 | **W** | Theme is CSS-media-driven while an `appearance-v1` pref also exists — which wins is nowhere stated |
| G4 | Wake lock: requested on boot, any click, visibility return (6891–6904); release re-request only if playing | Row 18 | **W** | Row 18's property is "bound to `playing`"; shipped code requests it **regardless of playback** (any click) — screen held awake while merely reading, against §5.5's low-power intent; the divergence is invisible to the row's test |
| G5 | MediaSession handlers + `setPositionState` from the facade element's `duration`/`playbackRate` (3061–3068, 6176) | Row 17 | C | — (weakness noted: under rendition playback the facade's rate is 1 while media rate is the rendition's — position-state rate can misstate; folded into row 17's path) |
| G6 | Presence + stop-other-screens command path (`presWrite` 8144, stop button, `stopFloat`) | Row 25 | **W** | Stop command rides a presence field by convention (C16); a stopped screen's resume behaviour has no stated property |
| G7 | Chain-stream boundary: passive scroll across Bani boundary vs playback rollover (`chainNext` 1943, stream code 4934+) | Row 4 (R-chain-scroll) | C | — |
| G8 | Voice search: `SpeechRecognition` front-end (8869) feeding the vendored matcher | Row 23 | **W** | Row 23 covers the matcher; the SR layer (Brave's blocked speech service, Firefox's absence — both known field facts) has no designed fallback surface in the matrix |
| G9 | Book mode: zoom steps ±0.25, pan drag, spread paging (8703–8755) | Row 38 | **W** | Row 38 owns entry/exit honesty; zoom/pan gesture mechanics are unowned |
| G10 | "Sync now" button (`syncNowBtn` → `reconcileNow(true)`, 7883) | Gemini amendment, §2 | **W** | No matrix row; its behaviour while gated/exhausted (does it force? spend budget?) is unstated |
| G11 | "Erase this device's saved reading" (7889) | §5.3 rule 6 | C | — |
| G12 | Sign-in/out + auth-state listener; sign-out flush with 1.5 s settle | Rows 10/40/41, §5.3 | C | — |

---

## 2. Ranked risk list (all UNCOVERED / COVERED-WEAK items, worst first)

1. **A4 + C1 + C2 + sw.js token — the update path as a whole.** The shipped loop's fix repaired one regex; the *path* still has three copies of the build token (HTML comment, JS `BUILD`, `sw.js` `BUILD`), two different parsers, and an apply step (reload) that cannot force a waiting SW to activate. Next token-format change or a stuck waiting worker reproduces a notify-loop or a never-applying update. **Likelihood: high — it already happened once; the preconditions remain.**
2. **F4 — SW install swallows per-file failures.** One failed precache (a 404'd versioned Firebase file, a network hiccup during install) yields a partial shell that activates; the failure is discoverable only offline, at 3am, as a broken app. Directly undercuts row 26.
3. **F5 + F6 — cache caps unenforceable / shell cache untrimmed.** Opaque responses count as 0 bytes; the shell cache has no trim. Storage grows until the browser evicts — and eviction pressure is exactly what can take localStorage (the heads) with it. Slow, silent, and aimed at rows 1/36.
4. **E2 — seven independent exit-path handlers, no ordering contract.** §5.1 states the rule; nothing states which of saveFocus-commit / rlogSave / flushPush / presLeave runs first on pagehide, or what happens if an earlier one throws. This is the Nov-29 clobber's home class, still held together by registration order.
5. **B7 — `landJumpFocus` silent give-up.** ~2.9 s of polling, then a jump's focus simply never lands — no log, no float. On slow networks, search and deep-link arrivals (the Pankti Voice Search path) land view-only; the head is somewhere else and the next follow writes from there.
6. **C3 — settings-key `\w+` mapper.** Any future hyphenated settings key syncs but never applies remotely, with no error anywhere. A one-character future change arms it.
7. **G2 — cross-device speed value domain.** Synced `3.5` + Advanced off on the receiving device = control/store disagreement at the exact surface row 24 claims to cover.
8. **C14 — budget day key.** Hardcoded `America/Los_Angeles` + locale-string-as-key, with no design rule for the day boundary. Household devices that disagree on "today" derate the shared cap wrongly (row 29) — and quota exhaustion is Gemini's predicted next failure.
9. **C4 + C6 — section/field grammar by string surgery.** `slice(4/10/9/6/5)` constants at many sites encode the `sec_*` / `paath:` grammars by hand-counted convention. One new section kind or prefix change corrupts mappings silently.
10. **A12 — §6 float law unimplemented as a mechanism.** Four independent surfaces, no queue, no night damping in code. The owner's canonical use is half-asleep at 3am; a heal float + toast + update float can stack there, and informational floats are *not* deferred at night as designed.
11. **B8 — no hourly build check.** §5.2 promises it; code checks on focus + boot only. A long-lived desktop tab (the incident device class) can run a stale build for days.
12. **D2 + D7 — legacy projections persist.** `mirror()`/legacy keys remain live writers, and multi-tab invalidation ignores them. The two-truths architecture the rewrite existed to kill is reduced but not gone; every future feature must know which representation to read.
13. **E5 — triple Escape handlers over layered surfaces.** Wrong-layer or double closes; friction-class, but at the exact surfaces (sheet/search/Book) the reader uses nightly.
14. **B6 — scroll-settle poll cap.** The 30-tick forced release re-admits the misclassification the mechanism exists to prevent, on slow/heavy pages (long Angs, low-end phones).
15. **F7 — `ignoreSearch` cache collapse + cache-first audio.** Any future `?v=` cache-bust on audio/data is silently defeated; stale audio for an Ang would be permanent until cache eviction.
16. **C13 — log exports in local time, §7 says UTC.** Cross-device forensic interleaving (the Nov-29 method) is unreliable by format; two exports of the same event sort differently.
17. **D4 — CID→device-name mapping unowned.** Every heal float's "from your phone" wording depends on it; if the mapping is absent the float says "another device" forever (weaker than the §6 wording law promises), and if it's wrong it misattributes.
18. **B1 — 45 s prefetch threshold at 4×.** ~11 real seconds of headroom for a chunk decode+render; on a slow phone this is the gapless row's unexamined dependency.
19. **A8 — `syncNote` last-writer-wins across ~10 async writers.** The note can assert a sync class that stopped being true; the reader's only sync truth surface, unowned ordering.
20. **F9 — §5.5 detections (storage probe banner, persistence-rejection note) not found as mechanisms.** If absent in fact, private-mode place loss is silent — §5.5's own "one unforgivable silence."

---

## 3. Format-contract pairs held by convention only (no single shared definition)

The shipped bug's class, enumerated. Each pair/triple must agree on a format; agreement is by copy-paste and grep, not by one definition both sides import.

| # | Contract | Sites that must agree |
|---|---|---|
| P1 | Build token grammar + value | HTML comment (line 2) · JS `BUILD` (8476) · `sw.js` `BUILD` (sw.js 17) · parser C1 (8490) · parser C2 (8508) — **five sites, two parsers, three copies** |
| P2 | SW cache-name grammar `reader-shell-<BUILD>` + retirement rule | `sw.js` 18, activate sweep (sw.js 51–59) · page-side update logic assumes old caches retire |
| P3 | Settings key grammar `gurbani-reader:<word>-v1` | `SETTINGS_KEYS` literals (7529) · the raw-localStorage writers of those keys · mapper regex C3 (8057/8061) · Firestore settings payload field |
| P4 | Section-id grammar `paath:<id>` / `bani:<id>` / `free` | Store constructors · `secName` slicing (2640) · sync field builder · `notifyRemote` prefix tests (2633) |
| P5 | Firestore section-field grammar `sec_paath_<id>` / `sec_bani_<id>` / `sec_free` | Builders (7743, 7758, 7767) · parsers (8303–8355) · slicing constants 4/9/10 |
| P6 | Head-record shape `{v,item,mode,idx,start,pv,actTs,dev,reason,intentTs}` | `setHead` writer · `glfToRec`/`recToGlf` converters · cloud apply · journal replay · mirror projection (D2) |
| P7 | Audio shard map (Ang→repo 1/2/3) | `angAudioUrl` (5272) · URL recogniser (1587) · the three GitHub audio repos' actual contents |
| P8 | Chunk-JSON URL + range grammar `chunk-<a>-<b>.json` | 5 construction sites (C10) · the Checker repo's published files |
| P9 | Search manifest grammar (`shards[].panktis`, cumulative IDs) | Voice-search repo publisher · loader (8788) · `shardForId` (8795) |
| P10 | Presence field grammar incl. stop-command + per-CID fields | `presWrite` (8144) · presence readers/pruners · stop sender · `stopFloat` receiver |
| P11 | Paath-name grammar `Sehaj Paath <n>` + Gurmukhi digit rendering `paNum` | Catalogue normaliser (4014) · rename validator (4266) · every display site |
| P12 | Schema version literal `3` / `schemaV` shape | Migration writer (2429) · gate check (2441) · §9.1's described gate |

**Recommendation shape (for the design, not this report):** each pair needs what C7 (the reason enum) already has — one definition site, enforcement at the boundary, and a log line when agreement fails. P1 should be the first: it is the only contract that has already produced a field bug.

---

## 4. What is genuinely sound (for the record)

The core the design actually claimed is covered and, in the code, enforced: the closed reason enum with rejection logging (C7), the version guard (C8), transactional account park with read-back verify (D5), multi-tab invalidation for v3 slices (D6/E1), error classification + regate debounce (B12/E3), the sync envelope's intervals and gates (B4/B5), chain-boundary reconciliation (G7), and the heal float itself (A1). The gaps are not in the designed core — they are, uniformly, in the inherited and auxiliary machinery around it, which is precisely where the design's inventory stopped.
