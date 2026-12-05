# Fix Summary — Gurbani Reader head-clobber pass, 2026-11-29

Repo: `KaramOfficial/gurbani-reader` (`~/workspace/gurbani-reader-repo`), single file `index.html`.
Build token: `2026-11-25-sync4` → **`2026-11-29-sync4-headfix`** (HTML comment line 2 + `BUILD` var in the sync closure; both must match or the app nags every other device to refresh).

All fixes are in `index.html` unless noted. Line numbers are approximate (post-fix file).

---

## Critical fixes (data-loss class: a non-head-set overwriting the true head)

### F1 — Render landing gate promoted a view line over a head on another item *(the incident)*
- **Where:** `render()`'s pendingRestore landing block, the "UNIVERSAL HEAD RULE" gate (~line 3790).
- **Was:** the gate computed the head's idx only when the head was on the *same item*; a head on a different item yielded `efIdx === null`, which the condition treated as "no head" and let `writeFocus(viewedLine)` through.
- **Now:** the write goes through only when (a) `effFocus()` is null (no head at all in this world), or (b) the landed line *is* the head (same mode, item, idx). Any other existing head blocks the write. The Bani no-head seed case the gate was built for still works (effFocus null for that Bani).
- **Comment:** the gate's comment block now documents the corrected rule and the full incident.
- **Test:** `test_sync4.py` → `T-clobber reload: head survives a view restore on another Ang`, `T-clobber reload: no push carries the viewed line over the cloud head`, `T-seed: no head anywhere — the restore landing seeds the head (196/39)`.

### F2 — Already-seen cloud records could never heal a locally clobbered record
- **Where:** `handleDoc()` foreign-record path (~line 6820).
- **Was:** a record whose server stamp was `<= seen[recId]` was skipped unconditionally. After the 14:12 apply, the cloud's Ang 200/9 stamp was already in `seen[]`, so on the 14:14 reboot the cloud could not re-assert itself; the local clobber pushed over it instead.
- **Now:** on the *healing delivery* — the first server snapshot after a boot/wake, while pushes are still gated behind hydration — an already-seen record whose canonical data differs from the local record is re-applied (`sync.heal` / `sync.skip reason=heal-applied`). After healing, `applyRecord` re-marks `sent[]` with the applied canon, so the following push is a no-op (no loop). Later re-deliveries do **not** heal: by then a local divergence may be a genuine change whose push hasn't landed, and it must win its own race. This scoping was a deliberate deviation from the naive "heal on every re-delivery" design, which would have created a new loss path (reverting a just-tapped pankti when an unrelated field — e.g. a presence write — re-delivered the doc inside the ~1.5 s push window).
- **Test:** `T-clobber heal: already-seen cloud record heals a locally clobbered head`.

### F3 — `syncMute` existed but was never wired
- **Where:** `applyRecord()` (~line 6700); `syncMute` is defined ~line 1915 and checked by `savePlace`/`writeFocus`.
- **Now:** `applyRecord` sets `syncMute.on = true` for the duration of the apply (in a `try/finally` that also resets `applying`), matching its documented intent: while a remote record is landing, local saves stand down.

### F4 — `deriveCtx` read FOCUS alone; a remote apply-while-playing was pushed over by the stale live focus *(audit suspect #4, also covers #6)*
- **Where:** `deriveCtx()` (~line 6420).
- **Was:** for the current Paath, the record was derived from `FOCUS_KEY` only. `applyCtxRecord` writes the ctx snapshot but (correctly) does not touch the live focus while playing or in a detour — so the two stores diverged, and the next push derived the stale focus and overwrote the just-applied record.
- **Now:** `deriveCtx` reconciles FOCUS vs the ctx snapshot by the head's own reading timestamp (`glf.ts`): the newest head wins, whichever store holds it. A Bani-mode focus in the Paath world still falls back to the ctx snapshot as before. The boot chain and `reenterWorld` re-derive live records from ctx only when the Paath id changes; their same-id divergence is covered by this same reconciliation on the push side.
- **Test:** `T-reconcile: a newer ctx snapshot beats a stale live focus on push`, `T-reconcile: a newer live focus beats the ctx snapshot on push`.

