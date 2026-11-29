# Audit A457 — Lifecycle (Angle 4) · Data (Angle 5) · Failure (Angle 7)

Target: `~/workspace/gurbani-reader-repo/index.html` — 8,287 lines, 489,105 bytes, build `2026-11-29-v2-rewrite` (token L2, `BUILD` L7878).
Context: `DESIGN-REVIEW.md` (the §4 design this build claims to implement) and `UIUX-AUDIT.md` (audit of the previous build, `2ac3d17`).
Method: audit only, no code edited. Every finding cites code locations in the current build and gives a one-line design correction.
Severity scale: **design-flaw** (structure permits the failure class) · **guarantee-missing** (a promised guarantee has no mechanism) · **property-at-risk** (a property the owner relies on can be lost/degraded in a plausible case) · **sound** (checked, mechanism present and backstopped).

**Counts — Angle 4 (Lifecycle): 12 findings — design-flaw 2 · guarantee-missing 2 · property-at-risk 3 · sound 5**
**Counts — Angle 5 (Data): 13 findings — design-flaw 3 · guarantee-missing 3 · property-at-risk 4 · sound 3**
**Counts — Angle 7 (Failure): 10 findings — design-flaw 2 · guarantee-missing 2 · property-at-risk 4 · sound 2**
**Total: 35 findings.**

---

## Angle 4 — LIFECYCLE

### Transition walk: guarantee vs hope

| Transition | Guaranteed (mechanism) | Merely hoped (single timer/flag, or dies with the tab) |
|---|---|---|
| Boot | Heads persist synchronously in `v2-sections` at activity time (`setHead`, L2330ff); head pushes locked until first settled pull (`headSettled`, L6832) | Boot itself reads the **legacy** stores (`recent-v1`/`last-v1`/`focus-v1`/`ctx-*`, boot chain L6620–6725), not SectionStore — landing correctness rests on mirror fidelity (→ L12) |
| Refresh | `pagehide` commits head from live audio + place (L2586); local state already durable, cloud republication backstopped by sent-canon mismatch on next reconcile | The `pagehide` `flushPush()` Firestore `set()` itself (L7331) — async, no delivery guarantee on unload; harmless only because of the canon backstop |
| Sleep / wake | `regate()` (L7346) re-locks `hydrated`+`headSettled`; the 8 s watchdog reopens **settings/list only**, never heads (L7352–7354) — design I5 holds | That the regate `get()` or the listener ever settles — its failure is swallowed with no retry (→ L1) |
| Tab freeze / kill | Firestore offline persistence requested (L6821); local sections + journal survive in localStorage; sent-canon diff republishes on next boot | Persistence actually being granted — its failure is silently swallowed (→ L4); the last ≤300 ms of follow-along if killed without `pagehide` (→ L3) |
| Offline → online | `online` event → `regate()` (L7328); dirty state is recomputed from canon diff, so nothing queued in memory can be lost | `navigator.onLine` truthfulness (captive portal) and the regate pull settling (→ L1, L11) |
| Account switch | `syncGen`/`flightSeq` abandon prior-identity work (L7832ff); `ReaderCore.reset()` drops in-memory sections (L2452); outgoing dataset parked before incoming installed (`switchDatasetTo`, L6962) | The park actually writing — a quota failure is swallowed, then the live keys are deleted anyway (→ L7) |
| Build update / stale tab | Build-token self-fetch check exists, never forces reload (L7880ff) | That the tab ever regains focus or reloads — there is **no periodic check** (→ L2) |
| First install | No saved place → free reading, `loadBani(BANIS[0])` (boot chain end, ~L6700); first-ever sign-in adopts the never-owned guest dataset (`everAccount`, L7847) | Network availability — with no service worker, a first install (or any cold start) offline is a blank page (→ F2) |
| Sign-out | Dataset parked to guest slot, listener unsubscribed, `sent`/`seen`/`knownCtx` reset (L7854–7856) | Cloud freshness if he never signs back in on this device — no final flush is attempted at sign-out (→ L10) |

### Findings

