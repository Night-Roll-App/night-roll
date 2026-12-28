// tests/player.test.mjs — the Night Roll Retro Player edition
// (docs/plans/2026-11-28-retro-player.md): the player module boots only in
// its edition, the library/queue model, the zip reader, the loop count /
// fade / repeat hooks in transport+album, the phone chip budget, and the
// --player package.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync, existsSync, rmSync, mkdtempSync, readdirSync, statSync } from "node:fs";
import { deflateRawSync, inflateRawSync } from "node:zlib";
import { spawnSync } from "node:child_process";
import { tmpdir } from "node:os";
import path from "node:path";
import { createApp, makeFakeIdb } from "./harness.mjs";

const root = path.dirname(new URL("./", import.meta.url).pathname.replace(/\/$/, ""));
const j = x => JSON.parse(JSON.stringify(x)); // values from the vm realm: plain data for deepEqual

test("player: a no-op in the web and app editions, live in the player edition", async () => {
  const web = await createApp();
  assert.equal(web.run("PLAYER"), false);
  assert.equal(web.run("BUNDLED"), false);
  const app = await createApp({edition: "app"});
  assert.equal(app.run("BUNDLED"), true);
  assert.equal(app.run("PLAYER"), false);
  const player = await createApp({edition: "player"});
  assert.equal(player.run("PLAYER"), true);
  assert.equal(player.run("BUNDLED"), true, "the player ships the starters like the app");
  assert.equal(player.run("EDITION"), "player");
  assert.equal(player.run("S.player.passes"), 2);
  assert.equal(player.run("S.player.repeat"), "all");
});

test("player: library = catalog albums + this device's imports; search hits games, systems and tracks", async () => {
  const app = await createApp({edition: "player", storage: {
    "ff1roll-draft-albums/nes/castle-quest/track-01.mid": JSON.stringify({capture: true, title: "Overworld Theme", ppq: 96, timesig: [4, 4], tempos: [], tracks: []}),
    "ff1roll-draft-albums/nes/castle-quest/track-02.mid": JSON.stringify({capture: true, title: "Boss Fight", ppq: 96, timesig: [4, 4], tempos: [], tracks: []}),
  }});
  app.run('S.CATALOG = {Starters: [["Für Elise", "albums/starters/fur-elise.mid"], ["Gymnopédie No. 1", "albums/starters/gymnopedie-no-1.mid"]]}');
  const games = app.run("playerGames()");
  assert.deepEqual(j(games).map(g => g.title), ["Castle Quest", "Starters"]);
  const cq = games[0];
  assert.equal(cq.local, true);
  assert.equal(cq.system, "NES");
  assert.deepEqual(j(cq.songs).map(s => s[0]), ["Overworld Theme", "Boss Fight"]);
  assert.equal(games[1].local, false);
  assert.equal(app.run('playerFilter(playerGames(), "boss").length'), 1);
  assert.deepEqual(j(app.run('playerFilter(playerGames(), "boss")[0].songs.map(s => s[0])')), ["Boss Fight"]);
  assert.equal(app.run('playerFilter(playerGames(), "nes")[0].songs.length'), 2, "a hit on the system keeps every track");
  assert.equal(app.run('playerFilter(playerGames(), "zzz").length'), 0);
  assert.equal(app.run('gameOfPath(playerGames(), "albums/starters/fur-elise.mid").title'), "Starters");
});

test("player: games know their system (folder for the catalog, file type for imports); By system groups them; a system's name searches that system only (Josh #1391)", async () => {
  const draft = t => JSON.stringify({capture: true, title: t, ppq: 96, timesig: [4, 4], tempos: [], tracks: []});
  const app = await createApp({edition: "player", storage: {
    "ff1roll-draft-albums/snes/sky-quest/track-01.mid": draft("Sky"),
    "ff1roll-draft-albums/game-boy/pocket-hero/track-01.mid": draft("Field"),
  }});
  app.run('S.CATALOG = {"Mega Man 2": [["Wily", "albums/nes/mega-man-2/wily.mid"]], "Final Fantasy VII": [["Prelude", "albums/ps1/ff7/prelude.mid"]], "Ocarina": [["Lake", "albums/n64/oot/lake.mid"]], Starters: [["Für Elise", "albums/starters/fur-elise.mid"]]}');
  const sys = Object.fromEntries(j(app.run("playerGames()")).map(g => [g.title, g.system]));
  assert.deepEqual(sys, {"Final Fantasy VII": "PS1", "Mega Man 2": "NES", Ocarina: "N64", "Pocket Hero": "Game Boy", "Sky Quest": "SNES", Starters: ""});
  // an import's folder comes from its chip (impDirFor ← the file's type): .spc → snes/, .psf2 → ps2/, .usf → n64/
  for (const [kind, label] of [["nsf", "NES"], ["gbs", "Game Boy"], ["spc", "SNES"], ["vgm", "Genesis"], ["psf", "PS1"], ["psf2", "PS2"], ["usf", "N64"]]) assert.equal(app.run(`playerSystemOf(impDirFor("${kind}") + "x/track-01.mid")`), label, kind);
  const groups = j(app.run("playerBySystem(playerGames())")).map(g => [g.label, g.games.map(x => x.title)]);
  assert.deepEqual(groups, [["Game Boy", ["Pocket Hero"]], ["N64", ["Ocarina"]], ["NES", ["Mega Man 2"]], ["PS1", ["Final Fantasy VII"]], ["SNES", ["Sky Quest"]], ["Other", ["Starters"]]]);
  const hits = q => j(app.run(`playerFilter(playerGames(), ${JSON.stringify(q)})`)).map(g => g.title);
  assert.deepEqual(hits("nes"), ["Mega Man 2"], "nes is not SNES");
  assert.deepEqual(hits("SNES"), ["Sky Quest"]);
  assert.deepEqual(hits("super  nintendo"), ["Sky Quest"]);
  assert.deepEqual(hits("gb"), ["Pocket Hero"]);
  assert.deepEqual(hits("game boy"), ["Pocket Hero"]);
  assert.deepEqual(hits("playstation"), ["Final Fantasy VII"]);
  assert.deepEqual(hits("ps1"), ["Final Fantasy VII"]);
  assert.deepEqual(hits("nintendo 64"), ["Ocarina"]);
  assert.deepEqual(hits("n64"), ["Ocarina"]);
  assert.deepEqual(hits("super"), ["Sky Quest"], "a part of a system's name still finds it");
  assert.deepEqual(hits("wily"), ["Mega Man 2"], "tracks still match");
  // the toggle: a device-local pref, off by default
  assert.equal(app.run("S.player.bySystem"), false);
  app.run("playerSetBySystem(true)");
  assert.equal(app.run('songLS.getItem("nr-player-libby")'), "system");
  app.run("S.player.bySystem = false; playerPrefsLoad()");
  assert.equal(app.run("S.player.bySystem"), true);
  app.run('playerSheetOpen("library")');
  const heads = j(app.run(`(() => { const out = []; const walk = el => { if (!el) return; if (el.className === "pshead") out.push(el.textContent); for (const c of el.children || []) walk(c); }; walk(document.getElementById("playerbody")); return out; })()`));
  // By system: a plain heading per system (A–Z, Other last) with its games under it, every section open (retro-ui plan Q5)
  const walk = `const find = (root, cls) => { const out = []; const w = el => { if (!el || !el.classList) return; if (String(el.className || "").split(" ").includes(cls) || el.classList.contains(cls)) out.push(el); for (const c of el.children || []) w(c); }; w(root); return out; };`;
  const sysHeads = () => j(app.run(`(() => { ${walk} return find(document.getElementById("playerbody"), "pssys").map(h => h.textContent); })()`));
  const rowTitles = () => j(app.run(`(() => { ${walk} return find(document.getElementById("playerbody"), "psrowtitle").map(t => t.textContent); })()`));
  assert.deepEqual(sysHeads(), ["Game Boy · 1 game", "N64 · 1 game", "NES · 1 game", "PS1 · 1 game", "SNES · 1 game", "Other · 1 game"]);
  assert.deepEqual(rowTitles(), ["Pocket Hero", "Ocarina", "Mega Man 2", "Final Fantasy VII", "Sky Quest", "Starters"], "every game listed: nothing folded");
  app.run('S.player.search = "wily"; playerSheetRender()');
  assert.deepEqual(sysHeads(), ["NES · 1 game"], "a search lists its systems");
  app.run('S.player.search = ""; playerSheetRender()');
  assert.equal(sysHeads().length, 6);
});

// Josh, Retro Player, 2026-12-03: "I want to be able to collapse systems, and I can't right now. In order to get to
// different systems I have to scroll way around."
test("Library systems fold: a heading is a button (aria-expanded) that folds its games; Fold all / Unfold all; remembered across a relaunch; a search and the playing song's system are never folded away; a refused write still folds", async () => {
  const draft = t => JSON.stringify({capture: true, title: t, ppq: 96, timesig: [4, 4], tempos: [], tracks: []});
  const storage = {"ff1roll-draft-albums/snes/sky-quest/track-01.mid": draft("Sky"), "ff1roll-draft-albums/game-boy/pocket-hero/track-01.mid": draft("Field"), "nr-player-libby": "system"};
  const cat = 'S.CATALOG = {"Mega Man 2": [["Wily", "albums/nes/mega-man-2/wily.mid"]], "Contra": [["Jungle", "albums/nes/contra/jungle.mid"]], "Final Fantasy VII": [["Prelude", "albums/ps1/ff7/prelude.mid"]], Starters: [["Für Elise", "albums/starters/fur-elise.mid"]]}';
  const walk = `const find = (root, cls) => { const out = []; const w = el => { if (!el || !el.classList) return; if (String(el.className || "").split(" ").includes(cls) || el.classList.contains(cls)) out.push(el); for (const c of el.children || []) w(c); }; w(root); return out; };`; // the harness keeps className and classList apart
  const view = a => ({
    heads: () => j(a.run(`(() => { ${walk} return find(document.getElementById("playerbody"), "pssys").map(h => [h.textContent, h.getAttribute("aria-expanded")]); })()`)),
    rows: () => j(a.run(`(() => { ${walk} return find(document.getElementById("playerbody"), "psrowtitle").map(t => t.textContent); })()`)),
    tap: label => a.run(`(() => { ${walk} find(document.getElementById("playerbody"), "pssys").find(h => h.textContent.startsWith(${JSON.stringify(label)})).click(); })()`),
    all: () => j(a.run(`(() => { ${walk} const b = find(document.getElementById("playerbody"), "psfoldall")[0]; return [b.textContent, b.style.display || ""]; })()`)),
    chips: () => j(a.run(`(() => { ${walk} const bar = find(document.getElementById("playerbody"), "psjump")[0]; return {shown: bar.style.display !== "none", role: bar.getAttribute("role"), chips: find(bar, "psjumpchip").map(c => [c.textContent, c.getAttribute("aria-label")])}; })()`)),
    jump: label => a.run(`(() => { ${walk} find(document.getElementById("playerbody"), "psjumpchip").find(c => c.textContent === ${JSON.stringify(label)}).click(); })()`),
    foldAll: () => a.run(`(() => { ${walk} find(document.getElementById("playerbody"), "psfoldall")[0].click(); })()`), // found by walking: the harness's getElementById hands out stand-ins
  });
  const app = await createApp({edition: "player", storage});
  app.run(cat); app.run('S.currentPath = null; S.player.search = ""; S.player.libGame = null; playerSheetOpen("library")');
  const v = view(app);
  assert.deepEqual(v.heads(), [["Game Boy · 1 game", "true"], ["NES · 2 games", "true"], ["PS1 · 1 game", "true"], ["SNES · 1 game", "true"], ["Other · 1 game", "true"]], "every heading a button, open at first");
  assert.deepEqual(v.all(), ["Fold all", ""]);
  // the jump bar: a chip per system that has games, in the list's order, each named for VoiceOver
  assert.deepEqual(v.chips(), {shown: true, role: "group", chips: [["Game Boy", "Jump to Game Boy"], ["NES", "Jump to NES"], ["PS1", "Jump to PS1"], ["SNES", "Jump to SNES"], ["Other", "Jump to Other"]]});
  // one system folds: its games go, its line keeps the count
  v.tap("NES");
  assert.deepEqual(v.heads()[1], ["NES · 2 games", "false"]);
  assert.deepEqual(v.rows(), ["Pocket Hero", "Final Fantasy VII", "Sky Quest", "Starters"]);
  assert.equal(app.run('localStorage.getItem("nr-player-folded")'), '["nes"]', "one small key: the folded ids");
  v.tap("Other");
  assert.equal(app.run('localStorage.getItem("nr-player-folded")'), '["nes","other"]');
  // a relaunch: a new app over the same storage comes back folded
  const again = await createApp({edition: "player", storage: {...storage, "nr-player-folded": app.run('localStorage.getItem("nr-player-folded")')}});
  again.run(cat); again.run('S.currentPath = null; S.player.libGame = null; playerSheetOpen("library")');
  const v2 = view(again);
  assert.deepEqual(v2.heads().map(h => h[1]), ["true", "false", "true", "true", "false"], "still folded after a relaunch");
  assert.deepEqual(v2.rows(), ["Pocket Hero", "Final Fantasy VII", "Sky Quest"]);
  // a chip of a folded system unfolds it on the way there (and that is remembered); a folded system keeps its chip
  assert.equal(v2.chips().chips.length, 5);
  v2.jump("Other");
  assert.deepEqual(v2.heads().map(h => h[1]), ["true", "false", "true", "true", "true"]);
  assert.deepEqual(v2.rows(), ["Pocket Hero", "Final Fantasy VII", "Sky Quest", "Starters"]);
  assert.equal(again.run('localStorage.getItem("nr-player-folded")'), '["nes"]');
  v2.jump("SNES"); // an open one: nothing folds or unfolds
  assert.deepEqual(v2.heads().map(h => h[1]), ["true", "false", "true", "true", "true"]);
  v2.tap("Other");
  assert.deepEqual(v2.rows(), ["Pocket Hero", "Final Fantasy VII", "Sky Quest"]);
  // a search shows its matches whatever is folded, and leaves the folds alone
  again.run('S.player.search = "wily"; playerSheetRender()');
  assert.deepEqual(v2.rows(), ["Mega Man 2"]);
  assert.equal(v2.all()[1], "none", "no Fold all while searching");
  assert.equal(v2.chips().shown, false, "no jump bar while searching");
  again.run('S.player.search = ""; S.player.bySystem = false; playerSheetRender()');
  assert.equal(v2.chips().shown, false, "A–Z has no systems to jump to");
  again.run("S.player.bySystem = true");
  again.run('S.player.search = ""; playerSheetRender()');
  assert.deepEqual(v2.rows(), ["Pocket Hero", "Final Fantasy VII", "Sky Quest"]);
  // Fold all, then Unfold all
  v2.foldAll();
  assert.deepEqual(v2.rows(), [], "Fold all: headings only");
  assert.deepEqual(v2.heads().map(h => h[1]), ["false", "false", "false", "false", "false"]);
  assert.deepEqual(v2.all(), ["Unfold all", ""]);
  // the playing song's system opens when the Library is come back to (sheet open, ‹ Library) — and can be folded again after
  again.run('S.currentPath = "albums/nes/contra/jungle.mid"; playerSheetOpen("library")');
  assert.deepEqual(v2.heads().map(h => h[1]), ["false", "true", "false", "false", "false"], "NES opened for the playing game");
  assert.deepEqual(v2.rows(), ["Contra", "Mega Man 2"]);
  v2.tap("NES");
  assert.deepEqual(v2.rows(), [], "he may fold it again while it plays");
  again.run("playerLibraryOpen()"); // the bar's Library: the playing game's page
  assert.equal(again.run("S.player.libGame"), "pub:Contra");
  again.run("playerGameBack()");
  assert.deepEqual(v2.rows(), ["Contra", "Mega Man 2"], "‹ Library: the playing game's row is there");
  v2.foldAll(); v2.foldAll();
  assert.deepEqual(v2.heads().map(h => h[1]), ["true", "true", "true", "true", "true"], "Unfold all");
  assert.equal(again.run('localStorage.getItem("nr-player-folded")'), null, "nothing folded: no key");
  // a damaged or foreign list costs nothing
  again.run('localStorage.setItem("nr-player-folded", "{oops"); playerPrefsLoad()');
  assert.deepEqual(j(again.run("S.player.folded")), []);
  again.run(`localStorage.setItem("nr-player-folded", '["ps1","atari",7]'); playerPrefsLoad()`);
  assert.deepEqual(j(again.run("S.player.folded")), ["ps1"]);
  assert.equal(again.run("S.player.bySystem"), true, "the other prefs still load");
  // a full store (his phone, a734fcb0): every write refused — the fold still works, nothing throws
  again.run('playerUnfoldAll(); S.currentPath = null; playerSheetOpen("library")');
  again.run(`globalThis.__refused = []; localStorage.setItem = k => { __refused.push(k); const e = new Error("The quota has been exceeded."); e.name = "QuotaExceededError"; throw e; }`);
  v2.tap("SNES");
  assert.deepEqual(v2.heads()[3], ["SNES · 1 game", "false"]);
  assert.deepEqual(v2.rows(), ["Pocket Hero", "Contra", "Mega Man 2", "Final Fantasy VII", "Starters"]);
  v2.foldAll();
  assert.deepEqual(v2.rows(), [], "Fold all with the store full");
  assert.ok(j(again.run("__refused")).includes("nr-player-folded"), "the write was refused");
  v2.tap("SNES");
  assert.deepEqual(v2.rows(), ["Sky Quest"], "and unfolds again");
  // the chevron is css off aria-expanded: VoiceOver reads the state, not a glyph
  const css = readFileSync(path.join(root, "css/app.css"), "utf8");
  assert.match(css, /button\.pssys\[aria-expanded="false"\]::before \{ content: "▸"; \}/);
  assert.match(css, /button\.pssys \{[^}]*min-height: 44px/, "a full-size tap target");
  assert.match(css, /button\.pssys \{[^}]*position: sticky; top: var\(--psjump, 0px\)/, "a heading pins under the jump bar while its games scroll");
  assert.match(css, /\.pspin \{ position: sticky; top: 0;[^}]*background: var\(--panel\); border-bottom: 1px solid var\(--grid\)/, "the search and the bar pin together at the top, opaque (#2331)");
  assert.match(css, /\.psjump \{ display: flex;[^}]*overflow-x: auto/, "the bar scrolls sideways");
  assert.match(readFileSync(path.join(root, "src/player/player.js"), "utf8"), /const h = document.createElement\("button"\); h.className = "pshead pssys"/, "the heading is a real button (the harness has no tagName)");
});

test("Library rows (retro-ui plan step 2, Josh #1621): the whole title, a grey system · songs line, one … per game — no Play, Shuffle or ✕ on a row; a song search lists its hits under the game", async () => {
  const draft = (t, o) => JSON.stringify({capture: true, title: t, order: o, ppq: 96, timesig: [4, 4], tempos: [], tracks: []});
  const long = "Starfall Tactics Advance: The War of the Twin Lions (Director's Cut, International Edition)";
  const app = await createApp({edition: "player", storage: {
    "ff1roll-draft-albums/snes/starfall/track-01.mid": draft("Opening", 1),
    "ff1roll-draft-albums/snes/starfall/track-02.mid": draft("Boss Battle", 2),
  }});
  app.run(`S.CATALOG = {${JSON.stringify(long)}: [["Wily", "albums/nes/long/wily.mid"], ["Boss Rush", "albums/nes/long/boss.mid"]], Starters: [["Für Elise", "albums/starters/fur-elise.mid"]]}`);
  app.run('S.player.bySystem = false; S.player.search = ""; S.currentPath = "albums/starters/fur-elise.mid"; S.playing = true; playerSheetOpen("library")');
  const walk = `const find = (root, cls) => { const out = []; const w = el => { if (!el || !el.classList) return; if (String(el.className || "").split(" ").includes(cls) || el.classList.contains(cls)) out.push(el); for (const c of el.children || []) w(c); }; w(root); return out; };`;
  const rows = () => j(app.run(`(() => { ${walk} return find(document.getElementById("playerbody"), "psrow").map(r => {
    const main = r.children[0], more = r.children[1], tx = main.children[1], meta = tx.children[1];
    return {cover: main.children[0].className, title: tx.children[0].textContent, cls: tx.children[0].className, meta: meta.children.length ? meta.children[0].textContent + meta.children[1].text : meta.textContent,
      kids: r.children.length, more: more.textContent, label: more.getAttribute("aria-label"), now: r.className.split(" ").includes("now")}; }); })()`));
  assert.deepEqual(rows(), [
    {cover: "pscover", title: "Starfall", cls: "psrowtitle", meta: "SNES · 2 songs", kids: 2, more: "…", label: "More for Starfall", now: false},
    {cover: "pscover", title: long, cls: "psrowtitle", meta: "NES · 2 songs", kids: 2, more: "…", label: "More for " + long, now: false},
    {cover: "pscover", title: "Starters", cls: "psrowtitle", meta: "Playing · 1 song", kids: 2, more: "…", label: "More for Starters", now: true},
  ], "a row is the title and one … — the playing game says Playing on its grey line");
  const css = readFileSync(path.join(root, "css/app.css"), "utf8");
  const rule = css.match(/\n\s*\.psrowtitle \{[^}]*\}/)[0]; // the row's own rule (Grid's adds a size only)
  assert.doesNotMatch(rule, /ellipsis|nowrap/, "the title is never cut");
  assert.match(rule, /white-space: normal/);
  assert.doesNotMatch(css, /\.psgametitle|\.psdel|\.pssyshead/, "the old card rules are gone");
  // a song search: the game's row, then its matching songs as rows that play
  app.run('S.player.search = "boss"; playerSheetRender()');
  const hits = j(app.run(`(() => { ${walk} return find(document.getElementById("playerbody"), "pshit").map(b => b.children[1].textContent); })()`));
  assert.deepEqual(hits, ["Boss Battle", "Boss Rush"]); // Starfall, then the long title: A–Z
  app.run("S.starts = []; playerQueueStart = (songs, i) => S.starts.push([songs.map(s => s[0]), i])");
  app.run(`(() => { ${walk} find(document.getElementById("playerbody"), "pshit")[0].click(); })()`);
  assert.deepEqual(j(app.run("S.starts")), [[["Opening", "Boss Battle"], 1]], "the whole game is queued, from the hit");
  app.run('S.player.search = "zzzz"; playerSheetRender()');
  assert.deepEqual(j(app.run(`(() => { ${walk} return find(document.getElementById("playerbody"), "pshead").map(h => h.textContent); })()`)), ["No match"]);
});

test("covers (retro-ui plan step 4, §3.4): drawn from the title and system — same title, same cover; initials skip small words, a number stays whole; an unknown system is Other grey; rows, the game page and the … list carry one", async () => {
  const app = await createApp({edition: "player"});
  const cover = g => app.run(`playerCover(${JSON.stringify(g)})`);
  const a = cover({title: "Super Mega Turbo Fighter II", system: "NES"});
  assert.equal(a, cover({title: "Super Mega Turbo Fighter II", system: "NES"}), "same title → same SVG");
  assert.notEqual(a, cover({title: "Tiny Quest", system: "NES"}), "two NES games differ");
  assert.match(a, /^<svg class="pscoversvg"[^>]*aria-hidden="true"/);
  assert.match(a, />NES<\/text>/); assert.match(a, /fill="#5B78E8"/);
  assert.equal(app.run('playerCoverInitials("The Chronicles of the Seven Crystal Kingdoms")'), "CSC");
  assert.equal(app.run('playerCoverInitials("Kart 64 Racing")'), "K64R");
  assert.equal(app.run('playerCoverInitials("Galaxy Kart Racing 64: Grand Prix")'), "GKR");
  assert.equal(app.run('playerCoverInitials("Starters")'), "S");
  const other = cover({title: "Starters", system: ""});
  assert.match(other, />OTHER<\/text>/); assert.match(other, /fill="#6B77A0"/, "unknown system → Other grey");
  assert.match(cover({title: "x", system: "Dreamcast"}), />OTHER<\/text>/);
  assert.match(cover({title: "x", system: "SNES", art: "covers/a\"b.jpg"}), /^<img class="pscoverimg" alt="" src="covers\/a&#34;b\.jpg" style="width:100%">$/, "a picture takes the frame when there is one (its shape: tests/covers.test.mjs)");
  // the three places it is drawn
  app.run('S.CATALOG = {Starters: [["Für Elise", "albums/starters/fur-elise.mid"]]}; S.player.search = ""; S.player.bySystem = false; playerSheetOpen("library")');
  const walk = `const find = (root, cls) => { const out = []; const w = el => { if (!el || !el.classList) return; if (String(el.className || "").split(" ").includes(cls) || el.classList.contains(cls)) out.push(el); for (const c of el.children || []) w(c); }; w(root); return out; };`;
  const covers = id => app.run(`(() => { ${walk} return find(document.getElementById("${id}"), "pscover").length; })()`);
  assert.equal(covers("playerbody"), 1, "the row");
  app.run('playerGameOpen("pub:Starters")');
  assert.equal(covers("playerbody"), 1, "the game page");
  app.run('playerMenuOpen(playerGames()[0])');
  assert.equal(covers("playermenuhead"), 1, "the … list's header");
});

test("List | Grid (retro-ui plan step 5): List on a phone, Grid where the window is iPad-wide, until he picks; his pick round-trips as nr-player-libview; a text search lists rows; columns are CSS by width", async () => {
  const app = await createApp({edition: "player"});
  app.run('S.CATALOG = {Starters: [["Für Elise", "albums/starters/fur-elise.mid"]], "Mega Man 2": [["Wily", "albums/nes/mm2/wily.mid"]]}; S.player.search = ""; S.player.bySystem = false');
  app.run('window.matchMedia = q => ({matches: false, media: q})');
  assert.equal(app.run("playerLibView()"), "list", "a phone: List");
  app.run('window.matchMedia = q => ({matches: q === PLAYER_WIDE, media: q})');
  assert.equal(app.run("playerLibView()"), "grid", "an iPad: Grid");
  assert.equal(app.run('localStorage.getItem("nr-player-libview")'), null, "nothing stored until he picks");
  app.run('playerSheetOpen("library")');
  const walk = `const find = (root, cls) => { const out = []; const w = el => { if (!el || !el.classList) return; if (String(el.className || "").split(" ").includes(cls) || el.classList.contains(cls)) out.push(el); for (const c of el.children || []) w(c); }; w(root); return out; };`;
  const grid = () => app.run('document.getElementById("playerbody").children.find(c => c.id === "playerlist").classList.contains("psgrid")'); // the harness's getElementById is a registry, not the tree
  const seg = () => j(app.run(`(() => { ${walk} return find(document.getElementById("playerbody"), "psview")[0].children.map(b => b.textContent + (b.getAttribute("aria-pressed") === "true" ? "*" : "")); })()`));
  assert.equal(grid(), true); assert.deepEqual(seg(), ["List", "Grid*"]);
  assert.equal(app.run(`(() => { ${walk} return find(document.getElementById("playerbody"), "psmore").length; })()`), 2, "a grid cell keeps its … (long press is never the only way)");
  app.run(`(() => { ${walk} find(document.getElementById("playerbody"), "psview")[0].children[0].click(); })()`);
  assert.equal(grid(), false); assert.deepEqual(seg(), ["List*", "Grid"]);
  assert.equal(app.run('localStorage.getItem("nr-player-libview")'), "list", "his pick is kept on the device");
  app.run('S.player.libView = null; playerPrefsLoad()');
  assert.equal(app.run("S.player.libView"), "list", "and read back: it beats the iPad's default");
  app.run('playerSetLibView("grid"); S.player.search = "wily"; playerSheetRender()');
  assert.equal(grid(), false, "a text search lists rows: its song hits sit under their game");
  app.run('S.player.search = "nes"; playerSheetRender()');
  assert.equal(grid(), true, "a system search is still a grid");
  const css = readFileSync(path.join(root, "css/app.css"), "utf8");
  assert.match(css, /#playerlist\.psgrid \{[^}]*grid-template-columns: repeat\(auto-fill, minmax\(150px, 1fr\)\)/, "columns by width, cells ≥ 150 pt");
});

test("now-playing strip (retro-ui plan step 6): hidden with no song; the song, its game and place, the game's cover, Play/Pause; a tap on it closes the sheet for the roll", async () => {
  const app = await createApp({edition: "player"});
  app.run('S.CATALOG = {Starters: [["Für Elise", "albums/starters/fur-elise.mid"], ["Gymnopédie", "albums/starters/gym.mid"]]}');
  app.run('S.currentPath = null; playerBar()');
  assert.equal(app.run('document.getElementById("playerstrip").hidden'), true, "nothing open: no strip");
  app.run('S.currentPath = "albums/starters/fur-elise.mid"; S.albumRun = {idx: 0, list: [1, 2]}; S.playing = true; playerBar()');
  assert.equal(app.run('document.getElementById("playerstrip").hidden'), false);
  assert.equal(app.run('document.getElementById("playerstripgame").textContent'), "Starters · 1 of 2");
  assert.match(app.run('document.getElementById("playerstripcover").innerHTML'), /^<svg class="pscoversvg"/, "the game's cover");
  assert.equal(app.run('document.getElementById("playerstripplay").getAttribute("aria-label")'), "Pause");
  assert.match(app.run('document.getElementById("playerstripmain").getAttribute("aria-label")'), /^Now playing: .+, Starters — back to the music$/);
  app.run("S.toggles = 0; playerToggle = () => { S.toggles++; }"); // the listener holds the module's binding: count through it
  app.run('S.albumRun = null; S.playing = false; playerBar()');
  assert.equal(app.run('document.getElementById("playerstripplay").getAttribute("aria-label")'), "Play");
  app.run('document.getElementById("playerstripplay").click()');
  assert.equal(app.run("S.toggles"), 1, "its button is the bar's play/pause");
  app.run('playerSheetOpen("library")');
  assert.equal(app.run('document.getElementById("playersheet").classList.contains("on")'), true);
  app.run('document.getElementById("playerstripmain").click()');
  assert.equal(app.run('document.getElementById("playersheet").classList.contains("on")'), false, "the strip takes him to the roll");
  const html = readFileSync(path.join(root, "index.html"), "utf8");
  assert.ok(html.indexOf('id="playerstrip"') > html.indexOf('id="playerbody"') && html.indexOf('id="playerstrip"') < html.indexOf('id="playermenu"'), "the sheet's last row, under the scrolling body");
});

test("display titles (retro-ui plan step 7, Q2): a game named by its folder gets Roman numerals upper-case and small words lower-case after the first; a real name is shown as given; what is stored is untouched", async () => {
  const draft = (t, o) => JSON.stringify({capture: true, title: t, order: o, ppq: 96, timesig: [4, 4], tempos: [], tracks: []});
  const app = await createApp({edition: "player", storage: {
    "ff1roll-draft-albums/nes/super-turbo-fighter-ii/track-01.mid": draft("Title", 1),
    "ff1roll-draft-albums/ps2/the-legend-of-the-zodiac-xii/track-01.mid": draft("Title", 1),
  }});
  const t = s => app.run(`playerDisplayTitle(${JSON.stringify(s)})`);
  assert.equal(t("fighter-ii"), "Fighter II");
  assert.equal(t("runner-iii"), "Runner III");
  assert.equal(t("fantasy-xii-remix"), "Fantasy XII Remix");
  assert.equal(t("of-the-moon"), "Of the Moon", "upper-case first word, small words lower-case after it");
  assert.equal(t("return-of-the-king-and-a-dog"), "Return of the King and a Dog");
  assert.equal(t("mega-man-x"), "Mega Man X");
  assert.equal(t("mix-did-civ-dim"), "Mix Did Civ Dim", "only I…XXXIX: words that happen to be numerals in C/D/M stay words");
  // Josh #577: the marks a slug lost, put back by rule (his iPhone's titles); slugify() of each gives the same folder back
  assert.equal(t("yoshi-s-egg"), "Yoshi's Egg");
  assert.equal(t("mega-man-dr-wily-s-revenge"), "Mega Man Dr Wily's Revenge");
  assert.equal(t("the-legend-of-zelda-majora-s-mask"), "The Legend of Zelda Majora's Mask");
  assert.equal(t("t-m-n-t-the-arcade-game"), "T.M.N.T. the Arcade Game");
  assert.equal(t("t-m-n-t-gekikame-ninja-den"), "T.M.N.T. Gekikame Ninja Den");
  assert.equal(t("bucky-o-hare"), "Bucky O'Hare");
  assert.equal(t("don-t-pull"), "Don't Pull");
  assert.equal(t("v-ball"), "V Ball", "one letter alone is a word");
  assert.equal(t("final-fantasy-i"), "Final Fantasy I");
  for (const s of ["yoshi-s-egg", "t-m-n-t-the-arcade-game", "bucky-o-hare", "don-t-pull", "mega-man-dr-wily-s-revenge"]) assert.equal(app.run(`slugify(${JSON.stringify(t(s))})`), s, s + ": the folder never moves");
  app.run("S.CATALOG = {}");
  assert.deepEqual(j(app.run("playerGames().map(g => g.title)")), ["Super Turbo Fighter II", "The Legend of the Zodiac XII"]);
  assert.equal(app.run('titleCaseSlug("fighter-ii")'), "Fighter Ii", "the DAW's own titles are not touched");
});

test("Help titles on screen drop the \"Retro Player: \" prefix (plan §3.6 item 19); the entry itself keeps it", async () => {
  const app = await createApp({edition: "player"});
  assert.equal(app.run('playerHelpShownTitle("Retro Player: importing files")'), "Importing files");
  assert.equal(app.run('playerHelpShownTitle("Retro Player: covers, List or Grid, and the now-playing strip")'), "Covers, List or Grid, and the now-playing strip");
  assert.equal(app.run('playerHelpShownTitle("Retro Player")'), "Retro Player", "the overview keeps its name");
  assert.equal(app.run('playerHelpShownTitle("Retro Player: iCloud sync")'), "iCloud sync", "a small-i brand word keeps its case");
  assert.match(readFileSync(path.join(root, "src/player/player.js"), "utf8"), /className = "pshelptitle"; t\.textContent = playerHelpShownTitle\(e\.title\)/);
});

test("Library RECENT: the device's recent rows ({key, title}) list the songs of games still here, newest first; a tap plays from that song (it never showed: rows were compared to paths as objects)", async () => {
  const app = await createApp({edition: "player", storage: {
    "ff1roll-recent": JSON.stringify([{key: "albums/nes/long/boss.mid", title: "Boss Rush"}, {key: "albums/nes/gone/x.mid", title: "Gone"}, {key: "albums/nes/long/wily.mid", title: "Wily"}]),
  }});
  app.run('S.CATALOG = {Longtitle: [["Wily", "albums/nes/long/wily.mid"], ["Boss Rush", "albums/nes/long/boss.mid"]]}');
  app.run('S.player.bySystem = false; S.player.search = ""; S.player.libGame = null; playerSheetOpen("library")');
  const walk = `const find = (root, cls) => { const out = []; const w = el => { if (!el || !el.classList) return; if (String(el.className || "").split(" ").includes(cls) || el.classList.contains(cls)) out.push(el); for (const c of el.children || []) w(c); }; w(root); return out; };`;
  const recent = () => j(app.run(`(() => { ${walk} return find(document.getElementById("playerbody"), "psrecent").map(b => b.getAttribute("aria-label")); })()`));
  assert.deepEqual(recent(), ["▶ Boss Rush, Longtitle", "▶ Wily, Longtitle"], "a song no game holds is left out");
  app.run("S.starts = []; playerQueueStart = (songs, i) => S.starts.push([songs.map(s => s[0]), i])");
  app.run(`(() => { ${walk} find(document.getElementById("playerbody"), "psrecent")[0].click(); })()`);
  const [[songs, at]] = j(app.run("S.starts"));
  assert.equal(songs[at], "Boss Rush", "plays the tapped song, its game queued");
  assert.equal(songs.length, 2);
  app.run('S.player.search = "wily"; playerSheetRender()');
  assert.deepEqual(recent(), [], "not while searching");
});

test("Library … list (retro-ui plan step 2): Play, Shuffle, Song order with a tick, Remove — the same list on a long press; Remove asks in an in-app sheet first and Keep keeps the game", async () => {
  const draft = (t, o) => JSON.stringify({capture: true, title: t, order: o, ppq: 96, timesig: [4, 4], tempos: [], tracks: []});
  const app = await createApp({edition: "player", storage: {
    "ff1roll-draft-albums/snes/sky-quest/track-01.mid": draft("Sky", 1),
    "ff1roll-draft-albums/snes/sky-quest/track-02.mid": draft("Land", 2),
  }});
  app.run('S.CATALOG = {Starters: [["Für Elise", "albums/starters/fur-elise.mid"]]}');
  app.tick(5000); // boot's first-run Library open (a timer) first: it would redraw the rows mid-press
  app.run('navigator.userAgent = "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X)"');
  app.run('S.player.bySystem = false; S.player.search = ""; S.currentPath = null; playerSheetOpen("library")');
  const walk = `const find = (root, cls) => { const out = []; const w = el => { if (!el || !el.classList) return; if (String(el.className || "").split(" ").includes(cls) || el.classList.contains(cls)) out.push(el); for (const c of el.children || []) w(c); }; w(root); return out; };`;
  const menu = () => j(app.run(`(() => { const b = document.getElementById("playermenubody"); return b.children.map(c => c.className === "psmenuhd" ? "# " + c.textContent : c.textContent + (c.getAttribute("aria-checked") ? " [" + c.getAttribute("aria-checked") + "]" : "")); })()`));
  const row = n => `(() => { ${walk} return find(document.getElementById("playerbody"), "psrow")[${n}]; })()`;
  app.run(`${row(0)}.children[1].click()`); // the … of Sky Quest
  assert.equal(app.run('document.getElementById("playermenu").classList.contains("on")'), true);
  assert.deepEqual(menu(), ["Play", "Shuffle", "Open in Night Roll…", "Composer…", "Test this album", "# Song order", "Game order✓ [true]", "A–Z [false]", "# Cover", "Choose a cover…", "Mark sound effects…", "Remove from this iPhone…"]);
  assert.equal(app.run('document.getElementById("playermenulabel").textContent'), "More for Sky Quest");
  app.run('playerMenuClose()');
  // the starters (not imported, no game order): Play, Shuffle and Open in Night Roll only
  app.run(`${row(1)}.children[1].click()`);
  assert.deepEqual(menu(), ["Play", "Shuffle", "Open in Night Roll"]);
  assert.equal(app.run('document.getElementById("playerpage").hasAttribute("inert")'), true, "the page under the … list is inert while it is open");
  assert.equal(app.run('document.getElementById("playersheet").getAttribute("aria-hidden")'), null, "the dialog that holds the list is never hidden from VoiceOver");
  app.run('playerMenuClose()');
  assert.equal(app.run('document.getElementById("playerpage").hasAttribute("inert")'), false, "and live again when it closes");
  // a tap outside it on a phone: not closed on pointerdown (the lift's click fell through to the row under it on the
  // iPhone, review S4) — the backdrop's own click closes it
  app.run(`${row(1)}.children[1].click()`);
  app.run('{ const ov = document.getElementById("playermenu"); ov.dispatchEvent({type: "pointerdown", target: ov}); }');
  assert.equal(app.run('document.getElementById("playermenu").classList.contains("on")'), true, "still open on pointerdown");
  app.run('{ const ov = document.getElementById("playermenu"); ov.dispatchEvent({type: "click", target: ov, currentTarget: ov}); }');
  assert.equal(app.run('document.getElementById("playermenu").classList.contains("on")'), false, "closed by the click");
  assert.match(readFileSync(path.join(root, "src/ui/wm.js"), "utf8"), /if \(ov\.id !== "playermenu"\) ov\.addEventListener\("pointerdown"/);
  // long press: 500 ms opens it; a finger that moves 10 px (a scroll) does not; the click after a long press does not open the game
  app.run(`${row(0)}.children[0].dispatchEvent({type: "pointerdown", button: 0, clientX: 10, clientY: 10})`);
  app.tick(499);
  assert.equal(app.run('document.getElementById("playermenu").classList.contains("on")'), false, "not before 500 ms");
  app.tick(2);
  assert.equal(app.run('document.getElementById("playermenu").classList.contains("on")'), true, "a long press opens the … list");
  app.run(`${row(0)}.children[0].dispatchEvent({type: "pointerup"})`);
  app.run(`${row(0)}.children[0].click()`);
  assert.equal(app.run("S.player.libGame"), null, "the click that ends a long press does not open the game");
  app.run('playerMenuClose()');
  app.run(`${row(0)}.children[0].dispatchEvent({type: "pointerdown", button: 0, clientX: 10, clientY: 10})`);
  app.run(`${row(0)}.children[0].dispatchEvent({type: "pointermove", clientX: 10, clientY: 22})`);
  app.tick(600);
  assert.equal(app.run('document.getElementById("playermenu").classList.contains("on")'), false, "a scroll never opens it");
  // iOS: its own long-press gesture cancels the pointer (no timer) yet still sends the click — held 500 ms, still, it is the long press
  app.run(`${row(0)}.children[0].dispatchEvent({type: "pointerdown", button: 0, clientX: 10, clientY: 10})`);
  app.run(`${row(0)}.children[0].dispatchEvent({type: "pointercancel"})`);
  app.tick(700);
  assert.equal(app.run('document.getElementById("playermenu").classList.contains("on")'), false, "cancelled: nothing yet");
  app.run(`${row(0)}.children[0].click()`);
  assert.equal(app.run('document.getElementById("playermenu").classList.contains("on")'), true, "the held click opens the … list");
  assert.equal(app.run("S.player.libGame"), null, "and not the game");
  app.run('playerMenuClose()');
  app.run(`${row(0)}.children[0].dispatchEvent({type: "pointerdown", button: 0, clientX: 10, clientY: 10})`);
  app.tick(120);
  app.run(`${row(0)}.children[0].dispatchEvent({type: "pointerup"})`);
  app.run(`${row(0)}.children[0].click()`);
  assert.ok(app.run("S.player.libGame"), "a quick tap opens the game");
  app.run('playerGameBack()');
  // Return / VoiceOver send a click with detail 0: never the held-click long press (review S5)
  app.run(`${row(0)}.children[0].dispatchEvent({type: "pointerdown", button: 0, clientX: 10, clientY: 10})`);
  app.run(`${row(0)}.children[0].dispatchEvent({type: "pointercancel"})`);
  app.tick(700);
  app.run(`${row(0)}.children[0].dispatchEvent({type: "click", detail: 0})`);
  assert.equal(app.run('document.getElementById("playermenu").classList.contains("on")'), false, "a key's click is a tap");
  assert.ok(app.run("S.player.libGame"), "it opens the game");
  app.run('playerGameBack()');
  // a scroll since the press: a later pointer click is a tap too
  app.run(`${row(0)}.children[0].dispatchEvent({type: "pointerdown", button: 0, clientX: 10, clientY: 10})`);
  app.run(`${row(0)}.children[0].dispatchEvent({type: "pointercancel"})`);
  app.tick(700);
  app.run('S.player.libScrolledAt = performance.now()');
  app.run(`${row(0)}.children[0].click()`);
  assert.equal(app.run('document.getElementById("playermenu").classList.contains("on")'), false, "after a scroll: not the list");
  app.run('playerGameBack()');
  // the song order line moves the tick and the game's songs
  app.run(`${row(0)}.children[1].click()`);
  app.run(`(() => { const b = document.getElementById("playermenubody"); b.children.find(c => c.textContent.startsWith("A–Z")).click(); })()`);
  assert.equal(app.run("S.albumOrderPref"), "az");
  assert.equal(app.run('document.getElementById("playermenu").classList.contains("on")'), false, "a choice closes the list");
  app.run(`${row(0)}.children[1].click()`);
  assert.deepEqual(menu().slice(6, 8), ["Game order [false]", "A–Z✓ [true]"]);
  app.run('setAlbumOrderPref("game"); playerMenuClose()');
  // Remove: an appConfirm first; Keep leaves the game, Remove takes it
  app.run("S.asks = []; appConfirm = (...a) => new Promise(res => S.asks.push({a, res}))");
  app.run(`${row(0)}.children[1].click()`);
  app.run(`(() => { const b = document.getElementById("playermenubody"); b.children.find(c => c.textContent.startsWith("Remove")).click(); })()`);
  assert.deepEqual(j(app.run("S.asks.map(x => x.a)")), [["Remove this game?", "Sky Quest and its 2 songs leave this iPhone. Your files are not touched — import them again to bring it back.", "Remove", "Keep", {cancelFirst: true, danger: true}]], "Keep stands first, and Remove is drawn as an answer that deletes (#92)");
  assert.equal(app.run('playerGames().length'), 2, "nothing removed before the answer");
  app.run("S.asks[0].res(false)");
  await new Promise(r => setTimeout(r, 0));
  assert.equal(app.run('playerGames().length'), 2, "Keep keeps it");
  app.run(`${row(0)}.children[1].click()`);
  app.run(`(() => { const b = document.getElementById("playermenubody"); b.children.find(c => c.textContent.startsWith("Remove")).click(); })()`);
  app.run("S.asks[1].res(true)");
  await new Promise(r => setTimeout(r, 0));
  assert.deepEqual(j(app.run("playerGames().map(g => g.title)")), ["Starters"], "Remove removes it");
  assert.doesNotMatch(readFileSync(path.join(root, "src/player/player.js"), "utf8"), /Remove\? tap again|S\.player\.armed/, "no tap-twice ✕");
});

test("Library game page (retro-ui plan step 3): a row opens it — the full title, Play and Shuffle in words, numbered songs; a song plays with the rest of the game after it; ‹ Library goes back to the list's place", async () => {
  const app = await createApp({edition: "player"});
  const long = "The Chronicles of the Seven Crystal Kingdoms and the Forgotten Moonlit Shore: Original Sound Version (Disc 2)";
  app.run(`S.CATALOG = {${JSON.stringify(long)}: [["Title", "albums/snes/csc/title.mid"], ["Town", "albums/snes/csc/town.mid"], ["World Map", "albums/snes/csc/map.mid"]], Starters: [["Für Elise", "albums/starters/fur-elise.mid"]]}`);
  app.run('S.player.bySystem = false; S.player.search = ""; S.currentPath = null; S.player.libGame = null; playerSheetOpen("library")');
  const walk = `const find = (root, cls) => { const out = []; const w = el => { if (!el || !el.classList) return; if (String(el.className || "").split(" ").includes(cls) || el.classList.contains(cls)) out.push(el); for (const c of el.children || []) w(c); }; w(root); return out; };`;
  app.run(`(() => { ${walk} find(document.getElementById("playerbody"), "psrowmain")[1].click(); })()`); // [0] is Starters: A–Z
  assert.equal(app.run("S.player.libGame"), "pub:" + long);
  assert.equal(app.run(`(() => { ${walk} return find(document.getElementById("playerbody"), "psgamename")[0].textContent; })()`), long, "the whole title");
  const btns = j(app.run(`(() => { ${walk} return find(document.getElementById("playerbody"), "psgameacts")[0].children.map(b => [b.textContent, b.getAttribute("aria-label")]); })()`));
  assert.deepEqual(btns, [["Play", "Play " + long], ["Shuffle", "Shuffle " + long]], "Play and Shuffle with words");
  const songs = () => j(app.run(`(() => { ${walk} return find(document.getElementById("playerbody"), "pssong").map(b => [b.children[0].textContent, b.children[1].textContent, b.classList.contains("on")]); })()`));
  assert.deepEqual(songs(), [["1", "Title", false], ["2", "Town", false], ["3", "World Map", false]]);
  app.run("S.starts = []; playerQueueStart = (songs, i) => S.starts.push([songs.map(s => s[0]), i])");
  app.run(`(() => { ${walk} find(document.getElementById("playerbody"), "pssong")[1].click(); })()`);
  assert.deepEqual(j(app.run("S.starts")), [[["Title", "Town", "World Map"], 1]], "one tap plays the song, the game lines up after it");
  app.run(`(() => { ${walk} find(document.getElementById("playerbody"), "psgameacts")[0].children[0].click(); })()`);
  assert.deepEqual(j(app.run("S.starts"))[1], [["Title", "Town", "World Map"], 0], "Play: from the first song");
  // the playing song: gold, ▶ in the number's place
  app.run('S.currentPath = "albums/snes/csc/town.mid"; S.playing = true; playerSheetRender()');
  assert.deepEqual(songs()[1], ["▶", "Town", true]);
  // back: the list, at the game's own row (not a pixel offset — rows change height), lit for a moment
  assert.equal(app.run("S.player.libAt"), "pub:" + long);
  app.run('S.raf = []; globalThis.requestAnimationFrame = f => S.raf.push(f); S.flush = () => { while (S.raf.length) S.raf.shift()(); }');
  app.run('{ const o = document.createElement; document.createElement = t => { const e = o.call(document, t); e.getBoundingClientRect = () => ({top: 900, height: 60}); return e; }; }');
  app.run('{ const b = document.getElementById("playerbody"); b.getBoundingClientRect = () => ({top: 0, height: 600}); b.scrollTop = 0; }');
  app.run(`(() => { ${walk} find(document.getElementById("playerbody"), "psback")[0].click(); })()`);
  assert.equal(app.run("S.player.libGame"), null);
  assert.ok(app.run(`(() => { ${walk} return find(document.getElementById("playerbody"), "psrow").length; })()`), "the rows are back");
  app.run("S.flush()");
  assert.equal(app.run('document.getElementById("playerbody").scrollTop'), 900 - (600 - 60) / 2, "the game's row, centred");
  const lit = () => app.run(`(() => { ${walk} return find(document.getElementById("playerbody"), "psflash").map(r => r.children[0].children[1].children[0].textContent); })()`);
  assert.deepEqual(j(lit()), [long], "that row is lit");
  app.tick(1300);
  assert.deepEqual(j(lit()), [], "for a moment");
  app.run('document.getElementById("playerbody").scrollTop = 5; playerSheetRender(); S.flush()');
  assert.equal(app.run('document.getElementById("playerbody").scrollTop'), 5, "a redraw does not scroll again");
  assert.equal(app.run('songLS.getItem("nr-player-libat")'), "pub:" + long, "a device pref");
  assert.equal(app.run('songLS.getItem("nr-player-libgame")'), null, "no page open");
});

test("Library place survives a relaunch (Josh #441): the open game page comes back, and the list opens at the game row last opened", async () => {
  const long = "Starfall Tactics Advance";
  const cat = `S.CATALOG = {${JSON.stringify(long)}: [["Title", "albums/snes/sta/title.mid"]], Starters: [["Für Elise", "albums/starters/fur-elise.mid"]]}`;
  const page = await createApp({edition: "player", storage: {"nr-player-libgame": "pub:" + long, "nr-player-libat": "pub:" + long, "ff1roll-lastsong": "x"}});
  page.run(cat); page.run('S.currentPath = null; S.player.bySystem = false; playerSheetOpen("library")');
  assert.equal(page.run(`(() => { const out = []; const w = el => { if (!el || !el.classList) return; if (String(el.className || "").split(" ").includes("psgamename")) out.push(el.textContent); for (const c of el.children || []) w(c); }; w(document.getElementById("playerbody")); return out[0]; })()`), long, "the game page that was open");
  const list = await createApp({edition: "player", storage: {"nr-player-libat": "pub:" + long, "ff1roll-lastsong": "x"}});
  list.run(cat);
  list.run('S.raf = []; globalThis.requestAnimationFrame = f => S.raf.push(f); S.flush = () => { while (S.raf.length) S.raf.shift()(); }');
  list.run('{ const o = document.createElement; document.createElement = t => { const e = o.call(document, t); e.getBoundingClientRect = () => ({top: 700, height: 60}); return e; }; }');
  list.run('{ const b = document.getElementById("playerbody"); b.getBoundingClientRect = () => ({top: 0, height: 600}); b.scrollTop = 0; }');
  list.run('S.currentPath = null; S.player.bySystem = false; playerSheetOpen("library"); S.flush()');
  assert.equal(list.run("S.player.libGame"), null);
  assert.equal(list.run('document.getElementById("playerbody").scrollTop'), 700 - (600 - 60) / 2, "the list opens at its row");
});

test("player: the bar's Library opens the playing song's game page, scrolled to the song two frames late (Josh #1432, #1454); Help's By system chip lands on the list", async () => {
  const app = await createApp({edition: "player"});
  app.run('S.CATALOG = {"Mega Man 2": [["Air", "albums/nes/mega-man-2/air.mid"], ["Wily", "albums/nes/mega-man-2/wily.mid"]], "Sky Quest": [["Sky", "albums/snes/sky-quest/sky.mid"]]}');
  // the playing song's row sits 900 px down a 600 px body: centred = scrollTop 900 - (600 - 48) / 2 = 624. The body
  // scrolls itself — scrollIntoView also scrolled the sheet around it and slid the header off the screen
  app.run('S.sivs = 0; { const o = document.createElement; document.createElement = t => { const e = o.call(document, t); e.scrollIntoView = () => S.sivs++; e.getBoundingClientRect = () => ({top: e.classList.contains("on") ? 900 : 0, height: 48}); return e; }; }');
  app.run('{ const b = document.getElementById("playerbody"); b.getBoundingClientRect = () => ({top: 0, height: 600}); b.scrollTop = 0; }');
  app.run('S.raf = []; globalThis.requestAnimationFrame = f => S.raf.push(f); S.flush = () => { while (S.raf.length) S.raf.shift()(); }');
  const top = () => app.run('document.getElementById("playerbody").scrollTop');
  app.run('S.player.libGame = null; S.currentPath = null; playerLibraryOpen(); S.flush()');
  assert.equal(app.run("S.player.libGame"), null, "nothing playing: the list");
  assert.equal(top(), 0);
  app.run('document.getElementById("playersheet").classList.remove("on"); S.currentPath = "albums/nes/mega-man-2/wily.mid"; S.playing = true; playerLibraryOpen()'); // playing: a song that is only open is not lit (#2969)
  assert.equal(app.run("S.player.libGame"), "pub:Mega Man 2");
  assert.equal(top(), 0, "not synchronously: wm.js's open observer zeroes the scroll after this render (#1454)");
  app.run("S.raf.shift()()");
  assert.equal(top(), 0, "nor after one frame: layout first");
  app.run("S.flush()");
  assert.equal(top(), 624, "the playing song's row, centred in the body");
  assert.equal(app.run("S.sivs"), 0, "never scrollIntoView");
  app.run('document.getElementById("playerbody").scrollTop = 10; playerSheetRender(); S.flush()');
  assert.equal(top(), 10, "a redraw (an import's progress) does not scroll again");
  app.run('S.player.libToList = true; playerLibraryOpen()'); // the import screen's Done (capture.js impPlayerDone)
  assert.equal(app.run("S.player.libGame"), null, "Done lands on the list, where the new games are");
  assert.equal(app.run("S.player.libToList"), false, "one shot");
  app.run("playerLibraryOpen()");
  assert.equal(app.run("S.player.libGame"), "pub:Mega Man 2", "the next Library tap goes to the playing game again");
  assert.equal(app.run("S.player.libAt"), "pub:Mega Man 2", "‹ Library lights the game this page is, not the row tapped before (review S7)");
  assert.equal(app.run('document.getElementById("playertitle").textContent'), "Library");
  // every tab opens at its top (review S1): a tab tap and the sheet opening on a tab
  app.run('document.getElementById("playerbody").scrollTop = 800; document.getElementById("ptab-queue").click()');
  assert.equal(top(), 0, "Up next at its top");
  app.run('document.getElementById("playerbody").scrollTop = 800; playerSheetClose(); playerSheetOpen("settings")');
  assert.equal(top(), 0, "Settings at its top");
  app.run("PLAYER_HELP_ACTIONS.library_by_system.run()");
  assert.equal(app.run("S.player.libGame"), null, "the By system chip shows the list");
  assert.equal(app.run("S.player.bySystem"), true);
  app.run('playerSheetOpen("settings")');
  assert.equal(app.run('document.getElementById("playertitle").textContent'), "Settings", "the header names the tab");
});

test("Library … list is one modal with the sheet: inside #playersheet, focus goes to its first line on open and back to the … button on every close, the page under it is inert, nothing in it is aria-hidden", async () => {
  const html = readFileSync(path.join(root, "index.html"), "utf8"), css = readFileSync(path.join(root, "css/app.css"), "utf8");
  // the markup: #playermenu is a child of the #playersheet dialog, after the page (#playerpage), not a second top-level dialog
  const at = html.indexOf('<div class="overlay" id="playersheet"'), end = html.indexOf('<div class="overlay" id="helpsheet"');
  assert.ok(at > 0 && end > at);
  const sheet = html.slice(at, end);
  const depthAt = i => (sheet.slice(0, i).match(/<div\b/g) || []).length - (sheet.slice(0, i).match(/<\/div>/g) || []).length;
  const menuAt = sheet.indexOf('<div class="overlay" id="playermenu"');
  assert.ok(menuAt > 0, "#playermenu is between #playersheet and the next sheet");
  assert.equal(depthAt(menuAt), 1, "a direct child of #playersheet — outside the page it makes inert");
  assert.ok(sheet.indexOf('<div class="sheet help" id="playerpage">') > 0 && sheet.indexOf('id="playerpage"') < menuAt, "after the page: wm.js takes a sheet's first .sheet as its own");
  assert.equal((sheet.match(/<div\b/g) || []).length, (sheet.match(/<\/div>/g) || []).length, "the sheet's markup closes where it should");
  assert.doesNotMatch(sheet.slice(menuAt).replace(/<span aria-hidden="true">✕<\/span>/, ""), /aria-hidden/, "nothing in the list is aria-hidden but the ✕ glyph");
  assert.doesNotMatch(css, /#playersheet \.sheet[ >{]/, "the sheet's own rules take the page only (#playersheet > .sheet), never the list's sheet inside it");
  const app = await createApp({edition: "player"});
  app.run('S.CATALOG = {Starters: [["Für Elise", "albums/starters/fur-elise.mid"]]}');
  app.tick(5000);
  app.run('S.focusLog = []; S.player.bySystem = false; S.player.search = ""; S.currentPath = null; playerSheetOpen("library")');
  const walk = `const find = (root, cls) => { const out = []; const w = el => { if (!el || !el.classList) return; if (String(el.className || "").split(" ").includes(cls)) out.push(el); for (const c of el.children || []) w(c); }; w(root); return out; };`;
  const more = `(() => { ${walk} return find(document.getElementById("playerbody"), "psmore")[0]; })()`;
  app.run(`{ const m = ${more}; m.focus = () => S.focusLog.push("more"); document.getElementById("playerpage").focus = () => S.focusLog.push("page"); document.getElementById("playerimport").focus = () => S.focusLog.push("import"); }`);
  const log = () => j(app.run("S.focusLog"));
  const open = () => { app.run(`{ S.focusLog.length = 0; ${more}.click(); }`); };
  open();
  assert.equal(app.run('document.getElementById("playermenu").classList.contains("on")'), true);
  assert.equal(app.run('document.getElementById("playerpage").hasAttribute("inert")'), true, "the page under the list is inert");
  assert.equal(app.run('document.getElementById("playersheet").getAttribute("aria-hidden")'), null, "the dialog is not hidden");
  assert.equal(app.run('document.getElementById("playermenu").getAttribute("aria-hidden")'), null);
  assert.deepEqual(j(app.run('document.getElementById("playermenubody").children.map(c => [c.getAttribute("role"), c.getAttribute("aria-hidden"), c.hasAttribute("inert")])')), [["menuitem", null, false], ["menuitem", null, false], ["menuitem", null, false]], "its lines are menu items, none hidden");
  assert.equal(app.run(`S.player.menuFrom === ${more}`), true, "it remembers the … button");
  // ✕ / a choice (playerMenuClose): inert off first, then focus back on the … button
  app.run('playerMenuClose()');
  assert.deepEqual(log(), ["more"], "close gives focus back to the … button");
  assert.equal(app.run('document.getElementById("playerpage").hasAttribute("inert")'), false);
  assert.equal(app.run("S.player.menuFrom"), null);
  app.run('playerMenuClose()');
  assert.deepEqual(log(), ["more"], "a close with nothing open moves no focus");
  // Escape and wm.js's own closes only drop the class; the observer's playerMenuA11y finishes the job
  open();
  app.run('document.getElementById("playermenu").classList.remove("on"); playerMenuA11y()');
  assert.deepEqual(log(), ["more"], "Escape gives focus back too");
  assert.equal(app.run('document.getElementById("playerpage").hasAttribute("inert")'), false);
  // focus on open: the first line, after the page went inert (the lines are made inside playerMenuShow, so their
  // focus() is watched through createElement)
  const src = readFileSync(path.join(root, "src/player/player.js"), "utf8");
  const show = src.slice(src.indexOf("export function playerMenuShow("), src.indexOf("export function playerMenuClose("));
  assert.ok(show.indexOf("S.player.menuFrom =") < show.indexOf('ov.classList.add("on")') && show.indexOf('ov.classList.add("on")') < show.indexOf("playerMenuA11y()") && show.indexOf("playerMenuA11y()") < show.indexOf("first.focus("), "opener read, then open + inert, then focus");
  app.run(`{ const mk = document.createElement; document.createElement = (...a) => { const el = mk(...a); el.focus = () => S.focusLog.push((el.className || "?") + (document.getElementById("playerpage").hasAttribute("inert") ? " (page inert)" : "")); return el; }; S.focusLog.length = 0; ${more}.click(); document.createElement = mk; }`);
  assert.deepEqual(log(), ["psmenuitem (page inert)"], "focus moves to the first line of the list, once");
  assert.equal(app.run('document.getElementById("playermenubody").children[0].textContent'), "Play");
  // a redraw replaced the … button while the list was open: focus goes to the page, not to a node that is gone
  app.run(`S.player.menuFrom = {isConnected: false, focus: () => S.focusLog.push("gone")}; S.focusLog.length = 0; playerMenuClose()`);
  assert.deepEqual(log(), ["page"]);
  // a long press on iOS focuses nothing: the caller names the opener; ＋ Import's list returns to ＋ Import
  app.run('S.focusLog.length = 0; folderPickable = () => true; playerImportTap()');
  assert.equal(app.run('S.player.menuFrom === document.getElementById("playerimport")'), true);
  app.run('playerMenuClose()');
  assert.deepEqual(log(), ["import"]);
  // the list never outlives the sheet, and a click that lands on the sheet while the list is open closes neither
  open();
  app.run('{ const sh = document.getElementById("playersheet"); sh.dispatchEvent({type: "click", target: sh, currentTarget: sh}); }');
  assert.equal(app.run('document.getElementById("playersheet").classList.contains("on") && document.getElementById("playermenu").classList.contains("on")'), true, "a long press let go over the list: its click reaches the sheet and closes nothing");
  app.run('playerSheetClose()');
  assert.equal(app.run('document.getElementById("playermenu").classList.contains("on")'), false, "closing the sheet closes its list");
  assert.equal(app.run('document.getElementById("playerpage").hasAttribute("inert")'), false);
});

// Josh #2331 (Retro on his iPhone): "I can't get to the search without scrolling all the way up which is difficult with
// my huge library". The header's magnifier reaches it from any tab or game page; the field is pinned with the jump bar.
test("Library search from anywhere (#2331): the header's search button leaves a game page or another tab for the list, the field pinned at the top with the jump bar; a search lists every system's matches unfolded", async () => {
  const cat = 'S.CATALOG = {"Mega Man 2": [["Wily Stage", "albums/nes/mega-man-2/wily.mid"]], "Contra": [["Jungle", "albums/nes/contra/jungle.mid"]], "Final Fantasy VII": [["Prelude", "albums/ps1/ff7/prelude.mid"]], "Chrono Trigger": [["Wind Scene", "albums/snes/ct/wind.mid"]]}';
  const walk = `const find = (root, cls) => { const out = []; const w = el => { if (!el || !el.classList) return; if (String(el.className || "").split(" ").includes(cls) || el.classList.contains(cls)) out.push(el); for (const c of el.children || []) w(c); }; w(root); return out; };`;
  const app = await createApp({edition: "player", storage: {"nr-player-libby": "system", "nr-player-folded": '["nes","ps1","snes"]'}});
  app.run(cat);
  app.run('S.currentPath = null; S.player.search = ""; S.player.libGame = "pub:Contra"; S.player.tab = "settings"; playerSheetOpen("settings")');
  assert.equal(app.run("S.player.tab"), "settings");
  app.run("playerSearchTap()");
  assert.equal(app.run("S.player.tab"), "library", "the Library tab");
  assert.equal(app.run("S.player.libGame"), null, "the list, not the game page it was on");
  const pin = j(app.run(`(() => { ${walk} const p = find(document.getElementById("playerbody"), "pspin")[0]; return p ? p.children.map(c => c.id) : null; })()`));
  assert.deepEqual(pin, ["playersearch", "playerjump"], "the search and the jump bar share the pinned block");
  app.run('S.player.search = "e"; playerSheetRender()');
  const heads = j(app.run(`(() => { ${walk} return find(document.getElementById("playerbody"), "pssys").map(h => h.textContent); })()`));
  assert.deepEqual(heads, ["NES · 2 games", "PS1 · 1 game", "SNES · 1 game"], "every folded system's matches, without unfolding them");
  assert.equal(app.run('localStorage.getItem("nr-player-folded")'), '["nes","ps1","snes"]', "the folds are kept for after the search");
  const html = readFileSync(path.join(root, "index.html"), "utf8");
  assert.match(html, /<button id="playersearchbtn" aria-label="Search the library">/, "a named button: VoiceOver reads what it does");
});
test("Library sheet (retro-ui plan step 1): the header — tab name, ＋ Import, Close — and the tabs never scroll, the body does; Old versions lines wrap; the sliders take our accent", async () => {
  const html = readFileSync(path.join(root, "index.html"), "utf8"), css = readFileSync(path.join(root, "css/app.css"), "utf8"), src = readFileSync(path.join(root, "src/player/player.js"), "utf8");
  assert.match(html, /<h2 id="playerhead"><span class="wmtitle" id="playertitle">Library<\/span><button id="playersearchbtn" aria-label="Search the library">.*?<\/button><button id="playerimport" class="primary" aria-label="Import">＋ Import<\/button><\/h2>/);
  assert.match(html, /id="playermenu" style="z-index:75"/, "the … list sits over the full-screen Library (70), under the confirm sheet (80)");
  assert.match(css, /body\[data-edition="player"\] #playersheet > \.sheet \{ position: relative; overflow: hidden; overflow: clip; \}/, "the sheet itself does not scroll — clip: not even scrollIntoView can move it");
  assert.match(css, /body\[data-edition="player"\] #playerbody \{ flex: 1 1 auto; min-height: 0; overflow-y: auto;/, "its body does");
  assert.match(css, /#playersheet > \.sheet > \.sheetx \{ position: absolute;/, "Close stays put over the header, never over a row");
  assert.match(css, /#playertabs \{ display: flex; gap: 2px; flex-wrap: nowrap; overflow-x: auto;/, "one line of tabs that scrolls sideways on a phone (#2331)");
  assert.match(css, /#playertabs\.psmoreright \{[^}]*mask-image: linear-gradient/, "a fade says more tabs lie that way (#1135: a scroll nobody could see)");
  assert.match(css, /body\.psbigtext #playertabs \{ flex-wrap: wrap; overflow-x: visible;/, "tabs wrap onto a second row at Huge text, so Help is never off-screen (#1135)");
  assert.match(css, /#confirmsheet \.sheetgrip \{ display: none; \}/, "the confirm question has no resize corner (#1135)");
  assert.match(css, /#playersheet input\.psrange::-webkit-slider-runnable-track \{[^}]*var\(--accent\) calc\(var\(--pval, 0\) \* 100%\)/, "the lit part of a slider is our accent, drawn by us: the same in light and dark (#2848)");
  assert.match(css, /#playersheet input\.psrange::-webkit-slider-thumb \{[^}]*background: var\(--accent\)/, "and its thumb");
  assert.match(src, /function playerRange\([\s\S]*?classList\.add\("psrange"\)/);
  assert.equal((src.match(/type = "range"/g) || []).length, (src.match(/(?<!function )playerRange\(/g) || []).length, "every slider of the player goes through playerRange");
  assert.match(src, /t\.className = "meta pstatus psold"/, "Old versions: .pstatus wraps (.meta is nowrap)");
  assert.match(css, /#playersearch \{ width: 100%;[^}]*font-size: 1rem/, "the search gets the full width, 16 px (no iOS zoom)");
  // ＋ Import: a lone choice opens the file picker at once; with folders, a two-line list
  const app = await createApp({edition: "player"});
  app.run('S.clicks = 0; document.getElementById("fileinput").click = () => S.clicks++');
  app.run('folderPickable = () => false; playerImportTap()');
  assert.equal(app.run("S.clicks"), 1);
  app.run('folderPickable = () => true; playerImportTap()');
  assert.deepEqual(j(app.run('document.getElementById("playermenubody").children.map(c => c.textContent)')), ["Import files…", "Import a folder…"]);
  app.run('document.getElementById("playermenubody").children[0].click()');
  assert.equal(app.run("S.clicks"), 2, "Import files… opens the picker on the tap");
});

test("player: a play that throws says so — from ▶ and from a library row (an empty catch left a tap with no sound, no cursor, no message)", async () => {
  const app = await createApp({edition: "player"});
  const list = [["A", "albums/x/a.mid"], ["B", "albums/x/b.mid"]];
  for (let i = 0; i < 20; i++) await new Promise(r => setTimeout(r, 0)); // boot's own status lines (the catalog) first
  app.run("loadSong = async p => { S.currentPath = p; }; play = async () => { throw new Error('the console render died'); }; stop = () => {}; updateChipBtnImpl = async () => {}; playGateWait = async () => {}; S.playing = false; S.infoFull = ''");
  app.run("playerToggle()");
  for (let i = 0; i < 5; i++) await new Promise(r => setTimeout(r, 0));
  assert.match(app.run("S.infoFull"), /couldn't play: the console render died/, "▶");
  app.run("S.infoFull = ''");
  app.run(`playerQueueStart(${JSON.stringify(list)}, 1)`);
  for (let i = 0; i < 10; i++) await new Promise(r => setTimeout(r, 0));
  assert.match(app.run("S.infoFull"), /couldn't play: the console render died/, "a library row");
});

test("player: the queue is an album run over our list; shuffle keeps the playing song first; repeat modes steer the advance", async () => {
  const app = await createApp({edition: "player"});
  const list = [["A", "albums/x/a.mid"], ["B", "albums/x/b.mid"], ["C", "albums/x/c.mid"], ["D", "albums/x/d.mid"]];
  app.run("S.loadCalls = []; loadSong = async p => { S.loadCalls.push(p); S.currentPath = p; }; play = async () => {}; stop = () => {}; updateChipBtnImpl = async () => {}; playGateWait = async () => {}");
  app.run(`S.albumRun = {album: "queue", list: ${JSON.stringify(list)}, idx: 1, passes: 2, gen: 0}; S.player.queueOrig = ${JSON.stringify(list)}`);
  const sh = app.run('shuffled(S.player.queueOrig, "albums/x/c.mid")');
  assert.equal(sh[0][1], "albums/x/c.mid");
  assert.equal(sh.length, 4);
  assert.deepEqual(j(sh).map(s => s[1]).sort(), list.map(s => s[1]).sort());
  app.run("S.currentPath = 'albums/x/b.mid'; playerSetShuffle(true)");
  assert.equal(app.run("S.albumRun.list[S.albumRun.idx][1]"), "albums/x/b.mid", "the playing song stays where the index points");
  app.run("playerSetShuffle(false)");
  assert.deepEqual(j(app.run("S.albumRun.list.map(s => s[1])")), list.map(s => s[1]));
  assert.equal(app.run("S.albumRun.idx"), 1);
  // repeat off: the last song ends the run
  app.run('S.player.repeat = "off"; S.albumRun.idx = 3; albumAdvanceImpl()');
  await new Promise(r => setTimeout(r, 0));
  assert.equal(app.run("S.albumRun"), null, "repeat off clears the run after the last song");
  // repeat one: the same index again
  app.run(`S.albumRun = {album: "queue", list: ${JSON.stringify(list)}, idx: 2, passes: 2, gen: 0}; S.player.repeat = "one"; S.loadCalls = []; albumAdvanceImpl()`);
  await new Promise(r => setTimeout(r, 0));
  assert.deepEqual(j(app.run("S.loadCalls")), ["albums/x/c.mid"]);
  // repeat all: the next one, wrapping
  app.run(`S.albumRun = {album: "queue", list: ${JSON.stringify(list)}, idx: 3, passes: 2, gen: 0}; S.player.repeat = "all"; S.loadCalls = []; albumAdvanceImpl()`);
  await new Promise(r => setTimeout(r, 0));
  assert.deepEqual(j(app.run("S.loadCalls")), ["albums/x/a.mid"]);
  // the repeat switch cycles all → one → off → all and persists
  app.run('S.player.repeat = "all"; playerCycleRepeat()');
  assert.equal(app.run("S.player.repeat"), "one");
  assert.equal(app.store.get("nr-player-repeat"), "one");
  app.run("playerCycleRepeat(); playerCycleRepeat()");
  assert.equal(app.run("S.player.repeat"), "all");
});

test("player: loop count and fade reach the transport (∞ = no end; the fade reads S.player.fade; the DAW keeps ALBUM_FADE)", async () => {
  const app = await createApp({edition: "player"});
  assert.equal(app.run("albumFadeSec()"), 1.5);
  app.run("playerSetFade(4)");
  assert.equal(app.run("albumFadeSec()"), 4);
  assert.equal(app.store.get("nr-player-fade"), "4");
  app.run("playerSetPasses(Infinity)");
  assert.equal(app.store.get("nr-player-passes"), "inf");
  app.run("S.player.passes = 2; playerPrefsLoad()");
  assert.equal(app.run("S.player.passes"), Infinity, "∞ survives a relaunch");
  const web = await createApp();
  web.run("S.player.fade = -1");
  assert.equal(web.run("albumFadeSec()"), 1.5, "a bad value falls back to the album default");
  assert.match(readFileSync(path.join(root, "src/audio/transport.js"), "utf8"), /S\.albumRun\.passes !== Infinity/);
});

test("player: per-track mute/solo/volume are session-only — no track: annotation is written", async () => {
  const app = await createApp({edition: "player"});
  app.run('S.song = {tracks: [{name: "pulse 1", notes: []}, {name: "pulse 2", notes: []}], ppq: 96, tempos: [{t: 0, bpm: 120}], timesig: [4, 4]}; S.trackState = [{muted: false, solo: false}, {muted: false, solo: false}]; S.rollnotes = []; updateTrackGains = () => {}; drawImpl = () => {}');
  app.run("playerTrackMute(0); playerTrackSolo(1); playerTrackVol(1, 0.5)");
  assert.equal(app.run("S.trackState[0].muted"), true);
  assert.equal(app.run("S.trackState[1].solo"), true);
  assert.equal(app.run("S.song.tracks[1].vol"), 0.5);
  assert.equal(app.run("S.rollnotes.length"), 0, "no annotation");
  app.run("playerTrackVol(1, 1)");
  assert.equal(app.run("S.song.tracks[1].vol"), undefined, "1 = the track's own level");
});

test("player: the phone chip-render budget gates big songs only in the player on a phone", async () => {
  const web = await createApp();
  assert.equal(web.run("chipRenderBudget()"), web.run("CHIP_BUDGET_WEB"));
  const app = await createApp({edition: "app"});
  assert.equal(app.run("chipRenderBudget()"), app.run("CHIP_BUDGET_APP"));
  const player = await createApp({edition: "player"});
  assert.equal(player.run("chipRenderBudget()"), player.run("CHIP_BUDGET_APP"), "an iPad-sized screen keeps the app budget");
  player.context.screen = {width: 390, height: 844};
  assert.equal(player.run("chipRenderBudget()"), 250_000_000);
  // a PS1-sized song (24 tracks × 300 s stereo at 48 k) would refuse under the phone budget and stream instead of crashing
  const plan = player.run("planChipRender({tracks: 24, seconds: 300, sampleRate: 48000, channels: 2, budget: 250_000_000, canStream: true})");
  assert.ok(plan.refuse || plan.mono, "the plan downgrades or refuses: stream mode's trigger (chipAutoShouldStream)");
  assert.equal(player.run(`chipAutoShouldStream(${JSON.stringify(plan)}, 48000)`), true);
});

test("zip: entries, stored and deflated, basenames only, junk skipped; openPickedFiles expands a zip before routing", async () => {
  const app = await createApp();
  // a zip built by hand: one stored .m3u, one deflated .nsf, a __MACOSX junk entry and a folder
  const enc = new TextEncoder();
  const files = [["game/game.m3u", enc.encode("game.nsf::NSF,1,Title,1:00\n"), 0], ["game/game.nsf", deflateRawSync(Buffer.from("NESM\x1a" + "x".repeat(200))), 8, 205], ["__MACOSX/._game.nsf", enc.encode("junk"), 0], ["game/", new Uint8Array(0), 0]];
  const parts = [], cd = [];
  let off = 0;
  const u16 = n => [n & 255, n >> 8], u32 = n => [n & 255, (n >> 8) & 255, (n >> 16) & 255, (n >>> 24) & 255];
  for (const [name, data, method, usize] of files) {
    const nb = enc.encode(name);
    const local = new Uint8Array([0x50, 0x4b, 3, 4, 20, 0, 0, 0, ...u16(method), 0, 0, 0, 0, ...u32(0), ...u32(data.length), ...u32(usize || data.length), ...u16(nb.length), ...u16(0), ...nb, ...data]);
    cd.push(new Uint8Array([0x50, 0x4b, 1, 2, 20, 0, 20, 0, 0, 0, ...u16(method), 0, 0, 0, 0, ...u32(0), ...u32(data.length), ...u32(usize || data.length), ...u16(nb.length), ...u16(0), ...u16(0), ...u16(0), ...u16(0), ...u32(0), ...u32(off), ...nb]));
    parts.push(local); off += local.length;
  }
  const cdBytes = Buffer.concat(cd.map(c => Buffer.from(c)));
  const eocd = new Uint8Array([0x50, 0x4b, 5, 6, 0, 0, 0, 0, ...u16(files.length), ...u16(files.length), ...u32(cdBytes.length), ...u32(off), 0, 0]);
  const zip = new Uint8Array(Buffer.concat([...parts.map(p => Buffer.from(p)), cdBytes, Buffer.from(eocd)]));
  app.run("S.zipBytes = " + JSON.stringify([...zip]));
  assert.equal(app.run("isZip(new Uint8Array(S.zipBytes))"), true);
  assert.equal(app.run("zipEntries(new Uint8Array(S.zipBytes)).length"), 4);
  // the vm has no DecompressionStream: the inflater override is node's
  app.context.__inflate = d => Promise.resolve(new Uint8Array(inflateRawSync(Buffer.from(d))));
  const out = await app.run("unzip(new Uint8Array(S.zipBytes), __inflate)");
  assert.deepEqual(j(out.files.map(f => f.name)), ["game.m3u", "game.nsf"], "basenames, junk and the folder skipped");
  assert.equal(new TextDecoder().decode(out.files[1].bytes).slice(0, 5), "NESM\x1a");
  assert.deepEqual(j(out.skipped), ["__MACOSX/._game.nsf"]);
  const ex = await app.run('expandZips([{name: "notes.txt", bytes: new Uint8Array([1,2,3])}, {name: "rip.zip", bytes: new Uint8Array(S.zipBytes)}], __inflate)');
  assert.deepEqual(j(ex.files.map(f => f.name)), ["notes.txt", "game.m3u", "game.nsf"]);
  assert.match(readFileSync(path.join(root, "src/import/hub.js"), "utf8"), /if \(loaded\.some\(isPack\)\) \{[\s\S]*?z = await expandPacks\(loaded\);\n\s*loaded = z\.files;/); // zips and, since retro-player#15, .7z/.rar/.rsn
  assert.match(readFileSync(path.join(root, "index.html"), "utf8"), /\.sf2,\.zip,\.7z,\.rar,\.rsn,\.m3u/, "the picker offers .zip");
});

test("player: markup, CSS, module lists and help carry the edition", () => {
  const html = readFileSync(path.join(root, "index.html"), "utf8");
  for (const id of ["playerbar", "playersheet", "playerlib", "playerprev", "playernext", "playershuffle", "playerrepeat", "playertracks", "playersettings", "ptab-library", "ptab-queue", "ptab-tracks", "ptab-settings", "ptab-help"]) assert.match(html, new RegExp('id="' + id + '"'), id);
  for (const m of ["src/player/player.js", "src/player/nowplaying.js", "src/import/zip.js"]) {
    assert.match(html, new RegExp('modulepreload" href="' + m.replace(/\//g, "\\/") + '"'), m + " preloaded");
    assert.match(readFileSync(path.join(root, "sw.js"), "utf8"), new RegExp('"' + m.replace(/\//g, "\\/") + '"'), m + " in APP_MODULES");
  }
  const css = readFileSync(path.join(root, "css/app.css"), "utf8");
  assert.match(css, /body\[data-edition="player"\] #askbtn/, "the AI button is hidden in the player");
  assert.match(css, /body\[data-edition="player"\] footer/, "the footer (editor) is hidden in the player");
  assert.match(css, /body\[data-edition="player"\] #playerbar \{ display: flex/, "the bar shows only in the player");
  assert.match(css, /^\s*#playerbar \{ display: none; \}/m, "and never in the DAW");
  assert.match(readFileSync(path.join(root, "help/help.html"), "utf8"), /Retro Player/);
});

test("player phone layout: one icon set (no bare glyph buttons), a bottom dock for portrait, a play button, safe areas; the clock reads m:ss", async () => {
  const html = readFileSync(path.join(root, "index.html"), "utf8");
  const bar = html.slice(html.indexOf('<div id="playerbar">'), html.indexOf("<!-- Compare with repo"));
  for (const id of ["playerplay", "playertrans", "playernowbtn", "playertime"]) assert.match(bar, new RegExp('id="' + id + '"'), id);
  assert.match(html, /<div id="playerdock">/, "the portrait transport dock");
  assert.doesNotMatch(bar, /[▦▤▼☰⏮⏭🔀🔁🔂⚙]/u, "no text-glyph buttons in the bar");
  for (const b of bar.match(/<button [^>]*>/g)) assert.match(b, /aria-label="/, b);
  const css = readFileSync(path.join(root, "css/app.css"), "utf8");
  assert.match(css, /@media \(max-width: 480px\), \(max-height: 500px\) \{\s*body\[data-edition="player"\] header, body\[data-edition="player"\] #trackrow \{ display: none !important; \}/, "a phone drops the brand and transport rows");
  assert.match(css, /#playerdock \{ display: block;[^}]*safe-area-inset-bottom/, "the dock clears the home indicator");
  const app = await createApp({edition: "player"});
  assert.equal(app.run("fmtClock(0)"), "0:00");
  assert.equal(app.run("fmtClock(125.7)"), "2:05");
  assert.equal(app.run("PLAYER_PORTRAIT_PHONE"), "(max-width: 480px) and (min-height: 501px)");
});

test("package --player: a store bundle with EDITION player, BUILD.json player: true, starters only", () => {
  const out = mkdtempSync(path.join(tmpdir(), "nr-pkg-player-"));
  const r = spawnSync(process.execPath, [path.join(root, "tools", "package.mjs"), "--player", "--out", out], {encoding: "utf8"});
  assert.equal(r.status, 0, r.stderr + r.stdout);
  assert.match(r.stdout, /packaged \(player\)/);
  const edition = readFileSync(path.join(out, "src", "edition.js"), "utf8");
  assert.ok(edition.includes('export const EDITION = "player";'));
  assert.ok(edition.includes('export const SITE_HOME = "";'), "no site in the player either");
  const build = JSON.parse(readFileSync(path.join(out, "BUILD.json"), "utf8"));
  assert.equal(build.player, true);
  assert.equal(build.store, true);
  assert.equal(build.edition, "player");
  for (const f of ["tools/archive-worker.mjs", "tools/rar-solid.mjs", "vendor/libarchive/libarchive.js", "vendor/libarchive/libarchive.wasm", "vendor/libarchive/LICENSES.md"]) assert.ok(existsSync(path.join(out, f)), f + " ships: the .7z/.rar/.rsn unpacker (retro-player#15)");
  assert.deepEqual(j(build.albums).sort(), ["Glass Meridian", "Lantern Keep", "Pocket Tides", "Starters"], "the Starters and Night Roll's own three albums");
  for (const f of ["albums/originals/lantern-keep/threnody.mid", "albums/originals/lantern-keep/threnody.rollnotes.json", "albums/originals/pocket-tides/album.json", "albums/originals/glass-meridian/night-black.mid"]) assert.ok(existsSync(path.join(out, f)), f + " ships: the song and the annotations that voice it");
  // the sampled voices: exactly the ones the bundled albums' own track lines name (tools/demo-albums/voices.mjs), with their notice — 6 of 36 files
  assert.deepEqual(readdirSync(path.join(out, "vendor", "soundfonts")).sort(), ["LICENSE.md", "acoustic_bass.json", "acoustic_grand_piano.json", "cello.json", "contrabass.json", "tuba.json", "violin.json"]);
  assert.match(readFileSync(path.join(out, "vendor", "soundfonts", "LICENSE.md"), "utf8"), /Copyright \(c\) 2000-2002, 2008 Frank Wen[\s\S]*Permission is hereby granted, free of charge[\s\S]*Copyright \(C\) 2012 Benjamin Gleitzman/, "the author's MIT notice ships with the samples");
  assert.match(readFileSync(path.join(out, "src/player/player.js"), "utf8"), /Instrument samples: FluidR3_GM, Copyright \(c\) 2000-2002, 2008 Frank Wen, MIT License, rendered to single notes by Benjamin Gleitzman \(midi-js-soundfonts\)/, "the credit in About, as the samples' author states their license");
  assert.ok(existsSync(path.join(out, "src/player/player.js")));
  const pj = readFileSync(path.join(out, "src/player/player.js"), "utf8");
  assert.doesNotMatch(pj, /nintendo/i, "the system search words name no maker in the store bundle (app-player check-release.sh)");
  const names = readFileSync(path.join(out, "src/systems.js"), "utf8"); // the names and search words (PLAYER_SYSTEMS reads them)
  assert.doesNotMatch(names, /nintendo|square ?enix/i, "nor does the list of names");
  assert.match(names, /"n64\.search": \["n64", /, "Nintendo 64 is searched as n64");
  assert.match(names, /"nes\.search": \["nes\|famicom", /);
  assert.ok(!existsSync(path.join(out, "vendor", "ai", "README.md")));
  rmSync(out, {recursive: true, force: true});
});

test("player: no Fall view — no switch in the bar, no view pref, the piano keeps its finger floor (Josh #1229)", async () => {
  const html = readFileSync(path.join(root, "index.html"), "utf8");
  const bar = html.slice(html.indexOf('<div id="playerbar">'), html.indexOf("<!-- Compare with repo"));
  assert.doesNotMatch(bar, /playerseg|Fall/);
  assert.doesNotMatch(bar, /Scopes/, "Scopes is one of the three in the line over the notes (player/lanes.js), not a button of the bar");
  assert.doesNotMatch(readFileSync(path.join(root, "src/player/player.js"), "utf8"), /playerSetView|fallOn|pianoKeyBase/);
  const app = await createApp({edition: "player", storage: {"nr-player-view": "fall"}});
  assert.equal(app.run("S.player.view"), undefined, "a device that had Fall stored opens on the roll");
  assert.equal(app.run("S.fallOn"), false);
  assert.equal(app.run("typeof playerSetView"), "undefined");
  assert.equal(app.run("pianoKeyW(390)"), 36);
});

test("player: Up next lists what follows this song (repeat all wraps, repeat off does not), says why it is there, and Clear empties it; Tracks is titled with the song", async () => {
  const app = await createApp({edition: "player"});
  const list = [["A", "albums/x/a.mid"], ["B", "albums/x/b.mid"], ["C", "albums/x/c.mid"], ["D", "albums/x/d.mid"]];
  assert.deepEqual(j(app.run("playerUpNext()")), [], "no run: nothing");
  app.run(`S.albumRun = {album: "queue", list: ${JSON.stringify(list)}, idx: 1, passes: 2, gen: 0}; S.player.repeat = "all"`);
  assert.deepEqual(j(app.run("playerUpNext()")), [2, 3, 0]);
  app.run('S.player.repeat = "off"');
  assert.deepEqual(j(app.run("playerUpNext()")), [2, 3]);
  app.run("S.albumRun.idx = 3");
  assert.deepEqual(j(app.run("playerUpNext()")), []);
  const src = readFileSync(path.join(root, "src/player/player.js"), "utf8");
  assert.match(src, /head\("UP NEXT · "/);
  assert.match(src, /" song" \+ \(next\.length === 1/); // songs, not tracks, as everywhere else (#1173)
  assert.doesNotMatch(src, /" track" \+ \(next\.length/);
  const css = readFileSync(path.join(root, "css/app.css"), "utf8");
  assert.match(css, /\.psgamepage\.psgametall > \.psgameside \{ position: static/); // a column taller than the page scrolls (#1173)
  assert.match(css, /#playersheet #playerhead \{ padding-right: 5\.5rem; font-size: min\(/); // the phone title shrinks to what is left beside Close
  assert.match(src, /Plays after this song\. Starting a song lines up the rest of/);
  assert.match(css, /#playersearch::placeholder \{ font-size: min\(1em, calc\(\(100vw/); // the Library search hint shrinks to the phone's width at Huge text
  assert.match(css, /max-width: min\(280px, 30dvh, var\(--pscoverfit, 280px\)\)/); // a column a little over gives its height back through the cover
  assert.match(src, /psGameWatch/); // and is measured again when the sheet settles
  const helpHtml = readFileSync(path.join(root, "help/help.html"), "utf8");
  assert.match(helpHtml, /Starting a song lines up the rest of its game/);
  assert.doesNotMatch(helpHtml, /Starting a track lines up|Retro Player: track order|A game's tracks are listed|Each track that sounds like an effect/); // the app says song (#1180)
  assert.match(src, /clear\.textContent = "Clear"/);
  assert.match(src, /head\("TRACKS · " \+ \(S\.currentPath \? songTitleOf\(S\.currentPath\)/);
  assert.doesNotMatch(src, /QUEUE ·|No queue|Clear the queue/);
  const html = readFileSync(path.join(root, "index.html"), "utf8");
  assert.match(html, /<button id="ptab-queue" role="tab" aria-selected="false">Up next<\/button>/);
  assert.match(readFileSync(path.join(root, "help/help.html"), "utf8"), /Up next/);
});

test("player: the lock screen gets a length and a position — a run's every pass, a lone song to its loop end (wrapping), paused where ▶ resumes; re-told only on a wrap or a seek (Josh #1233)", async () => {
  const app = await createApp({edition: "player"});
  assert.equal(app.run("playerNowTimes()"), null, "no song: the title alone");
  app.run('S.song = {tracks: [{name: "a", notes: []}], ppq: 96, tempos: [{tick: 0, sec: 0, usq: 500000}], timesig: [4, 4]}; S.songEndTick = 96 * 2 * 60; S.currentPath = "albums/x/a.mid"'); // 60 s at 120 bpm
  assert.deepEqual(j(app.run("playerNowTimes()")), {duration: 60, position: 0}, "stopped: the song's length, at the start");
  // a run, 2 passes of a 10–60 s loop: ends at 110 s on the song's clock; started from 0, 25 s in
  app.run('S.playing = true; S.audio = {currentTime: 125}; S.playT0 = 100; S.playOffset = 0; S.loopSeg = {start: 10, end: 60, looped: true}; S.albumRun = {album: "queue", list: [["A", "albums/x/a.mid"]], idx: 0, passes: 2, gen: 0}; S.albumEndAbs = 110');
  assert.deepEqual(j(app.run("playerNowTimes()")), {duration: 110, position: 25});
  app.run("S.audio.currentTime = 175"); // pass 2: the bar keeps going, it does not wrap
  assert.deepEqual(j(app.run("playerNowTimes()")), {duration: 110, position: 75});
  app.run("S.playT0 = 150; S.playOffset = 30; S.albumEndAbs = 80"); // resumed from 30 s: the end is the same place
  assert.deepEqual(j(app.run("playerNowTimes()")), {duration: 110, position: 55});
  // no run (or ∞ loops): to the loop end, the position wraps with the loop
  app.run("S.albumRun = null; S.albumEndAbs = null; S.playT0 = 100; S.playOffset = 0; S.audio.currentTime = 170");
  assert.deepEqual(j(app.run("playerNowTimes()")), {duration: 60, position: 20});
  // told again only when the system's own count is wrong
  app.run("S.player.np = {key: S.currentPath, playing: true, duration: 60, position: 20, at: Date.now()}");
  assert.equal(app.run("playerNowDrifted()"), false);
  app.run("S.audio.currentTime = 200"); // a seek / a wrap
  assert.equal(app.run("playerNowDrifted()"), true);
  app.run("S.player.np.position = 50; S.player.np.duration = 110");
  assert.equal(app.run("playerNowDrifted()"), true, "a length that changed");
  // paused: where ▶ resumes, on the length last shown
  app.run("S.playing = false; S.player.pausedAt = 42");
  assert.deepEqual(j(app.run("playerNowTimes()")), {duration: 110, position: 42});
  // both roads carry it
  const calls = j(app.run('S.__ps = []; navigator.mediaSession = {setPositionState: x => S.__ps.push(x), setActionHandler() {}}; nowPlayingUpdate({title: "A", playing: true, duration: 110, position: 42}); nowPlayingUpdate({title: "A", playing: true}); S.__ps'));
  assert.deepEqual(calls, [{duration: 110, position: 42, playbackRate: 1}], "no length known: no position state");
  assert.match(readFileSync(path.join(root, "src/player/player.js"), "utf8"), /else if \(!!play\.waiting !== lastWaiting \|\| playerNowDrifted\(\)\) playerBar\(\);/);
});

test("chip pipeline modules resolve from the app's root, not from src/audio/ (every PS1 import failed in the packaged app: 'Importing a module script failed')", async () => {
  const app = await createApp({edition: "player"});
  assert.equal(app.run('S.APP_BASE = "capacitor://localhost/"; chipImportURL("./tools/psx/psf.mjs?v=1")'), "capacitor://localhost/tools/psx/psf.mjs?v=1");
  assert.equal(app.run('S.APP_BASE = "https://example.test/night-roll/"; chipImportURL("./tools/nsf/nsf.mjs")'), "https://example.test/night-roll/tools/nsf/nsf.mjs");
  assert.equal(app.run('S.APP_BASE = ""; chipImportURL("./tools/nsf/nsf.mjs")'), "./tools/nsf/nsf.mjs", "no base (the vm harness): unchanged");
});

test("stream mode asks the worker only for the horizon, not the whole segment (FF7 held 490 MB of chunks on a phone)", async () => {
  const app = await createApp({edition: "player"});
  // a 127 s loop body from tape 21 s, playing now: a 7 s horizon reaches tape 28 s = chunk 14, +1 slack
  assert.equal(app.run("chipStreamRequestTo({when: 100, tapeFrom: 21, tapeTo: 148}, 107, 1, 73)"), 15);
  assert.equal(app.run("chipStreamRequestTo({when: 100, tapeFrom: 21, tapeTo: 24}, 107, 1, 11)"), 11, "a short segment is asked for whole");
  assert.equal(app.run("chipStreamRequestTo({when: 110, tapeFrom: 21, tapeTo: 148}, 107, 1, 73)"), 11, "a segment past the horizon: its first chunk only (+1)");
  assert.equal(app.run("chipStreamRequestTo({when: 100, tapeFrom: 0, tapeTo: 100}, 107, 0.5, 49)"), 2, "half speed reaches half as far into the tape");
});

test("player: an import's album.json is a 404 at once (no repo, nothing in the bundle) — never a load error that sends play into 'trying the console voice again…'", async () => {
  const app = await createApp({edition: "player"});
  app.run("S.fetchedUrls = []; globalThis.fetch = async u => { S.fetchedUrls.push(String(u)); throw new TypeError('Load failed'); }");
  const r = await app.run('S.fetchedUrls.length = 0; readData("songs", "albums/nes/castle-quest/album.json", true).then(r => ({ok: r.ok, status: r.status}))');
  assert.deepEqual(j(r), {ok: false, status: 404});
  assert.deepEqual(j(app.run("S.fetchedUrls.filter(u => /castle-quest/.test(u))")), [], "the album.json was never fetched");
  assert.equal(await app.run('albumMetaFor("albums/nes/castle-quest/track-01.mid").then(m => m === null && !albumMetaFor.lastFail)'), true);
});

// ---- one album per game (Josh, iPhone, 2026-11-28: two SNES zips + an NSF picked
// together became ONE album named after the first zip's game, the NSF dropped; then
// "one album per file — but what if you just select multiple single song files? Be
// careful."). hub.js importAlbums: a zip is an album, a whole-soundtrack file is an
// album, loose one-song files group by the game tag inside them, a minipsf keeps its
// psflib. Synthetic files only: makeTestSPC with ID666 tags written in, hand-built PSFs.
const storedZip = entries => { // [[path, bytes]] -> a zip of stored (method 0) entries: the vm has no DecompressionStream
  const enc = new TextEncoder(), parts = [], cd = [];
  const u16 = n => [n & 255, n >> 8], u32 = n => [n & 255, (n >> 8) & 255, (n >> 16) & 255, (n >>> 24) & 255];
  let off = 0;
  for (const [name, data] of entries) {
    const nb = enc.encode(name);
    const local = new Uint8Array([0x50, 0x4b, 3, 4, 20, 0, 0, 0, 0, 0, 0, 0, 0, 0, ...u32(0), ...u32(data.length), ...u32(data.length), ...u16(nb.length), 0, 0, ...nb, ...data]);
    cd.push(new Uint8Array([0x50, 0x4b, 1, 2, 20, 0, 20, 0, 0, 0, 0, 0, 0, 0, 0, 0, ...u32(0), ...u32(data.length), ...u32(data.length), ...u16(nb.length), 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, ...u32(off), ...nb]));
    parts.push(local); off += local.length;
  }
  const cdBytes = Buffer.concat(cd.map(c => Buffer.from(c)));
  const eocd = new Uint8Array([0x50, 0x4b, 5, 6, 0, 0, 0, 0, ...u16(entries.length), ...u16(entries.length), ...u32(cdBytes.length), ...u32(off), 0, 0]);
  return new Uint8Array(Buffer.concat([...parts.map(p => Buffer.from(p)), cdBytes, Buffer.from(eocd)]));
};
const importApp = async () => {
  const app = await createApp({edition: "player"});
  app.context.__SPC = {...(await import("../tools/spc/spc.mjs"))};
  app.context.__PSF = {...(await import("../tools/psx/psf.mjs"))};
  app.context.__NSF = {...(await import("../tools/nsf/nsf.mjs"))};
  app.run("chipModules.cache = Object.assign(chipModules.cache || {}, {spc: __SPC, psf: __PSF, nsf: __NSF})"); // the vm has no dynamic import()
  return app;
};
const { makeTestSPC } = await import("../tools/spc/make-test-spc.mjs");
const { makeTestNSF } = await import("../tools/nsf/make-test-nsf.mjs");
const spcTagged = (game, title) => { // an ID666 text tag: title at 0x2E, game at 0x4E
  const d = new Uint8Array(makeTestSPC()); d[0x23] = 26;
  const put = (o, n, s) => { for (let i = 0; i < n; i++) d[o + i] = i < s.length ? s.charCodeAt(i) : 0; };
  put(0x2E, 32, title); put(0x4E, 32, game); put(0xA9, 3, "8");
  return d;
};
const psfFile = tags => { // a PSF1 with an empty program and a [TAG] block — enough for parsePSF's tags and _lib
  const tagText = new TextEncoder().encode("[TAG]" + Object.entries(tags).map(([k, v]) => k + "=" + v).join("\n") + "\n");
  return new Uint8Array([0x50, 0x53, 0x46, 0x01, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, ...tagText]);
};
const albumsOf = async (app, loaded) => { app.context.__loose = loaded; return j(await app.run("importTagged(__loose).then(importAlbums).then(as => as.map(a => ({kind: a.kind, label: a.label, count: a.count, files: a.files.map(f => f.name)})))")); };

test("import: two zips picked together are two albums, never merged; an NSF beside them is a third (the queue gets all three)", async () => {
  const app = await importApp();
  app.context.__loaded = [
    {name: "Alpha Quest (SNES).zip", bytes: storedZip([["Alpha Quest (SNES)/01 Opening.spc", spcTagged("Alpha Quest", "Opening")], ["Alpha Quest (SNES)/02 Field.spc", spcTagged("Alpha Quest", "Field")], ["Alpha Quest (SNES)/03 Battle.spc", spcTagged("Alpha Quest", "Battle")]])},
    {name: "Beta Saga (SNES).zip", bytes: storedZip([["Beta Saga (SNES)/01 Title.spc", spcTagged("Beta Saga", "Title")], ["Beta Saga (SNES)/02 Village.spc", spcTagged("Beta Saga", "Village")]])},
    {name: "Gamma Tune (NES).nsf", bytes: makeTestNSF()},
  ];
  app.run("impQueueRun = async albums => { S.__queued = albums.map(a => ({kind: a.kind, label: a.label, count: a.count, files: a.files.map(f => f.name)})); }");
  await app.run("openPickedFiles(__loaded)");
  const q = j(app.run("S.__queued"));
  assert.equal(q.length, 3, "one album per zip and one for the NSF — 82 + 92 used to become one 174-track album");
  assert.deepEqual(q.map(a => [a.kind, a.label, a.count]), [["spc", "Alpha Quest", 3], ["spc", "Beta Saga", 2], ["nsf", "Night Roll test tune", 0]]);
  assert.deepEqual(q[1].files, ["01 Title.spc", "02 Village.spc"], "each album holds only its own zip's songs");
  // one zip alone: no queue, the sheet opens on it as before
  assert.equal((await albumsOf(app, [{name: "x.spc", bytes: spcTagged("Alpha Quest", "Opening")}])).length, 1);
});

test("import: many zips (Josh #1383, 58 zips on the iPhone) — the screen opens before any file is read, zips are read one at a time, each game joins the list with the names a single pick gives, and the queue keeps the zip File, never its bytes", async () => {
  const app = await importApp();
  const zips = [
    ["Alpha Quest (SNES).zip", storedZip([["Alpha Quest (SNES)/01 Opening.spc", spcTagged("Alpha Quest", "Opening")], ["Alpha Quest (SNES)/02 Field.spc", spcTagged("Alpha Quest", "Field")]])],
    ["pack.zip", storedZip([["Beta/01.spc", spcTagged("Beta Saga", "Title")], ["Gamma/01.spc", spcTagged("Gamma Tune", "Theme")]])],
    ["notes.zip", storedZip([["readme.txt", new TextEncoder().encode("not music")]])],
  ];
  app.context.__reads = []; app.context.__busy = 0; app.context.__maxBusy = 0;
  app.context.__files = zips.map(([name, bytes]) => ({name, size: bytes.length, arrayBuffer: async () => {
    app.context.__reads.push(name); app.context.__busy++; app.context.__maxBusy = Math.max(app.context.__maxBusy, app.context.__busy);
    await new Promise(r => setImmediate(r)); app.context.__busy--; return bytes.slice().buffer; }}));
  // what a single pick of the same zips names (the screen's names must not change)
  app.context.__loaded = zips.map(([name, bytes]) => ({name, bytes}));
  app.run("__real = impQueueRun; S.__single = null; impQueueRun = async albums => { S.__single = albums.map(a => [a.label, a.count, a.titles]); }");
  await app.run("openPickedFiles(__loaded)");
  app.run("impQueueRun = __real");
  app.context.__reads.length = 0;
  app.run("__opened = []; openChipImport = async (kind, bytes, name, m3u, files) => { __opened.push([kind, files.map(f => f.name)]); return false; }");
  app.run("impSrcPut = async rec => { S.__kept = rec; return true; }");
  let over = false;
  const run = app.run("__run = openPickedFileList(__files)").then(() => { over = true; });
  assert.equal(app.run(`document.getElementById("importsheet").classList.contains("on")`), true, "the screen is up before any zip is read");
  assert.ok(app.context.__reads.length <= 1, "only the first zip has started reading (the old path read all of them before the screen)");
  for (let i = 0; i < 500 && !over; i++) { await new Promise(r => setImmediate(r)); app.tick(1); } // yieldTask is a timer here (the fake clock)
  await run;
  assert.equal(app.context.__maxBusy, 1, "never two zips in memory at once");
  const q = j(app.run("S.impQueue.albums.map(a => [a.label, a.count, a.titles])"));
  assert.deepEqual(q, j(app.run("S.__single")), "the same games, counts and song names as one pick of the same files");
  assert.deepEqual(q.map(a => a[0]), ["Alpha Quest", "Beta Saga", "Gamma Tune", "notes.zip"], "a zip of two games is two; a zip with no music is a card that says so, never left out in silence (Retro review, 2026-12-24)");
  assert.deepEqual(j(app.run("(a => [a.count, a.src.empty, a.src.failed, a.src.files.length, !!a.src.zipFile])(S.impQueue.albums[3])")), [0, true, "No music files in it.", 0, false]);
  assert.equal(app.run("S.impQueue.albums.every(a => a.src.files.length === 0 && (a.src.zipFile || a.src.empty) && !a.src.bytes)"), true, "the queue holds Files, no bytes");
  assert.deepEqual(j(app.run("S.impQueue.albums.slice(0, 3).map(a => [a.src.zipName, a.src.part])")), [["Alpha Quest (SNES).zip", 0], ["pack.zip", 0], ["pack.zip", 1]]);
  assert.deepEqual(j(app.run("__opened")), [["spc", ["01 Opening.spc", "02 Field.spc"]], ["spc", ["01.spc"]], ["spc", ["01.spc"]]], "each game opens from its own zip, read again on its turn");
  assert.deepEqual(j(app.context.__reads), ["Alpha Quest (SNES).zip", "pack.zip", "notes.zip", "Alpha Quest (SNES).zip", "pack.zip", "pack.zip"]);
  assert.deepEqual(j(app.run("(a => [a.label, a.st, a.msg])(S.impQueue.albums[3])")), ["notes.zip", "failed", "No music files in it."], "still so when the queue is over: its card names the zip and says why (it was one line of news before #92)");
  assert.deepEqual(j(app.run("(a => [a.label, a.failed, a.empty, a.files.length, !!a.zipFile])(S.__kept.albums[3])")), ["notes.zip", "No music files in it.", true, 0, false], "a resume shows the same card and opens nothing for it");
  assert.equal(app.run("S.__kept.albums.length"), 4);
  assert.deepEqual(j(app.run("S.__kept.albums.slice(0, 3).map(a => [a.zipName, a.part, a.files.length])")), [["Alpha Quest (SNES).zip", 0, 0], ["pack.zip", 0, 0], ["pack.zip", 1, 0]], "the kept pick (resume) holds each game's zip File and its place in it, no bytes");
});

test("import: loose single-song files group by their game tag — five SPCs of one game are one album, two games are two", async () => {
  const app = await importApp();
  const five = ["Opening", "Field", "Town", "Battle", "Ending"].map((t, i) => ({name: "0" + (i + 1) + " " + t + ".spc", bytes: spcTagged("Alpha Quest", t)}));
  let a = await albumsOf(app, five);
  assert.equal(a.length, 1, "one game's loose songs never split");
  assert.equal(a[0].label, "Alpha Quest");
  assert.equal(a[0].count, 5);
  a = await albumsOf(app, [...five.slice(0, 3), {name: "01 Title.spc", bytes: spcTagged("Beta Saga", "Title")}, {name: "02 Village.spc", bytes: spcTagged("Beta Saga", "Village")}]);
  assert.deepEqual(a.map(x => [x.label, x.count]), [["Alpha Quest", 3], ["Beta Saga", 2]], "different game tags: separate albums, in pick order");
  // untagged loose songs: one album, named after the first file
  const untagged = () => { const d = new Uint8Array(makeTestSPC()); d[0x23] = 0; return d; }; // no ID666 block at all
  a = await albumsOf(app, [{name: "song a.spc", bytes: untagged()}, {name: "song b.spc", bytes: untagged()}]);
  assert.deepEqual(a.map(x => [x.label, x.count]), [["song a", 2]]);
  // a zip holding two games' folders: one album per folder; one game's Disc 1/Disc 2 folders: one album
  a = await albumsOf(app, [{name: "01.spc", bytes: spcTagged("Alpha Quest", "A"), zip: "pack.zip", dir: "Alpha"}, {name: "01.spc", bytes: spcTagged("Beta Saga", "B"), zip: "pack.zip", dir: "Beta"}]);
  assert.deepEqual(a.map(x => x.label), ["Alpha Quest", "Beta Saga"]);
  a = await albumsOf(app, [{name: "01.spc", bytes: spcTagged("Alpha Quest", "A"), zip: "aq.zip", dir: "Disc 1"}, {name: "02.spc", bytes: spcTagged("Alpha Quest", "B"), zip: "aq.zip", dir: "Disc 2"}]);
  assert.deepEqual(a.map(x => [x.label, x.count]), [["Alpha Quest", 2]]);
});

// an xid6 chunk after the 64 KB RAM + DSP: OST disc (0x11) and track (0x12, number << 8 | suffix), both "type 0" (the value is the length field)
const spcOst = (game, title, disc, track) => {
  const d = spcTagged(game, title), base = 0x10200;
  const x = new Uint8Array(base + 16); x.set(d.subarray(0, Math.min(d.length, base)));
  const t = track << 8;
  x.set([0x78, 0x69, 0x64, 0x36, 8, 0, 0, 0, 0x11, 0, disc, 0, 0x12, 0, t & 255, t >> 8], base);
  return x;
};
test("import: a set named by title only takes its order from the tags' disc/track (Chrono Trigger: A–Z, Josh #1257); a capture records its place; untagged songs come after", async () => {
  const app = await importApp();
  const files = [["zeal-palace.spc", "Zeal Palace", 3, 5], ["ayla-s-theme.spc", "Ayla's Theme", 2, 19], ["time-vortex.spc", "Time Vortex", 0, 0], ["peaceful-days.spc", "Peaceful Days", 1, 4], ["presentiment.spc", "Presentiment", 1, 1]]
    .map(([name, t, disc, track]) => ({name, bytes: track ? spcOst("Chrono Trigger", t, disc, track) : spcTagged("Chrono Trigger", t)}));
  const want = ["Presentiment", "Peaceful Days", "Ayla's Theme", "Zeal Palace", "Time Vortex"];
  app.context.setTimeout = setTimeout; app.context.clearTimeout = clearTimeout; // the open and the commit yield on the clock (as tools/import-set.mjs does)
  app.context.__loose = files;
  assert.deepEqual(j(await app.run("importTagged(__loose).then(importAlbums).then(as => as[0].titles)")), want, "the queue's titles before the album opens");
  assert.equal(await app.run("openChipImport('spc', null, 'x.spc', null, __loose)"), true);
  assert.deepEqual(j(app.run("S.nsfSess.trackList.map(e => e.title)")), want, "the capture list, in that order");
  // a file's NAME number still wins over its tag (Zophar/snesmusic "101 Title.spc")
  assert.deepEqual(j(app.run(`chipTrackOrder([{name: "202 B.spc", parsed: {ext: {ostDisc: 1, ostTrack: 1}}}, {name: "101 A.spc", parsed: {ext: {ostDisc: 3, ostTrack: 9}}}]).map(f => f.name)`)), ["101 A.spc", "202 B.spc"]);
  // the capture writes its place into the draft
  app.run(`document.getElementById("impslug").value = "Chrono Trigger"`);
  const res = `{cap: {secs: 1, bpm: 120, looped: false, snapped: true, warnings: []}, parsed: {ppq: 96, tempos: [], tracks: []}, tracks: [], secs: 1, tagged: true, slug: "chrono-trigger"}`;
  for (const n of [4, 1]) await app.run(`(async () => { const r = ${res}; await impCaptureCommit(S.nsfSess, ${n}, r); })()`);
  const order = k => app.run(`(JSON.parse(songLS.getItem(draftStoreKey(S.nsfSess.rows[${k}].key))) || {}).order`);
  assert.equal(order(4), 4);
  assert.equal(order(1), 1);
});
test("import: a plain playlist (.m3u, one file name per line) orders a one-song-file set first, then tags, then A–Z (Josh #1408 — FF7 came in A–Z)", async () => {
  const app = await importApp();
  assert.deepEqual(j(app.run(`parsePlaylist("\\uFEFF# FF7\\r\\nff7/Bombing-Mission.spc\\n\\n  #x\\nsub\\\\Mako Reactor.spc\\n")`)), ["Bombing-Mission.spc", "Mako Reactor.spc"], "comments and blanks dropped, paths cut to the name");
  assert.deepEqual(j(app.run(`parsePlaylist("x.nsf::NSF,1,G - A - Title,0:01:00,,")`)), [], "an NSF/GBS playlist keeps its own path");
  assert.deepEqual(j(app.run(`[...chipPlaylistRank(["mako-reactor.spc", "BOMBING.spc", "a.spc"], ["bombing.spc", "Mako Reactor.spc", "gone.spc"])]`)), [["BOMBING.spc", 0], ["mako-reactor.spc", 1]], "case, then loose names");
  assert.deepEqual(j(app.run(`psfTrackExt({track: "03/24", disc: "2"})`)), {ext: {ostTrack: 3, ostDisc: 2}});
  assert.deepEqual(j(app.run(`psfTrackExt({title: "x"})`)), {});
  const files = [["zeal-palace.spc", "Zeal Palace", 3, 5], ["ayla-s-theme.spc", "Ayla's Theme", 2, 19], ["time-vortex.spc", "Time Vortex", 0, 0], ["peaceful-days.spc", "Peaceful Days", 1, 4], ["presentiment.spc", "Presentiment", 1, 1]]
    .map(([name, t, disc, track]) => ({name, bytes: track ? spcOst("Chrono Trigger", t, disc, track) : spcTagged("Chrono Trigger", t)}));
  files.push({name: "chrono-trigger.m3u", bytes: new TextEncoder().encode("# game order\nchrono-trigger/Time-Vortex.SPC\nzeal-palace.spc\n")});
  const want = ["Time Vortex", "Zeal Palace", "Presentiment", "Peaceful Days", "Ayla's Theme"];
  app.context.setTimeout = setTimeout; app.context.clearTimeout = clearTimeout;
  app.context.__loose = files.map(f => ({...f, zip: "chrono-trigger.zip"}));
  assert.deepEqual(j(await app.run("importTagged(__loose).then(importAlbums).then(as => as[0].titles)")), want, "the queue's titles: the playlist's two, then the tagged rest");
  assert.equal(await app.run("importTagged(__loose).then(importAlbums).then(as => openChipAlbum(as[0]))"), true);
  assert.deepEqual(j(app.run("S.nsfSess.trackList.map(e => e.title)")), want, "the capture list, in that order");
});
test("import: re-importing an album already here captures nothing it has — its songs only take the new order (Josh #1414)", async () => {
  const app = await importApp();
  const files = [["zeal-palace.spc", "Zeal Palace", 3, 5], ["ayla-s-theme.spc", "Ayla's Theme", 2, 19], ["presentiment.spc", "Presentiment", 1, 1]]
    .map(([name, t, disc, track]) => ({name, bytes: spcOst("Chrono Trigger", t, disc, track)}));
  app.context.setTimeout = setTimeout; app.context.clearTimeout = clearTimeout;
  app.context.__a = files;
  assert.equal(await app.run("openChipImport('spc', null, 'x.spc', null, __a)"), true);
  app.run(`document.getElementById("impslug").value = "Chrono Trigger"`);
  const res = `{cap: {secs: 1, bpm: 120, looped: false, snapped: true, warnings: []}, parsed: {ppq: 96, tempos: [], tracks: []}, tracks: [], secs: 1, tagged: true, slug: "chrono-trigger"}`;
  for (const n of [1, 2, 3]) await app.run(`(async () => { const r = ${res}; await impCaptureCommit(S.nsfSess, ${n}, r); })()`);
  const stub = k => JSON.parse(app.run(`songLS.getItem(draftStoreKey("albums/snes/chrono-trigger/${k}.mid"))`));
  assert.equal(stub("presentiment").src, "presentiment.spc", "a capture records its file");
  assert.equal(stub("presentiment").order, 1);
  // an older capture (no src): matched by its title-key
  app.run(`{ const k = draftStoreKey("albums/snes/chrono-trigger/ayla-s-theme.mid"); const d = JSON.parse(songLS.getItem(k)); delete d.src; songLS.setItem(k, JSON.stringify(d)); }`);
  // the same files again, with a playlist that puts Zeal Palace first
  app.context.__b = files.concat([{name: "ct.m3u", bytes: new TextEncoder().encode("zeal-palace.spc\n")}]);
  assert.equal(await app.run("importTagged(__b).then(importAlbums).then(as => openChipAlbum(as[0]))"), true);
  app.run(`document.getElementById("impslug").value = "Chrono Trigger"`);
  const job = j(app.run(`(() => { const jb = impCaptureAll(); return {items: jb.items.map(i => [i.label, i.st, i.key])}; })()`));
  assert.ok(job.items.every(i => i[1] === "done"), "every song already here: nothing to capture " + JSON.stringify(job.items));
  assert.deepEqual(job.items.map(i => i[0]), ["Zeal Palace", "Presentiment", "Ayla's Theme"]);
  assert.equal(stub("zeal-palace").order, 1, "the new order lands in the stored songs");
  assert.equal(stub("presentiment").order, 2);
  assert.equal(stub("ayla-s-theme").order, 3);
  assert.equal(stub("ayla-s-theme").src, "ayla-s-theme.spc", "an older capture learns its file");
});
test("import: a zip imported before, unchanged, with its songs still here, is 'already in, skipped'; a changed zip imports (Josh #1415)", async () => {
  const app = await importApp();
  const zip = storedZip([["Alpha Quest (SNES)/01 Opening.spc", spcTagged("Alpha Quest", "Opening")], ["Alpha Quest (SNES)/02 Field.spc", spcTagged("Alpha Quest", "Field")]]);
  app.context.__z = zip;
  const key = await app.run(`impZipKey("Alpha Quest (SNES).zip", __z)`);
  assert.match(key, /^alpha quest \(snes\)\.zip\|\d+\|[0-9a-f]{8}$/);
  app.context.__blob = {size: zip.length, slice: (a, b) => ({arrayBuffer: async () => zip.slice(a, b).buffer})};
  assert.equal(await app.run(`impZipKey("Alpha Quest (SNES).zip", __blob)`), key, "a picked File gives the same key from its two ends");
  app.run("__realQueue = impQueueRun; impQueueRun = async albums => { S.__queued = albums.map(a => [a.label, !!a.already, a.zipKey || null]); }");
  const pick = async bytes => { app.context.__loaded = [{name: "Alpha Quest (SNES).zip", bytes}]; await app.run("openPickedFiles(__loaded)"); return j(app.run("S.__queued")); };
  assert.deepEqual(await pick(zip), [["Alpha Quest", false, key]], "never imported: it imports, carrying its key");
  app.run(`impZipRemember(${JSON.stringify(key)}, "albums/snes/alpha-quest")`);
  assert.deepEqual(await pick(zip), [["Alpha Quest", false, key]], "remembered but its songs are gone: it imports");
  app.run(`songLS.setItem(draftStoreKey("albums/snes/alpha-quest/opening.mid"), JSON.stringify({capture: true, title: "Opening"}))`);
  assert.deepEqual(await pick(zip), [["Alpha Quest", true, key]], "the same zip, its songs here: already in, skipped");
  const changed = storedZip([["Alpha Quest (SNES)/01 Opening.spc", spcTagged("Alpha Quest", "Opening")], ["Alpha Quest (SNES)/02 Field.spc", spcTagged("Alpha Quest", "Field")], ["alpha-quest.m3u", new TextEncoder().encode("02 Field.spc\n")]]);
  assert.equal((await pick(changed))[0][1], false, "a playlist added: another key, it imports (and keeps the songs already in — impHaveSkip)");
  app.run("impQueueRun = __realQueue");
  await app.run(`impQueueRun([{kind: null, label: "Alpha Quest", count: 0, titles: null, files: [], m3us: [], already: true}], async () => { throw new Error("opened"); })`);
  assert.equal(app.run("S.impQueue.albums[0].st"), "already", "listed, never opened");
  assert.match(app.run(`document.getElementById("impsummary") ? document.getElementById("impsummary").textContent : ""`) || "already in, skipped", /already in, skipped/);
});
test("import: a song whose notes never reached IndexedDB is not in — its capture fails instead of saying saved, a re-import or resume captures it again, its zip is not 'already in' (Mega Man 2 on the iPhone: five stubs, no notes)", async () => {
  const app = await importApp();
  const files = [["zeal-palace.spc", "Zeal Palace", 1, 1], ["presentiment.spc", "Presentiment", 1, 2]]
    .map(([name, t, disc, track]) => ({name, bytes: spcOst("Chrono Trigger", t, disc, track)}));
  app.context.setTimeout = setTimeout; app.context.clearTimeout = clearTimeout;
  app.context.__a = files;
  assert.equal(await app.run("openChipImport('spc', null, 'x.spc', null, __a)"), true);
  app.run(`document.getElementById("impslug").value = "Chrono Trigger"`);
  // the phone: notes go to IndexedDB; this put is lost (the app closed before the queue reached it)
  app.run(`__notes = new Set(); draftInIdb = () => true; idbDraftPut = async () => false; idbDraftHas = async k => __notes.has(k); idbDraftKeys = async () => new Set(__notes)`);
  const res = `{cap: {secs: 1, bpm: 120, looped: false, snapped: true, warnings: []}, parsed: {ppq: 96, tempos: [], tracks: []}, tracks: [], secs: 1, tagged: true, slug: "chrono-trigger"}`;
  const commit = n => app.run(`(async () => { try { await impCaptureCommit(S.nsfSess, ${n}, ${res}); return "saved"; } catch (err) { return err.message; } })()`);
  assert.equal(await commit(1), "its notes could not be stored on this device", "no notes: the song fails, never '✓ saved'");
  const key = "albums/snes/chrono-trigger/zeal-palace.mid";
  assert.match(app.run(`songLS.getItem(draftStoreKey(${JSON.stringify(key)}))`), /"tracksRef":1/, "the stub went in at once");
  app.run(`idbDraftPut = async k => { __notes.add(k); return true; }`);
  assert.equal(await commit(2), "saved", "notes landed: saved");
  await app.run("impNotesRefresh()");
  assert.equal(app.run(`impHasNotes(${JSON.stringify(key)})`), false, "a stub without its notes is not a song here");
  assert.equal(app.run(`impHasNotes("albums/snes/chrono-trigger/presentiment.mid")`), true);
  const skip = j(app.run(`[...impHaveSkip(S.nsfSess, "chrono-trigger").keys()]`));
  assert.deepEqual(skip, [2], "a re-import keeps the song with notes and captures the empty one again");
  const plan = j(app.run(`[...impResumePlan(null, {songs: {1: {st: "done", key: ${JSON.stringify(key)}}, 2: {st: "done", key: "albums/snes/chrono-trigger/presentiment.mid"}}}, S.nsfSess, null, 0).keys()]`));
  assert.deepEqual(plan, [2], "a resume does not trust a 'done' whose notes never landed");
  app.run(`impZipRemember("ct.zip|1|00000000", "albums/snes/chrono-trigger")`);
  assert.equal(app.run(`impZipKnown("ct.zip|1|00000000")`), null, "its zip imports again, not 'already in'");
  app.run(`__notes.add(${JSON.stringify(key)})`); await app.run("impNotesRefresh()");
  assert.deepEqual(j(app.run(`impZipKnown("ct.zip|1|00000000")`)), ["albums/snes/chrono-trigger"], "every song with its notes: already in");
  app.run(`S.impNotes = null`);
});
test("Retro Player: a local album's Game order / A–Z switch — draft.order or titles, one device pref (Josh #1408)", async () => {
  const app = await importApp();
  app.run(`for (const [k, title, order] of [["albums/imports/t/b.mid", "Beta", 1], ["albums/imports/t/a.mid", "Alpha", 2], ["albums/imports/t/c.mid", "Gamma", 0]])
    songLS.setItem(draftStoreKey(k), JSON.stringify({title, ...(order ? {order} : {})}))`);
  const keys = `["albums/imports/t/a.mid", "albums/imports/t/b.mid", "albums/imports/t/c.mid"]`;
  app.run(`S.albumOrderPref = "game"`);
  assert.deepEqual(j(app.run(`playerLocalOrder(${keys}, true)`)), ["albums/imports/t/b.mid", "albums/imports/t/a.mid", "albums/imports/t/c.mid"], "game order: recorded places, then the rest");
  assert.equal(app.run(`localHasOrder(${keys})`), true);
  app.run(`S.albumOrderPref = "az"`);
  assert.deepEqual(j(app.run(`localAlbumOrder(${keys}, "az", k => ({"albums/imports/t/a.mid": "Alpha", "albums/imports/t/b.mid": "Beta", "albums/imports/t/c.mid": "Gamma"})[k], true)`)), ["albums/imports/t/a.mid", "albums/imports/t/b.mid", "albums/imports/t/c.mid"], "A–Z: by title");
  assert.equal(app.run(`localHasOrder(["albums/imports/t/c.mid"])`), false, "an import from before draft.order: no switch, A–Z as before");
  app.run(`S.albumOrderPref = "game"`);
});

test("player: a local album lists in its recorded order, unrecorded songs after it A–Z; an album with no order is A–Z as before; Up next follows the list", async () => {
  const d = (t, order) => JSON.stringify({capture: true, title: t, ...(order ? {order} : {}), ppq: 96, timesig: [4, 4], tempos: [], tracks: []});
  const ct = "albums/snes/chrono-trigger/", ff = "albums/snes/ff4/";
  const app = await createApp({edition: "player", storage: {
    ["ff1roll-draft-" + ct + "zeal-palace.mid"]: d("Zeal Palace", 3),
    ["ff1roll-draft-" + ct + "ayla-s-theme.mid"]: d("Ayla's Theme", 2),
    ["ff1roll-draft-" + ct + "presentiment.mid"]: d("Presentiment", 1),
    ["ff1roll-draft-" + ct + "time-vortex.mid"]: d("Time Vortex"),
    ["ff1roll-draft-" + ct + "earthquake.mid"]: d("Earthquake"),
    ["ff1roll-draft-" + ff + "theme-of-love.mid"]: d("Theme of Love"),
    ["ff1roll-draft-" + ff + "battle.mid"]: d("Battle"),
  }});
  app.run("S.CATALOG = {}");
  const g = id => app.run(`playerGames().find(g => g.id === ${JSON.stringify(id)})`);
  assert.deepEqual(j(g("loc:snes/chrono-trigger").songs.map(s => s[0])), ["Presentiment", "Ayla's Theme", "Zeal Palace", "Earthquake", "Time Vortex"]);
  assert.deepEqual(j(g("loc:snes/ff4").songs.map(s => s[0])), ["Battle", "Theme of Love"], "nothing records an order: A–Z");
  app.run(`S.player.shuffle = false; albumPlayIdx = async () => {}`);
  app.run(`playerQueueStart(playerGames().find(g => g.id === "loc:snes/chrono-trigger").songs, 0)`);
  assert.deepEqual(j(app.run("S.albumRun.list.map(s => s[0])")), ["Presentiment", "Ayla's Theme", "Zeal Palace", "Earthquake", "Time Vortex"]);
});

test("player: an import the app closed in the middle of says so in the Library — how far it got and what to do — until OK or a later import of that game (Chrono Trigger stopped at 44 of 92 and looked complete, Josh #1257)", async () => {
  const items = n => Array.from({length: 92}, (_, i) => ({label: "s" + i, st: i < n ? "done" : i === n ? "running" : "queued", pct: 0, msg: ""}));
  const job = {id: "j1", kind: "capture", title: "Chrono Trigger", slug: "chrono-trigger", state: "running", items: items(44), started: 1, ended: 0};
  const app = await createApp({edition: "player", storage: {"ff1roll-jobs": JSON.stringify([job])}});
  app.run("jobsLoad()");
  // since #1258 boot first looks for a kept copy of the picked files (impResumeBoot); the note waits for that look, and
  // with no copy (this job is from before there were any) it is what is left
  assert.equal(app.run("S.impResumeCheck"), true, "boot schedules the look");
  assert.equal(app.run("playerStoppedImports().length"), 0, "no note while boot looks for a kept copy");
  app.run(`__opened = 0; __deleted = []; impSrcGet = async () => null; impSrcDelete = async id => { __deleted.push(id); return true; }`);
  assert.equal(await app.run("impResumeBoot(async () => { __opened++; return true; })"), false, "no kept copy: nothing resumes");
  assert.equal(app.run("__opened"), 0);
  assert.equal(app.run("S.impResumeCheck"), false);
  assert.equal(app.run("playerStoppedImports().length"), 1);
  assert.equal(app.run("playerStoppedLine(playerStoppedImports()[0])"), "⚠ Chrono Trigger: the import stopped at 44 of 92 songs — the app closed while it ran. Import the same files again to bring in the rest.");
  app.run(`S.jobs.push({id: "j2", kind: "capture", title: "Chrono Trigger", slug: "chrono-trigger", state: "done", items: [], started: 2, ended: 3})`);
  assert.equal(app.run("playerStoppedImports().length"), 0, "a later import of the game retires the note");
  app.run(`S.jobs.pop(); S.jobs[0].src = "imp-x"; playerStoppedDismiss("j1")`);
  assert.equal(app.run("playerStoppedImports().length"), 0, "OK dismisses it");
  assert.deepEqual(j(app.run("__deleted")), ["imp-x"], "OK also lets a kept copy of its files go");
});

// ---- resume (Josh #1258): the queue keeps the picked files (impSrcPut) and, at the next launch, carries on from the
// next uncaptured song. The capture itself is stood in for (impCapture: a draft per song, a gate to cut it off); the
// queue, the jobs, their mirror, jobsLoad's "interrupted" and the screen are the app's own.
const resumeApp = async () => {
  const app = await createApp({edition: "player"});
  app.run(`__kept = {}; __captured = []; __opened = []; __gate = null;
    impSrcPut = async rec => { __kept = {[rec.id]: rec}; return true; };
    impSrcGet = async () => Object.values(__kept)[0] || null;
    impSrcDelete = async id => { delete __kept[id]; for (const k of Object.keys(__prog)) if (k.startsWith(id + ":")) delete __prog[k]; return true; };
    __prog = {}; __progWrites = 0; // the kept progress records (IndexedDB): stored as copies, the way IndexedDB clones
    impProgPut = async (id, i, rec) => { __progWrites++; __prog[id + ":" + i] = JSON.parse(JSON.stringify(rec)); return true; };
    impProgGet = async id => { const o = {}; for (const [k, v] of Object.entries(__prog)) if (k.startsWith(id + ":")) o[k.split(":").pop()] = JSON.parse(JSON.stringify(v)); return o; };
    __row = t => ({name: {value: t}, st: {textContent: "—", title: ""}, el: {dataset: {}}, ic: {textContent: ""}, open: {style: {}}, cap: {}});
    __openAlbum = async a => { __opened.push([a.label, a.files.map(f => f.name)]); S.nsfSess = {chip: "spc", trackList: a.titles.map((t, i) => ({n: i + 1, title: t})), rows: [null, ...a.titles.map(__row)]};
      document.getElementById("impslug").value = a.label; return true; };
    __cut = null; // [album label, song number]: that song never finishes (the app is closed there)
    impCapture = async (n, api, i) => {
      const slug = document.getElementById("impslug").value;
      if (__cut && __cut[0] === slug && __cut[1] === n) { api.update(i, {st: "running", pct: 0.4}); await new Promise(r => { __gate = r; }); }
      __captured.push(slug + " " + n);
      const key = "albums/snes/" + slugify(slug) + "/song-" + n + ".mid";
      songLS.setItem(draftStoreKey(key), JSON.stringify({capture: true, title: "Song " + n}));
      S.nsfSess.rows[n].key = key; api.update(i, {st: "done", pct: 1, key}); return true;
    };
    __album = (label, n) => ({kind: "spc", label, count: n, titles: Array.from({length: n}, (_, i) => label + " " + (i + 1)), files: Array.from({length: n}, (_, i) => ({name: label + "-" + (i + 1) + ".spc", bytes: new Uint8Array([i])})), m3us: []});
    // the app closed: what survives is localStorage (the jobs mirror, the drafts) and the kept copy; boot reads the mirror again
    __relaunch = () => { S.impQueue = null; S.nsfSess = null; S.impProg = null; S.impResumeCheck = true; jobsLoad(); };`);
  return app;
};

test("player import resume: an import the app was closed in carries on by itself from the next song — the kept files, no re-pick; the songs already in are not captured again; 'Resuming Chrono Trigger import — 3 of 5'; the kept copy goes when it is done; no song is deleted (Josh #1258)", async () => {
  const app = await resumeApp();
  app.run(`__cut = ["Chrono Trigger", 3]; __run1 = impQueueRun([__album("Chrono Trigger", 5)], __openAlbum)`);
  await flush();
  assert.deepEqual(j(app.run("__captured")), ["Chrono Trigger 1", "Chrono Trigger 2"]);
  const kept = j(app.run("Object.values(__kept).map(r => [r.id === S.impQueue.id, r.albums.map(a => [a.label, a.files.map(f => f.name)])])"));
  assert.deepEqual(kept, [[true, [["Chrono Trigger", ["Chrono Trigger-1.spc", "Chrono Trigger-2.spc", "Chrono Trigger-3.spc", "Chrono Trigger-4.spc", "Chrono Trigger-5.spc"]]]]], "the picked files are kept, keyed to this import, before a song comes in");
  assert.deepEqual(j(app.run("[S.jobs[0].src === S.impQueue.id, S.jobs[0].album]")), [true, 0], "the album's job says which kept import and which album it is");
  // the app goes to the background, then iOS ends it
  app.run("impCheckpoint(); __relaunch(); S.jobs[0].started = 1");
  assert.equal(app.run("S.jobs[0].state"), "interrupted");
  assert.deepEqual(j(app.run("S.jobs[0].items.map(x => x.st)")), ["done", "done", "interrupted", "queued", "queued"], "the background checkpoint left the mirror exact");
  assert.equal(app.run("playerStoppedImports().length"), 0, "no ⚠ note: it is about to carry on");
  // next launch
  app.run(`__cut = ["Chrono Trigger", 3]; __run2 = impResumeBoot(__openAlbum)`);
  await flush();
  assert.deepEqual(j(app.run("__opened.map(o => o[1].length)")), [5, 5], "opened again from the kept files");
  app.run("impPlayerPaint()");
  assert.equal(app.el("impptitle").textContent, "Resuming Chrono Trigger import — 3 of 5");
  assert.deepEqual(j(app.run("S.impQueue.albums[0].job.items.map(x => x.st)")), ["done", "done", "running", "queued", "queued"], "the songs already in are listed done from the start");
  app.run("__gate()");
  assert.equal(await app.run("__run2"), true);
  assert.deepEqual(j(app.run("__captured")), ["Chrono Trigger 1", "Chrono Trigger 2", "Chrono Trigger 3", "Chrono Trigger 4", "Chrono Trigger 5"], "from the song that was cut off on; 1 and 2 not again");
  const job = j(app.run("S.impQueue.albums[0].job"));
  assert.equal(job.state, "done");
  assert.deepEqual(job.items.map(x => x.key), [1, 2, 3, 4, 5].map(n => "albums/snes/chrono-trigger/song-" + n + ".mid"), "one draft per song, none doubled");
  for (let n = 1; n <= 5; n++) assert.notEqual(app.run(`songLS.getItem(draftStoreKey("albums/snes/chrono-trigger/song-${n}.mid"))`), null, "song " + n + " is in the Library");
  assert.equal(app.run("Object.keys(__kept).length"), 0, "the finished import's kept copy is deleted");
  assert.equal(app.run(`songLS.getItem(IMP_SRC_ENDED)`), null);
  assert.equal(app.run("playerStoppedImports().length"), 0, "the resumed import retires the old job's note");
  assert.equal(app.el("impptitle").textContent, "Import finished");
});

test("player import resume: two games — the first came in before the app closed (its job long cleared), the second was cut off: only the second opens again, from its next song; a song whose draft he deleted since is captured again", async () => {
  const app = await resumeApp();
  app.run(`__cut = ["Beta Saga", 3]; __run1 = impQueueRun([__album("Alpha Quest", 2), __album("Beta Saga", 4)], __openAlbum)`);
  await flush();
  assert.deepEqual(j(app.run("__captured")), ["Alpha Quest 1", "Alpha Quest 2", "Beta Saga 1", "Beta Saga 2"]);
  app.run(`S.jobs = S.jobs.filter(x => x.album !== 0); jobsSave(true)`); // jobsAutoClear: a finished job leaves the list after 10 s
  app.run(`songLS.removeItem(draftStoreKey("albums/snes/beta-saga/song-1.mid"))`); // he deleted one of them meanwhile
  app.run("impCheckpoint(); __relaunch(); __opened = []");
  app.run(`__cut = null; __run2 = impResumeBoot(__openAlbum)`);
  assert.equal(await app.run("__run2"), true);
  assert.deepEqual(j(app.run("__opened.map(o => o[0])")), ["Beta Saga"], "the game already in is not opened again");
  assert.deepEqual(j(app.run("__captured.slice(4)")), ["Beta Saga 1", "Beta Saga 3", "Beta Saga 4"]);
  assert.deepEqual(j(app.run("S.impQueue.albums.map(a => [a.label, a.st, a.ok])")), [["Alpha Quest", "done", 2], ["Beta Saga", "done", 4]]);
  assert.equal(app.run("Object.keys(__kept).length"), 0);
});

test("player import resume: Stop import deletes the kept copy (the songs already in stay); the copy left by a closed app is gone once a new import starts", async () => {
  const app = await resumeApp();
  app.run(`__cut = ["Chrono Trigger", 2]; __run1 = impQueueRun([__album("Chrono Trigger", 4)], __openAlbum)`);
  await flush();
  assert.equal(app.run("Object.keys(__kept).length"), 1);
  app.run("S.impQueue.stop = true; jobCancel(S.impQueue.albums[0].job.id); __gate()");
  await app.run("__run1");
  assert.equal(app.run("S.impQueue.done"), true);
  assert.equal(app.run("Object.keys(__kept).length"), 0, "stopped: the kept copy goes");
  assert.notEqual(app.run(`songLS.getItem(draftStoreKey("albums/snes/chrono-trigger/song-1.mid"))`), null, "a song already in stays");
  assert.equal(await app.run("impResumeBoot(__openAlbum)"), false, "nothing to carry on");
  // a kept copy, then a new pick: one kept import at a time
  app.run(`__kept = {"imp-old": {id: "imp-old", started: 1, albums: []}}; __cut = null`);
  await app.run(`impQueueRun([__album("Alpha Quest", 1)], __openAlbum)`);
  assert.equal(app.run("Object.keys(__kept).length"), 0);
});

test("player import resume, song by song (#1402): the kept progress resumes at the song after the last one finished even when the jobs mirror lost them all; one progress write per song; no song doubled", async () => {
  const app = await resumeApp();
  app.run(`__cut = ["Chrono Trigger", 4]; __run1 = impQueueRun([__album("Chrono Trigger", 6)], __openAlbum)`);
  await flush();
  assert.deepEqual(j(app.run("__captured")), ["Chrono Trigger 1", "Chrono Trigger 2", "Chrono Trigger 3"]);
  assert.equal(app.run("__progWrites"), 6, "one write per song started (songs 1-4), none per tick; one before and one after the game's files are read (code review 5)");
  assert.deepEqual(j(app.run("Object.values(__prog)[0]")), {songs: {1: {st: "done", key: "albums/snes/chrono-trigger/song-1.mid"}, 2: {st: "done", key: "albums/snes/chrono-trigger/song-2.mid"}, 3: {st: "done", key: "albums/snes/chrono-trigger/song-3.mid"}}, run: {n: 4, hits: 1}, end: null, reads: 1, readOk: 1});
  app.run(`songLS.removeItem("ff1roll-jobs"); __relaunch()`); // the mirror is gone (a full localStorage, a kill inside its 250 ms)
  assert.equal(app.run("S.jobs.length"), 0);
  app.run(`__cut = null; __run2 = impResumeBoot(__openAlbum)`);
  assert.equal(await app.run("__run2"), true);
  assert.deepEqual(j(app.run("__captured.slice(3)")), ["Chrono Trigger 4", "Chrono Trigger 5", "Chrono Trigger 6"], "from song 4 on; 1-3 not again");
  const job = j(app.run("S.impQueue.albums[0].job"));
  assert.deepEqual(job.items.map(x => x.key), [1, 2, 3, 4, 5, 6].map(n => "albums/snes/chrono-trigger/song-" + n + ".mid"));
  const drafts = j(app.run(`songLS.keys().filter(k => k.includes("chrono-trigger"))`)).length;
  assert.equal(drafts, 6, "six songs, six drafts");
  assert.deepEqual(j(app.run("S.impQueue.albums.map(a => [a.st, a.ok])")), [["done", 6]]);
  assert.equal(app.run("Object.keys(__prog).length + Object.keys(__kept).length"), 0, "the progress goes with the kept copy");
});

const IMP = "skipped: the app closed twice while importing this song";
test("player import resume, crash-loop guard (#1402): a song the app died in is tried once more; in progress a second time it is skipped as failed, in plain words, and the import goes on", async () => {
  const app = await resumeApp();
  app.run(`__cut = ["Beta Saga", 2]; __run1 = impQueueRun([__album("Beta Saga", 4)], __openAlbum)`);
  await flush();
  app.run("impCheckpoint(); __relaunch(); __run2 = impResumeBoot(__openAlbum)"); // it dies in song 2 again
  await flush();
  assert.deepEqual(j(app.run("__captured")), ["Beta Saga 1"], "song 2 was tried again");
  assert.deepEqual(j(app.run("Object.values(__prog)[0].run")), {n: 2, hits: 2});
  app.run("impCheckpoint(); __relaunch(); __cut = null; __run3 = impResumeBoot(__openAlbum)");
  assert.equal(await app.run("__run3"), true);
  assert.deepEqual(j(app.run("__captured")), ["Beta Saga 1", "Beta Saga 3", "Beta Saga 4"], "song 2 skipped, the rest imported");
  assert.deepEqual(j(app.run("S.impQueue.albums[0].job.items.map(x => [x.st, x.msg])")), [["done", ""], ["failed", IMP], ["done", ""], ["done", ""]]);
  assert.deepEqual(j(app.run("S.impQueue.albums.map(a => [a.st, a.ok, a.bad])")), [["done", 3, ["Beta Saga 2: " + IMP]]]);
  assert.equal(app.run("impPlainSong(IMP_CRASH_MSG)"), "Skipped — the app closed twice while importing this song");
  assert.equal(app.run("playerStoppedImports().length"), 0);
});

// a game whose read never ends: the page dies while its files are read (a game too big for the device)
const readDies = `__readHang = null; __open0 = __openAlbum; __openAlbum = async a => { if (__readHang === a.label) { __opened.push([a.label, []]); await new Promise(() => {}); } return __open0(a); }`;
const findIn = (app, id) => app.run(`(function f(n) { if (n.id === ${JSON.stringify(id)}) return n; for (const c of n.children || []) { const r = f(c); if (r) return r; } return null; })(document.getElementById("playerbody"))`);
test("player import resume, crash-safe read (iCloud code review 5): a game the page died in while reading its files is never read again by itself — the app launches normally, the Library says it couldn't import with Retry and OK, at every launch until he chooses; Retry carries on; a second death holds it again", async () => {
  const app = await resumeApp();
  app.run(readDies);
  app.run(`__readHang = "Chrono Trigger"; __run1 = impQueueRun([__album("Alpha Quest", 2), __album("Chrono Trigger", 3)], __openAlbum)`);
  await flush();
  assert.deepEqual(j(app.run("__captured")), ["Alpha Quest 1", "Alpha Quest 2"], "the first game came in; the second is being read");
  for (let launch = 1; launch <= 2; launch++) { // the page dies; then the app is closed and opened again: the same both times
    app.run("impCheckpoint(); __relaunch(); __opened = []");
    assert.equal(await app.run("impResumeBoot(__openAlbum)"), false, "launch " + launch + ": not carried on by itself");
    assert.deepEqual(j(app.run("__opened")), [], "its files are not read again");
    assert.equal(app.run("S.impQueue"), null, "no import screen: the Library");
    assert.equal(app.run("S.impResumeCheck"), false);
    assert.equal(app.run("S.impHeld && S.impHeld.label"), "Chrono Trigger");
    assert.equal(app.run("Object.keys(__kept).length"), 1, "the kept files stay for Retry");
    app.run(`playerSheetOpen("library")`);
    assert.equal(findIn(app, "pheld").children[0].textContent, "⚠ Chrono Trigger couldn't import — the app closed while reading its files.");
    assert.equal(findIn(app, "pheldretry").textContent, "Retry");
    assert.equal(findIn(app, "pheldok").textContent, "OK");
    assert.equal(app.run("playerStoppedImports().length"), 0, "one line for it, not the 'import the same files again' note too");
  }
  // Retry, and it dies while reading again: held again at the next launch, never a loop
  findIn(app, "pheldretry").dispatchEvent({type: "click"});
  await flush();
  assert.deepEqual(j(app.run("__opened.map(o => o[0])")), ["Chrono Trigger"], "Retry reads it once, on screen; the game already in is not read again");
  assert.equal(app.run(`document.getElementById("importsheet").classList.contains("on")`), true, "Retry shows the import screen");
  app.run("impCheckpoint(); __relaunch(); __opened = []");
  assert.equal(await app.run("impResumeBoot(__openAlbum)"), false);
  assert.deepEqual(j(app.run("__opened")), []);
  assert.equal(app.run("S.impHeld && S.impHeld.label"), "Chrono Trigger");
  // Retry when it reads: it comes in, the line and the kept files go
  app.run(`__readHang = null; playerSheetOpen("library")`);
  findIn(app, "pheldretry").dispatchEvent({type: "click"});
  await flush();
  assert.deepEqual(j(app.run("__captured")), ["Alpha Quest 1", "Alpha Quest 2", "Chrono Trigger 1", "Chrono Trigger 2", "Chrono Trigger 3"]);
  assert.equal(app.run("S.impHeld"), null);
  assert.equal(app.run("Object.keys(__kept).length"), 0);
  // OK lets the kept files go (the songs already in stay)
  app.run(`__readHang = "Beta Saga"; __run3 = impQueueRun([__album("Beta Saga", 2)], __openAlbum)`);
  await flush();
  app.run("impCheckpoint(); __relaunch()");
  await app.run("impResumeBoot(__openAlbum)");
  app.run(`playerSheetOpen("library")`);
  findIn(app, "pheldok").dispatchEvent({type: "click"});
  await flush();
  assert.equal(app.run("S.impHeld"), null);
  assert.equal(app.run("Object.keys(__kept).length"), 0);
  assert.equal(findIn(app, "pheld"), null);
  assert.notEqual(app.run(`songLS.getItem(draftStoreKey("albums/snes/chrono-trigger/song-1.mid"))`), null);
});

test("player import resume, crash-safe read (iCloud code review 5): a game from iCloud the page died in while reading it is answered as not in, for the hand-over it was — its cloud row says it couldn't come in and a tap tries again; the kept record and the shell's copy go; the shell's send after the reload is not imported again", async () => {
  const app = await resumeApp();
  const id = "7".repeat(32);
  const sh = dlShell([]); sh.st.on = true; sh.st.state = "ready";
  const done = [];
  sh.Capacitor.Plugins.Import = {done: async a => { done.push(a.batch); }};
  app.context.window.Capacitor = sh.Capacitor;
  app.run(readDies);
  app.run(`__readHang = "Huge Cloud"; S.impCloudIn = {id: "${id}", batch: "b9-AA"}; __run1 = impQueueRun([__album("Huge Cloud", 2)], __openAlbum)`);
  await flush();
  assert.equal(app.run("Object.values(__kept)[0].cloud"), id);
  app.run("impCheckpoint(); __relaunch(); __opened = []");
  assert.equal(await app.run("impResumeBoot(__openAlbum)"), false, "not resumed");
  await flush();
  assert.deepEqual(j(app.run("__opened")), [], "not read again");
  assert.equal(app.run("S.impQueue"), null, "the app launches normally");
  assert.deepEqual(sh.answers, [{id, ok: false, batch: "b9-AA"}], "answered as not in: the shell marks it failed (a tap tries again)");
  assert.equal(app.run("Object.keys(__kept).length"), 0, "its kept record goes");
  assert.deepEqual(done, ["b9-AA"], "and the shell's copy");
  assert.equal(app.run("S.impHeld"), null, "its line is its cloud row, not the Library's note");
  assert.equal(await app.run(`impBatchHeld("b9-AA")`), true, "the shell's send after the reload is not imported again");
  assert.equal(await app.run(`impBatchHeld("b9-BB")`), false);
  assert.equal(app.run(`cloudRowLine({system: "snes", songs: 2, size: 1, state: "failed"}).doing`), "Couldn't bring it in — tap to try again");
});

test("player import resume, crash-safe listing: a folder pick the page died in while listing its games is listed again once by itself; dying there again holds it with Retry", async () => {
  const app = await resumeApp();
  app.run(`__relists = 0; __relist = async rec => { __relists++; S.impListTries && (__kept[rec.id].listTries = S.impListTries); return true; }`);
  app.run(`__kept = {"imp-f1": {id: "imp-f1", started: 1, albums: [], relist: {files: []}, batch: "b5-CC"}}`);
  assert.equal(await app.run("impResumeBoot(__openAlbum, __relist)"), true, "the first death while listing: listed again");
  assert.equal(app.run("__relists"), 1);
  app.run("__relaunch()");
  assert.equal(await app.run("impResumeBoot(__openAlbum, __relist)"), false, "listing died again: held");
  assert.equal(app.run("__relists"), 1);
  assert.equal(app.run("S.impHeld && S.impHeld.label"), "Your folder import");
  await app.run("impHeldRetry()");
  assert.equal(app.run("__relists"), 2, "Retry lists it again");
});

test("crash-safe resume, Fable review must-fixes 1-2: a game from iCloud waits while a pick is held (or boot is still looking), never replacing it; a new pick of his lets the held batch go for good", async () => {
  const app = await resumeApp();
  const sh = dlShell([]); sh.st.on = true; sh.st.state = "ready";
  const done = [];
  sh.Capacitor.Plugins.Import = {done: async a => { done.push(a.batch); }};
  app.context.window.Capacitor = sh.Capacitor;
  app.run(readDies);
  app.run(`__readHang = "Killer"; S.impBatchIn = "b3-KK"; __run1 = impQueueRun([__album("Killer", 1)], __openAlbum); S.impBatchIn = null`);
  await flush();
  app.run("impCheckpoint(); __relaunch(); __opened = []");
  await app.run("impResumeBoot(__openAlbum)");
  assert.equal(app.run("S.impHeld && S.impHeld.batch"), "b3-KK");
  app.run(`__readHang = null; S.impCloudIn = {id: "${"5".repeat(32)}", batch: "b3-CL"}; __runC = impQueueRun([__album("Cloud Later", 1)], __openAlbum)`);
  for (let i = 0; i < 10; i++) { app.tick(600); await flush(); }
  assert.deepEqual(j(app.run("__opened")), [], "the game from iCloud waits");
  assert.equal(app.run("S.impHeld && S.impHeld.label"), "Killer", "his choice is still there");
  assert.equal(app.run("Object.values(__kept)[0].albums[0].label"), "Killer", "and its kept files");
  app.run("impHeldDismiss()");
  for (let i = 0; i < 10; i++) { app.tick(600); await flush(); }
  await app.run("__runC");
  assert.deepEqual(j(app.run("__opened.map(o => o[0])")), ["Cloud Later"], "then it goes");
  assert.ok(done.includes("b3-KK"), "OK let the held batch go");
  assert.equal(await app.run(`impBatchHeld("b3-KK")`), true, "and a re-send of it is never imported");
  // a new pick replacing a held one: the held batch goes for good too
  app.run(`__readHang = "Killer2"; S.impBatchIn = "b3-K2"; __run2 = impQueueRun([__album("Killer2", 1)], __openAlbum); S.impBatchIn = null`);
  await flush();
  app.run("impCheckpoint(); __relaunch()");
  await app.run("impResumeBoot(__openAlbum)");
  assert.equal(app.run("S.impHeld && S.impHeld.batch"), "b3-K2");
  app.run(`__readHang = null; __run3 = impQueueRun([__album("Mine", 1)], __openAlbum)`);
  await app.run("__run3");
  assert.equal(app.run("S.impHeld"), null);
  assert.ok(done.includes("b3-K2"), "the replaced held batch is let go");
  assert.equal(await app.run(`impBatchHeld("b3-K2")`), true, "a re-send after a reload is not imported again");
});

test("crash-safe resume, Fable review must-fix 3: a shared batch that reaches the page a second time with nothing kept (the page died reading it before the import kept it) is let go and said, never read again", async () => {
  const app = await incomingApp();
  const done = [];
  app.context.__fetched = 0;
  app.context.fetch = async u => { if (/\/incoming\//.test(u)) app.context.__fetched++; return {ok: true, status: 200, blob: async () => new Blob([new Uint8Array([1, 2, 3])])}; };
  app.context.window.Capacitor = {isNativePlatform: () => true, Plugins: {Import: {ready: async () => {}, done: async a => { done.push(a.batch); }}, App: {addListener() {}, getLaunchUrl: async () => null}}};
  app.run(`localStorage.setItem(IMP_ARRIVED_KEY, JSON.stringify({"b2-XY": 1}))`); // its first arrival never ended: the page died
  app.context.__b = {batch: "b2-XY", files: [{name: "x.zip", path: "x.zip", url: "capacitor://localhost/_capacitor_file_/c/incoming/b2-XY/0/x.zip", size: 3}]};
  assert.equal(await drive(app, "nativeIncoming(__b)"), false);
  assert.equal(app.context.__fetched, 0, "not read again");
  assert.deepEqual(done, ["b2-XY"], "the shell lets it go");
  assert.equal(app.run(`localStorage.getItem(IMP_ARRIVED_KEY)`), null, "its count goes with it");
});

test("iCloud code review 6: the import's listing reads a VGM's tags only — its full parse (a register log many times the file's size) is made once, when the game opens", async () => {
  const app = await createApp({edition: "player"});
  const {makeTestVGM} = await import("../tools/vgm/make-test-vgm.mjs");
  app.context.__v = makeTestVGM();
  app.context.__VGM = {...(await import("../tools/vgm/vgm.mjs"))};
  app.run("chipModules.cache = Object.assign(chipModules.cache || {}, {vgm: __VGM})"); // the vm has no dynamic import()
  app.run(`__full = 0; __parse0 = CHIPS.vgm.parseAsync; CHIPS.vgm.parseAsync = M => async (b, n) => { __full++; return __parse0(M)(b, n); }`);
  const got = j(await drive(app, `importTagged([{name: "01 Test.vgm", bytes: __v}]).then(r => r.map(x => [x.kind, x.game, x.parsed && x.parsed.name]))`));
  assert.deepEqual(got, [["vgm", "Night Roll", "Night Roll test tune"]], "grouped by its game tag, listed by its track name");
  assert.equal(app.run("__full"), 0, "no full parse for the listing");
  app.run("CHIPS.vgm.parseAsync = __parse0");
});

test("iCloud code review 9: a game from iCloud cut off by a newer queue lets its kept record go (a resume would read a hand-over folder already let go)", async () => {
  const app = await resumeApp();
  const sh = dlShell([]); sh.st.on = true; sh.st.state = "ready";
  app.context.window.Capacitor = sh.Capacitor;
  app.run(`__go = null; __slowOpen = async a => { await new Promise(r => { __go = r; }); return __openAlbum(a); }`);
  app.run(`S.impCloudIn = {id: "${"6".repeat(32)}", batch: "b4-DD"}; __run1 = impQueueRun([__album("Cut Cloud", 1)], __slowOpen)`);
  await flush();
  const kid = app.run("S.impQueue.id");
  assert.ok(app.context.__kept[kid], "kept while it runs");
  app.run(`S.impQueue = {id: "imp-other", albums: [], done: false}; __go()`);
  await app.run("__run1");
  assert.equal(app.context.__kept[kid], undefined, "its kept record is gone");
});

test("player import resume (#1402): 'import the same files again' only when the kept files no longer read — not after a resumed game's job has cleared", async () => {
  const app = await resumeApp();
  app.run(`__cut = ["Chrono Trigger", 2]; __run1 = impQueueRun([__album("Chrono Trigger", 3)], __openAlbum)`);
  await flush();
  app.run("impCheckpoint(); __relaunch(); __cut = null");
  assert.equal(await app.run("impResumeBoot(__openAlbum)"), true);
  app.run(`S.jobs = S.jobs.filter(x => x.state !== "done"); jobsSave(true)`); // jobsAutoClear, 10 s later
  assert.equal(app.run("playerStoppedImports().length"), 0, "the old interrupted job left with the resume: no note to import again");
  // the same cut, but the kept zip File no longer reads at the next launch
  app.run(`__cut = ["Alpha Quest", 2]; __run1 = impQueueRun([__album("Alpha Quest", 3)], __openAlbum)`);
  await flush();
  app.run("impCheckpoint(); __relaunch(); __cut = null; __good = __openAlbum; __openAlbum = async () => { throw new Error(\"NotReadableError\"); }");
  const run = app.run("impResumeBoot(__openAlbum)");
  assert.equal(app.run("playerStoppedImports().length"), 0, "no note while it is still trying");
  assert.equal(await run, true);
  assert.deepEqual(j(app.run("S.impQueue.albums.map(a => [a.st, a.gone])")), [["failed", true]]);
  assert.equal(app.run("impPlainGame(S.impQueue.albums[0])"), "Its files can no longer be read — import the same files again to bring in the rest");
  assert.equal(app.run("playerStoppedImports().length"), 1, "now the Library asks for the files again");
  assert.match(app.run("playerStoppedLine(playerStoppedImports()[0])"), /Alpha Quest: the import stopped at 1 of 3 songs/);
});

test("Night Roll web import keeps no pick (#1402): no kept progress, the capture loop runs as before", async () => {
  const app = await createApp();
  app.run(`__w = 0; impProgPut = async () => { __w++; return true; }; S.impProg = null`);
  await app.run(`impProgStart(undefined, 0, 1)`);
  app.run(`impProgEnd(undefined, 0, 1, {st: "done", key: "k"}); impProgFinish(null, 0, {ok: 1, bad: []})`);
  assert.equal(app.run("__w"), 0);
  assert.equal(app.run("S.impProg"), null);
  assert.equal(app.run("impResumePlan(null, null, {trackList: [{n: 1}]}).size"), 0);
});

test("player import resume: the source — the kept copy is the pick's own bytes; the store is IndexedDB 'impsrc'; boot looks after jobsLoad; a hidden page writes the job mirror at once; the screen is kept awake natively too", () => {
  const cap = readFileSync(path.join(root, "src/import/capture.js"), "utf8"), st = readFileSync(path.join(root, "src/platform/storage.js"), "utf8"), hub = readFileSync(path.join(root, "src/import/hub.js"), "utf8");
  assert.match(st, /indexedDB\.open\("ff1roll", 7\)/);
  assert.match(st, /if \(!db\.objectStoreNames\.contains\("impsrc"\)\) db\.createObjectStore\("impsrc"\);/);
  assert.match(hub, /if \(PLAYER\) \{[^\n]*\n\s*S\.impResumeCheck = true;\n(\s*\/\/[^\n]*\n)?(\s*\/\/[^\n]*\n)?\s*setTimeout\(\(\) => kvOpen\(\)\.then\(\(\) => songLS\.absentIsGone\(\) \? impResumeBoot\(openChipAlbum, folderRelist\)/,"after the song store answers (docs/plans/2026-12-03-retro-stub-store.md §4.2)");
  assert.match(cap, /if \(document\.visibilityState === "hidden"\) impCheckpoint\(\);/);
  assert.match(cap, /nativeCall\("KeepAwake", "set", \{on: !!on\}\)/);
});

test("import: a minipsf stays with the psflib it names; two loose PS1 games each keep their own library", async () => {
  const app = await importApp();
  const a = await albumsOf(app, [
    {name: "g01.minipsf", bytes: psfFile({title: "One", game: "Gee", _lib: "gee.psflib"})},
    {name: "h01.minipsf", bytes: psfFile({title: "Uno", game: "Aitch", _lib: "aitch.psflib"})},
    {name: "gee.psflib", bytes: psfFile({})},
    {name: "g02.minipsf", bytes: psfFile({title: "Two", game: "Gee", _lib: "gee.psflib"})},
    {name: "aitch.psflib", bytes: psfFile({})},
  ]);
  assert.deepEqual(a.map(x => [x.label, x.files]), [["Gee", ["g01.minipsf", "g02.minipsf", "gee.psflib"]], ["Aitch", ["h01.minipsf", "aitch.psflib"]]]);
  assert.deepEqual(a.map(x => x.count), [2, 1], "a library is not a song");
  const one = await albumsOf(app, [{name: "x.psflib", bytes: psfFile({})}, {name: "x01.minipsf", bytes: psfFile({game: "Ex", _lib: "x.psflib"})}]);
  assert.deepEqual(one.map(x => x.files), [["x01.minipsf", "x.psflib"]], "picked lib-first, still one album");
});

test("import sheet: phone full-screen rules, compact rows, the album queue's markup, and the player hides the seconds knob", () => {
  const html = readFileSync(path.join(root, "index.html"), "utf8"), css = readFileSync(path.join(root, "css/app.css"), "utf8");
  for (const id of ["impqueue", "impbar", "impsecswrap"]) assert.match(html, new RegExp('id="' + id + '"'), id);
  assert.match(css, /body\[data-edition="player"\] #impsecswrap \{ display: none; \}/);
  assert.match(css, /@media \(max-width: 480px\), \(max-height: 500px\) \{\n\s*#importsheet \{ position: fixed !important;/, "same breakpoints as the player's phone layout");
  assert.match(css, /:is\(#implist, #impkeep\) \.row:not\(\.open\) \.st/, "a phone row's details fold under …");
  assert.match(css, /:is\(#implist, #impkeep\) \.row \{ flex: none; flex-wrap: wrap;/, "a phone row never shrinks: an open row's fold stays inside it, above the next row");
  assert.match(css, /#importsheet\.keeping #implist \{ display: none !important; \}/, "a held album takes the list's place");
  assert.match(css, /#impkeep \.rcap \{ display: none !important; \}/, "a held album's rows cannot re-capture into the next album's session");
  assert.match(readFileSync(path.join(root, "src/ui/wm.js"), "utf8"), /if \(row && !impPhone\(\)\)/, "no drag on a phone");
});

test("library sheet: full-screen on a phone — no grip, no drag, no stored spot, labelled Close", () => {
  const html = readFileSync(path.join(root, "index.html"), "utf8"), css = readFileSync(path.join(root, "css/app.css"), "utf8"), wm = readFileSync(path.join(root, "src/ui/wm.js"), "utf8");
  assert.match(html, /id="playerclose"[^>]*><span class="xi"[^>]*>✕<\/span><span class="xl">Close<\/span><span class="xp">Player<\/span>/, "a phone's says where it leads (to-do #2969)");
  assert.match(css, /@media \(max-width: 480px\), \(max-height: 500px\) \{\n\s*#playersheet\.on \{[^}]*\}\n\s*#playersheet > \.sheet \{ position: fixed !important; inset: 0;[^}]*env\(safe-area-inset-top\)/, "same breakpoints as the import sheet; safe-area padding");
  assert.match(css, /#playersheet \.sheetgrip \{ display: none; \}/, "no grip on a phone");
  assert.match(wm, /if \(playerSheetPhone\(t\)\) return null;/, "no drag on a phone");
  assert.match(wm, /if \(playerSheetPhone\(grip\)\) return;/, "no resize on a phone");
  assert.match(wm, /if \(playerSheetPhone\(box\)\) return;/, "no stored position applied on a phone");
});

test("import queue: a sheet closed mid-import stays closed when the next album opens; the queue still runs every album", async () => {
  const app = await importApp();
  // openAlbum stands in for openChipImport, which shows the sheet (classList.add("on")); album 1's "open" is where he taps Close
  app.run(`__opened = []; __openAlbum = async a => { __opened.push(a.label); const sh = document.getElementById("importsheet");
    if (__opened.length === 1) sh.classList.remove("on"); else sh.classList.add("on"); return false; }`);
  await app.run(`impQueueRun([{label: "One"}, {label: "Two"}, {label: "Three"}], __openAlbum)`);
  assert.deepEqual(j(app.run("__opened")), ["One", "Two", "Three"], "closing the sheet does not stop the queue");
  assert.equal(app.run(`document.getElementById("importsheet").classList.contains("on")`), false, "Close held through albums two and three");
  assert.equal(app.run("S.impQueue.done"), true);
  assert.equal(app.run(`impBrowsing()`), false, "a closed sheet is nobody browsing");
});

// ---- the Retro Player's import screen (Josh, 2026-11-29, after importing FF4 + FF5 on the device: taps felt
// wrong, ✕ did not say whether it stops the import, Open was no use, the messages were ours, "tap to read" could
// not be tapped). A fake album opener and a job the test steps by hand stand in for the capture; the queue, the
// paint and the buttons are the app's own.
const flush = async () => { for (let i = 0; i < 60; i++) await new Promise(r => setImmediate(r)); }; // enough turns for the fake IndexedDB (setImmediate per request) the Player runs on
const importScreen = async edition => {
  const app = await createApp(edition ? {edition} : {});
  app.run(`__ctl = []; __wake = {asked: 0, released: 0};
    navigator.wakeLock = {request: async kind => { __wake.asked++; __wake.kind = kind; return {release: async () => { __wake.released++; }}; }};
    __sess = titles => ({trackList: titles.map((t, i) => ({n: i + 1, title: t})), rows: [null, ...titles.map(t => ({name: {value: t}, st: {textContent: "—", title: ""}, el: {dataset: {st: "queued"}}}))]});
    __openAlbum = async a => { S.nsfSess = __sess(a.titles); document.getElementById("impslug").value = a.label; return true; };
    captureJobStart = ns => jobStart("capture", "t", ns.map(n => ({label: S.nsfSess.trackList[n - 1].title})), api => new Promise(res => { __ctl.push({api, res, sess: S.nsfSess}); }));
    __song = (c, i, st, text, msg, warn) => { const r = c.sess.rows[i + 1]; r.el.dataset.st = st; r.st.textContent = text; r.st.title = warn || ""; c.api.update(i, {st: st === "warn" ? "done" : st, pct: 1, msg: msg || ""}); };
    __end = c => { if (c.api.aborted) { c.api.job.items.forEach((it, i) => { if (it.st === "queued" || it.st === "running") c.api.update(i, {st: "cancelled"}); }); c.api.cancel(); } c.res(); };`);
  app.run(`__run = impQueueRun([{label: "Alpha Quest", count: 3, titles: ["Opening", "Field", "Battle"]}, {label: "Beta Saga", count: 2, titles: ["Title", "Village"]}], __openAlbum)`);
  await flush();
  return app;
};

// every word the screen shows, its nodes walked (the stub keeps a node's own text and its children apart)
const allText = (app, id) => app.run(`(() => { const out = []; const walk = el => { if (!el) return; if (el.textContent) out.push(el.textContent); for (const c of el.children || []) walk(c); }; walk(document.getElementById(${JSON.stringify(id)})); return out.join("\\n"); })()`);

test("player import screen: a card per game — header with its own bar and count, the importing game open, the waiting one folded to its header — a row per song with its own bar; one thin line and bar on top; no ✕ while it runs; no Details anywhere", async () => {
  const app = await importScreen("player");
  const ui = i => "S.impQueue.albums[" + i + "].ui";
  const song = (g, i) => ui(g) + ".rows[" + i + "]";
  assert.equal(app.run(`document.getElementById("importsheet").classList.contains("on")`), true);
  assert.equal(app.el("impptitle").textContent, "Album 1 of 2 · 0 of 5 songs", "one thin line for the whole pick");
  assert.equal(app.el("imppgame").style.display, "none", "while it runs the cards say which game");
  assert.equal(app.run(`document.getElementById("impplist").children.length`), 2, "one card per game");
  assert.equal(app.run(ui(0) + ".name.textContent"), "Alpha Quest");
  assert.equal(app.run(ui(0) + ".head.dataset.act"), "fold", "a game's header is the one thing in the list to tap");
  assert.equal(app.run(ui(0) + ".head.children[3]") === app.run(ui(0) + ".bar"), true, "the header carries the game's own bar");
  assert.equal(app.run(ui(0) + ".bar.children[0].style.width"), "0%");
  assert.equal(app.run(ui(0) + ".count.textContent"), "0 of 3");
  assert.equal(app.run(ui(0) + ".songs.style.display"), "", "the game being imported is open");
  assert.equal(app.run(ui(0) + ".head.getAttribute('aria-expanded')"), "true");
  assert.equal(app.run(ui(1) + ".count.textContent"), "Waiting · 2 songs");
  assert.equal(app.run(ui(1) + ".songs.style.display"), "none", "a waiting game is its header only");
  assert.equal(app.run(ui(1) + ".head.getAttribute('aria-expanded')"), "false");
  assert.deepEqual(j(app.run(`${ui(1)}.rows.map(r => [r.name.textContent, r.row.dataset.st, r.bar.children[0].style.width])`)), [["Title", "waiting", "0%"], ["Village", "waiting", "0%"]], "a game not opened yet has its songs already, waiting, for when it is opened");
  // every song of the game under its heading, each with its own bar; queued ones wait with an empty bar
  assert.equal(app.run(ui(0) + ".songs.children.length"), 3);
  assert.deepEqual(j(app.run(`[0, 1, 2].map(i => ${ui(0)}.rows[i].row.children[0].children[0].textContent)`)), ["Opening", "Field", "Battle"]);
  for (let i = 0; i < 3; i++) {
    assert.equal(app.run(song(0, i) + ".row.dataset.st"), "waiting");
    assert.equal(app.run(song(0, i) + ".mark.textContent"), "waiting");
    assert.equal(app.run(song(0, i) + ".bar.children[0].style.width"), "0%");
  }
  assert.equal(app.el("imppstop").style.display, "", "Stop import is there while it runs");
  assert.equal(app.el("imppdone").style.display, "none");
  assert.equal(app.run("impRunning()"), true);
  app.run("impSheetClose()");
  assert.equal(app.run(`document.getElementById("importsheet").classList.contains("on")`), true, "nothing closes the screen while a job runs");
  for (const id of ["playerbar", "playerdock", "trackrow", "playersheet"]) assert.equal(app.el(id).hasAttribute("inert"), true, id + " is inert behind the screen");
  assert.equal(app.run("__wake.asked"), 1, "the screen is kept awake");
  assert.equal(app.run("__wake.kind"), "screen");
  // the first song capturing: its own bar fills, the others stay empty
  const row0 = app.run(song(0, 0) + ".row"), bar0 = app.run(song(0, 0) + ".bar.children[0]");
  app.run(`__ctl[0].api.update(0, {st: "running", pct: 0.4})`);
  assert.equal(app.run(song(0, 0) + ".bar.children[0].style.width"), "0%", "a job change paints nothing by itself: the next frame does");
  app.tick(100);
  assert.equal(app.run(song(0, 0) + ".row.dataset.st"), "importing");
  assert.equal(app.run(song(0, 0) + ".mark.textContent"), "");
  assert.equal(app.run(song(0, 0) + ".bar.children[0].style.width"), "40%");
  assert.equal(app.run(song(0, 1) + ".bar.children[0].style.width"), "0%");
  // one saved (its capture warned — not shown), one that could not be read, one silent
  app.run(`__song(__ctl[0], 0, "warn", "✓ saved · 12.3s · 150bpm · tagged length · raw timing (tempo shifts) · 1 warning", "", "a held note was cut at the loop"); __song(__ctl[0], 1, "failed", "failed: bad data", "bad data"); __song(__ctl[0], 2, "silent", "silent — nothing to keep", "silent")`);
  app.tick(100);
  assert.equal(app.run(song(0, 0) + ".row") === row0, true, "a song's row is updated in place, never rebuilt under a finger");
  assert.equal(app.run(song(0, 0) + ".bar.children[0]") === bar0, true);
  assert.equal(app.run(song(0, 0) + ".mark.textContent"), "✓");
  assert.equal(app.run(song(0, 0) + ".bar.children[0].style.width"), "100%");
  assert.equal(app.run(song(0, 0) + ".err.style.display"), "none", "a warning is not a failure: nothing shown");
  assert.equal(app.run(song(0, 1) + ".mark.textContent"), "✗");
  assert.equal(app.run(song(0, 1) + ".err.textContent"), "Couldn't read this song");
  assert.equal(app.run(song(0, 1) + ".err.style.display"), "");
  assert.equal(app.run(song(0, 2) + ".err.textContent"), "This song is silent — skipped");
  assert.equal(app.run(ui(0) + ".count.textContent"), "3 of 3");
  assert.equal(app.run(ui(0) + ".bar.children[0].style.width"), "100%", "the game's bar: its songs so far");
  assert.equal(app.el("impptitle").textContent, "Album 1 of 2 · 3 of 5 songs");
  assert.equal(app.run(ui(0) + ".err.style.display"), "none", "the game's own line is for a game that could not be read at all");
  // none of the capture's words, anywhere on the screen; no Details, no Open, no re-capture
  assert.doesNotMatch(allText(app, "impplayer"), /bpm|tagged|raw timing|tempo|temperament|warning|hits|drum|kit|loop|Details|saved|⚠/i);
  assert.equal(app.run(`Object.keys(${ui(0)}).some(k => /^(det|detBody|prob|reasons)$/.test(k))`), false);
  assert.equal(app.run(`typeof impDetailLines`), "undefined", "the player has no Details to fill");
  assert.equal(app.run(`${ui(0)}.rows.every(r => r.row.children.length === 3)`), true, "a song row: its line (name + mark), its bar, its failure");
  const css = readFileSync(path.join(root, "css/app.css"), "utf8"), html = readFileSync(path.join(root, "index.html"), "utf8");
  assert.match(css, /body\[data-edition="player"\] #importsheet \.metpanel > :not\(#impplayer\) \{ display: none !important; \}/, "the editor's rows — ✕, the track list and its open / ↻ buttons, the status line — are not in the player");
  assert.match(css, /body\[data-edition="player"\] #importsheet \{ position: fixed !important; left: 0 !important; top: 0 !important; right: 0; bottom: 0;[^}]*z-index: 70;/, "the whole screen, over everything but a confirm");
  assert.match(css, /#impplayer \{ display: none; \}/, "the web and app editions never show it");
  assert.match(css, /#impplist \{[^}]*position: relative;/, "the list is its cards' offsetParent: the next game's card is scrolled into view against it");
  assert.match(css, /#impplist \.ipgsongs \{ position: relative;[^}]*max-height: var\(--ipwin, [^}]*overflow-y: auto;/, "a game's songs scroll in a window of their own, the rows' offsetParent");
  assert.doesNotMatch(css, /position: sticky; top: 0; z-index: 2/, "no sticky header: nothing scrolls under a header, so nothing shows through it");
  assert.doesNotMatch(css, /\.ipg\[data-st="importing"\] \{ box-shadow: inset/, "no gold stripe: the header's spinner and bar say which game is coming in");
  assert.match(css, /#imppbar \{ width: 100%; height: 4px;/, "the overall bar is a thin line");
  assert.doesNotMatch(css, /ipgdet|ipgprob/, "no Details, no problem button");
  for (const id of ["impplayer", "impptitle", "imppgame", "imppbar", "impplist", "imppstop", "imppdone"]) assert.match(html, new RegExp('id="' + id + '"'), id);
  assert.match(html, /<button id="imppstop"[^>]*>Stop import<\/button>/);
  assert.match(html, /<button id="imppdone"[^>]*>Done<\/button>\s*<button class="primary" id="imppplay"[^>]*>▶ Play<\/button>/, "▶ Play beside Done; Done is the primary only when there is nothing to play (impPlayerPaint)");
});

// Josh, iPad, 2026-11-29: "I'm trying to close the details window … most of my clicks don't work … every fifth or
// tenth click". The cause was not the screen: the Library he imported from stayed open behind it, and player.js
// rebuilt the whole Library (innerHTML, every game and song a new button) on EVERY job change — a hundred a song.
// The main thread was busy rebuilding a sheet nobody could see, and WebKit drops a tap whose page is changing
// visible, tappable content under it (it reads the tap as a hover). Now the Library waits for the import to end,
// and the import screen's own nodes stay put: one delegated listener, rows written in place.
test("player import screen: a tap in the list between progress paints lands every time; the Library behind it is not rebuilt while songs come in", async () => {
  const app = await createApp({edition: "player"});
  app.run(`playerSheetOpen("library")`); // where Import files… is: he picks from the Library
  const libFirst = app.run(`document.getElementById("playerbody").children[0]`);
  assert.ok(libFirst, "the Library drew");
  app.run(`__ctl = []; __rendered = 0;
    __sess = titles => ({trackList: titles.map((t, i) => ({n: i + 1, title: t})), rows: [null, ...titles.map(t => ({name: {value: t}, st: {textContent: "—", title: ""}, el: {dataset: {st: "queued"}}}))]});
    __openAlbum = async a => { S.nsfSess = __sess(a.titles); document.getElementById("impslug").value = a.label; return true; };
    captureJobStart = ns => jobStart("capture", "t", ns.map(n => ({label: S.nsfSess.trackList[n - 1].title})), api => new Promise(res => { __ctl.push({api, res}); }));
    __run = impQueueRun([{label: "Long Album", count: 90, titles: Array.from({length: 90}, (_, i) => "Song " + (i + 1))}], __openAlbum)`);
  await flush();
  const head = app.run(`S.impQueue.albums[0].ui.head`), list = app.run(`document.getElementById("impplist")`);
  assert.equal(app.run(`S.impQueue.albums[0].ui.rows.length`), 90, "every song of a long album has its row");
  let folded = false;
  for (let k = 0; k < 12; k++) {
    // progress between taps: a song's percent, a song finished, the frame's paint
    app.run(`__ctl[0].api.update(${k}, {st: "running", pct: 0.3}); __ctl[0].api.update(${k}, {pct: 0.7})`);
    app.tick(16);
    if (k % 2) { app.run(`__ctl[0].api.update(${k}, {st: "done", pct: 1})`); app.tick(100); }
    assert.equal(app.run(`S.impQueue.albums[0].ui.head`) === head, true, "the heading is the node that was there");
    assert.equal(app.run(`document.getElementById("impplist").children[0].children[0]`) === head, true, "and it is still in the list");
    // the tap: the finger's target is the card's header; the click reaches the list's one listener
    app.run(`document.getElementById("impplist").dispatchEvent({type: "click", target: S.impQueue.albums[0].ui.head})`);
    folded = !folded;
    assert.equal(app.run(`!impOpen(S.impQueue.albums[0])`), folded, "tap " + (k + 1) + " landed");
    assert.equal(app.run(`S.impQueue.albums[0].ui.songs.style.display`), folded ? "none" : "");
    assert.equal(app.run(`S.impQueue.albums[0].ui.head.getAttribute("aria-expanded")`), String(!folded));
  }
  assert.equal(app.run(`document.getElementById("impplist")`) === list, true);
  assert.equal(app.run(`document.getElementById("playerbody").children[0]`) === libFirst, true, "the Library behind the screen was not rebuilt while the import ran");
  // the import ends: Done lands in a Library drawn fresh, with the new songs
  app.run(`__ctl[0].api.job.items.forEach((it, i) => { if (it.st !== "done") __ctl[0].api.update(i, {st: "done", pct: 1}); }); __ctl[0].res()`);
  for (let i = 0; i < 6; i++) await new Promise(r => setImmediate(r));
  await app.run("__run");
  app.el("imppdone").click();
  assert.equal(app.run(`document.getElementById("playersheet").classList.contains("on")`), true);
  assert.equal(app.run(`document.getElementById("playerbody").children[0]`) === libFirst, false, "Done draws the Library again");
  assert.match(readFileSync(path.join(root, "src/player/player.js"), "utf8"), /jobsOnChange\(\(\) => \{ if \(S\.impQueue && !S\.impQueue\.done\) return;/, "the Library's job listener waits while the import screen covers it");
});

test("player import screen: the song being imported stays in view in its game's own window, until he scrolls that window away; scrolled back to it, it follows again; the page itself is not moved", async () => {
  const app = await importScreen("player");
  // the stub has no layout: give the game's window a height and each song row a place in it
  app.run(`(() => { const list = document.getElementById("impplist"); list.scrollTop = 0; const box = S.impQueue.albums[0].ui.songs; box.clientHeight = 200; box.scrollTop = 0;
    S.impQueue.albums[0].ui.rows.forEach((r, i) => { r.row.offsetTop = 40 + i * 300; r.row.offsetHeight = 40; }); })()`);
  const top = () => app.run(`S.impQueue.albums[0].ui.songs.scrollTop`);
  // scroll does not bubble: the list hears its windows' scrolls in the capture phase, the window as the target
  const scroll = () => app.run(`document.getElementById("impplist").dispatchEvent({type: "scroll", target: S.impQueue.albums[0].ui.songs})`);
  app.run(`__ctl[0].api.update(0, {st: "running", pct: 0.1})`);
  app.tick(100);
  assert.equal(top(), 0, "the first song is in view: nothing moves");
  app.run(`__song(__ctl[0], 0, "done", "✓ saved"); __ctl[0].api.update(1, {st: "running", pct: 0.1})`);
  app.tick(100);
  assert.equal(top(), 340 - Math.round(200 / 3), "the next song scrolls into view in the game's window");
  assert.equal(app.run(`document.getElementById("impplist").scrollTop`), 0, "the page is not scrolled for a song");
  scroll(); // the event our own scroll raises
  assert.equal(app.run("S.impQueue.albums[0].follow"), undefined, "our own scroll is not his");
  app.run(`document.getElementById("impplist").dispatchEvent({type: "scroll", target: document.getElementById("impplist")})`);
  assert.equal(app.run("S.impQueue.albums[0].follow"), undefined, "the cards scrolling is not the window scrolling");
  // he scrolls the window back to the top to look at the first song
  app.run(`S.impQueue.albums[0].ui.songs.scrollTop = 0`); scroll();
  assert.equal(app.run("S.impQueue.albums[0].follow"), false);
  app.run(`__song(__ctl[0], 1, "done", "✓ saved"); __ctl[0].api.update(2, {st: "running", pct: 0.1})`);
  app.tick(100);
  assert.equal(top(), 0, "scrolled away: the window stays where he left it");
  // he scrolls to the song being imported: it follows again from the next song
  app.run(`S.impQueue.albums[0].ui.songs.scrollTop = 600`); scroll();
  assert.equal(app.run("S.impQueue.albums[0].follow"), true);
  // folded and opened again by a tap on its header: it shows the song coming in
  app.run(`S.impQueue.albums[0].ui.songs.scrollTop = 0`); scroll();
  for (let k = 0; k < 2; k++) app.run(`document.getElementById("impplist").dispatchEvent({type: "click", target: S.impQueue.albums[0].ui.head})`);
  assert.equal(app.run("S.impQueue.albums[0].follow"), true);
  assert.equal(top(), 640 - Math.round(200 / 3));
});

test("player import screen: the songs' window fits every game's header beside the open one — ten rows at most, four at least", async () => {
  const app = await importScreen("player");
  const rows = (h, n) => app.run(`(() => { const q = {albums: Array.from({length: ${n}}, () => ({}))}, box = {clientHeight: ${h}, style: {setProperty(k, v) { box.set = [k, v]; }}}; impWindow(q, box); return [q.winRows, box.set]; })()`);
  assert.deepEqual(j(rows(900, 3)), [10, ["--ipwin", 10 * 39 + 4 + "px"]], "a tall screen: ten");
  assert.equal(j(rows(500, 3))[0], 7, "room for the other headers first");
  assert.equal(j(rows(300, 3))[0], 4, "a small phone: four, and the cards scroll");
  assert.equal(j(rows(0, 3))[0], null, "not on screen yet: nothing measured");
  assert.equal(app.run(`S.impQueue.winRows`), 10, "the screen's own list was measured");
  assert.equal(app.run(`document.getElementById("impplist").style.getPropertyValue("--ipwin")`), "394px");
});

// Josh, 2026-11-29, three albums at once: "the other two albums have like 65 songs and 82 songs but when I click
// their triangle to expand them none of the song names are there or progress bars … it already knows how many songs
// there are" — and "it would be better if it could somehow figure out the titles ahead of time".
test("player import screen: three games queued — the waiting ones list every song by name with an empty bar before their turn; a game known only by its count shows 'Song N', and its real names land in the same rows", async () => {
  const app = await createApp({edition: "player"});
  app.run(`__ctl = [];
    __sess = titles => ({trackList: titles.map((t, i) => ({n: i + 1, title: t})), rows: [null, ...titles.map(t => ({name: {value: t}, st: {textContent: "—", title: ""}, el: {dataset: {st: "queued"}}}))]});
    __openAlbum = async a => { S.nsfSess = __sess(a.real || a.titles); document.getElementById("impslug").value = a.label; return true; };
    captureJobStart = ns => jobStart("capture", "t", ns.map(n => ({label: S.nsfSess.trackList[n - 1].title})), api => new Promise(res => { __ctl.push({api, res}); }));
    __finish = c => { c.api.job.items.forEach((it, i) => c.api.update(i, {st: "done", pct: 1})); c.res(); };
    __run = impQueueRun([{label: "One", titles: ["A1", "A2"]},
      {label: "Two", count: 65, titles: Array.from({length: 65}, (_, i) => "Two " + (i + 1))},
      {label: "Three", count: 3, real: ["Prelude", "Town", "Boss"]}], __openAlbum)`);
  await flush();
  const ui = i => "S.impQueue.albums[" + i + "].ui";
  assert.equal(app.run("__ctl.length"), 1, "game one is importing; two and three wait");
  assert.equal(app.run(ui(1) + ".rows.length"), 65);
  assert.equal(app.run(ui(1) + ".songs.children.length"), 65, "every song of a waiting game is in the list");
  assert.equal(app.run(ui(1) + ".rows[64].name.textContent"), "Two 65");
  assert.equal(app.run(`${ui(1)}.rows.every(r => r.row.dataset.st === "waiting" && r.mark.textContent === "waiting" && r.bar.children[0].style.width === "0%")`), true, "each waiting, its bar empty");
  assert.equal(app.run(ui(1) + ".songs.style.display"), "none", "a waiting game shows its header only");
  assert.equal(app.run(ui(1) + ".count.textContent"), "Waiting · 65 songs");
  assert.deepEqual(j(app.run(`${ui(2)}.rows.map(r => r.name.textContent)`)), ["Song 1", "Song 2", "Song 3"], "only a count known: placeholders");
  assert.equal(app.el("impptitle").textContent, "Album 1 of 3 · 0 of 70 songs");
  // a tap on a waiting game's header opens its window, the same rows; a second folds it
  app.run(`document.getElementById("impplist").dispatchEvent({type: "click", target: ${ui(1)}.head})`);
  assert.equal(app.run(ui(1) + ".songs.style.display"), "", "tapped: its songs, waiting, in the window");
  assert.equal(app.run(ui(0) + ".songs.style.display"), "", "the importing game stays open beside it");
  const row0 = app.run(ui(2) + ".rows[0].row"), name0 = app.run(ui(2) + ".rows[0].name");
  for (let k = 0; k < 2; k++) app.run(`document.getElementById("impplist").dispatchEvent({type: "click", target: ${ui(2)}.head})`);
  assert.equal(app.run(ui(2) + ".songs.style.display"), "none");
  assert.equal(app.run(ui(2) + ".rows[0].row") === row0, true);
  // games one and two finish; three opens: the real names are written into the rows that were there
  app.run("__finish(__ctl[0])");
  await flush();
  app.tick(100);
  assert.equal(app.run(ui(0) + ".songs.style.display"), "none", "a finished game folds to its header");
  assert.equal(app.run(ui(0) + ".count.textContent"), "2 songs");
  assert.equal(app.run(ui(0) + ".mark.textContent"), "✓");
  assert.equal(app.run(ui(1) + ".songs.style.display"), "", "the next game opens as its turn comes");
  app.run("__finish(__ctl[1])");
  await flush();
  assert.equal(app.run(ui(1) + ".songs.style.display"), "none", "finished: folded, though he had opened it while it waited");
  assert.equal(app.run(ui(1) + ".bar.children[0].style.width"), "100%");
  assert.equal(app.run("__ctl.length"), 3);
  app.run(`__ctl[2].api.update(0, {st: "running", pct: 0.5})`);
  app.tick(100);
  assert.deepEqual(j(app.run(`${ui(2)}.rows.map(r => r.name.textContent)`)), ["Prelude", "Town", "Boss"]);
  assert.equal(app.run(ui(2) + ".rows[0].row") === row0, true, "the same row");
  assert.equal(app.run(ui(2) + ".rows[0].name") === name0, true, "the same name node, its text replaced");
  assert.equal(app.run(ui(2) + ".songs.children.length"), 3, "no row added");
  assert.equal(app.run(ui(2) + ".rows[0].bar.children[0].style.width"), "50%");
  assert.equal(app.run(ui(2) + ".rows[1].row.dataset.st"), "waiting");
  app.run("__finish(__ctl[2])");
  await flush();
  await app.run("__run");
  assert.equal(app.el("impptitle").textContent, "Import finished");
  assert.equal(app.el("imppgame").textContent, "70 songs in your Library");
});

test("player import screen: the capture lists more or fewer songs than the queue guessed — a row is added for a new one, a guessed one with no song is hidden", async () => {
  const app = await createApp({edition: "player"});
  app.run(`__ctl = [];
    __sess = titles => ({trackList: titles.map((t, i) => ({n: i + 1, title: t})), rows: [null, ...titles.map(t => ({name: {value: t}, st: {textContent: "—", title: ""}, el: {dataset: {st: "queued"}}}))]});
    __openAlbum = async a => { S.nsfSess = __sess(a.real); document.getElementById("impslug").value = a.label; return true; };
    captureJobStart = ns => jobStart("capture", "t", ns.map(n => ({label: S.nsfSess.trackList[n - 1].title})), api => new Promise(res => { __ctl.push({api, res}); }));
    __run = impQueueRun([{label: "Few", count: 3, real: ["X", "Y"]}, {label: "More", titles: ["P"], real: ["P", "Q"]}], __openAlbum)`);
  await flush();
  app.tick(100);
  const ui = i => "S.impQueue.albums[" + i + "].ui";
  assert.equal(app.run(ui(0) + ".rows.length"), 2);
  assert.equal(app.run(ui(0) + ".songs.children[2].style.display"), "none");
  app.run(`__ctl[0].api.job.items.forEach((it, i) => __ctl[0].api.update(i, {st: "done", pct: 1})); __ctl[0].res()`);
  await flush();
  app.tick(100);
  assert.deepEqual(j(app.run(`${ui(1)}.rows.map(r => r.name.textContent)`)), ["P", "Q"]);
  assert.equal(app.run(ui(1) + ".songs.children.length"), 2);
});

test("import: every picked album carries its song titles at queue start — one-song files' tag titles, a playlist's titles, slot names otherwise — the names its own list gives once it opens", async () => {
  const app = await importApp();
  const enc = s => new TextEncoder().encode(s);
  app.context.__loose = [
    {name: "02 Field.spc", bytes: spcTagged("Alpha Quest", "Field"), zip: "aq.zip", dir: "Alpha Quest"},
    {name: "01 Opening.spc", bytes: spcTagged("Alpha Quest", "Opening"), zip: "aq.zip", dir: "Alpha Quest"},
    {name: "03 Battle Theme.spc", bytes: spcTagged("Alpha Quest", ""), zip: "aq.zip", dir: "Alpha Quest"},
    {name: "Delta.nsf", bytes: makeTestNSF(), zip: "delta.zip"},
    {name: "Delta.m3u", bytes: enc("Delta.nsf::NSF,1,Delta - Someone - Overture,0:01:00,,\n"), zip: "delta.zip"},
    {name: "Gamma Tune (NES).nsf", bytes: makeTestNSF()},
  ];
  const titles = j(await app.run("importTagged(__loose).then(importAlbums).then(as => { __albums = as; return as.map(a => a.titles); })"));
  assert.equal(titles.length, 3);
  assert.deepEqual(titles[0].slice(0, 2), ["Opening", "Field"], "the SPC's ID666 titles, in track order");
  assert.ok(titles[0][2], "an untagged song is named from its file");
  assert.deepEqual(titles[1], ["Overture"], "the playlist's title");
  assert.deepEqual(titles[2], ["track 1"], "no playlist: the slot, as the capture names it");
  for (let i = 0; i < 3; i++) {
    assert.equal(await app.run(`openChipAlbum(__albums[${i}])`), true);
    assert.deepEqual(j(app.run("S.nsfSess.trackList.map(impTrackLabel)")), titles[i], "album " + i + ": the queue's names are the open album's");
  }
  assert.equal(app.run("importAlbumTitles([{name: 'x.nsf', parsed: null}], false, [])"), null, "an unreadable album: no titles, the queue shows its count");
});

test("player import screen: Stop import asks first, then cancels what is left and keeps what is in; Done closes it and opens the Library", async () => {
  const app = await importScreen("player");
  app.store.set("ff1roll-draft-albums/snes/alpha-quest/opening.mid", "{}");
  app.run(`__song(__ctl[0], 0, "done", "✓ saved · 9.0s · 120bpm · loop")`);
  app.tick(100);
  app.el("imppstop").click();
  assert.equal(app.run(`document.getElementById("confirmsheet").classList.contains("on")`), true, "an in-app confirm, not a native one");
  assert.equal(app.el("cfTitle").textContent, "Stop importing?");
  assert.equal(app.el("cfBody").textContent, "Songs already imported stay in your Library.");
  assert.equal(app.el("cfOk").textContent, "Stop import");
  app.el("cfCancel").onclick();
  await flush();
  assert.equal(app.run("__ctl[0].api.aborted"), false, "Keep importing: nothing is cancelled");
  assert.equal(app.run("impRunning()"), true);
  app.el("imppstop").click();
  app.el("cfOk").onclick();
  await flush();
  assert.equal(app.run("__ctl[0].api.aborted"), true, "the job's own abort");
  assert.equal(app.el("impptitle").textContent, "Stopping…");
  assert.equal(app.el("imppstop").disabled, true);
  app.run("__end(__ctl[0])");
  await flush();
  await app.run("__run");
  assert.equal(app.run("impRunning()"), false);
  assert.deepEqual(j(app.run("S.impQueue.albums.map(a => a.st)")), ["cancelled", "skipped"]);
  assert.equal(app.run("__ctl.length"), 1, "the second game never started");
  assert.equal(app.run("__ctl[0].api.job.items[0].st"), "done", "the song already in stays in");
  assert.equal(app.store.get("ff1roll-draft-albums/snes/alpha-quest/opening.mid"), "{}", "and its draft is not touched");
  assert.equal(app.el("impptitle").textContent, "Import stopped");
  assert.equal(app.el("imppgame").textContent, "1 song in your Library");
  assert.equal(app.run("S.impQueue.albums[0].ui.count.textContent"), "stopped at 1 of 3");
  assert.equal(app.run("S.impQueue.albums[1].ui.count.textContent"), "not imported");
  assert.equal(app.el("imppstop").style.display, "none");
  assert.equal(app.el("imppdone").style.display, "");
  assert.equal(app.run("__wake.released"), 1, "the screen may sleep again");
  app.el("imppdone").click();
  assert.equal(app.run(`document.getElementById("importsheet").classList.contains("on")`), false);
  assert.equal(app.run(`document.getElementById("playersheet").classList.contains("on")`), true, "Done lands in the Library");
  assert.equal(app.run("S.player.tab"), "library");
  for (const id of ["playerbar", "playerdock", "trackrow", "playersheet"]) assert.equal(app.el(id).hasAttribute("inert"), false, id);
});

test("player import screen: an import left to finish says so — every game ✓, the count in the Library, Done; a song or a game that cannot be read says so in plain words", async () => {
  const app = await importScreen("player");
  app.run(`for (let i = 0; i < 3; i++) __song(__ctl[0], i, "done", "✓ saved"); __end(__ctl[0])`);
  await flush();
  assert.equal(app.run("__ctl.length"), 2, "the next game starts by itself");
  app.tick(100);
  assert.equal(app.el("impptitle").textContent, "Album 2 of 2 · 3 of 5 songs");
  assert.equal(app.run("S.impQueue.albums[0].ui.mark.textContent"), "✓");
  assert.equal(app.run("S.impQueue.albums[0].ui.count.textContent"), "3 songs", "a finished game: name, ✓, its song count");
  assert.equal(app.run("S.impQueue.albums[0].ui.songs.style.display"), "none");
  app.run(`__song(__ctl[1], 0, "done", "✓ saved"); __song(__ctl[1], 1, "failed", "failed: x", "this song needs its library file beta.psflib — pick it together with the songs"); __end(__ctl[1])`);
  await flush();
  await app.run("__run");
  assert.equal(app.el("impptitle").textContent, "Import finished");
  assert.equal(app.el("imppgame").textContent, "4 songs in your Library · 1 couldn't be read");
  assert.equal(app.run("S.impQueue.albums[1].ui.rows[1].err.textContent"), "Missing its library file beta.psflib — pick it together with the songs", "the one cause he can fix, in plain words");
  assert.equal(app.run("S.impQueue.albums[1].ui.rows[1].mark.textContent"), "✗");
  assert.equal(app.run("S.impQueue.albums[1].ui.count.textContent"), "1 of 2 · 1 couldn't be read", "a game with a failure says so on its folded header");
  assert.equal(app.run("S.impQueue.albums[1].ui.songs.style.display"), "none");
  app.run(`document.getElementById("impplist").dispatchEvent({type: "click", target: S.impQueue.albums[1].ui.head})`);
  assert.equal(app.run("S.impQueue.albums[1].ui.songs.style.display"), "", "opened: the song that could not be read, with why");
  assert.equal(app.run("S.impQueue.albums[1].ui.rows[1].err.style.display"), "");
  assert.equal(app.el("imppgame").style.display, "");
  assert.equal(app.el("imppdone").style.display, "");
  assert.equal(app.el("imppstop").style.display, "none");
  assert.equal(app.run("__wake.released"), 1);
  // a game whose files cannot be opened at all
  app.run(`__run = impQueueRun([{label: "Gamma", count: 4}], async () => { throw new Error("not a music file"); })`);
  await app.run("__run");
  assert.equal(app.el("impptitle").textContent, "Nothing was imported");
  assert.equal(app.run("S.impQueue.albums[0].ui.err.textContent"), "This game couldn't be read", "plain words, not the reader's");
  assert.equal(app.run("S.impQueue.albums[0].ui.err.style.display"), "");
  assert.equal(app.run("S.impQueue.albums[0].ui.songs.style.display"), "none", "its waiting songs go: the game's line says why");
  assert.equal(app.run(`document.getElementById("impplist").children.length`), 1, "a new pick replaces the list");
});

test("web and app editions: the import panel is the editor's — no player screen is built, Close closes it mid-import, nothing is made inert, no wake lock; one picked album opens with no queue", async () => {
  for (const edition of [null, "app"]) {
    const app = await importScreen(edition);
    assert.equal(app.run("PLAYER"), false);
    app.run(`__song(__ctl[0], 0, "done", "✓ saved")`);
    app.tick(100);
    assert.equal(app.run(`document.getElementById("impplist").children.length`), 0);
    assert.equal(app.run("S.impQueue.albums[0].ui"), undefined);
    assert.equal(app.el("impptitle").textContent, "");
    assert.match(app.el("impsummary").textContent, /^Importing Alpha Quest · 2 of 3 · album 1 of 2$/);
    assert.equal(app.run(`document.getElementById("impqueue").children.length`), 2, "the editor's album list");
    assert.equal(app.el("playerbar").hasAttribute("inert"), false);
    assert.equal(app.run("__wake.asked"), 0);
    app.run("impSheetClose()");
    assert.equal(app.run(`document.getElementById("importsheet").classList.contains("on")`), false, "Close leaves the import running");
    assert.equal(app.run("__ctl[0].api.aborted"), false);
  }
  const src = readFileSync(path.join(root, "src/import/hub.js"), "utf8");
  assert.match(src, /if \(albums\.length > 1 \|\| PLAYER\) await impQueueRun\(albums\.concat\(cards\), openChipAlbum\);\n\s*else \{ S\.impQueue = null; await openChipAlbum\(albums\[0\]\); \}/, "only the player sends a lone album through the queue (its screen is the queue's)");
});

test("player: removing the album that holds the open song stops it and leaves nothing playing; removing another album only trims Up next (Josh, FF4/FF5)", async () => {
  const draft = t => JSON.stringify({capture: true, title: t, ppq: 96, timesig: [4, 4], tempos: [], tracks: []});
  const k4 = "albums/snes/ff4/track-01.mid", k5 = "albums/snes/ff5/track-01.mid", k6 = "albums/snes/ff5/track-02.mid";
  const mk = () => createApp({edition: "player", storage: {["ff1roll-draft-" + k4]: draft("Four"), ["ff1roll-draft-" + k5]: draft("Five"), ["ff1roll-draft-" + k6]: draft("Five b")}});
  // the open song's album goes: no run, no current song, nothing to resume, no jump
  let app = await mk();
  app.run(`S.currentPath = "${k4}"; S.albumRun = {album: "queue", list: [["Four", "${k4}"], ["Five", "${k5}"]], idx: 0, passes: 2, gen: 0}; S.player.pausedAt = 12`);
  app.run(`playerRemoveGame(playerGames().find(g => g.id === "loc:snes/ff4"))`);
  assert.equal(app.run("S.albumRun"), null);
  assert.ok(!app.run("S.currentPath"), "nothing is open");
  assert.equal(app.run("S.player.pausedAt"), 0);
  // a lone song (no run) that is open must stop too — it kept playing after its album was deleted
  app = await mk();
  app.run(`S.currentPath = "${k5}"; S.albumRun = null`);
  app.run(`playerRemoveGame(playerGames().find(g => g.id === "loc:snes/ff5"))`);
  assert.ok(!app.run("S.currentPath"));
  // another album: the open song stays, its tracks leave Up next
  app = await mk();
  app.run(`S.currentPath = "${k5}"; S.player.queueOrig = [["Four", "${k4}"], ["Five", "${k5}"], ["Five b", "${k6}"]]; S.albumRun = {album: "queue", list: [["Four", "${k4}"], ["Five", "${k5}"], ["Five b", "${k6}"]], idx: 1, passes: 2, gen: 0}`);
  app.run(`playerRemoveGame(playerGames().find(g => g.id === "loc:snes/ff4"))`);
  assert.equal(app.run("S.currentPath"), k5);
  assert.deepEqual(j(app.run("S.albumRun.list.map(s => s[1])")), [k5, k6]);
  assert.equal(app.run("S.albumRun.idx"), 0);
  assert.deepEqual(j(app.run("S.player.queueOrig.map(s => s[1])")), [k5, k6]);
});

test("player: no bridge status poll (no /v1/status request) in the player; the DAW still polls", async () => {
  const calls = {};
  for (const edition of ["web", "player"]) {
    const app = await createApp(edition === "web" ? {} : {edition});
    calls[edition] = 0;
    app.context.__count = () => { calls[edition]++; };
    app.run(`S.song = {ppq: 480, timesig: [4, 4], tempos: [{tick: 0, usq: 500000, sec: 0}], tracks: []};
      aiUrl = () => "http://localhost:8788"; S.askStatusNo = "";
      globalThis.fetch = async (u) => { if (!String(u).includes("/v1/status")) return Promise.reject(new Error("no network in tests"));
        __count(); return {ok: false, status: 404, json: async () => ({})}; };`);
    await app.run("askStatusPoll()");
  }
  assert.equal(calls.web, 1, "the DAW asks its bridge");
  assert.equal(calls.player, 0, "the player never does");
});

test("player: ⏮ restarts the song past its first 3 s and goes to the previous song inside them — the button and the lock screen alike (Josh: it always went back a song)", async () => {
  const app = await createApp({edition: "player"});
  const list = [["A", "albums/x/a.mid"], ["B", "albums/x/b.mid"]];
  app.run(`S.calls = []; albumPrevImpl = () => S.calls.push("prev"); albumPrev = () => S.calls.push("prev");
    play = async (at, o) => { S.calls.push("play " + at); }; stop = () => { S.calls.push("stop"); S.playing = false; };
    S.song = {ppq: 480, tempos: [{tick: 0, usq: 500000, sec: 0}], timesig: [4, 4], tracks: []}; S.songEndTick = 480 * 200;
    S.currentPath = "albums/x/b.mid"; S.albumRun = {album: "queue", list: ${JSON.stringify(list)}, idx: 1, passes: 2, gen: 0};
    ensureAudio();`);
  // playing, 10 s in: restart
  app.run(`S.playing = true; S.playOffset = 4; S.playT0 = S.audio.currentTime - 6; S.calls = []; playerPrev()`);
  await new Promise(r => setTimeout(r, 0));
  assert.deepEqual(j(app.run("S.calls")), ["stop", "play 0"]);
  assert.equal(app.run("S.albumRun.idx"), 1, "the same song");
  // playing, 2 s in: the previous song
  app.run(`S.playing = true; S.playOffset = 0; S.playT0 = S.audio.currentTime - 2; S.calls = []; playerPrev()`);
  assert.deepEqual(j(app.run("S.calls")), ["prev"]);
  // paused at 40 s: back to the start, still paused
  app.run(`S.playing = false; S.player.pausedAt = 40; S.calls = []; playerPrev()`);
  assert.deepEqual(j(app.run("S.calls")), []);
  assert.equal(app.run("S.player.pausedAt"), 0);
  // paused at 1 s: the previous song
  app.run(`S.player.pausedAt = 1; S.calls = []; playerPrev()`);
  assert.deepEqual(j(app.run("S.calls")), ["prev"]);
  // the lock screen's previous-track is the same handler
  const src = readFileSync(path.join(root, "src/player/player.js"), "utf8");
  assert.match(src, /prev: playerPrev/);
});

test("player: the scrubber — drag follows the finger with no seek, the release seeks once; a tap jumps; paused moves the resume spot; ←/→ 5 s; Ask seek (Josh: \"a circle on the head that I could grab and drag\")", async () => {
  const app = await createApp({edition: "player"});
  // 200 beats at 120 bpm = 100 s; the stub bar is 800 px wide from x 0
  app.run(`S.calls = []; play = async (at, o) => { S.calls.push("play " + at + (o && o.fromHere ? " here" : "")); }; stop = () => { S.calls.push("stop"); S.playing = false; };
    S.song = {ppq: 480, tempos: [{tick: 0, usq: 500000, sec: 0}], timesig: [4, 4], tracks: []}; S.songEndTick = 480 * 200;
    S.currentPath = "albums/x/a.mid"; ensureAudio();`);
  const ev = (type, x, id = 1) => app.dispatch("playerprog", {type, clientX: x, pointerId: id});
  // playing: the drag only moves the bar
  app.run(`S.playing = true; S.playOffset = 10; S.playT0 = S.audio.currentTime; S.calls = []`);
  ev("pointerdown", 400);
  assert.equal(app.run("S.player.scrub.sec"), 50);
  ev("pointermove", 600);
  assert.deepEqual(j(app.run("S.calls")), [], "no seek while the finger is down");
  assert.equal(app.el("pscrubpos").textContent, "1:15");
  assert.equal(app.el("pscrubrem").textContent, "−0:25");
  assert.equal(app.el("playerprog").getAttribute("aria-valuenow"), "75");
  assert.equal(app.el("playerprog").classList.contains("scrubbing"), true);
  ev("pointerup", 600);
  assert.deepEqual(j(app.run("S.calls")), ["stop", "play 75 here"], "one seek, on release");
  assert.equal(app.run("S.player.scrub"), null);
  // paused: a tap moves where ▶ resumes, nothing plays
  app.run(`S.playing = false; S.calls = []`);
  ev("pointerdown", 200); ev("pointerup", 200);
  assert.deepEqual(j(app.run("S.calls")), []);
  assert.equal(app.run("S.player.pausedAt"), 25);
  assert.equal(app.run("S.playCursor"), 480 * 50, "the cursor shows the spot");
  // a cancelled touch leaves it
  ev("pointerdown", 700); ev("pointercancel", 700);
  assert.equal(app.run("S.player.pausedAt"), 25);
  assert.equal(app.run("S.playCursor"), 480 * 50);
  // an iPad keyboard
  app.dispatch("playerprog", {type: "keydown", key: "ArrowRight"});
  assert.equal(app.run("S.player.pausedAt"), 30);
  app.dispatch("playerprog", {type: "keydown", key: "ArrowLeft"}); app.dispatch("playerprog", {type: "keydown", key: "ArrowLeft"});
  assert.equal(app.run("S.player.pausedAt"), 20);
  // the very end stops short of ending the song
  ev("pointerdown", 800); ev("pointerup", 800);
  assert.ok(app.run("S.player.pausedAt") < 100);
  // Ask's seek: m:ss, seconds, a percent
  const r = await app.run(`runActions([{action: "seek", args: {at: "1:30"}}], false)`);
  assert.deepEqual(j(r.lines), ["at 1:30 of 1:40"]);
  await app.run(`runActions([{action: "seek", args: {at: "50%"}}], false)`);
  assert.equal(app.run("S.player.pausedAt"), 50);
  const bad = await app.run(`runActions([{action: "seek", args: {at: "soon"}}], false)`);
  assert.ok(bad.failed, "a time it can't read is refused");
});

test("player: a new song's bar starts at its top and only moves forward — the last song's paused spot never shows on it (Josh, iPhone, 2026-12-03, Graveyard/Ambush: \"goes pretty far to the right and then bounces back, and then the song starts\")", async () => {
  const app = await createApp({edition: "player", intervals: true}); // the player's 500 ms poll runs, as on the device
  const A = "albums/originals/x/long.mid", B = "albums/originals/x/short.mid";
  const now = () => app.run("String(S.player.shown && S.player.shown.sec)");
  const bar = () => app.el("playerprog");
  // A is 100 s, paused at 1:30
  app.run(`S.song = {ppq: 480, tempos: [{tick: 0, usq: 500000, sec: 0}], timesig: [4, 4], tracks: []}; S.songEndTick = 480 * 200;
    S.currentPath = "${A}"; S.songKey = "${A}"; S.playing = false; ensureAudio();`);
  app.tick(600); // the poll has seen A
  app.run("S.player.pausedAt = 90");
  app.tick(600);
  assert.equal(bar().getAttribute("aria-valuenow"), "90", "paused A shows its spot");
  // the tap on B: the album names it first, the load opens a 30 s song (a long load on the phone: the poll ticks meanwhile)
  bar().classList.remove("snap");
  app.run(`S.currentPath = "${B}"`);
  const seen = [];
  for (let ms = 0; ms < 1500; ms += 100) {
    if (ms === 0) app.run(`S.song = {ppq: 480, tempos: [{tick: 0, usq: 500000, sec: 0}], timesig: [4, 4], tracks: []}; S.songEndTick = 480 * 60; S.songKey = "${B}"`);
    app.tick(100);
    seen.push(Number(bar().getAttribute("aria-valuenow")));
  }
  // until the poll redraws it the bar still shows A's 1:30; from the first redraw on, B's top. It read A's 1:30
  // against B's 30 s length (the right end, "30") for a poll before it went back
  const first0 = seen.indexOf(0);
  assert.ok(first0 >= 0 && first0 <= 5, "redrawn within a poll: " + seen);
  assert.deepEqual(seen.slice(0, first0).filter(s => s !== 90), [], "nothing but A's own spot before: " + seen);
  assert.deepEqual(seen.slice(first0).filter(s => s !== 0), [], "B's top after, never its right end: " + seen);
  assert.equal(bar().classList.contains("snap"), true, "the change to B snaps the thumb home — no half-second slide back");
  // the transport starts: playT0 a little ahead, the position clamps at 0 until the clock reaches it, then follows it
  app.run(`S.playing = true; S.playOffset = 0; S.playT0 = S.audio.currentTime + 0.08; S.loopSeg = {start: 0, end: 30}`);
  bar().classList.remove("snap");
  let last = 0;
  for (let f = 0; f < 120; f++) { // two seconds of 60 Hz frames
    app.tick(1000 / 60);
    const sec = app.run("playSec()"), audio = app.run("S.audio.currentTime - S.playT0");
    assert.ok(sec >= last - 1e-9, "monotonic: frame " + f + " went back from " + last + " to " + sec);
    assert.ok(sec <= Math.max(0, audio) + 1 / 60 + 1e-9, "never ahead of the audio clock: frame " + f);
    last = sec;
  }
  assert.ok(Number(now()) > 1.4 && Number(now()) <= 2, "the bar follows the song: " + now());
  assert.equal(bar().classList.contains("snap"), false, "forward steps slide; nothing snaps while the song plays on");
  // a song opened by loadSong drops the last song's spot at once (before its fetch), not at the next poll
  app.run(`S.playing = false; S.player.pausedAt = 12`);
  app.run(`loadSong("${A}").catch(() => {})`);
  assert.equal(app.run("S.player.pausedAt"), 0);
});

test("player: from a song tap the bar sits at 0 with zero motion until the audio clock starts, then only moves forward (Josh, 2026-12-03, after bbb989e5: \"only moves by a tiny bit now at the beginning\")", async () => {
  const app = await createApp({edition: "player", intervals: true});
  const A = "albums/originals/x/long.mid", B = "albums/originals/x/short.mid";
  const bar = () => app.el("playerprog");
  const drawn = () => JSON.parse(app.run("JSON.stringify(S.player.shown)"));
  // A plays, 40 s in: the bar shows it, its last step still sliding (css .5 s)
  app.run(`S.song = {ppq: 480, tempos: [{tick: 0, usq: 500000, sec: 0}], timesig: [4, 4], tracks: []}; S.songEndTick = 480 * 200;
    S.currentPath = "${A}"; S.songKey = "${A}"; ensureAudio(); S.playing = true; S.playOffset = 40; S.playT0 = S.audio.currentTime; S.loopSeg = {start: 0, end: 100}`);
  app.tick(600);
  assert.ok(drawn().key === A && drawn().sec >= 40, "A's spot drawn: " + JSON.stringify(drawn()));
  bar().classList.remove("snap");
  // the tap on B; its load never finishes in this test (a slow phone): nothing else may move the bar
  app.context.fetch = () => new Promise(() => {});
  app.run(`playerQueueStart([["A", "${A}"], ["B", "${B}"]], 1)`);
  // in the tap's own task, before any poll: drawn at B's top, snapped (the old slide is cut, not run on to its end)
  assert.deepEqual(drawn(), {key: B, sec: 0}, "the tap itself draws 0");
  assert.equal(bar().classList.contains("snap"), true, "the tap's draw snaps: A's slide does not run on");
  assert.equal(bar().getAttribute("aria-valuenow"), "0");
  // the voices load (1.2 s of frames): the drawn spot never leaves 0
  for (let f = 0; f < 72; f++) { app.tick(1000 / 60); assert.deepEqual(drawn(), {key: B, sec: 0}, "loading, frame " + f); }
  // the transport starts with its lead (playT0 just ahead): still 0 until the audio clock reaches playT0
  app.run(`S.song = {ppq: 480, tempos: [{tick: 0, usq: 500000, sec: 0}], timesig: [4, 4], tracks: []}; S.songEndTick = 480 * 60; S.songKey = "${B}";
    S.playing = true; S.playOffset = 0; S.playT0 = S.audio.currentTime + 0.4; S.loopSeg = {start: 0, end: 30}`);
  let moved = null, last = 0;
  for (let f = 0; f < 120; f++) {
    app.tick(1000 / 60);
    const d = drawn(), clock = app.run("S.audio.currentTime - S.playT0");
    assert.equal(d.key, B);
    if (clock <= 0) assert.equal(d.sec, 0, "before the audio clock starts, frame " + f + " drew " + d.sec);
    assert.ok(d.sec >= last, "only forward: frame " + f);
    assert.ok(d.sec <= Math.max(0, clock) + 1e-9, "never ahead of the audio clock: frame " + f);
    if (moved === null && d.sec > 0) moved = clock;
    last = d.sec;
  }
  assert.ok(moved !== null && moved > 0, "it moves once the audio runs: " + moved);
});

test("player: the scrubber is the dock's own progress bar (no second bar), in every layout, with a 44 px slider", () => {
  const html = readFileSync(path.join(root, "index.html"), "utf8");
  const css = readFileSync(path.join(root, "css/app.css"), "utf8");
  assert.match(html, /<div id="playerdock"><div id="playerscrub">[\s\S]*?<div id="playerprog" role="slider" tabindex="0"[^>]*><div id="pscrubtrack"><div id="playerprogfill"><\/div><div id="pscrubthumb"><\/div>/);
  assert.equal((html.match(/id="playerprog"/g) || []).length, 1);
  assert.doesNotMatch(css, /#playerbar::after/, "the hairline under the top bar is gone: the dock's bar is the one bar");
  assert.match(css, /#playerprog \{[^}]*height: 44px[^}]*touch-action: none/);
  assert.match(css, /#pscrubthumb \{[^}]*border-radius: 50%/);
});

test("player: the Up next / Tracks hint lines wrap (.meta is nowrap) — they ran off a phone's right edge", () => {
  const css = readFileSync(path.join(root, "css/app.css"), "utf8");
  assert.match(css, /#playerbody \.pstatus \{[^}]*white-space: normal/);
});

test("player: a zip handed over by another app (share sheet / Open in) imports like ＋ Import files… — an album per zip, zips shared together in one queue; a zip with no music says so (Retro 1.0 parsed it as a MIDI and failed)", async () => {
  const app = await importApp();
  const inbox = "file:///private/var/mobile/Containers/Data/Application/X/Documents/Inbox/";
  const files = new Map([
    [inbox + "Alpha%20Quest%20(SNES).zip", storedZip([["Alpha Quest (SNES)/01 Opening.spc", spcTagged("Alpha Quest", "Opening")], ["Alpha Quest (SNES)/02 Field.spc", spcTagged("Alpha Quest", "Field")]])],
    [inbox + "Beta%20Saga%20(SNES).zip", storedZip([["Beta Saga (SNES)/01 Title.spc", spcTagged("Beta Saga", "Title")]])],
    [inbox + "notes.zip", storedZip([["readme.txt", new TextEncoder().encode("not music")]])],
  ]);
  const calls = [];
  app.context.capOpen = {Filesystem: {
    async readFile({path: p}) { calls.push(["read", p]); return {data: Buffer.from(files.get(p)).toString("base64")}; },
    async deleteFile({path: p}) { calls.push(["delete", p]); },
  }};
  app.run(`window.Capacitor = {isNativePlatform: () => true, Plugins: {Filesystem: capOpen.Filesystem}};`);
  app.run("S.__queued = []; impQueueRun = async albums => { S.__queued.push(albums.map(a => ({kind: a.kind, label: a.label, count: a.count, files: a.files.map(f => f.name)}))); }");
  const opened = async expr => { // hand-overs gather for 400 ms (the fake clock), then import as one pick
    const p = app.run(expr);
    await new Promise(r => setImmediate(r));
    app.tick(400);
    return p;
  };
  // one zip: one album, never the MIDI path
  const [alpha, beta] = [...files.keys()];
  assert.equal(await opened(`nativeOpenUrl(${JSON.stringify(alpha)})`), true);
  let q = j(app.run("S.__queued"));
  assert.deepEqual(q.map(r => r.map(a => [a.kind, a.label, a.count])), [[["spc", "Alpha Quest", 2]]]);
  assert.ok(calls.some(c => c[0] === "delete" && c[1] === alpha), "the Inbox copy goes");
  // two zips shared together (iOS opens each URL in turn): one queue, an album each
  app.run("S.__queued = []");
  assert.deepEqual(j(await opened(`Promise.all([nativeOpenUrl(${JSON.stringify(alpha)}), nativeOpenUrl(${JSON.stringify(beta)})])`)), [true, true]);
  q = j(app.run("S.__queued"));
  assert.equal(q.length, 1, "one pick — a second queue would take the first over");
  assert.deepEqual(q[0].map(a => [a.label, a.count]), [["Alpha Quest", 2], ["Beta Saga", 1]]);
  // a zip with no music: a card that names it (tests/retro-review.test.mjs), nothing imported, no MIDI sheet
  app.run("S.__queued = []");
  assert.equal(await opened(`nativeOpenUrl(${JSON.stringify(inbox + "notes.zip")})`), true);
  assert.deepEqual(j(app.run("S.__queued")), [[{kind: null, label: "notes.zip", count: 0, files: []}]], "was: could not import notes.zip: not a MIDI file");
  assert.equal(app.run(`document.getElementById("midisheet").classList.contains("on")`), false);
  app.run("delete window.Capacitor");
});

test("Night Roll apps: all four with their App Store ids; the DAW is 'here' in web/app, the Retro Player in the player; About and the player's Help show the block", async () => {
  const web = await createApp();
  assert.deepEqual(j(web.run("NR_APPS.map(a => [a.id, a.storeId])")),
    [["night-roll", 6826748263], ["fretworks", 6826748497], ["tuner", 6826748599], ["retro-player", 6840432330]]);
  assert.equal(web.run("nrAppStoreURL(NR_APPS[1])"), "https://apps.apple.com/app/id6826748497");
  assert.equal(web.run("nrAppHere()"), "night-roll");
  assert.equal((await createApp({edition: "app"})).run("nrAppHere()"), "night-roll");
  const player = await createApp({edition: "player"});
  assert.equal(player.run("nrAppHere()"), "retro-player");
  for (const app of web.run("NR_APPS.map(a => nrAppIcon(a))")) assert.ok(existsSync(path.join(root, app)), app);
  const html = readFileSync(path.join(root, "index.html"), "utf8");
  assert.match(html, /<div id="aboutapps"><\/div>\s*<p id="aboutsite"/, "About holds the block above its Website line");
  const notes = readFileSync(path.join(root, "src/ui/notes.js"), "utf8");
  assert.match(notes, /nrAppsFill\(document\.getElementById\("aboutapps"\)\)/, "File ▾ About fills it");
  const pl = readFileSync(path.join(root, "src/player/player.js"), "utf8");
  assert.match(pl, /body\.appendChild\(nrAppsBlock\(null, true\)\)/, "the player's Help ends with it, website included");
  const css = readFileSync(path.join(root, "css/app.css"), "utf8");
  assert.match(css, /\.nrappicon \{[^}]*image-rendering: pixelated/, "pixel art is never smoothed");
});
test("import screen: a playlist that names fewer songs than its music file holds is noted on the game's card (\"22 songs in file · playlist lists 5\"), from the file's own count", async () => {
  const app = await createApp({edition: "player"});
  const enc = s => new TextEncoder().encode(s);
  app.context.__files = [{name: "game.nsf", parsed: {songs: 22}}];
  app.context.__m3u = [{name: "game.m3u", bytes: enc(["Title", "Field", "Town", "Battle", "Ending"].map((t, i) => "game.nsf::NSF," + (i + 1) + "," + t + ",1:00,,10").join("\n"))}];
  const titles = j(app.run("importAlbumTitles(__files, false, __m3u)"));
  assert.equal(titles.length, 5, "the playlist's five songs");
  assert.equal(app.run("importPlaylistNote(__files, false, __m3u, importAlbumTitles(__files, false, __m3u))"), "22 songs in file · playlist lists 5");
  assert.equal(app.run("importPlaylistNote(__files, false, [], importAlbumTitles(__files, false, []))"), "", "no playlist: every song comes in, no note");
  app.context.__all = [{name: "game.m3u", bytes: enc(Array.from({length: 22}, (_, i) => "game.nsf::NSF," + (i + 1) + ",Song " + (i + 1) + ",1:00,,10").join("\n"))}];
  assert.equal(app.run("importPlaylistNote(__files, false, __all, importAlbumTitles(__files, false, __all))"), "", "a playlist of every song: no note");
  assert.equal(app.run("importPlaylistNote([{name: 'a.spc', parsed: {}}], true, __m3u, ['A'])"), "", "a one-song-file set keeps its unlisted files: no note");
  app.context.__two = [{name: "a.gbs", parsed: {songs: 10}}, {name: "b.gbs", parsed: {songs: 12}}];
  assert.equal(app.run("importPlaylistNote(__two, false, __m3u, ['x', 'y'])"), "22 songs in files · playlist lists 2");
  const card = app.run(`impPlayerLine({label: "Game", count: 5, titles: ["a", "b", "c", "d", "e"], note: "22 songs in file · playlist lists 5", st: "waiting"}, 0)`);
  const note = card.children[1];
  assert.equal(note.className, "ipgnote");
  assert.equal(note.textContent, "22 songs in file · playlist lists 5");
  assert.notEqual(note.style.display, "none");
  const plain = app.run(`impPlayerLine({label: "Other", count: 3, titles: null, st: "waiting"}, 1)`);
  assert.equal(plain.children[1].style.display, "none", "no note: the line is hidden");
});

// ---- Retro plan 2026-12-02 (easy legal import): one incoming path, ▶ Play after an import, folders
const FREE = path.join(root, "tests/fixtures/free");
const freeBytes = rel => new Uint8Array(readFileSync(path.join(FREE, rel)));
const freeTree = dir => { // every file under tests/fixtures/free/<dir>, its path from <dir>'s parent ("starter-nes/Ted Kerr/Cave.nsf")
  const out = [], base = path.join(FREE, path.dirname(dir));
  const walk = d => { for (const n of readdirSync(d).sort()) { const p = path.join(d, n); if (statSync(p).isDirectory()) walk(p); else if (!n.startsWith(".")) out.push(path.relative(base, p)); } };
  walk(path.join(FREE, dir));
  return out;
};
const drive = async (app, expr) => { // run an expression to the end; yieldTask is a timer on the fake clock
  let over = false, val, err;
  app.run(expr).then(v => { val = v; over = true; }, e => { err = e; over = true; });
  for (let i = 0; i < 5000 && !over; i++) { await new Promise(r => setImmediate(r)); app.tick(1); }
  assert.ok(over, "settled: " + expr);
  if (err) throw err;
  return val;
};
const incomingApp = async () => {
  const app = await importApp();
  app.context.DecompressionStream = DecompressionStream; app.context.Response = Response; // the real fixtures are deflated
  // a pick's albums as the queue gets them: given whole, or fed one game at a time (a many-zip or folder pick)
  app.run(`S.__queued = []; impQueueRun = async (albums, open, resume, feed) => { const m = a => ({kind: a.kind, label: a.label, count: a.count, titles: a.titles});
    const got = albums.map(m); if (feed) { S.impQueue = {albums: []}; await feed(x => { got.push(m(x)); return true; }, () => {}); } if (got.length) S.__queued.push(got); }`);
  return app;
};

// the shell's file handler as the page sees it: a Range request is a 206 of those bytes, else the whole file
const shellFetch = (files, log) => async (url, o) => {
  log.push(url);
  const b = files.get(url);
  if (!b) return {ok: false, status: 404};
  const r = o && o.headers && o.headers.Range;
  const u = r ? (([a, e]) => b.slice(a, e + 1))(r.slice(6).split("-").map(Number)) : b;
  return {ok: true, status: r ? 206 : 200, arrayBuffer: async () => u.buffer.slice(u.byteOffset, u.byteOffset + u.byteLength), blob: async () => new Blob([u])};
};
test("hand-over (ImportPlugin): nr-incoming batches go the picker's way — one zip and three zips (read from the shell's copy by address), a failed fetch says so, the shell's copy is let go every time", async () => {
  const app = await incomingApp();
  const files = new Map([
    ["capacitor://localhost/_capacitor_file_/c/incoming/b1-A/0/starter-nes.zip", freeBytes("starter-nes.zip")],
    ["capacitor://localhost/_capacitor_file_/c/incoming/b2-B/0/Alpha.zip", storedZip([["Alpha/01.spc", spcTagged("Alpha Quest", "Opening")]])],
    ["capacitor://localhost/_capacitor_file_/c/incoming/b2-B/1/Beta.zip", storedZip([["Beta/01.spc", spcTagged("Beta Saga", "Title")]])],
    ["capacitor://localhost/_capacitor_file_/c/incoming/b2-B/2/Gamma.zip", storedZip([["Gamma/01.spc", spcTagged("Gamma Tune", "Theme")]])],
  ]);
  app.context.__fetched = []; app.context.__done = []; app.context.__ready = 0;
  app.context.fetch = shellFetch(files, app.context.__fetched);
  app.run(`window.Capacitor = {isNativePlatform: () => true, Plugins: {App: {addListener() {}, getLaunchUrl: async () => null}, Import: {ready: async () => { __ready++; }, done: async a => { __done.push(a.batch); }}}}`);
  app.run("nativeOpenHook()");
  assert.equal(app.context.__ready, 1, "the page says it listens once the hook is in");
  const [one, a, b, c] = [...files.keys()];
  const batch = (id, urls) => ({batch: id, files: urls.map(u => ({name: decodeURIComponent(u.split("/").pop()), path: decodeURIComponent(u.split("/").pop()), url: u, size: files.get(u).length}))});
  // one real zip (the free fixtures: CC0 + MIT) — through the window event, as the shell sends it
  app.context.__b = batch("b1-A", [one]);
  app.run(`window.dispatchEvent(Object.assign({type: "nr-incoming"}, __b))`);
  for (let i = 0; i < 5000 && !app.context.__done.length; i++) { await new Promise(r => setImmediate(r)); app.tick(1); }
  let q = j(app.run("S.__queued"));
  assert.equal(q.length, 1);
  assert.deepEqual(q[0].map(x => x.label).sort(), ["Spring OST", "Warlord's Realm", "starter-nes — Ted Kerr"]);
  assert.deepEqual(j(app.context.__done), ["b1-A"], "the batch folder goes once the import is over");
  // three zips shared together: one queue, an album each (the many-zip path reads them one at a time)
  app.run("S.__queued = []; __real = impQueueRun; impQueueRun = async (albums, open, resume, feed) => { const got = []; if (feed) await feed(x => { got.push(x.label); return true; }, () => {}); S.__queued.push(got); }");
  app.context.__b = batch("b2-B", [a, b, c]);
  assert.equal(await drive(app, "nativeIncoming(__b)"), true);
  assert.deepEqual(j(app.run("S.__queued")), [["Alpha Quest", "Beta Saga", "Gamma Tune"]], "one pick, three albums");
  assert.deepEqual(j(app.context.__done), ["b1-A", "b2-B"]);
  // a file the page cannot fetch: one line, nothing imported, the shell's copy still let go
  app.run("S.__queued = []");
  app.context.__b = {batch: "b3-C", files: [{name: "Gone.zip", path: "Gone.zip", url: "capacitor://localhost/_capacitor_file_/nope/Gone.zip", size: 1}]};
  assert.equal(await drive(app, "nativeIncoming(__b)"), false);
  assert.equal(app.run("S.infoFull"), "couldn't read Gone.zip");
  assert.deepEqual(j(app.run("S.__queued")), []);
  assert.deepEqual(j(app.context.__done), ["b1-A", "b2-B", "b3-C"], "failed or not, the batch folder goes");
  app.run("delete window.Capacitor");
});

// #1134: an import keeps ONE copy of the zips handed over (share sheet, Open in): the shell's, until the import is over.
// The kept record a resume reads holds each zip's address, never its bytes (it used to hold the same zips again in IndexedDB).
const oneCopyApp = async () => {
  const app = await importApp();
  app.context.DecompressionStream = DecompressionStream; app.context.Response = Response;
  const OLD = "capacitor://localhost/_capacitor_file_/var/OLD/Library/Caches/incoming", NEW = "capacitor://localhost/_capacitor_file_/var/NEW/Library/Caches/incoming";
  const zips = {"Alpha.zip": storedZip([["Alpha/01 Opening.spc", spcTagged("Alpha Quest", "Opening")], ["Alpha/02 Field.spc", spcTagged("Alpha Quest", "Field")]]),
    "Beta.zip": storedZip([["Beta/01 Title.spc", spcTagged("Beta Saga", "Title")]]),
    "Tunes.zip": storedZip([["Tunes/song.mid", new Uint8Array([0x4d, 0x54, 0x68, 0x64, 0, 0, 0, 6, 0, 0, 0, 1, 0, 96])]])};
  app.context.__reads = []; app.context.__done = []; app.context.__opened = [];
  app.context.fetch = async (url, o) => {
    const r = o && o.headers && o.headers.Range, name = String(url).split("/").pop(), b = (url.startsWith(OLD) || url.startsWith(NEW)) ? zips[name] : null;
    app.context.__reads.push({url, range: r || null});
    if (!b) return {ok: false, status: 404};
    const u = r ? (([a, e]) => b.slice(a, e + 1))(r.slice(6).split("-").map(Number)) : b;
    return {ok: true, status: r ? 206 : 200, arrayBuffer: async () => u.buffer.slice(u.byteOffset, u.byteOffset + u.byteLength), blob: async () => new Blob([u])};
  };
  app.run(`window.Capacitor = {isNativePlatform: () => true, Plugins: {App: {addListener() {}, getLaunchUrl: async () => null}, Import: {ready: async () => ({incoming: "${NEW}"}), done: async a => { __done.push(a.batch); }}}}`);
  app.run(`S.__recs = []; S.__store = null;
    impSrcPut = async rec => { S.__recs.push(rec); S.__store = rec; return true; };
    impSrcGet = async () => S.__store; impSrcDelete = async () => { S.__store = null; return true; }; impProgGet = async () => ({}); impProgPut = async () => true;
    openChipImport = async (kind, bytes, name, names, files) => { __opened.push({files: files.map(f => f.name), done: __done.length}); return null; };
    impQueuePaint = () => {}; impPlayerPaint = () => {}`);
  const batch = (id, names) => ({batch: id, files: names.map((n, i) => ({name: n, path: n, url: OLD + "/" + id + "/" + i + "/" + n, size: zips[n].length}))});
  return {app, zips, batch, OLD, NEW};
};

test("#1134 one copy per import: zips shared or opened in the Retro shell are kept by address, not copied into the kept record; the songs are read from the shell's copy in ranges, before it is let go; a reload resumes them from its new address", async () => {
  const {app, zips, batch, NEW} = await oneCopyApp();
  app.context.__b = batch("b7-AA", ["Alpha.zip", "Beta.zip"]);
  assert.equal(await drive(app, "nativeIncoming(__b)"), true);
  const rec = app.run("S.__recs[S.__recs.length - 1]");
  assert.equal(rec.batch, "b7-AA", "the kept record names the shell's batch, so a resume lets it go");
  assert.deepEqual(j(rec.albums.map(a => [a.label, a.zipFile.name, a.zipFile.nrRel, a.zipFile.size, a.files.length])).sort(),
    [["Alpha Quest", "Alpha.zip", "b7-AA/0/Alpha.zip", zips["Alpha.zip"].length, 0], ["Beta Saga", "Beta.zip", "b7-AA/1/Beta.zip", zips["Beta.zip"].length, 0]], "each game holds its zip's address");
  assert.ok(rec.albums.every(a => typeof a.zipFile.arrayBuffer !== "function" && !(a.zipFile instanceof app.context.Blob)), "no File, no Blob: no bytes of the zip in the kept record");
  const keptBytes = JSON.stringify(rec).length, zipBytes = zips["Alpha.zip"].length + zips["Beta.zip"].length;
  assert.ok(keptBytes < 2000 && keptBytes < zipBytes, "the kept record is the addresses only: " + keptBytes + " bytes for " + zipBytes + " bytes of zips");
  assert.deepEqual(j(app.context.__opened).map(o => o.files.sort()), [["01 Opening.spc", "02 Field.spc"], ["01 Title.spc"]], "every game's songs were read from the shell's copy");
  assert.ok(j(app.context.__opened).every(o => o.done === 0), "the shell's copy was still there for every game");
  assert.ok(app.context.__reads.filter(r => /\/incoming\//.test(r.url)).every(r => r.range), "the zips are read in ranges, never fetched whole as a Blob");
  assert.deepEqual(j(app.context.__done), ["b7-AA", "b7-AA"], "the copy goes once the import is over (the queue and the hand-over both say so)");
  // the page reloads mid-import: the shell sends the batch again; the kept record holds it, so it is not imported twice and its copy stays
  app.run("S.__store = S.__recs[S.__recs.length - 1]; S.impQueue = null; nativeOpenHook()");
  await drive(app, "S.impReadyP");
  app.context.__reads.length = 0; app.context.__done.length = 0; app.context.__opened.length = 0;
  assert.equal(await drive(app, "nativeIncoming(__b)"), true);
  assert.deepEqual(j(app.context.__reads.filter(r => /\/incoming\//.test(r.url))), [], "sent again: not read");
  assert.deepEqual(j(app.context.__done), [], "and the copy stays for the resume");
  // the resume reads both games again from the copy, at the container's new address, then lets it go
  assert.equal(await drive(app, "impResumeBoot(openChipAlbum)"), true);
  assert.equal(app.context.__opened.length, 2, "both games read again: nothing of the pick became unreadable");
  assert.ok(app.context.__reads.some(r => /\/incoming\//.test(r.url)) && app.context.__reads.filter(r => /\/incoming\//.test(r.url)).every(r => r.url.startsWith(NEW)), "from the shell's incoming folder as this page now sees it");
  assert.deepEqual(j(app.context.__done), ["b7-AA"], "the resumed import lets the shell's copy go");
  app.run("delete window.Capacitor");
});

test("#1134 one copy per import: one zip opened in the app goes the queue's way by address too; shared again it is 'already in' from its two ends (no whole read); a zip of no chip music still goes the picker's way as a Blob", async () => {
  const {app, zips, batch} = await oneCopyApp();
  app.context.__b = batch("b8-AA", ["Alpha.zip"]);
  assert.equal(await drive(app, "nativeIncoming(__b)"), true);
  const rec = app.run("S.__recs[S.__recs.length - 1]");
  assert.deepEqual(j(rec.albums.map(a => [a.zipFile.nrRel, a.files.length])), [["b8-AA/0/Alpha.zip", 0]], "one zip: kept by address");
  assert.equal(app.context.__opened.length, 1, "and its songs were read");
  assert.deepEqual(j(app.context.__done), ["b8-AA", "b8-AA"]);
  // re-import: the same zip again is known by the same key the picker's way gives it (its name, size and two ends)
  app.context.__zipBytes = zips["Alpha.zip"];
  const key = await drive(app, "impZipKey('Alpha.zip', __zipBytes)");
  app.run(`__known = ${JSON.stringify(key)}; impZipKnown = k => k === __known ? ["snes/alpha-quest"] : null; impNotesRefresh = async () => {}`);
  app.context.__reads.length = 0; app.context.__opened.length = 0; app.context.__done.length = 0;
  app.context.__b = batch("b8-BB", ["Alpha.zip"]);
  assert.equal(await drive(app, "nativeIncoming(__b)"), true);
  assert.equal(app.run("S.impQueue.albums[0].st"), "already", "already in, skipped");
  assert.equal(app.context.__opened.length, 0, "nothing imported twice");
  assert.ok(app.context.__reads.filter(r => /\/incoming\//.test(r.url)).every(r => r.range && (([a, e]) => e - a < 65558)(r.range.slice(6).split("-").map(Number))), "only its directory and two ends were read");
  assert.deepEqual(j(app.context.__done), ["b8-BB", "b8-BB"]);
  // a zip of only MIDI: the picker's way, fetched whole as before (its kept copy, if any, is the picker's)
  app.run("S.__loaded = null; openPickedFiles = async loaded => { S.__loaded = loaded.map(f => f.name); }");
  app.context.__b = batch("b8-CC", ["Tunes.zip"]);
  assert.equal(await drive(app, "nativeIncoming(__b)"), true);
  assert.deepEqual(j(app.run("S.__loaded")), ["Tunes.zip"]);
  assert.ok(app.context.__reads.some(r => r.url.endsWith("/b8-CC/0/Tunes.zip") && !r.range), "fetched whole, the old way");
  app.run("delete window.Capacitor");
});

test("hand-over: a shell with the Import plugin ignores file: URLs on appUrlOpen (they come again as nr-incoming); an older shell without it still imports through nativeOpenUrl", async () => {
  const app = await incomingApp();
  app.context.__listeners = {}; app.context.__opened = [];
  const shell = withImport => `window.Capacitor = {isNativePlatform: () => true, Plugins: {App: {addListener(n, f) { __listeners[n] = f; }, getLaunchUrl: async () => null}${withImport ? ", Import: {ready: async () => {}, done: async () => {}}" : ""}}}`;
  app.run("nativeOpenUrl = async url => { __opened.push(url); return true; }");
  app.run(shell(true)); app.run("nativeOpenHook()");
  app.run(`__listeners.appUrlOpen({url: "file:///private/var/mobile/X/Documents/Inbox/a.zip"})`);
  assert.deepEqual(j(app.context.__opened), [], "the plugin's batch carries that file; it must not import twice");
  app.run(shell(false)); app.run("nativeOpenHook()");
  app.run(`__listeners.appUrlOpen({url: "file:///private/var/mobile/X/Documents/Inbox/a.zip"})`);
  assert.deepEqual(j(app.context.__opened), ["file:///private/var/mobile/X/Documents/Inbox/a.zip"], "an older shell: the old path");
  app.run("delete window.Capacitor");
});

test("folders (＋ Folder…, a folder handed over): the folder Files makes by unpacking a set imports as the same albums, names, counts and order as the set's zip; five sets are five albums; junk and no music are said in one line", async () => {
  const app = await incomingApp();
  const asFiles = rels => rels.map(r => { const b = new Blob([readFileSync(path.join(FREE, "tree", r))]); return Object.assign(b, {name: path.basename(r), nrPath: r}); });
  // the zip, picked
  app.context.__zip = [Object.assign(new Blob([freeBytes("starter-nes.zip")]), {name: "starter-nes.zip"})];
  await drive(app, "openPickedFileList(__zip)");
  const byLabel = list => list.slice().sort((x, y) => x.label.localeCompare(y.label)); // the queue keeps the pick's file order: a zip's entry order vs the folder's name order
  const fromZip = byLabel(j(app.run("S.__queued"))[0]);
  assert.equal(fromZip.length, 3);
  // the same set unpacked into a folder
  app.run("S.__queued = []");
  app.context.__dir = asFiles(freeTree("tree/starter-nes"));
  assert.ok(app.context.__dir.length >= 7);
  await drive(app, "openPickedFileList(__dir)");
  const fromDir = byLabel(j(app.run("S.__queued"))[0]);
  assert.deepEqual(fromDir, fromZip, "same albums, labels, counts and song names in the same order");
  assert.deepEqual(j(app.run(`pickedFolderOf({nrPath: "starter-nes/Ted Kerr/Cave.nsf"})`)), {zip: "starter-nes", dir: "Ted Kerr"});
  assert.deepEqual(j(app.run(`pickedFolderOf({webkitRelativePath: "Sets/Spring OST/x.nsf"})`)), {zip: "Sets", dir: "Spring OST"}, "a browser's folder input names the same");
  assert.deepEqual(j(app.run(`pickedFolderOf({name: "x.nsf"})`)), {}, "a loose file has no folder");
  // a folder of five sets (one game each), with junk beside them
  app.run("S.__queued = []");
  const nsfs = ["BattleTheme.nsf", "Cave.nsf", "RPGBattleTheme-Min.nsf", "victory.nsf", "Warlord's Realm.nsf"];
  app.context.__five = [...nsfs.map((n, i) => Object.assign(new Blob([freeBytes("nsf/" + n)]), {name: n, nrPath: "Sets/Set " + (i + 1) + "/" + n})),
    Object.assign(new Blob(["cover"]), {name: "cover.jpg", nrPath: "Sets/Set 1/cover.jpg"}), Object.assign(new Blob(["x"]), {name: ".DS_Store", nrPath: "Sets/.DS_Store"})];
  await drive(app, "openPickedFileList(__five)");
  const five = j(app.run("S.__queued"))[0];
  assert.deepEqual(five.map(a => a.label), ["Battle", "Cave", "RPGBattleTheme", "VictoryLoop", "Warlord's Realm"]);
  // a folder with no music: one line, nothing imported
  app.run("S.__queued = []");
  app.context.__junk = [Object.assign(new Blob(["a"]), {name: "a.txt", nrPath: "Docs/a.txt"}), Object.assign(new Blob(["b"]), {name: "b.jpg", nrPath: "Docs/b.jpg"})];
  await drive(app, "openPickedFileList(__junk).catch(e => { S.__err = e.message; })");
  assert.deepEqual(j(app.run("S.__queued")), []);
  assert.equal(app.run("S.__err || null"), null, "no exception (was: not a MIDI file)");
  assert.equal(app.run("S.infoFull"), "nothing to import in that folder — no music files in it");
  assert.deepEqual(j(app.run("S.__queued")), []);
});

// ---- Import a folder, Retro slice (nr plans/2026-12-04-import-folder.md + its review, change 3): a game at a time
test("import a folder: one game per folder holding music, Disc folders and a library from above join their game, a zip is its own, other files only counted, the limits cut at a game's edge; the list holds every chip kind", async () => {
  const app = await importApp();
  const F = (p, size = 10) => ({name: p.split("/").pop(), nrPath: p, size});
  app.context.__pick = [F("Rips/One/01.spc"), F("Rips/One/02.spc"), F("Rips/Two/01.spc"), F("Rips/Two/Track 10.spc"), F("Rips/Two/Track 2.spc"),
    F("Rips/Long/Disc 1/a.minipsf"), F("Rips/Long/Disc 2/b.minipsf"), F("Rips/PS/x.psflib"), F("Rips/PS/Field/a.minipsf"), F("Rips/PS/Battle/b.minipsf"),
    F("Rips/Zips/c.zip"), F("Rips/One/cover.jpg"), F("Rips/One/info.txt"), F("Rips/.DS_Store"), F("Rips/__MACOSX/One/._01.spc"), F("Rips/dl/rip.7z"),
    F("Rips/Midi/song.mid"), F("Rips/One/NOEXT")];
  const fg = j(app.run("(() => { const g = folderGroups(__pick); return {...g, groups: g.groups.map(x => ({key: x.key, files: x.files.map(f => f.nrPath), zip: !!x.zipFile})), midis: g.midis.map(f => f.nrPath)}; })()"));
  assert.deepEqual(fg.groups.map(g => g.key), ["Rips/dl/rip.7z", "Rips/Long", "Rips/One", "Rips/PS/Battle", "Rips/PS/Field", "Rips/Two", "Rips/Zips/c.zip"]);
  const of = k => fg.groups.find(g => g.key === k).files;
  assert.deepEqual(of("Rips/Long"), ["Rips/Long/Disc 1/a.minipsf", "Rips/Long/Disc 2/b.minipsf"], "two discs, one game");
  assert.deepEqual(of("Rips/PS/Field"), ["Rips/PS/Field/a.minipsf", "Rips/PS/x.psflib"], "the library one folder up goes with each game under it");
  assert.deepEqual(of("Rips/PS/Battle"), ["Rips/PS/Battle/b.minipsf", "Rips/PS/x.psflib"]);
  assert.deepEqual(of("Rips/Two"), ["Rips/Two/01.spc", "Rips/Two/Track 2.spc", "Rips/Two/Track 10.spc"], "number order");
  assert.deepEqual(of("Rips/One"), ["Rips/One/01.spc", "Rips/One/02.spc", "Rips/One/NOEXT"], "a file with no extension is tried");
  assert.equal(fg.groups.find(g => g.key === "Rips/Zips/c.zip").zip, true);
  assert.equal(fg.groups.find(g => g.key === "Rips/dl/rip.7z").zip, true, "a .7z is a game of its own, as a zip is (retro-player#15)");
  assert.equal(fg.other, 2, "cover.jpg, info.txt counted; the system's files not");
  assert.equal(fg.archives, undefined, "no archive is left aside any more");
  assert.deepEqual(fg.midis, ["Rips/Midi/song.mid"]);
  assert.equal(fg.cut, false);
  // limits: 4 files allowed — the first game (2) and the second (3) would make 5: one game, never part of the next
  const cut = j(app.run("(() => { const g = folderGroups(__pick.filter(f => /\\/(One|Two)\\/\\d/.test(f.nrPath) || /Track/.test(f.nrPath)), {files: 4, bytes: 1e9}); return {keys: g.groups.map(x => x.key), cut: g.cut}; })()"));
  assert.deepEqual(cut, {keys: ["Rips/One"], cut: true});
  const heavy = j(app.run("(() => { const g = folderGroups([{name: 'a.vgm', nrPath: 'R/A/a.vgm', size: 3 * 2 ** 30}, {name: 'b.vgm', nrPath: 'R/B/b.vgm', size: 3 * 2 ** 30}], {files: 5000, bytes: 4 * 2 ** 30, part: 2 ** 40}); return {keys: g.groups.map(x => x.key), cut: g.cut}; })()"));
  assert.deepEqual(heavy, {keys: ["R/A"], cut: true}, "4 GB: the second 3 GB game is left out");
  const notes = j(app.run("folderNotes({other: 2, cut: true, groups: [1], midis: [1]}, {other: 3, stopped: true, failed: ['A/1.spc (couldn\\'t download)']})"));
  assert.deepEqual(notes, ["Stopped: the games copied before Stop were imported. Pick the folder again for the rest (games already in are skipped).",
    "This folder is very large: importing the first 5,000 files. Pick a smaller folder for the rest.", "couldn't copy A/1.spc (couldn't download)",
    "5 other files left alone", "MIDI files: pick them separately"]);
  // every chip kind's file type and its set libraries are on the list the Retro shell copies (app-player FolderPick.swift exts)
  const exts = j(app.run("FOLDER_IMPORT_EXTS")), kinds = j(app.run("Object.values(CHIPS).map(c => c.ext.slice(1))"));
  for (const e of kinds.concat(["zip", "7z", "rar", "rsn", "nsfe", "minipsf", "psflib", "psf2lib", "minipsf2", "usflib", "miniusf", "vgz", "m3u", "m3u8"])) assert.ok(exts.includes(e), e);
  assert.equal(new Set(exts).size, exts.length, "no repeats");
});

test("import a folder: the screen opens before anything is read, each game is read on its own (listed, let go, read again at its turn), a game already in is not read at all", async () => {
  const app = await incomingApp();
  app.context.__reads = [];
  const nsfs = ["BattleTheme.nsf", "Cave.nsf", "victory.nsf"];
  app.context.__mk = (bytes, p) => { const b = new Blob([bytes]); const ab = b.arrayBuffer.bind(b); return Object.assign(b, {name: p.split("/").pop(), nrPath: p, arrayBuffer: () => { app.context.__reads.push(p); return ab(); }}); };
  app.context.__bytes = nsfs.map(n => freeBytes("nsf/" + n));
  app.run("__pick = __bytes.map((b, i) => __mk(b, 'Sets/Game ' + (i + 1) + '/' + ['BattleTheme.nsf', 'Cave.nsf', 'victory.nsf'][i])).concat([__mk(new Uint8Array([1, 2]), 'Sets/Game 1/cover.jpg')])");
  app.run(`S.__steps = []; impQueueRun = async (albums, open, resume, feed) => { S.__opened = albums.length; S.impQueue = {albums: []};
    await feed(x => { S.__steps.push({label: x.label, reads: __reads.slice(), bytes: x.files.length, folder: !!x.folderFiles}); S.impQueue.albums.push(x); return true; }, () => {}); }`);
  await drive(app, "openPickedFileList(__pick)");
  const steps = j(app.run("S.__steps"));
  assert.equal(app.run("S.__opened"), 0, "the queue (the screen) opens with nothing read");
  assert.deepEqual(steps.map(x => x.reads.length), [1, 2, 3], "game n listed with only games 1..n read — never the whole pick first");
  assert.ok(steps.every(x => x.bytes === 0 && x.folder), "the queue holds the game's files, not their bytes");
  assert.ok(!j(app.context.__reads).includes("Sets/Game 1/cover.jpg"), "a picture is never read");
  assert.match(app.run("S.impQueue.folderNote"), /^1 other file left alone$/);
  // its turn: openChipAlbum reads that game's files again, and only those
  app.context.__reads.length = 0;
  app.run("openChipImport = async (kind, bytes, name) => { S.__open = name; return true; }");
  await drive(app, "openChipAlbum(S.impQueue.albums[1])");
  assert.deepEqual(j(app.context.__reads), ["Sets/Game 2/Cave.nsf"]);
  assert.equal(app.run("S.__open"), "Cave.nsf");
  // kept for resume: the game's files as picked (IndexedDB keeps a File on disk), its folder, its place
  const kept = j(app.run("(() => { const k = impSrcAlbum(S.impQueue.albums[1]); return {n: k.folderFiles.length, folder: k.folder, part: k.part}; })()"));
  assert.deepEqual(kept, {n: 1, folder: {key: "Sets/Game 2", multi: true}, part: 0});
  // a game imported whole before, unchanged, with its songs here: "already in", not read
  app.run(`impZipKnown = key => /^folder:game 3[|]/.test(key) ? ["albums/nes/victoryloop"] : null`);
  app.context.__reads.length = 0;
  await drive(app, "openPickedFileList(__pick)");
  const again = j(app.run("S.__steps")).slice(3);
  assert.deepEqual(again.map(x => x.label), ["Battle", "Cave", "Victoryloop"]);
  assert.ok(!j(app.context.__reads).some(p => p.startsWith("Sets/Game 3/")), "the game already in is not read");
});

test("import a folder from the Retro shell: its copy progress opens the screen with Stop, the batch is read from the shell's copy a game at a time, a stopped batch imports what came in and says so, the copy goes after", async () => {
  const app = await incomingApp();
  const files = new Map([["capacitor://localhost/_capacitor_file_/c/incoming/b9-F/0/BattleTheme.nsf", freeBytes("nsf/BattleTheme.nsf")],
    ["capacitor://localhost/_capacitor_file_/c/incoming/b9-F/1/Cave.nsf", freeBytes("nsf/Cave.nsf")]]);
  app.context.__fetched = []; app.context.__done = []; app.context.__cancel = [];
  app.context.fetch = async url => { if (/^capacitor:/.test(url)) app.context.__fetched.push(url); const b = files.get(url); return b ? {ok: true, status: 200, arrayBuffer: async () => b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength), blob: async () => new Blob([b])} : {ok: false, status: 404}; };
  app.run(`window.Capacitor = {isNativePlatform: () => true, Plugins: {App: {addListener() {}, getLaunchUrl: async () => null}, Import: {ready: async () => {}, done: async a => { __done.push(a.batch); }, cancelIncoming: async a => { __cancel.push(a.batch); }}}}`);
  app.run("nativeOpenHook(); impQueuePaint = () => {}; appConfirm = async () => true");
  app.run(`S.__steps = []; impQueueRun = async (albums, open, resume, feed) => { const q = S.impQueue = {albums: []};
    await feed(x => { S.__steps.push({label: x.label, fetched: __fetched.length}); q.albums.push(x); return true; }, () => {}); S.__q = q; }`);
  app.run(`window.dispatchEvent({type: "nr-incoming-progress", batch: "b9-F", phase: "listing", found: 2, name: "Sets"})`);
  for (let i = 0; i < 50; i++) { await new Promise(r => setImmediate(r)); app.tick(1); }
  assert.equal(app.run("S.impCopy.batch"), "b9-F", "the first event opens the screen");
  assert.equal(app.run("impCopyLine(S.impCopy)"), "Looking in Sets… 2 music files");
  app.run(`window.dispatchEvent({type: "nr-incoming-progress", batch: "b9-F", phase: "copying", game: 1, games: 3, copied: 1, of: 3, name: "Sets/Game 2/Cave.nsf"})`);
  assert.equal(app.run("impCopyLine(S.impCopy)"), "Copying game 2 of 3 · Game 2/Cave.nsf");
  assert.equal(app.run("S.impQueue.copy === S.impCopy"), true, "the screen shows the copy");
  // Stop: asked, then the shell is told; the copy's line says it finishes the game
  await drive(app, "impStopAsk()");
  assert.deepEqual(j(app.context.__cancel), ["b9-F"]);
  assert.equal(app.run("impCopyLine(S.impCopy)"), "Stopping after this game…");
  assert.equal(app.run("!!S.impQueue.stop"), false, "the import itself is not stopped: what came in imports");
  assert.deepEqual(j(app.context.__fetched), [], "nothing read while the shell copies");
  // the batch: two games copied of three, stopped
  const e = u => ({name: decodeURIComponent(u.split("/").pop()), path: "Sets/Game " + (u.includes("Battle") ? 1 : 2) + "/" + decodeURIComponent(u.split("/").pop()), url: u, size: files.get(u).length});
  app.context.__b = {type: "nr-incoming", batch: "b9-F", files: [...files.keys()].map(e), folder: true, other: 4, stopped: true};
  app.run(`window.dispatchEvent(__b)`);
  for (let i = 0; i < 5000 && !app.context.__done.length; i++) { await new Promise(r => setImmediate(r)); app.tick(1); }
  const steps = j(app.run("S.__steps"));
  assert.deepEqual(steps, [{label: "Battle", fetched: 1}, {label: "Cave", fetched: 2}], "a game at a time, from the shell's copy");
  assert.match(app.run("S.__q.folderNote"), /^Stopped: the games copied before Stop were imported\. .* · 4 other files left alone$/);
  assert.deepEqual(j(app.context.__done), ["b9-F"], "the shell's copy goes once the import is over");
  assert.equal(app.run("S.impCopy"), null);
  // a pick too big for the free space: one line, nothing imported
  app.context.__done.length = 0; app.run("S.__steps = []");
  app.context.__b = {batch: "b9-G", files: [], folder: true, space: 3 * 1048576 * 100};
  assert.equal(await drive(app, "nativeIncoming(__b)"), true);
  assert.match(app.run("S.infoFull"), /^Not enough free space for this folder: it needs about 300 MB free\./);
  assert.deepEqual(j(app.context.__done), ["b9-G"]);
  app.run("delete window.Capacitor");
});

test("import a folder: a real rip folder (copied out of music-downloads when it is on this machine) — two games, the notes left alone (its .7z is a game card of its own since retro-player#15)", async t => {
  const rips = process.env.NR_RIPS || path.join(process.env.HOME || "", "work/night-roll/music-downloads");
  const a = path.join(rips, "snes/axelay/x"), b = path.join(rips, "nes/1943");
  if (!existsSync(a) || !existsSync(b)) { t.skip("no rip folder on this machine"); return; }
  const app = await incomingApp();
  const pick = [];
  const walk = (dir, rel) => { for (const n of readdirSync(dir).sort()) { const p = path.join(dir, n); if (statSync(p).isDirectory()) walk(p, rel + "/" + n); else pick.push([rel + "/" + n, readFileSync(p)]); } };
  walk(a, "Downloads/Game A"); walk(b, "Downloads/Game B");
  app.context.__pick = pick.map(([p, bytes]) => Object.assign(new Blob([bytes]), {name: p.split("/").pop(), nrPath: p}));
  await drive(app, "openPickedFileList(__pick)");
  const q = j(app.run("S.__queued"))[0];
  assert.deepEqual(q.filter(x => x.kind).map(x => x.kind).sort(), ["nsf", "spc"], "one game per folder");
  const spc = q.find(x => x.kind === "spc");
  assert.equal(spc.titles.length, readdirSync(a).filter(n => /\.spc$/i.test(n)).length, "every song of the SPC set listed");
  assert.match(app.run("S.infoFull"), /other files? left alone/);
});

test("nsfTwins (For Claude #47): same name and song count, or same song count, title, load and init — never across folders, never on song count alone", async () => {
  const app = await importApp();
  app.context.__T = (a, b) => app.run(`nsfTwins(${JSON.stringify(a)}, ${JSON.stringify(b)})`);
  const h = (o = {}) => ({songs: 45, load: 0x8000, init: 0xA000, title: "metroid", ...o});
  const T = app.context.__T;
  assert.equal(T({name: "Metroid.nsf", head: h()}, {name: "Metroid.nsfe", head: h({title: "x"})}), true, "same name, same count");
  assert.equal(T({name: "Metroid.nsf", head: h({songs: 40})}, {name: "Metroid.nsfe", head: h()}), false, "same name, other count");
  assert.equal(T({name: "rip.nsf", head: h()}, {name: "Metroid.nsfe", head: h()}), true, "other name, same header");
  assert.equal(T({name: "rip.nsf", head: h({init: 0xA003})}, {name: "Metroid.nsfe", head: h()}), false, "other name, other init");
  assert.equal(T({name: "rip.nsf", head: h({title: "zelda"})}, {name: "Metroid.nsfe", head: h()}), false, "other name, other title");
  assert.equal(T({name: "rip.nsf", head: h({title: ""})}, {name: "Metroid.nsfe", head: h({title: ""})}), false, "no title: not enough");
  assert.equal(T({name: "Metroid.nsf", dir: "A", head: h()}, {name: "Metroid.nsfe", dir: "B", head: h()}), false, "other folder");
});

// For Claude #47: a game folder holding the .nsf and the .nsfe of one game imported as one album with every song twice
// ("90 songs in files · playlist lists 45"). The .nsfe (names, lengths) is kept, its twin left alone and said.
test("an .nsf and the .nsfe of the same game (real rips, read from music-downloads when on this machine): one album of the .nsfe's songs, the twin left alone and said — folder and multi-file pick; two different games never merge", async t => {
  const rips = process.env.NR_RIPS || path.join(process.env.HOME || "", "work/night-roll/music-downloads");
  const dir = path.join(rips, "nes/metroid/x"), other = path.join(rips, "nes/1943/x"), silius = path.join(rips, "nes/journey-to-silius/x");
  if (![dir, other, silius].every(existsSync)) { t.skip("no rip folder on this machine"); return; }
  const pair = d => { const ns = readdirSync(d); return {nsf: ns.find(n => /\.nsf$/i.test(n)), nsfe: ns.find(n => /\.nsfe$/i.test(n))}; };
  const m = pair(dir), base = m.nsfe.replace(/\.nsfe$/i, "");
  const app = await incomingApp();
  app.run(`impQueueRun = async (albums, open, resume, feed) => { const m = a => ({kind: a.kind, label: a.label, titles: a.titles, note: a.note || ""});
    const got = albums.map(m); if (feed) { S.impQueue = {albums: []}; await feed(x => { got.push(m(x)); return true; }, () => {}); } S.__queued.push(got); }`);
  const blob = (bytes, name, p) => Object.assign(new Blob([bytes]), p ? {name, nrPath: p} : {name});
  const pick = async files => { app.run("S.__queued = []"); app.context.__pick = files; await drive(app, "openPickedFileList(__pick)"); return j(app.run("S.__queued")).flat(); };
  const nsf = readFileSync(path.join(dir, m.nsf)), nsfe = readFileSync(path.join(dir, m.nsfe));
  const twinLine = new RegExp("left alone: " + base.replace(/[.*+?^${}()|[\]\\]/g, "\\$&") + "\\.nsf \\(same game as " + base.replace(/[.*+?^${}()|[\]\\]/g, "\\$&") + "\\.nsfe\\)");
  // a folder holding both
  let q = await pick([blob(nsf, m.nsf, "Downloads/Metroid/" + m.nsf), blob(nsfe, m.nsfe, "Downloads/Metroid/" + m.nsfe)]);
  assert.equal(q.length, 1, "one album");
  const solo = (await pick([blob(nsfe, m.nsfe, "Downloads/Metroid/" + m.nsfe)]))[0];
  assert.deepEqual(q[0].titles, solo.titles, "the .nsfe's songs, once each (as the .nsfe alone imports)");
  assert.doesNotMatch(q[0].note, /songs in files/, "no doubled count: " + q[0].note);
  assert.match(q[0].note, twinLine);
  // a multi-file pick of the same two (no folder)
  q = await pick([blob(nsf, m.nsf), blob(nsfe, m.nsfe)]);
  assert.equal(q.length, 1);
  assert.deepEqual(q[0].titles, solo.titles);
  assert.match(q[0].note, twinLine);
  // other names, same game: the header (song count, title, load, init) matches
  q = await pick([blob(nsf, "metroid-rip.nsf", "Downloads/M/metroid-rip.nsf"), blob(nsfe, m.nsfe, "Downloads/M/" + m.nsfe)]);
  assert.deepEqual(q[0].titles, solo.titles);
  assert.match(q[0].note, /left alone: metroid-rip\.nsf \(same game as /);
  // same name, the header's title differs (a Japanese title in one): same name and song count is enough
  const s = pair(silius);
  q = await pick([blob(readFileSync(path.join(silius, s.nsf)), s.nsf), blob(readFileSync(path.join(silius, s.nsfe)), s.nsfe)]);
  assert.equal(q.length, 1);
  assert.match(q[0].note, /left alone: .*\.nsf \(same game as /);
  // two different games, even named alike, never merge and nothing is left alone
  const o = pair(other);
  q = await pick([blob(readFileSync(path.join(other, o.nsf)), base + ".nsf", "Downloads/Mix/" + base + ".nsf"), blob(nsfe, m.nsfe, "Downloads/Mix/" + m.nsfe)]);
  assert.ok(q.every(a => !/left alone:/.test(a.note)), "different games: nothing left alone: " + JSON.stringify(q.map(a => a.note)));
  q = await pick([blob(readFileSync(path.join(other, o.nsf)), o.nsf), blob(nsfe, m.nsfe)]); // picked as files: an album per game
  assert.equal(q.length, 2, "two games, two albums: " + JSON.stringify(q.map(a => a.label)));
  assert.ok(q.every(a => !/left alone:/.test(a.note)));
});

// ---- Import a folder, code review of the Retro slice (nr plans/2026-12-04-import-folder.md "Code review: Retro slice")
test("import a folder, code review 1/3/4/6: the pick is kept before any game is read; sent again after a reload it is not imported twice; the resume lists the games again from the shell's copy at its new address, keeps the pick's lines and lets the copy go", async () => {
  const app = await importApp();
  const OLD = "capacitor://localhost/_capacitor_file_/var/OLD/Library/Caches/incoming", NEW = "capacitor://localhost/_capacitor_file_/var/NEW/Library/Caches/incoming";
  const names = ["BattleTheme.nsf", "Cave.nsf"], bytes = names.map(n => freeBytes("nsf/" + n));
  app.context.__done = []; app.context.__fetched = [];
  app.context.fetch = async url => { app.context.__fetched.push(url); const i = names.findIndex(n => url.endsWith("/" + n)); const ok = i >= 0 && (url.startsWith(OLD) || url.startsWith(NEW)); const b = ok ? bytes[i] : null;
    return b ? {ok: true, status: 200, arrayBuffer: async () => b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength), blob: async () => new Blob([b])} : {ok: false, status: 404}; };
  app.run(`window.Capacitor = {isNativePlatform: () => true, Plugins: {App: {addListener() {}, getLaunchUrl: async () => null}, Import: {ready: async () => ({incoming: "${NEW}"}), done: async a => { __done.push(a.batch); }}}}`);
  app.run(`S.__puts = []; S.__recs = []; S.__store = null;
    impSrcPut = async rec => { S.__puts.push({listed: S.impQueue ? S.impQueue.albums.length : -1, albums: rec.albums.length, relist: rec.relist ? rec.relist.files.map(x => x.p) : null, batch: rec.batch, note: rec.note || ""}); S.__recs.push(rec); S.__store = rec; return true; };
    impSrcGet = async () => S.__store; impSrcDelete = async () => { S.__store = null; return true; }; impProgGet = async () => ({}); impProgPut = async () => true;
    openChipImport = async () => null; impQueuePaint = () => {}; impPlayerPaint = () => {}`);
  const batch = {batch: "b5-AB", folder: true, other: 1, files: names.map((n, i) => ({name: n, path: "Sets/Game " + (i + 1) + "/" + n, url: OLD + "/b5-AB/" + i + "/" + n, size: bytes[i].length}))};
  app.context.__b = batch;
  assert.equal(await drive(app, "nativeIncoming(__b)"), true);
  const puts = j(app.run("S.__puts"));
  assert.deepEqual(puts[0], {listed: 0, albums: 0, relist: ["Sets/Game 1/BattleTheme.nsf", "Sets/Game 2/Cave.nsf"], batch: "b5-AB", note: ""}, "kept before the first game is listed");
  assert.equal(puts[1].albums, 2);
  assert.equal(puts[1].note, "1 other file left alone", "the pick's lines are kept with it");
  assert.deepEqual(j(app.context.__done), ["b5-AB", "b5-AB"], "the queue and the hand-over both let the copy go");
  // the page reloads while the games are listed: what was kept is the early record; the shell sends the batch again
  app.run("S.__store = S.__recs[0]; S.impQueue = null; S.__puts = []; nativeOpenHook()");
  await drive(app, "S.impReadyP");
  app.context.__fetched.length = 0; app.context.__done.length = 0;
  assert.equal(await drive(app, "nativeIncoming(__b)"), true);
  assert.deepEqual(j(app.context.__fetched), [], "sent again: not read, not imported twice");
  assert.deepEqual(j(app.context.__done), [], "and its copy stays for the resume");
  // the resume lists the games again, from the copy at the container's new address
  assert.equal(await drive(app, "impResumeBoot(openChipAlbum, folderRelist)"), true);
  assert.ok(app.context.__fetched.length >= 2 && app.context.__fetched.every(u => u.startsWith(NEW)), "rebuilt from the shell's incoming folder: " + app.context.__fetched[0]);
  assert.equal(j(app.run("S.__puts"))[0].listed, 0, "kept again before listing");
  assert.deepEqual(j(app.context.__done), ["b5-AB"], "the resumed import lets the shell's copy go");
  // the page reloads during the songs: the resume of the kept albums keeps the pick's lines and lets the copy go
  app.run("S.__store = S.__recs[1]; S.impQueue = null");
  app.context.__done.length = 0;
  assert.equal(await drive(app, "impResumeBoot(openChipAlbum, folderRelist)"), true);
  assert.equal(app.run("S.impQueue.folderNote"), "1 other file left alone", "the finished screen still says what was left alone");
  assert.deepEqual(j(app.context.__done), ["b5-AB"]);
  app.run("delete window.Capacitor");
});

test("import a folder, code review 2/15: a game over the cap comes in parts with its libraries in each, a file over it is left out and named, two discs with one library name are two games; a big zip is read in ranges, a piece at a time, never whole", async () => {
  const app = await incomingApp();
  const F = (p, size) => ({name: p.split("/").pop(), nrPath: p, size});
  app.context.__pick = [F("R/Flat/1.spc", 40), F("R/Flat/2.spc", 40), F("R/Flat/3.spc", 40), F("R/Flat/4.spc", 40), F("R/Flat/5.spc", 40), F("R/Flat/x.psflib", 20),
    F("R/Flat/huge.spc", 200), F("R/Fat/a.minipsf", 10), F("R/Fat/y.psflib", 150),
    F("R/Long/Disc 1/a.minipsf", 10), F("R/Long/Disc 1/z.psflib", 10), F("R/Long/Disc 2/b.minipsf", 10), F("R/Long/Disc 2/z.psflib", 10)];
  const fg = j(app.run("(() => { const g = folderGroups(__pick, {files: 5000, bytes: 1e12, part: 100}); return {groups: g.groups.map(x => ({key: x.key, suffix: x.suffix || '', files: x.files.map(f => f.nrPath.split('/').slice(-2).join('/'))})), big: g.big}; })()"));
  assert.deepEqual(fg.groups.filter(g => g.key === "R/Flat").map(g => [g.suffix, g.files]), [
    [" (part 1)", ["Flat/1.spc", "Flat/2.spc", "Flat/x.psflib"]], [" (part 2)", ["Flat/3.spc", "Flat/4.spc", "Flat/x.psflib"]], [" (part 3)", ["Flat/5.spc", "Flat/x.psflib"]]]);
  assert.deepEqual(fg.big.sort(), ["huge.spc", "y.psflib"], "a file over the cap, and a game whose library is, left out and named");
  assert.deepEqual(fg.groups.filter(g => g.key.startsWith("R/Long")).map(g => [g.key, g.suffix, g.files]), [
    ["R/Long/Disc 1", " — Disc 1", ["Disc 1/a.minipsf", "Disc 1/z.psflib"]], ["R/Long/Disc 2", " — Disc 2", ["Disc 2/b.minipsf", "Disc 2/z.psflib"]]], "each disc with its own library");
  assert.match(j(app.run("folderNotes({big: ['huge.spc'], groups: []}, {tooBig: ['b.vgm'], offline: true})")).join(" | "), /^Stopped: the files were not arriving \(no connection\?\)\..* \| left out, too big to read at once \(over 64 MB\): huge\.spc, b\.vgm$/);
  // a zip over the cap: its directory from the end, then one piece's entries at a time
  const spc = spcTagged("Alpha Quest", "Opening").length;
  app.run(`S.impPartBytes = ${spc * 3 + 100}`);
  const zip = storedZip(["Opening", "Field", "Town", "Battle", "Ending"].map((t, i) => ["Alpha/0" + (i + 1) + " " + t + ".spc", spcTagged("Alpha Quest", t)]));
  app.context.__zipBytes = zip; app.context.__reads = []; app.context.__whole = 0;
  app.run(`__zf = (() => { const b = new Blob([__zipBytes]); const sl = b.slice.bind(b); return Object.assign(b, {name: "Alpha.zip", arrayBuffer: async () => { __whole++; return __zipBytes.buffer; }, slice: (a, e) => { __reads.push(e - a); return sl(a, e); }}); })()`);
  const all = j(await drive(app, "zipPickAlbums(__zf, 'Alpha.zip').then(r => r.albums.map(a => ({label: a.label, count: a.count, chunk: a.chunk, chunkPart: a.chunkPart})))"));
  assert.deepEqual(all, [{label: "Alpha Quest (part 1)", count: 3, chunk: 0, chunkPart: 0}, {label: "Alpha Quest (part 2)", count: 2, chunk: 1, chunkPart: 0}]);
  assert.equal(app.context.__whole, 0, "never read whole");
  assert.ok(Math.max(...app.context.__reads) <= spc * 3 + 100, "no read bigger than the cap");
  // its turn: only its own piece is read
  app.context.__reads.length = 0;
  app.run("openChipImport = async (kind, bytes, name, names, files) => { S.__opened = files.map(f => f.name); return true; }");
  assert.equal(await drive(app, "openChipAlbum({zipFile: __zf, zipName: 'Alpha.zip', zipChunk: 1, chunkPart: 0})"), true);
  assert.deepEqual(j(app.run("S.__opened")), ["04 Battle.spc", "05 Ending.spc"]);
  assert.ok(app.context.__reads.slice(2).reduce((t, n) => t + n, 0) < zip.length / 2, "past the end record and the directory, the other piece is not read");
  // the shell's copy is read by Range requests
  app.context.__ranges = [];
  app.context.fetch = async (url, o) => { const r = o && o.headers && o.headers.Range; app.context.__ranges.push(r); const [a, b] = r.slice(6).split("-").map(Number); const u = zip.slice(a, b + 1); return {ok: true, status: 206, arrayBuffer: async () => u.buffer}; };
  app.run(`S.__ref = {name: "Alpha.zip", nrPath: "Alpha.zip", size: ${zip.length}, nrUrl: "capacitor://localhost/_capacitor_file_/x/incoming/b1-A/0/Alpha.zip"}`);
  assert.equal(j(await drive(app, "zipPickAlbums(S.__ref, 'Alpha.zip').then(r => r.albums.length)")), 2);
  assert.ok(app.context.__ranges.every(r => /^bytes=\d+-\d+$/.test(r)), "every read a range");
  const key = await drive(app, "impZipKey('Alpha.zip', pickedBlob(S.__ref))");
  assert.match(key, /^alpha\.zip\|\d+\|/, "its key from its two ends, by range");
  app.run("S.impPartBytes = 0");
});

test("import a folder, code review 13: the editor's folder pick goes the old way (SoundFonts, recordings, any MIDI by its header); only the Player reads a folder a game at a time", async () => {
  const app = await createApp();
  app.run("S.__fp = false; openFolderPick = async () => { S.__fp = true; }; openPickedFiles = async l => { S.__opf = l.map(f => f.name); }");
  app.context.__pick = [Object.assign(new Blob([new Uint8Array([0x4d, 0x54, 0x68, 0x64, 0, 0, 0, 6])]), {name: "tune.kar", nrPath: "Dir/tune.kar"})];
  await drive(app, "openPickedFileList(__pick)");
  assert.equal(app.run("S.__fp"), false);
  assert.deepEqual(j(app.run("S.__opf")), ["tune.kar"]);
});

test("import screen ▶ Play: the first game that came in; else the first already-in game; nothing when all failed or nothing finished; Play starts its first song in game order and closes the screen", async () => {
  const app = await createApp({edition: "player", storage: {
    "ff1roll-draft-albums/nes/castle-quest/track-01.mid": JSON.stringify({capture: true, title: "Overworld", ppq: 96, timesig: [4, 4], tempos: [], tracks: []}),
    "ff1roll-draft-albums/nes/castle-quest/track-02.mid": JSON.stringify({capture: true, title: "Boss", ppq: 96, timesig: [4, 4], tempos: [], tracks: []}),
    "ff1roll-draft-albums/snes/sky-quest/track-01.mid": JSON.stringify({capture: true, title: "Sky", ppq: 96, timesig: [4, 4], tempos: [], tracks: []}),
  }});
  const target = q => { app.context.__q = q; return app.run("impPlayTarget(__q)"); };
  assert.equal(target({done: false, albums: [{st: "done", ok: 2, job: {chip: "nsf", slug: "castle-quest"}}]}), null, "still running: no Play");
  assert.equal(target({done: true, albums: [{st: "failed", ok: 0}, {st: "done", ok: 1, job: {chip: "spc", slug: "sky-quest"}}, {st: "done", ok: 2, job: {chip: "nsf", slug: "castle-quest"}}]}), "albums/snes/sky-quest", "the first that came in, in the screen's order");
  assert.equal(target({done: true, albums: [{st: "failed", ok: 0, msg: "x"}, {st: "skipped", ok: 0}]}), null, "all failed: no Play");
  assert.equal(target({done: true, stop: true, albums: [{st: "cancelled", ok: 0, job: {chip: "nsf", slug: "castle-quest"}}, {st: "skipped", ok: 0}]}), null, "stopped before anything came in: no Play");
  assert.equal(target({done: true, stop: true, albums: [{st: "done", ok: 2, job: {chip: "nsf", slug: "castle-quest"}}, {st: "skipped", ok: 0}]}), "albums/nes/castle-quest", "stopped after one game: Play plays it");
  app.run(`impZipRemember("castle.zip|10|ab", "albums/nes/castle-quest")`);
  assert.equal(target({done: true, albums: [{st: "already", ok: 0, src: {zipKey: "castle.zip|10|ab"}}]}), "albums/nes/castle-quest", "everything already in: that game");
  // the screen: Play shown with its target, Done then no longer the primary; Play starts the game from its first song
  app.run(`S.impQueue = {done: true, lines: false, cur: -1, albums: [{label: "Castle Quest", st: "done", ok: 2, bad: [], count: 2, job: {chip: "nsf", slug: "castle-quest", items: [{st: "done"}, {st: "done"}]}, src: {}}]}`);
  app.run("impPlayerPaint()");
  assert.equal(app.el("imppplay").style.display, "");
  assert.equal(app.el("imppdone").style.display, "");
  assert.equal(app.run(`document.getElementById("imppdone").classList.contains("primary")`), false);
  app.run("__started = null; albumPlayIdx = async i => { __started = [S.albumRun.list.map(x => x[0]), i]; }");
  app.el("imppplay").click();
  assert.deepEqual(j(app.run("__started")), [["Overworld", "Boss"], 0], "the game's first song, the rest as Up next");
  assert.equal(app.run(`document.getElementById("importsheet").classList.contains("on")`), false, "the screen is gone");
  // nothing to play: no Play, Done is the primary again
  app.run(`S.impQueue = {done: true, lines: false, cur: -1, albums: [{label: "X", st: "failed", ok: 0, bad: [], count: 0, msg: "no songs captured", src: {}}]}`);
  app.run("impPlayerPaint()");
  assert.equal(app.el("imppplay").style.display, "none");
  assert.equal(app.run(`document.getElementById("imppdone").classList.contains("primary")`), true);
});

const capStub = (title, order, src, zip) => JSON.stringify({capture: true, title, order, src, ...(zip ? {zip} : {}), ppq: 96, timesig: [4, 4], tempos: [], tracks: []});
const drafts = (dir, list, zip) => Object.fromEntries(list.map(([file, title, src], i) => ["ff1roll-draft-" + dir + "/" + file + ".mid", capStub(title, i + 1, src, zip)]));
test("a changed zip of an album already here replaces it (Josh #1581): found by what its songs came from, never its title; the old songs move to a dated trash record, Undo puts them back; a song with annotations stays; Recent and the last song follow; other albums untouched", async () => {
  const app = await createApp({edition: "player", storage: {
    // v1 of spring.zip came in under a garbage title (its folder is that title's slug), before songs named their zip
    ...drafts("albums/nes/16-928e000000", [["first", "First", "spring.nsf#1"], ["second", "Second", "spring.nsf#2"], ["gone", "Gone", "spring.nsf#3"], ["noted", "Noted", "spring.nsf#4"]]),
    "ff1roll-notes-albums/nes/16-928e000000/noted.mid": JSON.stringify([{b1: 3, q1: 1, b2: null, q2: null, text: "the bass doubles here"}]), // his
    "ff1roll-ts-albums/nes/16-928e000000/second.mid": "4/4", // it was played on a device from before 2026-12-03: opening a song stashed the ruler's meter
    "ff1roll-notes-albums/nes/16-928e000000/second.mid": JSON.stringify([{b1: 9, q1: 1, b2: null, q2: null, text: "loop: 5.1"}, {b1: 1, q1: 1, b2: null, q2: null, text: "track: tr3 voice=sine"}]), // the capture's own
    "ff1roll-draft-albums/nes/other/track.mid": capStub("Other", 1, "other.nsf#1"),
    "ff1roll-lastsong": "albums/nes/16-928e000000/second.mid",
    "ff1roll-recent": JSON.stringify([{key: "albums/nes/16-928e000000/second.mid", title: "Second"}, {key: "albums/nes/other/track.mid", title: "Other"}, {key: "albums/nes/16-928e000000/first.mid", title: "First"}]),
  }});
  app.run(`impZipRemember("spring.zip|100|aaaa", "albums/nes/16-928e000000"); impZipRemember("other.zip|50|bbbb", "albums/nes/other")`);
  const files = JSON.stringify(["spring.nsf#1", "spring.nsf#2", "spring.nsf#3", "spring.nsf#4"]);
  assert.equal(app.run(`impReplacePlan("pack.zip|100|cccc", "albums/nes/", ["x.nsf#1"])`), null, "another zip with other files is not this album's source");
  const plan = j(app.run(`__plan = impReplacePlan("spring.zip|120|dddd", "albums/nes/", ${files})`));
  assert.deepEqual(plan.dirs, ["albums/nes/16-928e000000/"], "the zip's name nominated the folder, its songs' files confirmed it — whatever the new title is");
  assert.deepEqual(plan.old.map(o => o.key.split("/").pop()), ["first.mid", "gone.mid", "second.mid"], "the song with annotations is never old");
  app.run(`songLS.setItem("ff1roll-draft-albums/nes/spring-ost/opening.mid", ${JSON.stringify(capStub("Opening", 1, "spring.nsf#1", "spring.zip"))});
    songLS.setItem("ff1roll-draft-albums/nes/spring-ost/battle.mid", ${JSON.stringify(capStub("Battle", 2, "spring-v2.nsf#2", "spring.zip"))})`);
  app.run(`S.currentPath = "albums/nes/16-928e000000/second.mid"; S.playing = false`); // the last song is open (relaunched onto it)
  const r = j(app.run(`impReplaceFinish(__plan, [{key: "albums/nes/spring-ost/opening.mid", order: 1, src: "spring.nsf#1"}, {key: "albums/nes/spring-ost/battle.mid", order: 2, src: "spring-v2.nsf#2"}])`));
  for (let i = 0; i < 50; i++) { await new Promise(r => setImmediate(r)); app.tick(1); }
  assert.equal(app.run("S.currentPath"), "albums/nes/spring-ost/battle.mid", "its successor opens in its place");
  assert.equal(r.removed.length, 3);
  assert.deepEqual(r.moved, {"albums/nes/16-928e000000/first.mid": "albums/nes/spring-ost/opening.mid", "albums/nes/16-928e000000/second.mid": "albums/nes/spring-ost/battle.mid"}, "by its file, else by its place");
  const games = () => j(app.run("playerGames()")).map(g => [g.title, g.songs.map(s => s[0])]).sort();
  assert.deepEqual(games(), [["16 928e000000", ["Noted"]], ["Other", ["Other"]], ["Spring Ost", ["Opening", "Battle"]]], "the new album; the annotated song where it was; the other album untouched");
  assert.match(app.run(`songLS.getItem("ff1roll-notes-albums/nes/16-928e000000/noted.mid")`), /bass doubles/, "annotations are never touched");
  assert.match(app.run(`songLS.getItem("ff1roll-notes-albums/nes/16-928e000000/second.mid")`), /loop: 5\.1/, "a moved song's capture-only notes stay for Undo (the purge takes them)");
  const rec = j(app.run(`JSON.parse(songLS.getItem(${JSON.stringify(r.trash)}))`));
  assert.match(r.trash, /^nr-imp-trash-\d{4}-\d\d-\d\d-/, "a dated trash record");
  assert.deepEqual([rec.songs.length, rec.done], [3, 1], "the three stubs, kept whole");
  assert.deepEqual(j(app.run("recentSongs()")), [{key: "albums/nes/spring-ost/battle.mid", title: "Battle"}, {key: "albums/nes/other/track.mid", title: "Other"}, {key: "albums/nes/spring-ost/opening.mid", title: "Opening"}], "Recent follows each song, in place");
  assert.equal(app.run(`songLS.getItem("ff1roll-lastsong")`), "albums/nes/spring-ost/battle.mid");
  assert.deepEqual(j(app.run(`JSON.parse(songLS.getItem(IMP_ZIPS))["spring.zip|100|aaaa"].dirs`)), ["albums/nes/16-928e000000"], "the old zip's record keeps the folder that still holds a song");
  // the next change finds the album by draft.zip on its songs
  assert.deepEqual(j(app.run(`impReplacePlan("spring.zip|130|eeee", "albums/nes/", ["spring.nsf#1", "spring-v2.nsf#2"])`)).dirs, ["albums/nes/spring-ost/"]);
  // Undo on the finished screen: the old songs come back beside the new ones, the record goes
  app.run(`S.impQueue = {done: true, lines: false, cur: -1, trash: [${JSON.stringify(r.trash)}], albums: [{label: "Spring OST", st: "done", ok: 2, bad: [], count: 2, replaced: 3, job: {chip: "nsf", slug: "spring-ost", items: [{st: "done"}, {st: "done"}]}, src: {}}]}`);
  app.run("impPlayerPaint()");
  assert.equal(app.el("imppundo").style.display, "", "Undo updates shows when a replace moved songs");
  app.el("imppundo").click();
  assert.equal(app.el("imppundo").style.display, "none");
  assert.match(app.el("imppgame").textContent, /1 updated · old versions back/);
  assert.equal(app.run(`songLS.getItem(${JSON.stringify(r.trash)})`), null);
  assert.deepEqual(games(), [["16 928e000000", ["First", "Second", "Gone", "Noted"]], ["Other", ["Other"]], ["Spring Ost", ["Opening", "Battle"]]]);
});

test("replace never reaches another source (review R1-R3, R6): two different zips with one file name, numbered file names, a many-game zip stopped after game 1, two albums in one folder, two legacy folders it could be", async () => {
  const num = (n, ext) => Array.from({length: n}, (_, i) => [String(i + 1).padStart(2, "0"), "Song " + (i + 1), String(i + 1).padStart(2, "0") + ext]);
  const app = await createApp({edition: "player", storage: {
    ...drafts("albums/snes/game-a", num(5, ".spc"), "archive.zip"), // Files' Compress makes every zip "Archive.zip"
    ...drafts("albums/snes/game-b", [["a", "A", "Alpha Theme.spc"], ["b", "B", "Beta Field.spc"], ["c", "C", "Gamma Town.spc"]], "archive.zip"),
    ...drafts("albums/vgm/legacy-x", num(10, ".vgm").map(([f, t, s]) => [f, t, "track" + s])),
    ...drafts("albums/nes/game-one", [["a", "A", "one.nsf#1"], ["b", "B", "one.nsf#2"], ["c", "C", "one.nsf#3"]], "pack.zip"),
    ...drafts("albums/nes/game-two", [["a", "A", "two.nsf#1"], ["b", "B", "two.nsf#2"], ["c", "C", "two.nsf#3"]], "pack.zip"),
    ...drafts("albums/nes/shared", [["a", "A", "three.nsf#1"], ["b", "B", "three.nsf#2"], ["c", "C", "three.nsf#3"]], "pack.zip"),
    ...drafts("albums/nes/shared", [["d", "D", "four.nsf#1"], ["e", "E", "four.nsf#2"]]),
    "ff1roll-draft-albums/nes/shared/f.mid": capStub("F", 6, "five.nsf#1", "else.zip"),
    ...drafts("albums/gb/old-one", [["a", "A", "Town.gbs#1"], ["b", "B", "Town.gbs#2"], ["c", "C", "Town.gbs#3"]]),
    ...drafts("albums/gb/old-two", [["a", "A", "Town.gbs#1"], ["b", "B", "Town.gbs#2"], ["c", "C", "Town.gbs#3"]]),
    ...drafts("albums/gbc/old", [["a", "A", "Cave.gbs#1"], ["b", "B", "Cave.gbs#2"], ["c", "C", "Cave.gbs#3"]]),
  }});
  app.run(`impZipRemember("archive.zip|10|aaaa", "albums/snes/game-a"); impZipRemember("archive.zip|11|bbbb", "albums/snes/game-b")`);
  const plan = (zip, dir, files) => j(app.run(`impReplacePlan(${JSON.stringify(zip)}, ${JSON.stringify(dir)}, ${JSON.stringify(files)})`));
  assert.equal(plan("archive.zip|20|cccc", "albums/snes/", num(8, ".spc").map(x => x[2])), null, "same zip name, numbered files: nothing says it is the same game");
  assert.equal(plan("archive.zip|20|dddd", "albums/snes/", ["Zed One.spc", "Zed Two.spc", "Zed Three.spc"]), null, "same zip name, another game's files");
  assert.deepEqual(plan("archive.zip|21|eeee", "albums/snes/", ["Alpha Theme.spc", "Beta Field.spc", "Gamma Town.spc", "Delta Cave.spc"]).dirs, ["albums/snes/game-b/"], "same name and its files: that album");
  assert.equal(plan("other.zip|9|ffff", "albums/vgm/", num(30, ".vgm").map(x => "track" + x[2])), null, "a legacy album of track01…track10 is not every game named that way");
  assert.equal(plan("new.zip|9|ffff", "albums/gb/", ["Town.gbs#1", "Town.gbs#2", "Town.gbs#3"]), null, "two legacy folders it could be: neither");
  assert.deepEqual(plan("new.zip|9|ffff", "albums/gbc/", ["Cave.gbs#1", "Cave.gbs#2", "Cave.gbs#3"]).dirs, ["albums/gbc/old/"], "one legacy folder, 3 named files both ways");
  assert.equal(plan("new.zip|9|ffff", "albums/gbc/", ["Cave.gbs#1", "Cave.gbs#2"]), null, "a legacy album needs 3 matching files");
  // a many-game zip changed: game 1's plan holds game 1's songs only; finishing it leaves games 2…n whole
  const p1 = plan("pack.zip|2|bbbb", "albums/nes/", ["one.nsf#1", "one.nsf#2", "one.nsf#3"]);
  assert.deepEqual([p1.dirs, p1.old.map(o => o.key)], [["albums/nes/game-one/"], ["albums/nes/game-one/a.mid", "albums/nes/game-one/b.mid", "albums/nes/game-one/c.mid"]]);
  app.run(`songLS.setItem("ff1roll-draft-albums/nes/one-fixed/a.mid", ${JSON.stringify(capStub("A2", 1, "one.nsf#1", "pack.zip"))})`);
  app.context.__p1 = p1;
  app.run(`impReplaceFinish(__p1, [{key: "albums/nes/one-fixed/a.mid", order: 1, src: "one.nsf#1"}])`); // the import stopped after game 1
  assert.equal(app.run(`importDraftKeys().filter(k => k.startsWith("albums/nes/game-two/")).length`), 3, "game 2's songs are all there");
  assert.equal(app.run(`importDraftKeys().filter(k => k.startsWith("albums/nes/shared/")).length`), 6);
  // two albums in one folder: only this zip's songs, never the folder
  const p3 = plan("pack.zip|2|bbbb", "albums/nes/", ["three.nsf#1", "three.nsf#2", "three.nsf#3"]);
  assert.deepEqual(p3.old.map(o => o.key.split("/").pop()), ["a.mid", "b.mid", "c.mid"], "not d/e (untagged, other files) nor f (another zip)");
  assert.equal(app.run(`songLS.setItem("ff1roll-ts-x", "4/4"), impHasAnnotations("x")`), false, "the meter stash every opened song got before 2026-12-03 is not his (a played song is replaced too)");
  assert.equal(app.run(`songLS.setItem("ff1roll-edits-x", "[]"), impHasAnnotations("x")`), true, "an edits record keeps a song");
});

test("replace is the Retro Player's only (review R5): the DAW's plan is always empty, so its captures and annotations are never moved", async () => {
  const app = await createApp({storage: {
    ...drafts("albums/nes/spring", [["a", "A", "s.nsf#1"], ["b", "B", "s.nsf#2"], ["c", "C", "s.nsf#3"]], "spring.zip"),
    "ff1roll-notes-albums/nes/spring/a.mid": JSON.stringify([{t: 1}]),
  }});
  assert.equal(app.run(`impReplacePlan("spring.zip|2|bb", "albums/nes/", ["s.nsf#1", "s.nsf#2", "s.nsf#3"])`), null);
});

test("a song with a hand-written meter (timesig: note) is never replaced (third pass): not planned, not moved by a finish, kept by the purge", async () => {
  const day = 864e5, now = Date.now();
  const app = await createApp({edition: "player", storage: {
    ...drafts("albums/nes/old", [["a", "A", "s.nsf#1"], ["b", "B", "s.nsf#2"], ["c", "C", "s.nsf#3"]], "s.zip"),
    "ff1roll-notes-albums/nes/old/b.mid": JSON.stringify([{b1: 1, q1: 1, b2: null, q2: null, text: "timesig: 3/4", added: true}]),
    "ff1roll-ts-albums/nes/old/b.mid": "4/4", // played too, before 2026-12-03: that stash said 4/4 whatever he declared
  }});
  const ts = JSON.stringify([{b1: 1, q1: 1, b2: null, q2: null, text: "timesig: 3/4", added: true}]);
  assert.equal(app.run(`impHasAnnotations("albums/nes/old/b.mid")`), true);
  const plan = j(app.run(`__plan = impReplacePlan("s.zip|3|c", "albums/nes/", ["s.nsf#1", "s.nsf#2", "s.nsf#3"])`));
  assert.deepEqual(plan.old.map(o => o.key.split("/").pop()), ["a.mid", "c.mid"], "not planned");
  // he wrote the meter after the plan was made: the finish leaves it too
  app.run(`songLS.setItem("ff1roll-notes-albums/nes/old/c.mid", ${JSON.stringify(ts)})`);
  app.run(`songLS.setItem("ff1roll-draft-albums/nes/new/a.mid", ${JSON.stringify(capStub("A2", 1, "s.nsf#1", "s.zip"))})`);
  const r = j(app.run(`impReplaceFinish(__plan, [{key: "albums/nes/new/a.mid", order: 1, src: "s.nsf#1"}])`));
  assert.deepEqual(r.removed, ["albums/nes/old/a.mid"], "only the song without one moved");
  for (const k of ["b", "c"]) assert.notEqual(app.run(`songLS.getItem("ff1roll-draft-albums/nes/old/${k}.mid")`), null, k + " stays");
  // a moved song he gave a meter while it waited in the trash record: the purge keeps it in the record, notes and all
  app.run(`songLS.setItem("ff1roll-notes-albums/nes/old/a.mid", ${JSON.stringify(ts)})`);
  for (const d of [14, 15, 16]) app.run(`impTrashPurge(${now + d * day})`);
  const rec = j(app.run(`JSON.parse(songLS.getItem(${JSON.stringify(r.trash)}))`));
  assert.deepEqual(rec.songs.map(s => s[0]), ["albums/nes/old/a.mid"], "the record keeps it past 14 days and 3 opened days");
  for (const k of ["a", "b", "c"]) assert.match(app.run(`songLS.getItem("ff1roll-notes-albums/nes/old/${k}.mid")`), /timesig: 3\/4/, k + ": his meter is untouched");
  assert.equal(app.run(`songLS.getItem("ff1roll-ts-albums/nes/old/b.mid")`), "4/4");
});

test("replace's safety copy (review R4): a move a crash cut short is finished at launch; the purge deletes only after 14 days, never a song that is back or annotated; a plan outlives a crash for the resumed album", async () => {
  const day = 864e5, now = Date.now();
  const app = await createApp({edition: "player", storage: {
    ...drafts("albums/nes/old", [["a", "A", "s.nsf#1"], ["b", "B", "s.nsf#2"]], "s.zip"),
    ...drafts("albums/nes/new", [["a", "A2", "s.nsf#1"]], "s.zip"),
    "ff1roll-recent": JSON.stringify([{key: "albums/nes/old/a.mid", title: "A"}]),
  }});
  const raw = k => app.run(`songLS.getItem("ff1roll-draft-${k}")`);
  const rec = {at: now, zip: "s.zip|2|b", dir: "albums/nes/old/", prev: {}, songs: [["albums/nes/old/a.mid", raw("albums/nes/old/a.mid")]], moved: {"albums/nes/old/a.mid": "albums/nes/new/a.mid"}, done: 0};
  app.run(`songLS.setItem("nr-imp-trash-2026-12-03-x1", ${JSON.stringify(JSON.stringify(rec))})`); // the record was written, the app died before the stub moved
  app.run("impTrashPurge()");
  assert.equal(raw("albums/nes/old/a.mid"), null, "the launch finished the move");
  assert.deepEqual(j(app.run("recentSongs()")).map(r => r.key), ["albums/nes/new/a.mid"]);
  assert.equal(j(app.run(`JSON.parse(songLS.getItem("nr-imp-trash-2026-12-03-x1"))`)).done, 1);
  app.run(`impTrashPurge(${now - 3 * day})`);
  assert.notEqual(app.run(`songLS.getItem("nr-imp-trash-2026-12-03-x1")`), null, "a clock earlier than the record: never");
  app.run(`impTrashPurge(${now + 13 * day})`);
  assert.notEqual(app.run(`songLS.getItem("nr-imp-trash-2026-12-03-x1")`), null, "13 days on: still there for Undo");
  const back = {...rec, songs: [["albums/nes/old/b.mid", raw("albums/nes/old/b.mid")]], done: 1}; // a record whose song is back (re-imported, or put back)
  app.run(`songLS.setItem("nr-imp-trash-2026-12-03-x2", ${JSON.stringify(JSON.stringify(back))})`);
  app.run(`impTrashPurge(${now + 15 * day})`);
  assert.notEqual(app.run(`songLS.getItem("nr-imp-trash-2026-12-03-x1")`), null, "15 days by the clock, but opened on 2 days only: kept (a clock set forward)");
  app.run(`impTrashPurge(${now + 16 * day})`);
  assert.equal(app.run(`songLS.getItem("nr-imp-trash-2026-12-03-x1")`), null, "14 days and 3 days opened: purged");
  app.run(`impTrashPurge(${now + 17 * day})`); // x2's third day
  assert.equal(app.run(`songLS.getItem("nr-imp-trash-2026-12-03-x2")`), null);
  assert.notEqual(raw("albums/nes/old/b.mid"), null, "a song that is back is never deleted");
  // the plan made before a crash is the resumed album's
  app.run(`impPlanKeep("imp-x", 2, {zip: "s.zip|2|b", dir: "albums/nes/old/", prev: [], old: [{key: "albums/nes/old/b.mid"}]})`);
  assert.equal(j(app.run(`impPlanFor("imp-x", 2)`)).old[0].key, "albums/nes/old/b.mid");
  app.run(`impPlanDrop("imp-x", 2)`);
  assert.equal(app.run(`impPlanFor("imp-x", 2)`), null);
  assert.equal(app.run(`songLS.getItem(IMP_PLANS)`), null, "no empty record left");
});

test("replace while a song of the album plays (review R8): Up next and its unshuffled order follow, the place in it stays on the playing song, which becomes its successor once paused", async () => {
  const app = await createApp({edition: "player", storage: {
    ...drafts("albums/nes/old", [["a", "A", "s.nsf#1"], ["b", "B", "s.nsf#2"], ["c", "C", "s.nsf#3"]], "s.zip"),
  }});
  const old = ["a", "b", "c"].map(x => "albums/nes/old/" + x + ".mid");
  app.run(`S.albumRun = {list: [["C", "${old[2]}"], ["A", "${old[0]}"], ["B", "${old[1]}"]], idx: 2}; S.player.queueOrig = [["A", "${old[0]}"], ["B", "${old[1]}"], ["C", "${old[2]}"]];
    S.currentPath = "${old[1]}"; S.playing = true`);
  app.run(`__plan = impReplacePlan("s.zip|3|c", "albums/nes/", ["s.nsf#1", "s.nsf#2"])`);
  app.run(`songLS.setItem("ff1roll-draft-albums/nes/new/a.mid", ${JSON.stringify(capStub("A2", 1, "s.nsf#1", "s.zip"))}); songLS.setItem("ff1roll-draft-albums/nes/new/b.mid", ${JSON.stringify(capStub("B2", 2, "s.nsf#2", "s.zip"))})`); // the import wrote its songs
  app.run(`impReplaceFinish(__plan, [{key: "albums/nes/new/a.mid", order: 1, src: "s.nsf#1"}, {key: "albums/nes/new/b.mid", order: 2, src: "s.nsf#2"}])`);
  assert.deepEqual(j(app.run("S.albumRun.list")), [["A2", "albums/nes/new/a.mid"], ["B2", "albums/nes/new/b.mid"]], "the song with no successor leaves Up next");
  assert.equal(app.run("S.albumRun.idx"), 1, "still on the playing song");
  assert.deepEqual(j(app.run("S.player.queueOrig")).map(s => s[1]), ["albums/nes/new/a.mid", "albums/nes/new/b.mid"], "shuffle off rebuilds from the new songs");
  assert.equal(app.run("S.currentPath"), old[1], "it plays on");
  app.run("impSwapDue()");
  assert.equal(app.run("S.currentPath"), old[1], "not while it plays");
  app.run("S.playing = false; S.player.pausedAt = 12; impSwapDue()");
  assert.equal(app.run("S.currentPath"), "albums/nes/new/b.mid", "paused: its successor");
  assert.equal(app.run("S.impSwap"), null);
});

test("replace on a library of realistic size (review: importDraftKeys once per import): 400 games × 25 songs, every zip listed and 38 plans in seconds", async () => {
  const storage = {};
  for (let g = 0; g < 400; g++) for (let s = 0; s < 25; s++) storage["ff1roll-draft-albums/snes/game-" + g + "/song-" + s + ".mid"] = capStub("Song " + s, s + 1, "Game " + g + " Song " + s + ".spc", "game-" + g + ".zip");
  const app = await createApp({edition: "player", storage});
  app.run(`for (let g = 0; g < 400; g++) impZipRemember("game-" + g + ".zip|1|aa", "albums/snes/game-" + g)`);
  app.run("S.impQueue = {done: false, albums: []}; S.impIdx = null; S.impNotes = null"); // an import is running
  const t0 = Date.now();
  const known = app.run(`(() => { let n = 0; for (let g = 0; g < 400; g++) if (impZipKnown("game-" + g + ".zip|1|aa")) n++; return n; })()`);
  const plans = app.run(`(() => { let n = 0; for (let g = 0; g < 38; g++) if (impReplacePlan("game-" + g + ".zip|2|bb", "albums/snes/", Array.from({length: 25}, (_, s) => "Game " + g + " Song " + s + ".spc"))) n++; return n; })()`);
  const ms = Date.now() - t0;
  console.log("# re-import all, 10,000 songs: 400 zips listed + 38 replace plans in " + ms + " ms");
  assert.equal(known, 400);
  assert.equal(plans, 38);
  assert.ok(ms < 5000, ms + " ms");
});

test("a whole library picked again (Josh #1584): unchanged zips are skipped from their key alone — no zip read whole, no game opened, no capture — and the end says \"N updated, M unchanged\"", async () => {
  const stub = t => JSON.stringify({capture: true, title: t, ppq: 96, timesig: [4, 4], tempos: [], tracks: []});
  const storage = {};
  for (let i = 0; i < 40; i++) storage["ff1roll-draft-albums/snes/game-" + i + "/song.mid"] = stub("Song " + i);
  const app = await importApp();
  for (const [k, v] of Object.entries(storage)) app.run(`songLS.setItem(${JSON.stringify(k)}, ${JSON.stringify(v)})`);
  app.context.__reads = 0;
  app.context.__files = Array.from({length: 40}, (_, i) => {
    const b = new Blob([storedZip([["Game " + i + "/01.spc", spcTagged("Game " + i, "Song")]])]);
    return Object.assign(b, {name: "game-" + i + ".zip", arrayBuffer: async () => { app.context.__reads++; return Blob.prototype.arrayBuffer.call(b); }});
  });
  for (let i = 0; i < 40; i++) app.run(`impZipKey(__files[${i}].name, __files[${i}]).then(k => impZipRemember(k, "albums/snes/game-${i}"))`);
  await new Promise(r => setImmediate(r)); await new Promise(r => setImmediate(r));
  app.run("__opened = 0; __captures = 0; openChipImport = async () => { __opened++; return false; }; captureJobStart = () => { __captures++; return null; }");
  app.context.__reads = 0;
  const t0 = Date.now();
  await drive(app, "openPickedFileList(__files)");
  assert.equal(app.context.__reads, 0, "no zip was read whole (its key reads only its first and last 64 KB)");
  assert.equal(app.run("__opened"), 0, "no game opened");
  assert.equal(app.run("__captures"), 0, "no capture work");
  assert.ok(Date.now() - t0 < 5000, "seconds, not hours");
  assert.equal(app.run("S.impQueue.albums.length"), 40);
  assert.equal(app.run("S.impQueue.albums.every(a => a.st === 'already')"), true);
  assert.equal(app.el("impptitle").textContent, "Everything was already in");
  assert.equal(app.el("imppgame").textContent, "40 unchanged");
  app.context.__q = {albums: [...Array(38).fill({st: "done", replaced: 3}), ...Array(359).fill({st: "already"}), {st: "done"}]};
  assert.equal(app.run("impTally(__q)"), "1 new, 38 updated, 359 unchanged");
});

test("a status line said while the Library sheet covers the bar also shows under the sheet's tabs (a no-music hand-over said nothing visible)", async () => {
  const app = await createApp({edition: "player", intervals: true});
  app.run(`setInfo("nothing to import in that archive — no music files in it")`);
  app.tick(600);
  assert.equal(app.el("playersheetstatus").textContent, "nothing to import in that archive — no music files in it");
});
test("replace, re-review F4-F8: Undo that cannot put everything back says so and keeps the rest undoable (never re-removed at launch); a zip of several games is known only once all came in; a one-file legacy album needs the same song count; no room for the safety copy = nothing moved, not remembered", async () => {
  // the song store off (idb: false): a full localStorage refusing one write is what F4 and F8 are about; in live mode
  // song-list writes go to IndexedDB and never throw (songstore tests 9b/15 cover its refusals)
  const app = await createApp({edition: "player", idb: false, storage: {
    ...drafts("albums/nes/old", [["a", "A", "s.nsf#1"], ["b", "B", "s.nsf#2"], ["c", "C", "s.nsf#3"]], "s.zip"),
    ...drafts("albums/gb/town", [["a", "A", "Town.gbs#1"], ["b", "B", "Town.gbs#2"], ["c", "C", "Town.gbs#3"]]),
  }});
  // F4
  app.run(`__plan = impReplacePlan("s.zip|3|c", "albums/nes/", ["s.nsf#1", "s.nsf#2", "s.nsf#3"])`);
  app.run(`songLS.setItem("ff1roll-draft-albums/nes/new/a.mid", ${JSON.stringify(capStub("A2", 1, "s.nsf#1", "s.zip"))})`);
  const r = j(app.run(`impReplaceFinish(__plan, [{key: "albums/nes/new/a.mid", order: 1, src: "s.nsf#1"}])`));
  assert.equal(r.removed.length, 3);
  app.run(`__set = localStorage.setItem.bind(localStorage); localStorage.setItem = (k, v) => { if (k.endsWith("old/b.mid") || k.endsWith("old/c.mid")) throw new Error("QuotaExceededError"); return __set(k, v); }`);
  const u = j(app.run(`impTrashUndo([${JSON.stringify(r.trash)}])`));
  app.run("localStorage.setItem = __set");
  assert.deepEqual([u.back, u.of, u.left], [1, 3, [r.trash]], "1 of 3 back; the record stays");
  const rec = j(app.run(`JSON.parse(songLS.getItem(${JSON.stringify(r.trash)}))`));
  assert.deepEqual([rec.undone, rec.songs.map(s => s[0])], [1, ["albums/nes/old/b.mid", "albums/nes/old/c.mid"]]);
  app.run("impTrashPurge()");
  assert.notEqual(app.run(`songLS.getItem("ff1roll-draft-albums/nes/old/a.mid")`), null, "the launch does not move the put-back song away again");
  assert.equal(j(app.run(`impTrashUndo([${JSON.stringify(r.trash)}])`)).back, 2, "room again: the rest come back");
  assert.equal(app.run(`songLS.getItem(${JSON.stringify(r.trash)})`), null);
  // F5
  app.run(`impZipRemember("pack.zip|9|aa", "albums/nes/old", 0, 3)`);
  assert.equal(app.run(`impZipKnown("pack.zip|9|aa")`), null, "game 1 of 3: not known — games 2 and 3 import next time");
  app.run(`impZipRemember("pack.zip|9|aa", "albums/nes/new", 1, 3); impZipRemember("pack.zip|9|aa", "albums/gb/town", 2, 3)`);
  assert.deepEqual(j(app.run(`impZipKnown("pack.zip|9|aa")`)), ["albums/nes/old", "albums/nes/new", "albums/gb/town"], "all 3 in: known");
  // F6
  assert.equal(app.run(`impReplacePlan("new.zip|1|a", "albums/gb/", ["Town.gbs#1", "Town.gbs#2", "Town.gbs#3", "Town.gbs#4"])`), null, "one shared file name, another song count: not the same game");
  assert.deepEqual(j(app.run(`impReplacePlan("new.zip|1|a", "albums/gb/", ["Town.gbs#1", "Town.gbs#2", "Town.gbs#3"])`)).dirs, ["albums/gb/town/"]);
  // F8
  app.run(`__p = impReplacePlan("new.zip|1|a", "albums/gb/", ["Town.gbs#1", "Town.gbs#2", "Town.gbs#3"]); localStorage.setItem = (k, v) => { if (k.startsWith(IMP_TRASH)) throw new Error("QuotaExceededError"); return __set(k, v); }`);
  const f = j(app.run(`impReplaceFinish(__p, [])`));
  app.run("localStorage.setItem = __set");
  assert.deepEqual([f.full, f.removed], [true, []], "nothing moved");
  assert.equal(app.run(`importDraftKeys().filter(k => k.startsWith("albums/gb/town/")).length`), 3);
  app.context.__q = {albums: [{st: "done", keptOld: true}, {st: "already"}]};
  assert.equal(app.run("impTally(__q)"), "1 added, old version kept (storage full), 1 unchanged", "nothing moved: not \"updated\" (night-roll#21)");
});
// night-roll#21: replacing a game never loses or hides his notes (third-pass follow-ups 1-4)
test("#21 AC1: a song whose only mark is a declared meter (the ff1roll-ts- stash says \"declared N/D\") counts as annotated and is kept on replace: not planned, not moved by a finish, kept by the purge", async () => {
  const day = 864e5, now = Date.now();
  const app = await createApp({edition: "player", storage: {
    ...drafts("albums/nes/old", [["a", "A", "s.nsf#1"], ["b", "B", "s.nsf#2"], ["c", "C", "s.nsf#3"]], "s.zip"),
    "ff1roll-ts-albums/nes/old/b.mid": "declared 6/8", // no notes record at all: the meter is his only mark
  }});
  assert.equal(app.run(`impHasAnnotations("albums/nes/old/b.mid")`), true, "a declared meter is his");
  assert.equal(app.run(`songLS.setItem("ff1roll-ts-x", "4/4"), impHasAnnotations("x")`), false, "the plain stash of a song only opened is still not his");
  const plan = j(app.run(`__plan = impReplacePlan("s.zip|3|c", "albums/nes/", ["s.nsf#1", "s.nsf#2", "s.nsf#3"])`));
  assert.deepEqual(plan.old.map(o => o.key.split("/").pop()), ["a.mid", "c.mid"], "not planned");
  app.run(`songLS.setItem("ff1roll-ts-albums/nes/old/c.mid", "declared 3/4")`); // declared after the plan was made
  app.run(`songLS.setItem("ff1roll-draft-albums/nes/new/a.mid", ${JSON.stringify(capStub("A2", 1, "s.nsf#1", "s.zip"))})`);
  const r = j(app.run(`impReplaceFinish(__plan, [{key: "albums/nes/new/a.mid", order: 1, src: "s.nsf#1"}])`));
  assert.deepEqual(r.removed, ["albums/nes/old/a.mid"], "only the song without one moved");
  for (const k of ["b", "c"]) assert.notEqual(app.run(`songLS.getItem("ff1roll-draft-albums/nes/old/${k}.mid")`), null, k + " stays");
  app.run(`songLS.setItem("ff1roll-ts-albums/nes/old/a.mid", "declared 2/4")`); // declared while it waited in the trash record
  for (const d of [14, 15, 16]) app.run(`impTrashPurge(${now + d * day})`);
  assert.deepEqual(j(app.run(`JSON.parse(songLS.getItem(${JSON.stringify(r.trash)}))`)).songs.map(s => s[0]), ["albums/nes/old/a.mid"], "the record keeps it");
  assert.deepEqual(["a", "b", "c"].map(k => app.run(`songLS.getItem("ff1roll-ts-albums/nes/old/${k}.mid")`)), ["declared 2/4", "declared 6/8", "declared 3/4"], "every meter untouched");
});

test("#21 AC2: a title that changes, changes back and changes again inside 14 days keeps its notes: the older record's purge skips a key a newer record also holds", async () => {
  const day = 864e5, now = Date.now(), k = "albums/nes/old/a.mid";
  const app = await createApp({edition: "player", storage: {}});
  const stub = capStub("A", 1, "s.nsf#1", "s.zip");
  const rec = (at, id) => app.run(`songLS.setItem(${JSON.stringify(id)}, ${JSON.stringify(JSON.stringify({at, zip: "s.zip|2|b", dir: "albums/nes/old/", prev: {}, songs: [[k, stub]], moved: {}, done: 1}))})`);
  rec(now, "nr-imp-trash-2026-12-01-v1"); // v1 → v2: the song moved aside
  rec(now + 5 * day, "nr-imp-trash-2026-12-06-v3"); // back to v1 (the same key came in again), then changed again: moved aside again
  await app.run(`idbDraftPut(${JSON.stringify(k)}, [{name: "t", notes: [[0, 96, 60, 80]]}])`); // its notes, which the newer record's Put back needs
  for (const d of [14, 15, 16]) app.run(`impTrashPurge(${now + d * day})`);
  assert.notEqual(await app.run(`idbDraftGet(${JSON.stringify(k)})`), null, "the older record's purge left the notes the newer record holds");
  const u = j(app.run(`impTrashUndo(["nr-imp-trash-2026-12-06-v3"])`));
  assert.equal(u.back, 1, "Put back of the newer record");
  assert.equal(app.run(`songLS.getItem("ff1roll-draft-${k}")`), stub);
  assert.deepEqual(j(await app.run(`idbDraftGet(${JSON.stringify(k)})`)), [{name: "t", notes: [[0, 96, 60, 80]]}], "…with its notes");
});

test("#21 AC3: a failed Undo write on an unfinished record (done: 0) does not move the put-back songs away at the next launch", async () => {
  const app = await createApp({edition: "player", idb: false, storage: {
    ...drafts("albums/nes/old", [["a", "A", "s.nsf#1"], ["b", "B", "s.nsf#2"], ["c", "C", "s.nsf#3"]], "s.zip"),
  }});
  const here = () => ["a", "b", "c"].filter(x => app.run(`songLS.getItem("ff1roll-draft-albums/nes/old/${x}.mid")`) != null);
  const unfinished = () => {
    app.run(`__plan = impReplacePlan("s.zip|3|c", "albums/nes/", ["s.nsf#1", "s.nsf#2", "s.nsf#3"])`);
    const r = j(app.run(`impReplaceFinish(__plan, [])`));
    assert.equal(r.removed.length, 3);
    const rec = j(app.run(`JSON.parse(songLS.getItem(${JSON.stringify(r.trash)}))`));
    app.run(`songLS.setItem(${JSON.stringify(r.trash)}, ${JSON.stringify(JSON.stringify({...rec, done: 0}))})`); // the move's last write ("done") failed: storage full
    return r.trash;
  };
  app.run(`__set = localStorage.setItem.bind(localStorage)`);
  // every write of the record fails, and b cannot come back
  let id = unfinished();
  app.run(`localStorage.setItem = (k, v) => { if (k === ${JSON.stringify(id)} || k.endsWith("old/b.mid")) throw new Error("QuotaExceededError"); return __set(k, v); }`);
  const u1 = j(app.run(`impTrashUndo([${JSON.stringify(id)}])`));
  app.run("localStorage.setItem = __set");
  const back1 = here();
  assert.equal(back1.length, u1.back, "Undo says what came back");
  app.run("impTrashPurge()"); // the next launch
  assert.deepEqual(here(), back1, "every song Undo put back is still here after the launch");
  assert.equal(j(app.run(`impTrashUndo([${JSON.stringify(id)}])`)).back, 3, "room again: all three back");
  assert.deepEqual(here(), ["a", "b", "c"]);
  app.run(`songLS.setItem(IMP_ZIPS, "{}")`);
  // the record's first write works, the last one fails
  id = unfinished();
  app.run(`__n = 0; localStorage.setItem = (k, v) => { if ((k === ${JSON.stringify(id)} && ++__n > 1) || k.endsWith("old/b.mid")) throw new Error("QuotaExceededError"); return __set(k, v); }`);
  const u2 = j(app.run(`impTrashUndo([${JSON.stringify(id)}])`));
  app.run("localStorage.setItem = __set");
  assert.deepEqual([u2.back, here()], [2, ["a", "c"]]);
  app.run("impTrashPurge()");
  assert.deepEqual(here(), ["a", "c"], "the launch leaves a and c where Undo put them");
  assert.equal(j(app.run(`impTrashUndo([${JSON.stringify(id)}])`)).back, 3);
  assert.deepEqual(here(), ["a", "b", "c"]);
});

test("#21 AC4: the finished screen says \"updated\" only when something moved", async () => {
  const app = await createApp({edition: "player", storage: {
    ...drafts("albums/nes/old", [["a", "A", "s.nsf#1"], ["b", "B", "s.nsf#2"]], "s.zip"),
  }});
  app.run(`__plan = impReplacePlan("s.zip|3|c", "albums/nes/", ["s.nsf#1", "s.nsf#2"])`);
  for (const k of ["a", "b"]) app.run(`songLS.setItem("ff1roll-notes-albums/nes/old/${k}.mid", ${JSON.stringify(JSON.stringify([{b1: 1, q1: 1, text: "his note"}]))})`); // annotated since the plan
  app.run(`__a = {st: "done"}; __r = impReplaceFinish(__plan, []); impReplaceNote(__a, __r)`);
  assert.deepEqual(j(app.run("__r.removed")), [], "nothing moved");
  app.context.__q = {albums: [j(app.run("__a")), {st: "already"}]};
  assert.equal(app.run("impTally(__q)"), "1 added, old version kept (it has your notes), 1 unchanged", "a plan that moved nothing is not \"updated\"");
  app.run(`__a = {st: "done"}; impReplaceNote(__a, {removed: [], moved: {}, trash: null, full: true})`);
  app.context.__q = {albums: [j(app.run("__a")), {st: "already"}]};
  assert.doesNotMatch(app.run("impTally(__q)"), /updated/, "no room for the safety copy: nothing moved, not \"updated\"");
  assert.equal(app.run("impTally(__q)"), "1 added, old version kept (storage full), 1 unchanged");
  app.run(`__a = {st: "done"}; impReplaceNote(__a, {removed: ["x", "y"], moved: {}, trash: "nr-imp-trash-x"})`);
  app.context.__q = {albums: [j(app.run("__a")), {st: "already"}]};
  assert.equal(app.run("impTally(__q)"), "1 updated, 1 unchanged", "songs moved aside: updated");
});
test("replace F4/F8, song store live: a localStorage refusing every write changes nothing — Undo puts all three back, the safety copy is made and the old songs move", async () => {
  const app = await createApp({edition: "player", storage: {
    ...drafts("albums/nes/old", [["a", "A", "s.nsf#1"], ["b", "B", "s.nsf#2"], ["c", "C", "s.nsf#3"]], "s.zip"),
    ...drafts("albums/gb/town", [["a", "A", "Town.gbs#1"], ["b", "B", "Town.gbs#2"], ["c", "C", "Town.gbs#3"]]),
  }});
  assert.equal(app.run("kvState().mode"), "live");
  app.run(`__set = localStorage.setItem.bind(localStorage); localStorage.setItem = (k, v) => { const e = new Error("The quota has been exceeded."); e.name = "QuotaExceededError"; throw e; }`);
  // F4
  app.run(`__plan = impReplacePlan("s.zip|3|c", "albums/nes/", ["s.nsf#1", "s.nsf#2", "s.nsf#3"])`);
  app.run(`songLS.setItem("ff1roll-draft-albums/nes/new/a.mid", ${JSON.stringify(capStub("A2", 1, "s.nsf#1", "s.zip"))})`);
  const r = j(app.run(`impReplaceFinish(__plan, [{key: "albums/nes/new/a.mid", order: 1, src: "s.nsf#1"}])`));
  assert.equal(r.removed.length, 3);
  const u = j(app.run(`impTrashUndo([${JSON.stringify(r.trash)}])`));
  assert.deepEqual([u.back, u.of, u.left], [3, 3, []], "all three back");
  for (const k of ["a", "b", "c"]) assert.notEqual(app.run(`songLS.getItem("ff1roll-draft-albums/nes/old/${k}.mid")`), null);
  // F8
  const f = j(app.run(`impReplaceFinish(impReplacePlan("new.zip|1|a", "albums/gb/", ["Town.gbs#1", "Town.gbs#2", "Town.gbs#3"]), [])`));
  assert.deepEqual([!!f.full, f.removed.length], [false, 3], "the safety copy is in the store: the old songs move aside");
  assert.equal(app.run(`importDraftKeys().filter(k => k.startsWith("albums/gb/town/")).length`), 0);
  assert.notEqual(app.run(`songLS.getItem(${JSON.stringify(f.trash)})`), null, "…and can come back");
  app.run("localStorage.setItem = __set");
  assert.equal(await app.run("songLS.flush()"), true);
});

test("player: the shell's remote commands (lock screen, Control Center, car, headphones) reach the player — Capacitor puts the name on the event itself (Josh #1632, in his car)", async () => {
  const app = await createApp({edition: "player"});
  assert.equal(app.run('nowPlayingCommandName({type: "nr-remote-command", name: "next"})'), "next", "Capacitor's triggerJSEvent: the payload's keys are copied onto the event");
  assert.equal(app.run('nowPlayingCommandName({type: "nr-remote-command", detail: {name: "prev"}})'), "prev", "a CustomEvent still works");
  assert.equal(app.run("nowPlayingCommandName(null)"), "");
  app.run('S.__got = []; nowPlayingHandlers({play: () => S.__got.push("play"), pause: () => S.__got.push("pause"), toggle: () => S.__got.push("toggle"), next: () => S.__got.push("next"), prev: () => S.__got.push("prev"), stop: () => S.__got.push("stop")})');
  for (const name of ["play", "pause", "toggle", "next", "prev", "stop", "bogus"]) app.winDispatch({type: "nr-remote-command", name});
  assert.deepEqual(j(app.run("S.__got")), ["play", "pause", "toggle", "next", "prev", "stop"]);
  // the player wires the bar's own Next / Prev to them: one place for which song Next lands on (the effects skip too)
  const src = readFileSync(path.join(root, "src/player/player.js"), "utf8");
  assert.match(src, /nowPlayingHandlers\(\{play: [^\n]*next: playerNext, prev: playerPrev,/);
  // and Next really moves the run: a remote ⏭ inside a queue goes to the next song
  app.run('S.albumRun = {album: "queue", list: [["A", "albums/x/a.mid"], ["B", "albums/x/b.mid"]], idx: 0, passes: 2, gen: 0};');
  const before = app.run("S.albumRun.idx");
  app.winDispatch({type: "nr-remote-command", name: "next"});
  assert.equal(app.run("S.albumRun ? S.albumRun.idx : -1"), before + 1, "the remote's ⏭ moved the run to song 2");
});

test("player: the system's Now Playing is told the song, the game, playing or paused, and where — on a track change, a pause and a seek", async () => {
  const app = await createApp({edition: "player"});
  const calls = [];
  app.context.window.Capacitor = {isNativePlatform: () => true, nativePromise: (plugin, method, args) => { calls.push({plugin, method, args: j(args || {})}); return Promise.resolve({}); }};
  const np = () => calls.filter(c => c.plugin === "NowPlaying" && c.method === "update").map(c => c.args);
  app.run('S.song = {tracks: [{name: "a", notes: []}], ppq: 96, tempos: [{tick: 0, sec: 0, usq: 500000}], timesig: [4, 4]}; S.songEndTick = 96 * 2 * 60; S.currentPath = "albums/x/a.mid"; S.playing = true; S.audio = {currentTime: 110}; S.playT0 = 100; S.playOffset = 0; S.loopSeg = null; S.albumRun = null');
  app.run("playerBar()");
  let last = np().at(-1);
  assert.equal(last.title, app.run('songTitleOf("albums/x/a.mid")'));
  assert.equal(last.playing, true);
  assert.equal(last.duration, 60);
  assert.ok(Math.abs(last.position - 10) < 0.01, "10 s in");
  app.run("S.playing = false; S.player.pausedAt = 12; playerBar()"); // a pause
  last = np().at(-1);
  assert.equal(last.playing, false);
  assert.equal(last.position, 12);
  app.run('S.currentPath = "albums/x/b.mid"; S.player.np = null; S.player.pausedAt = 0; playerBar()'); // a track change
  last = np().at(-1);
  assert.equal(last.title, app.run('songTitleOf("albums/x/b.mid")'));
  assert.equal(last.position, 0);
  app.run("S.playing = true; S.playT0 = 100; S.audio.currentTime = 100; S.playOffset = 40; S.player.np = {key: S.currentPath, playing: true, duration: 60, position: 0, at: Date.now()}"); // a seek to 40 s
  assert.equal(app.run("playerNowDrifted()"), true, "the seek is noticed");
  app.run("playerBar()");
  assert.equal(np().at(-1).position, 40);
  // CarPlay's list reads the library from the page (off until the entitlement; app-player CarPlaySceneDelegate.swift)
  assert.equal(app.run("typeof window.nrCarPlayLibrary"), "function");
  assert.ok(Array.isArray(JSON.parse(app.run("window.nrCarPlayLibrary()"))));
  assert.equal(app.run('window.nrCarPlayPlay("no-such-game", 0)'), false);
});

test("player: the playhead, clock and scrubber show what is HEARD — the context clock minus the output latency (Bluetooth 150–300 ms), read live; the scheduler keeps the render clock (Josh #1921: \"Retro play header seems ahead of the music\")", async () => {
  const app = await createApp({edition: "player"});
  app.run(`S.song = {ppq: 480, tempos: [{tick: 0, usq: 500000, sec: 0}], timesig: [4, 4], tracks: []}; S.songEndTick = 480 * 120;
    S.currentPath = "albums/x/a.mid"; S.songKey = S.currentPath; S.playing = true; S.playOffset = 0; S.loopSeg = null; S.albumRun = null;
    S.audio = {currentTime: 110, outputLatency: 0.25, baseLatency: 0.005}; S.playT0 = 100`);
  // a browser that reports it: AudioContext.outputLatency (AirPods-size figure)
  assert.ok(Math.abs(app.run("playSec()") - 10) < 1e-9, "the scheduler's clock is untouched");
  assert.ok(Math.abs(app.run("tickToSec(S.song, curTick())") - 9.75) < 1e-6, "the roll's playhead is 250 ms behind the render clock: " + app.run("tickToSec(S.song, curTick())"));
  app.run("playerProgress()");
  assert.ok(Math.abs(app.run("S.player.shown.sec") - 9.75) < 1e-6, "the dock's clock and scrubber too");
  // WebKit (the shell's WKWebView) has no outputLatency: the shell's AVAudioSession figure, sent as an event on a route change
  app.run("S.audio.outputLatency = undefined");
  app.winDispatch({type: "nr-output-latency", sec: 0.2});
  assert.ok(Math.abs(app.run("S.outLatencyNative") - 0.2) < 1e-9, "the shell's event lands");
  assert.ok(Math.abs(app.run("tickToSec(S.song, curTick())") - 9.8) < 1e-6, "the shell's figure is used");
  app.winDispatch({type: "nr-output-latency", sec: 0.012}); // the AirPods come out: the speaker again
  assert.ok(Math.abs(app.run("tickToSec(S.song, curTick())") - (10 - 0.012)) < 1e-6, "a route change moves it live");
  app.winDispatch({type: "nr-output-latency", sec: "junk"});
  assert.ok(Math.abs(app.run("S.outLatencyNative") - 0.012) < 1e-9, "a bad report is ignored");
  // the start holds at 0 while the first notes are still on their way to the ear
  app.run("S.outLatencyNative = 0.2; S.audio.currentTime = 100.1");
  assert.equal(app.run("curTick()"), 0);
  // the shell answers the boot query too
  const app2 = await createApp({edition: "player", window: {Capacitor: {isNativePlatform: () => true, nativePromise: (p, m) => Promise.resolve(p === "NowPlaying" && m === "latency" ? {sec: 0.18} : {})}}});
  for (let i = 0; i < 5; i++) await new Promise(r => setImmediate(r));
  assert.ok(Math.abs(app2.run("S.outLatencyNative") - 0.18) < 1e-9, "boot asks the shell: " + app2.run("S.outLatencyNative"));
  // the DAW (web and app) takes it off too (night-roll.test.mjs "Night Roll (web + iPad app): the playhead shows what is HEARD")
  const daw = await createApp({edition: "web"});
  daw.run(`S.audio = {currentTime: 110, outputLatency: 0.25}; S.playT0 = 100; S.playOffset = 0; S.loopSeg = null`);
  assert.equal(daw.run("outputLatencySec()"), 0.25);
});

test("player: ▶ after a return to the app plays out loud — an engine rebuilt inside the tap keeps the music's audio session (#1676: playhead moving, no sound, until ⏮)", async () => {
  // Back in the app, idle: the wake put the page on "ambient" (mixes, and the silent switch mutes it). ▶ asks for
  // "playback", then finds iOS left the context's clock dead and rebuilds the engine inside the tap. The rebuild used
  // to set "ambient" again: the new context ran, the playhead moved, and the ring switch muted every note until ⏮'s
  // second play() asked for "playback" once more.
  const app = await createApp({edition: "player"}); const run = c => app.run(c);
  for (let i = 0; i < 20; i++) await new Promise(r => setTimeout(r, 0));
  run(`S.song = {ppq: 480, timesig: [4, 4], tempos: [{tick: 0, usq: 500000, sec: 0}], tracks: [{name: "t", notes: [{t: 0, d: 480, p: 60, v: 80}]}]};
       S.songKey = "midi/test.mid"; S.trackState = [{muted: false, solo: false}]; S.songEndTick = 4 * 480; S.playCursor = 0;
       globalThis.__navAS = navigator.audioSession; navigator.audioSession = {type: "ambient"};
       globalThis.__deadCtx = {state: "interrupted", currentTime: 7, resume: () => new Promise(() => {}), close: async () => {}};
       S.audio = __deadCtx; gestureActive = () => true;`);
  try {
    run(`globalThis.__p = 0; play(0, {noCountIn: true}).then(() => __p++, e => { globalThis.__perr = String(e); __p++; });`);
    for (let i = 0; i < 300 && !app.run("globalThis.__p"); i++) { app.tick(50); await new Promise(r => setImmediate(r)); }
    assert.equal(app.run("globalThis.__perr || ''"), "");
    assert.equal(app.run("S.playing"), true, "the transport started");
    assert.notEqual(app.run("S.audio === __deadCtx"), true, "the dead engine was rebuilt inside the tap");
    assert.equal(app.run("navigator.audioSession.type"), "playback", "and the music still has the playback session (ambient = muted by the ring switch)");
  } finally { run(`stop(); navigator.audioSession = __navAS;`); }
});

test("header brand (#1849): one look in every app — mascot 32px, NIGHT // ROLL in gold mono 17px, the app's name after, mascot alone when narrow", () => {
  const css = readFileSync(path.join(root, "css/app.css"), "utf8");
  const brand = css.match(/\n  \.brand \{([^}]*)\}/)[1];
  for (const rule of ["font-family: var(--mono)", "font-size: 1.0625rem", "font-weight: 600", "letter-spacing: 2px", "color: var(--gold)"]) assert.ok(brand.includes(rule), rule);
  assert.match(css, /\.brandmark \{ width: 32px; height: 32px;/, "the mascot at NightRollUI BrandBar's 32");
  assert.match(css, /\.brand \.brandslash \{ color: var\(--dim\); \}/);
  assert.match(css, /\.brand \.brandapp \{ color: var\(--text\);/);
  assert.match(css, /@media \(max-width: 600px\) \{ \.brand \.brandword \{ display: none; \} \}/, "a narrow row keeps the mascot alone");
  const html = readFileSync(path.join(root, "index.html"), "utf8");
  assert.match(html, /<div class="brand"><img class="brandmark" src="icons\/mark.svg" alt="" width="32" height="32"><span class="brandword">NIGHT <span class="brandslash">\/\/<\/span> ROLL<\/span><\/div>/, "the web app: NIGHT // ROLL alone");
  const js = readFileSync(path.join(root, "src/player/player.js"), "utf8");
  const paint = js.slice(js.indexOf("export function playerBrandPaint"), js.indexOf("// ---- wiring"));
  assert.match(paint, /appName\.textContent = "RETRO PLAYER"/);
  assert.match(paint, /word\.append\("NIGHT ", slash, " ROLL", appName\)/);
  assert.match(paint, /img\.width = 32; img\.height = 32/);
});

// ---- Settings › iCloud (nr docs/plans/2026-12-04-icloud-sync.md slice 2): the page's half. The shell's half (the set
// id again, the shelf, the journal, the switch) is tested in app-player tools/cloud-test.sh.
const cloudShell = () => {
  const calls = [], fsCalls = [], files = {};
  const st = {on: false, state: "off", gamesInCloud: 0, onDevice: 0, uploading: 0, waiting: 0};
  const Cloud = {
    start: async () => { calls.push(["start"]); return {...st}; },
    status: async () => { calls.push(["status"]); return {...st}; },
    setOn: async a => { calls.push(["setOn", a.on]); st.on = !!a.on; st.state = a.on ? "ready" : "off"; return {...st}; },
    put: async a => { calls.push(["put", a.token]); st.waiting++; return {}; },
    report: async () => { calls.push(["report"]); return {text: "Sync report\nthis device: abcd1234"}; },
  };
  const unb64 = d => Uint8Array.from(Buffer.from(d, "base64"));
  const Filesystem = {
    writeFile: async a => { fsCalls.push(["write", a.path, a.directory, a.encoding ? a.data.length : unb64(a.data).length]); files[a.path] = a.encoding ? new TextEncoder().encode(a.data) : unb64(a.data); return {}; },
    appendFile: async a => { fsCalls.push(["append", a.path, a.directory, unb64(a.data).length]); const add = unb64(a.data), old = files[a.path] || new Uint8Array(0); const n = new Uint8Array(old.length + add.length); n.set(old); n.set(add, old.length); files[a.path] = n; return {}; },
  };
  return {calls, fsCalls, files, st, Capacitor: {isNativePlatform: () => true, Plugins: {Cloud, Filesystem}}};
};
const turns = async () => { for (let i = 0; i < 80; i++) await new Promise(r => setImmediate(r)); };

test("iCloud: the set id is the shell's (night-roll-ear SetID's pinned vector); names are made safe, NFC, and two files of one name become two names", async () => {
  const app = await createApp({edition: "player"});
  const sha = s => app.run(`sha256Hex(new TextEncoder().encode(${JSON.stringify(s)}))`);
  app.context.__f = [{name: "sub/b.spc", sha: await sha("BB")}, {name: "a.nsf", sha: await sha("AAA")}];
  assert.equal(await app.run("cloudSetId(__f)"), "b85eaaa5d87a87f967b98f0b0bd8a03d", "the same id the Swift test pins");
  app.context.__f = app.context.__f.slice().reverse();
  assert.equal(await app.run("cloudSetId(__f)"), "b85eaaa5d87a87f967b98f0b0bd8a03d", "order-free");
  assert.equal(app.run(`cloudName("a/b\\tc")`), "a_b_c");
  assert.equal(app.run(`cloudName("..")`), "_..");
  const enc = s => new TextEncoder().encode(s);
  app.context.__g = [{name: "café.nsf", bytes: enc("x")}, {name: "01.spc", bytes: enc("one")}, {name: "01.spc", bytes: enc("one")}, {name: "01.spc", bytes: enc("two")}];
  const g = j(await app.run("cloudGameFiles(__g).then(fs => fs.map(f => f.name))"));
  assert.deepEqual(g, ["café.nsf", "01.spc", "01 (2).spc"], "NFC; the same bytes twice are one file; other bytes get (2)");
  app.context.__k = [{name: "A.spc", bytes: enc("a")}, {name: "a.spc", bytes: enc("b")}];
  assert.deepEqual(j(await app.run("cloudGameFiles(__k).then(fs => fs.map(f => f.name))")), ["A.spc", "a (2).spc"], "names differing only by case are two names");
  app.context.__h = [{name: "café.nsf", bytes: enc("x")}];
  app.context.__i = [{name: "café.nsf", bytes: enc("x")}];
  assert.equal(await app.run("cloudGameFiles(__h).then(cloudSetId)"), await app.run("cloudGameFiles(__i).then(cloudSetId)"), "NFD and NFC names: one game");
});

test("iCloud: a game is staged in 4 MB pieces, stage.json last, in the shell's Caches/cloud-out; the bytes arrive whole", async () => {
  const app = await createApp({edition: "player"});
  const sh = cloudShell();
  const big = new Uint8Array(9 * 1024 * 1024 + 5); for (let i = 0; i < big.length; i += 997) big[i] = i % 251;
  app.context.__fs = sh.Capacitor.Plugins.Filesystem;
  app.context.__game = {id: "x".repeat(32), title: "T", system: "nes", songs: 3, files: [{name: "big.nsf", bytes: big}, {name: "a.m3u", bytes: new Uint8Array(0)}]};
  const stage = j(await app.run(`cloudStageGame(__fs, "gtest-1", __game)`));
  assert.deepEqual(sh.fsCalls.map(c => [c[0], c[1], c[2]]), [
    ["write", "cloud-out/gtest-1/f0", "CACHE"], ["append", "cloud-out/gtest-1/f0", "CACHE"], ["append", "cloud-out/gtest-1/f0", "CACHE"],
    ["write", "cloud-out/gtest-1/f1", "CACHE"], ["write", "cloud-out/gtest-1/stage.json", "CACHE"]], "pieces, then the manifest last");
  assert.ok(sh.fsCalls.filter(c => c[0] !== "write" || !c[1].endsWith(".json")).every(c => c[3] <= 4 * 1024 * 1024), "no piece over 4 MB");
  assert.deepEqual(Buffer.from(sh.files["cloud-out/gtest-1/f0"]), Buffer.from(big), "reassembled exactly");
  assert.deepEqual(stage.files, [{name: "big.nsf", path: "f0", size: big.length}, {name: "a.m3u", path: "f1", size: 0}]);
  assert.deepEqual(JSON.parse(new TextDecoder().decode(sh.files["cloud-out/gtest-1/stage.json"])), {v: 1, id: "x".repeat(32), title: "T", system: "nes", songs: 3, files: stage.files});
  assert.match(app.run("cloudToken()"), /^g[0-9a-z-]{1,64}$/, "a token the shell accepts");
});

test("iCloud: the album an import brought in goes up with the files openChipAlbum opened — only with the switch on, never without the shell, and the import never waits for it", async () => {
  const app = await importApp();
  // openChipAlbum keeps the files that made the game (music, libraries, playlists) on the session
  const files = [["01 Opening.spc", "Opening"], ["02 Field.spc", "Field"]].map(([name, t]) => ({name, bytes: spcTagged("Alpha Quest", t)}));
  app.context.__b = files.concat([{name: "alpha.m3u", bytes: new TextEncoder().encode("02 Field.spc\n")}]);
  assert.equal(await app.run("importTagged(__b).then(importAlbums).then(as => openChipAlbum(as[0]))"), true);
  assert.deepEqual(j(app.run("S.nsfSess.cloudFiles.map(f => f.name)")), ["01 Opening.spc", "02 Field.spc", "alpha.m3u"]);
  // no shell: nothing queued
  assert.equal(app.run(`cloudAfterImport(S.nsfSess, {label: "Alpha Quest", ok: 2})`), false);
  // the shell, switch off: asked once, nothing staged, the queue let go
  const sh = cloudShell();
  app.context.window.Capacitor = sh.Capacitor;
  assert.equal(app.run(`cloudAfterImport(S.nsfSess, {label: "Alpha Quest", ok: 2})`), true);
  await turns();
  assert.deepEqual(sh.calls, [["status"]]);
  assert.equal(sh.fsCalls.length, 0, "off: nothing written");
  assert.equal(app.run("S.cloud.queue.length"), 0);
  // on but signed out of iCloud: nothing staged (no second copy waiting in Caches with no end)
  sh.st.on = true; sh.st.state = "signedOut"; app.run("S.cloud.status = null");
  app.run(`cloudAfterImport(S.nsfSess, {label: "Alpha Quest", ok: 2})`);
  await turns();
  assert.equal(sh.fsCalls.length, 0, "signed out: nothing written");
  // on: staged and handed over, under the files' set id, the game's title, system and song count
  await app.run("cloudSetOn(true)");
  app.run(`cloudAfterImport(S.nsfSess, {label: "Alpha Quest", ok: 2})`);
  await turns();
  const put = sh.calls.find(c => c[0] === "put");
  assert.ok(put, "Cloud.put: " + JSON.stringify(sh.calls));
  const stage = JSON.parse(new TextDecoder().decode(sh.files["cloud-out/" + put[1] + "/stage.json"]));
  assert.equal(stage.title, "Alpha Quest");
  assert.equal(stage.system, "snes");
  assert.equal(stage.songs, 2);
  assert.deepEqual(stage.files.map(f => f.name), ["01 Opening.spc", "02 Field.spc", "alpha.m3u"]);
  app.context.__c = app.run("S.nsfSess.cloudFiles");
  assert.equal(stage.id, await app.run("cloudGameFiles(__c).then(cloudSetId)"));
  // impQueueRun hands every album that came in (and only those) to it
  const src = readFileSync(path.join(root, "src/import/capture.js"), "utf8");
  assert.match(src, /if \(a\.st === "done"\) cloudAfterImport\(S\.nsfSess, a\);/);
});

test("iCloud: impQueueRun hands each album that came in to the cloud, after its songs — a failed album is not sent", async () => {
  const app = await resumeApp();
  const sh = cloudShell(); sh.st.on = true; sh.st.state = "ready";
  app.context.window.Capacitor = sh.Capacitor;
  app.run(`__sent = []; cloudAfterImport = (sess, a) => { __sent.push([a.label, a.ok, (sess.cloudFiles || []).length]); return true; };
    __open2 = async a => { const ok = await __openAlbum(a); S.nsfSess.cloudFiles = a.files; return a.label === "Broken" ? false : ok; };`);
  await app.run(`impQueueRun([__album("Alpha", 2), __album("Broken", 1), __album("Beta", 3)], __open2)`);
  assert.deepEqual(j(app.run("__sent")), [["Alpha", 2, 2], ["Beta", 3, 3]]);
});

test("iCloud: Settings shows the switch, the status line and Copy sync report only when the shell has iCloud; nothing asks iCloud at launch", async () => {
  // the harness makes a stub for any id asked for: the Settings body's own nodes are walked instead
  const find = (a, id) => a.run(`(function f(n) { if (n.id === ${JSON.stringify(id)}) return n; for (const c of n.children || []) { const r = f(c); if (r) return r; } return null; })(document.getElementById("playerbody"))`);
  const plain = await createApp({edition: "player"});
  plain.run(`playerSheetOpen("settings")`);
  assert.equal(find(plain, "pcloudline"), null, "no shell, no iCloud section");
  const sh = cloudShell();
  const app = await createApp({edition: "player", window: {Capacitor: sh.Capacitor}});
  await turns();
  assert.deepEqual(sh.calls, [], "the launch path asks the shell nothing (it is woken 3 s later)");
  app.tick(3100); await turns();
  assert.deepEqual(sh.calls, [["start"]], "woken after the Library is up");
  app.run(`playerSheetOpen("settings")`);
  await turns();
  assert.match(find(app, "pcloudline").textContent, /^Off — your library stays on this device only\.$/);
  assert.equal(find(app, "pcloudoff").getAttribute("aria-pressed"), "true");
  find(app, "pcloudon").dispatchEvent({type: "click"});
  await turns();
  assert.deepEqual(sh.calls.filter(c => c[0] === "setOn"), [["setOn", true]]);
  assert.equal(app.run("S.cloud.status.on"), true);
  assert.equal(find(app, "pcloudon").getAttribute("aria-pressed"), "true", "redrawn on");
  assert.match(find(app, "pcloudline").textContent, /^On — your games go to iCloud as they come in\.$/);
  find(app, "pcloudreport").dispatchEvent({type: "click"});
  await turns();
  assert.match(find(app, "pcloudreporttext").textContent, /this device: abcd1234/, "the report is shown for a screenshot");
});

test("iCloud: the status line says what is happening, in plain words", async () => {
  const app = await createApp({edition: "player"});
  const line = (st, pending) => app.run(`cloudStatusLine(${JSON.stringify(st)}, ${pending || 0})`);
  assert.equal(line(null), "Checking iCloud…");
  assert.equal(line({on: false}), "Off — your library stays on this device only.");
  assert.equal(line({on: true, state: "ready", waiting: 2, uploading: 1}), "Sending 3 games to iCloud…");
  assert.equal(line({on: true, state: "ready"}, 1), "Sending 1 game to iCloud…", "a game still being written counts");
  assert.equal(line({on: true, state: "ready", gamesInCloud: 212}), "Everything is in iCloud · 212 games");
  assert.equal(line({on: true, state: "ready", gamesInCloud: 0}), "On — your games go to iCloud as they come in.");
  assert.match(line({on: true, state: "signedOut"}), /Not signed in to iCloud/);
  assert.match(line({on: true, state: "unavailable"}), /isn't available/);
});

test("iCloud: the Ask action — on, off, status, report; refused outside the Retro app; a bad op says the choices", async () => {
  const app = await createApp({edition: "player"});
  let r = j(await app.run(`runActions([{action: "icloud", args: {op: "on"}}], true)`));
  assert.ok(r.failed, "no shell: refused");
  assert.match(r.failed.message, /only in the Retro Player app/);
  const sh = cloudShell();
  app.context.window.Capacitor = sh.Capacitor;
  r = j(await app.run(`runActions([{action: "icloud", args: {op: "on"}}], true)`));
  assert.ok(!r.failed, JSON.stringify(r));
  assert.deepEqual(sh.calls, [["setOn", true]]);
  assert.match(r.lines.join(" "), /iCloud: On — your games go to iCloud/);
  r = j(await app.run(`runActions([{action: "icloud", args: {op: "report"}}], true)`));
  assert.match(r.lines.join(" "), /this device: abcd1234/);
  r = j(await app.run(`runActions([{action: "icloud", args: {op: "off"}}], true)`));
  assert.deepEqual(sh.calls.at(-1), ["setOn", false]);
  r = j(await app.run(`runActions([{action: "icloud", args: {op: "maybe"}}], true)`));
  assert.match(r.failed.message, /on, off, status, report or download/);
});

// ---- Settings › iCloud slice 4 (nr docs/plans/2026-12-04-icloud-sync.md): the games already in the Library go up too
const bfShell = () => { // cloudShell + what slice 4 asks: known (what went up from here), unstage, rmdir — the shell's half acts as the real one does
  const sh = cloudShell(), sent = {}, unstaged = [], rmdirs = [];
  sh.st.on = true; sh.st.state = "ready";
  const C = sh.Capacitor.Plugins.Cloud, F = sh.Capacitor.Plugins.Filesystem;
  C.known = async a => { sh.calls.push(["known", !!(a && a.clean)]); return {sent: {...sent}, staged: []}; };
  C.put = async a => { sh.calls.push(["put", a.token]); const s = JSON.parse(new TextDecoder().decode(sh.files["cloud-out/" + a.token + "/stage.json"])); if (s.folder) sent[s.folder] = s.sig; return {}; };
  C.unstage = async a => { unstaged.push(a.folder); return {}; };
  F.rmdir = async a => { rmdirs.push(a.path); for (const k of Object.keys(sh.files)) if (k.startsWith(a.path + "/")) delete sh.files[k]; return {}; };
  return {...sh, sent, unstaged, rmdirs, stages: () => sh.calls.filter(c => c[0] === "put").map(c => JSON.parse(new TextDecoder().decode(sh.files["cloud-out/" + c[1] + "/stage.json"])))};
};
const stub = (title, src, order) => JSON.stringify({capture: true, title, src, order, ppq: 96, timesig: [4, 4], tempos: [], tracks: [], tracksRef: 0});
const bfLibrary = () => ({ // four imported games: a whole-soundtrack NSF, a per-file SPC set, a Genesis set (no files kept), and one to remove
  "ff1roll-draft-albums/nes/alpha/opening.mid": stub("Opening", "Alpha Quest.nsf#1", 1),
  "ff1roll-draft-albums/nes/alpha/field-night.mid": stub("Field, Night - Two", "Alpha Quest.nsf#3", 2),
  "ff1roll-draft-albums/snes/beta/theme.mid": stub("Theme", "01 Theme.spc", 1),
  "ff1roll-draft-albums/snes/beta/boss.mid": stub("Boss", "02 Boss.spc", 2),
  "ff1roll-draft-albums/genesis/gamma/intro.mid": stub("Intro", "01 Intro.vgm", 1),
  "ff1roll-draft-albums/nes/delta/song.mid": stub("Song", "Delta.nsf#1", 1),
});
const bfApp = async (extra) => {
  const idb = makeFakeIdb();
  const app = await createApp({edition: "player", idb, storage: {...bfLibrary(), ...((extra && extra.storage) || {})}});
  const bytes = n => { const b = new Uint8Array(n); for (let i = 0; i < n; i++) b[i] = (i * 7 + n) % 256; return b; };
  app.context.__alpha = (extra && extra.alpha) || new Uint8Array(makeTestNSF()); app.context.__s1 = spcTagged("Beta", "Theme"); app.context.__s2 = spcTagged("Beta", "Boss"); app.context.__delta = new Uint8Array(makeTestNSF()).map((b, i) => i === 200 ? 1 : b);
  await app.run(`(async () => {
    await idbNsfPutNow("alpha", __alpha, {opening: {n: 1, secs: 30}, "field-night": {n: 3, secs: 40}}, "nsf");
    await idbNsfPutNow("beta", null, {theme: {n: 1, secs: 20, bytes: __s1}, boss: {n: 1, secs: 25, bytes: __s2}}, "spc");
    await idbNsfPutNow("gamma", null, {intro: {n: 1, secs: 10}}, "vgm");
    await idbNsfPutNow("delta", __delta, {song: {n: 1, secs: 9}}, "nsf");
  })()`);
  return app;
};
const until = async (app, expr, what) => { for (let i = 0; i < 400; i++) { if (app.run(expr)) return; await new Promise(r => setImmediate(r)); } assert.fail("timed out waiting for " + what); };
const bfDone = "S.cloud.backfill && !S.cloud.backfill.todo && !S.cloud.busy";

test("iCloud backfill: a Library game is rebuilt from what the device keeps — the soundtrack file by its own name, each song's own file, the library files, a playlist of his titles in the game's order", async () => {
  const app = await createApp({edition: "player"});
  const enc = s => new TextEncoder().encode(s);
  const nsfB = new Uint8Array(makeTestNSF()), gbsB = new Uint8Array([0x47, 0x42, 0x53, 1, 2, 3]), psf = t => new Uint8Array([0x50, 0x53, 0x46, 1, ...enc(t)]);
  app.context.__nsfB = nsfB;
  app.context.__nsf = {rec: {bytes: nsfB, chip: "nsf", tracks: {opening: {n: 1, secs: 30}, "field-night": {n: 3, secs: 40}, gone: {n: 4}}},
    game: {folder: "nes/alpha", title: "Alpha - Quest", songs: [["Opening", "albums/nes/alpha/opening.mid"], ["Field", "albums/nes/alpha/field-night.mid"]], effects: []},
    stubs: {"albums/nes/alpha/opening.mid": {title: "Opening", src: "Alpha Quest.nsf#1"}, "albums/nes/alpha/field-night.mid": {title: "Field, Night - Two", src: "Alpha Quest.nsf#3"}}};
  const files = j(app.run(`cloudLibraryFiles(__nsf.game, __nsf.rec, k => __nsf.stubs[k]).map(f => ({name: f.name, text: new TextDecoder().decode(f.bytes), same: f.bytes.length === __nsfB.length && f.bytes.every((b, i) => b === __nsfB[i])}))`));
  assert.deepEqual(files.map(f => f.name), ["Alpha Quest.nsf", "alpha.m3u"], "the file by the name the import saw; a song no longer in the game is not listed");
  assert.equal(files[0].same, true, "the bytes the device kept");
  app.context.__m3u = files[1].text;
  assert.match(files[1].text, /^# Night Roll Retro Player: rebuilt from the Library/, "marked as rebuilt (a later reader can tell it from a rip's playlist)");
  assert.deepEqual(j(app.run("parseM3u(__m3u)")), [{file: "Alpha Quest.nsf", n: 1, title: "Opening", len: 0}, {file: "Alpha Quest.nsf", n: 3, title: "Field, Night - Two", len: 0}],
    "his titles exactly, slots and order, read back by the import's own reader; no length, so the other device measures each song as any import does");
  // another console's game of the same slug wrote the record: its file is not an NSF — nothing is sent
  app.context.__wrong = {...app.context.__nsf, rec: {...app.context.__nsf.rec, bytes: gbsB}};
  assert.equal(app.run(`cloudLibraryFiles(__wrong.game, __wrong.rec, k => __wrong.stubs[k])`), null);
  // GBS: 0-based slots and title first, as Game Boy rips write them
  app.context.__gbsB = gbsB;
  app.context.__gbs = {rec: {bytes: gbsB, chip: "gbs", tracks: {a: {n: 1}, b: {n: 2}}}, game: {folder: "game-boy/g", title: "G", songs: [["B - Boss (Day - Night)", "albums/game-boy/g/b.mid"], ["A", "albums/game-boy/g/a.mid"]]}};
  const g = j(app.run(`cloudLibraryFiles(__gbs.game, __gbs.rec, k => null).map(f => ({name: f.name, text: new TextDecoder().decode(f.bytes)}))`));
  assert.deepEqual(g.map(f => f.name), ["g.gbs", "g.m3u"], "no draft.src (a capture from before it): <slug>.<ext>");
  app.context.__m3u = g[1].text;
  assert.deepEqual(j(app.run("parseM3u(__m3u)")).map(e => [e.n, e.title]), [[2, "B – Boss (Day - Night)"], [1, "A"]], "the game's order, slots as the app counts them; a GBS title loses only the dash the reader would split on");
  // a per-file set with its library: each song's own file, the library, a plain playlist in the game's order
  app.context.__psf = {rec: {chip: "psf", tracks: {two: {n: 1, bytes: psf("P2")}, one: {n: 1, bytes: psf("P1")}}, libs: {"game.psflib": enc("LIB")}},
    game: {folder: "ps1/p", title: "P", songs: [["One", "albums/ps1/p/one.mid"], ["Two", "albums/ps1/p/two.mid"]]},
    stubs: {"albums/ps1/p/one.mid": {src: "01 One.minipsf"}, "albums/ps1/p/two.mid": {src: "02 Two.minipsf"}}};
  const p = j(app.run(`cloudLibraryFiles(__psf.game, __psf.rec, k => __psf.stubs[k]).map(f => ({name: f.name, text: new TextDecoder().decode(f.bytes)}))`));
  assert.deepEqual(p.map(f => [f.name, f.text.slice(-2)]), [["01 One.minipsf", "P1"], ["02 Two.minipsf", "P2"], ["game.psflib", "IB"], ["p.m3u", "f\n"]]);
  assert.match(p[3].text, /\n01 One\.minipsf\n02 Two\.minipsf\n$/);
  // two different files of one name (a slash made safe, case): the playlist names them as they are staged
  app.context.__dup = {rec: {chip: "psf", tracks: {x: {n: 1, bytes: psf("X")}, y: {n: 1, bytes: psf("Y")}}}, game: {folder: "ps1/d", title: "D", songs: [["X", "albums/ps1/d/x.mid"], ["Y", "albums/ps1/d/y.mid"]]},
    stubs: {"albums/ps1/d/x.mid": {src: "a/b.minipsf"}, "albums/ps1/d/y.mid": {src: "A_b.minipsf"}}};
  const dup = j(app.run(`cloudLibraryFiles(__dup.game, __dup.rec, k => __dup.stubs[k]).map(f => ({name: f.name, text: new TextDecoder().decode(f.bytes)}))`));
  assert.deepEqual(dup.map(f => f.name), ["a_b.minipsf", "A_b (2).minipsf", "d.m3u"]);
  assert.match(dup[2].text, /\na_b\.minipsf\nA_b \(2\)\.minipsf\n$/);
  app.context.__m3u = p[3].text;
  assert.deepEqual(j(app.run("parsePlaylist(__m3u)")), ["01 One.minipsf", "02 Two.minipsf"]);
  // nothing kept (a Genesis set keeps no files; a MIDI import has no record): nothing to send
  assert.equal(app.run(`cloudLibraryFiles({folder: "genesis/x", title: "X", songs: [["I", "albums/genesis/x/i.mid"]]}, {chip: "vgm", tracks: {i: {n: 1}}}, k => null).length`), 0);
  assert.equal(app.run(`cloudLibraryFiles({folder: "other/m", title: "M", songs: []}, null, k => null).length`), 0);  assert.equal(app.run(`cloudImportFolder("nes/alpha")`), true);
  assert.equal(app.run(`cloudImportFolder("imports/old")`), true, "the legacy imports/ folder");
  assert.equal(app.run(`cloudImportFolder("local/alpha")`), false, "a MIDI folder: its slug may be a console game's record");
});

test("iCloud backfill: switched on, every game already in the Library goes up one at a time, marked with its folder and songs; a removed game never goes; the next wake sends nothing again", async () => {
  const app = await bfApp();
  assert.deepEqual(j(app.run("playerGames().filter(g => g.local).map(g => g.folder).sort()")), ["genesis/gamma", "nes/alpha", "nes/delta", "snes/beta"]);
  // a game under another console with the same slug as a record of a different chip: that record is not its files
  app.run(`songLS.setItem("ff1roll-draft-albums/snes/alpha/opening.mid", ${JSON.stringify(stub("Opening", "Alpha.spc", 1))})`);
  app.run(`playerRemoveGame(playerGames().find(g => g.folder === "nes/delta"))`); // its record stays in IndexedDB: the backfill must not read the store's keys
  const sh = bfShell();
  app.context.window.Capacitor = sh.Capacitor;
  await app.run("cloudWake()");
  await until(app, bfDone, "the backfill");
  const st = sh.stages();
  assert.deepEqual(st.map(s => s.folder), ["nes/alpha", "snes/beta"], "one game at a time, in folder order; Genesis kept no files; the removed game never; snes/alpha is not nes/alpha's record");
  assert.equal(st[0].title, "Alpha");
  assert.equal(st[0].system, "nes");
  assert.equal(st[0].songs, 2);
  assert.deepEqual(st[0].files.map(f => f.name), ["Alpha Quest.nsf", "alpha.m3u"]);
  assert.deepEqual(st[1].files.map(f => f.name), ["01 Theme.spc", "02 Boss.spc", "beta.m3u"]);
  assert.equal(st[0].sig, await app.run(`cloudGameSig(["albums/nes/alpha/field-night.mid", "albums/nes/alpha/opening.mid"])`), "the folder's songs");
  assert.equal(Buffer.from(sh.files["cloud-out/" + sh.calls.find(c => c[0] === "put")[1] + "/f0"]).equals(Buffer.from(app.context.__alpha)), true, "the bytes the device kept, whole");
  const put1 = sh.calls.filter(c => c[0] === "put")[1][1];
  app.context.__staged = st[1].files.map(f => ({name: f.name, bytes: sh.files["cloud-out/" + put1 + "/" + f.path]}));
  assert.equal(st[1].id, await app.run("cloudGameFiles(__staged).then(cloudSetId)"), "the set id of the files staged (the shell checks it again)");
  assert.deepEqual(sh.calls.filter(c => c[0] === "known"), [["known", true]], "planned once, partial stages cleared first");
  assert.ok(!sh.fsCalls.some(c => c[1].includes("delta")), "nothing of the removed game written");
  const report = await app.run("cloudReport()");
  assert.match(report, /Library backup: 4 of 4 handled this launch, 2 sent, 2 with no files kept/);
  assert.doesNotMatch(report, /Alpha|Beta|Theme/, "the report never names a game");
  assert.equal(app.run(`localStorage.getItem("nr-cloud-try")`), null, "no tries left behind after a game went up");
  // the next wake (a return to the app, or a relaunch): what went up is known by the shell, nothing goes again
  await app.run("cloudWake()");
  await until(app, bfDone, "the second look");
  assert.equal(sh.calls.filter(c => c[0] === "put").length, 2, "nothing sent twice");
  // a song more in a game (a later import into it): that game goes up again, as a new set
  app.run(`songLS.setItem("ff1roll-draft-albums/snes/beta/ending.mid", ${JSON.stringify(stub("Ending", "03 Ending.spc", 3))})`);
  app.context.__s3 = spcTagged("Beta", "Ending");
  await app.run(`idbNsfPutNow("beta", null, {ending: {n: 1, secs: 5, bytes: __s3}}, "spc")`);
  await app.run("cloudWake()");
  await until(app, bfDone, "the third look");
  assert.deepEqual(sh.stages().map(s => s.folder), ["nes/alpha", "snes/beta", "snes/beta"]);
  assert.deepEqual(sh.stages()[2].files.map(f => f.name), ["01 Theme.spc", "02 Boss.spc", "03 Ending.spc", "beta.m3u"]);
});

test("iCloud backfill: a game removed while it is being written stops, its half-written copy goes, and it is never handed over; a staged copy the shell has not put up yet is taken back", async () => {
  const big = new Uint8Array(9 * 1024 * 1024); for (let i = 0; i < big.length; i += 4093) big[i] = 7; big.set(makeTestNSF());
  const app = await bfApp({alpha: big});
  const sh = bfShell();
  let removed = false;
  const append = sh.Capacitor.Plugins.Filesystem.appendFile;
  sh.Capacitor.Plugins.Filesystem.appendFile = async a => { const r = await append(a); if (!removed) { removed = true; app.run(`playerRemoveGame(playerGames().find(g => g.folder === "nes/alpha"))`); } return r; };
  app.context.window.Capacitor = sh.Capacitor;
  await app.run("cloudWake()");
  await until(app, bfDone, "the backfill");
  assert.ok(removed, "removed between two pieces");
  assert.deepEqual(sh.stages().map(s => s.folder), ["nes/delta", "snes/beta"], "the removed game was never handed over; the next ones went");
  assert.equal(sh.rmdirs.length, 1, "its half-written folder taken away");
  assert.ok(!Object.keys(sh.files).some(k => k.startsWith(sh.rmdirs[0] + "/")), "nothing of it left in Caches");
  assert.deepEqual(sh.unstaged, ["nes/alpha"], "the shell is told to drop anything of it it has not put up");
  assert.match(await app.run("cloudReport()"), /2 sent/);
});

test("iCloud backfill: a game the app was killed in three times is set aside and said; an import running makes it wait; off or no iCloud, nothing is read", async () => {
  // killed while writing Alpha three times (the try is counted before the record is read): set aside, the rest goes
  let app = await bfApp({storage: {"nr-cloud-try": JSON.stringify({"nes/alpha": 3, "snes/beta": 1})}});
  let sh = bfShell();
  app.context.window.Capacitor = sh.Capacitor;
  await app.run("cloudWake()");
  await until(app, bfDone, "the backfill");
  assert.deepEqual(sh.stages().map(s => s.folder), ["nes/delta", "snes/beta"], "under three tries: tried again");
  assert.match(await app.run("cloudReport()"), /set aside after 3 tries \(they go up when imported again\): 1/);
  assert.deepEqual(JSON.parse(app.run(`localStorage.getItem("nr-cloud-try")`)), {"nes/alpha": 3}, "a game that went up leaves the count");
  // an import running: the backfill waits (its albums go up through the import's own path); it carries on after
  app = await bfApp();
  sh = bfShell();
  app.context.window.Capacitor = sh.Capacitor;
  app.run("S.impQueue = {done: false}");
  await app.run("cloudWake()");
  for (let i = 0; i < 50; i++) await new Promise(r => setImmediate(r));
  assert.equal(sh.calls.filter(c => c[0] === "known" || c[0] === "put").length, 0, "nothing read while an import runs");
  app.run("S.impQueue.done = true");
  await app.run("cloudWake()");
  await until(app, bfDone, "the backfill after the import");
  assert.equal(sh.stages().length, 3);
  // off, signed out: nothing asked, nothing read
  for (const [on, state] of [[false, "off"], [true, "signedOut"]]) {
    app = await bfApp();
    sh = bfShell(); sh.st.on = on; sh.st.state = state;
    app.context.window.Capacitor = sh.Capacitor;
    await app.run("cloudWake()");
    for (let i = 0; i < 50; i++) await new Promise(r => setImmediate(r));
    assert.deepEqual(sh.calls.map(c => c[0]), ["start"], state + ": only the wake");
    assert.equal(sh.fsCalls.length, 0);
  }
  // a shell from before slice 4 (no known): nothing goes, nothing breaks
  app = await bfApp();
  sh = bfShell(); delete sh.Capacitor.Plugins.Cloud.known;
  app.context.window.Capacitor = sh.Capacitor;
  await app.run("cloudWake()");
  for (let i = 0; i < 50; i++) await new Promise(r => setImmediate(r));
  assert.equal(sh.fsCalls.length, 0);
});

test("iCloud backfill: the status line counts the Library going up; a queued import of a removed game is dropped", async () => {
  const app = await createApp({edition: "player"});
  const line = (st, pending, bf) => app.run(`cloudStatusLine(${JSON.stringify(st)}, ${pending || 0}, ${JSON.stringify(bf || null)})`);
  assert.equal(line({on: true, state: "ready", waiting: 1}, 0, {total: 212, done: 3, todo: []}), "Putting your Library in iCloud · 3 of 212 games…");
  assert.equal(line({on: true, state: "ready", gamesInCloud: 5}, 0, {total: 5, done: 5, todo: null}), "Everything is in iCloud · 5 games", "finished: the plain line");
  assert.equal(line({on: false}, 0, {total: 5, done: 1, todo: []}), "Off — your library stays on this device only.");
  app.run(`S.cloud.queue.push({files: [1], folder: "nes/x"}, {files: [2], folder: "nes/y"}); cloudForget("nes/x")`);
  assert.deepEqual(j(app.run("S.cloud.queue.map(g => g.folder)")), ["nes/y"]);
  assert.equal(app.run(`S.cloud.gone.has("nes/x")`), true);
});

test("iCloud backfill: a game iCloud refused as written is not sent again until it changes; iCloud behind makes it wait; a game set aside is tried again once imported again", async () => {
  // refused (the shell's known.refused): skipped and counted, never written again
  let app = await bfApp();
  let sh = bfShell();
  const sigA = await app.run(`cloudGameSig(["albums/nes/alpha/field-night.mid", "albums/nes/alpha/opening.mid"])`);
  const known = sh.Capacitor.Plugins.Cloud.known;
  sh.Capacitor.Plugins.Cloud.known = async a => ({...(await known(a)), refused: {"nes/alpha": sigA}});
  app.context.window.Capacitor = sh.Capacitor;
  await app.run("cloudWake()");
  await until(app, bfDone, "the backfill");
  assert.deepEqual(sh.stages().map(s => s.folder), ["nes/delta", "snes/beta"]);
  assert.match(await app.run("cloudReport()"), /refused by iCloud as written \(not sent again until the game changes\): 1/);
  // iCloud behind (3 games staged or not confirmed): nothing more is written until it catches up
  app = await bfApp();
  sh = bfShell(); sh.st.waiting = 3;
  app.context.window.Capacitor = sh.Capacitor;
  await app.run("cloudWake()");
  for (let i = 0; i < 60; i++) await new Promise(r => setImmediate(r));
  assert.equal(sh.fsCalls.length, 0, "nothing staged while iCloud is behind");
  sh.st.waiting = 0;
  app.tick(15100);
  await until(app, bfDone, "the backfill once iCloud caught up");
  assert.equal(sh.stages().length, 3);
  // set aside, then imported again: the count goes, so the backfill tries it again
  app = await bfApp({storage: {"nr-cloud-try": JSON.stringify({"nes/alpha": 3})}});
  sh = bfShell();
  app.context.window.Capacitor = sh.Capacitor;
  app.run(`cloudAfterImport({slug: "alpha", chip: "nsf", cloudFiles: [{name: "x.nsf", bytes: new Uint8Array(0)}]}, {label: "Alpha", ok: 2})`);
  assert.equal(app.run(`localStorage.getItem("nr-cloud-try")`), null);
});

// ---- Settings › iCloud slice 3 (nr docs/plans/2026-12-04-icloud-sync.md): games only in iCloud come down. The shell's half
// (cloud rows, the download one game at a time, the "removed" lines) is tested in app-player tools/cloud-test.sh.
const dlShell = rows => { // bfShell + what slice 3 asks: list, download, imported, remove
  const sh = bfShell(), C = sh.Capacitor.Plugins.Cloud;
  sh.rows = rows || []; sh.lists = []; sh.downloads = []; sh.answers = []; sh.removed = [];
  C.list = async a => { sh.lists.push(a && a.folders ? a.folders.slice().sort() : null); return {rows: sh.rows.map(r => ({...r}))}; };
  C.download = async a => { sh.downloads.push(a.ids.slice()); for (const r of sh.rows) if (a.ids.includes(r.id)) r.state = "queued"; return {...sh.st, downloads: a.ids.length}; };
  C.imported = async a => { sh.answers.push(j(a)); return {...sh.st}; };
  C.remove = async a => { sh.removed.push(a.folder); return {recorded: true}; };
  return sh;
};
const crow = (id, title, extra) => ({id: id.padEnd(32, "0"), title, system: "nes", size: 1_500_000, songs: 3, plan: "auto", ...(extra || {})});

test("iCloud slice 3: the status line says a game is coming down — waiting for iCloud, downloading with its megabytes, then being brought in", async () => {
  const app = await createApp({edition: "player"});
  const line = st => app.run(`cloudStatusLine(${JSON.stringify(st)}, 0, null)`);
  assert.equal(line({on: true, state: "ready", downloads: 2}), "Waiting for iCloud to send 2 games…");
  assert.equal(line({on: true, state: "ready", downloads: 1, dlDone: 3_000_000, dlOf: 12_400_000}), "Downloading from iCloud · 3.0 of 12.4 MB…");
  assert.equal(line({on: true, state: "ready", downloads: 3, dlDone: 0, dlOf: 180_000_000}), "Downloading from iCloud · 0 of 180 MB… (2 more waiting)");
  assert.equal(line({on: true, state: "ready", downloads: 1, importing: true}), "Bringing a game in from iCloud…");
  assert.equal(line({on: true, state: "ready", downloads: 0, gamesInCloud: 4}), "Everything is in iCloud · 4 games", "nothing coming: the plain line");
  assert.equal(line({on: true, state: "signedOut", downloads: 2}).startsWith("Not signed in"), true, "why iCloud is not there comes first");
});

test("iCloud slice 3: the Library lists games only in iCloud as cloud rows — title, system, songs, size; a tap downloads; a removed one says so; one that failed says so; a search finds them", async () => {
  const sh = dlShell([crow("a1", "Zeta Saga"), crow("b2", "Removed Game", {plan: "removed"}), crow("c3", "Broken Game", {plan: "tap", state: "failed"}), crow("d4", "Huge Game", {plan: "tap", size: 180_000_000})]);
  const app = await bfApp();
  app.context.window.Capacitor = sh.Capacitor;
  await app.run("cloudWake()");
  await until(app, "S.cloud.rows && S.cloud.rows.length === 4", "the rows");
  app.run(`playerSheetOpen("library")`);
  const find = id => app.run(`(function f(n) { if (n.id === ${JSON.stringify(id)}) return n; for (const c of n.children || []) { const r = f(c); if (r) return r; } return null; })(document.getElementById("playerbody"))`);
  const box = find("playercloud");
  assert.ok(box, "a cloud section under the Library");
  const text = n => (n.textContent || "") + (n.children || []).map(text).join(" ");
  const all = text(box);
  assert.match(all, /IN ICLOUD/);
  assert.match(all, /Zeta Saga/);
  assert.match(all, /NES · 3 songs · 1\.5 MB/);
  assert.match(all, /Download · 1\.5 MB/);
  assert.match(all, /Removed from this (iPhone|iPad|device) — tap to bring it back/);
  assert.match(all, /Couldn't bring it in — tap to try again/);
  assert.match(all, /Download · 180 MB/);
  const rowsOf = n => (n.className || "").includes("pscloudrow") ? [n] : (n.children || []).flatMap(rowsOf);
  const rows = rowsOf(box);
  assert.equal(rows.length, 4);
  rows.find(r => text(r).includes("Huge Game")).children[0].dispatchEvent({type: "click"});
  await turns();
  assert.ok(sh.downloads.some(d => d.length === 1 && d[0] === crow("d4", "").id), "a tap asks for that game: " + JSON.stringify(sh.downloads));
  assert.ok(find("playercloud") && /Waiting for iCloud…/.test(text(find("playercloud"))), "its row says it is on its way");
  app.run(`S.player.search = "zeta"; playerSheetRender()`);
  assert.deepEqual(rowsOf(find("playercloud")).map(r => /Zeta/.test(text(r))), [true], "a search finds cloud rows by title");
});

test("iCloud slice 3: small games come down by themselves — never one removed here, one that failed, one whose title is already in the Library, nor while the Library is still going up; the Library's folders are sent with each list", async () => {
  const sh = dlShell([crow("a1", "Zeta Saga"), crow("b2", "Removed Game", {plan: "removed"}), crow("c3", "Big Game", {plan: "tap"}), crow("d4", "Alpha", {plan: "auto"}), crow("e5", "Failed Game", {plan: "tap", state: "failed"})]);
  const app = await bfApp();
  app.context.window.Capacitor = sh.Capacitor;
  await app.run("cloudWake()");
  await until(app, bfDone + " && S.cloud.rows", "the backfill and the rows");
  await until(app, "true", "settle");
  for (let i = 0; i < 40; i++) await new Promise(r => setImmediate(r));
  assert.deepEqual(sh.downloads, [[crow("a1", "").id]], "only the small new game: Alpha (nes) is already in the Library under that title");
  assert.deepEqual(j(sh.lists.filter(Boolean).at(-1)), ["genesis/gamma", "nes/alpha", "nes/delta", "snes/beta"], "the Library's folders, so the shell records removed ones");
  // while the old Library is still going up, nothing comes down by itself
  const sh2 = dlShell([crow("a1", "Zeta Saga")]);
  const app2 = await bfApp();
  app2.context.window.Capacitor = sh2.Capacitor;
  app2.run(`S.cloud.status = {on: true, state: "ready"}; S.cloud.want = true; S.cloud.rows = null`);
  await app2.run("cloudRowsRefresh()");
  assert.deepEqual(sh2.downloads, [], "the backfill first");
  // Settings › Download all: every game only in iCloud except the ones removed here
  app.run(`playerSheetOpen("settings")`);
  const find = id => app.run(`(function f(n) { if (n.id === ${JSON.stringify(id)}) return n; for (const c of n.children || []) { const r = f(c); if (r) return r; } return null; })(document.getElementById("playerbody"))`);
  const btn = find("pclouddlall");
  assert.ok(btn, "Download all");
  assert.match(btn.textContent, /^Download all · 3 games$/, "Big, Alpha, Failed (Zeta already asked for, Removed not)");
  btn.dispatchEvent({type: "click"});
  await turns();
  assert.deepEqual(sh.downloads.at(-1).sort(), [crow("c3", "").id, crow("d4", "").id, crow("e5", "").id].sort());
});

test("iCloud slice 3: a game from iCloud is imported quietly — no music stopped, no import screen, the Library stays usable — and the shell is told how it ended, with its folder and songs; it is not sent back up", async () => {
  const app = await resumeApp();
  const sh = dlShell([]); sh.st.on = true; sh.st.state = "ready";
  app.context.window.Capacitor = sh.Capacitor;
  app.run(`__staged = []; cloudAfterImport = (sess, a) => { __staged.push(a.label); return true; }`);
  app.run(`S.impCloudIn = {id: "${"f".repeat(32)}", batch: null}`);
  const run = app.run(`impQueueRun([__album("Cloud Quest", 2)], __openAlbum)`);
  for (let i = 0; i < 5; i++) await new Promise(r => setImmediate(r));
  assert.equal(app.run(`S.impCloudIn`), null, "the claim is taken once: a pick of his after this is never taken for the game from iCloud");
  assert.equal(app.run(`document.getElementById("importsheet").classList.contains("on")`), false, "no import screen");
  assert.equal(app.run(`document.getElementById("playersheet").hasAttribute("inert")`), false, "the Library takes taps");
  await run;
  await until(app, "true", "");
  for (let i = 0; i < 40; i++) await new Promise(r => setImmediate(r));
  assert.deepEqual(app.context.__staged.length, 0, "a game that came from iCloud is not staged to go up again");
  assert.equal(sh.answers.length, 1, JSON.stringify(sh.answers));
  assert.equal(sh.answers[0].id, "f".repeat(32));
  assert.equal(sh.answers[0].ok, true);
  assert.equal(sh.answers[0].folder, "snes/cloud-quest");
  assert.equal(sh.answers[0].sig, await app.run(`cloudGameSig(["albums/snes/cloud-quest/song-1.mid", "albums/snes/cloud-quest/song-2.mid"])`));
  // one that failed: told so (the row then waits for a tap)
  app.run(`S.impCloudIn = {id: "${"e".repeat(32)}"}; __open3 = async a => false`);
  const r2 = app.run(`impQueueRun([__album("Broken", 1)], __open3)`);
  app.run(`S.impCloudIn = null`);
  await r2;
  for (let i = 0; i < 40; i++) await new Promise(r => setImmediate(r));
  assert.deepEqual(sh.answers.at(-1), {id: "e".repeat(32), ok: false});
  // his own pick waits for a game from iCloud to finish, never takes its place
  app.run(`S.impCloudIn = {id: "${"d".repeat(32)}"}; __cut = ["Slow Cloud", 2]`);
  const slow = app.run(`impQueueRun([__album("Slow Cloud", 2)], __openAlbum)`);
  app.run(`S.impCloudIn = null`);
  for (let i = 0; i < 20; i++) await new Promise(r => setImmediate(r));
  const mine = app.run(`impQueueRun([__album("My Pick", 1)], __openAlbum)`);
  for (let i = 0; i < 20; i++) await new Promise(r => setImmediate(r));
  assert.equal(app.run(`S.impQueue.cloud`), "d".repeat(32), "the game from iCloud keeps the queue");
  app.run("__gate()"); app.tick(1000);
  await slow; app.tick(1000);
  for (let i = 0; i < 200 && !app.run(`S.impQueue && S.impQueue.done && S.impQueue.albums[0].label === "My Pick"`); i++) { await new Promise(r => setImmediate(r)); app.tick(600); }
  await mine;
  assert.deepEqual(j(app.run(`__captured`)).filter(x => /Slow|My Pick/.test(x)), ["Slow Cloud 1", "Slow Cloud 2", "My Pick 1"], "his pick ran after it");
  assert.equal(app.run(`document.getElementById("importsheet").classList.contains("on")`), true, "and his own pick shows its screen");
});

test("iCloud slice 3: a cloud batch from the shell goes in without stopping the music, held by address — nothing read up front (a 300 MB file read whole took the web view past 2 GB); the shell's copy is let go; a batch that brings in nothing is answered as failed", async () => {
  const app = await incomingApp();
  const id = "a".repeat(32);
  app.context.__done = []; app.context.__stops = 0; app.context.__fetched = 0;
  app.context.fetch = async u => { if (/\/incoming\//.test(u)) app.context.__fetched++; return {ok: true, status: 200, blob: async () => new Blob([new Uint8Array([1, 2, 3])])}; };
  const sh = dlShell([]);
  sh.Capacitor.Plugins.Import = {ready: async () => {}, done: async a => { app.context.__done.push(a.batch); }};
  sh.Capacitor.Plugins.App = {addListener() {}, getLaunchUrl: async () => null};
  app.context.window.Capacitor = sh.Capacitor;
  app.run(`__seen = null; __realStop = stop; stop = () => { __stops++; }; cloudGameImport = async (refs, cloud) => { __seen = {refs: refs.map(r => ({...r})), cloud: cloud.id, batch: cloud.batch}; }`);
  const url = "capacitor://localhost/_capacitor_file_/c/incoming/b1-AB/0/x.vgm";
  app.context.__b = {batch: "b1-AB", cloud: id, files: [{name: "x.vgm", path: "x.vgm", url, size: 300000000}]};
  assert.equal(await drive(app, "nativeIncoming(__b)"), true);
  assert.deepEqual(j(app.run("__seen")), {refs: [{name: "x.vgm", nrPath: "x.vgm", size: 300000000, nrUrl: url, nrRel: "b1-AB/0/x.vgm"}], cloud: id, batch: "b1-AB"}, "imported as a game from iCloud, its file by address");
  assert.equal(app.context.__fetched, 0, "nothing read before the import's turn");
  assert.equal(app.context.__stops, 0, "the music plays on");
  assert.deepEqual(j(app.context.__done), ["b1-AB"], "the shell's copy goes");
  for (let i = 0; i < 40; i++) await new Promise(r => setImmediate(r));
  assert.deepEqual(sh.answers, [{id, ok: false, batch: "b1-AB"}], "the pick never reached the import queue: answered as failed (for this hand-over), so the next game can come");
  // the window event carries cloud through
  const hub = readFileSync(path.join(root, "src/import/hub.js"), "utf8");
  assert.match(hub, /cloud: e\.cloud/);
});

test("iCloud chunked fetch: a file of the shell's copy is read in 4 MB Range requests into one buffer, never whole (the shell's file handler reads a whole-file request whole too); a server that ignores Range is read once", async () => {
  const app = await incomingApp();
  const size = 9 * 1024 * 1024 + 123, big = new Uint8Array(size);
  for (let i = 0; i < size; i += 997) big[i] = (i >> 3) & 0xff;
  const sum = u => { let h = 0; for (let i = 0; i < u.length; i += 997) h = (h * 31 + u[i]) % 1000003; return h; };
  let honour = true;
  const rs = app.context.__ranges = [];
  app.context.fetch = async (url, o) => {
    const r = o && o.headers && o.headers.Range; rs.push(r || "whole");
    if (!r || !honour) return {ok: true, status: 200, arrayBuffer: async () => big.buffer.slice(0)};
    const [a, b] = r.slice(6).split("-").map(Number), u = big.slice(a, b + 1);
    return {ok: true, status: 206, arrayBuffer: async () => u.buffer};
  };
  app.context.__sum = sum;
  app.run(`S.__ref = {name: "big.vgm", nrPath: "big.vgm", size: ${size}, nrUrl: "capacitor://localhost/_capacitor_file_/x/incoming/b1-A/0/big.vgm"}`);
  assert.deepEqual(j(await drive(app, "pickedBytes(S.__ref).then(u => [u.length, __sum(u)])")), [size, sum(big)]);
  assert.equal(rs.length, 3, JSON.stringify(rs));
  assert.ok(rs.every(r => /^bytes=\d+-\d+$/.test(r)), "every read a range: " + JSON.stringify(rs));
  assert.ok(rs.every(r => { const [a, b] = r.slice(6).split("-").map(Number); return b - a + 1 <= 4 * 1024 * 1024; }), "4 MB at most");
  honour = false; rs.length = 0;
  assert.deepEqual(j(await drive(app, "pickedBytes(S.__ref).then(u => [u.length, __sum(u)])")), [size, sum(big)]);
  assert.equal(rs.length, 1, "a server that sends it whole is read once, not once per piece");
});

test("iCloud chunked fetch: a game from iCloud is kept for a resume by address, never as bytes; its files are read in ranges at its turn; the page tells the shell it still holds the game while the import runs, and stops when it is over", async () => {
  const app = await resumeApp();
  const id = "b".repeat(32), spc = spcTagged("Cloud Quest", "Opening"), spc2 = spcTagged("Other Tag", "Ending");
  const sh = dlShell([]); sh.st.on = true; sh.st.state = "ready"; sh.holds = [];
  sh.Capacitor.Plugins.Cloud.holding = async a => { sh.holds.push(a.id); return {}; };
  app.context.window.Capacitor = sh.Capacitor;
  const rs = app.context.__ranges = [];
  app.context.fetch = async (url, o) => {
    if (!/\/incoming\//.test(url)) return {ok: false, status: 404}; // the chip modules: not this test's
    const f = /Ending/.test(url) ? spc2 : spc;
    const r = o && o.headers && o.headers.Range; rs.push(r || "whole");
    if (!r) return {ok: true, status: 200, arrayBuffer: async () => f.buffer.slice(0)};
    const [a, b] = r.slice(6).split("-").map(Number), u = f.slice(a, b + 1);
    return {ok: true, status: 206, arrayBuffer: async () => u.buffer};
  };
  app.run(`__keptLog = []; __put = impSrcPut; impSrcPut = async rec => { __keptLog.push(JSON.parse(JSON.stringify(rec, (k, v) => v instanceof Uint8Array ? {bytes: v.length} : v))); return __put(rec); };
    openChipImport = async (kind, bytes, name, names, files) => { S.__openedFiles = files.map(f => [f.name, f.bytes.length]); S.nsfSess = {chip: "spc", trackList: [{n: 1, title: "Opening"}], rows: [null, __row("Opening")]}; document.getElementById("impslug").value = "Cloud Quest"; return true; };`);
  // two one-song files whose game tags differ: one game where it was imported (a zip), one album here too (code review 1)
  app.context.__refs = [{name: "Opening.spc", nrPath: "Opening.spc", size: spc.length, nrUrl: "capacitor://localhost/_capacitor_file_/c/incoming/b7-CD/0/Opening.spc", nrRel: "b7-CD/0/Opening.spc"},
    {name: "Ending.spc", nrPath: "Ending.spc", size: spc2.length, nrUrl: "capacitor://localhost/_capacitor_file_/c/incoming/b7-CD/1/Ending.spc", nrRel: "b7-CD/1/Ending.spc"}];
  app.run(`S.cloud.rows = [{id: "${id}", title: "Cloud Quest", system: "snes", size: 1, songs: 2, plan: "tap", state: "importing"}]`);
  await drive(app, `cloudGameImport(__refs, {id: "${id}", batch: "b7-CD"})`);
  for (let i = 0; i < 40; i++) await new Promise(r => setImmediate(r));
  const kept = j(app.run("__keptLog"));
  assert.ok(kept.length >= 1, "kept before its first song");
  const rec = kept.find(r => r.albums && r.albums.length);
  assert.equal(rec.cloud, id);
  assert.equal(rec.batch, "b7-CD");
  assert.deepEqual(rec.albums[0].files, [], "no bytes in the kept album");
  assert.deepEqual(rec.albums[0].folderFiles.map(f => f.nrRel), ["b7-CD/0/Opening.spc", "b7-CD/1/Ending.spc"], "its files by address: a resume reads the shell's copy again");
  assert.equal(rec.albums.length, 1);
  assert.ok(!JSON.stringify(kept).includes('"bytes"'), "nothing kept as bytes: " + JSON.stringify(kept).slice(0, 300));
  assert.ok(rs.length && rs.every(r => /^bytes=\d+-\d+$/.test(r)), "read by ranges: " + JSON.stringify(rs));
  assert.deepEqual(j(app.run("S.__openedFiles")).sort(), [["Ending.spc", spc2.length], ["Opening.spc", spc.length]], "one album of both files, each whole at its turn");
  assert.equal(app.run("S.nsfSess"), null, "the quiet import lets its session (and its bytes) go");
  assert.equal(sh.answers.length, 1, JSON.stringify(sh.answers));
  assert.equal(sh.answers[0].id, id);
  assert.equal(sh.answers[0].ok, true);
  assert.equal(sh.answers[0].folder, "snes/cloud-quest");
  assert.deepEqual(sh.holds.slice(0, 1), [id], "held from the start of its import");
  const n = sh.holds.length;
  app.tick(11 * 60 * 1000);
  for (let i = 0; i < 10; i++) await new Promise(r => setImmediate(r));
  assert.equal(sh.holds.length, n, "over: the shell is not told any more");
});

test("iCloud chunked fetch: a game from iCloud waiting behind another import, or a resumed one, tells the shell every few minutes and on each return to the app that the page still holds it (the shell hands a game over again after 30 minutes with no word)", async () => {
  const app = await resumeApp();
  const sh = dlShell([]); sh.st.on = true; sh.st.state = "ready"; sh.holds = [];
  sh.Capacitor.Plugins.Cloud.holding = async a => { sh.holds.push(a.id); return {}; };
  app.context.window.Capacitor = sh.Capacitor;
  app.context.fetch = async () => ({ok: false, status: 404});
  const id = "c".repeat(32);
  app.run(`S.impCloudIn = {id: "${"9".repeat(32)}", batch: null}`); // another game's claim: this one waits
  const run = app.run(`cloudGameImport([{name: "x.spc", nrPath: "x.spc", size: 10, nrUrl: "capacitor://localhost/_capacitor_file_/c/incoming/b8-EF/0/x.spc", nrRel: "b8-EF/0/x.spc"}], {id: "${id}", batch: "b8-EF"})`);
  for (let i = 0; i < 20; i++) await new Promise(r => setImmediate(r));
  assert.deepEqual(sh.holds, [id], "held from the moment it is handed over");
  for (let m = 0; m < 4; m++) { app.tick(5 * 60 * 1000); for (let i = 0; i < 5; i++) await new Promise(r => setImmediate(r)); }
  assert.ok(sh.holds.length >= 5, "every 5 minutes while it waits: " + sh.holds.length);
  app.run(`S.impCloudIn = {id: "${id}", batch: "b8-EF"}`);
  const n = sh.holds.length;
  await app.run("cloudWake()");
  assert.equal(sh.holds.length, n + 1, "a return to the app says it at once");
  app.run("S.impCloudIn = null");
  for (let i = 0; i < 40; i++) { app.tick(400); await new Promise(r => setImmediate(r)); }
  await run;
  const done = sh.holds.length;
  app.tick(11 * 60 * 1000); for (let i = 0; i < 5; i++) await new Promise(r => setImmediate(r));
  assert.equal(sh.holds.length, done, "over (it failed to read here): no more");
  // a resumed one holds too
  app.run(`__cut = ["Long Cloud", 2]`);
  const res = app.run(`impQueueRun([__album("Long Cloud", 3)], __openAlbum, {id: "imp-r1", batch: null, cloud: "${"d".repeat(32)}"})`);
  for (let i = 0; i < 20; i++) await new Promise(r => setImmediate(r));
  assert.equal(sh.holds.at(-1), "d".repeat(32));
  app.run("__gate()");
  await res;
});

test("iCloud slice 3: removing a game tells the shell (a \"removed\" line: it never comes back by itself; its iCloud copy stays)", async () => {
  const app = await bfApp();
  const sh = dlShell([]);
  app.context.window.Capacitor = sh.Capacitor;
  app.run(`playerRemoveGame(playerGames().find(g => g.folder === "nes/delta"))`);
  await turns();
  assert.deepEqual(sh.removed, ["nes/delta"]);
  assert.deepEqual(sh.unstaged, [], "remove does the unstage too: not asked twice");
});

test("iCloud slice 3: the Ask action downloads everything only in iCloud on request, and status counts the games only in iCloud", async () => {
  const app = await bfApp();
  const sh = dlShell([crow("a1", "Zeta Saga", {plan: "tap"}), crow("b2", "Removed Game", {plan: "removed"})]);
  app.context.window.Capacitor = sh.Capacitor;
  app.run(`S.cloud.status = {on: true, state: "ready", gamesInCloud: 5}`);
  let r = j(await app.run(`runActions([{action: "icloud", args: {op: "status"}}], true)`));
  assert.match(r.lines.join(" "), /2 games only in iCloud, not on this device/);
  r = j(await app.run(`runActions([{action: "icloud", args: {op: "download"}}], true)`));
  assert.ok(!r.failed, JSON.stringify(r));
  assert.deepEqual(sh.downloads.at(-1), [crow("a1", "").id], "Download all: not the one removed here");
  assert.match(r.lines.join(" "), /1 game asked for/);
});

test("iCloud slice 3: an answer the shell never got (a reload, a refused call) is kept on the device and sent again at the next wake — the shell would otherwise hold that game and bring nothing more down", async () => {
  const app = await bfApp();
  const sh = dlShell([]);
  app.context.window.Capacitor = sh.Capacitor;
  const C = sh.Capacitor.Plugins.Cloud, real = C.imported;
  C.imported = async () => { throw new Error("page going away"); };
  app.run(`cloudImported("${"c".repeat(32)}", false)`);
  for (let i = 0; i < 20; i++) await new Promise(r => setImmediate(r));
  assert.deepEqual(j(app.run(`JSON.parse(localStorage.getItem(CLOUD_ANSWER_KEY))`)), {["c".repeat(32)]: {ok: false, folder: ""}}, "kept");
  C.imported = real;
  await app.run(`cloudWake()`);
  for (let i = 0; i < 20; i++) await new Promise(r => setImmediate(r));
  assert.deepEqual(sh.answers, [{id: "c".repeat(32), ok: false}], "sent again at the wake");
  assert.equal(app.run(`localStorage.getItem(CLOUD_ANSWER_KEY)`), null, "and let go once the shell has it");
});

test("a dropped folder (import-folder plan step 5): its files are read from the drop's entry tree with their place under the folder, as a folder pick gives them; hidden files skipped; files alone stay the drop's own list", async () => {
  const app = await incomingApp();
  app.run(`
    const fileE = (name) => ({isFile: true, isDirectory: false, name, file(ok) { ok(Object.assign(new Blob([name]), {name})); }});
    // a directory whose reader hands its children in two batches, then none (readEntries is called until it is empty)
    const dirE = (name, kids) => ({isFile: false, isDirectory: true, name, createReader() {
      let calls = 0; return {readEntries(ok) { const c = calls++; ok(c === 0 ? kids.slice(0, 1) : c === 1 ? kids.slice(1) : []); }}; }});
    const item = e => ({kind: "file", webkitGetAsEntry: () => e});
    globalThis.__dtFolder = {files: [Object.assign(new Blob([]), {name: "Sets"})], items: [
      item(dirE("Sets", [dirE("Set 10", [fileE("b.nsf")]), dirE("Set 2", [fileE("a.nsf"), fileE(".DS_Store")])])),
      item(fileE("loose.spc"))]};
    globalThis.__dtFiles = {files: [Object.assign(new Blob(["x"]), {name: "x.mid"})], items: [item(fileE("x.mid"))]};
  `);
  const got = await app.run(`droppedFiles(__dtFolder).then(fs => fs.map(f => [f.name, f.nrPath || ""]))`);
  assert.deepEqual(j(got), [["a.nsf", "Sets/Set 2/a.nsf"], ["b.nsf", "Sets/Set 10/b.nsf"], ["loose.spc", ""]],
    "folder files with their paths (Set 2 before Set 10), the hidden file left out, the loose file as it is");
  assert.deepEqual(j(await app.run(`droppedFiles(__dtFolder).then(fs => pickedFolderOf(fs[0]))`)), {zip: "Sets", dir: "Set 2"}, "grouped as a folder pick is");
  assert.deepEqual(j(await app.run(`droppedFiles(__dtFiles).then(fs => fs.map(f => f.name))`)), ["x.mid"], "no folder: the drop's own files");
});

// ---- Settings › iCloud slice 8 (nr docs/plans/2026-12-04-icloud-sync.md §4.5): loop points, Song/Effect marks, a game's
// sound-effects choice and the prefs that follow him. Each device appends dated lines to its own state journal (the
// shell's Cloud.state; tested with two real device journals in app-player tools/cloud-test.sh); here a shared list
// stands in for iCloud and two apps are two devices with the same game (set id SID, folder nes/alpha).
const SID = "0123456789abcdef0123456789abcdef";
const stateCloud = () => ({lines: []}); // [{key, value, at, device}]
const stateShell = (cloud, device, opts = {}) => {
  const sh = cloudShell(); sh.st.on = true; sh.st.state = "ready";
  const C = sh.Capacitor.Plugins.Cloud;
  C.known = async () => ({sent: {}, staged: [], refused: {}, ids: opts.ids || {"nes/alpha": SID}});
  C.state = async a => {
    sh.calls.push(["state", (a.lines || []).length]);
    if (opts.off) return {on: false};
    let written = 0;
    for (const l of a.lines || []) {
      const v = l.value == null ? null : l.value;
      if (opts.failWrite || cloud.lines.some(x => x.device === device && x.key === l.key && x.value === v && x.at === l.at)) continue;
      cloud.lines.push({key: l.key, value: v, at: l.at, device}); written++;
    }
    const newer = (x, y) => x.at !== y.at ? x.at > y.at : x.device > y.device;
    const win = {}, own = {};
    for (const l of cloud.lines) { if (!win[l.key] || newer(l, win[l.key])) win[l.key] = l; if (l.device === device && (!own[l.key] || newer(l, own[l.key]))) own[l.key] = l; }
    const out = l => ({at: l.at, mine: l.device === device, ...(l.value != null ? {value: l.value} : {})});
    const map = m => Object.fromEntries(Object.entries(m).map(([k, l]) => [k, out(l)]));
    return {on: true, winners: map(win), own: map(own), written, refused: 0, waiting: 0, skipped: 0};
  };
  return sh;
};
const loopNote = (b1, to) => JSON.stringify([{b1, q1: 1, b2: null, q2: null, text: "loop: " + to}, {b1: 1, q1: 1, b2: null, q2: null, text: "track: tr3 voice=sine"}]);
const stateApp = async (extra = {}) => {
  const app = await createApp({edition: "player", idb: makeFakeIdb(), storage: {
    "ff1roll-draft-albums/nes/alpha/opening.mid": stub("Opening", "Alpha Quest.nsf#1", 1),
    "ff1roll-draft-albums/nes/alpha/field-night.mid": stub("Field", "Rips/Alpha Quest.nsf#3", 2),
    "ff1roll-notes-albums/nes/alpha/opening.mid": loopNote(12, "3.1"),
    "ff1roll-notes-albums/nes/alpha/field-night.mid": loopNote(20, "2.1"),
    ...(extra.storage || {})}});
  await until(app, "songLS.ready()", "the song store");
  app.run(`S.cloud.status = {on: true, state: "ready"}`);
  return app;
};
const keysIn = cloud => cloud.lines.map(l => l.key).sort();
const loopOf = (app, key) => app.run(`(JSON.parse(songLS.getItem("ff1roll-notes-${key}") || "[]").find(n => /^loop:/.test(n.text)) || null)`);

test("iCloud slice 8: a song is named by its game's set id + its file inside the game, never its path", async () => {
  const app = await createApp({edition: "player"});
  assert.equal(app.run(`cloudSongSrc("Rips/Alpha Quest.nsf#3")`), "alpha quest.nsf#3", "the file's own name, without its folder, any case");
  assert.equal(app.run(`cloudSongSrc("C:\\\\x\\\\01 Theme.SPC")`), "01 theme.spc");
  assert.equal(app.run(`cloudSongSrc("")`), "");
  assert.equal(app.run(`cloudSongSrc(null)`), "");
  assert.equal(app.run(`cloudLoopOf(${JSON.stringify(loopNote(12, "3.1"))})`), "12:1>3.1");
  assert.equal(app.run(`cloudLoopOf("[]")`), "", "no loop");
  assert.equal(app.run(`cloudLoopOf(null)`), "", "no notes");
  assert.equal(app.run(`cloudLoopOf(${JSON.stringify(JSON.stringify([{b1: 1, q1: 1, text: "loop: 1.1"}, {b1: 2, q1: 1, text: "loop: 1.1"}]))})`), null, "two loop notes: not one value, never synced");
});

test("iCloud slice 8: the prefs that follow him and his Song/Effect marks reach the other device; defaults and this device's own screen prefs never go", async () => {
  const cloud = stateCloud();
  const ipad = await stateApp(), phone = await stateApp();
  const a = stateShell(cloud, "ipad0001"), b = stateShell(cloud, "phone001");
  ipad.context.window.Capacitor = a.Capacitor; phone.context.window.Capacitor = b.Capacitor;
  ipad.run(`S.player.passes = 4; S.player.fx = "play"; S.player.repeat = "one"; S.player.shuffle = true; S.player.libView = "grid"; S.player.folded = ["nes"]; S.player.fxGame = {"loc:nes/alpha": "skip"}; draftSetEffectUser("albums/nes/alpha/opening.mid", true)`);
  await ipad.run("cloudStateSync()");
  assert.deepEqual(keysIn(cloud), ["fx|" + SID, "mark|" + SID + "|alpha quest.nsf#1", "pref|fx", "pref|passes"],
    "his choices only: not fade or By system (still the defaults), not repeat, shuffle, List/Grid or folded systems (this device's), not the capture's loop points");
  assert.ok(cloud.lines.every(l => l.at === 1), "values from before this device joined carry no date (1): any later change wins over them");
  await phone.run("cloudStateSync()");
  assert.equal(phone.run("S.player.passes"), 4, "the loop count followed");
  assert.equal(phone.run("S.player.fx"), "play");
  assert.equal(phone.run(`S.player.fxGame["loc:nes/alpha"]`), "skip", "the game's own choice, found by its set id");
  assert.equal(phone.run(`draftEffectUserOf("albums/nes/alpha/opening.mid")`), true, "the mark, found by the song's file");
  assert.equal(phone.run("S.player.repeat"), "all", "repeat stays this device's");
  assert.equal(phone.run("S.player.shuffle"), false, "shuffle stays this device's");
  assert.equal(phone.run(`localStorage.getItem("nr-player-passes")`), "4", "saved as his own pref is");
  assert.equal(keysIn(cloud).length, 4, "the phone wrote nothing: it had nothing of its own");
  // the newer change wins on both; the older stays in the iPad's journal
  phone.run("playerSetPasses(6)");
  await phone.run("cloudStateSync()");
  await ipad.run("cloudStateSync()");
  assert.equal(ipad.run("S.player.passes"), 6, "the phone's later change reached the iPad");
  assert.deepEqual(cloud.lines.filter(l => l.key === "pref|passes").map(l => [l.device, l.value]), [["ipad0001", "4"], ["phone001", "6"]], "both kept: nothing dropped");
  const ps = cloud.lines.find(l => l.device === "phone001" && l.key === "pref|passes");
  assert.ok(ps.at > 1000, "a change made after joining carries its time");
  // a game's choice cleared (it follows Settings again) travels as a cleared value
  ipad.run(`playerSetFxGame("loc:nes/alpha", "play")`); // = the device's own: the game's choice is cleared
  await ipad.run("cloudStateSync()");
  await phone.run("cloudStateSync()");
  assert.equal(phone.run(`"loc:nes/alpha" in S.player.fxGame`), false, "cleared on the phone too");
  const n = cloud.lines.length;
  await ipad.run("cloudStateSync()"); await phone.run("cloudStateSync()");
  assert.equal(cloud.lines.length, n, "nothing changed: nothing written");
});

test("iCloud slice 8: a value of his is never replaced before it is in his journal — the shell could not write it: it waits", async () => {
  const cloud = stateCloud();
  const phone = await stateApp();
  phone.context.window.Capacitor = stateShell(cloud, "phone001").Capacitor;
  await phone.run("cloudStateSync()"); // joined: nothing of its own yet
  const b = stateShell(cloud, "phone001", {failWrite: true});
  phone.context.window.Capacitor = b.Capacitor;
  cloud.lines.push({key: "pref|passes", value: "9", at: Date.now() - 60000, device: "ipad0001"});
  phone.run("playerSetPasses(3)");
  await phone.run("cloudStateSync()");
  assert.equal(phone.run("S.player.passes"), 3, "his own change stays");
  assert.equal(phone.run("S.cloud.stateLast.waiting"), 1, "counted as waiting");
  b.Capacitor.Plugins.Cloud.state = stateShell(cloud, "phone001").Capacitor.Plugins.Cloud.state;
  await phone.run("cloudStateSync()");
  assert.equal(phone.run("S.player.passes"), 3, "written now, and newer than the iPad's");
  assert.deepEqual(cloud.lines.filter(l => l.key === "pref|passes").map(l => l.value), ["9", "3"]);
});

test("iCloud slice 8: loop points — the capture's own never travel; one set by hand comes over only onto the same reading of the song, never onto the open song, and goes on to the next device with its reading", async () => {
  const cloud = stateCloud();
  const phone = await stateApp({storage: {"ff1roll-notes-albums/nes/alpha/field-night.mid": loopNote(21, "2.1")}}); // another app version read this song differently
  const b = stateShell(cloud, "phone001");
  phone.context.window.Capacitor = b.Capacitor;
  const T = Date.now() - 60000;
  cloud.lines.push({key: "loop|" + SID + "|alpha quest.nsf#1", value: JSON.stringify({loop: "14:1>5.1", base: "12:1>3.1"}), at: T, device: "ipad0001"});
  cloud.lines.push({key: "loop|" + SID + "|alpha quest.nsf#3", value: JSON.stringify({loop: "30:1>2.1", base: "20:1>2.1"}), at: T, device: "ipad0001"});
  phone.run(`S.songKey = "albums/nes/alpha/opening.mid"`);
  await phone.run("cloudStateSync()");
  assert.equal(j(loopOf(phone, "albums/nes/alpha/opening.mid")).text, "loop: 3.1", "the open song waits");
  assert.equal(phone.run("S.cloud.stateLast.waiting"), 1);
  phone.run(`S.songKey = null`);
  await phone.run("cloudStateSync()");
  const l = j(loopOf(phone, "albums/nes/alpha/opening.mid"));
  assert.deepEqual([l.b1, l.q1, l.text], [14, 1, "loop: 5.1"], "his loop point, on the same reading");
  assert.equal(phone.run(`JSON.parse(songLS.getItem("ff1roll-notes-albums/nes/alpha/opening.mid")).some(n => n.text === "track: tr3 voice=sine")`), true, "the song's other notes stay");
  assert.equal(j(loopOf(phone, "albums/nes/alpha/field-night.mid")).text, "loop: 2.1", "another reading of the song: left as it was");
  assert.equal(j(loopOf(phone, "albums/nes/alpha/field-night.mid")).b1, 21);
  assert.equal(phone.run("S.cloud.stateLast.kept"), 1, "and counted");
  assert.deepEqual(keysIn(cloud).filter(k => k.startsWith("loop|")).length, 2, "the phone sent no loop of its own");
  // a line with no date (a capture's reading, logged) is never applied
  cloud.lines.push({key: "loop|" + SID + "|alpha quest.nsf#1", value: JSON.stringify({loop: "1:1>1.1", base: "12:1>3.1"}), at: 0, device: "zzzz0001"});
  await phone.run("cloudStateSync()");
  assert.equal(j(loopOf(phone, "albums/nes/alpha/opening.mid")).text, "loop: 5.1", "a dateless line never wins over his");
  // changed again here (a loop editor, a later version): it goes up with the reading it was made from, and the iPad's
  // older one stays in the iPad's journal
  phone.run(`songLS.setItem("ff1roll-notes-albums/nes/alpha/opening.mid", ${JSON.stringify(loopNote(16, "5.1"))})`);
  await phone.run("cloudStateSync()");
  const mine = cloud.lines.filter(x => x.device === "phone001" && x.key.startsWith("loop|"));
  assert.equal(mine.length, 1);
  assert.deepEqual(JSON.parse(mine[0].value), {loop: "16:1>5.1", base: "12:1>3.1"});
  assert.ok(mine[0].at > T);
});

test("iCloud slice 8: a game removed and imported again gets his marks back from the journal", async () => {
  const cloud = stateCloud();
  const app = await stateApp();
  const sh = stateShell(cloud, "phone001");
  app.context.window.Capacitor = sh.Capacitor;
  app.run(`draftSetEffectUser("albums/nes/alpha/field-night.mid", true)`);
  await app.run("cloudStateSync()");
  assert.equal(cloud.lines.length, 1);
  // gone from the Library (and so from the shell's folder list), then back with a fresh stub
  const C = sh.Capacitor.Plugins.Cloud;
  C.known = async () => ({sent: {}, staged: [], refused: {}, ids: {}});
  app.run(`songLS.removeItem(draftStoreKey("albums/nes/alpha/field-night.mid")); songLS.removeItem(draftStoreKey("albums/nes/alpha/opening.mid"))`);
  await app.run("cloudStateSync()");
  app.run(`songLS.setItem(draftStoreKey("albums/nes/alpha/field-night.mid"), ${JSON.stringify(stub("Field", "Alpha Quest.nsf#3", 2))}); songLS.setItem(draftStoreKey("albums/nes/alpha/opening.mid"), ${JSON.stringify(stub("Opening", "Alpha Quest.nsf#1", 1))})`);
  C.known = async () => ({sent: {}, staged: [], refused: {}, ids: {"nes/alpha": SID}});
  await app.run("cloudStateSync()");
  assert.equal(app.run(`draftEffectUserOf("albums/nes/alpha/field-night.mid")`), true, "his mark is back");
  assert.equal(cloud.lines.length, 1, "and not sent again as a new line");
});

test("iCloud slice 8: nothing without the switch, the shell or the song store; a change of a pref that follows him syncs soon, a screen pref does not", async () => {
  const cloud = stateCloud();
  const app = await stateApp();
  assert.equal(await app.run("cloudStateSync()"), null, "no shell");
  const off = stateShell(cloud, "phone001", {off: true});
  app.context.window.Capacitor = off.Capacitor;
  app.run("playerSetPasses(5)");
  await app.run("cloudStateSync()");
  assert.equal(cloud.lines.length, 0, "the shell says off: nothing");
  assert.equal(app.run(`songLS.getItem(CLOUD_STATE_KEY)`), null, "and nothing recorded as sent");
  const sh = stateShell(cloud, "phone001");
  app.context.window.Capacitor = sh.Capacitor;
  app.run(`S.cloud.status = {on: false, state: "off"}`);
  app.run("playerSetPasses(6)"); app.tick(3000); await turns();
  assert.equal(sh.calls.filter(c => c[0] === "state").length, 0, "switch off: not asked");
  app.run(`S.cloud.status = {on: true, state: "ready"}`);
  app.run("playerSetPasses(7)"); app.tick(3000); await turns(); await turns();
  assert.equal(sh.calls.filter(c => c[0] === "state").length, 1, "a pref that follows him: synced soon");
  app.run(`S.player.libAt = "loc:nes/alpha"; playerPrefsSave()`); app.tick(3000); await turns();
  assert.equal(sh.calls.filter(c => c[0] === "state").length, 1, "the list's place: no sync");
  assert.equal(cloud.lines.find(l => l.key === "pref|passes").value, "7");
});


test("iCloud slice 8 review: a loop set on this device goes up with no line from elsewhere first; a fractional quarter lands where it was set", async () => {
  const cloud = stateCloud();
  const ipad = await stateApp();
  const a = stateShell(cloud, "ipad0001");
  ipad.context.window.Capacitor = a.Capacitor;
  await ipad.run("cloudStateSync()"); // first sight: the capture's loops are recorded as each song's base, never sent
  assert.deepEqual(keysIn(cloud).filter(k => k.startsWith("loop|")), [], "the capture's own loop never travels");
  ipad.run(`songLS.setItem("ff1roll-notes-albums/nes/alpha/opening.mid", JSON.stringify([{b1: 13, q1: 2.5, b2: null, q2: null, text: "loop: 4.1"}]))`);
  await ipad.run("cloudStateSync()");
  const up = cloud.lines.filter(x => x.key.startsWith("loop|"));
  assert.equal(up.length, 1, "his loop is in his journal");
  assert.deepEqual(JSON.parse(up[0].value), {loop: "13:2.5>4.1", base: "12:1>3.1"});
  const phone = await stateApp();
  const b = stateShell(cloud, "phone001");
  phone.context.window.Capacitor = b.Capacitor;
  await phone.run("cloudStateSync()");
  const l = j(loopOf(phone, "albums/nes/alpha/opening.mid"));
  assert.deepEqual([l.b1, l.q1, l.text], [13, 2.5, "loop: 4.1"], "bar 13, quarter 2.5 — not bar 13.2");
});

test("iCloud slice 8 review: a mark first seen as its game goes up is undated; an older line never comes back over a newer value; his value under another time is found in his journal", async () => {
  const cloud = stateCloud();
  const ids = {};
  const phone = await stateApp();
  const b = stateShell(cloud, "phone001", {ids});
  phone.context.window.Capacitor = b.Capacitor;
  await phone.run("cloudStateSync()"); // joined, no game up yet
  phone.run(`draftSetEffectUser("albums/nes/alpha/field-night.mid", true)`); // an old mark (before the game went up)
  ids["nes/alpha"] = SID;
  await phone.run("cloudStateSync()");
  const mk = cloud.lines.find(x => x.key.startsWith("mark|"));
  assert.ok(mk, "sent");
  assert.equal(mk.at, 1, "undated: it must not beat a dated change on the other device");
  // a dated change on the iPad wins; then an older line shows up (a journal file that came down late): never applied
  const T = Date.now() - 1000;
  cloud.lines.push({key: mk.key, value: "song", at: T, device: "ipad0001"});
  await phone.run("cloudStateSync()");
  const keyOf = mk.key;
  const st = () => j(phone.run(`JSON.parse(songLS.getItem(CLOUD_STATE_KEY)).keys[${JSON.stringify(keyOf)}]`));
  assert.equal(st().v, "song", "the iPad's dated change applied");
  cloud.lines.splice(cloud.lines.findIndex(x => x.device === "ipad0001"), 1); // that file is not down any more
  cloud.lines.push({key: keyOf, value: "effect", at: T - 500, device: "ipad0002"});
  await phone.run("cloudStateSync()");
  assert.equal(st().v, "song", "an older line never comes back over it");
  // bookkeeping lost: his value 4 is re-sent undated while his journal holds it at T, and the iPad's 9 is newer — the
  // iPad's wins (it is newer), not "waiting" for ever
  const lose = () => phone.run(`const bk = JSON.parse(songLS.getItem(CLOUD_STATE_KEY)); bk.keys["pref|passes"] = {v: String(S.player.passes), at: 1, own: true}; songLS.setItem(CLOUD_STATE_KEY, JSON.stringify(bk))`);
  phone.run("playerSetPasses(4)"); lose();
  cloud.lines.push({key: "pref|passes", value: "4", at: T, device: "phone001"}, {key: "pref|passes", value: "9", at: T + 100, device: "ipad0001"});
  await phone.run("cloudStateSync()");
  assert.equal(phone.run("S.player.passes"), 9, "his line was found under its own time: the newer one wins");
  assert.equal(phone.run("S.cloud.stateLast.waiting"), 0);
  // bookkeeping lost while his journal's newest holds an older value of his: the current one goes up as his newest
  phone.run("playerSetPasses(2)"); lose();
  cloud.lines.push({key: "pref|passes", value: "3", at: T + 200, device: "phone001"});
  await phone.run("cloudStateSync()");
  assert.equal(phone.run("S.cloud.stateLast.waiting"), 1, "waits once");
  await phone.run("cloudStateSync()");
  assert.equal(phone.run("S.player.passes"), 2, "kept");
  const newest = cloud.lines.filter(x => x.key === "pref|passes").sort((x, y) => y.at - x.at)[0];
  assert.deepEqual([newest.value, newest.device, newest.at], ["2", "phone001", T + 201], "and is now the newest line");
});

// ---- the Import folder (nr plans/2026-12-04-import-folder.md step 7; shell RetroInbox): an inbox batch imports as a folder
// pick with the music left on, a MIDI is kept and not opened, and the shell gets one answer per item before done
const midiBytes = () => new Uint8Array([0x4d, 0x54, 0x68, 0x64, 0, 0, 0, 6, 0, 0, 0, 1, 0, 96, 0x4d, 0x54, 0x72, 0x6b, 0, 0, 0, 12, 0, 0x90, 60, 100, 96, 0x80, 60, 0, 0, 0xff, 0x2f, 0]);
const inboxShell = (app, files) => {
  app.context.__calls = []; app.context.__stops = 0; app.context.__openedDraft = 0;
  app.context.fetch = async url => { const b = files.get(url); return b ? {ok: true, status: 200, arrayBuffer: async () => b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength), blob: async () => new Blob([b])} : {ok: false, status: 404}; };
  app.run(`window.Capacitor = {isNativePlatform: () => true, Plugins: {App: {addListener() {}, getLaunchUrl: async () => null}, Import: {
    ready: async () => ({incoming: "capacitor://localhost/_capacitor_file_/c/incoming", working: "capacitor://localhost/_capacitor_file_/d/Documents/Import/.working"}),
    done: async a => { __calls.push(["done", a.batch]); }, inboxDone: async a => { __calls.push(["inboxDone", a.batch, a.results]); },
    inboxScan: async a => { __calls.push(["inboxScan", !!a.force]); }}}}`);
  app.run("stop = () => { __stops++; }; openDraft = () => { __openedDraft++; }; impQueuePaint = () => {}");
  // the queue's start and end as impQueueRun makes them (q.inbox from S.impInboxIn; every game in; answered by impInboxSay)
  app.run(`impQueueRun = async (albums, open, resume, feed) => { const q = S.impQueue = {albums: [], batch: S.impInboxIn && S.impInboxIn.batch, inbox: S.impInboxIn, done: false};
    if (q.inbox) q.inbox.ran = true;
    await feed(x => { q.albums.push({label: x.label, st: x.already ? "already" : x.failed ? "failed" : "waiting", ok: 0, bad: [], msg: x.failed || "", src: x}); return true; }, () => {}, async () => {});
    for (const a of q.albums) if (a.st === "waiting") { a.st = "done"; a.ok = a.count || 1; }
    q.done = true; impBatchDone(q.batch, impInboxSay(q)); }`);
};
const W = "capacitor://localhost/_capacitor_file_/d/Documents/Import/.working/";
test("Import folder: an inbox batch goes the folder pick's way with the music on (no stop), a loose file is a game of its own, a MIDI is kept and not opened, and the shell gets one answer per item — done, already, failed, a failed fetch — before done", async () => {
  const app = await incomingApp();
  const files = new Map([
    [W + "i1/a.zip", storedZip([["Alpha/01.spc", spcTagged("Alpha Quest", "Opening")]])],
    [W + "i2/Cave.nsf", freeBytes("nsf/Cave.nsf")],
    ["capacitor://localhost/_capacitor_file_/c/incoming/b5-IN/0/Game/01.spc", spcTagged("Gamma Tune", "Theme")],
    [W + "i5/Tune.mid", midiBytes()],
  ]);
  inboxShell(app, files);
  app.run("nativeOpenHook()");
  await drive(app, "S.impReadyP");
  assert.equal(app.run("S.impWorkingBase"), "capacitor://localhost/_capacitor_file_/d/Documents/Import/.working");
  app.run("S.playing = true");
  assert.equal(app.run("window.retroInboxMayStart()"), false, "music plays: the shell waits");
  const e = (item, path, url) => ({name: path.split("/").pop(), path, url, size: (files.get(url) || [0]).length, item});
  app.context.__b = {type: "nr-incoming", batch: "b5-IN", inbox: true,
    items: [{item: "i1", name: "a.zip"}, {item: "i2", name: "Cave.nsf"}, {item: "i3", name: "Game"}, {item: "i4", name: "Gone.zip"}, {item: "i5", name: "Tune.mid"}],
    files: [e("i1", "a.zip", W + "i1/a.zip"), e("i2", "Cave.nsf", W + "i2/Cave.nsf"), e("i3", "Game/01.spc", "capacitor://localhost/_capacitor_file_/c/incoming/b5-IN/0/Game/01.spc"),
      {name: "Gone.zip", path: "Gone.zip", url: W + "i4/Gone.zip", size: 100, item: "i4"}, e("i5", "Tune.mid", W + "i5/Tune.mid")]};
  app.run(`window.dispatchEvent(__b)`);
  for (let i = 0; i < 5000 && !app.context.__calls.some(c => c[0] === "done"); i++) { await new Promise(r => setImmediate(r)); app.tick(1); }
  const calls = j(app.context.__calls);
  assert.deepEqual(calls.map(c => c[0]), ["inboxDone", "done"], "the answers first, then the batch is let go");
  const by = Object.fromEntries(calls[0][2].map(r => [r.item, r]));
  assert.deepEqual(Object.keys(by).sort(), ["i1", "i2", "i3", "i4", "i5"], "one answer per item");
  assert.equal(by.i1.ok, true); assert.equal(by.i1.songs, 1);
  assert.equal(by.i2.ok, true); assert.ok(by.i2.songs >= 1, "a loose file is a game");
  assert.equal(by.i3.ok, true); assert.equal(by.i3.songs, 1);
  assert.equal(by.i4.ok, false); assert.match(by.i4.reason, /^Gone\.zip: Couldn't be read \(HTTP 404\)\.$/, "a card of its own, ✗ and why (retro-player#15)");
  assert.deepEqual([by.i5.ok, by.i5.songs], [true, 1], "the MIDI is kept as a song");
  assert.ok(app.run(`draftKeys().includes("local/tune.mid")`), "as a local draft");
  assert.equal(app.context.__openedDraft, 0, "and not opened over the song that plays");
  assert.equal(app.context.__stops, 0, "the music is not stopped");
  // the same MIDI again: already in
  app.context.__calls.length = 0;
  app.context.__b = {type: "nr-incoming", batch: "b6-IN", inbox: true, items: [{item: "i9", name: "Tune.mid"}], files: [e("i9", "Tune.mid", W + "i5/Tune.mid")]};
  app.run(`window.dispatchEvent(__b)`);
  for (let i = 0; i < 2000 && !app.context.__calls.some(c => c[0] === "done"); i++) { await new Promise(r => setImmediate(r)); app.tick(1); }
  assert.deepEqual(j(app.context.__calls), [["inboxDone", "b6-IN", [{item: "i9", ok: true, songs: 0, already: 1, reason: ""}]], ["done", "b6-IN"]], "a lone MIDI never opens; one already here is already in");
  assert.equal(app.context.__openedDraft, 0);
  app.run("delete window.Capacitor");
});

test("Import folder: the same game dropped in twice (a zip, a folder) is answered already in the second time — never an answer with nothing in it, which the shell files under Couldn't import", async () => {
  const app = await incomingApp();
  const F = "capacitor://localhost/_capacitor_file_/c/incoming/";
  const files = new Map([
    [W + "i1/a.zip", storedZip([["Alpha/01.spc", spcTagged("Alpha Quest", "Opening")]])],
    [F + "b1-IN/0/Game/01.spc", spcTagged("Gamma Tune", "Theme")],
    [F + "b2-IN/0/Game/01.spc", spcTagged("Gamma Tune", "Theme")],
  ]);
  inboxShell(app, files);
  app.run("nativeOpenHook()");
  await drive(app, "S.impReadyP");
  const e = (item, path, url) => ({name: path.split("/").pop(), path, url, size: files.get(url).length, item});
  const send = async (batch, zipItem, gameItem) => {
    app.context.__calls.length = 0;
    app.context.__b = {type: "nr-incoming", batch, inbox: true, items: [{item: zipItem, name: "a.zip"}, {item: gameItem, name: "Game"}],
      files: [e(zipItem, "a.zip", W + "i1/a.zip"), e(gameItem, "Game/01.spc", F + batch + "/0/Game/01.spc")]};
    app.run(`window.dispatchEvent(__b)`);
    for (let i = 0; i < 5000 && !app.context.__calls.some(c => c[0] === "done"); i++) { await new Promise(r => setImmediate(r)); app.tick(1); }
    const calls = j(app.context.__calls);
    assert.deepEqual(calls.map(c => c[0]), ["inboxDone", "done"]);
    return Object.fromEntries(calls[0][2].map(r => [r.item, r]));
  };
  const first = await send("b1-IN", "i1", "i3");
  assert.deepEqual([first.i1.songs, first.i3.songs], [1, 1], "the first time both import");
  // what the real queue does with a game that came in (impQueueRun: impZipRemember), its songs here
  app.run(`S.impQueue.albums.forEach((a, n) => { const d = "albums/snes/game-" + n; impZipRemember(a.src.zipKey, d); songLS.setItem(draftStoreKey(d + "/song.mid"), JSON.stringify({capture: true, title: "Song"})); })`);
  const again = await send("b2-IN", "i11", "i13");
  assert.deepEqual(j(app.run("S.impQueue.albums.map(a => a.st)")), ["already", "already"], "both listed already in, never read");
  assert.deepEqual(again.i11, {item: "i11", ok: true, songs: 0, already: 1, reason: ""}, "the zip again: already in");
  assert.deepEqual(again.i13, {item: "i13", ok: true, songs: 0, already: 1, reason: ""}, "the folder again: already in");
  assert.deepEqual(j(app.run("S.impQueue.albums.map(a => impSrcAlbum(a.src).inboxItems)")), [["i11"], ["i13"]], "kept with the pick: a resume answers them too");
  // a re-pick through "Choose a folder…" / "Import a folder…": its files carry no item, so its already-in games carry none
  assert.deepEqual(j(app.run(`[inboxItemsOf({key: "Game", files: [{name: "01.spc", size: 3}]}), inboxItemsOf({key: "a", zipFile: {name: "a.zip"}})]`)), [{}, {}]);
  app.run("delete window.Capacitor");
});

test("Import folder (Retro review item 7): loose files that belong together are one game — a PSF set with its library, a playlist with the files it names; any other loose file stays a game of its own", async () => {
  const app = await createApp({edition: "player"});
  app.context.__names = ["Battle.nsf", "FF7 01.minipsf", "FF7 02.minipsf", "ff7.psflib", "Spring.m3u", "another new soundtrack.nsf", "Zelda 01.miniusf", "zelda.usflib", "Lone.psf", "Lone 2.psf"];
  app.context.__lists = {"spring.m3u": "# a comment\r\nAnother new soundtrack.nsf::NSF,3,Third,0:01:30.000,,5\nsub/another new soundtrack.nsf::NSF,1,First\n\nmissing.nsf\n"};
  assert.deepEqual(j(app.run("inboxLooseTops(__names, __lists)")),
    ["Battle", "ff7", "ff7", "ff7", "Spring", "Spring", "zelda", "zelda", "Lone", "Lone 2"]);
  assert.deepEqual(j(app.run(`inboxLooseTops(["A.psf", "Set.m3u", "B.minipsf", "b.psflib"], {"set.m3u": "A.psf\\nB.minipsf\\n"})`)), ["Set", "Set", "Set", "Set"],
    "a playlist naming a set's song brings the whole set");
  assert.deepEqual(j(app.run(`inboxLooseTops(["Song.nsf", "Song.psf"], {})`)), ["Song", "Song 2"], "one name used twice gets ' 2'");
  assert.deepEqual(j(app.run(`inboxLooseTops(["Song.nsf"], {}, new Set(["song"]))`)), ["Song 2"], "never a folder item's name");
});

test("Import folder (Retro review item 7): a loose playlist and the NSF it names, claimed as two items, import as one game and both items are answered", async () => {
  const app = await incomingApp();
  const m3u = new TextEncoder().encode("another new soundtrack.nsf::NSF,3,Spring OST - Third,0:01:30.000,,5\nanother new soundtrack.nsf::NSF,1,Spring OST - First,0:01:30.000,,5\n");
  const files = new Map([[W + "i1/another new soundtrack.nsf", freeBytes("nsf/another new soundtrack.nsf")], [W + "i2/spring.m3u", m3u]]);
  inboxShell(app, files);
  app.run("nativeOpenHook()");
  await drive(app, "S.impReadyP");
  const e = (item, name) => ({name, path: name, url: W + item + "/" + name, size: files.get(W + item + "/" + name).length, item});
  app.context.__b = {type: "nr-incoming", batch: "b11-IN", inbox: true, items: [{item: "i1", name: "another new soundtrack.nsf"}, {item: "i2", name: "spring.m3u"}],
    files: [e("i1", "another new soundtrack.nsf"), e("i2", "spring.m3u")]};
  app.run(`window.dispatchEvent(__b)`);
  for (let i = 0; i < 5000 && !app.context.__calls.some(c => c[0] === "done"); i++) { await new Promise(r => setImmediate(r)); app.tick(1); }
  assert.equal(app.run("S.impQueue.albums.length"), 1, "one game");
  const by = Object.fromEntries(j(app.context.__calls)[0][2].map(r => [r.item, r]));
  assert.equal(by.i1.ok, true);
  assert.equal(by.i2.ok, true, "the playlist's item went into that game (never back to Import for good)");
  assert.equal(by.i2.notNow, undefined);
  app.run("delete window.Capacitor");
});

test("Import folder: a kept import resumes first — an inbox batch waits for it; the waiting line shows while music plays, Import stops it and looks with force; the note of what came in stays until OK; Settings › Check now", async () => {
  const app = await incomingApp();
  const files = new Map([[W + "i1/Cave.nsf", freeBytes("nsf/Cave.nsf")]]);
  inboxShell(app, files);
  app.run("nativeOpenHook()");
  for (let i = 0; i < 40; i++) { await new Promise(r => setImmediate(r)); app.tick(100); } // boot's own resume look (1.5 s) is over
  app.run("S.impResumeCheck = true"); // as at launch, before it looks
  assert.equal(app.run("inboxMayStart()"), false, "a resume may still come: not now");
  app.context.__b = {type: "nr-incoming", batch: "b7-IN", inbox: true, items: [{item: "i1", name: "Cave.nsf"}], files: [{name: "Cave.nsf", path: "Cave.nsf", url: W + "i1/Cave.nsf", size: files.get(W + "i1/Cave.nsf").length, item: "i1"}]};
  app.run(`window.dispatchEvent(__b)`);
  for (let i = 0; i < 200; i++) { await new Promise(r => setImmediate(r)); app.tick(10); }
  assert.deepEqual(j(app.context.__calls), [], "waits while the kept import is looked at");
  assert.equal(app.run("S.impQueue"), null);
  app.run("S.impResumeCheck = false");
  for (let i = 0; i < 5000 && !app.context.__calls.some(c => c[0] === "done"); i++) { await new Promise(r => setImmediate(r)); app.tick(10); }
  assert.deepEqual(j(app.context.__calls).map(c => c[0]), ["inboxDone", "done"], "then it runs");
  assert.equal(app.run("inboxMayStart()"), true, "nothing plays, nothing runs: the shell may start");
  // the waiting line while music plays
  app.context.__calls.length = 0;
  app.run("S.playing = true");
  app.run(`window.dispatchEvent({type: "nr-inbox-waiting", n: 3, line: "3 new files in your Import folder"})`);
  app.run(`playerSheetOpen("library")`);
  assert.equal(findIn(app, "pinbox").children[0].textContent, "3 new files in your Import folder");
  assert.equal(findIn(app, "pinboximport").textContent, "Import");
  findIn(app, "pinboximport").dispatchEvent({type: "click"});
  assert.equal(app.context.__stops, 1, "Import stops the music");
  assert.deepEqual(j(app.context.__calls), [["inboxScan", true]], "and looks with force");
  assert.equal(findIn(app, "pinbox"), null, "the line goes");
  app.run(`window.dispatchEvent({type: "nr-inbox-waiting", n: 0, line: ""})`);
  assert.equal(app.run("S.inboxWaiting"), null);
  // what came in: kept until OK (a relaunch reads it back)
  app.run(`window.dispatchEvent({type: "nr-inbox-note", line: "Imported 12 songs from your Import folder · 1 already in"})`);
  app.run(`playerSheetOpen("library")`);
  assert.equal(findIn(app, "pinboxnote").children[0].textContent, "Imported 12 songs from your Import folder · 1 already in");
  app.run("S.inboxNote = null; inboxNoteSet(null)");
  assert.equal(app.run("S.inboxNote"), "Imported 12 songs from your Import folder · 1 already in", "read back after a relaunch");
  app.run(`playerSheetOpen("library")`);
  findIn(app, "pinboxnote").children[1].dispatchEvent({type: "click"});
  assert.equal(app.run("S.inboxNote"), null);
  assert.equal(findIn(app, "pinboxnote"), null);
  // Settings › Import folder › Check now: a look, not forced
  app.context.__calls.length = 0;
  app.run(`S.player.tab = "settings"; playerSheetRender()`);
  findIn(app, "pinboxcheck").dispatchEvent({type: "click"});
  assert.deepEqual(j(app.context.__calls), [["inboxScan", false]]);
  // Help's chip: the entry, and a look
  app.context.__calls.length = 0;
  app.run(`PLAYER_HELP_ACTIONS.show_import_folder.run()`);
  assert.equal(app.run("S.player.tab"), "help");
  assert.deepEqual(j(app.context.__calls), [["inboxScan", false]]);
  app.run("delete window.Capacitor");
});

test("Import folder: answers per item from the queue's albums — songs to an album's first item, a stopped or never-started game puts its item back, a failed one gives its line, a game read from two items counts for both", async () => {
  const app = await createApp({edition: "player"});
  const inbox = {batch: "b1", items: [{item: "a"}, {item: "b"}, {item: "c"}, {item: "d"}, {item: "e"}, {item: "f"}], pre: {f: {songs: 0, already: 0, reason: "Bad.mid: couldn't read it (bad header)"}}};
  app.context.__in = inbox;
  app.context.__albums = [
    {label: "A1", st: "done", ok: 4, bad: ["Song 3: Couldn't read this song"], src: {zipFile: {nrItem: "a"}}},
    {label: "A2", st: "already", ok: 0, bad: [], src: {zipFile: {nrItem: "a"}}},
    {label: "B", st: "skipped", ok: 0, bad: [], src: {folderFiles: [{nrItem: "b"}]}},
    {label: "C", st: "failed", ok: 0, bad: [], msg: "no songs captured", src: {folderFiles: [{nrItem: "c"}]}},
    {label: "DE", st: "done", ok: 2, bad: [], src: {folderFiles: [{nrItem: "d"}, {nrItem: "e"}, {nrItem: "d"}]}},
  ];
  const r = j(app.run("impInboxResults(__in, __albums, [])"));
  assert.deepEqual(r, [
    {item: "a", ok: true, songs: 4, already: 1, reason: "A1 — Song 3: Couldn't read this song"},
    {item: "b", ok: false, songs: 0, already: 0, reason: "", notNow: true},
    {item: "c", ok: false, songs: 0, already: 0, reason: "C: no songs captured"},
    {item: "d", ok: true, songs: 2, already: 0, reason: ""},
    {item: "e", ok: true, songs: 0, already: 0, reason: ""},
    {item: "f", ok: false, songs: 0, already: 0, reason: "Bad.mid: couldn't read it (bad header)"},
  ]);
  // a game read from two items that failed, or never ran: both items get its reason, or both go back (never split)
  assert.deepEqual(j(app.run(`impInboxResults({items: [{item: "p"}, {item: "q"}, {item: "s"}, {item: "t"}]}, [{label: "PQ", st: "failed", msg: "needs ff7.psflib", src: {folderFiles: [{nrItem: "p"}, {nrItem: "q"}]}}, {label: "ST", st: "skipped", src: {folderFiles: [{nrItem: "s"}, {nrItem: "t"}]}}], [])`)), [
    {item: "p", ok: false, songs: 0, already: 0, reason: "PQ: needs ff7.psflib"},
    {item: "q", ok: false, songs: 0, already: 0, reason: "PQ: needs ff7.psflib"},
    {item: "s", ok: false, songs: 0, already: 0, reason: "", notNow: true},
    {item: "t", ok: false, songs: 0, already: 0, reason: "", notNow: true},
  ]);
  // a queue cut off by another (ran, never answered): what it never reached goes back to Import
  assert.deepEqual(j(app.run(`impInboxResults({items: [{item: "x"}]}, [], [], true)`)), [{item: "x", ok: false, songs: 0, already: 0, reason: "", notNow: true}]);
});

test("Import folder: the real queue takes the batch (S.impInboxIn), keeps it with the pick for a resume, and answers the shell even when no game was found", async () => {
  const app = await resumeApp();
  app.run(`__calls = []; __recs = []; __put = impSrcPut; impSrcPut = async rec => { __recs.push(JSON.parse(JSON.stringify(rec))); return __put(rec); };
    window.Capacitor = {Plugins: {Import: {done: async a => { __calls.push(["done", a.batch]); }, inboxDone: async a => { __calls.push(["inboxDone", a.batch, a.results]); }}}}`);
  app.run(`S.impInboxIn = {batch: "b8-IN", items: [{item: "i1", name: "Notes"}], pre: {}}; S.impBatchIn = "b8-IN"`);
  await app.run(`impQueueRun([], __openAlbum, null, async (add, at, keep) => { await keep({batch: "b8-IN"}); })`);
  for (let i = 0; i < 20; i++) await new Promise(r => setImmediate(r));
  assert.deepEqual(j(app.run("__recs"))[0].inbox, {batch: "b8-IN", items: [{item: "i1", name: "Notes"}], pre: {}}, "kept with the pick: a resume still answers");
  assert.deepEqual(j(app.run("__calls")), [["inboxDone", "b8-IN", [{item: "i1", ok: false, songs: 0, already: 0, reason: ""}]], ["done", "b8-IN"]], "nothing in it: answered (the shell files it as not a kind it takes)");
  app.run("S.impInboxIn = null; S.impBatchIn = null; delete window.Capacitor");
});

test("Import folder (Retro inbox review must-fix 1, should-fix 4): a copied inbox folder with no game in it (no S.impBatchIn, no keep) still answers the shell by the inbox's batch; one stopped while listing puts its items back", async () => {
  const app = await resumeApp();
  app.run(`__calls = [];
    window.Capacitor = {Plugins: {Import: {done: async a => { __calls.push(["done", a.batch]); }, inboxDone: async a => { __calls.push(["inboxDone", a.batch, a.results]); }}}}`);
  app.run(`S.impInboxIn = {batch: "b9-IN", items: [{item: "i1", name: "Only MIDI"}], pre: {}}; S.impBatchIn = null`);
  await app.run(`impQueueRun([], __openAlbum, null, async () => {})`);
  for (let i = 0; i < 20; i++) await new Promise(r => setImmediate(r));
  assert.deepEqual(j(app.run("__calls")), [["inboxDone", "b9-IN", [{item: "i1", ok: false, songs: 0, already: 0, reason: ""}]], ["done", "b9-IN"]], "answered: the shell is not left busy");
  app.run(`__calls = []; S.impInboxIn = {batch: "b10-IN", items: [{item: "i2", name: "Big"}], pre: {}}`);
  await app.run(`impQueueRun([], __openAlbum, null, async () => { S.impQueue.stop = true; })`);
  for (let i = 0; i < 20; i++) await new Promise(r => setImmediate(r));
  assert.deepEqual(j(app.run("__calls")), [["inboxDone", "b10-IN", [{item: "i2", ok: false, songs: 0, already: 0, reason: "", notNow: true}]], ["done", "b10-IN"]], "stopped: back to Import, not Couldn't import");
  app.run("S.impInboxIn = null; delete window.Capacitor");
});

test("Import folder (Retro inbox review must-fix 2): a kept inbox pick listed again after a reload (folderRelist) keeps its items, so the queue still answers them", async () => {
  const app = await resumeApp();
  app.run(`__seen = []; __realRun = impQueueRun; impQueueRun = async () => { __seen.push(S.impInboxIn && S.impInboxIn.batch); }`);
  const rec = {id: "imp-x", batch: "b11-IN", albums: [], inbox: {batch: "b11-IN", items: [{item: "i1", name: "Cave"}], pre: {}},
    relist: {files: [{f: {name: "Cave.nsf", size: 128, nrPath: "Cave/Cave.nsf"}, p: "Cave/Cave.nsf"}], info: null}};
  app.context.__rec = rec;
  assert.equal(await app.run("folderRelist(__rec)"), true);
  assert.deepEqual(j(app.run("__seen")), ["b11-IN"], "the relisted queue sees the inbox");
  assert.equal(app.run("S.impInboxIn"), null, "and it is let go after");
  app.run("impQueueRun = __realRun");
});

test("Import folder (Retro inbox review must-fix 3): the page tells the shell which claims its kept import holds (window.retroInboxKept), so a relaunch adopts them instead of moving them from under the resume", async () => {
  const app = await resumeApp();
  assert.equal(await app.run("inboxKept()"), null, "nothing kept");
  await app.run(`impSrcPut({id: "imp-k", started: 1, albums: [], batch: "b12-AB12CD", inbox: {batch: "b12-AB12CD", items: [{item: "i1", name: "A"}, {item: "i2", name: "B"}], pre: {}}})`);
  assert.deepEqual(j(await app.run("inboxKept()")), {batch: "b12-AB12CD", items: ["i1", "i2"]});
  await app.run(`impSrcPut({id: "imp-p", started: 1, albums: [], batch: "b13-AB12CD"})`);
  assert.equal(await app.run("inboxKept()"), null, "a pick of his holds no claims");
});

test("player: the roll redraws whole when the page is visible again (visibilitychange), not only on a window resize; big text lets the Library sheet grow", async () => {
  const app = await createApp({edition: "player"});
  app.run("canvas.width = 3; canvas.height = 3");
  app.docDispatch({type: "visibilitychange"});
  assert.notEqual(app.run("canvas.width"), 3, "a resume with no resize event still rebuilds the canvas");
  const css = readFileSync(path.join(root, "css/app.css"), "utf8");
  assert.match(css, /@media \(min-width: 481px\) and \(min-height: 501px\) \{\s*#playersheet\.on \{ position: fixed; inset: 0;[^}]*\}\s*body\[data-edition="player"\] #playersheet > \.sheet \{ flex: 1 1 auto; width: auto; max-width: none; max-height: none;/, "an iPad's Library fills the screen at every text size (retro-player#33; it floated, and 150%+ text gave it the window)");
  assert.match(readFileSync(path.join(root, "src/player/player.js"), "utf8"), /classList\.toggle\("psbigtext"/);
});
