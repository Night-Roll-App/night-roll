// The shared tests (parity/tests) on the web version, one node:test each. The iPad app plays the same files with its own
// driver. What they say in plain words: parity/TESTS.md. A test marked `fails` for the web must still fail here; once it
// passes, this run goes red until the mark is removed.
import { test } from "node:test";
import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { load } from "../tools/shared-tests.mjs";
import { playTest, judge, StepFailed } from "./shared/driver.mjs";

const ROOT = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const world = load(ROOT), CANNOT = path.join(ROOT, "tests/shared/vm-cannot.json");
const cannot = existsSync(CANNOT) ? JSON.parse(readFileSync(CANNOT, "utf8")) : {};

for (const [id, t] of world.tests) {
  test(`shared: ${t.name} (${id})`, { skip: cannot[id] ? `needs a real page: ${cannot[id].why}` : false }, async c => {
    const known = await judge(t, "web", () => playTest(t, world));
    if (known) c.diagnostic(`known: #${known.todo}. ${known.how}`);
  });
}

test("shared: a marked test that passes fails the run; a marked one that fails is known; a broken driver is never excused", async () => {
  const t = { fails: { web: { todo: 7, since: "2026-12-24", why: "x" } } };
  await assert.rejects(judge(t, "web", async () => {}), /passes now: remove the mark \(fails\.web, #7\)/);
  assert.equal((await judge(t, "web", async () => { throw new StepFailed("no"); })).todo, 7);
  await assert.rejects(judge(t, "web", async () => { throw new TypeError("driver bug"); }), /driver bug/);
  await assert.rejects(judge({}, "web", async () => { throw new StepFailed("no"); }), /no/, "no mark: a failure is a failure");
  await assert.rejects(judge(t, "ipad", async () => { throw new StepFailed("no"); }), /no/, "the other version's mark does not count");
});

test("shared: a control that is hidden, greyed out or in a closed menu cannot be tapped, and a wrong row name says so", async () => {
  const run = steps => playTest({ song: "tune", steps }, world);
  await assert.rejects(run([["tap", "File menu: Open"]]), e => e instanceof StepFailed && /step 1 .*File menu: Open is not on screen/.test(e.message));
  await assert.rejects(run([["tap", "Edit row: Undo"]]), e => e instanceof StepFailed && /Edit row: Undo is greyed out/.test(e.message));
  await assert.rejects(run([["tap", "Transport: Metronome on-off"]]), e => !(e instanceof StepFailed) && /no row named "Transport: Metronome on-off"/.test(e.message));
  await assert.rejects(run([["tap-roll", "9.1 C4"]]), /9\.1 C4 is not on screen/);
});
