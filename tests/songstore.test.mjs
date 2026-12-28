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
  /^(ff1roll-(notes|ts|view|range|secdepth)-|ff1roll-loud:|nr-imp-trash-)/.test(k) || ["nr-imported-zips", "nr-imp-plans", "ff1roll-impsrc", "nr-cloud-state", "nr-listen", "nr-lists", "nr-import-checks"].includes(k);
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
  const app = await createApp({edition: "player", awaitStore: false, storage, idb, ...extra});
  quiet(app);
  await app.run("kvOpen()");
  return app;
}
const kvRows = idb => Object.fromEntries([...idb.rows("nr-kv", "kv").values()].map(r => [r.k, r.v]));
const marker = idb => idb.rows("nr-kv", "meta").get("state") || null;
const settle = (ms = 20) => new Promise(r => setTimeout(r, ms));

test("songstore 1: off without IndexedDB — every call is localStorage's, quota errors included", async () => {
  const app = await createApp({edition: "player", idb: false, storage: device(4)});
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
  const app = await createApp({edition: "player", awaitStore: false, storage: s, idb});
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
    const a1 = await createApp({edition: "player", awaitStore: false, storage: s, idb, window: {__NR_KV_CHUNK: 3}});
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
    const app = await createApp({edition: "player", awaitStore: false, storage: s, idb});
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
  const a = await createApp({edition: "player", awaitStore: false, storage: s, idb, window: {__NR_KV_CHUNK: 4}});
  const b = await createApp({edition: "player", awaitStore: false, storage: s, idb, window: {__NR_KV_CHUNK: 4}});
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
  assert.equal(await a.run("songLS.flush()"), true);
  // B began before A's marker: its first read found none. The first transaction to touch "meta" (B's marker read)
  // sees it without the marker; every later one (B's clear and chunks, which re-read it) sees A's — no timing involved
  const rec = idb.dbs.get("nr-kv"), get = rec.data.get.bind(rec.data);
  let hidden = false;
  rec.data.get = name => {
    const m = get(name);
    if (name !== "meta" || hidden) return m;
    hidden = true; const c = new Map(m); c.delete("state"); return c;
  };
  const b = await createApp({edition: "player", awaitStore: false, storage: s, idb});
  quiet(b);
  assert.equal(await b.run("kvOpen()"), "live");
  rec.data.get = get;
  assert.ok(hidden, "B's first read of the marker was the hidden one");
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
  const app = await createApp({edition: "player", awaitStore: false, storage: s, idb, window: {__NR_KV_CHUNK: 3}});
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
  assert.equal(ls["nr-kv"], new Date().toISOString().slice(0, 10), "the hint holds the move's date");
  ls["nr-kv"] = "2026-11-01"; // the move happened on an earlier day than the restore
  idb.relaunch(); idb.wipe("nr-kv");
  const a2 = await launch(ls, idb);
  assert.equal(a2.run("kvState().mode"), "live");
  assert.deepEqual(kvRows(idb), moved(s), "the library as of the move, from the old keys");
  assert.equal(a2.run(`songLS.getItem(${JSON.stringify(D("albums/snes/after/x.mid"))})`), null, "what came after the move is not in the old keys");
  const said = j(a2.run("__errs")).filter(m => /restored from the copy of 2026-11-01\./.test(m));
  assert.equal(said.length, 1, "the copy's own date, not today's: " + j(a2.run("__errs")).join(" / "));
  idb.relaunch();
  const a3 = await launch(lsOf(a2), idb);
  assert.equal(j(a3.run("__errs")).filter(m => /restored/.test(m)).length, 0, "said once, not every launch");
});

