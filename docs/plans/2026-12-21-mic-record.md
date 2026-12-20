# Mic record onto an audio track (story Night-Roll-App/night-roll#61)

Branch `mic-record`. Web app only: no Swift, no xcodebuild, no simulators. Never play sound on this
Mac and never open its real microphone: every browser run is headless with a fake device and no audio output.

Why: "Humming a line or recording a guitar over a game song should not need another app."

## What exists (read before building)

- MIDI record: `src/input/record.js` `initRecord1()` wires `#recbtn` (l.252): sets `S.recording`, calls
  `play(fromSec)`. `stop()` (`src/audio/transport.js` l.539) calls the `recFinish` hook -> `recFinishImpl()`.
- Count-in: inside `play()` (transport.js l.317): when `met.countIn && S.recording` it pushes `S.playT0` out by
  one bar and schedules the clicks. Song position = `playSecAt(ctxTime)`; `heardSec()` takes
  `outputLatencySec()` off (web `outputLatency`/`baseLatency`, or the shell's `S.outLatencyNative`).
  A mic take that sets `S.recording` before `play()` gets count-in, metronome and the open-ended tape
  (`recOpenEnded`) for free. Do not write a second count-in.
- Audio import: `importAudioFiles(items)` in `src/import/hub.js` l.1524. Bytes -> `idbAudioPut(songKey|file)`
  BEFORE decode; then a new track + one `audio:` annotation (one `group` undo), `saveLocalNotes()`,
  `saveDraft()`. It floors the anchor to the bar and adds the file to `S.autoAlignFiles` (trims leading silence).
- Clips: `src/audio/clips.js`. `writeClips(ti, clips)` rewrites a track's `audio:` notes in ONE `anno` undo
  step; `moveClip`, `trimClip`, `setClipDir` all go through it. `applyAudioDirs()` derives `tr.kind = "audio"`
  only from an `audio:` note, so an audio track with no clip does not exist.
  **A clip's `at` is not free (review F1):** `writeClips` and the import both anchor through `setAnchorBQ`, which
  is `snapBeat(q)` = the nearest quarter of a beat (`src/model/grid.js` l.522), and `applyAudioDirs` reads `at`
  back from that anchor. Any tick off the 16th grid moves by up to half a 16th (62 ms at 120 bpm).
  `audioBufCache` (decoded buffers by `songKey|file`) is never cleared, and `uploadAudioClips` skips a file
  whose cache entry says `where: folder|repo` (review F2).
- Saved with the song: `uploadAudioClips()` (`src/sync/publish.js` l.104) writes device-only files to
  `<song>.audio/<file>` (folder or the user's repo) on Save. 16-bit mono WAV encoder: `monoWavBytes()`
  (`src/import/capture.js` l.192).
- `docs/daw-inventory.md` l.280: "Audio recording from the mic | MISSING | one ● on an audio track, same clip
  path as import". `docs/ai-parity.md` l.201: Record is "no" for Ask (arming by voice starts the count-in).

## Design

**Entry.** `#recbtn` click: if `S.song.tracks[S.selTrack].kind === "audio"` -> mic take onto that track; else
the MIDI path, unchanged. Second entry (Q1): the ＋∿ chip offers "Record with the microphone", which makes the
track when the take is committed.

**Capture = AudioWorklet, not MediaRecorder.** MediaRecorder has an unknown start lag and encoder priming and
gives no sample clock. A worklet in the SAME `S.audio` context sees `currentFrame` for every 128-frame block,
so every captured sample has an exact AudioContext time. Graph: `getUserMedia` stream ->
`createMediaStreamSource` -> `AudioWorkletNode("nr-mic")` -> a zero gain -> destination (kept alive, silent,
no monitoring). The processor posts `{frame, data}` blocks (batched ~2048 frames). It is loaded from a Blob
URL built with `fn.toString()`, the pattern `stretchWorkerPost` already uses (check.mjs rule 7: no free
identifiers), so there is no extra file for sw.js to cache. As written that fails `check.mjs` (review F8): the
processor uses `AudioWorkletProcessor`, `registerProcessor` and `currentFrame`, which are in neither
`tools/split/browser-globals.txt` (rule 1) nor `SERIALIZED_GLOBALS` (rule 7), and `SERIALIZED` is a fixed list
of two names. Add the processor function's name to `SERIALIZED` in `tools/split/check.mjs` and allow those
three worklet-scope names for it there (not in browser-globals.txt, which would allow them app-wide). "Worklet
loaded" is remembered per context (`S.micWorkletCtx === S.audio`), not as a boolean: `rebuildAudio()` replaces
`S.audio`. Constraints: `echoCancellation`,
`noiseSuppression`, `autoGainControl` all false, `channelCount: 1` (music, and processing adds a varying delay).

**Order at ●.** (1) refuse if speed is not 100% ("set the speed to 100% to record audio": a clip's buffer
seconds are not song seconds at another rate); (2) first-use reason sheet (AC4); (3) `await` the stream and
the worklet, capture already running; (4) only then `S.recording = true` and `play(fromSec)`. The count-in
clicks the mic hears land before the kept part and are cut by the alignment.

Guards this order needs (review F4, F5):
- Step (3) is seconds long (sheet + browser prompt) with `S.recording` and `S.playing` both false, so the
  handler's `if (S.recording || S.playing) stop()` does not catch a second ● / R, and ▶ can start playback
  under it. Set `S.micTake = {opening: true, key: S.songKey, ti}` synchronously before the first await; ● while
  `opening` cancels (`micAbort`). After the awaits, go on only if `S.micTake` is still this take, `S.songKey` and
  the selected track are unchanged, the song is still editable and `!S.playing`; else `micAbort()` and say why.
- `S.audio` may not exist yet (it is made by `ensureAudio()`), and a suspended context runs no worklet. First
  thing in the click, before any await: `ensureAudio()` and `resumeAudio()` (the tap is still active), then
  build the graph on that context.
- `play()` can replace the context (`resumeAudio` -> `rebuildAudio`) or return without starting (`S.songLoading`,
  a newer `play()`, `playCancel`). After `await play()`: if `!S.playing` or `S.audio !== S.micTake.ctx`,
  `micAbort()` + `S.recording = false` + remove `.rec`, with a message. Never leave the mic open with no transport.
- While `S.micTake` is set, `inputNoteOn` must not call `recNoteOn` (keys or MIDI played during a mic take would
  be written as notes onto the audio track), and ● is refused while the previous take is still being stored
  (`S.micTake.saving`: "still saving the last take").

**Alignment math (pure function `micAlign`, vm-tested).**
- Sample k of the capture reached the graph at context time `(frame0 + k) / sr`.
- Song second `fromSec` is rendered at `S.playT0`, heard `outLat` later; a player in time with it reaches the
  graph `inLat` after that. So the sample that belongs at `fromSec` has context time `playT0 + lat`,
  `lat = outLat + inLat + trim`.
- `outLat = outputLatencySec()` (existing). `inLat = track.getSettings().latency` if finite and 0..1 s, else 0.
  `trim` = device pref `ff1roll-mic-trim-ms` (default 0, -200..200). All read once, at take start, kept on
  `S.micTake.lat`.
- `fromSec` here is `S.playOffset` read AFTER `play()` resolves, with `S.playT0` (review F3): with a ruler cycle
  set, `play()` moves the start to the cycle's top (`S.playOffset = fromSec = S.loopSeg.start`, transport.js
  l.354), so the cursor the handler passed in is not where the take starts.
- `skip = round((playT0 + lat) * sr) - frame0`: the capture sample that belongs at `fromSec`.
- The anchor must be a tick the clip can hold (review F1). `at = gridTick(fromSec)` = the last 16th-grid tick at
  or before `secToTick(fromSec)`, computed with the same `barBeatAt`/`snapBeat`/`resolveNote` round trip
  `setAnchorBQ` uses (floor, not round; export one helper next to `setAnchorBQImpl` and vm-test that
  `writeClips` returns exactly that tick). `pad = round((fromSec - tickToSec(at)) * sr)` zero samples go in
  front of the take, so sample `pad` sits at `fromSec`. `offset` stays 0. `skip < 0` (capture started late):
  `pad += -skip` zeros, nothing dropped. The padding (under one 16th) is silence, never pre-roll audio (that holds
  the count-in bleed).
- A gap between posted blocks is filled with zeros, so the take's timeline never shrinks.

**Commit (`micFinish`, called from `recFinishImpl` when `S.micTake` is set).** Stop tracks, flush the worklet,
build one Float32Array, `monoWavBytes({sampleRate: sr, getChannelData: () => data})` (it takes an AudioBuffer
shape, not an array) -> `take-<YYYYMMDD-HHMMSS>.wav`, then call
`importAudioFiles([{name, bytes, type: "audio/wav"}], {at, ontoTi, key, noAlign: true, noGate: true})`. New
`opts` on the existing function, so the mic take IS the import path:
- Take names are never reused (review F2). The slug loop only looks at clips in the song NOW, so after
  "record, undo, record again" a counter name comes back as `take-1.wav`: `audioBufCache` still holds the old
  take's decoded buffer under that key (the new clip plays the OLD sound), and once the old one was saved its
  cache entry says `where: folder`, so Save skips the new bytes. Use the timestamp name, and in the slug loop
  also treat a name as taken when `audioBufCache.has(key0 + "|" + f)`.
- `key`: the song the take was started on (`S.micTake.key`). `importAudioFiles` uses it as `key0` instead of
  reading `S.songKey` at call time: `micFinish` runs after an await, and by then another song may be open
  (the take would be written into it at the old song's tick).
- `at`: exact tick instead of the bar floor. `noAlign`: do not add to `S.autoAlignFiles` (silence trimming
  would destroy the timing). `noGate`: skip the BIG RECORDING confirm (already 16-bit mono).
- `ontoTi` (selected audio track): after `idbAudioPut`,
  `writeClips(ti, [...tr.clips, {file, at, offset: 0, len: null}])` + `saveDraft()` = one `anno` undo step.
  Without `ontoTi` it makes the track as today (one `group` undo step). The `ontoTi` branch goes BEFORE the
  `S.audioReplaceTi` branch (a stale replace target must not swallow a take) and `continue`s like it. `at` is
  already a grid tick (above), so `setAnchorBQ` keeps it.
- Its `key0`/`switched()` guard, fed `opts.key`, covers a song change during the async tail: the take is then
  NOT added (message says so; the bytes stay in IndexedDB under the old key).
- A take shorter than 0.2 s or with no samples adds nothing and says so.

**Stops that must commit, not lose, the take:** ● or ■, R key, `visibilitychange` hidden, the
stream track's `ended` event (interface unplugged), 10-minute cap (Q4). All call `stop()`.
Song switch is the exception (review F6): the commit is async (worklet flush, `idbAudioPut`) and the song is
gone before it lands, so it cannot be promised. Default: a song switch during a take stops it and the take is
dropped with the message above; it never lands on the other song. Help entry says "stop before opening another
song".

**Permission and privacy (AC4).** First use = no `ff1roll-mic-ok` device flag (set after the first stream
opens). Not the Permissions API state (review F7): Safari and the iPad web view report `prompt` on every
visit, so the sheet would come up before every take; and a Chromium site already `granted` for Dictation would
never show the reason. The API is used only for `denied` -> skip the sheet, show the blocked message.
First use: `appConfirm("USE THE MICROPHONE?", "Night Roll records what the microphone hears onto
this track. The recording stays on this device and is saved with your song, like a file you import. It is not
sent anywhere else.", "Continue", "Not now")`, then the browser's own permission prompt (unavoidable, not a
JS dialog). `NotAllowedError` -> in-app sheet: "The microphone is blocked. Allow it for this site in the
browser's site settings (iPad: Settings › Night Roll › Microphone), then tap Record again." `NotFoundError` ->
"no microphone found". No `alert/confirm/prompt` anywhere. The take's bytes never go into Ask context.

**iPad web view (web side only).** Set `audioSessionType("play-and-record")` while the stream is open and back
to `"playback"` after (iOS mutes or ducks output otherwise; no-op where `navigator.audioSession` is missing).
As ordered this is undone at once (review F9): `playInner` sets `audioSessionType("playback")` unconditionally
(transport.js l.264) right after `micOpen`, and `rebuildAudio`, `stop()`, `metHalt` and the engine's
`visibilitychange` set `playback`/`ambient` too. Under an explicit `playback` session WebKit is expected to
silence capture (not checked on a device). Fix in `src/audio/transport.js`: `playInner` asks for
`S.micTake ? "play-and-record" : "playback"`; `rebuildAudio` restores `play-and-record` as it restores
`playback`; `micFinish`/`micAbort` hand the session back (`ambient`, or `playback` while the click runs) AFTER
the stream's tracks are stopped. Read `outLat` after `play()` resolves, not at ●: the session change can move it.
`S.outLatencyNative` already feeds `outLat`. Native follow-ups, NOT built here, go in the ship note:
1. `NSMicrophoneUsageDescription` is already in `night-roll-app/ios/App/App/Info.plist`; check its wording
   matches the in-app reason.
2. No `requestMediaCapturePermissionFor` WKUIDelegate was found in the shell's Swift (grep); whether
   Capacitor's own handler grants it is unverified. Without it WKWebView may re-ask every launch.
3. The shell should send `AVAudioSession.inputLatency` the way it sends `nr-output-latency`; until then
   `inLat` is 0 on the iPad and the trim pref is the only correction.

## Done-test (proof per AC)

vm file `tests/mic-record.test.mjs` (new; add `"mic-record"` to FILES in `tools/run-tests.mjs`). Run:
`node tools/run-tests.mjs mic-record night-roll modules pwa boot-order controls lint-tests`.
e2e file `tests/e2e/mic-record.spec.mjs`, chromium only. Run once, headless:
`npx playwright test tests/e2e/mic-record.spec.mjs --project=chromium --workers=1`.
The spec's own `test.use({launchOptions: {args: [...]}, permissions: ["microphone"]})` must repeat the
project's two flags (`launchOptions` is replaced, not merged): `--autoplay-policy=no-user-gesture-required`,
`--disable-audio-output`, plus `--use-fake-device-for-media-stream`, `--use-fake-ui-for-media-stream`,
`--use-file-for-fake-audio-capture=<absolute path>/tests/e2e/fixtures/click-500ms.wav`. If the fake capture
does not run with `--disable-audio-output`, swap it for `--mute-audio`; never run with audible output.

Spec setup the tests depend on (review F10):
- Do NOT use `openApp` from `tests/e2e/helpers.mjs`: it replaces `window.AudioContext` with an inert fake (no
  `audioWorklet`, no `createMediaStreamSource`, clock from `performance.now()`), so nothing here would run or
  measure anything. Copy `audio.spec.mjs`'s own `open()` (mode pin, `__NR_EXPOSE`, the off-localhost
  `page.route` abort, `?folder=opfs`) and leave AudioContext real. First assertion of every timing test:
  `S.audio instanceof AudioContext && S.audio.audioWorklet` and `currentTime` advances, so a stubbed or stalled
  context fails loudly instead of passing on zeros.
