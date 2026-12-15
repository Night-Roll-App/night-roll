// src/ui/part-takes.js — Write part's sheet, strip and audition (docs/plans/2026-12-04-write-part-writers.md
// §6.4–6.5). Takes from every writer land in ONE list, labelled with who wrote them, and play over the
// looping bars the way a Drummer take does (ui/audition.js's contract, re-done for stored takes): every
// take of one audition REPLACES the last in one undo step — the audition's own entry is taken off
// (applied silently) before the next take goes on — so ten Nexts are one undo. The entry is the
// audition's only while it is still on top of the undo list: a hand edit or an undo in between ends
// the audition and that edit stays. ✓ Keep is the vote, counted per writer in the usage counter.
import { S } from "../state.js";
import { applyTake } from "../gen/bassist.js";
import { drBassTrack } from "../gen/drummer.js";
import { applyEditEntry } from "./note-editor.js";
import { scheduleUndoSave } from "../model/undo-persist.js";
import { play, stop } from "../audio/transport.js";
import { tickToSec } from "../midi/parse.js";
import { barAtTick, trackIsDrums, fullBarsCount } from "../model/grid.js";
import { barTicks, visibleNotes } from "../model/rollnotes.js";
import { editableSong } from "../model/song.js";
import { countUsage } from "../platform/usage.js";
import { setInfoImpl as setInfo, drawImpl as draw } from "./chrome.js";
import { audKeep } from "./audition.js";
import {
  PW_CHOICES, PW_WRITERS, pwLabel, pwUsageId, pwPrefs, pwPrefsSave, pwStart, pwRunning, pwCancel, pwInstall, pwDelete, pwPostKept,
  pwState, pwTrackName,
} from "../ask/part-writer.js";

