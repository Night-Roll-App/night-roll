// tools/changelog.mjs: fragment validation and the release fold. Throwaway directories only.
import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, existsSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { checkEntries, release, unreleased, entryFiles } from "../tools/changelog.mjs";

const mk = (files = {}, log = "# Changelog\n\n## Unreleased\n\n- direct line\n\n## 2026-12-01\n\n- old\n") => {
  const d = mkdtempSync(join(tmpdir(), "nr-chl-"));
  writeFileSync(join(d, "CHANGELOG.md"), log);
  mkdirSync(join(d, "changelog.d"));
  for (const [n, c] of Object.entries(files)) writeFileSync(join(d, "changelog.d", n), c);
  return d;
};

test("fragments: well formed passes; empty, no dash, headings, bad names are reported", () => {
  const d = mk({ "ok.md": "- a\n- b\n", "empty.md": "\n", "nodash.md": "text\n", "head.md": "- a\n## H\n", "bad name.md": "- a\n" });
  try {
    const p = checkEntries(d).join("\n");
    assert.match(p, /empty\.md: empty/); assert.match(p, /nodash\.md: each entry starts/); assert.match(p, /head\.md: no headings/); assert.match(p, /bad name\.md: name it/);
    assert.doesNotMatch(p, /ok\.md/);
  } finally { rmSync(d, { recursive: true, force: true }); }
});

test("release folds Unreleased and every fragment under the new heading and deletes the fragments", () => {
  const d = mk({ "b.md": "- from b\n", "a.md": "- from a\n" });
  try {
    assert.deepEqual(unreleased(d), ["- direct line", "- from a", "- from b"]);
    assert.deepEqual(release(d, "2026-12-17"), { lines: 3, files: 2 });
    const t = readFileSync(join(d, "CHANGELOG.md"), "utf8");
    assert.equal(t, "# Changelog\n\n## Unreleased\n\n## 2026-12-17\n\n- direct line\n- from a\n- from b\n\n## 2026-12-01\n\n- old\n");
    assert.deepEqual(entryFiles(d), []);
    assert.throws(() => release(d, "2026-12-18"), /nothing unreleased/);
  } finally { rmSync(d, { recursive: true, force: true }); }
});

test("release refuses a bad fragment, a missing heading, and a missing changelog.d is fine", () => {
  const d = mk({ "x.md": "no dash\n" });
  try {
    assert.throws(() => release(d, "v1"), /each entry starts/);
    assert.ok(existsSync(join(d, "changelog.d", "x.md")), "nothing deleted on failure");
    assert.throws(() => release(d, ""), /needs the new version/);
    assert.throws(() => release(d, "Unreleased"), /needs the new version/);
  } finally { rmSync(d, { recursive: true, force: true }); }
  const e = mkdtempSync(join(tmpdir(), "nr-chl-"));
  try {
    writeFileSync(join(e, "CHANGELOG.md"), "## Unreleased\n\n- only direct\n");
    assert.deepEqual(release(e, "1.0"), { lines: 1, files: 0 });
  } finally { rmSync(e, { recursive: true, force: true }); }
});
