# Gemini adversarial review ROUND 2 of DESIGN-FINAL (as amended by round-1 synthesis) — 2026-11-29

Chat: https://gemini.google.com/app/b90751ba711e54cf (account karam421996@gmail.com)
Verdict: **BUILD WITH NAMED CHANGES**

## Round-1 verification
All six round-1 named changes verified RESOLVED in the amended text (exit-flush unification; heartbeat+speed consistency; closed via enum + single seeding path; lease robustness; estimatedServerNow + tombstone permanence; consolidated §8 matrix rows 1–100).

## Round-2 named changes (new material)
1. **Row 99 private-mode counter is unimplementable as written** — private/incognito wipes storage between boots, so no client-side counter can distinguish "repeatedly privately booting" from a first normal boot. Fix: detect ephemeral storage on the CURRENT boot heuristically, or reclassify as an accepted limitation.
2. **Export is a dead end (§4.5/row 93)** — "Download my reading record" has no designed restore path (no action in §1.2, no writer in §11). Add a "Restore from backup file" action (validated, applied via HEAD_SET/LIST_SET + tombstones) listed in §11 — or narrow the row. Also: §4.4 reseed wording must state tombstones are re-applied (resurrection risk).
3. **Undelete archive has no storage home (§1.2/row 96)** — define `catalogue.undoArchive` (single-entry nullable {entry, head, deletedAt}) inside v3-catalogue in §1.1, inside §5.4's byte budget; eviction = cleared only by a CONFLICTING catalogue apply or session end, not any unrelated LIST_SET.
4. **pos schema + projection + landing guards (§2.3/§5.2)** — remove duplicated item/idx from pos (keep {lineStart, rate}); pos omitted when the device is uncalibrated; pushed heads older than pos.lineStart are ignored during active projection (monotonic guard); fresh-device post-settle landing fires only if the user hasn't already navigated; empty-household fallback specified.
5. **Row 98 vs the gate's iron law (§8/§12)** — a self-described blank cell inside §8 contradicts "no build may start while any cell is blank": either run the stack rules audit pre-build or reclassify row 98 as a pre-ship infrastructure gate in §12.

## Extra (budget, §2.5)
- With household derating deleted, 3 devices × 5,000 cap = 15,000 > the 14,000 envelope — server exhaustion becomes the de-facto household ceiling with no throttle before it. Needs a stated answer.
- Probe semantics: a successful probe returns a device to Normal (10s cadence) — should stay Conserving until Pacific rollover when the exhaustion was server-triggered.