test("songstore 3: after the move the old keys stay byte for byte, and a whole session writes no moved key to localStorage", async () => {
  const s = device(12), idb = makeFakeIdb();
  const app = await createApp({edition: "player", storage: s, idb}); // the backfill is real here: it is part of the session
  app.run("globalThis.__errs = []; logErrImpl = m => { __errs.push(String(m)); }; play = async () => {}; stop = () => {}; updateChipBtnImpl = async () => {}; playGateWait = async () => {}; appConfirm = async () => true");
  assert.equal(app.run("kvState().mode"), "live");
  app.lsWrites.length = 0;
  const g = id => `playerGames().find(x => x.id === ${JSON.stringify(id)})`;
  // the import commit's own writes: a new song's stub and its loop note
  app.run(`draftWrite("albums/snes/new-game/track-01.mid", {savedStamp: 0, dirty: true, title: "New", capture: true, order: 1, ppq: 96, timesig: [4, 4], tempos: [], tracks: [{name: "sq1", notes: [{t: 0, d: 96, p: 60, v: 90}]}]})`);
  app.run(`songLS.setItem("ff1roll-notes-albums/snes/new-game/track-01.mid", JSON.stringify([{b1: 1, q1: 1, text: "loop: 2.1"}]))`);
  // a Song / Effect mark, the backfill, a replace and its undo, a played song, a removed game
  app.run(`playerMoveTrack(${g("loc:snes/g1")}, "albums/snes/g1/track-02.mid", true)`);
  await app.run("impEffectsBackfill()");
  const r = j(app.run(`impReplaceFinish({old: [{key: "albums/snes/g1/track-04.mid", order: 5, src: "a.spc"}], dir: "snes/g1/", zip: "g1.zip", prev: []}, [{key: "albums/snes/new-game/track-01.mid", order: 1, src: "a.spc"}])`));
  app.run(`impTrashUndo([${JSON.stringify(r.trash)}])`);
  try { await app.run(`playerQueueStart(${g("loc:nes/g2")}.songs, 0)`); } catch (err) { /* a stub with no notes may not open: its writes are what is measured */ }
  app.run(`playerRemoveGame(${g("loc:nes/g2")})`);
  assert.equal(await app.run("songLS.flush()"), true);
  const bad = app.lsWrites.filter(k => MOVES(k));
  assert.deepEqual(bad, [], "no setItem / removeItem on a moved key");
  keptOld(app, s, "after a whole session");
  const rows = kvRows(idb);
  assert.ok(rows[D("albums/snes/new-game/track-01.mid")], "the session's changes are in the store");
  assert.equal(JSON.parse(rows[D("albums/snes/g1/track-02.mid")]).effectUser, true);
  assert.ok(!(D("albums/nes/g2/track-01.mid") in rows), "the removed game left the store");
  assert.equal(lsOf(app)[D("albums/nes/g2/track-01.mid")], s[D("albums/nes/g2/track-01.mid")], "…and its old copy is untouched");
});

test("songstore 10: opening — moved keys read as absent, writes queue and land in order at ready; a normal launch queues none", async () => {
  const s = device(6), idb = makeFakeIdb();
  const app = await createApp({edition: "player", awaitStore: false, storage: s, idb});
  quiet(app);
  assert.equal(app.run("kvState().mode"), "opening");
  const k = D("albums/snes/g1/track-00.mid"), n = "ff1roll-notes-albums/snes/g1/early.mid";
  assert.equal(app.run(`songLS.getItem(${JSON.stringify(k)})`), null, "not known yet: absent");
  assert.equal(app.run(`songLS.ready()`), false);
  app.run(`songLS.setItem(${JSON.stringify(n)}, "1"); songLS.setItem(${JSON.stringify(n)}, "2"); songLS.removeItem(${JSON.stringify(k)})`);
  assert.equal(await app.run("kvOpen()"), "live");
  assert.equal(app.run(`songLS.getItem(${JSON.stringify(n)})`), "2", "the later write wins");
  assert.equal(app.run(`songLS.getItem(${JSON.stringify(k)})`), null, "the remove applied after the load");
  assert.equal(await app.run("songLS.flush()"), true);
  assert.equal(kvRows(idb)[n], "2");
  assert.ok(!(k in kvRows(idb)));
  const early = j(app.run("kvState().early"));
  assert.ok(early.n >= 3, "counted: " + early.n);
  assert.deepEqual(early.families.sort(), ["ff1roll-draft", "ff1roll-notes"]);
  keptOld(app, s, "early writes never reach localStorage");
  idb.relaunch();
  const a2 = await createApp({edition: "player", storage: lsOf(app), idb}); // as the app boots: boot awaits the store first
  assert.equal(a2.run("kvState().early.n"), 0, "a normal launch reads and writes nothing moved before the store is ready");
});

