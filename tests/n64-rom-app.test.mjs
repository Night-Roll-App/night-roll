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
    [[1, 1, "Sequence 0", 4, null], [2, 2, "Sequence 1", 1, null], [3, 3, "Sequence 3", 0.5, "The game steers this song — it can't be read from a backup yet"], [4, 4, "Sequence 4", 4, null]]);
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
  await assert.rejects(() => run(`CHIPS.n64music.capture(nsfSess.M, null, 30, null, nsfSess, 3)`), /The game steers this song/);
  // chip audio's run on the same image: track n is row n
  const r = await run(`CHIPS.n64music.run(nsfSess.M)(CHIPS.n64music.parse(nsfSess.M)(nsfSess.bytes), 2, 10, null)`);
  assert.equal(r.result.sequenceId, 1);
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
