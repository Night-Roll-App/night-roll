// tests/player-render.test.mjs — the console render under a listener's taps (Josh, iPhone, 2026-11-29, FF6 SPC set:
// a long silence between songs, then after quick Next taps every ▶ waited ~30 s, even a resume, across a relaunch).
// Fake workers answer by hand; the vm clock moves only on tick().
import test from "node:test";
import assert from "node:assert/strict";
import { createApp } from "./harness.mjs";
import { handleStream, createStreamState, RUNNERS } from "../tools/chip-worker.mjs";

const flush = async (n = 8) => { for (let i = 0; i < n; i++) await new Promise(r => setImmediate(r)); };

// a worker that holds every message until the test answers it
const HELD_WORKER = `
  globalThis.__workers = [];
  globalThis.Worker = class {
    constructor() { this.msgs = []; this.dead = false; globalThis.__workers.push(this); }
    postMessage(m) { this.msgs.push(m); }
    terminate() { this.dead = true; }
  };
`;

test("a stream attempt overtaken by Next never renders the song that is open now (it killed that song's own worker: every ▶ after waited 25 s)", async () => {
  const a = await createApp({edition: "player", intervals: true});
  a.run(`
    S.APP_BASE = "http://x/"; chipWorkerAvailable.broken = false;
    localStorage.setItem("ff1roll-chipstream", "auto");
    chipSource = () => Promise.resolve({bytes: new Uint8Array([1]), n: 1, secs: 30, chip: "psf", libs: {}});
    ${HELD_WORKER}
    S.songKey = "albums/ps1/x/a.mid";
    globalThis.__pA = "pending"; chipRenderAuto().then(v => { globalThis.__pA = v; });
  `);
  await flush();
  a.run(`S.songKey = "albums/ps1/x/b.mid"; globalThis.__pB = "pending"; chipRenderAuto().then(v => { globalThis.__pB = v; });`);
  await flush();
  assert.equal(a.run("__workers.length"), 2, "a's stream worker, then b's");
  a.tick(300); // a's watch sees the song change
  await flush();
  a.tick(300);
  await flush();
  assert.equal(a.run("__pA"), false, "a's render gives way");
  assert.equal(a.run("__workers[1].dead"), false, "b's own worker is still running");
  assert.equal(a.run("__workers.length"), 2, "no whole render was started on a's behalf");
  // b's worker answers: b's render completes
  a.run(`const w = __workers[1], m = w.msgs[0].stream;
         w.onmessage({data: {ready: {id: m.id, tracks: ["pulse1"], seconds: 30, sampleRate: m.rate, frames: 30 * m.rate, leadSec: 0, plan: {rate: m.rate, mono: true, channels: 1, bytes: 1}}}});`);
  await flush();
  a.run(`const w = __workers[1]; for (const m of w.msgs) if (m.want) for (let i = m.want.from; i <= m.want.to; i++) w.onmessage({data: {chunk: {id: m.want.id, gen: m.want.gen, idx: i, frames: 4, tracks: {pulse1: new Float32Array(4)}}}});`);
  await flush();
  assert.equal(a.run("__pB"), true, "b streams");
  assert.equal(a.run("chip.key"), "albums/ps1/x/b.mid");
});

test("a render whose worker was replaced settles instead of hanging (chip.rendering never stays stuck)", async () => {
  const a = await createApp({edition: "player", intervals: true});
  a.run(`S.APP_BASE = "http://x/"; chipWorkerAvailable.broken = false; ${HELD_WORKER}
         S.songKey = "albums/snes/x/a.mid";
         globalThis.__p = "pending"; chipRenderInWorker("spc", {bytes: new Uint8Array(1)}, 10, 32000, S.songKey, 250e6).then(v => { globalThis.__p = v; });
         S.chipWorker = {terminate() {}};`); // someone else's worker took the slot
  a.tick(300);
  await flush();
  assert.equal(a.run("__p"), "stale");
});

// inverted 2026-11-29 (docs/plans/2026-11-29-stream-all-chips.md step 6): an SNES song now opens a fill session — one
// emulation, played from its first chunk. The old reason (never emulate twice) stands: a kind that still cannot
// stream is answered "no stream" before running (the worker test below), and a fill IS the whole render.
test("an SNES song opens a fill session under auto: one {stream} (mode fill), no whole render beside it", async () => {
  const a = await createApp({edition: "player", intervals: true});
  a.run(`S.APP_BASE = "http://x/"; chipWorkerAvailable.broken = false; ${HELD_WORKER}
         localStorage.setItem("ff1roll-chipstream", "auto");
         chipSource = () => Promise.resolve({bytes: new Uint8Array([1]), n: 1, secs: 164, chip: "spc", libs: {}});
         S.songKey = "albums/snes/final-fantasy-6/dark-world.mid";
         chipRenderAuto();`);
  await flush();
  assert.equal(a.run("__workers.length"), 1);
  assert.equal(a.run("__workers[0].msgs.length"), 1);
  assert.equal(a.run("__workers[0].msgs[0].stream.kind"), "spc");
  assert.equal(a.run("__workers[0].msgs[0].stream.mode"), "fill");
});

test("worker: a kind with no stream hook answers before running the song", async () => {
  let runs = 0;
  RUNNERS.fakecount = {parse: () => b => b, run: async () => { runs++; return {}; }, lead: () => 0};
  const replies = [];
  await handleStream(createStreamState(), {id: "n", kind: "fakecount", files: [], shared: [], own: [], v: "", bytes: {}, libs: null, secs: 1, rate: 8000, chunkFrames: 64, overlap: 8}, m => replies.push(m));
  assert.deepEqual(replies, [{stream: {id: "n", error: "no stream for fakecount"}}]);
  assert.equal(runs, 0, "the song was never emulated");
  delete RUNNERS.fakecount;
});

