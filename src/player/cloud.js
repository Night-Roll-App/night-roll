// src/player/cloud.js (layer 4) — Settings › iCloud in the Retro Player: "Keep my library in iCloud" (nr
// docs/plans/2026-12-04-icloud-sync.md slice 2, with its plan review's changes 4, 7, 11 and 24). The Retro shell's Cloud
// plugin (app-player player/ios/App/App/Cloud/) does the iCloud side; this page only
//  1. hands it each game an import brought in whole: the files openChipAlbum opened (the game's music files, its
//     libraries and playlists — review change 4: one path for every import, zip or folder or loose files), written into
//     the shell's Caches/cloud-out/<token>/ in 4 MB pieces (step 0: one writeFile per big file took the app to 1.37 GB),
//     stage.json last, then Cloud.put; the shell puts the game in iCloud under its set id and drops the staged copy
//  2. draws the switch, the status line and Copy sync report under Settings
//  3. wakes the shell after the Library is on screen and on each return to the app — never on the launch path (change
//     11): with the switch off the shell answers having asked iCloud nothing.
//  4. puts the games already in the Library up too (slice 4, "the backfill"): one game at a time, rebuilt from what this
//     device keeps (the IndexedDB "nsf" record: the music files, a set's library files; a playlist written from the
//     songs' own titles and order), through the same staging as 1. Resumable: the shell remembers which Library folder
//     went up with which songs (Cloud.known), so a relaunch carries on at the next game, and an album that came in just
//     before the app closed (1's queue is memory only) goes up here. Only games in the Library now are read: a removed
//     game's record outlives it, and it is never sent (nor is one removed while it is being written: cloudForget).
//  5. brings games only in iCloud down (slice 3): the shell lists them (Cloud.list, given the Library's folders so a game
//     removed here is recorded as removed first), the Library shows each as a cloud row (title, system, songs, size; a
//     tap downloads), small ones are asked for by themselves (the shell's plan "auto": under 50 MB, 5 GB left free; never
//     one removed here, one that failed, one whose title is already in the Library, nor while the Library is going up),
//     Settings has Download all. The shell copies one game at a time into an import batch (cloud: <set id>); hub.js
//     nativeIncoming imports it quietly and capture.js impQueueRun answers the shell (cloudImported). Removing a game
//     tells the shell (Cloud.remove: a "removed" line, so it never comes back by itself; its iCloud copy stays).
// No Cloud plugin (the web, the DAW, a Retro build without sync): nothing here shows or runs. The switch itself lives in
// the shell (Application Support), so it is a device setting, never song state.
import { S } from "../state.js";
import { sysWord } from "../systems.js";
import { CONSOLE_OF, idbNsfGet, draftStoreKey } from "../platform/storage.js";
import { b64, sha256Hex } from "../platform/export-core.js";
import { songLS } from "../platform/songstore.js";
import { setInfoImpl as setInfo } from "../ui/chrome.js";
import { chipExt, CHIPS } from "../audio/chip.js";
import { playerGames, playerSystemOf, playerCloudPaint } from "./player.js";
import { cloudStateSoon, cloudStateReport } from "./cloud-state.js";

export const CLOUD_PIECE = 4 * 1024 * 1024;
export const CLOUD_STAGE = "cloud-out"; // under the app's Caches (Filesystem directory CACHE): the shell's CloudLibrary.Paths.stage

export function cloudPlugin() {
  const c = typeof window !== "undefined" && window.Capacitor;
  return (c && c.isNativePlatform && c.isNativePlatform() && c.Plugins && c.Plugins.Cloud) || null;
}
function cloudFs() {
  const c = typeof window !== "undefined" && window.Capacitor;
  return (c && c.Plugins && c.Plugins.Filesystem) || null;
}

// ---- the set id's web twin (night-roll-ear CloudSync SetID, format 1; the shell computes it again from the files and
// says so when they differ). A name is the file's own name made safe for a path: NFC, no slash, tab, line break or NUL,
// never "." or "..". Two files of one game with one name: identical bytes are one file, different bytes get " (2)". Names
// are compared without case (iCloud Drive folders, like the phone's, do not tell A.spc from a.spc).
export function cloudName(name) {
  let n = String(name == null ? "" : name).normalize("NFC").replace(/[\/\\\t\n\r\0]/g, "_");
  if (!n || n === "." || n === "..") n = "_" + n;
  return n;
}
export async function cloudGameFiles(files) {
  const out = [], byName = new Map();
  for (const f of files || []) {
    if (!f || !f.bytes) continue;
    const bytes = f.bytes instanceof Uint8Array ? f.bytes : new Uint8Array(f.bytes);
    let name = cloudName(f.name), sha = await sha256Hex(bytes);
    const key = n => n.toLowerCase();
    if (byName.has(key(name))) {
      if (byName.get(key(name)) === sha) continue;
      const dot = name.lastIndexOf("."), stem = dot > 0 ? name.slice(0, dot) : name, ext = dot > 0 ? name.slice(dot) : "";
      let i = 2;
      while (byName.has(key(stem + " (" + i + ")" + ext))) i++;
      name = stem + " (" + i + ")" + ext;
    }
    byName.set(key(name), sha);
    out.push({name, bytes, sha});
  }
  return out;
}
function utf8Cmp(a, b) {
  const x = new TextEncoder().encode(a), y = new TextEncoder().encode(b);
  for (let i = 0; i < Math.min(x.length, y.length); i++) if (x[i] !== y[i]) return x[i] - y[i];
  return x.length - y.length;
}
// files: cloudGameFiles' output ({name, sha}). "<name>\t<sha256>\n" per file, sorted by the names' UTF-8 bytes; the id is
// the first 32 hex characters of that text's sha256. The title is not in it: a rename changes nothing.
export async function cloudSetId(files) {
  const text = files.map(f => [f.name, f.sha]).sort((a, b) => utf8Cmp(a[0], b[0])).map(([n, h]) => n + "\t" + h + "\n").join("");
  return (await sha256Hex(new TextEncoder().encode(text))).slice(0, 32);
}

