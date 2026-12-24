// src/import/archive.js + its hub.js wiring (story Night-Roll-App/retro-player#15): a .7z, .rar or .rsn picked, found in a
// folder, shared or dropped in the Import folder imports as a zip of the same files does. The vm harness has no Worker:
// a FakeWorker hands each message to the real worker's handlers (tools/archive-worker.mjs on the real WASM), through a
// structured clone, as a browser would. Fixtures: tests/fixtures/free/archives and stored RAR 5 built in memory.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync, statSync } from "node:fs";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { createApp } from "./harness.mjs";
import { createArchiveState, handleOpen, handlePiece, handleList, handleExtract } from "../tools/archive-worker.mjs";
import { rarStore } from "./helpers/rar-store.mjs";

const ROOT = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const FREE = path.join(ROOT, "tests", "fixtures", "free");
const free = rel => new Uint8Array(readFileSync(path.join(FREE, rel)));
const j = x => JSON.parse(JSON.stringify(x));
const { makeTestSPC } = await import("../tools/spc/make-test-spc.mjs");
const spcTagged = (game, title) => { // an ID666 text tag: title at 0x2E, game at 0x4E
  const d = new Uint8Array(makeTestSPC()); d[0x23] = 26;
  const put = (o, n, s) => { for (let i = 0; i < n; i++) d[o + i] = i < s.length ? s.charCodeAt(i) : 0; };
  put(0x2E, 32, title); put(0x4E, 32, game); put(0xA9, 3, "8");
  return d;
};
const storedZip = entries => { // [[path, bytes]] -> a zip of stored entries (as tests/player.test.mjs builds them)
  const enc = new TextEncoder(), parts = [], cd = [];
  const u16 = n => [n & 255, n >> 8], u32 = n => [n & 255, (n >> 8) & 255, (n >> 16) & 255, (n >>> 24) & 255];
  let off = 0;
  for (const [name, data] of entries) {
    const nb = enc.encode(name);
    const local = new Uint8Array([0x50, 0x4b, 3, 4, 20, 0, 0, 0, 0, 0, 0, 0, 0, 0, ...u32(0), ...u32(data.length), ...u32(data.length), ...u16(nb.length), 0, 0, ...nb, ...data]);
    cd.push(new Uint8Array([0x50, 0x4b, 1, 2, 20, 0, 20, 0, 0, 0, 0, 0, 0, 0, 0, 0, ...u32(0), ...u32(data.length), ...u32(data.length), ...u16(nb.length), 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, ...u32(off), ...nb]));
    parts.push(local); off += local.length;
  }
  const cdBytes = Buffer.concat(cd.map(c => Buffer.from(c)));
  const eocd = new Uint8Array([0x50, 0x4b, 5, 6, 0, 0, 0, 0, ...u16(entries.length), ...u16(entries.length), ...u32(cdBytes.length), ...u32(off), 0, 0]);
  return new Uint8Array(Buffer.concat([...parts.map(p => Buffer.from(p)), cdBytes, Buffer.from(eocd)]));
};
const tree = dir => { // [[path from dir's parent, bytes]] of a free fixture folder
  const out = [], base = path.join(FREE, path.dirname(dir));
  const walk = d => { for (const n of readdirSync(d).sort()) { const p = path.join(d, n); if (statSync(p).isDirectory()) walk(p); else if (!n.startsWith(".")) out.push([path.relative(base, p), new Uint8Array(readFileSync(p))]); } };
  walk(path.join(FREE, dir));
  return out;
};
const rarOf = entries => rarStore(entries.map(([p, bytes]) => ({path: p, bytes})));

