// tests/retro-phone.test.mjs — the Retro Player on an iPhone for somebody who opens it for the first time (to-do #2969):
// Playing is true on every page and comes from one place, headings and buttons say what they are. Where things land on the
// screen is tests/e2e/retro-phone.spec.mjs (a real browser).
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createApp } from "./harness.mjs";

const read = f => readFileSync(new URL("../" + f, import.meta.url), "utf8");
const j = v => JSON.parse(JSON.stringify(v));
const TREE = "const __walk = (el, out = []) => { for (const c of (el && el.children) || []) if (c && typeof c === 'object') { out.push(c); __walk(c, out); } return out; }; const __has = (e, c) => String(e.className || '').split(' ').includes(c) || !!(e.classList && e.classList.contains(c));";
const all = (app, expr) => j(app.run("(() => { " + TREE + ' return __walk(document.getElementById("playerbody")).' + expr + "; })()"));
const A = "albums/nes/sky/a.mid", B = "albums/nes/sky/b.mid", C = "albums/snes/deep/c.mid";
async function player(layout = "phone") {
  const app = await createApp({edition: "player"});
  app.context.__cat = JSON.parse(read("albums/discover/catalogue.json"));
  assert.equal(app.run("discoverCatalogueSet(__cat)"), true);
  app.run(`S.CATALOG = {Sky: [["Dawn", "${A}"], ["Dusk", "${B}"]], Deep: [["Reef", "${C}"]]}; S.player.layout = "${layout}"; S.player.bySystem = false; S.player.search = ""; S.player.libView = "list"`);
  return app;
}
// what the open Library says, as the reader sees it: ["Playing · …"] by game
const said = app => all(app, "filter(e => __has(e, 'psrow')).map(r => { const m = __walk(r).find(e => __has(e, 'psrowmeta')), p = __walk(m).find(e => __has(e, 'psplaying')), t = __walk(r).find(e => __has(e, 'psrowtitle')); return [t.textContent, p ? p.textContent : '', __has(r, 'now')]; })").filter(x => x[1] || x[2]);
const put = (app, path, how) => app.run({
  playing: `S.currentPath = "${path}"; S.playing = true; S.player.pausedAt = 0`,
  paused: `S.currentPath = "${path}"; S.playing = false; S.player.pausedAt = 12; S.player.posKey = "${path}"`,
  open: `S.currentPath = "${path}"; S.playing = false; S.player.pausedAt = 0; S.albumRun = null`,
}[how] + "; playerMarksSync()");

test("retro phone: one source says playing, loading, paused, or nothing", async () => {
  const app = await player(), st = p => app.run(`playerSongState(${JSON.stringify(p)})`);
  put(app, A, "playing"); assert.deepEqual([st(A), st(B), st("")], ["playing", "", ""]);
  put(app, A, "paused"); assert.equal(st(A), "paused");
  put(app, A, "open"); assert.equal(st(A), "", "a song that is only open, after a launch or at its end, is not playing");
  app.run(`S.albumRun = {list: [["Dawn", "${A}"]], idx: 0, gen: 1, opening: 1}`); assert.equal(st(A), "loading", "a list's next song on its way");
  put(app, A, "playing"); app.run("S.albumRun = null; heardSec = () => 0; stop = () => { S.playing = false; }; playerToggle()"); assert.equal(st(A), "paused", "paused before the first sound was heard");
  // the last song's place is not the new song's: half a second after a tap nothing says Paused
  app.run("S.albumRun = null"); put(app, A, "paused"); app.run(`S.currentPath = "${B}"`); assert.equal(st(B), "");
  put(app, A, "playing"); app.run("S.blind.secret = true"); assert.equal(st(A), "", "a blind test's tune is not told");
});

test("retro phone: the Library's Playing follows the song while the page stays open", async () => {
  const app = await player();
  put(app, A, "open"); app.run('S.player.libGame = null; playerSheetOpen("library")');
  assert.deepEqual(said(app), [], "a first launch: the song behind the page never played");
  put(app, A, "playing"); assert.deepEqual(said(app), [["Sky", "Playing", true]]);
  put(app, A, "paused"); assert.deepEqual(said(app), [["Sky", "Paused", true]]);
  put(app, A, "playing"); put(app, C, "playing"); assert.deepEqual(said(app), [["Deep", "Playing", true]], "another song, another game");
  put(app, C, "open"); assert.deepEqual(said(app), [], "at its end, or stopped");
});

