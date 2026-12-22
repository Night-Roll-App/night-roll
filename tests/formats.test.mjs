// Every file format the Retro Player accepts has a test that imports a real file (Josh #1935, to-do #1993), and a
// guard that fails when a format is added without one.
//
// The accepted list is the code's own: hub.js FOLDER_IMPORT_EXTS (the list the Retro shell's FolderPick.swift copies)
// plus the page's file picker (index.html #fileinput accept=). Every extension on either list must appear in FORMATS
// below with a test. A format is one of:
//   file   a real file committed here: tests/fixtures/free (CC0/MIT, tests/fixtures/free/LICENSES.md), or our own
//          generated demo albums (albums-demo/, ours; tools/demo-albums) — the only game-format files the repo may hold
//          (tools/no-game-data.mjs)
//   fetch  a real game rip read in ranges from Zophar's Domain, cached in the OS temp folder, the test SKIPPED when the
//          server cannot be reached (game music is others' — nothing of it is committed)
//   alias  the same real bytes under the alias extension (.minipsf is a .psf, .vgz a gzipped .vgm, .m3u8 an .m3u):
//          the importer tells these by their header, not their name
// "Imports" = the importer's own detection (chipKindOf, the file's magic) and parser, with the header fields it reads.
// "Renders" = the chip core of tools/chip-worker.mjs RUNNERS, run in node, a slice of audio that must not be silent.
// Genesis .vgm has no console renderer yet (synth voices carry it — src/import/capture.js), so it is import + tags + the
// register log only.
import test from "node:test";
import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { gzipSync, inflateRawSync } from "node:zlib";
import { fileURLToPath } from "node:url";
import { createApp } from "./harness.mjs";
import { RUNNERS, loadM, openVoiceStream } from "../tools/chip-worker.mjs";
import { unzip } from "../src/import/zip.js";
// parseMidi is the app's own (src/midi/parse.js imports state.js, which needs the page's localStorage): run in the vm
import { createArchiveState, handleOpen, handlePiece, handleList, handleExtract } from "../tools/archive-worker.mjs";
import { rarStore } from "./helpers/rar-store.mjs";
import { remoteZipFiles } from "./helpers/remote-zip.mjs";

const ROOT = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const rel = p => path.join(ROOT, p);
const bytesOf = p => new Uint8Array(readFileSync(rel(p)));
const FREE = "tests/fixtures/free", DEMO = "albums-demo";
const app = await createApp();
const j = code => JSON.parse(app.run(`JSON.stringify(${code})`));

// ---- what the importer says a file is -----------------------------------------------------------------------------
function kindOf(bytes, name) {
  app.context.__b = bytes; app.context.__n = name;
  return app.run("chipKindOf(__b, __n)");
}
// the app's own MIDI reader: the note count of each track
function midiNotes(bytes) { app.context.__b = bytes; return j("parseMidi(__b).tracks.map(t => t.notes.length)"); }
// a few hundred ms of the chip core's audio, in node: the peak over every voice of the first `secs` seconds
async function renderPeak(kind, bytes, libs = {}, {n = 1, secs = 3, rate = 22050} = {}) {
  const c = j(`(({files, shared, own}) => ({files, shared, own}))(CHIPS.${kind})`);
  const M = await loadM(c.files, c.shared || [], c.own || [], "");
  const R = RUNNERS[kind], parsed = R.parse(M)(bytes, libs);
  const res = R.stream ? await R.run(M, parsed, n, secs, () => {}) : null;
  const so = openVoiceStream(M, R, {res, parsed, n, secs, sampleRate: rate});
  assert.ok(so, kind + ": the core opens a stream");
  let peak = 0, frames = 0;
  const step = Math.round(rate / 2); // half a second a slice
  for (let at = 0; at < Math.min(so.frames, secs * rate) && peak < 1e-3; at += step) {
    const r = so.render(Math.min(step, so.frames - at));
    for (const name of so.tracks) {
      const t = r[name]; if (!t) continue;
      for (const ch of [t.l || t, t.r]) if (ch) for (let i = 0; i < ch.length; i++) peak = Math.max(peak, Math.abs(ch[i]));
    }
    frames += step;
  }
  return {peak, frames, M, parsed};
}
const assertSound = (r, what) => assert.ok(r.peak > 1e-3, what + ": the render is not silent (peak " + r.peak + ")");

