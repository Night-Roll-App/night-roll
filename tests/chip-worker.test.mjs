// The render worker is a module the page fetches at run time: a syntax
// error in it never fails a vm test but kills chip audio for EVERY console
// (2026-09-27: a stray brace shipped to the iPad; PS1 songs fell to synth
// because the inline fallback's parse threw too). So: the file must parse,
// and every chip that renders must parse its bytes inline without throwing.
import test from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { createApp } from "./harness.mjs";
import { createStreamState, handleStream, handleWant, handleSeek, handleAdopt, RUNNERS, renderStreamed, planChipRender, loadM, tallyChipRender } from "../tools/chip-worker.mjs";
import { createSpuStream, renderSpu } from "../tools/psx/spu-render.mjs";
import { buildAkaoResult } from "./psx-stream.test.mjs";

test("tools/chip-worker.mjs parses as a module", () => {
  const r = spawnSync(process.execPath, ["--check", "tools/chip-worker.mjs"], {encoding: "utf8"});
  assert.equal(r.status, 0, r.stderr);
});

test("every rendering chip has an inline parse that does not throw (the worker's fallback)", async () => {
  const app = await createApp();
  const kinds = JSON.parse(app.run(`JSON.stringify(Object.keys(CHIPS).filter(k => CHIPS[k].render))`));
  assert.ok(kinds.includes("psf") && kinds.includes("usf") && kinds.includes("spc"), "renderers: " + kinds.join(",")); // nsf/gbs render by the default apu path
  for (const k of ["psf", "usf"]) {
    const ok = app.run(`(() => { try { const p = CHIPS["${k}"].parse({})(new Uint8Array([1, 2, 3]), {libs: {"x.lib": new Uint8Array(1)}}); return !!p.bytes && !!p.libs; } catch (e) { return "threw: " + e.message; } })()`);
    assert.equal(ok, true, k + " parse: " + ok);
  }
});

test("tap preview: the one-note copy carries the tapped pitch in every field a renderer reads", async () => {
  // Rare's renderer pitches from `key`, EAD's from `semitone`, the MIDI from
  // `midi`: a copy that set only some of them played every tap on a Rare
  // song at the track's first pitch (Josh, 2026-09-28: taps "all sounded
  // exactly the same, like the lowest note"). previewOne now delegates the
  // one-note-copy recipe to tools/note-preview.mjs (M.renderOneNote) — the
  // shared helper tools/sounding.mjs's capture-time probe also uses.
  const { previewOne } = await import("../tools/chip-worker.mjs");
  const { renderOneNote } = await import("../tools/note-preview.mjs");
  let seen = null;
  const t = {ch: 5, inst: 63, drum: false, key: 41, midi: 41, semitone: 20, tick: 96, dur: 48, vel: 90};
  const live = {kind: "usf", rate: 32000,
    M: {channelGroups: () => [{name: "ch 5 inst 63", notes: [t], kit: false}], renderOneNote},
    R: {render: async (M, r) => { seen = r.result.notes[0]; return {"ch 5 inst 63": new Float32Array(4)}; }},
    res: {result: {notes: [t], tempos: [], endTick: 144}, seconds: 1}};
  await previewOne(live, {track: "ch 5 inst 63", midi: 72, vel: 100});
  assert.equal(seen.key, 72); assert.equal(seen.midi, 72); assert.equal(seen.semitone, 51);
  assert.equal(seen.tick, 0);
});

test("tap preview: a shifted track's offset converts the roll's pitch back to the renderer's key", async () => {
  // tools/sounding.mjs shifts a track's roll pitch away from the renderer's
  // own key (e.g. −12: the roll shows the sounding pitch, an octave above
  // what the console plays). A tap sends the ROLL's pitch — previewOne must
  // feed the renderer roll_pitch − offset, or the tap sounds an octave wrong.
  const { previewOne } = await import("../tools/chip-worker.mjs");
  const { renderOneNote } = await import("../tools/note-preview.mjs");
  let seen = null;
  const t = {ch: 0, inst: 0, drum: false, key: 60, midi: 60, semitone: 39, tick: 0, dur: 48, vel: 90};
  const live = {kind: "usf", rate: 32000,
    M: {channelGroups: () => [{name: "ch 0 inst 0", notes: [t], kit: false}], renderOneNote},
    R: {render: async (M, r) => { seen = r.result.notes[0]; return {"ch 0 inst 0": new Float32Array(4)}; }},
    res: {result: {notes: [t], tempos: [], endTick: 48}, seconds: 1}};
  await previewOne(live, {track: "ch 0 inst 0", midi: 72, offset: -12, vel: 100}); // roll shows 72 (sounding); the console's own key is 84
  assert.equal(seen.midi, 84); assert.equal(seen.key, 84); assert.equal(seen.semitone, 63);
});

// FF7 (PS1) "You Can Hear the Cry of the Planet" (Josh's ear, 2026-09-30):
// choir/voice tracks sound right in playback, but TAPPING a note plays the
// WRONG instrument. Several of this song's tracks change program mid-track
// ("ch 1 prog 51,46", "ch 2 prog 50,31", ...) — findTemplateNote always took
// the group's FIRST non-drum note, so a tap anywhere in such a track was
// rendered with the FIRST program forever, however far into the track the
// tapped note actually fell.
test("findTemplateNote: without `at`, the group's first note; with `at` in a later program's span, THAT note", async () => {
  const { findTemplateNote } = await import("../tools/note-preview.mjs");
  const early = {ch: 0, program: 51, drum: false, tick: 0, endTick: 400, key: 60, pitch: 60, vel: 90};
  const late  = {ch: 0, program: 46, drum: false, tick: 500, endTick: 900, key: 64, pitch: 64, vel: 90};
  const M = {channelGroups: () => [{name: "ch 1 prog 51,46", notes: [early, late], ch: 0, kit: false}]};
  const first = findTemplateNote(M, "psf", {}, "ch 1 prog 51,46");
  assert.equal(first.program, 51, "no `at`: unchanged — the group's first note");
  const inSecond = findTemplateNote(M, "psf", {}, "ch 1 prog 51,46", 600); // inside `late`'s [500,900) span
  assert.equal(inSecond.program, 46, "`at` inside the SECOND note's span: its program, not the first");
  const nearFirst = findTemplateNote(M, "psf", {}, "ch 1 prog 51,46", 50); // inside `early`'s span
  assert.equal(nearFirst.program, 51, "`at` inside the first note's own span still finds it (not just nearest-by-distance)");
});

test("seqTickOf: a roll tick converts to the sequence's own tick space — PS1 by seq.ppq, N64 by the fixed TICKS_PER_BEAT", async () => {
  const { seqTickOf } = await import("../tools/note-preview.mjs");
  // PS1: makeMidi writes T(tick) = round(tick * 480 / seq.ppq); inverted here
  assert.equal(seqTickOf("psf", {seq: {ppq: 48}}, 6000, 480), 600, "480-ppq roll tick 6000 at a 48-ppq sequence: tick 600");
  assert.equal(seqTickOf("psf", {seq: {}}, 6000, 480), undefined, "no seq.ppq to convert with: undefined, not a guess");
  assert.equal(seqTickOf("psf", {seq: {ppq: 48}}, undefined, 480), undefined, "no tick given: undefined");
  // N64: toMidi writes tick * 480 / TICKS_PER_BEAT (48, fixed) — same scale, no seq.ppq needed
  assert.equal(seqTickOf("usf", {}, 4800, 480), 480, "480-ppq roll tick 4800 at TICKS_PER_BEAT=48: tick 480");
});

