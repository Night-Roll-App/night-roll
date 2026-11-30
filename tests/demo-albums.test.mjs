// The demo albums (docs/plans/2026-11-29-demo-albums.md): chip files built
// by our own players from the four starters, checked through the real
// pipeline — the console's CPU runs the file, the reconstructor reads the
// register log, the app's import (openPickedFiles + captureChipTrack) names
// the album and its songs and captures notes that match the arrangement, and
// the console renderer makes sound. Nothing here plays audio aloud.
import test from "node:test";
import assert from "node:assert/strict";
import { PIECES, arrange } from "../tools/demo-albums/score.mjs";
import { buildGbs, GB_ALBUM } from "../tools/demo-albums/gb.mjs";
import { parseGBS, runGBS } from "../tools/gbs/gbs.mjs";
import { reconstruct as gbReconstruct } from "../tools/gbs/notes.mjs";
import { renderApu as gbRender } from "../tools/gbs/apu-render.mjs";
import { buildNsf, NES_ALBUM, NES_SPEED_US } from "../tools/demo-albums/nes.mjs";
import { parseNSF, runNSF, nsfeToNsf } from "../tools/nsf/nsf.mjs";
import { reconstruct as nesReconstruct } from "../tools/nsf/notes.mjs";
import { renderApu as nesRender } from "../tools/nsf/apu-render.mjs";
import { buildSpcAlbum, SPC_ALBUM, SPC_TICK_SEC } from "../tools/demo-albums/spc.mjs";
import { parseSPC, runSPC } from "../tools/spc/spc.mjs";
import { reconstruct as spcReconstruct } from "../tools/spc/notes.mjs";
import { renderApu as spcRender } from "../tools/spc/apu-render.mjs";
import { inflateRawSync } from "node:zlib";

const enc = s => new TextEncoder().encode(s);
const rms = a => { let s = 0; for (const v of a) s += v * v; return Math.sqrt(s / Math.max(1, a.length)); };

// every source note before the cut is in the arrangement (same pitch, onset
// within a roll) or is one the report says was dropped from a chord
test("demo albums: the arrangement keeps every starter note but the chord notes it reports dropping", () => {
  for (const p of PIECES) {
    const a = arrange(p);
    const all = Object.values(a.lines).flat();
    let missing = 0;
    for (const t of a.tracks) for (const n of t.notes) if (!all.some(m => m.midi === n.midi && Math.abs(m.start - n.start) < 0.25)) missing++;
    assert.ok(missing <= a.report.dropped, p.id + ": " + missing + " notes missing, " + a.report.dropped + " reported dropped");
    for (const line of Object.values(a.lines)) for (let i = 0; i + 1 < line.length; i++) assert.ok(line[i].end <= line[i + 1].start + 1e-9, p.id + ": one voice, one note at a time");
    assert.ok(a.cutSec > 30 && a.cutSec < 100, p.id + " loops after " + a.cutSec.toFixed(1) + " s");
  }
});

// the console's own CPU plays the file; the reconstructor hears each voice's line,
// frame for frame, and the second pass is the first again
function checkChip(songs, runSong, channels) {
  songs.forEach((s, i) => {
    const {events} = runSong(i, 2 * s.cutSec + 2);
    for (const [role, ch] of Object.entries(channels)) {
      const want = s.lines[role];
      for (const pass of [0, 1]) {
        const off = 1 + pass * s.loopFrames; // PLAY call 1 is stream frame 0
        const got = events.filter(e => e.channel === ch && e.startFrame >= off - 1 && e.startFrame < off + s.loopFrames - 1);
        assert.equal(got.length, want.length, "song " + (i + 1) + " " + role + " pass " + pass + ": note count");
        want.forEach((n, k) => {
          const g = got[k];
          assert.ok(g.midi === n.midi && Math.abs(g.startFrame - (n.s + off)) <= 1 && Math.abs(g.endFrame - (n.e + off)) <= 2,
            "song " + (i + 1) + " " + role + " note " + k + ": want " + JSON.stringify([n.midi, n.s + off, n.e + off]) + " got " + JSON.stringify([g.midi, g.startFrame, g.endFrame]));
        });
      }
    }
  });
}

