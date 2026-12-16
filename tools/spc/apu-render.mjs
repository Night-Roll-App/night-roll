// S-DSP sample renderer: the captured DSP write log (the same dspLog the
// note reconstructor reads) played through the SNES sound chip's own voice
// pipeline — BRR streaming with loop/END, the chip's 4-point Gaussian
// interpolation (its 512-entry ROM table, embedded below: the low-pass
// roll-off that is most of "the SNES sound"), 14-bit PITCH with pitch
// modulation from the previous voice, ADSR/GAIN envelopes at 32 kHz, the
// 15-bit noise LFSR, per-voice VOL and main MVOL. Third in the family of
// tools/nsf/apu-render.mjs and tools/gbs/apu-render.mjs: the chip's own
// sound, not sample players approximating it.
//
// renderApu(capture, {sampleRate, onProgress, keepSamples, stereo, echo})
//   -> {voice0..voice7: Float32Array | {l, r}, sampleRate, seconds}
// capture is runSPC/runSPCAsync's result. One output per voice so the app's
// mute/solo gain nodes keep working. stereo: true (the app and the chip
// worker) returns each voice as its {l, r} pair — VOL L/R and MVOL as the
// chip outputs them, scaled by 1/sqrt 2 so a centred voice is exactly as
// loud as its old mono fold played through a centred panner; a "surround"
// voice (VOL L and R of opposite sign: Super Mario World "Overworld" voice
// 4) keeps its inverted phase instead of cancelling to silence in the
// fold. Without it the old mono fold, (L + R) / 2 (tools and tests). Rendered
// at the chip's 32 kHz, then linearly resampled to sampleRate.
//
// Faithful (per blargg's SPC_DSP.cpp, Anomie's S-DSP doc, fullsnes — see
// RESEARCH.md §3 and §6): BRR decode arithmetic (brr.mjs), the Gaussian
// table and its >>11 / int16-wrap / clamp / &~1 arithmetic, envelope step
// rules and rate periods (dsp-state.mjs), KOFF release, END/LOOP handling,
// the noise LFSR and its rate clock, PMON's (OUTX >> 5) × pitch >> 10 term,
// VOL/MVOL >> 7 scaling with 16-bit clamps, FLG mute and soft reset, and
// the echo unit (echo: false turns it off): EON voices' VOL-scaled output
// summed into a ring of EDL × 2 KB (latched when the ring wraps, EDL 0 = one
// frame), read back >> 1 into an 8-tap FIR (FIR0 on the oldest sample; taps
// 0-6 summed and int16-wrapped, tap 7 added and clamped, &~1), returned at
// EVOL, fed back at EFB, written unless FLG bit 5; FLG bit 6 mutes the
// output after the echo, as on the chip.
// Approximate, on purpose: KON acts on the sample of its write (the chip
// polls KON every 2 samples and starts BRR decoding 5 samples later);
// envelope rate counters run per voice from KON, not from the chip's
// shared phase counter (dsp-state.mjs's documented ≤ one-period skew);
// a one-shot's envelope is zeroed when its END block finishes rather than
// when the chip pre-reads that block's header (~12 samples earlier); the
// resampler is linear; per-voice buffers cannot reproduce clipping of the
// SUMMED main output (each voice clamps on its own). The echo runs one ring
// PER VOICE, fed by that voice alone: the chip's echo is linear apart from
// its clamps and low-bit rounding, so the eight lines sum to the chip's one
// within a few LSB (and to the clamp on loud mixes), and a muted or soloed
// voice takes its own echo with it. The rings are the renderer's own, not
// ARAM at ESA×$100: with FLG bit 5 set the chip would read back whatever
// that RAM holds, here a ring that is not written reads back what it last
// held (zero from the start). A line whose ring and input have gone quiet
// (every value within ±4) stops and is cleared, so it costs nothing after
// its tail.
// BRR data comes from the END-of-capture RAM (what runSPC returns): a
// driver that streams or rewrites sample memory mid-song (rare — none of
// the five Square/Nintendo sets) renders the final contents for the whole
// capture; a fill session (createSpcStream, below) reads it live, about one
// slice ahead of the sample rendered — identical for those sets, and its tests
// compare on fixtures that never rewrite samples. Voices mid-note at dump time without a KON bit stay silent, as
// in every SPC player (the dumped KON is replayed at sample 0 by spc.mjs).
import { microYield } from "../nsf/nsf.mjs";
import { decodeBlock } from "./brr.mjs";
import { DspVoices, RATE_PERIOD, OFF } from "./dsp-state.mjs";

