// tests/volume-jumps.test.mjs — the volume never spikes (to-do #3674: "the volume would spike randomly … when I first
// played a song one time but other times it happened random"). src/audio/levels.js's three rules, and the record.
// Made-up sound only.
import test from "node:test";
import assert from "node:assert/strict";
import { createApp } from "./harness.mjs";
import { measureLoudness, loudMeter, loudestPart, loudMix, songGainDb, loudFileHash } from "../src/audio/loudness.js";
import { handleMeasure } from "../tools/chip-worker.mjs";

const RATE = 8000, KEY = "albums/ps1/made-up/song.mid", CACHE = loudFileHash(new Uint8Array([1])) + ":1";
const sine = (amp, secs, rate = RATE) => Float32Array.from({ length: Math.round(secs * rate) }, (_, i) => amp * Math.sin(2 * Math.PI * 440 * i / rate));
const flush = async (n = 6) => { for (let i = 0; i < n; i++) await new Promise(r => setImmediate(r)); };

// a window session (a PS1 song too big for the phone), its worker answered by hand: `amp(idx)` is the level of chunk idx
async function windowSong(amp, { fill = false, kind = "psf", storage = [], secs = 120 } = {}) {
  const a = await createApp({ edition: "player", intervals: true });
  for (const [slot, v] of storage) a.run(`songLS.setItem(${JSON.stringify(slot)}, ${JSON.stringify(JSON.stringify(v))});`);
  a.context.__amp = amp; a.context.__sine = (x) => sine(x, 2.032);
  a.run(`S.APP_BASE = "http://x/"; chipWorkerAvailable.broken = false; localStorage.setItem("ff1roll-chipstream", "auto");
    globalThis.__msgs = [];
    globalThis.Worker = class { constructor() { globalThis.__w = this; } terminate() {} postMessage(m) { __msgs.push(m); } };
    chipSource = () => Promise.resolve({bytes: new Uint8Array([1]), n: 1, secs: ${secs - 1}, chip: "${kind}", libs: {}});
    ensureAudio();
    S.audio.createBuffer = (ch, len, rate) => { const d = Array.from({length: ch}, () => new Float32Array(len)); return {numberOfChannels: ch, length: len, sampleRate: rate, duration: len / rate, getChannelData: c => d[c], copyToChannel(x, c) { d[c].set(x); }}; };
    S.songKey = "${KEY}"; S.currentPath = S.songKey; S.songLoading = false;
    S.song = {ppq: 480, tempos: [{tick: 0, usq: 500000, sec: 0}], timesig: [4, 4], tracks: [{name: "a", notes: [{t: 0, d: 480, p: 60, v: 100}]}]};
    S.songEndTick = 960 * ${secs}; S.trackState = [{muted: false, solo: false}];
    globalThis.__p = "pending"; chip.renderPromise = chipRenderAuto().then(v => { globalThis.__p = v; });`);
  await flush();
  a.answer = () => a.run(`for (const m of __msgs.splice(0)) {
      if (m.measure) globalThis.__measure = m.measure.id;
      if (m.want) for (let i = m.want.from; i <= m.want.to; i++) if (i < ${secs / 2}) __w.onmessage({data: {chunk: {id: m.want.id, gen: m.want.gen, idx: i, frames: 1, tracks: {a: __sine(__amp(i))}}}}); }`);
  a.run(`{ const m = __msgs.shift().stream; __w.onmessage({data: {ready: {id: m.id, tracks: ["a"], seconds: ${secs}, sampleRate: ${RATE}, frames: ${secs * RATE}, leadSec: 0, plan: {rate: 22050, mono: true, channels: 1, bytes: 1, refuse: true}, fill: ${fill}, factor: 20}}}); }`);
  for (let i = 0; i < 4; i++) { await flush(); a.answer(); }
  await flush();
  assert.equal(a.run("__p"), true, "the console voice is ready");
  a.db = () => a.run("S.levels.gainDb");
  a.go = async (sec, seen = []) => { for (let t = 0; t < sec * 10; t++) { a.tick(100); a.answer(); if (t % 5 === 0) await flush(2); seen.push(a.db()); } return seen; };
  a.play = async (from = 0) => { a.run(`play(${from}, {noCountIn: true})`); for (let i = 0; i < 80 && !a.run("S.playing"); i++) { await flush(3); a.tick(50); a.answer(); } assert.equal(a.run("S.playing"), true); };
  a.whole = () => { const m = loudMeter(RATE); for (let i = 0; i < secs / 2; i++) { const s = sine(amp(i), 2); m.push(...Object.values(loudMix({ a: s }, RATE))); } return m.result(); };
  return a;
}
const steps = seen => Math.max(...seen.slice(1).map((x, i) => x - seen[i]));

