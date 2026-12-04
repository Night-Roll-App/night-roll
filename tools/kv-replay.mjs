// tools/kv-replay.mjs <localstorage.sqlite3 | Export everything folder> [--report] [--kills N] — the Retro Player's
// song-list move (src/platform/songstore.js) replayed on a real phone's stored keys, in the vm, on a fake IndexedDB,
// with localStorage limited as WebKit limits it (5,242,880 characters). Numbers only: no song content is printed.
// docs/plans/2026-12-03-retro-stub-store.md §7.2. Exits 1 on any mismatch.
//   --report   storageReport() of the keys as they are (step 0), and nothing else
//   --kills N  how many random chunk boundaries to kill the move at (default 10), plus one just before the marker
import "./vm-flag.mjs";
import { createHash } from "node:crypto";
import { libraryEntries } from "./phone-library.mjs";
import { createApp, makeFakeIdb } from "../tests/harness.mjs";

const args = process.argv.slice(2);
const src = args.find(a => !a.startsWith("--") && !/^\d+$/.test(a));
if (!src) { console.error("usage: kv-replay.mjs <localstorage.sqlite3 | export folder> [--report] [--kills N]"); process.exit(2); }
const kills = args.includes("--kills") ? +args[args.indexOf("--kills") + 1] : 10;
const LIMIT = 5242880;
const storage = Object.fromEntries(libraryEntries(src));
const sha = (keys, get) => { const h = createHash("sha256"); for (const k of keys) h.update(k + "\0" + get(k) + "\0", "utf8"); return h.digest("hex"); };
const lsSha = map => sha([...map.keys()].sort(), k => map.get(k));
const fmt = n => n.toLocaleString("en-US");
let bad = 0;
const check = (ok, what) => { console.log((ok ? "  ok    " : "  FAIL  ") + what); if (!ok) bad++; };

if (args.includes("--report")) {
  const app = await createApp({edition: "player", storage});
  const r = JSON.parse(JSON.stringify(app.run("storageReport()")));
  console.log("localStorage: " + fmt(r.keys) + " keys, " + fmt(r.used) + " characters of about " + fmt(LIMIT));
  for (const f of r.families) console.log("  " + f.name + "  " + fmt(f.count) + " keys  " + fmt(f.chars) + " characters");
  process.exit(0);
}

async function launch(idb, store, extra = {}) {
  const app = await createApp({edition: "player", storage: store, idb, lsLimit: LIMIT, awaitStore: false, ...extra}); // the replay drives (and kills) the opening itself
  app.run("logErrImpl = () => {}; impEffectsBackfill = async () => 0");
  return app;
}
const kvRows = idb => new Map([...idb.rows("nr-kv", "kv").values()].map(r => [r.k, r.v]));

const app0 = await createApp({edition: "player"});
app0.context.__keys = Object.keys(storage);
const movedKeys = JSON.parse(JSON.stringify(app0.run("__keys.filter(kvMoves)"))).sort();
const N = movedKeys.length, C = movedKeys.reduce((n, k) => n + k.length + storage[k].length, 0);
const srcSha = sha(movedKeys, k => storage[k]);
const lsBefore = lsSha(new Map(Object.entries(storage)));
const captures = movedKeys.filter(k => k.startsWith("ff1roll-draft-")).length;
console.log("source: " + fmt(Object.keys(storage).length) + " localStorage keys; moved keys N " + fmt(N) + ", " + fmt(C) + " characters, sha " + srcSha.slice(0, 8));

