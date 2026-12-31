// tools/library-test.mjs: every album of a library gets a verdict. Each kind of fault on made-up songs (songFacts and
// the thresholds), then the whole road — zip, the app's import, the player's render, results, report — on the repo's
// own test files. The exact comparison's NES / Game Boy references run only where tools/chip-ref/build.sh built them.
// Run: node tools/run-tests.mjs library-test
import test from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, rmSync, writeFileSync, readFileSync, readdirSync, existsSync, statSync, chmodSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { songFacts, songFaults, albumFaults, cleared, clearedByGame, exactFaults, gameFaults, spread, LIMITS } from "../src/import/song-check.js";
import { runLibrary, engineOf } from "../tools/library-test.mjs";
import { buildReport, reportHtml, sentence, plainError } from "../tools/library-report.mjs";
import { compare, bestCompare, picture, verdict, atItsPace, bySections, gameSound } from "../tools/n64/player-check.mjs";
import { REFS, matchSong } from "../tools/import-audit.mjs";
import { zipOf } from "./helpers/zip-of.mjs";
import { makeTestNSF } from "../tools/nsf/make-test-nsf.mjs";
import { makeTestGBS } from "../tools/gbs/make-test-gbs.mjs";

const RATE = 8000;
// notes [t, d, midi, vel] of two voices as sines; amp(voice, sec) shapes what is heard, not what is written
function song({secs = 40, amp = () => 1, melody = i => 60 + (i * 5) % 12, mute = [], write = null, from = 0} = {}) {
  const notes = [], voices = [];
  for (const [name, base, step] of [["lead", 0, 0.5], ["bass", -24, 1]]) {
    const pcm = new Float32Array(secs * RATE);
    for (let i = 0; i * step < secs; i++) {
      const n = {track: name, t: i * step, d: step * 0.95, p: melody(i) + base, v: 100}; notes.push(n);
      const hz = 440 * 2 ** ((n.p - 69) / 12), a = Math.round(n.t * RATE), k = Math.round(n.d * RATE);
      if (!mute.includes(name) && n.t >= from) for (let j = 0; j < k && a + j < pcm.length; j++) pcm[a + j] = 0.12 * amp(name, (a + j) / RATE) * Math.sin(2 * Math.PI * hz * j / RATE);
    }
    voices.push({name, pcm});
  }
  const L = new Float32Array(secs * RATE); for (const v of voices) for (let i = 0; i < L.length; i++) L[i] += v.pcm[i];
  return {mix: {L, R: L}, voices, notes: write ? write(notes) : notes, rate: RATE};
}
const row = (s, o = {}) => ({title: "A tune", stated: 40, secs: 40, looped: false, effect: false, facts: songFacts(s), ...o});
const ids = r => songFaults(r).map(f => f.id);