**L1 — guarantee-missing — Regate/reconcile pull failure is swallowed; head-sync liveness rests on the listener alone.**
`regate()` ends in `db…get().then(handleDoc).catch(function(){})` (L7346–7360); `reconcileNow()` (Sync now) uses the same get-path (L7361ff). If the get fails and the `onSnapshot` listener is the wedged component (the exact sync3 failure mode this design was built against), nothing ever re-pulls or re-subscribes: `headSettled` stays false forever, heads never push, and the only signals are the sync dot / Library note. Safe direction (no clobber), dead liveness.
Correction: regate failure schedules a bounded backoff re-pull and, after N failures, tears down and re-attaches the snapshot listener.

**L2 — guarantee-missing — Stale-build detection never runs in a long-lived session.**
`checkBuild()` is invoked only by a boot `setTimeout(checkBuild, 5000)` and a `focus` listener (L7901–7902), throttled 10 min by the in-memory `buildCheckedAt` (L7878). A tab left open/playing for days — the owner's actual usage — and never refocused never learns a new build exists, and keeps writing the old protocol's fields indefinitely; dual-read in `handleCtxDelivery` (L7635ff) mitigates this for Paath heads only.
Correction: add a slow periodic `checkBuild` interval (e.g. hourly) independent of focus.

**L3 — property-at-risk — Hard kill between follow ticks loses the in-flight line; all watchdog timers are freeze-stopped.**
Follow-along persists via a 300 ms interval (`saveFocus`, L5852) plus `visibilitychange`/`pagehide` saves (L2585–2586). An OS tab discard, crash, or battery kill with no `pagehide` loses everything since the last tick (typically ≤1 line — small, but the guarantee is "interval + hope", not a mechanism). Symmetrically, the 25 s in-flight watchdog (L7286), recovery safety timer (L7231), and lock rechecks are all `setTimeout`-based and simply do not run while the tab is frozen; on thaw, an abandoned flight's late settle is correctly ignored via `flightSeq` — that half is backstopped, the tick gap is not.
Correction: also persist the head on `timeupdate` line-change events (event-driven, not interval-driven), so the durable record is never more than the current line behind.

**L4 — property-at-risk — "Queued writes survive a tab kill" rests on a persistence grant whose failure is invisible.**
`db.enablePersistence({synchronizeTabs:true})` is wrapped in `.catch(function(){})` (L6821). In private mode, multi-tab leader contention, or storage-denied browsers the promise rejects and the design's stated guarantee ("a write queued as a tab is frozen or killed still lands on the next launch", L6761ff) silently does not exist. The real backstop is local sections + sent-canon republication — which works — but nothing logs or surfaces that persistence is off, so the guarantee is believed, not known.
Correction: log persistence rejection via `rlog`/`syncErr` and treat the canon-republish path as the stated guarantee in comments/docs.

**L5 — sound — Sleep/wake gate has no timer backdoor for heads.**
Watchdog unlock in `regate()` sets only `hydrated` (settings/list); `headSettled` is set solely by a settled server pull in `handleDoc` (L7680–7692) or not at all. Design I5 is implemented as designed.

**L6 — sound — Refresh cannot clobber: local-first persistence plus canon republication.**
`setHead` writes `v2-sections` + journal synchronously at activity time (L2330ff); boot reconcile repairs from journal (R2, L7740ff) before any cloud comparison, and pushes only canon-differing records. The unload-time push is a copy, never the first durable write (design I11 holds).

**L7 — design-flaw — Account switch can destroy the outgoing dataset: park failure is swallowed, restore deletes anyway.**
`parkDataset()` writes the entire outgoing dataset as one JSON string under `gurbani-reader:acct:<slot>` inside `try{…}catch(e){}` with an empty catch (L6889–6890). If that write fails (localStorage quota — see D5), `switchDatasetTo()` proceeds to `restoreDataset(slot)`, which first **deletes every live dataset key** (L6893). The outgoing account's local-only state (journal, undo stacks, Bani/free heads, log) is then gone from this device, silently.
Correction: if the park write fails, abort the switch, keep the live dataset, and surface the failure — never restore over an unparked dataset.