// a worker double wired to the real handlers; every instance is kept (its url, what it was sent, terminated)
function archiveWorkers(made, {silent = false} = {}) {
  return class FakeWorker {
    constructor(url, opts) {
      this.url = url; this.opts = opts; this.sent = []; this.terminated = false; made.push(this);
      this.st = createArchiveState(); this.chain = Promise.resolve();
    }
    postMessage(m, transfer) {
      this.sent.push(Object.keys(m)[0]);
      if (silent) return;
      const data = structuredClone(m, {transfer: transfer || []});
      const post = (out, tr) => { const c = structuredClone(out, {transfer: tr || []}); setTimeout(() => { if (!this.terminated && this.onmessage) this.onmessage({data: c}); }); };
      this.chain = this.chain.then(async () => {
        if (data.open) await handleOpen(this.st, data.open, post);
        else if (data.piece) handlePiece(this.st, data.piece, post);
        else if (data.list) handleList(this.st, data.list, post);
        else if (data.extract) handleExtract(this.st, data.extract, post);
      });
    }
    terminate() { this.terminated = true; }
  };
}
// run an expression to the end; the page's timers are the harness's fake clock (step ms a turn), the worker's are real:
// real time passes too (the WASM compiles on its own), so the loop never ends while the worker is still busy
const drive = async (app, expr, step = 1) => {
  let over = false, val, err;
  app.run(expr).then(v => { val = v; over = true; }, e => { err = e; over = true; });
  const end = Date.now() + 60000;
  for (let i = 0; !over && Date.now() < end; i++) { await new Promise(r => i % 50 ? setImmediate(r) : setTimeout(r, 1)); app.tick(step); }
  assert.ok(over, "settled: " + expr);
  if (err) throw err;
  return val;
};
// the Player with chip modules, a FakeWorker, and the queue replaced by a recorder: every game it gets, with its state
async function archiveApp({worker = true, silent = false, intervals = false} = {}) {
  const app = await createApp({edition: "player", intervals});
  const C = app.context;
  C.__SPC = {...(await import("../tools/spc/spc.mjs"))}; C.__NSF = {...(await import("../tools/nsf/nsf.mjs"))};
  app.run("chipModules.cache = Object.assign(chipModules.cache || {}, {spc: __SPC, nsf: __NSF})");
  C.structuredClone = structuredClone; C.DecompressionStream = DecompressionStream; C.Response = Response;
  C.__made = [];
  if (worker) C.Worker = archiveWorkers(C.__made, {silent});
  C.__base = pathToFileURL(ROOT).href + "/";
  app.run(`S.APP_BASE = __base; S.__queued = []; impQueueRun = async (albums, open, resume, feed) => {
    const m = a => ({kind: a.kind, label: a.label, count: a.count, titles: a.titles, ...(a.failed ? {failed: a.failed} : {}), ...(a.already ? {already: true} : {}), ...(a.inboxItems ? {inboxItems: a.inboxItems} : {})});
    const got = albums.map(m); if (feed) { S.impQueue = {albums: [], reading: {at: 0, of: 0}}; await feed(x => { got.push(m(x)); return true; }, () => {}); } if (got.length) S.__queued.push(got); }`);
  for (let i = 0; i < 200; i++) { await new Promise(r => setImmediate(r)); app.tick(5); } // boot's own lines (the catalog has no network here) settle first
  return app;
}
const blob = (bytes, name, extra) => Object.assign(new Blob([bytes]), {name, ...(extra || {})});
const byLabel = list => list.slice().sort((x, y) => x.label.localeCompare(y.label));
const queued = app => j(app.run("S.__queued"));

test("AC1+AC2: the same set as zip, 7z (LZMA and LZMA2), rar and rsn gives the same games, labels, counts and song order; each read in the worker", async () => {
  const app = await archiveApp();
  const set = tree("tree/starter-nes");
  const picks = {zip: free("starter-nes.zip"), "7z": free("archives/starter-nes.7z"), lzma2: free("archives/starter-nes-lzma2.7z"), rar: rarOf(set), rsn: rarOf(set)};
  const got = {};
  for (const [k, bytes] of Object.entries(picks)) {
    app.run("S.__queued = []");
    app.context.__pick = [blob(bytes, "starter-nes." + (k === "lzma2" ? "7z" : k))];
    await drive(app, "openPickedFileList(__pick)");
    const q = queued(app);
    assert.equal(q.length, 1, k + ": one pick");
    got[k] = byLabel(q[0]);
  }
  assert.equal(got.zip.length, 3, "three games in the set");
  for (const k of ["7z", "lzma2", "rar", "rsn"]) assert.deepEqual(got[k], got.zip, k + " = zip");
  assert.ok(app.context.__made.length >= 4 && app.context.__made.every(w => w.terminated), "every archive read in a worker, each ended after");
  assert.match(app.context.__made[0].url, /tools\/archive-worker\.mjs\?v=/); assert.equal(app.context.__made[0].opts.type, "module");
  assert.deepEqual(app.context.__made[0].sent.slice(0, 3), ["open", "piece", "list"], "the archive goes over in pieces, the listing first");
});

