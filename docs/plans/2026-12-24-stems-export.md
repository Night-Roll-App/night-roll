# Export stems (story #60)

**Summary**
- File → Download audio opens a small sheet: **Full mix** (as today, one WAV) or **Stems** (one WAV per track, one zip).
- Stems are the tracks you hear. Muted and hidden tracks are left out unless **All tracks** is ticked.
- A console recording gives one WAV per chip voice, including the NES sample channel when it has no track of its own.
- Every stem has the mix's length and start, and is named `03 bass.wav`.
- Added up, the stems give the full mix file, sample for sample within 16-bit rounding, also when the limiter works.
- A progress bar and Cancel sit in the sheet. The song is only read, never changed.
- Stems go into the zip one at a time, so memory does not grow with the number of tracks.
- Ask: `export_stems {all?}`.

## How the stems add up to the mix

Per track, all of these are linear and already per track: fader, pan, EQ, level, the reverb send (one shared
convolver, but a stem renders only its own send, and convolution adds). Two things are not linear and act on the sum:
the always-on safety compressor (`masterChain`) and the Mixer's limiter stage (`fxMasterWire`). Rendering each stem
through them (what `renderSongOffline({only})` does since #62) gives stems that do not add up on a loud song.

So the master is applied the way a console prints stems: with the MIX's gain, not the stem's own.
1. One render of the audible mix into a 4-channel offline context: channels 0-1 the export (after the master stages),
   channels 2-3 the master's output before them.
2. The stages delay the sound (a compressor looks ahead, 6 ms each). The delay `d` is measured, not assumed: an
   impulse through the same chain in a tiny offline context.
3. The gain curve is `g[n] = clamp(post[n]) / pre[n - d]`. Where a channel's `pre` is under -80 dBFS the louder
   channel's gain is used, and where both are, the last gain is held. One Float32 curve; a second one (right channel)
   only when the channels differ (the ceiling or the file's full scale clips one side).
4. Each stem is rendered dry of the master stages (master → destination) and written as `stem[n - d] * g[n]`.
Sum of stems = `g[n] * Σ stem[n - d]` = `g[n] * pre[n - d]` = the mix file. Each file rounds to 16 bits, so N stems are
within N + 1 steps of 1/32768.

- **EQ and reverb sends**: in each stem, as in the mix (its own tail in its own stem).
- **Limiter on or off, or a mix that clips**: the sum is still the mix file; `g` holds whatever the master did.
- **All tracks**: the extra stems get the same `g`; the audible ones still sum to the mix, all of them do not.
- **Hidden but audible**: in the mix, left out of the stems by AC2; the sheet lists it as left out and says so.
- **Solo**: the mix is the soloed tracks, so are the stems.
- **A stem over full scale** (possible when two tracks cancel each other, or a muted loud one): written as 32-bit float
  WAV, not clipped, so the sum holds. Every other stem is 16-bit like the mix.
- **Random sounds**: drum noise is cached per length (same buffer in every pass). Plucked strings are cached per pitch
  but the cache empties past 40 pitches, so the pluck noise gets a fixed seed per pitch.

`renderSongOffline({only})` with no other option keeps its #62 behaviour (tests T13).

## Chip parts without a track

`CHIP_PART_HOST`: in older NES captures `dpcm` plays through the `noise` (or `triangle`) track. AC1 says one file per
chip voice, so such a part gets its own stem (`04 dpcm.wav` beside `04 noise.wav`) through its host's fader, pan and
mute. `chip.stem` = `{only: "dpcm"}` or `{skip: ["dpcm"]}` during the synchronous scheduling pass, read in
`chipPartSrc`, the one place every chip source is made. The part's stem schedules no notes.

A track with nothing in it (no notes, clips or chip sound) gets no file, also under All tracks.

## Memory (a long song on an iPad)

At 48 kHz one Float32 channel is 11.5 MB a minute. The mix pass holds 4 channels plus the curve while `g` is computed
(58 MB a minute), then only the curve stays (11.5, rarely 23). A stem holds 2 channels (23) and its WAV (11.5), then its
deflated bytes. 5 minutes, 10 tracks: about 290 MB at the peak, not 10 times a stem.
- Finished stems leave the page's heap: in the iPad app each is appended to the zip in Caches in 1 MB pieces (`writeFile`
  then `appendFile`, as cloud.js does); in a browser each becomes a Blob.
- Over 1 GB at the peak (about 17 minutes) the sheet refuses in plain words and offers the full mix.
- The zip writer already refuses past 4 GB.

## Progress and cancel

`OfflineAudioContext.suspend(t)` at about 20 points of each render: the bar moves there, and Cancel is read there.
Cancelled: the master is disconnected and the render resumed so the context ends instead of leaking, its result is
dropped, a half-written zip in Caches is deleted. Where `suspend` is missing the bar moves per track.
Closing the sheet does not cancel: it goes on, the status line shows it, and Download audio opens the sheet on it.
`S.exporting` stops a second export; ▶ is refused with a line saying why, since each pass starts from a clean stop.
Between passes a fingerprint of the song (tracks, notes, mixer, speed, Hear the MIDI, keep pitch, drum-piece solo) and of
what is loaded (console parts, instruments, clips) is compared: a change ends the run, never a mixed zip.

## State between passes (from the plan review)

- `chip.srcs` is the pass's own list and is put back, so nothing live can stop an offline source.
- Every pass gets the mix pass's rate, frame count and levels object (`like`).
- Speed off 100% with pitch kept: the stretched chunks (up to 160 MB) are made once and kept for the run;
  `chipKpScheduleAll` now lists its sources in `chip.srcs`, so the synth cannot double the console.
- `gameNoteCache` is keyed by sample rate, not by context: an entry held the whole offline render in memory.
- Found on the way: the bounce's length divided by the speed twice (75%: silence at the end; 125%: cut short). Fixed.

## Files

| File | Change | Step |
|---|---|---|
| src/audio/bounce.js | `renderSongOffline` options: `part`, `tap: "pre" / "both"`, `like`, `onTick`; `wavEncodeFloat`; `exportFileSink` | judgment |
| src/audio/stems.js (new) | `stemList`, `stemGainCurve`, `stemApply`, `masterDelay`, `stemsExportRun` | judgment |
| src/audio/chip.js, chip-pitch.js, engine.js | `chip.stem` in `chipPartSrc`; pluck seed | judgment |
| src/platform/zip-write.js | `take()`: hand over the bytes so far | mechanical |
| src/session/export-audio.js (new) | the sheet, the mix download (moved from chrome.js), the stems run | judgment |
| index.html, css, sw.js, devtools.js, main.js, controls.js | sheet markup, module lists, wiring | mechanical |
| src/ask/actions.js | `export_stems {all?}` | mechanical |
| help/help.html, docs/HELP.md, docs/ai-parity.md, NIGHT-ROLL.md, open-items.md, changelog.d/stems-export.md, FEATURES | docs | mechanical |

## Done-test

- **AC1**: e2e: the zip from the real button: names, equal frame counts, equal start; a chip capture gives one per voice.
  vm: `stemList` on NES with a host `dpcm`.
- **AC2**: vm + e2e: muted and hidden left out, in with All tracks; one zip; native path writes, appends, shares once.
- **AC3**: e2e `tests/e2e/stems.spec.mjs` in Chromium: the downloaded stems summed against the downloaded mix file, max
  difference at most N + 1 steps: a MIDI song with EQ, sends, pan, drums and plucks, limiter off, on, and a mix that clips;
  and one chip capture (albums-demo/lantern-keep.nsf, our own music).
- **AC4**: vm: cancel mid-run leaves no file and shares nothing; an edit mid-run ends it; the song's data is byte-identical
  before and after. e2e: the bar and Cancel on the real screen.
- **AC5**: Help, FEATURES, `export_stems` through `askAct`.
- UI review at iPad and wide sizes.

## Sweep

Web only here. The native iPad editor (night-roll-ipad) has its own export and is not in this story: noted in open-items.
The Retro Player edition has no File menu.

## Questions (defaults used)

- 16 or 24 bit? 16, the same as the mix file.
- Download audio now takes two taps (sheet, then Download). Default: yes, Full mix is preselected.
- Remember the last choice? No: it opens on Full mix.

## Not proved here

- The share sheet on a real iPad with a big zip (installs are the coordinator's); Safari's own compressor numbers (the
  delay is measured at run time, so no Chromium number is built in).
