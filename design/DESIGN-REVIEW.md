# Design Review — Gurbani Reader State/Sync Rewrite

Status: design only, for adversarial review (Gemini) and owner decision. No app code changed by this document.
Scope: the state/sync core of `index.html` (KaramOfficial/gurbani-reader, live at karamofficial.github.io/gurbani-reader). UI, playback, rendering, and content pipelines are out of scope except where they touch head state.
Inputs: incident logs 2026-11-29 (phone + desktop), `FIX-SUMMARY.md` (critical fix 2ac3d17, build `2026-11-29-sync4-headfix`), the current code, the owner's model (2026-11-29), and Readest's sync design (§3).

---

## 1. Incident reconstruction — Ang 200/9, lost 2026-11-29

All times EST, from the two exported app logs. Line identity verified against Ang 196 timing data: idx 37 = ਗਉੜੀ ਮਹਲਾ ੫ ॥ (start 229.2s), idx 38 = ਥਾਤੀ ਪਾਈ; ਹਰਿ ਕੋ ਨਾਮ ॥ (232.3s), idx 39 = ਬਿਚਰੁ ਸੰਸਾਰ; ਪੂਰਨ ਸਭਿ ਕਾਮ ॥ (236.7s).

| When | Where | Event | Evidence |
|---|---|---|---|
| Nov 28 ~17:11 | Desktop | Receives Paath 1 head Ang 196 idx 50; user plays at 232s (Thaati), pauses at 234s — a brief play rewinds the live focus to the start line | desktop log `sync.recv ctx:p1 196/50`, `play at 232`, `pause at 234`, `sync.push ctx:p1` |
| Nov 29 03:47:07 | Phone | Switches to Paath 1; plays Ang 196 at 229s, pauses 235s; plays again 229s, pauses 234s | phone log `paath.switch p1`, `play/pause ang 196` |
| 03:47–03:51 | Phone | Head advances continuously — `sync.push ctx:p1` every ~2s for ~4 min (a push fires only when the head changes; at the 3–4× speeds he was using, a line passes every ~2s). Progress: 196/38 → **Ang 200 idx 9** | phone log, ~90 push entries; end point corroborated by desktop's receive (below) |
| ~03:49–03:51 | Phone | Push transport wedges twice mid-session, recovers (`push-timeout`, `pending-writes`) — but the final position does reach the cloud | phone log `sync.recover` ×3 |
| 03:52:30 | Phone | App reboots. By 03:53:51 switch to Paath 1 and 03:54:00 Play is back at **229s (the start line)** — progress already gone *on the phone*, via the same boot/view-restore landing flaw, before the desktop is involved. No push follows in the log, so the cloud still holds 200/9 | phone log `app.boot` 03:52:30, `play ang 196 at 229`, `pause at 232` |
| (sleep) | — | He sleeps. Devices idle. Cloud truth: **200/9** (ਜੀਵਨਪਦਵੀ; ਹਰਿ ਕੇ ਦਾਸ ॥, first line of the shabad headed at 200/8) | — |
| Nov 29 14:12:39 | Desktop | Boot. Listener delivers the cloud record: `sync.recv ctx:p1 item 200 idx 9` → `sync.apply.live 200/9`. The Paath record, live focus and derived place are updated — but the **view stays on Ang 196** (apply never yanks the view, by design). He sees Thaati, where he started | desktop log 14:12:39 |
| 14:14:21 | Desktop | He refreshes. The old page's pagehide save overwrites `last-v1` with the **view** place (Ang 196, crosshair line idx 39 — one line past Thaati) | inferred from code (`pagehide → savePlace`) + outcome; this write was unlogged at the time |
| 14:14:22 | Desktop | New boot restores that view place; render's landing gate computes "no head on this item" (head is on Ang 200) and lets `writeFocus(196, 39)` through — **the viewed line is promoted to head**. Hydration snapshot carries the same server stamp already in `seen[]` from 14:12, so the cloud record is skipped, cannot heal the local clobber, and `pushNow` pushes 196/39 over 200/9 | desktop log `app.boot` 14:14:21, `sync.push ctx:p1` 14:14:22, **no** `sync.recv` in that boot |
| 14:15:23 | Phone | Receives and applies the clobber: `sync.recv ctx:p1 196/39` → `sync.apply.live`. 200/9 is now destroyed on every device and in the cloud | phone log 14:15:23 |

