// tests/songstore.test.mjs — the Retro Player's song list in IndexedDB (src/platform/songstore.js,
// docs/plans/2026-12-03-retro-stub-store.md §7.1). Test numbers are the plan's. Every device here is a fake: a
// localStorage seeded before launch (as his phone's is) and a fake IndexedDB that outlives one app (a relaunch).
import test from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { createApp, makeFakeIdb } from "./harness.mjs";
import { readFileSync, readdirSync } from "node:fs";
import { join, relative, sep } from "node:path";
import { fileURLToPath } from "node:url";

const j = x => JSON.parse(JSON.stringify(x));
const stub = (t, extra = {}) => JSON.stringify({capture: true, title: t, ppq: 96, timesig: [4, 4], tempos: [], tracksRef: 1, ...extra});
const D = p => "ff1roll-draft-" + p;
// a small library: n stubs in two games, notes for some, the families that move and the ones that stay
function device(n = 20) {
  const s = {"ff1roll-mode": "learning", "ff1roll-lastsong": "albums/snes/g1/track-00.mid", "nr-player-repeat": "all", "ff1roll-jobs": "[]"};
  for (let i = 0; i < n; i++) {
    const p = "albums/" + (i % 2 ? "nes/g2" : "snes/g1") + "/track-" + String(i).padStart(2, "0") + ".mid";
    s[D(p)] = stub("Track " + i, {order: i + 1});
    if (i % 3 === 0) s["ff1roll-notes-" + p] = "[]";
  }
  s["ff1roll-view-roll-albums/snes/g1/track-00.mid"] = '{"x":1}';
  s["ff1roll-loud:3:albums/snes/g1/track-00.mid"] = "-14.2";
  s["nr-imported-zips"] = '[{"name":"g1.zip"}]';
  s[D("local/sketch.mid")] = JSON.stringify({title: "Sketch", tracks: []}); // a whole local draft: stays
  s[D("albums/starters/fur-elise.mid")] = stub("Für Elise"); // not an import folder: stays
  return s;
}
const MOVES = k => /^ff1roll-draft-albums\/(imports|nes|game-boy|snes|genesis|ps1|ps2|n64)\//.test(k) ||
  /^(ff1roll-(notes|ts|view|range|secdepth)-|ff1roll-loud:|nr-imp-trash-)/.test(k) || ["nr-imported-zips", "nr-imp-plans", "ff1roll-impsrc"].includes(k);
const moved = s => Object.fromEntries(Object.entries(s).filter(([k]) => MOVES(k)));
const sha = s => { const ks = Object.keys(s).sort(); return createHash("sha256").update(ks.map(k => k + "\0" + s[k] + "\0").join(""), "utf8").digest("hex"); };
const lsOf = app => Object.fromEntries(app.store);
// the old copy: every moved key of the seed is in localStorage with its value, and no moved key was added there (boot
// writes a few prefs of its own; those are not the song list)
function keptOld(app, s, why = "") {
  const ls = lsOf(app);
  for (const [k, v] of Object.entries(moved(s))) assert.equal(ls[k], v, "old copy keeps " + k + " " + why);
  for (const k of Object.keys(ls)) if (MOVES(k)) assert.ok(k in s, "a moved key was added to localStorage: " + k + " " + why);
}
const quiet = app => app.run("globalThis.__errs = []; logErrImpl = m => { __errs.push(String(m)); }; impEffectsBackfill = async () => 0"); // the backfill is not under test here
async function launch(storage, idb, extra = {}) {
  const app = await createApp({edition: "player", storage, idb, ...extra});
  quiet(app);
  await app.run("kvOpen()");
  return app;
}
const kvRows = idb => Object.fromEntries([...idb.rows("nr-kv", "kv").values()].map(r => [r.k, r.v]));
const marker = idb => idb.rows("nr-kv", "meta").get("state") || null;
const settle = (ms = 20) => new Promise(r => setTimeout(r, ms));