// ---- 1. a finished game goes up
export function cloudToken() { return "g" + Date.now().toString(36) + "-" + Math.random().toString(36).slice(2, 8); }

// writes one staged game: every file in pieces (writeFile, then appendFile), stage.json last. keep(): asked before each
// piece; false (the game was removed, or iCloud switched off) stops, takes the half-written folder away and returns
// null — nothing is handed over. folder + sig (the Library folder and its songs, cloudGameSig) let the shell remember
// what went up, so the backfill never sends that game again.
export async function cloudStageGame(fs, token, game, keep) {
  const dir = CLOUD_STAGE + "/" + token, list = [];
  const stop = async () => { try { await fs.rmdir({path: dir, directory: "CACHE", recursive: true}); } catch (err) { /* the shell clears what is left */ } return null; };
  for (let i = 0; i < game.files.length; i++) {
    const f = game.files[i], path = dir + "/f" + i;
    if (keep && !keep()) return stop();
    if (!f.bytes.length) await fs.writeFile({path, data: "", directory: "CACHE", recursive: true});
    for (let at = 0; at < f.bytes.length; at += CLOUD_PIECE) {
      if (at && keep && !keep()) return stop();
      const data = b64(f.bytes.subarray(at, Math.min(f.bytes.length, at + CLOUD_PIECE)));
      if (at === 0) await fs.writeFile({path, data, directory: "CACHE", recursive: true});
      else await fs.appendFile({path, data, directory: "CACHE"});
    }
    list.push({name: f.name, path: "f" + i, size: f.bytes.length});
  }
  if (keep && !keep()) return stop();
  const stage = {v: 1, id: game.id, title: game.title, system: game.system, songs: game.songs, files: list};
  if (game.folder) { stage.folder = game.folder; if (game.sig) stage.sig = game.sig; }
  await fs.writeFile({path: dir + "/stage.json", data: JSON.stringify(stage), directory: "CACHE", encoding: "utf8", recursive: true});
  return stage;
}

// A Library folder's songs, as one short text: the keys, sorted, hashed. The same songs give the same sig on every
// launch; a song more (a later import into the same game) gives another, and that game goes up again as a new set
// (plan review change 7: never merged or replaced).
export async function cloudGameSig(keys) {
  const text = (keys || []).map(String).sort().join("\n");
  return (await sha256Hex(new TextEncoder().encode(text))).slice(0, 16);
}
function gameKeys(g) { return g.songs.concat(g.effects || []).map(([, k]) => k); }
function libraryGame(folder) { try { return playerGames().find(g => g.local && g.folder === folder) || null; } catch (err) { return null; } }

// capture.js impQueueRun: an album that came in (a.st "done"). sess.cloudFiles: what openChipAlbum opened. Queued and
// written one game at a time behind the import, never holding it up; the shell is asked whether the switch is on first.
export function cloudAfterImport(sess, a) {
  if (!cloudPlugin() || !sess || !Array.isArray(sess.cloudFiles) || !sess.cloudFiles.length || !a) return false;
  const folder = sess.slug ? (CONSOLE_OF[sess.chip || "nsf"] || "imports") + "/" + sess.slug : ""; // capture.js impDirFor, past "albums/"
  if (folder) { S.cloud.gone.delete(folder); triesForget(folder); } // imported again (after a remove, or set aside): his again, tried afresh
  S.cloud.queue.push({files: sess.cloudFiles, title: String(a.label || ""), system: CONSOLE_OF[sess.chip] || "other", songs: a.ok || 0, folder});
  cloudDrain();
  return true;
}
const cloudUsable = st => !!(st && st.on && (st.state === "ready" || st.state === "starting"));
// The one worker: new imports first, then the old Library a game at a time (the backfill), checking for new imports
// between games. One game's files at a time are in memory, never two.
export async function cloudDrain() {
  const p = cloudPlugin(), fs = cloudFs(), c = S.cloud;
  if (c.busy || !p || !fs) return;
  c.busy = true;
  try {
    for (;;) {
      while (c.queue.length) {
        const st = c.status && c.status.on != null ? c.status : (c.status = await p.status().catch(() => null));
        // off, or iCloud signed out / unavailable: nothing is staged (a second copy of every import would wait in Caches
        // with no end). Those games go up with the backfill once iCloud is there.
        if (!cloudUsable(st)) { c.queue.length = 0; break; }
        const g = c.queue.shift();
        if (g.folder && c.gone.has(g.folder)) continue; // removed before it was written
        try {
          const files = await cloudGameFiles(g.files);
          if (!files.length) continue;
          // the folder is named only with its songs: a folder without a sig would read as "sent" to no plan, and the
          // backfill would send the same game again as a second set
          const lib = g.folder ? libraryGame(g.folder) : null, sig = lib ? await cloudGameSig(gameKeys(lib)) : "";
          const token = cloudToken();
          const keep = () => !(g.folder && c.gone.has(g.folder)) && cloudUsable(c.status);
          const done = await cloudStageGame(fs, token, {...g, folder: sig ? g.folder : "", files, id: await cloudSetId(files), sig}, keep);
          if (done && keep()) await p.put({token});
          else if (done) await cloudUnstageOwn(fs, token); // removed while stage.json was written
        } catch (err) { c.pageError = "a game could not be handed to iCloud: " + (err && err.message || err); }
      }
      if (!c.want) break;
      let more = false;
      try { more = await cloudBackfillStep(p, fs); }
      catch (err) { c.pageError = "the Library backup could not look at the Library: " + (err && err.message || err); c.want = false; c.backfill = null; }
      cloudPaint();
      if (!more) break;
    }
  } finally { c.busy = false; }
  cloudPaint();
  if (!c.want) cloudAutoDownload(); // the Library is up (or there was nothing to send): small games may come down now
}

