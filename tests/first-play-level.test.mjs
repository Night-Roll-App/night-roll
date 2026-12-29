// tests/first-play-level.test.mjs — a song played for the first time begins at its right level (to-do #3824): "starts
// too soft and creeps up for half a minute". It begins at the level of its album's other songs (src/audio/levels.js),
// and the songs that play next are measured before they play (src/import/level-ahead.js). Made-up sound only.
import test from "node:test";
import assert from "node:assert/strict";
import { createApp, makeFakeIdb } from "./harness.mjs";
import { loudMeter, loudestPart, loudMix, measureLoudness, songGainDb } from "../src/audio/loudness.js";
import * as worker from "../tools/chip-worker.mjs";

const RATE = 8000, SECS = 120, J = JSON.stringify;
const sine = (amp, secs) => Float32Array.from({ length: Math.round(secs * RATE) }, (_, i) => amp * Math.sin(2 * Math.PI * 440 * i / RATE));
const flush = async (n = 6) => { for (let i = 0; i < n; i++) await new Promise(r => setImmediate(r)); };
const key = (dir, i) => `albums/${dir}/song-${i}.mid`;
const amp = db => Math.pow(10, db / 20); // a sine this many dB under full scale
const whole = f => { const m = loudMeter(RATE); for (let i = 0; i < SECS / 2; i++) m.push(...Object.values(loudMix({ a: sine(f(i), 2) }, RATE))); return m.result(); };

// one player, song after song, its worker answered by hand: open(key, f, kind): f(i) is the level of its chunk i
async function player({ fill = false } = {}) {
  const a = await createApp({ edition: "player", intervals: true });
  a.context.__sine = x => sine(x, 2.032);
  a.run(`S.APP_BASE = "http://x/"; chipWorkerAvailable.broken = false; localStorage.setItem("ff1roll-chipstream", "auto"); globalThis.__msgs = [];
    globalThis.Worker = class { constructor() { globalThis.__w = this; } terminate() {} postMessage(m) { __msgs.push(m); } };
    ensureAudio();
    S.audio.createBuffer = (ch, len, rate) => { const d = Array.from({length: ch}, () => new Float32Array(len)); return {numberOfChannels: ch, length: len, sampleRate: rate, duration: len / rate, getChannelData: c => d[c], copyToChannel(x, c) { d[c].set(x); }}; };`);
  a.answer = () => a.run(`for (const m of __msgs.splice(0)) if (m.want) for (let i = m.want.from; i <= m.want.to; i++) if (i < ${SECS / 2}) __w.onmessage({data: {chunk: {id: m.want.id, gen: m.want.gen, idx: i, frames: 1, tracks: {a: __sine(__amp(i))}}}});`);
  a.db = () => { const g = a.run("S.levels.gainDb"); return g === null ? 0 : g; };
  a.go = async (sec, seen = []) => { for (let t = 0; t < sec * 10; t++) { a.tick(100); a.answer(); if (t % 5 === 0) await flush(2); seen.push(a.db()); } return seen; };
  a.open = async (k, f, kind = "psf", play = true) => {
    a.context.__amp = f; const id = [...k].reduce((x, c) => (x * 31 + c.charCodeAt(0)) >>> 0, 7);
    a.run(`if (S.playing) stop(); __msgs.length = 0;
      chipSource = () => Promise.resolve({bytes: new Uint8Array([${[id & 255, id >> 8 & 255, id >> 16 & 255]}]), n: 1, secs: ${SECS - 1}, chip: "${kind}", libs: {}});
      S.songKey = ${J(k)}; S.currentPath = S.songKey; S.songLoading = false;
      S.song = {ppq: 480, tempos: [{tick: 0, usq: 500000, sec: 0}], timesig: [4, 4], tracks: [{name: "a", notes: [{t: 0, d: 480, p: 60, v: 100}]}]};
      S.songEndTick = 960 * ${SECS}; S.trackState = [{muted: false, solo: false}];
      chip.renderPromise = chipRenderAuto();`);
    await flush();
    a.run(`{ const m = __msgs.shift().stream; __w.onmessage({data: {ready: {id: m.id, tracks: ["a"], seconds: ${SECS}, sampleRate: ${RATE}, frames: ${SECS * RATE}, leadSec: 0, plan: {rate: 22050, mono: true, channels: 1, bytes: 1, refuse: true}, fill: ${fill}, factor: 20}}}); }`);
    for (let i = 0; i < 4; i++) { await flush(); a.answer(); }
    await a.run("chip.renderPromise");
    if (!play) return;
    a.run("play(0, {noCountIn: true})"); for (let i = 0; i < 80 && !a.run("S.playing"); i++) { await flush(3); a.tick(50); a.answer(); }
    assert.equal(a.run("S.playing"), true);
  };
  a.measured = f => { const m = whole(f); a.run(`loudStreamWhole({id: S.songKey, lufs: ${m.lufs}, peak: ${m.peak}, ms: 1})`); return songGainDb(m); };
  return a;
}
const step = seen => Math.max(0, ...seen.slice(1).map((x, i) => Math.abs(x - seen[i])));