test("AC2: an .rsn of Super Nintendo SPCs (synthetic) groups by game tag exactly as the zip of the same files", async () => {
  const app = await archiveApp();
  const files = [["Quest/01 Opening.spc", spcTagged("Alpha Quest", "Opening")], ["Quest/02 Field.spc", spcTagged("Alpha Quest", "Field")], ["Quest/info.txt", new TextEncoder().encode("ripped by nobody")]];
  const run = async (bytes, name) => { app.run("S.__queued = []"); app.context.__pick = [blob(bytes, name)]; await drive(app, "openPickedFileList(__pick)"); return queued(app)[0]; };
  const z = await run(storedZip(files), "Alpha Quest.zip"), r = await run(rarOf(files), "Alpha Quest.rsn");
  assert.deepEqual(r, z);
  assert.equal(r.length, 1); assert.equal(r[0].kind, "spc"); assert.deepEqual(r[0].titles, ["Opening", "Field"]);
});

test("AC2: already-in and the zip key — an archive is keyed and skipped as a zip is", async () => {
  const app = await archiveApp();
  const bytes = rarOf([["Quest/01.spc", spcTagged("Alpha Quest", "Opening")]]);
  const key = await app.run(`impZipKey("Alpha Quest.rsn", new Uint8Array(${JSON.stringify([...bytes])}))`);
  assert.match(key, /^alpha quest\.rsn\|\d+\|/);
  app.run(`impZipKnown = k => k === ${JSON.stringify(key)} ? ["albums/snes/alpha-quest"] : null`);
  app.context.__pick = [blob(bytes, "Alpha Quest.rsn"), blob(storedZip([["B/01.spc", spcTagged("Beta", "One")]]), "Beta.zip")];
  await drive(app, "openPickedFileList(__pick)");
  const q = queued(app)[0];
  assert.deepEqual(q.find(a => a.already), {kind: null, label: "Alpha Quest", count: 0, titles: null, already: true}, "listed, not read");
  assert.ok(q.some(a => a.label === "Beta" && !a.already));
});

test("AC1: a .7z in a picked folder is a game of its own, read like the folder's zip", async () => {
  const app = await archiveApp();
  const F = (p, bytes) => blob(bytes, p.split("/").pop(), {nrPath: p});
  const pick = async (name, bytes) => {
    app.run("S.__queued = []");
    app.context.__pick = [F("Music/Sets/" + name, bytes), F("Music/Loose/Cave.nsf", free("nsf/Cave.nsf")), F("Music/notes.txt", new Uint8Array([1]))];
    await drive(app, "openPickedFileList(__pick)");
    return byLabel(queued(app)[0]);
  };
  const z = await pick("starter-nes.zip", free("starter-nes.zip")), a = await pick("starter-nes.7z", free("archives/starter-nes.7z"));
  assert.deepEqual(a, z, "the folder's .7z = the folder's zip");
  assert.equal(a.length, 4, "three games from the set, the loose NSF its own");
});

