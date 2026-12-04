#!/usr/bin/env node
// Puts the demo albums (albums-demo/, written by build.mjs) into albums/ as bundled, read-only albums: the Retro
// Player's and the app's default library beside the Starters (Josh, 2026-12-03: "Get my music out there… it can
// serve as music for those systems"). Usage: node tools/demo-albums/build.mjs && node tools/demo-albums/bundle.mjs
//
// Each zip goes through the app's own Import → Capture all → Publish (tools/import-set.mjs: the real chip emulation
// and note capture, in the vm), so albums/<console>/<slug>/ holds what a published capture album holds: the .mid per
// song, its loop note, album.json with the nsf: block. Three things are added here, none of them music:
//   - the chip files themselves sit IN the album folder and album.json says nsf.local: true — the console voice is
//     rendered from them (src/audio/chip.js vaultFetch), read from the bundle or the site, never from an archive
//   - nsf.tracks[].track: the album's own order (the playlist's, the file names')
//   - artist "Night Roll", composer "Josh Cough"
// Captured ahead of time, not on first launch: an import on the device writes a song card per track into its storage
// and shows up as the user's own import; these are part of the app, like the Starters (tools/package.mjs
// ALLOWED_ALBUM_DIRS, src/platform/folder.js BUNDLED_DIRS).
import "../vm-flag.mjs";
import { readFileSync, writeFileSync, rmSync, readdirSync, existsSync } from "node:fs";
import { spawnSync } from "node:child_process";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { importSet, gatherFiles } from "../import-set.mjs";

const ROOT = path.dirname(path.dirname(path.dirname(fileURLToPath(import.meta.url))));
export const ARTIST = "Night Roll", COMPOSER = "Josh Cough";
export const BUNDLED_DEMO = [
  {slug: "lantern-keep", title: "Lantern Keep", console: "nes", ext: ".nsf"},
  {slug: "pocket-tides", title: "Pocket Tides", console: "game-boy", ext: ".gbs"},
  {slug: "glass-meridian", title: "Glass Meridian", console: "snes", ext: ".spc", perFile: true},
];
// one fixed stamp: a rebuild of unchanged songs writes the same bytes
const AT = "2026-12-03T00:00:00.000Z", STAMP = Date.parse(AT);
const baseOf = key => key.split("/").pop().replace(/\.mid$/, "");
const spcTitle = b => new TextDecoder("latin1").decode(b.subarray(0x2E, 0x4E)).replace(/\0.*$/, "").trim();

async function bundle(a) {
  const dir = path.join(ROOT, "albums", a.console, a.slug);
  rmSync(dir, {recursive: true, force: true}); // ours alone: every file in it is written below
  const zip = path.join(ROOT, "albums-demo", a.slug + ".zip");
  const res = await importSet({src: zip, slug: a.slug, title: a.title, console: a.console, out: ROOT, publish: false, secs: null}, console.log);
  const bad = res.rows.filter(r => r.st !== "done" || !r.key);
  if (bad.length) throw new Error(a.slug + ": not captured: " + bad.map(r => r.title + " (" + (r.msg || r.st) + ")").join(", "));
  const metaFile = path.join(dir, "album.json");
  const meta = JSON.parse(readFileSync(metaFile, "utf8"));
  res.rows.forEach((r, i) => {
    const t = meta.nsf.tracks[baseOf(r.key)];
    if (!t) throw new Error(a.slug + ": album.json has no track for " + r.key);
    t.track = i + 1;
  });
  const picked = gatherFiles(zip);
  if (a.perFile) { // one chip file per song, beside its .mid under the same name
    const chips = picked.filter(f => f.name.toLowerCase().endsWith(a.ext));
    if (chips.length !== res.rows.length) throw new Error(a.slug + ": " + chips.length + " chip files for " + res.rows.length + " songs");
    res.rows.forEach((r, i) => {
      if (spcTitle(chips[i].bytes) !== r.title) throw new Error(a.slug + ": " + chips[i].name + " is not " + r.title);
      writeFileSync(path.join(dir, baseOf(r.key) + a.ext), chips[i].bytes);
    });
    meta.nsf.vault = a.console + "/" + a.slug + "/";
  } else {
    const chip = picked.find(f => f.name.toLowerCase().endsWith(a.ext));
    if (!chip) throw new Error(a.slug + ": no " + a.ext + " in the zip");
    writeFileSync(path.join(dir, a.slug + a.ext), chip.bytes);
    meta.nsf.vault = a.console + "/" + a.slug + "/" + a.slug + a.ext;
  }
  const {title, order, songs, nsf, ...rest} = meta;
  writeFileSync(metaFile, JSON.stringify({title, artist: ARTIST, composer: COMPOSER, order, songs, nsf: {local: true, ...nsf}, ...rest}, null, 1) + "\n");
  for (const f of readdirSync(dir)) {
    if (!f.endsWith(".rollnotes.json")) continue;
    const p = path.join(dir, f);
    writeFileSync(p, readFileSync(p, "utf8").replace(/"at":"\d{4}-[^"]+"/, '"at":"' + AT + '"').replace(/"stamp": \d+/, '"stamp": ' + STAMP));
  }
  return res.rows.length;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  (async () => {
    let n = 0;
    for (const a of BUNDLED_DEMO) {
      if (!existsSync(path.join(ROOT, "albums-demo", a.slug + ".zip"))) throw new Error("albums-demo/" + a.slug + ".zip is missing: run tools/demo-albums/build.mjs first");
      n += await bundle(a);
    }
    const r = spawnSync(process.execPath, [path.join(ROOT, "tools", "build_manifest.mjs")], {encoding: "utf8"});
    if (r.status !== 0) throw new Error(r.stderr);
    console.log("# bundled " + BUNDLED_DEMO.length + " albums, " + n + " songs");
    process.exit(0); // the app's timers are real ones in the vm and would keep node alive
  })().catch(err => { console.error("bundle: " + (err && err.message || err)); process.exit(1); });
}
