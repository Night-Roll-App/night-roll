import { PERF_FLAGS } from "../platform/base.js";
import { chip } from "./chip.js";
import { chipSourceName } from "./chip.js";
import { S } from "../state.js";
import { chipPartSrc } from "./chip.js";
import { chipEarlyRefusal } from "./chip.js";
import { chipPublish } from "./chip.js";
import { tickToSec } from "../midi/parse.js";
import { chipBuffers } from "./chip.js";
import { playSec } from "./transport.js";
import { stop } from "./transport.js";
import { playSecAt } from "./transport.js";
import { chipStart } from "./chip.js";
import { play } from "./transport.js";
import { seamAt } from "./seam.js";
import { chipWorkerAvailable } from "./chip.js";
import { CHIPS } from "./chip.js";
import { chipPreviewPending } from "./chip.js";
import { chipSource } from "./chip.js";
import { chipRenderBudget } from "./chip.js";
import { logDebug } from "../hooks.js";
import { songTitleOf } from "../hooks.js";
import { chipRender } from "./chip.js";
import { chipLoudPending } from "./chip.js";
import { chipBuster } from "./chip.js";
import { chipLogWait } from "./chip.js";
import { loudStreamOpen, loudStreamChunk, loudStreamWhole, loudStreamMeasure, levelsRetarget } from "./levels.js";
import { applyLevels } from "./levels.js";
import { chipKeepPitch } from "./chip-pitch.js";
import { chipKpPlace } from "./chip-pitch.js";
import { chipKpStreamBuffers } from "./chip-pitch.js";
import { chipKpStreamWant } from "./chip-pitch.js";

// -------------------------------------------- chip stream mode (step 3) ---
// 2026-11-29: NES, Game Boy and SNES songs open FILL sessions under Auto (the default) and On — first sound after one
// chunk, the whole render adopted behind it ("fill sessions", below; NIGHT-ROLL.md "Fast start"). What follows is the
// windowed session's history, still true for PS1/PS2.
// docs/streamed-render-plan.md step 3 — a SECOND way to get console audio
// playing, added entirely behind a switch that defaults OFF. With the
// switch off, nothing above this comment runs any differently than before
// this step (chipRender/chipPublish/chipPcmToBuffers/chipStart/
// planChipRender are untouched and chip.stream stays null forever). On, for
// a song whose chip kind streams — today psf/psf2/usf
// (tools/chip-worker.mjs RUNNERS' own R.stream hook) — console audio arrives
// a couple of seconds at a time instead of being rendered (and held) whole
// up front; see the plan doc for why (FFX "Challenge" on PS2, 1.88 GB of
// Float32, killed the iPad's WKWebView). The page never hardcodes which
// kinds qualify (CLAUDE.md: no per-game/per-kind table in a capture engine)
// — it just tries, and the worker's own {stream:{error:"no stream for
// <kind>"}} reply for every other kind is the fallback signal.
//
// Settings → Other's three-way control (next to Debug log) persists
// ff1roll-chipstream: off|auto|on, overridden per-tab by ?chipstream=on|off
// (A/B — PERF_FLAGS, the same hand-rolled location.search reader ?dpr/
// ?scene already use, so this works in the vm test sandbox too, which has
// no real `location`). "auto" (step 5, 2026-10-01): streams a song ONLY
// where the whole-render path would itself downgrade (mono/a lower rate) or
// refuse — see chipAutoShouldStream/chipStreamOpen's own comments, right
// below. The DEFAULT stays "off" either way (Josh hasn't A/B-listened to
// stream mode yet — his weekend list has it) — this only changes what
// "auto" does once someone picks it.
export function chipStreamMode() {
  const u = PERF_FLAGS.get("chipstream");
  if (u === "on" || u === "off" || u === "auto") return u;
  try { const v = localStorage.getItem("ff1roll-chipstream"); if (v === "on" || v === "off" || v === "auto") return v; } catch (err) { /* private mode: the default */ }
  return "auto"; // default (Josh, 2026-10-01; fill sessions 2026-11-29): any failure falls back to the whole render
}
// Step 5 (docs/streamed-render-plan.md): "auto" streams a song ONLY where
// the whole-render path would itself have to downgrade (mono, or a lower
// sample rate) or refuse — i.e. planChipRender's own verdict for THIS song,
// with the honest canStream:true peak estimate (planChipRender's own
// comment), says so. tools/chip-worker.mjs's handleStream computes that
// hypothetical plan (chipEstimateTracksW + planChipRender, the exact numbers
// the whole-render handler itself would use) whenever chipStreamOpen sends a
// `budget`, and returns it as {ready:{…, plan}} — chipStreamOpen(true) reads
// it right after a successful open and decides whether to KEEP the session
// (stream) or throw it away and fall back to chipRender() (whole), so a
// typical small/already-fitting song is untouched even with "auto" on,
// exactly as it was with the switch "off". A kind with no stream hook at
// all (today: everything but psf/psf2/usf) never reaches this decision — the
// worker's own `{stream:{error:"no stream for <kind>"}}` reply (the SAME
// fallback "on" mode already relies on; the page still never hardcodes
// which kinds qualify) sends it straight to the whole path, logged by the
// existing error branch below.
export function chipAutoShouldStream(plan, nativeRate) { return !!plan && !!(plan.refuse || plan.mono || plan.rate !== nativeRate); }
export function chipAutoReason(plan, nativeRate) {
  if (!plan) return "no budget plan from the worker";
  if (plan.refuse) return "whole render would refuse (too big for this device's memory)";
  if (plan.mono || plan.rate !== nativeRate) {
    const bits = [];
    if (plan.rate !== nativeRate) bits.push(Math.round(plan.rate / 1000) + " kHz");
    if (plan.mono) bits.push("mono");
    return "whole render would drop to " + bits.join(" ");
  }
  return "whole render fits as-is";
}
export const CHIP_STREAM_CHUNK_SEC = 2;
// C in seconds of tape time (chunkFrames = this * the render's own sample rate — tools/chip-worker.mjs's own default chunk size)
export const CHIP_STREAM_OVERLAP = 256;
// O, in frames — tools/chip-worker.mjs's own default
export const CHIP_STREAM_HORIZON_VISIBLE = 7;
// seconds of context time chipStreamPump requests/schedules ahead
export const CHIP_STREAM_HORIZON_HIDDEN = 12;
// document.hidden: the OS throttles timers, so a hidden tab asks further ahead (same reasoning as the note scheduler's own 8s hidden lookahead)
export const CHIP_STREAM_PIN_LOOKAHEAD = 2;
// an unmeasured song's ▶ waits at most this long past its first chunk for the rest of the first horizon (chipStreamOpen)
export const CHIP_STREAM_MEASURE_WAIT_MS = 1500;
// seconds of tape past loopSeg.start kept pinned so a wrap never waits

