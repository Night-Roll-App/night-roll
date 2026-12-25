import { tickToSec } from "../midi/parse.js";
import { S } from "../state.js";
import { clipLen } from "../model/song.js";
import { chip } from "./chip.js";
import { gameVoicesInSong } from "./voices.js";
import { sf2VoicesInSong } from "./voices.js";
import { gamePreloadTokens } from "./voices.js";
import { sfFileFor } from "./voices.js";
import { trackVoice } from "./voices.js";
import { sfBank } from "./voices.js";
import { forEachClip } from "./clips.js";
import { audioBufCache } from "./clips.js";
import { audioCacheKey } from "./clips.js";
import { setPlayBtn } from "../ui/controls.js";
import { logDebug } from "../hooks.js";
import { setInfo } from "../hooks.js";
import { updateChipBtn } from "../hooks.js";
import { ensureAudio } from "./engine.js";
import { audioSessionType } from "../platform/native.js";
import { resumeAudio } from "./engine.js";
import { logErr } from "../hooks.js";
import { openMaster } from "./engine.js";
import { stretchEnsureAll } from "./clips.js";
import { sfWaitForSong } from "./voices.js";
import { gameWaitForSong } from "./voices.js";
import { met } from "./metronome.js";
import { ensureMetGain } from "./metronome.js";
import { beatsPerBarDisp } from "../model/grid.js";
import { secToTick } from "../midi/parse.js";
import { glidePreds } from "../midi/parse.js";
import { beatTicks } from "../model/grid.js";
import { metClick } from "./metronome.js";
import { pickupBeats, pickupTicks } from "../model/grid.js";
import { recOpenEnded } from "../model/song.js";
import { applyLevels } from "./levels.js";
import { loudApplyNext } from "./levels.js";
import { chipStreamAdopt } from "./chip-stream.js";
import { chipFillWait } from "./chip-stream.js";
import { trackGain } from "./engine.js";
import { chipActive } from "./chip.js";
import { hearMidi } from "./chip.js";
import { chipStreamStart } from "./chip-stream.js";
import { chipStart } from "./chip.js";
import { chipSeamPump } from "./chip.js";
import { trackIsDrums } from "../model/grid.js";
import { scheduleNote } from "./voices.js";
import { clipClamp } from "./clips.js";
import { srAnnounce } from "../hooks.js";
import { songTitleOf } from "../hooks.js";
import { chipStreamPump } from "./chip-stream.js";
import { chipKeepPitch } from "./chip-pitch.js";
import { chipKpStart } from "./chip-pitch.js";
import { chipKpPump } from "./chip-pitch.js";
import { chipKpWaitFirst } from "./chip-pitch.js";
import { albumAdvance } from "../hooks.js";
import { pxPerTick } from "../render/roll.js";
import { wrap } from "../render/roll.js";
import { updateSubtitle } from "../hooks.js";
import { playbackFrame } from "../hooks.js";
import { recFinish } from "../hooks.js";
import { draw } from "../hooks.js";
import { chipStopSrcs } from "./chip.js";
import { setControl } from "../ui/controls.js";
import { seamAt, seamPassStart, seamSegFromTicks, seamAroundLoop, seamSpansText } from "./seam.js";
import { barTicks } from "../model/rollnotes.js";
import { countUsage } from "../platform/usage.js";

// audio export: play ONCE, whole song, no loop
export function currentLoop() { // "loop: B.Q" = at the anchor (jump point), return to B.Q
  // `looped` says whether this segment is a REAL loop body (a loop:
  // annotation was found) as opposed to just the whole through-composed
  // song — album play (below) uses it to decide whether repeating the
  // segment for extra passes means anything, or would just replay a
  // non-looping jingle and call it "two bars" (Josh, 2026-09-29)
  const whole = {start: 0, end: tickToSec(S.song, S.songEndTick), looped: false};
  if (S.exporting) return whole;
  const dir = S.rollnotes.find(n => n.loopTo !== undefined);
  if (!dir) return whole;
  const start = tickToSec(S.song, dir.loopTo);
  // anchor past the target = the jump point; an anchor at/before the target
  // (e.g. auto-written files anchored at [1.1]) means jump at song end
  const end = dir.start > dir.loopTo
    ? Math.min(tickToSec(S.song, dir.start), whole.end) : whole.end;
  return start < end ? {start, end, looped: true} : whole;
}
// The loop seam's two spans in ticks (null: no loop: annotation) — A is the
// bars before the jump point, B the bars after the return target (seam.js)
export function loopSeamSpans(bars, bt = barTicks()) { // bt: the bar the count is in (Ask passes the ruler's: a capture's own beat)
  const dir = S.song && S.rollnotes.find(n => n.loopTo !== undefined);
  const sp = dir ? seamAroundLoop(dir.loopTo, dir.start, bt, S.songEndTick, bars) : null;
  const q = Math.max(1, Math.round(S.song.ppq / 4)), r = t => Math.round(t / q) * q; // fractional bars land on a 16th
  return sp && sp.map(s => ({a: r(s.a), b: Math.min(S.songEndTick, r(s.b))}));
}
export function audioStopSrcs() {
  for (const s of S.audioSrcs) { try { s.stop(); } catch (err) { /* already done */ } }
  S.audioSrcs = [];
}
// ---------------------------------------------------------------- album play
// The album is a STRIP, the transport is the song (advisor's ruling after Josh
// found the first version confusing, 2026-09-14). Start from File → Open… →
// album → 💿 Play album; a tinted strip appears under the track row for exactly
// as long as the run lasts: 3/19, the song, what's next, ⏮ Prev, ⏭ Next, ✕.
// The transport never changes meaning: ⏮ is bar 1, ▶/■/Space start and stop
// THIS song — inside a run ■ is a pause and ▶ resumes, the album carries on.
// Every song here loops forever on its own, so the run decides the ending:
// the intro plus ALBUM_PASSES of the loop body (the OST-CD convention), a
// fade, then the next song; the list wraps forever (no repeat control — "this
// song forever" is ✕, since plain ▶ already loops). Leaving happens only on
// actions that change WHAT is loaded: ✕, picking a song, ●, Download audio.
// Nothing pops mid-run — a newer repo save is kept out of the way, not asked about.
export const CYCLE_MIN_SEC = 0.25; // a ruler cycle shorter than this plays as no cycle (native LoopRange.minLength)
export const ALBUM_PASSES = 2, ALBUM_CAP_SEC = 300, ALBUM_FADE = 1.5, ALBUM_MAX_FAILS = 3;
// the Retro Player sets its own fade (Settings → Fade, S.player.fade); album play on the DAW keeps ALBUM_FADE
export function albumFadeSec() { const f = S.player && S.player.fade; return Number.isFinite(f) && f >= 0 ? f : ALBUM_FADE; }
// no autoplay without a gesture — a reload with ?album=, or a relaunch with a run
// remembered (ff1roll-lastalbum, Josh #205/#206), re-arms it (armAlbumLink) paused at
// the start of the song it was on; ▶ carries on
export function albumNextIdx(idx, len) { return ((idx % len) + len) % len; }
// wraps both ways
export function albumPrevIdx(idx, len) { return albumNextIdx(idx - 1, len); }
export function albumEndSec(seg, wholeEnd, hasMaterial, passes = ALBUM_PASSES, cap = ALBUM_CAP_SEC) {
  const len = seg.end - seg.start;
  const end = hasMaterial && len > 0 ? seg.end + (passes - 1) * len : wholeEnd; // pass 1 = intro + body; each further pass = the body again
  return Math.min(end, cap);
}

