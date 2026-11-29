# Gurbani Reader — Audit A36: Reading Experience (Angle 3) + Observability (Angle 6)

App audited: `~/workspace/gurbani-reader-repo/index.html`, 8,287 lines, build `2026-11-29-v2-rewrite` (line 2, `BUILD` line 7878).
Method: **audit only, no code edits.** Every claim in `UIUX-AUDIT.md` §§B–C (written against the old 7,397-line `sync4-headfix` build) was re-checked against the shipped v2 code, not repeated. Where the prior audit is now wrong, this file says so explicitly.

**Counts — Angle 3:** 4 design-flaw · 5 guarantee-missing · 6 property-at-risk · 8 sound (verified).
**Counts — Angle 6:** 3 design-flaw · 5 guarantee-missing · 3 property-at-risk · 4 sound (verified).
Ranking key: **design-flaw** = mechanism itself produces the wrong outcome · **guarantee-missing** = property held by a path with no enforcing mechanism · **property-at-risk** = mechanism exists but has a hole/timer/cache that can void it · **sound** = mechanism verified in shipped code.

---

# ANGLE 3 — READING EXPERIENCE

## Design-flaw

### A3-1. Triple-tap preview still permanently steals the head and playback position — prior D2 NOT fixed
- Location: `pvStart()` ~L7941–7955, `pvFinish()` ~L7917–7925.
- Evidence: `pvStart` does a full double-tap equivalent — switch/seek, `playAudio()`, `manualHold=false`, `savePlace()`, `saveFocusLine(rec.line,"tap")` — i.e. it **writes the head** through `ReaderCore.setHead`. `pvFinish` only clears the timer, restores the rate via `applySpeed()`, and hides `#pvToast`. No snapshot of `{item, t, head, playing}` exists anywhere in the module, so nothing can be restored. The module's own header comment ("a clear listen without breaking the flow… the reader's own speed resumes from that same spot") describes only the *rate*; the head/position theft is silent in the comment and in the UI.
- Violates: head moves only via follow-along, audio-bar seek, double-tap, or assign. A preview is listen-and-return.
- Correction: snapshot head+position+play-state in `pvStart` and restore all three in `pvFinish` via the jump machinery — or stop calling `saveFocusLine` and label it an intentional jump.

### A3-2. ਰੱਖਿਆ ਦੇ ਸਬਦ still missing entirely — prior B5 NOT fixed
- Location: `BANIS` L1323–1332 (8 entries: japji, jaap, tav, chaupai, anand, rehraas, sohila, sukhmani); grep `rakhia`/ਰੱਖਿਆ: zero hits.
- Evidence: the Bani is unreachable — no Library entry, no slot, no chain handling. The one prior-audit fix that *did* land here is cosmetic: the count label now derives from `BANIS.length` (L1782), so the UI honestly says "Nitnem Banis · 8" about an incomplete catalogue.
- Violates: owner's source-exact Bani list has nine names, including ਰੱਖਿਆ ਦੇ ਸਬਦ.
- Correction: add the Bani definition (folder/file/timings) to `BANIS`; the derived label and chain/pager plumbing then follow automatically.

### A3-3. Desktop sheet still floats over the reading column at minimum desktop widths — prior C6 only half-fixed
- Location: rail sheet block L856ff (`.sheet{right:68px;width:280px}`, scrim forced `opacity:0;pointer-events:none` in this tier); measure block L918–920 (`main{max-width:592px}` at 1024–1399px landscape).
- Evidence: the duplicate 400px dock block *was* deleted (one author now — that part of C6 is fixed). But the geometry claim in the surviving comment ("the panel floats in the right margin, over the margin") is arithmetically false at the tier's floor: at 1024px wide, a centred 592px column leaves 216px per side; the panel needs 68+280 = 348px. It overlaps the Gurbani column by ~132px, is non-modal, and can only be cleared by closing it.
- Violates: side menu must never block the Gurbani.
- Correction: below ~1280px, shrink/shift the reading measure while the sheet is open (through `settleLayout()`, never a raw scroll move) or dock the panel in-flow.

