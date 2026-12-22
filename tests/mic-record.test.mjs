// tests/mic-record.test.mjs — record the microphone onto an audio track (src/input/mic.js, story night-roll#61,
// docs/plans/2026-12-21-mic-record.md). The vm has no microphone and no worklet: S.micTest (no node) opens a take with
// given latencies and the test feeds the capture's blocks through micOnBlock itself, stamped with context frames, as
// the worklet would. The alignment maths, the import path (undo, names, the song a take belongs to) and the guards
// run for real; the browser end (getUserMedia, the worklet, decode) is tests/e2e/mic-record.spec.mjs.
import test from "node:test";
import assert from "node:assert/strict";
import { createApp } from "./harness.mjs";

const app = await createApp();
const run = (code) => app.run(code);
const val = (code) => JSON.parse(run(`JSON.stringify(${code})`));
const KEY = "albums/compositions/nightroll/mic-test.mid";
const SR = 44100; // the harness's fake AudioContext rate

// an editable composition at 120 bpm 4/4 (a bar = 1920 ticks = 2 s), a note track and an audio track with one piece
function installMicSong() {
  run(`
    if (micTake) micAbort("");
    if (playing || recording) stop();
    songKey = ${JSON.stringify(KEY)};
    localStorage.setItem(draftStoreKey(songKey), "{}");
    song = {ppq: 480, timesig: [4, 4], tempos: [{tick: 0, usq: 500000, sec: 0}],
      tracks: [{name: "pulse1", notes: [{t: 0, d: 480, p: 60, v: 80}, {t: 7 * 1920, d: 480, p: 62, v: 80}]}, {name: "gtr", notes: []}]};
    song.rawNotes = null; chopS = 0; editUndo = []; editRedo = []; rollnotes = []; declaredTs = null; keyRegions = [];
    previewSf = null; rangeSel = null; playCursor = 0; playRate = 1; micTest = {inLat: 0, outLat: 0}; micTake = null;
    trackState = song.tracks.map(() => ({muted: false, solo: false}));
    finalizeNotes(); computeSongEnd();
    writeClips(1, [{file: "old.wav", at: 0, offset: 0, len: null}]);
    editUndo = []; editRedo = []; selTrack = 1;
    met.countIn = false;
    globalThis.__imports = []; globalThis.__infos = [];
    if (!globalThis.__realInfo) { globalThis.__realInfo = setInfoImpl; setInfoImpl = (m, ...a) => { __infos.push(String(m)); return __realInfo(m, ...a); }; }
    if (!globalThis.__realImport) globalThis.__realImport = importAudioFiles;
    importAudioFiles = (items, opts) => { __imports.push({items, opts}); return __realImport(items, opts); };
  `);
}
// fake timers: a real play() waits on them (resumeAudio's clock probe, the voice waits)
async function pump(cond, max = 3000) {
  for (let i = 0; i < max; i++) {
    if (cond()) return true;
    await new Promise(r => setImmediate(r));
    app.tick(20);
  }
  return cond();
}
const started = () => val(`!!(micTake && micTake.started)`);
const settledTake = () => val(`!micTake`);
// blocks of 2048 frames from context frame f0 for `sec` seconds; unit impulses at the given frames, silence elsewhere
function feed(f0, sec, impulses = []) {
  run(`(() => { const t = micTake, n = Math.round(${sec} * ${SR}), hits = new Set(${JSON.stringify(impulses)});
    for (let f = ${f0}; f < ${f0} + n; f += 2048) { const d = new Float32Array(Math.min(2048, ${f0} + n - f));
      for (let i = 0; i < d.length; i++) if (hits.has(f + i)) d[i] = 1;
      micOnBlock(t, {frame: f, data: d}); } })()`);
}
// the 16-bit WAV the last take was imported as → the frame indexes of its impulses
function lastTakeHits() {
  return val(`(() => { const b = __imports[__imports.length - 1].items[0].bytes, v = new DataView(b.buffer, b.byteOffset);
    const out = []; for (let i = 44; i + 1 < b.length; i += 2) if (v.getInt16(i, true) > 16000) out.push((i - 44) / 2); return out; })()`);
}

