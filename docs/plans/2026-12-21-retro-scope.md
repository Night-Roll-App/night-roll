# Scope view: each sound channel's wave drawn live (retro-player#16)

Plan (Fable planner, 2026-12-21). Branch `retro-scope`. Web only; no Swift changes.

Two things to know before building:
- **Samples come from AnalyserNode taps, not the PCM buffers.** The built-in songs have no PCM at all (reasons under Design).
- **AC4 has no producer in the web code.** No path keeps a song as one mixed file, so the plan picks a definition (Q1) and tests it with a scratch song.

## Story, AC by id

- AC1: a view button on the player switches between the roll and Scopes: one small wave per voice, in that voice's track colour, labelled with its name.
- AC2: each wave is steady (triggered on a rising zero crossing) and follows what is heard, including the Bluetooth delay the playhead already allows for.
- AC3: a muted voice's scope is dimmed; tapping a scope mutes or unmutes that voice.
- AC4: a song kept as one mixed file shows one scope for the mix and says why.
- AC5: drawing never causes audio dropouts on the oldest supported iPhone (measured, no underruns over 3 minutes); the view is paused when the app is in the background.
- AC6: the choice of view is remembered; Help names it; tests cover the trigger and the mute tap.

## What is there today

- **Graph** (`src/audio/engine.js`): every source connects to `trackGain(ti)` (fader, mute, solo), then `S.trackPanners[ti]`, `tg._level`, `S.master`, limiter. Synth notes, chip whole-render sources (`chipPartSrc` in `src/audio/chip.js`), stream chunks (`chipStreamScheduleChunk` in `src/audio/chip-stream.js`) and keep-pitch chunks all enter at `trackGain(ti)`.
- **Gains are rebuilt on every stop**: `stop()` in `src/audio/transport.js` sets `S.trackGains = []` and disconnects the old ones 400 ms later. `ensureAudio` and `rebuildAudio` reset them too.
- **Precedent for taps**: `ensureMixerMeters` / `teardownMixerMeters` in `src/ui/mixer.js` connect one AnalyserNode per track to `S.trackGains[ti]` with no output, built only while the Mixer is open.
- **Per-voice PCM exists only for console songs**: `chip.buffers[name]` (whole render), or `chip.stream.cache.get(idx).buffers[name]` (2 s chunks; only the current chunk and the one before it are kept).
- **Built-in songs have no PCM**: `albums/originals/*` and `albums/starters/*` are `.mid` plus rollnotes with no console file, so synth voices play them.
- **Heard time**: `outputLatencySec()` in `src/audio/transport.js` is the larger of `AudioContext.outputLatency` (else `baseLatency`) and `S.outLatencyNative`, capped at `OUT_LATENCY_MAX_SEC` = 1. `S.outLatencyNative` is set by `nowPlayingLatencyWatch` in `initPlayer1` and re-sent on every route change. `heardSec()` is the playhead's clock.
- **Mute**: `playerTrackMute(ti)` in `src/player/player.js` toggles `S.trackState[ti].muted`, then `updateTrackGains()` and `draw()`. Audibility including solo is `trackAudible(ti)` in engine.js.
- **Player bar** (`index.html`): `#playerlib`, `#playernowbtn`, `#playertrans`, `#playertracks`, `#playersettings`. Landscape-phone CSS gives each an `order`; 8 is free.
- **Roll**: `#rollwrap > canvas#roll`. The play loop's `tick` reads `wrap.clientWidth`, so `#rollwrap` must keep its size.
- **Prefs**: `nr-player-*` keys in localStorage.
- **Help tab actions**: `PLAYER_HELP_ACTIONS` (player.js), named by `data-action` on a `help/help.html` entry.
- **Ask**: `#askbtn` is hidden in the player edition. The menu cap is `all < 5700` chars in `tests/night-roll.test.mjs`, about 5,670 used.
- **Test fakes**: `tests/harness.mjs` and `tests/e2e/helpers.mjs` fake `createAnalyser` with `getByteTimeDomainData` only, and have no `createDelay`.

## Design

### Samples: an AnalyserNode tap per voice

