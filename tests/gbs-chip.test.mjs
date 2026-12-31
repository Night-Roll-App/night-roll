// tests/gbs-chip.test.mjs — what a Game Boy driver hears back from the machine, and how loud the chip is (to-do #3699).
// Every song here is a made-up program or register log.
import test from "node:test";
import assert from "node:assert/strict";
import { makeRawGBS, makeScriptGBS } from "../tools/gbs/make-test-gbs.mjs";
import { parseGBS, runGBS, createGbsRun, gbsFrames, gbsReadsAgain, gbsLeftOut, createGbChipState, GB_CLOCK } from "../tools/gbs/gbs.mjs";
import { createGbApuRenderer, createGbsStream, GB_PARTS } from "../tools/gbs/apu-render.mjs";
import { reconstruct } from "../tools/gbs/notes.mjs";
import { primeLead } from "../tools/nsf/notes.mjs";
import { RUNNERS } from "../tools/chip-worker.mjs";
import { createApp, makeFakeIdb } from "./harness.mjs";

const RET = 0xC9;
const set = (port, v) => [0x3E, v, 0xE0, port];           // LD A,v / LDH (port),A
const when = (test, body) => [...test, body.length, ...body]; // a JR over body
const parse = b => parseGBS(b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength));
const notes = r => reconstruct(r.apuLog, r.frames, r.frameSec);
const ramp = Array.from({length: 16}, (_, i) => set(0x30 + i, i * 17)).flat();
const db = (x, a = 0, b = x.length) => { let e = 0; for (let i = a; i < b; i++) e += x[i] * x[i]; return 10 * Math.log10(e / (b - a) + 1e-20); };
const render = (writes, secs, rate = 44100) => { // writes: [seconds, address, value]
  const r = createGbApuRenderer({sampleRate: rate, frameSec: 1});
  r.push([[0, 0xFF26, 0x80], [0, 0xFF24, 0x77], [0, 0xFF25, 0xFF], ...writes].map(([t, addr, value], order) => ({frame: 0, order, cycle: Math.round(t * GB_CLOCK), addr, value})));
  return r.render(Math.round(secs * rate));
};

// PLAY: starts the wave channel (a quarter second, by its length counter) only when NR52 says it does not play
const asksFirst = () => makeRawGBS([...ramp, ...set(0x1A, 0x80), RET],
  [...when([0xF0, 0x26, 0xCB, 0x57, 0x20], [...set(0x1B, 192), ...set(0x1C, 0x20), ...set(0x1D, 0), ...set(0x1E, 0xC6)]), RET]);

test("a driver that asks whether a channel plays gets the truth: its wave instrument starts, and again when it has ended", () => {
  const r = runGBS(parse(asksFirst()), 1, 2), wave = notes(r).filter(e => e.channel === "wave");
  assert.equal(wave.length, 8, "one every quarter second: " + wave.map(e => e.startFrame));
  for (let i = 1; i < 8; i++) assert.ok(Math.abs((wave[i].startFrame - wave[i - 1].startFrame) * r.frameSec - 0.25) < 0.03);
});

test("a driver that waits for a channel to end goes on (it hung, and the song was left out)", () => {
  // PLAY: a pulse 1 note of 1/256 s, then a loop until NR52 says it is over, then a pulse 2 note
  const wait = [0xF0, 0x26, 0xCB, 0x47, 0x20, 0xFA];
  const g = parse(makeRawGBS([RET], [...set(0x12, 0xF0), ...set(0x11, 63), ...set(0x13, 0), ...set(0x14, 0xC6), ...wait, ...set(0x17, 0xF0), ...set(0x18, 0), ...set(0x19, 0x86), RET]));
  const r = runGBS(g, 1, 0.5), p2 = r.apuLog.filter(w => w.addr === 0xFF19);
  assert.ok(p2.length > 20); assert.ok(p2.every(w => w.cycle > 1000));
});

