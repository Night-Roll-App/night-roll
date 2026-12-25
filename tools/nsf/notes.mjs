// Stage 2: APU register log -> note events, channel identity intact.
// Discovery-mode rules: pitch, time, duration, channel. Nothing interpretive.
import { snapBeat } from "./midi-write.mjs";
// microYield: shared with ./nsf.mjs (not a local copy — a local MessageChannel
// with no ref/unref, 2026-09-30, kept tools/chip-bench.mjs hanging; nsf.mjs's
// own copy already carries the Node ref/unref fix this one lacked).
import { microYield } from "./nsf.mjs";
import { DMC_RATES, dmcUsed, LENGTH_TABLE } from "./apu-render.mjs";
const CLOCK = 1_789_773; // NTSC CPU Hz

const NAMES = ["C", "C#", "D", "D#", "E", "F", "F#", "G", "G#", "A", "A#", "B"];
export function pitchName(midi) { return NAMES[midi % 12] + (Math.floor(midi / 12) - 1); }

function midiFromFreq(f) { return Math.round(69 + 12 * Math.log2(f / 440)); }

// A fill session's song time zero before the song is captured (docs/plans/2026-11-29-stream-all-chips.md, "the
// lead"): the whole path takes the first note onset of the whole capture. Here: emulate 2 s and look; no onset yet,
// double the window (4, 8, … up to the song); once one shows, emulate 2 s past it and look again, so a note cut by
// the window's end cannot move it. emulateTo(sec) runs the capture at least that far; leadOf() is the earliest
// onset of the capture so far in seconds, or null for none. A song with no note at all leads 0, as the whole path.
// Shared by the NES, Game Boy and SNES streams; here because every register chip loads this module (CHIPS[kind].files / shared).
export function primeLead(emulateTo, leadOf, totalSec) {
  for (let w = Math.min(2, totalSec); ; w = Math.min(totalSec, w * 2)) {
    emulateTo(w);
    const l = leadOf();
    if (l != null) { emulateTo(Math.min(totalSec, l + 2)); const l2 = leadOf(); return l2 != null ? l2 : l; }
    if (w >= totalSec) return 0;
  }
}


