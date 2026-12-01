# Review: N64 music from a game backup (stage 1 plan)

Reviewer: Fable, 2026-12-01. Plan reviewed: `2026-12-01-n64-rom-import.md`.
Read against: `tools/n64/{usf,ead-usf,capture,bank,rare,seq-libultra,render}.mjs`,
`tools/chip-worker.mjs`, `tools/package.mjs`, `src/audio/chip.js`,
`src/import/{hub,capture,zip}.js`, night-roll-ipad `Capture.swift` /
`ChipRenderer.swift`, INTEGRATION.md section headings. No ROM was read or fetched.
Nothing was run; every finding below is from reading code.

## Verdict

The direction is right and the core idea (turn a backup into the set shape the
USF path already reads) holds. **Do not start building from the plan as
written.** Five things must change first (B1 through B5). The rest can be fixed
during the build.

Short answers to the seven questions asked:

1. **Is the OoT/MM path generic?** The table shapes and the relocation are
   engine facts, fine. But two parts are not what the plan says: the song
   **dialect** for the second Zelda game comes today from the game's identity
   (B1), and the base lookup only works inside one studio's file system (H1).
   The "from memory" table layout matches what I also recall of the loader, but
   the plan's relocation step is wrong for alias rows (B3).
2. **Memory on iPad:** fine in size, wrong in plumbing. The plan runs the heavy
   step twice and in the wrong worker (B4, H3).
3. **Sample-start by "decodes sensibly":** the test as written passes on
   zero-filled regions and picks the first hit (H4).
4. **Scope:** cut the Rare/SDK path out of stage 1. Ship SM64-style first as a
   full web + native slice, then OoT/MM. Not the other way round: OoT/MM has a
   real answer key on his disk, Rare does not (B5).
5. **Tests:** the synthetic fixtures are written from the same assumptions as
   the finder, so they cannot catch a wrong layout. His USF sets give a real
   answer key that the plan only half uses (H5).
6. **N1–N11:** five defaults should change (section at the end).
7. **Store wording:** mostly sound; three gaps (M5).

---

## Blockers — change the plan before building

### B1. The second Zelda game's songs would be read with the wrong dialect

`parseSequence` has three dialects: `sm64`, `oot`, `mm` (seq-libultra.mjs
L15–20, L91–93: "mm" has its own channel argument table). Today the dialect
comes from `USF_GAMES` — keyed on the rip's library **name**, i.e. the game's
identity (ead-usf.mjs L215–218; capture.mjs L152 `abi: game ? game.abi :
loc.abi`). A backup has no library name, so `gameOfSet` returns null and every
oot-generation game is parsed as `oot`. The plan says "`parseSequence` runs
unchanged" and "no manifest entries ship in stage 1". Both cannot be true.

This is also the one place where game identity decides HOW music is read, which
is what the no-hacks rule forbids.

Fix (in this order):
- Detect the dialect generically: parse every sequence under each candidate
  dialect, pick the one where the most sequences parse clean (no thrown opcode,
  no desync). Refuse to guess when the scores tie; the album still opens, rows
  say so.
- Only if that cannot separate them: a manifest entry keyed on the header's
  game code that names the dialect, used after generic detection has tried,
  with a warning in the capture and an open-items entry (CLAUDE.md's allowed
  "engine dialect" case).
- Add to Phase B's exit test: the guarded real check must show the chosen
  dialect for each of his sets equals what `USF_GAMES` says.

### B2. The plan describes two different shapes for the same set

§3b step 6 says a backup set "has `ram` and no `state`". §6 says the kept music
image is a USF container "read by `parseUSF`/`loadUSF`", which produces a set
with `state` and no `ram`. So a fresh import and a reloaded one take different
code paths. Three concrete traps follow:

- **Every channel is dropped.** `duckedChannels` (capture.mjs L27–50) treats
  `set.top.rom` — the top file's own ROM chunks — as "bytes the ripper zeroed
  for muted voices". A music image loaded through `loadUSF` is the top file, so
  all its bank bytes count as marked and every channel of every SM64-style song
  is removed. The plan's "no mini → returns none" is only true when `top` is
  absent.
