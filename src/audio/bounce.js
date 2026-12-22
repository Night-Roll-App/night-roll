import { nativeCall } from "../platform/native.js";
import { S } from "../state.js";
import { chip } from "./chip.js";
import { sfWaitForSong } from "./voices.js";
import { gameWaitForSong } from "./voices.js";
import { forEachClip } from "./clips.js";
import { audioEnsureFile } from "./clips.js";
import { audioBufCache } from "./clips.js";
import { audioCacheKey } from "./clips.js";
import { keepPitch } from "./clips.js";
import { stretchEnsureAll } from "./clips.js";
import { stretchCache } from "./clips.js";
import { stretchKey } from "./clips.js";
import { stop } from "./transport.js";
import { tickToSec } from "../midi/parse.js";
import { masterChain } from "./engine.js";
import { bounceTailSec } from "./fx.js";
import { fxOut } from "./fx.js";
import { fxMasterWire } from "./fx.js";
import { applyLevels } from "./levels.js";
import { buildSchedule } from "./transport.js";
import { trackGain } from "./engine.js";
import { chipActive } from "./chip.js";
import { chipStart } from "./chip.js";
import { chipKeepPitch } from "./chip-pitch.js";
import { chipKpPrepareAll } from "./chip-pitch.js";
import { chipKpScheduleAll } from "./chip-pitch.js";
import { chipStreamAdoptWait } from "./chip-stream.js";
import { clipClamp } from "./clips.js";
import { scheduleNote } from "./voices.js";
import { ensureAudio } from "./engine.js";
import { setInfo } from "../hooks.js";
import { resumeAudio } from "./engine.js";
import { play } from "./transport.js";

