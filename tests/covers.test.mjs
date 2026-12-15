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

// ---- an album's region boxes and Covers for all games (to-do #408, Josh #582/#583)
const gameOf = id => `playerGames().find(g => g.id === ${JSON.stringify(id)})`;
async function openAlbum(app, id) { await app.run(`coverAltsOpen(${gameOf(id)})`); await idle(app); for (let i = 0; i < 200 && app.run("!!(S.covers.alts && S.covers.alts.busy)"); i++) await flush(2); await flush(10); }
const slides = (app, id) => JSON.parse(app.run(`JSON.stringify(coverSlides(${gameOf(id)}).slides.map(s => s.kind + ":" + s.label))`));
const alt = (app, id, label) => `coverSlides(${gameOf(id)}).slides.find(s => s.label === ${JSON.stringify(label)})`;

test("covers #408: an album's region boxes are downloaded only when its page opens, kept for the next visit (offline too), and gone with the game", async () => {
  const app = await lib();
  app.run("coversScan()");
  await idle(app);
  assert.equal(await app.run(`coverDbGet("lists", "alts:${SOM}")`), undefined, "nothing before the page opens");
  app.run("__net.calls = []");
  await openAlbum(app, SOM);
  assert.deepEqual(slides(app, SOM), ["alt:USA", "alt:France", "alt:Germany", "alt:United Kingdom"]);
  assert.equal(app.run(`coverSlides(${gameOf(SOM)}).at`), 0, "the cover it has (USA) is the one shown");
  assert.equal(app.run("__net.calls.filter(u => /raw\\.githubusercontent/.test(u)).length"), 4, "one download per region box (the API lists were kept)");
  assert.equal(app.run("__net.calls.filter(u => /api\\.github/.test(u)).length"), 0);
  const kept = await app.run(`coverDbGet("lists", "alts:${SOM}").then(v => v.items.map(i => i.label + ":" + (i.blob ? i.w : "-")).join())`);
  assert.equal(kept, "USA:512,France:512,Germany:512,United Kingdom:512");
  // another page, then back, offline: what is kept shows, nothing asked
  await openAlbum(app, CV3);
  app.run("__net.online = false; __net.calls = []");
  await openAlbum(app, SOM);
  assert.equal(slides(app, SOM).length, 4);
  assert.equal(app.run("__net.calls.length"), 0);
  // Find again keeps them; the game leaving takes them
  await app.run(`coverForget("${SOM}", true)`);
  assert.ok(await app.run(`coverDbGet("lists", "alts:${SOM}")`));
  await app.run(`coverForget("${SOM}")`);
  await flush(10);
  assert.equal(await app.run(`coverDbGet("lists", "alts:${SOM}")`), undefined);
});

test("covers #408: the box left showing is the game's cover (manual, from the database); the latest swipe wins; a scan never replaces it", async () => {
  const app = await lib();
  app.run("coversScan()");
  await idle(app);
  await openAlbum(app, SOM);
  assert.equal(await app.run(`coverSlideChoose("${SOM}", ${alt(app, SOM, "Germany")})`), true);
  assert.equal(st(app, SOM), "manual");
  assert.match(app.run(`S.covers.rows.get("${SOM}").file`), /Secret of Mana \(Germany\)\.png$/);
  assert.match(app.run(`S.covers.rows.get("${SOM}").box`), /Secret of Mana \(USA\)\.png$/, "the usual box's name stays for the search");
  assert.equal(app.run(`coverSlides(${gameOf(SOM)}).at`), 2);
  assert.ok(app.run(`playerFilter(playerGames(), "secret of mana").some(g => g.id === "${SOM}")`));
  // two quick swipes, the first shrink slower: the second wins
  app.run(`(() => { const fast = S.covers.shrink; S.__gate = new Promise(r => { S.__open = r; }); S.covers.shrink = async (b, px) => { if (S.__slow) { S.__slow = false; await S.__gate; } return fast(b, px); }; })()`);
  app.run(`S.__slow = true; S.__all = Promise.all([coverSlideChoose("${SOM}", ${alt(app, SOM, "France")}), coverSlideChoose("${SOM}", ${alt(app, SOM, "United Kingdom")})])`);
  await flush(20);
  app.run("S.__open()");
  await app.run("S.__all");
  await flush(10);
  assert.match(app.run(`S.covers.rows.get("${SOM}").file`), /United Kingdom/, "the later swipe");
  for (const mode of ["", "find", "again"]) { app.run(`coversScan(${JSON.stringify(mode)})`); await idle(app); }
  assert.match(app.run(`S.covers.rows.get("${SOM}").file`), /United Kingdom/, "no scan replaces his swipe");
});