// ---- 4. the games already in the Library (the backfill)
export const CLOUD_TRY_KEY = "nr-cloud-try"; // localStorage {folder: tries}: device-local bookkeeping, never song state
export const CLOUD_TRIES = 3;
function triesLoad() { try { const t = JSON.parse(localStorage.getItem(CLOUD_TRY_KEY) || "{}"); return t && typeof t === "object" ? t : {}; } catch (err) { return {}; } }
function triesForget(folder) { const t = triesLoad(); if (folder in t) { delete t[folder]; triesSave(t); } }
async function cloudUnstageOwn(fs, token) { try { await fs.rmdir({path: CLOUD_STAGE + "/" + token, directory: "CACHE", recursive: true}); } catch (err) { /* the shell clears what is left */ } }
// look again later (an import running, iCloud behind, the song store not read yet); one timer at a time
function cloudLater(ms) { const c = S.cloud; if (!c.retry) c.retry = setTimeout(() => { c.retry = 0; cloudDrain(); }, ms); }
export const CLOUD_AHEAD = 3; // games staged or uploading before the backfill waits for iCloud: Caches never holds a second Library
function triesSave(t) { try { if (Object.keys(t).length) localStorage.setItem(CLOUD_TRY_KEY, JSON.stringify(t)); else localStorage.removeItem(CLOUD_TRY_KEY); } catch (err) { /* full or private: counted this launch only */ } }

// The music files a Library game came from, rebuilt from this device's record of it ({bytes, tracks, chip, libs} under
// the folder's slug — capture.js impCapture): the whole-soundtrack file (its name from the songs' draft.src, else
// "<slug>.<ext>"), each song's own file (a per-file set, or a set's second file), the set's library files, and a
// playlist written from the songs' titles in the game's order (NSF/GBS: the Zophar line shape parseM3u reads, with no
// length so the other device measures each song as any import does; a per-file set: its file names in order). Nothing
// kept (a MIDI import, a Genesis set, whose files are not stored): []. A music file that is not this kind's (the record
// is keyed by slug alone: another console's game of the same slug wrote it): null — nothing is sent, it is counted.
// Names are final here (cloudName; another file of one name gets " (2)"), so the playlist names what is staged.
// stubOf(key): the song's draft stub, parsed.
export const CLOUD_REBUILT = "# Night Roll Retro Player: rebuilt from the Library (titles and order); not the rip's own playlist";
const sameBytes = (a, b) => { if (a.length !== b.length) return false; for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) return false; return true; };
export function cloudLibraryFiles(game, rec, stubOf) {
  if (!game || !rec || typeof rec !== "object") return [];
  const kind = rec.chip || "nsf", ext = chipExt(kind), slug = String(game.folder || "").split("/").pop() || "game";
  const tracks = rec.tracks && typeof rec.tracks === "object" ? rec.tracks : {};
  const out = [], byName = new Map(), lines = [];
  let bad = false;
  const music = (name, b) => { const chip = CHIPS[kind]; if (chip && chip.magic && !chip.magic(b, name)) bad = true; };
  const add = (name0, bytes, isMusic) => { // → the name it is staged under
    const b = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
    let name = cloudName(name0);
    const key = n => n.toLowerCase();
    if (byName.has(key(name))) {
      if (sameBytes(byName.get(key(name)), b)) return name;
      const dot = name.lastIndexOf("."), stem = dot > 0 ? name.slice(0, dot) : name, x = dot > 0 ? name.slice(dot) : "";
      let i = 2;
      while (byName.has(key(stem + " (" + i + ")" + x))) i++;
      name = stem + " (" + i + ")" + x;
    }
    if (isMusic) music(name, b);
    byName.set(key(name), b); out.push({name, bytes: b});
    return name;
  };
  let wholeName = null, wholeUsed = false;
  for (const [title0, key] of game.songs.concat(game.effects || [])) {
    const base = String(key).split("/").pop().replace(/\.mid$/i, "");
    let tr = tracks[base];
    if (typeof tr === "number") tr = {n: tr};
    if (!tr || typeof tr !== "object") continue;
    const st = stubOf(key) || {};
    const src = typeof st.src === "string" ? st.src : "", hash = src.lastIndexOf("#");
    const file = hash > 0 && /^\d+$/.test(src.slice(hash + 1)) ? src.slice(0, hash) : src;
    const title = String(st.title || title0 || base);
    if (tr.bytes) { const name = add(file || base + ext, tr.bytes, true); lines.push({file: name, n: tr.n || 1, title, own: !tr.vault}); }
    else if (rec.bytes) { wholeUsed = true; if (!wholeName && file) wholeName = file; lines.push({file: null, n: tr.n || 1, title}); }
  }
  if (wholeUsed) wholeName = add(wholeName || slug + ext, rec.bytes, true);
  for (const [name, bytes] of Object.entries(rec.libs && typeof rec.libs === "object" ? rec.libs : {})) if (bytes) add(name, bytes, false);
  if (bad) return null;
  if (!out.length || !lines.length) return [];
  const slotted = kind === "nsf" || kind === "gbs";
  // parseM3u splits "Game - Artist - Title" on " - " outside brackets: NSF re-joins what follows the artist, so only the
  // game's own " - " must go; a GBS title comes first, so its " - " outside brackets must go. His title is kept otherwise.
  const flat = s => String(s).replace(/[\r\n]+/g, " ").replace(/,/g, "\\,");
  const outside = s => { let d = 0, o = ""; for (let i = 0; i < s.length; i++) { const ch = s[i]; if ("([{".includes(ch)) d++; else if (")]}".includes(ch)) d = Math.max(0, d - 1); if (!d && s.startsWith(" - ", i)) { o += " – "; i += 2; continue; } o += ch; } return o; };
  const gameT = flat(game.title).replace(/ - /g, " – ");
  const text = CLOUD_REBUILT + "\n" + (slotted
    ? lines.map(l => (l.file || wholeName) + "::" + kind.toUpperCase() + "," + (kind === "gbs" ? l.n - 1 : l.n) + "," +
        (kind === "gbs" ? outside(flat(l.title)) + " -  - " + gameT : gameT + " -  - " + flat(l.title)) + ",0:00:00,,").join("\n")
    : lines.filter(l => l.own).map(l => l.file).join("\n")) + "\n";
  add(slug + ".m3u", new TextEncoder().encode(text), false);
  return out;
}

