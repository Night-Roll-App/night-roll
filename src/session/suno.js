import { S } from "../state.js";
import { SIMPLE_AI, PLAYER } from "../edition.js";
import { renderSongOffline, audioBufferToWav, deliverAudioFile } from "../audio/bounce.js";
import { stemSafeName } from "../audio/stems.js";
import { ensureAudio, resumeAudio } from "../audio/engine.js";
import { stop } from "../audio/transport.js";
import { editableSong } from "../model/song.js";
import { jobBarSet } from "../model/jobs.js";
import { countUsage } from "../platform/usage.js";
import { importAudioFiles } from "../import/hub.js";
import { songTitleOfImpl as songTitleOf } from "../ask/context.js";
import { setInfoImpl as setInfo, logErrImpl as logErr, appConfirmImpl as appConfirm, closeFileMenus, softFocus } from "../ui/chrome.js";
import { setControl } from "../ui/controls.js";
import { albumClear } from "./album.js";

// ------------------------------------------- Remix with Suno
// File ▾ → Remix with Suno… (#sunosheet): the open song's full mix goes to the person's own Suno account and comes back
// played in another style. Suno's side (the sign-in, the upload, the wait) is a small helper on the person's computer,
// tools/suno-helper.mjs; this is its window. docs/plans/2026-12-27-suno-remix.md.
//
// Nothing here is song state: the helper keeps each remix and its files, this device keeps the helper's address. A send
// uses the person's Suno credits, so only their own tap on Send starts one: Ask opens the window and never sends.
export const SUNO_URL_KEY = "nr-suno-url";
export const SUNO_URL = "http://127.0.0.1:8791";
export const SUNO_POLL_MS = 3000;
export const SUNO_STYLES = [
  ["Orchestra", "cinematic orchestra, strings, brass, timpani, wide concert hall"],
  ["Rock band", "rock band, driving electric guitars, bass guitar, live drums"],
  ["Metal", "heavy metal, distorted rhythm guitars, double kick drums, lead guitar"],
  ["Synthwave", "synthwave, analog synths, gated drums, pulsing bass"],
  ["Jazz trio", "jazz trio, piano, upright bass, brushed drums"],
  ["Lo-fi", "lo-fi hip hop, dusty drums, warm electric piano, tape hiss"],
];
// how close the remix stays to the song: Suno's audio_influence, 0 to 1
export const SUNO_CLOSE = {loose: 0.35, middle: 0.6, close: 0.85};
export const SUNO_STEPS = {upload: [0.15, "Sending the song to Suno"], listening: [0.3, "Suno is reading the song"], asking: [0.4, "Asking for the remix"], making: [0.6, "Suno is making the remix"], ready: [1, "Ready"]};
const sunoEl = id => document.getElementById(id);

