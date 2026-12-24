#!/usr/bin/env node
// tools/no-game-data.mjs — nothing from a game file is committed (story
// Night-Roll-App/night-roll#30 AC5). ROMs, disc images, backups and ripped game
// audio (the N64/PS1/PS2/SNES/NES/GB importers read these) stay on the user's
// own machine; the repo carries only our own songs (albums/*.mid), the demo
// albums we generate (albums-demo/) and the free CC0/MIT fixtures
// (tests/fixtures/free/). Three rules, each failing the check:
//   1. a game-file extension (BANNED_EXT) outside the allowlist;
//   2. a game-file header (N64 ROM byte orders, PSF) under ANY name, so a
//      renamed ROM is still caught — outside the allowlist;
//   3. a binary file over MAX_BINARY bytes outside the allowlist (a renamed
//      disc image or an unpacked soundtrack is big; our own binaries are PNGs
//      and small test data).
// Usage:
//   node tools/no-game-data.mjs             the tracked tree (git ls-files)
//   node tools/no-game-data.mjs --staged    also what the index holds
//   node tools/no-game-data.mjs --history   every blob ever reachable (extension + size)
// Called by tools/prepush.mjs and .github/workflows/no-game-data.yml.
import { execFileSync } from "node:child_process";
import { openSync, readSync, closeSync, statSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

// NO_GAME_DATA_ROOT: the test points the CLI at a throwaway repo
const ROOT = process.env.NO_GAME_DATA_ROOT || path.dirname(path.dirname(fileURLToPath(import.meta.url)));

/** the repo's own, tiny, generated or free game-format files */
export const ALLOW_PREFIXES = ["albums-demo/", "tests/fixtures/free/", "albums/discover/"]; // albums/discover/: openly licensed, each file named in its catalogue.json (tests/discover-catalogue.test.mjs)
export const MAX_BINARY = 1024 * 1024;

const BANNED_EXT = new Set([
  // cartridge ROMs
  "z64", "n64", "v64", "ndd", "sfc", "smc", "swc", "fig", "gba", "gb", "gbc", "nds", "3ds", "nes", "unf", "unif", "smd", "gen", "sms", "gg", "rom",
  // disc images and backups
  "iso", "bin", "cue", "img", "chd", "cso", "cdi", "gdi", "ccd", "mdf", "mds", "nrg", "pbp", "ecm", "7z", "rar", "zip",
  // ripped game audio
  "psf", "minipsf", "psf2", "minipsf2", "usf", "miniusf", "2sf", "mini2sf", "gsf", "minigsf", "ncsf", "minincsf", "ssf", "minissf", "dsf", "minidsf", "qsf", "miniqsf",
  "spc", "rsn", "nsf", "nsfe", "gbs", "hes", "kss", "ay", "sap", "vgm", "vgz", "sgc", "vtx", "xa", "vag", "vb", "seq", "sbk", "bnk", "sf2",
]);
// first bytes of an N64 ROM in its three byte orders (z64, v64, n64) and of a PSF
const MAGIC = [
  ["N64 ROM (z64)", [0x80, 0x37, 0x12, 0x40]],
  ["N64 ROM (v64)", [0x37, 0x80, 0x40, 0x12]],
  ["N64 ROM (n64)", [0x40, 0x12, 0x37, 0x80]],
  ["PSF rip", [0x50, 0x53, 0x46]], // "PSF" + version byte
];

const allowed = p => ALLOW_PREFIXES.some(a => p.startsWith(a));
const extOf = p => { const m = /\.([^./]+)$/.exec(p); return m ? m[1].toLowerCase() : ""; };

/** Judge files. Each is { path, size, head? } where head is the first bytes (a Buffer/array; may be omitted).
 *  Returns the problems as strings; [] is clean. */
export function checkFiles(files) {
  const bad = [];
  for (const f of files) {
    if (allowed(f.path)) continue;
    const ext = extOf(f.path);
    if (BANNED_EXT.has(ext)) { bad.push(`${f.path}: a game-file extension (.${ext})`); continue; }
    if (f.head) {
      const hit = MAGIC.find(([, m]) => m.every((b, i) => f.head[i] === b));
      if (hit) { bad.push(`${f.path}: starts like a ${hit[0]}`); continue; }
      const binary = Array.prototype.includes.call(f.head, 0);
      if (binary && f.size > MAX_BINARY) bad.push(`${f.path}: binary file of ${(f.size / 1048576).toFixed(1)} MB (cap ${MAX_BINARY / 1048576} MB)`);
    }
  }
  return bad;
}

const git = (args, input) => execFileSync("git", ["-C", ROOT, ...args], { encoding: "utf8", input, maxBuffer: 1 << 28 });

function readHead(abs) {
  const fd = openSync(abs, "r");
  try { const b = Buffer.alloc(8192); const n = readSync(fd, b, 0, 8192, 0); return b.subarray(0, n); } finally { closeSync(fd); }
}

/** the tracked tree: from disk (what a push carries is the commit, and the checkout equals it) */
export function treeFiles(extra = []) {
  const names = git(["ls-files", "-z", ...extra]).split("\0").filter(Boolean);
  const out = [];
  for (const p of new Set(names)) {
    let st; try { st = statSync(path.join(ROOT, p)); } catch { continue; } // deleted in the worktree
    if (!st.isFile()) continue;
    out.push({ path: p, size: st.size, head: readHead(path.join(ROOT, p)) });
  }
  return out;
}

/** every blob reachable from any ref, by its path: extension and size only (headers cost a read each) */
export function historyFiles() {
  const objs = git(["rev-list", "--objects", "--all"]).split("\n").filter(l => l.includes(" "));
  const byId = new Map(objs.map(l => { const i = l.indexOf(" "); return [l.slice(0, i), l.slice(i + 1)]; }));
  const info = git(["cat-file", "--batch-check=%(objecttype) %(objectname) %(objectsize)"], [...byId.keys()].join("\n") + "\n").split("\n").filter(Boolean);
  const out = [];
  for (const l of info) {
    const [type, id, size] = l.split(" ");
    if (type === "blob") out.push({ path: byId.get(id), size: Number(size) }); // no head: size cap needs it, so history applies extension + header-less rules only
  }
  return out;
}

const isMain = () => { try { return path.resolve(fileURLToPath(import.meta.url)) === path.resolve(process.argv[1]); } catch { return false; } };
if (isMain()) {
  const history = process.argv.includes("--history");
  const files = history ? historyFiles() : treeFiles(process.argv.includes("--staged") ? ["--cached"] : []);
  const bad = checkFiles(files);
  if (bad.length) {
    console.error(`no-game-data: ${bad.length} file(s) look like game data (story #30 AC5). Game files, ROMs, backups and rips are never committed:\n  ` + bad.join("\n  "));
    process.exit(1);
  }
  console.log(`no-game-data: ok (${files.length} ${history ? "blobs in history" : "tracked files"} checked)`);
}
