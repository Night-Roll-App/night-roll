// tests/retro-review.test.mjs — what a new user's walk through the Retro Player found (to-do #2762): a zip with no music
// in it gets a card with its name and the reason, however it was picked; a song that will not load is named in plain words
// and the list plays on; an import keeps the name it was picked with.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createApp } from "./harness.mjs";

const j = x => JSON.parse(JSON.stringify(x));
const free = rel => new Uint8Array(readFileSync("tests/fixtures/free/" + rel));
const blob = (bytes, name) => Object.assign(new Blob([bytes]), {name});
const drive = async (app, expr) => {
  let over = false, err;
  app.run(expr).then(() => { over = true; }, e => { err = e; over = true; });
  for (const end = Date.now() + 20000; !over && Date.now() < end;) { await new Promise(r => setTimeout(r, 1)); app.tick(1); }
  if (err) throw err;
  assert.ok(over, "ended: " + expr);
};
const cards = app => j(app.run("S.impQueue ? S.impQueue.albums.map(a => ({label: a.label, st: a.st, why: impPlainGame(a)})) : null"));
const page = async (picks, opts) => {
  const app = await createApp({edition: "player", ...opts});
  app.context.DecompressionStream = DecompressionStream; app.context.Response = Response; // the fixtures are deflated
  app.context.__NSF = {...(await import("../tools/nsf/nsf.mjs"))};
  app.run("chipModules.cache = Object.assign(chipModules.cache || {}, {nsf: __NSF})");
  app.context.__pick = picks.map(([rel, name]) => blob(typeof rel === "string" ? free(rel) : rel, name));
  app.run("globalThis.__open = openChipAlbum; openChipAlbum = async () => false"); // the listing and the cards are what is tested, not a capture
  return app;
};
const NONE = {label: "no-music.zip", st: "failed", why: "No music files in it."};

test("a zip with no music: its card, by name and with the reason, alone, among other zips and beside a loose file", async () => {
  const alone = await page([["no-music.zip", "no-music.zip"]]);
  await drive(alone, "openPickedFileList(__pick)");
  assert.deepEqual(cards(alone), [NONE]);
  assert.equal(alone.run(`document.getElementById("importsheet").classList.contains("on")`), true, "the import screen stays to say it");
  assert.equal(alone.el("impptitle").textContent, "Nothing was imported");
  assert.equal(alone.run("impUnopened(S.impQueue)"), "1 file has no game music");
  assert.equal(alone.run("impSrcAlbum(S.impQueue.albums[0].src).empty"), true, "kept with the pick: a resume shows it again");

  for (const pick of [[["starter-nes.zip", "starter-nes.zip"], ["no-music.zip", "no-music.zip"]], [["nsf/Cave.nsf", "Cave.nsf"], ["no-music.zip", "no-music.zip"]]]) {
    const app = await page(pick);
    await drive(app, "openPickedFileList(__pick)");
    const got = cards(app);
    assert.deepEqual(got.find(a => a.label === "no-music.zip"), NONE, pick[0][1]);
    assert.ok(got.length > 1, "the music in the pick has its cards too");
  }
  // a zip whose files will not come out is not called empty; one of MIDI files says what to do
  const cut = free("no-music.zip"); cut.fill(0xff, 4, 5); cut.fill(0xff, 0, 4);
  const odd = await page([[cut, "cut.zip"]]);
  await drive(odd, "openPickedFileList(__pick)");
  assert.deepEqual(cards(odd), [{label: "cut.zip", st: "failed", why: "Damaged or incomplete, so its files couldn't be read."}]);
  assert.equal(odd.el("impptitle").textContent, "Couldn't open it");
});

test("a zip with no music in a folder, and in the Import folder: the card, and one reason for the note", async () => {
  const app = await page([]);
  const f = blob(free("no-music.zip"), "no-music.zip"); f.nrPath = "My set/no-music.zip"; f.nrItem = "i1";
  app.context.__pick = [f];
  app.run(`S.impInboxIn = {batch: "b1", items: [{item: "i1", name: "no-music.zip"}], pre: {}}; S.__said = null; impInboxSay = q => { S.__said = impInboxResults(q.inbox, q.albums, q.unread, false); return S.__said; }`);
  await drive(app, "openPickedFileList(__pick)");
  assert.deepEqual(cards(app), [NONE]);
  assert.equal(j(app.run("S.__said"))[0].reason, "no-music.zip: No music files in it.");
});