test("AC3: password-protected, damaged and over-limit archives each get a card with ✗ and why; the others import", async () => {
  const app = await archiveApp();
  const good = rarOf([["Quest/01.spc", spcTagged("Alpha Quest", "Opening")]]);
  app.context.__pick = [blob(good, "Good.rar"), blob(free("archives/password-rar4.rar"), "Locked.rar"), blob(free("archives/password-rar5.rar"), "Locked5.rar"),
    blob(free("archives/password-header.7z"), "Hidden.7z"), blob(free("archives/cut.7z"), "Broken.7z"), blob(free("archives/bad.rar"), "Bad.rsn")];
  await drive(app, "openPickedFileList(__pick)");
  const q = queued(app)[0], why = l => (q.find(a => a.label === l) || {}).failed;
  assert.ok(q.some(a => a.label === "Alpha Quest" && a.kind === "spc"), "the good one imports");
  assert.equal(why("Locked.rar"), "Password-protected, so it can't be opened here.");
  assert.equal(why("Locked5.rar"), "Password-protected, so it can't be opened here.");
  assert.equal(why("Hidden.7z"), "Password-protected, so it can't be opened here.");
  assert.equal(why("Broken.7z"), "Damaged or incomplete, so it couldn't be unpacked.");
  assert.equal(why("Bad.rsn"), "Damaged or incomplete, so it couldn't be unpacked.");
  // over each limit
  const over = async (setS, name, bytes) => { app.run("S.__queued = []; " + setS); app.context.__pick = [blob(bytes, name), blob(good, "Good.rar")]; await drive(app, "openPickedFileList(__pick)"); app.run("S.impArchMaxBytes = 0; S.impArchMaxUnpacked = 0; S.impArchMaxEntries = 0"); return queued(app)[0].find(a => a.label === name).failed; };
  assert.equal(await over("S.impArchMaxBytes = 1000", "Big.7z", free("archives/starter-nes.7z")), "Too big to unpack here (over 0 MB).".replace("0 MB", Math.round(1000 / 1048576) + " MB"));
  assert.equal(await over("S.impArchMaxUnpacked = 50000", "Wide.7z", free("archives/starter-nes.7z")), "Unpacks to more than 0 MB, too big to import here.");
  assert.equal(await over("S.impArchMaxEntries = 3", "Many.7z", free("archives/starter-nes.7z")), "Holds more than 3 files, too many to import here.");
  assert.equal(app.run("archiveWhy('bytes')"), "Too big to unpack here (over 256 MB).", "the web's packed cap");
  app.run("window.Capacitor = {isNativePlatform: () => true}");
  assert.equal(app.run("archiveWhy('bytes')"), "Too big to unpack here (over 128 MB).", "the shells' packed cap (not proved past it on a phone)");
  app.run("delete window.Capacitor");
  assert.equal(app.run("archiveWhy('unpacked')"), "Unpacks to more than 1 GB, too big to import here.");
});

test("AC3: one archive picked alone that cannot be read says why in the info line; no Worker at all says the unpacker did not load", async () => {
  const app = await archiveApp();
  app.context.__pick = [blob(free("archives/password-rar4.rar"), "Locked.rar")];
  await drive(app, "openPickedFileList(__pick)");
  assert.deepEqual(queued(app), [[{kind: null, label: "Locked.rar", count: 0, titles: null, failed: "Password-protected, so it can't be opened here."}]]);
  const none = await archiveApp({worker: false});
  none.context.__pick = [blob(free("archives/starter-nes.7z"), "Set.7z"), blob(free("nsf/Cave.nsf"), "Cave.nsf")];
  await drive(none, "openPickedFileList(__pick)");
  assert.match(none.run("S.infoFull"), /Set\.7z: The unpacker didn't load, so it couldn't be unpacked\. Try again\./);
  assert.deepEqual(queued(none)[0].map(a => a.label), ["Cave", "Set.7z"], "the loose file still imports (whole-read path), the archive has its card");
});