test("NR52 as the driver reads it is the state the player's chip is in: length, sweep, DAC, power, over random registers", () => {
  let seed = 7; const rnd = n => (seed = (Math.imul(seed, 1103515245) + 12345) >>> 0, (seed >>> 16) % n);
  const rate = 44100, seq = GB_CLOCK / 512, seen = new Set();
  const state = createGbChipState(), r = createGbApuRenderer({sampleRate: rate, frameSec: 1});
  let order = 0;
  const put = (t, addr, value) => { state.write(t, addr, value); r.push([{frame: 0, order: order++, cycle: t, addr, value}]); };
  put(0, 0xFF26, 0x80); put(0, 0xFF24, 0x77); put(0, 0xFF25, 0xFF);
  for (let k = 1; k < 6000; k++) {
    const t = k * seq + 1500 + rnd(1500);
    if (rnd(3) === 0) {
      const ch = rnd(4), base = 0xFF10 + ch * 5, v = rnd(256);
      if (rnd(60) === 0) { put(t, 0xFF26, 0); put(t + 200, 0xFF26, 0x80); }
      if (ch === 0) put(t + 300, 0xFF10, v & 0x77);
      put(t + 400, base + 1, ch === 2 ? 200 + (v & 55) : v);
      if (ch === 2) put(t + 500, base, v & 0x80); else put(t + 500, base + 2, v);
      put(t + 600, base + 3, rnd(256)); put(t + 700, base + 4, (rnd(4) ? 0xC0 : 0x40) | rnd(8));
    }
    const at = k * seq + 6000;
    r.render(Math.floor(at / GB_CLOCK * rate) - r.pos);
    const s = r.snapshot(), on = [s.p[0].on, s.p[1].on, s.w.on, s.n.on].map((x, i) => x ? 1 << i : 0).reduce((a, b) => a | b);
    assert.equal(state.read(at, 0xFF26), (s.power ? 0x80 : 0) | 0x70 | on, "tick " + k);
    seen.add(on);
  }
  assert.ok(seen.size > 12, "the script reaches most states: " + [...seen]);
});

test("registers read back with their write-only bits set; a power cut clears them, the wave memory stays", () => {
  const s = createGbChipState();
  s.write(0, 0xFF26, 0x80); s.write(0, 0xFF11, 0x41); s.write(0, 0xFF12, 0xA3); s.write(0, 0xFF13, 0x12); s.write(0, 0xFF1C, 0x20); s.write(0, 0xFF30, 0x5A);
  assert.deepEqual([0xFF11, 0xFF12, 0xFF13, 0xFF1C, 0xFF30, 0xFF15].map(a => s.read(9, a)), [0x7F, 0xA3, 0xFF, 0xBF, 0x5A, 0xFF]);
  s.write(10, 0xFF26, 0); s.write(11, 0xFF12, 0xF0); s.write(11, 0xFF31, 0xC3);
  assert.deepEqual([0xFF26, 0xFF12, 0xFF30, 0xFF31].map(a => s.read(12, a)), [0x70, 0, 0x5A, 0xC3]);
});

test("the timer a driver sets is the speed of its song; one it changes on the way is followed", () => {
  // the header says 64 Hz. PLAY sets TMA from $C000's table: 128 Hz at once; from call 129 on 64 Hz again. A note a call
  const note = [...set(0x12, 0xF0), ...set(0x13, 0), ...set(0x14, 0x86)];
  const head = [0x21, 0x00, 0xC0, 0x34];                                   // LD HL,$C000 / INC (HL)
  const tma = [0x3E, 224, 0xCB, 0x7E, 0x28, 0x02, 0x3E, 192, 0xE0, 0x06];  // A = bit 7 of (HL) ? 192 : 224 / LDH ($06),A
  const g = parse(makeRawGBS([RET], [...head, ...tma, ...note, RET], {tac: 4, tma: 192}));
  assert.equal(g.playRateHz, 64);
  const run = createGbsRun(g, 1), frames = gbsFrames(run, 2);
  run.step(frames);
  assert.equal(1 / run.frameSec, 128, "the song's own rate is the unit"); assert.equal(frames, 256);
  const at = run.apuLog.filter(w => w.addr === 0xFF14).map(w => w.frame * run.frameSec);
  assert.ok(Math.abs(at[100] - at[0] - 100 / 128) < 0.01);
  assert.ok(Math.abs(at[190] - at[140] - 50 / 64) < 0.02, "the later calls come half as often");
  assert.ok(run.differs);
});