test("a sound song has no fault, and one pass of a tune its file counts twice is no short song", () => {
  assert.deepEqual(ids(row(song())), []);
  assert.deepEqual(ids(row(song(), {stated: 90})), []);
});
test("does not open; no sound; no sound for long", () => {
  assert.deepEqual(ids({error: "bad magic"}), ["error"]);
  assert.deepEqual(ids({silent: true, stated: 30}), ["silent"]);
  const slots = albumFaults({}, [{silent: true, stated: 0}, row(song())]);
  assert.deepEqual([slots.verdict, slots.tested], ["good", 1], "an empty slot no playlist names is left out, as the import leaves it out");
  assert.deepEqual(ids(row(song({amp: () => 0}))), ["synth"], "notes and no console sound: the player beeps them");
  assert.deepEqual(ids({noSound: "no instrument table", secs: 30}), ["synth"]);
  assert.deepEqual(ids(row(song({amp: () => 0, write: () => []}))), ["silent"]);
  assert.ok(ids(row(song({amp: (v, t) => t > 10 && t < 22 ? 0 : 1}))).includes("gap"), "12 s of written notes and nothing heard");
  assert.ok(!ids(row(song({amp: (v, t) => t > 10 && t < 13 ? 0 : 1}))).includes("gap"), "a rest of 3 s is music");
});
test("clipping: over the top after the song's gain, or stuck at the voice's ceiling", () => {
  const loud = song({amp: () => 60}); // +17 dB over: past the 12 dB the player takes off at most
  assert.ok(ids(row(loud)).includes("clip"));
  const flat = song({amp: () => 20}); for (const v of flat.voices) v.pcm = v.pcm.map(x => Math.max(-1, Math.min(1, x)));
  assert.ok(ids({...row(flat), facts: songFacts({...flat, flat: true})}).includes("clip"));
  assert.deepEqual(ids(row(song({amp: () => 4}))), [], "a loud song that the gain brings down is fine");
});
test("length far from the file's; a sound effect and the ripper's default length say nothing", () => {
  assert.deepEqual(ids(row(song(), {stated: 200})), ["short"]);
  assert.deepEqual(ids(row(song(), {stated: 200, looped: true})), [], "it loops: the file counts several passes");
  assert.deepEqual(ids(row(song({secs: 60}), {stated: 20, secs: 60})), ["long"]);
  assert.deepEqual(ids(row(song(), {stated: 200, effect: true})), []);
  const rows = Array.from({length: 6}, (_, i) => row(song({melody: k => 60 + (k * (i + 2)) % 11, secs: 30 + i}), {stated: 175, secs: 30 + i}));
  assert.equal(albumFaults({}, rows).verdict, "good", "the same length for every song is a default");
  assert.deepEqual(ids(row(song(), {stated: 300})), [], "and so are five minutes to the second");
});
test("loudness far off: one hit holds a quiet song down", () => {
  const s = song({amp: (v, t) => v === "bass" && t < 0.05 ? 8 : 0.02});
  assert.ok(ids(row(s)).includes("quiet"), JSON.stringify(row(s).facts.lufs));
});
test("a sudden jump of the level the notes do not explain", () => {
  const f = ids(row(song({amp: (v, t) => t < 20 ? 0.2 : 1})));
  assert.deepEqual(f, ["jump"]);
  const written = song({amp: (v, t) => t < 20 ? 0.2 : 1, write: ns => ns.map(n => n.t < 20 ? {...n, v: 20} : n)});
  assert.deepEqual(ids(row(written)), [], "written that way: no fault");
  const byVolume = song({amp: (v, t) => t < 20 ? 0.2 : 1, write: ns => ns.map(n => ({...n, level: t => t < 20 ? 20 : 100}))});
  assert.deepEqual(ids(row(byVolume)), [], "the track's own volume says so");
  assert.deepEqual(ids(row(song({amp: (v, t) => 0.2 + 0.8 * Math.min(1, t / 40)}))), [], "a swell is no jump");
});
test("one note that is a recording of the whole piece is a tune; one that is held, or dies away, is not", () => {
  const one = s => ({...s, notes: [{track: "lead", t: 0, d: 40, p: 60, v: 100}]});
  assert.deepEqual(ids(row(one(song({amp: (v, t) => t % 1 < 0.5 ? 1 : 0.3})))), []);
  assert.deepEqual(ids(row(one(song({amp: (v, t) => Math.exp(-t / 3)})))), ["few-notes"]);
  assert.deepEqual(ids(row(one(song({amp: (v, t) => t < 5 ? (t % 1 < 0.5 ? 1 : 0.3) : 0})))), ["few-notes"], "a jingle and then nothing");
});
test("no notes, notes with no sound, sound with no notes", () => {
  assert.ok(ids(row(song({write: () => []}))).includes("no-notes"));
  assert.deepEqual(ids(row(song({mute: ["bass"]}))), ["mute-voice"]);
  assert.deepEqual(ids(row(song({write: ns => ns.filter(n => n.t < 15)}))), ["unwritten"]);
});
test("an album: one tune under every name (a rip whose songs are not told apart), one length for all, nothing but single notes", () => {
  const same = Array.from({length: 8}, (_, i) => row(song(), {title: "Song " + i, stated: 30 + i * 9}));
  let r = albumFaults({}, same);
  assert.equal(r.verdict, "bad"); assert.equal(r.faults[0].id, "same"); assert.equal(r.faults[0].songs, 8);
  assert.equal(sentence(r.faults[0], r.tested), "Every song plays the same tune, whatever its name says.");
  const mel = i => k => 60 + (k * (i + 2)) % 11;
  const cut = Array.from({length: 8}, (_, i) => row(song({melody: mel(i)}), {stated: 0, secs: 150}));
  assert.equal(albumFaults({}, cut).faults[0].id, "same-length");
  const fine = Array.from({length: 8}, (_, i) => row(song({melody: mel(i)}), {stated: 0, secs: 40 + i}));
  assert.equal(albumFaults({}, fine).verdict, "good");
  const twice = fine.concat([row(song({melody: mel(0)}), {stated: 0, secs: 41})]);
  assert.equal(albumFaults({}, twice).verdict, "good", "one tune under two names is the soundtrack's own");
  const stub = Array.from({length: 4}, () => row(song({secs: 2, write: ns => ns.slice(0, 1)}), {stated: 30, secs: 2}));
  assert.equal(albumFaults({}, stub).faults[0].id, "no-tune");
  assert.equal(albumFaults({}, stub.map(r => ({...r, stated: 2.4}))).verdict, "good", "sounds of one note, as short as their files say");
  assert.equal(albumFaults({error: "x"}, []).verdict, "bad");
});
test("one wrong song does not make a bad album", () => {
  const rows = Array.from({length: 9}, (_, i) => row(song({melody: k => 60 + (k * (i + 2)) % 11}), {stated: 0, secs: 40 + i}));
  const r = albumFaults({}, rows.concat([{error: "x"}]));
  assert.equal(r.verdict, "some"); assert.equal(r.wrong, 1);
});
test("the exact comparison names what differs", () => {
  const v = o => ({voice: 0, sounding: 500, match: 0.95, missing: 0, extra: 0, balanceDb: 0, pitchSemis: 0, pitchFrames: 100, offPitch: 0, ...o});
  const names = ["pulse1", "pulse2", "wave", "noise"], good = {score: 97, driftMs: 0, voices: [v()]};
  const drums = {score: 50, driftMs: 0, voices: [v(), v({voice: 3, match: 0.1, extra: 0.8, balanceDb: 14})]};
  const x = exactFaults([good, drums, drums], names);
  assert.deepEqual([x.low, x.n, x.bad, x.why], [2, 3, true, [{id: "x-drums-loud", songs: 2}]]);
  const other = {...drums, voices: [v({match: 0.4, missing: 0.5})]};
  assert.equal(exactFaults([other, other], names).low, 2);
  assert.equal(exactFaults([{...other, anyVoice: 95}, {...other, anyVoice: 60}], names).low, 1, "the same notes on other voices are no fault");
  assert.equal(exactFaults([{error: "x"}], names), null);
  assert.equal(exactFaults([good, good], names).bad, false);
});
test("spread picks songs from the first to the last", () => {
  assert.deepEqual(spread(3, 12), [0, 1, 2]);
  assert.deepEqual(spread(100, 4), [0, 33, 66, 99]);
  assert.deepEqual(spread(5, 0), [0, 1, 2, 3, 4]);
});
test("words: an extra sound chip is told as one", () => {
  assert.match(plainError("expansion sound chip VRC6 not supported"), /extra sound chip/);
});

