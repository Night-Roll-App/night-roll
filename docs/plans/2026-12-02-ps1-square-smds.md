# PS1: Square's "smds" sequence engine (Final Fantasy Tactics, Xenogears) (Josh #1513, #1526)

Status: plan only. Nothing built. Every "checked" below was run on 2026-12-02 against the
album agent's rips in the session scratchpad (`newrips/ps1/<game>/x`), with throw-away probe
scripts that are not in the repo. Everything not marked checked is from the public
documentation in §9 and is the builder's to confirm.

## 1. Why Final Fantasy Tactics fails today

`tools/psx/capture.mjs` `psfSong` knows two drivers: Sony's SEQ/VAB (`pQES`/`pBAV` magics)
and Square's AKAO. FFT carries neither. All 99 songs stop at the same line:

> no SEQ or AKAO music data in this file — a driver Night Roll cannot read yet

Checked on every one of the 99 files: `scanAKAO` finds 0 blocks, `scanMagic` finds no `pQES`,
and the image holds one `smds` block at 0x80100000 (the song's own file) and one `dwds` block
at 0x80067000 (the shared library). `tests/psx-real.test.mjs` already pins this refusal
("real sets: the drivers Night Roll does not read say so (FFT smds, …)"), and open-items lists
FFT under NOT SUPPORTED since 2026-09-28. So nothing is broken: the engine was never taught.

## 2. Which engine

Square's second PS1 sound driver, the one VGMTrans calls the "FFT" format: sequences with the
magic `smds`, sample banks with the magic `dwds` (FFT) or `wds ` (later games). It is not
AKAO. Vagrant Story and SaGa Frontier 2, which the task guessed might share it, are AKAO and
already import (116 and 79 songs, 0 bad).

Of the 33 dropped PS1 albums, exactly one other uses it (checked by scanning two songs of each
album for magics, then all songs of the two hits):

| Album | Songs | Sequence | Bank |
|---|---|---|---|
| Final Fantasy Tactics | 99 | `smds`, in the song's own file | one `dwds`, 176 instrument records, in the library |
| Xenogears | 56 | `smds`, one per single-file PSF | two or three `wds ` blocks per image |

Legend of Dragoon, Wild Arms 1 and 2, and Crash 2 and 3 do not use this engine. What they do
use is in §8.

A scratch decoder written from the documented layout walked every track of all 155 songs to
its end-of-track op with no run-off. Ops it met that the documentation does not list: 0xDA
(6 times) and 0xE6 (2 times) in FFT, 0xB3 (4 times) in Xenogears. That is the evidence the
layout below is right and the effort estimate in §7 is not a guess.

## 3. Detection (no per-game tables)

`psfSong` gains a third branch, tried after SEQ and AKAO have found nothing, so no existing
album can change route.

- **Sequence.** Scan the image for `smds`. Accept a hit only by shape: track count (u8 at
  0x14) of 1 through 48; block size (u16 at 0x08) inside the image; every one of the track
  offsets (u16 each, from 0x22) inside the block and ascending; the title offset (0x1E) and
  the drum-table offset (0x20) inside the block and below the first track.
- **Which song** (same rule as `pickAKAO`, no game names): the block that sits inside the
  song's own file range; else the only block in the image; else the first, with a warning
  that says so. Checked: every FFT and Xenogears file holds exactly one.
- **Bank.** Scan for `dwds` and `wds `. Accept by shape: header size (u32 at 0x10) equal to
  0x30 + 16 × (count + 1) (exact on all four blocks read), sample section size (0x14) at most
  1 MiB and inside the image, and 16 zero bytes where the sample section starts (the lead-in
  every SPU sample has; checked on FFT at 0x80067B30). The song names its bank: u16 at 0x16
  of the `smds` header equals the bank number at 0x20 of the `wds` header (checked on the
  Xenogears songs sampled: 50, 33, 35, 41, 38, 34, 45 each match a block; FFT is 0 and 0).
  Op 0xFE switches bank inside a track (294 uses in Xenogears), so every accepted bank in
  the image is kept, keyed by its number.
- **Dialect** (`dwds` or `wds `) comes from the bank's own magic. It only changes how a
  record's sample offset and envelope are read (§5).
- A block that passes the magic but not the shape is skipped and named in the warnings, as
  `firstSEQ` does for Wild Arms.

## 4. Decode

New module `tools/psx/smds.mjs`: `scanSMDS`, `parseSMDS`, `pickSMDS`, `smdsNotes`. It returns
the shape `akaoNotes` returns (`{notes, channels, programs, bends, seq, source}`), so
`makeMidi`, `toNotesTxt`, `trimSeconds`, `channelGroups`, `kitify` and the sounding-offset
pass run unchanged. One track becomes one channel group.

Header (checked on both games): magic 0x00; block size u16 0x08; track count u8 0x14; drum
entry count u8 0x15; bank number u16 0x16; title offset u16 0x1E; drum-table offset u16
0x20; track offsets u16 × count from 0x22; then the title text. Bytes 0x18 through 0x1B vary
per song (0x18 reads 56 through 127, 0x1B reads 40 through 100) and look like a master
volume and a reverb depth. They are unconfirmed: step 5 measures them against the rip or
they stay unread with a warning.

Clock: 48 ticks per quarter note.

| Op | Bytes after | Meaning | Night Roll |
|---|---|---|---|
| below 0x80 | 1 or 2 | note. The op byte is the velocity. Next byte `d`: pitch class `d / 19` (whole), length `[0,192,144,96,72,64,48,36,32,24,18,16,12,9,8,6,4,3,2][d % 19]`; a 0 means one more byte holds the length. Key = octave × 12 + pitch class | note; the previous note on the track ends here |
| 0x80 | 1 | rest of that many ticks, ends the sounding note | |
| 0x81 | 1 | tie: the sounding note holds that many ticks more | lengthen, no new attack |
| 0x90 | 0 | end of track, or jump to the track's loop point | loop |
| 0x91 | 0 | loop point (the octave is saved with it) | loop |
| 0x94 / 0x95 / 0x96 | 1 / 0 / 0 | set octave, up one, down one | key |
| 0x97 | 2 | time signature, numerator and denominator | meter map |
| 0x98 / 0x99 | 1 / 0 | repeat begin (count), repeat end. Nest to 5 deep; the octave is restored at each pass | unrolled |
| 0x9A | 0 | on the last pass, jump to the repeat's end | first and second endings |
| 0xA0 | 1 | tempo. BPM = value × 256 / 218 | tempo map |
| 0xA2 | 2 | tempo slide: length, target | tempo map points along the ramp |
| 0xAC | 1 | program: the record index in the current bank | program |
| 0xFE | 1 | bank select | program's bank |
| 0xAE / 0xAF | 0 | drum mode on, off | notes read through the drum table |
| 0xB0 / 0xB1 | 0 | slur on, off | no re-attack between slurred notes |
| 0xBA / 0xBB | 0 | reverb on, off | per-note reverb send, as AKAO's `rev` |
| 0xE0 / 0xE2 | 1 / 2 | volume; volume slide (length, target) | CC7 and its ramp |
| 0xE8 / 0xEA | 1 / 2 | pan; pan slide (length, target) | CC10 and its ramp |
| 0xC0, 0xC2, 0xC4, 0xC5, 0xC9, 0xCA | 0 or 1 | envelope reset; attack, sustain rate, release, decay, sustain level for the track | per-note envelope override (§5) |
| 0xD4 | 2 | glide: length, depth | `slide` on the note, as AKAO's 0xA4 |
| 0xD2, 0xD6 | 1 | pitch bend, detune (documented with a question mark) | bend, after step 5 confirms |
| 0xD7 / 0xD8 / 0xD9 | 1 / 3 / 3 | pitch vibrato depth, shape, and one unknown | step 5 |
| 0xE3 through 0xE5, 0xEB through 0xED | 1 / 3 / 3 | volume and pan wobble | step 5 |
| 0x9C, 0xA9, 0xAD, 0xB2, 0xB8, 0xC3, 0xC6, 0xC7, 0xC8, 0xD0, 0xD1, 0xDB, 0xE1, 0xE7, 0xE9, 0xEF, 0xF8, 0xF9, 0xFB, 0xFC, 0xFD | 3,1,1,0,3,1,1,2,1,1,1,0,1,0,1,0,3,2,1,2,1 | length known, meaning not | skipped, counted in a capture warning |
| 0xB3, 0xDA, 0xE6 | unknown | seen 12 times in 155 songs | step 2 finds the length; until then the track stops there with a warning |

Rules for the builder:

- An op outside the table ends that track and writes a warning naming the op and the offset.
  It never guesses a length.
- How often each op occurs tells where the work is. FFT leans on the envelope ops (0xC2
  7,038 times, 0xC5 5,620) and has no slides. Xenogears leans on volume slides (0xE2 1,260),
  glides (0xD4 475), bank switches and drum mode (0xAE 177).
- Drum table: `count` entries of 5 bytes at the drum-table offset. On the one Xenogears song
  read (3 entries: `32 07 3C 78 50`, `34 06 3C 78 2D`, …) they look like trigger key,
  program, played key, volume, pan. VGMTrans leaves this table unread, so this is the one
  layout the builder must work out from the data and confirm by ear-level measurement (§6).
  FFT has no drum entries.
- Loops: every track loops on its own, and the periods differ (checked: 34 of 99 FFT songs
  have tracks of different lengths). Use the rule `akaoNotes` already has: the song loop
  starts at the latest track loop start and is one longest period long; shorter periods are
  unrolled to that end. Move that code out of `akaoNotes` into one shared function both
  drivers call. The AKAO goldens must not change by a byte.
- Tempo and meter stated after an opening rest belong to tick 0 (same rule as AKAO).
- The tempo constant 218 is from VGMTrans. Confirm it from the files: two passes of the loop
  must match each song's `length` tag within 3%, the bar AKAO is held to.

## 5. Instruments

New module `tools/psx/wds.mjs`: `scanWDS`, `parseWDS`, `toBank`. `toBank` returns the
VAB-shaped object the SEQ path renders and that `tools/ps2/wd.mjs` and `tools/ps2/hd.mjs`
already produce for PS2: `programs[].tones[]` with `{min, max, vag, center, shift, adsr1,
adsr2, vol, pan}`, a 1-based `vags[]`, `.body`, `._pcm`. `smdsNotes` puts it on
`result.vab`, so `renderSpu`, `createSpuStream`, the note preview, the instrument library
(`tools/instruments/psx.mjs` `vabSong`) and the worker need no new render code.

Bank layout (checked against FFT and Xenogears bytes):

- Header, 0x30 bytes: magic; whole size u32 0x08 (FFT only); header size u32 0x10; sample
  section size u32 0x14; record count u32 0x1C (the table holds count + 1 records); bank
  number u32 0x20. The sample section starts at bank start + header size.
- Record, 16 bytes: sample offset u32 (bytes in `dwds`; × 8 in `wds `), loop offset u16 in
  the same unit, fine tune u8 (256 steps to a semitone), semitone tune s8 (unity key = 60 −
  this), then the envelope.
- Envelope in `dwds`: one byte each for attack, decay, sustain rate, release, sustain level,
  attack mode. In `wds `: the two SPU envelope words packed (attack 7 bits, decay 4, sustain
  level 4, sustain rate 7, release 5; then three mode fields).
- One record becomes one program with one tone across all keys: `center` = unity key,
  `shift` = fine tune × 128 / 256, `vol` 127, `pan` 64. `adsr1`/`adsr2` are packed so
  `adsrRecord` unpacks them to the record's values.
- Loop points come from the SPU block flags, as every other bank here (`decodeAdpcm`).

Three things the bank cannot say alone, each read from the file, never from a table:

1. **`dwds` sustain and release modes.** The record has no field for them; VGMTrans assumes
   fixed ones and marks the attack mode "unsure". Read the mode bits from the key-on routine
   in the library's own code (the constants it writes to the SPU envelope registers), the
   way `detectTimerDiv` reads the AKAO clock. If they cannot be found, write the fixed ones
   with a capture warning and an open-items line.
2. **Track envelope ops** (0xC2 and friends) replace one field of the record for the notes
   that follow. `smdsNotes` puts the resulting envelope on the note (`n.env`), and
   `vabVoices` uses a note's `env` when it has one. This is the only render change, one
   line, shared with SEQ and PS2. Their goldens must stay identical.
3. **Reverb.** On/off per track is in the score. Depth is probably header byte 0x1B. The PS1
   renderer here is dry today, so this only writes the send, like AKAO.

Drum-mode notes become kit tracks the way AKAO's drum table does (`addKit`'s per-slot shape):
each entry plays its own program at its own key, volume and pan.

