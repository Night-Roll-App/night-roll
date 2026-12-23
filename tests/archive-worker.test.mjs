// tools/archive-worker.mjs (story Night-Roll-App/retro-player#15): the .7z/.rar/.rsn unpacker, run here in plain Node
// on the real WASM (vendor/libarchive). Fixtures: tests/fixtures/free/archives (libarchive's own BSD test archives,
// 7z made with bsdtar from the free NSFs, made-up bytes) and stored RAR 5 built in memory (tests/helpers/rar-store.mjs).
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, existsSync, statSync, mkdirSync, writeFileSync } from "node:fs";
import { tmpdir, homedir } from "node:os";
import { crc32 } from "node:zlib";
import path from "node:path";
import { createHash } from "node:crypto";
import { fileURLToPath } from "node:url";
import { createArchiveState, handleOpen, handlePiece, handleList, handleExtract, rar5Encrypted, archivePath, archiveErrorCode, ARCHIVE_BLOCK } from "../tools/archive-worker.mjs";
import { rarStore } from "./helpers/rar-store.mjs";
import { readRar4Headers, Ppmd7 } from "../tools/rar-solid.mjs";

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

// Real solid RAR 4 sets (.rsn, every file after the first continues the one before it): fetched from snesmusic.org
// into the OS temp folder (the cache tools/real-archives-test.mjs in retro-player shares), or read from
// $RETRO_SAMPLES; skipped offline. Never committed: game rips are others' music (no-game-data). Each file's bytes are
// checked against the CRC32 its own RAR header carries, so a wrong decoder cannot pass.
const REAL_RSN = [
  ["qbert3.rsn", "https://www.snesmusic.org/v2/download.php?spcNow=qb3", 82394, 19],
  ["3nkb.rsn", "https://www.snesmusic.org/v2/download.php?spcNow=3nkb", 163109, 17],
];
async function realArchive(name, url, size) {
  const local = path.join(process.env.RETRO_SAMPLES || path.join(homedir(), "Desktop", "Retro Player test archives"), name);
  const cache = path.join(tmpdir(), "retro-real-archives", name);
  for (const p of [local, cache]) if (existsSync(p) && statSync(p).size === size) return new Uint8Array(readFileSync(p));
  try {
    const res = await fetch(url, {headers: {"User-Agent": "Mozilla/5.0"}, signal: AbortSignal.timeout(30000)});
    if (!res.ok) return null;
    const bytes = new Uint8Array(await res.arrayBuffer());
    if (bytes.length !== size) return null;
    mkdirSync(path.dirname(cache), {recursive: true});
    writeFileSync(cache, bytes);
    return bytes;
  } catch (err) { return null; } // offline
}
// name → CRC32 from each RAR 4 file header (type 0x74), read straight off the bytes
function rar4Crcs(b) {
  const dv = new DataView(b.buffer, b.byteOffset, b.byteLength), out = {};
  for (let p = 7; p + 7 <= b.length; ) {
    const type = b[p + 2], flags = dv.getUint16(p + 3, true), size = dv.getUint16(p + 5, true);
    if (type === 0x7B) break;
    const add = type === 0x74 || flags & 0x8000 ? dv.getUint32(p + 7, true) : 0;
    if (type === 0x74) out[new TextDecoder("latin1").decode(b.subarray(p + 32, p + 32 + dv.getUint16(p + 26, true)))] = dv.getUint32(p + 16, true);
    p += size + add;
  }
  return out;
}
const isSpc = b => new TextDecoder("latin1").decode(b.subarray(0, 27)) === "SNES-SPC700 Sound File Data";

for (const [name, url, size, count] of REAL_RSN) {
  test("a real solid RAR 4 set (" + name + ", snesmusic.org) lists and unpacks every file, each matching its CRC32", async t => {
    const bytes = await realArchive(name, url, size);
    if (!bytes) return t.skip("offline: " + url);
    const crcs = rar4Crcs(bytes);
    assert.equal(Object.keys(crcs).length, count);
    const r = await run(bytes);
    assert.ok(r.listed.entries, "listed: " + JSON.stringify(r.listed));
    assert.deepEqual(r.listed.entries.map(e => e.path), Object.keys(crcs));
    assert.deepEqual(r.msgs.at(-1), {req: 2, done: true}, JSON.stringify(r.msgs.at(-1)));
    for (const e of r.listed.entries) {
      assert.equal(r.files[e.path].length, e.size, e.path + " unpacks to its listed size");
      assert.equal(crc32(r.files[e.path]), crcs[e.path], e.path + " matches its CRC32");
      if (e.path.endsWith(".spc")) assert.ok(isSpc(r.files[e.path]), e.path + " is an SPC");
    }
  });
}