**L8 — sound — Cross-account contamination is structurally guarded.**
Auth handler unsubscribes the old listener, bumps `syncGen`, abandons in-flight pushes by flight token, checks `meta().ownerUid === user.uid` at the push door (L7234ff), and `ReaderCore.reset()` prevents the outgoing account's in-memory sections being served under the incoming one. Residual cosmetic only: the outgoing account's presence entry in its cloud doc lingers until the 150 s read-side TTL (`screensOn`), since `presLeave` fires on `pagehide`, not on sign-out.

**L9 — sound — First install and first sign-in behave per the owner's model.**
Fresh installs start in free (Default) reading, not inside a Paath; the first-ever account adopts the never-owned dataset instead of swapping it away (L7847); later accounts get isolated parked datasets. (Network dependence of first install is F2, not a state-design fault.)

**L10 — property-at-risk — Sign-out performs no final flush; cloud staleness is bounded only by "signs back in here someday".**
The sign-in button handler calls `auth.signOut()` directly (L7814). A head change inside the 1.5 s `schedulePush` window (L7208) or an in-flight push is abandoned by design; the change survives in the parked dataset and republishes on the next sign-in **on this device** (sent-map is reset, L7856) — but if the owner next reads on another device, that device sees the pre-sign-out cloud state with no indication anything is pending elsewhere.
Correction: attempt one `flushPush()` and let the auth transition wait for its settle (or a short timeout) before unsubscribing.

**L11 — sound — Offline reading loses nothing for synced (Paath) records, by construction rather than by queue.**
There is no persisted dirty set (design §4.7 described one in `v2-sync`); instead dirtiness is recomputed from the sent-canon diff on every push round, which is strictly stronger — a killed tab cannot lose a queue it never kept. Caveat: this holds only for record types that have a canon at all — Bani/free heads have none (→ D1).

**L12 — design-flaw — Boot does not read SectionStore; it reads the legacy mirrors and adopts them.**
Design §4.8/§4.1: boot resolves the head from `SectionStore.get(section)`. Code: the boot chain (L6620–6725) decides the world from `readRecent()` (`recent-v1`), `readPlace()` (`last-v1`), `readCtx()` and `FOCUS_KEY`, and `ReaderCore.importLegacy()` (L2395ff) then adopts a legacy head whose `ts` is newer than the section record — i.e. the mirrors are not projections, they are a competing source that can win. Any writer (old build, rogue path, a mirror write that succeeded while the `v2-sections` write failed on quota) that touches the legacy keys still steers boot and can still mint the effective head.
Correction: boot/entry reads SectionStore first and uses legacy stores only inside the one-time migration; `importLegacy` becomes a migration-time function, not a permanent compat net.

---

## Angle 5 — DATA

### Storage inventory (verified in code)

**localStorage — live dataset (all under `gurbani-reader:`, all parked per account except `sync-v1`):**

| Key family | Contents | Syncs? |
|---|---|---|
| `v2-sections` (L2129) | `{[sectionId]: headRecord{v:2,mode,item,idx,start,pv,actTs,dev,reason,intentTs}}` or tombstone `{deletedAt,actTs}` | Only `paath:*` (as `sec_paath_*`, dual-written) |
| `v2-journal` (L2129) | Per-section genuine-activity entries, ≤50/section, ≤400 global | Never |
| `v2-recent` (L2130) | Last section acted on **by local actions** | Never |
| `v2-meta` (L2130) | `{migrated:1, at}` migration flag | Never (it is a dataset key — migrates per dataset) |
| `v2-jumps` (+ legacy `jumps-v1` fallback read, L5430–5433) | Undo/redo stacks, cap 3/context | Never |
| `focus-v1`, `ctx-<paathId>`, `detour-v1` | Legacy head mirrors: live focus, per-Paath snapshots `{glf}`, free/Bani slots `{glf, place, banis{}}` | `ctx-*` shape is the legacy wire record (`rec_ctx_*`) |
| `last-v1` | View place record | Never (by design) |
| `paaths-v1` | Paath list + current id + defName | List only (`rec_paaths`); `current` never syncs |
| `mode-v1`, `recent-v1` | World memory (legacy recent — see D10) | Never |
| 8 settings keys (`fontsize/speed/hlmode/appearance/advanced/autoscroll/parahead/falloff-v1`) | Reading settings | Yes (`rec_settings`, L7076) |
| `layout-wide-v1`, `layout-narrow-v1`, `parahead-v1` | Layout modes per size class | Layout keys: **never**; parahead: yes |
| `log-v1` | 1,200-entry app log ring (L3000) | Never — but it **is** parked into account stashes (bloat, D5) |
| `nitnem-open`, `paaths-open` | UI disclosure prefs | Never |
| `acct:<uid\|guest>` (L6886) | Whole live dataset serialised as one JSON string, per owner | n/a (local parking) |
| `sync-v1` (META, L6822) — **excluded from datasets** | `cid`, `sent{}`, `seen{}`, `knownCtx[]`, `ownerUid`, `everAccount`, `worldFor`, `stopSeen{}`, `uid` | Never |