## 6. Verification against the rip audio

A reference recording per test song is needed. No PSF player is installed on this Mac
(checked: no vgmstream-cli, sexypsf, zxtune123, mednafen), and the repo has no PS1 CPU
emulator by design. Picked: install one command-line PSF player as a black-box tool
(zxtune123 or any build of Highly Experimental), render each test song once to a WAV in the
scratchpad at background priority, writing to a file only, never to the speakers. No
reference audio and no rip bytes go in the repo; tests keep text facts only. Say if another
player is preferred.

New tool `tools/psx/verify-rip.mjs <song> <reference.wav>`, facts only, modelled on
`tools/n64`'s and `tools/instruments/verify.mjs`:

- **Length.** Two passes of the capture against the `length` tag: within 3%.
- **Tempo.** Beat grid of the capture against onset peaks of the reference over the whole
  first pass: drift under 0.5%.
- **Onsets, per channel.** For each track, each note start is looked up in the reference's
  spectrogram: energy must rise at the note's own pitch (or its octave, for the sounding
  offset) within 30 ms. Pass: 95% of a track's notes found. Notes of a track that fails are
  listed by tick.
- **Pitch, per channel.** Over each note longer than 150 ms the strongest pitch near the
  written one must be within 30 cents, after the track's measured octave offset. Pass: 95%.
