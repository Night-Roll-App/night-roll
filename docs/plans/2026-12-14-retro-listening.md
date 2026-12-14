# Retro Player: listening time and plays (to-do #395, 2026-12-14)

Josh (msg #568, verbatim): "I was wondering if we could write some code on the retro app to Track how long you've
listened to certain songs and albums".

## What it does

Per song, on this device only: **time listened**, **plays**, **last played**. A game's (album's) numbers are the sum of
its tracks. Shown on the game page, in a new **Most played** page of the Library, beside each song in the game's list;
reset per game (its … list) and for everything (Settings › LISTENING).

## Decisions (defaults the builder uses; Josh can veto)

1. **What counts as listening** — only while the song is really rolling: `S.playing` true, a song open
   (`S.currentPath`), master volume above 0, and measured on the audio clock (`S.audio.currentTime`), so a paused song,
   a play still loading its voices (`play.waiting`), a suspended context (a phone call) and a seek's gap add nothing,
   and a throttled timer with the screen locked still adds the real time within one play (the stretch between the last tick and a stop is not counted: review R4). Speed does not scale it: half speed for a
   minute is a minute listened. A track muted in Tracks still counts (the song is playing). Sound effects count like
   songs (they are tracks of the game). Picked: volume 0 does not count; muted tracks do.
2. **Measuring** — the Player's existing 500 ms tick calls `listenTick(snapshot)`. Delta = audio-clock now − the later
   of (last tick's clock, this play's start `S.playT0`) when the same path and the same play (`S.playT0` unchanged) were
   rolling at the last tick; a play started since the last tick counts from `S.playT0` only. Each delta is capped at
   600 s (a clock jump never adds hours). Never negative.
3. **A play** — counted once per listen when that listen reaches `min(30 s, half the song)` (`playerSongLen()`; 30 s
   when the length is unknown). A listen starts when the open song changes, or when a play starts within 1 s of the
   song's top (`S.playOffset < 1`: repeat one, ⏮ restart, a seek to the start) after the current listen already
   counted. Loop passes inside one play are one play.
4. **Last played** — the time (ms) of the latest listening second, updated with every delta.
5. **Store** — one key, `nr-listen`, through `songLS` (added to `KV_NAMES` in src/platform/songstore.js), so in the Player
   it lives in IndexedDB `nr-kv` with the song list, never in localStorage (full on his phone). It survives app updates
   (same WebKit data), goes into the device's iCloud/Finder backup with the rest of the app's data, and is never sent
   anywhere (no network, not in Settings › iCloud sync, not in Export all). Value:
   `{"v":1,"songs":{"<song path>":[seconds, plays, lastMs], …}}`, seconds rounded to 0.1. Keyed by the song's path
   (`S.currentPath` = the draft key / catalog path), the same id Recent uses.
6. **Writes** — in memory always; written when dirty every 20 s of listening, on pause/stop, on a song change, on
   `visibilitychange → hidden` and `pagehide` (then `songLS.flush()`). Before `songLS.ready()` the store is not read:
   time listened then is kept in memory and merged (added) into what loads; nothing is written before the load (a write
   then would replace the stored numbers).
7. **Removing a game** keeps its numbers (importing it again brings them back); lists show only songs in the Library.
   A changed zip that renames songs starts those songs at zero (their path changed). Not synced between devices (v1).
8. **Formats** — time: `45 s`, `12 min`, `3 h 12 min`; plays: `1 play` / `41 plays`; last played: `today`,
   `yesterday`, else the short local date.
9. **Ask** — (changed by review R3: no action returns the numbers; the action only opens Most played.) Was: one read-only action `listening {game?}` in src/ask/actions.js (Player only): the top games and songs by
   time, or one game's numbers and its top songs. Reset is not an Ask action (it deletes his data; the screen asks
   first). Help chip `show_most_played` in `PLAYER_HELP_ACTIONS`.

## Screens

