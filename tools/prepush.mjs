#!/usr/bin/env node
// tools/prepush.mjs — the local gate before a push reaches main. night-roll has
// no pull requests (sessions push straight to main), so a red CI run used to be
// the first check: 327 of them by 2026-12-11, most from a stale module list, a
// snapshot nobody re-recorded, or a missing CHANGELOG line. This runs the
// cheap checks for exactly those and refuses the push when one fails (~45 s).
//
//   git config core.hooksPath .githooks     once per clone (or: node tools/prepush.mjs --install)
//   git push --no-verify                     skip it (an emergency, not a habit)
//
// The app's own Save never meets this hook: it writes through GitHub's REST API
// from the browser (src/platform/storage.js repoApi, src/import/capture.js),
// not through git. The full Playwright suite stays CI-only (CLAUDE.md).
//
// Called by .githooks/pre-push with git's stdin: one line per ref,
// "<local ref> <local sha> <remote ref> <remote sha>".
import { execFileSync, spawnSync } from "node:child_process";
import { readFileSync, existsSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
// the branches tests.yml runs the suite for on push
const GATED = new Set(["refs/heads/main", "refs/heads/audio-tracks"]);
const ZERO = /^0+$/;
// git exports these to hooks; a test that builds its own throwaway repo must not inherit them
const env = { ...process.env };
for (const k of ["GIT_DIR", "GIT_INDEX_FILE", "GIT_WORK_TREE", "GIT_PREFIX", "GIT_OBJECT_DIRECTORY", "GIT_COMMON_DIR"]) delete env[k];
const git = (...a) => execFileSync("git", ["-C", ROOT, ...a], { encoding: "utf8", env, stdio: ["ignore", "pipe", "pipe"] }).trim();
const ok = (...a) => { try { return git(...a); } catch { return null; } };

/** which pushed refs to gate, from git's pre-push stdin text */
export function gatedRefs(stdin) {
  return stdin.split("\n").map(l => l.trim().split(/\s+/)).filter(p => p.length === 4)
    .map(([localRef, localSha, remoteRef, remoteSha]) => ({ localRef, localSha, remoteRef, remoteSha }))
    .filter(r => !ZERO.test(r.localSha) && GATED.has(r.remoteRef)); // a delete, a tag, another branch: not gated
}
// pushes that touch only these never run the suite in CI either (tests.yml paths-ignore)
const NO_SUITE = [/^albums\//, /^handoffs\//, /\.md$/];

function refuse(msg) { console.error(`\n✖ pre-push: ${msg}\n  (git push --no-verify skips this check)`); process.exit(1); }

const isMain = () => { try { return path.resolve(fileURLToPath(import.meta.url)) === path.resolve(process.argv[1]); } catch { return false; } };
if (isMain()) await main();

async function main() {
if (process.argv.includes("--install")) {
  git("config", "core.hooksPath", ".githooks");
  console.log("prepush: core.hooksPath = .githooks (this clone and all its worktrees)");
  process.exit(0);
}
const stdin = process.stdin.isTTY ? "" : readFileSync(0, "utf8");
const refs = gatedRefs(stdin);
if (!refs.length) process.exit(0);

const head = git("rev-parse", "HEAD");
for (const r of refs) {
  if (r.localSha !== head) refuse(`pushing ${r.localRef} (${r.localSha.slice(0, 8)}) but this checkout is at ${head.slice(0, 8)} — the checks test the checkout, so push from one that has ${r.localRef} checked out`);
  if (!ZERO.test(r.remoteSha) && ok("cat-file", "-e", `${r.remoteSha}^{commit}`) === null) refuse(`${r.remoteRef} on the remote is at ${r.remoteSha.slice(0, 8)}, which this clone has not fetched — git fetch, merge, then push`);
}
const dirty = git("status", "--porcelain", "--untracked-files=all", "--", "src", "vendor", "tests", "tools", "css", "help", "index.html", "sw.js", "app.webmanifest",
  ".github", ".githooks", "package.json", "package-lock.json", "playwright.config.mjs", "CHANGELOG.md");
if (dirty) refuse("uncommitted or untracked files the checks would see but the push would not carry:\n    " + dirty.split("\n").join("\n    ") + "\n  commit them (or stash) and push again");

const t0 = Date.now();
const step = (name, cmd, args) => {
  const t = Date.now();
  const r = spawnSync(cmd, args, { cwd: ROOT, env, stdio: "inherit" });
  const secs = ((Date.now() - t) / 1000).toFixed(1);
  if (r.status !== 0) refuse(`${name} failed (${secs} s)`);
  console.log(`pre-push: ${name} ok (${secs} s)`);
};

for (const r of refs) {
  const range = ZERO.test(r.remoteSha) ? null : `${r.remoteSha}..${r.localSha}`;
  step(`changelog check ${range ? range.replace(/(\w{8})\w*\.\.(\w{8})\w*/, "$1..$2") : "(new branch)"}`, process.execPath, ["tools/changelog-check.mjs", ...(range ? ["--range", range] : [])]);
}
const changed = new Set(refs.flatMap(r => (ok("diff", "--name-only", ZERO.test(r.remoteSha) ? (ok("merge-base", "origin/main", r.localSha) || `${r.localSha}~1`) : r.remoteSha, r.localSha) || "").split("\n").filter(Boolean)));
if (changed.size && [...changed].every(f => NO_SUITE.some(re => re.test(f)))) {
  console.log(`pre-push: songs/docs only — no suite (as in CI); ${((Date.now() - t0) / 1000).toFixed(1)} s`);
  process.exit(0);
}
step("module lists (gen-manifests --check)", process.execPath, ["tools/gen-manifests.mjs", "--check"]);
step("vendored AI library (ai-sync --check)", process.execPath, ["tools/ai-sync.mjs", "--check"]);
step("module rules (split/check.mjs)", process.execPath, ["tools/split/check.mjs"]);
// the fast files, plus every test file the push changes (it is about to be judged by CI anyway)
const runner = readFileSync(path.join(ROOT, "tools/run-tests.mjs"), "utf8");
const touched = [...changed].map(f => (f.match(/^tests\/([\w-]+)\.test\.mjs$/) || [])[1]).filter(n => n && existsSync(path.join(ROOT, "tests", n + ".test.mjs")) && runner.includes(`"${n}"`));
step("vm tests (run-tests --fast" + (touched.length ? " + " + touched.join(", ") : "") + ")", process.execPath, ["tools/run-tests.mjs", "--fast", ...touched]);
console.log(`\n✔ pre-push: all checks passed in ${((Date.now() - t0) / 1000).toFixed(1)} s`);
}
