// src/ask/part-writer.js — Write part (Josh #1805/#1806, docs/plans/2026-12-04-write-part-writers.md):
// takes of ONE part from a writer on the Mac bridge — the note model (AMT, free,
// on the Mac) or Claude Sonnet / Opus / Fable, or Both — validated alike and
// handed to ui/part-takes.js's audition. Logic only, no DOM. It sits in ask/
// (not gen/, where the plan put it) because it reads the song through the song
// chat's own bar rows and pitch parser, and gen/ may not import ask/.
// Learning mode: what a writer sends back is reduced to notes (t, d, p, v) here
// and its line carries counts and writer names only — never a key, meter,
// chord or pitch name.
import { S } from "../state.js";
import { askEdge, askAt, askBarAt, askBarLen, askBeatLen, askBeatsPerBar, trackIsDrums, askBarsCount, askGrid, askWithGrid } from "../model/grid.js";
import { tickToSec, secToTick } from "../midi/parse.js";
import { pitchName } from "../theory/chords.js";
import { drBassTrack } from "../gen/drummer.js";
import { trackVoice } from "../audio/voices.js";
import { countUsage } from "../platform/usage.js";
import { askNormChip, askNoteVel, parsePitch, askWritableGate } from "./tools.js";
import { askBarRow } from "./context.js";
import { askHost } from "./host.js";
import { aiUrlOf, aiHeadersOf } from "../../vendor/ai/web/backends.js";
import { stemsNewId, stemsNetErr } from "../import/stems.js";
import { pwArrive, pwUi, pwKeep } from "../ui/part-takes.js";
import { songTitleOfImpl } from "./context.js";

export const PW_WRITERS = [ // the order takes are listed in within a round (R2)
  {id: "amt", label: "Note model"},
  {id: "claude-sonnet", label: "Claude Sonnet"},
  {id: "claude-opus", label: "Claude Opus"},
  {id: "claude-fable", label: "Claude Fable"},
];
export const PW_CHOICES = [{id: "both", label: "Both"}, ...PW_WRITERS];
export const PW_PREFS_KEY = "nr.partwriter"; // a device pref (UI), never song state
export const PW_MAX_BARS = 16;
export const PW_AMT_NOTHING = "Note model wrote nothing — it needs a few bars of this part before the span to follow";
export const PW_MAX_SPAN_S = 60;
export const PW_MAX_WINDOW_S = 95;
export const PW_CONTEXT_BARS = 16;
export const PW_AFTER_BARS = 4;
export const PW_MAX_NOTES = 4000;
export const PW_MAX_TEXT = 60000;
export const PW_POLL_GIVE_UP = 15;
export const PW_BUSY_TRIES = 36; // a 409 is retried every 5 s for up to 3 min
export const PW_NO_BRIDGE = "connect the Mac bridge in ✦ AI settings first — parts are written there";
export const PW_UNREACHABLE = "can't reach the Mac bridge — is it running, and is this device on the tailnet?";
export const PW_OLD_BRIDGE = "the Mac bridge needs an update to write parts";
export const PW_SNAP_S = 0.035;
export const PW_ADDON = "write-part"; // the Mac bridge's add-on that holds the note model (its Settings > Add-ons)
export const PW_INSTALLED = "note model installed — press Write again";

export function pwLabel(w) { const x = PW_CHOICES.find(c => c.id === w); return x ? x.label : String(w || ""); }
export function pwUsageId(w) { return String(w || "").replace(/-/g, "_"); } // usage ids allow no hyphen (R1)
export function pwWritersOf(choice) { return choice === "both" ? ["amt", "claude-sonnet"] : PW_WRITERS.some(w => w.id === choice) ? [choice] : []; }
export function pwPrefs() {
  let p = {};
  try { p = JSON.parse(localStorage.getItem(PW_PREFS_KEY) || "{}") || {}; } catch (err) { p = {}; }
  return {writer: PW_CHOICES.some(c => c.id === p.writer) ? p.writer : "both", takes: [1, 2, 3].includes(p.takes) ? p.takes : 1};
}
export function pwPrefsSave(patch) {
  const p = {...pwPrefs(), ...(patch || {})};
  try { localStorage.setItem(PW_PREFS_KEY, JSON.stringify(p)); } catch (err) { /* private mode */ }
  return p;
}

