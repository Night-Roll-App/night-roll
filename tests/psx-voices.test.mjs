// PlayStation songs with their own instruments and the right song (to-do
// #3698). All data is made up; each image has the shape of a kind of rip:
// samples loaded away from their header, several songs or banks in one image,
// a table that says which song of a bundle a number means.
import "../tools/vm-flag.mjs";
import { test } from "node:test";
import assert from "node:assert/strict";
import { psfSong, pickSEQ } from "../tools/psx/capture.mjs";
import { findVB, parseVAB, vagPcm } from "../tools/psx/vab.mjs";
import { scanMagic, loadPSFChain, assembleRam } from "../tools/psx/psf.mjs";
import { renderSpu } from "../tools/psx/spu-render.mjs";
import { makeTestVAB, makeExe, makePSF, encodeAdpcm, sine } from "../tools/psx/make-test-seq.mjs";
import { makeScriptGBS } from "../tools/gbs/make-test-gbs.mjs";
import { createApp, makeFakeIdb } from "./harness.mjs";

const le32 = v => [v & 255, (v >>> 8) & 255, (v >>> 16) & 255, (v >>> 24) & 255];
const be16 = v => [v >> 8, v & 255];
const at = o => 0x80000000 + o;
const RAM = 0x200000;
// a SEQ of one channel: program, then a quarter note per key
const seqOf = (keys, program = 0) => new Uint8Array([0x70, 0x51, 0x45, 0x53, 0, 0, 0, 1, ...be16(480), 0x07, 0xA1, 0x20, 4, 2,
  0, 0xC0, program, ...keys.flatMap((k, i) => [0, ...(i ? [] : [0x90]), k, 100, 0x83, 0x60, k, 0]), 0, 0xFF, 0x2F, 0]);
// a bank: program i holds one tone over the keys [min, max] and sample i, a sine loop of its own pitch
const bankOf = (programs, {lengths = null} = {}) => {
  const vags = programs.map((p, i) => encodeAdpcm(sine(200 + 90 * i, 28 * (40 + 8 * i)))), n = programs.length;
  const vh = new Uint8Array(0x820 + n * 0x200 + 0x200), w16 = (o, v) => { vh[o] = v & 255; vh[o + 1] = v >> 8; };
  vh.set([0x70, 0x42, 0x41, 0x56, 7, 0, 0, 0]); w16(0x12, n); w16(0x14, n); w16(0x16, n); vh[0x18] = 127; vh[0x19] = 64;
  programs.forEach(([min, max], i) => {
    vh.set([1, 127, 0, 0, 64], 0x20 + i * 16);
    const o = 0x820 + i * 0x200;
    vh.set([0, 0, 127, 64, 60, 0, min, max], o); w16(o + 16, 0x80FF); w16(o + 18, 0x5FC0); w16(o + 20, i); w16(o + 22, i + 1);
    w16(0x820 + n * 0x200 + (i + 1) * 2, vags[i].length >> 3);
  });
  return {vh, vb: new Uint8Array(vags.flatMap(v => [...v])), vags};
};
const FULL = [0, 127], BANK = bankOf([FULL, FULL, FULL, FULL, FULL]);
const image = parts => { const ram = new Uint8Array(RAM); for (const [o, b] of parts) ram.set(b, o); return ram; };
const notesOf = s => s.result.notes.map(n => n.key);
const bodyIs = (s, vb) => assert.deepEqual([...s.result.vab.body.subarray(0, vb.length)], [...vb]);

test("samples loaded away from their header: the song plays them, not the bytes after the header", async () => {
  const s = psfSong(image([[0x20000, seqOf([60, 64, 67])], [0x60000, BANK.vh], [0x60000 + BANK.vh.length, new Uint8Array(256).fill(0x11)], [0xA0000, BANK.vb]]), [], "t.psf");
  assert.ok(s.renderable);
  bodyIs(s, BANK.vb);
  assert.equal(s.readRev, 1, "an album already on a device is read again");
  const out = await renderSpu(s.result, {sampleRate: 22050});
  assert.ok(Math.max(...Object.values(out).find(t => t && t.l).l) > 0.05, "it sounds");
  const near = psfSong(image([[0x20000, seqOf([60])], [0x60000, BANK.vh], [0x60000 + BANK.vh.length, BANK.vb]]), [], "t.psf");
  assert.equal(near.readRev, 0, "samples after their header were always read right");
});

