# Code review: N64 game-backup import, phase A + web wiring (branch `n64-rom`)

Reviewed 2026-12-01. Diff `690e70c4..cb5ae251` (commits `1663d270` phase A,
`cb5ae251` web wiring; the three cherry-picked plan/review docs skipped).
Spec: `2026-12-01-n64-rom-import.md` rev 2 and its review.

## Verdict

**Do not merge to main yet. No correctness bug was found in the code; the
plan's own merge gate is not met, and one stored-data decision (H1) should
change before any image is kept on a device.**

Before merge:

1. Run the two guarded checks on his files (B1) and one real-browser import (B2).
2. Change the track number from row index to sequence id (H1).
3. Add the missing goldens (H2).
4. Do the doc sweep; native parity per plan §9 (B3).

Everything else can follow in the same branch or right after.

## What was run

`npm --prefix <worktree> test -- <names>` (= `node tools/run-tests.mjs`), vm only:

| Suite | Result |
|---|---|
| n64-rom | 11 pass, 2 skipped (no `N64_USF_DIR`, no `N64_ROM_DIR`) |
| n64-rom-app | 6 pass |
| n64, n64-bank, n64-capture-v2, n64-rare, n64-real | pass; every real-set test skipped (no rips here) |
| chip-worker | 34 pass |
| capture-golden | 1 pass |
| modules (93), controls (3), pwa (6), changelog-check (8), sounding | pass |
| package | 3 store tests fail on `src/ui/note-editor.js:523` "Claude Code" only (known, fixed on local main `a1d0e6c9`) |

Not run: Playwright, the full `night-roll` suite, anything in a browser.

## Blockers (merge gate, not code defects)

### B1. The real-file gate has not run

Plan §8.9 / N11: "A path with no real run does not merge to main." Both
guarded tests in `tests/n64-rom.test.mjs` (the USF answer key, the
`N64_ROM_DIR` check) skip without his files, and nothing on the branch records
a run. Every passing test is on `make-test-rom.mjs`, written with the finder
and sharing its assumptions (see T1).

Fix: run `N64_USF_DIR=… N64_ROM_DIR=… node tools/run-tests.mjs n64-rom n64-real`
on his machine and paste the `ℹ` log lines into the plan or open-items.

### B2. The door's worker path has never executed

The vm harness has no `Worker`, so every app test goes through
`prepareBackupInline`. Untested anywhere:

- the `n64prepare` branch of `self.onmessage` in `tools/chip-worker.mjs` (L663-674);
- `prepareBackupInWorker` (File handed to a module worker, progress, transfer back, terminate);
- a `File` structured-cloned to a worker inside the iPad's WKWebView.

Fix: pull the branch body out as an exported `handleN64Prepare(q, post)` (the
way `handleStream`/`handleWant` are) and test it in `tests/chip-worker.test.mjs`
with a synthetic backup as `bytes` and as a Blob. Then one import in Brave and
one on the iPad dev build with the 64 MB synthetic file, reading the log line.

### B3. Doc sweep and native parity are not on the branch

- CLAUDE.md checklist item 6 / plan §10 "Docs + gate": no mention of
  `rom.mjs`, `music-image.mjs`, the `n64music` kind or the door in
  `NIGHT-ROLL.md`, `tools/n64/INTEGRATION.md`, `tools/README.md` (one line per
  script: three new scripts), `WEB-SESSION.md` or `open-items.md`.
- Plan §9: "Web and native merge together." Native (`nr-capture.mjs`,
  `Capture.swift`, the store apps' `check-release.sh` AUDIO_EXT) is not built.
  If web is to ship first, say so in open-items as his decision to veto.

## High

### H1. A stored song's track number is the row index, not the sequence id

`CHIPS.n64music.run` and the worker runner resolve track `n` as
`parsed.ids[n - 1]` (`src/audio/chip.js:847`, `tools/chip-worker.mjs:362`), and
`impTrackPlan` gives `slot: i + 1`. That `n` is what `idbNsfPut` and
album.json keep per song.

The row list is a product of `musicRows`' rules (effects left out, aliases
dropped). When those rules change (phase B, the variation bit, a fixed
effects test) and the same backup is imported again, the new image replaces
the album's bytes (`first ? sess.bytes : null`, capture.js:780) while songs
captured earlier keep their old `n` — and silently play a different sequence.