test("songstore 13 (channel): a set and a remove from the other tab reach this tab's Map and redraw", async () => {
  const s = device(4), idb = makeFakeIdb();
  const app = await launch(s, idb);
  app.run("globalThis.__remote = 0; songLSOnRemote(() => { __remote++; })");
  const k = D("albums/snes/g1/track-00.mid"), n = D("albums/snes/other/new.mid");
  app.run(`kvApplyRemote([[${JSON.stringify(n)}, ${JSON.stringify(stub("From B"))}], [${JSON.stringify(k)}, null], ["ff1roll-mode", "x"]])`);
  assert.equal(app.run(`songLS.getItem(${JSON.stringify(n)})`), stub("From B"));
  assert.equal(app.run(`songLS.getItem(${JSON.stringify(k)})`), null);
  assert.equal(app.run("localStorage.getItem('ff1roll-mode')"), "learning", "a key that does not move is never applied from the channel");
  assert.equal(app.run("__remote"), 1);
  assert.ok(!(n in kvRows(idb)), "the other tab wrote it: this tab does not write it again");
});

test("songstore 14: scale — 13,198 stubs and 3,481 notes move, and the Library lists 13,198 songs", async () => {
  const s = {"ff1roll-mode": "learning"};
  for (let i = 0; i < 13198; i++) {
    const p = "albums/" + ["snes", "nes", "game-boy", "ps1", "n64", "ps2"][i % 6] + "/game-" + Math.floor(i / 20) + "/track-" + (i % 20) + ".mid";
    s[D(p)] = stub("Track " + i, {order: (i % 20) + 1, src: "t" + i + ".spc", zip: "g.zip", effect: {v: 1}});
    if (i < 3481) s["ff1roll-notes-" + p] = JSON.stringify([{b1: 1, q1: 1, text: "loop: 3.1"}]);
  }
  const idb = makeFakeIdb(), t0 = Date.now();
  const app = await launch(s, idb);
  const t1 = Date.now();
  assert.equal(app.run("kvState().mode"), "live");
  assert.equal(marker(idb).count, 13198 + 3481);
  const t2 = Date.now();
  const n = app.run(`playerGames().filter(g => g.local).reduce((a, g) => a + g.all.length, 0)`);
  const t3 = Date.now();
  assert.equal(n, 13198);
  idb.relaunch();
  const t4 = Date.now();
  const a2 = await launch(lsOf(app), idb);
  const t5 = Date.now();
  assert.equal(a2.run(`songLS.keys().length`) >= 13198 + 3481, true);
  console.log(`# scale (vm, fake IndexedDB): first launch with the move ${t1 - t0} ms (snapshot ${app.run("kvState().times.snapshot")} ms, copy ${app.run("kvState().times.copy")} ms, verify ${app.run("kvState().times.verify")} ms); Library list ${t3 - t2} ms; relaunch ${t5 - t4} ms (load ${a2.run("kvState().times.load")} ms)`);
});

test("songstore 15 (commit): a song whose stub could not be saved is not marked done", async () => {
  const s = device(2), idb = makeFakeIdb();
  const app = await launch(s, idb);
  const run = () => app.run(`(() => {
    const row = {name: {value: "Song One"}, st: {textContent: "", title: ""}, el: {dataset: {}}, ic: {textContent: ""}, open: {style: {}}, cap: {setAttribute() {}}};
    const sess = {chip: "spc", rows: [null, row], trackList: [{n: 1, title: "Song One"}], zipName: "c.zip"};
    globalThis.__upd = [];
    const res = {cap: {secs: 10, bpm: 120, looped: false, snapped: true, warnings: []}, parsed: {ppq: 96, timesig: [4, 4], tempos: [{tick: 0, usq: 500000}], tracks: []}, tracks: [{name: "sq1", notes: [{t: 0, d: 96, p: 60, v: 90}]}], secs: 10, tagged: false, slug: "commit-game"};
    return impCaptureCommit(sess, 1, res, {update: (i, p) => __upd.push(p)}, 0);
  })()`);
  // the commit yields to the page between its stages (setTimeout, the harness's clock): turned while it is awaited
  const drive = async p => { let over = false; p.then(() => { over = true; }, () => { over = true; }); for (let i = 0; i < 2000 && !over; i++) { app.tick(20); await settle(1); } return p; };
  idb.fail = {commit: true, only: "nr-kv"};
  await assert.rejects(drive(run()), /could not be saved/);
  assert.equal(j(app.run("__upd")).some(p => p.st === "done"), false, "not marked done");
  idb.fail = {};
  await drive(run());
  assert.equal(j(app.run("__upd")).some(p => p.st === "done"), true, "the store answers again: done");
  assert.ok(kvRows(idb)[D("albums/snes/commit-game/song-one.mid")] || Object.keys(kvRows(idb)).some(k => k.includes("commit-game")), "the stub landed");
});

