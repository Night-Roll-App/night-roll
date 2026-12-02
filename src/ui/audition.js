import { S } from "../state.js";
import { drGenerate, fmtBarBeat } from "../gen/drummer.js";
import { aroundSummary } from "../gen/around.js";
import { applyEditEntry } from "./note-editor.js";
import { scheduleUndoSave } from "../model/undo-persist.js";
import { play, stop } from "../audio/transport.js";
import { tickToSec } from "../midi/parse.js";
import { barStartTick } from "../model/grid.js";
import { setInfoImpl as setInfo, drawImpl as draw } from "./chrome.js";
import { drRefresh, openDrummer } from "./sheets.js";

// ---- The Drummer's audition (Josh #1295, docs/plans/2026-11-30-drum-generation.md §4):
// Next / Back / Keep / mine over a looping range. Every take of one audition
// REPLACES the last in one undo step — the audition's own entry is taken off
// (applied silently, nothing to redo) before the next take is generated from
// the song as it was — so ten Nexts are one undo. The entry is the audition's
// only while it is still on top of the undo list: a hand edit or an undo in
// between ends the audition and that edit stays. Each take restarts playback
// at the range's first bar with the range looping (D1); the loop he had comes
// back when the audition ends. History: S.drTakes, 16 takes (D5). Session only.
export const AUD_CAP = 16;
function aud() {
  if (!S.drAud) S.drAud = {open: false, entry: null, loopTouched: false, loopWas: null, template: null, seed: 0, n: 0, pin: null, pv: 0, why: "", line: "", gapMs: 0};
  return S.drAud;
}
export function audTop() { // the audition's take is still the newest undo step
  const a = S.drAud;
  return !!(a && a.open && a.entry && S.editUndo[S.editUndo.length - 1] === a.entry && !S.editRedo.length);
}
export function audLabel(tk) {
  if (tk.style === "around") return "around " + ((tk.n || 0) + 1);
  if (tk.style === "march") return (tk.custom ? "AI take" : tk.cadence || "march") + (tk.v ? " v" + (tk.v + 1) : "") + " · busy " + (tk.busy ?? 3);
  return (tk.busy ?? tk.energy ?? 3) + "/" + (tk.hard ?? tk.busy ?? 3) + "/" + (tk.fillAmt ?? 3) +
    ((tk.feel ?? "normal") === "half" ? " ½" : (tk.feel ?? "normal") === "double" ? " 2×" : "");
}
function audRun(tk) { // → hits written (0 = refused or nothing)
  S.safetyQuiet = audTop(); // a take in place of the audition's own: its first take was already guarded against "mine" (#1371)
  try { return audRunNow(tk); } finally { S.safetyQuiet = false; }
}
function audRunNow(tk) {
  const a = aud(), t0Ms = typeof performance !== "undefined" ? performance.now() : Date.now();
  if (audTop()) { // take the audition's own take off silently: the next one is generated from what was there before
    const e = a.entry;
    S.editUndo.pop();
    applyEditEntry(e);
    scheduleUndoSave();
  } else { a.open = false; a.entry = null; }
  const len0 = S.editUndo.length;
  S.drLast = null;
  const k = drGenerate(tk.seed, tk);
  if (S.editUndo.length > len0) { a.entry = S.editUndo[S.editUndo.length - 1]; a.open = true; a.template = tk; }
  else { if (a.open) audEndLoop(); a.open = false; a.entry = null; audUi(); return 0; }
  const t0 = tk.t0 !== undefined ? tk.t0 : barStartTick(tk.fromBar), t1 = tk.t1 !== undefined ? tk.t1 : barStartTick(tk.toBar + 1);
  audRestart(t0, t1);
  a.gapMs = Math.round((typeof performance !== "undefined" ? performance.now() : Date.now()) - t0Ms);
  return k;
}
function audRestart(t0, t1) { // loop the range (his cycle stays when it covers it) and play it from its first bar, no count-in
  const a = aud(), r = S.rangeSel;
  if (!(r && r.cycle !== false && !r.off && r.a <= t0 && r.b >= t1)) {
    if (!a.loopTouched) { a.loopWas = r ? {...r} : null; a.loopTouched = true; }
    S.rangeSel = {a: t0, b: t1, cycle: true};
  }
  if (!S.song) return;
  if (S.playing) stop();
  try { const p = play(tickToSec(S.song, t0), {noCountIn: true}); if (p && p.catch) p.catch(() => {}); } catch (err) {}
  draw();
}
function audEndLoop() {
  const a = aud();
  if (a.loopTouched) { S.rangeSel = a.loopWas; a.loopTouched = false; a.loopWas = null; draw(); }
}
function audSay(tk, k) {
  const a = aud(), L = S.drLast;
  let s = "take " + (S.drActive + 1) + " of " + S.drTakes.length + " · " + audLabel(tk);
  if (tk.style === "around" && L && L.style === "around") {
    const sum = aroundSummary(L.names);
    s += " · kept your " + L.kept + " " + L.piece + " hits" + (sum ? " · " + sum : "");
  } else if (tk.style === "march" && L && L.style === "march") s = "take " + (S.drActive + 1) + " of " + S.drTakes.length + " · " + L.summary + " · busy " + L.busy + " · " + k + " hits";
  else s += " · " + k + " hits";
  a.line = s; a.why = "";
  setInfo(s + " (one undo brings back what was there)");
  audUi();
}
// Next ▸: a new take with these settings (the sheet's, or the last take's from the strip / the song chat).
// Groove draws a fresh seed; Around my part and March walk their no-repeat lists (March: the cadence
// book, every fitting cadence once before any comes back as a variation). A cadence named in the
// settings (`pinned`) walks its own variations instead, from its written form (a.pin / a.pv: its own
// counter, reset when the pin changes; the book walk's a.n waits untouched, so "Next picks" resumes
// where it was); an AI take is played as written, and only when the settings carry it.
export function audNext(opts) {
  const a = aud();
  const base = opts || a.template;
  a.why = "";
  if (!base) { setInfo("open the Drummer and pick a style first"); return 0; }
  if (!audTop()) { a.seed = opts && opts.walkSeed !== undefined ? opts.walkSeed >>> 0 : (Math.random() * 0xFFFFFFFF) >>> 0; a.n = 0; a.pin = null; a.pv = 0; }
  const tk = {...base};
  delete tk.walkSeed;
  if (tk.style === "around") { tk.seed = a.seed; tk.n = a.n++; }
  else if (tk.style === "march") {
    tk.seed = a.seed;
    if (opts && opts.custom) { delete tk.cadence; tk.v = 0; }
    else if ((opts && opts.cadence) || (!opts && base.pinned)) {
      delete tk.custom; tk.pinned = true;
      if (a.pin !== tk.cadence) { a.pin = tk.cadence; a.pv = 0; }
      const L = S.drLast;
      if (a.pv > 0 && L && L.style === "march" && L.cadence === tk.cadence && L.vs && a.pv >= L.vs) return audRefuse(audNoMore(tk.cadence, L.vs, "set the cadence to Next picks for another"));
      tk.v = a.pv++;
    } else { delete tk.cadence; delete tk.custom; delete tk.v; delete tk.pinned; tk.n = a.n++; a.pin = null; }
  } else tk.seed = (Math.random() * 0xFFFFFFFF) >>> 0;
  return audPush(tk);
}
// a refusal shows in the Drummer window's own line and on the strip (audUi), not only in the
// app's info line: Josh tapped Busier with the sheet over the info line and saw nothing (#1364)
function audRefuse(msg) { aud().why = msg; setInfo(msg); audUi(); return 0; }
function audNoMore(name, vs, then) { return "no more variations of " + name + " — these bars hold " + vs + (vs === 1 ? " take" : " different ones") + "; " + then; }
// What a take wrote, as text: two takes with the same text sound the same. Reads the audition's
// undo entry (its addBatch items) while those notes are still in the song.
export function audEntrySig(e) {
  const out = [];
  const walk = x => {
    if (!x) return;
    if (x.kind === "group") { x.entries.forEach(walk); return; }
    if (x.kind !== "addBatch") return;
    for (const it of x.items) {
      const n = it.n || (S.song.tracks[it.ti] && S.song.tracks[it.ti].notes[it.ni]);
      if (n && !n.gone) out.push(n.t + ":" + n.p + ":" + n.v + ":" + n.d);
    }
  };
  walk(e);
  return out.sort().join(",");
}
function audPush(tk) { // run a take as the audition's, then add it to the history
  return audAfterRun(tk, audRun(tk));
}
function audAfterRun(tk, k) {
  const a = aud();
  if (!a.open) { if (typeof drRefresh === "function" && document.getElementById("drummersheet").classList.contains("on")) drRefresh(); return 0; }
  if (tk.style === "march" && S.drLast && S.drLast.style === "march") { // the walk's pick, kept so Back and the chips replay it exactly
    if (!tk.custom) tk.cadence = S.drLast.cadence;
    tk.v = S.drLast.v;
    delete tk.n;
  }
  S.drTakes.push(tk);
  if (S.drTakes.length > AUD_CAP) S.drTakes.shift();
  S.drActive = S.drTakes.length - 1;
  audSay(tk, k);
  return k || 1;
}
// simpler / busier: the same take one busy step thinner or thicker (March's busy is a sea level:
// nothing reshuffles); more like this: March = the same cadence, its next variation; Groove = a new
// seed with the same settings. Around my part keeps his part as written — Next gives other layers.
// Every press either changes what plays or says why not (#1364: Busier sometimes did nothing):
// a step that writes the very same hits (March's busy is a sea level: a cadence with no taps at
// the next level; a sparse Groove) is skipped for the next one, and when none differs the take
// on screen is put back exactly and the line says so.
export function audVary(kind) {
  const a = aud(), cur = S.drTakes[S.drActive];
  a.why = "";
  if (!a.open || !cur) return audRefuse("no Drummer take to change — tap Next first");
  if (!audTop()) return audRefuse("an edit came after this take, so it can't change any more — tap Next for a new take (your edit stays)");
  if (cur.style === "around") return audRefuse("simpler, busier and more like this work in March and Groove — in Around my part, Next gives other layers");
  const march = cur.style === "march", what = march ? "version of this march" : "groove";
  const cands = [];
  if (kind === "more") {
    if (march) {
      if (cur.custom) return audRefuse("an AI take plays as written — ask the song chat for another, or tap Next");
      const L = S.drLast, vs = L && L.style === "march" && L.vs ? L.vs : (cur.v || 0) + 2; // S.drLast is the take on screen: every take and replay sets it
      for (let v = (cur.v || 0) + 1; v < vs; v++) cands.push({...cur, v});
      if (!cands.length) return audRefuse(audNoMore(cur.cadence, vs, "tap Next for another cadence"));
    } else for (let i = 0; i < 4; i++) cands.push({...cur, seed: (Math.random() * 0xFFFFFFFF) >>> 0});
  } else {
    const busy0 = cur.busy ?? cur.energy ?? 3, step = kind === "busier" ? 1 : -1, word = kind === "busier" ? "busiest" : "simplest";
    for (let b = busy0 + step; b >= 1 && b <= 5; b += step) {
      const tk = {...cur, busy: b};
      if (!march && cur.hard === undefined) tk.hard = busy0; // the loudness stays where it was
      cands.push(tk);
    }
    if (!cands.length) return audRefuse("already the " + word + " " + what + " (busy " + busy0 + ")");
  }
  const before = audEntrySig(a.entry);
  for (const tk of cands) {
    const k = audRun(tk);
    if (!a.open) { audRun(cur); return audRefuse((S.drLast && S.drLast.refused) || "the Drummer refused — the take you had is back"); }
    if (audEntrySig(a.entry) === before) continue;
    if (kind === "more" && march && a.pin === tk.cadence) a.pv = Math.max(a.pv, tk.v + 1); // a pinned Next goes on past it
    return audAfterRun(tk, k);
  }
  audRun(cur); // nothing differed: the take on screen again, exactly (Back/chips rely on replays being exact)
  const L = S.drLast;
  if (kind === "more") return audRefuse(march ? audNoMore(cur.cadence, (L && L.vs) || 1, "tap Next for another cadence")
    : "these settings give only this groove here — change busy, fills or feel, or tap Next");
  const last = cands[cands.length - 1].busy;
  return audRefuse("nothing " + kind + " here: busy " + (cands.length > 1 ? cands[0].busy + "–" + last + " play" : last + " plays") + " the same hits as this " + what +
    " in these bars" + (!march ? " — more parts (snare, hats) give busy more to change" : ""));
}
// Remove a take from the audition's list (Josh #1365: "is there any way to delete takes?"). The
// active one gives way to its neighbour, which plays as the audition's take (the same one undo
// step, replaced as Next does); the last one left = mine. A list after Keep just loses the chip.
export function audRemove(i) {
  const a = aud();
  a.why = "";
  if (!S.drTakes[i]) return audRefuse(S.drTakes.length ? "no take " + (i + 1) + " — the list holds " + S.drTakes.length : "no takes to remove");
  if (S.drTakes.length === 1) {
    S.drTakes.splice(0, 1); S.drActive = -1;
    if (a.open) return audMine();
    a.line = "removed the only take"; setInfo(a.line); audUi();
    return true;
  }
  const wasActive = i === S.drActive;
  S.drTakes.splice(i, 1);
  if (i < S.drActive) S.drActive--;
  if (wasActive) {
    const j = Math.min(i, S.drTakes.length - 1);
    if (a.open && audTop()) { audReplay(j); return true; }
    S.drActive = j;
  }
  a.line = (a.line || "").replace(/^take \d+ of \d+/, "take " + (S.drActive + 1) + " of " + S.drTakes.length);
  setInfo("removed take " + (i + 1) + " — " + S.drTakes.length + " left");
  audUi();
  return true;
}
export function audReplay(i) { // a take chip (or Back): that take again, as the audition's take
  const tk = S.drTakes[i];
  if (!tk) return 0;
  const k = audRun(tk);
  if (!aud().open) return 0;
  S.drActive = i;
  audSay(tk, k);
  return k || 1;
}
export function audBack() {
  if (S.drActive <= 0) { setInfo(S.drTakes.length ? "this is the first take" : "no takes yet"); return 0; }
  return audReplay(S.drActive - 1);
}
export function audKeep() {
  const a = aud();
  if (!a.open) { setInfo("no Drummer audition is open"); return false; }
  const n = S.drActive + 1;
  a.open = false; a.entry = null;
  audEndLoop();
  a.why = ""; a.line = "kept take " + n + " — one undo brings back what was there";
  setInfo(a.line);
  audUi();
  return true;
}
export function audMine() { // exactly what the range held before the first take
  const a = aud();
  if (!a.open) { setInfo("no Drummer audition is open"); return false; }
  a.why = "";
  if (audTop()) {
    const e = a.entry;
    S.editUndo.pop();
    S.safetyQuiet = true; try { applyEditEntry(e); } finally { S.safetyQuiet = false; } // "mine" back is an undo of the audition
    scheduleUndoSave();
    a.line = "back to yours — the range is as it was before the first take";
  } else a.line = S.editUndo.includes(a.entry) ? "you edited after the last take — use undo to step back" : "the take was already undone — the range is yours";
  a.open = false; a.entry = null;
  audEndLoop();
  setInfo(a.line);
  audUi();
  return true;
}
export function audSongChanged() { // a different song: the audition ends without touching notes
  if (S.drAud) { S.drAud.open = false; S.drAud.entry = null; S.drAud.loopTouched = false; S.drAud.template = null; S.drAud.line = ""; }
  audUi();
}
export function audUi() { // the sheet's line + buttons and the strip over the roll (shown while the sheet is closed)
  const a = S.drAud, open = !!(a && a.open);
  const el = id => document.getElementById(id);
  const sheetOn = el("drummersheet") && el("drummersheet").classList.contains("on");
  const why = a && a.why;
  if (el("draudline")) { el("draudline").textContent = why || (a ? a.line : ""); el("draudline").classList.toggle("why", !!why); }
  for (const id of ["draudkeep", "draudmine", "audskeep", "audsmine"]) if (el(id)) el(id).disabled = !open;
  for (const id of ["draudback", "audsback"]) if (el(id)) el(id).disabled = !(S.drActive > 0);
  const cur = S.drTakes[S.drActive], vary = open && !!cur && cur.style !== "around";
  for (const id of ["draudsimpler", "draudbusier", "draudmore", "audssimpler", "audsbusier", "audsmore"]) if (el(id)) el(id).disabled = !vary;
  if (el("audstrip")) el("audstrip").style.display = open && !sheetOn ? "" : "none";
  if (el("audsline")) el("audsline").textContent = why || (a ? a.line.split(" · ").slice(0, 2).join(" · ") : ""); // the strip covers the roll: "take 2 of 3 · around 2"; the info line has the rest (a refusal shows whole)
}
export function audWhere(tk) { // "bar 1–bar 9" for a take's range
  const t0 = tk.t0 !== undefined ? tk.t0 : barStartTick(tk.fromBar), t1 = tk.t1 !== undefined ? tk.t1 : barStartTick(tk.toBar + 1);
  return fmtBarBeat(t0) + "–" + fmtBarBeat(t1);
}
export function initAudition1() {
  const on = (id, fn) => { const b = document.getElementById(id); if (b) b.addEventListener("click", fn); };
  on("draudback", () => audBack());
  on("audsback", () => audBack());
  on("audsnext", () => audNext());
  on("draudkeep", () => audKeep());
  on("audskeep", () => audKeep());
  on("draudmine", () => audMine());
  on("audsmine", () => audMine());
  for (const [kind, ids] of [["simpler", ["draudsimpler", "audssimpler"]], ["busier", ["draudbusier", "audsbusier"]], ["more", ["draudmore", "audsmore"]]])
    for (const id of ids) on(id, () => { audVary(kind); if (document.getElementById("drummersheet").classList.contains("on")) drRefresh(); });
  const toggle = () => { if (S.playing) stop(); else if (S.drAud && S.drAud.template) { const tk = S.drAud.template; audRestart(tk.t0 !== undefined ? tk.t0 : barStartTick(tk.fromBar), tk.t1 !== undefined ? tk.t1 : barStartTick(tk.toBar + 1)); } };
  on("draudplay", toggle);
  on("audsplay", toggle);
  // ✕ (the sheet's and the strip's) = close without keeping: an open audition puts back what was
  // there, as mine does (Josh #1364: only Keep seemed to close it). Esc still just hides the sheet.
  on("audsclose", () => audMine());
  S.wmCloseGuards.drummersheet = () => { if (S.drAud && S.drAud.open) audMine(); return true; };
  S.wmOpeners.drummersheet = openDrummer; // reopen what was open (#441): a docked or floating Drummer comes back after a relaunch
  const sheet = document.getElementById("drummersheet");
  if (sheet && typeof MutationObserver !== "undefined") new MutationObserver(() => audUi()).observe(sheet, {attributes: true, attributeFilter: ["class"]}); // closing the sheet shows the strip (D7)
  audUi();
}