- **Game page** (renderGamePage): under "Music by", a grey line `#playergamelisten`
  "Listened 3 h 12 min · 41 plays · last played today" (absent when 0 s). Above the songs, when anything was heard, a
  two-way switch **Game order | Most played** (`S.player.songSort`, memory; default Game order). Most played lists the
  songs by time, most first (ties in game order), the number column = rank; tapping still queues the game in game order
  from that song. Every song row (and effect row) gets its time as the grey line under the title: `12 min · 5 plays`
  (effects: appended to their reason with " · "). Rows with no time show nothing extra.
- **Library › Most played**: a button `#playermost` "Most played" in the tools row (beside A–Z | By system, List | Grid).
  It opens a page in place of the list (as a game page does; `S.player.libGame = "most"`, so it reopens after a
  relaunch): `‹ Library`, title "Most played", total line ("14 h 3 min · 212 plays"), a switch **Games | Songs**
  (`S.player.mostView`, memory, default Games). Games: cover, title, "3 h 12 min · 41 plays", by time, top 50; a tap
  opens that game's page (its ‹ goes back to Most played). Songs: top 100 songs by time, `title` + "Game · 12 min · 5
  plays"; a tap plays it with its game after it. Empty: "Nothing played yet — songs count once they play."
- **Game's … list**: "Reset listening time…" (only when the game has any) → appConfirm "Reset listening for <game>?" →
  its songs' rows deleted.
- **Settings › LISTENING · time and plays, kept on this device**: the total line, **Reset all…** (appConfirm, then the
  whole key emptied), and "One game: its … list › Reset listening time…".

## Module

New `src/player/listen.js` (layer 4): state on `S.listen` (src/state.js: `{rows: null|{}, early: {}, cur: null,
dirty: false, lastSave: 0, loaded: false}`), pure helpers `listenTick(st, snap)`, `listenFmt(sec)`, `listenPlaysWord`,
`listenGame(g)`, `listenTop(games)`, `listenReset(paths|null)`, `listenLoad()`, `listenSave(force)`, `initListen1()`.
Registered in index.html modulepreload, sw.js APP_MODULES, src/devtools.js, NIGHT-ROLL.md module map; called from
player.js's tick and render functions. `node tools/split/check.mjs` must pass.

## Steps

1. **judgment** — listen.js + state + KV_NAMES + the tick hook + load/save. Tests (vm, new `tests/listen.test.mjs`, added
   to tools/run-tests.mjs FILES): a 40 s fake roll counts 40 s and 1 play; paused / waiting / volume 0 add nothing; a
   10 s song counts a play at 5 s; repeat one (a new play at 0 after a count) counts 2; a seek mid-song does not; a
   clock jump is capped; early time merges into what loads; the store key goes through songLS (the vm trap).
2. **judgment** — the screens above (player.js + css/app.css). Tests in listen.test.mjs: the game page line and the
   rank order; Most played Games/Songs order and taps; Settings and … resets (appConfirm answered).
3. **mechanical** — help/help.html entry `data-player-help="listening" data-action="show_most_played"`, FEATURES keyword
   "Most played", `node tools/build_ask_help.mjs && node tools/build_help.mjs`, docs/ai-parity.md row, NIGHT-ROLL.md
   section + module map line, CHANGELOG.md, open-items.md.

## Done-test

- vm: `node tools/run-tests.mjs listen player player-help songstore modules pwa changelog-check lint-tests` pass.
- Screenshots of the real screens (Brave/Chrome on a local server with the player edition, real songs played for
  real seconds): a game page with its line and Most played order; Library › Most played (Games and Songs); Settings ›
  LISTENING. Then the iPhone/iPad installs ("App installed" per device).

## Sweep list

