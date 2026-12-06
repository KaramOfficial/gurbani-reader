# FULL-ANGLE DESIGN AUDIT — Gurbani Reader (build 2026-11-29-v2-rewrite, commit 60911ac)

Owner's rule for this audit: *problems are fixed in design, not later; a scoped audit is a failed audit.*
Method: the shipped `index.html` (8,287 lines) read against DESIGN-REVIEW.md + GEMINI-REVIEW.md, plus a property inventory of every user-facing behaviour — for each property, the mechanism that guarantees it, or an explicit flag that it is held by accident, by a fallback, or by a note. Audit only; no code was edited.
Detail files: `audit-parts/A2-playback.md`, `audit-parts/A36-experience-observability.md`, `audit-parts/A457-lifecycle-data-failure.md`.

## Verdict in one paragraph

The v2 rewrite genuinely fixes, by construction, the incident class it was designed against: heads have a single writer with a closed reason enum, wins are a pure activity-time comparison, the pull gate has no timer backdoor for heads, displaced heads are archived inside the writer, and a heal/remote move is never silent. What this audit finds is that the risk has moved outward from that core: (1) promises the design makes that the code quietly doesn't keep (Bani/free sync, single-home heads, journal recovery bound, version guard); (2) guarantees resting on one swallowed `catch` (dataset parking, Firestore persistence, regate liveness); (3) properties that were never promoted to design invariants at all — pitch being the one the owner already found; and (4) concentration: one Firestore document, one project's shared quota, one GitHub account for four dependencies, and no service worker between the reader and a blank page.

## Counts per angle

| Angle | design-flaw | guarantee-missing | property-at-risk | sound |
|---|---|---|---|---|
| 1 · State & Sync (vs design + Gemini) | 2 | 1 | 4 | 8 verified |
| 2 · Playback & Audio | 4 | 4 | 6 | 7 |
| 3 · Reading Experience | 4 | 5 | 6 | 8 |
| 4 · Lifecycle | 2 | 2 | 3 | 5 |
| 5 · Data | 3 | 3 | 4 | 3 |
| 6 · Observability | 3 | 5 | 3 | 4 |
| 7 · Failure / Dependencies | 2 | 2 | 4 | 2 |

Overlaps counted once in the top findings: Bani/free sync (A1-1 = A457-D1), multiple head homes (A1-2 = A457-D2/L12), preview head-theft (A2-3 = A3-1).

---

## Angle 1 — STATE & SYNC: did the shipped core realise the design + Gemini amendments?

**Design intent.** Per-section last-active records in one store; one writer (`setHead`, closed reason enum); activity-time win rule with server stamps as transport only; journal-based recovery; undo archiving inside the writer; Gemini amendments: seed only on explicit user opens (§1), server-anchored clock clamp (§2), intent anchors so recovery can't resurrect deliberate moves (§3), recent written by local actions only (§4), visible moments (§5), tombstones + Sync now (§6).

**Verified realised (sound).**
- `setHead` (L2291) is the only Core writer; `writeFocus` survives only as a thin adapter into it (L2492–2515). Closed reason enum; bad reasons rejected and logged.
- Confirm-is-not-activity: a same-line write never re-stamps `actTs` (L2306–2313) — the exact shape of the Nov 29 incident is closed by construction.
- Clock clamp: local stamps are `min(now, estServerNow + 30s)`, monotonic above the current head, skew logged >5s (L2326–2338) — Gemini §2 implemented.
- Intent anchor: local intent reasons mark journal entries for *other* positions dead (L2340–2347); undo/redo stamp `intentTs` — Gemini §3 implemented in mechanism (see A1-5 for its bound).
- Archiving is step-inside-`setHead` for tap/assign/nav/jump/remote (L2348); stacks persist in `v2-jumps`.
- Win rule is a pure `(actTs, dev)` comparison (L2448); `seen[]` no longer judges heads; head pushes stay locked until a settled pull with **no watchdog exception** (L7246, L7352–7354).
- Remote apply of the current section while paused re-derives the place and re-asks Recenter immediately; while playing it defers with a toast (L7434–7446). Heal float + journal-repair float exist (L2370ff, L7712ff) — the owner's never-silent rule and Gemini §5 are implemented for heads.
- Auth switch aborts prior-session work (`syncGen`/`flightSeq`, L7307) and `ReaderCore.reset()` drops the outgoing account's in-memory sections (L2452) — Gemini §1's contamination path is closed.
- Migration dual-writes `rec_ctx_*` (legacy shape) + `sec_paath_*` (v2 record) so mixed builds converge (L7257–7268).

