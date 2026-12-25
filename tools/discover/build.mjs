#!/usr/bin/env node
// Builds albums/discover/ — the openly licensed music our apps offer (retro-player#28, #29) — and its one list,
// catalogue.json, whose shape is written down in docs/design/music-catalogue.md.
//   node --experimental-vm-modules tools/discover/build.mjs [<sources dir>] [--all]
// The sources dir holds the makers' own files as downloaded (never run, only read), at the names in SETS; each is
// checked against its sha256 first. Every file goes through the app's own import and capture (tools/import-set.mjs), as a
// user's would, so a track is a .mid with its loop and, where the machine has a renderer, the chip file beside it.
// A track that is already there is not captured again (--all does), so nobody's song changes when another is added.
// What this writes: albums/discover/<set>/ (.mid, .rollnotes.json, chip files, album.json) and catalogue.json. What it
// does not write: licences/ (the saved copy of each page that states a licence) and notices/ (the licence texts that ship).
// Adding a track: only a licence in LICENCES, only when the maker's own page (or the page they published it on) states it;
// save that page; quote it in `proof` with the date; add the track here; VERSION up by one; then
// node --experimental-vm-modules tools/discover/check.mjs says what is still missing.
import "../vm-flag.mjs";
import { readFileSync, writeFileSync, rmSync, mkdirSync, mkdtempSync, copyFileSync, existsSync } from "node:fs";
import { createHash } from "node:crypto";
import path from "node:path";
import { tmpdir } from "node:os";
import { fileURLToPath } from "node:url";
import { importSet } from "../import-set.mjs";
import { nsfeToNsf } from "../nsf/nsf.mjs";
import { CATALOGUE_FORMAT } from "../../src/platform/catalogue.js";
import { mmlToGbs } from "./mmlgb.mjs";
globalThis.localStorage ??= {getItem: () => null, setItem() {}}; // src/state.js reads it as it loads
const { parseMidi, tickToSec } = await import("../../src/midi/parse.js");

