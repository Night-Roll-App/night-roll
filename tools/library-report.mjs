// tools/library-report.mjs — what tools/library-test.mjs does with its stored results: `exact` (the songs of a console
// that has a reference emulator, against it) and `report` (every threshold, the JSON, the page for a person).
import { readFileSync, writeFileSync, existsSync, mkdirSync, mkdtempSync, readdirSync, renameSync, rmSync, statSync } from "node:fs";
import { tmpdir } from "node:os";
import { createHash } from "node:crypto";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { albumFaults, songFaults, exactFaults, gameFaults, spread, CHECKABLE, LIMITS } from "../src/import/song-check.js";
import { OUT, CONSOLE, engineOf, zipsOf, zipFiles, openApp } from "./library-test.mjs";
import { REFS, matchSong, reasonsOf } from "./import-audit.mjs";

const HERE = path.dirname(fileURLToPath(import.meta.url));
const readJson = f => { try { return JSON.parse(readFileSync(f, "utf8")); } catch { return null; } };
const writeJson = (f, o, gap) => { writeFileSync(f + ".tmp", JSON.stringify(o, null, gap)); renameSync(f + ".tmp", f); };
const albumsOf = out => readdirSync(path.join(out, "albums")).filter(f => f.endsWith(".json")).sort().map(f => readJson(path.join(out, "albums", f))).filter(Boolean);

const gameFile = (out, album) => path.join(out, "exact", "n64-" + album + ".json");
function exactEngine(kind) {
  const h = createHash("sha1").update(engineOf(kind)).update(readFileSync(path.join(HERE, "import-audit.mjs"))).update(readFileSync(REFS[kind].bin()));
  return h.digest("hex").slice(0, 16);
}
export async function exact({dir, songs = 4, minutes = 6, secs = 20, only = null, console: con = null, out = OUT}) {
  const E = path.join(out, "exact"), end = Date.now() + minutes * 60000, names = new Set(zipsOf(dir, {only}).map(z => z.replace(/\.zip$/i, "")));
  mkdirSync(E, {recursive: true});
  const { RUNNERS } = await import("./chip-worker.mjs");
  const engines = {};
  let app = null, done = 0, left = 0, noGame = 0;
  for (const a of albumsOf(out)) {
    if (a.kind === "usf" && !a.error && names.has(a.album.replace(/\+\d+$/, "")) && (!con || con === CONSOLE.usf)) { // N64: every song, against the game's own sound code
      const prog = process.env.NR_USF_PCM, f = gameFile(out, a.album);
      if (!prog) { noGame++; continue; }
      const code = createHash("sha1").update(readFileSync(prog)).digest("hex").slice(0, 16), was = readJson(f), n64Secs = Math.max(secs, 30);
      if (was && was.engine === engineOf("usf") && was.prog === code && was.stamp === a.stamp && was.secs === n64Secs) continue;
      if (Date.now() > end || process.memoryUsage().rss > 3e9) { left++; continue; }
      app = app || await openApp();
      await app.albumsOf(await zipFiles(path.join(dir, a.album.replace(/\+\d+$/, "") + ".zip")));
      const tmp = mkdtempSync(path.join(tmpdir(), "nr-usf-")), t0 = Date.now();
      try {
        const { compareAlbum } = await import("./n64/player-check.mjs");
        const rows = await compareAlbum(app, await app.open(+(a.album.match(/\+(\d+)$/) || [0, 0])[1]), {prog, dir: tmp, secs: n64Secs});
        writeJson(f, {engine: engineOf("usf"), prog: code, stamp: a.stamp, secs: n64Secs, rows}); done += rows.length;
        console.log(`${a.album}: usf, ${rows.length} songs, ${rows.filter(r => r.say === "good").length} good, in ${((Date.now() - t0) / 1000).toFixed(1)} s`);
      } finally { rmSync(tmp, {recursive: true, force: true}); }
      continue;
    }
    const zip = a.album.replace(/\+\d+$/, "");
    if (a.error || !REFS[a.kind] || !names.has(zip) || (con && CONSOLE[a.kind] !== con)) continue;
    if (!existsSync(REFS[a.kind].bin())) throw new Error("reference emulator missing at " + REFS[a.kind].bin() + " — run tools/chip-ref/build.sh");
    const eng = engines[a.kind] || (engines[a.kind] = exactEngine(a.kind));
    // songs, not effects; a pending row is not known to be one
    const tunes = a.rows.filter(r => !r.effect && !r.error && !r.silent && !r.pending && !r.skipped), even = new Set(spread(tunes.length, songs)), pick = tunes.filter((r, i) => even.has(i) || songFaults(r).some(f => CHECKABLE.has(f.id))); // and every song with a fault the comparison can settle
    const file = r => path.join(E, r.key + ".json"), todo = pick.filter(r => { const x = readJson(file(r)); return !x || x.engine !== eng; });
    if (!todo.length) continue;
    if (Date.now() > end || process.memoryUsage().rss > 3e9) { left++; continue; }
    app = app || await openApp();
    await app.albumsOf(await zipFiles(path.join(dir, zip + ".zip")));
    const o = await app.open(+(a.album.match(/\+(\d+)$/) || [0, 0])[1]), t0 = Date.now();
    let n = 0;
    for (const r of todo) {
      if (Date.now() > end) { left++; break; }
      const row = o.sess.rows[r.n], per = !!o.sess.set;
      let res;
      try { res = await matchSong(a.kind, RUNNERS[a.kind], o.sess.M, row.bytes || o.sess.bytes, "." + a.kind, Math.max(3, Math.min(secs, r.secs)), per ? undefined : row.slot); }
      catch (err) { res = {error: String(err && err.message || err).slice(0, 300)}; }
      writeJson(file(r), {...res, engine: eng, secs}); n++; done++;
    }
    console.log(`${a.album}: ${a.kind}, ${n} compared in ${((Date.now() - t0) / 1000).toFixed(1)} s`);
  }
  if (noGame) console.log(`# ${noGame} Nintendo 64 albums not compared: NR_USF_PCM names no program that runs the game's sound code (tools/n64/player-check.mjs); the report does not call them good`);
  console.log(`# ${done} songs compared, ${left} albums with more to do`);
  return left ? 3 : 0;
}