test("a call that runs past the next one's turn delays it; nothing is written before what came first", () => {
  // INIT burns about 1.4 frames, then writes; PLAY writes once a call
  const spin = [0x01, 0x00, 0x0E, 0x0B, 0x78, 0xB1, 0x20, 0xFB]; // LD BC,n / DEC BC / LD A,B / OR C / JR NZ
  const g = parse(makeRawGBS([...spin, ...set(0x12, 0xF0), RET], [...set(0x17, 0xA0), RET]));
  const r = runGBS(g, 1, 0.5), t = r.apuLog.map(w => w.frame * 70224 + w.cycle), init = r.apuLog.findIndex(w => w.addr === 0xFF12);
  assert.ok(t[init] > 70224, "INIT really is long: " + t[init]);
  assert.deepEqual(t, [...t].sort((a, b) => a - b));
  assert.equal(r.apuLog[init + 1].addr, 0xFF17); assert.ok(t[init + 1] - t[init] < 200, "the first call follows at once");
  assert.ok(Math.abs(t[init + 2] - 2 * 70224) < 100, "the second is on time again");
});

test("a page past the end of the file is the page with its high address lines cut", () => {
  // the file holds pages 1 and 2; the driver names 29 = binary 11101: page 1
  const play = [0x3E, 29, 0xEA, 0x00, 0x20, 0xFA, 0x00, 0x40, 0xE0, 0x12, RET];
  const r = runGBS(parse(makeRawGBS([RET], play, {pages: {1: [0xB1], 2: [0x0A]}})), 1, 0.1);
  assert.deepEqual(new Set(r.apuLog.filter(w => w.addr === 0xFF12).map(w => w.value)), new Set([0xB1]));
});

test("fast noise has the level the console gives it: the average of the steps in a sample, at every speed and rate", () => {
  const noise = (nr43, rate) => db(render([[0, 0xFF21, 0xF0], [0, 0xFF22, nr43], [0, 0xFF23, 0x80]], 1, rate).noise, rate >> 2);
  for (const rate of [32000, 44100, 48000]) {
    const slow = noise(0x60, rate); // 8 kHz: every step is heard
    for (const [nr43, hz] of [[0x00, 524288], [0x01, 262144], [0x10, 262144], [0x20, 131072]]) {
      const want = -10 * Math.log10(hz / rate); // white noise spread to hz, what is under the sample rate is kept
      assert.ok(Math.abs(noise(nr43, rate) - slow - want) < 1, `${nr43} at ${rate}: ${(noise(nr43, rate) - slow).toFixed(1)} dB, ${want.toFixed(1)} wanted`);
    }
  }
});

test("a note above what can be heard does not come back at full level as a wrong lower one", () => {
  const wave = render([...Array.from({length: 16}, (_, i) => [0, 0xFF30 + i, i < 8 ? 0xFF : 0]), [0, 0xFF1A, 0x80], [0, 0xFF1C, 0x20], [0, 0xFF1D, 0xFE], [0, 0xFF1E, 0x87]], 1).wave; // 32768 Hz
  const pulse = render([[0, 0xFF12, 0xF0], [0, 0xFF11, 0x80], [0, 0xFF13, 0xFE], [0, 0xFF14, 0x87]], 1).pulse1; // 65536 Hz
  assert.ok(db(wave, 22050) < -22, "wave " + db(wave, 22050)); assert.ok(db(pulse, 22050) < -22, "pulse " + db(pulse, 22050));
  const low = render([[0, 0xFF12, 0xF0], [0, 0xFF11, 0x80], [0, 0xFF13, 0x00], [0, 0xFF14, 0x86]], 1).pulse1; // 256 Hz
  assert.ok(Math.abs(db(low, 22050) - 20 * Math.log10(0.25)) < 0.3, "an ordinary note keeps its level: " + db(low, 22050));
});

test("switching a channel, its side or the volume while it is silent makes no sound", () => {
  const o = render([[0.1, 0xFF21, 0x08], [0.1, 0xFF23, 0x80], [0.2, 0xFF25, 0x77], [0.3, 0xFF25, 0xFF], [0.4, 0xFF24, 0x11], [0.5, 0xFF21, 0], [0.6, 0xFF1A, 0x80]], 1);
  for (const p of GB_PARTS) assert.ok(o[p].every(x => x === 0), p);
});

