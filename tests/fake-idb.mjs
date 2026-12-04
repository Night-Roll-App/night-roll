// tests/fake-idb.mjs — an in-memory IndexedDB for the vm harness (docs/plans/2026-12-03-retro-stub-store.md step 2).
// Only what the app uses: open + upgrade, object stores (out-of-line keys or keyPath), get/put/add/delete/clear/count,
// getAll/getAllKeys, cursors over an IDBKeyRange, transactions that commit whole or not at all.
//
// Model, kept close to the spec where the app's safety depends on it:
//  - a transaction works on a copy of its stores and writes them back only at commit, so an aborted or never-finished
//    transaction leaves nothing behind (a kill mid-transaction);
//  - transactions on one database run one after another in the order they were created (WebKit and Chromium run
//    overlapping read-write transactions in that order; running read-only ones in it too is stricter, never looser);
//  - a transaction commits once a turn passes with none of its requests pending;
//  - values are structured-cloned in and out.
// Databases live in `dbs` (a Map by name), which outlives one app: pass the same fake to the next createApp for a
// relaunch on the same device.
//
// Switches (`fake.fail`, changeable at any time): open (the open request errors), openHang (it never answers),
// put (every put/add request errors: the quota), commit (a read-write transaction aborts at commit), commitsLeft
// (a number: after that many read-write commits every later transaction never finishes — the app was killed),
// only (a database name: commit and commitsLeft count that database alone),
// readGetAll (a function rows → rows, to corrupt what a getAll returns), hangAll (nothing answers from now on).
const later = fn => setImmediate(fn);
const err = (name, message) => { const e = new Error(message || name); e.name = name; return e; };
const clone = v => (v === undefined ? v : structuredClone(v));

function cmp(a, b) {
  const ta = typeof a === "number" ? 0 : 1, tb = typeof b === "number" ? 0 : 1;
  if (ta !== tb) return ta - tb;
  return a < b ? -1 : a > b ? 1 : 0;
}
export class FakeKeyRange {
  constructor(lower, upper, lowerOpen = false, upperOpen = false) { Object.assign(this, {lower, upper, lowerOpen, upperOpen}); }
  static bound(l, u, lo, uo) { return new FakeKeyRange(l, u, !!lo, !!uo); }
  static only(v) { return new FakeKeyRange(v, v); }
  static lowerBound(l, o) { return new FakeKeyRange(l, undefined, !!o, false); }
  static upperBound(u, o) { return new FakeKeyRange(undefined, u, false, !!o); }
  includes(k) {
    if (this.lower !== undefined) { const c = cmp(k, this.lower); if (c < 0 || (c === 0 && this.lowerOpen)) return false; }
    if (this.upper !== undefined) { const c = cmp(k, this.upper); if (c > 0 || (c === 0 && this.upperOpen)) return false; }
    return true;
  }
}
const inRange = (q, k) => q === undefined || q === null ? true : typeof q === "object" && "lowerOpen" in q ? q.includes(k) : cmp(q, k) === 0;

class Req {
  constructor(source, tx) { this.source = source; this.transaction = tx; this.result = undefined; this.error = null; this.readyState = "pending"; this.onsuccess = null; this.onerror = null; }
}

