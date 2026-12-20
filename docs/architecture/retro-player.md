# Retro Player

The listening-only edition for iPhone and iPad: import console sound rips,
then play them with a queue, loop and fade controls, a seek bar, per-track
mute and volume, and lock-screen controls. It is the Night Roll web app
packaged as a different edition inside a Capacitor shell.

Repos: `night-roll-app` (private; the Capacitor shells) and this repo (the
web code). The player shell lives in `night-roll-app/player/`; when read,
the current player work was on branch `import-resume` in the worktree
`~/work/night-roll/app-player`. Read from the code on 2026-12-02 by a survey
agent.

## Components

```mermaid
flowchart TB
  subgraph daw["night-roll-daw (this repo)"]
    src["src/ (all editions)"]
    pl["src/player<br/>player.js, nowplaying.js, help-*.js, scopes.js"]
    eng["tools/chip-worker.mjs + console engines"]
    pkg["tools/package.mjs --player<br/>EDITION = player, store guards"]
  end
  subgraph shell["night-roll-app/player (Capacitor 8)"]
    www["www/<br/>packaged web bundle, not committed"]
    del["ios/App/App/AppDelegate.swift<br/>AVAudioSession .playback"]
    np["NowPlayingPlugin<br/>lock screen + remote commands"]
    hm["HelpModelPlugin<br/>on-device model for Help"]
    ka["KeepAwakePlugin"]
  end
  src --> pkg
  pl --> pkg
  eng --> pkg
  pkg -- "build-www.sh --player, then cap sync ios" --> www
  www --> del
  del --- np
  del --- hm
  del --- ka
```

The editor is not removed from the bundle; `css/app.css` hides it under
`body[data-edition="player"]`, and `src/player/player.js` adds the Library,
the queue and the dock. Every init in `src/player/` is a no-op in the other
editions.

## Data flow: rip to sound

```mermaid
flowchart LR
  pick["File picked or shared to the app<br/>rip, zip, or .mid"] --> hub["openPickedFiles<br/>src/import/hub.js (zips expanded by src/import/zip.js)"]
  hub --> cap["Capture starts by itself<br/>captureJobStart, commitImports"]
  cap --> lib["Library<br/>songs on the device (IndexedDB)"]
  lib --> queue["Queue over album play<br/>S.albumRun: loop count, fade, shuffle, repeat"]
  queue --> worker["chip-worker.mjs<br/>emulates off the main thread, PCM per voice"]
  worker --> budget{"Fits the memory budget?"}
  budget -- "yes" --> buf["Whole-song buffers"]
  budget -- "no" --> stream["Streamed render<br/>src/audio/chip-stream.js"]
  buf --> out["Web Audio transport"]
  stream --> out
  out --> seek["Seek bar<br/>preview while dragging, one seek on release"]
  out --> lock["NowPlaying plugin<br/>lock screen, remote commands"]
```

The roll can be swapped for **Scopes** (`src/player/scopes.js`): one live wave per voice, tapped from each track's fader
behind a delay of the playhead's output latency; a tap on a scope mutes that voice.

The seek bar (the "scrubber") is `#playerprog` in the player dock;
`initPlayerScrub` and `playerSeek` are in `src/player/player.js`. Per-track
mute, solo and volume last for the session only: a listener never edits a
song.

Systems: NES, Game Boy, SNES, Genesis, PlayStation, PlayStation 2 and
Nintendo 64 (`PLAYER_SYSTEMS`). On a phone the render budget is smaller, so
large PlayStation songs stream; the plan (`docs/plans/2026-11-28-retro-player.md`)
says Nintendo 64 songs fall back to synth voices there (*unverified in
code*).

## Packaging and release

| Step | Script |
|---|---|
| Package | `night-roll-app/build-www.sh --player` runs `tools/package.mjs --player` here; it refuses a dirty checkout or one that does not contain `origin/main` |
| What the packager does | copies `index.html` byte for byte except the `EDITION` line, follows imports to copy only the engine modules that are reachable, reduces albums to the starter set, and fails the build on any game audio or forbidden name |
| Dev install | `tools/install-player-dev.sh` (in the player worktree): builds "Retro Dev" for iPhone and iPad, checks the bundle id is the dev one, installs with `devicectl` |
| Store upload | `tools/testflight.sh --player <n>`, with `tools/check-release.sh --player` before and after archiving |
| App Store Connect | Python scripts in this repo's `tools/asc/` (`submit.py`, `swap_build.py`, ...) |

Status when read: submitted, waiting for Apple's review
(`checklist.md`).

## What's notable

- One web codebase ships as three products (web, iPad app, player) through
  a one-line edition switch and CSS, with no fork.
- The store guard is deliberately duplicated in five places (four
  `check-release.sh` files and `tools/package.mjs`) so no single skipped
  step can ship game audio or names.
- Favorites and playlists (`src/player/lists.js`) are lists of song paths in
  the device's song store; a re-import that replaces a game moves them to the
  new paths, and a queue played from one stays inside it.
- Console emulation runs in a Worker under a per-device memory budget, with
  a streamed path for songs that do not fit.
- Help is answered on the device with Apple's FoundationModels where
  available, weak-linked so older systems still run the app.
- Player tests live with the web suite: `tests/player.test.mjs`,
  `player-render.test.mjs`, `player-help.test.mjs`, `player-view.test.mjs`
  (97 test cases when read).