// levels of the album's songs, dB of a sine; the last one is heard for the first time
const ALBUMS = { quiet: [-27, -25, -26, -28, -24.5], loud: [-10, -11, -9, -12, -10.5], mixed: [-25, -14, -18, -20, -20.5] };
for (const [name, songs] of Object.entries(ALBUMS)) test(`a ${name} album: a song never heard begins within 3 dB of its level and stays there, without a step`, async () => {
  const a = await player(), last = songs.length;
  for (const [i, db] of songs.slice(0, -1).entries()) { await a.open(key("ps1/made-up", i + 1), () => amp(db)); await a.go(1); a.measured(() => amp(db)); }
  // its own opening is 6 dB under the rest, as many are
  const f = i => amp(songs[last - 1] - (i < 3 ? 6 : 0)), truth = songGainDb(whole(f));
  await a.open(key("ps1/made-up", last), f);
  const seen = await a.go(3, [a.db()]);
  a.measured(f); await a.go(60, seen);
  for (const s of [0, 1, 5, 15, 60]) assert.ok(Math.abs(seen[s * 10] - truth) <= 3, `second ${s}: ${seen[s * 10].toFixed(1)} dB, its own level ${truth.toFixed(1)}`);
  assert.ok(step(seen) <= 0.2, "no step: " + step(seen));
  assert.ok(Math.abs(seen.at(-1) - truth) < 0.06, "and it ends at its own: " + seen.at(-1));
});

test("the odd one out: a loud song in a quiet album is down before its loud part sounds, by gliding; what is too loud from the start begins lower", async () => {
  const a = await player();
  for (const i of [1, 2, 3]) { await a.open(key("ps1/made-up", i), () => amp(-30)); a.measured(() => amp(-30)); }
  const f = i => i < 6 ? amp(-30) : amp(-6), loud = loudestPart({ a: sine(amp(-6), 2) }, RATE); // 12 s quiet
  await a.open(key("ps1/made-up", 4), f);
  assert.ok(a.db() > 9, "as its album: " + a.db());
  const seen = [a.db()]; for (let t = 0; t < 150 && a.run("playSec()") < 12; t++) await a.go(0.1, seen);
  assert.ok(loud + a.db() <= a.run("LOUD_GUARD") + 0.1, `at second 12 it is down: ${a.db()}`);
  assert.ok(step(seen) <= 1.2, "in small steps: " + step(seen));
  await a.open(key("ps1/made-up", 5), () => amp(-6));
  assert.ok(loud + a.db() <= a.run("LOUD_GUARD") + 0.01 && a.db() <= -3 + amp(0), "never past what its peak allows: " + a.db());
});

test("an album's first song ever begins at its console's level; Night Roll's songs as before", async () => {
  const a = await player();
  for (const i of [1, 2]) { await a.open(key("ps1/one", i), () => amp(-27)); a.measured(() => amp(-27)); }
  await a.open(key("ps1/other", 1), () => amp(-26));
  assert.ok(Math.abs(a.db() - songGainDb(whole(() => amp(-26)))) < 3, "" + a.db());
  assert.match(a.run("S.levels.src"), /console/);
  const first = await player({ fill: true }); // the first song this device ever hears of a console
  await first.open(key("snes/one", 1), () => amp(-24), "spc", false); assert.equal(first.run("songLevels().gainDb"), first.run("FIRST_GAIN_DB.spc"));
  const roll = await createApp();
  assert.equal(roll.run(`loudAlbumPut({key: "albums/ps1/one/a.mid", kind: "psf"}, "x:1", {lufs: -30, peak: -20}); loudMiddle("albums/ps1/one/b.mid", "psf")`), null);
});

