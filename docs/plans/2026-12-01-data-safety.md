# Data safety: "newer save exists", chopped drafts, re-barred anchors (2026-12-01)

Build plan, no code yet. Three open-items entries (lines 15–17): the
newer-save check that never fires, the chopped composition whose draft
and .mid are the chopped VIEW, and the pickup review's C2 follow-up
(meter / chop re-expression lost on a reload before Publish). Web only;
native has no twin of any of the three (section 5). DEPLOY HOLD: the
builder commits on main and does not push until the hold lifts.

Rules this plan is held to: never delete stored song data (a past fix
wiped his notes, 6ad5eee); persistence changes ship only after a
real-browser edit → reload → compare; tests use scratch data only, never
albums/compositions; no native dialogs (appConfirm sheets only); decide,
do not park.

---

## 1. Bug 1: the "newer save exists" check never fires

### Cause

Every .rollnotes.json published since annotations v2 (2026-10-01)
carries `"stamp": <ms>`, not v1's `"saved"`. All of his published
compositions do (checked: every albums/compositions/**/*.rollnotes.json
except KeyChangeTest has `stamp`). Three readers still read `saved`:

- `src/session/song.js:404` (`loadSongInner`):
  `repoStamp = (JSON.parse(await r.text()).saved || 0)` → always 0.
  So `:406` (unstamped-draft adoption) never runs, `:408`
  `repoStamp > d.savedStamp` is never true, and `:429` opens the draft.
- `src/session/song.js:329` (`loadNotes`): adopts the file's stamp into
  `S.song.savedStamp` only when `typeof j.saved === "number"`; never for
  v2.
- `src/ui/sheets.js:397` (`pubCompareDraft`): an unstamped draft whose
  music matches the published copy never adopts the repo stamp.

`rollnotesStamp(text)` (src/model/rollnotes.js:915) already reads both
fields. The tests that cover the dialog use v1 fixtures
(tests/night-roll.test.mjs:1708, :2160, :11233: `{saved: …}`), which is
why the suite stayed green.

### What he sees today

A device holding an older draft of a song opens that draft over a newer
publish from another device, silently. He hears and edits the old
music; a Publish from that device would put the old music back over
the newer one. Nothing tells him.

### Why it cannot simply be switched back on

The branch that would now run, `song.js:409–417`, deletes on the
"clean draft" path with no question: `ff1roll-draft-`, **`ff1roll-notes-`
(his unpublished annotations)**, `ff1roll-ts-`, `ff1roll-edits-`, and the
IndexedDB tracks (`idbDraftDelete(path)` :416). No Version is kept. On
the dirty path the same deletion follows one tap. Two more traps:

- "Dirty" is judged against this device's own `pubSig`. A draft that
  last matched an OLD publish counts as clean, so the silent branch
  would throw away a copy that differs from the newer publish.
- An annotation-only publish from another device bumps the stamp. The
  draft holds music only (annotations always load as repo file + local
  additions), so nothing of the newer publish is masked, but the stamp
  check alone would still ask.

### The fix

The stamp becomes a prefilter. The music decides.

1. One helper `repoStampOf(path)` → `rollnotesStamp(text)` of the repo
   file (through `lastSyncPrefer`, like `loadNotes`). Used at
   song.js:404, song.js:329, sheets.js:397. No other reader of `.saved`
   on a rollnotes file remains (grep `\.saved\b` in src/ before
   committing; the ask-log `saved` counters in ask/bridge.js are a
   different thing and stay).