// ---- the real files -----------------------------------------------------------------------------------------------
const ZOPHAR = "https://fi.zophar.net/soundfiles/";
const SETS = {
  spc: ZOPHAR + "nintendo-snes-spc/4-nin-shougi/4-nin%20Shougi%20%28EMU%29.zophar.zip",
  gbs: ZOPHAR + "gameboy-gbs/alleyway/Alleyway%20%28EMU%29.zophar.zip",
  vgm: ZOPHAR + "sega-mega-drive-genesis/atomic-robo-kid/Atomic%20Robo-Kid%20%28EMU%29.zophar.zip",
  psf: ZOPHAR + "playstation-psf/aoki-ookami-to-shiroki-mejika-genchou-hishi/Aoki%20Ookami%20to%20Shiroki%20Mejika%20-%20Genchou%20Hishi%20%28EMU%29.zophar.zip",
  psf2: ZOPHAR + "playstation2-psf2/atelier-judie-gramnad-no-renkinjutsushi/Atelier%20Judie%20-%20Gramnad%20no%20Renkinjutsushi%20%28EMU%29.zophar.zip",
  usf: ZOPHAR + "nintendo-64-usf/super-mario-64/Super%20Mario%2064%20%28EMU%29.zophar.zip",
};
const sets = {}; // url → files, read once
async function setFiles(key, names) {
  if (!sets[key]) sets[key] = remoteZipFiles(SETS[key], e => names.includes(e.name));
  return sets[key];
}
// a fetch test: the files, or the test skipped offline
async function fetched(t, key, names) {
  const files = await setFiles(key, names);
  if (!files) { t.skip("offline: " + SETS[key].split("/")[4] + " not reachable"); return null; }
  for (const n of names) assert.ok(files[n.split("/").pop()], n + " is in the set");
  return files;
}

