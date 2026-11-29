# STATE — Gurbani Reader design corpus (handoff note)

*This folder is the record. Any agent picking the work up cold starts here, then reads DESIGN-V3.md (the current design, incl. §10 coverage completion and §10.9/§11 the landing law + entry-point inventory). The workspace copies in `~/workspace/reader-sync-review/` are working copies; this repo copy is canonical and is updated in the same or paired commits as code.*

## Current live build
- **v3.1.2**, commit `6995977`, token `2026-11-29-v3.1.2` (HTML comment line 2 + JS `BUILD` + `sw.js` `BUILD` — three copies, byte-equal).
- Canonical: https://karamofficial.github.io/gurbani-reader/ (repo `KaramOfficial/gurbani-reader`). The Muse artifact copy and the `/sync4/` duplicate were deleted on the owner's order — never point anywhere else.

## What v3.1.2 is
The v3.1 build (ReaderStore single store, sync envelope with budget ladder + error classification, MediaCore with the verified offline-WSOLA pitch set, service worker, transactional account swap) **plus the Phase 0 landing fix**:
- ONE landing law (DESIGN-V3 §10.9): landings are confirms — `landJumpFocus` writes the head only under a genuine undo/redo intent; the render gate's confirm is write-free (seed-when-no-head is the only landing write); boot/restore renders AT the head in every boot branch (`restoreFromPlace` under the boot flag + the two inline branches).
- Gate at ship: `test_bootland.py` (the blocking incident-#2 replay) ALL PASS; `test_replays.py` ALL PASS; `test_sync4.py` 1 failure that is **pre-existing on pristine v3.1.1** in this sandbox ("sync.push names the head it carried (201/3)" — log-order timing; identical signature on the untouched build).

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
1. **QUICK SHIP #2 — fresh build from the design** (owner reprioritisation, 2026-11-29 evening): implement the app from DESIGN-V3 + corrections in staging; gate = core matrix rows + ALL incident replays (morning clobber `test_replays` R-a, update-float loop R-buildnotice family, jump-landing clobber `test_bootland`, phone→desktop refresh-opens-on-head) + the mechanical grep audit that setHead call sites exactly equal the §11 entry-point inventory. Ship live when green; do not wait for item 2.
2. **DESIGN-FINAL track** (after ship #2 is live): complete DESIGN-FINAL.md claiming all 82 COVERAGE-SWEEP mechanisms + 12 format contracts with property + mechanism, time-windowed properties, full-angle audit, Gemini adversarial review. Partial fold-in already exists as DESIGN-V3 §10 (rows 43–68) + §10.9 (rows 69–70) + §11 — DESIGN-FINAL absorbs and completes it. Sweep items whose code fixes were designed in §10 but NOT yet built into the live build (they were mid-implementation when the rebuild was ordered; the WIP tree is preserved at `/tmp/worktree-v32-wip.html` on the build VM): float coordinator (§10.4), exitFlush (§10.3), SW addAll/cache accounting (§10.2), single-parser build identity + tap-activates-worker + hourly check (§10.1), grammar single definitions (§10.5), UTC log export, speed-domain, wake-lock binding, storage probe, layout view-slice. The fresh build (item 1) implements them from the design; they are NOT in v3.1.2 except where the landing fix touched the same functions.
3. Owner's own acceptance checks still owed (from v2/v3): real two-device acceptance test; Paath-3 cloud write check; fresh-sign-in claim check; Firefox phone ear test (Ang 196 lines 4/5); lock-screen/MediaSession glance under pure WebAudio.
4. Known pre-existing sandbox flake: test_sync4 "sync.push names the head it carried (201/3)" fails intermittently in the 1.5-CPU sandbox on pristine builds too — verify against pristine before attributing.

## Test harness (workspace, not in repo)
`~/workspace/test_*.py`, run as `READER_DIR=<tree> qa-venv/bin/python test_<name>.py` from `~/workspace` (Playwright; suites stub Firebase in-page; run sequentially, never parallel with edits). Suites: test_replays, test_sync4, test_sync, test_modes, test_fixes, test_stretch, test_bootland, test_v31 (partially written).