test("covers #408: his own picture is the album's first slide, kept in the store, so a swipe away and back never loses it", async () => {
  const app = await lib();
  app.run("coversScan()");
  await idle(app);
  await app.run(`coverPickSave("${SOM}", ${pic(300, 300)}, "file", "mine.png")`);
  await openAlbum(app, SOM);
  assert.deepEqual(slides(app, SOM)[0], "own:Your picture");
  await app.run(`coverSlideChoose("${SOM}", ${alt(app, SOM, "France")})`);
  assert.match(app.run(`S.covers.rows.get("${SOM}").file`), /France/);
  // a relaunch-like reopen: memory gone, the store still has it
  app.run("S.covers.alts = null");
  await openAlbum(app, SOM);
  assert.deepEqual(slides(app, SOM)[0], "own:Your picture");
  await app.run(`coverSlideChoose("${SOM}", coverSlides(${gameOf(SOM)}).slides[0])`);
  assert.equal(st(app, SOM), "manual");
  assert.equal(app.run(`S.covers.rows.get("${SOM}").file`), "mine.png");
  assert.equal(app.run(`S.covers.rows.get("${SOM}").w`), 300);
});

test("covers #408: Covers for all games — a region where there is one, the rest kept; his own files, the drawn cover and a corrected match stay; Default puts the usual box back", async () => {
  const app = await lib({storage: {[D("snes/final-fantasy-iv/track-01.mid")]: draft("Prelude")}});
  const FF4 = "loc:snes/final-fantasy-iv";
  app.run("coversScan()");
  await idle(app);
  assert.match(app.run(`S.covers.rows.get("${FF4}").file`), /Final Fantasy IV \(USA\)/);
  await app.run(`coverPickSave("${CV3}", ${pic(300, 300)}, "file", "mine.png")`);
  await app.run(`coverUseDrawn("${PKC}")`);
  app.run("__net.calls = []");
  assert.ok(app.run(`coverRegionSet("japan")`) >= 2);
  await idle(app);
  assert.match(app.run(`S.covers.rows.get("${FF4}").file`), /Final Fantasy IV \(Japan\)/, "the Japan box");
  assert.match(app.run(`S.covers.rows.get("${SOM}").file`), /Secret of Mana \(USA\)\.png$/, "no Japan box under its names: kept");
  assert.equal(app.run(`S.covers.rows.get("${CV3}").file`), "mine.png");
  assert.equal(st(app, PKC), "cleared");
  assert.equal(app.run("__net.calls.filter(u => /raw\\.githubusercontent/.test(u)).length"), 1, "one download: only the box that changed");
  assert.equal(app.run(`localStorage.getItem("${"nr-player-cover-region-done"}")`), "japan", "the pass finished");
  // a list pick of another game's box (his correction) stays under Default; a swipe does not
  await app.run(`coverSet("${SOM}", {state: "manual", blob: ${pic(512, 364)}, w: 512, h: 364, source: "libretro", file: "Nintendo_-_Super_Nintendo_Entertainment_System/Some Other Game (USA).png", at: 1})`);
  await openAlbum(app, FF4);
  await app.run(`coverSlideChoose("${FF4}", ${alt(app, FF4, "USA")})`);
  app.run(`coverRegionSet("japan")`); await idle(app);
  assert.match(app.run(`S.covers.rows.get("${FF4}").file`), /\(Japan\)/, "a swipe is replaced by the region he chose for all");
  app.run(`coverRegionSet("")`);
  await idle(app);
  assert.match(app.run(`S.covers.rows.get("${FF4}").file`), /Final Fantasy IV \(USA\)/, "Default: the usual box");
  assert.match(app.run(`S.covers.rows.get("${SOM}").file`), /Some Other Game/, "his correction stays");
  assert.equal(app.run(`coverRegionPref()`), "");
});