- `test.skip` on non-chromium, as `audio.spec.mjs`. Drive ● with a real `page.click("#recbtn")` (a tap, for
  `gestureActive()`), not `evaluate`.
- `met.countIn` defaults to false: the AC1 test and test A set it on first.
- Every test seeds `ff1roll-mic-ok` in `addInitScript` except "first use shows the reason sheet". That one and
  the refusal test sit in their own `describe` with `test.use({permissions: []})`; the fake-UI flag still
  answers the browser prompt.
- The no-network assertion collects requests from the ● tap to the committed clip (and across Save in AC2),
  not from page load: boot makes off-localhost requests that the route aborts, and `page.on("request")` still
  reports those.
- Tests A, B and AC1 start from an off-grid cursor (e.g. `playCursor = barTicks() + 137`) as well as a bar
  line: only the off-grid case exercises the anchor snap (F1).

| AC | Proof |
|---|---|
| AC1 | vm "mic: ● on an audio track starts a mic take, on a note track still records MIDI"; vm "mic: count-in on pushes playT0 one bar and the take is kept from playT0 + lat"; e2e "fake mic: record from bar 2 with count-in" asserts clip `at === barTicks()` and that `metClick` was scheduled for the count-in bar. |
| AC2 | e2e "take: nudge, trim, one undo, save, reload" in `?folder=opfs` (as `audio.spec.mjs`): `moveClip`, `trimClip`, one `editUndoPop` removes the take (clip count back), redo, `saveSongAs`/Save, reload -> clip `status "ready"`, `where "folder"`, same `at/offset`. Reloaded file: `<song>.audio/take-1.wav` in OPFS. Screenshot `docs/plans/2026-12-21-mic-record-take.png` (Tracks view, take on the lane). vm "mic: a take onto a selected audio track is one undo step". |
| AC3 | e2e "loopback: metronome clicks land on their beats within 10 ms" and "fake mic: placement matches an independent tap within 10 ms" (below); vm "mic: micAlign ..." (4 cases below). The note quotes the measured worst-case ms. |
| AC4 | e2e "refusal shows an in-app message" (`getUserMedia` stubbed to reject `NotAllowedError` via `addInitScript`; `page.on("dialog")` must never fire; message visible; screenshot `...-mic-refused.png`); e2e "first use shows the reason sheet" (screenshot `...-mic-reason.png`); every e2e test asserts no request left localhost and none was POST/PUT (`page.on("request")`). |
| AC5 | Web: the e2e above. iPad web view: NOT PROVED (no simulators on this Mac); say so in the note with the 3 native follow-ups. vm: FEATURES keyword present in help; "act: record_audio ..." through `askAct`; the generated AI-commands rows test stays green. |

