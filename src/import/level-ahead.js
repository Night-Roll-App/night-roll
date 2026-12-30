// src/import/level-ahead.js (the Retro Player) — the songs that play next are measured before they play (to-do #3824), so
// each begins at its own level. A song was measured only while it played: the first time it began too soft and crept up
// for half a minute (audio/levels.js has the rules of the level, and the album's level a song begins at meanwhile).
//
//  Order: the next songs of what is playing, the album whose page is open, the rest of the album that is playing. The
//  numbers are kept with the album (levels.js loudAlbumPut) and by the song's file, so each song is measured once.
//  Only from the files this device keeps: nothing is fetched. In a worker of its own that holds a second of sound at a
//  time and rests as long as it works. It never works while a song is made ready to play, while the open song is not yet
//  rendered or measured, during an import or its test: the worker is ended at once and that song is measured later.
//  It takes turns with the songs that are read again (read-again.js): never both at once, and what he waits for
//  first. A song that is still to be read again is measured after that, for it will sound different.
import { S } from "../state.js";
import { PLAYER } from "../edition.js";
import { idbNsfGet } from "../platform/storage.js";
import { songLS } from "../platform/songstore.js";
import { folderOf } from "../model/catalog.js";
import { draftIsEffect, draftOrderOf } from "../model/album-order.js";
import { jobsFind, yieldTask } from "../model/jobs.js";
import { draftKeys } from "../model/versions.js";
import { isCaptureKey } from "../model/provenance.js";
import { impRunning } from "./capture.js";
import { impReadDue } from "./read-again.js";
import { logDebugImpl as logDebug } from "../ui/chrome.js";
import { CHIPS, chip, chipBuster, chipKept, chipRenderBudget, chipWorkerAvailable } from "../audio/chip.js";
import { loudAlbumHas, loudAlbumPut, loudCacheGet, loudCachePut } from "../audio/levels.js";
import { loudFileHash } from "../audio/loudness.js";
import { volumeEvent } from "../audio/volume-log.js";
import { play } from "../audio/transport.js";

export const AHEAD_SONGS = 3; // of what is playing, before the open page's album: a list may hold many games
export const AHEAD_REST = 1, AHEAD_REST_LONG = 3; // rests this many times as long as it worked; longer where the processor is shared with a song that streams, or the app is in the background, or nothing plays
const AHEAD_LOOK_MS = 10000; // nothing was left to measure: looked at again this much later, or when he opens or plays something else