test("mic: micAlign cuts to playT0 + out + in + trim (48 kHz and 44.1 kHz, within half a sample)", () => {
  for (const sr of [48000, 44100]) {
    for (const [frame0, playT0, lat] of [[1000, 2.0, 0.05], [12345, 3.0871, 0.0123], [0, 0.5, 0], [96000, 4.11, 0.212]]) {
      const r = val(`micAlign({frame0: ${frame0}, sr: ${sr}, playT0: ${playT0}, lat: ${lat}, fromSec: 1, atSec: 1})`);
      assert.equal(r.pad, 0);
      const t = (frame0 + r.skip) / sr; // the context time of the first kept sample
      assert.ok(Math.abs(t - (playT0 + lat)) <= 0.5 / sr + 1e-12, `sr ${sr}: ${t} vs ${playT0 + lat}`);
    }
  }
  const L = val(`micLatency(0.03, 0.02, "10")`);
  assert.deepEqual([L.out, L.in, L.trim], [0.03, 0.02, 10]);
  assert.ok(Math.abs(L.lat - 0.06) < 1e-12);
});

test("mic: micAlign with a late capture start moves the anchor, keeps the audio", () => {
  const sr = 48000; // the capture's first sample arrived 0.1 s after the sample that belongs at fromSec
  const r = val(`micAlign({frame0: ${Math.round(2.15 * sr)}, sr: ${sr}, playT0: 2.0, lat: 0.05, fromSec: 4, atSec: 3.99})`);
  assert.equal(r.skip, 0, "nothing dropped");
  assert.equal(r.pad, Math.round(0.01 * sr) + Math.round(0.1 * sr), "the grid gap plus the late start in silence");
  const cut = val(`Array.from(micCut({frame0: 0, data: new Float32Array([1, 2, 3])}, {skip: 0, pad: 2}))`);
  assert.deepEqual(cut, [0, 0, 1, 2, 3]);
});

test("mic: micLatency ignores missing, negative, NaN and > 1 s figures; clamps the trim pref", () => {
  for (const bad of ["undefined", "-0.01", "NaN", "1.5", "Infinity", "null"])
    assert.equal(val(`micLatency(0.02, ${bad}, null).in`), 0, bad);
  assert.equal(val(`micLatency(-1, 0.01, null).out`), 0);
  assert.equal(val(`micTrimMs("500")`), 200);
  assert.equal(val(`micTrimMs("-999")`), -200);
  assert.equal(val(`micTrimMs("abc")`), 0);
  assert.equal(val(`micTrimMs("")`), 0);
  assert.equal(val(`micTrimMs(null)`), 0);
  assert.equal(val(`micTrimMs("12.6")`), 13);
});

test("mic: micBlocksJoin fills a gap between blocks with silence and keeps frame order", () => {
  const j = val(`(() => { const j = micBlocksJoin([{frame: 110, data: new Float32Array([5, 6])}, {frame: 100, data: new Float32Array([1, 2, 3])}]);
    return {frame0: j.frame0, data: Array.from(j.data)}; })()`);
  assert.deepEqual(j, {frame0: 100, data: [1, 2, 3, 0, 0, 0, 0, 0, 0, 0, 5, 6]});
  assert.deepEqual(val(`micBlocksJoin([]).data.length`), 0);
});

test("mic: a take is refused at a speed other than 100% and on a locked song", () => {
  installMicSong();
  run(`playRate = 0.5; micRecordTap(1);`);
  assert.equal(val(`micTake`), null);
  assert.match(val(`__infos.join("\\n")`), /set the speed to 100% to record audio/);
  run(`playRate = 1; songKey = "midi/locked.mid"; micRecordTap(1);`);
  assert.equal(val(`micTake`), null);
  assert.match(val(`__infos.join("\\n")`), /recording works on your own songs/);
  installMicSong();
});

