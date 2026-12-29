// src/import/import-check.js (the Retro Player only) — after an import a few songs of each new album are tested by the
// app itself, and an album that is wrong says so in one plain sentence: under its game on the import screen, on the
// game's page, and once as a passing line. An album that is fine says nothing. What is wrong: ./song-check.js sureFault
// (one tune under every name, plain beeps, no sound, cut short, far too quiet), nothing that could be the music.
//
//  - When: the import only notes the album (impCheckAdd). The player's half-second tick (impCheckTick) starts the test
//    once nothing plays, nothing imports and the page is in view for QUIET_MS, and ends it the moment one of them does.
//    The songs already tested are kept in memory, so it goes on where it was; closed, the album is tested at the next start.
//  - How: the notes first (they are stored, so one tune under every name needs no rendering), then CHECK_SONGS songs,
//    CHECK_SEC seconds each, one after another, rendered in tools/check-worker.mjs. No worker on this page: no test.
//  - A fault found: more songs of the album, up to CHECK_MORE, so the sentence says how many and which.
//  - The answer stays with the album (IMP_CHECKS in the song store) until its songs are read again by a better reader
//    (impCheckStale, called by read-again.js impReaderBackfill) or imported again: it goes at once and the album is tested
//    again. An album with a fault is tested again once a day, too: a reader can get better without asking for a re-read.
import { S } from "../state.js";
import { PLAYER } from "../edition.js";
import { CHIPS, chipBuster } from "../audio/chip.js";
import { play } from "../audio/transport.js";
import { songLS } from "../platform/songstore.js";
import { idbNsfGet, draftStoreKey } from "../platform/storage.js";
import { draftKeys, draftRead } from "../model/versions.js";
import { isCaptureKey } from "../model/provenance.js";
import { folderOf } from "../model/catalog.js";
import { draftIsEffect, draftOrderOf } from "../model/album-order.js";
import { jobsFind, yieldTask } from "../model/jobs.js";
import { setInfoImpl as setInfo, logDebugImpl as logDebug } from "../ui/chrome.js";
import { songTitleOfImpl as songTitleOf } from "../ask/context.js";
import { impRunning, impPlayerPaint } from "./capture.js";
import { playerCheckPaint, playerFolderTitle } from "../player/player.js";
import { loudAlbumForget } from "../audio/levels.js";
import { spread, sureFault, faultSentence, tuneHash, songSec, LIMITS } from "./song-check.js";

export const IMP_CHECKS = "nr-import-checks"; // {folder: {due: 1, tries} | {at, ok: 1} | {at, fault, bad: [file names], tested}}
export const CHECK_SONGS = 8, CHECK_MORE = 24, CHECK_SEC = 30, CHECK_NOTE_SEC = 120;
export const QUIET_MS = 5000, CHECK_SILENT_MS = 60000, FAULT_AGAIN_MS = 20 * 3600 * 1000;

function checksRead() { // parsed once per change: the Library asks for every game it lists
  const raw = songLS.getItem(IMP_CHECKS) || "{}", c = S.impCheck;
  if (c.raw !== raw) { c.raw = raw; try { c.all = JSON.parse(raw) || {}; } catch (err) { c.all = {}; } }
  return c.all;
}
function checksPut(dir, rec) { // null: forget it
  const all = {...checksRead()};
  if (rec) all[dir] = rec; else if (dir in all) delete all[dir]; else return;
  try { songLS.setItem(IMP_CHECKS, JSON.stringify(all)); } catch (err) { /* full: said this once, not kept */ }
}
const checkKeys = dir => draftKeys().filter(k => isCaptureKey(k) && folderOf(k) === dir);
const checkBase = k => k.slice(k.lastIndexOf("/") + 1).replace(/\.mid$/i, "");

export function impCheckAdd(dir) { if (PLAYER && dir) { checksPut(dir, {due: 1}); checkForget(dir); loudAlbumForget(dir); S.levelAhead.tried.clear(); S.impCheck.look = 0; S.impCheck.booted = true; } } // an album came in: whatever was said of it before is about other songs
export function impCheckStale(dir) { // its songs were read again: what was wrong may be right now
  const r = checksRead()[dir];
  if (r && !r.ok) impCheckAdd(dir);
}
function checkForget(dir) { if (S.impCheck.rows && S.impCheck.dir === dir) impCheckStop(true); if (S.impCheck.said === dir) S.impCheck.said = null; delete S.impCheck.answers[dir]; S.impCheck.news = S.impCheck.news.filter(d => d !== dir); }