// Reconstruct per-channel note events from the write log.
// A channel sounds when: enabled in $4015, its volume is audible, and its
// period is in range. A new note begins when the derived MIDI pitch changes
// or the channel comes back from silence.
// reconstructSteps is the work itself as a generator pausing every 2048 log entries (the pattern of
// tools/spc/notes.mjs): reconstruct() drains it in one go, reconstruct.yielding() hands the thread back between
// slices — a 300 s capture's log is 30–45 ms as one block on a Mac, several times that on a phone.
// The twin hangs off the function, not the module: every chip's merged module set (src/audio/chip.js CHIPS
// `shared`) carries this file, so an exported reconstructAsync here would replace the SNES one of that name.
export function reconstruct(apuLog, frames, frameSec) {
  const g = reconstructSteps(apuLog, frames, frameSec);
  let r; while (!(r = g.next()).done);
  return r.value;
}
reconstruct.yielding = (apuLog, frames, frameSec, budgetMs) => drainYielding(reconstructSteps(apuLog, frames, frameSec), budgetMs);
async function drainYielding(g, budgetMs = 12) { // run a steps generator, handing the thread back every budgetMs
  const now = () => (typeof performance !== "undefined" ? performance.now() : Date.now());
  let r, last = now();
  while (!(r = g.next()).done) if (now() - last >= budgetMs) { await microYield(); last = now(); }
  return r.value;
}
function* reconstructSteps(apuLog, frames, frameSec) {
  const ch = {
    pulse1: {base: 0x4000, on: false, midi: null, vol: 0, period: 0, enabled: false},
    pulse2: {base: 0x4004, on: false, midi: null, vol: 0, period: 0, enabled: false},
    triangle: {base: 0x4008, on: false, midi: null, vol: 1, period: 0, enabled: false, control: false, reload: 0, flag: false, linCount: 0, length: 0, tk: 0, sim: false, fc5: false, fcBase: 0, qc: 0, noteQc: 0},
    noise: {base: 0x400C, on: false, midi: null, vol: 0, period: 0, enabled: false},
  };
  const events = []; // {channel, startFrame, endFrame|null, midi, periodValue}
  const open = {};   // channel -> event

  const freqOf = (name, c) => {
    if (name === "triangle") return CLOCK / (32 * (c.period + 1));
    return CLOCK / (16 * (c.period + 1)); // pulses
  };
  // the sweep unit mutes a pulse whose TARGET period would pass $7FF — even
  // with the sweep disabled (Nesdev: "regardless of the enable flag"). With
  // shift 0 in add mode the target is double the period, so any pulse from
  // period $400 up is silent on the console unless negate is set; Tetris
  // writes C2 (period $6B3, $4005 = 0) on pulse 2 and the hardware plays
  // nothing — the roll showed 1.6 s C2 drones (Josh, 2026-09-27)
  const sweepMuted = (name, c) => {
    if (c.sweepNeg) return false; // negate: the target can only shrink
    return c.period + (c.period >> (c.sweepShift || 0)) > 0x7FF;
  };
  const audible = (name, c) => {
    if (!c.enabled) return false;
    if (name === "triangle") return c.sim && c.period > 1;
    if (name === "noise") return c.vol > 0;
    return c.vol > 0 && c.period > 7 && c.period < 0x800 && !sweepMuted(name, c);
  };

  // The triangle stops itself (Q19): its linear counter (reloaded by $400B,
  // counted down at 240 Hz) and its length counter (loaded by $400B, counted
  // down at 120 Hz unless $4008 bit 7 halts it) silence it with NO register
  // write. $4008 bit 7 also holds the linear counter reloading, so the note
  // then sounds until the driver changes it. Time is counted in quarter-frame
  // ticks (4 per video frame), the renderer's own cadence. The frame counter ($4017, as apu-render.mjs): tick t is
  // step (t - fcBase) of the sequence since its last restart; 4-step clocks the linear counter every step and the
  // length counter every 2nd, 5-step (bit 7) steps 1 2 3 _ 5 with length on 2 and 5 — the counters at 4/5 speed.
  const triSounds = c => c.length > 0 && (c.linCount > 0 || (c.flag && c.reload > 0));
  const triClock = (c, quarter, half) => {
    if (quarter) {
      c.qc++;
      if (c.flag) c.linCount = c.reload; else if (c.linCount > 0) c.linCount--;
      if (!c.control) c.flag = false;
    }
    if (half && !c.control && c.length > 0) c.length--;
  };
  const triAdvance = (c, target4) => {
    while (c.tk < target4) {
      if (!(c.length > 0 && (c.flag || c.linCount > 0))) { c.tk = target4; break; }
      const j = (c.tk + 1 - c.fcBase) % (c.fc5 ? 5 : 4);
      triClock(c, !c.fc5 || j !== 4, c.fc5 ? j === 2 || j === 0 : j % 2 === 0);
      c.tk++;
      const s = triSounds(c);
      // silenced at the first quarter clock after it began: a mute ($4008 reload 0 + $400B) that landed while the old
      // count had a tick left — the chip holds the new period under 5 ms, nothing heard (Castlevania II Monster Dance)
      if (!s && c.sim && open.triangle && c.qc - c.noteQc <= 1) open.triangle.drop = true;
      if (s !== c.sim) { c.sim = s; update("triangle", c, Math.ceil(c.tk / 4)); }
    }
  };

  const update = (name, c, frame) => {
    const isOn = audible(name, c);
    let midi = null, freq = null;
    if (isOn && name !== "noise") { freq = freqOf(name, c); midi = midiFromFreq(freq); }
    if (isOn && name === "noise") midi = c.period & 0x0F; // noise "pitch" = period index, not a MIDI note
    const cur = open[name];
    // bendSeries: the held note's pitch in cents from its starting frequency
    // at every change ([[frames from its start, cents]…], relative like
    // volSeries) — the vibrato/detune the guard below keeps inside ONE note;
    // midi-write turns it into pitch bend. A same-frame change overwrites
    const bend = () => {
      const sr = cur.bendSeries, rf = frame - cur.startFrame;
      if (!sr) return;
      const c = Math.round(1200 * Math.log2(freq / cur.freq0));
      const last = sr[sr.length - 1];
      if (last[0] === rf) last[1] = c; else if (last[1] !== c) sr.push([rf, c]);
    };
    // vibrato guard (MM2 bug 2026-08-16): drivers wobble the period every
    // frame for vibrato; when the wobble crosses a semitone's rounding
    // boundary a strict midi comparison shredded held notes into 1-frame
    // confetti. Judge against the note's STARTING frequency: within ±70
    // cents it's the same note singing; a real slide or step exceeds it.
    if (cur && isOn && name !== "noise" && cur.midi !== midi &&
        frame > cur.startFrame && // same-frame changes are note SETUP (vol lands before period), not vibrato
        cur.freq0 && Math.abs(1200 * Math.log2(freq / cur.freq0)) < 70) { bend(); return; }
    if (cur && (!isOn || cur.midi !== midi)) { cur.endFrame = frame; delete open[name]; }
    else if (cur && isOn && name !== "noise") bend();
    if (isOn && !open[name]) {
      // vol: the 4-bit level at note start — accent data straight from the
      // ROM. Only meaningful in constant-volume mode (else the field is the
      // envelope period) and never on the triangle (no volume control).
      const vol = name !== "triangle" && c.constVol ? c.vol : null;
      const duty = (name === "pulse1" || name === "pulse2") ? c.duty : undefined; // pulse timbre at note start
      // volSeries: every level change while the note is held, [[frames
      // from the note's start, vol]…] — relative, so the t0 shift and loop
      // backport that move startFrame carry it along; midi-write's
      // shapeFromSeries turns it into the note's volume shape
      // dutySeries: the pulse's duty at each change while held, after the
      // note's first frame (a write in that frame is setup — `duty` stays
      // the attack's timbre, as it always was)
      open[name] = {channel: name, startFrame: frame, endFrame: null, midi, periodValue: c.period, vol, volEnd: vol, duty, freq0: freq,
        volSeries: vol === null ? null : [[0, vol]],
        ...(name !== "noise" ? {bendSeries: [[0, 0]]} : {}),
        ...(duty !== undefined ? {dutySeries: [[0, duty]]} : {})};
      events.push(open[name]);
      if (name === "triangle") c.noteQc = c.qc;
    }
  };

  let step = 0;
  for (const w of apuLog) {
    if ((++step & 2047) === 0) yield;
    const {addr, value, frame} = w;
    triAdvance(ch.triangle, 4 * frame);
    if (addr === 0x4017) { // the frame counter restarts here; bit 7 (5-step) also clocks quarter + half at once
      const c = ch.triangle;
      c.fc5 = !!(value & 0x80); c.fcBase = 4 * frame;
      if (c.fc5) { triClock(c, true, true); const s = triSounds(c); if (s !== c.sim) { c.sim = s; update("triangle", c, frame); } }
      continue;
    }
    if (addr === 0x4015) {
      ch.pulse1.enabled = !!(value & 1);
      ch.pulse2.enabled = !!(value & 2);
      ch.triangle.enabled = !!(value & 4);
      ch.noise.enabled = !!(value & 8);
      if (!ch.triangle.enabled) ch.triangle.length = 0;
      ch.triangle.sim = triSounds(ch.triangle);
      for (const [name, c] of Object.entries(ch)) update(name, c, frame);
      continue;
    }
    for (const [name, c] of Object.entries(ch)) {
      const r = addr - c.base;
      if (r < 0 || r > 3) continue;
      if (r === 0) {
        if (name === "triangle") {
          c.control = !!(value & 0x80); c.reload = value & 0x7F;
          if (c.control && c.flag) c.linCount = c.reload; // held reloading: lands within the frame
          c.sim = triSounds(c);
        } else {
          c.vol = value & 0x0F; c.constVol = !!(value & 0x10); c.duty = (value >> 6) & 3; // bits 6-7: duty = the chip's TIMBRE
          // software envelope: drivers walk vol down DURING a note (MM2
          // decays 14→7); record where it lands so playback can ramp too.
          // Only non-increasing writes: a same-frame RISE is the next note's
          // attack landing before its period write, not this note's fade
          if (open[name] && c.constVol && c.vol > 0 && open[name].volEnd !== null &&
              c.vol <= open[name].volEnd) open[name].volEnd = c.vol;
          // …and the whole series, rises included (a swell inside one held
          // note, FF1 Shop's pulse2). A write in the frame the note ends is
          // the NEXT note's setup — shapeFromSeries drops frames ≥ endFrame
          const sr = open[name] && open[name].volSeries;
          if (sr && c.constVol && c.vol > 0) {
            const last = sr[sr.length - 1], rf = frame - open[name].startFrame;
            if (last[0] === rf) last[1] = c.vol; else if (last[1] !== c.vol) sr.push([rf, c.vol]);
          }
          const ds = open[name] && open[name].dutySeries;
          if (ds && frame > open[name].startFrame) {
            const last = ds[ds.length - 1], rf = frame - open[name].startFrame;
            if (last[0] === rf) last[1] = c.duty; else if (last[1] !== c.duty) ds.push([rf, c.duty]);
          }
        }
      } else if (r === 2) {
        c.period = (c.period & 0x700) | value;
      } else if (r === 3) {
        if (name !== "noise") c.period = (c.period & 0xFF) | ((value & 7) << 8);
        if (name === "triangle") {
          if (c.enabled) c.length = LENGTH_TABLE[(value >> 3) & 31];
          c.flag = true;
          c.sim = triSounds(c);
        }
        // length-counter load also (re)starts the note; treat as potential boundary
        if (open[name]) { open[name].endFrame = frame; delete open[name]; }
      } else if (r === 1 && name === "noise") {
        c.period = value & 0x0F;
      } else if (r === 1) { // $4001/$4005: sweep — negate and shift decide the mute above
        c.sweepNeg = !!(value & 8); c.sweepShift = value & 7;
      }
      update(name, c, frame);
    }
  }
  triAdvance(ch.triangle, 4 * frames);
  for (const name of Object.keys(open)) open[name].endFrame = frames;
  for (const e of events) if (e.endFrame === null) e.endFrame = frames;
  return collapseSlides(events.filter(e => !e.drop));
}

