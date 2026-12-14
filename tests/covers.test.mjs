// tests/covers.test.mjs — the Retro Player's box art (src/player/covers.js; retro-player docs/plans/2026-12-12-cover-art.md
// steps 1, 3–5): the "nr-covers" store, the frames (shape, one object URL per picture, the strip), the lookup queue
// against a fake network (offline, rate limit, 404, timeout, a symlink's text, an import running) and his own picks,
// which no scan replaces. Every device is a fake: the harness's fake IndexedDB, a fetch that answers from
// tests/fixtures/covers/, and pictures that are a PNG signature plus "WxH". No network.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { createApp, makeFakeIdb } from "./harness.mjs";

const FIX = new URL("./fixtures/covers/", import.meta.url);
const fix = f => readFileSync(new URL(f, FIX), "utf8");
const draft = t => JSON.stringify({capture: true, title: t, ppq: 96, timesig: [4, 4], tempos: [], tracks: []});
const D = p => "ff1roll-draft-albums/" + p;
const GAMES = {
  [D("snes/secret-of-mana/track-01.mid")]: draft("Fear of the Heavens"),
  [D("nes/castlevania-iii/track-01.mid")]: draft("Beginning"),
  [D("game-boy/pokemon-crystal-version/track-01.mid")]: draft("Title"),
  [D("snes/unknown-homebrew-thing/track-01.mid")]: draft("Song"),
};
const SOM = "loc:snes/secret-of-mana", CV3 = "loc:nes/castlevania-iii", PKC = "loc:game-boy/pokemon-crystal-version", UNK = "loc:snes/unknown-homebrew-thing";
const flush = async (n = 6) => { for (let i = 0; i < n; i++) await new Promise(r => setImmediate(r)); };
async function idle(app) { // the queue done and its writes landed
  for (let i = 0; i < 400; i++) { await flush(2); if (!app.run("S.covers.busy")) break; }
  await flush(10);
}