- **Levels and space.** Each track rendered alone through `renderSpu`, then the mix against
  the reference: per-band loudness within 3 dB over the song; left/right balance per track
  within 10%. This is where header bytes 0x18 and 0x1B, the envelope modes and the drum
  table's volume and pan are confirmed or refused.
- **By feature** (the 2026-10-07 audit rule: compare what is heard, per thing the driver can
  do): glide, vibrato, volume slide, slur, tie, drum mode, bank switch, tempo slide. Each
  gets one song that uses it and one line in the report: heard in the reference, present in
  the capture, or missing.

Songs (chosen by what their bytes use, so every op family is covered):

- FFT: "107 Pray" (15 tempo changes, one loop length), "108 Enemy Attack" (steady tempo),
  "111 Attack Team" (24 tracks, three different loop starts), "113 Mission Complete" (short,
  an intro before the loop), "105 Character Making" (tracks of five different lengths).
- Xenogears: "107 Steel Giant" (3 drum entries, one instrument bank), "104 My Village is Number One"
  (late loop start, two banks), "108a Forest of the Black Moon" (25 tracks, staggered loops).

Learning mode holds for every report: the tool prints ticks, cents, percentages and track
numbers. It never prints a key, a chord name or a meter reading for Josh.

## 7. Builder-sized steps