export function playSec() { return playSecAt(S.audio.currentTime); } // current position on the song timeline, seconds
// What the ear hears lags the context clock: currentTime is where the graph renders, the speaker plays it
// outputLatency later — 16 ms on a Mac's own output (Brave), 150–300 ms over Bluetooth (Josh #1921: "Retro play
// header seems ahead of the music", AirPods/Bluetooth on the iPhone). Marks a person reads (playhead, clock, scrubber)
// use heardSec(), and so do the spot ■ / pause park on and Record's keys (follow-ups: a stop no longer steps the cursor
// forward, a key in time with the music no longer lands late); the scheduler, loop seams, the metronome and seamless
// restarts (a mute change, a fill hold) keep playSec(). The figure is read live
// every frame, never a constant: AudioContext.outputLatency where the browser has it, else the Retro shell's
// AVAudioSession outputLatency + ioBufferDuration (S.outLatencyNative, re-sent on every route change), else
// baseLatency; the larger when both are there (they measure the same path, so never added). Every edition: the
// Retro Player, Night Roll on the web and the iPad app's web build (its shell answers the same NowPlaying.latency).
export const OUT_LATENCY_MAX_SEC = 1; // a figure past this is a bad report, not a device
export function outputLatencySec() {
  if (!S.audio) return 0;
  const ok = v => Number.isFinite(v) && v > 0 ? v : 0;
  const web = ok(S.audio.outputLatency) || ok(S.audio.baseLatency);
  return Math.min(OUT_LATENCY_MAX_SEC, Math.max(web, ok(S.outLatencyNative)));
}
export function heardSec() { return playSecAt(S.audio.currentTime - outputLatencySec()); }
export function playSecAt(t) { // …at context time t (a fill session's whole render starts at a T just ahead: chip-stream.js)
  if (S.loopSeg && S.loopSeg.spans) return seamAt(S.loopSeg.spans, t - S.playT0).pos; // a seam cycle: spans back to back (seam.js)
  const s = Math.max(0, t - S.playT0) + S.playOffset; // playT0 starts slightly ahead; a count-in holds the playhead at its start, even mid-song
  if (!S.loopSeg || S.loopSeg.end <= S.loopSeg.start) return s;
  return s < S.loopSeg.end ? s : S.loopSeg.start + (s - S.loopSeg.end) % (S.loopSeg.end - S.loopSeg.start);
}

export function buildSchedule() {
  // all tracks scheduled; per-track gain nodes apply mute/solo live
  S.schedEvents = [];
  // glide links (NIGHT-ROLL.md "Glide (CC84)"): which note hands its voice to
  // which, fresh each play; a voice handle from an earlier play never carries over
  S.glideNext = new WeakMap(); S.glideVoice = new WeakMap();
  S.song.tracks.forEach((tr, ti) => {
    const gp = tr.notes ? glidePreds(tr.notes, n => n.ch === undefined ? -1 : n.ch & 15) : null;
    if (gp) for (const [c, p] of gp) if (!S.glideNext.has(p)) S.glideNext.set(p, c);
    for (const n of tr.notes) {
      if (n.gone) continue;
      S.schedEvents.push({ti, n, sec: tickToSec(S.song, n.t), dur: Math.max(0.04, tickToSec(S.song, n.t + n.d) - tickToSec(S.song, n.t))});
    }
    if (tr.kind === "audio") for (const c of tr.clips) { // one event per piece; sec/dur are WALL
      // seconds like every event (tickToSec already divides by playRate), the
      // file offset/len are buffer seconds. The stub n keeps the chase filters
      // and the transport-stopped guard shape-compatible.
      if (!c.dur || clipLen(c) <= 0) continue;
      S.schedEvents.push({ti, n: {ch: 0, v: 100, _clip: c}, sec: tickToSec(S.song, c.at), dur: clipLen(c) / S.playRate});
    }
  });
  S.schedEvents.sort((a, b) => a.sec - b.sec);
}

export function albumStrip() { // the run's one visible body — text, paused dimming, shown iff a run exists
  // a live run is remembered for a relaunch (device-local); only albumClear forgets it —
  // a stop() before boot reads it must not wipe it
  if (S.albumRun) { try { localStorage.setItem("ff1roll-lastalbum", S.albumRun.album); } catch (err) { /* private mode */ } }
  const el = document.getElementById("albumstrip");
  if (!el) return;
  if (!S.albumRun) { el.style.display = "none"; return; }
  const {list, idx} = S.albumRun;
  const cycling = !!(S.rangeSel && S.rangeSel.cycle && !S.rangeSel.off && S.rangeSel.b > S.rangeSel.a);
  document.getElementById("albumtext").textContent =
    (idx + 1) + "/" + list.length + " " + list[idx][0] +
    (cycling ? " · cycling — album waits" : " · next: " + list[albumNextIdx(idx + 1, list.length)][0]);
  el.classList.toggle("paused", !S.playing);
  el.style.display = "";
}