2. In `loadSongInner`, when `repoStamp > (d.savedStamp || 0)`: read the
   published .mid and compare it with the draft the way
   `pubCompareDraft` does (notes by tick+pitch, length, velocity through
   `cmpDiff`, ppq-scaled), plus track count and names. Factor that
   comparison out of `pubCompareDraft` into one pure function both use
   (`draftVsPublished(d, pub)` → `{same, diff}`).
   - **Same music** (annotation-only publish, or both devices ended up
     at the same notes): no question. `d.savedStamp = repoStamp`, open
     the draft, persist it (the existing `saveDraft()` at :427 for
     compositions; `draftWrite` otherwise).
   - **Different music, draft not dirty** (this device has no music
     edits; the other device changed the music): take the newer one
     without asking, but through `setAsideDraft` (step 3) first, and say
     so on the info line: "using the newer save from another device —
     this device's copy is in File → Versions…".
   - **Different music, draft dirty**: the sheet (appConfirm, same call
     as today, new wording, section 1 QUESTIONS Q3). "Keep" behaves as
     today (`d.savedStamp = repoStamp`, asked once). "Use the newer" goes
     through `setAsideDraft`.
   - **Album run**: unchanged: keeps the draft, says so.
   - **Read fails** (offline, 404, parse error): the draft opens,
     nothing is touched, as today.
3. `setAsideDraft(path, d, label)` replaces the deleting loop at
   :414–416. It keeps, never removes:
   - pushes a Version labelled "Before the newer save" holding the WHOLE
     draft `d` (tracks included: `d` is already resolved through
     IndexedDB at :399–402). `pushVersion` today snapshots the raw
     localStorage string, which for a `tracksRef` draft is a stub
     without notes; then `idbDraftDelete` removes the notes. Add
     `pushVersionDoc(key, label, doc)` that takes the resolved doc.
   - for an IndexedDB draft (`draftInIdb(path)`: captures, imports,
     console albums): the tracks move to an IndexedDB record
     `retired/<path>@<ms>` and the Version holds `tracksRef` + that key,
     so a large capture never has to fit in localStorage.
   - `ff1roll-notes-<path>` (unpublished annotations) and
     `ff1roll-tombs-<path>` stay where they are; loadNotes merges them
     onto the newer file exactly as it merges them onto any file.
   - `ff1roll-edits-<path>` moves to `ff1roll-retired-edits-<path>@<ms>`
     (the existing retire pattern, versions.js `retireOldOverlay`).
   - `ff1roll-ts-<path>` may be removed (derived; setSong rewrites it).
   - flushes an off-device backup of the old draft (`flushBackupNow`,
     only when the bridge is reachable, as today).
   - only after every write above reads back does it remove
     `ff1roll-draft-<path>`. If any write throws (storage full), nothing
     is removed: the draft opens and the info line says "a newer save
     exists — this device's copy was kept because it could not be set
     aside (storage full)".
   - an automatic Version never evicts an older one: when the list is
     at its 20 cap, the evicted entry moves to
     `ff1roll-retired-versions-<path>@<ms>` instead of being dropped.
4. `loadNotes`' adoption (song.js:323–329) reads `rollnotesStamp`, but
   only adopts a stamp the open-time check has already seen: record
   `S.song.checkedStamp = repoStamp` in `loadSongInner`; `loadNotes`
   adopts `min(fileStamp, checkedStamp)` when larger than
   `S.song.savedStamp`. Otherwise a check that failed offline at open
   would be silently answered by a later successful read in loadNotes.
5. `draftFingerprint` (versions.js:313) starts running for real once
   repoStamp is non-zero. It only adopts on identical music (its
   existing contract); no change, but the tests below exercise it.

### Existing drafts on his devices, first open after the fix

Every draft on a device that has not itself published that song since
2026-10-01 has `savedStamp` older than the repo stamp (or 0). Each one
hits the check once, at its first open:

| draft state | first open after the fix |
|---|---|
| music equals the published .mid | no question; stamp adopted; never asked again |
| unstamped (0), music equals published | same (draftFingerprint / the music compare) |
| not dirty, music differs | newer music opens; his copy in Versions ("Before the newer save"); unpublished annotations kept and shown |
| dirty, music differs | the sheet, once; either answer keeps both copies |
| this device published last | stamps equal; nothing happens |
| offline at open | draft opens; asked at the next online open |

