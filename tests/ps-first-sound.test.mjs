// Story night-roll#29 AC1 / AC2: a PS1 and a PS2 song's first sound is ready within 3 s of ▶, measured on this Mac.
// The time is the worker's whole share of the wait, from the song's file bytes: tools/chip-worker.mjs loads the real
// pipeline modules (the page's CHIPS[kind].files), reads the minipsf / minipsf2, then answers as the page asks —
//   fill (the whole render fits as it is): ▶ starts once the fill is the page's cushion (CHIP_FILL_CUSHION_SEC) ahead
//     and filling at CHIP_FILL_CUSHION_FACTOR× real time or better (chip-stream.js chipFillWait);
//   window (it would drop to mono or a lower rate, or not fit: the phone): ▶ starts once the chunks up to the visible
//     horizon (CHIP_STREAM_HORIZON_VISIBLE) are in (chipStreamOpen's premeasure).
// The songs are our own bytes (makeDenseTestPSF / makeDenseTestPSF2): 16 channels, a note every beat on each, so the
// SPU's 24 voices stay busy — a heavier score than most real rips. Run alone (tools/run-tests.mjs runs one file at a
// time): a timing test on a loaded machine measures the load.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { handleStream, handleWant, createStreamState } from "../tools/chip-worker.mjs";
import { makeDenseTestPSF } from "../tools/psx/make-test-seq.mjs";
import { makeDenseTestPSF2 } from "../tools/ps2/make-test-sq.mjs";

const LIMIT_MS = 3000;
const src = f => readFileSync(new URL("../src/audio/" + f, import.meta.url), "utf8");
const STREAM = src("chip-stream.js"), CHIP = src("chip.js");
const num = (text, name) => { const m = text.match(new RegExp("export const " + name + " = ([\\d_.]+)")); assert.ok(m, name); return +m[1].replace(/_/g, ""); };
const CUSHION_SEC = num(STREAM, "CHIP_FILL_CUSHION_SEC"), CUSHION_FACTOR = num(STREAM, "CHIP_FILL_CUSHION_FACTOR");
const CHUNK_SEC = num(STREAM, "CHIP_STREAM_CHUNK_SEC"), OVERLAP = num(STREAM, "CHIP_STREAM_OVERLAP"), HORIZON = num(STREAM, "CHIP_STREAM_HORIZON_VISIBLE");
const BUDGETS = {web: num(CHIP, "CHIP_BUDGET_WEB"), app: num(CHIP, "CHIP_BUDGET_APP"), phone: num(CHIP, "CHIP_BUDGET_PHONE")};
// the page's own module lists and render rate for a kind (CHIPS in src/audio/chip.js)
function chipEntry(kind) {
  const at = CHIP.indexOf("\n  " + kind + ": {magic");
  assert.ok(at > 0, kind + " in CHIPS");
  const body = CHIP.slice(at, CHIP.indexOf("\n  // ", at + 10));
  const list = key => JSON.parse(body.match(new RegExp(key + ": (\\[[^\\]]*\\])"))[1]);
  return {files: list("files"), shared: list("shared"), own: list("own"), rate: +body.match(/renderRate: (\d+)/)[1], fill: /fill: "clean"/.test(body), stream: /\n\s+stream: \(M, res, o\) =>/.test(body)};
}
const nextTurn = () => new Promise(r => setImmediate(r));

