// tests/retro-lanes.test.mjs — the Retro Player's note lanes for every song, the one choice of lanes, note grid or Scopes, the way back
// from a zoom, a muted voice, and taking a song with a heart off the list (retro-player#33 AC5, to-do #2829).
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createApp } from "./harness.mjs";
import { catalogueRead } from "../src/platform/catalogue.js";

const FILE = JSON.parse(readFileSync("albums/discover/catalogue.json", "utf8")), CAT = catalogueRead(FILE, "albums/discover/");
const J = (app, expr) => JSON.parse(app.run("JSON.stringify(" + expr + ")"));
const N = (p = 60) => [{t: 0, d: 48, p, v: 80, ch: 0}, {t: 480, d: 48, p: p + 2, v: 80, ch: 0}];
const page = () => createApp({edition: "player"});
function put(app, tracks, path = "albums/nes/castle-quest/track-01.mid") {
  app.run(`S.song = ${JSON.stringify({ppq: 480, timesig: [4, 4], tempos: [{tick: 0, usq: 500000, sec: 0}], tracks})}; S.songKey = S.currentPath = ${JSON.stringify(path)};
    S.trackState = S.song.tracks.map(() => ({muted: false, solo: false})); lanesSync(); 0`);
}
const cell = i => "S.lanes.cells[" + i + "]";

test("retro lanes: every console's voices have names a person reads, and no two are alike", async () => {
  const app = await page(), names = a => J(app, "laneNames({tracks: " + JSON.stringify(a.map(name => ({name}))) + "})");
  assert.deepEqual(names(["pulse1", "pulse2", "triangle", "noise", "dpcm"]), ["Pulse 1", "Pulse 2", "Triangle", "Noise", "Samples"]);
  assert.deepEqual(names(["voice0", "voice7", "voice3 kit", "drums"]), ["Voice 1", "Voice 8", "Voice 4 drums", "Drums"], "that chip counts from 0");
  assert.deepEqual(names(["fm1", "psg2", "dac"]), ["FM 1", "PSG 2", "Samples"]);
  assert.deepEqual(names(["ch 1 prog 3", "ch 2 prog 0,5", "ch 10 prog 0 kit", "ch 0 inst 12", "ch 4 drums"]), ["Part 1", "Part 2", "Part 10 drums", "Part 1 (2)", "Part 5 drums"]);
  assert.deepEqual(names(["Lead guitar", "lead_synth", "", "Piano", "Piano"]), ["Lead guitar", "Lead synth", "Track 3", "Piano", "Piano (2)"], "a person's own words stay");
});

test("retro lanes: an own song gets a lane per voice, from 1 to 24; a voice's drum hits share its lane and are heard with it", async () => {
  const app = await page();
  for (const n of [1, 24]) { put(app, Array.from({length: n}, (_, i) => ({name: "ch " + (i + 1) + " prog 0", notes: N(40 + i)})), "albums/ps1/a/" + n + ".mid"); assert.equal(app.run("S.lanes.cells.length"), n); assert.equal(app.el("playerlanes").hidden, false); }
  put(app, [{name: "voice0", notes: N()}, {name: "voice3", notes: N()}, {name: "voice5", notes: []}, {name: "voice3 kit", notes: N(36)}]);
  assert.deepEqual(J(app, "S.lanes.cells.map(c => [c.name, c.tis, c.lane.notes.length])"), [["Voice 1", [0], 2], ["Voice 4", [1, 3], 4]], "the empty voice has none");
  app.run("laneTap(1)");
  assert.deepEqual(J(app, "[0, 1, 3].map(i => trackAudible(i))"), [false, true, true]);
  app.run("laneTap(1)");
  assert.deepEqual(J(app, "S.trackState.map(s => s.solo)"), [false, false, false, false]);
});

test("retro lanes: a song with one voice says so, and a tap changes nothing unless it is muted", async () => {
  const app = await page();
  put(app, [{name: "wave", notes: N()}]);
  assert.equal(app.el("planehint").textContent, "This song has one voice.");
  app.run("laneTap(0)"); assert.equal(app.run("S.trackState[0].solo"), false);
  app.run("S.trackState[0].muted = true; lanesSync(); laneTap(0)"); assert.deepEqual(J(app, "S.trackState[0]"), {muted: false, solo: false});
});

test("retro lanes: with more voices than fit, the last lane in sight is cut, so it is plain there are more", async () => {
  const app = await page();
  for (const h of [255, 360, 520, 780, 1120]) { const lane = app.run("laneHeight(24, " + h + ")"); assert.ok(lane >= 56, h + ": " + lane); assert.ok(Math.abs(h / lane % 1 - 0.5) < 1e-6, h + ": " + h / lane); }
  assert.equal(app.run("laneHeight(4, 780)"), 56, "all fit: the lanes share the room");
});

