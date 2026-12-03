// tests/player-starters.test.mjs — every bundled Starters song opens and plays from the Retro Player's Library, read
// from the real files as the app's bundle serves them (GitHub unreachable), and a song that cannot open never leaves
// the one before it playing under the new pick (Josh, Retro Dev, 2026-12-03: "could not open Gymnopédie No. 1", then
// Für Elise played for Gymnopédie and for Moonlight Sonata).
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync, existsSync } from "node:fs";
import path from "node:path";
import { createApp } from "./harness.mjs";

const root = path.dirname(new URL("./", import.meta.url).pathname.replace(/\/$/, ""));
const album = JSON.parse(readFileSync(path.join(root, "albums/starters/album.json"), "utf8"));
const STARTERS = Object.entries(album.songs).map(([slug, title]) => [title, "albums/starters/" + slug + ".mid"]);
const j = x => JSON.parse(JSON.stringify(x));

// the bundle: a relative path is a file of this checkout; anything on the network fails (no signal)
function bundleFetch(missing = []) {
  return async u => {
    const url = String(u).split("?")[0];
    if (/^[a-z]+:/i.test(url)) throw new TypeError("Load failed");
    const f = path.join(root, url);
    if (missing.includes(url) || !existsSync(f)) return {ok: false, status: 404, text: async () => "", json: async () => null, arrayBuffer: async () => new ArrayBuffer(0)};
    const b = readFileSync(f);
    return {ok: true, status: 200, text: async () => b.toString("utf8"), json: async () => JSON.parse(b.toString("utf8")),
      arrayBuffer: async () => b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength)};
  };
}
async function playerWithStarters(missing) {
  const app = await createApp({edition: "player"});
  app.context.fetch = bundleFetch(missing);
  // boot is still on its way to its first fetch: let it list the bundle and open its first song, as a launch does
  for (let i = 0; i < 400 && !app.run("S.songKey"); i++) await new Promise(r => setTimeout(r, 5));
  assert.equal(app.run("S.songKey"), "albums/starters/moonlight-sonata-1.mid", "the launch opened the player's first song from the bundle");
  app.run(`S.CATALOG = {Starters: ${JSON.stringify(STARTERS)}}`); // the package ships the Starters alone (tools/package.mjs --player)
  // sound is not under test: record which song play() was asked to start
  app.run("S.played = []; play = async () => { S.played.push(S.songKey); }; stop = () => {}; updateChipBtnImpl = async () => {}; playGateWait = async () => {}");
  return app;
}
const pick = (app, p) => app.run(`(() => { const g = playerGames().find(x => x.id === "pub:Starters"); return playerQueueStart(g.songs, g.songs.findIndex(s => s[1] === ${JSON.stringify(p)})); })()`);

test("player starters: the Library lists every bundled starter under its own path", async () => {
  const app = await playerWithStarters();
  const g = j(app.run(`playerGames().find(x => x.id === "pub:Starters")`));
  assert.deepEqual(g.songs.map(s => s[1]).sort(), STARTERS.map(s => s[1]).sort());
  assert.equal(new Set(g.songs.map(s => s[1])).size, STARTERS.length, "no two rows share a file");
});

test("player starters: every starter opens and is the song that plays — A, then B, then B again, for every pair", async () => {
  const app = await playerWithStarters();
  for (const [, a] of STARTERS) for (const [tb, b] of STARTERS) {
    for (const p of [a, b, b]) {
      app.run("S.infoFull = ''");
      await pick(app, p);
      assert.doesNotMatch(app.run("S.infoFull || ''"), /couldn't/, tb + ": no failure said");
      assert.equal(app.run("S.songKey"), p, "the open song is the picked one");
      assert.equal(app.run("S.currentPath"), p);
      assert.equal(app.run("S.played.at(-1)"), p, "play() started the picked song");
      assert.equal(app.run("songTitleOf(S.songKey)"), app.run(`songTitleOf(${JSON.stringify(p)})`));
    }
  }
});

test("player starters: a song that cannot open says so and the song before it does NOT play under the new pick", async () => {
  const bad = STARTERS[1][1], good = STARTERS[0][1];
  const app = await playerWithStarters([bad]);
  await pick(app, good);
  assert.equal(app.run("S.played.at(-1)"), good);
  const n = app.run("S.played.length");
  app.run("S.player.repeat = 'off'");
  await pick(app, bad);
  assert.ok(!j(app.run("S.played")).slice(n).includes(good) || app.run("S.currentPath") !== bad, "the old song never plays while the bar names the new one");
  if (app.run("S.currentPath") === bad) assert.equal(app.run("S.played.length"), n, "nothing started for a song that did not open");
  else assert.equal(app.run("S.played.at(-1)"), app.run("S.currentPath"), "it skipped on: what plays is what the bar names");
  assert.equal(app.run("S.songKey"), app.run("S.played.at(-1)"), "the open song and the playing song agree");
});