// the sentence of an album with a fault, "" for every other. Worked out when it is shown: songs he removed or renamed since count as they are now
export function impCheckSay(dir) {
  const r = dir && checksRead()[dir];
  if (!r || !r.fault) return "";
  const keys = checkKeys(dir), bad = new Set(r.bad), wrong = keys.filter(k => bad.has(checkBase(k))).sort((a, b) => draftOrderOf(a) - draftOrderOf(b));
  if (!wrong.length) return "";
  const songs = keys.filter(k => bad.has(checkBase(k)) || !draftIsEffect(k));
  return faultSentence(r.fault, wrong.map(songTitleOf), Math.min(songs.length, r.tested - (r.bad.length - wrong.length)), songs.length);
}
export function impCheckBad(dir, key) { const r = checksRead()[dir]; return !!(r && r.fault && key && r.bad.includes(checkBase(key))); } // this song is one of the wrong ones
// the line of a test he asked for (Test this album), under the album's sentence if it has one: what it is doing, then its answer; "" when he asked for none here
export function impCheckLine(dir) {
  const c = S.impCheck;
  if (c.said !== dir) return c.answers[dir] || "";
  if (checkBusy()) return S.playing || play.waiting ? "Retro tests this album when the music stops." : "Retro tests this album after the import.";
  return c.run && c.dir === dir && c.of ? "Testing song " + Math.min(c.of, c.at + 1) + " of " + c.of + "\u2026" : "Testing this album\u2026";
}

const checkBusy = () => !!(S.playing || play.waiting || impRunning() || jobsFind("capture", null, true) || (typeof document !== "undefined" && document.hidden));
const checkPaint = () => { impPlayerPaint(); playerCheckPaint(); };

export function impCheckNow(dir) { // Test this album: at once, before any other
  impCheckStop();
  S.impCheck.said = dir; delete S.impCheck.answers[dir];
  S.impCheck.rows = null;
  if (typeof Worker === "undefined") { S.impCheck.said = null; S.impCheck.answers[dir] = "Retro can\u2019t test an album here."; }
  else { const r = checksRead()[dir]; checksPut(dir, {...(r || {}), due: 1, tries: 0}); S.impCheck.quietAt = 0; S.impCheck.look = 0; S.impCheck.booted = true; impCheckTick(); }
  checkPaint();
}
// from the player's tick, twice a second
export function impCheckTick(now = Date.now()) {
  const c = S.impCheck;
  const busy = checkBusy();
  if (busy !== c.busy) { c.busy = busy; if (c.said) playerCheckPaint(); } // its line: it waits, or it is about to start
  if (busy) { c.quietAt = now; if (c.run) { impCheckStop(); checkPaint(); } return; }
  if (c.run || !c.booted || typeof Worker === "undefined" || !songLS.ready() || (c.quietAt == null ? (c.quietAt = now) : c.quietAt) + QUIET_MS > now) return;
  if (c.look && c.look > now) return; // nothing was due a moment ago
  const all = checksRead(), dirs = Object.keys(all).filter(d => all[d].due), asked = c.said;
  if (!dirs.length) { c.look = now + 5000; return; }
  impCheckRun(asked && dirs.includes(asked) ? asked : c.rows && dirs.includes(c.dir) ? c.dir : dirs[0]);
}
export function impCheckBoot(now = Date.now()) { // once a start, after the readers had their turn: old faults are looked at again, albums that went are forgotten
  S.impCheck.booted = true;
  const all = checksRead();
  for (const [dir, r] of Object.entries(all)) {
    if (!checkKeys(dir).length) checksPut(dir, null);
    else if (r.fault && !r.due && now - (r.at || 0) > FAULT_AGAIN_MS) checksPut(dir, {...r, due: 1, tries: 0});
  }
}
export function impCheckStop(forget) { // the test ends here; what it measured stays for the next go, unless forget
  const c = S.impCheck, run = c.run;
  c.run = null;
  if (forget) c.rows = null;
  if (!run) return;
  run.stopped = true;
  checkWorkerEnd(run);
  const r = checksRead()[run.dir];
  if (r && r.due && r.tries) checksPut(run.dir, {...r, tries: r.tries - 1}); // stopped, not died: this go does not count
}
export async function impCheckRun(dir) {
  const c = S.impCheck, rec = checksRead()[dir] || {}, run = {dir, stopped: false, w: null};
  if (c.dir !== dir || !c.rows) { c.dir = dir; c.rows = new Map(); }
  c.run = run; c.at = 0; c.of = 0; c.look = 0;
  // the app died in this album's test twice (too big for this device): never a third time by itself
  if ((rec.tries || 0) >= 2) { c.run = null; checkDone(dir, null, rec); return; }
  checksPut(dir, {...rec, due: 1, tries: (rec.tries || 0) + 1});
  let out = null;
  try { out = await checkAlbum(run, c.rows, dir); }
  catch (err) { if (!run.stopped) logDebug("import check: " + dir + " \u2014 " + (err && err.message || err)); }
  checkWorkerEnd(run);
  if (run.stopped || c.run !== run) return;
  c.run = null; c.rows = null;
  if (out && out.gone) checksPut(dir, null); else checkDone(dir, out, rec);
}
function checkDone(dir, out, rec) { // out: checkAlbum's answer, or null: it could not be tested, and what was known stays
  const c = S.impCheck, asked = c.said === dir;
  const {due, tries, ...was} = rec;
  if (out && out.fault) checksPut(dir, {at: Date.now(), fault: out.fault.id, bad: out.fault.at.map(i => checkBase(out.rows[i].k)), tested: out.fault.tested});
  else if (out && out.heard) checksPut(dir, {at: Date.now(), ok: 1});
  else checksPut(dir, was.fault || was.ok ? {...was, at: Date.now()} : null);
  const say = impCheckSay(dir);
  if (asked) c.said = null;
  if (asked) c.answers[dir] = say ? "Tested just now." : out && out.heard ? "All fine. Retro tested " + (out.heard >= out.total ? (out.total === 1 ? "its song." : "all " + out.total + " songs.") : out.heard + " of its " + out.total + " songs.") : "Retro can\u2019t test the sound of this album.";
  const seen = document.getElementById("importsheet"); // its card says it there
  if (say && !asked && !was.fault && !(seen && seen.classList.contains("on"))) c.news.push(dir);
  if (c.news.length && !Object.values(checksRead()).some(r => r.due)) { // said once, when every album was tested: one line a fault replaced the one before it
    const names = c.news.map(playerFolderTitle), n = names.length;
    c.line = n === 1 ? names[0] + ": " + impCheckSay(c.news[0]) : "Something is wrong with " + n + " new albums: " + names.slice(0, 3).join(", ") + (n > 3 ? " and " + (n - 3) + " more" : "") + ". Their pages say what.";
    c.news = [];
    setInfo(c.line);
  }
  checkPaint();
}

