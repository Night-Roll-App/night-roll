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
// No Cloud plugin (the web, the DAW, a Retro build without sync): nothing here shows or runs. The switch itself lives in
// the shell (Application Support), so it is a device setting, never song state.
import { S } from "../state.js";
import { CONSOLE_OF } from "../platform/storage.js";
import { b64, sha256Hex } from "../platform/export-core.js";
import { setInfoImpl as setInfo } from "../ui/chrome.js";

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

// writes one staged game: every file in pieces (writeFile, then appendFile), stage.json last
export async function cloudStageGame(fs, token, game) {
  const dir = CLOUD_STAGE + "/" + token, list = [];
  for (let i = 0; i < game.files.length; i++) {
    const f = game.files[i], path = dir + "/f" + i;
    if (!f.bytes.length) await fs.writeFile({path, data: "", directory: "CACHE", recursive: true});
    for (let at = 0; at < f.bytes.length; at += CLOUD_PIECE) {
      const data = b64(f.bytes.subarray(at, Math.min(f.bytes.length, at + CLOUD_PIECE)));
      if (at === 0) await fs.writeFile({path, data, directory: "CACHE", recursive: true});
      else await fs.appendFile({path, data, directory: "CACHE"});
    }
    list.push({name: f.name, path: "f" + i, size: f.bytes.length});
  }
  const stage = {v: 1, id: game.id, title: game.title, system: game.system, songs: game.songs, files: list};
  await fs.writeFile({path: dir + "/stage.json", data: JSON.stringify(stage), directory: "CACHE", encoding: "utf8", recursive: true});
  return stage;
}

// capture.js impQueueRun: an album that came in (a.st "done"). sess.cloudFiles: what openChipAlbum opened. Queued and
// written one game at a time behind the import, never holding it up; the shell is asked whether the switch is on first.
export function cloudAfterImport(sess, a) {
  if (!cloudPlugin() || !sess || !Array.isArray(sess.cloudFiles) || !sess.cloudFiles.length || !a) return false;
  S.cloud.queue.push({files: sess.cloudFiles, title: String(a.label || ""), system: CONSOLE_OF[sess.chip] || "other", songs: a.ok || 0});
  cloudDrain();
  return true;
}
export async function cloudDrain() {
  const p = cloudPlugin(), fs = cloudFs(), c = S.cloud;
  if (c.busy || !p || !fs) return;
  c.busy = true;
  try {
    while (c.queue.length) {
      const st = c.status && c.status.on != null ? c.status : await p.status().catch(() => null);
      // off, or iCloud signed out / unavailable: nothing is staged (a second copy of every import would wait in Caches
      // with no end). Those games come up with the old Library's backfill (plan slice 4); so does an album that came in
      // just before the app was closed (this queue is memory only).
      if (!st || !st.on || (st.state !== "ready" && st.state !== "starting")) { c.queue.length = 0; break; }
      const g = c.queue.shift();
      try {
        const files = await cloudGameFiles(g.files);
        if (!files.length) continue;
        const token = cloudToken();
        await cloudStageGame(fs, token, {...g, files, id: await cloudSetId(files)});
        await p.put({token});
      } catch (err) { c.pageError = "a game could not be handed to iCloud: " + (err && err.message || err); }
    }
  } finally { c.busy = false; }
  cloudPaint();
}

// ---- 2. Settings › iCloud
export function cloudStatusLine(st, pending) {
  if (!st) return "Checking iCloud…";
  if (!st.on) return "Off — your library stays on this device only.";
  if (st.state === "starting") return "Starting…";
  if (st.state === "signedOut") return "Not signed in to iCloud — sign in under Settings › your name, then come back.";
  if (st.state === "unavailable") return "iCloud isn't available for Retro Player here — check Settings › your name › iCloud › iCloud Drive.";
  const sending = (st.waiting || 0) + (st.uploading || 0) + (pending || 0);
  if (sending) return "Sending " + sending + " game" + (sending === 1 ? "" : "s") + " to iCloud…";
  const n = st.gamesInCloud || 0;
  return n ? "Everything is in iCloud · " + n + " game" + (n === 1 ? "" : "s") : "On — games you import from now on are kept in iCloud.";
}
function cloudLineNow() { return cloudStatusLine(S.cloud.status, S.cloud.queue.length + (S.cloud.busy ? 1 : 0)); }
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
  if (!on) S.cloud.queue.length = 0;
  cloudPaint();
  return S.cloud.status;
}
export async function cloudReport() {
  const p = cloudPlugin();
  if (!p) throw new Error("iCloud is only in the Retro Player app on iPhone and iPad");
  const r = await p.report();
  return String((r && r.text) || "");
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
      cloudSetOn(want).then(() => { setInfo(want ? "iCloud on — games you import go to your iCloud" : "iCloud off — nothing more goes up; what is in iCloud stays"); rerender(); })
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
  how.textContent = "Each game you import from now on is also kept in your own private iCloud, so it is not lost with this device; it counts against your iCloud storage. Nothing is shared and only you can see it. Removing a game here never removes it from iCloud, and switching this off keeps what is already there. Games already in your Library, and bringing games onto your other iPhone or iPad, come in a later update.";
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
  return S.cloud.status;
}
export function initCloud1() { // player.js initPlayer1, player edition only
  if (!cloudPlugin()) return;
  setTimeout(cloudWake, 3000);
  if (typeof document !== "undefined" && document.addEventListener) document.addEventListener("visibilitychange", () => { if (document.visibilityState === "visible") cloudWake(); });
}
