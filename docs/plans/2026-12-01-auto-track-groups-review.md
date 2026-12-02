# Review — automatic track groups plan (2026-12-01)

Plan: `docs/plans/2026-12-01-auto-track-groups.md` (commit f4789163).
Checked against the code on main, native `master` and `test-all`, and the
census data (`census.json`, recounted with two new read-only scripts,
`review-check.mjs` and `review-check2.mjs`, in the session scratchpad). Nothing
under albums/ was written.

Verdict: **not ready to build as written — 4 blockers.** The direction is
right (derived, written nowhere, captures only, facts for names). The blockers
are one false claim about PS1, one gate/caching bug, one piece of existing code
that only works with a single automatic group, and the native base and gate.

## What I confirmed

- The headline numbers reproduce exactly using the app's own drum test (kit
  meta, channel 10, drum name): 3374 captured songs, 1273 with a group at the
  6-track floor (spc 575, psf 324, usf 372, psf2 2), tracks grouped 2429 / 2068
  / 1305 / 4.
- `parseMidi` keeps every program change on `tr.ctl` as `{c: "pg", v}`
  (src/midi/parse.js:176); the native parser does too (MidiParser.swift:251).
  No parser change is needed for phase 1.
- Kit tracks never carry a program byte (0 in the corpus), so a kit track can
  never land in an instrument group.
- N64: every grouped track's byte equals the `inst N` in its name (0
  mismatches in 579 groups). SNES names carry no number to compare.
- Compositions and starters: none of the 29 would form a group even if the gate
  leaked (no 6+ track song with two tracks on one program). The gate is still
  required; this only says today's songs are not at risk.
- `songGroups()` is not on the draw path. Callers are the track bar render, the
  Ask context and tools, and the group popovers.
- albums/ps1/final-fantasy-7/shinra-explodes.mid has exactly the tracks the
  test names: `prog 42` five times, `prog 52` four times.
- The gate being a conjunction (origin is capture AND the album.json says so)
  is correct and matters: a v2 header's stored `kind` wins outright in
  `originOf` (provenance.js:121), so the album.json test is what stops a file
  that carries an inherited header from being treated as a capture elsewhere.

## Blockers

### B1. PS1: the program-change byte is not the track's instrument in 91 songs, and the plan says it is excluded

The plan says AKAO tracks carry several program values and so fall out of
phase 1, and Q5's default says "PS1 AKAO and PS2 wait for the phase 2
recapture". The data says otherwise. An AKAO track whose notes all land in one
key region carries **one** byte (the region's articulation, tools/psx/notes.mjs
:627), so it groups in phase 1 under a number its own chip contradicts.

Recount at the 6-track floor, PS1 only:

| game | songs with a group | songs where a group's byte differs from the name's `prog` |
|---|---|---|
| Chrono Cross | 48 | 26 |
| Final Fantasy 8 | 43 | 20 |
| Final Fantasy 9 | 34 | 33 |
| Parasite Eve | 33 | 10 |
| SaGa Frontier | 80 | 2 |
| Final Fantasy 7 | 86 | 0 |

That is 147 of 713 PS1 groups (373 tracks) in 91 songs. Examples:
- Chrono Cross "Another Marbule": `ch 7 prog 129` + `ch 8 prog 129` group as
  byte 39, and `ch 9 prog 129` + `ch 10 prog 129` group as byte 38. One game
  instrument, split into two groups, each labelled with a number that appears
  on no chip. 19 songs split one name-program this way.
- Chrono Cross "Death Volcano": six `prog 128` tracks group as "Program 37".
- The plan's own spot check counts Another Marbule's 38 / 39 / 50 as "useful"
  without noticing the names say 129.

It also is not a per-game split: Parasite Eve and SaGa Frontier, listed as
plain SEQ/VAB games, have mismatches too. And phase 2 ("reads `tr.inst` first")
would then regroup songs Josh has already seen.

Nothing in the .mid or album.json (it holds only `"chip": "psf"`) says which
tracks are affected, and the name may not be used.

