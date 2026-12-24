// tests/system-names.test.mjs — game-system and maker names live in one list (src/systems.js) behind one switch
// (src/edition.js CONSOLE_NAMES), to-do #2696: nothing else a person can read may name one, and a package made with the
// switch off names none.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync, rmSync, mkdtempSync } from "node:fs";
import { spawnSync } from "node:child_process";
import { tmpdir } from "node:os";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { createApp } from "./harness.mjs";
import { SYS_WORDS, SYS_DIRS, sysText, sysWord } from "../src/systems.js";
import { ALLOWED, LIST, lineOf, namesIn, packageFiles, repoFiles, scan } from "../tools/system-names.mjs";

const root = path.dirname(new URL("./", import.meta.url).pathname.replace(/\/$/, ""));
const read = f => readFileSync(path.join(root, f), "utf8");
const j = x => JSON.parse(JSON.stringify(x));

test("no screen, help entry, message or spoken label names a system or a maker outside src/systems.js", () => {
  const files = repoFiles(root);
  assert.ok(files.length > 100 && files.includes("help/help.html") && !files.includes(LIST));
  const {hits} = scan(files, read);
  assert.deepEqual(hits.map(lineOf), [], "take the word from src/systems.js: sysWord(\"nes\") in code, {{nes}} in help/help.html (and index.html, inside a data-systext element)");
});

test("the check sees a name in a string, a template, a page's text and its attributes; not in a comment, a folder or a file name", () => {
  const seen = (file, text) => scan([file], () => text, {allowed: []}).hits.map(h => h.name);
  assert.deepEqual(seen("a.js", 'const a = "Your SNES games";'), ["SNES"]);
  assert.deepEqual(seen("a.js", "const a = `${1} Amiga songs`;"), ["Amiga"]);
  assert.deepEqual(seen("a.js", 'const a = "Reads Sony\'s driver, the Game boy and PC Engine";'), ["Sony", "Game boy", "PC Engine"]);
  assert.deepEqual(seen("a.js", '// the NES\nconst a = ["nes", "albums/snes/", "../psx/psf.mjs", "square", "genesis"]; /* Sega */'), []);
  assert.deepEqual(seen("a.html", '<!-- NES -->\n<p id="nes" data-x="snes">Play <b>PS2</b> files</p><button aria-label="Nintendo games"></button><b>snes</b>'), ["Nintendo", "PS2", "snes"]);
  assert.deepEqual(seen("a.html", "<p>{{genesis}} and {{nes.long}}, lines, 3 GB, a square wave, rare songs</p>"), []);
});

test("every exception is still needed, and says why", () => {
  const src = f => read(f);
  for (const a of ALLOWED) {
    assert.ok(a.why && a.why.length > 5, a.file + ": why?");
    assert.ok(scan([a.file], src).used.has(a), a.file + " no longer says " + a.text + ": drop it from ALLOWED");
  }
});

