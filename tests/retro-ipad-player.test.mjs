// tests/retro-ipad-player.test.mjs — the Retro Player's own screen on an iPad (retro-player#33 AC1, to-do #2804): Night
// Roll's transport row never shows, the bar and dock have the parts the story names, a phone gets none of them, and a
// keyboard plays and skips without the editor's keys.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createApp } from "./harness.mjs";

const read = f => readFileSync(new URL("../" + f, import.meta.url), "utf8");
const css = read("css/app.css"), html = read("index.html");
const j = v => JSON.parse(JSON.stringify(v));
const block = query => { const all = css.split("\n"), i = all.findIndex(l => l.trim().startsWith("@media " + query + " {")); assert.ok(i >= 0, query); return all.slice(i + 1, all.indexOf("  }", i)).join("\n"); };
const TABLET = "(min-width: 481px) and (min-height: 501px)";

test("ipad player: the editor's rows are gone at iPad size too, and the query is the script's own", async () => {
  const app = await createApp({edition: "player"});
  assert.equal(app.run("PLAYER_TABLET"), TABLET);
  assert.match(block(TABLET), /body\[data-edition="player"\] header, body\[data-edition="player"\] #trackrow \{ display: none !important; \}/);
  assert.doesNotMatch(css, /plays from the transport row/);
});

test("ipad player: the bar and the dock hold every control the story names, in reading order", async () => {
  const app = await createApp({edition: "player"});
  const order = j(app.run("PLAYER_BAR_ORDER"));
  assert.deepEqual(order.tablet, ["playernowbtn", "playercredit", "playerfav", "playerview", "playertracks", "playerqueue", "playerlib", "playersettings", "playerstatus"]);
  for (const id of [...order.tablet, ...order.strip, "playernowcover", "playermaker", "playerspeed", "playerspeedpop", "playerdockpos"]) assert.match(html, new RegExp('id="' + id + '"'), id);
  const ipad = block(TABLET), size = (id, prop) => +new RegExp(id + " \\{[^}]*[ ;{]" + prop + ": (\\d+)px").exec(ipad)[1];
  assert.ok(size("#playerprog", "height") >= 44, "a finger's height on the scrubber");
  assert.ok(size("#pscrubthumb", "width") >= 20, "a thumb you can see and grab");
  assert.ok(size("#playertrans #playerplay", "width") >= 60, "the big play button");
});

test("ipad player: a phone shows none of the iPad's parts", () => {
  const hide = css.split("\n").find(l => l.startsWith("  #playernowcover, #playermaker,"));
  for (const id of ["#playernowcover", "#playermaker", "#playerbar #playerqueue", "#playerdockpos", "#playerdock #playerspeed", "#playerspeedpop", "#playerfav .plbl", "#playersettings .plbl"]) assert.ok(hide.includes(id), id + " (as strong as the bar's own button rule)");
  assert.match(hide, /\{ display: none; \}/);
  const order = html.slice(html.indexOf('<div id="playerbar">'));
  assert.ok(order.indexOf('id="playerlib"') < order.indexOf('id="playernowbtn"'), "the markup is the phone's order");
});

test("ipad player: Space plays, the arrows skip, the editor's keys do nothing, and a sheet, a field or the scrubber keeps its own", async () => {
  const app = await createApp({edition: "player"});
  const key = (k, at = {}, e = {}) => app.run("playerKeyFor(" + JSON.stringify({key: k, ...e}) + ", " + JSON.stringify(at) + ")");
  assert.equal(key(" "), "play"); assert.equal(key("ArrowRight"), "next"); assert.equal(key("ArrowLeft"), "prev");
  assert.equal(key(" ", {tag: "BUTTON"}), "play", "a button only a finger touched");
  assert.equal(key(" ", {tag: "BUTTON", tabbed: true}), "", "a button the keyboard reached is pressed");
  assert.equal(key(" ", {sheet: true}), "play", "the Library open");
  assert.equal(key(" ", {tag: "BUTTON", sheet: true, modal: true}), "", "a question on screen");
  assert.equal(key("ArrowRight", {sheet: true}), "");
  assert.equal(key("ArrowRight", {role: "slider"}), "", "the scrubber's own 5 seconds");
  assert.equal(key("ArrowRight", {}, {repeat: true}), "eat", "a held arrow skips once");
  assert.equal(key(" ", {tag: "INPUT"}), ""); assert.equal(key("k", {tag: "INPUT"}), "");
  assert.equal(key("ArrowRight", {}, {metaKey: true}), "");
  for (const k of ["k", "x", "q", "r", "c", "Enter"]) assert.equal(key(k), "eat", k);
  assert.equal(key("Enter", {tag: "BUTTON"}), "");
});

test("ipad player: four voices' scopes are two by two upright, and a phone's stay as they were", async () => {
  const app = await createApp({edition: "player"}), cols = (n, w, h) => app.run("scopeGrid(" + [n, w, h].join() + ").cols");
  assert.deepEqual([cols(4, 1000, 1150), cols(4, 796, 900), cols(4, 654, 850), cols(4, 483, 1100)], [2, 2, 2, 2]);
  assert.equal(cols(4, 1342, 800), 4, "on its side");
  assert.deepEqual([cols(4, 366, 600), cols(4, 820, 300), cols(4, 932, 350)], [2, 3, 4], "an iPhone, upright and on its side");
});

test("ipad player: the speed button starts at the song's own speed and offers it among its steps", async () => {
  const app = await createApp({edition: "player"});
  assert.deepEqual(j(app.run("PLAYER_SPEEDS")), [50, 75, 100, 125, 150]);
  assert.equal(app.run("playerSpeed()"), 100);
});