Fix: make the number the game's own. `slot = id + 1` in `impTrackPlan` when
`parsed.ids` exists; `run` / the worker runner / `capture` call
`sequenceOfRom(set, n - 1)`; `disabled` looked up by id. It also matches the
row name ("Sequence N"). Do it before the first image is kept on his devices —
afterwards it is a stored-data migration.

### H2. No golden pins USF or backup capture output

`tests/capture-golden.test.mjs` covers nsf, gbs, spc, vgm, psf, psf2 — no usf,
no n64music. The branch moved the USF capture body into `n64SeqCapture` and
swapped four `rdramOf(set.state)` sites for `ramOf(set)`; the only tests that
would notice a change in real USF output (`n64-real`) skip without rips.

By reading, the refactor is safe:

- `n64SeqCapture` is a verbatim move; the one edit is the log label
  (`"usf " + parsed.fileName` passed in).
- `loadUSF` returns `{rom, state, tags, order, top}` — no `ram` key — so
  `ramOf(set)` is `rdramOf(set.state).ram` for every USF set.
- `render.mjs:60`'s new `(opts.set.ram || opts.set.state)` is unchanged for USF.

Fix: add `usf` and `n64music` entries to capture-golden. The "answer key" test
already builds a USF-shaped set in memory; feed it and the image through
`n64SeqCapture` and pin the SHA. And run `n64-real` once with `N64_USF_DIR`
before merge (same run as B1).

## Medium

### M1. A failed worker ends the import; nothing times out

`prepareBackup` falls back to inline only when `new Worker` throws. A worker
that fails to load (`onerror`: offline with the `?v=Date.now()` cache-bust, a
module 404 in the iPad bundle — "iPad bundle differs from web") rejects with
"the game file's worker failed", and a worker that never answers leaves
"Reading the game file… 5 %" forever.

Fix: on `onerror` before any `n64done`, resolve `null` when `src` is a File (or
a view not yet transferred) so the inline path runs; add a no-progress timeout
(say 60 s) that terminates and refuses with a plain line.

### M2. `n64music` is missing from two kind tables

- `src/audio/loudness.js:44` `SYNTH_MATCH_DB` has `usf: -5.8`, no `n64music`
  → 0 dB: synth voices against console audio sit 5.8 dB off for backup albums.
- `src/audio/voices.js:841` `INST_CHIPS` lacks it → a backup album never
  offers its game instruments.

Fix: `n64music: -5.8` (same renderer). Add to `INST_CHIPS` only once the
instrument extractor reads an image; until then note it in open-items.

### M3. Memory: two places hold more than the plan says

- `nativeOpenUrl` (hub.js:479): the 32 MB refusal runs after
  `fs.readFile` has already brought the whole base64 string into the page; it
  saves only the `atob` and the array.
  Fix: `fs.stat` first; over 32 MB with a `.z64/.n64/.v64` name → refuse
  before reading. Keep the head sniff as the second check.
- Zipped backup: plan §5 says "drops the zip reference first". The picker
  handler's `loaded` array still holds the zip's bytes while the inflated copy
  is prepared. The inflated buffer itself is transferred, not copied (it owns
  its buffer) — good.
  Fix: in `openPickedFiles`, when a backup head is among the entries, empty the
  caller's zip entry (`f.bytes = null`) before `prepareBackupsIn`.

### M4. Store-wording tests are masked on this branch

The three `package --store` tests stop at the known note-editor line, so
"every wording rewrite matched" and "help and index name no game" never
reached the new Help text. The guard itself collects all violations and
reported only the known one, so the new strings pass `STORE_FORBIDDEN`.

Fix: rebase on (or merge) `a1d0e6c9`, rerun `package`.

## Test quality (T)

### T1. The fixture and the finder share one author's picture

Never exercised by any test:

- `sampleTableFor`'s second loop (tbl not within 0x1000 after the ctl) — every
  fixture puts it 0x40 or 0x400 after;
- a tbl before its ctl; a tbl whose entries do not repeat (it then passes
  `plausibleALSeqFile` and becomes a ctl candidate);
- `pairs.length > 1`, the `direct` tie-break, `ambiguous: true`;
- `dialectTie` reaching rows (sm64 has one dialect; dead until phase B);
- `musicRows`' unreadable and alias branches;
- `impCaptureAll` actually skipping a disabled row (the app test asserts only
  `cap.disabled`);
- `impBackupTitle`'s published-album branch; `prepareBackupsIn` (zip entry);
  the native 32 MB refusal.

