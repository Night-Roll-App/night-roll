// tools/capture-worker.mjs (story #22, docs/plans/2026-12-16-capture-worker-build.md): the worker's own handlers,
// driven in plain Node with the real pipeline modules and src/audio/capcore.js, capture every synthetic input that
// tests/capture-golden pins and must produce the fixture's bytes — a capture made in the worker is the page's capture.
// Then the protocol: progress only on a whole-percent change, a silent slot, the capture's own error, a load failure.
import { test } from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { createApp } from "./harness.mjs";
import { createCaptureState, handleOpen, handleCapture } from "../tools/capture-worker.mjs";

const ROOT = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const GOLDEN = JSON.parse(readFileSync(path.join(ROOT, "tests", "fixtures", "capture-golden.json"), "utf8"));
const CORE = pathToFileURL(path.join(ROOT, "src", "audio", "capcore.js")).href;
const load = f => import(pathToFileURL(path.join(ROOT, "tools", f + ".mjs")).href);
const sha = bytes => createHash("sha256").update(Buffer.from(bytes)).digest("hex");
const facts = cap => !cap ? {silent: true} : ({sha256: sha(cap.bytes), length: cap.bytes.length, bpm: cap.bpm, secs: cap.secs, looped: !!cap.looped, snapped: cap.snapped === undefined ? null : !!cap.snapped,
  loopAnchor: cap.loopAnchor ? [...cap.loopAnchor] : null, loopTarget: cap.loopTarget ? [...cap.loopTarget] : null, warnings: cap.warnings ? [...cap.warnings] : []});

let tables = null; // the page's own CHIPS lists (files/shared/own/perFile), read from the app, not copied here
async function chipTables() {
  if (tables) return tables;
  const app = await createApp();
  tables = JSON.parse(app.run("JSON.stringify(Object.fromEntries(Object.entries(CHIPS).map(([k, c]) => [k, {files: c.files, shared: c.shared, own: c.own, perFile: !!c.perFile}])))"));
  return tables;
}
// open + one capture, as the page sends them; returns {msgs, done, transfer}
async function runWorker(kind, {bytes, fileName = "", slot = 1, secs, stated = 0, libs = []}) {
  const T = (await chipTables())[kind];
  const st = createCaptureState(), msgs = [], transfers = [];
  const post = (m, tr) => { msgs.push(m); transfers.push(tr || []); };
  await handleOpen(st, {kind, files: T.files, shared: T.shared, own: T.own, v: "", core: CORE, libs}, post);
  assert.deepEqual(msgs[0], {opened: true}, kind + ": the worker opened");
  await handleCapture(st, {req: 7, kind, bytes, fileName, perFile: T.perFile, slot, secs, stated}, post);
  const last = msgs[msgs.length - 1];
  assert.ok(!last.error, kind + ": " + (last.error || ""));
  return {msgs, done: last.done, timing: last.timing, transfer: transfers[transfers.length - 1]};
}

test("the worker's captures are byte-identical to capture-golden, kind by kind", async () => {
  const N = await import("../tools/nsf/make-test-nsf.mjs");
  const cases = [
    ["nsf", "nsf", {bytes: new Uint8Array(N.makeTestNSF()), secs: 12}],
    ["nsf-loop", "nsf", {bytes: new Uint8Array(N.makeTestNSFLoopingArpeggio()), secs: 35}],
    ["nsf-vibrato", "nsf", {bytes: new Uint8Array(N.makeTestNSFVibratoPad()), secs: 12}],
    ["nsf-dpcm", "nsf", {bytes: new Uint8Array(N.makeTestNSFDpcm()), secs: 8}],
    ["gbs", "gbs", {bytes: new Uint8Array((await load("gbs/make-test-gbs")).makeTestGBS()), secs: 12}],
    ["spc", "spc", {bytes: new Uint8Array((await load("spc/make-test-spc")).makeTestSPC()), secs: 10}],
    ["vgm", "vgm", {bytes: new Uint8Array((await load("vgm/make-test-vgm")).makeTestVGM()), secs: 30}],
  ];
  const PT = await load("psx/make-test-seq");
  const psf = PT.makeTestMiniPSF(PT.makeTestAKAO({voices: {0: [0xA5, 5, 0x02, 0xA0]}}), {title: "Test Tune"});
  cases.push(["psf", "psf", {bytes: psf.mini, fileName: "101 Test.minipsf", secs: 0, libs: [{key: PT.TEST_LIB_NAME.toLowerCase(), name: PT.TEST_LIB_NAME, bytes: psf.lib}]}]);
  const T = await load("ps2/make-test-sq"), TB = await load("ps2/make-test-bgm");
  const lib = T.makePSF2(T.buildPSF2Fs([T.fileNode("TESTSEQ.SQ", T.makeTestSQ()), T.fileNode("TESTBANK.HD", T.makeTestHD()), T.fileNode("TESTBANK.BD", new Uint8Array(32))]), {game: "Test"});
  const mini = T.makePSF2(T.buildPSF2Fs([T.fileNode("psf2.ini", new TextEncoder().encode("sq.irx -r=3 -d=4096 -s=TESTSEQ.SQ -h=TESTBANK.HD -b=TESTBANK.BD\r\n"))]), {_lib: "test.psf2lib", title: "Test Tune 2", length: "0:04"});
  cases.push(["psf2-sq", "psf2", {bytes: mini, fileName: "song.psf2", secs: 0, libs: [{key: "test.psf2lib", name: "test.psf2lib", bytes: lib}]}]);
  cases.push(["psf2-bgm", "psf2", {bytes: T.makePSF2(T.buildPSF2Fs([T.fileNode("song007.bgm", TB.makeTestBGM()), T.fileNode("bank007.wd", TB.makeTestWD())]), {title: "FFX Song"}), fileName: "ffx.psf2", secs: 0}]);
  for (const [name, kind, input] of cases) {
    const {done, transfer} = await runWorker(kind, input);
    assert.deepEqual(facts(done), GOLDEN[name], name + ": the worker's capture differs from the page's");
    if (done) assert.deepEqual(transfer, [done.bytes.buffer], name + ": the MIDI's buffer is transferred, not copied");
  }
});

