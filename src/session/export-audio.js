import { S } from "../state.js";
import { renderSongOffline, audioBufferToWav, recordRealtimeAudio, deliverAudioFile } from "../audio/bounce.js";
import { stemList, stemsExportRun, stemsTooLong } from "../audio/stems.js";
import { ensureAudio, resumeAudio } from "../audio/engine.js";
import { albumClear } from "./album.js";
import { trackColor } from "../render/roll.js";
import { exportFileBase } from "./export-score.js";
import { setInfoImpl as setInfo } from "../ui/chrome.js"; // layer 4 → the impls, not the hooks.js ports (check.mjs rule 10)
import { logErrImpl as logErr, logDebugImpl as logDebug } from "../ui/chrome.js";
import { songTitleOfImpl as songTitleOf } from "../ask/context.js";
import { closeFileMenus } from "../ui/chrome.js";
import { setControl } from "../ui/controls.js";
import { jobBarSet } from "../model/jobs.js";
import { countUsage } from "../platform/usage.js";

// ------------------------------------------- Download audio
// File ▾ → Download audio… (#dlaudiosheet): the full mix as one WAV (as it always was), or Stems: one WAV per track in
// one zip (audio/stems.js, docs/plans/2026-12-24-stems-export.md). The mix closes the sheet and reports on the status
// line; stems stay in the sheet with a bar and Cancel, and go on if it is closed.
const BUSY = "already exporting — it finishes when the song does";
const daEl = id => document.getElementById(id);
const mb = n => n < 1048576 ? Math.max(1, Math.round(n / 1024)) + " KB" : (n / 1048576).toFixed(n < 10485760 ? 1 : 0) + " MB";

export async function audioMixDownload() {
  if (!S.song) return;
  if (S.exporting) { setInfo(BUSY); return; }
  albumClear();
  S.exporting = true;
  let result = null, method = "offline";
  try {
    ensureAudio();
    await resumeAudio();
    const off = await renderSongOffline();
    if (off.ok) result = {blob: new Blob([audioBufferToWav(off.buffer)], {type: "audio/wav"}), name: exportFileBase() + ".wav"};
    else {
      logDebug("Download audio: offline bounce unavailable (" + off.why + ") — falling back to the real-time recorder");
      method = "realtime";
      result = await recordRealtimeAudio();
    }
  } finally { S.exporting = false; }
  if (!result) return; // recordRealtimeAudio already said why (no MediaRecorder either)
  try { await deliverAudioFile(result.blob, result.name); }
  catch (err) { logErr("Download audio: " + (err && err.message || err)); return; }
  setInfo((method === "offline" ? "audio bounced: " : "audio saved: ") + result.name + " (" + Math.round(result.blob.size / 1024) + " KB)");
}

// why stems can't start now, or null
export function audioStemsRefusal(all) {
  if (!S.song) return "open a song first";
  if (S.exporting) return BUSY;
  if (!stemList().some(s => all || !s.why)) return "no track to export — every track is muted, hidden or empty";
  return stemsTooLong();
}
// Ask's way in: the sheet opens on Stems with the run going, and the answer does not wait for it
export function audioStemsStart(all) {
  const no = audioStemsRefusal(all);
  if (no) throw new Error(no);
  const n = stemList().filter(s => all || !s.why).length;
  audioSheetOpen("stems");
  S.audioSheet.all = !!all;
  audioStemsDownload(!!all);
  return "rendering " + n + (n === 1 ? " stem" : " stems") + " — the Download audio window shows the progress and Cancel, then the zip is handed over";
}
// → {ok, line}
export async function audioStemsDownload(all) {
  const no = audioStemsRefusal(all);
  if (no) { setInfo(no); return {ok: false, line: no}; }
  albumClear();
  S.exporting = true;
  const run = S.stemsOut = {frac: 0, line: "starting", cancelled: false, end: null};
  audioSheetRender();
  let out;
  try {
    ensureAudio();
    await resumeAudio();
    out = await stemsExportRun({all, name: exportFileBase(), cancelled: () => run.cancelled,
      onProgress: (frac, line) => { run.frac = frac; run.line = line; audioSheetProgress(); }});
  } catch (err) { out = {ok: false, why: String(err && err.message || err)}; }
  finally { S.exporting = false; }
  const line = out.ok ? "stems exported: " + out.name + " (" + out.count + (out.count === 1 ? " file, " : " files, ") + mb(out.size) + ")"
    : out.cancelled ? "stems cancelled — nothing was saved" : "stems not exported: " + out.why;
  if (!out.ok && !out.cancelled) logErr(line);
  if (out.ok) countUsage("export.stems");
  S.stemsOut = null;
  if (S.audioSheet) S.audioSheet.end = line;
  setInfo(line);
  audioSheetRender();
  return {ok: out.ok, line};
}
export function audioStemsCancel() { if (S.stemsOut) { S.stemsOut.cancelled = true; audioSheetProgress(); } }

