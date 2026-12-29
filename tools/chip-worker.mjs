// tools/chip-worker.mjs — the console render OFF the main thread (2026-09-27).
// A song's chip audio (NES / Game Boy / SNES) used to be emulated and
// rendered on the page's thread in 35 ms slices: the first Play after
// opening a song stuttered, the Fall view starved the scheduler, and on the
// iPad a long render could take the audio session down with it. This
// module worker does the same work with the same modules (imported relative
// to tools/, with the page's ?v buster) and posts back Float32 PCM per
// voice as transferables. The page keeps the old inline path as a fallback
// for browsers without module workers.
//
//   postMessage({id, kind, files, shared, own, v, bytes, libs?, n, secs, rate, budget, title})
//     libs: {name: bytes} for a set's shared library (PS1); budget: the memory
//     budget in bytes (chipRenderBudget, index.html — the page knows EDITION,
//     the worker doesn't); title: the song name, for the one-line debug note
//   ← {id, progress}            0..1 while emulating (0–0.3) and rendering (0.3–1)
//   ← {id, debug: "message"}    the budget plan changed the render (rate/mono) — logDebug it on the page
//   ← {id, done: {pcm: {name: Float32Array}, sampleRate, leadSec, pan: {name: -1..1},
//                 debug: {peakBytes, keptBytes, tracks, groups}}}  tally: peakBytes = the
//     most this render held at once (R.render's whole return, since nothing
//     streams yet, + any downmix copies made while their stereo originals
//     were still held); keptBytes = what's actually in `pcm` above; tracks =
//     chipEstimateTracksW's estimate (used for the budget plan); groups =
//     the render's real group count (tools/chip-bench.mjs, NIGHT-ROLL.md)
//   ← {id, error: "message"}
// Stopping a render = terminate() from the page; nothing to unwind here.
//
// Memory budget (2026-09-30; FFX "Challenge" reproduced on the iPad — PS2's
// own driver, 30 tracks, 163 s, stereo 48 kHz = 1.88 GB of Float32, killed
// the WKWebView content process). planChipRender/chipEstimateTracks/
// chipStaticPan/chipDownmixStatic mirror index.html's copy exactly (a worker
// can't import from the page's inline script) — keep the two in step.
//
// Streamed protocol (docs/streamed-render-plan.md step 2, 2026-09-30) — a
// SECOND, separate message shape beside the whole-render one above; a song
// still renders whole unless the page opts into this path. Only psf/psf2
// (tools/psx/spu-render.mjs's createSpuStream) implement the per-kind
// `R.stream` hook today; every other kind replies the fallback error below
// so the page can fall back to the whole-render path.
//   postMessage({stream: {id, kind, files, shared, own, v, bytes, libs?,
//                         secs, rate, chunkFrames, overlap, budget}})
//     chunkFrames (C): frames per chunk, not counting the overlap tail.
//     overlap (O): frames of linear-crossfade overlap between adjacent
//     chunks (chunk k = raw frames [kC, (k+1)C+O)). budget (2026-10-01,
//     docs/streamed-render-plan.md step 5): optional — when given, the
//     {ready} reply's own `plan` is the HYPOTHETICAL whole-render verdict
//     for this song (planChipRender/chipEstimateTracksW, the same numbers
//     the plain whole-render path above computes, canStream: true) — stream
//     mode's own peak never needs it (its cache is windowed, not the whole
//     song), but the page's "auto" switch (chipRenderAuto, index.html) reads
//     it to decide whether streaming is worth it for THIS song: stream only
//     when this plan would downgrade (mono/lower rate) or refuse, otherwise
//     discard the session and use the whole render as before. Omitted (or
//     falsy) `plan` on the reply — no `budget` given, same as "on" mode's own
//     open — means no opinion either way (the page never special-cases it).
//   ← {ready: {id, tracks, seconds, sampleRate, frames, leadSec, plan}}
//   ← {stream: {id, error: "no stream for <kind>"}}   no R.stream for this
//     kind, or parse/run itself threw — the page falls back to whole-render
//   postMessage({want: {id, gen, from, to}})   chunk indices [from, to],
//     inclusive; answered one at a time, yielding to the event loop between
//     chunks (so a preview request queued mid-want is never starved) and
//     re-checking `gen` at each yield so a newer want/seek for the same id
//     cancels the rest of this one without posting further chunks.
//   ← {chunk: {id, gen, idx, frames, tracks: {name: Float32Array | {l, r}}}}
//     (transferables; a track entirely silent in this window is omitted).
//     Chunk k's LAST `overlap` frames carry a linear fade-out (1 - q/O);
//     chunk k+1's FIRST `overlap` frames (the same absolute raw samples,
//     reproduced via a kept tail — see renderChunk below) carry the
//     complementary fade-in (q/O): (1-q/O)+(q/O) == 1 for every q, so
//     summing the two chunks over the overlap reproduces the untouched
//     continuous render exactly. The very first chunk has no fade-in; the
//     last chunk (reaches the stream's own end) has no fade-out.
//   postMessage({seek: {id, gen, idx}})   repositions for a future `want`
//     at chunk `idx` and bumps the session's gen, which cancels any
//     in-flight `want` loop for an older gen (above).
//   postMessage({idle: {id}})   a state-only sweep; replies the tracks that
//     have never produced an audible sample in any chunk rendered so far —
//     the per-chunk silence check (above) already does the work, this just
//     reports the accumulated complement. Per-chunk snapshot()s are kept in
//     `checkpoints` (not yet read back by anything — a restore-from-nearest-
//     checkpoint optimization is a todo, not needed for correctness today).
//   ← {silent: {id, names}}
// Fill sessions (docs/plans/2026-11-29-stream-all-chips.md, 2026-11-29): a kind with R.streamRun (nsf, gbs, spc)
// answers {stream} with a FILL session instead — the whole song emulated and rendered once into kept buffers while
// chunks are served out of them, then {adopt} → {done}. Protocol: the "fill session" section above startFill.
// PS1 / PS2 fill too when their whole render fits as it is (step 9); a register song too long to hold whole streams
// in a window seeked by snapshots (step 8, seekableStream).
import { loadM } from "./worker-load.mjs";
import * as LOUD from "../src/audio/loudness.js"; // the namespace, not names: a stale cached copy must not stop the worker from loading
export { loadM }; // tests/chip-worker.test.mjs and register-stream import it from here
const CHIP_RATE_STEPS = [48000, 32000, 24000, 22050]; // resampled by the renderer's own sampleRate option; 22050 is the floor
// canStream (2026-09-30, Aeon Battle crash — open-items.md "2026-09-30 21:40"):
// a kind with a stream hook (R.stream — today psf/psf2, tools/psx/spu-render.mjs
// createSpuStream) renders mono straight into the FINAL kept buffer, chunk by
// chunk (renderStreamed, below) — its peak is kept + one chunk. A kind with NO
// stream hook still calls R.render once, which hands back the WHOLE stereo
// pair for every group; a mono downmix copy is then made while that stereo
// original is still referenced (tallyChipRender's own comment) — ITS peak for
// the mono step is the stereo pair (2x) + the mono copy (1x) ≈ 3x kept. The
// budget used to compare `budget` against kept alone for every kind, so a
// "mono fits" verdict for a non-streaming kind could still crash for real
// (step 0 measured the multiplier; Aeon Battle, PS2, reproduced it on the
// iPad). The MONO step's admission check below uses the honest (3x-aware)
// estimate for a non-streaming kind; `bytes` itself stays the kept estimate
// (what's reported/logged elsewhere) either way.

