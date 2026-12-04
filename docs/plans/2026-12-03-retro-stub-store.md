# Retro Player: the song list moves out of localStorage (2026-12-03)

Planner's note. Worktrees: `daw-stub-store` (branch `stub-store`, off a734fcb0) and `app-player-stub-store`
(branch `stub-store`, off retro/main). Nothing here is built. Things I did not verify are marked **UNVERIFIED**.

## Review amendments (plan reviewer, 2026-12-03)

Verdict: **ready to build after these amendments**. The design (IndexedDB `nr-kv`, in-memory Map, copy → verify →
marker, old keys untouched) holds against the code. What I changed, each checked in the worktrees:

**Data safety — fixed in the body**

- **R1. Two tabs could wipe live writes.** The plan said two copies without Web Locks "are still harmless". They
  are not: tab B reads "no marker", tab A finishes and goes live and writes, tab B then runs `kv.clear()` and
  recopies the old localStorage. Now every migration transaction (clear, each chunk, the marker) spans `kv` + `meta`
  and first re-reads `meta["state"]`; if it says verified, the migration stops and loads the store. IndexedDB
  serialises overlapping transactions, so this holds without Web Locks (dropped: one mechanism, not two). §5.1.
- **R2. The jobs list must not move (Q3).** `jobsLoad` runs synchronously at init (sheets.js 1047) and saves at once
  (1054, 1063). In "opening" it would read "absent", save `[]`, and the queued write would overwrite the real list
  at ready — an interrupted import's record gone. `ff1roll-jobs` stays in localStorage whatever step 0 measures.
- **R3. "Absent while opening" may never drive a delete or a prune.** `recentSongsForMenu` (chrome.js 1539) drops a
  Recent row whose draft key is null once the catalog is known; `boot()`'s `loadable(last)` falls to the home
  song; `impTrashPurge` deletes notes of songs whose stub is null. The plan's order (store before catalog) covers
  them today; it is now a stated rule with a guard (`songLS.ready()` in `recentSongsForMenu`) and the early counter
  names the keys. §4.1, §4.2.
- **R4. Write order is an invariant.** A failed batch blocks every later batch (never skipped), so what is in
  IndexedDB is always a prefix of what the Map saw. `flush()` answers `false` when a batch failed, and
  `impCaptureCommit` then fails the song instead of marking it done. §4.1, §4.4.