export function midiBase64(bytes) { // btoa in chunks — big songs overflow the arg limit
  let bin = "";
  for (let i = 0; i < bytes.length; i += 8192) bin += String.fromCharCode(...bytes.subarray(i, i + 8192));
  return btoa(bin);
}
// -------------------------------------------------------- Download audio
// DAW convention (GarageBand, Cubasis, BandLab): bounce OFFLINE — faster
// than real time, straight to a WAV file, handed to the share sheet — not a
// real-time recording of the speaker output. renderSongOffline() drives the
// SAME voice/chip/sampled/game-instrument/clip code live playback uses
// (buildSchedule, scheduleNote, chipStart, drumHit, scheduleClip,
// scheduleGameNote all read `audio`/`master`/`trackGains` as globals — this
// just points those globals at an OfflineAudioContext for one synchronous
// pass instead of the live one) — see NIGHT-ROLL.md "Audio export". Every
// voice kind an OfflineAudioContext can build a node graph for renders this
// way; nothing in the engine is actually tied to the live context (it was
// already built context-agnostic for the no-user-gesture decode path — see
// decodeAudioBytes above). The one real hard case is a browser with no
// OfflineAudioContext at all — that falls back to today's real-time
// MediaRecorder capture (recordRealtimeAudio), never a silent track.
export function wavEncode(numChannels, sampleRate, channelData) { // channelData: [Float32Array, …], one per channel, equal length
  const numFrames = channelData[0] ? channelData[0].length : 0;
  const blockAlign = numChannels * 2, byteRate = sampleRate * blockAlign, dataSize = numFrames * blockAlign;
  const buf = new ArrayBuffer(44 + dataSize), view = new DataView(buf);
  let p = 0;
  const wStr = s => { for (let i = 0; i < s.length; i++) view.setUint8(p++, s.charCodeAt(i)); };
  const wU32 = v => { view.setUint32(p, v, true); p += 4; };
  const wU16 = v => { view.setUint16(p, v, true); p += 2; };
  wStr("RIFF"); wU32(36 + dataSize); wStr("WAVE");
  wStr("fmt "); wU32(16); wU16(1) /* PCM */; wU16(numChannels); wU32(sampleRate); wU32(byteRate); wU16(blockAlign); wU16(16) /* bits/sample */;
  wStr("data"); wU32(dataSize);
  for (let i = 0; i < numFrames; i++) for (let c = 0; c < numChannels; c++) {
    const s = Math.max(-1, Math.min(1, channelData[c][i] || 0));
    view.setInt16(p, s < 0 ? s * 0x8000 : s * 0x7FFF, true); p += 2;
  }
  return new Uint8Array(buf);
}
export function audioBufferToWav(buf) { // AudioBuffer (or the offline render's plain equivalent) -> 16-bit WAV bytes
  const chans = [];
  for (let c = 0; c < buf.numberOfChannels; c++) chans.push(buf.getChannelData(c));
  return wavEncode(buf.numberOfChannels, buf.sampleRate, chans);
}
// hand the export to the iPad's native share sheet (the existing
// @capacitor/share plugin) via the Filesystem plugin's cache directory; a
// browser just downloads the file, same as Download .mid
export async function deliverAudioFile(blob, name) {
  const C = typeof window !== "undefined" && window.Capacitor;
  const native = !!(C && C.isNativePlatform && C.isNativePlatform());
  if (!native) {
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = name;
    a.click();
    URL.revokeObjectURL(a.href);
    return;
  }
  const data = midiBase64(new Uint8Array(await blob.arrayBuffer())); // any bytes — chunked btoa, not MIDI-specific
  const wrote = await nativeCall("Filesystem", "writeFile", {path: name, data, directory: "CACHE", recursive: true});
  if (!wrote || !wrote.uri) throw new Error("couldn't write the export to the app's cache (no Plugins.Filesystem, no nativePromise)");
  await nativeCall("Share", "share", {title: name, files: [wrote.uri]});
  await exportCachePrune([name]); // after the sheet: it opens no later for the tidy-up
}
// ---- the rendered-audio cache (night-roll#25): every file handed to the share sheet stays in the app's Caches, and
// iOS empties Caches only when the device runs short, so each Download audio (a WAV: about 10 MB a minute) used to
// stay for good. The app writes no other loose file at the top of Caches (the shell's own copies live in folders:
// incoming/, dropped/, cloud-out/), so this cache is the loose files there: after each write the oldest go first
// until they fit EXPORT_CACHE_LIMIT; the files of the share being made are never dropped.
export const EXPORT_CACHE_LIMIT = 200 * 1024 * 1024;
export function nativeFsHere() {
  const C = typeof window !== "undefined" && window.Capacitor;
  return !!(C && C.isNativePlatform && C.isNativePlatform() && ((C.Plugins && C.Plugins.Filesystem) || C.nativePromise));
}
export async function exportCacheFiles() { // [{name, size, mtime}] of the exports in Caches; [] off the app or on a failed read
  if (!nativeFsHere()) return [];
  try {
    const r = await nativeCall("Filesystem", "readdir", {path: "", directory: "CACHE"});
    return ((r && r.files) || []).filter(f => f && f.type === "file" && f.name && !f.name.startsWith("."))
      .map(f => ({name: f.name, size: +f.size || 0, mtime: +f.mtime || 0}));
  } catch (err) { return []; }
}
// pure: which files go so the rest fit limit — oldest first, never one named in keep
export function exportCachePlan(files, limit, keep = []) {
  let total = files.reduce((n, f) => n + f.size, 0);
  const out = [];
  for (const f of [...files].sort((a, b) => a.mtime - b.mtime || (a.name < b.name ? -1 : 1))) {
    if (total <= limit) break;
    if (keep.includes(f.name)) continue;
    out.push(f); total -= f.size;
  }
  return out;
}
export async function exportCacheDrop(list) { // → bytes dropped
  let n = 0;
  for (const f of list) {
    try { await nativeCall("Filesystem", "deleteFile", {path: f.name, directory: "CACHE"}); n += f.size; } catch (err) { /* gone already */ }
  }
  return n;
}
export async function exportCachePrune(keep, limit = EXPORT_CACHE_LIMIT) {
  try { return await exportCacheDrop(exportCachePlan(await exportCacheFiles(), limit, keep)); } catch (err) { return 0; }
}
// Several files at once (Export score / tab: pages + MusicXML + tab + MIDI):
// Share.share takes a LIST of uris, so one share sheet carries them all; a
// browser downloads them one after another (a pause between clicks — some
// browsers drop a second download fired in the same tick). files =
// [{name, mime, data: string | Uint8Array | Blob}].
export async function deliverFiles(files) {
  const toBlob = f => f.data instanceof Blob ? f.data : new Blob([typeof f.data === "string" ? new TextEncoder().encode(f.data) : f.data], {type: f.mime || "application/octet-stream"});
  const C = typeof window !== "undefined" && window.Capacitor;
  const native = !!(C && C.isNativePlatform && C.isNativePlatform());
  if (!native) {
    for (let i = 0; i < files.length; i++) {
      const a = document.createElement("a");
      a.href = URL.createObjectURL(toBlob(files[i]));
      a.download = files[i].name;
      a.click();
      URL.revokeObjectURL(a.href);
      if (i + 1 < files.length) await new Promise(r => setTimeout(r, 150));
    }
    return;
  }
  const uris = [];
  for (const f of files) {
    const data = midiBase64(new Uint8Array(await toBlob(f).arrayBuffer()));
    const wrote = await nativeCall("Filesystem", "writeFile", {path: f.name, data, directory: "CACHE", recursive: true});
    if (!wrote || !wrote.uri) throw new Error("couldn't write the export to the app's cache (no Plugins.Filesystem, no nativePromise)");
    uris.push(wrote.uri);
  }
  await nativeCall("Share", "share", {title: files.length === 1 ? files[0].name : files.length + " files", files: uris});
  await exportCachePrune(files.map(f => f.name));
}

