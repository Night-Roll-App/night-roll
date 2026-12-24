# Night Roll Retro Player — build plan (2026-11-28)

Josh: "we have all the code we need, it's just a little bit of packaging." A
listening-only edition of Night Roll for iPhone AND iPad, packaged from this
repo + the Capacitor shell. Research: 2026-11-28-player-app-report.md (v1
scope, review note), 2026-11-28-free-game-music.md (what may ship).

## Shape

**Web side (this repo)** — `tools/package.mjs --player`: everything `--store`
does (no site, no repo, no game names, no Mac/bridge help) plus
`EDITION = "player"`. `src/edition.js` grows two derived flags: `PLAYER`
(this edition) and `BUNDLED` (app or player — ships albums/starters, knows no
site); every `EDITION === "app"` test that meant "bundled" now reads
`BUNDLED`. Push stays app-only.

The player boots the same src/ with one new module, `src/player/player.js`
(layer 4; imports session/album, audio/transport, import/hub…), wired by
`initPlayer1()` from main.js, active only when `PLAYER`:

- `body[data-edition="player"]` CSS hides every editor surface: File/Edit/View
  menus, AI, track chips, edit row, footer, metronome, seam, record, velocity
  lane, notes strip, album strip, compare bar, instrument bar (the piano keys
  stay for Fall). The status line (#noteinfo, in the hidden footer) is
  mirrored into the player bar.
- `#playerbar` (markup in index.html, shown only in the player): Library,
  now-playing title (song; game · n of N · time — tap = Queue), `#playertrans`
  (shuffle · prev · play/pause · next · repeat), Roll/Fall switch, Tracks,
  Settings — one stroke-icon set (`.pico`), every button aria-labelled.
  Phone (2026-11-28, after Josh saw the screenshots: "a lot of space up at
  the top", "two of them are just squares", "better horizontal"): the brand
  row and the transport row (bar/beat, speed, volume) are hidden — speed and
  volume live in Settings. Landscape (max-height 500px) = ONE 44 px strip;
  portrait (max-width 480px) = a title bar on top and `#playerdock` at the
  bottom (progress line + `#playertrans`, moved there by `playerLayout()`).
  The iPad kept the transport row and played from its own ▶ until 2026-12-24
  (retro-player#33, to-do #2804): on purpose that row is gone there too, and an
  iPad has its own bar (cover, title, buttons with names) and `#playerdock` with
  a big ▶ (`PLAYER_TABLET`; NIGHT-ROLL.md "The player's screen"). Safe areas via
  env(safe-area-inset-*); the iPhone shell already allows landscape.
- `#playersheet` (an `.overlay > .sheet.help`): Library (search, Import
  files…, Recent, games → tracks, Play / Shuffle per game, Remove with a
  second tap), Queue (the run's list, tap to jump), Tracks (per-track M / S /
  volume — SESSION-only in the player, never a `track:` annotation), Settings
  (loop count 1/2/3/∞, fade 0–10 s, speed lives in the transport), About
  (formats as compatibility, starter credits, no links).
- Queue = `S.albumRun` with the queue as its list (album play already does
  pass counting, fade, prev/next, wrap). Additions in transport/album: the
  fade length reads `S.player.fade`, ∞ passes = no end, repeat off stops at
  the last song, repeat one replays it. Shuffle reorders the run's list with
  the playing song first.
- Import: the hub's `#fileinput` (every format, one button). Zip archives are
  expanded in the browser first (`src/import/zip.js`, DecompressionStream
  deflate-raw) and fed to the same `openPickedFiles` — rips ship as zips with
  their .m3u. In the player a chip import starts Capture all by itself.
- Lock screen / Control Center: `navigator.mediaSession` in a browser; in the
  shell a small native plugin (`NowPlaying`) takes title/game/duration/
  position and sends remote commands back as a window event
  (`nr-remote-command`).
- Phone memory: `chipRenderBudget()` is 250 MB in the player on an iPhone
  (1,2-family shell, narrow screen), so the existing "auto" stream mode
  takes PS1/PS2 songs the whole render would refuse; N64 (no stream hook)
  falls back to synth voices with the existing status line, never a crash.
- Bundled content: albums/starters only (public domain). Same guard as
  --store plus: no game-audio file, BUILD.json `player: true`.

**iOS side (night-roll-app)** — a sibling Capacitor project `player/` (its
own capacitor.config.json, package.json, ios/App): one Capacitor project
has one webDir, so a second target in the same project cannot carry a
different www. Bundle id `com.joshcough.nightroll.player`, display name
"Night Roll Retro Player", universal (TARGETED_DEVICE_FAMILY "1,2" in both
configs), UIBackgroundModes audio, AVAudioSession .playback WITHOUT
mixWithOthers (a mixing app never becomes the Now Playing app), no push, no
mic/camera/speech strings, no CoreMIDI/Screenshot plugins. Scripts grow a
`--player` mode rather than copies: `build-www.sh --player`,
`tools/check-release.sh --player` (same bans + player checks), `tools/
testflight.sh --player <n>`. Icon: Spoony the bard (docs/brand/mascots/spoony/P27-1024.png, Josh's pick 2026-11-28) — the iOS 1024 slot and, via icons/player/, the bundle's web/PWA icons.

## Decisions (defaults; Josh vetoes)
- Mute/solo/volume in the player are session-only (a listener does not edit a
  song's annotations). The DAW's track: directive stays as it was.
- Loop count default 2, fade default 1.5 s (the album-play numbers).
- Fall view is available in the player (its iPad problem was the synth
  scheduler starving; chip songs play from a buffer). Roll is the default.
- Removing an imported game deletes that device's captures of it (the user's
  own imports; nothing else is stored).
- Price/listing in 2026-11-28-retro-player-listing.md.

## Not in v1
CarPlay, AirPlay UI, EQ, sleep timer, 7z/RAR, playlists saved by name
(the queue is per session), iCloud sync.
