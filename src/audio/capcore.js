// src/audio/capcore.js (layer 3, imports nothing) — a chip capture with no page in it: the emulate → events →
// loop/trim → tempo fit → snap → MIDI recipe (captureTrackCore) and each kind's capture hooks (CAP_KINDS: parse,
// run, hits, midiOpts, a sequence chip's own capture). The page's CHIPS table spreads CAP_KINDS into its entries and
// capture.js's captureChipTrack calls captureTrackCore, so the page and tools/capture-worker.mjs (which imports this
// file by URL — no S, no DOM, no localStorage may ever be reached from here) run one copy of the code, and a capture
// made in the worker is byte for byte the page's (tests/capture-worker.test.mjs against tests/fixtures/capture-golden.json).
export const PSX_SOUNDING_ON = false;
// a PSF/PSF2/USF [TAG]'s track= (and disc=) in the shape SPC's extended ID666 gives chipTagTrack: the soundtrack's
// place orders a set whose files are named by title only. "3", "03", "3/24" all read as 3; none or 0 = no number.
export function psfTrackExt(t) { const n = parseInt(t && t.track, 10); return n > 0 ? {ext: {ostTrack: n, ostDisc: parseInt(t.disc, 10) || 0}} : {}; }
// The shared back half of a Sony SEQ-shaped capture (PS1 SEQ/AKAO, PS2 SQ):
// sounding-pitch offsets rendered through the console's own renderSpu (held
// behind PSX_SOUNDING_ON), the MIDI, and the song's length and loop bars from
// its tempo map. renderOne(one, o) renders a one-note result for the offsets.
export async function sonySeqCapture(M, kind, result, rate, renderOne, onProgress, extraWarnings) {
  const groups = M.channelGroups(result);
  const offsets = !PSX_SOUNDING_ON ? {} : await M.soundingOffsets(groups, (g, key) => M.renderOneNote(
    M, kind, result, g.name, renderOne, {key, vel: 100, ticks: 100000, seconds: 1, sampleRate: rate}
  ), {sampleRate: rate});
  const shiftWarnings = M.applySoundingOffsets(groups, offsets, "pitch");
  if (onProgress) onProgress(0.7);
  const bytes = M.makeMidi(result, {offsets});
  const sq = result.seq, ppq = sq.ppq;
  const tm = sq.tempoMap && sq.tempoMap.length ? sq.tempoMap : [{tick: 0, usq: 500000}];
  const secAt = tick => { let sec = 0; for (let i = 0; i < tm.length; i++) { const next = i + 1 < tm.length ? Math.min(tm[i + 1].tick, tick) : tick; if (next > tm[i].tick) sec += (next - tm[i].tick) / ppq * tm[i].usq / 1e6; if (tick <= (i + 1 < tm.length ? tm[i + 1].tick : Infinity)) break; } return sec; };
  const endTick = Math.max(sq.loop ? sq.loop.end : 0, ...result.notes.map(n => n.endTick || n.tick));
  // bar and beat in 4/4 whatever meter the file names: that is the ruler a captured song opens on, and its notes are read
  // on it (to-do #4298: counted in the file's 3/4, a song came back a third too far on). To the tick: a loop that starts
  // off the 16ths repeats in time.
  const bq = tick => { const b = tick / ppq, bar = Math.floor(b / 4); return [bar + 1, +(b - bar * 4 + 1).toFixed(4)]; };
  // a passage that is repeated a number of times, with more of the song after it, is not where the song comes round
  const loops = !!sq.loop && !(sq.loop.count > 0 && sq.loop.count < 127 && result.notes.some(n => n.tick > sq.loop.end));
  if (onProgress) onProgress(1);
  // from the start: no note says where it comes round, the length does, and a last note may ring on over it
  return {bytes, bpm: Math.round(6e7 / tm[0].usq * 100) / 100, secs: secAt(loops && !(sq.loop.start > 0) ? sq.loop.end : endTick), looped: loops, snapped: true,
          loopAnchor: loops && sq.loop.start > 0 ? bq(sq.loop.end) : null, loopTarget: loops && sq.loop.start > 0 ? bq(sq.loop.start) : null,
          warnings: [...(sq.warnings || []), ...shiftWarnings, ...extraWarnings]};
}
export const PSF_MAX_BYTES = 64 * 1024 * 1024; // far over any console's memory: a damaged or planted file that unpacks without end stops here
export function psfInflater() { // a PSF program is zlib-deflated: the browser's inflater, or null (node:zlib in the vm tests)
  return typeof DecompressionStream !== "undefined" && typeof Response !== "undefined" && typeof Blob !== "undefined"
    ? async b => {
      const rd = new Blob([b]).stream().pipeThrough(new DecompressionStream("deflate")).getReader(), parts = [];
      let n = 0;
      for (;;) {
        const {done, value} = await rd.read();
        if (done) break;
        n += value.length;
        if (n > PSF_MAX_BYTES) { rd.cancel().catch(() => {}); throw new Error("unpacks to more than a song can hold"); }
        parts.push(value);
      }
      const out = new Uint8Array(n);
      let at = 0;
      for (const p of parts) { out.set(p, at); at += p.length; }
      return out;
    }
    : null;
}
// how long a capture may run: a console whose loop is searched, and one whose file states its length (a Super Nintendo song;
// 300 cut the long endings and battles in the middle, to-do #4298). Seconds.
export const CAP_MOST_SEC = 300, TAGGED_MOST_SEC = 900;
export const taggedSecs = len => Math.max(12, Math.min(TAGGED_MOST_SEC, Math.ceil(len + 1)));
// a song whose loop is searched: room for two passes of the length its list gives, and never less than that length
export const searchedSecs = len => Math.max(12, Math.min(Math.max(CAP_MOST_SEC, Math.min(TAGGED_MOST_SEC, Math.ceil(len + 2))), Math.ceil(len * 2.5 + 4)));
export const NO_LOOP_CAP_SEC = 150; // a capture that found no loop and whose file states no length ends here (game-music-emu's default play length)
export async function captureTrackCore(spec, M, nsf, track, seconds, onProgress, statedSecs = 0, stage = (name, f) => f()) { // spec: the kind's hooks (CAP_KINDS[kind], or the page's CHIPS[kind] — the same functions); stage: impStage on the page
  // async runner yields to the event loop — a 300s emulation as one sync
  // block froze the tab long enough for iOS Safari's watchdog to force a
  // reload, killing the whole import mid-run (Josh, 2026-08-16)
  // NO sync fallback: a long sync run freezes the tab until Safari's
  // watchdog force-reloads it — an honest error beats a dead page
  const run = spec.run(M);
  if (!run || !M.detectLoopAsync) throw new Error("pipeline update still deploying — close the import panel and retry in a minute");
  const res = await stage("emulate", () => run(nsf, track, seconds, onProgress));
  const {apuLog, frames, frameSec} = res;
  // a chip whose runner already reconstructed (SPC) hands its events over; NES and Game Boy reconstruct here, on
  // the yielding twin their reconstruct carries (tools/nsf/notes.mjs) — one block per song otherwise
  let events = res.events || await stage("reconstruct", () => M.reconstruct.yielding ? M.reconstruct.yielding(apuLog, frames, frameSec) : M.reconstruct(apuLog, frames, frameSec));
  if (!events.length) return null; // silent slot (SFX banks have them)
  let t0 = Infinity; // a loop, not Math.min(...events): spreading every event as an argument overflows the stack on a long song
  for (const ev of events) if (ev.startFrame < t0) t0 = ev.startFrame;
  events = events.map(ev => ({...ev, startFrame: ev.startFrame - t0, endFrame: ev.endFrame - t0}));
  if (onProgress && !spec.tagged) onProgress("scan"); // emulation done — the loop scan is its own beacon phase
  let loop = spec.tagged ? null : await stage("loop", () => M.detectLoopAsync(events, frames - t0, null)); // yielding twin: the sync scan froze the tab post-100%; a tagged set's length is the tag's
  // The file's own length is the longest the song may be (Josh #1923: MM6 Ending (Knight Man), stated 23.5 s, came out
  // 285 s — the driver drums on after the tune for as long as it is called). A loop whose intro + one pass runs past it
  // is not the song's loop; a song with no loop ends there. A second of slack for the stated time's rounding.
  const statedFrames = statedSecs > 0 && !spec.tagged ? Math.round((statedSecs + 1) / frameSec) : 0;
  if (loop && statedFrames && loop.keep > statedFrames) loop = null;
  let keptFrames = frames - t0;
  if (loop) { // trim to intro + one pass, timing backported from later passes
    events = M.backportTiming(events, loop.period);
    keptFrames = loop.keep;
    // every onset up to the cut (keep), not just up to `onsets`: when a tail rings past `onsets`, keep sits later and the
    // loop played is [keep - period, keep) — the onsets between are the next pass's, and the chip plays them there
    // (Bloody Tears: pulse onsets from bar 20 beat 3 on were heard every pass and never drawn, Josh 2026-12-03)
    events = events.filter(ev => ev.startFrame < loop.keep - 3)
      .map(ev => ({...ev, endFrame: Math.min(ev.endFrame, keptFrames)}));
  } else if (!spec.tagged && M.trimSustainedTail) {
    // no loop found: the capture ran to its seconds ceiling, but the driver
    // may have stopped changing anything long before that — a jingle under a
    // bar, held out by a re-attacked tail note (Zelda NES tracks 5-7, Josh
    // 2026-09-29: 1 beat of music, then $4000-$4017 rewritten unchanged
    // every frame for 37 more beats). Cut the dead tail to a ~1s ring-out;
    // any register actually differing anywhere keeps the window live.
    const changedAt = M.lastRegisterChangeFrame(apuLog, frames) - t0;
    const trimmed = M.trimSustainedTail(events, keptFrames, changedAt, Math.round(1 / frameSec));
    events = trimmed.events;
    keptFrames = trimmed.frames;
  }
  // no loop, no stated length, no stated loop point: the capture's 300 s window is not the song's length (Josh #1927,
  // "many songs run 4-5 minutes"). A chip player's usual default stands in: NO_LOOP_CAP_SEC, then the player's fade.
  const capFrames = statedFrames || (!loop && !spec.tagged && res.loopFrame == null ? Math.round(NO_LOOP_CAP_SEC / frameSec) : 0);
  if (!loop && capFrames && keptFrames > capFrames) {
    keptFrames = capFrames;
    events = events.filter(ev => ev.startFrame < keptFrames).map(ev => ev.endFrame > keptFrames ? {...ev, endFrame: keptFrames} : ev);
  }
  // the sample channel's hits (NES DPCM): read from the same log, then given
  // the timing the notes above settled — shifted by their t0, backported and
  // cut at their loop or tail — and kept out of t0, the loop scan, the tempo
  // fit and the snap gate, so a song that gains a dpcm track keeps every bar
  // and every other track where it was (capture v2, fidelity audit §8)
  const hitsOf = spec.hits && spec.hits(M);
  let hits = hitsOf ? hitsOf(apuLog, frames, frameSec).map(h => ({...h, startFrame: h.startFrame - t0, endFrame: h.endFrame - t0})).filter(h => h.startFrame >= 0) : [];
  if (hits.length) {
    if (loop) hits = M.backportTiming(hits, loop.period);
    const until = loop ? loop.keep - 3 : keptFrames;
    hits = hits.filter(h => h.startFrame < until).map(h => ({...h, endFrame: Math.min(h.endFrame, keptFrames)})).filter(h => h.endFrame > h.startFrame);
  }
  // tempo, snap or raw timing, and a tempo map for a driver that changes its own speed: decided in one place
  // (tools/nsf/notes.mjs fitTiming, which hands the thread back on a time budget)
  const {bpm, sure, snap, tempoMap, shifts} = await stage("fit", () => M.fitTiming(events, frameSec));
  const statedLoop = !loop && res.loopFrame != null && res.loopFrame > t0 ? res.loopFrame - t0 : null; // a log format (VGM) states its loop point; no scan needed
  // the runner's own warnings (SPC: a root that fell back to the default) and any note the MIDI could not hold
  const warnings = [...(res.warnings || [])];
  const bytes = await stage("midi", () => (M.makeMidi.yielding || M.makeMidi)(hits.length ? events.concat(hits) : events, {bpm, tempoMap, tsNum: 4, tsDen: 4, frameSec, snap, ...spec.midiOpts(M), warnings})); // the yielding twin (tools/nsf/midi-write.mjs)
  const beatsAt = f => tempoMap ? M.beatsAtFrame(tempoMap, f, frameSec) : f * frameSec * bpm / 60; // a frame's beat, through the tempo map when there is one
  const backBeats = loop ? beatsAt(loop.keep - loop.period) : statedLoop != null ? beatsAt(statedLoop) : 0;
  const bq = beats => { // beats-from-zero -> [bar, beat] on the 16th grid (4/4 until re-barred)
    const qb = Math.round(beats * 4) / 4;
    return [Math.floor(qb / 4) + 1, qb - Math.floor(qb / 4) * 4 + 1];
  };
  const loops = !!loop || statedLoop != null;
  return {bytes, bpm: tempoMap ? +tempoMap[0].bpm.toFixed(2) : bpm, secs: keptFrames * frameSec, looped: loops, snapped: snap, tempoSure: sure, tempoShifts: shifts, // sure false: the music did not say its tempo; shifts: it changes on the way (fitTiming)
          ...(tempoMap ? {tempoMap: tempoMap.map(k => +k.bpm.toFixed(2))} : {}),
          loopAnchor: loops && backBeats > 0.4 ? bq(beatsAt(keptFrames)) : null,
          loopTarget: loops && backBeats > 0.4 ? bq(backBeats) : null, ...(warnings.length ? {warnings} : {})};
}
// Each kind's capture hooks (moved verbatim from src/audio/chip.js's CHIPS, which spreads them back in).
export const CAP_KINDS = {
  nsf: {
        // hits: the sample channel's notes (DPCM, notes.mjs dpcmHits) — added
        // after the capture's timing is settled, so they never move a bar
        hits: M => M.dpcmHits,
        parse: M => M.parseNSF, run: M => M.runNSFAsync, midiOpts: () => ({})},
  gbs: {
        parse: M => M.parseGBS, run: M => M.runGBSAsync, midiOpts: M => ({chans: M.GB_CHANNELS, drum: M.gbNoiseDrum, shape: M.GB_SHAPE})}, // GB_SHAPE: capture v2 writes envelope falls as well as rises
  spc: {tagged: true,
        parse: M => M.parseSPC,
        run: M => async (spc, n, seconds, onProgress) => {
          const cap = await M.runSPCAsync(spc, seconds, onProgress);
          const r = M.reconstructAsync ? await M.reconstructAsync(cap, {}) : M.reconstruct(cap, {}); // the yielding twin: one block of 2-3 s on a phone otherwise (tools/spc/notes.mjs)
          const k = 5; // 2 ms ticks → 10 ms frames (SNES capture v2's series ride along — spcRebin)
          const events = M.spcRebin(r.events, k);
          return {apuLog: cap, frames: Math.round(r.frames / k), frameSec: r.frameSec * k, events, warnings: r.warnings};
        },
        midiOpts: M => ({volMax: 127, shape: M.SPC_SHAPE})},
  vgm: {tagged: true,
        parseAsync: M => async bytes => { const v = M.parseVGM(await M.inflateVGM(bytes)); const g = v.gd3 || {}; v.name = g.track || ""; v.game = g.game || ""; v.artist = g.author || ""; v.tags = {seconds: Math.max(1, Math.round((v.endSample || v.totalSamples || 0) / 44100))}; return v; },
        parse: M => () => { throw new Error("VGM parses asynchronously"); },
        run: M => async (vgm, n, seconds, onProgress) => {
          const raw = M.reconstruct(vgm, {});
          const k = 441; // 44100 Hz samples → 10 ms frames
          const events = raw.filter(e => e.midi != null || e.drum != null).map(e => { const a = Math.round(e.startFrame / k); const o = {channel: e.channel, startFrame: a, endFrame: Math.max(a + 1, Math.round(e.endFrame / k)), midi: e.midi == null ? 0 : Math.round(e.midi), vol: e.vel == null ? 100 : e.vel}; if (e.velEnd != null) o.volEnd = e.velEnd; if (e.drum != null) o.drum = e.drum; return o; });
          if (onProgress) onProgress(1);
          const endSample = vgm.endSample || vgm.totalSamples || 0;
          return {apuLog: null, frames: Math.round(endSample / k), frameSec: k / 44100, events, loopFrame: vgm.loopSample != null && vgm.loopSamples ? Math.round(vgm.loopSample / k) : null};
        },
        midiOpts: () => ({volMax: 127})},
  psf: {tagged: true,
        parseAsync: M => async (bytes, name) => { const psf = M.parsePSF(bytes); const t = psf.tags || {}; const len = /^(\d+):(\d+)/.exec(t.length || ""); return {psf, fileName: name, bytes, name: t.title || "", game: t.game || "", artist: t.artist || "", credit: psf.credit || "", libs: psf.libs || [], tags: {seconds: len ? +len[1] * 60 + +len[2] : 0}, ...psfTrackExt(t)}; },
        capture: async (M, parsed, secs, onProgress, sess) => {
          const inflate = psfInflater(); // no browser inflater (the vm tests): loadPSFChain falls back to node:zlib
          const readLib = n => { const f = M.libLookup(sess && sess.libs, n); if (!f) throw new Error("this song needs its library file " + n + " — pick it together with the songs"); return f.bytes; };
          const chain = await M.loadPSFChain(parsed.bytes, readLib, {name: parsed.fileName, inflate});
          const {ram, ranges} = M.assembleRam(chain);
          if (onProgress) onProgress(0.4);
          const song = M.psfSong(ram, ranges, parsed.fileName); // the same resolver the render uses
          const result = song.result;
          // sounding-pitch offsets (2026-09-28): some instruments' samples were
          // recorded an octave — occasionally two — from the key the composer
          // typed, so the console sounds a different pitch than the roll shows
          // (tools/n64/INTEGRATION.md §9.3/§9.6; Josh: "the roll should show the
          // sounding pitch"). One held-note render per non-kit group, through
          // the same renderSpu the console audio uses; kit groups never shift.
          // HELD for PlayStation (2026-09-28): the N64 offsets were checked
          // against a real player (lazyusf2); no PS1 player runs here without a
          // Sony BIOS, so these are measured against OUR renderer only. Until
          // Josh's ear confirms that renderer's octave (Cry of the Planet vs a
          // recording), PS1 captures keep the written pitch — flip
          // PSX_SOUNDING_ON once confirmed.
          return sonySeqCapture(M, "psf", result, 44100, (one, o) => M.renderSpu(one, {sampleRate: o.sampleRate, onProgress: o.onProgress, ram, table: song.table || null, bank: song.bank || null, keepSeconds: o.seconds}), onProgress, []);
        }},
  psf2: {tagged: true,
        parseAsync: M => async (bytes, name) => { const psf = M.parsePSF2(bytes); const t = psf.tags || {}; const len = /^(\d+):(\d+)/.exec(t.length || ""); return {psf, fileName: name, bytes, name: t.title || "", game: t.game || "", artist: t.artist || "", credit: psf.credit || "", libs: psf.libs || [], tags: {seconds: len ? +len[1] * 60 + +len[2] : 0}, ...psfTrackExt(t)}; },
        capture: async (M, parsed, secs, onProgress, sess) => {
          const inflate = psfInflater(); // ps2/psf2.mjs's own default (node:zlib) covers the vm tests when this is null
          const readLib = n => { const f = M.libLookup(sess && sess.libs, n); if (!f) throw new Error("this song needs its library file " + n + " — pick it together with the songs"); return f.bytes; };
          const chain = await M.loadPSF2Chain(parsed.bytes, readLib, {name: parsed.fileName, inflate});
          const files = M.mergePSF2(chain);
          const mini = chain.find(s => s.name === parsed.fileName);
          if (onProgress) onProgress(0.3);
          const song = await M.ps2Song(files, mini, {inflate});
          const result = song.result;
          // the SAME sounding-pitch flag as PS1 (PSX_SOUNDING_ON), held off pending the same ear check
          return sonySeqCapture(M, "psf2", result, 48000, (one, o) => M.renderSpu(one, {sampleRate: o.sampleRate, onProgress: o.onProgress, keepSeconds: o.seconds}), onProgress, song.warnings || []);
        }},
  usf: {tagged: true,
        parseAsync: M => async (bytes, name) => { const u = M.parseUSF(bytes); const t = u.tags || {}; const len = /^(\d+):(\d+)/.exec(t.length || ""); return {usf: u, fileName: name, bytes, name: t.title || "", game: t.game || "", artist: t.artist || "", credit: u.credit || "", libs: u.libs || [], tags: {seconds: len ? +len[1] * 60 + +len[2] : 0}, ...psfTrackExt(t)}; },
        capture: async (M, parsed, secs, onProgress, sess, log) => { // log: where the diagnostic line goes (the page's ⚠ list; the worker posts it)
          const libs = Object.values(sess && sess.libs || {}); // the lib objects persist across captures, so their parse is cached on them
          const set = M.loadUSF([{name: parsed.fileName, bytes: parsed.bytes, parsed: parsed.usf}, ...libs]);
          if (onProgress) onProgress(0.3);
          const {game, id, seq, res, present} = M.sequenceOfSet(set);
          // sounding-pitch offsets (2026-09-28), same as the PS1 path: EAD's
          // Title Theme inst 3/4 and Cave Dungeon inst 0/6/7, Rare's
          // keyBase-shifted programs (tools/n64/INTEGRATION.md §9.3/§9.6/§10.6)
          // — a held note per non-kit channel through the game's own bank/font
          // (renderN64, which dispatches to renderRare for a Rare driver),
          // before the MIDI is written. Kit groups never shift.
          const groups = M.channelGroups(res, {tsNum: 4, tsDen: 4});
          const offsets = await M.soundingOffsets(groups, (g, key) => M.renderOneNote(
            M, "usf", res, g.name,
            (one, o) => M.renderN64(one, {set, banks: seq.banks, sampleRate: o.sampleRate, onProgress: o.onProgress, keepSeconds: o.seconds, meter: {tsNum: 4, tsDen: 4}}),
            {key, vel: 100, ticks: 100000, seconds: 1, sampleRate: 32000}
          ), {sampleRate: 32000});
          const shiftWarnings = M.applySoundingOffsets(groups, offsets, "midi");
          if (onProgress) onProgress(0.6);
          // N64 capture v2: the envelope each note is held under (the game's own bank/font ADSR, Rare's
          // sound envelopes) becomes its volume shape; a rip whose bank cannot be read writes none
          let envelopes = null;
          try { envelopes = M.noteEnvelopes(res, {set, banks: seq.banks}); } catch (e) { (res.warnings || (res.warnings = [])).push("no volume shapes: " + (e && e.message || e)); }
          const bytes = M.toMidi(res, {tsNum: 4, tsDen: 4, offsets, envelopes});
          const tpb = res.ticksPerBeat || 48;
          { // diagnostic (2026-09-27: the iPad scrambles Mario 64 while the Mac, running this same code, does not): the facts of this capture, into ⚠ so Copy all carries them
            let cov = 0; for (let i = 0; i < present.length; i++) cov += present[i];
            const nn = (res.notes || []).length, chs = [...new Set((res.notes || []).map(n => n.ch))].join(" ");
            const line = "usf " + parsed.fileName + ": game " + (game ? game.id || game.abi : "?") + " seq " + id + " @" + (seq.rom != null ? "rom " + seq.rom.toString(16) : "ram") + " " + seq.size + "B cov " + cov +
                         " → " + nn + " notes ch[" + chs + "] tpb " + tpb + " ticks " + (res.ticks ?? res.endTick ?? "?") + " " + (res.seconds || 0).toFixed(1) + "s tempo " + (res.tempos && res.tempos[0] ? res.tempos[0].bpm : "?") + (res.loop ? " loop@" + res.loop.tick : " noloop") + " midi " + bytes.length + "B";
            if (typeof log === "function") log(line);
          }
          const bq = tick => { const b = tick / tpb; return [Math.floor(b / 4) + 1, Math.round((b - Math.floor(b / 4) * 4) * 4) / 4 + 1]; };
          const loops = !!res.loop;
          // a song that repeats from its start has no loop note: its length says where (a part that does not repeat can run on past it)
          let length = res.seconds;
          if (loops && !(res.loop.tick > 0) && res.tempos && res.tempos.length) {
            let at = 0;
            res.tempos.forEach((t, i) => { const to = Math.min(res.loop.at, i + 1 < res.tempos.length ? res.tempos[i + 1].tick : Infinity); if (to > t.tick) at += (to - t.tick) / tpb * 60 / t.bpm; });
            if (at > length * 0.8) length = at; // far less: that loop is one part's, and the others play on
          }
          const warnings = [];
          if (res.truncated) warnings.push("stopped at the length cap");
          if (res.selfModified) warnings.push("the sequence rewrites itself while playing");
          if (res.ioReads) warnings.push("reads the game's io ports (" + res.ioReads + "×) — the game would steer this song");
          if (res.stubbed && res.stubbed.length) warnings.push("sound-shaping ops ignored: " + res.stubbed.join("; "));
          for (const w of res.warnings || []) warnings.push(w); // toMidi's kit guess: which drum index became which GM drum
          for (const w of shiftWarnings) warnings.push(w);
          if (onProgress) onProgress(1);
          return {bytes, bpm: res.tempos && res.tempos[0] ? res.tempos[0].bpm : 120, secs: length, looped: loops, snapped: true,
                  loopAnchor: loops && res.loop.tick > 0 ? bq(res.loop.at) : null, loopTarget: loops && res.loop.tick > 0 ? bq(res.loop.tick) : null, warnings};
        }},
};