test("songstore 16 (R3): the store still opening — recentSongsForMenu drops nothing; a first launch that ends in legacy writes its early changes to localStorage", async () => {
  const s = device(4);
  s["ff1roll-recent"] = JSON.stringify([{key: "albums/snes/g1/track-00.mid", title: "Track 0"}, {key: "albums/nes/g2/track-01.mid", title: "Track 1"}]);
  const idb = makeFakeIdb();
  const app = await createApp({edition: "player", awaitStore: false, storage: s, idb});
  quiet(app);
  app.run(`S.CATALOG = Object.keys(S.CATALOG).length ? S.CATALOG : {Starters: [["Für Elise", "albums/starters/fur-elise.mid"]]}`);
  assert.equal(app.run("kvState().mode"), "opening");
  assert.equal(app.run("recentSongsForMenu().length"), 2, "a song not known yet is not a song that is gone");
  assert.equal(app.store.get("ff1roll-recent"), s["ff1roll-recent"]);
  await app.run("kvOpen()");
  // legacy: IndexedDB refuses on a first launch (no hint) — the early writes go where the app reads, localStorage
  const s2 = device(4), idb2 = makeFakeIdb();
  idb2.fail = {open: true};
  const b = await createApp({edition: "player", awaitStore: false, storage: s2, idb: idb2});
  quiet(b);
  assert.equal(b.run("kvState().mode"), "opening");
  b.run(`songLS.setItem("ff1roll-notes-albums/snes/g1/early.mid", "[7]")`);
  assert.equal(await b.run("kvOpen()"), "legacy");
  assert.equal(b.store.get("ff1roll-notes-albums/snes/g1/early.mid"), "[7]");
  assert.equal(b.run(`songLS.getItem("ff1roll-notes-albums/snes/g1/early.mid")`), "[7]");
});

test("songstore 11: the storage report — live: what the store holds, the move, the old copy kept, persist; legacy: localStorage's line with why", async () => {
  const s = device(10), idb = makeFakeIdb();
  const app = await createApp({edition: "player", storage: s, idb});
  quiet(app);
  await new Promise(r => setImmediate(r)); // persist() answers in a later turn
  const r = j(app.run("storageReport()"));
  const mv = moved(s), chars = Object.entries(mv).reduce((a, [k, v]) => a + k.length + v.length, 0);
  assert.equal(r.store.mode, "live");
  assert.equal(r.store.keys, Object.keys(mv).length);
  assert.equal(r.store.chars, chars);
  assert.equal(r.store.families[0].name, "ff1roll-draft");
  assert.equal(r.store.moved.count, Object.keys(mv).length);
  assert.deepEqual(r.kept, {keys: Object.keys(mv).length, chars}, "the old copy, all of it, still in localStorage");
  const line = app.run("storageReportLine()");
  assert.match(line, /^storage: song list in IndexedDB, \d+ keys, [\d.,]+ K characters \(ff1roll-draft 10 × = [\d.,]+ K, .*\); moved \d{4}-\d\d-\d\d, (\d+) of \1 verified, sha [0-9a-f]{8}; localStorage [\d.,]+ K of about 5,120 K characters \(\d+%\), of it [\d.,]+ K is the old copy kept \(\d+ keys\); persist: (granted|denied|unsupported|error|unknown)/);
  const first = app.run("window.nrStorageLine()");
  assert.match(first, /^storage: song list in IndexedDB.* \| launch: store ready /, "the Debug app's line: the report and the launch");
  app.store.set("zz-extra", "x".repeat(5000)); // localStorage changes; the second call does not scan it again
  const lsPart = l => /localStorage [^;]+/.exec(l)[0];
  assert.equal(lsPart(app.run("window.nrStorageLine()")), lsPart(first), "localStorage is scanned once a launch for this line");
  // legacy: IndexedDB refuses on the first launch
  const idb2 = makeFakeIdb(); idb2.fail = {open: true};
  const b = await createApp({edition: "player", storage: device(4), idb: idb2});
  quiet(b);
  assert.match(b.run("storageReportLine()"), /^storage: [\d.]+ K of about 5120 K characters used \(\d+%\), \d+ keys — .* — song list still in localStorage \(.+\)/);
  // off: the line as before, nothing added
  const c = await createApp({edition: "player", idb: false, storage: device(2)});
  assert.doesNotMatch(c.run("storageReportLine()"), /IndexedDB|still in localStorage|persist/);
});

