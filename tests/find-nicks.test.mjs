// tests/find-nicks.test.mjs — Find a game's nicknames and second titles (to-do #3099): the short names players use find the
// famous game first, a title typed in full wins, one game sold under two names is one entry, and nothing found before is lost.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createApp } from "./harness.mjs";
import { findGames, findIndexOf, findSearch, findCut, findKey, findId, findSameGame } from "../src/player/find-match.js";
import { buildNames, parseNames } from "../tools/find-names/build.mjs";

const read = f => readFileSync(new URL("../" + f, import.meta.url), "utf8");
const NAMES = read("tools/find-names/names.txt"), LIST = parseNames(NAMES);
// a small shelf, as the lists write it, with the games a nickname could be mistaken for
const SHELF = {
  nes: ["Final Fantasy (USA)", "Final Fantasy II (Japan)", "Final Fantasy III (Japan)", "Mega Man (USA)", "Mega Man 2 (USA)", "Rockman 2 - Dr. Wily no Nazo (Japan)", "Mega Man 3 (USA)", "M_M's Minis Madness (USA)", "Super Mario Bros. (World)", "Super Mario Bros. 2 (USA)", "Super Mario USA (Japan)", "Super Mario Bros. 3 (USA)", "Castlevania (USA)", "Castlevania III - Dracula's Curse (USA)", "Contra (USA)", "Probotector (Europe)", "Shadow of the Ninja (USA)", "Teenage Mutant Ninja Turtles (USA)", "Teenage Mutant Ninja Turtles II - The Arcade Game (USA)", "Dragon Warrior (USA)", "Dragon Quest (Japan)", "Zelda II - The Adventure of Link (USA)", "Legend of Zelda, The (USA)", "Fatal Fury 3 (USA)"],
  snes: ["Final Fantasy II (USA)", "Final Fantasy III (USA)", "Final Fantasy VI (Japan)", "Final Fight 3 (USA)", "Mega Man X (USA)", "Mega Man X2 (USA)", "Super Mario World (USA)", "Donkey Kong Country (USA)", "Super Donkey Kong (Japan)", "Donkey Kong Country 2 - Diddy's Kong Quest (USA)", "Donkey Kong Classics (USA)", "Legend of Zelda, The - A Link to the Past (USA)", "Chrono Trigger (USA)", "Street Fighter II (USA)", "Secret of Mana (USA)", "Super Castlevania IV (USA)"],
  genesis: ["Sonic The Hedgehog (USA)", "Sonic The Hedgehog 2 (USA)", "Sonic Spinball (USA)", "Streets of Rage (USA)", "Streets of Rage 2 (USA)"],
  n64: ["Legend of Zelda, The - Ocarina of Time (USA)", "Legend of Zelda, The - Majora's Mask (USA)", "Super Mario 64 (USA)", "GoldenEye 007 (USA)", "Re-Volt (USA)"],
  ps1: ["Final Fantasy VII (USA)", "Final Fantasy IX (USA)", "Final Fantasy Tactics (USA)", "Fighting Force (USA)", "Fighting Force 2 (USA)", "Castlevania - Symphony of the Night (USA)", "Mega Man X4 (USA)", "Metal Gear Solid (USA)", "Resident Evil (USA)", "Resident Evil 2 (USA)", "CT Special Forces (Europe)", "Tekken (USA)", "Tekken 3 (USA)", "007 Racing (USA)"],
  ps2: ["Resident Evil 4 (USA)", "Grand Theft Auto - San Andreas (USA)", "Grand Theft Auto III (USA)", "TMNT (USA)", "Shadow of the Colossus (USA)"],
};
const shelf = Object.entries(SHELF).flatMap(([s, names]) => findGames([names.map(n => n + ".png")], s)), ix = findIndexOf(shelf);
const found = q => findCut(findSearch(ix, q)), top = q => { const h = found(q)[0]; return h ? h.g.system + " " + h.g.name : ""; };