**Firestore — one document, `progress/{uid}`** (L7286, L7865): per Paath `rec_ctx_<id>` (JSON string) + `sec_paath_<id>` (v2 JSON string), each with `_at` server timestamp and `_by` CID; `rec_paaths`, `rec_settings` likewise; side fields `pres_<id>` (presence map JSON) and `stop_<id>`, also with `_at`/`_by`. Everything for a user rides in this single document.

**In-memory / other stores:** Firestore IndexedDB persistence queue (L6821); audio ArrayBuffer cache, max 3 files (L1660ff); search shards and Ang caches — all re-derivable, correctly non-durable.

### Findings

**D1 — design-flaw — Bani and free-reading heads never sync, contradicting the design this build implements.**
DESIGN-REVIEW §4.1/§4.6 makes `bani:<id>` and `free` first-class synced sections. Code: `recIdsLocal()` returns only `paaths`, `settings`, `ctx:<paathId>` (L7160ff); the dual-write emits only `sec_paath_*` (L7262); `handleDoc` only recognises `rec_ctx_*`/`sec_paath_*` fields (L7728). Bani/free heads live in `v2-sections` and the detour slots and are per-device forever — a Sukhmani place set on the phone does not exist on the desktop, silently, while the design (and the owner's 2026-11-29 model) says every section's last-active line resolves across devices.
Correction: add `sec_bani_*`/`sec_free` fields and record ids for Bani/free sections, or amend the design doc to declare Bani/free device-local — the code and the design must not disagree silently.

**D2 — design-flaw — The head still has three homes; the rewrite mirrors into the legacy stores instead of retiring them.**
`ReaderCore.mirror()` (L2260ff) projects every head into `ctx-*`/`focus-v1`/detour slots, and `importLegacy()` adopts a legacy value over the section record whenever its `ts` is newer (L2395ff). Design I3 ("exactly one head record, in exactly one store") is therefore not achieved: §2 of the design review counted direct legacy writers as the structural risk, and the rewrite kept the stores and added a reconciliation rule instead of removing the doors. A stale or rogue legacy write remains a live input to the head on every `localRecord()` call (L7125).
Correction: after one release of dual operation, delete the mirror writes and `importLegacy` adoption; legacy keys become migration input only.

**D3 — design-flaw — Global journal eviction can prune the recovery value the design says is never pruned.**
Per-section pruning correctly preserves the max-`actTs` entry (L2240ff), but the global 400-entry cap reduces whole sections to `[a2[a2.length-1]]` — the **last-inserted** entry, not the max-`actTs` entry (journal global-cap branch, ~L2250). A section whose newest-inserted entry is a low-`actTs` remote adoption loses its genuine-activity best, and `repairFromJournal()` (L2438ff) can no longer heal that section — the exact recovery the journal exists for.
Correction: global eviction keeps each section's max-`actTs` entry (as the per-section path already does), evicting only non-max entries.

**D4 — guarantee-missing — The "newer state version ⇒ read-only" guard (design I12 / R7) is not implemented.**
Head records carry `v:2` (L2157), but `ReaderCore.winner()` (L2445ff) and `handleCtxDelivery()` never inspect `v`. A future build that writes `v:3` records will have them compared, applied, and overwritten by this build's `rec_ctx_*`/`sec_paath_*` pushes as if they were v2 — mangling, not the promised read-only degradation.
Correction: in `handleCtxDelivery`/`pushNow`, if any incoming section record has `v` greater than this build understands, suppress head pushes for that section and note it.

**D5 — guarantee-missing — Per-account stashes multiply localStorage with no size guard, and park failure is silent.**
Every account switch serialises the **entire** dataset — including the 1,200-entry `log-v1`, journal, sections, all ctx keys — into one `acct:<slot>` string (L6886–6890). Guest + N accounts = N+1 full copies inside the browser's ~5–10 MB origin quota, shared with the live dataset. There is no size check, no log exclusion, and the write's failure is swallowed (→ L7 for the destructive consequence).
Correction: exclude `log-v1` from datasets, check park-write success explicitly, and surface quota failure before any restore/clear step.

**D6 — property-at-risk — One hot Firestore document for everything: throughput and blast radius.**
All records, presence, and stop commands for a user share `progress/{uid}`. Firestore's per-document sustained write guideline (~1 write/s) sits uncomfortably close to this design's own cadence: head pushes coalesced to ≥1.5 s (L7208) **plus** presence `set()` calls every 45 s and on play/pause/visibility events (L7586ff, L7631) from **every** signed-in device onto the same document, plus stop writes. Multi-device playback can hit contention/abort errors that present only as `sync.push.fail`/retry churn. The 1 MiB document cap is not near (each Paath record ≈0.5 KB), but a single corrupt field or a rules/size failure on this one doc takes down every record type at once.
Correction: split presence/stop into a sibling doc (or subcollection) so the hot, disposable traffic never contends with head records.

**D7 — property-at-risk — Quota math: bounded at human pace, not bounded by design.**
Firestore Spark free tier: 20,000 writes/day **per project** — and this project (`nitnem-tracker`, CFG L6810) is shared with the Nitnem Tracker app, so the quota is shared too. One `set()` = 1 write regardless of how many fields it carries (the `rec_ctx_`+`sec_` dual-write is free). What a full Sehaj Paath costs:
- Line cadence at 1× ≈ 4.6 s/line (Ang 196: idx 50 ≈ 232 s) ⇒ ~780 line changes per reading hour; the canon guard (L7087ff) makes each changed line exactly one write and unchanged lines zero — ≈**780 head writes/reading-hour**, ≈93,000 over a full ~119-hour Paath, i.e. ~1,600/day at 2 h/day. **Safe at human pace.**
- The rate bound is incidental, not designed: `schedulePush` enforces a 1.5 s minimum gap (≤2,400 writes/h), but `flushPush()` (visibility/pagehide/pause, L7210, L7327–7335) calls `pushNow()` directly and bypasses the gap; at ≥3× speeds the line rate itself reaches the 1.5 s cap ⇒ up to ~2,400 head writes/h ⇒ **~9,600 in one 4-hour high-speed session**, before presence.
- Presence is **not** canon-guarded: `presWrite` issues a `set()` on a 45 s visible-tab interval plus events, deduped only within 10 s for an unchanged state (L7586ff) ⇒ ~80 writes/h ⇒ **~1,920/day for one tab merely left open and visible**, per device, playing or not.
- Verdict: the write rate is bounded by the canon guard + coalescing + single-flight (all sound), but there is no rate limiter, no daily budget, and no backoff growth — two devices left open while one plays at high speed can consume the project's shared daily quota, after which **all** writes (including the Tracker's) fail until midnight Pacific.
Correction: add a hard minimum push interval inside `pushNow` itself (so flush paths inherit it), make presence writes change-only with a ≥120 s heartbeat, and stop presence writes entirely when the tab has been idle/not-playing for >5 min.