// ---- the report --------------------------------------------------------------
const VOICES = {spc: Array.from({length: 8}, (_, i) => "voice" + i), nsf: ["pulse1", "pulse2", "triangle", "noise", "dpcm"], gbs: ["pulse1", "pulse2", "wave", "noise"]};
const CONSOLE_NAME = {nes: "Nintendo (NES)", "game-boy": "Game Boy", snes: "Super Nintendo", ps1: "PlayStation", ps2: "PlayStation 2", n64: "Nintendo 64", genesis: "Sega Genesis"};
const songsWord = n => n + (n === 1 ? " song" : " songs");
// why an album or a song does not open, in words a listener knows; the rip's own message otherwise stays in the JSON
export function plainError(e) {
  if (/expansion sound chip/.test(e)) return "Its cartridge has an extra sound chip the app cannot play yet";
  if (/library/i.test(e)) return "A file its songs share is missing";
  if (/not supported|cannot read yet|unimplemented|unknown/i.test(e)) return "It stores its music in a way the app cannot read yet";
  if (/no game music|no song/.test(e)) return "There is no music in the file that the app can read";
  if (/stopped in this song/.test(e)) return "Reading it takes so long that the test gave up";
  return "The app cannot find the music in it";
}
const some = (n, t) => n >= t ? "Every song" : n >= 0.9 * t ? "Nearly every song" : n + " of " + t + " songs";
export function sentence(f, t, rec = {}) {
  const n = f.songs, S = some(n, t), one = n === 1 && t > 1, verb = (a, b) => /^(Every|Nearly)/.test(S) || one ? b : a, who = one ? "1 of " + t + " songs" : S;
  switch (f.id) {
    case "no-open": return plainError(f.detail) + ".";
    case "unread": return songsWord(n) + " could not be read and " + (n === 1 ? "is" : "are") + " missing.";
    case "same": return n >= 0.9 * t ? "Every song plays the same tune, whatever its name says." : who + " play one and the same tune.";
    case "same-length": return who + " " + verb("stop", "stops") + " at exactly the same moment.";
    case "no-tune": return "It opens, but its songs are only one or two notes.";
    case "error": return who + " " + verb("do", "does") + " not open. " + (rec.error ? plainError(rec.error) + "." : "");
    case "synth": return who + " " + verb("play", "plays") + " with plain beeps: the app does not find the game's own instruments.";
    case "silent": return who + " " + verb("make", "makes") + " no sound at all.";
    case "gap": return who + " " + verb("go", "goes") + " quiet for a long time in the middle.";
    case "clip": return who + " " + verb("crackle", "crackles") + ": the sound is louder than it can be.";
    case "long": return who + " " + verb("play", "plays") + " much longer than it should.".replace("it should", one || /^(Every|Nearly)/.test(S) ? "it should" : "they should");
    case "short": return who + " " + verb("stop", "stops") + " much too early.";
    case "quiet": return who + " " + verb("are", "is") + " much quieter than the rest of your music.";
    case "loud": return who + " " + verb("are", "is") + " much louder than the rest of your music.";
    case "jump": return who + " suddenly " + verb("get", "gets") + " louder or quieter for no reason in the music.";
    case "mute-voice": return "In " + who.toLowerCase() + " an instrument of the game is not found, and a plain beep plays its notes.";
    case "no-notes": return who + " " + verb("play", "plays") + ", but no notes are shown.";
    case "unwritten": return "In " + who.toLowerCase() + " much of the music shows no notes.";
    case "few-notes": return who + " " + verb("are", "is") + " only one or two notes.";
  }
  return who + ": " + f.id;
}
const WHY = {
  "x-drums-loud": "the drums are too loud", "x-drums": "the drums sound different", "x-pitch": "an instrument plays the wrong pitch", "x-tempo": "the speed is off", "x-voice": "an instrument is missing",
  "x-missing": "notes are missing or end too early", "x-extra": "notes sound where the console is silent", "x-level": "some notes are louder or quieter than they should be"};
