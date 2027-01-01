// The metronome clicks where the ruler shows a beat, also in game music whose
// own beat was found (to-do #4186), and Play from exactly on a beat begins with
// its click (#4190). The same cases as the iPad app's ClickGridTests. Made-up
// songs; times only, nothing sounds.
import test from "node:test";
import assert from "node:assert/strict";
import { createApp } from "./harness.mjs";

const app = await createApp({intervals: true});
const run = (c) => app.run(c), val = (c) => JSON.parse(run(`JSON.stringify(${c})`));
const near = (a, b, eps, what) => assert.ok(Math.abs(a - b) <= eps, `${what ?? ""}: ${a} is not ${b}`);
run(`document.querySelectorAll = () => []; ensureAudio(); ensureMetGain(); globalThis.__clicks = []; met.on = true; met.follow = "follow";
     metClick = (when, lv) => { const c = {when, lv, back: false, stop() { c.back = true; }}; __clicks.push(c); return c; };`);

// 120 file beats a minute; found = the music's own beat, as in a console capture
function song({found = null, mode = "learning", ts = null, pickup = null} = {}) {
  run(`setAppMode(${JSON.stringify(mode)}); albumMetaCache["albums/nes/made-up"] = {nsf: true};
       S.song = {ppq: 480, timesig: [4, 4], tempos: [{tick: 0, usq: 500000, sec: 0}], tracks: [{name: "t", notes: Array.from({length: 64}, (_, i) => ({t: i * 480, d: 240, p: 60, v: 90}))}]};
       S.songKey = ${found ? `"albums/nes/made-up/tune.mid"` : `"local/tune.mid"`}; S.songEndTick = 64 * 480; S.playRate = 1; S.gridDiv = null; S.playCursor = 0;
       S.declaredTs = ${JSON.stringify(ts)}; S.declaredPickup = ${JSON.stringify(pickup)};
       S._ownBeat = {key: S.songKey, at: Date.now(), cap: ${!!found}, song: S.song, n: 64, found: ${JSON.stringify(found)}};
       S.playing = false; S.loopSeg = null; metPump(); __clicks.length = 0;`);
}
// those that have sounded by now
const clicks = () => val(`__clicks.filter(c => !c.back && c.when <= S.audio.currentTime + 0.02).map(c => ({at: c.when - S.playT0, lv: c.lv}))`);
function play(from, secs, {loop = null, step = 30, still = null} = {}) {
  run(`S.playing = true; S.playOffset = ${from}; S.playT0 = S.audio.currentTime + 0.08; S.loopSeg = ${JSON.stringify(loop)}; metPump();`);
  pumps(secs, step, still);
}
// still = [from, for] seconds: the page does nothing in that time
function pumps(secs, step = 30, still = null) {
  for (let t = 0; t < secs * 1000; t += step) {
    if (still && t >= still[0] * 1000) { app.tick(still[1] * 1000); t += still[1] * 1000; still = null; }
    app.tick(step); run(`metPump();`);
  }
}
const WALTZ = {quarter: 361.3, barOne: 5.6, meter: [3, 4]};

test("in game music the click is on the ruler's lines, the high one on beat 1, at every start of bar 1 and in both modes", () => {
  for (const barOne of [0, 5.6, 430.4, 1300.7, -2.4, -700.5]) for (const mode of ["learning", "normal"]) {
    song({found: {...WALTZ, barOne}, mode});
    play(0, 6);
    const lines = val(`ownGridLines(ownBeatGrid(), 0, 6 * 960)`), got = clicks();
    assert.ok(lines.length > 12);
    lines.forEach((l, i) => {
      near(got[i].at, l.t / 960, 0.006, `bar 1 at ${barOne}, ${mode}, line ${i}`);
      assert.equal(got[i].lv === 2, l.bar !== null, "the accent is the bar line");
    });
    assert.equal(val(`met.num`), mode === "normal" ? 3 : 4, "the panel shows the ruler's count");
  }
  run(`S.gridDiv = 16; metPump();`);
  assert.deepEqual(val(`metGrid()`), {ts: [4, 4], quarter: 480, origin: 0}, "a custom grid shows the file's bars");
});

test("stopped, the click has the tempo of the ruler's beat", () => {
  song({found: WALTZ});
  pumps(2);
  const at = val(`__clicks.filter(c => !c.back).map(c => c.when)`);
  assert.ok(at.length >= 5);
  at.slice(1).forEach((t, i) => near(t - at[i], 361.3 / 960, 1e-6));
});

test("Play from exactly on a beat sounds that beat, once; a beat later comes the next", () => {
  for (const ts of [[4, 4], [3, 4], [6, 8], [2, 2], [7, 8]]) for (const pickup of [null, 1]) for (const line of [0, 1, 5]) {
    song({ts, pickup});
    const beat = 2 / ts[1], T = (pickup ?? 0) * beat; // seconds
    play(T + line * beat, beat * 3.5);
    const got = clicks().filter(c => c.at > -0.05 && c.at < beat * 3.5);
    assert.equal(got.length, 4, `${ts} pickup ${pickup} from beat ${line}: ${JSON.stringify(got)}`);
    got.forEach((c, i) => { near(c.at, i * beat, 0.006); assert.equal(c.lv, val(`met.accents[${(line + i) % ts[0]}]`)); });
  }
});

