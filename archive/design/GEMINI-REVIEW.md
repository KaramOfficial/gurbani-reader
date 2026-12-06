# Gemini adversarial review of DESIGN-REVIEW.md — 2026-11-29

Chat: https://gemini.google.com/app/f7a54b8053dfd19e
Verdicts: §1 Flawed · §2 Flawed · §3 Flawed · §4 Sound with changes · §5 Flawed · §6 Sound with changes

## §1 Remaining head-overwrite paths — FLAWED
- `seed` can mint a durable head (actTs=now) on passive entry (prefetch/hydration/interrupted nav), not only on genuine opens.
- Wake/reconcile: a stale/partial snapshot settling before get() can run winner() on bad data mid-action.
- Offline-reconnect: sent-canon vs actually-persisted mismatch can leave dirty bit set → next push re-sends a wrong local winner over a correct cloud head.
- Account switch: no flush/abort of in-flight pushes/listeners from the old account before state swap → late Account A write can land in Account B's dataset.
- FIX: seed callable ONLY from an explicit user-initiated section/Bani open; reconcile() cancels/ignores pending callbacks from the prior auth session before clearing state and locking pushes.

## §2 Win rule (actTs client clock) — FLAWED
- Fast clock device wins everything until corrected; NTP backward jump leaves future-stamped cloud records beating all genuine reads until wall-clock catches up; dead RTC device can never win and has no recovery path.
- Doc's mitigation ("devices share network time, loser survives in journal") judged insufficient — the loser may never see the overwrite.
- FIX: server-anchored offset (serverNowOffset from every settled snapshot); clamp actTs to ≤ estimatedServerNow + 30s in setHead/winner; log clock.skew when |actTs − estimatedServerNow| > 5s.

## §3 History-based recovery — FLAWED
- journalBest = max actTs conflates "later" with "intended". Recovery CAN resurrect deliberately abandoned positions:
  - Undo: restored head keeps old actTs and journal still holds the displaced entry → reconcile restores line 50, undoing the undo.
  - Deliberate backward re-read / assign: a skewed or stale higher-actTs record beats the deliberate backward move.
- FIX: per-section lastUserIntentTs — every local user action (tap, assign, nav, undo, redo) stamps max(now, currentHead.actTs + 1), so undo/redo ADVANCE the head's effective actTs instead of keeping a stale one; journalBest only considers entries at/after the last backward anchor (undo/assign clears journal candidates strictly ahead of the anchor).

## §4 Free-reading head as its own section — SOUND WITH CHANGES
- Free head churn from exploratory Ang jumps is acceptable; real issue: v2-recent must never be updated by remote applies, or boot landing becomes "whichever device pushed last".
- FIX: v2-recent updates only on local user actions / explicit section switches, never on reason="remote".

## §5 Missed moments — FLAWED
- Remote head move while reading → float/pill: "Synced to Ang 205 · line 4 from Phone" + Recenter (converges with owner's heal-float rule).
- Reconcile heal/adopt → visible note ("Restored … from local history" / "Adopted … from Desktop").
- Sync gate locked / offline → small "Sync paused — offline" indicator.
- Schema v > current read-only fallback → "Update available — sync paused to protect progress".
- Undo/redo displacement → brief toast naming restored Ang/line.
- FIX: lightweight notification hook on setHead(reason="remote") for the active section + on reconcile() when healed/adopted non-empty; updates Recenter badge/float without moving the view.

## §6 Readest gaps — SOUND WITH CHANGES
- Missing: tombstone/soft-delete for removed sections (stale device can resurrect a deleted Paath on reconcile); manual sync affordance; explicit conflict surface.
- FIX: deletedAt tombstone field in v2-sections respected by reconcile(); a manual "Sync now" action wired to reconcile().
