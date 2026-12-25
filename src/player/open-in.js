// src/player/open-in.js (layer 4) — the Retro Player's "Open in Night Roll" (retro-player#31): the way from a tune to its
// notes, sheet music or MIDI. Exporting is Night Roll's job; this only hands the song over. Nothing here writes: the song
// on this device stays as it is.
//
// How it travels (docs/plans/2026-12-26-open-in-night-roll.md): the page makes the song's MIDI file and a small note
// about it; the shell's NightRoll plugin puts both where Night Roll takes them (NightRollHandover.swift, the same file as
// in Fretworks and Night Roll). The note's fields are that file's `Song`; tests/fixtures/handover/retro-player.json is the
// example both sides read.
import { S } from "../state.js";
import { CONSOLE_OF } from "../platform/storage.js";
import { draftRead } from "../model/versions.js";
import { readData } from "../platform/folder.js";
import { nativeCall } from "../platform/native.js";
import { writeMidi } from "../midi/write.js";
import { midiBase64 } from "../audio/bounce.js";
import { catalogueNoEdit } from "../platform/catalogue.js";
import { NR_APPS, nrAppStoreURL } from "../ui/more-apps.js";
import { setInfoImpl as setInfo } from "../ui/chrome.js";
import { folderOf } from "../model/catalog.js";
import { nowPlayingNative } from "./nowplaying.js";
import { discoverTrack } from "./discover.js";
import { PICO, playerGameOf, playerSongTitle, playerMenuShow, playerMenuPlace, playerMenuClose, playerSheetOpen } from "./player.js";

export const OPENIN_LABEL = "Open in Night Roll";
export const OPENIN_FROM = "Retro Player", OPENIN_FORMAT = 1; // NightRollHandover.format
export const OPENIN_MAX_BYTES = 4000000, OPENIN_MAX_TITLE = 120; // its maxBytes and maxTitle
export const OPENIN_WHAT = "Night Roll, our music studio app for iPad, turns a game's song into sheet music, guitar tab or a MIDI file.";
const OPENIN_AFTER = {
  pad: "Once it is installed, come back here to open the song. Have it already? Then update it in the App Store.",
  phone: "It runs on an iPad only. If you have this game in Retro Player on an iPad, open the song from there.",
  web: "A web page can't hand it a song. The Retro Player app on an iPad can."};
const OPENIN_READY = "Night Roll is on this iPad now.";

// ---- what goes (no DOM)

export function openInKind(path) { // the kind of the game's own file, by the folder an import of it lies in; "" = not from a game's file
  const t = discoverTrack(path), dir = t ? t.machine : folderOf(path || "").split("/")[0];
  return Object.keys(CONSOLE_OF).find(k => CONSOLE_OF[k] === dir) || "";
}
export function openInWhyNot(g, path) { // why a song stays here, or ""
  if (g && g.house) return "Comes with this app, for listening only";
  const t = discoverTrack(path);
  return t && catalogueNoEdit(t) ? "Its composer allows listening only" : "";
}
export function openInNote(g, path) { // NightRollHandover.Song. No part (all of them) and no tuning: this is no guitar
  const kind = openInKind(path), cut = s => [...String(s || "")].slice(0, OPENIN_MAX_TITLE).join("");
  return {format: OPENIN_FORMAT, from: OPENIN_FROM, title: cut(playerSongTitle(g, path)), ...(kind && g ? {game: {title: cut(g.title), kind}} : {})};
}
export async function openInMidi(path) { // the song as a MIDI file (bytes), or null: it has no notes, or they could not be read
  const d = await draftRead(path);
  if (d) {
    if (!(d.tracks || []).some(t => (t.notes || []).some(n => !n.gone))) return null;
    return writeMidi({ppq: d.ppq, timesig: d.timesig, ...(d.source ? {source: d.source} : {}), tempos: d.tempos, tracks: d.tracks});
  }
  const r = await readData("songs", path);
  if (!r.ok) return null;
  const b = new Uint8Array(await r.arrayBuffer());
  return b[0] === 0x4D && b[1] === 0x54 && b[2] === 0x68 && b[3] === 0x64 ? b : null; // "MThd"
}
export async function openInWhere() { // → "ready" (Night Roll is on this iPad), or why not: "pad" | "phone" | "web"
  if (!nowPlayingNative()) return "web";
  try { const r = await nativeCall("NightRoll", "status"); return r.pad ? (r.here ? "ready" : "pad") : "phone"; }
  catch (err) { return window.Capacitor.getPlatform && window.Capacitor.getPlatform() === "android" ? "phone" : "pad"; } // no plugin: Android, or a shell from before this
}

