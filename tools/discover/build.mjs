#!/usr/bin/env node
// Builds albums/discover/ — the openly licensed music in the Retro Player's Discover tab (retro-player#28).
//   node --experimental-vm-modules tools/discover/build.mjs <sources dir>
// The sources dir holds the makers' own files as downloaded (never run, only read), at the names in SETS; each is
// checked against its sha256 first. Every file goes through the app's own import and capture (tools/import-set.mjs), as a
// user's would, so a track is a .mid with its loop and, where the machine has a renderer, the chip file beside it.
// What this writes: albums/discover/<set>/ (.mid, .rollnotes.json, chip files, album.json) and catalogue.json. What it
// does not write: licences/ (the saved copy of each page that states a licence) and notices/ (the licence texts that ship).
// Adding a track: only a licence in LICENCES, only when the maker's own page states it; save that page; add it here;
// tests/discover-catalogue.test.mjs checks the rest.
import "../vm-flag.mjs";
import { readFileSync, writeFileSync, rmSync, mkdirSync, mkdtempSync, copyFileSync, existsSync } from "node:fs";
import { createHash } from "node:crypto";
import path from "node:path";
import { tmpdir } from "node:os";
import { fileURLToPath } from "node:url";
import { importSet } from "../import-set.mjs";
import { nsfeToNsf } from "../nsf/nsf.mjs";
import { mmlToGbs } from "./mmlgb.mjs";

