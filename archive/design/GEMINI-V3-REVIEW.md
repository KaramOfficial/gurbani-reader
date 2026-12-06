# Gemini pre-build review of DESIGN-V3.md — 2026-11-29

Chat: https://gemini.google.com/app/65acb457f25cff7f
Verdict: **Build with the Named Changes. Do not build as-is.**

## Six required revisions
1. **Close store boundaries (§1):** freeze/clone objects returned by selectors (live references let UI code mutate state silently, invisible to grep gates); storage-event listener so two tabs on one device never clobber each other from stale in-memory state; ACCOUNT_SWAP restoration through store validators, not raw localStorage replacement; Paath tombstones PERMANENT (reconcile-cycle pruning re-opens the resurrection bug for long-offline devices).
2. **Budget counter & probes (§2):** increment budgetUsed only on actual network attempts (failed/offline retries currently burn the day's budget with zero writes landing); jitter (±5 min) the Exhausted probe; Conserving flush floor 2s → 10s so scrubbing can't burn remaining quota. Also: the counter is per-device — two devices each believing they have 6,000 can blow the 14,000 household envelope; household-level accounting must be addressed.
3. **WSOLA memory & bridge (§3):** memory math understated 3–4× — decode is stereo 48kHz float (~104MB for 6 buffers, iOS jetsam crash territory). Downmix to mono before store/stretch (~24MB), move WSOLA into a Web Worker, and replace mid-playback element-bridge swaps (clock tears + chunk gaps violate the gapless promise) with fast-start head-window rendering (first ~10s immediately, rest in background).
4. **iOS background audio (§5):** WebAudio-only playback breaks at the iOS lock screen without an audio-session keep-alive or native-element fallback — must be specified.
5. **intentTs on the wire (§2, Row 8):** intent anchors are local-only, so a clock-skewed second device can still resurrect a deliberately abandoned position. Sync intentTs in the head record and define remote-vs-newer-local-intent interaction.
6. **Ship gate (§8):** viewport sweep 320–1279px (Row 21 missed portrait); split pitch/gapless tests so a "degraded announced" state can't mask gapless failures on chunked Banis at off-1× speeds; add a multi-tab replay.

## Other catches
- Chain-stream split-brain: passive scroll across a Bani boundary in the Nitnem chain has no specified reconciliation between view.section, recent, and the entered Bani's section record (Row 4's gate doesn't test it).
- Seek mapping across WSOLA rates (media seconds vs buffer seconds) is hand-waved — classic off-by-rate bug source; must be specified exactly.
- Firestore doc growth: permanent tombstones + all sections in one doc grows monotonically — needs a size guard/sharding note.
- Network flapping, silent auth-token refresh failure, and Firestore error classification (permission-denied vs unavailable) unaddressed.
- Row 35 honesty note: localStorage is not fsync-guaranteed on mobile OS hard kills — "loses at most the sounding line" is the design target, not an absolute.
- Alternative media option offered: native <audio> preservesPitch for single-file Angs + WebAudio buffers only for the chunked long Banis.
