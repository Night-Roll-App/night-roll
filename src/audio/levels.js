// src/audio/levels.js — the song gain at playback (docs/plans/2026-10-07-console-loudness.md §4A).
// The console voice of a captured song plays at one gain that lands it at
// LOUD_TARGET; the synth on the same song gets that gain plus the console's
// synth match, so "Hear the MIDI" switches at equal loudness. The measurement
// comes from album.json (nsf.tracks[base].loud, tools/measure-loudness.mjs),
// else from this device's cache (by the rip's hash), else from the render
// itself the first time it is heard. engine.js reads S.levels per track.
import { S } from "../state.js";
import { chip } from "./chip.js";
import { chipActive } from "./chip.js";
import { chipPartTrack, chipStrange } from "./chip.js";
import { updateTrackGains } from "./engine.js";
import { logDebug } from "../hooks.js";
import { songGainDb } from "./loudness.js";
import { synthMatchDb } from "./loudness.js";
import { dbToLin } from "./loudness.js";
import { SYNTH_LEVEL } from "./loudness.js";
import { measureLoudness, loudMeter, loudestPart } from "./loudness.js";
import { loudMix } from "./loudness.js";
import { volumeEvent } from "./volume-log.js";
import { LOUD_VERSION } from "./loudness.js";
import { songLS } from "../platform/songstore.js";

// Only a measurement of the WHOLE song is ever stored, in a slot of its own ("w"). The slots before 2026-12-28 may hold
// the first 20 s of a song too big to hold (PS1, PS2, N64 on a phone): a quiet opening then lifted the whole song by up to
// 13 dB at the next play (to-do #3674). loudCacheGet reads such an old slot only where the caller knows it was whole.
export function loudCacheSlot(key) { return "ff1roll-loud:" + LOUD_VERSION + "w:" + key; } // a new measurement version never reads an old one
export function loudCacheSlotOld(key) { return "ff1roll-loud:1:" + key; }
const BLIND_LIFT_DB = 8; // the Retro Player's blind test plays from the music's first full bars, not a quiet intro: a quiet tune may come up this far on what is in hand, so ten tunes in a row sound even (player/blind.js)
// ---- the rules of the level (to-do #3674)
// 1. A part of a song never raises it: until the whole song is measured the gain is at most 0 dB (loudStreamSoFar).
// 2. While a song sounds its gain never goes up at once: it glides (levelsTick), LEVEL_RISE_DB_SEC a second. A pause, a
//    seek or a hold is the same song: it goes on from the level it had. It may come down at once (LEVEL_DROP_SEC, no click).
// 3. No sound comes out louder than LOUD_GUARD whatever a stored level says: every chunk or render is peeked at before it
//    plays, and a stored level that would break this is dropped and measured again.
export const LEVEL_RISE_DB_SEC = 0.5, LEVEL_DROP_SEC = 0.3;
export const LOUD_GUARD = -6; // LUFS over 400 ms

