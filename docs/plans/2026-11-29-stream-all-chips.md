# Fast start for every console song: stream the fixed-channel chips

2026-11-29. Plan only, no code. Branch `stream-all-chips`.

Josh: "the wait time has been annoying me for quite a while". Top priority for
the release after today's App Store submissions.

Goal: an SNES / NES / Game Boy song starts playing the console's own sound
within 1 to 2 s of opening it, instead of after the whole "rendering the
console's voice" pass. Everything that works today keeps working: per-track
mute / solo / volume / pan, loops and loop seams, seek, keep-pitch, the lock
screen, the phone memory budget.

Read first: `src/audio/chip.js`, `src/audio/chip-stream.js`,
`tools/chip-worker.mjs`, `docs/streamed-render-plan.md`, commit `f9e988f1`,
NIGHT-ROLL.md "Console audio" sections, `tests/psx-stream.test.mjs` (the test
style this plan copies).

## 1. Summary

- Today a register chip (spc, nsf, gbs) is emulated whole (CPU run, a register
  log), then rendered whole (log to PCM), then handed to the page. Nothing
  sounds until both passes end. PS1/PS2 already stream because their renderer
  (`createSpuStream`) can produce any window on demand.
- New: the worker runs the emulator and the renderer **together, a slice at a
  time**, from the song's start. As soon as the first 2 s exist the page plays
  them through the existing stream pump (`chipStreamPump`). The worker keeps
  going at full speed into the same whole-song buffers it builds today. When
  the song is complete the page **adopts** the whole render and playback is
  exactly today's (one looping source per track, no JS needed to keep it
  going). This is a "fill session".
- So streaming is the first seconds of every song, not a permanent mode. The
  less-proven chunk path carries a song for the 5 to 30 s the fill takes; the
  proven whole path carries it after that. Memory is today's plus one small
  window (about 10 to 25 MB).
- A song too long for the device budget (today: refused, synth voices) can
  later stay streamed for its whole length with emulator snapshots (step 8).
  That is an extra, not needed for the fast start.
- One switch, already in the app: Settings › Other "Chip stream" / `?chipstream=`.
  `off` is today's behavior untouched and is the kill switch.

## 2. Answers

**DAW and player?** Yes, both, with the same code. All of it lives in
`src/audio/` and `tools/`, below the `PLAYER` gate. The DAW gets it for the
mixer, cycle, seam, keep-pitch and recording paths; the player gets it for ▶,
Next and album play (`ALBUM_WAIT_MS` and `PLAY_RENDER_WAIT_MS` stop mattering
because `chip.renderPromise` settles at the first chunk). The `retro-player`
branch gets it by its normal sync with main.

**Native (night-roll-ipad)?** Yes, with one extra small step (step 7). The
native app does not have its own emulators. `ChipRenderer.swift` runs the web's
`tools/chip-worker.mjs` RUNNERS in a hidden WKWebView (copied by
`tools/sync-chip-web.sh`) through its own host worker
`Resources/ChipWeb/nr-render-worker.mjs`, writes 48 kHz CAF stems to disk, and
already plays chunks as they arrive (`AudioHost.chipEnqueue`) for kinds with a
stream hook. A cached song plays at once, so native only waits on the first
play of each song. Once spc/nsf/gbs have a stream hook, `nr-render-worker.mjs`
needs a register-stream branch (trim the lead, mono stems, one pass) and the
first play starts fast too. The page-side work (steps 3 to 6) is web only;
native shares steps 1 and 2.

**Which kinds?**

| Kind | Today | This plan |
|---|---|---|
| spc (SNES) | emulate whole, render whole | fill session (steps 1 to 6) |
| nsf / nsfe (NES) | same | fill session |
| gbs (Game Boy) | same | fill session |
| vgm / vgz (Genesis, arcade) | **no renderer**: plays on synth voices, no wait | nothing to do. A Genesis renderer is its own project; build it stream-first when it comes |
| psf / psf2 (PS1 / PS2) | whole when it fits (waits), windowed stream when it would downgrade | fill session for the "fits" case (step 9) |
| usf (N64) | sequence chip, three whole-song renderers (`renderN64`, `renderOotGen`, `renderRare`), no stream hook | not in this plan. Needs a `createN64Stream` per renderer, like `createSpuStream`; write a separate plan |

