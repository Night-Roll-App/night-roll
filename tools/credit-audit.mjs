#!/usr/bin/env node
// tools/credit-audit.mjs — how many rip files carry a composer credit, per
// format, read with the importer's own readers (tools/credit.mjs and each
// format's parser). Read-only: it opens files and prints a table, nothing
// else. The table is docs/plans/2026-12-03-retro-composers.md §1's.
//
//   node tools/credit-audit.mjs [root] [--names]
//
// root: a folder of <system>/<album>/…files (default
// ~/work/night-roll/music-downloads; systems nes, game-boy, snes, ps1, ps2,
// n64; a "dl" folder holds the downloaded archive and is skipped).
// --names: also list every credit with a non-ASCII character, to check the
// UTF-8 / Latin-1 decode by eye.
import { readdirSync, readFileSync, statSync, existsSync } from "node:fs";
import { homedir } from "node:os";
import path from "node:path";
import { parseNSF, nsfeToNsf } from "./nsf/nsf.mjs";
import { parseGBS } from "./gbs/gbs.mjs";
import { parseSPC } from "./spc/spc.mjs";
import { parsePSF } from "./psx/psf.mjs";
import { parsePSF2 } from "./ps2/psf2.mjs";
import { psfFileCredit, musicByCredit, decodeTagBytes } from "./credit.mjs";
import { libLookup } from "./libname.mjs";

const args = process.argv.slice(2);
const names = args.includes("--names");
const root = args.find(a => !a.startsWith("--")) || path.join(homedir(), "work/night-roll/music-downloads");
const SYSTEMS = ["nes", "game-boy", "snes", "ps1", "ps2", "n64"];

// extension -> [row label, reader: bytes -> {credit, libs?}]
const FORMATS = {
  nsf: ["NES .nsf header", b => parseNSF(b, {expansion: true})],
  nsfe: ["NES .nsfe auth", b => nsfeToNsf(b)],
  gbs: ["Game Boy .gbs header", b => parseGBS(b)],
  spc: ["SNES .spc ID666 / xid6", b => parseSPC(b)],
  psf: ["PS1 .psf / .minipsf", b => parsePSF(b)], minipsf: ["PS1 .psf / .minipsf", b => parsePSF(b)],
  psf2: ["PS2 .psf2 / .minipsf2", b => parsePSF2(b)], minipsf2: ["PS2 .psf2 / .minipsf2", b => parsePSF2(b)],
  usf: ["N64 .usf / .miniusf", b => ({credit: psfFileCredit(b), libs: parsePSF(b).libs})], miniusf: ["N64 .usf / .miniusf", b => ({credit: psfFileCredit(b), libs: parsePSF(b).libs})],
};
const walk = (dir, out = []) => {
  for (const e of readdirSync(dir)) {
    if (e === "dl" || e.startsWith(".")) continue;
    const f = path.join(dir, e);
    if (statSync(f).isDirectory()) walk(f, out); else out.push(f);
  }
  return out;
};
const rows = new Map(); // label -> {files, own, withLib, unread, albums: Map(album -> Set(credit)), albumsAll: Set}
const row = label => { if (!rows.has(label)) rows.set(label, {files: 0, own: 0, withLib: 0, unread: 0, albums: new Map(), albumsAll: new Set()}); return rows.get(label); };
const accented = new Map();
const nes = {albums: 0, m3uLine: 0, m3uReal: 0, onlyM3u: 0, headerReal: 0, either: 0};

for (const sys of SYSTEMS) {
  const sysDir = path.join(root, sys);
  if (!existsSync(sysDir) || !statSync(sysDir).isDirectory()) continue;
  for (const album of readdirSync(sysDir)) {
    const albumDir = path.join(sysDir, album);
    if (!statSync(albumDir).isDirectory()) continue;
    const files = walk(albumDir), id = sys + "/" + album;
    const libBytes = {}; // a set's libraries, by lower-cased name, read once
    for (const f of files) if (/\.(psflib|psf2lib|usflib)$/i.test(f)) libBytes[path.basename(f).toLowerCase()] = {bytes: readFileSync(f)};
    let nsfCredit = "", by = "", nsfeBy = "", byLine = false, hasNsf = false;
    for (const f of files) {
      const ext = (f.match(/\.([a-z0-9]+)$/i) || ["", ""])[1].toLowerCase();
      if (sys === "nes" && /^m3u8?$/.test(ext)) {
        const text = decodeTagBytes(readFileSync(f));
        if (/^﻿?\s*#\s*Music\s+by\b/im.test(text)) byLine = true;
        const c = musicByCredit(text);
        if (c.length > by.length) by = c;
        continue;
      }
      const fmt = FORMATS[ext];
      if (!fmt) continue;
      const r = row(fmt[0]);
      r.files++; r.albumsAll.add(id);
      let p;
      try { p = fmt[1](new Uint8Array(readFileSync(f))); } catch (err) { r.unread++; continue; }
      let credit = p.credit || "";
      if (credit) r.own++;
      else for (const lib of p.libs || []) { const l = libLookup(libBytes, lib); credit = l ? psfFileCredit(l.bytes) : ""; if (credit) break; }
      if (credit) {
        r.withLib++;
        if (!r.albums.has(id)) r.albums.set(id, new Set());
        r.albums.get(id).add(credit.toLowerCase().replace(/\s+/g, " "));
        if (/[^\x20-\x7E]/.test(credit)) accented.set(sys + ": " + credit, (accented.get(sys + ": " + credit) || 0) + 1);
      }
      if (ext === "nsf") { hasNsf = true; if (credit.length > nsfCredit.length) nsfCredit = credit; }
      if (ext === "nsfe" && credit) nsfeBy = credit; // the import hands an .nsfe's auth over as a "# Music by" line
    }
    if (sys === "nes" && hasNsf) {
      nes.albums++;
      if (byLine) nes.m3uLine++;
      if (by) nes.m3uReal++;
      if (nsfCredit) nes.headerReal++;
      if (by && !nsfCredit) nes.onlyM3u++;
      if (by || nsfCredit || nsfeBy) nes.either++;
    }
  }
}

const pct = (a, b) => b ? " (" + (Math.round(a / b * 1000) / 10) + "%)" : "";
console.log("credit audit of " + root + "\n");
console.log("| Format | Song files | With a credit in the file | With the library's too | Unreadable | Albums with a credit | Albums where songs disagree |");
console.log("|---|---|---|---|---|---|---|");
let files = 0, found = 0;
for (const [label, r] of rows) {
  files += r.files; found += r.withLib;
  const mixed = [...r.albums.values()].filter(s => s.size > 1).length;
  console.log("| " + [label, r.files, r.own + pct(r.own, r.files), r.withLib + pct(r.withLib, r.files), r.unread, r.albums.size + " of " + r.albumsAll.size, mixed].join(" | ") + " |");
}
console.log("| All | " + files + " | | " + found + pct(found, files) + " | | | |");
console.log("\nNES albums (an .nsf each): " + nes.albums + " · header credit " + nes.headerReal + " · playlist has a \"# Music by\" line " + nes.m3uLine +
  " · with a real name in it " + nes.m3uReal + " · a name there and none in the header " + nes.onlyM3u + " · header, playlist or .nsfe " + nes.either);
console.log("credits with a non-ASCII character: " + [...accented.values()].reduce((a, b) => a + b, 0) + " files, " + accented.size + " distinct");
if (names) for (const [k, n] of [...accented].sort()) console.log("  " + n + " × " + k);
