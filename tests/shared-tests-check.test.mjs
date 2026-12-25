// tools/shared-tests.mjs: the format of the shared tests and the rule that a change people can see needs its row and its
// test. The same file in both repos (night-roll tests/shared-tests-check.test.mjs, night-roll-ipad
// tools/shared-tests.test.mjs); the last test is the gate itself. Throwaway repos per case; no network.
import { test } from "node:test";
import assert from "node:assert/strict";
import { cpSync, mkdtempSync, mkdirSync, writeFileSync, readFileSync, rmSync, existsSync } from "node:fs";
import { execFileSync } from "node:child_process";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const HERE = dirname(fileURLToPath(import.meta.url));
const TOOL = existsSync(join(HERE, "shared-tests.mjs")) ? join(HERE, "shared-tests.mjs") : join(HERE, "../tools/shared-tests.mjs");
const ROOT = dirname(dirname(TOOL));
const T = await import(pathToFileURL(TOOL).href);

const ROWS = [
  { name: "Play", state: "both", web: ["playbtn"], ipad: ["play-stop"] },
  { name: "Tools", state: "both", ipad: ["mode-pencil", "nv-\\(nv)"], where: { web: { file: "index.html", has: 'data-mode="pencil"' } },
    parts: { pencil: { web: { in: "modeseg", attr: "data-mode", value: "pencil" }, ipad: "mode-pencil" }, quarter: { web: { in: "modeseg", attr: "data-nv", value: "4" }, ipad: "nv-4" } } },
  { name: "Loose", state: "both", web: ["loose"], ipad: ["loose"] },
  { name: "Web thing", state: "web-only", web: ["thing"], right: "by-design", note: "a browser needs it" },
];
const SONG = { name: "tune", tempo: 120, meter: "4/4", bars: 2, notes: ["1.1 C4 1/4", "2.1 G4 1/2"] };
const PLAY = { name: "It plays", song: "tune", steps: [["tap", "Play"], ["expect", "playing", "=", "yes"], ["tap", "Tools > quarter"]] };
const put = (d, p, c) => { mkdirSync(dirname(join(d, p)), { recursive: true }); writeFileSync(join(d, p), typeof c === "string" ? c : JSON.stringify(c)); };
/** a small repo of one version, its pages made */
const repo = (side, change = {}) => {
  const d = mkdtempSync(join(tmpdir(), "nr-shared-"));
  const files = { ...(side === "web" ? { "src/main.js": "1", "index.html": "<html></html>" } : { "project.yml": "x", "Sources/A.swift": "// a" }),
    "parity/list.json": { unsortedMax: 0, untestedMax: 1, rows: ROWS }, "parity/tests/it-plays.json": PLAY, "parity/tests/songs/tune.json": SONG, ...change };
  for (const [p, c] of Object.entries(files)) put(d, p, c);
  T.make(d);
  return { d, done: () => rmSync(d, { recursive: true, force: true }), bad: () => T.check(d, { other: null }).bad.join("\n") };
};
const songs = new Map([["tune", SONG]]), LIST = { rows: ROWS };
const lint = t => T.lintTest("x", { ...PLAY, ...t }, LIST, songs).join("\n"), step = (...s) => T.lintStep(s, LIST, songs, SONG).join("\n");

test("shared format: places, pitches, lengths and notes are read and written the same way round", () => {
  assert.equal(T.pitchOf("C4"), 60); assert.equal(T.pitchOf("F#3"), 54); assert.equal(T.pitchOf("Bb3"), 58); assert.equal(T.pitchOf("H4"), null);
  assert.equal(T.tickOf("1.1", SONG), 0); assert.equal(T.tickOf("2.3", SONG), 2880); assert.equal(T.tickOf("2.1.3", SONG), 2160);
  for (const no of ["0.1", "1.5", "1", "1.1.5", "x"]) assert.equal(T.tickOf(no, SONG), null, no);
  assert.equal(T.tickOf("2.1", { meter: "6/8" }), 1440, "a beat is the meter's own: six eighths a bar");
  assert.equal(T.tickOf("1.6", { meter: "6/8" }), 1200);
  assert.equal(T.lengthOf("1/4"), 480); assert.equal(T.lengthOf("1/8."), 360); assert.equal(T.lengthOf("1/3"), null);
  for (const n of ["2.1 E4 1/4", "1.2.3 F#5 1/8.", "4.4 C2 1/1"]) assert.equal(T.noteName(T.noteOf(n, SONG), SONG), n);
  assert.equal(T.noteOf("2.1 E4", SONG), null);
});

