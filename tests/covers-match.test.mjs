// tests/covers-match.test.mjs — the Retro Player's box-art matcher (src/player/covers-match.js; retro-player
// docs/plans/2026-12-12-cover-art.md step 2). Pure functions against saved copies of the database's lists
// (tests/fixtures/covers/: the org's repo list and trimmed Named_Boxarts trees, saved 2026-12-12). No network. The game
// and maker names live here and in the fixtures only: src/ may not spell them (the store's bundle scan).
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { coverTitleKey, coverReposFor, coverTreeNames, coverIndex, coverPick, coverCandidates, coverNearest, coverRegionRank } from "../src/player/covers-match.js";

const FIX = new URL("./fixtures/covers/", import.meta.url);
const json = f => JSON.parse(readFileSync(new URL(f, FIX), "utf8"));
const names = sys => coverTreeNames(json(sys + "-boxarts.json"));
const SNES = coverIndex([names("snes")]), NES = coverIndex([names("nes")]), GB = coverIndex([names("gb"), names("gbc")]);
const pick = (ix, t) => { const e = coverPick(t, ix); return e ? e.name : null; };

test("title key: brackets, dates, punctuation, accents, 'the', '&', Roman numerals", () => {
  assert.equal(coverTitleKey("Final Fantasy III (USA) (Rev 1)"), "final fantasy 3");
  assert.equal(coverTitleKey("Castlevania (1988-12-19)(Konami)(EU)[h]"), "castlevania");
  assert.equal(coverTitleKey("Legend of Zelda, The - A Link to the Past (USA)"), "legend of zelda a link to past");
  assert.equal(coverTitleKey("Pokémon Gold"), "pokemon gold");
  assert.equal(coverTitleKey("Mega Man & Bass"), coverTitleKey("Mega Man _ Bass (USA)"));
  assert.equal(coverTitleKey("Dracula's Curse"), "draculas curse");
});

test("Secret of Mana → its US box (not the Virtual Console, France or a symlinked collection copy)", () => {
  assert.equal(pick(SNES, "Secret of Mana"), "Secret of Mana (USA).png");
  assert.equal(pick(SNES, "secret of mana"), "Secret of Mana (USA).png");
});

test("Final Fantasy III on SNES → its own file, never the VI file; VI → VI", () => {
  assert.equal(pick(SNES, "Final Fantasy III"), "Final Fantasy III (USA).png");
  assert.equal(pick(SNES, "Final Fantasy VI"), "Final Fantasy VI (USA).png");
  assert.equal(pick(SNES, "Final Fantasy 6"), "Final Fantasy VI (USA).png", "digits and numerals are one number");
});

test("Mega Man 2 is never 3 or plain Mega Man; Mega Man is never 2", () => {
  assert.equal(pick(NES, "Mega Man 2"), "Mega Man 2 (USA).png");
  assert.equal(pick(NES, "Mega Man"), "Mega Man (USA).png");
  const two = coverIndex([["Mega Man 3 (USA).png", "Mega Man (USA).png"]]);
  assert.equal(pick(two, "Mega Man 2"), null, "only 3 and plain in the list: no cover, not a wrong one");
  const plain = coverIndex([["Mega Man 2 (USA).png", "Mega Man 3 (USA).png"]]);
  assert.equal(pick(plain, "Mega Man"), null);
});

test("short-title rule: Castlevania III on NES → its one subtitled file; a short title that fits two games → null", () => {
  assert.equal(pick(NES, "Castlevania III"), "Castlevania III - Dracula's Curse (USA).png");
  assert.equal(pick(NES, "Castlevania II"), "Castlevania II - Simon's Quest (USA).png");
  const two = coverIndex([["Quest Saga - The Gate (USA).png", "Quest Saga - The Tower (USA).png"]]);
  assert.equal(pick(two, "Quest Saga"), null, "two games fit the short title: no guess");
  const ours = coverIndex([["Star Odyssey (USA).png"]]);
  assert.equal(pick(ours, "Star Odyssey: The Long Way"), "Star Odyssey (USA).png", "the other way: our title cut at its subtitle");
});