test("a folder of zips, all the way: opened by the app's import, rendered by the player, stored, told; again costs nothing", async () => {
  const tmp = mkdtempSync(path.join(tmpdir(), "nr-lt-"));
  try {
    const dir = path.join(tmp, "in"), out = path.join(tmp, "out");
    const { mkdirSync } = await import("node:fs"); mkdirSync(dir);
    writeFileSync(path.join(dir, "made-nes.zip"), zipOf([["made.nsf", makeTestNSF()]]));
    writeFileSync(path.join(dir, "made-gb.zip"), zipOf([["made.gbs", makeTestGBS()]]));
    const vrc = makeTestNSF().slice(); vrc[0x7B] = 1;
    writeFileSync(path.join(dir, "made-vrc6.zip"), zipOf([["made.nsf", vrc]]));
    writeFileSync(path.join(dir, "made-text.zip"), zipOf([["readme.txt", new TextEncoder().encode("no music")]]));
    writeFileSync(path.join(dir, "half.zip.partial"), "x");
    const before = readdirSync(dir).map(f => f + statSync(path.join(dir, f)).mtimeMs).join();
    const quiet = {out, log: () => {}, minutes: 5};
    const a = await runLibrary(dir, quiet);
    assert.equal(a.left, 0); assert.ok(a.measured >= 2);
    assert.deepEqual(await runLibrary(dir, quiet), {measured: 0, left: 0, failed: 0}, "nothing changed: nothing measured or opened");
    const r = buildReport({dir, out}), by = Object.fromEntries(r.list.map(x => [x.album, x]));
    assert.equal(r.albums, 4); assert.equal(by["made-nes"].verdict, "good", JSON.stringify(by["made-nes"].faults)); assert.equal(by["made-gb"].verdict, "good", JSON.stringify(by["made-gb"].faults));
    assert.equal(by["made-vrc6"].verdict, "bad"); assert.match(by["made-vrc6"].says[0], /extra sound chip/); assert.equal(by["made-text"].verdict, "bad");
    const html = reportHtml(r);
    assert.match(html, /<b>2<\/b><span>good albums/); assert.match(html, /<b>2<\/b><span>bad albums/); assert.ok(!/undefined|NaN/.test(html));
    assert.equal(readdirSync(dir).map(f => f + statSync(path.join(dir, f)).mtimeMs).join(), before, "the folder is only read");
    const f = path.join(out, "albums", "made-nes.json"), j = JSON.parse(readFileSync(f, "utf8")); // a code change: measured again
    const s = path.join(out, "songs", j.rows[0].key + ".json"); writeFileSync(s, JSON.stringify({...JSON.parse(readFileSync(s, "utf8")), engine: "old"})); writeFileSync(f, JSON.stringify({...j, engine: "old"}));
    assert.equal((await runLibrary(dir, quiet)).measured, 1);
  } finally { rmSync(tmp, {recursive: true, force: true}); }
});

