# Review: data-safety plan (2026-12-01)

Reviews `docs/plans/2026-12-01-data-safety.md`. Read-only: every claim was
checked against the code at 74d14768; nothing was run, no song was touched.
`albums/` was only grepped.

## Verdict

The three diagnoses are right. The plan is not ready to build as written:
six things must change first (B1 through B6). The worst is that the newer-save
fix can re-create the bug it fixes (B1), and that the chopped-draft repair
rewrites a draft on an assumption the code does not support (B3).

## What was checked and holds

- Bug 1 cause: `song.js:404`, `song.js:329`, `sheets.js:397` read `.saved`;
  `rollnotesStamp` (`rollnotes.js:915`) reads both. Every
  `albums/compositions/**/*.rollnotes.json` has `"stamp"` except
  `KeyChangeTest-07-26`. The three tests named use v1 fixtures (`:1708`,
  `:2160`, `:11233`).
- The delete loop at `song.js:414–416` removes `ff1roll-notes-` and the
  IndexedDB tracks with no Version. `idbDraftDelete` (`storage.js:174`) also
  removes the song's saved undo history.
- `pushVersion` (`versions.js:152`) snapshots the raw localStorage string: a
  stub with no notes for a `tracksRef` draft. `writeVersionsRaw` (`:110`)
  drops everything past 20 with `slice(-20)`.
- Bug 2 cause: `draftDoc` (`versions.js:84`), `filesMirror` (`:265`),
  Download (`chrome.js:2484`) write the view. `publishSong` is in
  `src/sync/publish.js` (not `src/session/`), lines as the plan cites.
- The repeated-chop loss is real (traced, not run): `setSong` copies the
  draft's tracks into `rawNotes` (`song.js:480`), `finalizeNotes` carves again
  from the raw position (`:125–135`), `applyChop` drops `t + d <= cStart` and
  `t >= cEnd` (`rollnotes.js:37`). With the plan's own example (8 bars, start
  at bar 3, end at bar 7): the view is bars 3 through 6; after one reopen it
  is bars 5 through 6; after a second reopen it is empty. The loss reaches
  the draft at the next `saveDraft` (any edit, or Publish, which calls
  `saveDraft(false)` at `publish.js:423`).
- No composition in the repo has a chop. Two captures do
  (`albums/snes/final-fantasy-4/fight-1`, `red-wings`); they are not
  compositions, so `saveDraft` skips them.
- C2 cause: `saveLocalNotes` (`edits.js:88`) stores added notes only;
  `mergeLocalAdditions` (`rollnotes.js:846`) reframes for the pickup only.
  Deleting a meter does convert back to 4/4 (`note-editor.js:1784`), so
  "neutral = 4/4" is right (`grid.js:96`).
- The tombstone hole at `note-editor.js:1680` and `:1707` is real.
- Tempo under a pickup: both bake sites call `resolveNoteWith` with no
  `pickupBeats` (`publish.js:435`, `versions.js:343`). Real.
- Native line references are right (`LibraryOps.swift:28–31`, `:120–123`,
  `:244–277`); native retires, never deletes.

---

## BLOCKERS: must change before building

### B1. The "same music" branch can adopt the newer stamp over a stale .mid

The plan compares the draft with "the published .mid" and, when equal, sets
`d.savedStamp = repoStamp` with no question, for good.

- The annotations read is cache-busted (`readData(…, true)`). The .mid reads
  in `draftFingerprint` (`versions.js:319`) and the fall-through repo load
  (`song.js:437`) are not.
- The service worker serves `albums/**` network-first with a cache fallback
  (`sw.js:194`). A fetch that fails returns the old cached .mid with
  `ok: true`.
- Songs and annotations can come from different hosts (`songsURL` /
  `analysisURL`), with different lag.

Result: new stamp + old .mid = "same as the draft" → stamp adopted → the newer
publish is masked and never asked about again. Same on the take-newer path:
the set-aside draft is replaced by the stale .mid, `loadNotes` then adopts the
new stamp, and the next edit makes a draft that claims to derive from the
newer save.

Fix:
1. The compare reads the .mid with the bust flag.
2. Take-newer opens the bytes the compare already fetched (pass the parsed
   .mid to `setSong`); never a second fetch.
3. A stamp is adopted only when the .mid is known to belong to that stamp.
   Cheapest sound way: `publishSong` writes the .mid's signature into the
   rollnotes header (it already computes `midSig`, `publish.js:461`); the
   open-time check compares the fetched .mid with it; a mismatch counts as
   "read failed" (draft opens, nothing adopted, asked next time). Files with
   no signature (everything published so far): adopt only on a busted,
   non-fallback read; have the service worker mark fallback answers with a
   header and treat a marked answer as "read failed".