const ROOT = path.dirname(path.dirname(path.dirname(fileURLToPath(import.meta.url))));
const OUT = path.join(ROOT, "albums", "discover");
const AT = "2026-12-24T00:00:00.000Z", STAMP = Date.parse(AT), GOT = "2026-12-24"; // fixed: a rebuild writes the same bytes
export const LICENCES = {
  "CC0-1.0": {name: "CC0 1.0 Universal", short: "CC0 1.0", url: "https://creativecommons.org/publicdomain/zero/1.0/", plain: "The composer gave up their rights to this music. Anyone may use it for anything."},
  "CC-BY-4.0": {name: "Creative Commons Attribution 4.0 International", short: "CC BY 4.0", url: "https://creativecommons.org/licenses/by/4.0/", plain: "Anyone may use and share this music, as long as they name the composer and the licence and say what they changed."},
  "MIT": {name: "MIT License", short: "MIT", url: "https://opensource.org/license/mit", plain: "Anyone may use and share this music, as long as the notice below stays with it."},
};
const WARLORD = "https://_.tilde.club/~techemporium/warlord/", VGMS = "https://github.com/jerellsworth/free_vgms", TOBU = "https://github.com/SimonLarsen/tobutobugirl";
export const CONSOLE = {nsf: "nes", gbs: "game-boy", vgm: "genesis"}; // the importer's folders; the catalogue ships, so it holds the format, never a system's name
const SETS = [
  {id: "warlords-realm", title: "Warlord's Realm", maker: "TechEmporium", format: "nsf", chip: true, licence: "MIT", notice: "notices/warlords-realm-mit.txt", source: WARLORD,
   copies: ["licences/warlords-realm-page.html", "licences/warlords-realm-license.txt", "licences/warlords-realm-credits.txt", "licences/warlords-realm-about.html", "licences/warlords-realm-note.txt"],
   changes: "The notes on screen were read from the composer's file; the file's container was changed, not its music.", files: [
    {src: "warlords-realm.nsfe", sha256: "3076ad543839aedd4fcf12c7155450ed308edf23a02a96d7365e84ae90696620", tracks: [ // slots of part 1, every song by TechEmporium (parts 2 and 3 need extra sound chips; part 3 has guests)
      {slot: 5, title: "City"}, {slot: 6, title: "Forest"}, {slot: 15, title: "Desert"}, {slot: 20, title: "Ice Citadel"}, {slot: 23, title: "Combat - Major Boss"}, {slot: 27, title: "Closing Credits"}]},
  ]},
  {id: "tobu-tobu-girl", title: "Tobu Tobu Girl", maker: "potato-tan", format: "gbs", chip: true, licence: "CC-BY-4.0", notice: "notices/cc-by-4.0.txt", source: TOBU,
   copies: ["licences/tobutobugirl-readme.txt", "licences/tobutobugirl-page.html"],
   changes: "Converted from the composer's own score file for the game to a file this app plays; no note was changed.", files: [
    {src: "plains.mml", sha256: "3074e0f8f2a2cb6081e404f34a056a2f7fc44788991e6bdd6333780826704319", tracks: [{title: "Plains"}]},
    {src: "clouds.mml", sha256: "69a716f71ea63762fb303c3972a8338cfdc67ec40a0accc2c81f787fc292b4de", tracks: [{title: "Clouds"}]},
    {src: "space.mml", sha256: "e97fcc25ffb61ed27d3d9ce3edcb8a8b652a487a432a79dcb2dd88aafbcba408", tracks: [{title: "Space"}]},
    {src: "mainmenu.mml", sha256: "ddbb25f58101b2482fafd46f795086ed0dd2619b7e5e64a5af2dfc5a5b867bc1", tracks: [{title: "Main Menu"}]},
    {src: "minigame.mml", sha256: "5ba7be412d68faa76910a5a85dbbd30076ff86b11db605bc19ded2a97734bd56", tracks: [{title: "Minigame"}]},
  ]},
  {id: "free-vgms", title: "Free VGMs", maker: "Safety Stoat Studios", format: "vgm", licence: "CC0-1.0", notice: "notices/cc0-1.0.txt", source: VGMS,
   copies: ["licences/free-vgms-license.txt", "licences/free-vgms-page.html"],
   changes: "The notes were read from the composer's file and are played with this app's own voices, so the sound differs from the original.", files: [
    {src: "level_4_the_boneyards.vgm", sha256: "4cc12ce8d966f83ec1241cc08d17c0a63573d991e749fc527f8b98d8cd88a6bc", tracks: [{title: "The Boneyards"}]},
    {src: "level_5_body_beats.vgm", sha256: "3bc246b508ccfc64b9d2263b35bd69cfbcc9c835899e186c19c11ddc1121932e", tracks: [{title: "Body Beats"}]},
    {src: "level_6_no_kind_of_silence.vgm", sha256: "0e7f818d5bb1229f9862697e11a0543435a16091ce492286decda00d502ff73f", tracks: [{title: "No Kind of Silence"}]},
    {src: "level_2_disco_farm.vgm", sha256: "d2ff1352e91bb4d264b55792bc84b5bb94b6e2edd63a2ed73dd405d0638af1c9", tracks: [{title: "Disco Farm"}]},
    {src: "salsa_in_space.vgm", sha256: "39b4da3a3bf6f8a5b527ce690cadba866e2acee0ad2cdf323806c1b57bd43540", tracks: [{title: "Salsa in Space"}]},
    {src: "town.vgm", sha256: "a273ab9264ac092748d71c095c422cadd2bb09f6eacfdf64b16d120941c75061", tracks: [{title: "Town"}]},
  ]},
];