export const DSP_RATE = 32000;

// The S-DSP's Gaussian interpolation ROM (512 × 11-bit), as tabulated by
// Anomie and blargg (SPC_DSP.cpp `gauss[]`; fullsnes "DSP Gaussian
// Interpolation"). For a fractional position f (0-255) the four weights
// are GAUSS[255-f], GAUSS[511-f], GAUSS[256+f], GAUSS[f] on the four
// newest decoded samples, oldest first; they sum to ~2048 (2049 at f = 0,
// hence the int16 wrap the chip applies after the third term).
export const GAUSS = Int16Array.from([
     0,   0,   0,   0,   0,   0,   0,   0,   0,   0,   0,   0,   0,   0,   0,   0,
     1,   1,   1,   1,   1,   1,   1,   1,   1,   1,   1,   2,   2,   2,   2,   2,
     2,   2,   3,   3,   3,   3,   3,   4,   4,   4,   4,   4,   5,   5,   5,   5,
     6,   6,   6,   6,   7,   7,   7,   8,   8,   8,   9,   9,   9,  10,  10,  10,
    11,  11,  11,  12,  12,  13,  13,  14,  14,  15,  15,  15,  16,  16,  17,  17,
    18,  19,  19,  20,  20,  21,  21,  22,  23,  23,  24,  24,  25,  26,  27,  27,
    28,  29,  29,  30,  31,  32,  32,  33,  34,  35,  36,  36,  37,  38,  39,  40,
    41,  42,  43,  44,  45,  46,  47,  48,  49,  50,  51,  52,  53,  54,  55,  56,
    58,  59,  60,  61,  62,  64,  65,  66,  67,  69,  70,  71,  73,  74,  76,  77,
    78,  80,  81,  83,  84,  86,  87,  89,  90,  92,  94,  95,  97,  99, 100, 102,
   104, 106, 107, 109, 111, 113, 115, 117, 118, 120, 122, 124, 126, 128, 130, 132,
   134, 137, 139, 141, 143, 145, 147, 150, 152, 154, 156, 159, 161, 163, 166, 168,
   171, 173, 175, 178, 180, 183, 186, 188, 191, 193, 196, 199, 201, 204, 207, 210,
   212, 215, 218, 221, 224, 227, 230, 233, 236, 239, 242, 245, 248, 251, 254, 257,
   260, 263, 267, 270, 273, 276, 280, 283, 286, 290, 293, 297, 300, 304, 307, 311,
   314, 318, 321, 325, 328, 332, 336, 339, 343, 347, 351, 354, 358, 362, 366, 370,
   374, 378, 381, 385, 389, 393, 397, 401, 405, 410, 414, 418, 422, 426, 430, 434,
   439, 443, 447, 451, 456, 460, 464, 469, 473, 477, 482, 486, 491, 495, 499, 504,
   508, 513, 517, 522, 527, 531, 536, 540, 545, 550, 554, 559, 563, 568, 573, 577,
   582, 587, 592, 596, 601, 606, 611, 615, 620, 625, 630, 635, 640, 644, 649, 654,
   659, 664, 669, 674, 678, 683, 688, 693, 698, 703, 708, 713, 718, 723, 728, 732,
   737, 742, 747, 752, 757, 762, 767, 772, 777, 782, 787, 792, 797, 802, 806, 811,
   816, 821, 826, 831, 836, 841, 846, 851, 855, 860, 865, 870, 875, 880, 884, 889,
   894, 899, 904, 908, 913, 918, 923, 927, 932, 937, 941, 946, 951, 955, 960, 965,
   969, 974, 978, 983, 988, 992, 997,1001,1005,1010,1014,1019,1023,1027,1032,1036,
  1040,1045,1049,1053,1057,1061,1066,1070,1074,1078,1082,1086,1090,1094,1098,1102,
  1106,1109,1113,1117,1121,1125,1128,1132,1136,1139,1143,1146,1150,1153,1157,1160,
  1164,1167,1170,1174,1177,1180,1183,1186,1190,1193,1196,1199,1202,1205,1207,1210,
  1213,1216,1219,1221,1224,1227,1229,1232,1234,1237,1239,1241,1244,1246,1248,1251,
  1253,1255,1257,1259,1261,1263,1265,1267,1269,1270,1272,1274,1275,1277,1279,1280,
  1282,1283,1284,1286,1287,1288,1290,1291,1292,1293,1294,1295,1296,1297,1297,1298,
  1299,1300,1300,1301,1302,1302,1303,1303,1303,1304,1304,1304,1304,1304,1305,1305,
]);

