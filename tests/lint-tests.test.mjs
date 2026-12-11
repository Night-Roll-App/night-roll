// tests/lint-tests.test.mjs — the flaky-test guard. Two patterns made tests
// pass on the Mac and fail on the CI runner (or the other way round):
//  - a fixed sleep used as a wait: `await new Promise(r => setTimeout(r, 200))`,
//    `await sleep(150)`, `page.waitForTimeout(300)` — a slower machine needs
//    longer. Wait for the condition instead (a polling loop is fine: a sleep on
//    the same line as its `for (…; cond; …)` / `while (cond)` is not flagged), or
//    drive the clock (app.tick).
//  - a hard-coded or random port to listen on: two runs (or the Mac's own bridge)
//    collide. Bind port 0, or ask the OS for a free one (tests/free-port.mjs).
// Waits up to 50 ms (a turn of the event loop for a real timer) are allowed.
// Existing cases are counted in tests/fixtures/lint-allow.json, per file: a file
// may have at most that many — new ones fail; fixing one lowers the count.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";

const ROOT = new URL("../", import.meta.url);
const ALLOW = JSON.parse(readFileSync(new URL("tests/fixtures/lint-allow.json", ROOT), "utf8"));
const MAX_WAIT_MS = 50;

const files = () => [
  ...readdirSync(new URL("tests/", ROOT)).filter(f => f.endsWith(".mjs")).map(f => "tests/" + f),
  ...readdirSync(new URL("tests/e2e/", ROOT)).filter(f => f.endsWith(".mjs")).map(f => "tests/e2e/" + f),
].filter(f => f !== "tests/lint-tests.test.mjs");