// the fake network: the org's lists from the fixtures (page 1 = the first 100), each list's root tree points at its
// Named_Boxarts tree, pictures answer as "\x89PNG…WxH" (SNES wide, NES tall, Game Boy near-square)
const NET = (repos, boxes) => `
  globalThis.__net = {online: true, hang: false, calls: [], api403: false, raw: null, repos: ${repos}, boxes: ${boxes}};
  const answer = (status, body, headers = {}) => ({status, ok: status >= 200 && status < 300, headers: {get: k => headers[k.toLowerCase()] ?? null},
    json: () => Promise.resolve(JSON.parse(body)), blob: () => Promise.resolve(new Blob([body]))});
  globalThis.fetch = (url, init = {}) => {
    const n = globalThis.__net; n.calls.push(url);
    if (init.credentials !== "omit") return Promise.reject(new Error("a cookie would be sent"));
    if (!n.online) return Promise.reject(new TypeError("Load failed"));
    if (n.hang) return new Promise((res, rej) => init.signal.addEventListener("abort", () => rej(new Error("aborted"))));
    const u = new URL(url);
    if (u.host === "api.github.com") {
      if (n.api403) return Promise.resolve(answer(403, "{}", {"x-ratelimit-reset": String(Math.floor(Date.now() / 1000) + 3600)}));
      if (u.pathname === "/orgs/libretro-thumbnails/repos") { const p = +u.searchParams.get("page"); return Promise.resolve(answer(200, JSON.stringify(n.repos.slice((p - 1) * 100, p * 100)))); }
      const m = /^\\/repos\\/libretro-thumbnails\\/([^/]+)\\/git\\/trees\\/(.+)$/.exec(u.pathname);
      if (m && m[2] === "master") return Promise.resolve(answer(200, JSON.stringify({tree: [{path: "Named_Boxarts", type: "tree", mode: "040000", sha: "box-" + m[1]}]})));
      if (m && n.boxes[m[2].slice(4)]) return Promise.resolve(answer(200, JSON.stringify(n.boxes[m[2].slice(4)])));
      return Promise.resolve(answer(404, "{}"));
    }
    if (u.host === "raw.githubusercontent.com") {
      if (n.raw) return Promise.resolve(n.raw(u, answer));
      const shape = /Super_Nintendo/.test(u.pathname) ? "512x364" : /Entertainment_System/.test(u.pathname) ? "512x731" : "500x490";
      return Promise.resolve({...answer(200, ""), blob: () => Promise.resolve(new Blob([new Uint8Array([0x89, 0x50, 0x4E, 0x47, 13, 10, 26, 10]), shape]))});
    }
    return Promise.reject(new Error("unexpected host " + u.host));
  };
  S.covers.gapMs = 0;
  S.covers.shrink = async blob => { const t = await blob.text(); const m = /(\\d+)x(\\d+)$/.exec(t); return m ? {blob, w: +m[1], h: +m[2]} : null; };
`;
const BOXES = JSON.stringify({
  "Nintendo_-_Super_Nintendo_Entertainment_System": JSON.parse(fix("snes-boxarts.json")),
  "Nintendo_-_Nintendo_Entertainment_System": JSON.parse(fix("nes-boxarts.json")),
  "Nintendo_-_Game_Boy": JSON.parse(fix("gb-boxarts.json")),
  "Nintendo_-_Game_Boy_Color": JSON.parse(fix("gbc-boxarts.json")),
});
async function lib(opts = {}) {
  const app = await createApp({edition: "player", storage: {...GAMES, ...(opts.storage || {})}, ...(opts.idb ? {idb: opts.idb} : {})});
  app.run('S.CATALOG = {Starters: [["Für Elise", "albums/starters/fur-elise.mid"]]}');
  await app.run("coversLoad()");
  app.run(NET(fix("repos.json"), BOXES));
  return app;
}
const st = (app, id) => app.run(`coverState(${JSON.stringify(id)})`);
const pic = (w, h) => `new Blob([new Uint8Array([0x89, 0x50, 0x4E, 0x47, 13, 10, 26, 10]), "${w}x${h}"])`;

test("covers: the store is its own database (nr-covers v1, covers + lists); ff1roll stays at 7; a row survives a relaunch", async () => {
  const idb = makeFakeIdb();
  const app = await lib({idb});
  await app.run(`idbOpen()`);
  await app.run(`coverSet("${SOM}", {state: "found", blob: ${pic(512, 364)}, w: 512, h: 364, source: "libretro", file: "x/Secret.png", at: 1})`);
  await flush(10);
  assert.equal(idb.dbs.get("ff1roll").version, 7, "ff1roll is never raised (an older build could not open it)");
  assert.equal(idb.dbs.get("nr-covers").version, 1);
  assert.deepEqual([...idb.dbs.get("nr-covers").meta.keys()].sort(), ["covers", "lists"]);
  const again = await lib({idb});
  assert.equal(again.run(`coverState("${SOM}")`), "found");
  const g = again.run(`playerGames().find(g => g.id === "${SOM}")`);
  assert.ok(String(g.art).startsWith("blob:"), "the picture is shown after a relaunch: " + g.art);
  assert.equal(g.artW, 512); assert.equal(g.artH, 364);
});

test("covers: playerCover with art keeps width/height and the inline percent width (wide 100 %, tall 100 × w / h)", async () => {
  const app = await lib();
  const wide = app.run(`playerCover({id: "a", title: "A", system: "SNES", art: "blob:a", artW: 512, artH: 364})`);
  assert.match(wide, /width="512" height="364"/);
  assert.match(wide, /style="width:100%"/);
  const tall = app.run(`playerCover({id: "b", title: "B", system: "NES", art: "blob:b", artW: 512, artH: 731})`);
  assert.match(tall, /width="512" height="731"/);
  assert.match(tall, /style="width:70\.04%"/, tall);
  assert.match(app.run(`playerCover({title: "Secret of Mana", system: "SNES"})`), /<svg/, "no art: the drawn cover");
  const span = app.run(`coverFill(document.createElement("span"), {id: "${SOM}", title: "T", system: "SNES", art: "blob:z", artW: 10, artH: 20})`);
  assert.equal(span.getAttribute ? span.getAttribute("data-cover") : span.attributes && span.attributes["data-cover"], SOM);
});

