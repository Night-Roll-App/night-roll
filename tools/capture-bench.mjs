#!/usr/bin/env node
// tools/capture-bench.mjs — per-song capture time, before and after the capture worker (story #22).
//   node tools/capture-bench.mjs <kind> <dir | files…> [--n K]
//   kind: nsf | gbs | spc | vgm | psf | psf2 | usf. A folder takes every file of that kind (and a set's lib); --n: the first K songs.
// before = today's inline capture: src/audio/capcore.js's captureTrackCore (what captureChipTrack runs) on this
//          thread, with a 10 ms probe timing the longest block the thread could not answer in.
// after  = the same song through tools/capture-worker.mjs in a real worker thread (a two-line `self` shim), the
//          same probe on this thread — a tap waits for "after main block", not for the capture.
// Each song's secs: its tagged length the way impCaptureRun sizes it (tagged kinds), else 75 s; no 300 s retry.
// Facts only; nothing is written. A missing path prints a message and exits 0.
import { readFileSync, readdirSync, statSync, existsSync } from "node:fs";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { Worker } from "node:worker_threads";
import { loadM } from "./worker-load.mjs";
import { createApp } from "../tests/harness.mjs";

const ROOT = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const CORE = pathToFileURL(path.join(ROOT, "src", "audio", "capcore.js")).href;
const EXT = {nsf: /\.nsfe?$/i, gbs: /\.gbs$/i, spc: /\.spc$/i, vgm: /\.vg[mz]$/i, psf: /\.minipsf$|\.psf$/i, psf2: /\.minipsf2$|\.psf2$/i, usf: /\.miniusf$|\.usf$/i};
const LIB = /\.(psflib|psf2lib|usflib)$/i;

export async function chipTable(kind) {
  const app = await createApp();
  return JSON.parse(app.run(`JSON.stringify((c => ({files: c.files, shared: c.shared, own: c.own, perFile: !!c.perFile, tagged: !!c.tagged}))(CHIPS[${JSON.stringify(kind)}]))`));
}
function probe() { // the longest time this thread went without running a 10 ms timer, minus the 10 ms
  let worst = 0, last = performance.now();
  const t = setInterval(() => { const n = performance.now(); worst = Math.max(worst, n - last - 10); last = n; }, 10);
  return () => { clearInterval(t); worst = Math.max(worst, performance.now() - last - 10); return Math.max(0, worst); };
}
function songsOf(kind, args, n) {
  const files = [];
  for (const a of args) {
    if (!existsSync(a)) return null;
    if (statSync(a).isDirectory()) for (const f of readdirSync(a).sort()) files.push(path.join(a, f)); else files.push(a);
  }
  const songs = files.filter(f => EXT[kind].test(f)).slice(0, n || Infinity);
  const libs = files.filter(f => LIB.test(f)).map(f => ({key: path.basename(f).toLowerCase(), name: path.basename(f), bytes: new Uint8Array(readFileSync(f))}));
  return {songs, libs};
}
function startWorker() {
  const shim = `const {parentPort} = require("node:worker_threads");
    globalThis.self = {postMessage: (m, t) => parentPort.postMessage(m, t)};
    import(${JSON.stringify(pathToFileURL(path.join(ROOT, "tools", "capture-worker.mjs")).href)}).then(() => parentPort.on("message", m => self.onmessage({data: m})));`;
  const w = new Worker(shim, {eval: true});
  let wait = null;
  w.on("message", m => { if (m.beat || m.log || "progress" in m) return; const r = wait; wait = null; if (r) r(m); });
  return {w, send: (m, transfer) => new Promise(r => { wait = r; w.postMessage(m, transfer || []); })};
}

export async function bench(kind, args, {n, out = console.log} = {}) {
  if (!EXT[kind]) { out("capture-bench: unknown kind " + kind + " (" + Object.keys(EXT).join(", ") + ")"); return null; }
  const got = songsOf(kind, args, n);
  if (!got) { out("capture-bench: no such file or folder: " + args.join(" ")); return null; }
  if (!got.songs.length) { out("capture-bench: no " + kind + " files in " + args.join(" ")); return null; }
  const T = await chipTable(kind);
  const M = await loadM(T.files, T.shared, T.own, "");
  const core = await import(CORE), spec = core.CAP_KINDS[kind];
  const W = startWorker();
  const opened = await W.send({open: {kind, files: T.files, shared: T.shared, own: T.own, v: "", core: CORE, libs: got.libs}});
  if (!opened.opened) throw new Error("the worker did not open: " + opened.error);
  const rows = [];
  for (const f of got.songs) {
    const bytes = new Uint8Array(readFileSync(f)), name = path.basename(f);
    const parsed = T.perFile && spec.parseAsync ? await spec.parseAsync(M)(bytes, name) : spec.parse(M)(bytes);
    const len = parsed.tags && parsed.tags.seconds || 0;
    const secs = T.tagged && len ? Math.max(12, Math.min(300, Math.ceil(len + 1))) : 75;
    const libs = Object.fromEntries(got.libs.map(l => [l.key, {name: l.name, bytes: l.bytes}]));
    // Node drains a MessageChannel's messages back to back, starving timers (a browser interleaves the two):
    // the pipeline's microYield takes its setTimeout path here, so the probe sees the blocks between yields
    const MC = globalThis.MessageChannel;
    globalThis.MessageChannel = undefined;
    let stop = probe(), t = performance.now(), cap;
    try { cap = spec.capture ? await spec.capture(M, parsed, secs, null, {libs}, () => {}) : await core.captureTrackCore(spec, M, parsed, 1, secs, null, 0); } finally { globalThis.MessageChannel = MC; }
    const before = {ms: performance.now() - t, block: stop()};
    const copy = bytes.slice();
    stop = probe(); t = performance.now();
    const res = await W.send({capture: {req: rows.length + 1, kind, bytes: copy, fileName: name, perFile: T.perFile, slot: 1, secs, stated: 0}}, [copy.buffer]);
    const after = {ms: performance.now() - t, block: stop()};
    if (res.error) throw new Error(name + ": " + res.error);
    const same = !cap === !res.done && (!cap || Buffer.from(cap.bytes).equals(Buffer.from(res.done.bytes)));
    rows.push({song: name, secs, before, after, same});
  }
  await W.w.terminate();
  const r = x => String(Math.round(x)).padStart(7);
  out("song".padEnd(44) + "  secs  before ms  main block │ after ms  main block  same MIDI");
  for (const x of rows) out(x.song.slice(0, 44).padEnd(44) + String(x.secs).padStart(6) + r(x.before.ms) + "    " + r(x.before.block) + "  │" + r(x.after.ms) + "  " + r(x.after.block) + "    " + (x.same ? "yes" : "NO"));
  const sum = k => rows.reduce((a, x) => a + x[k].ms, 0), mx = k => Math.max(...rows.map(x => x[k].block));
  out("total".padEnd(50) + r(sum("before")) + "    " + r(mx("before")) + "  │" + r(sum("after")) + "  " + r(mx("after")) + "    (main block: the longest, ms)");
  return rows;
}

if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  const a = process.argv.slice(2), ni = a.indexOf("--n");
  const n = ni >= 0 ? +a[ni + 1] : 0;
  const rest = a.filter((x, i) => i !== ni && i !== ni + 1);
  if (rest.length < 2) { console.log("usage: node tools/capture-bench.mjs <kind> <dir | files…> [--n K]"); process.exit(0); }
  bench(rest[0], rest.slice(1), {n}).then(() => process.exit(0), err => { console.error("capture-bench: " + (err && err.message || err)); process.exit(1); });
}
