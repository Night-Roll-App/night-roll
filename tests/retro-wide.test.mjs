// tests/retro-wide.test.mjs — the Retro Player on a big iPad (to-do #2848): one Find covers button, sliders in the app's own
// colours, Discover in three parts, and no console name past the switch. Where things land on the screen at each size is
// tests/e2e/retro-wide.spec.mjs (a real browser).
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createApp } from "./harness.mjs";
import { SYS_WORDS, SYS_DIRS } from "../src/systems.js";

const read = f => readFileSync(new URL("../" + f, import.meta.url), "utf8");
const j = v => JSON.parse(JSON.stringify(v));
// the harness's DOM has no selectors: walk the tree a page was drawn into
const TREE = "const __walk = (el, out = []) => { for (const c of (el && el.children) || []) if (c && typeof c === 'object') { out.push(c); __walk(c, out); } return out; };";
const page = (app, tab, expr) => j(app.run("(() => { " + TREE + ' S.player.tab = ' + JSON.stringify(tab) + '; playerSheetRender(); return __walk(document.getElementById("playerbody")).' + expr + "; })()"));
const player = async (opts = {}) => {
  const app = await createApp({edition: "player", ...opts});
  app.context.__cat = JSON.parse(read("albums/discover/catalogue.json"));
  assert.equal(app.run("discoverCatalogueSet(__cat)"), true);
  return app;
};

test("Settings: one Find covers button, and it says what it does; the switch above it says On and Off", async () => {
  const app = await player();
  const words = page(app, "settings", "map(e => [e.id || '', e.textContent || ''])");
  assert.deepEqual(words.filter(([, t]) => /^find\b.*covers/i.test(t)), [["pcoverfind", "Find missing covers"]]);
  assert.deepEqual(words.filter(([id]) => /^pcovero(n|ff)$/.test(id)), [["pcoveron", "On"], ["pcoveroff", "Off"]]);
  const how = page(app, "settings", "filter(e => e.className === 'pscoverhow').map(e => [e.open, e.children.map(c => c.textContent)])");
  assert.equal(how.length, 1); assert.equal(how[0][0], false, "folded until asked for");
  assert.equal(how[0][1][0], "How covers work"); assert.match(how[0][1][1], /Nothing about you is sent/);
  assert.equal(app.run("PLAYER_HELP_ACTIONS.find_covers.gloss"), "Find missing covers", "Help's button has the same words");
  assert.match(read("help/help.html"), /<b>Settings › Covers<\/b>: <b>On<\/b> or <b>Off<\/b>[^<]*, <b>Find missing covers<\/b>/);
});

test("sliders: every one in Settings and Tracks carries its place, and is drawn in the app's colours, 44 px to touch", async () => {
  const app = await player();
  const at = (...a) => app.run("playerRangeAt(" + a.join() + ")");
  assert.deepEqual([at(0, 10, 2.5), at(25, 200, 25), at(25, 200, 200), at(0, 1, 7), at(3, 3, 3)], [0.25, 0, 1, 1, 0]);
  const ranges = page(app, "settings", "filter(e => e.type === 'range').map(e => e.classList.contains('psrange'))");
  assert.deepEqual(ranges, [true, true, true], "fade, speed, volume");
  const src = read("src/player/player.js");
  assert.equal((src.match(/\.type = "range"/g) || []).length, (src.match(/^\s*playerRange\(\w+\);/gm) || []).length, "a new slider goes through playerRange too");
  const css = read("css/app.css"), rule = css.split("\n").filter(l => l.includes("input.psrange"));
  assert.match(rule[0], /appearance: none;.*height: 44px/);
  assert.ok(!rule.some(l => /#[0-9a-f]{3,6}\b|white/i.test(l.slice(l.indexOf("{")))), "tokens only: the same in light and dark");
});

test("Discover: three parts, in the order a phone stacks them, and the parts are nothing to a phone's layout", async () => {
  const app = await player();
  const parts = page(app, "discover", "filter(e => /^psd(start|shelves|makers|hero|shelf)$/.test(e.className || '')).map(e => e.className)");
  assert.deepEqual(parts, ["psdstart", "psdhero", "psdshelves", "psdshelf", "psdshelf", "psdshelf", "psdmakers"]);
  assert.match(read("css/app.css"), /^  \.psdpage, \.psdpage > div \{ display: contents; \}/m);
});

test("Discover on an iPad: a shelf that would hold only the song that plays is left out; so is any single one on a phone", async () => {
  const app = await player(), one = app.run("discoverTracks()[0].path"), shelves = () => page(app, "discover", "filter(e => e.className === 'psdshelf').length");
  app.context.__one = one; app.run("saveRecentSongsRaw([{key: __one}]); S.currentPath = __one");
  app.run('S.player.layout = "phone"'); assert.equal(shelves(), 3, "it only repeats the shelf under it (to-do #2969)");
  app.run('S.player.layout = "tablet"'); assert.equal(shelves(), 3);
  app.run("S.currentPath = null"); assert.equal(shelves(), 4, "once it is not the one playing, it is a way back");
});

test("console names: with the switch off, Discover and Settings name none", async () => {
  const names = [...new Set(SYS_DIRS.flatMap(([k]) => [SYS_WORDS[k][0], SYS_WORDS[k + ".long"][0]]))];
  const said = async (consoleNames, tab) => page(await player({consoleNames}), tab, "flatMap(e => [e.textContent || '', e.getAttribute && e.getAttribute('aria-label') || '', typeof e.innerHTML === 'string' ? e.innerHTML : ''])").join("\n").toLowerCase();
  const found = text => names.filter(n => new RegExp("\\b" + n.toLowerCase() + "\\b").test(text));
  for (const tab of ["discover", "settings"]) assert.deepEqual(found(await said(false, tab)), [], tab);
  assert.ok(found(await said(true, "discover")).length >= 3, "with it on they are there, so the look above does find them");
});
