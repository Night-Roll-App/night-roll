import { S } from "../state.js";
import { drGenerate, fmtBarBeat } from "../gen/drummer.js";
import { aroundSummary } from "../gen/around.js";
import { applyEditEntry } from "./note-editor.js";
import { scheduleUndoSave } from "../model/undo-persist.js";
import { play, stop } from "../audio/transport.js";
import { tickToSec } from "../midi/parse.js";
import { barStartTick } from "../model/grid.js";
import { setInfoImpl as setInfo, drawImpl as draw } from "./chrome.js";
import { drRefresh } from "./sheets.js";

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
  a.line = s;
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
function audRefuse(msg) { aud().why = msg; setInfo(msg); return 0; }
function audNoMore(name, vs, then) { return "no more variations of " + name + " — these bars hold " + vs + (vs === 1 ? " take" : " different ones") + "; " + then; }
function audPush(tk) { // run a take as the audition's, then add it to the history
  const a = aud(), k = audRun(tk);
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
export function audVary(kind) {
  const a = aud(), cur = S.drTakes[S.drActive];
  a.why = "";
  if (!a.open || !cur || !audTop()) return audRefuse("no Drummer take to change — tap Next first");
  if (cur.style === "around") return audRefuse("simpler, busier and more like this work in March and Groove — in Around my part, Next gives other layers");
  const tk = {...cur};
  if (kind === "more") {
    if (tk.style === "march") {
      if (tk.custom) return audRefuse("an AI take plays as written — ask the song chat for another, or tap Next");
      const L = S.drLast, nv = (tk.v || 0) + 1; // S.drLast is the take on screen: every take and replay sets it
      if (L && L.style === "march" && L.vs && nv >= L.vs) return audRefuse(audNoMore(tk.cadence, L.vs, "tap Next for another cadence"));
      tk.v = nv;
      if (a.pin === tk.cadence) a.pv = Math.max(a.pv, nv + 1); // a pinned Next goes on past it
    } else tk.seed = (Math.random() * 0xFFFFFFFF) >>> 0;
  } else {
    const b = (tk.busy ?? tk.energy ?? 3) + (kind === "busier" ? 1 : -1);
    if (b < 1 || b > 5) return audRefuse(kind === "busier" ? "already the busiest (busy 5)" : "already the simplest (busy 1)");
    if (tk.style !== "march" && tk.hard === undefined) tk.hard = tk.busy ?? tk.energy ?? 3; // the loudness stays where it was
    tk.busy = b;
  }
  return audPush(tk);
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
  a.line = "kept take " + n + " — one undo brings back what was there";
  setInfo(a.line);
  audUi();
  return true;
}
export function audMine() { // exactly what the range held before the first take
  const a = aud();
  if (!a.open) { setInfo("no Drummer audition is open"); return false; }
  if (audTop()) {
    const e = a.entry;
    S.editUndo.pop();
    applyEditEntry(e);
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
  if (el("draudline")) el("draudline").textContent = a ? a.line : "";
  for (const id of ["draudkeep", "draudmine", "audskeep", "audsmine"]) if (el(id)) el(id).disabled = !open;
  for (const id of ["draudback", "audsback"]) if (el(id)) el(id).disabled = !(S.drActive > 0);
  const cur = S.drTakes[S.drActive], vary = open && !!cur && cur.style !== "around";
  for (const id of ["draudsimpler", "draudbusier", "draudmore", "audssimpler", "audsbusier", "audsmore"]) if (el(id)) el(id).disabled = !vary;
  if (el("audstrip")) el("audstrip").style.display = open && !sheetOn ? "" : "none";
  if (el("audsline")) el("audsline").textContent = a ? a.line.split(" · ").slice(0, 2).join(" · ") : ""; // the strip covers the roll: "take 2 of 3 · around 2"; the info line has the rest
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
  const sheet = document.getElementById("drummersheet");
  if (sheet && typeof MutationObserver !== "undefined") new MutationObserver(() => audUi()).observe(sheet, {attributes: true, attributeFilter: ["class"]}); // closing the sheet shows the strip (D7)
  audUi();
}