// ---- the menus' line

export function openInMenuItem(g, path) { // path null: the game's own list, which asks for the song when there are several
  const songs = path ? [path] : g.songs.map(([, p]) => p);
  if (!songs.length) return [];
  const why = songs.map(p => openInWhyNot(g, p));
  return [{label: OPENIN_LABEL + (songs.length > 1 ? "…" : ""), icon: PICO.out, why: why.every(Boolean) ? why[0] : "", run: from => openInStart(g, songs.length === 1 ? songs[0] : null, from)}];
}
export async function openInStart(g, path, from) { // a tap, never by itself
  const where = await openInWhere();
  if (where !== "ready") { openInNeeded(where, g, path, from); return where; }
  if (!path) { openInPick(g, from); return "pick"; }
  return openInSend(g, path);
}
export async function openInSend(g, path) { // → "" when Night Roll has it, else the line that was said
  if (S.openIn.busy) return "busy";
  S.openIn.busy = true;
  let line = "";
  try {
    const name = "“" + playerSongTitle(g, path) + "”", bytes = await openInMidi(path);
    if (!bytes) line = name + " has no notes to open in Night Roll";
    else if (bytes.length > OPENIN_MAX_BYTES) line = name + " is too big to open in Night Roll";
    else if (!(await nativeCall("NightRoll", "open", {song: JSON.stringify(openInNote(g, path)), midi: midiBase64(bytes)})).opened) line = "Night Roll did not open. Try again.";
  } catch (err) { line = "The song could not be read. Try again."; }
  S.openIn.busy = false;
  if (line) setInfo(line);
  return line;
}

// ---- the two sheets (the "…" list's own)

const openInEl = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text !== undefined) e.textContent = text; return e; };
function openInPick(g, from) { // a game's list: which of its songs
  playerMenuShow([openInEl("div", "psmenutitle", OPENIN_LABEL), openInEl("span", "psmenumeta", "Which song of " + g.title + "?")],
    g.songs.map(([title, p]) => ({text: title, meta: p === S.currentPath && S.playing ? "Playing" : "", why: openInWhyNot(g, p), run: () => openInSend(g, p)})),
    "Which song to open in Night Roll", from);
}
export function openInStore() { // Apple's own page, over the app; in a browser its web page
  const app = NR_APPS.find(a => a.id === "night-roll");
  if (nowPlayingNative()) nativeCall("NightRoll", "store").catch(() => window.open(nrAppStoreURL(app), "_blank", "noopener"));
  else window.open(nrAppStoreURL(app), "_blank", "noopener");
}
export function openInNeeded(where, g, path, from) {
  playerMenuShow([openInEl("div", "psmenutitle", OPENIN_LABEL)], [], OPENIN_LABEL, from);
  const body = document.getElementById("playermenubody"); body.removeAttribute("role"); body.classList.add("psform", "psnofield");
  const what = openInEl("p", "psformlabel psopenin", OPENIN_WHAT), after = openInEl("p", "psmenumeta psformhint", OPENIN_AFTER[where]); after.id = "playeropeninafter"; after.setAttribute("aria-live", "polite");
  const row = openInEl("div", "psformbtns"), go = openInEl("button", "primary", where === "pad" ? "See it in the App Store" : "See Night Roll in the App Store"), no = openInEl("button", "", "Not now");
  go.id = "playeropeningo"; no.id = "playeropeninno";
  go.setAttribute("aria-describedby", "playeropeninafter");
  let here = false;
  go.addEventListener("click", () => { if (!here) { openInStore(); return; } playerMenuClose(); openInStart(g, path, from); });
  no.addEventListener("click", () => playerMenuClose());
  row.append(go, no);
  body.append(what, after, row);
  playerMenuPlace(); // at the "…" that was tapped, now that it has its height
  try { go.focus({preventScroll: true}); } catch (err) {}
  if (where !== "pad" || !nowPlayingNative()) return;
  const look = async () => { // installed from the store page over this sheet, or outside the app: one tap goes on with the song
    const ov = document.getElementById("playermenu");
    if (here || !ov.classList.contains("on") || go.isConnected === false) return;
    if (await openInWhere() === "ready") { here = true; after.textContent = OPENIN_READY; go.textContent = "Open it in Night Roll"; return; }
    setTimeout(look, 1000);
  };
  setTimeout(look, 1000);
}
export function openInCurrent() { // the Help entry's button: the song in the bar, else the Library to pick one from
  const p = S.currentPath, g = p && playerGameOf(p);
  return g && !openInWhyNot(g, p) ? openInStart(g, p) : playerSheetOpen("library");
}