// every extension → {how, source, run(t)} — `source` is the file path (checked to exist) or the fetch key
const FORMATS = {
  nsf: {how: "file", source: FREE + "/nsf/Cave.nsf", async run() {
    const b = bytesOf(this.source);
    assert.equal(kindOf(b, "Cave.nsf"), "nsf");
    const r = await renderPeak("nsf", b); assertSound(r, "Cave.nsf");
    assert.equal(r.parsed.songs >= 1, true);
  }},
  nsfe: {how: "file", source: DEMO + "/lantern-keep.nsfe", async run() {
    const b = bytesOf(this.source);
    assert.equal(kindOf(b, "x.nsfe"), null, "an NSFe is expanded to an NSF before the kind is read (hub.js nsfeExpand)");
    const M = await loadM(["nsf/nsf"], [], [], "");
    const e = M.nsfeToNsf(b);
    assert.equal(kindOf(e.bytes, "x.nsf"), "nsf");
    assert.ok(e.tracks && e.tracks.length >= 1 && e.listed, "its track list comes with it");
    assertSound(await renderPeak("nsf", e.bytes), "lantern-keep.nsfe");
  }},
  gbs: {how: "file", source: DEMO + "/pocket-tides.gbs", async run() {
    const b = bytesOf(this.source);
    assert.equal(kindOf(b, "pocket-tides.gbs"), "gbs");
    const r = await renderPeak("gbs", b); assertSound(r, "pocket-tides.gbs");
    assert.ok(r.parsed.songs >= 1);
  }},
  spc: {how: "file", source: DEMO + "/glass-meridian.zip", async run() {
    const z = await unzip(bytesOf(this.source), d => new Uint8Array(inflateRawSync(d)));
    assert.equal(z.files.length, 3);
    for (const f of z.files) assert.equal(kindOf(f.bytes, f.name), "spc", f.name);
    assertSound(await renderPeak("spc", z.files[0].bytes), z.files[0].name);
  }},
  vgm: {how: "fetch", source: "vgm", async run(t) {
    const f = await fetched(t, "vgm", ["01 - Main Theme ~ BGM A.vgm"]); if (!f) return;
    const b = f["01 - Main Theme ~ BGM A.vgm"];
    assert.equal(kindOf(b, "01 - Main Theme ~ BGM A.vgm"), "vgm");
    const M = await loadM(["vgm/vgm", "vgm/notes"], ["nsf/notes", "nsf/midi-write"], [], "");
    const v = M.parseVGM(await M.inflateVGM(b));
    assert.ok(v.log.length > 100, "the register log has writes");
    assert.ok(v.totalSamples > 44100, "it plays for more than a second");
    assert.equal(typeof (M.vgmTags(b).gd3 || {}).game, "string");
    // no console renderer for Genesis yet: import + metadata only (the importer voices it with synth)
    assert.equal(RUNNERS.vgm, undefined);
  }},
  vgz: {how: "alias", source: "vgm", async run(t) {
    const f = await fetched(t, "vgm", ["01 - Main Theme ~ BGM A.vgm"]); if (!f) return;
    const gz = new Uint8Array(gzipSync(f["01 - Main Theme ~ BGM A.vgm"])); // a .vgz IS the gzipped .vgm
    assert.equal(kindOf(gz, "track.vgz"), "vgm");
    assert.equal(kindOf(gz, "track.bin"), null, "gzip alone, with another name, is not claimed");
    const M = await loadM(["vgm/vgm", "vgm/notes"], ["nsf/notes", "nsf/midi-write"], [], "");
    const v = M.parseVGM(await M.inflateVGM(gz));
    assert.ok(v.log.length > 100);
  }},
  psf: {how: "fetch", source: "psf", names: ["01.psf", "SLPS01579.psflib"], async run(t) {
    const f = await fetched(t, "psf", this.names); if (!f) return;
    assert.equal(kindOf(f["01.psf"], "01.psf"), "psf");
    assert.match(Buffer.from(f["01.psf"]).toString("latin1"), /_lib=SLPS01579\.psflib/, "a set mini: it names its library");
    const r = await renderPeak("psf", f["01.psf"], {"SLPS01579.psflib": f["SLPS01579.psflib"]}); assertSound(r, "Aoki Ookami 01.psf");
  }},
  minipsf: {how: "alias", source: "psf", async run(t) {
    const f = await fetched(t, "psf", FORMATS.psf.names); if (!f) return;
    assert.equal(kindOf(f["01.psf"], "01.minipsf"), "psf");
    assertSound(await renderPeak("psf", f["01.psf"], {"SLPS01579.psflib": f["SLPS01579.psflib"]}), "01.minipsf");
  }},
  psflib: {how: "fetch", source: "psf", async run(t) {
    const f = await fetched(t, "psf", FORMATS.psf.names); if (!f) return;
    const lib = f["SLPS01579.psflib"];
    assert.equal(kindOf(lib, "SLPS01579.psflib"), "psf", "a library is a PSF file too");
    assert.equal(j(`FOLDER_LIB.test("a/SLPS01579.psflib")`), true);
    const M = await loadM(["psx/psf"], [], [], "");
    const p = M.parsePSF(lib);
    assert.ok(p && (p.program || p.exe || p.size || p.tags), "the library parses");
    // and the song needs it: without it the mini names the missing file
    await assert.rejects(() => renderPeak("psf", f["01.psf"], {}), /SLPS01579\.psflib/);
  }},
  psf2: {how: "fetch", source: "psf2", names: ["RPK_00000292.psf2", "ZZZ_JNA1.psf2lib"], async run(t) {
    const f = await fetched(t, "psf2", this.names); if (!f) return;
    assert.equal(kindOf(f["RPK_00000292.psf2"], "RPK_00000292.psf2"), "psf2");
    const r = await renderPeak("psf2", f["RPK_00000292.psf2"], {"ZZZ_JNA1.psf2lib": f["ZZZ_JNA1.psf2lib"]});
    assertSound(r, "Atelier Judie psf2");
  }},
  minipsf2: {how: "alias", source: "psf2", async run(t) {
    const f = await fetched(t, "psf2", FORMATS.psf2.names); if (!f) return;
    assert.equal(kindOf(f["RPK_00000292.psf2"], "RPK_00000292.minipsf2"), "psf2");
  }},
  psf2lib: {how: "fetch", source: "psf2", async run(t) {
    const f = await fetched(t, "psf2", FORMATS.psf2.names); if (!f) return;
    assert.equal(kindOf(f["ZZZ_JNA1.psf2lib"], "ZZZ_JNA1.psf2lib"), "psf2");
    assert.equal(j(`FOLDER_LIB.test("a/ZZZ_JNA1.psf2lib")`), true);
  }},
  usf: {how: "fetch", source: "usf", names: ["04 Opening.miniusf", "NUS-NSME-USA.usflib"], async run(t) {
    const f = await fetched(t, "usf", this.names); if (!f) return;
    assert.equal(kindOf(f["04 Opening.miniusf"], "04 Opening.miniusf"), "usf");
    const r = await renderPeak("usf", f["04 Opening.miniusf"], {"NUS-NSME-USA.usflib": f["NUS-NSME-USA.usflib"]});
    assertSound(r, "Super Mario 64 04 Opening");
  }},
  miniusf: {how: "fetch", source: "usf", async run(t) {
    const f = await fetched(t, "usf", FORMATS.usf.names); if (!f) return;
    assert.equal(kindOf(f["04 Opening.miniusf"], "04 Opening.miniusf"), "usf", "a .miniusf is a PSF 0x21 file");
  }},
  usflib: {how: "fetch", source: "usf", async run(t) {
    const f = await fetched(t, "usf", FORMATS.usf.names); if (!f) return;
    assert.equal(kindOf(f["NUS-NSME-USA.usflib"], "NUS-NSME-USA.usflib"), "usf");
    assert.equal(j(`FOLDER_LIB.test("a/NUS-NSME-USA.usflib")`), true);
  }},
  m3u: {how: "file", source: "tests/fixtures/m3u/nes-contra/Contra [Probotector] (1988-02-09)(Konami).m3u", async run() {
    const rows = j(`parseM3u(decodeM3u(Uint8Array.from(${JSON.stringify([...bytesOf(this.source)])})))`);
    assert.ok(rows.length >= 10 && rows.every(r => r.file && r.n >= 1 && r.title), "a playlist line per song, each naming its file");
  }},
  m3u8: {how: "alias", source: DEMO + "/pocket-tides.m3u", async run() {
    const b = bytesOf(this.source); // UTF-8 text; an .m3u8 is read the same way (hub.js: /\.m3u8?$/)
    assert.equal(j(`/\\.m3u8?$/i.test("x.m3u8")`), true);
    const rows = j(`parseM3u(decodeM3u(Uint8Array.from(${JSON.stringify([...b])})))`);
    assert.ok(rows.length >= 1 && rows.every(r => r.file));
  }},
  mid: {how: "file", source: "albums/starters/bach-prelude-in-c.mid", async run() {
    const m = midiNotes(bytesOf(this.source));
    assert.ok(m.length >= 1 && m.some(n => n > 50), "tracks with notes");
  }},
  midi: {how: "alias", source: "albums/starters/fur-elise.mid", async run() { // a .midi is a .mid
    const m = midiNotes(bytesOf(this.source));
    assert.ok(m.some(n => n > 50));
  }},
  smf: {how: "alias", source: "albums/starters/gymnopedie-no-1.mid", async run() { assert.ok(midiNotes(bytesOf(this.source)).length >= 1); }},
  kar: {how: "alias", source: "albums/starters/bach-prelude-in-c.mid", async run() { assert.ok(midiNotes(bytesOf(this.source)).length >= 1); }},
  rmi: {how: "alias", source: "albums/starters/fur-elise.mid", async run() { assert.ok(midiNotes(bytesOf(this.source)).length >= 1); }},
  zip: {how: "file", source: FREE + "/starter-nes.zip", async run() {
    const z = await unzip(bytesOf(this.source), d => new Uint8Array(inflateRawSync(d)));
    const nsfs = z.files.filter(f => /\.nsf$/i.test(f.name));
    assert.equal(nsfs.length, 6);
    for (const f of nsfs) assert.equal(kindOf(f.bytes, f.name), "nsf", f.name);
    assertSound(await renderPeak("nsf", nsfs.find(f => f.name === "Cave.nsf").bytes), "Cave.nsf out of the zip");
  }},
  "7z": {how: "file", source: FREE + "/archives/starter-nes.7z", async run() {
    const files = await unpackAll(bytesOf(this.source));
    const nsfs = Object.entries(files).filter(([p]) => /\.nsf$/i.test(p));
    assert.equal(nsfs.length, 6);
    for (const [p, b] of nsfs) assert.equal(kindOf(b, p), "nsf", p);
    assertSound(await renderPeak("nsf", files["starter-nes/Ted Kerr/Cave.nsf"]), "Cave.nsf out of the 7z");
  }},
  rar: {how: "file", source: FREE + "/archives/rar4.rar", async run() { // libarchive's real RAR 4 test archive, then a RAR 5 holding a free NSF
    const files = await unpackAll(bytesOf(this.source));
    assert.deepEqual(Object.keys(files).sort(), ["test.txt", "testdir/test.txt"]);
    const cave = bytesOf(FREE + "/nsf/Cave.nsf");
    const inRar = await unpackAll(rarStore([{path: "Cave/Cave.nsf", bytes: cave}]));
    assert.deepEqual(Buffer.from(inRar["Cave/Cave.nsf"]), Buffer.from(cave));
    assert.equal(kindOf(inRar["Cave/Cave.nsf"], "Cave.nsf"), "nsf");
  }},
  rsn: {how: "file", source: FREE + "/archives/rar5-stored.rar", async run() { // an .rsn is a RAR (SNES music); real .rsn sets: retro-player tools/real-archives-test.mjs
    const spc = (await unzip(bytesOf(DEMO + "/glass-meridian.zip"), d => new Uint8Array(inflateRawSync(d)))).files[0];
    const inRsn = await unpackAll(rarStore([{path: "Glass Meridian/" + spc.name, bytes: spc.bytes}]));
    assert.deepEqual(Buffer.from(inRsn["Glass Meridian/" + spc.name]), Buffer.from(spc.bytes));
    assert.equal(kindOf(inRsn["Glass Meridian/" + spc.name], spc.name), "spc");
    assert.deepEqual(Object.keys(await unpackAll(bytesOf(this.source))), ["helloworld.txt"]);
  }},
};