// kind: "mix" | "stems" (what the sheet opens on; Ask names it)
export function audioSheetOpen(kind = "mix") {
  if (!S.song) { setInfo("open a song first"); return; }
  S.audioSheet = {kind: S.stemsOut ? "stems" : kind, all: S.audioSheet && S.stemsOut ? S.audioSheet.all : false, end: ""};
  audioSheetRender();
  daEl("dlaudiosheet").classList.add("on");
}
export function audioSheetProgress() {
  const run = S.stemsOut;
  if (!run) return;
  const pct = Math.round(run.frac * 100) + "%", text = run.cancelled ? "Cancelling…" : "Rendering " + run.line;
  jobBarSet(daEl("daBar"), run.frac);
  daEl("daBar").setAttribute("aria-valuenow", String(Math.round(run.frac * 100)));
  daEl("daLine").textContent = run.cancelled ? text : text + " · " + pct;
  daEl("daCancel").disabled = run.cancelled;
  if (!daEl("dlaudiosheet").classList.contains("on")) setInfo("stems: " + text + " · " + pct);
}
export function audioSheetRender() {
  const sh = S.audioSheet, run = S.stemsOut;
  if (!sh || !S.song) return;
  daEl("daTitle").textContent = S.songKey ? songTitleOf(S.songKey) : "Untitled";
  const stems = sh.kind === "stems";
  for (const [id, on] of [["daMix", !stems], ["daStems", stems]]) {
    daEl(id).classList.toggle("active", on);
    daEl(id).setAttribute("aria-checked", on ? "true" : "false");
    daEl(id).disabled = !!run;
  }
  const list = stems ? stemList() : [], take = list.filter(s => sh.all || !s.why), left = list.filter(s => s.why), long = stems ? stemsTooLong() : null;
  daEl("daAbout").textContent = stems ? "One WAV file per track, together in one zip. Every file starts at the start of the song and has the same length, so they line up in another music app. Played together they are the full mix" +
      (sh.all && left.length ? ", plus the muted and hidden tracks." : left.some(s => s.why === "hidden") ? ", without the hidden tracks left out below." : ".")
    : "One WAV file of the whole song, as you hear it now: muted tracks are left out.";
  daEl("daAllRow").style.display = stems && left.length ? "" : "none";
  daEl("daAll").checked = sh.all;
  daEl("daAll").disabled = !!run;
  const box = daEl("daList");
  box.style.display = stems ? "" : "none";
  box.innerHTML = "";
  for (const s of list) {
    const row = document.createElement("div");
    row.className = "dafile" + (sh.all || !s.why ? "" : " off");
    const dot = document.createElement("span"), name = document.createElement("span");
    dot.className = "dot"; dot.style.background = trackColor(s.ti);
    name.className = "daname"; name.textContent = s.file;
    row.appendChild(dot); row.appendChild(name);
    if (s.why) { const w = document.createElement("span"); w.className = "dawhy"; w.textContent = s.why + (sh.all ? "" : ", left out"); row.appendChild(w); }
    box.appendChild(row);
  }
  daEl("daRun").style.display = run ? "" : "none";
  daEl("daGoRow").style.display = run ? "none" : "";
  setControl("daGo", {label: !stems ? "Download full mix" : "Download " + take.length + (take.length === 1 ? " stem" : " stems")});
  daEl("daGo").disabled = stems && (!take.length || !!long);
  daEl("daEnd").textContent = long || (stems && !take.length ? (list.length ? "Every track is muted or hidden: tick All tracks to export them." : "This song has nothing to export yet.") : sh.end);
  if (run) audioSheetProgress();
}

export function initExportAudio1() {
  daEl("filedlaudio").addEventListener("click", () => { if (!S.song) return; closeFileMenus(); audioSheetOpen(); });
  for (const [id, kind] of [["daMix", "mix"], ["daStems", "stems"]]) daEl(id).addEventListener("click", () => {
    if (!S.audioSheet || S.stemsOut) return;
    S.audioSheet.kind = kind; S.audioSheet.end = "";
    audioSheetRender();
  });
  daEl("daAll").addEventListener("change", () => { if (!S.audioSheet) return; S.audioSheet.all = daEl("daAll").checked; S.audioSheet.end = ""; audioSheetRender(); });
  daEl("daGo").addEventListener("click", async () => {
    const sh = S.audioSheet;
    if (!sh) return;
    if (sh.kind === "stems") { await audioStemsDownload(sh.all); return; }
    daEl("dlaudiosheet").classList.remove("on");
    await audioMixDownload();
  });
  daEl("daCancel").addEventListener("click", audioStemsCancel);
}
