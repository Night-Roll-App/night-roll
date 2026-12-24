// tests/retro-ipad-library.test.mjs — the Retro Player's pages, column and "…" list on an iPad (retro-player#33 AC2, AC3,
// to-do #2828): where the column and the list go, what the headings say, and that a phone gets none of it.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createApp } from "./harness.mjs";

const css = readFileSync(new URL("../css/app.css", import.meta.url), "utf8");
const j = v => JSON.parse(JSON.stringify(v));
const player = () => createApp({edition: "player"});

test("ipad pages: Up next and Tracks are a column; beside the notes, below them, or over them by the room there is", async () => {
  const app = await player(), place = (w, h) => app.run("playerSidePlace(" + w + ", " + h + ")"), size = (...a) => app.run("playerSideSize(" + a.map(x => JSON.stringify(x)).join() + ")");
  assert.deepEqual(j(app.run("PLAYER_SIDE_TABS")), ["queue", "tracks"]);
  assert.deepEqual([place(1366, 810), place(1024, 1110), place(820, 920), place(744, 880)], ["beside", "beside", "beside", "beside"]);
  assert.deepEqual([place(678, 760), place(507, 1100)], ["below", "below"], "half a screen");
  assert.equal(place(500, 330), "over", "the smallest window");
  for (const [w, h] of [[1366, 810], [820, 920], [744, 880]]) assert.ok(w - size("beside", w, h, false) >= 420, "the notes keep most of " + w);
  assert.ok(size("beside", 1024, 1110, true) > size("beside", 1024, 1110, false), "big text gets a wider column");
  assert.ok(size("below", 507, 1100, false) < 1100 * 0.6);
});

test("ipad pages: the \"…\" list opens at its row, inside the window, and never over the row it belongs to", async () => {
  const app = await player(), W = 1366, H = 1024;
  const spot = (at, w, h, form = false) => j(app.run("playerMenuSpot(" + [JSON.stringify(at), w, h, W, H, form].join() + ")"));
  const more = top => ({left: 1290, right: 1334, top, bottom: top + 44});
  assert.deepEqual(spot(more(200), 340, 300), {x: 994, y: 250}, "under it, right edges together");
  assert.deepEqual(spot(more(900), 340, 300), {x: 994, y: 594}, "no room below: over it");
  const tall = spot(more(500), 340, 800);
  assert.ok(tall.x + 340 <= 1290 && tall.y >= 12 && tall.y + 800 <= H - 12, "neither: beside it " + JSON.stringify(tall));
  assert.equal(spot({left: 20, right: 64, top: 100, bottom: 144}, 340, 300).x, 12, "never off the left edge");
  const form = spot(more(700), 340, 250, true);
  assert.ok(form.y + 250 <= H * 0.55 + 1 || form.y + 250 <= 700, "a form with a field stays clear of the keyboard " + JSON.stringify(form));
});

test("ipad pages: Settings, Help and the column say their headings in plain words", async () => {
  const app = await player(), h = t => j(app.run("playerPlainHead(" + JSON.stringify(t) + ")"));
  assert.deepEqual(h("LOOP COUNT · how many times a looping song plays before the next one"), ["Loop count", "How many times a looping song plays before the next one"]);
  assert.deepEqual(h("VOLUME"), ["Volume", ""]);
  assert.deepEqual(h("ABOUT · NIGHT ROLL RETRO PLAYER"), ["About", "Night Roll Retro Player"]);
  assert.deepEqual(h("ICLOUD · your games on your other devices"), ["iCloud", "Your games on your other devices"]);
  assert.deepEqual(h("TRACKS · DK's Theme · Stage 2"), ["DK's Theme · Stage 2", ""], "the tab says Tracks; a song keeps its own words");
  assert.deepEqual(h("UP NEXT · 4 songs · shuffled"), ["Up next", "4 songs · shuffled"]);
  assert.deepEqual(h("No match"), ["No match", ""]);
});

test("ipad pages: a phone's sheet is never a page or a column, and its headings are not touched", async () => {
  const app = await player();
  for (const layout of ["phone", "strip"]) {
    app.run('S.player.layout = "' + layout + '"; playerSheetOpen("queue")');
    assert.equal(app.run("S.player.sheetMode"), "");
    app.run("playerSheetClose()");
    assert.equal(app.run("S.player.side"), null, "closing it remembers no column");
  }
  // every rule of the page and the column sits in an iPad query
  const lines = css.split("\n"); let q = "";
  for (const l of lines) {
    if (/^  @media /.test(l)) q = l; else if (l === "  }") q = "";
    if (/\[data-side|psplain|#playermenu\.on\[data-at\]|psmenuat/.test(l) && /\{/.test(l)) assert.match(q, /min-width: (481|700|820)px\) and \(min-height: (501|760)px/, l.trim().slice(0, 90));
  }
});

test("ipad pages: a tablet opens the Library as a page and Up next as a column, and the page gives the column back", async () => {
  const app = await player();
  app.run('S.player.layout = "tablet"; playerSheetOpen("queue")');
  assert.equal(app.run("S.player.sheetMode"), "side");
  app.run('playerSheetOpen("library")');
  assert.deepEqual([app.run("S.player.sheetMode"), app.run("S.player.side")], ["page", "queue"]);
  app.run("playerSheetClose()");
  assert.deepEqual([app.run("S.player.sheetMode"), app.run("S.player.tab")], ["side", "queue"]);
  app.run('playerSideToggle("queue")');
  assert.deepEqual([app.run("S.player.sheetMode"), app.run("S.player.side")], ["", null], "the bar's button puts it away");
});

test("ipad library: letters do nothing on a page, scopes beside a column are two by two, and a roll knows when it shows every voice", async () => {
  const app = await player(), key = (k, at) => app.run("playerKeyFor(" + JSON.stringify({key: k}) + ", " + JSON.stringify(at) + ")");
  for (const k of ["z", "q", "x", "m"]) { assert.equal(key(k, {sheet: true}), "eat", k); assert.equal(key(k, {tag: "INPUT", sheet: true}), "", "typing " + k); }
  const cols = (n, w, h, pad) => app.run("scopeGrid(" + [n, w, h, 8, pad].join() + ").cols");
  assert.deepEqual([cols(4, 810, 560, true), cols(4, 662, 330, true)], [2, 2]); assert.equal(cols(4, 820, 300, false), 3, "an iPhone on its side, as before");
  const all = (rowH, y, h) => app.run("playerRollAll(" + JSON.stringify({rowH, y}) + ", " + h + ", 34, 3, 30)");
  assert.equal(all(10, 0, 400), true); assert.equal(all(10, 0, 300), false, "turned: the lowest voice under the edge"); assert.equal(all(10, 60, 400), false, "scrolled past the highest");
});
