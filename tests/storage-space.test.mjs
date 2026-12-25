// tests/storage-space.test.mjs — the Retro Player's storage (night-roll#25): rendered audio in Caches is capped, oldest
// first (audio/bounce.js exportCache*); Settings › Storage measures each kind (player/space.js); Clear caches never
// removes an imported game, a song's notes, a mark or a cover he picked.
import test from "node:test";
import assert from "node:assert/strict";
import { createApp } from "./harness.mjs";

const MB = 1048576;
// the Caches directory as @capacitor/filesystem's readdir shows it: name, type, size, mtime
function fakeCaches(seed = []) {
  const files = new Map(seed.map(f => [f.name, {size: f.size, mtime: f.mtime}])), dirs = new Map([["incoming", [{name: "b1-AA", size: 3 * MB}]]]);
  let clock = 1000;
  return {
    files,
    async readdir({path}) {
      if (path === "") return {files: [...[...dirs.keys()].map(name => ({name, type: "directory", size: 0, mtime: 0})), ...[...files].map(([name, f]) => ({name, type: "file", size: f.size, mtime: f.mtime}))]};
      if (dirs.has(path)) return {files: dirs.get(path).map(f => ({...f, type: "file", mtime: 0}))};
      throw new Error("File does not exist");
    },
    async writeFile({path, data}) { files.set(path, {size: Math.floor(data.length * 3 / 4), mtime: ++clock}); return {uri: "file:///Caches/" + path}; },
    async deleteFile({path}) { if (!files.delete(path)) throw new Error("File does not exist"); },
  };
}
async function nativeApp(seed) {
  const app = await createApp({edition: "player"});
  app.context.capFs = fakeCaches(seed);
  app.context.__shared = [];
  app.run(`window.Capacitor = {isNativePlatform: () => true, Plugins: {Filesystem: capFs}, nativePromise: async (p, m, a) => { if (p === "Share") __shared.push(a.files); return {}; }}`);
  return app;
}
const names = app => [...app.context.capFs.files.keys()].sort();

test("rendered-audio cache: the plan drops the oldest first until the rest fit, never a file being shared", async () => {
  const app = await createApp({edition: "player"});
  const files = [{name: "c.wav", size: 50, mtime: 3}, {name: "a.wav", size: 50, mtime: 1}, {name: "b.wav", size: 50, mtime: 2}, {name: "d.wav", size: 50, mtime: 4}];
  const plan = (limit, keep) => JSON.parse(app.run(`JSON.stringify(exportCachePlan(${JSON.stringify(files)}, ${limit}, ${JSON.stringify(keep || [])}).map(f => f.name))`));
  assert.deepEqual(plan(200), [], "under the limit: nothing goes");
  assert.deepEqual(plan(150), ["a.wav"], "the oldest first");
  assert.deepEqual(plan(60), ["a.wav", "b.wav", "c.wav"]);
  assert.deepEqual(plan(60, ["a.wav"]), ["b.wav", "c.wav", "d.wav"], "a kept file is never dropped; newer ones go instead");
  assert.deepEqual(plan(0, ["d.wav"]), ["a.wav", "b.wav", "c.wav"], "the file being shared stays even when it alone is over the limit");
  assert.equal(app.run("EXPORT_CACHE_LIMIT"), 200 * MB);
});

test("rendered-audio cache: Download audio's WAV past 200 MB drops the oldest export, keeps the new one and shares it", async () => {
  const app = await nativeApp([{name: "old.wav", size: 120 * MB, mtime: 1}, {name: "mid.wav", size: 70 * MB, mtime: 2}, {name: "new-ish.wav", size: 9 * MB, mtime: 3}]);
  app.context.__blob = new Blob([new Uint8Array(3 * MB)]);
  await app.run(`deliverAudioFile(__blob, "song.wav")`);
  assert.deepEqual(names(app), ["mid.wav", "new-ish.wav", "song.wav"], "202 MB → the oldest went, the rest fit in 200 MB");
  assert.deepEqual(JSON.parse(JSON.stringify(app.context.__shared)), [["file:///Caches/song.wav"]], "the new file was handed to the share sheet");
  // a share of several files keeps all of its own
  app.context.__files = [{name: "p1.html", data: "x".repeat(10)}, {name: "p2.xml", data: "y"}];
  app.context.capFs.files.set("big.wav", {size: 150 * MB, mtime: 0});
  await app.run(`deliverFiles(__files)`);
  assert.ok(names(app).includes("p1.html") && names(app).includes("p2.xml"));
  assert.ok(!names(app).includes("big.wav"), "the oldest export went to make room");
});