- **Rare render throws.** `renderRare` begins `if (!set || !set.rom ||
  !set.state) throw` (rare.mjs L1218). A `ram`-only set cannot render.
- **`ramOf` call sites are incomplete.** The plan's list misses rare.mjs L676,
  L1005, L1219, render.mjs L60 (reverb lookup is gated on `opts.set.state`) and
  dump.mjs L47.

Fix: pick one shape and always go through it.
- Own container, own magic (not PSF 0x21). The USF reuse saves about thirty
  lines and costs: a kind-sniff collision with `CHIPS.usf.magic`, a PSF writer,
  two extra word-swap copies, a fake save-state offset, and a file that looks
  like a USF but no USF player can open.
- One loader `loadMusicImage(bytes)` → `{rom: SparseImage, ram: SparseImage,
  meta}`. Prepare writes image bytes; **both** the fresh path and the reload
  path call the loader. Captures never see a prepare-time object.
- `sequenceOfRom` skips ducking, parked io and mini id explicitly (not by
  relying on missing fields). Test: a capture from a freshly prepared image and
  from the same image after a store/reload round trip are byte-identical.

### B3. The relocation step is wrong for alias rows, and the copy is under-specified

Plan §3b step 5: "entries += base". The loader adds the base only to rows with
`size != 0` **and** cartridge medium. A `size == 0` row holds the index of the
row it aliases; `readAudioTable` (ead-usf.mjs L114) tests `e.size === 0 &&
e.rom < t.count`. Adding the base to those rows breaks every alias (the plan's
own fixture has one, so the test would catch it — but the plan text tells the
builder to do the wrong thing).

Also, `locateEAD`'s oot branch needs more than "four tables": it reads the
sequence-font table at `font.end` (L143–146, variable length, not
self-describing) and expects the sample-bank table exactly at `seqTable.end`
(L159). `findAudioTables` steps 16 bytes from a 16-aligned start (L91).

Fix:
- Copy the whole span of the decompressed file from the font table's start to
  the sample-bank table's end, verbatim, to a 16-aligned synthetic address;
  then patch in place.
- Patch rule, stated exactly: header romAddr = base; for each row, add base
  only when size ≠ 0 and medium is cartridge.
- The base the game uses is a virtual address; the plan reads the physical
  file. Use the file's physical start from the file table, and require it to be
  stored uncompressed. Say so in the plan (they coincide for these early files,
  which hides the bug in testing).

### B4. The heavy step runs twice, on the page, and in the wrong worker

- `importTagged` (hub.js L354–378) calls `parseAsync` on **every** picked file
  up front to learn its game name. `openChipImport` then parses again. With
  `parseAsync = prepare`, each backup is scanned and decompressed twice and all
  picked backups are prepared before the first album opens — which also defeats
  the plan's "read it when its album's turn comes".
- The plan puts prepare in `tools/chip-worker.mjs` "so no new worker file" and
  says "worker exits → the ROM is freed". The page keeps one long-lived chip
  worker (`S.chipWorker`, chip.js L1108–1119) that also holds stream sessions
  for big songs — the same budget that already forces streaming on the iPad.
- The "keep the `File`, read later" change touches every filter in
  `openPickedFiles` (`isZip(f.bytes)`, `chipKindOf(x.bytes…)`, `subarray`).
  The plan calls it a small change; it is not.

Fix — prepare at the door, once:
- In the picker/drop handlers, sniff the first four bytes with `File.slice`.
  For a backup, hand the **`File` itself** to a dedicated, short-lived worker
  (a second instance of the same worker file is fine; terminate it after). The
  worker reads the bytes; the page never holds them. One backup at a time.
- The worker posts back the small music image. From there the picker hands
  `{name: "<base>.n64music", bytes: image}` to `openPickedFiles`. Everything
  after the door (`importTagged`, `importAlbums`, `openChipImport`, IndexedDB,
  archive upload) sees only a small file of a normal one-file kind.
- The kind's `magic` is the image's own magic. `parseAsync` on an image is a
  cheap header read (name, row titles, lengths were computed in the worker and
  stored in the image). No lazy-`File` plumbing, no double prepare.
