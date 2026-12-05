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
// No Cloud plugin (the web, the DAW, a Retro build without sync): nothing here shows or runs. The switch itself lives in
// the shell (Application Support), so it is a device setting, never song state.
import { S } from "../state.js";
import { CONSOLE_OF, idbNsfGet, draftStoreKey } from "../platform/storage.js";
import { b64, sha256Hex } from "../platform/export-core.js";
import { songLS } from "../platform/songstore.js";
import { setInfoImpl as setInfo } from "../ui/chrome.js";
import { chipExt } from "../audio/chip.js";
import { playerGames } from "./player.js";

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
  if (folder) S.cloud.gone.delete(folder); // imported again after a remove: it is his again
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
          const lib = g.folder ? libraryGame(g.folder) : null, sig = lib ? await cloudGameSig(gameKeys(lib)) : "";
          const token = cloudToken();
          const done = await cloudStageGame(fs, token, {...g, files, id: await cloudSetId(files), sig}, () => !(g.folder && c.gone.has(g.folder)) && cloudUsable(c.status));
          if (done) await p.put({token});
        } catch (err) { c.pageError = "a game could not be handed to iCloud: " + (err && err.message || err); }
      }
      if (!c.want) break;
      const more = await cloudBackfillStep(p, fs);
      cloudPaint();
      if (!more) break;
    }
  } finally { c.busy = false; }
  cloudPaint();
}

// ---- 4. the games already in the Library (the backfill)
export const CLOUD_TRY_KEY = "nr-cloud-try"; // localStorage {folder: tries}: device-local bookkeeping, never song state
export const CLOUD_TRIES = 3;
function triesLoad() { try { const t = JSON.parse(localStorage.getItem(CLOUD_TRY_KEY) || "{}"); return t && typeof t === "object" ? t : {}; } catch (err) { return {}; } }
function triesSave(t) { try { if (Object.keys(t).length) localStorage.setItem(CLOUD_TRY_KEY, JSON.stringify(t)); else localStorage.removeItem(CLOUD_TRY_KEY); } catch (err) { /* full or private: counted this launch only */ } }

// The music files a Library game came from, rebuilt from this device's record of it ({bytes, tracks, chip, libs} under
// the folder's slug — capture.js impCapture): the whole-soundtrack file (its name from the songs' draft.src, else
// "<slug>.<ext>"), each song's own file (a per-file set, or a set's second file), the set's library files, and a
// playlist written from the songs' titles in the game's order (NSF/GBS: the Zophar line shape parseM3u reads, with no
// length so the other device measures each song as any import does; a per-file set: its file names in order). Nothing
// kept (a MIDI import, a Genesis set, whose files are not stored): []. stubOf(key): the song's draft stub, parsed.
export function cloudLibraryFiles(game, rec, stubOf) {
  if (!game || !rec || typeof rec !== "object") return [];
  const kind = rec.chip || "nsf", ext = chipExt(kind), slug = String(game.folder || "").split("/").pop() || "game";
  const tracks = rec.tracks && typeof rec.tracks === "object" ? rec.tracks : {};
  const out = [], names = new Set(), lines = [];
  const add = (name, bytes) => { if (!bytes || names.has(name.toLowerCase())) return; names.add(name.toLowerCase()); out.push({name, bytes}); };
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
    if (tr.bytes) { const name = file || base + ext; add(name, tr.bytes); lines.push({file: name, n: tr.n || 1, title, own: !tr.vault}); }
    else if (rec.bytes) { wholeUsed = true; if (!wholeName && file) wholeName = file; lines.push({file: null, n: tr.n || 1, title}); }
  }
  if (wholeUsed) { wholeName = wholeName || slug + ext; add(wholeName, rec.bytes); }
  for (const [name, bytes] of Object.entries(rec.libs && typeof rec.libs === "object" ? rec.libs : {})) add(name, bytes);
  if (!out.length || !lines.length) return [];
  const slotted = kind === "nsf" || kind === "gbs";
  const clean = s => String(s).replace(/[\r\n]+/g, " ").replace(/ - /g, " – ").replace(/,/g, "\\,");
  const text = slotted
    ? lines.map(l => (l.file || wholeName) + "::" + kind.toUpperCase() + "," + (kind === "gbs" ? l.n - 1 : l.n) + "," +
        (kind === "gbs" ? clean(l.title) + " -  - " + clean(game.title) : clean(game.title) + " -  - " + clean(l.title)) + ",0:00:00,,").join("\n") + "\n"
    : lines.filter(l => l.own).map(l => l.file).join("\n") + "\n";
  add(slug + ".m3u", new TextEncoder().encode(text));
  return out;
}