class Store {
  constructor(tx, name) { this._tx = tx; this.name = name; this.keyPath = tx._db._meta.get(name).keyPath; }
  get _rows() { return this._tx._work(this.name); }
  _req(run, write) {
    const tx = this._tx;
    if (tx._done) throw err("TransactionInactiveError", "the transaction has finished");
    if (write && tx.mode === "readonly") throw err("ReadOnlyError", "read-only transaction");
    const r = new Req(this, tx);
    tx._queue.push({r, run});
    tx._kick();
    return r;
  }
  _key(value, key) {
    if (this.keyPath) { const k = value == null ? undefined : value[this.keyPath]; if (k === undefined) throw err("DataError", "no key at the key path"); return k; }
    if (key === undefined) throw err("DataError", "no key");
    return key;
  }
  put(value, key) { const k = this._key(value, key), v = clone(value); return this._req(() => { if (this._tx._fake.fail.put) throw err("QuotaExceededError", "quota (fake)"); this._rows.set(k, v); return k; }, true); }
  add(value, key) { const k = this._key(value, key), v = clone(value); return this._req(() => { if (this._tx._fake.fail.put) throw err("QuotaExceededError", "quota (fake)"); if (this._rows.has(k)) throw err("ConstraintError", "key exists"); this._rows.set(k, v); return k; }, true); }
  get(q) { return this._req(() => { for (const [k, v] of this._sorted()) if (inRange(q, k)) return clone(v); return undefined; }); }
  delete(q) { return this._req(() => { for (const k of [...this._rows.keys()]) if (inRange(q, k)) this._rows.delete(k); return undefined; }, true); }
  clear() { return this._req(() => { this._rows.clear(); return undefined; }, true); }
  count(q) { return this._req(() => { let n = 0; for (const k of this._rows.keys()) if (inRange(q, k)) n++; return n; }); }
  getAll(q) {
    return this._req(() => {
      let rows = this._sorted().filter(([k]) => inRange(q, k)).map(([, v]) => clone(v));
      if (this._tx._fake.fail.readGetAll) rows = this._tx._fake.fail.readGetAll(rows, this.name);
      return rows;
    });
  }
  getAllKeys(q) { return this._req(() => this._sorted().filter(([k]) => inRange(q, k)).map(([k]) => k)); }
  openCursor(q) {
    const store = this;
    let keys = null, i = -1, r = null;
    const step = () => {
      i++;
      while (i < keys.length && !store._rows.has(keys[i])) i++;
      if (i >= keys.length) return null;
      const k = keys[i];
      return {key: k, primaryKey: k, value: clone(store._rows.get(k)),
        continue() { store._tx._queue.push({r, run: step}); store._tx._kick(); },
        delete() { if (store._tx.mode === "readonly") throw err("ReadOnlyError"); const dr = new Req(store, store._tx); store._tx._queue.push({r: dr, run: () => { store._rows.delete(k); }}); store._tx._kick(); return dr; },
        update(v) { const ur = new Req(store, store._tx); const c = clone(v); store._tx._queue.push({r: ur, run: () => { store._rows.set(k, c); return k; }}); store._tx._kick(); return ur; }};
    };
    r = this._req(() => { keys = this._sorted().map(([k]) => k).filter(k => inRange(q, k)); return step(); });
    return r;
  }
  _sorted() { return [...this._rows.entries()].sort((a, b) => cmp(a[0], b[0])); }
}

class Tx {
  constructor(db, names, mode) {
    Object.assign(this, {_db: db, _fake: db._fake, _names: names, mode: mode || "readonly", _queue: [], _copies: new Map(),
      _done: false, _started: false, _running: false, error: null, oncomplete: null, onerror: null, onabort: null});
    this.db = db;
    this.objectStoreNames = names;
  }
  objectStore(name) {
    if (!this._names.includes(name)) throw err("NotFoundError", "store not in this transaction: " + name);
    return new Store(this, name);
  }
  _work(name) {
    if (!this._copies.has(name)) this._copies.set(name, new Map(this._db._data.get(name)));
    return this._copies.get(name);
  }
  _kick() { if (this._started && !this._running) { this._running = true; later(() => this._pump()); } }
  _start() { this._started = true; this._running = true; later(() => this._pump()); }
  _pump() {
    if (this._fake.fail.hangAll) return;
    if (this._done) return;
    const item = this._queue.shift();
    if (!item) { this._running = false; this._finish(); return; }
    const {r, run} = item;
    try {
      r.result = run(); r.readyState = "done";
      if (r.onsuccess) r.onsuccess({target: r, type: "success"});
    } catch (e) {
      r.error = e; r.readyState = "done";
      let prevented = false;
      if (r.onerror) r.onerror({target: r, type: "error", preventDefault: () => { prevented = true; }, stopPropagation() {}});
      if (!prevented) { this._abort(e); return; }
    }
    later(() => this._pump());
  }
  _finish() {
    if (this._done) return;
    const f = this._fake;
    if (this.mode === "readwrite" && (!f.fail.only || f.fail.only === this._db.name)) {
      if (typeof f.fail.commitsLeft === "number") {
        if (f.fail.commitsLeft <= 0) { f.fail.hangAll = true; return; } // killed: this one never lands, nothing answers
        f.fail.commitsLeft--;
      }
      if (f.fail.commit) { this._abort(err("AbortError", "commit failed (fake)")); return; }
    }
    if (this.mode === "readwrite") {
      for (const [name, rows] of this._copies) this._db._data.set(name, rows);
      f.commits++;
      if (f.onCommit) f.onCommit(this._db.name, [...this._copies.keys()]);
    }
    this._done = true;
    if (this.oncomplete) this.oncomplete({target: this, type: "complete"});
    this._db._next();
  }
  _abort(e) {
    if (this._done) return;
    this._done = true; this.error = e || err("AbortError");
    this._copies.clear();
    if (this.onerror) this.onerror({target: this, type: "error"});
    if (this.onabort) this.onabort({target: this, type: "abort"});
    this._db._next();
  }
  abort() { this._queue.length = 0; this._abort(err("AbortError", "aborted")); }
}