export const PW_CAP = 16;
export function pwTop() { // the audition's take is still the newest undo step
  const a = S.pw;
  return !!(a && a.open && a.entry && S.editUndo[S.editUndo.length - 1] === a.entry && !S.editRedo.length);
}
function pwOrder(tk) { return [tk.round || 0, PW_WRITERS.findIndex(w => w.id === tk.writer), tk.n || 0]; }
function pwCmp(x, y) { const a = pwOrder(x), b = pwOrder(y); for (let i = 0; i < 3; i++) if (a[i] !== b[i]) return a[i] - b[i]; return 0; }
// A finished take from a job (already validated, hits only): into the list in writer order within its
// round (R2: the note model's take above Claude's, whichever came first); the first one plays at once.
export function pwArrive(job, take) {
  const pw = S.pw;
  if (!pw || pw.songKey !== S.songKey) return;
  let i = pw.takes.findIndex(x => pwCmp(x, take) > 0);
  if (i < 0) i = pw.takes.length;
  pw.takes.splice(i, 0, take);
  if (pw.active >= i) pw.active++;
  if (pw.takes.length > PW_CAP) { const drop = pw.active === 0 ? 1 : 0; pw.takes.splice(drop, 1); if (pw.active > drop) pw.active--; if (i > drop) i--; }
  countUsage("part.take." + pwUsageId(take.writer));
  if (!pw.open && !pw.decided) {
    if (S.drAud && S.drAud.open) audKeep(); // the two auditions never share the loop (Q13)
    pwShow(i);
    return;
  }
  pw.ready = "take " + (i + 1) + " (" + pwLabel(take.writer) + ") is ready — " + (pw.open && i < pw.active ? "◀ Back" : "Next ▸");
  if (pw.open) pw.line = pwLineFor(pw.active);
  setInfo(pw.ready);
  pwUi();
}
function pwLineFor(i) {
  const pw = S.pw, tk = pw && pw.takes[i];
  return tk ? "take " + (i + 1) + " of " + pw.takes.length + " · " + pwLabel(tk.writer) + " · " + tk.note : "";
}
export function pwShow(i) { // that take, as the audition's take, over the bars as they were before the first take
  const pw = S.pw, tk = pw && pw.takes[i];
  if (!tk) return 0;
  if (pw.songKey !== S.songKey || !editableSong()) { setInfo("parts are written only on your own songs — captures are locked"); return 0; }
  const top = pwTop();
  S.safetyQuiet = top; // a take in place of the audition's own: its first take was already guarded (audition.js #1371)
  try {
    if (top) { // take the audition's own take off silently: the next one goes onto what was there before
      const e = pw.entry;
      S.editUndo.pop();
      applyEditEntry(e);
      scheduleUndoSave();
    } else { pw.open = false; pw.entry = null; }
    const len0 = S.editUndo.length;
    applyTake(pw.ti, pw.t0, pw.t1, tk.hits);
    if (S.editUndo.length > len0) { pw.entry = S.editUndo[S.editUndo.length - 1]; pw.open = true; }
  } finally { S.safetyQuiet = false; }
  pw.active = i; pw.decided = false; pw.ready = ""; pw.why = "";
  pwRestart(pw.t0, pw.t1);
  pw.line = pwLineFor(i);
  setInfo(pw.line + " (one undo brings back what was there)");
  pwUi();
  return tk.hits.length;
}
function pwRestart(t0, t1) { // loop the bars (his cycle stays when it covers them) and play from their first bar, no count-in
  const a = S.pw, r = S.rangeSel;
  if (!(r && r.cycle !== false && !r.off && r.a <= t0 && r.b >= t1)) {
    if (!a.loopTouched) { a.loopWas = r ? {...r} : null; a.loopTouched = true; }
    S.rangeSel = {a: t0, b: t1, cycle: true};
  }
  if (!S.song) return;
  if (S.playing) stop();
  try { const p = play(tickToSec(S.song, t0), {noCountIn: true}); if (p && p.catch) p.catch(() => {}); } catch (err) { /* no audio here */ }
  draw();
}
function pwEndLoop() { // the loop he had comes back; playback stops (an audition never leaves a loop playing)
  const a = S.pw;
  if (S.playing) stop();
  if (a && a.loopTouched) { S.rangeSel = a.loopWas; a.loopTouched = false; a.loopWas = null; draw(); }
}
export function pwNext() {
  const pw = S.pw;
  if (!pw || !pw.takes.length) { const m = pwRunning() ? "the first take is still being written" : "no takes yet — ✎ Write asks for some"; setInfo(m); return m; }
  if (pw.active < pw.takes.length - 1) { pwShow(pw.active + 1); return pw.line; }
  if (pwRunning()) { const m = "the next take is still being written"; setInfo(m); return m; }
  try { // at the end of the list: one more take from each of the same writers
    const r = pwStart({ti: pw.ti, fromBar: pw.fromBar, toBar: pw.toBar, writers: pw.writers, takes: pw.takesEach, hint: pw.hint});
    setInfo(r.note); return r.note;
  } catch (err) { pw.why = err.message; setInfo(err.message); pwUi(); return err.message; }
}
export function pwBack() {
  const pw = S.pw;
  if (!pw || pw.active <= 0) { const m = pw && pw.takes.length ? "this is the first take" : "no takes yet"; setInfo(m); return m; }
  pwShow(pw.active - 1);
  return pw.line;
}
// A Drummer take started over an open part audition ends it (the two never share the loop, Q13): the
// part take stays in the song under the Drummer's, and Keep / mine no longer act on it.
export function pwLive() {
  const pw = S.pw;
  if (!pw || !pw.open) return false;
  if (S.drAud && S.drAud.open && !pwTop()) { pw.open = false; pw.entry = null; pw.decided = true; return false; }
  return true;
}
function pwVoteKept(keptTk) { // Q10: the Mac records which take of each job was kept (0 = none) — once per take: a voted take is never voted again
  const fresh = S.pw.takes.filter(t => !t.voted);
  const ids = [...new Set(fresh.map(t => t.jobId))];
  for (const id of ids) pwPostKept(id, keptTk && !keptTk.voted && keptTk.jobId === id ? keptTk.n : 0);
  for (const t of fresh) t.voted = true;
}
export function pwKeep() {
  const pw = S.pw;
  if (!pwLive()) { const m = "no take is playing"; setInfo(m); pwUi(); return m; }
  const tk = pw.takes[pw.active];
  if (!tk) { const m = "no take is playing"; setInfo(m); return m; }
  const w = pwUsageId(tk.writer);
  if (!tk.voted) { // the vote counts each take once (a take kept again after a new round is not a second vote)
    countUsage("part.keep." + w);
    const losers = new Set();
    pw.takes.forEach((x, i) => { if (i === pw.active || x.voted) return; countUsage("part.pass." + pwUsageId(x.writer)); if (x.writer !== tk.writer) losers.add(pwUsageId(x.writer)); });
    for (const x of losers) countUsage("part.duel." + w + "_over_" + x);
  }
  pwVoteKept(tk);
  pw.open = false; pw.entry = null; pw.decided = true; pw.ready = ""; pw.why = "";
  pwEndLoop();
  pw.line = "kept take " + (pw.active + 1) + " (" + pwLabel(tk.writer) + ") — one undo brings back what was there";
  setInfo(pw.line);
  pwUi();
  return pw.line;
}
export function pwMine() { // exactly what the bars held before the first take
  const pw = S.pw;
  if (!pwLive()) { const m = "no take is playing"; setInfo(m); pwUi(); return m; }
  pw.why = ""; pw.ready = "";
  if (pwTop()) {
    const e = pw.entry;
    S.editUndo.pop();
    S.safetyQuiet = true; try { applyEditEntry(e); } finally { S.safetyQuiet = false; } // "mine" is an undo of the audition
    scheduleUndoSave();
    pw.line = "back to yours — the bars are as they were before the first take";
  } else pw.line = S.editUndo.includes(pw.entry) ? "you edited after the last take — use undo to step back" : "the take was already undone — the bars are yours";
  countUsage("part.mine");
  for (const x of pw.takes) if (!x.voted) countUsage("part.pass." + pwUsageId(x.writer));
  pwVoteKept(null);
  pw.open = false; pw.entry = null; pw.decided = true;
  pwEndLoop();
  setInfo(pw.line);
  pwUi();
  return pw.line;
}
// ✕ on a take row: the playing one gives way to its neighbour (the same one undo step, replaced as
// Next does); the last one left = mine. A list after Keep just loses the row.
export function pwRemove(i) {
  const pw = S.pw;
  if (!pw || !pw.takes[i]) { const m = pw && pw.takes.length ? "no take " + (i + 1) + " — the list holds " + pw.takes.length : "no takes to remove"; setInfo(m); return m; }
  if (pw.takes.length === 1) {
    pw.takes.splice(0, 1); pw.active = -1;
    if (pw.open) return pwMine();
    pw.line = "removed the only take"; setInfo(pw.line); pwUi();
    return pw.line;
  }
  const wasActive = i === pw.active;
  pw.takes.splice(i, 1);
  if (i < pw.active) pw.active--;
  if (wasActive) {
    const j = Math.min(i, pw.takes.length - 1);
    if (pw.open && pwTop()) { pwShow(j); return pw.line; }
    pw.active = j;
  }
  if (pw.open) pw.line = pwLineFor(pw.active);
  const m = "removed take " + (i + 1) + " — " + pw.takes.length + " left";
  setInfo(m); pwUi();
  return m;
}
export function pwSongChanged() { // a different song: running jobs are cancelled on the Mac; notes are not touched
  const pw = S.pw;
  if (!pw) return;
  for (const j of pw.jobs) if (["starting", "waiting", "running"].includes(j.status)) { j.cancelled = true; pwDelete(j.id); }
  S.pw = null;
  pwUi();
}