// What to send: every Library game made by an import (local, a capture) whose folder + songs the shell has not taken
// yet, nor holds staged; a game tried CLOUD_TRIES times without finishing (the app killed while it was written: a big
// game on a small phone) is set aside and said in the report — it goes up when it is imported again.
export async function cloudBackfillPlan(p) {
  const k = await p.known({clean: true});
  const sent = (k && k.sent && typeof k.sent === "object") ? k.sent : {}, staged = new Set((k && k.staged) || []);
  const refused = (k && k.refused && typeof k.refused === "object") ? k.refused : {};
  const tries = triesLoad(), todo = [];
  let setAside = 0, refusedN = 0;
  for (const g of playerGames()) {
    if (!g.local || !g.folder || S.cloud.gone.has(g.folder) || !cloudImportFolder(g.folder)) continue; // a MIDI folder keeps no files
    const sig = await cloudGameSig(gameKeys(g));
    if (sent[g.folder] === sig || staged.has(g.folder)) continue;
    if (refused[g.folder] === sig) { refusedN++; continue; } // the shell could not take these songs as written: not again
    if ((+tries[g.folder] || 0) >= CLOUD_TRIES) { setAside++; continue; }
    todo.push({folder: g.folder, sig});
  }
  todo.sort((a, b) => (a.folder < b.folder ? -1 : a.folder > b.folder ? 1 : 0));
  return {total: todo.length, done: 0, sent: 0, noFiles: 0, notTheirs: 0, setAside, refused: refusedN, failed: 0, todo};
}
// One game of the backfill. true: look again (more to do); false: finished, stopped, or waiting for a later wake.
export async function cloudBackfillStep(p, fs) {
  const c = S.cloud;
  if (typeof p.known !== "function") { c.want = false; return false; } // a shell from before slice 4
  if (!cloudUsable(c.status)) { c.want = false; c.backfill = null; return false; }
  if (S.impQueue && !S.impQueue.done) { cloudLater(10000); return false; } // an import is running: its own albums go up through 1
  if (!songLS.ready()) { cloudLater(5000); return false; } // the Library is not read yet: "absent" would mean "not known"
  // iCloud as it is now, before each game: signed out mid-run stops; iCloud behind (games staged or not confirmed yet)
  // waits, so the Library is never copied into Caches faster than it goes up
  const st = await p.status().catch(() => null);
  if (st) c.status = st;
  if (!cloudUsable(c.status)) { c.want = false; c.backfill = null; return false; }
  if ((c.status.waiting || 0) + (c.status.uploading || 0) >= CLOUD_AHEAD) { cloudLater(15000); return false; }
  if (!c.backfill || !c.backfill.todo) c.backfill = await cloudBackfillPlan(p);
  const b = c.backfill, item = b.todo.shift();
  if (!item) { b.todo = null; c.want = false; return false; }
  const g = libraryGame(item.folder);
  if (!g || c.gone.has(item.folder) || (await cloudGameSig(gameKeys(g))) !== item.sig) { b.done++; return true; } // removed or changed since the plan: the next plan sees it as it is
  const tries = triesLoad();
  tries[item.folder] = (+tries[item.folder] || 0) + 1; triesSave(tries); // before the record is read: a kill while it is written counts
  let token = "";
  try {
    let rec = await idbNsfGet(g.folder.split("/").pop());
    // the record is keyed by the slug alone: one whose chip files under another console is that game's, not this one's
    if (rec && g.folder.split("/")[0] !== "imports" && (CONSOLE_OF[rec.chip || "nsf"] || "") !== g.folder.split("/")[0]) rec = null;
    const raw = cloudLibraryFiles(g, rec, key => { try { return JSON.parse(songLS.getItem(draftStoreKey(key)) || "null"); } catch (err) { return null; } });
    const files = raw && raw.length ? await cloudGameFiles(raw) : [];
    if (raw === null) b.notTheirs++;
    else if (!files.length) b.noFiles++;
    else {
      token = cloudToken();
      const keep = () => !c.gone.has(item.folder) && cloudUsable(c.status);
      const songs = g.songs.length + (g.effects || []).length;
      const done = await cloudStageGame(fs, token, {files, id: await cloudSetId(files), title: g.title, system: cloudSystemOf(g.folder), songs, folder: item.folder, sig: item.sig}, keep);
      if (done && keep()) { await p.put({token}); b.sent++; }
      else if (done) await cloudUnstageOwn(fs, token);
    }
    triesForget(item.folder);
  } catch (err) {
    b.failed++;
    if (token) await cloudUnstageOwn(fs, token); // half written: not left in Caches until the next plan
    c.pageError = "a game already in the Library could not be handed to iCloud: " + (err && err.message || err);
  }
  b.done++;
  return true;
}
// a Library folder an import of console files made (capture.js impDirFor: albums/<console>/ or the legacy imports/)
export function cloudImportFolder(folder) { const top = String(folder || "").split("/")[0]; return top === "imports" || Object.values(CONSOLE_OF).includes(top); }
// The system word stage.json carries: the one a new import sends (CONSOLE_OF's value is the Library folder's top)
export function cloudSystemOf(folder) { const top = String(folder || "").split("/")[0]; return Object.values(CONSOLE_OF).includes(top) ? top : "other"; }
// player.js playerRemoveGame: the game leaves this device, so nothing of it starts going up now — not a queued import,
// not a staged copy the shell has not put up yet (Cloud.unstage), not the backfill's game being written. What is
// already in iCloud stays (plan Q5).
export function cloudForget(folder) {
  if (!folder) return;
  const c = S.cloud;
  c.gone.add(folder);
  triesForget(folder);
  c.queue = c.queue.filter(g => g.folder !== folder);
  const p = cloudPlugin();
  if (p && typeof p.remove === "function") p.remove({folder}).then(() => cloudRowsRefresh()).catch(() => { /* the shell answers next time */ });
  else if (p && typeof p.unstage === "function") p.unstage({folder}).catch(() => { /* the shell answers next time */ });
}