test("retro lanes: the note grid is fitted again when its ruler changes height after the first fit, unless he zoomed", async () => {
  const app = await page();
  put(app, [{name: "pulse1", notes: [...N(36), ...N(90)]}]);
  const w = app.el("rollwrap"); w.clientWidth = 1000; w.clientHeight = 780;
  app.run("S.songEndTick = 7680; S.RULER_H = 78; fitViewWhole(); S.RULER_H = 48");
  assert.equal(app.run("rollZoomed()"), true, "the fit was made for the taller ruler");
  app.run("playerBar()"); assert.equal(app.run("rollZoomed()"), false);
  app.run("S.view.pxq *= 3; S.view.rowH = 31; playerBar(); S.RULER_H = 63; playerBar()"); assert.equal(app.run("S.view.rowH"), 31, "his own zoom is left alone");
  assert.equal(app.run("rollZoomed()"), true); app.run("S.lanes.view = 'grid'; notesZoomReset()"); assert.equal(app.run("rollZoomed()"), false, "Reset zoom");
});

test("retro lanes: a drone over a long song is still found, and so are the notes after it", async () => {
  const app = await page();
  app.run(`globalThis.__l = laneNotes({ppq: 480, tempos: [{tick: 0, usq: 500000, sec: 0}], tracks: [{notes: [{t: 0, d: 960000, p: 30}, ...Array.from({length: 5000}, (_, i) => ({t: i * 192, d: 100, p: 60}))]}]}, 0)`);
  const got = J(app, "laneInView(__l, 500, 501).map(n => [n.p, n.a <= 501, n.b > 500])");
  assert.ok(got.length >= 5 && got.every(g => g[1] && g[2])); assert.equal(got[0][0], 30);
  assert.deepEqual(J(app, "laneInView(__l, 1001, 1010)"), [], "past the end");
});

test("retro lanes: Note grid is one remembered choice for every song, and the lanes are the default", async () => {
  const app = await page();
  put(app, [{name: "pulse1", notes: N()}]);
  const seen = () => [app.el("playerlanes").hidden, app.run("S.lanes.over"), app.el("pviewgrid").getAttribute("aria-pressed"), app.run("localStorage.getItem(NOTES_VIEW_KEY)")];
  assert.deepEqual(seen(), [false, true, "false", null]);
  app.el("pviewgrid").click();
  assert.deepEqual(seen(), [true, false, "true", "grid"]);
  put(app, [{name: "pulse1", notes: N()}], CAT.tracks[0].path);
  assert.equal(app.el("playerlanes").hidden, true, "a Discover song follows it too");
  app.el("pviewlanes").click();
  assert.deepEqual(seen(), [false, true, "false", null]);
});

test("retro lanes: Lanes, Note grid and Scopes are one choice of three with one memory; what was chosen before carries over", async () => {
  const app = await page(), VIEWS = ["lanes", "grid", "scopes"];
  const lit = a => VIEWS.filter(v => a.el("pview" + v).getAttribute("aria-pressed") === "true"), kept = a => [a.store.get("nr-player-notes") ?? null, a.store.get("nr-player-view") ?? null];
  const shows = a => [a.el("playerlanes").hidden, a.el("playerscopes").hidden];
  assert.match(app.el("planehint").textContent, /Play a song to see its voices/, "before a song the line says why there is nothing");
  put(app, [{name: "pulse1", notes: N()}, {name: "pulse2", notes: N()}]);
  for (const [v, store, seen] of [["scopes", "scopes", [true, false]], ["grid", "grid", [true, true]], ["scopes", "scopes", [true, false]], ["scopes", "scopes", [true, false]], ["lanes", null, [false, true]]]) {
    app.el("pview" + v).click();
    assert.deepEqual([lit(app), kept(app), shows(app)], [[v], [store, null], seen], v);
  }
  // zoomed lanes: nothing to reset in Scopes
  app.run("S.lanes.sec = 3; lanesSync()"); assert.equal(app.el("pviewreset").hidden, false);
  app.el("pviewscopes").click(); assert.equal(app.el("pviewreset").hidden, true);
  // a song without voices: the lanes, and the line says why; the choice is back with the next song that has some
  put(app, [{name: "text", notes: []}], "albums/nes/castle-quest/track-02.mid");
  assert.deepEqual([lit(app), kept(app), shows(app)], [["lanes"], ["scopes", null], [false, true]]);
  assert.equal(app.el("planehint").textContent, "This song has no voices to show.");
  assert.equal(app.el("pviewscopes").getAttribute("aria-label"), "Scopes. This song has no voices to show.");
  put(app, [{name: "pulse1", notes: N()}], "albums/nes/castle-quest/track-03.mid");
  assert.deepEqual([lit(app), shows(app), app.el("planehint").textContent, app.el("pviewscopes").getAttribute("aria-label")], [["scopes"], [true, false], "Press Play to see the waves.", "Scopes"]);
  // the two memories of before become the one: Scopes on wins (it lay over the others), off leaves the other
  for (const [notes, view, want] of [["grid", "scopes", "scopes"], [null, "scopes", "scopes"], ["grid", "roll", "grid"], [null, "roll", "lanes"], [null, "weird", "lanes"], ["grid", null, "grid"]]) {
    const storage = {"ff1roll-mode": "learning", ...(notes && {"nr-player-notes": notes}), ...(view && {"nr-player-view": view})};
    const again = await createApp({edition: "player", storage});
    assert.deepEqual([again.run("S.lanes.view"), lit(again), kept(again)], [want, [want], [want === "lanes" ? null : want, null]], [notes, view].join());
  }
});