test("AC3: a failed card in the real queue: ✗, its line, never opened; the Import folder item goes to Couldn't import with that reason, and keeps it in the kept record", async () => {
  const app = await createApp({edition: "player"});
  app.context.__opened = 0;
  app.run(`S.impInboxIn = {batch: "b1", items: [{item: "i1", name: "Broken.7z"}], pre: {}}`);
  await drive(app, `impQueueRun([], () => { __opened++; return false; }, null, async add => { add({kind: null, label: "Broken.7z", count: 0, titles: null, files: [], m3us: [], failed: "Damaged or incomplete, so it couldn't be unpacked.", inboxItems: ["i1"]}); })`);
  assert.equal(app.context.__opened, 0, "never opened");
  const a = j(app.run("({st: S.impQueue.albums[0].st, msg: S.impQueue.albums[0].msg})"));
  assert.deepEqual(a, {st: "failed", msg: "Damaged or incomplete, so it couldn't be unpacked."});
  assert.equal(app.run("impPlainGame(S.impQueue.albums[0])"), "Damaged or incomplete, so it couldn't be unpacked.", "the card's line under its name");
  assert.equal(app.run("impUnopened(S.impQueue)"), "1 file couldn't be opened", "counted on the finished screen (UI review 2)");
  assert.equal(app.el("impptitle").textContent, "Couldn't open it", "the heading, when nothing else was in the pick");
  assert.equal(app.run("impSrcAlbum(S.impQueue.albums[0].src).failed"), "Damaged or incomplete, so it couldn't be unpacked.", "kept with the pick: a resume shows it again");
  const res = j(app.run(`impInboxResults({items: [{item: "i1"}], pre: {}}, S.impQueue.albums, [], true)`));
  assert.deepEqual(res, [{item: "i1", ok: false, songs: 0, already: 0, reason: "Broken.7z: Damaged or incomplete, so it couldn't be unpacked."}]);
});

test("R8: an Import-folder game the listing could not read keeps its reason in the batch's kept answers", async () => {
  const app = await createApp({edition: "player"});
  app.run(`S.impQueue = {inbox: {batch: "b", items: [{item: "i9"}], pre: {}}}`);
  app.run(`inboxUnread({zipFile: {nrItem: "i9"}}, "x.zip: no music files in it"); inboxUnread({zipFile: {nrItem: "i9"}}, "x.zip: no music files in it")`);
  assert.deepEqual(j(app.run("S.impQueue.inbox.pre")), {i9: {songs: 0, already: 0, reason: "x.zip: no music files in it"}}, "once, in pre (which the kept record holds)");
  app.run("S.impQueue = null");
});

test("AC4: off the page's thread, with Stop — the page only posts; Stop ends the worker and the listing; a silent worker is called damaged", async () => {
  const app = await archiveApp({intervals: true});
  app.context.__bytes = free("archives/starter-nes.7z");
  // Stop while it reads: cancelled, the worker terminated
  app.run("S.impQueue = {stop: false}");
  const stopped = drive(app, `archiveOpen(__bytes, "Set.7z", null, () => S.impQueue.stop).then(a => { a.close(); return "opened"; }, e => e.message)`, 5);
  app.run("S.impQueue.stop = true");
  assert.equal(await stopped, "cancelled");
  assert.ok(app.context.__made.at(-1).terminated);
  assert.equal(app.run("S.archWork"), null);
  app.run("S.impQueue = null");
  // a worker that never answers: 60 s of silence on the page's clock → damaged
  const quiet = await archiveApp({silent: true, intervals: true});
  quiet.context.__bytes = free("archives/starter-nes.7z");
  assert.equal(await drive(quiet, `archiveOpen(__bytes, "Set.7z", null, () => false).then(() => "opened", e => e.code)`, 250), "damaged");
  assert.ok(quiet.context.__made[0].terminated);
  // no WASM and no unpacking on the page: src/ never imports the glue
  const src = readFileSync(path.join(ROOT, "src/import/archive.js"), "utf8");
  assert.ok(!/vendor\/libarchive/.test(src.replace(/^\s*\/\/.*$/gm, "")), "the page side never loads libarchive");
});

test("Stop on a lone archive being opened (before the import screen): the info line has a Stop, it ends the unpacker, opens nothing and leaves no stale line", async () => {
  const app = await archiveApp({silent: true, intervals: true}); // a worker that never answers: the listing is still under way
  app.context.__pick = [blob(free("archives/starter-nes.7z"), "Set.7z")];
  app.run("S.__r = null; openPickedFileList(__pick).then(() => { S.__r = 'over'; })");
  for (let i = 0; i < 20 && !app.run("S.infoStop"); i++) { await new Promise(r => setImmediate(r)); app.tick(250); }
  assert.match(app.run("S.infoFull"), /^Opening Set\.7z…/);
  assert.equal(app.run("typeof S.infoStop"), "function", "the line carries a Stop");
  app.run("S.infoStop()");
  for (let i = 0; i < 20 && app.run("S.__r") !== "over"; i++) { await new Promise(r => setImmediate(r)); app.tick(250); }
  assert.equal(app.run("S.__r"), "over");
  assert.ok(app.context.__made.at(-1).terminated, "the unpacker is ended");
  assert.equal(app.run("S.archWork"), null);
  assert.equal(app.run("S.infoFull"), "Stopped opening Set.7z.");
  assert.equal(app.run("S.infoStop"), null);
  assert.deepEqual(queued(app), [], "nothing was queued");
});