// One interpolated sample from four decoded ones (s0 oldest .. s3 newest)
// at fraction f (0-255) — the chip's exact arithmetic: three products
// summed and wrapped to int16, the fourth added, clamp, low bit cleared.
export function gaussInterp(s0, s1, s2, s3, f) {
  let out = (GAUSS[255 - f] * s0) >> 11;
  out += (GAUSS[511 - f] * s1) >> 11;
  out += (GAUSS[256 + f] * s2) >> 11;
  out = (out << 16) >> 16;
  out += (GAUSS[f] * s3) >> 11;
  if (out > 32767) out = 32767; else if (out < -32768) out = -32768;
  return out & ~1;
}

// The noise generator: a 15-bit LFSR, new bit 14 = bit 0 XOR bit 1, seeded
// 0x4000, clocked at the FLG rate; NON voices play (int16)(noise << 1).
export function noiseStep(n) {
  const fb = (n << 13) ^ (n << 14);
  return (fb & 0x4000) ^ (n >> 1);
}
export const NOISE_SEED = 0x4000;

// The renderer with its state kept between calls (docs/plans/2026-11-29-stream-all-chips.md step 1c). renderApu
// below is a loop over it; a fill session (createSpcStream) drives it a slice at a time behind the emulator.
//   renderChip(c1): chip samples [cw, c1) into the work slice (at most CHUNK of them; the previous slice must be
//     drained). Every DSP write with sample <= c1 - 1 must be in dspLog already: the emulator at cycles >= c1 × 32.
//   resample(bufs, jBase, jMax): output samples j (to jMax and N) whose two chip neighbours are rendered, into
//     bufs[c][j - jBase]; drained once every such j is out (the last chip sample waits for the next slice, as before).
//   tail(bufs, jBase, jMax): after the last chip sample, the outputs it has no right-hand neighbour for: held.
// capture: {dspLog, dsp0, ram} — dspLog may grow while this runs; ram is read live (BRR data, the sample directory).
// Values never depend on where a slice ends: the voices, decode rings, noise, echo rings, the resampler's position
// and its held-over sample all carry over.
export function createDspRenderer(capture, {sampleRate = 44100, stereo: st = false, echo: echoOn = true, keep} = {}) {
  const {dspLog, dsp0, ram} = capture;
  const N = Math.round(keep * sampleRate / DSP_RATE);
  const stereo = !!st, useEcho = echoOn !== false;
  const NCH = stereo ? 16 : 8; // output channel c: voice c >> 1, side c & 1 (stereo); voice c (mono)
  const kOut = stereo ? Math.SQRT1_2 / 32768 : 0.5 / 32768;

  const regs = Uint8Array.from(dsp0);
  const dsp = new DspVoices(ram, regs);

  // ---- per-voice BRR decode-ahead: a 64-sample ring (four 16-sample
  // blocks) filled in playback order so the interpolation window at
  // position P (samples since KON) is ring[P..P+3]; the cursor walks the
  // same block chain dsp-state.mjs walks (END+LOOP -> loop address, END
  // alone -> the bytes that follow, as the chip pre-reads them too)
  const dec = [];
  for (let v = 0; v < 8; v++) dec.push({ring: new Int16Array(64), decoded: 0, addr: 0, loop: 0, state: [0, 0]});
  dsp.onKeyOn = (vc) => {
    const d = dec[vc.v];
    d.decoded = 0; d.addr = vc.start; d.loop = vc.loop; d.state[0] = 0; d.state[1] = 0;
  };
  const ensure = (d, upto) => { // decode until sample index `upto` exists
    while (d.decoded <= upto) {
      const hdr = decodeBlock(ram, d.addr, d.ring, d.decoded & 63, d.state);
      d.decoded += 16;
      d.addr = (hdr & 3) === 3 ? d.loop : (d.addr + 9) & 0xFFFF;
    }
  };

  // ---- register writes in sample order (the log is already chronological)
  const writes = dspLog;
  let wi = 0;
  const applyWrite = (reg, value) => {
    const col = reg & 0x0F;
    if (col !== 8 && col !== 9 && reg !== 0x7C) regs[reg] = value; // ENVX/OUTX/ENDX are the DSP's to write
    dsp.write(reg, value);
  };

  let noise = NOISE_SEED, noiseCounter = 0;
  const work = [];
  for (let c = 0; c < NCH; c++) work.push(new Float32Array(CHUNK + 1)); // [0] = the previous slice's last sample

  // ---- echo: one ring per voice (see the header), interleaved L,R int16 at
  // byte offset echoOff / 2; hist: the last 8 values read back (>> 1), per side
  const ECHO_MAX = 0x7800 / 2; // EDL 15 × 2 KB, in int16 slots
  const echo = [];
  for (let v = 0; v < 8; v++) echo.push({ring: new Int16Array(ECHO_MAX), hl: new Int16Array(8), hr: new Int16Array(8), big: 0, live: false});
  let echoOff = 0, echoLen = 0, histPos = 0;
  const QUIET = 4;
  const clamp16 = x => x > 32767 ? 32767 : x < -32768 ? -32768 : x;
  const fir = new Int8Array(8);
  const ratio = DSP_RATE / sampleRate;
  let j = 0; // next output sample to write
  let c0w = 0, cw = 0, drained = true, rolled = true; // the work slice holds chip samples [c0w, cw); rolled: work[0] holds cw - 1

  // voice v's output for this sample from the current position and envelope
  const voiceOut = (vc, non) => {
    let raw;
    if (non) raw = ((noise << 1) << 16) >> 16;
    else {
      const d = dec[vc.v], p = vc.pos;
      if (d.decoded <= p + 3) ensure(d, p + 3);
      raw = gaussInterp(d.ring[p & 63], d.ring[(p + 1) & 63], d.ring[(p + 2) & 63], d.ring[(p + 3) & 63], (vc.frac >> 4) & 0xFF);
    }
    return ((raw * vc.env) >> 11) & ~1;
  };

  const renderChip = (c1) => {
    if (!rolled) { for (let c = 0; c < NCH; c++) work[c][0] = work[c][cw - c0w]; rolled = true; }
    const c0 = cw;
    for (let s = c0; s < c1; s++) {
      while (wi < writes.length && writes[wi].sample <= s) { applyWrite(writes[wi].addr, writes[wi].value); wi++; }
      const flg = regs[0x6C], mute = flg & 0x40, non = regs[0x3D], pmon = regs[0x2D] & 0xFE;
      // noise clock: one LFSR step per RATE_PERIOD[FLG & 0x1F] samples, 0 = stopped
      const np = RATE_PERIOD[flg & 0x1F];
      if (np && ++noiseCounter >= np) { noiseCounter = 0; noise = noiseStep(noise); }
      const mvl = (regs[0x0C] << 24) >> 24, mvr = (regs[0x1C] << 24) >> 24;
      const eon = useEcho ? regs[0x4D] : 0;
      if (useEcho) {
        if (echoOff === 0) echoLen = (regs[0x7D] & 0x0F) * 0x800; // the chip latches EDL as the ring wraps
        histPos = (histPos + 1) & 7;
        for (let i = 0; i < 8; i++) fir[i] = regs[i * 16 + 0x0F];
      }
      let prev = 0;
      for (let v = 0; v < 8; v++) {
        const vc = dsp.voices[v], bit = 1 << v;
        let o = 0;
        if (vc.stage !== OFF) {
          o = voiceOut(vc, non & bit);
          dsp.stepVoice(vc, (pmon & bit) ? (prev >> 5) : 0);
        }
        prev = o;
        let l = 0, r = 0, inl = 0, inr = 0;
        if (o) {
          const b = v * 16;
          inl = (o * ((regs[b] << 24) >> 24)) >> 7;
          inr = (o * ((regs[b + 1] << 24) >> 24)) >> 7;
          l = (inl * mvl) >> 7;
          r = (inr * mvr) >> 7;
          if (!(eon & bit)) { inl = 0; inr = 0; }
        }
        const e = echo[v];
        if (useEcho && (inl || inr || e.live)) {
          e.live = true;
          const ring = e.ring, hl = e.hl, hr = e.hr, at = echoOff >> 1;
          hl[histPos] = ring[at] >> 1; hr[histPos] = ring[at + 1] >> 1;
          // FIR0 weighs the oldest of the eight (histPos + 1), FIR7 the newest
          let fl = 0, fr = 0;
          for (let i = 0; i < 7; i++) { const h = (histPos + 1 + i) & 7; fl += (hl[h] * fir[i]) >> 6; fr += (hr[h] * fir[i]) >> 6; }
          fl = ((fl << 16) >> 16) + ((hl[histPos] * fir[7]) >> 6);
          fr = ((fr << 16) >> 16) + ((hr[histPos] * fir[7]) >> 6);
          fl = clamp16(fl) & ~1; fr = clamp16(fr) & ~1;
          l += ((fl * ((regs[0x2C] << 24) >> 24)) >> 7) << 16 >> 16;
          r += ((fr * ((regs[0x3C] << 24) >> 24)) >> 7) << 16 >> 16;
          if (!(flg & 0x20)) {
            const efb = (regs[0x0D] << 24) >> 24;
            const wl = clamp16(clamp16(inl) + ((fl * efb) >> 7)) & ~1, wr = clamp16(clamp16(inr) + ((fr * efb) >> 7)) & ~1;
            const was = (ring[at] > QUIET || ring[at] < -QUIET ? 1 : 0) + (ring[at + 1] > QUIET || ring[at + 1] < -QUIET ? 1 : 0);
            const now = (wl > QUIET || wl < -QUIET ? 1 : 0) + (wr > QUIET || wr < -QUIET ? 1 : 0);
            ring[at] = wl; ring[at + 1] = wr;
            e.big += now - was;
          }
          if (!inl && !inr && e.big === 0) { // the tail has died: clear the residue and stop the line
            let quiet = true;
            for (let i = 0; i < 8; i++) if (hl[i] > QUIET || hl[i] < -QUIET || hr[i] > QUIET || hr[i] < -QUIET) { quiet = false; break; }
            if (quiet) { e.live = false; ring.fill(0); hl.fill(0); hr.fill(0); }
          }
        }
        if (mute) { l = 0; r = 0; }
        else { l = clamp16(l); r = clamp16(r); }
        const k = s - c0 + 1;
        if (stereo) { work[2 * v][k] = l * kOut; work[2 * v + 1][k] = r * kOut; }
        else work[v][k] = (l + r) * kOut;
      }
      if (useEcho) { echoOff += 4; if (echoOff >= echoLen) echoOff = 0; }
      dsp.sample++;
    }
    c0w = c0; cw = c1; drained = false; rolled = ratio === 1; // ratio 1 never reads the held-over sample
  };
  // resample this slice: output j covers chip time t = j × ratio while both
  // neighbours t and t+1 are rendered (the last one waits for the next slice)
  const resample = (bufs, jBase, jMax) => {
    const top = Math.min(N, jMax);
    if (ratio === 1) {
      const to = Math.min(cw, top);
      if (to > j) for (let c = 0; c < NCH; c++) bufs[c].set(work[c].subarray(j - c0w + 1, to - c0w + 1), j - jBase);
      j = Math.max(j, to);
      if (j >= cw || j >= N) drained = true;
      return;
    }
    const limit = cw - 1;
    for (; j < top; j++) {
      const t = j * ratio;
      const i = Math.floor(t);
      if (i >= limit) { drained = true; return; }
      const f = t - i, k = i - c0w + 1; // work index of chip sample i (k = 0 is c0w - 1, held over)
      for (let c = 0; c < NCH; c++) { const w = work[c]; bufs[c][j - jBase] = w[k] + (w[k + 1] - w[k]) * f; }
    }
    if (j >= N) drained = true;
  };
  // the tail: the final chip sample has no right-hand neighbour; hold it
  const tail = (bufs, jBase, jMax) => {
    const top = Math.min(N, jMax), at = rolled ? 0 : cw - c0w;
    for (; j < top; j++) for (let c = 0; c < NCH; c++) bufs[c][j - jBase] = work[c][at];
  };
  // every value the next sample depends on (docs/plans/2026-11-29-stream-all-chips.md step 8's window seek): the DSP
  // registers and voices, the decode rings, noise, the work slice (its held-over sample and what is not resampled
  // yet), the echo lines (a silent line's ring is all zeros: only live ones are copied), the resampler, and the log
  // writes not yet applied. The BRR data is the emulator's RAM, rewound with it.
  const snapshot = () => ({
    regs: regs.slice(), voices: structuredClone(dsp.voices), sample: dsp.sample,
    dec: dec.map(d => ({ring: d.ring.slice(), decoded: d.decoded, addr: d.addr, loop: d.loop, state: d.state.slice()})),
    noise, noiseCounter, work: work.map(w => w.slice()),
    echo: echo.map(e => e.live ? {ring: e.ring.slice(), hl: e.hl.slice(), hr: e.hr.slice(), big: e.big, live: true} : null),
    echoOff, echoLen, histPos, fir: fir.slice(), j, c0w, cw, drained, rolled, pending: writes.slice(wi),
  });
  const restore = s => {
    regs.set(s.regs); s.voices.forEach((v, i) => Object.assign(dsp.voices[i], v)); dsp.sample = s.sample;
    s.dec.forEach((d, i) => { const t = dec[i]; t.ring.set(d.ring); t.decoded = d.decoded; t.addr = d.addr; t.loop = d.loop; t.state[0] = d.state[0]; t.state[1] = d.state[1]; });
    noise = s.noise; noiseCounter = s.noiseCounter; s.work.forEach((w, c) => work[c].set(w));
    s.echo.forEach((e, v) => {
      const t = echo[v];
      if (e) { t.ring.set(e.ring); t.hl.set(e.hl); t.hr.set(e.hr); t.big = e.big; t.live = true; }
      else { t.ring.fill(0); t.hl.fill(0); t.hr.fill(0); t.big = 0; t.live = false; }
    });
    echoOff = s.echoOff; echoLen = s.echoLen; histPos = s.histPos; fir.set(s.fir);
    j = s.j; c0w = s.c0w; cw = s.cw; drained = s.drained; rolled = s.rolled;
    writes.length = 0; for (const w of s.pending) writes.push(w); wi = 0;
  };
  // drop the applied writes (a window session keeps no log)
  const trim = () => { if (wi) { writes.splice(0, wi); wi = 0; } };
  return {
    renderChip, resample, tail, N, NCH, stereo, keep, snapshot, restore, trim,
    get j() { return j; }, get cw() { return cw; }, get drained() { return drained; },
  };
}
const CHUNK = 4096; // 128 ms of chip time per slice