export function planChipRender({tracks, seconds, sampleRate, channels, budget, canStream}) {
  const bytesAt = (rate, ch) => Math.ceil(tracks * ch * rate * seconds * 4);
  const monoFits = (rate, ch, keptBytes) => keptBytes + (canStream ? 0 : bytesAt(rate, ch)) <= budget; // + the stereo original a non-streaming render still holds
  let rate = sampleRate, mono = false, ch = channels;
  let bytes = bytesAt(rate, ch);
  if (bytes <= budget) return {rate, mono, channels: ch, bytes};
  if (ch > 1) {
    mono = true; ch = 1;
    bytes = bytesAt(rate, ch);
    if (monoFits(rate, channels, bytes)) return {rate, mono, channels: ch, bytes};
  }
  for (const step of CHIP_RATE_STEPS) {
    if (step >= rate) continue;
    rate = step; bytes = bytesAt(rate, ch);
    if (mono ? monoFits(rate, channels, bytes) : bytes <= budget) return {rate, mono, channels: ch, bytes};
  }
  return {rate, mono, channels: ch, bytes, refuse: true};
}
// M: when given (and it exposes channelGroups — psx/notes.mjs or n64/notes.mjs,
// both loaded into M for psf/psf2/usf — tools/psx/notes.mjs's channelGroups
// can emit a melodic AND a kit group for the SAME channel, so a plain
// distinct-channel count undercounts) the real group count channelGroups
// itself will produce is used instead of the channel-count guess; kitify()
// underneath is idempotent (result.kitGuess memoizes it), so calling it here
// AND again inside R.render costs one extra O(notes) pass, not two full
// analyses. Falls back to the channel-count guess if M/channelGroups isn't
// there (register chips: fixed.length above already returned) or throws.
export function chipEstimateTracksW(R, res, M) {
  const fixed = R.channels, opt = R.optional || {};
  if (fixed && fixed.length) return fixed.filter(name => !opt[name] || opt[name](M, res)).length;
  if (M && M.channelGroups && res && res.result) {
    try { return Math.max(1, M.channelGroups(res.result, {tsNum: 4, tsDen: 4}).length); } catch (err) { /* fall through to the cheaper guess */ }
  }
  const notes = res && res.result && res.result.notes;
  if (Array.isArray(notes) && notes.length) return Math.max(1, new Set(notes.map(n => n.ch)).size);
  return 8;
}
function chipStaticPan(l, r) {
  const n = Math.min(l.length, r.length);
  if (!n) return 0;
  const win = 512, stride = Math.max(1, Math.floor(n / (win * 4000)));
  const pans = [];
  for (let start = 0; start + win <= n; start += win * stride) {
    let el = 0, er = 0, x = 0;
    for (let i = start; i < start + win; i++) { el += l[i] * l[i]; er += r[i] * r[i]; x += l[i] * r[i]; }
    if (el < 1e-9 && er < 1e-9) continue;
    if (x < -0.5 * Math.sqrt(el * er)) return null; // opposite phase (an SNES "surround" voice): no pan reproduces it, keep the pair
    pans.push(Math.max(-1, Math.min(1, Math.atan2(Math.sqrt(er), Math.sqrt(el)) * 4 / Math.PI - 1)));
  }
  if (pans.length < 2) return 0;
  const lo = Math.min(...pans), hi = Math.max(...pans);
  return hi - lo > 0.08 ? null : pans.reduce((a, b) => a + b, 0) / pans.length;
}
function chipDownmixStatic(l, r, pan) {
  const gl = Math.cos((pan + 1) * Math.PI / 4), gr = Math.sin((pan + 1) * Math.PI / 4);
  const useL = gl >= gr, src = useL ? l : r, g = useL ? gl : gr, inv = g > 1e-6 ? 1 / g : 0;
  const mono = new Float32Array(src.length);
  for (let i = 0; i < src.length; i++) mono[i] = src[i] * inv;
  return mono;
}
// docs/streamed-render-plan.md step 0 (2026-09-30): the downmix/pack loop
// ALSO tallies the bytes this render held, cheaply — sums of `.byteLength`s
// already in hand, no new scanning (the per-group silence scan below already
// existed). PEAK: `r` (R.render's return) holds every group's stereo pair at
// once — it is one non-streamed return, not produced incrementally — so ALL
// of it (live or silent) is live memory the whole time this loop runs; a
// mono downmix copy is a SEPARATE allocation made while its stereo source is
// still referenced by `r`, so it adds to the peak rather than replacing
// anything in it. KEPT: only what ends up in `pcm`, posted to the page.
// Exported for tests/chip-worker.test.mjs (a fake stereo runner) — the real
// render path (onmessage, below) is the only caller otherwise.
export function tallyChipRender(r, names, plan) {
  const pcm = {}, pan = {}, transfer = [];
  let peakBytes = 0, keptBytes = 0;
  for (const name of names) {
    const x = r[name]; if (!x) continue;
    const parts = x.l ? [x.l, x.r] : [x];
    const xBytes = parts.reduce((s, a) => s + a.byteLength, 0);
    peakBytes += xBytes; // held by `r` for every group at once, live or not
    let live = false; for (const a of parts) { for (let i = 0; i < a.length && !live; i += 13) if (Math.abs(a[i]) > 1e-4) live = true; }
    if (!live) continue;
    if (plan.mono && x.l && x.r) { // downmix ONLY what the budget needed to shrink, and only where the pan holds still
      const p = chipStaticPan(x.l, x.r);
      if (p !== null) {
        const mono = chipDownmixStatic(x.l, x.r, p);
        peakBytes += mono.byteLength; // the copy coexists with x.l/x.r (still referenced by `r`) until the render returns
        pcm[name] = mono; pan[name] = p; transfer.push(mono.buffer);
        keptBytes += mono.byteLength;
        continue;
      }
    }
    pcm[name] = x; for (const a of parts) transfer.push(a.buffer);
    keptBytes += xBytes;
  }
  return {pcm, pan, transfer, peakBytes, keptBytes};
}

// 2026-09-30 (Aeon Battle crash, open-items.md "2026-09-30 21:40"): tallyChipRender
// above still costs ~3x kept on the mono plan for a stream-capable kind — it
// is handed `r`, ALREADY the whole non-streamed render, and only tallies what
// that call already allocated. This renders into the FINAL kept buffers chunk
// by chunk instead (R.stream — today only psf/psf2's M.createSpuStream, step
// 1c) so the stereo original and a mono downmix copy are never BOTH held for
// the whole song at once: peak ≈ kept + one chunk's own temporary buffers.
// Two passes over the stream only when the plan needs a mono decision — PASS
// 1 decides each track's static pan from per-CHUNK windows (chipStaticPan's
// own windowed sampling, run once per chunk instead of once over a whole-
// track buffer this never allocates — a chunk whose OWN window already shows
// movement marks the track stereo outright, same safe direction as the
// original whole-track check; otherwise the per-chunk readings are spread-
// checked across the whole song exactly as chipStaticPan's own single-call
// version does) before PASS 2 (or the only pass, when the plan keeps stereo)
// accumulates the real output. Both passes reuse ONE stream object
// (`seek(0)` between them) — psf/psf2 have no per-frame emulation step to
// redo, so re-seeking costs nothing like re-parsing would. A track that ends
// up entirely silent is dropped afterward, same as the whole-render path.
const CHIP_STREAMED_RENDER_CHUNK_SEC = 1;
export async function renderStreamed(M, R, res, {sampleRate, plan, onProgress}) {
  const streamObj = R.stream(M, res, {sampleRate});
  const names = streamObj.tracks;
  const total = streamObj.frames;
  const chunkFrames = Math.max(1, Math.round(sampleRate * CHIP_STREAMED_RENDER_CHUNK_SEC));
  const pan = {}; // name -> a number (downmix to mono at this pan) | null (stays stereo, or a register/mono-only group)
  if (plan.mono) {
    const acc = {}; for (const n of names) acc[n] = {pans: [], moved: false, sawAudio: false};
    for (let done = 0; done < total; ) {
      const n = Math.min(chunkFrames, total - done);
      const r = streamObj.render(n);
      for (const name of names) {
        const t = r[name];
        if (!t || !t.l || acc[name].moved) continue; // a register/mono-only group never downmixes; a track already known to move needs no more chunks
        if (!isLiveTrack(t)) continue; // silence here says nothing about pan, same rule chipStaticPan's own caller used
        const p = chipStaticPan(t.l, t.r);
        if (p === null) { acc[name].moved = true; continue; }
        acc[name].pans.push(p); acc[name].sawAudio = true;
      }
      done += n;
    }
    for (const name of names) {
      const a = acc[name];
      if (a.moved || !a.sawAudio) { pan[name] = null; continue; }
      if (a.pans.length < 2) { pan[name] = a.pans[0] || 0; continue; }
      const lo = Math.min(...a.pans), hi = Math.max(...a.pans);
      pan[name] = hi - lo > 0.08 ? null : a.pans.reduce((x, y) => x + y, 0) / a.pans.length;
    }
    streamObj.seek(0);
  }
  const outMono = {}, outL = {}, outR = {};
  let offset = 0, peakChunkBytes = 0;
  for (let done = 0; done < total; ) {
    const n = Math.min(chunkFrames, total - done);
    const r = streamObj.render(n);
    let chunkBytes = 0;
    for (const name of names) {
      const t = r[name]; if (!t) continue;
      if (t.l) {
        chunkBytes += t.l.byteLength + t.r.byteLength;
        if (plan.mono && pan[name] !== null && pan[name] !== undefined) {
          if (!outMono[name]) outMono[name] = new Float32Array(total);
          const m = chipDownmixStatic(t.l, t.r, pan[name]);
          outMono[name].set(m, offset);
          chunkBytes += m.byteLength;
        } else {
          if (!outL[name]) { outL[name] = new Float32Array(total); outR[name] = new Float32Array(total); }
          outL[name].set(t.l, offset); outR[name].set(t.r, offset);
        }
      } else {
        if (!outMono[name]) outMono[name] = new Float32Array(total);
        outMono[name].set(t, offset);
        chunkBytes += t.byteLength;
      }
    }
    peakChunkBytes = Math.max(peakChunkBytes, chunkBytes);
    offset += n; done += n;
    if (onProgress) onProgress(offset / total);
  }
  const pcm = {}, panOut = {}, transfer = [];
  let keptBytes = 0;
  for (const name of names) {
    let v = outMono[name] ? outMono[name] : (outL[name] ? {l: outL[name], r: outR[name]} : null);
    if (!v) continue;
    if (chipSilentStreamed(v)) continue; // never audible: drop it, same as the whole-render path
    pcm[name] = v;
    if (v.l) { keptBytes += v.l.byteLength + v.r.byteLength; transfer.push(v.l.buffer, v.r.buffer); }
    else { keptBytes += v.byteLength; transfer.push(v.buffer); }
    if (outMono[name] && pan[name] !== null && pan[name] !== undefined) panOut[name] = pan[name];
  }
  return {pcm, pan: panOut, transfer, peakBytes: keptBytes + peakChunkBytes, keptBytes, sampleRate: streamObj.sampleRate, groups: names.length};
}
function chipSilentStreamed(v) { const parts = v.l ? [v.l, v.r] : [v]; for (const a of parts) for (let i = 0; i < a.length; i += 13) if (Math.abs(a[i]) > 1e-4) return false; return true; }