### AC3 tests in detail

The fake device loops the wav from the moment capture starts. It is not tied to what the page plays, so it
cannot be a played-then-recorded loop on its own. Two tests, each measuring something real:

**A. Simulated loopback (the app's own click, a known path delay).** Test seam `S.micTest = {node, inLat,
outLat}`: when set, the recorder takes `node` as its source instead of `getUserMedia` and uses the given
latencies. The test starts the metronome (follow mode), routes `S.metGain -> DelayNode(0.050) -> S.micTest.node`
with `inLat 0.020, outLat 0.030` (the delay stands in for speaker + air + mic), records 4 bars at 120 bpm with
count-in, stops, waits for the clip to decode. It finds click onsets in the take (|x| > 0.1, 150 ms
refractory), maps each to song seconds (`tickToSec(c.at) + k/sr - c.offset`) and asserts every one is within
10 ms of a beat (expected about 3 ms: one render block plus the click's bandpass rise). Control in the same
test: latencies set to 0 with the same delay must read 40-60 ms late, so the test fails if compensation is
removed or its sign flips.

**B. Fake mic through real `getUserMedia`.** Fixture `tests/e2e/fixtures/click-500ms.wav` (48 kHz mono 16-bit,
exactly 24000 frames, a 2 ms burst at frame 0; made by a 15-line node script, committed with it under
`tools/`). Record 4 s. The test hangs its own tap worklet on `S.micTake.src` (the same MediaStreamSource
output, none of the recorder's code) that reports the context frame F of each threshold crossing. Asserts:
(1) for each click, song position from the tap, `fromSec + F/sr - S.playT0 - S.micTake.lat`, equals the position
read back from the saved clip within 10 ms: capture, stamping, cut, WAV encode, anchor tick and decode add no
offset; (2) the gaps between consecutive onsets in the take equal the tap's gaps for the same clicks within
1 ms (no dropped blocks in our code, right sample rate), and the MEDIAN gap is 0.500 s +/- 2 ms. Not "every gap
is 0.500 s" (review F11): the fake device and the context run on separate timers, so a late capture callback on
a loaded machine or CI shows up as a real gap at the source, and whether Chromium loops the file on an exact
24000-frame period was not checked. Those are the fake device's, not the recorder's; the tap sees them too.

**What this does not prove.** No air, speaker, microphone or interface is involved. Both tests trust the
latency numbers the browser reports; those are known to be short on Bluetooth, Safari gives no input latency,
and WKWebView gives no `outputLatency`. A true acoustic loopback (cable from output to input, or speaker to
mic) on a real device is a manual check listed as "not proved" in the ship note, with a to-do for it; the
trim pref is the correction when a device reads late.

### vm cases for `micAlign` / helpers (`tests/mic-record.test.mjs`)

- "mic: micAlign cuts to playT0 + out + in + trim" (48 kHz and 44.1 kHz, result within half a sample)
- "mic: micAlign with a late capture start moves the anchor, keeps the audio"
- "mic: micLatency ignores missing, negative, NaN and > 1 s figures; clamps the trim pref"
- "mic: micJoin fills a gap between blocks with silence and keeps frame order"
- "mic: a take is refused at a speed other than 100% and on a locked song"
- "mic: an off-grid start anchors on the 16th before it and pads the difference with silence" (F1)
- "mic: with a ruler cycle set the take is anchored at the cycle's top, not the cursor" (F3)
- "mic: record, undo, record again gives a new file name; the second clip is not the first one's buffer" (F2)
- "mic: a second ● while the mic is opening cancels; keys played during a take add no notes" (F4, F5)
- "mic: a take whose song changed before commit is added to neither song" (F6)

## Sweep list

- Other record entry points: R key (`src/ui/chrome.js` l.2199, clicks `#recbtn`, fine); `captureKeep` and Ask
  `keep_that` (refuse audio tracks already, keep); `src/ask/tools.js` l.1769 and `src/ask/forward.js` l.38
  (`S.recording` gates, should hold for a mic take: test one); `chip-stream.js` `S.recording` checks (unchanged);
  parked branch `midi-input` (touches the same handler: note the conflict in open-items.md).
