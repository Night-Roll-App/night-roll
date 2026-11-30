// The demo albums (docs/plans/2026-11-29-demo-albums.md): chip files built
// by our own players from Josh's songs (read only), checked through the real
// pipeline — the console's CPU runs the file, the reconstructor reads the
// register log, the app's import (openPickedFiles + captureChipTrack) names
// the album and its songs and captures notes that match the arrangement, and
// the console renderer makes sound. Nothing here plays audio aloud.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { arrange, loadSong, drumLine, cutNotes, SONGS, MAX_SEC } from "../tools/demo-albums/score.mjs";
import { readSmf } from "../tools/capture-diff.mjs";
import { buildGbs, GB_ALBUM } from "../tools/demo-albums/gb.mjs";
import { parseGBS, runGBS } from "../tools/gbs/gbs.mjs";
import { reconstruct as gbReconstruct } from "../tools/gbs/notes.mjs";
import { renderApu as gbRender } from "../tools/gbs/apu-render.mjs";
import { buildNsf, NES_ALBUM, NES_SPEED_US } from "../tools/demo-albums/nes.mjs";
import { parseNSF, runNSF, nsfeToNsf } from "../tools/nsf/nsf.mjs";
import { reconstruct as nesReconstruct } from "../tools/nsf/notes.mjs";
import { renderApu as nesRender } from "../tools/nsf/apu-render.mjs";
import { buildSpcAlbum, SPC_ALBUM, SPC_TICK_SEC, DRUM_VOICE } from "../tools/demo-albums/spc.mjs";
import { parseSPC, runSPC } from "../tools/spc/spc.mjs";
import { reconstruct as spcReconstruct } from "../tools/spc/notes.mjs";
import { renderApu as spcRender } from "../tools/spc/apu-render.mjs";
import { inflateRawSync } from "node:zlib";

const enc = s => new TextEncoder().encode(s);
const rms = a => { let s = 0; for (const v of a) s += v * v; return Math.sqrt(s / Math.max(1, a.length)); };

const ALBUM_SONGS = [...NES_ALBUM.songs, ...GB_ALBUM.songs, ...SPC_ALBUM.songs];

// every source note before the cut is in the arrangement (same pitch, onset
// within a roll) or is one the report says was dropped from a chord; drums
// and left-out extra tracks are checked elsewhere
test("demo albums: the arrangement keeps every note of the lead, second and bass tracks but the chord notes it reports dropping", () => {
  for (const {id} of ALBUM_SONGS) {
    const a = arrange(id);
    const all = Object.entries(a.lines).filter(([r]) => r !== "drums").flatMap(([, l]) => l);
    let missing = 0;
    for (const t of a.tracks) if (["lead", "second", "bass"].includes(t.role)) for (const n of t.notes) if (!all.some(m => m.midi === n.midi && Math.abs(m.start - n.start) < 0.25)) missing++;
    assert.ok(missing <= a.report.dropped, id + ": " + missing + " notes missing, " + a.report.dropped + " reported dropped");
    for (const line of Object.values(a.lines)) for (let i = 0; i + 1 < line.length; i++) assert.ok(line[i].end <= line[i + 1].start + 1e-9, id + ": one voice, one note at a time");
    assert.ok(a.cutSec > 2 && a.cutSec <= MAX_SEC, id + " loops after " + a.cutSec.toFixed(1) + " s");
    assert.ok(a.lines.lead.length > 0, id + " has a lead");
  }
});

