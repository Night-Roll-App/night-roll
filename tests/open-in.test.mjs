// tests/open-in.test.mjs — the Retro Player's Open in Night Roll (retro-player#31, src/player/open-in.js): what is handed over, the
// menus' line, the game's list of songs, the sheet when Night Roll is not there, and that nothing on this device changes.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createApp } from "./harness.mjs";

const EX = JSON.parse(readFileSync(new URL("./fixtures/handover/retro-player.json", import.meta.url), "utf8")); // the example night-roll-ipad reads too
const j = x => JSON.parse(JSON.stringify(x));
const stub = s => JSON.stringify({title: s.title, album: s.gameTitle, capture: !s.key.startsWith("albums/imports/"), ...s.draft});
const STORE = Object.fromEntries(EX.songs.map(s => ["ff1roll-draft-" + s.key, stub(s)]));
const SECOND = "albums/nes/paper-lantern/night-ferry.mid";
const FIND = `globalThis.__by = (cls, el = document.getElementById("playermenubody")) => { const out = []; const w = n => { for (const c of (n && n.children) || []) if (c && typeof c === "object") { if (String(c.className || "").split(" ").includes(cls) || c.id === cls) out.push(c); w(c); } }; w(el); return out; }`;

// shell: null = a browser; else what the plugin's status says
async function player(shell, more = {}) {
  const app = await createApp({edition: "player", storage: {...STORE, ["ff1roll-draft-" + SECOND]: stub({...EX.songs[0], title: "Night Ferry"}), ...more}});
  app.run(FIND);
  app.context.__calls = []; app.context.__shell = shell; app.context.__opens = true; app.context.__urls = [];
  app.run(`window.open = u => { __urls.push(u); }`);
  if (shell) app.run(`window.Capacitor = {isNativePlatform: () => true, nativePromise: async (plugin, method, args) => { if (plugin !== "NightRoll") return {}; __calls.push([method, args]); if (__shell === "old") throw new Error("not implemented"); return method === "status" ? __shell : {opened: __opens}; }}`);
  return app;
}
const game = (app, title) => `playerGames().find(g => g.title === ${JSON.stringify(title)})`;
const sent = app => j(app.context.__calls).filter(c => c[0] === "open").map(c => c[1]);
const labels = app => j(app.run(`__by("psmenuitem").map(b => [(__by("psmilbl", b)[0] || b).textContent, !!b.disabled, (__by("psmiwhy", b)[0] || {}).textContent || ""])`));
const HERE = {pad: true, here: true}, NOT = {pad: true, here: false};

test("each song goes as the shared example says: the note and the file, byte for byte; nothing here changes", async () => {
  const app = await player(HERE);
  const before = app.run("JSON.stringify(songLS.keys().map(k => [k, songLS.getItem(k)]))");
  for (const s of EX.songs) {
    app.context.__calls.length = 0;
    assert.equal(await app.run(`openInStart(playerGameOf(${JSON.stringify(s.key)}), ${JSON.stringify(s.key)})`), "", s.is);
    const [a] = sent(app);
    assert.deepEqual(JSON.parse(a.song), s.note, s.is);
    assert.equal(a.midi, s.midi, s.is);
  }
  assert.equal(app.run("JSON.stringify(songLS.keys().map(k => [k, songLS.getItem(k)]))"), before);
});

test("the menus: a song's line hands that song over; a game's asks which song, and a game of one song does not", async () => {
  const app = await player(HERE);
  assert.equal(app.run(`playerMenuItems(${game(app, "Paper Lantern")}).filter(i => i.label === "Open in Night Roll…").length`), 1);
  assert.equal(app.run(`playerMenuItems(${game(app, "Tide Runner")}).filter(i => i.label === "Open in Night Roll").length`), 1);
  app.run(`playerTrackMenu(${game(app, "Paper Lantern")}, "${SECOND}", null)`);
  assert.deepEqual(labels(app).slice(0, 3), [["Add to favorites", false, ""], ["Add to playlist…", false, ""], ["Open in Night Roll", false, ""]]);
  assert.deepEqual(j(app.context.__calls), [], "nothing is asked or sent before the tap");
  await app.run(`openInStart(${game(app, "Paper Lantern")}, null)`);
  assert.deepEqual(labels(app).map(x => x[0]).sort(), ["Market Morning", "Night Ferry"]);
  assert.equal(sent(app).length, 0);
  app.run(`__by("psmenuitem").find(b => /Night Ferry/.test(b.getAttribute("aria-label"))).click()`);
  for (let i = 0; i < 20 && !sent(app).length; i++) await new Promise(r => setTimeout(r, 5));
  assert.equal(JSON.parse(sent(app)[0].song).title, "Night Ferry");
  assert.equal(app.run(`document.getElementById("playermenu").classList.contains("on")`), false);
});