- `recFinishImpl` removes `.rec` and sets `S.recording = false`: must also end the mic take; the Instrument
  panel must NOT auto-open for a mic take.
- `importAudioFiles` callers (`hub.js` l.1078 and l.1863, `stems.js` l.297/377, `#audioinput` change handler): the new
  `opts` is optional; their behaviour must not change (existing `audio.spec.mjs` test still describes it).
- Web/native twins: the iPad app's web view (3 follow-ups above); NR Native (`night-roll-ipad`) has its own
  recorder or none: add a row to its parity list only (grep `native-parity`), build nothing.
- Retro Player edition (`PLAYER`): `#recbtn` is hidden; no mic code may run or prompt there.
- `src/ui/mac-dictation.js` also calls `getUserMedia`: Speak during a take must not kill the take's stream
  (separate streams; add one line to the help entry if it does on Safari).
- `privacy.html`: add a Microphone recording line next to Dictation.
- `docs/ai-parity.md` l.165 and l.201 rows; `docs/daw-inventory.md` l.280 MISSING -> HAS.
- Export/bounce and Stems read clips generically; open one song with a take and Download audio once in e2e
  only if cheap, else list as not proved.

## Questions (builder uses the default; none waits on Josh)

- Q1. An audio track cannot exist without a clip, so how is the FIRST take made? Default: the ＋∿ chip opens
  a two-row in-app menu, "Choose a file…" (today's behaviour) and "Record with the microphone" (arms a take
  that creates track `take` at commit). ● on a selected audio track adds a clip to that track.
