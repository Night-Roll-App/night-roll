// Capture output is pinned byte for byte (docs/plans/2026-11-29-capture-worker.md 1.1): the changes that keep an
// import from freezing the app (yielding twins, a split capture/commit) may move WHEN the work runs, never what it
// writes. Each kind's existing synthetic input goes through the app's own capture (captureChipTrack, or the
// sequence chips' CHIPS[kind].capture) and its MIDI's SHA-256 plus the capture's facts are compared with
// tests/fixtures/capture-golden.json. One whole import (openPickedFiles → Capture all) pins the stored draft, its
// stub and the capture's annotations the same way.
// A missing fixture is recorded and the run fails once, saying so; a deliberate capture change deletes the fixture
// and re-records it in the same commit.
import { test } from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { createApp } from "./harness.mjs";

const ROOT = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const GOLDEN = path.join(ROOT, "tests", "fixtures", "capture-golden.json");
const load = f => import(pathToFileURL(path.join(ROOT, "tools", f + ".mjs")).href);
const merged = async (files, own) => { const ms = await Promise.all(files.map(load)); const M = Object.assign({}, ...ms); for (const [name, i] of Object.entries(own || {})) M[name] = ms[i][name]; return M; };
const sha = bytes => createHash("sha256").update(Buffer.from(bytes)).digest("hex");
const facts = cap => !cap ? {silent: true} : ({sha256: sha(cap.bytes), length: cap.bytes.length, bpm: cap.bpm, secs: cap.secs, looped: !!cap.looped, snapped: cap.snapped === undefined ? null : !!cap.snapped,
  loopAnchor: cap.loopAnchor ? [...cap.loopAnchor] : null, loopTarget: cap.loopTarget ? [...cap.loopTarget] : null, warnings: cap.warnings ? [...cap.warnings] : []});

