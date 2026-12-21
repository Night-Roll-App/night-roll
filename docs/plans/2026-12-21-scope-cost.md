# Scopes: drawing cost and the background pause (retro-player#16 AC5)

AC5: "Drawing cost is measured per frame in a test (no audio underruns in a 3 minute scripted run on the Mac) and the
view is paused when the app is in the background". The view itself (PR #68, docs/plans/2026-12-21-retro-scope.md)
already records each frame's cost in `S.scope.cost` and stops on `visibilitychange` / `pagehide`. This change adds the
tests that hold both, and the 3 minute run. Nothing a person sees changes.

## What is measured

- **Per-frame cost**: `performance.now()` around one `scopesFrame` draw (read every voice's analyser, trigger, columns,
  stroke), the figure `scopesFrame` already keeps in the `S.scope.cost` ring (last 600 frames). `scopeCostStats(cost)`
  (new, pure, src/player/scopes.js) gives `{n, median, p95, max}` so the tests and the script read it the same way.
- **Underruns**: Chromium's `AudioContext.playbackStats` (`underrunEvents`, `underrunDuration`, `totalDuration`):
  the count of render quanta the audio thread did not deliver in time. Read as the change over the run. Also the audio
  clock's lag: wall time elapsed minus `currentTime` elapsed (a starved render thread falls behind).
- **Page**: frame interval (a rAF sampler, median / p95) and long tasks (PerformanceObserver), as the PR #68 soak did.

## Budget

- Per frame: p95 under 2 ms, max under 8 ms (half a 60 Hz frame) in headless Chromium on the Mac.
- vm test (tests/scopes.test.mjs, every `npm test`): 8 voices of real waveforms, 300 frames: every frame recorded,
  p95 under 2 ms.
- Audio: 0 underrun events and audio clock lag under 50 ms over the run.

## Where

- `tests/scopes.test.mjs`: the per-frame cost test; the background pause test is already there (hidden, pagehide,
  shown again), plus one more: `pageshow` after a `pagehide` restarts it.
- `tests/e2e/scope-bench.mjs`: the scripted run (player edition, a real AudioContext with output disabled, Lantern Keep
  "Ambush" looping, Scopes on), shared by
  - `tests/e2e/scopes-cost.spec.mjs`: the short run in the Playwright suite (10 s, chromium only, CI);
  - `tools/scope-bench.mjs`: the 3 minute run on the Mac, `node tools/scope-bench.mjs [--seconds 180]`, headless
    Chromium launched with `--mute-audio --disable-audio-output` (silent: no sound can reach a speaker).

## Measured

(filled in after the run)