class Db {
  constructor(fake, rec) { this._fake = fake; this._rec = rec; this.name = rec.name; this.version = rec.version; this.onversionchange = null; }
  get _data() { return this._rec.data; }
  get _meta() { return this._rec.meta; }
  get objectStoreNames() { const n = [...this._rec.meta.keys()]; return {contains: x => n.includes(x), length: n.length, item: i => n[i], [Symbol.iterator]: () => n[Symbol.iterator]()}; }
  createObjectStore(name, opts = {}) { this._rec.meta.set(name, {keyPath: opts.keyPath || null}); this._rec.data.set(name, new Map()); return {name, createIndex() {}}; }
  deleteObjectStore(name) { this._rec.meta.delete(name); this._rec.data.delete(name); }
  transaction(names, mode) {
    names = typeof names === "string" ? [names] : [...names];
    for (const n of names) if (!this._rec.meta.has(n)) throw err("NotFoundError", "no store " + n);
    if (this._closed) throw err("InvalidStateError", "database closed");
    const tx = new Tx(this, names, mode);
    this._rec.txq.push(tx);
    later(() => this._rec.next());
    return tx;
  }
  _next() { this._rec.busy = null; later(() => this._rec.next()); }
  close() { this._closed = true; }
}

export function makeFakeIdb(dbs = new Map()) {
  const fake = {dbs, fail: {}, commits: 0, opens: 0};
  const record = name => {
    if (!dbs.has(name)) {
      const rec = {name, version: 0, data: new Map(), meta: new Map(), txq: [], busy: null};
      rec.next = () => {
        if (rec.busy && !rec.busy._done) return;
        rec.busy = null;
        const tx = rec.txq.shift();
        if (!tx) return;
        rec.busy = tx; tx._start();
      };
      dbs.set(name, rec);
    }
    return dbs.get(name);
  };
  fake.indexedDB = {
    open(name, version) {
      const rq = new Req(null, null); rq.onupgradeneeded = null; rq.onblocked = null;
      fake.opens++;
      later(() => {
        if (fake.fail.openHang || fake.fail.hangAll) return;
        if (fake.fail.open) { rq.error = err("UnknownError", "open failed (fake)"); if (rq.onerror) rq.onerror({target: rq}); return; }
        const rec = record(name);
        const v = version === undefined ? Math.max(1, rec.version) : version;
        if (v < rec.version) { rq.error = err("VersionError", "requested version is lower"); if (rq.onerror) rq.onerror({target: rq}); return; }
        const db = new Db(fake, rec);
        rq.result = db;
        if (v > rec.version) {
          const old = rec.version; rec.version = v; db.version = v;
          rq.transaction = {db};
          if (rq.onupgradeneeded) rq.onupgradeneeded({target: rq, oldVersion: old, newVersion: v});
        }
        rq.readyState = "done";
        if (rq.onsuccess) rq.onsuccess({target: rq});
      });
      return rq;
    },
    deleteDatabase(name) { const rq = new Req(null, null); dbs.delete(name); later(() => { if (rq.onsuccess) rq.onsuccess({target: rq}); }); return rq; },
    databases() { return Promise.resolve([...dbs.values()].map(r => ({name: r.name, version: r.version}))); },
  };
  fake.IDBKeyRange = FakeKeyRange;
  // test helpers: what a store holds now, as a plain object
  fake.rows = (dbName, store) => { const r = dbs.get(dbName); return r && r.data.get(store) ? new Map(r.data.get(store)) : new Map(); };
  fake.wipe = dbName => { dbs.delete(dbName); };
  // a new process on the same disk: switches off, every unfinished transaction of the old one gone with it
  fake.relaunch = () => {
    fake.fail = {};
    for (const rec of dbs.values()) { if (rec.busy) rec.busy._done = true; rec.busy = null; for (const t of rec.txq) t._done = true; rec.txq = []; }
  };
  return fake;
}
