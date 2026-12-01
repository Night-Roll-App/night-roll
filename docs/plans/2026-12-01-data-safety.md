# Data safety: "newer save exists", chopped drafts, re-barred anchors (2026-12-01)

**Rev 2** — folds in every blocker (B1–B6), every high item (H1–H5), the Q
changes and the medium items of the Fable review
(`docs/plans/2026-12-01-data-safety-review.md`). Where this text and rev 1
differ, this text wins; each change names the review item it answers.

Three open-items entries (lines 15–17): the newer-save check that never
fires, the chopped composition whose draft and .mid are the chopped VIEW,
and the pickup review's C2 follow-up (meter / chop re-expression lost on a
reload before Publish). Web, plus one native task (H3, section 5). DEPLOY
HOLD: the builder works on branch `data-safety` and does not merge or push
main until the hold lifts.

Rules this plan is held to: never delete stored song data (a past fix
wiped his notes, 6ad5eee); persistence changes ship only after a
real-browser edit → reload → compare; tests use scratch data only, never
albums/compositions; no native dialogs (appConfirm sheets only); decide,
do not park.

## 0. Build order (review "Order")

1. **Step A: the read-only audit** (section 1, "Step A"), plus the
   failing reproductions (plan §2 test 3, the bug-1 stale-draft cases)
   committed as `todo` tests that fail at the pre-fix code.
2. **C2 with B6** (section 3).
3. **Bug 2 with B3, H3, H4, H5** (section 2) — and the native chop task
   (section 5) before any chopped composition is published whole.
4. **Bug 1 Step B with B1, B2, B4, B5, H1, H2** (section 1).

Each its own commit; the vm suite green at each; a real-browser edit →
reload → compare before any push of steps 2–4. The audit informs; it does
not gate safety (M5): steps 2–4 must be safe on a device that never reports.

---

## 1. Bug 1: the "newer save exists" check never fires

### Cause

Every .rollnotes.json published since annotations v2 (2026-10-01)
carries `"stamp": <ms>`, not v1's `"saved"`. All of his published
compositions do (every albums/compositions/**/*.rollnotes.json except
KeyChangeTest-07-26). Three readers still read `saved`:

- `src/session/song.js:404` (`loadSongInner`): `repoStamp` is always 0,
  so `:406` never runs, `:408` is never true, and `:429` opens the draft.
- `src/session/song.js:329` (`loadNotes`): adopts only `typeof j.saved ===
  "number"`; never for v2.
- `src/ui/sheets.js:397` (`pubCompareDraft`): never adopts a v2 stamp.

`rollnotesStamp(text)` (src/model/rollnotes.js:915) reads both. The
tests covering the dialog use v1 fixtures (tests/night-roll.test.mjs
:1708, :2160, :11233), which is why the suite stayed green.

### What he sees today

A device holding an older draft opens it over a newer publish from
another device, silently. A Publish from that device (or Publish all,
which publishes not-open drafts) puts the old music back.

### Why it cannot simply be switched back on

The branch that would now run, `song.js:409–417`, deletes on the clean
path with no question: `ff1roll-draft-`, `ff1roll-notes-` (his
unpublished annotations), `ff1roll-ts-`, `ff1roll-edits-`, and the
IndexedDB tracks plus the saved undo history (`idbDraftDelete`,
storage.js:174). No Version is kept. "Dirty" is judged against this
device's own `pubSig`. An annotation-only publish bumps the stamp too.

### The fix (Step B)

The stamp is a prefilter. The music decides — and only music known to
belong to the stamp (B1).

1. **One stamp reader.** `repoStampOf(text)` = `rollnotesStamp`, used at
   song.js:404, song.js:329, sheets.js:397. Grep `\.saved\b` in src/
   before committing (the ask-log counters in ask/bridge.js are a
   different thing and stay).

2. **Music compare that cannot be fooled by a stale .mid (B1).**
   - The compare reads the .mid with the bust flag
     (`readData("songs", path, true)`).
   - `publishSong` writes the published .mid's signature into the
     rollnotes header: `"midSig": <hash of musicSig of the written doc>`
     (it already computes `midSig`, publish.js:461). The open-time check
     hashes the fetched .mid the same way; a mismatch counts as "read
     failed" (draft opens, nothing adopted, asked at a later open).
   - Files with no `midSig` (everything published before this ships):
     adopt only on a busted read that is not a service-worker fallback.
     sw.js marks a cache-fallback answer with header
     `X-NR-Fallback: 1`; readData surfaces it as `r.fallback`; a marked
     answer counts as "read failed". The iPad bundle's `repoCopy`
     (folder.js) likewise reports `fromCopy` when GitHub did not answer;
     that also counts as "read failed".
   - One pure function `draftVsPublished(d, pub)` → `{same, diff}`
     (notes by tick+pitch, length, velocity through `cmpDiff`,
     ppq-scaled; track count and names), factored out of
     `pubCompareDraft`, used by both.
   - An empty IndexedDB read of a `tracksRef` draft is "read failed", not
     "different music" (M8).

