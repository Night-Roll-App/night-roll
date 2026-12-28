// The test of an import, by the app itself (src/import/import-check.js, tools/check-worker.mjs, the rules in
// src/import/song-check.js): made-up albums in the vm, the real worker's handlers behind a stand-in Worker.
// Run: node tools/run-tests.mjs import-check
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createHash } from "node:crypto";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { createApp, makeFakeIdb } from "./harness.mjs";
import { makeTestNSF } from "../tools/nsf/make-test-nsf.mjs";
import { makeScriptGBS } from "../tools/gbs/make-test-gbs.mjs";
import { createCheckState, handleCheckOpen, handleCheckSong } from "../tools/check-worker.mjs";
import { shortSha, sureFault, faultSentence, songFacts } from "../src/import/song-check.js";

const ROOT = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const mods = async list => Object.assign({}, ...await Promise.all(list.map(f => import("../tools/" + f + ".mjs"))));
const tune = (i, n = 24) => Array.from({length: n}, (_, k) => ({t: k * 96, d: 90, p: 60 + (k * (i + 2)) % 11, v: 90, ch: 0}));

// albums: {folder: [{base, notes, bytes, effect?, stated?, secs?, n?, one?: the album's one file}]}
async function player(albums, {hold = false} = {}) {
  const app = await createApp({edition: "player", idb: makeFakeIdb()}), C = app.context, log = {workers: [], songs: 0, held: []};
  Object.assign(C, {setTimeout, clearTimeout, setInterval, clearInterval, structuredClone});
  C.Worker = class {
    constructor(url, o) { this.url = url; this.type = o && o.type; this.st = createCheckState(); this.chain = Promise.resolve(); log.workers.push(this); }
    postMessage(m) {
      const d = structuredClone(m), post = o => setTimeout(() => { if (!this.dead) this.onmessage({data: structuredClone(o)}); });
      if (d.song) log.songs++;
      this.chain = this.chain.then(async () => { if (d.song && hold) await new Promise(r => log.held.push(r)); return d.open ? handleCheckOpen(this.st, d.open, post) : handleCheckSong(this.st, d.song, post); });
    }
    terminate() { this.dead = true; }
  };
  C.__albums = albums;
  C.__base = pathToFileURL(ROOT).href + "/";
  await app.run(`(async () => {
    await kvOpen(); S.APP_BASE = __base;
    for (const [folder, songs] of Object.entries(__albums)) for (const [i, s] of songs.entries()) {
      const kind = {nes: "nsf", "game-boy": "gbs", ps1: "psf", genesis: "vgm"}[folder.split("/")[0]];
      draftWrite("albums/" + folder + "/" + s.base + ".mid", {title: s.title || s.base, order: i + 1, capture: true, effect: s.effect ? {v: EFFECT_V, isEffect: true, reason: "short"} : {v: EFFECT_V}, ppq: 96, timesig: [4, 4], tempos: [{tick: 0, sec: 0, usq: 500000}], tracks: [{name: "pulse1", notes: s.notes}]});
      if (kind !== "vgm") await idbNsfPut(folder.split("/")[1], s.one || null, {[s.base]: {n: s.n || 1, secs: s.secs || 12, ...(s.stated ? {stated: s.stated} : {}), ...(s.bytes ? {bytes: s.bytes} : {})}}, kind);
    }
  })()`);
  return {app, log, say: dir => app.run(`impCheckSay(${JSON.stringify(dir)})`), line: dir => app.run(`impCheckLine(${JSON.stringify(dir)})`),
    rec: dir => JSON.parse(app.run(`songLS.getItem(IMP_CHECKS) || "{}"`))[dir],
    check: dir => app.run(`impCheckAdd(${JSON.stringify(dir)}), impCheckRun(${JSON.stringify(dir)})`)};
}
const until = async (fn, what) => { for (let i = 0; i < 800; i++) { if (fn()) return; await new Promise(r => setTimeout(r, 10)); } assert.fail("timed out: " + what); };
const nes = (n, o = {}) => Array.from({length: n}, (_, i) => ({base: "song-" + (i + 1), notes: tune(i), one: makeTestNSF(), ...o}));
const beeps = (n, from = 0) => Array.from({length: n}, (_, i) => ({base: "beep-" + (i + 1 + from), notes: tune(i + from), bytes: new Uint8Array([80, 83, 70, 1, 9, 9, 9, 9])}));

