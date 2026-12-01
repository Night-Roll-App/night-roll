# Code review: branch `data-safety` (2026-12-01)

Reviews head fdb30fae against origin/main 690e70c4 (plan and review docs and
the cherry-picked 1a487b02 skipped). Spec: `2026-12-01-data-safety.md` rev 2
and `2026-12-01-data-safety-review.md`. Read-only: no app code was changed,
no song was touched, no Playwright.

Built and reviewed: step 1 (the read-only audit), step 2 (C2 with B6),
step 3 (bug 2 with B3, H3, H4, H5, Q8, Q10). Bug 1 Step B is not built
(2 todo tests), so the newer-save check still never fires and its delete
loop (`song.js:417–419`) stays unreachable for v2 files.

## Verdict

**Do not merge to main yet.** Three small code fixes (H1, H2, H3) and two
checks that have not been done (G1, G2) come first. Nothing found deletes or
overwrites his music on the normal paths; the three HIGH items are failure
paths of the new open-time repair. After they are in, the branch is fit to
merge with Step B still open.

## What was run

- `node tools/run-tests.mjs data-safety pickup modules boot-order`:
  data-safety 29 tests, pass 27, fail 0, todo 2 (the two bug-1
  reproductions); pickup pass 17; modules pass 93; boot-order pass 2;
  "all test files passed".
- `node tools/run-tests.mjs night-roll`: 727 tests, pass 726, fail 0,
  skipped 1; "all test files passed".
- A publish comparison (a scratch script, not committed): the same scratch
  UNCHOPPED composition published in folder mode through the base tree's code
  and through this branch's, open and not open, hashing the .mid, the
  .notes.txt and the .rollnotes.json (stamp removed):

  | scratch song | .mid | .notes.txt | .rollnotes.json |
  |---|---|---|---|
  | no annotations | identical | identical | identical |
  | tempo at bar 3, a chord, a note | identical | identical | identical |
  | declared 4/4 + tempo at bar 3 | identical | identical | identical |
  | declared 3/4 over a 4/4 draft label + tempo at bar 3 | **changed**: tempo at tick 2880, was 3840 | identical | identical |
  | pickup of one beat + tempo at bar 2 | **changed**: tempo at tick 2400, was 1920 | identical | identical |

  The two changes are the intended H5 and pickup fixes (the new tick is the
  one playback uses). The only new field in a stored draft is `whole`.

## What was checked and holds

- **The audit writes nothing.** `auditOne` reads `localStorage`, calls
  `idbDraftGet`, `readData(…, true)`, `parseRollnotes`, `subtractTombstones`
  (read only), `parseMidi`, `cmpDiff` (pure). It never calls
  `lastSyncPrefer`, `draftFingerprint`, `pubCompareDraft`, `annotationsFor`
  or `draftRead`'s local path. `logDebug` and `setInfo` keep lines in memory
  only. The one store a busted read can touch is the iPad bundle's copy of
  the PUBLISHED file (`repoCopy`), as the plan says.
- **H4 cannot bury hidden notes.** `S.appliedChop` is set to `null` in one
  place (`setSong`, `song.js:489`), right after `rawNotes` is copied from the
  view. So the "view becomes rawNotes" step in `applyChop` only ever runs
  while the view is the whole song. `undoRestore` waits for `notesReady`, so
  it runs after that first carve.
- **An unchopped song takes the old path.** `wholeTracks()` returns
  `S.song.tracks` unless a chop is on; `notesTxtFor` adds the chop header
  only under a chop; `chopPublishCheck` returns `null` with no chop
  (`chop: start` at bar 1 beat 1 counts as no chop, as the carve does).
- **Q10 refuses before any write** and only for a composition with a stored
  draft and an active chop. Captures (the two chopped FF4 songs) and `local/`
  songs are not his-music keys in `publishSong`, so they are not refused.
- **The repair is evidence-only.** The only step that changes notes
  (`n.t += chop.start`) runs when the draft equals the published copy's
  carve and not the published copy itself; a safety Version must read back
  first; a failed Version write leaves the draft as it is. Every wrong
  classification I could construct falls to "whole" or "unknown", which
  change no note.
- **Q8.** `writeVersionsRaw` keeps every `safety: 1` entry and trims plain
  ones to 20; order is kept.
- **Frame math.** `finalizeNotes` and `listFrame` compute the start chop the
  same way (raw tick, declared meter else 4/4, no pickup offset), so for a
  song with no unpublished re-bar `annoFrame()` equals `S.fileFrame` and
  `fileIdentity` is the old `noteIdentity`. The merge leaves a list alone
  when the file's frame and the target frame agree (the usual case). Chop
  entries are converted by a meter change and skipped by a shift, in the
  editor and in the merge alike. Pickup-then-chop and chop-then-pickup give
  the same absolute ticks.