// docs/streamed-render-plan.md step 0 (2026-09-30): FFX "Challenge" reproduced
// the worker's peak running far above what it KEEPS — renderSpu/renderN64
// always hand back a stereo pair, so the mono downmix copy briefly coexists
// with the stereo original. A fake stereo runner stands in for R.render's
// return (no real emulator needed to test the tally math itself).
test("tallyChipRender: stereo kept (plan.mono false) — peak equals kept, both at least the stereo bytes", async () => {
  const { tallyChipRender } = await import("../tools/chip-worker.mjs");
  const n = 4000;
  const l = new Float32Array(n).fill(0.5), r = new Float32Array(n).fill(0.1); // plan.mono=false never even asks chipStaticPan — stays stereo regardless of the pan
  const stereoBytes = l.byteLength + r.byteLength;
  const out = tallyChipRender({track: {l, r}}, ["track"], {mono: false});
  assert.equal(out.peakBytes, stereoBytes, "nothing downmixed: peak is exactly the stereo pair");
  assert.equal(out.keptBytes, stereoBytes, "kept the stereo pair whole");
  assert.ok(out.peakBytes >= stereoBytes);
  assert.ok(out.keptBytes <= out.peakBytes);
  assert.ok(out.pcm.track.l === l && out.pcm.track.r === r, "kept the ORIGINAL arrays, no copy made");
});

test("tallyChipRender: an opposite-phase pair (SNES surround) stays stereo even on the mono plan", async () => {
  const { tallyChipRender } = await import("../tools/chip-worker.mjs");
  const n = 4000, l = new Float32Array(n), r = new Float32Array(n);
  for (let i = 0; i < n; i++) { l[i] = Math.sin(i * 0.05); r[i] = -l[i]; }
  const out = tallyChipRender({track: {l, r}}, ["track"], {mono: true});
  assert.ok(out.pcm.track.l === l && out.pcm.track.r === r, "kept the pair: a downmix would erase the inversion");
});

test("tallyChipRender: mono-downmix plan — peak counts BOTH the stereo original and the mono copy", async () => {
  const { tallyChipRender } = await import("../tools/chip-worker.mjs");
  const n = 4000;
  const l = new Float32Array(n).fill(0.5), r = new Float32Array(n).fill(0.5); // centred and static: chipStaticPan reports a stable pan, so this group downmixes
  const stereoBytes = l.byteLength + r.byteLength;
  const out = tallyChipRender({track: {l, r}}, ["track"], {mono: true});
  assert.ok(out.pcm.track instanceof Float32Array, "downmixed to one mono buffer");
  const monoBytes = out.pcm.track.byteLength;
  assert.equal(monoBytes, n * 4, "the mono copy is the track's own length");
  assert.equal(out.keptBytes, monoBytes, "kept = only the mono copy");
  assert.equal(out.peakBytes, stereoBytes + monoBytes, "peak = the stereo original (still held) + the mono copy made alongside it");
  assert.ok(out.peakBytes >= stereoBytes, "peak is at least the stereo bytes it was made from");
  assert.ok(out.keptBytes <= out.peakBytes, "kept never exceeds peak");
  assert.ok(out.peakBytes >= 2.9 * out.keptBytes && out.peakBytes <= 3.1 * out.keptBytes,
    "the plan's own hypothesis (docs/streamed-render-plan.md): stereo->mono peak ≈ 3× kept");
});

test("tallyChipRender: a silent group still counts toward peak (R.render already allocated it) but not toward kept", async () => {
  const { tallyChipRender } = await import("../tools/chip-worker.mjs");
  const n = 4000;
  const silent = new Float32Array(n); // all zero: below the noise floor
  const live = new Float32Array(n).fill(0.5);
  const out = tallyChipRender({quiet: silent, loud: live}, ["quiet", "loud"], {mono: false});
  assert.equal(out.peakBytes, silent.byteLength + live.byteLength, "both groups were allocated by the render, silent or not");
  assert.equal(out.keptBytes, live.byteLength, "only the live group is kept/posted");
  assert.ok(!("quiet" in out.pcm), "a silent voice keeps nothing");
});

test("tap preview: previewOne resolves the template's program/instrument for the page's cache key, from the tapped tick", async () => {
  const { previewOne } = await import("../tools/chip-worker.mjs");
  const { renderOneNote, findTemplateNote, seqTickOf } = await import("../tools/note-preview.mjs");
  const early = {ch: 0, program: 51, drum: false, tick: 0, endTick: 400, key: 60, pitch: 60, cents: 0, vel: 90};
  const late  = {ch: 0, program: 46, drum: false, tick: 500, endTick: 900, key: 64, pitch: 64, cents: 0, vel: 90};
  const live = {kind: "psf", rate: 44100,
    M: {channelGroups: () => [{name: "ch 1 prog 51,46", notes: [early, late], ch: 0, kit: false}], renderOneNote, findTemplateNote, seqTickOf},
    R: {render: async () => ({"ch 1 prog 51,46": new Float32Array(4)})},
    res: {result: {notes: [early, late], seq: {ppq: 48}, tempos: [], endTick: 900}, seconds: 1}};
  // roll tick 6000 at song ppq 480, seq.ppq 48 -> sequence tick 600, inside `late`'s span
  const reply = await previewOne(live, {track: "ch 1 prog 51,46", midi: 64, vel: 100, tick: 6000, ppq: 480});
  assert.ok(reply.pcm, "still renders audio");
  assert.equal(reply.prog, 46, "resolves the SECOND program from the tapped tick, not the first");
  const noTick = await previewOne(live, {track: "ch 1 prog 51,46", midi: 64, vel: 100}); // no tick: e.g. a piano-strip key press
  assert.equal(noTick.prog, undefined, "no tick given: no program resolved either (today's behavior)");
});

// ---- streamed protocol (docs/streamed-render-plan.md step 2) -------------
// A fake "fakestream" chip: parse/run are pure passthroughs (the test's
// `bytes` IS the fixture: {tracks, frames, sampleRate}), so no real module
// loading ever happens — handleStream's own loadM() sees empty files/shared/
// own lists and returns M={}, which the fake runner's `stream` hook doesn't
// touch. The signal is a pure function of absolute frame position (a sine
// per track, scaled by track index) so continuity (prepend-the-kept-tail)
// and a fresh seek+render always agree exactly, and the LAST track is wired
// permanently silent for the omission test.
function makeFakeStream({tracks, frames, sampleRate}) {
  let cursor = 0;
  const valueAt = (ti, f) => ti === tracks.length - 1 ? 0 : (0.2 + 0.05 * ti) * Math.sin((f + ti * 37) * 0.013 * (ti + 1));
  function render(n) {
    const end = Math.min(cursor + n, frames);
    const out = {};
    for (let ti = 0; ti < tracks.length; ti++) {
      const l = new Float32Array(n), r = new Float32Array(n);
      for (let i = 0; i < end - cursor; i++) { const v = valueAt(ti, cursor + i); l[i] = v; r[i] = v * 0.9; }
      out[tracks[ti]] = {l, r};
    }
    cursor = end;
    return out;
  }
  return {
    sampleRate, seconds: frames / sampleRate, frames, tracks: tracks.slice(), render,
    seek(f) { cursor = Math.max(0, Math.min(f, frames)); },
    snapshot() { return {cursor}; },
    restore(s) { cursor = s.cursor; },
  };
}
RUNNERS.fakestream = {
  parse: () => bytes => bytes,
  run: async (M, parsed) => parsed,
  lead: () => 0,
  stream: (M, res, o) => makeFakeStream({tracks: res.tracks, frames: res.frames, sampleRate: o.sampleRate || res.sampleRate}),
};
RUNNERS.fakenostream = { // same shape, deliberately no `stream` hook
  parse: () => bytes => bytes,
  run: async (M, parsed) => parsed,
  lead: () => 0,
};
// Same shape as fakestream, but with a FIXED 30-channel count (chipEstimateTracksW's
// own fixed-count path) independent of the (tiny) `bytes.tracks` fixture — lets
// the plan test below simulate "FFX Challenge" (30 tracks) without actually
// rendering 30 real tracks' worth of PCM (nothing here ever calls render()).
RUNNERS.fakestream30 = {
  parse: () => bytes => bytes,
  run: async (M, parsed) => parsed,
  lead: () => 0,
  stream: (M, res, o) => makeFakeStream({tracks: res.tracks, frames: res.frames, sampleRate: o.sampleRate || res.sampleRate}),
  channels: new Array(30).fill(0),
  stereo: true,
};
const FAKE_MSG = (id, over = {}) => Object.assign({
  id, kind: "fakestream", files: [], shared: [], own: [], v: "",
  bytes: {tracks: ["a", "b", "c"], frames: 2000, sampleRate: 8000}, libs: null,
  secs: 2000 / 8000, rate: 8000, chunkFrames: 256, overlap: 32,
}, over);