test("the body: a frame early or late is not taken; one odd sample does not reject the place; a size word between header and body is stepped over", () => {
  const vab = parseVAB(BANK.vh), find = parts => findVB(image([[0x60000, BANK.vh], ...parts]), 0x60000, vab);
  // samples that end on two end frames also "fit" one frame early: the start frames tell
  const twice = bankOf([FULL, FULL, FULL, FULL]); let at0 = 0;
  for (const v of twice.vags) { const e = at0 + v.length; twice.vb[e - 31] |= 1; at0 = e; }
  const early = new Uint8Array(16); early[1] = 1;
  assert.equal(findVB(image([[0x60000, twice.vh], [0xA0000 - 16, early], [0xA0000, twice.vb]]), 0x60000, parseVAB(twice.vh)).offset, 0xA0000);
  const odd = BANK.vb.slice(); odd[BANK.vags[0].length - 15] = 0; // the first sample's last frame has no end flag
  assert.deepEqual(find([[0xA0000, odd]]), {offset: 0xA0000, adjacent: false, how: "4 of 5 samples"});
  assert.equal(find([[0x60000 + BANK.vh.length + 4, odd]]).offset, 0x60000 + BANK.vh.length + 4);
  assert.equal(find([[0xA0000, new Uint8Array(BANK.vb.length).map((_, i) => i * 37)]]), null, "bytes that are no samples");
  const two = bankOf([FULL, FULL]), oddTwo = two.vb.slice(); oddTwo[two.vags[0].length - 15] = 0;
  assert.deepEqual(findVB(image([[0x60000, two.vh], [0x60000 + two.vh.length, oddTwo]]), 0x60000, parseVAB(two.vh)), {offset: 0x60000 + two.vh.length, adjacent: true}, "a small bank stays after its header");
});

test("the rip's parameters: header address, then the samples' address, wherever they lie", () => {
  const cut = BANK.vb.slice(); let end = 0; for (const v of BANK.vags) { end += v.length; } cut.fill(0, end - 32);
  const ram = image([[0x100000, seqOf([60, 62])], [0xFFFF8, [...le32(at(0x120000)), ...le32(at(0x131002))]], [0x120000, BANK.vh], [0x131000, cut]]);
  const r = findVB(ram, 0x120000, parseVAB(BANK.vh));
  assert.deepEqual(r, {offset: 0x131000, adjacent: false, how: "stated"}, "a DMA address has no low two bits");
  // a bank of one sample the ripper cut short: no end flag anywhere, the stated place is all there is
  const one = bankOf([FULL]), part = one.vb.slice(0, 160);
  const s = psfSong(image([[0x100000, seqOf([60])], [0xFFFF8, [...le32(at(0x120000)), ...le32(at(0x120F34))]], [0x120000, one.vh], [0x120F34, part]]), [], "t.psf");
  assert.ok(vagPcm(s.result.vab, 1).pcm.some(x => x));
});

test("several SEQs in the image: the one the rip's parameters name plays; the game's own list of songs names nothing", () => {
  const songs = [[60, 62, 64], [67, 65, 64], [72, 71, 69]], places = [0x110000, 0x112000, 0x114000];
  const with_ = n => image([[0x100380, le32(at(places[0]))], [0x10FFF0, [...le32(at(places[n])), ...le32(at(0x130000)), ...le32(at(0x140000))]],
    ...songs.map((k, i) => [places[i], seqOf(k)]), [0x130000, BANK.vh], [0x140000, BANK.vb]]);
  assert.deepEqual([0, 1, 2].map(n => notesOf(psfSong(with_(n), [], "t.psf"))), songs);
});