test("shared format: a value is compared as the plan says: times within a sixteenth, notes exactly", () => {
  const h = (w, v, op, want) => T.holds(w, v, op, want, SONG);
  assert.equal(h("loop", { a: 1925, b: 3835 }, "=", "2.1-3.1"), true);
  assert.equal(h("loop", { a: 1920, b: 3600 }, "=", "2.1-3.1"), false);
  assert.equal(h("loop", null, "=", "none"), true); assert.equal(h("loop", null, "=", "2.1-3.1"), false);
  assert.equal(h("position", 961, "past", "1.3"), true); assert.equal(h("position", 960, "past", "1.3"), false);
  assert.equal(h("position", 1810, "between", ["2.1", "3.1"]), true, "a sixteenth early, as the playhead wraps");
  assert.equal(h("position", 1700, "between", ["2.1", "3.1"]), false);
  const notes = [{ t: 1920, p: 67, d: 960 }, { t: 0, p: 60, d: 480 }];
  assert.equal(h("note list", notes, "=", "seed"), true, "in any order"); assert.equal(h("note list", notes, "has", "1.1 C4 1/4"), true);
  assert.equal(h("note list", notes, "has", "1.1 C4 1/8"), false); assert.equal(h("note list", notes, "lacks", "1.1 C4 1/4"), false);
  assert.equal(h("notes", 2, "=", "seed"), true); assert.equal(h("selected", [{ t: 0, p: 60 }], "=", "1.1 C4"), true);
  assert.equal(h("selected", [], "=", "none"), true);
  assert.equal(T.say("note list", notes, SONG), "1.1 C4 1/4, 2.1 G4 1/2");
});

test("shared format: a wrong step says what is wrong in plain words", () => {
  assert.equal(lint({}), "");
  assert.match(step("tap", "Plya"), /no row named "Plya"/);
  assert.match(step("tap", "Tools"), /more than one control .*name one, as "Tools > part"/);
  assert.match(step("tap", "Tools > eraser"), /row "Tools" has no part "eraser" \(it has pencil, quarter\)/);
  assert.match(step("tap", "Web thing"), /row "Web thing" is web-only, so a test for both versions cannot use it/);
  assert.match(step("press", "Play"), /no step named "press"/);
  assert.match(step("expect", "playin", "=", "yes"), /no state word "playin"/);
  assert.match(step("expect", "toString", "=", "yes"), /no state word "toString"/);
  assert.match(step("expect", "position", "=", "1.1"), /"position" cannot be checked with "="/);
  assert.match(step("expect", "playing", "=", "maybe"), /"maybe" is not a value "playing" can have/);
  assert.match(step("expect", "note list", "has", "1.1 C4"), /is not a value "note list" can have/);
  assert.match(step("expect", "song", "=", "nope"), /no song "nope"/);
  assert.match(step("until", "position", "past", "1.3"), /not a number of seconds/);
  assert.match(step("tap-roll", "1.9 C4"), /not a place on the roll/);
  assert.match(step("grab", "1.1 C4", "2.1 C4"), /"to" goes before/);
  assert.match(step("tap", "Play", "twice"), /takes 1 value\(s\) after its name, not 2/);
  assert.match(lint({ steps: [["act", "play", {}], ["expect", "playing", "=", "yes"]] }), /never taps, drags or types/);
  assert.match(lint({ steps: [["tap", "Play"]] }), /never checks anything/);
  assert.match(lint({ song: "other" }), /no song "other"/);
  assert.match(T.lintSong("tune", { ...SONG, notes: ["2.4 C4 1/2"] }).join(), /ends after the last bar/);
});

test("shared format: a fails mark needs a version, a to-do, a real date and a reason", () => {
  const mark = { todo: 2639, since: "2026-12-24", why: "not built" }, bad = f => lint({ fails: f });
  assert.equal(bad({ web: mark }), "");
  assert.match(bad({ mac: mark }), /not web or ipad/);
  assert.match(bad({ web: { ...mark, todo: undefined } }), /failing on the web version with no to-do number/);
  assert.match(bad({ ipad: { ...mark, since: "2026-02-31" } }), /failing on the iPad app with no date/);
  assert.match(bad({ web: { ...mark, why: "" } }), /with no reason/);
});

test("shared songs: the .mid says what the text says, and the reader reads running status, note-on 0 and another clock", () => {
  const mid = T.writeSongMid(SONG);
  assert.deepEqual(T.readMidNotes(mid), T.songNotes(SONG));
  assert.equal(mid[11], 4, "a tempo track and the three tracks of a new song");
  assert.deepEqual(T.readMidNotes(T.writeSongMid({ ...SONG, notes: [] })), []);
  const body = [0, 0x90, 60, 80, 96, 60, 0, 0, 62, 80, 0x81, 0x40, 62, 0, 0, 0xFF, 0x2F, 0]; // 96 ticks a quarter; running status
  assert.deepEqual(T.readMidNotes([0x4D, 0x54, 0x68, 0x64, 0, 0, 0, 6, 0, 0, 0, 1, 0, 96, 0x4D, 0x54, 0x72, 0x6B, 0, 0, 0, body.length, ...body]), [{ t: 0, p: 60, d: 480 }, { t: 480, p: 62, d: 960 }]);
});