**D8 — sound — Canon form prevents the sync3 churn/ping-pong class.**
Volatile fields (`glf.t`, `live`, `__byName`) are stripped on both sides before comparison (L7087–7130); one write in flight with coalescing (L7189ff); a quiet app writes nothing. This is the mechanism that makes D7's human-pace numbers hold.

**D9 — guarantee-missing — Deletion is asymmetric: no local tombstone, and cloud cleanup depends on a resettable list.**
`ReaderCore.tombstone()` is called only from the **remote** list-apply path (L7471). A Paath deleted **locally** gets no tombstone, so a stale list re-applied from another device can resurrect it (the anti-resurrection filter in `applyListRecord`, L7456ff, only honours existing tombstones, and only within 30 days and only for Paaths not in the local list). Cloud-side, `rec_ctx_*`/`sec_*` fields are deleted only for ids in `meta().knownCtx` (L7271) — and every auth transition resets `knownCtx` to `[]` (L7847–7856), so a Paath deleted in a previous session whose id never re-enters `knownCtx` leaves orphaned cloud fields forever (ignored by readers, never cleaned). The deleted Paath's `v2-sections` record also stays live locally (`get()` still returns it).
Correction: tombstone at the local delete site as well, and rebuild `knownCtx` from the first settled snapshot's field names instead of resetting it to empty on auth transitions.