test("stream protocol: overlap windows have complementary ramps — adjacent chunks summed over the overlap == the continuous render (within 1e-6)", async () => {
  const bytes = {tracks: ["a", "b", "c"], frames: 2000, sampleRate: 8000};
  const continuous = makeFakeStream(bytes).render(bytes.frames); // one shot, the oracle

  const streams = createStreamState();
  let ready; const chunks = [];
  const post = m => { if (m.ready) ready = m.ready; if (m.chunk) chunks.push(m.chunk); };
  await handleStream(streams, FAKE_MSG("c1", {bytes}), post);
  const total = Math.ceil(ready.frames / 256);
  await handleWant(streams, {id: "c1", gen: 1, from: 0, to: total - 1}, post);
  assert.equal(chunks.length, total, "one chunk per index, in order");

  const recon = {}; for (const name of ready.tracks) recon[name] = {l: new Float32Array(ready.frames), r: new Float32Array(ready.frames)};
  for (const c of chunks) {
    const S = c.idx * 256;
    for (const name of Object.keys(c.tracks)) {
      const t = c.tracks[name];
      for (let i = 0; i < c.frames; i++) { recon[name].l[S + i] += t.l[i]; recon[name].r[S + i] += t.r[i]; }
    }
  }
  for (const name of ready.tracks) {
    for (let i = 0; i < ready.frames; i++) {
      assert.ok(Math.abs(recon[name].l[i] - continuous[name].l[i]) < 1e-6, `${name}.l[${i}]`);
      assert.ok(Math.abs(recon[name].r[i] - continuous[name].r[i]) < 1e-6, `${name}.r[${i}]`);
    }
  }
});

test("stream protocol: out-of-order want triggers seek and still matches the sequential result", async () => {
  const msg = FAKE_MSG("seq");
  const seqStreams = createStreamState(); const seqChunks = [];
  await handleStream(seqStreams, msg, () => {});
  const total = Math.ceil(msg.bytes.frames / msg.chunkFrames);
  await handleWant(seqStreams, {id: "seq", gen: 1, from: 0, to: total - 1}, m => { if (m.chunk) seqChunks.push(m.chunk); });
  const seqChunk5 = seqChunks.find(c => c.idx === 5);

  const oooStreams = createStreamState(); let oooChunk5;
  await handleStream(oooStreams, FAKE_MSG("ooo"), () => {});
  await handleWant(oooStreams, {id: "ooo", gen: 1, from: 5, to: 5}, m => { if (m.chunk) oooChunk5 = m.chunk; }); // first want ever, straight to idx 5: must seek

  assert.equal(oooChunk5.frames, seqChunk5.frames);
  for (const name of Object.keys(seqChunk5.tracks)) {
    assert.deepEqual(Array.from(oooChunk5.tracks[name].l), Array.from(seqChunk5.tracks[name].l), name + ".l");
    assert.deepEqual(Array.from(oooChunk5.tracks[name].r), Array.from(seqChunk5.tracks[name].r), name + ".r");
  }

  // forward a bit (builds a kept tail), then jump BACKWARD — also not "next"
  const backStreams = createStreamState(); const backChunks = [];
  await handleStream(backStreams, FAKE_MSG("back"), () => {});
  await handleWant(backStreams, {id: "back", gen: 1, from: 2, to: 4}, m => { if (m.chunk) backChunks.push(m.chunk); });
  await handleWant(backStreams, {id: "back", gen: 1, from: 0, to: 0}, m => { if (m.chunk) backChunks.push(m.chunk); });
  const backChunk0 = backChunks.find(c => c.idx === 0);
  const seqChunk0 = seqChunks.find(c => c.idx === 0);
  assert.deepEqual(Array.from(backChunk0.tracks.a.l), Array.from(seqChunk0.tracks.a.l), "backward jump matches too");
});

test("stream protocol: a track that's silent in every window is omitted from every chunk", async () => {
  const msg = FAKE_MSG("sil");
  const streams = createStreamState(); const chunks = [];
  await handleStream(streams, msg, () => {});
  const total = Math.ceil(msg.bytes.frames / msg.chunkFrames);
  await handleWant(streams, {id: "sil", gen: 1, from: 0, to: total - 1}, m => { if (m.chunk) chunks.push(m.chunk); });
  assert.equal(chunks.length, total);
  for (const c of chunks) {
    assert.ok("a" in c.tracks && "b" in c.tracks, "live tracks present, idx " + c.idx);
    assert.ok(!("c" in c.tracks), "silent track omitted, idx " + c.idx);
  }
});

test("stream protocol: a stale gen is dropped — a seek mid-want cancels the rest of that want", async () => {
  const msg = FAKE_MSG("gen", {bytes: {tracks: ["a", "b"], frames: 20000, sampleRate: 8000}});
  const streams = createStreamState(); const chunks = [];
  await handleStream(streams, msg, () => {});
  const wantPromise = handleWant(streams, {id: "gen", gen: 1, from: 0, to: 50}, m => { if (m.chunk) chunks.push(m.chunk); });
  // handleWant runs synchronously up to its first yield (after posting chunk 0),
  // then suspends and returns a pending promise — so this runs before chunk 1.
  handleSeek(streams, {id: "gen", gen: 2, idx: 10}, () => {});
  await wantPromise;
  assert.equal(chunks.length, 1, "only the chunk posted before the seek arrived");
  assert.equal(chunks[0].idx, 0);
  assert.equal(chunks[0].gen, 1);
});

test("stream protocol: a preview queued during a long want is answered before the want finishes", async () => {
  const msg = FAKE_MSG("prev", {bytes: {tracks: ["a", "b"], frames: 100000, sampleRate: 8000}, chunkFrames: 2000, overlap: 100});
  const streams = createStreamState();
  const events = [];
  await handleStream(streams, msg, () => {});
  const total = Math.ceil(msg.bytes.frames / msg.chunkFrames); // many chunks -> many yields
  const wantPromise = handleWant(streams, {id: "prev", gen: 1, from: 0, to: total - 1}, m => { if (m.chunk) events.push("chunk:" + m.chunk.idx); });
  const previewPromise = (async () => { // a "preview" competing for the same event loop, one yield of its own
    await new Promise(resolve => setTimeout(resolve, 0));
    events.push("preview-done");
  })();
  await Promise.all([wantPromise, previewPromise]);
  const previewPos = events.indexOf("preview-done");
  assert.ok(previewPos >= 0, "preview resolved at all");
  assert.ok(previewPos < events.length - 1, "preview resolved before the want's very last chunk, not stuck behind the whole want");
});

test("stream protocol: a kind with no `stream` hook, or an unknown kind, replies the fallback error", async () => {
  const replies = [];
  const post = m => replies.push(m);
  await handleStream(createStreamState(), FAKE_MSG("nostream", {kind: "fakenostream"}), post);
  await handleStream(createStreamState(), FAKE_MSG("unknown", {kind: "doesnotexist"}), post);
  assert.deepEqual(replies[0], {stream: {id: "nostream", error: "no stream for fakenostream"}});
  assert.deepEqual(replies[1], {stream: {id: "unknown", error: "no worker runner for doesnotexist"}});
});