**Gaps.**

- **A1-1 · design-flaw — Bani and free-reading heads never sync.** The sync engine's record set is Paaths + settings + `ctx:<paathId>` only (L7160ff, L7257ff, L7728). There is no `sec_bani_*` or `sec_free` field anywhere. Bani/free heads live in `v2-sections` locally and reconcile repairs them from the *local* journal (L7712), but they never leave the device. The design (§4.1/§4.6) and the owner's model make every section's last-active line resolvable from the cloud; for Banis and free reading that promise is silently unimplemented — the sync4 "free is per-device" doctrine survives inside the rewrite that was supposed to replace it. *Design correction: add `sec_bani_*`/`sec_free` records through the same apply-winner path, or amend the design to declare Bani/free device-local — code and design must not disagree silently.*
- **A1-2 · design-flaw — The head still has more than one home.** `ReaderCore.mirror()` projects every head into the legacy stores (`ctx-*`, `focus-v1`, detour slots, L2260ff), `importLegacy()` *adopts* a legacy value over the section record whenever its `ts` is newer (L2395ff), the boot chain decides the world from the legacy stores (L6620–6725, incl. a direct `FOCUS_KEY` write at L6648), and push derivation calls `importLegacy` on every round (L7139). Design invariant I3 ("exactly one head record, in exactly one store") is not achieved: the mirrors are a competing source that can win, so any legacy writer — an old build in a second tab, a mirror write that succeeded while the `v2-sections` write failed on quota — can still mint the effective head, bypassing reasons, archiving, and intent anchors. *Design correction: legacy keys become migration input only; boot reads SectionStore first; `importLegacy` retires after one dual-operation release.* (Full evidence: A457-D2/L12.)
- **A1-3 · property-at-risk — The seed gate is rubber-stamped by its adapter.** `setHead` correctly refuses `seed` without `opts.userOpen` (Gemini §1), but `writeFocus` sets `userOpen: true` for *any* seed reaching it, including the render-landing path (L2513, call site L4381) — a passive restore path self-certifying as a user open. The upstream landing gate limits the blast radius (no head, or landed line IS the head), but the amendment's enforcement point has been moved from the door to a comment. *Design correction: `userOpen` may be set only at genuine open gestures (Bani/Paath open handlers); the render landing must call a distinct confirm path that can never mint a first head with `actTs = now`.*
- **A1-4 · property-at-risk — The clock anchor is in-memory and can be absent.** `estServerNow()` reads `window.__readerServerOffsetMs`, which dies on reload and is only re-anchored by server stamps on settled snapshots; between boot and first settle the §2 clamp is unanchored. `noteServerStamp` also *rejects* offsets >24h (L2442ff), so the device whose clock is most wrong — the one the clamp exists for — gets no anchor at all. *Design correction: persist the offset in sync meta, refresh it on every settled snapshot, and clamp (not reject) out-of-range offsets so a badly wrong clock is bounded, not exempted.*
- **A1-5 · property-at-risk — The intent anchor only kills journal entries older than the intent stamp.** Entries for other positions with `actTs >= stamp` — e.g. minted by a skewed-clock session — survive (L2343), and `journalBest` (max `actTs`, L2238) can still resurrect them over a deliberate backward move. Gemini §3's scenario is closed for honest clocks, open for skewed ones — the same clocks §2 worries about. *Design correction: a local intent move kills all journal candidates for other positions regardless of stamp, except the section's own later genuine entries written after the anchor.*
- **A1-6 · guarantee-missing — The undo invariant has a timing heuristic in it.** `archiveDisplaced` skips archiving when the user's own jump was marked within the last 3s (`noteJumpMark`, L2280ff) — a sound dedupe for his own gestures, but a *remote* apply landing inside that window displaces a head with no archive and no entry anywhere. The invariant "every displacement is archived" holds except when two events race inside 3s. *Design correction: dedupe by comparing the displaced record to the jump's target (same line ⇒ already recorded), never by elapsed time.*
- **A1-7 · property-at-risk — Tombstones expire and local deletes don't make them.** The anti-resurrection list filter honours a tombstone only for 30 days (L7456–7460); a stale device re-applying its list after that can resurrect a deleted Paath. And `ReaderCore.tombstone()` is called only from the remote list-apply path — a *local* delete creates no tombstone, and the deleted Paath's section record stays live in `v2-sections`. *Design correction: tombstone at the local delete site, no expiry while any device may still carry the id, and retire the section record with the list entry.* (Full evidence: A457-D9.)