// The source song's melody, read straight from his .mid (not through
// score.mjs's role picker): the track named pulse1, else the highest one;
// the top note of each onset, over the first eight bars.
function sourceLead(id, bars = 8) {
  const smf = readSmf(readFileSync(SONGS + id + ".mid"));
  const tracks = smf.tracks.filter(t => t.notes.length && !t.notes.every(n => n.ch === 9) && !/drum/i.test(t.name || ""));
  const mean = t => t.notes.reduce((s, n) => s + n.p, 0) / t.notes.length;
  const lead = tracks.find(t => /^pulse ?1$/i.test(t.name || "")) || tracks.sort((a, b) => mean(b) - mean(a))[0];
  const song = loadSong(id);
  const until = Math.min(song.barSec(bars), song.cutSec);
  return topSequence(lead.notes, n => n.t / smf.ppq, until, smf);
}
function topSequence(notes, qOf, until, smf) {
  const tempoSec = q => { // tempo map, as loadSong reads it
    const tempos = smf.tempos.length ? smf.tempos.slice().sort((a, b) => a.tick - b.tick) : [{tick: 0, usq: 500000}];
    const tick = q * smf.ppq;
    let s = 0, t0 = 0, usq = tempos[0].tick === 0 ? tempos[0].usq : 500000;
    for (const tp of tempos) { if (tp.tick >= tick) break; s += (tp.tick - t0) / smf.ppq * usq / 1e6; t0 = tp.tick; usq = tp.usq; }
    return s + (tick - t0) / smf.ppq * usq / 1e6;
  };
  const by = new Map();
  for (const n of notes) { const t = tempoSec(qOf(n)); if (t < until - 0.03) by.set(n.t, Math.max(by.get(n.t) ?? -1, n.p)); }
  return {pitches: [...by.keys()].sort((a, b) => a - b).map(k => by.get(k)), until};
}
// a captured voice's pitch sequence over the same span (frame times)
const capturedSeq = (events, until, frameSec, off = 0) => {
  const by = new Map();
  for (const e of events) { const t = (e.startFrame - off) * frameSec; if (t >= -frameSec && t < until - 0.03) by.set(e.startFrame, Math.max(by.get(e.startFrame) ?? -1, e.midi)); }
  return [...by.keys()].sort((a, b) => a - b).map(k => by.get(k));
};

// the album's song that uses the most voices
const busiest = songs => { const n = songs.map(s => Object.values(arrange(s.id).lines).filter(l => l.length).length); return n.indexOf(Math.max(...n)); };

// the console's own CPU plays the file; the reconstructor hears each voice's line,
// frame for frame, and the second pass is the first again from his loop
// marker on (the intro plays once)
function checkChip(songs, runSong, channels) {
  songs.forEach((s, i) => {
    const {events} = runSong(i, 2 * s.cutSec + 2);
    for (const [role, ch] of Object.entries(channels)) {
      for (const pass of [0, 1]) {
        const want = pass ? s.lines[role].filter(n => n.s >= s.loopFrame) : s.lines[role];
        const off = 1 + pass * (s.loopFrames - s.loopFrame); // PLAY call 1 is stream frame 0
        const from = 1 + pass * s.loopFrames, to = 1 + s.loopFrames + pass * (s.loopFrames - s.loopFrame);
        const got = events.filter(e => e.channel === ch && e.startFrame >= from - 1 && e.startFrame < to - 1);
        assert.equal(got.length, want.length, "song " + (i + 1) + " " + role + " pass " + pass + ": note count");
        want.forEach((n, k) => {
          const g = got[k];
          assert.ok(g.midi === (n.chip ?? n.midi) && Math.abs(g.startFrame - (n.s + off)) <= 1 && Math.abs(g.endFrame - (n.e + off)) <= 2,
            "song " + (i + 1) + " " + role + " note " + k + ": want " + JSON.stringify([n.chip ?? n.midi, n.s + off, n.e + off]) + " got " + JSON.stringify([g.midi, g.startFrame, g.endFrame]));
        });
      }
    }
  });
}

test("Pocket Tides (Game Boy): a GBS of Josh's songs, no real names in it, every voice captured as arranged, loops whole", () => {
  const {gbs, m3u, songs} = buildGbs();
  const g = parseGBS(gbs.buffer);
  const n = GB_ALBUM.songs.length;
  assert.deepEqual([g.songs, g.name, g.artist, g.copyright, g.timerMode], [n, "Pocket Tides", "Night Roll", "2026 Night Roll", false]);
  assert.ok(gbs.length < 0x8000 - 0x400, "fits the unbanked ROM: " + gbs.length);
  assert.equal(m3u.trim().split(/\r?\n/).length, n);
  checkChip(songs, (i, secs) => { const r = runGBS(g, i + 1, secs); return {events: gbReconstruct(r.apuLog, r.frames, r.frameSec)}; },
            {lead: "pulse1", second: "pulse2", bass: "wave", drums: "noise"});
});