// Pure tape-time mapping for stream-mode scheduling (chipStreamPump, below)
// — the same "tape time = chip.lead + songSec × playRate" chipStart already
// uses for one native-looping AudioBuffer's src.start()/loopStart/loopEnd,
// generalized to a RUN of small per-chunk buffers. fromSec/loopSeg.start/
// loopSeg.end are in the scheduler's own "sec" domain (play()'s playSec(),
// tickToSec — already divided by playRate), NOT native/tape seconds; a
// context-time span therefore equals the SAME span in this "sec" domain
// (the /playRate baked into "sec" and the ×playRate baked into tape time
// cancel — the identity chipStart's single looping source already relies on
// via a constant playbackRate), while tape position itself is `lead +
// sec × playRate`.
// Returns [{when, tapeFrom, tapeTo}, …] — `when` is CONTEXT time, in the
// domain the `playT0` argument is given in (the caller supplies whatever
// anchor is current: a fresh audio.currentTime each pump tick, or a fixed
// playT0 for a one-shot computation/test). Segment 0 runs from `fromSec`
// (so a resume mid-loop plays its own remainder — the existing note
// scheduler's own chase behavior) to loopSeg.end; every segment after
// repeats the WHOLE loop body [loopSeg.start, loopSeg.end) — a hard splice
// at the wrap, no crossfade between passes, same as src.loop today. A
// through-composed song (loopSeg.looped falsy) gets exactly one segment.
// albumEndAbs (seconds after `playT0`, or null) truncates the last segment
// and drops anything past it — same rule play()'s own pump already applies
// to note scheduling. Stops once CHIP_SEG_HORIZON_SEC of context time
// beyond `playT0` is covered: generous margin over the pump's own largest
// lookahead (12s hidden), so one call always returns enough for one pump
// tick even for a pathologically short loop (the FF1 triangle ear test);
// CHIP_SEG_MAX_SEGMENTS is a safety valve against a zero-length loop
// looping this function forever.
export const CHIP_SEG_HORIZON_SEC = 20;
export const CHIP_SEG_MAX_SEGMENTS = 512;
// A seam (loopSeg.spans, seam.js) plays its spans back to back forever: the
// first segment is the remainder of the span `elapsed` seconds after the
// original playT0 sits in, each next one a whole span — the same hard splice at
// every join as a loop wrap, and `when` of segment i+1 is exactly the end of
// segment i, so the A -> B join has no gap.
export function chipSegments(fromSec, loopSeg, playRate, lead, albumEndAbs, playT0, elapsed = 0) {
  const out = [];
  if (loopSeg && loopSeg.spans && playRate > 0) {
    const sp = loopSeg.spans;
    let {idx, pos} = seamAt(sp, elapsed), when = playT0, songFrom = pos;
    while (out.length < CHIP_SEG_MAX_SEGMENTS) {
      const to = sp[idx % sp.length].end, dur = to - songFrom;
      if (dur > 0) out.push({when, tapeFrom: lead + songFrom * playRate, tapeTo: lead + to * playRate});
      when += Math.max(0, dur);
      if (when - playT0 >= CHIP_SEG_HORIZON_SEC) break;
      idx++; songFrom = sp[idx % sp.length].start;
    }
    return out;
  }
  if (!loopSeg || !(loopSeg.end > loopSeg.start) || !(playRate > 0)) return out;
  let when = playT0, songFrom = fromSec;
  while (out.length < CHIP_SEG_MAX_SEGMENTS) {
    const songTo = loopSeg.end;
    if (songTo <= songFrom) break; // at/past the loop end with no wrap to reach from here
    let tapeFrom = lead + songFrom * playRate, tapeTo = lead + songTo * playRate;
    let segDur = songTo - songFrom; // context-time span (see the identity above)
    const absStart = when - playT0;
    if (albumEndAbs !== null) {
      if (absStart >= albumEndAbs - 1e-9) break; // the pass count is spent: nothing past the end
      if (absStart + segDur > albumEndAbs) { segDur = albumEndAbs - absStart; tapeTo = tapeFrom + segDur * playRate; }
    }
    if (segDur <= 0) break;
    out.push({when, tapeFrom, tapeTo});
    when += segDur;
    if (albumEndAbs !== null && when - playT0 >= albumEndAbs - 1e-9) break;
    if (!loopSeg.looped) break; // through-composed: one pass, no wrap (play()'s own rule)
    if (when - playT0 >= CHIP_SEG_HORIZON_SEC) break; // enough for one pump tick's lookahead
    songFrom = loopSeg.start; // every repeat after the first plays the WHOLE loop body
  }
  return out;
}
export function chipStreamIdxForTapeSec(tapeSec) { return Math.max(0, Math.floor(tapeSec / CHIP_STREAM_CHUNK_SEC)); }
// {chunk:{id, gen, idx, frames, tracks}} -> AudioBuffers in chip.stream.cache
// (the same "build the AudioBuffer once, drop the Float32" move
// chipPcmToBuffers makes for the whole-render path). A chunk for a superseded
// song or an old gen (a seek bumped it) is silently dropped — the worker may
// still have one in flight when either happens.
export function chipStreamOnChunk(c) {
  const st = chip.stream;
  if (!st || st.key !== c.id || st.gen !== c.gen) return;
  const buffers = {}; let bytes = 0, unsilenced = false;
  for (const [name, data] of Object.entries(c.tracks)) {
    const stereo = data && data.l ? data : null;
    const len = stereo ? stereo.l.length : (data ? data.length : 0);
    if (!len) continue;
    let buf = null;
    try { buf = (typeof AudioBuffer === "function") ? new AudioBuffer({numberOfChannels: stereo ? 2 : 1, length: len, sampleRate: st.rate})
      : (S.audio && S.audio.createBuffer(stereo ? 2 : 1, len, st.rate)); } catch (err) { buf = S.audio && S.audio.createBuffer(stereo ? 2 : 1, len, st.rate); }
    if (!buf) continue;
    if (stereo) { buf.copyToChannel(stereo.l, 0); buf.copyToChannel(stereo.r, 1); bytes += stereo.l.byteLength + stereo.r.byteLength; }
    else { buf.copyToChannel(data, 0); bytes += data.byteLength; }
    buffers[name] = buf;
    st.heard.add(name); if (st.silent.delete(name)) unsilenced = true; // audible in this chunk: the console plays it from here on (chipStreamOnSilent says why)
  }
  st.cache.set(c.idx, {buffers, bytes, pinned: st.pinnedIdx.has(c.idx)});
  if (st.fill) chipFillFrontier(st, Math.min(c.idx * st.chunkFrames + st.chunkFrames + st.overlap, st.frames)); // the worker serves a chunk only once the fill has passed its end
  if (unsilenced && S.levels) applyLevels({keepGain: true}); // its level too: play() set it from the silent list, so a late-entering track kept the synth's level all song (Josh, Terminal #323-325 — The Birth of God, ~15 dB quiet)
  loudStreamChunk(c.idx, buffers, st.rate); // its level is safe before the chunk is scheduled (audio/levels.js)
  st.bytes = 0; for (const e of st.cache.values()) st.bytes += e.bytes;
  st.peakBytes = Math.max(st.peakBytes, st.bytes);
  const waiters = st.waiters.get(c.idx);
  if (waiters) { st.waiters.delete(c.idx); waiters.forEach(fn => fn()); }
}
// {silent:{id, names}} -> chip.stream.silent, a live Set — chipHas() (and so
// scheduleNote's chip guard) reads it the instant it updates: a track the
// idle sweep found never audible lets the synth voice back in, same as the
// whole-render path dropping a silent track from chip.pcm entirely. The
// sweep only knows the chunks rendered so far — at open, the first window —
// so a track that comes in later (FF7 The Prelude: tracks 1-10 enter at bar
// 17, ~47 s) was reported silent and played on synth for the whole song
// (Josh, Terminal #295-299). A track ever heard in a chunk (st.heard) is
// never silent again, whichever message lands first.
// A fill session knows a track is silent only when the whole song is in (s.final, the worker's {filled}): the first
// window's sweep called FF6 Spinach Rag's voices 1, 2, 5 and 6 silent (they enter in chunk 2, ~4 s) and the synth
// played them until their chunk came — on a fill slower than the music, for good (Josh, iPhone, 2026-11-29)
export function chipStreamOnSilent(s) {
  const st = chip.stream;
  if (!st || st.key !== s.id) return;
  if (st.fill && !s.final) return;
  st.silent = new Set(s.names.filter(n => !st.heard.has(n)));
  if (S.levels) applyLevels({keepGain: true}); // console vs synth level follows the list (chipSoundingTracks); the gain stays play()'s
}
export function chipStreamRequestRange(from, to) {
  const st = chip.stream;
  if (!st || !S.chipWorker) return;
  const need = [];
  for (let i = from; i <= to; i++) if (!st.cache.has(i)) need.push(i);
  if (!need.length) return;
  let i = 0;
  while (i < need.length) { // contiguous runs in one {want} call
    let j = i; while (j + 1 < need.length && need[j + 1] === need[j] + 1) j++;
    S.chipWorker.postMessage({want: {id: st.key, gen: st.gen, from: need[i], to: need[j]}});
    i = j + 1;
  }
}
export function chipStreamWaitFor(idx) {
  const st = chip.stream;
  if (!st) return Promise.resolve();
  if (st.cache.has(idx)) return Promise.resolve();
  return new Promise(resolve => { if (!st.waiters.has(idx)) st.waiters.set(idx, []); st.waiters.get(idx).push(resolve); });
}
// Pins the chunks covering [loopSeg.start, loopSeg.start + lookahead] (and
// requests them if they aren't cached yet) so a loop wrap never has to wait
// on the worker; un-pins everything when there's no loop to wrap to. Cheap
// to call every pump tick — it only touches the pin set, not the network/
// worker traffic, beyond the one request for chunks not yet on hand.
export function chipLoopPinRanges(loopSeg, playRate, lead) { // [[idxFrom, idxTo], …] per span a wrap can land in (pure; the keep-pitch cache pins the same chunks, chip-pitch.js)
  const out = [];
  if (!loopSeg || !loopSeg.looped) return out;
  for (const sp of loopSeg.spans || [loopSeg]) { // a seam wraps into every one of its spans
    const tapeStart = lead + sp.start * playRate;
    const idxFrom = chipStreamIdxForTapeSec(tapeStart);
    const idxTo = chipStreamIdxForTapeSec(loopSeg.spans && sp.end - sp.start <= 40 ? lead + sp.end * playRate : tapeStart + CHIP_STREAM_PIN_LOOKAHEAD * playRate); // a seam is short and is ALL the listener hears: pin whole spans so no join waits on the worker
    out.push([idxFrom, idxTo]);
  }
  return out;
}
export function chipStreamPinLoopStart() {
  const st = chip.stream;
  if (!st) return;
  const idxSet = new Set();
  for (const [idxFrom, idxTo] of chipLoopPinRanges(S.loopSeg, S.playRate, chip.lead)) {
    for (let idx = idxFrom; idx <= idxTo; idx++) idxSet.add(idx);
    chipStreamRequestRange(idxFrom, idxTo);
  }
  st.pinnedIdx = idxSet;
  for (const [idx, entry] of st.cache) entry.pinned = idxSet.has(idx);
}
// Frees cached chunks behind the playhead (never a pinned one) — the
// memory-bounded half of streaming: a long play never holds more than a few
// chunks' worth at once. One chunk of slack behind the current index: its
// overlap tail may still be sounding (the fade-out half of the crossfade).
export function chipStreamEvict(curSec) {
  const st = chip.stream;
  if (!st) return;
  const curIdx = chipStreamIdxForTapeSec(chip.lead + curSec * S.playRate);
  for (const [idx, entry] of st.cache) if (!entry.pinned && idx < curIdx - 1) st.cache.delete(idx);
  for (const idx of st.scheduled.keys()) if (idx < curIdx - 1 && !st.pinnedIdx.has(idx)) st.scheduled.delete(idx); // a played chunk's anchors (chipStreamScheduled)
  st.bytes = 0; for (const e of st.cache.values()) st.bytes += e.bytes;
}
// Keyed by the chunk's ANCHOR — the context time its first sample plays in
// this segment (past for the chunk under the playhead) — not by the clamped
// start: the playhead chunk's start is "now", new every tick, so a start-time
// key rescheduled it each tick and dozens of copies of one chunk played over
// each other (Josh, Terminal #292-294: FF7 on the iPad, the only device whose
// budget streams it). The tolerance absorbs playSec/currentTime jitter; a loop
// wrap's repeat lands a whole loop body later and still schedules.
export const CHIP_STREAM_ANCHOR_TOL = 0.05;
export function chipStreamScheduled(idx, anchor) { const a = chip.stream.scheduled.get(idx); return !!a && a.some(x => Math.abs(x - anchor) < CHIP_STREAM_ANCHOR_TOL); }
// Schedules one AudioBufferSourceNode per track for chunk `idx`'s buffer,
// wired EXACTLY like chipStart's own sources (src -> [chip.pan panner, if
// any] -> trackGain(ti)) so mute/solo/volume/pan and the Mixer meters all
// keep working unchanged. `when`/`offset`/`dur` are already resolved by the
// caller (chipStreamPump) to the exact slice of this chunk's buffer that
// belongs to the current segment — see the comment there for the formula.
// `buffers`/`rate`: the raw chunk at the slider's tape-style rate (default),
// or its keep-pitch stretched copy at 1 (chip-pitch.js).
export function chipStreamScheduleChunk(idx, entry, when, offset, dur, anchor, buffers, rate) {
  const st = chip.stream;
  if (!buffers) buffers = entry.buffers;
  if (rate === undefined) rate = S.playRate;
  for (const [name, buffer] of Object.entries(buffers)) {
    // chipStart's own wiring: a part with no track of its own rides its host (NES dpcm → noise/triangle, chipPartTrack),
    // an explicit instrument choice overrides the chip — a plain name lookup left an old capture's samples silent here
    const src = chipPartSrc(name, buffer, rate);
    if (!src) continue;
    const startAt = Math.max(when, S.audio.currentTime + 0.003);
    if (dur > 0) src.start(startAt, offset, dur); else src.start(startAt, offset);
    src.onended = () => { const i = st.srcs.indexOf(src); if (i >= 0) st.srcs.splice(i, 1); };
    st.srcs.push(src);
  }
  const at = anchor === undefined ? when : anchor, a = st.scheduled.get(idx); if (a) a.push(at); else st.scheduled.set(idx, [at]);
}
// previewNote's register-chip path (nsf/gbs/spc — above, chipPreviewBuffer
// has no per-note renderer for these). Finds the tapped note — tick+pitch
// exact match, not erased, and not `added` (a pencil placement/MIDI-in note
// has nothing rendered where it now sits; `added` is unset only on notes
// the import itself captured — rollnotes.added's own convention) — and
// returns the slice of its track's render that sounds it: {buf, offset,
// dur}, all in BUFFER seconds (start()'s offset/duration are always
// seconds, whatever the buffer's sample rate — no resampling here).
// Native/"tape" position = chip.lead + tickToSec(song, tick) * playRate,
// same identity chipStart's own single looping source relies on (tickToSec
// already divides by playRate; this multiplies it back out). The slice runs
// from the note's own start to its end + a short release tail — up to the
// NEXT note on this track (less CHIP_SLICE_NEXT_GUARD), or +250ms, whichever comes first.
// The guard (Josh #433, FF2 on NR Native: a tap blipped the next note too): a capture's ticks
// are snapped to the beat grid while the render keeps the chip's raw timing, so the next
// note's real onset sits up to ~50 ms BEFORE its tick (FF2's 23 songs measured: 7% of
// boundaries past the 5 ms fade, worst 50 ms). Capped at half the gap: a short note keeps
// half its sound. NR Native's ChipAudition.window is the same rule.
export const CHIP_SLICE_NEXT_GUARD = 0.05;
// Stream mode (chip.stream): only answers from a chunk chipStreamPump has
// ALREADY cached — this never requests one from the worker. "else synth" is
// simpler, and the chunks around the playhead are usually already there.
export function chipNoteSlice(tr, pitch, tick) {
  if (tick == null) return null;
  const n = tr.notes.find(nn => !nn.gone && nn.t === tick && nn.p === pitch && !nn.added);
  if (!n) return null;
  const startTape = chip.lead + tickToSec(S.song, n.t) * S.playRate;
  const noteEndTape = chip.lead + tickToSec(S.song, n.t + n.d) * S.playRate;
  let next = null;
  for (const o of tr.notes) if (!o.gone && o !== n && o.t > n.t && (next === null || o.t < next.t)) next = o;
  const nextTape = next ? chip.lead + tickToSec(S.song, next.t) * S.playRate : Infinity;
  const endTape = Math.min(noteEndTape + 0.25, nextTape - Math.min(CHIP_SLICE_NEXT_GUARD, (nextTape - startTape) / 2));
  if (chip.stream) {
    const idx = chipStreamIdxForTapeSec(startTape);
    const entry = chip.stream.cache.get(idx);
    const buf = entry && entry.buffers[chipSourceName(tr.name)];
    if (!buf) return null; // not cached yet: the synth answers now, same as an unready whole render
    const chunkTapeStart = idx * CHIP_STREAM_CHUNK_SEC;
    const offset = Math.min(Math.max(0, startTape - chunkTapeStart), buf.duration);
    const dur = Math.max(0.02, Math.min(endTape - chunkTapeStart, buf.duration) - offset);
    return {buf, offset, dur};
  }
  const buf = chipBuffers()[chipSourceName(tr.name)];
  if (!buf) return null; // the render isn't done yet, or this track was dropped silent
  const offset = Math.min(startTape, buf.duration);
  const dur = Math.max(0.02, Math.min(endTape, buf.duration) - offset);
  return {buf, offset, dur};
}
// The ~60ms pump (play(), below) calls this FIRST, every tick, while
// chip.stream is this song's live session: requests chunks up to a horizon
// (visible/hidden — the OS throttles timers in a hidden tab, same reasoning
// as the note scheduler's own lookahead), schedules any newly-arrived ones
// that fall inside THIS tick's scheduling window, evicts played chunks, and
// keeps the loop's own start pinned. Safe to call when not playing or
// between songs — every real action below is gated on chip.stream actually
// being this song's live session.
// the last chunk a pump tick asks the worker for: the horizon's reach into this segment (+1 chunk of slack), never the
// whole segment — asking for every chunk to the loop end filled the cache with the song (FF7 Bombing Mission: 74 chunks,
// 490 MB of AudioBuffers within 5 s of Play; the Retro Player's iPhone simulator run, 2026-11-28). Eviction only frees
// what is behind the playhead, so the request is where the bound has to be.
export function chipStreamRequestTo(seg, until, playRate, idxTo) {
  const reach = seg.tapeFrom + Math.max(0, until - seg.when) * playRate;
  return Math.min(idxTo, chipStreamIdxForTapeSec(reach) + 1);
}
export function chipStreamPump(nowCtx) {
  const st = chip.stream;
  if (!S.playing || !st || st.key !== S.songKey) return;
  if (st.fill && !st.filled && !S.recording && chipFillUnderrun(st, nowCtx)) { chipStreamHold(st, nowCtx); return; } // the fill fell behind the music: hold, never play on without the console
  const horizon = (typeof document !== "undefined" && document.hidden) ? CHIP_STREAM_HORIZON_HIDDEN : CHIP_STREAM_HORIZON_VISIBLE;
  const until = nowCtx + horizon;
  const curSec = playSec();
  const t0 = Math.max(nowCtx, S.playT0); // before playT0 (the start lead, a count-in) playSec holds at playOffset: the first segment starts AT playT0, not now
  const albumEndRel = S.albumEndAbs === null ? null : S.albumEndAbs - (t0 - S.playT0);
  const segs = chipSegments(curSec, S.loopSeg, S.playRate, chip.lead, albumEndRel, t0, t0 - S.playT0);
  const kpOn = chipKeepPitch(), kpWanted = [], kpFinals = new Set(); // speed off 100 % with pitch kept: the stretched copies play instead (chip-pitch.js); at 100 % / tape-style every line below runs as before
  let anyLive = false;
  for (const seg of segs) {
    if (seg.when >= until) break;
    const idxFrom = chipStreamIdxForTapeSec(seg.tapeFrom);
    const idxTo = chipStreamIdxForTapeSec(Math.max(seg.tapeFrom, seg.tapeTo - 1e-9));
    chipStreamRequestRange(idxFrom, chipStreamRequestTo(seg, until, S.playRate, idxTo));
    for (let idx = idxFrom; idx <= idxTo; idx++) {
      const entry = st.cache.get(idx);
      if (!entry) continue; // not back from the worker yet — the next tick retries
      const chunkTapeStart = idx * CHIP_STREAM_CHUNK_SEC;
      let anchor = seg.when + (chunkTapeStart - seg.tapeFrom) / S.playRate; // the same every tick (chipStreamScheduled says why)
      let offset = Math.max(0, seg.tapeFrom - chunkTapeStart); // mid-chunk resume (a seek that doesn't land on a chunk boundary)
      let dur = Math.max(0, seg.tapeTo - Math.max(seg.tapeFrom, chunkTapeStart)); // trims the LAST chunk of a segment at the loop wrap / album end: a hard splice, no bleed into the next segment
      if (kpOn) ({anchor, offset, dur} = chipKpPlace(seg, idx, S.playRate, st.rate)); // the stretched chunk's own frame grid: tape ÷ rate
      const when = Math.max(seg.when, anchor);
      if (when >= until) continue; // this tick's window doesn't reach it yet
      if (chipStreamScheduled(idx, anchor)) continue; // already scheduled on an earlier tick
      if (kpOn) {
        kpWanted.push(idx); if (idx === idxTo) kpFinals.add(idx); // segment-final: its tail is trimmed, so it needs no successor raw
        const buffers = chipKpStreamBuffers(idx);
        if (!buffers) continue; // still stretching: nothing recorded for this anchor, the next tick retries
        chipStreamScheduleChunk(idx, entry, when, offset, dur, anchor, buffers, 1);
      } else chipStreamScheduleChunk(idx, entry, when, offset, dur, anchor);
      anyLive = true;
    }
  }
  if (anyLive) st.live = true;
  chipStreamEvict(curSec);
  chipStreamPinLoopStart();
  if (kpOn) chipKpStreamWant(kpWanted, chipStreamPump, chip.lead + curSec * S.playRate, kpFinals);
}
// Replaces chipStart(fromSec) in stream mode: no new render, no `{stream}`
// message — the cache from chipStreamOpen keeps whatever it already has (a
// replay from a different spot can reuse cached chunks; chipStreamPump's own
// eviction keeps memory bounded going forward). Bumping gen cancels any
// `{want}`/`{idle}` still in flight for the position this is leaving.
export function chipStreamStart(fromSec) {
  const st = chip.stream;
  if (!st) return;
  for (const s of st.srcs) { try { s.stop(); } catch (err) { /* already done */ } }
  st.srcs = []; st.scheduled = new Map(); st.live = false;
  st.gen++;
  if (S.chipWorker) S.chipWorker.postMessage({seek: {id: st.key, gen: st.gen, idx: chipStreamIdxForTapeSec(chip.lead + fromSec * S.playRate)}});
  chipStreamPump(S.audio.currentTime);
}