- Q2. A take over existing pieces on the same track: replace or overlap? Default: overlap, nothing is
  removed (moves already allow it). Confirm `buildSchedule` plays both; if not, refuse with a message.
- Q3. Monitoring (hearing yourself through the app)? Default: none; it feeds back on speakers.
- Q4. Longest take? Default: 10 minutes (about 58 MB of 16-bit mono at 48 kHz), then it stops and commits.
- Q5. Trim control? Default: one number field, Settings › Other, "Mic timing trim (ms)", device pref. No
  calibration wizard (follow-up to-do).
- Q6. Live feedback while recording? Default: red blinking ●, status line "recording the microphone onto
  <track> · 0:07 · ● or ■ stops", and "no sound is reaching the microphone" if the peak stays under 0.005
  for 2 s. No live waveform in v1.
- Q7. Ask action shape? Default: `record_audio {track?, stop?}`: selects the named audio track and answers
  "ready: tap ● to start" (it never starts the count-in itself, same reason as ai-parity l.201, and iOS wants
  a tap for the microphone); `stop: true` stops a running take and reports where it landed.
- Q8. "Nothing is uploaded" wording, given Save writes the take to the user's own folder or repo? Default:
  the sheet text above ("saved with your song, like a file you import. It is not sent anywhere else").