// ---- the song's system, a track's chip, range and voices (generic rules from track names; no per-game table)
export function pwChip(ti) {
  const m = askNormChip(S.song.tracks[ti] && S.song.tracks[ti].name).match(/^(pulse|triangle|noise|dpcm|wave)\d*$/);
  return m ? m[1] : "";
}
export function pwSystem() {
  const names = S.song.tracks.map(tr => askNormChip(tr.name));
  const has = n => names.includes(n);
  if (has("pulse1") && has("pulse2") && has("triangle")) return "nes";
  if (has("pulse1") && has("pulse2") && has("wave")) return "gb";
  if (names.some(n => /^voice\d/.test(n))) return "snes";
  const k = String(S.songKey || "");
  if (/(^|\/)nes\//.test(k)) return "nes";
  if (/(^|\/)game-boy\//.test(k)) return "gb";
  if (/(^|\/)snes\//.test(k)) return "snes";
  return "other";
}
// the chips' playable ranges as stage 0 used them (docs/research/2026-12-04-note-models.md): the NES
// pulse's lowest usable period and the triangle's octave-down timer; the Game Boy's 11-bit dividers
export function pwRange(ti) {
  const sys = pwSystem(), chip = pwChip(ti);
  if (sys === "nes" && chip === "pulse") return [33, 108];
  if (sys === "nes" && chip === "triangle") return [21, 96];
  if (sys === "gb" && chip === "pulse") return [36, 108];
  if (sys === "gb" && chip === "wave") return [36, 96];
  return [24, 108]; // write_notes' own range
}
export function pwMono(ti) { // one note at a time: a chip channel, an SNES voice, or a track whose notes never overlap
  const sys = pwSystem(), tr = S.song.tracks[ti];
  if ((sys === "nes" || sys === "gb") && pwChip(ti)) return true;
  if (/^voice\d/.test(askNormChip(tr.name))) return true;
  const ns = tr.notes.filter(n => !n.gone).sort((a, b) => a.t - b.t);
  if (!ns.length) return false;
  for (let i = 0; i + 1 < ns.length; i++) if (ns[i].t + ns[i].d > ns[i + 1].t + 1) return false;
  return true;
}
// native-rate seconds (the request never depends on his practice tempo)
export function pwSec(tick) { return tickToSec(S.song, tick) * S.playRate; }
export function pwTick(sec) { return secToTick(S.song, sec / S.playRate); }
export function pwTrackName(ti) { const tr = S.song.tracks[ti]; return (tr && tr.name) || "track " + (ti + 1); }
export function pwBars(a, b) { return a === b ? "bar " + a : "bars " + a + " through " + b; }

// ---- the request (plan §5.2): every track's notes in seconds from the window's start, read through
// the song's tempo map; the target's own notes inside the span left out (a take is a rewrite)
export function pwRequest(o) {
  if (!S.song) throw new Error("no song open");
  const ti = o.ti, tr = S.song.tracks[ti];
  if (!tr) throw new Error("pick a track to write");
  if (tr.kind === "audio") throw new Error("that track is a recording — pick a note track");
  if (trackIsDrums(ti)) throw new Error("the Drummer writes drums — pick a pitched track");
  const nBars = askBarsCount();
  const fromBar = Math.round(+o.fromBar), toBar = Math.round(+o.toBar);
  if (!(fromBar >= 1)) throw new Error("say the bars to write (from bar 1)");
  if (!(toBar >= fromBar)) throw new Error("the last bar comes before the first");
  if (toBar - fromBar + 1 > PW_MAX_BARS) throw new Error("a part is written at most " + PW_MAX_BARS + " bars at a time — " + pwBars(fromBar, toBar) + " are " + (toBar - fromBar + 1));
  if (toBar > nBars) throw new Error(pwBars(fromBar, toBar) + " don't all exist — this song has " + nBars + " bar" + (nBars === 1 ? "" : "s"));
  const t0 = askEdge(fromBar), t1 = askEdge(toBar + 1);
  const spanS = pwSec(t1) - pwSec(t0);
  if (spanS > PW_MAX_SPAN_S) throw new Error(pwBars(fromBar, toBar) + " last " + Math.round(spanS) + " s — a part is written at most " + PW_MAX_SPAN_S + " s of music at a time; pick fewer bars");
  let afterBar = Math.min(nBars, toBar + PW_AFTER_BARS); // the target's own notes just after the span: the model hears where the part goes next
  let wb = Math.max(1, fromBar - PW_CONTEXT_BARS);
  const winS = () => pwSec(askEdge(afterBar + 1)) - pwSec(askEdge(wb));
  while (winS() > PW_MAX_WINDOW_S && afterBar > toBar) afterBar--;
  while (winS() > PW_MAX_WINDOW_S && wb < fromBar) wb++;
  const w0 = askEdge(wb), w1 = askEdge(afterBar + 1), w0s = pwSec(w0);
  const rel = t => Math.round((pwSec(t) - w0s) * 1000) / 1000;
  const barStarts = [];
  for (let b = wb; b <= afterBar + 1; b++) barStarts.push(rel(askAt(b)));
  const [lo, hi] = pwRange(ti);
  const tracks = [];
  let total = 0;
  S.song.tracks.forEach((x, i) => {
    if (x.kind === "audio") return;
    const notes = [];
    for (const n of x.notes) {
      if (n.gone || n.t < w0 || n.t >= w1) continue;
      if (i === ti && n.t >= t0 && n.t < t1) continue;
      const s = rel(n.t), e = rel(Math.min(n.t + n.d, w1));
      notes.push([s, Math.max(0.001, Math.round((e - s) * 1000) / 1000), n.p]);
    }
    notes.sort((a, b) => a[0] - b[0] || a[2] - b[2]);
    total += notes.length;
    tracks.push({name: pwTrackName(i), chip: pwChip(i), voice: String(trackVoice(i) || ""), drums: !!trackIsDrums(i), notes, ti: i});
  });
  while (total > PW_MAX_NOTES) { // far context goes first: drop the earliest context note of the busiest track
    let best = null;
    for (const t of tracks) if (t.notes.length && t.notes[0][0] < rel(t0) && (!best || t.notes.length > best.notes.length)) best = t;
    if (!best) break;
    best.notes.shift(); total--;
  }
  const target = tracks.findIndex(t => t.ti === ti);
  const req = {
    writer: o.writer || "amt", takes: Math.max(1, Math.min(3, Math.round(+o.takes || 1))), seed: (+o.seed >>> 0) || 0,
    name: (pwTrackName(ti) + ", " + pwBars(fromBar, toBar)).slice(0, 120), song: String(songTitleOfImpl(S.songKey) || "").slice(0, 80), system: pwSystem(),
    span: {start: rel(t0), end: rel(t1), bars: toBar - fromBar + 1},
    barStarts,
    target: {index: target, lo, hi},
    tracks: tracks.map(({ti: _, ...t}) => t),
  };
  if (o.hint) req.hint = String(o.hint).replace(/[\u0000-\u001f\u007f]/g, " ").slice(0, 120);
  if (String(req.writer).startsWith("claude-")) req.text = pwText({ti, fromBar, toBar, wb, afterBar, lo, hi, hint: req.hint});
  const win = {ti, t0, t1, w0, w0s, fromBar, toBar, lo, hi, mono: pwMono(ti), bass: drBassTrack() === ti, g: askGrid()}; // g: the takes are read on the ruler the request counted (review A4)
  return {req, win};
}
// The Claude writer's prompt: the song chat's own bar rows (askBarRow, the format read_bars
// returns) for every track over the window — with no key line at all, in either mode — then
// what to write. The target's rows inside the span are left out (a rewrite).
export function pwText(o) {
  const bt = askBarLen(), qt = askBeatLen(), beats = askBeatsPerBar();
  const head = [
    "# The other parts, one row per bar: bar|beat pitch/duration … — beat 1 = the bar's first beat, " + beats + " beats per bar; duration in beats;",
    "# a pitch's octave and a duration carry over from the note before it in the same row (C4 = middle C). Drum rows read beat#drum.",
  ];
  const blocks = []; // per track: header + rows (each row tagged with its bar, so a cap trims the earliest bars, never a header)
  S.song.tracks.forEach((tr, i) => {
    if (tr.kind === "audio") return;
    const rows = [];
    for (let k = o.wb; k <= o.afterBar; k++) {
      if (i === o.ti && k >= o.fromBar && k <= o.toBar) continue;
      const row = askBarRow(tr, i, k, bt, qt, null);
      if (row) rows.push({k, row});
    }
    blocks.push({head: "T" + (i + 1) + " " + pwTrackName(i) + (trackIsDrums(i) ? " [drums]" : "") + (i === o.ti ? " (the part to write)" : ""), rows});
  });
  const render = from => blocks.map(b => { const r = b.rows.filter(x => x.k >= from).map(x => x.row); return [b.head, ...(r.length ? r : ["(no notes in these bars)"])].join("\n"); }).join("\n");
  let from = o.wb, text = render(from);
  const cap = (o.maxText || PW_MAX_TEXT) - 600;
  while (text.length > cap && from < o.fromBar) text = render(++from); // context bars go first, earliest first
  const tail = [
    "WRITE: " + pwTrackName(o.ti) + ", " + pwBars(o.fromBar, o.toBar),
    "RANGE: " + pitchName(o.lo, 0) + " to " + pitchName(o.hi, 0),
    "ONE VOICE: " + (pwMono(o.ti) ? "yes" : "no"),
  ];
  if (o.hint) tail.push("ASKED FOR: " + o.hint);
  return head.join("\n") + "\n" + text + "\n\n" + tail.join("\n");
}

// ---- what writers send back → hits {t, d, p, v} in display ticks, nothing else kept
function pwSnap(tick, bs, qt) { // onto a 1/4- or 1/3-beat line when within PW_SNAP_S of it, else as it came
  let best = tick, bestErr = Infinity;
  for (const step of [qt / 4, qt / 3]) {
    const g = bs + Math.round((tick - bs) / step) * step, err = Math.abs(pwSec(g) - pwSec(tick));
    if (err < bestErr) { bestErr = err; best = g; }
  }
  return bestErr <= PW_SNAP_S ? best : tick;
}
export function pwHitsFromSeconds(notes, win) { // the note model: [[t, d, p], …] in seconds from the window's start
  const qt = askBeatLen(), hits = [];
  let bad = 0, snapped = 0;
  for (const n of Array.isArray(notes) ? notes : []) {
    if (!Array.isArray(n) || n.length < 3 || !n.slice(0, 3).every(Number.isFinite) || !(n[1] > 0) || n[2] < 0 || n[2] > 127) { bad++; continue; }
    const raw = pwTick(win.w0s + n[0]), rawEnd = pwTick(win.w0s + n[0] + n[1]);
    const bs = askAt(askBarAt(raw));
    const t = pwSnap(raw, bs, qt), e = pwSnap(rawEnd, askAt(askBarAt(rawEnd)), qt);
    if (Math.abs(t - raw) > 0.5) snapped++;
    hits.push({t: Math.round(t), d: Math.round(e - t), p: Math.round(n[2]), v: askNoteVel(Math.round(t), bs)});
  }
  return {hits, bad, snapped};
}
export function pwHitsFromBars(notes) { // Claude: {bar, beat, dur_beats, pitch}; a bad note is dropped and counted, never the whole take (R9)
  const qt = askBeatLen(), beats = askBeatsPerBar(), hits = [];
  let bad = 0;
  for (const n of Array.isArray(notes) ? notes : []) {
    if (!n || typeof n !== "object" || !Number.isInteger(n.bar) || n.bar < 1 || typeof n.beat !== "number" || !(n.beat >= 1 && n.beat < beats + 1) ||
        typeof n.dur_beats !== "number" || !(n.dur_beats > 0)) { bad++; continue; }
    const p = parsePitch(n.pitch);
    if (p === null || p < 0 || p > 127) { bad++; continue; }
    const bs = askAt(n.bar), t = Math.round(askAt(n.bar, n.beat));
    hits.push({t, d: Math.round(n.dur_beats * qt), p, v: askNoteVel(t, bs)});
  }
  return {hits, bad, snapped: 0};
}
// The one validator every writer's take passes (plan §6.3), each fix counted:
// outside the bars → dropped (a note running past the end is cut there); out of range → moved by
// octaves, else dropped; a one-voice track keeps one note per onset (the highest; the lowest on the
// song's bass track) and a note still sounding at the next onset ends there; exact duplicates and
// notes under 20 ticks are dropped. The note is counts only.
export function pwValidate(hits, ctx) {
  const f = {outside: 0, moved: 0, range: 0, chord: 0, cut: 0, held: 0, bad: ctx.bad || 0, snapped: ctx.snapped || 0};
  let out = [];
  for (const h0 of hits || []) {
    const h = {t: h0.t, d: h0.d, p: h0.p, v: h0.v};
    if (!(h.t >= ctx.t0 && h.t < ctx.t1)) { f.outside++; continue; }
    if (h.t + h.d > ctx.t1) h.d = ctx.t1 - h.t;
    if (h.p < ctx.lo || h.p > ctx.hi) {
      let p = h.p;
      while (p < ctx.lo) p += 12;
      while (p > ctx.hi) p -= 12;
      if (p < ctx.lo || p > ctx.hi) { f.range++; continue; }
      h.p = p; f.moved++;
    }
    out.push(h);
  }
  out.sort((a, b) => a.t - b.t || a.p - b.p || a.d - b.d);
  out = out.filter((h, i) => { const k = out[i - 1]; if (k && k.t === h.t && k.p === h.p && k.d === h.d) { f.bad++; return false; } return true; });
  if (ctx.mono) {
    const keep = [];
    for (let i = 0; i < out.length;) {
      let j = i; while (j < out.length && out[j].t === out[i].t) j++;
      const group = out.slice(i, j);
      keep.push(ctx.bass ? group[0] : group[group.length - 1]);
      f.chord += group.length - 1;
      i = j;
    }
    for (let i = 0; i + 1 < keep.length; i++) if (keep[i].t + keep[i].d > keep[i + 1].t) { keep[i].d = keep[i + 1].t - keep[i].t; f.cut++; }
    // a note of his that starts before the bars and rings into them stays (a take erases by onset):
    // take notes under it would sound two at once on a one-voice channel, so they start after it ends
    const he = ctx.heldEnd || 0;
    out = keep.filter(h => {
      if (h.t >= he) return true;
      f.held++;
      if (h.t + h.d <= he) return false;
      h.d = h.t + h.d - he; h.t = he; return true;
    });
  }
  out = out.filter(h => { if (h.d < 20) { f.bad++; return false; } return true; });
  const bits = [];
  if (f.snapped) bits.push("snapped " + f.snapped + " to the beat grid");
  if (f.moved) bits.push("moved " + f.moved + " into range");
  if (f.outside) bits.push("dropped " + f.outside + " outside the bars");
  if (f.range) bits.push("dropped " + f.range + " out of range");
  if (f.chord) bits.push("dropped " + f.chord + " stacked note" + (f.chord === 1 ? "" : "s"));
  if (f.held) bits.push("moved or dropped " + f.held + " under a note held into the bars");
  if (f.cut) bits.push("shortened " + f.cut + " overlap" + (f.cut === 1 ? "" : "s"));
  if (f.bad) bits.push("dropped " + f.bad + " unusable");
  const note = out.length + " note" + (out.length === 1 ? "" : "s") + " · " + (bits.length ? bits.join(" · ") : "nothing fixed");
  return {hits: out, fixes: f, note, dropped: f.outside + f.range + f.chord + f.bad};
}
export function pwTakeOf(writer, item, win) { // one finished take from the bridge → {hits, note, dropped} (validated), or {empty: sentence}
  if (writer === "amt" && !(Array.isArray(item.notes) && item.notes.length)) return {empty: PW_AMT_NOTHING};
  const conv = askWithGrid(win.g === undefined ? askGrid() : win.g, () => writer === "amt" ? pwHitsFromSeconds(item.notes, win) : pwHitsFromBars(item.notes));
  let heldEnd = 0;
  const tr = S.song && S.song.tracks[win.ti];
  for (const n of tr ? tr.notes : []) if (!n.gone && n.t < win.t0 && n.t + n.d > win.t0) heldEnd = Math.max(heldEnd, Math.min(n.t + n.d, win.t1));
  const v = pwValidate(conv.hits, {...win, bad: conv.bad, snapped: conv.snapped, heldEnd});
  if (!v.hits.length) return {empty: pwLabel(writer) + ": nothing usable came back (" + v.dropped + " note" + (v.dropped === 1 ? "" : "s") + " dropped)"};
  return v;
}

// ---- HTTP: the app's bridge headers + x-nr-app (the parts routes require it, like stems)
export function pwUrl(path) { const base = aiUrlOf(askHost()); return base ? base + path : ""; }
export function pwHeaders(extra) {
  const host = askHost();
  return Object.assign({}, aiHeadersOf(host), {"x-nr-app": (host && host.app) || "night-roll"}, extra || {});
}
async function pwJson(r) { try { return await r.json(); } catch (err) { return null; } }
export function pwDelete(id) { return fetch(pwUrl("/v1/parts/" + id), {method: "DELETE", headers: pwHeaders()}).catch(() => {}); }
export function pwPostKept(id, n) { return fetch(pwUrl("/v1/parts/" + id + "/kept"), {method: "POST", headers: pwHeaders({"content-type": "application/json"}), body: JSON.stringify({take: n | 0})}).catch(() => {}); }
function pwSleep(ms) { return S.pwPollMs <= 0 ? Promise.resolve() : new Promise(r => setTimeout(r, ms)); } // tests set pwPollMs = 0

export function pwState() {
  if (!S.pw) S.pw = {open: false, entry: null, ti: -1, t0: 0, t1: 0, fromBar: 0, toBar: 0, songKey: null, win: null, takes: [], active: -1,
    jobs: [], round: 0, writers: [], takesEach: 1, hint: "", loopTouched: false, loopWas: null, line: "", why: ""};
  return S.pw;
}
export function pwRunning() { return !!(S.pw && S.pw.jobs.some(j => j.status === "starting" || j.status === "waiting" || j.status === "running")); }

// ---- starting a round: one job per writer (Both = two POSTs, so each has its own status,
// error and cancel). Checks run first and throw one plain sentence; the jobs run on.
export function pwStart(o) {
  const gate = askWritableGate();
  if (gate) throw new Error(gate);
  const writers = Array.isArray(o.writers) ? o.writers : pwWritersOf(o.writer || "both");
  if (!writers.length) throw new Error("writer must be one of: both, note model, Claude Sonnet, Claude Opus, Claude Fable");
  if (!pwUrl("")) throw new Error(PW_NO_BRIDGE);
  if (pwRunning()) throw new Error("takes are still being written — wait for them, or ✕ cancels one");
  const takes = Math.max(1, Math.min(3, Math.round(+o.takes || 1)));
  const built = {};
  for (const w of writers) built[w] = pwRequest({...o, writer: w, takes});
  const {win} = built[writers[0]];
  const pw = pwState();
  const same = pw.songKey === S.songKey && pw.ti === win.ti && pw.t0 === win.t0 && pw.t1 === win.t1;
  if (!same && pw.open) pwKeep(); // a take still playing on the old target is kept first (its vote counted), as a Drummer audition is (Q13)
  if (!same) { pw.takes = []; pw.active = -1; pw.jobs = []; pw.entry = null; pw.open = false; }
  pw.decided = false; // the new round's first take plays at once // a new target: the list starts over (an open take is put back by the next take, as the Drummer's Next does)
  Object.assign(pw, {ti: win.ti, t0: win.t0, t1: win.t1, fromBar: win.fromBar, toBar: win.toBar, songKey: S.songKey, win, writers, takesEach: takes, hint: o.hint || "", why: ""});
  pw.round++;
  pw.jobs = pw.jobs.filter(j => (j.status === "done" && j.landed) || j.status === "installing"); // finished rows with takes stay (and a running install's row); failed ones give way
  for (const w of writers) {
    const job = {id: stemsNewId(), writer: w, status: "starting", line: "starting…", round: pw.round, seen: [], landed: 0, cancelled: false};
    pw.jobs.push(job);
    countUsage("part.write." + pwUsageId(w));
    job.promise = pwRunJob(job, built[w].req, pw);
  }
  pwUi();
  return {note: "Writing " + pwTrackName(win.ti) + ", " + pwBars(win.fromBar, win.toBar) + ": " + writers.map(pwLabel).join(" + ") +
    " — takes land in the takes list in about a minute; say next, back, keep or mine"};
}
function pwEnd(job, status, line) { job.status = status; job.line = line; pwUi(); }
function pwProgress(job, st) {
  const k = st.takes > 1 && st.take ? "take " + st.take + " of " + st.takes + " · " : "";
  if (job.writer === "amt" && st.stage === "load") return k + "loading the model…";
  if (job.writer === "amt" && st.bars) return k + "writing bar " + Math.max(1, Math.min(st.bars, (st.bar | 0) || 1)) + " of " + st.bars + (st.notes ? " · " + st.notes + " notes" : "");
  return k + "writing…";
}
async function pwRunJob(job, body, pw) {
  const alive = () => S.pw === pw && S.songKey === pw.songKey && !job.cancelled;
  for (let tries = 0; ; tries++) {
    let r;
    try { r = await fetch(pwUrl("/v1/parts/" + job.id), {method: "POST", headers: pwHeaders({"content-type": "application/json"}), body: JSON.stringify(body)}); }
    catch (err) { return pwEnd(job, "error", stemsNetErr(err).message); } // a POST that can't connect says so at once (R13)
    if (!alive()) { if (r.ok) pwDelete(job.id); return; }
    if (r.ok) break;
    const j = await pwJson(r);
    if (r.status === 404) return pwEnd(job, "error", PW_OLD_BRIDGE);
    const msg = (j && j.error && j.error.message) || "the bridge answered " + r.status;
    if (r.status === 503 && j && j.install) { // the note model is not on the Mac: offer to install it from here when the bridge lets this device
      const a = await pwAddon();
      if (!alive()) return;
      if (a && Array.isArray(a.actions) && a.actions.includes("install")) { job.canInstall = true; return pwEnd(job, "error", pwNotInstalled(a)); }
      if (a && a.job) { job.canInstall = false; pwEnd(job, "installing", pwInstallLine(a)); return pwInstallWatch(job, pw); } // someone already started it: show its progress
      return pwEnd(job, "error", msg);
    }
    if (r.status === 409 && tries < PW_BUSY_TRIES) {
      job.status = "waiting"; job.line = msg + " — waiting…"; pwUi();
      await pwSleep(5000);
      if (!alive()) return;
      continue;
    }
    return pwEnd(job, "error", msg);
  }
  job.status = "running"; job.line = job.writer === "amt" ? "starting the model…" : "writing…"; pwUi();
  let errs = 0;
  for (;;) {
    await pwSleep(S.pwPollMs);
    if (!alive()) { if (!job.cancelled && S.pw !== pw) pwDelete(job.id); return; }
    let r, st;
    try { r = await fetch(pwUrl("/v1/parts/" + job.id), {headers: pwHeaders(), cache: "no-store"}); st = (await pwJson(r)) || {}; }
    catch (err) { if (++errs >= PW_POLL_GIVE_UP) return pwEnd(job, "error", PW_UNREACHABLE + " (" + errs + " tries) — the Mac may still finish; Write again to ask"); continue; }
    if (!alive()) return;
    if (!r.ok) {
      if (r.status === 404) return pwEnd(job, "error", "the Mac lost this job — Write again");
      if (++errs >= PW_POLL_GIVE_UP) return pwEnd(job, "error", "the bridge keeps answering " + r.status);
      continue;
    }
    errs = 0;
    for (const item of Array.isArray(st.done) ? st.done : []) {
      if (!item || job.seen.includes(item.n)) continue;
      job.seen.push(item.n);
      const tk = pwTakeOf(job.writer, item, pw.win);
      if (tk.empty) { job.empty = tk.empty; countUsage("part.empty." + pwUsageId(job.writer)); continue; }
      job.landed++;
      pwArrive(job, {writer: job.writer, hits: tk.hits, note: tk.note, secs: +item.secs || 0, jobId: job.id, n: item.n, round: job.round});
    }
    if (st.status === "error") return pwEnd(job, "error", String(st.error || "the writer failed"));
    if (st.status === "cancelled") return pwEnd(job, "cancelled", "cancelled");
    if (st.status === "done") return pwEnd(job, "done", job.landed ? (job.landed === 1 ? "take ready" : job.landed + " takes ready") : (job.empty || pwLabel(job.writer) + ": nothing came back").replace(/^[^:]+: /, ""));
    job.line = pwProgress(job, st); pwUi();
  }
}
// ---- installing the note model from this screen (Josh #862): the bridge's add-on install job.
// The bridge takes the start only from a device that carries its token, and runs one install at
// a time; this screen can start it and watch it, never cancel, update or remove it.
async function pwAddon() { // the add-on's row from GET /v1/addons, or null (an older bridge, no network)
  try {
    const r = await fetch(pwUrl("/v1/addons"), {headers: pwHeaders(), cache: "no-store"});
    if (!r.ok) return null;
    const j = await pwJson(r);
    return (j && Array.isArray(j.addons) && j.addons.find(a => a && a.id === PW_ADDON)) || null;
  } catch (err) { return null; }
}
function pwNotInstalled(a) { const w = a && a.download && a.download.words; return "note model not installed" + (w ? " (" + w + ")" : ""); }
function pwInstallLine(a) {
  const j = (a && a.job) || {};
  const step = String(j.step || "").replace(/^./, c => c.toLowerCase());
  return "installing" + (step ? ": " + step : "…") + (typeof j.pct === "number" ? ", " + Math.round(j.pct * 100) + "%" : "");
}
export async function pwInstall(id) {
  const pw = S.pw, job = pw && pw.jobs.find(j => j.id === id);
  if (!job || !job.canInstall || job.status === "installing") return false;
  job.canInstall = false;
  pwEnd(job, "installing", "starting the install…");
  let r;
  try { r = await fetch(pwUrl("/v1/addons/" + PW_ADDON + "/install"), {method: "POST", headers: pwHeaders({"content-type": "application/json"}), body: "{}"}); }
  catch (err) { job.canInstall = true; pwEnd(job, "error", stemsNetErr(err).message); return false; }
  if (!r.ok && r.status !== 409) { // 409: an install is already running on the Mac — watch that one
    const j = await pwJson(r);
    job.canInstall = r.status !== 404;
    pwEnd(job, "error", r.status === 404 ? PW_OLD_BRIDGE : (j && j.error && j.error.message) || "the bridge answered " + r.status);
    return false;
  }
  countUsage("part.install");
  job.promise = pwInstallWatch(job, pw);
  return true;
}
async function pwInstallWatch(job, pw) {
  let errs = 0;
  for (;;) {
    await pwSleep(S.pwPollMs);
    if (S.pw !== pw || !pw.jobs.includes(job)) return; // the Mac goes on installing; this row is gone
    const a = await pwAddon();
    if (S.pw !== pw) return;
    if (!a) { if (++errs >= PW_POLL_GIVE_UP) return pwEnd(job, "error", PW_UNREACHABLE + " — the Mac may still be installing"); continue; }
    errs = 0;
    if (a.job) { job.line = pwInstallLine(a); pwUi(); continue; }
    if (a.state === "ready" || a.state === "update") return pwEnd(job, "installed", PW_INSTALLED);
    const last = a.last || {};
    job.canInstall = Array.isArray(a.actions) && a.actions.includes("install");
    return pwEnd(job, "error", last.status === "cancelled" ? "the install was cancelled on the Mac" : "install failed: " + String(last.error || "no reason was given"));
  }
}
export function pwCancel(id) {
  const job = S.pw && S.pw.jobs.find(j => j.id === id || j.writer === id);
  if (!job || !["starting", "waiting", "running"].includes(job.status)) return false;
  job.cancelled = true;
  pwEnd(job, "cancelled", "cancelled");
  pwDelete(job.id);
  return true;
}
