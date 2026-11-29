# STATE — Gurbani Reader design corpus (handoff note)

*This folder is the record. Any agent picking the work up cold starts here, then reads DESIGN-V3.md (the current design, incl. §10 coverage completion and §10.9/§11 the landing law + entry-point inventory). The workspace copies in `~/workspace/reader-sync-review/` are working copies; this repo copy is canonical and is updated in the same or paired commits as code.*

## Current live build
- **v3.2 — the fresh build from the design (SHIP #2)**, token `2026-11-29-v3.2` (HTML comment line 2 + JS `BUILD` + `sw.js` `BUILD` — three copies, byte-equal). Previous build v3.1.2, commit `6995977`.
- Canonical: https://karamofficial.github.io/gurbani-reader/ (repo `KaramOfficial/gurbani-reader`). The Muse artifact copy and the `/sync4/` duplicate were deleted on the owner's order — never point anywhere else.

## What v3.2 is
The complete app implemented fresh from DESIGN-V3 (the §10 code fixes completed, the §10.9 landing law, the §11 writer inventory), composed in `staging/` and swapped live only after the full gate passed. It is v3.1.2's designed behaviour **plus everything §10 designed but the old build had not yet implemented**: the float coordinator (§10.4, with the same-kind-replaces clarification folded into §10.4), the single ordered exit flush (§10.3, with the fresh-build amendment: the exit commit carries the live head RECORD, never a position-derived line — the first gate run caught the position-derived form manufacturing a head move, R-bootclobber), atomic SW install + cache accounting (§10.2), single-parser build identity + tap-activates-the-waiting-worker + hourly build check (§10.1), the field-grammar single definitions (§10.5), UTC log export with device-offset header (§7), the speed-domain fix (a synced speed is never silently clamped — §10.6), wake lock bound to playback (§10.6), the storage-eviction probe (row 55), and layout kept in the store's view slice (row 66).

**Gate at ship (all run against the staging tree, `TZ=America/Toronto`, sequentially):**
- `test_bootland` ALL PASS (R-bootclobber + R-bootland — both Nov-29 incidents' landing forms).
- `test_replays` ALL PASS (R-a morning clobber, R-b reboot, R-c stale wake, R-d offline repair, R-e undo anchor, R-f account switch, R-g tombstone).
- `test_sync` ALL PASS · `test_modes` ALL PASS · `test_fixes` ALL PASS · `test_stretch` ALL PASS (pitch parity: 440Hz/140Hz hold at 0.75–2×).
- `test_sync4`: all pass except the known pre-existing sandbox flake "sync.push names the head it carried (201/3)" — proven identical on pristine v3.1.2 in the same session (fails under an instrumented probe on the untouched build too; passed once on pristine in a full run; log-order timing in the 1.5-CPU sandbox).
- `test_v31` (informational): all pass except R-buildnotice (b), which fails **identically on pristine v3.1.2** — the suite expects a focus-triggered recheck inside §10.1's designed 10-minute focus throttle; the design wins (code = design), the suite is partially written.
- §11 mechanical audit: `setHead` call sites in the shipped code exactly equal the W1–W8 inventory (definition + W7 store-internal + dispatch door + W1 writeFocus + W2 assign + W3 Bani seed + W6 bounded adoption + W4/W5 sync winners). No others.
- Suites run with `TZ=America/Toronto`: the harness browser otherwise runs UTC, where §10.4's device-local night damping (22:00–06:00) holds toasts the suites expect — an environment correction, not an assertion change.

**Not at parity (named, never silently dropped):**
- §3.4's Web-Worker WSOLA + head-window fast start: the shipped pitch mechanism is the verified sliced-main-thread renderer (the pitch set STATE has long declared FINAL — `stWant`/`stRender`/`stretchInfo`); worker rendering remains a design aspiration, not built.
- Row 22's ninth Bani (ਰੱਖਿਆ ਦੇ ਸਬਦ): Checker-host data dependency — not buildable from this repo.
- Row 34 Bani-audio second source: a hosting task; §10.7 marks it DEFERRED.

## The two incidents that shaped the current design (do not regress)
1. **2026-11-29 morning (Ang 200/9):** remote apply never moved the view → exit save stored the VIEW place over the shared key → reboot landing promoted the viewed line (196/39) to head → clobber pushed. Killed by: head-only store, per-section heads, the confirm-only landing gate, journal reconcile.
2. **2026-11-29 evening (Ang 199/44):** sync worked; the boot restored head {199,44} but the SCREEN stayed on the stale view {196,39}, and a jump-path landing then WROTE {196,39} as the head and pushed it. Killed by §10.9: boot renders at the head; landings cannot reach setHead; jump writes only on genuine user navigation. Owner's manual recovery that night: the displaced {199,44} sits on the desktop tab's undo stack (the bad write went through the writer, which archives displaced heads) — and he still owes setting Sehaj Paath 1 to **Ang 200 line 9** once for the *morning* loss (that one is not auto-recoverable; the journal starts with the new build).

## Standing owner rules (all absorbed in DESIGN-V3; the short list)
- Code = design, exactly. If the build needs something the design doesn't say: STOP, amend the design here first, then code.
- Head-only model: never track scroll position; the head moves only via follow-along, audio-bar seek, double-tap, Paath-popup assign, deliberate navigation, undo/redo.
- Every section (each Paath, each Bani, free reading) owns a last-active line; refresh/reopen lands on it (first line only if none, or on deliberate navigation to a different Ang).
- Any head displacement archives the displaced head to that context's on-device undo stack (cap 3, never synced) first; heal/remote-apply that changes the current section's head is NEVER silent (float + Recenter offered).
- Position lock: the active line stays locked across any layout change unless he scrolled away manually.
- Bani names exactly as the trusted source: ਜਪੁਜੀ ਸਾਹਿਬ, ਜਾਪੁ ਸਾਹਿਬ, **ਤ੍ਵਪ੍ਰਸਾਦਿ ਸ੍ਵਯੇ** (no Sahib), ਚੌਪਈ ਸਾਹਿਬ, ਅਨੰਦੁ ਸਾਹਿਬ, ਰਹਰਾਸਿ ਸਾਹਿਬ, ਕੀਰਤਨ ਸੋਹਿਲਾ (no Sahib), ਸੁਖਮਨੀ ਸਾਹਿਬ. ਰੱਖਿਆ ਦੇ ਸਬਦ is missing from the app (Checker-host data dependency).
- Sukhmani source audio has a 12.3s silence between Ashtpadi 12/13 — owner ruled: leave it, faithful to the source.
- Voice-search matcher is vendored: source of truth is `gurbani-voice-search/src/matcher.js`; the matcher must never depend on vishraam marks.
- The pitch set (offline WSOLA renditions, `stWant`/`stRender`/`stretchInfo`) is FINAL and verified — do not reimplement.
- Design-first pipeline for every change: design → full-angle audit → property inventory → adversarial (Gemini) review of the DESIGN → promise-to-path matrix as the ship gate.

## Open / next steps (in the owner's current priority order)
1. **DESIGN-FINAL track** (now the head of the queue — SHIP #2 is live): complete DESIGN-FINAL.md claiming all 82 COVERAGE-SWEEP mechanisms + 12 format contracts with property + mechanism, time-windowed properties, full-angle audit, Gemini adversarial review. Partial fold-in already exists as DESIGN-V3 §10 (rows 43–70) + §10.9 (rows 69–70) + §11 — DESIGN-FINAL absorbs and completes it.
2. Owner's own acceptance checks still owed (from v2/v3): real two-device acceptance test; Paath-3 cloud write check; fresh-sign-in claim check; Firefox phone ear test (Ang 196 lines 4/5); lock-screen/MediaSession glance under pure WebAudio. Plus the two manual place recoveries from Nov 29: Sehaj Paath 1 to **Ang 200 line 9** (morning loss), and confirm Paath 1 at Ang 199 idx 44 via the desktop's Undo arrow (evening landing) if not already done.
3. Known pre-existing sandbox flake: test_sync4 "sync.push names the head it carried (201/3)" fails intermittently in the 1.5-CPU sandbox on pristine builds too — verify against pristine before attributing. Same for test_v31's R-buildnotice (b) vs §10.1's designed focus throttle.

## Test harness (workspace, not in repo)
`~/workspace/test_*.py`, run as `READER_DIR=<tree> qa-venv/bin/python test_<name>.py` from `~/workspace` (Playwright; suites stub Firebase in-page; run sequentially, never parallel with edits). Suites: test_replays, test_sync4, test_sync, test_modes, test_fixes, test_stretch, test_bootland, test_v31 (partially written).