test("Pocket Tides (Game Boy): a GBS of four songs, no real names in it, every voice captured as arranged, loops whole", () => {
  const {gbs, m3u, songs} = buildGbs();
  const g = parseGBS(gbs.buffer);
  assert.deepEqual([g.songs, g.name, g.artist, g.copyright, g.timerMode], [4, "Pocket Tides", "Night Roll", "2026 Night Roll (public domain)", false]);
  assert.ok(gbs.length < 0x8000 - 0x400, "fits the unbanked ROM: " + gbs.length);
  assert.equal(m3u.trim().split(/\r?\n/).length, 4);
  checkChip(songs, (i, secs) => { const r = runGBS(g, i + 1, secs); return {events: gbReconstruct(r.apuLog, r.frames, r.frameSec)}; },
            {lead: "pulse1", second: "pulse2", bass: "wave"});
});

test("Pocket Tides: the console renderer makes sound on all three voices", async () => {
  const {gbs} = buildGbs();
  const g = parseGBS(gbs.buffer);
  const r = runGBS(g, 4, 6); // the fourth piece: all three voices from its first bar
  const a = await gbRender(r.apuLog, r.frames, r.frameSec, {sampleRate: 22050});
  for (const ch of ["pulse1", "pulse2", "wave"]) assert.ok(rms(a[ch]) > 0.005, ch + " is not silent: " + rms(a[ch]));
});

test("Lantern Keep (NES): an NSF of four songs, 2A03 only, every voice captured as arranged, loops whole", () => {
  const {nsf, songs} = buildNsf();
  const n = parseNSF(nsf.buffer);
  assert.deepEqual([n.songs, n.name, n.artist, n.copyright, n.banked, n.expansion.names.length], [4, "Lantern Keep", "Night Roll", "2026 Night Roll (public domain)", false, 0]);
  checkChip(songs, (i, secs) => { const r = runNSF(n, i + 1, secs); return {events: nesReconstruct(r.apuLog, r.frames, r.frameSec)}; },
            {lead: "pulse1", second: "pulse2", bass: "triangle"});
});

test("Lantern Keep: the NSFe twin is the same program with the titles and lengths inside", () => {
  const {nsf, nsfe, songs} = buildNsf();
  const e = nsfeToNsf(nsfe);
  assert.deepEqual([...e.bytes.subarray(0x80)], [...nsf.subarray(0x80)], "same program bytes");
  assert.deepEqual([e.game, e.artist, e.copyright], ["Lantern Keep", "Night Roll", "2026 Night Roll (public domain)"]);
  assert.deepEqual(e.tracks.map(t => t.title), NES_ALBUM.titles);
  assert.deepEqual(e.tracks.map(t => t.ms), songs.map(s => Math.round(s.cutSec * 1000)));
});

test("Lantern Keep: the console renderer makes sound on all three voices", async () => {
  const {nsf} = buildNsf();
  const r = runNSF(parseNSF(nsf.buffer), 4, 6);
  const a = await nesRender(r.apuLog, r.frames, r.frameSec, {sampleRate: 22050});
  for (const ch of ["pulse1", "pulse2", "triangle"]) assert.ok(rms(a[ch]) > 0.005, ch + " is not silent: " + rms(a[ch]));
});

// ---- the app's import, as Josh's device runs it
const { createApp } = await import("./harness.mjs");
const app = await createApp();
const val = code => JSON.parse(app.run(`JSON.stringify(${code})`));
const C = app.context;
C.setTimeout = setTimeout; C.clearTimeout = clearTimeout;
{
  const mods = await Promise.all(["gbs/gbs", "gbs/notes", "nsf/notes", "nsf/midi-write"].map(f => import("../tools/" + f + ".mjs")));
  const gb = mods[1];
  C.__MG = Object.assign({}, ...mods, {reconstruct: gb.reconstruct, toNotesTxt: gb.toNotesTxt});
  app.run(`chipModules.cache = Object.assign(chipModules.cache || {}, {gbs: __MG});`);
}

// captured MIDI notes in seconds from the first onset, against the arranged lines
function compareCapture(capBytes, bpm, song, frameSec) {
  C.__b = capBytes;
  const tracks = val(`(() => { const s = parseMidi(__b.buffer); return {ppq: s.ppq, tracks: s.tracks.map(t => ({name: t.name, notes: t.notes.map(n => [n.t, n.d, n.p])}))}; })()`);
  const got = tracks.tracks.flatMap(t => t.notes.map(([t0, , p]) => ({t: t0 / tracks.ppq * 60 / bpm, p})));
  const want = (song.notes || Object.values(song.lines).flat()).filter(n => !song.until || n.s < song.until).map(n => ({t: n.s * frameSec, p: n.midi}));
  const w0 = Math.min(...want.map(n => n.t)), g0 = Math.min(...got.map(n => n.t));
  let hit = 0;
  for (const w of want) if (got.some(g => g.p === w.p && Math.abs((g.t - g0) - (w.t - w0)) < 0.08)) hit++;
  return {hit, want: want.length, got: got.length};
}

