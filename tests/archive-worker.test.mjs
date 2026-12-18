// tools/archive-worker.mjs (story Night-Roll-App/retro-player#15): the .7z/.rar/.rsn unpacker, run here in plain Node
// on the real WASM (vendor/libarchive). Fixtures: tests/fixtures/free/archives (libarchive's own BSD test archives,
// 7z made with bsdtar from the free NSFs, made-up bytes) and stored RAR 5 built in memory (tests/helpers/rar-store.mjs).
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import { createHash } from "node:crypto";
import { fileURLToPath } from "node:url";
import { createArchiveState, handleOpen, handlePiece, handleList, handleExtract, rar5Encrypted, archivePath, archiveErrorCode, ARCHIVE_BLOCK } from "../tools/archive-worker.mjs";
import { rarStore } from "./helpers/rar-store.mjs";

const ROOT = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const FX = path.join(ROOT, "tests", "fixtures", "free", "archives");
const fx = name => new Uint8Array(readFileSync(path.join(FX, name)));
const sha = b => createHash("sha256").update(Buffer.from(b)).digest("hex");

// the worker's handlers, fed as the page feeds them: open, the archive in pieces, list, extract
async function run(bytes, {piece = 1000, maxEntries = 100, paths} = {}) {
  const st = createArchiveState(), out = [];
  const post = m => out.push(m);
  await handleOpen(st, {size: bytes.length}, post);
  assert.deepEqual(out.pop(), {opened: true});
  for (let at = 0; at < bytes.length; at += piece) handlePiece(st, {at, bytes: bytes.slice(at, at + piece)}, post);
  if (bytes.length) assert.equal(out.pop().got, bytes.length);
  handleList(st, {req: 1, maxEntries}, post);
  const listed = out.pop();
  if (!listed.entries) return {listed};
  const want = paths || listed.entries.filter(e => e.file).map(e => e.path);
  handleExtract(st, {req: 2, paths: want}, post);
  const msgs = out.splice(0);
  return {listed, msgs, files: Object.fromEntries(msgs.filter(m => m.file).map(m => [m.file.path, m.file.bytes]))};
}
const extracted = r => Object.fromEntries(r.msgs.filter(m => m.file).map(m => [m.file.path, m.file.bytes.length]));

test("7z (LZMA and LZMA2, made by bsdtar from the free NSFs) lists and unpacks every file with its folders, no ./ and no folder entries kept", async () => {
  const tree = path.join(ROOT, "tests", "fixtures", "free", "tree");
  for (const name of ["starter-nes.7z", "starter-nes-lzma2.7z"]) {
    const r = await run(fx(name));
    const files = r.listed.entries.filter(e => e.file).map(e => e.path).sort();
    assert.deepEqual(files, ["starter-nes/Spring OST/another new soundtrack.nsf", "starter-nes/Ted Kerr/BattleTheme.nsf", "starter-nes/Ted Kerr/Cave.nsf",
      "starter-nes/Ted Kerr/RPGBattleTheme-Min.nsf", "starter-nes/Ted Kerr/victory.nsf", "starter-nes/Warlord's Realm/Warlord's Realm.nsf", "starter-nes/Warlord's Realm/license.txt"], name);
    assert.ok(r.listed.entries.filter(e => !e.file).every(e => e.path.endsWith("/")), "folders are listed as not files");
    for (const p of files) assert.equal(sha(r.msgs.find(m => m.file && m.file.path === p).file.bytes), sha(readFileSync(path.join(tree, p))), name + ": " + p + " byte for byte");
    assert.deepEqual(r.msgs.at(-1), {req: 2, done: true});
  }
});

test("RAR 4 (compressed, a folder, a link) and RAR 5 (stored, compressed): libarchive's own test archives", async () => {
  const r4 = await run(fx("rar4.rar"));
  assert.deepEqual(extracted(r4), {"test.txt": 20, "testdir/test.txt": 20}, "the link and the folders are not files");
  assert.equal(new TextDecoder().decode(r4.files["test.txt"]), "test text document\r\n");
  assert.deepEqual(extracted(await run(fx("rar5-stored.rar"))), {"helloworld.txt": 29});
  assert.deepEqual(extracted(await run(fx("rar5.rar"))), {"test.bin": 1200});
});

