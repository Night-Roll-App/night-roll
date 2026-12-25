// tests/find-game.test.mjs — the Retro Player's Find a game (retro-player#28, to-do #3075): the search box of its first page
// answers on that page, from the names in tests/fixtures/covers (no network). Its look at each size is
// tests/e2e/find-game.spec.mjs (a real browser).
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createApp } from "./harness.mjs";

const read = f => readFileSync(new URL("../" + f, import.meta.url), "utf8");
const j = v => JSON.parse(JSON.stringify(v));
const TREE = "const __walk = (el, out = []) => { for (const c of (el && el.children) || []) if (c && typeof c === 'object') { out.push(c); __walk(c, out); } return out; }; const __has = (e, c) => String(e.className || '').split(' ').includes(c) || !!(e.classList && e.classList.contains(c));";
const all = (app, expr) => j(app.run("(() => { " + TREE + ' return __walk(document.getElementById("playerbody")).' + expr + "; })()"));
const draft = (t, album) => JSON.stringify({capture: true, title: t, ...(album ? {album} : {}), ppq: 96, timesig: [4, 4], tempos: [], tracks: []});
const D = p => "ff1roll-draft-albums/" + p;
const HIS = {[D("nes/castlevania-iii/track-01.mid")]: draft("Beginning"), [D("snes/super-metroid/track-01.mid")]: draft("Opening", "Super Metroid")};
const fix = f => JSON.parse(read("tests/fixtures/covers/" + f));
const NAMES = {"Nintendo_-_Nintendo_Entertainment_System": fix("nes-boxarts.json"), "Nintendo_-_Super_Nintendo_Entertainment_System": fix("snes-boxarts.json"), "Nintendo_-_Game_Boy": fix("gb-boxarts.json"), "Nintendo_-_Game_Boy_Color": fix("gbc-boxarts.json")};
const THREE = fix("repos.json").filter(r => NAMES[r.name]); // the systems these fixtures hold
// the database, from the saved lists: every address asked is kept in __asked; __net.online = false: no connection
const NET = `globalThis.__asked = []; globalThis.__net = {online: true};
  globalThis.fetch = (url, init = {}) => { __asked.push(url); if (!__net.online) return Promise.reject(new TypeError("Load failed"));
    const u = new URL(url), say = (status, body) => Promise.resolve({status, ok: status < 300, headers: {get: () => null}, json: () => Promise.resolve(JSON.parse(body))});
    if (u.host !== "api.github.com") return say(404, "{}");
    if (/^\\/orgs\\//.test(u.pathname)) return say(200, u.searchParams.get("page") === "1" ? __repos : "[]");
    const m = /^\\/repos\\/[^/]+\\/([^/]+)\\/git\\/trees\\/(.+)$/.exec(u.pathname);
    return say(200, m[2].startsWith("box-") ? __names[m[1]] : JSON.stringify({tree: [{path: "Named_Boxarts", type: "tree", mode: "040000", sha: "box-" + m[1]}]})); };`;
const type = (app, q) => { app.context.__q = q; app.run('(() => { ' + TREE + ' const e = __walk(document.getElementById("playerbody")).find(e => e.id === "playerfind"); e.value = __q; e.dispatchEvent(new Event("input")); })()'); };
const rows = app => all(app, "filter(e => __has(e, 'psrowmain')).map(e => e.getAttribute('aria-label'))");
const said = app => all(app, "find(e => e.id === 'playerfindsay').textContent");
const load = async app => { let is; app.run("findLoad()").then(v => { is = v; }); for (let i = 0; i < 400 && is === undefined; i++) { app.tick(1); await new Promise(r => setImmediate(r)); } return is; }; // the clock here is a hand-wound one
const button = (app, re) => app.run("(() => { " + TREE + " const b = __walk(document.getElementById('playerbody')).find(e => " + re + ".test(e.getAttribute('aria-label') || '') || " + re + ".test(typeof e.textContent === 'string' ? e.textContent : '')); if (!b) return false; b.click(); return true; })()");
async function player(storage = HIS, opts = {}) {
  const app = await createApp({edition: "player", storage, ...opts});
  app.context.__cat = JSON.parse(read("albums/discover/catalogue.json"));
  assert.equal(app.run("discoverCatalogueSet(__cat)"), true);
  app.context.__repos = JSON.stringify(THREE); app.context.__names = Object.fromEntries(Object.entries(NAMES).map(([k, v]) => [k, JSON.stringify(v)]));
  app.run(NET);
  await app.run("kvOpen()"); await app.run("coversLoad()");
  app.run('S.player.layout = "phone"; playerSheetOpen("discover")');
  return app;
}

