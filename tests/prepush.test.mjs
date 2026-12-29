// tools/prepush.mjs: the red-main gate (redMainCheck) with a fake gh.
import { test } from "node:test";
import assert from "node:assert/strict";
import { redMainCheck, branchRefs, gatedRefs, BRANCH_CHECKS } from "../tools/prepush.mjs";

const URL = "https://github.com/Night-Roll-App/night-roll/actions/runs/42";
const fakeGh = (conclusion, calls = []) => args => {
  calls.push(args);
  if (args[0] === "run" && args[1] === "list") return JSON.stringify(conclusion ? [{ conclusion, url: URL, headSha: "abcdef1234567", databaseId: 42 }] : []);
  return JSON.stringify({ jobs: [{ name: "e2e (2/4)", conclusion: "failure" }, { name: "unit", conclusion: "success" }] });
};

test("red main is refused, naming the run, failed jobs and the override", () => {
  const calls = [];
  const r = redMainCheck(fakeGh("failure", calls), {});
  assert.equal(r.allow, false);
  assert.match(r.message, /actions\/runs\/42/);
  assert.match(r.message, /e2e \(2\/4\)/);
  assert.doesNotMatch(r.message, /unit/);
  assert.match(r.message, /NR_FIX_RED_MAIN=1 git push/);
  assert.deepEqual(calls[0].slice(0, 9), ["run", "list", "-R", "Night-Roll-App/night-roll", "--branch", "main", "--workflow", "tests", "--status"]);
  assert.ok(calls[0].includes("completed") && calls[0].includes("--limit"));
});

test("red main + NR_FIX_RED_MAIN=1 is allowed with a warning", () => {
  const r = redMainCheck(fakeGh("failure"), { NR_FIX_RED_MAIN: "1" });
  assert.equal(r.allow, true);
  assert.match(r.warn, /actions\/runs\/42/);
});

test("green main (or no completed run yet) is allowed silently", () => {
  for (const c of ["success", null]) {
    const r = redMainCheck(fakeGh(c), {});
    assert.equal(r.allow, true);
    assert.equal(r.warn, undefined);
  }
});

test("gh failing, timing out or printing junk is allowed with a warning", () => {
  for (const gh of [() => { throw new Error("spawnSync gh ENOENT"); }, () => { throw new Error("spawnSync gh ETIMEDOUT"); }, () => "not json"]) {
    const r = redMainCheck(gh, {});
    assert.equal(r.allow, true);
    assert.match(r.warn, /could not read main's CI status/);
  }
});

test("failed-jobs lookup failing still refuses", () => {
  const gh = a => { if (a[1] === "list") return JSON.stringify([{ conclusion: "failure", url: URL, headSha: "abc", databaseId: 1 }]); throw new Error("boom"); };
  const r = redMainCheck(gh, {});
  assert.equal(r.allow, false);
  assert.doesNotMatch(r.message, /failed jobs/);
});

test("a push to a pull request's branch gets the quick checks; main has its own gate; a delete, a tag and another commit get none", () => {
  const h = "a".repeat(40), z = "0".repeat(40), line = (sha, ref) => `refs/heads/x ${sha} ${ref} ${z}\n`;
  assert.deepEqual(branchRefs(line(h, "refs/heads/fix-it"), h), ["refs/heads/fix-it"]);
  for (const [sha, ref] of [[h, "refs/heads/main"], [z, "refs/heads/fix-it"], [h, "refs/tags/v1"], ["b".repeat(40), "refs/heads/fix-it"]]) assert.deepEqual(branchRefs(line(sha, ref), h), []);
  assert.equal(gatedRefs(line(h, "refs/heads/main")).length, 1);
  assert.deepEqual(BRANCH_CHECKS.map(c => c[1].find(a => /\.mjs$/.test(a))), ["tools/gen-manifests.mjs", "tools/parity-check.mjs", "tests/lint-tests.test.mjs"]);
});