test("retro lanes: Reset zoom shows only while zoomed and brings the usual six seconds back", async () => {
  const app = await page();
  put(app, [{name: "pulse1", notes: N()}, {name: "pulse2", notes: N()}]);
  assert.equal(app.el("pviewreset").hidden, true);
  assert.deepEqual([app.run("lanesZoom(6, 2)"), app.run("lanesZoom(6, 100)"), app.run("lanesZoom(6, 0.01)")], [3, 1.5, 30]);
  app.run("S.lanes.sec = 3; lanesSync()");
  assert.equal(app.el("pviewreset").hidden, false);
  app.el("pviewreset").click();
  assert.deepEqual([app.run("S.lanes.sec"), app.el("pviewreset").hidden], [6, true]);
  app.run("S.lanes.sec = 3");
  put(app, [{name: "pulse1", notes: N()}, {name: "pulse2", notes: N()}], "albums/nes/castle-quest/track-02.mid");
  assert.equal(app.run("S.lanes.sec"), 6, "another song starts unzoomed");
});

test("retro lanes: a muted voice says so in words; one silenced by a solo is only paler", async () => {
  const app = await page();
  put(app, [{name: "pulse1", notes: N()}, {name: "pulse2", notes: N()}, {name: "noise", notes: N()}]);
  app.run("playerTrackMute(1); lanesSync()");
  assert.match(app.run(cell(1) + ".stateEl.innerHTML"), /Muted/);
  assert.match(app.run(cell(1) + ".el.getAttribute('aria-label')"), /^Pulse 2, muted\./);
  assert.deepEqual(J(app, "S.lanes.cells.map(c => [c.muted, c.dim])"), [[false, false], [true, true], [false, false]]);
  app.run("laneTap(0)");
  assert.equal(app.run(cell(0) + ".stateEl.textContent"), "Alone");
  assert.deepEqual(J(app, "S.lanes.cells.map(c => [c.muted, c.dim])"), [[false, false], [true, true], [false, true]]);
  assert.match(app.el("planehint").textContent, /^Tap it again to hear them all\./);
});

test("retro lanes: the roll is not drawn while the lanes cover it, nor in a box with no size, and is drawn again after", async () => {
  const app = await page();
  put(app, [{name: "pulse1", notes: N()}]);
  app.run("S.sceneValid = true; playbackFrameImpl()"); assert.equal(app.run("S.sceneValid"), false, "covered: nothing drawn, nothing kept");
  app.run('notesSetView("grid"); document.getElementById("roll").width = 0; S.sceneValid = true');
  assert.doesNotThrow(() => app.run("playbackFrameImpl()"));
  assert.equal(app.run("S.sceneValid"), false);
});

test("retro lanes: taking a Discover song out of the Library asks only when its heart would go too", async () => {
  const app = await page(), p = JSON.stringify(CAT.tracks[0].path);
  app.context.__cat = JSON.stringify(FILE); app.run("discoverCatalogueSet(JSON.parse(__cat))");
  const state = () => [app.run(`discoverKept(${p})`), app.run(`listIsFav(${p})`)], asking = () => app.el("confirmsheet").classList.contains("on");
  const tap = () => app.run(`globalThis.__k = discoverKeepTap(${p}); 0`), done = () => app.run("__k");
  tap(); await done(); assert.deepEqual(state(), [true, false]);
  tap(); await done(); assert.deepEqual([...state(), asking()], [false, false, false], "no heart: no question");
  app.run(`playerFavSet(${p}, true)`); assert.deepEqual(state(), [true, true]);
  tap(); assert.equal(asking(), true); assert.match(app.el("cfBody").textContent, /heart goes too/);
  app.el("cfCancel").onclick(); await done(); assert.deepEqual(state(), [true, true], "kept as it was");
  tap(); app.el("cfOk").onclick(); await done(); assert.deepEqual(state(), [false, false]);
});