// ---- 2. Settings › iCloud
// bf: the backfill ({total, done, todo}), shown while it runs: "3 of 212" counts the games handled, sent or not
export function cloudStatusLine(st, pending, bf) {
  if (!st) return "Checking iCloud…";
  if (!st.on) return "Off — your library stays on this device only.";
  if (st.state === "starting") return "Starting…";
  if (st.state === "signedOut") return "Not signed in to iCloud — sign in under Settings › your name, then come back.";
  if (st.state === "unavailable") return "iCloud isn't available for Retro Player here — check Settings › your name › iCloud › iCloud Drive.";
  if (st.importing) return "Bringing a game in from iCloud…" + cloudMore((st.downloads || 1) - 1);
  if (st.downloads && st.dlOf) return "Downloading from iCloud · " + cloudMB(st.dlDone || 0, st.dlOf) + " of " + cloudMB(st.dlOf) + " MB…" + cloudMore(st.downloads - 1);
  if (st.downloads) return "Waiting for iCloud to send " + st.downloads + " game" + (st.downloads === 1 ? "" : "s") + "…";
  if (bf && bf.todo && bf.total && bf.done < bf.total) return "Putting your Library in iCloud · " + bf.done + " of " + bf.total + " game" + (bf.total === 1 ? "" : "s") + "…";
  const sending = (st.waiting || 0) + (st.uploading || 0) + (pending || 0);
  if (sending) return "Sending " + sending + " game" + (sending === 1 ? "" : "s") + " to iCloud…";
  const n = st.gamesInCloud || 0;
  return n ? "Everything is in iCloud · " + n + " game" + (n === 1 ? "" : "s") : "On — your games go to iCloud as they come in.";
}
// megabytes as the rows and the line say them: one decimal under 100 MB ("1.5", "12.4"), whole above ("180"). of: the
// number the pair is read against (3.0 of 12.4)
export function cloudMB(bytes, of) { const mb = (+bytes || 0) / 1e6, ref = of == null ? mb : (+of || 0) / 1e6; return ref < 100 ? mb.toFixed(1) : String(Math.round(mb)); }
function cloudMore(n) { return n > 0 ? " (" + n + " more waiting)" : ""; }
function cloudLineNow() { const c = S.cloud; return cloudStatusLine(c.status, c.queue.length + (c.busy && !(c.backfill && c.backfill.todo) ? 1 : 0), c.backfill); }
// the page's own lines under the shell's report: the backfill's counts, never a game's name
export function cloudBackfillReport(b) {
  if (!b) return "Library backup: not started on this launch";
  return "Library backup: " + b.done + " of " + b.total + " handled this launch, " + b.sent + " sent, " + b.noFiles + " with no files kept on this device (MIDI or " + sysWord("genesis.long") + "), " + b.failed + " failed" +
    (b.notTheirs ? "\nkept files not that game's (another game of the same name wrote them; not sent): " + b.notTheirs : "") +
    (b.refused ? "\nrefused by iCloud as written (not sent again until the game changes): " + b.refused : "") +
    (b.setAside ? "\nset aside after " + CLOUD_TRIES + " tries (they go up when imported again): " + b.setAside : "");
}
function cloudPaint() {
  const el = typeof document !== "undefined" && document.getElementById("pcloudline");
  if (el) el.textContent = cloudLineNow();
  const err = typeof document !== "undefined" && document.getElementById("pclouderr");
  if (err) { const e = (S.cloud.status && S.cloud.status.lastError) || S.cloud.pageError || ""; err.textContent = e ? "Last problem: " + e : ""; err.style.display = e ? "" : "none"; }
}
export async function cloudRefresh() {
  const p = cloudPlugin();
  if (!p) return null;
  try { S.cloud.status = await p.status(); } catch (err) { /* the shell answers next time */ }
  cloudPaint();
  return S.cloud.status;
}
export async function cloudSetOn(on) {
  const p = cloudPlugin();
  if (!p) throw new Error("iCloud is only in the Retro Player app on iPhone and iPad");
  S.cloud.status = await p.setOn({on: !!on});
  if (!on) { S.cloud.queue.length = 0; S.cloud.want = false; S.cloud.backfill = null; }
  else { cloudBackfillWant(); cloudStateSoon(); }
  cloudPaint();
  return S.cloud.status;
}
export async function cloudReport() {
  const p = cloudPlugin();
  if (!p) throw new Error("iCloud is only in the Retro Player app on iPhone and iPad");
  const r = await p.report();
  return String((r && r.text) || "") + "\n" + cloudBackfillReport(S.cloud.backfill) + "\n" + cloudStateReport(S.cloud.stateLast);
}
// on and iCloud there: the old Library is looked over (again) by the worker
function cloudBackfillWant() {
  const c = S.cloud;
  if (!cloudUsable(c.status) || c.status.state !== "ready") return;
  if (!c.backfill || !c.backfill.todo) { c.want = true; c.backfill = null; }
  cloudDrain();
}