- **Boot path, static.** The new state (`S.fileFrame`) is on `S`. The new
  module has no top-level calls into other modules; the new import cycles
  (song → save-audit → versions/chrome/sheets, publish → save-audit) are
  used inside functions only. `modules` and `boot-order` pass.
- No `.forEach(tombstone)` or `.map(fileIdentity)` is left (the second
  argument would receive the index).

---

## HIGH: fix before merge

### H1. An error inside `legacyChopRepair` stops the song from opening

`loadSongInner` (`song.js:428`, `:438`) and `openDraft` (`:535`) await the
repair with no try. Its reads are guarded; the rest is not:
`d.tracks.some(tr => tr.notes.some(…))` (`save-audit.js:169`),
`auditChopEvidence` / `cmpDiff`, the JSON clone, and `pushVersionDoc`, whose
first line is `migrateVersions(key)` outside its own try
(`versions.js:138`). Anything thrown there rejects `loadSongInner`, and
`loadSong` reports "couldn't open …" — on every attempt, because the draft
is still unmarked. A repair is best-effort; it must never lock him out of a
song.

One concrete way in: `migrateVersions` (`versions.js:152–180`) removes the
old `ff1roll-save-<key>` / `ff1roll-stash-<key>` and only then writes the
list. With a full store the write throws: the old checkpoint is gone and
the song does not open. The ordering is old, but until now it ran only on a
tap (Save Version, Go back); the repair runs it on open.

Fix:
1. In the three callers: `let said = null; try { said = await
   legacyChopRepair(…); } catch (err) { logDebug(…); }` — then open `d`
   unchanged. Add a test: a repair that throws still opens the draft, store
   byte-identical.
2. `migrateVersions`: write the list first, remove the two legacy keys only
   after the write succeeded.
3. `pushVersionDoc`: move `migrateVersions(key)` inside the try.

### H2. A draft kept in IndexedDB can be marked whole while its notes are still the view

`draftWrite` for an IndexedDB draft (`versions.js:207–211`) queues the notes
(`idbDraftPut`, async, answers `false` on failure) and writes the stub — now
carrying `whole: 1` — at once. In the repair's VIEW branch
(`save-audit.js:185–187`) a failed or interrupted put leaves: stub says
whole, notes are the un-shifted view. The next open skips the repair (it is
marked), carves the view again, and the audit reports "whole (marked)".
That is the bug-2 state made permanent, and it is the case for the only two
chopped songs in his repo (the FF4 captures; `draftInIdb` is true for
console albums and imports) if a device holds drafts of them.

Fix: for `draftInIdb(key)` (and the `local/` stub fallback) await the put,
write the marker only when it answered true, and otherwise leave the stored
draft unmarked (the in-memory song still opens repaired; the next open
tries again). Same for `mark()`: it need not re-put the notes at all — it
can write the stub alone.

### H3. The safety Version of an IndexedDB draft goes to localStorage whole

`pushVersionDoc` stores the verbatim draft, tracks included, in
`ff1roll-versions-<key>`, and Q8 means nothing ever trims it. For a
composition that is small. For an import or a capture draft it is the whole
note list (megabytes) in a 5 MB store shared with every other song: either
it does not fit (the repair then says "no room" at every open, which is
safe) or it fits and leaves the store nearly full, and `saveDraft` starts
failing with "edit not saved" on other songs. The review's B4 named exactly
this cost. A second copy is pushed whenever the draft's header fields
change (`kept` compares the whole JSON).

Fix: when `draftInIdb(key)`, keep the verbatim tracks in IndexedDB (a
record of its own, read back before anything else happens) with a small
entry in Versions that points at it; refuse (the "no room" line) rather
than write more than a set size to localStorage. Compare `kept` on the
tracks only.

---

## Checks not done yet (merge gates, no code)

### G1. The "didn't finish starting" stall has not been compared with main

The resume note says the boot watchdog fired on 2 of about 7 loads, with
every module fetched and `src/main.js` not run, and calls it "not caused by
this change". That was not measured on main. Reading the code I found no
cause on this branch (see "Boot path, static"), but two boot bricks have
shipped before. Before merging: the same server, the same machine load, 20
loads each of main and this branch, count the stalls. Equal counts close
it; a difference blocks the merge.

### G2. No real-browser check is recorded for step 2, or for the repair

The plan requires an edit → reload → compare in the browser before any
push of steps 2 through 4. Recorded: the audit (step 1) and the chop cases
of step 3. Not recorded: plan §4 "C2" (re-bar and reload; a start chop
added; a published chop deleted; a synced chord deleted after a re-bar),
and plan §4 "Bug 2" item 4 (a legacy view-shaped draft opens with the same
view and a safety Version). Both change what is stored or shown on reload;
both need eyes before main.

---

## MEDIUM

### M1. The audit and the bake use the wrong meter when none is declared