// a program with its own two-note test sequences and a bank for effects, then a bundle: bank, samples, songs end to end
const EFFECTS = makeTestVAB(), LONG = [60, 62, 64, 65, 67, 69, 71, 72, 74], TUNES = [LONG, LONG.map(k => k + 1), LONG.map(k => k + 2)];
const bundle = ({number = null, tunes = TUNES, table = true, load = true} = {}) => {
  const seqs = tunes.map(k => { const s = seqOf(k), pad = new Uint8Array(s.length + (s.length & 1)); pad.set(s); return pad; });
  const base = 0x194000, first = base + BANK.vh.length + BANK.vb.length, d = seqs.map((_, i) => seqs.slice(0, i).reduce((n, s) => n + s.length, 0));
  const parts = [[0x10000, le32(at(0xC3208))], [0x5E000, seqOf([60])], [0x5E100, seqOf([62])], [0x4E000, EFFECTS.vh], [0x163000, EFFECTS.vb],
    [base, BANK.vh], [base + BANK.vh.length, BANK.vb], ...seqs.map((s, i) => [first + d[i], s])];
  // song numbers 8, 9 and 20 are the bundle's; a row of 12 bytes: 4 of its own, the bundle, the offset, 4 more
  if (table) [8, 9, 20].slice(0, tunes.length).forEach((n, i) => parts.push([0x77000 + n * 12 + 4, [7, 0, d[i] & 255, d[i] >> 8]]));
  parts.push([0x19000, [...le32(0x3C038007), ...le32(0x24647000)]]);            // lui v1,0x8007; addiu a0,v1,0x7000
  if (number != null) parts.push([0x10004, [number, 0x41, 0x42, 0x43]]);
  if (load) parts.push([0x119D0, [...le32(0x3C048001), ...le32(0x80840004)]]); // lui a0,0x8001; lb a0,4(a0)
  return image(parts);
};
test("a bundle: the song right after a bank's samples plays through that bank, not the program's own test sequence", () => {
  const s = psfSong(bundle({tunes: TUNES.slice(0, 1)}), [], "t.psf");
  assert.deepEqual(notesOf(s), LONG);
  bodyIs(s, BANK.vb);
  assert.equal(s.readRev, 1);
});
test("a bundle of several songs: the number in the image's head goes through the game's own table; without one the first song plays and it is said", () => {
  assert.deepEqual([8, 9, 20].map(number => notesOf(psfSong(bundle({number}), [], "t.psf"))[0]), [60, 61, 62]);
  for (const o of [{number: 9, table: false}, {number: 9, load: false}, {number: 30}]) {
    const p = pickSEQ(bundle(o), scanMagic(bundle(o)));
    assert.equal(p.parsed.sequences[0].events.find(e => e.type === "on").key, 60, JSON.stringify(o));
    assert.match(p.notes.join(), /nothing says which plays/);
  }
});

test("a leftover bank header before the song's bank: the bank that answers the song's notes is used", () => {
  const narrow = bankOf([[10, 12]]);
  const s = psfSong(image([[0x20000, seqOf([60, 64, 67], 3)], [0x50000, narrow.vh], [0x50000 + narrow.vh.length, narrow.vb], [0x60000, BANK.vh], [0x60000 + BANK.vh.length, BANK.vb]]), [], "t.psf");
  assert.equal(s.result.vab.numPrograms, 5);
  assert.equal(s.readRev, 1);
});

test("notes no tone answers are silent on the console: left out and counted, but kept when most of the song finds none", () => {
  const some = bankOf([[60, 127], FULL, FULL, FULL]), rest = [[0x60000, some.vh], [0x60000 + some.vh.length, some.vb]];
  const s = psfSong(image([[0x20000, seqOf([60, 40, 64])], ...rest]), [], "t.psf");
  assert.deepEqual(notesOf(s), [60, 64]);
  assert.ok(s.result.seq.warnings.some(w => /^1 notes that no tone/.test(w)));
  assert.equal(psfSong(image([[0x20000, seqOf([40, 41, 64])], ...rest]), [], "t.psf").result.notes.length, 3);
});