// what the song now open should play at: linear gains and the same in dB (gainDb null: nothing measured, unity)
export function songLevels() {
  const st = chip.stream && chip.stream.key === S.songKey ? chip.stream : null;
  let loud = chip.key === S.songKey ? chip.loud : null, cap = Infinity;
  if (!loud || !Number.isFinite(loud.lufs)) { loud = loudStreamSoFar(); cap = S.blind.quiet ? BLIND_LIFT_DB : 0; }
  if (st && Number.isFinite(st.loudest) && !(loud && loud.src === "measured")) cap = Math.min(cap, LOUD_GUARD - st.loudest);
  if (!loud || !Number.isFinite(loud.lufs)) {
    if (cap < 0) return levelsAt(cap, 0, "guard");
    return {console: 1, synth: SYNTH_LEVEL, chipTracks: new Set(), gainDb: null, targetDb: null, matchDb: 0, src: "not measured"};
  }
  return levelsAt(Math.min(cap, songGainDb(loud)), synthMatchDb(chip.kind, loud), loud.src);
}
function levelsAt(db, matchDb, src) { return {console: dbToLin(db), synth: dbToLin(db + matchDb), chipTracks: new Set(), gainDb: db, targetDb: db, matchDb, src}; }
// the tracks the console voice is sounding on right now — chipStart's own rule:
// a rendered channel's track (or its host, CHIP_PART_HOST), voice left on auto
export function chipSoundingTracks() {
  const out = new Set();
  if (!chipActive()) return out;
  const names = chip.stream ? chip.stream.tracks.filter(n => !chip.stream.silent.has(n)) : Object.keys(chip.buffers || chip.pcm || {});
  for (const name of names) {
    const ti = chipPartTrack(name); // stream mode too: dpcm's chunks play on its host (chipStreamScheduleChunk)
    if (ti < 0) continue;
    const vv = S.song.tracks[ti].voice;
    if (vv && vv !== "auto") continue;
    out.add(ti);
  }
  return out;
}
// set S.levels for the song and push it into every live track level node;
// play() and the offline bounce call this before scheduling anything.
// keepGain: a mid-play call (a stream's silent list changed) moves tracks between the console and synth levels
// but keeps the gains as they are. Re-reading the measurement there stepped every console track up 4–5 dB mid-song
// (Josh #1416-#1418, FF7 Highwind).
// resume: play()'s call. The song that sounded last goes on from the level it had (rule 2), from wherever it starts.
export function applyLevels({keepGain = false, resume = false} = {}) {
  let L;
  if (keepGain && S.levels) L = {...S.levels};
  else {
    L = songLevels();
    const h = S.levelHeard;
    if (resume && h && h.key === S.songKey && L.gainDb !== null && h.db < L.gainDb) L = {...levelsAt(h.db, L.matchDb, L.src), targetDb: L.targetDb};
    L.key = S.songKey;
    L.at = S.audio ? S.audio.currentTime : 0;
    if (resume) {
      S.levelHeard = L.gainDb === null ? null : {key: S.songKey, db: L.gainDb};
      volumeEvent("play " + songName() + " level " + dbText(L.gainDb) + (L.targetDb > L.gainDb ? " rising to " + dbText(L.targetDb) : "") + " (" + L.src + loudText() + ")" + partsText());
    }
  }
  L.chipTracks = S.song ? chipSoundingTracks() : new Set();
  S.levels = L;
  updateTrackGains();
  return L;
}
const dbText = db => db === null || db === undefined ? "unity" : (db >= 0 ? "+" : "") + db.toFixed(1) + " dB";
const songName = () => String(S.songKey || "").split("/").slice(-2).join("/").replace(/\.mid$/, "");
const loudText = () => chip.key === S.songKey && chip.loud ? ", song " + chip.loud.lufs + " LUFS peak " + chip.loud.peak : "";
// the console sound's parts and how many have a track of their own: "old notes" is a song read by an older reader, played
// whole all the same (chip.js chipStrange). It says from the record alone whether the right song sounded (#3827)
function partsText() {
  if (!chipActive() || !S.song) return "";
  const names = chip.stream ? chip.stream.tracks : Object.keys(chip.buffers || chip.pcm || {}), own = new Set(S.song.tracks.map(t => t.name || ""));
  return ", " + names.filter(n => own.has(n)).length + " of " + names.length + " parts on their tracks" + (chipStrange() ? " (old notes)" : "");
}
// what is known about the song changed while it plays (a louder chunk is on its way, the whole song is measured):
// down now, up by gliding
export function levelsRetarget(why) {
  const L = S.levels;
  if (!S.playing || !L || L.key !== S.songKey) return;
  const n = songLevels(), from = L.gainDb === null ? 0 : L.gainDb;
  if (n.targetDb === null || (L.gainDb !== null && Math.abs(n.targetDb - L.targetDb) < (chip.loud ? 0.05 : 0.5) && Math.abs(n.matchDb - L.matchDb) < 0.05)) return;
  const down = n.targetDb <= from;
  volumeEvent("level " + dbText(from) + " -> " + dbText(n.targetDb) + (down ? " at once" : " rising slowly") + ": " + why + loudText());
  levelsSet({...levelsAt(down ? n.targetDb : from, n.matchDb, n.src), targetDb: n.targetDb}, LEVEL_DROP_SEC);
}
function levelsSet(n, ramp) {
  const old = S.levels;
  S.levels = {...n, chipTracks: old.chipTracks, key: old.key, at: S.audio.currentTime};
  S.levelHeard = {key: old.key, db: n.gainDb};
  updateTrackGains(ramp);
}
// the glide, from play()'s pump; a pump the system held up for long never makes it a step
const LEVEL_TICK_SEC = 0.25, LEVEL_TICK_MAX_SEC = 1.5;
export function levelsTick() {
  const L = S.levels;
  if (!S.playing || !L || L.gainDb === null || !(L.targetDb > L.gainDb) || L.key !== S.songKey) return;
  const dt = S.audio.currentTime - L.at;
  if (dt < LEVEL_TICK_SEC) return;
  const db = Math.min(L.targetDb, L.gainDb + LEVEL_RISE_DB_SEC * Math.min(dt, LEVEL_TICK_MAX_SEC));
  levelsSet({...levelsAt(db, L.matchDb, L.src), targetDb: L.targetDb}, LEVEL_TICK_SEC);
  if (db === L.targetDb) volumeEvent("level " + dbText(db) + " reached");
}