- Zipped backups: `expandZips` inflates on the page (`DecompressionStream`,
  zip.js L49–62), so zip bytes and inflated bytes are both held there. Accept
  it for stage 1, transfer the inflated buffer to the prepare worker, drop the
  zip reference first, and log the numbers.

### B5. Stage 1 is too wide; the Rare/SDK half has no answer key

Phase C (2–3 days) is the least certain and the least checkable part:

- Every Rare finder today reads **RAM** (`findMusicTable`, `findSeqFileInRam`,
  `findAssetSongTable`, `findRareBanks`); `rareSequenceOfSet` (rare.mjs
  L1004–1073) is built around them. The backup "twins" are new locating code,
  not reuse.
- Which bank a song plays through is game state in a rip. From a backup with
  several bank files it becomes `pickBank`'s guess ("holds every program, else
  the biggest", L768–773). A wrong pick plays the right notes on the wrong
  instruments with no error. That is how-it-sounds by guess.
- The plan itself expects two of the five Rare games to fail (risk 5).
- Nothing on disk can verify song order or bank pairing from a backup.

Fix: stage 1 = SM64-style + OoT/MM only. Rare/SDK becomes stage 1b with its own
short plan, started when he has a backup to check against. Order inside
stage 1:

| Step | Work | Why this order |
|---|---|---|
| 1 | Phase A (byte order, dense image, SM64-style from a backup) | smallest engine risk |
| 2 | Door + image + web wiring (the reduced Phase D) | memory and import risks are here, not in the engines |
| 3 | Native port of the same slice (Phase E) | parity rule; real device numbers early |
| 4 | Phase B (OoT/MM) | lands on plumbing that already works on device |
| 5 | Docs, help, guarded real check | |

Web and native merge together at each of steps 3 and 5. Revised effort: about
7–8 days for stage 1 without Rare.

---

## High — fix during the build, written into the plan now

### H1. The base lookup only works inside one studio's file system

§3b step 4 finds each segment's start by matching a file-table entry's size.
The file table plus Yaz0 exists in essentially two shipped games. That is
allowed (it selects WHERE, by shape), but the plan presents it as the generic
oot-generation path, and any other game with the same audio tables gets
nothing.

Fix: split it into two layers and say so.
- **Views**: the raw ROM, plus each file a container yields (file table + Yaz0
  now; other wrappers later). The table finder runs on any view.
- **Base resolver by content**, with the file table only as a shortlist:
  a sequence base passes when every row's start parses as a sequence script;
  a font base when every row parses as a font; a sample-bank base when the
  samples the fonts point at pass the frame-header test (the same validator as
  H4 — the plan's "sample bank extents fit" tests nothing, so a same-size decoy
  would pass).
- Size match: accept file size ≥ extent with a small slack, not exact equality
  (padding).
- Say plainly in the plan and in INTEGRATION.md: stage 1's oot-generation
  support is confirmed for two games; others are untested.

### H2. "No new locating code" for SM64-style is overconfident

The locators have only ever run on sparse rips, where almost nothing but audio
pages exists. On a whole ROM:
- `plausibleALSeqFile` (ead-usf.mjs L38–53) is a weak shape. `findAudioFiles`
  takes the **first** other hit as the bank file (bank.mjs L85). A false hit
  earlier in the ROM silently becomes the bank.
- "First finder that returns non-null wins" (§3) lets a false SM64-style hit
  shadow a real oot-generation game.

Fix: a finder wins only after validation — at least N sequences parse, and the
bank candidate's first entry reads as a bank (instrument/drum counts sane,
pointers inside its length). Two validated candidates = refuse. Put decoy
headers in the SM64-style fixture too (the plan has decoys only in the other
two).

### H3. Dense scans as written will be slow, not "well under a second"

`SparseImage.u8/u16/u32` allocate an array per call (usf.mjs L111–113);
`findSizedSeqBlocks` calls `rom.read(p, 6)` at every byte (rare.mjs L479–480).
On 64 MB that is tens of millions of allocations. The plan's pre-filter note
covers it in principle; make it a requirement: `DenseImage` reads straight from
the typed array, every scan loop tests raw bytes before calling a plausibility
function, and the prepare log line carries the time. Budget: 2 s on the iPad
for 64 MB.