// Per-voice stems of any length (2026-12-02, Night Roll Piano: a song whose whole per-voice buffers passed the app's
// 400 MB stem limit fell back to one mixed track, so the player's hand voices could not be muted — an FF7 song with
// 16 voices over 149 s, GoldenEye's Bunker 1). The voices come out a time slice at a time through the kind's own
// stream (R.stream: psf/psf2/usf, from the run's result; R.streamRun: nsf/gbs/spc, emulator and renderer together
// from the parsed file); nothing longer than one slice is ever held, whatever the song's length.
//   openVoiceStream(M, R, {res, parsed, n, secs, sampleRate, monoOnly}) -> the stream, or null (neither hook, or an
//     older cached module set whose streamRun answers undefined). R.stream wins when a kind has both, as handleStream.
//   voiceSlices(so, {slice, first, from, to}) -> a generator of {at, frames, voices: [{name, l, r}]}, one item per
//     slice of frames [at, at + frames): EVERY voice of so.tracks in that order, each a fresh Float32Array pair (`r`
//     null for a mono voice) the caller may transfer. A voice the stream left out of a slice is zeros, shaped like
//     the slice's other voices. `slice` frames per item (`first` for the first one, default `slice`); `from` (default
//     0) the first frame — a seekable stream seeks there, a sequential one (the register chips) renders the frames
//     before it and drops them; `to` (default so.frames) the end. Every voice joined over the slices is its whole
//     render; all voices summed per frame are the mixed render.
export function openVoiceStream(M, R, {res, parsed, n, secs, sampleRate, monoOnly} = {}) {
  if (R.stream) return R.stream(M, res, {sampleRate});
  if (R.streamRun) return R.streamRun(M, parsed, n == null ? 1 : n, secs, {sampleRate, monoOnly: !!monoOnly}) || null;
  return null;
}
export function* voiceSlices(so, {slice, first, from = 0, to} = {}) {
  const end = Math.min(to == null ? so.frames : to, so.frames);
  const step = Math.max(1, Math.round(slice || so.sampleRate || 48000));
  const seekable = typeof so.seek === "function" && !so.sequential;
  if (seekable) so.seek(from);
  else for (let pos = 0; pos < from; ) { const k = Math.min(step, from - pos); so.render(k); pos += k; }
  let firstLen = Math.max(1, Math.round(first || step));
  for (let at = from; at < end; ) {
    const len = Math.min(firstLen, end - at);
    firstLen = step;
    const r = so.render(len);
    const stereo = so.tracks.some(name => r[name] && r[name].l);
    const voices = so.tracks.map(name => {
      const t = r[name];
      if (!t) return {name, l: new Float32Array(len), r: stereo ? new Float32Array(len) : null};
      return t.l ? {name, l: t.l, r: t.r} : {name, l: t, r: null};
    });
    yield {at, frames: len, voices};
    at += len;
  }
}

export const RUNNERS = { // parse / emulate / render per chip — the page's CHIPS table, minus the app
  nsf: {
    parse: M => b => M.parseNSF(b),
    run: (M, parsed, n, secs, prog) => M.runNSFAsync(parsed, n, secs, prog),
    lead: (M, res) => { const ev = M.reconstruct(res.apuLog, res.frames, res.frameSec); return (ev.length ? Math.min(...ev.map(e => e.startFrame)) : 0) * res.frameSec; },
    render: (M, res, o) => M.renderApu(res.apuLog, res.frames, res.frameSec, {...o, prg: res.prg}), // prg: the program image DPCM samples are read from
    // streamRun (docs/plans/2026-11-29-stream-all-chips.md step 2): the emulator and renderer together, a slice at a
    // time, from the parsed file — no capture first. undefined on a stale cached module set (the session refuses).
    streamRun: (M, parsed, n, secs, o) => M.createNsfStream && M.createNsfRun && M.primeLead ? M.createNsfStream(M.createNsfRun(parsed, n), M.nsfFrames(parsed, secs), {sampleRate: o.sampleRate, reconstruct: M.reconstruct, primeLead: M.primeLead}) : undefined,
    channels: ["pulse1", "pulse2", "triangle", "noise", "dpcm"],
    optional: {dpcm: (M, res) => !!(M && M.dmcUsed && res && res.apuLog && M.dmcUsed(res.apuLog))}, // only a song that uses the sample channel renders one
  },
  gbs: {
    parse: M => b => M.parseGBS(b),
    run: (M, parsed, n, secs, prog) => M.runGBSAsync(parsed, n, secs, prog),
    lead: (M, res) => { const ev = M.reconstruct(res.apuLog, res.frames, res.frameSec); return (ev.length ? Math.min(...ev.map(e => e.startFrame)) : 0) * res.frameSec; },
    render: (M, res, o) => M.renderApu(res.apuLog, res.frames, res.frameSec, o),
    streamRun: (M, parsed, n, secs, o) => M.createGbsStream && M.createGbsRun && M.primeLead ? (run => M.createGbsStream(run, M.gbsFrames(run, secs), {sampleRate: o.sampleRate, reconstruct: M.reconstruct, primeLead: M.primeLead}))(M.createGbsRun(parsed, n)) : undefined,
    channels: ["pulse1", "pulse2", "wave", "noise"],
  },
  psf: { // PlayStation: the driver's samples through spu-render.mjs; the set's lib arrives in `libs`
    parse: M => (b, libs) => ({bytes: b, libs: libs || {}}),
    run: async (M, parsed, n, secs, prog) => {
      const inflate = typeof DecompressionStream !== "undefined" ? async b => new Uint8Array(await new Response(new Blob([b]).stream().pipeThrough(new DecompressionStream("deflate"))).arrayBuffer()) : null;
      const chain = await M.loadPSFChain(parsed.bytes, name => { const x = M.libLookup(parsed.libs, name); if (!x) throw new Error("missing library " + name); return x; }, {name: "song.minipsf", inflate});
      const {ram, ranges} = M.assembleRam(chain);
      prog(0.5);
      const song = M.psfSong(ram, ranges, "song.minipsf"); // tools/psx/capture.mjs: SEQ/VAB or AKAO, the song the mini names
      if (!song.renderable) throw new Error(song.why);
      prog(1);
      return {result: song.result, ram, table: song.table || null, bank: song.bank || null, seconds: secs};
    },
    lead: () => 0,
    render: (M, res, o) => M.renderSpu(res.result, {sampleRate: o.sampleRate, onProgress: o.onProgress, ram: res.ram, table: res.table, bank: res.bank, keepSeconds: res.seconds}),
    stream: (M, res, o) => M.createSpuStream(res.result, {sampleRate: o.sampleRate, ram: res.ram, table: res.table, bank: res.bank, keepSeconds: res.seconds}),
    channels: null, // per song: every Float32Array the render returns
    stereo: true, // renderSpu always returns {l, r} per track (tools/psx/spu-render.mjs)
  },
  psf2: { // PlayStation 2: Sony's SQ/HD/BD driver through the SAME spu-render.mjs as PS1 (an HD/BD bank reshapes into
          // a VAB-shaped bank, tools/ps2/hd.mjs toBank() — no PS2-specific render code); the set's lib arrives in `libs`
    parse: M => (b, libs) => ({bytes: b, libs: libs || {}}),
    run: async (M, parsed, n, secs, prog) => {
      const inflate = typeof DecompressionStream !== "undefined" ? async b => new Uint8Array(await new Response(new Blob([b]).stream().pipeThrough(new DecompressionStream("deflate"))).arrayBuffer()) : null;
      const chain = await M.loadPSF2Chain(parsed.bytes, name => { const x = M.libLookup(parsed.libs, name); if (!x) throw new Error("missing library " + name); return x; }, {name: "song.minipsf2", inflate});
      const files = M.mergePSF2(chain);
      const mini = chain.find(s => s.name === "song.minipsf2");
      prog(0.3);
      const song = await M.ps2Song(files, mini, {inflate});
      if (song.kind === "bgm-unimplemented") throw new Error("Square's PS2 sequence format (BGM/WD) is not supported yet.");
      if (!song.renderable) throw new Error(song.why || "no HD/BD bank in this image");
      prog(1);
      return {result: song.result, seconds: secs};
    },
    lead: () => 0,
    render: (M, res, o) => M.renderSpu(res.result, {sampleRate: o.sampleRate, onProgress: o.onProgress, keepSeconds: res.seconds}),
    stream: (M, res, o) => M.createSpuStream(res.result, {sampleRate: o.sampleRate, keepSeconds: res.seconds}),
    channels: null, // per song: every Float32Array the render returns
    stereo: true, // the same renderSpu as PS1
  },
  usf: { // Nintendo 64: the game's sound bank through n64/render.mjs; the set's lib arrives in `libs`
    parse: M => (b, libs) => ({bytes: b, libs: libs || {}}),
    run: async (M, parsed, n, secs, prog) => {
      const files = [{name: "song.miniusf", bytes: parsed.bytes}];
      for (const [name, bytes] of Object.entries(parsed.libs)) files.push({name, bytes});
      const set = M.loadUSF(files);
      prog(0.3);
      const {seq, res} = M.sequenceOfSet(set);
      prog(1);
      return {result: res, set, banks: seq.banks, seconds: secs};
    },
    lead: () => 0,
    render: (M, res, o) => M.renderN64(res.result, {set: res.set, banks: res.banks, sampleRate: o.sampleRate, onProgress: o.onProgress, keepSeconds: res.seconds, meter: {tsNum: 4, tsDen: 4}}),
    stream: (M, res, o) => M.createN64Stream(res.result, {set: res.set, banks: res.banks, sampleRate: o.sampleRate, keepSeconds: res.seconds, meter: {tsNum: 4, tsDen: 4}}), // n64/render.mjs voiceStream: a song too long for a phone streams (Josh #1422)
    channels: null,
    stereo: true, // n64/render.mjs always returns {l, r} per track
  },
  spc: {
    parse: M => b => M.parseSPC(b),
    run: async (M, parsed, n, secs, prog) => ({cap: await M.runSPCAsync(parsed, secs, prog)}),
    lead: (M, res) => { const r = res.recon || (res.recon = M.reconstruct(res.cap, {})); return (r.events.length ? Math.min(...r.events.map(e => e.startFrame)) : 0) * r.frameSec; }, // res.recon: the preview table (below) reads the same notes
    render: (M, res, o) => M.renderApu(res.cap, {...o, stereo: !o.monoOnly}),
    // o.monoOnly: the plan's mono (a mono fill renders mono straight away — no pan scan, unlike the whole path's downmix)
    streamRun: (M, parsed, n, secs, o) => M.createSpcStream && M.createSpcRun && M.primeLead ? M.createSpcStream(M.createSpcRun(parsed), secs, {sampleRate: o.sampleRate, stereo: !o.monoOnly, dsp0: parsed.dsp, reconstruct: M.reconstruct, primeLead: M.primeLead}) : undefined,
    channels: ["voice0", "voice1", "voice2", "voice3", "voice4", "voice5", "voice6", "voice7"],
    stereo: true, // {l, r} per voice (tools/spc/apu-render.mjs): VOL L/R, surround voices, the echo
    // stereo doubles every voice; on a device budget under this the render stays mono (the iPad app:
    // Josh #216/#221 — module loads failing and the audio clock stalling after the stereo render shipped)
    stereoBudgetMin: 1_000_000_000,
  },
};