**Fix:** phase 1 covers **spc and usf only** (947 songs). All PS1 moves to
phase 2, and phase 2 writes `inst:<n>` on **every** PS1 melodic track (all 475
songs, not 264), so PS1 groups only ever come from `tr.inst`, never from the
byte. State the cost to Josh plainly: FF7 (86 songs, all correct today) waits
for the recapture too. If he wants FF7 sooner, recapture FF7 first; do not
special-case the game in the app. Update the reach figure, the browser-verify
list and the real-file test (FF7 Shinra Explodes would get none in phase 1).

### B2. The gate reads a cache that is filled later, and the plan's result cache would pin the wrong answer

`isCaptureKey` reads `albumMetaCache` synchronously (provenance.js:67-69). That
cache is filled by `albumMetaFor`, which is async and fired without waiting
(src/model/catalog.js:84). `setSong` renders the track bar straight away
(src/session/song.js:504). On a cold start that reopens the last song, or a
deep link, album.json has not arrived, so `originOf` returns "composition" and
there are no groups. That direction is safe (it fails closed), but the plan
then caches the result "keyed on the tracks' group words, cleared by `setSong`
and by `saveTrackDirs`". Nothing clears it when album.json lands, so the song
keeps no groups for the whole session. The same cache also goes stale when:
- the Drums checkbox changes (`drumsMark`): a track can then sit in Drums and
  in a stale instrument group at once, and the track bar places it by the
  first match;
- the View switch flips;
- undo or a sync re-applies directives (song.js:170-195 does not go through
  `saveTrackDirs`).

**Fix:**
- Do not cache the group list. Cache only each track's single program value,
  in a `WeakMap` keyed on the `tr.ctl` array, the same pattern as `CTL_INDEX`
  (src/midi/parse.js:288, "a new parse is a new array"). `songGroups()` then
  costs one pass over the tracks and cannot be stale.
- When `albumMetaFor(S.songKey)` resolves for the song that is still open and
  the gate's answer changed, call `renderTrackbar()` once.
- Tests: open a capture with an empty `albumMetaCache` → no instrument groups;
  resolve the fetch → groups appear with no reopen. Flip `drumsMark` on a
  member → it leaves the group at the next render.
- Replace the "24-track song computes once per `setSong`" test with "the
  program scan runs once per track".

### B3. `setTracksGroup` assumes there is only one automatic group

groups.js:64 and :70 both use `songGroups().find(g => g.auto)`. Native has the
same shape (`trackGroups.first { $0.auto }`, TrackGroups.swift:71 and :78 on
`test-all`). With Drums plus instrument groups in one song:
- **Ungroup** on "Sample 23": the words are cleared, then `back` is the first
  automatic group (Drums). The members are not in Drums, so no `group=none` is
  written and the group comes straight back. Ungroup appears to do nothing.
- **Group… → ◆ Sample 23** with one extra track ticked: the whole-group save
  only runs if the first automatic group has that name. Otherwise one track
  gets `group=Sample 23`, the automatic group is dropped by the name clash, and
  the original members fall out.