// the Settings tab's block (player.js renderSettings); nothing without the plugin. rerender: the sheet's own render.
export function cloudSettingsBlock(body, rerender) {
  if (!cloudPlugin()) return false;
  const st = S.cloud.status;
  const h = document.createElement("div"); h.className = "pshead"; h.textContent = "ICLOUD · keep my library in iCloud";
  body.appendChild(h);
  const seg = document.createElement("div"); seg.className = "seg2 pscloud"; seg.setAttribute("role", "group"); seg.setAttribute("aria-label", "Keep my library in iCloud");
  const on = !!(st && st.on);
  for (const [want, label] of [[false, "Off"], [true, "On"]]) {
    const b = document.createElement("button"); b.type = "button"; b.textContent = label; b.id = want ? "pcloudon" : "pcloudoff";
    b.classList.toggle("on", on === want); b.setAttribute("aria-pressed", String(on === want));
    b.addEventListener("click", () => {
      if (on === want) return;
      cloudSetOn(want).then(() => { setInfo(want ? "iCloud on — your games go to your iCloud, one at a time" : "iCloud off — nothing more goes up; what is in iCloud stays"); rerender(); })
        .catch(err => setInfo("couldn't change iCloud: " + (err && err.message || err)));
    });
    seg.appendChild(b);
  }
  body.appendChild(seg);
  const line = document.createElement("p"); line.className = "meta pstatus"; line.id = "pcloudline"; line.setAttribute("aria-live", "polite");
  line.textContent = cloudLineNow();
  body.appendChild(line);
  const err = document.createElement("p"); err.className = "meta pstatus"; err.id = "pclouderr";
  const e = (st && st.lastError) || S.cloud.pageError || "";
  err.textContent = e ? "Last problem: " + e : ""; err.style.display = e ? "" : "none";
  body.appendChild(err);
  const how = document.createElement("p"); how.className = "meta pstatus";
  how.textContent = "Your games are also kept in your own private iCloud, so they are not lost with this device: each game you import, and the games already in your Library, one at a time while the app is open. It counts against your iCloud storage. Nothing is shared and only you can see it. Removing a game here never removes it from iCloud, and switching this off keeps what is already there. Games from your other iPhone or iPad show in the Library with a cloud mark: small ones come in by themselves, a tap brings in any other. Your loop count, fade, sound-effects choices, By system / A–Z and the Song / Effect marks you set follow you to your other iPhone or iPad too (the newest change wins; repeat, shuffle and Up next stay on each device).";
  body.appendChild(how);
  const all = cloudDownloadAllIds();
  if (all.length) {
    const dl = document.createElement("button"); dl.type = "button"; dl.id = "pclouddlall";
    dl.textContent = "Download all · " + all.length + " game" + (all.length === 1 ? "" : "s");
    dl.addEventListener("click", () => {
      cloudDownloadAll().then(n => { setInfo(n ? "asked iCloud for " + n + " game" + (n === 1 ? "" : "s") + " — they come in one at a time" : "nothing to download"); rerender(); })
        .catch(err => setInfo("couldn't ask iCloud: " + (err && err.message || err)));
    });
    body.appendChild(dl);
  }
  const rep = document.createElement("button"); rep.type = "button"; rep.id = "pcloudreport"; rep.textContent = "Copy sync report";
  const pre = document.createElement("pre"); pre.className = "pscloudreport"; pre.id = "pcloudreporttext"; pre.style.display = "none";
  rep.addEventListener("click", () => {
    cloudReport().then(text => {
      pre.textContent = text; pre.style.display = "";
      const copy = navigator.clipboard && navigator.clipboard.writeText ? navigator.clipboard.writeText(text) : Promise.reject(new Error("no clipboard"));
      copy.then(() => setInfo("sync report copied — paste it, or send a screenshot of it"), () => setInfo("sync report below — send a screenshot of it"));
    }).catch(e => setInfo("couldn't make the report: " + (e && e.message || e)));
  });
  body.append(rep, pre);
  cloudPaint();
  cloudPollWhileOpen();
  return true;
}
// while Settings is on screen, the status line follows the shell every 2 s
function cloudPollWhileOpen() {
  if (S.cloud.poll) return;
  S.cloud.poll = setInterval(() => {
    const sheet = document.getElementById("playersheet"), line = document.getElementById("pcloudline");
    if (!sheet || !sheet.classList.contains("on") || S.player.tab !== "settings" || !line) { clearInterval(S.cloud.poll); S.cloud.poll = 0; return; }
    cloudRefresh();
  }, 2000);
  cloudRefresh();
}

