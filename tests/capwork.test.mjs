// src/import/capwork.js (story #22): the page side of the capture worker. The vm harness has no Worker, so every
// other test captures inline; here a FakeWorker stands in. Loopback: it hands each message to the real worker's
// handlers (tools/capture-worker.mjs, real modules) — the whole import, run through the worker, stores the draft
// tests/fixtures/capture-golden.json pins for the inline import. Then the fallbacks (AC3) and the failures.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import { createHash } from "node:crypto";
import { fileURLToPath, pathToFileURL } from "node:url";
import { createApp } from "./harness.mjs";
import { makeTestNSFLoopingArpeggio } from "../tools/nsf/make-test-nsf.mjs";
import { createCaptureState, handleOpen, handleCapture } from "../tools/capture-worker.mjs";

const ROOT = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const GOLDEN = JSON.parse(readFileSync(path.join(ROOT, "tests", "fixtures", "capture-golden.json"), "utf8"));
const load = f => import(pathToFileURL(path.join(ROOT, "tools", f + ".mjs")).href);
const sha = bytes => createHash("sha256").update(Buffer.from(bytes)).digest("hex");
const until = async (fn, what) => { for (let i = 0; i < 1500; i++) { if (fn()) return; await new Promise(r => setTimeout(r, 10)); } assert.fail("timed out: " + what); };

// a worker double: `reply(w, msg)` decides what it answers; every instance and message is kept
function fakeWorkerClass(reply, log) {
  return class FakeWorker {
    constructor(url, opts) { this.url = url; this.opts = opts; this.sent = []; this.terminated = false; log.push(this); }
    postMessage(m, transfer) { this.sent.push(m); Promise.resolve().then(() => reply(this, m, transfer)); }
    emit(m) { if (!this.terminated && this.onmessage) this.onmessage({data: m}); }
    fail(message) { if (!this.terminated && this.onerror) this.onerror({message, preventDefault() {}}); }
    terminate() { this.terminated = true; }
  };
}
// the real handlers behind a structured clone, as a browser's postMessage would
function loopback() {
  const st = createCaptureState();
  let chain = Promise.resolve();
  return (w, m, transfer) => {
    const data = structuredClone(m, {transfer: transfer || []});
    const post = (out, tr) => { const c = structuredClone(out, {transfer: tr || []}); setTimeout(() => w.emit(c)); };
    chain = chain.then(() => data.open ? handleOpen(st, data.open, post) : handleCapture(st, data.capture, post));
  };
}
async function nsfImport({Worker, slug = "goldentest"}) {
  const mods = await Promise.all(["nsf/nsf", "nsf/notes", "nsf/midi-write", "nsf/apu-render"].map(load));
  const app = await createApp();
  const C = app.context;
  C.setTimeout = setTimeout; C.clearTimeout = clearTimeout; C.setInterval = setInterval; C.clearInterval = clearInterval;
  C.structuredClone = structuredClone;
  if (Worker) C.Worker = Worker;
  C.__M = Object.assign({}, ...mods);
  C.__base = pathToFileURL(ROOT).href + "/";
  C.__loaded = [{name: "test-song.nsf", bytes: new Uint8Array(makeTestNSFLoopingArpeggio())}];
  app.run("chipModules.cache = {nsf: __M}; S.APP_BASE = __base");
  app.el("impslug").value = slug;
  app.el("impsecs").value = "10";
  await app.run("openPickedFiles(__loaded)");
  return app;
}
const flowFacts = async app => {
  const key = app.run("nsfSess.rows[1].key");
  const draft = JSON.parse(await app.run(`draftRead(${JSON.stringify(key)}).then(d => JSON.stringify(d))`));
  return {key, status: app.run("nsfSess.rows[1].st.textContent"), stub: app.store.get("ff1roll-draft-" + key) || null,
    draftSha256: sha(new TextEncoder().encode(JSON.stringify(draft))), notes: draft.tracks.reduce((a, t) => a + t.notes.length, 0),
    anns: app.store.get("ff1roll-notes-" + key) || null};
};

test("the import captures in the worker and stores exactly the draft the inline import stores (capture-golden's whole import)", async () => {
  const made = [], reply = loopback();
  const app = await nsfImport({Worker: fakeWorkerClass(reply, made)});
  app.el("impall").click();
  await until(() => app.run("nsfSess.allDone"), "the import");
  assert.equal(made.length, 1, "one worker for the job (both captures: 10 s, then the 300 s retry)");
  const w = made[0];
  assert.match(w.url, /tools\/capture-worker\.mjs\?v=/); assert.equal(w.opts.type, "module");
  assert.deepEqual(w.sent.map(m => m.capture ? m.capture.secs : "open"), ["open", 10, 300], "opened once, then the song and its no-loop retry");
  assert.match(w.sent[0].open.core, /^file:.*\/src\/audio\/capcore\.js\?v=/);
  assert.equal(w.sent[1].capture.slot, 1);
  assert.deepEqual(await flowFacts(app), GOLDEN["flow-nsf-loop"], "the worker's import is the inline import, byte for byte");
  assert.ok(w.terminated, "the job's end ends its worker");
  assert.equal(app.run("S.capWorker"), null);
});

