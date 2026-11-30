# DESIGN V3.1 — Gurbani Reader (revised design, design-only)

Status: design only. No code is changed by this document. It is the implementer-complete successor to `DESIGN-REVIEW.md` (v2 design), revised per `DESIGN-AUDIT-FULL.md` (+ `audit-parts/`) and `GEMINI-FULL-REVIEW.md`.
**v3.1 (2026-11-29):** folds in Gemini's pre-build review of v3 (`GEMINI-V3-REVIEW.md` — verdict *“Build with the Named Changes. Do not build as-is.”*). All six named changes and every “other catch” are incorporated; each incorporation is marked **(v3.1)** at the point it lands, and §8's matrix is updated for every one. Where v3.1 and v3 disagree, v3.1 governs.
Grounding: shipped build `60911ac` (`2026-11-29-v2-rewrite`, `index.html` 8,383 lines) plus the **uncommitted** working-tree stretch experiment (BUILD token `2026-11-29-v3-stretch`, +160/−64 lines) — §3.4 disposes of it.
Owner's governing rules, restated because they outrank everything below: *problems are fixed in design, not later; every design is audited from all angles, big picture; before any component is replaced, inventory every property the current behaviour provides — a property may only move from "by fallback / by note" toward "by design", never the reverse* (audit §8 is the baseline inventory; §8 of this document is its successor).

---

## 0. What v3 keeps from v2, verbatim in effect

Gemini's verdict was *keep the conflict/recovery rules; re-design the boundaries around them*. The v3.1 pre-build review confirmed that stance and named six boundary changes (§1.2/§1.4 selectors + multi-tab + swap validation + permanent tombstones; §2.5 attempt-only budget counting + household accounting; §3.4 mono + worker WSOLA + head-window fast start; §3.6 iOS background audio; §2.1 intent-on-the-wire; §8 gate patches) — all incorporated below. The following are **not** reopened:

- Per-section last-active head records; win/lose is a pure `(actTs, dev)` comparison of **activity time**; server stamps are a transport cursor only and never decide a win (DESIGN-REVIEW §4.6, invariant I4).
- `setHead` semantics: closed reason enum (`follow, tap, assign, nav, seed, jump, undo, redo, remote`); confirm-is-not-activity (a same-line write never re-stamps `actTs`); displaced heads archived inside the writer; undo/redo stacks per section, persisted, never synced, cap 3.
- Gemini amendments: seed only on explicit user opens; server-anchored clock clamp (actTs ≤ estimatedServerNow + 30 s, skew logged > 5 s); per-section intent anchors so recovery can never resurrect a deliberately abandoned position; `v2-recent` written by local actions only; tombstones; a manual **Sync now**.
- Pull gate with **no timer backdoor for heads** (I5); journal-based recovery (`reconcile()` R1–R5); Kindle rule (applies never move the view); heal/remote moves are never silent (float + Recenter).
- The Nov 29 logging pass as the base layer (§7 rebuilds its *sources*, not its format).

What v3 re-designs, per Gemini: **(1)** one authoritative store with side doors banned by construction, **(2)** a sync envelope with an explicit write budget, **(3)** a unified media state machine with an owned pitch contract, **(4)** an offline shell + offline-state model, **(5)** observability emitted from state transitions — plus the angles Gemini added: 3am calm ergonomics, low-power behaviour, 6-month entropy, platform assumptions, shared-device isolation, scale budgets. Every audit finding ID (A1-*, A2-*, A3-*, L*, D*, F*, A6-*) is disposed of in §8's matrix or in the section named beside it.

---

## 1. The one authoritative state store — `ReaderStore`

### 1.1 Shape

