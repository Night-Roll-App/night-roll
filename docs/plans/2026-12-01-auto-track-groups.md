# Automatic track groups for captured game songs — plan (2026-12-01)

Josh's idea: captured songs (albums/ — NES, Game Boy, SNES, PS1, PS2, N64)
should open already grouped in a sensible way, without recapturing if
possible. Today one automatic group exists: **Drums** (2+ drum tracks,
`songGroups()` in src/ui/groups.js, derived on every call, written nowhere;
NIGHT-ROLL.md "Track groups"). This plan adds more automatic groups, measured
against every .mid in albums/ first.

Two rules from Josh (relayed 2026-12-01, after the pulse1 / pulse1.1 tracks in
his screenshot turned out to be from his own song "Blades Under a Red Moon"):

1. **Captures only.** Automatic groups apply only to captured game songs, never
   to his compositions (albums/compositions/ or any song he wrote or edited).
2. **A name is never evidence.** Track names alone never count as proof that
   two tracks share a source channel or an instrument. Only capture metadata the
   pipeline wrote in its own field counts (program-change bytes, Text metas,
   album.json). Where that metadata is missing, this plan says so and prices
   writing it at recapture.

## How the app tells a capture from a composition

`src/model/provenance.js`:
- `isCaptureKey(key)` is true when the song's folder has an album.json with an
  `nsf` block (every console uses it: `chip` is nsf / gbs / spc / psf / psf2 /
  usf, plus a per-song `cap: {v, code}` stamp). It is also true for a device's
  capture draft (`d.capture`) and, as written today, for anything under
  `albums/imports/`.
- `originOf(key)` returns `"capture"` for those keys. Compositions, copies
  (Save As / Move), imports and starters each get their own origin.

The gate for automatic groups is **`originOf(S.songKey) === "capture"` and the
song's album.json carries `nsf.chip` (or the draft's capture stamp), and the key
is not under `albums/imports/`**. Imports are other people's MIDI files, whose
program changes are General MIDI programs, not the game's own instruments. A
Save As copy of a capture is a copy, so it gets no automatic groups (Q3).

## Census (read-only, 2026-12-01)

Script: one `nice -n 15` node process over every albums/**/*.mid (3403 files),
parsing track names, Text metas, MIDI channels, program changes and note
onsets. Nothing was written to albums/. Captured songs: 3374. Compositions: 25
(96 tracks). Starters: 4.

| chip | songs | tracks | songs with 6+ tracks | track count spread |
|---|---|---|---|---|
| nsf (NES) | 521 | 1762 | 0 | 4–5 (381 have ≤4) |
| gbs (Game Boy) | 347 | 1147 | 0 | always 4 |
| spc (SNES) | 923 | 6660 | 757 | mostly 5–8 |
| psf (PS1) | 475 | 7379 | 446 | 333 have 13+ |
| psf2 (PS2) | 151 | 1370 | 106 | 38 have 13+ |
| usf (N64) | 957 | 8130 | 618 | 251 have 13+ |

There are no Genesis / VGM captures in albums/ today, so they get no row.

Grouping pays off where songs are big: PS1 and N64 (13–24 tracks), then SNES (8
voices plus kit tracks). NES and Game Boy songs have 4–5 tracks and need
nothing beyond today's Drums group.

### What the capture writes per track

- **NES / GB:** one track per chip channel (`pulse1`, `pulse2`, `triangle` or
  `wave`, `noise`, `dpcm`). A capture never splits a channel. The name
  `pulse1.1` appears only in compositions (4 tracks across the 25 compositions,
  none in any capture). NES `noise` and `dpcm` both sit on MIDI channel 10 and
  already form the automatic Drums group (146 songs).
- **SNES:** one track per DSP voice (`voiceN`). When a voice plays both pitched
  notes and drum hits, the hits go to a second track, `voiceN kit`, on MIDI
  channel 10, with `kit` / `kitmap:` Text metas. The **program-change byte is
  the sample number (SRCN)** (tools/nsf/midi-write.mjs, the "SNES capture v2"
  line). That makes it a pipeline fact, not a name.
