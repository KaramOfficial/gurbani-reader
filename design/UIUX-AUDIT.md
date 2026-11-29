# Gurbani Reader — UI/UX + Everything-Else Audit

App: `~/workspace/gurbani-reader-repo/index.html` (7,397 lines), build `2026-11-29-sync4-headfix`, commit `2ac3d17`.
Lens: the same classes that produced the sync data-loss incident — (a) one fact in multiple places that can disagree, (b) guards/settings that exist but are never wired, (c) state in memory that should persist (or vice versa), (d) presentation code mutating state, (e) owner rules only partially implemented, (f) silent error swallowing, (g) dead code that looks alive, (h) anything that can lose, corrupt, or misplace position/settings/progress — plus the owner's 2026-11-29 criterion: **a silent state change is a UX bug** (Section S).

**Coverage complete.** Four sections: S (silent state changes), B (search/settings/presence/freshness/data/PWA), C (layout modes + UI chrome), D (playback/follow-along/MediaSession). Each region also lists what was checked and found SOUND (end of each section).

**Totals (unique findings, duplicates across sections cross-referenced, not double-counted): 63 — data-loss 5 · wrong-behaviour 27 · friction 29 · cosmetic 2.**

**Top 5:**
1. **D2** — Triple-tap preview permanently steals the head and playback position: it writes the head like a double-tap and never restores anything on finish.
2. **C3** — `resetView()` clears `manualHold` on audio rollover: a hand-scrolled reader is yanked back to the spoken line by a render path, breaking the position lock.
3. **D1** — Every non-1× speed silently abandons the WebAudio engine for the native element: the owner's accepted varispeed/sample-exact trade is inverted, at all speeds, for all tracks.
4. **B2** — A combined speed+advanced settings apply corrupts the speed locally, then pushes the corruption back to the cloud, overwriting the sender's value on every device. (Sibling: **B1**, synced font size never applies at all — dead code with phantom symbols, error swallowed.)
5. **D6 + D5** — Long-Bani playback integrity: a mid-playback chunk failure dumps the reader at 0:00 paused, silently; and chunked tracks run on two disagreeing clocks (manifest vs decoded durations) that drift apart late in Sukhmani Sahib.

---

## Section S — Silent state changes (owner criterion, 2026-11-29)

**The criterion.** Any change to state that affects the reader — head/place, settings, Paath list, current section, playback, sync health, app version — must arrive with a visible, actionable signal on the reading surface. A log line is not a signal. A note inside the closed Library sheet is not a signal.

**The one compliant pattern already in the app** (the model to generalise): `onRemoteStop()` (~line 2614) — when another device stops his Paath, a top float (`#stopFloat`, CSS line 338) drops in naming the device ("⏸ Paused here — stopped from Chrome · Mac"), auto-dismisses after 6.5 s, blocks nothing. Local actions also confirm via `toastMsg()` (`#msgToast`, ~line 2626: assign, stop-sent, log copy). **The sync layer never uses either**: across the whole sync closure (~lines 6106–7010) there are zero `toastMsg` calls, and the only sync signal surface is `#syncNote` (line 1115), a `<p class="menu-note">` inside the Library sheet — invisible while reading.

### REQUIRED DESIGN POINT — heal / remote-apply float (owner-specified)

When a heal, recovery, or remote apply changes the **current section's head**, a drop-in float must appear (top centre, reusing the `#stopFloat` visual pattern, its own element):