// Slide collapse (MM2 2026-08-16): drivers render glissandi as per-frame
// period steps — a chain of abutting ≤2-frame notes, pitch moving each
// step (Flash Man's falling bass: A G F Eb D, one frame each, restart).
// Chip-true but musical nonsense as separate notes. A chain sliding INTO
// a held note merges into that note (portamento — the target is the note);
// an all-tiny chain merges into its FIRST pitch (a fall-off ornament).
// Real fast runs are safe: their notes are ≥3 frames and retriggered.
// Shared with the Game Boy reconstructor (tools/gbs/notes.mjs) — same
// driver habit, same channel-agnostic rule.
export function collapseSlides(events) {
  const byCh = {};
  for (const e of events) (byCh[e.channel] = byCh[e.channel] || []).push(e);
  const dead = new Set();
  for (const [name, list] of Object.entries(byCh)) {
    if (name === "noise") continue;
    list.sort((a, b) => a.startFrame - b.startFrame || a.endFrame - b.endFrame);
    const tiny = e => e.endFrame - e.startFrame <= 2;
    let i = 0;
    while (i < list.length) {
      let j = i;
      while (j + 1 < list.length && tiny(list[j]) &&
             list[j + 1].startFrame - list[j].endFrame <= 0 &&
             list[j + 1].midi !== list[j].midi &&
             Math.abs(list[j + 1].midi - list[j].midi) <= 4) j++;
      if (j > i) {
        if (!tiny(list[j])) { // slid into a held note: the target absorbs the ramp
          const early = list[j].startFrame - list[i].startFrame; // its volume series is relative to its start
          if (list[j].volSeries) list[j].volSeries = list[j].volSeries.map(([f, v], k) => [k ? f + early : 0, v]);
          if (list[j].dutySeries) list[j].dutySeries = list[j].dutySeries.map(([f, v], k) => [k ? f + early : 0, v]);
          if (list[j].bendSeries) list[j].bendSeries = slideBend(list, i, j, list[j]);
          list[j].startFrame = list[i].startFrame;
          // GB capture v2's glide link: it now starts where the chain did, so it
          // takes the link of the chain's first piece that sounded (a 0-frame
          // piece is a register write's setup and never played)
          const head = list.slice(i, j).find(e => e.endFrame > e.startFrame);
          if (head) { if (head.lg) list[j].lg = true; else delete list[j].lg; }
          for (let k = i; k < j; k++) dead.add(list[k]);
        } else {              // pure ornament: first pitch, whole span
          if (list[i].bendSeries) list[i].bendSeries = slideBend(list, i, j, list[i]);
          const head = list.slice(i, j + 1).find(e => e.endFrame > e.startFrame); // the glide link, as above
          if (head && head !== list[i]) { if (head.lg) list[i].lg = true; else delete list[i].lg; }
          list[i].endFrame = list[j].endFrame;
          for (let k = i + 1; k <= j; k++) dead.add(list[k]);
        }
      }
      i = j + 1;
    }
  }
  return events.filter(e => !dead.has(e) && e.endFrame > e.startFrame);
}
// The pitch path of a merged slide chain list[i..j] as the surviving note's
// bend series, relative to list[i]'s start, in cents from the survivor's own
// starting frequency: each step's pitch and its own wobble, so the roll keeps
// one note while a synth voice still hears the slide (the console voice
// replays the rip and always did). Only events with a bendSeries get here,
// and those always carry freq0.
function slideBend(list, i, j, keep) {
  const out = [];
  for (let k = i; k <= j; k++) {
    const e = list[k], at = e.startFrame - list[i].startFrame;
    const base = 1200 * Math.log2(e.freq0 / keep.freq0);
    for (const [f, c] of e.bendSeries || [[0, 0]]) {
      const pt = [at + f, Math.round(base + c)];
      const last = out[out.length - 1];
      if (last && last[0] === pt[0]) last[1] = pt[1]; else if (!last || last[1] !== pt[1]) out.push(pt);
    }
  }
  return out.length ? out : [[0, 0]];
}

// DPCM hits (the delta-modulation sample channel, $4010-$4013 + $4015 bit 4)
// as note events on a "dpcm" channel. Read from the register log by the
// hardware's own rules (apu-render.mjs's DMC): a $4015 write with bit 4 set
// starts the sample at $4012/$4013 unless one is still playing; bit 4 clear
// stops it; a non-looping sample ends after its length × 8 bits at the
// $4010 rate. Sample identity = address + length + rate (the same bytes at a
// different rate sound at a different pitch), numbered in first-use order as
// `midi` (makeMidi gives each its own drum key). A 1-byte sample (length
// register 0) is 2 ms of at most ±16 levels — a driver's "stop", not a hit.
// No velocity: $4011 sets the DC level the deltas start from, not loudness.
// [] when the song never uses the channel (dmcUsed — the renderer's rule), so
// a song without DPCM gets no track and every existing track keeps its number.
export function dpcmHits(apuLog, frames, frameSec) {
  if (!dmcUsed(apuLog)) return [];
  let rate = DMC_RATES[0], loop = false, addr = 0xC000, len = 1, cur = null;
  const hits = [], ids = new Map();
  const end = (e, f) => { e.endFrame = Math.min(e.endFrame, Math.max(f, e.startFrame)); };
  for (const w of apuLog) {
    const {addr: a, value: v, frame} = w;
    if (a === 0x4010) { loop = !!(v & 0x40); rate = DMC_RATES[v & 15]; }
    else if (a === 0x4012) addr = 0xC000 + v * 64;
    else if (a === 0x4013) len = v * 16 + 1;
    else if (a === 0x4015) {
      if (!(v & 0x10)) { if (cur) { end(cur, frame); cur = null; } continue; }
      if (cur && cur.endFrame > frame) continue; // the hardware does not restart a playing sample
      if (len <= 1) { cur = null; continue; }
      const key = addr + ":" + len + ":" + rate;
      if (!ids.has(key)) ids.set(key, ids.size);
      const secs = len * 8 * rate / CLOCK;
      cur = {channel: "dpcm", startFrame: frame, endFrame: loop ? frames : Math.min(frames, frame + Math.max(1, Math.ceil(secs / frameSec))),
             midi: ids.get(key), sample: key, vol: null};
      hits.push(cur);
    }
  }
  return hits.filter(e => e.endFrame > e.startFrame);
}