export function exactSentence(x) {
  const why = x.why.slice(0, 2).map(w => WHY[w.id]).join(", and ");
  return "Next to a trusted copy of the console, " + (x.low >= x.n ? "every song we compared" : x.low + " of the " + x.n + " songs we compared") + " sounds different: ".replace("sounds", x.low > 1 && x.low < x.n ? "sound" : "sounds") + why + ".";
}

const GAME_WHY = {parts: "parts are missing", "not the same music": "it is not the same music", "runs apart": "the speed is off", "loudness moves differently": "it gets louder and quieter in other places", "other colour of sound": "it sounds duller or brighter", "left and right differ": "left and right are not as they should be"};
// what the comparison with the game's own sound code says of an N64 album: nothing when every song was compared and is right
export function gameSentences(g, tested) {
  const out = [], are = (n, t) => n >= t ? (t === 1 ? "its song" : "every song") : n + " of " + songsWord(t);
  if (g.low) out.push("Next to the game's own sound code, " + are(g.low, g.n) + (g.low > 1 && g.low < g.n ? " sound" : " sounds") + " different: " + g.why.slice(0, 2).map(w => GAME_WHY[w.id] || w.id).join(", and ") + ".");
  if (g.left >= tested && !g.n && !g.none) out.push("Not compared with the game's own sound yet, so nobody knows whether it plays the right music.");
  else if (g.left) out.push(songsWord(g.left) + " not compared with the game's own sound yet.");
  if (g.none) out.push((g.none === 1 ? "1 song" : g.none + " songs") + " cannot be compared: the emulator does not play " + (g.none === 1 ? "it" : "them") + ".");
  return out;
}

// where a fault most likely comes from, for the next jobs: [cause, place in the code]. Suspicions, not findings.
export const SUSPECT = {
  "no-open": "per message, see errors", error: "per message, see errors",
  same: "tools/n64/rare.mjs miniRamSequence / rareSequenceOfSet: the song a mini names is not found, the first one in memory is taken; on the PlayStation tools/psx/capture.mjs psfSong, the same way",
  "same-length": "src/audio/capcore.js captureTrackCore: NO_LOOP_CAP_SEC (no loop found and no length in the file)",
  "no-tune": "tools/psx/capture.mjs psfSong: a stub sequence of the driver is taken for the song",
  synth: "the instrument table of the game is not found: tools/psx/capture.mjs psfSong + vab.mjs, tools/n64/bank.mjs",
  silent: "a slot of the file that holds no song", gap: "the driver stops after the song; src/audio/capcore.js keeps the silent rest (no loop found)",
  clip: "src/audio/loudness.js songGainDb and the renderer's own ceiling", long: "src/audio/capcore.js captureTrackCore: loop not found, or found too late", short: "tools/nsf/notes.mjs trimSustainedTail / the sequence's end",
  quiet: "src/audio/loudness.js songGainDb: LOUD_PEAK_CAP holds a song with one loud hit down", loud: "src/audio/loudness.js songGainDb: LOUD_GAIN_MIN",
  jump: "the console's volume commands in the renderer", "mute-voice": "the console's renderer: the instrument's sample or key range is not found (psx/spu-render.mjs, n64/render.mjs)",
  "no-notes": "the console's note reader", unwritten: "the console's note reader", "few-notes": "a jingle, or a slot of the file that is no song", unread: "the file's reader",
  "x-drums-loud": "tools/gbs/apu-render.mjs noise: the shift register is read once a sample, so a clock faster than the output folds back at full level", "x-drums": "tools/nsf/apu-render.mjs / tools/gbs/apu-render.mjs noise channel",
  "x-pitch": "the processor or its timers (tools/spc/cpu-spc700.mjs, tools/nsf/cpu6502.mjs): the driver plays other notes", "x-tempo": "play rate and timers", "x-voice": "tools/gbs/gbs.mjs, the read of 0xFF26 (NR52): it always says every channel plays, so a driver that asks first never starts the wave channel (tried: with the real answer it does)",
  "x-missing": "the voice's envelope and length counters", "x-extra": "the voice's envelope and length counters", "x-level": "envelope, volume, echo",
};