test("worker {level}: a song nobody plays is measured whole, as it will play, and rests as long as it worked", async () => {
  const x = new Float32Array([...sine(0, 1), ...sine(0.02, 10), ...sine(0.4, 6)]), out = [];
  const so = () => { let at = 0; return { sampleRate: RATE, frames: x.length, leadSec: 1, tracks: ["a"], render(n) { const s = x.slice(at, at + n); at += n; return { a: { l: s, r: s } }; } }; };
  worker.RUNNERS.madeup = { parse: () => b => b, streamRun: so, channels: ["a"], stereo: true };
  worker.RUNNERS.madeup2 = { parse: () => b => b, run: async () => ({}), stream: so, lead: () => 1 };
  try {
    for (const kind of ["madeup", "madeup2", "none"]) await worker.handleLevel({ id: kind, kind, files: [], shared: [], own: [], v: "", bytes: new Uint8Array(1), libs: {}, n: 1, secs: 17, rate: RATE }, m => out.push(m.level));
  } finally { delete worker.RUNNERS.madeup; delete worker.RUNNERS.madeup2; }
  const m = measureLoudness(x.subarray(RATE), x.subarray(RATE), RATE);
  for (const o of out.slice(0, 2)) assert.deepEqual([o.lufs, o.peak], [m.lufs, m.peak]);
  assert.match(out[2].error, /no stream/);
});

// an album on the device; the measuring worker is answered by hand
async function shelf(albums) {
  const a = await createApp({ edition: "player", idb: makeFakeIdb() });
  const free = f => (...x) => { const t = f(...x); t.unref(); return t; }; // the app's own clocks do not keep the test running
  a.context.setTimeout = free(setTimeout); a.context.clearTimeout = clearTimeout; a.context.setInterval = free(setInterval); a.context.clearInterval = clearInterval;
  a.context.__albums = albums;
  await a.run(`(async () => { await kvOpen(); S.APP_BASE = "http://x/"; chipWorkerAvailable.broken = false; globalThis.__log = []; globalThis.__ended = 0;
    globalThis.Worker = class { terminate() { __ended++; } postMessage(m) { __log.push(m.level); globalThis.__w = this; } };
    for (const [d, n] of Object.entries(__albums)) for (let i = 1; i <= n; i++) {
      const k = "albums/" + d + "/song-" + i + ".mid";
      draftWrite(k, {savedStamp: 0, dirty: true, title: "Song " + i, order: i, capture: true, notesRev: 1, readRev: 9, ppq: 96, timesig: [4, 4], tempos: [{tick: 0, sec: 0, usq: 500000}], tracks: [{name: "a", notes: []}]});
      await idbNsfPut(d.split("/").pop(), null, {["song-" + i]: {n: 1, secs: 9, bytes: Uint8Array.from([Object.keys(__albums).indexOf(d), i])}}, "spc", {});
    } })()`);
  const until = async f => { for (const t0 = Date.now(); !f();) { if (Date.now() - t0 > 5000) throw new Error("waited in vain"); await new Promise(r => setTimeout(r, 5)); } };
  a.asked = () => JSON.parse(a.run("JSON.stringify(__log.map(m => m.id.replace(/^albums.|.mid$/g, '')))"));
  a.tickOn = () => a.run("levelAheadTick()");
  a.next = async (lufs = -26) => { const n = a.asked().length; await until(() => a.asked().length >= n && a.run("!!S.levelAhead.song")); const m = a.asked().at(-1); a.run(`__w.onmessage({data: {level: {id: __log.at(-1).id, lufs: ${lufs}, peak: ${lufs + 12}, ms: 900}}})`); await until(() => a.run("!S.levelAhead.run") || a.asked().length > n); return m; };
  a.until = until; return a;
}

