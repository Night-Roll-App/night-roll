# Retro Player: every region's box, swipe, full-screen zoom, covers for all games (to-do #408)

Josh, msg #582 (verbatim): "for games that have different art in Japan and USA or whatever, if we could download them
all and swipe, once you're in looking at the album, you could swipe right on the pictures or swipe left to see all the
different pictures for that album. And then also, if we could touch a picture when we're looking at an album so that we
could expand it and zoom in on it, that would be cool too." Msg #583: "might want a way to reset all albums to the
default art, or the usa art, or japanese art, or whatever."

Decided (coordinator, told Josh): whichever cover is left showing becomes that game's cover everywhere (Library, strip,
lock screen); Settings gets "Covers for all games: Default / USA / Japan / Europe", which sets every game to that region
where one exists and keeps its current/default otherwise.

Builds on src/player/covers.js + covers-match.js (box art from libretro-thumbnails, commits ea8b6321, c0bee2fe, aadf167d).

## Done-test

- vm tests (tests/covers.test.mjs, tests/covers-match.test.mjs): the album's slides for Secret of Mana / Castlevania III
  (one per region label, best file first, no beta/proto when a release exists, at most 10), stored lazily under
  "lists" key `alts:<id>` only when the page opens, read back offline; a settled swipe makes that file the game's
  cover (state manual, source libretro); swiping back to the first slide restores the original row; Covers for all
  games: Japan switches a game that has a Japan box, keeps one that has none, keeps a Files pick and a drawn choice;
  Default puts the usual box back over a swiped pick; the pref survives a relaunch and orders new lookups.
- Screenshots of the real screens (web player in headless Chromium through the real code, fixture pictures): the album
  page with the strip, dots and region label (iPhone and iPad sizes), the full-screen viewer, Settings › Covers with
  the new row. Saved in docs/plans/2026-12-14-cover-regions-*.png.
- Installed on iPad + iPhone (Retro Dev and Retro), if connected.

## Sweep list

- web player (index.html edition "player") and the native shell retro-player (it packages this repo's www via
  retro-player/build-www.sh): one code path.
- Every frame that shows a cover (list, grid, game page, … list, strip) already follows coverSet → coverSwap.
- Lock screen: nowplaying.js today always sends the app icon. Send the game's cover (its object URL) when it has one,
  the icon otherwise.
- Help sheet entry (covers), docs/HELP.md (generated), drift keywords, Ask `covers` action (op region), ai-parity row,
  CHANGELOG, open-items, NIGHT-ROLL.md covers paragraph.

## Design

### Alternates ("slides")
- `coverAltFiles(g, sys)`: the union of coverCandidates over every name of the game (coverNamesOf), same order as now,
  then grouped by region label: `coverRegionLabel(base)` = the region words of the file's first tag that has any
  (USA, Japan, Europe, World, France, Germany, United Kingdom, …; old catalogue US/EU/JP map to USA/Europe/Japan),
  "" when none. One file per label (the first, i.e. the best by coverPrefer). Pre-release files only when nothing else.
  At most 10.
- Stored in the "lists" object store (no DB version change) as `alts:<id>` → {at, q, items: [{file (repo/name), label,
  blob, w, h}]}; blobs shrunk to 1024 px (COVER_ALT_PX) so the viewer can zoom; fetched one at a time, written as they
  come. Fetched only when the album page opens (and covers are on, and the game has a system rule). Kept 30 days, then
  the list (not the pictures already there) is refreshed when online. Removed with the game (coverForget).
- Offline: whatever is stored shows; the current cover always shows.

### Album page strip (renderGamePage)
- In place of the single cover: `.pscoverstrip` (horizontal scroll-snap, one slide per picture, the native swipe),
  `.pscoverdots` and a label line ("Japan · 2 of 4") under it, when there are 2+ slides. One slide: the cover as
  today (tap still opens the viewer).
- Slides = the current cover first when it is not one of the alternates (his Files picture, the drawn cover he chose),
  then the alternates. The current one is where the strip starts.
- A swipe that settles (150 ms after the last scroll) on a slide makes it the game's cover: an alternate → coverSet
  manual / source libretro / file, blob shrunk to 512 (the list size); the "current" slide → its original row back.
  So every frame (Library, strip, … list, lock screen) follows.
- New pictures arriving while the page is open re-render only the strip (no scroll jump: the shown file is kept).
- "Choose a cover…", "Use the drawn cover", "Find again" unchanged.

