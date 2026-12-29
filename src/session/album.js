import { S } from "../state.js";
import { albumEffectiveOrder } from "../model/album-order.js";
import { ALBUM_PASSES } from "../audio/transport.js";
import { albumStrip } from "../audio/transport.js";
import { reflectSongURL } from "./song.js";
import { playSec } from "../audio/transport.js";
import { openMaster } from "../audio/engine.js";
import { chipActive } from "../audio/chip.js";
import { songHasAudio } from "../model/song.js";
import { stop } from "../audio/transport.js";
import { play } from "../audio/transport.js";
import { setInfoImpl as setInfo } from "../ui/chrome.js";
import { albumPrevIdx } from "../audio/transport.js";
import { albumNextIdx } from "../audio/transport.js";
import { rememberLastSong } from "../platform/base.js";
import { updateSongBtnImpl as updateSongBtn } from "../ui/chrome.js";
import { loadSong, SONG_NOT_LOADED } from "./song.js";
import { PLAYER } from "../edition.js";
import { ALBUM_MAX_FAILS } from "../audio/transport.js";
import { updateChipBtnImpl as updateChipBtn } from "../ui/chrome.js";
import { chip } from "../audio/chip.js";
import { impReadFirst } from "../import/read-again.js";
import { audioReady } from "../audio/clips.js";
import { playGateWait } from "../audio/transport.js";

