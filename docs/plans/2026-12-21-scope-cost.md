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
- vm test (tests/scopes.test.mjs, every `npm test`): 8 voices of real waveforms, 300 frames: every frame's cost recorded
  and logged; asserted with no dependence on machine speed: the same bounded work each frame (8 reads, clears and strokes, one point per
  column), and no new buffers after the first frame.
- Audio: 0 underrun events and audio clock lag under 50 ms over the run.

## Where

- `tests/scopes.test.mjs`: the per-frame cost test; the background pause test is already there (hidden, pagehide,
  shown again), plus one more: `pageshow` after a `pagehide` restarts it.
- `tests/e2e/scope-bench.mjs`: the scripted run (player edition, a real AudioContext with output disabled, Lantern Keep
  "Ambush" looping, Scopes on), shared by
  - `tests/e2e/scopes-cost.spec.mjs`: the short run in the Playwright suite (10 s, chromium only, CI);
  - `tools/scope-bench.mjs`: the 3 minute run on the Mac, `node tools/scope-bench.mjs [--seconds 180]`, headless
    Chromium launched with `--mute-audio --disable-audio-output` (silent: no sound can reach a speaker).

## Measured (2026-12-21, the Mac, headless Chromium 151.0.7922.34, `--mute-audio --disable-audio-output`, 390×844 @2x)

Lantern Keep "Ambush", 4 voices, all heard at the taps (held peaks 0.29, 0.30, 0.60, 0.62), Scopes on.

| Run | audio s | frames | cost median / p95 / max | underruns | audio clock lag | page frame median / p95 | long tasks | hidden 1 s | shown 1 s |
|---|---|---|---|---|---|---|---|---|---|
| `tools/scope-bench.mjs --seconds 180` | 180.2 (playbackStats 179.7) | 5048 | 0.1 / 0.2 / 1.1 ms | 0 events, 0 ms | 0.6 ms | 8.3 / 9.9 ms | 1 | 0 frames, 0 taps, stopped | 29 frames, 4 taps |
| `tests/e2e/scopes-cost.spec.mjs` (10 s) | 10.0 | 277 | 0.1 / 0.2 / 0.3 ms | 0 events | 1.8 ms | 8.3 / 10.1 ms | 0 | 0 frames, 0 taps, stopped | running |
| vm `scopes: drawing cost is measured per frame` (8 voices, 300 frames, no canvas) | — | 300 | 1.24 / 1.44 / 2.0 ms | — | — | — | — | — | — |

All inside the budget. The vm test logs its milliseconds but does not assert them: the vm harness runs code more slowly than a browser, and a CI runner is slower again (4.1 ms p95 on GitHub's runner failed an early 4 ms bound). It asserts work that does not depend on machine speed: each frame does 8 reads, 8 clears, 8 strokes and 8 × 300 points, and no new buffers appear after the first frame. The Playwright check holds the 2 ms bound only off CI and logs it on CI.

Not proved here: the oldest iPhone (to-do 1895, a follow-up, not a gate); WebKit has no `playbackStats`.