test("a file with notes and no instruments is refused in one plain sentence, and the import shows it", async () => {
  const said = /^this file has the notes but no instruments the app can read, so this song was left out$/;
  assert.throws(() => psfSong(image([[0x20000, seqOf([60, 64])]]), [], "t.psf"), {message: said});
  assert.throws(() => psfSong(image([[0x20000, seqOf([60, 64])], [0x60000, BANK.vh]]), [], "t.psf"), {message: said}, "a header without its samples");
  const app = await createApp({edition: "player"});
  assert.equal(app.run(`impPlainSong("this file has the notes but no instruments the app can read, so this song was left out")`), "This file has the notes but no instruments the app can read, so this song was left out");
  assert.equal(app.run(`impPlainSong("TypeError: this is undefined")`), "Couldn't read this song");
});

test("channels start with the program of their own number, as Sony's library opens a sequence", () => {
  const seq = seqOf([60, 64]); // its one channel sets program 0: moved to channel 3, without that event
  const none = new Uint8Array([...seq.slice(0, 15), 0, 0x93, ...seq.slice(20)]);
  const s = psfSong(image([[0x20000, none], [0x60000, BANK.vh], [0x60000 + BANK.vh.length, BANK.vb]]), [], "t.psf");
  assert.deepEqual(s.result.notes.map(n => [n.ch, n.program]), [[3, 3], [3, 3]]);
  assert.equal(s.readRev, 2, "the older reader played program 0");
});

test("a rip with every sample blanked but the played ones, and its bank past the size the program states", async () => {
  const start = BANK.vags.slice(0, 3).reduce((n, v) => n + v.length, 0), end = start + BANK.vags[3].length;
  const vb = BANK.vb.map((x, i) => i >= start && i < end ? x : 0); // the song plays sample 4 alone
  const parts = [[0x20000, seqOf([60, 64], 3)], [0x60000, BANK.vh], [0x30230, vb]];
  const r = psfSong(image(parts), [], "t.psf");
  bodyIs(r, vb); assert.match(r.result.seq.warnings.join(" "), /samples at 0x80030230.*the samples the song plays fit there/);
  assert.throws(() => psfSong(image([...parts, [0xA0000, vb]]), [], "t.psf"), /no instruments the app can read/, "two places: nothing is guessed");
  // the program's header still says 0x11000 bytes, the bank lies after them
  const exe = makeExe({textStart: 0x80010000, text: image(parts).subarray(0x10000, 0x70000)}); exe.set(le32(0x11000), 0x1C);
  const {ram, ranges} = assembleRam(await loadPSFChain(makePSF(exe, {title: "x"}), () => null, {name: "t.psf"}));
  const s = psfSong(ram, ranges, "t.psf");
  assert.deepEqual([notesOf(s), s.readRev], [[60, 64], 2]);
  const full = makeExe({textStart: 0x80010000, text: image(parts).subarray(0x10000, 0x21000)}); // zeros after the stated size are padding
  assert.equal(assembleRam(await loadPSFChain(makePSF(new Uint8Array([...full, ...new Uint8Array(4096)]), {}), () => null, {name: "t.psf"})).ranges[0].past, undefined);
});