// ---- streamed protocol (docs/streamed-render-plan.md step 2) -------------
// Everything below is exported so tests/chip-worker.test.mjs can drive the
// protocol directly (no real Worker, no real module loading — a test's fake
// runner needs no `files`/`shared`/`own` at all; loadM() below handles an
// empty list fine) while the real self.onmessage (bottom of this file) is
// the only caller in the browser.

// Loads the same way the whole-render path does (same ?v-busted relative
// imports), but WITHOUT that path's own "no renderer for <kind>" sanity
// check — a fake test kind has no M.renderApu/renderSpu/renderN64 at all,
// and a stream kind doesn't need one either (R.stream is M.createSpuStream,
// called directly by RUNNERS.psf/psf2 above).
// A stream session's state, keyed by id. A plain Map so tests can make their
// own (createStreamState()) instead of sharing the module's real one.
export function createStreamState() { return new Map(); }

// Complementary linear crossfade weights for an O-frame overlap: wIn[q] +
// wOut[q] == 1 for every q (exactly, not just within tolerance), so a window
// that fades OUT its last O frames and the next window that fades IN its
// first O frames (the same absolute raw samples) sum back to the untouched
// continuous signal.
function fadeWeights(O) {
  const wIn = new Float32Array(O), wOut = new Float32Array(O);
  for (let q = 0; q < O; q++) { wIn[q] = q / O; wOut[q] = 1 - q / O; }
  return {wIn, wOut};
}
function trackChannels(t) { return t.l ? [t.l, t.r] : [t]; }
// Copies (never aliases a buffer that might later be transferred).
function tailOf(t, n) { return t.l ? {l: t.l.slice(t.l.length - n), r: t.r.slice(t.r.length - n)} : t.slice(t.length - n); }
function concatTrack(a, b) {
  if (a.l) {
    const l = new Float32Array(a.l.length + b.l.length), r = new Float32Array(a.r.length + b.r.length);
    l.set(a.l, 0); l.set(b.l, a.l.length); r.set(a.r, 0); r.set(b.r, a.r.length);
    return {l, r};
  }
  const out = new Float32Array(a.length + b.length); out.set(a, 0); out.set(b, a.length); return out;
}
function fadeTrack(t, wIn, wOut, doIn, doOut, O) {
  for (const a of trackChannels(t)) {
    const len = a.length;
    if (doIn) { const n = Math.min(O, len); for (let q = 0; q < n; q++) a[q] *= wIn[q]; }
    if (doOut) { const n = Math.min(O, len); const base = len - n; for (let q = 0; q < n; q++) a[base + q] *= wOut[q]; }
  }
}
function isLiveTrack(t) {
  for (const a of trackChannels(t)) for (let i = 0; i < a.length; i += 13) if (Math.abs(a[i]) > 1e-4) return true;
  return false;
}
function transferOf(t, list) { if (t.l) list.push(t.l.buffer, t.r.buffer); else list.push(t.buffer); }

// Renders raw frames [idx*C, idx*C+C+O) (clipped to the stream's own
// length), applies this chunk's fades, drops silent tracks, and returns
// {frames, tracks, transfer}. "Continuous": when `idx` is the session's own
// expected next index AND a kept tail is on hand, this only renders the
// NEW `C` frames and prepends the kept O-frame tail from the previous
// chunk (the plan's own words: "keeps the O-frame tail to prepend") —
// bit-identical to a fresh render of the same window, since the tail is a
// verbatim (pre-fade) copy and the underlying stream's own arithmetic only
// ever depends on continuing from where it left off. Any other `idx`
// (out of order, or the very first want after a seek) reseeks and renders
// the whole window fresh.
function renderChunk(st, idx) {
  const {streamObj, C, O, totalFrames, tracks} = st;
  const S = idx * C;
  const E = Math.min(S + C + O, totalFrames);
  const len = Math.max(0, E - S);
  const isFirst = idx === 0;
  const isLast = E >= totalFrames;
  const raw = {};
  if (st.nextIdx === idx && st.tailBuf) {
    const tailLen = st.tailBuf.len;
    const newLen = Math.max(0, len - tailLen);
    const fresh = newLen > 0 ? streamObj.render(newLen) : null;
    for (const name of tracks) {
      const tail = st.tailBuf.data[name];
      raw[name] = fresh ? concatTrack(tail, fresh[name]) : tail;
    }
  } else {
    streamObj.seek(S);
    const r = streamObj.render(len);
    for (const name of tracks) raw[name] = r[name];
  }
  // Keep a RAW (pre-fade) copy of this window's own tail for the next
  // sequential want, computed before any fade or transfer touches `raw`.
  const tailLen = Math.min(O, len);
  const tailData = {};
  for (const name of tracks) tailData[name] = tailOf(raw[name], tailLen);
  st.tailBuf = {len: tailLen, data: tailData};
  st.nextIdx = idx + 1;
  if (!streamObj.sequential) st.checkpoints.set(idx, streamObj.snapshot()); // idle-sweep bookkeeping; not yet read back (todo: restore-from-nearest-checkpoint). A register window keeps its own (seekableStream)

  const outTracks = {}, transfer = [];
  for (const name of tracks) {
    const t = raw[name];
    fadeTrack(t, st.wIn, st.wOut, !isFirst, !isLast, O);
    if (!isLiveTrack(t)) continue; // entirely silent in this window: omit it
    st.everNonSilent.add(name);
    outTracks[name] = t;
    transferOf(t, transfer);
  }
  return {frames: len, tracks: outTracks, transfer};
}