test("songstore review 1: a second tab's clear while this tab verifies never leaves a verified marker over an empty store", async () => {
  const s = device(20), idb = makeFakeIdb();
  const a = await createApp({edition: "player", awaitStore: false, storage: s, idb});
  quiet(a);
  // tab B began before any marker: its guarded clear (read the marker, clear when there is none) is queued the moment
  // A reads its copy back
  let queued = false;
  idb.fail.readGetAll = (rows, store) => {
    if (store === "kv" && !queued) {
      queued = true;
      const rq = idb.indexedDB.open("nr-kv", 1);
      rq.onsuccess = () => {
        const tx = rq.result.transaction(["kv", "meta"], "readwrite");
        const m = tx.objectStore("meta").get("state");
        m.onsuccess = () => { if (!(m.result && m.result.phase === "verified")) tx.objectStore("kv").clear(); };
      };
    }
    return rows;
  };
  assert.equal(await a.run("kvOpen()"), "live");
  for (let i = 0; i < 20; i++) await new Promise(r => setImmediate(r)); // B's transaction lands
  assert.ok(queued, "B's clear was queued during A's verify");
  const mk = marker(idb), rows = kvRows(idb);
  assert.ok(!(mk && mk.phase === "verified") || Object.keys(rows).length === mk.count, "never verified + empty: marker " + JSON.stringify(mk && mk.count) + ", rows " + Object.keys(rows).length);
  assert.deepEqual(rows, moved(s));
});

test("songstore review 2: an import picked while the store is still opening starts only once it answers, sees the real stubs, and keeps the zip record", async () => {
  const s = device(6), idb = makeFakeIdb();
  const zips = s["nr-imported-zips"];
  const app = await createApp({edition: "player", awaitStore: false, storage: s, idb});
  quiet(app);
  assert.equal(app.run("kvState().mode"), "opening");
  app.run(`globalThis.__seen = null; __run = impQueueRun([{label: "Late Game", count: 1, titles: ["A"]}], async () => { __seen = {mode: kvState().mode, stub: songLS.getItem(${JSON.stringify(D("albums/snes/g1/track-00.mid"))}), zips: songLS.getItem("nr-imported-zips")}; return false; })`);
  assert.equal(app.run("__seen"), null, "nothing ran while opening");
  await app.run("kvOpen()");
  for (let i = 0; i < 60 && !app.run("__seen"); i++) await new Promise(r => setImmediate(r));
  const seen = j(app.run("__seen"));
  assert.deepEqual(seen, {mode: "live", stub: s[D("albums/snes/g1/track-00.mid")], zips}, "the import saw the real list");
  assert.equal(await app.run("songLS.flush()"), true);
  assert.equal(kvRows(idb)["nr-imported-zips"], zips, "the zip record is the device's own");
  // the picker and the hand-over paths wait too (they come before the queue)
  const hub = readFileSync(fileURLToPath(new URL("../src/import/hub.js", import.meta.url)), "utf8");
  for (const f of ["openPickedFileList", "openPickedFiles"]) assert.match(hub, new RegExp("export async function " + f + "\\([^)]*\\) \\{[^\\n]*\\n(\\s*\\/\\/[^\\n]*\\n)?\\s*if \\(!songLS\\.ready\\(\\)\\) await kvOpen\\(\\);"), f + " waits for the store first");
  // a key scan while opening is counted
  const b = await createApp({edition: "player", awaitStore: false, storage: device(2), idb: makeFakeIdb()});
  quiet(b);
  b.run("songLS.keys()");
  assert.ok(b.run("kvState().early.n") >= 1);
  assert.ok(j(b.run("kvState().early.families")).includes("keys()"));
});