test("ahead: the next songs of what plays, then the album whose page is open, then the rest of what plays; each once, kept for the next start", async () => {
  const a = await shelf({ "snes/plays": 5, "snes/open": 2 });
  a.run(`S.songKey = S.currentPath = ${J(key("snes/plays", 4))}; S.albumRun = {list: [1, 2, 3, 4, 5].map(i => ["", "albums/snes/plays/song-" + i + ".mid"]), idx: 3}; levelAheadWant("snes/open"); AHEAD_SONGS; levelAheadTick()`);
  const got = []; for (let i = 0; i < 6; i++) got.push(await a.next());
  assert.deepEqual(got, ["snes/plays/song-5", "snes/plays/song-1", "snes/plays/song-2", "snes/open/song-1", "snes/open/song-2", "snes/plays/song-3"]);
  await a.until(() => a.run("!S.levelAhead.run")); a.tickOn(); assert.equal(a.run("!!S.levelAhead.run"), false, "nothing left");
  const m = JSON.parse(a.run("JSON.stringify(__log[0])")); assert.deepEqual([m.kind, m.n, m.secs, m.rate], ["spc", 1, 10, a.run("CHIPS.spc.renderRate || 44100")]);
  assert.equal(a.run(`loudCacheGet(loudFileHash(Uint8Array.from([0, 5])) + ":1").lufs`), -26, "the song reads it when it plays");
  assert.equal(a.run(`loudMiddle(${J(key("snes/plays", 4))}, "spc").db`), 10);
  a.run(`S.levelAhead.idle = null; S.levelAhead.tried.clear()`); a.tickOn(); assert.equal(a.run("!!S.levelAhead.run"), false, "and not again");
});

test("ahead: it stops at once when a song is made ready, and goes on later; it waits for an import, a test and the open song's own level", async () => {
  const a = await shelf({ "snes/open": 3 });
  a.run(`levelAheadWant("snes/open"); levelAheadTick()`); await a.until(() => a.run("!!S.levelAhead.song"));
  a.run("play.waiting = true"); await a.until(() => a.run("!S.levelAhead.run")); assert.equal(a.run("__ended"), 1);
  a.tickOn(); assert.equal(a.run("!!S.levelAhead.run"), false);
  a.run("play.waiting = false"); 
  for (const [on, off] of [["chip.rendering = 'x'", "chip.rendering = null"], ["S.impCheck.run = {}", "S.impCheck.run = null"], ["S.songKey = 'x'; chip.stream = {key: 'x', fill: true, filled: false}", "chip.stream = null"], ["globalThis.__i = impRunning; impRunning = () => true", "impRunning = __i"]]) {
    a.run(on); a.tickOn(); assert.equal(a.run("!!S.levelAhead.run"), false, on); a.run(off);
  }
  a.tickOn(); assert.equal(await a.next(), "snes/open/song-1");
});

test("ahead and the songs that are read again take turns: never both, what he waits for first, a song to be read again is measured after it", async () => {
  const a = await shelf({ "snes/open": 2 });
  a.run(`levelAheadWant("snes/open"); S.readAgain.run = Promise.resolve(); S.readAgain.song = "x"; levelAheadTick()`);
  assert.equal(a.run("!!S.levelAhead.run"), false); assert.equal(a.run("S.levelAhead.due"), true, "the reading rests before its next song");
  a.run(`S.readAgain.song = null; S.readAgain.aimed = true; levelAheadTick()`); assert.equal(a.run("!!S.levelAhead.run"), false, "someone waits for it");
  a.run(`S.readAgain.aimed = false; globalThis.__due = impReadDue; impReadDue = k => /song-1/.test(k); levelAheadTick()`);
  assert.equal(await a.next(), "snes/open/song-2");
  a.run(`impReadDue = __due; loudAlbumDrop(${J(key("snes/open", 2))})`); assert.equal(a.run(`loudAlbumHas(${J(key("snes/open", 2))})`), false);
  a.run(`loudAlbumPut({key: ${J(key("snes/open", 1))}, kind: "spc"}, "x:1", {lufs: -20, peak: -9}); impCheckAdd("snes/open")`);
  assert.equal(a.run(`loudAlbumHas(${J(key("snes/open", 1))})`), false, "an album imported again may be other files");
});