// the archive worker's handlers, fed as the page feeds them → {path: bytes}
async function unpackAll(bytes) {
  const st = createArchiveState(), out = [], post = m => out.push(m);
  await handleOpen(st, {size: bytes.length}, post); out.pop();
  for (let at = 0; at < bytes.length; at += 4096) handlePiece(st, {at, bytes: bytes.slice(at, at + 4096)}, post);
  out.pop();
  handleList(st, {req: 1, maxEntries: 1000}, post);
  const listed = out.pop();
  assert.ok(listed.entries, "listed: " + JSON.stringify(listed));
  handleExtract(st, {req: 2, paths: listed.entries.filter(e => e.file).map(e => e.path)}, post);
  return Object.fromEntries(out.filter(m => m.file).map(m => [m.file.path, m.file.bytes]));
}

// ---- one test per accepted extension ------------------------------------------------------------------------------
for (const [ext, F] of Object.entries(FORMATS)) {
  test("format ." + ext + " (" + F.how + "): imports a real file" + (F.how === "fetch" ? " (skips offline)" : ""), async t => { await F.run(t); });
}

// ---- the guard ----------------------------------------------------------------------------------------------------
// Picker entries that are not music files the Retro Player reads: the audio loops and soundfonts of the editor
// (index.html's #fileinput is shared by the web editor and the player; the player's importer takes none of these).
export const NOT_PLAYER_FORMATS = ["sf2", "wav", "mp3", "m4a", "aif", "aiff", "flac"];

