// Stems export (night-roll#60, docs/plans/2026-12-24-stems-export.md), the vm half: which files and what names, the
// gain curve's arithmetic, a run's files on the iPad's path, cancel, an edit mid-run, the zip taken in pieces, the
// sheet and the Ask action. The sound is measured in tests/e2e/stems.spec.mjs. Songs are made here, never one of his.
import test from "node:test";
import assert from "node:assert/strict";
import { createApp } from "./harness.mjs";

const app = await createApp();
const run = c => app.run(c);
// the harness clock is a fake one: move it along until the promise settles
async function settle(p) {
  let done = false; const end = Promise.resolve(p).finally(() => { done = true; }); end.catch(() => {});
  for (let i = 0; i < 4000 && !done; i++) { app.tick(50); await new Promise(r => setImmediate(r)); }
  assert.ok(done, "settled"); return end;
}
const val = c => JSON.parse(run(`JSON.stringify(${c})`));
function installSong(names = ["lead", "bass/low", "drums", "empty"]) {
  run(`
    S.song = {ppq: 480, timesig: [4, 4], tempos: [{tick: 0, usq: 500000, sec: 0}],
      tracks: ${JSON.stringify(names)}.map((name, i) => ({name, voice: "square", notes: name === "empty" ? [] : [{t: 0, d: 480, p: 60 + i, v: 100}]}))};
    S.song.rawNotes = null; S.songKey = "albums/compositions/nightroll/stems-scratch.mid";
    localStorage.setItem("ff1roll-draft-" + S.songKey, "{}");
    S.trackState = S.song.tracks.map(() => ({muted: false, solo: false, hidden: false}));
    S.rollnotes = []; S.playRate = 1; computeSongEnd(); S.stemsOut = null; S.exporting = false; S.audioSheet = null;`);
}
// the iPad's path: Filesystem + Share stand-ins. __fs: calls; __files: name → bytes written
const native = () => run(`globalThis.__fs = []; globalThis.__files = {};
  window.Capacitor = {isNativePlatform: () => true, Plugins: {}, nativePromise: async (plugin, method, a) => {
    __fs.push([plugin, method, a.path || null]);
    if (method === "writeFile") { __files[a.path] = atob(a.data); return {uri: "file:///cache/" + a.path}; }
    if (method === "appendFile") { __files[a.path] += atob(a.data); return {}; }
    if (method === "deleteFile") { delete __files[a.path]; return {}; }
    if (method === "readdir") return {files: []};
    if (method === "share") globalThis.__shared = a.files;
    return {};
  }}; globalThis.__shared = null;`);
const web = () => run(`delete window.Capacitor; delete globalThis.__fs; delete globalThis.__files; delete globalThis.__shared; S.stemsOut = null; S.exporting = false; S.audioSheet = null;`);
const zipNames = name => val(`(() => { const s = __files[${JSON.stringify(name)}], out = []; let at = -1; while ((at = s.indexOf("PK\\x01\\x02", at + 1)) >= 0) out.push(s.slice(at + 46, at + 46 + s.charCodeAt(at + 28))); return out; })()`);

test("stemList: numbered by track, names safe for files; muted, hidden and not-soloed say why; an empty track is not listed", () => {
  installSong();
  assert.deepEqual(val(`stemList().map(s => [s.file, s.why])`), [["01 lead.wav", null], ["02 bass-low.wav", null], ["03 drums.wav", null]]);
  run(`S.trackState[0].muted = true; S.trackState[1].hidden = true;`);
  assert.deepEqual(val(`stemList().map(s => s.why)`), ["muted", "hidden", null]);
  run(`S.trackState[0].muted = false; S.trackState[2].solo = true;`);
  assert.deepEqual(val(`stemList().map(s => s.why)`), ["not soloed", "not soloed", null]);
  assert.deepEqual(val(`["a\\u0000b", "x. ", "", null, "50% <b>"].map(stemSafeName)`), ["a-b", "x", "track", "track", "50- -b-"]);
});

