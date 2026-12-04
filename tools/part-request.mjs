// tools/part-request.mjs <song.mid> --track <name> --bars <a>-<b> [--writer both|amt|claude-sonnet|claude-opus|claude-fable]
//   [--takes 1-3] [--hint "<words>"] [--bridge http://127.0.0.1:8787] [--dry] [--json]
// Write part from the terminal (docs/plans/2026-12-04-write-part-writers.md done-test 1): the request is
// built by the app's own pwRequest() in the vm harness, POSTed to the Mac bridge's /v1/parts, polled,
// and each take is run through the app's own validator (pwTakeOf). Prints writer, seconds, note count
// and the validator's line — counts only, never a pitch name. --dry prints the request and sends nothing.
// Refuses anything under albums/compositions/ (his songs): test on captures or scratch files.
import "./vm-flag.mjs"; // first: re-execs with --experimental-vm-modules if missing
import { readFileSync, existsSync } from "node:fs";
import path from "node:path";
import { createApp } from "../tests/harness.mjs";
import { ROOT, resolveSong } from "./query-lib.mjs";

const argv = process.argv.slice(2);
const flag = (name, def) => { const i = argv.indexOf(name); return i >= 0 ? argv.splice(i, 2)[1] : def; };
const has = name => { const i = argv.indexOf(name); if (i >= 0) argv.splice(i, 1); return i >= 0; };
const dry = has("--dry"), json = has("--json");
const track = flag("--track"), bars = flag("--bars"), writer = flag("--writer", "both"), takes = +flag("--takes", "1"), hint = flag("--hint", "");
const bridge = (flag("--bridge", process.env.NR_BRIDGE_URL || "http://127.0.0.1:8787")).replace(/\/$/, "");
const token = process.env.NR_BRIDGE_TOKEN || "";
const songArg = argv[0];
if (!songArg || !track || !bars || !/^\d+(-\d+)?$/.test(bars)) {
  console.error("usage: part-request.mjs <song.mid> --track <name> --bars <a>-<b> [--writer both|amt|claude-sonnet|claude-opus|claude-fable] [--takes 1-3] [--hint words] [--bridge url] [--dry] [--json]");
  process.exit(1);
}
const midPath = resolveSong(songArg);
if (path.relative(ROOT, midPath).split(path.sep).join("/").startsWith("albums/compositions/")) {
  console.error("refused: " + path.relative(ROOT, midPath) + " is one of Josh's songs (albums/compositions/) — use a capture or a scratch file");
  process.exit(2);
}
const [fromBar, toBar] = bars.split("-").map(Number).concat([+bars.split("-")[0]]).slice(0, 2);

const app = await createApp();
const run = code => app.run(code);
const val = code => JSON.parse(run(`JSON.stringify(${code})`));
const rnPath = midPath.replace(/\.mid$/, ".rollnotes.json");
app.context.midiBytes = [...readFileSync(midPath)];
app.context.rollnotesText = existsSync(rnPath) ? readFileSync(rnPath, "utf8") : "";
run(`song = parseMidi(new Uint8Array(midiBytes).buffer); song.rawNotes = null; chopS = 0; chopE = null;
  songKey = ${JSON.stringify(path.relative(ROOT, midPath).split(path.sep).join("/"))};
  rollnotes = (rollnotesText ? parseRollnotesJSON(rollnotesText) : []).map(resolveNote);
  finalizeNotes(); computeSongEnd();`);
const writers = val(`pwWritersOf(${JSON.stringify(writer)})`);
if (!writers.length) { console.error("writer must be one of: both, amt, claude-sonnet, claude-opus, claude-fable"); process.exit(1); }
const ti = val(`askFindTrackIndex(${JSON.stringify(track)})`);
const built = {};
for (const w of writers) built[w] = val(`pwRequest(${JSON.stringify({ti, fromBar, toBar, writer: w, takes, hint})})`);
if (dry) { console.log(JSON.stringify(Object.fromEntries(writers.map(w => [w, built[w].req])), null, 2)); process.exit(0); }

const headers = {"content-type": "application/json", "x-nr-app": "night-roll", ...(token ? {authorization: "Bearer " + token} : {})};
const newId = () => val(`stemsNewId()`);
const sleep = ms => new Promise(r => setTimeout(r, ms));
async function one(w) {
  const id = newId(), t0 = Date.now(), out = {writer: w, id, takes: [], status: "starting", error: null};
  for (let tries = 0; ; tries++) {
    const r = await fetch(bridge + "/v1/parts/" + id, {method: "POST", headers, body: JSON.stringify(built[w].req)});
    if (r.ok) break;
    const j = await r.json().catch(() => null), msg = (j && j.error && j.error.message) || "the bridge answered " + r.status;
    if (r.status === 409 && tries < 36) { if (!json) console.error(w + ": " + msg + " — waiting…"); await sleep(5000); continue; }
    out.status = "error"; out.error = msg; return out;
  }
  const seen = new Set();
  for (;;) {
    await sleep(2000);
    const r = await fetch(bridge + "/v1/parts/" + id, {headers});
    const st = await r.json().catch(() => ({}));
    if (!r.ok) { out.status = "error"; out.error = (st.error && st.error.message) || "the bridge answered " + r.status; return out; }
    for (const item of st.done || []) {
      if (seen.has(item.n)) continue;
      seen.add(item.n);
      const tk = val(`pwTakeOf(${JSON.stringify(w)}, ${JSON.stringify(item)}, ${JSON.stringify(built[w].win)})`);
      out.takes.push({n: item.n, secs: item.secs, raw: (item.notes || []).length, notes: tk.hits ? tk.hits.length : 0, line: tk.empty || tk.note});
      if (!json) console.log(`${val(`pwLabel(${JSON.stringify(w)})`)} take ${item.n}: ${item.secs} s · ${(item.notes || []).length} notes from the writer · ${tk.empty || tk.note}`);
    }
    if (st.status === "error" || st.status === "cancelled") { out.status = st.status; out.error = st.error || st.status; break; }
    if (st.status === "done") { out.status = "done"; break; }
  }
  out.wall = Math.round((Date.now() - t0) / 100) / 10;
  return out;
}
const results = await Promise.all(writers.map(one));
if (json) console.log(JSON.stringify(results, null, 2));
else for (const r of results) console.log(`${r.writer}: ${r.status}${r.error ? " — " + r.error : ""}${r.wall ? " · " + r.wall + " s wall" : ""} · job ~/.night-roll-bridge/parts/${r.id}/job.json`);
process.exit(results.every(r => r.status === "done") ? 0 : 1);