- **PS1:** one track per sequence channel, `ch N prog P`, split into a pitched
  track and a `… kit` track when a channel plays both. There are two kinds of
  engine:
  - SEQ/VAB games (FF7, Parasite Eve, SaGa Frontier): the program-change byte is
    the VAB program, usually one per track.
  - AKAO games (Chrono Cross, FF8, FF9): the name's `prog 128+` is a key-split
    program, and the program-change bytes are the per-key-region instruments,
    several per track (tools/psx/akao.mjs `0x80 + …`). For these, the
    instrument id exists only in the name.
- **PS2:** `ch N prog P`, and **no program-change bytes** on 1074 of 1358
  pitched tracks (all of FF X). The program lives only in the name.
- **N64:** `ch N inst I` (or `ch N drums`, `ch N inst I kit`). The
  program-change byte is the bank instrument and matches the name. Kit tracks
  move to MIDI channel 10, and source ch 9 is moved to MIDI channel 1 (index 0).

The app already keeps every program change: `parseMidi` (src/midi/parse.js)
stores them on `tr.ctl` as `{c: "pg", v}`. Phase 1 needs no parser change.

### Signal 1 — same source channel

The MIDI channel byte is **not** the source channel: kit tracks are moved to
channel 10, and N64 source ch 9 is moved to MIDI 0. The only source-channel
splits in captures are the pitched + kit pairs, always two tracks:

| chip | songs | pairs | shape |
|---|---|---|---|
| spc | 242 | 381 | `voiceN` + `voiceN kit` |
| psf | 17 | 43 | `ch N prog A` + `ch N prog B kit` |
| psf2 | 2 | 12 | same |
| usf | 27 | 47 | `ch N inst I` + `ch N drums` / `… kit` |
| nsf, gbs | 0 | 0 | — |

The parent channel of a kit track is recorded **only in its name**, so under
rule 2 it is not recoverable from the .mid. These pairs would also clash with
Drums, because the kit half already belongs to the Drums group. **Verdict: no
channel groups.** A kit track stays in Drums. Writing `src:voiceN` at recapture
would make the pair a fact, but it would group 2 tracks per pair in about 290
songs, which is small value (Q6).

### Signal 2 — same instrument (program-change byte)

Rule: among a song's non-drum tracks whose program changes all carry **one**
value, two or more tracks sharing that value form a group.

| chip | songs with a group | in songs with 6+ tracks: songs / tracks grouped | group sizes (2 / 3 / 4 / 5 / 6+) |
|---|---|---|---|
| spc | 711 | 575 / 2429 | 509 / 230 / 127 / 57 / 50 |
| psf | 328 | 324 / 2068 | 377 / 157 / 121 / 37 / 25 |
| usf | 457 | 372 / 1305 | 548 / 81 / 26 / 9 / 3 |
| psf2 | 2 | 2 / 4 | 2 |
| nsf, gbs | 0 | 0 | — |

Tracks with several program values are left out: 1692 SNES tracks (the driver
reassigns voices), 2683 PS1 tracks (mostly AKAO) and 197 N64 tracks. With the
6-track floor, phase 1 groups something in **1273 of 3374 captured songs**.

Songs that would group only from the name's program (no usable program-change
bytes): **PS1 129 songs** (AKAO: Chrono Cross, FF8, FF9) and **PS2 71 songs**
(FF X). These are the recapture candidates.

### Signal 3 — doubling (same onsets)

A pair counts when each track shares 90% or more of its onsets with the other
(tolerance 1/16 beat, both tracks 16+ notes, drum tracks excluded).

| chip | songs | clusters | sizes (2 / 3 / 4+) |
|---|---|---|---|
| spc | 368 | 436 | 349 / 72 / 15 |
| psf | 318 | 627 | 476 / 93 / 58 |
| usf | 234 | 280 | 257 / 20 / 3 |
| nsf | 89 | 89 | 83 / 6 |
| psf2 | 57 | 103 | 93 / 10 |
| gbs | 44 | 44 | 38 / 6 |