Estimated effort: three builder sessions for FFT and Xenogears to import and play with
their own samples, plus one for the expression ops and the audit. Notes-only import of both
albums lands at the end of the first session.

| # | Step | Done when |
|---|---|---|
| 0 | Baseline before any edit: run the album agent's `nrtools/verify.mjs` over the 20 PS1 zips that pass today and keep the JSON; run `node tools/run-tests.mjs psx psx-real psx-render psx-stream psx-capture-v2 capture-golden` | 20 result files saved; tests green (check the "pass N" line) |
| 1 | `tools/psx/smds.mjs`: scan, shape checks, header, track walker with repeats and loops, notes, ties, rests, octave, tempo, meter, program, volume, pan. `make-test-seq.mjs` gains `makeTestSMDS` (our own bytes). vm tests on the synthetic block: every op in the first eleven rows of §4, nested repeats with a last-pass break, staggered loops | All 155 real songs parse with every track reaching its end op; unknown-op warnings only for the three unlisted ops; two passes match the tag within 3% on the eight §6 songs |
| 2 | The three unlisted ops and any op whose skipped bytes look wrong: find lengths from the data (a wrong length desynchronises the track, which the step 1 walker detects) | 0 tracks stopped early across 155 songs, or each remaining stop is a warning plus an open-items line |
| 3 | `psfSong` third branch plus `pickSMDS`; add `psx/smds` (and in step 4 `psx/wds`) to `CHIPS.psf.files`, `tools/package.mjs`, the worker, and the module lists the tests enforce; replace the refusal assertion in `psx-real.test.mjs` with a real-set test (layout, note count, tag ratio) | `nrtools/verify.mjs` on both zips: 99 of 99 and 56 of 56 done with notes; the step 0 albums byte-identical (§7.1) |
| 4 | `tools/psx/wds.mjs` and `toBank`; `n.env` in `vabVoices`; drum table to kit tracks; the `dwds` mode bits from the driver code | Every note of the eight songs resolves to a record with a decodable sample; `verify-rip` pitch and onset checks pass at 95% per track; sounding offsets measured; SEQ and PS2 goldens identical |
| 5 | Slides, glide, vibrato, slur, reverb send, tempo slide; header bytes 0x18 and 0x1B | The by-feature report has no "missing" line, or each missing one is a capture warning plus an open-items line; level check within 3 dB |
| 6 | Shipping checklist: CHANGELOG line, NIGHT-ROLL.md PlayStation section (a third driver), `tools/psx/INTEGRATION.md` per-game table, open-items (move FFT out of NOT SUPPORTED), help text if the unsupported-driver wording is quoted there, instrument library extraction for both games, web and native bundles | `npm test` green; push; CI green; both albums import on the iPad build |

