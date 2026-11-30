# tools/video — how-to videos, recorded by Playwright in CI

Each video is one Playwright spec that drives the real app like a person would
(slow taps, a visible finger dot, a caption per step), recorded at the video's
size. A finisher adds the soundtrack and writes the upload set.

These recordings are the one exception to CLAUDE.md's no-local-Playwright rule
(Josh, 2026-11-29: "run this stuff on my machine"): `npm run video -- <name>`
(`tools/video/run.mjs`) records on the Mac under `taskpolicy -c background`,
one browser, Chromium muted. The e2e suite (`tests/e2e/`) stays CI-only.

| File | Does |
|---|---|
| `<name>.video.mjs` | One video. Exports `META` (title, description, the songs its soundtrack may need) and one `test`. |
| `helpers.mjs` | Recording context (`SHORTS` = 360×640 CSS at 3× → 1080×1920), overlays (`titleCard`, `caption`, finger `tap`/`drag`), the audio probe, `finishVideo`. |
| `fixtures.mjs` | The songs a video imports: three original CC0 demo tunes as one NSF + playlist + zip (`node tools/video/fixtures.mjs` → `tmp/video-fixtures/`). |
| `audio.mjs` | Renders a fixture song offline through the app's own NSF emulator + APU renderer and lays it on the video's timeline. |
| `finish.mjs <name>` | `tmp/video-out/<name>/frames/` (the DevTools screencast, timestamped; CSS pixels, upscaled 3× here) + `timeline.json` → `<name>.mp4` (H.264/AAC, 30 fps), `<name>.srt`, `<name>.txt` (title, description, steps), `audio.wav`. Needs ffmpeg. |
| `run.mjs [name]` | `npm run video`: fixtures → `--player` package → record → finish, at background priority. |
| `playwright.config.mjs` | Serves `dist/player` (the `--player` package) on :8736; chromium; one worker. |

## Run it

```
npm run video -- import-songs      # on this Mac, low priority, muted → tmp/video-out/import-songs/import-songs.mp4
npm run video                      # every video
```

Or in CI:

```
gh workflow run howto-video.yml --ref <branch>                  # every video
gh workflow run howto-video.yml --ref <branch> -f video=import-songs
gh run list --workflow howto-video.yml                          # later — never wait in the foreground
gh run download <run-id> -n howto-videos -D tmp/howto-<run-id>  # tmp/ stays untracked
```

The workflow: fixtures → `node tools/package.mjs --player --out dist/player` →
the specs → `finish.mjs` for every `tmp/video-out/*/` → artifact `howto-videos`.
It is `workflow_dispatch` only and never uploads anywhere public.

## v2: the real app in the iOS Simulator (`tools/video/ios/`)

Crisp native-resolution, 60 fps video of the actual Retro Player (the Retro Dev build) on an iPhone simulator,
driven by an XCUITest. This is the path for the store videos; the Playwright path above stays for quick drafts.

```
node tools/video/ios/run.mjs import-songs                     # → tmp/video-out/import-songs-ios/import-songs.mp4
node tools/video/ios/run.mjs import-songs --no-build          # reuse the last app build
node tools/video/ios/run.mjs import-songs --no-build --repack # reuse it, with a fresh web bundle (video-hook.js, scrubber)
node tools/video/ios/run.mjs --explore --no-build             # element tree + screenshots (dump-*) for writing a test
```

Run run.mjs itself at normal priority: it lowers its heavy children (packaging, builds, finishing) with
`taskpolicy -c background`, but `simctl` and an `xcodebuild` that names a simulator stall under it (CoreSimulator).
Each take reboots the simulator first (a killed take leaves a recording open inside it). `xcodebuild.log` in the
output folder is written live; on a failure the test leaves `dump-fail.{txt,png}`.

WebKit's accessibility tree can miss a sheet opened over a dialog (the import screen); the probe therefore also lists
the page's visible buttons by text, and `pageButton("Done")` taps by that rect.

| File | Does |
|---|---|
| `ios/run.mjs` | Packages the player bundle from `$VIDEO_WEB_REPO` (default `~/work/night-roll/scrubber`), injects `video-hook.js` into that copy only, builds Retro Dev for the simulator from `$VIDEO_SHELL` (default `~/work/night-roll/app-player`, derived data `build/video-sim`; the device install script is untouched), boots "NR HowTo iPhone" (iPhone 17 Pro, iOS 27.2), **pins its audio to BlackHole at volume 0 and refuses to go on unless it can prove it**, fresh-installs, puts the demo zips in Files › On My iPhone › Downloads, records with `simctl io recordVideo --codec=h264` while the UI test runs, then calls `finish-ios.mjs`. |
| `ios/video-hook.js` | Video copy only: routes all page audio through a gain of 0 (third silence layer) and publishes what is playing (song, second, as runs) as an invisible element's accessibility label the test reads. |
| `ios/Driver/` | xcodegen spec + an empty host app + the UI tests (`<Name>Video.swift`, shared helpers in `Video.swift`). The tests drive the installed app by bundle id; the app's own project gets no test target. |
| `ios/finish-ios.mjs <name>` | Recording + the test's timeline → `<name>.mp4` (1080×1920, 60 fps, H.264/AAC): cut to the intro card, plays that waited on the console's voice cut out, the import screen sped up, every quiet gap where no music plays cut down to the test's own `pause()` holds (XCUITest's element lookups and idle waits vanish), title cards / captions / finger dots burned in from a generated `overlay.ass`, the offline-rendered soundtrack (`../audio.mjs`) laid from the test's `music()` events (below) + `soundtrack.json`. Plus `<name>.txt`. Captions are burned in only (no .srt). |
| `ios/videos.mjs` | Each video's upload words and frame settings (caption band, status-bar crop, import cap, what it finds in Downloads). |
| `ios/verify-taps.mjs <name>` | After a finish: every tap's frame from the mp4, cropped around the point the test touched (red cross) with the tapped element's logged frame (green box) → `verify-taps/sheet.png`. Each dot must sit centred on its cross, the cross on its control. **Run it and look before any video ships.** |
| `ios/audio-devices.swift` | Lists the Mac's audio devices (UID, name), so run.mjs can prove the sink is BlackHole. |