### F5 — Wake-gate watchdog reopened *all* pushes after 8 s, including heads *(audit suspect #5)*
- **Where:** `regate()` / `pushNow()` / `handleDoc()` (~lines 6500–6720).
- **Was:** `regate()` sets `hydrated = false` and starts an 8 s watchdog that sets `hydrated = true` even if the server `get()` never returns. A just-woken device with a stale head could push it over the cloud in that window — the exact failure the gate exists to prevent.
- **Now:** a separate `pullSettled` flag gates **ctx (head) records only**. It is set exclusively by a real server snapshot in `handleDoc` (any non-cache delivery — the same condition that sets `hydrated`), cleared by `regate()` and on auth change, and deliberately **not** set by the watchdog. The watchdog still reopens settings/paaths pushes (a setting cannot destroy a journey). Deleted-Paath ctx cleanup writes wait for the same settled pull. Nothing wedges offline: local reading/saving is unaffected, and the live listener sets the flag the moment connectivity actually returns.
- **Test:** `T-pullgate: after the watchdog, a settings change still pushes`, `T-pullgate: no ctx (head) write leaves a woken device before the pull settles`, `T-pullgate: once the pull settles, the owed head push lands`.

### F6 — Stale `pendingFreeLand` flag could be inherited by a later load of the same Ang *(audit suspect #1)*
- **Where:** `userLoadAng()` / `loadAng()` (~lines 4670–4760).
- **Was:** `pendingFreeLand` was set by `userLoadAng` and cleared only in that load's completion (or its matching-token `catch`). A superseded load left the flag set; a later load of the same Ang — including a boot/view restore — would then mint a line-0 head.
- **Now:** `loadAng` *consumes* the flag at entry (`myFreeLand`), synchronously after the only setter. No later load can inherit it. The completion's head-reset re-check (head not on this Ang) is unchanged, so deliberate navigation landing behaves exactly as before.
- **Test:** `T-freeland: deliberate navigation landing sets the head to the new Ang's first line (197/0)`.

### F7 — A load's own `pauseAudio()` could be saved as a reader pause in the wrong world *(audit suspect #9)*
- **Where:** `loadAng()` / `loadBani()` entry; the audio `pause` handler (~line 5180).
- **Was:** loads call `pauseAudio()` but did not stamp `audioSwitchAt`, so the pause handler's switch-pause exclusion (`< 1200 ms`) did not cover them. A load-time pause could run `saveFocus(true)` with `state` already naming the new item and world flags (`detour`) already flipped — a head write routed by a world the audio never belonged to. (In most paths a first-line-map guard happened to return early; that was luck, not design.)
- **Now:** both loads stamp `audioSwitchAt = Date.now()` at entry, aligning them with the handler's existing doctrine: a switch pause is never saved as a reader pause.
- **Test:** covered indirectly by all navigation/landing tests in `test_modes.py` / `test_fixes.py` (no head corruption on section loads); no dedicated new test — the failure needed a >1.2 s fetch plus a playing audio element, which the stub harness cannot reproduce deterministically. Flagged honestly here.

---

## Audit verdicts — checked and found SAFE (no change)

| Path | Why safe |
|---|---|
| `saveFocus` (follow-along interval, pause handler, `savePlace` while playing) — suspect #3 | Derives the line from `currentLineEl()`, which binary-searches `audio.currentTime` over the *audio item's* line slice. It never samples the crosshair/view. |
| 300 ms playback interval during appends/prepends/rollover — suspect #10 | `currentLineEl` restricts the search to the current audio item's slice (`state.ang`/`state.id`, updated by `switchAudioToAng/Bani`); stream maps are rebuilt synchronously, so no interval tick can observe a half-shifted map. |
| `loadBani` seeding — suspect #2 | An existing Bani head (`bSlot.glf`) always wins; the place-derived seed fires only when the Bani has **no** head, and the first-line seed only when it has neither place nor head. No existing head can be overwritten. |
| `snapshotCurrentPaath` + callers (`enterFree`, `switchPaath`, `loadBani`) — suspect #7 | Returns immediately in a detour; callers invoke it *before* the world flips, while `glf` still belongs to the outgoing Paath; a Bani focus never enters a Paath snapshot (existing head stands). |
| Assign-to-Paath (`assignFocusToPaath`) | A legitimate head-set by definition; writes FOCUS+LAST for the current Paath or `writeCtx` for another, never both worlds. |
| Migration writers (`writeCtx` for the legacy Default fold + place→head scrub) | One-time boot migration; the scrub converts a legacy place to a head **only when the snapshot has no head**. |
| `switchPaath` / boot chain / `reenterWorld` FOCUS+LAST installs | Install the *target* section's own snapshot as the live records — a world switch, not a head move. Same-id FOCUS/ctx divergence is handled by F4. |
| `saveFocusLine` callers | All deliberate transports: double-tap play (`tap`), `gotoLineIdx` shabad skip, `landJumpFocus` undo/redo, triple-tap preview (plays from the word, like a double-tap). |
| `handleDoc` own-echo branch — suspect #8 | Adopts own writes; a late older echo (`at < prevSeen`) can regress neither `seen[]` nor the `sent[]` baseline. Settings/paaths already-seen handling is covered by the same F2 heal. |
| LAST_KEY writers | LAST is a device-local view/session place, never synced; after F1 it is never a head source (head-derived places are written *from* the head via `placeFromFocus`, never the reverse). |