test("a real solid RAR 4 set: one late song alone unpacks right (the songs before it are decoded, not skipped)", async t => {
  const bytes = await realArchive(...REAL_RSN[1]);
  if (!bytes) return t.skip("offline");
  const r = await run(bytes, {paths: ["3nkb-v02.spc"]});
  assert.deepEqual(Object.keys(r.files), ["3nkb-v02.spc"]);
  assert.equal(crc32(r.files["3nkb-v02.spc"]), rar4Crcs(bytes)["3nkb-v02.spc"]);
});

test("a solid RAR 4 cut or damaged says damaged (each file's CRC32 is checked), never wrong bytes", async t => {
  const bytes = await realArchive(...REAL_RSN[0]);
  if (!bytes) return t.skip("offline");
  const bad = bytes.slice();
  bad[bytes.length >> 1] ^= 0x55;
  const r = await run(bad);
  assert.equal(r.msgs.at(-1).code, "damaged", JSON.stringify(r.msgs.at(-1)));
  const cut = await run(bytes.slice(0, bytes.length - 5000));
  assert.equal((cut.msgs ? cut.msgs.at(-1) : cut.listed).code, "damaged");
});

test("a RAR 4 that is not solid still goes to libarchive; the solid reader only takes a RAR 4 with a solid file", () => {
  assert.equal(readRar4Headers(fx("rar4.rar")), null);
  assert.equal(readRar4Headers(fx("rar5.rar")), null);
  assert.equal(readRar4Headers(fx("starter-nes.7z")), null);
});

// The solid reader's PPM model (PPMd var.H) is the one 7-Zip uses for its own PPMd, with a different range coder: a 7z
// PPMd stream with 64 KB of model memory (made with 7-Zip from the first 60,000 bytes of docs/HELP.md) restarts the
// model 22 times, glues free blocks 40 times and rescales 62 times; every byte must come back.
class Ppmd7z extends Ppmd7 {
  rcInit() { this.readByte(); this.range = 0xFFFFFFFF; this.code = 0; for (let i = 0; i < 4; i++) this.code = (this.code * 256 + this.readByte()) >>> 0; }
  threshold(total) { this.range = Math.floor(this.range / total) >>> 0; return Math.floor(this.code / this.range); }
  norm() { while (this.range < 1 << 24) { this.code = ((this.code << 8) | this.readByte()) >>> 0; this.range = (this.range << 8) >>> 0; } }
  decode(start, size) { this.code = (this.code - start * this.range) >>> 0; this.range = (this.range * size) >>> 0; this.norm(); }
  decodeBit(size0) {
    const nb = ((this.range >>> 14) * size0) >>> 0;
    const bit = this.code < nb ? 0 : 1;
    if (bit) { this.code = (this.code - nb) >>> 0; this.range = (this.range - nb) >>> 0; } else this.range = nb;
    this.norm();
    return bit;
  }
}
test("the PPM model decodes a 7-Zip PPMd stream byte for byte under memory pressure", () => {
  const b = fx("ppmd-small-mem.7z");
  const packed = Number(new DataView(b.buffer, b.byteOffset).getBigUint64(12, true)), s = b.subarray(32, 32 + packed);
  let p = 0;
  const m = new Ppmd7z(() => p < s.length ? s[p++] : 0);
  m.alloc(64 * 1024); m.rcInit(); m.init(32);
  const out = new Uint8Array(60000);
  for (let i = 0; i < out.length; i++) out[i] = m.decodeSymbol();
  assert.equal(sha(out), "2e48050e252a150a51c9ab3f0dee43a2f7b5bd8dbac7435881b4b3eb7210de1c");
});

test("an entry of 2 GB or more is listed at its real size (archive_entry_size is an int64; the number cwrap gave it negative, read as empty)", async () => {
  const three = 3_000_000_000, asInt32 = three | 0; // what the wasm hands back as its low word: negative
  assert.ok(asInt32 < 0);
  const st = createArchiveState(), out = [];
  const fakeM = {
    HEAPU8: new Uint8Array(64),
    cwrap: name => ({
      archive_open: () => 1, get_next_entry: (() => { let n = 0; return () => (n++ ? 0 : 7); })(), archive_read_data_skip: () => 0,
      archive_close: () => {}, archive_entry_size: () => asInt32, archive_entry_pathname: () => "Set/big.bin", archive_entry_filetype: () => 0o100000,
      archive_entry_is_encrypted: () => 0, archive_error_string: () => "", malloc: () => 8, free: () => {}, get_filedata: () => 0,
    })[name],
  };
  await handleOpen(st, {size: 4}, m => out.push(m), async () => async () => fakeM);
  handlePiece(st, {at: 0, bytes: new Uint8Array(4)}, m => out.push(m));
  handleList(st, {req: 1, maxEntries: 10}, m => out.push(m));
  const listed = out.at(-1);
  assert.deepEqual(listed.entries, [{path: "Set/big.bin", size: three, file: true, enc: false}]);
});
