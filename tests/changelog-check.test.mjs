// tools/changelog-check.mjs: the CI changelog gate. Builds a throwaway repo
// per case; touches no real history.
import { test } from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdtempSync, mkdirSync, writeFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { check, needsChangelog, hasOptOut, detectProfile, report, isFragment } from "../tools/changelog-check.mjs";

const mk = () => {
  const d = mkdtempSync(join(tmpdir(), "nr-chlog-"));
  const git = (...a) => execFileSync("git", ["-C", d, "-c", "user.name=t", "-c", "user.email=t@t", ...a], { encoding: "utf8" }).trim();
  git("init", "-q", "-b", "main");
  const commit = (files, msg = "x") => {
    for (const [p, c] of Object.entries(files)) { mkdirSync(dirname(join(d, p)), { recursive: true }); writeFileSync(join(d, p), c); }
    git("add", "-A"); git("commit", "-q", "-m", msg); return git("rev-parse", "HEAD");
  };
  return { d, git, commit, done: () => rmSync(d, { recursive: true, force: true }) };
};

test("path classification (daw)", () => {
  for (const p of ["src/ui/chrome.js", "css/app.css", "index.html", "sw.js", "help/help.html", "vendor/ai/VERSION"])
    assert.ok(needsChangelog("daw", p), p);
  for (const p of ["tests/x.test.mjs", "tools/a.mjs", "docs/HELP.md", "NIGHT-ROLL.md", ".github/workflows/tests.yml",
    "albums/manifest.json", "albums/compositions/nightroll/a.mid", "albums/x/a.rollnotes.json", "albums/x/a.notes.txt",
    "albums/x/a.ask.md", "CHANGELOG.md", "package.json"]) assert.ok(!needsChangelog("daw", p), p);
});

test("path classification (swift apps)", () => {
  assert.ok(needsChangelog("ipad", "Sources/App/Roll.swift"));
  assert.ok(!needsChangelog("ipad", "Tests/RollTests.swift"));
  assert.ok(needsChangelog("guitar", "Practice/Drill.swift"));
  assert.ok(!needsChangelog("guitar", "App/UITests/Baselines/a.png"));
  assert.ok(needsChangelog("tuner", "Sources/TunerLogic/Pitch.swift"));
  assert.ok(!needsChangelog("tuner", "App/project.yml")); // build-number bumps
  assert.ok(needsChangelog("piano", "App/Sources/Keys.swift")); // the profile night-roll-piano had added to its own copy
  assert.ok(!needsChangelog("piano", "App/project.yml"));
  assert.ok(needsChangelog("app-player", "ios/App/App/AppDelegate.swift"));
  assert.ok(!needsChangelog("app-player", "tools/testflight.sh"));
  assert.ok(!needsChangelog("app-player", "ios/App/App.xcodeproj/project.pbxproj")); // build bumps
});

test("opt-out line", () => {
  assert.ok(hasOptOut("fix\n\nChangelog: none — refactor only"));
  assert.ok(!hasOptOut("fix\n\nupdates the Changelog: none of it matters"));
  assert.ok(!hasOptOut("fix the changelog"));
});

test("profile detection by marker files", () => {
  const r = mk();
  try { r.commit({ "src/main.js": "", "index.html": "" }); assert.equal(detectProfile(r.d), "daw"); } finally { r.done(); }
  const p = mk();
  try { p.commit({ "App/project.yml": "", "vendor/Chip/a.c": "" }); assert.equal(detectProfile(p.d), "piano"); } finally { p.done(); }
});

test("code without changelog fails; with changelog passes; opt-out passes", () => {
  const r = mk();
  try {
    const base = r.commit({ "README.md": "a" });
    r.commit({ "src/a.js": "1" }, "code");
    let res = check({ cwd: r.d, range: `${base}..HEAD`, profile: "daw" });
    assert.equal(res.pass, false);
    assert.deepEqual(res.offenders[0].files, ["src/a.js"]);
    assert.match(report(res), /src\/a\.js/);
    r.commit({ "CHANGELOG.md": "## Unreleased\n- a" }, "log");
    assert.equal(check({ cwd: r.d, range: `${base}..HEAD`, profile: "daw" }).pass, true);
    const mid = r.commit({ "README.md": "b" });
    r.commit({ "src/b.js": "2" }, "internal\n\nChangelog: none — refactor, nothing visible");
    assert.equal(check({ cwd: r.d, range: `${mid}..HEAD`, profile: "daw" }).pass, true);
  } finally { r.done(); }
});