test("Pocket Tides in the app: the .gbs + .m3u open as ONE album named Pocket Tides with the four scene titles; a capture loops and matches", async () => {
  const {gbs, m3u, songs} = buildGbs();
  C.__loaded = [{name: "pocket-tides.gbs", bytes: gbs}, {name: "pocket-tides.m3u", bytes: enc(m3u)}];
  C.__albums = await app.run(`(async () => importAlbums(await importTagged(__loaded)))()`);
  assert.deepEqual(val(`__albums.map(a => [a.kind, a.label, a.titles])`), [["gbs", "Pocket Tides", GB_ALBUM.titles]]);
  C.__gbs = parseGBS(gbs.buffer);
  for (const i of [0, 3]) { // the shortest and a three-voice piece, at the import's playlist-sized length
    const secs = Math.ceil(songs[i].cutSec * 2.5 + 4);
    const cap = await app.run(`captureChipTrack('gbs', __MG, __gbs, ${i + 1}, ${secs}, null)`);
    assert.ok(cap && cap.looped, "song " + (i + 1) + " loop found");
    assert.ok(Math.abs(cap.secs - songs[i].cutSec) < 1.5, "one pass kept: " + cap.secs + " vs " + songs[i].cutSec);
    const r = compareCapture(cap.bytes, cap.bpm, songs[i], 70224 / 4194304);
    assert.ok(r.hit / r.want >= 0.97 && Math.abs(r.got - r.want) <= r.want * 0.03, "song " + (i + 1) + ": " + JSON.stringify(r));
  }
});

test("Lantern Keep in the app: .nsf + .m3u, and the .nsfe alone, each open as ONE album with the four scene titles; captures loop and match", async () => {
  C.__MN = {
    ...(await import("../tools/nsf/nsf.mjs")), ...(await import("../tools/nsf/notes.mjs")),
    ...(await import("../tools/nsf/midi-write.mjs")), ...(await import("../tools/nsf/apu-render.mjs")),
  };
  app.run(`chipModules.cache = Object.assign(chipModules.cache || {}, {nsf: __MN});`);
  const {nsf, nsfe, m3u, songs} = buildNsf();
  C.__loaded = [{name: "lantern-keep.nsf", bytes: nsf}, {name: "lantern-keep.m3u", bytes: enc(m3u)}];
  C.__albums = await app.run(`(async () => importAlbums(await importTagged(__loaded)))()`);
  assert.deepEqual(val(`__albums.map(a => [a.kind, a.label, a.titles])`), [["nsf", "Lantern Keep", NES_ALBUM.titles]]);
  C.__loaded = [{name: "lantern-keep.nsfe", bytes: nsfe}];
  C.__albums = await app.run(`(async () => importAlbums(await importTagged(await nsfeExpand(__loaded))))()`);
  assert.deepEqual(val(`__albums.map(a => [a.kind, a.label, a.titles])`), [["nsf", "Lantern Keep", NES_ALBUM.titles]], "the NSFe's own titles");
  C.__nsf = parseNSF(nsf.buffer);
  for (const i of [0, 2]) {
    const secs = Math.ceil(songs[i].cutSec * 2.5 + 4);
    const cap = await app.run(`captureChipTrack('nsf', __MN, __nsf, ${i + 1}, ${secs}, null)`);
    assert.ok(cap && cap.looped, "song " + (i + 1) + " loop found");
    assert.ok(Math.abs(cap.secs - songs[i].cutSec) < 1.5, "one pass kept: " + cap.secs + " vs " + songs[i].cutSec);
    const r = compareCapture(cap.bytes, cap.bpm, songs[i], NES_SPEED_US / 1e6);
    assert.ok(r.hit / r.want >= 0.97 && Math.abs(r.got - r.want) <= r.want * 0.03, "song " + (i + 1) + ": " + JSON.stringify(r));
  }
});