### H4. "Decodes sensibly" for the sample start — false positives

Test as written (§3c): every wave range fits, and each frame header's predictor
index is below the book's predictor count. Problems:
- **Zero-filled regions pass**: header byte 0 → predictor 0, always valid.
  Padding is common.
- First passing candidate wins; the sweep "every 16-aligned start in the ROM"
  is about four million candidates.
- Games ship several bank/sample pairs (music, effects, speech); a partial
  match on the wrong one is possible when only a few waves are checked.

Fix:
- Also require the scale nibble ≤ 12 on every frame, non-zero data in every
  wave, and a decoded signal that is neither silent nor clipped throughout.
- Minimum evidence: at least 8 waves and 200 frames, every wave passing.
- Try "directly after the bank file" first. In the sweep, collect up to two
  passing bases; two different ones = no console audio, with a warning (notes
  still import).
- Reuse this one validator for H1's sample-bank base.
(Applies to stage 1b if B5 is accepted; the validator is still needed for H1.)

### H5. The tests cannot catch the "from memory" layout being wrong

The plan admits the cartridge form of the tables is from memory. My
recollection of the loader agrees (header address 0, rows relative to their
segment, base added only for size ≠ 0 and cartridge medium) — but two
recollections are not a check, and a fixture the builder writes from the same
belief passes either way.

Risk if wrong: Phase B finds nothing on a real backup, or finds tables and
resolves a wrong base. Both show up only on Josh's device, after the build.

De-risk Phase B, in order:
1. **Step 0, before any code (about an hour):** read the public decompilation
   source for the loader's init-table routine and the three table sources;
   write the confirmed layout, with file and function names, into
   INTEGRATION.md §12. Source code is not a ROM; reading it is allowed.
2. **Answer key from his own rips (guarded, local, no ROM):** his USF sets hold
   the tables after relocation. Un-relocate them (subtract the header address
   from rows with size ≠ 0), wrap them with the rip's own sequence bytes in a
   synthetic file table + Yaz0 file, run the backup path, and require the same
   table bytes, sequence counts and sequence hashes as the USF path. This
   proves everything except the true on-cartridge form and the file table.
3. **Merge gate:** the guarded real check on at least one backup he owns per
   path, comparing (a) relocated tables byte-for-byte with the rip's RAM tables
   where present, (b) counts, (c) sequence hashes, (d) the dialect (B1). Per
   the "real files before app hooks" rule, a path with no real run does not
   merge to main; it can sit on the branch.
4. Keep "accept either form" in the finder.
5. Strengthen the cartridge-form finder: with address 0 the existing RAM test
   (`romAddr !== 0`, L94–95) is gone, and "small count, 14 zero bytes" is a
   weak shape. Require rows to tile: each non-alias row starts where the
   previous one ended, rounded to 16; media and cache bytes in range.

Other test gaps:
- Yaz0: add hand-written known-answer vectors for the overlapping copy
  (distance shorter than length) and the 3-byte long form. Real files use both;
  the plan's test encoder emits neither.
- Add a synthetic 64 MB padded fixture (generated, never committed) so the
  memory and time numbers can be measured on the iPad without a real file.
- Round-trip test from B2; alias-row test from B3; decoys from H2.

### H6. Zero-note sequences that read io ports would be dropped silently

§4 leaves out any sequence whose parse yields no notes. From a backup the io
ports start at their defaults (no saved state), so a song that waits on a port
can yield nothing and vanish as "sound effects or game-driven" — real music,
silently missing.

Fix: drop only when there are no notes **and** no io reads. No notes with io
reads → a listed, disabled row: "The game steers this song — it can't be read
from a backup yet", counted separately on the status line.

---

## Medium

- **M1. What the music image holds.** "Only the ranges the import read" is not
  defined: samples are read at render time, not at prepare. Define it as whole
  audio files — sequence blob, bank file, sample file (SM64-style); the three
  audio segments plus the relocated table span (oot generation). Expect 3–8 MB,
  not "a few". Log the size.