test("song saves and tests alone pass", () => {
  const r = mk();
  try {
    const base = r.commit({ "README.md": "a" });
    r.commit({ "albums/compositions/nightroll/s.mid": "m", "albums/manifest.json": "{}" }, "Save s.mid from Night Roll");
    r.commit({ "tests/a.test.mjs": "", "tools/t.mjs": "" }, "tests");
    const res = check({ cwd: r.d, range: `${base}..HEAD`, profile: "daw" });
    assert.equal(res.pass, true);
    assert.equal(res.offenders.length, 0);
  } finally { r.done(); }
});

test("all-zero before falls back to the branch point / tip commit", () => {
  const r = mk();
  try {
    r.commit({ "README.md": "a" });
    r.commit({ "src/a.js": "1" }, "code");
    const zeros = "0".repeat(40);
    assert.equal(check({ cwd: r.d, range: `${zeros}..HEAD`, profile: "daw" }).pass, false);
    r.git("checkout", "-q", "-b", "feat");
    r.commit({ "src/b.js": "2" }, "feature code");
    const res = check({ cwd: r.d, range: `${zeros}..HEAD`, profile: "daw" });
    assert.equal(res.pass, false);
    assert.equal(res.offenders.length, 1);
  } finally { r.done(); }
});

test("staged mode (commit-msg hook)", async () => {
  const { checkStaged } = await import("../tools/changelog-check.mjs");
  const r = mk();
  try {
    r.commit({ "README.md": "a" });
    const msgFile = join(r.d, ".git", "MSG");
    const run = (msg, extra = {}) => { writeFileSync(msgFile, msg + "\n# comment\n"); return checkStaged({ cwd: r.d, msgFile, profile: "daw", ...extra }); };
    mkdirSync(join(r.d, "src"), { recursive: true });
    writeFileSync(join(r.d, "src/a.js"), "1"); r.git("add", "src/a.js");
    const bad = run("code");
    assert.equal(bad.pass, false);
    assert.deepEqual(bad.offenders[0].files, ["src/a.js"]);
    assert.equal(run("code\n\nChangelog: none — plumbing").pass, true);
    assert.equal(run("TestFlight build 8").pass, true);
    writeFileSync(join(r.d, "CHANGELOG.md"), "## Unreleased\n- a"); r.git("add", "CHANGELOG.md");
    assert.equal(run("code").pass, true);
    r.git("reset", "-q", "CHANGELOG.md");
    writeFileSync(join(r.d, ".git", "MERGE_HEAD"), r.git("rev-parse", "HEAD") + "\n");
    assert.equal(run("Merge branch x").pass, true);
  } finally { r.done(); }
});

test("claude-bridge vendor syncs (vendor/ + sw.js only) need no line; anything else in them, or another subject, still does (#1878)", () => {
  const r = mk();
  try {
    const base = r.commit({ "README.md": "a" });
    r.commit({ "vendor/ai/VERSION": "1", "vendor/ai/bridge/server.mjs": "x", "sw.js": "v1" }, "AI: vendor claude-bridge 35d5de1 — dictation (#1869)");
    assert.equal(check({ cwd: r.d, range: `${base}..HEAD`, profile: "daw" }).pass, true);
    const mid = r.commit({ "vendor/ai/VERSION": "2", "src/a.js": "1" }, "AI: vendor claude-bridge abc — and an app change");
    let res = check({ cwd: r.d, range: `${mid}~1..HEAD`, profile: "daw" });
    assert.equal(res.pass, false);
    assert.deepEqual(res.offenders[0].files, ["src/a.js", "vendor/ai/VERSION"]);
    const m2 = r.commit({ "README.md": "c" });
    r.commit({ "vendor/ai/VERSION": "3" }, "bump the vendored bridge");
    res = check({ cwd: r.d, range: `${m2}..HEAD`, profile: "daw" });
    assert.equal(res.pass, false, "only the sync subject is exempt");
  } finally { r.done(); }
});