// ---- 3. after the Library is on screen, and on each return to the app
export async function cloudWake() {
  const p = cloudPlugin();
  if (!p) return null;
  const held = cloudHeldId();
  if (held) cloudHoldSay(held.id, held.batch); // back from the background: before the shell's timeout can look (timers sleep there)
  try { S.cloud.status = await p.start(); } catch (err) { return null; }
  cloudPaint();
  cloudAnswersReplay();
  if (S.cloud.queue.length) cloudDrain();
  cloudBackfillWant();
  await cloudRowsRefresh();
  cloudStateSoon(); // slice 8: loop points, marks and prefs from his other devices
  return S.cloud.status;
}
export function initCloud1() { // player.js initPlayer1, player edition only
  if (!cloudPlugin()) return;
  setTimeout(cloudWake, 3000);
  if (typeof document !== "undefined" && document.addEventListener) document.addEventListener("visibilitychange", () => { if (document.visibilityState === "visible") cloudWake(); });
  const p = cloudPlugin();
  if (p && typeof p.addListener === "function") try { p.addListener("change", () => { cloudRowsRefresh(); }); } catch (err) { /* an older shell */ }
  // the folder stand-in (and a quiet iCloud) sends no "change": look again every minute while the app is on screen
  setInterval(() => { if (typeof document === "undefined" || document.visibilityState !== "hidden") { cloudRowsRefresh(); cloudStateSoon(); } }, 60000);
}