export function buildReport({dir, out = OUT}) {
  const names = zipsOf(dir).map(z => z.replace(/\.zip$/i, "")), have = albumsOf(out).filter(a => names.includes(a.album.replace(/\+\d+$/, "")));
  const albums = [], causes = new Map(), errors = new Map();
  const cause = (id, album, n) => { const c = causes.get(id) || {id, albums: 0, songs: 0, examples: [], where: SUSPECT[id] || ""}; c.albums++; c.songs += n; c.examples.push([n, album]); causes.set(id, c); };
  for (const a of have) {
    if (VOICES[a.kind]) {
      for (const w of a.rows) if (w.key) w.exact = readJson(path.join(out, "exact", w.key + ".json"));
      const gains = a.rows.map(w => w.exact && w.exact.gainDb).filter(Number.isFinite).sort((x, y) => x - y);
      for (const w of a.rows) if (w.exact) w.exact.usual = gains[gains.length >> 1]; // the album's middle difference of level: a quiet song is held against it (cleared)
    }
    const rec = a.kind === "usf" && !a.error ? readJson(gameFile(out, a.album)) : null, played = rec && rec.engine === engineOf("usf") && rec.stamp === a.stamp ? rec.rows : null;
    if (played) { const l = played.filter(q => q.say === "good").map(q => q.level).sort((p, q) => p - q); a.rows.forEach((w, i) => { if (played[i]) w.game = {...played[i], usual: l[l.length >> 1]}; }); }
    const r = albumFaults(a, a.rows), x = VOICES[a.kind] ? exactFaults(a.rows.map(w => w.exact).filter(Boolean), VOICES[a.kind]) : null;
    const errs = a.rows.filter(w => w.error).map(w => w.error);
    if (a.error) errs.push(a.error);
    for (const e of new Set(errs.map(e => e.replace(/\d+/g, "N").replace(/"[^"]*"/g, "\"…\"").slice(0, 140)))) { const k = (CONSOLE[a.kind] || "?") + ": " + e, v = errors.get(k) || {albums: 0, examples: []}; v.albums++; v.examples.push(a.album); errors.set(k, v); }
    const said = r.faults.map(f => sentence(f, r.tested, {error: errs[0]}));
    let verdict = r.verdict;
    if (x && x.bad) { said.push(exactSentence(x)); verdict = "bad"; for (const w of x.why) cause(w.id, a.album, w.songs); } else if (x && x.low) { said.push(exactSentence(x)); if (verdict === "good") verdict = "some"; for (const w of x.why) cause(w.id, a.album, w.songs); }
    let game = null;
    if (a.kind === "usf" && !a.error) { // good only when every song was held against the game's own sound
      game = gameFaults(played, a.rows.filter(w => !w.error && !w.silent).length);
      said.push(...gameSentences(game, a.rows.length));
      for (const w of game.why) cause("game: " + w.id, a.album, w.songs);
      if (game.bad) verdict = "bad"; else if (game.low && verdict === "good") verdict = "some"; else if (verdict === "good" && (game.none || game.left)) verdict = "unchecked";
    }
    for (const f of r.faults) cause(f.id, a.album, f.songs);
    albums.push({album: a.album, title: a.title || a.album, console: CONSOLE[a.kind] || (/expansion/.test(a.error || "") ? "nes" : null), verdict, songs: a.rows.length, tested: r.tested, wrong: r.wrong,
      weight: a.error ? 2 : Math.max((r.weight || 0) / Math.max(1, r.tested), x && x.bad ? 0.5 * x.low / x.n : 0, game && game.bad ? game.low / game.n : 0), faults: r.faults, exact: x, game, says: said,
      bad: a.rows.map((w, i) => ({n: w.n, title: w.title, faults: r.songs[i]})).filter(w => w.faults.length)});
  }
  const got = new Set(have.map(a => a.album.replace(/\+\d+$/, "")));
  for (const c of causes.values()) c.examples = c.examples.sort((p, q) => q[0] - p[0]).slice(0, 3).map(e => e[1]);
  albums.sort((p, q) => q.weight - p.weight || q.wrong - p.wrong || p.title.localeCompare(q.title));
  const n = v => albums.filter(a => a.verdict === v).length;
  return {when: new Date().toISOString(), limits: LIMITS, zips: names.length, untested: names.filter(z => !got.has(z)), albums: albums.length, good: n("good"), some: n("some"), bad: n("bad"), unchecked: n("unchecked"),
    songs: albums.reduce((s, a) => s + a.songs, 0), tested: albums.reduce((s, a) => s + a.tested, 0), compared: albums.reduce((s, a) => s + (a.exact ? a.exact.n : a.game ? a.game.n : 0), 0),
    causes: [...causes.values()].sort((p, q) => q.albums - p.albums), errors: Object.fromEntries([...errors].sort((p, q) => q[1].albums - p[1].albums).map(([k, v]) => [k, {albums: v.albums, examples: v.examples.slice(0, 3)}])), list: albums};
}