Nothing is deleted in any row. To know which rows are live before the
behaviour changes, ship in two steps:

- **Step A (read-only audit):** `newerSaveAudit()` lists every draft key
  with its `savedStamp`, the repo stamp, same/different music, dirty,
  chop active, legacy chop draft (bug 2). It writes nothing; it logs the
  table to the debug log and, when the bridge is up, posts it once per
  device per build (as the usage counter does). Run it in Brave on the
  Mac (read-only, leaves no trace) and let his iPad/phone report through
  the bridge.
- **Step B (behaviour):** ships after the main session has read the
  audit. If any row would show the sheet, the main session tells him
  which songs before the build ("these 2 songs will ask once").

### Tests (vm, scratch keys like `albums/t/ds-*.mid`, fetch stubbed)

1. v2 file `{"format":"night-roll-annotations","version":2,"stamp":S2,…}`,
   clean draft `savedStamp: S1 < S2`, published .mid differs → the repo
   music opens; `appConfirm` not called; `ff1roll-notes-<key>`
   byte-identical before and after; a Version "Before the newer save"
   holds the old draft's tracks.
2. Same, dirty draft → `appConfirm` called once with the NEWER SAVE
   title; answer Keep → draft opens, persisted `savedStamp === S2`;
   second `loadSongInner` → `appConfirm` not called.
3. Same, answer Use newer → assertions of test 1.
4. Dirty draft, newer stamp, identical .mid (annotation-only publish)
   → no question, draft opens, `savedStamp` adopted.
5. Album run → no question, draft kept, info line says so (v2 twin of
   the test at :1708, which stays as the v1 case).
6. IndexedDB draft (`tracksRef`) take-newer → the Version's draft has
   tracks (directly or via the retired IndexedDB record); the record
   exists; no `idbDraftDelete` of unretired notes.
7. `localStorage.setItem` throwing for the versions key → nothing
   removed, draft opens, info line names storage.
8. Versions at the 20 cap → the evicted one is under
   `ff1roll-retired-versions-<key>@…`.
9. Fetch throws → draft opens, store unchanged.
10. `loadNotes` adoption: v2 stamp adopted when `checkedStamp` covers it;
    not adopted when the open-time read failed.
11. `pubCompareDraft` with a v2 file adopts the stamp on a match.
12. `newerSaveAudit()` writes nothing (snapshot `localStorage` keys and
    values before and after: equal).
13. v1 `{saved: …}` files still drive every branch (regression).

Run: `node tools/run-tests.mjs night-roll` (check "ℹ pass N"), never a
bare `node --test`.

---

## 2. Bug 2: a chopped composition's draft and .mid are the view

### Cause

With a `chop:` annotation, `S.song.tracks[].notes` is the carved view
(applyChop, rollnotes.js:21–48: notes outside the window dropped, the
rest shifted left by `chopS`); the whole song is `S.song.rawNotes`.

- `draftDoc` (src/model/versions.js:84) stores
  `draftTracks(S.song.tracks)`: the view. `saveDraft` (:213) runs on
  every edit.
- Publish: `publishSong` calls `saveDraft(false)` (src/sync/publish.js:423),
  reads the draft back (:431–452) and writes `writeMidi(doc)` (:464).
  The published .mid is the view.
- `filesMirror` (versions.js:265) writes `writeMidi(S.song)`: the view
  (the iPad Files copy), beside a rollnotes that still holds the chop.
- File → Download .mid (src/ui/chrome.js:2484): `writeMidi(S.song)`.
- Save As and a re-carve are fixed: `syncRawNotes()` then rawNotes
  (src/session/files.js:199–212; rollnotes.js:31, :85).

Consequence the open-items entry does not spell out (to be pinned by
test 3 below before the fix): on reopen, `openDraftDoc` → `setSong`
takes the draft's tracks as the raw song (song.js:480), and
`finalizeNotes` carves the chop again from its RAW position (song.js:117–135).
The view is carved a second time: another `chopS` of music is hidden
and the next edit writes that smaller view into the draft. An end chop
loses everything past it at the first edit. The published copy has the
same double carve for anyone who opens it (view .mid + chop directive).