Doubling crosses instruments. In FF7 "A Secret Sleeping in the Deep Sea" it
merges the four `prog 60` chord voices with two `prog 47` lines into one
six-track cluster. On NES it pairs pulse1 with pulse2 in 89 four-track songs,
which is grouping for its own sake. It is also a statement about how the music
moves ("these play together"). Under Learning mode's on-demand rule, a feature
may not volunteer that. **Verdict: not an automatic group.** At most, an
on-demand select-mode helper later (Q7).

### Signal 4 — register / role

Not built. "Bass" or "Lead" is a judgement about the music, not a fact the file
holds. Pitch ranges also mislead on PS1/N64 samples that sound an octave off
(the `sounding:` metas on 2034 N64 tracks). **Verdict: no** (Q8).

### Spot check (24 songs, by hand)

The songs were sampled evenly per chip: 7 PS1, 5 N64, 6 SNES, 3 PS2, 2 NES and
1 GB, each with 8+ tracks (4+ on NES/GB). Signal 2 proposed 16 groups in 10 of
them:
- **Useful (14):** CC Another Marbule (prog 38, 39, 50 — doubled pairs); FF7 Deep
  Sea (60: four chord voices; 47: two lines plus three one-note tracks); FF7
  Shinra Explodes (42 ×5, 52 ×4); SaGa Danger (20 ×4, 65 ×3); Banjo
  Jinjonator (2 ×2, doubled); FF6 Awakening (35 ×3 stacked voices, 34 ×2);
  MMX Intro Stage (31 ×2, doubled); SF2 Dhalsim (23 ×3, one chord).
- **Marginal (2):** JFG Mizar's Palace, inst 63 (a 1246-note lead and a
  243-note low line: same instrument, different jobs); Banjo Buried Under a
  Rock, inst 2 (11 notes and 3 notes).
- **Wrong (0):** every member really carries that program value.
- **Missed (needs recapture):** FF8 Retaliation (24 tracks: name-programs 128
  ×7, 129 ×2, 130 ×3, 131 ×4, 132 ×2, 133 ×2), FF9 Footsteps of Desire and
  Unfathomed Reminiscence, the CC name-program sections, FF X Cloister of
  Trials (`prog 3` ×2, `prog 4` ×3). Every one of these is AKAO or PS2.
- NES (Castlevania Heart of Fire, Ninja Gaiden ending) and GB (DKL Cave): no
  groups, and none needed.

## Design

### Computing (web `songGroups()`, native `TrackGroups.swift`)

Order of precedence (first match wins for each track):
1. **Saved group word** (`group=Name`): the user's group. The track leaves
   every automatic group.
2. **`group=none`**: taken out on purpose, so it is in no automatic group.
   This extends today's meaning, which covers Drums only.
3. **Automatic Drums group:** unchanged. Kit tracks land here and never in an
   instrument group.
4. **Automatic instrument groups** (new, captures only): non-drum tracks whose
   `tr.ctl` "pg" events all carry one value v, with 2+ such tracks sharing v,
   in a song of 6+ tracks. A track with no program change is never grouped.

An automatic group is dropped when fewer than 2 members remain after
precedence. It is also dropped when a saved group already uses its name,
matched case-insensitively. This mirrors today's "no saved group named Drums"
check.

Everything stays derived on every call and written nowhere, exactly like Drums.
Results are cached per song, keyed on the tracks' group words, and cleared by
`setSong` and by `saveTrackDirs`. Big songs (24 tracks) open without
recomputing on every render.

### Naming (facts only, no analysis)

The name comes from the chip's own word for the number the file holds:
- spc: **Sample 23** (SRCN)
- psf / psf2: **Program 60**
- usf: **Instrument 44**

These are plain labels. They name no key, chord, role or register, and no
instrument family, since the file holds no family name. If two automatic
groups would share a name, which cannot happen within one chip, append " 2".

### Editing (same contract as Drums, `setTracksGroup`)

- Renaming an automatic group (or naming it through Group…) saves `group=<new
  name>` on **every** member, as one undo step. It becomes a real group.
- Ungrouping it writes `group=none` on the members, so it does not come
  straight back.
