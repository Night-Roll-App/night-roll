# Retro Player: favorites and playlists (retro-player#14)

Plan only. Web layer only (this repo); no Swift, no simulator. Branch `playlists`, changelog `changelog.d/playlists.md`.
Style guide: `nr/style-guide/README.md` + `tokens.json` (read first; every UI choice below is meant to fit it).

Criteria (Josh's words, unchanged): AC1 heart on the playing song and every song row, Favorites entry in the Library
plays and shuffles · AC2 press and hold a song (or its ... menu) > Add to playlist, pick or make new, a Playlists tab
with song counts · AC3 rename, drag reorder, remove songs, delete (asks first, in-app sheet), never deletes a song ·
AC4 Next/Previous/Shuffle/Repeat follow the playlist, also lock screen and CarPlay · AC5 device database, survives
relaunch and a re-import of a changed zip · AC6 tests: add, remove, reorder, play order, survival across a re-import.

## 1. What the code says today (read 2026-12-21)

- A song's id everywhere in the player is its **path** (`albums/<console>/<game>/<file>.mid`, or a bundled catalog
  path): the queue (`S.albumRun.list` = `[[title, path]]`), Recent, listen rows (`listen.js`, "Keyed by the song's path").
- The queue is already list-agnostic: `albumPlayIdx` (session/album.js:68) loads any path; `albumAdvanceImpl`
  (album.js:127) does repeat all/one/off on `run.list`; `playerSetShuffle` (player.js:410) reshuffles
  `S.player.queueOrig`. A cross-game list plays with no change there.
- What assumes one game: `playerQueueResync` (player.js:276) and `playerQueueFromCurrent` (player.js:372) rebuild the
  queue from the **game** of the current song; `renderQueue`'s line "Starting a song lines up the rest of <game>"
  (player.js:1689); `nowPlayingCarPlayHooks` (nowplaying.js:72, player.js:2051) knows games only.
- The update rule (capture.js:1070-1213): a changed zip is found by content (`impReplacePlan`, :1128);
  `impReplaceFinish` (:1166) maps each old song to its successor in `moved[oldKey] = newKey`: **the new song from the
  same file (`draft.src`), else the one at the same place (`order`)** (:1174). A song captured again under the same key
  keeps its key (`keep.has(o.key)`, :1170; `impHaveSkip` :1460 also keeps the key). The move is applied by
  `impTrashApply` (:1336), which is idempotent and is run again at launch for a move a crash cut short
  (`impTrashPurge` :1409); it already moves Recent and the last song by `rec.moved`. The live queue is moved in
  `impReplaceFinish` (:1194-1203). Undo (`impTrashUndo` :1363) puts the old songs back beside the new ones.
- **Listen rows do not follow a replace**: nothing in capture.js touches `nr-listen`; a replaced song's time stays
  under its old path. Cloud state follows by set id + source file, not path (cloud-state.js:12-15). (See Q8.)
- `playerMenuShow` writes `it.label` with `innerHTML` ("labels are this module's own words, never a title",
  player.js:1098). A playlist name is the user's text: it must not go through that line.
- Help already has an entry with id `playlists` that is about `.m3u` files (help/help.html:28).
- Song rows are a single `<button>` (`psSongRow`); a second control beside one is done with a wrapper row
  (`.psfxrow` + `.psfxmove`, css/app.css:1941). Hold menus exist only for imported games (`playerHoldable` :1616,
  `playerTrackMenuItems` :1064 return nothing for a bundled game).

## 2. Data model and storage