// The chip's true tempo rarely equals the MIDI transcription's round number
// (drivers count frames, not bpm). Fit it: sweep candidates, score how well
// note onsets snap to a 16th-note grid, keep the best.
// Chip loops are frame-exact (identical register writes each pass), so the
// loop is detectable precisely. For a candidate period P, find R = the first
// frame from which everything is pure repetition (every event at t ≥ R has an
// identical partner at t−P). Keep [0, R): intro + one full pass — the same
// cut rule used to trim the transcriptions. Returns {keep: R, period: P} in
// frames, or null (non-looping jingles like the epilogue).
function makeLoopScan(events, frames, hint) { // shared core: sync + async twins iterate it
  const evs = [...events].sort((a, b) => a.startFrame - b.startFrame);
  if (evs.length < 8) return null;
  // channel:midi -> (startFrame -> event), and each event's own row: the scan asks millions of times, and building a
  // "channel:midi:frame" string per ask made a 300 s retry's scan take minutes (starter zip's RPGBattleTheme: 115 s
  // in Node, the Retro import sat at "2 of 38" for 5+ min in Brave, 2026-12-03)
  const rows = new Map(), rowOf = new Map();
  for (const e of evs) {
    const k = e.channel + ":" + e.midi;
    let row = rows.get(k);
    if (!row) rows.set(k, row = new Map());
    row.set(e.startFrame, e);
    rowOf.set(e, row);
  }
  // fuzzy: driver tempo-accumulator jitter shifts a repeat by ±1 frame (and
  // first-pass init latency up to ~3) — exact-frame matching misclassifies
  const findAt = (e, frame) => {
    const row = rowOf.get(e);
    return row.get(frame) || row.get(frame - 1) || row.get(frame + 1) || row.get(frame - 2) || row.get(frame + 2) || row.get(frame - 3) || row.get(frame + 3) || null;
  };
  const partnerOk = (e, P) => {
    const partner = findAt(e, e.startFrame - P);
    return partner && (Math.abs((partner.endFrame - partner.startFrame) -
           (e.endFrame - e.startFrame)) <= 4 || e.endFrame >= frames - 2);
  };
  // cheap pre-filter: sample a handful of late events before the full scan
  const samples = evs.filter((_, i) => i % Math.ceil(evs.length / 12) === 0);
  const TOL = 3; // loop-boundary artifacts (restart attack vs shifted song start)
  const [pLo, pHi, maxBadRatio] = hint
    ? [hint - 8, hint + 8, 0.25]
    : [120, frames * 0.6, 0.15];

  const firstAt = P => { let lo = 0, hi = evs.length; while (lo < hi) { const m = (lo + hi) >> 1; if (evs[m].startFrame < P) lo = m + 1; else hi = m; } return lo; };
  // The earliest cut after which every later pass is clean up to jitter: at most 1% of that pass's events (at least
  // one) bad per period-long window. The all-at-once TOL alone fails a song whose driver splits or stretches a few short
  // notes differently each pass (Capcom's NES driver: MM6 triangle notes 6 vs 12 frames, ~4 per 49 s pass) — those
  // few per pass, summed over five passes, pushed the cut to the capture's end: no loop and 300 s of the stage theme
  // (Blizzard/Plant/Wind Man), or a "loop" kept 285 s in (Ending (Knight Man)), Josh #1923/#1925. Intro and first
  // pass are bad nearly everywhere (no twin a period earlier), so the cut cannot land inside them.
  // A noise hit's "pitch" is the noise period, which some drivers vary pass to pass (MM6 Plant Man: a one-frame hit
  // at 7 or 12, ~20 a pass): a hit with any noise hit a period earlier counts as repeated here.
  const noiseAt = new Set();
  for (const e of evs) if (e.channel === "noise") noiseAt.add(e.startFrame);
  const noiseTwin = (e, P) => { for (let d = -3; d <= 3; d++) if (noiseAt.has(e.startFrame - P + d)) return true; return false; };
  const jitterCut = (all, P) => {
    const bad = all.filter(e => !(e.channel === "noise" && noiseTwin(e, P)));
    // Jitter is what every pass does a little of. A first pass after the cut that differs where no later pass does is
    // a first pass that plays once (Castlevania "Wicked Child": a pulse run, triangle and noise fills at the
    // turnaround, a held note every pass after — 5 onsets, under 1%, so the loop body replayed the run): the pass
    // right after the cut may differ no more than the worst full pass after it.
    const ok = R => {
      let i = 0;
      while (i < bad.length && bad[i].startFrame < R) i++;
      const full = [];
      for (let w = R; w < frames; w += P) {
        let n = 0;
        while (i < bad.length && bad[i].startFrame < w + P) { n++; i++; }
        if (n > Math.max(1, Math.ceil(0.01 * (firstAt(w + P) - firstAt(w))))) return false; // 1%: a short wrong period passes a flat 3 a window
        if (w + P <= frames) full.push(n);
      }
      return full.length > 0 && full[0] <= Math.max(0, ...full.slice(1));
    };
    if (ok(0)) return 0;
    for (const b of bad) if (ok(b.startFrame + 1)) return b.startFrame + 1;
    return Infinity;
  };
  const evaluate = (P) => { // full trim metrics at one candidate period
    // the events at or after P are known before the walk (evs is sorted), so the bad limit is too: a candidate
    // is dropped at its first bad event over the limit instead of after every event — same answer, a fraction of the work
    const from = firstAt(P), testable = evs.length - from, limit = testable * maxBadRatio;
    if (testable < 20) return null;
    const bad = [];
    for (let i = from; i < evs.length; i++) {
      const e = evs[i];
      if (!partnerOk(e, P)) { bad.push(e); if (bad.length > limit) return null; }
    }
    bad.sort((a, b) => a.startFrame - b.startFrame);
    const legacyCut = bad.length <= TOL ? 0 : bad[bad.length - TOL - 1].startFrame + 1; // allow TOL stragglers
    // the backward check is blind to a non-repeating intro SHORTER than P
    // (gameover's 2-beat pickup) — forward prefix walk finds it
    const badF = [];
    for (const e of evs) {
      if (e.startFrame >= P || e.startFrame >= frames - P - 2) break;
      if (findAt(e, e.startFrame + P)) break;
      badF.push(e);
    }
    const introEnd = badF.length
      ? Math.max(...badF.map(e => Math.min(e.endFrame, e.startFrame + P)))
      : 0;
    const keepAt = cut0 => {
      let cut = cut0;
      // a tight trailing cluster of "stragglers" is a loop-seam overlap (ship's
      // pickup replayed under sustained accompaniment, battle's turnaround run)
      // — real once-only material, so keep through it INCLUDING note tails
      if (cut && cut === legacyCut && bad[bad.length - 1].startFrame - cut < 100) {
        cut = Math.max(...bad.filter(e => e.startFrame >= cut - 100)
                          .map(e => e.endFrame));
      }
      const onsets = Math.max(P + introEnd, cut); // no repetition before one full period
      // let notes straddling the boundary ring out — tails only, no new onsets
      const keep = Math.max(onsets, ...evs.filter(e =>
        e.startFrame < onsets && e.startFrame >= onsets - 100 && e.endFrame > onsets)
        .map(e => Math.min(e.endFrame, frames)));
      return {keep, onsets};
    };
    // the body the player repeats, [keep - P, keep), must itself come round again: a through-composed piece whose
    // driver drums on after the tune ends matches backward on the drums alone, and looping that body replays the
    // tune's last bars (MM6 Ending (Knight Man): 20 s of tune, then only the noise channel for good, Josh #1923)
    // Pitched channels only: a first pass's drum fill that never comes back (Bucky O'Hare "Air Marshal Showdown")
    // is not worth a pass of intro, and the drums alone are what a vamp-out repeats.
    const comesRound = k => {
      let fwdBad = 0, n = 0;
      for (let i = firstAt(k - P), b1 = firstAt(k); i < b1; i++) {
        const e = evs[i];
        if (e.channel === "noise") continue;
        n++;
        if (!findAt(e, e.startFrame + P)) fwdBad++;
      }
      return fwdBad <= Math.max(TOL, Math.ceil(0.02 * n));
    };
    // cuts tried earliest first: the jitter-tolerant one, each bad onset after it, the all-at-once TOL one; then
    // one pass later — a first pass carrying once-only extras (Gradius "Challenger 1985": a pulse line only
    // the first time round) is intro
    const jc = jitterCut(bad, P);
    const cuts = jc < legacyCut ? [jc, ...bad.filter(e => e.startFrame + 1 > jc && e.startFrame + 1 < legacyCut).map(e => e.startFrame + 1), legacyCut] : [legacyCut];
    // a cut the all-at-once rule would not make needs room behind it: two passes and a third of the capture, or a
    // wrong short period finds some late stretch that repeats (Battletoads track 11 at 2 s instead of its 4 s)
    const roomy = k => frames - k >= Math.max(2 * P, frames / 3);
    let seen = -1;
    for (const c of cuts) {
      const {keep, onsets} = keepAt(c);
      if (keep === seen) continue;
      seen = keep;
      if (c !== legacyCut && !roomy(keep)) continue;
      if (frames - keep < P) return null; // demand a full clean period after the cut
      if (comesRound(keep)) return {keep, onsets, period: P, bad: bad.length};
    }
    const {keep, onsets} = keepAt(legacyCut); // one pass later at most: walking on would accept any late stretch
    if (roomy(keep + P) && comesRound(keep + P)) return {keep: keep + P, onsets: onsets + P, period: P, bad: bad.length};
    return null;
  };
  // fuzzy matching lets the minimal-P scan land up to 3 frames short of the
  // true period — the true one has the most EXACT-frame twins; pick it
  const refine = (P0) => {
    let best = P0, hits = -1;
    for (let P = Math.max(120, P0 - 3); P <= P0 + 6; P++) {
      let exact = 0;
      for (const e of evs)
        if (e.startFrame >= P && rowOf.get(e).get(e.startFrame - P)) exact++;
      if (exact > hits) { hits = exact; best = P; }
    }
    return best;
  };

  const step = (P) => { // one candidate period: a full trim result or null
    let quickBad = 0;
    for (const s of samples) if (s.startFrame >= P && !partnerOk(s, P)) quickBad++;
    if (quickBad > samples.length / 2) return null;
    const r0 = evaluate(P);
    if (!r0) return null;
    return evaluate(refine(P)) || r0;
  };
  return {pLo, pHi, step};
}
export function detectLoop(events, frames, hint = null) {
  const scan = makeLoopScan(events, frames, hint);
  if (!scan) return null;
  let best = null;
  for (let P = scan.pLo; P <= scan.pHi; P++) {
    const r = scan.step(P);
    if (!r) continue;
    if (!hint) return r;
    if (!best || r.bad < best.bad) best = r;
  }
  return best;
}
// Same scan, but yields to the event loop periodically: a 300s no-loop
// capture sweeps ~10k candidate periods in one sync block, which froze the
// tab AFTER the (already-async) emulation hit 100% — Josh's beacon-adjacent
// sighting pinned it (2026-08-16). Identical iteration order = identical
// results to detectLoop.
export async function detectLoopAsync(events, frames, hint = null, budgetMs = 35) {
  // time-budget yields (not every-N): one candidate's cost varies 10-20x
  // between a desktop and an iPad — counting chunks re-froze the slow device
  const scan = makeLoopScan(events, frames, hint);
  if (!scan) return null;
  const now = () => (typeof performance !== "undefined" ? performance.now() : Date.now());
  let best = null, last = now();
  for (let P = scan.pLo; P <= scan.pHi; P++) {
    if (now() - last >= budgetMs) { await microYield(); last = now(); }
    const r = scan.step(P);
    if (!r) continue;
    if (!hint) return r;
    if (!best || r.bad < best.bad) best = r;
  }
  return best;
}

