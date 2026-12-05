# Gemini adversarial review of DESIGN-FINAL — 2026-11-29

Chat: https://gemini.google.com/app/cf881409e0e0dd58 (account karam421996@gmail.com)
Verdict: **BUILD WITH NAMED CHANGES**

## Named changes (Gemini's verdict list)
1. Reconcile exit-flush semantics across §5.1, §10.3, §11 W1a — adopt §10.3 normatively (exit flush never derives a line from audio position); update §5.1 + W1a to match.
2. Unify heartbeat + speed-sync statements across §2.1, §2.3, §10.6, §10.11 — presence cadence (60s playing / 300s idle-visible) consistent; speed device-local everywhere incl. Row 49.
3. Clarify SECTION_ENTER vs HEAD_SET(seed) and W1c/W1e/W3 in §1.2, §1.3, §10.9, §11 — enumerate SECTION_ENTER via values as a closed enum; reconcile first-head seeding so W1e and W3 don't conflict.
4. Fix playback-lease staleness + stream-apply ordering in §2.3, §2.7 — bound stale-lease takeover when a holder disconnects inside the 150s window; define ordering so stream applies don't spuriously float.
5. Define estimatedServerNow (§0, §2.1) independently of an uncalibrated local clock; bound or document tombstone growth (§1.2, §5.4).
6. Consolidate §8 into one complete traceability matrix (rows 1–88) with consistent test filenames and exact R-/G-/T- identifiers.

## Substantive extras raised
- Two-tab storage-event race: "reloads before its next dispatch" is not a DOM guarantee — the re-read-at-dispatch rule must be the stated mechanism (or a Web Lock), per §1.4/Row 39.
- Tombstones grow monotonically per deleted ID — "~7 KB by construction" is false for the deleted set over 6–24 months.
- Uncalibrated device (never settled) can win contests with a far-future local clock until first settle; intent-anchor K+30s clause: K's clock basis + what marks a position "dead" unspecified.
- Firestore merge semantics: per-CID presence fields need dot-notation field paths, else {merge:true} overwrites the whole p_<cid> map.
- localStorage quota-exhausted writes during normal operation are not covered by §5.7 (missing/corrupt only); journal + jumps + parked datasets + log ring share ~5–10MB.
- presence p_<cid>/s_<cid> accumulation: cid scoping/persistence + pruning unspecified.
- progress2/{uid} shard: migration/dual-read/cutover unspecified (only named).
- §3.4 element fallback claims "pitch still preserved" unconditionally while §5.5 admits preservesPitch may be element-unverified — overclaim.
- iOS §3.6 silent-element keep-alive is an OS heuristic, not a contract (already Annex B untested note — Gemini concurs it cannot be a guaranteed property).
- §5.1 durability vs Row 35 honesty note tension: VIEW_SET 750ms debounce + line-transition HEAD_SET mean a mid-line hard kill loses more than "the sounding line" wording implies — align the claims.
- ACCOUNT_SWAP store.reset() interaction with subscribers, pending debounced view writes, in-flight push rounds underspecified (§5.3).
- Non-store localStorage writers: §10.6 legacy layout projections + §9.1 legacy-key deletions need an owning module named, or §1.1/§1.4 grep rules can't distinguish them (§12).
- External triggers (controllerchange reload, prefers-color-scheme, fonts.ready) don't map to the §1.2 action table — classify them.
- Budget math: heavy days (two 4h follow sessions ≈ 2,880 writes + presence/catalogue/probes) approach the 14,000 Reader envelope with 3+ devices — Exhausted means sync dead for hours; P3's Blaze threshold is the mitigation on record.
- Reseed race: a long-offline stale device settling against an empty doc reseeds stale state before a fresher device settles (§4.4).