// mirrors play()'s preflight (sfWaitForSong/gameWaitForSong, the chip
// resolve/render wait) plus audio-clip decode and time-stretch, which play()
// leaves to catch up on a later loop pass — an offline bounce gets ONE pass,
// so a clip not ready in time would otherwise render silent (scheduleClip:
// "still stretching: silent this pass, it joins the next" — there is no next)
export async function offlineWaitForAssets(capMs) {
  if (!S.song) return;
  if (chip.resolving && chip.resolving.key === S.songKey && chip.rendering !== S.songKey)
    await Promise.race([chip.resolving.p.catch(() => {}), new Promise(r => setTimeout(r, capMs))]);
  if (chip.rendering === S.songKey && chip.renderPromise)
    await Promise.race([chip.renderPromise.catch(() => {}), new Promise(r => setTimeout(r, capMs))]);
  if (chip.stream && chip.stream.fill && chip.stream.key === S.songKey) { // a fill session: the whole render first (the chunk path has no offline support) — no cap, the progress line says how far
    const tick = setInterval(() => setInfo("preparing the download: the console voice " + Math.round((chip.progress || 0) * 100) + "%"), 250);
    try { await chipStreamAdoptWait(true); } finally { clearInterval(tick); setInfo(""); }
  }
  await Promise.all([sfWaitForSong(capMs), gameWaitForSong(capMs)]);
  const files = new Set();
  forEachClip(c => files.add(c.file));
  if (files.size) {
    for (const f of files) audioEnsureFile(f); // kicks off decode for anything not already cached
    const t0 = Date.now();
    while (Date.now() - t0 < capMs && [...files].some(f => { const e = audioBufCache.get(audioCacheKey(f)); return !e || e.status === "decoding"; }))
      await new Promise(r => setTimeout(r, 50));
    if (S.playRate !== 1 && keepPitch()) {
      stretchEnsureAll();
      const t1 = Date.now();
      while (Date.now() - t1 < capMs && [...files].some(f => { const e = stretchCache.get(stretchKey(f, S.playRate)); return !e || e.status !== "ready"; }))
        await new Promise(r => setTimeout(r, 50));
    }
  }
  if (chipActive() && !chip.stream && chipKeepPitch()) { // every stretched chunk of the one pass, before the synchronous sweep below (chip-pitch.js) — no cap: the download waits for the stretch; a song too big to hold stretched is bounced tape-style, and the status line says which
    const pct = Math.round(S.playRate * 100) + "%";
    const ok = await chipKpPrepareAll(tickToSec(S.song, S.songEndTick), frac => setInfo("preparing the download at " + pct + " (pitch kept)… " + Math.round(frac * 100) + "%"));
    setInfo(ok ? "" : "the download at " + pct + " is tape-style (slower = lower): this song is too big to hold time-stretched — play it in the app for pitch kept");
  }
}
// {ok:true, buffer} | {ok:false, why} — why is shown to Josh when the
// real-time fallback also can't help (see the click handler)
// only: a track index renders that track by itself, the stem the Stems export (#60) loops over. It goes through the
// same chain as the mix, so a stem carries its track's EQ, its own reverb send and tail, the song's reverb size and
// the master limiter when it is on (story #62 AC3: every exported file keeps the peak rule; with the limiter on, the
// stems do not sum to the mix). Solo does it: mute and solo reach the track's gain, its send and its CC91 send; the
// track's own mute is ignored. Every stem is the mix's length (the reverb tail pad counts any track's send). On a
// console capture the dpcm part plays on its host track (CHIP_PART_HOST), so it lands in that track's stem.
export async function renderSongOffline({only} = {}) {
  if (!S.song) return {ok: false, why: "no song open"};
  if (only !== undefined && !(Number.isInteger(only) && only >= 0 && only < S.song.tracks.length)) return {ok: false, why: "no track " + only + " to render"};
  const OAC = typeof window !== "undefined" && (window.OfflineAudioContext || window.webkitOfflineAudioContext);
  if (!OAC) return {ok: false, why: "this browser has no OfflineAudioContext"};
  stop(); // export always starts from a clean stop — no live scheduler contends for the globals below
  await offlineWaitForAssets(8000);
  const durSec = tickToSec(S.song, S.songEndTick) / S.playRate + bounceTailSec(); // 1 s: the same tail pad the real-time capture always used, so a release isn't chopped; longer when a track sends to the reverb (#62)
  if (!(durSec > 0)) return {ok: false, why: "song has no notes to render"};
  const rate = (S.audio && S.audio.sampleRate) || 44100;
  let oac;
  try { oac = new OAC(2, Math.max(1, Math.ceil(durSec * rate)), rate); }
  catch (err) { return {ok: false, why: "couldn't create an offline context (" + (err && err.message || err) + ")"}; }
  // Point the live engine's globals at the offline context for one
  // synchronous scheduling pass, the way ensureAudio()/rebuildAudio() point
  // them at a fresh live context — periodic waves (pulse25/pulse12/organWave)
  // are tied to the context that made them (the same reason those get reset
  // on every context rebuild), gain/panner nodes belong to one graph, and
  // chip.buffers is cached per context (chipBuffers). Nothing here is
  // awaited until startRendering(), so nothing else can see the swap.
  const saved = {audio: S.audio, master: S.master, limiter: S.limiter, trackGains: S.trackGains, trackPanners: S.trackPanners, pulse25: S.pulse25, pulse12: S.pulse12, nesTri: S.nesTri, organWave: S.organWave, trackState: S.trackState,
                 chipBuffers: chip.buffers, chipBuffersCtx: chip.buffersCtx,
                 playing: S.playing, playT0: S.playT0, playOffset: S.playOffset, loopPass: S.loopPass, loopSeg: S.loopSeg, albumEndAbs: S.albumEndAbs};
  S.audio = oac;
  ({master: S.master, limiter: S.limiter} = masterChain(oac)); // the same gain stages as playback, so the file sounds like the app
  S.trackGains = []; S.trackPanners = [];
  S.pulse25 = null; S.pulse12 = null; S.nesTri = null; S.organWave = null;
  // chip.buffers/buffersCtx are deliberately left as they are: chipBuffers()
  // already rebuilds against whichever context `audio` names when the two
  // disagree (that's how a live context REBUILD picks up a stale chip cache
  // today), and a chip.buffers made from AudioBuffer directly (chipPcmToBuffers,
  // the common case) has buffersCtx === null — "good in any context" — so
  // nulling it here would have thrown away the only copy of the console audio
  // once its Float32 source (chip.pcm) is already freed.
  S.playing = true; S.playT0 = 0; S.playOffset = 0; S.loopPass = 0; S.albumEndAbs = null;
  if (only !== undefined) S.trackState = S.song.tracks.map((_, ti) => ({...(saved.trackState[ti] || {}), muted: false, solo: ti === only})); // a copy: the song's own mute/solo is put back below
  // the whole song, once, no loop: "Download audio" has always been
  // documented as loop-off regardless of an armed ruler cycle (docs/HELP.md
  // "Download audio" says nothing about cycling), so this ignores rangeSel
  // deliberately rather than reading play()'s `cycling` branch
  S.loopSeg = {start: 0, end: tickToSec(S.song, S.songEndTick), looped: false};
  let renderedBuffer = null, renderErr = null;
  try {
    buildSchedule();
    applyLevels(); // the song gain, as play() sets it (then updateTrackGains)
    S.song.tracks.forEach((_, ti) => trackGain(ti));
    if (chipActive() && !(!chip.stream && chipKeepPitch() && chipKpScheduleAll(S.loopSeg.end))) chipStart(0); // keep-pitch: the chunks offlineWaitForAssets prepared, placed on the offline context; a pass not fully prepared bounces whole, tape-style
    for (const e of S.schedEvents) {
      if (e.sec >= S.loopSeg.end) continue;
      if (only !== undefined && e.ti !== only) continue; // a stem: the other tracks would sit at gain 0, so they are not built at all
      const dur = e.n._clip ? clipClamp(e.dur, S.loopSeg.end - e.sec) : e.dur;
      if (dur > 0) scheduleNote(e.ti, e.n, e.sec, dur);
    }
  } catch (err) { renderErr = err; }
  // put the live globals back BEFORE the (seconds-long) render: the nodes are
  // already wired into the offline graph, and a note preview, a ▶ tap or the
  // playhead during the render must see the live context, not this one
  ({audio: S.audio, master: S.master, limiter: S.limiter, trackGains: S.trackGains, trackPanners: S.trackPanners, pulse25: S.pulse25, pulse12: S.pulse12, nesTri: S.nesTri, organWave: S.organWave,
    playing: S.playing, playT0: S.playT0, playOffset: S.playOffset, loopPass: S.loopPass, loopSeg: S.loopSeg, albumEndAbs: S.albumEndAbs, trackState: S.trackState} = saved);
  chip.buffers = saved.chipBuffers; chip.buffersCtx = saved.chipBuffersCtx;
  if (!renderErr) { try { renderedBuffer = await oac.startRendering(); } catch (err) { renderErr = err; } }
  if (renderErr) return {ok: false, why: "the offline render failed (" + (renderErr && renderErr.message || renderErr) + ")"};
  return {ok: true, buffer: renderedBuffer};
}

