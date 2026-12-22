# Mixer effects in the export (story #62 AC3, to-do #1971)

AC3: Download audio and stems export carry the effects; a measured test shows the limiter keeps the export's peak at
or under full scale.

## How the export renders today (main, after #65)

- File → Download audio (`#filedlaudio`, src/ui/chrome.js) calls `renderSongOffline()` (src/audio/bounce.js), which
  points the engine's globals at an OfflineAudioContext for one synchronous pass: `masterChain(oac)`,
  `applyLevels()` → `updateTrackGains()` → `fxSync()` → `fxMasterWire()` (the limiter stage on the offline master),
  and `trackGain(ti)` → `fxTrackWire(ti)` (EQ and send per track; the reverb bus is keyed by the offline master, at
  the song's size). The WAV is `audioBufferToWav` of that buffer. The fallback (no OfflineAudioContext) records
  `fxOut()`, the limiter's ceiling when it is on.
- So Download audio already carries the effects; e2e T7 to T11 measure it on `renderSongOffline`'s buffer. What no
  test does: measure the FILE the button hands over.
- Stems export does not exist (story #60, open). There is no per-track render to carry anything.

## Change

1. `renderSongOffline({only})`: `only` = a track index renders that track by itself (the render #60's Stems loop
   will call). The pass swaps `S.trackState` for a copy with only that track soloed, inside the same synchronous
   block that swaps the other globals, and puts it back before `startRendering()`: nothing in the song or on screen
   changes. Mute and solo already reach the track's gain, its send and its CC91 send, so the other tracks add
   nothing to the shared reverb.
2. Stems behaviour (stated, the default #60 builds on): a stem carries its track's EQ, its own reverb send (its tail is
   in its own stem), the song's reverb size, and the master limiter when the switch is on, so every exported file
   keeps the same peak rule. With the limiter on (or the safety compressor working on a hot mix) the stems do not
   sum to the mix; #60's sum test compares with the limiter off.
3. No UI change. Console recordings get no effects (AC4), unchanged.

## Tests (tests/e2e/mixer-fx.spec.mjs, Chromium, offline renders only)

- T12 the file: a script click on the Download audio button (#filedlaudio: its real handler and file delivery; the
  File menu is not opened), the download read in node as a WAV (name .wav, RIFF/WAVE header). Hot mix (T7's), limiter
  on: int16 peak < 32767 and float peak ≤ 1; limiter off: the file clips (peak 32767). A track with EQ and send: the
  file differs from the dry file (measured: low band, tail). Every value at default: the file is byte-identical
  to the no-keys file.
- T13 stems: `renderSongOffline({only})` on a two-track song: the stem carries its EQ (low band +9 dB or more) and
  send (tail over -50 dBFS), the other track is absent (its pitch band silent), a hot stem with the limiter on peaks
  ≤ 1, a default-values stem is sample-identical to the no-keys stem, and `S.trackState` is the same object with the
  same values afterwards.
- vm: `renderSongOffline({only})` restores `S.trackState` (tests/mixer-fx.test.mjs).

## Not proved

- The native iPad app's share sheet (same code path; the browser download is what is measured).
- Stems export itself (#60): this proves the render it will loop.