- Adding a track to it, or removing one, saves the whole group first (all
  members plus the change). The same applies to Drums today, so the members
  do not fall out.
- The group chip's O / M / S, Show only, Hear only and hide all work as they
  do on user groups. O is a view; M, S and H save per-track flags, as now.
- Captures are locked for notes, not annotations. `group=` is a `track:`
  annotation, so all of this works on a capture, as Drums does today.

### Turning them off

There is one device switch: **View ▾ → Display → "Automatic groups"**, on by
default. It is stored in localStorage (`nr-auto-groups`), a UI preference,
allowed by the localStorage rule. It hides the instrument groups. It does not
hide Drums, which keeps its own behaviour (Q4). No per-song switch is needed:
ungrouping writes `group=none`, which already is the per-song "not here".
Native gets the same switch in its View menu, stored in UserDefaults.

### Ask (shipping checklist step 5)

- New registry action `auto_groups {on?}`: the same switch as View ▾, worded
  like `hide_drum_tracks`.
- `show_group` and `group_tracks` already reach automatic groups through
  `songGroups()`. Their spec text gains one sentence: "captured songs also
  open with automatic groups named after the instrument number the file
  holds (Sample 23, Program 60, Instrument 44)".
- The context block's "track groups:" line marks them "(automatic)", as it
  does for Drums.
- Then `node tools/build_ask_help.mjs && node tools/build_help.mjs`.

### Native parity

There is one shared fixture: `tests/fixtures/auto-groups.json`, copied
byte-identical to NightRollCore `Tests/Fixtures/auto-groups.json` (the
pickup-fixture pattern). Each case holds `{origin, chip, tracks: [{name, kit,
progs, group?}], expect: [{name, tis, auto}]}` and covers:
- the SNES voice + kit pair
- a multi-program track
- a track with no program change
- a 5-track song (no groups)
- a user group taking a member
- `group=none`
- a saved group with the automatic name
- a composition with identical programs (no groups)
- an import (no groups)
- names that look alike but carry different programs (no group)

The web vm test and the Swift `TrackGroupsTests` each iterate it. The
"Composition gets nothing" case uses a pulse1 / pulse1.1 pair with the same
program, which proves rule 1 and rule 2 together.

## Recapture: what it would add, and its cost

| console | gap | metadata to write | songs | value |
|---|---|---|---|---|
| PS1 AKAO (Chrono Cross, FF8, FF9) | key-split program only in the name | Text meta `inst:<n>` per track (psx/notes.mjs, akao path) | 264 recaptured, 129 gain groups (more gain bigger ones) | **high** — biggest songs (FF8/FF9: 13–24 tracks) |
| PS2 (FF X, Dark Cloud) | program only in the name, no program-change bytes | `inst:<n>` (tools/ps2 writer) | 151 recaptured, 71 gain groups | **medium** |
| SNES / PS1 / N64 kit splits | parent voice only in the name | `src:<channel>` on the `… kit` track | ~290 songs | low (2-track pairs; clashes with Drums) |
| NES / GB | none needed | — | — | none |
| SNES / N64 / PS1 SEQ | none — the program-change byte is the fact | — | — | phase 1 covers them |

Cost of the PS1 AKAO + PS2 pass (about 415 songs):
1. One writer change per pipeline: a Text meta beside `sounding:` /
   `kitmap:`.
2. `parseMidi` reads `inst:` into `tr.inst`, and the native parser does the
   same.
3. Bump `cap.v` for those chips.
4. Rerun with tools/recapture.mjs, album by album, one push per game
   (publish-incrementally).
5. Run tools/capture-diff.mjs on each: it must show **only** the added meta
   and no note, time or channel change.
6. Update the capture golden.

It needs no audio rerender and no change to his annotations: the track order
and names are unchanged, so `track:` directives still match. Phase 2 reads
`tr.inst` first and falls back to the single program-change value.

## Phases