---

## Angle 2 — PLAYBACK & AUDIO (detail: audit-parts/A2-playback.md)

**Design intent.** One engine (WebAudio decoded buffer) with sample-exact seeks at every speed; chunked virtual tracks for long Banis; native element only as a guarded fallback.
**Counts: design-flaw 4 · guarantee-missing 4 · property-at-risk 6 · sound 7.**

- **A2-1/A2-2 · design-flaw — Pitch is a property of the transport, not of the speed setting.** The D1 fix runs the buffer source at the reader's rate (true varispeed, L1430–1441): every non-1× speed on the main engine is pitched. Every element fallback preserves pitch — and `preservesPitch` is **never set anywhere** (0 grep hits), so fallback pitch is a browser default, not a decision. The file carries two contradictory policy comments (retired-stretcher block L1393–1405 vs D1 comments L1433–1440). Same track, same speed, different pitch depending on which transport happened to load. *Correction: declare one pitch invariant in the engine header; conform or delete the losing policy's code and comments; set `preservesPitch` explicitly on every element path.*
- **A2-4 · design-flaw — Zombie stretcher still branches live code.** `ensureStretch()` is an unconditional `return` with zero callers; its worklet file doesn't exist in the repo; yet the `useEl` hand-off ladder branches every facade getter (L1700–1747). *Correction: delete the stretcher remains and the `useEl` state entirely.*
- **A2-3 = A3-1 · design-flaw — Triple-tap preview permanently moves head + position; `pvFinish` restores only the rate**, while its header comment promises return-to-spot. (Owner has ruled the gesture itself acceptable — a triple-tap contains a double-tap — but the code's documented intent and its behaviour still contradict each other; the design must record one or the other.) *Correction: snapshot/restore via jump machinery, or re-document the gesture as a jump.*
- **A2-6 · guarantee-missing — No audio-focus/interruption handling on WebAudio.** No `statechange` listener: the facade can report `playing` over a frozen context clock indefinitely; presence and MediaSession inherit the lie. *Correction: one context-state handler reconciling facade play/pause truthfully.*
- **A2-7 · guarantee-missing — MediaSession is painted from the head, not the audio item**, and its `seekto` seeks without saving the head (every in-app seek now does). *Correction: paint from the audio item; route `seekto` through the seek-bar's entry point.*
- **A2-8 · guarantee-missing — Exit-path head save is still throttle-suppressed** (`saveFocus(false,…)` on pagehide, L2585–2586) despite the comment claiming the commit. *Correction: force=true on exit paths.*
- **At risk:** chunk boundaries pre-decoded but not gapless (worst at 4×, A2-9); two-clocks fix converges only over the decoded prefix (A2-10); background bookkeeping rides throttled timers (A2-11); follow polling budget never re-derived for the 4× ladder (A2-12); wake lock bound to visibility/clicks, not to playback (A2-13); >25-min guard measures bytes, not minutes/RAM (A2-14).
- **Sound:** WA seek precision + element-only seek-fix; single `speedRate` owner; WA pause/resume + rate-change fidelity; chunk-failure recovery with position restore; duration probe fails closed; MediaSession handlers exist; follow searches item-bounded.

**Why the stretcher died (for the record):** the SoundTouch WSOLA worklet underran on phone CPUs and zero-filled/skipped words, worst on Sukhmani at 1.5× (owner-reported 2026-11-27). Pitch preservation is *not* achievable inside WebAudio itself — a buffer source's only rate control is varispeed. The three honest architectures are: element for off-1× speeds (loses seek precision + chunked tracks at those speeds), a properly CPU-budgeted WASM stretcher (the component that already failed once), or declared varispeed everywhere with fallbacks conformed. This is an owner-level design decision that must be recorded once — the current build made it silently, in the wrong direction, inside a fix for a different property.

---

## Angle 3 — READING EXPERIENCE (detail: audit-parts/A36-experience-observability.md)

**Design intent.** The head is the only tracked position; the position lock holds it across any layout change; presentation never mutates state; the catalogue and names are source-exact.
**Counts: design-flaw 4 · guarantee-missing 5 · property-at-risk 6 · sound 8.** Most of UIUX-AUDIT §§B–C is now stale — B1/B2/B3, B6/B7, B9–B14, C3–C5, C8–C10, C15, C18 verified FIXED in shipped code.

- **A3-2 · design-flaw — ਰੱਖਿਆ ਦੇ ਸਬਦ is still entirely missing** from `BANIS` (8 entries, L1323). The catalogue is incomplete against the owner's source-exact list of nine; the UI now honestly labels itself "8". *Correction: add the Bani definition; label/chain/pager follow automatically.*
- **A3-4 · design-flaw — Search and deep-link arrivals bypass the one door.** `openHit()` assigns `detourGlf` directly and persists it (L8173–8188): no archive, no journal, no intent stamp, no reasoned `head.move`; the persisted record keeps `start:null`. *Correction: route targeted arrivals through `setHead("free", …, "jump")` once the line's start resolves.*
- **A3-3 · design-flaw — Desktop sheet overlaps the Gurbani column at 1024–1279px** (panel needs 348px, margin is 216px at the tier floor) — the never-block rule fails arithmetically in that tier. *Correction: shrink/shift the measure via `settleLayout()` while the sheet is open below ~1280px, or dock in-flow.*
- **A3-5/A3-6 · guarantee-missing — Two remote settings branches under-finish:** hlmode apply doesn't `clearFollow()` (phantom highlight survives a remote mode change); appearance/falloff applies never pass through `settleLayout()`. *Correction: mirror the local setters; end `rehydrateSettings()` with one unconditional settle.*
- **A3-7 · guarantee-missing — Layout mode is device-local while its sibling (parahead) syncs**, with no recorded decision either way. *Correction: decide in one line — sync both layout keys, or stamp them device-local by design.*
- **A3-8 · guarantee-missing — Spacer height caches are never invalidated on geometry change**; the drift guard stands down after 2s, so a late rehydration with a stale height can still force a Recenter press. *Correction: version height caches by geometry key; discard mismatches on rehydrate.*
- **A3-9 · guarantee-missing — Book × follow-along / chain were fenced, not designed:** Book pauses playback and never resumes it; exiting via a spread converts browsing into a head-reseeding navigation. *Correction: state the two rules (browsing ≠ navigation; Book's pause resumes or is announced) and code them.*
- **At risk:** Mool Mantar ੴ enlargement still data-dependent on the unmatched-token path (A3-10); `updatePager` monkey-patch still carries a landing side-effect (A3-11); presence whole-map write can still drop a concurrent screen for <45s (A3-12); one undefined CSS var (`--surface`, L1031) survives — the class was swept by eye, not by check (A3-13); assign-rec discard on mode switch is silent (A3-14); font-step placement still runs two mechanisms with an unowned gap (A3-15).
- **Sound:** position-lock core + owed-placement debt semantics; rollover no longer clears `manualHold`; synced settings (B1/B2/B3) fixed; chrome tiers fixed; Book fetch-failure/zoom fixed; presence window fixed; Bani names + chain order source-exact for the 8 present; vendored matcher byte-identical to source and vishraam-independent (md5-verified).

---

## Angle 4 — LIFECYCLE (detail: audit-parts/A457-lifecycle-data-failure.md)

**Design intent.** Every transition (boot, refresh, sleep/wake, freeze/kill, offline/online, account switch, build update, first install, sign-out) resolves from durable state, never from in-memory hope.
**Counts: design-flaw 2 · guarantee-missing 2 · property-at-risk 3 · sound 5.**

- **L7 · design-flaw — Account switch can destroy the outgoing dataset.** `parkDataset()`'s write failure is swallowed by an empty catch (L6889–6890); `restoreDataset()` then deletes every live key anyway (L6893). Quota pressure (see D5) makes this plausible, and the loss is silent and total for local-only state. *Correction: a failed park aborts the switch and surfaces — never restore over an unparked dataset.*
- **L12 = A1-2 · design-flaw — Boot reads the legacy mirrors, not SectionStore** (see Angle 1).
- **L1 · guarantee-missing — Regate pull failure is swallowed; liveness rests on the listener alone.** If the `get()` fails and the listener is the wedged component (the sync3 failure mode), nothing re-pulls or re-subscribes; heads simply never push, signalled only by a dot. Safe direction, dead liveness. *Correction: bounded backoff re-pull; after N failures, tear down and re-attach the listener.*
- **L2 · guarantee-missing — Stale-build detection never runs in a long-lived session.** `checkBuild` fires on boot+5s and on focus only; a tab left playing for days (the owner's actual usage) never learns of a new build and keeps writing the old protocol indefinitely. *Correction: slow periodic check independent of focus.*
- **At risk:** hard kill between 300ms follow ticks loses ≤1 line — the guarantee is "interval + hope" (L3); the tab-kill write-survival guarantee rests on a Firestore persistence grant whose rejection is silently swallowed (L4); sign-out attempts no final flush, so cloud staleness is bounded only by a future sign-in on the same device (L10).
- **Sound:** sleep/wake gate has no timer backdoor for heads (L5); refresh cannot clobber — local-first persistence + canon republication (L6); cross-account contamination structurally guarded (L8); first install/sign-in follow the owner's model (L9); offline dirtiness is recomputed from canon diff, stronger than a queue (L11).

---

## Angle 5 — DATA (detail: audit-parts/A457-lifecycle-data-failure.md)

**Design intent.** One head record per section in one store; journals/undo/recent never sync; deletion is permanent everywhere; write volume fits the free tier.
**Counts: design-flaw 3 · guarantee-missing 3 · property-at-risk 4 · sound 3.**

- **D1 = A1-1 · design-flaw — Bani/free heads never sync** (see Angle 1).
- **D2 = A1-2 · design-flaw — Three homes for the head persist via mirrors + adoption** (see Angle 1).
- **D3 · design-flaw — Global journal eviction can prune the recovery value.** Per-section pruning preserves the max-`actTs` entry, but the 400-entry global cap reduces whole sections to their *last-inserted* entry (~L2250) — a section whose last entry is a low-`actTs` remote adoption loses its genuine best, and `repairFromJournal` can no longer heal it. The design says the recovery value is never pruned; the code prunes it on the global path. *Correction: global eviction keeps each section's max-`actTs` entry, as the per-section path already does.*
- **D4 · guarantee-missing — The "newer schema ⇒ read-only" guard (I12) is not implemented.** Records carry `v:2`, but `winner()`/`handleCtxDelivery` never inspect `v`; a future v3 record will be compared, applied, and overwritten by this build instead of degrading read-only. *Correction: suppress head pushes for any section whose incoming record version exceeds this build's, and note it (the update float already exists).*
- **D5 · guarantee-missing — Per-account stashes multiply localStorage with no size guard.** Every switch serialises the entire dataset — including the 1,200-entry log — per account, inside a ~5–10MB origin quota, with no size check (feeds L7). *Correction: exclude the log from datasets; verify park success explicitly.*
- **D9 · guarantee-missing — Deletion is asymmetric** (see A1-7; plus cloud cleanup depends on `knownCtx`, which every auth transition resets to `[]`, orphaning deleted Paaths' cloud fields forever).
- **At risk:** one hot Firestore document for heads + presence + stop commands from every device — contention and single-doc blast radius (D6); **quota is bounded by pace, not by design** — canon guard yields ~780 head writes/reading-hour at 1× (safe), but `flushPush()` bypasses the 1.5s gap (up to ~2,400/h at ≥3×), presence writes are uncanonised (~1,920/day for one idle open tab), and the 20k/day Spark quota is *shared with the Nitnem Tracker* on the same project — two open devices plus a high-speed session can exhaust it for both apps (D7); single-file 489KB monolith is the unit of failure/deploy/cache and the core is untestable except through the page (D11); no deletion path exists for cloud or parked data — every account that ever signed in leaves its full history in the browser profile (D13).
- **Sound:** canon form kills the sync3 churn class (D8); migration is one-time, per-dataset, non-destructive (D10, with the residue that legacy keys are never retired); sync-meta hygiene — CID stable, `seen` no longer judges heads (D12).

---

## Angle 6 — OBSERVABILITY (detail: audit-parts/A36-experience-observability.md)

**Design intent (Nov 29 logging pass).** Any field failure reconstructable from the two exported logs alone.
**Counts: design-flaw 3 · guarantee-missing 5 · property-at-risk 3 · sound 4.** Verdict by class: head clobber — mostly reconstructable; silent apply — no for settings/list; gate bypass — partially; settings corruption — no; engine switch — no; clock disagreement — partially.

- **A6-1 · design-flaw — Settings corruption is invisible by construction.** `sync.push`/`sync.recv` log values only for ctx heads; every `rehydrateSettings` branch swallows errors with no `rlog`. A B2-style recurrence would be indistinguishable from a healthy push in the export. *Correction: one `settings.apply/push` event with per-key {old,new} diffs; log rehydrate branch failures.*
- **A6-3 · design-flaw — Playback-engine switches are completely unlogged.** `handToEl`/`handToWa`/decode fallbacks/chunk-duration adoption have zero `rlog`; `play`/`pause` don't carry transport or rate. The D1 failure class still has no witness. *Correction: one `audio.engine` event per transport transition + `audio.chunk.adopt`; add transport+rate to `play`.*
- **A6-2 · design-flaw — Push *skip* decisions are silent.** The gate's state is logged, but not its state *at the moment of a push*, nor why pushes didn't happen — a future gate bypass would look like a normal push. *Correction: stamp pushes with {headSettled, hydrated, syncGen}; add a deduped `sync.push.skip {why}`.*
- **A6-4 · guarantee-missing — Same-line remote `actTs` bumps change future winners with no `head.move`** (L2314–2324). *Correction: log `head.bump {section, actTs, dev}`.*
- **A6-5 · guarantee-missing — Journal repair is logged as `remote-apply`** — the export cannot distinguish a journal resurrection from another device's write, the exact distinction the Nov 29 post-mortem needed. *Correction: carry provenance into the log reason (`journal-repair`).*
- **A6-6 · guarantee-missing — Exported timestamps can't be merged across devices.** Entries carry device wall-clock, exports render local time with no offset; the server-offset estimate is never written to the log. When a clock is wrong — one of the classes under test — the two-log interleave is wrong by an unknown amount. *Correction: stamp `app.boot` with {build, tzOffsetMin, serverOffsetMs}; render exports in UTC.*
- **A6-7 · guarantee-missing — The 1,200-entry ring covers ~1–1.5h of follow-along playback** (~15–25 entries/min) against multi-hour sessions, and `rlogSave` failure is swallowed by an empty catch — silent log loss is itself invisible. *Correction: event-aware eviction (protect error/warn/boot events), a `log.evict` marker, and surface persist failure on the sync dot.*
- **A6-8 · guarantee-missing — Whole decision surfaces have no events:** layout-lock outcomes, `manualHold` transitions, local settings changes, Book, search/voice errors. Presentation failures will keep being misdiagnosed as sync failures. *Correction: one deduped event per surface (layout.settle, settings.local, search.run).*
- **At risk:** presence log dedupe hides screen-identity swaps (A6-9); payload sanitiser drops failed payloads without a marker (A6-10); two tabs share one ring with independent buffers and overwrite each other's entries (A6-11).
- **Sound:** the head-clobber trail itself (`head.move`, `place.save`, `boot.restore`, value-carrying pushes); gate/recovery lifecycle logging; store failures on critical keys logged; and it is a stated fact, not a code gap, that no server-side log exists — device export is the sole forensic channel (the Supabase direction stays stopped unless the owner reopens it), which is exactly why A6-7/A6-11 matter.

---

## Angle 7 — FAILURE / DEPENDENCIES (detail: audit-parts/A457-lifecycle-data-failure.md)

**Design intent.** Every dependency fails loudly, locally, and without taking the reading down with it.
**Counts: design-flaw 2 · guarantee-missing 2 · property-at-risk 4 · sound 2.**

- **F1 · design-flaw — One GitHub account is the SPOF for four "independent" dependencies:** the app HTML, the audio mirrors (`gurbani-audio-1/-2/-3`), the Checker host (all Bani audio, timing JSON, chunk manifests), and voice-search data all resolve to `karamofficial.github.io`. *Correction: mirror at least the timing/Bani data to a second host and make `BASE` fail over.*
- **F6 · design-flaw — Bani audio has no second source.** The gursevak fallback rewrites Ang URLs only; a Checker-host outage silences every Bani while Angs keep playing — indistinguishable from "the Bani is broken". *Correction: mirror Bani MP3s with the Ang mirrors; route element `error` events through the same fallback decision.*
- **F2 · guarantee-missing — No service worker: every cold start offline is a blank page**, including from the installed home-screen icon — despite all reading state being local. The one thing not kept on the device is the reading surface itself. *Correction: cache-first app-shell service worker, updated by the existing build-token check.*
- **F5 · guarantee-missing — Firebase SDK load failure leaves an inert sign-in button** whose only explanation sits in the Library note, not at the point of action. *Correction: the early-return path labels the button itself.*
- **At risk:** a dead Firestore listener is never re-attached (F3, compounds L1); push retries have no backoff growth against hours-long failures (F4); timing-overlay fallback to un-reviewed base timings is silent — a correctness degradation presented as none (F7); voice search depends on the same Pages account with unguarded matcher globals (F9).
- **Sound:** Google Fonts fails gracefully (F8); auth popup→redirect fallback lands, with errors surfaced only in the Library note (F10).

---

## Angle 8 — THE PROPERTY-INVENTORY SWEEP (consolidated)

Every user-facing property, what guarantees it, and how it is held: **by design** (a mechanism enforces it), **by fallback** (a secondary path happens to provide it), **by note** (a comment/record claims it; behaviour unverified or contradicted), or **missing**.

| # | Property the user experiences | Mechanism today | Held |
|---|---|---|---|
| 1 | My Paath place survives refresh/reboot on this device | `setHead` writes `v2-sections` synchronously; boot reconcile repairs from journal before any cloud comparison | by design |
| 2 | My Paath place resolves across devices | Firestore `sec_paath_*` + pure `(actTs, dev)` winner; pull gate with no timer backdoor | by design |
| 3 | My Bani place resolves across devices | — (no `sec_bani_*` field exists; local store only) | **missing** (A1-1) |
| 4 | My free-reading place resolves across devices | — (same) | **missing** (A1-1) |
| 5 | A refresh opens on my last active line, not what I was looking at | Boot lands from the head; view store has no write path into `setHead` genuine reasons — but boot reads legacy mirrors first (A1-2) | by design, with a legacy-shaped hole |
| 6 | Nothing but genuine reading moves my head | Closed reason enum + single door; exceptions: search/deep-link arrivals write `detourGlf` directly (A3-4); render landing self-certifies seeds (A1-3) | by design, two side doors |
| 7 | A displaced head is recoverable (undo) | Archiving inside `setHead`, stacks persisted per context; 3s `noteJumpMark` window can skip an archive (A1-6) | by design, one timing hole |
| 8 | Undo/redo survive refresh | `v2-jumps` persisted, per context, never synced | by design |
| 9 | A heal/remote move is never silent | Heal float naming what/from where/to which pankti + Recenter; reconcile heal float; toast for non-current Paaths | by design |
| 10 | My deliberate backward move is never "recovered" away | Intent stamps + journal dead-marking for older entries; skewed future-stamped entries survive (A1-5) | by design for honest clocks |
| 11 | A deleted Paath stays deleted | Tombstone + 30-day list filter; local delete makes no tombstone; cloud cleanup depends on resettable `knownCtx` | by fallback (A1-7/D9) |
| 12 | Accounts never mix on one browser | Per-account parked datasets, `syncGen` abort, Core reset, owner check at the push door; park failure can destroy the outgoing dataset (L7) | by design, one swallowed catch from loss |
| 13 | Natural pitch at every speed | WebAudio: varispeed (pitched). Element fallback: pitch preserved by **browser default**; `preservesPitch` never set | **by fallback / contradicted** (A2-1) — the regression that prompted this audit |
| 14 | Sample-exact seeks | Decoded-buffer engine; element fallback is byte-estimated + auto-correct | by design on WA; by fallback on element |
| 15 | Speeds 0.75–4×, persisted and synced | Single `speedRate` owner; advanced applied before speed on rehydrate | by design |
| 16 | Follow-along lands on the spoken line/word | Line derived from media clock; polling 300ms = 1.2 media-s at 4× (word accuracy degrades at Advanced speeds) | by design ≤2×; at risk above (A2-12) |
| 17 | Long Banis play as one track | Chunked virtual tracks, pre-decode ~45 media-s ahead; boundaries are event-reactive, not gapless-scheduled | by design, gaplessness missing (A2-9) |
| 18 | One clock for line, head, and seek bar | Decoded durations overwrite manifest — only over the decoded prefix; timing-overlay JSON is a third, unreconciled clock | by fallback until decoded (A2-10) |
| 19 | Lock-screen controls work and tell the truth | Handlers exist; metadata painted from the head, not the audio item; `seekto` doesn't save the head | partially by design (A2-7) |
| 20 | Screen stays awake while I listen | Wake lock requested on load/visible/click — never on play; failures swallowed | by correlation, not by playback state (A2-13) |
| 21 | Playback survives backgrounding; interruptions behave | Sound survives by WebAudio's model; bookkeeping rides throttled timers; no interruption handling — facade can claim "playing" over a frozen clock | by platform accident (A2-6/A2-11) |
| 22 | My line stays put across rotation/font/mode flips | `settleLayout()` single chokepoint + owed-placement debt; spacer caches unversioned, drift guard expires at 2s (A3-8); two remote settings branches skip the lock (A3-6) | by design, with cache-shaped holes |
| 23 | The side menu never blocks the Gurbani | True except the 1024–1279px desktop tier, where the sheet overlaps the column by ~132px | by design except one tier (A3-3) |
| 24 | All nine Banis, named exactly as the source names them | 8 of 9 present, names source-exact (incl. no-Sahib ਤ੍ਵਪ੍ਰਸਾਦਿ ਸ੍ਵਯੇ / ਕੀਰਤਨ ਸੋਹਿਲਾ); ਰੱਖਿਆ ਦੇ ਸਬਦ absent entirely | by design for 8; **missing** for 1 (A3-2) |
| 25 | Voice search finds a pankti without vishraam marks | Vendored matcher md5-identical to source; `foldWord` strips marks by construction | by design |
| 26 | Settings from another device apply correctly | B1/B2/B3 fixed and verified; hlmode/appearance branches under-finish (A3-5/A3-6); layout mode's sync status undecided (A3-7) | by design, two branches short |
| 27 | Presence: "playing on another screen" is true when shown | 45s refresh inside the 60s window; whole-map writes can drop a concurrent screen for <45s | by design, one race (A3-12) |
| 28 | The app opens offline | No service worker — cold start offline is a blank page | **missing** (F2) |
| 29 | Reading offline loses nothing | Dirtiness recomputed from canon diff (Paaths); Bani/free have no canon because they never sync | by design for Paaths only (L11/D1) |
| 30 | Sync fits the free tier | Canon guard ≈780 writes/reading-hour at 1×; no rate limiter; flush bypasses the gap; presence ~1,920/day per idle tab; quota shared with the Nitnem Tracker | by pace, not by design (D7) |
| 31 | A new build reaches a long-lived tab | Build check on boot/focus only; no periodic check | by hope in long sessions (L2) |
| 32 | A failure can be reconstructed from the logs | Head-clobber trail: yes. Settings values, engine switches, push-skip decisions: never logged. Ring ≈1–1.5h of playback vs multi-hour sessions | by design for heads; **missing** for three classes (Angle 6) |
| 33 | Audio exists if one host fails | Ang audio: gursevak fallback. Bani audio: single host. App + data + search: one GitHub account | by fallback for Angs; **missing** for Banis (F1/F6) |
| 34 | "Owner accepted" trade-offs in the design are real | Pitch: a Nov 27 note claimed varispeed accepted; his lived behaviour (stretcher dead ⇒ element pitch-preserved at speed) contradicted it, and the D1 fix enforced the note. No other "accepted" claim in the docs was found contradicted — but only pitch was ever checked against behaviour | **by note** — the sweep's founding lesson |

### The sweep's general finding

Every property held **by design** sits in the state/sync core the rewrite touched. Every property held **by fallback, by note, or missing** sits outside it — playback pitch, Bani/free sync, offline start, observability of settings/engine, quota. The rewrite's scope was drawn around the last incident; the properties outside that scope kept whatever guarantee history had accidentally given them. The design-level correction is procedural, and it is the owner's rule from 2026-11-29: **no fix or rewrite ships without a property inventory of the whole surface it touches — the inventory above is the baseline; any future change must be able to name which rows it moves, and a row may only move from "by fallback/by note" toward "by design", never the reverse.**