**D10 — sound (with residue) — Migration is one-time, per-dataset, and non-destructive — but legacy keys are never retired.**
`migrate()` (L2160–2208) seeds sections/journal from `ctx-*`/`focus-v1`/detour slots, maps `recent-v1`→`v2-recent`, is guarded by the `v2-meta.migrated` flag, and leaves legacy keys in place (rollback-safe). Residue: (a) `jumps-v1` is read as a fallback forever (L5433) rather than migrated-and-deleted; (b) two "recent" stores now coexist — boot reads `recent-v1` (`readRecent`, L1924) while `setHead` writes `v2-recent` (L2356) — they can disagree, and boot follows the legacy one (feeds L12); (c) seeded journal entries are all marked `origin:"remote"` even for this device's own legacy heads, slightly mislabelling the recovery history.
Correction: one release after migration, delete legacy keys and the fallback reads; make boot and Core read the same recent store.

**D11 — property-at-risk — Single-file architecture: 489 KB monolith is the unit of failure, deploy, and cache.**
All UI, audio engine, state core, and sync engine ship as one 489,105-byte `index.html` (plus ~503 KB of local Firebase compat scripts and 22 KB matcher). Consequences by design: (a) one syntax error anywhere bricks the entire app including sync; (b) every deploy replaces the whole file, so the build-token check (L7880) is the only defence against a mixed old-HTML/new-JS cache state — the JS is `?v=`-versioned (L1314–1318), the HTML's own caching is whatever GitHub Pages sends; (c) every cold start downloads and parses the full file before first paint of Gurbani; (d) the state core cannot be unit-tested except through the whole page (the `window.__readerSync` harness exposure, L7047, is the workaround).
Correction: extract the state/sync core into a versioned external script (same `?v=` discipline as the Firebase scripts) so it can be tested and cached independently of the document.

**D12 — sound — Sync meta hygiene.**
CID is generated once, persisted in the never-synced, never-parked `sync-v1` meta, and survives sign-outs/accounts (L6858ff); `sent`/`seen` are per-record and the win rule for heads no longer consults `seen` (activity-time comparison in `applyCtxWinner`, L7414ff) — the design's R3 clock split is implemented for heads. (List/settings still use stamp-skip in `handleDoc` — acceptable, they cannot destroy a journey.)

**D13 — property-at-risk — No deletion path for cloud or parked data.**
Nothing in the app can delete the `progress/{uid}` document, and sign-out **parks** rather than erases: every account that has ever signed in on a shared browser leaves its full reading history (sections, journal, log) in `acct:<uid>` localStorage indefinitely, readable by anyone with the browser profile. There is also no "erase this device" affordance.
Correction: add an explicit erase-local-datasets action (and document that cloud deletion is via the Firebase console until an in-app delete exists).

---

## Angle 7 — FAILURE (external dependencies)