One thing to check in step 3 and not assume: whether the native app carries its own port of
the PS1 capture or bundles `tools/psx/` through `tools/package.mjs`. The rule is both
versions ship; if it is a port, step 6 grows by that port.

### 7.1 Regression tests for the PS1 albums that already work

The new branch only runs after SEQ and AKAO have both found nothing, and the shared-code
moves (loop unroll, `n.env`) are the two places a working album could change. Three gates:

1. `tests/capture-golden.test.mjs` stays byte-identical with no fixture re-record.
2. The six published albums (FF7, FF8, FF9, Chrono Cross, Parasite Eve, SaGa Frontier):
   `tools/recapture.mjs` dry run, then `tools/capture-diff.mjs` on every song. Required
   verdict: SAME.
3. The 20 albums the album agent imported on 2026-12-02 (alundra, castlevania-chronicles,
   chocobo-racing, crash-bandicoot, einhander, final-fantasy-origins, front-mission-3,
   hot-shots-golf, klonoa, legend-of-legaia, legend-of-mana, mega-man-8, mega-man-legends,
   resident-evil-2, saga-frontier-2, suikoden, tomba, tomba-2, vagrant-story,
   vandal-hearts): rerun `nrtools/verify.mjs`; every song's status, note count and seconds
   equal the step 0 baseline.

Add to `psx-real.test.mjs` (skipped without `PSX_PSF_DIR`, like the AKAO rows): FFT and
Xenogears rows with layout, note count, bank number and tag ratio; and a row asserting an
AKAO set and a SEQ set still take their own branch when an image also happens to contain the
bytes `smds`.

## 8. The next PS1 engines, ranked