const esc = s => String(s).replace(/[&<>"]/g, c => ({"&": "&amp;", "<": "&lt;", ">": "&gt;", "\"": "&quot;"})[c]);
export function reportHtml(r) {
  const bad = r.list.filter(a => a.verdict === "bad"), some_ = r.list.filter(a => a.verdict === "some"), cons = [...new Set(r.list.map(a => a.console))].filter(Boolean);
  const card = (a, k) => `<li><h3>${esc(a.title)}</h3><p class="c">${esc(CONSOLE_NAME[a.console] || "")}</p><p>${esc(a.says.slice(0, k).join(" "))}</p></li>`;
  const lines = cons.map(c => { const l = r.list.filter(a => a.console === c), b = l.filter(a => a.verdict === "bad").length, s = l.filter(a => a.verdict === "some").length; const u = l.filter(a => a.verdict === "unchecked").length; return {c, l: l.length, b, s, u, g: l.length - b - s - u}; }).sort((p, q) => q.l - p.l);
  const row = x => `<li><b>${esc(CONSOLE_NAME[x.c])}</b><span class="bar" aria-hidden="true"><i class="g" style="flex:${x.g}"></i><i class="s" style="flex:${x.s}"></i><i class="b" style="flex:${x.b}"></i></span><span>${x.l} albums: ${x.g} good, ${x.s} with a few wrong songs, ${x.b} bad${x.u ? ", " + x.u + " not compared" : ""}</span></li>`;
  const day = new Date(r.when).toLocaleDateString("en-US", {month: "long", day: "numeric", year: "numeric"});
  const no = ["Whether PlayStation and PlayStation 2 songs sound exactly like the real console. The test finds songs that are broken, silent or mixed up there, not an instrument that is slightly wrong.",
    r.tested < r.songs ? `${(r.songs - r.tested).toLocaleString("en-US")} of ${r.songs.toLocaleString("en-US")} songs. ${r.tested.toLocaleString("en-US")} were tested, spread over every album, and each up to its first one or two minutes.` : "What comes after the first two minutes of a song (one minute on the Super Nintendo).",
    "How sure a missing note is on the Nintendo (NES): there the copy we compare with is a good one, not a perfect one.",
    "Whether a song has the right name.", "What the phone adds: its speaker, headphones and the volume while you skip between songs."];
  const un = r.list.filter(a => a.verdict === "unchecked");
  if (un.length) no.unshift(...un.map(a => a.title + ": " + a.says.join(" ")));
  if (r.untested.length) no.unshift(r.untested.length + " albums, not reached yet: " + r.untested.join(", ") + ".");
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Your library, tested</title><style>
:root{color-scheme:light dark;--bg:#f6f5f1;--card:#fff;--ink:#1c1c1e;--dim:#5e5e63;--line:#dddbd3;--g:#3f8f5b;--s:#d99a1c;--b:#c8402f}
@media(prefers-color-scheme:dark){:root{--bg:#141416;--card:#1f1f22;--ink:#f2f1ee;--dim:#a6a5aa;--line:#36363b;--g:#58b579;--s:#e6b04a;--b:#ec6a58}}
*{box-sizing:border-box}body{margin:0;background:var(--bg);color:var(--ink);font:17px/1.45 -apple-system,system-ui,sans-serif;overflow-wrap:anywhere}
main{max-width:680px;margin:0 auto;padding:24px 16px 64px}h1{font-size:28px;line-height:1.15;margin:0 0 4px}h2{font-size:21px;margin:36px 0 10px}h3{font-size:17px;margin:0}
.c,.d{color:var(--dim);font-size:15px;margin:0}.n{display:grid;grid-template-columns:repeat(3,1fr);gap:8px;margin:20px 0 0}.n div{background:var(--card);border:1px solid var(--line);border-radius:12px;padding:12px}
.n b{display:block;font-size:32px;line-height:1.1;font-variant-numeric:tabular-nums}.n .g b{color:var(--g)}.n .s b{color:var(--s)}.n .b b{color:var(--b)}.n span{font-size:15px;color:var(--dim)}
ul{list-style:none;margin:0;padding:0}ul.l li{background:var(--card);border:1px solid var(--line);border-radius:12px;padding:12px 14px;margin:0 0 8px}ul.l p{margin:4px 0 0}ul.l .c{margin:0}
ul.k li{padding:10px 0;border-bottom:1px solid var(--line)}ul.k span{display:block;font-size:15px;color:var(--dim)}ul.k .bar{display:flex;gap:2px;height:8px;margin:6px 0}.bar i{border-radius:4px}.bar .g{background:var(--g)}.bar .s{background:var(--s)}.bar .b{background:var(--b)}
ul.t li{padding:6px 0 6px 18px;position:relative}ul.t li:before{content:"";position:absolute;left:2px;top:15px;width:6px;height:6px;border-radius:3px;background:var(--dim)}summary{font-size:17px;font-weight:600;padding:12px 0;min-height:44px}
</style></head><body><main>
<h1>Your library, tested</h1><p class="d">${esc(day)}. ${r.zips} files, ${r.tested.toLocaleString("en-US")} songs played through the app's own player and measured, without a sound.</p>
<div class="n"><div class="g"><b>${r.good}</b><span>good albums</span></div><div class="s"><b>${r.some}</b><span>a few wrong songs</span></div><div class="b"><b>${r.bad}</b><span>bad albums</span></div></div>${r.unchecked ? `<p class="d">${r.unchecked} more could not be called good: not every song was compared with the game. They are under Not tested.</p>` : ""}
<h2>By console</h2><ul class="k">${lines.map(row).join("")}</ul>
<h2>The bad albums, worst first</h2><ul class="l">${bad.map(a => card(a, 2)).join("") || "<li>None.</li>"}</ul>
<h2>Good, with a few wrong songs</h2><details><summary>Show all ${some_.length}</summary><ul class="l">${some_.map(a => card(a, 1)).join("")}</ul></details>
<h2>Not tested</h2><ul class="t">${no.map(x => "<li>" + esc(x) + "</li>").join("")}</ul>
</main></body></html>
`;
}

export async function report(o) {
  const out = o.out || OUT, r = buildReport({dir: o.dir, out});
  writeJson(path.join(out, "report.json"), r, 1);
  if (o.html) { mkdirSync(path.dirname(o.html), {recursive: true}); writeFileSync(o.html, reportHtml(r)); }
  console.log(`${r.albums} albums: ${r.good} good, ${r.some} with a few wrong songs, ${r.bad} bad${r.unchecked ? ", " + r.unchecked + " not compared, so not called good" : ""} (${r.tested} of ${r.songs} songs tested, ${r.compared} compared)`);
  for (const c of r.causes) console.log(`  ${c.id}: ${c.albums} albums, ${c.songs} songs`);
  if (r.untested.length) console.log("  not reached: " + r.untested.length);
  console.log("report: " + path.join(out, "report.json") + (o.html ? "\npage: " + o.html : ""));
  return 0;
}
