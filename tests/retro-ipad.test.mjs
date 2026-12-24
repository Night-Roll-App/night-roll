// tests/retro-ipad.test.mjs — the Retro Player walked at iPad size beside the phone (to-do #2684): the iPad's own
// rules live in iPad-only media queries (the phone's pixels may not move), and a status line starts with a capital.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createApp } from "./harness.mjs";

const css = readFileSync(new URL("../css/app.css", import.meta.url), "utf8");
// every rule block that follows `@media <query> {` up to the line that closes it (the file closes a query with "  }")
const blocks = query => css.split("\n").reduce((out, line, i, all) => {
  if (line.trim() !== "@media " + query + " {") return out;
  const end = all.indexOf("  }", i);
  return out + all.slice(i + 1, end).join("\n") + "\n";
}, "");
const IPAD = "(min-width: 700px) and (min-height: 501px)";

test("retro ipad: the Library sheet takes the window's height and Grid's first system cover fits, in iPad-only rules", () => {
  const ipad = blocks(IPAD);
  assert.match(ipad, /body\[data-edition="player"\]:not\(\.psbigtext\) #playerbody \{ flex-basis: 100dvh; \}/, "the list asks for the whole height; the sheet's max-height decides");
  assert.match(ipad, /#playerlist\.psgrid > \.pssongrow \{ margin-top: -12px; \}/);
  assert.match(ipad, /#playerlist\.psgrid > button\.pssys \{ margin: -18px 0 -8px; \}/, "the marker with no height before a system's name costs no gap");
  // none of it outside an iPad query: a phone (max-width: 480px) never matches min-width: 700px
  const outside = css.split("\n").filter(l => /psgrid > (\.pssongrow|button\.pssys) \{ margin/.test(l));
  assert.equal(outside.length, 2, "each rule is written once");
  for (const l of outside) assert.ok(ipad.includes(l.trim()), "inside the iPad query: " + l.trim());
});

test("retro ipad: a finger on an iPad gets 44 pt buttons in the player's bar", () => {
  const touch = blocks(IPAD + " and (pointer: coarse)");
  assert.match(touch, /body\[data-edition="player"\] #playerbar button, body\[data-edition="player"\] #transport button \{ min-height: 44px; \}/);
});

test("retro ipad: removing a game says so starting with a capital letter", async () => {
  const draft = t => JSON.stringify({capture: true, title: t, ppq: 96, timesig: [4, 4], tempos: [], tracks: []});
  const app = await createApp({edition: "player", storage: {"ff1roll-draft-albums/snes/spring-ost/track-01.mid": draft("One")}});
  app.run(`playerRemoveGame(playerGames().find(g => g.id === "loc:snes/spring-ost"))`);
  const said = JSON.parse(JSON.stringify(app.run("S.statusHistory.map(h => h.text)")));
  const line = said.find(s => /from this device$/.test(s));
  assert.ok(line, "the line was said: " + JSON.stringify(said));
  assert.match(line, /^Removed .+ from this device$/);
});