test("Clear caches: a game, its songs' notes, a mark and a cover he picked all stay; only the caches go (night-roll#25 AC4)", async () => {
  const app = await nativeApp([{name: "shared.wav", size: 40 * MB, mtime: 5}, {name: "score.html", size: 2 * MB, mtime: 6}]);
  const KEY = "albums/snes/sky-quest/title.mid";
  await app.run(`(async () => {
    await idbNsfPutNow("sky-quest", null, {title: {n: 1, secs: 60, bytes: new Uint8Array(65536).fill(7)}}, "spc", {"sky.psflib": new Uint8Array(4096).fill(3)});
    await idbDraftPut(${JSON.stringify(KEY)}, [{name: "lead", notes: [{t: 0, d: 96, p: 60, v: 90}]}]);
    songLS.setItem(draftStoreKey(${JSON.stringify(KEY)}), JSON.stringify({title: "Title", capture: true, tracksRef: 1, effectUser: "song"}));
    songLS.setItem("ff1roll-notes-" + ${JSON.stringify(KEY)}, JSON.stringify([{b1: 1, q1: 1, text: "loop: 9.1"}]));
    await coverDbPut("covers", "loc:sky-quest", {state: "manual", blob: new Uint8Array(5000).fill(1), w: 512, h: 512, file: "mine.png", at: 1});
    await coverDbPut("covers", "loc:cave-run", {state: "found", blob: new Uint8Array(3000).fill(2), w: 512, h: 400, file: "Cave Run (USA).png", at: 2});
    await coverDbPut("lists", "repos", {at: 1, names: ["Nintendo_-_Super_Nintendo_Entertainment_System"]});
    await coverDbPut("lists", "names:snes", {at: 1, names: new Array(2000).fill("Some Game (USA).png")});
    await coverDbPut("lists", "alts:loc:cave-run", {at: 1, items: [{file: "a.png", blob: new Uint8Array(9000)}]});
    await coverDbPut("lists", "alts:loc:sky-quest", {at: 1, own: "japan", items: [{file: "j.png", blob: new Uint8Array(8000)}]});
  })()`);
  const snap = () => app.run(`(async () => JSON.stringify({
    nsf: await idbNsfGet("sky-quest"),
    draft: await idbDraftGet(${JSON.stringify(KEY)}),
    stub: songLS.getItem(draftStoreKey(${JSON.stringify(KEY)})),
    notes: songLS.getItem("ff1roll-notes-" + ${JSON.stringify(KEY)}),
    covers: await coverDbAll("covers"),
    own: await coverDbGet("lists", "alts:loc:sky-quest"),
  }))()`);
  const before = await snap();
  const m = JSON.parse(await app.run(`spaceMeasure().then(r => JSON.stringify(r))`));
  assert.ok(m.games >= 65536 + 4096, "games: the music files and the set's library " + m.games);
  assert.ok(m.songs > 0, "songs: the notes and the song list");
  assert.ok(m.covers >= 8000, "covers: both pictures");
  assert.equal(m.audio, 42 * MB, "the shared files at the top of Caches");
  assert.equal(m.imports, 3 * MB, "the shell's import copy in Caches/incoming");
  assert.equal(m.caches, m.audio + m.lists);

  const freed = await app.run(`spaceClearCaches()`);
  assert.ok(freed >= 42 * MB, "freed what it cleared " + freed);
  assert.equal(await snap(), before, "every game, note, mark and cover is exactly as it was");
  assert.deepEqual(names(app), [], "the shared audio is gone");
  const lists = JSON.parse(await app.run(`coverDbAll("lists").then(r => JSON.stringify(r.map(x => x[0])))`));
  assert.deepEqual(lists, ["alts:loc:sky-quest"], "the look-up lists are gone; the region box he made his own stays");
  const m2 = JSON.parse(await app.run(`spaceMeasure().then(r => JSON.stringify(r))`));
  assert.equal(m2.audio, 0);
  assert.equal(m2.games, m.games); assert.equal(m2.songs, m.songs); assert.equal(m2.covers, m.covers);
  assert.equal(m2.imports, 3 * MB, "an import's copies are never Clear caches'");
});

test("Settings › Storage: a line for each kind with its size, and Clear caches asks first", async () => {
  const app = await nativeApp([{name: "shared.wav", size: 12 * MB, mtime: 5}]);
  app.run(`playerSheetOpen("settings"); __first = document.getElementById("playerbody").children[0]`);
  await app.run(`S.player.space.busy`);
  // the sizes land in their own lines: a slider he holds is not taken away by a redraw of the whole page
  assert.equal(app.run(`document.getElementById("playerbody").children[0] === __first`), true, "the page was not drawn again");
  const text = id => app.run(`(() => { let hit = null; const w = el => { if (hit || !el) return; if (el.id === ${JSON.stringify(id)}) { hit = el; return; } for (const c of el.children || []) w(c); }; w(document.getElementById("playerbody")); const all = el => (el.textContent || "") + [...(el.children || [])].map(all).join(" "); return hit ? all(hit) : null; })()`);
  for (const k of ["games", "songs", "covers", "caches"]) assert.ok(text("pspace-" + k), "a line for " + k);
  assert.match(text("pspace-caches"), /Caches.*12\.0 MB|Caches.*12 MB/);
  assert.match(text("pspace-imports"), /Import copies.*3\.0 MB/, "an import's copies show while there are some");
  assert.match(text("pspaceline"), /never removes your games, songs or covers/);
  app.run(`__ask = playerClearCachesAsk()`);
  assert.equal(app.run(`document.getElementById("cfTitle").textContent`), "Clear caches?");
  assert.ok(app.run(`document.getElementById("cfOk").classList.contains("cfdanger")`), "the answer that clears is the Destructive kind");
  assert.match(app.run(`document.getElementById("cfBody").textContent`), /\(12 MB\) are removed from this .*Your games, songs and covers stay\./);
  app.run(`document.getElementById("cfCancel").onclick()`);
  await app.run(`__ask`);
  assert.deepEqual(names(app), ["shared.wav"], "Cancel clears nothing");
  app.run(`__ask = playerClearCachesAsk()`);
  app.run(`document.getElementById("cfOk").onclick()`);
  await app.run(`__ask`);
  assert.deepEqual(names(app), []);
  assert.match(text("pspaceline"), /^Cleared 12 MB\. Your games, songs and covers stay\.$/);
});
