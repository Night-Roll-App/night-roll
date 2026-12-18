// tools/no-game-data.mjs: story #30 AC5, nothing from a game file is committed.
import { test } from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdtempSync, mkdirSync, writeFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { checkFiles, treeFiles, MAX_BINARY } from "../tools/no-game-data.mjs";

const CLI = new URL("../tools/no-game-data.mjs", import.meta.url).pathname;

test("a committed .z64 ROM fails; other game extensions too", () => {
  for (const p of ["games/mario.z64", "x/Game.N64", "a/b.iso", "a/b.cue", "a/b.7z", "albums/n64/song.minipsf", "rips/x.usf", "x/y.spc"])
    assert.equal(checkFiles([{ path: p, size: 10 }]).length, 1, p);
});

test("a renamed N64 ROM is caught by its header", () => {
  const rom = Buffer.from([0x80, 0x37, 0x12, 0x40, 0, 0, 0, 0]);
  assert.match(checkFiles([{ path: "assets/data.dat", size: 8, head: rom }])[0], /N64 ROM/);
});

test("a big binary fails, a big text file and a small binary pass", () => {
  const bin = Buffer.from([1, 0, 2]), txt = Buffer.from("{}");
  assert.equal(checkFiles([{ path: "a/blob.dat", size: MAX_BINARY + 1, head: bin }]).length, 1);
  assert.equal(checkFiles([{ path: "a/blob.dat", size: MAX_BINARY, head: bin }]).length, 0);
  assert.equal(checkFiles([{ path: "vendor/soundfonts/x.json", size: 3e6, head: txt }]).length, 0);
});

test("the repo's own free fixtures and demo albums are allowlisted", () => {
  assert.deepEqual(checkFiles([{ path: "tests/fixtures/free/nsf/Cave.nsf", size: 5000 }, { path: "albums-demo/a.zip", size: 5e6, head: Buffer.from([0]) }]), []);
});

test("the real tracked tree is clean", () => {
  assert.deepEqual(checkFiles(treeFiles()), []);
});

test("CLI: a throwaway repo with a committed .z64 exits 1, a clean one exits 0", () => {
  const dir = mkdtempSync(path.join(tmpdir(), "ngd-"));
  try {
    mkdirSync(path.join(dir, "tools"));
    const run = () => { try { execFileSync(process.execPath, [CLI], { env: { ...process.env, NO_GAME_DATA_ROOT: dir }, stdio: "pipe" }); return 0; } catch (e) { return e.status; } };
    const g = (...a) => execFileSync("git", ["-C", dir, ...a], { stdio: "pipe" });
    g("init", "-q");
    writeFileSync(path.join(dir, "ok.txt"), "hi");
    g("add", ".");
    assert.equal(run(), 0);
    writeFileSync(path.join(dir, "mario.z64"), Buffer.from([0x80, 0x37, 0x12, 0x40]));
    g("add", ".");
    assert.equal(run(), 1);
  } finally { rmSync(dir, { recursive: true }); }
});