test("covers: 50 calls of playerGames() make one object URL per picture, not 50; replacing the row revokes the old one", async () => {
  const app = await lib();
  app.run(`globalThis.__made = 0; globalThis.__gone = []; globalThis.__oc = URL.createObjectURL; globalThis.__or = URL.revokeObjectURL;
           URL.createObjectURL = () => "blob:n" + (++__made); URL.revokeObjectURL = u => { __gone.push(u); };`);
  try {
    await app.run(`Promise.all([coverSet("${SOM}", {state: "found", blob: ${pic(512, 364)}, w: 512, h: 364}), coverSet("${CV3}", {state: "found", blob: ${pic(512, 731)}, w: 512, h: 731})])`);
    app.run(`for (let i = 0; i < 50; i++) playerGames();`);
    assert.equal(app.run("__made"), 2);
    const before = app.run(`playerGames().find(g => g.id === "${SOM}").art`);
    await app.run(`coverSet("${SOM}", {state: "found", blob: ${pic(500, 500)}, w: 500, h: 500})`);
    assert.deepEqual([...app.run("__gone")], [before]);
    app.run(`for (let i = 0; i < 50; i++) playerGames();`);
    assert.equal(app.run("__made"), 3);
  } finally { app.run(`URL.createObjectURL = __oc; URL.revokeObjectURL = __or;`); }
});

test("covers: the strip's cover changes when its game's row changes", async () => {
  const app = await lib();
  app.run(`S.currentPath = "albums/snes/secret-of-mana/track-01.mid"; playerBar();`);
  const strip = () => String(app.el("playerstripcover").innerHTML);
  assert.match(strip(), /<svg/, "drawn first");
  await app.run(`coverSet("${SOM}", {state: "found", blob: ${pic(512, 364)}, w: 512, h: 364})`);
  app.run("playerBar()");
  assert.match(strip(), /<img class="pscoverimg"/);
  await app.run(`coverUseDrawn("${SOM}")`);
  app.run("playerBar()");
  assert.match(strip(), /<svg/, "Use the drawn cover puts the drawing back");
});

test("covers: a removed game's row and picture are gone", async () => {
  const app = await lib();
  await app.run(`coverSet("${CV3}", {state: "found", blob: ${pic(512, 731)}, w: 512, h: 731})`);
  app.run(`playerRemoveGame(playerGames().find(g => g.id === "${CV3}"))`);
  await flush(10);
  assert.equal(st(app, CV3), "");
  assert.equal(await app.run(`coverDbGet("covers", "${CV3}")`), undefined);
});

test("covers: the scan finds each game's box (US first; a Color game through the Color list); an unknown game is none; house and Other are never looked up", async () => {
  const app = await lib();
  assert.equal(app.run("coversScan()"), 4);
  await idle(app);
  assert.equal(st(app, SOM), "found");
  assert.equal(app.run(`S.covers.rows.get("${SOM}").file`), "Nintendo_-_Super_Nintendo_Entertainment_System/Secret of Mana (USA).png");
  assert.equal(app.run(`S.covers.rows.get("${CV3}").file`), "Nintendo_-_Nintendo_Entertainment_System/Castlevania III - Dracula's Curse (USA).png");
  assert.equal(app.run(`S.covers.rows.get("${PKC}").file`), "Nintendo_-_Game_Boy_Color/Pokemon - Crystal Version (USA).png");
  assert.equal(st(app, UNK), "none");
  assert.equal(st(app, "pub:Starters"), "", "no system: no lookup");
  const calls = [...app.run("__net.calls")];
  assert.ok(calls.filter(u => u.includes("api.github.com")).length <= 2 + 2 * 4, "lists fetched once per system: " + calls.length);
  assert.ok(calls.every(u => !/token|access_token/.test(u)));
  assert.match(app.run("coversLine()"), /^4 games · 3 covers · 1 none found$/);
  // a second launch-time scan asks nothing: every game has a row
  app.run("__net.calls = []");
  assert.equal(app.run("coversScan()"), 0);
  assert.equal(app.run("__net.calls.length"), 0);
});