// Albums already on a device, stored as the older reader left them (as tests/n64-rare.test.mjs does for the N64).
test("PlayStation songs an older reader read wrong are read again by themselves; titles, order, his notes and marks stay; a song it read right is only marked", async () => {
  const app = await createApp({edition: "player", idb: makeFakeIdb()});
  app.context.setTimeout = setTimeout; app.context.clearTimeout = clearTimeout;
  const mods = await Promise.all(["psx/psf", "psx/akao", "psx/seq", "psx/vab", "psx/notes", "psx/spu-render", "psx/capture", "psx/smds", "psx/wds", "sounding", "note-preview", "libname"].map(f => import("../tools/" + f + ".mjs")));
  const psf = ram => makePSF(makeExe({textStart: 0x80010000, text: ram.subarray(0x10000, 0x1E0000)}), {title: "x"});
  app.context.__M = Object.assign({}, ...mods);
  app.context.__files = {
    "second-of-three": psf(bundle({number: 9})),
    "right-already": psf(image([[0x20000, seqOf([60, 64])], [0x60000, BANK.vh], [0x60000 + BANK.vh.length, BANK.vb]])),
    "no-instruments": psf(image([[0x20000, seqOf([50, 51])]])),
  };
  app.run("chipModules.cache = Object.assign(chipModules.cache || {}, {psf: __M}); S.capWorkerOff = true");
  const dir = "albums/ps1/made-up/", q = b => JSON.stringify(dir + b + ".mid");
  await app.run(`(async () => {
    await kvOpen();
    let i = 0;
    for (const b of Object.keys(__files)) {
      const k = "${dir}" + b + ".mid";
      draftWrite(k, {savedStamp: 0, dirty: true, title: "His " + b, order: ++i, composerUser: "Him", effectUser: "song", capture: true, notesRev: 1, ppq: 480, timesig: [4, 4], tempos: [{tick: 0, usq: 500000, sec: 0}], tracks: [{name: "old", notes: [{t: 0, d: 480, p: 33, v: 100}]}]});
      songLS.setItem("ff1roll-notes-" + k, JSON.stringify([{b1: 1, q1: 2, b2: null, q2: null, text: "his note"}]));
      songLS.setItem(loudCacheSlot(k), JSON.stringify({lufs: -9, peak: 1}));
      await idbNsfPut("made-up", null, {[b]: {n: 1, secs: 74.5, bytes: __files[b]}}, "psf", {});
    }
  })()`);
  const read = async b => JSON.parse(await app.run(`(async () => { const d = await draftRead(${q(b)}); return JSON.stringify({p: d.tracks.flatMap(t => t.notes.map(n => n.p)), title: d.title, order: d.order, composer: d.composerUser, mine: d.effectUser, rev: d.readRev, anns: JSON.parse(songLS.getItem("ff1roll-notes-" + ${q(b)}) || "[]").map(a => a.text), loud: !!loudCacheGet(${q(b)}, true)}); })()`));
  // a Game Boy album beside it, for an update over both repairs at once: neither re-read stands in the other's way
  const gb = {}; for (const f of ["gbs/gbs", "nsf/nsf", "nsf/notes", "nsf/midi-write", "gbs/notes"]) Object.assign(gb, await import("../tools/" + f + ".mjs"));
  app.context.__G = gb; app.context.__gb = makeScriptGBS([[1, 0xFF12, 0xF0], [1, 0xFF13, 0], [1, 0xFF14, 0x86], [60, 0xFF12, 0]]);
  app.run("chipModules.cache.gbs = {...__G, gbsReadsAgain: undefined}");
  await app.run(`(async () => {
    draftWrite("albums/game-boy/made-up-gb/a.mid", {title: "Gb", capture: true, ppq: 96, timesig: [4, 4], tempos: [{tick: 0, sec: 0, usq: 500000}], tracks: [{name: "pulse1", notes: [{t: 0, d: 96, p: 60, v: 90, ch: 0}]}]});
    await idbNsfPut("made-up-gb", __gb, {a: {n: 1, secs: 6}}, "gbs");
  })()`);
  const gbRev = () => app.run(`JSON.parse(songLS.getItem("ff1roll-draft-albums/game-boy/made-up-gb/a.mid")).readRev`);
  assert.equal(await app.run("impReaderBackfill()"), 1);
  assert.equal(gbRev(), undefined, "an older Game Boy module in the cache: asked again next time, the PlayStation songs are read");
  const [a, b, c] = await Promise.all(Object.keys(app.context.__files).map(read));
  assert.equal(a.p.length, LONG.length, "the second song of the bundle: " + a.p);
  assert.deepEqual([a.title, a.order, a.composer, a.mine, a.rev, a.anns, a.loud], ["His second-of-three", 1, "Him", "song", 2, ["his note"], false]);
  assert.deepEqual([b.p, b.rev, b.loud], [[33], 2, true], "read right all along: nothing of it changes");
  assert.deepEqual([c.p, c.rev, c.title], [[33], 2, "His no-instruments"], "refused now: it stays as it was");
  app.run("chipModules.cache.gbs = __G");
  await app.run("impReaderBackfill()");
  assert.equal(gbRev(), 2, "the Game Boy song is asked too");
  app.run("idbNsfGet = async () => { throw new Error('opened again'); }");
  assert.equal(await app.run("impReaderBackfill()"), 0, "once");
});