The 64 MB speed test (120 ms here) is a best case: LCG filler never passes the
raw-byte pre-filter, so it measures the scan and no candidate work. A real
cartridge's tables and zero runs decide the true number — B1's log line.

Fix: add fixture options `tblBefore`, `tblFar`, `monotonicTbl`, a second
ctl/tbl pair of the same count, and one test each; a Capture-all test on the
test image asserting three songs land and row 3 stays "–".

### T2. Small

- The 8 s bound in the speed test can flake on a loaded CI runner; assert the
  log line and print the time, or raise the bound.
- `isBackupHead` / `BACKUP_MAX_BYTES` / the too-big sentence in
  `src/import/backup.js` and `isMusicImageHead` in chip.js duplicate
  `rom.mjs` / `music-image.mjs` constants (rightly — the sniff runs before the
  modules load) with no test tying them. One assert each in n64-rom-app.

## Low

- **L1.** `CHIPS.n64music.capture` ignores its `parsed` argument and reads
  `sess.nsf` (chip.js:856). If two images ever share a session (multi-file
  set), file 2's rows capture file 1's sequences. Use
  `parsed && parsed.set ? parsed : sess.nsf`.
- **L2.** `sampleTableFor`'s far scan returns the first header with the ctl's
  count. Collect all; more than one → that pair is ambiguous (refuse), in line
  with "never guess". Validation by `readBank` reads ctl data only.
