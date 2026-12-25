// tests/catalogue-no-changes.test.mjs — "no changes" (retro-player#29 AC3): a song of the shared catalogue whose licence
// forbids changes plays in the Retro Player, and Night Roll does not open it for editing and says why.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createApp } from "./harness.mjs";

const FILE = JSON.parse(readFileSync("albums/discover/catalogue.json", "utf8")), T = FILE.tracks[0], P = "albums/discover/" + T.files.notes.path;
const fixed = () => { const c = structuredClone(FILE); c.licences["CC-BY-ND-4.0"] = {name: "x", short: "CC BY-ND 4.0", version: "4.0", url: "https://x.y", plain: "x", allows: {share: true, sell: true, change: false}}; c.tracks[0].licence = "CC-BY-ND-4.0"; return c; };
async function app(edition, list) { // the page's own fetches answered from this repo, with `list` as the catalogue
  const a = await createApp({edition}), asked = [];
  a.context.__get = url => {
    const p = decodeURIComponent(String(url).replace(/[?#].*$/, "").replace(/^https?:\/\/[^/]+\/(night-roll\/)?/, "")); asked.push(p);
    let b = null;
    try { b = p.endsWith("discover/catalogue.json") ? list && Buffer.from(JSON.stringify(list)) : readFileSync(p); } catch (err) { /* a 404 */ }
    return b ? new Uint8Array(b) : null;
  };
  a.run(`fetch = async url => { const b = __get(url); return {ok: !!b, status: b ? 200 : 404, headers: {get: () => null}, clone() { return this; },
    json: async () => JSON.parse(new TextDecoder().decode(b)), text: async () => b ? new TextDecoder().decode(b) : "", arrayBuffer: async () => b.slice().buffer}; }`);
  a.context.__p = P;
  return {a, asked};
}
const WHY = "“" + T.title + "” is for listening only: its composer, " + T.composer + ", does not allow changes, so Night Roll can't open it for editing.";

test("Night Roll does not open a no-changes song, says why in one sentence, and leaves the open song alone", async () => {
  const {a, asked} = await app("web", fixed());
  a.run('S.song = {mine: true}; S.songKey = "albums/x/mine.mid"');
  assert.equal(await a.run("loadSong(__p)"), false);
  assert.equal(a.run("S.infoFull"), WHY);
  assert.equal(a.run("S.song.mine"), true); assert.equal(a.run("S.songKey"), "albums/x/mine.mid");
  assert.ok(!asked.includes(P), "its notes were not even asked for");
});

test("Night Roll opens one whose licence allows changes; with no list to read it opens none", async () => {
  const ok = await app("web", FILE);
  assert.notEqual(await ok.a.run("loadSong(__p)"), false, ok.a.run("S.infoFull"));
  assert.equal(ok.a.run("S.songKey"), P);
  for (const list of [null, {...FILE, tracks: FILE.tracks.slice(1)}]) {
    const {a} = await app("web", list);
    assert.equal(await a.run("loadSong(__p)"), false);
    assert.match(a.run("S.infoFull"), /can't find this song's licence/);
  }
});

test("the Retro Player plays it: it is listed, and the gate does not stand in its way", async () => {
  const {a} = await app("player", fixed());
  a.context.__cat = fixed();
  assert.equal(a.run("discoverCatalogueSet(__cat)"), true);
  assert.equal(a.run("discoverTrack(__p).mayChange"), false);
  assert.equal(await a.run("songNoEdit(__p)"), "");
  for (let i = 0; i < 100 && a.run("S.bootMarks.song") == null; i++) await new Promise(r => setTimeout(r, 20)); // its own first song first
  assert.notEqual(await a.run("loadSong(__p)"), false, a.run("S.infoFull"));
  assert.equal(a.run("S.songKey"), P);
});