// ---- a register chip's window (docs/plans/2026-11-29-stream-all-chips.md step 8) ----------------------------------
// A song too long for the device to hold whole (the budget refuses it: an 11-minute SNES song on a phone) still plays
// the console, from a window session like PS1's. Its stream only plays forward, so this wraps it with snapshots: one
// every SNAP_EVERY_SEC of song as the render first passes it (at most SNAP_MAX: when full, every other one is dropped
// and the spacing doubles). seek(f) restores the nearest snapshot at or before f (unless rendering on from where it is
// is nearer) and renders forward to f, discarding the output — a seek anywhere costs at most one spacing of render.
// The stream's own logs are dropped as they are fed (dropHistory), so memory is the snapshots plus one chunk.
export const SNAP_EVERY_SEC = 10, SNAP_MAX = 64; // an SNES snapshot is ~0.1–0.6 MB (the echo lines), NES / Game Boy ~12 KB
export function seekableStream(so) {
  const every = Math.max(1, Math.round(SNAP_EVERY_SEC * so.sampleRate)), SKIP = Math.max(1, Math.round(so.sampleRate));
  let pos = 0, step = every, snaps = [{pos: 0, s: so.snapshot()}];
  const take = () => {
    snaps.push({pos, s: so.snapshot()});
    if (snaps.length > SNAP_MAX) { snaps = snaps.filter((x, i) => i % 2 === 0); step *= 2; }
  };
  const render = n => {
    n = Math.max(0, Math.min(n, so.frames - pos));
    const out = so.render(n);
    // a part the stream leaves out of a slice (NES dpcm before the song touches it) is zeros here: the window session
    // joins a chunk's kept tail to the next slice per track
    const stereo = so.tracks.some(name => out[name] && out[name].l);
    for (const name of so.tracks) if (!out[name]) out[name] = stereo ? {l: new Float32Array(n), r: new Float32Array(n)} : new Float32Array(n);
    pos += n;
    if (pos >= snaps[snaps.length - 1].pos + step && pos < so.frames) take(); // only past the last one: a replay takes none
    return out;
  };
  return {
    sampleRate: so.sampleRate, seconds: so.seconds, frames: so.frames, tracks: so.tracks, leadSec: so.leadSec, sequential: true,
    render,
    seek(f) {
      f = Math.max(0, Math.min(f, so.frames));
      let best = null;
      for (const x of snaps) if (x.pos <= f) best = x;
      if (best && (f < pos || best.pos > pos)) { so.restore(best.s); pos = best.pos; }
      while (pos < f) render(Math.min(SKIP, f - pos));
    },
    snapshot() { return null; }, restore() {}, // the session's per-chunk checkpoints: this keeps its own
    get pos() { return pos; },
    get snapshots() { return snaps.length; },
  };
}

// {stream: {id, kind, files, shared, own, v, bytes, libs, secs, rate,
//           chunkFrames, overlap}} -> {ready: {...}} | {stream: {id, error}}
// Parses and runs exactly like the whole-render path (same R.parse/R.run),
// then asks the kind's own `R.stream` hook (only psf/psf2 have one) to
// build the chip's createSpuStream-shaped stream.
export async function handleStream(streams, data, post) {
  const {id, kind, files, shared, own, v, bytes, libs, secs, rate, chunkFrames, overlap, budget} = data;
  try {
    const R = RUNNERS[kind];
    if (!R) { post({stream: {id, error: "no worker runner for " + kind}}); return; }
    if (R.streamRun && data.mode !== "window") { await startFill(streams, data, R, post); return; }
    if (!R.stream && !R.streamRun) { post({stream: {id, error: "no stream for " + kind}}); return; } // before the run: an SNES song was emulated whole just to learn this, then again by the whole render (2026-11-29)
    if (!R.stream) { await startRegisterWindow(streams, data, R, post); return; }
    const tRecv = Date.now();
    const M = await loadM(files, shared, own, v);
    const tMods = Date.now();
    const parsed = R.parse(M)(bytes, libs);
    const res = await R.run(M, parsed, undefined, secs, () => {});
    // step 9 (PS1 / PS2 fast start): a song whose whole render fits as-is (no mono, no lower rate) fills like a
    // register chip — the same kept buffers the whole render would hold, played from chunks while they fill
    if (data.mode === "fill" && budget != null) {
      const wholePlan = planChipRender({tracks: chipEstimateTracksW(R, res, M), seconds: secs, sampleRate: rate, channels: R.stereo ? 2 : 1, budget, canStream: true});
      if (!wholePlan.refuse && !wholePlan.mono && wholePlan.rate === rate) { await startFill(streams, data, R, post, {M, res, plan: wholePlan, tRecv, tMods}); return; }
    }
    const mkStream = () => R.stream(M, res, {sampleRate: rate});
    const streamObj = mkStream();
    const leadSec = R.lead(M, res);
    const {wIn, wOut} = fadeWeights(overlap);
    streams.set(id, {
      kind, M, R, res, streamObj, mkStream, leadSec,
      C: chunkFrames, O: overlap, totalFrames: streamObj.frames, tracks: streamObj.tracks,
      gen: null, nextIdx: 0, tailBuf: null, wIn, wOut,
      checkpoints: new Map(), everNonSilent: new Set(),
    });
    // Tap-through-instrument preview (previewOne, below) keeps working in
    // stream mode too, same as after a whole render.
    live = {id, kind, M, R, res, rate: streamObj.sampleRate};
    // step 5's "auto" plan (see the protocol comment above `budget`, top of
    // file) — the same chipEstimateTracksW/planChipRender numbers the plain
    // whole-render handler below computes for real, just as a hypothetical
    // here: this session streams regardless of what it says (the page
    // decides whether to KEEP it), so computing it costs one extra, already-
    // cheap (pure, no render) function call, not a second parse.
    const plan = (budget == null) ? null :
      planChipRender({tracks: chipEstimateTracksW(R, res, M), seconds: streamObj.seconds, sampleRate: rate, channels: R.stereo ? 2 : 1, budget, canStream: true});
    post({ready: {id, tracks: streamObj.tracks, seconds: streamObj.seconds, sampleRate: streamObj.sampleRate, frames: streamObj.frames, leadSec, plan}});
  } catch (err) {
    post({stream: {id, error: String(err && err.message || err)}});
  }
}

// step 8: a register chip's window session (seekableStream, above) — mode "window" for a kind with only R.streamRun.
// {ready}'s plan is the whole render's (the page's Auto keeps the window only when it would downgrade or refuse).
async function startRegisterWindow(streams, data, R, post) {
  const {id, kind, files, shared, own, v, bytes, libs, n, secs, rate, chunkFrames, overlap, budget} = data;
  const M = await loadM(files, shared, own, v);
  const B = budget || 2_000_000_000;
  const stereo = !!R.stereo && !(R.stereoBudgetMin && B < R.stereoBudgetMin);
  const mkStream = () => { const so = R.streamRun(M, R.parse(M)(bytes, libs), n == null ? 1 : n, secs, {sampleRate: rate, monoOnly: !!R.stereo && !stereo}); if (so && so.dropHistory) so.dropHistory(); return so; };
  const inner = mkStream();
  if (!inner || !inner.dropHistory || !inner.snapshot) { post({stream: {id, error: "no stream for " + kind + " (an older cached module set)"}}); return; }
  const streamObj = seekableStream(inner);
  const {wIn, wOut} = fadeWeights(overlap);
  streams.set(id, {
    kind, M, R, res: null, streamObj, mkStream, leadSec: streamObj.leadSec,
    C: chunkFrames, O: overlap, totalFrames: streamObj.frames, tracks: streamObj.tracks,
    gen: null, nextIdx: 0, tailBuf: null, wIn, wOut,
    checkpoints: new Map(), everNonSilent: new Set(),
  });
  live = {id, kind, M, R, res: null, rate: streamObj.sampleRate}; // no note preview (the SNES table needs the whole capture): the synth answers
  const plan = budget == null ? null : planChipRender({tracks: chipEstimateTracksW(R, null, M), seconds: secs, sampleRate: rate, channels: stereo ? 2 : 1, budget, canStream: true});
  post({ready: {id, tracks: streamObj.tracks, seconds: streamObj.seconds, sampleRate: streamObj.sampleRate, frames: streamObj.frames, leadSec: streamObj.leadSec, plan}});
}