test("mic: ● on an audio track starts a mic take, on a note track still records MIDI; count-in on pushes playT0 one bar and the take is kept from playT0 + lat", async () => {
  installMicSong();
  run(`met.countIn = true; micTest = {inLat: 0.02, outLat: 0}; playCursor = 1920;`); // ● from bar 2
  app.dispatch("recbtn", {type: "click"});
  assert.ok(await pump(started), "the take started");
  assert.equal(val(`recording && playing`), true);
  assert.equal(val(`document.getElementById("recbtn").classList.contains("rec")`), true);
  assert.equal(val(`instOpen`), false, "a mic take never opens the Instrument panel");
  const t = val(`({playT0: micTake.playT0, now: audio.currentTime, lat: micTake.lat, at: micTake.at, from: micTake.fromSec})`);
  assert.ok(t.playT0 - t.now > 1.9, "the count-in bar (2 s) pushed playT0 out: " + (t.playT0 - t.now));
  assert.equal(t.at, 1920, "anchored on bar 2");
  assert.equal(t.from, 2);
  assert.ok(Math.abs(t.lat - (val(`outputLatencySec()`) + 0.02)) < 1e-9);
  // the capture: from 1 s before playT0 to 3 s after it; the impulse at playT0 + lat is the first kept sample
  const f0 = Math.round((t.playT0 - 1) * SR), hit = Math.round((t.playT0 + t.lat) * SR), early = Math.round((t.playT0 - 0.5) * SR);
  feed(f0, 4, [early, hit, hit + SR]);
  run(`globalThis.__take = micTake;`);
  app.dispatch("recbtn", {type: "click"}); // ● again: stop, commit
  assert.ok(await pump(settledTake), "stored");
  assert.equal(val(`recording || playing`), false);
  assert.deepEqual(lastTakeHits(), [0, SR], "the count-in bleed before playT0 + lat is cut; the take starts on its beat");
  assert.equal(val(`song.tracks[1].clips.length`), 2);
  assert.equal(val(`song.tracks[1].clips.find(c => c.file !== "old.wav").at`), 1920);
  // a note track: ● still records MIDI (no mic take)
  run(`selTrack = 0; met.countIn = false;`);
  app.dispatch("recbtn", {type: "click"});
  assert.ok(await pump(() => val(`playing`)));
  assert.equal(val(`recording && !micTake`), true, "MIDI record, not the microphone");
  run(`inputNoteOn("k60", 60, 90); inputNoteOff("k60");`);
  run(`stop();`);
  assert.equal(val(`song.tracks[0].notes.length`), 3, "the key went in as a note");
});

test("mic: a take onto a selected audio track is one undo step", async () => {
  installMicSong();
  run(`micRecordTap(1);`);
  assert.ok(await pump(started));
  const t = val(`({playT0: micTake.playT0})`);
  feed(Math.round(t.playT0 * SR), 1, []);
  const undo0 = val(`editUndo.length`);
  run(`stop();`);
  assert.ok(await pump(settledTake));
  assert.equal(val(`song.tracks[1].clips.length`), 2);
  assert.equal(val(`editUndo.length`), undo0 + 1, "one step");
  assert.equal(val(`editUndo[editUndo.length - 1].kind`), "anno");
  run(`editUndoPop();`);
  assert.equal(val(`song.tracks[1].clips.length`), 1, "one undo removes the take");
  assert.equal(val(`song.tracks[1].clips[0].file`), "old.wav");
});