export function levelAheadWant(dir) { if (PLAYER) S.levelAhead.dir = dir || ""; } // the album he opened
const aheadBase = k => k.slice(k.lastIndexOf("/") + 1).replace(/\.mid$/i, "");
// the processor is somebody else's now
function aheadHeld() {
  const st = chip.stream;
  return !!(play.waiting || chip.rendering || (chip.resolving && chip.resolving.key === S.songKey) || impRunning() || jobsFind("capture", null, true) || S.impCheck.run || S.exporting || S.recording
    || (st && st.key === S.songKey && ((st.fill && !st.filled) || !chip.loud)));
}
const aheadReading = () => { const r = S.readAgain; return !!(r.song || (r.run && r.aimed)); };
// an album's imported songs in its order, looked up once per look: a library holds thousands of songs
function aheadSongs(dir) {
  const a = S.levelAhead;
  if (Date.now() - a.songsAt > AHEAD_LOOK_MS) { a.songs = new Map(); a.songsAt = Date.now(); }
  if (!a.songs.has(dir)) a.songs.set(dir, draftKeys().filter(p => folderOf(p) === dir && isCaptureKey(p) && !draftIsEffect(p)).map(p => [draftOrderOf(p) || 1e9, p]).sort((x, y) => x[0] - y[0] || (x[1] < y[1] ? -1 : 1)).map(x => x[1]));
  return a.songs.get(dir);
}
// the next song to measure, null: none
function aheadNext() {
  const a = S.levelAhead, run = S.albumRun, list = run && run.list || [], sig = [a.dir, S.currentPath, run ? run.idx + "/" + list.length : ""].join("|");
  if (a.idle && a.idle.sig === sig && Date.now() - a.idle.at < AHEAD_LOOK_MS) return null;
  const want = k => !!k && k !== S.songKey && !a.tried.has(k) && !loudAlbumHas(k) && !impReadDue(k);
  const next = []; for (let i = 1; i <= Math.min(AHEAD_SONGS, list.length - 1); i++) next.push(list[(run.idx + i) % list.length][1]);
  let k = next.find(p => want(p) && isCaptureKey(p));
  const few = d => S.playing ? aheadSongs(d) : aheadSongs(d).slice(0, AHEAD_SONGS); // nothing plays: a game that is only looked at gets its first songs, not an hour of work (to-do #3849)
  for (const dir of [a.dir, S.currentPath && folderOf(S.currentPath)]) k = k || (dir && few(dir).find(want));
  a.idle = k ? null : {sig, at: Date.now()};
  return k || null;
}
// from the player's tick, twice a second
export function levelAheadTick() {
  const a = S.levelAhead;
  if (!PLAYER || a.run || !chipWorkerAvailable() || !songLS.ready()) return;
  a.due = !aheadHeld() && !!aheadNext();
  if (a.due && !aheadReading()) a.run = aheadRun().catch(err => logDebug("levels ahead: " + (err && err.message || err))).finally(() => { a.run = null; });
}
async function aheadRun() {
  const a = S.levelAhead;
  let dir = null, rec = null, hash = null; // the album in hand
  for (;;) {
    await yieldTask();
    const k = aheadHeld() || aheadReading() ? null : aheadNext();
    if (!k) return;
    if (folderOf(k) !== dir) { dir = folderOf(k); hash = null; rec = await idbNsfGet(dir.split("/").pop()); }
    const src = chipKept(rec, aheadBase(k)), c = src && CHIPS[src.chip];
    if (!c) { a.tried.add(k); continue; } // no file kept
    const own = src.bytes !== rec.bytes, of = {key: k, kind: src.chip};
    const cacheKey = (own ? loudFileHash(src.bytes) : hash = hash || loudFileHash(src.bytes)) + ":" + src.n; // as chip.js chipLoudPending
    const known = loudCacheGet(cacheKey, c.fill === true); // it has played before
    if (known) { if (!loudAlbumPut(of, cacheKey, known)) a.tried.add(k); continue; }
    a.song = k;
    const m = await aheadMeasure(k, src, c).finally(() => { a.song = null; });
    if (!m) return; // stopped: the tick starts again
    if (!Number.isFinite(m.lufs)) { a.tried.add(k); logDebug("levels ahead: " + k + " could not be measured (" + (m.error || "no sound") + ")"); continue; }
    loudCachePut(cacheKey, m, of);
    if (!loudAlbumHas(k)) a.tried.add(k); // no room to keep it
    volumeEvent("ahead " + k.split("/").slice(-2).join("/").replace(/\.mid$/, "") + ", song " + m.lufs + " LUFS peak " + m.peak + " (" + (m.ms / 1000).toFixed(1) + " s)");
  }
}
// → {lufs, peak, ms} | {error} | null: stopped, for the processor is needed
function aheadMeasure(k, src, c) {
  return new Promise(resolve => {
    let w;
    try { w = new Worker(new URL("tools/chip-worker.mjs" + chipBuster(), S.APP_BASE).href, {type: "module"}); } catch (err) { return resolve({error: String(err && err.message || err)}); }
    const end = out => { clearInterval(watch); try { w.terminate(); } catch (err) { /* gone */ } resolve(out); };
    const watch = setInterval(() => { if (aheadHeld()) end(null); }, 100);
    w.onmessage = e => { const m = e.data || {}; if (m.level) end(m.level); };
    w.onerror = err => end({error: err && err.message || "worker error"});
    const libs = {}; for (const [name, b] of Object.entries(src.libs)) libs[name] = b instanceof Uint8Array ? b : new Uint8Array(b);
    const bytes = src.bytes instanceof Uint8Array ? src.bytes : new Uint8Array(src.bytes), rest = chip.stream || !S.playing || (typeof document !== "undefined" && document.hidden) ? AHEAD_REST_LONG : AHEAD_REST;
    // copied, not handed over: the record keeps its own. The length, the rate and the budget are those it will play with
    w.postMessage({level: {id: k, kind: src.chip, files: c.files, shared: c.shared || [], own: c.own || [], v: chipBuster(), bytes, libs, n: src.n, secs: Math.ceil(src.secs + 1), rate: c.renderRate || (S.audio ? S.audio.sampleRate : 44100), budget: chipRenderBudget(), rest}});
  });
}
