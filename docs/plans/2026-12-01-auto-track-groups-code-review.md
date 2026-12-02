# Code review — automatic instrument groups (2026-12-01)

Reviewed against `docs/plans/2026-12-01-auto-track-groups.md` and its review
(`…-review.md`, B1–B4, S1–S9).

- **Web:** night-roll-daw branch `auto-groups`, commits 972810a3 and 9b60e5ad
  (diffed against their base d07d0925, which is on main).
- **Native:** night-roll-ipad branch `test-all`, commits ab0f614 (NightRollCore)
  and 898be40 (app wiring), plus the `openGroups = []` line in 46547a8.

Paths below are relative to each repo. Web line numbers are on `auto-groups`,
native ones on `test-all`.

## Verdict

**One blocker.** The gate is decided per album folder, not per song, so a song
of Josh's that sits in a capture album's folder is grouped. No file does that
today, and the fix is one line on each side. Everything else is in good shape:
the plan review's B1–B4 and S1–S9 are applied (table below), and both suites
pass.

## What I ran

- `node tools/run-tests.mjs night-roll modules` on `auto-groups`: night-roll
  766 pass, 0 fail, 1 skipped; modules 93 pass, 0 fail.
- `swift test --filter TrackGroupsTests` on `test-all`: 13 tests, 0 failures.
- `cmp` of the two `auto-groups.json` copies: identical.
- A read-only count over albums/: 21 SNES / N64 capture albums, 1880 songs;
  every .mid is listed in its album.json `nsf.tracks` (0 unlisted).

No browser and no simulator were used, so nothing here was seen on screen.

## Plan-review items: applied or not

| item | state | where |
|---|---|---|
| B1 PS1 / PS2 out of phase 1 | applied | web `AUTO_GROUP_CHIPS` src/ui/groups.js:45; native `AutoGroups.chips` TrackGroups.swift:31; fixture case "PS1 with program bytes"; real-file test on Chrono Cross |
| B2 no group-list cache, late album.json redraw | applied (web) | `PROG_OF_CTL` groups.js:63; `autoGroupsWatch` groups.js:144, called at src/session/song.js:506. Native awaits album.json before it builds the editor (Player.swift:388), so it needs no redraw |
| B3 find the automatic group by name; ungroup looks at every automatic group | applied, both | groups.js:165-177; TrackGroups.swift:137-148; tests on a song with Drums and two instrument groups, with undo |
| B4 native gate is album.json's own verdict, never the folder fallback | applied | Player.swift:341-344. **Not on native master:** ab0f614 is on `test-all` and `release-1.1` only |
| S1 `chip \|\| "nsf"` and an allow list | applied | groups.js:57-58; TrackGroups.swift:35-44 |
| S2 capture-side count of mixed / un-numbered tracks | applied | 9b60e5ad: zero cases in 865 SNES and 924 N64 songs |
| S3 drop a group that holds every pitched track | applied | groups.js:108; TrackGroups.swift:108 |
| S4 wording built from `why` | applied | `autoGroupNote` groups.js:115; `TrackGroup.autoNote` |
| S5 "not General MIDI" for the AI | applied | `autoGroupsCaveat` groups.js:123, used in src/ask/context.js:552 and src/ask/tools.js:1608; native `AutoGroups.caveat` |
| S6 `set_pref auto_groups`, flag on `S` | applied | src/ask/tools.js:1855; src/state.js:220 |
| S7 Only that outlives its group; `groupOpen` cleared | partly | switch and Ungroup are covered; undo and other paths are not (SF3) |
| S8 fixture runs each side's own gate; write-nothing test | applied | 21 fixture cases; gaps listed under "Test gaps" |
| S9 drum test still reads the name, said so | applied | NIGHT-ROLL.md "Automatic instrument groups" |

## Blockers

### B1. The gate is per folder, so a song of his inside a capture album's folder gets groups

- Web: src/ui/groups.js:51-59. `autoGroupChip` asks "does this folder's
  album.json have an `nsf` block with an allowed chip". `isCaptureKey`
  (src/model/provenance.js:63-70) asks the same folder-level question.
- Native: Sources/Player.swift:341-344. `captureHint(forKey:)` and
  `captureChips[folder]` are both per folder.

Nothing stops a song of his landing in such a folder: Save As and Move take a
typed folder through `folderFromInput` (provenance.js:194), which refuses only
five reserved first segments, so `snes/final-fantasy-6` is accepted. Ask's
`song_file save_as folder` goes the same way (src/ask/tools.js:1773). Save As
keeps the program changes (`ctlCopy`, src/session/files.js:209).

What then happens to that song once it is published and opened without a local
draft:
- **Native:** it is grouped. `localDir` is nil, the folder's verdict is true,
  the chip is `spc`. Native never reads the song's stored origin.
- **Web:** it is grouped until its notes arrive, because `S.rollnotesOrigin` is
  set by `loadNotes` (src/session/song.js:328), which is async and runs after
  the first track bar. If the file has no v2 header `kind`, it stays grouped.