test("mic: an off-grid start anchors on the 16th before it and pads the difference with silence", async () => {
  installMicSong();
  run(`playCursor = 1920 + 137;`); // 16th = 120 ticks: the cursor is 17 ticks past bar 2 beat 1 e
  run(`micRecordTap(1);`);
  assert.ok(await pump(started));
  const t = val(`({playT0: micTake.playT0, lat: micTake.lat, at: micTake.at, from: micTake.fromSec})`);
  assert.equal(t.at, 1920 + 120, "the 16th at or before the cursor");
  assert.equal(val(`anchorFloorTick(${1920 + 137})`), 2040);
  assert.equal(val(`anchorFloorTick(2040)`), 2040, "a grid tick is its own anchor");
  const hit = Math.round((t.playT0 + t.lat) * SR);
  feed(Math.round(t.playT0 * SR) - 4096, 1, [hit]);
  run(`stop();`);
  assert.ok(await pump(settledTake));
  const pad = Math.round((t.from - val(`tickToSec(song, 2040)`)) * SR);
  assert.ok(pad > 700 && pad < 800, "17 ticks at 120 bpm ≈ 17.7 ms: " + pad);
  assert.deepEqual(lastTakeHits(), [pad], "the sample that belongs at the cursor sits pad samples into the file");
  assert.equal(val(`song.tracks[1].clips.find(c => c.file !== "old.wav").at`), 2040, "writeClips kept exactly that tick");
});

test("mic: with a ruler cycle set the take is anchored at the cycle's top, not the cursor", async () => {
  installMicSong();
  run(`rangeSel = {a: 1920, b: 3 * 1920, cycle: true}; playCursor = 2 * 1920 + 137;`);
  run(`micRecordTap(1);`);
  assert.ok(await pump(started));
  assert.equal(val(`micTake.fromSec`), 2, "play() moved the start to the cycle's top");
  assert.equal(val(`micTake.at`), 1920);
  run(`micAbort(""); rangeSel = null;`);
});

test("mic: record, undo, record again gives a new file name; the second clip is not the first one's buffer", async () => {
  installMicSong();
  run(`globalThis.__RealDate = Date; Date = class extends __RealDate { constructor(...a) { if (a.length) super(...a); else super(2026, 11, 21, 10, 15, 0); } };`);
  try {
    const one = async () => {
      run(`micRecordTap(1);`);
      assert.ok(await pump(started));
      feed(Math.round(val(`micTake.playT0`) * SR), 1, []);
      run(`stop();`);
      assert.ok(await pump(settledTake));
      return val(`song.tracks[1].clips.find(c => c.file !== "old.wav").file`);
    };
    const a = await one();
    assert.equal(a, "take-20261221-101500.wav");
    run(`audioBufCache.set(${JSON.stringify(KEY)} + "|" + ${JSON.stringify(a)}, {buffer: null, peaks: null, dur: 1, status: "ready", where: "folder"});`); // decoded, then saved
    run(`editUndoPop();`);
    assert.equal(val(`song.tracks[1].clips.length`), 1);
    const b = await one();
    assert.notEqual(b, a, "a name whose buffer is still cached is taken");
  } finally { run(`Date = __RealDate;`); }
});

test("mic: a second ● while the mic is opening cancels; keys played during a take add no notes", async () => {
  installMicSong();
  run(`globalThis.__p = micRecordTap(1);`);
  assert.equal(val(`!!(micTake && micTake.opening)`), true, "opening");
  app.dispatch("recbtn", {type: "click"}); // R or ● again
  assert.equal(val(`micTake`), null, "cancelled at once");
  run(`globalThis.__pDone = false; __p.then(() => { __pDone = true; });`);
  assert.ok(await pump(() => val(`__pDone`)));
  await pump(() => false, 60);
  assert.equal(val(`recording || playing`), false, "nothing started under it");
  assert.match(val(`__infos.join("\\n")`), /cancelled/);
  // keys during a take
  run(`micRecordTap(1);`);
  assert.ok(await pump(started));
  const n0 = val(`song.tracks[1].notes.length`), n1 = val(`song.tracks[0].notes.length`);
  run(`inputNoteOn("k64", 64, 90); inputNoteOff("k64");`);
  assert.equal(val(`song.tracks[1].notes.length`), n0, "no notes onto the audio track");
  assert.equal(val(`song.tracks[0].notes.length`), n1);
  assert.equal(val(`recTake.length`), 0);
  feed(Math.round(val(`micTake.playT0`) * SR), 0.5, []);
  run(`stop(); globalThis.__saving = micTake && micTake.saving;`);
  assert.equal(val(`__saving`), true, "the take is being stored");
  run(`micRecordTap(1);`); // ● while it is stored: refused, the take in flight untouched
  assert.match(val(`__infos.join("\\n")`), /still saving the last take/);
  assert.ok(await pump(settledTake));
  assert.equal(val(`song.tracks[1].clips.length`), 2);
});