const acceptedExts = () => {
  const list = j("FOLDER_IMPORT_EXTS");
  const html = readFileSync(rel("index.html"), "utf8");
  const accept = html.match(/id="fileinput"[^>]*accept="([^"]*)"/);
  assert.ok(accept, "index.html has the #fileinput accept list");
  const picker = accept[1].split(",").filter(s => s.startsWith(".")).map(s => s.slice(1));
  return {folder: list, picker};
};

test("guard: every extension the importer accepts has a format test (add one to FORMATS when you add a format)", () => {
  const {folder, picker} = acceptedExts();
  assert.ok(folder.length >= 20 && picker.length >= 20, "both lists were read");
  for (const e of new Set([...folder, ...picker])) {
    if (NOT_PLAYER_FORMATS.includes(e)) { assert.ok(!folder.includes(e), "." + e + " is not on the folder list: it is not a player format"); continue; }
    assert.ok(FORMATS[e], "." + e + " is accepted (" + (folder.includes(e) ? "FOLDER_IMPORT_EXTS" : "the #fileinput accept list") + ") but has no real-file test in tests/formats.test.mjs FORMATS");
  }
  for (const e of Object.keys(FORMATS)) assert.ok(folder.includes(e) || picker.includes(e), "." + e + " has a test but is not accepted any more: remove it");
  const chips = j("Object.values(CHIPS).map(c => c.ext.slice(1))");
  for (const e of chips) assert.ok(FORMATS[e], "chip kind ." + e + " has no format test");
});