// the first launch after the update: the move
const idb = makeFakeIdb();
let t = Date.now();
const a1 = await launch(idb, storage);
const mode1 = await a1.run("kvOpen()");
const firstMs = Date.now() - t;
const times = JSON.parse(JSON.stringify(a1.run("kvState().times || {}")));
check(mode1 === "live", "first launch ends live (" + mode1 + (mode1 !== "live" ? ": " + a1.run("kvState().reason") : "") + ")");
const rows = kvRows(idb);
const storeSha = sha([...rows.keys()].sort(), k => rows.get(k));
check(rows.size === N, "store rows " + fmt(rows.size) + " = N " + fmt(N));
check(storeSha === srcSha, "store sha " + storeSha.slice(0, 8) + " = source sha " + srcSha.slice(0, 8));
const mk = idb.rows("nr-kv", "meta").get("state");
check(!!mk && mk.phase === "verified" && mk.count === N && mk.sha === srcSha, "marker: verified, count " + (mk && fmt(mk.count)) + ", sha " + (mk && mk.sha.slice(0, 8)));
const movedWrites = a1.lsWrites.filter(k => movedKeys.includes(k) || JSON.parse(JSON.stringify(a1.run(`kvMoves(${JSON.stringify(k)})`))));
check(movedWrites.length === 0, "writes attempted on moved keys in localStorage: " + movedWrites.length);
const after1 = new Map(a1.store);
const lsAfterMoved = sha(movedKeys, k => after1.get(k));
check(lsAfterMoved === srcSha, "localStorage's moved keys after the move: sha " + lsAfterMoved.slice(0, 8) + " (unchanged)");
console.log("  localStorage writes during the launch (all keys): " + a1.lsWrites.length + " — " + [...new Set(a1.lsWrites)].slice(0, 12).join(", "));
console.log("  ms: snapshot " + times.snapshot + ", copy " + times.copy + ", verify " + times.verify + "; whole first launch to live " + firstMs);

// the next launch: the store answers
idb.relaunch();
t = Date.now();
const a2 = await launch(idb, Object.fromEntries(after1));
const mode2 = await a2.run("kvOpen()");
const relaunchMs = Date.now() - t;
check(mode2 === "live", "relaunch: live");
const listed = a2.run("playerGames().filter(g => g.local).reduce((n, g) => n + g.all.length, 0)");
check(listed === captures, "relaunch lists " + fmt(listed) + " imported songs = " + fmt(captures) + " stubs in the source");
t = Date.now(); a2.run("playerGames()"); const libMs = Date.now() - t;
console.log("  ms: relaunch store load " + JSON.parse(JSON.stringify(a2.run("kvState().times || {}"))).load + ", relaunch to live " + relaunchMs + ", one Library build " + libMs);
const lsAfter2 = lsSha(new Map(a2.store));
console.log("  localStorage whole-store sha before " + lsBefore.slice(0, 8) + ", after two launches " + lsAfter2.slice(0, 8) + (lsAfter2 === lsBefore ? " (identical)" : " (prefs written by the app; moved keys checked above)"));

// killed mid-move, then relaunched: the same store
const chunks = Math.ceil(N / 500), total = chunks + 2; // clear, chunks, marker
const points = new Set([total - 1]);
while (points.size < Math.min(kills + 1, total)) points.add(Math.floor(Math.random() * (total - 1)));
for (const n of [...points].sort((x, y) => x - y)) {
  const k = makeFakeIdb();
  k.fail = {only: "nr-kv", commitsLeft: n};
  const b = await launch(k, storage);
  b.run("kvOpen()");
  for (let i = 0; i < 3000 && !k.fail.hangAll && b.run("kvState().mode") === "opening"; i++) await new Promise(r => setTimeout(r, 2));
  const noMark = !k.rows("nr-kv", "meta").get("state");
  k.relaunch();
  const b2 = await launch(k, Object.fromEntries(b.store));
  const m = await b2.run("kvOpen()");
  const r = kvRows(k);
  check(noMark && m === "live" && r.size === N && sha([...r.keys()].sort(), x => r.get(x)) === srcSha, "killed after " + n + " of " + total + " commits (no marker yet: " + noMark + "), relaunch → same sha");
}
console.log(bad ? "REPLAY FAILED: " + bad + " check(s)" : "replay: every check passed — N " + fmt(N) + ", sha " + srcSha.slice(0, 8));
process.exit(bad ? 1 : 0);