test("mic: a take whose song changed before commit is added to neither song", async () => {
  installMicSong();
  run(`micRecordTap(1);`);
  assert.ok(await pump(started));
  feed(Math.round(val(`micTake.playT0`) * SR), 1, []);
  run(`globalThis.__first = song;
       songKey = "albums/compositions/nightroll/mic-other.mid"; localStorage.setItem(draftStoreKey(songKey), "{}");
       song = {ppq: 480, timesig: [4, 4], tempos: [{tick: 0, usq: 500000, sec: 0}], tracks: [{name: "a", notes: []}]};
       trackState = [{muted: false, solo: false}]; rollnotes = []; finalizeNotes(); computeSongEnd(); stop();`);
  assert.ok(await pump(settledTake));
  assert.equal(val(`song.tracks.some(t => t.kind === "audio")`), false, "the song open now got nothing");
  assert.equal(val(`__first.tracks[1].clips.length`), 1, "and the take's own song got nothing either");
  assert.match(val(`__infos.join("\\n")`), /the song changed before the take was stored — nothing was added/);
  run(`localStorage.removeItem(draftStoreKey("albums/compositions/nightroll/mic-other.mid"));`);
  installMicSong();
});

test("mic: ＋∿ → Record with the microphone makes a new track mic 1 at commit, shows Tracks, and undo names the take", async () => {
  installMicSong();
  run(`setViewMode("roll"); selTrack = 0; micRecordTap(null);`);
  assert.ok(await pump(started));
  feed(Math.round(val(`micTake.playT0`) * SR), 1, []);
  const n = val(`song.tracks.length`);
  run(`stop();`);
  assert.ok(await pump(settledTake));
  assert.equal(val(`song.tracks.length`), n + 1);
  assert.equal(val(`song.tracks[song.tracks.length - 1].name`), "mic 1");
  assert.equal(val(`song.tracks[song.tracks.length - 1].kind`), "audio");
  assert.equal(val(`autoAlignFiles.size`), 0, "no lead-in trim on a take");
  assert.equal(val(`viewMode`), "tracks", "a new track's take shows in Tracks view");
  assert.match(val(`__infos.join("\\n")`), /added a take on a new track, mic 1, at bar 1/);
  assert.equal(val(`micNextTrackName()`), "mic 2");
  run(`editUndoPop();`);
  assert.equal(val(`song.tracks.length`), n, "one undo removes the new track");
  assert.match(val(`__infos[__infos.length - 1]`), /^undid: the take on mic 1 \(a new track\)$/);
  run(`editRedoPop();`);
  assert.match(val(`__infos[__infos.length - 1]`), /^redid: the take on mic 1 \(a new track\)$/);
  run(`setViewMode("roll");`);
});