test("a song that never writes the wave memory still has its wave instrument; one written with the power off is kept", () => {
  const start = t => [[t, 0xFF1A, 0x80], [t, 0xFF1C, 0x20], [t, 0xFF1D, 0], [t, 0xFF1E, 0x86]];
  assert.ok(db(render(start(0), 0.5).wave) > -30);
  const flat = Array.from({length: 16}, (_, i) => [0.02, 0xFF30 + i, i < 8 ? 0xFF : 0x00]);
  const a = render([[0.01, 0xFF26, 0], ...flat, [0.03, 0xFF26, 0x80], [0.03, 0xFF24, 0x77], [0.03, 0xFF25, 0xFF], ...start(0.04)], 0.5).wave;
  const b = render([...flat, ...start(0.04)], 0.5).wave;
  assert.deepEqual(a.slice(4000), b.slice(4000));
});

test("the live player and the whole render are one: a song with its own speed and a wave it asks for", async () => {
  const bytes = makeRawGBS([...ramp, ...set(0x1A, 0x80), RET], [...set(0x06, 210), ...when([0xF0, 0x26, 0xCB, 0x57, 0x20], [...set(0x1B, 192), ...set(0x1C, 0x20), ...set(0x1D, 0), ...set(0x1E, 0xC6)]), RET], {tac: 4, tma: 192});
  const M = {parseGBS, createGbsRun, gbsFrames, createGbsStream, reconstruct, primeLead}, g = parse(bytes);
  const st = RUNNERS.gbs.streamRun(M, g, 1, 2, {sampleRate: 32000});
  assert.ok(Math.abs(st.seconds - 2) < 0.02, "as long as asked, at the song's own speed: " + st.seconds);
  const cap = runGBS(g, 1, 2), r = createGbApuRenderer({sampleRate: 32000, frameSec: cap.frameSec});
  r.push(cap.apuLog);
  const whole = r.render(st.frames), live = [];
  for (let at = 0; at < st.frames; at += 777) live.push(...st.render(Math.min(777, st.frames - at)).wave);
  assert.deepEqual(Float32Array.from(live), whole.wave); assert.ok(db(whole.wave) > -30);
});

