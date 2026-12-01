// N64 game backups in the app (#1352; docs/plans/2026-12-01-n64-rom-import.md
// §5–§6): the door turns a backup into its music image before anything else
// sees it (src/import/backup.js), and CHIPS.n64music imports that image as a
// one-file album. Synthetic backups only (tools/n64/make-test-rom.mjs).
import test from "node:test";
import assert from "node:assert/strict";
import { createApp } from "./harness.mjs";
import { makeTestBackup } from "../tools/n64/make-test-rom.mjs";
import { prepareRom } from "../tools/n64/rom.mjs";

const app = await createApp();
const run = (code) => app.run(code);
const val = (code) => JSON.parse(app.run(`JSON.stringify(${code})`));
// the vm has no dynamic import(): CHIPS.n64music's modules, imported here and handed to chipModules.cache
const M = {};
for (const f of ["n64/music-image", "n64/rom", "n64/usf", "n64/ead-usf", "n64/seq-libultra", "n64/notes", "n64/capture", "n64/vadpcm", "n64/bank", "n64/render", "n64/rare", "sounding", "note-preview"])
  Object.assign(M, await import("../tools/" + f + ".mjs"));
app.context.__M = M;
run(`chipModules.cache = Object.assign(chipModules.cache || {}, {n64music: __M});`);
const infos = [];
app.context.__info = (s) => infos.push(String(s));
run(`setInfo = s => __info(s);`);

test("the door: a picked backup becomes its music image before the import sees it; the kind is the image's", async () => {
  const {bytes} = makeTestBackup();
  assert.equal(val(`isBackupHead(new Uint8Array([0x80, 0x37, 0x12, 0x40]))`), true);
  assert.equal(val(`isBackupHead(new Uint8Array([0x40, 0x12, 0x37, 0x80]))`), true);
  assert.equal(val(`isBackupHead(new Uint8Array([0x50, 0x53, 0x46, 0x21]))`), false, "a USF is not a backup");
  app.context.__rom = bytes.slice();
  await run(`openPickedFiles([{name: "My Game.z64", bytes: __rom}])`);
  assert.equal(val(`nsfSess.chip`), "n64music");
  assert.ok(val(`isMusicImageHead(nsfSess.bytes)`), "the session holds the image");
  assert.ok(val(`nsfSess.bytes.length`) < 8192 && bytes.length > 1 << 20, "a few KB kept from a 2 MB backup: " + val(`nsfSess.bytes.length`));
  assert.equal(val(`chipKindOf(nsfSess.bytes, "x.n64music")`), "n64music");
  assert.equal(val(`chipKindOf(__rom, "x.z64")`), null, "a raw backup is never a chip kind: only the door reads it");
});

test("rows: 'Sequence N' with lengths from the image; the steered sequence listed but disabled; Capture all passes it by", () => {
  assert.deepEqual(val(`nsfSess.trackList.map(e => [e.n, e.slot, e.title, e.len || 0, e.disabled || null])`),
    [[1, 1, "Sequence 0", 4, null], [2, 2, "Sequence 1", 1, null], [3, 4, "Sequence 3", 0.5, "The game steers this song — it can't be read from a backup yet"], [4, 5, "Sequence 4", 4, null]]);
  assert.equal(val(`nsfSess.rows[3].cap.disabled`), true);
  assert.equal(val(`nsfSess.rows[1].cap.disabled`), false);
  assert.equal(val(`impBackupLine(nsfSess.nsf.meta)`), " · N64 game backup — the whole score, dry (a backup holds no reverb settings) · 1 sound-effect sequence left out · 1 the game steers (listed, can't be read from a backup yet) · gaps in the numbering are those");
});