// docs/streamed-render-plan.md step 5: {ready}'s own `plan` — the
// hypothetical whole-render verdict for THIS song (planChipRender +
// chipEstimateTracksW, the exact numbers the plain whole-render handler
// below computes for real) — is what index.html's "auto" switch reads to
// decide whether streaming is even worth it. Only present when the
// `{stream:{…}}` request carries a `budget` (chipStreamOpen's own `auto`
// flag, index.html); omitted for an ordinary "on"-mode open, which never
// needs an opinion.
test("stream protocol: {ready}.plan is the hypothetical whole-render plan when a `budget` is given (step 5's auto switch), and null without one", async () => {
  const BUDGET_APP = 600_000_000; // CHIP_BUDGET_APP, index.html — the iPad app's own budget
  const bigFrames = 163 * 48000; // "FFX Challenge": 163 seconds at 48 kHz
  let ready;
  await handleStream(createStreamState(), FAKE_MSG("plan-big", {
    kind: "fakestream30", bytes: {tracks: ["a", "b", "c"], frames: bigFrames, sampleRate: 48000}, rate: 48000, budget: BUDGET_APP,
  }), m => { if (m.ready) ready = m.ready; });
  assert.ok(ready.plan, "a budget was given: the plan comes back");
  assert.deepEqual(ready.plan, planChipRender({tracks: 30, seconds: ready.seconds, sampleRate: 48000, channels: 2, budget: BUDGET_APP, canStream: true}),
    "the SAME numbers planChipRender itself produces for this song");
  assert.equal(ready.plan.mono, true, "30 tracks, 163s, 48kHz stereo busts the iPad budget: this plan DOES downgrade");
  assert.equal(ready.plan.rate, 24000);

  let readyNoBudget;
  await handleStream(createStreamState(), FAKE_MSG("plan-none", {kind: "fakestream30"}), m => { if (m.ready) readyNoBudget = m.ready; });
  assert.equal(readyNoBudget.plan, null, "no budget given (an ordinary \"on\"-mode open): no opinion either way");

  // a small song under the SAME budget: the plan fits as-is (no downgrade) —
  // step 5's auto switch leaves a song like this on the whole-render path
  let readySmall;
  await handleStream(createStreamState(), FAKE_MSG("plan-small", {
    kind: "fakestream30", bytes: {tracks: ["a", "b", "c"], frames: 48000, sampleRate: 48000}, rate: 48000, budget: BUDGET_APP,
  }), m => { if (m.ready) readySmall = m.ready; });
  assert.equal(readySmall.plan.mono, false);
  assert.equal(readySmall.plan.rate, 48000);
  assert.ok(!readySmall.plan.refuse);
});

test("stream protocol: the REAL createSpuStream (PS1 fixture) assembled from windows == renderSpu's own output", async () => {
  const {result, opts} = buildAkaoResult();
  const oracle = await renderSpu(result, opts);
  RUNNERS.realpsx = {
    parse: () => () => ({}),
    run: async () => ({result, ram: opts.ram, table: opts.table, bank: opts.bank, seconds: oracle.seconds}),
    lead: () => 0,
    stream: (M, res, o) => createSpuStream(res.result, {sampleRate: o.sampleRate, ram: res.ram, table: res.table, bank: res.bank, keepSeconds: res.seconds}),
  };
  const streams = createStreamState();
  let ready; const chunks = [];
  const post = m => { if (m.ready) ready = m.ready; if (m.chunk) chunks.push(m.chunk); };
  const C = 4096, O = 256;
  await handleStream(streams, {id: "r1", kind: "realpsx", files: [], shared: [], own: [], v: "", bytes: null, libs: null, secs: oracle.seconds, rate: 44100, chunkFrames: C, overlap: O}, post);
  assert.ok(ready, "the real PS1 stream reports ready");
  const total = Math.ceil(ready.frames / C);
  await handleWant(streams, {id: "r1", gen: 1, from: 0, to: total - 1}, post);

  const recon = {}; for (const name of ready.tracks) recon[name] = {l: new Float32Array(ready.frames), r: new Float32Array(ready.frames)};
  for (const c of chunks) {
    const S = c.idx * C;
    for (const name of Object.keys(c.tracks)) {
      const t = c.tracks[name];
      for (let i = 0; i < c.frames; i++) { recon[name].l[S + i] += t.l[i]; recon[name].r[S + i] += t.r[i]; }
    }
  }
  for (const name of ready.tracks) {
    for (let i = 0; i < ready.frames; i++) {
      assert.ok(Math.abs(recon[name].l[i] - oracle[name].l[i]) < 1e-6, `${name}.l[${i}]`);
      assert.ok(Math.abs(recon[name].r[i] - oracle[name].r[i]) < 1e-6, `${name}.r[${i}]`);
    }
  }
});

// Aeon Battle (FFX, PS2) crashed the iPad's WKWebView (out of memory) — the
// memory budget checked KEPT bytes, but step 0 had already proven the
// worker's PEAK on the mono plan is ~3x kept (the whole stereo render held
// at once + a downmix copy made while it's still referenced). renderStreamed
// fixes this for a stream-capable kind (psf/psf2) by accumulating straight
// into the kept buffers, chunk by chunk, instead of tallying an
// already-whole-rendered `r`. RUNNERS.fakestream's own signal (tests/
// chip-worker.test.mjs, above) has a perfectly constant per-track pan ratio
// (r = l * 0.9) and one permanently-silent track — exactly what a mono-plan
// downmix decision needs.
test("renderStreamed: a chunked mono render keeps peak within 10% of kept — the Aeon Battle crash fix (2026-09-30)", async () => {
  const sampleRate = 8000, seconds = 60, frames = sampleRate * seconds; // 60s: a chunk (1s) is ~1.7% of the total, well under the 10% margin
  const tracks = ["a", "b", "c", "d", "silent"]; // "silent" is wired permanently silent by makeFakeStream's own valueAt rule (the last track)
  const res = {tracks, frames, sampleRate};
  const plan = {mono: true, rate: sampleRate};
  const progresses = [];
  const out = await renderStreamed({}, RUNNERS.fakestream, res, {sampleRate, plan, onProgress: p => progresses.push(p)});
  assert.ok(out.peakBytes <= out.keptBytes * 1.1, `peak ${out.peakBytes} vs kept ${out.keptBytes}`);
  assert.ok(out.keptBytes > 0, "something was actually kept");
  assert.equal("silent" in out.pcm, false, "the permanently-silent track is dropped, same as the whole-render path");
  for (const name of ["a", "b", "c", "d"]) {
    assert.ok(out.pcm[name] instanceof Float32Array, name + ": downmixed to mono (a genuinely static pan)");
    assert.ok(Math.abs(out.pan[name]) <= 1, name + "'s pan is a real number");
  }
  assert.ok(progresses.length > 1 && progresses.at(-1) > 0.99, "progress reaches ~1 across several chunks");
});

test("planChipRender: an Aeon-Battle-sized PS2 render (30+ tracks, ~280s) always reaches a verdict that respects the real budget — never a false 'fits' (2026-09-30)", () => {
  // the real app: psf2 streams (canStream: true) — renderStreamed's own peak
  // guarantee (kept + one chunk) means the ordinary kept-bytes check is
  // already honest for it
  const streamed = planChipRender({tracks: 32, seconds: 280, sampleRate: 48000, channels: 2, budget: 600_000_000, canStream: true});
  assert.ok(streamed.refuse || streamed.bytes <= 600_000_000, "canStream verdict respects the budget: " + JSON.stringify(streamed));

  // a kind with no stream hook yet: the honest (3x-aware) mono check must
  // shrink further or refuse rather than trusting a "mono fits" verdict that
  // would actually crash for real (the ORIGINAL bug — bytes alone said this fits)
  const whole = planChipRender({tracks: 32, seconds: 280, sampleRate: 48000, channels: 2, budget: 600_000_000, canStream: false});
  assert.ok(whole.refuse || whole.bytes <= 600_000_000, "canStream:false verdict respects the budget: " + JSON.stringify(whole));
  if (!whole.refuse && whole.mono) {
    const stereoOriginal = Math.ceil(32 * 2 * whole.rate * 280 * 4); // what a non-streaming render still holds while downmixing
    assert.ok(whole.bytes + stereoOriginal <= 600_000_000, "the REAL peak (kept + the stereo original) fits, not just kept bytes");
  }
});