test("songstore 1: off without IndexedDB — every call is localStorage's, quota errors included", async () => {
  const app = await createApp({edition: "player", storage: device(4)});
  assert.equal(app.run("kvState().mode"), "off");
  assert.equal(app.run(`songLS.getItem(${JSON.stringify(D("albums/snes/g1/track-00.mid"))})`), stub("Track 0", {order: 1}));
  app.run(`songLS.setItem("ff1roll-notes-albums/snes/g1/x.mid", "[1]")`);
  assert.equal(app.store.get("ff1roll-notes-albums/snes/g1/x.mid"), "[1]");
  app.run(`localStorage.setItem = () => { const e = new Error("quota"); e.name = "QuotaExceededError"; throw e; }`);
  assert.throws(() => app.run(`songLS.setItem("ff1roll-notes-albums/snes/g1/y.mid", "[]")`), /quota/);
  assert.equal(await app.run("kvOpen()"), "off");
  // the DAW never moves, even with IndexedDB
  const daw = await createApp({storage: device(2), idb: makeFakeIdb()});
  assert.equal(daw.run("kvState().mode"), "off");
});

test("songstore: kvMoves — import and console-folder stubs and the per-song families move; local/, whole and starter drafts, prefs and jobs stay", async () => {
  const app = await createApp({edition: "player"});
  const m = k => app.run(`kvMoves(${JSON.stringify(k)})`);
  for (const k of [D("albums/imports/x/a.mid"), D("albums/ps2/x/a.mid"), D("albums/game-boy/x/a.mid"), "ff1roll-notes-albums/starters/a.mid", "ff1roll-ts-a", "ff1roll-view-roll-a", "ff1roll-range-a", "ff1roll-secdepth-a", "ff1roll-loud:3:a", "nr-imp-trash-2026-12-01-x", "nr-imported-zips", "nr-imp-plans", "ff1roll-impsrc"]) assert.equal(m(k), true, k);
  for (const k of [D("local/a.mid"), D("albums/starters/a.mid"), D("albums/compositions/a.mid"), "ff1roll-jobs", "ff1roll-lastsong", "ff1roll-recent", "nr-player-repeat", "ff1roll-edits-albums/nes/x/a.mid", "ff1roll-versions-a", "nr-kv"]) assert.equal(m(k), false, k);
  // the draft folders are storage.js's own: IMP_DIR and every CONSOLE_OF folder
  assert.deepEqual(j(app.run("KV_DRAFT_DIRS")).sort(), j(app.run(`[IMP_DIR, ...Object.values(CONSOLE_OF).map(c => "albums/" + c + "/")]`)).sort());
});

test("songstore 2: the move — every moved key copied; count, contents and SHA-256 match; the marker lands after the copy; prefs untouched", async () => {
  const s = device(20), idb = makeFakeIdb();
  const commits = [];
  idb.onCommit = db => { if (db === "nr-kv") commits.push({marked: !!marker(idb), rows: idb.rows("nr-kv", "kv").size}); };
  const app = await launch(s, idb);
  assert.equal(app.run("kvState().mode"), "live");
  assert.deepEqual(kvRows(idb), moved(s), "the store holds exactly the moved keys, string for string");
  const mk = marker(idb);
  assert.equal(mk.phase, "verified");
  assert.equal(mk.count, Object.keys(moved(s)).length);
  assert.equal(mk.sha, sha(moved(s)));
  assert.equal(app.run("kvState().moved.sha"), sha(moved(s)));
  assert.deepEqual(new Set(idb.rows("nr-kv", "meta").get("lsKeys")), new Set(Object.keys(moved(s))));
  assert.equal(commits.findIndex(c => c.marked), commits.length - 1, "the marker is the move's last commit");
  assert.equal(commits.at(-2).rows, mk.count, "…after every row landed");
  keptOld(app, s);
  for (const k of ["ff1roll-lastsong", "nr-player-repeat", "ff1roll-jobs"]) assert.equal(lsOf(app)[k], s[k]);
  assert.ok(lsOf(app)["nr-kv"], "the hint");
  assert.equal(app.run(`songLS.getItem(${JSON.stringify(D("albums/nes/g2/track-01.mid"))})`), s[D("albums/nes/g2/track-01.mid")]);
  assert.equal(app.run(`songLS.getItem(${JSON.stringify(D("local/sketch.mid"))})`), s[D("local/sketch.mid")], "a local draft reads from localStorage");
  assert.equal(app.run(`songLS.keys().filter(k => k.startsWith("ff1roll-draft-")).length`), 22, "keys(): the store's stubs and localStorage's local and starter drafts, once each");
});