test("covers #408: a Covers for all games pass cut short by no internet runs again when it comes back", async () => {
  const app = await lib({storage: {[D("snes/final-fantasy-iv/track-01.mid")]: draft("Prelude")}});
  const FF4 = "loc:snes/final-fantasy-iv";
  app.run("coversScan()");
  await idle(app);
  app.run("__net.online = false");
  app.run(`coverRegionSet("japan")`);
  await idle(app);
  assert.match(app.run(`S.covers.rows.get("${FF4}").file`), /\(USA\)/, "offline: unchanged");
  assert.notEqual(app.run(`localStorage.getItem("nr-player-cover-region-done")`), "japan");
  app.run("__net.online = true; coversWake()");
  await idle(app);
  assert.match(app.run(`S.covers.rows.get("${FF4}").file`), /\(Japan\)/, "back online: the pass ran again");
  assert.equal(app.run(`localStorage.getItem("nr-player-cover-region-done")`), "japan");
});

test("covers #408: the lock screen gets the game's cover (a data: URL, its size and type) and is not re-sent while nothing changed", async () => {
  const app = await lib();
  app.run(`S.__md = 0; globalThis.MediaMetadata = class { constructor(o) { Object.assign(this, o); S.__md++; } }; navigator.mediaSession = {setActionHandler() {}, setPositionState() {}}`);
  app.run(`nowPlayingUpdate({title: "A", album: "G", playing: true})`);
  app.run(`nowPlayingUpdate({title: "A", album: "G", playing: false})`);
  assert.equal(app.run("S.__md"), 1, "the same title, game and picture: not set again");
  assert.match(app.run("navigator.mediaSession.metadata.artwork[0].src"), /icon-512/);
  app.run(`nowPlayingUpdate({title: "A", album: "G", art: {src: "data:image/jpeg;base64,AAAA", w: 512, h: 364, type: "image/jpeg"}})`);
  assert.equal(app.run("S.__md"), 2);
  assert.equal(app.run("JSON.stringify(navigator.mediaSession.metadata.artwork)"), JSON.stringify([{src: "data:image/jpeg;base64,AAAA", sizes: "512x364", type: "image/jpeg"}]));
  // the row's picture → a data: URL once, then playerBar sends it
  await app.run(`coverSet("${SOM}", {state: "found", blob: ${pic(512, 364)}, w: 512, h: 364})`);
  app.run(`globalThis.FileReader = class { readAsDataURL(b) { this.result = "data:image/png;base64,QQ=="; Promise.resolve().then(() => this.onload()); } }`);
  app.run(`S.__done = 0; coverArtData("${SOM}", () => S.__done++)`);
  await flush(10);
  assert.equal(app.run("S.__done"), 1);
  assert.equal(app.run(`coverArtData("${SOM}").src`), "data:image/png;base64,QQ==");
});