- Retro Player (web build in this repo, served by retro-player's iOS shell — Retro Dev and Retro): yes.
- Night Roll web / iPad web build: same code, but every piece is behind `PLAYER`: nothing shows, nothing counts.
- Native iPad Night Roll, Piano, Guitar, Tuner: not applicable (no player library).
- retro-player repo: no code change (the shell builds from this repo); CHANGELOG line only if its own changelog lists
  web features.

## Not done in v1

- iCloud sync of the numbers between his iPhone and iPad.
- Per-day history / charts.

## Review (2026-12-14)

Where this section and the body differ, this section wins.

- **R1 — numbers missing after a relaunch.** `S.player.libGame` reopens a game page or "most" at launch, and
  player.js's `kvOpen().then(libRedraw)` can run before listen.js's own load: the page draws with `S.listen.rows` null
  and shows no line / "Nothing played yet" until something else redraws. Also renderLibrary clears any `libGame` that
  is not a game id (`games.find` misses "most"), so the page would not reopen at all. Fix: every read
  (`listenRows`/`listenOf`/`listenTop`) calls `listenLoad()` first (a no-op once loaded or while the store is
  opening); renderLibrary handles `libGame === "most"` before the `games.find` / clear lines; while
  `!songLS.ready()` Most played says "Loading…", never "Nothing played yet". Test: relaunch with libGame "most" and a
  stored key, the first draw after kvOpen shows the stored numbers.
- **R2 — resets that do not hold.** (a) A reset before the stored copy is read only empties `early`; the load then
  adds the stored numbers back. Fix: the two Reset items are absent until loaded (`S.listen.rows` non-null).
  (b) A reset while one of those songs plays: if it drops `S.listen.cur`, the next tick starts a new listen from
  `S.playT0` and credits the whole play again (up to 600 s). Fix: reset keeps `cur` and its clock, sets `heard = 0`,
  `counted = false`. (c) A game's reset deletes its songs AND its effects (`g.all`), since its line sums both. Tests
  for (a) and (b).
- **R3 — the Ask action contradicts "never sent anywhere".** `listening {game?}` returns the numbers as an `act`
  result, which goes to the model over the bridge; and the Player hides `#askbtn`, so in the Player it is not
  reachable anyway. Fix: no action returns listening numbers. Ship one action `show_most_played` (opens Library ›
  Most played, answers "opened" only; throws outside the Player) plus the Help chip; docs/ai-parity.md row says the
  numbers are device-private by design.
- **R4 — decision 1 over-claims.** Time is credited only at ticks, so the stretch between the last tick and a stop
  (pause, seek, next song) is lost: up to 0.5 s in front, a few seconds per song with the screen locked (timers
  slowed). Accepted for v1; the body now says so. If Josh wants it exact: `stop()` in transport.js records
  `S.playStopT = S.audio.currentTime` and the tick credits the ended play up to it. Do not build that now.
- **R5 — "Game order" can be untrue.** `g.songs` is `albumEffectiveOrder`, which is A–Z when `S.albumOrderPref` is
  "az" (the … list's Song order). Fix: the switch's left label is the order in force ("A–Z" when the pref is az and
  `g.ordered`, else "Game order"); the body's "queues the game in game order" means that same list.
- **R6 — ‹ from a game opened in Most played.** `playerGameBack` sets `libGame = null` (the Library list). Fix:
  `S.player.libFrom = "most"` (memory only) set by the Most played tap, read by `playerGameBack` (back to "most",
  button text "‹ Most played"), cleared by `playerGameOpen` from the list and by `playerLibraryOpen`.

### Not raised (checked, fine)

- Song change and the clock: `albumPlayIdx` / `openDraftDoc` set `S.currentPath` and `loadSong` calls `stop()` in the
  same turn, so an old play never rolls under a new path. Repeat one, a one-song queue and ⏮ restart all start a new
  play at offset 0. `playT0` only moves back for a seam, and the seam buttons are hidden in the Player.
- A rebuilt AudioContext (clock back at 0) always comes with a new play, so the per-play clock is safe.
- Store: `nr-listen` in KV_NAMES; opening mode handled by decision 6; legacy mode either keeps it for the launch only
  or writes localStorage (setItem must stay in try/catch: his is full). Export all takes only `ff1roll-` keys; iCloud
  sync does not sweep the store.
- Master volume exists in the Player (Settings slider), so "volume 0 does not count" is real.
- Game ids are `pub:` / `loc:`, so "most" cannot collide. appConfirm for both resets; module registration list is
  complete; the done-test's suite names exist.
- Two web tabs overwrite each other's key (last write wins): web only, not worth code.

## Build note (2026-12-14)

The `show_most_played` act action was dropped: the act menu is capped at half the old twelve-tool menu (tests/night-roll.test.mjs "batch 3") and one more index line broke it; the Ask panel is not in the Retro Player anyway. The Help chip `show_most_played` stays.