test("songstore 4: localStorage full to the last character — the move still completes and the app goes live", async () => {
  const s = device(10), idb = makeFakeIdb();
  const app = await createApp({edition: "player", storage: s, idb});
  app.run(`globalThis.__refused = []; localStorage.setItem = k => { __refused.push(k); const e = new Error("The quota has been exceeded."); e.name = "QuotaExceededError"; throw e; }`);
  assert.equal(await app.run("kvOpen()"), "live");
  assert.equal(marker(idb).count, Object.keys(moved(s)).length);
  assert.deepEqual(j(app.run("__refused")).filter(k => k !== "nr-kv"), [], "no write but the hint was tried");
  app.run(`songLS.setItem("ff1roll-notes-albums/snes/g1/track-00.mid", "[9]")`);
  assert.equal(await app.run("songLS.flush()"), true);
  assert.equal(kvRows(idb)["ff1roll-notes-albums/snes/g1/track-00.mid"], "[9]");
});

test("songstore 5: killed at every point of the move — the relaunch ends in the same store as an uninterrupted run", async () => {
  const s = device(20), want = moved(s);
  const ref = makeFakeIdb();
  let commitsTotal = 0; // clear + chunks + marker
  ref.onCommit = db => { if (db === "nr-kv") commitsTotal++; };
  await launch(s, ref, {window: {__NR_KV_CHUNK: 3}});
  assert.ok(commitsTotal >= 9);
  for (let n = 0; n <= commitsTotal; n++) {
    const idb = makeFakeIdb();
    idb.fail = {only: "nr-kv", commitsLeft: n};
    const a1 = await createApp({edition: "player", storage: s, idb, window: {__NR_KV_CHUNK: 3}});
    quiet(a1);
    const p = a1.run("kvOpen()");
    for (let i = 0; i < 200 && !idb.fail.hangAll && a1.run("kvState().mode") === "opening"; i++) await settle(2);
    if (n < commitsTotal) assert.equal(a1.run("kvState().mode"), "opening", "killed after " + n + " commits");
    else await p;
    keptOld(a1, s, "(" + n + ")");
    if (n < commitsTotal) assert.equal(lsOf(a1)["nr-kv"], undefined, "no hint before the marker");
    if (n < commitsTotal) assert.equal(marker(idb), null, "no marker before the marker's commit (" + n + ")");
    idb.relaunch();
    const a2 = await launch(lsOf(a1), idb, {window: {__NR_KV_CHUNK: 3}});
    assert.equal(a2.run("kvState().mode"), "live", "relaunch after " + n);
    assert.deepEqual(kvRows(idb), want, "same store (" + n + ")");
    assert.equal(marker(idb).sha, sha(want));
  }
});