test("NES and Game Boy against their reference emulator: the made-up test files play alike", {skip: !existsSync(REFS.nsf.bin()) && "no reference build (tools/chip-ref/build.sh)"}, async () => {
  const { RUNNERS } = await import("../tools/chip-worker.mjs");
  for (const [kind, bytes, mods] of [["nsf", makeTestNSF(), ["nsf/nsf", "nsf/notes", "nsf/midi-write", "nsf/apu-render"]], ["gbs", makeTestGBS(), ["gbs/gbs", "gbs/apu-render", "nsf/midi-write", "nsf/notes", "gbs/notes"]]]) {
    const M = {}; for (const m of mods) Object.assign(M, await import("../tools/" + m + ".mjs"));
    const r = await matchSong(kind, RUNNERS[kind], M, bytes, "." + kind, 5, 1);
    assert.ok(r.score >= 90, kind + " scored " + r.score + " " + JSON.stringify(r.voices));
  }
});

test("a jump, a gap or a silent voice the real console has too is the music", () => {
  const row = {secs: 60, facts: {jump: {at: 6, db: 9}, gap: {at: 30, sec: 10}}}, x = {score: LIMITS.exactScore, secs: 20, voices: [{missing: 0}, null]};
  assert.equal(cleared({id: "jump"}, row, x), true);
  assert.equal(cleared({id: "gap"}, row, x), false, "the comparison ended before it");
  assert.equal(cleared({id: "mute-voice"}, row, x), true);
  assert.equal(cleared({id: "mute-voice"}, row, {...x, voices: [{missing: 0.9}]}), false);
  assert.equal(cleared({id: "jump"}, row, {...x, score: 50}), false);
  assert.equal(cleared({id: "clip"}, row, x), false);
  assert.equal(cleared({id: "quiet"}, row, {...x, gainDb: 3.4, usual: 3}), true, "as quiet in the game");
  assert.equal(cleared({id: "quiet"}, row, {...x, gainDb: 9, usual: 3}), false, "quieter than the console plays it");
  assert.equal(cleared({id: "quiet"}, row, x), false, "no level measured");
});