## 3. How it works

### 3.1 One timeline, two phases

```
open song ─ worker boots ─ modules ─ parse ─ prime (emulate ~2 s, find the lead)
          └─ {ready} ─ first chunk ─ ▶ can start          (target: 1 to 2 s)
fill:  emulate + render slices 0 … end into the kept buffers, at full speed
       page asks for chunks near the playhead; worker copies them out of the
       kept buffers as soon as the fill has passed them
{filled} ─ page says {adopt} ─ worker posts {done: whole pcm} ─ chipPublish
       ─ playback continues from the whole buffers (today's path)
```

### 3.2 What each core must expose

Rule for all three: the existing whole-song functions (`runNSF`, `runNSFAsync`,
`renderApu`, …) stay, with the same signatures, **rebuilt on top of the new
incremental pieces** so there is one implementation. Output must be
bit-identical to today's; a frozen copy of today's function bodies is the test
oracle (as `tests/psx-stream.test.mjs` does for `renderSpu`). No new files:
the new exports go in the existing modules, so `CHIPS[kind].files`, the native
`KINDS` table, `tools/package.mjs` and `sync-chip-web.sh` need no change.

The shared stream object (same shape as `createSpuStream`, plus three fields):

```
{sampleRate, seconds, frames, tracks, leadSec, sequential: true,
 render(nFrames) -> {name: Float32Array | {l, r}},   // the NEXT nFrames
 seek(frame), snapshot(), restore(s),                 // step 8; until then seek(0) only
 capture()}                                           // the log so far, for the preview table
```

**NES — `tools/nsf/nsf.mjs`, `tools/nsf/apu-render.mjs`**

- `createNsfRun(nsf, song)` → `{apuLog, prg, frames, frameSec, step(k)}`:
  `makeRun` plus INIT, exported; `step(k)` runs k more play calls and appends
  to `apuLog` / `prg.bankLog`. `runNSF` / `runNSFAsync` become loops over it.
- `createApuRenderer({sampleRate, frameSec, prg, dmc})` →
  `{push(writes), render(n)}`: today's `run(from, to)` closure with its state
  kept between calls. Details that must survive:
  - writes arrive already in (frame, order) order; merge `bankLog` (half-step
    orders) with the APU writes as two sorted lists instead of the global sort.
  - a write is applied when `frameNow >= w.frame`, so before rendering up to
    time t the emulator must have finished frame `floor(t / frameSec) + 1`.
  - the output filter (90 Hz high-pass, 14 kHz low-pass) runs over the whole
    buffer at the end today. Keep its three state values per channel across
    calls and filter each slice; the arithmetic is the same sequence.
  - `dpcm`: today the channel exists only when `dmcUsed(whole log)`. Streaming
    cannot know that up front. Always track DMC state; the dpcm buffer is
    exactly zero until the first write that makes the level non-zero or sets
    $4015 bit 4, so allocate it at that write (exact, and no memory for the
    many songs that never touch it). At the end keep it only when
    `dmcUsed(log)`, as today. `renderApu` passes `dmc: dmcUsed(apuLog)` and
    stays bit-identical.
- `createNsfStream(nsf, song, secs, {sampleRate})`: owns one run and one
  renderer. `render(n)` steps the emulator far enough, feeds the new writes,
  renders n frames. `tracks` = the five names; a chunk already omits a track
  that is silent in it (`renderChunk`).

**Game Boy — `tools/gbs/gbs.mjs`, `tools/gbs/apu-render.mjs`**