test("without Night Roll: one sheet after the tap, true for an iPad, an iPhone and a browser; the store only from its button; one tap once it is there", async () => {
  const text = app => app.run(`["psopenin", "psformhint", "playeropeningo"].map(c => (__by(c)[0] || {}).textContent).join(" | ")`);
  const G = app => game(app, "Paper Lantern");
  for (const [shell, says] of [[NOT, /Once it is installed, come back here/], ["old", /Once it is installed/], [{pad: false, here: false}, /runs on an iPad only/], [null, /A web page can't hand it a song/]]) {
    const app = await player(shell);
    assert.equal(app.run(`document.getElementById("playermenu").classList.contains("on")`), false, "never by itself");
    await app.run(`openInStart(${G(app)}, "${SECOND}")`);
    assert.match(text(app), /turns a game's song into sheet music, guitar tab or a MIDI file\./);
    assert.match(text(app), says);
    assert.equal(sent(app).length, 0);
    app.run(`__by("playeropeningo")[0].click()`);
    if (shell) assert.ok(j(app.context.__calls).some(c => c[0] === "store")); else assert.deepEqual(j(app.context.__urls), ["https://apps.apple.com/app/id6826748263"]);
    app.run(`__by("playeropeninno")[0].click()`);
    assert.equal(app.run(`document.getElementById("playermenu").classList.contains("on")`), false);
  }
  const app = await player(NOT);
  app.context.setTimeout = setTimeout; // the sheet looks once a second
  await app.run(`openInStart(${G(app)}, "${SECOND}")`);
  app.context.__shell = HERE;
  for (let i = 0; i < 60 && !/on this iPad now/.test(text(app)); i++) await new Promise(r => setTimeout(r, 50));
  assert.match(text(app), /on this iPad now/);
  app.run(`__by("playeropeningo")[0].click()`);
  for (let i = 0; i < 40 && !sent(app).length; i++) await new Promise(r => setTimeout(r, 5));
  assert.equal(JSON.parse(sent(app)[0].song).title, "Night Ferry");
});

test("a song that stays here is grey and says why; one with no notes, too big, or not taken says one plain line", async () => {
  const empty = "albums/nes/paper-lantern/silence.mid";
  const app = await player(HERE, {["ff1roll-draft-" + empty]: stub({...EX.songs[0], title: "Silence", draft: {...EX.songs[0].draft, tracks: []}})});
  const G = game(app, "Paper Lantern");
  const why = app.run(`openInMenuItem({title: "Lantern Keep", house: true, songs: [["A", "a"], ["B", "b"]]}, null)[0].why`);
  assert.equal(why, "Comes with this app, for listening only");
  app.run(`playerMenuShow([], openInMenuItem({title: "Lantern Keep", house: true, songs: [["A", "a"]]}, "a"), "x")`);
  assert.deepEqual(labels(app), [["Open in Night Roll", true, why]]);
  const line = async p => { await app.run(`openInSend(${G}, ${JSON.stringify(p)})`); return app.run("S.infoFull"); };
  assert.equal(await line(empty), "“Silence” has no notes to open in Night Roll");
  assert.equal(sent(app).length, 0);
  app.context.__opens = false;
  assert.equal(await line(SECOND), "Night Roll did not open. Try again.");
  app.run(`songLS.setItem("ff1roll-draft-${SECOND}", JSON.stringify({title: "Night Ferry", capture: true, ppq: 480, timesig: [4, 4], tempos: [{tick: 0, usq: 500000}], tracks: [{name: "pulse1", notes: [{t: 0, d: 9, p: 60, v: 80}]}, ...Array.from({length: 70}, () => ({name: "x".repeat(60000), notes: []}))]}))`);
  app.context.__calls.length = 0;
  assert.equal(await line(SECOND), "“Night Ferry” is too big to open in Night Roll");
  assert.equal(sent(app).length, 0);
  assert.equal(app.run("S.openIn.busy"), false);
});

test("a song that came with the app goes from its own file, as a game's when it is one", async () => {
  const app = await player(HERE);
  app.context.__cat = JSON.parse(readFileSync(new URL("../albums/discover/catalogue.json", import.meta.url), "utf8"));
  app.run("discoverCatalogueSet(__cat)");
  const [p, title] = j(app.run("[discoverTracks()[0].path, discoverTracks()[0].title]"));
  assert.deepEqual(j(app.run(`openInNote(playerGameOf(${JSON.stringify(p)}), ${JSON.stringify(p)})`)).title, title);
  assert.equal(app.run(`openInKind(${JSON.stringify(p)})`), "nsf");
  assert.equal(app.run(`openInKind("albums/starters/fur-elise.mid")`), "");
});