// loadM (2026-09-30, Aeon Battle crash recovery — open-items.md "2026-09-30
// 21:40"): after the crash, every console song failed "couldn't load module
// tools/ps2/psf2.mjs: Importing a module script failed" ×3 until a full app
// restart — the content process was still recovering, so the FIRST import
// after a crash failed even for a kind never involved in it. One retry with
// a fresh buster, inline, clears a transient failure without needing a
// restart. importFn is a test-only seam (no real file can be made to fail
// once then succeed) — production call sites never pass it, so they always
// get the real dynamic import().
test("loadM: an import that fails once then succeeds retries with a fresh buster — never the identical failed URL", async () => {
  let calls = 0; const seenPaths = [];
  const fakeImport = async path => {
    seenPaths.push(path); calls++;
    if (calls === 1) throw new Error("Importing a module script failed.");
    return {hello: "world"};
  };
  const M = await loadM(["psx/psf"], [], [], "?v=123", fakeImport);
  assert.equal(M.hello, "world", "the retried import's result is used");
  assert.equal(calls, 2, "one retry, not more");
  assert.notEqual(seenPaths[0], seenPaths[1], "the retry uses a fresh buster");
});

test("loadM: when BOTH attempts fail, it still throws, naming the module path", async () => {
  const fakeImport = async () => { throw new Error("boom"); };
  await assert.rejects(() => loadM(["psx/psf"], [], [], "?v=1", fakeImport), /couldn't load module tools\/psx\/psf\.mjs/);
});

test("RUNNERS.nsf: dpcm is a part, planned only for a song whose log uses the sample channel; the render gets the program image", async () => {
  const { chipEstimateTracksW } = await import("../tools/chip-worker.mjs");
  const { dmcUsed } = await import("../tools/nsf/apu-render.mjs");
  assert.deepEqual(RUNNERS.nsf.channels, ["pulse1", "pulse2", "triangle", "noise", "dpcm"]);
  assert.equal(chipEstimateTracksW(RUNNERS.nsf, {apuLog: [{addr: 0x4015, value: 0x0F}]}, {dmcUsed}), 4);
  assert.equal(chipEstimateTracksW(RUNNERS.nsf, {apuLog: [{addr: 0x4015, value: 0x1F}]}, {dmcUsed}), 5);
  let got = null;
  RUNNERS.nsf.render({renderApu: (log, frames, frameSec, o) => { got = o; return {}; }}, {apuLog: [], frames: 1, frameSec: 1, prg: {banked: false}}, {sampleRate: 44100});
  assert.deepEqual(got, {sampleRate: 44100, prg: {banked: false}});
});

test("SNES stereo is web-only: under the stereo budget minimum (the iPad app's 600 MB) the SPC runner renders mono (Josh #216/#221)", async () => {
  const W = await import("../tools/chip-worker.mjs");
  const R = W.RUNNERS.spc;
  assert.equal(R.stereo, true);
  assert.ok(R.stereoBudgetMin > 600_000_000 && R.stereoBudgetMin <= 2_000_000_000, "app budget below, web budget above");
  let seen = null;
  const M = {renderApu: (cap, o) => { seen = o; return {}; }};
  R.render(M, {cap: {}}, {sampleRate: 32000, monoOnly: true});
  assert.equal(seen.stereo, false);
  R.render(M, {cap: {}}, {sampleRate: 32000});
  assert.equal(seen.stereo, true);
});

// ---- fill session (docs/plans/2026-11-29-stream-all-chips.md step 3) ------
// A fake register chip: streamRun hands back makeFakeStream (a pure function of the frame) wrapped to count render
// calls and frames, sequential like the real three (seek throws).
function fakeFillRunner(log) {
  return {
    parse: () => bytes => bytes,
    lead: () => 0.125,
    streamRun: (M, parsed, n, secs, o) => {
      const s = makeFakeStream({tracks: parsed.tracks, frames: parsed.frames, sampleRate: o.sampleRate});
      return {...s, leadSec: 0.125, sequential: true,
        render(k) { log.calls++; log.frames += k; return s.render(k); },
        seek() { throw new Error("sequential"); }, capture: () => ({})};
    },
    channels: ["a", "b", "c"], stereo: true,
  };
}
const FILL_MSG = (id, over = {}) => FAKE_MSG(id, Object.assign({kind: "fakefill", bytes: {tracks: ["a", "b", "c"], frames: 40000, sampleRate: 8000}, secs: 5, chunkFrames: 4000, overlap: 64}, over));
const nextTurn = () => new Promise(r => setTimeout(r, 0));
async function fillUntil(st, cond) { for (let i = 0; i < 10000 && !cond(); i++) await nextTurn(); }

test("fill session: {ready} (fill, factor) comes after the first chunk's frames and before the fill ends; a want ahead of the frontier waits until covered; chunks sum to the continuous render", async () => {
  const log = {calls: 0, frames: 0};
  RUNNERS.fakefill = fakeFillRunner(log);
  const streams = createStreamState(), msgs = [];
  const post = m => msgs.push(m);
  await handleStream(streams, FILL_MSG("f1"), post);
  const ready = msgs.find(m => m.ready).ready, st = streams.get("f1");
  assert.equal(ready.fill, true);
  assert.ok(Number.isFinite(ready.factor) && ready.factor > 0, "factor reported");
  assert.equal(ready.leadSec, 0.125);
  assert.ok(!msgs.some(m => m.filled), "ready before the fill ends");
  assert.ok(st.frontier >= 4064 && st.frontier < 40000, "the first chunk's frames are in: " + st.frontier);
  const total = Math.ceil(40000 / 4000);
  await handleWant(streams, {id: "f1", gen: 1, from: 0, to: total - 1}, post);
  const early = msgs.filter(m => m.chunk).length;
  assert.ok(early >= 1 && early < total, "only the covered chunks at once: " + early);
  await st.fillPromise;
  const chunks = msgs.filter(m => m.chunk).map(m => m.chunk);
  assert.deepEqual(chunks.map(c => c.idx), Array.from({length: total}, (_, i) => i), "every chunk, in order, once");
  assert.ok(msgs.some(m => m.filled), "{filled}");
  assert.ok(msgs.some(m => m.progress && m.progress.id === "f1" && m.progress.frontier > 0), "{progress} with the frontier");
  const fin = msgs.find(m => m.silent && m.silent.final);
  assert.ok(fin && msgs.indexOf(fin) < msgs.findIndex(m => m.filled), "the whole song's silent tracks, just before {filled}");
  assert.deepEqual(fin.silent.names, ["c"], "only the track that never sounds");
  const continuous = makeFakeStream({tracks: ["a", "b", "c"], frames: 40000, sampleRate: 8000}).render(40000);
  for (const name of ["a", "b"]) {
    const acc = new Float32Array(40000);
    for (const c of chunks) { const t = c.tracks[name]; if (t) for (let i = 0; i < c.frames; i++) acc[c.idx * 4000 + i] += t.l[i]; }
    for (let i = 0; i < 40000; i += 7) assert.ok(Math.abs(acc[i] - continuous[name].l[i]) < 1e-6, name + "[" + i + "]");
  }
  assert.equal(log.frames, 40000, "the song rendered exactly once");
});

test("fill session: a want behind the frontier is a copy (no re-render); a seek's new gen clears the queue; {adopt} before {filled} is answered at the end with the kept buffers", async () => {
  const log = {calls: 0, frames: 0};
  RUNNERS.fakefill = fakeFillRunner(log);
  const streams = createStreamState(), msgs = [];
  const post = m => msgs.push(m);
  await handleStream(streams, FILL_MSG("f2"), post);
  const st = streams.get("f2");
  await handleWant(streams, {id: "f2", gen: 1, from: 8, to: 9}, post); // far ahead: queued
  handleSeek(streams, {id: "f2", gen: 2, idx: 0}, post);
  await fillUntil(st, () => st.filled);
  assert.ok(!msgs.some(m => m.chunk && m.chunk.gen === 1), "the stale gen's chunks never came");
  const calls = log.calls;
  await handleWant(streams, {id: "f2", gen: 2, from: 0, to: 2}, post);
  assert.equal(msgs.filter(m => m.chunk && m.chunk.gen === 2).length, 3, "served at once");
  assert.equal(log.calls, calls, "no render for a chunk behind the frontier");
  // a new session: adopt mid-fill
  const msgs2 = [];
  await handleStream(streams, FILL_MSG("f3"), m => msgs2.push(m));
  handleAdopt(streams, {id: "f3"}, m => msgs2.push(m));
  assert.ok(!msgs2.some(m => m.done), "not yet");
  await fillUntil(streams.get("f3") || {filled: true}, () => msgs2.some(m => m.done));
  const done = msgs2.find(m => m.done).done;
  assert.deepEqual(Object.keys(done.pcm).sort(), ["a", "b"], "the silent track dropped");
  const continuous = makeFakeStream({tracks: ["a", "b", "c"], frames: 40000, sampleRate: 8000}).render(40000);
  assert.deepEqual(Array.from(done.pcm.a.l.subarray(0, 500)), Array.from(continuous.a.l.subarray(0, 500)));
  assert.equal(done.leadSec, 0.125);
  assert.ok(!streams.has("f3"), "the session is gone after {done}");
});

test("fill session: a refused plan starts no fill; a kind with streamRun but mode 'window' and no stream hook replies the fallback", async () => {
  const log = {calls: 0, frames: 0};
  RUNNERS.fakefill = fakeFillRunner(log);
  const streams = createStreamState(), msgs = [];
  await handleStream(streams, FILL_MSG("f4", {budget: 1000}), m => msgs.push(m));
  assert.ok(msgs[0].stream && /too big/.test(msgs[0].stream.error), JSON.stringify(msgs[0]));
  assert.equal(log.calls, 0, "nothing rendered");
  await handleStream(streams, FILL_MSG("f5", {mode: "window"}), m => msgs.push(m));
  assert.ok(msgs[1].stream && /no stream/.test(msgs[1].stream.error));
});

test("fill session over the real NES / Game Boy / SNES modules: {done} equals today's whole-render reply for the same song", async () => {
  const { makeTestNSFDpcm } = await import("../tools/nsf/make-test-nsf.mjs");
  const { makeTestGBS } = await import("../tools/gbs/make-test-gbs.mjs");
  const { makeTestSPC } = await import("../tools/spc/make-test-spc.mjs");
  const sets = {
    nsf: [["nsf/nsf", "nsf/notes", "nsf/midi-write", "nsf/apu-render"], [], [], makeTestNSFDpcm, 44100, 2_000_000_000],
    gbs: [["gbs/gbs", "gbs/notes", "gbs/apu-render"], ["nsf/notes", "nsf/midi-write"], ["reconstruct", "toNotesTxt"], makeTestGBS, 44100, 2_000_000_000],
    spc: [["spc/spc", "spc/notes", "?spc/apu-render", "?spc/preview"], ["nsf/notes", "nsf/midi-write"], ["reconstruct", "toNotesTxt"], makeTestSPC, 32000, 600_000_000], // the app's budget: mono
  };
  for (const [kind, [files, shared, own, make, rate, budget]] of Object.entries(sets)) {
    const b = make(), bytes = b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength), secs = 3;
    const R = RUNNERS[kind], M = await loadM(files, shared, own, "");
    const res = await R.run(M, R.parse(M)(bytes.slice(0)), 1, secs, () => {});
    const stereo = !!R.stereo && !(R.stereoBudgetMin && budget < R.stereoBudgetMin);
    const r = await R.render(M, res, {sampleRate: rate, monoOnly: !!R.stereo && !stereo, onProgress: () => {}});
    const names = R.channels.filter(name => !R.optional || !R.optional[name] || R.optional[name](M, res));
    const whole = tallyChipRender(r, names, {mono: false});
    const streams = createStreamState(), msgs = [];
    await handleStream(streams, {id: kind, kind, files, shared, own, v: "", bytes: bytes.slice(0), n: 1, secs, rate, chunkFrames: rate * 2, overlap: 256, budget}, m => msgs.push(m));
    assert.ok(msgs.some(m => m.ready), kind + " ready: " + JSON.stringify(msgs[0]));
    handleAdopt(streams, {id: kind}, m => msgs.push(m));
    await fillUntil({}, () => msgs.some(m => m.done));
    const done = msgs.find(m => m.done).done, filled = msgs.find(m => m.filled).filled;
    assert.deepEqual(Object.keys(done.pcm).sort(), Object.keys(whole.pcm).sort(), kind + " tracks");
    for (const name of Object.keys(whole.pcm)) {
      const a = done.pcm[name], w = whole.pcm[name];
      const eq = (x, y) => x.length === y.length && Buffer.compare(Buffer.from(x.buffer, x.byteOffset, x.byteLength), Buffer.from(y.buffer, y.byteOffset, y.byteLength)) === 0;
      assert.ok(w.l ? eq(a.l, w.l) && eq(a.r, w.r) : eq(a, w), kind + " " + name);
    }
    assert.equal(done.leadSec, R.lead(M, res), kind + " lead");
    assert.equal(filled.wholeLeadSec, filled.leadSec, kind + " the prime's lead is the whole capture's");
  }
});

