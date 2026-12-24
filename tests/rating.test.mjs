// tests/rating.test.mjs — the Retro Player's good moment for the App Store's rating prompt (src/player/rating.js, to-do #2655):
// a list heard to its end, then a touch and a still screen. The rule itself (days, versions, 120 days) is the shell's.
import test from "node:test";
import assert from "node:assert/strict";
import { createApp } from "./harness.mjs";

const j = s => JSON.parse(s);
const LIST = `[["One", "albums/nes/a/1.mid"], ["Two", "albums/nes/a/2.mid"], ["Three", "albums/nes/a/3.mid"], ["Four", "albums/nes/a/4.mid"]]`;

test("rating: only a list heard to its end counts: at least three songs through, none that failed to open; each round counts for itself", async () => {
  const app = await createApp({edition: "player"});
  app.run(`globalThis.R = {list: ${LIST}, idx: 0}; globalThis.hear = i => { R.idx = i; albumHeard(R); return S.rating.ended; }`);
  assert.equal(app.run("hear(3)"), 0, "a tap on the last song is not an album");
  assert.equal(app.run("hear(1); hear(2)"), 0, "not at the end yet");
  assert.equal(app.run("hear(3)"), 1);
  assert.equal(app.run("hear(3)"), 1, "repeat all starts the count again");
  assert.equal(app.run("hear(0); hear(1); hear(2); R.broken = true; hear(3)"), 1, "a song would not open: not a good moment");
  assert.equal(app.run("hear(0); hear(1); hear(2); hear(3)"), 2);
});

test("rating: a moment on screen, then a touch and 3 s of stillness; never under music or with something on top; one chance", async () => {
  const app = await createApp({edition: "player"});
  const step = (now, o = {}) => app.run(`ratingStep(S.rating, ${JSON.stringify({now, visible: true, playing: false, covered: false, ...o})})`);
  const set = o => app.run(`Object.assign(S.rating, ${JSON.stringify(o)})`);
  assert.equal(step(1000), "", "nothing has ended");
  set({ended: 1});
  assert.equal(step(10000), "moment");
  assert.equal(step(20000), "", "nobody has touched it: the phone may lie on a table");
  set({touched: 21000, down: true});
  assert.equal(step(30000), "", "a finger is still down");
  set({moved: 30000, down: false});
  assert.equal(step(32999), "", "2.999 s");
  assert.equal(step(33000, {playing: true}), "");
  assert.equal(step(33500, {covered: true}), "");
  set({moved: 34000}); // the list glides on
  assert.equal(step(36000), "");
  assert.equal(step(37000), "still");
  assert.equal(step(60000), "", "one chance a moment");
});

test("rating: a moment off screen, an old one, one left behind and one spoilt by a song that won't open bring nothing", async () => {
  const app = await createApp({edition: "player"});
  const step = (now, o = {}) => app.run(`ratingStep(S.rating, ${JSON.stringify({now, visible: true, playing: false, covered: false, ...o})})`);
  const set = o => app.run(`Object.assign(S.rating, ${JSON.stringify(o)})`);
  set({ended: 1});
  assert.equal(step(1000, {visible: false}), "", "the screen was off");
  set({touched: 2000}); assert.equal(step(9000), "");
  set({ended: 2}); assert.equal(step(10000), "moment");
  set({touched: 11000}); assert.equal(step(310001), "", "over five minutes");
  set({ended: 3}); assert.equal(step(400000), "moment");
  step(401000, {visible: false}); set({touched: 402000}); assert.equal(step(410000), "", "he left the app");
  set({ended: 4}); assert.equal(step(500000), "moment");
  set({failed: 1, touched: 501000}); assert.equal(step(502000), "trouble");
  assert.equal(step(510000), "");
});

test("rating: the shell hears it through its Rating plugin; a browser and a shell without the plugin stay quiet", async () => {
  const app = await createApp({edition: "player"});
  app.run("S.rating.ended = 1; ratingTick(false)");
  assert.equal(app.run("S.rating.endedSeen"), 0, "a browser: inert");
  app.run(`globalThis.said = []; window.Capacitor = {isNativePlatform: () => true, nativePromise: (p, m) => { said.push(p + "." + m); return Promise.reject(new Error("no plugin")); }}; ratingTick(false)`);
  assert.deepEqual(j(app.run("JSON.stringify(said)")), ["Rating.moment"]);
  await new Promise(r => setTimeout(r, 20)); // a refused call is swallowed
});