---

## Logging pass (Part A) — all in `index.html`

| Change | Where |
|---|---|
| Ring buffer 300 → **1200** entries | `RLOG_CAP` (~line 2452) + header comment |
| Session id per page load, stamped on every entry; **full date + sid** in exported lines; `app.boot` carries `sid`; sync init logs `app.build {build, sid}` | `RLOG_SID`, `rlog()`, `logText()`, sync IIFE |
| `sync.push` carries per-ctx **heads {item, idx}** and **`ms` duration**; failures log `sync.push.fail {recs, heads, ms, code}` | `pushNow()` |
| **`head.move`** on every head change: `{section, reason, from, to, final}`; reasons follow/tap/assign/landing/seed/jump/remote-apply; follow coalesced to 1/~5 s per section (item changes always log); forced final entries on pause | `logHeadMove()` + `writeFocus(reason, logFinal)` + callers (`saveFocus`, `saveFocusLine`, landing gate, free-land, assign, Bani seed, `applyCtxRecord`) |
| `land.head` gate decision (write/skip + why + landed vs existing head) | `render()` landing block |
| `boot.restore` once per boot: world/mode, restored view item/idx, head item/idx, Paath | after the boot IIFE |
| `sync.skip` for ctx records: `own-echo`, `already-seen`, `unknown-paath`, `heal-applied` | `handleDoc()` |
| Connection story: `net.online` / `net.offline`, `app.visibility`, `sync.regate {phase: lock/unlock, why: wake/snapshot/watchdog}`, `sync.gate {blocked, why}` (once per locked episode), `sync.recover.done {attempt}`, `sync.recover.settled {attempts}`, `sync.pending.clear {ms}` | sync closure |
| `place.save {via, world, item, idx, src, head}` on visibility-hidden and pagehide — the exact write that hid this bug | outer save handlers |
| Section switches carry both heads: `paath.switch {from, outHead, outSnap, inHead}`, `section.switch` for `enterFree` and Paath→Bani | `switchPaath`, `enterFree`, `loadBani` |
| Storage errors on head paths are `store.read`/`store.write` error logs, not silence: ctx read/write, focus write, LAST read, recent read, sync meta read/write, sync `lsSet` for focus/last/meta/ctx keys | scattered, key paths only |
| Presence writes log only on playing-state or screens-count change (the 90 s tick no longer floods the ring) | `presWrite()` + `presLogSig` |

---

## Tests

Suites (Playwright, `READER_DIR=~/workspace/gurbani-reader-repo`, `~/pw-venv/bin/python`):
`test_sync4.py`, `test_sync.py`, `test_modes.py`, `test_fixes.py` — results in the delivery report.
New in `test_sync4.py` (12 checks): T-clobber ×6 (setup/heal/reload ×2/logging ×2), T-seed, T-reconcile ×2, T-pullgate ×3 (stub extended with `hangGets`, `muteNotify`, `setPayloads`), T-freeland.
Environment note: the venv's Playwright 1.64.1 expects Chromium 1248 but the cache holds 1255 — `~/.cache/ms-playwright/chromium{,_headless_shell}-1248` are symlinks to the 1255 builds (created this pass; harmless).