test("stemList on a console recording: one per voice; the sample channel with no track of its own gets a file beside its host's", () => {
  installSong(["pulse1", "noise"]);
  run(`S.song.tracks.forEach(t => { t.voice = "auto"; }); globalThis.__chip = {key: chip.key, buffers: chip.buffers};
    const b = () => ({numberOfChannels: 1, length: 10, duration: 1, getChannelData: () => new Float32Array(10)});
    chip.key = S.songKey; chip.buffers = {pulse1: b(), noise: b(), dpcm: b()};`.replace("const b", "globalThis.b"));
  try {
    assert.equal(run(`chipActive()`), true);
    assert.deepEqual(val(`stemList().map(s => [s.file, s.ti, s.part || null])`),
      [["01 pulse1.wav", 0, null], ["02 noise.wav", 1, {skip: ["dpcm"]}], ["02 dpcm.wav", 1, {only: "dpcm"}]]);
    run(`S.song.tracks[1].voice = "square";`); // his own voice on the host: the console plays neither
    assert.deepEqual(val(`stemList().map(s => s.file)`), ["01 pulse1.wav", "02 noise.wav"]);
  } finally { run(`Object.assign(chip, __chip); delete globalThis.__chip; delete globalThis.b;`); }
});

test("stemGainCurve and stemWav: the stems times the curve add up to what the master put out, delayed, clipped and near silence", () => {
  run(`globalThis.__r = (() => {
    const N = 4000, D = 7, a = [new Float32Array(N), new Float32Array(N)], b = [new Float32Array(N), new Float32Array(N)];
    for (let n = 0; n < N; n++) for (let c = 0; c < 2; c++) { a[c][n] = 0.7 * Math.sin(n / 9 + c); b[c][n] = n > 3000 ? 0 : 0.6 * Math.sin(n / 23) * (c ? 0.4 : 1); }
    const pre = [0, 1].map(c => a[c].map((x, i) => i > 3500 ? 0 : x + b[c][i]));
    for (let c = 0; c < 2; c++) a[c].fill(0, 3501);
    const post = pre.map(p => p.map((_, n) => n < D ? 0 : p[n - D] * (1.05 - 0.2 * Math.sin(n / 400)))); // over 1 in places: the file cuts it
    const curve = stemGainCurve(post, pre, D, 1.05);
    const read = w => { const v = new DataView(w.buffer), f = v.getUint16(20, true) === 3, at = f ? 58 : 44; return (i, c) => f ? v.getFloat32(at + (i * 2 + c) * 4, true) : v.getInt16(at + (i * 2 + c) * 2, true) / 32768; };
    const A = read(stemWav(a, 48000, D, curve)), B = read(stemWav(b, 48000, D, curve));
    let max = 0; for (let n = 0; n < N; n++) for (let c = 0; c < 2; c++) max = Math.max(max, Math.abs(A(n, c) + B(n, c) - Math.max(-1, Math.min(1, post[c][n]))));
    return {steps: max * 32768, split: curve[0] !== curve[1], clipped: post[0].some(x => x > 1)};
  })();`);
  const r = val(`__r`);
  run(`delete globalThis.__r;`);
  assert.equal(r.clipped, true);
  assert.equal(r.split, true, "the two sides clip apart: a curve each");
  assert.ok(r.steps < 3, "sum within rounding: " + r.steps);
});

test("a stem over full scale is a 32-bit float WAV with its peak whole", () => {
  assert.deepEqual(val(`(() => { const w = stemWav([new Float32Array([0, 1.5, 0]), new Float32Array(3)], 44100, 0, [new Float32Array([1, 1, 1])]), v = new DataView(w.buffer);
    return [v.getUint16(20, true), v.getUint16(34, true), v.getUint32(54, true), v.getFloat32(58 + 8, true), w.length, v.getUint32(4, true)]; })()`), [3, 32, 24, 1.5, 82, 74]);
});