- `createGbsRun(gbs, song)`: same shape as NES.
- `createGbApuRenderer({sampleRate, frameSec})`: the per-sample loop with its
  state kept; a write's sample index is `floor((frame * frameSec + cycle /
  GB_CLOCK) * sampleRate)`, already monotonic in log order within a frame
  (keep the stable order tie-break). The 20 Hz DC high-pass at the end keeps
  `prevIn` / `prevOut` per channel across slices.
- `createGbsStream(...)`.

**SNES — `tools/spc/spc.mjs`, `tools/spc/apu-render.mjs`, `tools/spc/dsp-state.mjs`**

- `createSpcRun(spc)` → `{runUntil(cycle), dspLog, ram, result(seconds)}`:
  `makeRun` exported. `runSPC` / `runSPCAsync` loop over it.
- `createDspRenderer(run, {sampleRate, stereo, echo})` → `render(n)`: today's
  outer loop already works in 4096-sample slices with a held-over sample for
  the resampler; turn the slice body into a step function and keep `wi`, `j`,
  the `work[c][0]` hold, the noise LFSR, the decode rings and the echo rings
  between calls. Output values do not depend on where a slice ends.
  The emulator must be at `cycles >= chipSample * 32` before a slice renders.
- **Sample memory.** Today the renderer reads BRR data from the RAM as it is
  at the END of the capture. Interleaved, it reads the RAM as it is about one
  slice ahead of the sample being rendered. For a driver that never rewrites
  sample memory (all five Square / Nintendo sets checked in
  `apu-render.mjs`'s header) the output is identical. For one that does, the
  streamed render is closer to the hardware than today's. Tests compare on
  fixtures that do not rewrite samples; say so in the header comment.
- `createSpcStream(spc, secs, {sampleRate, stereo})`. Mono under
  `stereoBudgetMin` exactly as today (`monoOnly`), so phones and the iPad app
  render mono directly and never need the two-pass pan scan
  (`renderStreamed`'s pass 1 is skipped for `sequential` streams: a plan that
  says mono means `monoOnly`).
- The tap-note preview table (`spcPreviewTable`) needs the whole capture's
  notes. Build it when the fill completes; until then a tap answers from the
  cached chunk (`chipNoteSlice`) or the synth, as stream mode does today.

**The lead (`leadSec`).** Song time zero is the first note onset, found today
by `reconstruct` over the whole log. A stream needs it before the first chunk.
Prime: emulate 2 s, run `reconstruct` on the log so far; if no onset yet,
double the window (4, 8, … up to the song), then keep emulating until 2 s past
the onset so a note cut by the window's end cannot move it. Tests: prime lead
== whole lead on every fixture; when the fill completes the worker computes
the lead the old way and, if it ever differs, logs an error line and publishes
the true one (playback re-anchors at adoption).

**Runner table.** `RUNNERS.{nsf,gbs,spc}.streamRun = (M, parsed, n, secs, o) =>
M.createXStream(...)` in `tools/chip-worker.mjs`, mirrored as
`CHIPS[kind].streamRun` in `chip.js` (kept in step, like the rest). `run` and
`render` stay (inline fallback, tools, tests, bench). "Can stream" becomes
`!!(R.stream || R.streamRun)` everywhere it is asked (`chipStreamOpen`,
`handleStream`, `chipEarlyRefusal`, `planChipRender`'s `canStream`).

### 3.3 Chunk and horizon sizes

Unchanged: 2 s chunks (`CHIP_STREAM_CHUNK_SEC`) with a 256-frame crossfade
overlap, horizon 7 s visible / 12 s hidden. The chunk index math is shared
with keep-pitch and the note slice; do not touch it. The worker's own fill
slice is separate and smaller: 0.25 s for the first two seconds (first sound
sooner), then 1 s (`CHIP_STREAMED_RENDER_CHUNK_SEC`), yielding to the event
loop after each so `want` / `seek` / `preview` / `adopt` messages are served.

### 3.4 Worker protocol (additions to the streamed protocol)

- `{stream: {…, mode}}`: `handleStream` picks the session type.
  - **fill**: the kind can stream and the whole-render plan does not refuse
    (register kinds: any non-refused plan, since mono and a lower rate are
    render options; sequence kinds, step 9: only a plan with no downgrade).
  - **window**: today's session (psf/psf2 now; register kinds after step 8).
  - neither: `{stream: {error}}` as today, and the page falls back.
- `{ready: {…, fill: true, plan, factor}}`: `factor` = seconds of audio per
  second of work measured over the prime.
- Fill loop: render the next slice into the kept buffers (the same
  `outMono` / `outL` / `outR` arrays `renderStreamed` fills), post
  `{progress}`, serve any queued `want` whose window is now behind the
  frontier (a copy out of the kept buffers, then today's fades, silent-track
  drop and `everNonSilent` bookkeeping), yield.
- `{want}` for a chunk ahead of the frontier waits in a queue; `seek` / a new
  gen clears the queue (existing gen rule).
- `{filled: {id}}` when the last slice is in. The worker keeps serving chunks.
- `{adopt: {id}}` from the page → `{done: {pcm, sampleRate, leadSec, pan,
  debug}}` with the kept buffers transferred, silent tracks dropped, exactly
  the whole-render reply. After it the session serves no more chunks; the
  worker stays for previews as today.
- Budget: the fill plan is today's `planChipRender` verdict. A refused plan
  never starts a fill (today's early refusal stays until step 8).

### 3.5 Page (`chip.js`, `chip-stream.js`, `chrome.js`, `transport.js`)

- `chipStreamOpen`: accepts `streamRun` kinds; for a `{ready}` with
  `fill: true` it keeps the session in `auto` (reason logged: "fast start")
  without applying the downgrade-only rule. `chip.stream.fill = true`.
  It still resolves at the first cached chunk, so `chip.rendering` clears and
  ▶ / album advance stop waiting. While it waits (a play from a cursor far
  into the song: the fill must reach it first) `chip.progress` is fed from
  `{progress}` so the existing "rendering… %" line stays true.
- Slow device guard: `factor < 1.5` → do not play from chunks; wait for
  `{filled}` and adopt (today's behavior, one emulation, no double work).
- During a fill the cache evicts behind the playhead as today; the worker can
  re-serve any chunk behind its frontier at copy cost, so a seek back or a
  loop wrap never re-emulates.
- **Adoption** (new, `chipStreamAdopt` in `chip-stream.js`):
  - on `{filled}`, on `stop()`, and from the pump while playing: if allowed,
    post `{adopt}`.
  - allowed when not playing; or playing with no seam, no keep-pitch session,
    not recording, not exporting, and mode is not `on`.
  - `{done}` while stopped → `chipPublish` as today (it already drops
    `chip.stream`).
  - `{done}` while playing → seamless swap: pick `T = currentTime + 0.25`;
    `src.stop(T)` on every stream source; build the whole sources with the
    same code `chipStart` uses (refactor it to take `{at: T}`: start time T,
    offset = lead + song position at T × rate, native loop points, album end
    stop) and start them at T; then clear `chip.stream`. Both sides hold the
    same samples, so the join is a hard splice like a loop wrap. If the
    conditions changed between `{adopt}` and `{done}`, fall back to the
    existing `stop(); play(at, {noCountIn: true})` takeover.
  - no level step mid-play: when adopting while playing keep `chip.loud` as
    it is; store the whole-render measurement in the loud cache and let the
    next ▶ apply it (builder: read `audio/levels.js` `loudForRender` /
    `loudStreamChunk` and split "measure" from "apply").
- Fix while here: stream mode maps a part to its track with a plain name
  lookup (`chipStreamScheduleChunk`, `levels.js` line 39). NES `dpcm` has no
  track of its own in older captures and rides `noise` / `triangle`
  (`CHIP_PART_HOST`). Use `chipPartTrack` / `chipPartSrc` in both places or
  the sample channel is silent until adoption.
- Export (`bounce.js` `offlineWaitForAssets`): a fill session not yet adopted
  must be adopted first (wait for `{filled}`, then `{adopt}`), with the
  existing progress line. Otherwise the export would take the stream path,
  which has no offline support (a windowed PS1 song already exports on synth
  voices today; that gap stays, see Risks).
- The switch (`chipStreamMode`):
  - `off`: `chipRender()` only. Today's behavior, byte for byte.
  - `auto` (default): fill session where the kind can; windowed where the
    whole render would downgrade or refuse (psf/psf2 today, register kinds
    after step 8); whole otherwise.
  - `on`: as `auto`, but never adopt (the whole song plays from chunks) and
    psf/psf2 always window. The A/B and debugging position.
- Inline fallback (no module workers): unchanged, whole render.
- No new `src/` module: `chipStreamAdopt` and friends go in `chip-stream.js`
  (so `index.html` modulepreload and `sw.js` `APP_MODULES` stay as they are).
  All state on `S` / `chip`; no top-level `let`.

### 3.6 Seek, loops, seams, mixing

- **Mixing**: every chunk source and every whole source goes through
  `chipPartSrc` → `trackGain(ti)`; mute / solo / volume / pan / meters and the
  per-track voice override are untouched in both phases.
- **Seek during a fill**: behind the frontier, instant (copy). Ahead of it,
  ▶ waits for the fill (superseded 2026-11-29: no synth carries a fill
  session's seconds — NIGHT-ROLL.md "Console or nothing", the head start and
  the hold). After adoption: today's.
- **Loops**: `chipSegments` already repeats the loop body from chunks and pins
  the loop start; after adoption the native loop takes over.
- **Seams** (`seamNext` / `seamArmed`): the stream pump already plays seam
  spans from chunks. A seam blocks mid-play adoption; the whole render is
  adopted at the next stop or ▶ and `chipSeamPump` runs as today.
- **Keep-pitch**: `chip-pitch.js` already has a "stream" mode; a keep-pitch
  session blocks mid-play adoption (its stretched chunks belong to the render
  they came from). Adoption at the next stop drops `chip.kp` as `chipPublish`
  does today.
- **Lock screen / position**: the transport clock (`S.playT0`, `playSec`) is
  never touched, so the lock-screen position and now-playing info do not
  change. During the fill the pump must run (12 s hidden horizon, as for PS1);
  after adoption nothing depends on timers.
- **Seek without a whole render (step 8, over-budget songs)**: snapshots, not
  re-emulation from the start. See step 8.

### 3.7 Memory and CPU on a phone

Kept bytes per second of song (the fill holds exactly what today's render holds):

| Kind | Tracks × rate | MB per second | 3 min | Longest fill at the 250 MB phone budget |
|---|---|---|---|---|
| spc, mono (phone, iPad app) | 8 × 32 kHz | 1.02 | 184 MB | about 4 min |
| nsf | 4 or 5 × 48 kHz | 0.77 to 0.96 | 138 to 173 MB | about 4.3 to 5.4 min |
| gbs | 4 × 48 kHz | 0.77 | 138 MB | about 5.4 min |

- Extra during the fill: the page's chunk window, 7 to 12 s, about 7 to 12 MB.
  At adoption the transfer is zero-copy and the window is dropped.
- CPU: the same total work as today's render, started earlier. Docs give about
  400× real time for NES and about 100× for the SNES renderer in Node on the
  Mac; expect a phone at a third to a fifth of that. The worker is busy for
  the fill (seconds to tens of seconds) while the first chunks play; the audio
  thread and the pump are separate from it. After adoption, zero.
- Time to first sound = worker boot + module imports + parse + prime + one
  chunk. The emulation part is well under a second. The module imports are
  the unknown: each render imports its modules with `?v=<Date.now()>`, a
  network round trip per file on the web. Step 0 measures it; if it is the
  largest part, use one stamp per page load so repeats hit the HTTP cache.
- Over-budget songs (FF6 "Dancing Mad (Full)", 11 min, on a phone): refused
  before any emulation, synth voices, exactly as today — until step 8.

## 4. Migration

- Nothing stored changes: no song data, no album.json field, no cache format.
- Steps 1 to 5 ship with the default behavior unchanged (the new path is only
  reachable with `?chipstream=on`). Step 6 moves it under `auto`, the default.
- `off` stays the full fallback. If a release shows trouble, Josh picks
  Settings › Other › Chip stream › off and has today's app.
- The test "an SNES song opens no stream attempt" (`tests/player-render.test.mjs`)
  inverts in step 4; its reason (never emulate twice) is kept by the worker
  answering "no stream" before running for kinds that still cannot.

## 5. Tests

vm only, `node tools/run-tests.mjs <names>`; check the `ℹ pass N` line. Never
Playwright locally. CI runs the full suite after push (check with `gh run
list` in the background).

- **Cores** (`tests/nsf.test.mjs`, `tests/gbs.test.mjs`, `tests/spc-render.test.mjs`,
  fixtures from `make-test-*.mjs`): frozen oracle = today's `renderApu` /
  `run*` bodies copied into the test file.
  - `run*` over `create*Run` equals the frozen log (deep equal).
  - renderer in slices of 1, 7, 4096 and random sizes equals the frozen whole
    render, bit-exact; `renderApu` itself equals the oracle.
  - `create*Stream` (emulator and renderer interleaved) equals the two-phase
    whole render, bit-exact.
  - NES dpcm: a log that never touches it, one that presets $4011 once, one
    that starts a sample late — each equals the oracle.
  - prime lead equals whole lead.
- **Worker** (`tests/chip-worker.test.mjs`, fake sequential runner + the real
  three): `{ready}` arrives before the fill ends; a `want` ahead of the
  frontier is answered only when covered; chunks summed over the overlap equal
  the continuous render; a `want` behind the frontier is a copy (no re-render);
  `{filled}` → `{adopt}` → `{done}` equals today's whole-render reply for the
  same song; a stale gen cancels; a preview is answered mid-fill; a refused
  plan starts no fill; `factor` is reported.
- **Page** (`tests/player-render.test.mjs`, the synchronous fake worker
  already used there): an SNES song is ▶-ready after the first chunk; album
  advance does not wait for the fill; adoption while stopped publishes;
  adoption while playing stops every stream source at T and starts every whole
  source at T with offset `lead + sec(T) × rate` and the loop points;
  adoption is deferred under a seam, keep-pitch, recording; a song change
  mid-fill terminates the worker and `chip.rendering` is not stuck; `off`
  posts no `{stream}`; the budget refusal is still final; `factor < 1.5`
  waits for the whole; dpcm reaches its host track in stream mode; no gain
  step at a mid-play adoption.
- **Real-rip timing**: `tools/chip-bench.mjs --stream` prints time to ready,
  time to first chunk, real-time factor, fill total against whole total
  (must be within 10%), peak memory. One short rip, `--seconds 30`, per kind
  (the file's own rule: Josh's CPU is his instrument).
- **On the device**: one debug-log line per song (step 0):
  `console voice: first sound 840 ms (boot 120, modules 310, prime 260,
  chunk 150); filled 9.2 s (19× real time)`. Josh reads Settings › Debug log.
- **Browser check** (Brave, claude-in-chrome, before the push of steps 4, 5,
  6): FF1 (NES), a Game Boy album, Chrono Trigger (SNES), `?chipstream=on`
  against `off`: the play-check log line, mute / solo mid-play, a ruler seek,
  a loop wrap, the seam, 75% speed with pitch kept, Download audio. Restore
  every pref touched.
- **Ear check, Josh, iPhone + iPad** (owed before or right after step 6): no
  tick at chunk joins (FF1 triangle), no click at the adoption, the loop wrap,
  lock the screen during the first seconds of an album.

## 6. Risks

- **Click at adoption.** Mitigated by scheduling both sides at one time T and
  by the vm test; the ear check decides. Fallback: adopt only when stopped
  (`on` already behaves that way).
- **Chunk-path bugs reaching every song.** Stream mode has only carried big
  PS1/PS2 songs (and had three real bugs: #292, #295, #314). Mitigated by
  adoption (the chunk path runs for seconds, not the song) and the `off`
  switch.
- **Lock screen during the fill.** The pump is throttled when hidden; the
  12 s hidden horizon covers it for PS1 today. If a locked phone stalls in the
  first seconds, raise the hidden horizon for fill sessions (the worker is far
  ahead anyway).
- **SNES sample memory** read live instead of end-of-capture (3.2): identical
  for the known sets; a driver that rewrites samples will sound different from
  `off`. An ear report there is a measurement: compare against the rip.
- **Lead from the prime differs from the whole capture's.** Tested on
  fixtures; checked at the end of every fill; logged if it ever happens.
- **Slow phone.** `factor < 1.5` falls back to waiting for the whole.
- **Module load time** may dominate the first sound on the web (step 0).
- **Export of a windowed song** has no console audio (pre-existing for PS1
  streams; step 8 extends it to over-budget register songs). Listed, not fixed
  here.
- **Memory**: fill = today's + a window. Step 8's snapshots are the only new
  long-lived memory (bounded there).
- **Two copies of the budget code** (`chip.js` and `chip-worker.mjs`) must
  stay in step; every step that touches one touches both.
- **No one-time hacks**: nothing here knows a game. Kind-level facts only
  (the chip's channels, its rate).

## 7. Build order

Each step is shippable on its own: tests green, push, hash check, CI in the
background. Steps 1 to 5 change nothing a user can reach without
`?chipstream=on`. Commit messages for steps 0 to 5 carry
"Ask tool: not applicable: no new feature (internal)".

0. **Measure.** One `logDebug` line per song with the wait split (open →
   worker up → modules → emulate → render → ready), on today's path. Ship;
   Josh's iPhone log gives the "before" numbers. If modules dominate, change
   the per-render `?v=Date.now()` to one stamp per page load in
   `chipRenderInWorker`, `chipStreamOpenWorker` and `chipModules` (the
   retry-with-a-fresh-buster rule stays).
1. **Incremental cores, no behavior change.** `createNsfRun` +
   `createApuRenderer` (1a), Game Boy (1b), SNES (1c); the whole-song
   functions rebuilt on them; frozen-oracle tests. Three commits.
2. **Stream objects.** `createNsfStream` / `createGbsStream` /
   `createSpcStream` with the prime and `leadSec`; `RUNNERS.*.streamRun` and
   the `CHIPS` mirror; `chip-bench --stream`. The page still refuses these
   kinds (`chipStreamOpen` checks `.stream` only), so nothing changes for a
   user.
3. **Worker fill session.** `handleStream`'s fill branch, the fill loop,
   `{filled}` / `{adopt}` / `{done}`, `factor`; worker tests. Page unchanged.
4. **Page, opt-in.** With `?chipstream=on` (or the setting on), a register
   song opens a fill session and plays from chunks; adoption only while
   stopped. The dpcm host fix. The export wait. Browser check. This is the
   first build Josh can A/B: `?chipstream=on` against the default.
5. **Mid-play adoption.** `chipStart({at})` refactor, the swap at T, the
   deferral rules, no gain step. Still opt-in: use `?chipstream=auto-fill`
   as a temporary fourth value for "on, with adoption" so both can be heard.
6. **Default on.** `auto` takes fill sessions for register kinds; drop the
   temporary value. User-facing: full shipping checklist — help sheet entry
   (the "Chip stream" row in help/help.html), `node tools/build_help.mjs`,
   drift keyword in `tests/night-roll.test.mjs` FEATURES, the Ask action
   (`set_pref chip_stream` exists; update its description, then
   `node tools/build_ask_help.mjs && node tools/build_help.mjs`),
   NIGHT-ROLL.md (console audio: the fill session, the protocol additions,
   the adoption rules), `docs/streamed-render-plan.md` (point here),
   `open-items.md`. Browser check, push, then the iPad / iPhone builds and
   the ear check list above.
7. **Native.** In night-roll-ipad: `tools/sync-chip-web.sh`, then a
   register-stream branch in `Resources/ChipWeb/nr-render-worker.mjs`: use
   `R.streamRun`, start emitting at `leadSec` (report it in `done`), mono
   stems (`ch: 1`) for mono voices, one pass when `job.gainDb` is known;
   without it keep the two passes (first play of an unmeasured song only).
   Bump `ChipCatalog.renderVersion` only if the stems' content changes
   (it should not). Swift tests for the stem list and lead; install the dev
   builds on iPad and iPhone.
8. **Over-budget songs stay streamed** (replaces the early refusal for
   register kinds). `snapshot()` / `restore()` on the three streams: CPU
   registers, RAM, timers, the channel / voice state, filter and resampler
   state, log read position; SNES adds the decode rings and only the live
   echo rings (about 0.1 to 0.6 MB a snapshot; NES and Game Boy about 12 KB).
   One snapshot every 10 s of song, at most 32 kept (thin to every other one
   when full), plus one at each loop / seam span start. `seek(frame)` restores
   the nearest earlier snapshot and runs forward discarding output; ahead of
   the frontier it runs forward from the frontier. A window session trims the
   consumed log. The page's `chipEarlyRefusal` and the worker's plan return
   "stream" instead of "refuse" when the kind can window. Tests: restore then
   render equals continuing, bit-exact; a seek to any frame equals the whole
   render from there; a 660 s fake song holds a bounded cache and bounded
   snapshots.
   *Built 2026-12-17 (story #29): `seekableStream` in tools/chip-worker.mjs; the per-span snapshot is not built
   (the pinned loop start covers the wrap's seek).*
9. **PS1 / PS2 fast start.** A psf/psf2 song whose whole plan is clean (no
   mono, no lower rate) opens a fill session too (`createSpuStream` already
   streams). Songs that would downgrade keep today's windowed stream.
   *Built 2026-12-17 (story #29): `CHIPS.psf/psf2.fill = "clean"`, `startFill`'s `pre`.*
10. **Later, own plans:** N64 (`createN64Stream` × 3 renderers); a Genesis
    renderer; pre-opening the next album song's session while the current one
    plays (needs a second worker).

## QUESTIONS

Each has the default the builder uses; say so to change one.

Q1. **When does this become the default?** Default: step 6 turns it on for
everyone as soon as the vm tests and the Brave check pass; you hear it on your
next build and Settings › Chip stream › off is the way back. Alternative: keep
it opt-in (`?chipstream=on`) until you have listened on the iPhone.
Example: with the default, FF6 songs in the Retro Player start in a second or
two on the build after step 6 without you changing anything.

Q2. **Wording of the Chip stream setting.** Default: keep the name and the
three choices, new status lines:
- auto: "Console songs start right away; the rest loads while you listen."
- on: "Always play console songs in pieces (for testing)."
- off: "Load the whole console song before it plays."
Alternatives: rename the row "Console sound loading", or hide `on` from the
menu and leave it to `?chipstream=on`.

Q3. **PS1 / PS2 too (step 9)?** Default: yes, after the SNES / NES / Game Boy
steps are out. Example: a small FF7 song that today waits for its whole render
would also start in a second or two.

Q4. **Very long songs on a phone (step 8).** Default: build it after step 7,
in this release only if time allows. Today FF6 "Dancing Mad (Full)" (11 min)
plays on synth voices on an iPhone because it does not fit in memory; with
step 8 it plays the console sound, at the cost of the phone working a little
the whole time it plays, and Download audio for such a song stays on synth
voices.

Q5. **N64.** Default: not in this release; a separate plan. Example: Mario 64
songs keep today's wait.