test("capture: a row's MIDI comes from the image through sequenceOfRom; a disabled row refuses with its reason", async () => {
  const cap = await run(`CHIPS.n64music.capture(nsfSess.M, null, 30, null, nsfSess, 1)`);
  assert.ok(cap.bytes.length > 100 && cap.looped === true, "the looping song, with its loop");
  app.context.__cap = cap.bytes;
  const parsed = val(`parseMidi(__cap.buffer.slice(__cap.byteOffset, __cap.byteOffset + __cap.byteLength), {trust: true}).tracks.map(t => t.notes.length)`);
  assert.ok(parsed.reduce((a, b) => a + b, 0) > 0, "notes in the MIDI: " + parsed);
  await assert.rejects(() => run(`CHIPS.n64music.capture(nsfSess.M, null, 30, null, nsfSess, 4)`), /The game steers this song/);
  // chip audio's run on the same image: track n is sequence n - 1
  const r = await run(`CHIPS.n64music.run(nsfSess.M)(CHIPS.n64music.parse(nsfSess.M)(nsfSess.bytes), 2, 10, null)`);
  assert.equal(r.result.sequenceId, 1);
  const r5 = await run(`CHIPS.n64music.run(nsfSess.M)(CHIPS.n64music.parse(nsfSess.M)(nsfSess.bytes), 5, 10, null)`);
  assert.equal(r5.result.sequenceId, 4, "track 5 is Sequence 4, though it is the fourth row");
});

test("review H1: a stored track number is the sequence id, so a change in which rows are listed never remaps a kept song", async () => {
  // what a device keeps per song is the row's slot (idbNsfPut {n: slot}); today's import:
  const before = val(`nsfSess.trackList.map(e => [e.title, e.slot])`);
  // the same backup under different row rules (Sequence 0 left out, Sequence 1 now steered): same audio files, other rows
  const set = M.loadMusicImage(run(`nsfSess.bytes`));
  const meta = JSON.parse(JSON.stringify(set.meta));
  meta.rows = meta.rows.filter(r => r.id !== 0).map(r => r.id === 1 ? {...r, status: "steered", reason: "The game steers this song — it can't be read from a backup yet"} : r);
  app.context.__img2 = M.writeMusicImage({meta, rom: set.rom.ranges});
  run(`__oldSess = nsfSess`);
  await run(`openPickedFiles([{name: "My Game.n64music", bytes: __img2}])`);
  const after = val(`nsfSess.trackList.map(e => [e.title, e.slot])`);
  assert.deepEqual(after, before.filter(([t]) => t !== "Sequence 0"), "every surviving row keeps its number");
  for (const [title, slot] of before) {
    const r = await run(`CHIPS.n64music.run(nsfSess.M)(CHIPS.n64music.parse(nsfSess.M)(nsfSess.bytes), ${slot}, 10, null)`);
    assert.equal(r.result.sequenceId, +title.split(" ")[1], title + " (kept as track " + slot + ") still plays its own sequence on the new image");
  }
  await assert.rejects(() => run(`CHIPS.n64music.capture(nsfSess.M, null, 30, null, nsfSess, 2)`), /The game steers this song/, "disabled looked up by id, not row index");
  run(`nsfSess = __oldSess`);
});

test("album titles before the album opens come from the image (importTagged → importAlbums)", async () => {
  const {image} = prepareRom(makeTestBackup().bytes, {fileName: "x.z64", now: () => 0});
  app.context.__img = image;
  await run(`importTagged([{name: "x.n64music", bytes: __img}]).then(t => { __albums = importAlbums(t); })`);
  const albums = val(`__albums.map(a => ({kind: a.kind, label: a.label, titles: a.titles}))`);
  assert.deepEqual(albums, [{kind: "n64music", label: "Nr Test Rom", titles: ["Sequence 0", "Sequence 1", "Sequence 3", "Sequence 4"]}]);
});

test("album title (plan M3): the same backup again reopens its album; another kind's album under that name gets '(all sequences)'", async () => {
  // the harness has no IndexedDB: the device records stand in through idbNsfGet; no published album (offline)
  run(`__recs = {"nr-test-rom": {chip: "usf"}, "other-game": {chip: "n64music"}}; idbNsfGet = async slug => __recs[slug] || null;`);
  assert.equal(await run(`impBackupTitle("Fresh Game")`), "Fresh Game", "nothing here yet");
  assert.equal(await run(`impBackupTitle("Nr Test Rom")`), "Nr Test Rom (all sequences)", "his USF album of the same game");
  assert.equal(await run(`impBackupTitle("Other Game")`), "Other Game", "an earlier import of the same backup");
});