test("AC4: progress while it unpacks shows on the import screen's line", async () => {
  const app = await archiveApp();
  app.run(`S.impQueue = {albums: [], reading: {at: 0, of: 1}, folderNote: null}; S.__pcts = []; impQueuePaint = () => { if (S.impQueue.unpack != null) S.__pcts.push(S.impQueue.unpack); }`);
  app.context.__f = blob(free("archives/starter-nes.7z"), "Set.7z");
  await drive(app, "archivePickAlbums(__f, 'Set.7z')");
  const p = j(app.run("S.__pcts"));
  assert.ok(p.length > 2 && p.at(-1) === 1, "0 … 1: " + p);
  assert.equal(app.run("S.impQueue.unpack"), null, "cleared when it is over");
  app.run("S.impQueue = null");
});

test("a big archive (over a game's cap) is read a piece at a time, each game's turn unpacking only its piece", async () => {
  const app = await archiveApp();
  app.run("S.impPartBytes = 20000"); // under both the zip (46 KB) and what the set unpacks to (~90 KB): both go a piece at a time
  app.context.__a = blob(free("archives/starter-nes.7z"), "Set.7z"); app.context.__z = blob(free("starter-nes.zip"), "Set.zip");
  const list = f => drive(app, `zipPickAlbums(${f}).then(r => r.albums.map(a => ({label: a.label, count: a.count, chunk: a.chunk})))`).then(j);
  const ra = await list("__a"), rz = await list("__z");
  assert.ok(ra.length >= 2 && ra.every(a => Number.isInteger(a.chunk)), "each piece says its number: " + JSON.stringify(ra));
  assert.deepEqual(ra, rz, "the same pieces, labels and numbers as the zip read a piece at a time");
  const games = [], zgames = [];
  for (const g of ra) { // each piece is read on its own at its turn: together they hold the set, as the zip's pieces do
    games.push(...j(await drive(app, `zipPickAlbums(__a, "Set.7z", ${g.chunk}).then(r => r.albums.map(a => a.label + ":" + a.titles.length))`)));
    zgames.push(...j(await drive(app, `zipPickAlbums(__z, "Set.zip", ${g.chunk}).then(r => r.albums.map(a => a.label + ":" + a.titles.length))`)));
  }
  assert.deepEqual(games, zgames, "each piece holds what the zip's same piece holds"); assert.equal(games.length, ra.length, games.join());
  app.run("S.impPartBytes = 0");
});

test("a big archive listed piece by piece asks the unpacker once, not once per piece (each ask walks the archive from its start: quadratic)", async () => {
  const app = await archiveApp();
  app.run("S.impPartBytes = 20000");
  app.context.__a = blob(free("archives/starter-nes.7z"), "Set.7z");
  const r = j(await drive(app, "zipPickAlbums(__a).then(r => r.albums.map(a => ({label: a.label, chunk: a.chunk})))"));
  assert.ok(r.length >= 2, "more than one piece: " + JSON.stringify(r));
  const w = app.context.__made.at(-1);
  assert.equal(w.sent.filter(k => k === "extract").length, 1, "one extract for all the pieces: " + w.sent.join());
  app.run("S.impPartBytes = 0");
});