// ---- fill session (docs/plans/2026-11-29-stream-all-chips.md §3.4) ----------
// A register chip (R.streamRun: nsf, gbs, spc) emulates and renders the WHOLE song once, front to back, into the
// same kept buffers the whole render returns — and serves the page 2 s chunks out of them as soon as the fill has
// passed each one, so the song starts after the first chunk instead of after the whole render. The page then
// adopts the kept buffers ({adopt} → {done}, the whole-render reply) and plays them as today.
//   {stream: {…, mode}}  mode "window": a windowed session (R.stream's; for a register chip, step 8's
//     startRegisterWindow). A register chip fills on any other mode. A sequence chip (R.stream: psf/psf2) fills only
//     on mode "fill" with a budget, and only when its whole plan is clean — no mono, no lower rate (step 9);
//     otherwise it answers the windowed session, its {ready}.plan saying why.
//   ← {ready: {id, tracks, seconds, sampleRate, frames, leadSec, plan, fill: true, factor}} after the first chunk's
//     frames are in; factor = seconds of audio per second of work so far (the prime included) — the page's
//     slow-device guard (< 1.5: wait for the whole).
//   ← {progress: {id, p}} after every slice (0..1)
//   {want} behind the frontier: answered at once from the kept buffers (a copy, then today's fades and silent-track
//     drop); ahead of it: queued until the fill gets there. A new gen ({seek}, or a {want} with a newer gen) clears
//     the queue.
//   ← {filled: {id, fillMs, factor, leadSec, wholeLeadSec}} when the last slice is in (wholeLeadSec: the lead the
//     whole path would take from this capture — equal to leadSec unless the prime missed an onset; the page logs a
//     difference). Chunks keep being served.
//   {adopt: {id}} → ← {done: {id, pcm, sampleRate, leadSec, pan, debug}}, the kept buffers transferred, silent
//     tracks dropped: exactly the whole-render reply. Sent before {filled}, it is answered when the fill ends. The
//     session is gone after it (no more chunks); a preview still works (`live`).
// A refused plan starts no fill: {stream: {id, error}}, and the page's whole path refuses as today.
const FILL_FIRST_SLICE_SEC = 0.25; // the first chunk's frames in quarter-second slices (first sound sooner), then 1 s
// a task's turn for the page's messages ({want}, {seek}, {adopt}, a preview) between slices: a MessageChannel message,
// not setTimeout(0) — nested timers are clamped to 4 ms, and a 2-minute PS1 fill spent ~0.5 s of its 1.3 s waiting
// on them (measured in a headless browser, 2026-12-17). The port is closed after its one message (Node would
// otherwise stay alive on it).
const fillYield = () => new Promise(resolve => {
  if (typeof MessageChannel === "undefined") { setTimeout(resolve, 0); return; }
  const ch = new MessageChannel();
  ch.port1.onmessage = () => { ch.port1.close(); resolve(); };
  ch.port2.postMessage(0);
});
// pre (step 9, a sequence chip: psf/psf2): {M, res, plan, tRecv, tMods} — handleStream already loaded and ran the song
// and found its whole plan clean; the fill renders R.stream's createSpuStream front to back. Without it, a register chip.
async function startFill(streams, data, R, post, pre) {
  const {id, kind, files, shared, own, v, bytes, libs, n, secs, rate, chunkFrames, overlap, budget} = data;
  const tRecv = pre ? pre.tRecv : Date.now();
  const M = pre ? pre.M : await loadM(files, shared, own, v);
  const tMods = pre ? pre.tMods : Date.now();
  let plan, streamObj, leadSec;
  if (pre) {
    plan = pre.plan;
    streamObj = R.stream(M, pre.res, {sampleRate: plan.rate});
    leadSec = R.lead(M, pre.res);
  } else {
    const B = budget || 2_000_000_000;
    const stereo = !!R.stereo && !(R.stereoBudgetMin && B < R.stereoBudgetMin);
    const tracksW = R.channels ? R.channels.length : 8; // nsf counts dpcm: the fill cannot know yet whether the song uses it
    plan = planChipRender({tracks: tracksW, seconds: secs, sampleRate: rate, channels: stereo ? 2 : 1, budget: B, canStream: true});
    if (plan.refuse) { post({stream: {id, error: "too big for this device's memory: " + Math.round(plan.bytes / 1e6) + " MB"}}); return; }
    streamObj = R.streamRun(M, R.parse(M)(bytes, libs), n == null ? 1 : n, secs, {sampleRate: plan.rate, monoOnly: !!R.stereo && (!stereo || plan.mono)});
    if (!streamObj) { post({stream: {id, error: "no stream for " + kind + " (an older cached module set)"}}); return; }
    leadSec = streamObj.leadSec;
    if (plan.rate !== rate || plan.mono) post({debug: {id, message: (data.title || id) + ": console voice rendered at " + (plan.rate / 1000) + " kHz" + (plan.mono ? " mono" : "") + " to fit memory (~" + Math.round(plan.bytes / 1e6) + " MB)"}});
  }
  const tPrime = Date.now();
  const {wIn, wOut} = fadeWeights(overlap);
  const st = {
    fill: true, kind, M, R, streamObj, plan,
    C: chunkFrames, O: overlap, totalFrames: streamObj.frames, tracks: streamObj.tracks,
    gen: null, queue: [], kept: {}, frontier: 0, filled: false, adoptWanted: false, closed: false,
    wIn, wOut, everNonSilent: new Set(), leadSec,
    timing: {recv: tRecv, modules: tMods - tRecv, prime: tPrime - tMods},
  };
  streams.set(id, st);
  // previews mid-fill: a sequence chip's from its parsed song at once; none for a register chip until the SNES table below
  live = {id, kind, M, R, res: pre ? pre.res : null, rate: streamObj.sampleRate};
  const first = Math.min(st.totalFrames, chunkFrames + overlap);
  while (st.frontier < first && !st.closed) { fillSlice(st, Math.round(FILL_FIRST_SLICE_SEC * streamObj.sampleRate), first); await fillYield(); }
  if (st.closed) return;
  const tFirst = Date.now();
  st.timing.chunk = tFirst - tPrime;
  st.factor = (st.frontier / streamObj.sampleRate) / Math.max(0.001, (tFirst - tMods) / 1000);
  post({ready: {id, tracks: streamObj.tracks, seconds: streamObj.seconds, sampleRate: streamObj.sampleRate, frames: streamObj.frames, leadSec, plan, fill: true, factor: st.factor, timing: st.timing}});
  st.fillPromise = runFill(streams, id, st, post, tMods);
}
// one slice into the kept buffers (capped at `upto`)
function fillSlice(st, frames, upto = st.totalFrames) {
  const n = Math.min(frames, upto - st.frontier);
  if (n <= 0) return;
  const out = st.streamObj.render(n);
  for (const name of st.tracks) {
    const t = out[name]; if (!t) continue;
    if (t.l) { const k = st.kept[name] || (st.kept[name] = {l: new Float32Array(st.totalFrames), r: new Float32Array(st.totalFrames)}); k.l.set(t.l, st.frontier); k.r.set(t.r, st.frontier); }
    else (st.kept[name] || (st.kept[name] = new Float32Array(st.totalFrames))).set(t, st.frontier);
  }
  st.frontier += n;
}
async function runFill(streams, id, st, post, tMods) {
  const step = Math.max(1, Math.round(st.streamObj.sampleRate * CHIP_STREAMED_RENDER_CHUNK_SEC));
  serveFillQueue(st, id, post);
  while (st.frontier < st.totalFrames && !st.closed) {
    fillSlice(st, step);
    post({progress: {id, p: st.frontier / st.totalFrames, frontier: st.frontier}}); // frontier: frames rendered — the page's head start and underrun check
    serveFillQueue(st, id, post);
    await fillYield();
  }
  if (st.closed) return;
  st.filled = true;
  const fillMs = Date.now() - tMods;
  st.timing.fill = fillMs;
  // the lead the whole path takes from the finished capture, and SNES's note-preview table (a register chip: a
  // sequence chip's lead came from its parsed song before the fill, so there is nothing to check)
  let wholeLeadSec = st.leadSec;
  if (st.streamObj.capture) {
    const cap = st.streamObj.capture();
    const res = st.kind === "spc" ? {cap} : cap;
    st.capture = cap;
    try { wholeLeadSec = st.R.lead(st.M, res); } catch (err) { /* keep the prime's */ }
    if (st.kind === "spc" && st.M.spcPreviewTable && res.recon) live = {id, kind: st.kind, M: st.M, R: st.R, res: null, rate: 32000, spc: st.M.spcPreviewTable(cap, res.recon.events)};
  }
  // the whole song's silent tracks, now that they are known: the synth may voice only these (the page ignores a fill's
  // earlier sweeps — a voice that enters late is not silent)
  post({silent: {id, names: st.tracks.filter(n => !st.kept[n] || chipSilentStreamed(st.kept[n])), final: true}});
  post({filled: {id, fillMs, factor: (st.totalFrames / st.streamObj.sampleRate) / Math.max(0.001, fillMs / 1000), leadSec: st.leadSec, wholeLeadSec}});
  if (st.adoptWanted) adoptFill(streams, id, st, post);
}
// a chunk out of the kept buffers: raw frames [idx*C, idx*C+C+O), today's fades and silent-track drop
function fillChunk(st, idx) {
  const {C, O, totalFrames} = st;
  const S = idx * C, E = Math.min(S + C + O, totalFrames), len = Math.max(0, E - S);
  const outTracks = {}, transfer = [];
  for (const name of st.tracks) {
    const k = st.kept[name]; if (!k) continue;
    const t = k.l ? {l: k.l.slice(S, E), r: k.r.slice(S, E)} : k.slice(S, E);
    fadeTrack(t, st.wIn, st.wOut, idx !== 0, E < totalFrames, O);
    if (!isLiveTrack(t)) continue;
    st.everNonSilent.add(name);
    outTracks[name] = t;
    transferOf(t, transfer);
  }
  return {frames: len, tracks: outTracks, transfer};
}
function serveFillQueue(st, id, post) {
  while (st.queue.length) {
    const q = st.queue[0];
    if (q.gen !== st.gen) { st.queue.shift(); continue; }
    const E = Math.min(q.idx * st.C + st.C + st.O, st.totalFrames);
    if (E > st.frontier) return; // in order: the rest is further ahead still
    st.queue.shift();
    const chunk = fillChunk(st, q.idx);
    post({chunk: {id, gen: q.gen, idx: q.idx, frames: chunk.frames, tracks: chunk.tracks}}, chunk.transfer);
  }
}
function adoptFill(streams, id, st, post) {
  const pcm = {}, transfer = [];
  let keptBytes = 0;
  const dmcOff = st.kind === "nsf" && st.M.dmcUsed && st.capture && !st.M.dmcUsed(st.capture.apuLog); // the whole path renders dpcm only for a song that uses it
  for (const name of st.tracks) {
    const v = st.kept[name]; if (!v) continue;
    if (name === "dpcm" && dmcOff) continue;
    if (chipSilentStreamed(v)) continue;
    pcm[name] = v;
    if (v.l) { keptBytes += v.l.byteLength + v.r.byteLength; transfer.push(v.l.buffer, v.r.buffer); }
    else { keptBytes += v.byteLength; transfer.push(v.buffer); }
  }
  st.kept = {}; st.closed = true; st.queue = [];
  streams.delete(id);
  const tracks = st.tracks.filter(n => !(n === "dpcm" && dmcOff)).length;
  post({done: {id, pcm, sampleRate: st.streamObj.sampleRate, leadSec: st.leadSec, pan: {}, debug: {peakBytes: keptBytes, keptBytes, tracks, groups: Object.keys(pcm).length, timing: st.timing, fill: true}}}, transfer);
}
// {adopt: {id}}: the kept buffers to the page now, or as soon as the fill ends
export function handleAdopt(streams, data, post) {
  const st = streams.get(data.id);
  if (!st || !st.fill) { post({done: {id: data.id, error: "no fill session"}}); return; }
  if (st.filled) adoptFill(streams, data.id, st, post);
  else st.adoptWanted = true;
}

