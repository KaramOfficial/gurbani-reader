# Gemini full-design review of DESIGN-AUDIT-FULL.md — 2026-11-29

Chat: https://gemini.google.com/app/c390f326c7a3a242

## Verdict
Core sync-head conflict/recovery model is much better than v1, but the overall design is NOT sound at the foundation: "a well-instrumented monolith with a good conflict rule sitting on fragmented state, split-brain playback, no offline shell, and quota-by-hope sync." Keep the conflict rules; RE-DESIGN state boundaries, playback architecture, offline shell, and quota/sync budgeting — corrections on the current structure will keep producing whack-a-mole failures only users notice.

## Missing/shallow angles in the audit itself
- 3am half-asleep ergonomics: accidental gestures, sensory shock, bright floats, confusing Heal/Recenter/Undo prompts when groggy — calm/reversible UI is a design layer, unexamined.
- 5% battery / thermal throttling: no low-power mode, no battery-aware degradation, no "save head before the OS kills you" guarantee.
- Sustained no-signal: offline treated as edge cases; needs an explicit offline-state model (cached / pending / stale / forbidden until reconnect), incl. partially-cached corpus behaviour.
- Six months of daily use: accumulation/entropy as a first-class design problem (history growth, pruning, cache eviction, quota pressure, schema-incompatible old datasets).
- OS/browser updates: app inherits browser defaults (preservesPitch, autoplay, storage eviction); no platform-assumption contract or feature-detection design.
- Shared device / second family account: isolation examined mechanically, not as ergonomics + privacy (visible "whose data is this", mid-read switch safety).
- Scale to 1430 Angs + all Banis: treated as inventory gap, not budgets (search/jump/cache/DOM/memory) — scale is a hope, not a constraint.

## Deeper design errors under the top findings
1. Legacy mirrors/detourGlf/side doors = absence of ONE authoritative state model with unidirectional flow. Retiring a key is not the fix; one state store + banned side-door writes is.
2. Bani/free non-sync + quota fragility = no SYNC ENVELOPE design (what syncs, how often, what's local-only, batching, budget-exceeded behaviour) decided before fields.
3. Pitch/zombie-stretcher/MediaSession divergence = split-brain playback with no unified MEDIA STATE MACHINE (current item, playback state, pitch/rate contract, OS controls — one source of truth).
4. Logging blind spots = observability bolted onto imperative branches instead of emitted from state transitions; guaranteed to have holes.

## Next field failure prediction
Row 30 — free-tier quota "by pace, not by design": silent cliff, shared with Nitnem Tracker; two devices / ≥3× speeds / busy Tracker day exhausts 20k/day and sync silently degrades to stale heads. Pitch-by-fallback is the close runner-up.

## Process mechanism (would have caught Bani/free)
Design-to-Code Traceability & Invariant Matrix ("Promise-to-Path Gate"): every design promise mapped to its implementation path + proving test, per mode (Paath/Bani/Free); a blank or local-only cell is a BLOCKING defect at design review, not a TODO.

## Required re-designs (not corrections)
- One authoritative state store; side-door writes banned by construction.
- Sync envelope with an explicit write budget and budget-exceeded behaviour.
- Unified media state machine.
- Offline shell (service worker) + offline-state model.
- Observability emitted from state transitions.
- Modular boundaries instead of the 8,287-line single-responsibility tangle (within the single-file constraint: strict module scopes).