// device cache for a song album.json has no measurement for yet (an import,
// a draft, an album measured before its next --apply)
export function loudCacheGet(key, oldToo) { // oldToo: the slot from before 2026-12-28 as well (see loudCacheSlot)
  if (!key) return null;
  const read = slot => { try { const v = JSON.parse(songLS.getItem(slot) || "null"); return v && Number.isFinite(v.lufs) ? v : null; } catch (err) { return null; } };
  return read(loudCacheSlot(key)) || (oldToo ? read(loudCacheSlotOld(key)) : null);
}
export function loudCachePut(key, loud) { // a whole song's measurement only
  if (!key || !loud || !Number.isFinite(loud.lufs)) return;
  try { songLS.setItem(loudCacheSlot(key), JSON.stringify({lufs: loud.lufs, peak: loud.peak})); if (songLS.getItem(loudCacheSlotOld(key)) !== null) songLS.removeItem(loudCacheSlotOld(key)); } catch (err) { /* full or private mode: measured again next time */ }
}
// the measurement for a render that just came in (chipPublish): the album's
// stored one, else this device's cache, else measured from the render's own
// PCM before it becomes AudioBuffers. A stored one that would play this render
// past LOUD_GUARD is wrong (rule 3): measured again.
export function loudForRender(pending, pcm, sampleRate, leadSec) {
  const cached = pending && loudCacheGet(pending.cacheKey);
  const stored = pending && pending.loud && Number.isFinite(pending.loud.lufs) && pending.loud.v === LOUD_VERSION ? {...pending.loud, src: "album"} : cached ? {...cached, src: "cache"} : null;
  if (!pcm || !Object.keys(pcm).length) return stored;
  if (stored) {
    const out = loudestPart(pcm, sampleRate) + songGainDb(stored);
    if (!(out > LOUD_GUARD)) return stored;
    levelWrong(stored, out);
  }
  const t0 = Date.now();
  const {L, R} = loudMix(pcm, sampleRate, {lead: leadSec || 0});
  const loud = measureLoudness(L, R, sampleRate);
  if (!Number.isFinite(loud.lufs)) return null;
  if (pending) loudCachePut(pending.cacheKey, loud);
  logDebug("console loudness measured on this device: " + loud.lufs + " LUFS, peak " + loud.peak + " dBFS (" + (Date.now() - t0) + " ms)");
  return {...loud, src: "measured"};
}
function levelWrong(stored, out) {
  const msg = "stored level is wrong (" + stored.src + ": " + stored.lufs + " LUFS, its loudest part would play at " + out.toFixed(1) + " LUFS): measuring again";
  logDebug(msg + " — " + songName());
  volumeEvent(msg);
}
// ---- stream mode: a song that is never whole on the page. chipStreamOpen calls loudStreamOpen, every chunk that arrives
// loudStreamChunk (before it is scheduled), the worker's whole-song measurement loudStreamWhole.
export function loudStreamOpen(st, pend, oldToo) {
  const cached = loudCacheGet(pend.cacheKey, oldToo);
  chip.loud = pend.loud && pend.loud.v === LOUD_VERSION ? {...pend.loud, src: "album"} : cached ? {...cached, src: "cache"} : null;
  st.cacheKey = pend.cacheKey;
  st.loudest = -Infinity;
  st.loudSoFar = chip.loud ? null : {meter: loudMeter(st.rate), seen: new Set()};
}
export function loudStreamMeasure() { // ask the worker for the whole song's
  const st = chip.stream;
  if (st && !chip.loud && S.chipWorker) S.chipWorker.postMessage({measure: {id: st.key}});
}
export function loudStreamChunk(idx, buffers, rate) {
  const st = chip.stream;
  if (!st) return;
  const tracks = {};
  for (const [name, b] of Object.entries(buffers)) tracks[name] = b.numberOfChannels === 2 ? {l: b.getChannelData(0), r: b.getChannelData(1)} : b.getChannelData(0);
  const loudest = loudestPart(tracks, rate), louder = loudest > st.loudest;
  if (louder) st.loudest = loudest;
  if (chip.loud && chip.loud.src !== "measured" && loudest + songGainDb(chip.loud) > LOUD_GUARD) { // rule 3
    levelWrong(chip.loud, loudest + songGainDb(chip.loud));
    chip.loud = null;
    st.loudSoFar = {meter: loudMeter(rate), seen: new Set()};
    loudStreamMeasure();
  }
  if (!chip.loud && st.loudSoFar && !st.loudSoFar.seen.has(idx)) {
    st.loudSoFar.seen.add(idx);
    const {L, R} = loudMix(tracks, rate, {secs: st.chunkFrames / rate}); // without the overlap the next chunk holds again
    st.loudSoFar.meter.push(L, R);
  }
  if (louder || !chip.loud) levelsRetarget("a louder part is coming");
}
export function loudStreamWhole(m) {
  const st = chip.stream;
  if (!st || st.key !== m.id || !Number.isFinite(m.lufs)) return;
  chip.loud = {lufs: m.lufs, peak: m.peak, src: "measured"};
  st.loudSoFar = null;
  loudCachePut(st.cacheKey, chip.loud);
  logDebug("console loudness measured on this device: " + m.lufs + " LUFS, peak " + m.peak + " dBFS (the whole song, " + m.ms + " ms in the worker)");
  levelsRetarget("the whole song is measured");
}
// the stream as far as it has arrived (chipStreamOpen waits for ≈ the pump's horizon of it), for the gain before the
// whole song is measured. Without it a first listen played at 0 dB: GoldenEye's level themes (−9 LUFS, peaks +4…+7 dBFS)
// came in 6–9 dB above every measured song and clipped (Josh #1435, iPhone).
export function loudStreamSoFar() {
  const st = chip.stream, acc = st && st.key === S.songKey ? st.loudSoFar : null;
  if (!acc || !acc.seen.size) return null;
  const loud = acc.meter.result();
  return Number.isFinite(loud.lufs) ? {...loud, src: "first " + Math.round(acc.meter.secs()) + " s"} : null;
}