const ROOT = path.dirname(path.dirname(path.dirname(fileURLToPath(import.meta.url))));
const OUT = path.join(ROOT, "albums", "discover");
const AT = "2026-12-24T00:00:00.000Z", STAMP = Date.parse(AT); // fixed: a rebuild writes the same bytes
const VERSION = 3, DATE = "2026-12-25"; // the edition of the list: up by one with every change to the music. An app takes the higher one
const START = "warlords-realm/city"; // one that every build ships (never a held one: check.mjs)
const CONSOLE_OF_FORMAT = {nsf: "nes", gbs: "game-boy", vgm: "genesis"}; // the importer's folders
// what each licence we take allows, in our words: the check (check.mjs) holds the same table's twin and refuses any other
// A set's `store` says whether a store build may carry it (docs/design/music-catalogue.md, "Store builds"). A licence that
// check.mjs marks `asksStore` can not stand here without it. ships: true needs its reason too, such as the composer's written yes
export const LICENCES = {
  "CC0-1.0": {name: "CC0 1.0 Universal", short: "CC0 1.0", version: "1.0", url: "https://creativecommons.org/publicdomain/zero/1.0/", allows: {share: true, sell: true, change: true}, plain: "The composer gave up their rights to this music. Anyone may use it for anything."},
  "CC-BY-4.0": {name: "Creative Commons Attribution 4.0 International", short: "CC BY 4.0", version: "4.0", url: "https://creativecommons.org/licenses/by/4.0/", allows: {share: true, sell: true, change: true}, plain: "Anyone may use and share this music, as long as they name the composer and the licence and say what they changed."},
  "MIT": {name: "MIT License", short: "MIT", version: "MIT", url: "https://opensource.org/license/mit", allows: {share: true, sell: true, change: true}, plain: "Anyone may use and share this music, as long as the notice below stays with it."},
  "Zlib": {name: "zlib License", short: "zlib", version: "zlib", url: "https://opensource.org/license/zlib", allows: {share: true, sell: true, change: true}, plain: "Anyone may use, change and share this music, as long as nobody else claims to have written it and changed copies say so."},
};
const OGA = "https://opengameart.org/content/", PENTLY = "https://github.com/pinobatch/pently";
const WARLORD = "https://_.tilde.club/~techemporium/warlord/", VGMS = "https://github.com/jerellsworth/free_vgms", TOBU = "https://github.com/SimonLarsen/tobutobugirl";
export const MACHINE = {nsf: "8-bit", gbs: "handheld", vgm: "16-bit-fm"}; // the catalogue ships, so it names a kind of machine, never a maker's name
const NO_CHANGE = "The music is as the composer made it. The moving notes the player shows were read from it.";
// zlib asks that an altered file is plainly marked: this is the mark, so keep the word "changed"
const REPACKED = "We changed the file's format, not its music. The moving notes the player shows were read from it.";
const OWN_VOICES = "The notes were read from the composer's file and are played with this app's own voices, so the sound differs from the original.";
const SETS = [
  {id: "warlords-realm", title: "Warlord's Realm", maker: "TechEmporium", format: "nsf", chip: true, licence: "MIT", notice: "notices/warlords-realm-mit.txt", source: WARLORD,
   proof: {quote: "Permission is hereby granted, free of charge, to any person obtaining a copy of this software", read: "2026-12-24", pages: ["licences/warlords-realm-page.html", "licences/warlords-realm-license.txt", "licences/warlords-realm-credits.txt", "licences/warlords-realm-about.html", "licences/warlords-realm-note.txt"]},
   changes: REPACKED, files: [
    {src: "warlords-realm.nsfe", sha256: "3076ad543839aedd4fcf12c7155450ed308edf23a02a96d7365e84ae90696620", tracks: [ // slots of part 1, every song by TechEmporium (parts 2 and 3 need extra sound chips; part 3 has guests)
      {slot: 5, title: "City"}, {slot: 6, title: "Forest"}, {slot: 15, title: "Desert"}, {slot: 20, title: "Ice Citadel"}, {slot: 23, title: "Combat - Major Boss"}, {slot: 27, title: "Closing Credits"}]},
  ]},
  {id: "tobu-tobu-girl", title: "Tobu Tobu Girl", maker: "potato-tan", format: "gbs", chip: true, licence: "CC-BY-4.0", notice: "notices/cc-by-4.0.txt", source: TOBU,
   proof: {quote: "All assets (images, text, sound and music) are licensed under the [Creative Commons Attribution 4.0 International License]", read: "2026-12-24", pages: ["licences/tobutobugirl-readme.txt", "licences/tobutobugirl-page.html"]},
   store: {ships: false, why: "CC BY 4.0 forbids copy protection that restricts the listener, and Apple puts its own on every app. Whether that breaks the licence is not settled, and we do not have the composer's written permission."},
   changes: "Converted from the composer's own score file for the game to a file this app plays; no note was changed.", files: [
    {src: "plains.mml", sha256: "3074e0f8f2a2cb6081e404f34a056a2f7fc44788991e6bdd6333780826704319", tracks: [{title: "Plains"}]},
    {src: "clouds.mml", sha256: "69a716f71ea63762fb303c3972a8338cfdc67ec40a0accc2c81f787fc292b4de", tracks: [{title: "Clouds"}]},
    {src: "space.mml", sha256: "e97fcc25ffb61ed27d3d9ce3edcb8a8b652a487a432a79dcb2dd88aafbcba408", tracks: [{title: "Space"}]},
    {src: "mainmenu.mml", sha256: "ddbb25f58101b2482fafd46f795086ed0dd2619b7e5e64a5af2dfc5a5b867bc1", tracks: [{title: "Main Menu"}]},
    {src: "minigame.mml", sha256: "5ba7be412d68faa76910a5a85dbbd30076ff86b11db605bc19ded2a97734bd56", tracks: [{title: "Minigame"}]},
  ]},
  {id: "free-vgms", title: "Free VGMs", maker: "Safety Stoat Studios", format: "vgm", licence: "CC0-1.0", notice: "notices/cc0-1.0.txt", source: VGMS,
   proof: {quote: "This is a pack of CC0-licensed music", read: "2026-12-25", pages: ["licences/free-vgms-license.txt", "licences/free-vgms-page.html", "licences/free-vgms-composer-page.html"]},
   changes: OWN_VOICES, files: [
    {src: "level_4_the_boneyards.vgm", sha256: "4cc12ce8d966f83ec1241cc08d17c0a63573d991e749fc527f8b98d8cd88a6bc", tracks: [{title: "The Boneyards"}]},
    {src: "level_5_body_beats.vgm", sha256: "3bc246b508ccfc64b9d2263b35bd69cfbcc9c835899e186c19c11ddc1121932e", tracks: [{title: "Body Beats"}]},
    {src: "level_6_no_kind_of_silence.vgm", sha256: "0e7f818d5bb1229f9862697e11a0543435a16091ce492286decda00d502ff73f", tracks: [{title: "No Kind of Silence"}]},
    {src: "level_2_disco_farm.vgm", sha256: "d2ff1352e91bb4d264b55792bc84b5bb94b6e2edd63a2ed73dd405d0638af1c9", tracks: [{title: "Disco Farm"}]},
    {src: "salsa_in_space.vgm", sha256: "39b4da3a3bf6f8a5b527ce690cadba866e2acee0ad2cdf323806c1b57bd43540", tracks: [{title: "Salsa in Space"}]},
    {src: "town.vgm", sha256: "a273ab9264ac092748d71c095c422cadd2bb09f6eacfdf64b16d120941c75061", tracks: [{title: "Town"}]},
    {src: "level_1_peccant_nostalgia.vgm", sha256: "bab6a0606009a15db61dc00620897a11e96609df9915aae51bb917d0bdcdb9e2", tracks: [{title: "Peccant Nostalgia"}]},
    {src: "level_3_obscure_parade_of_names.vgm", sha256: "07f71680b1a22dff8ec4350eaa2a7a5f45ffff320990d9e329650d1082a6fdf9", tracks: [{title: "Obscure Parade of Names"}]},
    {src: "boss_1.vgm", sha256: "bd0bb8e9a62e7673410538156fdca620c876eda114dec71a24c960ac34da38b8", tracks: [{title: "Boss 1"}]},
    {src: "end_boss.vgm", sha256: "f5a3dc5d4eb9f516e43cad4d1ed3fe885437467669ba753707e80abedfdf4f0e", tracks: [{title: "End Boss"}]},
    {src: "bicycle_games.vgm", sha256: "47365cd6b64fe605844d225c9b7c152fbdbcd1d0bc188d2969c8e814c20e66f1", tracks: [{title: "Bicycle Games"}]},
    {src: "time_for_cake.vgm", sha256: "dc2efb48e85ce005539bba4194189692612dac9c8a8a7c46f053a56de2b2ec4c", tracks: [{title: "Time for Cake"}]},
    {src: "questions.vgm", sha256: "236c9bc0a5d93aa6708fe4eca200332bf989966ac4276aeb93c0b00ecb54f1d2", tracks: [{title: "Questions"}]},
    {src: "responsibility.vgm", sha256: "99ebcc915bcfc6e81362082ec3e701f89d535f1455b57615f9a4de281ccfb75f", tracks: [{title: "Responsibility"}]},
    {src: "turning_the_tables.vgm", sha256: "e08622d3a3073c4995dece046c27d54b4199e8bb12102c2ebab4238d7180a455", tracks: [{title: "Turning the Tables"}]},
  ]},
  {id: "ted-kerr", title: "Loops by Ted Kerr", maker: "Ted Kerr", format: "nsf", chip: true, licence: "CC0-1.0", notice: "notices/cc0-1.0.txt",
   changes: NO_CHANGE, files: [
    {src: "Cave.nsf", sha256: "64769a9cb342b878e36d5f382f2c2f5375a08933743d324c2a9524caf9dd2af8", source: OGA + "8-bit-cave-loop", proof: {quote: "License(s): CC0", read: "2026-12-25", pages: ["licences/cave-loop-page.html"]}, tracks: [{title: "Cave"}]},
    {src: "RPGBattleTheme-Min.nsf", sha256: "0650993d4029b82142f4bb436c7044748a26998ae859f47d5bd858ea85e63ac7", source: OGA + "8-bit-rpg-battleencounter-theme", proof: {quote: "License(s): CC0", read: "2026-12-25", pages: ["licences/encounter-theme-page.html"]}, tracks: [{title: "Encounter"}]},
    {src: "BattleTheme.nsf", sha256: "b52a06be5410c32f1f3aa0542111d92aef1a5bbbb1092c1d9b21a7f5a1438f61", source: OGA + "8-bit-battle-loop", proof: {quote: "License(s): CC0", read: "2026-12-25", pages: ["licences/battle-loop-page.html"]}, tracks: [{title: "Battle"}]},
    {src: "victory.nsf", sha256: "ab16cb5ade2677923433d5ffec6ed5725e7707cb34605b30918fc81c286957ed", source: OGA + "8-bit-victory-loop", proof: {quote: "License(s): CC0", read: "2026-12-25", pages: ["licences/victory-loop-page.html"]}, tracks: [{title: "Victory"}]},
  ]},
  {id: "spring-ost", title: "Spring OST", maker: "Spring Spring", format: "nsf", chip: true, licence: "CC0-1.0", notice: "notices/cc0-1.0.txt", source: OGA + "a-few-famitracks",
   credit: "Produced by Julie Damsgaard/Spring Spring/Spring Enterprises @ https://spring-enterprises.neocities.org", // the page's own "Copyright/Attribution Notice", word for word
   proof: {quote: "License(s): CC-BY 3.0 OGA-BY 3.0 CC0 CC-BY-SA 3.0", read: "2026-12-25", pages: ["licences/spring-ost-page.html"], note: "The composer offers a choice of four licences; we take CC0."},
   changes: NO_CHANGE, files: [
    {src: "spring-ost.nsf", sha256: "3a324f9bbeb5bff902bb2515290a6d63085836f4588055f38d61ba40982a21d6", tracks: [1, 2, 3, 4, 5].map(slot => ({slot, title: "Spring OST " + slot}))}, // the composer gave these no names
  ]},
  {id: "pently", title: "Pently", maker: "Damian Yerrick", format: "nsf", chip: true, licence: "Zlib", notice: "notices/pently-zlib.txt", source: PENTLY,
   proof: {quote: "Permission is granted to anyone to use this software for any purpose, including commercial applications, and to alter it and redistribute it freely", read: "2026-12-25", pages: ["licences/pently-license.txt", "licences/pently-readme.txt", "licences/pently-songs.txt"], note: "The same words stand at the head of the composer's own score file, which names who wrote each song."},
   changes: REPACKED, files: [
    {src: "pently.nsfe", sha256: "f3214297ecc28fc939c86c54adad66642138913372bdb1dfc6d5a3e09e3b190a", tracks: [{slot: 2, title: "Isometry"}, {slot: 3, title: "Sticks"}, {slot: 7, title: "Arpeggio Waltz"}]}, // his own pieces only; the file also holds arrangements and a remix
  ]},
];