test("the owner's complaint: the first page's search is a box on that page; typing in it never leaves for the Library", async () => {
  const app = await player();
  const boxes = all(app, "filter(e => e.type === 'search').map(e => e.id)");
  assert.deepEqual(boxes, ["playerfind"], "a real field, not a button that opens another page");
  type(app, "super");
  assert.equal(app.run("S.player.tab"), "discover");
  assert.equal(app.run("document.getElementById('playertitle').textContent"), "Find a game");
});

test("names: one entry per game, its regions, revisions and bad copies joined, written as a person writes it", async () => {
  const app = await player();
  const games = (names, sys = "nes") => { app.context.__l = [names]; app.context.__s = sys; return j(app.run("findGames(__l, __s)")); };
  const zelda = games(["Legend of Zelda, The - A Link to the Past (USA).png", "Legend of Zelda, The - A Link to the Past (Europe).png", "Legend of Zelda, The - A Link to the Past (Japan) (Rev 1).png", "Legend of Zelda, The - A Link to the Past (USA) (Beta).png"], "snes");
  assert.equal(zelda.length, 1);
  assert.equal(zelda[0].name, "The Legend of Zelda: A Link to the Past");
  assert.equal(zelda[0].files[0][1], "Legend of Zelda, The - A Link to the Past (USA).png", "the box he knows first");
  const cv = games(["Castlevania II - Simon's Quest (1988-12)(Konami)(US).png", "Castlevania II - Simon's Quest (1988-12)(Konami)(US)[b2].png", "Castlevania II - Simon's Quest Rev PRG0 (USA).png", "Castlevania - Dracula's Revenge (199x)(DreamWave Games)[h][Castlevania].png"]);
  assert.deepEqual(cv.map(g => [g.name, g.year, g.n]), [["Castlevania II: Simon's Quest", 1988, 3]], "a hobbyist's hack is no game he had");
  assert.deepEqual(["Ren _ Stimpy Show, The (USA)", "Where in Time Is Carmen Sandiego_ (USA)", "Battletoads_Double Dragon (USA)"].map(x => app.run("findTitle(" + JSON.stringify(x) + ")")), ["The Ren & Stimpy Show", "Where in Time Is Carmen Sandiego?", "Battletoads/Double Dragon"]);
});