New module `src/player/lists.js` (layer 4, no DOM): the model and the store. UI stays in `player.js` (it needs that
module's private row and sheet helpers).

- Key: **`nr-lists`** through `songLS`, added to `KV_NAMES` (platform/songstore.js:28) so it lives in IndexedDB
  "nr-kv", never localStorage. Shape:
  `{v: 1, fav: [path, ...], lists: [{id, name, at, songs: [path, ...]}]}`; `id` = base36 time + 3 random chars;
  `fav` in the order added.
- State: `S.lists = {data: null, early: []}`. As listen.js: nothing is written before the stored copy is read
  (`songLS.ready()`); changes made before that wait in `early` as operations and are replayed on load. Every change
  after load writes at once and calls `songLS.flush()` (changes are single taps, not a tick).
  - (review 2) An early operation records the **result**, never a flip: `["fav", path, true|false]`,
    `["add"|"remove", listId, path]`. Before the load every heart draws off, so a replayed "toggle" would take a stored
    favorite out. A new list made early keeps its id through the replay.
  - (review 2) Every reader and `listsMove` call `listsLoad()` first (as `listenRows` does), so the first use after the
    store answers loads it. Before the load the Favorites page, the Playlists tab and a playlist page say "Loading…",
    never their empty line. When the load lands `initLists1` draws again: `playerBar()` (the dock heart) and
    `playerSheetRender()` when the sheet is open (the existing `libRedraw` only draws the Library tab).
- A song is in a list once (the queue finds its place by path; a duplicate breaks shuffle and the index). Adding it
  again says "already in <name>".
- Titles and games are never stored: resolved on draw from `playerGames()` through one path -> game map
  (`listsResolve(games, paths)` -> `[{title, path, g}]`), so a renamed or re-imported song shows its current title.
- Limits: name 1-60 characters after trim; a name already in use (any case) is refused with a line under the field.
- **Re-import**: `listsMove(moved, gone)` called from `impTrashApply` beside the Recent block (so it also runs for a
  move finished at launch, and twice is harmless): every entry whose path is in `gone` becomes `moved[path]`; if the
  successor is already in that list the duplicate is dropped (first place kept). A same-key recapture needs nothing.
  - (review 1) A path in `gone` with **no** `moved[path]` stays in the store as it is (hidden; back on Undo). Do not
    copy the Recent block's rule beside it ("a song with none leaves the list").
  - (review 1) `listsMove` changes the store only. It never calls `listQueueResync` and imports nothing from
    player.js: `impReplaceFinish` already moves the run and `queueOrig` path by path (:1194-1203) right after
    `impTrashApply`, and a launch has no run.
- **A list entry whose song is no longer in the library (picked): it stays in the store, hidden.** Hidden = not
  listed, not counted, not queued. It comes back by itself when the song does (the game imported again under the same
  path, or Undo of a replace). Reason: Remove game and a replace are both undoable and listen rows already behave this
  way; dropping on sight would make a remove-and-reimport silently empty a playlist. A list page with hidden entries
  says so in one grey line: "2 songs are not on this iPhone. They return when their game is imported again." Deleting
  the playlist, or removing a visible song, is the only way an entry leaves.
- **iCloud: no. Lists are device only** (default, Q1). cloud-state keys songs by set id + file, so syncing needs a
  second identity; not this story. The Playlists tab and the help entry say "kept on this iPhone/iPad".
- Clear caches (space.js) and Remove game must not touch `nr-lists`; `playerRemoveGame` already only removes drafts.

## 3. Screen design

Words: sentence case, no emoji, buttons say what happens. Icons are inline stroke SVG in `PICO` (add `heart`, `plus`,
`grip`, `pencil`). Every control 44pt on touch.

**Heart.** One builder `psHeart(path)`: a 44pt icon button, outline in `dim` when off, filled `accent` when on (accent
= selected control; never gold), `aria-pressed`, label "Add <title> to favorites" / "Remove <title> from favorites".
State is shape + pressed, not colour alone. A tap updates every heart of that path in place (no sheet redraw, no
scroll jump) and calls `playerBar()`. (review 5) "Every heart" comes from a registry, `S.player.hearts` (path -> the
buttons `psHeart` made, emptied at the top of each `playerSheetRender`; the dock's is `$("playerfav")`), as
`S.player.creditRows` and `S.player.queueLine` do. Not `querySelectorAll`: the vm harness's answers `[]`
(tests/harness.mjs:124), so T1 could not see the update.
- Dock: `#playerfav` in `#playerbar` right after `#playernowbtn` (beside the playing song's title). No song open:
  shown, disabled. Must fit the landscape-phone slim strip and the portrait dock (judgment, step 5).
- Rows: a new wrapper `psSongLine(row, g, path)` -> `div.pssongrow` = the existing song button + heart + "…"
  (label "More for <title>"), as `.psfxrow` does. Used on: game page songs, Favorites page, playlist page, Most played
  songs, search hits, Recent rows, Up next's NOW PLAYING row. Effects rows keep their "Song" button and get no heart
  (Q4); their press-and-hold sheet still has the favorite line.

**Song "…" / press and hold.** Now on every game's rows, bundled too (`playerHoldable` loses its `g.local` early
return). Sheet (`playerMenuShow`): "Add to favorites" or "Remove from favorites" · "Add to playlist…" · on a playlist
page "Remove from this playlist" · then, imported games only, the existing Move and Composer lines.

**Add to playlist sheet.** Head: song title, game. A checkbox line per playlist (name, "12 songs" in grey, ticked when
the song is in it; a tap adds or removes and the sheet closes with "added to <name>" / "removed from <name>" on the
status line) · last line "New playlist…" (plus icon). Names go in by `textContent`: add `it.text` (and `it.meta`) to
`playerMenuShow`, never `it.label`.

**New playlist / Rename.** The Composer form's pattern (`psform` in the same sheet): label "Playlist name", text
field, Primary "Create" (from a song: "Create and add") or "Save", Secondary "Cancel". Empty or taken name: Primary
disabled (shown), reason in the hint line. Return = Primary. Focus by `softFocus`.

**Favorites entry in the Library (AC1).** A "Favorites" button (heart icon) beside "Most played" in the tools row;
opens Library > Favorites: `S.player.libGame = PLAYER_FAV ("fav")`, same route as `PLAYER_MOST` (so it reopens after a
relaunch). Page: "‹ Library", title "Favorites", grey "12 songs · kept on this iPhone", Primary "Play", Secondary
"Shuffle", then song rows (number, title, game under it, heart, "…"), newest first. Empty: "No favorites yet. Tap the
heart on a song."

**Playlists tab (AC2).** A new `PLAYER_TABS` entry `"playlists"` after `"library"`, tab text "Playlists", `#ptab-playlists`
in index.html. List: a "Favorites · 12 songs" row first (opens the same Favorites page with "‹ Playlists"), then each
playlist A-Z: name, "8 songs" in grey, one "…" (Play, Shuffle, Rename…, Delete playlist…). A Secondary "New playlist"
button at the top (the sheet's Primary is ＋ Import). Empty: "No playlists yet. Press and hold a song, or tap its …,
then Add to playlist." Open list kept in `nr-player-plopen` (reopen what was open). Six tabs must stay one line at
390 wide; `#playertabs` already wraps, so if it wraps at 375 tighten padding before accepting two lines (step 6).

**Playlist page.** "‹ Playlists" and "…" (Rename…, Delete playlist…) · name · "8 songs · 3 games" · Primary "Play",
Secondary "Shuffle", Secondary "Edit" · rows as Favorites (tap plays from that song, the rest of the playlist after
it). Hidden-entry line when there are any.

**Edit mode (AC3).** "Edit" becomes "Done" (the `renderMarkPage` precedent). Each row: a grip handle, title + game,
"Move up", "Move down" (icon buttons, labelled, disabled at the ends), "Remove" (trash icon, label "Remove <title>
from this playlist"). Narrow rows wrap the buttons under the title (`.psfxrow` flex-wrap).
- Drag: pointer events on the grip only (`touch-action: none`, `setPointerCapture`), the row follows the finger, a gap
  shows where it lands, the body auto-scrolls near its edges, Escape or pointercancel puts it back. Drop =
  `listReorder(id, from, to)`. Pure `listDropIndex(tops, heights, y)` so the vm harness can test it.
- Without drag: the two arrow buttons; with the grip focused, Arrow Up / Arrow Down move the row and focus stays on
  it; each move is said in an `aria-live` line ("<title>, 3 of 8").
- Remove takes the song out of the playlist at once (nothing is lost: the status line says "removed from <name>, still
  in your Library"). No question for it.

**Delete (AC3).** `appConfirm("Delete this playlist?", "<name> and its list of 8 songs go from this iPhone. The songs
stay in your Library.", "Delete playlist", "Keep", {danger: true})` (`opts.danger` is the style guide's Destructive answer,
ui/chrome.js:276). The "…" line that leads there is plain (red never at rest).

## 4. Play order

- `playerQueueStart(songs, idx, src)`: third argument `src = {kind: "game" | "list" | "fav" | "one", id}`; default
  `"game"` so every existing caller is unchanged. Stored in `S.player.queueSrc` and in `nr-player-qsrc` (device pref).
  `albumClear` paths in the player ("Clear", remove game) reset it.
- Play / a row tap on a list page: `playerQueueStart(listSongs, i, {kind, id})` with the resolved, visible songs in
  list order. Shuffle: `playerSetShuffle(true)` then start at a random song, as `playerShuffleGame`.
- **`playerQueueResync` must change**: today a playlist whose songs all come from one game would be replaced by that
  whole game on any effects move or mode change (the `others.every(inGame)` test passes). New first line: if
  `queueSrc.kind` is `list` or `fav`, hand over to `listQueueResync()` and return; (review 4) kind `one` returns too
  (the game rebuild runs for kind `game` only).
- `listQueueResync()` lives in player.js (called after every add, remove, reorder, delete; **not** from `listsMove`,
  review 1): no restart; the playing song
  plays on even if it was just removed; `queueOrig` = the list as it is now; unshuffled: that order, with the playing
  song kept at its old place if it left the list; shuffled: the current run order minus what left, newcomers at the
  end (the same rule as the game resync). Deleting the playing playlist leaves the queue as it stands and sets
  `queueSrc` to `"one"` kind so nothing rebuilds it.
- (review 3) **A playing song that left its list** (the heart tapped off on the dock while Favorites plays is the
  common case) is in `run.list` but not in `queueOrig`. Two changes, both in player.js:
  - `playerSetShuffle`: when the rebuilt `run.list` does not hold the playing path, put it back (shuffle on: first;
    off: at `min(old idx, length)`) before `run.idx` is found. Today `findIndex` gives -1, `run.idx` becomes 0, Up
    next names another song as NOW PLAYING and Next skips one.
  - `listQueuePrune()` from the 500 ms tick (beside `impSwapDue`, player.js:2073), kinds `list` and `fav` only: an
    entry of `run.list` that is neither in `queueOrig` nor the playing path is taken out and `run.idx` set again.
    Without it the removed song stays in the run and Repeat all plays it again on the next lap.
- **`playerQueueFromCurrent` must change**: Next/Previous with no run (after a relaunch): if `nr-player-qsrc` names a
  list that still holds the current song, the queue is that list; else the game, as today.
- Next / Previous / Repeat / Shuffle: no new code paths. `playerNext`, `playerPrev`, `albumAdvanceImpl`,
  `playerSetShuffle` work on the run. Repeat all wraps inside the playlist, one repeats the song, off stops after its
  last song.
- Lock screen: remote commands call `playerNext` / `playerPrev` / `playerToggle` (player.js:2050) and so follow the
  run. Metadata stays the song's own game as album (correct for a now-playing card).
- CarPlay, web side: `window.nrCarPlayPlay(id, index)` also accepts `"fav"` and `"list:<id>"`; a new
  `window.nrCarPlayLists()` returns `[{id, title, songs: [titles]}]` (Favorites first). `nrCarPlayLibrary()` keeps its
  shape (the shell parses it). The shell showing these in the car is native work: stays open.
- Words: Up next's reason line and `#playergame`/strip position say the source: "Playing from <playlist name>" /
  "Playing from Favorites" in place of "lines up the rest of <game>".

## 5. Sweep list

| Place | Change |
|---|---|
| Game page rows (songs) | heart + "…"; bundled games get the hold sheet too |
| Game page effects rows | no heart; hold sheet has the favorite and playlist lines |
| Most played > Songs rows | heart + "…" |
| Search hits and Recent rows | heart + "…" (same wrapper) |
| Up next | heart + "…" on NOW PLAYING; source line names the playlist |
| Dock, landscape strip, portrait dock | `#playerfav` |
| Library now-playing strip | unchanged (Q5) |
| Mark sound effects page | unchanged (a tool page) |
| `playerQueueResync`, `playerQueueFromCurrent`, `playerRemoveGame` | section 4; remove game also runs `listQueueResync` |
| capture.js `impTrashApply` | `listsMove(rec.moved, gone)` (store only, no queue resync: review 1); nothing in `impTrashUndo` (entries already point at the successors, which stay) |
| CarPlay web hooks | `nrCarPlayPlay` ids, `nrCarPlayLists` |
| Cloud state | none: device only; say so in help and on the tab |
| Storage: `KV_NAMES`, tests/songstore.test.mjs:31 list, space.js Clear caches | add `nr-lists`; confirm Clear caches leaves it |
| Help | new entries `favorites` and `my-playlists` in help/help.html (playback section, touch first, keyboard after); retitle the `.m3u` entry so "playlist" questions do not land on it (check tests/player-help.test.mjs first), and (review 7) take out its last sentence "The player has no playlists of its own to build: what plays after a song is Up next", which this story makes false; `PLAYER_HELP_ACTIONS` `show_favorites`, `show_playlists`; then `node tools/build_help.mjs` |
| Drift keywords | "Favorites", "Add to playlist…" in tests/night-roll.test.mjs FEATURES |
| Ask | one action `playlist {op, name}` in src/ask/actions.js: favorite, unfavorite, add (current song), new, play, shuffle, list, show. Rename, reorder, delete: commit message "not applicable: on-screen edits; delete needs the in-app question". Then `node tools/build_ask_help.mjs && node tools/build_help.mjs`, docs/ai-parity.md |
| Module lists | `src/player/lists.js` in index.html modulepreload and sw.js `APP_MODULES` (bump `SW_VERSION`); `node tools/split/check.mjs` |
| Test runner | (review 6) add `"lists"` to `FILES` in tools/run-tests.mjs: a test file not listed there makes every run exit 1 before any test |
| Existing tests naming tabs | tests/player-help.test.mjs:254 (`PLAYER_TABS`), markup checks at player.test.mjs:881 |
| Docs | NIGHT-ROLL.md player part + module map; docs/architecture/retro-player.md (one line); open-items.md (native CarPlay lists, Q8) |

## 6. Done-test

Tests in a new `tests/lists.test.mjs` (`node tools/run-tests.mjs lists`, after `"lists"` is in that file's `FILES`:
review 6), `createApp({edition: "player"})`. Names:

- T1 `lists: a heart adds and removes a favorite on a song row, the dock and Up next; Library › Favorites plays and shuffles them`
- T2 `lists: press and hold or … › Add to playlist picks one or makes a new one; the Playlists tab lists them with their song counts`
- T3 `lists: rename, reorder (drop index, the arrows, the keyboard), remove a song; delete asks first in an in-app sheet and no song leaves the Library`
- T4 `lists: a playlist across games is the queue: Next, Previous, Shuffle and Repeat stay in it, from nr-remote-command and the car's hooks too`
- T5 `lists: a one-game playlist is not turned into the whole game by a resync; an edit while it plays follows without a restart`
- T6 `lists: stored through songLS as nr-lists, nothing written before the store answers, back after a relaunch`
- T7 `lists: a changed zip replaces its album and the lists follow each song to its successor; no successor = hidden, back on Undo; a launch finishing a cut-short move moves them too`
- T8 `lists: a playlist name is text, never markup` (a name with `<img onerror>` in the sheet and on the tab)

Harness notes (review 6): T6 opens with `createApp({edition: "player", idb, awaitStore: false})` (the default awaits
`kvOpen()`, so nothing could happen "before the store answers"), makes its changes, then `await app.run("kvOpen()")`;
the relaunch is a second `createApp` given the same `idb` (`makeFakeIdb`). T6 also covers review 2: a stored favorite
tapped on again before the load is still a favorite after it. T8 asserts the element's `textContent` equals the whole
name, tag and all (the fake DOM's `innerHTML` strips tags from `textContent`, harness.mjs:145, so a name sent through
`innerHTML` fails that). T5 adds review 3: the playing song removed from its list, then Shuffle on and off (NOW
PLAYING stays that song), then Repeat all through one lap (it does not play again). T7 adds review 1: a replace while
a playlist plays leaves no path twice in `S.albumRun.list` or `S.player.queueOrig`.

Screenshots: headless Chromium only, the player edition of the web build, muted, at iPad (1024x768) and phone
(390x844). Songs: the bundled Night Roll Originals and Starters, plus `tests/fixtures/free/starter-nes.zip` imported
for one imported game. Never Josh's songs.

| AC | Proof |
|---|---|
| AC1 | T1. Shots, both widths: (a) game page with one heart on; (b) dock with the heart on while that song plays; (c) Library list showing the Favorites button; (d) Favorites page after Play (Up next says "Playing from Favorites"); (e) Favorites page after the heart is tapped off (song gone, still on its game page) |
| AC2 | T2, T8. Shots, both widths: (a) a song's "…" sheet; (b) Add to playlist with two playlists, one ticked; (c) New playlist form, empty (Create disabled) and filled; (d) Playlists tab with Favorites and two playlists and their counts; (e) Playlists tab empty state |
| AC3 | T3. Shots, both widths: (a) playlist page; (b) Edit mode; (c) Edit mode after one Move down (order changed); (d) Rename form; (e) Delete question; (f) Playlists tab after Delete, and the game page still listing the songs. Drag itself: one phone-width recording or before/after pair made with real pointer events |
| AC4 | T4, T5. Shots: a three-game playlist playing, Up next tab at both widths before and after Next (order = the playlist's), and with Shuffle on. Lock screen and CarPlay: web layer only (T4 dispatches `nr-remote-command` next/prev and calls `window.nrCarPlayPlay("list:<id>", 1)`). **Not proved: the real lock screen and the car; native proof stays open** |
| AC5 | T6, T7. Browser: make a favorite and a playlist, **reload the page**, shot of the Playlists tab and the Favorites page (same content), both widths. Re-import of a changed zip: T7 only (vm); say "not proved on a device" |
| AC6 | T1+T2 (add), T1+T3 (remove), T3 (reorder), T4+T5 (play order), T7 (survival across a re-import); `npm test` green; CI checked after the push |

**UI review walk** (the reviewer's screens, each at iPad and phone width, first-time user): 1 game page with hearts ·
2 song "…" sheet · 3 Add to playlist sheet · 4 New playlist form · 5 Library with the Favorites button · 6 Favorites
page, full and empty · 7 Playlists tab, full and empty · 8 playlist page · 9 Edit mode incl. a reorder and a remove ·
10 Rename · 11 Delete question · 12 the dock and Up next while a playlist plays · 13 the same after a reload.

## 7. Questions (the builder uses the default)

1. Sync lists to iCloud? **Default: no, device only; the tab and help say so.**
2. Favorites order? **Default: newest first, and that is the play order.**
3. A ticked playlist in the Add sheet: tap removes? **Default: yes (it is a checkbox; one tap undoes it).**
4. Hearts on sound-effect rows? **Default: no heart there (the row already has "Song"); the hold sheet can favorite one.**
5. Heart on the Library's now-playing strip? **Default: no; the strip stays two controls.**
6. Favorites also in the Playlists tab? **Default: yes, first row, same page.**
7. Entries whose song left the library? **Default: kept, hidden, with the one grey line (section 2).**
8. Listen rows do not follow a replace today (section 1). **Default: not fixed here; add a to-do in open-items.md (the
   same `impTrashApply` hook would do it).**
9. Same song twice in a playlist? **Default: no.**
10. CarPlay list of playlists in the car? **Default: web hooks only; the Swift side is a separate story.**

## 8. Steps

Each lands by itself with its tests green and `node tools/split/check.mjs` passing.

1. **Store and model** (mechanical). `src/player/lists.js`: load/parse/save, `early` replay, fav toggle, list
   create/rename/delete/add/remove/reorder, `listsResolve`, `listDropIndex`, `listsMove`. `S.lists` in src/state.js;
   `nr-lists` in `KV_NAMES`; index.html modulepreload, sw.js `APP_MODULES` + version; `initLists1` from `initPlayer1`.
   `"lists"` in tools/run-tests.mjs `FILES` (review 6). Early operations as results, load on first use (review 2).
   Tests: T6, model halves of T1-T3; tests/songstore.test.mjs list.
2. **Re-import hook** (judgment: the hidden rule, duplicates after a move, the launch path). capture.js
   `impTrashApply`. `listsMove` is store only (review 1). Test: T7, modelled on player.test.mjs:2849, :2970 and :3005.
3. **Queue source** (judgment). `playerQueueStart` third argument, `S.player.queueSrc`, `nr-player-qsrc`,
   `playerQueueResync`, `listQueueResync`, `playerQueueFromCurrent`, `playerRemoveGame`, CarPlay hooks, the Up next and
   bar words; `playerSetShuffle` and `listQueuePrune` for a playing song that left its list (review 3). The game
   sentence in `renderQueue` stays in the source for kind `game` (player.test.mjs:870 matches it). Tests: T4, T5; the existing queue tests (player.test.mjs:674, :853, :3005) stay green untouched.
4. **Safe text in sheets** (mechanical). `it.text` / `it.meta` in `playerMenuShow` (set by `textContent`). Test: T8.
5. **Hearts** (judgment: dock fit at phone portrait, phone landscape, iPad). `PICO.heart`, `psHeart`, `psSongLine`,
   `#playerfav` in index.html + css/app.css, rows on the game page, Most played, search, Recent, Up next; hold sheet on
   every game; the `S.player.hearts` registry (review 5). Test: T1 (row and dock halves). Check `.pssong` / `data-path` users (`playerComposerOpen` back focus,
   `S.player.creditRows`).
6. **Favorites page and the Library entry** (mechanical after 5). `PLAYER_FAV`, `renderListPage`, the tools-row
   button, Play / Shuffle. Test: T1 complete.
7. **Playlists tab, Add sheet, New / Rename forms** (judgment: six tabs on a phone). `PLAYER_TABS`,
   `PLAYER_TAB_NAMES`, `#ptab-playlists`, `renderPlaylists`, `playerAddToListOpen`, `playerListNameOpen`,
   `nr-player-plopen`. Tests: T2; update player-help.test.mjs:254.
8. **Playlist page, Edit mode, delete** (judgment: drag feel, scroll at the edges, focus after a move). Test: T3.
9. **Help, drift, Ask, docs** (mechanical). Sweep rows "Help", "Drift keywords", "Ask", "Docs";
   `changelog.d/playlists.md`. Tests: tests/night-roll.test.mjs FEATURES, tests/player-help.test.mjs.
10. **Proof** (judgment). `npm test`; screenshots of section 6; then the UI review (separate reviewer, running page and
    screenshots only, its brief starts "UI review:" and names the style guide; at most 2 rounds, then one short
    confirmation pass on the last round's fixes); push; check CI.

## Plan review (2026-12-21)

Read against the worktree at 433ef2ea: player.js, listen.js, nowplaying.js, session/album.js, capture.js (replace,
trash, undo, purge), songstore.js, ui/chrome.js `appConfirmImpl`, help/help.html, tests/harness.mjs, tests/player.test.mjs,
tools/run-tests.mjs. Seven findings; the steps they change are edited in place above and marked "(review n)".

1. **A replace while a playlist plays puts the successor in the queue twice.** `impReplaceFinish` calls
   `impTrashApply` (capture.js:1192) before it moves the run (:1194-1203). With `listsMove` inside `impTrashApply`
   calling `listQueueResync`, the resync sees the run still on the old path and the list already on the successor: it
   keeps the old path "at its old place" beside the successor, and the requeue that follows turns the old path into
   the successor too. The plan itself says a duplicate breaks shuffle and the index. Also unsaid: what a `gone` path
   with no successor becomes (the Recent block next to it drops such a song). **Fix:** `listsMove` changes the store
   only and never resyncs the queue (the existing requeue is source-agnostic and does both orders; a launch has no
   run); an entry with no successor stays as it is. This also keeps capture.js from needing player.js through
   lists.js. Sections 2, 4, 5, step 2, T7.
2. **Changes made before the store is read can undo stored data, and the first screen can lie.** Before the load
   every heart draws off, so an early "toggle" replayed on load removes a stored favorite. Nothing redraws when the
   load lands (`libRedraw`, player.js:2087, draws the Library tab only), so a Playlists tab or Favorites page open
   through the load shows "No playlists yet" / "No favorites yet" over a full store, and the dock heart stays off.
   **Fix:** early operations record the result (on/off, add/remove); readers and `listsMove` load on first use;
   "Loading…" before the load; `initLists1` redraws the bar and the open sheet after it. Section 2, step 1, T6.
3. **A playing song removed from its list breaks Shuffle and comes back under Repeat all.** After the removal it is
   in `run.list` but not in `queueOrig`. `playerSetShuffle` (player.js:410) rebuilds `run.list` from `queueOrig`,
   `findIndex` is -1, `run.idx` becomes 0: Up next shows another song as NOW PLAYING and Next skips one. And nothing
   takes the removed song out of the run once it ends, so Repeat all plays it again each lap. Tapping the dock heart
   off while Favorites plays is exactly this. **Fix:** `playerSetShuffle` puts the playing path back when the rebuilt
   list lacks it; `listQueuePrune()` on the 500 ms tick drops run entries that are neither in `queueOrig` nor
   playing. Section 4, step 3, T5.
4. **Kind `one` is still rebuilt.** Section 4 sets `queueSrc` to `one` after the playing playlist is deleted "so
   nothing rebuilds it", but the new first line of `playerQueueResync` only returns for `list` and `fav`; for `one`
   the game test below it still runs and a one-game leftover becomes the whole game on the next effects move or
   cloud-state change (cloud-state.js:263). **Fix:** the game rebuild runs for kind `game` only. Section 4.
5. **"Updates every heart of that path in place" cannot be tested by a DOM query.** The harness's
   `querySelectorAll` returns `[]` (harness.mjs:124), so T1 would pass or fail for the wrong reason. **Fix:** a
   registry of heart buttons by path on `S.player`, as the credit rows have. Section 3, step 5.
6. **The test file does not run as named.** tools/run-tests.mjs refuses to start while a `tests/*.test.mjs` is not
   in its `FILES` (every run, `npm test` and the pre-push hook included, exits 1), and `run-tests.mjs lists` answers
   "unknown test file". T6 cannot see "before the store answers" with the default `createApp`, which awaits
   `kvOpen()`. T8 needs an assertion the fake DOM can make. **Fix:** `"lists"` in `FILES`; T6 with
   `awaitStore: false` and a shared `idb` for the relaunch; T8 on `textContent`. Sections 5, 6, step 1.
7. **Help would contradict the feature.** The `.m3u` entry (help/help.html:28) ends "The player has no playlists of
   its own to build: what plays after a song is Up next". Retitling it leaves that sentence. **Fix:** delete it in
   the same edit (then `node tools/build_help.mjs`). Section 5.

**Not raised**
- Re-import matching: `listsMove` on `rec.moved` inside `impTrashApply` is the update rule as coded (same file, else same place) and does run for a move finished at launch (`impTrashPurge` runs after `kvOpen`, only when `absentIsGone`); a second run is harmless because a successor is never in `gone`.
- A zip that swaps two songs' titles recaptures both under each other's key, so a list entry (like Recent and the queue today) stays with the key, not the file. That is the existing rule's own limit, not this story's.
- Undo of a replace: entries stay on the successors, which stay; unmoved entries show again. Correct as planned.
- Writing before the read cannot replace the stored copy (same guard as listen.js); a damaged `nr-lists` starts empty, as `nr-listen` does.
- Two browser tabs of the web player each write the whole `nr-lists`; last one wins, as with `nr-listen`.
- Next / Previous / auto-advance / Repeat on a cross-game list need no change: `albumPlayIdx`, `albumAdvanceImpl`, `playerNext`, `playerPrev` only read `run.list`; the lock screen and headphone commands call the same two functions (player.js:2050).
- `playerRemoveGame` already filters the run and `queueOrig`; `impReplaceFinish` already moves both.
- Delete uses `appConfirm` (an in-app sheet, title and body by `textContent`): it fits "no native dialogs" and a name with markup is safe there.
- Citations checked and right: player.js:276, :372, :410, :1064, :1098, :1616, :1689, :2051; album.js:68, :127; capture.js:1128, :1166, :1170, :1174, :1194-1203, :1336, :1363, :1409, :1460; songstore.js:28; help.html:28; chrome.js:276; player-help.test.mjs:254; songstore.test.mjs:31. player.test.mjs:881 is inside the Up next test (the tab markup check); the edition markup test is :783.
- Hidden entries can only leave by deleting the playlist (Q7), six tabs on a phone, the dock's fit: UI questions for the UI review.
- Real lock screen, CarPlay list in the car, re-import on a device: the plan already says "not proved".