// rate cancels: chunkFrames/rate == CHIP_STREAM_CHUNK_SEC

// {id, kind, files, shared, own, v, bytes, libs, secs, rate} -> a Promise of
// {tracks, seconds, sampleRate, frames, leadSec} (ready) or {error}. Mirrors
// chipRenderInWorker's own lifecycle (one worker at a time in `chipWorker`,
// terminated on a song change, previews answered the same way afterward) —
// the difference is the message shape posted ({stream} instead of the whole
// payload) and that this worker KEEPS running after "ready": {chunk}/
// {silent} replies to later {want}/{idle} calls land on the SAME onmessage,
// installed once, for the rest of this song's stream session.
export function chipStreamOpenWorker(kind, src, secs, rate, forKey, budget, mode) {
  return new Promise(resolve => {
    if (S.chipWorker) { try { S.chipWorker.terminate(); } catch (err) { /* gone */ } S.chipWorker = null; }
    let w, workerUrl;
    const tPost = Date.now();
    try { workerUrl = new URL("tools/chip-worker.mjs" + chipBuster(), S.APP_BASE).href; w = new Worker(workerUrl, {type: "module"}); }
    catch (err) { chipWorkerAvailable.broken = true; console.warn("[chip] no module worker (" + workerUrl + "): " + err.message + " — stream mode unavailable this render"); return resolve({error: String(err && err.message || err)}); }
    S.chipWorker = w;
    const c = CHIPS[kind];
    let settled = false;
    const watch = setInterval(() => { if (S.songKey !== forKey || S.chipWorker !== w) finish({error: "stale render: " + forKey.split("/").pop()}); }, 250); // a song change ends this attempt at once, same as chipRenderInWorker; so does a worker someone else replaced (terminated: it never answers)
    const finish = out => {
      if (settled) return; settled = true;
      clearInterval(watch);
      if (!out || out.error) { if (S.chipWorker === w) S.chipWorker = null; try { w.terminate(); } catch (err) { /* gone */ } }
      else w.__key = forKey; // kept alive afterward for previews, same as a finished whole render
      resolve(out);
    };
    w.onmessage = e => { // installed once; handles the open reply AND every later {chunk}/{silent}/{preview} for this session's whole life
      const m = e.data || {};
      if (m.preview) { const cb = chipPreviewPending.get(m.preview.req); chipPreviewPending.delete(m.preview.req); if (cb) cb(m.preview); return; }
      if (m.ready) { finish({...m.ready, tPost}); return; }
      if (m.stream && m.stream.error) { finish({error: m.stream.error}); return; }
      if (m.chunk) { chipStreamOnChunk(m.chunk); return; }
      if (m.silent) { chipStreamOnSilent(m.silent); return; }
      // a fill session's own messages (tools/chip-worker.mjs, "fill session")
      if (m.progress && typeof m.progress === "object") { chipStreamOnProgress(m.progress); return; }
      if (m.debug && typeof m.debug === "object") { logDebug(m.debug.message); return; }
      if (m.loud) { loudStreamWhole(m.loud); return; }
      if (m.filled) { chipStreamOnFilled(m.filled); return; }
      if (m.done) { chipStreamOnDone(m.done); return; }
    };
    w.onerror = err => finish({error: String(err && err.message || "worker error")});
    const bytes = src.bytes instanceof Uint8Array ? src.bytes.slice() : new Uint8Array(src.bytes).slice(); // a copy: the record keeps its own
    const libs = {}, transfer = [bytes.buffer];
    for (const [name, b] of Object.entries(src.libs || {})) { const c2 = b instanceof Uint8Array ? b.slice() : new Uint8Array(b).slice(); libs[name] = c2; transfer.push(c2.buffer); }
    w.postMessage({stream: {id: forKey, kind, files: c.files, shared: c.shared || [], own: c.own || [], v: chipBuster(), bytes, libs, n: src.n, secs, rate,
      chunkFrames: CHIP_STREAM_CHUNK_SEC * rate, overlap: CHIP_STREAM_OVERLAP, budget, mode, title: songTitleOf(forKey)}}, transfer);
  });
}