test("Pocket Tides: each track's lead is its source song's melody over the first bars", () => {
  const {gbs} = buildGbs();
  const g = parseGBS(gbs.buffer);
  GB_ALBUM.songs.forEach((s, i) => {
    const want = sourceLead(s.id);
    const r = runGBS(g, i + 1, want.until + 1);
    const ev = gbReconstruct(r.apuLog, r.frames, r.frameSec).filter(e => e.channel === "pulse1");
    assert.deepEqual(capturedSeq(ev, want.until, r.frameSec, 1), want.pitches, s.title);
  });
});

test("Pocket Tides: the console renderer makes sound on every voice that plays", async () => {
  const {gbs} = buildGbs();
  const g = parseGBS(gbs.buffer);
  const {songs} = buildGbs();
  const i = busiest(GB_ALBUM.songs);
  const r = runGBS(g, i + 1, 10);
  const a = await gbRender(r.apuLog, r.frames, r.frameSec, {sampleRate: 22050});
  const playing = Object.entries({lead: "pulse1", second: "pulse2", bass: "wave", drums: "noise"}).filter(([role]) => songs[i].lines[role].some(n => n.s * r.frameSec < 9)).map(([, ch]) => ch);
  assert.ok(playing.length >= 3, "voices in the first 9 s: " + playing);
  for (const ch of playing) assert.ok(rms(a[ch]) > 0.005, ch + " is not silent: " + rms(a[ch]));
});

test("Lantern Keep (NES): an NSF of Josh's songs, 2A03 only, every voice captured as arranged, loops whole", () => {
  const {nsf, songs} = buildNsf();
  const n = parseNSF(nsf.buffer);
  assert.deepEqual([n.songs, n.name, n.artist, n.copyright, n.banked, n.expansion.names.length], [NES_ALBUM.songs.length, "Lantern Keep", "Night Roll", "2026 Night Roll", false, 0]);
  checkChip(songs, (i, secs) => { const r = runNSF(n, i + 1, secs); return {events: nesReconstruct(r.apuLog, r.frames, r.frameSec)}; },
            {lead: "pulse1", second: "pulse2", bass: "triangle", drums: "noise"});
});

test("Lantern Keep: each track's lead is its source song's melody over the first bars", () => {
  const {nsf} = buildNsf();
  const n = parseNSF(nsf.buffer);
  NES_ALBUM.songs.forEach((s, i) => {
    const want = sourceLead(s.id);
    const r = runNSF(n, i + 1, want.until + 1);
    const ev = nesReconstruct(r.apuLog, r.frames, r.frameSec).filter(e => e.channel === "pulse1");
    assert.deepEqual(capturedSeq(ev, want.until, r.frameSec, 1), want.pitches, s.title);
  });
});

test("Lantern Keep: the NSFe twin is the same program with the titles and lengths inside", () => {
  const {nsf, nsfe, songs} = buildNsf();
  const e = nsfeToNsf(nsfe);
  assert.deepEqual([...e.bytes.subarray(0x80)], [...nsf.subarray(0x80)], "same program bytes");
  assert.deepEqual([e.game, e.artist, e.copyright], ["Lantern Keep", "Night Roll", "2026 Night Roll"]);
  assert.deepEqual(e.tracks.map(t => t.title), NES_ALBUM.titles);
  assert.deepEqual(e.tracks.map(t => t.ms), songs.map(s => Math.round(s.cutSec * 1000)));
});