const sha = b => createHash("sha256").update(b).digest("hex");
const slug = s => s.toLowerCase().replace(/['’.]/g, "").replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
const baseOf = key => key.split("/").pop().replace(/\.mid$/, "");

// Captures what is not there yet (all: everything again, which may write other notes than the ones people know), then writes
// catalogue.json from SETS and the files on disk. No source is needed for a set that is already there.
async function build(src, all) {
  const tmp = mkdtempSync(path.join(tmpdir(), "nr-discover-")), report = [];
  for (const set of SETS) {
    const dir = path.join(OUT, set.id), albumAt = path.join(dir, "album.json"), rel = f => "discover/" + set.id + "/" + f;
    if (all) rmSync(dir, {recursive: true, force: true});
    mkdirSync(dir, {recursive: true});
    const was = existsSync(albumAt) ? JSON.parse(readFileSync(albumAt, "utf8")) : {};
    const nsf = {local: true, vault: "", ...was.nsf, tracks: {}}, songs = {};
    let i = 0;
    for (const f of set.files) {
      i++;
      const chipName = chipOf(set, f), missing = f.tracks.filter(t => !existsSync(path.join(dir, slug(t.title) + ".mid")));
      let res = null, at = "", meta = null;
      if (missing.length) {
        if (!src) throw new Error(set.title + ": " + missing[0].title + " is not built yet; give the folder with the makers' files");
        const bytes = readFileSync(path.join(src, f.src));
        if (sha(bytes) !== f.sha256) throw new Error(f.src + ": not the file this was written for (" + sha(bytes) + ")");
        const id = "d" + i + "-" + set.id;
        let chip = path.join(src, f.src);
        if (f.src.endsWith(".mml")) { // the maker's score for the machine → the machine's file
          const {gbs} = mmlToGbs(bytes.toString("utf8"), {title: f.tracks[0].title, artist: set.maker, copyright: "2017 Tangram Games"});
          chip = path.join(tmp, chipName); writeFileSync(chip, gbs);
        } else if (f.src.endsWith(".nsfe")) { chip = path.join(tmp, chipName); writeFileSync(chip, nsfeToNsf(bytes).bytes); } // the same program and data in the older container
        res = await importSet({src: chip, slug: id, title: set.title, console: CONSOLE_OF_FORMAT[set.format], out: tmp, publish: false, secs: null}, () => {});
        at = path.join(tmp, "albums", CONSOLE_OF_FORMAT[set.format], id); meta = JSON.parse(readFileSync(path.join(at, "album.json"), "utf8"));
        if (chipName) { copyFileSync(chip, path.join(dir, chipName)); nsf.vault = nsf.vault || rel(chipName); }
      }
      for (const t of f.tracks) {
        const base = slug(t.title);
        let head = chipName && was.nsf && was.nsf.tracks[base];
        if (missing.includes(t)) {
          const row = res.rows.find(r => t.slot ? r.slot === t.slot : true);
          if (!row || row.st !== "done" || !row.key) throw new Error(f.src + ": " + t.title + " was not captured: " + (row && (row.msg || row.st)));
          if (!(row.notes > 50) || !(row.secs > 10)) throw new Error(f.src + ": " + t.title + ": " + row.notes + " notes, " + row.secs + " s");
          const from = baseOf(row.key), rn = path.join(at, from + ".rollnotes.json");
          copyFileSync(path.join(at, from + ".mid"), path.join(dir, base + ".mid"));
          if (existsSync(rn)) writeFileSync(path.join(dir, base + ".rollnotes.json"), readFileSync(rn, "utf8").replace(/"at":"\d{4}-[^"]+"/, '"at":"' + AT + '"').replace(/"stamp": \d+/, '"stamp": ' + STAMP));
          if (chipName && meta.nsf) { nsf.chip = meta.nsf.chip; head = meta.nsf.tracks[from]; }
          report.push(set.title + " · " + t.title + " · " + row.notes + " notes · " + row.secs.toFixed(1) + " s" + (row.loop ? " · loop " + row.loop : "") + (row.warn ? " · " + row.warn : ""));
        }
        if (head) nsf.tracks[base] = {...head, track: Object.keys(songs).length + 1, vault: rel(chipName)};
        songs[base] = t.title;
      }
    }
    writeFileSync(albumAt, JSON.stringify({title: set.title, artist: set.maker, composer: set.maker, songs, ...(nsf.vault ? {nsf} : {})}, null, 1) + "\n");
  }
  writeFileSync(path.join(OUT, "catalogue.json"), JSON.stringify(catalogueOf(), null, 1) + "\n");
  rmSync(tmp, {recursive: true, force: true});
  return report;
}
const chipOf = (set, f) => !set.chip ? null : set.format === "gbs" || set.files.length > 1 ? slug(f.tracks[0].title) + "." + set.format : set.id + "." + set.format;

// the catalogue file, from SETS and what is on disk: every file with its size and sha256, so a copy fetched later can be checked
function catalogueOf() {
  const file = p => { const b = readFileSync(path.join(OUT, p)); return {path: p, bytes: b.length, sha256: sha(b)}; };
  const tracks = SETS.flatMap(set => set.files.flatMap(f => f.tracks.map(t => {
    const id = set.id + "/" + slug(t.title), chip = chipOf(set, f), credit = f.credit || set.credit, marks = id + ".rollnotes.json";
    const nsf = chip && JSON.parse(readFileSync(path.join(OUT, set.id, "album.json"), "utf8")).nsf.tracks[slug(t.title)];
    return {id, title: t.title, composer: set.maker, set: set.id, machine: MACHINE[set.format], source: f.source || set.source, licence: set.licence, notice: set.notice, ...(set.store ? {store: set.store} : {}),
      credit: credit || t.title + " by " + set.maker, ...(credit ? {creditAsked: true} : {}),
      seconds: secondsOf(path.join(OUT, id + ".mid")),
      files: {notes: file(id + ".mid"), ...(existsSync(path.join(OUT, marks)) ? {marks: file(marks)} : {}), ...(chip ? {chip: {...file(set.id + "/" + chip), kind: set.format, song: nsf.n}} : {})},
      changes: set.changes, proof: {...(f.proof || set.proof), from: f.src, fromSha256: f.sha256}};
  })));
  if (!tracks.some(t => t.id === START)) throw new Error("START is not a track: " + START);
  return {format: CATALOGUE_FORMAT, version: VERSION, date: DATE, start: START, licences: LICENCES, sets: SETS.map(({id, title, maker, format}) => ({id, title, composer: maker, machine: MACHINE[format]})), tracks};
}
export function secondsOf(mid) { // the end of the last note
  const song = parseMidi(new Uint8Array(readFileSync(mid)).buffer);
  return Math.round(Math.max(0, ...song.tracks.map(t => (t.notes || []).reduce((m, n) => Math.max(m, tickToSec(song, n.t + n.d)), 0))) * 10) / 10;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const args = process.argv.slice(2), src = args.find(a => !a.startsWith("--"));
  build(src && path.resolve(src), args.includes("--all")).then(r => { console.log(r.concat(catalogueOf().tracks.length + " tracks").join("\n")); process.exit(0); }, err => { console.error("discover build: " + (err && err.stack || err)); process.exit(1); });
}