test("a refused backup says why and opens nothing", async () => {
  infos.length = 0;
  const none = new Uint8Array(0x10000); none.set([0x80, 0x37, 0x12, 0x40]);
  app.context.__none = none;
  await run(`nsfSess = null; openPickedFiles([{name: "Empty.z64", bytes: __none}])`);
  assert.equal(val(`nsfSess`), null);
  assert.match(infos.join(" | "), /Empty\.z64: No music Night Roll can read was found in this file/);
});

// review B2/M1: the page side of the door's worker, with a stand-in Worker (the vm has none). "pipe"
// runs the real worker branch (handleN64Prepare); the others fail the way a module 404, a dead
// worker or a stalled one does.
test("prepareBackupInWorker: the real worker branch end to end; never started → inline; stalled → a plain refusal", async () => {
  const { handleN64Prepare } = await import("../tools/chip-worker.mjs");
  const base = new URL("../tools/chip-worker.mjs", import.meta.url);
  const importFn = path => import(new URL(path.replace(/\?.*$/, ""), base).href);
  const fake = mode => url => {
    const w = {url, dead: false, terminate() { w.dead = true; }, postMessage(msg) {
      const send = m => setTimeout(() => { if (!w.dead) w.onmessage({data: m}); });
      if (mode === "pipe") handleN64Prepare(msg.n64prepare, send, importFn);
      else if (mode === "404") setTimeout(() => w.onerror({message: "module 404", preventDefault() {}}));
      else if (mode === "stall") send({progress: 0});
      // "silent": nothing at all
    }};
    return w;
  };
  for (const m of ["pipe", "404", "silent", "stall"]) app.context["__mk_" + m] = fake(m);
  app.context.__blob = new Blob([makeTestBackup().bytes]);
  run(`S.APP_BASE = "http://127.0.0.1/"`); // the vm has no location
  const r = await run(`prepareBackupInWorker(__blob, "My Game.z64", null, {makeWorker: __mk_pipe})`);
  assert.equal(r.name, "My Game.n64music");
  app.context.__img = r.image;
  assert.equal(val(`isMusicImageHead(__img)`), true);
  assert.equal(await run(`prepareBackupInWorker(__blob, "x.z64", null, {makeWorker: __mk_404})`), null, "a worker that never loaded: inline (src is still whole)");
  // the page's timers run on the harness's fake clock: app.tick moves them
  const realTurn = () => new Promise(r => setTimeout(r, 5));
  const silent = run(`prepareBackupInWorker(__blob, "x.z64", null, {makeWorker: __mk_silent})`);
  await realTurn(); app.tick(val(`BACKUP_WORKER_START_MS`) + 1);
  assert.equal(await silent, null, "no word at all: inline");
  const stalled = run(`prepareBackupInWorker(__blob, "x.z64", null, {makeWorker: __mk_stall})`);
  await realTurn(); app.tick(val(`BACKUP_WORKER_START_MS`) + 1); // started (progress 0): the start limit no longer applies
  await realTurn(); app.tick(val(`BACKUP_WORKER_STALL_MS`) - val(`BACKUP_WORKER_START_MS`));
  await assert.rejects(stalled, e => e.message === val(`BACKUP_STALLED`));
  // the caller's own buffer was handed over: no inline copy is left, so it refuses plainly
  app.context.__own = makeTestBackup().bytes;
  await assert.rejects(() => run(`prepareBackupInWorker(__own, "x.z64", null, {makeWorker: __mk_404})`), /Couldn't start reading the game file/);
  // a view of a bigger buffer is copied before it goes: still whole, so inline
  const big = new Uint8Array(0x210000); big.set(makeTestBackup().bytes); app.context.__view = big.subarray(0, 0x200000);
  assert.equal(await run(`prepareBackupInWorker(__view, "x.z64", null, {makeWorker: __mk_404})`), null);
  const said = [];
  app.context.__say = s => said.push(s);
  const inl = await run(`prepareBackupInline(__blob, "My Game.z64", null, __say, true)`);
  assert.equal(inl.name, "My Game.n64music");
  assert.deepEqual(said, ["Reading the game file My Game.z64 here (its helper didn't start) — the page may pause."]);
});

// review T1/T2: the door's other entrances, the title's published branch, the dry render, the sniff constants
test("the sniff constants on the page match the pipeline's (they run before its modules load)", async () => {
  const R = await import("../tools/n64/rom.mjs"), I = await import("../tools/n64/music-image.mjs");
  assert.equal(val(`BACKUP_MAX_BYTES`), R.MAX_BACKUP_BYTES);
  const {bytes} = makeTestBackup();
  for (const o of ["z64", "v64", "n64"]) { app.context.__h = (o === "z64" ? bytes : (await import("../tools/n64/make-test-rom.mjs")).toOrder(bytes.subarray(0, 16), o)).slice(0, 4);
    assert.equal(val(`isBackupHead(__h)`), R.backupOrder(app.context.__h) === o, o); }
  app.context.__h = new TextEncoder().encode(I.MUSIC_IMAGE_MAGIC + "\0\0\0\0\0\0\0\0");
  assert.equal(val(`isMusicImageHead(__h)`), true);
  assert.equal(val(`isMusicImageHead(new Uint8Array(16))`), false);
});

test("a zipped backup: the zip's entry goes through the door, the zip's own bytes are let go first", async () => {
  const {bytes} = makeTestBackup();
  const enc = new TextEncoder(), name = enc.encode("My Game.z64");
  const u16 = n => [n & 255, n >> 8], u32 = n => [n & 255, (n >> 8) & 255, (n >> 16) & 255, (n >>> 24) & 255];
  const local = Uint8Array.from([0x50, 0x4b, 3, 4, 20, 0, 0, 0, ...u16(0), 0, 0, 0, 0, ...u32(0), ...u32(bytes.length), ...u32(bytes.length), ...u16(name.length), ...u16(0), ...name]);
  const cd = Uint8Array.from([0x50, 0x4b, 1, 2, 20, 0, 20, 0, 0, 0, ...u16(0), 0, 0, 0, 0, ...u32(0), ...u32(bytes.length), ...u32(bytes.length), ...u16(name.length), ...u16(0), ...u16(0), ...u16(0), ...u16(0), ...u32(0), ...u32(0), ...name]);
  const eocd = Uint8Array.from([0x50, 0x4b, 5, 6, 0, 0, 0, 0, ...u16(1), ...u16(1), ...u32(cd.length), ...u32(local.length + bytes.length), 0, 0]);
  const zip = new Uint8Array(local.length + bytes.length + cd.length + eocd.length);
  zip.set(local, 0); zip.set(bytes, local.length); zip.set(cd, local.length + bytes.length); zip.set(eocd, local.length + bytes.length + cd.length);
  app.context.__picked = [{name: "backup.zip", bytes: zip}];
  run(`__oldSess2 = nsfSess`);
  await run(`openPickedFiles(__picked)`);
  assert.equal(val(`nsfSess.chip`), "n64music");
  assert.equal(val(`isMusicImageHead(nsfSess.bytes)`), true);
  assert.equal(app.context.__picked[0].bytes, null, "the caller's zip entry no longer holds the zip");
  run(`nsfSess = __oldSess2`);
});

test("iPad hand-over: a backup over 32 MB is refused from its size before readFile brings it in", async () => {
  const calls = [];
  app.context.__fs = {async stat({path}) { calls.push(["stat", path]); return {size: 40 * 1024 * 1024}; },
                      async readFile({path}) { calls.push(["read", path]); return {data: ""}; }, async deleteFile() {}};
  run(`window.Capacitor = {isNativePlatform: () => true, Plugins: {Filesystem: __fs}};`);
  infos.length = 0;
  const url = "file:///private/var/mobile/X/Documents/Inbox/Big%20Game.z64";
  assert.equal(await run(`nativeOpenUrl(${JSON.stringify(url)})`), false);
  assert.deepEqual(calls, [["stat", url]], "never read");
  assert.match(infos.join(" | "), /Big Game\.z64: open a game backup this big from the Import hub instead/);
  // a small one is read as before (stat says so)
  calls.length = 0;
  app.context.__fs.stat = async ({path}) => { calls.push(["stat", path]); return {size: 1024}; };
  await run(`nativeOpenUrl(${JSON.stringify(url)})`);
  assert.deepEqual(calls.map(c => c[0]), ["stat", "read"]);
  run(`delete window.Capacitor;`);
});

test("album title: a published album of another kind under that name gets '(all sequences)'; a slow or failed ask leaves no album failure behind", async () => {
  run(`idbNsfGet = async slug => null; __prevAMF = albumMetaFor;`);
  run(`albumMetaFor = async key => key.includes("/published-game/") ? {nsf: {chip: "usf"}} : (albumMetaFor.lastFail = {dir: key.replace(/\\/x\\.mid$/, ""), why: "offline"}, null);`);
  assert.equal(await run(`impBackupTitle("Published Game")`), "Published Game (all sequences)");
  run(`albumMetaFor.lastFail = {dir: "albums/nes/x", why: "earlier"}`);
  assert.equal(await run(`impBackupTitle("Nothing Here")`), "Nothing Here");
  assert.deepEqual(val(`albumMetaFor.lastFail`), {dir: "albums/nes/x", why: "earlier"}, "the ask's own miss is not an album failure");
  // a network that never answers: the fake clock moves past the limit and the title comes back
  run(`albumMetaFor = () => new Promise(() => {});`);
  const p = run(`impBackupTitle("Slow Game")`);
  await new Promise(r => setTimeout(r, 5)); app.tick(val(`IMP_TITLE_ASK_MS`) + 1);
  assert.equal(await p, "Slow Game");
  run(`albumMetaFor = __prevAMF;`);
});

test("review L3: a backup's render is dry by design — no 'not in this rip' warning", async () => {
  app.context.__img = prepareRom(makeTestBackup().bytes, {fileName: "x.z64", now: () => 0}).image;
  const res = await run(`CHIPS.n64music.run(__M)(CHIPS.n64music.parse(__M)(__img), 1, 2, null)`);
  app.context.__res = res;
  const out = await run(`CHIPS.n64music.render(__M, __res, {sampleRate: 32000})`);
  assert.ok(Object.keys(out.tracks || out).length, "it rendered");
  assert.ok(!(out.warnings || []).some(w => /not in this rip/.test(w)), "warnings: " + JSON.stringify(out.warnings));
});

test("Capture all: every playable row lands, the steered row stays '–' (passed by, never captured)", async () => {
  const a = await createApp();
  a.context.setTimeout = setTimeout; a.context.clearTimeout = clearTimeout; // the queue runs on real time (as capture-golden does)
  a.context.__M = M;
  a.run(`chipModules.cache = Object.assign(chipModules.cache || {}, {n64music: __M});`);
  a.context.__rom = makeTestBackup().bytes;
  await a.run(`openPickedFiles([{name: "My Game.z64", bytes: __rom}])`);
  a.el("impslug").value = "capall-test";
  a.el("impall").click();
  for (let i = 0; i < 1500 && !a.run("nsfSess.allDone"); i++) await new Promise(r => setTimeout(r, 20));
  assert.ok(a.run("nsfSess.allDone"), "the import finished");
  const rows = JSON.parse(a.run(`JSON.stringify([1, 2, 3, 4].map(n => [nsfSess.rows[n].key || null, nsfSess.rows[n].el.dataset.st]))`));
  assert.ok(rows[0][0] && rows[1][0] && rows[3][0], "rows 1, 2, 4 captured: " + JSON.stringify(rows));
  assert.equal(rows[2][0], null, "row 3 (steered) never captured");
  assert.equal(rows[2][1], "silent");
});