// ---- ▶ waits for the song (Josh, 2026-09-29: "the play button should not
// even be enabled until everything is loaded … once it hits 100% it turns
// into the regular Play button"). playGate() is the one synchronous answer:
// null = ready, else {pct, what}. The ticker runs only while something loads
// and stops itself; ▶ is disabled only after PLAY_GATE_GRACE so a song with
// nothing to load never flashes, and never for longer than PLAY_GATE_MAX — a
// load that hangs must not strand him (synth carries it, and the log says so).
export const PLAY_GATE_GRACE = 150, PLAY_GATE_MAX = 30000;
export const gateSettled = new WeakSet(), gateWatched = new WeakSet();
export function gatePending(tok) { // a promise's state, synchronously, from the first time we see it
  if (!tok || gateSettled.has(tok)) return false;
  if (!gateWatched.has(tok)) { gateWatched.add(tok); Promise.resolve(tok).catch(() => {}).finally(() => gateSettled.add(tok)); }
  return true;
}
export function playGate() {
  if (!S.song || !S.songKey) return null;
  // one count for the whole load, never backwards (Josh #203: Terra read 0%,
  // 100%, then 0% again as each phase restarted its own count): the file is
  // 0–10%, the console render 10–90%, instruments 90–100%
  if (S.songLoading) return {pct: 0, what: "the song"};
  if (chip.rendering === S.songKey) return {pct: 0.1 + 0.8 * Math.min(1, Math.max(0, chip.progress || 0)), what: "the console's voice"};
  if (chip.resolving && chip.resolving.key === S.songKey) return {pct: 0.05, what: "the console file"};
  let total = 0, waiting = 0;
  try {
    for (const {voice} of [...gameVoicesInSong(), ...sf2VoicesInSong()]) { total++; if (gatePending(gamePreloadTokens.get(voice))) waiting++; }
    S.song.tracks.forEach((tr, ti) => {
      const file = sfFileFor(trackVoice(ti)), bank = file && sfBank[file];
      if (!bank) return;
      const ps = new Set(tr.notes.filter(n => !n.gone).map(n => n.p));
      for (const p of ps) { total++; if (!bank.buffers[p] && bank.pending[p]) waiting++; }
    });
    forEachClip(c => { total++; const e = audioBufCache.get(audioCacheKey(c.file)); if (e && e.status === "decoding") waiting++; });
  } catch (err) { return null; } // a half-built song: never block ▶ on our own bookkeeping
  return waiting ? {pct: 0.9 + 0.1 * (total - waiting) / total, what: "instruments"} : null;
}
export async function playGateWait(capMs) { // album advance: the same gate, awaited
  playGateKick();
  const t0 = Date.now();
  while (playGate() && Date.now() - t0 < capMs) await new Promise(r => setTimeout(r, 200));
}
// ▶ and ● while stems render: refused, and the line stays up over the run's own progress (session/export-audio.js)
export function stemsHold(what) {
  if (!S.stemsOut) return false;
  S.stemsOut.note = {text: "Stems are still rendering. " + what + " works again when they are done; to stop them, open File → Download audio and tap Cancel", until: Date.now() + 5000};
  setInfo(S.stemsOut.note.text);
  return true;
}
export async function play(fromSec = 0, opts = {}) {
  if (stemsHold("Play")) return; // each pass starts from a clean stop
  if (!opts.fillHold) countUsage("transport.play"); // a fill's hold (chip-stream.js) is not a tap
  if (S.songLoading) { // starting a transport against a half-loaded song played
    S.pendingPlay = true; // a couple of chase notes then died (Josh, 2026-08-17)
    setPlayBtn("play", "…");
    return;
  }
  const gen = ++play.gen; // a later play() supersedes this one while it waits below
  play.waiting = true; // until the transport starts or this call gives way: the player's ▶ shows it at once and a second tap cancels (playCancel)
  try { await playInner(fromSec, opts, gen); } finally { if (play.gen === gen) play.waiting = false; }
}
// ▶ again while a play still waits on the console's voice: the wait ends and nothing starts (it restarted the wait
// before — Josh, 2026-11-29: "pausing seems slow", the tap that meant stop began another 25 s)
export function playCancel() {
  if (!play.waiting) return;
  play.gen++; play.waiting = false;
  S.pendingPlay = false;
  setPlayBtn("play", "Play");
  setInfo("");
}
// how long ▶ waits for a render still running: once per song — a second ▶ (a resume after the first wait ran out)
// starts at once on synthesized voices, and the console joins at the ▶ after its render lands
export const PLAY_RENDER_WAIT_MS = 25000;
async function playInner(fromSec, opts, gen) {
  const waitMs = Number.isFinite(opts.renderWaitMs) ? opts.renderWaitMs : play.waitedKey === S.songKey ? 0 : PLAY_RENDER_WAIT_MS;
  if (chip.fail && chip.fail.key === S.songKey && !chip.refused.has(S.songKey)) { // the last attempt failed: ▶ is the retry (never for the budget's refusal: that answer is final)
    logDebug("play: retrying the console voice (" + chip.fail.why + ")");
    setInfo("trying the console voice again…");
    chip.fail = null; updateChipBtn();
  }
  ensureAudio();
  audioSessionType(S.micTake ? "play-and-record" : "playback"); // now Night Roll is the music: other apps pause, and it keeps playing off-screen; a mic take keeps its input (iPad web view, mic record F9)
  await resumeAudio(); // await: scheduling against a frozen clock builds a stale time base
  if (gen !== play.gen) return;
  // the console's voice is still rendering on this thread (Josh, 2026-09-27,
  // first Play on a Chrono Trigger song: "sounds weird … the cursor paused",
  // fine after Stop/⏮/Play): a synth pass under a render is starved and
  // garbled, so wait for the render instead — with its progress — and let a
  // second tap (Stop) during the wait win
  if (waitMs > 0 && chip.resolving && chip.resolving.key === S.songKey && chip.rendering !== S.songKey) { // still finding the console file: the render hasn't started yet
    logDebug("play: waiting for the console file to resolve");
    setPlayBtn("play", "…");
    setInfo("loading the console's voice…");
    await Promise.race([chip.resolving.p.catch(() => {}), new Promise(r => setTimeout(r, waitMs))]);
    if (gen !== play.gen || S.playing) return;
    setInfo("");
  }
  const rendering = () => chip.rendering === S.songKey && chip.key !== S.songKey; // a voice already in hand never waits on a render
  logDebug("play: " + (rendering() ? "waiting for the console render" : chip.key === S.songKey ? "console voice ready" : "synth voices (no console source)"));
  if (waitMs > 0 && rendering() && chip.renderPromise) {
    setPlayBtn("play", "…");
    const t0 = Date.now();
    while (rendering() && Date.now() - t0 < waitMs) {
      setInfo("rendering the console's voice… " + Math.round((chip.progress || 0) * 100) + "%");
      await new Promise(r => setTimeout(r, 200));
      if (gen !== play.gen || S.playing) return; // stopped or restarted meanwhile
    }
    if (rendering()) { play.waitedKey = S.songKey; logErr("console render still running after " + Math.round(waitMs / 1000) + " s (" + Math.round((chip.progress || 0) * 100) + "%) — playing synthesized voices; the chip joins at the next ▶"); }
    setInfo("");
  } else if (rendering()) setInfo("the console's voice is still rendering — synthesized voices until the next ▶");
  if (chip.stream && chip.stream.fill && !chip.stream.filled && chip.key === S.songKey && !hearMidi()) { // a fill session: a head start of the console's voice first, never synth under it (chip-stream.js)
    setPlayBtn("play", "…");
    await chipFillWait(fromSec, () => gen !== play.gen || S.playing, f => setInfo("loading the console's voice… " + Math.round(f * 100) + "%"));
    setInfo("");
    if (gen !== play.gen || S.playing) return;
  }
  openMaster();
  buildSchedule();
  stretchEnsureAll(); // takes at a non-native rate need their stretched copies (no-op at 100% / tape-style)
  await Promise.all([sfWaitForSong(1500), gameWaitForSong(1500), chipKpWaitFirst(fromSec)]); // sampled/game voices still decoding: a short wait beats a triangle (or the synth fallback) on beat 1; a slowed console song's first stretched chunk likewise (chip-pitch.js)
  if (gen !== play.gen) return; // superseded: only the newest play starts the transport
  S.playing = true;
  S.playOffset = fromSec;
  S.playT0 = S.audio.currentTime + 0.08; // small lead so the first notes are never in the past
  // count-in (Josh's rules, 2026-08-15): ONE bar of clicks, only when play
  // starts from 1.1 — never mid-song, and loops can't retrigger it because
  // wraps never re-enter play(). Implemented by pushing playT0 one bar out
  // and clicking the gap; playSec() clamps at 0, so the playhead waits.
  // ● counts in from wherever it starts (DAW habit, 2026-09-29: punch-in at
  // bar 17 had no lead-in); plain playback keeps the 1.1-only rule
  const seamWanted = !!S.seam && !S.exporting && !S.recording; // the loop-seam cycle (seam.js) owns playback until it is left
  const seamSeg = seamWanted ? seamSegFromTicks(S.seam.spans, t => tickToSec(S.song, t), S.songEndTick) : null;
  if (seamWanted && !seamSeg) { S.seam = null; seamUiUpdate(); } // every span lies past the song's end: no seam, plain playback
  const seamOn = !!seamSeg;
  if (met.countIn && !opts.noCountIn && !seamOn && (fromSec < 1e-6 || S.recording) && S.song && S.songEndTick > 0) { // album tracks never count in
    ensureMetGain();
    const beats = beatsPerBarDisp();
    const t0 = secToTick(S.song, fromSec);
    const beatSec = tickToSec(S.song, t0 + beatTicks()) - tickToSec(S.song, t0); // the tempo where it starts
    // with a pickup (#1192, Q3/R10): one full bar of clicks, then a click on every
    // whole beat of bar 0 that precedes the pickup, so the pickup lands on its own
    // count ("1 2 3 4 · 1 2 3" then the pickup on 4); playT0 moves by the exact
    // beats + (beats − P), clicks fall on whole counted beats only
    const P = fromSec < 1e-6 ? pickupBeats() : 0, gap = P ? beats - P : 0, gapClicks = Math.floor(gap + 1e-9);
    S.playT0 += (beats + gap) * beatSec;
    for (let b = 0; b < beats; b++)
      metClick(S.playT0 - (beats + gap - b) * beatSec, b === 0 ? 2 : 1);
    for (let b = 0; b < gapClicks; b++)
      metClick(S.playT0 - (gap - b) * beatSec, b === 0 ? 2 : 1);
  }
  S.loopPass = 0;
  S.loopSeg = currentLoop();
  if (fromSec >= S.loopSeg.end - 0.01) S.loopSeg = {start: 0, end: tickToSec(S.song, S.songEndTick), looped: false};
  // only a DRAGGED ruler range cycles — tapping a section/chord band also sets
  // rangeSel (for + Note prefill) and silently outranked loop: annotations (Josh)
  // a playhead-strip tap plays from exactly where it landed (opts.fromHere —
  // Josh, 2026-10-03): inside the cycle it keeps looping; outside it, this
  // pass plays straight on and the cycle waits for the next ▶
  const cycleSet = !!(S.rangeSel && S.rangeSel.cycle && !S.rangeSel.off && S.rangeSel.b > S.rangeSel.a);
  const fromTick = opts.fromHere ? secToTick(S.song, fromSec) : 0;
  let cycling = cycleSet && !(opts.fromHere && (fromTick < S.rangeSel.a || fromTick >= S.rangeSel.b));
  // a sliver (a cycle clamped to a song that ends just past its start) would
  // shake the cursor in place, silent: play as if no cycle (native LoopRange.minLength, #1082)
  if (cycling && tickToSec(S.song, Math.min(S.rangeSel.b, S.songEndTick)) - tickToSec(S.song, S.rangeSel.a) < CYCLE_MIN_SEC) cycling = false;
  if (cycling) { // Logic-style cycle: a ruler selection loops playback over just
    // that span and outranks any loop: annotation
    S.loopSeg = {start: tickToSec(S.song, S.rangeSel.a),
               end: tickToSec(S.song, Math.min(S.rangeSel.b, S.songEndTick))};
    // ▶ always replays from the cycle's top (Logic habit — Josh, 2026-08-19);
    // a reschedule mid-play (stretching the cycle) keeps the playhead when it
    // is still inside the span (opts.keepPos — Josh, 2026-10-03)
    if (!((opts.keepPos || opts.fromHere) && fromSec >= S.loopSeg.start && fromSec < S.loopSeg.end)) S.playOffset = fromSec = S.loopSeg.start;
  }
  if (seamSeg) { // A then B then A…, strict windows like a cycle (the album waits). A restart (speed, mixer, an edit) resumes inside the span it falls in; ⟲ itself (opts.seamTop) and a position outside every span start at A's top
    S.loopSeg = seamSeg; cycling = true;
    const sp = seamSeg.spans;
    let at = opts.seamTop ? -1 : sp.findIndex(s => fromSec >= s.start && fromSec < s.end), pos = fromSec;
    if (opts.seamIdx !== undefined && sp.length) { // a dragged edge: stay in the span that sounded (spans may overlap); if the playhead fell out of it, go to the NEXT span's top
      const k = Math.min(opts.seamIdx, sp.length - 1);
      if (fromSec >= sp[k].start && fromSec < sp[k].end) at = k; else { at = (k + 1) % sp.length; pos = sp[at].start; }
    }
    const i = Math.max(0, at);
    if (at < 0) pos = sp[0].start;
    S.playT0 -= seamPassStart(sp, i) + (pos - sp[i].start); // the clock reads as if pass i began that long ago
    S.loopPass = i;
    S.playOffset = fromSec = pos;
  }
  if (S.recording) S.loopSeg = recOpenEnded(S.loopSeg); // ● : the tape rolls on past the end and the song grows with the take
  // album play: this song ends after its passes (2 of the loop body after the
  // intro; once through if nothing loops), then the next one loads
  S.albumEndAbs = null; S.albumFading = false;
  // ∞ passes (the player's loop count "∞"): no end at all — the song loops in hardware until Next
  if (S.albumRun && !cycling && S.albumRun.passes !== Infinity) { // cycling: the song loops the cycle and the album waits
    const wi = S.schedEvents.findIndex(e => e.sec >= S.loopSeg.start);
    const hasMaterial = wi >= 0 && S.schedEvents[wi].sec < S.loopSeg.end;
    // extra passes only make sense for a REAL loop: annotation — a
    // through-composed song with no loop (loopSeg === the whole song) has
    // one pass, period. Gating on hasMaterial alone always extended it
    // (any song with notes "has material"), so a sub-bar jingle played all
    // the way through TWO bars of it — mostly silence — before the album
    // moved on (Josh, 2026-09-29). Real loops keep their OST-CD convention.
    S.albumEndAbs = albumEndSec(S.loopSeg, tickToSec(S.song, S.songEndTick), hasMaterial && !!S.loopSeg.looped, S.albumRun.passes) - S.playOffset;
    if (Number.isFinite(opts.albumRemain)) S.albumEndAbs = opts.albumRemain; // a fill's hold resumes mid-pass: the song still ends where it would have
  }
  loudApplyNext(); // a whole-song level held back from a mid-play adoption (audio/levels.js)
  applyLevels(); // the song gain for what is about to sound (console / synth / clip), then every fader — audio/levels.js
  S.song.tracks.forEach((_, ti) => trackGain(ti)); // pre-create so gains exist before first event
  if (chip.kp && !chipKeepPitch()) chip.kp = null; // back at 100 % (or tape-style): the stretched chunks go, and chipSeamPump/chipStart take over again
  if (chipActive()) { if (chip.stream) chipStreamStart(fromSec); else if (chipKeepPitch()) chipKpStart(fromSec); else chipStart(fromSec); } // authentic audio rides the same transport; off 100 % with pitch kept, the whole render plays as stretched chunks (chip-pitch.js)
  S.schedGen = S.editGen; S.schedLastSec = fromSec - 1e-6;
  // what actually sounds, 6 s in, in the debug log: "console voice ready" was
  // logged on the iPad while the song played on synth (Josh, Terminal
  // #314-318), and the log couldn't say which. Facts only, no fix.
  S.synthNotes = 0;
  const checkKey = S.songKey, checkT0 = S.playT0;
  setTimeout(() => {
    if (!S.playing || S.songKey !== checkKey || S.playT0 !== checkT0) return;
    const con = hearMidi() ? "off (Hear the MIDI)" : chip.key !== S.songKey ? "off (no console render for this song)"
      : chip.stream ? "stream, " + chip.stream.srcs.length + " chunk sources, live " + chip.stream.live + ", silent " + chip.stream.silent.size + (chip.kp ? ", pitch kept at " + Math.round(S.playRate * 100) + "%" : "")
      : chip.kp ? "pitch kept at " + Math.round(S.playRate * 100) + "%, " + chip.kp.srcs.length + " stretched chunk sources, live " + chip.kp.live + ", " + Math.round(chip.kp.bytes / 1e6) + " MB stretched"
      : chip.srcs.length + " console tracks";
    logDebug("play check: " + con + "; synth notes in the first 6 s: " + S.synthNotes);
  }, 6000);
  S.schedIdx = S.schedEvents.findIndex(e => e.sec >= fromSec);
  if (S.schedIdx < 0) S.schedIdx = S.schedEvents.length;
  // chase: a note the cursor lands mid-way through still plays its remainder —
  // but never while cycling: the cycle is a strict window, and tails of notes
  // from before the range replayed as phantom chords on every wrap (Josh)
  for (let k = 0; k < S.schedIdx; k++) {
    const e = S.schedEvents[k];
    if (cycling && !e.n._clip) continue; // a clip is the track, not a tail: it chases even inside a cycle
    if (e.sec + e.dur > fromSec + 0.02 && !(e.n.ch === 9 || trackIsDrums(e.ti)))
      scheduleNote(e.ti, e.n, S.playT0, e.n._clip ? clipClamp(e.sec + e.dur - fromSec, (S.loopSeg.spans ? S.loopSeg.spans[S.loopPass] : S.loopSeg).end - fromSec) : e.sec + e.dur - fromSec);
  }
  // pass k plays spans[k % n] (a plain loop/cycle is one span: loopSeg itself).
  // spanOf/passRel/originOf map pass k onto the song timeline and seconds after
  // playT0; for one span they reduce to the old formulas exactly
  const spans = S.loopSeg.spans, spanOf = k => spans ? spans[k % spans.length] : S.loopSeg;
  const passRel = k => spans ? seamPassStart(spans, k) : k === 0 ? 0 : S.loopSeg.end + (k - 1) * (S.loopSeg.end - S.loopSeg.start) - S.playOffset;
  const originOf = k => !spans && k === 0 ? S.playOffset : spanOf(k).start;
  setPlayBtn("stop", "Stop");
  srAnnounce("Playing" + (S.albumRun && S.currentPath ? " — " + songTitleOf(S.currentPath) : ""));
  albumStrip(); // un-dims on resume
  const pump = () => {
    if (chip.stream && chip.stream.fill && chip.stream.filled && !chip.stream.adopting) chipStreamAdopt(); // a fill whose adoption waited (a seam, keep-pitch) takes it once allowed
    if (chip.stream) chipStreamPump(S.audio.currentTime); // first (docs/streamed-render-plan.md step 3): independent of schedEvents/loopSeg's note-scheduling below, and gated internally on `playing`/the open song, so it's safe even on a stray tick after stop()
    else if (chip.kp) chipKpPump(S.audio.currentTime); // the whole render as keep-pitch chunks (chip-pitch.js): the same shape, gated the same way
    if (!S.playing) { clearInterval(S.schedTimer); return; } // a stopped transport schedules nothing, ends nothing
    if (spans && !chip.stream && chipActive()) chipSeamPump(S.audio.currentTime, document.hidden ? 8 : 0.6); // a seam over a whole console render: one source per pass (chip.js)
    const segLen = S.loopSeg.end - S.loopSeg.start;
    if (!S.schedEvents.length || segLen <= 0) return;
    const now = S.audio.currentTime - S.playT0;
    if (S.albumRun && S.albumEndAbs !== null) { // fade into the end of the last pass, then the next song.
      // Here, on the scheduler's timer, not the rAF tick: a background tab
      // gets no frames, and an album must keep going while Josh is in another tab
      const fade = albumFadeSec();
      if (!S.albumFading && now >= S.albumEndAbs - fade) {
        S.albumFading = true;
        const at = S.audio.currentTime;
        S.master.gain.cancelScheduledValues(at);
        S.master.gain.setValueAtTime(S.master.gain.value, at);
        S.master.gain.linearRampToValueAtTime(0, at + fade);
      }
      if (now >= S.albumEndAbs) { albumAdvance(); return; }
    }
    if (S.schedGen !== S.editGen) { // notes changed while playing: rebuild, carry on just past what's already handed out (Josh, Terminal #361 — edits used to wait for stop/play)
      S.schedGen = S.editGen;
      buildSchedule();
      const k = S.schedEvents.findIndex(e => e.sec > S.schedLastSec + 1e-6);
      S.schedIdx = k < 0 ? S.schedEvents.length : k;
      if (spans) { // never back into the bars between the spans: start no earlier than the sounding span's first event
        const lo = S.schedEvents.findIndex(e => e.sec >= spanOf(S.loopPass).start);
        S.schedIdx = lo < 0 ? S.schedEvents.length : Math.max(S.schedIdx, lo);
      }
    }
    const lookahead = document.hidden ? 8 : 0.6; // hidden: the OS throttles this timer to a second or worse, so notes land "in the past" and skip (Josh, 2026-09-29, background play); schedule 8 s ahead instead. Visible: 0.6 s of lookahead: a long frame (Fall on a 1500-note SNES song, an iPad) must not starve the pump — at 0.2 s it dropped notes as "in the past" and went silent (Josh, 2026-09-27)
    for (;;) {
      // every pass ends at the loop point; material past it (a written-out
      // repeat, e.g. ship's bar 25.5 seam) is shown but never played
      const cur = spanOf(S.loopPass);
      if (S.schedIdx >= S.schedEvents.length || S.schedEvents[S.schedIdx].sec >= cur.end - 1e-9) {
        const nxt = spanOf(S.loopPass + 1), segLen = nxt.end - nxt.start;
        const wrapIdx = S.schedEvents.findIndex(e => e.sec >= nxt.start);
        if (spans) { // a seam: never run passes ahead of the lookahead; a span with no notes is silence, not a stall
          if (passRel(S.loopPass + 1) >= now + lookahead) break;
          if (wrapIdx < 0 || S.schedEvents[wrapIdx].sec >= nxt.end) { S.loopPass++; S.schedIdx = S.schedEvents.length; S.schedLastSec = nxt.start - 1e-6; continue; }
        } else if (wrapIdx < 0 || !isFinite(cur.end) || S.schedEvents[wrapIdx].sec >= cur.end) break; // nothing inside the segment, or an open-ended take: no wrap
        S.loopPass++;
        S.schedIdx = wrapIdx;
        S.schedLastSec = nxt.start - 1e-6;
        // chase across the wrap: a note straddling the loop target plays its
        // remainder (chip-capture ticks derive from real seconds, so ship's
        // C5 starts a hair before the 1.3 target and vanished on loop)
        const passAbs = passRel(S.loopPass);
        const chases = !cycling || (!!spans && S.loopPass % spans.length !== 0); // a seam's join INTO a later span chases like the real loop jump; into its first span it is a strict window
        for (let k = 0; k < wrapIdx; k++) {
          const e = S.schedEvents[k];
          if (!chases && !e.n._clip) continue; // clips chase across a cycle wrap too
          if (e.sec + e.dur > nxt.start + 0.02 && !(e.n.ch === 9 || trackIsDrums(e.ti)))
            scheduleNote(e.ti, e.n, S.playT0 + passAbs, e.n._clip
              ? clipClamp(e.sec + e.dur - nxt.start, segLen, S.albumEndAbs === null ? Infinity : S.albumEndAbs - passAbs)
              : e.sec + e.dur - nxt.start);
        }
      }
      const e = S.schedEvents[S.schedIdx];
      const abs = passRel(S.loopPass) + e.sec - originOf(S.loopPass); // seconds after playT0
      if (abs >= now + lookahead) break;
      if (S.albumEndAbs !== null && abs >= S.albumEndAbs) break; // the pass count is spent: nothing past the end
      if (abs >= -0.05) {
        let d = e.dur;
        if (e.n._clip) { // a clip must stop at the pass end and at the album's end: nothing
          // else does, because MIDI notes are short and ring past the loop harmlessly
          const passEnd = passRel(S.loopPass + 1);
          d = clipClamp(d, passEnd - abs, S.albumEndAbs === null ? Infinity : S.albumEndAbs - abs);
        }
        if (d > 0) scheduleNote(e.ti, e.n, S.playT0 + abs, d);
      }
      S.schedLastSec = e.sec;
      S.schedIdx++;
    }
  };
  // one scheduler, ever: two overlapping play() calls (the album's play and a
  // queued one) each started an interval, and the first was orphaned — stop()
  // cleared only the second, so the orphan kept "ending" the song while the
  // next one loaded and the album flashed through every song in a second
  // (Josh, 2026-09-28/29, Chrono Trigger on the iPad)
  clearInterval(S.schedTimer);
  S.schedTimer = setInterval(pump, 60);
  pump(); // schedule the first batch immediately — waiting one interval put beat 1 in the past
  S.followFree = false;
  const tick = () => {
    if (!S.playing) return;
    const x = secToTick(S.song, heardSec()) * pxPerTick(); // follows the line the eye sees
    const W = wrap.clientWidth - S.RULER_W;
    const handMidGesture = S.drag && (S.drag.ruler || S.drag.rangeEdge || S.drag.bandEdge || S.drag.stripCursor || S.drag.seamEdge);
    if (S.followFree) {
      // user scrolled away: hands off until the playhead enters their view
      if (x >= S.view.x && x <= S.view.x + W) S.followFree = false;
    } else if (!handMidGesture) { // never yank the view out from under a ruler
      // drag (Josh: "I can't highlight when the thing moves")
      // auto-follow playhead (and snap back on loop wrap)
      if (x - S.view.x > W * 0.85) S.view.x = x - W * 0.3;
      else if (x < S.view.x) S.view.x = Math.max(0, x - W * 0.1);
    }
    updateSubtitle();
    playbackFrame();
    S.raf = requestAnimationFrame(tick);
  };
  S.raf = requestAnimationFrame(tick);
}
// opts.hold: a fill session's hold (chip-stream.js chipStreamHold) — not a tap: no count, no announcement, and the
// "playback" session stays (the play() right after resumes it)
export function stop(opts) {
  const hold = !!(opts && opts.hold === true); // stop is also a listener: an event is not a hold
  if (!hold) countUsage("transport.stop");
  S.pendingPlay = false; // an explicit stop cancels a queued mid-load play
  if (S.recording || (S.micTake && S.micTake.opening)) recFinish(); // a mic take still opening ends with nothing kept
  clearInterval(S.schedTimer); // even when not "playing": a scheduler must never outlive a stop
  if (!S.playing) { draw(); return; }
  // ■ parks on the heard line, the one the playhead showed (#1921 follow-up): the render clock is up to the output's
  // latency ahead, so parking there stepped the cursor forward on every stop over Bluetooth. What was already rendered
  // still plays out, so ▶ repeats at most that delay. A fill hold resumes on the render clock (play(at) right after).
  S.playCursor = secToTick(S.song, hold ? playSec() : heardSec());
  S.playing = false;
  if (S.loopSeg && S.loopSeg.spans) S.loopSeg = null; // a seam's spans live only while it plays
  // back to mixing — except mid-album (the next song's play() follows at once)
  // or off-screen (an "ambient" session is silenced there, and that is where
  // background album play lives), or while the click is running
  if (!hold) { if (!S.albumRun && !document.hidden && !met.on) audioSessionType("ambient"); }
  chipStopSrcs();
  chipStreamAdopt(); // a fill session whose whole render is in (or waiting) takes it now (chip-stream.js)
  audioStopSrcs(); // a 3-minute clip would otherwise keep rendering into a disconnected gain
  clearInterval(S.schedTimer);
  cancelAnimationFrame(S.raf);
  setPlayBtn("play", "Play");
  albumStrip(); // dims while paused
  if (S.audio) { // fade out instead of tearing the context down — no stop click,
    const t = S.audio.currentTime; // and the next play reuses a warm context
    S.master.gain.cancelScheduledValues(t);
    S.master.gain.setValueAtTime(S.master.gain.value, t);
    S.master.gain.linearRampToValueAtTime(0, t + 0.03);
    const old = S.trackGains;
    S.trackGains = []; S.trackPanners = [];
    setTimeout(() => old.forEach(g => { if (g) { g.disconnect(); if (g._send) g._send.disconnect(); if (g._level) g._level.disconnect(); } }), 400);
  }
  updateSubtitle();
  // same text the LCD just wrote (updateSubtitle -> updateLCD, above) — never
  // recomputed independently, so Learning mode's "nothing spoken the screen
  // doesn't already show" holds for the bar.beat readout too
  const offLbl = document.getElementById("lcdbeatlbl");
  if (!hold) srAnnounce("Stopped at bar " + document.getElementById("lcdbar").textContent + " beat " + document.getElementById("lcdbeat").textContent.trim() +
    (offLbl && offLbl.classList.contains("off") ? " " + offLbl.textContent : ""));
  draw();
}
export function playGateKick() {
  if (S.playGateTimer || typeof document === "undefined") return;
  S.playGateSince = Date.now();
  playGateTick();
  if (S.playGateTimer === null && playGateActive()) S.playGateTimer = setInterval(playGateTick, 200);
}
export function playGateActive() { return !S.playing && !!playGate(); }
export function playGateTick() {
  const btn = document.getElementById("playbtn");
  const g = S.playing ? null : playGate(), late = Date.now() - S.playGateSince;
  const timedOut = g && late > PLAY_GATE_MAX;
  if (timedOut) { logErr("still loading " + g.what + " after " + PLAY_GATE_MAX / 1000 + " s — ▶ is on anyway (synthesized voices where it isn't ready)"); playGateTick.queued = false; }
  if (g && !timedOut) {
    if (late < PLAY_GATE_GRACE) return;
    // not .disabled: a tap while loading QUEUES the play (Josh, 2026-09-30:
    // "it should start by itself the moment loading finishes"); tap again to cancel
    btn.classList.add("loading");
    setControl("playbtn", {icon: "hourglassEmpty", label: Math.round(g.pct * 100) + "%" + (playGateTick.queued ? " · will play" : "")});
    btn.title = "loading " + g.what + (playGateTick.queued ? " — plays when ready (tap to cancel)" : " — tap to play when it's ready");
    S.playGateShown = true;
    return;
  }
  clearInterval(S.playGateTimer); S.playGateTimer = null;
  if (S.playGateShown) {
    S.playGateShown = false; btn.classList.remove("loading"); btn.title = ""; if (!S.playing) setPlayBtn("play", "Play");
    if (playGateTick.queued && !S.playing && S.song) { playGateTick.queued = false; play(S.playCursor > 0 ? tickToSec(S.song, S.playCursor) : 0); }
  }
  playGateTick.queued = false;
}