test("a loop's turn sounds its first beat once, also a loop of one beat", () => {
  song();
  for (const n of [1, 2, 4]) {
    run(`__clicks.length = 0;`);
    play(2, 4, {loop: {start: 2, end: 2 + n * 0.5}});
    const got = clicks().filter(c => c.at < 3.9);
    assert.equal(got.length, 8, `a loop of ${n}`);
    got.forEach((c, i) => near(c.at, i * 0.5, 0.006, `a loop of ${n}`));
  }
});

test("a jump takes back the click on its way and sounds the beat it lands on; Stop takes it back too", () => {
  song();
  play(0, 0.3); // the click at 0.5 is asked for
  run(`globalThis.__old = S.playT0 + 0.5;`);
  assert.equal(val(`__clicks.some(c => Math.abs(c.when - __old) < 0.01)`), true);
  play(4, 0.2);
  assert.equal(val(`__clicks.find(c => Math.abs(c.when - __old) < 0.001).back`), true, "the old place's");
  near(clicks().at(-1).at, 0, 0.001, "the new place's");
  play(0, 0.3);
  const n = val(`__clicks.length`);
  run(`S.playing = false; metPump();`);
  assert.equal(val(`__clicks.slice(0, ${n}).some(c => c.when > S.audio.currentTime && !c.back)`), false, "Stop");
  run(`metHalt(); met.on = true;`);
  assert.equal(val(`__clicks.some(c => c.when > S.audio.currentTime && !c.back)`), false, "the click off");
});

test("the count-in runs on into the ruler's beats in game music; other songs count as before", () => {
  for (const barOne of [0, 5.6, 430.4, 1300.7, -2.4, -700.5]) for (const mode of ["learning", "normal"]) {
    song({found: {...WALTZ, barOne}, mode});
    const c = val(`metCountIn(0)`), beat = 361.3 / 960;
    assert.ok(c.clicks.length >= c.beats && c.clicks.length <= 2 * c.beats);
    for (const l of val(`ownGridLines(ownBeatGrid(), 0, 5000)`).filter(l => l.bar !== null)) {
      const beats = (c.lead + l.t / 960) / beat;
      near(beats, Math.round(beats), 1e-6, `bar 1 at ${barOne}`);
      assert.equal(Math.round(beats) % c.beats, 0, "beat 1 where the count says 1");
    }
    assert.ok(c.lead > c.clicks.at(-1), "the last click is before the music");
  }
  song({pickup: 1});
  let c = val(`metCountIn(0)`);
  assert.deepEqual([c.clicks.length, c.lead], [7, 3.5], "1 2 3 4 1 2 3, then the pickup on 4");
  c = val(`metCountIn(4)`);
  assert.deepEqual([c.clicks.length, c.lead], [4, 2], "in the song: one bar");
});

// The page is busy, or hidden and its timers come once a second (to-do #4197)
test("no click is lost or doubled while the page stands still for a second, also over a loop's turn", () => {
  for (const ts of [[4, 4], [6, 8], [7, 8]]) for (const loop of [null, {start: 2, end: 3.5}]) for (const from of [0.3, 0.71, 1.02]) {
    song({ts});
    const beat = 2 / ts[1];
    play(2, 4, {loop, still: [from, 1]});
    const got = clicks().filter(c => c.at > -0.05 && c.at < 3.9);
    assert.equal(got.length, Math.ceil(3.9 / beat - 1e-9), `${ts}, loop ${!!loop}, still from ${from}`);
    got.forEach((c, i) => near(c.at, i * beat, 0.006));
  }
});

test("other accents, another count and another speed change the clicks that are not yet heard", () => {
  song();
  play(0, 0.9);
  run(`met.accents = [1, 2, 0, 1]; metPump();`);
  pumps(1.5);
  assert.deepEqual(clicks().filter(c => c.at > -0.05).map(c => [Math.round(c.at * 2), c.lv]), [[0, 2], [1, 1], [3, 1], [4, 1]], "beat 3 is silent");
  // free-running: a new tempo counts from the beat just heard, and a wait of the page moves nothing
  song();
  run(`met.follow = "free"; met.bpm = 120; met.num = 4; met.sub = 1; met.accents = [2, 1, 1, 1]; metPump();`);
  try {
    pumps(3, 30, [1, 1]);
    run(`met.bpm = 60; metPump();`);
    pumps(3);
    const got = val(`__clicks.filter(c => !c.back && c.when <= S.audio.currentTime).map(c => ({at: c.when, lv: c.lv}))`);
    const gaps = got.slice(1).map((c, i) => c.at - got[i].at), slow = gaps.findIndex(g => g > 0.6);
    assert.ok(slow >= 5);
    gaps.forEach((g, i) => near(g, i < slow ? 0.5 : 1, 1e-6, `gap ${i}`));
    got.forEach((c, i) => assert.equal(c.lv, i % 4 ? 1 : 2));
    run(`met.sub = 2; metPump(); __clicks = __clicks.filter(c => !c.back && c.when > S.audio.currentTime);`);
    assert.deepEqual(val(`__clicks.slice(0, 3).map(c => c.lv)`), [2, 0, 1], "a quiet click between two beats");
  } finally { run(`met.follow = "follow"; met.sub = 1; met.bpm = 120;`); }
});
