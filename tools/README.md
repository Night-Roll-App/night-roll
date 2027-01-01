# tools/ — one line per script

Node scripts, no dependencies beyond Node itself (the vendored acorn is for
the split checker). The query tools load songs THROUGH the app's own parser
(the vm test harness) and report what IS in a file — never a chord name, a
key, or a classification: facts are the tools' job, findings are the
analyst's. Paths below are referenced from WEB-SESSION.md, NIGHT-ROLL.md,
`tools/package.mjs` and the chip worker, so scripts stay where they are.

## Query tools (facts only)

| Script | Does |
|---|---|
| `at.mjs <song> <bar.beat> [--span]` | Everything sounding at a moment or across a span, per track; onsets vs notes still ringing. |
| `span.mjs <song> <from> <to>` | All events in a range, per track, plus the span's pitch-class SET (not a chord name). |
| `pitch-census.mjs <song> [--track]` | Every pitch class present (count + sounding duration) and which are ABSENT. |
| `song-diff.mjs <old.mid> <new.mid>` | Per-track added / removed / changed notes, grouped by bar. |
| `annotations.mjs <song> [--type]` | Annotations resolved to bar.beat with spans, plus anomaly flags. |
| `loop-targets.mjs <song>\|--all` | Loop point, target, and what every track plays at the target. |
| `loop_target_bass.mjs` | Scores the "bass at the loop target is the tonic" hypothesis — only for songs whose key is already recorded (spoiler-safe). |
| `sounding.mjs` | Sounding-pitch offsets for sequence-chip captures (PS1, N64): typed note vs what the sample plays. |
| `percussion-census.mjs --album <console>/<slug>\|<files>` | PS1/PS2: per channel group, whether the capture's kitify marks it kit and by which rule (or `melodic bank`: a drum table kitify measured as pitched), with each program's sample facts (one-shot, root confidence, flatness, harmonicity); rips cached like `recapture.mjs`. |
| `kit-guess.mjs` | Guesses which drum index is kick / snare / hats from rhythm alone. |
| `query-lib.mjs` | The shared loader the query tools are built on. On a capture with its own beat, `doc.grid` (the Learning ruler) makes parseBQ/fmtBQ count the ruler's bars. |
| `vm-flag.mjs` | Import first in any directly-run tool: re-execs Node with `--experimental-vm-modules`. |

## Repo and app maintenance