test("a song that will not load: named in plain words, the next one plays, and the song that was open stays whole", async () => {
  const draft = (title, extra) => JSON.stringify({capture: true, title, ppq: 96, timesig: [4, 4], tempos: [{tick: 0, usq: 500000, sec: 0}], tracks: [{name: "a", notes: [{t: 0, d: 96, p: 60, v: 90, ch: 0}]}], ...extra});
  const D = "ff1roll-draft-albums/nes/test-game/";
  const app = await createApp({edition: "player", storage: {[D + "a.mid"]: draft("Title", {tempos: [], tracks: []}), [D + "b.mid"]: draft("Field"), [D + "c.mid"]: draft("Cave", {tempos: []})}});
  app.run(`S.__plays = []; play = Object.assign(async () => { S.__plays.push(S.songKey); }, {gen: 0});`);
  app.run(`S.albumRun = {album: null, list: ["a", "b"].map((x, i) => [["Title", "Field"][i], "albums/nes/test-game/" + x + ".mid"]), idx: 0, passes: 1, gen: 0}`);
  await drive(app, "albumPlayIdx(0)");
  assert.deepEqual(j(app.run("S.__plays")), ["albums/nes/test-game/b.mid"], "on to the next song");
  assert.equal(app.run("S.infoFull"), "“Title” skipped. Its file is damaged or incomplete.");
  // the only song of its list: said by name, and the open song is still the open song
  app.run(`S.albumRun = {album: null, list: [["Cave", "albums/nes/test-game/c.mid"]], idx: 0, passes: 1, gen: 0}`);
  await drive(app, "albumPlayIdx(0)");
  assert.equal(app.run("S.infoFull"), "“Cave” can't be played. Its file is damaged or incomplete.");
  assert.equal(app.run("S.songKey"), "albums/nes/test-game/b.mid");
  assert.equal(app.run("S.song.tempos.length > 0"), true, "never left half open");
  // every one broken: it stops, and names them
  app.run(`S.albumRun = {album: null, list: [["Title", "albums/nes/test-game/a.mid"], ["Cave", "albums/nes/test-game/c.mid"]], idx: 0, passes: 1, gen: 0}`);
  await drive(app, "albumPlayIdx(0)");
  assert.equal(app.run("S.infoFull"), "Stopped. “Title” and “Cave” can't be played. Their files are damaged or incomplete.");
  assert.ok(!j(app.run("S.statusHistory.map(l => l.text)")).some(l => /undefined|reading|TypeError/.test(l)), "no program words on screen");
  app.run(`playerPlayFailed(new TypeError("Cannot read properties of undefined (reading 'usq')"))`);
  assert.equal(app.run("S.infoFull"), "This song can't be played. Its file is damaged or incomplete.");
  // a song that never arrived (nothing answers here): its file is not called damaged
  app.run(`S.albumRun = {album: null, list: [["Gone", "albums/nes/test-game/gone.mid"]], idx: 0, passes: 1, gen: 0}`);
  await drive(app, "albumPlayIdx(0)");
  assert.equal(app.run("S.infoFull"), "“Gone” can't be played. It couldn't be loaded.");
});

test("an import keeps its name: a file's own capitals, and a folder of several games the name it was picked with", async () => {
  const app = await page([]);
  const caps = n => app.run(`impNameCaps(${JSON.stringify(n)})`);
  assert.equal(caps("Spring OST"), "Spring OST");
  assert.equal(caps("LANTERN KEEP II"), "Lantern Keep II", "all capitals: spelled out as before");
  assert.equal(caps("Legend Of The Lamp"), "Legend of the Lamp");
  app.context.__z = blob(free("starter-nes.zip"), "starter-nes.zip");
  app.run(`openChipAlbum = __open; openChipImport = async () => { S.nsfSess = {}; document.getElementById("impslug").value = "Battle"; return true; }`);
  await drive(app, `(async () => { const r = await zipPickAlbums(__z, "starter-nes.zip"); S.__names = []; for (const a of r.albums) { await openChipAlbum(a); S.__names.push([a.label, document.getElementById("impslug").value]); } })()`);
  assert.deepEqual(j(app.run("S.__names")).find(n => n[0] === "starter-nes — Ted Kerr"), ["starter-nes — Ted Kerr", "starter-nes — Ted Kerr"]);
  // what the songs keep, and what the Library shows
  app.run(`document.getElementById("impslug").value = "Spring OST"`);
  assert.deepEqual(j(app.run(`impAlbumStub("spring-ost")`)), {album: "Spring OST"});
  app.run(`document.getElementById("impslug").value = "Castle Quest"`);
  assert.deepEqual(j(app.run(`impAlbumStub("castle-quest")`)), {}, "nothing to keep when the folder says it");
  app.run(`songLS.setItem("ff1roll-draft-albums/nes/spring-ost/a.mid", JSON.stringify({capture: true, title: "A", album: "Spring OST", ppq: 96, timesig: [4, 4], tempos: [], tracks: []}))`);
  assert.ok(j(app.run("playerGames().map(g => g.title)")).includes("Spring OST"));
  assert.equal(app.run(`impDirTitle("albums/nes/spring-ost")`), "Spring OST");
});