// ---- 5. games only in iCloud (slice 3)
// The shell's rows, again: with the Library's folders once the song store is read (the shell records a folder that went
// up from here and is gone now as removed — slice 2's leftover — before anything is planned), never before.
export async function cloudRowsRefresh() {
  const p = cloudPlugin(), c = S.cloud;
  if (!p || typeof p.list !== "function") return null;
  if (!cloudUsable(c.status) || c.status.state !== "ready") { if (c.rows) { c.rows = null; cloudRowsPaint(); } return null; }
  const args = songLS.ready() ? {folders: playerGames().filter(g => g.local && g.folder).map(g => g.folder)} : {};
  let r;
  try { r = await p.list(args); } catch (err) { return c.rows; }
  c.rows = Array.isArray(r && r.rows) ? r.rows : [];
  cloudAutoDownload();
  cloudRowsPaint();
  // a game on its way: the status (bytes) and the rows follow it every 3 s until it is in
  if (c.rows.some(x => x.state && x.state !== "failed") && !c.libPoll) c.libPoll = setTimeout(() => { c.libPoll = 0; cloudRefresh().then(cloudRowsRefresh); }, 3000);
  return c.rows;
}
const titleKey = (system, title) => system + "|" + String(title || "").toLowerCase().replace(/[^a-z0-9]+/g, "");
export function cloudSystemLabel(system) { return playerSystemOf("albums/" + String(system || "") + "/x/x.mid") || "Other"; }
// the shell's "auto" rows, asked for — not while the old Library is still going up (a game of his not sent yet would come
// down again as a second copy), and never one whose title is already in his Library on that system (the same game
// imported on two devices before sync: a tap, his choice)
function cloudAutoDownload() {
  const c = S.cloud, p = cloudPlugin();
  if (!p || !c.rows || c.want || (c.backfill && c.backfill.todo) || !songLS.ready()) return;
  const mine = new Set(playerGames().filter(g => g.local).map(g => titleKey(g.system, g.title)));
  const ids = c.rows.filter(r => r.plan === "auto" && !r.state && !mine.has(titleKey(cloudSystemLabel(r.system), r.title))).map(r => r.id);
  if (ids.length) cloudDownload(ids);
}
export async function cloudDownload(ids) {
  const p = cloudPlugin();
  if (!p || typeof p.download !== "function") throw new Error("this Retro Player cannot bring games in from iCloud yet");
  if (!ids.length) return 0;
  try { const st = await p.download({ids}); if (st && st.on != null) S.cloud.status = st; } finally { cloudPaint(); }
  await cloudRowsRefresh();
  return ids.length;
}
// Settings › Download all: every game only in iCloud, except the ones removed here (each of those comes back by its own
// tap) and the ones already on their way
export function cloudDownloadAllIds() { return (S.cloud.rows || []).filter(r => r.plan !== "removed" && (!r.state || r.state === "failed")).map(r => r.id); }
export function cloudDownloadAll() { return cloudDownload(cloudDownloadAllIds()); }
// The page's answer for a game the shell handed over (capture.js impQueueRun; hub.js when it never got that far):
// ok, with the Library folder it made and that folder's songs (cloudGameSig, as the backfill knows a game sent).
// Kept until the shell has it (CLOUD_ANSWER_KEY): a page reload or a kill between the import's end and the answer would
// leave the shell holding that game (one at a time: nothing more comes down); cloudWake sends what is left.
export const CLOUD_ANSWER_KEY = "nr-cloud-answers"; // localStorage {id: {ok, folder}}: device-local bookkeeping, never song state
function answersLoad() { try { const t = JSON.parse(localStorage.getItem(CLOUD_ANSWER_KEY) || "{}"); return t && typeof t === "object" ? t : {}; } catch (err) { return {}; } }
function answersSave(t) { try { if (Object.keys(t).length) localStorage.setItem(CLOUD_ANSWER_KEY, JSON.stringify(t)); else localStorage.removeItem(CLOUD_ANSWER_KEY); } catch (err) { /* full or private: this launch only */ } }
// While a game from iCloud is the page's (waiting behind an import of his, importing, or resumed), the shell is told every
// 5 minutes, and on each return to the app (cloudWake), that the page still holds it (Cloud.holding): its 30-minute
// timeout, for a page that lost a game before keeping it, never hands that game over a second time, nor clears its
// hand-over folder, under a long wait or import. live(): still the page's; the reminders stop when it says no.
export const CLOUD_HOLD_MS = 5 * 60 * 1000;
// batch: the hand-over this page holds — the shell ignores a word about an earlier hand-over of the same game (code review 8)
function cloudHoldSay(id, batch) {
  const p = cloudPlugin();
  if (!p || typeof p.holding !== "function") return;
  try { p.holding({id: String(id), ...(batch ? {batch: String(batch)} : {})}).catch(() => { /* an older shell: its timeout stands */ }); } catch (err) { /* same */ }
}
export function cloudHolding(id, live, batch) {
  if (!id || !cloudPlugin()) return;
  const next = () => setTimeout(() => { if (!live()) return; cloudHoldSay(id, batch); next(); }, CLOUD_HOLD_MS);
  cloudHoldSay(id, batch);
  next();
}
// the game from iCloud the page holds now: its queue (resumed too), or one waiting to take the queue
function cloudHeldId() {
  const q = S.impQueue;
  if (q && !q.done && q.cloud) return {id: q.cloud, batch: q.batch || null};
  return S.impCloudIn && S.impCloudIn.id ? {id: S.impCloudIn.id, batch: S.impCloudIn.batch || null} : null;
}
// batch: the hand-over this answer is for (the shell drops an answer for an earlier hand-over of the same game: a late or
// replayed one would otherwise clear the current one's hold — code review 8)
export function cloudImported(id, ok, folder, batch) {
  const p = cloudPlugin();
  if (!id) return;
  id = String(id);
  S.cloud.said.add(id);
  if (!p || typeof p.imported !== "function") return;
  const t = answersLoad(); t[id] = {ok: !!ok, folder: folder || "", ...(batch ? {batch: String(batch)} : {})}; answersSave(t);
  cloudAnswerSend(p, id, !!ok, folder || "", batch ? String(batch) : "");
}
function cloudAnswerSend(p, id, ok, folder, batch) {
  const lib = ok && folder ? libraryGame(folder) : null;
  return (lib ? cloudGameSig(gameKeys(lib)) : Promise.resolve(""))
    .then(sig => p.imported({id, ok, ...(lib && sig ? {folder, sig} : {}), ...(batch ? {batch} : {})}))
    .then(st => {
      const t = answersLoad(); if (t[id] && (t[id].batch || "") === batch) { delete t[id]; answersSave(t); } // a newer answer for a later hand-over stays
      if (st && st.on != null) S.cloud.status = st;
      cloudPaint();
      if (ok) cloudStateSoon(); // a game came in: his marks and loop points for it
      return cloudRowsRefresh();
    })
    .catch(() => { /* kept: sent again at the next wake */ });
}
function cloudAnswersReplay() {
  const p = cloudPlugin();
  if (!p || typeof p.imported !== "function") return;
  for (const [id, a] of Object.entries(answersLoad())) cloudAnswerSend(p, id, !!(a && a.ok), (a && a.folder) || "", (a && a.batch) || "");
}
// a cloud row's grey line: what it is, then what a tap does or what is happening
export function cloudRowLine(r, dev, st) {
  const what = cloudSystemLabel(r.system) + " · " + r.songs + " song" + (r.songs === 1 ? "" : "s") + " · " + cloudMB(r.size) + " MB";
  let doing;
  if (r.state === "importing") doing = "Bringing it in…";
  else if (r.state === "downloading" && st && st.dlOf) doing = "Downloading · " + cloudMB(st.dlDone || 0, st.dlOf) + " of " + cloudMB(st.dlOf) + " MB";
  else if (r.state === "queued" || r.state === "downloading") doing = "Waiting for iCloud…";
  else if (r.state === "failed") doing = "Couldn't bring it in — tap to try again";
  else if (r.plan === "removed") doing = "Removed from this " + (dev || "device") + " — tap to bring it back";
  else doing = "Download · " + cloudMB(r.size) + " MB";
  return {what, doing};
}
// the rows the Library shows now: a search keeps those whose title has it
export function cloudRowsShown(search) {
  const q = String(search || "").trim().toLowerCase();
  return (S.cloud.rows || []).filter(r => !q || String(r.title).toLowerCase().includes(q)).slice().sort((a, b) => String(a.title).localeCompare(String(b.title), undefined, {numeric: true, sensitivity: "base"}));
}
export function cloudRowTap(r) {
  if (r.state && r.state !== "failed") { setInfo("it's on its way from iCloud"); return; }
  cloudDownload([r.id]).then(() => setInfo("asked iCloud for it — it comes in by itself, nothing opens"), err => setInfo("couldn't ask iCloud: " + (err && err.message || err)));
}
// only the cloud section is redrawn when the rows change (the Library list under his finger stays as it is)
function cloudRowsPaint() {
  const c = S.cloud, st = c.status || {};
  const sig = JSON.stringify([c.rows, st.dlDone, st.dlOf, st.importing]);
  if (sig === c.rowsSig) return;
  c.rowsSig = sig;
  try { playerCloudPaint(); } catch (err) { /* no Library on screen */ }
}
