// tests/fake-idb.test.mjs — the vm's fake IndexedDB (tests/fake-idb.mjs) runs storage.js's own IndexedDB code, which
// already works on real devices, so the fake is proved against code that is not new; then the rules the song store
// relies on: a transaction lands whole or not at all, transactions run in order, a kill leaves only what committed.
import test from "node:test";
import assert from "node:assert/strict";
import { createApp, makeFakeIdb } from "./harness.mjs";

const j = x => JSON.parse(JSON.stringify(x));

test("fake idb: storage.js drafts — put, get, has, keys, move, delete", async () => {
  const idb = makeFakeIdb();
  const app = await createApp({idb});
  assert.equal(await app.run(`idbDraftPut("albums/nes/g/a.mid", [{name: "sq1", notes: [1, 2]}])`), true);
  assert.deepEqual(j(await app.run(`idbDraftGet("albums/nes/g/a.mid")`)), [{name: "sq1", notes: [1, 2]}]);
  assert.equal(await app.run(`idbDraftHas("albums/nes/g/a.mid")`), true);
  assert.equal(await app.run(`idbDraftHas("albums/nes/g/b.mid")`), false);
  await app.run(`idbUndoPut("albums/nes/g/a.mid", "[1]")`);
  await app.run(`idbDraftMove("albums/nes/g/a.mid", "albums/nes/g/c.mid")`);
  assert.equal(await app.run(`idbDraftGet("albums/nes/g/a.mid")`), null);
  assert.deepEqual(j(await app.run(`idbDraftGet("albums/nes/g/c.mid")`)), [{name: "sq1", notes: [1, 2]}]);
  assert.equal(await app.run(`idbUndoGet("albums/nes/g/c.mid")`), "[1]", "the undo record followed the move");
  assert.deepEqual([...await app.run(`idbDraftKeys()`)].sort(), ["albums/nes/g/c.mid", "undo:albums/nes/g/c.mid"]);
  await app.run(`idbDraftDelete("albums/nes/g/c.mid")`);
  assert.equal(await app.run(`idbDraftHas("albums/nes/g/c.mid")`), false);
  assert.equal(await app.run(`idbUndoGet("albums/nes/g/c.mid")`), null);
});

test("fake idb: storage.js import progress — a cursor over a key range; the kept pick's clear takes them", async () => {
  const idb = makeFakeIdb();
  const app = await createApp({idb});
  await app.run(`impSrcPut({id: "i1", started: 1, albums: []})`);
  await app.run(`impProgPut("i1", "zelda", {songs: {1: {st: "done"}}})`);
  await app.run(`impProgPut("i1", "mario", {songs: {}})`);
  await app.run(`impProgPut("i2", "other", {songs: {}})`);
  assert.deepEqual(Object.keys(j(await app.run(`impProgGet("i1")`))).sort(), ["mario", "zelda"]);
  assert.deepEqual(j(await app.run(`impProgGet("i1")`)).zelda, {songs: {1: {st: "done"}}});
  assert.equal(j(await app.run(`impSrcGet()`)).id, "i1");
  await app.run(`impSrcDelete("i1")`);
  assert.deepEqual(j(await app.run(`impProgGet("i1")`)), {});
  assert.deepEqual(Object.keys(j(await app.run(`impProgGet("i2")`))), ["other"], "another import's records stay");
});

test("fake idb: storage.js chip bytes — read-modify-write merges tracks; a relaunch on the same fake reads them back", async () => {
  const idb = makeFakeIdb();
  const app = await createApp({idb});
  await app.run(`idbNsfPutNow("g", new Uint8Array([1, 2, 3]), {1: {title: "A"}}, "nsf")`);
  await app.run(`idbNsfPutNow("g", null, {2: {title: "B"}})`);
  const app2 = await createApp({idb});
  const rec = await app2.run(`idbNsfGet("g")`);
  assert.deepEqual([...rec.bytes], [1, 2, 3]);
  assert.deepEqual(Object.keys(rec.tracks).sort(), ["1", "2"]);
  assert.equal(rec.chip, "nsf");
});