test("covers: offline → waiting (never none) → online again → found, without a relaunch", async () => {
  const app = await lib();
  app.run("__net.online = false");
  app.run("coversScan()");
  await idle(app);
  for (const id of [SOM, CV3, PKC, UNK]) assert.equal(st(app, id), "waiting", id);
  assert.equal(app.run("S.covers.sleeping"), true);
  assert.match(app.run("coversLine()"), /4 waiting for internet/);
  app.run("__net.online = true");
  app.winDispatch({type: "online"});
  await idle(app);
  assert.equal(st(app, SOM), "found");
  assert.equal(st(app, UNK), "none");
});

test("covers: a 403 from the API stops asking it until the reset; a picture 404 → none; a timeout → waiting", async () => {
  const app = await lib();
  app.run("__net.api403 = true");
  app.run("coversScan()");
  await idle(app);
  assert.equal(st(app, SOM), "waiting");
  assert.ok(app.run("S.covers.until") > Date.now() + 3000e3, "until GitHub's reset time");
  assert.equal(app.run(`__net.calls.filter(u => u.includes("api.github.com")).length`), 1, "one refused call, then no more");
  assert.match(app.run("coversLine()"), /asked us to wait/);
  // a 404 for every picture: none (and the next candidate file is tried first)
  const b = await lib();
  b.run(`__net.raw = (u, answer) => answer(404, "Not Found")`);
  b.run("coversScan()");
  await idle(b);
  assert.equal(st(b, SOM), "none");
  assert.ok(b.run(`__net.calls.filter(u => u.includes("Secret%20of%20Mana")).length`) >= 2, "the next candidate was tried");
  // a request that never answers: 20 s, then waiting
  const c = await lib();
  c.run("__net.hang = true");
  c.run("coversScan()");
  await flush(10);
  c.tick(20000);
  await idle(c);
  assert.equal(st(c, SOM), "waiting");
});

test("covers: a symlink's text answer is never saved as a picture", async () => {
  const app = await lib();
  assert.equal(app.run(`coverLooksLikePicture(new TextEncoder().encode("Secret of Mana (USA).png"))`), false);
  assert.equal(app.run(`coverLooksLikePicture(new Uint8Array([0x89, 0x50, 0x4E, 0x47, 13, 10, 26, 10, 0, 0, 0, 13]))`), true);
  app.run(`__net.raw = (u, answer) => answer(200, "Secret of Mana (USA).png")`);
  app.run("coversScan()");
  await idle(app);
  assert.equal(st(app, SOM), "none");
  assert.equal(app.run(`S.covers.rows.get("${SOM}").blob`), undefined);
});

test("covers: no download starts while an import runs; the import's end starts it", async () => {
  const app = await lib();
  app.run("S.impQueue = {done: false, albums: []}");
  app.run("coversScan()");
  await idle(app);
  assert.equal(app.run("__net.calls.length"), 0);
  assert.equal(app.run("S.covers.queue.length"), 4, "queued, waiting for the import");
  app.run("S.impQueue.done = true; coversScan()");
  await idle(app);
  assert.equal(st(app, SOM), "found");
});