// → {rows, fault: {id, at, tested} | null, heard: songs whose sound was tested, total} | {gone: true}; throws when stopped
async function checkAlbum(run, rows, dir) {
  const live = () => { if (run.stopped) throw new Error("stopped"); };
  const keys = checkKeys(dir), order = new Map(keys.map(k => [k, draftOrderOf(k) || 1e9]));
  if (!keys.length) return {gone: true};
  keys.sort((a, b) => order.get(a) - order.get(b) || (a < b ? -1 : 1));
  const songs = keys.filter(k => !draftIsEffect(k)), list = songs.length ? songs : keys;
  const rec = await idbNsfGet(dir.split("/").pop());
  live();
  const kind = rec && rec.chip, one = !!CHIPS[kind] && !CHIPS[kind].perFile, tracks = (rec && rec.tracks) || {};
  const rowOf = async k => { // the song's notes, as the import stored them
    if (rows.has(k)) return rows.get(k);
    const d = await draftRead(k), tr = tracks[checkBase(k)] || null;
    live();
    if (!d) return null;
    const notes = [];
    for (const t of d.tracks || []) for (const n of t.notes) { const at = songSec(d, n.t); notes.push({track: t.name, t: at, d: songSec(d, n.t + n.d) - at, p: n.p, v: n.v}); }
    const end = notes.reduce((m, n) => Math.max(m, n.t + n.d), 0), t = tr && typeof tr === "object" ? tr : {};
    const row = {k, title: songTitleOf(k), stated: t.stated || 0, secs: t.secs || end, looped: /"loop: \d/.test(songLS.getItem("ff1roll-notes-" + k) || ""), effect: false,
      facts: {...NOTES_ONLY, notes: notes.length, noteHash: tuneHash(notes.filter(n => n.t < CHECK_NOTE_SEC))}, heard: false,
      sound: {notes: notes.filter(n => n.t < CHECK_SEC), bytes: t.bytes || (one && !t.vault ? rec.bytes : null), slot: one ? t.n || +tr || 1 : 1}};
    rows.set(k, row);
    await yieldTask();
    live();
    return row;
  };
  const load = async ks => { const out = []; for (const k of ks) { const r = await rowOf(k); if (r) out.push(r); } return out; };
  const answer = async some => { const fault = sureFault(some); return {rows: some, fault, heard: some.filter(r => r.heard).length, total: list.length}; };

  let some = await load(spread(list.length, CHECK_SONGS).map(i => list[i]));
  // one tune, or no tune, under every name: the notes say so, and all of the album's songs are asked before it is said
  if (sureFault(some)) { const all = await load(list), f = sureFault(all); if (f && (f.id === "same" || f.id === "no-tune")) return {...await answer(all), heard: all.length}; }
  if (!kind || !CHIPS[kind]) return answer(some);
  const libs = rec.libs || {};
  const hear = async rs => {
    for (const r of rs) {
      if (r.heard || r.deaf || !r.sound.bytes) { S.impCheck.at++; continue; }
      playerCheckPaint();
      const m = await checkSong(run, kind, libs, r);
      live();
      S.impCheck.at++;
      if (m && m.noSound) { r.noSound = m.noSound; r.heard = true; }
      else if (m && m.facts) {
        r.heard = true;
        // notes written and nothing heard: too few of them, and it may only start late
        if (m.facts.notes && !m.facts.soundSec) { if (m.facts.notes >= LIMITS.gapStarts) r.noSound = "no sound"; }
        else r.facts = {...m.facts, notes: r.facts.notes, noteHash: r.facts.noteHash};
      } else r.deaf = true;
      r.sound.notes = null; r.sound.bytes = null; // tested: its file is not held on to
    }
  };
  S.impCheck.of = some.length;
  await hear(some);
  const first = sureFault(some);
  if (first && first.at.length < some.length && list.length > some.length) { // some are wrong: which others?
    some = await load(spread(list.length, CHECK_MORE).map(i => list[i]).concat(some.map(r => r.k)).filter((k, i, a) => a.indexOf(k) === i).sort((a, b) => list.indexOf(a) - list.indexOf(b)));
    S.impCheck.of = some.length; S.impCheck.at = 0;
    await hear(some);
  }
  return answer(some.filter(r => r.heard));
}
// what a song whose sound was not measured has for facts: nothing wrong with it
const NOTES_ONLY = {soundSec: 1, notelessSec: 0, gap: {sec: 0, at: 0}, rest: {sec: 0, at: 0}, lufs: NaN, peak: 0, flat: 0, jump: {db: 0, at: 0}, voices: [], env: []};