test("AC3: a page with no module workers (the constructor throws) captures inline, the same draft, and stops trying", async () => {
  const made = [];
  const Throws = class { constructor() { made.push(1); throw new Error("module workers unsupported"); } };
  const app = await nsfImport({Worker: Throws});
  app.el("impall").click();
  await until(() => app.run("nsfSess.allDone"), "the import");
  assert.deepEqual(await flowFacts(app), GOLDEN["flow-nsf-loop"], "today's block-by-block capture ran");
  assert.equal(app.run("S.capWorkerOff"), true, "latched for the page's life");
  app.run("captureJobStart([1], impStatus)");
  await until(() => !app.run(`jobsFind("capture", null, true)`), "the re-capture");
  assert.equal(made.length, 1, "never constructed again");
});

test("AC3: a worker whose modules fail to load (or whose script errors before it opens) → that song inline; twice in a row → inline from then on", async () => {
  // this song captures twice (10 s finds no loop, then the 300 s retry): two captures, two chances to load
  const made = [], good = loopback();
  let mode = "first-fails";
  const reply = (w, m, tr) => {
    if (mode === "first-fails" && made.indexOf(w) === 0) { if (m.open) w.emit({error: "couldn't load module tools/nsf/nsf.mjs: TypeError", code: "load"}); return; }
    if (mode === "script") { w.fail("Importing a module script failed."); return; }
    good(w, m, tr);
  };
  const app = await nsfImport({Worker: fakeWorkerClass(reply, made)});
  app.el("impall").click();
  await until(() => app.run("nsfSess.allDone"), "the import");
  assert.equal(made.length, 2, "the first worker failed to load; the retry got a new one");
  assert.ok(made[0].terminated);
  assert.deepEqual(made[1].sent.map(m => m.capture ? m.capture.secs : "open"), ["open", 300], "the 300 s retry ran in the second worker");
  assert.deepEqual(await flowFacts(app), GOLDEN["flow-nsf-loop"], "inline first pass, worker retry: the same draft");
  assert.equal(app.run("S.capWorkerLoadFails"), 0, "a worker that opened clears the count"); assert.equal(app.run("S.capWorkerOff"), false);
  mode = "script";
  app.run("captureJobStart([1], impStatus)");
  await until(() => !app.run(`jobsFind("capture", null, true)`), "the re-capture");
  assert.equal(made.length, 4);
  assert.match(app.run("nsfSess.rows[1].st.textContent"), /^✓ saved · /, "both script errors fell back to the page");
  assert.equal(app.run("S.capWorkerOff"), true, "two in a row: inline from now on");
  app.run("captureJobStart([1], impStatus)");
  await until(() => !app.run(`jobsFind("capture", null, true)`), "the third capture");
  assert.equal(made.length, 4, "no more workers");
  assert.match(app.run("nsfSess.rows[1].st.textContent"), /^✓ saved · /);
});

test("a worker that crashes mid-capture fails that song (not inline); the capture's own error is the song's message", async () => {
  const made = [];
  let mode = "crash";
  const reply = (w, m) => {
    if (m.open) { w.emit({opened: true}); return; }
    w.emit({req: m.capture.req, progress: 0.4});
    if (mode === "crash") setTimeout(() => w.fail("out of memory"));
    else w.emit({req: m.capture.req, error: "this song needs its library file x.psflib — pick it together with the songs"});
  };
  const app = await nsfImport({Worker: fakeWorkerClass(reply, made), slug: "crashtest"});
  app.el("impall").click();
  await until(() => !app.run(`jobsFind("capture", null, true)`), "the job");
  assert.equal(app.run("nsfSess.rows[1].st.textContent"), "failed: the capture stopped (the worker crashed)");
  assert.equal(app.run("S.capWorkerOff"), false, "a crash is the song's, not the page's");
  mode = "error";
  app.run("captureJobStart([1], impStatus)");
  await until(() => !app.run(`jobsFind("capture", null, true)`), "the re-capture");
  assert.equal(app.run("nsfSess.rows[1].st.textContent"), "failed: this song needs its library file x.psflib — pick it together with the songs");
  assert.equal(made.length, 2, "a fresh worker for the next job");
});

test("✕ on the job ends the worker at once and the song reads cancelled", async () => {
  const made = [];
  const reply = (w, m) => {
    if (m.open) { w.emit({opened: true}); return; }
    let p = 0; const beat = setInterval(() => { if (w.terminated) return clearInterval(beat); w.emit({req: m.capture.req, progress: (p = Math.min(0.99, p + 0.01))}); }, 5);
  };
  const app = await nsfImport({Worker: fakeWorkerClass(reply, made), slug: "canceltest"});
  app.el("impall").click();
  await until(() => made.length && made[0].sent.length === 2, "the capture started");
  await new Promise(r => setTimeout(r, 30));
  app.run(`jobCancel(jobsFind("capture", null, true).id)`);
  await until(() => !app.run(`jobsFind("capture", null, true)`), "the job ends");
  assert.ok(made[0].terminated, "terminated");
  assert.equal(app.run("nsfSess.rows[1].st.textContent"), "cancelled");
});