// ---- per-voice slices (openVoiceStream / voiceSlices, 2026-12-02) -------------------------------------------------
// Night Roll Piano mutes the player's hand voices: a song whose per-voice stems passed the app's 400 MB limit fell
// back to one mixed track (FF7, 16 voices, 149 s). The voices now come a slice at a time from the kind's stream.
const { openVoiceStream, voiceSlices } = await import("../tools/chip-worker.mjs");
function joinSlices(so, opts) {
  const got = {}; for (const name of so.tracks) got[name] = {l: [], r: []};
  let next = opts && opts.from || 0, slices = 0;
  for (const s of voiceSlices(so, opts)) {
    assert.equal(s.at, next, "slices are contiguous"); next += s.frames; slices++;
    assert.deepEqual(s.voices.map(v => v.name), so.tracks, "every voice in every slice, in the stream's order");
    for (const v of s.voices) { assert.equal(v.l.length, s.frames); if (v.r) assert.equal(v.r.length, s.frames); got[v.name].l.push(v.l); got[v.name].r.push(v.r); }
  }
  const cat = parts => { if (parts.some(p => !p)) return null; const n = parts.reduce((a, p) => a + p.length, 0), o = new Float32Array(n); let k = 0; for (const p of parts) { o.set(p, k); k += p.length; } return o; };
  const out = {}; for (const name of so.tracks) out[name] = {l: cat(got[name].l), r: cat(got[name].r)};
  return {voices: out, frames: next, slices};
}
const sameBits = (x, y) => x.length === y.length && Buffer.compare(Buffer.from(x.buffer, x.byteOffset, x.byteLength), Buffer.from(y.buffer, y.byteOffset, y.byteLength)) === 0;
// the two short songs: PS1 (R.stream, createSpuStream) and NES (R.streamRun, emulator and renderer together)
async function voiceSongs() {
  const {result, opts} = buildAkaoResult();
  const psxWhole = await renderSpu(result, opts);
  const psx = {R: {stream: RUNNERS.psf.stream}, M: {createSpuStream}, res: {result, ram: opts.ram, table: opts.table, bank: opts.bank, seconds: psxWhole.seconds}, rate: opts.sampleRate, whole: psxWhole};
  const { makeTestNSFDpcm } = await import("../tools/nsf/make-test-nsf.mjs");
  const files = ["nsf/nsf", "nsf/notes", "nsf/midi-write", "nsf/apu-render"];
  const M = await loadM(files, [], [], ""), R = RUNNERS.nsf, b = makeTestNSFDpcm(), bytes = b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength);
  const res = await R.run(M, R.parse(M)(bytes.slice(0)), 1, 3, () => {});
  const nesWhole = await R.render(M, res, {sampleRate: 44100, onProgress: () => {}});
  const nes = {R, M, parsed: R.parse(M)(bytes.slice(0)), n: 1, secs: 3, rate: 44100, whole: nesWhole};
  return {psx, nes};
}

