// src/import/read-again.js (the Retro Player) — songs an older reader read wrong are read again from the files the device
// kept, by themselves, once.
//
//  Order (#3827): the song he waits for, the next song of what is playing, the rest of the album he opened or plays,
//  then albums whose songs are all one tune, then the other N64 albums, then the rest. It goes from song to song, so a
//  tap is answered after the song in hand; another album's song in hand is dropped and read later.
//  A song that is due waits before it sounds (impReadFirst): the player renders its sound with today's reader, and that
//  sound has other parts than the old notes, so its parts found no track, and the old notes played on plain synth voices
//  (his iPhone, 2026-12-29: "way off", two songs the same). Cannot be read: it plays as it was, and nothing is claimed.
//  In the app only what somebody asks for is read: the song they tap, the one after it, the game they open (`asked`). It
//  read the whole library by itself at the start, and a phone with hundreds of songs due ran hot and hardly charged
//  (to-do #3849). A song nobody plays loses nothing by waiting, for it is read before it sounds. The game that is open rests
//  as long as it worked after each song nobody waits for.
//  It rests while an import runs and while a song is being made ready to play, never because music plays; what is read
//  is marked song by song (readRev), so the next start goes on from there.
import { S } from "../state.js";
import { PLAYER } from "../edition.js";
import { CONSOLE_OF, draftStoreKey, idbNsfGet, idbNsfPut } from "../platform/storage.js";
import { songLS } from "../platform/songstore.js";
import { folderOf } from "../model/catalog.js";
import { draftOrderOf, effectOf, effectStub } from "../model/album-order.js";
import { draftRead, draftWriteMarked } from "../model/versions.js";
import { jobsFind, yieldTask } from "../model/jobs.js";
import { CAPTURE_LOOP } from "../model/rollnotes.js";
import { parseMidi } from "../midi/parse.js";
import { CHIPS, chip, chipModules } from "../audio/chip.js";
import { CAP_MOST_SEC, psfInflater, taggedSecs } from "../audio/capcore.js";
import { loudAlbumDrop, loudCacheSlot, loudCacheSlotOld } from "../audio/levels.js";
import { loudFileHash } from "../audio/loudness.js";
import { play, stop } from "../audio/transport.js";
import { openDraftDoc } from "../session/song.js";
import { setInfoImpl as setInfo, logDebugImpl as logDebug, updateChipBtnImpl as updateChipBtn } from "../ui/chrome.js";
import { capWorkerCapture, capWorkerStop } from "./capwork.js";
import { NOTES_REV, captureChipTrack, impDraftTracks, impEffectsBackfill, impRunning, importDraftKeys } from "./capture.js";
import { impCheckStale } from "./import-check.js";