test("songstore review 3: the old copy shown read-only — Recent keeps a song it lacks; no purge, resume or backfill runs; a live store runs them", async () => {
  const mk = async (opts) => {
    const s = device(4);
    s["ff1roll-recent"] = JSON.stringify([{key: "albums/snes/after/x.mid", title: "Imported after the move"}]);
    const app = await createApp({edition: "player", awaitStore: false, storage: {...s, ...opts.ls}, idb: opts.idb});
    app.run(`globalThis.__calls = []; logErrImpl = () => {}; impEffectsBackfill = async () => { __calls.push("backfill"); return 0; }; impTrashPurge = () => { __calls.push("purge"); }; impResumeBoot = async () => { __calls.push("resume"); }`);
    await app.run("kvOpen()");
    app.run(`S.CATALOG = Object.keys(S.CATALOG).length ? S.CATALOG : {Starters: [["Für Elise", "albums/starters/fur-elise.mid"]]}`);
    app.tick(3500);
    for (let i = 0; i < 20; i++) await new Promise(r => setImmediate(r));
    return app;
  };
  const failing = makeFakeIdb(); failing.fail = {open: true};
  const frozen = await mk({ls: {"nr-kv": "2026-11-01"}, idb: failing});
  assert.equal(frozen.run("kvState().mode"), "legacy");
  assert.equal(frozen.run("songLS.absentIsGone()"), false);
  assert.equal(frozen.run("recentSongsForMenu().length"), 1, "a song the old copy lacks is not gone");
  assert.deepEqual(j(frozen.run("__calls")), [], "no purge, resume or backfill on a read-only copy");
  const live = await mk({ls: {}, idb: makeFakeIdb()});
  assert.equal(live.run("songLS.absentIsGone()"), true);
  assert.deepEqual(j(live.run("__calls")).sort(), ["backfill", "purge", "resume"]);
});

test("songstore review 4: a write that never answers fails after 10 s — flush() says false, said once; a fresh connection lands it", async () => {
  const s = device(4), idb = makeFakeIdb();
  const app = await launch(s, idb);
  idb.fail = {only: "nr-kv", commitsLeft: 0}; // the next commit never finishes
  app.run(`songLS.setItem("ff1roll-notes-albums/snes/g1/hang.mid", "[1]")`);
  const p = app.run("songLS.flush()");
  let answer;
  p.then(v => { answer = v; });
  for (let i = 0; i < 5; i++) await new Promise(r => setImmediate(r));
  assert.equal(answer, undefined, "still waiting");
  app.tick(10001);
  for (let i = 0; i < 5; i++) await new Promise(r => setImmediate(r));
  assert.equal(answer, false, "flush answers false, never hangs");
  assert.equal(j(app.run("__errs")).filter(m => /did not finish in 10 s/.test(m)).length, 1);
  app.run(`songLS.setItem("ff1roll-notes-albums/snes/g1/hang2.mid", "[2]")`);
  const q = app.run("songLS.flush()"); app.tick(10001); // a second hang: said once only
  assert.equal(await q, false);
  assert.equal(j(app.run("__errs")).filter(m => /could not save/.test(m)).length, 1);
  idb.relaunch(); idb.fail = {}; // the device answers again (the hung transaction is gone with the old connection)
  assert.equal(await app.run("songLS.flush()"), true);
  assert.equal(kvRows(idb)["ff1roll-notes-albums/snes/g1/hang.mid"], "[1]");
  assert.equal(kvRows(idb)["ff1roll-notes-albums/snes/g1/hang2.mid"], "[2]");
});

test("songstore review 8: the hint is the move's date, 10 characters", async () => {
  const app = await launch(device(2), makeFakeIdb());
  assert.match(app.store.get("nr-kv"), /^\d{4}-\d\d-\d\d$/);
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
