#!/usr/bin/env node
// Changelog gate (Josh #1289: every app keeps a changelog, updated with every
// change, checked by CI). Fails (exit 1) when a commit range touches app code
// but neither CHANGELOG.md nor a changelog.d/<slug>.md fragment changed in that range.
//
// One file, copied verbatim into each app repo's tools/ (no cross-repo
// dependency in CI). The repo's profile (which paths are "app code") is picked
// by marker files; override with --profile.
//
//   node tools/changelog-check.mjs --range A..B   (CI: push before..after, PR base..head)
//   node tools/changelog-check.mjs                 (default: origin/main..HEAD, else HEAD~1..HEAD)
//   node tools/changelog-check.mjs --staged --msg-file F   (commit-msg hook: the commit being made)
//
// Exempt: tests, docs/*.md, CI config, tools/, song saves (albums/, .mid,
// .rollnotes*, .notes.txt, .ask.md), any commit whose message has a line
// `Changelog: none — <reason>`, and a claude-bridge vendor sync (subject
// "AI: vendor claude-bridge …" or "AI library sync: claude-bridge …", touching only vendor/, sw.js and
// index.html's modulepreload lines):
// the change is the bridge's, recorded in claude-bridge's own commits (#1878).
import { execFileSync } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { pathToFileURL } from "node:url";