// No-loop tail trim: when detectLoop(Async) finds nothing, the capture runs
// out to its seconds ceiling — but a through-composed piece (a jingle under
// a bar, an ending fanfare) can finish its music long before that, and the
// driver just keeps calling PLAY forever, holding the last note. Zelda (NES)
// tracks 5-7 (Josh, 2026-09-29): ~1 beat of music, then the last pulse
// re-attacks at a lower volume and holds 37 beats while $4000-$4017 gets
// rewritten every frame — same value, no new information. Chip-agnostic and
// register-level, not note-level: it works off the raw {frame, addr, value}
// write log every capture engine already produces (NSF's $4000+, GBS's
// $FF10+ — same shape, see tools/gbs/notes.mjs), not the reconstructed notes,
// so it can't be fooled by reconstruct()'s own note-merging heuristics
// (vibrato guard, slide collapse) and needs no per-chip, per-game knowledge.
//
// lastRegisterChangeFrame: the last frame at which ANY register write
// carried a DIFFERENT value than the last one logged at that exact address.
// A write that repeats the address's current value changes nothing audible
// — pitch, volume/envelope output and enable/mute are all pure functions of
// register VALUES, so an identical rewrite is provably silent regardless of
// why the driver issued it. This is conservative by construction: real
// motion of any kind — a new note, an envelope stepped down through explicit
// writes, a vibrato nudge, a channel disabled — always differs from the
// previous value at that address and pushes the frame out, so the function
// can only under-detect a frozen tail, never mistake live music for one.
export function lastRegisterChangeFrame(apuLog, frames) {
  const last = new Map(); // addr -> last logged value
  let changedAt = 0;
  for (const w of apuLog) {
    if (last.get(w.addr) !== w.value) { changedAt = w.frame; last.set(w.addr, w.value); }
  }
  return Math.min(changedAt, frames);
}

// Cut the dead tail: once nothing has changed for `ringFrames` past the last
// real register change, keep a short ring-out instead of the rest of the
// capture window. `changedAt` is in the SAME (already t0-shifted) frame
// numbering as `events`/`frames` — callers pass lastRegisterChangeFrame's
// result shifted by whatever they subtracted to zero the events. Only
// meaningful when no loop was found (a looping song gets its own trim from
// detectLoop); a still-live tail (changedAt within ringFrames of the end)
// is left untouched.
//
// Ghost notes (Zelda (NES) tracks 5-7, Josh 2026-09-29): the LAST real
// register change is often the driver "releasing" the final note — dropping
// its volume (e.g. pulse v7 -> v4) — and that write also happens to touch
// $4003/$4007 (period-hi + length-counter reload), which reconstruct()
// treats as a note boundary regardless of pitch ("length-counter load also
// (re)starts the note"). The result: the SAME pitch splits into two events
// right at F — the real note, then a same-pitch "ghost" continuation at the
// lower volume that rings for the rest of the (pre-trim) capture. Josh's
// ear: nothing changes there, so it isn't a note — the note before it should
// just ring to its own conclusion (F) and stop. Detected generically at the
// register level already established: any event on a channel that STARTS at
// or after F and continues the SAME pitch as the note immediately before it
// is that continuation, not a new note — drop it, and let the note it
// continues end at F. An event with a DIFFERENT pitch at/after F is a true
// final note (a real last-frame attack) and keeps its short ring-out.
export function trimSustainedTail(events, frames, changedAt, ringFrames) {
  const F = Math.max(0, changedAt);
  const cut = Math.min(frames, F + ringFrames);
  if (cut >= frames) return {events, frames}; // nothing dead to cut

  const byChannel = new Map();
  for (const e of events) {
    if (!byChannel.has(e.channel)) byChannel.set(e.channel, []);
    byChannel.get(e.channel).push(e);
  }
  const ghosts = new Set();
  const endsAt = new Map(); // real note -> new endFrame (its own conclusion, F)
  for (const list of byChannel.values()) {
    list.sort((a, b) => a.startFrame - b.startFrame);
    for (let i = 1; i < list.length; i++) {
      const e = list[i], prev = list[i - 1];
      if (e.startFrame >= F && e.midi === prev.midi && !ghosts.has(prev)) {
        ghosts.add(e);
        endsAt.set(prev, F);
      }
    }
  }

  const kept = [];
  for (const e of events) {
    if (ghosts.has(e) || e.startFrame >= cut) continue;
    if (endsAt.has(e)) kept.push({...e, endFrame: endsAt.get(e)});
    else kept.push(e.endFrame > cut ? {...e, endFrame: cut} : e);
  }
  // the song's own end: the last kept note's end — F if every late event was
  // a dropped ghost (nothing rings), or the true final note's ring-out (cut)
  // when one was struck. Chip audio re-renders to this SAME length upstream
  // (captureChipTrack), so notes and console audio keep agreeing on the end.
  const newFrames = kept.length ? Math.min(cut, Math.max(F, ...kept.map(e => e.endFrame))) : F;
  return {events: kept, frames: newFrames};
}

// Backport steady-state timing: the first pass carries init latency (shop's
// bar-1 chord staggers ~2 frames) and jitter; the second pass is the driver
// in steady state. Every event with a twin one period later adopts the
// twin's timing shifted back — once-only material (intros, seams) keeps raw.
export function backportTiming(events, period) {
  const byKey = new Map();
  for (const e of events) byKey.set(e.channel + ":" + e.midi + ":" + e.startFrame, e);
  return events.map(e => {
    for (const off of [0, -1, 1, -2, 2, -3, 3]) {
      const twin = byKey.get(e.channel + ":" + e.midi + ":" + (e.startFrame + period + off));
      if (twin) {
        const s2 = twin.startFrame - period;
        // an event in the first ~3 frames can fuzzy-match a twin whose
        // backported start lands BEFORE frame 0 — a negative time that sent
        // the MIDI varint writer into an unbounded allocation loop and
        // killed the iPad tab every run (MM2 track 3, 2026-08-16). Keep
        // raw timing instead; frame-0 material is once-only anyway.
        if (s2 < 0) return e;
        return s2 === e.startFrame ? e
          : {...e, startFrame: s2, endFrame: twin.endFrame - period};
      }
    }
    return e;
  });
}