- Q9. Browser without AudioWorklet or `mediaDevices`? Default: in-app message "this browser can't record
  audio", no ScriptProcessor fallback.

## Steps

1. (mechanical) `src/state.js`: add `micTake: null`, `micTest: null`, `micWorkletCtx: null` (the context the
   processor was loaded into, F8). No top-level `let` anywhere.
2. (judgment) New `src/input/mic.js`: pure `micAlign`, `micLatency`, `micJoin`; the serialized processor
   function; `micOpen()` (reason sheet, stream or `S.micTest`, worklet, audio session); `micStart(ti)`;
   `micFinish()`; `micAbort()`; `initMic()` (visibility + track-ended listeners). Check the layer rules with
   `node tools/split/check.mjs`; if `input/` may not import `import/hub.js`, route through `src/hooks.js` +
   `src/wire.js` as `recFinish` does. Also: the grid-anchor helper (F1); the processor's name in
   `tools/split/check.mjs` `SERIALIZED` with the three worklet names allowed for it (F8); `src/audio/transport.js`
   session type in `playInner` and `rebuildAudio` in `src/audio/engine.js` (F9).
3. (mechanical) Register the module: `index.html` modulepreload (next to l.2154), `sw.js` `APP_MODULES` +
   `SW_VERSION` bump with a note, `node tools/gen-manifests.mjs` for `MODULES_HASH`; call `initMic()` from
   `src/main.js` in order.