export function sunoUrl() { try { return localStorage.getItem(SUNO_URL_KEY) || SUNO_URL; } catch (err) { return SUNO_URL; } }
export function sunoUrlSet(text) { // → true when it was taken; "" goes back to this computer's own helper
  const t = String(text || "").trim().replace(/\/+$/, "");
  let u = null;
  try { u = t ? new URL(/^https?:\/\//i.test(t) ? t : "http://" + t) : null; } catch (err) { return false; }
  if (u && (u.username || u.search || u.hash)) return false;
  try { if (u) localStorage.setItem(SUNO_URL_KEY, u.origin + u.pathname.replace(/\/+$/, "")); else localStorage.removeItem(SUNO_URL_KEY); } catch (err) { return false; }
  return true;
}
export function sunoLocal() { try { return /^(127\.0\.0\.1|localhost)$/.test(new URL(sunoUrl()).hostname); } catch (err) { return false; } }
// → the helper's answer; throws {code, message}: "off" when nothing answers at the address
export async function sunoAsk(path, init = {}) {
  let r;
  try { r = await fetch(sunoUrl() + path, {...init, headers: {"x-nr-suno": "1", ...(init.headers || {})}}); }
  catch (err) { throw Object.assign(new Error("The Suno helper doesn't answer."), {code: "off"}); }
  if (r.ok) return init.bytes ? new Uint8Array(await r.arrayBuffer()) : r.json();
  const j = await r.json().catch(() => null);
  throw Object.assign(new Error((j && j.message) || "The Suno helper answered " + r.status + "."), {code: (j && j.error) || "helper"});
}
// why the open song can't be sent, or null
export function sunoRefusal() {
  if (!S.song) return "Open a song first.";
  if (!editableSong()) return "Only your own songs can go to Suno. Its terms ask for music you have the rights to.";
  if (S.exporting) return "Wait for the audio download to finish.";
  if (!S.song.tracks.some(t => (t.notes || []).some(n => !n.gone) || (t.clips || []).length)) return "This song has nothing to send yet.";
  return null;
}
export function sunoStyleText() { const sh = S.suno; return sh.pick === null ? sh.own.trim() : SUNO_STYLES[sh.pick][1]; }

export function sunoOpen(style = "") {
  if (!S.song) { setInfo("open a song first"); return; }
  const old = S.suno, own = String(style || "").trim();
  const named = SUNO_STYLES.findIndex(([n]) => n.toLowerCase() === own.toLowerCase());
  S.suno = {state: "asking", credits: null, trouble: "", remixes: old ? old.remixes : [], sending: old ? old.sending : "", say: "", close: old ? old.close : "middle",
    pick: own ? (named >= 0 ? named : null) : old ? old.pick : 0, own: own && named < 0 ? own : old ? old.own : "", files: old ? old.files : {}, busy: "", playing: old ? old.playing : ""};
  sunoEl("suAddress").value = sunoUrl();
  sunoEl("suOwn").value = S.suno.own;
  sunoEl("sunosheet").classList.add("on");
  sunoRender();
  return sunoRefresh();
}
export async function sunoRefresh() {
  const sh = S.suno;
  if (!sh) return;
  clearTimeout(S.sunoTimer); S.sunoTimer = 0;
  const was = sh.remixes.find(r => r.state === "running");
  try {
    const st = await sunoAsk("/v1/status");
    sh.state = st.connected ? "ready" : "signin";
    sh.credits = typeof st.credits === "number" ? st.credits : null;
    sh.trouble = st.trouble || "";
    sh.remixes = (await sunoAsk("/v1/remixes")).remixes || [];
  } catch (err) { sh.state = err.code === "off" ? "off" : "trouble"; sh.trouble = err.message; }
  const now = was && sh.remixes.find(r => r.id === was.id);
  if (now && now.state !== "running" && !sunoShown()) setInfo(now.state === "done" ? "✓ The Suno remix of " + now.title + " is ready: File → Remix with Suno…" : now.state === "failed" ? "The Suno remix stopped: " + now.error : "");
  sunoRender();
  // looks again while Suno works, and while the sheet waits for a sign-in; never otherwise
  if (sh.remixes.some(r => r.state === "running") || (sunoShown() && sh.state === "signin")) S.sunoTimer = setTimeout(sunoRefresh, SUNO_POLL_MS);
}
export function sunoShown() { return sunoEl("sunosheet").classList.contains("on"); }

export async function sunoConnect() {
  const sh = S.suno;
  if (!sunoLocal()) { sh.say = "Sign in on the computer that runs the helper: Suno's page only comes back to that computer."; sunoRender(); return; }
  const tab = window.open("", "_blank"); // before the wait: a browser stops a window that opens later than the tap
  try {
    const {url} = await sunoAsk("/v1/connect", {method: "POST"});
    if (!/^https:\/\//.test(url)) throw new Error("The helper gave no sign-in page.");
    if (tab) { tab.opener = null; tab.location.href = url; sh.say = "Say yes on Suno's page, then come back here."; }
    else sh.say = "Your browser stopped the sign-in window. Allow pop-ups here and tap again.";
  } catch (err) { if (tab) tab.close(); sh.say = err.message; }
  sunoRender();
  sunoRefresh();
}

// the yes: every remix asks, and says that it spends credits
export function sunoYes(title) {
  const left = S.suno.credits;
  return appConfirm("Use Suno credits?", "This sends " + title + " to your Suno account for one remix. It uses credits from your Suno plan" + (left === null ? "." : ": you have " + left.toLocaleString("en-US") + ".") + " Once Suno starts, it can't be taken back.", "Send, use credits", "Cancel", {cancelFirst: true, plain: true});
}
export async function sunoSend() {
  const sh = S.suno, no = sunoRefusal(), style = sh && sunoStyleText();
  if (!sh || sh.sending || sh.state !== "ready" || sh.remixes.some(r => r.state === "running")) return false;
  if (no || !style) { sh.say = no || "Say the style first."; sunoRender(); return false; }
  const key = S.songKey, title = key ? songTitleOf(key) : "Untitled";
  if (!await sunoYes(title) || S.suno !== sh || S.songKey !== key || sh.sending) return false; // his yes is for this song, this once
  albumClear();
  S.exporting = true;
  sh.say = ""; sh.sending = "Making the full mix";
  sunoRender();
  let wav = null;
  try {
    ensureAudio();
    await resumeAudio();
    const off = await renderSongOffline();
    if (!off.ok) throw new Error("The song could not be made into a file: " + off.why + ".");
    wav = audioBufferToWav(off.buffer);
  } catch (err) { sh.say = err.message; }
  finally { S.exporting = false; }
  try {
    if (wav) {
      sh.sending = "Handing the song to the helper";
      sunoRender();
      const q = new URLSearchParams({title, song: key || "", style, influence: String(SUNO_CLOSE[sh.close])});
      const job = await sunoAsk("/v1/remixes?" + q, {method: "POST", headers: {"content-type": "audio/wav"}, body: new Blob([wav], {type: "audio/wav"})});
      sh.remixes = [job, ...sh.remixes];
      countUsage("suno.remix");
    }
  } catch (err) { sh.say = err.message; logErr("Remix with Suno: " + err.message); }
  sh.sending = "";
  sunoRender();
  if (wav && !sh.say) sunoRefresh();
  return !!wav && !sh.say;
}
export async function sunoStop(id) {
  try {
    const {stopped} = await sunoAsk("/v1/remixes/" + id, {method: "DELETE"});
    S.suno.say = stopped ? "" : "Suno is already making it, so it can't be stopped.";
  } catch (err) { S.suno.say = err.message; }
  return sunoRefresh();
}
export async function sunoRemove(r) {
  if (!await appConfirm("Remove this remix?", "It goes from this list and from the helper's folder. It stays in your Suno library.", "Remove", "Cancel", {cancelFirst: true, plain: true, danger: true})) return;
  for (const v of r.versions) sunoFileDrop(v.id);
  return sunoStop(r.id);
}

// a version's bytes, fetched once a session. A download Suno charges for is asked about first.
export async function sunoFile(r, v) { // → Uint8Array, or null when the person said no
  const sh = S.suno, path = "/v1/remixes/" + r.id + "/versions/" + v.id + "/audio";
  if (sh.files[v.id]) return sh.files[v.id].bytes;
  let bytes;
  try { bytes = await sunoAsk(path, {method: "POST", bytes: true}); }
  catch (err) {
    if (err.code !== "needs_credit") throw err;
    if (!await appConfirm("Use a Suno download?", "Your Suno plan charges one download credit for this file. You can listen on Suno's page without one.", "Use one", "Cancel", {cancelFirst: true, plain: true})) return null;
    bytes = await sunoAsk(path + "?confirm=1", {method: "POST", bytes: true});
  }
  sh.files[v.id] = {bytes, url: ""};
  return bytes;
}
export function sunoFileDrop(id) { const f = S.suno && S.suno.files[id]; if (f) { if (f.url) URL.revokeObjectURL(f.url); delete S.suno.files[id]; } }
export function sunoFileName(r, v) { const n = r.versions.length > 1 ? " " + (r.versions.indexOf(v) + 1) : ""; return stemSafeName(r.title + " (Suno remix" + n + ")") + ".mp3"; }
async function sunoWith(r, v, what) { // one tap at a time: fetch the file, then do `what` with it
  const sh = S.suno;
  if (sh.busy) return;
  sh.busy = v.id; sh.say = "";
  sunoRender();
  try { const bytes = await sunoFile(r, v); if (bytes) await what(bytes); }
  catch (err) { sh.say = err.message; }
  sh.busy = "";
  sunoRender();
}
export function sunoPlay(r, v) {
  const a = sunoEl("suAudio");
  if (S.suno.playing === v.id && !a.paused) { a.pause(); return; }
  return sunoWith(r, v, async bytes => {
    const f = S.suno.files[v.id];
    if (!f.url) f.url = URL.createObjectURL(new Blob([bytes], {type: "audio/mpeg"}));
    stop(); // the song and its remix never sound together by accident
    if (S.suno.playing !== v.id) { a.src = f.url; S.suno.playing = v.id; }
    await a.play();
  });
}
export function sunoSave(r, v) { return sunoWith(r, v, bytes => deliverAudioFile(new Blob([bytes], {type: "audio/mpeg"}), sunoFileName(r, v))); }
export function sunoAddTrack(r, v) {
  if (r.song !== S.songKey || sunoRefusal()) { S.suno.say = "Open " + r.title + " first: the remix goes on the song it was made from."; sunoRender(); return; }
  return sunoWith(r, v, async bytes => {
    const n = S.song.tracks.length;
    S.audioReplaceTi = null;
    await importAudioFiles([{name: "suno-remix.mp3", bytes, type: "audio/mpeg"}], {key: r.song, at: 0, trackName: "Suno remix"});
    if (S.song.tracks.length > n) S.suno.say = "✓ Added as a track at bar 1. Solo it to hear it alone; Undo takes it off.";
  });
}

// ---- the window
function sunoButton(label, fn, primary) {
  const b = document.createElement("button");
  b.textContent = label;
  if (primary) b.className = "primary";
  b.addEventListener("click", fn);
  return b;
}
function sunoRow(r) {
  const box = document.createElement("div"), head = document.createElement("div"), sh = S.suno;
  box.className = "suremix"; head.className = "suname";
  head.textContent = r.title + " · " + ((SUNO_STYLES.find(([, s]) => s === r.style) || [r.style])[0]);
  box.appendChild(head);
  const line = (text, bad) => { const d = document.createElement("div"); d.className = "status" + (bad ? " sufail" : ""); d.textContent = text; box.appendChild(d); };
  if (r.state === "running") {
    const [frac, words] = SUNO_STEPS[r.step] || [0, "Working"], bar = document.createElement("div"), row = document.createElement("div");
    bar.className = "jobbar"; jobBarSet(bar, frac); box.appendChild(bar);
    line(words + "…");
    if (r.step === "upload" || r.step === "listening") { row.className = "row"; row.appendChild(sunoButton("Stop", () => sunoStop(r.id))); box.appendChild(row); }
    return box;
  }
  if (r.state !== "done") line(r.state === "cancelled" ? "Stopped before Suno made anything." : r.error || "It didn't work.", r.state === "failed");
  if (r.note) line(r.note);
  const ready = r.versions.filter(v => v.status === "complete");
  for (const v of ready) {
    const row = document.createElement("div"), name = document.createElement("span"), on = sh.playing === v.id && !sunoEl("suAudio").paused;
    row.className = "row suversion"; name.className = "lbl";
    name.textContent = ready.length > 1 ? "Version " + (r.versions.indexOf(v) + 1) : "Remix";
    row.appendChild(name);
    for (const b of [sunoButton(sh.busy === v.id ? "Getting it…" : on ? "Pause" : "Play", () => sunoPlay(r, v)), sunoButton("Add as track", () => sunoAddTrack(r, v)), sunoButton("Download", () => sunoSave(r, v))]) { b.disabled = !!sh.busy; row.appendChild(b); }
    if (v.url) { const a = document.createElement("a"); a.href = v.url; a.target = "_blank"; a.rel = "noopener noreferrer"; a.textContent = "On Suno"; row.appendChild(a); }
    box.appendChild(row);
  }
  const row = document.createElement("div");
  row.className = "row"; row.appendChild(sunoButton("Remove", () => sunoRemove(r))); box.appendChild(row);
  return box;
}
export function sunoRender() {
  const sh = S.suno;
  if (!sh) return;
  const show = (id, on) => { sunoEl(id).style.display = on ? "" : "none"; };
  sunoEl("suTitle").textContent = S.songKey ? songTitleOf(S.songKey) : "Untitled";
  show("suSetup", sh.state === "off"); show("suSignin", sh.state === "signin"); show("suMake", sh.state === "ready");
  sunoEl("suState").textContent = sh.state === "asking" ? "Looking for the Suno helper…" : sh.state === "trouble" ? sh.trouble : sh.state === "ready" ? (sh.credits === null ? "Suno is connected." : "Suno is connected. " + sh.credits.toLocaleString("en-US") + " credits left.") + (sh.trouble ? " " + sh.trouble : "") : "";
  SUNO_STYLES.forEach((_, i) => { const b = sunoEl("suStyle" + i); b.classList.toggle("active", sh.pick === i); b.setAttribute("aria-checked", sh.pick === i ? "true" : "false"); });
  sunoEl("suStyleOwn").classList.toggle("active", sh.pick === null); sunoEl("suStyleOwn").setAttribute("aria-checked", sh.pick === null ? "true" : "false");
  show("suOwnRow", sh.pick === null);
  for (const k of Object.keys(SUNO_CLOSE)) { const b = sunoEl("suClose-" + k); b.classList.toggle("active", sh.close === k); b.setAttribute("aria-checked", sh.close === k ? "true" : "false"); }
  const running = sh.remixes.some(r => r.state === "running"), no = sunoRefusal();
  setControl("suGo", {label: sh.sending ? sh.sending + "…" : "Send to Suno"});
  sunoEl("suGo").disabled = !!sh.sending || running || !!no || !sunoStyleText();
  sunoEl("suSay").textContent = sh.say || (sh.state === "ready" && !sh.sending ? (running ? "One remix at a time: this one is on its way." : no || "") : "");
  sunoEl("suSay").classList.toggle("ok", sunoEl("suSay").textContent.startsWith("✓"));
  const list = sunoEl("suList");
  list.innerHTML = "";
  if (sh.state === "ready") for (const r of sh.remixes) list.appendChild(sunoRow(r));
}

export function initSuno1() {
  if (SIMPLE_AI || PLAYER) { sunoEl("filesuno").style.display = "none"; return; } // a store build: not until Suno says a shipped app may do this
  sunoEl("filesuno").addEventListener("click", () => { if (!S.song) return; closeFileMenus(); sunoOpen(); });
  const seg = sunoEl("suStyles");
  const pick = i => () => { S.suno.pick = i; S.suno.say = ""; sunoRender(); if (i === null) softFocus(sunoEl("suOwn")); };
  SUNO_STYLES.forEach(([name], i) => { const b = sunoButton(name, pick(i)); b.id = "suStyle" + i; b.setAttribute("role", "radio"); seg.appendChild(b); });
  const own = sunoButton("My own…", pick(null)); own.id = "suStyleOwn"; own.setAttribute("role", "radio"); seg.appendChild(own);
  sunoEl("suOwn").addEventListener("input", () => { S.suno.own = sunoEl("suOwn").value; sunoRender(); });
  for (const k of Object.keys(SUNO_CLOSE)) sunoEl("suClose-" + k).addEventListener("click", () => { S.suno.close = k; sunoRender(); });
  sunoEl("suGo").addEventListener("click", sunoSend);
  sunoEl("suConnect").addEventListener("click", sunoConnect);
  sunoEl("suRetry").addEventListener("click", () => {
    S.suno.say = sunoUrlSet(sunoEl("suAddress").value) ? "" : "That address can't be read. It looks like " + SUNO_URL + ".";
    sunoEl("suAddress").value = S.suno.say ? sunoEl("suAddress").value : sunoUrl();
    sunoRender();
    if (!S.suno.say) sunoRefresh();
  });
  for (const e of ["play", "pause", "ended"]) sunoEl("suAudio").addEventListener(e, sunoRender);
  sunoEl("suAudio").addEventListener("timeupdate", () => { if (!sunoShown()) sunoEl("suAudio").pause(); }); // the window is its only Pause
}