// Entry point for chip.renderPromise (replaces a bare chipRender() call):
// stream mode first when the switch is on, the existing whole-render path
// otherwise OR as the fallback from any stream failure — exactly the
// behavior before this step when the switch is off. chipStreamOpen resolves
// once {ready} has arrived AND the first window (the chunks covering the
// play-from position, +1) is cached, so playGate/album-play's wait on
// chip.renderPromise sees the same "worth waiting for" contract either path.
// `auto` (step 5): asks the worker for the hypothetical whole-render plan
// (a `budget` on the {stream} request) and, once {ready} answers, keeps this
// session only when that plan would downgrade or refuse — otherwise it
// terminates the worker it just opened and returns false, same shape as any
// other "fall back to chipRender()" exit (chipRenderAuto, below). Always one
// logDebug line either way, naming the song and the reason.
export async function chipStreamOpen(auto) {
  const forKey = S.songKey;
  const src = await chipSource();
  if (!src) return false;
  const kind = src.chip || "nsf";
  const secs = Math.ceil(src.secs + 1);
  const rate = CHIPS[kind] && CHIPS[kind].renderRate || (S.audio ? S.audio.sampleRate : 44100);
  let fill = chipFillWanted(CHIPS[kind], chipStreamMode());
  // a kind with no stream hook can't stream: asking the worker emulated the whole song only to hear "no stream" back,
  // then the whole render emulated it again — an SNES song's wait on a phone, doubled (2026-11-29)
  if (!CHIPS[kind] || (!CHIPS[kind].stream && !fill)) { logDebug("chip stream: no stream for " + kind + " — the whole render"); return false; }
  // too big for the device to hold whole (a register chip: the whole render would refuse it before emulating): it
  // streams in a window seeked by snapshots instead of falling to synth voices (step 8, chip-worker.mjs seekableStream)
  if (fill && CHIPS[kind].fill === true && chipEarlyRefusal(kind, secs, rate, chipRenderBudget())) {
    fill = false;
    logDebug(songTitleOf(forKey) + ": too long to hold whole on this device — the console voice streams as it plays");
  }
  const budget = auto || fill ? chipRenderBudget() : undefined; // "auto" needs the hypothetical whole-render plan back; a fill renders by it
  chip.progress = 0;
  const w = await chipStreamOpenWorker(kind, src, secs, rate, forKey, budget, fill ? "fill" : "window");
  if (S.songKey !== forKey) return false; // stale: a later song is open now
  if (!w || w.error) { logDebug("chip stream: " + (w && w.error || "no worker") + " — falling back to the whole render"); return false; }
  if (w.fill) logDebug(songTitleOf(forKey) + ": fast start — the console voice fills while it plays (" + w.factor.toFixed(1) + "× real time so far)");
  else if (auto) {
    const willStream = chipAutoShouldStream(w.plan, rate);
    logDebug(songTitleOf(forKey) + ": " + (willStream ? "streaming" : "whole") + " — " + chipAutoReason(w.plan, rate));
    if (!willStream) { // this song wouldn't downgrade/refuse under the whole path: leave it alone, same as "off"
      if (S.chipWorker) { try { S.chipWorker.terminate(); } catch (err) { /* gone */ } S.chipWorker = null; }
      return false;
    }
  }
  chip.stream = {
    key: forKey, gen: 0, rate: w.sampleRate, chunkFrames: CHIP_STREAM_CHUNK_SEC * w.sampleRate, overlap: CHIP_STREAM_OVERLAP,
    tracks: w.tracks, seconds: w.seconds, frames: w.frames, leadSec: w.leadSec,
    silent: new Set(), heard: new Set(), cache: new Map(), pinnedIdx: new Set(), scheduled: new Map(), waiters: new Map(),
    bytes: 0, peakBytes: 0, live: false, srcs: [],
    // a fill session (chipStreamAdopt, below): the worker renders the whole song behind these chunks, then hands it over
    fill: !!w.fill, factor: w.factor || 0, filled: false, adopting: false, adopted: null,
    // how far the worker has rendered (frames / tape seconds) and when, for the head start and the underrun check
    frontierFrames: 0, frontierSec: 0, fillLog: [], cushion: chipFillCushionFor(S.fillDevice), holding: false,
  };
  if (w.fill) chipFillFrontier(chip.stream, Math.min(w.frames, CHIP_STREAM_CHUNK_SEC * w.sampleRate + CHIP_STREAM_OVERLAP)); // {ready} comes once the first chunk's frames are in
  chip.lead = w.leadSec; chip.key = forKey; chip.buffers = null; chip.pcm = null; chip.pan = null; chip.kp = null; // a keep-pitch session (chip-pitch.js) belongs to the render it stretched
  if (w.fill && w.factor < CHIP_FILL_MIN_FACTOR) { // a device too slow to stay ahead of the music: wait for the whole render, as before (one emulation)
    logDebug(songTitleOf(forKey) + ": the fill runs at " + w.factor.toFixed(1) + "× real time — waiting for the whole render");
    const ok = await chipStreamAdoptWait(true);
    if (ok) chipLogWait(forKey, w.tPost, w.timing, "waited for the whole");
    return ok;
  }
  const fromSec = (typeof S.song !== "undefined" && S.song && typeof S.playCursor !== "undefined" && S.playCursor > 0) ? tickToSec(S.song, S.playCursor) : 0;
  const idx0 = chipStreamIdxForTapeSec(chip.lead + fromSec * S.playRate);
  // the song gain's measurement: album.json's, else this device's cache, else the chunks as they arrive (never up)
  // until the whole song is measured. A register chip's fill always stored whole songs, so its old slot counts too.
  chip.kind = kind;
  loudStreamOpen(chip.stream, chipLoudPending(forKey, src), !!w.fill && CHIPS[kind].fill === true);
  // unmeasured (a window session; a fill measures the whole song at adoption): the pump's first horizon is asked for
  // now and waited on, briefly, so play()'s gain reads it (loudStreamSoFar)
  const last = Math.ceil(chip.stream.frames / chip.stream.chunkFrames) - 1;
  const premeasure = !chip.loud && !w.fill;
  const idxN = Math.max(idx0, Math.min(Number.isFinite(last) ? last : Infinity, idx0 + (premeasure ? chipStreamIdxForTapeSec(CHIP_STREAM_HORIZON_VISIBLE) : 1)));
  chipStreamRequestRange(idx0, idxN);
  await chipStreamWaitFor(idx0);
  if (premeasure && chip.stream && chip.stream.key === forKey && idxN > idx0) {
    const more = []; for (let i = idx0 + 1; i <= idxN; i++) more.push(chipStreamWaitFor(i));
    await Promise.race([Promise.all(more), new Promise(r => setTimeout(r, CHIP_STREAM_MEASURE_WAIT_MS))]);
  }
  if (S.songKey !== forKey || !chip.stream || chip.stream.key !== forKey) return chip.key === forKey && !chip.stream && !!chip.buffers; // superseded while waiting (a fill adopted meanwhile is ready too)
  if (S.chipWorker && !w.fill) S.chipWorker.postMessage({idle: {id: forKey}}); // one state-only sweep (not for a fill: its silence is known only at {filled}, chipStreamOnSilent) so an all-silent track re-enables synth promptly, not only after it happens to fall inside a rendered window
  if (!w.fill) loudStreamMeasure(); // after the first window, which it must not hold up (a fill measures at adoption)
  if (w.fill) chipLogWait(forKey, w.tPost, w.timing);
  console.log("[chip] stream ready: " + forKey + " — playing the console's own sound (stream mode)");
  return true;
}