- **L3.** Backup wording leaks from the rip path: every backup render warns
  "reverb state not in this rip" (`reverbFor`, since `res.reverb === null`);
  the ⚠ diagnostic line prints "@rom 1a2b3c"; bank errors say "in this ROM
  image". Pass `opts.reverb: null` from the n64music render (the status line
  already says "dry"), and reword the two strings ("@file", "in this music
  image").
- **L4.** The self-check failure shows "the music image does not read back as
  the files found (self-check)". Show `NO_MUSIC` and put the detail in the log.
- **L5.** `impBackupTitle` awaits `albumMetaFor` (a network read, no timeout)
  before the import sheet opens, and offline it sets `albumMetaFor.lastFail`
  for a folder that has no album.json by design. Race it against ~2 s, or
  check `navigator.onLine` first; clear `lastFail` after.
- **L6.** `sequenceOfSet(imageSet)` dies with a TypeError inside
  `miniSequenceId`. One line at its top: `if (set.image) throw new Error("a
  music image has no mini: use sequenceOfRom")`.
- **L7.** Plan §4: a capped length shows "10:00+". `capped` is in the meta but
  nothing reads it.
- **L8.** `findSm64Music` copies every candidate file's entries
  (`rom.read`) before the trial parse; a decoy with large entries can copy
  tens of MB in the worker. A sequence addresses itself with 16-bit offsets:
  skip entries over 0x10000 before reading.

## Checked and found sound

**The backup is never stored.** After the door every consumer sees
`{name: "<base>.n64music", bytes: image}`: `S.nsfSess.bytes`, `idbNsfPut`,
the archive upload (`n64/<slug>.n64music`), the chip cache and the worker's
`RUNNERS.n64music` all take the image. `chipKindOf` returns null for a raw
backup (tested). `GAME_AUDIO` blocks `.z64/.n64/.v64/.n64music/.usflib` from
any package (tested). The image's meta keeps the backup's file name and
header name — his private data, like a rip's tags.

**Memory.** Picker and drop: four bytes sniffed with `File.slice`, the File
goes to the worker unread; one copy lives in the worker, normalised in place
(`normalizeRom` returns a view on the same buffer — tested), chunks are views
until `writeMusicImage`; the image comes back by transfer and the worker is
terminated. A page-side `Uint8Array` is transferred when it owns its buffer.

**B2 round trip.** One container, one loader: `prepareRom` itself reloads what
it wrote before listing rows, and self-checks that the image alone locates the
same seq/ctl/tbl. Fresh and stored images give byte-identical MIDI (tested).

**The two traps.** `sequenceOfRom` never calls `duckedChannels`,
`parkedPlayerIo` or `miniSequenceId`, and requires `set.image && set.meta`.
`renderRare` is reached only when `result.driver === "rare"`, which
`parseSequence` never sets; it also throws on a set without `state`. No
`set.state` / `set.top` read is reachable from the image path (bank.mjs
`readBank`/`findAudioFiles` take the ROM only; `ootMemory` and `locateEAD` go
through `ramOf`).

**Refusals.** Wrong magic, over 80 MB (size only), no layout, two validated
layouts, an ambiguous ctl/tbl pair, no playable row: each refuses with its
line; a refused file opens nothing (tested). Byte order comes from the first
word, never the extension.

**No per-game knowledge.** `rom.mjs` and `music-image.mjs` hold no game name,
code or address; the header name only titles the album; the dialect is by
trial parse. (`EXPECT = {35: "sm64"}` is in a guarded test, not the engine.)

**Repo rules.** `src/import/backup.js` has no top-level state or side effects,
is in modulepreload, `sw.js` APP_MODULES (nr-v63) and devtools; `modules` and
`controls` pass. Help entry, HELP.md, drift keywords, CHANGELOG line,
ai-parity row and the "Ask: not applicable" commit line are present. New user
text says "game backup" / "game file", never "ROM", and names no game.

## Resume here (fix pass, 2026-12-01, before a reboot)

Done (branch `n64-rom`, pushed):

- `cc6395d4` H1 — slot = sequence id + 1 (impTrackPlan when `parsed.ids`); run/capture/worker call
  `sequenceOfRom(set, n - 1)`; disabled by id; L1 (capture reads `parsed` when it has a set). Test: a
  changed row filter keeps every kept song's sequence.
- `26a9f955` B2/M1/L4 — `handleN64Prepare(q, post, importFn)` exported + tested (bytes and Blob);
  `prepareBackupInWorker`: never started (onerror / 20 s silence) → inline with a plain line when the
  backup is still the page's, transferred buffer → plain refusal; 60 s stall → "stopped answering".
  Self-check failure shows NO_MUSIC, detail to the log.
- `1e69c354` M2 (SYNTH_MATCH_DB only — INST_CHIPS NOT added: the extractor reads no image yet, so a
  backup album would offer a library that does not exist; needs an open-items line), M3 (fs.stat
  before readFile; zip bytes dropped before prepare), L2, L3, L5, L6, L8. L7 n/a: rows show no length.
- `4af146ff` H2 — usf + n64music goldens; usf recorded on 690e70c4 (pre-branch) and equal today.
- `558e0b5a` WIP — make-test-rom options `tblAt`, `monotonicTbl`, `zeroRuns`.

In progress: step 5 (test gaps). Left to write: tbl before ctl / far tbl / two far tbls refuse (L2);
a second ctl with no own tbl (direct tie-break picks the real pair) and two direct pairs (refuse);
monotonic tbl as a ctl candidate; musicRows alias + unreadable (mutate `set.loc.sequences`);
Capture all skips the disabled row (fresh app, real setTimeout as capture-golden does); zip path
(stored entry, hand-built as player.test.mjs does); native 32 MB refusal via `fs.stat`
(night-roll.test.mjs's Capacitor stub shape); impBackupTitle published-album branch; L3 no
reverb warning; T2 constant ties; 64 MB `zeroRuns` speed figure (assert the log, print the time).

Then: step 6 cherry-pick a1d0e6c9 + `package` tests; step 7 doc sweep (NIGHT-ROLL.md,
tools/n64/INTEGRATION.md, tools/README.md, WEB-SESSION.md; not open-items.md); step 8 Brave check.

Gotchas: the vm harness has a fake clock (`app.tick(ms)`), no Worker, no location (`S.APP_BASE`
must be set to build the worker URL); music-image meta carries the prepare ms, so compare images
by meta-sans-ms + ranges. Golden recordings: scratch script `golden-n64.mjs <root> usf|n64music`
over `git archive` trees.

**Update: fix pass finished.** Steps 5–8 done: `d6b610b6` (T1/T2 tests), cherry-pick
`0968e987` (= main's a1d0e6c9, `package` 7/7 and `player` 36/36 green), doc sweep (B3). Brave on
127.0.0.1 (64 MB synthetic backup through File → Import's input): worker path ran (prepare 98–104 ms),
4 rows, Sequence 3 disabled, "1 sound-effect sequence left out"; one capture stored the 1796-byte
image as track 2 (= Sequence 1); after a reload a silent render from the stored image gave
Sequence 1, no warnings. Origin storage restored. Still open for merge: B1 (real files), native (§9),
open-items lines (INST_CHIPS for images; L7 "10:00+" has no UI to show it).
Gotcha: `python3 -m http.server` drops bursts of module requests (listen backlog 5); use a server
with a deeper backlog for browser checks or the import fails with "couldn't load module".