test("mic: status words — the count-in counts down, the take says how to finish, the reason names a new track", () => {
  installMicSong();
  const t = `({ti: 1, beatSec: 0.5, counted: true})`;
  assert.match(val(`micTickText({ti: 1, beatSec: 0.5, counted: false}, -0.1, false)`), /^recording the microphone onto gtr · 0:00/, "play()'s start lead is no count-in");
  assert.equal(val(`micTickText(${t}, -1.9, false)`), "recording in 4… onto gtr · tap Stop or record to cancel");
  assert.equal(val(`micTickText(${t}, -0.2, false)`), "recording in 1… onto gtr · tap Stop or record to cancel");
  assert.equal(val(`micTickText(${t}, 3.2, true)`), "recording the microphone onto gtr · 0:03 · tap Stop or record to finish · no sound is reaching the microphone");
  assert.match(val(`micTickText({ti: null, beatSec: 0.5}, 0, false)`), /onto a new track/);
  assert.match(val(`micReasonText(null)`), /onto a new audio track\./);
  assert.match(val(`micReasonText(1)`), /onto this track\./);
  assert.match(val(`micBlockedText("app")`), /Settings app › Night Roll and/);
  assert.match(val(`micBlockedText("app", "NR Web Dev")`), /Open the Settings app › NR Web Dev and turn Microphone on/);
  assert.match(val(`micBlockedText("browser")`), /site settings/);
  assert.doesNotMatch(val(`micBlockedText("browser")`), /iPad|tap Record/);
  assert.match(val(`micBlockedText("ios")`), /Safari/);
  run(`song.tracks[1].clips[0].dur = 4; setClipDir(1, 0, {at: 480});`);
  assert.match(val(`__infos[__infos.length - 1]`), /gtr · old\.wav .*starts bar 1 beat 2 .*— moved; one undo puts it back/);
  run(`editUndoPop();`);
  assert.equal(val(`__infos[__infos.length - 1]`), "undid: moved a piece of gtr");
  assert.equal(val(`micChipHint(1)`).includes("● records the microphone here"), true);
  assert.equal(val(`micChipHint(0)`), "", "a MIDI track: no mic words");
});

test("mic: a stale Replace file… target never swallows a take (set before the tap, or during it)", async () => {
  for (const when of ["before", "during"]) {
    installMicSong();
    if (when === "before") run(`audioReplaceTi = 1;`);
    run(`selTrack = 0; micRecordTap(null);`);
    assert.ok(await pump(started));
    if (when === "during") run(`audioReplaceTi = 1;`);
    feed(Math.round(val(`micTake.playT0`) * SR), 1, []);
    const n = val(`song.tracks.length`);
    run(`stop();`);
    assert.ok(await pump(settledTake));
    assert.equal(val(`song.tracks.length`), n + 1, when + ": a new take track");
    assert.equal(val(`song.tracks[1].clips[0].file`), "old.wav", when + ": track 1's file is untouched");
    run(`audioReplaceTi = null;`);
  }
});

test("mic: dictation (S.micRec) and a take (S.micTake) never share state; ● reads Stop recording while the take runs", async () => {
  installMicSong();
  run(`micRec = {stop() {}, onend: null, onerror: null, onresult: null}; micBtn = null;`); // a dictation running
  run(`micRecordTap(1);`);
  assert.ok(await pump(started), "dictation does not make the take busy");
  assert.equal(val(`document.getElementById("recbtn").getAttribute("aria-label")`), "Stop recording");
  run(`micStop(true);`); // dictation stops mid-take
  assert.equal(val(`!!(micTake && micTake.started && micTake.stream !== undefined)`), true, "the take survives dictation's stop");
  feed(Math.round(val(`micTake.playT0`) * SR), 1, []);
  run(`stop();`);
  assert.ok(await pump(settledTake));
  assert.equal(val(`song.tracks[1].clips.length`), 2, "the take landed");
  assert.notEqual(val(`document.getElementById("recbtn").getAttribute("aria-label")`), "Stop recording");
});

test("mic: a take shorter than 0.2 s adds nothing and says so", async () => {
  installMicSong();
  run(`micRecordTap(1);`);
  assert.ok(await pump(started));
  feed(Math.round(val(`micTake.playT0 + micTake.lat`) * SR), 0.1, []);
  run(`stop();`);
  assert.ok(await pump(settledTake));
  assert.equal(val(`song.tracks[1].clips.length`), 1);
  assert.match(val(`__infos.join("\\n")`), /too short/);
});