| # | Dependency | Failure mode | User experience | Surfaced or silent? |
|---|---|---|---|---|
| F1 | GitHub Pages — `karamofficial.github.io` (the app itself, audio mirrors, Checker data, voice-search data) | Account/repo/Pages outage or suspension | Everything below fails **together** | Loud (nothing loads) but undiagnosable in-app |
| F2 | Service worker — **absent** | Any cold start offline | Blank page; installed PWA is a shortcut to a network fetch | Silent (browser error page) |
| F3 | Firestore listener | Wedged/dead subscription | Heads stop arriving and (via L1) stop leaving | Dot + Library note only |
| F4 | Firestore writes / quota | Quota exhausted, rules denial, contention (D6) | "Couldn't sync (code)" + retries forever at fixed cadence | Surfaced (note/dot); retry policy silent churn |
| F5 | Firebase compat SDK (local files) | Partial load / stale file / future incompatibility | Sync closure returns early; sign-in button inert | One sentence in the Library note |
| F6 | Checker data host (`gurbani-checker`, `BASE` L1322) | Repo/Pages failure | All Bani text/timing/audio + Ang timing chunks dead; Ang audio survives via gursevak | Ang loads show error+retry; Bani audio has **no fallback** |
| F7 | Timing overlays (V4→V3→V2) + Ang chunk JSON | Corrupt/slow overlay | Base CTC timings silently used after a 6 s timeout (L4646) | Silent quality degradation |
| F8 | Google Fonts (L18–20) | CDN blocked/slow | System-font fallback, reflow handled by the position lock | Silent, graceful |
| F9 | Voice-search data + matcher scripts | Data host down (same Pages account) or script load failure | Voice search init fails; matcher use sites are unguarded (L8146, L8212) | Partially surfaced (search status), fragile |
| F10 | Firebase Auth (Google sign-in) | Popup blocked / redirect return error | Redirect fallback exists (L7815ff); redirect-result errors land in the Library note only | Partially surfaced |

### Findings