// N64 songs read again after the reader learned their game's song table (#3675): Mario Party 2 and 3 came in as one song
// over and over — the one left in the rip's memory. A stub without this readRev has not been looked at since; the
// reader itself says whether a set needs it (sequenceOfSet's res.readRev: the revision that first read that kind of
// table), so no game is named here and every other N64 album is only marked. From the chip files kept for chip audio,
// one song a turn, never beside an import. A song read again gets its new notes, tempo, length and loop note, its
// measured loudness is forgotten and its effect verdict asked again; its key, title, place, composer, his own marks,
// annotations and lists stay. The stub is written last, so a song cut short is read again. → how many songs changed.
// PlayStation songs the same way since #3698 (beeps for instruments, one tune for a whole album): there the reader
// answers for each song (psfSong's readRev), one album can hold both kinds.
// Game Boy songs too (#3699): the reader told every driver that all channels play, so some never started an instrument,
// and played one speed whatever the driver set. gbsReadsAgain runs the song and says whether it heard anything else;
// the others are only marked. Every Game Boy song's measured loudness is forgotten: the drums sound different. NES songs
// (#3707) the same way: a driver that asks $4015 for its samples was told there are none, and cut them itself.
// Nintendo 64, revision 2 (#3837): every game that plays with the SDK's own sound code sounds different now (the volume
// law, the effect), some at another speed or with parts that were missing. A song is read again only when the reader's
// answer is higher than the revision it was read at; the games with Nintendo's own driver answer 0 and are only marked.
// Revision 3 (#3863): the same for a game whose effect has a line for each side; the others answer 2 and are only marked.
// PlayStation, revision 2 (#3700): a rip that keeps one sample set twice, one copy half overwritten, lost instruments; a
// channel with notes before its first program played program 0, not its own number; a bank past the program's stated size.
// PlayStation 2 (#3700, its first revision): every game with Square's driver lost its held notes (the loop point of a
// sample stands in the bank's table, not in the sample), and a rip can name the wrong bank of its set.
// PlayStation revision 3 and PlayStation 2 revision 2 (#3907): the notes of a smooth low sample stood octaves too high in
// the roll, and those of a sample with a rate of its own (PlayStation 2) up to two; the sound was right. Only the songs
// with such a note are read again.
// Super Nintendo (revision 1, #4103): a sample whose loop holds a broken number of its cycles stood octaves too low, partly
// under the roll. Only the songs with such a note are read again; their sound is the same, so its measured loudness stays.
// Revision 2 (#4298): a song its file says is longer than five minutes was cut there. Only those are read again.
export const IMP_READ_REV = 1, IMP_N64_REV = 3, IMP_PSX_REV = 3, IMP_PS2_REV = 2, IMP_SPC_REV = 2;
export const readRevOfChip = c => c === "spc" ? IMP_SPC_REV : c === "usf" ? IMP_N64_REV : c === "psf" ? IMP_PSX_REV : c === "psf2" ? IMP_PS2_REV : IMP_READ_REV;
const impReadOnce = async (sess, bytes, parsed, slot, secs, stated, abort) => {
  const w = await capWorkerCapture(sess, {bytes, fileName: "", slot, secs, stated}, () => {}, abort);
  return w ? w.cap : captureChipTrack(sess.chip, sess.M, parsed, slot, secs, null, stated);
};
// one song of a one-file album for impReaderBackfill: "same" when the reader hears what it always did, else its new
// capture. The length its file stated is not kept: a song that did not loop ends where it ended, one that did finds its
// loop again.
async function impReadSlotAgain(sess, tr, key, abort) {
  const M = sess.M, bytes = tr.bytes || sess.bytes, parsed = CHIPS[sess.chip].parse(M)(bytes), was = Math.max(1, tr.secs || 75);
  const again = await M[sess.chip === "gbs" ? "gbsReadsAgain" : "nsfReadsAgain"](parsed, tr.n, Math.min(300, was), abort);
  if (again === null) throw new Error("stopped");
  if (!again) return "same";
  const read = (secs, stated) => impReadOnce(sess, bytes, parsed, tr.n, secs, stated, abort);
  const secs = Math.max(12, Math.min(300, Math.ceil(was * 2.5 + 4))), looped = /"loop: \d/.test(songLS.getItem("ff1roll-notes-" + key) || "");
  const cap = looped ? await read(secs, 0) : null;
  return cap && cap.looped ? cap : read(secs, was);
}
// a Super Nintendo song: "same" when its notes stood where they do now, else its new capture, as long as the import made it
// (capture.js impCaptureRun: the length its tag states, else the one it was captured at)
async function impReadSpcAgain(sess, tr, key, abort) {
  const M = sess.M, parsed = M.parseSPC(tr.bytes), len = parsed.tags && parsed.tags.seconds || 0;
  const secs = taggedSecs(len || (tr.secs || 75) - 1);
  if (secs > CAP_MOST_SEC && (tr.secs || 0) < secs - 1) return impReadOnce(sess, tr.bytes, parsed, 1, secs, 0, abort);
  if (((stubOf(key) || {}).readRev || 0) >= 1) return "same";
  const heard = await M.runSPCAsync(parsed, secs, () => { if (abort()) throw new Error("stopped"); }, 12);
  return await M.spcRepitched(heard) ? impReadOnce(sess, tr.bytes, parsed, 1, secs, 0, abort) : "same";
}
// The songs of a one-file album the old reader heard nothing in (#3706): left out by the import, or by the playlist in the
// zip, whose maker listened with the same reader. The album keeps its whole file, so they are read from it now, in the
// Retro Player only (in the DAW a person picks the songs to capture).
//  - A song he deleted stays deleted: its slot stays in the record's tracks, and the old reader heard it. A song a
//    playlist leaves out on purpose was heard too. Sounds (effectOf) are not added.
//  - Its place is its number in the file: after the nearest lower number that is there. The others keep their order.
//  - The file names no songs: "Track 12". An import of a zip whose playlist does gives it that name (impHaveSkip, by src).
// The stub is written before the record: cut short, the song is read once more into the same key. → how many were added.
async function impReadLeftOut(sess, dir, slug, rec, abort) {
  const M = sess.M, bytes = rec.bytes, parsed = CHIPS[sess.chip].parse(M)(bytes), have = new Map(), taken = new Map();
  for (const [base, t] of Object.entries(rec.tracks)) if (!(t && (t.bytes || t.vault))) have.set(t && t.n != null ? t.n : t, base);
  for (const k of importDraftKeys()) if (k.startsWith(dir) && k.indexOf("/", dir.length) < 0) { try { taken.set(k, JSON.parse(songLS.getItem(draftStoreKey(k)))); } catch (err) { taken.set(k, null); } }
  const keyOf = base => dir + base + ".mid", there = [...have].filter(([, b]) => taken.get(keyOf(b))).sort((a, b) => a[0] - b[0]);
  if (!there.length || have.size >= parsed.songs) return 0;
  const like = taken.get(keyOf(there[0][1])), file = String(like.src || "").replace(/#\d+$/, ""), placed = there.some(([, b]) => taken.get(keyOf(b)).order > 0);
  let added = 0;
  for (let n = 1; n <= parsed.songs; n++) {
    if (have.has(n)) continue;
    const left = await M.gbsLeftOut(parsed, n, M.reconstruct, abort);
    if (left === null || abort()) throw new Error("stopped");
    if (!left) continue;
    let cap = null;
    try { cap = await impReadOnce(sess, bytes, parsed, n, 75, 0, abort); if (cap && !cap.looped) cap = await impReadOnce(sess, bytes, parsed, n, 300, 0, abort); } catch (err) { if (abort()) throw err; cap = null; }
    if (abort()) throw new Error("stopped");
    const effect = cap && effectOf({secs: cap.secs, looped: !!(cap.looped || cap.loopAnchor), title: ""});
    if (!cap || effect.isEffect) continue;
    const name = "track-" + String(n).padStart(2, "0"), src = file ? file + "#" + n : null;
    let base = name;
    for (let i = 2; taken.has(keyOf(base)) && !(src && taken.get(keyOf(base)) && taken.get(keyOf(base)).src === src); i++) base = name + "-" + i;
    const key = keyOf(base), song = parseMidi(cap.bytes.buffer, {trust: true}), tracks = impDraftTracks(song);
    const at = there.filter(([m]) => m < n).pop(), order = placed ? (at && taken.get(keyOf(at[1])).order || 0) + (n - (at ? at[0] : 0)) / (parsed.songs + 1) : 0;
    if (cap.loopAnchor) songLS.setItem("ff1roll-notes-" + key, JSON.stringify([{b1: cap.loopAnchor[0], q1: cap.loopAnchor[1], b2: null, q2: null, text: "loop: " + cap.loopTarget[0] + "." + cap.loopTarget[1]}])); else songLS.removeItem("ff1roll-notes-" + key);
    const doc = {savedStamp: 0, dirty: true, title: name, capture: true, notesRev: NOTES_REV, readRev: IMP_LEFT_REV, ...(order ? {order} : {}), effect: effectStub(effect), ...(src ? {src} : {}),
      ...Object.fromEntries(["zip", "album", "composer", "creditV"].filter(f => like[f] != null).map(f => [f, like[f]])),
      ppq: song.ppq, timesig: song.timesig || [4, 4], tempos: song.tempos, tracks};
    if (!(await draftWriteMarked(key, doc, true))) throw new Error("no room for " + key);
    await idbNsfPut(slug, null, {[base]: {n, secs: cap.secs}}, sess.chip);
    if (S.impNotes) S.impNotes.add(key);
    taken.set(key, doc); added++;
    await yieldTask();
  }
  return added;
}
export const IMP_LEFT_REV = 2; // a Game Boy song of an album whose left-out songs were looked for; a new import writes 1, and is looked at next launch
export const IMP_READ_AGAIN = { // chip → how its stored songs are asked. rev: the reader's own word on one song, the revision that first read its kind right, 0 = always was;
  // again: the song's new capture, or "same"; left: the songs its import left out, to: the revision a song has after both; ready: false = an older module still in the browser's cache, asked next launch
  usf: {ext: ".miniusf", libs: true, whole: true, rev: async (M, x, libs) => M.sequenceOfSet(M.loadUSF([x, ...Object.values(libs)])).res.readRev || 0},
  psf: {ext: ".minipsf", ready: M => !!M.rootOfSample, rev: async (M, x, libs) => {
    const chain = await M.loadPSFChain(x.bytes, n => { const f = M.libLookup(libs, n); if (!f) throw new Error("no library file " + n); return f.bytes; }, {name: x.name, inflate: psfInflater()});
    const {ram, ranges} = M.assembleRam(chain);
    return M.psfSong(ram, ranges, x.name).readRev || 0;
  }},
  psf2: {ext: ".minipsf2", ready: M => !!M.rootOfSample, rev: async (M, x, libs) => {
    const chain = await M.loadPSF2Chain(x.bytes, n => { const f = M.libLookup(libs, n); if (!f) throw new Error("no library file " + n); return f.bytes; }, {name: x.name, inflate: psfInflater()});
    return (await M.ps2Song(M.mergePSF2(chain), chain.find(s => s.name === x.name), {inflate: psfInflater()})).readRev || 0;
  }},
  gbs: {album: true, ready: M => !!(M.gbsReadsAgain && M.gbsLeftOut), again: impReadSlotAgain, left: impReadLeftOut, to: IMP_LEFT_REV}, // album: the songs share the album's one file
  nsf: {album: true, ready: M => !!M.nsfReadsAgain, again: impReadSlotAgain},
  spc: {ready: M => !!M.spcRepitched, again: impReadSpcAgain, sounds: "same"}, // sounds: only the notes were wrong
};

const stubOf = k => { try { return JSON.parse(songLS.getItem(draftStoreKey(k)) || "null"); } catch (err) { return null; } };
const baseOf = k => k.slice(k.lastIndexOf("/") + 1).replace(/\.mid$/i, "");
const homes = () => Object.keys(IMP_READ_AGAIN).map(c => "albums/" + CONSOLE_OF[c] + "/").concat("albums/imports/");
const isGb = k => k.startsWith("albums/" + CONSOLE_OF.gbs + "/");
// the revision of a song read with today's reader; the old folder of all imports can hold an N64 album
export const readRevOf = k => k.startsWith("albums/imports/") ? IMP_N64_REV : readRevOfChip(Object.keys(IMP_READ_AGAIN).find(c => k.startsWith("albums/" + CONSOLE_OF[c] + "/")));
const revTo = k => isGb(k) ? IMP_LEFT_REV : readRevOf(k); // the revision this album's songs end at
const dueTo = (k, to) => { const d = stubOf(k); return !!d && !!d.capture && !(d.readRev >= to); };
const readBusy = () => impRunning() || !!jobsFind("capture", null, true);
// this song was read by an older reader and has not been read since, nor tried in vain in this session
export function impReadDue(k) {
  const r = S.readAgain;
  return !!k && homes().some(h => k.startsWith(h)) && !r.tried.has(k) && !r.skip.has(folderOf(k)) && dueTo(k, readRevOf(k));
}
// the album he opened: next in line. Nothing due in it: nothing starts
export function impReadWant(dir) {
  const r = S.readAgain;
  if (!PLAYER || !dir || !songLS.ready() || (r.want && r.want.dir === dir) || (r.want && r.want.key && impReadDue(r.want.key))) return;
  if (!importDraftKeys().some(k => folderOf(k) === dir && impReadDue(k))) return;
  r.want = {dir, key: null};
  impReaderBackfill({asked: true});
}
// Before a song sounds. → true: go on (it is read, or it plays as it was); false: he took the tap back or tapped another
// song. It counts as a play that waits: ▶ shows it, a second tap ends it. Nothing to read is a plain true, not a promise:
// the caller opens the song in the tap's own task, or the last song's spot is drawn on this one's bar (album.js).
const READ_REST_MOST_MS = 10000;
export const READ_WAIT_MS = 25000, READ_SAY_MS = 350;
export function impReadFirst(path, stale = () => false) {
  return !PLAYER || !songLS.ready() || !impReadDue(path) || readBusy() ? true : readFirst(path, stale);
}
async function readFirst(path, stale) {
  const r = S.readAgain;
  stop(); // the song before: it would go on under this one's name
  S.player.pausedAt = 0; // and its paused spot would show on this one's bar until it is read (loadSong does the same)
  const gen = ++play.gen, t0 = Date.now();
  play.waiting = true;
  r.want = {dir: folderOf(path), key: path};
  impReaderBackfill({asked: true});
  readCover(path);
  while (impReadDue(path) && r.run && !readBusy() && !stale() && play.gen === gen && Date.now() - t0 < READ_WAIT_MS) await new Promise(f => setTimeout(f, 60));
  const mine = play.gen === gen, late = impReadDue(path) && Date.now() - t0 >= READ_WAIT_MS;
  if (mine) { play.waiting = false; r.pause = Date.now() + 1500; } // from here to its first sound nothing else is read
  if (S.impSwap && S.impSwap.from === path && S.impSwap.to === path) S.impSwap = null; // the caller opens it now
  if (late) logDebug("read again: " + path + " took over " + READ_WAIT_MS / 1000 + " s; it plays as it was");
  return mine && !stale();
}
// The words, and the notes, voices and times on screen gone (css .playerreading): they are the song's before this one, or
// this one's wrong ones. Until the song is read and open; a play he took back keeps them too, for the reading goes on.
function readCover(path) {
  const r = S.readAgain, cl = document.body && document.body.classList, t0 = Date.now(), mine = r.cover = {};
  let said = null, old = S.song, read = 0; // old: the notes last seen while it was due; the new ones are another object
  const look = () => {
    if (r.cover !== mine) return; // another song's now
    const here = S.currentPath === path && !S.playing && Date.now() - t0 < READ_WAIT_MS, reads = here && impReadDue(path) && !!r.run && !readBusy();
    if (reads) { old = S.song; read = Date.now(); }
    if (reads || (here && S.song === old && Date.now() - read < 1500)) {
      const a = r.said[folderOf(path)], text = "Reading this song again with the new version…" + (a && a.wrong ? " " + a.done + " of " + a.total + " songs done." : "");
      if (reads && (text !== said || !S.infoFull) && Date.now() - t0 >= READ_SAY_MS) setInfo(said = text);
      setTimeout(look, 50); return;
    }
    r.cover = null;
    if (cl) cl.remove("playerreading");
    if (said !== null && S.infoFull === said) setInfo("");
  };
  if (cl) cl.add("playerreading");
  look();
}
// this album has songs to look at again: its page keeps room for the line, so nothing moves when it comes or goes
export const impReadRoom = dir => PLAYER && (!!S.readAgain.said[dir] || importDraftKeys().some(k => folderOf(k) === dir && impReadDue(k)));
// the game page's line about its songs, "" when there is nothing to say
export function impReadSay(dir) {
  const r = S.readAgain, a = r.said[dir];
  if (!a || !a.wrong) return "";
  const n = (x, one) => x + " " + one + (x === 1 ? "" : "s");
  if (!a.over) return (r.held ? "After the import, Retro goes on reading this game’s songs again: " : "Reading this game’s songs again with the new version: ") + a.done + " of " + a.total + ".";
  const n1 = a.whole ? a.total - a.failed : a.changed, was = n1 === 1 ? " was" : " were"; // whole: every song of such an album is read again
  return !n1 ? "" : (n1 === a.total ? (n1 === 1 ? "Its song was" : "All " + n1 + " songs were") : n(n1, "song") + was) + " read again."
    + (!a.failed ? "" : a.failed === 1 ? " 1 could not be read again and plays as before." : " " + a.failed + " could not be read again and play as before.");
}
// from the player's tick: an import that held the reading up is over
export function impReadTick() { const r = S.readAgain; if (r.held && !r.run && !readBusy()) impReaderBackfill({asked: r.asked}); }

// → how many songs changed. One run at a time; a second call waits for the one under way
// `asked`: only what somebody waits for or has open, then it ends. Else every album of the library (nothing in the app does that)
export function impReaderBackfill({asked = false} = {}) {
  const r = S.readAgain;
  if (!r.run) {
    r.asked = asked;
    r.run = readRun(asked).finally(() => { r.run = null; });
    if (asked) r.run.then(n => n && impEffectsBackfill()).catch(err => logDebug("read again: " + (err && err.message || err))); // their effect verdict is asked again
  }
  return r.run;
}
async function readRun(asked) {
  const r = S.readAgain, left = new Map(); // folder → its songs, the albums still to look at
  r.held = false;
  if (!asked) { r.skip.clear(); r.tried.clear(); } // asked: what could not be read is not tried again each time a game is opened
  for (const k of importDraftKeys()) if (homes().some(h => k.startsWith(h)) && dueTo(k, revTo(k))) { const f = folderOf(k); if (!left.has(f)) left.set(f, []); left.get(f).push(k); }
  const order = readOrder(left);
  let done = 0, a = null, faults = 0; // a: the album in hand
  const drop = () => { if (a && S.capWorker && S.capWorker.sess === a.sess) capWorkerStop(); a = null; };
  const aim = () => { // {dir, key} of what comes next, null: nobody waits for anything
    const w = r.want, run = S.albumRun, on = k => k && left.has(folderOf(k)) && impReadDue(k);
    if (w && on(w.key)) return {dir: w.dir, key: w.key};
    const next = run && run.list && run.list.length ? run.list[(run.idx + 1) % run.list.length] : null;
    for (const k of [S.currentPath, next && next[1]]) if (on(k)) return {dir: folderOf(k), key: k}; // the song that is open, and the one after it
    return w && left.has(w.dir) ? {dir: w.dir, key: w.key} : null;
  };
  try {
    for (;;) {
      await yieldTask();
      if (readBusy()) { r.held = true; return done; }
      let t = aim();
      r.aimed = !!t;
      // the songs that play next are being measured (import/level-ahead.js): one of the two at a time, and what nobody waits for goes second
      if (!(t && t.key && t.key === S.currentPath) && (S.levelAhead.run || (!t && S.levelAhead.due))) { await new Promise(f => setTimeout(f, 200)); continue; }
      // a song is being made ready to play: the phone's processor is that song's now, unless it is this one he waits for
      if (!(t && t.key && t.key === S.currentPath) && (play.waiting || Date.now() < r.pause || (chip.rendering && chip.rendering === S.songKey))) { await new Promise(f => setTimeout(f, 200)); continue; }
      if (!t && !a && asked) return done;
      if (!t) t = a ? {dir: a.dir, key: null} : {dir: await order(() => !!aim() || readBusy()), key: null};
      if (t.dir === undefined) return done; // every album was looked at
      if (t.dir === null) continue; // someone asked while the order was made
      if (!a || a.dir !== t.dir) {
        drop();
        a = await readOpen(t.dir, left.get(t.dir));
        if (!a) { r.skip.add(t.dir); left.delete(t.dir); continue; } // no files kept, or a module that did not load: a re-import, or the next start
      }
      const album = a, abort = () => readBusy() || !!(r.want && r.want.key && r.want.dir !== album.dir && impReadDue(r.want.key));
      const at = t.key ? album.todo.indexOf(t.key) : -1;
      if (at > 0) album.todo = album.todo.slice(at).concat(album.todo.slice(0, at)); // and on from there
      try {
        if (album.todo.length) {
          const began = performance.now(), k = r.song = album.todo[0], what = await readSong(album, k, abort).finally(() => { r.song = null; });
          if (what === "full") { r.tried.add(k); return done; } // no room for its notes: tried at the next start, not at every play till then
          album.todo.shift();
          if (what === "changed") done++;
          album.told.done++; if (what === "changed") { album.told.changed++; album.told.wrong = true; } else if (what === "failed") album.told.failed++;
          if (asked && !t.key) for (const until = performance.now() + Math.min(READ_REST_MOST_MS, performance.now() - began); performance.now() < until && !readBusy();) {
            const next = aim();
            if (next && next.key) break;
            await new Promise(f => setTimeout(f, 60));
          }
          continue;
        }
        done += await readClose(album, abort);
        for (const k of left.get(album.dir)) if (impReadDue(k)) r.tried.add(k); // no file of its own
        left.delete(album.dir); album.told.over = true; drop();
      } catch (err) {
        if (abort()) { drop(); continue; }
        logDebug("read again: " + album.dir + " stopped (" + (err && err.message || err) + "): the next start goes on");
        r.skip.add(album.dir); left.delete(album.dir); drop();
        if (++faults >= 3) return done;
      }
    }
  } finally { drop(); r.aimed = false; }
}
// The order of the albums nobody waits for. → next(asked): a folder, undefined = none left, null = asked while it looked
function readOrder(left) {
  let list = null;
  const n64 = CONSOLE_OF.usf + "/", same = new Map(); // folder → all its songs are one tune (as far as three of them say)
  const oneTune = async keys => {
    if (keys.length < 3) return false;
    const few = [keys[0], keys[keys.length >> 1], keys[keys.length - 1]];
    if (new Set(few.map(k => JSON.stringify((stubOf(k) || {}).tempos))).size > 1) return false; // their notes need not be read
    const tunes = new Set();
    for (const k of few) { const d = await draftRead(k); tunes.add(JSON.stringify(d && d.tracks && d.tracks.map(t => t.notes))); }
    return tunes.size === 1 && !tunes.has("[]") && !tunes.has("null");
  };
  return async asked => {
    if (!list) {
      let last = performance.now();
      for (const [dir, keys] of left) {
        if (!same.has(dir)) same.set(dir, await oneTune(keys));
        if (performance.now() - last > 8) { await yieldTask(); last = performance.now(); if (asked()) return null; }
      }
      const rank = d => (same.get(d) ? 0 : 2) + (d.startsWith(n64) ? 0 : 1);
      list = [...left.keys()].sort((x, y) => rank(x) - rank(y));
    }
    while (list.length && !left.has(list[0])) list.shift();
    return list[0];
  };
}
// an album's files and its songs that are due; null: it cannot be read here
async function readOpen(dir, keys) {
  const r = S.readAgain, slug = dir.split("/").pop();
  const rec = await idbNsfGet(slug), kind = rec && rec.chip, R = IMP_READ_AGAIN[kind];
  if (isGb(keys[0])) { // its game page says so (player/player.js renderGamePage)
    const gone = S.player.noFile || (S.player.noFile = new Set());
    if (!rec || (!rec.bytes && !Object.values(rec.tracks || {}).some(t => t && (t.bytes || t.vault)))) gone.add(dir); else gone.delete(dir);
  }
  if (!R || (R.libs && !rec.libs) || (R.album && !rec.tracks)) return null; // no files kept: a re-import reads it right
  let M = null; try { M = await chipModules(kind); } catch (err) { return null; } // the other systems' songs are still read
  if (R.ready && !R.ready(M)) return null;
  const sess = {chip: kind, M, ...(R.album ? {bytes: rec.bytes} : {}), libs: Object.fromEntries(Object.entries(rec.libs || {}).map(([name, bytes]) => [name, {name, bytes}]))};
  const songs = keys.filter(k => dueTo(k, revTo(k))).map(k => ({k, tr: rec.tracks && rec.tracks[baseOf(k)], at: draftOrderOf(k) || 1e9})).filter(x => x.tr && (x.tr.bytes || (R.album && rec.bytes && x.tr.n))).sort((x, y) => x.at - y.at || (x.k < y.k ? -1 : 1));
  const a = {dir, slug, rec, kind, R, sess, to: R.to || revTo(keys[0]), tracks: new Map(songs.map(x => [x.k, x.tr])), all: songs.map(x => x.k), hash: null};
  a.ask = (k, tr) => R.rev(M, {name: baseOf(k) + R.ext, bytes: tr.bytes}, sess.libs);
  // R.whole: one song the reader can read says what kind of set this is; else each song is asked
  let rev = null;
  if (R.whole) for (const x of songs.slice(0, 4)) { try { rev = await a.ask(x.k, x.tr); break; } catch (err) { /* the next one */ } }
  const need = R.whole ? rev || 0 : readRevOfChip(kind); // the revision that first read its songs right
  a.todo = a.all.filter(k => need && dueTo(k, readRevOf(k)) && dueTo(k, need));
  if (R.whole) for (const k of a.all) if (!a.todo.includes(k)) readMark(k, a.to); // read right already
  const its = importDraftKeys().filter(k => folderOf(k) === dir); // counted against the whole game: a second start goes on counting
  a.told = r.said[dir] || (r.said[dir] = {total: its.length, done: its.length - a.todo.length, changed: 0, failed: its.filter(k => (stubOf(k) || {}).readBad).length, whole: !!rev, wrong: !!rev, over: false});
  return a;
}
const readMark = (k, to, more) => { if (dueTo(k, to)) songLS.setItem(draftStoreKey(k), JSON.stringify({...stubOf(k), readRev: to, ...more})); };
// its measured level belongs to the sound the old reader made: kept by the song's file (chip.js chipLoudPending), once by its name
function readQuietOff(a, k, tr) {
  const h = tr.bytes ? loudFileHash(tr.bytes) + ":1" : (a.hash = a.hash || loudFileHash(a.rec.bytes)) + ":" + tr.n;
  loudAlbumDrop(k);
  for (const key of [h, k]) { songLS.removeItem(loudCacheSlot(key)); songLS.removeItem(loudCacheSlotOld(key)); }
  impCheckStale(a.dir);
}
export const READ_TRIES = 2; // a reader that died in a song (no memory) is asked once more, at the next start
// one song → "changed" | "same" | "failed" (it plays as it was) | "full"; throws when it was stopped
async function readSong(a, k, abort) {
  const {R, sess, kind} = a, tr = a.tracks.get(k), r = S.readAgain;
  if (!dueTo(k, readRevOf(k))) return "same";
  if (R.sounds === "same") { /* its loudness was measured right */ }
  else if (R.again || R.whole) readQuietOff(a, k, tr); // every one of its songs sounds different now
  else if (!R.whole) {
    let rev = 0; try { rev = await a.ask(k, tr); } catch (err) { rev = 0; } // refused: it stays as it is
    if (!(rev > ((stubOf(k) || {}).readRev || 0))) { readMark(k, readRevOf(k)); return "same"; } // right already, or since it was last read
    readQuietOff(a, k, tr); // its sound is another one even where its notes are the same
  }
  let cap = null;
  const fileName = baseOf(k) + R.ext;
  try {
    const w = R.again ? {cap: await R.again(sess, tr, k, abort)} : await capWorkerCapture(sess, {bytes: tr.bytes, fileName, slot: 1, secs: 0}, () => {}, abort);
    cap = w ? w.cap : await CHIPS[kind].capture(sess.M, await CHIPS[kind].parseAsync(sess.M)(tr.bytes, fileName), 0, () => {}, sess);
  } catch (err) {
    if (abort()) throw err;
    const died = /worker crashed/.test(err && err.message || ""), d = stubOf(k), tries = (d && d.readTries || 0) + 1;
    logDebug("read again: " + k + " kept as it was (" + (err && err.message || err) + ")");
    r.tried.add(k);
    if (died && tries < READ_TRIES && d) songLS.setItem(draftStoreKey(k), JSON.stringify({...d, readTries: tries})); else readMark(k, readRevOf(k), {readBad: 1}); // readBad: for the count on its page
    return "failed";
  }
  if (!cap || cap === "same") { readMark(k, readRevOf(k)); return cap ? "same" : "failed"; }
  const parsed = parseMidi(cap.bytes.buffer, {trust: true}), tracks = impDraftTracks(parsed);
  const now = await draftRead(k); // as it is now: a song deleted or imported again meanwhile is left alone
  if (abort()) throw new Error("stopped");
  if (!now || !now.capture || now.readRev >= readRevOf(k)) return "same";
  if (tr.secs != null && Math.abs(cap.secs - tr.secs) < 0.005 && JSON.stringify(tracks) === JSON.stringify(now.tracks)) { readMark(k, readRevOf(k)); return "same"; }
  // the capture's own loop note (its place is the old song's) goes, with one an earlier reading left; every other annotation stays
  let anns = []; try { anns = JSON.parse(songLS.getItem("ff1roll-notes-" + k) || "[]"); } catch (err) { anns = null; }
  if (Array.isArray(anns)) {
    anns = anns.filter(n => !(n && CAPTURE_LOOP.test(String(n.text || ""))));
    if (cap.loopAnchor) anns.unshift({b1: cap.loopAnchor[0], q1: cap.loopAnchor[1], b2: null, q2: null, text: "loop: " + cap.loopTarget[0] + "." + cap.loopTarget[1]});
    if (anns.length) songLS.setItem("ff1roll-notes-" + k, JSON.stringify(anns)); else songLS.removeItem("ff1roll-notes-" + k);
  }
  if (R.sounds !== "same") readQuietOff(a, k, tr); else impCheckStale(a.dir);
  await idbNsfPut(a.slug, null, {[baseOf(k)]: {...tr, secs: cap.secs}}, kind);
  const latest = await draftRead(k); // a title or a mark he changed while the files were saved stays; a deleted song stays gone
  if (!latest || !latest.capture || latest.readRev >= readRevOf(k)) return "same";
  const {effect, readTries, readBad, ...rest} = latest; // the verdict came from the wrong song's length (impEffectsBackfill gives it a new one)
  if (!(await draftWriteMarked(k, {...rest, ppq: parsed.ppq, timesig: parsed.timesig || [4, 4], tempos: parsed.tempos, tracks, readRev: readRevOf(k)}, true))) return "full";
  if (S.songKey === k) { // on screen: shown now, or once it stops (impSwapDue). Its sound was made with today's reader already
    if (S.playing || play.waiting) S.impSwap = {from: k, to: k};
    else {
      if (chip.key === k) { chip.key = null; updateChipBtn(); }
      const fresh = await draftRead(k); if (fresh && S.songKey === k && !S.playing && !play.waiting) openDraftDoc(fresh, k);
    }
  }
  return "changed";
}
// its songs are through: the ones its import left out, the mark of the whole album, and which of them are sound effects
async function readClose(a, abort) {
  let added = 0;
  if (a.R.left && PLAYER && a.rec.bytes) added = await a.R.left(a.sess, a.all.length ? a.all[0].slice(0, a.all[0].lastIndexOf("/") + 1) : "albums/" + a.dir + "/", a.slug, a.rec, abort);
  for (const k of a.all) if (!S.readAgain.tried.has(k) || !dueTo(k, readRevOf(k))) readMark(k, a.to);
  if (a.told.changed) await impEffectsBackfill(a.dir);
  return added;
}