test("voiceSlices: each voice's slices joined == its whole-voice render, bit for bit (PS1 stream, NES fill stream; any slice size)", async () => {
  const songs = await voiceSongs();
  for (const [label, s] of Object.entries(songs)) {
    for (const [slice, first] of [[777, undefined], [4096, 300]]) {
      const so = openVoiceStream(s.M, s.R, {res: s.res, parsed: s.parsed, n: s.n, secs: s.secs, sampleRate: s.rate});
      assert.ok(so, label + " opens a voice stream");
      const {voices, frames, slices} = joinSlices(so, {slice, first});
      assert.equal(frames, so.frames, label + " every frame once");
      assert.ok(slices > 3, label + " several slices: " + slices);
      let compared = 0;
      for (const name of so.tracks) {
        const w = s.whole[name];
        if (!w) { assert.ok(voices[name].l.every(v => v === 0), label + " " + name + ": absent from the whole render, zeros here"); continue; }
        if (w.l) { assert.ok(sameBits(voices[name].l, w.l) && sameBits(voices[name].r, w.r), label + " " + name + " slice " + slice); }
        else assert.ok(sameBits(voices[name].l, w), label + " " + name + " slice " + slice);
        compared++;
      }
      assert.ok(compared >= 2, label + " voices compared: " + compared);
    }
  }
});

test("voiceSlices: the voices of every slice summed == the mixed render (PS1, NES); a lead skipped by `from` lands on the same samples", async () => {
  const songs = await voiceSongs();
  for (const [label, s] of Object.entries(songs)) {
    const names = Object.keys(s.whole).filter(k => s.whole[k] instanceof Float32Array || (s.whole[k] && s.whole[k].l instanceof Float32Array));
    const N = (s.whole[names[0]].l || s.whole[names[0]]).length;
    const mixL = new Float64Array(N), mixR = new Float64Array(N);
    for (const k of names) { const t = s.whole[k], l = t.l || t, r = t.r || t; for (let i = 0; i < N; i++) { mixL[i] += l[i]; mixR[i] += r[i]; } }
    for (const from of [0, 1234]) {
      const so = openVoiceStream(s.M, s.R, {res: s.res, parsed: s.parsed, n: s.n, secs: s.secs, sampleRate: s.rate});
      let worst = 0, loud = 0;
      for (const sl of voiceSlices(so, {slice: 2048, from})) {
        for (let i = 0; i < sl.frames; i++) {
          let l = 0, r = 0; for (const v of sl.voices) { l += v.l[i]; r += (v.r || v.l)[i]; }
          worst = Math.max(worst, Math.abs(l - mixL[sl.at + i]), Math.abs(r - mixR[sl.at + i]));
          loud = Math.max(loud, Math.abs(l));
        }
      }
      assert.ok(loud > 0.01, label + " the song sounds");
      assert.ok(worst < 1e-5, label + " from " + from + ": the slices sum to the mix within " + worst);
    }
  }
});

test("voiceSlices: a 10-minute 16-voice stereo song (3.7 GB of whole voices) streams with no more than one slice held", async () => {
  const BUDGET = 400e6; // the app's stem limit (nr-render-worker STEM_MAX_BYTES): what a whole-voice render of this song blows through
  const rate = 48000, frames = rate * 600, tracks = Array.from({length: 16}, (_, i) => "v" + i);
  let cursor = 0, allocated = 0;
  const so = { // a synthetic stream: fresh buffers per call, a marker at each voice's own frame so slices can be checked
    sampleRate: rate, frames, seconds: frames / rate, tracks,
    seek(f) { cursor = f; },
    render(n) {
      const out = {};
      tracks.forEach((name, k) => { const l = new Float32Array(n), r = new Float32Array(n); l[0] = (cursor % 997) / 997; r[n - 1] = k / 16; out[name] = {l, r}; allocated += 8 * n; });
      cursor += n; return out;
    },
  };
  assert.ok(tracks.length * 8 * frames > 9 * BUDGET, "the whole voices are far past the budget");
  if (global.gc) global.gc();
  const base = process.memoryUsage().arrayBuffers;
  let peak = 0, maxSlice = 0, seen = 0, n = 0;
  for (const s of voiceSlices(so, {slice: rate * 4})) {
    const bytes = s.voices.reduce((a, v) => a + v.l.byteLength + (v.r ? v.r.byteLength : 0), 0);
    maxSlice = Math.max(maxSlice, bytes);
    assert.equal(s.voices[3].l[0], Math.fround((s.at % 997) / 997), "the slice's own frames");
    seen += s.frames;
    if (++n % 10 === 0) peak = Math.max(peak, process.memoryUsage().arrayBuffers - base);
  }
  assert.equal(seen, frames, "every frame came out");
  assert.equal(allocated, tracks.length * 8 * frames, "the stream rendered the song once");
  assert.equal(maxSlice, tracks.length * 8 * rate * 4, "one slice is all a step hands over: " + maxSlice);
  assert.ok(peak < BUDGET, "array buffers alive while streaming stayed under the budget: " + Math.round(peak / 1e6) + " MB");
});

// ---- PS1 / PS2 fast start (docs/plans/2026-11-29-stream-all-chips.md step 9) ----------------------------------------
// RUNNERS.realpsx (above): the real createSpuStream over the PS1 fixture. With mode "fill" and a budget it fills
// when the whole plan is clean, and its {done} is renderSpu's whole render, bit for bit; a plan that would downgrade
// gets the windowed session.
async function psxFill(budget, extra = {}) {
  const {result, opts} = buildAkaoResult();
  const oracle = await renderSpu(result, opts);
  RUNNERS.realpsx = {
    parse: () => () => ({}),
    run: async () => ({result, ram: opts.ram, table: opts.table, bank: opts.bank, seconds: oracle.seconds}),
    lead: () => 0,
    render: (M, res, o) => renderSpu(res.result, {sampleRate: o.sampleRate, ram: res.ram, table: res.table, bank: res.bank, keepSeconds: res.seconds}),
    stream: (M, res, o) => createSpuStream(res.result, {sampleRate: o.sampleRate, ram: res.ram, table: res.table, bank: res.bank, keepSeconds: res.seconds}),
    channels: null, stereo: true,
  };
  const streams = createStreamState(), msgs = [];
  const C = 2 * 44100, O = 256;
  await handleStream(streams, {id: "p1", kind: "realpsx", files: [], shared: [], own: [], v: "", bytes: null, libs: null, secs: oracle.seconds, rate: 44100, chunkFrames: C, overlap: O, budget, mode: "fill", ...extra}, m => msgs.push(m));
  return {streams, msgs, oracle, C, O};
}
test("PS1 fill: a clean whole plan fills; {ready} after the first chunk; {done} is renderSpu's whole render, bit for bit", async () => {
  const {streams, msgs, oracle} = await psxFill(2_000_000_000);
  const ready = msgs.find(m => m.ready).ready;
  assert.equal(ready.fill, true);
  assert.ok(ready.factor > 0);
  handleAdopt(streams, {id: "p1"}, m => msgs.push(m));
  await fillUntil({}, () => msgs.some(m => m.done));
  const done = msgs.find(m => m.done).done;
  const live = Object.keys(oracle).filter(k => oracle[k] && oracle[k].l && !chipSilentTest(oracle[k]));
  assert.deepEqual(Object.keys(done.pcm).sort(), live.sort(), "the silent groups dropped, as the whole path does");
  for (const name of live) assert.ok(sameBits(done.pcm[name].l, oracle[name].l) && sameBits(done.pcm[name].r, oracle[name].r), name);
  assert.equal(done.leadSec, 0);
});
test("PS1 fill: a whole plan that would downgrade keeps today's window session (its {ready}.plan says why); no budget, no fill", async () => {
  const small = await psxFill(1_000_000); // a budget the fixture's stereo 44.1 kHz render does not fit
  const r1 = small.msgs.find(m => m.ready).ready;
  assert.ok(!r1.fill, "a window");
  assert.ok(r1.plan && (r1.plan.mono || r1.plan.rate !== 44100 || r1.plan.refuse), JSON.stringify(r1.plan));
  const none = await psxFill(undefined);
  assert.ok(!none.msgs.find(m => m.ready).ready.fill, "no budget: the window, as before");
});
const chipSilentTest = v => { for (const a of [v.l, v.r]) for (let i = 0; i < a.length; i += 13) if (Math.abs(a[i]) > 1e-4) return false; return true; };