33 PS1 albums were dropped. 11 are recordings (XA streams), not sequences: Bushido Blade 1
and 2, Tobal 2, Spyro 1 and 3, Tekken 3, Mega Man X4, Grandia, PaRappa, Um Jammer Lammy,
Intelligent Qube. No sequence engine unlocks those. The other 22, by what their images hold
(checked on two songs per album unless noted):

| Rank | Engine | Albums it unlocks | Size of the job |
|---|---|---|---|
| 1 | Sony SEP read from RAM (the engine already here) | 5: Crash 2, Crash 3, Resident Evil, Breath of Fire III, Breath of Fire IV (249 songs) | Small. `parseSEQ` reads a SEP to the end of the buffer; in a RAM image the buffer never ends, so it runs past the last block into padding and throws. Checked: each of these is a well-formed SEP of 1 to 6 blocks next to a VAB. Needs: stop at the last plausible block, and a rule for which blocks are the song (most extra blocks are 14-byte stubs; BoF IV has three real ones) |
| 2 | "smds" (this plan) | 2: FFT, Xenogears (155 songs) | §7. First because Josh asked for FFT |
| 3 | Sony's later first-party format, `SShd` bank + `SSsq` sequence | 3: Legend of Dragoon, Ape Escape, Wild Arms 2 (243 songs) | Medium. New sequence and bank reader. Not in VGMTrans; the Legend of Dragoon reverse-engineering project documents it. Documentation to confirm before planning |
| 4 | Standard MIDI file in the image (`MThd`) with a VAB | 1 or 2: Brave Fencer Musashi (136 songs; a format-0 MIDI and a `pBAV` in every image, checked). Parasite Eve II (68) has the MIDI but its bank format is not identified | Small for Musashi: the app already reads MIDI and VAB |
| 5 | Konami `KDT1` sequence with a VAB | 2: Suikoden II, Silent Hill (255 songs) | Medium. Sequence reader only; the VAB side exists. VGMTrans documents KDT1 |
| 6 | tri-Ace | 2: Star Ocean 2, Valkyrie Profile (170 songs) | Medium to large: compressed blocks, own bank. VGMTrans documents it |
| 7 | One album each | Wild Arms 1 (a `pQES` with version `ebf00101`, MIDI-like events, with a VAB); Dragon Warrior VII (Heartbeat; VGMTrans has a reader); Chrono Trigger PS1, Threads of Fate, Mega Man Legends 2, Gran Turismo (no known magic found) | Each its own job; the last four need identification first |

Rank 1 is cheaper than this plan and unlocks more than twice the albums. It can run before
or beside the smds work: it touches `seq.mjs` and `psfSong`'s SEQ branch only.

## 9. Sources and licences

- VGMTrans, `src/main/formats/FFT/` (`FFTSeq.cpp`, `FFTSeq.h`, `FFTInstr.cpp`, `FFTInstr.h`,
  `FFTScanner.cpp`): header fields, the op table, the note-length table, the tempo formula,
  the WDS header and record. zlib licence. Used as documentation of the format; the reader
  is written fresh from the layout, no code copied, and the module header credits it the way
  `tools/ps2/wd.mjs` does. The only literal carried over is the 19-entry length table, which
  is data of the format.
- psx-spx (SPU envelope and ADPCM): already the basis of `instr.mjs` and `vab.mjs`.
- vgmstream: no help here; it plays streams, not sequences. Relevant only to the 11 XA
  albums.
- Corlett's PSF specification: container, already implemented in `psf.mjs`.
- Not yet read, to check in step 1: the FFHacktics community notes on FFT's music files,
  and the Xenogears data-format notes; and for §8 rank 3 the Legend of Dragoon project's
  sound documentation.
- The PSF player in §6 is run as a tool. None of its code enters the repo.

## QUESTIONS (each has the default the builder uses)

1. Reference player for §6. Default: zxtune123, installed locally, output to files only.
2. Order against §8 rank 1. Default: this plan first (Josh named FFT), then the SEP fix.
3. Ops whose meaning stays unknown after step 5. Default: skipped with a capture warning and
   an open-items line, and the album ships.