One module, `ReaderStore`, owns **all** durable app state. It is the v2 `ReaderCore` grown to absorb every slice that today lives in a side store, and it is the only module that may call `localStorage.setItem/removeItem` for app keys (the sync engine's meta and the log ring are the only exceptions, §1.4).

```js
ReaderStore.state = {
  sections:  { [sectionId]: headRecord | tombstone },   // "paath:<id>" | "bani:<id>" | "free"
  journal:   { [sectionId]: [journalEntry…] },          // genuine-activity history, on-device only
  jumps:     { [sectionId]: { u: [headRecord…], r: [headRecord…] } },  // cap 3, never synced
  recent:    { section, actTs } | null,                 // last section acted in BY THIS DEVICE'S USER
  view:      { [worldKey]: viewRecord },                // what is on screen; §1.3
  catalogue: { list: [{id, name}…], current: paathId, defName },       // Paath list (syncs as a record)
  prefs:     { fontsize, speed, advanced, hlmode, appearance, falloff, autoscroll, parahead },
  meta:      { schemaV: 3, migratedFrom: 2|1|null, legacyRetired: bool, datasetOwner: uid|"guest" }
}
headRecord = { v:3, mode, item, idx, start, pv, actTs, dev, reason, intentTs }   // as v2, v bumped; intentTs is part of the record ON THE WIRE (§2.1, v3.1)
tombstone  = { v:3, deletedAt, actTs, dev }                                       // no expiry (§5.4)
viewRecord = { section, item, idx, y, t, ts }                                     // per worldKey "paath"|"free"
```

Persistence: one localStorage key per slice (`v3-sections`, `v3-journal`, `v3-jumps`, `v3-recent`, `v3-view`, `v3-catalogue`, `v3-prefs`, `v3-meta`) — per-slice keys, not one root key, so a follow-along tick serialises one small slice, never the whole state. The keys are an implementation detail of the store; **no other module names them** (enforced §1.4). Section ids, the head-record shape, and the journal-entry shape are exactly v2's (§4.1/§4.3 of DESIGN-REVIEW), so the cloud payload does not change shape in v3 — only its field coverage does (§2.1).

`prefs` absorbs the eight settings keys (A457 storage inventory) into the store: today the UI reads/writes `fontsize-v1` etc. directly — eight side doors. In v3 the setters dispatch `PREF_SET` (§1.2) and read via selectors. The two layout keys (`layout-wide-v1`, `layout-narrow-v1`) are **device-local by design** (decision recorded here, closing A3-7): screens genuinely differ per device, so layout joins `view` as a device-local store slice (`view.layoutWide`, `view.layoutNarrow`) and is never synced; `parahead`, a content-style setting, stays in `prefs` and syncs.

### 1.2 The closed set of actions

State changes **only** by dispatching one of these actions to the store. The set is closed: adding an action is a design change, not a code convenience. Every action is synchronous, atomic across the slices it touches, persists its slices before returning, and emits its §7 events from inside the store transition.

| Action | Slices touched | Who may dispatch | Notes |
|---|---|---|---|
| `HEAD_SET {section, line, reason, opts}` | sections, journal*, jumps*, recent* | follow tick, transport controls, assign popup, navigation, search/deep-link arrival, SyncEngine apply, reconcile | v2 `setHead`, unchanged semantics. *journal/jumps/recent per the reason rules (genuine → journal + intent anchor; displacing → archive; local-only → recent). `opts.userOpen` may be set **only** by `SECTION_ENTER` dispatched from an explicit open gesture (Library row, Paath switcher, Bani open) — closing A1-3: the render landing dispatches `HEAD_CONFIRM` (below), which cannot mint a head. |
| `HEAD_CONFIRM {section, line}` | — (no write) | render landing, boot restore | The landing's only verb. If the line equals the head, nothing happens (v2 confirm-is-not-activity). If the section has **no** head, nothing happens either — a first head is minted only by `SECTION_ENTER` + `HEAD_SET(seed)`. The incident's door is not guarded here; it does not exist. |
| `SECTION_ENTER {section, via}` | recent, view | explicit open gestures, boot world selection, account re-entry | Initialises the view **from** the head (I2 direction, one-way). If the section has no head and `via` is a genuine open, follows with `HEAD_SET(seed)` at line 0 or the targeted-arrival line. |
| `SECTION_DELETE {paathId}` | sections (tombstone + record retired), catalogue | local Paath delete only | Tombstone is written **at the local delete site** (closing A1-7/D9): the section record is replaced by its tombstone in the same action, and the catalogue record carries the tombstone to the cloud (§2.1). Remote list applies can no longer be the only tombstone source. |
| `LIST_SET {list, source}` | catalogue | local list edits; SyncEngine list apply | Remote applies go through the v2 winner rule for the list record; tombstoned ids are filtered with **no expiry — tombstones are PERMANENT (v3.1)**. The v3 draft's reconcile-cycle pruning condition is deleted: any pruning rule, however conservative, re-opens the resurrection bug for a device that stays offline longer than the pruning horizon. A tombstone is removed only when the *same id* is deliberately re-created by a local user action on some device and that newer list record wins — ids are never reused by the app, so in practice a tombstone lives forever. Its cost is bounded and compact (§5.4 growth guard). |
| `PREF_SET {key, value, source}` | prefs | local setters; SyncEngine settings apply | One action for both directions — closing A3-5/A3-6 by construction: the store transition for a pref change emits a `prefs.changed` signal, and the *presentation layer's subscription* (not each branch) performs the follow-through (clearFollow for hlmode, settleLayout for geometry keys). A branch cannot under-finish because there are no branches. |
| `VIEW_SET {worldKey, viewRecord}` | view | scroll/place saves, pagehide, section entry | View writes are provably view-only: `VIEW_SET` has no access to `sections`. The pagehide arming-write of the incident becomes a `VIEW_SET`, harmless by type. |
| `UNDO` / `REDO {section}` | sections, jumps | jump-history buttons | Implemented as `HEAD_SET` with reason undo/redo (v2 semantics, intent-stamped per Gemini §3). Archive dedupe is **by identity** — the displaced record is compared to the jump target (same mode/item/idx ⇒ already recorded), never by elapsed time (closing A1-6's 3-second window). |
| `JOURNAL_REPAIR {section}` | sections | reconcile R2 only | Restores the journal best via the `remote`-reason path with its original actTs; provenance is carried into the log event (`journal-repair`, closing A6-5). |
| `ACCOUNT_SWAP {toOwner}` | all slices (transaction, §5.3) | auth handler only | Not a state edit: the park/restore transaction of §5.3. A failed park **aborts** the swap; this action cannot partially apply. |
| `MIGRATE {}` | all slices | first v3 boot only | §9. Runs once, guarded by `meta.schemaV`. |

Selectors and subscriptions: everything outside the store **reads** via `ReaderStore.get(section)`, `ReaderStore.prefs()`, etc., and **subscribes** to slice changes (`sections`, `prefs`, `catalogue`) for painting (Library previews, Recenter verdict, media metadata). Presentation code holds no writable reference to state. **(v3.1)** Selectors return **deep-frozen deep clones** — never a live reference into the store. A live reference would let any UI closure mutate state silently, invisible to the §1.4 grep gates (the gate can see writes to storage, not writes through a shared object). Mutation of a returned object throws in strict mode / no-ops observably; the only way in is `dispatch`. The store's own internals use a private raw accessor that never crosses the module boundary. The in-memory `glf`/`detourGlf` globals are deleted: the "live focus" is a selector over the active section's record, and the free/Bani slots in `detour-v1` cease to exist (§1.3).

### 1.3 How detour/view fits without becoming a second truth

v2's detour store was a second head home wearing a view's clothes (A1-2/D2). In v3 the concepts are separated by type:

- **Head** = `sections[sectionId]`. Free reading's head is `sections["free"]`; a Bani's head is `sections["bani:<id>"]` — including while the Nitnem chain stream is on screen (the chain is a view over several Bani sections; the section on screen owns the activity, exactly as the v2 active-section rule routed Bani places).
- **View** = `view[worldKey]`: the screen's scroll/place record for view restoration only. It is written by `VIEW_SET`, read at boot/entry, and **no action copies any field of a view record into a head record** — the type-level separation v2 §4.2 specified and the shipped code blurred via mirrors.
- **Chain-stream boundary reconciliation (v3.1).** In the Nitnem chain, passive scroll can carry the screen across a Bani boundary without any gesture the v2 model recognised. The rule is now explicit: the *view* and the *audio* name their sections separately and are never conflated — `view.section` is the Bani whose pankti is on screen; the follow-along's activity belongs to the **audio's** section (the spoken line's own section). Passive scroll crossing a boundary dispatches `VIEW_SET` only: the entered Bani's view record becomes the screen's view, its head is *read* (Recenter verdict, assign targeting), `recent` does **not** change (scroll is not a local action), and no head anywhere is written. When the *playback* crosses the boundary (chain rollover), the rollover transition dispatches `SECTION_ENTER` for the entered Bani — entry is a playback event, not a scroll event. Row 4's gate gains a replay for exactly this (R-chain-scroll, §8).
- **Detour** as a stored object is **deleted**. "The reader is browsing away from the Paath" is a derived predicate — `view.section !== catalogue.current's section` — computed from store state, never stored. Search and deep-link arrivals (A3-4) dispatch `SECTION_ENTER(free)` then `HEAD_SET(free, line, "jump")` once the line's `start` resolves: archived, journaled, intent-stamped, logged — indistinguishable in kind from a tap, because it goes through the same door.

### 1.4 Eliminating mirrors and `importLegacy` — by construction, then by deletion

The shipped build's `ReaderCore.mirror()` (L2260ff) projects every head into `ctx-*`/`focus-v1`/detour slots, `importLegacy()` (L2491) adopts a newer legacy value *over* the section record, push derivation calls it every round (L7235), and the boot chain reads the legacy stores and writes `FOCUS_KEY` directly (L6744). v3 removes this in three moves, all inside the §9 migration:

1. **Consumers move first.** Every reader of a legacy key (boot chain, `deriveCtx`, `snapshotCurrentPaath`, Bani slots, `placeFromFocus` installs) is re-pointed at store selectors. When this step is complete, nothing reads the legacy keys.
2. **Writers are deleted.** `mirror()`, `project()`, `installLive`'s legacy installs, and every direct `lsSet(FOCUS_KEY/LAST_KEY/ctx-*)` site are removed. `importLegacy` is renamed `migrateLegacy` and is callable **only** from `MIGRATE`.
>
> **v3.1 build amendment (2026-11-29, from the ship gate):** the carried-forward suites (T-clobber logging, T13) encode one behaviour of the deleted `importLegacy` as a contract — a ctx/focus head written outside the store (an older build sharing the dataset, a restored backup) that is **strictly newer by activity time** than the store record gets published. The build therefore keeps exactly one bounded adoption: at push derivation only, such a head is adopted **through `setHead`** (decided, journaled, logged as `store.adopt`), and anything older or view-shaped remains a dead letter. No other path adopts; boot, apply and reconcile read the store alone. This preserves §1.4's safety property (a projection can never demote the store) while honouring the suite contract.
3. **The keys die.** §9 phase B deletes `ctx-*`, `focus-v1`, `detour-v1`, `last-v1`, `recent-v1`, `jumps-v1` (superseded by `v3-jumps`) from the live dataset and from every parked dataset on its next entry. After phase B, a legacy write — from an old build in a second tab — lands in a key **nothing reads**: it can no longer mint, steer, or resurrect a head. That is the difference from v2: not a reconciliation rule over two truths, but one truth and a dead letterbox.

**(v3.1) Two more boundary closures:**

- **Multi-tab invalidation.** Two tabs of one browser share one localStorage but hold separate in-memory stores; without a rule, the stale tab's next dispatch clobbers the fresh tab's state from memory. A `storage` event listener on the `v3-*` keys closes it: when another tab writes a slice, this tab's store **reloads that slice, invalidates derived caches, and repaints subscribers** before its next dispatch (a dispatch that races the event re-reads the slice it is about to touch). The store remains the only writer *per tab*; the event is what makes the per-tab stores one logical store. The log ring's append-merge (§7) already assumes this world; the state slices now live in it too.
- **ACCOUNT_SWAP restores through validators.** The §5.3 park/restore transaction never installs raw bytes: every slice of the incoming dataset passes its **shape validator** (parse + top-level type + per-record field sanity) before it may enter the store. An invalid slice is refused — that slice starts fresh, `store.validate.fail {slice}` is logged, and the swap continues with the valid slices; a dataset whose *sections* slice fails validation aborts the swap entirely (a swap that cannot prove whose heads it carries must not proceed). Raw localStorage replacement as a restore mechanism is banned.

Enforcement is mechanical, per the v2 §6 structural check, extended: a grep-level test asserts (a) no `localStorage` write outside `ReaderStore`, the sync meta writer, and the log writer; (b) no reference to any legacy key name outside `MIGRATE`; (c) no assignment to a head record outside the store module. The test is part of the ship gate (§8).

---

## 2. The sync envelope

The envelope is decided **before** fields: what syncs, what never does, how writes batch, what the day costs, and what happens when the money runs out. Transport stays Firestore, same project (`nitnem-tracker`), same auth. Gemini's prediction stands as the design constraint: *quota by pace is the next field failure* (audit D7, row 30).

### 2.1 What syncs, what is local-only

| State | Syncs? | Wire form |
|---|---|---|
| Head record, **every** section — `paath:<id>`, `bani:<id>`, `free` | **Yes** (closing A1-1/D1) | `progress/{uid}` fields `sec_paath_<id>` / `sec_bani_<id>` / `sec_free`, each + `_at` (server stamp, transport cursor only) + `_by` (writer CID). JSON of the head record, `v:3`. |
| Paath catalogue (list + tombstones) | Yes | `rec_paaths` (unchanged shape + `deleted: {id: tombstone}` map) |
| Prefs (the 8 synced settings) | Yes | `rec_settings` (unchanged) |
| Presence + stop commands | Yes — **moved out of the progress doc** (§2.3) | `presence/{uid}` doc, per-CID fields |
| Journal, jumps (undo/redo), recent, view, layout, log | **Never** | — (owner rules: undo is on-device; recent is this device's business, Gemini §4; view/layout are per-device by type) |
| Legacy `rec_ctx_<id>` | Read-only fallback for one release; **never written by v3** (§9) | — |

**(v3.1) intentTs travels on the wire, and the win rule knows about intent.** v2 kept intent anchors local-only — so a second device, however honest, could not know a position had been *deliberately* abandoned, and a clock-skewed republication of that position could still win on the device that abandoned it. In v3 the head record's `intentTs` is part of the synced JSON (it was already a record field, §1.1; it is now explicitly a wire field, compared and propagated):

- Remote `R` displaces local `L` iff `(R.actTs, R.dev) > (L.actTs, L.dev)` **and** `R.actTs ≥ L.intentTs`. A remote record whose activity predates the local user's last deliberate intent never displaces, even when its actTs beats the local head's own stamp (the undo case: the restored head carries an old actTs, its intentTs is fresh).
- **The abandoned-position clause:** if `R` names a position this device's journal has marked *dead* by an intent action at stamp `K` (the §1.2/§4.3 anchor mechanism), and `R.actTs ≤ K + 30 s` (the clock-clamp allowance — a skewed republication of the abandoned read cannot outrun it by more than the clamp permits), `R` is kept off and logged (`sync.keep {why: "intent-anchor"}`). A genuinely *new* read of that same line on the other device re-stamps on its next action and wins then; nothing is lost, it is merely not resurrected by republication.
- When `R` wins and `R.intentTs > L.intentTs`, the local anchor **adopts** `R.intentTs` — intent propagates with the record, so a deliberate move made on the phone also anchors the desktop.

One push round = one `set(..., {merge:true})` on `progress/{uid}` carrying **all** dirty records (sections + catalogue + prefs) — a round costs exactly **1 write** regardless of how many sections it carries. Canon guard retained (D8, sound): a section whose canon equals its sent-canon is not in the round; a round with nothing dirty does not happen.

### 2.2 Coalescing and batching rules

These rules live **inside** `pushNow` so every caller — scheduler, flush, Sync now — inherits them (closing D7's flush bypass):

1. **Minimum round interval: 5 s** for scheduled rounds. Flush requests (pause, hide, section switch, sign-out) may fire a round immediately but never inside **2 s** of the previous round in Normal state; a flush inside the floor schedules at the floor. **(v3.1)** In **Conserving** state (§2.5) the flush floor is **10 s**, not 2 s — a reader scrubbing through lines at the end of the day must not be able to burn the remaining quota one flush at a time; local durability is unaffected (the store persists every transition, §5.1), only publication waits for the floor.
2. **Follow-along cadence:** while playing, head rounds are scheduled at most every **10 s** (position is durable locally at every line change, §5.1 — the cloud copy is a convergence copy, never the first durable write, I11). Pause/hide/switch flush immediately per rule 1.
3. **One round in flight**, coalescing as today; dirty set is recomputed from sent-canon diff after every round and every reconcile (L11's mechanism, retained — there is no in-memory queue to lose).
4. **Push failure:** exponential backoff 20 s → 40 s → … → 5 min cap, reset on first success (closing F4); transport recovery (disable/enable network) keeps its 30 s cooldown.
5. **Regate liveness:** a failed regate pull schedules a bounded backoff re-pull; after 3 consecutive failures the snapshot listener is torn down and re-attached (closing L1/F3). The head gate still has no timer unlock — liveness is restored by *retrying the pull*, never by skipping it.

### 2.3 Presence, redesigned inside the budget

Presence leaves the progress doc (closing D6's contention) for `presence/{uid}`, and stops being a whole-map rewrite (closing A3-12):

- Fields are **per-CID**: `p_<cid> = { playing, section, item, idx, name, at }`. A device writes **only its own field** — concurrent screens cannot erase each other by construction. Readers prune entries older than 150 s on read, as `screensOn()` already does.
- Heartbeat: **60 s while playing, 300 s while visible and not playing, stopped entirely** when hidden or after 5 min without playback/interaction. Change-only: an unchanged state inside its heartbeat window writes nothing. (Shipped behaviour — 45 s interval + event writes, ~1,920 writes/day for one idle tab — is replaced by ≈0/day idle, ≤480/day for 8 h of continuous play.)
- Stop commands ride the same doc (`s_<cid>` per target screen), same per-CID discipline.
- Presence failure never touches head sync: separate doc, separate failure note, and the assign warning reads the same pruned view as today.

### 2.4 The daily write budget — hard numbers

Firestore Spark: **20,000 writes/day for the whole project**, resetting 00:00 US Pacific. The project is shared with the Nitnem Tracker. The budget is allocated explicitly:

| Allocation | Writes/day | Controlled by |
|---|---|---|
| Nitnem Tracker reserve | 5,000 | Not the Reader's to spend; held as untouchable headroom in every calculation below |
| Project safety reserve | 1,000 | Nobody; absorbs Tracker spikes and clock-boundary effects |
| **Reader envelope (household)** | **14,000** | This design |
| → per-device hard cap (design household = 2 active devices) | **6,000 / device / day** | SyncEngine counter (§2.5) |
| →→ heads (all sections) | 3,600 | §2.2 cadence: ≤360 rounds/h following ⇒ a 4 h session ≤1,440; two such sessions + flush churn ≈3,100 worst designed day |
| →→ presence + stop | 1,800 | §2.3: ≤600 realistic worst day; cap is headroom, not a target |
| →→ catalogue + prefs | 300 | Human-paced edits only |
| →→ reconcile/repair/misc rounds | 300 | Boot/wake rounds are canon-guarded; a quiet device spends ~0 |

A third device in the household shares the envelope via the §2.5 backstop (server-side exhaustion is detected, not modelled away). Reads are not budgeted here (Spark read quota is two orders above this app's listener traffic), but the listener model is unchanged: one snapshot listener per doc, no polling reads.

### 2.5 Budget enforcement and budget-exhausted behaviour — designed, visible, graceful

Enforcement is a per-device counter in sync meta: `{ budgetDay: "YYYY-MM-DD" (America/Los_Angeles date), budgetUsed: n, budgetState: "normal"|"conserving"|"exhausted" }`. **(v3.1) The counter increments only on actual network attempts.** The v3 draft counted every *attempted* `set()` — including rounds the engine itself short-circuited while offline or gate-held — so a device flapping on a dead network could burn its day with zero writes landing. The rule is now: `budgetUsed` increments exactly once, at the moment a `set()` is actually issued to Firestore while the engine's connectivity state is *online*. Canon-empty rounds, gate-held rounds, offline-deferred rounds, and retries that never leave the device count **zero**. A `set()` issued online counts once whatever its outcome — a failed online attempt did reach the network and may have landed.

**(v3.1) Household accounting.** The §2.4 envelope (14,000/day) is a *household* budget, but the counter is per-device — two devices each believing they hold 6,000 of headroom can together blow the envelope, and a third device makes it worse. The design closes it without a server: every device **reports** its `budgetUsed` + `budgetDay` on the presence doc (change-only, riding heartbeats that already happen — zero extra writes), and every device computes `householdUsed` = the sum of all devices' same-day reports (its own counter authoritative for itself). Two mechanisms consume it: (a) the **effective per-device cap derates** — `cap = min(6000, floor(14000 / max(2, devicesSeen)))`, where `devicesSeen` counts distinct writer ids with a same-day budget report or a presence entry inside 24 h (a household of 3 runs at 4,666/device, of 4 at 3,500); (b) the **household state backstops the device state** — if `householdUsed ≥ 70%` of the envelope the device behaves as Conserving, and at `≥ 100%` as Exhausted, whatever its own counter says. Reports lag by a heartbeat, so this is a backstop layered over the per-device cap, not a replacement for it — but the envelope can no longer be blown by every device independently spending to its own cap.

| State | Trigger | Behaviour |
|---|---|---|
| **Normal** | < 70% of device cap | §2.2/§2.3 as specified |
| **Conserving** | ≥ 70% (4,200) | Presence heartbeat ×4 and stops when not playing; head follow cadence 10 s → 20 s; catalogue/prefs rounds ride along with head rounds only. Sync dot shows a subtle amber tick; Library note names the state and today's count. Reading and local durability are untouched. |
| **Exhausted** | counter ≥ cap (6,000) **or** any `resource-exhausted` error from Firestore | All pushes stop. **One** calm float (night-damped per §6): "Sync paused — today's free limit is reached. Everything is saved on this device and syncs when the limit resets." Sync dot amber; Library shows the state, the count, and the reset time. The store, journal, and undo keep working at full fidelity — recovery value is not degraded, only its publication is deferred. A single probe round is attempted every **30 min ± 5 min jitter** (counted, heads-only) — the jitter (v3.1) keeps every device in a household from probing on the same minute boundary and stampeding the first minutes after a reset. On Pacific-date rollover or a successful probe → **Normal** + a full `reconcile()` + a "Sync restored" float (§6 damping applies). |

Exhaustion is a *publication* state, never a *reading* state: nothing about the app locks, nags repeatedly, or loses data. When the quota resets, reconcile republishes exactly the sections where this device holds the newest genuine activity — the same recovery path as offline (§4.3), because underneath, that is what it is.

### 2.6 Error classification, auth failure, and network flapping (v3.1)

Firestore failures are not one thing, and treating them as one thing produces both wedges (retrying what cannot succeed) and silence (hiding what the reader must know). Every sync/listen failure is classified at the catch site, and the class — not the raw error — drives behaviour:

| Class | Codes | Behaviour |
|---|---|---|
| **Permission / auth** | `permission-denied`, `unauthenticated` | Retrying cannot help: pushes and presence **suspend** until the auth state changes. The Library Account note names it plainly ("Sync is blocked — there's a sign-in problem; your reading is safe on this device"), the sync dot shows the blocked state, and `sync.error {class: "permission", code}` is logged once per suspension. A silent auth-token refresh failure lands here too: Firebase Auth reports it as an auth-state loss, and the app treats the session as signed-out-locally (reading unaffected, note at the Account control — §4.2's surfacing rule) rather than as a generic sync failure. |
| **Quota** | `resource-exhausted` | The §2.5 Exhausted state, entered immediately, whatever the local counter believed. |
| **Transient** | `unavailable`, `deadline-exceeded`, `aborted`, network errors | The designed path: §2.2 backoff + transport recovery. Nothing surfaces unless it persists (the existing trouble note). |
| **Unknown** | anything else | Treated as transient, but the code is logged verbatim (`sync.error {class: "unknown", code}`) so the next classification is evidence-based. |

**Flapping.** Connectivity that oscillates (a phone at a coverage edge, a captive portal) must not fire a reconcile per flap: `online`/`offline` transitions are **debounced — the connection state must be stable for 3 s** before a regate/reconcile is scheduled, and oscillations inside the window collapse into a single reconcile when stability arrives. The pull gate's liveness rules (§2.2 rule 5) are unchanged; flapping changes *when* reconcile runs, never *whether* heads stay gated until a pull settles.

---

## 3. The media state machine — `MediaCore`

Playback in the shipped build is split-brain (Gemini): a facade whose getters branch over a zombie stretcher state (A2-4), a head-derived MediaSession (A2-7), two clocks that converge only over the decoded prefix (A2-10), and a pitch property owned by whichever transport happened to load (A2-1). v3 replaces the facade with one state machine. Engine selection becomes an internal detail; the **contract** is what the rest of the app sees.

### 3.1 The contract (what the machine guarantees, regardless of engine)

1. **Pitch is preserved at every speed, by an owned mechanism** (§3.4). Varispeed is forbidden by construction: a buffer source's `playbackRate` may only ever be `1`; rate is realised by the pitch mechanism or by the element bridge, never by speeding samples. No browser default is ever the mechanism — `preservesPitch` is set explicitly on every element the machine creates.
2. **One clock.** Position, follow-along, the seek bar, MediaSession position, and head derivation all read `MediaCore.position()` — media seconds on the track's frozen duration table (§3.3). There is no second clock to disagree.
3. **Position truth is the machine's state**, never a facade flag: if the audio clock is frozen (OS interruption), the machine is in `interrupted`, and everything downstream (follow, presence, MediaSession) reads that truth (closing A2-6).
4. **Seeks are exact or announced.** On the WebAudio engine, seeks land sample-exact. In the degraded bridge (§3.4), a seek is byte-estimated then corrected by the existing seek-fix — and the machine's state says `degraded`, so the property difference is a state, not a surprise.
5. **Every transition emits its §7 event.** There is no silent engine switch, chunk adoption, or fallback anywhere in the machine.

### 3.2 States and transitions

Fields owned by the machine: `item {section, itemId, chunkIndex}`, `positionSec`, `rate`, `pitchMode: "direct"|"stretched"|"element"`, `transport: "wa"|"el"`, `degraded: bool`, plus the frozen duration table (§3.3).

| State | Meaning | Entered by → exits to |
|---|---|---|
| `empty` | No track loaded | `load(item)` → `loading` |
| `loading` | Fetch/decode (WA) or element load; duration table being built | table frozen → `paused` (at the head's `start`); failure → `failed` (with the designed fallback decision: WA fetch/decode failure retries via the mirror/fallback source **once**, then `failed` with a surfaced, retryable error — Bani audio gains the same second-source treatment as Ang audio, closing F6) |
| `paused` | Position held exactly; head already durable (§5.1) | `play` → `playing`; `seek` → `paused` (position moves, head follows via the seek rule); `load` → `loading`; track end reached by seek → `ended` |
| `playing` | Audio clock advancing | `pause` → `paused`; chunk boundary → `playing` (gapless, §3.3); context suspended by OS → `interrupted`; source ended (final chunk) → `ended`; fatal decode/element error → `failed` via the fallback decision |
| `interrupted` | OS suspended the context / another app took audio focus | context `running` again → back to the pre-interruption state (`playing` resumes only if it was playing — no surprise sound at 3am, §6); user presses play → `playing`. Facade `playing` is **false** throughout: presence and MediaSession inherit the truth. |
| `ended` | Final chunk finished | follow-along performs the designed rollover (next Ang / next Bani in chain / Paath end) as a `load` + `HEAD_SET(follow)` — rollover is a transition, not a side effect, and it never clears `manualHold` unless the navigation is the reader's own (S-A3-2's rule, kept) |
| `failed` | Current item cannot play from any source | UI shows the item-level error with Retry (the Book/Ang error pattern, generalised); Retry → `loading`. The head is untouched by failure. |

Rate changes are **not** state transitions: `setRate(r)` re-realises the current position through the pitch mechanism (§3.4) without moving position, in `paused` or `playing` alike — the v2 restart-at-captured-position fidelity (S-3) is preserved as a machine rule.

Triple-tap preview (A2-3/A3-1): the owner's ruling stands — *a triple-tap contains a double-tap, so the gesture is a jump, not a preview*. The design records the ruling: preview dispatches the ordinary tap path (`HEAD_SET(tap)` + play), restores only the rate afterwards **by design**, and the module's header comment is corrected to say so. Code and documentation may not disagree again; the matrix (§8, row 13) carries the ruling as the promise.

### 3.3 One clock: the frozen duration table and gapless chunks

- At `load`, the machine builds the track's duration table: for chunked tracks, manifest durations are replaced by **decoded** durations for every chunk **before first play** (the decode-ahead window is the whole track, worked in background priority order from the play position outward — the shipped pre-decode already decodes ahead ~45 media-s; v3 extends the queue to the full track and freezes the table when the queue drains or at first seek beyond the decoded prefix, whichever is later but never mid-track after freeze).
- **Freeze rule:** once frozen, the table never changes for that track load. A decode that disagrees with the manifest *after* freeze is logged (`media.clock.correct`) and applied at the **next** load of that track — positions already shown to the reader are never silently re-based mid-playback (closing A2-10). Timing-overlay (Checker V4→V3→V2) line starts are reconciled against the frozen table at load: line `start` values are payload for seeking, and the follow derivation uses the machine clock only. An overlay fallback to base timings is a logged, once-per-item **announced** degradation (closing F7), never silent.
- **Gapless boundaries:** the next chunk's source is created and scheduled at the current source's end time (`start(endTime, offset)`) before the current chunk ends — double-buffered sources, so a boundary is a clock time, not an `onended` reaction (closing A2-9). Pre-decode keeps prev+current+next renditions resident (plus stretched renditions per §3.4), bounded in §5.4.
- **Seek mapping is exact and singular (v3.1).** Two time domains exist and the design names both: **media seconds** (position on the track's frozen duration table — the only domain `position()`, follow-along, the seek bar, MediaSession, and head derivation may ever speak) and **buffer seconds** (position inside one sounding buffer). The conversion lives in exactly one function pair on the machine, and no other code does position arithmetic: for chunk `i` with frozen media start `O_i` and decoded duration `D_i`, a media position `m ∈ [O_i, O_i + D_i)` maps to buffer seconds as — direct buffer: `b = m − O_i`; rendition at rate `r` (rendition duration `D_i / r` by construction): `b = (m − O_i) / r`. Inverse: `m = O_i + b` (direct) or `m = O_i + b × r` (rendition). A whole-track (unchunked) item is the degenerate case `O = 0`. Seeks convert media→buffer at entry; position reads convert buffer→media at exit; chunk boundaries are computed in media seconds only. This kills the classic off-by-rate bug class (a seek bar that lands `r×` too far on renditions) by construction: there is one place to get it right, and R-seekmap (§8) proves it at 0.75×/1.75×/4× in both modes.
- **Follow cadence scales with rate:** the follow poll runs at `clamp(300 ms / rate, 75, 300)` wall-ms, i.e. ≤0.3 media-seconds per poll at any speed in the 0.75–4× ladder (closing A2-12). Word-mode expiry windows are expressed in media seconds off the same clock.

### 3.4 The pitch contract — owned mechanism

The audit's three honest architectures were put plainly (A2 §"Why the stretcher died"): element-for-off-speeds (loses precision + chunked tracks at speed), a real-time worklet stretcher (the component that underran on phone CPUs and skipped words, owner-reported 2026-11-27 — **not revived**), or declared varispeed (rejected by the owner, 2026-11-29). v3 takes a fourth shape, the one already prototyped in the uncommitted working tree, and makes it the design:

**Offline WSOLA rendition.** When a buffer (a whole Ang, or one Bani chunk) is decoded and the current rate ≠ 1, the machine renders a pitch-preserved rendition of that buffer at the current rate **offline** (WSOLA over the decoded samples, off the playback path — the working tree's `stMap`/`stJobs` prototype: per-buffer rendition cache, rendition source plays at `playbackRate = 1`, pitch preserved). **(v3.1) Three hardenings of the prototype:**

- **Mono before everything.** Every decoded buffer is **downmixed to mono at decode time** — decode runs through the mono offline context, and if a fallback decoder returns a stereo/device-rate buffer, an explicit downmix+resample render produces the stored buffer before anything caches, stretches, or plays it. Stored buffers are *always* mono. The v3 memory math quietly assumed this; without it, stereo 48 kHz float decode is ~104 MB across the resident set — iOS jetsam territory. Mono 22.05 kHz brings the §5.6 resident bound to its stated ~24 MB worst case.
- **WSOLA renders in a Web Worker.** The rendition render moves off the main thread into a Worker (built from an in-file Blob source, so the single-file app keeps no extra deployable; the same self-contained render function is the worker's body and the main-thread fallback's). Samples cross as copies (mono keeps them small); the worker can never jank scroll or follow-along, and a worker failure falls back to the sliced main-thread renderer, logged (`media.pitch {mode: "worker"|"main"}`).
- **Fast-start head-window replaces the element bridge.** The v3 draft bridged the rendition wait on the native element and swapped transports mid-playback — a swap that tears the one clock and audibly gaps chunked tracks, breaking §3.1/§3.3's own promises. Deleted. Instead: a play request at rate ≠ 1 with no full rendition renders a **head-window rendition first** — the ~10 media-seconds starting at the requested position, a small render that lands in well under a second — and playback starts on it. The full rendition renders in the background (worker) and is adopted at the next chunk boundary, pause, or seek — **never swapped under a sounding source**. If a window ends before the full rendition is ready, the next window is rendered and chained exactly like a chunk boundary (double-buffered scheduling, §3.3). The element transport survives only where it was always legitimate: the >25 min streaming tracks, the decode/fetch failure fallback, and the §3.6 iOS background fallback — never as a speed-wait bridge.

Properties this buys, and their costs, stated honestly:

- No real-time CPU deadline: rendering happens at load/pause/seek time, faster than realtime, in slices that yield — the 2026-11-27 underrun class cannot recur because nothing streams through a worklet.
- The rendition is a buffer like any other: sample-exact seeks, gapless chunk scheduling, and the one clock all apply unchanged. Chunked long Banis stretch **per chunk**, so memory stays bounded (§5.4) and a rate change re-renders only the current + next chunk.
- Cost: a rate change or an off-1× load waits for the current chunk's **head-window** rendition (a `loading`-substate, typically well under a second for a ~10 s window on a phone); the full rendition completes in the background. If rendition rendering itself fails outright, the machine falls back to the element transport for that item (`pitchMode: "element"`, `degraded: true`, logged via `media.pitch.fail`) — pitch still preserved; precision is the only property that ever degrades, and it degrades *announced*.
- At rate = 1 the machine plays the decoded buffer directly (`pitchMode: "direct"`); no rendition is rendered.
- The zombie is deleted: `ensureStretch`/`stState`/`useEl` hand-off ladder and every facade getter branch over unreachable states are removed (closing A2-4). The working-tree experiment is **absorbed into MediaCore as this mechanism or deleted** — it does not ship as facade branches. The two contradictory policy comments (A2-1) are replaced by §3.1's contract sentence in the engine header.

### 3.5 MediaSession — derived, never painted from the head

`MediaSession` is a pure projection of machine state, repainted on every machine transition: metadata from `MediaCore.item` (the **audio** item — its Paath/Bani/Ang title and the pankti at `position()`, closing A2-7); `playbackState` from the machine state (`playing` only in `playing`); `setPositionState` from `position()` and the frozen table. Handlers route into the machine: `play`/`pause` → machine verbs; `seekto` → the **same seek entry point the seek bar uses** (so a lock-screen seek saves the head exactly like an in-app seek, D3's rule with no exceptions); `previoustrack`/`nexttrack` → shabad skip, as today. Wake lock is bound to the machine: acquired on entering `playing`, released on leaving it (closing A2-13) — "awake while playing" becomes a property of the state, not of recent clicks.

### 3.6 iOS background audio — specified, not discovered (v3.1)

WebAudio-only playback has a known iOS failure: at the lock screen, Safari may suspend the `AudioContext` and keep it suspended, and a design that only says "WebAudio everywhere" discovers this in the field at 3am. v3.1 specifies the behaviour:

1. **Audio-session keep-alive.** On the first user gesture, the machine starts a silent looping element (an inaudible loop created alongside the transport element) whose only job is to hold the app's iOS audio session in the playback category while the app is in use. It plays nothing audible, ever; it exists so the session category survives the screen locking.
2. **Interruption is a machine state.** An `AudioContext` transition to `interrupted` (iOS) or `suspended` by the OS enters the machine's `interrupted` state (§3.2) — facade truth, presence, and MediaSession all read it; nothing downstream believes sound is playing when it is not.
3. **Resume, then fall back — announced.** On return to the foreground (or the interruption's end), the machine attempts `resume()` once. If the context is running again, playback continues on WebAudio. If it cannot resume, the machine falls back to the **element transport for the current item** at the exact current media position (element `preservesPitch` set explicitly), logs `media.engine {transport: "el", why: "ios-background"}`, and marks the state `degraded` — pitch and position survive; only seek precision narrows, and it narrows *announced*. The next fresh `load` retries WebAudio first. MediaSession (§3.5) is always populated while backgrounded, since iOS lock-screen controls route through it.

---

## 4. Offline design

### 4.1 Service worker — the shell is kept on the device

The shipped build has a manifest and icons but **no service worker**: every cold start offline is a blank page (F2) — the one thing not kept on the device is the reading surface itself. v3 adds `sw.js` (a separate file at the repo root; the single-file constraint applies to the app document, and a service worker cannot be inline):

- **Registration** in `index.html` at boot; the worker's version is the BUILD token. Update flow rides the existing build check (§5.2): a waiting worker is announced by the existing update float ("tap to refresh"), never forced mid-reading.
- **App shell cache** (`reader-shell-<BUILD>`): `index.html`, `firebasejs/*`, `search-matcher.js`, `search-transliterate.js`, `manifest.webmanifest`, icons. Strategy: network-first when online (updates land), cache-first when the network fails — a cold start offline renders the full app from cache.
- **Data cache** (`reader-data-v1`, cap 50 MB, LRU): Ang timing chunk JSON, V4/V3/V2 overlays, Bani timing/manifest JSON, voice-search shards. Stale-while-revalidate: cached data serves immediately; a fresher copy replaces it in the background and is picked up at the next item load (never mid-track, per §3.3's freeze rule).
- **Audio cache** (`reader-audio-v1`, cap 400 MB, LRU with pinning): an item's audio is cached on its first successful fetch. **Eviction priority, highest-kept first:** (1) the shell; (2) timing data for the current section; (3) audio of the current section's current + next items; (4) audio played in the last 7 days; (5) everything else, oldest first. Pinned entries (1)–(3) are never evicted by LRU pressure.
- `navigator.storage.persist()` is requested at the first user gesture; `storage.estimate()` is read at boot and logged (§7). Eviction by the browser under storage pressure is a designed-for case (§5.4), not a surprise: caches are re-derivable, and **no durable state lives in Cache Storage** — sections/journal/jumps live in localStorage via the store, so an evicted cache costs bandwidth, never progress.

### 4.2 The offline-state model

Every entity the reader can touch carries one of four states, computed — never guessed — and the UI rules differ by state:

| Entity | `cached` | `pending` | `stale` | `forbidden` (offline) |
|---|---|---|---|---|
| App shell | SW cache holds this BUILD → app opens | — | a newer BUILD is known (update float) → opens, announces | no SW cache yet (first-ever visit was offline) → browser error; nothing the app can do, stated honestly |
| Section head | in the store (always — heads are local-first) | dirty vs sent-canon → will publish on reconcile; Library shows "saved on this device" | a cloud winner is known but gated (pre-settle) → head shown is local, marked internally; never pushed over | — (a head is never forbidden: reading always works) |
| Ang/Bani data (text+timings) | data cache hit → opens fully | — | cached copy + newer overlay known → opens on cached, refreshes next load | not cached → the item shows "needs connection" **before** any playback attempt, with Retry |
| Audio | audio cache hit → plays | fetch in flight | — | not cached → play button for that item shows the offline note instead of spinning silently |
| Sign-in / account switch | — | — | — | requires network (Firebase Auth) → the button says so at the point of action (closing F5/F10's surfacing rule generally: **the explanation lives at the control, not in a sheet**) |

### 4.3 Cold start offline — the designed sequence

Boot with no network: SW serves the shell → store loads from localStorage (heads, journal, catalogue, prefs all local) → boot landing resolves from the store exactly as online (§5.1) → the current section's data/audio resolve from caches per §4.2 → sync engine starts gated, hears no settle, and simply stays gated (no error state — offline is a state, not a failure) → on `online`, `reconcile()` runs the ordinary R1–R5. A reader who did Paath on a plane lands, opens the app in a dead zone, and is on his last active line with everything he read still true. That sentence is the offline design's acceptance test (§8, row 28).

---

## 5. Lifecycle guarantees

### 5.1 Transitions persist at the transition, not on a timer

The rule: **any state a transition creates is durable before the transition completes.** Concretely:

- `HEAD_SET` persists its slices synchronously inside the dispatch (v2 behaviour, kept and generalised to all slices).
- Follow-along persistence is **event-driven**: MediaCore emits a line-change transition, and the follow handler dispatches `HEAD_SET(follow)` at that moment. The 300 ms interval survives only as a *render* tick; it is no longer the persistence path (closing A457-L3 — a hard OS kill between ticks can now lose at most the currently-sounding line's *completion*, never a saved line, because the head was written when the line *started*).
- `pagehide` / `visibilitychange→hidden`: a final synchronous `HEAD_SET(follow, force)` from the machine's current position + `VIEW_SET` flush (closing A2-8 — force, not throttle-suppressed). The unload-time Firestore push remains a copy with the canon backstop (L6, sound), never the first durable write.
- **Low battery / OS kill:** with the two rules above, there is no "save before the OS kills you" step left to schedule — the durable record is never more than the current line behind, at any moment, including the moment the battery dies. Battery-aware degradation (§5.4) reduces work; it is never load-bearing for correctness.

### 5.2 Boot, refresh, wake, long-lived tabs

- Boot/refresh landing is v2 §4.8 with the store as its only input: current section from `recent` (local actions only) → view restored from `view` → head read from `sections` → if no head, line 0 only via a genuine `SECTION_ENTER`. Nothing at boot writes a head. Reconcile R2 (journal repair) runs before any cloud comparison, as shipped.
- Wake/reconnect/sign-in re-arm the pull gate and run `reconcile()`; liveness per §2.2 rule 5.
- **Stale builds in long-lived tabs** (closing L2): the build check runs on boot + focus (as today) **and** on a slow 1 h interval independent of focus. A tab playing for days learns of a new build and shows the update float; it never force-reloads mid-reading.
- **Schema guard** (closing D4/I12): any incoming section record with `v` greater than this build's is **not** compared, applied, or overwritten — head pushes for that section are suppressed, the section is read-only, and the update float names the reason ("a newer app version wrote this place; update to keep syncing it"). The guard lives in the apply path and in `pushNow`, both.

### 5.3 Account isolation — the park is a transaction

Shipped failure (L7/D5): `parkDataset()`'s write failure is swallowed by an empty catch, then `restoreDataset()` deletes every live key anyway — a quota-tight switch can silently destroy the outgoing account's local-only state. v3 makes `ACCOUNT_SWAP` transactional:

1. Serialise the outgoing dataset **excluding the log ring** (closing D5's bloat; the log is a device forensic tool, not account data — it stays out of datasets entirely, and each stash records its byte size).
2. Write it to `acct:<slot>:tmp`; **read it back and verify** (parse + byte length + a cheap checksum). Any failure → **abort**: the live dataset is untouched, the switch does not happen, a calm float says "Couldn't switch accounts — nothing was changed" (this is a safety float; §6 shows it even at night, dimmed), and `account.park.fail` is logged with the error.
3. Only on a verified park: clear live keys, install the incoming dataset (or a fresh one), `ReaderCore`-equivalent store reload (`store.reset()`), re-enter its world via `SECTION_ENTER`.
4. Sign-out attempts one `flushPush()` and lets the auth transition wait for its settle or a 1.5 s timeout before unsubscribing (closing L10) — cloud staleness after sign-out is bounded by a mechanism, not by a future sign-in.
5. In-flight work from the outgoing identity is abandoned by generation token (`syncGen`, shipped, kept); a late callback from the prior session is ignored by `reconcile()` (Gemini §1, kept).
6. An explicit **"Erase this device's saved reading"** action (closing D13) deletes all parked datasets + the live dataset after a confirm; cloud deletion remains a Firebase-console operation and the UI says so plainly. Whose-data-is-this is visible: the Library Account section names the dataset owner of what is on screen (Gemini's shared-device ergonomics).

### 5.4 Six months of daily use — entropy budgets

| Accumulation | Bound | Rule |
|---|---|---|
| Journal | ≤50 entries/section **and the section's max-actTs entry is never evicted by any path** — the global 400-entry cap evicts non-max entries only, oldest first (closing D3: the shipped global cap could reduce a section to its last-inserted entry and prune its recovery value) | Recovery value is monotone: eviction can shorten history, never lower a section's best |
| Sections store | Bounded by the catalogue (Paaths + 9 Banis + free) by construction | Tombstones persist per §1.2; retired records are replaced, not accumulated |
| Undo stacks | Cap 3/section (owner rule) | — |
| Log ring | 1,200 entries, **event-aware eviction**: `error`/`warn` and first-of-session boot events are evicted last; a `log.evict {dropped}` marker is written when trimming occurs; persist failure surfaces on the sync dot (closing A6-7) | The log must be able to witness its own loss |
| Audio/data caches | §4.1 caps (400 MB / 50 MB) with pinning | Re-derivable only; eviction costs bandwidth, never state |
| Parked datasets | Log excluded; size recorded per stash; erase action exists (§5.3) | Quota pressure is measured, not discovered (feeds §5.3's verify step) |
| Cloud doc | One progress doc (~0.5 KB/section) + one presence doc | **(v3.1) Growth is guarded, not assumed away:** tombstones are stored compactly (`{deletedAt, actTs, dev}` only) and sections are catalogue-bounded, so the doc is ~7 KB by construction — but the push path **measures** the serialized payload on every round and `handleDoc` measures every received doc; crossing 700 KB logs `sync.doc.size {bytes}` as a warning long before Firestore's 1 MiB hard limit, and the designed shard (section fields split to `progress2/{uid}`, same merge discipline) is specified here so the response to growth is a decision already made, not an incident. Presence split (§2.3) keeps hot traffic off the progress doc |
| Schema drift | `v` on every record + §5.2 guard; `meta.schemaV` gates migrations | An old dataset on a new build migrates once (§9); a new record on an old build degrades that section read-only, never mangled |

### 5.5 Platform assumptions — a contract, feature-detected

The app inherits browser behaviours; v3 names each assumption and its detection, so an OS/browser update degrades a *named* property, never an unnamed one:

| Assumption | Detection | If absent/changed |
|---|---|---|
| `preservesPitch` on the element bridge | Property presence at bridge creation; set explicitly regardless | Bridge reports `pitchMode:"element-unverified"` in its §7 event; pitch contract falls to rendition-only (bridge disabled for off-1×) — the contract is kept by narrowing, not by hoping |
| WebAudio autoplay policy (context starts suspended) | `AudioContext.state` at first gesture | Machine stays in `paused` with a "tap to play" affordance — a state, not a failure |
| `localStorage` durability (private mode, eviction) | `storage.persist()` + boot-time write-probe of the store keys | Probe failure → a persistent banner "this browser isn't keeping your place between visits" — the one unforgivable silence would be losing places without saying so |
| Firestore offline persistence grant | `enablePersistence` rejection is **logged and noted** (closing L4) | The stated guarantee becomes what it actually is — canon republication (§2.2 rule 3) — and the comments/docs say so |
| Background timers throttled/frozen | Assumed **always** | No correctness path depends on a timer (§5.1); timers schedule convergence and rendering only |
| Wake Lock API | `navigator.wakeLock` presence | Absent → screen may sleep; playback (a state) is unaffected |
| MediaSession API | `navigator.mediaSession` presence | Absent → no lock-screen card; in-app controls unaffected |
| Battery API | `navigator.getBattery` presence | Absent → no low-power degradation; defaults are already safe (§5.4 of A2's concerns addressed by event-driven persistence) |
| Service worker / Cache Storage | Registration success at boot | Failure → app behaves exactly as the shipped build online, and `shell.unavailable` is logged; offline cold start is then `forbidden` in §4.2's terms and the app says so in the Library |

Low-power behaviour (Gemini's angle, designed): when battery < 20% and not charging (where detectable): presence heartbeat ×4, chunk pre-decode window shrinks to current+next, rendition rendering defers to pause points, follow poll floor rises to 150 ms. None of these touch durability (§5.1) — degradation spends convenience, never correctness.

### 5.6 Scale budgets (the catalogue is a constraint, not a hope)

1,430 Angs + 9 Banis: the stream renders windowed (prune/rehydrate as shipped — with spacer height caches **versioned by a geometry key** and mismatches discarded on rehydrate, closing A3-8); search shards load lazily per query (as shipped); the store's section count is catalogue-bounded (§5.4); MediaCore holds at most prev+current+next chunk buffers + their renditions (≤6 buffers, each ≲45 media-s mono ≈ 4 MB decoded — ≤24 MB worst case); the DOM keeps the shipped pruning window. A jump to any Ang is a `load` + data-cache/fetch per §4.2 — no structure in v3 requires the corpus resident.

---

## 6. Calm-UX rules for state-change surfaces (the 3am layer)

The owner's heal-float rule (2026-11-29) and Gemini §5, generalised into surface law. The reader is often half-asleep, mid-Paath, in the dark. State changes must be *knowable* without being *startling*, and every one must be reversible.

1. **One float at a time, queued by priority:** recovery/heal > remote head move > budget/account safety > informational (update available, timing degradation). A float never stacks on another; lower priorities wait or fold into the menu dot badge.
2. **Floats never move the view, never take focus, never require action.** Every float auto-expires (≥6 s on screen; it is a notice, not a dialog). There are **no modal surprises** for state changes — the only modals in the app remain ones the reader himself opens.
3. **Night damping (22:00–06:00 device-local, or whenever the night appearance is active):** informational floats are **deferred to the menu-dot badge** and surfaced at the next deliberate app open or first interaction after the window. Heal/remote floats still appear — a moved place must never be silent — but dimmed (night palette, no bright accent), without the Recenter *pulse*, and they persist until dismissed or until the reader next interacts, so a groggy reader can act on them when awake enough. Safety floats (park abort, budget exhausted — first occurrence only) show dimmed immediately.
4. **Every displacement is reversible, and the float says how.** Any float reporting a head move names the section, the from→to pankti, the source ("from your phone", "restored from this device's history"), and carries the Recenter action; the displaced head is in the section's undo stack (by construction, §1.2) and the float's lifetime does not gate that — undo outlives the float.
5. **Wording is log-facts, not interpretations** (the owner's standing rule for derived claims): a float states what happened ("Paath 1 place updated from your phone — Ang 200, line 9"), never a guess about why he was there.
6. **Sync-state visibility is ambient, not interruptive:** the menu dot carries normal/conserving/exhausted/offline states by colour; detail lives in the Library, one tap away, at the point of action (§4.2's surfacing rule).

---

## 7. Observability — emitted from state transitions

Shipped observability is bolted onto imperative branches and has holes exactly where branches were forgotten (A6-1/2/3/8). In v3 the rule is: **a transition that does not emit does not exist** — each state machine emits its events from inside its transition function, so the log is complete by construction in the same way `head.move` became complete when `setHead` became the only door (I10, generalised). Format, session ids, full dates, and export stay as the Nov 29 pass defined them, with A6-6's fix: exports render in UTC with the device offset in the header, and `app.boot` carries `{build, tzOffsetMin, serverOffsetMs}`.

| Source machine | Events (payload essentials) |
|---|---|
| **ReaderStore** | `head.move {section, reason, from, to, actTs}` (follow coalesced ≤1/5 s + forced final on pause/hide — as shipped); `head.bump {section, actTs, dev}` (closing A6-4); `head.confirm {section}` (deduped — landings that correctly did nothing are witnessable); `undo.archive` / `undo.use {section, head, depth}`; `section.delete {section}`; `section.enter {section, via}`; `prefs.change {key, old, new, source}` — **local and remote through the one action, so settings corruption is reconstructable** (closing A6-1); `list.change {source, added, removed, tombstoned}`; `store.migrate {from, to, sections}`; `store.write.fail {slice, msg}` |
| **SyncEngine** | `sync.gate {lock/unlock, why}`; `sync.push {sections:{item,idx,actTs}, ms, budgetUsed, headSettled, hydrated, syncGen}` — gate state stamped **at the moment of the push** (closing A6-2); `sync.push.skip {why}` (deduped); `sync.push.fail {code, backoffMs}`; `sync.apply` / `sync.keep {section, winner, localActTs, remoteActTs}`; `sync.reconcile {healed, adopted, published}` with heal provenance `journal-repair` vs `remote` distinguished (A6-5); `sync.budget {state, used, cap}` on every state change; `sync.recover` / `sync.recover.done {why, ms}`; `clock.skew {skewMs}` (offset persisted in sync meta and refreshed on every settled snapshot; out-of-range offsets are **clamped, not rejected** — closing A1-4) |
| **MediaCore** | `media.state {from, to, item, positionSec}` on every transition; `media.engine {transport, pitchMode, degraded, why}` on every engine/pitch change (closing A6-3); `media.chunk.adopt {idx, manifestDur, decodedDur}`; `media.clock.correct {item, deltaMs}` (post-freeze corrections, §3.3); `media.pitch {mode, rate, renderMs}` / `media.pitch.fail {item, why}`; `media.interrupt {phase}`; `media.load.fail {item, source, why}` |
| **Shell (SW)** | `shell.ready {build, cached}` / `shell.update {from, to}`; `shell.offline` / `shell.online`; `cache.evict {cache, entries, bytes}`; `storage.estimate {usage, quota, persisted}` at boot |
| **Lifecycle/UI** | `app.boot {sid, build, tzOffsetMin, serverOffsetMs}`; `app.visibility`; `net.online/offline`; `boot.restore {section, viewItem, headItem}`; `account.swap {from, to}` / `account.park.fail {msg}`; `layout.settle {placed, owed, driftPx, manualHold}` (deduped by outcome — closing A6-8); `search.run {chars, hits, shardsFailed}`; `log.evict {dropped}` |

Two structural fixes ride along: the ring's save is **append-merge** (re-read, merge by `t+sid`, trim) so two tabs cannot overwrite each other's witness (closing A6-11), and a payload that fails sanitisation is recorded as `{dropped:true}`, never silently null (A6-10). Presence logging includes a sorted hash of foreign CIDs in its dedupe signature (A6-9). No server-side log is introduced — the Supabase direction stays stopped unless the owner reopens it (A6 S-4); the device export is the forensic channel, and §5.4/A6-7 hardening is what makes that acceptable.

---

## 8. Promise-to-Path traceability matrix — the ship gate

Every behavioural promise of this design, its implementation path, its proving test/replay, and its per-mode path. **A blank cell is a blocking defect at design review** (Gemini's Promise-to-Path Gate). Mode cells name the mode-specific path or state the shared path; "—" appears only with its reason in the same cell. Tests named `T-*` are the existing suites (`test_sync4.py`, `test_sync.py`, `test_modes.py`, `test_fixes.py`, `test_replays.py` — carried forward); `R-*` are scripted replays against the stub Firestore + page harness, in the v2 §6 style; `G-*` are grep-level structural checks run at build time.

| # | Promise | Implementation path | Proving test / replay | Paath | Bani | Free |
|---|---|---|---|---|---|---|
| 1 | My place survives refresh/reboot on this device | `HEAD_SET` persists `v3-sections` synchronously (§5.1) | T-sync4 + R-clobber | `paath:*` record round-trip | `bani:*` record round-trip | `free` record round-trip |
| 2 | My place resolves across devices | Envelope §2.1: every section syncs; pure `(actTs, dev)` winner | R-clobber, R-offline | `sec_paath_*` apply-winner replay | `sec_bani_*` apply-winner replay | `sec_free` apply-winner replay |
| 3 | A refresh opens on my last active line, never on what I was looking at | Boot reads store only; `HEAD_CONFIRM` cannot write (§1.2, §5.2) | R-clobber (view on 196, head 200/9 → opens 200/9) | ✓ same path | ✓ same path | ✓ same path |
| 4 | Nothing but genuine reading moves my head | Closed action set; side doors deleted (§1.4); search/deep-link via `HEAD_SET(jump)` (§1.3); chain-scroll boundary rule (§1.3, v3.1) | G-structural (no head write outside store) + R-arrival + R-chain-scroll (passive scroll across a chain Bani boundary: view reconciles, heads + `recent` provably untouched; playback rollover enters the next Bani) | ✓ | ✓ (chain-screen section owns activity) | ✓ targeted arrivals land here |
| 5 | A displaced head is recoverable via undo | Archive-inside-`HEAD_SET`, identity dedupe (§1.2) | T-sync (T21) + R-race-archive (remote lands inside a jump window) | ✓ | ✓ | ✓ |
| 6 | Undo/redo survive refresh | `v3-jumps` persisted per section | T-sync4 reload check | ✓ | ✓ | ✓ |
| 7 | A heal/remote move is never silent | Float queue §6 + `sync.reconcile`/`head.move` events | R-offline (heal float asserted) | ✓ | ✓ | ✓ |
| 8 | My deliberate backward move is never "recovered" away | Intent anchors: a local intent action kills **all** journal candidates for other positions regardless of stamp, except entries written after the anchor (closing A1-5); **intentTs on the wire + the abandoned-position clause (§2.1, v3.1)** | R-undo-resurrect (skewed future-stamped journal entry present) + **R-intent-xdev (v3.1): a second device's skewed republication of the abandoned position — actTs inside the clamp allowance — is kept off by the intent anchor; a genuinely newer intent from that device still wins and propagates its intentTs** | ✓ | ✓ | ✓ |
| 9 | A deleted Paath stays deleted everywhere | Tombstone at local delete, **PERMANENT — no pruning rule of any kind (v3.1)**, record retired (§1.2) | R-tombstone (stale device re-applies old list after 31+ days simulated; extended in v3.1 to a 180-day-offline device — permanence has no horizon) | ✓ (Paaths are the deletable catalogue) | — (Banis are not user-deletable; catalogue is fixed) | — (free is not deletable) |
| 10 | Accounts never mix; a failed switch changes nothing | Transactional park with read-back verify; abort on failure (§5.3) | R-park-abort (quota failure injected mid-switch) + R-account | ✓ | ✓ (Bani heads are in the same dataset transaction) | ✓ |
| 11 | Natural pitch at every speed | MediaCore pitch contract §3.4 (v3.1): mono decode, worker-rendered offline WSOLA rendition, head-window fast start; element only as failure/iOS fallback with explicit `preservesPitch`; buffer `playbackRate` ≡ 1 | R-pitch (rate sweep 0.75–4×: pitch-mode asserted per rate **and pitch measured** — fundamental within tolerance of the 1× fundamental; **pitch only** — gapless is row 15's separate gate, so a degraded-announced state can never mask a gapless failure, v3.1) | ✓ (Ang tracks) | ✓ (per-chunk renditions) | ✓ (Ang tracks) |
| 12 | Sample-exact seeks | WA decoded buffers + renditions are buffers; seek-fix only on the element bridge, and `degraded` is a visible state | T-fixes seek checks + R-pitch (bridge seek announced) | ✓ | ✓ | ✓ |
| 13 | Triple-tap behaves as a jump (owner ruling, recorded) | Preview dispatches the tap path; header comment states the ruling (§3.2) | T-modes preview check asserts head move is a logged `tap` | ✓ | ✓ | ✓ |
| 14 | One clock for line, head, seek bar, lock screen | Frozen duration table; all consumers read `MediaCore.position()` (§3.3); the single media↔buffer conversion pair (§3.3, v3.1) | R-clock (late-Sukhmani seek/follow/MediaSession agreement after full decode) + **R-seekmap (v3.1): seeks to the same media position at 0.75×/1.75×/4× land within one sample frame of it in direct and rendition modes, and read back identically** | ✓ | ✓ (chunked tracks are the test case) | ✓ |
| 15 | Chunk boundaries are inaudible | Double-buffered scheduled sources (§3.3); rendition windows chain by the same scheduling (§3.4, v3.1) | R-gapless (boundary offset measured at 1×) **and R-gapless-speed (v3.1, split out so it cannot be masked by row 11: boundary offset measured at 1.75× and 4× on a chunked Bani, rendition engaged)** | — (Angs are single-file tracks) | ✓ (the chunked five) | — (free reading is Ang-mode) |
| 16 | Follow-along lands on the spoken line/word at any speed | Poll scales with rate (§3.3) | R-follow-4x (word accuracy at 4×) | ✓ | ✓ | ✓ |
| 17 | Lock-screen controls work and tell the truth | MediaSession derived from MediaCore (§3.5); `seekto` via the seek-bar entry point | R-mediasession (paused lock-screen seek survives refresh) | ✓ | ✓ | ✓ |
| 18 | Screen stays awake while I listen | Wake lock bound to `playing` state (§3.5) | T-modes wake-lock state check | ✓ | ✓ | ✓ |
| 19 | Interruptions never leave a "playing" lie | `interrupted` state; facade truth from the machine (§3.2); iOS keep-alive + resume-or-fallback (§3.6, v3.1) | R-interrupt (context suspend/resume) + **R-ios-bg (v3.1): context interrupted while hidden → machine `interrupted`; unresumable on return → element fallback at the exact media position, announced, pitch preserved** | ✓ | ✓ | ✓ |
| 20 | My line stays put across rotation/font/mode flips | `settleLayout` chokepoint (untouched, §9) + geometry-versioned spacer caches (§5.6) + `prefs.change` subscription settles (§1.2) | T-modes + T-fixes (P16) + R-spacer (stale-height rehydrate) | ✓ | ✓ | ✓ |
| 21 | The side menu never blocks the Gurbani, at any width | Below ~1280 px the sheet shrinks/shifts the measure via `settleLayout` or docks in-flow (closing A3-3) | T-modes viewport sweep **320–1279 px (v3.1 — the v3 sweep started at 1024 and never tested portrait)** | ✓ | ✓ | ✓ |
| 22 | All nine Banis, named exactly as the source names them | Catalogue gains ਰੱਖਿਆ ਦੇ ਸਬਦ (data dependency §9); names source-exact, no-Sahib spellings preserved | T-modes catalogue check (9 entries, exact strings) | — (catalogue row) | ✓ (the ninth Bani is the test) | — (catalogue row) |
| 23 | Voice search finds a pankti without vishraam marks | Vendored matcher, md5-verified against source (untouched, §9) | Existing matcher suites (4) + md5 check | ✓ | ✓ | ✓ (arrivals route via row 4) |
| 24 | Settings from another device apply fully and correctly | One `PREF_SET` action + subscription follow-through (§1.2) | R-settings (every key: remote apply → UI state + `prefs.change` event with diff) | ✓ | ✓ | ✓ |
| 25 | Presence tells the truth; screens can't erase each other | Per-CID presence fields, pruned on read (§2.3) | R-presence (two devices write concurrently; both survive) | ✓ (presence is per-Paath by owner rule) | — (presence is a Paath-session feature by design) | — (same) |
| 26 | The app opens offline | SW shell cache (§4.1) + cold-start sequence (§4.3) | R-offline-cold (first load online, kill network, cold start → last active line) | ✓ | ✓ (cached Bani data) | ✓ |
| 27 | Uncached content fails honestly, before the tap | Offline-state model §4.2 (`forbidden` surfaces at the control) | R-offline-cold (uncached Ang shows the note, no spinner) | ✓ | ✓ | ✓ |
| 28 | Reading offline loses nothing and repairs the cloud later | Store + journal local-first; reconcile R1–R5 (§2.2, §4.3) | R-offline (offline read → bogus cloud write → reconnect repairs) | ✓ | ✓ | ✓ |
| 29 | Sync fits the free tier — by budget, not by pace | Envelope §2.4–2.5: caps, **attempt-only counter (v3.1)**, **household derate + backstop (v3.1)**, degradation ladder | R-budget (simulated day at 4× + idle tab: writes counted ≤ caps; **offline flapping burns zero budget (v3.1)**; exhaustion state entered and announced) + R-budget-household (v3.1: a third device's reports derate every cap; household total crossing the envelope forces Conserving/Exhausted on a low-spending device) | ✓ (heads are the budgeted class) | ✓ | ✓ |
| 30 | Budget exhaustion is visible and graceful, never silent, never blocking | §2.5 exhausted state: float once, dot, Library detail, **jittered probe (±5 min, v3.1)** + rollover recovery | R-budget (exhausted → reading continues; rollover → reconcile + restored float) | ✓ | ✓ | ✓ |
| 31 | A newer build reaches a long-lived tab | Hourly build check (§5.2) + update float via SW | T-fixes build check + interval check | ✓ | ✓ | ✓ |
| 32 | Newer-version state degrades read-only, never mangled | `v` guard in apply + push (§5.2) | R-version (v:99 record delivered → no push, no apply, float shown) | ✓ | ✓ | ✓ |
| 33 | Any failure is reconstructable from the exported log | Transition-emitted events (§7) + event-aware ring + append-merge | R-forensics (each Nov-29 class replayed; export alone identifies cause) | ✓ | ✓ | ✓ |
| 34 | Audio/data survive one host failing | Ang fallback (kept) + Bani audio mirrored to a second source; `BASE` failover for timing/Bani data (closing F1/F6 — hosting work, §9) | R-hostfail (Checker host blocked → Banis still play from mirror) | ✓ | ✓ (Bani mirror is the test) | ✓ |
| 35 | A hard kill loses at most the sounding line | Event-driven head persistence (§5.1) + forced exit flush. **Honesty note (v3.1): localStorage is not fsync-guaranteed on mobile OS hard kills — “at most the sounding line” is the design target the mechanism is built to, not an absolute the platform lets anyone promise** | R-kill (kill between line changes; reopen → head = last started line) | ✓ | ✓ | ✓ |
| 36 | Six months of use doesn't erode recovery or storage | Entropy bounds §5.4 (journal max-preservation, cache caps, stash hygiene) | R-entropy (journal filled past global cap → every section's best intact; stash sizes bounded) | ✓ | ✓ | ✓ |
| 37 | Low battery degrades convenience, never correctness | §5.5 low-power rules; durability timer-independent (§5.1) | R-kill under simulated low-power flags | ✓ | ✓ | ✓ |
| 38 | Book browsing is not navigation; Book's pause is honest | Book rules stated in §3.2's transition terms: exiting Book restores the pre-Book head/view unless the reader explicitly chooses "read here"; a Book-paused playback resumes on close or the pause is announced (closing A3-9) | T-modes Book entry/exit checks | ✓ (Ang-mode Book) | — (Book is Ang-mode only, by the stated rule) | ✓ (Ang-mode Book) |
| 39 | Two tabs on one device never clobber each other | Storage-event invalidation (§1.4, v3.1): a tab's store reloads any slice another tab wrote before its next dispatch; selectors hand out frozen clones, never live references | R-multitab (v3.1): tab A moves a head; tab B — open since before, holding stale state — dispatches an unrelated action; A's head survives and B's store converges to it without a reload | ✓ | ✓ | ✓ |
| 40 | A failed account switch changes nothing — and a corrupt slice can't enter | Transactional park with read-back verify (§5.3) + **restore through slice validators (§1.4, v3.1)** | R-park-abort + R-validate (v3.1): a parked dataset with one corrupted slice swaps in with that slice fresh and logged; a corrupted sections slice aborts the swap | ✓ | ✓ | ✓ |
| 41 | Sync failures are classified, and the reader is told the class that matters | Error classification (§2.6, v3.1): permission/auth suspends + names itself; quota enters Exhausted; transient backs off; flapping debounced 3 s | R-errclass (v3.1): permission-denied injected → pushes suspend, note names the sign-in problem, no retry storm; unavailable injected → backoff path; 10 online/offline flaps inside 3 s → exactly one reconcile | ✓ | ✓ | ✓ |
| 42 | Build identity has ONE representation and ONE parser; an update is announced at most once per distinct build | The token is the single representation; `parseBuildToken` (charset `[a-z0-9.-]`) is the single parser; `notifyUpdate` is the single announcement path with a persisted last-notified latch shared by the build check and the service-worker's waiting/installed path (v3.1.1 — the field failure this closes: the old parser excluded the dot, so a dotted token could never equal BUILD and the notice looped on every check) | R-buildnotice (v3.1.1): (a) served token containing a dot, equal to BUILD → no notice; (b) genuinely newer served token → notice exactly once, and not again after a reload | ✓ | ✓ | ✓ |

---

## 9. Migration from the shipped v2 build — and what stays untouched

### 9.1 Migration (one-time, guarded by `meta.schemaV`, per dataset incl. parked ones on entry)

**Phase A — adopt (first v3 boot):**
1. Run/verify the v2 migration state (most devices already have `v2-sections`/`v2-journal` from `60911ac`; a device arriving from sync4 or earlier runs v2's `migrate()` mapping first, unchanged).
2. Copy slices into the store: `v2-sections` → `sections` (records re-stamped `v:3`, fields unchanged), `v2-journal` → `journal` (with the §5.4 eviction rule applied once, so every section's max-actTs entry survives the move), `v2-jumps` → `jumps`, `v2-recent` → `recent`, `last-v1`/detour places → `view` (view only — a place's `fl` is **not** imported into any head, v2 rule kept), settings keys → `prefs`, `paaths-v1` → `catalogue`.
3. **Persist the server-clock offset** into sync meta (it is in-memory today and dies on reload, A1-4) and seed it from any stamp on the first settled snapshot.
4. Register the service worker; request persistent storage.
5. First sync under the envelope: push `sec_bani_*`/`sec_free` for the first time (older builds ignore unknown fields — safe), start the budget counter at 0 for the current Pacific day, and begin presence on the new doc while still reading the old `pres_*` fields for one release.

**Phase B — retire (second v3 boot, after one successful reconcile):**
6. Delete the legacy keys (`ctx-*`, `focus-v1`, `detour-v1`, `last-v1`, `recent-v1`, `jumps-v1`, the 8 settings keys, `v2-*` slice keys) from the live dataset; parked datasets are retired on their next entry. Remove `mirror()`/`importLegacy()`/dual-write code in the same build that phase B ships in — phase B is a code state, not a flag day: the v3 build contains no legacy readers from its first release; phase B is purely the storage cleanup, so a device that never reaches it merely carries dead keys, harmlessly.
7. Stop reading `rec_ctx_*` as a remote candidate in the **following** release (v3 writes it never; v2 builds in the field read `sec_paath_*`, so mixed v2/v3 operation converges on `sec_*` throughout the transition).

**Data dependency (outside the code):** ਰੱਖਿਆ ਦੇ ਸਬਦ's definition (audio + timings on the Checker host, mirrored per row 34) must exist for the catalogue row to land; the envelope enumerates sections from the catalogue, so the ninth Bani syncs automatically the moment its definition ships. Bani-audio mirroring (row 34) is likewise a hosting task, sequenced with — not inside — this build.

**Failure rule for every migration step:** a failed step falls back to the pre-migration state for that slice, never to empty — empty is the one unrecoverable answer (v2 §6 risk, carried forward). Migration emits `store.migrate` with per-slice outcomes.

### 9.2 Untouched (verified sound by the audit; changing them is out of scope)

- **The position lock**: `settleLayout()` chokepoint, `zoneRefresh()`, owed-placement debt semantics (S-A3-1) — v3 only adds the geometry-versioned spacer caches (§5.6) and routes remote pref changes through its existing door (§1.2).
- **UI layouts and chrome**: rail tiers, sheets, islands, Book rendering (except §8 rows 21/38's stated rules), night/falloff presentation.
- **The vendored matcher + transliterate** (md5-verified pair; the two-repo rule and the no-vishraam-dependence constraint stand).
- **Bani chain order and names** for the eight present Banis; the chain remains a view over Bani sections.
- **The conflict model itself** (§0) — activity-time wins, intent anchors, clock clamp, pull gate, journal recovery, Kindle rule, undo rules, Recenter/undo visibility rules.
- **Settings semantics** (what each setting means; only its storage/sync plumbing moves into the store).
- **Presence/stop user-facing behaviour** (what the Library shows, the assign warning, the stop float) — only its wire shape and cadence change (§2.3).

---

*End of design. The build that follows this document does not start until every row of §8 has a named path and a named test — blank cells are blocking defects, and a shipped property may only ever move toward "by design".*

---

## 10. Coverage completion (v3.2) — the sweep folded in

*Source: `COVERAGE-SWEEP.md` (82 mechanisms + 12 format-contract pairs, enumerated against the shipped v3.1 tree). Every weak/uncovered item and every pair lands here as a mechanism + a matrix row (§8 rows 43–68). Items whose disposition is a stated rule over existing code say so plainly; nothing is dropped.*

### 10.1 Build identity — one value, one parser, a tap that works (sweep P1, C2, A2–A4, B8)
- **One parser.** `extractBuildToken(text)` is the ONLY build-token parser: it accepts the comment form (`reader-build:<token>`) and the assignment form (`BUILD = "<token>"`), both over the single charset `[a-z0-9.-]`. Page checks and the sw.js read both go through it.
- **Three copies, one value, gated.** The token still physically appears in the HTML comment, the JS `BUILD`, and `sw.js`'s `BUILD` (the platform requires each in place), but a build gate (R-buildidentity) asserts the three are byte-identical before any ship; a divergence fails the gate, it does not ship.
- **The tap activates.** Tapping the update float: if a waiting service-worker registration exists, the page posts `{type:"skipWaiting"}` to it and reloads on `controllerchange` (2s fallback reload if no event); with no waiting worker it reloads directly. A waiting worker can never survive the tap.
- **Cadence.** The build check runs at boot, on focus/visibility return (10-minute throttle), and on an hourly interval (§5.2 as written).

### 10.2 Service worker honesty (§4.1/§4.3 completed; sweep F4–F6)
- **Install is atomic.** `cache.addAll(SHELL)`; on failure the shell cache is deleted (a partial shell never activates) and every waiting client is posted `{type:"sw-install-fail", url}` — the page logs `sw.install.fail`. Runtime caching still fills the shell opportunistically; the offline consequence is stated, not hidden.
- **Caps count estimates, not hopes.** Cache trimming sums `content-length` where readable; an opaque audio response counts a conservative 6 MB estimate; the shell cache is trimmed to 20 MB like the others; the audio cache is additionally capped at 80 entries. A cap that cannot see a response's size must over-count, never under-count.

### 10.3 Exit-path ordering contract (sweep E2, B13)
One function, `exitFlush(kind)`, is the ONLY `pagehide` handler. Steps run in this order, each isolated in its own try/catch, each recorded in one `exit.flush` log carrying the ordered step list: **(1) head commit** (forced HEAD_SET of the live head) → **(2) view save** (the crosshair place, view-slice only) → **(3) presence leave** → **(4) push flush** → **(5) log save**. `visibilitychange→hidden` runs steps 1–2 only (§5.1). The pause-debounced flush (B13) is an optimisation for the common case; the exit flush is authoritative and its order is never inverted by the debounce.

**Amendment (fresh-build gate, 2026-11-29):** step (1) carries the live HEAD RECORD — a forced `HEAD_SET` of the record the store already holds, which by the writer's confirm semantics moves nothing and re-stamps nothing; it exists so the head is provably persisted and witnessed at exit. It never derives a line from the audio position. §5.1's phrase "from the machine's current position" is superseded by this amendment wherever the two appear to conflict: a position-derived exit write manufactures a head move nobody performed whenever position and head legitimately disagree (a pending seek, a clamped track end) — the first fresh-build candidate did exactly this at `pagehide` (head 199/44 → the line containing the seek position) and the row-70 replay (R-bootclobber) caught it. Follow-along persistence is already event-driven at line start (§5.1); there is no unsaved follow left for an exit derivation to rescue.

### 10.4 The float law, as a mechanism (§6 implemented; sweep A12, A5, A6, A8)
One coordinator owns every transient surface. Priorities: **head float and stop float = 3** (state of his place), **update float = 2**, **informational toast = 1**. Rules: at most one surface visible; a higher-priority request preempts; a lower-priority request queues and drains when the visible surface hides; the stop float expires after 10s through the coordinator like everything else; **night damping** — between 22:00 and 06:00 local, priority-1 toasts are held (not shown) and drain on the next user interaction. Sync-class menu notes have exactly one writer: `paintSyncHealth()` recomputes them from state; the failure path (`failNote`) records trouble state and calls it — it never writes the note directly. Test surface: `window.__floatQ.state()`.

**Clarification (fresh-build gate, 2026-11-29):** a request of the SAME kind as the visible surface replaces it in place — a surface updating itself (a second toast while a toast is showing) is not a queueing event; the queueing law governs *different* surfaces competing. The replaced surface's hide runs with its completion suppressed, so it cannot drain the queue over its own replacement (the same suppression guards the preempt path's hide). The first candidate queued same-kind toasts behind each other, which delayed an assign/rename confirmation past its own interaction — the P10 replay caught it.

### 10.5 Grammars — one definition each (sweep C3–C6, C9–C11, C15, C16, P2–P5, P7–P11)
- **Sections/fields:** `secFieldOf(sec)` and `secFromField(field)` in the sync engine are the only places the `sec_paath_* / sec_bani_* / sec_free` ↔ `paath:/bani:/free` mapping exists; `ReaderStore.secName` uses the same pair. Presence/stop/budget field names are built by `presField(id)`, `stopField(id)`, `budField(cid)` — constructors, never literals at call sites.
- **Settings keys:** `settingsKeyOf(lsKey)` is the one mapper (charset `[\w-]+` — hyphens included); a SETTINGS_KEYS entry it cannot map logs `prefs.map.fail` instead of vanishing from sync.
- **Audio/data URLs:** `angShard(n)` is the one shard rule (≤500→1, ≤1000→2, else 3) behind `angAudioUrl`; `chunkJsonUrl(range)` is the one chunk-manifest URL. Exactly one construction site each (grep-gated).
- **Paath names:** `normalizePaathName(name)` is the one Sehaj-Paath name grammar (Arabic and Gurmukhi numerals both read; canonical output via `paNum`), used at catalogue load AND at rename.
- **Search manifest:** the loader validates the index it fetched (shard count, cumulative ranges monotonic, total consistent) and logs `search.manifest {shards, total}`; an invalid index is refused, never half-used.
- **Unknown cloud fields:** a `rec_*`/`sec_*` field matching no grammar is logged once per session (`sync.field.unknown`) — forward compatibility stays, silence goes.
- **Deep-link bound (C12, stated):** the `line ≤ 500` acceptance bound is a sanity cap (no Ang approaches it); landing clamps to the Ang's real line count from data regardless.

### 10.6 State-shape and platform rules (sweep D4, D8, D9, F1, F9, G2–G5, G10, P6, P12)
- **Schema version** is one constant, `SCHEMA_V`, read by initialisation and written by migration — nowhere else a literal.
- **Layout modes** live in the view slice (`layout-wide`/`layout-narrow`); the legacy layout keys remain as projections written alongside, so older builds still read them.
- **Data tiers validate shape (F1):** every tier of the V4→V3→V2 fallback must return the expected shape (a lines array) before it is accepted; a wrong-shaped 200 falls through to the next tier like a 404.
- **Storage probe (F9):** at boot the store probes localStorage writability; failure logs `store.probe.fail` and raises the sync note ("storage is unavailable — reading won't be saved on this device"). Firestore persistence rejection is logged where it is caught.
- **Speed domain (G2):** any rate that arrives (stored or synced) is made selectable — `ensureSpeedOption(v)` adds the value to the speed control if the device's current option list lacks it — so store, control and engine always agree; nothing clamps a synced rate to this device's menu.
- **By-name (D4, stated):** floats name the source device by `sessionName()` — the platform-derived browser · OS label — falling back to "another device" when a record carries none.
- **Wake lock (G4):** bound to playback — requested when playback starts, released on pause/end, re-requested on visibility return while playing. Never requested by an arbitrary click.
- **MediaSession (G5, stated):** position state is read through the engine facade's own getters (currentTime/duration/playbackRate), which are engine-true under every path — the painter never touches a raw element.
- **Sync now (G10, stated):** the button runs the reconcile; it does not force a push past the budget ladder or the pull gate — exhausted stays exhausted until a probe succeeds.
- **Head-record shape (P6, stated):** records are validated at the store boundary (`sliceValid`, `applySectionWinner` shape checks); there is one record shape and it is §1.2's.

### 10.7 Interaction rules stated (sweep A10, A11, E5, E7–E9, G3, G6, G8, G9)
- **Ang pill (A10):** shows once per landing (entrance or Ang change), hides on scroll or when playback starts; it is never a persistent overlay.
- **Bars (A11):** auto-hide only while playing; any open surface (sheet, search, Book, popup) pins them visible.
- **Escape (E5):** one press closes exactly one layer — the topmost: search > Book > Library sheet > popups — enforced by guards on the existing handlers, in that priority.
- **Tap timing (E7, stated from code):** double-tap window 350ms; long-press and triple-tap derive from the same press train (triple = double + one, owner-ruled).
- **Engine listeners (E8, stated):** transitions are owned by the engine's emit funnel (the §3.1 state projection); app-level element listeners are consumers of events, never a second transition authority.
- **Fullscreen (E9, stated):** the fullscreenchange settle hook is part of the §5.6 position-lock path (row 20), not an independent mechanism.
- **Appearance (G3, stated):** the stored appearance preference wins; "auto" follows `prefers-color-scheme` live.
- **Stopped screen (G6, stated):** a screen stopped by another device stays paused at its head; resuming is always a manual press on that screen; its float expires via §10.4.
- **Voice search fallback (G8, stated):** when SpeechRecognition is unavailable or errors, the search popup says so in its status line and typed search remains fully usable.
- **Book zoom (G9, stated):** zoom steps ±0.25, clamped 0.5–2×; pan is clamped to the spread's bounds.
- **Prefetch headroom (B1):** the next chunk is requested when remaining media time < `max(45, 30 × rate)` media-seconds — at high rates the real-time decode headroom never drops below ~30s.
- **Settle cap (B6):** if the scroll-settle watcher exhausts its ticks, it logs `scroll.settle.cap` and stands down; follow-along never resumes *from* a capped settle (the next follow decision is made fresh by the ticker).
- **Legacy cross-build tabs (D7):** a legacy key written by another (older-build) tab is logged (`store.tab.legacy`); heads are arbitrated by the bounded adoption (§1.4); the catalogue stays store-authoritative. **Accepted limitation, stated:** `paaths-v1` carries no timestamp, so two *different builds'* tabs cannot arbitrate list edits — the store's list wins and the divergence is visible in the log. One device runs one build in practice; the moment that changes, this needs a timestamped list envelope (noted, not built).
- **Bani audio second source (F3): DEFERRED** — a hosting task (mirror the Bani audio set to a second repo), tracked with row 22's data dependency in §9; the Ang audio dual-source (row 34) stands.

### 10.8 Matrix additions (§8 rows 43–68)

| # | Property (what he experiences) | Guaranteeing mechanism (path) | Proving test |
|---|---|---|---|
| 43 | The update notice can never loop or strand a waiting update: one token value, one parser, tap activates the worker | §10.1: `extractBuildToken` single parser; three copies byte-equal by gate; tap → skipWaiting + controllerchange reload; hourly interval | R-buildidentity (copies equal) + R-updatetap (tap posts skipWaiting) + R-buildnotice |
| 44 | A failed shell precache is known, not silent; no partial shell serves | §10.2: addAll atomic; failure deletes the cache + posts sw-install-fail; page logs `sw.install.fail` | R-swinstall (structural: sw.js + page handler) — SW cannot run under the file:// harness; stated honestly |
| 45 | Offline caches respect their caps even for opaque responses | §10.2: 6MB opaque estimate; shell trimmed 20MB; audio ≤80 entries | R-swcache (structural, same note) |
| 46 | Leaving the page never loses or reorders the exit saves | §10.3: `exitFlush` single pagehide handler, ordered steps, `exit.flush` log | R-exitorder |
| 47 | A jump that cannot land says so | §10.4/B7: landJumpFocus give-up → `land.focus.fail` log + toast | R-landfail |
| 48 | Every syncable setting actually maps to its cloud field | §10.5: `settingsKeyOf` ([\w-]+); unmappable logs `prefs.map.fail` | R-mapper |
| 49 | A speed set on another device works on this one, menu or not | §10.6: `ensureSpeedOption` | R-speeddomain |
| 50 | The budget day is the quota's own day, on every browser | §10.6/C14: LA calendar day from Intl parts | R-budgetday |
| 51 | Section/field/presence grammars cannot drift between writer and reader | §10.5: `secFieldOf`/`secFromField`/`presField`/`stopField`/`budField` single definitions | R-grammar (round-trips) |
| 52 | Transient surfaces never stack, fight, or shout at 3am | §10.4: float coordinator (priorities, queue, night damping); sync notes single-writer | R-floatqueue + R-nighttoast |
| 53 | An old-build tab's writes are visible and cannot corrupt the store | §10.7/D7: `store.tab.legacy` log; bounded adoption; store-authoritative catalogue (limitation stated) | R-legacytab |
| 54 | A shared log is unambiguous about time | §7 completed: export stamps + filename in UTC, header carries device offset | R-logexport |
| 55 | Dead storage is announced at boot, not discovered at data loss | §10.6: boot write-probe → `store.probe.fail` + note | R-probe |
| 56 | The screen stays awake exactly while audio plays | §10.6: wake lock bound to play/pause/ended + visibility return | R-wakelock (structural — API absent in harness) |
| 57 | A wrong-shaped data file can never render as a broken Ang | §10.6: per-tier shape validation in the fallback chain | R-shape |
| 58 | Escape closes one layer at a time, topmost first | §10.7: guarded handlers, priority search > Book > sheet > pops | R-escape |
| 59 | At any speed, the next chunk is ready before the current one ends | §10.7/B1: prefetch threshold max(45, 30×rate) | structural (ticker line) + test_stretch playback continuity |
| 60 | A scroll that never settles is logged and never fakes a follow resume | §10.7/B6: `scroll.settle.cap` | structural (log line present at the cap branch) |
| 61 | A cloud field from a newer build is noticed, not silently skipped | §10.5: `sync.field.unknown` once per session | structural (handleDoc else-branch) |
| 62 | Audio/data URL grammars exist exactly once | §10.5: `angShard`, `chunkJsonUrl` single construction sites | grep gate in R-grammar (site counts == 1) |
| 63 | A corrupt search index is refused whole, with a log | §10.5: manifest validation + `search.manifest` log | structural (loader validation branch) |
| 64 | Paath names normalise identically at load and at rename | §10.5: `normalizePaathName` single function, both call sites | P-suite (P2 normalisation, P10 rename) + structural |
| 65 | The schema version has one literal in the codebase | §10.6: `SCHEMA_V` | grep gate in R-grammar (literal count) |
| 66 | Layout choice survives via the view slice; old builds still read it | §10.6: view-slice write + legacy projection | R-layoutview |
| 67 | Clearing the on-device log view takes a deliberate second tap | erase-arm pattern reused for the viewer clear | structural (arm state in the handler) |
| 68 | A failed stream's toast is throttled per item, not globally | per-URL last-toast map in streamFetchFailed | structural (map keyed by `what`) |

*Amendment to §1.4 (found by the gate, 2026-11-29): projections preserve the v2 byte-shape contract — a key that was absent in the legacy shape (e.g. `defName` on `paaths-v1`) stays absent in the projection; the store's own slices may carry it, projections may not invent it. Amendment to row 29: the Exhausted state's first probe is jittered like every later probe (§2.5 as designed; the shipped v3.1 set it fixed).*

### 10.9 One landing mechanism (2026-11-29 evening incident — the second clobber)
The v3.1.1 desktop boot restored head {199,44} correctly; seven seconds later a landing through the jump path (`jump.land`) wrote the VIEW line {196,39} as the head and pushed it — the guarded gate (`land.head` skip) stood, and a second, unguarded landing mechanism wrote anyway. Two landing mechanisms, one guarded, one not, is the fragmented-writer flaw in landing form. The law now:
- **A landing is a CONFIRM.** Boot/restore/render landings render, mark and scroll; they may NEVER call setHead and NEVER push. The render gate (§1.3) already enforced this for its own landing; now `landJumpFocus` enforces it for the jump family: it writes the head **only** when `jumpIntent` is set — i.e. only inside a genuine undo/redo restore, which is deliberate user navigation. Entered any other way, it is view-only by construction, and its log line carries `write: false`.
- **Boot renders at the head** (§10.8 row 69): a fresh boot has no live reading to protect — the Kindle rule guards live remote applies during a session only. When the resumed section's head is not the restored view line, the boot restore is replaced by a head-based restore (the switchPaath pattern) before anything loads.
- **Jumps write heads only for genuine user navigation**: double-tap, seek, assign, deliberate Ang change (line-1 rule), follow-along, undo/redo. Nothing else may carry reason jump/undo/redo into the writer.
- The displaced-head archiving worked as designed in the incident (the bad write went through the writer, so {199,44} sat on the tab's undo stack) — that stays; it is the owner's immediate recovery path.

| 69 | Refresh/reopen opens ON the section's last active line — the head — even when this device last *looked* elsewhere | §10.9: boot restore replaced by a head-based restore whenever head ≠ view line; Kindle rule scoped to live applies | R-bootland (screen renders the head's item, focus marked at the head's line) |
| 70 | A boot/restore/render landing can never move the head or reach the cloud | §10.9: landings are confirms; `landJumpFocus` writes only under `jumpIntent`; the render gate's confirm/seed rule | R-bootclobber (blocking): head {199,44} + view {196,39} seeded → boot + idle → no head.move, no sync.push, cloud record byte-identical |

### 10.10 Scroll performance — the scroll path does no storage writes and no forced layouts (2026-11-29, owner's phone stutter report)
Measured on the shipped v3.2 (harness: phone viewport 390×844, CPU throttled ×6, paused, scripted 10s fling through the Ang stream; v3.1.2 in parentheses — the two builds are at parity, this is an inherited-cost fix, not a v3.2 regression): **~2,650 (2,380) `getBoundingClientRect` calls per 10s scroll**, of which `viewAngNow`'s per-frame section scan is the overwhelming share; the CPU profile names `getBoundingClientRect` the top app-attributable self-time (7.2% + 1.1% second entry) with `(program)` (layout/paint) at ~60%. Two design faults produce it: (a) the per-frame scroll handler chain re-derives the viewed item by scanning live geometry (`querySelectorAll` + a rect read per section, per rAF), and (b) the same handler chain *dirties* layout every frame — `paintBrandSub` assigned `textContent` unconditionally per frame — so each rect read pays a forced synchronous layout of the stream DOM instead of the clean-layout fast path. Storage, by contrast, measured innocent: exactly **1 view-slice write per scroll settle** (350ms debounce), ~0.1–0.4ms — but the write was still synchronous on the settle path and is now coalesced by rule. The law:
- **Per-frame scroll work is class toggles + cached geometry only.** The viewed item (Ang/Bani at the 35% anchor) is resolved from a **section geometry cache**: section elements + their document-space top/height, captured once per layout generation. The cache is invalidated by the only events that can change geometry — stream mutation (a `MutationObserver` on the content element's child list: appends, prepends, prunes, spacer swaps), viewport resize, and layout settles (`settleLayout`, the §9 chokepoint, which already re-derives boundaries live — the cache is refreshed there, never carried across it). Between invalidations, a scroll frame performs **zero** layout reads for view tracking: a binary search over cached tops against `scrollY + anchor`. The live scan remains only as the cache-miss fallback.
- **No per-frame DOM writes.** Any paint helper invoked from the scroll handler chain writes only on change (`paintBrandSub` caches its last string; style properties are assigned only when the value differs). A scroll frame that changes nothing visible performs no DOM mutation, so layout stays clean and the remaining rect reads (the Recenter verdict's focus-line reads) take the fast path.
- **`zoneRefresh` samples computed style only on a geometry-key change.** Its cheap pre-key (viewport, font step, paragraph flags) is compared first; the `lineHeight` sample is taken only when the pre-key changed, and the zone key is invalidated on `document.fonts.ready` (the webfont landing is the one line-height change the pre-key cannot see).
- **View persistence is coalesced.** `ReaderStore.viewSet` updates the in-memory view slice immediately (all readers see the fresh view), but the `localStorage` write is debounced: at most one write per settle window (750ms trailing), and `ReaderStore.flushView()` forces the pending write synchronously. The exit path (§10.3 `exitFlush`) flushes before and after its view save, so exit semantics are byte-identical to the un-coalesced design; nothing that reads the view from storage can observe a staleness the old design didn't also have (boot reads happen after an exit flush or a settle write).

| 71 | Manual scrolling stays smooth on a phone: the scroll path performs no synchronous storage writes and no per-frame forced layouts | §10.10: geometry cache (invalidated by stream mutation / resize / settleLayout), change-only paint writes, zoneRefresh pre-key, coalesced view persistence with exitFlush flush | R-scrollperf (blocking): paused CPU×6 — over a 10s fling through already-rendered content, `getBoundingClientRect` calls ≤ 300 (from ~2,650) and handler-chain longtasks ≤ 5 (from 13–21); view-slice `setItem` = 0 while scrollY is moving and ≤ 1 per settle (a settle = ≥ 300ms of scroll stillness, incl. an append stall). Ang-append renders are load work, budgeted separately: one render task per appended Ang (~40ms native for ~55 lines), never per frame |

### 10.11 Resource budget — bounded memory, near-zero idle CPU (2026-11-29, owner's "is the app resource-heavy?" — Brave Memory Saver prompt)
Measured on the shipped v3.2 (v3.1.2 in parentheses): JS heap after boot **23.4MB (22.0MB)** used / 31.6MB total, 1,834 DOM nodes — flat across playback and rate changes, because decoded audio does **not** live in the JS heap. The real weight is WebAudio PCM, bounded by mechanism, stated here as the ceiling: samples are mono 22.05kHz float32 = 88.2KB/s, so one decoded Ang buffer (~335s) ≈ **29.5MB**; the rendition cache holds **at most one rendition per buffer** (`stRec` is replaced, never accumulated — a rate change discards the previous rendition), ≤ the buffer's own size again; chunked tracks keep **prev + current + next decoded chunks, no more** (`ensureChunk` evicts `bufs[n-2]`); the prefetch cache holds ≤ 3 compressed files of ≤ 8MB. Worst live audio footprint ≈ **2 buffers + 2 renditions ≈ 120MB transient, ~60MB steady** (current + next). Idle cost, measured over 60s idle: **TaskDuration 0.21s (0.35% CPU), ScriptDuration 0.03s, zero longtasks** — the designed heartbeat inventory is the whole story: sync push poll 2.5s (acts only when dirty), stream prune 1.5s (DOM-count guard, early-out), presence write 45s (visible only), build check 1h, progress interval 300ms (acts only while playing). The law:
- **Idle/background CPU ≈ 0 outside the designed heartbeats.** No timer may be added without joining this inventory (name, period, gate condition) in this section; a heartbeat that has nothing to do must early-out before touching the DOM, storage, or network.
- **Audio memory stays inside the stated ceiling.** One decoded buffer per live source, one rendition per buffer (replaced on rate change), prev/current/next chunk retention, prefetch ≤ 3 compressed files. Any change to decode rate, channel count, or retention must re-derive the ceiling here first.
- Renditions for rates the reader has left are not retained (the replace-on-rate-change rule above is the eviction); a rendition render that is superseded mid-render is discarded, never cached.

| 72 | The app is not resource-heavy: idle CPU ≈ 0 outside designed heartbeats, and audio memory stays under the stated ceiling | §10.11: heartbeat inventory (2.5s dirty-gated push poll, 1.5s prune guard, 45s visible-only presence, 1h build check, 300ms playing-only progress); one buffer + one rendition per source; prev/current/next chunk retention; prefetch ≤ 3 × 8MB | R-resource (harness): 60s idle TaskDuration ≤ 0.5s and zero longtasks; stretchInfo across three rate changes shows ≤ 1 rendition live per buffer (replace, not accumulate) |

---

## 11. Entry-point inventory — the head writer (and the rule for every guarded resource)

*The inventory the grep audit checks: in the built app, `ReaderCore.setHead` call sites must be exactly this list — no others. Every path is classified: GENUINE (a deliberate act of the reader) or MACHINERY (system movement). Machinery paths carry no write authority beyond their named guard; a new call site may not be added without amending this inventory first (code = design, exactly).*

| # | Call site | Reason(s) | Class | Guard / authority |
|---|---|---|---|---|
| W1 | `writeFocus` — the app's single local funnel | follow, tap, jump→undo/redo, nav, assign-via-funnel, seed | — | All local writes pass through here or W3/W4; the reason is re-validated against the closed enum inside the store |
| W1a | ↳ `saveFocus` (follow-along tick, seek commits, exit flush) | follow | GENUINE | Playback progress is the reader's own listening; the exit commit carries the live audio position only |
| W1b | ↳ `saveFocusLine` from double-tap / word tap | tap | GENUINE | A deliberate tap on a line/word |
| W1c | ↳ `saveFocusLine` from `gotoLineIdx` (transport/section skips, seek-to-line) | jump | GENUINE | Deliberate transport navigation |
| W1d | ↳ `saveFocusLine` from `landJumpFocus` | jump→undo/redo | GENUINE, gated | Writes ONLY when `jumpIntent` is set by `jumpUndo`/`jumpRedo` (§10.9); any other entry is view-only |
| W1e | ↳ render gate, no head exists in the section | seed | MACHINERY (first-write) | Fires only when the section has NO head; displaces nothing; logged `land.head {decision:"write", why:"seed"}` |
| W1f | ↳ `loadAng` free-landing (`pendingFreeLand`) | landing→nav | GENUINE | Only on a deliberate navigation to a different Ang (the line-1 rule); the displaced head is archived by the writer |
| W2 | Paath-popup assign (`ReaderCore.setHead(..., "assign")`) | assign | GENUINE | The reader explicitly sets a Paath's place in the popup |
| W3 | Bani first entry (`"seed", {userOpen:true}`) | seed | GENUINE | The reader opens a Bani that has no head yet |
| W4 | Sync apply — `applySectionWinner` (sec_* fields) | remote | MACHINERY | The pure winner rule only: (actTs, dev) + the intent clause (remote.actTs ≥ local intentTs) + the abandoned-position clause; a winning apply that changes the CURRENT section's head raises the heal float |
| W5 | Sync apply — `applyCtxWinner` (rec_ctx_* fields) | remote | MACHINERY | Same winner rule as W4 |
| W6 | Bounded legacy adoption (push derivation) | remote (silent) | MACHINERY | §1.4 amendment: adopts ONLY a strictly-newer (actTs) head written outside the store (an older build sharing the dataset), through setHead, logged `store.adopt`; never fires on store-written data |
| W7 | Inside the store: `repairFromJournal` (reconcile R1–R5) | (keeps the winning record's own reason) | MACHINERY | Journal entries only; intent anchors kill abandoned positions; runs before any cloud comparison on the first settled pull |
| W8 | Inside the store: MIGRATE (one-time, legacy→v2→v3) | seed | MACHINERY | Runs once, gated on the meta slice's absence/schema; the ONLY other legacy-adoption path besides W6 |

**Not writers (checked by the audit so they are never mistaken for doors):** `installLive` (installs an existing store record as the live head — moves no value), projections (store-written mirrors of a decided head), `savePlace`/`saveFocus`-view saves (the view record — a landing input, never a head), presence/stop/budget writes (no head content), the jump-history stacks (written by the writer's archiving step and by noteJump, never a head source).

**The landing corollary (§10.9 restated as an audit rule):** no function whose name or role is a landing — boot restore, render landing, jump landing, Recenter landing, section-switch landing — appears in W1–W8 except W1d (gated), W1e (first-write only) and W1f (deliberate navigation). If a landing needs to move a head, the design is wrong, not the landing.