test("songs already on a device: the ones the old reader heard wrong are read again once; the others and other systems are not", async () => {
  const plain = makeScriptGBS([[1, 0xFF12, 0xF0], [1, 0xFF13, 0], [1, 0xFF14, 0x86], [60, 0xFF12, 0xF0], [60, 0xFF13, 0x40], [60, 0xFF14, 0x86], [120, 0xFF12, 0]]);
  assert.equal(await gbsReadsAgain(parse(plain), 1, 5), false); assert.equal(await gbsReadsAgain(parse(asksFirst()), 1, 5), true);
  const app = await createApp({edition: "player", idb: makeFakeIdb()});
  app.context.setTimeout = setTimeout; app.context.clearTimeout = clearTimeout;
  const files = ["gbs/gbs", "gbs/notes", "nsf/nsf", "nsf/notes", "nsf/midi-write"], M = {};
  for (const f of files) for (const [k, v] of Object.entries(await import("../tools/" + f + ".mjs"))) if (!(k in M)) M[k] = v;
  Object.assign(M, await import("../tools/gbs/notes.mjs"));
  app.context.__M = M; app.context.__a = asksFirst(); app.context.__p = plain;
  app.run("chipModules.cache = Object.assign(chipModules.cache || {}, {gbs: __M}); S.capWorkerOff = true");
  await app.run(`(async () => {
    await kvOpen();
    const was = [{name: "pulse1", notes: [{t: 0, d: 96, p: 60, v: 90, ch: 0}]}];
    let i = 0;
    for (const [dir, b, bytes] of [["asks", "a-song", __a], ["asks", "his-title", __a], ["plain", "b-song", __p]]) {
      const k = "albums/game-boy/" + dir + "/" + b + ".mid";
      draftWrite(k, {savedStamp: 0, dirty: true, title: "His " + b, order: ++i, composerUser: "Him", effectUser: "song", capture: true, notesRev: 1, ppq: 96, timesig: [4, 4], tempos: [{tick: 0, sec: 0, usq: 500000}], tracks: was});
      songLS.setItem("ff1roll-notes-" + k, JSON.stringify([{b1: 9, q1: 1, b2: null, q2: null, text: "loop: 5.1"}, {b1: 1, q1: 2, b2: null, q2: null, text: "his note"}]));
      songLS.setItem(loudCacheSlot(k), JSON.stringify({lufs: -9, peak: 1}));
      await idbNsfPut(dir, bytes, {[b]: {n: 1, secs: 6}}, "gbs");
    }
    draftWrite("albums/genesis/other/c.mid", {title: "Genesis", capture: true, ppq: 96, timesig: [4, 4], tempos: [], tracks: was});
  })()`);
  const read = async (dir, b) => JSON.parse(await app.run(`(async () => { const k = "albums/game-boy/${dir}/${b}.mid", d = await draftRead(k), r = await idbNsfGet("${dir}"); return JSON.stringify({title: d.title, order: d.order, composer: d.composerUser, mine: d.effectUser, rev: d.readRev, tracks: d.tracks.map(t => t.name + ":" + t.notes.length), n: r.tracks["${b}"].n, secs: r.tracks["${b}"].secs, loud: songLS.getItem(loudCacheSlot(k)), anns: JSON.parse(songLS.getItem("ff1roll-notes-" + k) || "[]").map(x => x.text)}); })()`));
  assert.equal(await app.run("impReaderBackfill()"), 2);
  for (const [b, order] of [["a-song", 1], ["his-title", 2]]) {
    const x = await read("asks", b);
    assert.deepEqual([x.title, x.order, x.composer, x.mine, x.rev, x.n, x.loud], ["His " + b, order, "Him", "song", 2, 1, null]);
    assert.ok(x.tracks.length === 1 && /wave/i.test(x.tracks[0]) && +x.tracks[0].split(":")[1] > 1, "its wave notes are in: " + x.tracks);
    assert.ok(x.anns.includes("his note") && x.secs > 0);
  }
  const p = await read("plain", "b-song");
  assert.deepEqual([p.rev, p.tracks, p.secs, p.loud, p.anns], [2, ["pulse1:1"], 6, null, ["loop: 5.1", "his note"]], "marked; its loudness is measured again");
  assert.equal(app.run(`JSON.parse(songLS.getItem("ff1roll-draft-albums/genesis/other/c.mid")).readRev`), undefined);
  app.run("idbNsfGet = async () => { throw new Error('opened again'); }");
  assert.equal(await app.run("impReaderBackfill()"), 0, "once");
});

// Six songs: 1, 3 and 6 a plain note; 2 and 4 play by a driver that asks first; 5 the same, one short sound and no more
const sixSongs = () => {
  const note = [...set(0x12, 0xF0), ...set(0x13, 0x40), ...set(0x14, 0x86)], isSong = i => [0xF0, 0x80, 0xFE, i, 0x20];
  const idle = body => when([0xF0, 0x26, 0xCB, 0x57, 0x20], body), wave = [...set(0x1B, 192), ...set(0x1C, 0x20), ...set(0x1D, 0), ...set(0x1E, 0xC6)];
  const b = makeRawGBS([0xE0, 0x80, ...ramp, ...set(0x1A, 0x80), RET], [...[0, 2, 5].flatMap(i => when(isSong(i), note)), ...[1, 3].flatMap(i => when(isSong(i), idle(wave))),
    ...when(isSong(4), idle(when([0xF0, 0x81, 0xFE, 0, 0x20], [...wave, ...set(0x81, 1)]))), RET]);
  b[4] = 6;
  return b;
};
const player = async () => {
  const app = await createApp({edition: "player", idb: makeFakeIdb()}), M = {};
  app.context.setTimeout = setTimeout; app.context.clearTimeout = clearTimeout;
  for (const f of ["gbs/gbs", "gbs/notes", "nsf/nsf", "nsf/notes", "nsf/midi-write"]) for (const [k, v] of Object.entries(await import("../tools/" + f + ".mjs"))) if (!(k in M)) M[k] = v;
  Object.assign(M, await import("../tools/gbs/notes.mjs"));
  app.context.__M = M;
  app.run("chipModules.cache = Object.assign(chipModules.cache || {}, {gbs: __M}); S.capWorkerOff = true");
  await app.run("kvOpen()");
  return app;
};

