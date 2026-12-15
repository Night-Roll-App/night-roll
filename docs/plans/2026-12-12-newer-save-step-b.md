# Newer-save check, Step B (lean build) — 2026-12-12

Builds bug 1 of docs/plans/2026-12-01-data-safety.md (rev 2, §1) on today's
main. Bug 2 and C2 shipped (wholeTracks / `whole: 1`, the Q10 publish
refusal, safety Versions that no push evicts). Where this file differs from
rev 2 it says why; everything else in rev 2 §1 still holds.

## Cause (unchanged)

v2 .rollnotes.json carry `stamp`; `loadSongInner` (song.js), `loadNotes`
(song.js) and `pubCompareDraft` (sheets.js) read v1 `saved`, so the repo
stamp is 0 and a stale draft opens over a newer publish, silently; a later
Publish from that device puts the old music back. Switching the reader back
on alone would run today's take-newer branch, which deletes the draft, his
unpublished annotations and the edits overlay with no copy kept.

## Changes

1. **One stamp reader:** `rollnotesStamp` at all three sites.
2. **`midHash` in the header (B1, simplified).** publishSong computes
   `bytes = writeMidi(doc)` once, and writes `"midHash": "<fnv1a32 of the
   bytes, hex>"` into the rollnotes header (serializeNotesList takes it as
   an optional arg) whenever it has a doc — also when the .mid is not
   rewritten (same doc → same bytes as the repo's). Rev 2 hashed musicSig;
   hashing the bytes is exact and needs no re-derivation on the reader side.
   No doc (annotations-only, analyzed songs, native publishes) → no field.
3. **`readPublishedMid(path, rollText)`** (session/save-audit.js): busted
   read of the .mid → `{ok, bytes, pub}` or `{ok: false, why}`. Read failed
   when: not ok / throws; `r.stale` (repoCopy answered from its copy because
   GitHub did not — new flag, set only on that fallback path; the fresh path
   keeps `fromCopy` alone); the sw answered from cache (sw.js networkFirst
   marks a cache answer with header `X-NR-Fallback: 1`, readData surfaces it
   as `r.stale`; SW_VERSION bump); header `midHash` present and ≠ the hash
   of the bytes read.
4. **`draftVsPublished(d, pub)`** → `{same, diff}`: the ppq-scaled
   `cmpDiff` factored out of pubCompareDraft (notes only, as today).
5. **loadSongInner, `repoStamp > (d.savedStamp || 0)`:**
   - album / export run: keep the draft, say so, adopt nothing (H2).
   - read failed: open the draft untouched, adopt nothing (asked later).
   - same music: `savedStamp = repoStamp`, `dirty = false`,
     `pubSig = musicSig(d)` (pubCompareDraft's rule), write, open the draft.
   - differs, not dirty: take newer (below), no question.
   - differs, dirty: appConfirm; gold OK = **Keep this device's copy**,
     cancel = **Use the newer save**. Title/text by stamp:
     savedStamp > 0 → "NEWER SAVE EXISTS" / "Another device published this
     song after this device's copy was made. If you use the newer save,
     this device's copy stays in File → Versions…"; savedStamp 0 → "TWO
     COPIES DIFFER" / "This device's copy differs from the published one;
     it isn't known which is newer. If you use the published copy, this
     device's copy stays in File → Versions…". Keep → `savedStamp =
     repoStamp`, open, saveDraft (asked once).
   - The old unstamped `draftFingerprint` call before the branch goes: the
     verified compare replaces it (its .mid read was not busted).
6. **Take newer (B4 on today's infrastructure).** Rev 2's separate
   IndexedDB `setaside` store is replaced by the safety Versions that now
   exist (`pushVersionDoc(key, label, doc, true)`: read back before it
   returns, IndexedDB notes copied under their own record, never evicted,
   listed in Versions, Go back restores them):
   - `pushVersionDoc(path, "Before the newer save", {...d, savedStamp:
     repoStamp, dirty: true}, true)` — stamped so a Go back is not undone
     by the next open's check, dirty so it shows ●.
   - It fails → nothing is removed; the draft opens; line "a newer save of
     <title> exists — this device's copy was kept because it could not be
     set aside (storage full)"; nothing adopted.
   - It holds → `ff1roll-edits-<key>` moves to
     `ff1roll-retired-edits-<key>@<ms>`; `ff1roll-draft-` and `ff1roll-ts-`
     removed. Kept: `ff1roll-notes-`, `ff1roll-tombs-` (merged onto the
     newer file by loadNotes, Q4), the IndexedDB draft record (never
     `idbDraftDelete`; the next saveDraft overwrites it), undo history
     (undoRestore already refuses a history that doesn't match).
   - Opens the compared bytes (`setSong(parseMidi(bytes))`, never a second
     fetch), `savedStamp = repoStamp`. Line: "<title>: using the newer save
     from another device — this device's copy is in File → Versions…".
   - Rev 2's "Keep also sets aside the published copy" (H1) is dropped: a
     .mid-derived doc restored as a draft would carry baked tempo/meter
     events as its un-baked base. The Keep text no longer promises it; the
     published copy stays in the repo's history.
7. **loadNotes adopts only on a repo open (B5).** The repo-open path of
   loadSongInner (no draft, and take-newer) sets `parsed.repoMidHash =
   hash(bytes)` before setSong. loadNotes adopts the file's stamp only when
   `S.song.repoMidHash` is set and the header has no `midHash` or the same
   one. A draft open (openDraftDoc) adopts nothing — the open-time check
   owns the stamp (today a v1 file's newer stamp was adopted onto a draft
   here, masking the newer save).
8. **pubCompareDraft:** `rollnotesStamp`; its .mid read goes through
   `readPublishedMid` (a stale answer is "couldn't read the published
   copy"); adoption rule unchanged (unstamped + same music).
9. **Publish guard (B2).** publishSong, when it has a music draft: busted
   rollnotes read; if `rollnotesStamp > stored.savedStamp`, then
   `readPublishedMid` + `draftVsPublished`: differs → refuse "<title>:
   another device published a newer save — reopen it to choose which copy
   to keep"; read failed → refuse "<title>: couldn't check for a newer save
   — try again". Publish all: that row fails, others go on.
10. **Audit (Step A):** its "next open" column follows this table.

Not in this build (risks accepted, noted in open-items): a second
newer-save sheet while one is up orphans the first promise (opens are
serialised by the loader in practice); controller/instrument-only changes
count as "same music" (rev 2 §7).

**2026-12-16 (to-do #829): both closed.** `appConfirm` queues (one sheet at
a time, every caller answered); "same music" is `auditSameMusic` — the notes
and what they sound through (`auditSoundDiff`); an `assumed` legacy chopped
draft equal to the published view takes the newer save unasked
(`auditIsPublishedView`). Tests: "follow-up 1/2/3" in tests/data-safety.test.mjs.

## Tests (vm, scratch keys albums/t/ds-*, fetch stubbed)

The two `todo` reproductions in tests/data-safety.test.mjs lose `todo`.
New: same music → no question, stamp adopted, dirty false; midHash
mismatch → draft opens, store unchanged; `X-NR-Fallback` / `stale` → same;
take-newer → safety Version holds the old tracks with `savedStamp ===
repoStamp`, notes byte-identical, no `ff1roll-draft-` left pointing at old
music, retired edits present; pushVersionDoc failing → full localStorage
unchanged; dirty Keep → asked once, second open no sheet; stamp-0 text;
album run → no sheet, stamp not adopted; v1 `{saved}` file drives the same
branches; loadNotes: draft open adopts nothing, repo open adopts with
matching / absent midHash and not with a mismatching one; publish writes
`midHash` equal to the hash of the bytes; publish guard refuses (open and
not-open) and allows when the music is the same. Existing v1 tests
(night-roll.test.mjs ~:1708, :2160, :11233) updated to answer the .mid.