// {seek: {id, gen, idx}}: repositions for a future `want` at chunk `idx` and
// records `gen` as this session's current one — any in-flight `want` loop
// (below) for an OLDER gen notices at its next yield and cancels itself.
// Dropping the kept tail (rather than seeking the stream object right now)
// means a seek that's never followed by a `want` costs nothing.
export function handleSeek(streams, data, post) {
  const {id, gen, idx} = data;
  const st = streams.get(id);
  if (!st) return;
  st.gen = gen;
  st.nextIdx = idx;
  st.tailBuf = null;
  if (st.fill) st.queue = [];
}

// {want: {id, gen, from, to}} -> one {chunk: {...}} per idx in [from, to],
// in order. Yields to the event loop between chunks (never a long
// synchronous run) so a preview request or a seek queued mid-want is never
// starved and can take effect promptly; re-checks `gen` after every yield so
// a newer want/seek for this id (which overwrites st.gen) cancels the rest
// of this call without rendering or posting further chunks.
export async function handleWant(streams, data, post) {
  const {id, gen, from, to} = data;
  const st = streams.get(id);
  if (!st) return;
  if (st.fill) { // a fill session: behind the frontier now, ahead of it when the fill gets there (startFill)
    if (st.gen !== gen) st.queue = [];
    st.gen = gen;
    for (let idx = from; idx <= to; idx++) st.queue.push({gen, idx});
    serveFillQueue(st, id, post);
    return;
  }
  st.gen = gen;
  for (let idx = from; idx <= to; idx++) {
    if (st.gen !== gen) return; // superseded while we were yielding
    const chunk = renderChunk(st, idx);
    post({chunk: {id, gen, idx, frames: chunk.frames, tracks: chunk.tracks}}, chunk.transfer);
    if (idx < to) await new Promise(resolve => setTimeout(resolve, 0));
  }
}

const MEASURE_REST_MS = 15; // between the seconds of song: nobody waits for this one, and each second's buffers are freed before the next (a phone's memory)
// {measure: {id}} -> {loud: {id, lufs, peak, ms}}: the loudness of the WHOLE song, for a window session the page has no
// measurement for (a song too big to hold is never whole on the page, and its first seconds say nothing about the
// rest: to-do #3674), or a filled fill session the page may not adopt yet. A second stream object of the same song renders front to back, a second of song per turn, and
// only the meter's numbers are kept; the listener's own chunks are answered between the turns.
export async function handleMeasure(streams, data, post) {
  const {id} = data, st = streams.get(id);
  if (!st || st.measuring || (st.fill && !st.filled)) return;
  st.measuring = true;
  const t0 = Date.now();
  try {
    const fs = st.streamObj.sampleRate, meter = LOUD.loudMeter(fs), lead = st.leadSec || 0;
    let k0 = 0;
    const so = !st.fill ? st.mkStream() : {frames: st.totalFrames, render: n => { // a filled fill holds the whole song already
      const cut = a => a.subarray(k0, k0 + n), out = {};
      for (const [name, k] of Object.entries(st.kept)) out[name] = k.l ? {l: cut(k.l), r: cut(k.r)} : cut(k);
      k0 += n; return out; }};
    if (!(await meterAll(so, fs, lead, meter, () => MEASURE_REST_MS, () => streams.get(id) === st))) return; // another song's session took over
    post({loud: {id, ...meter.result(), ms: Date.now() - t0}});
  } catch (err) { post({debug: {id, message: "whole-song loudness failed: " + (err && err.message || err)}}); }
  finally { st.measuring = false; }
}

// a stream front to back into the meter, a second of song per turn; rest(ms the last turn took) → ms until the next one
async function meterAll(so, fs, lead, meter, rest, alive = () => true) {
  let took = 0;
  for (let at = 0; at < so.frames;) {
    await new Promise(r => setTimeout(r, rest(took)));
    if (!alive()) return false;
    const t0 = Date.now(), n = Math.min(Math.round(fs), so.frames - at), {L, R} = LOUD.loudMix(so.render(n), fs, {lead: Math.max(0, lead - at / fs)});
    meter.push(L, R);
    at += n; took = Date.now() - t0;
  }
  return true;
}
// {level: {id, kind, files, shared, own, v, bytes, libs, n, secs, rate, budget, rest}} -> {level: {id, lufs, peak, ms}} or
// {level: {id, error}}: the loudness of a song that is not playing yet (src/import/level-ahead.js), in a worker of its own.
// Rendered as it will be when it plays, never held. It rests `rest` times as long as it worked: music plays beside it.
export async function handleLevel(data, post) {
  const {id, kind, files, shared, own, v, bytes, libs, n, secs, rate, budget, rest = 1} = data, t0 = Date.now();
  try {
    const R = RUNNERS[kind];
    if (!R || !(R.streamRun || R.stream)) throw new Error("no stream for " + kind);
    const M = await loadM(files, shared, own, v), parsed = R.parse(M)(bytes, libs);
    let so, lead;
    if (R.streamRun) { // mono where the player's own session would be (startFill, startRegisterWindow)
      const B = budget || 2_000_000_000, stereo = !!R.stereo && !(R.stereoBudgetMin && B < R.stereoBudgetMin);
      const plan = planChipRender({tracks: R.channels.length, seconds: secs, sampleRate: rate, channels: stereo ? 2 : 1, budget: B, canStream: true});
      so = R.streamRun(M, parsed, n == null ? 1 : n, secs, {sampleRate: rate, monoOnly: !!R.stereo && (!stereo || (plan.mono && !plan.refuse))});
      if (!so) throw new Error("no stream for " + kind + " (an older cached module set)");
      if (so.dropHistory) so.dropHistory();
      lead = so.leadSec;
    } else {
      const res = await R.run(M, parsed, undefined, secs, () => {});
      so = R.stream(M, res, {sampleRate: rate}); lead = R.lead(M, res);
    }
    const meter = LOUD.loudMeter(so.sampleRate);
    await meterAll(so, so.sampleRate, lead || 0, meter, took => Math.max(MEASURE_REST_MS, took * rest));
    post({level: {id, ...meter.result(), ms: Date.now() - t0}});
  } catch (err) { post({level: {id, error: String(err && err.message || err)}}); }
}

// {idle: {id}} -> {silent: {id, names}}: a state-only pass (no rendering)
// reporting every track that has not produced one audible sample in any
// chunk rendered so far (the complement of everNonSilent, built for free by
// renderChunk's own per-chunk silence check).
export function handleIdle(streams, data, post) {
  const {id} = data;
  const st = streams.get(id);
  if (!st) return;
  const names = st.tracks.filter(n => !st.everNonSilent.has(n));
  post({silent: {id, names}});
}