**F1 — design-flaw — One GitHub account is the single point of failure for four nominally independent dependencies.**
The HTML itself, the audio mirrors `gurbani-audio-1/-2/-3` (`angAudioUrl`, L4923), the Checker host carrying all Bani audio, Bani/Ang timing JSON and chunk manifests (`BASE`, L1322), and the voice-search data (`VS_BASE`, L8129) all resolve to `karamofficial.github.io`. A Pages outage, repo rename, or account problem takes the app, its audio, its timings, and its search down simultaneously; the only dependency on a different operator is the gursevak Ang-audio fallback. There is no design-level separation to correct *to* — the correction is diversification.
Correction: mirror at least the timing/Bani data to a second host (e.g. the Firebase project's own storage or a second Pages account) and make `BASE` fail over between them.

**F2 — guarantee-missing — No service worker: the "app" cannot start offline at all.**
A web app manifest exists and is linked (L13), but there is no `serviceWorker` registration anywhere in the file. Every cold start — including from an installed home-screen icon — requires a live fetch of the 489 KB HTML before a single pankti renders, despite all reading state being local. For an app whose core promise is "your place is kept on this device", the reading surface itself is the one thing not kept on the device.
Correction: register a minimal service worker that cache-first serves the app shell (HTML + versioned scripts) with the existing build-token check driving updates.

**F3 — property-at-risk — A dead Firestore listener is never re-attached.**
The `onSnapshot` error callback only calls `failNote("listen", e)` (L7865). Firestore normally retries internally, but the wedged-transport class this codebase already knows about (sync3) is precisely the case where it doesn't recover; combined with L1 (regate pull failure swallowed), there is no path that re-creates the subscription short of an auth change or a reload. The user-facing signal is the sync dot and a note inside the Library sheet — invisible while reading (the S2 pattern persists for this path, mitigated only by the dot).
Correction: on listener error, schedule re-subscription with backoff (unsubscribe + re-attach), and count it as a `sync.recover` event.

**F4 — property-at-risk — Push failure handling surfaces well but retries without backoff growth.**
Push errors set `syncTrouble`, paint the dot, name the Firebase code (L7286ff), and retry on a fixed 20 s timer (L7211) while the 2.5 s interval (L7332) also keeps attempting whenever state is dirty. Against a hard failure that will not clear for hours (quota exhaustion until midnight, rules change), this is indefinite futile write attempts — each one also a billed attempt class on some plans and battery/radio churn on a phone left open. `recoverConnection()` (disable/enable network, L7212) is correctly cooldown-limited (30 s) with a 15 s self-unwedge timer — that part is sound.
Correction: exponential backoff on consecutive push failures (20 s → 5 min cap), reset on first success.

**F5 — guarantee-missing — Firebase SDK load failure disables sign-in with the explanation in the least-seen place.**
The three compat scripts are local and correctly `?v=`-versioned (L1314–1316 — UIUX B15 is fixed). But if any one fails (partial deploy, cache corruption), `window.firebase` is absent or `initializeApp` throws, the whole sync closure returns early (L6809–6813), and the sign-in button becomes inert with the only explanation a sentence in the Library's Account note. A reader who taps "Sign in with Google" and gets nothing has no signal at the point of action. Also: the SDK is pinned at 10.12.5 in-repo with no update mechanism — it will age in place indefinitely.
Correction: the early-return path should also disable the button with an inline label ("Sign-in unavailable — reading still saves on this device") at the button itself.

**F6 — design-flaw — The gursevak fallback covers Ang audio only; Bani audio has no second source.**
`fallbackFor()` (L1488–1492) rewrites only URLs matching `gurbani-audio-[123]/angN.mp3`, and is invoked only on fetch/decode failure in `loadWhole`/`decodeGate`. Bani audio URLs point at the Checker host (`baniAudioUrl`, L1786); for them `fallbackFor` returns the URL unchanged, the chunk-manifest failure path falls back to `loadWhole` on the **same** host, and a mid-playback element error after `toEl()` has no further fallback at all. So: Checker host down ⇒ every Bani is silent and untimed, while Angs keep playing from gursevak — an asymmetric failure the reader cannot distinguish from "the Bani is broken".
Correction: give Bani audio a true second source (mirror the Bani MP3s alongside the Ang mirrors) and route element `error` events through the same fallback decision as fetch failures.

**F7 — property-at-risk — Timing-data degradation is silent: base timings are not the checked timings.**
Ang chunk JSON failures reach `setError` with retry (surfaced — sound). But the V4→V3→V2 overlay chain time-boxes at 6 s and falls through to base CTC timings with no signal (L4646–4647), and a failed chunk **manifest** silently re-routes to whole-file playback (L1605). The reader hears audio whose line timings may be the un-reviewed base set — for an app whose follow-along correctness is the product, silent timing-quality loss is a correctness failure, not a performance one.
Correction: when an overlay/manifest falls back, log it (`rlog` warn) and show a one-time-per-item toast ("timings couldn't be verified for this Ang").

**F8 — sound — Google Fonts fails gracefully.**
The stylesheet is a progressive enhancement (`display=swap`, L20); if `fonts.googleapis.com`/`gstatic` are blocked, text renders in system fonts and the position-lock machinery (`settleLayout`/`lockRecheck`) already handles the reflow when/if the webfont lands. Residual risk is glyph coverage for Gurmukhi on exotic systems — accepted, no correction required beyond noting it.

**F9 — property-at-risk — Voice search depends on the same Pages account and unguarded globals.**
`VS_BASE` data (manifest/vocab/trigrams, L8129–8146) is fetched from `gurbani-voice-search` on the same GitHub Pages account as F1, and `window.PanktiMatcher` is constructed and called without a `typeof` guard (L8146, L8212). If `search-matcher.js` (L1318) fails to load while the page otherwise works, voice search fails at use time rather than declaring itself unavailable at init.
Correction: guard the matcher at init, disable the voice button with a status message when absent, and treat the data host as part of the F1 diversification.

**F10 — sound (surfacing caveat) — Auth failure paths exist and mostly land.**
Popup sign-in falls back to redirect on `popup-blocked`/`popup-closed-by-user`/`cancelled-popup-request` (L7815ff), and `getRedirectResult()` errors are caught. Caveat only: those errors, like F5's, surface solely in the Library note — a failed redirect return looks like "nothing happened" at the reading surface. Correction is the same point-of-action surfacing as F5; the flow logic itself is sound.

---

## Cross-angle summary

The v2 rewrite genuinely fixes the incident class it targeted (L5, L6, L8, D8, D12 are sound by construction, not by patch). The remaining risk has moved outward: **(1)** the design's own promises that the code quietly doesn't keep — Bani/free sync (D1), single-home heads (D2/L12), version guard (D4), journal recovery bound (D3); **(2)** guarantees that rest on one swallowed `catch` — dataset parking (L7/D5), persistence (L4), regate liveness (L1/F3); and **(3)** concentration — one Firestore document (D6), one project's shared quota (D7), one GitHub account for four dependencies (F1), and no service worker between the reader and a blank page (F2).