- **Names what happened:** e.g. "Place restored — Sehaj Paath ੧" (heal/recovery) or "Sehaj Paath ੧ updated from another device" (live remote apply).
- **Names the source device** in human form ("Chrome · Mac", "Chrome · Android") — see S4: today this is impossible, records carry only an opaque CID.
- **Names the restored place:** Ang + pankti preview (the head record already carries a preview string, `glf.pv`).
- **Carries a Recenter action on the float itself** — tapping it does exactly what the Recenter pill does (go to the restored line, re-seek audio). The Recenter pill must ALSO show, per the owner's Nov 26 rule (already wired via `updateRecenter()` in `applyCtxRecord`).
- **Non-blocking:** floats over the top chrome, captures pointer events only on itself, never pauses playback, never moves the view on its own (Kindle rule stands — the float *offers*, Recenter *acts*).
- **Dismissible:** a tap elsewhere / ✕ dismisses; auto-dismiss after ~10 s (longer than stopFloat's 6.5 s because it carries an action). If playback is following along, the float still shows but Recenter on it is a no-op-equivalent (already there) — dismiss only.
- Applies equally to the **heal on boot/wake** (the first-snapshot repair in `handleDoc`) and to **history-based recovery repairs** in the coming rewrite: any head that changes without the reader's own hand gets the float, with reason-appropriate wording (restored / updated / recovered).
- For a head change to a **non-current** Paath: no Recenter (he isn't in that section); a brief `toastMsg`-level note naming the Paath ("Sehaj Paath ੨ updated from Chrome · Android") is enough.

### Findings

**S1 — Remote apply and heal change the current section's head with no visible signal at all.**
Severity: **wrong-behaviour**. Location: `applyCtxRecord()` (~line 6679), heal branch in `handleDoc()` (~line 6900).
Evidence: a foreign ctx record for the current Paath rewrites FOCUS_KEY + LAST_KEY and logs `head.move`/`sync.heal`; the only UI consequence is `updateRecenter()` re-asking the pill. Nothing names what happened, where the head went, or which device sent it. This is precisely how the 2026-11-29 incident confused the owner: the desktop *had* received Ang 200/9 at 14:12 and applied it — he had no way to know; all he saw was his view still sitting on Ang 196.
Violates: owner's 2026-11-29 heal/remote-apply UX rule.
Fix: the required float above, fired from `applyCtxRecord` (current-section, head actually changed) and from the heal branch, with the record's source device + preview.

**S2 — Every sync-health signal lives only inside the closed Library sheet.**
Severity: **wrong-behaviour**. Location: `setNote`/`failNote`/`syncedNote` (~lines 6400–6418); `recoverConnection()` (~line 6560); `handleDoc` pending-writes note (~line 6940); `#syncNote` element line 1115.
Evidence: "Couldn't sync (…)", "Still syncing — will keep trying.", "Reconnecting…" are all written exclusively to `#syncNote`, a paragraph in the sheet's Account section. While reading — the entire point of the app — a wedged or failing sync is completely invisible, so the reader keeps reading on a device that is not saving to the cloud and finds out only after progress is lost (the sync3-era failure mode the note was built to expose, re-created one level up).
Violates: silent-state-change criterion; the stated purpose of `failNote` ("a screenshot could never say WHY sync failed" — the reader can't see it either).
Fix: a persistent, minimal sync-health affordance on the reading surface (e.g. a small dot/icon in the top chrome that appears only when sync is failing/reconnecting, tapping it opens the Account section with the full note). Healthy state stays invisible.

**S3 — Remote settings applies silently rewrite his reading experience mid-session.**
Severity: **wrong-behaviour**. Location: `applyRecord` settings branch (~line 6724) → `rehydrateSettings()` (~line 6670).
Evidence: a settings record from another device changes, with no signal of any kind: font size (the whole page reflows), playback speed (`applySpeed()` — audible immediately if playing), follow-highlight mode, appearance (day ↔ night flip), falloff mode, advanced speeds, auto-scroll on/off. He can be mid-paath while his other device (or an old tab) re-themes and re-speeds the app underneath him, with no indication of why anything changed.
Violates: silent-state-change criterion (class b/e — the apply is wired, the *notice* was never built).
Fix: one consolidated float/toast per settings apply that changes anything visible ("Settings updated from Chrome · Mac — night mode, speed 1.5×"), listing only the keys that actually changed; no float when the apply is a no-op.

**S4 — Head records don't carry the source device's human name, so no signal *could* name it.**
Severity: **wrong-behaviour** (design gap). Location: record wire format in `pushNow()`/`localRecord()` (~lines 6451–6560); contrast the stop command (~line 6772 region, `stopPaathSync`), which includes `name: sessionName()`.
Evidence: ctx records are stamped with `_by` = the opaque CID (`dmwwfuta0kd9pbu1j`). `sessionName()` ("Chrome · Mac") exists and is already sent for presence and stop commands, but not for head records — and `applyRecord(recId, data, at)` doesn't even receive the writer id; `handleDoc` has it and drops it. Any future float would have to say "another device" forever.
Violates: owner's rule that the float names the device the place was restored from.
Fix: stamp head records with the writer's `sessionName()` (a `byName` field alongside `_by`, or inside the record JSON), and pass writer name + id through `applyRecord` → `applyCtxRecord`/heal so the float and `head.move` log can carry it.

**S5 — First-contact world claim silently switches his current Paath.**
Severity: **wrong-behaviour**. Location: `maybeClaimWorld()` (~line 6752).
Evidence: on the first snapshot for an account on a device, if the cloud's most recent ctx stamp names a different Paath, the code calls `switchPaath(bestId)` — the reader's whole section changes in place. No float, no toast; the only trace is the Library's current-row marker. A reader who opens the app signed-in for the first time on a second device is simply *somewhere else* with no explanation.
Violates: silent-state-change criterion (a section switch is the largest state change the app can make).
Fix: after a claim-switch, float: "Continuing Sehaj Paath ੨ — your most recent Paath (from Chrome · Android)" with the place it landed on; the switch itself stays automatic (owner's Nov 26 design), it just stops being silent.

**S6 — Remote Paath-list applies silently rename, delete, and reassign.**
Severity: **wrong-behaviour**. Location: `applyListRecord()` (~line 6712).
Evidence: a foreign list record replaces `paathData.list` wholesale; ctx storage for Paaths missing from the new list is deleted (`lsSet(ctxKey, null)`); if his *current* Paath was deleted remotely, `paathData.current` silently becomes `list[0]` — he is now tracking a different Paath without being told, and the deleted Paath's local resume point is gone from this device at the same moment.
Violates: silent-state-change criterion; brushes the data-loss class (local ctx deletion as a side effect of a list apply).
Fix: float/toast naming list changes that affect him (rename of the current Paath; deletion of any Paath, with its name); deletion of the *current* Paath gets the full float treatment and must not delete the local ctx snapshot until he acknowledges or switches (keep it restorable via undo).

**S7 — A remote apply received while playing changes the record now and the head later — silently at both moments.**
Severity: **wrong-behaviour**. Location: `applyCtxRecord()` playing branch (~line 6690); `deriveCtx()` ts-reconciliation on later pushes/pauses (FIX-SUMMARY F4).
Evidence: while audio plays, the apply updates only the stored ctx snapshot (correctly — the playing head is live). But when he pauses, the reconciled head can become the remote line with no signal: the pankti Recenter answers to, and the place the Paath will resume from, changed underneath a pause he took for unrelated reasons. Neither the arrival nor the takeover is ever announced.
Violates: silent-state-change criterion.
Fix: on the apply, float (non-current-head variant): "Sehaj Paath ੧ has a newer place from Chrome · Mac — it will resume there"; if/when the reconciled head actually takes over at pause, the S1 float rules apply.

**S8 — Build-update notice also lives only in the Account note.**
Severity: **friction**. Location: `checkBuild()` (~line 7023).
Evidence: a newer build is announced only via `setNote("A newer Reader version is ready — refresh this page to update.")`. The freshness mechanism's own comment says a stale build "runs whatever sync protocol it was loaded with, indefinitely and silently" — and its remedy is a note in a sheet the reader may not open for days. A device can keep running a lossy protocol for a whole session after the fix is published (directly relevant to the 2026-11-29 fix rollout: both his devices had to be told out-of-band to refresh).
Violates: silent-state-change criterion (app version is state that affects him); the never-force-reload rule stands and is not challenged.
Fix: same float family — a one-time-per-session top float "A newer Reader is ready — tap to refresh" (tap = reload), dismissible, never forced.

**S9 — A remote stop that arrives while paused, in a detour, or for a non-current Paath is absorbed with no trace.**
Severity: **friction**. Location: `onRemoteStop()` guards (~line 2615).
Evidence: the compliant stopFloat fires only if the Paath is current, not a detour, and audio is playing. In every other case the command is consumed (`stopSeen` updated) with only a log line. Mostly harmless — but if he paused a minute ago on the living-room screen and stops the Paath from his phone, the desktop gives no indication the stop ever arrived, so he can't tell whether the system worked.
Violates: silent-state-change criterion (minor — no state he cares about changed, but a command he issued elsewhere should visibly land).
Fix: in the paused/current case, still show the float ("Stopped from Chrome · Android — already paused here"); keep detour/non-current silent (log is enough there).

**S10 — Another screen starting to play his current Paath is invisible on the reading surface.**
Severity: **friction**. Location: `notePres()` (~line 2587), `notePresence()` (~line 2562).
Evidence: presence updates only rebuild the Library rows / Paath popup. The Nov 26 session-control design warns him when he *sets* a pankti over a playing-elsewhere Paath and lets him stop others — but the symmetric event (a forgotten tab/another device starts playing the Paath he is currently reading) changes the overwrite risk on his own head with no signal where he's looking.
Violates: silent-state-change criterion (partial implementation of the Nov 26 session-control intent).
Fix: when a foreign screen transitions to *playing* the Paath that is current on this device, one float: "Sehaj Paath ੧ is now playing on Chrome · Mac" (once per transition, not per presence tick).

**S11 — Sign-in / sign-out swaps the entire world in place with only the Account note changing.**
Severity: **friction**. Location: `switchDatasetTo()` / `reenterWorld()` (~lines 6226–6400).
Evidence: the dataset swap parks one world and installs another — different Paaths, different place, different settings — in place, with `paint()` updating the sign-in button/note as the only feedback. It is user-initiated, so the *fact* of change is expected; the *landing* is not announced: he can resume mid-flow in a different Paath at a different line and not know which world he's in.
Violates: silent-state-change criterion (weak form).
Fix: after re-entry, float naming the world landed in: "Signed in — continuing Sehaj Paath ੧ at Ang …" / "Signed out — your on-device reading"; one line, dismissible.

**S12 — `syncedNote()` overwrites failure notes on any successful apply.**
Severity: **friction**. Location: `applyRecord()` (~line 6735) and `handleDoc` settle path (~line 6949) both call `syncedNote()` unconditionally.
Evidence: any record that applies cleanly rewrites the note to "Synced ✓" — including while a different record's push is failing/retrying or a recovery is in progress. The one signal surface that exists (S2) can thus affirm health in the middle of a partial failure.
Violates: class (a) — one note element, multiple writers, last-writer-wins with no relation to actual sync health.
Fix: the note (and the S2 health affordance) must be *derived* from aggregate state (any push failing / pending / recovering → not "Synced ✓"), computed in one place, not written by each path independently.

### Checked and found SOUND (Section S)

- **Remote stop while playing** — `onRemoteStop` + `#stopFloat`: names the device, drops in, auto-dismisses, blocks nothing. The pattern the rest of this section generalises.
- **Assign-to-Paath over a playing-elsewhere Paath** — warns in the popup first, second tap sets anyway, confirms with a toast (owner's Nov 26 rule, implemented with signal).
- **Local actions generally** — assign, stop-sent, log copy/download all confirm via `toastMsg`; the silence is specific to *remote/system* events, not a global absence of feedback machinery.
- **Recenter re-ask after remote apply** — `applyCtxRecord` calls `updateRecenter()` so the pill appears after a remote head change without scrolling (Nov 26 rule): present, but only *partial* credit — the pill says "your head is elsewhere" without saying where, why, or from whom; S1's float completes it.
- **Presence counts in Library** — other-screen counts + stop buttons live on the Paath rows where that decision is made; appropriate surface, not a silent path.

---

## Section B — Search, settings, presence, freshness, data, PWA

**B1 — Synced font size NEVER applies on the receiving device: the rehydrate branch is dead code calling symbols that don't exist.**
Severity: **wrong-behaviour**. Location: `rehydrateSettings()` fontsize branch (~line 6671).
Evidence: the branch reads `FONT_STEPS.indexOf(fv)`, compares `fontStep`, calls `paintFontLabel()`, and sets CSS var `--reader-font`. None of `FONT_STEPS`, `fontStep`, `paintFontLabel` exist anywhere else in the file; the real font system is `FS[]`/`fsIdx` (~line 2113) driving `--reader-fs`. The stored value is also an index string (`"2"`), not a step value, so the format is wrong too. The resulting `ReferenceError` is swallowed by the surrounding `try/catch(e){}` — the failure is invisible. One of the 8 synced settings keys is a no-op on receive.
Fix: rewrite the branch on the real system — parse the index, set `fsIdx`, call `applyFs()`; delete the phantom symbols/var.

**B2 — A combined speed + advanced settings apply corrupts the speed, then pushes the corruption back to the cloud.**
Severity: **wrong-behaviour** (destroys a synced setting). Location: `rehydrateSettings()` ordering (~lines 6672–6675); `setAdvanced()`/`buildSpeedOptions()` (~lines 5115–5125, 5386–5393).
Evidence: rehydrate applies **speed before advanced**. If a remote record carries `advanced=1, speed=3` and this device has advanced off, the speed line sets the select's value to `"3"` against a ladder with no `3` option (select value becomes `""`) while `speedRate = 3`. Then `setAdvanced(true)` → `buildSpeedOptions()` reads the now-empty select, falls back to `"1"`, forces `speedRate = 1` **and overwrites `speed-v1` in localStorage with `"1"`**. The next reconcile push reads localStorage and propagates `1` back, overwriting the sender's `3` everywhere.
Fix: apply advanced first, then speed; `buildSpeedOptions` must preserve `speedRate` (not the select's transient value) and never write `speed-v1` during a remote apply.

**B3 — `parahead` is in the synced settings record but never rehydrated.**
Severity: **wrong-behaviour**. Location: `SETTINGS_KEYS` (line 6421) includes `gurbani-reader:parahead-v1`; `rehydrateSettings()` has branches for the other seven keys only; `setParaHdr()` ~line 5369.
Evidence: on remote apply the incoming value is written to localStorage, but `paraHdrOwn`, the segment paint, and the body class are never updated — the synced paragraph-header style only takes effect after a full page reload.
Fix: add a parahead branch to `rehydrateSettings` mirroring `setParaHdr` minus the localStorage write, ending in `settleLayout()`.

**B4 — Remote apply / heal silence (cross-reference).**
Severity: **wrong-behaviour**. Fully covered as **S1** in Section S, including the required float design point. (Independent region audit reached the same finding from `applyCtxRecord` ~6680 and the heal path ~6900.)

**B5 — ਰੱਖਿਆ ਦੇ ਸਬਦ (Rakhia de Shabad) is missing entirely from the app.**
Severity: **wrong-behaviour**. Location: `BANIS` (lines 1291–1300); hardcoded counts "Nitnem Banis · 8" at lines 1137 and 1213.
Evidence: `BANIS` has 8 entries; there is no `rakhia` entry anywhere in the file (grep ਰੱਖਿਆ/rakhia: no hits). The Bani is unreachable — not in the Library, not loadable, no slot or chain handling — while the owner's source-exact Bani list has nine names including ਰੱਖਿਆ ਦੇ ਸਬਦ.
Fix: add the Bani definition (with its checker data folder/file once timings exist) and derive the "Nitnem Banis · N" label from `BANIS.length`.

**B6 — Presence "playing" flickers false: the 90 s refresh cadence exceeds the 60 s playing window.**
Severity: **wrong-behaviour**. Location: `presWrite` interval (line 6834, 90,000 ms); `screensOn()` (~lines 2595–2605, playing window 60,000 ms; entry lifetime 150,000 ms).
Evidence: a playing screen refreshes its presence entry on events + a 90 s interval; between refreshes the entry ages past the 60 s "playing" window for ~30 s of every cycle, so the Library ● indicator and the assign warning (`liveElsewhere()`) intermittently report "not playing" while the other device is in fact playing — a set-this-pankti in that gap can silently overwrite a playing device's head, the exact accident the Nov 26 warning exists to prevent.
Fix: make the windows coherent with one shared constant — refresh while playing on a ≤45 s cadence, or widen the playing window beyond the refresh interval (e.g. 120 s).

**B7 — Two parallel presence systems with three different staleness windows can disagree.**
Severity: **friction** (structural). Location: `presenceMap`/`notePresence`/`liveElsewhere` (~lines 2561–2570, record-carried `live` marker, fresh <30 s) vs `presMap`/`screensOn` (~lines 2582–2605, `pres_` fields, present <150 s / playing <60 s).
Evidence: "is this Paath live elsewhere?" ORs two independent facts. The record marker only refreshes when the playing device's head changes (canon-guarded pushes are no-ops on an unchanged head), so on a long pankti it ages out while the device still plays; the two systems routinely hold different answers and `liveElsewhere` silently takes the OR.
Fix: one presence source of truth (the `pres_` map is richer); derive `liveElsewhere`, the Library badge, and the assign warning all from it.

**B8 — Presence map writes are whole-map last-writer-wins; concurrent screens can erase each other.**
Severity: **friction**. Location: `presWrite()` (~lines 6794–6822).
Evidence: each device rebuilds `pres_<id>` from its last-received snapshot plus its own entry and overwrites the whole field with merge. Two devices writing from snapshots taken before each other's latest write drop each other's fresh entries; the dropped screen reappears only on its next refresh (up to 90 s), under-reporting Library counts meanwhile.
Fix: write only the device's own sub-entry (per-CID field update); prune stale foreign entries on read only (already done in `screensOn`).

**B9 — "Stop sent" toast is unconditional — it claims success when nothing was sent.**
Severity: **friction**. Location: `stopPaathEverywhere()` (~lines 2608–2611); `stopPaathSync()` (~lines 6825–6833).
Evidence: failures are swallowed and the success toast always shows; `stopPaathSync` returns silently when signed out or `db` is null, so a signed-out reader gets a success message for a command that never left the device.
Fix: `stopPaathSync` returns whether it wrote; toast success only then, otherwise say cross-device stop needs sign-in.

**B10 — Search shard failures are cached forever and silently shrink results.**
Severity: **wrong-behaviour**. Location: Pankti Search `loadShard()` (~lines 7265–7270), `runSearch()` (~lines 7315–7335).
Evidence: `shardPromises[file]` stores the fetch promise and is never cleared on rejection (contrast `ensureIndex`, which correctly resets on failure). One transient shard failure permanently poisons that shard for the session — every later search re-uses the rejected promise and shows "Search failed"; and hits from a missing shard are filtered out by `panktis[r.id]`, so partial results can be presented as complete.
Fix: delete `shardPromises[file]` in a rejection handler (and don't mark the shard loaded), mirroring `ensureIndex`.

**B11 — A search typed while a search is in flight is dropped, not queued.**
Severity: **friction**. Location: `runSearch()` (~line 7315, `if(!text || searching) return;`); input debounce ~line 7370.
Evidence: the debounce fires with the latest text, but if a previous search's shard loads are pending the call returns and the new query never runs — the reader stares at results for an earlier, shorter query with no indication.
Fix: remember the pending query and re-run it when `searching` clears (latest query wins).

**B12 — One corrupt/failed V4 overlay aborts the whole V4→V3→V2 chain; a stalled overlay hangs the Ang silently.**
Severity: **friction**. Location: `withV2()` (~lines 4085–4107), consumed by `loadAng()` before render.
Evidence: the chain falls through only on `!r.ok`. A JSON parse failure in V4 lands in the single trailing catch, skipping V3 and V2 entirely and silently using base CTC timings — the stated contract is "V4 wins where it exists, otherwise V3, then V2", and a broken V4 should degrade to V3, not to base. Separately there is no timeout: a stalled overlay fetch leaves the loading spinner forever and `loadAng`'s `setError` catch never fires because the promise never settles.
Fix: per-overlay catch that falls through to the next; time-box the overlay wait and render with base timings, upgrading in place if the overlay lands.

**B13 — Stream append/prepend fetch failures are silent in the common (non-play) case.**
Severity: **friction**. Location: `appendAng` catch (~line 4283), `prependAng` (~4346), `appendBani` (~4542), `prependBani` (~4585).
Evidence: all four catches only reset a flag; append falls back to a full load only when `opts.play` was set. A failed tail-append while simply scrolling leaves the stream ending with no message and no retry — the next Ang/Bani just never appears.
Fix: on append/prepend failure, surface a lightweight retry affordance (toast + re-arm the tail/head observer) regardless of `play`.

**B14 — Build freshness check never runs for signed-out users.**
Severity: **friction**. Location: `checkBuild()` (~lines 7020–7035).
Evidence: `checkBuild` begins `if(!user) return;` — the boot timer and focus listener no-op for anyone not signed in, exactly the local-only population most likely to sit on a stale cached build indefinitely. (Token pairing, no-store fetch, throttle, and name-it-never-force behaviour are all correct — see Sound list.)
Fix: drop the `!user` gate; the check needs no account.

**B15 — No PWA install surface despite shipped icons; local Firebase scripts unversioned.**
Severity: **friction**. Location: HTML head (lines 1–14); repo root (`art-192.png`, `art-512.png`).
Evidence: no `<link rel="manifest">`, no `theme-color`, no apple touch/startup meta, no serviceWorker registration anywhere (grep: zero hits). The 192/512 icons are referenced only as MediaSession artwork. No Android install prompt, no standalone metadata, no offline shell — every cold start fetches the full ~430 KB file. And the three local Firebase scripts load **without** `?v=` params (only the two search scripts carry them), so a stale cached Firebase build paired with a fresh index would escape the build-token check.
Fix: minimal manifest (icons exist) + `theme-color` + apple meta; add `?v=` params to the `firebasejs/…` script tags on each deploy.

**B16 — Two different "next Bani" orderings coexist: chain vs pager.**
Severity: **friction**. Location: `BANI_CHAIN` (line 1714) vs prev/next Bani pager walking `BANIS` order (~lines 3028–3050, 3688–3700).
Evidence: rollover/chain goes Anand → Sukhmani (Rehraas/Sohila excluded); the pager walks raw `BANIS` order, Anand → Rehraas → Sohila → Sukhmani. The same "next Bani" gesture lands on different Banis depending on the control.
Fix: decide and enforce which control owns which semantics in code (pager = Library order, rollover = chain), or unify on one list.

**B17 — Search/link targeted arrivals persist a head with `start: null`.**
Severity: **friction** (latent). Location: `openHit()` (~lines 7288–7295); mirrors the deep-link arrival (~line 6000).
Evidence: `detourGlf = { …, start: null, … }` is written into the free-Ang slot before `loadAng` runs; the null is repaired only if a later focus save rewrites the slot. The landing code guards it today (`typeof pr.fl.start === "number"` fallback ~line 3755), so it's latent — but the persisted record itself is incomplete.
Fix: after `loadAng` renders for a targeted arrival, backfill `detourGlf.start` from `state.flatLines[idx].start` and re-write the slot.

### Checked and found SOUND (Section B)

- **Bani names (the 8 present)** — source-exact, including ਤ੍ਵਪ੍ਰਸਾਦਿ ਸ੍ਵਯੇ with NO Sahib and ਕੀਰਤਨ ਸੋਹਿਲਾ with NO Sahib (lines 1291–1300). (Missing ninth = B5.)
- **Nitnem chain stream** — `BANI_CHAIN = [japji, jaap, tav, chaupai, anand, sukhmani]` (line 1714): exact owner order, one scroll, Rehraas/Sohila standalone; append/prepend/prune/rehydrate mirrors the Ang stream including `lockRecheck()` after spacer rehydration.
- **Vendored matcher** — `search-matcher.js` / `search-transliterate.js` are md5-identical to the gurbani-voice-search source of truth (verified this audit); the matcher strips vishraam in `foldWord` rather than depending on it; both script tags carry `?v=` params.
- **Search landings** — `openHit` routes through the detour/free world and sets the head to the target line without disturbing any Paath; voice errors (denied / no-speech / network) each surface a specific status message.
- **Settings sync plumbing (other than B1–B3)** — all 8 keys collected by `localRecord("settings")` and applied via `lsSet` + rehydrate; local setter writes are picked up by the 2.5 s reconcile push; speed's initial-load validation is correct in isolation.
- **Presence/stop mechanics (other than B6–B9)** — Library + popup both render other-screen counts with stop buttons; first-delivery stop priming treats pre-session stops as history; assign warning is warn-first / second-tap-sets, and assign refuses Bani panktis for Paaths.
- **Build freshness mechanics** — comment token and `BUILD` constant agree; no-store fetch of the page's own URL; 10-min throttle; never force-reloads. (Signed-out gate = B14; visibility of the notice = S8.)
- **Data fetching** — checker chunks with `loadToken` stale-response guards; `loadAng`/`loadBani` failures reach `setError` with working retry; `applyV2` validates the overlay's word sequence per line before trusting its timings, so segmentation drift can't mint ghost words.
- **Error UI generally** — audio load failure toasts (throttled); sync failures set the coded Account note and retry; `window.error` feeds the log ring. The ~188 `catch(e){}` sites are overwhelmingly around log/DOM-paint calls where swallowing is appropriate; the harmful silent paths are B10, B12, B13 specifically.
- **Persistence discipline** — settings, heads, presence, stop-seen stamps each live in exactly one store; in-memory-only state (search shards, `v2AngCache`, presence maps) is all re-derivable cache, not progress.

---

## Section C — Layout modes + UI chrome

**C1 — Synced font size never applies (duplicate of B1).** Severity: **wrong-behaviour**. Same finding as **B1**, independently reached from the font module: `rehydrateSettings` uses a phantom model (`FONT_STEPS`/`fontStep`/`paintFontLabel`/`--reader-font`) while the app runs on `FS[]`/`fsIdx`/`--reader-fs`, and the stored value is an index string the phantom lookup could never match anyway.

**C2 — Synced paragraph-header setting stored but never rehydrated live (duplicate of B3).** Severity: **wrong-behaviour**. Same as **B3**; this audit adds that the layout keys (`layout-wide/narrow-v1`) are likewise absent from the sync record — either sync them or explicitly document layout as device-local (see C14).

**C3 — `render()` / stream-switch resets `manualHold`: a hand-scrolled reader gets yanked back on audio rollover.**
Severity: **data-loss** (position). Location: `resetView()` (~line 2176), called by `render()` and by `switchAudioToAng()` / `switchAudioToBani()`.
Evidence: `resetView(){ … manualHold = false; viewMark = null; }`. An automatic Ang/Bani rollover during playback flows through append → switchAudio → resetView, clearing the hold and destroying the view mark even though the reader never navigated; the follow tracker then legitimately re-engages and pulls him back to the spoken line.
Violates: POSITION LOCK — the hold releases only when *he* returns to the head or taps Recenter.
Fix: split `resetView` — clear `manualHold`/`viewMark` only on deliberate navigation (loadAng/loadBani/user jumps), never on rollover switches or re-renders.

**C4 — Two landscape chrome systems overlap at ≤500px height and ≥1024px width — hybrid Franken-layout.**
Severity: **wrong-behaviour**. Location: CSS desktop-rail block `@media (orientation:landscape) and (min-width:1024px)` (~lines 830–895); phone-rail block `@media (orientation:landscape) and (max-height:500px)` (~lines 920–945).
Evidence: the desktop block has no height floor, so at e.g. 1024×480 both blocks match. The later phone block wins conflicting props (rail flips left, 60px) while desktop-only props it never redeclares survive (sheet at right:68px/280px, centred 592px measure, rail button order rules) — neither the phone-landscape design nor the desktop design results.
Violates: tablet landscape = desktop, phone landscape = phone system; one layout per shape.
Fix: bound the tiers to be mutually exclusive (desktop rail gains `min-height:501px`), or make the phone block explicitly reset the desktop sheet/quick/measure props.

**C5 — Mid-tier landscape (761–1023px wide, >500px tall) has no side chrome and no sole pill switcher.**
Severity: **wrong-behaviour**. Location: CSS ~lines 770–945; `.ang-pill-btn{display:none}` base ~line 375.
Evidence: the pager is hidden, and pill chevrons shown, only in portrait, phone landscape (≤500px tall), and desktop landscape (≥1024px). In the gap tier the full two-row top bar + pager remain (portrait chrome in landscape), the Ang island renders without chevrons, and pager + island are both live switchers.
Violates: "landscape uses the sides"; "Ang pill is the SOLE Ang switcher in landscape".
Fix: add a tier rule for 761–1023px landscape (hide pager, show pill chevrons, compact/side top bar), or extend the phone-rail block by width instead of only by height.

**C6 — Desktop sheet is defined twice with competing geometries; the surviving floating panel can cover the reading column.**
Severity: **wrong-behaviour**. Location: CSS sheet dock block (~lines 560–575) vs rail sheet block (~lines 870–880), both `@media (min-width:1024px) and (orientation:landscape)`.
Evidence: first block defines a full-height 400px right dock; the later block a 280px floating panel at `right:68px;top:12px`. The cascade merges them. The surviving panel is non-modal (scrim forced transparent/non-interactive in this tier) and at 1024–1280px widths it overlaps the centred 592–648px reading column by ~100px+ — it floats **over** Gurbani, readable only by closing it.
Violates: side menu must never block the Gurbani; one source of truth per component geometry.
Fix: delete the dock block; keep one panel definition and cap/shift it into the margin at minimum desktop widths (or shrink the measure while open, without moving scroll position).

**C7 — Book mode CSS uses never-defined variables — pages, bar, and nav lose their surfaces in every theme.**
Severity: **wrong-behaviour**. Location: CSS lines 594, 600, 610, 1002 (`var(--border)`, `var(--surface)`).
Evidence: `--border` and `--surface` are defined nowhere; the palette defines `--paper`, `--bg`, `--hairline`, `--sheet-bg`. Those declarations are invalid at computed-value time: book pages get transparent background and no border, nav buttons likewise, the book-menu icon's `fill="var(--surface)"` is invalid. Night/day inherit the hole.
Fix: replace with `var(--paper)` / `var(--hairline)`, or define the two aliases in `:root` + theme blocks.

**C8 — Book fetch failure renders a silently blank page.**
Severity: **wrong-behaviour**. Location: `bookFetchLines()` (~lines 7113–7122); `showSpread()` (~lines 7160–7175).
Evidence: `.catch(function(){ return []; })` turns a failed chunk fetch into an empty lines array; `showSpread` paints an empty page with a correct page number — no error, retry, or toast, indistinguishable from a blank Ang.
Fix: propagate the failure; paint an in-page error with a retry for that Ang.

**C9 — Book zoom has no pan — zooming in makes text permanently unreachable; zoom silently resets per open.**
Severity: **friction**. Location: `applyBookZoom()/setBookZoom()` (lines 7175–7176); `.book-stage{overflow:hidden}` (line 598).
Evidence: zoom is a bare `transform: scale()` inside an `overflow:hidden` stage; no drag/scroll pan exists (wheel zooms only with Ctrl). Above 100% the spread's edges are clipped with no way to reach them. `bookLeft`/`bookZoom` are memory-only and reset on every `openBook()`.
Violates: zoom is Book mode's *only* magnification (font size is correctly not adjustable there) — it must actually work.
Fix: add clamped pointer-drag pan alongside scale.

**C10 — Closing Book onto a different Ang bypasses the landing/head machinery and forces a Recenter press.**
Severity: **wrong-behaviour**. Location: `closeBook()` (lines 7192–7201); rotation auto-close in the resize handler (lines 7226–7230) takes the same path.
Evidence: if `bookLeft !== state.ang` it calls raw `loadAng(bookLeft)` — not `userLoadAng()` (no `noteJump`, no landing, no head handling) — and with `pendingRestore === null`, `render()` falls through to `savePlace(true)` on a stream the reader never chose as a reading position. He lands at the top of an Ang whose head still points at the pre-Book Ang, so Recenter immediately appears.
Violates: POSITION LOCK — no layout change may move his position or force a Recenter press.
Fix: route Book exit through the normal landing/restore path for the spread's Ang, or restore the exact pre-Book stream state when the spread never became a deliberate navigation.

**C11 — Remote head apply silence (duplicate of S1).** Severity: **wrong-behaviour**. Same as **S1**; this audit adds that when playback is playing, the live-apply branch is skipped entirely with no later notification (see also S7).

**C12 — Dead code that looks alive: appearance seg, theme float, fullscreen label.**
Severity: **friction** (maintenance hazard). Location: `appSeg` wiring (~lines 5414–5460), `themeFloat` (~5440–5461), `fsLabel` paint (~line 5962); also `updateHighlight()` / `ensureStretch()` / `preAudio` (see D16).
Evidence: no elements with ids `appSeg`, `themeFloat`, or `fsLabel` exist in the HTML — `paintAppSeg()`, its click wiring, and the fs-label paint run against `null` forever. The Menu has **no** Appearance seg at all; appearance is only the cycling top-bar/quick buttons. Dead painters that look wired invite future edits into void code.
Fix: delete, or restore a real Menu Appearance seg if a direct picker is wanted.

**C13 — Presentation code is the source of truth for the Ang pill, and mutates state.**
Severity: **friction**. Location: `paintAngSides()` (~line 3170s); `updatePager` monkey-patch (~line 3130s).
Evidence: pill chevron disabled/aria state is *copied from the hidden pager's DOM buttons* (`ps.disabled = prev.disabled`) instead of derived from `viewAng`/`state.ang`. `updatePager` is reassigned after definition (`updatePager = function(){ _updatePager0(); paintAngSides(); }`), so behaviour depends on call-time binding. `paintAngSides` — nominally a painter — also mutates `islandLanded` and fires `islandPing()` (side effects + timers) from inside a paint.
Fix: derive pill state from the same model function the pager uses; call `islandPing` from landing code, not from a painter.

**C14 — Same fact, several homes: layout state (globals vs body classes vs per-size keys).**
Severity: **friction**. Location: layout wiring (~lines 5296–5538); resize/flip machinery (~lines 2791–3100). (Speed and appearance have the same disease — see D10 and B2.)
Evidence: during a resize burst the handler mutates `paraOn`/`printOn` via `computePara()` and restores them from a string snapshot in `flipCheck()` **without** calling `applyLayoutClass()`, so globals and body classes disagree for the whole burst; any stream rebuild in that window (`appendAng` decorates using `paraOn`) renders in the new mode while the body displays the old. A genuine rotation within 1.5 s after a fullscreen change is also misclassified by `flipCheck`'s `fsChangeAt >= resizeBurstStart - 1500` test and never flips.
Fix: one layout state object; body classes and globals both derived from it in one function; tighten the fullscreen window to the burst itself.

**C15 — Position-lock guard silently gives up: owed placement dropped after 5 s, drift correction after 2 s.**
Severity: **friction** (wrong-behaviour on slow devices). Location: `lockRecheck()` (lines 2910–2935); `settleLayout()` (lines 2887–2905).
Evidence: an owed placement (`headPlaceWanted`) is **dropped** when `Date.now() - lockSettleAt > 5000`, and drift correction stops after 2000 ms. A spacer rehydration slower than that (cold chunk fetch) shifts the head after the guard has stood down; the only recovery offered is the Recenter pill.
Violates: no layout change may force a Recenter press.
Fix: keep the owed placement alive until the element exists or a genuine hand gesture/token change cancels it; drop only the *drift* window, not the *debt*.

**C16 — `applyFs()` runs two placement mechanisms that can fight.**
Severity: **friction** (edge). Location: `applyFs(user)` (~lines 2110–2135).
Evidence: on a user font change it calls `settleLayout()`; if that returns false — which includes the legitimate "placement owed, head not in DOM" case, not just `manualHold` — it *also* applies crosshair drift compensation on whatever line happens to sit at 35%. Two corrections in one change, the second aimed at a line that may not be the reader's.
Fix: drift-compensate only when `manualHold` is the reason nothing was placed; if `headPlaceWanted` is set, let the lock pay it alone.

**C17 — Mool Mantar ੴ enlargement is data-dependent, not guaranteed.**
Severity: **friction** (conditional). Location: CSS `.line.mool .w:first-child` (~line 585); render token loop (~line 3650s) / `buildLinesInner()` (~line 4180s).
Evidence: the 1.45× rule targets the first `.w` span. The renderer emits tokens that don't match the aligned word list as bare text nodes; if the opening ੴ token is ever unmatched, ੴ renders unstyled and the rule enlarges the *next* word instead. The ceremonial treatment silently depends on the timing data's first token matching.
Fix: mark the Mool token explicitly at render (dedicated span/class) instead of relying on `:first-child` of word spans.

**C18 — Gesture listeners are unscoped: typing/scrolling inside UI sets `manualHold` and kills the focus mark.**
Severity: **friction**. Location: window `touchmove`/`wheel`/`keydown` listeners (lines 3527–3530).
Evidence: unlike the main keyboard handler, these don't exclude INPUT/SELECT/TEXTAREA targets or sheet/popup surfaces: pressing Space/arrows in the search box or Ang input, or wheel-scrolling inside the Menu sheet, sets `manualHold = true` and clears the held focus mark — changing lock behaviour for the next layout change.
Fix: gate these listeners the same way the main keydown handler is gated.

**C19 — `placeRecenter()` is only re-measured on resize/boot; the float pair can overlap the player when its height changes.**
Severity: **cosmetic**. Location: `placeRecenter()` (lines 2717–2728).
Evidence: the pair's `bottom` derives from `player.offsetHeight`, but nothing re-runs it when the player changes height without a resize (now-playing wrapping ≤560px, title-length changes on item switches, phone-landscape one-row form). The island trio then sits on, or floats away from, the player.
Fix: call `placeRecenter()` from item switches and after fonts ready, or observe the player with `ResizeObserver`.

**C20 — Pervasive silent `try{…}catch(e){}` around UI repaints.**
Severity: **friction**. Location: throughout, e.g. `try{ paintJumpBtns(); }catch(e){}` at lines 2485, 2488, 3347, 3370, 3978, 4026, 6287; `restoreJump()`'s blanket catch (~line 4960s).
Evidence: `paintJumpBtns` already null-guards its elements; wrapping every call site in an empty catch means a real regression in jump-button painting (the owner's undo/redo visibility rule) fails invisibly — buttons simply never appear, with nothing in the app log (`rlog` exists and is used elsewhere).
Fix: remove the call-site catches; log once inside the painter if it ever throws.

### Checked and found SOUND (Section C)

- **Position lock core** (`settleLayout`/`placeActiveAtAnchor`/`lockRecheck`/`viewMark`): single chokepoint; `zoneRefresh()` re-derives the band from live geometry; webfont landing, fullscreen-suppressed flips, header-style flips, and manual Layout switches all end at the lock; hand-held readers get `viewMark` restoration, not a head placement. (Exceptions: C3, C10, C15, C16.)
- **Recenter threshold** (`updateRecenter`): slack is 4.5× the line's own measured line-height — matches "~4–5 lines away"; evaluated on scroll rAF, the 300 ms interval, pause/render, and explicitly after remote applies.
- **Undo/redo gating** (`paintJumpBtns`): buttons show only when Recenter is showing **and** the stack is non-empty **and** not following — never alone in the centre.
- **Ang pill lifecycle**: drops via `.ang-unit.show`, `islandPing()` on landing and on tap-raised UI, 1.6 s flash unless held by the quick cluster; chevrons mirror prev/next bounds correctly in the three defined tiers (gap tier = C5).
- **Mool Mantar CSS** (subject to C17's render caveat): `.line.mool` is block, centred, 1.12×, first word 1.45em, re-asserted as block in para/print/book — never inline, no frame/background anywhere.
- **Night falloff**: two fixed veils from live zone bounds, asymmetric .45/.72 with inner fade, `pointer-events:none`, under all chrome; Full/Partial/Off persists and repaints on change; night-only gating correct.
- **Font steps**: 10-step `FS[]`, persisted, bounds disable all three button pairs consistently; user changes route through the lock (edge = C16).
- **Bottom player**: Cook V1 Slim rules present — speed is text-only (select + `qcSpeed`), slim ≤560px overrides, shabad-skip suppressed on small portrait and shown ≥761px / short landscape.
- **Desktop menu compactness**: in the rail tier the sheet becomes a 280px compact panel growing from the rail — matches "minimal/compact, modelled on phone landscape" in intent (geometry conflicts = C6).
- **Book mode basics**: eligibility landscape ≥1024px only, enforced on open, on the seg button, and on resize (auto-close); sets its own fitted type size and ignores `--reader-fs`; pages turn by buttons/keys/swipe, no scrolling; entry pauses playback and doesn't touch the stream (exit path = C10).
- **Bars show/hide**: auto-hide only while playing; sheet-open guard; resize bursts excluded from scroll-gesture handling; quick cluster correctly subordinated to Recenter.
- **Jump stacks persistence**: per-context, device-local, persisted (`jumps-v1`, cap 3); `noteJump` skips same-line destinations and clears redo — matches the owner's jump-history rules.

---

## Section D — Playback engine, follow-along, MediaSession

**D1 — Off-1× speed silently abandons the WebAudio engine entirely: the owner's varispeed trade is inverted.**
Severity: **wrong-behaviour**. Location: engine ~lines 1347, 1379–1400, 1467–1495 (`handToEl`/`handToWa`), 1607–1625 (`load`/`play`), 1675–1682 (`playbackRate` setter).
Evidence: the pitch stretcher is hard-retired (`stState = "dead"` permanently; `ensureStretch(){ return; … }` — everything after the return is unreachable), so `startSrc()` only ever runs a buffer source at rate 1. The `playbackRate` setter: `if(v !== 1 && stState === "dead"){ if(buf || trk) handToEl(); return; }`; `load()` likewise goes straight to the native element at any non-1× rate, with no decode at all. The element "preserves pitch at speed natively" (the code's own comment).
Violates: the owner accepted **varispeed** (pitch shifts) in exchange for sample-exact WebAudio seeks everywhere except >25-min streaming files. The code delivers the exact opposite trade: pitch *preserved*, sample-exactness surrendered at 0.75×–4× for *every* track, including ordinary 6-minute Angs.
Fix: decide the trade explicitly — run the buffer source at `playbackRate = rate` (true varispeed, one line in `startSrc`) and delete the hand-off ladder, or surface the current trade to the owner as a rule change. Don't let it stand as a silent inversion.

**D2 — Triple-tap "preview" permanently steals the head and the playback position.**
Severity: **data-loss** (position). Location: preview module ~lines 7049–7101 (`pvStart`/`pvFinish`); trigger ~lines 3936–3955.
Evidence: `pvStart` performs a full double-tap equivalent — seek/switch to the word, `playAudio()`, `manualHold = false`, `savePlace()`, and `saveFocusLine(rec.line, "tap")` — i.e. it **writes the head** to the previewed word's line. `pvFinish()` only clears the timer, restores the rate, and hides the toast: it never restores the pre-preview position, head, or play state, and playback simply continues on from the preview segment.
Violates: head moves ONLY via follow-along, audio-bar seek, double-tap, or assign. A preview is a listen-and-return gesture; it currently functions as an unmarked, irreversible jump.
Fix: snapshot `{item, t, head, playing}` in `pvStart`; `pvFinish` seeks back, restores the head via the jump machinery, and restores play/pause.

**D3 — Paused seek-bar / ±5s / arrow-key seeks never move the head — the move is lost on refresh or navigation.**
Severity: **data-loss**. Location: seek `change` handler ~lines 5133–5162; `back5`/`fwd5` ~lines 5107–5108; keyboard arrows ~lines 5912–5916; contrast the 300 ms interval at line 5239.
Evidence: the seek-bar `change` handler computes the destination line (`dest = posOfLine(li2)`) for jump history but never calls `saveFocusLine`/`saveFocus` for it; `seekTo()` only sets `audio.currentTime`. ±5 buttons and arrows call the same bare `seekTo`. The head catches up only via the playing interval or the pause handler's forced save — neither fires for a seek made *while paused*. Seek while paused → refresh/switch/close → head reverts to the pre-seek line.
Violates: "head moves via audio-bar seek" — implemented only for the playing case, as a polling side-effect, not by the seek action itself.
Fix: in the seek entry point, after `seekTo`, call `saveFocusLine` for the already-computed `dest` line.

**D4 — The >25-minute rule is not what the code does; the remaining duration guard fails open.**
Severity: **wrong-behaviour**. Location: chunk registration line 1725; `loadWhole` ~lines 1548–1570; `decodeGate` ~1580–1592; `probeDuration` ~lines 1441–1452.
Evidence: (a) all five long Banis (japji, jaap, anand, rehraas, sukhmani) are `registerChunks`-ed — when the manifest loads they play as virtual WebAudio tracks, *not* streaming; the stated "stay streaming" rule holds only on the manifest-failure path. (b) The remaining guard is fail-open: `probeDuration` resolves `0` on error and both callers test `if(d > 1500) toEl(url)` — a failed probe reads as "short file" and the code proceeds to fetch + decode the whole file: exactly the 200 MB+ whole-decode the guard exists to prevent, triggered by the network failure most likely on a phone.
Fix: probe failure fails *closed* (`Infinity` → element); reconcile the chunk exception with the stated rule in one place — the registration list is the real policy, say so there.

**D5 — Chunked-track position has two disagreeing clocks: manifest durations vs decoded buffer durations.**
Severity: **wrong-behaviour**. Location: `loadTrack` ~lines 1525–1545; `landSeek`/`advanceChunk`/`pos` ~lines 1358, 1500–1520.
Evidence: chunk starts and `trk.total` are built from manifest durations, but local playback clamps/ends against *decoded* `buf.duration`, while `pos()` returns manifest-based `vbase + p`. Any manifest-vs-actual discrepancy (rounding, encoder delay, a re-cut chunk) accumulates chunk over chunk: `pos()`, `state.duration`, the seek-bar mapping, and the `currentLineEl`/`updateWordFollow` binary searches drift apart — late in Sukhmani Sahib the follow line, the head, and the seek bar can each point at a different pankti.
Violates: one fact (track position) in two places that can disagree — the incident's own structural class.
Fix: after each decode, overwrite the chunk's duration with `buf.duration` and recompute starts/total from decoded buffers; manifest durations only as a pre-decode estimate.

**D6 — Mid-playback chunk failure dumps the reader at 0:00, paused, silently.**
Severity: **data-loss** (position). Location: `ensureChunk` failure branch ~line 1518; `toEl` ~lines 1457–1463.
Evidence: on fetch/decode failure of a *next* chunk during playback, the failure branch calls `toEl(t.src)`, which nulls the track, sets `playing=false`, and loads the full file from the beginning — **no position is restored and nothing auto-plays** (contrast `handToEl`, which carefully captures `pos()` and re-seeks on `loadedmetadata`). No toast, no log, no `pendingSeek`.
Fix: in that branch, capture `pos()` into `pendingSeek` (or replicate `handToEl`'s capture/re-seek) and preserve play state before calling `toEl`.

**D7 — `pendingSeek` is a single global slot shared by every navigation path, with no item/token binding.**
Severity: **data-loss**. Location: declared ~line 1708; written at ~3900, 3916, 4777, 4943–4952, 7080; consumed at line 5211.
Evidence: one variable is assigned by tap-to-play, transport jumps, undo/redo restore, preview, and load/switch paths, and consumed by the single `loadedmetadata` handler — whichever track's metadata arrives first consumes whatever value is in the slot. Two switches in flight (tap during a rollover append, undo during a Bani switch) lose one seek or apply the first track's seek time to the second track. `pendingSeek > 0` also makes a legitimate seek to exactly 0 unrepresentable.
Fix: carry the seek as `{token/item, t}` alongside the load generation (`gen`/`state.loadToken` already exist) and verify the item before applying.

**D8 — Seek auto-correct, built for the native element's MP3 byte-estimation, is armed against the sample-exact engine too.**
Severity: **wrong-behaviour**. Location: `seekTo` lines 4756–4760; `armSeekFix`/`seeked` handler ~lines 5035–5052; also armed from `loadedmetadata` (line 5211).
Evidence: every `seekTo` arms `seekFix`; on `seeked`, if `|currentTime − expected| > 0.09` it re-seeks (up to twice), with `expected = target + elapsed × rate`. In WebAudio mode the seek is already sample-exact, so the only thing this can do is *move a correct position* — after a cross-chunk seek, `seeked` fires only when the decode lands, by which time `elapsed` includes the whole decode stall while the landed position is exactly the target; the handler then re-seeks forward by the stall duration, off the tapped word. The premise (streamed-MP3 landing error) exists only in element mode.
Fix: arm `seekFix` only when the facade reports element transport (`mode==="el" || useEl`); in WA mode trust the seek.

**D9 — MediaSession: no action handlers at all, and the card paints from the head, not the audio.**
Severity: **wrong-behaviour**. Location: `paintMedia`/`mediaLine` ~lines 2196–2240; call sites 2034/2039 (`writeFocus`), 2261, 5164/5168.
Evidence: (a) a full-file grep finds **zero** `navigator.mediaSession.setActionHandler` calls — lock-screen/notification play, pause, seek, next/previous have no app handlers; only `playbackState` and `setPositionState` are ever set, so the card's transport buttons are decorative. (b) `paintMedia` paints from `detour ? detourGlf : glf` — the *head* — returns silently if null, and is not called from `switchAudioToAng/Bani` or `loadAng/loadBani`, so after a switch the notification keeps the previous item's title/pankti until a play event or head write repaints it. (c) Title construction inverts the stated rule for Paaths: title = Paath name with the Ang demoted into the artist string; a free Ang's title is just "ਅੰਗ N". (d) The whole body is wrapped in `try{…}catch(e){}` — failures invisible.
Violates: "media notification shows Paath/Bani/Ang context as title and the active pankti as preview" — content builder is right (see Sound), but it can be stale, from the wrong item, and its controls do nothing.
Fix: register `setActionHandler` for play/pause/seekto/prev/next wired to the existing transport functions; call `paintMedia` from switch/load completions, keyed to the *audio* item.

**D10 — Speed is stored in four places, with two different fallback rules that disagree.**
Severity: **wrong-behaviour**. Location: `speedRate` var + `#speed` select + `speed-v1` + facade rate: ~lines 5113–5131; sync re-read line 6672; preview override ~lines 7049–7096. (The destructive sequence this enables is B2.)
Evidence: `buildSpeedOptions()` falls back to "the fastest the ladder offers" when the stored value isn't in the ladder (**2×, or 4× in Advanced**); the immediately following load snippet overrides with a different rule (`>2` → `"2"`). Which wins depends on call order. The change handler, `applySpeed()` on every play/metadata event, the preview's three rate listeners, and the sync storage handler all write the same fact; the `<select>` is a co-owner of state, not a view of it.
Fix: one `setSpeed(v, source)` owning persistence + facade + both paints; the preview borrows/restores through it instead of writing `audio.playbackRate` directly in four listeners.

**D11 — Duration is three facts used interchangeably, with inconsistent precedence.**
Severity: **friction**. Location: `state.duration` (set at lines 4035, 4237, 4506, 4693), `state.angDur[]`/`baniDur[]`, `audio.duration` (facade).
Evidence: `syncProgress` and the seek handlers use `audio.duration || state.duration`; `resetProgress` uses the reverse; the pause handler's end-detection uses the first form. During a switch, `state.duration` is set from JSON before the new audio exists while the facade duration is `NaN` or the manifest total (D5) — so the seek bar's scale, the `tDur` label, and the seek-bar→line mapping change meaning depending on which expression a function happened to use.
Fix: one `curDuration()` accessor with a single precedence (facade if finite, else per-item store), used by every consumer.

**D12 — Guards that never fire: facade `seeking` is always false in WebAudio mode; `audioSwitching` clears on a timer, not on completion.**
Severity: **wrong-behaviour**. Location: facade `seeking` getter line 1648; consumer `trackStep` ~line 5735; preview listener ~lines 7099–7101; `audioSwitching` set at lines 4232/4500, cleared by `play` (5164) or a fixed 5 s `setTimeout` (4234/4502).
Evidence: (a) in WA mode the `seeking` getter is hard-`false` even mid-cross-chunk-seek, so `trackStep`'s "stale geometry mid-seek — stand down" guard never stands down in the mode where seeks are async decode operations; the tracker can glide on pre-seek geometry until `seeked`. (b) `audioSwitching` — the flag that suppresses the pause handler's head-save/bar-raise and Recenter — clears 5 s after the switch *starts* regardless of whether a slow decode finished, or instantly on any `play` event even if a second switch is in flight. A >5 s chunked load on a slow connection re-exposes the mid-switch pause to the "real pause" path (`saveFocus(true)`, `showBars`, `islandPing`).
Fix: track a real `seekInFlight` boolean in the facade (set in the `currentTime` setter, cleared on `seeked` emission); clear `audioSwitching` from the engine's load completion (`gen`), not a wall-clock timer.

**D13 — Word follow-along binary search can span two stream items.**
Severity: **wrong-behaviour**. Location: `updateWordFollow` word branch ~lines 5520–5545; identical loop in `currentWordEl` ~lines 5680–5700.
Evidence: the upper bound loop takes the *last* qualifying later-item first-word as `hi`, not the *smallest* (the next item's). With ≥2 appended Angs/Banis the search range spans into the next item, whose word `start` values restart near 0 — the array is not monotonic over that range, so binary search can return a word from the wrong Ang (wrong highlight; in `currentWordEl`, a wrong row for the tracker camera). The sibling `currentLineEl` does this correctly by bounding to the audio item — the word path doesn't follow its own pattern. Sentence mode is unaffected.
Fix: bound `hi` by the current item's word count (store per-item word counts beside `angFirstWord`/`baniFirstWord`), or take `Math.min` in the loop.

**D14 — Silent error swallowing throughout the engine; failures degrade invisibly.**
Severity: **friction** (masks D4/D6). Location: `emit` line 1354; engine `catch(e){}` at ~1359, 1376–1377, 1405, 1460–1462, 1475–1480, 1487, 1607, 1621, 1642, 1652, 1677–1686; `paintMedia` catch line 2234; wake-lock catch line 5932.
Evidence: `emit(ev)` wraps every listener in `try{ f(); }catch(e){}` — a throwing `timeupdate`/`play` listener fails silently *every tick*, with no `rlog`. Decode/fetch failures route to the element fallback with no toast and no log; the app-level `audio` "error" listener can never see WA-mode failures because the facade's `error` getter returns `null` unless in element mode. `playAudio`'s rejection handler surfaces only `NotSupportedError`; an autoplay `NotAllowedError` is dropped. The failure class the owner actually hits — a track that won't play, or plays from the wrong source — presents as "nothing happened."
Fix: `rlog` in `emit`'s catch and at each fallback entry (`toEl` with a reason); let the load-failure surface fire on decode-path fallback, not only on element `error`.

**D15 — Wake lock is never re-acquired on the events that actually lose it during playback.**
Severity: **friction**. Location: ~lines 5924–5940.
Evidence: `keepAwake()` is called at script load, on `visibilitychange`→visible, and on any document click. The lock's `release` listener only nulls the variable — no re-request. Platform releases for other reasons (battery saver, races) during playback, with no further click, are never recovered — `play`, `timeupdate`, and the 300 ms interval never call `keepAwake`. Conversely the lock is held from page load even when nothing is playing. Request failures are swallowed by an empty catch and never retried.
Fix: call `keepAwake()` from the `play` handler and re-request on `release` while `!audio.paused` — the "while reading" condition the rule names.

**D16 — Dead code that looks alive (playback half).**
Severity: **cosmetic** (but it misleads every future edit — it misled the comments audited here). Location: `updateHighlight(force)` ~line 5873 (first statement `return;`, and never called anywhere — ~30 inert lines below it); the entire SoundTouch stretcher (`ensureStretch` body after `return;`, `stretchDead`, `linkStretch`, `stNode`/`stLinked`, `startSrc`'s `useStretch` branch — all unreachable with `stState` permanently `"dead"`, yet the `playbackRate` setter still calls `ensureStretch()` as if it could revive); facade `volume` (lines 1684–1687 — no UI or caller ever sets `audio.volume`); `preAudio` (layout audit C12) constructed and never referenced.
Fix: delete outright; either wire a volume control or drop the facade volume branch.

**D17 — Presentation code mutating state / state writers with presentation side-effects.**
Severity: **friction**. Location: `writeFocus` → `paintMedia` (lines 2034/2039); `autoScrollToCurrentLine` → fullscreen (~lines 5812–5825); `clearHighlight`/`clearFollow` resetting `state.curLine`/`curWord` (lines 5248–5255, 5281–5287); `pvStart` painting `.now` (line 7088).
Evidence: the head *writer* calls the MediaSession *painter* on every follow save — a storage/sync operation with a UI side-effect, the painter reading back the just-written global. The scroll director attempts `requestFullscreen()` every 10 s while playing (silent catch) — a view function mutating browser chrome. Highlight painters own follow state: `clearHighlight`, called from switch/tap paths, unconditionally resets `curLine/curWord`, so "which line is lit" and "which line the painter thinks is current" are one variable owned by both layers.
Fix: move `paintMedia` calls to the play/pause/switch handlers; gate the fullscreen attempt to the play-tap handler; keep painter bookkeeping out of shared `state`.

**D18 — Head-save throttle can drop the final head on an abrupt exit while playing.**
Severity: **friction** (bounded: ≤3 s / ~1 line). Location: `saveFocus` throttle ~lines 2041–2052; `savePlace` → non-forced `saveFocus()` line 1964; `pagehide`/`visibilitychange` lines 2109–2110.
Evidence: follow saves are throttled to one per 3 s per item. The pause path forces a final save — good — but the exit paths don't: `pagehide`/hidden calls `savePlace()`, whose tail is a **non-forced** `saveFocus()`, so if the last interval save was <3 s ago the exit save is suppressed and the stored head is up to a line behind the spoken line when the app is killed mid-playback.
Fix: force the save in the `pagehide`/hidden path (the `logFinal` machinery for exactly this already exists and is used on pause).

### Checked and found SOUND (Section D)

- **1.75× exists**: `SPEED_BASE = ["0.75","1","1.25","1.5","1.75","2"]`; the Advanced ladder extends without removing it; the value persists and is re-asserted on load/play/metadata. (Ownership is D10; the destructive apply sequence is B2.)
- **Follow-along highlight modes**: default is genuinely Off; only `sentence`/`word` accepted from storage; persisted. Sentence mode has no end-of-line expiry (owner's Nov 26 rule, enforced in both `updateWordFollow` and `clearExpiredHighlight`); Word mode commits `curWord` only when the word element is in the DOM, so pruned sections repaint on rehydration.
- **Head vs hand-scroll separation (the core rule)**: scroll/touch/wheel/keydown handlers set `manualHold`/`manualScrollAt` and clear the focus *mark*, but never call `writeFocus`/`saveFocusLine`; `savePlace`'s view-sampled line goes only into the device-only place record, and its `saveFocus()` call is audio-derived. Hand browsing does not move the head in any path traced.
- **Follow-along drives the head from audio position**: the 300 ms interval and pause handler derive the line solely from `audio.currentTime` via `currentLineEl`, which correctly bounds its binary search to the *audio* item in stream mode — the line path does not have D13's bug.
- **`handToEl` position preservation**: the one hand-off that must preserve position does — captures `pos()` + playing state, re-seeks on `loadedmetadata`, restores play; `handToWa` is symmetric.
- **Engine resource discipline**: prefetch cache capped at 3 ArrayBuffers with current/next protected; chunk buffers keep only prev+current+next decoded; prefetch refuses files >8 MB; next-chunk pre-decode triggers 45 s before a boundary.
- **Seek-bar drag wedge handled**: `state.seeking` recovers on `pointerup`/`pointercancel`/`blur` if `change` never fires — the progress UI can't freeze permanently from a cancelled drag.
- **Jump history (playback-adjacent)**: persists on-device (`jumps-v1`), per-context, cap 3, same-destination jumps record nothing, follow-along and sync never write it.
- **MediaSession metadata content (when painted)**: album "Gurbani Reader", ੴ artwork 192/512, pankti cleaning (vishraam dropped, dandi kept, word/char budget) all match the rule — the defects are D9's staleness/handlers, not the content builder.
- **Rollover continuity**: `ended` → append-with-play for both Ang stream and Bani chain, including the in-flight-append race (`appendPlay` records the intent instead of dropping it).
- **No in-memory-only playback settings**: speed, auto-scroll, highlight mode, Advanced mode all persist and are re-read by the sync layer; engine caches/buffers are correctly treated as disposable.