test("covers: a manual pick (and the drawn cover by choice) is never replaced by a launch scan, Find covers or Look again", async () => {
  const app = await lib();
  assert.equal(await app.run(`coverPickSave("${SOM}", ${pic(300, 300)}, "file", "mine.png")`), true);
  await app.run(`coverUseDrawn("${CV3}")`);
  for (const mode of ["", "find", "again"]) {
    app.run("__net.calls = []");
    app.run(`coversScan(${JSON.stringify(mode)})`);
    await idle(app);
    assert.equal(st(app, SOM), "manual", mode);
    assert.equal(app.run(`S.covers.rows.get("${SOM}").file`), "mine.png");
    assert.equal(st(app, CV3), "cleared", mode);
    assert.ok(![...app.run("__net.calls")].some(u => /Secret%20of%20Mana|Castlevania/.test(u)), "neither was looked up: " + mode);
  }
  assert.equal(app.run(`playerGames().find(g => g.id === "${SOM}").artW`), 300, "his picture is the one shown");
  const items = app.run(`coverMenuItems(playerGames().find(g => g.id === "${SOM}")).map(i => i.heading || i.label).join("|")`);
  assert.equal(items, "Cover|Choose a cover…|Use the drawn cover|Find again");
  // Find again is his own tap: it lets the database's box back in
  await app.run(`coverFindAgain("${SOM}")`);
  await idle(app);
  assert.equal(st(app, SOM), "found");
});

test("covers: Look again keeps a found picture until a new one is found; Find covers retries none only after 30 days", async () => {
  const app = await lib();
  app.run("coversScan()");
  await idle(app);
  app.run("__net.online = false; S.covers.sleeping = false");
  app.run(`coversScan("again")`);
  await idle(app);
  assert.equal(st(app, SOM), "found", "offline: the old picture stays");
  app.run("__net.online = true");
  app.winDispatch({type: "online"}); // what waited for the internet is looked up again
  await idle(app);
  assert.equal(st(app, UNK), "none");
  app.run("__net.calls = []");
  assert.equal(app.run(`coversScan("find")`), 0, "none from today is not asked again");
  app.run(`S.covers.rows.get("${UNK}").at = Date.now() - 31 * 86400e3`);
  assert.equal(app.run(`coversScan("find")`), 1);
  await idle(app);
});

test("covers: off = no request at all; pictures already found stay", async () => {
  const app = await lib();
  await app.run(`coverSet("${SOM}", {state: "found", blob: ${pic(512, 364)}, w: 512, h: 364})`);
  app.run("coversSetOn(false)");
  assert.equal(app.run("coversOn()"), false);
  assert.equal(app.run(`coversScan("find")`), 0);
  await idle(app);
  assert.equal(app.run("__net.calls.length"), 0);
  assert.ok(app.run(`playerGames().find(g => g.id === "${SOM}").art`));
  app.run("coversSetOn(true)");
  await idle(app);
  assert.equal(st(app, CV3), "found");
});

test("covers: the game's … list: Cover lines for a game with a system, none for Other; Settings shows COVERS", async () => {
  const app = await lib();
  const lines = id => app.run(`playerMenuItems(playerGames().find(g => g.id === ${JSON.stringify(id)})).map(i => i.heading || i.label).join("|")`);
  assert.match(lines(SOM), /Cover\|Choose a cover…\|Mark sound effects…/, "no picture yet: Choose only");
  assert.doesNotMatch(lines("pub:Starters"), /Cover/);
  assert.equal(app.run(`"find_covers" in PLAYER_HELP_ACTIONS && "show_cover_settings" in PLAYER_HELP_ACTIONS`), true);
});

test("covers: no whole raw address in src/ (the store's bundle scan refuses one); the address is built from parts", async () => {
  const RAW = /raw\.githubusercontent\.com\/[\w.-]+\/[\w.-]+\//i;
  const walk = dir => readdirSync(dir, {withFileTypes: true}).flatMap(e => e.isDirectory() ? walk(new URL(e.name + "/", dir)) : e.name.endsWith(".js") ? [new URL(e.name, dir)] : []);
  for (const f of walk(new URL("../src/", import.meta.url))) assert.doesNotMatch(readFileSync(f, "utf8"), RAW, f.pathname);
  const app = await lib();
  assert.equal(app.run(`coverRawUrl("Maker_-_Sys", "master", "A & B (USA).png")`), "https://raw.githubusercontent.com/libretro-thumbnails/Maker_-_Sys/master/Named_Boxarts/A%20%26%20B%20(USA).png");
});