test("a Game Boy Color game is found through the Color list; on a tie the plain Game Boy file wins", () => {
  assert.equal(pick(GB, "Pokemon - Crystal Version"), "Pokemon - Crystal Version (USA).png");
  assert.equal(coverPick("Pokemon - Crystal Version", GB).list, 1, "from the second (Color) list");
  assert.equal(coverPick("Pokemon - Red Version", GB).list, 0);
  const tie = coverIndex([["Puzzle Box (USA).png"], ["Puzzle Box (USA).png"]]);
  assert.equal(coverPick("Puzzle Box", tie).list, 0);
});

test("the repo rule picks exactly the 8 lists from the saved org list, never the home computer's '64', with each list's own branch", () => {
  const repos = json("repos.json");
  assert.ok(repos.length > 100);
  const got = {};
  for (const sys of ["NES", "SNES", "Game Boy", "N64", "Genesis", "PS1", "PS2"]) got[sys] = coverReposFor(sys, repos).map(r => r.name);
  assert.deepEqual(got, {
    "NES": ["Nintendo_-_Nintendo_Entertainment_System"], "SNES": ["Nintendo_-_Super_Nintendo_Entertainment_System"],
    "Game Boy": ["Nintendo_-_Game_Boy", "Nintendo_-_Game_Boy_Color"], "N64": ["Nintendo_-_Nintendo_64"],
    "Genesis": ["Sega_-_Mega_Drive_-_Genesis"], "PS1": ["Sony_-_PlayStation"], "PS2": ["Sony_-_PlayStation_2"],
  });
  assert.equal(Object.values(got).flat().length, 8);
  assert.ok(!Object.values(got).flat().includes("Commodore_-_64"));
  const mixed = repos.map(r => r.name === "Nintendo_-_Nintendo_64" ? {...r, default_branch: "main"} : r);
  assert.deepEqual(coverReposFor("N64", mixed), [{name: "Nintendo_-_Nintendo_64", branch: "main"}], "default_branch, never a fixed word");
  assert.deepEqual(coverReposFor("NES", repos.concat([{name: "Maker_-_Other_Entertainment_System", default_branch: "master"}])), [], "more lists than expected: none, no guess");
  assert.deepEqual(coverReposFor("Other", repos), []);
});

test("symlink entries (mode 120000) and folders are left out of a list", () => {
  const t = json("snes-boxarts.json");
  assert.ok(t.tree.some(e => e.mode === "120000"), "the saved list has symlinks");
  const kept = new Set(coverTreeNames(t));
  for (const e of t.tree) if (e.mode === "120000") assert.ok(!kept.has(e.path), e.path);
  assert.deepEqual(coverTreeNames({tree: [{path: "a.png", type: "blob", mode: "100644"}, {path: "b.png", type: "blob", mode: "120000"}, {path: "c", type: "tree", mode: "040000"}]}), ["a.png"]);
});

test("under the threshold → null (a wrong cover is worse than the drawn one)", () => {
  assert.equal(pick(SNES, "Completely Unknown Homebrew"), null);
  assert.equal(pick(NES, "Mana"), null);
  assert.deepEqual(coverCandidates("", SNES), []);
});

test("region order: USA, World, Europe, Japan; a plain release before Rev/Beta/collection copies", () => {
  assert.ok(coverRegionRank("X (USA)") < coverRegionRank("X (World)"));
  assert.ok(coverRegionRank("X (World)") < coverRegionRank("X (Europe)"));
  assert.ok(coverRegionRank("X (Europe)") < coverRegionRank("X (Japan)"));
  assert.equal(coverRegionRank("X (1988)(Maker)(US)"), 0, "an older catalogue's US code");
  const ix = coverIndex([["Game (Japan).png", "Game (USA) (Rev 1).png", "Game (Europe).png", "Game (USA).png", "Game (USA) (Beta).png"]]);
  const order = coverCandidates("Game", ix).map(e => e.name);
  assert.equal(order[0], "Game (USA).png");
  assert.deepEqual(order.slice(2), ["Game (Europe).png", "Game (Japan).png", "Game (USA) (Beta).png"], "a revision stays in its region; a beta comes after every release");
  assert.equal(pick(SNES, "Seiken Densetsu 2"), "Seiken Densetsu 2 (Japan).png", "a Japan-only game still gets its box");
});