test("act: record_audio readies a take on an audio track (never starts it), refuses a note track, and stop ends a running take", async () => {
  installMicSong();
  run(`selTrack = 0;`);
  const r1 = await run(`askAct({do: [{action: "record_audio", track: "gtr"}]})`);
  assert.match(String(r1), /ready: gtr is selected — tap ● to start/);
  assert.equal(val(`selTrack`), 1);
  assert.equal(val(`micTake === null && !recording && !playing`), true, "nothing started: the take waits for his tap");
  await assert.rejects(run(`askAct({do: [{action: "record_audio", track: "pulse1"}]})`), /pulse1 is a note track/);
  run(`playRate = 0.5;`);
  await assert.rejects(run(`askAct({do: [{action: "record_audio"}]})`), /set the speed to 100%/);
  run(`playRate = 1; micRecordTap(1);`);
  assert.ok(await pump(started));
  feed(Math.round(val(`micTake.playT0`) * SR), 1, []);
  const r2 = await run(`askAct({do: [{action: "record_audio", stop: true}]})`);
  assert.match(String(r2), /stopped — the take is being stored on gtr at bar 1/);
  assert.ok(await pump(settledTake));
  assert.equal(val(`song.tracks[1].clips.length`), 2);
  await assert.rejects(run(`askAct({do: [{action: "record_audio", stop: true}]})`), /no microphone take is running/);
});

test("mic: iPad app web view — the input delay comes from the shell when the track gives none; a refusal names the app", async () => {
  // the track's own figure wins; the shell is asked only in the app; an older shell (no inSec) or a failed call is 0
  const ask = r => `() => Promise.resolve(${JSON.stringify(r)})`;
  assert.equal(await run(`micInputLatency(0.004, true, ${ask({sec: 0.03, inSec: 0.012})})`), 0.004);
  assert.equal(await run(`micInputLatency(undefined, true, ${ask({sec: 0.03, inSec: 0.012})})`), 0.012);
  assert.equal(await run(`micInputLatency(undefined, false, ${ask({sec: 0.03, inSec: 0.012})})`), 0);
  assert.equal(await run(`micInputLatency(undefined, true, ${ask({sec: 0.03})})`), 0);
  assert.equal(await run(`micInputLatency(NaN, true, ${ask({inSec: 3})})`), 0);
  assert.equal(await run(`micInputLatency(undefined, true, () => Promise.reject(new Error("no plugin")))`), 0);
  // the shell's Capacitor, as the page sees it: App.getInfo names the app; the notice is in-app (appConfirm), never native
  run(`globalThis.__calls = []; globalThis.__notes = [];
    window.Capacitor = {isNativePlatform: () => true, nativePromise: (p, m) => { __calls.push(p + "." + m);
      return p === "App" ? Promise.resolve({name: "NR Web Dev"}) : Promise.reject(new Error("no " + p)); }};
    globalThis.__realNotice = micNotice; micNotice = (t, b) => { __notes.push([t, b]); return Promise.resolve(true); };`);
  try {
    assert.equal(val(`micDevice()`), "app");
    await run(`micRefused("blocked")`);
    assert.deepEqual(val(`__calls`), ["App.getInfo"]);
    assert.equal(val(`__notes[0][0]`), "Microphone blocked");
    assert.match(val(`__notes[0][1]`), /Open the Settings app › NR Web Dev and turn Microphone on/);
    run(`window.Capacitor.nativePromise = () => Promise.reject(new Error("old shell")); __notes = [];`);
    await run(`micRefused("blocked")`);
    assert.match(val(`__notes[0][1]`), /Settings app › Night Roll and turn Microphone on/, "no name from the shell: the store name");
  } finally {
    run(`delete window.Capacitor; micNotice = __realNotice;`);
  }
});