- **R5. `local/` drafts and whole drafts do not move.** versions.js `localDraftWrite` relies on a synchronous whole
  write ("the copy load reads"). Moved draft keys are only the stub kind: the song path is under `albums/imports/`
  or a console folder (storage.js `draftInIdb`'s path test, without `local/`). This closes the plan's open risk
  "whether the Player can make `local/` drafts" without needing the answer. §2, §3.
- **R6. A late marker after the 30 s limit.** The migration carries a cancelled flag checked before the marker
  transaction, so a copy that timed out into legacy mode cannot mark itself verified afterwards. §5.1.
- **R7. Rollback pass (§5.5) cut from this build.** Not in the ask; it is the only path that writes old data into
  the verified store; as written it would bring a deleted song back at every launch (adopted keys were never added
  to `lsSeen`). Nothing is destroyed without it: after a rollback, songs imported under the old build stay in
  localStorage and are simply not listed until imported again. The marker transaction still records the moved key
  names (`meta["lsKeys"]`, one put) so a later pass can be exact. Queued in open-items. Q5.

**Inventory — call sites the plan missed** (all read by grep of `localStorage` over `src/`, index.html, sw.js)

- model/grid.js 127 (`ff1roll-secdepth-` read — the plan listed only chrome.js's writers)
- ui/groups.js 62 (`ff1roll-draft-` read, runs for every song opened)
- ui/note-editor.js 1464 (`editsKey()` remove — matters only if the edits family moves; it no longer does)
- ui/perf.js 161 and platform/storage.js 84 (whole-store scans: stay raw on purpose, need the trap's exemption)
- Not per-song data, left in localStorage, now listed in §3 C: `ff1roll-study-draft…` (study-sheet.js 157–160, DAW
  only), `ff1roll-gamevoicefrom`, `ff1roll-helptab`, `ff1roll-vel-open`, `ff1roll-tracks-hidden`, `ff1roll-panelhide`.
- Outside `src/`: only index.html 54 (`ff1roll-textsize`) and the vendored AI library (`vendor/ai/web/backends.js`,
  `window.js`: its own chat keys). quiz/ is a separate page. sw.js touches no storage. None is per-song Player data.

**Claims in the plan that the code contradicts**

- "capture.js already checkpoints [on hide]": it does not. capture.js 2081 is a wake-lock re-request on
  `visibilitychange` → visible; there is no `pagehide` listener anywhere in `src/`. The flush-on-hide is new code.
- "the old path migrations … once more through `songLS` after the store is live": not needed. `initBase2` runs raw
  at init on every launch, before the snapshot, so the copy never holds an old-path key. Only the lazy
  `migrateMovedSongs()` (called from `movedSongKey` at any open) needs `songLS`. §4.2.
- Capacitor Filesystem **is** in the Player (`player/package.json`, `CapApp-SPM/Package.swift`). The choice of
  IndexedDB stands for the other reasons (web has no Filesystem; vm tests; stub and notes in one kind of store).
- `tools/check-release.sh` line 127 holds the Debug flag names as a literal list: `nrKvOff` is added there.
- The Player has **no entry HTML of its own**: it is index.html + src/main.js with `edition: "player"`, packaged by
  `tools/package.mjs --player`. One modulepreload list, one `APP_MODULES`. `BroadcastChannel`, `crypto`,
  `indexedDB`, `IDBKeyRange` are already in `tools/split/browser-globals.txt`.

**Trimmed (scope)**

- Web Locks (replaced by R1). Rollback pass + `lsSeen` hashes (R7). The second SHA-256 over the read-back (verify
  is count + exact string compare; one hash, of the snapshot, stays as the proof token).
- **Editing-only families stay in localStorage in every edition**: `ff1roll-edits-`, `-retired-edits-`, `-tombs-`,
  `-lastsync-`, `-versions-`, `-origin-`, `-comments-`, `-save-`, `-stash-`. The Player does not write them
  (expected 0 keys), so moving them bought nothing and cost about 25 call-site edits in the DAW's editing code
  (edits.js, coach-comments.js, the Versions and publish-bridge paths). Step 0 adds a family back only if his phone
  holds any.
- Step 8 (cached key list + parsed index) is no longer a step: a contingency, built only if §7.3 fails.
- Old step 10 is gone: `persist()` is one line of the migration step, the two-tab channel is part of switching on.
- CarPlay's list waiting for the store: left as is (CarPlay is off until the entitlement). Before ready it lists
  the published games only; queued.
- 14 steps → 12.

**Added (each protects data or makes a required proof possible)**

- §7.2b: his pulled `Library/WebKit` folder replayed in the **simulator's** WKWebView, time-boxed. Without it the
  first run of the migration on real WebKit IndexedDB with real data would be on his phone, which holds the only
  copy of the library. Brave is Chromium and the vm uses a fake.
- §7.6: how the line is actually read from the phone (Debug-only `Documents/storage.log`, the way
  `nowplaying.log` already works), since the plan left that UNVERIFIED and it is a hard requirement.
- The harness must await the store in `createApp` for `edition: "player"` (`entry.evaluate()` is not awaited,
  harness.mjs 460), and tests that **seed** stubs after `createApp` must write through `songLS` too, not only read.

**Could not resolve — see §11:** WebKit eviction behaviour for IndexedDB vs localStorage in WKWebView; the real
load time on his phone; whether he can read the phone's line while travelling.

## 1. The problem, in numbers

Josh's iPhone, Retro Dev: localStorage held 10,465,742 of 10,485,760 bytes (2 bytes a character; the limit is
5,242,880 characters). 13,198 `ff1roll-draft-` stubs are 7.8 MB of it, 3,481 `ff1roll-notes-` are 0.4 MB, and the
other 476 keys are about 2.2 MB (not broken down: step 0 measures them). a734fcb0 made a song open without a
localStorage write and shortened the effect verdicts. The stubs still live in a store that cannot grow.

**Step 0, measured (builder, 2026-12-03, his iPhone's Retro Dev pulled with devicectl at 19:08; numbers only):**
17,155 keys, 4,922,136 characters (9,844,272 bytes; the a734fcb0 build had already shortened the verdicts, so
320,744 characters were free). By family (keys, characters): `ff1roll-draft` 13,198 / 4,418,210 (largest one
36,267); `ff1roll-notes` 3,481 / 425,136; `nr-imported-zips` 1 / 40,426; `ff1roll-view` 188 / 20,733;
`ff1roll-loud` 167 / 9,234; `ff1roll-ts` 99 / 5,730; `ff1roll-range` 1 / 97; everything else (prefs, `nr.usage`,
`ff1roll-recent`, `nr-player-*`, `ff1roll-jobs` 14 characters) under 2,600 together. Draft roots: snes 4,917, nes
2,997, game-boy 1,830, ps1 1,244, n64 1,242, ps2 968; **0** `local/` drafts, **0** whole drafts, **0** keys of any
A2 family, **0** `nr-imp-trash-`. So `kvMoves` stays as §3 says; no family is added; the jobs list is tiny (no Q3
follow-up). The moved set is about 17,135 keys (the replay of step 8 gives the exact N).

**Step 8, measured (builder, 2026-12-03, the same pull, the finished branch):** `tools/kv-replay.mjs … --kills 10`
passed every check: N **17,135** moved keys, 4,919,566 characters, sha **5b182e26**; the store after the move: 17,135
rows, the same sha, marker verified 17,135; 0 writes on a moved key in localStorage, the moved keys' sha unchanged;
the relaunch is live and lists 13,198 imported songs = 13,198 stubs; 11 kill points (1, 5, 10, 13, 15, 16, 18, 19,
25, 35 and 36 of 37 commits, the last just before the marker) each relaunch to the same sha. ms in the vm (fake
IndexedDB, relative only): snapshot 128, copy 317, verify 23, first launch to live 766; relaunch store load 28,
relaunch to live 378, one Library build 130. Launch, vm, wall clock, median of 5 (16,601 songs listed: his 13,198
plus this checkout's catalog) — before (step 1 only): first song open 1,493 ms, Library build 595 ms; after, every
day (the store already moved): 1,047 ms and 472 ms; after, the one migrating launch: 1,517 ms and 409 ms. The phone's
numbers decide (§7.3); these show direction only.

## 2. What is decided

1. **Where:** IndexedDB, in a new database `nr-kv` (stores `kv` and `meta`). Not Capacitor Filesystem.
2. **Shape:** the same keys and the same string values as today (`ff1roll-draft-<song>` → the same JSON text).
   Nothing is re-encoded, so the copy can be checked character for character. A row is `{k, v}` with
   `keyPath: "k"`, so the launch load is **one** `getAll` (no second `getAllKeys` request).
   **Which keys move** is one function `kvMoves(key)` in songstore.js, used by the migration and by every call:
   the prefixes and exact names of §3 A and B, except that an `ff1roll-draft-` key moves only when its song path
   is under `albums/imports/` or a console folder (`CONSOLE_OF`) — never `local/`, never a whole draft (R5).
3. **Reads stay synchronous:** one in-memory `Map` loaded once at launch; writes go to the Map at once and to
   IndexedDB right after (batched).
4. **One door:** a new module `src/platform/songstore.js` exports `songLS` (`getItem`, `setItem`, `removeItem`,
   `keys`, `flush`, `ready`) and `kvMoves`. Every call site on a moved family uses it instead of `localStorage`;
   it routes a key that does not move straight to localStorage.
5. **Who:** the Player edition only in this pass (`PLAYER`). In every other edition `songLS` is plain localStorage,
   call for call. (Q1.)
6. **Old keys:** copied, verified, then never read and never written. They stay in localStorage. Deleting them
   waits for Josh's word (Q2).

### Why IndexedDB and not a file

- The code already keeps everything big there: database `ff1roll` v7 has `drafts` (every import's notes), `nsf`
  (chip bytes), `audio`, `sf2`, `repo`, `impsrc`, `fs` (`src/platform/storage.js` `idbOpen`). A stub is useless
  without its notes, and the notes are already in IndexedDB. Stub and notes now share one kind of storage.
- It works the same in the web player and in the iOS app (WKWebView). The Filesystem plugin is in the Player
  (`player/package.json`), but a file store would not exist on the web, would need a second implementation and a
  second migration there, and the vm tests could not run it.
- No native change is needed for storage.
- **Eviction, compared with today.** localStorage and IndexedDB are both "script-writable storage" of the same
  origin: WebKit's published 7-day rule for a web origin not used for a week (Safari, not added to the Home Screen)
  removes both together, so the web player is exposed exactly as it is today. The app's own WKWebView page and an
  installed web app are not under that rule. And the notes and chip bytes — without which a stub cannot play —
  have always been in IndexedDB. What is **not verified**: whether WebKit, short of disk space, can drop an
  origin's IndexedDB while keeping its localStorage (§11). `navigator.storage.persist()` is asked for once.

### Why a new database and not a new store in `ff1roll`

Adding a store means opening `ff1roll` at version 8. If Josh ever goes back one build ("revert before theorizing"),
the old build opens version 7, IndexedDB refuses (VersionError), and every imported song loses its notes and chip
bytes until he updates again. With a separate `nr-kv` database the old build never sees it: `ff1roll` v7 and the old
localStorage keys still work exactly as before.

## 3. Inventory: every localStorage key the Player's code writes

The Player runs the DAW's modules (`edition: "player"`), so the list is the shared code's. "Moves" = goes through
`songLS` into `nr-kv` in the Player. Sizes: measured where a number was on record (open-items.md, a734fcb0), else an
estimate. **Step 0 replaces the estimates with `storageReport()` on the re-pulled data.**

### A. Per song — moves

| Key | Holds | Written by | At 13,198 songs |
|---|---|---|---|
| `ff1roll-draft-<song>` | the import stub: title, capture flag, order, src, zip, effect verdict, effectUser, ppq, meter, tempos, `tracksRef` | versions.js `draftWrite`/`draftWriteMarked`/`localDraftWrite`, capture.js (commit, rename, replace, undo, have-skip, backfill), album-order.js `draftSetEffectUser`, files.js, publish.js, sheets.js, base.js path moves | 13,198 keys, 7.8 MB measured (about 295 characters each) |
| `ff1roll-notes-<song>` | this device's annotations; for a capture its loop note | capture.js, edits.js, publish.js, files.js, sheets.js | 3,481 keys, 0.4 MB measured |
| `ff1roll-ts-<song>` | meter stash of a song opened | rollnotes.js, sheets.js, capture.js | one per song opened, about 60 characters; estimate up to 0.8 M characters if all were opened |
| `ff1roll-view-<mode>-<song>` | scroll and zoom of a song opened | roll.js `viewPersistSoon` | one per song opened per view, about 150 characters |
| `ff1roll-range-<song>` | the selected range | roll.js `rangeSelPersist` | few |
| `ff1roll-secdepth-<song>` | section depth shown | chrome.js | few |
| `ff1roll-loud:<v>:<cache key>` | measured loudness of a song played | levels.js `loudCachePut` | one per song played, about 70 characters |

`ff1roll-draft-` moves only for import and console-folder songs (§2.2); `ff1roll-draft-local/…` and any whole
draft stay in localStorage, written synchronously as versions.js documents. `ff1roll-secdepth-` is also **read**
in model/grid.js 127.

### A2. Per song, editing only — stays in localStorage (review: trimmed)

| Key | Holds | Written by | Why it stays |
|---|---|---|---|
| `ff1roll-edits-<song>`, `ff1roll-retired-edits-<song>@<t>`, `ff1roll-tombs-<song>`, `ff1roll-lastsync-<song>`, `ff1roll-versions-<song>`, `ff1roll-origin-<song>`, `ff1roll-comments-<song>`, `ff1roll-save-<song>`, `ff1roll-stash-<song>`, `ff1roll-study-draft…` | editing state (overlay edits, deleted notes, publish bridge, Versions, provenance, coach comments, old save formats, an unsent analysis answer) | edits.js, versions.js, publish.js, provenance.js, coach-comments.js, note-editor.js 1464, study-sheet.js | the Player does not edit: expected 0 keys on his phone. Not moved, so none of the DAW's editing code is touched. Step 0 checks; a family with keys on the phone is added to `kvMoves` before step 3 |

### B. Library records — moves

| Key | Holds | Written by | Size |
|---|---|---|---|
| `nr-imp-trash-<date>-<id>` | a replaced album's old stubs, copied whole, kept 14 days | capture.js `impReplaceFinish`, `impTrashApply`, `impTrashUndo`, `impTrashPurge` | one per replaced album, each as big as that album's stubs. Likely a large part of the unmeasured 2.2 MB (38 zips were replaced, #1581) |
| `nr-imported-zips` | every zip imported: name, size, hash → folders | capture.js `impZipRemember` | about 200 characters a zip; grows with the library |
| `nr-imp-plans` | replace plans of a running import | capture.js `impPlansWrite` | small, short-lived |
| `ff1roll-impsrc` | how each album of a kept import ended | capture.js (`IMP_SRC_ENDED`) | small |

### C. Device state — stays in localStorage

| Key | Holds | Note |
|---|---|---|
| `nr-player-passes`, `-fade`, `-repeat`, `-shuffle`, `-libby`, `-libgame`, `-libat`, `-fx`, `-fxgame` | the Player's prefs (player.js `playerPrefsSave`, inside try) | `-fxgame` has one entry per game he set by hand: small |
| `ff1roll-lastsong`, `ff1roll-recent` (10 rows), `ff1roll-lastalbum` | where he left off | guarded by a734fcb0 |
| `ff1roll-albumorder` | song order pref | **unguarded write** (album-order.js line 9): step 6 wraps it |
| `ff1roll-jobs` | the jobs list (imports running, stopped, failed) | guarded. **Never moves** (R2: `jobsLoad` reads and saves it synchronously at init, before any store can be ready). If step 0 shows it large, the fix is a shorter mirror, queued (Q3) |
| `ff1roll-gamevoicefrom`, `ff1roll-helptab`, `ff1roll-vel-open`, `ff1roll-tracks-hidden`, `ff1roll-panelhide` | prefs the plan's list missed (voice-menu.js, notes.js, vellane.js, trackbar.js, chrome.js) | fixed count, small |
| `ff1roll-mastervol`, `-mastervol-v2`, `-chipstream`, `-tapestyle`, `-hear-midi`, `-debuglog`, `-textsize`, `-mode`, `-cfg`, `-view`, `-sub`, `-hl`, `-listener`, `-editrow-hidden`, `-footer-hidden`, `-kitshowall`, `-seloct`, `-coachshow`, `-show-volume`, `-beat-sub`, `-textjump`, `-added-outline`, `ff1roll-inst-*`, `ff1roll-wm`, `-wm-open`, `-sheetpos-*`, `-cfgpane`, `-met`, `-dragtype`, `-editmore`, `-notetapcursor`, `-peninstant`, `-recsnap`, `-lastfolder`, `-folderonly`, `-sf2-index`, `-score-paper`, export and stems prefs, `nr-auto-groups`, `nr.showPublish`, `nr.usage` | UI toggles and settings of the shared code | each a few characters to a few hundred; fixed count |
| `nr-room-probe` | a734fcb0's scratch write, removed at once | not used in the Player once the store is live |
| `ff1roll-ghtoken`, `ff1roll-aikey`, `ff1roll-ai-hosts`, `ff1roll-ask-*`, `ff1roll-askdraft-*`, `ff1roll-desk*` | DAW secrets and chats (the AI library owns those keys) | not written by the Player; out of scope |
| `nr-kv` (new) | the one-word hint "the song list has moved" | written best effort, see §5.6 |

## 4. How reading and writing work after the move

### 4.1 The four modes of `songLS`

- **off** — not the Player, or no `indexedDB` at all (the vm harness without a fake). Decided synchronously at the
  first call. Every call is localStorage's own, throwing as it throws today. Nothing in the DAW changes.
- **opening** — the Player, from page start until `kvOpen()` settles. Moved keys read as absent (`null`, no keys).
  Writes to moved keys are queued and applied in order when the store is ready (to the store in live mode, to
  localStorage if the launch ends in legacy mode). Nothing stale can be read, because nothing is read.
  **Rule (R3): an "absent" answer in this mode is "not known yet", never "gone".** No code may delete, prune or
  overwrite because of it. The design keeps every reader out of this window (§4.2); `songLS.ready()` (a
  synchronous boolean) is there for the one reader that can run early by a tap (`recentSongsForMenu`), and every
  call made in this window is counted and its key family named in `S.kv.early` (shown in the report line, held at
  0 by a test).
- **live** — the Map answers reads. `setItem`/`removeItem` change the Map at once and queue the change. Queued
  changes are written in one read-write transaction per turn of the event loop (so the two halves of a rename, or
  a replace's safety copy and its removals, land together or not at all — tighter than localStorage today).
  **Order is an invariant (R4):** a failed batch stays at the head of the queue and nothing behind it is written
  until it lands, so IndexedDB always holds a prefix of what the Map saw, never a later write without an earlier
  one. `flush()` resolves `true` when everything queued so far has committed and `false` when a batch failed; a
  failure is said once in the ⚠ log and retried with the next write and at the next hide; the Map keeps the value.
  `songLS` never throws in this mode — so every `try { setItem } catch { no room }` in the callers is dead code
  there: `impTrashApply`'s "no room for the safety copy: nothing moves" and `impTrashUndo`'s "still" list simply
  never fire, which is correct only because of the order invariant.
- **legacy** — IndexedDB could not be opened or the copy could not be verified (private mode, quota, an error). Every
  call is localStorage's own, as in a734fcb0. Exception: the hint `nr-kv` is present (the list moved on an earlier
  launch): then the old copy is shown read-only, changes last this launch only, no old key is written, and the ⚠ log
  says so once.

`songLS.keys()` = the Map's keys plus localStorage's keys that are not moved families (so `Object.keys(localStorage)`
scans keep working through one call).

Which keys are "moved": `kvMoves(key)` in songstore.js (§2.2, §3 A and B). Key formats, read from the code:
`ff1roll-draft-<path>` (`draftStoreKey`, storage.js 75), `ff1roll-notes-<path>` (`notesStoreKey`, rollnotes.js 138),
`ff1roll-ts-<path>`, `ff1roll-view-<mode>-<path>` (`viewKey`, roll.js 297), `ff1roll-range-<path>` (`rangeSelKey`,
roll.js 320), `ff1roll-secdepth-<path>`, `ff1roll-loud:<v>:<cache key>` (`loudCacheSlot`, levels.js 22 — a colon,
not a hyphen), `nr-imp-trash-…`, and the exact names `nr-imported-zips`, `nr-imp-plans`, `ff1roll-impsrc`.
A loop that walks several prefixes for one song (capture.js 293, files.js 101 and 121, hub.js 887, song.js 427,
chrome.js 1508, sheets.js 429, player.js 363) goes through `songLS` whole: it routes each key by `kvMoves`, so the
families that stay still reach localStorage.

### 4.2 Who waits for the store

- `boot()` (session/boot.js) awaits `kvOpen()` first, before `restoreFolder()`. No song opens before the list is in
  memory.
- The launch timers that read stubs wait for it: hub.js `impResumeBoot` (1500 ms) and `impTrashPurge` (1400 ms),
  player.js `impEffectsBackfill` (3000 ms).
- The Library sheet opened before the store is ready shows "Loading your library…" and draws itself again at
  ready. (player.js 1193 opens it by itself on a first run after 4 s even with no catalog, and the migrating
  launch can take that long.) CarPlay's `nrCarPlayLibrary` is synchronous and is left as it is: before ready it
  lists the published games only (CarPlay is off until the entitlement; queued).
- `initBase2`'s four old-path waves stay exactly as they are: raw localStorage, at init, on every launch. They run
  before the snapshot (the copy starts after an `await`), so the copy never holds an old-path key, and on a moved
  device they find nothing to do and write nothing (test 3 spies on a relaunch to prove it). Only
  `migrateMovedSongs()` changes: it takes the store as a parameter — raw from `initBase2`, `songLS` from the lazy
  `movedSongKey()` call at any open.
- `recentSongsForMenu` (chrome.js 1539) prunes only when `songLS.ready()` — as it already waits for the catalog.
- `jobsLoad` (init) and `boot()`'s `ff1roll-lastsong` read are on keys that do not move: no wait needed.
- `S.kv.early` counts any moved-key call made in "opening" and keeps the first few key families. A test holds it at
  0 for a normal launch; the phone's report line shows it.
- **Do not start `kvOpen()` in parallel with the catalog in this build.** It would save time, but the Recent prune
  and `loadable(last)` are only safe because the catalog is unknown while the store opens. It is the first speed
  lever if §7.3 fails, with those two guards in place first.

### 4.3 What it costs at 13,198 songs

- **Memory:** about 17,000 strings, 4.2 M characters: 4 to 9 MB. localStorage itself already holds the same data in
  memory, and still will until the old keys are deleted.
- **Launch:** one `getAll` on `kv` (rows are `{k, v}`). The planner's 80 to 250 ms is a guess and, to this
  reviewer, on the hopeful side: WebKit's IndexedDB hands about 17,000 rows and 8 MB across a process boundary;
  100 to 400 ms is as likely. **Nothing but the phone's own `launch:` line settles it** (the vm uses a fake, Brave is
  Chromium, the simulator is a Mac's disk). Budget: the Library is listed no more than 150 ms later than before the
  change, on every launch after the first. Until Q2 the launch cannot get faster: the 10 MB localStorage file is
  still loaded at first touch (index.html 54 reads `ff1roll-textsize` before any module). If the budget fails, in
  this order: start `kvOpen()` beside the catalog (§4.2, last bullet); then the cached index (old step 8); then
  packed rows (Q6).
- **The first launch after the update** copies and verifies: expected 1 to 4 s, once, with a line under the bar
  ("Moving your library: 6,500 of 17,155"). The 10 s boot watchdog in index.html is already cleared when `boot()`
  starts, so it cannot fire.
- **Each Library draw** today parses every stub about four times straight from localStorage (`isCaptureKey`,
  `draftOrderOf`, `songTitleOf`, `draftIsEffect`) and sorts all keys on every `draftKeys()` call. The same reads
  from a Map cost less per call than `localStorage.getItem`, so the draw should not get slower. A cached key list
  and parsed index (§10, contingency b) is built only if the measurements ask for it.
- Until the old keys are deleted, WebKit still loads the 10 MB localStorage file at first touch and `initBase2`
  still scans its 17,000 keys. Launch gets clearly faster only after Q2.

### 4.4 Durability

- A change is safe once its transaction commits (a few ms). Today a stub write is synchronous and its notes are
  queued; after the move both are queued. An app killed in between leaves a stub without notes or notes without a
  stub, as today; `impHasNotes` already imports such a song again.
- `impCaptureCommit` awaits `songLS.flush()` after writing a song's stub and loop note and before its progress
  record says "done", so a resumed import never skips a song whose stub did not land. A `false` answer fails that
  song (the import's own error path), it is not marked done.
- `visibilitychange → hidden` and `pagehide` call `flush()`. **New listeners** (songstore's own init function, called
  from main.js; nothing in `src/` listens for `pagehide` today, and capture.js 2081 only re-asks for the wake lock).
- **What a kill without warning can lose** (iOS ends a WKWebView with no event): the changes of the current turn
  of the event loop plus one commit, a few milliseconds — one Song/Effect mark, one game's choice, the stub of the
  song being imported (which `impHasNotes` then imports again). Never an earlier change, never half of one
  operation (R4). Default durability is enough: a process kill does not lose a committed transaction; only power
  loss could, as for the notes today.
- **Two tabs of the web player.** Each tab has its own Map, so without help a tab would not see the other's
  imports and a read-change-write of one key (`nr-imported-zips`, a stub's `effectUser`) could put an old value
  back. After each committed batch a tab posts its changes on `BroadcastChannel("nr-kv")`; the other applies them
  to its Map and redraws an open Library. No channel (old browser): the tabs differ until a reload; logged once.
  The iOS app has one page.
- `impStoreHasRoom()` answers true in live mode; the 150,000-character reserve applies only in off and legacy mode.

## 5. The migration

All of it runs inside `kvOpen()`, in the Player, before any song opens. No step needs a localStorage write.

### 5.1 Steps

1. Open `nr-kv` (version 1; stores `kv`, `meta`), with a 5 s timeout. Fails → **legacy** this launch.
2. Read `meta["state"]`. If `phase === "verified"` → load `kv` into the Map → **live**. Done. localStorage's moved
   keys are not looked at.
3. Otherwise (first run, or a run that was cut short):
   1. **Snapshot.** One pass over `Object.keys(localStorage)`: every key with `kvMoves(key)` and its value, into
      memory. Count `N`, characters `C`, and `H` = SHA-256 of the keys sorted, each as `key \0 value \0`
      (`sha256Hex(bytes)` from platform/export-core.js: async, takes bytes — encode with `TextEncoder`).
   2. **Empty the copy.** `kv.clear()`. Safe: before "verified" the store holds only copies, never a write of the
      app (the app is not in live mode until 5.1.3.7).
   3. **Copy** in transactions of 500 keys, awaiting each commit, updating the progress line.
   4. **Verify.** Read the whole store back in one read transaction (`getAll`). It must have exactly `N` rows and
      every snapshot key with the identical string. (No second hash: equality of every string is the stronger
      check. `H` is the short token the report line and the replay compare.)
   5. **Mark.** Only then write `meta["state"] = {v: 1, phase: "verified", count: N, chars: C, sha: H, at, build}`
      and `meta["lsKeys"]` (the moved key names, for a later rollback pass, §5.5) in one transaction; wait for its
      commit.
   6. Try `localStorage.setItem("nr-kv", "1")` inside try/catch. It is a hint only (§5.6).
   7. Go **live** with the Map built from the snapshot, apply the queued writes, log the report line. Ask
      `navigator.storage.persist()` where it exists (not awaited; its answer goes in the report line).
4. Any error or a failed verify: no marker, **legacy** this launch, one ⚠ line ("The song list could not be moved
   to roomier storage (reason). Nothing was changed; the app tries again at the next launch."). The next launch
   starts again at step 3. A 30 s overall limit ends a stuck copy the same way: it sets the run's `cancelled` flag,
   and 3.3 and 3.5 check that flag before opening their next transaction, so a copy that was given up on can
   never write the marker afterwards (R6).
5. **Two tabs, two copies at once (R1).** Every read-write transaction of step 3 (the clear, each chunk, the
   marker) is opened over **both** stores and its first request is `meta.get("state")`. If that says "verified",
   the transaction does nothing else, the migration stops, and this tab loads the store as in step 2. IndexedDB
   runs overlapping read-write transactions one after another, so a slow tab can never clear or overwrite a store
   another tab has verified and is already writing to. Two tabs copying before either has verified write the same
   rows; at worst one fails its verify and is in legacy mode until its reload. No Web Locks needed.
6. `meta["state"]` could not be **read** (a request error, not "no such record"): legacy this launch, nothing
   cleared. The clear only ever follows a successful read that found no verified marker.

### 5.2 Killed at any point

| Killed… | What the next launch finds | What it does |
|---|---|---|
| before 3.2 | nothing changed | starts at 3 |
| during clear or copy | some rows, no marker | clears, copies again |
| after the copy, before or during verify | all rows, no marker | clears, copies, verifies again |
| after verify, before the marker commits | all rows, no marker (a transaction is all or nothing) | the same again |
| after the marker commits, before going live | marker "verified", rows equal to localStorage | loads the store. Nothing was written in between |
| in live mode, during a batch | the batch landed whole or not at all | loads the store; at most the last turn's changes are missing, never an earlier one (R4) |
| after the 30 s limit gave up, with a chunk still in flight | some rows, no marker (the cancelled run cannot mark) | clears, copies again |
| while another tab is live (web) | marker "verified" | every transaction of the slow tab sees it first and stops (R1) |
| by a service-worker update or a reload mid-copy | the same as a kill at that point | the same. sw.js `skipWaiting` + `clients.claim` never reload an open page, so a new worker cannot swap modules under a running copy |

localStorage's moved keys are untouched in every row, so before the marker the old copy is the truth and after it
the new one is, with no moment where neither is.

### 5.3 The old keys

- Left exactly as they are. In live mode no code path reads or writes a moved key in localStorage. A test spies
  on it (§7.1 test 3), and a static test finds any call site that slipped through (§7.1 test 12).
- So on his phone localStorage stays as full as it is (about 10,000 characters free, or about 346,000 if the
  a734fcb0 build ran there — **UNVERIFIED which**), and that no longer matters to the song list. Prefs in §3 C still
  need a few characters; every one of those writes is inside try/catch after step 6.
- The ⚠ "nearly full" line of a734fcb0 is not shown in live mode (it would be there on every launch). The debug
  line keeps the numbers.

### 5.4 When the new store is not available

- No IndexedDB, open refused, private mode, quota on the copy, timeout: **legacy**. The app works as a734fcb0
  does. Nothing was removed.
- IndexedDB fails on a launch after the move, hint present: read-only view of the old copy, no write to old keys.
- IndexedDB fails after the move and the hint could not be written (store full to the last character): the app
  cannot tell this from a device that never moved, runs in legacy mode and may write old keys this launch. §5.5
  (queued) is what would bring such songs into the store; until it exists they stay in localStorage, unlisted.
- The store itself is lost (site data cleared, a WebKit eviction): no marker, so the next launch copies the old
  localStorage keys again. That is the library as of the move, for as long as the old keys are kept — **an older
  library shown without a word would look like lost songs**, so a launch that finds the hint `nr-kv` but no marker
  says so once in the ⚠ log ("The song list was restored from the copy of <date>. Songs imported since then need
  importing again.") After Q2 the store is the only copy, as the notes and chip bytes in `ff1roll` already are
  today. **UNVERIFIED** how WKWebView answers `persist()`.

### 5.5 An older build ran after the move (rollback) — NOT in this build (R7)

What happens without it: an older build (a rollback on his phone, or a tab of the web player left open across the
update) writes new stubs to the old localStorage keys. The new build does not read them, so those songs are not
listed until they are imported again; their stubs stay in localStorage and their notes in `ff1roll`. Nothing is
deleted. In the other direction the old build shows the library as of the move.

Why it is cut: the ask does not need it; it is the only path that would write old-copy data into the verified
store; and as planned it never recorded what it had adopted, so a song adopted and later removed would have come
back at every launch. What this build keeps for it: `meta["lsKeys"]`, the key names present at the move, written
with the marker. A later pass can then tell "added by an old build" (in localStorage, not in `lsKeys`, never
adopted) from "removed under the new build" (in `lsKeys`). Queued in open-items with these three rules: adopt
only keys absent from `lsKeys` and from the store; add each adopted key to `lsKeys` in the same transaction;
never overwrite, never delete.

### 5.6 The hint

`nr-kv = "1"` in localStorage is used for one decision only (§5.4, second bullet). The migration, the marker and
every normal launch work without it. A launch that finds the store verified and the hint missing tries to write it
again.

## 6. `storageReport()` / `storageReportLine()` after the move

`storageReport()` keeps `{used, keys, families}` for localStorage and gains:

- `store: {mode, keys, chars, families, moved: {at, count, sha}, early: {n, families}, failed, persist}`
  (`failed` = batches waiting after an error)
- `kept: {keys, chars}` — moved-family keys still in localStorage (the old copy). This scan reads the old copy on
  purpose (as does ui/perf.js 161): both go through one named raw reader in songstore.js, the only exemption the
  vm trap and the drift guard allow besides `initBase2` and mode.js. It runs where a734fcb0's report runs (3 s
  after launch, off the launch path), never inside `kvOpen()`.
- `window.nrStorageLine = () => storageReportLine() + " | " + <the launch: line>` in the Player (the pattern of
  `window.nrCarPlayLibrary`, nowplaying.js 53), for §7.6.

Line, live mode (one line; numbers are an example):

`storage: song list in IndexedDB, 17,032 keys, 4,190 K characters (ff1roll-draft 13198 × = 3,890 K, ff1roll-notes 3481 × = 198 K, …); moved 2026-12-04, 17,032 of 17,032 verified, sha 3fa9c1d2; localStorage 5,233 K of about 5,120 K characters (100%), of it 5,140 K is the old copy kept (17,032 keys)`

Legacy mode: a734fcb0's line with ` — song list still in localStorage (reason)` at its end.

## 7. Done-test

### 7.1 vm tests (`node tools/run-tests.mjs <names>`, check `ℹ pass N`)

New file `tests/fake-idb.test.mjs`: the fake IndexedDB (step 2) runs storage.js's own `idbDraftPut/Get/Move/Keys`,
`impProgPut/Get` (cursor + key range) and `idbNsfPutNow`, so the fake is proved against code that already works.

New file `tests/songstore.test.mjs`:

1. off without IndexedDB: every read and write is localStorage's, quota errors included
2. migration: every moved key copied; count, contents and SHA-256 match; the marker is the last write
3. after the move the old keys are byte for byte as they were, and a whole session (import commit, Song/Effect mark,
   remove a game, replace + undo, backfill, play a song) makes zero `setItem`/`removeItem` calls on a moved key
4. localStorage full to the last character (every `setItem` throws): the migration completes, the app goes live
5. killed at every point: after each chunk commit (chunk size 3, 20 keys), before verify, before the marker,
   after the marker — the relaunch ends in the same store as an uninterrupted run
6. verify catches a wrong copy (the fake changes one value; drops one row): no marker, legacy this launch,
   localStorage untouched, the next launch succeeds
7. IndexedDB refuses (open error, quota on put, open never answers): legacy, nothing lost, one ⚠ line
8. moved + hint present + IndexedDB fails: the old copy read-only; no write reaches an old key
9. live: a change reaches IndexedDB; a relaunch on the same fake reads it back (edit → relaunch → compare);
   `flush()` resolves after the commit; a failed batch is kept, retried, said once
10. opening: moved keys read as absent, queued writes land in order at ready; a normal launch has `S.kv.early === 0`
11. `storageReportLine()` in live and in legacy mode
12. drift guard (static): no module but songstore.js, base.js's `initBase2` and mode.js's first-run scan
    touches a moved family through `localStorage` — matched on the family literals (`ff1roll-draft-`,
    `ff1roll-notes-`, `ff1roll-ts-`, `ff1roll-secdepth-`, `nr-imp-trash-`, …) **and** on the helpers
    (`draftStoreKey(`, `notesStoreKey(`, `viewKey(`, `rangeSelKey(`, `loudCacheSlot(`, `IMP_ZIPS`, `IMP_PLANS`,
    `IMP_TRASH`, `IMP_SRC_ENDED`) on a line that also says `localStorage`, and on `Object.keys(localStorage)`
    outside the exempt files
13. two tabs (R1, on one fake database with two app instances): B reads "no marker", A verifies, goes live and
    writes a stub, B's clear and chunks do nothing and B ends live with A's stub; and the channel's apply function
    (a set and a remove from the other tab reach this tab's Map)
14. scale: 13,198 generated stubs + 3,481 notes migrate, `playerGames()` lists 13,198 songs; prints the ms (no
    timing assertion)
15. order (R4): batch 2 of 3 fails → batch 3 is not written; `flush()` answers `false`; `impCaptureCommit` does not
    mark the song done; the retry lands 2 then 3
16. R3: with the catalog known and the store still opening, `recentSongsForMenu` drops nothing; a first launch
    that ends in legacy mode applies its queued early writes to localStorage
17. R5: `ff1roll-draft-local/x.mid` and a whole draft are not copied, are read and written in localStorage in
    live mode, and `draftKeys()` lists them beside the store's
18. R6: the 30 s limit fires mid-copy → no marker is ever written by that run, even after its last chunk commits
19. the store is gone but the hint is there → the copy runs again from the old keys and the ⚠ line is said once

Existing suites, all still passing, with the Player booted on the fake IndexedDB by default and a trap that throws
on any direct localStorage **write** to a moved key, and on any read of one outside the named raw reader, in live
mode: `player`, `player-starters` (the four a734fcb0 full-store tests run in both modes), `player-render`,
`player-view`, `player-help`, `effects`, `replace-real`, `album-order`. Unchanged and passing: `night-roll`,
`data-safety`, `export-everything`, `modules`, `boot-order`, `pwa`, `package`.

Harness: `createApp` awaits the store (`S.kv.ready`) for `edition: "player"` with a fake IndexedDB, because
`entry.evaluate()` is not awaited (harness.mjs 460) and a test's first line would otherwise run in "opening".
A test that **seeds** a stub after `createApp` writes it through `songLS` (a seed given in `opts.store` before
`createApp` is migrated like a real device's).

### 7.2 Replay of his phone's real data

The main session pulls the container again (`xcrun devicectl device copy from … --domain-identifier
com.joshcough.nightroll.player.dev --source Library/WebKit`) into a scratchpad folder. Never committed.

`node tools/kv-replay.mjs <localstorage.sqlite3>` (new, step 0 + step 9) boots the Player in the vm on his keys with
the fake IndexedDB and a 5,242,880-character localStorage limit, and prints numbers only:

- source: moved keys `N`, characters, SHA-256; store after the move: the same three → must be equal
- localStorage before and after: SHA-256 of all keys and values → must be equal (nothing written)
- writes attempted on moved keys in localStorage: 0
- a relaunch on the same store: mode live, stubs listed by `playerGames()` = capture stubs in the source
- kill points: 10 random chunk boundaries + before the marker, each followed by a relaunch → the same SHA-256
- ms for snapshot, copy, verify, and for the relaunch load

It exits non-zero on any mismatch. The note to Josh quotes N and the first 8 characters of the hash.

### 7.2b The same data on real WebKit, in the simulator (review: added; time-boxed to 45 minutes)

The vm proves the logic on a fake; Brave is Chromium. Before his phone, nothing has run the copy on WebKit's own
IndexedDB with 17,000 rows. So: install the branch's Debug build in a simulator **without** `-nrReset`, quit it,
copy the pulled `Library/WebKit` folder over the one in the simulator's data container
(`xcrun simctl get_app_container <device> com.joshcough.nightroll.player.dev data`), launch muted. Read
`nrStorageLine()` (Safari › Develop › Simulator, or the `storage.log` of §7.6): N of N verified and the hash of
§7.2; relaunch: the `launch:` line. Then erase that simulator app's data (his library never stays on a simulator
image, and nothing is committed). If the simulator does not pick the copied folder up inside the time box (the
store's folder names can differ by origin or WebKit version), stop, write "not proved: real data on WebKit before
the phone" in the note, and rely on `MigrateStoreUITests` (§7.5) for WebKit and on §7.2 for the real data.

### 7.3 Launch-to-library time, before and after

Step 1 adds marks (ms since page start) and one debug line per launch:
`launch: store ready 140 ms, library 13,198 songs listed 410 ms, first song open 980 ms`. "Library listed" = the
first `playerGames()` after the catalog and the store are both in, which is the work a Library tap does.

Measured three ways, each before (step 1 alone, on a734fcb0's storage) and after (the finished branch):

1. the vm replay (relative only);
2. Brave on the packaged Player (`node tools/package.mjs --player`, served on 127.0.0.1) with his keys loaded into
   that origin by a scratchpad seed page: median of 5 reloads;
3. his iPhone: the debug line of 3 launches of a step-1-only Retro Dev build, then of the finished build (after
   its first, migrating launch, which is reported on its own).

Pass: on the phone "library listed" after ≤ before + 150 ms. If it fails: the contingency list under §10, in its
order. Only the phone's numbers decide pass or fail; the vm (a fake store), Brave (Chromium's IndexedDB) and the
simulator (a Mac's disk) show direction, not the answer. `S.bootMarks` uses `performance.now()`, which counts
from the page's start, so "store ready" and "library listed" are true launch-relative times in every one of them.

### 7.4 Real-browser edit → reload → compare (Brave, tab muted)

On the same local origin, starting from his seeded keys:

1. first load: the progress line, then the Library lists his games; console `storageReportLine()` says verified
   N of N with the replay's hash;
2. a console snippet hashes localStorage's moved keys before and after everything below: equal;
3. import `tests/fixtures/free/starter-nes.zip`; mark one of its tracks as a sound effect; set one game's
   sound-effects choice; reload;
4. compare: the game is listed, the mark is there, the choice is there, a song of it opens and its position moves;
5. DevTools → Application: `nr-kv` holds the new stubs; localStorage has no new moved key;
6. clear that origin's site data and close the tab (his browser profile is left as it was).

His own songs only list in the browser (their notes are on the phone); opening is proved with the fixture album.

### 7.5 XCUITest (simulator, muted, through `nr-test`)

`NIGHT_ROLL_REPO=/Users/joshuacough/work/night-roll/daw-stub-store` must be exported, or `tools/test.sh` packages
the main checkout and the test proves nothing about this branch.

- `AppUITests/StartersPlayUITests` — adopted from `app-player-retro48` (uncommitted there): A, B, B again, C, D, A
  on a fresh install, now on the new store.
- `AppUITests/MigrateStoreUITests` (new): launch with `-nrKvOff 1` (songLS stays localStorage, as an old build)
  and import `starter-nes.zip`; relaunch without the flag: the migration runs on real stubs with real notes; the
  three games are listed, a song opens and plays; relaunch again: still listed, still plays.
- `AppUITests/ImportBaselineUITests` and `ReplaceAlbumUITests` pass unchanged (they relaunch, so they prove
  import → relaunch on the new store).

### 7.6 On his phone after the install

How the line is read (review: decided, the plan left it open). `logDebug` only reaches the page's console and the
in-page log (chrome.js 302), neither of which the Mac can pull. Default: the Debug build writes it to a file, the
way `NowPlayingProbe` already writes `Documents/nowplaying.log` (AppDelegate.swift 524–565): 10 s after the page
loads and again at 60 s, `#if DEBUG` native code evaluates `window.nrStorageLine && window.nrStorageLine()` and
appends the answer, stamped, to `Documents/storage.log`; the main session pulls it with `xcrun devicectl device
copy from … --domain-type appDataContainer --source Documents/storage.log` into the scratchpad. About 20 lines of
Swift inside the existing `#if DEBUG` block; a Release build has none of it (no launch flag, so nothing for
check-release's flag list). Fallbacks, in order: Safari Web Inspector on the Debug build; Josh turns on the debug
log in the app and sends a screenshot. **If he is away and the phone is only reachable by TestFlight (a Release
build), only the last one works — say "not proved: on the phone" until it arrives.**

Read from that file:

- first launch: `storage: song list in IndexedDB, … N of N verified, sha ########`, with N ≥ 13,198 stubs;
- pull the container once more: the replay tool on that localStorage gives the same N and hash (the old keys are
  the migration's source and were not written since), and its localStorage hash equals the pull made before the
  install if he did not use the app in between;
- second launch: the same line, the same `old copy kept` numbers, and the `launch:` line for §7.3;
- he opens three songs from three games and they play; one small import later the store's key count is higher and
  `old copy kept` is unchanged.

The note says "proved by:" with these lines, or "not proved: on the phone" until they are read.

## 8. Sweep list

**New:** `src/platform/songstore.js`, `tests/fake-idb.mjs`, `tests/fake-idb.test.mjs`, `tests/songstore.test.mjs`,
`tools/phone-library.mjs`, `tools/kv-replay.mjs`.

**Module lists (tests enforce):** index.html modulepreload; sw.js `APP_MODULES` + `SW_VERSION` (the next free
number when the branch merges: the worktree is at nr-v68 and other branches hold numbers); src/devtools.js
imports; tests/modules.test.mjs file count (+1) and its message; `node tools/split/check.mjs`. There is one entry
page (index.html) for every edition: the Player has no HTML or module list of its own. State goes on `S` (`S.kv`,
`S.bootMarks` in src/state.js); no top-level `let` (the Map, the queue and the channel live on `S.kv`); no
top-level side effect: `kvOpen` is called from `boot()`, the hide listeners and the channel from an
`initSongstore1()` that main.js calls (tests/boot-order.test.mjs holds main.js's order: add it there).
`BroadcastChannel`, `crypto`, `indexedDB`, `IDBKeyRange` are already in tools/split/browser-globals.txt;
`TextEncoder` and `performance` — check, add if missing.

**Call sites to move to `songLS`** (every `localStorage` call or `Object.keys(localStorage)` scan on a §3 A or B
key; line numbers are a734fcb0's; the lines on A2 families — edits, tombs, lastsync, versions, origin, comments,
save, stash, retired-edits — are **not** touched, except inside a several-prefix loop, which moves whole):

- platform: storage.js (`storageReport`, the big-drafts comment), base.js (`migrateMovedSongs` takes the store as a
  parameter; `initBase2` itself is unchanged and raw), export-core.js is injected (no change),
  mode.js first-run scan stays raw (it runs before the store and only asks "was this device used" — the old copy
  answers that until Q2; the Q2 build must change it)
- model: album-order.js (78, 124, 132, 135, 139–142), provenance.js (66, 84, 94, 112, 126, 170, 173, 204; 191
  `untitledKey` is a `local/` key: routed to localStorage by `kvMoves`, convert it anyway for the drift guard),
  versions.js (44, 151, 161, 229–233, 239, `draftKeys` 242, `draftWrite` 257–265, `draftWriteMarked` 275–289,
  `localDraftWrite` 309–332, `draftRead` 422), edits.js (100–101: notes only), rollnotes.js (778–787 ts stash and
  notes, 893), **grid.js (127, secdepth — missed by the plan)**
- import: capture.js (225, 290–308, 790, 812, 955, 1042–1043, 1080–1089, 1128, 1145, 1180–1181, 1191, 1208, 1245,
  1265–1288, 1295, 1304–1323, 1329, 1341, 1363, 1381, 1596–1603, 2126–2163; `impStoreHasRoom` 2119 keeps its raw
  probe for off and legacy mode), hub.js (225, 887), stems.js (86)
- session: song.js (401, 427), files.js (101–102, 118–127, 326, 391–421), boot.js (64 `loadable`),
  save-audit.js (85, 105, 172), export-all.js (17–18: `keys`/`get` through `songLS`, so Export everything still
  carries the stubs under the same file names and does not carry the frozen copy twice)
- sync: publish.js (359, 452, 554–558, 591–601, 705)
- ask: context.js (59, 71: `songTitleOfImpl`), tools.js (1774, 1812), bridge.js (423)
- audio: levels.js (67, 71: loud cache); render: roll.js (305, 310, 326, 330: view, range)
- ui: chrome.js (344, 702 `dirtySongs`, 712, 724, 1454, 1508, 1519–1520, 1539 + the `ready()` guard, 1597, 1777,
  2448), sheets.js (427–429, 1127, 1164, 1343–1348), **groups.js (62 — missed by the plan)**
- player: player.js (363 `playerRemoveGame`; 1188 backfill timer; the Library's "Loading" state; `playerPrefsSave`
  and the `ff1roll-lastsong` read at 1190 stay localStorage)
- stay raw on purpose, through songstore's named raw reader: storage.js 84 (the `kept` count), ui/perf.js 161
- not touched (A2 or device state): edits.js 39–205 except 100–101, coach-comments.js, note-editor.js 1464,
  study-sheet.js, versions.js 130–138 and 192–218 and 412–414, rollnotes.js 871 and 974–983, capture.js 1040 and
  1127, song.js 347, save-audit.js 93, publish.js 286, chrome.js 690 (`ff1roll-ask-` scan)

**Tests that read moved keys straight from `localStorage` or `app.store`:** player.test.mjs, effects.test.mjs,
replace-real.test.mjs, player-starters.test.mjs, album-order.test.mjs — read **and seed** through `songLS`
instead (a seed written to `app.store` after `createApp` would land in the frozen copy and never be read).
tests/harness.mjs: `opts.idb` (a fake, on by default for `edition: "player"`, `idb: false` for legacy tests),
`opts.lsLimit`, the moved-key trap.

**Docs:** NIGHT-ROLL.md — Module map entry for songstore.js; the storage.js entry; the paragraph at "A stub keeps a
song's verdict…" (reserve, backfill, report); the "big drafts" and "Local song persistence" sections where they
say stubs are in localStorage; a new short section "Song store (nr-kv)". CHANGELOG.md Unreleased line (both
repos). tools/README.md: one line each for kv-replay.mjs and phone-library.mjs. open-items.md: close "Queue:
localStorage is at its limit", add the follow-ups (Q1 the DAW; Q2 deleting the old keys, which must also change
mode.js's first-run scan; the rollback pass of §5.5 with its three rules; CarPlay's list before the store is
ready; a shorter jobs mirror if step 0 found it large). docs/README.md plan
index if it lists plans. WEB-SESSION.md, README.md, glossary: no change.

**Help / Ask tool:** nothing a listener does changes; the one new line is the first-launch progress. No help
entry. Commit message: "Ask tool: not applicable: storage migration, no new feature." The builder greps
src/player/help-corpus.js for "storage" in case an answer there describes localStorage.

**app-player (branch `stub-store`):**

- Vendoring: none in git. `build-www.sh --player` packages `$NIGHT_ROLL_REPO` into `player/www`, then
  `cap sync ios`. Tests and the dev install must point `NIGHT_ROLL_REPO` at the branch (or at main once merged;
  `tools/install-player-dev.sh` packages `daw-player` and merges origin/main into it).
- Native change for storage: **none**. IndexedDB lives in the same `Library/WebKit` folder as localStorage;
  `-nrReset` already empties it.
- Debug, simulator only: `-nrKvOff 1` in `AppDelegate.swift` `DebugLaunch.install` (a document-start script
  `window.__NR_KV_OFF = true`, like `-nrReplace`). It is the one extra flag, kept because it is the only way
  `MigrateStoreUITests` can make "an old build's" stubs on real WebKit before his phone does. Add `nrKvOff` to the
  literal flag list in `tools/check-release.sh` line 127 so a Release binary holding it fails the check.
- Debug only: the `Documents/storage.log` writer of §7.6 (inside the existing `#if DEBUG`).
- `player/ios/App/AppUITests/StartersPlayUITests.swift` (copied from app-player-retro48) and
  `MigrateStoreUITests.swift`. The test target is a file-system-synchronized group: no project.pbxproj edit.
- CHANGELOG.md line (the commit-msg hook and the changelog workflow check it).

## 9. Questions — the builder uses the default; nothing waits on Josh except Q2

- **Q1. Which apps move?** Default: the Retro Player only. The DAW keeps his compositions and his annotations in
  localStorage on purpose (written at once, so an app killed after an edit loses nothing). Example: in the DAW
  `ff1roll-notes-…/overworld.mid` is his analysis; it stays where it is. Moving the DAW's imports later is one
  constant plus a path rule, queued in open-items.
- **Q2. Deleting the old localStorage keys.** Default: never by itself. They stay for at least one release. A later
  build offers Settings › "Free 10 MB of old song cards", which first checks that every old key is in the new
  store. Needs Josh's word. Example: until then his phone shows "old copy kept (17,032 keys)" in the debug line.
- **Q3. The jobs list (`ff1roll-jobs`).** Default (review: changed): it stays in localStorage, whatever step 0
  measures. It is read and saved at init, before any store can be ready, and moving it could overwrite the list
  with an empty one (R2). If it is large on his phone, the builder queues "shorter jobs mirror" in open-items.
- **Q4. The first launch after the update.** Default: it waits 1 to 4 s with a progress line and opens nothing
  until the copy is verified. The other way (let him in at once, copy behind) could lose a change made in those
  seconds if the app were killed.
- **Q5. Bring in songs an older build wrote after the move (§5.5).** Default (review: changed): not in this build.
  Example: he goes back one build, imports a game, updates again — that game is not listed until he imports it
  again; nothing was deleted. The pass is queued; this build records what it needs (`meta["lsKeys"]`).
- **Q6. One row per key, or packed rows.** Default: one row per key (`{k, v}`). Packing by album folder is the
  last of three speed levers (§4.3), used only if the phone's "library listed" still misses the budget after the
  first two.
- **Q7. The ⚠ "storage nearly full" line.** Default: not shown once the list has moved; the debug line keeps the
  numbers.
- **Q8. Ask the system to keep the store (`navigator.storage.persist()`).** Default: yes, silently; the answer goes
  in the debug line.
- **Q9. Two tabs of the web player.** Default: each tab tells the others what it changed (`BroadcastChannel
  "nr-kv"`), so both lists stay the same. The iOS app has one page.
- **Q10. Songs outside the import folders in the Player (the starters).** Default: their small per-song keys (view,
  meter stash, loudness, range, section depth, notes) move too. A **draft** outside the import and console
  folders (`local/…`, a whole draft) does not: it stays in localStorage, written at once (R5).
- **Q11 (review). Editing-only keys (edits, Versions, deleted-note lists, coach comments, …).** Default: they stay
  in localStorage in every app; the Player does not make them. Example: if step 0 finds `ff1roll-versions-…` keys
  on his phone, that family is added to the moved list before step 3.
- **Q12 (review). Reading the line from his phone.** Default: a Debug-only `Documents/storage.log`, pulled with
  devicectl (§7.6). If the phone can only take a TestFlight build, he sends a screenshot of the in-app debug log.

## 10. Steps

Each lands by itself with the suite green. M = mechanical, J = judgment.

0. **M — Read his data, measure.** `tools/phone-library.mjs` (the sqlite / export-folder reader, taken out of
   `tools/order-audit.mjs`, which then imports it); `tools/kv-replay.mjs --report` prints `storageReport()` over his
   keys. Fill §3's sizes in this plan. Name every family in "the other 476 keys"; any A2 family with keys on the
   phone, and any unlisted family over 50,000 characters that is per-song or grows with the library, is added to
   `kvMoves` here (never `ff1roll-jobs`, R2). Proof: `album-order` tests still pass; the report's total equals
   5,232,871 characters ± what changed since.
1. **M — Launch marks.** `S.bootMarks`, the `launch:` debug line (boot.js, player.js, state.js). Proof: a
   `player` test for the line. Take the "before" numbers (§7.3) now.
2. **J — A fake IndexedDB for the vm.** `tests/fake-idb.mjs`: open/upgrade, stores, get/put/delete/clear/count,
   getAll/getAllKeys, cursor over `IDBKeyRange.bound`, transaction complete/error/abort, databases by name that
   outlive one `createApp`, and switches to fail (open, put, commit) or stop after n commits. `tests/harness.mjs`
   `opts.idb`. Proof: `tests/fake-idb.test.mjs`.
3. **J — songstore.js, modes off and live.** `kvMoves`, the Map, the write queue with the order invariant (R4),
   `flush` (true/false), `keys`, `ready`, the named raw reader, `S.kv`, `initSongstore1()` (empty until step 6).
   Not called by the app yet. Module lists (§8). Proof: `songstore` tests 1, 9, 15, 17; `modules`, `pwa`,
   `boot-order`, check.mjs.
4. **J — The migration.** `kvOpen()`: §5.1 to §5.4 with the in-transaction marker check (R1) and the cancelled
   flag (R6), the hint, `meta["lsKeys"]`, `persist()`, the progress callback. Still not called by the app.
   Proof: `songstore` tests 2, 4, 5, 6, 7, 8, 13 (first half), 18, 19.
5. **M — Call sites, in four commits** (off mode is plain localStorage, so each is behaviour-neutral), by §8's
   list — moved families only, A2 lines untouched: 5a platform + model; 5b import; 5c session, sync, ask, audio,
   render, ui; 5d player + the static drift guard (test 12). Proof after each: `night-roll`, `data-safety`,
   `player`, `player-starters`, `effects`, `replace-real`, `album-order`, `export-everything`.
6. **J — Switch it on in the Player.** `boot()` awaits `kvOpen()` before `restoreFolder()`; the waits and guards of
   §4.2 (the three timers, `recentSongsForMenu`); the Library's loading state and redraw at ready;
   `impStoreHasRoom` and the backfill's reserve in live mode; `impCaptureCommit` awaits `flush()` and fails the
   song on `false`; the hide listeners and the two-tab channel in `initSongstore1()`; `__NR_KV_OFF`;
   `setAlbumOrderPref` in try/catch; the harness gives the Player a fake IndexedDB by default, awaits the store in
   `createApp`, and traps direct access; the test files of §8 read and seed through `songLS`. Proof: `songstore`
   tests 3, 10, 13 (second half), 14, 16 and every Player suite of §7.1.
7. **M — The report.** `storageReport()` / `storageReportLine()` (§6), `window.nrStorageLine`, the ⚠ line rule
   (Q7). Proof: `songstore` test 11; `player-starters` report test updated.
8. **J — Proofs on real data.** `tools/kv-replay.mjs` in full (§7.2); the simulator replay (§7.2b, time-boxed);
   the Brave run (§7.3, §7.4). Record the numbers in this plan.
9. **M — app-player.** Adopt `StartersPlayUITests.swift`; `-nrKvOff` + its name in check-release.sh's list;
   the Debug `storage.log` writer; `MigrateStoreUITests.swift`; CHANGELOG. Proof: `nr-test app-player-stub-store
   AppUITests/StartersPlayUITests`, `…/MigrateStoreUITests`, `…/ImportBaselineUITests`, `…/ReplaceAlbumUITests`
   with `NIGHT_ROLL_REPO` set, muted; `tools/check-release.sh --player`. (Step 8's simulator replay needs this
   step's build: do 9 before 8's §7.2b part.)
10. **M — Docs.** NIGHT-ROLL.md, CHANGELOG.md, tools/README.md, open-items.md (§8). Proof: `night-roll` (drift
    list unchanged), `changelog-check`.
11. **Main session — ship.** Merge, push, CI, a step-1-only Retro Dev install for the "before" line if not taken
    yet, then the full install, then §7.6.

**Not a step — contingency if §7.3 fails on the phone, in this order:** (a) start `kvOpen()` beside the catalog
(§4.2, guards first); (b) the old step 8: a cached sorted draft-key list (dropped on any draft set or remove) and a
small read-only index per stub (capture, title, order, effect, effectUser, src, zip) for `isCaptureKey`,
`draftOrderOf`, `draftEffectOf`, `draftIsEffect`, `draftEffectUserOf`, `songTitleOfImpl`, `songTitleFor`,
`impStub` — readers only, entries frozen in the vm; (c) packed rows (Q6). Each is its own commit with test 14's
ms before and after. Reading from a Map is already cheaper per call than `localStorage.getItem`, so (b) is not
expected to be needed for parity with today.

**Removed by review:** the rollback pass (old step 10, §5.5), Web Locks, the second hash, the editing-only
families' call sites, CarPlay's wait.

## 11. Risks left open

- **The phone's IndexedDB load time is a guess** until step 1 and step 9 measure it. Contingency: Q6.
- **A missed call site** reads the frozen old copy or writes where nothing reads. Guards: the static test, the vm
  trap, the zero-write spy. A call that builds its key in a way the static test does not recognise is the gap.
- **IndexedDB is now the only live copy of the song list** (after Q2 the only copy at all). It can be cleared with
  the site's data. The notes and chip bytes have always been exposed the same way.
- **A rollback after the move** shows the library as of the move; songs imported since reappear on update. Songs
  imported **under the old build** after the move — or in a stale tab of the web player left open across the
  update — are not listed by the new build until imported again (§5.5, cut from this build, queued).
- **Reviewer, not resolved: WebKit eviction.** I could not test whether WKWebView, short of disk space, can remove
  an origin's IndexedDB while its localStorage survives, nor what `persist()` answers there. If it can, the song
  list becomes as exposed as the notes already are, and the kept old keys are the fallback for one release only.
  The builder records `persist()`'s answer from the simulator and the phone; Q2 should not be offered until that
  answer is known.
- **Reviewer, not resolved: the fake IndexedDB is hand-written** (the repo's only dev dependency is Playwright).
  A fake that commits or orders transactions unlike WebKit would let tests 5, 13 and 15 pass on a wrong model.
  `tests/fake-idb.test.mjs` runs storage.js's own code against it; `MigrateStoreUITests` and §7.2b are the checks on
  the real thing. If §7.2b is dropped for time, the phone is the first real-data run on WebKit.
- **Reviewer, not resolved: reading the phone while he travels.** `storage.log` needs a Debug build and devicectl
  reach. Over TestFlight only a screenshot of the in-app debug log proves §7.6.
- **Reviewer: the sweep's line numbers** are a734fcb0's, from one grep of `localStorage`. A key built far from its
  `localStorage` call (a helper returning a key, then used lines later) can still be missed by eye; the vm trap
  (writes and reads of moved keys throw in live mode) is the real net, so every Player suite must run with it on.
- **Prefs on a phone whose localStorage stays full** may not be kept (repeat, shuffle, last song) until the old
  keys are deleted. With 10,000 characters free they fit; with 0 they do not.
- **What the other 476 keys are** (2.2 MB) is not known. If they are mostly `nr-imp-trash-*` they move; if a
  family not on the list is large, step 0 adds it before step 3 fixes the lists.
- **Whether the Player can make `local/` drafts** no longer matters (R5): such a draft never moves; it stays whole
  in localStorage. On a phone whose localStorage is still full until Q2, a new `local/` draft falls to
  `localDraftWrite`'s own stub path, as today.
- **`initBase2`'s old path migrations write localStorage unguarded.** On a full store with an old-path key they
  would throw during init. His phone has no such key (the app boots today). Step 5a puts each wave in its own
  try/catch and changes nothing else in them.