3. **Decision in `loadSongInner`, when `repoStamp > (d.savedStamp || 0)`:**
   - **Read failed** (offline, 404, parse error, fallback, midSig
     mismatch): the draft opens, nothing is touched or adopted, as today.
   - **Same music:** no question. `d.savedStamp = repoStamp`,
     `d.pubSig = musicSig(d)`, `d.dirty = false` (M3), open the draft,
     persist it.
   - **Different music, draft not dirty:** take the newer one without
     asking (Q2), through `setAsideDraft` (step 4) first. Take-newer opens
     the bytes the compare already fetched (`setSong(parseMidi(bytes))`),
     never a second fetch (B1). Info line names the song: "<title>: using
     the newer save from another device — this device's copy is in File →
     Versions…".
   - **Different music, draft dirty:** the sheet (appConfirm, H1 wording
     below). The first (gold) button is **Keep this device's copy**.
     - Keep: before adopting, the fetched published copy is stored as a
       set-aside ("Published copy, <date>") so the sentence "whichever you
       don't pick stays in Versions" is true (H1); then
       `d.savedStamp = repoStamp`, asked once.
     - Use the newer: through `setAsideDraft`, then open the compared
       bytes.
   - **Album run (H2):** keeps the draft, says so, and does NOT adopt the
     stamp: the next deliberate open asks. Update the test at :1708 and
     add its v2 twin (its stub must answer the .mid fetch with a .mid,
     review LOW).
   - `appConfirm` has one sheet; a second call orphans the first promise
     (chrome.js:248). The open-time check runs at launch: guard so only
     one newer-save sheet is pending; a second song open while it is up
     waits for it (review LOW).

