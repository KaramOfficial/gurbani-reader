# Audit — what 7e1d38c already has (2026-12-01)

Baseline: `7e1d38c` (2026-11-28 06:37 UTC, "Night mode: one notch darker
again"), served verbatim by main `b5ab573`. Owner phone-verified NO
STUTTER on this build. Scroll profile (the invariant every branch must
keep): **3** `window.addEventListener("scroll", …)` listeners, **26**
`getBoundingClientRect` sites, `updateRecenter()` = `paintBrandSub()`
only, **no** `paintNightFalloff`, **no** `viewMark`.

Method: `git merge-base --is-ancestor <commit> 7e1d38c` for lineage,
plus grep/code read of `7e1d38c:index.html` for each symbol.

## a. Detailed logging

| Piece | In 7e1d38c? | Evidence / introducing commit |
|---|---|---|
| Structured app log `rlog(lv, ev, d)` + bounded ring (300, localStorage `log-v1`) + Menu log overlay with Copy/Clear | **YES** | "app log (owner, Nov 26)" block; commits b433b8e (structured app log, Nov 26) line. 44 `rlog(` sites incl. play/pause, paath.assign/switch, jump.land, pres.write, stop.sent/received |
| Sync errors named with Firebase code in the Account note + `sync.error` log with `{tag, code}` | **YES** | 5d2ed94 (Nov 25, ancestor) — `syncErr()` logs `sync.error {tag, code}`; `failNote()` shows the code |
| Log **Download** button (dated .txt) | **NO** | 12a3311 (Nov 29) — not an ancestor |
| Recenter-click + Bani-seed diagnostic logging | **NO** | bb7b9b6 (Nov 29) — `recenter.click`, `bani.seed` absent (0 hits) |
| Log ring append-merge save (multi-tab/tab-clobber safe) + shed log | **NO** | a9eb86c / v3.1 log ring core (Nov 29–30) — base `rlogSave()` overwrites the ring with the in-memory buffer only |
| Share-safe log tier (redacted export for sharing) | **NO** | 5ead6f2 (Nov 30, v4 row 94) — no redaction path in base; `sync.recv` logs carry the writer device id (`by`) raw |
| UTC/dated log export text | **PARTIAL** | base `logText()` = local HH:MM:SS only, no date; v3.2 (0450758) moved export to UTC |

**Port (logging branch):** Download button (12a3311 verbatim), `recenter.click` +
`bani.seed` (bb7b9b6 verbatim), append-merge `rlogSave()`, share-safe copy
(entry-level redaction of device-id fields), dated log lines.

## b. Search + landing updates

| Piece | In 7e1d38c? | Evidence / introducing commit |
|---|---|---|
| Pankti Search popup (SGGS), vendored matcher 20251125-2, `?ang=&line=` detour landing | **YES** | 5035761/3042064 (Nov 25, ancestors) |
| Search landing cannot erase a Bani's place — detour-store writer preserves untouched slots, `writeFreeAngSlot`, outgoing force-save on section switches, landing gate answers to `effFocus()` | **NO** | c7389f6 (Nov 29) — base `writeDetourStore()` replaces the whole record; both search landings (`openHit`, `?ang=` boot) build a fresh `{place, glf}` object, erasing `banis{}` + `lastFree` |
| Active-section routing — a Bani place is routed by the pankti on screen (chain stream) | **NO** | c7cac37 (Nov 29) — base `savePlace()` routes by `state.id` (the audio's Bani) only |
| Ang 200/9 landing gate + already-seen heal + syncMute logging pass | **PARTIAL** | 2ac3d17 (Nov 29) not an ancestor. Base has `syncMute` (3 hits, from the Nov 27/28 sync4 work) but no landing gate, no `alreadySeen`, no heal in `handleDoc` |
| One landing law (landings are confirms, `setHead` unreachable from boot/restore/render) | **NO — not portable as-is** | 6995977 (v3.1.2) is built on the v3 ReaderStore (`setHead` does not exist in this shell — 0 hits). The *rule* is ported in the c7389f6 form (landing gate via `effFocus()`), which is this shell's own mechanism for the same law |
| All-Banis search (hits carry `{ang, bani}`, Bani hits land in the Bani's own slot, `?bani=&line=` boot link) | **NO** | 309c2e9 / 3321595 (Nov 30) — base matcher results carry no `bani` field; base boot parses only `ang`/`line`; base `groupResults` collects Angs only |
| loadBani stream-map reset **before** render (Bani landing past a chain append silently cancelled) | **NO** | 309c2e9 — base resets `baniFirstLine` etc. **after** `render()` |
| Per-line metadata in popup (source book, SGGS Ang / Dasam page, all Banis a line belongs to) | **NO** | c18044b (Nov 30) — base hit meta = `ਅੰਗ N · also on K more` only; no `bn/src/dp` in matcher |
| Phonetic skeleton (`search-skeleton.js`) | **FILE PRESENT, NOT WIRED** | 53f1c94 (Nov 30) — the file sits in the repo at b5ab573 but 7e1d38c's index never loads it (0 hits) and the vendored matcher does not consume it |

**Port (search+landing branch):** c7389f6 (adapted), c7cac37 (adapted),
309c2e9 loadBani reset-before-render, All-Banis popup + `?bani=` boot +
matcher from 3321595, metadata labels from c18044b (matcher `bn/src/dp`
fields, graceful when the served index lacks them). **Not ported:**
6995977's store-based landing law (see above) and the skeleton wiring —
the skeleton is an extra matcher input from the voice-search project
whose index contract this build's popup does not use; wiring it without
its source-project index change would be dead code.

## c. Cross-device sync fixes

Base engine = sync4 (156eafd, Nov 26, ancestor): per-record LWW by
server stamp, canonical records, one write in flight, presence as
`pres_<paath>` maps on the progress doc + stop commands + live marker.

| Piece (problems found Nov 29–30) | In 7e1d38c? | Evidence |
|---|---|---|
| Free/Default record syncs | **NO — by old design** | Base comment states free reading is "NEVER part of a record — per-device by design"; `recIdsLocal()` = `["paaths", "settings", ctx…]`. Piece 1 (a4fa671, Nov 30) reversed this: `rec_free` |
| Settings leave the synced set | **NO** | Base syncs `settings` (`SETTINGS_KEYS`: fontsize, speed, hlmode, appearance, advanced, autoscroll, parahead) and applies them in `applyRecord` — exactly the Nov 29 device-only ruling violation. Piece 1 removed the record; legacy `rec_settings` field ignored on read |
| Stale-republication guard (live path: a record older in *reading time* never displaces a newer local one) | **NO** | Base `handleDoc` orders by server stamp only ("newest write IS the reader's latest intent"). Piece 1 `handleRecord`: `if (!fromGet && ctxReadingTs(data) < ctxReadingTs(local)) refuse` |
| Settle-anchored server clock (`serverNow()`) | **NO** | 0 hits in base; Piece 1 `noteSettle()` anchors `settleServer/settleMono` from snapshot `_at` stamps |
| Single-player lease + rule-4 three-way play choice + rule-6 yield | **NO** | Base has the Nov 26 precursors only: live marker on the current Paath's record, `notePresence`/`liveElsewhere`, warn-on-set, remote stop. No lease, no play-press choice, no yield (Piece 1, a4fa671/068caa6) |
| Presence per-device subcollection `presence/{uid}/devices/{cid}` + Screens list | **NO** | Base presence rides the progress doc (`pres_<id>` JSON maps). Rules grant for the subcollection was published Nov 30 and is in `firestore.rules` at b5ab573, but this shell never writes there |
| Notifications float coordinator (remote head change → one float + Recenter; off-screen → one toast; lease follows silent) | **NO** | Base: remote apply re-asks Recenter (`applyCtxRecord` → `updateRecenter()`, e4523da ancestor) and `stopFloat` exists, but no remote-move float/toast (Piece 1 `notifyRemote`) |
| Nov 29 syncMute / already-seen heal (2ac3d17) | **PARTIAL** | `syncMute` exists in base; the heal (first delivery may heal an already-seen record) does not |

**Port (sync branch):** the four data fixes — `rec_free` record
(derive/apply/push/handle, Bani-slot shape preserved), settings record
removed + legacy field ignored, stale-republication guard in
`handleDoc`, `serverNow()` anchored at every snapshot settle — plus a
minimal `notifyRemote` (one float on an on-screen head move, one toast
otherwise, lease-follow silent) hooked from `applyRecord`.
**Not ported, with reason:** the full Piece 1 presence/lease engine
(per-device subcollection, rule-4 choice at every play press, rule-6
yield) is a 300-line engine written against the Nov 25 shell's sync
internals (recMeta/baselines), which this sync4 shell does not have;
bolting it on here would replace the working Nov 26 presence/stop
system wholesale and cannot be verified without two real devices.
It is left as a named follow-up piece, not forced.

## d. Notification banner previews

| Piece | In 7e1d38c? | Evidence |
|---|---|---|
| Media notification wears the brand and names the pankti (`paintMedia()`: title = Paath/Bani/Ang, artist = focus pankti, album, brand artwork) | **YES** | 4a24f89 (Nov 26) **is** an ancestor; base also sets `playbackState` on play/pause and `setPositionState` on timeupdate |
| Update banner (tap-to-refresh float when a newer build is served) | **NO** | Base `checkBuild()` only writes the Account note ("A newer Reader version is ready — refresh…"). The `#updFloat` banner + tap-to-reload + once-per-build latch (`UPD_KEY`) is in the v3 lineage (present in 6995977) |
| Remote-move float / head-change banner (`#headFloat` in v3, Piece 1 float) | **NO** | See (c) — ported minimally in the sync branch; the notify branch adds the banner element + update float so the piece stands alone |

**Port (notify branch):** `#updFloat` banner wired into the existing
`checkBuild()` (note kept, banner shown once per served build, tap =
reload), and a `#remoteFloat` banner for remote head moves on the
current section (hooked from `applyCtxRecord`, reuses the Recenter
verdict — it names the move and points at Recenter, it never moves the
view itself).

## Scroll invariant (applies to every build branch)

No branch may: add a window scroll listener (stays 3), add
`paintNightFalloff` or any per-frame paint/geometry call to
`updateRecenter()`/`trackView()`, add `viewMark`, or raise the
`getBoundingClientRect` count (stays 26). Verified mechanically per
branch by grep counts + a diff of the scroll listener / `updateRecenter`
/ `trackView` function bodies against 7e1d38c.
