// tools/library-test.mjs run    <albums folder> [--songs 12] [--minutes 6] [--only a,b] [--console snes] [--out dir]
// tools/library-test.mjs report <albums folder> [--out dir] [--html file] [--exact report.json]
// tools/library-test.mjs exact  <albums folder> [--songs 4] [--minutes 6] [--secs 20] [--console snes]
// Tests every album of a folder of zips (a phone's own files, copied): one result a song, one verdict an album.
// NIGHT-ROLL.md "Library test". Nothing in the folder is written; nothing is played: every song renders into memory.
//
//   run     opens each zip as the app's import does (its own code in the vm: nsfeExpand → importTagged → importAlbums
//           → openChipAlbum), captures each song's notes as the import does (impCaptureRun), renders it as the player
//           does (the chip worker's own RUNNERS) and stores what it measured (tools/library-check.mjs songFacts).
//           One JSON file a song under <out>/songs, one an album under <out>/albums (default ~/.night-roll-library-test).
//           A song is measured again only when its file, or the code of its console, changed. It stops after --minutes
//           and exits 3 when there is more to do: call it again (tools/library-test.sh does, giving up its turn between
//           slices). --songs N: that many songs of each album, spread over it (0 = all).
//   report  puts every threshold to the stored results: <out>/report.json, and one page for a person (--html).
//   exact   the songs of the consoles import-audit has a reference emulator for, against that emulator; same slices.
import "./vm-flag.mjs";
import { readFileSync, writeFileSync, existsSync, mkdirSync, readdirSync, renameSync, rmSync, statSync } from "node:fs";
import { createHash } from "node:crypto";
import { inflateRawSync } from "node:zlib";
import { homedir } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { songFacts, FACTS_VERSION } from "./library-check.mjs";
import { unzip } from "../src/import/zip.js";

const SELF = fileURLToPath(import.meta.url), ROOT = path.dirname(path.dirname(SELF));
export const OUT = process.env.NR_LIBRARY_OUT || path.join(homedir(), ".night-roll-library-test");
export const TEST_SEC = {spc: 60, default: 120}; // seconds of a song that are rendered: a whole song nearly always, and the Super Nintendo (the slowest, and the most songs) one minute
const RATE = 32000;
const tickToSec = (song, tick) => { let k = song.tempos[0]; for (const t of song.tempos) if (t.tick <= tick) k = t; else break; return k.sec + (tick - k.tick) / song.ppq * k.usq / 1e6; };
const SAME_STOP = 8; // songs with the very same notes, and no other, after which the rest of the album is not measured (some rips take half a minute a song)
export const CONSOLE = {nsf: "nes", gbs: "game-boy", spc: "snes", psf: "ps1", psf2: "ps2", usf: "n64", vgm: "genesis"};
const DIRS = {nsf: ["nsf"], gbs: ["gbs", "nsf"], spc: ["spc", "nsf"], psf: ["psx"], psf2: ["ps2", "psx"], usf: ["n64"], vgm: ["vgm", "nsf"]};
const sha = x => createHash("sha1").update(x).digest("hex");
const readJson = f => { try { return JSON.parse(readFileSync(f, "utf8")); } catch { return null; } };
const writeJson = (f, o) => { writeFileSync(f + ".tmp", JSON.stringify(o)); renameSync(f + ".tmp", f); }; // a stop in the middle leaves no half file

// what a result of this console depends on besides the song's own file
export function engineOf(kind) {
  const h = createHash("sha1").update("facts " + FACTS_VERSION);
  for (const d of DIRS[kind]) for (const f of readdirSync(path.join(ROOT, "tools", d)).filter(f => f.endsWith(".mjs") && !/^(make-test|dump|preview|verify|meter)/.test(f)).sort()) h.update(f).update(readFileSync(path.join(ROOT, "tools", d, f)));
  for (const f of ["tools/chip-worker.mjs", "src/audio/capcore.js"]) h.update(readFileSync(path.join(ROOT, f)));
  return h.digest("hex").slice(0, 16);
}

// a zip's files with the folder each sits in, read by the app's own zip reader; skipped: entries it could not read
export async function zipFiles(zip) {
  const r = await unzip(new Uint8Array(readFileSync(zip)), b => new Uint8Array(inflateRawSync(b)));
  const files = r.files.map(f => ({...f, zip: path.basename(zip)}));
  files.skipped = r.skipped.filter(n => !/(^|\/)(__MACOSX\/|\.)/.test(n));
  return files;
}