test("AC1: shared to the app (the Retro shell's copy by address): one archive goes to the queue read by ranges; a damaged one says why", async () => {
  const app = await archiveApp();
  const files = new Map([["capacitor://localhost/_capacitor_file_/c/incoming/b1-A/0/Set.7z", free("archives/starter-nes.7z")], ["capacitor://localhost/_capacitor_file_/c/incoming/b2-B/0/Broken.7z", free("archives/cut.7z")]]);
  app.context.__done = [];
  app.context.fetch = async (url, o) => {
    const b = files.get(url); if (!b) return {ok: false, status: 404};
    const r = o && o.headers && o.headers.Range, u = r ? (([a, e]) => b.slice(a, e + 1))(r.slice(6).split("-").map(Number)) : b;
    return {ok: true, status: r ? 206 : 200, arrayBuffer: async () => u.buffer.slice(u.byteOffset, u.byteOffset + u.byteLength), blob: async () => new Blob([u])};
  };
  app.run(`window.Capacitor = {isNativePlatform: () => true, Plugins: {App: {addListener() {}, getLaunchUrl: async () => null}, Import: {ready: async () => {}, done: async a => { __done.push(a.batch); }}}}`);
  const batch = (id, url) => ({batch: id, files: [{name: url.split("/").pop(), path: url.split("/").pop(), url, size: files.get(url).length}]});
  const [one, bad] = [...files.keys()];
  app.context.__b = batch("b1-A", one);
  await drive(app, "nativeIncoming(__b)");
  const got = queued(app)[0];
  assert.equal(got.length, 3, JSON.stringify(got)); assert.ok(got.every(a => a.kind === "nsf" && a.titles.length > 0), JSON.stringify(got));
  app.context.__b = batch("b2-B", bad);
  await drive(app, "nativeIncoming(__b)");
  assert.deepEqual(queued(app)[1], [{kind: null, label: "Broken.7z", count: 0, titles: null, failed: "Damaged or incomplete, so it couldn't be unpacked."}], "its card, ✗ and why");
  assert.deepEqual(app.context.__done, ["b1-A", "b2-B"], "the shell's copy is let go both times");
  app.run("delete window.Capacitor");
});

test("the whole-read path (a mixed pick): an archive beside loose files is unpacked with them; one over a game's cap is not read", async () => {
  const app = await archiveApp();
  app.context.__pick = [blob(rarOf([["Quest/01.spc", spcTagged("Alpha Quest", "Opening")]]), "Quest.rar"), blob(free("nsf/Cave.nsf"), "Cave.nsf")];
  await drive(app, "openPickedFileList(__pick)");
  assert.deepEqual(queued(app)[0].map(a => a.label).sort(), ["Alpha Quest", "Cave"]);
  app.run("S.__queued = []; S.impPartBytes = 100");
  await drive(app, "openPickedFileList(__pick)");
  assert.match(app.run("S.infoFull"), /^Quest\.rar: Too big to read in one go with other files \(over 0 MB\)\. Pick it by itself\./);
  assert.deepEqual(queued(app)[0].map(a => a.label), ["Cave"]);
  // alone, it says so without the "with other files" advice
  app.run("S.__queued = []");
  app.context.__one = [blob(free("archives/starter-nes.7z"), "Mixed.7z")];
  app.run("archiveHasChip = async () => false"); // a lone archive of no chip music goes the whole-read way
  await drive(app, "openPickedFileList(__one)");
  assert.equal(app.run("S.infoFull"), "Mixed.7z: Too big to read in one go here (over 0 MB).");
  app.run("S.impPartBytes = 0");
});

