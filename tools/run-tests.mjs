#!/usr/bin/env node
// npm test: every vm test file, one at a time (his CPU is his instrument —
// never in parallel), and EVERY file runs even after one fails. The old
// `a && b && …` chain stopped at the first failing file, so a missing local
// rip (ps2-real) silently skipped gestures, bridge, modules… (2026-10-03).
// Exit code: 1 if any file failed, after printing which ones.
import { spawn } from "node:child_process";
import { mkdtempSync, readFileSync, existsSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const FILES = [
  "night-roll", "nsf", "register-stream", "import-set", "album-order", "gbs", "vgm", "vgm-real",
  "psx", "psx-real", "psx-smds", "psx-capture-v2", "psx-instr", "psx-render", "ps2", "ps2-real", "spc",
  "spc-real", "spc-render", "spc-preview", "import-audit", "spc-undrum", "n64", "n64-real", "n64-bank",
  "n64-rare", "n64-capture-v2", "sounding", "chip-worker", "instruments", "instruments-export",
  "instruments-sf2", "gestures", "bridge", "ai", "annotate", "ask-storage", "pwa", "package", "m3u-real",
  "migrate-rollnotes", "modules", "controls", "boot-order", "quiz", "theory", "ask-forward", "ask-history",
  "theory-harmony", "multi-file-chip", "capture-diff", "spc-rip", "loudness", "export-everything", "empty-track-voice", "usage", "pickup", "push", "player", "effects", "replace-real", "capture-golden", "import-freeze", "player-help", "player-view", "player-render", "player-starters", "player-demo-albums", "demo-albums", "changelog-check", "data-safety", "libname", "credit", "fake-idb", "songstore", "starter-import", "part-writer", "own-beat", "tempo-map",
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

// a name or a path ("tests/night-roll.test.mjs"); an unknown one is an error —
// a path once filtered to zero files and still printed "all test files passed"
const only = process.argv.slice(2).map(a => a.replace(/^.*\//, "").replace(/\.test\.mjs$/, ""));
const unknown = only.filter(x => !FILES.includes(x));
if (unknown.length) {
  console.error(`✖ unknown test file(s): ${unknown.join(", ")}`);
  process.exit(1);
}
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
  const env = {...process.env, NR_TEST_COUNT_FILE: countFile};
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
for (const f of only.length ? FILES.filter(x => only.includes(x)) : FILES) {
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
console.log("\n✔ all test files passed");