test("the rules: their hash is SHA-1, and only sure faults are said by the app", () => {
  for (const s of ["", "a", "x".repeat(55), "x".repeat(56), "x".repeat(64), "12:60 13:61 ".repeat(400)]) assert.equal(shortSha(s), createHash("sha1").update(s).digest("hex").slice(0, 16));
  const facts = o => ({notes: 30, noteHash: Math.random() + "", soundSec: 20, notelessSec: 0, gap: {sec: 0}, rest: {sec: 0}, lufs: -16, peak: 0.5, flat: 0, jump: {db: 0}, voices: [], env: Array(100).fill(-20), ...o});
  const row = (o, f) => ({title: Math.random() + "", secs: 40, stated: 0, facts: facts(f), ...o}), good = n => Array.from({length: n}, (_, i) => row({secs: 40 + i}));
  assert.equal(sureFault(good(8)), null);
  assert.equal(sureFault([...good(7), row({}, {env: Array(100).fill(-60), lufs: -60})]), null, "one quiet song is the music");
  assert.equal(sureFault([...good(3), ...Array.from({length: 5}, (_, i) => row({secs: 50 + i}, {env: Array(100).fill(-60), lufs: -60}))]).id, "quiet");
  assert.equal(sureFault([...good(7), row({}, {notes: 1})]), null, "a jingle of one note");
  assert.equal(sureFault([...good(7), row({}, {gap: {sec: 20, at: 5, starts: 9}, jump: {db: 12, at: 3}})]), null, "a pause or a jump: not sure without the console beside it");
  assert.equal(sureFault([...good(7), row({secs: 20, stated: 170})]), null, "one song short of its file's word");
  assert.deepEqual(sureFault([...good(4), row({secs: 20, stated: 170}), row({secs: 21, stated: 171})]).at, [4, 5]);
  assert.deepEqual(sureFault([...good(7), {title: "x", secs: 9, noSound: "why"}]), {id: "synth", at: [7], tested: 8});
});
test("one plain sentence for each fault", () => {
  const S = (id, names, tested, total) => faultSentence(id, names, tested, total);
  assert.equal(S("same", Array(12).fill("x"), 12, 12), "Every song in this album plays the same tune. Retro can’t read this game yet.");
  assert.equal(S("same", Array(9).fill("x"), 12, 12), "9 of the 12 songs in this album play the same tune. Retro can’t read all of this game yet.");
  assert.equal(S("synth", ["A"], 8, 40), "“A” plays with plain beeps. Retro can’t find the instruments of that song yet.");
  assert.equal(S("synth", ["A", "B", "C"], 24, 40), "“A”, “B” and “C” play with plain beeps. Retro can’t find the instruments of those songs yet.");
  assert.equal(S("synth", ["A", "B", "C", "D"], 24, 40), "4 songs in this album play with plain beeps. Retro can’t find the instruments of those songs yet.");
  assert.equal(S("synth", Array(8).fill("x"), 8, 40), "The songs in this album play with plain beeps. Retro can’t find the instruments of this game yet.");
  assert.equal(S("silent", Array(5).fill("x"), 5, 5), "Every song in this album makes no sound. Retro can’t play this game yet.");
  for (const id of ["same", "no-tune", "synth", "silent", "short", "quiet"]) assert.ok(!/undefined|\bnull\b/.test(S(id, ["A", "B"], 8, 9)) && S(id, ["A"], 1, 1).length > 20, id);
});