test("loudMeter: a song fed in pieces measures as one; loudestPart finds the loud second a quiet opening hides", () => {
  const x = new Float32Array([...sine(0.02, 25), ...sine(0.4, 5)]), m = loudMeter(RATE);
  for (let i = 0; i < x.length; i += 1234) m.push(x.subarray(i, i + 1234), x.subarray(i, i + 1234));
  assert.deepEqual(m.result(), measureLoudness(x, x, RATE));
  const loud = measureLoudness(sine(0.4, 5), sine(0.4, 5), RATE).lufs;
  assert.ok(Math.abs(loudestPart({ a: { l: x, r: x } }, RATE) - loud) < 1.5);
  assert.equal(loudestPart({}, RATE), -Infinity);
});

test("worker {measure}: a song too big to hold is measured whole, front to back, on a stream of its own; it stops when the session is gone", async () => {
  const x = new Float32Array([...sine(0, 1), ...sine(0.02, 25), ...sine(0.4, 20)]), out = [];
  const mk = () => { let at = 0; return { sampleRate: RATE, frames: x.length, render(n) { const s = x.slice(at, at + n); at += n; return { a: { l: s, r: s } }; } }; };
  const streams = new Map([["k", { streamObj: { sampleRate: RATE }, mkStream: mk, leadSec: 1 }]]);
  await handleMeasure(streams, { id: "k" }, m => out.push(m));
  assert.equal(out.length, 1);
  const { ms, id, ...got } = out[0].loud, song = x.subarray(RATE);
  assert.deepEqual(got, measureLoudness(song, song, RATE), "lead trimmed, every second counted");
  // a filled fill session answers from what it holds
  streams.set("f", { fill: true, filled: true, streamObj: { sampleRate: RATE }, totalFrames: x.length, kept: { a: { l: x, r: x } }, leadSec: 1 });
  await handleMeasure(streams, { id: "f" }, m => out.push(m));
  assert.equal(out[1].loud.lufs, got.lufs);
  const gone = handleMeasure(streams, { id: "k" }, m => out.push(m)); streams.delete("k"); await gone;
  assert.equal(out.length, 2, "no answer for a song that was left");
});

test("a quiet opening never lifts a loud song: nothing is stored from a part of it, the second play is at the whole song's level", async () => {
  const amp = i => i < 11 ? 0.02 : 0.5; // 22 s quiet, then loud
  const a = await windowSong(amp);
  assert.equal(a.run("__measure"), KEY, "the whole song's measurement is asked for");
  await a.play();
  assert.equal(a.db(), 0, "never above 0 dB on a part of the song");
  await a.go(21);
  assert.equal(a.run(`loudCacheGet("${CACHE}", true)`), null, "20 s of a song are not its level");
  const w = a.whole(), truth = songGainDb(w);
  a.run(`__w.onmessage({data: {loud: {id: "${KEY}", lufs: ${w.lufs}, peak: ${w.peak}, ms: 1}}})`);
  assert.deepEqual({ ...a.run(`loudCacheGet("${CACHE}")`) }, w, "the whole song's is stored");
  a.run("stop()"); await a.play();
  assert.ok(Math.abs(a.db() - Math.min(0, truth)) < 0.5 || a.db() <= truth, "second play: " + a.db() + " for " + truth);
});