// Seeded ±15% around the transcription's bpm — an open sweep locks onto
// subharmonics (half tempo snaps the same grid), and matching the MIDI's
// bar numbering is the point.
// fitBpmSteps is the fit as a generator pausing between candidates (1,800 of them over every onset: 200 ms as one
// block on a long song, twice that on a phone): fitBpm drains it, fitBpmAsync yields the thread on a time budget.
export function fitBpm(events, frameSec, seedBpm) {
  const g = fitBpmSteps(events, frameSec, seedBpm);
  let r; while (!(r = g.next()).done);
  return r.value;
}
export async function fitBpmAsync(events, frameSec, seedBpm, budgetMs = 12) {
  const now = () => (typeof performance !== "undefined" ? performance.now() : Date.now());
  const g = fitBpmSteps(events, frameSec, seedBpm);
  let r, last = now();
  while (!(r = g.next()).done) if (now() - last >= budgetMs) { await microYield(); last = now(); }
  return r.value;
}
function* fitBpmSteps(events, frameSec, seedBpm) {
  const onsets = events.filter(e => e.channel !== "noise").map(e => e.startFrame * frameSec);
  if (onsets.length < 8) return seedBpm;
  const cands = [];
  const tryBpm = (bpm) => {
    const grid = 60 / bpm / 4; // a 16th
    let err = 0;
    for (const t of onsets) {
      const ph = (t / grid) % 1;
      err += Math.min(ph, 1 - ph);
    }
    cands.push({bpm: +bpm.toFixed(2), err});
  };
  for (let bpm = seedBpm * 0.85; bpm <= seedBpm * 1.15; bpm += 0.02) { tryBpm(bpm); yield; }
  // A seed from a transcription lands in that window — but a COLD capture
  // seeds a guess, and the true tempo (MM2: 150/180) can sit far outside it.
  // NES drivers count in whole frames, so also test the chip-native family:
  // an integer number of frames per 16th (5 -> 180bpm, 6 -> 150, 8 -> 112.5
  // at 60.099Hz), plus half-steps for shuffle/24th drivers. The residual is
  // phase-fraction (grid-relative), so scores compare fairly across tempos.
  for (let u = 3; u <= 18; u += 0.5) {
    const bpm = 60 / (4 * u * frameSec);
    if (bpm >= 40 && bpm <= 320) tryBpm(bpm);
    yield;
  }
  // near-ties are grid RELATIVES (double/half: 75 vs 150 over the same
  // onsets) — timing-identical, different note labels. Among them prefer the
  // bpm closest to the seed (the least extreme notation); a genuinely better
  // fit (a 6/8 song's triplet grid, a true 5-frame 16th) wins outright.
  const minErr = Math.min(...cands.map(c => c.err));
  const tol = minErr + onsets.length * 0.01; // ~1% avg phase = the jitter floor
  return cands.filter(c => c.err <= tol)
    .sort((a, b) => Math.abs(a.bpm - seedBpm) - Math.abs(b.bpm - seedBpm))[0].bpm;
}

// A cold capture's tempo (to-do #2861; nr docs/plans/2026-12-24-find-the-beat.md, whose prototype this joins to the
// fit). fitBpm above stays near a tempo that is KNOWN (a transcription's): seeded with a guess of 120 it wrote a song
// at 80 as 120, and where nothing fitted it wrote a made-up 300: any whole-frame starts miss 16ths of 3 frames by 2/9
// of a 16th on average and every other grid by 1/4, so "3 frames" won, and the snap gate cannot fail a grid whose
// lines lie within 1.5 frames of any note. findBeat has no seed: it reads the step the notes keep, then the
// quarter as 1, 2, 3, 4 or 6 of those steps between BEAT_MIN and BEAT_MAX bpm.
// The step: the longest one whose lines (from frame 0, the first note) hold BEAT_COVER of the note weight within
// BEAT_SLACK seconds — a fixed time, a driver's rounding, not a share of the step — and BEAT_MARGIN more of it than
// scattered notes would reach, so a step too short to be told from chance is never an answer. A note weighs its
// length, up to a second, the lowest voice double; starts of one voice within BEAT_RUN of the one before are one
// effect run and only its first counts; drums do not.
// The quarter: twos (1, 2, 4 steps) or threes (3, 6), by how well the music repeats one, two and four quarters later,
// how much of the weight one place in the quarter holds against chance, and a pull to ordinary tempos, weighted as
// the study's tune half fitted them; then, of the winner's kin, the tempo nearest 120. Half and double are the same
// lines with other note values, and that rule is fitBpm's: a song keeps the count it had.
// → {bpm, step (seconds), steps (per quarter), sure} or null when no step holds the notes. sure is false when the
// step holds but two readings that share no beat (3 steps against 4) are near a draw.
const BEAT_MIN = 60, BEAT_MAX = 200, BEAT_COVER = 0.8, BEAT_MARGIN = 0.4, BEAT_SLACK = 0.021, BEAT_RUN = 0.045, BEAT_SURE = 0.6;
const BEAT_MAX_SEC = 150, BEAT_MIN_STARTS = 8;
export function findBeat(events, frameSec) {
  const g = findBeatSteps(events, frameSec);
  let r; while (!(r = g.next()).done);
  return r.value;
}
function* findBeatSteps(events, frameSec) {
  const byVoice = new Map();
  for (const e of events) {
    if (e.channel === "noise" || e.drum != null || e.kit || e.startFrame * frameSec > BEAT_MAX_SEC) continue;
    if (!byVoice.has(e.channel)) byVoice.set(e.channel, []);
    byVoice.get(e.channel).push(e);
  }
  let bass = null, low = Infinity;
  if (byVoice.size > 1) for (const [v, l] of byVoice) { const m = l.map(e => e.midi).sort((a, b) => a - b)[l.length >> 1]; if (m < low) { low = m; bass = v; } }
  const at = new Map(); // second -> weight
  for (const [v, l] of byVoice) {
    let last = -Infinity;
    for (const e of l.sort((a, b) => a.startFrame - b.startFrame)) {
      const t = e.startFrame * frameSec;
      if (t - last > BEAT_RUN) at.set(t, (at.get(t) || 0) + Math.min(1, (e.endFrame - e.startFrame) * frameSec) * (v === bass ? 2 : 1));
      last = t;
    }
  }
  const on = [...at.keys()].sort((a, b) => a - b), n = on.length;
  if (n < BEAT_MIN_STARTS) return null;
  const w = on.map(t => at.get(t)), first = Math.min(n, 60);
  const cover = (u, upTo) => { let c = 0, all = 0; for (let i = 0; i < upTo; i++) { const x = on[i] / u; all += w[i]; if (Math.abs(x - Math.round(x)) * u <= BEAT_SLACK) c += w[i]; } return c / all; };
  // each try moves the last note's line by half the slack, so no step is skipped; the first notes alone rule most out
  const shrink = 1 - 0.5 * BEAT_SLACK / Math.max(2, on[n - 1]);
  let step = 0, best = 0, tried = 0;
  for (let u = 60 / BEAT_MIN; ; u *= shrink) {
    if ((++tried & 255) === 0) yield;
    if (step && u < step * 0.99) break;
    const need = Math.max(BEAT_COVER, BEAT_MARGIN + 2 * BEAT_SLACK / u);
    if (need >= 1) break;
    if (first < n && cover(u, first) < need - 0.2) continue;
    const c = cover(u, n);
    if (c >= need && c > best) { best = c; step = u; }
  }
  if (!step) return null;
  for (let k = 0; k < 4; k++) { // one straight line through the notes the step holds
    let a = 0, b = 0;
    for (let i = 0; i < n; i++) { const m = Math.round(on[i] / step); if (Math.abs(on[i] - m * step) <= BEAT_SLACK) { a += w[i] * m * on[i]; b += w[i] * m * m; } }
    if (b > 0) step = a / b;
  }
  const whole = Math.round(step / frameSec) * frameSec; // most drivers count whole frames: exact, when it holds as much
  if (whole && cover(whole, n) >= cover(step, n)) step = whole;
  yield;
  const x = new Float64Array(Math.round(on[n - 1] / step) + 1);
  for (let i = 0; i < n; i++) x[Math.round(on[i] / step)] += w[i];
  let sum = 0, spread = 0;
  for (const v of x) sum += v;
  const mean = sum / x.length;
  for (const v of x) spread += (v - mean) * (v - mean);
  if (!(spread > 0)) spread = 1; // the same weight on every step
  const alike = lag => { let s = 0; for (let i = 0; i + lag < x.length; i++) s += (x[i] - mean) * (x[i + lag] - mean); return s / spread; };
  const reads = [];
  for (const k of [1, 2, 3, 4, 6]) {
    const bpm = 60 / (k * step);
    if (bpm < BEAT_MIN || bpm > BEAT_MAX) continue;
    const places = new Float64Array(k);
    for (let i = 0; i < x.length; i++) places[i % k] += x[i];
    const far = Math.log(bpm / 105);
    reads.push({bpm: +bpm.toFixed(2), steps: k,
      score: alike(k) + 0.5 * alike(2 * k) + 1.75 * alike(4 * k) + 0.75 * Math.log(Math.max(...places) / sum * k) - 0.85 * far * far + 1.5 * far - (k % 3 ? 0 : 1)});
    yield;
  }
  if (!reads.length) return null;
  const top = reads.reduce((a, r) => r.score > a.score ? r : a);
  const kin = reads.filter(r => (r.steps % 3 === 0) === (top.steps % 3 === 0)), chance = l => l.reduce((a, r) => a + Math.exp(r.score - top.score), 0);
  const pick = kin.reduce((a, r) => Math.abs(r.bpm - 120) < Math.abs(a.bpm - 120) ? r : a);
  return {bpm: pick.bpm, step, steps: pick.steps, sure: chance(kin) / chance(reads) >= BEAT_SURE};
}

