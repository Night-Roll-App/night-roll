# Start chop: annotations before the cut keep their place (to-do #848)

Stories: night-roll-ipad#17 (native reads it first), night-roll#19 (web writes it).

## The bug

A start chop re-expresses every annotation in the view's frame (bar 1 = the cut). An anchor that
lands before the view is clamped to the view's start (`shiftAnchorsIn`: `Math.max(0, t + delta)`;
native `AnnotationEditing.reframe`: `max(0, ...)`). The clamp is not reversible: chord C at 2.1 to
2.4, chop at bar 3, comes back at 3.1, one beat long. Three ways it reaches storage:

1. Publish under the chop writes the clamped list.
2. His own unpublished note is saved clamped to the local store at once.
3. A reload under an unpublished chop clamps the published list in memory, and the next Publish writes it.

## Format decision: keep the true place beside the clamped one (`held`)

Rejected: anchors before bar 1. Every released reader reads `at` bar 0 as bar 1 when the list has no
pickup, and nothing reads a negative bar on purpose (some draw sites index by bar). A released iPad
app or a cached web tab would move or mis-draw those entries, then publish them that way.

Chosen: the entry keeps `at` / `to` / `until` exactly as today (the clamped place, in the view's
frame), and gains one field:

```json
{"at":[1,1],"to":[1,1],"type":"chord","chord":"C","held":{"place":[4,8],"as":[8,9]}}
```

- `place`: `[start, end]` the entry's true place (`end` exclusive). `as`: where the clamp put it:
  its start, and a chord's exclusive end or, for any other entry, the START of its inclusive last
  beat (the `to` anchor). Those are the ticks every build's re-bar, shift and pickup change keep
  (review H1: a beat-long end changes length when a re-bar changes the beat).
- Unit: quarter notes from tick 0 of the WHOLE song (raw, like the chop directive itself), at most
  6 decimals. So it does not depend on the chop, the meter, the pickup or the ppq. `end` is the
  exclusive end, `null` when the entry has none.
- Written for every entry whose true start is before the view (wholly hidden, or spanning the cut).
- No version bump: files without a held entry are byte-identical to today's. `held` follows the
  entry's own fields and comes before unknown fields, `ai`, `topic` (web and native agree byte for byte).

### Reading rule (the one guard)

`held` counts only while the entry still sits where the clamp put it: its `at` / `to` / `until`,
resolved in the list's OWN frame (its meter, its start chop, its pickup) to quarter notes from the
whole song's start, equal `as` within 0.01 (a 16th is 0.25). Otherwise `held` is stale and is ignored
(the entry was moved or resized on purpose after the clamp; its visible place is the truth). The
writer never judges: it writes `held` back as carried, so no write can drop one and web and native
stay byte-identical (review M3). A stale one ends at the next chop shift. All `held` numbers come
from the anchors' own bars and beats, never from rounded ticks, so any ppq gives the same bytes
(review M2, L3).

This is what makes older readers safe:

- Web and native both keep unknown fields of a known type (`extra`) and write them back. So a
  released reader shows the entry at the view's start exactly as today and republishes `held` untouched.
- If the released reader only re-bars, sets a pickup or removes the chop, the entry still resolves to
  `as` (they re-express through absolute time): a new reader still restores the place.
- If the released reader moves or resizes the entry, or moves the chop so the clamp re-applies, `as`
  no longer matches: the entry stays where that reader left it. That is today's behaviour, no worse.
- Known residuals, all on a build from before this change, accepted: (1) unchop, move the entry,
  then move it back exactly onto the clamp spot with the clamp's length: a new reader restores the
  first hidden place; (2) the released iPad's LCD tempo / key set under a chop copies unknown fields
  onto the new value, so that value takes the waiting one's place (review M1); (3) stamping a chord,
  key or identical note on the view's first beat still deletes the ones waiting there, as today;
  (4) a cached web tab's local store keeps only `extra`, so the web stores `held` there as
  `extra.held` and reads it from both (review H3).

### In memory (both apps): unchanged model

The entry stays clamped in memory with `held` beside it, so every reader of `b1/q1` (drawing, key and
tempo lookups, All notes, Ask, exports) behaves as today. A key, tempo or meter from before the cut
still governs the view from its start.

