// tests/player.test.mjs — the Night Roll Retro Player edition
// (docs/plans/2026-11-28-retro-player.md): the player module boots only in
// its edition, the library/queue model, the zip reader, the loop count /
// fade / repeat hooks in transport+album, the phone chip budget, and the
// --player package.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync, existsSync, rmSync, mkdtempSync } from "node:fs";
import { deflateRawSync, inflateRawSync } from "node:zlib";
import { spawnSync } from "node:child_process";
import { tmpdir } from "node:os";
import path from "node:path";
import { createApp } from "./harness.mjs";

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
  assert.match(readFileSync(path.join(root, "src/import/hub.js"), "utf8"), /const z = await expandZips\(loaded\)/);
  assert.match(readFileSync(path.join(root, "index.html"), "utf8"), /\.sf2,\.zip,\.m3u/, "the picker offers .zip");
});

test("player: markup, CSS, module lists and help carry the edition", () => {
  const html = readFileSync(path.join(root, "index.html"), "utf8");
  for (const id of ["playerbar", "playersheet", "playerlib", "playerprev", "playernext", "playershuffle", "playerrepeat", "playerview", "playertracks", "playersettings", "ptab-library", "ptab-queue", "ptab-tracks", "ptab-settings", "ptab-about"]) assert.match(html, new RegExp('id="' + id + '"'), id);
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
  for (const id of ["playerplay", "playertrans", "playernowbtn", "playertime", "playerseg-roll", "playerseg-fall"]) assert.match(bar, new RegExp('id="' + id + '"'), id);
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
  assert.deepEqual(j(build.albums), ["Starters"]);
  assert.ok(existsSync(path.join(out, "src/player/player.js")));
  assert.ok(!existsSync(path.join(out, "vendor", "ai", "README.md")));
  rmSync(out, {recursive: true, force: true});
});

test("player: Fall on a phone fits the song's range — keys narrow to the window, never past the finger size, never under 12 px; the DAW keeps its floor", async () => {
  const app = await createApp({edition: "player"});
  // C2..C6 = 29 whites (+1 slack) in a 390 px window: 13 px keys; a one-octave song keeps the 36 px phone floor
  assert.equal(app.run("Math.round(playerFitPianoBase(390, 36, 84) * 10) / 10"), 13);
  assert.equal(app.run("playerFitPianoBase(390, 60, 71)"), 36);
  assert.equal(app.run("playerFitPianoBase(390, 21, 108)"), 12, "a whole-piano song on a phone floors at 12 px");
  assert.equal(app.run("playerFitPianoBase(900, 60, 71)"), 44);
  assert.equal(app.run("S.pianoKeyBase = 13; pianoKeyW(390)"), 13, "pianoKeyW reads the player's base");
  assert.equal(app.run("S.pianoKeyBase = null; pianoKeyW(390)"), 36, "null = the DAW's finger floor");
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
