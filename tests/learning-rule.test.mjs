// Learning mode never says a key or a meter the user did not set (to-do #2934; CLAUDE.md "Learning mode is the
// law"): not on the page, in no file, not to the AI. Made-up music only.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { createApp } from "./harness.mjs";

const ROOT = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const NOTES = [63, 65, 67, 68, 70, 72, 74, 75, 74, 72, 70, 68, 67, 65, 63, 63]; // a made-up tune with black keys in it
const open = async (mode, extra = "") => {
  const a = await createApp({ storage: { "ff1roll-mode": mode } });
  a.run(`song = {ppq: 480, timesig: [3, 4], keysig: {sf: 2, minor: false}, tempos: [{tick: 0, usq: 500000, sec: 0}],
      source: {timesigs: [{tick: 0, num: 3, den: 4}], keysigs: [{tick: 0, sf: 2, minor: false}]},
      tracks: [{name: "melody", notes: ${JSON.stringify(NOTES.map((p, i) => ({ t: i * 480, d: 480, p, v: 80 })))}}]};
    songKey = "midi/test.mid"; songEndTick = 16 * 480; playCursor = 0; playing = false; playRate = 1; viewMode = "score";
    trackState = [{muted: false, solo: false}]; rollnotes = []; keyRegions = []; declaredTs = null; previewSf = null; multiSel = [];
    ${extra}; finalizeNotes();`);
  return { run: a.run, val: c => JSON.parse(a.run(`JSON.stringify(${c})`) ?? "null") };
};
const FILES = `buildExportFiles({parts: "all", formats: {musicxml: true, tab: true}}).map(f => typeof f.data === "string" ? f.data : "")`;

test("the page in Learning mode: no signature at any bar and sharps at every black key, an AI estimate in the file or not", async () => {
  for (const extra of ["", `rollnotes = deriveNoteTypes([{b1: 1, q1: 1, text: "key: Eb", ai: {model: "m", at: "now"}}]).map(resolveNote)`]) {
    const a = await open("learning", extra);
    assert.deepEqual(a.val(`[0, 1920, 3840, 5760].map(sfAt)`), [0, 0, 0, 0], "the signature the staff, the print and the pencil read");
    assert.equal(a.val(`sfDeclaredAt(0)`), null, "undeclared: SHARP_SPELL, each altered note with its own sign");
    assert.equal(a.val(`buildScoreModelFor(null).sf`), 0, "nothing stands beside the clef");
    assert.equal(a.val(`declaredTs`), null, "and no meter: the print and the view add one only when it is his");
  }
});

test("the files of a song with nothing set: no <key>, no printed <time>, no meter in the tab, whatever the imported file says of itself", async () => {
  const a = await open("learning");
  const [xml, ...tabs] = a.val(FILES);
  assert.doesNotMatch(xml, /<key>|<alter>-/);
  assert.match(xml, /<time print-object="no">/);
  assert.ok(tabs.length && tabs.every(t => !/\d\/\d/.test(t)), "the tab names no meter");
});

test("his own key and meter are shown as before", async () => {
  const a = await open("learning", `rollnotes = deriveNoteTypes([{b1: 1, q1: 1, text: "key: Eb"}, {b1: 1, q1: 1, text: "timesig: 3/4"}]).map(resolveNote)`);
  assert.equal(a.val(`sfAt(0)`), -3);
  assert.match(a.val(FILES)[0], /<key><fifths>-3<\/fifths>/);
  assert.equal(a.val(`askMeterStateLine()`), null);
  assert.match(a.val(`askSpanNotes(0, barTicks())`), /declared meter \(3\/4/);
});

test("the AI hears that the meter is not set, in Learning only", async () => {
  const learn = await open("learning"), normal = await open("normal");
  const ctx = learn.val(`askContext(askSpan(), askBudget())`);
  assert.match(ctx, /^meter state: not set — .*do not reveal it$/m);
  assert.doesNotMatch(ctx, /declared meter|3\/4|estimated/, "neither a declared meter nor the file's own");
  assert.doesNotMatch(normal.val(`askContext(askSpan(), askBudget())`), /meter state/);
  assert.equal(normal.val(`keyEstimateShown().name`), normal.val(`estimateKey().name`));
  assert.equal(learn.val(`keyEstimateShown()`), null);
});

test("the readout and the key label: Normal shows the estimate as one, Learning says it is not set", async () => {
  const learn = await open("learning"), normal = await open("normal"), name = normal.val(`estimateKey().name`);
  const seen = a => { a.run(`updateLCD()`); return [a.run(`document.getElementById("lcdkey").textContent`), a.run(`document.getElementById("lcdmeter").textContent`), a.val(`keyLabelState().text`), a.val(`keyNameShownAt(0)`)]; };
  assert.deepEqual(seen(learn), ["C?", "4/4?", "key: not set (C)", null]);
  const n = seen(normal);
  assert.equal(n[0], name + "~"); assert.match(n[2], /\(estimated\) — tap to set$/); assert.equal(n[3], name);
  assert.match(normal.val(`askKeyStateLine()`), new RegExp("^key state: estimated " + name));
});

test("guard: only model/song.js calls estimateKey(); every other file asks keyEstimateShown(), sfShownAt() or keyNameShownAt()", () => {
  const files = readdirSync(path.join(ROOT, "src"), { recursive: true }).filter(f => f.endsWith(".js"));
  assert.ok(files.length > 50);
  const bad = files.filter(f => f.split(path.sep).join("/") !== "model/song.js").flatMap(f => readFileSync(path.join(ROOT, "src", f), "utf8").split("\n")
    .map((l, i) => [l.replace(/\/\/.*$/, ""), `src/${f}:${i + 1}`]).filter(([l]) => /\bestimateKey\b/.test(l)).map(([, at]) => at));
  assert.deepEqual(bad, [], "ask keyEstimateShown(): it is null in Learning mode");
});