- **M2. Native reply size.** §7 returns the image as base64 in the script
  reply. At 5–8 MB that is a 7–11 MB string crossing the bridge. Write it out
  through the `nrchip://` handler (or a file the worker posts) instead.
- **M3. Re-import of the same backup.** §4 adds " (all sequences)" on any slug
  collision. Picking the same backup twice would then make a third album.
  Suffix only when the existing album is a different kind; same kind reopens
  the same album, as rips do today.
- **M4. Set rebuilt per capture.** The USF capture rebuilds the set for every
  song (chip.js L825–829). For an image, load once per session and reuse;
  captures still run on the page (the capture worker is unbuilt).
- **M5. Store and review wording.**
  - Add a line for App Review notes: the app does not run games; it reads music
    data from a file the user picks. Never supply a game file to Apple for
    review.
  - Screenshots and how-to videos must never show a backup's album: its title
    is filled from the file's header, which is a game title (the "system names
    OK, game titles not" rule).
  - `STORE_NAMES` in package.mjs L216 also matches one of the test games' names
    — keep test strings and fixture names clear of it, not only of `FORBIDDEN`.
  - The picker's `accept` gaining the three extensions ships in index.html.
    Harmless to users; it is the one place a static scan sees them. Keep, but
    note it in the risk list. Help text naming the extensions is needed for the
    feature to be findable; fine with the not-affiliated line.
  - Offer the headline as options, not one pick (N10 below).
- **M6. Size refusals.** "Multiple of 4 or refuse" rejects a file with a stray
  trailing byte. Ignore up to 3 trailing bytes instead. Refuse anything over
  about 80 MB before reading it.
- **M7. Variation rows.** Plain-only means one known title theme imports
  without its intro, unlike its USF row. One sentence in Help/INTEGRATION so it
  is not reported as a bug.
- **M8. Checklist items the plan misses.** New modules must be added to
  index.html's modulepreload list and sw.js `APP_MODULES` if anything lands
  under src/; `node tools/split/check.mjs`; the Retro Dev auto-install after
  the player changes.

## Low

- `ramOf` caching for USF sets is safe (sets are rebuilt per capture), but
  becomes moot if B2's single loader is adopted — then `ramOf` is one line.
- "Scan files in table order, stop at the first holding the tables": state that
  uncompressed files are scanned too, and that a miss decompresses everything
  once (bounded, streamed, nothing kept).
- §9 "Ask: not applicable" is reasonable; keep the reason in the commit line.

---

## The N1–N11 defaults

| Q | Plan default | Review |
|---|---|---|
| N1 | "Sequence N", table index | Keep. Gaps in numbering are expected; say so on the status line. |
| N2 | No-note sequences left out | **Change** (H6): drop only no-notes-and-no-io; io-reading ones stay as disabled rows. |
| N3 | Jingles imported | Keep. |
| N4 | Separate album with suffix | **Change** (M3): suffix only against an album of another kind. |
| N5 | Keep the small image, never the ROM | Keep; define the image (M1); own container (B2). |
| N6 | No file-type registration | Keep. |
| N7 | No slicing path now | Keep — with the `File` handed to a dedicated worker (B4) and the 64 MB synthetic fixture. |
| N8 | Plain variation only | Keep; document it (M7). |
| N9 | A+B first, C after | **Change** (B5): A + wiring + native first, then B; C leaves stage 1. |
| N10 | "Game backups you own" | **Change form**: default stays, but list two alternatives for him ("Your own game backups", "Cartridge backups you own") — wording is his call. |
| N11 | Guarded test on his files only | Keep, and **make it the merge gate** (H5.3), not an optional extra. |

## Must change before building (checklist for the planner)

1. B1 — dialect chosen without the game's name; fallback rule written down.
2. B2 — one set shape, one loader, own container; ducking/parked-io skipped
   explicitly; round-trip test.
3. B3 — exact relocation rule; verbatim span copy; physical vs virtual base.
4. B4 — prepare once, at the door, in its own short-lived worker, from the
   `File`.
5. B5 — Rare/SDK out of stage 1; phases reordered.
6. H5 steps 1–3 added to Phase B as its entry and exit conditions.
