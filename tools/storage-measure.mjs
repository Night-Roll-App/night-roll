// tools/storage-measure.mjs [<library dir>] [--catalog <albums dir>] [--json]
// What a Retro Player library takes on the device, by kind (night-roll#25 AC1): the games' own music files
// ("originals"), the notes captured from them ("captures") and rendered audio. Facts only, nothing is written.
//
// The library is a folder of <system>/<game>/<music files> (default: ../nsf-archive beside this checkout, about 1 GB of
// rips). What the app keeps for each kind, and how this tool measures it:
//  - originals: IndexedDB "ff1roll" › "nsf", one record per game holding every music file and set library as raw bytes
//    (capture.js impCaptureCommit → idbNsfPut). Measured: the files' byte sizes. "as zips" is the same files deflated
//    (zlib level 6, plus zip's per-file headers) — the size of the zips a user would pick.
//  - captures: IndexedDB "ff1roll" › "drafts", one record per song holding its tracks (draftWrite), plus a small stub
//    in "nr-kv". Measured: each song of the game's catalog album (albums/<system>/<game>/*.mid, the same rips'
//    captures) parsed by the app's own parseMidi and serialized with v8.serialize, the structured-clone format
//    IndexedDB stores.
//  - rendered audio: the app keeps none on disk. A song's render lives in memory (audio/chip.js chip.pcm/buffers, or
//    chip-stream's chunk cache, fewer than 30 chunks) and is dropped when another song opens. The only rendered audio
//    written to disk is a Download audio WAV handed to the share sheet (bounce.js deliverAudioFile → the app's Caches).
//  - while an import runs: the shell's copy of the picked zips (Caches/incoming/<batch>) holds about the zips' size until
//    the import ends. The page's kept pick (IndexedDB "impsrc", for resume) holds their addresses in that copy, not their
//    bytes (#1134; before, it was a second copy of the zips).
import "./vm-flag.mjs";
import { createApp } from "../tests/harness.mjs";
import { readFileSync, readdirSync, statSync, existsSync } from "node:fs";
import { deflateRawSync } from "node:zlib";
import { serialize } from "node:v8";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const args = process.argv.slice(2);
const json = args.includes("--json");
const ci = args.indexOf("--catalog");
const catalog = ci >= 0 ? args.splice(ci, 2)[1] : path.join(ROOT, "albums");
const lib = args.filter(a => !a.startsWith("--"))[0] || path.join(path.dirname(ROOT), "nsf-archive");
if (!existsSync(lib)) { console.error("usage: storage-measure.mjs [<library dir>] [--catalog <albums dir>] [--json]"); process.exit(1); }

const SKIP = /\.(md|json|m3u|txt|mid|instruments)$/i;
const MB = n => (n / 1048576).toFixed(1) + " MB";
const dirs = d => readdirSync(d, {withFileTypes: true}).filter(e => e.isDirectory() && !e.name.startsWith(".") && !SKIP.test(e.name)).map(e => e.name).sort();
const files = d => readdirSync(d, {withFileTypes: true}).filter(e => !e.name.startsWith(".") && !SKIP.test(e.name)).flatMap(e => e.isDirectory() ? files(path.join(d, e.name)) : e.isFile() && !SKIP.test(e.name) ? [path.join(d, e.name)] : []);

const app = await createApp();
const notesBytes = midPath => {
  app.context.__mid = readFileSync(midPath);
  const tracks = JSON.parse(app.run("JSON.stringify(parseMidi(new Uint8Array(__mid).buffer).tracks)"));
  return serialize(tracks).length;
};

const out = {library: lib, games: [], systems: {}, total: {games: 0, files: 0, songs: 0, originals: 0, zipped: 0, captures: 0, rendered: 0}};
for (const sys of dirs(lib)) {
  const loose = files(path.join(lib, sys)).filter(f => path.dirname(f) === path.join(lib, sys)); // a one-file game: nes/contra.nsf
  const games = [...dirs(path.join(lib, sys)).map(g => [g, files(path.join(lib, sys, g))]),
    ...loose.map(f => [path.basename(f).replace(/\.[^.]+$/, "").replace(/^ff1$/, "final-fantasy-i"), [f]])];
  for (const [game, fs] of games) {
    if (!fs.length) continue;
    let originals = 0, zipped = 0;
    for (const f of fs) {
      const b = readFileSync(f);
      originals += b.length;
      zipped += deflateRawSync(b, {level: 6}).length + 76 + 2 * path.basename(f).length; // local header + central entry
    }
    const albumDir = path.join(catalog, sys, game);
    const mids = existsSync(albumDir) ? readdirSync(albumDir).filter(n => n.endsWith(".mid")).map(n => path.join(albumDir, n)) : [];
    let captures = 0;
    for (const m of mids) captures += notesBytes(m) + 400; // + the song's stub in nr-kv (title, tempo, meter, order, src…)
    const g = {system: sys, game, files: fs.length, songs: mids.length, originals, zipped, captures, rendered: 0};
    out.games.push(g);
    const s = out.systems[sys] || (out.systems[sys] = {games: 0, files: 0, songs: 0, originals: 0, zipped: 0, captures: 0, rendered: 0});
    s.games++;
    for (const k of ["files", "songs", "originals", "zipped", "captures"]) { s[k] += g[k]; out.total[k] += g[k]; }
    out.total.games++;
  }
}
const t = out.total;
out.duringImport = {incomingCopy: t.zipped, keptPick: 0, note: "the kept pick holds the zips' addresses (a few hundred bytes); the shell's copy goes when the import ends"};
out.afterImport = t.originals + t.captures;
out.peakDuringImport = t.originals + t.captures + t.zipped;
if (json) { console.log(JSON.stringify(out, null, 2)); process.exit(0); }
console.log("library: " + lib + " — " + t.games + " games, " + t.files + " music files; " + t.songs + " songs captured in the catalog");
console.log("system     games  songs   originals    as zips   captures");
for (const [sys, s] of Object.entries(out.systems))
  console.log(sys.padEnd(10) + String(s.games).padStart(6) + String(s.songs).padStart(7) + MB(s.originals).padStart(12) + MB(s.zipped).padStart(11) + MB(s.captures).padStart(11));
console.log("total".padEnd(10) + String(t.games).padStart(6) + String(t.songs).padStart(7) + MB(t.originals).padStart(12) + MB(t.zipped).padStart(11) + MB(t.captures).padStart(11));
console.log("rendered audio kept on disk: 0 MB (renders are in memory only; a Download audio WAV is the one exception)");
console.log("after the import: " + MB(out.afterImport) + " (originals + captures)");
console.log("while it runs, also: the shell's copy of the zips " + MB(t.zipped) + " (the kept pick holds only their addresses) → peak about " + MB(out.peakDuringImport));