test("on the iPad: one zip written in pieces, one share sheet; All tracks adds the muted one; the song is as it was", async () => {
  installSong(); native();
  try {
    run(`S.trackState[1].muted = true; S.song.tracks.forEach((_, ti) => trackIsDrums(ti)); // its memo, not song data
      globalThis.__before = JSON.stringify([S.song, S.trackState, S.rollnotes]);`);
    let r = await settle(run(`audioStemsDownload(false)`));
    assert.equal(r.ok, true, r.line);
    assert.deepEqual(zipNames("Stems Scratch stems.zip"), ["Stems Scratch stems/01 lead.wav", "Stems Scratch stems/03 drums.wav"]);
    assert.deepEqual(val(`__shared`), ["file:///cache/Stems Scratch stems.zip"]);
    const calls = val(`__fs.map(c => c[1])`);
    assert.equal(calls.filter(c => c === "writeFile").length, 1);
    assert.equal(calls.filter(c => c === "share").length, 1);
    assert.ok(calls.includes("appendFile"));
    r = await settle(run(`audioStemsDownload(true)`));
    assert.equal(zipNames("Stems Scratch stems.zip").length, 3);
    assert.equal(run(`JSON.stringify([S.song, S.trackState, S.rollnotes])`), run(`__before`), "nothing in the song changed");
    assert.equal(run(`S.exporting || !!S.stemsOut || !!chip.stem`), false);
  } finally { run(`delete globalThis.__before;`); web(); }
});

test("Cancel and an edit mid-run: nothing is shared and no file is left; play is refused while it runs", async () => {
  installSong(); native();
  try {
    run(`globalThis.__p = audioStemsDownload(false); globalThis.__app = window.Capacitor.nativePromise;
      window.Capacitor.nativePromise = async (p, m, a) => { if (m === "appendFile" && globalThis.__on) { __on(); globalThis.__on = null; } return __app(p, m, a); };
      globalThis.__on = () => {
        const said = () => S.statusHistory.at(-1).text;
        play(0); globalThis.__said = [said()];
        document.getElementById("recbtn").click(); __said.push(said(), S.recording);
        audioStemsCancel(); };`);
    let r = await settle(run(`__p`));
    assert.equal(r.line, "Cancelled: nothing was saved");
    const said = val(`__said`);
    assert.match(said[0], /^Stems are still rendering. Play works again/);
    assert.match(said[1], /^Stems are still rendering. Record works again/);
    assert.equal(said[2], false, "record is not left armed");
    assert.deepEqual(val(`[Object.keys(__files), __shared]`), [[], null]);
    run(`globalThis.__on = () => { S.song.tracks[0].notes[0].p = 61; }; globalThis.__p = audioStemsDownload(false);`);
    r = await settle(run(`__p`));
    assert.match(r.line, /^Stems not downloaded: the song changed while its stems were rendering/);
    assert.deepEqual(val(`[Object.keys(__files), __shared]`), [[], null]);
    assert.equal(run(`S.exporting`), false);
  } finally { run(`for (const k of ["__p", "__app", "__on", "__said"]) delete globalThis[k];`); web(); }
});