test("songstore 6: verify catches a wrong copy — a changed value or a dropped row: no marker, legacy, localStorage untouched; the next launch succeeds", async () => {
  for (const tamper of [rows => rows.map((r, i) => i === 3 ? {...r, v: r.v + " "} : r), rows => rows.slice(1)]) {
    const s = device(12), idb = makeFakeIdb();
    idb.fail.readGetAll = (rows, store) => store === "kv" ? tamper(rows) : rows;
    const a1 = await launch(s, idb);
    assert.equal(a1.run("kvState().mode"), "legacy");
    assert.match(a1.run("kvState().reason"), /did not verify/);
    assert.equal(marker(idb), null);
    keptOld(a1, s);
    assert.equal(lsOf(a1)["nr-kv"], undefined, "no hint");
    assert.equal(j(a1.run("__errs")).filter(m => /could not be moved/.test(m)).length, 1, "said once");
    assert.equal(a1.run(`songLS.getItem(${JSON.stringify(D("albums/snes/g1/track-00.mid"))})`), s[D("albums/snes/g1/track-00.mid")], "legacy reads localStorage");
    idb.relaunch();
    const a2 = await launch(lsOf(a1), idb);
    assert.equal(a2.run("kvState().mode"), "live");
    assert.deepEqual(kvRows(idb), moved(s));
  }
});

test("songstore 7: IndexedDB refuses — open error, quota on put, open never answers: legacy, nothing lost, one ⚠ line", async () => {
  for (const fail of [{open: true}, {put: true, only: "nr-kv"}, {openHang: true}]) {
    const s = device(6), idb = makeFakeIdb();
    idb.fail = {...fail};
    const app = await createApp({edition: "player", storage: s, idb});
    quiet(app);
    const p = app.run("kvOpen()");
    if (fail.openHang) { await settle(5); app.tick(5000); }
    assert.equal(await p, "legacy", JSON.stringify(fail));
    keptOld(app, s);
    assert.equal(lsOf(app)["nr-kv"], undefined);
    const said = j(app.run("__errs")).filter(m => /song list/.test(m));
    assert.equal(said.length, 1, JSON.stringify(fail));
    assert.match(said[0], /Nothing was changed/);
    app.run(`songLS.setItem("ff1roll-notes-albums/snes/g1/new.mid", "[]")`);
    assert.equal(app.store.get("ff1roll-notes-albums/snes/g1/new.mid"), "[]", "legacy: writes go to localStorage as before the move");
  }
});

test("songstore 8: moved before, hint present, IndexedDB fails now — the old copy read-only; no write reaches an old key", async () => {
  const s = device(6), idb = makeFakeIdb();
  const a1 = await launch(s, idb);
  const ls = lsOf(a1);
  assert.ok(ls["nr-kv"]);
  idb.relaunch(); idb.fail.open = true;
  const a2 = await launch(ls, idb);
  assert.equal(a2.run("kvState().mode"), "legacy");
  assert.match(j(a2.run("__errs")).join("\n"), /copy from before the move/);
  const k = D("albums/snes/g1/track-00.mid");
  assert.equal(a2.run(`songLS.getItem(${JSON.stringify(k)})`), s[k]);
  a2.run(`songLS.setItem(${JSON.stringify(k)}, "changed"); songLS.removeItem(${JSON.stringify(D("albums/nes/g2/track-01.mid"))}); songLS.setItem("ff1roll-notes-albums/snes/g1/n.mid", "[]")`);
  assert.equal(a2.run(`songLS.getItem(${JSON.stringify(k)})`), "changed", "the change lasts this launch");
  assert.equal(a2.run(`songLS.getItem(${JSON.stringify(D("albums/nes/g2/track-01.mid"))})`), null);
  assert.ok(!a2.run(`songLS.keys()`).includes(D("albums/nes/g2/track-01.mid")));
  for (const [k, v] of Object.entries(moved(ls))) assert.equal(lsOf(a2)[k], v, "no write reaches an old key: " + k);
  assert.equal(lsOf(a2)["ff1roll-notes-albums/snes/g1/n.mid"], undefined);
});