test("guard: every file a format test reads exists, is listed in the fixtures LICENSES.md or is ours, and a fetch has its URL", () => {
  const lic = readFileSync(rel(FREE + "/LICENSES.md"), "utf8");
  for (const [ext, F] of Object.entries(FORMATS)) {
    assert.ok(["file", "fetch", "alias"].includes(F.how), ext);
    if (F.how === "fetch" || SETS[F.source]) { assert.ok(SETS[F.source], ext + ": a fetch names its set"); assert.match(SETS[F.source], /^https:\/\//); continue; }
    assert.ok(existsSync(rel(F.source)), ext + ": " + F.source + " exists");
    const own = F.source.startsWith(DEMO + "/") || F.source.startsWith("albums/") || F.source.startsWith("tests/fixtures/m3u/");
    assert.ok(own || lic.includes(path.basename(F.source)), ext + ": " + F.source + " has a row in " + FREE + "/LICENSES.md");
  }
  for (const [key, url] of Object.entries(SETS)) assert.ok(lic.includes(url.split("/")[5]), key + ": the fetched set " + url.split("/")[5] + " is named in LICENSES.md");
});

// ---- the same two formats as real game rips too (the committed files above are our own demo albums) ---------------
test("real rip .spc (Zophar's 4-nin Shougi): imports and renders (skips offline)", async t => {
  const f = await fetched(t, "spc", ["01 Title.spc"]); if (!f) return;
  assert.equal(kindOf(f["01 Title.spc"], "01 Title.spc"), "spc");
  assertSound(await renderPeak("spc", f["01 Title.spc"]), "4-nin Shougi 01 Title.spc");
});
test("real rip .gbs (Zophar's Alleyway): imports and renders (skips offline)", async t => {
  const f = await fetched(t, "gbs", ["DMG-AWA.gbs"]); if (!f) return;
  assert.equal(kindOf(f["DMG-AWA.gbs"], "DMG-AWA.gbs"), "gbs");
  assertSound(await renderPeak("gbs", f["DMG-AWA.gbs"]), "Alleyway DMG-AWA.gbs");
});