1. **Phase 1 — instrument groups from program-change bytes (SNES, PS1 SEQ,
   N64; no recapture).** Contents:
   - the capture gate, the precedence and the naming above
   - the derived-group cache
   - the View switch
   - the Ask action and help text
   - the shared fixture plus vm tests
   - native `TrackGroups.swift`

   Reach: 1273 songs. Browser-verify on FF7 Shinra Explodes, FF6 Awakening,
   Banjo Jinjonator, one NES song (Drums only) and Blades Under a Red Moon
   (no automatic groups).
2. **Phase 2 — the `inst:` meta at recapture (PS1 AKAO, then PS2).** One game
   per push. The grouping code just prefers `tr.inst`. **Built (story #28,
   2026-12-17):** every PS1 / PS2 capture path writes `inst:<n>` (cap.v 5);
   psf / psf2 group by the mark only (no fallback to the byte), named
   "Program N"; web and native read and re-write it. The published albums
   are not re-captured in this repo: each re-capture is its own push.
3. **Phase 3 (only if Josh asks) — on-demand helpers in select mode,** e.g. "tick
   the tracks that move with this one" (doubling), which reports the fact when
   asked. It is never an automatic group.

## Tests

- vm (tests/night-roll.test.mjs, "auto track groups…"):
  - each fixture case
  - a capture key with album.json `nsf.chip` gets groups; the same tracks
    under albums/compositions/nightroll/ and under albums/imports/ get none
  - renaming an automatic group saves every member; ungrouping writes
    `group=none` on each member
  - the switch off hides the instrument groups but keeps Drums
  - a 24-track song computes once per `setSong`
- One real-file test (vm, read-only): FF7 shinra-explodes.mid opens with
  Program 42 (5) and Program 52 (4); a NES song opens with Drums only, if it
  has 2+ drum tracks.
- Native: `TrackGroupsTests` over the same fixture.
- Drift keyword "Automatic groups" in the FEATURES list, plus a help-sheet
  entry under the Tracks tab: touch first (View ▾ → Display), then keyboard.
- CHANGELOG.md Unreleased line.

## QUESTIONS FOR JOSH (each with the default the builder uses)

- **Q1. Group names.** Default: **Sample 23 / Program 60 / Instrument 44**, the
  file's own number. Alternative: the track's channel list, e.g. "ch 1–4".
- **Q2. Smallest song that gets automatic groups.** Default: **6+ tracks**, so
  NES, GB and small SNES songs stay as they are.
- **Q3. A Save As copy of a capture.** Default: **no automatic groups** (it is
  your copy now; the Drums group still shows as today).
- **Q4. Should Drums also become captures-only (rule 1)?** Default: **leave
  Drums exactly as shipped** (it already shows on compositions with 2+ drum
  tracks). Only the new groups are captures-only.
- **Q5. Names written by the pipeline in locked captures** (e.g. FF8's `ch 3
  prog 133`): may they count as fact, since captures cannot be renamed?
  Default: **no**, per your rule. PS1 AKAO and PS2 wait for the phase 2
  recapture.
- **Q6. Group a voice with its own kit track** (SNES `voice6` + `voice6 kit`)?
  Default: **no**; the kit track stays in Drums, and no `src:` recapture.
- **Q7. Doubling** (tracks with the same rhythm). Default: **never an automatic
  group**. Build the on-demand select-mode helper only if you ask.
- **Q8. Register labels like "Bass".** Default: **not built.**
- **Q9. Switch default.** Default: **on**, with View ▾ → Display → Automatic
  groups to turn it off on this device.

## S2 census (2026-12-01, capture side, before building)

Re-read every published SNES and N64 rip with the capture pipeline (not the .mid):

- SNES (spc): 865 songs. Voices mixing a sample > 127 (no program byte) with numbered ones: 0.
  Voices playing only samples > 127: 0. A sample number pointing at two different samples
  (srcn@start) in one song: 0.
- N64 (usf): 924 songs (2 Ocarina of Time rips failed to download: fire-temple, forest-temple).
  Channel groups mixing a synth waveform (inst >= 0x80, no byte) with numbered notes: 0.
  Synth-only: 0.

Zero cases, so no `progs:partial` meta and no phase-2 `inst:` pass is needed for spc/usf today.
A future capture that changes this should add the meta and the gate should skip those tracks.