`auditChop(…, d.timesig)` and `resolveForBake` fall back to the draft's
`timesig`, the file's own label. The app does not: with no `timesig:`
annotation `effTs()` is 4/4 (`grid.js:96`), and `finalizeNotes` carves the
chop at `(bar − 1) × 4 quarters`. The comment at `save-audit.js:34`
("finalizeNotes' effTs(): the file's own label") is wrong. For an import
whose file says 6/8 or 3/4 and whose meter he has not declared, the audit
reports the chop at the wrong tick, the evidence test carves at the wrong
tick (so it answers "unknown"; no note changes), and once Q10 lifts the
publish would bake tempo directives and carve notes.txt at the wrong tick.

Also `auditChop` reads `[...file, ...local]` in order, while the app's merge
lets a local meter or chop replace the published one. With both present the
audit uses the file's.

Fix: one source of truth — build the list with `mergeLocalAdditions` on a
copy and read the frame with `listFrame`; fall back to 4/4 for the chop
tick. Test: undeclared 6/8 label with a chop at bar 3; a local chop over a
published one. Must be in before `nativeHonoursChop()` flips.

### M2. The Files mirror under a chop mixes two frames

`filesMirror` (`versions.js:299`) now writes whole notes (raw ticks) with
`S.song.tempos`, which `finalizeNotes` baked from annotation ticks in the
DISPLAYED frame. A `tempo:` at view bar 2 lands one chop length early in
the mirrored .mid. `publishSong` does this right (`resolveForBake` adds the
chop start); the mirror does not go through it. And the mirror is a whole
.mid beside displayed-frame annotations — the mismatch Q10 refuses to
publish because the iPad app does not carve.

Fix: build the mirror's doc the way `publishSong` does (draft +
`resolveForBake`). Decide whether the mirror should stay the view until the
native chop task ships, as Publish does; picked default if nobody says
otherwise: same rule as Publish.

### M3. "Equals the published copy" is taken as proof the draft is whole

True when the chop is his local, unpublished one. Not when the chop is in
the published file and an older build published the song while chopped:
that .mid is itself the view, a view draft equals it, and the repair marks
it whole with no Version and no line. No note changes and he sees what he
saw before, but the audit then says "whole (marked)". His repo has no such
composition today, so this is about other devices and folders.

Fix: when the active chop comes from the published file, equality with the
published copy is "unknown", unless the end-chop test already proved whole.
Add the fixture (published view + published chop): no test uses the shape
old builds really wrote.

### M4. An "unknown" draft is marked whole at its first save

