# Night Roll (the DAW): the Retro Player's box art where a game's songs are listed

Josh, msg #783 (verbatim): "Could you bring the images that we brought to the retro diff? Can you bring those to Night
Roll somehow?" (Retro Player covers: to-do #408, commits ea8b6321, c0bee2fe, 31bd0357; he tested them in every retro
game, #771.) Msg #785: "We have video game imports for the piano app and the guitar app too, so might as well bring those
there." (Separate repos, native Swift: handed off at the end of this plan, not built here.)

## Where game music shows in Night Roll

The Open sheet (`#songsheet`, src/ui/chrome.js renderSongGroups / renderFolder): All folders → a system folder
(NES, SNES, …) → a game's folder (an album: published `albums/<sys>/<game>/` or an import only on this device) → its
songs. A game's folder is exactly the Retro Player's game: `playerGames()` builds the same list from S.CATALOG and the
local folders (id `pub:<album>` / `loc:<folder>`; folder = `g.dir` / `g.folder`). So the DAW can use the Retro's rows,
store, lookup and strip unchanged: one code path, keyed by the same ids.

## What the DAW gets

1. **A game's folder** (renderFolder of a folder that is a game with a box-art system): under the ‹ row, the Retro's
   cover strip (`coverStripEl(g)`) — one picture, or 2+ region boxes with dots and "Japan · 2 of 4"; a swipe makes that
   box the game's cover (same rule as Retro); a tap opens the full-screen viewer (pinch 1–5×, pan, double tap, ✕/Esc).
   `coverAltsOpen(g)` downloads the region boxes as on Retro's game page.
2. **A system folder's game rows** get a small cover (36 px, `coverFill` span with data-cover, so a picture arriving
   later swaps in place) left of the name; drawn cover when none.
3. **Settings › Other › Covers**: the Retro's COVERS block (`coversSettingsBlock`) — Find covers / Off, Find covers,
   Look again for all, Covers for all games (Default/USA/Japan/Europe), the count line, the credit.
4. **Ask** `covers {op}` works in the DAW too (it errors outside the Retro today).
5. Help sheet entry (Open sheet / songs section), docs/HELP.md regenerated, drift keyword, ai-parity row, CHANGELOG,
   open-items, NIGHT-ROLL.md covers paragraph.