// Does the tempo really change on the way? Two stretches of BEAT_PART seconds, one after the other, that each keep a
// beat for sure at steps no note values relate (1% off every ratio in TM_SAME); a stretch with no beat between them,
// as the one the change falls in, is passed over. For the import row's words only.
const BEAT_PART = 12;
function* tempoShiftSteps(events, frameSec) {
  const len = BEAT_PART / frameSec, end = events.reduce((a, e) => Math.max(a, e.startFrame), 0);
  let last = null;
  for (let from = 0; from < end && from * frameSec < BEAT_MAX_SEC; from += len) {
    const part = events.filter(e => e.startFrame >= from && e.startFrame < from + len), first = part.reduce((a, e) => Math.min(a, e.startFrame), Infinity);
    const b = findBeat(part.map(e => ({...e, startFrame: e.startFrame - first, endFrame: e.endFrame - first})), frameSec), step = b && b.sure ? b.step : null;
    if (step && last && !TM_SAME.some(r => Math.abs(step / last / r - 1) < 0.01)) return true;
    if (step) last = step;
    yield;
  }
  return false;
}

// What a capture writes its notes with, the one place it is decided: {bpm, sure, snap, tempoMap, shifts}.
// shifts: the notes keep the chip's timing because the tempo changes on the way (tempoShiftSteps), not for want of a beat.
// sure: the music has a beat and bpm is it. Not sure: either the notes keep a step but the count of it is a draw (bpm
// is the likelier one, the lines hold), or nothing repeats and bpm is the neutral 120 a file needs, never a made-up number.
// snap: the notes sit on the beat's lines and are written on them. A through-composed track with a mid-song tempo
// change fits ONE grid, and snapping the off-grid section audibly warps it ("slows down at the end", MM2 title): when
// too many starts sit far from the lines the notes keep the chip's timing. Bar labels stay approximate, the music true.
// tempoMap: a driver that changes its own speed (fitTempoMap), asked only when no one grid holds.
export async function fitTiming(events, frameSec, budgetMs = 12) {
  const found = await drainYielding(findBeatSteps(events, frameSec), budgetMs);
  const onLines = step => { // the snap gate: under 12% of the notes more than 1.6 frames from a line
    const grid = step / frameSec;
    let far = 0, timed = 0;
    for (const e of events) {
      if (e.channel === "noise" || e.drum != null) continue;
      timed++;
      const ph = e.startFrame % grid;
      if (Math.min(ph, grid - ph) > 1.6) far++;
    }
    return far / Math.max(1, timed) < 0.12;
  };
  let bpm = found ? found.bpm : 120;
  const triplets = !!found && found.steps % 3 === 0;
  let snap = onLines(triplets ? found.step : 15 / bpm);
  // half the notes' tempo leaves its 32nds off the 16ths: when twice as fast holds them, that is the count
  if (!snap && found && !triplets && bpm * 2 <= BEAT_MAX + 0.5 && onLines(7.5 / bpm)) { snap = true; bpm = +(bpm * 2).toFixed(2); }
  const tempoMap = snap ? null : fitTempoMap(events, frameSec, bpm);
  const raw = !snap && !tempoMap;
  return {bpm, sure: !!(tempoMap || found && found.sure), snap: !raw, tempoMap, shifts: raw && await drainYielding(tempoShiftSteps(events, frameSec), budgetMs)};
}