test("retro phone: a game's page, Up next and Discover say the same", async () => {
  const app = await player();
  put(app, B, "playing"); app.run('S.player.libGame = "pub:Sky"; playerSheetOpen("library")');
  const rows = () => all(app, "filter(e => __has(e, 'pssong')).map(b => [b.children[0].textContent, /svg/.test(b.children[0].innerHTML || ''), __has(b, 'on'), b.getAttribute('aria-label').split(',')[1] || ''])");
  assert.deepEqual(rows()[1], ["▶", false, true, " playing"]);
  put(app, B, "paused"); assert.deepEqual(rows()[1].slice(1), [true, true, " paused"], "two bars, not a play sign");
  put(app, B, "open"); assert.deepEqual(rows()[1].slice(0, 3), ["2", false, false], "its number is back");
  app.run(`S.albumRun = {album: "queue", list: [["Dawn", "${A}"], ["Dusk", "${B}"]], idx: 1, passes: 2, gen: 0}`);
  put(app, B, "playing"); app.run('playerSheetOpen("queue")');
  const top = () => all(app, "filter(e => __has(e, 'pshead')).map(e => e.textContent)")[0];
  assert.equal(top(), "Now playing"); put(app, B, "paused"); assert.equal(top(), "Paused");
  const T = app.run("discoverTracks()[0].path");
  const cards = () => all(app, `filter(e => __has(e, 'psdcard') && __has(e, 'on')).map(e => e.children[2].textContent)`);
  app.run("S.albumRun = null"); put(app, T, "open"); app.run('playerSheetOpen("discover")'); assert.deepEqual(cards(), []);
  put(app, T, "playing"); assert.deepEqual(cards(), ["Playing"]); put(app, T, "paused"); assert.deepEqual(cards(), ["Paused"]);
});

test("retro phone: a song that opens in a list counts as loading until it plays, fails or is overtaken", async () => {
  const app = await player();
  app.run(`S.seen = []; loadSong = async p => { S.seen.push(playerSongState(p)); S.songKey = p; return true; }; updateChipBtn = async () => {}; playGateWait = async () => {}; play = async () => { S.seen.push(S.albumRun.opening > 0); }`);
  await app.run(`S.albumRun = {album: "queue", list: [["Dawn", "${A}"], ["Dusk", "${B}"]], idx: 0, passes: 2, gen: 0}; albumPlayIdx(1)`);
  assert.equal(app.run("S.seen[0]"), "loading");
  assert.equal(app.run("S.albumRun.opening"), 0);
});

test("retro phone: Recently played is there when it says something the shelf under it does not", async () => {
  const shelves = app => all(app, "filter(e => e.className === 'psdshelf').length");
  for (const [layout, one, two] of [["phone", 3, 4], ["tablet", 4, 4]]) {
    const app = await player(layout);
    app.run('S.currentPath = null; saveRecentSongsRaw([{key: discoverTracks()[0].path}]); playerSheetOpen("discover")'); assert.equal(shelves(app), one, layout);
    app.run('saveRecentSongsRaw([{key: discoverTracks()[0].path}, {key: discoverTracks()[1].path}]); playerSheetRender()'); assert.equal(shelves(app), two, layout);
  }
});

test("retro phone: Recent shows whose song it is; an iPad's Library is as it was", async () => {
  for (const [layout, want] of [["phone", "pscover"], ["tablet", "psnum"]]) {
    const app = await player(layout);
    app.run(`S.currentPath = null; saveRecentSongsRaw([{key: "${A}"}]); S.player.libGame = null; playerSheetOpen("library")`);
    assert.deepEqual(all(app, "filter(e => __has(e, 'psrecent')).map(e => e.children[0].className)"), [want]);
  }
});

test("retro phone: words. Keep says where, the strip does not repeat the title, buttons have names", async () => {
  const app = await player(), T = app.run("discoverTracks()[0].path"), strip = () => ["pcredittitle", "pcreditkeep"].map(id => app.el(id).textContent);
  app.run(`S.currentPath = ${JSON.stringify(T)}; discoverStrip()`);
  assert.deepEqual(strip(), [app.run("discoverGameOf(discoverTracks()[0].path).title + ' · ' + discoverMaker(discoverTracks()[0])"), "Keep in Library"]);
  app.run(`discoverKeep(${JSON.stringify(T)}, true)`); assert.equal(strip()[1], "In Library");
  app.run('S.player.layout = "tablet"; discoverStrip()'); assert.equal(strip()[1], "Kept", "an iPad's bar has room for one word");
  app.run('S.player.layout = "phone"');
  app.run('S.player.repeat = "one"; S.player.shuffle = true; playerBar()');
  assert.deepEqual([app.el("playerrepeatlbl").textContent, app.el("playershufflelbl").textContent], ["Repeat one", "Shuffle on"]);
  assert.match(read("index.html"), /id="playerclose"[^>]*><span class="xi"[^>]*>✕<\/span><span class="xl">Close<\/span><span class="xp">Player<\/span>/);
});
