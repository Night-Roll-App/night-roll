// tests/player-view.test.mjs — the Retro Player's first song (Moonlight
// Sonata, not the catalog's first) and its roll's zoom-out floor (the whole
// keyboard, top row to bottom row, exactly the roll's height). The DAW keeps
// Für Elise / Overworld and its song-fit floor.
import test from "node:test";
import assert from "node:assert/strict";
import { createApp } from "./harness.mjs";

const STARTERS = ["albums/starters/fur-elise.mid", "albums/starters/gymnopedie-no-1.mid",
  "albums/starters/moonlight-sonata-1.mid", "albums/starters/bach-prelude-in-c.mid"];
const OW = "albums/nes/final-fantasy-i/songs/overworld.mid";

test("player first song: Moonlight Sonata in the player edition; the DAW editions keep theirs", async () => {
  const player = await createApp({edition: "player"});
  assert.equal(player.run(`homeSong(${JSON.stringify(STARTERS)})`), "albums/starters/moonlight-sonata-1.mid");
  assert.equal(player.run(`homeSong(${JSON.stringify([OW, ...STARTERS])})`), "albums/starters/moonlight-sonata-1.mid");
  assert.equal(player.run(`homeSong(["albums/x/a.mid"])`), "albums/x/a.mid", "no Moonlight shipped: the first catalog song");
  const app = await createApp({edition: "app"});
  assert.equal(app.run(`homeSong(${JSON.stringify(STARTERS)})`), "albums/starters/fur-elise.mid");
  const web = await createApp();
  assert.equal(web.run(`homeSong(${JSON.stringify([OW, ...STARTERS])})`), OW);
});

function installSong(app) {
  app.run(`
    song = {ppq: 480, timesig: [4, 4], tempos: [{tick: 0, usq: 500000, sec: 0}],
            tracks: [{name: "t", notes: [{t: 0, d: 480, p: 48, v: 80}, {t: 7200, d: 480, p: 72, v: 80}]}]};
    songKey = "albums/starters/moonlight-sonata-1.mid";
    keyRegions = []; previewSf = null; playCursor = 0; viewMode = "roll";
    songEndTick = 16 * 480; trackState = [{muted: false, solo: false}];
  `);
}

// phone portrait, phone landscape, iPad landscape, iPad portrait (the roll's own height)
const HEIGHTS = [520, 250, 640, 900];

test("player zoom floor: all the way out, the whole keyboard fills the roll — bottom row on the bottom edge, top row under the ruler", async () => {
  const app = await createApp({edition: "player"});
  installSong(app);
  const rows = app.run(`topRow() - botRow() + 1`);
  const PAD = app.run(`rollEndPad()`);
  assert.equal(PAD, 10, "a visible dark pad past each end of the keyboard");
  for (const h of HEIGHTS) {
    app.run(`wrap.clientHeight = ${h}; view.rowH = 0.1; view.y = 1e9; clampView();`);
    const R = app.run(`RULER_H`), rowH = app.run(`view.rowH`);
    assert.ok(Math.abs(rows * rowH - (h - R - 2 * PAD)) < 1e-9, `h=${h}: ${rows} rows x ${rowH} fill ${h - R} less a pad at each end`);
    assert.equal(app.run(`rowHFloor()`), rowH);
    assert.equal(app.run(`view.y`), -PAD, `h=${h}: nothing to scroll at the floor; the top pad shows under the ruler`);
    // zoomed in: scrolling stops with the bottom row's lower edge on the roll's bottom edge, and the top row under the ruler
    app.run(`view.rowH = 20; view.y = 1e9; clampView();`);
    const bottomEdge = app.run(`RULER_H + (topRow() - botRow() + 1) * view.rowH - view.y`);
    assert.ok(Math.abs(bottomEdge - (h - PAD)) < 1e-9, `h=${h}: bottom row ends at ${bottomEdge}, not ${h - PAD} (a pad below it)`);
    app.run(`view.y = -50; clampView();`);
    assert.equal(app.run(`view.y`), -PAD, `h=${h}: the top row stops a pad under the ruler`);
  }
  app.run(`wrap.clientHeight = 600;`);
});

test("player zoom floor: keyRangeRowH math, the open song still framed, a rotation re-clamps", async () => {
  const app = await createApp({edition: "player"});
  for (const [h, R, rows] of [[520, 24, 73], [250, 24, 73], [900, 40, 73], [3000, 24, 73]])
    assert.equal(app.run(`keyRangeRowH(${h}, ${R}, ${rows})`), Math.min(32, (h - R) / rows));
  assert.equal(app.run(`keyRangeRowH(10, 24, 73)`), 0.5, "a sliver never goes to 0 or negative");
  installSong(app);
  app.run(`wrap.clientHeight = 640; fitView();`);
  assert.equal(app.run(`view.rowH`), app.run(`songFitRowH()`), "a song opens framed on its notes, as before");
  assert.ok(app.run(`songFitRowH() > rowHFloor()`), "…and can still zoom out past them to the whole keyboard");
  app.run(`view.rowH = 1; view.y = 1e9; wrap.clientHeight = 300; resize();`);
  assert.equal(app.run(`view.rowH`), app.run(`rowHFloor()`), "resize clamps to the new height's floor");
  app.run(`wrap.clientHeight = 600;`);
});

test("DAW zoom floor unchanged: the song's notes + air, not the keyboard", async () => {
  const web = await createApp();
  installSong(web);
  assert.equal(web.run(`rowHFloor()`), web.run(`songFitRowH()`));
  assert.equal(web.run(`rollEndPad()`), 0, "no end pad in the DAW");
  web.run(`view.y = -50; clampView();`);
  assert.equal(web.run(`view.y`), 0, "the DAW's top row still stops flush under the ruler");
  const R = web.run(`RULER_H`);
  assert.equal(web.run(`rowHFloor()`), Math.min(32, Math.max(4, (600 - 2 * R) / (72 - 48 + 1 + 6))));
});