export const ALBUM_WAIT_MS = 15000;
export function albumPos(path) { // which album holds this song, and where
  for (const [album, list] of Object.entries(S.CATALOG)) {
    const idx = list.findIndex(([, p]) => p === path);
    if (idx >= 0) return {album, list, idx};
  }
  return null;
}
export function armAlbumLink(album, path) { // ?album= at boot: arm the run WITHOUT playing (no autoplay
  // without a tap) — an unknown album, or a song not actually in its list, is a
  // silent no-op (the song still opens). play() reads albumRun however it got
  // set, so the first ▶ counts passes and advances exactly like albumStart's.
  if (!album || !S.CATALOG[album]) return;
  const list = albumEffectiveOrder(album); // the shown order (game or A–Z) — WYSIWYG
  const idx = list.findIndex(([, p]) => p === path);
  if (idx < 0) return;
  S.albumRun = {album, list, idx, passes: ALBUM_PASSES, gen: 0};
  albumStrip();
}
export function albumClear() { // the run is over; whatever is playing keeps playing
  if (!S.albumRun) return;
  S.albumRun = null; S.albumEndAbs = null;
  try { localStorage.removeItem("ff1roll-lastalbum"); } catch (err) { /* private mode */ }
  albumStrip();
  reflectSongURL(S.currentPath); // the link drops the album param — just this song again
}
export function albumLeave() { // ✕: keep this song, drop its ending
  if (!S.albumRun) return;
  const at = S.playing ? playSec() : null;
  albumClear();
  if (at === null) return;
  if (S.albumFading) { S.albumFading = false; openMaster(); }
  if (chipActive() || songHasAudio()) { stop(); play(at, {noCountIn: true}); } // the chip source (and any clip) has a stop() scheduled it can't unschedule: restart in place
  setInfo("left the album — this song loops on its own now");
}
export async function albumStart(album, idx) {
  const list = S.CATALOG[album] && albumEffectiveOrder(album); // the shown order (game or A–Z) — WYSIWYG
  if (!list || !list[idx]) return;
  S.albumRun = {album, list, idx, passes: ALBUM_PASSES, gen: 0};
  albumStrip();
  await albumPlayIdx(idx);
}
export function albumNext() { if (S.albumRun) albumPlayIdx(S.albumRun.idx + 1); }
export function albumPrev() { if (S.albumRun) albumPlayIdx(albumPrevIdx(S.albumRun.idx, S.albumRun.list.length)); }
export async function albumPlayIdx(idx) {
  const run = S.albumRun;
  if (!run) return;
  const mine = run.opening = run.gen + 1; // between two songs of a list nothing sounds, yet the list is playing (player.js playerSongState)
  try { return await albumOpenIdx(run, idx); } finally { if (run.opening === mine) run.opening = 0; }
}
async function albumOpenIdx(run, idx) {
  idx = albumNextIdx(idx, run.list.length); // past either end: wrap
  run.idx = idx;
  const gen = ++run.gen; // any later start/skip supersedes this one
  const [title, path] = run.list[idx];
  S.currentPath = path;
  rememberLastSong(path);
  reflectSongURL(path);
  updateSongBtn();
  albumStrip();
  const stale = () => S.albumRun !== run || run.gen !== gen;
  // loadSong SAYS a failed open and answers false (it does not throw): read on as a success, the song before stayed
  // open and play(0) below started it under the new song's name (Josh, Retro, 2026-12-03: "it's still playing Für Elise")
  let go = PLAYER ? impReadFirst(path, stale) : true; // a song an older reader read wrong is read again before it sounds (import/read-again.js)
  if (go !== true) go = await go; // no await for nothing: loadSong stops the last song in the tap's own task, before the bar is drawn (player.js playerQueueStart)
  if (stale()) return;
  let fail = null;
  try { if ((await loadSong(path)) === false) fail = new Error(String(S.infoFull || "").replace(/^couldn't open .*? — /, "") || "it did not open"); }
  catch (err) { fail = err; }
  if (fail) {
    // a failed load skips, but only so far: when every load fails (offline, a
    // rate-limited fetch) the skips cascaded through the whole album in a
    // second with nothing playing (Josh, 2026-09-28, Chrono Trigger)
    run.failures = (run.failures || 0) + 1;
    if (PLAYER) { run.broken = true; S.rating.failed++; }
    (run.skipped = run.skipped || []).push(title);
    if (PLAYER && String(fail.message).includes(SONG_NOT_LOADED)) run.lost = true;
    if (stale()) return;
    const last = run.failures >= ALBUM_MAX_FAILS || run.failures >= run.list.length; // a short list: once round, never the song before again by another name
    if (last) {
      albumClear();
      // nothing opened: the name on screen goes back to the song that IS open, so ▶ plays what it says
      if (S.songKey && S.currentPath !== S.songKey) { S.currentPath = S.songKey; rememberLastSong(S.songKey); reflectSongURL(S.songKey); updateSongBtn(); }
      if (PLAYER) setInfo(run.failures > 1 ? "Stopped. " + skippedSay(run.skipped, "can't be played", run.lost) : skippedSay([title], "can't be played", run.lost));
      else setInfo(run.failures > 1 ? "⚠ album stopped: " + run.failures + " songs in a row wouldn't load — last: " + title + ": " + fail.message : "couldn't open " + title + " — " + fail.message);
      return;
    }
    setInfo(PLAYER ? skippedSay(run.skipped, "skipped", run.lost) : "couldn't load " + title + " — skipping: " + fail.message);
    return albumPlayIdx(idx + 1);
  }
  if (stale() || !go) return; // !go: ▶ was tapped again while it was read; the song is open, and stays quiet
  run.failures = 0;
  const skipped = PLAYER && run.skipped, lost = run.lost; run.skipped = null; run.lost = false; // said again once the next song plays: opening it wrote over the line
  if (S.song && S.song.notesReady) await S.song.notesReady; // the loop: directive must be in before play() reads it
  if (stale()) return;
  await updateChipBtn(); // kicks the console render when there is one
  // ONE budget for every wait below, play()'s own included: three caps in a row (15 s render + 15 s gate + play()'s
  // 25 s) left up to a minute of silence between songs while a slow render ran (Josh, iPhone, 2026-11-29, FF6). Past
  // it the song starts on synthesized voices and the console takes over in place when its render lands.
  const deadline = Date.now() + ALBUM_WAIT_MS, left = () => Math.max(0, deadline - Date.now());
  if (chip.rendering === S.songKey && chip.renderPromise) { // worth the wait: the chip is the real sound
    setInfo("rendering the console's voice for " + title + "…");
    const said = S.statusSeq;
    await Promise.race([chip.renderPromise, new Promise(r => setTimeout(r, left()))]);
    if (stale()) return;
    if (S.statusSeq === said) setInfo(""); // done waiting: the line must not sit there through the song (Josh, Terminal #313); a newer line stays
  }
  if (songHasAudio()) { // same wait for a take's decode, or its first pass plays silent
    await Promise.race([audioReady(), new Promise(r => setTimeout(r, left()))]);
    if (stale()) return;
  }
  await playGateWait(left()); // instruments too: the same gate ▶ shows
  if (stale()) return;
  await play(0, {noCountIn: true, renderWaitMs: left()});
  if (skipped && !stale()) setInfo(skippedSay(skipped, "skipped", lost));
}
// "“A” and “B” skipped. Their files are damaged or incomplete." (the Retro Player's list, playing past songs that won't open)
export function skippedSay(titles, what, lost) { // lost: one of them was never fetched, so nothing is said about the files
  const q = titles.map(t => "“" + t + "”"), one = q.length === 1;
  return (one ? q[0] : q.slice(0, -1).join(", ") + " and " + q[q.length - 1]) + " " + what + ". " + (lost ? (one ? "It" : "They") + " couldn't be loaded." : (one ? "Its file is" : "Their files are") + " damaged or incomplete.");
}
export const RUN_HEARD_MIN = 3; // songs heard through before a list's end is a good moment: a tap on the last song is not an album
export function albumHeard(run) { // a song of the run was heard to its end; at the last one the list has played out (player/rating.js)
  run.heard = (run.heard || 0) + 1;
  if (run.idx + 1 < run.list.length) return;
  if (run.heard >= RUN_HEARD_MIN && !run.broken) S.rating.ended++;
  run.heard = 0; run.broken = false; // repeat all: the next time round counts for itself
}
export function albumAdvanceImpl() { // from the scheduler timer, once the pass count is spent; idempotent
  const run = S.albumRun;
  if (!run || run.advancing) return;
  run.advancing = true;
  stop();
  run.advancing = false;
  if (S.albumRun !== run) return;
  // the Retro Player's repeat switch (S.player.repeat): "one" replays this song, "off" ends the queue at its last song; "all" (and the DAW) wraps
  const rep = S.player && S.player.repeat;
  if (rep === "one") return albumPlayIdx(run.idx);
  if (PLAYER) albumHeard(run);
  if (rep === "off" && run.idx + 1 >= run.list.length) { albumClear(); setInfo("that was the last song up next"); return; }
  albumPlayIdx(run.idx + 1);
}

export function initAlbum1() {
  document.getElementById("albumprev").addEventListener("click", albumPrev);
  document.getElementById("albumnext").addEventListener("click", albumNext);
  document.getElementById("albumleave").addEventListener("click", albumLeave);
}