test("songstore 9: live — a change reaches IndexedDB; flush resolves after the commit; a relaunch reads it back", async () => {
  const s = device(8), idb = makeFakeIdb();
  const a1 = await launch(s, idb);
  const k = D("albums/snes/g1/track-02.mid"), gone = D("albums/nes/g2/track-03.mid");
  a1.run(`songLS.setItem(${JSON.stringify(k)}, ${JSON.stringify(stub("Renamed"))}); songLS.removeItem(${JSON.stringify(gone)})`);
  assert.equal(a1.run(`songLS.getItem(${JSON.stringify(k)})`), stub("Renamed"), "the Map answers at once");
  assert.equal(await a1.run("songLS.flush()"), true);
  assert.equal(kvRows(idb)[k], stub("Renamed"));
  assert.ok(!(gone in kvRows(idb)));
  assert.equal(lsOf(a1)[k], s[k], "the old copy is not written");
  assert.equal(lsOf(a1)[gone], s[gone], "…nor removed");
  idb.relaunch();
  const a2 = await launch(lsOf(a1), idb);
  assert.equal(a2.run(`songLS.getItem(${JSON.stringify(k)})`), stub("Renamed"), "edit → relaunch → the edit");
  assert.equal(a2.run(`songLS.getItem(${JSON.stringify(gone)})`), null);
});

test("songstore 9b + 15: a failed batch is kept and blocks the ones behind it; flush says false; said once; the retry lands them in order", async () => {
  const s = device(4), idb = makeFakeIdb();
  const app = await launch(s, idb);
  app.run(`songLS.setItem("ff1roll-notes-albums/snes/g1/a.mid", "1")`);
  assert.equal(await app.run("songLS.flush()"), true);
  idb.fail = {commit: true, only: "nr-kv"};
  app.run(`songLS.setItem("ff1roll-notes-albums/snes/g1/a.mid", "2")`);
  await settle(5);
  app.run(`songLS.setItem("ff1roll-notes-albums/snes/g1/b.mid", "3")`);
  assert.equal(await app.run("songLS.flush()"), false);
  assert.equal(kvRows(idb)["ff1roll-notes-albums/snes/g1/a.mid"], "1", "batch 2 did not land");
  assert.ok(!("ff1roll-notes-albums/snes/g1/b.mid" in kvRows(idb)), "batch 3 waits behind it");
  assert.ok(app.run("kvState().failed") >= 1);
  assert.equal(await app.run("songLS.flush()"), false, "still failing");
  assert.equal(j(app.run("__errs")).filter(m => /could not save a change/.test(m)).length, 1, "said once");
  const order = [];
  idb.fail = {};
  idb.onCommit = db => { if (db === "nr-kv") order.push(JSON.stringify(kvRows(idb))); };
  assert.equal(await app.run("songLS.flush()"), true);
  assert.equal(kvRows(idb)["ff1roll-notes-albums/snes/g1/a.mid"], "2");
  assert.equal(kvRows(idb)["ff1roll-notes-albums/snes/g1/b.mid"], "3");
  assert.ok(order.length >= 2 && !JSON.parse(order[0])["ff1roll-notes-albums/snes/g1/b.mid"], "2 landed before 3");
  assert.equal(app.run("kvState().failed"), 0);
});

test("songstore 13 (first half): two tabs move at once — both end live on one store with one marker", async () => {
  const s = device(30), idb = makeFakeIdb();
  const a = await createApp({edition: "player", storage: s, idb, window: {__NR_KV_CHUNK: 4}});
  const b = await createApp({edition: "player", storage: s, idb, window: {__NR_KV_CHUNK: 4}});
  for (const x of [a, b]) quiet(x);
  const [ma, mb] = await Promise.all([a.run("kvOpen()"), b.run("kvOpen()")]);
  assert.deepEqual([ma, mb], ["live", "live"]);
  assert.deepEqual(kvRows(idb), moved(s));
  assert.equal(marker(idb).count, Object.keys(moved(s)).length);
  // a tab that opens after the other has gone live and written: it never clears or recopies
  a.run(`songLS.setItem(${JSON.stringify(D("albums/snes/new/x.mid"))}, ${JSON.stringify(stub("New"))})`);
  assert.equal(await a.run("songLS.flush()"), true);
  const c = await launch(s, idb);
  assert.equal(c.run(`songLS.getItem(${JSON.stringify(D("albums/snes/new/x.mid"))})`), stub("New"));
});

