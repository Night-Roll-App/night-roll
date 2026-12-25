#!/usr/bin/env node
// tools/find-names/build.mjs — names.txt → src/player/find-nicks.js: the nicknames and second titles of the Retro Player's Find a
// game. No game's name may stand in what is shipped (tools/package.mjs), so the app gets numbers only: a name is known by the hash
// of its key, and matched against the box-art lists the device already has.
//
//   node tools/find-names/build.mjs           writes the file
//   node tools/find-names/build.mjs --check   exit 1 when it is behind names.txt
import { readFileSync, writeFileSync } from "node:fs";
import { findHash, findKey } from "../../src/player/find-match.js";

const at = f => new URL(f, import.meta.url), OUT = at("../../src/player/find-nicks.js");
export const SYSTEMS = ["nes", "snes", "game-boy", "genesis", "n64", "ps1", "ps2"];
export function parseNames(text) { // → {same: [[system, [titles]]], nicks: [[nick, series, [[system, title]]]]}; series: 0 none, n its first words, 9 all of them
  const same = [], nicks = [];
  text.split("\n").forEach((line, i) => {
    const l = line.trim(), bad = why => { throw new Error("names.txt:" + (i + 1) + ": " + why + ": " + l); };
    if (!l || l.startsWith("#")) return;
    const sys = SYSTEMS.find(s => l.startsWith(s + " "));
    if (sys) {
      const titles = l.slice(sys.length).split(" = ").map(t => t.replace(/^\s*=?\s*/, "").trim()).filter(Boolean);
      if (titles.length < 2) bad("one name is no pair");
      same.push([sys, titles]); return;
    }
    const cut = l.indexOf(" : "); if (cut < 0) bad("neither a pair nor a nickname");
    const games = l.slice(cut + 3).split(";").map(t => { const g = t.trim(), s = SYSTEMS.find(x => g.startsWith(x + " ")); if (!s) bad("no system"); return [s, g.slice(s.length + 1).trim()]; });
    for (const n of l.slice(0, cut).split(/\s+/)) { const m = /^([a-z0-9]{2,})(\*\d?)?$/.exec(n); if (!m) bad("not a nickname"); nicks.push([m[1], m[2] ? +m[2].slice(1) || 9 : 0, games]); }
  });
  return {same, nicks};
}
export function buildNames(text) {
  const {same, nicks} = parseNames(text), seen = new Set(), once = (h, what) => { if (seen.has(h)) throw new Error("names.txt: twice: " + what); seen.add(h); return h; };
  const id = (s, t) => findHash(s + "|" + findKey(t));
  const rowsSame = same.map(([s, ts]) => { const own = [...new Set(ts.map(t => id(s, t)))]; own.forEach(h => once(h, s + " " + ts[0])); return own; });
  const rowsNick = nicks.map(([n, series, games]) => [once(findHash("nick|" + n), n), series, ...games.map(([s, t]) => id(s, t))]);
  const lines = rows => rows.map(r => "  " + JSON.stringify(r)).join(",\n");
  return `// Made by tools/find-names/build.mjs from tools/find-names/names.txt: do not edit. What ./find-match.js knows beyond the lists:
// each number is the hash (findHash) of a name's key, so no game is named in what is shipped.
// one game under several names, the best known first
export const FIND_SAME_GAME = [
${lines(rowsSame)}
];
// [a nickname, how many of its first game's words are its series (0 none, 9 all), its games, the most famous first …]
export const FIND_NICKS = [
${lines(rowsNick)}
];
`;
}
if (process.argv[1] && import.meta.url.endsWith("/tools/find-names/build.mjs") && process.argv[1].endsWith("find-names/build.mjs")) {
  const made = buildNames(readFileSync(at("names.txt"), "utf8"));
  if (process.argv.includes("--check")) { if (made !== readFileSync(OUT, "utf8")) { console.error("src/player/find-nicks.js is behind names.txt: node tools/find-names/build.mjs"); process.exit(1); } }
  else { writeFileSync(OUT, made); console.log("wrote src/player/find-nicks.js"); }
}