test("the app's list is made from the readable one, holds no name, and no nickname stands twice", () => {
  const made = buildNames(NAMES), code = read("src/player/find-nicks.js");
  assert.equal(code, made, "node tools/find-names/build.mjs");
  assert.doesNotMatch(code.replace(/^\/\/.*$/gm, ""), /"/, "numbers only");
  assert.ok(LIST.nicks.length >= 60, String(LIST.nicks.length));
  assert.throws(() => buildNames("ab : nes Some Quest\nab : nes Other Quest"), /twice/);
});

test("the short names players use: the game they mean is first", () => {
  for (const [q, want] of [["ff", "nes Final Fantasy"], ["ff1", "nes Final Fantasy"], ["ff3", "snes Final Fantasy VI"], ["ff6", "snes Final Fantasy VI"], ["ff7", "ps1 Final Fantasy VII"], ["FF VII", "ps1 Final Fantasy VII"], ["ff 9", "ps1 Final Fantasy IX"], ["ff tactics", "ps1 Final Fantasy Tactics"], ["fft", "ps1 Final Fantasy Tactics"],
    ["sotn", "ps1 Castlevania: Symphony of the Night"], ["castlevania sotn", "ps1 Castlevania: Symphony of the Night"], ["cv3", "nes Castlevania III: Dracula's Curse"], ["cv4", "snes Super Castlevania IV"], ["mm", "nes Mega Man"], ["mm2", "nes Mega Man 2"], ["mmx", "snes Mega Man X"], ["mmx2", "snes Mega Man X2"], ["mmx4", "ps1 Mega Man X4"],
    ["smb", "nes Super Mario Bros."], ["smb1", "nes Super Mario Bros."], ["smb3", "nes Super Mario Bros. 3"], ["smw", "snes Super Mario World"], ["sm64", "n64 Super Mario 64"], ["dkc", "snes Donkey Kong Country"], ["dkc1", "snes Donkey Kong Country"], ["dkc2", "snes Donkey Kong Country 2: Diddy's Kong Quest"],
    ["lttp", "snes The Legend of Zelda: A Link to the Past"], ["oot", "n64 The Legend of Zelda: Ocarina of Time"], ["zelda oot", "n64 The Legend of Zelda: Ocarina of Time"], ["zelda mm", "n64 The Legend of Zelda: Majora's Mask"], ["zelda 2", "nes Zelda II: The Adventure of Link"], ["ct", "snes Chrono Trigger"], ["sf2", "snes Street Fighter II"], ["som", "snes Secret of Mana"],
    ["sonic", "genesis Sonic The Hedgehog"], ["sonic2", "genesis Sonic The Hedgehog 2"], ["sor2", "genesis Streets of Rage 2"], ["mgs", "ps1 Metal Gear Solid"], ["re2", "ps1 Resident Evil 2"], ["re4", "ps2 Resident Evil 4"], ["gta", "ps2 Grand Theft Auto: San Andreas"], ["gta3", "ps2 Grand Theft Auto III"], ["tk3", "ps1 Tekken 3"], ["sotc", "ps2 Shadow of the Colossus"], ["007", "n64 GoldenEye 007"], ["dq", "nes Dragon Warrior"],
    ["super mario brothers 3", "nes Super Mario Bros. 3"], ["mario3", "nes Super Mario Bros. 3"]]) assert.equal(top(q), want, q);
  // the series of a nickname stands before the games that only share its letters, and those are still there
  const ff = found("ff").map(h => h.g.name);
  assert.ok(ff.lastIndexOf("Final Fantasy Tactics") < ff.indexOf("Fighting Force") && ff.includes("Fighting Force"), ff.join(", "));
});

test("a title typed in full comes before what the same letters are short for", () => {
  assert.equal(top("tmnt"), "ps2 TMNT"); assert.equal(found("tmnt")[1].g.name, "Teenage Mutant Ninja Turtles");
  for (const [q, want] of [["re-volt", "n64 Re-Volt"], ["007 racing", "ps1 007 Racing"], ["contra", "nes Contra"], ["probotector", "nes Contra"]]) assert.equal(top(q), want, q);
});

test("one game sold under two names is one entry with both; the same number on another system is another game", () => {
  const six = shelf.filter(g => g.system === "snes" && /^Final Fantasy/.test(g.name));
  assert.deepEqual(six.map(g => [g.name, g.also.map(n => n.name)]), [["Final Fantasy II", []], ["Final Fantasy VI", ["Final Fantasy III"]]], "a second name counts only when the lists have it");
  assert.equal(shelf.find(g => g.system === "nes" && g.name === "Final Fantasy III").also.length, 0);
  assert.equal(found("ff3")[0].as, "Final Fantasy III", "the name he typed is the one shown beside it"); assert.equal(found("ff6")[0].as, "Final Fantasy VI");
  assert.equal(findId("snes", findKey("Final Fantasy III")), findId("snes", findKey("Final Fantasy VI")));
  assert.notEqual(findId("snes", findKey("Final Fantasy III")), findId("nes", findKey("Final Fantasy III")));
  // the file he then brings may carry either name
  const want = {key: findKey("Final Fantasy VI"), shorts: ["ff6", "ff3"], name: "Final Fantasy VI", dir: "snes"};
  for (const n of ["Final Fantasy III", "Final Fantasy VI", "ff3", "ff6"]) assert.equal(findSameGame([n], want), true, n);
  for (const n of ["Final Fantasy V", "ff5"]) assert.equal(findSameGame([n], want), false, n);
});

test("nothing found by its words is lost, and words that are no nickname keep their order", () => {
  const list = JSON.parse(read("tests/fixtures/covers/nes-boxarts.json")).tree.map(e => e.path), games = findGames([list], "nes"), nes = findIndexOf(games);
  const keys = games.flatMap(g => [g, ...g.also].map(n => n.key));
  assert.equal(new Set(keys).size, keys.length); assert.ok(games.some(g => g.also.length));
  for (const {key} of games.slice(0, 400)) { const hits = findCut(findSearch(nes, key)); assert.ok(hits.length && [hits[0].g, ...hits[0].g.also].some(n => n.key === key), key); }
  for (const q of ["castle", "mario", "dragon", "ninja ga", "world"]) { const hits = findCut(findSearch(nes, q)); assert.ok(hits.every(h => !h.rank && h.plain === h.score), q); assert.deepEqual(hits.map(h => h.score), hits.map(h => h.score).sort((a, b) => b - a), q); }
  for (const [nick] of LIST.nicks) { const hits = findSearch(ix, nick), plain = hits.filter(h => h.plain), least = Math.min(82, Math.max(0, ...plain.map(h => h.plain)) * 0.62), kept = new Set(findCut(hits)); assert.ok(plain.filter(h => h.plain >= least).every(h => kept.has(h)), nick); }
});

// ---- on the page
const TREE = "const __walk = (el, out = []) => { for (const c of (el && el.children) || []) if (c && typeof c === 'object') { out.push(c); __walk(c, out); } return out; }; const __has = (e, c) => String(e.className || '').split(' ').includes(c);";
const rows = app => JSON.parse(app.run("(() => { " + TREE + " return JSON.stringify(__walk(document.getElementById('playerbody')).filter(e => __has(e, 'psrowmain')).map(e => e.getAttribute('aria-label'))); })()"));
async function page(his) {
  const song = JSON.stringify({capture: true, title: "Opening", ppq: 96, timesig: [4, 4], tempos: [], tracks: []});
  const app = await createApp({edition: "player", storage: Object.fromEntries(his.map(p => ["ff1roll-draft-albums/" + p + "/track-01.mid", song]))});
  app.context.__shelf = SHELF;
  await app.run("kvOpen()"); await app.run("coversLoad()");
  app.run(`for (const s in __shelf) S.find.games.set(s, findGames([__shelf[s].map(n => n + ".png")], s)); S.find.load.state = "done"; S.player.layout = "phone"; playerSheetOpen("discover")`);
  return q => { app.context.__q = q; app.run("(() => { " + TREE + " const e = __walk(document.getElementById('playerbody')).find(e => e.id === 'playerfind'); e.value = __q; e.dispatchEvent(new Event('input')); })()"); return rows(app); };
}
test("the page: both names on one row; with the game in his Library his own title leads, whichever name he types", async () => {
  const none = await page(["nes/ducktales"]);
  assert.equal(none("ff3")[0], "Final Fantasy VI, also known as Final Fantasy III, SNES, not in your Library");
  assert.equal(none("contra")[0], "Contra, also known as Probotector, NES, not in your Library");
  const his = await page(["snes/final-fantasy-iii", "ps1/fighting-force"]);
  for (const q of ["ff3", "ff6", "final fantasy vi", "final fantasy iii"]) {
    const got = his(q);
    assert.equal(got[0], "Play Final Fantasy III, SNES · 1 song · also known as Final Fantasy VI, in your Library", q);
    assert.ok(!got.slice(1).some(r => /SNES, not in/.test(r) && /Final Fantasy (VI|III)\b/.test(r)), q + ": " + got.join(" / "));
  }
  assert.deepEqual(his("ff").slice(0, 2).map(r => r.split(",")[0]), ["Play Final Fantasy III", "Play Fighting Force"], "his games in the nickname's order");
});