// ---------------------------------------------------------------- loop seam
// Hear the seam (Josh, 2026-10-27): practise a loop's JOIN — the tail before
// the jump, then the head after the return target, over and over — without
// sitting through the middle. S.seam = {spans: [{a, b}] ticks, kind}; play()
// turns it into loopSeg.spans (seam.js) and the one pump wraps through them.
// ⟲ (#seambtn): clear the seam when one is set; else, with a span banked, the
// armed ruler span is the second; else the song's loop: annotation gives
// "2 bars before the jump → the jump" then "return point → 2 bars after".
// ⟲ only SETS it (Josh #1241): the spans go on the ruler, nothing sounds until
// ▶, and ■ / Space stop without clearing — the edges drag at rest too. Only ⟲
// again, Esc or Ask's off clear it. + span (#seamaddbtn): bank the armed ruler
// span as the first of two. Learning mode: spans are positions only.
export function seamArmedSpan() { // the ruler span a ▶ would cycle, in ticks, or null
  const r = S.rangeSel;
  return r && r.cycle && !r.off && r.b > r.a ? {a: r.a, b: r.b} : null;
}
// the spans onto the ruler, the cursor to the first one's top, silent; returns the kept spans (null: none)
export function seamArm(spans, kind) {
  countUsage("ruler.seam");
  const clean = spans.filter(s => s.b > s.a);
  if (!S.song || !clean.length) return null;
  S.seam = {spans: clean, kind}; S.seamPending = null; S.rangeSel = null; // the ruler is the seam's now: a leftover selection would sit under its spans (Josh, 2026-10-28)
  seamUiUpdate();
  if (S.playing) stop();
  S.playCursor = clean[0].a; // ▶ starts at the first span's top
  setInfo("seam set: " + seamSpansText(clean, barTicks(), beatTicks(), pickupTicks()) + " — ▶ plays it over and over, drag an edge to stretch, ⟲ again clears");
  updateSubtitle();
  draw();
  return clean;
}
export function seamStart(spans, kind) { // set AND play (Ask's play_seam)
  const clean = seamArm(spans, kind);
  if (!clean) return Promise.resolve();
  setInfo("seam: " + seamSpansText(clean, barTicks(), beatTicks(), pickupTicks()) + ", over and over — ⟲ clears");
  return play(0, {noCountIn: true, seamTop: true});
}
// a dragged span edge while the seam sounds: resume inside the span the playhead
// is in (play() finds it), so the new length is heard without a restart from the top
export function seamRestart() {
  if (!S.seam || !S.playing) return;
  const from = playSec(), ls = S.loopSeg;
  const seamIdx = ls && ls.spans ? seamAt(ls.spans, S.audio.currentTime - S.playT0).idx : undefined;
  stop();
  play(from, {noCountIn: true, seamIdx}).catch(() => {});
}
// a seam-edge drag ended (release, cancel, pinch takeover): restart only if the spans really changed
export function seamDragEnd(drag) {
  if (drag && drag.seamEdge && drag.moved && JSON.stringify(S.seam && S.seam.spans) !== drag.seamEdge.pre) seamRestart();
}
export function seamLeave(alsoStop) {
  if (!S.seam && !S.seamPending) return;
  S.seam = null; S.seamPending = null;
  seamUiUpdate();
  if (alsoStop && S.playing) stop();
  if (!S.playing && S.loopSeg && S.loopSeg.spans) S.loopSeg = null; // nothing sounds: drop the seam's spans (a playing one is dropped by stop())
  draw();
}
// the loop menu's "whole song" / "this section": the same ruler span a drag makes, armed
export function loopSpanSet(a, b, what) {
  if (!S.song || S.recording || !(b > a)) return;
  seamLeave(true);
  S.rangeSel = {a, b, cycle: true};
  setInfo("looping " + what + " — ▶ plays it over and over");
  seamUiUpdate();
  draw();
}
// ⟲ is the on / off of the loop on the ruler while there is one (lit = a tap ends it), and in a song with no seam to
// hear: no loop: point, nothing kept (to-do #2639). Otherwise it is the seam's.
export function loopHasSeam() { return !!(S.seam || S.seamPending || loopSeamSpans()); }
export function loopIsPlain() { const r = S.rangeSel; return !S.seam && !S.seamPending && (!!(r && r.cycle && r.b > r.a) || !loopSeamSpans()); }
export function seamTap() { // #seambtn
  if (!S.song) return;
  if (S.seam) { seamLeave(true); setInfo("seam off"); return; }
  const armed = seamArmedSpan();
  if (S.seamPending && armed) { seamArm([S.seamPending, armed], "pair"); return; }
  const loop = loopSeamSpans();
  if (loop && !loopIsPlain()) { seamArm(loop, "loop"); return; }
  if (S.seamPending) { setInfo("span 1 is kept — drag the second span on the ruler, then tap ⟲"); return; }
  const r = S.rangeSel;
  if (!r || !r.cycle || !(r.b > r.a)) { loopSpanSet(0, S.songEndTick, "the whole song"); return; }
  r.off = !r.off;
  setInfo(r.off ? "loop off" : "loop on");
  seamUiUpdate();
  draw();
}
export function seamAddTap() { // #seamaddbtn
  const armed = seamArmedSpan();
  if (!armed) { if (S.seamPending) { S.seamPending = null; setInfo("span 1 dropped"); seamUiUpdate(); draw(); } return; }
  S.seamPending = armed; S.rangeSel = null; // the ruler is free for the second drag
  setInfo("span 1 kept (" + seamSpansText([armed], barTicks(), beatTicks(), pickupTicks()) + ") — drag the second span, tap ⟲");
  seamUiUpdate();
  draw();
}
// the buttons follow the state: ⟲ and its ▾ on every song (in Listener only
// where there is a seam to hear); + span while a cycle span waits on the ruler
export function seamUiUpdate() {
  if (typeof document === "undefined") return;
  const b = document.getElementById("seambtn"), a = document.getElementById("seamaddbtn");
  if (!b || !a) return;
  const armed = !!seamArmedSpan(), banked = !!S.seamPending, on = !!S.seam;
  const plain = !!S.song && loopIsPlain();
  const showB = !!S.song && !(S.listenerMode && !loopHasSeam());
  const showA = !!S.song && !on && (armed || banked);
  for (const id of ["seamgroup", "seambtn", "seammenu"]) document.getElementById(id).style.display = showB ? "" : "none"; // ⟲ and its ▾ are one control
  // + span keeps its place while a song is open and only hides (Josh #1158): a ruler tap arms/parks the span, and a button that came and
  // went re-centred the transport and flipped the track row's stacking under his finger
  a.style.display = S.song ? "" : "none";
  a.style.visibility = showA ? "" : "hidden";
  a.disabled = !showA; a.setAttribute("aria-hidden", String(!showA));
  b.classList.toggle("active", on || (plain && armed));
  const name = plain ? "Loop on/off" : "Hear the loop seam";
  if (b.title !== name) { b.title = name; setControl("seambtn", {aria: name}); }
  const dropLabel = banked && !armed;
  if (showA && a.dataset.drop !== String(dropLabel)) { a.dataset.drop = String(dropLabel); setControl("seamaddbtn", {glyph: dropLabel ? "✕" : "+", label: dropLabel ? " span 1" : " span"}); }
}

export function initTransport1() {
  play.gen = 0;
}