// The app, once a slice: its import code with real chip modules in its cache (import-set.mjs's own loader).
export async function openApp() {
  const { createApp } = await import("../tests/harness.mjs");
  const { loadChipModules } = await import("./import-set.mjs");
  const { RUNNERS } = await import("./chip-worker.mjs");
  const app = await createApp(), C = app.context, mods = {};
  C.setTimeout = setTimeout; C.clearTimeout = clearTimeout; C.__mods = mods;
  app.run("chipModules.cache = Object.assign(chipModules.cache || {}, __mods)");
  app.run("setInfo = () => {}");
  const need = async kind => { if (mods[kind]) return; mods[kind] = await loadChipModules(app, kind); app.run("Object.assign(chipModules.cache, __mods)"); };
  return {
    // the albums a zip makes, as the import screen would list them
    async albumsOf(files) {
      C.__f = files;
      for (const k of JSON.parse(app.run("JSON.stringify([...new Set(__f.map(f => String.fromCharCode(...f.bytes.subarray(0, 4)) === 'NSFE' ? 'nsf' : chipKindOf(f.bytes, f.name)).filter(Boolean))])"))) await need(k);
      C.__all = await app.run("(async () => { const all = await nsfeExpand(__f); const chips = all.filter(x => /\\.m3u8?$/i.test(x.name) || chipKindOf(x.bytes, x.name)); return chips.some(x => chipKindOf(x.bytes, x.name)) ? importAlbums(await importTagged(chips)) : []; })()");
      return C.__all;
    },
    async open(i) {
      C.__i = i;
      if (!(await app.run("openChipAlbum(__all[__i])"))) throw new Error("the import could not open it");
      const sess = app.run("S.nsfSess"), libs = Object.fromEntries(Object.entries(sess.libs || {}).map(([k, f]) => [k, f.bytes]));
      const read = new Set((sess.set || []).map(f => f.name));
      const unread = sess.set ? C.__all[i].files.filter(f => !read.has(f.name) && !Object.values(sess.libs || {}).some(l => l.name === f.name)).map(f => f.name) : [];
      return {sess, kind: sess.chip, libs, unread, list: sess.trackList.map(e => ({n: e.n, title: e.title || "track " + e.n, stated: e.len || 0}))};
    },
    // one song: its notes as the import writes them, its sound as the player renders it
    async song(o, e) {
      const {sess, kind, libs} = o, M = sess.M, R = RUNNERS[kind], row = sess.rows[e.n], max = TEST_SEC[kind] || TEST_SEC.default;
      const meta = sess.trackList.find(x => x.n === e.n), keep = meta.len;
      if (kind === "spc") meta.len = Math.min(meta.len || max, max - 1); // its capture is as long as the tag says: no more of it than is rendered
      C.__n = e.n;
      let r;
      try { r = await app.run("impCaptureRun(S.nsfSess, __n)"); } finally { meta.len = keep; }
      if (!r) return {silent: true};
      let secs = kind === "spc" ? Math.max(1, e.stated || r.cap.secs) : r.cap.secs;
      C.__e = [e.n, e.title, !!(r.cap.looped || r.cap.loopAnchor), secs];
      const effect = !!app.run("effectOf(impEffectFacts(S.nsfSess, ...__e)).isEffect");
      const out = {secs: +secs.toFixed(2), looped: !!r.cap.looped, effect, warnings: (r.cap.warnings || []).slice(0, 6).map(w => String(w).slice(0, 200))};
      const notes = [];
      for (const t of r.tracks) {
        const vol = t.ctl ? [7, 11].map(c => t.ctl.filter(x => x.c === c).map(x => ({t: tickToSec(r.parsed, x.t), v: x.v}))) : [];
        const at7 = (list, s) => { let v = 127; for (const x of list) if (x.t <= s + 0.01) v = x.v; else break; return v / 127; };
        for (const n of t.notes) {
          const at = tickToSec(r.parsed, n.t), env = n.env && n.env.map(q => ({t: tickToSec(r.parsed, n.t + q.t), r: q.r}));
          const level = env || vol.some(l => l.length) ? s => { let g = 1; if (env) for (const q of env) if (q.t <= s) g = q.r; for (const l of vol) g *= at7(l, s); return n.v * g; } : null;
          notes.push({track: t.name, t: at, d: tickToSec(r.parsed, n.t + n.d) - at, p: n.p, v: n.v, level});
        }
      }
      if (!R || !(R.stream || R.streamRun)) return {...out, noSound: "no renderer for this console"};
      const bytes = row.bytes || sess.bytes, want = Math.max(1, Math.min(secs, max));
      let st;
      try {
        const parsed = R.parse(M)(bytes, libs);
        if (R.stream) st = R.stream(M, await R.run(M, parsed, row.slot, want, () => {}), {sampleRate: RATE});
        else st = R.streamRun(M, parsed, row.slot, want + 10, {sampleRate: RATE}); // + the silence before the first note, cut below
      } catch (err) { return {...out, noSound: String(err && err.message || err).slice(0, 300)}; }
      const lead = Math.round((st.leadSec || 0) * RATE), N = Math.max(1, Math.min(st.frames - lead, Math.round(want * RATE)));
      const L = new Float32Array(N), Rr = new Float32Array(N), parts = new Map();
      for (let at = 0; at < lead + N;) {
        const n = Math.min(RATE, lead + N - at), got = st.render(n), a = at - lead;
        for (const name of st.tracks) {
          const x = got[name]; if (!x) continue;
          let p = parts.get(name); if (!p) parts.set(name, p = new Float32Array(N));
          for (let i = Math.max(0, -a); i < n; i++) {
            const l = x.l ? x.l[i] : x[i] * Math.SQRT1_2, r2 = x.l ? x.r[i] : l; // the app's graph: a mono voice through a centred panner
            L[a + i] += l; Rr[a + i] += r2; p[a + i] = Math.abs(l) >= Math.abs(r2) ? l : r2;
          }
        }
        at += n;
      }
      // the sample channel of the NES sounds on a host track's notes when the song has no track of its own
      out.facts = songFacts({mix: {L, R: Rr}, voices: [...parts].map(([name, pcm]) => ({name, pcm})), notes, rate: RATE, flat: kind !== "nsf" && kind !== "gbs"});
      return out;
    },
  };
}

