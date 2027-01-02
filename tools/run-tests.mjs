#!/usr/bin/env node
// npm test: every vm test file, one at a time (his CPU is his instrument —
// never in parallel), and EVERY file runs even after one fails. The old
// `a && b && …` chain stopped at the first failing file, so a missing local
// rip (ps2-real) silently skipped gestures, bridge, modules… (2026-10-03).
// Exit code: 1 if any file failed, after printing which ones.
import { spawn } from "node:child_process";
import { mkdtempSync, readFileSync, existsSync, rmSync, readdirSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const FILES = [
  "night-roll", "nsf", "register-stream", "import-set", "album-order", "gbs", "gbs-chip", "nes-chip", "vgm", "vgm-real",
  "psx", "psx-real", "psx-smds", "psx-capture-v2", "psx-voices", "psx-instr", "psx-render", "ps2", "ps2-real", "spc",
  "spc-real", "spc-render", "spc-preview", "midi-count", "import-audit", "library-test", "import-check", "read-again", "spc-undrum", "n64", "n64-real", "n64-bank",
  "n64-rare", "n64-capture-v2", "sounding", "chip-worker", "instruments", "instruments-export",
  "instruments-sf2", "gestures", "bridge", "ai", "annotate", "ask-storage", "pwa", "package", "m3u-real",
  "migrate-rollnotes", "modules", "controls", "boot-order", "quiz", "theory", "ask-forward", "ask-history",
  "theory-harmony", "multi-file-chip", "capture-diff", "spc-rip", "loudness", "volume-jumps", "first-play-level", "export-everything", "empty-track-voice", "usage", "pickup", "push", "player", "effects", "replace-real", "capture-golden", "capture-worker", "capwork", "import-freeze", "player-help", "player-at-rest", "lists", "covers-match", "covers", "listen", "player-view", "player-render", "player-starters", "starter-sources", "player-demo-albums", "demo-albums", "changelog-check", "store-declare-check", "changelog", "prepush", "no-game-data", "data-safety", "libname", "credit", "fake-idb", "songstore", "starter-import", "part-writer", "own-beat", "own-font", "tempo-map", "capture-tempo", "psx-stream", "lint-tests", "relay", "mac-dictation", "mic-record", "connect", "storage-space", "archive-worker", "archive",
  "suno", // Remix with Suno: the helper and the window
  "mixer-fx", // Mixer effects (night-roll#62)
  "stems", // Stems export (night-roll#60)
  "formats", // one real file per accepted format + the guard (to-do #1993)
  "scopes", // the Retro Player's Scopes view (retro-player#16)
  "loop-after-reread", // a song read again plays to its real end, whatever loop note the old reading left (to-do #4292)
  "song-ends", // where a captured song ends and repeats, console by console (to-do #4298)
  "retro-review", // what a new user's walk through the Retro Player found (to-do #2762)
  "blind-test", // the Retro Player's blind test: the round, the points, and no name given away (retro-player#25)
  "discover", "discover-catalogue", "discover-store", "catalogue-no-changes", // the Retro Player's Discover tab and the licences of its music (retro-player#28)
  "find-nicks", // Find a game: the short names players use, one game under two names (to-do #3099)
  "find-game", // the Retro Player's Find a game: names, spelling, what he has, the way back from a web search (to-do #3075)
  "retro-front", // the Retro Player's front page: its rows, today's pick, what a start shows (retro-player#24)
  "retro-lanes", // every song's voices as lanes in the Retro Player, or the note grid (retro-player#33, to-do #2829)
  "retro-ipad", "retro-ipad-player", "retro-ipad-library", "retro-wide", "retro-phone", // the Retro Player at iPad size: its own rules stay in iPad-only queries (to-do #2684)
  "two-taps", // a file tapped in Files or shared plays by itself, harmful zips, the top of the Library (retro-player#30, to-do #2970)
  "open-in", // the Retro Player's Open in Night Roll and the example both apps read (retro-player#31)
  "rating", // the Retro Player's good moment for the App Store's rating prompt (to-do #2655)
  "ps-first-sound", // PS1 / PS2 first sound within 3 s of Play, timed (night-roll#29)
  "song-versions", // a song in two versions, 8-bit and 16-bit: the link, the switch, one version at a time (nr#139)
  "system-names", // no game-system or maker name outside src/systems.js, and none in a package made with the switch off (to-do #2696)
  "learning-rule", // Learning mode never prints, exports or tells the AI a key or meter he did not set (to-do #2934)
  "score-read", // the page reads as a musician writes it: triplets, beams, bar lines, staff names (to-do #2939)
  "score-drums", // a drum hit is written up to the next one in its beat (to-do #3152)
  "score-clefs", // a part has the clef its player reads (to-do #3179)
  "metronome", // the click on the ruler's beats, and the beat Play begins on (to-do #4197)
  "asks-first", // typed words in the floating annotation window, and captures on their way to GitHub (to-dos #3779, #4092)
  "tap-hold", // a tap, a hold and the ▾ of every control with a menu; one gear (to-do #2639)
  "parity-check", // the web version and the iPad app against the one list of what is on screen (parity/list.json, to-do #2638)
  "shared-tests-check", // the shared tests' format, and the rule that a change people can see needs its row and test
  "shared", // the shared tests themselves (parity/tests), the same ones the iPad app plays (to-do #2640)
];
// No --test-force-exit: its process.exit() in the test child drops results
// still buffered for the parent's pipe (async on macOS) — night-roll reported
// 579–599 of its tests with "fail 0" (2026-10-08). A wedged file is killed below.
// Files here write how many tests they registered (NR_TEST_COUNT_FILE); a run
// that reports fewer fails.
const COUNTED = new Set(["night-roll"]);
// Files run in slices of this many tests, one process each (NR_SHARD in the
// file): Node never frees a vm.SourceTextModule, so each createApp stays in the
// heap until its process ends, and night-roll whole ran out of the CI runner's
// 4 GB heap (2026-12-05). The busiest 150-test slice peaks under 2 GB.
const SHARDED = new Map([["night-roll", 150]]);

// The pre-push hook's subset (tools/prepush.mjs, `--fast`): the files that guard
// what turned CI red most (module wiring, snapshots, the vendored AI library,
// the changelog, the test lint) and stay cheap. CI runs everything.
const FAST = ["modules", "boot-order", "pwa", "changelog-check", "store-declare-check", "prepush", "no-game-data", "lint-tests", "ai", "controls", "loudness", "player-help",
  "ask-history", "capture-golden", "package", "parity-check", "system-names", "shared-tests-check", "shared"];
for (const f of FAST) if (!FILES.includes(f)) throw new Error("run-tests: FAST names " + f + ", not in FILES");

// A test file on disk that is not in FILES never runs anywhere (psx-stream sat
// unrun until 2026-12-11): refuse to start until it is listed.
const onDisk = readdirSync(new URL("../tests/", import.meta.url)).filter(f => f.endsWith(".test.mjs")).map(f => f.replace(/\.test\.mjs$/, ""));
const unlisted = onDisk.filter(f => !FILES.includes(f));
if (unlisted.length) {
  console.error(`✖ tests/${unlisted.join(".test.mjs, tests/")}.test.mjs: not in tools/run-tests.mjs FILES — add it there`);
  process.exit(1);
}

// args: test names or paths ("tests/night-roll.test.mjs"); an unknown one is an
// error — a path once filtered to zero files and still printed "all test files passed".
//   --fast              only FAST (the pre-push hook)
//   --update <names>    re-record the named files' snapshots (tests/snapshot.mjs)
const args = process.argv.slice(2);
const FAST_RUN = args.includes("--fast"), UPDATE = args.includes("--update");
const badFlag = args.filter(a => a.startsWith("--") && a !== "--fast" && a !== "--update");
if (badFlag.length) { console.error(`✖ unknown option(s): ${badFlag.join(", ")} (--fast, --update <names>)`); process.exit(1); }
const only = args.filter(a => !a.startsWith("--")).map(a => a.replace(/^.*\//, "").replace(/\.test\.mjs$/, ""));
const unknown = only.filter(x => !FILES.includes(x));
if (unknown.length) {
  console.error(`✖ unknown test file(s): ${unknown.join(", ")}`);
  process.exit(1);
}
// the files that own a snapshot (tests/snapshot.mjs) — --update means nothing to any other
const SNAPSHOT_OWNERS = ["boot-order", "capture-golden", "data-safety"];
if (UPDATE && only.some(x => !SNAPSHOT_OWNERS.includes(x))) { console.error(`✖ --update: ${only.filter(x => !SNAPSHOT_OWNERS.includes(x)).join(", ")} has no snapshot (snapshot owners: ${SNAPSHOT_OWNERS.join(", ")})`); process.exit(1); }
if (UPDATE && (!only.length || FAST_RUN)) { console.error("✖ --update needs the test names whose snapshots to re-record, e.g. --update boot-order"); process.exit(1); }
if (UPDATE && process.env.CI) { console.error("✖ --update never runs in CI: snapshots are re-recorded locally and committed with the change"); process.exit(1); }
const failed = [];
const tmp = mkdtempSync(join(tmpdir(), "nr-tests-"));
// Every file runs in its own process group, and anything that ends this
// runner kills that whole group: `node --test` runs the file in a CHILD
// process, so killing only the direct child (spawnSync's timeout, or a perl
// alarm on this runner) left a wedged test spinning on its own. Four of them
// ran at 100% CPU for 1–4 days and took ~95 GB until Josh found them (2026-10-09).
let current = null;
const killGroup = () => { if (current && current.exitCode === null) { try { process.kill(-current.pid, "SIGKILL"); } catch { /* already gone */ } } };
for (const sig of ["SIGALRM", "SIGTERM", "SIGINT", "SIGHUP"]) process.on(sig, () => { killGroup(); rmSync(tmp, {recursive: true, force: true}); process.exit(1); });
process.on("exit", killGroup);
const runFile = (args, env) => new Promise(resolve => {
  current = spawn(process.execPath, args, {stdio: "inherit", env, detached: true});
  let timedOut = false;
  // a file that wedges (a failed assertion skipping a teardown once hung
  // night-roll with no failure printed) is killed and counted as failed
  const t = setTimeout(() => { timedOut = true; killGroup(); }, 300000);
  current.on("exit", (status, signal) => { clearTimeout(t); killGroup(); resolve({status, signal: timedOut ? "SIGKILL (timeout)" : signal}); });
});
// one process: true when it passed (and, for a COUNTED file, reported every
// test it registered); total = the file's whole test count when it wrote one
const runOne = async (f, shard) => {
  const tag = shard ? `${f}#${shard.k}` : f;
  const tap = join(tmp, `${tag}.tap`), countFile = join(tmp, `${tag}.count`);
  const args = ["--experimental-vm-modules", "--test", "--test-reporter=spec", "--test-reporter-destination=stdout",
    "--test-reporter=tap", `--test-reporter-destination=${tap}`, `tests/${f}.test.mjs`];
  // TZ pinned: local time in tests reads the same on the Mac and on the CI runner
  const env = {...process.env, NR_TEST_COUNT_FILE: countFile, TZ: "UTC"};
  if (UPDATE) env.NR_UPDATE_SNAPSHOTS = "1"; else delete env.NR_UPDATE_SNAPSHOTS; // never inherited: a plain run compares
  if (shard) env.NR_SHARD = `${shard.k}/${shard.size}`;
  const r = await runFile(args, env);
  const [registered, total] = existsSync(countFile) ? readFileSync(countFile, "utf8").trim().split(/\s+/).map(Number) : [NaN, NaN];
  if (r.status !== 0) { if (r.signal) console.error(`\n✖ ${tag}: killed (${r.signal}) — wedged or over 300 s`); return {ok: false, total}; }
  if (!COUNTED.has(f)) return {ok: true, total};
  const reported = +((existsSync(tap) ? readFileSync(tap, "utf8") : "").match(/^# tests (\d+)$/m) || [])[1];
  if (!(registered > 0) || reported !== registered) {
    console.error(`\n✖ ${tag}: ${registered} tests registered, ${reported} reported — results went missing`);
    return {ok: false, total};
  }
  return {ok: true, total};
};
// --fast with names: FAST plus those names; names alone: just them; nothing: every file
// (a sharded file named with --fast is left to CI: night-roll alone is minutes)
const pick = FAST_RUN ? new Set([...FAST, ...only.filter(x => !SHARDED.has(x))]) : only.length ? new Set(only) : null;
if (FAST_RUN && only.some(x => SHARDED.has(x))) console.log(`--fast: ${only.filter(x => SHARDED.has(x)).join(", ")} left to CI (sharded, minutes long)`);
for (const f of pick ? FILES.filter(x => pick.has(x)) : FILES) {
  const size = SHARDED.get(f);
  if (!size) { if (!(await runOne(f)).ok) failed.push(f); continue; }
  // the first slice reports the file's total; a slice that dies before writing
  // it still lets the later slices run, planned from the last known total
  let ok = true, total = NaN;
  for (let k = 0; k === 0 || k * size < total; k++) {
    const r = await runOne(f, {k, size});
    if (r.total > 0) total = r.total;
    if (!r.ok) ok = false;
    if (!(total > 0)) { console.error(`\n✖ ${f}#${k}: wrote no test count — the remaining slices cannot be planned`); ok = false; break; }
  }
  if (!ok) failed.push(f);
}
rmSync(tmp, {recursive: true, force: true});
if (failed.length) {
  console.error(`\n✖ ${failed.length} test file(s) failed: ${failed.join(", ")}`);
  process.exit(1);
}
if (UPDATE) console.log(`\n✔ re-recorded snapshots for ${only.join(", ")} — review \`git diff tests/\` and commit them with the change`);
console.log("\n✔ all test files passed");