const sha = b => createHash("sha256").update(b).digest("hex");
const slug = s => s.toLowerCase().replace(/['’.]/g, "").replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
const baseOf = key => key.split("/").pop().replace(/\.mid$/, "");

async function build(src) {
  const tmp = mkdtempSync(path.join(tmpdir(), "nr-discover-"));
  const tracks = [], report = [];
  for (const set of SETS) {
    const dir = path.join(OUT, set.id);
    rmSync(dir, {recursive: true, force: true}); mkdirSync(dir, {recursive: true});
    const nsf = {local: true, vault: "", tracks: {}}, songs = {};
    let i = 0;
    for (const f of set.files) {
      const bytes = readFileSync(path.join(src, f.src));
      if (sha(bytes) !== f.sha256) throw new Error(f.src + ": not the file this was written for (" + sha(bytes) + ")");
      const id = "d" + ++i + "-" + set.id;
      let chip = path.join(src, f.src), chipName = null;
      if (f.src.endsWith(".mml")) { // the maker's score for the machine → the machine's file
        const t = f.tracks[0], {gbs} = mmlToGbs(bytes.toString("utf8"), {title: t.title, artist: t.maker || set.maker, copyright: "2017 Tangram Games"});
        chipName = slug(t.title) + ".gbs"; chip = path.join(tmp, chipName); writeFileSync(chip, gbs);
      } else if (f.src.endsWith(".nsfe")) { chipName = set.id + ".nsf"; chip = path.join(tmp, chipName); writeFileSync(chip, nsfeToNsf(bytes).bytes); // the same program and data in the older container
      } else if (set.chip) chipName = set.id + path.extname(f.src);
      const res = await importSet({src: chip, slug: id, title: set.title, console: CONSOLE[set.format], out: tmp, publish: false, secs: null}, () => {});
      const at = path.join(tmp, "albums", CONSOLE[set.format], id), meta = JSON.parse(readFileSync(path.join(at, "album.json"), "utf8"));
      if (chipName) { copyFileSync(chip, path.join(dir, chipName)); nsf.vault = nsf.vault || "discover/" + set.id + "/" + chipName; }
      for (const t of f.tracks) {
        const row = res.rows.find(r => t.slot ? r.slot === t.slot : true);
        if (!row || row.st !== "done" || !row.key) throw new Error(f.src + ": " + t.title + " was not captured: " + (row && (row.msg || row.st)));
        if (!(row.notes > 50) || !(row.secs > 10)) throw new Error(f.src + ": " + t.title + ": " + row.notes + " notes, " + row.secs + " s");
        const was = baseOf(row.key), base = slug(t.title), p = "albums/discover/" + set.id + "/" + base + ".mid";
        copyFileSync(path.join(at, was + ".mid"), path.join(dir, base + ".mid"));
        const rn = path.join(at, was + ".rollnotes.json");
        if (existsSync(rn)) writeFileSync(path.join(dir, base + ".rollnotes.json"), readFileSync(rn, "utf8").replace(/"at":"\d{4}-[^"]+"/, '"at":"' + AT + '"').replace(/"stamp": \d+/, '"stamp": ' + STAMP));
        if (chipName && meta.nsf) { nsf.chip = meta.nsf.chip; nsf.tracks[base] = {...meta.nsf.tracks[was], track: Object.keys(songs).length + 1, vault: "discover/" + set.id + "/" + chipName}; }
        songs[base] = t.title;
        tracks.push({path: p, title: t.title, set: set.id, licence: set.licence, notice: set.notice, source: set.source, got: GOT, copies: set.copies, from: f.src, sha256: f.sha256,
          ...(chipName ? {file: "albums/discover/" + set.id + "/" + chipName} : {}), changes: f.changes || set.changes});
        report.push(set.title + " · " + t.title + " · " + row.notes + " notes · " + row.secs.toFixed(1) + " s" + (row.loop ? " · loop " + row.loop : "") + (row.warn ? " · " + row.warn : ""));
      }
    }
    writeFileSync(path.join(dir, "album.json"), JSON.stringify({title: set.title, artist: set.maker, composer: set.maker, songs, ...(nsf.vault ? {nsf} : {})}, null, 1) + "\n");
  }
  const start = tracks.find(t => t.path === START);
  if (!start) throw new Error("START is not a track: " + START);
  writeFileSync(path.join(OUT, "catalogue.json"), JSON.stringify({v: 1, start: START, licences: LICENCES, sets: SETS.map(({id, title, maker, format}) => ({id, title, maker, format})), tracks}, null, 1) + "\n");
  rmSync(tmp, {recursive: true, force: true});
  return report;
}
export const START = "albums/discover/tobu-tobu-girl/plains.mid";

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  if (!process.argv[2]) { console.error("usage: build.mjs <sources dir>"); process.exit(2); }
  build(path.resolve(process.argv[2])).then(r => { console.log(r.join("\n") + "\n" + r.length + " tracks"); process.exit(0); }, err => { console.error("discover build: " + (err && err.stack || err)); process.exit(1); });
}