export function zipsOf(dir, {only, limit} = {}) {
  let z = readdirSync(dir).filter(f => /\.zip$/i.test(f)).sort();
  if (only) z = z.filter(f => only.includes(f.replace(/\.zip$/i, "")));
  return limit ? z.slice(0, limit) : z;
}
// N songs spread over the album, the first and the last among them; 0 = all
export function spread(n, count) {
  if (!count || count >= n) return Array.from({length: n}, (_, i) => i);
  return [...new Set(Array.from({length: count}, (_, i) => Math.round(i * (n - 1) / Math.max(1, count - 1))))];
}

const keyOf = (kind, bytes, libs, slot, stated) => sha([kind, sha(bytes), libs, slot, stated].join("|"));

export async function runLibrary(dir, {songs = 12, minutes = 6, only = null, console: con = null, out = OUT, log = console.log} = {}) {
  const S = path.join(out, "songs"), A = path.join(out, "albums"), end = Date.now() + minutes * 60000;
  mkdirSync(S, {recursive: true}); mkdirSync(A, {recursive: true});
  const engines = {}, engine = k => engines[k] || (engines[k] = engineOf(k));
  let app = null, measured = 0, left = 0, failed = 0;
  const busy = path.join(out, "running.json"), was = readJson(busy); // a song the last slice died in: named, and not tried a third time
  const tries = was ? (was.tries || 1) : 0;
  for (const z of zipsOf(dir, {only})) {
    const file = path.join(dir, z), st = statSync(file), stamp = st.size + "-" + Math.round(st.mtimeMs);
    const before = [0, 1].map(i => readJson(path.join(A, z.replace(/\.zip$/i, "") + (i ? "+" + i : "") + ".json")));
    if (con && before[0] && before[0].kind && CONSOLE[before[0].kind] !== con && !(before[1] && CONSOLE[before[1].kind] === con)) continue;
    const fresh = a => a && a.stamp === stamp && (a.error ? a.code === engine("nsf") : a.engine === engine(a.kind) && spread(a.rows.length, a.stop ? 1 : songs).every(i => !a.rows[i].pending));
    if (fresh(before[0]) && (!before[0].parts || before[0].parts < 2 || fresh(before[1]))) continue;
    if (Date.now() > end || process.memoryUsage().rss > 3e9) { left++; continue; }
    app = app || await openApp();
    let albums = [], bad = null, skipped = [];
    try { const files = await zipFiles(file); skipped = files.skipped; albums = await app.albumsOf(files); if (!albums.length) bad = "no game music in it"; } catch (err) { bad = String(err && err.message || err); }
    if (bad) { writeJson(path.join(A, z.replace(/\.zip$/i, "") + ".json"), {album: z.replace(/\.zip$/i, ""), stamp, code: engine("nsf"), error: bad, rows: []}); failed++; log("✗ " + z + ": " + bad); continue; }
    for (let i = 0; i < albums.length; i++) {
      const id = z.replace(/\.zip$/i, "") + (i ? "+" + i : ""), rec = {album: id, title: albums[i].label, kind: albums[i].kind, parts: albums.length, stamp, engine: engine(albums[i].kind), rows: []}, afile = path.join(A, id + ".json");
      let o;
      try { o = await app.open(i); } catch (err) { writeJson(afile, {...rec, code: engine("nsf"), error: String(err && err.message || err)}); failed++; log("✗ " + id + ": " + err.message); continue; }
      rec.unread = o.unread.concat(i ? [] : skipped);
      const libs = Object.keys(o.libs).sort().map(k => k + sha(o.libs[k])).join(","), pick = new Set(spread(o.list.length, songs)), t0 = Date.now();
      let n = 0, stopped = false;
      const hashes = new Set();
      let tunes = 0;
      const order = [...o.list.keys()].sort((a, b) => (pick.has(b) ? 1 : 0) - (pick.has(a) ? 1 : 0) || a - b), rows = [];
      for (const j of order) {
        const e = o.list[j], row = o.sess.rows[e.n], key = keyOf(o.kind, row.bytes || o.sess.bytes, libs, row.slot, e.stated), f = path.join(S, key + ".json");
        let res = readJson(f);
        if (res && res.engine !== rec.engine) res = null;
        if (!res && rec.stop) { rows[j] = {...e, key, skipped: true}; continue; }
        if (!res && !pick.has(j)) { rows[j] = {...e, key, pending: true}; continue; }
        if (!res && Date.now() > end) { stopped = true; rows[j] = {...e, key, pending: true}; continue; }
        if (!res) {
          if (was && was.key === key && tries >= 2) res = {error: "the test stopped in this song twice"};
          else {
            writeJson(busy, {key, song: id + " #" + e.n, tries: was && was.key === key ? tries + 1 : 1});
            const t = Date.now();
            try { res = await app.song(o, e); } catch (err) { res = {error: String(err && err.message || err).slice(0, 300)}; }
            res.ms = Date.now() - t;
          }
          res.engine = rec.engine; writeJson(f, res); n++; measured++;
        }
        rows[j] = {...e, key, ...res, engine: undefined};
        if (res.facts && res.facts.notes > 7) { tunes++; hashes.add(res.facts.noteHash); }
        if (tunes >= SAME_STOP && hashes.size === 1) rec.stop = "same";
      }
      rec.rows = rows;
      writeJson(afile, rec);
      if (stopped) left++;
      log(`${id}: ${o.kind}, ${o.list.length} songs, ${n} measured in ${((Date.now() - t0) / 1000).toFixed(1)} s${rec.stop ? ", stopped: every song is the same" : ""}${stopped ? ", more to do" : ""}`);
    }
  }
  rmSync(busy, {force: true});
  return {measured, left, failed};
}