test("songs the old reader could not hear are told from those it could", async () => {
  const g = parse(sixSongs());
  assert.deepEqual(await Promise.all([1, 2, 3, 4, 5, 6].map(n => gbsLeftOut(g, n, reconstruct))), [false, true, false, true, true, false]);
  // a note, then a second later a wait for the channel to be over: the old reader waited for ever, and its import refused the song
  const wait = parse(makeRawGBS([...set(0x11, 0), ...set(0x12, 0xF0), ...set(0x13, 0x40), ...set(0x14, 0xC6), RET], [0xF0, 0x81, 0x3C, 0xE0, 0x81, ...when([0xFE, 60, 0x20], [0xF0, 0x26, 0xCB, 0x47, 0x20, 0xFA]), RET]));
  assert.equal(await gbsLeftOut(wait, 1, reconstruct), true);
});

test("an album already on a device gets its left-out songs once, in the file's order; a deleted song stays deleted and his songs stay as they are", async () => {
  const app = await player(); app.context.__b = sixSongs();
  await app.run(`(async () => {
    const was = [{name: "pulse1", notes: [{t: 0, d: 96, p: 60, v: 90, ch: 0}]}];
    for (const [b, n, order] of [["his-one", 1, 1], ["his-six", 6, 2]]) draftWrite("albums/game-boy/six/" + b + ".mid", {savedStamp: 0, dirty: true, title: "His " + b, order, src: "six.gbs#" + n, zip: "Six.zip", readRev: 1, capture: true, notesRev: 1, ppq: 96, timesig: [4, 4], tempos: [{tick: 0, sec: 0, usq: 500000}], tracks: was});
    await idbNsfPut("six", __b, {"his-one": {n: 1, secs: 60}, "deleted": {n: 2, secs: 60}, "his-six": {n: 6, secs: 60}}, "gbs");
  })()`);
  const his = () => app.run(`JSON.stringify(["his-one", "his-six"].map(b => { const {readRev, ...d} = JSON.parse(songLS.getItem("ff1roll-draft-albums/game-boy/six/" + b + ".mid")); return d; }))`), before = his();
  app.run("var __put = idbNsfPut; idbNsfPut = async () => { throw new Error('cut short'); }");
  await app.run("impReaderBackfill()");
  app.run("idbNsfPut = __put");
  assert.equal(await app.run("impReaderBackfill()"), 1);
  const list = JSON.parse(app.run(`JSON.stringify(importDraftKeys().map(k => { const d = JSON.parse(songLS.getItem("ff1roll-draft-" + k)); return [k.split("/").pop(), d.order, d.title, d.src, d.zip, d.readRev, d.capture]; }).sort((a, b) => a[1] - b[1]))`));
  assert.deepEqual(list.map(x => x[0]), ["his-one.mid", "track-04.mid", "his-six.mid"], "cut short and done again: still one");
  assert.deepEqual(list[1].slice(2), ["track-04", "six.gbs#4", "Six.zip", 2, true]);
  assert.equal(his(), before);
  assert.equal(JSON.parse(await app.run(`(async () => JSON.stringify((await idbNsfGet("six")).tracks["track-04"].n))()`)), 4, "it plays from the file");
  app.run("idbNsfGet = async () => { throw new Error('opened again'); }");
  assert.equal(await app.run("impReaderBackfill()"), 0, "once");
});

test("an album whose game file is not on the device is known, and nothing is added", async () => {
  const app = await player();
  app.run(`draftWrite("albums/game-boy/bare/a.mid", {title: "A", capture: true, ppq: 96, timesig: [4, 4], tempos: [], tracks: []})`);
  assert.equal(await app.run("impReaderBackfill()"), 0);
  assert.deepEqual(JSON.parse(app.run("JSON.stringify([...S.player.noFile])")), ["game-boy/bare"]);
});