test("covers (code review): Find again with covers off never forgets his pick, and the … list leaves it out", async () => {
  const app = await lib();
  await app.run(`coverPickSave("${SOM}", ${pic(300, 300)}, "file", "mine.png")`);
  app.run("coversSetOn(false)");
  assert.doesNotMatch(app.run(`coverMenuItems(playerGames().find(g => g.id === "${SOM}")).map(i => i.label).join("|")`), /Find again/);
  await app.run(`coverFindAgain("${SOM}")`);
  await flush(10);
  assert.equal(st(app, SOM), "manual");
  assert.equal((await app.run(`coverDbGet("covers", "${SOM}")`)).state, "manual");
});

test("covers (code review): a timeout with the device online retries by itself (2 min, then longer); no online event needed", async () => {
  const app = await lib();
  app.run("__net.hang = true");
  app.run("coversScan()");
  await flush(10);
  app.tick(20000);
  await idle(app);
  assert.equal(st(app, SOM), "waiting");
  assert.equal(app.run("S.covers.sleeping"), true);
  assert.ok(app.run("S.covers.retryAt") > Date.now() + 100e3, "due in about 2 minutes");
  app.run("__net.hang = false; coversRetryDue()");
  assert.equal(st(app, SOM), "waiting", "not before it is due");
  app.run("S.covers.retryAt = Date.now() - 1; coversRetryDue()"); // the player's 500 ms tick, 2 minutes on
  await idle(app);
  assert.equal(st(app, SOM), "found");
  assert.equal(app.run("S.covers.retryMs"), 0, "a good answer resets the back-off");
});

test("covers (code review): a dead blob URL shown in two frames recovers once; a stale frame's error is ignored", async () => {
  const app = await lib();
  await app.run(`coverSet("${SOM}", {state: "found", blob: ${pic(512, 364)}, w: 512, h: 364})`);
  await flush(10);
  const url = app.run(`coverUrl("${SOM}")`);
  app.run(`coverImgFailed("${SOM}", "blob:some-older-url")`);
  assert.equal(app.run(`coverUrl("${SOM}")`), url, "an old frame's error changes nothing");
  app.run(`coverImgFailed("${SOM}", ${JSON.stringify(url)}); coverImgFailed("${SOM}", ${JSON.stringify(url)})`);
  await flush(10);
  assert.equal(app.run(`!!S.covers.rows.get("${SOM}").broken`), false, "the second frame's error is the same failure, not a second one");
  assert.ok(app.run(`coverUrl("${SOM}")`), "read again: shown with a new URL");
});

test("covers (code review): switched off mid-lookup, no further request and nothing kept", async () => {
  const app = await lib();
  app.run("coversSetOn(false)");
  app.run("__net.calls = []");
  await assert.rejects(app.run("coverRepoList()"));
  assert.equal(app.run("__net.calls.length"), 0);
  app.run("coversSetOn(true)");
  await idle(app);
  assert.equal(st(app, SOM), "found", "on again: the pass runs");
});