function args(argv) {
  const o = {cmd: argv[0], dir: argv[1]};
  for (let i = 2; i < argv.length; i++) {
    const a = argv[i], nx = () => argv[++i];
    if (a === "--songs") o.songs = +nx(); else if (a === "--minutes") o.minutes = +nx(); else if (a === "--secs") o.secs = +nx();
    else if (a === "--only") o.only = nx().split(","); else if (a === "--console") o.console = nx();
    else if (a === "--out") o.out = path.resolve(nx()); else if (a === "--html") o.html = path.resolve(nx()); else if (a === "--exact") o.exact = path.resolve(nx());
    else throw new Error("unknown argument " + a);
  }
  return o;
}
if (process.argv[1] && path.resolve(process.argv[1]) === SELF) {
  const usage = "usage: library-test.mjs run|report|exact <albums folder> [--songs N] [--minutes M] [--only a,b] [--console snes] [--html file]";
  (async () => { // not awaited: library-report.mjs imports this file, which must have finished loading
    const o = args(process.argv.slice(2));
    if (!o.dir || !["run", "report", "exact"].includes(o.cmd)) { console.error(usage); return 2; }
    if (o.cmd === "run") {
      const r = await runLibrary(o.dir, o);
      console.log(`# ${r.measured} songs measured, ${r.left} albums with more to do`);
      return r.left ? 3 : 0;
    }
    const { report, exact } = await import("./library-report.mjs");
    return (o.cmd === "report" ? report : exact)(o);
  })().then(code => process.exit(code), err => { console.error("library-test: " + (err && err.stack || err)); process.exit(2); });
}