// ---- fill sessions (docs/plans/2026-11-29-stream-all-chips.md) -----------
// A register chip (CHIPS[kind].fill: nsf, gbs, spc) plays from chunks while the worker renders the whole song behind
// them; once it is all in, the page ADOPTS it — the kept buffers arrive as a whole-render reply and chipPublish takes
// them exactly as today, so the chunk path only carries the first seconds. Adoption happens when the song is not
// playing ({filled} while stopped, the next stop(), or an export); while it plays the whole render waits.
// chipFillAllowed: which chipStreamMode values open a fill session at all.
export const CHIP_FILL_MIN_FACTOR = 1.5; // audio seconds per second of work below which chunks would starve: wait for the whole
export const CHIP_ADOPT_LEAD_SEC = 0.25; // a mid-play swap happens this far ahead of now: every source is scheduled before it
// Auto (the default): a fill session, adopted as soon as allowed. On: a fill session that is never adopted (the whole
// song plays from chunks — the A/B and debugging position; an export still adopts). Off: chipRender() only.
export function chipFillAllowed(mode) { return mode === "on" || mode === "auto"; }
// whether to ask the worker for a fill: a register chip (fill: true) under Auto or On; a sequence chip (fill: "clean",
// psf/psf2) under Auto only, and the worker fills it only when its whole plan is clean — otherwise it answers a
// windowed session, as before (step 9)
export function chipFillWanted(c, mode) { return !!c && !!c.fill && chipFillAllowed(mode) && !(c.fill === "clean" && mode !== "auto"); }
export function chipMidPlayAdopt(mode) { return mode === "auto"; }
export function chipStreamAdoptAllowed() {
  const st = chip.stream;
  if (!st || !st.fill) return false;
  if (chipStreamMode() === "on") return false;
  if (!S.playing) return true;
  // while playing: a seam's spans, a keep-pitch session's stretched chunks and a take belong to the chunks; the whole
  // render waits for the next stop (or ▶)
  return chipMidPlayAdopt(chipStreamMode()) && !(S.loopSeg && S.loopSeg.spans) && !chip.kp && !chipKeepPitch() && !S.recording && !S.exporting;
}
// ask the worker for the whole render, if this session may take it now (force: the slow-device / export wait, which
// asks before {filled} — the worker answers when the fill ends)
export function chipStreamAdopt(force) {
  const st = chip.stream;
  if (!st || !st.fill || st.key !== S.songKey) return;
  if (st.adopting || (!st.filled && !force) || (!force && !chipStreamAdoptAllowed())) return;
  st.adopting = true;
  if (S.chipWorker) S.chipWorker.postMessage({adopt: {id: st.key}});
}
// resolves true once this song's fill is adopted (chipPublish ran), false if it never will be (song changed, failed)
export function chipStreamAdoptWait(force) {
  const st = chip.stream;
  if (!st || !st.fill) return Promise.resolve(!!chip.buffers && chip.key === S.songKey);
  if (!st.adopted) {
    let resolve;
    st.adopted = new Promise(r => { resolve = r; });
    // a song change (its worker terminated) or a session replaced never answers: false, so chip.rendering clears
    const watch = setInterval(() => { if (S.songKey !== st.key || chip.stream !== st) settle(chip.key === st.key && !!chip.buffers && S.songKey === st.key); }, 250);
    const settle = ok => { clearInterval(watch); resolve(ok); };
    st.adopted.resolve = settle;
  }
  chipStreamAdopt(force);
  return st.adopted;
}
export function chipStreamOnFilled(f) {
  const st = chip.stream;
  if (!st || st.key !== f.id) return;
  st.filled = true;
  chipFillFrontier(st, st.frames);
  logDebug("console voice: filled " + (f.fillMs / 1000).toFixed(1) + " s (" + Math.round(f.factor) + "× real time) — " + songTitleOf(f.id));
  if (Number.isFinite(f.wholeLeadSec) && Math.abs(f.wholeLeadSec - f.leadSec) > 1e-6) logDebug("console voice: the fast start's lead " + f.leadSec.toFixed(3) + " s differs from the whole capture's " + f.wholeLeadSec.toFixed(3) + " s — " + songTitleOf(f.id));
  chipStreamAdopt();
  if (!st.adopting) loudStreamMeasure(); // held chunks (a seam, keep-pitch, On): its level need not wait for the adoption
}
export function chipStreamOnDone(d) {
  const st = chip.stream;
  if (!st || st.key !== d.id) return;
  if (d.error || !d.pcm) { st.adopting = false; logDebug("console voice: adoption failed (" + (d.error || "no audio") + ") — the chunks keep playing"); return; }
  if (S.playing && chipStreamAdoptAllowed()) { chipStreamSwap(d); return; }
  if (S.playing) { // asked while allowed, the conditions changed before {done} (▶, a seam, a take): the worker serves no chunk after {done}, so the whole render takes over now
    const at = playSec();
    chipStreamPublishFill(d);
    if (S.recording || !Number.isFinite(at)) { logDebug("console voice: adopted mid-take — it rejoins at the next ▶"); return; }
    logDebug("console voice: whole render adopted mid-play: taking over at " + at.toFixed(1) + " s");
    stop(); play(at, {noCountIn: true});
    return;
  }
  chipStreamPublishFill(d);
}
// The seamless mid-play swap: the chunk sources stop at T and the whole render's sources start at T, at the song
// position T falls on (native loop points and the album end as chipStart sets them). Both hold the same samples, so
// the join is a hard splice like a loop wrap. The level goes to the whole song's: down at once, up by gliding.
export function chipStreamSwap(d) {
  const st = chip.stream, old = st.srcs;
  st.srcs = []; // chipPublish stops what is in here at once
  const ok = chipStreamPublishFill(d);
  const T = S.audio.currentTime + CHIP_ADOPT_LEAD_SEC; // after chipPublish built the buffers: nothing below can start late
  for (const s of old) { try { s.stop(T); } catch (err) { /* already done */ } }
  if (!ok) return;
  const at = playSecAt(T);
  chipStart(at, T);
  chip.srcs.push(...old); // a stop() inside the 0.25 s stops them too
  levelsRetarget("the whole song is measured");
  logDebug("console voice: whole render adopted mid-play at " + at.toFixed(1) + " s");
}
export function chipStreamPublishFill(d) {
  const st = chip.stream;
  const ok = chipPublish(st.key, chip.kind, d.pcm, d.sampleRate, d.leadSec, d.pan, d.debug); // drops chip.stream, measures the whole song's level
  if (st.adopted) st.adopted.resolve(ok);
  return ok;
}

