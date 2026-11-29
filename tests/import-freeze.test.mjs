// The import must not freeze the app (docs/plans/2026-11-29-capture-worker.md, the slice without a worker):
// impCapture's two halves and their yields, the ?perf=1 line, progress painted once per frame, an album opened
// in chunks. What the capture WRITES is pinned by tests/capture-golden.test.mjs; this file is about when and how.
import { test } from "node:test";
import assert from "node:assert/strict";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { createApp } from "./harness.mjs";
import { makeTestNSFLoopingArpeggio } from "../tools/nsf/make-test-nsf.mjs";
import { makeTestSPC } from "../tools/spc/make-test-spc.mjs";

const ROOT = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const load = f => import(pathToFileURL(path.join(ROOT, "tools", f + ".mjs")).href);
const until = async (fn, what) => { for (let i = 0; i < 1500; i++) { if (fn()) return; await new Promise(r => setTimeout(r, 10)); } assert.fail("timed out: " + what); };

test("one song's import: the name typed during the capture is the one saved, a stale loop note dies, the file's bytes are stored once, a second job is refused, ?perf=1 writes one line", async () => {
  const mods = await Promise.all(["nsf/nsf", "nsf/notes", "nsf/midi-write", "nsf/apu-render"].map(load));
  const app = await createApp();
  const C = app.context;
  C.setTimeout = setTimeout; C.clearTimeout = clearTimeout;
  const M = Object.assign({}, ...mods);
  // the listener types a name while the song is still being emulated
  C.__M = {...M, runNSFAsync: async (...a) => { const r = await M.runNSFAsync(...a); app.run(`if (__lateName) nsfSess.rows[1].name.value = __lateName`); return r; }};
  C.__lateName = "Typed Late";
  C.__loaded = [{name: "test-song.nsf", bytes: new Uint8Array(makeTestNSFLoopingArpeggio())}];
  app.run(`chipModules.cache = {nsf: __M}; impPerfForce = true;
           __puts = []; idbNsfPut = (slug, bytes, patch) => { __puts.push({slug, bytes: bytes ? bytes.length : null, tracks: Object.keys(patch || {})}); return Promise.resolve(); };`);
  app.el("impslug").value = "freezetest";
  app.el("impsecs").value = "10";
  await app.run("openPickedFiles(__loaded)");
  const slug = app.run(`slugify(document.getElementById("impslug").value)`);
  const lateKey = "albums/nes/" + slug + "/typed-late.mid";
  app.store.set("ff1roll-notes-" + lateKey, JSON.stringify([{b1: 9, q1: 1, b2: null, q2: null, text: "loop: 1.1"}])); // left by an earlier capture of that name
  app.el("impall").click();
  assert.equal(app.run(`__said = ""; captureJobStart([1], s => { __said = s; })`), null, "a second capture job is refused while one runs");
  assert.match(app.run("__said"), /a capture is running/);
  await until(() => app.run("nsfSess.allDone"), "the import");
  assert.equal(app.run("nsfSess.rows[1].key"), lateKey, "the key is made from the name as it was when the capture finished");
  assert.equal(JSON.parse(app.store.get("ff1roll-draft-" + lateKey)).title, "Typed Late");
  assert.equal(app.store.get("ff1roll-draft-albums/nes/" + slug + "/track-01.mid"), undefined, "nothing was saved under the name it started with");
  assert.equal(app.store.get("ff1roll-notes-" + lateKey), undefined, "the stale loop note died with the old capture (this capture has no annotation of its own)");
  assert.match(app.run("nsfSess.rows[1].st.textContent"), /^✓ saved · /);
  // the log counts a repeated line (×N) rather than repeating it, and under the test's stopped clock every line reads 0 ms
  const perfLines = () => JSON.parse(app.run(`JSON.stringify(appDebug.filter(x => /^\\[imp-perf\\]/.test(x.msg)).flatMap(x => Array(x.n || 1).fill(x.msg)))`));
  assert.equal(perfLines().length, 1, "one [imp-perf] line for the one song");
  for (const stage of ["emulate", "reconstruct", "loop", "fit", "midi", "parse", "draft", "write", "store", "total"])
    assert.match(perfLines()[0], new RegExp("\\b" + stage + " \\d+"), "the line carries the " + stage + " stage: " + perfLines()[0]);
  // re-capture the same row: the album's file is already stored — only the track entry goes in, the record's bytes stay
  C.__lateName = null;
  const recapture = async () => { app.run("captureJobStart([1], impStatus)"); await until(() => !app.run(`jobsFind("capture", null, true)`), "the re-capture"); };
  await recapture();
  const puts = JSON.parse(app.run("JSON.stringify(__puts)"));
  assert.equal(puts.length, 2);
  assert.ok(puts[0].bytes > 0, "the first track of the session carries the file");
  assert.equal(puts[1].bytes, null, "later tracks pass no bytes (idbNsfPutNow keeps the stored ones)");
  assert.deepEqual([puts[0].tracks, puts[1].tracks], [["typed-late"], ["typed-late"]]);
  assert.equal(perfLines().length, 2);
  app.run("impPerfForce = false");
  await recapture();
  assert.equal(perfLines().length, 2, "measuring off: no line");
  assert.equal(app.run("impPerf"), null);
});