test("the whole song's level arrives while it plays: up by gliding, 0.5 dB a second, no step; a pause goes on from the level the ear had; another song starts at its own", async () => {
  const a = await windowSong(() => 0.02), w = a.whole(), truth = songGainDb(w);
  assert.ok(truth > 8, "a quiet song: " + truth);
  await a.play(); await a.go(2);
  a.run(`__w.onmessage({data: {loud: {id: "${KEY}", lufs: ${w.lufs}, peak: ${w.peak}, ms: 1}}})`);
  const seen = await a.go(6);
  assert.ok(steps(seen) <= 0.2, "no step: " + steps(seen));
  assert.ok(seen.at(-1) > 2 && seen.at(-1) < 3.2, "about 0.5 dB a second: " + seen.at(-1));
  a.run("globalThis.__at = playSec(); stop()"); a.tick(3000); await a.play(a.run("__at"));
  assert.ok(Math.abs(a.db() - seen.at(-1)) < 0.4, "resumed at " + a.db() + " after " + seen.at(-1));
  a.run("stop()"); await a.play(0);
  assert.ok(a.db() < truth - 4, "from the top, the same song: no jump either");
  const all = await a.go(40);
  assert.ok(steps(all) <= 0.2); assert.ok(Math.abs(all.at(-1) - truth) < 0.01, "and it gets there");
  a.run(`stop(); S.levelHeard = {key: "another", db: 0};`); await a.play(0);
  assert.ok(Math.abs(a.db() - truth) < 0.01, "a different song before it: its own level at once");
});

test("a pump the system held up for ten seconds is no step", async () => {
  const a = await windowSong(() => 0.02), w = a.whole();
  await a.play();
  a.run(`__w.onmessage({data: {loud: {id: "${KEY}", lufs: ${w.lufs}, peak: ${w.peak}, ms: 1}}}); const t = S.audio.currentTime; S.levels.at = t - 10; levelsTick();`);
  assert.ok(a.db() <= 0.75 + 1e-9, "at most 0.75 dB: " + a.db());
});

test("levels stored before 2026-12-28 may be 20 s of a song: a window session measures again and starts no louder than 0 dB; a register chip's old one was whole and still counts", async () => {
  const old = ["ff1roll-loud:1:" + CACHE, { lufs: -40, peak: -30 }]; // +24 dB
  const a = await windowSong(() => 0.1, { storage: [old] });
  assert.equal(a.run("__measure"), KEY);
  await a.play();
  assert.ok(a.db() <= 0, "not the stored +24: " + a.db());
  a.run(`loudStreamWhole({id: "${KEY}", lufs: -23, peak: -20, ms: 1})`);
  assert.equal(a.run(`songLS.getItem("ff1roll-loud:1:${CACHE}")`), null, "the old slot goes once the new one is in");
  const b = await windowSong(() => 0.1, { fill: true, kind: "nsf", storage: [["ff1roll-loud:1:" + CACHE, { lufs: -20, peak: -9 }]] });
  assert.equal(b.run("songLevels().gainDb"), 4, "an NES song keeps its level: no first listen again");
});