test("search: real names as people type them, best first", async () => {
  const app = await player();
  app.context.__n = Object.fromEntries(Object.entries(NAMES).map(([k, v]) => [k, v.tree.map(e => e.path)]));
  app.run('var __ix = findIndexOf([...findGames([__n["Nintendo_-_Nintendo_Entertainment_System"]], "nes"), ...findGames([__n["Nintendo_-_Super_Nintendo_Entertainment_System"]], "snes"), ...findGames([__n["Nintendo_-_Game_Boy"], __n["Nintendo_-_Game_Boy_Color"]], "game-boy")])');
  const top = q => { app.context.__q = q; const g = j(app.run("(findCut(findSearch(__ix, __q))[0] || {}).g || null")); return g && [g.name, g.system]; };
  for (const [q, name, sys] of [["castlevania", "Castlevania", "nes"], ["casltevania 2", "Castlevania II: Simon's Quest", "nes"], ["castle vania", "Castlevania", "nes"], ["chorno triger", "Chrono Trigger", "snes"], ["megaman 7", "Mega Man 7", "snes"], ["Mega Man VII", "Mega Man 7", "snes"],
    ["zelda link to the past", "The Legend of Zelda: A Link to the Past", "snes"], ["final fantasy vi", "Final Fantasy VI", "snes"], ["ff6", "Final Fantasy VI", "snes"], ["pokémon crystal", "Pokemon: Crystal Version", "game-boy"], ["metroid 2", "Metroid II: Return of Samus", "game-boy"]]) assert.deepEqual(top(q), [name, sys], q);
  assert.equal(top("asdfqwer"), null);
  assert.equal(top("a"), null, "one letter is no question yet");
  // the famous one near the top, whatever its name starts with; an English name before a Japanese one; no far-fetched answers
  const names = q => { app.context.__q = q; return j(app.run("findCut(findSearch(__ix, __q)).map(h => h.g.name)")); };
  assert.ok(names("mario").slice(0, 12).some(n => /^Super Mario/.test(n)), names("mario").slice(0, 12).join(", "));
  for (const q of ["halo", "wii sports", "golden sun"]) assert.deepEqual(names(q), [], q);
  for (const [q, n] of [["mmx", "Mega Man X"], ["lttp", "The Legend of Zelda: A Link to the Past"], ["zelda 1", "The Legend of Zelda"], ["smrpg", "Super Mario RPG: Legend of the Seven Stars"]]) assert.equal(names(q)[0], n, q);
  assert.equal(names("alttp")[0], "The Legend of Zelda: A Link to the Past"); assert.equal(names("dkc2")[0] || "", app.run("findCut(findSearch(__ix, 'donkey kong country 2'))[0]?.g.name || ''"));
  assert.ok(!names("super mario bros 3").includes("Super Mario Bros."), "another number of the series is another game");
  assert.ok(!j(app.run("findCut(findSearch(__ix, 'mega man 7')).map(h => h.g.name)")).includes("Mega Man X"), "a 7 is never another number");
  assert.deepEqual(j(app.run('["castlevania snes", "tetris game boy", "game boy"].map(findSplit)')), [["castlevania", "snes"], ["tetris", "game-boy"], ["game boy", ""]], "a system's name at the end limits the search to it");
});

test("the page: says the names are on their way, then his own first and the others under them; one tap plays his", async () => {
  const app = await player();
  type(app, "castlevania");
  assert.deepEqual(rows(app), ["Play Castlevania III, NES · 1 song, in your Library"], "his own at once, before any name came");
  for (let i = 0; i < 20 && !said(app); i++) await new Promise(r => setImmediate(r));
  assert.match(said(app), /Getting the list of games, this first time only/);
  await load(app);
  assert.equal(said(app), "");
  const heads = all(app, "filter(e => __has(e, 'pshead')).map(e => e.textContent)");
  assert.equal(heads[0], "IN YOUR LIBRARY · TAP TO PLAY"); assert.match(heads[1], /^NOT IN YOUR LIBRARY · \d+ GAMES$/);
  assert.equal(rows(app)[1], "Castlevania, NES · 1987, not in your Library");
  assert.equal(app.run("S.player.tab"), "discover");
  assert.ok(app.run("__asked.length") > 0 && j(app.run("__asked")).every(u => !/castlevania/i.test(u)), "what he types is in no address");
  app.run("(() => { " + TREE + " __walk(document.getElementById('playerbody')).find(e => __has(e, 'psrowmain')).click(); })()");
  assert.equal(app.run("S.albumRun.list[0][1]"), "albums/nes/castlevania-iii/track-01.mid");
  // the filter: that system alone
  app.run('playerSheetOpen("discover")'); assert.ok(button(app, "/^SNES/"));
  assert.ok(rows(app).length && rows(app).every(r => /, SNES/.test(r)), rows(app).slice(0, 4).join("\n"));
  assert.equal(all(app, "filter(e => e.id === 'playerfindweb').length"), 1, "a way on when none of these is it");
  // the words he typed again, in his own songs
  assert.ok(button(app, "/in your songs/")); assert.deepEqual([app.run("S.player.tab"), app.run("S.player.search")], ["library", "castlevania"]);
});