export async function renderApu(capture, opts = {}) {
  const sampleRate = opts.sampleRate || 44100;
  const keep = Math.min(opts.keepSamples || capture.samples, capture.samples);
  const seconds = keep / DSP_RATE;
  const core = createDspRenderer(capture, {sampleRate, stereo: opts.stereo, echo: opts.echo, keep});
  const N = core.N; // round, not ceil: 2.2 × 44100 is 97020.00000000001 in floating point
  const out = {sampleRate, seconds};
  const bufs = [];
  for (let v = 0; v < 8; v++) {
    if (core.stereo) { const l = new Float32Array(N), r = new Float32Array(N); out["voice" + v] = {l, r}; bufs.push(l, r); }
    else bufs.push(out["voice" + v] = new Float32Array(N));
  }
  const now = () => (typeof performance !== "undefined" ? performance.now() : Date.now());
  let last = now();
  for (let c0 = 0; c0 < keep; c0 += CHUNK) {
    const c1 = Math.min(keep, c0 + CHUNK);
    core.renderChip(c1);
    core.resample(bufs, 0, N);
    if (now() - last >= 35) {
      if (opts.onProgress) opts.onProgress(c1 / keep);
      await microYield();
      last = now();
    }
  }
  core.tail(bufs, 0, N);
  if (opts.onProgress) opts.onProgress(1);
  return out;
}