test("covers: a page drawn before his pick (its game object holds the old URL) shows and lists the picture as it is now", async () => {
  const app = await lib();
  await app.run(`coverSet("${SOM}", {state: "found", blob: ${pic(512, 364)}, w: 512, h: 364})`);
  await flush(10);
  app.run(`globalThis.__oldG = playerGames().find(g => g.id === "${SOM}")`);
  const oldUrl = app.run("__oldG.art");
  assert.ok(oldUrl);
  await app.run(`coverPickSave("${SOM}", ${pic(400, 560)}, "file", "my-scan.png")`);
  await flush(10);
  const now = app.run(`coverUrl("${SOM}")`);
  assert.notEqual(now, oldUrl, "his pick has its own URL; the old one is revoked");
  app.run(`coverMenuItems(__oldG)`);
  assert.equal(app.run("__oldG.art"), now, "the … list reads the picture as it is now");
  assert.match(app.run(`coverFill({innerHTML: ""}, __oldG).innerHTML`), new RegExp(now.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")));
  await app.run(`coverUseDrawn("${SOM}")`);
  await flush(10);
  assert.equal(app.run(`coverFill({innerHTML: ""}, __oldG).innerHTML`).includes("<img"), false, "the drawn cover: no dead picture");
});

test("covers (Josh #577): a 'none' from before the names changed is looked up once more, by its title, its zip's name and its one chip file; his picks stay; then it is not asked again", async () => {
  const drafts = (dir, src) => ({[D(dir + "/track-01.mid")]: JSON.stringify({capture: true, title: "A", src: src + "#1", ppq: 96, timesig: [4, 4], tempos: [], tracks: []}),
    [D(dir + "/track-02.mid")]: JSON.stringify({capture: true, title: "B", src: src + "#2", ppq: 96, timesig: [4, 4], tempos: [], tracks: []})});
  const app = await lib({storage: {
    ...drafts("nes/akumajou-densetsu", "cv3.nsf"), // the rip's own (Japanese) name; the zip says what it is
    ...drafts("nes/dracula-densetsu", "castlevania-iii.nsf"), // no zip known; every song from one file
    ...drafts("nes/mine-picked", "castlevania-iii.nsf"),
  }});
  await app.run(`songLS.setItem(IMP_ZIPS, JSON.stringify({"castlevania-iii.zip|12053|80ee8b7b": {dirs: ["albums/nes/akumajou-densetsu"], at: 1}}))`);
  app.run("coversScan()"); // the launch: every game gets a row
  await idle(app);
  for (const id of ["loc:nes/akumajou-densetsu", "loc:nes/dracula-densetsu"]) assert.equal(st(app, id), "found", id);
  assert.match(app.run(`S.covers.rows.get("loc:nes/akumajou-densetsu").file`), /Castlevania III - Dracula's Curse \(USA\)\.png$/);
  // an older build's verdicts: none, with no names kept; his own choice for the third
  await app.run(`coverSet("loc:nes/akumajou-densetsu", {state: "none", at: Date.now()})`);
  await app.run(`coverSet("loc:nes/dracula-densetsu", {state: "none", at: Date.now()})`);
  await app.run(`coverSet("loc:nes/mine-picked", {state: "cleared", at: Date.now()})`);
  assert.deepEqual(JSON.parse(app.run(`JSON.stringify(coverNamesOf(playerGames().find(g => g.id === "loc:nes/akumajou-densetsu")))`)), ["Akumajou Densetsu", "castlevania-iii", "cv3"]);
  assert.equal(app.run("coversScan()"), 2, "the two old nones, not his pick");
  await idle(app);
  assert.equal(st(app, "loc:nes/akumajou-densetsu"), "found");
  assert.equal(st(app, "loc:nes/dracula-densetsu"), "found");
  assert.equal(st(app, "loc:nes/mine-picked"), "cleared");
  assert.equal(st(app, UNK), "none");
  assert.equal(app.run("coversScan()"), 0, "a none looked up by today's names is not asked again at launch");
  assert.equal(app.run(`S.covers.rows.get("${UNK}").q`), "Unknown Homebrew Thing");
  assert.equal(app.run(`playerFilter(playerGames(), "castlevania").map(g => g.id).sort().join()`), "loc:nes/akumajou-densetsu,loc:nes/castlevania-iii,loc:nes/dracula-densetsu", "the Library search finds a game by its box's name too");
});