### Full-screen viewer
- Tap on the strip / the single cover opens `#pcoverview`: black, the same slides side by side (scroll-snap), ✕ to
  close (and Escape), dots and label. Pinch zooms (1–5×) around the fingers; one finger pans while zoomed (the swipe is
  off while zoomed); double tap toggles 1× / 2.5×. Swiping here also sets the cover (same rule). Online, a slide swaps
  its 1024 copy for the full-size original once it loads; offline it stays on the copy.

### Covers for all games
- Settings › Covers gains a row "Covers for all games: Default | USA | Japan | Europe" (`nr-player-cover-region`,
  device-local). A tap saves it and runs `coversScan("region")`: every game whose cover came from the database (found,
  or manual from libretro — swiped or chosen from the list), plus none/waiting ones, is looked up again with `force`.
  - Region: the first candidate whose label has that region (Europe also takes a European country) becomes the
    cover; a game with no such box keeps what it has.
  - Default: the usual first candidate (USA, World, Europe, Japan), replacing swiped/list picks.
  - Never touched: a picture from his own files, the drawn cover he chose.
  - Unchanged file → no download. A stored alternate of that file → no download.
- The pref also orders every later lookup (new imports, Find covers, Look again).

## Questions (defaults used)
1. Title screens as extra slides? Default: no (another list per system against a 60-calls/hour API); later if asked.
2. Japanese releases under a different name (Akumajou Densetsu) only appear when one of the game's names (title, zip,
   file) finds them. Default: accept; Choose a cover… still searches any name.
3. Default reset replaces list picks too (they are "database art"). Files pictures and drawn covers stay.

## Steps
1. covers-match.js: coverRegionLabel, coverRegionHas, coverAltList (judgment). Tests in covers-match.test.mjs.
2. covers.js: alts store/fetch, region pref + scan mode + force settle, lock-screen art (judgment). Tests in covers.test.mjs.
3. player.js + css: strip, dots, viewer with pinch-zoom (judgment, layout).
4. Settings row, Help, HELP.md, drift keywords, Ask op, ai-parity, docs (mechanical).
5. Screenshots, install.

## Plan review (Fable)

Read against the plan and the code as it stood mid-build (covers-match.js and covers.js steps 1-2 already in the
working tree). Each: what breaks, then the fix.

1. **A swipe can lose his own Files picture for good.** The "current" slide's original row lives only in memory
   (S.covers.alts.orig). The page is reopened after a relaunch (libGame is saved), and playerSheetRender rebuilds it on
   any job / inbox change; after either, the swiped alternate is "current" and the Files blob (its only copy was the
   row) is gone. A swipe is too casual a gesture for that. Fix: when a swipe leaves a `source: "file"` row, write that
   row into the `alts:<id>` record (`own`), and always show it as slide 0 until he picks another file, Use the drawn
   cover, or Find again. Same for "cleared": remember it in the record so the drawn slide stays reachable.

2. **The strip will change covers with no finger on it.** "150 ms after the last scroll" fires for scrolls he did not
   make: setting scrollLeft to the current slide on build (and it must be set after the strip is in the document; on a
   detached node it stays 0 = slide 0), a rebuild by playerSheetRender, rotation / iPad window resize changing slide
   width, new slides arriving. It also fires while a finger rests mid-slide for 150 ms. Fix: commit only when (a) a
   touch/wheel/key on the strip started the scroll, (b) no touch is down, (c) the nearest slide's file differs from the
   row's file. Re-centre on resize without committing.

3. **coverSwap must not see the slides.** coverSet -> coverSwap refills every `[data-cover=id]` with the current
   picture. If slides are made with coverEl/coverFill, every slide turns into the same cover after the first swipe.
   Slides get their own element/attribute (no data-cover); only the single-cover (one slide) case keeps coverEl.

4. **Slides inserted before the shown one jump the strip.** With a region pref the current cover is often alternate
   #2-#4, and pictures arrive in order 1, 2, ... so each arrival inserts ahead of it. "The shown file is kept" cannot
   hold mid-swipe. Fix: build every slide up front from the list (empty frame + label until its blob lands) and fill in
   place; never insert or re-render while a touch is down.

5. **Fast swipes: the wrong one wins.** A settle shrinks 1024 -> 512 (async canvas) before coverSet; A -> B -> C quickly
   can land B after C. Use the alts `seq` token: drop a shrink whose seq is no longer the latest. Test in vm with a
   slow fake shrink.

6. **A region pass that meets no internet (or a rate limit, or the app closing) is silently dropped.** coverPump
   settles the rest of the queue as "waiting"; coverSettle returns for rows with a picture, and the wake scan (mode "")
   never queues them again. Settings then shows "Japan" selected with most games unchanged. Fix: store the pass as
   pending (e.g. `nr-player-cover-region-done` != the pref) and have coversWake / launch run `coversScan("region")`
   until one pass ends without a "waiting"; it is cheap (same file -> keep, no download).