Per voice, while Scopes is showing: `S.trackGains[ti]` → `DelayNode` (delayTime = `outputLatencySec()`) → `AnalyserNode` (fftSize 2048, no output). The main thread reads it once per frame.

Why not the PCM buffers: built-in songs and MIDI imports have no PCM; console songs mix sources per track (synth fallbacks, dpcm on the noise track), and the sum at `trackGain(ti)` is the voice as heard; streamed songs, keep-pitch and seam loops would each need their own position maths; the Mixer already taps this way.

- No ScriptProcessor or AudioWorklet. Added audio-thread work: two native nodes per voice, only while Scopes is visible and playing, torn down otherwise.
- The tap is after the fader, so a muted voice draws a flat line, dimmed ("what is heard").
- Mute, solo and volume are before the tap; master volume and a muted output after it, so scopes work with output muted.
- **Streamed songs**: chunk sources connect to `trackGain(ti)`, so the tap sees them with no whole-song buffer.
- **Taps follow the gains**: each frame, if `S.trackGains[ti]` is not the node the tap is wired to, disconnect and rewire. No gain yet: flat; never call `trackGain(ti)` to create one.
- **Every disconnect is in try/catch** (review R6): `stop()` disconnects the old gains itself 400 ms later, and `oldGain.disconnect(delay)` on a node that is no longer connected throws InvalidAccessError (as `teardownMixerMeters` guards). The frame function requests the next rAF first, then does its work, so one throw cannot end the loop.
- **Delay**: `createDelay(OUT_LATENCY_MAX_SEC)`. Each frame read `outputLatencySec()`; when it differs by more than 10 ms, `delayTime.setValueAtTime(v, S.audio.currentTime)`.

### Trigger: a pure function (src/player/scopes.js, no DOM, no S)

```js
export const SCOPE_FFT = 2048, SCOPE_WIN = 1024, SCOPE_HYST = 0.1, SCOPE_SILENCE = 0.002;
// → {at, found}: the window to draw is buf[at .. at + win)
export function scopeTrigger(buf, win = SCOPE_WIN, hyst = SCOPE_HYST)
```

1. `last = buf.length - win`; if `last <= 0` return `{at: 0, found: false}`.
2. `mean` = average of `buf`; `peak` = max `|buf[i] - mean|`.
3. `peak < SCOPE_SILENCE` → `{at: last, found: false}`.
4. `h = peak * hyst`. Walk `i` 1..`last`, `v = buf[i]-mean`, `p = buf[i-1]-mean`: `v < -h` arms; armed and `p <= 0 && v > 0` → `{at: i, found: true}`.
5. No crossing: `{at: last, found: false}`.

Also pure: `scopeColumns(buf, at, win, n, mean)` (n column values) and `scopeGrid(count, w, h)` → `{cols, rows, cellW, cellH}`.

**Height (review R3)**: the tap is before the track level, so a voice arrives small (an NES pulse at full volume is about ±0.15, a quiet one far less); drawn at unity it is a few pixels tall. Each tap keeps a peak hold: `scopeHold(hold, peak)` (pure) → `max(peak, hold * SCOPE_RELEASE)`, `SCOPE_RELEASE = 0.97` per drawn frame (about 1 s to fall to a third). The wave is drawn at `v / max(hold, SCOPE_FLOOR)` × 80% of the half height, `SCOPE_FLOOR = 0.02`, so a loud voice fills the cell, a decay still shows, and near-silence is not blown up into noise. The hold is kept on `S.scope.taps[i]` and reset when the tap is rebuilt.

### Voices and the one-mix case

- `scopeVoices()` → `[{ti, name, color}]`: tracks with notes or `kind === "audio"`. Name `tr.name || "track " + (ti + 1)`; colour `trackColor(ti)` from `src/render/roll.js`.
- Leave out a `"voiceN kit"` track while the console voice carries it (`chipActive() && chipSourceName(tr.name) !== tr.name && chipHas(tr.name)`).
- `scopeMixReason()` → sentence or null. Default (Q1): one mix when every sounding track is `kind === "audio"` and there is at most one.
- Mix cell: each `S.trackGains[ti]._level` fans into one delay and analyser.
- Line: "One wave for the whole song: it is kept as a single mixed recording, so its voices cannot be shown apart." The mix cell is not a mute button.