test("a game he does not have: one link to the browser's search, no site named; with the switch off how to add a file", async () => {
  for (const webFind of [true, false]) {
    const app = await player(HIS, {webFind});
    type(app, "chrono trigger"); await load(app);
    assert.ok(button(app, "/^Chrono Trigger,/"));
    const links = all(app, "filter(e => typeof e.href === 'string' && e.href).map(e => [e.href, e.target, e.rel, e.getAttribute('aria-label')])"), text = all(app, "map(e => typeof e.textContent === 'string' ? e.textContent : '')").join("\n");
    if (webFind) {
      assert.equal(links.length, 1);
      const u = new URL(links[0][0]);
      assert.equal(u.searchParams.get("q"), "Chrono Trigger Super NES music spc");
      assert.deepEqual(links[0].slice(1), ["_blank", "noopener", "Search the web for its music. Opens your browser"]);
      assert.match(text, /open it and choose Retro Player/);
    } else { assert.deepEqual(links, []); assert.match(text, /Open it in Files and choose Retro Player, or import it here/); assert.doesNotMatch(text, /web/i); }
    assert.doesNotMatch(text, /\b\w+\.(com|org|net|info)\b/);
    app.run("document.getElementById('playerbody').children[0].children[0].click()");
    assert.equal(app.run("(() => { " + TREE + " return __walk(document.getElementById('playerbody')).find(e => e.id === 'playerfind').value; })()"), "chrono trigger", "‹ goes back to the answers");
  }
});

test("no connection: his own are found and the page says why the others are not; saved names work without one, however old", async () => {
  const app = await player(); app.run("__net.online = false");
  type(app, "metroid"); await load(app);
  assert.match(rows(app)[0], /^Play Super Metroid/); assert.match(said(app), /^No connection\./);
  app.run("__net.online = true"); assert.ok(button(app, "/^Try again/")); await load(app);
  assert.equal(said(app), ""); assert.ok(rows(app).length > 1);
  app.run("S.find.games.clear(); S.find.index = null; S.find.load = {state: '', failed: []}; S.covers.repos = null; __net.online = false; var __now = Date.now; Date.now = () => __now() + 90 * 86400e3;");
  try { assert.equal(await load(app), true, "names from three months ago are names"); } finally { app.run("Date.now = __now"); }
  // covers off: the same list is not asked for, and the page says where it went
  const off = await player({...HIS, "nr-player-covers": "off"});
  type(off, "metroid"); await load(off);
  assert.match(said(off), /off in Settings/); assert.deepEqual(j(off.run("__asked.filter(u => /api\\.github/.test(u))")), []);
  assert.ok(button(off, "/^Turn covers on/")); await load(off); assert.equal(said(off), "");
});

test("an empty library: one free song and how to bring music; with his own games the free songs are neither on the front nor found", async () => {
  const app = await player({});
  const kick = a => all(a, "filter(e => __has(e, 'psdkicker')).map(e => e.textContent)");
  assert.deepEqual(kick(app), ["Try one now"]); assert.equal(all(app, "filter(e => e.id === 'playerbring').length"), 1);
  const his = await player(), song = his.run("discoverTracks()[0].title");
  assert.deepEqual(kick(his), ["Today's pick"]);
  type(his, song); assert.ok(!rows(his).some(r => r.includes(song) && /Play/.test(r)));
  // their credits: Settings, always
  his.run('playerSheetOpen("settings")'); assert.ok(button(his, "/Composers and licences/"));
  const text = all(his, "map(e => typeof e.textContent === 'string' ? e.textContent : '')").join("\n");
  for (const t of his.run("discoverTracks()")) assert.ok(text.includes(t.title), t.title);
});

// ---- the way back
const NEW = "loc:nes/mm-iii";
async function came(app, look, file, {title, folder = "nes/mm-iii", names = [file]} = {}) { // he looked for a game, and this file came in
  app.run("findClose(); playerSheetOpen('discover')"); type(app, look); await load(app);
  app.run("(() => { " + TREE + " __walk(document.getElementById('playerbody')).filter(e => __has(e, 'psrowmain')).find(e => /not in your Library/.test(e.getAttribute('aria-label'))).click(); })()");
  app.context.__k = D(folder + "/track-01.mid"); app.context.__d = draft("Song", title);
  app.run("songLS.setItem(__k, __d)"); app.context.__names2 = names;
  return app.run('findArrived("q1", "loc:' + folder + '", __names2)');
}
test("the way back: the file he then opens is filed under the game he looked for, by its name or its own tags; its songs stay as they are", async () => {
  for (const [look, file, title, folder] of [["mega man 3", "Mega Man 3 (NES)", undefined], ["mega man 3", "megaman3_nsf", undefined], ["mega man 3", "download", "Mega Man III"], ["mega man 3", "mm3", undefined], ["castlevania ii", "xyz", "Castlevania 2 - Simon's Quest"]]) {
    const app = await player(), before = app.run("songLS.getItem(__k || '') || ''" .replace("__k || ''", "''"));
    assert.equal(await came(app, look, file, {title}), true, look + " <- " + file + " / " + title);
    const g = j(app.run("playerGames().find(g => g.id === '" + NEW + "')"));
    assert.equal(app.run("findKey(" + JSON.stringify(g.title) + ")"), app.run("Object.values(findLinks())[0].key"), g.title);
    assert.equal(app.run("songLS.getItem(__k) === __d"), true, "nothing stored was renamed"); assert.equal(before, "");
    assert.ok(j(app.run("coverNamesOf(playerGames().find(g => g.id === '" + NEW + "'))")).some(n => app.run("findKey(" + JSON.stringify(n) + ")") === app.run("Object.values(findLinks())[0].key")), "its cover is looked up by that name");
    assert.deepEqual(j(app.run("findWants()")), [], "found: not looked for any more");
  }
});