### A3-4. Search and deep-link arrivals bypass the one head door — presentation code still mutates state directly
- Location: search `openHit()` L8173–8188; deep-link arrival L6618; contrast `ReaderCore.setHead` L2292ff (the "one door" every other writer uses).
- Evidence: `openHit` assigns `detourGlf = {…, start:null, …}` directly and persists it via `writeFreeAngSlot()` — no `setHead`, therefore no displaced-head archive, no journal entry, no intent stamping, no `head.move` log with a reason. The prior B17 repair (backfill `detourGlf.start` in the render gate, L4390–4391) mutates only the in-memory object when the landed line happens to be the focus line; it never re-writes the free slot, so the persisted record keeps `start:null` until some later unrelated save. The deep-link path at L6618 has the same shape and no backfill site at all.
- Violates: single-writer design for heads (the rewrite's own core invariant); a targeted arrival is a head move and should be indistinguishable in kind from a tap.
- Correction: route targeted arrivals through `ReaderCore.setHead("free", …, "jump")` after `loadAng` resolves the line's `start`, and persist that record — delete the direct `detourGlf` assignment.

## Guarantee-missing

### A3-5. Remote highlight-mode apply changes the variable but not the highlight
- Location: `rehydrateSettings()` hlmode branch L7401: `hlMode = hm; paintHlSeg();` — nothing else.
- Evidence: the local setter (L6084–6090) calls `clearFollow()` before repainting, because `.current`/`.now` classes painted under the old mode are owned by the old mode's painter (`clearFlash` comment L4004, follow painters L6094ff, L6456ff). The remote path skips `clearFollow()`, so a remote Off/Sentence→Word change leaves stale sentence classes that the word painter explicitly refuses to remove (`hlMode !== "sentence"` guards, L6460–6478) — a phantom highlight that survives until the line scrolls away. No `settleLayout`/recheck is needed, but a mode change is a painter change and must reset the painters.
- Correction: mirror the local setter in the remote branch: `clearFollow()` then `paintHlSeg()`.

### A3-6. Remote appearance/falloff applies never pass through the position lock
- Location: `rehydrateSettings()` L7402–7403 → `applyAppearance()` L6064–6070 (toggles classes, `paintAppBtn()`, `paintNightFalloff()` only); `setFalloff()` L6025ff.
- Evidence: every other geometry-affecting remote key routes through the lock — fontsize via `applyFs()` → `settleLayout()` (L2614), parahead via `setParaHdr()` → `applyLayoutClass()`+`settleLayout()` (L5983–5985). Appearance/falloff change veil geometry and (day↔night) scrollbar/contrast rendering, yet no settle runs: if the reflow shifts the head, only the ordinary scroll/`lockRecheck` timers (which stand down after 2s, see A3-8) could notice, and nothing arms them.
- Correction: end `rehydrateSettings()` with one unconditional `settleLayout()` — the lock is already the designated single chokepoint; remote settings should not each have to remember it.

### A3-7. Layout mode is device-local while its sibling header style is synced — an undesigned split
- Location: `SETTINGS_KEYS` L7076 (8 keys, includes `parahead-v1`, excludes both layout keys); `LAYOUT_WIDE_KEY`/`LAYOUT_NARROW_KEY` L4679; prior C2 noted the same gap.
- Evidence: paragraph/print choice per size-class is never in the sync record, never rehydrated, and nowhere documented in-code as intentionally local — while `parahead`, a sub-setting of the same Display section, *is* synced (and now correctly rehydrated, L7405–7408). A reader who sets Print on the desktop silently gets Paragraph on the phone with no rule anywhere saying that is intended. Either answer is defensible; having no answer is the flaw.
- Correction: decide in one line — add both layout keys to `SETTINGS_KEYS`+rehydrate, or stamp the keys' definition comment "device-local by design".

### A3-8. Spacer height caches are never invalidated on geometry change; the lock's guard window is the only defence, and it expires
- Location: `pruneStream()` L4986ff (`state.angHeight[a] = h` measured at prune time), Bani twin L5179ff; `lockRecheck()` L3430ff (drift branch returns if `Date.now()-lockSettleAt > 2000`); `rehydrateSpacer()` L4995ff (calls `lockRecheck()`).
- Evidence: spacer heights are measured under whatever font/layout/geometry was live when the section was pruned, and are reused verbatim on rehydration. The prior C15 fix is real — an *owed* placement (`headPlaceWanted`) is now a debt dropped only on token change or a hand gesture, not at 5s. But the *placed-head drift* branch still stands down after 2,000ms: a spacer rehydrating at 2.5s (cold chunk fetch) with a stale height shifts every line below it, `lockRecheck` returns at the 2s check, and the reader's only recovery is the Recenter pill.
- Violates: no layout change may force a Recenter press.
- Correction: version the height caches by a geometry key (font step + layout class + width, cf. the key already built at L6231) and discard mismatched heights on rehydrate; keep the 2s drift window as backstop only.

### A3-9. Book × follow-along / Book × Bani-chain are interactions nobody designed, only fenced off
- Location: `openBook()` L8066ff (Ang-mode only, pauses playback, never resumes on exit); `closeBook()` L8078ff; `settleLayout()`/`lockRecheck()` book guards L3412, L3433, L3437.
- Evidence: Book is reachable only in Ang mode (`bookEligible()` + `state.mode!=="ang"` return), so a Nitnem chain reader gets no Book at all and the seg button is merely disabled (L5914) — no stated rule. Entry pauses playback; exit (L8086–8087) either `userLoadAng(bookLeft)` — converting *browsing spreads* into a deliberate navigation that re-seeds the head to that Ang's first line — or `settleLayout()`, and in neither case resumes what Book paused. Follow-along state (`hlMode`, tracker) is guarded against Book but never specified across it: open Book mid-follow, close it, and the tracker restarts from a paused, possibly re-seeded position by accident of these fences, not by a decision.
- Correction: state the two rules in the Book header comment and code them: (1) spread-browsing is not navigation — exit restores the pre-Book stream/head unless the reader explicitly chose "read here"; (2) playback paused-by-Book resumes-on-close or the pause is announced as the reader's.

## Property-at-risk

### A3-10. Mool Mantar ੴ enlargement still fails on the unmatched-token path — prior C17 only partially fixed
- Location: `.line.mool .w.ik` CSS L578; explicit `.ik` marking in the matched-token paths L4193, L4755, L4943, book L8009 — but the unmatched fallback in `buildLinesInnerAt()` L4945ff/`buildLinesInner` equivalents pushes `esc(tok)` as a **bare text node**.
- Evidence: the fix correctly replaced `:first-child` with an explicit class *when the token matches the aligned word list*. If the opening ੴ token is ever unmatched (timing-data drift — the exact condition C17 worried about), it renders as bare text with no `.ik`, and no other word gets the class either (the `moolIk` flag is consumed only on a match/startswith check inside the span paths). Better than mis-enlarging the next word, but the ceremonial 1.45× is still data-dependent, not guaranteed.
- Correction: in the bare-text fallback, wrap a leading ੴ token of a `mool` line in `<span class="w ik">` explicitly.

### A3-11. `updatePager` is still a monkey-patch, and its wrapper still mutates state — prior C13 fixed the painter, not the pattern
- Location: `updatePager = function(){ _updatePager0(); paintAngSides(); if(!islandLanded && …){ islandLanded = true; islandPing(); } }` L3561/L3580.
- Evidence: `paintAngSides()` itself is now sound — it derives pill disabled/label state from the model (`viewAng`/`state`, BANIS index), not from the hidden pager's DOM. But the landing side-effect (`islandLanded`, `islandPing()` timers) still lives inside a *paint-path wrapper* reassigned after definition, so pill/island behaviour still depends on call-time binding and any future direct `_updatePager0()` caller silently loses the island flash.
- Correction: call the island landing from the navigation/landing code that knows a landing happened; leave `updatePager` a pure painter composition.

### A3-12. Presence whole-map write can still erase a concurrent screen — prior B8 NOT fixed
- Location: `presWrite()` L7585–7613: rebuilds `pres_<id>` from `presSeen` (last-received snapshot) + own entry and overwrites the whole field with merge.
- Evidence: two devices writing from snapshots taken before each other's latest write still drop each other's fresh entries; the dropped screen reappears only on its next 45s tick. Impact is bounded (Library counts / assign warning under-report for <45s, and the playing-window race in B6 *is* fixed — see Sound), but the assign warning's correctness still rests on this map.
- Correction: write only the own-CID sub-entry (per-CID field) and prune stale foreign entries on read only, as `screensOn()` already does.

### A3-13. One undefined CSS variable survives in the Book/menu icon — prior C7 mostly fixed, one residue
- Location: L1031 `fill="var(--surface)"` on the sliders SVG; `--surface`/`--border` are defined nowhere (palette is `--paper`/`--hairline`/`--sheet-bg`).
- Evidence: all four Book CSS sites from C7 now use defined variables; this single SVG `fill` is invalid at computed-value time, so the two slider knobs render with the default fill instead of the surface colour. Cosmetic, but it is proof the undefined-variable class was swept by eye, not by check.
- Correction: replace with `var(--paper)`; add a one-line grep for `var(--(surface|border))` to the deploy check.

### A3-14. Chain × assign and chain × pager are safe only because assign is hard-refused in Bani mode — the chain's own pankti can never be assigned
- Location: assign refusal L3183 (`f.mode==="bani"` → toast, close) and save-button suppression L2808–2811; chain stream is Bani mode throughout (`BANI_CHAIN` L1777, append/prepend L5188ff).
- Evidence: this is the owner's rule (Paaths are Ang-only) correctly enforced — but it interacts with the chain undesignedly in one place: a reader mid-chain who taps the (hidden) assign affordance's keyboard/popup equivalents gets a refusal that names Nitnem generally, and `assignRec` captured in Ang mode is discarded silently if the popup is used after a mode switch (`assignRec=null` with no log/toast naming the discard). Low impact, held by the refusal, not by a designed chain rule.
- Correction: clear `assignRec` on every mode/section switch at the switch site, not at the assign site.

### A3-15. Font-step placement still runs two mechanisms on one path — prior C16 narrowed, not closed
- Location: `applyFs(user)` L2595ff, esp. L2614–2615: `placed = settleLayout()`; `if(!placed && aEl && (!user || manualHold)) compensateScroll(drift)`.
- Evidence: the shipped code now restricts drift compensation to `!user || manualHold`, which removes the worst C16 case (owed placement). But for a *user* font change where `settleLayout` returns false for a non-hold reason other than manualHold (e.g. `pendingRestore` early-return in `settleLayout` L3408), compensation is skipped *and* no placement is owed — `headPlaceWanted` is only set inside the branch `pendingRestore` bypasses. The line can drift with neither mechanism owning it until the next settle.
- Correction: have `settleLayout` return *why* it did not place (pending / hold / owed) and let `applyFs` act on the reason, not on a boolean.

## Sound (verified against shipped code — prior claims now false if repeated)

- **S-A3-1. Position-lock core + C15 debt semantics.** `settleLayout()` L3405ff is the single chokepoint; `zoneRefresh()` re-derives the focus band from live geometry on every settle; owed placement survives until token change or hand gesture (L3440ff). Prior C15's 5s drop is gone.
- **S-A3-2. Prior C3 (rollover yank) fixed.** `resetView(deliberate)` L2659 clears `manualHold`/`viewMark` only when `deliberate`; render/rollover callers pass `false` (L4804, L5078), navigation passes `true` (L4244).
- **S-A3-3. Prior B1/B2/B3 (synced settings) all fixed.** Font branch uses real `FS[]/fsIdx/applyFs` (L7393); advanced is applied *before* speed and the remote path never writes `speed-v1` (L7397–7399); parahead rehydrates live via `setParaHdr` (L7408). See A3-5/A3-6 for the two branches that still under-finish.
- **S-A3-4. Prior C4/C5 (chrome tiers) fixed.** Desktop rail now requires `min-height:501px` (L856) so it cannot collide with the phone rail (`max-height:500px`, L966); the 761–1023px landscape tier has its own rail block with pager hidden and pill chevrons shown (L926ff).
- **S-A3-5. Prior C8/C9/C10 (Book) fixed except A3-9's design gap.** Fetch failure propagates, un-caches, and paints an in-page error with Retry (L7986ff, L8045ff); zoom has clamped pointer-drag pan and swipe is suppressed while zoomed (L8059ff, L8106); exit routes through `userLoadAng()`/`settleLayout()` (L8086–8087).
- **S-A3-6. Prior B6/B7/B10/B11/B12/B13/B14 fixed.** Presence refresh 45s < 60s playing window (L7630) and `liveElsewhere` derives from the single `pres_` map (`screensOn` L3106ff); shard rejections delete `shardPromises[file]` (L8156); in-flight searches queue the latest query (L8206, L8220); `withV2` fetches each overlay independently with a 6s race and per-overlay fall-through (L4650ff); stream failures toast (throttled) + log (L4671); `checkBuild` has no `!user` gate and surfaces `#updFloat` on the reading surface (L7880ff). PWA surface also now exists: manifest link + `theme-color` L8/L13 and `manifest.webmanifest` in repo.
- **S-A3-7. Bani names + chain order exact.** The 8 present Banis are source-exact — ਤ੍ਵਪ੍ਰਸਾਦਿ ਸ੍ਵਯੇ with **no** Sahib, ਕੀਰਤਨ ਸੋਹਿਲਾ with **no** Sahib (L1323–1332). `BANI_CHAIN = [japji, jaap, tav, chaupai, anand, sukhmani]` L1777, Rehraas/Sohila standalone; the pager-vs-chain ordering difference is now an explicitly documented distinction (navigation vs rollover, L1772–1777), not an accident. (Completeness failure is A3-2.)
- **S-A3-8. Vendored matcher independence from vishraam — verified byte-identical.** `md5(search-matcher.js) = 5d6abd10…` and `md5(search-transliterate.js) = 1cf4706a…`, both identical to `~/workspace/gurbani-voice-search/src/matcher.js` / `transliterate.js`. `foldWord` (matcher L65–79) *strips* `;.,` and danda characters rather than depending on them, with the no-vishraam-dependence constraint stated at matcher L33–37. Prior C18 (unscoped gestures) is also fixed: `isPageGesture()` L4060ff excludes inputs/selects/textarea/sheet/pop/search/book/player.

---

# ANGLE 6 — OBSERVABILITY

Standard tested: **can each Nov-29 incident failure class be reconstructed from the exported `rlog` alone** — head clobber, silent apply, gate bypass, settings corruption, playback-engine switch, clock disagreement. The log: `rlog` L3000–3022, 1,200-entry ring in `localStorage` key `gurbani-reader:log-v1`, 1.5s debounced persist, `pagehide` flush, per-entry `{t: Date.now(), sid, lv, ev, d}` with string values truncated to 140 chars, export via `logText()` L3023ff (local-time, no timezone/offset). ~68 `rlog` call sites, heavily concentrated in sync/Core/store.

## Verdict per failure class

| Class | Reconstructable from export alone? |
|---|---|
| Head clobber | **Mostly yes** — `head.move` (coalesced), `sync.push`/`sync.recv`/`sync.keep`/`sync.apply` with heads, `core.repair`, `place.save`, `boot.restore`, `sync.reconcile{healed,adopted,published}`. Exceptions: A6-4, A6-5. |
| Silent apply | **No for settings/list values** — A6-1. Heads: yes (`sync.apply` + float path logged via `head.move` reason `remote-apply`). |
| Gate bypass | **Partially** — gate lock/unlock is logged, but every *push decision* that skips is silent: A6-2. A bypass would be visible only as an unexplained `sync.push`. |
| Settings corruption | **No** — A6-1. No event carries a settings key's old/new value anywhere in the log. |
| Playback-engine switch | **No** — A6-3. Zero events for `handToEl`/`handToWa`/element-vs-buffer load/decode fallback. |
| Clock disagreement | **Partially** — `clock.skew` exists but is throttled, conditional, and the export itself is not mergeable across devices: A6-6. |

## Design-flaw

### A6-1. Settings applies and pushes carry no values — settings corruption is invisible by construction
- Location: `sync.push` log L7309 (logs `recs` names + ctx `heads` only; `pushHeads` built exclusively from `ctx:` records L7298ff); `sync.recv` for settings/list L7770 (rec name + `_by` only); `rehydrateSettings()` L7389–7409 — **every branch is `try{…}catch(e){}` with no `rlog`**, including the branches that were B1/B2/B3.
- Evidence: a recurrence of B2 (speed corrupted by apply ordering, then pushed back to the cloud) would appear in the export as two unremarkable `sync.push {recs:[…,"settings"]}` lines with identical shape to a healthy push. Neither the received values, the applied values, nor a rehydrate failure (swallowed per-branch) is ever recorded. The UI toast (L7504) names changed keys to the *reader*, but toasts are not logged — the one channel that leaves the device omits exactly this class.
- Correction: log one `settings.apply`/`settings.push` event carrying a per-key `{old,new}` diff (values are short enums/numbers — no size excuse), and `rlog("error","settings.rehydrate",{key,msg})` in each branch catch.

### A6-2. Gate-bypass reconstruction fails because all push *skip* decisions are silent
- Location: `pushNow()` L7234ff — silent `return`s for `!user||!db||applying||!hydrated`, owner-uid mismatch (L7240), per-record skip for `ctx:` while `!headSettled` (L7246), no-data, and canon-equal (L7250); empty-update return L7282. Gate state changes *are* logged (`sync.gate`/`sync.regate` L7348ff, L7691ff).
- Evidence: from an export you can see the gate locked/unlocked and that a push happened — but not *why a push did not happen*, nor whether a given `sync.push` was preceded by the required settled pull in that session, without hand-correlating timestamps across three event types. If a future bug pushed a head while `headSettled===false`, the export would show a normal-looking `sync.push` with heads; nothing records the gate's state *at the moment of the push*.
- Correction: stamp `sync.push`/`sync.push.fail` with `{headSettled, hydrated, syncGen}` and add one deduped `sync.push.skip {why}` event (same sig-dedupe pattern already used for `pres.write` L7611).

### A6-3. Playback-engine switches are completely unlogged — the engine class has no witness
- Location: engine L1340–1750 — `handToEl()` L1504, `handToWa()` L1520, `load()` mode selection, decode/`loadWhole` fallbacks, chunk-duration adoption (L1561ff, silently rewrites `trk` chunk `dur`/`start`/`total` from decoded durations): **zero `rlog` calls** in the engine except `audio.chunkfail` L1585 and the throttled listener-error `audio.emit` L1387. `play`/`pause` logs L5776–5778 carry `{mode,item,at}` but not `transport` (`audio.transport` exists, L390 in engine exports), rate, or chunk index.
- Evidence: prior D1's failure shape — playback silently on the native element instead of the sample-exact buffer engine — is *still the designed behaviour at non-1× rates* in this build (`useEl` hand-off, L1414, L1733ff), and if it ever happened at 1× (decode failure fallback) the export could not distinguish it from healthy WebAudio playback. Likewise a chunk-duration adoption that shifts the follow-along clock leaves no trace.
- Correction: one `audio.engine` event on every transport transition `{to:"wa"|"el", why, item, rate}` and one `audio.chunk.adopt {idx, manifestDur, decodedDur}` on adoption; add `transport`+`rate` to `play`.

## Guarantee-missing

### A6-4. Same-line remote actTs bumps change the winner without a `head.move`
- Location: `ReaderCore.setHead` same-line remote branch L2314–2324: builds `bumped`, `saveSections()`, `mirror()`, `syncDirty()`, returns `true` — **no `logHeadMove` call** (that call exists only on the different-line path, L2360).
- Evidence: the head's *position* didn't change, but its `actTs`/`dev` did — which decides every future `winner()` comparison (L2448ff). A post-mortem asking "why did device A's older line beat device B's newer one?" can hit a bump that exists in no log.
- Correction: log `head.bump {section, actTs, dev}` in that branch.

### A6-5. Journal-based recovery is silent at the point of repair
- Location: `repairFromJournal()` L2425ff calls `setHead(…, "remote", {…, silent:true, fromJournal:true})`; `handleDoc` first-settle L7740ff logs only the aggregate `sync.reconcile {healed:[sec…]}` (section names, no from/to).
- Evidence: `silent:true` suppresses the float (correct UX), and `head.move` *does* fire if the line differs — but it fires with reason `remote-apply`, indistinguishable from a live cloud apply. The export cannot tell a journal resurrection from a remote device's write, which is precisely the distinction the Nov-29 post-mortem needed. `fromJournal` is carried in opts and dropped.
- Correction: pass the provenance into `logHeadMove` (`reason:"journal-repair"`) — one field, no new event type.

### A6-6. Exported timestamps cannot be merged across devices — clock disagreement defeats its own log
- Location: `rlog` entry `t: Date.now()` L3010 (device wall clock, no offset); `logText()` L3024ff renders local time with **no timezone or UTC offset**; server-offset estimate lives in `window.__readerServerOffsetMs` (L2442ff), never written to any entry or export header; `clock.skew` L2328ff is logged only inside non-remote `setHead`, only when `|skew|>5s`, throttled to 60s.
- Evidence: the incident workflow is "export phone log + desktop log, interleave them". With either clock wrong — one of the six classes under test — the interleave is wrong and nothing in either file says by how much, except a `clock.skew` line that exists only if that device happened to set a head while skewed. `app.boot` (L3056) carries `sid`, device name, UA — but not the offset or the build (build is a separate `app.build` event inside the sync closure, L7879, and can be evicted independently of `app.boot`).
- Correction: stamp every entry with the current server-offset estimate (or stamp `app.boot` with `{build, tzOffsetMin, serverOffsetMs}` and re-stamp on offset change); render exports in UTC with local time in parentheses.

### A6-7. The ring is still shorter than the incidents it exists for, and its persistence can fail silently
- Location: `RLOG_CAP=1200` L3000; `rlogSave()` L3004 — `catch(e){}` **empty**: a quota failure (the log shares `localStorage` with sections/journal/ctx records) drops the entire persist with no signal anywhere; persist is debounced 1.5s (L3013) so a crash/kill loses the tail despite the `pagehide` flush; `logClear` L3053 wipes the ring leaving no tombstone entry.
- Evidence (rate math): during follow-along playback the recurring sources are `head.move` coalesced to 1/5s ≈ 12/min, plus a `sync.push` per changed-head flight (push cadence 2.5s reconcile, L7331) — conservatively ~15–25 entries/min while playing. 1,200 entries ≈ **under 1–1.5 hours of continuous playback**, vs a 4h07m Sukhmani session or an overnight Sehaj Paath session — the Nov-29 incident family is *multi-hour, multi-session*. The comment at L3000 fixed the 300-entry version of this problem by 4×; the timescale mismatch remains by ~3–4×.
- Correction: make the ring event-aware (never evict `error`/`warn` or first-of-session `app.boot`/`app.build`/`boot.restore` before info spam), log a `log.evict {dropped:n}` marker when the cap trims, and surface `rlogSave` failure on the sync-health dot — silent log loss must itself be observable.

### A6-8. Whole decision surfaces have no events at all: layout lock, follow highlight, search/voice, Book, local settings
- Location: grep over all `rlog` sites — no events for: `settleLayout`/`lockRecheck` outcome (placed / owed / drift-corrected / stood-down), `manualHold` transitions, `viewMark` restore, layout flips (`flipCheck`), local font/appearance/falloff/hlmode changes, Book open/close/spread-error, search query/result-count/shard failure (the search IIFE L8130ff has zero `rlog`; shard failures surface only as UI status), voice-recognition errors.
- Evidence: an Angle-3 failure (head drifted after a rotation; highlight stuck after a mode change — cf. A3-5/A3-8) leaves an export whose head record is perfectly consistent — the *presentation* failure class is invisible, so it will be misdiagnosed as a sync/head failure, as playback-vs-data was on Nov 27 (Ang 196).
- Correction: one low-rate `layout.settle {placed, owed, driftPx, manualHold}` per settle (deduped by outcome sig, like `pres.write`), one `settings.local {key,old,new}` in the local setters, one `search.run {chars, hits, shardsFailed}` per search.

## Property-at-risk

### A6-9. Presence logging dedupe hides identity changes; presence *writes* remain unlogged noise on the server side
- Location: `pres.write` log sig = `playing + ":" + screensCount` L7610–7611.
- Evidence: the dedupe correctly stopped the 45s-tick spam (prior concern inverted — log noise from presence is now *low*). But a screen swap at constant count (device A leaves, device B joins, same `playing`) produces no entry, so "which screens were present when the assign warning should have fired" is not reconstructable. The Firestore presence *writes* themselves still occur every 45s per device regardless of the log.
- Correction: include a sorted hash of foreign CIDs in the sig.

### A6-10. Log payloads are lossy in ways that bite exactly the forensic fields
- Location: `rlog` sanitiser L3008: any string value >140 chars is sliced (pankti previews `pv` survive, barely; UA is pre-sliced to 80 at L3056); if `d` fails `JSON.stringify` (circular), `clean=null` and the event is recorded **with no payload and no marker that it was dropped**.
- Correction: on sanitise failure, record `d:{dropped:true}` instead of `null`.

### A6-11. Two tabs share one ring with independent in-memory buffers — entries can be lost by overwrite, not just eviction
- Location: `rlogLoad`/`rlogSave` L3003–3004: each tab caches `rlogBuf` once and later writes `buf.slice(-CAP)` wholesale to the same `RLOG_KEY`.
- Evidence: the rogue-tab scenario the owner already hit for sync (two tabs, one profile) applies to the log itself: tab B's save overwrites tab A's entries written since B loaded. `sid` distinguishes sessions *that survive*; it cannot resurrect overwritten ones. Combined with A6-7, the export from the very device that misbehaved is the least trustworthy copy.
- Correction: append-merge on save (re-read key, merge by `t+sid`, then trim) — the same last-writer problem the sync rewrite just eliminated, in miniature.

## Sound (verified)

- **S-A6-1. Head-clobber core trail is genuinely reconstructable.** `head.move` with `{section, reason, from, to, final}` and 5s follow-coalescing that always logs item changes and forced finals (L1966–1975); `place.save` on hide/pagehide naming the place written *and* the head at that moment (L2579ff); `boot.restore` once per boot (L6710); `sync.push` carrying per-Paath heads (L7309). This is the Nov-29 lesson actually implemented.
- **S-A6-2. Gate lifecycle + recovery are logged.** `sync.gate`/`sync.regate` on wake/manual/reconcile/settled-pull/watchdog-settings-only (L7348ff, L7371, L7691ff), `sync.recover`/`sync.recover.done`/`sync.recover.settled`, `sync.pending.clear {ms}`, `net.online/offline`, `app.visibility`. (Decision-level gaps are A6-2.)
- **S-A6-3. Store failures on the critical keys are logged, not swallowed.** `store.read`/`store.write` for sections/ctx/focus/last/meta/jumps/recent with key+message (L1924, L2049, L2137, L6865, et al.) — settings keys are the exception (A6-1), head/place keys are covered.
- **S-A6-4. No server-side log exists — stated as a fact, not a gap in the code's own terms.** Grep: no analytics/beacon/log-upload endpoint anywhere; Firestore holds *state* (progress doc), not a log, and has no write history. The journal that powers recovery is on-device only and is **not** part of the export. Any incident whose only witness is a device the owner cannot export from (lost, cleared via `logClear`, or overwritten per A6-11) is unrecoverable in principle. Correction (design-level, owner-gated — the Supabase direction was previously stopped by the owner and must not be revived without his go): either accept device-export as the sole forensic channel and harden it (A6-7/A6-11), or resume the server-log conversation explicitly.

---

## Prior-audit verification summary (§§B–C vs v2-rewrite)

Fixed and verified: B1, B2, B3, B6, B7, B9, B10, B11, B12, B13, B14, B15 (manifest/theme-color now present), B17 (partially — see A3-4), C3, C4, C5, C6 (duplicate block only — see A3-3), C7 (except A3-13), C8, C9, C10, C12 (dead `appSeg`/`themeFloat`/`fsLabel` painters removed; comment at L6036), C14 (flip path now calls `applyLayoutClass`, L3290), C15 (except the drift window, A3-8), C18, C19 (`placeRecenter` on fonts-ready L3470-region + item switches), C20 (`jump.paint` now logs, L5488).
**Not fixed:** B5 (= A3-2), B8 (= A3-12), D2-class preview theft in §C's orbit (= A3-1).
**Partially fixed:** B16 (documented distinction, S-A3-7), B17 (A3-4), C13 (A3-11), C16 (A3-15), C17 (A3-10).
Out of scope for this audit: §D playback findings other than where they intersect A3-9/A6-3; §S float requirements (verified present for heads: `showHeadFloat` L2469ff, `notifyRemote` L2370ff, settings toast L7504, claim/list floats in `applyListRecord`/`maybeClaimWorld` — with the logging caveat that none of these notifications is itself logged, see A6-1/A6-8).