4. (judgment) `src/import/hub.js` `importAudioFiles(items, opts = {})`: `at`, `ontoTi`, `key`, `noAlign`,
   `noGate` as designed; `ontoTi` branch before `S.audioReplaceTi`; the unique-slug loop also counts
   `audioBufCache` names as taken (F2). No change when `opts` is empty.
5. (judgment) `src/input/record.js`: `#recbtn` handler branches to the mic path (await `micOpen` BEFORE
   `S.recording = true`) with the opening / after-await / after-`play()` guards from "Order at ●" (F4, F5);
   `inputNoteOn` skips `recNoteOn` while `S.micTake`; `recFinishImpl` calls `micFinish()` when `S.micTake`;
   button label through `setControl()` ("Record the microphone onto the selected audio track").
6. (judgment, UI) `src/ui/trackbar.js` l.253 ＋∿ menu (Q1); Settings › Other trim field in `src/ui/sheets.js`
   + `index.html`; refusal sheet. Style: `/Users/joshcough/dev/joshcough/nr/style-guide/README.md` and
   `tokens.json` (radius-md menu rows, one Primary per sheet, `bad` only for status, CSS in `css/app.css`).
   The worker's UI review step (fresh reviewer, new-user walk) covers these three surfaces.
7. (mechanical) `tests/mic-record.test.mjs` + FILES entry in `tools/run-tests.mjs`; vm cases listed above.
8. (mechanical) `tools/make-click-fixture.mjs` + `tests/e2e/fixtures/click-500ms.wav`; one line in
   `tools/README.md`.