// Whitelist of app code per repo; everything else never needs a changelog line.
export const PROFILES = {
  daw: [/^(src|css|vendor|icons)\//, /^(index\.html|sw\.js|app\.webmanifest|privacy\.html|404\.html)$/, /^help\/help\.html$/],
  ipad: [/^(Sources|Packages|Resources|Assets\.xcassets|vendor)\//, /^Info\.plist$/, /\.entitlements$/],
  guitar: [/^(App|Import|Notation|Practice|Theory|vendor)\//],
  tuner: [/^(App|Sources|vendor)\//, /^Package\.swift$/],
  piano: [/^(App|vendor)\//],
  "app-player": [/^ios\/App\/(App|CapApp-SPM)\//, /^capacitor\.config\.json$/],
};

// Never need a changelog line, even inside app-code directories.
const EXEMPT = [
  /(^|\/)(tests?|Tests|UITests|__tests__|e2e)\//, /\.test\.m?js$/, /Tests?\.swift$/, /^playwright\.config\./,
  /\.md$/, /^(docs|handoffs|tools|albums|\.github|\.claude|\.omc)\//, /^LICENSE/, /(^|\/)\.gitignore$/, /(^|\/)project\.yml$/,
  /\.mid$/, /\.rollnotes/, /\.notes\.txt$/, /\.ask\.md$/,
];

export const needsChangelog = (profile, path) =>
  (PROFILES[profile] || []).some(r => r.test(path)) && !EXEMPT.some(r => r.test(path));

// A changelog fragment (changelog.d/<slug>.md, folded into CHANGELOG.md at release by tools/changelog.mjs) counts as a
// changelog change: two PRs never write the same file, so they never conflict the way "## Unreleased" lines did.
export const isFragment = f => /^changelog\.d\/[^/]+\.md$/.test(f);
export const isChangelogChange = f => f === "CHANGELOG.md" || isFragment(f);

export const hasOptOut = msg => /^Changelog:\s*none\b/im.test(msg);

// index.html: a sync that vendors a new web/ module also gets its modulepreload line (tools/gen-manifests.mjs).
// Both subjects are real: "AI: vendor claude-bridge …" (#1878) and "AI library sync: claude-bridge …" (since 2026-11).
// htmlDiff: the commit's `git diff -U0 -- index.html` — every changed line must be a vendor/ai modulepreload line.
export const isVendorSync = (subject, files, htmlDiff = "") =>
  /^(AI: vendor claude-bridge|AI library sync: claude-bridge)\b/.test(subject) && files.length > 0 && files.every(f => /^vendor\//.test(f) || f === "sw.js" || f === "index.html") &&
  (!files.includes("index.html") || htmlDiff.split("\n").filter(l => /^[+-](?![+-])/.test(l)).every(l => /^[+-]<link rel="modulepreload" href="vendor\/ai\/web\/[^"]+">$/.test(l)));

export function detectProfile(root) {
  const has = p => existsSync(join(root, p));
  if (has("src/main.js") && has("index.html")) return "daw";
  if (has("capacitor.config.json")) return "app-player";
  if (has("project.yml") && has("Sources")) return "ipad";
  if (has("Practice") && has("App")) return "guitar";
  if (has("App/project.yml") && has("vendor/Chip")) return "piano";
  if (has("Package.swift") && has("Sources")) return "tuner";
  return null;
}

const ZERO = /^0+$/;

export function check({ cwd = process.cwd(), range, profile } = {}) {
  const git = (...a) => execFileSync("git", ["-C", cwd, ...a], { encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] }).trim();
  const ok = (...a) => { try { return git(...a); } catch { return null; } };
  const root = git("rev-parse", "--show-toplevel");
  profile = profile || detectProfile(root);
  if (!profile || !PROFILES[profile]) return { pass: false, error: `unknown repo profile (${profile}); pass --profile ${Object.keys(PROFILES).join("|")}` };

  let [a, b] = range ? range.split("..") : [null, "HEAD"];
  b = b || "HEAD";
  const bSha = ok("rev-parse", "--verify", `${b}^{commit}`);
  if (!bSha) return { pass: false, error: `cannot resolve ${b}` };
  // New branch (all-zero before), force-push (before not in the clone), or no
  // range: compare against the merge-base with origin/main (else main), and if
  // that is the tip itself (a push straight to main), the tip's own commit.
  if (!a || ZERO.test(a) || ok("cat-file", "-e", `${a}^{commit}`) === null) {
    const base = ["origin/main", "origin/master", "main", "master"].map(r => ok("merge-base", r, bSha)).find(Boolean);
    a = base && base !== bSha ? base : ok("rev-parse", "--verify", `${bSha}~1`);
    if (!a) a = ok("hash-object", "-t", "tree", "/dev/null"); // root commit
  }

  a = ok("rev-parse", a) || a;

  const shas = git("rev-list", "--no-merges", "--reverse", `${a}..${bSha}`).split("\n").filter(Boolean);
  // --diff-filter=d: a fragment deleted by the release fold is not a changelog line.
  const changedInRange = (ok("diff", "--name-only", "--diff-filter=d", a, bSha) || "").split("\n");
  const changelogTouched = changedInRange.some(isChangelogChange);

  const offenders = [];
  for (const sha of shas) {
    if (hasOptOut(git("log", "-1", "--format=%B", sha))) continue;
    const all = git("diff-tree", "--no-commit-id", "--name-only", "-r", "--root", sha).split("\n").filter(Boolean);
    const subject = git("log", "-1", "--format=%s", sha);
    if (isVendorSync(subject, all, all.includes("index.html") ? (ok("diff", "-U0", `${sha}~1`, sha, "--", "index.html") || "") : "")) continue;
    const files = all.filter(f => needsChangelog(profile, f));
    if (files.length) offenders.push({ sha: sha.slice(0, 8), subject, files });
  }
  const pass = changelogTouched || offenders.length === 0;
  return { pass, profile, commits: shas.length, changelogTouched, offenders, range: `${a.slice(0, 8)}..${bSha.slice(0, 8)}` };
}

// commit-msg hook mode (repos with no remote, so no CI): the commit being made.
// Merge commits and "TestFlight build N" bumps are exempt.
export function checkStaged({ cwd = process.cwd(), msgFile, profile } = {}) {
  const git = (...a) => execFileSync("git", ["-C", cwd, ...a], { encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] }).trim();
  const root = git("rev-parse", "--show-toplevel");
  profile = profile || detectProfile(root);
  if (!profile || !PROFILES[profile]) return { pass: false, error: `unknown repo profile (${profile}); pass --profile ${Object.keys(PROFILES).join("|")}` };
  const msg = (msgFile ? readFileSync(msgFile, "utf8") : "").split("\n").filter(l => !l.startsWith("#")).join("\n");
  const subject = msg.trim().split("\n")[0] || "(no message)";
  const result = (pass, files = []) => ({ pass, profile, commits: 1, changelogTouched: false, range: "staged",
    offenders: pass ? [] : [{ sha: "staged", subject, files }] });
  let merging = true;
  try { git("rev-parse", "-q", "--verify", "MERGE_HEAD"); } catch { merging = false; }
  if (merging || /^TestFlight build\b/i.test(subject) || hasOptOut(msg)) return result(true);
  const staged = git("diff", "--cached", "--name-only", "--no-renames", "--diff-filter=d").split("\n").filter(Boolean);
  if (isVendorSync(subject, staged, staged.includes("index.html") ? git("diff", "--cached", "-U0", "--", "index.html") : "")) return result(true);
  if (staged.some(isChangelogChange)) return { ...result(true), changelogTouched: true };
  const files = staged.filter(f => needsChangelog(profile, f));
  return result(files.length === 0, files);
}

export function report(r) {
  if (r.error) return `changelog-check: ${r.error}`;
  if (r.pass) return `changelog-check ok (${r.profile}, ${r.range}): ${r.commits} commit(s), ${r.changelogTouched ? "changelog updated" : "no app code touched"}.`;
  const lines = [`changelog-check FAILED (${r.profile}, ${r.range}): app code changed but CHANGELOG.md did not.`,
    "Add a plain user-facing line under \"## Unreleased\" in CHANGELOG.md, or put a line",
    "`Changelog: none — <reason>` in the commit message if the change is invisible to users.", ""];
  for (const o of r.offenders) { lines.push(`  ${o.sha} ${o.subject}`); for (const f of o.files) lines.push(`      ${f}`); }
  return lines.join("\n");
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const args = process.argv.slice(2), opt = n => { const i = args.indexOf(n); return i >= 0 ? args[i + 1] : undefined; };
  const r = args.includes("--staged")
    ? checkStaged({ cwd: opt("--cwd"), msgFile: opt("--msg-file"), profile: opt("--profile") })
    : check({ cwd: opt("--cwd"), range: opt("--range"), profile: opt("--profile") });
  console[r.pass ? "log" : "error"](report(r));
  process.exit(r.pass ? 0 : 1);
}