test("a stored RAR 5 built in memory (how the tests make .rar and .rsn) reads back byte for byte", async () => {
  const spc = new Uint8Array(0x10200).map((_, i) => i * 31 & 0xFF), txt = new TextEncoder().encode("info");
  const r = await run(rarStore([{path: "Set/01 Intro.spc", bytes: spc}, {path: "Set/info.txt", bytes: txt}]));
  assert.deepEqual(r.listed.entries.map(e => [e.path, e.size, e.file]), [["Set/01 Intro.spc", spc.length, true], ["Set/info.txt", 4, true]]);
  assert.equal(sha(r.files["Set/01 Intro.spc"]), sha(spc));
  assert.equal(rar5Encrypted(rarStore([{path: "a", bytes: txt}])), false);
});

test("a solid 7z: an entry after big ones unpacks right (they are read and thrown away, never skipped: a skip breaks later reads)", async () => {
  const r = await run(fx("solid-skip.7z"), {paths: ["c.bin"]});
  assert.deepEqual(Object.keys(r.files), ["c.bin"]);
  assert.equal(sha(r.files["c.bin"]), "b77d80636b42725e5976e517db39090f5d5e612b73444dd361294c5ef4068492");
  assert.deepEqual(r.msgs.at(-1), {req: 2, done: true});
  const pcts = r.msgs.filter(m => "progress" in m).map(m => m.progress);
  assert.ok(pcts.length >= 3 && pcts.at(-1) === 1 && pcts.every((p, i) => !i || p > pcts[i - 1]), "progress rises to 1 as the entries before it are read: " + pcts);
});

test("a big entry comes out in blocks, a progress message after each", async () => {
  const big = new Uint8Array(ARCHIVE_BLOCK * 2 + 123).map((_, i) => i & 0xFF);
  const r = await run(rarStore([{path: "big.bin", bytes: big}]), {piece: 4 * 1024 * 1024});
  assert.equal(sha(r.files["big.bin"]), sha(big));
  assert.deepEqual(r.msgs.filter(m => "progress" in m).length, 3, "three blocks, three progress messages");
});

test("names keep their letters (the UTF-8 locale) and lose a leading ./", async () => {
  const r = await run(fx("dot-names.7z"));
  assert.deepEqual(r.listed.entries.filter(e => e.file).map(e => e.path), ["ゼルダ/01 Überwelt.txt"]);
  assert.equal(new TextDecoder().decode(r.files["ゼルダ/01 Überwelt.txt"]), "not music");
  assert.equal(archivePath("./a/b.spc"), "a/b.spc"); assert.equal(archivePath("/a.spc"), "a.spc"); assert.equal(archivePath("./"), "");
});

test("password-protected: RAR 4 by its entries' flag, RAR 5 by its headers, 7z with encrypted headers", async () => {
  const r4 = await run(fx("password-rar4.rar"));
  assert.ok(r4.listed.entries.every(e => e.enc), "RAR 4 entries say they are encrypted");
  assert.equal(r4.msgs.at(-1).code, "password", "extracting one says password (its own error is \"Prefix found\")");
  assert.equal((await run(fx("password-rar5.rar"))).listed.code, "password");
  assert.equal((await run(fx("password-header.7z"))).listed.code, "password");
});

test("damaged: a bad RAR, a cut 7z, nothing at all; too many entries", async () => {
  const bad = await run(fx("bad.rar"));
  assert.deepEqual([bad.msgs.at(-1).code, bad.msgs.at(-1).error], ["damaged", "Bad RAR file data"]);
  assert.equal((await run(fx("cut.7z"))).listed.code, "damaged");
  assert.equal((await run(new TextEncoder().encode("this is not an archive at all"))).listed.code, "damaged");
  const many = rarStore(Array.from({length: 6}, (_, i) => ({path: i + ".spc", bytes: new Uint8Array([i])})));
  assert.equal((await run(many, {maxEntries: 5})).listed.code, "entries");
  assert.equal((await run(many, {maxEntries: 6})).listed.entries.length, 6);
  assert.deepEqual(["Truncated 7-Zip file body", "Passphrase required", "Cannot enlarge memory", "Aborted(OOM)"].map(archiveErrorCode), ["damaged", "password", "memory", "memory"]);
});

test("pieces out of order are refused", async () => {
  const st = createArchiveState(), out = [];
  await handleOpen(st, {size: 10}, m => out.push(m));
  handlePiece(st, {at: 5, bytes: new Uint8Array(5)}, m => out.push(m));
  assert.equal(out.at(-1).code, "damaged");
});

test("the glue fails to load: code load", async () => {
  const out = [];
  await handleOpen(createArchiveState(), {size: 10}, m => out.push(m), async () => { throw new Error("404"); });
  assert.deepEqual(out, [{error: "404", code: "load"}]);
});