test("the list: both halves of every pair, no name in a plain half, plain names that tell the systems apart, no unused or unknown key", () => {
  for (const [key, w] of Object.entries(SYS_WORDS)) {
    assert.ok(Array.isArray(w) && w.length === 2 && w[0] && w[1], key);
    assert.deepEqual(namesIn(w[1], true), [], key + "'s plain half names a system: " + w[1]);
  }
  for (const suffix of ["", ".long"]) for (const named of [true, false]) {
    const words = SYS_DIRS.map(([k]) => sysWord(k + suffix, named));
    assert.equal(new Set(words).size, SYS_DIRS.length, words.join(", "));
  }
  const words = SYS_DIRS.flatMap(([k]) => sysWord(k + ".search", false).split("|"));
  assert.equal(new Set(words).size, words.length, "one plain search word finds one system");
  assert.throws(() => sysWord("no-such"));
  const pages = read("index.html") + read("help/help.html"), code = repoFiles(root).filter(f => f.endsWith(".js")).map(read).join("\n");
  const used = [...pages.matchAll(/\{\{([\w.]+)\}\}/g)].map(m => m[1]);
  for (const k of used) assert.ok(SYS_WORDS[k], "{{" + k + "}} is not in src/systems.js");
  const byCode = SYS_DIRS.flatMap(([k]) => [k, k + ".long", k + ".search"]);
  for (const k of Object.keys(SYS_WORDS)) assert.ok(used.includes(k) || byCode.includes(k) || code.includes('sysWord("' + k + '")'), k + " is used nowhere");
  // index.html is filled in by initSystemNames: each {{key}} sits in an element marked data-systext that holds text only
  const index = read("index.html").replace(/<!--[\s\S]*?-->/g, "");
  const inside = [...index.matchAll(/<(\w+)[^>]*\bdata-systext\b[^>]*>([^<]*)/g)].map(m => m[0]).join("\n");
  assert.equal((inside.match(/\{\{/g) || []).length, (index.match(/\{\{/g) || []).length, "a {{key}} in index.html outside a data-systext element would show as typed");
});

test("the switch is on in the repo, and the names are the ones Josh knows", async () => {
  assert.match(read("src/edition.js"), /^export const CONSOLE_NAMES = true;$/m);
  const app = await createApp({edition: "player"});
  assert.deepEqual(j(app.run("PLAYER_SYSTEMS.map(s => s.label)")), ["NES", "Game Boy", "SNES", "Genesis", "PS1", "PS2", "N64"]);
  assert.deepEqual(j(app.run("PLAYER_SYSTEMS.find(s => s.dir === 'snes').words")), ["snes", "super nes", "super nintendo", "super famicom", "sfc"]);
  assert.deepEqual(j(app.run("FOLDER_NAMES")), {nes: "NES", "game-boy": "Game Boy", snes: "Super NES", genesis: "Genesis", ps1: "PlayStation", ps2: "PlayStation 2", n64: "Nintendo 64", imports: "Imports", local: "Not saved yet"});
  assert.equal(app.run("VOICE_GROUPS[0][0]"), "NES / waves");
});

test("switch off: labels, headings in order, covers, search, folders and help all say the plain words; colours and box art still find their system", async () => {
  const draft = t => JSON.stringify({capture: true, title: t, ppq: 96, timesig: [4, 4], tempos: [], tracks: []});
  const storage = {};
  for (const [, dir] of SYS_DIRS) storage["ff1roll-draft-albums/" + dir + "/game-" + dir + "/track-01.mid"] = draft("Song");
  const off = await createApp({edition: "player", consoleNames: false, storage}), on = await createApp({edition: "player", storage});
  for (const a of [off, on]) a.run("S.CATALOG = {}");
  assert.deepEqual(j(off.run("playerBySystem(playerGames()).map(g => g.label)")), ["8-bit", "16-bit", "16-bit FM", "32-bit", "64-bit", "128-bit", "Handheld"]);
  assert.deepEqual(j(on.run("playerBySystem(playerGames()).map(g => g.label)")), ["Game Boy", "Genesis", "N64", "NES", "PS1", "PS2", "SNES"]);
  const find = q => j(off.run("playerFilter(playerGames(), " + JSON.stringify(q) + ").map(g => g.system)"));
  for (const [q, sys] of [["16-bit", "16-bit"], ["16-bit fm", "16-bit FM"], ["8-bit", "8-bit"], ["8 bit", "8-bit"], ["spc", "16-bit"], ["handheld", "Handheld"], ["128-bit", "128-bit"]]) assert.deepEqual(find(q), [sys], q);
  const covers = a => j(a.run("playerGames().map(g => [g.folder, playerCover(g)])")).sort();
  const c0 = covers(off), c1 = covers(on);
  c0.forEach(([id, svg], i) => {
    assert.deepEqual(namesIn(svg), [], id);
    assert.equal(svg.match(/fill="(#\w+)" opacity|fill="(#\w+)"/g).join(), c1[i][1].match(/fill="(#\w+)" opacity|fill="(#\w+)"/g).join(), id + " keeps its colour");
  });
  assert.deepEqual(j(off.run("playerGames().map(g => !!coverRuleOf(g.system))")), SYS_DIRS.map(() => true), "box art is still looked up");
  assert.equal(off.run('folderTitle("snes/sky-quest")'), "16-bit console \u203a Sky Quest");
  assert.equal(off.run("VOICE_GROUPS[0][0]"), "8-bit / waves");
  const help = sysText(read("help/help.html"), false);
  assert.deepEqual(scan(["h.html"], () => help, {allowed: []}).hits, []);
  assert.doesNotMatch(help, /\{\{/);
  off.context.__html = help;
  for (const e of j(off.run("playerHelpParse(__html)"))) assert.ok(e.body.length < 1650, e.id + " is " + e.body.length + " chars: the on-device model gets 3000 for all it is shown");
});

test("a Retro Player packaged with the switch off names no system and no maker, anywhere; packaged as usual it names them", async () => {
  const dir = mkdtempSync(path.join(tmpdir(), "nr-names-"));
  try {
    for (const [out, extra] of [["off", ["--plain-names"]], ["on", []]]) {
      const r = spawnSync(process.execPath, ["tools/package.mjs", "--player", "--out", path.join(dir, out), ...extra], {cwd: root, encoding: "utf8"});
      assert.equal(r.status, 0, r.stderr);
    }
    const at = d => f => readFileSync(path.join(dir, d, f), "utf8");
    const files = packageFiles(path.join(dir, "off"));
    assert.ok(files.includes(LIST) && files.includes("help/help.html") && files.some(f => f.startsWith("tools/psx/")) && files.some(f => f.endsWith("album.json")));
    assert.deepEqual(scan(files, at("off")).hits.map(lineOf), [], "the list itself included");
    assert.match(at("off")("src/edition.js"), /^export const CONSOLE_NAMES = false;$/m);
    assert.equal(JSON.parse(at("off")("BUILD.json")).consoleNames, false);
    const list = await import(pathToFileURL(path.join(dir, "off", LIST)).href);
    for (const [k, w] of Object.entries(SYS_WORDS)) assert.deepEqual([...list.SYS_WORDS[k]], ["", w[1]], k);
    assert.match(at("on")("src/edition.js"), /^export const CONSOLE_NAMES = true;$/m);
    assert.equal(JSON.parse(at("on")("BUILD.json")).consoleNames, true);
    assert.ok(scan([LIST], at("on")).hits.length > 5);
  } finally { rmSync(dir, {recursive: true, force: true}); }
});