test("Lantern Keep: the console renderer makes sound on every voice that plays", async () => {
  const {nsf} = buildNsf();
  const {songs} = buildNsf();
  const i = busiest(NES_ALBUM.songs);
  const r = runNSF(parseNSF(nsf.buffer), i + 1, 10);
  const a = await nesRender(r.apuLog, r.frames, r.frameSec, {sampleRate: 22050});
  const playing = Object.entries({lead: "pulse1", second: "pulse2", bass: "triangle", drums: "noise"}).filter(([role]) => songs[i].lines[role].some(n => n.s * r.frameSec < 9)).map(([, ch]) => ch);
  assert.ok(playing.length >= 3, "voices in the first 9 s: " + playing);
  for (const ch of playing) assert.ok(rms(a[ch]) > 0.005, ch + " is not silent: " + rms(a[ch]));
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

// the import's loop: the capture names where each later pass starts
// (loopTarget, bar.beat of its own fitted tempo from the first note); that
// time is his loop marker's. A song looping to bar 1 has no intro, no target.
// the kept length: the capture starts at the first note (a song's opening rest is trimmed)
const leadIn = (song, frameSec) => song.cutSec - Math.min(...Object.values(song.lines).flat().map(n => n.s)) * frameSec;
function loopAtMarker(cap, song, frameSec, title) {
  const first = Math.min(...Object.values(song.lines).flat().map(n => n.s));
  if (!song.loopFrame) { assert.equal(cap.loopTarget, null, title + ": loops to bar 1"); return; }
  assert.ok(cap.loopTarget, title + ": a loop target (his marker: bar " + song.loopTo.join(".") + ")");
  const [bar, beat] = cap.loopTarget;
  const got = ((bar - 1) * 4 + (beat - 1)) * 60 / cap.bpm, want = (song.loopFrame - first) * frameSec;
  assert.ok(Math.abs(got - want) <= 60 / cap.bpm / 4 + 0.05,
    title + ": the loop starts at " + got.toFixed(2) + " s, his marker (bar " + song.loopTo.join(".") + ") at " + want.toFixed(2) + " s");
}

test("Pocket Tides in the app: the .gbs + .m3u open as ONE album named Pocket Tides with the song titles; captures loop and match", async () => {
  const {gbs, m3u, songs} = buildGbs();
  C.__loaded = [{name: "pocket-tides.gbs", bytes: gbs}, {name: "pocket-tides.m3u", bytes: enc(m3u)}];
  C.__albums = await app.run(`(async () => importAlbums(await importTagged(__loaded)))()`);
  assert.deepEqual(val(`__albums.map(a => [a.kind, a.label, a.titles])`), [["gbs", "Pocket Tides", GB_ALBUM.titles]]);
  C.__gbs = parseGBS(gbs.buffer);
  for (let i = 0; i < songs.length; i++) { // at the import's playlist-sized length
    const secs = Math.ceil(songs[i].cutSec * 2.5 + 4);
    const cap = await app.run(`captureChipTrack('gbs', __MG, __gbs, ${i + 1}, ${secs}, null)`);
    assert.ok(cap && cap.looped, "song " + (i + 1) + " loop found");
    assert.ok(Math.abs(cap.secs - leadIn(songs[i], 70224 / 4194304)) < 1.5, "intro + one pass kept: " + cap.secs + " vs " + songs[i].cutSec);
    loopAtMarker(cap, songs[i], 70224 / 4194304, GB_ALBUM.titles[i]);
    const r = compareCapture(cap.bytes, cap.bpm, songs[i], 70224 / 4194304);
    assert.ok(r.hit / r.want >= 0.97 && Math.abs(r.got - r.want) <= r.want * 0.03, "song " + (i + 1) + ": " + JSON.stringify(r));
  }
});

test("Lantern Keep in the app: .nsf + .m3u, and the .nsfe alone, each open as ONE album with the song titles; captures loop and match", async () => {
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
  for (let i = 0; i < songs.length; i++) {
    const secs = Math.ceil(songs[i].cutSec * 2.5 + 4);
    const cap = await app.run(`captureChipTrack('nsf', __MN, __nsf, ${i + 1}, ${secs}, null)`);
    assert.ok(cap && cap.looped, "song " + (i + 1) + " loop found");
    assert.ok(Math.abs(cap.secs - leadIn(songs[i], NES_SPEED_US / 1e6)) < 1.5, "intro + one pass kept: " + cap.secs + " vs " + songs[i].cutSec);
    loopAtMarker(cap, songs[i], NES_SPEED_US / 1e6, NES_ALBUM.titles[i]);
    const r = compareCapture(cap.bytes, cap.bpm, songs[i], NES_SPEED_US / 1e6);
    assert.ok(r.hit / r.want >= 0.97 && Math.abs(r.got - r.want) <= r.want * 0.03, "song " + (i + 1) + ": " + JSON.stringify(r));
  }
});

// ---- SNES: one tagged .spc per piece, all eight voices, no thinning
test("Glass Meridian (SNES): one tagged SPC per song, every pitched note on its voice, drums on the noise voice, roots read exactly, no real names", async () => {
  const {files} = buildSpcAlbum();
  files.forEach((f, i) => {
    const p = parseSPC(f.bytes.buffer);
    assert.deepEqual([p.tags.title, p.tags.game, p.tags.artist, p.tags.dumper, p.tags.comment, p.tags.seconds],
      [SPC_ALBUM.titles[i], "Glass Meridian", "Night Roll", "Night Roll", "2026 Night Roll", f.seconds]);
    assert.ok(f.seconds + 1 <= f.song.cutSec, "the tagged length (+ the importer's 1 s) stays inside one pass");
    const song = loadSong(SPC_ALBUM.songs[i].id);
    const source = song.tracks.reduce((n, t) => n + (t.role === "drums" ? drumLine(cutNotes(t.notes, song.cutSec), song.loopSec).line.length : cutNotes(t.notes, song.cutSec, song.loopSec).length), 0);
    assert.equal(f.song.notes.length, source, "every pitched note before the cut, none thinned; one hit per drum onset");
    assert.equal(f.song.stolen, 0, "eight voices were enough");
    const r = spcReconstruct(runSPC(p, 2 * f.song.cutSec + 1));
    assert.deepEqual(r.warnings, []);
    assert.ok(r.instruments.every(x => x.root.confidence === "high"), "roots: " + r.instruments.map(x => x.root.rootHz));
    const {loopTicks: L, loopTick: LS} = f.song;
    assert.equal(LS, Math.round(song.loopSec / SPC_TICK_SEC), f.name + ": the loop point is his marker (bar " + song.loopTo.join(".") + ")");
    for (const pass of [0, 1]) { // the second pass starts at his loop marker
      const want = pass ? f.song.notes.filter(n => n.s >= LS) : f.song.notes;
      const off = pass * (L - LS);
      const from = pass * L, to = L + pass * (L - LS);
      const got = r.events.filter(e => e.startFrame >= from - 1 && e.startFrame < to - 1);
      assert.equal(got.length, want.length, f.name + " pass " + pass);
      for (const n of want) {
        // a key-on in the file's very first tick reads 2 ticks (4 ms) late: the emulator's start-up, first pass only
        const slack = pass === 0 && n.s === 0 ? 2 : 1;
        const g = got.find(e => e.voice === n.voice && Math.abs(e.startFrame - (n.s + off)) <= slack);
        assert.ok(g && g.midi === n.midi && Math.abs(g.endFrame - (n.e + off)) <= 3, f.name + " " + JSON.stringify(n) + " got " + JSON.stringify(g && [g.startFrame, g.endFrame, g.midi]));
      }
    }
  });
});

test("Glass Meridian: the S-DSP renderer makes sound on the voices it uses", async () => {
  const {files} = buildSpcAlbum();
  const f = files[0];
  const a = await spcRender(runSPC(parseSPC(f.bytes.buffer), 10), {sampleRate: 22050});
  const used = [...new Set(f.song.notes.filter(n => n.s < 4000).map(n => n.voice))];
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
  assert.deepEqual(val(`__albums.map(a => [a.kind, a.label, a.count, a.titles])`), [["spc", "Glass Meridian", SPC_ALBUM.songs.length, SPC_ALBUM.titles]]);
  const f = files[0];
  C.__spc = parseSPC(f.bytes.buffer);
  const secs = Math.ceil(f.seconds + 1); // the import's tagged length
  const cap = await app.run(`captureChipTrack('spc', __MS, __spc, 1, ${secs}, null)`);
  const r = compareCapture(cap.bytes, cap.bpm, {notes: f.song.notes, until: secs / SPC_TICK_SEC}, SPC_TICK_SEC);
  assert.ok(r.hit / r.want >= 0.97 && Math.abs(r.got - r.want) <= r.want * 0.03, JSON.stringify(r));
});

test("Glass Meridian: each track's lead is its source song's melody over the first bars", () => {
  const {files} = buildSpcAlbum();
  files.forEach((f, i) => {
    const want = sourceLead(SPC_ALBUM.songs[i].id);
    const r = spcReconstruct(runSPC(parseSPC(f.bytes.buffer), want.until + 1));
    const leadVoices = new Set(f.song.notes.filter(n => n.inst === 0).map(n => n.voice));
    const ev = r.events.filter(e => leadVoices.has(e.voice) && e.noiseClock === undefined && e.srcn === 0);
    assert.deepEqual(capturedSeq(ev, want.until, SPC_TICK_SEC), want.pitches, f.name);
  });
});