`draftDoc` always writes `whole: 1`. After an unknown-evidence open, the
first edit (or at once: `saveDraft()` at `song.js:431`, and
`openDraftDoc`'s overlay-fold save) stores the same notes with the marker.
Nothing is lost — from then on the draft is stable — but the audit can no
longer name it, and the info line stops.

Fix: carry a second field through `openDraftDoc` → `S.song` → `draftDoc`
(for example `chopLegacy: "unknown"`) and have the audit report it.

### M5. Every old draft and every old Version now waits on the network to open

The repair runs for each draft without the marker: all of them, once, and
every Version made before this build, each time he goes back to one. It
reads the rollnotes again (`loadSongInner` read the same file a few lines
earlier) and, under a chop, the .mid: up to 12 s each on a bad link before
the song shows. In `goBackToVersion` the stored draft is replaced first and
the old song stays open and editable during that wait; an edit there writes
the old song back over the restored draft. Its info line then overwrites
the repair's.

Fix: pass the rollnotes text already fetched into the repair; skip the
reads when neither the local notes nor that text holds a chop; in
`goBackToVersion` run the repair on `v.draft` before writing it, and show
the repair's line last.

### M6. No frozen test pins an unchopped publish

The night-roll suite checks publish behaviour case by case; nothing fails
if a normal song's .mid bytes change. The comparison above was by hand.

Fix: one test that publishes two scratch songs (plain; tempo + chord) and
compares the .mid, .notes.txt and .rollnotes.json with hashes recorded from
main, plus the two cases whose bytes are meant to change, with their ticks.

### M7. What Q10 means for him (not a bug; say it)

A composition with an active chop cannot be published at all until the
native chop task ships — notes and annotations both — and Publish all fails
that row. A clean legacy chopped draft turns "edited" (M2 of the plan
review) and cannot be cleared by publishing. Until then its only off-device
copy is the bridge backup. CHANGELOG has the "may show as edited" line; it
should also say the song will not publish while chopped.

---

## LOW

- **Evidence equality is loose.** `cmpDiff` matches tracks by name (two
  tracks with one name: only the last is compared) and notes by tick+pitch
  (duplicates collapse). Fine for a display; for the one test that lets a
  draft be rewritten, compare by track index and count as well.
- **A tombstone can miss after a conversion that is not exact** (an anchor
  clamped to the song start by a chop; a chord end that comes back as `to`
  where the file had `until`; a pickup entry when the chop also differs).
  The note then returns on reload — a deletion that does not stick, never a
  loss. Log to the debug lines when `fileIdentity` had to convert, so a
  report can be traced.
- **Two published meters or two start chops in one file** (older builds
  could publish both): `listFrame` takes the first in file order,
  `finalizeNotes` the first after sorting. They agree for a file the app
  wrote. Add a debug line at load when `annoFrame()` differs from the
  merge's target frame.
- `legacyChopRepair`'s line is logged but `goBackToVersion` replaces it on
  the info strip (see M5).
- `auditChop`'s meter comment is wrong (see M1).

## Test quality

Good: the C2 tests drive the real editor (two taps where it warns), compare
the reloaded list with memory byte for byte, and repeat for a not-open song;
the legacy fixtures are built by hand, not by the code under test; the bug-2
reproduction was shown failing on main first.

Shared assumptions and gaps:
- Every legacy fixture pairs a whole published .mid with a published chop.
  Old builds wrote a view .mid there (M3).
- Every fixture is 4/4 with a 4/4 label; nothing covers an undeclared meter
  over another label (M1).
- No test makes a write fail during the repair (Versions key throwing; the
  draft key throwing; an IndexedDB put answering false) or makes the repair
  throw (H1, H2). The plan's "nothing removed" rule — full localStorage and
  the IndexedDB drafts store compared before and after — is applied to the
  audit only.
- The harness has no IndexedDB: the audit's "writes nothing" and all of the
  repair are proven for localStorage only (the audit was also checked in
  Brave against all six stores; the repair was not).
- Undo is tested for a delete made after a re-bar. Not for undoing the
  re-bar or the chop itself, nor redo.
- Compare under a chop is tested for the diff counts only, not for showing
  the published copy and switching back.

## Fix list, in order

1. H1 (three try/catch, `migrateVersions` order, test).
2. H2 (marker after the put lands; `mark()` writes the stub alone; test
   with a put that answers false).
3. H3 (IndexedDB-held safety copy; size guard).
4. G1 (stall count, main against branch) and G2 (browser: C2 cases, legacy
   repair).
5. M1 and M2 before `nativeHonoursChop()` flips; M1's audit part now.
6. M3 through M6 with step 4, or before it.

---

## Fixes (builder, 2026-12-01)

H1 6eeb7641 · H2 04cc0bf1 · H3 61a28286 · M1 75fba3cd · M2 af84e29b ·
M3 d0e3b139 · M4+M5 b887c920 · M6+M7 2853564f · docs 6f0ff59d. Tests:
data-safety pass 39 / fail 0 / todo 2; night-roll 726/0; modules 93/0;
boot-order 2/0; pickup 17/0; split/check 0 violations.

G2 (Brave, 127.0.0.1, scratch albums/t/ds-g2*, deleted after; origins
restored): C2 re-bar → reload equal (one meter); re-bar + delete synced C →
reload: stays gone, not-open list equal; published start chop deleted →
reload equal; start chop added → reload equal; legacy VIEW draft → same
view, stored whole (+3840), one verbatim safety Version, line shown; reload:
same view, still one Version.

G1 (same python http.server, fresh origin per tree, main and branch loads
alternated, 20 each, watchdog text after 11 s): **main 0/20, branch 3/20**.
All three branch stalls were its first three loads on the fresh origin; loads
4–20 clean. Other runs: branch warm 0/20; fresh-origin first loads, branch
1 stall in 2 cold starts, main 0 in 3. A stall: every module fetched (all
by ~250 ms), no error, no SW controller yet, src/main.js not evaluated; a
dynamic import('/src/main.js') then runs it in ~240 ms. index.html/sw.js
differ from main only by save-audit.js; the branch adds import cycles
(song↔save-audit, sheets↔save-audit, publish→versions→drummer). **Per G1
this difference blocks the merge until explained.** (An earlier 8649 run
showed main stalling 7/7: invalid — the HTTP cache served the branch's
index.html with main's modules.)

## G1 closed (2026-12-01)
Not the branch. Fresh 127.0.0.1 port per load, main and branch alternated: python server with backlog 5 → branch 4/20, main 4/20 stalls; same server with request_queue_size=128 → 0/20 and 0/20. A stall = one module-graph fetch refused by the server's 5-connection backlog (status 0, never reaches the server); the failure fires `error` on the `<script>` element only, so the window-level watchdog sees nothing until its 10 s timeout. No top-level await in src/ or vendor/ai/web, so the new cycles cannot hang. Mitigation lives on branch `boot-stall` (retry import of main.js); follow-up there: a capture-phase window error listener for SCRIPT targets so the watchdog reports at once. Local test servers should use a large backlog.