The plan describes the intended behaviour ("same contract as Drums,
`setTracksGroup`") but not that this code has to change, and its two listed
tests pass on a song with no Drums group.

**Fix:** web and native both:
- naming: find the automatic group **by name** (case-insensitive) among all
  automatic groups, and save all of its members;
- ungrouping: after clearing, recompute, and write `group=none` on each track
  that **any** automatic group still contains.
- Tests on one song with Drums and two instrument groups: ungroup the second
  instrument group (stays gone, Drums and the first untouched, one undo brings
  it back); add a track to the second (all members saved); rename Drums (the
  instrument groups unchanged).

### B4. Native: groups are not on master, and the native origin test may not be the gate

- Native track groups exist only on branch `test-all` (worktree
  `~/work/night-roll/ipad-test-all`, 38 commits ahead of `master`). Native
  `master` has no `TrackGroups.swift`. "Web and native ship together" needs the
  plan to name the base branch and make "merged to native master" the finish
  line.
- `SongKind.origin(ofKey:isCapture:)` must not be the native gate. With no
  album.json verdict it falls back to the folder name
  (`Song.chipFolders.contains(seg)`, SongKind.swift:57-58), and it returns
  `.capture` for everything under albums/imports/ (:55). Web explicitly allows
  his own folders under a console name ("NES/My Covers", provenance.js:60), so
  a cover of his in `albums/nes/my-covers/` would read as a capture on native
  whenever album.json is unavailable. That breaks "never on his own
  compositions" and uses a path as evidence.

**Fix:** the native gate is `player.captureHint(forKey:) == true` (the
album.json verdict, never the fallback) AND the album's chip is on the allow
list AND the key is not under albums/imports/. Unknown verdict means no
groups. Add fixture cases for both (see S8).

## Should fix

### S1. The gate's chip test, as written, is wrong for NES and Game Boy and open-ended for new chips

"The song's album.json carries `nsf.chip`" is not true for NES: the writer
omits `chip` when it is nsf (native Capture.swift:545; the census itself uses
`al.nsf.chip || "nsf"`). Harmless for groups, but the sentence "every console
uses it" is wrong and a builder may code to it.
**Fix:** `chip = meta.nsf.chip || "nsf"`, and instrument groups only for an
allow list: `spc`, `usf` in phase 1; `psf`, `psf2` when `tr.inst` exists. Any
other chip (ChipCatalog already lists `vgm`) gets nothing until it is measured.

### S2. Three places where the byte is less than the whole truth

- SNES: a sample number above 127 writes no byte (tools/nsf/midi-write.mjs
  :396), and the first program is written at tick 0 whatever the first note
  played (:140). A voice that plays sample 5 and sample 130 reads as "one
  value".
- N64: a synth waveform (0x80 and up) writes no byte (tools/n64/notes.mjs
  :192). Same effect.
- SNES: the pipeline's own identity for an instrument is `srcn@start`
  (tools/spc/notes.mjs:310), because a driver can repoint a sample number.
  The byte is only the number.

**Fix:** before building, count from the capture side (not the .mid) how many
tracks mix numbered and un-numbered notes; put the number in the plan. If it
is not zero, add spc and usf to the phase 2 `inst:` pass or have the writers
add a `progs:partial` Text meta, and skip tracks that carry it. Word the chip
tooltip as what the file holds: "every program change on these tracks is 23".

### S3. A group that swallows the whole song

Groups are folders and start closed (groups.js:194-202). In 41 songs one group
holds **every** non-drum track (37 SNES, e.g. EarthBound "Giygas' Lair": 8 of
8), so the song opens as one closed chip. FF7 Shinra Explodes would open as
two closed chips and no tracks.
**Fix:** drop an automatic instrument group that contains all of the song's
non-drum tracks (it separates nothing). Add a question for Josh: do automatic
instrument groups start closed like Drums (default) or open?

### S4. Hard-coded Drums wording is reused for every automatic group

- groups.js:213: "Made for you: this song has N drum tracks."
- groups.js:386: "· made for you"
- src/ask/tools.js:1608 and src/ask/actions.js:294 describe only Drums.

**Fix:** carry a `why` on each automatic group and build the text from it,
e.g. "Made for you: these 4 tracks all use sample 23 in the game's file. Saved
with the song only once you change it." Same strings on native.

### S5. Ask: the numbers will be read as General MIDI

The context line will say "Program 60 (automatic) = ch 1 …". A model reads
program 60 as French horn and will say so. That is a false statement about his
music, volunteered.
**Fix:** the spec sentence and the context line both say: "the number is the
game's own instrument number, not General MIDI; never name an instrument from
it". Add a vm test that the context text carries that sentence when an
automatic instrument group exists.

### S6. Ask: use `set_pref`, not a new action

The switch is a device preference stored in localStorage. `set_pref` already
exists for exactly that ("same as the matching Settings-sheet control — never
song state", actions.js:332). `hide_drum_tracks` is a session switch with a
different lifetime, so "worded like hide_drum_tracks" would misdescribe it.
**Fix:** add `auto_groups` (true/false) to `set_pref`; no new action. Sync
native's `Tests/Fixtures/ask-actions.json`. Put the flag on `S`, loaded in the
early boot block, since `renderViewMenu` reads it.

### S7. View state that outlives its group

- `S.viewOnly` holds track indices. Turn the switch off (or ungroup) while a
  group's O is lit and the roll stays filtered with no chip left to undo it.
  **Fix:** when the group matching `S.viewOnly` disappears, call
  `showAllTracks()`.
- `S.groupOpen` is keyed by lower-cased name and is not cleared when a song
  opens (song.js:492 clears only `viewOnly`). User names rarely repeat across
  songs; "Sample 23" repeats across a whole game. **Fix:** decide and write it
  down. Default: clear `S.groupOpen` in `setSong` beside `viewOnly`.

### S8. Fixture and tests miss the two riskiest paths

The fixture takes `origin` and `kit` as inputs, so it never exercises the gate
or the drum test, which is where web and native differ.
**Fix:**
- Fixture cases carry `key`, `albumJson` (`{nsf: {chip}}`, `{nsf: {}}`, `{}` or
  `null` for "not loaded") and `drumsMark`, and both sides compute the gate.
- Add cases: album.json not loaded → none; own folder under a console name
  with no album.json → none; chip `psf` with bytes but no `inst` → none;
  unknown chip → none; a group covering all non-drum tracks → none; `drums=0`
  on a kit track; `drums=1` on a member.
- Add a vm test for the hard constraint itself: opening a capture with
  automatic groups leaves `S.rollnotes`, the stored notes and drafts in
  localStorage, the undo stack and the unpublished mark exactly as they were.
- Add: one undo after rename or ungroup restores the automatic group.
- Real-file tests after B1: one SNES song and one N64 song with their groups;
  a Chrono Cross song with none.

### S9. Drum detection still reads the name

`trackIsDrums` uses `DRUM_NAME_RE` (src/model/grid.js:131-137). In the corpus
no non-kit track in a 6+ track capture matches it, so it changes nothing
today, and it can only keep a track out. Keep using `trackIsDrums` (so a track
is never in Drums and an instrument group at once), but say so in the plan,
because "a name is never evidence" otherwise reads as violated. The fixture's
`kit` field should be defined as "what `trackIsDrums` returns".

## Nits

- **N1.** "If two automatic groups would share a name … append ' 2'" cannot
  happen within one chip. Delete the rule.
- **N2.** A switch called "Automatic groups" that leaves the automatic Drums
  group showing will confuse. Offer Josh the wording: "Instrument groups" /
  "Group tracks by instrument" / keep "Automatic groups" and have it cover
  Drums too. Builder default: "Instrument groups".
- **N3.** "6+ tracks" needs one definition for the fixture: tracks the parser
  keeps (with notes or `keep:1`), drums included.
- **N4.** 26 groups carry program 0 (20 SNES, 6 PS1). Confirm on one song that
  it is a real sample 0 and not a default, then label it like any other.
- **N5.** `showOnlyLeftover()` matches hidden-track shapes against every
  group; more groups mean more chance matches. It only reports, so leave it,
  but add an automatic instrument group to its existing test.
- **N6.** Phase 2: `inst:` must be added to `parseMidi`'s known Text metas
  (parse.js:91-99), otherwise it lands in `raw` as composer text. Older
  builds will do exactly that, which is harmless.
- **N7.** Help-sheet entry: name the tab section it goes in, and run
  `build_help.mjs` and `build_ask_help.mjs`.
- **N8.** The recapture table's "264 recaptured, 129 gain groups" changes with
  B1; recount.

## The plan's questions — defaults

- **Q1** (names from the file's number): agree, with S5's "not General MIDI".
- **Q2** (6+ tracks): agree; add S3's whole-song rule.
- **Q3** (no groups on a Save As copy): agree. A copy keeps its program bytes,
  so the gate must stay on origin and album.json, never on the bytes.
- **Q4** (leave Drums as shipped): agree; see N2 for the switch label.
- **Q5** (pipeline names are not fact): agree, and B1 is what makes the
  default true. As written, phase 1 breaks it.
- **Q6, Q7, Q8** (no kit pairs, no doubling, no register labels): agree.
- **Q9** (on by default): agree.
- **New Q10:** automatic instrument groups start closed (default) or open.
- **New Q11:** FF7 waits for the PS1 recapture (default) or FF7 is recaptured
  first.