### Screen

- **Button** `#playerview` in `#playerbar`, between `#playertrans` and `#playertracks`. Inline stroke wave icon, `.plbl` "Scopes", `aria-pressed`. Aria via `setControl("playerview", {aria})`; registered in `CONTROLS` (`src/ui/controls.js`). Landscape phone `order: 8`.
- **`playerLayout()` anchor (review R2)**: it puts `#playertrans` back with `bar.insertBefore(trans, $("playertracks"))`, which would land it after the new button once the window has been phone-narrow (iPad Slide Over, a resized browser). Change the anchor to `$("playerview")`.
- **Container** `#playerscopes` inside `#rollwrap` after `canvas#roll`: absolute inset 0, `var(--bg)`, scrolls, `hidden` in roll view.
- Inside: `#pscopenote` (AC4 line), `#pscopegrid` with one `<canvas id="pscopecanvas">` (absolute, pointer-events none, aria-hidden) and one `<button class="pscope">` per voice.
- **Cells**: `var(--panel)`, 1px `var(--grid)`, radius 10, at least 56 px tall. Columns: 2 under 480 px, 3 under 900, else 4; 1 when 3 voices or fewer.
- **Label**: mono, `var(--text)` (not `--dim`: the style guide says it fails 4.5:1 under 13 px).
- **Muted**: `aria-pressed="true"`, label "pulse1 · muted", wave and label at 35% opacity (the app's `.chip.muted`). Dimming follows `!trackAudible(ti)`; the word follows `S.trackState[ti].muted`.
- **Tap**: `playerTrackMute(ti)`, refresh that cell.
- **Changes made elsewhere (review R4)**: mute, solo and volume also change in the Tracks tab, with the sheet over the scopes and the loop paused. `S.scope.key` therefore holds, per voice, `ti`, name, `muted` and `trackAudible(ti)` as well as the song; `scopesSync` repaints labels, aria and dimming whenever it differs, playing or not.
- **Stored**: localStorage `nr-player-view` = `"roll"` | `"scopes"`. Not synced.

### Draw budget

- 1 canvas; DPR capped at 2; sized on layout only.
- Per voice per frame: one 2048-sample read into one shared `Float32Array` (`getFloatTimeDomainData`, else bytes + convert); ≤1024 samples scanned; ≤ `min(cellW, 512)` points, one `stroke()`, lineWidth 1.5, no shadow.
- 30 fps (`SCOPE_FRAME_MS = 33`).
- rAF only when: view is scopes, `!document.hidden`, `S.playing`, player sheet closed. Otherwise no rAF and no taps; last picture stays.
- 250 ms `setInterval(scopesSync)` only while view is scopes. `scopesSync()` and `scopesFrame(ts)` are exported and take no hidden state from the timer or rAF, so a test can call them (review R5).
- `visibilitychange` (hidden) and `pagehide`: cancel rAF and `scopesTeardown`.
- No per-frame allocation: buffers and rects on `S.scope`.

### State

`src/state.js`: `scope: {view: "roll", running: false, raf: 0, timer: 0, lastT: 0, frames: 0, taps: [], mixTap: null, buf: null, bytes: null, cells: [], key: null, cost: []}` (`cost`: ring of last 600 frame costs in ms).

### Ask

Not applicable: the scope view exists only in the player edition, where the Ask panel is hidden. Its AI hook is the Help tab: a `show_scopes` entry in `PLAYER_HELP_ACTIONS`. No trim of the Ask menu needed.

## Done-test

Vm: `tests/scopes.test.mjs`. Browser: headless Chromium, player edition by routing `src/edition.js`, output muted (`--mute-audio`), built-in songs only. Screenshots in `docs/plans/2026-12-21-retro-scope/`.

| AC | Proof |
|---|---|
| AC1 | vm T1 (button switches, one cell per voice with name and colour); screenshots 390×844 and 1024×768, roll and Scopes while playing; in each sounding cell the wave's pixels span at least 40% of the cell's height (a flat line would pass "non-background pixels"; review R3) |
| AC2 steady | vm T2 (sine at 16 phases triggers at the rising crossing), T3 (noise in band no trigger; DC-offset square triggers; silence / no crossing / short buffer → found false), T3b (`scopeHold`: jumps up at once, falls by `SCOPE_RELEASE`; a ±0.05 wave draws at 80% of the half height, a ±0.001 one stays under the floor) |
| AC2 delay | vm T4 (tap delay = `outputLatencySec()`, follows a change, clamps at 1 s) |
| AC3 | vm T5 (tap mutes/unmutes, aria-pressed, "· muted", solo elsewhere dims without the word); screenshot of a muted cell |
| AC4 | vm T6 (one-recording scratch song: one cell, note says why, not a mute button; built-in: null). Real one-file song: not proved on the real screen |
| AC5 pause | vm T7 (hidden / pagehide / paused / roll view: not running, no taps, frames stop; visible restarts); browser: hidden override stops frames |
| AC5 frame time | headless Chromium: Scopes on for a timed run, plain and with CPU throttle 4×; median / p95 / max frame cost from `S.scope.cost`, long tasks. Recorded under "Measured" |
| AC5 device | Not proved here: the 3-minute oldest-iPhone run stays open |
| AC6 | vm T8 (remembered; bad value → roll; nothing written outside player edition); FEATURES keyword "Retro Player: scopes"; vm T9 (Help's show_scopes from the open Help tab: the sheet closes and the view is scopes; run again while scopes is showing: still scopes) |

## Sweep list

- `stop()` swaps `S.trackGains`: taps rewire next frame; old nodes disconnected.
- `rebuildAudio` / closed context / offline bounce: tear down when `S.audio` differs from the taps' context; never tap an OfflineAudioContext.
- Mixer meters share the gains: run `effects mixer-fx` tests.
- Other editions: `initScopes1` returns when `!PLAYER`.
- Fakes: add `createDelay` to `tests/harness.mjs` and `tests/e2e/helpers.mjs`. The harness's `param()` ignores `setValueAtTime` and its `connect()` records nothing, so the fake delay needs its own `delayTime` (`{value, setValueAtTime(v) { this.value = v; }}`) and keeps `maxDelayTime`; T4 reads that, and sets `S.audio.outputLatency` / `S.outLatencyNative` after `ensureAudio()`. `requestAnimationFrame` returns 0 and never calls back, and `setInterval` is inert without `opts.intervals`: T7 calls `scopesSync()` and `scopesFrame(ts)` itself and reads `S.scope.running` (never the rAF id, as `ensureMixerMeterLoop` explains), `S.scope.frames` and `S.scope.taps.length` (review R5).
- Song changes in an album run: cells rebuild on song or voice-list change.
- Sheet open over the scopes: loop pauses.
- Portrait 390 px bar, 320 px, landscape 667×375, big text, VoiceOver labels, resize.
- Docs: NIGHT-ROLL.md (Scopes section, module map), docs/architecture/retro-player.md, open-items.md (device run), changelog.d/retro-scope.md, docs/ai-parity.md.
- `sw.js` `SW_VERSION`: take the next free number at merge time.

## Questions (the builder uses the default)

1. "One mixed file" in the web code? Default: the only sounding track is one `kind: "audio"` recording.
2. Muted voice flat or moving? Default: flat and dimmed (what is heard).
3. 30 or 60 fps? Default: 30.
4. Paused song? Default: keep the last picture.
5. Roll keeps drawing under the scopes? Default: yes, unless measurement shows it matters.
6. Synced by iCloud? Default: no.
7. Oldest supported iPhone? Default: the shell's deployment target's oldest; that run is Josh's and stays open.
8. Ask action? Default: not applicable; Help's show_scopes instead.
9. Reduced motion? Default: no special case.
10. More voices than fit? Default: 56 px rows, the container scrolls.

## Steps

1. (mechanical) `src/player/scopes.js` pure parts; `tests/scopes.test.mjs` T2, T3, T3b; modulepreload, `sw.js` APP_MODULES + SW_VERSION, devtools, run-tests name.
2. (mechanical) state line, CONTROLS entry, `#playerview` and `#playerscopes` markup; `playerLayout()` anchor (R2).
3. (judgment) CSS block at the end of the player section; tokens only.
4. (judgment) view state, voices, mix reason, render, tap. T1, T5, T6, T8.
5. (judgment) taps, teardown, read. Fakes. T4.
6. (judgment) loop and sync. T7.
7. (mechanical) `initScopes1()` from `src/main.js` after `initPlayer1()`.
8. (mechanical) `show_scopes` in `PLAYER_HELP_ACTIONS`, no import cycle (scopes.js imports player.js, never the reverse): `run: () => { if ($("playerview").getAttribute("aria-pressed") !== "true") $("playerview").click(); playerSheetClose(); }`. A bare click toggles back to the roll when scopes is already showing, and the Help chip runs inside the open sheet, which would stay over the view (review R1). T9.
9. (judgment) help/help.html entry; `node tools/build_help.mjs`; FEATURES keyword.
10. (judgment) browser proof: screenshots, mute tap, hidden pause, frame-time run.
11. (mechanical) docs, changelog, tests.
12. (judgment) UI review, fixes, confirmation pass.

## Plan review

Reviewer (Fable), 2026-12-21. Read against the worktree's code; nothing was built or run. The body above is already amended for each finding.

### Findings

1. **Help's `show_scopes` cannot be a bare click on `#playerview`.** The button is a toggle, so the action switches back to the roll when scopes is already showing; and the Help chip (`act.run()` in the Help tab) runs with the player sheet open, so the view changes behind the sheet and nothing visible happens. Fix: click only when `aria-pressed` is not "true", then `playerSheetClose()` (step 8, T9).
2. **`playerLayout()` would reorder the bar.** It restores `#playertrans` with `insertBefore(trans, $("playertracks"))`; with `#playerview` sitting between them, the transport lands after the view button once the window has been phone-narrow and widens again. Fix: anchor on `#playerview` (Screen, step 2).
3. **No vertical scale was defined, and the proof passes on a flat line.** The tap is before the track level, so console voices arrive at about ±0.15 or less; at unity scale in a 56 px cell that is a wave a few pixels tall. "Non-background pixels in each cell" is true of a flat line. Fix: a per-voice peak hold with a floor (`scopeHold`, Trigger section), T3b, and the browser proof asserts the wave's height.
4. **Cells go stale when mute, solo or volume change in the Tracks tab.** The loop is paused under the sheet and the plan rebuilt cells only on a song or voice-list change, so "· muted", aria-pressed and the dimming would stay wrong until the next tap. Fix: the sync key includes each voice's `muted` and `trackAudible` (Screen).
5. **T4 and T7 cannot work on the harness as written.** The fake `param()` drops `setValueAtTime`, `connect()` records nothing, `requestAnimationFrame` never calls back and `setInterval` is inert by default. Fix: the fake delay keeps its own `delayTime` and `maxDelayTime`; `scopesSync` and `scopesFrame(ts)` are exported and called by the tests; the running state is `S.scope.running`, not the rAF id (Sweep list, Draw budget).
6. **Rewiring a tap can throw and end the loop.** `stop()` disconnects the old gains 400 ms later; `oldGain.disconnect(delay)` after that throws InvalidAccessError. Fix: every tap disconnect in try/catch, and the frame requests its next rAF before doing work (Design).

### Checked and sound

- **Delay on a pre-destination tap**: the graph renders time t at `currentTime` = t and the speaker plays it `outputLatencySec()` later; a tap delayed by the same figure holds, at any moment, what the speaker is playing, and it is the same figure `heardSec()` subtracts. The analyser's own window adds at most 46 ms. A mute reaches the scope one delay later, in step with the ear.
- **Analyser with no output**: Chrome and WebKit both pull an unconnected AnalyserNode each quantum (the Mixer's meters depend on it, on the iPad too), and that pull runs the DelayNode in front of it.
- **Separate rAF loop**: `tick` owns `S.raf`, the scopes own `S.scope.raf`; `stop()` cancels only the first and the scope loop ends itself on `!S.playing`. No shared state.
- **`S.playing`**: right. It is false while a play waits on the console's voice and across `stop()`/`play()` pairs (seek, album advance, a fill hold); `scopesSync` restarts the loop within 250 ms.
- **CLAUDE.md**: state on `S.scope`, wiring in `initScopes1`, `setControl` for the registered button, module lists in step 1; `nr-player-view` is not a song-store key (`kvMoves`), so plain localStorage is right; scopes.js → player.js is one-way.
- **Style guide**: cells are `panel` with a 1px `grid` border and `radius-md`, 56 px against the 44 pt minimum, no shadow, the muted state carries a word; 35% dimming is the app's `.chip.muted`. No deviation. The label's colour was unstated and is now pinned to `text`.
- **AC4**: defensible. `src/audio/clips.js` is the only place a track becomes `kind: "audio"`, and nothing in the web code plays a console song as one mixed buffer (`chip.pcm` is per voice). The player edition has no door to such a song, so the vm scratch song is the only proof available here, as the plan says.

### Not raised

- Tap after the mute gain (a muted voice is flat): no node exists before `trackGain(ti)` to tap, and Q2 already carries the default.
- Taps attach up to 250 ms after a restart, so the first quarter second of a play can be missing from the picture.
- The roll keeps drawing under the scopes (Q5): cost only, and the frame-time run measures it.
- A wave below about 45 Hz does not trigger (its period is longer than the search range) and scrolls.
- A stereo voice is summed to mono by the analyser; opposite-phase content would cancel.
- A solo-silenced cell is dimmed without a word; the Tracks tab says no more.
- `canvas#roll` stays focusable under the scopes; for the UI review.
- `#playerscopes` needs `[hidden] { display: none }` if its rule sets `display`; the screenshot step shows it.
- The commit message must carry "Ask: not applicable: ..." (shipping rule 5); the plan has the reason.

## Measured (2026-12-21, headless Chromium 1247, audio output disabled and muted, Lantern Keep "Ambush")

Browser proof script: a scratch Playwright script (player edition by routing `src/edition.js`, real AudioContext).
Screenshots: `docs/plans/2026-12-21-retro-scope/{ipad,phone}-{roll,scopes,muted,reloaded}.png`.

| What | iPad 1024×768 | phone 390×844 |
|---|---|---|
| AC1 wave height as a share of each cell's wave area (pulse1, pulse2, triangle, drums) | 0.77, 0.57, 0.49, 0.16 | 0.79, 0.56, 0.54, 0.19 |
| AC2 every tap's delay = `outputLatencySec()` | 0.016 s (4 of 4) | 0.016 s |
| AC2 after a 0.25 s route (`S.outLatencyNative`) | 0.25 s on all 4 taps | 0.25 s |
| AC3 real tap on pulse2 | muted, "pulse2 · muted", aria-pressed true, wave flat | same (touch tap) |
| AC5 hidden (visibilitychange) for 1 s | 0 frames, not running, 0 taps | same |
| AC5 shown again for 1 s | 30 frames, 4 taps | same |
| AC6 reload | still Scopes | still Scopes |

The drums (noise) have no steady edge, so their span is the noise's own height.

Frame cost, 60 s each at 390×844, song looping (`S.scope.cost`, ms per scopes frame; page frame interval from a rAF sampler):

| Run | scope frames | cost median | cost p95 | cost max | frame interval median / p95 | long tasks |
|---|---|---|---|---|---|---|
| roll, CPU ×1 | — | — | — | — | 16.7 / 16.7 ms | 0 |
| Scopes, CPU ×1 | 1793 | 0 | 0.1 | 0.2 | 16.7 / 16.7 ms | 0 |
| roll, CPU ×4 | — | — | — | — | 16.7 / 16.7 ms | 0 |
| Scopes, CPU ×4 | 1793 | 0 | 0.7 | 1.5 | 16.7 / 16.7 ms | 0 |

Not proved here: underruns on the oldest supported iPhone over 3 minutes (AC5's device run); WebKit's DelayNode on a real device; AC4 on a real one-file song (none exists on the web; vm test only).