// A driver that changes its own speed mid-song (Metal Storm's final boss, Josh #1931: a row every 15 frames,
// then 12, 10, 9, 8, 7 — the same rows, played faster) fits no single grid: one tempo crams the later rows
// into each bar. fitTempoMap follows the speed instead, read from the onsets alone (no driver or game table).
// It walks the onsets in runs: a run's grid is the subdivision of its window's coarsest grid (the row) nearest
// the current 16th, and the run lasts while the onsets sit on it. A run whose grid is the current 16th times
// 1, 2, 3, 4, 3/2, 4/3 or their inverses (within 4%) is the same speed with other note values (16ths after
// 8ths, triplets) and keeps the tempo; any other ratio is a new speed, the same note value played faster or
// slower — so a doubling is never a tempo change (it reads as finer notes), only a step like 15 → 12 frames.
// The first run's 16th is the subdivision nearest the seed's. Returns null when the onsets sit on `bpm`'s 16ths,
// when the speed never changes, or when the walk explains too little (a fermata, rubato: the caller keeps what
// it had). Else knots [{frame, beat, bpm}] from frame 0 beat 0, one per speed change, each beat on a 16th or a
// triplet slot and each bpm taken from its knot-to-knot span, so a MIDI tempo map built from them lands every
// knot on its exact frame (beatsAtFrame reads the same line). Tolerances shrink with the grid: the snap gate's
// 1.6 frames holds anything on a 3-frame 16th (a "300 bpm" fit took 15/12/10-frame rows as one tempo) and
// 12-frame rows on a 7.5-frame one; and no grid finer than 3.4 frames (a 2.5-frame one held a whole ending).
const TM_TOL = 1.6, TM_SHARE = 0.12, TM_WIN = 16, TM_MIN_REGION = 24, TM_MIN_U = 3.4;
const TM_SAME = [1, 2, 3, 4, 1 / 2, 1 / 3, 1 / 4, 3 / 2, 2 / 3, 4 / 3, 3 / 4];
const tmTol = u => Math.min(TM_TOL, Math.max(0.75, u * 0.13));
export function fitTempoMap(events, frameSec, bpm, seedBpm = 120) {
  const on = [...new Set(events.filter(e => e.channel !== "noise" && e.drum == null).map(e => e.startFrame))].sort((a, b) => a - b);
  if (on.length < TM_WIN * 2) return null;
  const g0 = 60 / bpm / 4 / frameSec;
  const offBeat = (b, u) => Math.abs(4 * b - Math.round(4 * b)) * u; // frames off the nearest 16th
  { let far = 0; for (const f of on) if (offBeat(f / (4 * g0), g0) > tmTol(g0)) far++; if (far / on.length < TM_SHARE) return null; } // one tempo holds
  // the coarsest unit the window's onsets sit on, anchored at its first onset, refined to its best fit within 3%
  const quantum = w => {
    const fit = u => { let n = 0, err = 0; for (const f of w) { const x = (f - w[0]) / u, e = Math.abs(x - Math.round(x)) * u; if (e <= tmTol(u)) { n++; err += e; } } return n >= w.length - 1 ? err : -1; };
    let top = 0;
    for (let u = Math.min(64, (w[w.length - 1] - w[0]) / 2); u >= TM_MIN_U; u -= 0.02) if (fit(u) >= 0) { top = u; break; }
    if (!top) return null;
    let best = top, bestErr = fit(top);
    for (let u = top; u >= top * 0.97; u -= 0.005) { const e = fit(u); if (e >= 0 && e < bestErr - 1e-9) { best = u; bestErr = e; } }
    return best;
  };
  const nearest = (q, ref) => { let u = q; for (let k = 1; k <= 8 && q / k >= TM_MIN_U; k++) if (Math.abs(Math.log(q / k / ref)) < Math.abs(Math.log(u / ref))) u = q / k; return u; };
  const slot = b => { const s16 = Math.round(b * 4) / 4, s6 = Math.round(b * 6) / 6; return Math.abs(b - s16) <= Math.abs(b - s6) ? s16 : s6; };
  const regions = []; // speeds: {fa, ba, u (frames per 16th), n onsets}
  let u16 = 60 / seedBpm / 4 / frameSec, fa = 0, ba = 0, i = 0, strays = 0;
  const beatAt = f => ba + (f - fa) / (4 * u16);
  while (i < on.length) {
    const q = quantum(on.slice(i, i + TM_WIN));
    if (!q) return null;
    const ug = nearest(q, u16);
    const same = regions.length && TM_SAME.some(r => Math.abs(ug / u16 / r - 1) < 0.04);
    const b = regions.length ? slot(beatAt(on[i])) : Math.round(on[i] / ug) / 4;
    if (!same) { u16 = ug; regions.push({fa: on[i], ba: b, u: ug, n: 0}); }
    fa = on[i]; ba = b; // every run re-anchors on its first onset: a grid line on both sides
    let j = i + 1, last = i;
    while (j < on.length) {
      const x = (on[j] - fa) / ug;
      if (Math.abs(x - Math.round(x)) * ug <= tmTol(ug)) { last = j; j++; continue; }
      const y = j + 1 < on.length ? (on[j + 1] - fa) / ug : NaN;
      if (Math.abs(y - Math.round(y)) * ug <= tmTol(ug)) { j++; continue; } // one stray onset is not a new run
      break;
    }
    if (last === i) { if (++strays > on.length * 0.05) return null; last = i + 1; } // an onset no grid holds: step over it
    regions[regions.length - 1].n += last - i;
    i = last;
    if (j >= on.length) { regions[regions.length - 1].n++; break; }
  }
  if (regions.length < 2 || regions.length > on.length / TM_MIN_REGION) return null;
  if (regions.some((r, k) => k < regions.length - 1 && r.n < TM_MIN_REGION)) return null; // a speed held for a moment is a glitch, not a section
  const knots = [{frame: 0, beat: 0}];
  for (const r of regions.slice(1)) if (r.ba > knots[knots.length - 1].beat) knots.push({frame: r.fa, beat: r.ba});
  if (knots.length < 2) return null;
  for (let k = 0; k < knots.length; k++) {
    const nx = knots[k + 1];
    knots[k].bpm = +(nx ? 60 * (nx.beat - knots[k].beat) / ((nx.frame - knots[k].frame) * frameSec) : 60 / (4 * regions[regions.length - 1].u * frameSec)).toFixed(4);
  }
  // the map must hold the onsets it was read from (16ths or triplet slots, the tolerance of each span's grid)
  let far = 0;
  for (const f of on) { const k = knotAt(knots, f), u = 15 / k.bpm / frameSec, b = beatsAtFrame(knots, f, frameSec); if (Math.abs(b - slot(b)) * 4 * u > tmTol(u)) far++; }
  return far / on.length < TM_SHARE ? knots : null;
}
function knotAt(map, f) { let k = map[0]; for (const m of map) if (m.frame <= f) k = m; else break; return k; }
// a frame's beat on a tempo map (fitTempoMap's knots), or on one bpm when map is null
export function beatsAtFrame(map, f, frameSec, bpm) {
  if (!map) return f * frameSec * bpm / 60;
  const k = knotAt(map, f);
  return k.beat + (f - k.frame) * frameSec * k.bpm / 60;
}

// Stage 3: events -> the repo's .notes.txt format. Bars need a tempo the
// chip doesn't carry — bpm/timesig come from the caller (known per song).
// source/volNote name the chip: the Game Boy pipeline reuses this writer
// with its own wording (the wave channel HAS a level, the triangle doesn't)
export function toNotesTxt(events, {frames, frameSec, bpm, tsNum = 4, tsDen = 4, title = "nsf", snap = true,
                                    source = "NSF capture",
                                    volNote = "vN = chip volume 0-15; pulse/noise only — the triangle has no volume control"}) {
  const beatSec = 60 / bpm;
  const beatsPerBar = tsNum * 4 / tsDen;
  // snapped to the grid like the MIDI writer — or, for snap:false songs
  // (tempo changes the grid can't follow), raw time shown to 0.01 beat
  const q = snap ? snapBeat : (x => Math.round(x * 100) / 100);
  const byChannel = {};
  for (const e of events) (byChannel[e.channel] = byChannel[e.channel] || []).push(e);
  const L = [];
  L.push(`# ${title} — ${tsNum}/${tsDen}, ${bpm}bpm, ${Math.ceil(frames * frameSec / (beatSec * beatsPerBar))} bars (from ${source})`);
  L.push(`# Format: bar N: beat pitch duration-in-quarter-notes [${volNote}]`);
  L.push("# Channel identity is hardware fact. Pitches use sharp spelling; no key is stated.");
  for (const [name, evs] of Object.entries(byChannel)) {
    L.push("");
    L.push(`## channel ${name}`);
    const rows = {};
    for (const e of evs) {
      const qb = q(e.startFrame * frameSec / beatSec); // quantize FIRST, then
      const durBeats = q((e.endFrame - e.startFrame) * frameSec / beatSec);
      if (durBeats <= 0) continue;
      const bar = Math.floor(qb / beatsPerBar + 1e-9) + 1; // ...assign the bar,
      const beat = qb - (bar - 1) * beatsPerBar + 1; // so no "beat 5" in 4/4
      const label = name === "noise" ? "N" + e.midi : pitchName(e.midi);
      (rows[bar] = rows[bar] || []).push(
        (+beat.toFixed(2)) + " " + label + " " + (+durBeats.toFixed(2)) +
        (e.vol != null ? " v" + e.vol : ""));
    }
    for (const bar of Object.keys(rows).map(Number).sort((a, b) => a - b)) {
      L.push("bar " + bar + ": " + rows[bar].join(", "));
    }
  }
  return L.join("\n") + "\n";
}
