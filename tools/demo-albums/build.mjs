#!/usr/bin/env node
// Writes the demo albums (docs/plans/2026-11-29-demo-albums.md) into
// albums-demo/: our own chip files of Josh's songs (read only), for the how-to
// videos. Usage: node tools/demo-albums/build.mjs [outDir]
import { mkdirSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { buildGbs, GB_ALBUM } from "./gb.mjs";
import { buildNsf, NES_ALBUM } from "./nes.mjs";
import { buildSpcAlbum, SPC_ALBUM } from "./spc.mjs";
import { makeZip } from "./zip.mjs";

const out = process.argv[2] || fileURLToPath(new URL("../../albums-demo/", import.meta.url));
const put = (name, bytes) => {
  writeFileSync(out + "/" + name, bytes);
  console.log(name.padEnd(28), String(bytes.length).padStart(7), "bytes");
};
mkdirSync(out, {recursive: true});

const enc = s => new TextEncoder().encode(s);
// the zips handed out (one per album, the way a rip set downloads)
const gb = buildGbs();
put(GB_ALBUM.file + ".gbs", gb.gbs);
put(GB_ALBUM.file + ".m3u", enc(gb.m3u));
put(GB_ALBUM.file + ".zip", makeZip([{name: GB_ALBUM.file + ".gbs", bytes: gb.gbs}, {name: GB_ALBUM.file + ".m3u", bytes: enc(gb.m3u)}]));

const nes = buildNsf();
put(NES_ALBUM.file + ".nsf", nes.nsf);
put(NES_ALBUM.file + ".m3u", enc(nes.m3u));
put(NES_ALBUM.file + ".nsfe", nes.nsfe);
put(NES_ALBUM.file + ".zip", makeZip([{name: NES_ALBUM.file + ".nsf", bytes: nes.nsf}, {name: NES_ALBUM.file + ".m3u", bytes: enc(nes.m3u)}]));

const snes = buildSpcAlbum();
put(SPC_ALBUM.file + ".zip", snes.zip);
for (const f of snes.files) console.log("  in the zip:", f.name, f.bytes.length, "bytes");