test("covers #408 (code review): a row found before this build keeps its box's name through a swipe; a region pass gives a game with no cover the usual box; a corrected match left by a swipe stays a slide after a relaunch", async () => {
  const app = await lib({storage: {[D("snes/final-fantasy-iv/track-01.mid")]: draft("Prelude")}});
  app.run("coversScan()");
  await idle(app);
  // an older build's row: no box
  await app.run(`(() => { const r = S.covers.rows.get("${SOM}"); delete r.box; })()`);
  await openAlbum(app, SOM);
  await app.run(`coverSlideChoose("${SOM}", ${alt(app, SOM, "Germany")})`);
  assert.match(app.run(`S.covers.rows.get("${SOM}").box`), /Secret of Mana \(USA\)\.png$/);
  assert.match(app.run(`coverBoxName("${SOM}")`), /Secret of Mana/);
  // no cover yet + a region it has no box of: the usual box, not nothing
  await app.run(`coverForget("${CV3}")`);
  app.run(`coverRegionSet("japan")`);
  await idle(app);
  assert.equal(st(app, CV3), "found");
  assert.match(app.run(`S.covers.rows.get("${CV3}").file`), /\(USA\)/);
  // his correction (another game's box from Choose a cover…), then a swipe, then a relaunch: still the first slide
  const FF4 = "loc:snes/final-fantasy-iv";
  await app.run(`coverSet("${FF4}", {state: "manual", blob: ${pic(512, 364)}, w: 512, h: 364, source: "libretro", file: "Nintendo_-_Super_Nintendo_Entertainment_System/Some Other Game (USA).png", at: 1})`);
  await openAlbum(app, FF4);
  await app.run(`coverSlideChoose("${FF4}", ${alt(app, FF4, "Japan")})`);
  app.run("S.covers.alts = null");
  await openAlbum(app, FF4);
  assert.deepEqual(slides(app, FF4), ["own:USA", "alt:USA", "alt:Japan"]);
  assert.match(app.run(`JSON.stringify(coverSlides(${gameOf(FF4)}).slides[0].row.file)`), /Some Other Game/);
});

// ---- Night Roll (the DAW edition): the same covers in its File → Open (docs/plans/2026-12-15-covers-in-night-roll.md)
async function daw() {
  const app = await createApp({edition: "web", storage: GAMES, idb: makeFakeIdb()});
  app.run('S.CATALOG = {Starters: [["Für Elise", "albums/starters/fur-elise.mid"]]}');
  app.run(NET(fix("repos.json"), BOXES));
  app.run('document.getElementById("fileopen").click()'); // File → Open…, the way he opens it (the rows landing redraw its list)
  return app;
}
// the harness's DOM has no selectors: walk the stub tree under an element
const TREE = `const __walk = (el, out = []) => { for (const c of (el && el.children) || []) { if (c && typeof c === "object") { out.push(c); __walk(c, out); } } return out; };`;
const nodes = (app, root, test) => app.run(`(() => { ${TREE} return __walk(document.getElementById(${JSON.stringify(root)})).filter(e => e.getAttribute && (${test})); })()`);
const ids = (app, test) => JSON.parse(app.run(`(() => { ${TREE} return JSON.stringify(__walk(document.getElementById("filesub")).filter(e => e.getAttribute && (${test})).map(e => e.getAttribute("data-cover") || e.getAttribute("data-coverstrip"))); })()`));
const ROWCOVER = `/nrsongcover/.test(e.className || "")`, STRIP = `e.getAttribute("data-coverstrip")`;

test("covers in Night Roll: File → Open… is the list that shows them (no dead surface): its click draws the top list, a game folder's strip comes with fsubFolder", async () => {
  const app = await daw();
  assert.ok(app.run('document.getElementById("filesub").classList.contains("on")'), "File → Open… opened its list");
  app.run(`fsubFolder("nes/castlevania-iii"); S.covers.gapMs = 0`);
  assert.deepEqual(ids(app, STRIP), [CV3]);
  app.run(`fsubImportAlbum("x")`); // an import-only album screen draws its header and strip the same way (no game here: none)
  assert.deepEqual(ids(app, STRIP), []);
});