test("a console song at 75%: the synth never doubles the console, pitch kept, or tape-style after a session an earlier play left", async () => {
  installSong(["pulse1", "noise"]);
  run(`S.song.tracks.forEach(t => { t.voice = "auto"; }); globalThis.__chip = {...chip};
    globalThis.__b = () => ({numberOfChannels: 1, length: 44100, duration: 1, sampleRate: 44100, getChannelData: () => new Float32Array(16), copyToChannel() {}}); ensureAudio(); S.playRate = 0.75;
    chip.key = S.songKey; chip.stream = null; chip.lead = 0; chip.buffers = {pulse1: __b(), noise: __b()};`);
  try {
    // every chunk ready: chipKpScheduleAll places them, drops the session, and must leave its sources in chip.srcs
    run(`globalThis.__kp = live => ({mode: "whole", live, sr: 44100, rate: 0.75, key: S.songKey, srcs: [], scheduled: new Map(), pinnedIdx: new Set(), cache: new Map([...Array(40).keys()].map(i => [i, {status: "ready", buffers: {pulse1: __b(), noise: __b()}}]))});
      S.synthNotes = 0; chip.kp = __kp(false); S.loopSeg = {start: 0, end: 0.6, looped: false}; chip.srcs = [];`);
    assert.equal(run(`chipKpScheduleAll(0.6)`), true);
    assert.ok(run(`chip.srcs.length`) >= 2, "the placed chunks are in chip.srcs");
    run(`S.playing = true; scheduleNote(0, S.song.tracks[0].notes[0], 0, 0.5); S.playing = false;`);
    assert.equal(run(`S.synthNotes`), 0);
    // too big to hold stretched (chipKpPrepareAll refuses): the whole pass goes tape-style, with the old session still there
    run(`chip.kp = {...__kp(false), cache: new Map()}; S.synthNotes = 0;
      chip.buffers = {pulse1: {...__b(), length: 1e9}, noise: {...__b(), length: 1e9}};`);
    assert.equal((await settle(run(`renderSongOffline({assetMs: 1})`))).ok, true);
    assert.equal(run(`S.synthNotes`), 0, "tape-style: no synth on top");
  } finally { run(`stop(); Object.assign(chip, __chip); S.playRate = 1; S.loopSeg = null; for (const k of ["__chip", "__b", "__kp"]) delete globalThis[k];`); }
});

test("the sheet: Full mix first; Stems lists the files, counts them on the button and shows All tracks only when something is left out", () => {
  installSong();
  const el = id => app.el(id);
  run(`document.getElementById("filedlaudio").click();`);
  assert.ok(val(`document.getElementById("dlaudiosheet").classList.contains("on")`));
  assert.match(el("daGo").innerHTML, /Download full mix/);
  run(`document.getElementById("daStems").click();`);
  assert.match(el("daGo").innerHTML, /Download 3 stems/);
  assert.equal(el("daAllRow").style.display, "none");
  assert.match(el("daAbout").textContent, /Played together they are the full mix\.$/);
  run(`S.trackState[1].hidden = true; audioSheetRender();`);
  assert.equal(el("daAllRow").style.display, "");
  assert.match(el("daGo").innerHTML, /Download 2 stems/);
  assert.match(el("daAbout").textContent, /Hidden tracks are left out: tick All tracks/);
  run(`S.trackState.forEach(s => { s.muted = true; }); audioSheetRender();`);
  assert.equal(el("daGo").disabled, true);
  assert.match(el("daGo").innerHTML, /Download stems/);
  run(`document.getElementById("daMix").click();`);
  assert.equal(el("daGo").disabled, true, "a mix of muted tracks would be a silent file");
  assert.match(el("daEnd").textContent, /^Every track is muted/);
  run(`document.getElementById("dlaudiosheet").classList.remove("on"); S.audioSheet = null;`);
});

test("too long for the device's memory: refused in plain words before anything renders", async () => {
  installSong(); native();
  try {
    run(`S.song.tracks[0].notes[0].d = 480 * 2 * 60 * 40; computeSongEnd();`);
    const r = await settle(run(`audioStemsDownload(false)`));
    assert.match(r.line, /^too long for stems \(40 minutes; the most is \d+\)/);
    assert.deepEqual(val(`__fs`), []);
  } finally { web(); }
});

test("Ask: export_stems opens the sheet on Stems and starts; all adds the muted tracks; refused with nothing to export", async () => {
  installSong(); native();
  try {
    run(`S.trackState[1].muted = true;`);
    assert.ok(val(`askActOffered("export_stems")`));
    const said = await run(`askAct({do: [{action: "export_stems", all: true}]})`);
    assert.match(JSON.stringify(said), /rendering 3 stems/);
    assert.equal(run(`S.audioSheet.kind`), "stems");
    for (let i = 0; i < 4000 && run(`S.exporting`); i++) { app.tick(50); await new Promise(r => setImmediate(r)); }
    assert.equal(zipNames("Stems Scratch stems.zip").length, 3);
    run(`S.trackState.forEach(s => { s.muted = true; });`);
    await assert.rejects(async () => run(`askAct({do: [{action: "export_stems"}]})`), /every track is muted, hidden or empty/);
  } finally { web(); }
});