// the rules the song store builds on, straight on the fake
const open = (idb, name = "t") => new Promise((res, rej) => {
  const rq = idb.indexedDB.open(name, 1);
  rq.onupgradeneeded = () => { rq.result.createObjectStore("kv", {keyPath: "k"}); rq.result.createObjectStore("meta"); };
  rq.onsuccess = () => res(rq.result); rq.onerror = () => rej(rq.error);
});
const txDone = tx => new Promise((res, rej) => { tx.oncomplete = () => res(true); tx.onerror = () => rej(tx.error); tx.onabort = () => rej(tx.error); });

test("fake idb: a transaction lands whole or not at all; a failed put aborts every write in it", async () => {
  const idb = makeFakeIdb();
  const db = await open(idb);
  let tx = db.transaction(["kv", "meta"], "readwrite");
  tx.objectStore("kv").put({k: "a", v: "1"}); tx.objectStore("meta").put({x: 1}, "state");
  await txDone(tx);
  assert.equal(idb.rows("t", "kv").get("a").v, "1");
  idb.fail.put = true;
  tx = db.transaction(["kv"], "readwrite");
  tx.objectStore("kv").delete("a");
  tx.objectStore("kv").put({k: "b", v: "2"});
  await assert.rejects(txDone(tx), e => e.name === "QuotaExceededError");
  idb.fail.put = false;
  assert.deepEqual([...idb.rows("t", "kv").keys()], ["a"], "the delete before the failed put did not land either");
});

test("fake idb: read-write transactions run one after another in creation order; a later one sees the earlier one's writes", async () => {
  const idb = makeFakeIdb();
  const db = await open(idb);
  const seen = [];
  const t1 = db.transaction(["kv"], "readwrite"), t2 = db.transaction(["kv"], "readwrite");
  const r2 = t2.objectStore("kv").get("a"); r2.onsuccess = () => seen.push("t2 read " + (r2.result && r2.result.v));
  t1.objectStore("kv").put({k: "a", v: "from t1"}).onsuccess = () => seen.push("t1 put");
  await Promise.all([txDone(t1), txDone(t2)]);
  assert.deepEqual(seen, ["t1 put", "t2 read from t1"]);
});

test("fake idb: a kill after n commits — later transactions never land and never answer; a relaunch sees exactly n", async () => {
  const idb = makeFakeIdb();
  const db = await open(idb);
  idb.fail.commitsLeft = 2;
  const done = [];
  for (let i = 0; i < 4; i++) { const tx = db.transaction(["kv"], "readwrite"); tx.objectStore("kv").put({k: "k" + i, v: String(i)}); tx.oncomplete = () => done.push(i); }
  await new Promise(r => setTimeout(r, 30));
  assert.deepEqual(done, [0, 1]);
  assert.deepEqual([...idb.rows("t", "kv").keys()], ["k0", "k1"]);
  idb.relaunch(); // a new process on the same disk
  const db2 = await open(idb);
  const all = await new Promise(res => { const r = db2.transaction(["kv"]).objectStore("kv").getAll(); r.onsuccess = () => res(r.result); });
  assert.deepEqual(all.map(r => r.k), ["k0", "k1"]);
});

test("fake idb: a read-only transaction refuses writes; open can fail or never answer", async () => {
  const idb = makeFakeIdb();
  const db = await open(idb);
  assert.throws(() => db.transaction(["kv"]).objectStore("kv").put({k: "a", v: "1"}), e => e.name === "ReadOnlyError");
  idb.fail.open = true;
  await assert.rejects(open(idb, "u"));
  idb.fail = {openHang: true};
  const r = await Promise.race([open(idb, "v").then(() => "opened"), new Promise(res => setTimeout(() => res("no answer"), 30))]);
  assert.equal(r, "no answer");
});