## What stays the Retro's alone
- Its launch scan of the whole Library. The DAW looks up lazily: a game is queued when the Open sheet shows it (a system
  folder's rows, or its own folder) — `S.covers.seen` (ids shown this session). Settings / Ask find, again, region act
  on every game (an explicit tap), as on Retro.
- The game "…" menu (Choose a cover…, Use the drawn cover, Find again) — the DAW has no game menu. Default: not now.
- Lock-screen art (nowplaying.js) — the DAW's now-playing stays as is.

## Shared code changes (src/player/covers.js)
- `coversActive()` = covers run in this edition: the player and the DAW (every edition). Replaces the bare `PLAYER`
  gates in coversScan, coverAltsOpen, initCovers1, the Ask action.
- coversScan mode "" (launch, wake, import end): on the DAW only games in `S.covers.seen`. Modes find/again/region:
  every game, both editions.
- `coversSeen(games)`: marks ids seen and runs `coversScan()` (lazy queue). Called by renderFolder.
- initCovers1 in the DAW: load rows (after the song store answers), no launch scan; online / visible wake as on Retro
  (scoped to seen).
- coversRedraw: in the DAW, redraw the Open sheet if it is open (`S.songViewRedraw`) — frames mostly update in place
  through data-cover already.
- `coverGameOfFolder(folder, games)`: the game whose folder this is (local `g.folder`, published `g.dir`), only with a
  box-art system and not the house album.
- Settings rerender in the DAW: re-run the block into its container.

## Done-test
- vm tests (tests/covers.test.mjs, DAW edition `createApp({edition: "web"})`): coversScan("") queues nothing before the
  Open sheet showed a game; renderFolder("snes") marks its games seen and queues them; renderFolder of the game folder
  puts a `[data-coverstrip]` at the top of #songrows and opens its alts; a swipe-equivalent (coverSlideChoose) sets the
  cover; the Ask covers action answers status in the DAW; Settings block renders into #cfgcovers.
- Screenshots of the real screen (iPad and iPhone simulators, the DAW app or its www in the simulator's Safari): a
  game's folder with the strip, a swipe to another region, the full-screen viewer zoomed; the SNES folder with small
  covers on its rows. Saved as docs/plans/2026-12-15-covers-in-night-roll-*.png.
- No install (handoff).

## Sweep list
- Web site (GitHub Pages) and the iPad DAW app (tools/package.mjs, same www): one code path.
- Store build: covers come from the same public database as the Retro store build; nothing bundled. Same as Retro.
- css: `.pscover*` rules are global already; add the DAW row thumbnail size and the strip's place in #songrows.

## Questions (defaults used)
1. Lazy lookup in the DAW vs Retro's whole-library launch scan? Default: lazy (only what the Open sheet shows), so a
   DAW launch makes no request.
2. Game "…" menu (Choose a cover…) in the DAW? Default: no; Retro keeps it.
3. Covers on the DAW's main screen (toolbar / song title)? Default: no; the Open sheet only.

## Steps
1. covers.js: coversActive, seen set, scan scope, coversSeen, coverGameOfFolder, init + redraw in the DAW (judgment).
   Tests.
2. chrome.js renderFolder / renderSongGroups-level rows: strip + thumbnails; css (judgment, layout).
3. Settings › Other › Covers (index.html `#cfgcovers` + sheets.js openSettingsSheet), Ask action ungated, Help, HELP.md,
   drift keyword, ai-parity, docs (mechanical).
4. Screenshots on iPad + iPhone simulators, one at a time.

## Piano and guitar (handoff, not built here)
Both are native Swift apps (no shared JS), and both CLAUDE.md files hard-rule "no game titles, console makers or other
apps' art" in the app and its screenshots for the App Store. Box art is publishers' art. Needs Josh: either dev builds
only (Josh's own builds), or not at all. Default proposed: dev builds only, behind a build flag the store build strips
(like the piano's ChipWeb scrub), porting covers-match.js's rules (COVER_SYSTEM_RULES, names → candidates, region
labels) to Swift with the same fixtures as tests.

## Plan review (Fable)

Read against the code and the build already in this worktree (2026-12-15). Two findings; the rest of the plan holds.

1. **A swipe in the DAW writes the Retro's now-playing to the lock screen.** `coverSlideChoose` ends in `playerBar()`
   (covers.js, both branches). `#playernow` and the rest of the player bar are in index.html in every edition (only
   hidden by css), so in the DAW `playerBar` does not return early: it calls `nowPlayingUpdate` (title of the open
   song, album = the game or "Night Roll Retro Player", paused) on `navigator.mediaSession` and the shell's NowPlaying
   plugin, and sets `S.player.np`. Nothing else in the DAW ever calls `nowPlayingUpdate`, so the first swipe makes a
   lock-screen / Control Center entry the DAW never had — against "the DAW's now-playing stays as is". The vm tests
   cannot see it (the swipe test passes).
   Fix: the two `playerBar()` calls in `coverSlideChoose` run only when `PLAYER` (the DAW's frames already update
   through `coverSet` → `coverSwap` / `coverStripPaint`). Test: in the DAW edition, after `coverSlideChoose`,
   `S.player.np` is still null (or a spy on `nowPlayingUpdate` saw no call).

2. **A published game with copies on this device is two games.** "A game's folder is exactly the Retro Player's game"
   is not true in the DAW: `playerGames()` gives `pub:<album>` (dir F) from the catalog and `loc:F` from
   `localFolders()` as soon as one song of that album has a local copy (a draft's key is the published path), and its
   duplicate filter drops only `bundled` albums (starters/originals). The Retro never had this case (its catalog is
   the bundle); in the DAW it is the normal state of every published game Josh has edited or annotated.
   What breaks: Settings' line counts the game twice ("games", "covers"); Find covers / Look again / Covers for all
   games and the Ask action look it up and download its box twice and keep two rows; `coverGameOfFolder` takes
   whichever of the two sorts first — the published one while the titles are equal (the usual case), the other when
   they differ, and then a box he swiped to sits under an id the sheet no longer shows.
   Fix: one rule in `coverGames()`: a local game whose `folder` is a published game's `dir` is left out (the
   published id is the folder's game; it is the same on every device). `coversScan` and `coversCounts` iterate
   `coverGames()` instead of filtering `playerGames()` themselves (harmless in the Retro, where the case cannot
   arise). Test: a DAW app with a published SNES album plus a draft of one of its songs — `coverGameOfFolder` gives
   the `pub:` id, `coversScan("find")` queues one, `coversCounts().games` is 1.

### Not raised
- Who starts covers in the DAW (`initCovers1` sits behind `initPlayer1`'s `if (!PLAYER) return`): the build's `coversStart()` from the first sheet, Settings and Ask covers it.
- No 500 ms tick in the DAW for `coversRetryDue` (a timeout would leave lazy lookups asleep): the build's `coversSeen` calls it.
- `coversRedraw` → `playerSheetRender` / `playerBar` in the DAW: the build returns early there and redraws the Open sheet once from `initCovers1`.
- `#playerbody`-scoped `.pshead` / `.pstatus` (the nowrap sentences in Settings): the build adds `#cfgcovers` rules.
- A plain scan turns into a whole-library pass while a Covers-for-all-games pass is unfinished: follows his own tap, same as Retro.
- Viewer vs the sheet: it lives in `document.body` at z-index 10000, its Escape is caught in capture and stopped before wm.js's "Esc closes the top sheet"; a tap in it never reaches the sheet's backdrop.
- gestures.js: its document handlers (no page pinch, double-tap guard) are the same ones the Retro runs under; the strip and the viewer were written for them.
- `S.songViewRedraw` under a finger: only the catalog refresh on open, the playlist naming and the one redraw when the rows land call it; a cover that lands paints in place (`coverSwap`, `coverStripPaint` waits for the finger).
- Opening the picker in the current song's folder scrolls to that song, so the strip can start off screen above: by the sheet's existing rule.
- Space / Return / K / R / Q still reach the song while the viewer is open: the same is true under every DAW sheet today.
- House albums, compositions, `imports/…` folders: no system or `house`, so no strip, no row cover, no lookup.
- Store build: the block's text already ships in the Retro store bundle; the new help entry names no game or maker (NES / SNES pass the scan). `tests/package.test.mjs` is the check.
- vm harness: `createApp({edition: "web"})` needs a store with imports and the fake network; the new tests do that.
- Find covers in the web DAW looks up every published game on the site (dozens): an explicit tap, rate limit handled by `c.until`.

## Build notes (after the code review)

- **The surface was wrong in this plan.** `#songsheet` / `renderFolder` is drawn by `openSongPicker`, which nothing in the
  app calls; the real picker is **File → Open…** (`#filesub`, src/import/hub.js `fsubFolder` / `fsubImportAlbum`). The
  covers moved there: `fsubCoverStrip` (the strip under a game folder's header, also on an import-only album's screen),
  `fsubRowCover` (a system folder's game rows), `fsubCoversShown` (coversSeen + `S.covers.redraw`, the list drawn again
  once the rows land). chrome.js's tap-away closer ignores taps in the full-screen viewer. The tests now open the list
  the way he does (`#fileopen` click), and the proof screenshots were taken through File ▾ → Open… → Super NES → the game
  (DOM clicks on the real buttons; the swipe is coverSlideChoose, what a finger's settle runs; the zoom a double tap).
- Plan-review findings 1 (playerBar only in the Retro) and 2 (coverGames: a published game he has copies of is one
  game) are built and tested.