test("progress: one message per whole percent, in order; a silent slot is done: null; the stage times come back", async () => {
  // the emulators report every 35 ms slice — a fake core reports a thousand times, as a long song does
  const st = createCaptureState(), msgs = [];
  st.M = {};
  st.core = {CAP_KINDS: {fake: {parse: () => b => b}}, captureTrackCore: async (spec, M, parsed, slot, secs, onProgress, stated, stage) => {
    for (let i = 0; i <= 1000; i++) onProgress(i / 1000);
    onProgress("scan");
    await stage("emulate", async () => {});
    return null;
  }};
  await handleCapture(st, {req: 3, kind: "fake", bytes: new Uint8Array(4), slot: 1, secs: 10}, m => msgs.push(m));
  const ps = msgs.filter(m => typeof m.progress === "number").map(m => Math.round(m.progress * 100));
  assert.deepEqual(ps, [...Array(101).keys()], "each whole percent once, in order");
  assert.ok(msgs.some(m => m.progress === "scan"), "the loop scan's own beacon");
  assert.ok(msgs.every(m => m.req === 3), "every message names its request");
  const last = msgs[msgs.length - 1];
  assert.equal(last.done, null, "a silent slot");
  assert.ok(Number.isFinite(last.timing.emulate) && Number.isFinite(last.timing.total));
  const N = await import("../tools/nsf/make-test-nsf.mjs");
  const {timing} = await runWorker("nsf", {bytes: new Uint8Array(N.makeTestNSFLoopingArpeggio()), secs: 35});
  for (const k of ["emulate", "loop", "midi", "total"]) assert.ok(Number.isFinite(timing[k]), "timing." + k);
});

test("a capture that throws reports its own message; a worker that could not load says so for every capture", async () => {
  const st = createCaptureState(), msgs = [];
  const post = m => msgs.push(m);
  await handleOpen(st, {kind: "nsf", files: ["nsf/nope-missing"], shared: [], own: [], v: "", core: CORE, libs: []}, post);
  assert.equal(msgs[0].code, "load");
  assert.match(msgs[0].error, /couldn't load module tools\/nsf\/nope-missing\.mjs/);
  await handleCapture(st, {req: 1, kind: "nsf", bytes: new Uint8Array(8), slot: 1, secs: 10}, post);
  assert.equal(msgs[1].req, 1); assert.equal(msgs[1].code, "load", "the capture behind a failed open is a load failure too — the page captures it inline");
  const T = (await chipTables()).nsf, ok = createCaptureState(), out = [];
  await handleOpen(ok, {kind: "nsf", files: T.files, shared: T.shared, own: T.own, v: "", core: CORE, libs: []}, m => out.push(m));
  await handleCapture(ok, {req: 2, kind: "nsf", bytes: new Uint8Array(64), slot: 1, secs: 10}, m => out.push(m));
  const last = out[out.length - 1];
  assert.equal(last.req, 2); assert.ok(last.error && !last.code, "a pipeline error, not a load failure: " + JSON.stringify(last));
});

test("capture-bench: a synthetic SNES song, before and after, the same MIDI both ways; a missing folder is a message", async () => {
  const { bench } = await import("../tools/capture-bench.mjs");
  const { mkdtempSync, writeFileSync, rmSync } = await import("node:fs");
  const { tmpdir } = await import("node:os");
  const dir = mkdtempSync(path.join(tmpdir(), "nr-bench-"));
  try {
    writeFileSync(path.join(dir, "01 test.spc"), new Uint8Array((await load("spc/make-test-spc")).makeTestSPC()));
    const lines = [];
    const rows = await bench("spc", [dir], {n: 1, out: l => lines.push(l)});
    assert.equal(rows.length, 1);
    assert.ok(rows[0].same, "the worker's MIDI is the inline MIDI");
    for (const k of ["before", "after"]) assert.ok(Number.isFinite(rows[0][k].ms) && Number.isFinite(rows[0][k].block), k);
    assert.match(lines[0], /before ms\s+main block │ after ms\s+main block/);
    assert.match(lines[1], /^01 test\.spc\s+\d+\s+\d+\s+\d+\s+│\s+\d+\s+\d+\s+yes$/);
    const said = [];
    assert.equal(await bench("spc", [path.join(dir, "nope")], {out: l => said.push(l)}), null);
    assert.match(said[0], /no such file or folder/);
  } finally { rmSync(dir, {recursive: true, force: true}); }
});