test("covers in Night Roll: nothing is asked at launch; a system folder queues only its games, each row carrying its cover", async () => {
  const app = await daw();
  await flush(20);
  assert.equal(app.run("S.covers.started"), false, "the DAW's boot starts no covers");
  assert.equal(app.run("__net.calls.filter(u => /github/.test(u)).length"), 0);
  app.run(`fsubFolder("snes"); S.covers.gapMs = 0`); // the first sheet starts covers (initCovers1 sets the real gap)
  await app.run("S.covers.startP");
  await idle(app);
  assert.deepEqual(ids(app, ROWCOVER).sort(), [SOM, UNK].sort(), "each SNES game's row has a cover frame");
  assert.equal(st(app, SOM), "found");
  assert.equal(st(app, CV3), "", "an NES game the sheet never showed is not looked up");
  assert.ok(app.run(`S.covers.seen.has("${SOM}") && !S.covers.seen.has("${CV3}")`));
  app.run(`fsubFolder("snes")`);
  assert.match(nodes(app, "filesub", `e.getAttribute("data-cover") === "${SOM}"`)[0].innerHTML, /<img/, "the found picture on its row");
  app.run("coversWake()"); await idle(app);
  assert.equal(st(app, CV3), "", "a wake (online, back in the app) keeps to what the sheet showed");
  assert.ok(app.run(`coversScan("find")`) >= 1, "Settings' Find covers takes every game");
  await idle(app);
  assert.equal(st(app, CV3), "found");
});

test("covers in Night Roll: a game's folder opens on its covers strip; its region boxes come and a swipe makes one the cover", async () => {
  const app = await daw();
  app.run(`fsubFolder("snes/secret-of-mana"); S.covers.gapMs = 0`);
  await app.run("S.covers.startP");
  await idle(app);
  for (let i = 0; i < 200 && app.run("!!(S.covers.alts && (S.covers.alts.busy || !S.covers.alts.done))"); i++) await flush(2);
  await flush(10);
  assert.deepEqual(ids(app, STRIP), [SOM], "the strip sits in the game's folder");
  assert.deepEqual(slides(app, SOM), ["alt:USA", "alt:France", "alt:Germany", "alt:United Kingdom"]);
  app.run(`fsubFolder("snes/secret-of-mana")`);
  assert.equal(nodes(app, "filesub", `e.className === "pscoverslide"`).length, 4, "a redraw shows every region's box");
  assert.equal(await app.run(`coverSlideChoose("${SOM}", ${alt(app, SOM, "Germany")})`), true);
  assert.match(app.run(`S.covers.rows.get("${SOM}").file`), /Germany/);
  assert.equal(app.run("S.player.np"), null, "a swipe in the DAW sends nothing to the lock screen (the Retro's now-playing)");
  app.run(`fsubFolder("snes")`);
  assert.deepEqual(ids(app, STRIP), [], "a system folder has no strip");
});

test("covers in Night Roll: Settings › Other › Covers and the Ask covers action work in the DAW", async () => {
  const app = await daw();
  app.run("cfgCoversRender()");
  await app.run("S.covers.startP");
  assert.equal(nodes(app, "cfgcovers", `e.id === "pcoverfind"`).length, 1, "the Retro's COVERS block");
  const out = await app.run(`ASK_ACTIONS.find(a => a.name === "covers").run({op: "status"})`);
  assert.match(out, /^Covers: /);
  assert.doesNotMatch(out, /only in the Retro Player/);
});

test("covers in Night Roll: a published game he has copies of is one game (the published one): one lookup, one count", async () => {
  const app = await daw();
  app.run(`S.CATALOG = {"Secret of Mana": [["Fear of the Heavens", "albums/snes/secret-of-mana/track-01.mid"]]}`);
  assert.ok(app.run(`playerGames().some(g => g.id === "${SOM}")`), "playerGames lists the copy too");
  assert.equal(app.run(`coverGameOfFolder("snes/secret-of-mana").id`), "pub:Secret of Mana");
  assert.equal(app.run(`coverGames().filter(g => /secret-of-mana|Secret of Mana/.test(g.id)).length`), 1);
  await app.run("coversStart()"); app.run("S.covers.gapMs = 0");
  assert.equal(app.run(`coversScan("find")`), 4, "four games, not five");
  await idle(app);
  assert.equal(app.run(`coverState("pub:Secret of Mana")`), "found");
  assert.equal(app.run(`S.covers.rows.has("${SOM}")`), false, "no second row under the copy's id");
  assert.equal(app.run("coversCounts().games"), 4, "Secret of Mana once, Castlevania III, Pokemon Crystal, the homebrew");
});