test("guard: a wrong stored level (24 dB too loud) is turned down before the loud part sounds, dropped and measured again; a whole render's is caught before ▶", async () => {
  const slot = "ff1roll-loud:1w:" + CACHE, amp = i => i < 10 ? 0.005 : 0.4;
  const a = await windowSong(amp, { storage: [[slot, { lufs: -40, peak: -40 }]] });
  await a.play();
  assert.equal(a.db(), 24, "nothing in hand says it is wrong yet");
  const loud = loudestPart({ a: sine(0.4, 2) }, RATE);
  let safeAt = null;
  for (let t = 0; t < 200 && safeAt === null; t++) { a.tick(100); a.answer(); if (loud + a.db() <= a.run("LOUD_GUARD") + 0.01) safeAt = a.run("playSec()"); }
  assert.ok(safeAt !== null && safeAt < 19.5, "down before second 20, where the loud part starts: " + safeAt);
  assert.ok(a.db() <= 0, "and no measurement of a part lifts it: " + a.db());
  a.answer();
  assert.equal(a.run("__measure"), KEY, "measured again");
  assert.match(a.run("appDebug.map(x => x.msg).join('|')"), /stored level is wrong \(cache: -40 LUFS/);
  // a whole render
  a.context.__pcm = new Float32Array([...sine(0.005, 20), ...sine(0.4, 20)]);
  const got = a.run(`loudForRender({loud: null, cacheKey: "${CACHE}"}, {a: __pcm}, ${RATE}, 0)`);
  assert.equal(got.src, "measured"); assert.ok(songGainDb(got) < 2, "its own level: " + songGainDb(got));
  assert.equal(a.run(`loudForRender({loud: null, cacheKey: "${CACHE}"}, {a: __pcm}, ${RATE}, 0).src`), "cache", "a right one is taken as it is");
});

test("the output has a ceiling after the limiter when it plays, and none in a file's render", async () => {
  const a = await createApp({ edition: "player" });
  a.run("ensureAudio()");
  const c = a.run("S.limiter._out.curve"), ceil = a.run("OUT_CEIL");
  assert.equal(Math.max(...c).toFixed(6), ceil.toFixed(6)); assert.equal(Math.min(...c).toFixed(6), (-ceil).toFixed(6));
  assert.ok(Math.abs(c[3072] - 0.5) < 1e-6, "below it the sound is untouched");
  assert.equal(a.run("const o = new window.OfflineAudioContext(2, 1, 44100); masterChain(o).limiter._out === o.destination"), true);
});

test("the record: off until a shell reads it; then a line for each play, each change and ten seconds of output, and a sudden rise says JUMP", async () => {
  const a = await windowSong(() => 0.02);
  await a.play(); await a.go(2);
  assert.equal(a.run("S.volLog.lines.length + (S.volLog.timer ? 1 : 0)"), 0, "nothing kept, no timer");
  a.run("stop()");
  assert.match(a.run("window.nrVolumeLog()"), /Z record on$/);
  await a.play();
  a.run(`__w.onmessage({data: {loud: {id: "${KEY}", lufs: -36.2, peak: -34, ms: 1}}})`);
  const text = a.run("window.nrVolumeLog()");
  assert.match(text, /play made-up\/song level \+0\.0 dB \(first \d+ s\)/);
  assert.match(text, /level \+0\.0 dB -> \+20\.2 dB rising slowly: the whole song is measured, song -36\.2 LUFS/);
  assert.equal(a.run("window.nrVolumeLog()"), "", "each line once");
  a.run(`for (let s = 0; s < 24; s++) volumeSecond(1000 + s, {lufs: s === 15 ? -8 : -20, peak: -3}, -1.5);`);
  const out = a.run("window.nrVolumeLog()").split("\n");
  assert.equal(out.filter(l => /JUMP/.test(l)).length, 1, out.join("\n"));
  assert.match(out.find(l => /JUMP/.test(l)), /JUMP output -20\.0 -> -8\.0 LUFS/);
  assert.match(out.find(l => / out /.test(l)), / out \d+( -20){10} peak -3\.0 limiter -1\.5$/);
  a.context.__buf = sine(0.1, 0.7, 48000); const v = a.run("volumeOf(__buf, 48000)");
  assert.ok(Math.abs(v.peak + 20) < 0.1 && Math.abs(v.lufs + 20.7) < 0.3, JSON.stringify(v));
});