// today's path — kept as the fallback for a browser with no
// OfflineAudioContext, or an offline render that failed: m4a on Safari, webm
// on Chrome, both shareable everywhere. True MP3 would need a bundled
// encoder; the recorder route is dependency-free. Resolves null (after
// saying why) if this browser can record neither way.
export function recordRealtimeAudio() {
  return new Promise(resolve => {
    ensureAudio();
    const dest = S.audio.createMediaStreamDestination();
    fxMasterWire();
    const tap = fxOut(); // the Mixer's limiter stage when it is on (#62), else the master as before
    tap.connect(dest);
    const mime = ["audio/mp4", "audio/webm;codecs=opus", "audio/webm"].find(m => window.MediaRecorder && MediaRecorder.isTypeSupported(m));
    if (!mime) { setInfo("this browser can't record audio — use Download .mid instead"); resolve(null); return; }
    const rec = new MediaRecorder(dest.stream, {mimeType: mime, audioBitsPerSecond: 192000});
    const chunks = [];
    rec.ondataavailable = e => { if (e.data.size) chunks.push(e.data); };
    const ext = mime.startsWith("audio/mp4") ? "m4a" : "webm";
    const name = (S.songKey ? S.songKey.split("/").pop().replace(/\.mid$/, "") : "song") + "." + ext;
    rec.onstop = () => { tap.disconnect(dest); resolve({blob: new Blob(chunks, {type: mime}), name, mime}); };
    stop();
    resumeAudio().then(() => {
      rec.start();
      setInfo("recording " + name + " — plays the song through once, hands off the transport");
      const lenSec = tickToSec(S.song, S.songEndTick) / S.playRate + bounceTailSec();
      play(0, {noCountIn: true}).then(() => { // a count-in bar recorded as silence (Josh's re-imported export, 2026-09-16)
        setTimeout(() => { if (!S.exporting) return; stop(); rec.stop(); }, Math.min(600, lenSec) * 1000);
      });
    });
  });
}