His repo has no published composition with a `chop:` entry today
(checked, read-only); exposure is local drafts with unpublished chops.

### What he sees today

Chop a composition, edit a note, reopen: the song starts later than
before and the notes before (or after) the chop are gone from the draft.
Publish sends only the chopped part.

### The fix

Default (open-items): a composition's draft and .mid come from rawNotes
after syncRawNotes; chop stays a view.

1. One function `wholeTracks()` in model/versions.js: when a chop is
   active (`S.appliedChop !== null && (S.chopS || S.chopE !== null)`),
   `syncRawNotes()` and return the tracks with `rawNotes[ti]` as notes
   (minus `gone`, p from rawNotes as files.js:214 does); otherwise
   `S.song.tracks` as today. The "no carve yet" window
   (`appliedChop === null`, rollnotes.js:86) MUST use the view: there
   the view is the whole song and an edit made before loadNotes
   finished exists only there.
2. `draftDoc` stores `draftTracks(wholeTracks())` and marks the doc
   `whole: 1` (the format marker for step 5).
3. `filesMirror` and Download .mid write `writeMidi` of a whole-song doc
   built from `wholeTracks()` (Q5).
4. Publish bakes in the right frame. `bakeTempos`/`bakeMeter` place
   tempo:/timesig: annotations at their resolved display ticks
   (publish.js:435, versions.js:343). With a raw .mid those ticks must
   be shifted by the chop start (raw = display + chopS) and resolved
   with the song's pickup: both call sites call
   `resolveNoteWith({...n}, d.ppq, ts)` without `pickupBeats` today
   (the pickup review's C9 said they should; they don't), so a tempo
   change under a pickup is baked one pickup early. Add one helper
   `resolveForBake(notes, d, key)` = pickup from `declaredPickupOf`,
   chop start from the list's `chop: start` (raw position under `ts`),
   and use it in both places; `draftFingerprint`'s comparison then
   agrees with what publish wrote.
5. Legacy drafts (written before the fix, no `whole` marker) of a song
   with an active start/end chop are the view. On open (`openDraftDoc`,
   and `publishSong` for a not-open song):
   - push a Version "Saved while chopped (older build)" holding the
     legacy draft verbatim;
   - un-shift: every note `t += chopS` (the start chop's raw tick under
     the draft's meter), mark `whole: 1`, write it back;
   - info line: "this song's copy was saved chopped by an older
     version — notes outside the chop may be in File → Versions… or the
     published copy".
   A legacy draft with no active chop just gains the marker. A not-open
   legacy chopped draft in Publish all is refused for that song with
   "open it once first" (never publishes a view).
   A draft already double-carved by reopens cannot be repaired from
   itself; older Versions, the bridge backups and the published copy
   hold what was there. The Step A audit names any such song.
6. `notes.txt` (publish.js:470–480) keeps being written from the
   published doc, now whole; its header gains one line naming the chop
   (Q6).
7. `undo-persist.js:45` hashes `draftTracks(S.song.tracks)` (the view)
   on both save and restore; left as is (both sides agree).

### Existing drafts at first open after the fix

| draft | first open |
|---|---|
| no chop on the song | marker added, nothing else changes |
| chop, legacy (view) | Version kept verbatim, then un-shifted so the view he sees is the one he saw before the reload |
| chop, legacy, already double-carved | as above; what the earlier carves hid stays in Versions / backups / published copy, named by the audit |
| chop, `whole: 1` | opens as raw, carved once |

### Tests (vm, scratch composition built in-test; never his songs)

1. 8 bars, chop start at bar 3, end at bar 7: `saveDraft()` → the
   stored tracks equal rawNotes (all notes, raw ticks), `whole: 1`.
2. Move a view note → the draft holds it at view tick + chopS.
3. Reproduce first (fails before the fix): draft from the view →
   `openDraftDoc` + the same chop → the view after reopen differs from
   before. After the fix: identical (compare `[t, d, p, v]` per track).
4. `publishSong` with `putMidAt`/`folderWrite` captured → the .mid
   parses to the raw notes; a `tempo: 90` at view bar 2 is baked at
   raw bar 4; with a one-beat pickup, at the pickup-framed tick.
5. Legacy draft + active chop → Version "Saved while chopped (older
   build)" holds the legacy doc verbatim; the reopened view equals the
   legacy view; second open does nothing more.