// ---- the sheet
const pwEl = id => document.getElementById(id);
function pwSegSet(id, v) { for (const b of pwEl(id).children) { const on = b.dataset.v === String(v); b.classList.toggle("active", on); b.setAttribute("aria-pressed", String(on)); } }
function pwBuildControls() {
  if (pwEl("pwwriter").children.length) return;
  const mk = (id, vals, onPick) => {
    const el = pwEl(id);
    for (const [v, label] of vals) {
      const b = document.createElement("button");
      b.type = "button"; b.dataset.v = String(v); b.textContent = label;
      b.addEventListener("click", () => { pwSegSet(id, v); onPick(v); });
      el.appendChild(b);
    }
  };
  mk("pwwriter", PW_CHOICES.map(c => [c.id, c.label]), v => pwPrefsSave({writer: v}));
  mk("pwtakesn", [[1, "1"], [2, "2"], [3, "3"]], v => pwPrefsSave({takes: v}));
}
function pwPitched(ti) { const tr = S.song.tracks[ti]; return !!tr && tr.kind !== "audio" && !trackIsDrums(ti); }
function pwDefaultBars() { // the bars already being written, else the range selection, else the section under the cursor, else bars 1 through 8
  const nBars = fullBarsCount(), bt = barTicks();
  if (S.pw && S.pw.songKey === S.songKey && S.pw.fromBar) return [S.pw.fromBar, S.pw.toBar]; // the bars already being written
  if (S.rangeSel && S.rangeSel.b > S.rangeSel.a) return [Math.max(1, barAtTick(S.rangeSel.a)), Math.max(1, barAtTick(S.rangeSel.b - 1))];
  const sec = visibleNotes().find(n => n.section && n.start <= S.playCursor && (n.end || n.start + bt) > S.playCursor);
  if (sec) { const a = Math.max(1, barAtTick(sec.start)); return [a, Math.max(a, barAtTick((sec.end || sec.start + bt) - 1))]; }
  return [1, Math.min(8, nBars)];
}
export function openWritePart(ti) {
  if (!S.song) { setInfo("open a song first"); return; }
  if (!editableSong()) { setInfo("parts are written only on your own songs — captures are locked"); return; }
  pwBuildControls();
  const sel = pwEl("pwtrack");
  sel.innerHTML = "";
  S.song.tracks.forEach((tr, i) => {
    if (!pwPitched(i)) return;
    const o = document.createElement("option");
    o.value = String(i); o.textContent = pwTrackName(i);
    sel.appendChild(o);
  });
  const pw = S.pw, live = pw && pw.songKey === S.songKey && (pw.open || pw.takes.length) && pwPitched(pw.ti);
  let pick, from, to;
  if (live && (ti === undefined || ti === pw.ti)) { pick = pw.ti; from = pw.fromBar; to = pw.toBar; } // reopen what was open: the round keeps its own track and bars
  else {
    const cands = [ti, S.selTrack, drBassTrack()].filter(x => Number.isInteger(x) && x >= 0 && pwPitched(x));
    pick = cands.length ? cands[0] : S.song.tracks.findIndex((_, i) => pwPitched(i));
    [from, to] = pwDefaultBars();
  }
  if (pick >= 0) sel.value = String(pick);
  pwEl("pwfrom").value = from;
  pwEl("pwto").value = to;
  const p = pwPrefs();
  pwSegSet("pwwriter", p.writer);
  pwSegSet("pwtakesn", p.takes);
  pwEl("partsheet").classList.add("on");
  pwUi();
}
function pwSegGet(id, def) { const b = [...pwEl(id).children].find(x => x.classList.contains("active")); return b ? b.dataset.v : def; }
export function pwSheetWrite() {
  const ti = parseInt(pwEl("pwtrack").value, 10), fromBar = parseInt(pwEl("pwfrom").value, 10), toBar = parseInt(pwEl("pwto").value, 10);
  const writer = pwSegGet("pwwriter", "both"), takes = parseInt(pwSegGet("pwtakesn", "1"), 10) || 1;
  pwPrefsSave({writer, takes});
  try {
    if (!Number.isInteger(ti)) throw new Error("pick a track to write");
    const r = pwStart({ti, fromBar, toBar, writer, takes});
    setInfo(r.note);
    return r.note;
  } catch (err) {
    pwState().why = err.message;
    setInfo(err.message);
    pwUi();
    return err.message;
  }
}
// the sheet's job rows, take rows, line and buttons, and the strip over the roll (shown while the
// sheet is closed and an audition is open). Writer names, counts and bars only — never a pitch name.
export function pwUi() {
  const pw = S.pw, open = pwLive();
  const sheet = pwEl("partsheet"), sheetOn = !!(sheet && sheet.classList.contains("on"));
  const jobsEl = pwEl("pwjobs");
  if (jobsEl) {
    jobsEl.innerHTML = "";
    for (const j of pw ? pw.jobs : []) {
      const row = document.createElement("div");
      row.className = "pwjob" + (j.status === "error" ? " why" : "");
      const t = document.createElement("span");
      t.textContent = pwLabel(j.writer) + ": " + j.line;
      row.appendChild(t);
      if (["starting", "waiting", "running"].includes(j.status)) {
        const x = document.createElement("button");
        x.type = "button"; x.className = "pwx"; x.textContent = "✕";
        x.setAttribute("aria-label", "Stop " + pwLabel(j.writer));
        x.addEventListener("click", () => pwCancel(j.id));
        row.appendChild(x);
      }
      if (j.canInstall && j.status === "error") { // the note model is not on the Mac: start its install from here
        const b = document.createElement("button");
        b.type = "button"; b.className = "pwinst"; b.textContent = "Install";
        b.setAttribute("aria-label", "Install the note model on the Mac");
        b.addEventListener("click", () => pwInstall(j.id));
        row.appendChild(b);
      }
      jobsEl.appendChild(row);
    }
  }
  const takesEl = pwEl("pwtakes");
  if (takesEl) {
    takesEl.innerHTML = "";
    (pw ? pw.takes : []).forEach((tk, i) => {
      const row = document.createElement("div");
      row.className = "pwtakerow";
      const b = document.createElement("button");
      b.type = "button";
      b.className = "pwtake" + (i === pw.active ? " active" : "");
      b.setAttribute("aria-pressed", String(i === pw.active && open));
      b.textContent = (i === pw.active && open ? "▶ " : "") + (i + 1) + " · " + pwLabel(tk.writer) + " · " + tk.note;
      b.addEventListener("click", () => pwShow(i));
      const x = document.createElement("button");
      x.type = "button"; x.className = "pwx"; x.textContent = "✕";
      x.setAttribute("aria-label", "Remove take " + (i + 1));
      x.addEventListener("click", () => pwRemove(i));
      row.append(b, x);
      takesEl.appendChild(row);
    });
  }
  const why = pw && pw.why;
  if (pwEl("pwline")) {
    pwEl("pwline").textContent = why || (pw ? [pw.line, pw.ready].filter(Boolean).join(" · ") + (open ? " (one undo brings back what was there)" : "") : "");
    pwEl("pwline").classList.toggle("why", !!why);
  }
  for (const id of ["pwkeep", "pwmine", "pwskeep", "pwsmine"]) if (pwEl(id)) pwEl(id).disabled = !open;
  for (const id of ["pwback", "pwsback"]) if (pwEl(id)) pwEl(id).disabled = !(pw && pw.active > 0);
  for (const id of ["pwnext", "pwsnext"]) if (pwEl(id)) pwEl(id).disabled = !(pw && pw.takes.length);
  if (pwEl("pwplay")) pwEl("pwplay").disabled = !(pw && pw.takes.length);
  const strip = pwEl("pwstrip");
  if (strip) strip.style.display = open && !sheetOn && !(S.drAud && S.drAud.open) ? "" : "none";
  if (pwEl("pwsline")) pwEl("pwsline").textContent = why || (pw ? (pw.ready || pw.line.split(" · ").slice(0, 2).join(" · ")) : "");
}
function pwToggle() {
  const pw = S.pw;
  if (S.playing) { stop(); return; }
  if (pw && pw.takes.length && pw.open) pwRestart(pw.t0, pw.t1);
  else if (pw && pw.takes.length) pwShow(Math.max(0, pw.active));
}
export function initPartWriter1() {
  const on = (id, fn) => { const b = pwEl(id); if (b) b.addEventListener("click", fn); };
  on("pwwrite", () => pwSheetWrite());
  for (const [a, b, fn] of [["pwback", "pwsback", pwBack], ["pwnext", "pwsnext", pwNext], ["pwkeep", "pwskeep", pwKeep], ["pwmine", "pwsmine", pwMine], ["pwplay", "pwsplay", pwToggle]]) {
    on(a, () => fn()); on(b, () => fn());
  }
  on("pwsclose", () => pwMine()); // ✕ = close without keeping, as the Drummer's strip does
  S.wmCloseGuards.partsheet = () => { if (S.pw && S.pw.open) pwMine(); return true; };
  S.wmOpeners.partsheet = () => openWritePart(); // reopen what was open (#441): the sheet comes back; takes are session-only
  const sheet = pwEl("partsheet");
  if (sheet && typeof MutationObserver !== "undefined") new MutationObserver(() => pwUi()).observe(sheet, {attributes: true, attributeFilter: ["class"]});
  pwUi();
}
