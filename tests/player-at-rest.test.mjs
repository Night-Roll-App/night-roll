// tests/player-at-rest.test.mjs: the Retro Player at rest writes nothing (to-do #3977). Its two timers look four and two
// times a second for what changed; they used to write the time, the position and three attributes again every time, and
// to draw the lanes again, so a phone laid the page out and painted it while nothing played, behind the Library too.
import test from "node:test";
import assert from "node:assert/strict";
import { createApp } from "./harness.mjs";

const IDS = ["playertime", "pscrubpos", "pscrubrem", "playerprog", "playerscopes", "playerlanes", "roll"];
const SONG = `S.song = {ppq: 480, tempos: [{tick: 0, usq: 500000, sec: 0}], timesig: [4, 4],
    tracks: [{name: "one", notes: [{t: 0, d: 480, p: 60, v: 80}]}, {name: "two", notes: [{t: 0, d: 480, p: 48, v: 80}]}]}; S.songEndTick = 480 * 120;
  S.trackState = [{muted: false, solo: false}, {muted: false, solo: false}];
  S.currentPath = "albums/x/a.mid"; S.songKey = S.currentPath; S.playing = false; S.player.pausedAt = 12; S.albumRun = null; S.loopSeg = null;`;

// every write to these elements, the same value or another; a write of textContent gives the harness's element a new list of children
function watch(app) {
  const log = [], kids = IDS.map(id => app.el(id).children);
  for (const id of IDS) {
    const el = app.el(id);
    for (const prop of ["hidden", "inert"]) { let v = el[prop]; Object.defineProperty(el, prop, {configurable: true, get: () => v, set: x => { log.push(id + "." + prop); v = x; }}); }
    const set = el.setAttribute.bind(el);
    el.setAttribute = (n, v) => { log.push(id + "@" + n); set(n, v); };
  }
  return () => [...log, ...IDS.filter((id, i) => app.el(id).children !== kids[i]).map(id => id + ".textContent")];
}

test("player at rest: the time, the position and the views are written once, not at every look", async () => {
  const app = await createApp({edition: "player"});
  app.run(SONG);
  const look = () => app.run("playerProgress(); lanesSync()");
  look(); look();
  assert.equal(app.el("playertime").textContent, "0:12 / 1:00");
  assert.equal(app.el("pscrubpos").textContent, "0:12");
  assert.equal(app.el("playerprog").getAttribute("aria-valuetext"), "0:12 of 1:00");
  const writes = watch(app);
  for (let i = 0; i < 20; i++) look();
  assert.deepEqual(writes(), [], "nothing changed, so nothing is written");
  // and the moment something moves they are right
  app.run("S.player.pausedAt = 13; playerProgress()");
  assert.equal(app.el("playertime").textContent, "0:13 / 1:00");
  assert.equal(app.el("playerprog").getAttribute("aria-valuenow"), "13");
  assert.ok(writes().includes("playertime.textContent") && writes().includes("playerprog@aria-valuenow"), "the watch sees a write");
  assert.equal(app.el("playerprog").getAttribute("aria-valuemax"), "60");
  app.run(`S.playing = true; S.playOffset = 0; S.audio = {currentTime: 120, outputLatency: 0, baseLatency: 0}; S.playT0 = 100; playerProgress()`);
  assert.equal(app.el("playertime").textContent, "0:20 / 1:00");
});

test("player at rest: the lanes are drawn when something in them changed, not four times a second", async () => {
  const app = await createApp({edition: "player"});
  app.run(SONG);
  const draws = () => app.run("S.lanes.draws"), look = () => app.run("lanesSync()");
  look(); look();
  assert.ok(app.run("S.lanes.cells.length") === 2 && draws() > 0, "the lanes show");
  let n = draws();
  for (let i = 0; i < 20; i++) look();
  assert.equal(draws(), n, "a song at rest keeps its picture");
  const changes = (what, js) => { n = draws(); app.run(js); look(); assert.ok(draws() > n, what); };
  changes("another place in the song", "S.player.pausedAt = 20");
  changes("a voice alone", "laneTap(0)");
  changes("zoomed", "S.lanes.sec = 3");
  changes("scrolled", "S.lanes.top = 40");
  // someone else drew another place meanwhile (a finger on the scrubber that was taken back): the resting picture comes again
  look(); n = draws();
  app.run("S.player.scrub = {sec: 44}; lanesDraw(); S.player.scrub = null");
  look();
  assert.equal(draws(), n + 2);
});