// ---- Nintendo 64: held against the game's own sound code (#3837) ----
test("an N64 album nobody compared is not good; a wrong one is bad however clean it sounds; what cannot be compared is said", async () => {
  const tmp = mkdtempSync(path.join(tmpdir(), "nr-lt-"));
  try {
    const dir = path.join(tmp, "in"), out = path.join(tmp, "out"), { mkdirSync } = await import("node:fs");
    for (const d of [dir, path.join(out, "albums"), path.join(out, "exact")]) mkdirSync(d, {recursive: true});
    const rows = [0, 1, 2, 3].map(k => ({...row(song({melody: i => 60 + (i * (5 + k)) % 12})), n: k + 1, title: "Tune " + k, key: "k" + k}));
    const say = (...w) => w.map((s, i) => ({n: i + 1, say: s, ...(s === "not compared" ? {none: true, error: "the emulator did not finish this song"} : {})}));
    const albums = {right: say("good", "good", "good", "good"), wrong: say("not the same music", "not the same music, runs apart", "good", "good"), one: say("good", "good", "good", "good", "runs apart"),
      gap: say("good", "good", "good", "not compared"), never: null, stale: say("good", "good", "good", "good")};
    for (const [a, r] of Object.entries(albums)) {
      writeFileSync(path.join(dir, a + ".zip"), "x");
      writeFileSync(path.join(out, "albums", a + ".json"), JSON.stringify({album: a, title: a, kind: "usf", parts: 1, stamp: "1", engine: "e", rows}));
      if (r) writeFileSync(path.join(out, "exact", "n64-" + a + ".json"), JSON.stringify({engine: a === "stale" ? "old" : engineOf("usf"), stamp: "1", rows: r}));
    }
    const rep = buildReport({dir, out}), by = Object.fromEntries(rep.list.map(x => [x.album, x]));
    assert.deepEqual(Object.keys(albums).map(a => by[a].verdict), ["good", "bad", "some", "unchecked", "unchecked", "unchecked"]);
    assert.deepEqual([rep.good, rep.some, rep.bad, rep.unchecked], [1, 1, 1, 3]);
    assert.deepEqual(by.right.says, []);
    assert.match(by.wrong.says.join(" "), /2 of 4 songs sound different: it is not the same music, and the speed is off/);
    assert.match(by.gap.says.join(" "), /1 song cannot be compared/); assert.match(by.never.says.join(" "), /nobody knows/); assert.match(by.stale.says.join(" "), /Not compared/);
    const html = reportHtml(rep);
    assert.match(html, /1 bad, 3 not compared/); assert.match(html, /never: Not compared/); assert.ok(!/undefined|NaN/.test(html));
  } finally { rmSync(tmp, {recursive: true, force: true}); }
  assert.deepEqual(gameFaults([{say: "refused", error: "x"}, {say: "good"}], 1), {n: 1, low: 0, none: 0, left: 0, why: [], bad: false}, "a song our reader refused is that song's own fault, told elsewhere");
});

test("two sounds side by side: a held end is no second apart; a real other speed is; a short song of Nintendo's driver may be the emulator's 5 % slow", () => {
  const R32 = 32000, tones = (list, secs) => { const x = new Float32Array(secs * R32); for (const [t, d, hz, a = 0.2] of list) for (let i = 0; i < d * R32; i++) { const k = Math.round(t * R32) + i; if (k < x.length) x[k] += a * Math.sin(2 * Math.PI * hz * i / R32) * Math.min(1, i / 200, (d * R32 - i) / 200); } return picture(x, x, R32); };
  const tune = by => Array.from({length: 16}, (_, i) => [i * 0.5 * by, 0.4 * by, 220 * 2 ** ((i * 7 % 12) / 12)]);
  const roll = [...tune(1), ...Array.from({length: 40}, (_, i) => [8 + i * 0.1, 0.08, 330])];
  const same = compare(tones(roll, 14), tones(roll, 14));
  assert.ok(Math.abs(same.drift) <= 10 && same.like > 0.99, JSON.stringify(same));
  const a = tones(tune(1), 9), b = tones(tune(1.0475), 10), full = c => ({lost: [], parts: 1, other: 0, ...c});
  assert.match(verdict(full(bestCompare(a, b, false))), /runs apart|not the same/);
  const ead = bestCompare(a, b, true); assert.ok(ead.slow >= 4 && ead.slow <= 5.5, JSON.stringify(ead));
});

test("a roll of quick strikes rings at the pace of its strikes: it is held against the emulator at the emulator's pace, and only then alike", async () => {
  const R32 = 32000, secs = 6;
  // each strike cuts the one before and starts the wave again: lines at whole multiples of the strikes a second
  const roll = (by, hz) => { const n = Math.round(R32 * 0.0625 * by), x = new Float32Array(secs * R32); for (let i = 0; i < x.length; i++) { const j = i % n, on = i / R32 % (2 * by) < 1.5 * by; x[i] = on ? 0.3 * Math.exp(-j / 6000) * Math.sin(2 * Math.PI * hz * j / R32) : 0; } return picture(x, x, R32); };
  const full = c => ({lost: [], parts: 1, other: 0, ...c}), game = roll(1.045, 72);
  const plain = bestCompare(roll(1, 72), game, true);
  assert.match(verdict(full(plain)), /not the same music/, JSON.stringify(plain));
  const at = await atItsPace(plain, game, async by => roll(by, 72));
  assert.equal(verdict(full(at)), "good", JSON.stringify(at)); assert.deepEqual([at.slow, at.replayed], [4.5, true]);
  const wrong = await atItsPace(bestCompare(roll(1, 107), game, true), game, async by => roll(by, 107));
  assert.notEqual(verdict(full(wrong)), "good", "another drum stays wrong at any pace: " + JSON.stringify(wrong));
});