Today no file is in that position (0 of 1880, counted above), which is why the
tests pass. The rule "never on his compositions or covers" should hold by
construction, not because nobody has typed a game's folder yet.

**Fix (one line per side):** also require the song's own entry in the album's
track map, which the capture pipeline writes for every captured song and
`src/audio/chip.js:554` already reads:
- web: in `autoGroupChip`, after the `meta.nsf` test, return null unless
  `meta.nsf.tracks && meta.nsf.tracks[base]`, where `base` is the file name
  without `.mid`;
- native: have `loadCaptureHint` keep the set of `nsf.tracks` keys per folder
  (beside `captureChips`, Player.swift:335) and have `autoGroupChip(for:)`
  require the song's base name in it.
- Fixture: every capture case's `albumJson` gains `nsf.tracks` with its song,
  and one new case has an `nsf` album whose `tracks` does not list the song
  (expect no instrument groups). Keep the two copies byte-identical.

## Should fix

### SF1. `songGroups()` now parses the song's whole draft from localStorage, up to three times a call, on his own songs

src/ui/groups.js:53-54. `autoGroupChip` calls `originOf(key)` first. For a song
of his with a local draft and no stored header kind, `originOf` runs
`isCaptureKey` (one `JSON.parse` of the full draft, provenance.js:66),
`ownFolderPath` → `isCaptureKey` again (:71), then its own parse (:126).
`songGroups()` runs on every `renderTrackbar()` (each chip tap,
src/ui/trackbar.js:229), on every `trackGroupOf(ti)` (groups.js:155, once per
ticked track in the Group… sheet) and in the Ask context. Before this change it
read no storage at all. The songs that pay are his compositions, which can
never get a group.

**Fix:** order the tests cheapest first. Look up `albumMetaCache[dir]`, the
`nsf` block, the allow list and (B1) the track entry before anything else. A
composition then leaves after two property reads. Only a real SNES / N64
capture reaches the draft read and `originOf`.

### SF2. Native recomputes the group list several times per redraw and rescans every controller event each time

- Packages/NightRollCore/Sources/NightRollCore/TrackGroups.swift:53-60 and
  :85-113. `trackGroups` is a computed property with no cache.
  `AutoGroups.program(of:)` walks the track's whole `ctl` array (volume, pan
  and bend events too) on every call.
- Sources/TrackStrip.swift:129-132 calls `trackRow` and then
  `editor.trackGroup(named:)` once per group, so one body pass computes the
  list 1 + (number of groups) times. `groupName(of:)` (Sources/EditorModel.swift:1112)
  recomputes it per track.

On a 24-track N64 song with thousands of controller events per track this is
the web problem B2 fixed, left in on native.

**Fix:** compute each track's program once. Captures cannot have their notes
edited, so an `[Int?]` filled when `autoGroupChip` is set (or lazily, keyed on
the track count) is enough. In `TrackStrip.rowItems` take `editor.trackGroups`
once and look groups up in that array.

### SF3. A lit Only can still outlive its group

src/ui/groups.js:136-140. `dropOrphanOnly` runs from `setAutoGroups` and
`setTracksGroup` only. The group can also go away by:
- undo or redo of a Group… / rename / ungroup step;
- the Drums checkbox moving a member (two members left → one → group dropped);
- a sync that re-applies track directives.

In each case `S.viewOnly` stays set and no chip shows a lit O. Native has the
same two call sites (Sources/EditorModel.swift:1091-1102, :1116-1121).

Also, adding a track to the group whose O is lit turns Only off, because the
member list no longer equals `S.viewOnly`. That is probably not wanted.