test("review fixes: a newer queue stops the old unpack; a frozen page is not a silent worker; a worker that died says why; a big shared archive is never fetched", async () => {
  // S4: the unpack belongs to the queue that started it
  const app = await archiveApp({intervals: true});
  app.context.__f = blob(free("archives/starter-nes.7z"), "Set.7z");
  app.run("S.impQueue = {albums: [], stop: false}");
  const p = drive(app, "archivePickAlbums(__f, 'Set.7z').then(() => 'done', e => e.message)", 5);
  app.run("S.impQueue = {albums: [], stop: false}"); // a newer pick takes the screen over
  assert.equal(await p, "cancelled");
  assert.ok(app.context.__made.every(w => w.terminated));
  app.run("S.impQueue = null");
  // S2: the page's clock jumping (the app was in the background) is no silence; real silence still is
  const quiet = await archiveApp({silent: true, intervals: true});
  quiet.context.__bytes = free("archives/starter-nes.7z");
  quiet.run(`S.__r = null; archiveOpen(__bytes, "Set.7z", null, () => false).then(() => { S.__r = "opened"; }, e => { S.__r = e.code; })`);
  for (let i = 0; i < 5; i++) { await new Promise(r => setImmediate(r)); quiet.tick(250); }
  const now0 = quiet.context.performance.now; quiet.context.performance.now = () => now0() + 120000; // the clock jumps two minutes between two ticks: frozen, then back
  for (let i = 0; i < 5; i++) { await new Promise(r => setImmediate(r)); quiet.tick(250); }
  assert.equal(quiet.run("S.__r"), null, "not called damaged after a freeze");
  for (let i = 0; i < 300 && !quiet.run("S.__r"); i++) { await new Promise(r => setImmediate(r)); quiet.tick(250); }
  assert.equal(quiet.run("S.__r"), "damaged", "60 s of real silence still is");
  // N2: a worker that dies between requests: the next request gives that reason, not a quiet Stop
  const dead = await archiveApp();
  dead.context.__bytes = free("archives/starter-nes.7z");
  const r = await drive(dead, `archiveOpen(__bytes, "Set.7z", null, () => false).then(a => { __made.at(-1).onerror({}); return Promise.resolve().then(() => a.extract(a.entries.filter(e => e.file).map(e => e.path))).then(() => "read", e => e.code || e.message); })`);
  assert.equal(r, "damaged");
  // S1: a shared archive over a game's cap beside another file is refused from its size; never fetched
  const sh = await archiveApp();
  sh.context.__fetched = [];
  sh.context.fetch = async url => { sh.context.__fetched.push(url); return {ok: true, status: 200, blob: async () => new Blob([free("nsf/Cave.nsf")])}; };
  sh.run(`window.Capacitor = {isNativePlatform: () => true, Plugins: {App: {addListener() {}, getLaunchUrl: async () => null}, Import: {ready: async () => {}, done: async () => {}}}}; S.impPartBytes = 1000`);
  sh.context.__b = {batch: "b9", files: [{name: "Huge.7z", path: "Huge.7z", url: "capacitor://x/Huge.7z", size: 5000}, {name: "Cave.nsf", path: "Cave.nsf", url: "capacitor://x/Cave.nsf", size: 900}]};
  await drive(sh, "nativeIncoming(__b)");
  assert.deepEqual(sh.context.__fetched, ["capacitor://x/Cave.nsf"], "the archive is not fetched");
  assert.match(sh.run("S.infoFull"), /Huge\.7z: Too big to read in one go with other files/);
  sh.run("delete window.Capacitor; S.impPartBytes = 0");
});

test("names: isPack, packBase, the folder list the shell copies, the accept list, About", async () => {
  const app = await createApp({edition: "player"});
  assert.equal(app.run("packBase('Chrono Trigger.rsn')"), "Chrono Trigger");
  assert.equal(app.run("isPack({name: 'x.RAR'}) && isPack({name: 'y', bytes: new Uint8Array([0x37,0x7A,0xBC,0xAF,0x27,0x1C,0,0])}) && !isPack({name: 'z.spc'})"), true);
  assert.deepEqual(j(app.run("FOLDER_IMPORT_EXTS.slice(0, 4)")), ["zip", "7z", "rar", "rsn"]);
  assert.match(readFileSync(path.join(ROOT, "index.html"), "utf8").match(/id="fileinput"[^>]*/)[0], /\.zip,\.7z,\.rar,\.rsn/);
  assert.match(app.run("FORMATS"), /zip · 7z · rar · rsn$/);
  assert.match(app.run("ARCHIVE_CREDIT"), /libarchive \(BSD 2-Clause\).*rardecode \(Nicholas Waples, BSD 2-Clause\).*PPMd var\.H.*public domain.*OpenSSL Project/);
  assert.match(readFileSync(path.join(ROOT, "vendor", "libarchive", "LICENSES.md"), "utf8"), /## rardecode 2\.4\.6 \(BSD 2-Clause\)[^]*Copyright \(c\) 2015, Nicholas Waples[^]*## PPMd var\.H \(public domain\)/, "the solid RAR reader's sources keep their notices");
});
