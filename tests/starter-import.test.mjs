// tests/starter-import.test.mjs — the free starter zip (tests/fixtures/free/starter-nes.zip: 3 games, 38 songs, CC0 +
// MIT, LICENSES.md) imported end to end with real captures on real timers, the way the Retro Player's picker runs it.
// Its own file: a real capture of 38 songs takes longer than a suite's other tests together.
// 2026-12-03: the Retro import sat at "2 of 38" in Brave for 7+ minutes. RPGBattleTheme has no loop within 75 s, so
// it is captured again at 300 s, and the loop scan over that capture's 34,440 notes took 80-115 s in Node and
// several minutes in a browser tab. The whole zip took 16 minutes in this harness; it must stay well inside the
// runner's 300 s per file.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import { createApp } from "./harness.mjs";

const root = path.dirname(new URL("./", import.meta.url).pathname.replace(/\/$/, ""));
const FREE = path.join(root, "tests/fixtures/free");
const j = x => JSON.parse(JSON.stringify(x));

test("microYield: two yields pending at once both resolve (one handler per yield dropped the first caller's await for good)", async () => {
  const { microYield } = await import(new URL("../tools/nsf/nsf.mjs", import.meta.url).href);
  const got = [];
  await Promise.race([Promise.all([microYield().then(() => got.push("a")), microYield().then(() => got.push("b"))]), new Promise(r => setTimeout(r, 1000))]);
  assert.deepEqual(got.sort(), ["a", "b"]);
});

test("the free starter zip imports to the end: 3 albums, 38 of 38 songs, nothing failed, inside 240 s", {timeout: 280000}, async () => {
  const mods = await Promise.all(["nsf/nsf", "nsf/notes", "nsf/midi-write", "nsf/apu-render"].map(f => import(new URL("../tools/" + f + ".mjs", import.meta.url).href)));
  const app = await createApp({edition: "player"});
  const C = app.context;
  C.setTimeout = setTimeout; C.clearTimeout = clearTimeout; C.setInterval = setInterval; C.clearInterval = clearInterval; // a real capture yields on real timers
  C.DecompressionStream = DecompressionStream; C.Response = Response; // the fixture is deflated
  C.__M = Object.assign({}, ...mods);
  app.run("chipModules.cache = {nsf: __M}");
  C.__f = [Object.assign(new Blob([readFileSync(path.join(FREE, "starter-nes.zip"))]), {name: "starter-nes.zip"})];
  app.run("S.impQueue = null; __over = false; openPickedFileList(__f).then(() => { __over = true; }, e => { __over = String(e && e.stack || e); })");
  const t0 = Date.now();
  while (!(app.run("__over") && app.run("!!S.impQueue && S.impQueue.done"))) {
    assert.ok(Date.now() - t0 < 240000, "the import finished: " + app.el("impptitle").textContent);
    await new Promise(r => setTimeout(r, 50));
  }
  assert.equal(app.run("__over"), true);
  console.log("# starter zip: " + ((Date.now() - t0) / 1000).toFixed(1) + " s");
  const albums = j(app.run("S.impQueue.albums.map(a => ({st: a.st, ok: a.ok, bad: a.bad}))"));
  assert.deepEqual(albums.map(a => a.st), ["done", "done", "done"], JSON.stringify(albums));
  assert.deepEqual(albums.flatMap(a => a.bad), []);
  const lib = j(app.run("playerGames().filter(g => g.local).map(g => g.songs.length)"));
  assert.deepEqual(lib.slice().sort((a, b) => a - b), [4, 7, 27]);
});