Root causes, in causal order: (a) render/landing code had write access to the head and a gate that treated "head on a different item" as "no head"; (b) the head existed in three stores (focus key, ctx snapshot, place key's line) that could diverge; (c) `seen[]` doubled as pull cursor and win/lose judge, so an already-seen record could not heal; (d) undo stacks were in-memory only and landings never recorded an entry, so there was no way back.

The shipped critical fix (2ac3d17) closes (a) at the gate, adds a scoped heal for (c), wires `syncMute`, reconciles (b) by timestamp on the push path, gates head pushes behind a settled pull, and persists jump stacks. Those are patches on the current structure. This document designs the structure that makes the class impossible.

---

## 2. Writer audit — every current writer of head/focus/ctx/place state

Verdicts are for the code *after* 2ac3d17. "Unsafe (structural)" = individually patched, but the architecture still permits the class; it is a rewrite input, not another patch.

| # | Writer | Writes | Verdict | Reason (one line) |
|---|---|---|---|---|
| 1 | `render()` pendingRestore landing gate | focus via `writeFocus` | **Unsafe (structural)** | Presentation code can write the head at all; F1 fixed the condition, but the door exists and every future landing variant must re-remember to guard it. |
| 2 | `loadAng` completion, `pendingFreeLand` path | focus = new Ang line 0 | Safe now, fragile | Legit only for deliberate `userLoadAng`; F6 made the flag consumed at `loadAng` entry, but intent is still carried by a mutable global flag across an async load. |
| 3 | `loadBani` seeding | Bani slot `glf`, `detourGlf` | Safe | Existing Bani head always wins; seeds only when the Bani has no head (place-derived, else first line). |
| 4 | `saveFocus` (300ms follow interval, pause handler, `savePlace` while playing) | focus via `writeFocus` | Safe | Line derives from `audio.currentTime` over the audio item's slice (`currentLineEl`), never from the view/crosshair. |
| 5 | `saveFocusLine` callers (double-tap, `gotoLineIdx`, `landJumpFocus`, triple-tap preview) | focus | Safe | All are deliberate transports — legitimate head-sets by definition. |
| 6 | `writeFocus` itself | focus key + detour/Bani slot + `syncDirty` | **Unsafe (structural)** | The de-facto choke point, but it is a *router*, not a *guard*: it routes by the global `detour` flag at call time, takes no reason, archives no displaced head, and any caller in any state can invoke it. |
| 7 | `applyCtxRecord` (remote apply) | ctx snapshot; focus+last only if current, not detour, not playing | **Unsafe (structural)** | Correct Kindle behaviour, but it creates two divergent head stores; F4 reconciles them at push time by `glf.ts` — a repair, not a single source of truth. |
| 8 | `deriveCtx` | (reads) the record that will be pushed | **Unsafe (structural)** | "What is the head?" is answered by reconciling two stores at push time; any third store or missed case reopens the clobber. |
| 9 | `snapshotCurrentPaath` + callers (`enterFree`, `switchPaath`, `loadBani`) | ctx snapshot from live `glf` | Safe now, fragile | Safe only because callers invoke it before the world flips and it early-returns in detour — an ordering convention held in comments, not enforced. |
| 10 | `switchPaath` / boot chain / `reenterWorld` installs | focus + last from target ctx | Safe | Installs the target section's own snapshot — a world switch, not a head move; same-id divergence is F4's concern (#8). |
| 11 | `savePlace` (scroll settle, visibility, pagehide) | `last-v1` / detour place (view) | **Unsafe (structural)** | A *view* writer whose record shares shape and keys-adjacency with head state; its pagehide write is what armed the incident, and `placeFromFocus` places masquerade as `src:"view"`, blurring view/head at the storage layer. |
| 12 | `assignFocusToPaath` | focus+last (current Paath) or `writeCtx` (other) | Safe | Legitimate head-set; writes exactly one world's record. (In the rewrite it must go through `setHead` like everything else.) |
| 13 | Migration writers (legacy Default fold, place→head scrub) | ctx | Safe | One-time, and the scrub converts only when the snapshot has no head. Deleted in the rewrite after migration runs once (see §4.7). |
| 14 | `handleDoc` own-echo / already-seen paths | `seen[]`, `sent[]` baselines | **Unsafe (structural)** | One map (`seen[]`) is both pull cursor and win judge; F2's heal is scoped to the first post-gate delivery because unscoped healing creates a new loss path — the scoping itself is evidence the two jobs must be split (§3). |
| 15 | `regate()` watchdog | `hydrated` (push gate) | **Unsafe (structural)** | A timer could re-authorise head writes without any server contact; F5 split head records behind `pullSettled`, leaving two flags where the design needs one rule: *no pull, no head push, ever.* |
| 16 | Presence writes (`presWrite`, `stopPaathSync`) | `pres_*`, `stop_*` doc fields | Safe | Presence/commands only; never head data. They do re-deliver the doc, which is why #14's heal had to be scoped. |
| 17 | Jump stacks (`noteJump`, undo/redo) | in-memory (pre-fix) → `jumps-v1` (post-fix) | Safe now, incomplete | Persisted per context by the fix, but entries are recorded only for explicit jumps — a remote apply or any system move still displaces a head with no archive (owner's undo invariant, §4.4). |
| 18 | Direct `lsSet(FOCUS_KEY/LAST_KEY)` writes (apply, switch, reenter, boot) | focus/last keys | **Unsafe (structural)** | At least five sites write the head's storage directly, bypassing even `writeFocus`; no single place can enforce logging, journaling, or undo archiving. |

Summary: 7 of 18 writers are structural risks. Every one of them exists because the head has **many doors and three homes**. The rewrite removes doors and homes, not conditions.

---

## 3. Readest gap analysis

Readest (open-source reader, Supabase sync) — behaviour grounded in its published sync schema (GitHub wiki, "Supabase Tables Schema for Sync API") and this project's source-level protocol study of 2025-11-25 (notes in project memory; the wiki confirms the schema half: one row per book in `books` with a `progress` field, per-book state in `book_configs` with `location`/`progress`/`updated_at`, soft-delete via `deleted_at`, self-only row-level security).

| # | Readest invariant | How Readest does it | Where the Reader stands today |
|---|---|---|---|
| R1 | **One progress record per book, one writer** | Progress lives in exactly one row per (user, book); it is written only when the reading position changes, by the reading-position code path | Violated. Per-Paath record exists (`rec_ctx_<id>`), but the head is also in `focus-v1` and derivable from `last-v1`; §2 counts 18 writers, 5 writing storage directly. Banis and free reading have no sync record at all (slots inside the local-only detour store). |
| R2 | **Pull-on-open is gated: no push until the first pull for that book succeeds** | Pull is attempted on open (retries ~1.5s/4s/10s); pushes for that book stay locked until it lands — the main anti-clobber device | Partially implemented, twice bypassed. Sync4 added the hydration gate and F5 added `pullSettled` for ctx records, but the gate is per-*document*, not per-record, and a watchdog historically reopened it; the incident's clobber push happened ~1s after boot because local state, not the gate, was wrong. The rewrite keeps the gate and removes the watchdog exception for heads entirely (§4.5). |
| R3 | **Pull cursor is server-stamped and split from the win/lose rule** | `synced_at` is stamped by the server (DB `now()`), deliberately separate from the client-clock `updated_at` that decides wins; conflating them was Readest's own bug #4678 | Violated. `seen[]` (server stamps) both cursors deliveries *and* decides applicability; F2's heal is a scoped exception bolted onto the conflation. Rewrite splits them (§4.5): server stamp = transport cursor only; activity timestamp inside the record = win rule only. |
| R4 | **Receiver applies progress by position; a newer timestamp with an earlier position never drags the reader back** | Apply compares positions (CFI/fraction); a record applies only if ahead of local (beyond a small epsilon), per book | Different model, deliberately. The owner's rule is last-activity-wins per section (an undo or a re-read is a newer write, not a stale one), applied *in place* without moving the view (Kindle rule). The rewrite keeps owner semantics but borrows R4's discipline: applies are decided by one comparison in one place (activity ts), never by delivery bookkeeping. |
| R5 | **Server merge returns the authoritative record to the loser in the same round** | Push responses carry merged rows back; the losing pusher converges immediately | Absent — Firestore gives no merge response. The rewrite approximates it: every push is followed by the listener's authoritative snapshot, and a device whose record loses the activity comparison applies the winner and journals it in that same snapshot handling (§4.5, step R3). Convergence is eventual (one snapshot round), not immediate; stated as an accepted platform limitation. |
| R6 | **Pulls are idempotent and overlap-safe** | Pull cursor rewound ~1 day; re-applying the same state is a no-op | Partially present. Applies are canon-guarded (unchanged record = no-op push), but re-delivery handling needed the F2 heal scope to avoid a new loss path. In the rewrite, apply is a pure function of (local record, remote record) → winner, so any delivery, any number of times, converges to the same state (§4.5). |
| R7 | **Cache/build discipline: a device cannot quietly run yesterday's code or yesterday's data** | Service worker `skipWaiting`/`clients.claim`; sync API `Cache-Control: no-store` | Partially present. The Reader has a build token + self-fetch check that *nags* but never forces; Firestore cache deliveries are correctly ignored pre-hydration. The rewrite keeps the token check and adds: journal + section records are versioned (`v:2`) and a build that sees a newer `v` than it understands refuses to push heads (read-only sync) rather than mangle them. |

Net: the Reader adopted Readest's *vocabulary* (gates, stamps, LWW) while violating its *structure* (one record, one writer, split clocks). The rewrite is primarily R1 + R3 made real; R2, R5, R6, R7 follow from them.

---

## 4. The new design

### 4.0 Shape in one paragraph

Four modules replace the current tangle, all inside the existing sync closure region of `index.html`: **SectionStore** (the only owner of per-section head records, in memory + one localStorage key), **HeadWriter** (the only function that can change a head: `setHead`), **Journal** (per-section activity history, on-device, the recovery source), and **SyncEngine** (pull-gated Firestore sync of section records + list + settings, deciding wins by activity time). Everything else — render, landing, audio, switching — *reads* heads through SectionStore and *requests* changes through `setHead` with a reason, or does not change them at all. View state is a separate store with separate keys and no path into SectionStore.

### 4.1 Data model

**Section.** A section id is one string, used identically in memory, localStorage, journal, undo, logs, and Firestore field names:

- `paath:<paathId>` — e.g. `paath:p1` (each Sehaj Paath)
- `bani:<baniId>` — e.g. `bani:sukhmani` (each Bani, incl. its place in the Nitnem chain stream; the chain is a view, sections are per-Bani)
- `free` — free (Default) reading's Ang reading. (Deliberate change from sync4 doctrine, per the owner's 2026-11-29 model: free reading's *head* (last-active line) syncs like every section; free reading's *view place* stays per-device, §4.2.)

**Section head record** — the single source of truth for "where this section was last read". Stored in SectionStore; this exact shape is also the synced payload.

```js
{
  v: 2,
  item: 200,          // Ang number (mode "ang") or Bani id (mode "bani")
  mode: "ang",        // "ang" | "bani"
  idx: 9,             // line index within item, 0-based
  start: 56.2,        // audio start (s) of that line, for seek/preview; advisory only
  pv: "ਜੀਵਨਪਦਵੀ; ਹਰਿ ਕੇ ਦਾਸ …",  // preview text; advisory only, never compared
  actTs: 1764474420000, // ACTIVITY time: when this line was actually read (client ms)
  dev: "dmp3…",       // device id (CID) of the device where the activity happened
  reason: "follow"    // the setHead reason that produced this record
}
```

Win/lose compares **only** `(actTs, dev)` (dev as tie-break). `start`/`pv` are payload, never decision inputs. A section with no record has never been read; its landing line is line 0 (§4.6).

**Local storage (new keys, all under one prefix):**

| Key | Contents |
|---|---|
| `gurbani-reader:v2-sections` | `{ [sectionId]: headRecord }` — SectionStore's persisted form. One key, one writer (SectionStore). |
| `gurbani-reader:v2-journal` | Journal (§4.3). |
| `gurbani-reader:v2-jumps` | Undo/redo stacks (§4.4). |
| `gurbani-reader:v2-view` | View record (§4.2). |
| `gurbani-reader:v2-sync` | Sync meta: per-record last-seen server stamp (transport cursor), sent canon per record, account owner uid, CID, world-claim flag. (Successor of today's sync meta; the *only* sync bookkeeping.) |
| `gurbani-reader:v2-recent` | Last active section pointer: `{ section, actTs }` — "which section was read most recently on this device", for boot world selection. Written only by `setHead` and section switches. |

Settings keys, Paath list key, presence, and the app log are unchanged in shape (settings/list still sync as today).

### 4.2 View record — separate, and it can never become a head

```js
// v2-view, per world-context the device happens to be displaying
{ world: "paath"|"free", section: "paath:p1", item: 196, idx: 39, y: 1234, t: 236.7, ts: … }
```

The view record answers "what is on screen" for view restoration only. It is written by scroll/place saves (today's `savePlace`), read by boot/refresh restore, and **no code path copies any field of it into a head record**. Head-derived display data flows the other way only: when a section is entered, the view is *initialised from* the head (§4.6). `placeFromFocus` and the `src:"view"` masquerade are deleted.

### 4.3 Journal — history-based recovery

Per section, an append-only list of genuine head events, on-device only, never synced as a journal (its *effect* syncs via recovery, §4.5):

```js
{ [sectionId]: [ { item, mode, idx, actTs, dev, reason, origin } … ] }
```

- `origin: "local"` for this device's genuine activity; `origin: "remote"` for heads adopted from the cloud (actTs/dev copied from the incoming record — they describe the *original* activity, not the adoption).
- Genuine reasons only: `follow`, `tap`, `assign`, `nav`. Landing, view, apply, seed, undo/redo never create journal entries (undo/redo move the head but are not new reading activity; they are journaled as nothing — the head they restore already has its original actTs, §4.4).
- **Bounds:** per section keep the newest 50 entries **and always the maximum-actTs entry** (it is the recovery value; pruning may never remove it). Global cap 400 entries, oldest-first eviction across sections except each section's max entry. Expected size: ≤ ~60 KB worst case, typically < 10 KB.
- The journal's per-section max-actTs entry is called the section's **journal best**. It is the device's historic picture of that section, and it survives every local accident (clobber, bad apply, storage of the live record) because nothing except genuine activity and adoption writes it.

### 4.4 Undo/redo stacks

Per context (= section id, plus `free`), persisted in `v2-jumps`, never synced:

```js
{ [sectionId]: { u: [headRecord…], r: [headRecord…] } }   // cap 3 each (owner rule)
```

Archiving is not a caller responsibility: `setHead` itself pushes the displaced head onto `u` before replacing it, for **every** reason except `undo`/`redo` (which move entries between `u` and `r` instead). A new genuine-activity `setHead` clears `r`. Visibility rule unchanged: undo/redo buttons show only with the Recenter island.

### 4.5 `setHead` — the only door

```js
setHead(sectionId, line, reason) -> boolean   // line: {mode, item, idx, start?, pv?}
```

Allowed reasons (closed enum; anything else throws in dev builds and no-ops + logs in production):

| Reason | Who may call | Meaning |
|---|---|---|
| `follow` | follow-along tick, pause save | audio reached this line |
| `tap` | double-tap / tap-to-play, shabad skip, preview-play | user deliberately played from this line |
| `assign` | assign-to-Paath, Paath popup set-this-pankti | user explicitly set a section to this line |
| `nav` | `userLoadAng`/deliberate Ang steppers, Bani open with no head | deliberate navigation; landing on a *new* item sets line 0 (owner rule) |
| `seed` | first-ever entry to a section with no head | sets the section's first head (line 0, or a targeted arrival's line) |
| `jump` | Recenter | return to the current head — normally a no-op on the record; exists so the move is logged/archived consistently |
| `undo` / `redo` | jump-history buttons | restore an archived head (keeps its original actTs) |
| `remote` | SyncEngine apply + recovery | **internal only** — not callable from UI code; applies a winning remote/recovered record |

Atomically (one synchronous sequence, no awaits), `setHead`:

1. Reads the current head from SectionStore. If the new line equals it (mode/item/idx), returns without writing (confirm-only landings land here and die).
2. Archives the displaced head onto the section's undo stack (§4.4), unless reason is `undo`/`redo`.
3. Builds the record: `actTs` = for genuine reasons, `max(Date.now(), current.actTs + 1)` (per-section monotonic guard against clock steps); for `undo`/`redo`/`remote`, the archived/incoming record's own `actTs` and `dev` are preserved.
4. Writes SectionStore (memory + `v2-sections`), updates `v2-recent` if this is now the newest activity.
5. Appends a journal entry if the reason is genuine or origin is remote (§4.3).
6. Emits the `head.move` log event (from → to, section, reason).
7. Marks the section dirty for SyncEngine (single `reader-dirty` style signal, per-section).

There is no second function that writes a head. `writeFocus`, `writeCtx`, `snapshotCurrentPaath`, and every direct `lsSet(FOCUS_KEY/…)` site are deleted; callers migrate to `setHead` or to view-only writes. Render/landing code receives heads via `SectionStore.get(sectionId)` and has no import path to `setHead`'s genuine reasons — enforced by code organisation (landing code lives outside the HeadWriter module scope and is passed a read-only store view) and by the audit test in §6.

### 4.6 SyncEngine

Transport stays Firestore, same doc (`progress/{uid}`), new field namespace (§4.7). One listener, one push path, as today — what changes is the decision logic.

**Fields per section record:** `sec_<enc>` = JSON of the head record; `sec_<enc>_at` = server timestamp; `sec_<enc>_by` = writer CID. (`enc`: `paath_p1`, `bani_sukhmani`, `free`, … — section id with `:` → `_`.)

**Two clocks, kept apart (R3):**
- *Transport cursor*: `sec_<enc>_at` (server stamp) + `v2-sync.seen[section]` — used **only** to recognise deliveries ("have I processed this snapshot value?") and to suppress echo loops.
- *Win rule*: the record's own `actTs` (activity time) — used **only** to decide whose head is true. Server/write time never decides a win. This is the owner's recovery rule and the direct negation of the incident, where a later *write* (14:14) beat earlier *reading* (03:50).

**Pull gate (R2), no exceptions for heads:** after boot, wake (`regate`), reconnect, or sign-in, section records are **push-locked** until the first non-cache snapshot (listener) or a one-shot server `get()` *settles successfully*. There is **no watchdog unlock for section records** — a device that cannot reach the server simply does not push heads; it reads, journals, and queues locally (§4.7). Settings and the Paath list keep today's watchdog behaviour (they cannot destroy a journey). The gate is per-engine, not per-record, because the doc is one snapshot — the first settled pull delivers every section at once.

**Apply = a pure comparison (R6).** For each section, on every settled snapshot:

```
winner(local, remote):
  if remote is null -> local
  if local is null -> remote
  else higher actTs wins; tie -> higher dev (string compare) wins; still equal -> identical, no-op
```

If remote wins and differs from local: `setHead(section, remoteLine, "remote")` (archives displaced head, journals with origin remote, does **not** mark dirty — the winner is already the cloud value; the sent-canon is set to the winner so the next push is a no-op for that section). If local wins: mark dirty (the push that follows is the convergence, R5-approximated).

**Coming-online recovery sequence** (boot / wake / reconnect / sign-in — one code path, `reconcile()`):

- R1. Lock head pushes. Pull (listener's first non-cache snapshot, or one-shot `get()` with the existing retry ladder).
- R2. For every section: compute `candidate = winner(localRecord, journalBest(section))`. If the journal best beats the live local record (a local accident the journal survived), restore it via `setHead(…, "remote")` with its original actTs — local self-repair before any network decision.
- R3. Apply the snapshot per section via the pure comparison (above), against the R2-repaired local state. Remote winners are applied + journaled (origin remote).
- R4. Unlock head pushes; push every section whose local winner differs from the cloud's record. This is the recovery publish: a device whose journal holds genuine activity newer than the cloud (e.g. the phone's 200/9 vs a clobbered 196/39) repairs the cloud here, automatically, wherever it comes online.
- R5. Log `sync.reconcile {sections, healed:[…], adopted:[…], published:[…]}` (§4.8).

**Push:** as today — one write in flight, coalesced, per-section sent-canon guard so unchanged sections are not rewritten; a push carries only sections whose canon differs from the last-sent canon. Push failure → existing recovery (transport restart) + retry; the dirty set is never cleared by a failed push.

**Presence/stop** fields are untouched and remain outside the record engine (they may re-deliver the doc; apply is idempotent, so that is now harmless by construction).

### 4.7 Connection loss behaviour

- Offline (or gated): reading works fully. `setHead` writes SectionStore + journal + undo locally and accumulates a per-section dirty set. Nothing is lost on tab close: all of it is in localStorage at the moment of the activity, not at push time.
- Firestore offline persistence stays enabled; its pending-write queue is a transport detail, not the source of truth — the dirty set in `v2-sync` is.
- On reconnect: `reconcile()` (§4.6) runs. Because wins are by activity time, a device that was offline for days publishes exactly the sections where it holds the newest genuine activity and adopts the rest — the owner's "historic picture" rule, mechanically.
- Simultaneous genuine reading on two offline devices: both journal honestly; the later activity wins per section when both are online; the loser's displaced head is in its undo stack and its journal — recoverable by hand, never silently erased from history.

### 4.8 Boot / refresh landing rule

Boot (and every section entry) resolves in this order:

1. Determine the current section: `v2-recent`'s section if it exists, else the device's remembered world/mode (as today's mode key), else free reading.
2. **View** is restored from `v2-view` if it belongs to that section (the screen may reopen where the eyes were).
3. **Head** is `SectionStore.get(section)` — nothing at boot writes it. If the section has a head, Recenter/audio park at the head's line; the view restore never touches it (the incident's step 14:14:21→22 is impossible: there is no landing write to guard).
4. If the section has **no** head: entering it seeds line 0 via `setHead(section, line0, "seed")` — the only first-line case besides `nav`.
5. Deliberate navigation to a different Ang (`nav`): that Ang becomes the section's current item with head = its line 0 (owner rule), archived + journaled like any genuine move. Navigating *back* to an Ang the section has read before does not reset anything — the head is per-section, and re-entering the section lands on its last-active line; `nav` line-0 applies only to the deliberate steppers/pill/switcher landing gesture as today, which is a user instruction, not a restore.

Sync applies never move the view (Kindle rule, unchanged); they update the head, the Library preview, and re-ask the Recenter verdict (unchanged behaviour, now via SectionStore subscription).

### 4.9 Logging design

The Nov 29 logging pass stays as the base; the rewrite keeps its format (session id + full date per line, 1200-entry ring) and re-points its events at the new modules. Every event below exists because a past incident needed it and didn't have it:

| Event | Payload | Why it earns its place |
|---|---|---|
| `app.boot` / `app.build` | sid, build token | Separates sessions; proves which code a device ran (stale-build incidents). |
| `boot.restore` | section, view item/idx, head item/idx | The 14:12/14:14 confusion (view vs head) must be one log line, not a reconstruction. |
| `head.move` | section, reason, from, to, actTs | The single audit trail for the only state that matters; because all moves pass `setHead`, this log is *complete by construction*. Follow moves coalesced ≤1/5s per section + forced final on pause/hide. |
| `sync.push` / `sync.push.fail` | per-section heads {item, idx, actTs}, ms, error code | Pushes previously logged record names only — the incident's sent values had to be inferred from the other device. |
| `sync.apply` / `sync.keep` | section, winner (local/remote), both actTs | Replaces `sync.recv`+`sync.skip` guesswork: every snapshot decision, either way, one line. |
| `sync.reconcile` | healed/adopted/published sections | Recovery is a headline feature (§4.6); it must be visible when it fires. |
| `sync.gate` | lock/unlock + why (boot/wake/snapshot/get-failed) | The gate decided this incident; its state transitions are evidence. No watchdog unlock exists for heads, so no event is needed for it. |
| `sync.recover` / `sync.pending.clear` | attempt, why, pending ms | Transport wedges (03:49) are recurring; duration + outcome separate "slow" from "stuck". |
| `net.online/offline`, `app.visibility` | — | Sleep/wake/offline context for every other event's timing. |
| `place.save` | via, world, view item/idx | View writes are now provably view-only; this log is the proof, and it was the unlogged write that armed the incident. |
| `section.switch` | from/to, both heads | Section boundaries are where wrong-world writes happened historically. |
| `undo.archive` / `undo.use` | section, archived head, stack depth | The undo invariant is a promise; this shows it being kept. |
| `store.read/write` (errors only) | key, message | Storage failures on head paths were silently swallowed for months. |
| `pres.write` (changes only), `stop.sent/recv` | as today | Presence/stop are user-facing session features; change-only logging keeps the ring for the events above. |

Non-goals: no per-scroll, per-tick, or per-render logging; no logging of settings values beyond changes already logged today.

### 4.10 Migration

**Local (runs once, on first boot of the new build; guarded by `v2-sections` absence + a `v2-migrated` flag in `v2-sync`):**

| From (current) | To |
|---|---|
| `ctx-<id>` snapshots (`{glf}`) | `paath:<id>` section records (`glf.ts` → `actTs`, `glf` dev unknown → this device's CID, reason `"remote"` origin journal entry seeded from it) |
| `focus-v1` (`glf`, current Paath or free-Ang head) | Reconciled per section by actTs against the ctx-derived record (the F4 rule, applied once, here): the winner becomes the section record; the loser is journaled (it is history, not trash) |
| detour store Bani slots (`detour-v1.banis[id].glf`) | `bani:<id>` section records (+ journal seed) |
| detour store free-Ang `glf` | `free` section record (+ journal seed) |
| `last-v1` / detour `place` | `v2-view` (view only; its `fl` is *not* imported into any head) |
| `recent-v1` | `v2-recent` (section mapping: paath id / bani id / free) |
| `jumps-v1` | `v2-jumps` (same shape, keys re-mapped to section ids) |
| Legacy keys | Left in place for one release (rollback safety), ignored by new code; deleted by the *next* build's migration. Account-parked datasets (`acct` stashes) are migrated per-dataset on first entry to that dataset, same mapping. |

**Cloud:** new fields `sec_<enc>` (+`_at`/`_by`) are written alongside existing `rec_ctx_<id>` for one release; the new engine reads `sec_*` preferring it, falling back to `rec_ctx_<id>` (converted on the fly: `glf.ts`→`actTs`) so a not-yet-updated device and an updated one converge instead of forking. Old fields stop being written in the following release; `rec_paaths`/`rec_settings` are unchanged. A device on the old build will keep writing `rec_ctx_*` — the new build treats a *newer-actTs* `rec_ctx_*` delivery as a remote candidate for that Paath section, so mixed-version operation degrades to correct behaviour for Paaths and to no-sync (not wrong-sync) for Bani/free heads.

**Seeding actTs honesty:** migrated records carry their original `glf.ts` as actTs. Where `glf.ts` is absent/0, actTs = migration time and dev = this device — marked reason `"seed"`; such a record loses to any genuine record from another device, which is the safe direction.

---

## 5. Invariants — and what enforces each, by construction

| # | Invariant | Enforced by |
|---|---|---|
| I1 | A head changes only through `setHead`, with a reason from the closed enum | `setHead` is the only function with a reference to SectionStore's writer; all current direct writers (§2 #1, #6, #18) are deleted, and landing/render code is given a read-only store view. Verified by the §6 audit check, maintained by code structure. |
| I2 | View state can never become head state | Separate stores, separate keys, no copy path; boot/entry initialises view *from* head, never the reverse (§4.2, §4.8). |
| I3 | Per section, exactly one head record exists, in exactly one store | SectionStore owns `v2-sections`; ctx/focus/detour head copies are deleted at migration. "What is the head?" has one implementation: `SectionStore.get`. |
| I4 | Wins are decided by activity time, never by write/server time | The win comparison (§4.6) reads only record fields (`actTs`, `dev`); server stamps live in `v2-sync` as transport cursor and are not passed to the comparison. |
| I5 | No head push before the first settled pull after boot/wake/reconnect/sign-in; no timer can lift this | The push path checks one boolean set only by settled-pull code; the watchdog code path does not reference it (F5's two-flag split collapses to this single rule for heads). |
| I6 | Any device's genuine newest activity can repair the cloud, from anywhere, whenever it comes online | Journal (§4.3) is written at activity time, on-device, independent of connectivity; `reconcile()` R2+R4 republishes journal-best winners after every settled pull. |
| I7 | Every head displacement is undoable (cap 3, on-device, persisted) | Archiving is step 2 inside `setHead` itself — a caller cannot forget it; stacks persist in `v2-jumps` across refresh/restart. |
| I8 | Refresh/reopen lands on the section's last-active line; line 0 only for a never-read section or deliberate nav | Boot path (§4.8) reads the head and writes nothing; the only line-0 writes are `seed` (no head exists) and `nav` (explicit gesture). |
| I9 | Applying remote state never moves the view, closes a surface, or reloads | Apply touches SectionStore + lists + Recenter verdict only (unchanged Kindle rule); it has no reference to view/render state. |
| I10 | Every head move, sync decision, and recovery action is reconstructable from the exported log alone | `setHead` and SyncEngine emit their events inside the same functions that perform the actions (§4.9) — logging cannot be bypassed without bypassing the action itself. |
| I11 | Offline reading loses nothing | `setHead` persists record + journal + dirty flag synchronously at activity time; push is a downstream copy, never the first durable write. |
| I12 | A build that meets state newer than it understands goes read-only, never destructive | `v` field on every record (§4.1, R7); SyncEngine refuses head pushes when it sees a higher `v`. |

---

## 6. Implementation plan

**Replace (inside `index.html`):**
- The sync closure's record engine: `deriveCtx`, `localRecord`, `canonRec`, `handleDoc` decision paths, `pushNow` record selection, `regate` gate, `applyCtxRecord`, `applyRecord` — replaced by SectionStore + HeadWriter + SyncEngine (~the region from `/* ---------- records` to the end of `handleDoc`, plus `regate`).
- Head writers everywhere: `writeFocus`, `writeCtx`, `snapshotCurrentPaath`, `placeFromFocus`, direct focus/last installs in `switchPaath`, boot chain, `reenterWorld` — replaced by `setHead` calls (genuine callers) or view-only writes (place saves).
- Boot chain's head handling: read SectionStore; keep the world/mode decision logic, delete its focus/last re-derivation.
- Jump stacks: keep the persisted `jumps-v1` work from 2ac3d17, re-key to section ids, move archiving into `setHead`.
- Logging: keep the Nov 29 pass; re-point `head.move` to `setHead`, add `sync.apply/keep`, `sync.reconcile`, `undo.archive` (§4.9).

**Untouched:** all rendering/layout, audio engine (WebAudio + fallback), follow-along timing, Bani/Ang data pipelines, search/voice search, presence/stop (fields + UI), settings sync semantics, Paath list management UI, account dataset parking (it parks the new keys by the same mechanism — dataset key list updated), build-token freshness check.

**Order of work:**
1. SectionStore + HeadWriter + Journal + undo-in-`setHead`, with migration (§4.10), behind the existing sync (records still pushed in the old `rec_ctx_*` shape, derived *from* SectionStore). Ship internally; this step alone removes §2's structural writers.
2. SyncEngine: split clocks, pure-comparison apply, pull gate without head watchdog, `reconcile()` recovery, `sec_*` fields dual-written.
3. Logging re-point + new events.
4. Old-shape dual-write removed (next release), legacy local keys deleted (next release).

**Risks:**
- *Clock skew on actTs* (two devices, one clock minutes off): the fast clock's device wins sections it read "later" only in its own clock's opinion. Mitigations: per-section monotonic guard (§4.5 step 3), same-user devices in practice share network time, and the loser's head survives in journal + undo. Accepted, documented — the alternative (server time) is the incident's rule and is rejected.
- *Migration edge cases* (parked datasets, legacy Default fold remnants): migration is per-dataset, idempotent, and leaves legacy keys intact for one release; a failed migration must fall back to today's records, never to empty state — empty is the one unrecoverable answer.
- *Firestore quota*: dual-write for one release roughly doubles record writes for Paath sections only; follow-along push cadence is unchanged (canon guard), and free/Bani heads are new but low-frequency (Bani/free heads move at reading pace, same as Paaths).
- *Mixed builds*: handled in §4.10; the dangerous direction (old build clobbering new) is mitigated because the old build's gate fix (2ac3d17) is already live.

**Lean verification (incident replays, not a new suite empire):** the existing Playwright suites (`test_sync4.py`, `test_sync.py`, `test_modes.py`, `test_fixes.py`) must pass unchanged in behaviour, plus five scripted replays against the stub Firestore:
1. **Last night's clobber**: apply 200/9 while view sits on 196 → pagehide → reload with view place on 196/39 → assert head is 200/9 locally, and no pushed payload ever contains 196/39 as a head.
2. **Phone 03:52 reboot**: progress a head, reboot mid-session with a stale view place → head unchanged after boot, Recenter offers the true head.
3. **Sleep/wake stale push**: wake with `get()` hanging forever → assert zero head pushes; then let the pull settle with a newer cloud record → local adopts it, no stale push precedes the adopt.
4. **Offline-then-online recovery**: device A offline reads to a new head; cloud is overwritten by a bogus newer-write/older-activity record; A comes online → cloud repaired to A's head; device B online adopts it.
5. **Account switch**: switch A→B→A with divergent heads per section → each account's sections, journals, and undo stacks intact and unmixed; guest dataset likewise.
Plus one structural check (grep-level, in CI terms): no function outside HeadWriter/SectionStore references the section-store key or assigns a head record — I1 enforced mechanically, not by memory.