// AC4, measured on the rendered audio: what the page plays — every chunk at idx × C with its crossfades (chipStreamPump
// lets each run its full C + O frames, so neighbours overlap), then the adopted whole render from a swap frame T
// (chipStreamSwap: the chunk sources stop at T, the whole sources start at T at the same tape position) — against
// the continuous whole render. A tick at a join or a click at T is a difference there.
test("PS1 fill, measured: chunk joins and the mid-play swap to the whole render equal the continuous render (no tick, no click)", async () => {
  const {streams, msgs, C, O} = await psxFill(2_000_000_000);
  const ready = msgs.find(m => m.ready).ready, total = Math.ceil(ready.frames / C);
  await handleWant(streams, {id: "p1", gen: 1, from: 0, to: total - 1}, m => msgs.push(m));
  handleAdopt(streams, {id: "p1"}, m => msgs.push(m));
  await fillUntil({}, () => msgs.some(m => m.done));
  const chunks = msgs.filter(m => m.chunk).map(m => m.chunk), whole = msgs.find(m => m.done).done.pcm;
  assert.equal(chunks.length, total);
  let worstJoin = 0, worstSwap = 0, worst = 0;
  for (const name of Object.keys(whole)) {
    for (const side of ["l", "r"]) {
      const w = whole[name][side], played = new Float32Array(w.length);
      for (const c of chunks) { const t = c.tracks[name]; if (t) for (let i = 0; i < c.frames; i++) played[c.idx * C + i] += t[side][i]; }
      const T = Math.floor(w.length * 0.6) + 17; // the swap, mid-chunk
      played.set(w.subarray(T), T);
      for (let i = 0; i < w.length; i++) {
        const d = Math.abs(played[i] - w[i]);
        worst = Math.max(worst, d);
        if (i % C < O && i >= C) worstJoin = Math.max(worstJoin, d); // inside a crossfade
        if (Math.abs(i - T) < 64) worstSwap = Math.max(worstSwap, d);
      }
    }
  }
  console.log(`AC4 measured (PS1 fixture): worst difference anywhere ${worst.toExponential(2)}, in a chunk join ${worstJoin.toExponential(2)}, at the swap ${worstSwap.toExponential(2)}`);
  assert.ok(worst < 1e-6, "no tick, no click: " + worst);
  assert.equal(worstSwap, 0, "the swap is a hard splice of identical samples");
});

// ---- over-budget register songs (step 8): a window seeked by snapshots ----------------------------------------------
const { seekableStream, SNAP_MAX } = await import("../tools/chip-worker.mjs");
test("seekableStream: any seek, back or ahead, renders what the stream rendered there the first time; a 660 s song keeps at most SNAP_MAX snapshots", () => {
  const mk = () => { const s = makeFakeStream({tracks: ["a", "b"], frames: 66000, sampleRate: 100}); return {...s, sequential: true, dropHistory() {}}; };
  const oracle = mk().render(66000);
  const s = seekableStream(mk());
  for (let at = 0; at < 66000; ) { const n = Math.min(777, 66000 - at); s.render(n); at += n; }
  assert.ok(s.snapshots <= SNAP_MAX && s.snapshots > 8, "bounded: " + s.snapshots);
  for (const f of [65000, 0, 12345, 54321, 54321, 100, 30000]) {
    s.seek(f);
    const r = s.render(500);
    assert.ok(sameBits(r.a.l, oracle.a.l.subarray(f, f + 500)), "seek " + f);
  }
});
test("register window over the real NES / Game Boy / SNES modules: chunks asked out of order (a seek, a loop wrap) equal the same chunks in order", async () => {
  const { makeTestNSF } = await import("../tools/nsf/make-test-nsf.mjs");
  const { makeTestGBS } = await import("../tools/gbs/make-test-gbs.mjs");
  const { makeTestSPC } = await import("../tools/spc/make-test-spc.mjs");
  const sets = {
    nsf: [["nsf/nsf", "nsf/notes", "nsf/midi-write", "nsf/apu-render"], [], [], makeTestNSF, 44100],
    gbs: [["gbs/gbs", "gbs/notes", "gbs/apu-render"], ["nsf/notes", "nsf/midi-write"], ["reconstruct", "toNotesTxt"], makeTestGBS, 44100],
    spc: [["spc/spc", "spc/notes", "?spc/apu-render", "?spc/preview"], ["nsf/notes", "nsf/midi-write"], ["reconstruct", "toNotesTxt"], makeTestSPC, 32000],
  };
  for (const [kind, [files, shared, own, make, rate]] of Object.entries(sets)) {
    const b = make(), bytes = () => b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength), secs = 4, C = Math.round(rate / 4), O = 64;
    const open = async id => { const streams = createStreamState(), msgs = []; await handleStream(streams, {id, kind, files, shared, own, v: "", bytes: bytes(), n: 1, secs, rate, chunkFrames: C, overlap: O, budget: 1000, mode: "window"}, m => msgs.push(m)); return {streams, msgs}; };
    const a = await open(kind + "a");
    const ready = a.msgs.find(m => m.ready).ready;
    assert.ok(ready && !ready.fill, kind + " a window: " + JSON.stringify(a.msgs[0]));
    assert.ok(ready.plan.refuse, kind + " the whole render's verdict");
    const total = Math.ceil(ready.frames / C);
    await handleWant(a.streams, {id: kind + "a", gen: 1, from: 0, to: total - 1}, m => a.msgs.push(m));
    const inOrder = new Map(a.msgs.filter(m => m.chunk).map(m => [m.chunk.idx, m.chunk]));
    assert.equal(inOrder.size, total);
    const z = await open(kind + "z");
    const order = [total - 2, 3, 4, 1, total - 1, 0, 7];
    let gen = 1;
    for (const idx of order) { handleSeek(z.streams, {id: kind + "z", gen: ++gen, idx}, () => {}); await handleWant(z.streams, {id: kind + "z", gen, from: idx, to: idx}, m => z.msgs.push(m)); }
    const got = z.msgs.filter(m => m.chunk).map(m => m.chunk);
    assert.deepEqual(got.map(c => c.idx), order);
    for (const c of got) {
      const want = inOrder.get(c.idx);
      assert.deepEqual(Object.keys(c.tracks).sort(), Object.keys(want.tracks).sort(), kind + " chunk " + c.idx + " tracks");
      for (const name of Object.keys(want.tracks)) {
        const x = c.tracks[name], y = want.tracks[name];
        assert.ok(x.l ? sameBits(x.l, y.l) && sameBits(x.r, y.r) : sameBits(x, y), kind + " chunk " + c.idx + " " + name);
      }
    }
  }
});