test("songstore 13 (R1): B read no marker, then A verified and wrote — B's clear and chunks do nothing; B ends live with A's stub", async () => {
  const s = device(20), idb = makeFakeIdb();
  const a = await launch(s, idb);
  a.run(`songLS.setItem(${JSON.stringify(D("albums/snes/new/x.mid"))}, ${JSON.stringify(stub("New"))})`);
  // B began before A's marker: its first read found none. Simulate by hiding the marker from B's first read only.
  const rec = idb.dbs.get("nr-kv"), meta = rec.data.get("meta"), saved = meta.get("state");
  meta.delete("state");
  const b = await createApp({edition: "player", storage: s, idb});
  quiet(b);
  const p = b.run("kvOpen()");
  // B's marker read is its first transaction; put the marker back (A's) before B's clear runs, and land A's write
  for (let i = 0; i < 50 && b.run("kvState().db") == null; i++) await settle(1);
  await settle(1);
  meta.set("state", saved);
  assert.equal(await a.run("songLS.flush()"), true);
  assert.equal(await p, "live");
  assert.equal(b.run(`songLS.getItem(${JSON.stringify(D("albums/snes/new/x.mid"))})`), stub("New"), "B loaded the store A writes to");
  assert.equal(kvRows(idb)[D("albums/snes/new/x.mid")], stub("New"), "B's clear never ran");
});

test("songstore 17 (R5): a local/ draft and a whole draft are not copied; in live mode they are read and written in localStorage", async () => {
  const s = device(4), idb = makeFakeIdb();
  s[D("albums/compositions/whole.mid")] = JSON.stringify({title: "Whole", tracks: [{notes: []}]}); // a whole draft (his own song's folder)
  const app = await launch(s, idb);
  assert.ok(!(D("local/sketch.mid") in kvRows(idb)));
  assert.ok(!(D("albums/compositions/whole.mid") in kvRows(idb)));
  assert.equal(app.run(`songLS.getItem(${JSON.stringify(D("albums/compositions/whole.mid"))})`), s[D("albums/compositions/whole.mid")]);
  app.run(`songLS.setItem(${JSON.stringify(D("local/sketch2.mid"))}, "x")`);
  assert.equal(app.store.get(D("local/sketch2.mid")), "x", "written at once, in localStorage");
  assert.equal(app.run(`songLS.getItem(${JSON.stringify(D("local/sketch.mid"))})`), s[D("local/sketch.mid")]);
});

test("songstore 18 (R6): the 30 s limit ends a stuck move — no marker is ever written by that run, even after its last chunk commits", async () => {
  const s = device(20), idb = makeFakeIdb();
  const app = await createApp({edition: "player", storage: s, idb, window: {__NR_KV_CHUNK: 3}});
  quiet(app);
  app.context.__tick = ms => app.tick(ms);
  const p = app.run("kvOpen({progress: d => { if (d === 3) __tick(30000); }})");
  assert.equal(await p, "legacy");
  assert.match(app.run("kvState().reason"), /over 30 s/);
  await settle(60);
  assert.equal(marker(idb), null, "the given-up run never marks");
  keptOld(app, s);
  idb.relaunch();
  const a2 = await launch(s, idb);
  assert.equal(a2.run("kvState().mode"), "live");
  assert.deepEqual(kvRows(idb), moved(s));
});