// What to send: every Library game made by an import (local, a capture) whose folder + songs the shell has not taken
// yet, nor holds staged; a game tried CLOUD_TRIES times without finishing (the app killed while it was written: a big
// game on a small phone) is set aside and said in the report — it goes up when it is imported again.
export async function cloudBackfillPlan(p) {
  const k = await p.known({clean: true});
  const sent = (k && k.sent && typeof k.sent === "object") ? k.sent : {}, staged = new Set((k && k.staged) || []);
  const tries = triesLoad(), todo = [];
  let setAside = 0;
  for (const g of playerGames()) {
    if (!g.local || !g.folder || S.cloud.gone.has(g.folder) || !cloudImportFolder(g.folder)) continue; // a MIDI folder keeps no files
    const sig = await cloudGameSig(gameKeys(g));
    if (sent[g.folder] === sig || staged.has(g.folder)) continue;
    if ((+tries[g.folder] || 0) >= CLOUD_TRIES) { setAside++; continue; }
    todo.push({folder: g.folder, sig});
  }
  todo.sort((a, b) => (a.folder < b.folder ? -1 : a.folder > b.folder ? 1 : 0));
  return {total: todo.length, done: 0, sent: 0, noFiles: 0, setAside, failed: 0, todo};
}
// One game of the backfill. true: look again (more to do); false: finished, stopped, or waiting for a later wake.
export async function cloudBackfillStep(p, fs) {
  const c = S.cloud;
  if (typeof p.known !== "function") { c.want = false; return false; } // a shell from before slice 4
  if (!cloudUsable(c.status)) { c.want = false; c.backfill = null; return false; }
  if (S.impQueue && !S.impQueue.done) return false; // an import is running: its own albums go up through 1; this waits for the next wake
  if (!songLS.ready()) { if (!c.retry) c.retry = setTimeout(() => { c.retry = 0; cloudDrain(); }, 5000); return false; } // the Library is not read yet: "absent" would mean "not known"
  if (!c.backfill || !c.backfill.todo) c.backfill = await cloudBackfillPlan(p);
  const b = c.backfill, item = b.todo.shift();
  if (!item) { b.todo = null; c.want = false; return false; }
  const g = libraryGame(item.folder);
  if (!g || c.gone.has(item.folder) || (await cloudGameSig(gameKeys(g))) !== item.sig) { b.done++; return true; } // removed or changed since the plan: the next plan sees it as it is
  const tries = triesLoad();
  tries[item.folder] = (+tries[item.folder] || 0) + 1; triesSave(tries); // before the record is read: a kill while it is written counts
  try {
    let rec = await idbNsfGet(g.folder.split("/").pop());
    // the record is keyed by the slug alone: one whose chip files under another console is that game's, not this one's
    if (rec && g.folder.split("/")[0] !== "imports" && (CONSOLE_OF[rec.chip || "nsf"] || "") !== g.folder.split("/")[0]) rec = null;
    const raw = cloudLibraryFiles(g, rec, key => { try { return JSON.parse(songLS.getItem(draftStoreKey(key)) || "null"); } catch (err) { return null; } });
    const files = raw.length ? await cloudGameFiles(raw) : [];
    if (!files.length) b.noFiles++;
    else {
      const token = cloudToken();
      const keep = () => !c.gone.has(item.folder) && cloudUsable(c.status);
      const songs = g.songs.length + (g.effects || []).length;
      const done = await cloudStageGame(fs, token, {files, id: await cloudSetId(files), title: g.title, system: cloudSystemOf(g.folder), songs, folder: item.folder, sig: item.sig}, keep);
      if (done && keep()) { await p.put({token}); b.sent++; }
      else if (done) { try { await fs.rmdir({path: CLOUD_STAGE + "/" + token, directory: "CACHE", recursive: true}); } catch (err) { /* cleared by the shell */ } }
    }
    const t = triesLoad(); delete t[item.folder]; triesSave(t);
  } catch (err) {
    b.failed++;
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
  c.queue = c.queue.filter(g => g.folder !== folder);
  const p = cloudPlugin();
  if (p && typeof p.unstage === "function") p.unstage({folder}).catch(() => { /* the shell answers next time */ });
}

// ---- 2. Settings › iCloud
// bf: the backfill ({total, done, todo}), shown while it runs: "3 of 212" counts the games handled, sent or not
export function cloudStatusLine(st, pending, bf) {
  if (!st) return "Checking iCloud…";
  if (!st.on) return "Off — your library stays on this device only.";
  if (st.state === "starting") return "Starting…";
  if (st.state === "signedOut") return "Not signed in to iCloud — sign in under Settings › your name, then come back.";
  if (st.state === "unavailable") return "iCloud isn't available for Retro Player here — check Settings › your name › iCloud › iCloud Drive.";
  if (bf && bf.todo && bf.total && bf.done < bf.total) return "Putting your Library in iCloud · " + bf.done + " of " + bf.total + " game" + (bf.total === 1 ? "" : "s") + "…";
  const sending = (st.waiting || 0) + (st.uploading || 0) + (pending || 0);
  if (sending) return "Sending " + sending + " game" + (sending === 1 ? "" : "s") + " to iCloud…";
  const n = st.gamesInCloud || 0;
  return n ? "Everything is in iCloud · " + n + " game" + (n === 1 ? "" : "s") : "On — your games go to iCloud as they come in.";
}
function cloudLineNow() { const c = S.cloud; return cloudStatusLine(c.status, c.queue.length + (c.busy && !(c.backfill && c.backfill.todo) ? 1 : 0), c.backfill); }
// the page's own lines under the shell's report: the backfill's counts, never a game's name
export function cloudBackfillReport(b) {
  if (!b) return "Library backup: not started on this launch";
  return "Library backup: " + b.done + " of " + b.total + " handled this launch, " + b.sent + " sent, " + b.noFiles + " with no files kept on this device (MIDI or Genesis), " + b.failed + " failed" +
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
  else cloudBackfillWant();
  cloudPaint();
  return S.cloud.status;
}
export async function cloudReport() {
  const p = cloudPlugin();
  if (!p) throw new Error("iCloud is only in the Retro Player app on iPhone and iPad");
  const r = await p.report();
  return String((r && r.text) || "") + "\n" + cloudBackfillReport(S.cloud.backfill);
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
  how.textContent = "Your games are also kept in your own private iCloud, so they are not lost with this device: each game you import, and the games already in your Library, one at a time while the app is open. It counts against your iCloud storage. Nothing is shared and only you can see it. Removing a game here never removes it from iCloud, and switching this off keeps what is already there. Bringing games onto your other iPhone or iPad comes in a later update.";
  body.appendChild(how);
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
  try { S.cloud.status = await p.start(); } catch (err) { return null; }
  cloudPaint();
  if (S.cloud.queue.length) cloudDrain();
  cloudBackfillWant();
  return S.cloud.status;
}
export function initCloud1() { // player.js initPlayer1, player edition only
  if (!cloudPlugin()) return;
  setTimeout(cloudWake, 3000);
  if (typeof document !== "undefined" && document.addEventListener) document.addEventListener("visibilitychange", () => { if (document.visibilityState === "visible") cloudWake(); });
}