**Fix:** remember which group the Only belongs to (its lower-cased name, next
to `S.viewOnly`; nil for the select strip's Show only). In
`renderTrackbarImpl`, after `songGroups()`: if that name has no group any more,
call `showAllTracks()`; if the group is there with different members, set
`S.viewOnly` to its members. Same on native in `rowItems` / `changed()`. Add a
test: O on, then undo the grouping.

### SF4. Native: the sync in 898be40 put old wording back into `set_track`

Tests/Fixtures/ask-actions.json:375 and Sources/AI/Tools/AppActionTexts.swift:105
now say `group puts the track in a track group (one word; none takes it out)`.
Before 898be40 they said `(a name, spaces fine; …)`, which is what the web
registry says on both main and `auto-groups` (src/ask/actions.js:269). The
native AI is now told group names are one word.

**Fix:** re-run the sync from the current web registry and check that the only
differences from before 898be40 are `group_tracks` and `set_pref`.

### SF5. The late redraw does not cover the song's own origin arriving

src/ui/groups.js:144-149 watches album.json only. The gate also depends on
`S.rollnotesOrigin` (provenance.js:121), which lands later, in `loadNotes`.
With B1 fixed this can no longer show groups on his song, so it is no longer a
safety issue; it is left as a consistency point. **Fix:** none needed once B1
is in; add a comment at `autoGroupsWatch` saying why the origin is not watched.

## Test gaps

- **The B1 case.** No test has an `nsf` album whose folder holds a song the
  album does not list. Both sides.
- **Name-only drum tracks.** Every drum track in the fixture is on channel 10
  or carries a mark. The one place web and native use different code
  (`DRUM_NAME_RE`, src/model/grid.js:131, against `MidiParser.isKitName`) has
  no case. Add a track named `noise` on channel 1 with a program that two
  other tracks share: it must stay out of the instrument group on both sides.
- **Late redraw, other outcomes.** Only the success path is tested. Add: the
  fetch fails (no groups, no throw, no redraw); another song is opened before
  the fetch resolves (the old song's answer must not redraw the new bar).
- **Stored origin on native.** Web tests `rollnotesOrigin = {kind: "copy"}`
  → none. Native has no such input. B1's fix makes the two agree; the new
  fixture case is the shared proof.
- **Only after undo** (SF3), and that dropping an orphan Only puts the roll's
  zoom and scroll back (`S.viewOnlyPrev`).
- **Redo** of a rename / ungroup of an automatic group. Undo is tested on both
  sides, redo on neither.
- **The switch read at boot.** Nothing checks that a stored
  `nr-auto-groups = "0"` starts the app with the switch off (src/state.js:220).
- **Native app layer.** `Player.autoGroupChip(for:)` (local copy → none,
  folder fallback → none, `noteCaptureAlbum` with no album.json → none) has no
  test; only the NightRollCore half of the gate does.

## Nits

- **N1.** src/ui/groups.js:68: `trackProgramOf.scans` is a counter the test
  reads, kept as mutable state on a function in shipping code. The repo rule
  is that mutable state lives on `S`. Move it to `S` or have the test count
  through a wrapper.
- **N2.** src/session/song.js:493: `S.groupOpen.clear()` runs on every
  `setSong`, including reopening the same song (`openDraftDoc`, song.js:570,
  used by "Go back to a Version"). His open folders close when he restores a
  version. Clear only when the key changed. Native already keys this on the
  path (Sources/TrackStrip.swift:35).
- **N3.** src/ask/tools.js:1860 and Sources/AI/Tools/AppActions.swift:271:
  "(this song gets none: only SNES and N64 captures do)" is also said when
  album.json has not loaded and for a SNES capture he has a local copy of. It
  is not said for a SNES capture with fewer than six tracks, which also gets
  none. Say "this song has none" and drop the reason.
- **N4.** Sources/Player.swift:333 and :347: after `noteCaptureAlbum` sets the
  folder to true, `loadCaptureHint` never fetches album.json for it in that
  session, so a capture made on the device gets no groups until the app
  restarts. It fails closed; note it in the comment or fetch when the chip is
  missing.
- **N5.** Sources/EditorModel.swift:958: `reloadFromDisk` builds a new
  `SongEditor` and drops `autoGroupChip` and `instrumentGroupsOn`. Harmless
  today (only local copies reload, and they get no groups). Carry both over so
  it stays harmless.
- **N6.** Sources/EditorModel.swift:1098-1102: native `dropOrphanOnly` repeats
  `TrackGroupView.showOnly(nil, player:)` by hand. Call that one function so
  the two cannot drift.
- **N7.** src/ui/groups.js:148: when album.json lands, chips that were on
  screen fold into closed groups a moment after the song opened. Fine as is;
  if it reads as a jump on the iPad, hold the first bar draw for a capture
  folder until `albumMetaFor` settles.
- **N8.** Web counts audio tracks toward the six-track floor
  (`tracks.length`, groups.js:95) and leaves them out of `pitched`; native has
  no audio kind. No capture has an audio track, so nothing differs today.

## The focus points, one line each

- **Capture gate:** fails closed on every path I traced (no album.json, fetch
  failed, unknown chip, imports, local draft that is not the capture's own,
  native folder fallback). One hole: B1.
- **B1–B4, S1–S9:** applied, with S7 partial (SF3) and B4's "on native master"
  still open.
- **`setTracksGroup` with several automatic groups, and undo:** correct on
  both sides; one undo step; tested with Drums plus two instrument groups.
- **Web / native parity:** the fixture is byte-identical and both sides run
  their own gate over 21 cases. Differences: B1's native half, SF4, and the
  name-only drum case that is not in the fixture.
- **Late album.json redraw:** works and is tested for the success path.
- **O / Only:** correct for the switch and Ungroup; SF3 for the rest.
- **Ask wording:** states file facts only (the number, "not General MIDI",
  "never name an instrument from it"). No key, chord, meter or sound name.
  Learning mode holds.
- **Performance:** web SF1, native SF2. `songGroups()` is still off the draw
  path.
- **Boot path:** no risk found. `S.autoGroups` is a field of the `S` literal
  (src/state.js:220), read by `renderViewMenu` through `S`; no new top-level
  `let`; groups.js adds only two top-level constants that use no import.