// ---- the worker: one per album
function checkWorkerEnd(run) {
  if (!run.w) return;
  clearInterval(run.watch);
  try { run.w.terminate(); } catch (err) { /* gone */ }
  run.w = null;
  if (run.wait) { const f = run.wait; run.wait = null; f(null); }
}
function checkSong(run, kind, libs, row) { // → {facts} | {noSound} | {error} | null (stopped, crashed, silent too long)
  if (!run.w) {
    const c = CHIPS[kind], w = run.w = new Worker(new URL("tools/check-worker.mjs" + chipBuster(), S.APP_BASE).href, {type: "module"});
    w.onmessage = e => { const m = e.data || {}; run.last = Date.now(); if (m.opened) return; if (m.code === "load") { run.noWorker = m.error; checkWorkerEnd(run); return; } if (run.wait && m.req === run.req) { const f = run.wait; run.wait = null; f(m); } };
    w.onerror = e => { if (e && e.preventDefault) e.preventDefault(); run.noWorker = "crashed"; checkWorkerEnd(run); };
    run.watch = setInterval(() => { if (Date.now() - run.last > CHECK_SILENT_MS) checkWorkerEnd(run); }, 5000);
    w.postMessage({open: {kind, files: c.files, shared: c.shared || [], own: c.own || [], v: chipBuster(), libs}});
  }
  return new Promise(res => {
    run.req = (run.req || 0) + 1; run.wait = res; run.last = Date.now();
    run.w.postMessage({song: {req: run.req, bytes: row.sound.bytes, slot: row.sound.slot, secs: Math.max(1, Math.min(CHECK_SEC, row.secs || CHECK_SEC)), notes: row.sound.notes}});
  }).then(m => { if (!m && run.noWorker && !run.stopped) throw new Error("the worker: " + run.noWorker); return m; });
}