test("progress paint: fifty job changes inside one frame paint once; a job that has ended is not painted", async () => {
  const app = await createApp();
  app.run(`__n = 0; __real = impProgress; impProgress = j => { __n++; return __real(j); };
           __job = {state: "running", items: [{label: "a", st: "running", pct: 0}, {label: "b", st: "queued", pct: 0}]};
           for (let k = 0; k < 50; k++) { __job.items[0].pct = k / 100; impPaintSoon(__job); }`);
  assert.equal(app.run("__n"), 0, "nothing painted inside the changes themselves");
  app.tick(100);
  assert.equal(app.run("__n"), 1, "one paint for fifty changes");
  assert.match(app.el("impall").textContent, /^⏳ /);
  assert.match(app.el("impsummary").textContent, /^Importing .+ · 1 of 2$/);
  app.run(`impPaintSoon(__job); __job.state = "done";`);
  app.tick(100);
  assert.equal(app.run("__n"), 1, "the ended job's last word is its listener's, not a late frame's");
  app.run(`__job.state = "running"; impPaintSoon(__job);`);
  app.tick(100);
  assert.equal(app.run("__n"), 2, "and the next change paints again");
  app.run("impProgress = __real");
});

test("a big album opens in chunks: the thread is handed back while its files are read and its rows built, and every row is there when it resolves", async () => {
  const sp = await load("spc/notes");
  const M = {...(await load("spc/spc")), ...sp, ...(await load("nsf/notes")), ...(await load("nsf/midi-write")), reconstruct: sp.reconstruct, toNotesTxt: sp.toNotesTxt};
  const files = Array.from({length: 60}, (_, k) => ({name: String(101 + k) + " Song " + (k + 1) + ".spc", bytes: new Uint8Array(makeTestSPC())}));
  const open = async slow => {
    const app = await createApp();
    const C = app.context;
    C.setTimeout = setTimeout; C.clearTimeout = clearTimeout;
    let t = 0;
    if (slow) C.performance = {now: () => (t += 5)}; // every look at the clock is 5 ms later: the 8 ms budget runs out every other file / batch
    C.__M = M; C.__files = files;
    app.run(`chipModules.cache = {spc: __M}; __y = 0; __realY = yieldTask; yieldTask = () => { __y++; return __realY(); };`);
    const tagged = JSON.parse(await app.run(`importTagged(__files).then(x => { __tagged = x; return JSON.stringify(x.map(i => [i.name, i.kind, i.game])); })`));
    const yTag = app.run("__y");
    const opened = await app.run(`openChipAlbum(importAlbums(__tagged)[0])`);
    return {tagged, yTag, yAll: app.run("__y"), opened, rows: app.run("nsfSess.rows.filter(Boolean).length"),
      list: JSON.parse(app.run("JSON.stringify(nsfSess.trackList)")), names: JSON.parse(app.run("JSON.stringify(nsfSess.rows.filter(Boolean).map(r => r.name.value))")),
      disabled: app.run(`document.getElementById("impall").disabled`), status: app.el("impstatus").textContent};
  };
  const plain = await open(false), slow = await open(true);
  assert.equal(plain.yAll, 0, "inside the budget nothing yields");
  assert.ok(slow.yTag >= 20, "reading the pick's files hands the thread back: " + slow.yTag);
  assert.ok(slow.yAll - slow.yTag >= 20, "so does opening the album (its parse and its rows): " + (slow.yAll - slow.yTag));
  assert.equal(slow.opened, true);
  assert.equal(slow.rows, 60, "every row exists when the open resolves");
  assert.equal(slow.disabled, false, "Capture all is live again once the list is whole");
  assert.deepEqual(slow.tagged, plain.tagged);
  assert.deepEqual(slow.list, plain.list, "the same track list as the one-block open");
  assert.deepEqual(slow.names, plain.names);
  assert.equal(slow.list.length, 60);
  assert.equal(slow.status, plain.status);
});