| Script | Does |
|---|---|
| `build_help.mjs` | Generates `docs/HELP.md` from `help/help.html` + the help tabs in index.html. Never edit the output. |
| `system-names.mjs [package]` | Lists every game-system or maker name a person could read outside src/systems.js (the repo), or in a package made with `package.mjs --plain-names`. |
| `dump-ask-actions.mjs` | Prints the act registry (src/ask/actions.js, the iPad-only actions too) as JSON: the iPad app's `Tests/Fixtures/ask-actions.json`, from which it generates its own action list. |
| `build_ask_help.mjs` | Writes Help → AI's "AI commands" rows into `help/help.html` (between the ask-commands markers) from the act registry (src/ask/actions.js); run it after adding an action, then `build_help.mjs`. A vm test fails while the rows are stale. |
| `build_manifest.mjs` | Builds `albums/manifest.json` by scanning `albums/*/` (titles from filenames + each `album.json`). |
| `make-bach-prelude.mjs [out.mid]` | Writes the Prelude in C starter from its notes as read off Bischoff's edition (1883); the same .mid goes to the iPad app's Resources/Starters. |
| `make-fur-elise.mjs [out.mid]` | The same for Für Elise, from Breitkopf & Härtel's edition (1888). |
| `starter-midi.mjs` | The .mid writer these makers share. |
| `make-moonlight.mjs [out.mid]` | Writes the Moonlight starter from its notes as read off the first edition (1802); the same .mid goes to the iPad app's Resources/Starters. |
| `dump_notes.mjs [dir ...]` | Writes `<song>.notes.txt` beside every .mid — plain-text dumps analysis sessions can read. Reads the sidecar's `pickup` (#1192): rows then start at `bar 0:`, as the app numbers them. A capture on its own beat (to-do #44) gets the app's own-beat dump: the Learning ruler's bars, byte-identical to the app's .notes.txt. |
| `musicxml-dump.mjs <song.mid> [--rollnotes f\|none] [--out f] [--parts shown\|all] [--txt]` | Export score / tab's MusicXML (and, with `--txt`, its ASCII tab files) for one song, headless through the app's own loader and writers — the ship checklist's file and the guitar app's round-trip fixture. A key only where the song's own rollnotes declare one. |
| `musicxml-check.sh <file.musicxml> [...]` | Validates MusicXML against the W3C 4.0 XSD vendored in `tests/fixtures/musicxml-xsd/` (xmllint `--nonet`, the schema's own catalog). Exit 0 = well-formed and schema-valid. |
| `album-order.mjs [--write]` | Orders an album's songs by the game's own track order instead of alphabetically. |
| `credit-audit.mjs [root] [--names]` | Read-only: how many rip files under a folder carry a composer credit, per format, read with the importer's own readers (`credit.mjs`). |
| `import-set.mjs <zip\|dir\|file> --slug` | The app's Import → Capture all → Publish, headless (the same code the app runs, in the vm harness). |
| `discover/build.mjs <sources dir>` | Builds `albums/discover/`, the Retro Player's Discover music, from the makers' downloaded files (sha256 checked) through the app's own import; `discover/mmlgb.mjs` turns a .mml score into a .gbs |
| `discover/store.mjs <web folder>` | Which catalogue songs a store build may carry (the `store` field), and the check of a finished bundle: exit 1 on a held song, a missing or changed file; `--allowed` lists its music files for retro-player's check-release.sh |
| `discover/check.mjs` | The strict check of `albums/discover/catalogue.json`: licence, composer, source, hashes, credit on screen; exit 1 on any problem |
| `find-names/build.mjs [--check]` | `find-names/names.txt` (what players call a game, and games sold under two names) → `src/player/find-nicks.js`, as hashes, for the Retro Player's Find a game |
| `demo-albums/build.mjs [outDir]` | Builds the how-to videos' demo albums into `albums-demo/` — our own NES / Game Boy / SNES chip files of Josh's songs (read only from albums/compositions/nightroll), played by our own hand-assembled players (`score.mjs` cuts at his loop marker and maps tracks to voices, `gb.mjs` / `nes.mjs` / `spc.mjs` write each console's file; plan: docs/plans/2026-11-29-demo-albums.md). |
| `demo-albums/bundle.mjs` | Puts the three demo albums into `albums/<console>/<slug>/` as bundled, read-only albums (the default library beside the Starters): each zip through `import-set.mjs` (the app's own capture), plus the chip files in the album folder, `nsf.local: true`, track order, artist and composer in album.json; then the manifest. Run after `build.mjs`. |
| `demo-albums/preview.mjs [outDir] [secs]` | 10 s of each demo-album track as a .wav through the chip renderers (default tmp/demo-previews/), with each file's level, for an ear check. |
| `capture-diff.mjs <old.mid> <new.mid> [--json]` | The re-capture gate: SAME / VELOCITY / ADDED-TRACK / MOVED per song, with reasons, the first differing bar, and the events gained or lost. |
| `recapture.mjs [--console C] [--album A]` | Re-captures published chip albums from the archive into `/tmp/recap/` and writes a report (verdict, annotations, planned action per song); `--apply --album A` copies one album's planned replacements into albums/. |
| `nsf/dump-all.mjs <ff1.nsf> [--out dir]` | Builds FF1's songs from the NSF with its verified bar counts (`--out`: anywhere but the album). |
| `migrate-rollnotes-v2.mjs` | The one-time v1 → v2 batch migration of `*.rollnotes.json` (see `docs/annotations-v2.md`). |
| `spc-undrum.mjs` | One-time fix for SNES captures whose noise voice was merged into a drums track. |
| `package.mjs [--out <dir>]` | Assembles the product build (default `dist/night-roll-app/`) and refuses to ship anything that is not ours. |
| `verify-export.mjs <NightRoll-Export-folder>` | Checks a File → "Export everything…" dump: every file's size + sha256, each song's `.mid` re-parsed with the app's own `parseMidi` (note count == the draft's), rollnotes item count == the stored list's. PASS/FAIL per song and a total. |
| `run-tests.mjs [names] [--fast] [--update <names>]` | `npm test`: every vm test file, one at a time, every file even after a failure. `--fast`: the pre-push subset. `--update`: re-record those files' snapshots. |
| `scope-bench.mjs [--seconds 180] [--out <file>]` | The Retro Player Scopes' 3 minute run (retro-player#16 AC5): silent headless Chromium (`--mute-audio --disable-audio-output`), a real song with Scopes on; per-frame drawing cost, audio underruns (`playbackStats`), the background pause. Exit 1 over budget. The 10 s version is `tests/e2e/scopes-cost.spec.mjs`. |
| `gen-manifests.mjs [--check]` | Writes the module lists (index.html modulepreload, sw.js APP_MODULES/AI_MODULES/PRECACHE/MODULES_HASH, src/devtools.js) from src/ and vendor/ai. Run after adding or deleting a module. |
| `no-game-data.mjs [--staged|--history]` | Story #30 AC5: fails when a game file is tracked (ROM/disc/rip extension, ROM or PSF header under any name, binary over 1 MB) outside `albums-demo/` and `tests/fixtures/free/`. Run by the pre-push hook and `.github/workflows/no-game-data.yml`; `--history` lists such blobs anywhere in history (informational). |
| `make-click-fixture.mjs` | Writes `tests/e2e/fixtures/click-500ms.wav` (48 kHz mono 16-bit, 24000 frames, a 2 ms burst at frame 0): the looping fake microphone of `tests/e2e/mic-record.spec.mjs`. |
| `parity-check.mjs [--other <path>] [--dump] [--add]` | Two versions, one list (to-do #2638): fails when this repo's screen and `parity/list.json` disagree: a listed control gone from the code, a control with no row, a file's count of controls changed, more unsorted controls than `unsortedMax`, or the iPad repo's copy of the list or of this script differing (when it is on this disk). The same file in night-roll-ipad. Run by `tests/parity-check.test.mjs` (in the pre-push fast set and CI). `--add` parks new controls in an unsorted row, which then fails until each has a real row. |
| `shared-tests.mjs check [--range A..B]` / `make` / `failing` / `touched <base>` | One set of tests for both Night Rolls (to-do #2640): the format and rules of `parity/tests/*.json`, played here by `tests/shared/driver.mjs` (`node tools/run-tests.mjs shared`). `check` fails on a step that names no row, a stale made page, or more untested rows than `untestedMax`; with `--range` (the pre-push hook on main, CI on a pull request) also when app code changed with no change in `parity/` and no commit line `Parity: same - <reason>`, or a new control has no test. `make` writes `parity/TESTS.md`, `parity/FAILING.md` and the songs' `.mid` (in night-roll-ipad also its test class, `Tests/UI/SharedUITests.swift`). The same file in night-roll-ipad. |
| `prepush.mjs [--install]` | The `.githooks/pre-push` gate: changelog, module lists, AI library, split rules, fast vm tests (~45 s), and refuses a push to main while main's latest completed `tests` run on GitHub is red (`NR_FIX_RED_MAIN=1 git push` when the push is the fix; gh missing/offline/slow warns and allows). `--install` sets core.hooksPath. |
| `changelog-check.mjs [--range A..B]` | CI gate: fails when a commit range touches app code but neither CHANGELOG.md nor a `changelog.d/<slug>.md` fragment changed (exempt: tests, docs, tools, song saves, `Changelog: none — <reason>` commits). Same file copied into every app repo's tools/. |
| `store-declare-check.mjs [--list] [--asc] [--show]` | Pre-upload gate (to-do #1251, App Review 2.3.1 "hidden features"): lists the import formats and file readers in a store app's code (document types, pickers, archive and chip readers) and fails when docs/store/description.txt or docs/store/review-notes.txt (else the live App Store Connect text, read only) does not name each one. Canonical copy here; the same file is copied into each store app's tools/ and run by its testflight.sh. |
| `changelog.mjs [--check \| --release "<heading>"]` | Changelog fragments (`changelog.d/<slug>.md`, `- ` lines): prints what is unreleased, checks fragments, and at release folds Unreleased + every fragment under `## <heading>` and deletes them (`npm run changelog:release -- 2026-12-17`). |
| `fix_keysigs.py`, `strip_tracks.py`, `trim_loops.py` | MIDI utilities: rewrite key-signature metas, delete tracks by app-visible index, trim a file to its first pass. |
| `icon-1024.swift` | Redraws the app icon at 1024 px. |
| `brand/make-icons.mjs [name] [--ios dir]` | Draws every app icon size and `icons/mark.svg` (the header mark) from one mascot in `docs/brand/mascots/sprites.json` (default Nocturno); `--ios` also writes the iPad AppIcon. |
| `brand/app-icon-sheet.mjs` | Renders `docs/brand/mascots/app-icons.png` (contact sheet) from `app-icons.json`: candidate icons for the suite's native apps (G = Night Roll Guitar, T = Night Roll Tuner; G5-G8 electric). |
| `brand/app-icon-ios.mjs <id> <dir>` | Writes one candidate from `app-icons.json` (e.g. `T1`) as a single-size iOS `AppIcon.appiconset` (1024 px opaque PNG + Contents.json) into `<dir>`. |
| `brand/{ear,drums,sprite-editor,game-maker}/icons.mjs` | Mascot candidates for the new apps (E, D, S, G; Josh #1656) into `docs/brand/mascots/<app>/`: icons.json, 1024/180/120 px icons, imagesets, contact sheet and pick page. Shared kit `brand/new-apps-kit.mjs`; rules in `docs/brand/mascots/new-apps.md`. |
| `brand/new-apps-overview.mjs` | All new-app candidates on one page: `docs/brand/mascots/new-apps-overview.png` / `.html`, labelled by app and id. |
| `brand/{drums,sprite-editor,game-maker}/round2.mjs` | Round 2 of the picked mascots (Josh #2065: D2a-d octopus, S1a-d chameleon, G4a-d beaver) into `docs/brand/mascots/<app>/round2/`, same outputs as round 1. |
| `brand/round2-overview.mjs` | Round 2 on one page, each row led by the round-1 drawing: `docs/brand/mascots/round2-overview.png` / `.html`. |

## Console audio

| Script | Does |
|---|---|
| `chip-worker.mjs` | The console render OFF the main thread: the Web Worker the app runs chip audio in (NES / Game Boy / SNES / PS1 / PS2 / N64). |
| `capture-worker.mjs` | An import's capture OFF the main thread: the module worker src/import/capwork.js sends each song to; it runs src/audio/capcore.js, the same code the inline capture runs. |
| `archive-worker.mjs` | Unpacks a .7z / .rar / .rsn OFF the main thread for src/import/archive.js: loads vendor/libarchive (WASM), takes the archive in pieces, lists, extracts the wanted entries in 4 MB blocks with progress; password / damaged / memory errors as codes. A solid RAR 4 (the usual .rsn) goes to `rar-solid.mjs` instead. |
| `rar-solid.mjs` | Reads a SOLID RAR 4 (the usual .rsn; libarchive refuses every file flagged solid) in plain JS for archive-worker.mjs: every file decoded in order in one pass (RAR 3 LZ, PPMd var.H, the six standard filters), each checked against its CRC32. Ported from rardecode (BSD-2) and Ppmd7 (public domain). |
| `worker-load.mjs` | `loadM`: loads a chip's pipeline modules in a worker, composed exactly like the page's chipModules (chip-worker and capture-worker). |
| `capture-bench.mjs <kind> <dir\|files> [--n K]` | Per-song capture time before (inline, on this thread) and after (in a real worker thread), each with the longest block this thread could not answer in, and whether the two MIDIs match. |
| `import-tap-probe.mjs [--rate 4] [--songs 8] [--files a.zip,b.zip] [--inline]` | Story #22 AC1: a two-zip SNES import in headless Chromium (CPU throttled, `?perf=1`, synthetic SPCs unless `--files`) with a tap every 300 ms; prints the input-delay HUD line, every tap's delay and the long tasks. `PW_CHROMIUM=<path>` picks the browser binary. Never in the test suite. |
| `chip-bench.mjs <kind> <file>` | Runs that same per-chip pipeline in plain Node for one song and prints timings and peaks; `--stream` times a register chip's fill session (ready, first 2 s, real-time factor). |
| `note-preview.mjs` | One held note through a sequence chip's own renderer (the tap preview). |
| `import-audit.mjs <album dir\|zip\|file...> [--all] [--below 90] [--tools dir]` | The import check, no AI in the loop: renders each song as the app plays it and through a reference emulator, scores the match (fixed thresholds; reasons: missing notes/voice, pitch/octave, tempo, offset, envelope/echo, balance, loudness, timbre), prints a short table + summary, writes a JSON report, exits 1 when a song is under the threshold; cached by file + engine hash. SNES today (`REFS`); `--tools` measures another engine tree (before/after a fix). |
| `library-test.sh run\|exact <albums folder>` / `library-test.mjs report <albums folder> --html <file>` | Every album of a folder of zips tested through the app's own import and player: one result a song (kept per file and code, so a second run only does what changed), a verdict an album, one page to read. `exact`: the NES, Game Boy and SNES songs next to a reference emulator, and with `NR_USF_PCM` set every Nintendo 64 song next to the game's own sound code (an N64 album not compared is never called good). NIGHT-ROLL.md "Library test". Thresholds and faults: `src/import/song-check.js` (the app tests its own imports with it); report and page: `library-report.mjs`. |
| `NR_USF_PCM=<program> n64/player-check.mjs <album.zip or folder> [--songs n] [--pick 3,7] [--secs s] [--list]` | Nintendo 64 albums as the Retro Player plays them against the game's own sound code: notes, time, level, colour, left and right, parts not played. The program is an emulator's sound output (`<program> <secs> <out.s16> <flags> <section files…>`, prints the rate; the flags are in the file's header); it is not in this repo. |
| `order-audit.mjs <zip\|rip folder\|export folder\|localstorage.sqlite3>... [--json]` | Per album: where its game order comes from (playlist / name / tag / slots / none), whether the order is just A–Z (a suspect), a playlist that leads with files the soundtrack tags leave out, and which tracks the import judges sound effects (#1629/#1631). Rips go through the app's own import in the vm (nothing captured); a phone library is read from an Export everything folder or a dev build's WebKit localstorage.sqlite3. Facts only. |
| `phone-library.mjs` | Library: a pulled phone's localStorage as `[[key, value]]` — from a dev build's WebKit `localstorage.sqlite3` (read-only; keep its `-wal` beside it) or an Export everything folder. Used by order-audit and kv-replay. |
| `kv-replay.mjs <localstorage.sqlite3\|export folder> [--report] [--kills N]` | The Retro Player's song-list move (src/platform/songstore.js) replayed on a phone's real keys in the vm, fake IndexedDB, 5,242,880-character localStorage: N, characters and SHA-256 of the moved keys before and after, writes to moved keys (must be 0), the relaunch's listed songs, kill points, ms. Numbers only; exits 1 on a mismatch. `--report`: storageReport() of the keys as they are. |
| `chip-ref/build.sh` | Builds the reference emulators import-audit and library-test use (SNES: refspc; NES and Game Boy: refgme) into ~/.night-roll-ref/ (game-music-emu, LGPL 2.1, at a pinned commit, never committed; system clang only). |
| `measure-loudness.mjs [--console C] [--album A] [--limit N]` | Measures each published capture song's console render (BS.1770 LUFS + peak) and its synth render, and prints before/after levels; `--apply --album <c>/<slug>` writes `nsf.tracks[base].loud` into that album.json only (the song gain, NIGHT-ROLL.md "Audio gain stages"). |
| `loudness-synth.mjs` | The sample-level model of the app's default synth path that `measure-loudness.mjs` measures "Hear the MIDI" with. |

## The AI bridge

| Script | Does |
|---|---|
| `claude-bridge.mjs` | Night Roll's shim onto the claude-bridge library in `vendor/ai/` — the server in front of local models and Claude Code, and its CLI (`--say`, `--status`, …). |
| `part-request.mjs <song.mid> --track <name> --bars <a>-<b> [--writer both\|amt\|claude-sonnet\|claude-opus\|claude-fable] [--dry]` | Write part from the terminal: the app's own `pwRequest()` builds the request, the Mac bridge's `/v1/parts` writes the takes, the app's validator reports each (writer, seconds, counts — never a pitch name). Needs the live bridge; refuses albums/compositions/. |
| `term-watch.sh` | The terminal session's watcher for the app's ⌨ Terminal tab: waits on the bridge's `/v1/terminal`, prints new messages and exits (or `WATCH RENEW` after ~105 min); run in the background and relaunch every exit — CLAUDE.md "Bridge + Terminal tab". |
| `ai-profile.mjs` | Night Roll's profile for that library: the system prompts and names the server used to hardcode. |
| `ai-sync.mjs` | Vendors the library (`Night-Roll-App/claude-bridge`) into `vendor/ai/` as a plain copy. |
| `suno-helper.mjs`, `suno/` | `npm run suno`: `suno-helper.mjs` is the command, `suno/helper.mjs` the server. Signs in to the user's own Suno account and makes the remixes for File → Remix with Suno… (`--check` lists what the account allows and spends nothing; `--install <bridge state folder>` puts the add-on for the iPad app there). |
| `link-sync.mjs` | Vendors Roundhouse's browser relay link (`board/src/Bridge/Link.js` + `AppRelay.js`) into `vendor/link/`; `--check` verifies the hashes. |
| `launchd/` | Keeps the bridge running on macOS as a launch agent (`install.sh`, README). |

## Per-console pipelines (capture engines)

Each folder is a complete offline pipeline — a CPU/driver emulator or
sequence parser, a note extractor, a `dump.mjs` CLI (`<rip> → .notes.txt +
.mid`), a test-file generator, and `RESEARCH.md` / `INTEGRATION.md` notes.
`docs/adding-a-console.md` is the checklist that produced them. A game's
identity may only choose WHERE to look; how the music sounds comes from the
file or the save state, never from a per-game table.

| Folder | Console, format |
|---|---|
| `nsf/` | NES — `.nsf` (6502 + APU register log; `LEARNING-6502.md` teaches the emulator). |
| `gbs/` | Game Boy — `.gbs` (SM83 + APU). |
| `spc/` | Super NES — `.spc` (SPC700 + DSP, BRR samples). |
| `vgm/` | Sega Genesis / Mega Drive — `.vgm` / `.vgz` (the file already is the register-write log). |
| `psx/` | PlayStation — SEQ/SEP + VAB, PSF (AKAO and the stock driver), SPU render. `capture-hash.mjs` hashes every song's capture (before/after gate); `verify-rip.mjs` scores a capture against a reference player's recording. |
| `ps2/` | PlayStation 2 — PSF2/minipsf2 (Square BGM/WD, Sony SQ/HD/BD). |
| `n64/` | Nintendo 64 — USF (EAD and Rare drivers, VADPCM). |
| `instruments/` | The driver-neutral instrument library: extract from any rip, verify, play, export to SF2/SFZ. |

## Module-split tooling

| Folder | Does |
|---|---|
| `split/` | `check.mjs` enforces the module rules of `docs/split-plan.md` §3.6 (layers, no top-level `let`, port imports); `move.mjs` and friends did the split. |
| `vendor/` | acorn (parser) for the checker — Node-only, never shipped. |
- tools/storage-measure.mjs — what a Retro Player library takes by kind (originals, as zips, captures, rendered audio) for a folder of rips, with the catalog's captures as the notes; facts only (night-roll#25).
- tools/usage-report.mjs — merge the web "Copy usage" JSON and the native usage.json into a ranked table of feature use (counts only).