const SLEEPS = [
  /await\s+new\s+Promise\(\s*\(?\s*(\w+)\s*\)?\s*=>\s*\{?\s*setTimeout\(\s*(?:\1|\(\)\s*=>\s*\1\(\))\s*,\s*([\d_]+)\s*\)/g,
  /await\s+sleep\(\s*([\d_]+)\s*\)/g,
  /\.waitForTimeout\(\s*([\d_]+)\s*\)/g,
];
const code = line => line.replace(/^\s*\/\/.*$/, "").replace(/\s\/\/\s.*$/, ""); // a commented-out line is not code
const POLL = /\bfor\s*\([^;]*;[^;]+;|\bwhile\s*\(/;
/** fixed sleeps over MAX_WAIT_MS that are not part of a polling loop, as "line: text" */
export function fixedSleeps(text) {
  const out = [];
  text.split("\n").forEach((line, i) => {
    line = code(line);
    if (POLL.test(line)) return;
    for (const re of SLEEPS) for (const m of line.matchAll(re)) if (+m[m.length - 1].replace(/_/g, "") > MAX_WAIT_MS) out.push(`${i + 1}: ${line.trim()}`);
  });
  return out;
}
const PORTS = [
  /\.listen\(\s*[1-9][\d_]*|\.listen\(\s*\{[^}]*\bport:\s*[1-9]/, // a literal port
  /\bport\b[^\n]*Math\.random\(\)|Math\.random\(\)[^\n]*\bport\b/i, // a random one
  /["']--port["']\s*,\s*["']?[1-9]\d*/,            // passed to a child process as a literal
];
export function fixedPorts(text) {
  const out = [];
  text.split("\n").forEach((line, i) => { if (PORTS.some(re => re.test(code(line)))) out.push(`${i + 1}: ${line.trim()}`); });
  return out;
}

test("lint: the patterns catch what they should and nothing else", () => {
  assert.equal(fixedSleeps("  await new Promise(r => setTimeout(r, 200));").length, 1);
  assert.equal(fixedSleeps("  await new Promise((res) => setTimeout(res, 75));").length, 1);
  assert.equal(fixedSleeps("  await sleep(100);").length, 1);
  assert.equal(fixedSleeps("  await page.waitForTimeout(150);").length, 1);
  assert.equal(fixedSleeps("  await new Promise(r => { setTimeout(r, 500); });").length, 1, "a block body");
  assert.equal(fixedSleeps("  await new Promise(r => setTimeout(() => r(), 1_500));").length, 1, "an arrow callback, a separator");
  assert.equal(fixedSleeps("  // await sleep(500);").length, 0, "commented out");
  assert.equal(fixedSleeps("  await new Promise(r => setTimeout(r, 20));").length, 0, "a short yield");
  assert.equal(fixedSleeps("  for (let i = 0; i < 50 && !done(); i++) await sleep(100);").length, 0, "a poll");
  assert.equal(fixedSleeps("  setTimeout(() => reject(new Error('no start')), 8000);").length, 0, "a timeout guard is not a wait");
  assert.equal(fixedPorts("  const port = 22000 + Math.floor(Math.random() * 1000);").length, 1);
  assert.equal(fixedPorts("  srv.listen(8080, () => {});").length, 1);
  assert.equal(fixedPorts('  spawn(node, [SHIM, "--port", "8787"]);').length, 1);
  assert.equal(fixedPorts("  srv.listen(0, '127.0.0.1');").length, 0);
  assert.equal(fixedPorts("  srv.listen({port: 8080});").length, 1);
  assert.equal(fixedPorts('  aiUrl = () => "http://localhost:8788";').length, 0, "a URL in a fake fetch binds nothing");
});

test("lint: no new fixed sleeps or fixed/random ports in tests/ and tests/e2e/ (allow-list: tests/fixtures/lint-allow.json)", () => {
  const over = [], lower = [];
  for (const f of files()) {
    const text = readFileSync(new URL(f, ROOT), "utf8");
    for (const [kind, found] of [["sleeps", fixedSleeps(text)], ["ports", fixedPorts(text)]]) {
      const allowed = (ALLOW[f] && ALLOW[f][kind]) || 0;
      if (found.length > allowed) over.push(`${f}: ${found.length} ${kind} (allowed ${allowed})\n    ${found.join("\n    ")}`);
      else if (found.length < allowed) lower.push(`${f} ${kind}: ${found.length} (allow-list says ${allowed})`);
    }
  }
  if (lower.length) console.log("lint-allow.json can be lowered:\n  " + lower.join("\n  "));
  assert.deepEqual(over, [], "wait for the condition (poll, or app.tick) instead of sleeping; listen on port 0 / tests/free-port.mjs instead of a fixed or random port");
});

test("lint: the allow-list names only files that exist, each with a reason", () => {
  const all = new Set(files());
  for (const [f, v] of Object.entries(ALLOW)) {
    if (f.startsWith("_")) continue;
    assert.ok(all.has(f), f + ": no such test file");
    assert.ok(typeof v.why === "string" && v.why.length > 10, f + ": say why it is allowed");
  }
});

test("TZ is pinned: CI's workflow and tools/run-tests.mjs both set TZ=UTC; playwright pins timezoneId", () => {
  const yml = readFileSync(new URL(".github/workflows/tests.yml", ROOT), "utf8");
  assert.match(yml, /^\s+TZ: UTC$/m, "tests.yml env TZ: UTC");
  assert.match(readFileSync(new URL("tools/run-tests.mjs", ROOT), "utf8"), /TZ: "UTC"/);
  assert.match(readFileSync(new URL("playwright.config.mjs", ROOT), "utf8"), /timezoneId: "UTC"/);
  if (process.env.NR_TEST_COUNT_FILE) { // under tools/run-tests.mjs (a bare `node --test` of this file has no pin)
    assert.equal(process.env.TZ, "UTC", "this run itself");
    assert.equal(new Date(Date.UTC(2026, 0, 1, 3)).getHours(), 3, "local time is UTC");
  }
});

test("pre-push gate (tools/prepush.mjs): gates pushes to main/audio-tracks only — never a delete, a tag or another branch; CRLF stdin too", async () => {
  const { gatedRefs } = await import("../tools/prepush.mjs");
  const A = "a".repeat(40), B = "b".repeat(40), Z = "0".repeat(40);
  const stdin = [`refs/heads/x ${A} refs/heads/main ${B}`, `refs/heads/x ${Z} refs/heads/main ${B}`, `refs/tags/v1 ${A} refs/tags/v1 ${Z}`,
    `refs/heads/x ${A} refs/heads/feature ${Z}`, `refs/heads/y ${A} refs/heads/audio-tracks ${Z}`].join("\r\n") + "\r\n";
  assert.deepEqual(gatedRefs(stdin).map(r => [r.remoteRef, r.remoteSha === Z]), [["refs/heads/main", false], ["refs/heads/audio-tracks", true]]);
  assert.deepEqual(gatedRefs(""), []);
  const hook = readFileSync(new URL(".githooks/pre-push", ROOT), "utf8");
  assert.match(hook, /tools\/prepush\.mjs/);
});