// ---- SNES: one tagged .spc per piece, all eight voices, no thinning
test("Glass Meridian (SNES): four tagged SPCs, every starter note on its voice, roots read exactly, no real names", async () => {
  const {files} = buildSpcAlbum();
  files.forEach((f, i) => {
    const p = parseSPC(f.bytes.buffer);
    assert.deepEqual([p.tags.title, p.tags.game, p.tags.artist, p.tags.dumper, p.tags.comment, p.tags.seconds],
      [SPC_ALBUM.titles[i], "Glass Meridian", "Night Roll", "Night Roll", "2026 Night Roll (public domain)", f.seconds]);
    assert.ok(f.seconds + 1 <= f.song.cutSec, "the tagged length (+ the importer's 1 s) stays inside one pass");
    const a = arrange(PIECES[i]);
    const source = a.tracks.reduce((n, t) => n + t.notes.length, 0);
    assert.equal(f.song.notes.length, source, "every note before the cut, none thinned");
    assert.equal(f.song.stolen, 0, "eight voices were enough");
    const r = spcReconstruct(runSPC(p, 2 * f.song.cutSec + 1));
    assert.deepEqual(r.warnings, []);
    assert.ok(r.instruments.every(x => x.root.confidence === "high"), "roots: " + r.instruments.map(x => x.root.rootHz));
    for (const pass of [0, 1]) {
      const off = pass * f.song.loopTicks;
      const got = r.events.filter(e => e.startFrame >= off - 1 && e.startFrame < off + f.song.loopTicks - 1);
      assert.equal(got.length, f.song.notes.length, f.name + " pass " + pass);
      for (const n of f.song.notes) {
        const g = got.find(e => e.voice === n.voice && Math.abs(e.startFrame - (n.s + off)) <= 1);
        assert.ok(g && g.midi === n.midi && Math.abs(g.endFrame - (n.e + off)) <= 3, f.name + " " + JSON.stringify(n) + " got " + JSON.stringify(g && [g.startFrame, g.endFrame, g.midi]));
      }
    }
  });
});

test("Glass Meridian: the S-DSP renderer makes sound on the voices it uses", async () => {
  const {files} = buildSpcAlbum();
  const f = files[3];
  const a = await spcRender(runSPC(parseSPC(f.bytes.buffer), 4), {sampleRate: 22050});
  const used = [...new Set(f.song.notes.filter(n => n.s < 1500).map(n => n.voice))];
  assert.ok(used.length >= 3);
  for (const v of used) assert.ok(rms(a["voice" + v]) > 0.002, "voice " + v + " is not silent: " + rms(a["voice" + v]));
});

test("Glass Meridian in the app: the zip opens as ONE album named Glass Meridian, songs in track order by their tag titles; a capture matches", async () => {
  const parts = await Promise.all(["spc/spc", "spc/notes", "spc/apu-render", "nsf/notes", "nsf/midi-write"].map(f => import("../tools/" + f + ".mjs")));
  C.__MS = Object.assign({}, ...parts, {reconstruct: parts[1].reconstruct, toNotesTxt: parts[1].toNotesTxt});
  app.run(`chipModules.cache = Object.assign(chipModules.cache || {}, {spc: __MS});`);
  const {zip, files} = buildSpcAlbum();
  C.__loaded = [{name: "glass-meridian.zip", bytes: zip}];
  C.__inflate = d => new Uint8Array(inflateRawSync(d));
  C.__albums = await app.run(`(async () => { const z = await expandZips(__loaded, __inflate); return importAlbums(await importTagged(z.files)); })()`);
  assert.deepEqual(val(`__albums.map(a => [a.kind, a.label, a.count, a.titles])`), [["spc", "Glass Meridian", 4, SPC_ALBUM.titles]]);
  const f = files[0];
  C.__spc = parseSPC(f.bytes.buffer);
  const secs = Math.ceil(f.seconds + 1); // the import's tagged length
  const cap = await app.run(`captureChipTrack('spc', __MS, __spc, 1, ${secs}, null)`);
  const r = compareCapture(cap.bytes, cap.bpm, {notes: f.song.notes, until: secs / SPC_TICK_SEC}, SPC_TICK_SEC);
  assert.ok(r.hit / r.want >= 0.97 && Math.abs(r.got - r.want) <= r.want * 0.03, JSON.stringify(r));
});