test("songstore 19: the store is lost after the move (eviction, site data cleared) — the next launch copies the old keys again and says so once", async () => {
  const s = device(10), idb = makeFakeIdb();
  const a1 = await launch(s, idb);
  a1.run(`songLS.setItem(${JSON.stringify(D("albums/snes/after/x.mid"))}, ${JSON.stringify(stub("After the move"))})`);
  await a1.run("songLS.flush()");
  const ls = lsOf(a1);
  idb.relaunch(); idb.wipe("nr-kv");
  const a2 = await launch(ls, idb);
  assert.equal(a2.run("kvState().mode"), "live");
  assert.deepEqual(kvRows(idb), moved(s), "the library as of the move, from the old keys");
  assert.equal(a2.run(`songLS.getItem(${JSON.stringify(D("albums/snes/after/x.mid"))})`), null, "what came after the move is not in the old keys");
  const said = j(a2.run("__errs")).filter(m => /restored from the copy of \d{4}-\d\d-\d\d/.test(m));
  assert.equal(said.length, 1);
  idb.relaunch();
  const a3 = await launch(lsOf(a2), idb);
  assert.equal(j(a3.run("__errs")).filter(m => /restored/.test(m)).length, 0, "said once, not every launch");
});

// ---- 12: the drift guard (static). Every moved family is reached through songLS; a direct localStorage call on one
// would read the frozen old copy or write where nothing reads, once the Player is live.
test("songstore 12: drift guard — no module but songstore.js, base.js's initBase2 and mode.js touches a moved family through localStorage", () => {
  const SRC = fileURLToPath(new URL("../src/", import.meta.url));
  const files = [];
  const walk = d => { for (const e of readdirSync(d, {withFileTypes: true})) { const p = join(d, e.name); if (e.isDirectory()) walk(p); else if (e.name.endsWith(".js")) files.push(p); } };
  walk(SRC);
  const FAMILY = /ff1roll-(draft|notes|ts|view|range|secdepth)-|ff1roll-loud:|nr-imp-trash-|nr-imported-zips|nr-imp-plans|ff1roll-impsrc|\b(draftStoreKey|notesStoreKey|viewKey|rangeSelKey|loudCacheSlot)\(|\bIMP_(ZIPS|PLANS|TRASH|SRC_ENDED)\b/;
  // Object.keys(localStorage) outside the exempt files, allowed only on lines that say why:
  //   ff1roll-ask-        chrome.js pendingChats: the ♪ chats, a family that never moves
  //   store === localStorage  base.js migrateMovedSongs: the raw branch is initBase2's call (before the store opens);
  //                       every other caller passes songLS and takes store.keys()
  const SCAN_OK = [/ff1roll-ask-/, /store === localStorage \? Object\.keys\(localStorage\) : store\.keys\(\)/];
  const bad = [];
  let seen = 0;
  for (const f of files) {
    const rel = relative(SRC, f).split(sep).join("/");
    if (rel === "platform/songstore.js" || rel === "platform/mode.js") continue;
    const lines = readFileSync(f, "utf8").split("\n");
    let inInit = false;
    lines.forEach((l, i) => {
      if (rel === "platform/base.js") { // initBase2's old-path waves run raw, before the store opens (plan §4.2)
        if (/^export function initBase2\(/.test(l)) inInit = true;
        else if (inInit && /^}/.test(l)) { inInit = false; return; }
        if (inInit) return;
      }
      if (!/\blocalStorage\b/.test(l)) return;
      seen++;
      if (FAMILY.test(l)) bad.push(rel + ":" + (i + 1) + "  " + l.trim());
      else if (/Object\.keys\(localStorage\)/.test(l) && !SCAN_OK.some(re => re.test(l))) bad.push(rel + ":" + (i + 1) + "  " + l.trim());
    });
  }
  assert.ok(files.length > 100 && seen > 100, "the guard read src/ (" + files.length + " files, " + seen + " localStorage lines)");
  assert.deepEqual(bad, [], "moved families reach localStorage directly — use songLS (src/platform/songstore.js):\n" + bad.join("\n"));
});