// ---- the head start and the hold (Josh, 2026-11-29: "I'd rather have it on the side of being a little bit slow
// rather than playing weird sounding notes") ------------------------------------------------------------------------
// While a fill runs, a console song plays the console or nothing: ▶ waits until the fill is a cushion of audio ahead of
// the play position AND filling comfortably faster than the music; if it then falls behind mid-song the transport
// holds (stop, wait, play on from the same spot) instead of playing on. A hold doubles the cushion for the rest of the
// song, and the device's slowest fill rate sets the next song's starting cushion (S.fillDevice).
export const CHIP_FILL_CUSHION_SEC = 6; // seconds of audio rendered past the play position before ▶ starts
export const CHIP_FILL_CUSHION_MAX_SEC = 24;
export const CHIP_FILL_CUSHION_FACTOR = 2; // the fill rate (× real time, measured over the last 2 s) that counts as comfortable
export const CHIP_FILL_START_FACTOR = 1.5; // after the wait cap: start below the comfortable rate only at this or above; below it, the whole render
export const CHIP_FILL_CUSHION_WAIT_MS = 4000; // how long ▶ waits for the comfortable rate before deciding
export const CHIP_FILL_HOLD_MAX_MS = 25000; // the longest any wait lasts (PLAY_RENDER_WAIT_MS): never strand him
export const CHIP_FILL_RATE_WINDOW_MS = 2000;
export const CHIP_FILL_GUARD_SEC = 0.5; // the underrun check looks this far ahead of the playhead (a pump tick is 60 ms)…
export const CHIP_FILL_GUARD_HIDDEN_SEC = 1.5; // …and further when hidden, where the OS throttles the pump to about a second
export function chipFillCushionFor(dev) {
  let c = CHIP_FILL_CUSHION_SEC;
  const f = dev && dev.worst;
  if (Number.isFinite(f) && f < 3) c = f > 1 ? 2 * CHIP_FILL_CUSHION_SEC / (f - 1) : CHIP_FILL_CUSHION_MAX_SEC; // 3× → 6 s, 2× → 12 s, 1.5× → 24 s
  if (dev && dev.holds) c *= 2;
  return Math.min(CHIP_FILL_CUSHION_MAX_SEC, Math.max(CHIP_FILL_CUSHION_SEC, c));
}
export function chipFillFrontier(st, frames) {
  if (!(frames > st.frontierFrames)) return;
  st.frontierFrames = frames; st.frontierSec = frames / st.rate;
  const now = Date.now();
  st.fillLog.push({t: now, sec: st.frontierSec});
  while (st.fillLog.length > 2 && st.fillLog[1].t < now - 3 * CHIP_FILL_RATE_WINDOW_MS) st.fillLog.shift();
}
// audio seconds rendered per wall second over the last window, up to now (a stalled fill reads as slow); the worker's
// own factor until the page has seen half a second of it
export function chipFillRate(st, now = Date.now()) {
  const log = st.fillLog;
  if (!log.length) return st.factor;
  let s0 = log[0];
  for (const s of log) if (s.t <= now - CHIP_FILL_RATE_WINDOW_MS) s0 = s;
  if (now - s0.t < 500) return st.factor;
  return (st.frontierSec - s0.sec) / ((now - s0.t) / 1000);
}
export function chipStreamOnProgress(p) {
  const st = chip.stream;
  if (!st || st.key !== p.id) return;
  chip.progress = p.p;
  if (!st.fill) return;
  chipFillFrontier(st, Number.isFinite(p.frontier) ? p.frontier : Math.round(p.p * st.frames));
  const now = Date.now();
  if (!st.filled && st.fillLog.length > 1 && now - st.fillLog[0].t >= 1500) S.fillDevice.worst = Math.min(S.fillDevice.worst, chipFillRate(st, now));
}
// the tape second the music is about to reach without the console's chunk for it (null: covered). A chunk the fill
// has passed but that has not arrived yet is on its way, not an underrun.
export function chipFillUnderrun(st, nowCtx) {
  const guard = (typeof document !== "undefined" && document.hidden) ? CHIP_FILL_GUARD_HIDDEN_SEC : CHIP_FILL_GUARD_SEC;
  const t = Math.max(nowCtx, S.playT0);
  for (const dt of [0, guard]) {
    const tape = chip.lead + playSecAt(t + dt) * S.playRate, idx = chipStreamIdxForTapeSec(tape);
    if (!st.cache.has(idx) && Math.min(idx * st.chunkFrames + st.chunkFrames + st.overlap, st.frames) > st.frontierFrames) return tape;
  }
  return null;
}
export function chipStreamHold(st, nowCtx) {
  const at = playSecAt(nowCtx), rate = chipFillRate(st);
  st.cushion = Math.min(CHIP_FILL_CUSHION_MAX_SEC, st.cushion * 2);
  S.fillDevice.holds++;
  S.fillDevice.worst = Math.min(S.fillDevice.worst, rate);
  logDebug("console voice: underrun at " + at.toFixed(1) + " s (fill frontier " + st.frontierSec.toFixed(1) + " s, " + rate.toFixed(1) + "× real time) — holding until it is " + st.cushion + " s ahead — " + songTitleOf(st.key));
  const albumRemain = S.albumEndAbs === null ? null : S.albumEndAbs - Math.max(0, nowCtx - S.playT0); // the album's end stays where it was
  st.holding = true;
  stop({hold: true});
  play(at, {noCountIn: true, keepPos: true, fillHold: true, albumRemain});
}
const fillSleep = ms => new Promise(r => setTimeout(r, ms));
// ▶'s wait on a fill session (playInner): "go" (from the chunks, or whatever voice is in hand now), "whole" (the whole
// render was adopted), "cancel". onWait(fraction) feeds the button's progress line.
export async function chipFillWait(fromSec, cancelled, onWait) {
  const st0 = chip.stream;
  if (!st0 || !st0.fill || st0.filled || st0.key !== S.songKey) return "go";
  const t0 = Date.now(), end = st0.frames / st0.rate;
  let slow = false;
  for (;;) {
    const st = chip.stream;
    if (cancelled()) return "cancel";
    if (st !== st0 || st.filled) break;
    const now = Date.now(), el = now - t0, rate = chipFillRate(st, now) / Math.max(0.01, S.playRate);
    const from = chip.lead + fromSec * S.playRate, need = Math.min(end, from + st.cushion * S.playRate);
    const ahead = st.frontierSec >= need - 1e-6;
    if (ahead && (rate >= CHIP_FILL_CUSHION_FACTOR || need >= end - 1e-6)) break;
    if (el >= CHIP_FILL_CUSHION_WAIT_MS) {
      if (rate < CHIP_FILL_START_FACTOR) { slow = true; break; }
      if (ahead) break;
    }
    if (el >= CHIP_FILL_HOLD_MAX_MS) break;
    if (onWait) onWait(Math.max(0, Math.min(1, (st.frontierSec - from) / Math.max(0.001, need - from))));
    await fillSleep(100);
  }
  if (chip.stream === st0) st0.holding = false;
  if (!slow) return "go";
  logDebug("console voice: the fill runs at " + chipFillRate(st0).toFixed(1) + "× real time — waiting for the whole render — " + songTitleOf(st0.key));
  chipStreamAdoptWait(true);
  while (chip.stream === st0 && Date.now() - t0 < CHIP_FILL_HOLD_MAX_MS) {
    if (cancelled()) return "cancel";
    if (onWait) onWait(Math.max(0, Math.min(1, chip.progress || 0)));
    await fillSleep(100);
  }
  return chip.stream === st0 ? "go" : "whole";
}
export async function chipRenderAuto() { // chip.renderPromise's entry point — see chipStreamOpen's own comment
  const forKey = S.songKey;
  chip.openAt = {key: forKey, t: Date.now()};
  const mode = chipStreamMode();
  if (mode === "on" || mode === "auto") {
    const ok = await chipStreamOpen(mode === "auto");
    if (ok) return true;
    // superseded while the stream opened: chipRender() reads S.songKey, so it rendered the song open NOW — on top of
    // that song's own render, whose worker it terminated, leaving its promise unsettled and chip.rendering stuck: every
    // ▶ after waited the full 25 s, and each Next carried it on to the next song (Josh, iPhone, 2026-11-29, FF6)
    if (S.songKey !== forKey) return false;
  }
  return chipRender();
}