4. **`setAsideDraft(key, d, label, repoStamp)` (B4).** Keeps, never
   removes:
   - Set-aside copies live in IndexedDB store `setaside` (one record per
     copy: `{key, at, label, repoStamp, draft (whole, tracks included),
     notes (ff1roll-notes- array), tombs}`), outside the 20-entry Versions
     list, never evicted by a push. The Versions sheet lists them (own
     group, "Set aside"). No IndexedDB (vm harness, very old browser):
     fall back to a Versions entry that no push may evict (below).
   - Every write is read back before anything is removed. If any write
     throws or the read-back differs (storage full, put rejected), nothing
     is removed: the draft opens and the info line says "a newer save
     exists — this device's copy was kept because it could not be set
     aside (storage full)".
   - Never calls `idbDraftDelete`. For an IndexedDB draft the old record is
     copied into the set-aside record, verified, and left; the live draft
     record is then overwritten by the newer music in the normal way.
   - `ff1roll-notes-<key>` and `ff1roll-tombs-<key>` stay where they are;
     loadNotes merges them onto the newer file (Q4: kept).
   - `ff1roll-edits-<key>` moves to `ff1roll-retired-edits-<key>@<ms>`
     (versions.js `retireOldOverlay`'s pattern).
   - `ff1roll-ts-<key>` may be removed (derived; setSong rewrites it).
   - Off-device backup: a backup call that takes `(key, doc, notes)`, sent
     with the draft being set aside — never `flushBackupNow`, which backs
     up the OPEN song, still the previous one inside `loadSongInner`.
   - Only after all of the above reads back is `ff1roll-draft-<key>`
     replaced.
   - **No push ever drops a safety copy (Q8 changed):** `writeVersionsRaw`
     keeps every entry marked `safety: 1` (set-asides without IndexedDB,
     "Before going back", "Before the newer save", "Saved while chopped")
     and trims only unmarked entries to 20. The AI's "Before update"
     pushes (ask/bridge.js:427) are unmarked and can no longer evict one.
   - `goBackToVersion` (sheets.js:1283), `dropLocalSong` (sheets.js:419)
     and every `pushVersion` caller use the resolved doc (tracks from
     IndexedDB included), via `pushVersionDoc(key, label, doc)`, and can
     restore from a set-aside record. Today a "Before going back" of an
     IndexedDB draft is an empty stub and `dropLocalSong` then deletes the
     tracks — fixed by the same change.
   - Going back to a set-aside copy stamps the restored draft with the
     `repoStamp` it was set aside against, so the next open's check does
     not undo the restore.

5. **Stamp adoption in `loadNotes` (B5, replaces rev 1's `checkedStamp`).**
   The checked stamp travels as an argument: `openDraftDoc(d, key,
   {checked})` → `setSong` → `S.song.checkedStamp`.
   - No-draft open (the song came from the repo): the music is the repo's;
     `loadNotes` adopts the file's stamp (subject to B1: only when the .mid
     read was busted, not a fallback, and matches `midSig` when present).
   - Draft open: `loadNotes` adopts nothing; the open-time check owns the
     stamp.
   - Test: repo open → edit → reload → no sheet (the :2160 test pins it).

6. **Publish is guarded (B2).** In `publishSong`, before writing a .mid:
   read the repo stamp (busted). When it is newer than the draft's
   `savedStamp` and `draftVsPublished` says the music differs, refuse that
   song: "a newer save exists — open the song first". Publish all: that
   row fails, the others go on. A read failure refuses too (offline
   publish cannot happen anyway). Test the open and the not-open case.

7. `draftFingerprint` (versions.js:313) starts running for real once
   repoStamp is non-zero. It adopts only on identical music (existing
   contract); it reads the .mid with the bust flag and the B1 checks.

### Sheet wording (Q3 changed, H1)

Two texts; the code picks by the draft's stamp. Buttons on both: gold
**Keep this device's copy**, then **Use the newer save**.

- Stamp known and older: title "NEWER SAVE EXISTS", text "Another device
  published this song after this device's copy was made. Whichever you
  don't pick stays in File → Versions…".
- Stamp 0 (most of his drafts: nothing adopted a v2 stamp since
  2026-10-01): title "TWO COPIES DIFFER", text "This device's copy differs
  from the published one. It isn't known which is newer. Whichever you
  don't pick stays in File → Versions…".

Default as above; offered to him with the audit's count before Step B.

### Existing drafts on his devices, first open after Step B

| draft state | first open |
|---|---|
| music equals the published .mid (verified read) | no question; stamp adopted; ● cleared |
| not dirty, music differs | newer music opens; his copy set aside; his unpublished annotations kept and shown |
| dirty, music differs, stamp older | NEWER SAVE sheet, once; either answer keeps both copies |
| dirty, music differs, stamp 0 | TWO COPIES DIFFER sheet, once; same |
| this device published last | stamps equal; nothing happens |
| offline / stale .mid / fallback | draft opens; asked at a later verified open |

Nothing is deleted in any row. Expect more than a couple of sheets (H1):
every dirty, stamp-0 draft of a published song asks once. The main session
tells him the number from the audit before Step B ships.

### Step A: the read-only audit (ships first)

`newerSaveAudit()` (src/session/save-audit.js), reached from Settings →
Other → **Check saved copies**. For every draft key on the device it
reports:

- the draft's `savedStamp`, dirty flag, `whole` marker, note count, where
  its notes live (localStorage / IndexedDB / local song);
- the published stamp (busted read, `rollnotesStamp`: v1 and v2) and
  whether a publish bridge (`ff1roll-lastsync-`) is pending;
- music: same / differs (+added −removed ~changed) / no published copy /
  read failed, and where the .mid came from (network, folder, app copy);
- chop: the active start/end chop of the merged list (file minus
  tombstones, then local additions; meter from the list, H5) in raw ticks;
- chop evidence (B3): whole (marked) / whole (a note past the chop's
  length) / whole (equals the published copy) / VIEW (equals the published
  copy's carve) / unknown — never a guess from the missing marker;
- what Step B would do at the next open (the table above's rows).

It writes nothing (M4): it never calls `lastSyncPrefer`,
`draftFingerprint`, `pubCompareDraft` or `annotationsFor`, which write.
No automatic bridge post (rev 1's "once per device per build" would need a
stored flag): the table goes to Messages as [debug] lines and to the
clipboard; he pastes it to the AI panel on each device, or the main
session runs it in Brave on the Mac. In the iPad app's bundle, a busted
read refreshes the app's copy of the PUBLISHED file (`repoCopy`), never a
draft — the one store it can touch, and not song data.

### Tests (vm, scratch keys `albums/t/ds-*.mid`, fetch stubbed)

1. v2 file, clean draft `savedStamp S1 < S2`, published .mid differs →
   the repo music opens (exactly the compared bytes); `appConfirm` not
   called; `ff1roll-notes-<key>` byte-identical; a set-aside holds the old
   draft's tracks.
2. Same, dirty → the sheet once (NEWER SAVE text); Keep → draft opens,
   persisted `savedStamp === S2`, the published copy is set aside; second
   `loadSongInner` → no sheet.
3. Same, Use newer → test 1's assertions.
4. Dirty draft, stamp 0, music differs → TWO COPIES DIFFER text; gold
   button is Keep.
5. Dirty draft, newer stamp, identical .mid → no question, stamp adopted,
   `dirty false`, `pubSig` set.
6. **Stale .mid (B1):** new stamp + old .mid (midSig mismatch, and the
   no-midSig fallback-marked case) → nothing adopted, draft opens, store
   unchanged.
7. Album run → no question, draft kept, stamp NOT adopted (H2); v2 twin of
   :1708 with a .mid answer.
8. IndexedDB draft take-newer → the set-aside has tracks; the old record
   read back; no `idbDraftDelete`.
9. Failed writes: `setItem` throwing on the draft key, on the versions key,
   and an IndexedDB put rejecting → nothing removed in each.
10. 25 pushes (AI "Before update") after a set-aside → the copy is still
    there.
11. Go back to a clean set-aside copy → reload → still there (stamp).
12. Set-aside of an IndexedDB draft → go back → notes are back.
13. Fetch throws → draft opens, store unchanged.
14. `loadNotes`: repo open → edit → reload → no sheet (B5); draft open →
    loadNotes adopts nothing.
15. `pubCompareDraft` with a v2 file adopts the stamp on a verified match.
16. Publish guard (B2): open song and not-open song (Publish all) with a
    newer differing publish → refused with the line; others publish.
17. `newerSaveAudit()` writes nothing (full localStorage snapshot before
    and after: equal) and classifies each row (built in Step A).
18. v1 `{saved: …}` files still drive every branch.
19. Folder-mode twins of tests 1 through 4 (the repo is a folder).

Every "nothing removed" test compares the full localStorage and the
IndexedDB drafts store before and after, not single keys.

Run: `node tools/run-tests.mjs night-roll data-safety` (check "ℹ pass
N"), never a bare `node --test`.

---

## 2. Bug 2: a chopped composition's draft and .mid are the view

### Cause

With a `chop:` annotation, `S.song.tracks[].notes` is the carved view
(applyChop, rollnotes.js:21–48); the whole song is `S.song.rawNotes`.

- `draftDoc` (versions.js:84) stores `draftTracks(S.song.tracks)`: the
  view. `saveDraft` runs on every edit.
- Publish: `publishSong` (src/sync/publish.js:414) calls
  `saveDraft(false)` (:423), reads the draft back and writes
  `writeMidi(doc)` (:464): the view.
- `filesMirror` (versions.js:265): the view, beside a rollnotes that still
  holds the chop.
- `forkCurrentSong` writes the view as the copy's first draft
  (files.js:243, after `finalizeNotes` carved) (M6).
- Download .mid (chrome.js:2484): `writeMidi(S.song)` — left as is (M7).

Reopen: `openDraftDoc` → `setSong` copies the draft's tracks into
`rawNotes` (song.js:480); `finalizeNotes` carves again from the raw
position (:125–135). Verified at origin/main 690e70c4 (the code of
74d14768; the commits between are docs only) by the reproduction test
`tests/data-safety.test.mjs` "bug 2 (plan §2 test 3)": 8 bars, chop start
bar 3, end bar 7, one velocity edit → view bars 3 through 6; after ONE
reopen the view is bars 5 through 6 and the edited bar-4 note is gone from
the screen; the next edit writes that into the draft. The draft never held
bars 1, 2, 7, 8 at all.

His repo has no composition with a chop (two captures have one:
`albums/snes/final-fantasy-4/fight-1`, `red-wings`; `saveDraft` skips
captures). Exposure is local drafts with unpublished chops.

### The fix

A composition's draft, Files mirror, Save As copy and published .mid come
from rawNotes after syncRawNotes; chop stays a view.

1. `wholeTracks()` in model/versions.js: when a chop is active
   (`S.appliedChop !== null && (S.chopS || S.chopE !== null)`),
   `syncRawNotes()` and return the tracks with `rawNotes[ti]` as notes
   (minus `gone`, p from rawNotes as files.js:214 does); otherwise
   `S.song.tracks`. Handles `S.song.rawNotes === null` (about 40 tests set
   it) and a missing `rawNotes[ti]` by using that track's view (M1).
2. **The uncarved window (H4).** On its first run (`appliedChop ===
   null`), `applyChop` takes the view into `rawNotes` first (the view IS
   the whole song there, and an edit made before loadNotes finished exists
   only there). Then `wholeTracks()` needs no special case. Test: edit
   before `notesReady`, let it resolve, edit again, reopen → both edits.
3. `draftDoc` stores `draftTracks(wholeTracks())` and marks `whole: 1`.
   `pushVersion`/`pushVersionDoc` mark Versions the same way.
4. `filesMirror` and `forkCurrentSong` write from `wholeTracks()`. Download
   .mid unchanged (Q5 changed, M7).
5. **Publish bakes in the right frame (H5).** One helper
   `resolveForBake(notes, d, list)`: meter from the annotation list's
   declared `timesig:` (not `d.timesig`, the file's own label), pickup from
   `declaredPickupOf(list)`, chop start = the list's `chop: start` at its
   raw tick under that meter; directive ticks = display + chopS. Used by
   `publishSong` (:435, which also has the `d.timesig` slip today) and
   `draftFingerprint` (versions.js:343). Test: declared 3/4, file label
   4/4, chop at bar 3.
6. **Legacy drafts (no `whole` marker) under an active chop — evidence only
   (B3, Q7 changed).** On open (`openDraftDoc`), on `goBackToVersion`, and
   in `publishSong` for a not-open song:
   - whole if an end chop exists and a note starts at or past
     (end − start), or if the draft equals the published .mid;
   - view if the draft equals the published .mid's carve;
   - otherwise unknown.
   View → push a safety Version "Saved while chopped (older build)"
   holding the legacy draft verbatim, un-shift every note by chopS (raw
   tick under the list's meter, H5), mark `whole: 1`, write back, info line
   says so. Whole → just add the marker. Unknown → change nothing, open as
   today, keep a safety Version, info line: "this song was saved while
   chopped by an older version; it was left as it is — check it, and File
   → Versions… has the copy". Publish all refuses a not-open legacy
   chopped draft whose evidence is view or unknown: "open it once first".
   A draft already carved twice cannot be repaired from itself; older
   Versions, bridge backups and the published copy hold what was there.
7. **notes.txt (Q6 changed, H3):** stays in the DISPLAYED frame (carved
   from the whole doc) so its bar numbers match the annotations beside it,
   with a header line naming the chop ("chop: bars 3 through 6 shown;
   the .mid holds the whole song").
8. **Compare under a chop (H3):** `cmpShow` carves the whole published
   copy with the same chop before diffing, so the hidden part is not
   "removed". Test it.
9. `undo-persist` is not saved while a chop is on (`:48`); no change (M9).
10. Changelog (M2): "a song saved while chopped may show as edited once
    after this update — its published copy was only the chopped part".

### Existing drafts at first open

| draft | first open |
|---|---|
| no chop on the song | marker added, nothing else |
| chop, legacy, evidence whole | marker added |
| chop, legacy, evidence view | safety Version kept verbatim, then un-shifted (he sees the same view) |
| chop, legacy, evidence unknown | untouched, safety Version, info line (today's behaviour) |
| chop, `whole: 1` | opens as raw, carved once |

### Tests (vm, scratch composition built in-test)

1. 8 bars, chop start bar 3, end bar 7: `saveDraft()` → stored tracks
   equal rawNotes, `whole: 1`.
2. Move a view note → the draft holds it at view tick + chopS.
3. **Reproduction (in `tests/data-safety.test.mjs`, `todo` until the
   fix):** reopen, edit, reopen → the view equals the first view each
   time; with the chop removed all eight bars are back.
4. `publishSong` with the writes captured → the .mid parses to the raw
   notes; a `tempo: 90` at view bar 2 is baked at raw bar 4; with a
   one-beat pickup, at the pickup-framed tick; declared 3/4 over a 4/4
   file label (H5).
5. Legacy view draft (end chop, published copy whose carve it equals) →
   safety Version verbatim; reopened view equals the legacy view; second
   open does nothing more.
6. Legacy whole draft + chop added later (no edit since) → not shifted
   (B3).
7. Restored pre-chop Version (`goBackToVersion`) under a chop → not
   shifted (B3).
8. Legacy draft, no published copy, no end-chop evidence → untouched,
   info line, safety Version.
9. Edit before `notesReady`, resolve, edit again, reopen → both edits
   (H4).
10. `filesMirror` with a folder stub writes the raw .mid; notes.txt in the
    displayed frame with the chop header.
11. Publish all with a not-open legacy chopped draft (view/unknown) →
    refused with the line; others publish.
12. Save As under a chop: the copy's first draft is whole (M6; extends the
    existing test).
13. Compare under a chop: the hidden bars are not "removed".
14. A `local/` song with a chop: same `saveDraft` path.

---

## 3. Pickup review C2 follow-up: meter / chop re-expression lost on reload

### Cause

A meter change (`convertAnchors`, rollnotes.js:1087), a start-chop add or
remove (`shiftAnchors`, :1071) rewrite every synced annotation's anchors in
memory only. `saveLocalNotes` (edits.js:88) stores only `added` notes. On a
reload loadNotes reads the published file in the OLD frame and the synced
annotations sit where the old frame put them. `mergeLocalAdditions`
(rollnotes.js:846) reframes only for the pickup. `publishSong` builds the
list from the file plus the local store (publish.js:426), not from memory,
so a Publish with NO reload also writes the old-frame anchors (M10). Lists
published after a re-bar are not safe to assume correct.

Tombstone holes:
- A new meter or chop saved while a published one exists is filtered out of
  memory without a tombstone (note-editor.js:1680, :1707).
- A tombstone is the note's whole JSON, anchors included (edits.js:78).
  Any synced note deleted after an unpublished re-bar is tombstoned in the
  NEW frame; loadNotes subtracts tombstones (song.js:330) before any
  reframe; the file is in the old frame, so the note comes back (B6).

### The fix

1. `convertAnchors` and `shiftAnchors` become pure over a list with their
   frame passed in, as `reframeAnchors`/`remapAnchors` are
   (rollnotes.js:1030–1060). They RETURN what should be tombstoned; the
   editor tombstones it (B6.3). A pure function never writes storage (the
   pickup tombstone at :1076 moves to the caller, with the open song's key).
2. **Tombstones always name the note in the FILE's frame (B6.2, the
   exact option).** A tombstone made before any unpublished re-bar already
   does. A tombstone made AFTER one (the note in memory is in the new
   frame) is converted back to the file's frame through the inverse of the
   pending conversion (the same pure functions, file frame as target)
   before it is stored. The merge then subtracts tombstones against the
   file as read, and reframes after. Chosen over "subtract, reframe,
   subtract again", which can hit a different note with the same text at
   the same anchor.
3. **Tombstone before converting (B6.1):** both filters
   (note-editor.js:1680, :1707) tombstone the published entry they drop
   BEFORE `convertAnchors` (:1679) rewrites its anchors.
4. `mergeLocalAdditions(notes, key, fileFrame)`: the caller reads the
   FILE's frame before tombstones (meter, start chop, pickup). Target
   frame: the local store's directive when it has one, else what survives
   tombstones, else neutral (4/4 — deleting a meter converts back to 4/4,
   note-editor.js:1784 — no chop, no pickup). When they differ, the
   published layer goes through the pure functions in finalizeNotes' C9
   order (pickup, meter, chop) BEFORE the `(b1, q1, text)` dedup. A local
   meter / chop directive replaces the published one of the same kind.
   Order in `loadNotes` and `annotationsFor`: subtract (file-frame)
   tombstones, then reframe, then merge.
5. Clamp parity: `shiftAnchors` clamps at tick 0; the merge uses the same
   function, so the reloaded list equals memory.

Nothing new is stored besides the frame-correct tombstones.

### Tests (vm, scratch list)

1. Published chords at [2,1], [4,3] in 4/4; re-bar to 3/4, reload with the
   OLD file → anchors equal the pre-reload list, one meter.
2. Start chop added on a synced list, reload → equal.
3. A published start chop deleted (tombstoned), reload → equal.
4. Pickup + meter + chop combined, reload → equal.
5. `annotationsFor` → publish → reload with the new file → identical; run
   once WITH NO reload in between (M10).
6. A second meter added while a published one exists → reload: one meter,
   the local one.
7. Re-bar, delete a synced chord, reload → gone (B6).
8. Delete a published meter (4/4 again), reload → equal (B6).
9. Tests 6–8 again for a NOT-open song through `annotationsFor`.

---

## 4. Browser check (Brave, before any push; folder mode, scratch folder)

Scratch only: Settings → Data locations → a folder in the session
scratchpad (`nr-ds-scratch/`), a new composition "ds-scratch" in it.
Snapshot every pref and key touched first; restore and disconnect after
(browser verify leaves no trace); audio muted. Dump with a javascript_tool
snippet: notes per track `[t, d, p, v]`, `S.rollnotes` `[b1, q1, text]`,
the draft key.

Step A (audit): seed scratch drafts, snapshot ALL localStorage and the
IndexedDB `drafts` store, run Check saved copies, snapshot again → equal
(the usage counter `nr.usage` is a UI click counter and is excluded from
the comparison when the button itself is clicked).

Bug 1 (Step B):
1. Publish ds-scratch (stamp S1). Edit one note, add one annotation.
2. "Other device": write into the folder a .mid with one extra note and a
   rollnotes with a newer stamp and its `midSig`.
3. Reload → the sheet (gold Keep). Keep → his edit and annotation shown;
   Versions lists the published copy set aside. Reload → no sheet.
4. Repeat 2; reload; Use the newer → the other note shown, his annotation
   still shown, Versions lists "Before the newer save"; Go back → his edit
   is back. Reload → still there.
5. Publish (clean draft); write a different .mid + newer stamp → reload →
   no sheet, newer music, set-aside present.
6. Only a newer rollnotes (same .mid) → reload → no sheet.
7. **Stale .mid (B1):** newer rollnotes whose `midSig` names a .mid that
   is not in the folder (old .mid kept) → reload → no adoption, draft
   opens, store unchanged.
8. Publish guard (B2): a newer differing publish in the folder, Publish
   from the stale device → refused with the line.

Bug 2:
1. ds-scratch, notes in bars 1 through 8; chop start bar 3, end bar 7;
   move a note in view bar 2; dump view and rawNotes.
2. Reload → view equals the dump. Delete the start chop → bars 1 and 2
   back with their notes.
3. Re-add the chop, `tempo: 90` at view bar 2, Publish → parse the
   folder's .mid: all raw notes; tempo at raw bar 4; notes.txt in the
   displayed frame with the chop header.
4. Legacy repair: a view-shaped draft without `whole` under a second
   scratch key with an end chop → opens with the same view; Versions has
   "Saved while chopped (older build)". A whole legacy draft + chop → not
   shifted.

C2:
1. Published ds-scratch, chords at bars 2 and 4. Re-bar to 3/4, do not
   publish, dump; reload; dump → equal, one meter.
2. Same with a start chop added, a published chop deleted, and a synced
   chord deleted after the re-bar.

Then the vm suite; the smoke run only if he is not using the machine; the
full Playwright suite in CI after the push.

---

## 5. Native (night-roll-ipad)

- **Bug 1: no twin.** Native decides "newer save" by sha
  (`LibraryOps.newerSave`, LibraryOps.swift:120–123), asks with the same
  NEWER SAVE confirm (:28–31) for a dirty copy, and RETIRES the folder to
  `Documents/Retired` (never deletes). Divergence to note in NIGHT-ROLL.md:
  native also asks when only the site's annotations changed (its copy holds
  its whole annotation list); the web's draft holds music only.
- **Bug 2: a native task is required (H3).** Native never carves. Today it
  gets a chopped composition as the view .mid and the annotations line up.
  After web step 3 the .mid is whole, and every annotation would sit one
  chop length early. Native task (night-roll-ipad, before web publishes a
  chopped composition whole): honour `chop: start/end` as a view (or offset
  every anchor by the chop start) when opening a published song. Until it
  ships, web `publishSong` refuses to publish a composition with an active
  chop: "remove the chop to publish, or wait for the iPad update" — the
  refusal lifts in the commit that follows the native release.
- **C2: no twin.** Native stores the whole annotation list
  (`draft.rollnotes.json`; overlays three-way merged by
  OverlayMerge.swift:113–154), so a re-expressed list survives a reload.
  Add one native test pinning it (re-bar on an overlay song, reload,
  anchors equal).
- Shared fixture: `midSig` in the rollnotes header is read-only for native
  (it ignores unknown header fields; confirm in `RollnotesFile` decoding
  and add one fixture with the field).

---

## 6. Shipping checklist items

- Help sheet (help/help.html, File / Versions…): the newer-save sheet and
  its two texts, set-aside copies in Versions, "chop is a view — Publish
  sends the whole song"; Settings → Other → Check saved copies (Step A);
  `node tools/build_help.mjs`; FEATURES drift keywords ("Check saved
  copies" with Step A; "Before the newer save", "chop is a view" with
  their steps).
- Ask action: not applicable (an open-time check, a save format, and a
  read-only diagnostic for chasing problems with Claude; no new song
  action). Say so in each commit message.
- NIGHT-ROLL.md: Save model section (the check, `midSig`, `setAsideDraft`,
  set-aside store, safety Versions, `whole: 1`, the audit), .rollnotes
  section (stamp is the only field written; `saved` read for v1 only;
  `midSig`).
- CHANGELOG.md Unreleased lines per step (M2's line with bug 2).
- open-items: close lines 15–17 and the :104 / :119 entries when shipped;
  add the native chop task.

---

## 7. Risks

- One busted .mid fetch per draft open, only when the repo stamp is newer
  than the draft's; offline it fails open (draft wins).
- A newer publish that changed only controllers (bends, pan) or an
  instrument is "same music" to `cmpDiff`. Accepted; widening is a later
  item.
- Local unpublished annotations merged onto a newer publish that itself
  re-barred land in the old frame. The info line names it when the newer
  file's meter / chop / pickup differs from the draft's.
- Legacy chopped drafts with no evidence stay as they are (today's
  behaviour) and are named by the audit; the main session checks each by
  Compare before Step B / bug 2 ship.
- `syncRawNotes` on every `saveDraft` costs one pass while a chop is
  active (`prof("saveDraft")` under ?perf=1).
- Set-aside records grow IndexedDB, never localStorage; they are listed in
  Versions and removed only by his own ✕ there (two-tap), never by code.
- The clamp in `shiftAnchors` makes chop + meter not commute at tick 0;
  the merge replays the same functions, so reload equals memory.

---

## 8. QUESTIONS (each with the default the builder uses)

Q1. Music decides, the stamp only a prefilter, and only music verified to
    belong to the stamp (B1)? Default: yes.
Q2. A clean draft whose music differs from a newer publish: take the
    newer one without asking (old copy set aside, info line names the
    song)? Default: yes.
Q3. Sheet wording: two texts by stamp (NEWER SAVE EXISTS / TWO COPIES
    DIFFER), gold Keep first, Keep also sets aside the published copy.
    Default: as written in section 1; offered to him with the audit count.
Q4. Unpublished annotations and tombstones when the newer save is taken:
    kept and merged. Default: kept.
Q5. Download .mid under a chop: unchanged (an export, not storage).
    Default: unchanged.
Q6. notes.txt under a chop: displayed frame + a header line naming the
    chop. Default: that.
Q7. Legacy chopped drafts: un-shift only on evidence (view), marker only
    when whole, otherwise untouched with a safety Version. Default: that.
Q8. No push evicts a safety copy; set-asides live in IndexedDB. Default:
    yes.
Q9. Audit first, informational, no automatic bridge post (copy + debug
    lines). Default: yes.
Q10. Chopped compositions refuse to publish until native honours the chop
    (H3). Default: refuse, with the line in section 5.

---

## Resume here (2026-12-01, written before a Mac reboot)

Branch `data-safety`, worktree `/Users/joshuacough/work/night-roll/data-safety`.
DEPLOY HOLD: push the branch only, never main.

Done:
- Step 1 (Step A audit + failing reproductions): 9ec8d90a.
- Step 2 (C2 with B6): b71b5534.

In progress: step 3 (bug 2 with B3, H3, H4, H5, Q5, Q8, Q10). Core code is
in WIP commit 7b4bdf23 (wholeTracks/whole: 1, H4 in applyChop, H5 in
resolveForBake, legacyChopRepair in save-audit.js called from
loadSongInner/openDraft, Q8 writeVersionsRaw + pushVersionDoc, Q10
nativeHonoursChop()/chopPublishCheck in publish.js, H3 notes.txt header +
cmpEnter carve). data-safety tests green incl. the bug-2 reproduction; the
night-roll file had 1 failure (chop test setup) fixed in that commit; the
FULL suite has not been confirmed green since — rerun it first. Remaining:
plan §2 tests 1-14, help/CHANGELOG/NIGHT-ROLL.md, browser check, the native
doc night-roll-ipad docs/plans/2026-12-01-chop-as-view.md (publish.js names it).

What's left for step 3 (the design read so far):
- H4: `applyChop` (src/model/rollnotes.js:22): when `S.appliedChop === null`
  (the uncarved run), rebuild `S.song.rawNotes` from the view first
  (`rawTwin(n, n.t, n.d, tr)`): the view IS the whole song there.
- `wholeTracks()` in src/model/versions.js: chop active → `syncRawNotes()`,
  tracks with `rawNotes[ti]` (minus gone) as notes; M1 null-safe.
  `draftDoc` uses it and marks `whole: 1`; `pushVersion` marks it too.
  `filesMirror` (versions.js:259) and `forkCurrentSong` (src/session/files.js
  ~199-214, already reads rawNotes) write from it. Download .mid unchanged (Q5).
- H5: `resolveForBake` already exists (rollnotes.js; added in step 2). Under
  a chop, directive ticks must be display + chopS (raw tick under the
  list's declared meter); publishSong (src/sync/publish.js:415) and
  `draftFingerprint` (versions.js:313) both use it.
- B3 legacy drafts: reuse `auditChopEvidence` / `auditChop` /
  `auditCarve` in src/session/save-audit.js (already evidence-only). Apply
  in `openDraftDoc` (src/session/song.js:530), `goBackToVersion`
  (src/ui/sheets.js ~1283) and publishSong for a not-open song. View →
  safety Version "Saved while chopped (older build)" verbatim, un-shift by
  chopS, mark whole; whole → marker only; unknown → untouched + safety
  Version + info line.
- Q8: `writeVersionsRaw` (versions.js:110) keeps every `safety: 1` entry and
  trims only unmarked ones to 20.
- H3: notes.txt stays in the displayed frame with a chop header line;
  Compare (src/render/compare.js; chrome.js:1383 currently refuses under a
  chop) carves the published copy first. Q10: publishSong refuses a
  composition with an active chop ("remove the chop to publish, or wait for
  the iPad update"); also refuses a not-open legacy chopped draft whose
  evidence is view/unknown ("open it once first").
- Native chop task: a short plan section in night-roll-ipad docs (do not
  build).
- Tests: remove `todo` from the bug-2 reproduction in
  tests/data-safety.test.mjs once it passes; add plan §2 tests 1-14
  (scratch keys only). Run `env -C <worktree> node tools/run-tests.mjs
  data-safety night-roll`; check "ℹ pass N". Then `node tools/split/check.mjs`.
- CHANGELOG (M2 line), NIGHT-ROLL.md save-model notes, browser check in
  Brave on 127.0.0.1 (scratch chopped composition; restore the origin
  exactly afterwards).

Gotchas:
- The plan/review live on main only until this commit; when merging main,
  an add/add on these two files differs only in this appended section.
- finalizeNotes (song.js:108) already computes the chop's raw tick under
  the declared meter (barTicks after S.declaredTs is set): H5 there is fine.
- `syncRawNotes` returns early while `appliedChop === null`; that is H4's gap.

### Update: step 3 done (bug 2)

Supersedes the "In progress / What's left" lists above for step 3.

- Code 7b4bdf23; tests 6bc99c24; help/CHANGELOG/NIGHT-ROLL.md 178fcd09;
  main's a1d0e6c9 cherry-picked as 1a487b02 (store-guard wording).
- Native task: night-roll-ipad docs/plans/2026-12-01-chop-as-view.md
  (committed on its master, not pushed). When it ships, flip
  `nativeHonoursChop()` (src/sync/publish.js) and drop "or wait for the
  iPad update" from help's Chop entry.
- Browser (Brave, 127.0.0.1, scratch local/untitled-1 + albums/t/ds-scratch):
  chop bars 3–7, edit, page reload ×2 and an in-app reopen with a second
  edit → the view equal each time; chop removed → all eight bars with both
  edits; Save As copy whole; Publish refused with the Q10 line. Origin
  restored to its empty baseline.
- Boot watchdog note: "didn't finish starting" is intermittent (2 of ~7
  loads, on / and /index.html alike), not tied to the URL. In the stalled
  load every module had been fetched (200) with no console error, but
  src/main.js had not executed; a dynamic import("/src/main.js") then ran
  it and the app booted. Not caused by this change (before boot()); not
  fixed here.

Next: step 4 (bug 1 Step B) — not started.
