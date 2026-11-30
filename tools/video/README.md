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