9. (judgment) `tests/e2e/mic-record.spec.mjs` (own `open()`, real AudioContext, never `openApp`: see "Spec
   setup"): tests A and B, AC1 count-in, AC2 save/reload, AC4 refusal and
   reason sheet, the no-network assertion, three screenshots into `docs/plans/`. Run it once headless with
   the command above; quote the measured ms.
10. (mechanical) `src/ask/actions.js` `record_audio` entry (+ helper in `src/ask/tools.js` if needed), then
    `node tools/build_ask_help.mjs && node tools/build_help.mjs`; vm test through `askAct`.
11. (mechanical) `help/help.html`: new `<dt>Record the microphone</dt>` after "∿ Audio tracks (recordings)"
    (l.191), touch first then the R key; say headphones, speed 100%, the trim setting, where the take is
    stored. FEATURES keyword `"Record the microphone"` in `tests/night-roll.test.mjs` (l.3351). Then
    `node tools/build_help.mjs` (never hand-edit docs/HELP.md).
12. (mechanical) Docs: `NIGHT-ROLL.md` (Module map line for `input/mic.js`; new section "Mic record" with the
    alignment math, the `importAudioFiles` opts, the test seam, what the tests do not prove; a pointer from
    "Audio tracks"); `docs/ai-parity.md`; `docs/daw-inventory.md`; `privacy.html`; `open-items.md` (acoustic
    loopback check, calibration wizard, 3 native follow-ups, `midi-input` conflict);
    `changelog.d/mic-record.md` (`- ` lines). WEB-SESSION.md and README.md: no change expected, check.
13. (mechanical) Final gate: `node tools/split/check.mjs`; the vm command above; the single e2e spec. Ship
    note says "proved by:" per AC and "not proved: iPad web view, real acoustic loopback".

## Plan review (2026-12-21)

Checked against the code in this worktree. Steps and design above are already amended; F-numbers are cited there.

- **F1. A clip cannot sit on an exact tick (AC3 fails).** `setAnchorBQ` snaps every anchor to a quarter of a
  beat (`snapBeat`, grid.js l.522) and `at` is read back from it. A take started at an off-grid cursor (■ parks
  the cursor on the heard line, so that is the usual case) lands up to half a 16th off: 62 ms at 120 bpm.
  Fix: anchor on the 16th at or before the start and pad the take's front with silence for the difference.
- **F2. Record, undo, record again plays and saves the OLD take.** Counter names are reused once the clip is
  undone; `audioBufCache` is never cleared, so the new clip gets the old buffer, and Save skips a file whose
  cache entry is already `folder|repo`. Fix: timestamp names, and cached names count as taken.
- **F3. With a ruler cycle set, the take is anchored at the wrong place.** `play()` moves the start to the
  cycle's top. Fix: read `S.playOffset` and `S.playT0` after `play()` resolves.
- **F4. The mic opens before `S.recording` is set, with no guard.** A second ● / R opens a second stream; ▶
  starts playback under it; `S.audio` may not exist or may be suspended; `play()` may rebuild the context or
  never start, leaving the mic open. Fix: `opening` state, `ensureAudio` + `resumeAudio` first, re-checks after
  each await, abort if the transport did not start on the same context.
- **F5. Keys or MIDI played during a mic take are written as notes onto the audio track** (`inputNoteOn` only
  checks `S.recording && S.playing`). A new ● during the previous take's save overwrites `S.micTake`. Fix: both guarded.
- **F6. "Song switch commits the take" cannot hold, and can write into the wrong song.** `importAudioFiles`
  reads `S.songKey` when called, which is after `micFinish`'s await. Fix: pass the take's own song key; on a
  switch the take is dropped with a message; the plan no longer promises a commit there.
- **F7. The reason sheet would show before every take on Safari / iPad** (Permissions API stays `prompt`), and
  never on a Chromium site already granted for Dictation. Fix: a device flag decides first use.
- **F8. `check.mjs` fails on the worklet processor** (worklet globals are in no allow-list; `SERIALIZED` is a
  fixed two-name list), and a boolean "worklet loaded" goes stale when `rebuildAudio()` replaces the context.
  Fix: list the processor in `SERIALIZED` with its three globals; remember the context, not a boolean.
- **F9. `play()` sets the audio session back to `playback` right after `micOpen` set `play-and-record`**
  (transport.js `playInner`; also `rebuildAudio`, `stop()`, `metHalt`). iPad only, and the effect on capture is
  not checked on a device. Fix: `playInner`/`rebuildAudio` keep `play-and-record` while `S.micTake`.
- **F10. e2e setup gaps.** `openApp` stubs AudioContext (the spec needs a real one: use `audio.spec.mjs`'s
  `open()`); `met.countIn` is off by default; file-level `permissions: ["microphone"]` makes the reason-sheet
  test unreachable; "no request left localhost" from page load trips on boot's aborted requests; every test
  started on a bar line, which hides F1. All fixed in "Spec setup".
- **F11. Test B's "every gap is 0.500 s +/- 2 ms" is likely flaky** (two independent timers; fake-file loop
  period unchecked). Fix: compare the take's gaps with the tap's, and assert the median only.
- Small, fixed in place: `monoWavBytes` takes an AudioBuffer shape, not a Float32Array; `importAudioFiles` is
  called at hub.js l.1078 and l.1863 (not l.1074); the `ontoTi` branch must precede `S.audioReplaceTi`.

Not checked here (no browser run allowed in review): that fake capture works together with
`--disable-audio-output`, and `addModule` from a Blob URL in headless Chromium. `index.html` has no CSP and
`http://localhost` is a secure context, so nothing in the app blocks either; step 9's single run is the proof.

### Not raised

- Line numbers for record.js, transport.js l.317/l.539, capture.js l.192, publish.js l.104, chrome.js l.2199,
  trackbar.js l.253, help.html l.191, the FEATURES list, daw-inventory l.280, ai-parity l.165/l.201: correct.
- Count-in and open-ended tape come free once `S.recording` is set before `play()`: true (l.317, l.370).
- `ontoTi` via `writeClips` is one `anno` undo step; the new-track path is one `group` step: true.
- `noAlign` is needed: auto-align would trim the take's lead-in after decode. True, and correctly skipped.
- Decode resamples to 48 kHz (`OfflineAudioContext(1, 1, 48000)`): time is kept; tests must use the buffer's rate.
- AudioWorklet over MediaRecorder; no monitoring; overlap on the same track (Q2); 10-minute cap (Q4).
- `visibilitychange` hidden stops the take on desktop too: a choice, needed on iOS.
- Save writes the take to the user's own folder or repo: Q8's wording covers it.
- Test A measures the app's own maths against a known delay, not a real device: the plan says so.
- vm tests need `getUserMedia`/worklet stand-ins in the harness: the `S.micTest` seam covers it.