test("a rip the emulator hangs in is tried with tasks that end at once, and from then on straight away; any other failure is not", {timeout: 100000}, () => {
  const tmp = mkdtempSync(path.join(tmpdir(), "nr-hang-"));
  try {
    const prog = path.join(tmp, "prog"), log = path.join(tmp, "log"), song = {bytes: Uint8Array.from([0x50, 0x53, 0x46, 0x21, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0]), libs: {}, secs: 1, tags: {}};
    writeFileSync(prog, `#!/bin/sh\necho "$3" >> "${log}"\ncase "$3" in *i*) ;; *) exec sleep 30 ;; esac\nprintf 'aaaabbbb' > "$2"\necho 32000\n`); chmodSync(prog, 0o755);
    const rip = {}, x = gameSound(prog, tmp, song, rip, 2500);
    assert.equal(x.L.length, 2); assert.equal(rip.hangs, true);
    gameSound(prog, tmp, song, rip, 2500);
    assert.deepEqual(readFileSync(log, "utf8").trim().split("\n"), ["-", "-i", "-i"]);
    writeFileSync(prog, "#!/bin/sh\nexit 3\n"); assert.throws(() => gameSound(prog, tmp, song, {}, 2500), e => e.code !== "ETIMEDOUT");
  } finally { rmSync(tmp, {recursive: true, force: true}); }
});

test("the game's own sound settles a length and a level the report doubts, and nothing else", () => {
  const game = {say: "good", heard: 52.6, level: 0.5, usual: 0.4}, row = {secs: 52.65, game};
  assert.equal(clearedByGame({id: "long"}, row), true);
  assert.equal(clearedByGame({id: "quiet"}, row), true);
  assert.equal(clearedByGame({id: "clip"}, row), false);
  assert.equal(clearedByGame({id: "long"}, {...row, secs: 90}), false, "only as far as it was heard");
  assert.equal(clearedByGame({id: "quiet"}, {...row, game: {...game, level: 9}}), false);
  for (const g of [null, {...game, say: "runs apart"}, {...game, error: "x"}]) assert.equal(clearedByGame({id: "long"}, {...row, game: g}), false);
});

test("a song that draws its sections by lot is held against the game section by section, and by its worst one", () => {
  const R32 = 32000, tune = (seed, secs) => { const x = new Float32Array(secs * R32); let s = seed; for (let t = 0; t < secs * 4; t++) { s = (s * 1103515245 + 12345) % 2147483648; const hz = 110 * 2 ** (Math.floor(s / 65536) % 36 / 12); for (let i = 0; i < R32 / 4; i++) x[t * R32 / 4 + i] = 0.2 * Math.sin(2 * Math.PI * hz * i / R32) * Math.min(1, i / 200, (R32 / 4 - i) / 200); } return x; };
  const part = [tune(1, 6), tune(2, 8), tune(3, 6), tune(4, 6)], pic = list => { const x = new Float32Array(list.reduce((n, p) => n + p.length, 0)); let at = 0; for (const p of list) { x.set(p, at); at += p.length; } return picture(x, x, R32); };
  const ours = pic(part), at = [0, 6, 14, 20].map(t => Math.round(t / ours.hop)).concat(ours.rows.length), full = c => ({lost: [], parts: 1, other: 0, ...c});
  const game = pic([part[2], part[1], part[1], part[0], part[2], new Float32Array(R32 / 2)]), r = bySections(ours, game, at);
  assert.match(verdict(full(compare(ours, game))), /not the same music/);
  assert.deepEqual(r.sections, [2, 1, 1, 0, 2]); assert.equal(verdict(full(r)), "good", JSON.stringify(r));
  const other = bySections(ours, pic([part[2], tune(9, 8), part[0], new Float32Array(R32 / 2)]), at);
  assert.match(verdict(full(other)), /not the same music/, "one section that is not ours: " + JSON.stringify(other));
  assert.equal(bySections(ours, game, [0, ours.rows.length]), null, "a song of one section draws nothing");
});