async function recorded() {
  const out = {};
  const app = await createApp();
  const C = app.context;
  C.setTimeout = setTimeout; C.clearTimeout = clearTimeout;
  const frame = async (name, kind, M, parsed, slot, secs) => { C.__M = M; C.__p = parsed; out[name] = facts(await app.run(`captureChipTrack(${JSON.stringify(kind)}, __M, __p, ${slot}, ${secs}, null)`)); };

  const N = await import("../tools/nsf/make-test-nsf.mjs");
  const nsfM = await merged(["nsf/nsf", "nsf/notes", "nsf/midi-write", "nsf/apu-render"]);
  await frame("nsf", "nsf", nsfM, nsfM.parseNSF(N.makeTestNSF().buffer), 1, 12);
  await frame("nsf-loop", "nsf", nsfM, nsfM.parseNSF(N.makeTestNSFLoopingArpeggio().buffer), 1, 35);
  await frame("nsf-vibrato", "nsf", nsfM, nsfM.parseNSF(N.makeTestNSFVibratoPad().buffer), 1, 12);
  await frame("nsf-dpcm", "nsf", nsfM, nsfM.parseNSF(N.makeTestNSFDpcm().buffer), 1, 8);

  const gbsM = await merged(["gbs/gbs", "gbs/notes", "nsf/notes", "nsf/midi-write"], {reconstruct: 1, toNotesTxt: 1});
  await frame("gbs", "gbs", gbsM, gbsM.parseGBS((await load("gbs/make-test-gbs")).makeTestGBS()), 1, 12);

  const spcM = await merged(["spc/spc", "spc/notes", "nsf/notes", "nsf/midi-write"], {reconstruct: 1, toNotesTxt: 1});
  await frame("spc", "spc", spcM, spcM.parseSPC((await load("spc/make-test-spc")).makeTestSPC()), 1, 10);

  const vgmM = await merged(["vgm/vgm", "vgm/notes", "nsf/notes", "nsf/midi-write"], {reconstruct: 1, toNotesTxt: 1});
  const vgm = vgmM.parseVGM(await vgmM.inflateVGM((await load("vgm/make-test-vgm")).makeTestVGM()));
  vgm.name = ""; vgm.tags = {seconds: Math.round(vgm.endSample / 44100)};
  await frame("vgm", "vgm", vgmM, vgm, 1, 30);

  const seq = async (name, kind, M, mini, fileName, libs) => {
    C.__M = M; C.__mini = mini; C.__libs = libs;
    out[name] = facts(await app.run(`CHIPS.${kind}.parseAsync(__M)(__mini, ${JSON.stringify(fileName)}).then(p => CHIPS.${kind}.capture(__M, p, 0, () => {}, {libs: __libs}))`));
  };
  const psxM = await merged(["psx/capture", "psx/psf", "psx/akao", "psx/seq", "psx/vab", "psx/notes", "sounding", "note-preview"]);
  const PT = await load("psx/make-test-seq");
  const psf = PT.makeTestMiniPSF(PT.makeTestAKAO({voices: {0: [0xA5, 5, 0x02, 0xA0]}}), {title: "Test Tune"});
  await seq("psf", "psf", psxM, psf.mini, "101 Test.minipsf", {[PT.TEST_LIB_NAME.toLowerCase()]: {bytes: psf.lib}});

  const ps2M = await merged(["ps2/capture", "ps2/psf2", "ps2/sq", "ps2/hd", "ps2/bgm", "ps2/wd", "psx/vab", "psx/notes", "sounding", "note-preview"]);
  const T = await load("ps2/make-test-sq"), TB = await load("ps2/make-test-bgm");
  const lib = T.makePSF2(T.buildPSF2Fs([T.fileNode("TESTSEQ.SQ", T.makeTestSQ()), T.fileNode("TESTBANK.HD", T.makeTestHD()), T.fileNode("TESTBANK.BD", new Uint8Array(32))]), {game: "Test"});
  const mini = T.makePSF2(T.buildPSF2Fs([T.fileNode("psf2.ini", new TextEncoder().encode("sq.irx -r=3 -d=4096 -s=TESTSEQ.SQ -h=TESTBANK.HD -b=TESTBANK.BD\r\n"))]), {_lib: "test.psf2lib", title: "Test Tune 2", length: "0:04"});
  await seq("psf2-sq", "psf2", ps2M, mini, "song.psf2", {"test.psf2lib": {bytes: lib}});
  await seq("psf2-bgm", "psf2", ps2M, T.makePSF2(T.buildPSF2Fs([T.fileNode("song007.bgm", TB.makeTestBGM()), T.fileNode("bank007.wd", TB.makeTestWD())]), {title: "FFX Song"}), "ffx.psf2", {});

  // N64 (review H2): a USF-shaped set in memory (the synthetic backup's three audio files, a save state parked
  // on `addiu a1, zero, id`) through CHIPS.usf.capture, and the same files as a backup's music image through
  // CHIPS.n64music.capture. The usf entries were recorded on 690e70c4 (before the backup work moved the USF
  // capture body into n64SeqCapture and swapped rdramOf for ramOf); n64music on cd3d512a, track = id + 1.
  const n64Files = JSON.parse(app.run(`JSON.stringify([...CHIPS.n64music.files, ...CHIPS.n64music.shared])`));
  const n64M = await merged(n64Files);
  const R = await load("n64/make-test-rom");
  {
    const seqAt = 0x123450, ctlAt = 0x80000, {ctl, tbl} = R.testCtlTbl(), tblAt = (ctlAt + ctl.length + 0x40 + 15) & ~15;
    const rom = new n64M.SparseImage();
    rom.write(seqAt, R.testSeqFile(R.TEST_SEQS())); rom.write(ctlAt, ctl); rom.write(tblAt, tbl);
    const le = v => [v & 255, (v >>> 8) & 255, (v >>> 16) & 255, (v >>> 24) & 255];
    for (const id of [0, 1, 4]) {
      const state = new n64M.SparseImage();
      state.write(4, Uint8Array.from(le(0x800000)));
      state.write(0x4c, Uint8Array.from(le(0x80001000)));
      state.write(0x75C + 0x1004, Uint8Array.from(le(0x24050000 | id))); // RDRAM is little-endian words in the state
      C.__M = {...n64M, loadUSF: () => ({rom, state, order: [], top: {rom: []}})};
      out["usf-seq" + id] = facts(await app.run(`CHIPS.usf.capture(__M, {fileName: "test.miniusf", bytes: new Uint8Array(0), usf: null}, 0, () => {}, {libs: {}})`));
    }
  }
  C.__M = n64M; C.__img = n64M.prepareRom(R.makeTestBackup().bytes, {fileName: "Golden.z64", now: () => 0}).image;
  app.run(`__goldSess = {nsf: CHIPS.n64music.parse(__M)(__img)}`);
  for (const id of [0, 1, 4]) out["n64music-seq" + id] = facts(await app.run(`CHIPS.n64music.capture(__M, null, 30, null, __goldSess, ${id + 1})`));

  // one whole import as the sheet runs it: the draft's notes, its stub and the capture's annotations
  const flow = await createApp();
  const F = flow.context;
  F.setTimeout = setTimeout; F.clearTimeout = clearTimeout;
  F.__M = nsfM;
  F.__loaded = [{name: "test-song.nsf", bytes: new Uint8Array(N.makeTestNSFLoopingArpeggio())}];
  flow.run("chipModules.cache = {nsf: __M}");
  flow.el("impslug").value = "goldentest";
  flow.el("impsecs").value = "10";
  await flow.run("openPickedFiles(__loaded)");
  flow.el("impall").click();
  for (let i = 0; i < 1500 && !flow.run("nsfSess.allDone"); i++) await new Promise(r => setTimeout(r, 20));
  assert.ok(flow.run("nsfSess.allDone"), "the import finished");
  const key = flow.run("nsfSess.rows[1].key");
  const draft = JSON.parse(await flow.run(`draftRead(${JSON.stringify(key)}).then(d => JSON.stringify(d))`));
  out["flow-nsf-loop"] = {key, status: flow.run("nsfSess.rows[1].st.textContent"), stub: flow.store.get("ff1roll-draft-" + key) || null,
    draftSha256: sha(new TextEncoder().encode(JSON.stringify(draft))), notes: draft.tracks.reduce((a, t) => a + t.notes.length, 0),
    anns: flow.store.get("ff1roll-notes-" + key) || null};
  return out;
}

test("capture output is byte-identical to the recorded goldens, for every kind's synthetic input and one whole import", async () => {
  const got = await recorded();
  if (!existsSync(GOLDEN)) {
    writeFileSync(GOLDEN, JSON.stringify(got, null, 1) + "\n");
    assert.fail("tests/fixtures/capture-golden.json was missing: recorded it from this run — run again, and commit it");
  }
  const want = JSON.parse(readFileSync(GOLDEN, "utf8"));
  assert.deepEqual(Object.keys(got).sort(), Object.keys(want).sort(), "the same inputs as the fixture");
  for (const name of Object.keys(want)) assert.deepEqual(got[name], want[name], name + ": the capture changed");
});