test("the memory budget refuses an 11-minute SNES song before emulating it, never inline after a worker refusal, and never again on ▶", async () => {
  const a = await createApp({edition: "player", intervals: true});
  // the phone budget: Dancing Mad (Full), 683 s + its fade, eight voices, mono at the floor rate is ~490 MB
  assert.match(String(a.run(`chipEarlyRefusal("spc", 692, 32000, CHIP_BUDGET_PHONE)`)), /^too big for this device's memory/);
  assert.equal(a.run(`chipEarlyRefusal("spc", 165, 32000, CHIP_BUDGET_PHONE)`), null, "Dark World fits");
  assert.equal(a.run(`chipEarlyRefusal("psf", 9999, 44100, CHIP_BUDGET_PHONE)`), null, "a kind whose track count is per song can't be judged early");
  a.run(`S.APP_BASE = "http://x/"; chipWorkerAvailable.broken = false; ${HELD_WORKER}
         chipRenderBudget = () => CHIP_BUDGET_PHONE;
         chipSource = () => Promise.resolve({bytes: new Uint8Array([1]), n: 1, secs: 691, chip: "spc", libs: {}});
         S.songKey = "albums/snes/final-fantasy-6/dancing-mad-full.mid";
         globalThis.__err = null; chipRender().catch(e => { globalThis.__err = e.message; });`);
  await flush();
  assert.match(String(a.run("__err")), /^too big/);
  assert.equal(a.run("__workers.length"), 0, "no worker, no emulation");
  assert.equal(a.run("chip.refused.has(S.songKey)"), true);
  // a worker's own refusal (a kind judged only after its run) ends there too: no inline render on the page's thread
  a.run(`chipEarlyRefusal = () => null; globalThis.__inline = 0; CHIPS.spc.parse = () => () => { globalThis.__inline++; return {}; };
         S.songKey = "albums/snes/x/long.mid"; globalThis.__err = null; chipRender().catch(e => { globalThis.__err = e.message; });`);
  await flush();
  a.run(`__workers[0].onmessage({data: {error: "too big for this device's memory: 900 MB"}});`);
  await flush();
  assert.match(String(a.run("__err")), /^too big/);
  assert.equal(a.run("__inline"), 0, "the inline fallback never ran");
  // a refused song: opening it again or ▶ starts no render
  a.run(`__workers.length = 0; chip.fail = {key: S.songKey, why: "too big"}; S.song = {ppq: 480, tempos: [{tick: 0, usq: 500000}], timesig: [4, 4], tracks: []};`);
  await a.run("updateChipBtn()");
  await flush();
  assert.equal(a.run("chip.rendering === S.songKey"), false, "no render on open");
  assert.equal(a.run("__workers.length"), 0);
});

// the transport's waits, against a render that never finishes
function stuckRender(a) {
  a.run(`
    Date.now = () => performance.now(); // the waits read Date.now(): onto the fake clock
    S.song = {ppq: 480, tempos: [{tick: 0, usq: 500000, sec: 0}], timesig: [4, 4], tracks: [{name: "voice0", notes: [{t: 0, d: 480, p: 60, v: 100}]}]};
    S.songEndTick = 480 * 64; S.trackState = [{muted: false, solo: false}];
    S.songKey = "albums/snes/x/slow.mid"; S.currentPath = S.songKey; S.songLoading = false;
    chip.rendering = S.songKey; chip.renderPromise = new Promise(() => {}); chip.key = null; chip.resolving = null; chip.fail = null;
  `);
}
const startAfter = async (a, maxMs) => { // fake ms until S.playing, ticking 200 ms at a time
  for (let t = 0; t <= maxMs; t += 200) { if (a.run("S.playing")) return t; a.tick(200); await flush(4); }
  return null;
};

test("▶ waits for a running render once per song: a resume after the wait ran out starts at once", async () => {
  const a = await createApp({edition: "player", intervals: true});
  stuckRender(a);
  a.run("play(0, {noCountIn: true})");
  await flush();
  const first = await startAfter(a, 40000);
  assert.ok(first >= 24000 && first <= 26000, "the first ▶ waits the render out to its cap: " + first);
  a.run("stop()");
  a.run("play(3, {noCountIn: true})");
  await flush();
  assert.ok((await startAfter(a, 40000)) <= 200, "the resume starts at once");
  // a voice already in hand never waits, even with a render marked for the song
  a.run(`stop(); chip.key = S.songKey; chip.pcm = {}; play.waitedKey = null; play(0, {noCountIn: true})`);
  await flush();
  assert.ok((await startAfter(a, 40000)) <= 200);
});

test("player ▶ during the wait shows at once and a second tap cancels it (it began another 25 s wait)", async () => {
  const a = await createApp({edition: "player", intervals: true});
  stuckRender(a);
  a.run("playerToggle()");
  await flush();
  assert.equal(a.run("play.waiting"), true);
  assert.equal(a.run(`document.getElementById("playerplay").classList.contains("on")`), true, "the button took the tap");
  a.run("playerToggle()");
  await flush();
  assert.equal(a.run("play.waiting"), false);
  assert.equal(await startAfter(a, 30000), null, "nothing starts later");
  assert.equal(a.run(`document.getElementById("playerplay").classList.contains("on")`), false);
});

test("the album's next song starts within one 15 s budget, not three waits in a row (up to a minute of silence between songs)", async () => {
  const a = await createApp({edition: "player", intervals: true});
  stuckRender(a);
  a.run(`
    loadSong = async () => {};
    updateChipBtn = async () => {};
    S.albumRun = {album: "queue", list: [["Slow", S.songKey]], idx: 0, passes: 2, gen: 0};
    albumPlayIdx(0);
  `);
  await flush();
  const t = await startAfter(a, 70000);
  assert.ok(t !== null && t <= a.run("ALBUM_WAIT_MS") + 400, "started after " + t + " ms");
});

test("a render that lands while ▶ plays synthesized voices takes over in place", async () => {
  const a = await createApp({edition: "player", intervals: true});
  stuckRender(a);
  a.run(`chip.rendering = null; chip.renderPromise = null;
         chipSource = () => Promise.resolve({bytes: new Uint8Array([1]), n: 1, secs: 60, chip: "spc", libs: {}});
         chipRenderAuto = () => new Promise(r => { globalThis.__land = r; });
         updateChipBtn();`);
  await flush();
  assert.equal(a.run("chip.rendering === S.songKey"), true, "the render runs");
  a.run("play(0, {noCountIn: true})");
  await flush();
  assert.ok((await startAfter(a, 30000)) !== null, "the wait ran out: synthesized voices");
  a.tick(4000); await flush();
  a.run(`appDebug.length = 0; chip.key = S.songKey; chip.buffers = {}; __land(true);`);
  await flush();
  assert.match(a.run("appDebug.map(x => x.msg).join('|')"), /console voice landed mid-play: taking over at [0-9.]+ s/);
  assert.ok((await startAfter(a, 1000)) !== null, "playing again, now on the console's voice");
});

test("a worker that fails mid-render never re-renders the song on the page's thread (Josh #1303: the app froze ~4 s on FF4 songs, progress shown twice)", async () => {
  const a = await createApp({edition: "player", intervals: true});
  a.run(`S.APP_BASE = "http://x/"; chipWorkerAvailable.broken = false; ${HELD_WORKER}
         chipSource = () => Promise.resolve({bytes: new Uint8Array([1]), n: 1, secs: 30, chip: "spc", libs: {}});
         chipModules = () => { globalThis.__inline = true; return Promise.reject(new Error("inline render")); };
         S.songKey = "albums/snes/final-fantasy-4/red-wings.mid";
         globalThis.__r = "pending"; chipRender().then(v => { globalThis.__r = v; }, err => { globalThis.__r = "threw: " + err.message; });`);
  await flush();
  assert.equal(a.run("__workers.length"), 1);
  a.run(`__workers[0].onmessage({data: {progress: 0.91}}); __workers[0].onerror({message: "out of memory"});`);
  await flush();
  assert.match(a.run("__r"), /^threw: the console render's worker failed: out of memory/);
  assert.equal(a.run("globalThis.__inline"), undefined, "no inline render");
  assert.equal(a.run("__workers[0].dead"), true, "the failed worker is gone");
  assert.equal(a.run("chipWorkerAvailable()"), true, "the next song still gets a worker");
});

// ---- fill sessions (docs/plans/2026-11-29-stream-all-chips.md step 4) ----
// the held worker answers a fill session by hand: {ready} (fill), the wanted chunks, {filled}, {done}
const FILL_OPEN = (kind, key, mode = "auto") => `
  S.APP_BASE = "http://x/"; chipWorkerAvailable.broken = false; ${HELD_WORKER}
  localStorage.setItem("ff1roll-chipstream", "${mode}");
  chipSource = () => Promise.resolve({bytes: new Uint8Array([1]), n: 3, secs: 30, chip: "${kind}", libs: {}});
  S.songKey = "${key}";
  globalThis.__p = "pending"; chipRenderAuto().then(v => { globalThis.__p = v; });
`;
const answerReady = (a, factor = 20) => a.run(`const w = __workers[0], m = w.msgs[0].stream;
  w.onmessage({data: {ready: {id: m.id, tracks: ["pulse1", "dpcm"], seconds: 31, sampleRate: m.rate, frames: 31 * m.rate, leadSec: 0.25, plan: {rate: m.rate, mono: false, channels: 1, bytes: 1}, fill: true, factor: ${factor}, timing: {recv: Date.now(), modules: 5, prime: 7, chunk: 3}}}});`);
const answerWants = a => a.run(`const w = __workers[0]; for (const m of w.msgs.splice(0)) if (m.want) for (let i = m.want.from; i <= m.want.to; i++) w.onmessage({data: {chunk: {id: m.want.id, gen: m.want.gen, idx: i, frames: 4, tracks: {pulse1: Float32Array.of(0.1, 0.2, 0.1, 0)}}}});`);
const DONE = key => `{done: {id: "${key}", pcm: {pulse1: new Float32Array(64).fill(0.1)}, sampleRate: 44100, leadSec: 0.25, pan: {}, debug: {peakBytes: 256, keptBytes: 256, tracks: 1, groups: 1, fill: true}}}`;

test("fill session (chip stream auto, the default): a NES song plays after its first chunk; {filled} while stopped adopts, and {done} publishes the whole render", async () => {
  const a = await createApp({edition: "player", intervals: true});
  const key = "albums/nes/final-fantasy-i/x.mid";
  a.run(FILL_OPEN("nsf", key));
  await flush();
  assert.equal(a.run("__workers.length"), 1);
  const msg = a.run("__workers[0].msgs[0].stream");
  assert.equal(msg.mode, "fill");
  assert.equal(msg.n, 3, "the song number reaches the worker");
  assert.ok(msg.budget > 0, "the budget the fill renders by");
  answerReady(a);
  await flush();
  assert.equal(a.run("__p"), "pending", "not before the first chunk");
  answerWants(a);
  await flush();
  assert.equal(a.run("__p"), true, "ready after one chunk");
  assert.equal(a.run("chip.stream.fill"), true);
  assert.ok(!a.run("chip.rendering"));
  assert.match(a.run("appDebug.map(x => x.msg).join('|')"), /console voice: first sound \d+ ms \(source \d+, boot \d+, modules 5, prime 7, chunk 3\)/);
  a.run(`__workers[0].msgs.length = 0; __workers[0].onmessage({data: {filled: {id: S.songKey, fillMs: 900, factor: 34, leadSec: 0.25, wholeLeadSec: 0.25}}});`);
  assert.equal(a.run("JSON.stringify(__workers[0].msgs.filter(m => m.adopt).map(m => m.adopt.id))"), JSON.stringify([key]), "stopped: adopt at once");
  a.run(`__workers[0].onmessage({data: ${DONE(key)}});`);
  assert.equal(a.run("chip.stream"), null, "the chunk session ends");
  assert.equal(a.run("chip.key"), key);
  assert.equal(a.run("chip.lead"), 0.25);
  assert.ok(a.run("!!(chip.buffers || chip.pcm)"), "the whole render is the song's console voice now");
});

test("fill session: adoption held during a take is taken at stop(); on never adopts (an export does); a slow device (factor < 1.5) waits for the whole render; a song change mid-wait settles", async () => {
  const a = await createApp({edition: "player", intervals: true});
  const key = "albums/gb/x/y.mid";
  a.run(FILL_OPEN("gbs", key));
  await flush(); answerReady(a); await flush(); answerWants(a); await flush();
  a.run(`S.playing = true; S.recording = true; __workers[0].onmessage({data: {filled: {id: S.songKey, fillMs: 900, factor: 34, leadSec: 0.25, wholeLeadSec: 0.25}}});`);
  assert.equal(a.run("__workers[0].msgs.filter(m => m.adopt).length"), 0, "a take: no adoption yet");
  a.run(`S.playing = false; S.recording = false; chipStreamAdopt(); __workers[0].onmessage({data: ${DONE(key)}});`);
  assert.equal(a.run("chip.stream"), null);
  const o = await createApp({edition: "player", intervals: true});
  o.run(FILL_OPEN("nsf", "albums/nes/x/on.mid", "on"));
  await flush(); answerReady(o); await flush(); answerWants(o); await flush();
  o.run(`__workers[0].msgs.length = 0; __workers[0].onmessage({data: {filled: {id: S.songKey, fillMs: 900, factor: 34, leadSec: 0.25, wholeLeadSec: 0.25}}}); chipStreamAdopt();`);
  assert.equal(o.run("__workers[0].msgs.filter(m => m.adopt).length"), 0, "on: the whole song plays from chunks");
  o.run(`globalThis.__exp = "pending"; chipStreamAdoptWait(true).then(v => { globalThis.__exp = v; });`);
  assert.equal(o.run("__workers[0].msgs.filter(m => m.adopt).length"), 1, "an export adopts even under on");
  // slow: never plays from chunks
  const b = await createApp({edition: "player", intervals: true});
  b.run(FILL_OPEN("spc", "albums/snes/x/slow.mid"));
  await flush(); answerReady(b, 1.1); await flush();
  assert.deepEqual(b.run("__workers[0].msgs.filter(m => m.adopt).length"), 1, "asks for the whole render at once");
  assert.equal(b.run("__workers[0].msgs.filter(m => m.want).length"), 0, "no chunk requested");
  assert.equal(b.run("__p"), "pending");
  b.run(`__workers[0].onmessage({data: ${DONE("albums/snes/x/slow.mid")}});`);
  await flush();
  assert.equal(b.run("__p"), true);
  assert.equal(b.run("chip.stream"), null);
  // a song change while a slow fill is still rendering: false, and the render flag clears
  const c = await createApp({edition: "player", intervals: true});
  c.run(FILL_OPEN("spc", "albums/snes/x/slow2.mid"));
  await flush(); answerReady(c, 1.1); await flush();
  c.run(`S.songKey = "albums/snes/x/other.mid";`);
  c.tick(300); await flush(); c.tick(300); await flush();
  assert.notEqual(c.run("__p"), "pending", "settled");
  assert.notEqual(c.run("__p"), true);
});

test("fill session: off opens none (the whole render, byte for byte as before); dpcm's chunks reach its host track", async () => {
  const z = await createApp({edition: "player", intervals: true});
  z.run(FILL_OPEN("nsf", "albums/nes/x/z.mid", "off"));
  await flush();
  assert.equal(z.run("__workers[0].msgs.filter(m => m.stream).length"), 0, "off: no {stream}");
  assert.equal(z.run("__workers[0].msgs[0].kind"), "nsf", "off: the whole render");
  const a = await createApp({edition: "player", intervals: true});
  a.run(`S.song = {ppq: 480, tempos: [{tick: 0, usq: 500000, sec: 0}], timesig: [4, 4], tracks: [{name: "pulse1", notes: []}, {name: "noise", notes: []}]};
         S.songKey = "k"; chip.key = "k"; chip.stream = {key: "k", tracks: ["pulse1", "dpcm"], silent: new Set(), srcs: [], scheduled: new Map()};`);
  assert.equal(a.run("JSON.stringify([...chipSoundingTracks()].sort())"), "[0,1]", "dpcm sounds on the noise track");
  a.run("chip.stream = null");
});

// ---- mid-play adoption (step 5) --------------------------------------------
// a playing fill session: buffer sources record start/stop, the song plays from chunks, then {filled} → {adopt} →
// {done} swaps to the whole render at one context time T
async function playingFill(a, mode, key) {
  a.run(FILL_OPEN("nsf", key, mode));
  await flush(); answerReady(a); await flush(); answerWants(a); await flush();
  a.run(`chipStreamOnProgress({id: S.songKey, p: 0.9, frontier: Math.round(chip.stream.frames * 0.9)});`); // the fill far ahead: no head-start wait
  a.run(`
    Date.now = () => performance.now();
    S.song = {ppq: 480, tempos: [{tick: 0, usq: 500000, sec: 0}], timesig: [4, 4], tracks: [{name: "pulse1", notes: [{t: 0, d: 480, p: 60, v: 100}]}]};
    S.songEndTick = 480 * 64; S.trackState = [{muted: false, solo: false}]; S.currentPath = S.songKey; S.songLoading = false;
    chip.rendering = null; chip.renderPromise = Promise.resolve(true);
    globalThis.__srcs = [];
    play(0, {noCountIn: true});`);
  await flush();
  for (let i = 0; i < 20 && !a.run("S.playing"); i++) { a.tick(100); await flush(4); }
  a.run(`const cb = S.audio.createBuffer.bind(S.audio); S.audio.createBuffer = (ch, len, rate) => Object.assign(cb(ch, len, rate), {duration: len / rate});
         const mk = S.audio.createBufferSource.bind(S.audio);
         S.audio.createBufferSource = () => { const n = mk(); n.starts = []; n.stops = []; n.start = (...x) => n.starts.push(x); n.stop = (...x) => n.stops.push(x); __srcs.push(n); return n; };`);
  answerWants(a);
  a.tick(500); await flush(4); answerWants(a); a.tick(200); await flush(4);
}

test("mid-play adoption (chip stream auto): the chunk sources stop at T and the whole render's start at T, at lead + the song position at T; the level makes no step", async () => {
  const a = await createApp({edition: "player", intervals: true});
  const key = "albums/nes/x/mid.mid";
  await playingFill(a, "auto", key);
  assert.equal(a.run("S.playing"), true);
  assert.ok(a.run("chip.stream.srcs.length") > 0, "playing from chunks");
  a.run(`globalThis.__streamSrcs = chip.stream.srcs.slice(); globalThis.__gain = S.levels.gainDb;
         __workers[0].msgs.length = 0;
         __workers[0].onmessage({data: {filled: {id: S.songKey, fillMs: 900, factor: 34, leadSec: 0.25, wholeLeadSec: 0.25}}});`);
  assert.equal(a.run("__workers[0].msgs.filter(m => m.adopt).length"), 1, "adopts while playing");
  a.run(`__srcs.length = 0; __workers[0].onmessage({data: {done: {id: "${key}", pcm: {pulse1: new Float32Array(44100 * 5).fill(0.1)}, sampleRate: 44100, leadSec: 0.25, pan: {}, debug: {peakBytes: 1, keptBytes: 1, tracks: 1, groups: 1}}}});`);
  assert.equal(a.run("chip.stream"), null);
  const T = a.run("__streamSrcs[0].stops[0][0]");
  assert.ok(a.run("__streamSrcs.every(s => s.stops.length === 1 && s.stops[0][0] === " + T + ")"), "every chunk source stops at T");
  assert.ok(Math.abs(T - (a.run("S.audio.currentTime") + 0.25)) < 0.01, "T = now + 0.25 s");
  assert.equal(a.run("chip.srcs.filter(x => !__streamSrcs.includes(x)).length"), 1, "the whole render's source (the chunk sources ride along until T, so a stop() inside it stops them)");
  const [when, offset] = a.run("chip.srcs[0].starts[0]");
  assert.equal(when, T);
  const expect = a.run(`chip.lead + playSecAt(${T}) * S.playRate`);
  assert.ok(Math.abs(offset - expect) < 1e-9, "offset = lead + sec(T) × rate: " + offset + " vs " + expect);
  assert.equal(a.run("chip.loud.src"), "measured", "the whole song is measured");
  assert.ok(a.run("S.levels.gainDb") <= a.run("__gain"), "no level step up mid-song: " + a.run("S.levels.gainDb") + " after " + a.run("__gain"));
  a.run("stop()");
  a.run("play(0, {noCountIn: true})"); await flush();
  for (let i = 0; i < 20 && !a.run("S.playing"); i++) { a.tick(100); await flush(4); }
  assert.equal(a.run("chip.loud.src"), "measured");
});

test("mid-play adoption waits under a seam, keep-pitch or a take; plain 'on' never adopts mid-play", async () => {
  for (const [label, setup] of [["seam", `S.loopSeg = {start: 0, end: 8, looped: true, spans: [{start: 0, end: 4}, {start: 4, end: 8}]};`],
                                ["keep-pitch", `chipKeepPitch = () => true;`], ["recording", `S.recording = true;`]]) {
    const a = await createApp({edition: "player", intervals: true});
    await playingFill(a, "auto", "albums/nes/x/" + label + ".mid");
    a.run(setup + ` __workers[0].msgs.length = 0;
      __workers[0].onmessage({data: {filled: {id: S.songKey, fillMs: 900, factor: 34, leadSec: 0.25, wholeLeadSec: 0.25}}});`);
    assert.equal(a.run("__workers[0].msgs.filter(m => m.adopt).length"), 0, label + ": deferred");
  }
  const a = await createApp({edition: "player", intervals: true});
  await playingFill(a, "on", "albums/nes/x/on.mid");
  a.run(`__workers[0].msgs.length = 0; __workers[0].onmessage({data: {filled: {id: S.songKey, fillMs: 900, factor: 34, leadSec: 0.25, wholeLeadSec: 0.25}}});`);
  assert.equal(a.run("__workers[0].msgs.filter(m => m.adopt).length"), 0, "on: not while playing");
});

// ---- a fill slower than the music (Josh, iPhone, FF6 "Spinach Rag", first play: "notes that were not the real
// sounds from the game"). The rip: voices 0, 3, 4, 7 sound in chunk 0, voices 1, 2, 5, 6 first in chunk 2 (~4 s),
// so the open's idle sweep called those four silent and the synth played them until their chunk came. Here a fake
// worker fills at rate(t) × real time (t: wall seconds since {ready}); "pulse2" enters in chunk 2 like those voices.
// It answers {idle} as the real worker does (silent = no chunk served with it yet).
const FF_DRIVER = (rate, secs) => `
  globalThis.__ff = {t: 0, frontier: 0, sr: 0, total: 0, queue: [], gen: null, filled: false, adoptWanted: false, done: false, synth: 0, served: new Set(), C: 0, O: 256};
  { let sn = 0; Object.defineProperty(S, "synthNotes", {configurable: true, get: () => sn, set: v => { if (v > sn) __ff.synth += v - sn; sn = v; }}); }
  globalThis.__ffChunk = idx => { const f = __ff, w = __workers[0];
    const tracks = {pulse1: Float32Array.of(0.1, 0.2, 0.1, 0)}; if (idx >= 2) tracks.pulse2 = Float32Array.of(0.1, 0.2, 0.1, 0);
    for (const n of Object.keys(tracks)) f.served.add(n);
    w.onmessage({data: {chunk: {id: S.songKey, gen: f.gen, idx, frames: 4, tracks}}}); };
  globalThis.__ffServe = () => { const f = __ff, w = __workers[0];
    for (const m of w.msgs.splice(0)) {
      if (m.want) { if (m.want.gen !== f.gen) { f.queue = []; f.gen = m.want.gen; } for (let i = m.want.from; i <= m.want.to; i++) f.queue.push(i); }
      if (m.seek) { f.gen = m.seek.gen; f.queue = []; }
      if (m.idle) w.onmessage({data: {silent: {id: S.songKey, names: ["pulse1", "pulse2"].filter(n => !f.served.has(n))}}});
      if (m.adopt) f.adoptWanted = true;
    }
    while (f.queue.length && Math.min(f.queue[0] * f.C + f.C + f.O, f.total) <= f.frontier) __ffChunk(f.queue.shift());
    if (f.filled && f.adoptWanted && !f.done) { f.done = true;
      w.onmessage({data: {done: {id: S.songKey, pcm: {pulse1: new Float32Array(64).fill(0.1), pulse2: new Float32Array(64).fill(0.1)}, sampleRate: f.sr, leadSec: 0, pan: {}, debug: {peakBytes: 1, keptBytes: 1, tracks: 2, groups: 2}}}}); } };
  globalThis.__ffReady = factor => { const f = __ff, w = __workers[0], m = w.msgs.shift().stream;
    f.sr = m.rate; f.C = m.chunkFrames; f.total = ${secs} * m.rate; f.frontier = f.C + f.O;
    w.onmessage({data: {ready: {id: m.id, tracks: ["pulse1", "pulse2"], seconds: ${secs}, sampleRate: m.rate, frames: f.total, leadSec: 0, plan: {rate: m.rate, mono: false, channels: 1, bytes: 1}, fill: true, factor, timing: {recv: Date.now(), modules: 5, prime: 7, chunk: 3}}}}); };
  globalThis.__ffStep = dt => { const f = __ff, w = __workers[0];
    if (!w || !f.sr) return;
    f.t += dt / 1000;
    if (!f.filled) {
      f.frontier = Math.min(f.total, f.frontier + Math.round((${rate})(f.t) * dt / 1000 * f.sr));
      w.onmessage({data: {progress: {id: S.songKey, p: f.frontier / f.total, frontier: f.frontier}}});
      if (f.frontier >= f.total) { f.filled = true; w.onmessage({data: {filled: {id: S.songKey, fillMs: f.t * 1000, factor: 1, leadSec: 0, wholeLeadSec: 0}}}); }
    }
    __ffServe(); };
`;
// a song on two console tracks, a note every half second for `secs`; pulse2's notes begin at 4 s (its chunk 2)
const FF_SONG = secs => `
  Date.now = () => performance.now();
  S.song = {ppq: 480, tempos: [{tick: 0, usq: 500000, sec: 0}], timesig: [4, 4], tracks: [
    {name: "pulse1", notes: Array.from({length: ${secs} * 2}, (_, i) => ({t: i * 480, d: 240, p: 60, v: 100}))},
    {name: "pulse2", notes: Array.from({length: ${secs} * 2 - 8}, (_, i) => ({t: (i + 8) * 480, d: 240, p: 64, v: 100}))}]};
  S.songEndTick = 480 * ${secs} * 2; S.trackState = [{muted: false, solo: false}, {muted: false, solo: false}]; S.currentPath = S.songKey; S.songLoading = false;
`;
async function fillRun(rate, {secs = 60, factor = 3, key = "albums/nes/x/fill.mid"} = {}) {
  const a = await createApp({edition: "player", intervals: true});
  a.run(FILL_OPEN("nsf", key) + FF_DRIVER(rate, secs));
  await flush();
  a.run(`__ffReady(${factor})`);
  await flush();
  a.run("__ffServe()"); await flush(); a.run("__ffServe()"); await flush();
  a.run(FF_SONG(secs) + `chip.rendering = null; chip.renderPromise = Promise.resolve(true); globalThis.__ffP = play(0, {noCountIn: true});`);
  const step = async ms => { for (let t = 0; t < ms; t += 100) { a.tick(100); a.run("__ffStep(100)"); await flush(4); } };
  return {a, step};
}
const debugLines = a => a.run("appDebug.map(x => x.msg).join('|')");
const startedBy = async (a, step, maxMs) => { for (let t = 0; t <= maxMs; t += 100) { if (a.run("S.playing")) return t; await step(100); } return null; };

test("fill at a steady 3× real time: ▶ waits for the head-start cushion, then plays the console's chunks through with no hold and no synthesized note", async () => {
  const {a, step} = await fillRun("t => 3");
  const t = await startedBy(a, step, 8000);
  assert.ok(t !== null && t >= 1000 && t <= 4000, "▶ started after a head start: " + t + " ms");
  const ahead = a.run("chip.stream.frontierSec - playSec()");
  assert.ok(ahead >= a.run("CHIP_FILL_CUSHION_SEC") - 0.5, "the fill was a cushion ahead: " + ahead);
  assert.ok(a.run("chip.stream.srcs.length") > 0, "playing from chunks");
  await step(30000);
  assert.equal(a.run("S.playing"), true);
  assert.doesNotMatch(debugLines(a), /underrun/);
  assert.equal(a.run("chip.stream"), null, "the whole render was adopted mid-play");
  assert.equal(a.run("__ff.synth"), 0, "no synthesized note in a console song");
});

test("fill dips to 0.8× mid-song: the transport holds at the underrun (logged), resumes from the console's chunks once the fill is ahead again, and the cushion doubles", async () => {
  // 3× for 3 s, then 0.8× until a second after the hold, then 3× again (a phone's thermal dip that passes)
  const {a, step} = await fillRun("t => t < 3 || (__ff.heldAt != null && t > __ff.heldAt + 1) ? 3 : 0.8", {secs: 120});
  assert.ok((await startedBy(a, step, 8000)) !== null);
  const base = a.run("chip.stream.cushion");
  let held = null;
  for (let i = 0; i < 700 && held === null; i++) { await step(100); if (/underrun/.test(debugLines(a))) { held = i; a.run("__ff.heldAt = __ff.t"); } }
  assert.ok(held !== null, "an underrun was caught");
  assert.match(debugLines(a), /console voice: underrun at [0-9.]+ s \(fill frontier [0-9.]+ s, [0-9.]+× real time\)/);
  assert.equal(a.run("S.playing"), false, "held, not playing on");
  assert.equal(a.run("play.waiting"), true, "▶ shows the wait");
  assert.ok(a.run("chip.stream.cushion") >= base * 2, "the cushion doubled");
  assert.ok(a.run("S.fillDevice.holds") >= 1);
  assert.ok((await startedBy(a, step, 15000)) !== null, "resumed");
  assert.ok(a.run("chip.stream === null || chip.stream.srcs.length > 0"), "on the console's voice");
  assert.ok(a.run("chip.stream === null || chip.stream.frontierSec - playSec() >= chip.stream.cushion - 0.5"), "resumed a (doubled) cushion ahead");
  assert.equal(a.run("__ff.synth"), 0, "no synthesized note in a console song, before, during or after the hold");
  // the next song on this device starts with the cushion its fill rate earned
  assert.ok(a.run("chipFillCushionFor(S.fillDevice)") > a.run("CHIP_FILL_CUSHION_SEC"), "a slower device's next song waits longer");
});

test("fill slow from the start (1.1× real time): after the wait cap ▶ falls back to the whole render and plays it, never synth or chunks it would outrun", async () => {
  { // slower than the music: before the fix, 2 synthesized notes in 8 s (pulse2's first notes, ahead of its chunk)
    const {a, step} = await fillRun("t => 0.9", {secs: 20, factor: 1.6}); await step(8000); assert.equal(a.run("__ff.synth"), 0, "0.9×: no synthesized note"); }
  const {a, step} = await fillRun("t => 1.1", {secs: 20, factor: 1.6});
  await step(4300);
  assert.equal(a.run("S.playing"), false, "not on chunks the fill can't stay ahead of");
  assert.ok(a.run("__ff.adoptWanted"), "asked for the whole render");
  assert.ok((await startedBy(a, step, 25000)) !== null, "plays once the whole render is in");
  assert.equal(a.run("chip.stream"), null, "on the whole render");
  assert.ok(a.run("chip.srcs.length") > 0);
  assert.equal(a.run("__ff.synth"), 0, "no synthesized note in a console song");
});

test("the scrubber dragged past the fill's frontier: the seek waits for the console's voice there, then plays its chunks — never a synthesized note", async () => {
  const {a, step} = await fillRun("t => 3", {secs: 120});
  assert.ok((await startedBy(a, step, 8000)) !== null);
  await step(1000);
  const frontier = a.run("chip.stream.frontierSec");
  assert.ok(frontier < 60, "the fill is behind the spot: " + frontier);
  // the stub bar is 800 px from x 0: 60 s of 120 is x 400
  a.dispatch("playerprog", {type: "pointerdown", clientX: 100, pointerId: 7});
  a.dispatch("playerprog", {type: "pointermove", clientX: 400, pointerId: 7});
  assert.equal(a.run("S.playing"), true, "still playing where it was while the finger is down");
  a.dispatch("playerprog", {type: "pointerup", clientX: 400, pointerId: 7});
  await flush(4);
  assert.equal(a.run("S.playing"), false, "held at the new spot");
  assert.equal(a.run("S.player.pausedAt"), 60);
  assert.ok((await startedBy(a, step, 40000)) !== null, "plays once the fill is there");
  assert.ok(Math.abs(a.run("playSec()") - 60) < 2, "from the spot: " + a.run("playSec()"));
  await step(2000);
  assert.equal(a.run("__ff.synth"), 0, "no synthesized note before, during or after the seek");
});

test("during a fill session the console never hands a track to the synth: before its first chunk sounds, nor a voice that enters after the first window", async () => {
  const a = await createApp({edition: "player", intervals: true});
  a.run(FF_SONG(10) + `chip.key = S.songKey = "k"; chip.stream = {key: "k", fill: true, filled: false, tracks: ["pulse1", "pulse2"], silent: new Set(), heard: new Set(["pulse1"]), live: false, srcs: [], scheduled: new Map()};`);
  a.run(`chipStreamOnSilent({id: "k", names: ["pulse2"]});`);
  assert.equal(a.run(`chipHas("pulse2")`), true, "a voice not heard yet is not silent while the fill runs");
  a.run(`chipStreamOnSilent({id: "k", names: ["pulse2"], final: true});`);
  assert.equal(a.run(`chipHas("pulse2")`), false, "the finished fill's own verdict stands");
  a.run("chip.stream = null; chip.key = null");
});

// ---- PS1 / PS2 fast start and over-budget register songs (docs/plans/2026-11-29-stream-all-chips.md steps 9, 8) ----
test("PS1 / PS2 under auto ask for a fill (with the budget) and fill when the worker says so; on asks for a window", async () => {
  for (const kind of ["psf", "psf2"]) {
    const a = await createApp({edition: "player", intervals: true});
    const key = "albums/psx/x/" + kind + ".mid";
    a.run(FILL_OPEN(kind, key));
    await flush();
    const msg = a.run("__workers[0].msgs[0].stream");
    assert.equal(msg.mode, "fill", kind);
    assert.ok(msg.budget > 0, kind + ": the worker judges the whole plan by it");
    answerReady(a);
    await flush();
    answerWants(a);
    await flush();
    assert.equal(a.run("__p"), true, kind + ": ready after one chunk");
    assert.equal(a.run("chip.stream.fill"), true, kind);
    assert.ok(!a.run("chip.rendering"), kind);
    const b = await createApp({edition: "player", intervals: true});
    b.run(FILL_OPEN(kind, key, "on"));
    await flush();
    assert.equal(b.run("__workers[0].msgs[0].stream.mode"), "window", kind + ": on always windows a sequence chip");
  }
});

test("a PS1 song whose whole plan would downgrade gets the worker's window (not a fill) and auto keeps it", async () => {
  const a = await createApp({edition: "player", intervals: true});
  a.run(FILL_OPEN("psf", "albums/psx/x/big.mid"));
  await flush();
  a.run(`const w = __workers[0], m = w.msgs[0].stream;
    w.onmessage({data: {ready: {id: m.id, tracks: ["ch 1"], seconds: 31, sampleRate: m.rate, frames: 31 * m.rate, leadSec: 0, plan: {rate: 24000, mono: true, channels: 1, bytes: 1}}}});`);
  await flush();
  answerWants(a);
  await flush();
  assert.equal(a.run("__p"), true);
  assert.equal(a.run("chip.stream.fill"), false, "a window session");
  assert.match(a.run("appDebug.map(x => x.msg).join('|')"), /streaming — whole render would drop to 24 kHz mono/);
});

test("an over-budget register song (11-minute SNES on a phone) streams in a window instead of falling to synth voices", async () => {
  const a = await createApp({edition: "player", intervals: true});
  a.run(`chipRenderBudget = () => CHIP_BUDGET_PHONE;` + FILL_OPEN("spc", "albums/snes/x/long.mid").replace("secs: 30", "secs: 691"));
  await flush();
  const msg = a.run("__workers[0].msgs[0].stream");
  assert.equal(msg.kind, "spc");
  assert.equal(msg.mode, "window", "too long to hold whole: a window, not a fill");
  a.run(`const w = __workers[0], m = w.msgs[0].stream;
    w.onmessage({data: {ready: {id: m.id, tracks: ["voice0"], seconds: 691, sampleRate: m.rate, frames: 691 * m.rate, leadSec: 0.1, plan: {rate: 22050, mono: true, channels: 1, bytes: 5e8, refuse: true}}}});`);
  await flush();
  a.run(`const w = __workers[0]; for (const m of w.msgs.splice(0)) if (m.want) for (let i = m.want.from; i <= m.want.to; i++) w.onmessage({data: {chunk: {id: m.want.id, gen: m.want.gen, idx: i, frames: 4, tracks: {voice0: Float32Array.of(0.1, 0.2, 0.1, 0)}}}});`);
  await flush();
  assert.equal(a.run("__p"), true, "plays from the window");
  assert.equal(a.run("chip.stream.fill"), false);
  assert.equal(a.run("chip.refused.has(S.songKey)"), false, "not refused");
  assert.match(a.run("appDebug.map(x => x.msg).join('|')"), /too long to hold whole on this device — the console voice streams as it plays/);
});