// ▶ to first sound, in ms, for one song at one budget; {mode, ms, ready}
async function firstSound(kind, bytes, secs, budget) {
  const c = chipEntry(kind), rate = c.rate, C = CHIP_SEC_FRAMES(rate), streams = createStreamState(), msgs = [];
  // the page's gate (chipStreamOpen: chipFillWanted, CHIPS[kind].stream): without these it waits for the whole render
  assert.ok(c.fill && c.stream, kind + ": CHIPS entry keeps fill \"clean\" and a stream hook");
  assert.match(STREAM, /return "auto"; \/\/ default/, "Chip stream defaults to Auto");
  let frontier = 0, tStart = null;
  const t0 = performance.now();
  const post = m => {
    msgs.push(m);
    if (m.progress) frontier = m.progress.frontier;
  };
  await handleStream(streams, {id: "s", kind, files: c.files, shared: c.shared, own: c.own, v: "", bytes: bytes.buffer, libs: {}, n: 1, secs, rate, chunkFrames: C, overlap: OVERLAP, budget, mode: c.fill ? "fill" : "window"}, post);
  const err = msgs.find(m => m.stream && m.stream.error);
  assert.ok(!err, kind + ": " + (err && err.stream.error));
  const ready = msgs.find(m => m.ready).ready;
  if (ready.fill) {
    // from the song's lead (chipFillWait: chip.lead + fromSec), the device's smallest cushion (chipFillCushionFor)
    const need = Math.min(ready.frames, Math.round((ready.leadSec + CUSHION_SEC) * rate));
    try {
      while (tStart == null) {
        const now = performance.now(), rateX = (frontier / rate) / Math.max(1e-3, (now - t0) / 1000);
        if (frontier >= need && (rateX >= CUSHION_FACTOR || need >= ready.frames)) tStart = now;
        else if (now - t0 > 2 * LIMIT_MS || frontier >= ready.frames) break;
        else await nextTurn();
      }
      await handleWant(streams, {id: "s", gen: 1, from: 0, to: 0}, post); // behind the frontier: served at once
    } finally {
      const st = streams.get("s"); if (st) st.closed = true; // stop the fill: the test is about the start
    }
  } else {
    const last = Math.floor(HORIZON / CHUNK_SEC);
    await handleWant(streams, {id: "s", gen: 1, from: 0, to: last}, post);
    assert.equal(msgs.filter(m => m.chunk).length, last + 1, "the horizon's chunks");
    tStart = performance.now();
  }
  // the song sounds: every channel is in the first chunk (a silent track is dropped from a chunk, and a quiet fixture
  // would render cheaper than a real song)
  for (const m of msgs.filter(m => m.chunk)) assert.ok(Object.keys(m.chunk.tracks).length >= 16, kind + " chunk " + m.chunk.idx + ": " + Object.keys(m.chunk.tracks).length + " sounding tracks");
  assert.ok(msgs.some(m => m.chunk), kind + ": a chunk came");
  assert.ok(tStart != null, kind + ": never ready to start");
  return {mode: ready.fill ? "fill" : "window", ms: tStart - t0, ready};
}
const CHIP_SEC_FRAMES = rate => CHUNK_SEC * rate;

for (const [kind, label, make] of [["psf", "PS1", makeDenseTestPSF], ["psf2", "PS2", makeDenseTestPSF2]]) {
  test(label + ": a 3-minute 16-channel song's first sound is ready within 3 s of Play on every budget (fill on the web, windows on the app and the phone)", async () => {
    const seconds = 180, bytes = make({channels: 16, seconds});
    const modes = {};
    for (const [name, budget] of Object.entries(BUDGETS)) {
      const r = await firstSound(kind, bytes, seconds + 1, budget);
      modes[name] = r.mode;
      console.log(`${label} first sound (${name} budget, ${r.mode}, ${r.ready.tracks.length} tracks, ${Math.round(r.ready.seconds)} s): ${Math.round(r.ms)} ms`);
      assert.ok(r.ready.tracks.length >= 16, "every channel is a track: " + r.ready.tracks.length);
      assert.ok(r.ms < LIMIT_MS, `${label} ${name}: first sound after ${Math.round(r.ms)} ms (limit ${LIMIT_MS})`);
    }
    assert.equal(modes.web, "fill", "the web budget holds it whole: it fills");
    assert.equal(modes.phone, "window", "the phone budget does not: it streams in windows");
  });
  test(label + ": a 10-minute song (over every budget) still starts within 3 s", async () => {
    const seconds = 600, bytes = make({channels: 16, seconds});
    const r = await firstSound(kind, bytes, seconds + 1, BUDGETS.web);
    console.log(`${label} first sound (10 min, ${r.mode}): ${Math.round(r.ms)} ms`);
    assert.ok(r.ready.seconds > 590, "the whole song: " + r.ready.seconds);
    assert.ok(r.ms < LIMIT_MS, `${label}: first sound after ${Math.round(r.ms)} ms (limit ${LIMIT_MS})`);
  });
}