7. **Covers for all games undoes his corrections of a wrong match.** A list pick (Choose a cover, searched by another
   name because the automatic match was the wrong game or none) is manual + libretro, so the forced pass replaces it
   with the automatic candidate: with Default always, with a region whenever the wrong game has that region's box. One
   tap, whole library, no undo. Fix: under force, a manual row whose file is not among `coverCandidatesAll(names)` for
   that game is kept ({state: keep}); only swipes and picks inside the game's own candidate set are replaced. Also
   under force with a region, try only files that fit the region (today a 404 on the Japan file falls through to the
   USA one and replaces his pick).

8. **Library search by box name regresses.** coverBoxName answers only for state "found" and only the file now shown.
   After a swipe (manual) it answers nothing; after "Japan" it answers the Japanese name, so a rip found today by its
   US box name (the reason coverBoxName exists) is no longer found. Fix: keep the default-order box name on the row
   (`box`, added to COVER_KEEP, carried through swipes and region passes) and search both it and the shown file's name.

9. **Lock-screen art.** Three things:
   - nowPlayingUpdate builds a new MediaMetadata on every playerBar (every state change, every drift report). With the
     static icon that was free; with a per-game picture iOS reloads the art each time (flicker). Assign metadata only
     when title/artist/album/art changed.
   - coverSet revokes the old object URL but only refreshes DOM frames. The lock screen keeps a dead URL until the next
     song. When the changed id is the playing game, call playerBar() (after the fix above it re-sends once).
   - A blob URL is the fragile choice here: WebKit fetches the artwork itself, there is no error event to recover on
     (coverImgFailed only hears `<img>`), and this file already documents WKWebView dropping blob URLs after a long
     background, which is exactly when the lock screen is in use. A dead URL shows no art at all, not the icon. Send a
     data: URL made once per row (512 px JPEG, ~100 KB) with the real `sizes` (w x h) and `type` (blob.type), icon
     until it is ready. Headless Chromium cannot prove this; the done-test needs a look at the locked iPhone, or the
     note says "lock screen: not proved".

10. **Viewer gestures, as the app is wired.** gestures.js already (document level) cancels gesture* events, cancels any
    touchmove with 2+ touches, and preventDefaults a second tap within 350 ms outside buttons, so: no click/dblclick
    arrives for a double tap (detect it from touchend/pointerup times); pinch must be computed from touch points (no
    native zoom will ever happen). `* { touch-action: manipulation }` lets the scroller pan under a pinch: once one
    finger has started the native swipe, touchmove is no longer cancelable and the strip scrolls while he pinches.
    Lock the scroller (overflow-x: hidden + touch-action: none on the slide) when a second touch lands and whenever
    scale > 1; touch-action is read at touchstart, so set it when the zoom changes, not mid-gesture. Add
    `scroll-snap-stop: always` (iOS flicks skip slides otherwise). Reset zoom on slide change and on close.

11. **#pcoverview must live outside #playerbody, and object URLs must belong to the alts state.** playerSheetRender
    empties #playerbody on any job / inbox change: a viewer inside it vanishes mid-pinch. And if each strip build makes
    its own URLs, rebuilds leak them (10 x 1024 px per build) or, if revoked on rebuild, blank the open viewer. One URL
    per alts item, made lazily, revoked only in coverAltsDrop (page left / game removed); strip and viewer share them.

12. **Downloads on page open need a leash.** Opening a page fetches up to 10 full-size originals (0.3-1.5 MB each).
    Browsing 20 albums stacks 200 of them unless a page change cancels the job, and a relaunch reopens the page and
    starts them beside the launch scan. Fix: one alts job at a time, aborted when the page changes (AbortController +
    seq), not while an import runs, through coverFetch (so Off stops it), stop at the first coverWait. Find again
    (coverForget) now also deletes the album's alternates; delete them only in playerRemoveGame.

### Not raised
- GitHub API rate limit: alternates and the region pass use only the cached lists; no new API calls.
- IndexedDB: blobs in the "lists" store under `alts:<id>` with no version change is fine (nothing reads all of "lists").
- Storage growth of alternates (no eviction): about 1 MB per opened album; not worth a cap yet.
- Region pass data use (one download per game that changes) and Q1-Q3 defaults.
- Union over every name of the game for slides; label grouping; the 10 cap.
- Hard rules: nothing in the plan needs a native dialog, a top-level `let`, or a new module.
- CSS layout of the strip, dots, label; Help / Ask / docs sweep.