test("Choose a cover's list: the nearest names, the exact one first", () => {
  const near = coverNearest("Secret of Mana", SNES, 12).map(e => e.name);
  assert.equal(near[0], "Secret of Mana (USA).png");
  assert.ok(near.length <= 12);
  assert.ok(coverNearest("Seiken Densetsu", SNES).some(e => e.name === "Seiken Densetsu 2 (Japan).png"), "a search for the Japanese name");
});

test("no game or maker name in src/player/covers*.js (the store's bundle scan)", () => {
  const BANNED = /final[-_ ]?fantasy|mega[-_ ]?man|tmnt|teenage mutant|nintendo|capcom|konami|square ?enix|castlevania|zelda|metroid|\bchrono\b|\bkirby|\bcontra\b|ninja gaiden|super mario|tetris|zophar/i;
  const dir = new URL("../src/player/", import.meta.url);
  for (const f of readdirSync(dir).filter(f => /^covers/.test(f))) {
    const m = BANNED.exec(readFileSync(new URL(f, dir), "utf8"));
    assert.equal(m, null, f + " names " + (m && m[0]));
  }
});

test("an accent, a '1', an initialism and a 'Version' in the file still find the one file", () => {
  assert.equal(pick(GB, "Pokémon Red"), "Pokemon - Red Version (USA, Europe) (SGB Enhanced).png");
  assert.equal(coverPick("Pokémon Red", GB).list, 0, "not the Color list's Red DX");
  const nes = coverIndex([["Final Fantasy (USA).png", "Final Fantasy (Japan).png", "Final Fantasy II (Japan).png", "Final Fantasy I & II (Japan).png",
    "Teenage Mutant Ninja Turtles (USA).png", "Teenage Mutant Ninja Turtles II - The Arcade Game (USA).png", "Teenage Mutant Ninja Turtles III - The Manhattan Project (USA).png"]]);
  assert.equal(pick(nes, "Final Fantasy I"), "Final Fantasy (USA).png");
  assert.equal(pick(nes, "TMNT 2"), "Teenage Mutant Ninja Turtles II - The Arcade Game (USA).png");
  assert.equal(pick(nes, "TMNT 3"), "Teenage Mutant Ninja Turtles III - The Manhattan Project (USA).png");
  assert.equal(pick(nes, "TMNT"), "Teenage Mutant Ninja Turtles (USA).png");
  assert.equal(pick(NES, "TMNT 2"), null, "the saved list has no such file: no guess");
  assert.equal(pick(nes, "TMN 2"), null);
});

test("a beta/proto/demo/sample never beats a release, even in a better region", () => {
  assert.equal(pick(NES, "Final Fantasy II"), "Final Fantasy II (Japan).png");
  assert.equal(pick(NES, "Final Fantasy III"), "Final Fantasy III (Japan).png");
  assert.equal(pick(NES, "Final Fantasy"), "Final Fantasy (USA).png");
  const ix = coverIndex([["Game (USA) (Beta).png", "Game (USA) (Proto).png", "Game (USA) (Demo).png", "Game (USA) (Sample).png", "Game (Europe).png", "Game (Japan).png"]]);
  assert.equal(pick(ix, "Game"), "Game (Europe).png");
  assert.equal(pick(coverIndex([["Game (USA) (Proto).png"]]), "Game"), "Game (USA) (Proto).png", "only a proto exists: still a box");
});