6. Edit while `appliedChop === null` (before loadNotes resolves) → the
   draft holds the edit.
7. `filesMirror` with a folder stub writes the raw .mid.
8. Publish all with a not-open legacy chopped draft → that song refused
   with the plain line; others publish.
9. The existing Save As test stays green.

---

## 3. Pickup review C2 follow-up: meter / chop re-expression lost on reload

### Cause

A meter change (`convertAnchors`, rollnotes.js:1087), a start-chop
add or remove (`shiftAnchors`, :1071) rewrite every synced annotation's
anchors in memory only. `saveLocalNotes` (src/model/edits.js:88–96)
stores only `added` notes. On a reload before Publish, loadNotes reads
the published file in the OLD frame, merges the local store (which holds
the new meter / chop directive) and the synced annotations sit where the
old frame put them: off by the conversion. `mergeLocalAdditions`
(rollnotes.js:846) reframes only for the pickup (:864, the C2 fix of
#1192). annotationsFor (:934) uses the same merge, so a Publish after
such a reload writes the misframed list for good.

Related hole, to pin by test 6 below: a NEW meter or chop saved while a
published one exists is filtered out of memory without a tombstone
(note-editor.js:1680 `filter(n => !(n.tsdir))`, :1707
`filter(n => n.chopdir !== cmode)`; editing the existing entry does
tombstone it, :1643). On reload the published directive comes back
beside the local one, and `finalizeNotes` takes the first it finds
(song.js:111, :125): the published one.

### The fix

1. Make `convertAnchors` and `shiftAnchors` pure over a list with their
   frame passed in, as `reframeAnchors`/`remapAnchors` already are
   (rollnotes.js:1030–1060); the in-memory callers pass `S.rollnotes`.
2. `mergeLocalAdditions(notes, key, fileFrame)`: the caller reads the
   FILE's frame before tombstones (as `filePickup` is read today,
   song.js:323, rollnotes.js:948): meter, start chop, pickup. The target
   frame: the local store's directive when it has one, else what
   survives tombstones, else neutral (4/4, no chop, no pickup). When
   they differ, the published layer goes through the same pure
   functions in the order the frame is derived (pickup is the length,
   meter, then chop: finalizeNotes' C9 order), BEFORE the
   `(b1, q1, text)` dedup, so every twin matches. A local meter / chop
   directive replaces the published one of the same kind (as the pickup
   entry does, :869).
3. The two filters at note-editor.js:1680 and :1707 tombstone the
   published entry they drop (`tombstone()` skips added ones).
4. Clamp parity: `shiftAnchors` clamps anchors shifted before tick 0 to
   0. The merge uses the same function, so the reloaded list equals the
   in-memory one including clamped entries.

Nothing new is stored; tombstones and the local directive already carry
the target frame.

### Existing data at first open

Lists published after a re-bar are already in the new frame (no
difference → no reframe). A device with an unpublished re-bar today
shows misframed synced annotations after a reload; after the fix the
same reload shows them where he put them. A device that already
Published after such a reload has the misframed list in the repo; the
fix cannot tell that from intent and leaves it (the audit's job is not
this; no data is touched).

### Tests (vm, scratch list)

1. Published chords at [2,1], [4,3] in 4/4; re-bar to 3/4 (two-tap),
   reload via loadNotes with the OLD file stubbed → anchors equal the
   pre-reload list exactly, one meter.
2. Start chop added on a synced list, reload → equal.
3. A published start chop deleted (tombstoned), reload → equal.
4. Pickup + meter + chop combined, reload → equal.
5. `annotationsFor` returns the same list → publish → reload with the
   new file → identical (round trip).
6. A second meter added via + Note while a published one exists →
   reload: one meter, the local one.

---

## 4. Browser check (Brave, before any push; folder mode, scratch folder)

Scratch only: Settings → Data locations → a folder in the session
scratchpad (`nr-ds-scratch/`), a new composition "ds-scratch" in it.
Snapshot every pref and key touched first; restore and disconnect the
folder after (browser verify leaves no trace). Dump the song with a
javascript_tool snippet importing src/state.js: notes per track
`[t, d, p, v]`, `S.rollnotes` `[b1, q1, text]`, and the draft key.

Bug 1:
1. Publish ds-scratch (stamp S1). Edit one note, add one annotation, do
   not publish.
2. As "the other device": write into the folder a .mid with one extra
   note and a rollnotes with `"stamp": S1 + 60000` (folderWrite from the
   page).
3. Reload → the NEWER SAVE sheet. Keep → his edit shown, annotation
   shown. Reload → no sheet. Dump equals before.
4. Repeat 2; reload; Use the newer → the other device's note shown,
   his annotation still shown, File → Versions… lists "Before the newer
   save"; Go back to it → his edit is back. Reload → same as after.
5. Publish (clean draft); write a different .mid + newer stamp → reload
   → no sheet, newer music, Version present.
6. Write only a newer rollnotes (same .mid) → reload → no sheet, draft
   opens, the new annotation visible.

Bug 2:
1. ds-scratch with notes in bars 1 through 8. Chop start at bar 3, end
   at bar 7. Move a note in view bar 2. Dump view and rawNotes.
2. Reload → view equals the dump (no second carve). Delete the start
   chop (two-tap) → bars 1 and 2 are back with their notes.
3. Re-add the chop, add `tempo: 90` at view bar 2, Publish → read the
   .mid from the folder (parseMidi): all raw notes; tempo event at raw
   bar 4.
4. Legacy repair: write a view-shaped draft without `whole` into
   localStorage under a second scratch key with a chop, open it → the
   view matches; Versions has "Saved while chopped (older build)".

C2:
1. Published ds-scratch with chords at bars 2 and 4. Re-bar to 3/4, do
   not publish, dump; reload; dump → equal, one meter.
2. Same with a start chop added, and with a published chop deleted.

Then the smoke run (`npm run test:e2e:smoke`, only if he is not using
the machine) and the vm suite; the full Playwright suite runs in CI
after the push.

---

## 5. Native (night-roll-ipad): no twins; parity notes

- **Bug 1: no twin.** Native decides "newer save" by sha, not by stamp:
  `LibraryOps.newerSave` (Sources/LibraryOps.swift:120–123) compares the
  copy's `baseMidSha256` / `baseRollnotesSha256` with the site's;
  `openChecked` (:240–275) asks with the same NEWER SAVE confirm
  (:28–31) for a dirty copy and, either way, `revertLocal` RETIRES the
  folder to `Documents/Retired` (never deletes). Divergence to note in
  NIGHT-ROLL.md: native also asks when only the site's annotations
  changed, because a native copy holds its whole annotation list
  (`draft.rollnotes.json`, SongStore.swift:19, :33); the web's draft
  holds music only, so the web asks only about music. Both are right for
  their storage.
- **Bug 2: no twin.** Native has no rawNotes and never carves the notes
  (no chop use outside annotation editing: AnnotationEditing.swift:668–690
  re-expresses anchors only); `draft.mid` is the whole song. It does
  open whatever .mid the web published, so a chopped-view .mid published
  before this fix reaches the iPad as is; the Step A audit covers it.
- **C2: no twin.** Native stores the whole annotation list (a copy's
  `draft.rollnotes.json`; a published song's overlay,
  AnnotationOverlay.swift, three-way merged by OverlayMerge.swift:113–154
  against a recorded base), so a re-expressed list survives a reload.
  Add one native test pinning that (re-bar on an overlay song, reload,
  anchors equal) so the parity is held, no code change.
- Shared fixture: none needed (no format change; `whole: 1` is a
  web-local draft field native never reads).

---

## 6. Shipping checklist items

- Help sheet (help/help.html, File / Versions…): the newer-save sheet,
  what goes into Versions, "chop is a view — Publish sends the whole
  song"; `node tools/build_help.mjs`; FEATURES drift keywords
  ("Before the newer save", "chop is a view").
- Ask action: not applicable (an open-time check and save format; no new
  user action). Say so in the commit message.
- NIGHT-ROLL.md: Save model section (the check, `setAsideDraft`,
  `whole: 1`, the audit), .rollnotes section (stamp is the only field
  written; `saved` read for v1 only).
- CHANGELOG.md Unreleased lines; open-items: close lines 15–17 and the
  :104 / :119 entries when shipped.
- Order: Step A (audit) build; read its reports; bug 2 + C2 (they touch
  the save format and the merge, not the open-time decision); then bug
  1 Step B. Each its own commit; the vm suite green at each.

---

## 7. Risks

- The music compare at open costs one .mid fetch per draft open, only
  when the repo stamp is newer than the draft's; offline it fails open
  (draft wins), as today.
- A newer publish that changed only controllers (bends, pan) or a
  track's instrument is "same music" to `cmpDiff`. The draft masks it
  without asking. Accepted: the comparison is the one Publish's sheet
  already uses; widening it is a later item.
- Local unpublished annotations merged onto a newer publish that itself
  re-barred land in the old frame. The info line names it when the
  newer file's meter / chop / pickup differs from the draft's.
- Un-shifting a legacy draft assumes "legacy + active chop = view".
  A draft saved before the chop was added and never edited since is
  whole and would be shifted late. The Version keeps the original, and
  the audit lists every such song before Step B ships; if it finds one,
  the main session checks it by Compare before the build.
- `syncRawNotes` on every `saveDraft` costs one pass over the notes per
  edit, only while a chop is active (`prof("saveDraft")` shows it under
  ?perf=1).
- The clamp in `shiftAnchors` makes chop + meter not commute at tick 0;
  the merge replays the same functions, so reload equals memory, but an
  anchor clamped once stays clamped (as today).

---

## 8. QUESTIONS (each with the default the builder uses)

Q1. Decide newer-save by the music, the stamp only as a prefilter?
    Default: yes.
Q2. A clean draft whose music differs from a newer publish: take the
    newer one without asking (old copy in Versions, info line)?
    Default: yes.
Q3. Sheet wording. A: title "NEWER SAVE EXISTS", text "Another device
    published this song after this device's copy was made. Whichever
    you don't pick stays in File → Versions…", buttons "Use the newer
    save" / "Keep this device's copy". B: same title and buttons, text
    "This device's copy and the published copy differ. Nothing is lost
    either way." C: today's text with "(kept in Versions)" added to the
    first button. Default: A.
Q4. Unpublished annotations when the newer save is taken: kept and
    merged. Default: kept (the old code deleted them).
Q5. Download .mid under a chop: the whole song or the chopped part?
    Default: the whole song (same as Publish; chop is a view).
Q6. notes.txt under a chop: written from the whole song with a header
    line naming the chop, or from the chopped view? Default: whole song
    + header line (it then matches the .mid beside it).
Q7. Legacy chopped drafts: un-shift automatically (Version first) or
    ask? Default: automatic, gated by the audit; the main session tells
    him the song names if any exist.
Q8. Automatic Versions at the 20 cap: evicted entry moved to a retired
    key rather than dropped? Default: yes, for automatic ones only (his
    own Save Version keeps today's cap behaviour).
Q9. Two-step ship (read-only audit first)? Default: yes.