test("the current sync subject (\"AI library sync: claude-bridge …\") is exempt too, and may carry index.html's modulepreload lines (tools/gen-manifests.mjs)", () => {
  const r = mk();
  try {
    r.commit({ "README.md": "a" });
    r.commit({ "index.html": "<p>app</p>\n" });
    const b2 = r.commit({ "README.md": "a2" });
    r.commit({ "vendor/ai/VERSION": "1", "vendor/ai/web/cards.js": "x", "sw.js": "v1", "index.html": "<p>app</p>\n<link rel=\"modulepreload\" href=\"vendor/ai/web/cards.js\">\n" }, "AI library sync: claude-bridge fdc7b7b (cards)");
    assert.equal(check({ cwd: r.d, range: `${b2}..HEAD`, profile: "daw" }).pass, true, "a modulepreload line only");
    const b3 = r.commit({ "README.md": "a3" });
    r.commit({ "vendor/ai/VERSION": "1b", "index.html": "<p>app, changed</p>\n<link rel=\"modulepreload\" href=\"vendor/ai/web/cards.js\">\n" }, "AI library sync: claude-bridge 123 (and markup)");
    assert.equal(check({ cwd: r.d, range: `${b3}..HEAD`, profile: "daw" }).pass, false, "other index.html markup still needs a line");
    const m = r.commit({ "README.md": "b" });
    r.commit({ "vendor/ai/VERSION": "2", "src/ui/x.js": "1" }, "AI library sync: claude-bridge abc (and an app change)");
    assert.equal(check({ cwd: r.d, range: `${m}..HEAD`, profile: "daw" }).pass, false, "src/ still needs a line");
  } finally { r.done(); }
});

test("a changelog.d fragment counts as the changelog; a deleted one (the release fold) does not; a direct CHANGELOG.md edit still passes", () => {
  const r = mk();
  try {
    const base = r.commit({ "README.md": "a" });
    r.commit({ "src/a.js": "1" }, "code");
    assert.equal(check({ cwd: r.d, range: `${base}..HEAD`, profile: "daw" }).pass, false);
    r.commit({ "changelog.d/feat-a.md": "- a thing\n" }, "frag");
    const res = check({ cwd: r.d, range: `${base}..HEAD`, profile: "daw" });
    assert.equal(res.pass, true);
    assert.equal(res.changelogTouched, true);
    // nested / non-md files are not fragments
    assert.ok(isFragment("changelog.d/x.md") && !isFragment("changelog.d/x/y.md") && !isFragment("changelog.d/x.txt") && !isFragment("docs/changelog.d/x.md"));
    // release fold: the fragment is deleted; a code change beside only a deletion is not covered
    const mid = r.commit({ "README.md": "b" });
    r.commit({ "src/b.js": "2" }, "code2");
    r.git("rm", "-q", "changelog.d/feat-a.md"); r.git("commit", "-q", "-m", "fold");
    assert.equal(check({ cwd: r.d, range: `${mid}..HEAD`, profile: "daw" }).pass, false);
    r.commit({ "CHANGELOG.md": "## Unreleased\n- direct" }, "direct edit");
    assert.equal(check({ cwd: r.d, range: `${mid}..HEAD`, profile: "daw" }).pass, true);
  } finally { r.done(); }
});

test("staged mode accepts a staged fragment", async () => {
  const { checkStaged } = await import("../tools/changelog-check.mjs");
  const r = mk();
  try {
    r.commit({ "README.md": "a" });
    const msgFile = join(r.d, ".git", "MSG"); writeFileSync(msgFile, "code\n");
    mkdirSync(join(r.d, "src"), { recursive: true }); writeFileSync(join(r.d, "src/a.js"), "1"); r.git("add", "src/a.js");
    assert.equal(checkStaged({ cwd: r.d, msgFile, profile: "daw" }).pass, false);
    mkdirSync(join(r.d, "changelog.d"), { recursive: true }); writeFileSync(join(r.d, "changelog.d/x.md"), "- x\n"); r.git("add", "changelog.d/x.md");
    assert.equal(checkStaged({ cwd: r.d, msgFile, profile: "daw" }).pass, true);
  } finally { r.done(); }
});