Silence: the simulator's output goes to the virtual BlackHole device (volume 0), and the page itself is muted. devicectl
maps an UNKNOWN device UID to some real speaker without an error, so run.mjs checks the echo and the Mac's device list
before every take. No BlackHole, no recording.

Add the next video: write `ios/Driver/UITests/<Name>Video.swift` (class `<Name>Video: VideoCase`, method
`testVideo`; `card`, `panel` (an explainer drawn in post, rows appearing in turn), `caption(text, sub, y:)`, `tap`,
`tapIcon` (a Files item: its icon, not the cell's centre), `drag`, `mark("waitFrom"/"waitTo")` around a wait to cut
it, `writeTimeline` in a `defer`; Library.swift has the shared steps — `launchPlayer`, `openLibrary`, `openGame`,
`playTrack`, `pickFiles`, `waitImportDone`, `roll()` for the ruler's bar positions), add its entry to `ios/videos.mjs`,
run `run.mjs <name>`, then `verify-taps.mjs <name>`. Use `--explore` (or `dump("step")` in your test) to see the
element tree of a screen. Anything done before `mark("start")` (e.g. importing a game the video only uses) is off
camera.

- **Captions while a song plays** go in `Band.top` (over the roll's title bar) so no notes are covered; steps on the
  ruler use `Band.low`. Only glyphs the caption font has: ▶ yes, ⏮ no (it draws as ".").
- **A retried tap** (`openGame`: a tap the app swallowed) is wrapped in `dropFrom`/`dropTo` and cut out, dot and all.
- **Music** (Josh, 2026-11-30: "skipping around weirdly"): the soundtrack changes position ONLY at the test's
  `music()` events — `start` (playTrack), `seek` (a scrub drag, a ruler tap, the back button: the last steady probe
  run in its window), `pause`, `loop` (▶ on an armed loop: the probe's `roll().selAB` seconds, repeated exactly),
  `fade` (leaving the player while it plays: 0.3 s out, then silence). Any other jump the probe reports (the player
  re-seeking itself, a stream restart, a song carrying on behind other screens) is ignored. Each piece is one
  continuous slice of the render; no picture cut (gap, drop, import speed-up) falls where music plays — call
  `music("fade")` before leaving the player if the next screens have waits to cut. Song changes fade 0.3 s.
  `verify-audio.mjs <name>` checks it: every piece cross-correlated against a fresh render (one lag, corr ≥ 0.9 in
  every 0.4 s window), silence between pieces. **Run it before any video ships.**
- **Finger dots**: libass anchors a drawing by the box from its origin, so the dot circle is drawn in 0…2r; drawn
  around (0,0) it sat one radius up and left of the tap (v2's dots, 2026-11-30). The ripple is timed to the touch
  (the dot's hold ending), not to the tap call's return (that is already the next screen).
- **Demo albums** come from branch `demo-albums` (`albums-demo/`) through `fixtures.mjs`'s `ensureDemoFixtures`:
  zips, loose chip files, and `tmp/video-fixtures/demo/manifest.json` (files, track titles and order from each
  album's .m3u / .spc names), rebuilt whenever the branch moves. run.mjs hands the manifest to the test as
  `VIDEO_DEMO`, so no test or caption names a track.

## Rules for what is on screen

- Only our own material: the CC0 demo tunes in `fixtures.mjs`, the bundled
  public-domain starters, or a scratch composition made by the spec. No game,
  console-maker or company names anywhere — on screen, in file names, in captions.
- Never Josh's songs (albums/compositions/), never his archive.
- Overlays come from `helpers.mjs`'s init script only; nothing is added to the app.

## Add the next video (e.g. "Connect your AI", "Export an album")

1. Copy `import-songs.video.mjs` to `<name>.video.mjs`; set `META` (title,
   description; `songs: []` if nothing plays, or the fixture songs it plays).
2. `createVideo(browser, "<name>", META)` — the name is the output folder.
   Another edition or size: package it in the workflow (e.g. `--store` →
   `dist/app` and a second `webServer` / `baseURL`) and pass your own device to
   `createVideo` (`SHORTS` is phone portrait; landscape 1920×1080 = a 640×360
   viewport at 3×).
3. Script it with `titleCard` (intro first — the cut starts there; outro with
   `{ keep: true }`), `caption(text, sub)` per step, `tap(locator)` and
   `drag(from, to)`. Wait on app state, not on time, for anything that loads;
   use `pause` only for the viewer's reading time (~2 s per caption line).
4. Sound: call `startAudioProbe` after boot. The finisher renders whatever song
   the probe saw playing, matched by title against `META.songs` (NSF songs today;
   another format needs its renderer added to `audio.mjs`).
5. A song it needs that is not in the fixtures: add a tune to `TUNES` in
   `fixtures.mjs` (our own notes) — never a downloaded rip.
6. Commit, push the branch, `gh workflow run howto-video.yml --ref <branch> -f video=<name>`,
   download the artifact into `tmp/` and watch it before anyone uploads it.