4. Tests: stale .mid + new stamp → nothing adopted, draft opens, store
   unchanged. Take-newer opens exactly the compared bytes.

### B2. Publish is not guarded at all

The plan fixes the open-time check only. `publishSong` (`publish.js:414`)
never looks at the repo stamp.

- Publish all publishes not-open drafts. A stale dirty draft on a device that
  has not opened that song since the fix overwrites the newer .mid.
- A song opened while offline (check failed) and published later does the
  same.

This is the harm the plan names ("a Publish from that device would put the
old music back") and it stays open.

Fix: in `publishSong`, before writing a .mid, read the repo stamp. When it is
newer than the draft's `savedStamp` and the music differs, refuse that song
with "a newer save exists — open the song first" (Publish all: that row
fails, the others go on). Test both the open and the not-open case.

### B3. The legacy chopped-draft repair rewrites drafts on a false assumption

The plan un-shifts every draft with no `whole` marker on a song with an
active chop. "No marker + active chop = view" is false in common cases:

- A chop was added and no note was edited since. Adding a chop only calls
  `saveLocalNotes` (`note-editor.js:1757`); the draft is still the whole
  song. This is the normal "trim the intro and listen" case.
- The chop arrived in a published file from another device.
- A Version from before the chop is restored (`goBackToVersion` writes
  `v.draft` as is, `sheets.js:1284`) while the chop is still in the list.
  Every existing Version has no marker.

In each case the repair shifts a whole song late by the chop length and
writes it back. The Version makes it recoverable, but it is a silent rewrite
of his song.

Fix:
1. Un-shift only on evidence, never on the missing marker alone:
   - an end chop exists and a note starts at or past (end − start): the draft
     cannot be a view → whole;
   - a published .mid exists: the draft matches it as is → whole; the draft
     matches its carve → view.
2. No evidence: change nothing. Open it as the code does today, keep the
   Version, say so on the info line. That is today's behaviour, so nothing
   gets worse.
3. Versions get the same marker when pushed, and `goBackToVersion` goes
   through the same evidence test.
4. The audit reports the evidence per song, not a guess.
5. Tests: legacy whole draft + chop added later → not shifted; restored
   pre-chop Version → not shifted; legacy view with an end chop → shifted.

### B4. Set-aside copies can still be evicted, and local storage can fill

- Q8 protects only the entry evicted when an automatic Version is pushed. A
  set-aside copy ("Before the newer save") is then pushed out by the next 20
  ordinary pushes. The AI pushes "Before update hh:mm" on every update
  (`ask/bridge.js:427`); 20 AI edits in one sitting drop the only copy of his
  set-aside draft.
- Moving evicted entries to `ff1roll-retired-versions-…` never frees space.
  localStorage is about 5 MB; a full store makes `saveDraft` fail ("edit not
  saved", `versions.js:221`). The safety copy then costs him live edits.
- `flushBackupNow` (`chrome.js:1085`) backs up the OPEN song (`S.song`). In
  `loadSongInner` the open song is still the previous one, so the plan's
  "off-device backup of the old draft" would send the wrong song.
- `goBackToVersion` (`sheets.js:1283–1284`) and `dropLocalSong`
  (`sheets.js:419–423`) are not in the plan. Today a "Before going back" of an
  IndexedDB draft is an empty stub, and `dropLocalSong` then deletes the
  tracks. A Version that points at a retired IndexedDB record cannot be
  restored by the current code.
- Going back to a set-aside copy restores its old `savedStamp`. At the next
  reload the check fires again; a clean copy is silently replaced by the
  newer save again.

Fix:
1. Set-aside copies live in IndexedDB (one record per copy, tracks and local
   annotations together), outside the 20 list, never evicted by a push. The
   Versions sheet lists them.
2. No push ever drops an entry holding a set-aside or automatic safety copy.
3. `setAsideDraft` never calls `idbDraftDelete`; the old IndexedDB record is
   copied, verified by reading it back, and left.
4. A backup call that takes `(key, doc, notes)`; the set-aside sends the
   draft it is setting aside.
5. `goBackToVersion`, `dropLocalSong` and every `pushVersion` caller use the
   resolved doc, and can restore from the IndexedDB record.
6. Going back stamps the restored draft with the repo stamp it was set aside
   against, so the check does not undo the restore.
7. Tests: 25 pushes after a set-aside → the copy is still there; go back to a
   clean set-aside copy → reload → still there; set-aside of an IndexedDB
   draft → go back → notes are back.

### B5. Step 4 (`checkedStamp`) brings back the 2026-09-27 "asks forever" bug

`loadNotes` would adopt only `min(fileStamp, checkedStamp)`. `checkedStamp` is
set in the draft block of `loadSongInner`. A song opened from the repo with no
draft never enters that block (and `S.song` does not exist yet there). So
nothing is adopted, the first edit makes a draft stamped 0, and the next open
asks NEWER SAVE about his own edits. The test at `:2160–2170` pins the
opposite.

Fix: pass the checked stamp through `openDraftDoc` / `setSong` as an argument.
No-draft open: the music is the repo's, adopt the file's stamp (subject to
B1). Draft open: adopt nothing in `loadNotes`; the open-time check owns the
stamp. Test: repo open → edit → reload → no sheet.

### B6. C2: tombstones are frame-bound, and the plan's tombstone step is in the wrong order

A tombstone is the note's whole JSON, anchors included (`edits.js:78`).

- Plan step 3 tombstones the dropped meter at `note-editor.js:1680`, after
  `convertAnchors` (`:1679`) already rewrote its anchors. The identity no
  longer matches the file; the published meter comes back.
- Any synced note deleted after an unpublished re-bar is tombstoned in the new
  frame. `loadNotes` subtracts tombstones (`song.js:330`) before the merge
  reframes. The file is in the old frame, so the note comes back.
- A pure `shiftAnchors` must not tombstone the pickup (`rollnotes.js:1076`
  does, with the open song's key); in the merge that would write to storage
  during a load, and for a not-open song under the wrong key.

Fix:
1. Tombstone before converting (both filters).
2. Order in `loadNotes` and `annotationsFor`: subtract old-frame tombstones,
   reframe, subtract again. Or convert the stored tombstones at re-bar time.
   Pick one; the second is exact, the first can hit a different note with
   the same text at the same anchor.
3. The pure functions return what to tombstone; the editor does it.
4. Tests: re-bar, delete a synced chord, reload → gone. Add a second meter,
   reload → one meter. Delete a published meter (4/4 again), reload → equal.
   Same three for a not-open song through `annotationsFor`.

---

## HIGH

### H1. The sheet will say something untrue on most of his drafts

Since 2026-10-01 nothing adopted a v2 stamp, so every draft made by editing a
repo-opened song on a device that did not publish it is stamped 0. With the
fix, each such draft with unpublished edits gets the sheet. Wording A says
"Another device published this song after this device's copy was made". For a
0 stamp that is unknown and usually false. Tapping "Use the newer save" on a
false alarm sets his current work aside.

- Two wordings: stamp known and older → A. Stamp 0 → "This device's copy
  differs from the published one. It isn't known which is newer."
- The first button (the gold one) is Keep on both.
- Wording A also promises "Whichever you don't pick stays in File →
  Versions…". On Keep, the published save is not in Versions; once he
  publishes over it in folder mode it is gone. Either store the fetched
  published copy as a set-aside on Keep, or drop the sentence. Storing it is
  the honest one.
- Expect more than "these 2 songs". The audit decides; say the number to him
  before Step B.

### H2. An album run marks the question as answered

The album-run branch sets `d.savedStamp = repoStamp` (`song.js:424`). With
the check live, playing an album through stamps every stale dirty draft and
the sheet never shows. Fix: in an album run keep the draft and do not adopt;
the next deliberate open asks. Update the test at `:1708` and its v2 twin.

### H3. Publishing a chopped composition whole breaks its bar numbers elsewhere

Annotations are in the displayed frame; the .mid becomes the raw frame.

- Native never carves (plan section 5). Today it gets the view .mid and the
  annotations line up. After the fix it gets the whole .mid and every
  annotation sits one chop length early. "No twin" is wrong for bug 2: native
  needs the chop as a view (or the anchor offset) before a chopped
  composition is published whole. Ship together, or refuse to publish a
  chopped composition until native has it.
- `.notes.txt` whole (Q6) puts its bar numbers one chop length off the
  annotations beside it. Web sessions read both.
- Compare (`render/compare.js`) with the view against a whole published copy
  shows the hidden part as removed.

Fix: `.notes.txt` stays in the displayed frame (carved from the whole doc)
with a header line naming the chop. Add a native task. Test Compare under a
chop.

### H4. An edit before the first carve is still lost

`applyChop` on its first run rebuilds every view from `rawNotes` and
`syncRawNotes` returns early (`rollnotes.js:86`). An edit made between
`setSong` and the end of `loadNotes` (one network read; long on a slow link)
is in the first draft write and gone from the next. Plan test 6 passes and
the edit is still lost one edit later. Fix: on the uncarved run, `applyChop`
takes the view into `rawNotes` first. Test: edit before `notesReady`, let it
resolve, edit again, reopen → both edits there.

### H5. The draft's meter is not the meter the chop uses

`d.timesig` is `S.song.timesig || effTs()` (`versions.js:82`): the file's own
label. The chop's raw tick is computed under the declared meter
(`song.js:127`). `resolveForBake` and the un-shift must take the meter from
the annotation list, not `d.timesig`, or a 3/4 song with a 4/4 file label
shifts by the wrong amount. `publishSong` has the same slip today
(`publish.js:434`). Test: declared 3/4, file label 4/4, chop at bar 3.

---

## MEDIUM

- M1. `wholeTracks()` must handle `S.song.rawNotes === null` (about 40 tests
  set it) and a missing `rawNotes[ti]`.
- M2. After the fix a clean legacy chopped draft turns "edited": `pubSig` was
  signed over the view. Expected; say it in the changelog.
- M3. "Same music" must also set `d.pubSig` and `d.dirty = false` (as
  `pubCompareDraft` does, `sheets.js:409`), or the ● stays on a song that
  equals the published one.
- M4. The audit cannot be fully write-free as specified: "once per device per
  build" needs a flag. Exclude that one key from test 12. It must not call
  `lastSyncPrefer`, `draftFingerprint` or `pubCompareDraft`: all three write
  (`rollnotes.js:927`, `versions.js:355`, `sheets.js:411`).
- M5. The audit is information, not the safety net. A device with no bridge
  never reports. Step B must be safe with no report at all (it is, once B1
  through B4 are in).
- M6. `forkCurrentSong` writes the view as the copy's first draft
  (`files.js:243`, after `finalizeNotes` carved). `wholeTracks()` fixes it;
  add the assertion to the Save As test.
- M7. Download .mid (Q5): leave it as it is. It is an export, not storage,
  and on a capture the chop exists to trim what is exported.
- M8. `idbDraftGet` failing gives `d.tracks = []` (`song.js:399`). Treat an
  empty read of a `tracksRef` draft as "read failed", not as different music.
- M9. `undo-persist` is not saved while a chop is on (`:48`); plan step 7's
  reasoning is moot, the outcome is fine.
- M10. Plan C2 says the loss needs "a reload before Publish". `publishSong`
  builds the list from the file plus the local store (`publish.js:426`), not
  from memory, so a Publish with no reload also writes the old-frame anchors.
  The fix covers it; test 5 must run with no reload in between. "Lists
  published after a re-bar are already in the new frame" is not safe to
  assume.

## LOW

- `appConfirm` has one sheet; a second call orphans the first promise and the
  load never finishes (`chrome.js:248`). The sheet now shows at launch.
- Plan test 5 (album run): the stub at `:1708` answers every fetch with JSON;
  the v2 twin needs a .mid answer.
- The clean set-aside info line should name the song.

---

## Q1 through Q9

| Q | Plan default | Verdict |
|---|---|---|
| Q1 music decides | yes | Yes, with B1 (the .mid must be the one the stamp belongs to). |
| Q2 clean draft takes newer silently | yes | Yes, with B4. |
| Q3 wording | A | Change: A is untrue for 0-stamp drafts and overpromises on Keep (H1). Offer him both texts. |
| Q4 annotations kept | kept | Yes. Tombstones kept too (B6 order). |
| Q5 Download | whole | Change: leave Download as is (M7). |
| Q6 notes.txt | whole + header | Change: displayed frame + header (H3). |
| Q7 legacy un-shift | automatic | Change: only on evidence; otherwise untouched (B3). |
| Q8 cap | automatic pushes only | Change: no push evicts a safety copy; copies in IndexedDB (B4). |
| Q9 audit first | yes | Yes; it informs, it does not gate safety (M5). |

## Tests to add (beyond those named above)

- Plan test 3 must be run at 74d14768 first and fail there; put the failing
  output in the commit message. Extend it: reopen, edit, reopen → compare
  with the first view (this is the compounding loss).
- Every "nothing removed" test compares the full localStorage and the
  IndexedDB drafts store before and after, not single keys.
- Failed writes: `setItem` throwing on the draft key, on the versions key,
  and an IndexedDB put rejecting → nothing removed in each.
- Folder mode twin of tests 1 through 4 (the repo is a folder; no git behind
  it).
- A `local/` song with a chop (same `saveDraft` path).
- Browser check: add a stale-.mid case (new rollnotes, old .mid in the
  folder) → no adoption; go back to a set-aside copy → reload → still there.

## Order

1. Step A audit (read-only, M4).
2. C2 with B6.
3. Bug 2 with B3, H3, H4, H5 — and the native chop task before any chopped
   composition is published whole.
4. Bug 1 Step B with B1, B2, B4, B5, H1, H2.

Each its own commit; a real-browser edit → reload → compare before any push.