// After a render the worker stays alive with the set loaded: a tap on a note
// asks for that ONE note through its track's instrument (Josh, 2026-09-27:
// "when I press notes on Dire Dire Docks it sounds them in our MIDI
// instrument sounds"). Sequence chips only (PS1, N64): a one-note copy of
// the parsed result, rendered by the same path; NES/GB/SNES renders come
// from a register log and have no note to re-render, so the page keeps the
// synth for those.
let live = null; // {id, kind, M, R, res, rate} of the last successful render
const streamSessions = createStreamState(); // id -> streamed-protocol session (above)
// p: {track, midi, vel, ticks, seconds, offset, tick, ppq} → {pcm: Float32Array
// | {l, r} | null, prog} | null. The one-note-copy-through-the-console's-own-
// renderer recipe lives in tools/note-preview.mjs (M.renderOneNote), shared
// with tools/sounding.mjs's capture-time pitch probe (CHIPS.psf/usf.capture
// in index.html) — both load it the way every chip helper reaches this
// worker, listed in CHIPS[kind].shared.
// offset: the track's sounding-pitch shift (tools/sounding.mjs; a captured
// track's roll pitch = the renderer's own key + offset), so `p.midi` — the
// ROLL's pitch — converts back to the key the renderer needs.
// tick/ppq: the tapped note's own roll tick and the song's ppq (index.html's
// `song.ppq`) — M.seqTickOf (tools/note-preview.mjs) turns them into the
// SEQUENCE tick the template note must be sounding at, so a tap on a later
// note in a track whose program changes mid-track (Josh's ear: FF7 "You Can
// Hear the Cry of the Planet", 2026-09-30) hears that later program instead
// of the group's first, always. `prog` on the return is the template note's
// own program/instrument (psf: `program`; usf: `inst`), for the page's
// preview cache key — undefined when no tick was given or none resolved.
export async function previewOne(live, p) {
  if (live && live.spc) { // SNES: the template note's registers + BRR through the S-DSP renderer, no render needed (tools/spc/preview.mjs)
    return live.M.previewSpcNote ? live.M.previewSpcNote(live.M.renderApu, live.spc, {track: p.track, midi: p.midi, offset: p.offset, songSec: p.songSec}) : null;
  }
  if (!live || !live.res || !live.res.result || !live.res.result.notes) return null;
  const {M, R, res, rate, kind} = live;
  if (!M.renderOneNote) return null; // an older cached module set without sounding.mjs/note-preview.mjs: no preview rather than a crash
  const key = (p.midi || 0) - (p.offset || 0);
  const at = M.seqTickOf ? M.seqTickOf(kind, res.result, p.tick, p.ppq) : undefined;
  const renderFn = (one, o) => R.render(M, {...res, result: one, seconds: o.seconds}, {sampleRate: rate, onProgress: o.onProgress});
  const pcm = await M.renderOneNote(M, kind, res.result, p.track, renderFn, {key, vel: p.vel || 100, ticks: p.ticks, seconds: p.seconds || 1.5, at});
  let prog;
  if (at != null && M.findTemplateNote) {
    const t = M.findTemplateNote(M, kind, res.result, p.track, at);
    if (t) prog = t.program != null ? t.program : t.inst;
  }
  return {pcm, prog};
}
if (typeof self !== "undefined") self.onmessage = async e => {
  if (e.data && e.data.preview) { // one note through the game's instrument, from the last render's set
    const q = e.data.preview;
    try {
      const x = live && live.id === q.id ? await previewOne(live, q) : null;
      const pcm = x ? x.pcm : null;
      const transfer = pcm ? (pcm.l ? [pcm.l.buffer, pcm.r.buffer] : [pcm.buffer]) : [];
      self.postMessage({preview: {req: q.req, pcm, sampleRate: live ? live.rate : 0, prog: x ? x.prog : undefined}}, transfer);
    } catch (err) { self.postMessage({preview: {req: q.req, pcm: null, error: String(err && err.message || err)}}); }
    return;
  }
  // Streamed protocol (docs/streamed-render-plan.md step 2) — a separate
  // message shape from the whole-render one below; dispatched first so it
  // never falls through into that path.
  if (e.data && e.data.stream) { await handleStream(streamSessions, e.data.stream, (m, t) => self.postMessage(m, t)); return; }
  if (e.data && e.data.want) { await handleWant(streamSessions, e.data.want, (m, t) => self.postMessage(m, t)); return; }
  if (e.data && e.data.seek) { handleSeek(streamSessions, e.data.seek, (m, t) => self.postMessage(m, t)); return; }
  if (e.data && e.data.measure) { await handleMeasure(streamSessions, e.data.measure, (m, t) => self.postMessage(m, t)); return; }
  if (e.data && e.data.level) { await handleLevel(e.data.level, (m, t) => self.postMessage(m, t)); return; }
  if (e.data && e.data.idle) { handleIdle(streamSessions, e.data.idle, (m, t) => self.postMessage(m, t)); return; }
  if (e.data && e.data.adopt) { handleAdopt(streamSessions, e.data.adopt, (m, t) => self.postMessage(m, t)); return; }
  const {id, kind, files, shared, own, v, bytes, libs, n, secs, rate, budget, title} = e.data;
  const post = m => self.postMessage(Object.assign({id}, m));
  const tRecv = Date.now(); // the wait's phases, for the page's first-sound line (chip.js chipLogWait)
  try {
    const R = RUNNERS[kind];
    if (!R) throw new Error("no worker runner for " + kind);
    const M = await loadM(files, shared, own, v); // retries once on a failed import (Aeon Battle crash, 2026-09-30) — see loadM's own comment
    if (!M.renderApu && !M.renderSpu && !M.renderN64) throw new Error("no renderer for " + kind);
    const tMods = Date.now();
    const parsed = R.parse(M)(bytes, libs);
    const res = await R.run(M, parsed, n, secs, p => post({progress: p * 0.3}));
    const tRun = Date.now();
    const leadSec = R.lead(M, res);
    // SNES: keep a compact per-note register table (tools/spc/preview.mjs) so a
    // note preview works from here on — during the render below too, since the
    // worker answers messages between its slices — without holding the DSP log
    if (kind === "spc" && M.spcPreviewTable) {
      live = {id, kind, M, R, res: null, rate: 32000, spc: M.spcPreviewTable(res.cap, res.recon.events)};
      res.recon = null;
    }
    // memory budget (planChipRender, above): the render's OWN sample rate/
    // channels, decided before it allocates anything — mirrors index.html's
    // inline path exactly (the worker can't call the page's copy)
    const tracks = chipEstimateTracksW(R, res, M);
    const canStream = !!R.stream;
    const stereo = !!R.stereo && !(R.stereoBudgetMin && (budget || 2_000_000_000) < R.stereoBudgetMin);
    const plan = planChipRender({tracks, seconds: secs, sampleRate: rate, channels: stereo ? 2 : 1, budget: budget || 2_000_000_000, canStream});
    if (plan.refuse) throw new Error("too big for this device's memory: " + Math.round(plan.bytes / 1e6) + " MB");
    if (plan.rate !== rate || plan.mono) post({debug: (title || id) + ": console voice rendered at " + (plan.rate / 1000) + " kHz" + (plan.mono ? " mono" : "") + " to fit memory (~" + Math.round(plan.bytes / 1e6) + " MB)"});
    let pcm, pan, transfer, peakBytes, keptBytes, outRate, groups;
    if (canStream) { // chunk by chunk, straight into the kept buffers (2026-09-30: peak ≈ kept + one chunk, not ~3x — see renderStreamed's own comment)
      const out = await renderStreamed(M, R, res, {sampleRate: plan.rate, plan, onProgress: p => post({progress: 0.3 + p * 0.7})});
      ({pcm, pan, transfer, peakBytes, keptBytes, groups} = out); outRate = out.sampleRate;
    } else {
      const r = await R.render(M, res, {sampleRate: plan.rate, monoOnly: !!R.stereo && !stereo, onProgress: p => post({progress: 0.3 + p * 0.7})});
      const isPcm = x => x instanceof Float32Array || !!(x && x.l instanceof Float32Array && x.r instanceof Float32Array); // mono, or a stereo pair from a renderer that pans
      const names = R.channels || Object.keys(r).filter(k => isPcm(r[k]));
      ({pcm, pan, transfer, peakBytes, keptBytes} = tallyChipRender(r, names, plan)); outRate = r.sampleRate; groups = names.length;
    }
    if (kind !== "spc") live = (kind === "psf" || kind === "psf2" || kind === "usf") ? {id, kind, M, R, res, rate: plan.rate} : null; // kept for note previews (spc's was kept before the render, above)
    const timing = {recv: tRecv, modules: tMods - tRecv, emulate: tRun - tMods, render: Date.now() - tRun};
    post({done: {pcm, sampleRate: outRate, leadSec, pan, debug: {peakBytes, keptBytes, tracks, groups, timing}}}, transfer);
  } catch (err) { post({error: String(err && err.message || err)}); }
};