- Web: no display change (held entries still show at the view's start, as today).
- Native (story #17 AC1): a chord, section or text note wholly before the cut is not drawn on the
  roll and not listed; it is still in the list and in the file. Directives keep governing.

### The shift (web `shiftAnchorsIn`, native `reframe` with a delta)

Gets the cut it shifts from. For each entry: the source place is `held.place` when the guard holds,
else its own anchors. Destination = source + delta. Destination start before the view: clamp `at`
and the end as today and set `held` (`place` kept verbatim if it was held already, `as` recomputed in
the new frame). Otherwise write the true place and drop `held`. The shift is now reversible.

A re-bar or pickup change (re-expression through absolute time) refreshes `as` for entries whose
guard held before it, since a non-chord's inclusive end can change with the beat unit.

### Other places that must respect `held` (review H2, H4; one predicate, the open song's frame)

- An edit that leaves the place alone (re-word a chord) copies `held` to the fresh entry (web
  note editor and Ask edit; native `save`).
- Bar edits in the view (insert / delete bars, move all) leave a waiting entry alone; a paste never
  copies `held`; the AI annotate replace and `discardPending` do not match a waiting entry by its
  clamped anchors.
- A tempo, key or meter set on the view's first beat replaces a waiting one there, as today (it is
  the value governing the view; two at one spot would make playback ambiguous). In open-items.
- Web writes no `held` on an unknown-type (opaque) entry; native does not move those on a chop.
- A chop moved earlier by an older build leaves a still-waiting entry at the old cut until the next
  shift here (review M5): nothing lost, in open-items.
- Local store (`saveLocalNotes`) and the undo snapshot carry it (fix for way 2).
- `mergeLocalAdditions`: goes through `reframeList` → `shiftAnchorsIn`, so the reload (way 3) sets
  `held`; the local-vs-published duplicate test compares `held.place` too, or two different hidden
  chords with the same name would collapse to one.
- `dropSupersededBy` and `dropLocalKeyAt` skip held entries: a chord or key stamped at the view's
  start must not delete one that only waits there.
- `resolveForBake`: a held tempo / meter bakes at its true tick, not at the cut (today the published
  .mid loses the tempo of the bars before the cut).
- Tombstones: unchanged (`fid` = the file's own bytes, to-do #829).

Not changed, noted in open-items: a `loop:` note's TARGET before the cut is still clamped (its own
place is kept); native does not move opaque (unknown-type) entries on a chop, as before.

## Order (blocked-by)

1. Native: `Annotation.held`; reader, writer, `reframe`, re-bar refresh, hide rule; shared fixture
   `held.rollnotes.json` (same bytes in both repos); today's fixtures unchanged. PR, merge.
2. Web: writes it. Until the iPad build is installed, a web-written `held` is still safe on the
   released app (it is an unknown field there: carried, never interpreted).

## Warning text (the only visible change)

"…N annotation(s) shift to keep their musical positions; any before the new start wait at the start
of the view and return to their own bars when the chop is removed."

## Annotation-only Publish and a newer save (story #19 AC4)

The annotation write is a merge (the published list, minus his deletions, plus his additions), so a
newer save is kept if it is the list that was read. Two holes:

- `lastSyncPrefer` prefers this device's last publish for 10 minutes over a different repo copy, even
  when the repo copy has a NEWER stamp (another device published in between): its annotations are
  overwritten. Fix: a repo copy with a newer stamp always wins.
- A cached stand-in (`r.stale`) is merged and written as if fresh. Fix: Publish refuses with the
  music guard's words ("couldn't check for a newer save from another device — try again").
- A read that fails for any reason but "not found" is taken as "no annotations yet" and Publish
  writes his additions alone over the published list (review H5). Fix: Publish refuses.
- The read is the site copy, minutes behind another device's publish; the GitHub write fetches the
  file's sha and overwrites (review H6). Fix: the write compares the stamp of the copy it is about to
  replace with the stamp that was merged; newer means refuse and try again, never a blind overwrite.

## Tests (each fails today)

Web (tests/data-safety.test.mjs): chop at 3, Publish, unchop → C at 2.1 to 2.4 (AC1); an unpublished
note before the cut through a reload, then unchop (AC2); published chords under an unpublished chop
through reload and Publish; an old-reader edit makes `held` stale; a file with `held` read by the
previous reader's code path keeps the field; warning text (AC3); annotation-only Publish against a
newer save, and against a stale read (AC4); shared fixture round trip (AC5).
Native (NightRollCore): fixture opens hidden (AC1), unchop restores bar, beat, length (AC2), chop then
write then read then unchop (AC3, fails today), today's fixtures byte-identical (AC4).

## Data-loss questions for the reviewer

1. Can any path now delete or move an entry that today survives?
2. Can a stale `held` ever be applied (wrong restore)?
3. Can a valid `held` be dropped (silent return to today's loss)?

## Review (2026-12-16, separate reviewer, fresh context): go with changes

Applied above: H1 (`as` end for non-chords), H2 (edits keep `held`), H3 (`extra.held` in the local
store), H4 (same-spot paths), H5 and H6 (Publish), M2 (no tick rounding, tolerance), M3 (writer never
judges), M4 (published entries judged in the file's frame, local ones in memory's), L1, L2, L4.
Accepted as residuals or open items: M1, M5, L5 (a local Analysis answer replaces a published one
for the same item, existing behaviour).