// The fill session's SNES stream (docs/plans/2026-11-29-stream-all-chips.md step 2): the SPC700 and the S-DSP
// renderer together, a slice at a time — the CPU always at least one slice ahead of the chip samples rendered.
// run: spc.mjs createSpcRun(spc) (nothing run yet); secs: the capture's length; stereo: as the whole render
// (monoOnly when false); reconstruct (spc/notes.mjs) and primeLead (nsf/notes.mjs) for the lead — passed in, not
// imported (a nested import carries no ?v buster). Same output as renderApu over runSPC's capture, bit for bit, for
// a driver that never rewrites sample memory (all five Square / Nintendo sets checked in the header): the BRR data
// is read from the RAM as it is about one slice ahead of the sample being rendered, not from the end of the capture
// (a driver that does rewrite it streams closer to the hardware than the whole render does).
export function createSpcStream(run, secs, {sampleRate = 32000, stereo = false, echo = true, reconstruct, primeLead, dsp0} = {}) {
  const CPU_HZ = 1_024_000, totalCycles = Math.round(secs * CPU_HZ), keep = Math.round(secs * DSP_RATE);
  const core = createDspRenderer({dspLog: run.dspLog, dsp0, ram: run.ram}, {sampleRate, stereo, echo, keep});
  const N = core.N, names = Array.from({length: 8}, (_, v) => "voice" + v);
  const SLICE = 2048; // 64 ms of chip time: the first sound sooner than renderApu's 4096
  let pos = 0, keepLog = true; // keepLog false (dropHistory, a window session): applied writes are dropped as it goes
  const cyclesTo = c => run.runUntil(Math.min(totalCycles, c));
  const leadOf = () => {
    if (!reconstruct) return 0;
    const r = reconstruct(run.result(Math.min(secs, run.cpu.cycles / CPU_HZ)), {});
    return r.events.length ? Math.min(...r.events.map(e => e.startFrame)) * r.frameSec : null;
  };
  const leadSec = primeLead ? primeLead(sec => cyclesTo(Math.round(sec * CPU_HZ)), leadOf, secs) : 0;
  return {
    sampleRate, seconds: keep / DSP_RATE, frames: N, tracks: names.slice(), leadSec, sequential: true,
    render(n) {
      n = Math.max(0, Math.min(n, N - pos));
      const bufs = [], out = {};
      for (const name of names) {
        if (stereo) { const l = new Float32Array(n), r = new Float32Array(n); out[name] = {l, r}; bufs.push(l, r); }
        else bufs.push(out[name] = new Float32Array(n));
      }
      const jMax = pos + n;
      while (core.j < jMax) {
        if (core.drained) {
          if (core.cw >= keep) { core.tail(bufs, pos, jMax); break; }
          const c1 = Math.min(keep, core.cw + SLICE);
          cyclesTo(c1 * 32);
          core.renderChip(c1);
          if (!keepLog) core.trim();
        }
        core.resample(bufs, pos, jMax);
      }
      pos = jMax;
      return out;
    },
    seek(frame) { if (frame !== pos) throw new Error("a register stream only plays forward (seek " + frame + " at " + pos + ")"); },
    // step 8: the CPU, the S-DSP renderer and the position; a restore leaves only the pending writes in the log
    // (capture() means nothing after one, as after dropHistory())
    snapshot() { return {run: run.snapshot(), core: core.snapshot(), pos}; },
    restore(s) { run.restore(s.run); core.restore(s.core); pos = s.pos; },
    dropHistory() { keepLog = false; core.trim(); },
    capture() { cyclesTo(totalCycles); return run.result(secs); }, // the whole capture: runSPC's return (the CPU runs to the end first)
    get pos() { return pos; },
  };
}