test("made-up albums: a good one says nothing, one tune under every name, beeps, a few beeping songs; the answer is kept with the album", async () => {
  const quiet = makeScriptGBS([[1, 0xFF12, 0x00]]); // a file that never sounds
  const p = await player({
    "nes/good": nes(11), "nes/same": nes(12, {notes: tune(0)}), "ps1/beeps": beeps(9),
    "game-boy/silent": Array.from({length: 4}, (_, i) => ({base: "s-" + i, notes: tune(i), one: quiet})),
    "nes/stubs": nes(4, {notes: tune(0, 1), secs: 2}), "genesis/kept-no-file": Array.from({length: 4}, (_, i) => ({base: "g-" + i, notes: tune(i)})),
  });
  await p.check("nes/good");
  assert.equal(p.say("nes/good"), ""); assert.equal(p.rec("nes/good").ok, 1); assert.equal(p.line("nes/good"), "", "nothing at all for a good album");
  assert.equal(p.log.songs, 8, "a few songs of it"); assert.ok(p.log.workers.every(w => w.dead), "its worker is gone"); assert.match(p.log.workers[0].url, /tools\/check-worker\.mjs/);
  await p.check("nes/same");
  assert.equal(p.say("nes/same"), "Every song in this album plays the same tune. Retro can’t read this game yet."); assert.equal(p.log.songs, 8, "its notes say so: nothing is rendered");
  await p.check("ps1/beeps");
  assert.equal(p.say("ps1/beeps"), "The songs in this album play with plain beeps. Retro can’t find the instruments of this game yet.");
  assert.equal(p.app.run("S.infoFull"), "Beeps: " + p.say("ps1/beeps"), "said once by itself");
  await p.check("game-boy/silent");
  assert.match(p.say("game-boy/silent"), /^Every song in this album (plays with plain beeps|makes no sound)/);
  await p.check("nes/stubs"); assert.match(p.say("nes/stubs"), /only one or two notes/);
  await p.check("genesis/kept-no-file"); assert.equal(p.say("genesis/kept-no-file"), ""); assert.equal(p.rec("genesis/kept-no-file"), undefined, "its sound cannot be tested: nothing is claimed");
});
test("a few wrong songs: more of the album is tested, and they are named; removed or renamed since, the sentence follows; effects are not tested", async () => {
  const good = f => ({...f, one: undefined}), nsf = makeTestNSF();
  const album = Array.from({length: 20}, (_, i) => ({base: "s-" + i, title: "Song " + i, notes: tune(i), one: nsf}));
  album[0] = {...album[0], bytes: new Uint8Array(200)}; album[1] = {...album[1], bytes: new Uint8Array(200)}; album[2] = {...album[2], effect: true, bytes: new Uint8Array(200)};
  const p = await player({"nes/few": album.map(x => x.bytes ? good(x) : x)});
  await p.check("nes/few");
  assert.equal(p.say("nes/few"), "“Song 0” and “Song 1” play with plain beeps. Retro can’t find the instruments of those songs yet.");
  p.app.run(`songLS.removeItem(draftStoreKey("albums/nes/few/s-0.mid"))`);
  await until(() => !/Song 0/.test(p.say("nes/few")), "the removed song leaves the sentence");
  assert.match(p.say("nes/few"), /^“Song 1” plays/);
});
test("the test waits for silence, ends the moment music starts, goes on where it was, and never touches the sound", async () => {
  const p = await player({"nes/good": nes(9)}, {hold: true}), run = s => p.app.run(s);
  let sounds = 0; p.app.context.__sound = () => { sounds++; };
  run(`S.audio = null; impCheckAdd("nes/good"); S.playing = true; impCheckTick(1000); impCheckTick(99000)`);
  assert.equal(p.log.workers.length, 0, "music plays");
  run(`S.playing = false; impCheckTick(100000)`); assert.equal(p.log.workers.length, 0, "it only just stopped");
  run(`impCheckTick(100000 + QUIET_MS)`);
  await until(() => p.log.held.length === 1, "the first song"); p.log.held.shift()();
  await until(() => p.log.held.length === 1, "the second song");
  assert.equal(p.rec("nes/good").tries, 1);
  run(`play.waiting = true; impCheckTick(200000)`);
  assert.ok(p.log.workers[0].dead, "a tap on play ends it, before the first sound"); assert.equal(run("!!S.impCheck.run"), false);
  assert.equal(p.rec("nes/good").tries, 0, "stopped is not died"); assert.equal(p.rec("nes/good").due, 1);
  p.log.held.length = 0;
  run(`play.waiting = false; impCheckTick(300000); impCheckTick(300001 + QUIET_MS)`);
  for (let left = 7; left; left--) { await until(() => p.log.held.length === 1, "song " + left); p.log.held.shift()(); }
  await until(() => p.rec("nes/good").ok, "the end");
  assert.equal(p.log.songs, 9, "the song it had measured is not measured again (8 songs, one of them begun twice)");
  assert.equal(run("S.audio"), null, "no audio context was made");
  const src = readFileSync(path.join(ROOT, "tools", "check-worker.mjs"), "utf8") + readFileSync(path.join(ROOT, "src", "import", "import-check.js"), "utf8").replace(/^\/\/.*$/gm, "");
  assert.ok(!/AudioContext|ensureAudio|S\.audio|createBuffer|\.start\(/.test(src), "nothing here can make a sound");
  run(`impCheckAdd("nes/good"); document.hidden = true; impCheckTick(900000); impCheckTick(990000)`);
  assert.equal(run("!!S.impCheck.run"), false, "not behind another app");
});
test("read again by a better reader: the old verdict goes away and the album is tested again; imported again too; an app that died in it twice leaves it", async () => {
  const p = await player({"nes/fixed": nes(5, {notes: tune(0)}), "nes/heavy": nes(3)}), run = s => p.app.run(s);
  await p.check("nes/fixed"); assert.match(p.say("nes/fixed"), /same tune/);
  run(`impCheckBoot()`); assert.equal(p.rec("nes/fixed").due, undefined, "asked today");
  run(`impCheckBoot(Date.now() + FAULT_AGAIN_MS + 1000)`); assert.equal(p.rec("nes/fixed").due, 1); assert.match(p.say("nes/fixed"), /same tune/, "a day later: tested again, said until then");
  run(`impCheckStale("nes/fixed")`); assert.equal(p.say("nes/fixed"), ""); assert.equal(p.rec("nes/fixed").due, 1);
  p.app.context.__tunes = [0, 1, 2, 3, 4].map(i => tune(i));
  await run(`(async () => { for (let i = 0; i < 5; i++) { const k = "albums/nes/fixed/song-" + (i + 1) + ".mid", d = await draftRead(k); draftWrite(k, {...d, tracks: [{name: "pulse1", notes: __tunes[i]}]}); } })()`);
  await run(`impCheckRun("nes/fixed")`); assert.equal(p.rec("nes/fixed").ok, 1); assert.equal(p.say("nes/fixed"), "");
  run(`impCheckStale("nes/fixed")`); assert.equal(p.rec("nes/fixed").ok, 1, "a good album is left alone");
  run(`songLS.setItem(IMP_CHECKS, JSON.stringify({"nes/heavy": {due: 1, tries: 2}, "nes/gone": {due: 1}}))`);
  const n = p.log.songs; await run(`impCheckRun("nes/heavy")`); assert.equal(p.log.songs, n); assert.equal(p.rec("nes/heavy"), undefined);
  run("impCheckBoot()"); assert.equal(p.rec("nes/gone"), undefined, "an album that went");
  // the reader's own road: capture.js impReaderBackfill calls impCheckStale for a song whose sound changed
  assert.match(readFileSync(path.join(ROOT, "src", "import", "capture.js"), "utf8"), /const quietOff = k => \{[^\n]*impCheckStale\(folderOf\(k\)\)/);
});
test("Test this album: its line, its answer; with music on it waits and says so", async () => {
  const p = await player({"nes/good": nes(9), "nes/same": nes(4, {notes: tune(0)})}), run = s => p.app.run(s);
  assert.ok(run(`playerMenuItems(playerGames().find(g => g.folder === "nes/good")).some(i => i.label === "Test this album")`));
  run(`S.playing = true; impCheckNow("nes/good")`); assert.equal(p.line("nes/good"), "Retro tests this album when the music stops.");
  run(`S.playing = false; impCheckNow("nes/good")`); assert.match(p.line("nes/good"), /^Testing /); assert.equal(p.line("nes/same"), "");
  await until(() => /fine/.test(p.line("nes/good")), "its answer"); assert.equal(p.line("nes/good"), "All fine. Retro tested 8 of its 9 songs.");
  run(`impCheckNow("nes/same")`); await until(() => p.say("nes/same"), "its fault"); assert.equal(p.line("nes/same"), "Tested just now.");
  assert.match(p.line("nes/good"), /fine/, "the other album's answer stays");
  run(`S.playing = true; impCheckNow("nes/same")`); assert.match(p.say("nes/same"), /same tune/, "what is known stays while it waits"); assert.match(p.line("nes/same"), /when the music stops/);
  const meta = f => run(`playerGameMeta(playerGames().find(g => g.folder === "nes/${f}"))`);
  assert.match(meta("same"), / · ⚠$/, "its row in the Library points at it"); assert.doesNotMatch(meta("good"), /⚠/);
});
test("two new albums with a fault are told in one line, once every album was tested", async () => {
  const p = await player({"nes/one": nes(4, {notes: tune(0)}), "nes/two": nes(4, {notes: tune(1)})}), run = s => p.app.run(s);
  run(`S.infoFull = ""; impCheckAdd("nes/one"); impCheckAdd("nes/two")`);
  await run(`impCheckRun("nes/one")`); assert.equal(run("S.infoFull"), "", "one is still to be tested");
  await run(`impCheckRun("nes/two")`); assert.equal(run("S.infoFull"), "Something is wrong with 2 new albums: One, Two. Their pages say what.");
});
test("a real import: the album is noted and tested after it, the finished screen says what is wrong, a good one stays as it was", async () => {
  const p = await player({}), {app} = p, C = app.context, M = await mods(["nsf/nsf", "nsf/notes", "nsf/midi-write", "nsf/apu-render"]);
  C.__M = M; C.__nsf = makeTestNSF();
  app.run(`chipModules.cache = {nsf: __M}; S.capWorkerOff = true; coversScan = () => {}`);
  app.el("impsecs").value = "10";
  await app.run(`impQueueRun([{kind: "nsf", label: "Made Up", count: 1, titles: null, files: [{name: "made-up.nsf", bytes: __nsf}], m3us: []}], openChipAlbum)`);
  const dir = Object.keys(JSON.parse(app.run("songLS.getItem(IMP_CHECKS)")))[0];
  assert.ok(dir && p.rec(dir).due, "noted by the import"); assert.equal(p.log.workers.length, 0, "and not tested during it");
  await app.run(`impCheckRun(${JSON.stringify(dir)})`); assert.equal(p.rec(dir).ok, 1);
  const card = "S.impQueue.albums[0].ui";
  assert.equal(app.run(card + ".wrong.textContent"), ""); assert.equal(app.run(card + ".wrong.style.display"), "none"); assert.equal(app.run(card + ".mark.textContent"), "✓");
  app.run(`songLS.setItem(IMP_CHECKS, JSON.stringify({${JSON.stringify(dir)}: {at: 1, fault: "same", bad: draftKeys().map(k => k.split("/").pop().replace(".mid", "")), tested: draftKeys().length}})); impPlayerPaint()`);
  assert.match(app.run(card + ".wrong.textContent"), /tune/); assert.equal(app.run(card + ".mark.textContent"), "⚠"); assert.equal(app.run(card + ".rows[0].mark.textContent"), "⚠");
});