test("shared check: a good repo passes; a misspelt row, a stale page or song, a raised count and a bad mark each fail", () => {
  for (const side of ["web", "ipad"]) { const r = repo(side); try { assert.equal(r.bad(), ""); } finally { r.done(); } }
  const r = repo("web");
  try {
    put(r.d, "parity/tests/it-plays.json", { ...PLAY, steps: [["tap", "Pley"], PLAY.steps[1]] });
    assert.match(r.bad(), /test it-plays, step 1: no row named "Pley"/);
    put(r.d, "parity/tests/it-plays.json", { ...PLAY, name: "It really plays" });
    assert.match(r.bad(), /parity\/TESTS\.md is out of date: run node tools\/shared-tests\.mjs make/);
    put(r.d, "parity/tests/it-plays.json", { ...PLAY, fails: { ipad: { todo: 5, since: "2026-12-24", why: "later" } } });
    assert.match(r.bad(), /parity\/FAILING\.md is out of date/);
    T.make(r.d);
    assert.equal(r.bad(), "");
    assert.match(readFileSync(join(r.d, "parity/FAILING.md"), "utf8"), /\| iPad app \| It plays \(`it-plays`\) \| #5 \| 2026-12-24 \| later \|/);
    put(r.d, "parity/tests/songs/tune.json", { ...SONG, tempo: 100 });
    assert.match(r.bad(), /tune\.mid is out of date/);
    put(r.d, "parity/tests/songs/tune.json", SONG);
    put(r.d, "parity/list.json", { unsortedMax: 0, untestedMax: 0, rows: ROWS });
    assert.match(r.bad(), /1 rows are in both versions and no test names them, the list allows 0/);
    put(r.d, "parity/list.json", { unsortedMax: 0, untestedMax: 1, rows: ROWS });
    put(r.d, "tests/shared/vm-cannot.json", { "it-plays": { why: "needs a page" } });
    assert.match(r.bad(), /cannot run without a browser and there is no browser driver yet/);
    put(r.d, "tests/shared/vm-cannot.json", { "it-plays": { why: "needs a page", until: "part 6" } });
    assert.equal(r.bad(), "");
    put(r.d, "tests/shared/driver.mjs", "x.audible = true");
    assert.match(r.bad(), /turns the sound on/);
  } finally { r.done(); }
});

test("shared check: once the iPad has a driver, its test class has a line for every test", () => {
  const r = repo("ipad"), swift = join(r.d, "Tests/UI/SharedUITests.swift");
  try {
    assert.equal(existsSync(swift), false);
    put(r.d, "Tests/UI/SharedDriver.swift", "class SharedDriver {}");
    assert.match(r.bad(), /Tests\/UI\/SharedUITests\.swift is out of date: run node tools\/shared-tests\.mjs make/);
    T.make(r.d);
    assert.equal(r.bad(), "");
    assert.match(readFileSync(swift, "utf8"), /func test_it_plays\(\) throws \{ try play\("it-plays"\) \}/);
    put(r.d, "parity/tests/it-stops.json", { ...PLAY, name: "It stops" });
    assert.match(r.bad(), /SharedUITests\.swift is out of date/);
  } finally { r.done(); }
});

test("shared check: the two repos' copies are compared, every file under parity/", () => {
  const w = repo("web"), i = repo("ipad");
  try {
    for (const d of [w.d, i.d]) for (const f of ["parity-check.mjs", "shared-tests.mjs"]) { mkdirSync(join(d, "tools"), { recursive: true }); cpSync(join(dirname(TOOL), f), join(d, "tools", f)); }
    const bad = () => T.check(w.d, { other: i.d }).bad.join("\n");
    assert.equal(bad(), "");
    put(i.d, "parity/tests/it-plays.json", { ...PLAY, name: "Another" });
    assert.match(bad(), /parity\/tests\/it-plays\.json differs from/);
    put(i.d, "parity/tests/it-plays.json", PLAY);
    put(i.d, "parity/tests/more.json", PLAY);
    assert.match(bad(), /more\.json is missing: both repos carry the same/);
  } finally { w.done(); i.done(); }
});

test("shared rule: a new control needs its row and its test; a web-only one needs a reason; sorting old ones asks nothing", () => {
  const named = new Set(["Play", "Tools"]), before = { untestedMax: 1, counts: { web: { "index.html": 3 } }, rows: [...ROWS, { name: "web bar (unsorted)", state: "unsorted", web: ["old"] }] };
  const judge = (rows, more = {}) => T.judgeRows(before, { ...before, rows: [...ROWS, ...rows], ...more }, named).join("\n");
  assert.equal(judge([]), "");
  assert.equal(judge([{ name: "Old", state: "web-only", web: ["old"], right: "web" }]), "", "it was on the screen before, only unsorted");
  assert.match(judge([{ name: "Mic", state: "both", web: ["mic"], ipad: ["mic"] }]), /row "Mic" \(new: mic, mic\) is a new or changed control in both versions and no shared test uses it\. Write one in parity\/tests/);
  assert.equal(T.judgeRows(before, { ...before, rows: [...ROWS, { name: "Mic", state: "both", web: ["mic"], ipad: ["mic"] }] }, new Set([...named, "Mic"])).join(), "", "a test names it");
  assert.match(judge([{ name: "Mic", state: "web-only", web: ["mic"], right: "web" }]), /new on the web and the iPad does not have it/);
  assert.equal(judge([{ name: "Mic", state: "web-only", web: ["mic"], right: "by-design", note: "a browser needs it" }]), "");
  const drawn = { name: "Drawn", state: "both", where: { web: { file: "index.html", has: "class=x" }, ipad: { file: "Sources/A.swift", has: "seg(x)" } } };
  assert.equal(judge([drawn]), "", "no id, and the page draws no more controls than before");
  assert.match(judge([drawn], { counts: { web: { "index.html": 4 } } }), /row "Drawn" is a new or changed control/);
  assert.match(judge([], { untestedMax: 2 }), /untestedMax went up from 1 to 2/);
  assert.equal(T.judgeRows(null, before, named).join(), "", "no list before: nothing to compare");
});

test("shared rule: --range on a branch: code changed with no parity change and no Parity: line fails, and says what to do", () => {
  for (const [side, code] of [["web", "src/main.js"], ["ipad", "Sources/A.swift"]]) {
    const r = repo(side), git = (...a) => execFileSync("git", ["-C", r.d, "-c", "user.name=t", "-c", "user.email=t@t", "-c", "commit.gpgsign=false", "-c", "core.hooksPath=/dev/null", ...a], { encoding: "utf8", env: { PATH: process.env.PATH, HOME: r.d } }).trim();
    const commit = msg => { git("add", "-A"); git("commit", "-qm", msg); return git("rev-parse", "HEAD"); };
    try {
      git("init", "-q");
      const base = commit("start"), bad = (range = `${base}..HEAD`) => T.checkRange(r.d, range, side).join("\n");
      put(r.d, "docs/x.md", "words"); commit("docs");
      assert.equal(bad(), "", "no app code");
      put(r.d, code, "// b"); const changed = commit("a change");
      assert.match(bad(), new RegExp(`the app's code changed \\(${code.replace(/[.]/g, "\\.")}\\) and nothing in parity/ did`));
      assert.match(bad(), /Parity: same - <why it looks the same>/);
      if (side === "ipad") continue; // the rest is the same code for both, and each commit costs git a few starts
      put(r.d, "docs/x.md", "more"); commit("note\n\nParity: same - only a comment moved");
      assert.equal(bad(), "");
      assert.equal(T.touchedTests(r.d, base, side).length, 0);
      // a new button with a row and no test
      const list = rows => ({ unsortedMax: 0, untestedMax: 9, rows: [...ROWS, ...rows] });
      put(r.d, "parity/list.json", list([{ name: "Mic", state: "both", web: ["mic"], ipad: ["mic"] }])); commit("mic");
      assert.match(bad(`${changed}..HEAD`), /row "Mic" .*no shared test uses it/);
      put(r.d, "parity/list.json", list([{ name: "Mic", state: "web-only", web: ["mic"], right: "web" }])); commit("web mic");
      assert.match(bad(), /The web gets nothing the iPad lacks/);
      put(r.d, "parity/list.json", list([])); put(r.d, "parity/tests/it-plays.json", { ...PLAY, name: "Other" }); commit("test only");
      assert.deepEqual(T.touchedTests(r.d, base, side), ["it-plays"]);
      assert.match(T.runCommand("ipad", ["it-plays"]), /-only-testing:NightRollNativeUITests\/SharedUITests\/test_it_plays$/);
      assert.match(bad("nowhere..HEAD"), /cannot find where nowhere and .* meet/);
    } finally { r.done(); }
  }
  for (const yes of ["x\n\nParity: same - tidy", "Parity: same — tidy"]) assert.equal(T.saysSame(yes), true);
  for (const no of ["Parity: same", "Parity: same -", "no Parity: same - x"]) assert.equal(T.saysSame(no), false, no);
});

test("shared: THIS repo's shared tests are well written, their pages are made, and both repos hold the same ones", () => {
  const r = T.check(ROOT);
  assert.deepEqual(r.bad, [], "\n" + r.bad.slice(0, 30).join("\n") + "\nRun: node tools/shared-tests.mjs check");
  assert.ok(r.tests.size >= 10, "the first ten are there");
});