test("the way back: another game, or the same name on another system, is added as always; Not this game undoes it; removing it forgets it", async () => {
  const app = await player();
  assert.equal(await came(app, "mega man 3", "Ducktales", {title: "Duck Tales"}), false);
  app.run("S.player.libGame = 'loc:nes/mm-iii'; playerSheetOpen('library')"); assert.ok(button(app, "/^This is Mega Man 3/"), "a name that says nothing: he can say it is that game");
  assert.equal(app.run("playerGames().find(g => g.id === 'loc:nes/mm-iii').title"), "Mega Man 3"); app.run("findNotThis('loc:nes/mm-iii')");
  assert.equal(await came(app, "mega man 3", "Mega Man 4", {title: "Mega Man 4", folder: "nes/mm4"}), false, "another number");
  const snes = await player(); assert.equal(await came(snes, "mega man 3 nes", "Mega Man 3", {folder: "snes/mega-man-3"}), false, "another system");
  const his = await player(); assert.equal(await came(his, "mega man 3", "mm3"), true);
  const title = () => his.run("playerGames().find(g => g.id === '" + NEW + "').title");
  assert.equal(title(), "Mega Man 3");
  his.run("S.player.libGame = '" + NEW + "'; playerSheetOpen('library')");
  assert.ok(button(his, "/^Not this game/")); assert.equal(title(), "Mm III"); assert.deepEqual(j(his.run("findLinks()")), {});
  const gone = await player(); await came(gone, "mega man 3", "mm3");
  gone.run("playerRemoveGame(playerGames().find(g => g.id === '" + NEW + "'))"); assert.deepEqual(j(gone.run("findLinks()")), {});
});

test("a trip to the browser that closed the app: what he typed and the page he was on are there again, for an hour", async () => {
  const app = await player(); type(app, "chrono trigger"); await load(app); button(app, "/^Chrono Trigger/");
  const kept = app.run("localStorage.getItem(FIND_KEY)");
  const again = await player({...HIS, "nr-player-find": kept});
  assert.deepEqual([again.run("S.find.q"), again.run("S.find.page.name")], ["chrono trigger", "Chrono Trigger"]);
  const late = await player({...HIS, "nr-player-find": kept.replace(/"at":\d+/, '"at":1')});
  assert.deepEqual([late.run("S.find.q"), late.run("S.find.page")], ["", null]);
});

test("his own row: another number of the series is not his answer; a game known by another name says so; its … opens", async () => {
  const app = await player({[D("nes/mega-man-2/track-01.mid")]: draft("Title"), [D("nes/cave/track-01.mid")]: draft("Cave")});
  app.run("__net.online = false"); type(app, "mega man 3"); await load(app);
  assert.deepEqual(rows(app), []);
  app.run("S.covers.rows.set('loc:nes/cave', {id: 'loc:nes/cave', state: 'found', file: 'Named_Boxarts/Contra (USA).png', box: 'Contra (USA).png'})");
  type(app, "contra"); assert.deepEqual(rows(app), ["Play Cave, NES · 1 song · also known as Contra, in your Library"]);
  assert.ok(button(app, "/^More for Cave/")); assert.equal(app.run("document.getElementById('playermenu').classList.contains('on')"), true);
});
