// APU sample renderer: the captured register log (the same apuLog the note
// reconstructor reads) played through the NES 2A03's actual DSP state
// machines — duty sequencers, hardware envelope units, length counters,
// sweep, triangle linear counter, noise LFSR, Nesdev output curves. This is
// the chip's own sound, not an oscillator approximation: a 33ms arpeggio
// run is ONE pulse wave changing period, exactly as on hardware.
//
// renderApu(apuLog, frames, frameSec, {sampleRate, keepFrames, onProgress, prg})
//   -> {pulse1, pulse2, triangle, noise[, dpcm]: Float32Array, sampleRate, seconds}
// Per-channel buffers so the app's mute/solo gain nodes keep working; the
// parts are shares of the chip's two nonlinear mixers (pulse1+pulse2, and
// triangle+noise+DMC), so they sum to its real output: noise under a sounding
// triangle is ~1.3 dB quieter than noise alone, as on the console (2026-12-05;
// before, each channel had its own curve). The frame counter follows $4017:
// bit 7 = the 5-step sequence, envelopes and length counters at 4/5 speed.
//
// DPCM (the delta-modulation sample channel, $4010-$4013 + $4015 bit 4): its
// samples are bytes in the cartridge's PRG at $C000-$FFFF, so the render
// needs the program image the capture ran — `prg` from runNSF/runNSFAsync
// (the file's data, its header banks and every $5FF8-$5FFF bank switch, so a
// sample is read from the bank that was mapped when the chip fetched it).
// `dpcm` exists only when the log uses the channel (a $4015 write with bit 4,
// or $4011 taking two different levels); a song that never touches it renders
// exactly as before. Its buffer is the DMC's share of the nonlinear TND mixer:
// tnd(tri, noise, dmc) - tnd(tri, noise, 0), so the parts still sum to the
// chip's real triangle+noise+DMC output (a high DMC level quiets the triangle
// on hardware — that dip lands in the dpcm part) and muting dpcm leaves the
// triangle and noise exactly as a song without DPCM renders them.

// microYield: shared with ./nsf.mjs (not a local copy — a local MessageChannel
// with no ref/unref, 2026-09-30, kept tools/chip-bench.mjs hanging after a
// render long enough to yield once; nsf.mjs's own copy already carries the
// Node ref/unref fix this one lacked).
import { microYield } from "./nsf.mjs";

const CPU = 1789773; // NTSC 2A03 CPU clock, Hz

const DUTY = [
  [0, 1, 0, 0, 0, 0, 0, 0],
  [0, 1, 1, 0, 0, 0, 0, 0],
  [0, 1, 1, 1, 1, 0, 0, 0],
  [1, 0, 0, 1, 1, 1, 1, 1],
];
export const LENGTH_TABLE = [10, 254, 20, 2, 40, 4, 80, 6, 160, 8, 60, 10, 14, 12, 26, 14,
                      12, 16, 24, 18, 48, 20, 96, 22, 192, 24, 72, 26, 16, 28, 32, 30];
const NOISE_PERIODS = [4, 8, 16, 32, 64, 96, 128, 160, 202, 254, 380, 508, 762, 1016, 2034, 4068];
// 32-step triangle sequence 15..0 0..15
const TRI_SEQ = [];
for (let i = 15; i >= 0; i--) TRI_SEQ.push(i);
for (let i = 0; i <= 15; i++) TRI_SEQ.push(i);

function makeEnvelope() { // shared by pulses + noise
  return {start: false, loop: false, constVol: false, period: 0, divider: 0, decay: 0, vol: 0};
}
function clockEnvelope(env) { // quarter-frame
  if (env.start) { env.start = false; env.decay = 15; env.divider = env.period; }
  else if (env.divider > 0) env.divider--;
  else {
    env.divider = env.period;
    if (env.decay > 0) env.decay--;
    else if (env.loop) env.decay = 15;
  }
}
const envOut = env => env.constVol ? env.vol : env.decay;

// DMC output-bit periods in CPU cycles, NTSC, indexed by $4010 & 15 (Nesdev)
export const DMC_RATES = [428, 380, 340, 320, 286, 254, 226, 214, 190, 160, 142, 128, 106, 84, 72, 54];
// The DMC: memory reader (1-byte buffer, address wraps $FFFF -> $8000) +
// output unit (8-bit shift register, 7-bit delta counter stepping by 2 and
// clamped at 0..127). IRQ is not modelled: the capture never interrupts the
// driver, and a driver waiting on it would have shown up in the log already.
export function makeDmc(read) {
  return {read, rate: DMC_RATES[0], loop: false, level: 0, sampleAddr: 0xC000, sampleLen: 1,
          addr: 0xC000, remaining: 0, buffer: 0, full: false, shift: 0, bits: 8, silence: true, timer: 0};
}
function dmcFetch(d) {
  if (d.full || d.remaining === 0) return;
  d.buffer = d.read(d.addr); d.full = true;
  d.addr = d.addr === 0xFFFF ? 0x8000 : d.addr + 1;
  if (--d.remaining === 0 && d.loop) { d.addr = d.sampleAddr; d.remaining = d.sampleLen; }
}
export function dmcWrite(d, addr, v) {
  if (addr === 0x4010) { d.loop = !!(v & 0x40); d.rate = DMC_RATES[v & 15]; }
  else if (addr === 0x4011) d.level = v & 0x7F;              // direct load
  else if (addr === 0x4012) d.sampleAddr = 0xC000 + v * 64;
  else if (addr === 0x4013) d.sampleLen = v * 16 + 1;
  else if (addr === 0x4015) {
    if (!(v & 0x10)) d.remaining = 0;                        // stop after the byte in hand
    else if (d.remaining === 0) { d.addr = d.sampleAddr; d.remaining = d.sampleLen; dmcFetch(d); } // a playing sample is not restarted
  }
}
function dmcBit(d) { // one output-unit clock
  if (!d.silence) {
    if (d.shift & 1) { if (d.level <= 125) d.level += 2; }
    else if (d.level >= 2) d.level -= 2;
    d.shift >>= 1;
  }
  if (--d.bits === 0) {
    d.bits = 8;
    if (d.full) { d.silence = false; d.shift = d.buffer; d.full = false; dmcFetch(d); }
    else d.silence = true;
  }
}
export function dmcRun(d, cycles) { // advance by CPU cycles (fractional is fine)
  d.timer += cycles;
  while (d.timer >= d.rate) { d.timer -= d.rate; dmcBit(d); }
}
// CPU reads of $8000-$FFFF through the capture's program image, following
// its bank switches the way nsf.mjs's bus does
export function prgReader(prg) {
  const regs = Uint8Array.from(prg && prg.banks || [0, 0, 0, 0, 0, 0, 0, 0]);
  if (!prg || !prg.data) return {regs, read: () => 0};
  const data = prg.data, off = prg.loadAddr & 0xFFF;
  const read = prg.banked
    ? a => { const i = regs[(a - 0x8000) >> 12] * 0x1000 + (a & 0xFFF) - off; return i >= 0 && i < data.length ? data[i] : 0; }
    : a => { const i = a - prg.loadAddr; return i >= 0 && i < data.length ? data[i] : 0; };
  return {regs, read};
}
// the channel is in use: a sample was started, or the level was moved by hand
export function dmcUsed(apuLog) {
  let lvl = -1;
  for (const w of apuLog) {
    if (w.addr === 0x4015 && (w.value & 0x10)) return true;
    if (w.addr === 0x4011) { const v = w.value & 0x7F; if (lvl >= 0 && v !== lvl) return true; lvl = v; }
  }
  return false;
}
// the TND group of the Nesdev mixer: one curve over all three channels
const tndOut = (t, n, d) => { const x = t / 8227 + n / 12241 + d / 22638; return x ? 159.79 / (1 / x + 100) : 0; };

// The renderer with its state kept between calls (docs/plans/2026-11-29-stream-all-chips.md step 1a): renderApu
// below is one call over the whole song; a fill session (createNsfStream) calls it a slice at a time, with the
// emulator just ahead. Output does not depend on where a slice ends: every channel, the quarter-frame clock, the
// decimation and the output filters keep their state across calls.
//   push(writes): APU and $5FF8-$5FFF writes, already in (frame, order) order, after every write pushed before; one
//   with a `cycle` lands that many processor cycles into its frame
//   renderInto(target, offset, n): the next n output samples into target[part][offset …]; returns target
// A write applies at the first internal sample whose frame position reaches it (frameNow >= w.frame, and its cycle), so before
// rendering up to time t every write of frame floor(t / frameSec) must have been pushed.
// dmc: true (the song uses the sample channel: track it, dpcm part from the start), false (never touched: no DMC at
// all, exactly as before), "auto" (a fill session cannot know up front: track it always; the dpcm part is exactly
// zero until a write moves the level ($4011 non-zero) or starts a sample ($4015 bit 4), so target.dpcm is
// allocated at that write — target.pulse1's length — and is absent before it).
export const NES_PARTS = ["pulse1", "pulse2", "triangle", "noise", "dpcm"];
// a snapshot's plain state back into the live objects the closures hold (typed arrays copied over, objects by field)
export function setDeep(t, s) { for (const k in s) { const v = s[k]; if (ArrayBuffer.isView(v)) t[k].set(v); else if (v && typeof v === "object" && t[k] && typeof t[k] === "object") setDeep(t[k], v); else t[k] = v; } }
export function createApuRenderer({sampleRate = 44100, frameSec, prg, dmc: dmcMode = false} = {}) {
  const mem = prgReader(prg);
  const dmc = dmcMode ? makeDmc(mem.read) : null;
  let dmcTouched = dmcMode === true;

  // ---- channel states
  const p = [0, 1].map(() => ({
    env: makeEnvelope(), lenHalt: false, length: 0, duty: 0, phase: 0, seq: 0,
    timer: 0, enabled: false,
    sweep: {on: false, period: 0, negate: false, shift: 0, divider: 0, reload: false},
  }));
  const tri = {linear: 0, linReload: 0, linReloadFlag: false, control: false,
               length: 0, timer: 0, phase: 0, seq: 0, enabled: false};
  const noi = {env: makeEnvelope(), lenHalt: false, length: 0, mode: false,
               period: NOISE_PERIODS[0], lfsr: 1, phase: 0, enabled: false};

  const sweepTarget = (ch, i) => {
    const delta = ch.timer >> ch.sweep.shift;
    return ch.sweep.negate ? ch.timer - delta - (i === 0 ? 1 : 0) : ch.timer + delta;
  };

  let writes = [], wi = 0;
  const applyWrite = (addr, v) => {
    if (dmc) {
      if (addr >= 0x5FF8 && addr <= 0x5FFF) { mem.regs[addr - 0x5FF8] = v; return; }
      if ((addr >= 0x4010 && addr <= 0x4013) || addr === 0x4015) dmcWrite(dmc, addr, v);
      if ((addr === 0x4011 && (v & 0x7F)) || (addr === 0x4015 && (v & 0x10))) dmcTouched = true;
    }
    if (addr === 0x4017) { // the frame counter restarts: bit 7 = 5-step, with an immediate quarter + half clock
      fc5 = !!(v & 0x80); fcStep = 0; nextQF = curS + (fc5 ? 7457 / cpuPerSample : qfSamples);
      if (fc5) { quarterFrame(); halfFrame(); }
      return;
    }
    if (addr === 0x4015) {
      p[0].enabled = !!(v & 1); p[1].enabled = !!(v & 2);
      tri.enabled = !!(v & 4); noi.enabled = !!(v & 8);
      if (!p[0].enabled) p[0].length = 0;
      if (!p[1].enabled) p[1].length = 0;
      if (!tri.enabled) tri.length = 0;
      if (!noi.enabled) noi.length = 0;
      return;
    }
    if (addr >= 0x4000 && addr <= 0x4007) {
      const i = addr < 0x4004 ? 0 : 1, r = addr & 3, ch = p[i];
      if (r === 0) {
        ch.duty = (v >> 6) & 3;
        ch.lenHalt = ch.env.loop = !!(v & 0x20);
        ch.env.constVol = !!(v & 0x10);
        ch.env.vol = ch.env.period = v & 0x0F;
      } else if (r === 1) {
        ch.sweep.on = !!(v & 0x80);
        ch.sweep.period = (v >> 4) & 7;
        ch.sweep.negate = !!(v & 8);
        ch.sweep.shift = v & 7;
        ch.sweep.reload = true;
      } else if (r === 2) ch.timer = (ch.timer & 0x700) | v;
      else {
        ch.timer = (ch.timer & 0xFF) | ((v & 7) << 8);
        if (ch.enabled) ch.length = LENGTH_TABLE[(v >> 3) & 31];
        ch.env.start = true;
        ch.seq = 0; // sequencer phase resets on $4003 — the chip's attack click
      }
      return;
    }
    if (addr >= 0x4008 && addr <= 0x400B) {
      const r = addr & 3;
      if (r === 0) { tri.control = !!(v & 0x80); tri.linReload = v & 0x7F; }
      else if (r === 2) tri.timer = (tri.timer & 0x700) | v;
      else if (r === 3) {
        tri.timer = (tri.timer & 0xFF) | ((v & 7) << 8);
        if (tri.enabled) tri.length = LENGTH_TABLE[(v >> 3) & 31];
        tri.linReloadFlag = true;
      }
      return;
    }
    if (addr >= 0x400C && addr <= 0x400F) {
      const r = addr & 3;
      if (r === 0) {
        noi.lenHalt = noi.env.loop = !!(v & 0x20);
        noi.env.constVol = !!(v & 0x10);
        noi.env.vol = noi.env.period = v & 0x0F;
      } else if (r === 2) { noi.mode = !!(v & 0x80); noi.period = NOISE_PERIODS[v & 15]; }
      else if (r === 3) { if (noi.enabled) noi.length = LENGTH_TABLE[(v >> 3) & 31]; noi.env.start = true; }
    }
  };

  const quarterFrame = () => {
    clockEnvelope(p[0].env); clockEnvelope(p[1].env); clockEnvelope(noi.env);
    if (tri.linReloadFlag) tri.linear = tri.linReload;
    else if (tri.linear > 0) tri.linear--;
    if (!tri.control) tri.linReloadFlag = false;
  };
  const halfFrame = () => {
    for (let i = 0; i < 2; i++) {
      const ch = p[i], s = ch.sweep;
      if (s.divider === 0 && s.on && s.shift > 0 && ch.timer >= 8) {
        const t = sweepTarget(ch, i);
        if (t <= 0x7FF && t >= 0) ch.timer = t;
      }
      if (s.divider === 0 || s.reload) { s.divider = s.period; s.reload = false; }
      else s.divider--;
      if (!ch.lenHalt && ch.length > 0) ch.length--;
    }
    if (!tri.control && tri.length > 0) tri.length--;
    if (!noi.lenHalt && noi.length > 0) noi.length--;
  };

  // The Nesdev mixer: one nonlinear curve over pulse1+pulse2, another over triangle+noise+DMC. The parts still sum
  // to the chip's output; how each group's sum is split into parts:
  // - pulses: each gets half its alone level plus half its increment over the other, so neither is mixed first
  //   and two equal pulses split the sum equally;
  // - TND: the triangle alone, noise on top of it, the DMC on top of both (tndOut above). Muting noise or dpcm
  //   leaves the parts under it exactly as a song without them renders.
  const pulseMix = sum => sum ? 95.88 / (8128 / sum + 100) : 0;

  // 4x internal oversampling: fast pitch zaps (MM2 title sweeps the triangle
  // to period 0 = 56kHz — 40 sequencer steps per 44.1k sample) alias into
  // harsh garbage at 1x; rendered at 4x, the ultrasonic content exists
  // honestly and the output lowpass removes it, like the hardware chain
  // Within an internal sample (about 10 processor cycles) a channel gives its average, not the step it ends on: the noise
  // register steps every 4 cycles at its fastest and the triangle every 3, and one step read alone folded what is too
  // high to hear back down, at full level.
  const OS = 4;
  const iRate = sampleRate * OS;
  const cpuPerSample = CPU / iRate;
  const samplesPerFrame = frameSec * iRate, cyclesPerFrame = frameSec * CPU;
  // the frame counter: a step every 1/240 s since its last restart; 4-step = quarter clock every step, half clock
  // every 2nd; 5-step = steps 1 2 3 _ 5, half clocks on 2 and 5 (192 / 96 Hz). curS: the internal sample a write
  // lands on, where a $4017 write restarts it
  const qfSamples = iRate / 240;
  // The 5-step sequence is 37282 cycles, not five times 1/240 s: 5 or 6 short of it. A driver that starts its notes every
  // 1/60 s starts them right on a step, so those few cycles say whether a note of length 2 ends at the next clock or a
  // clock later, and every short note was cut to about half (#3907). From step k to the one after it, in cycles:
  const STEP5 = [7456, 7458, 7458, 7452, 7458];
  let nextQF = qfSamples, fcStep = 0, fc5 = false, curS = 0;
  const acc = {pulse1: 0, pulse2: 0, triangle: 0, noise: 0, dpcm: 0};
  let pos = 0; // output samples rendered so far

  // the console's output filters: ~90Hz high-pass (kills the triangle's DC
  // hold between notes) + ~14kHz low-pass (tames the stepped edges), per
  // Nesdev's RC measurements; three state values per part, kept across slices
  const hp = Math.exp(-2 * Math.PI * 90 / sampleRate);
  const lp = 1 - Math.exp(-2 * Math.PI * 14000 / sampleRate);
  const fst = {};
  for (const name of NES_PARTS) fst[name] = {pi: 0, po: 0, lo: 0};
  const filter = (buf, from, to, f) => {
    let hpPrevIn = f.pi, hpPrevOut = f.po, lpOut = f.lo;
    for (let i = from; i < to; i++) {
      const x = buf[i];
      hpPrevOut = hp * (hpPrevOut + x - hpPrevIn);
      hpPrevIn = x;
      lpOut += lp * (hpPrevOut - lpOut);
      buf[i] = lpOut;
    }
    f.pi = hpPrevIn; f.po = hpPrevOut; f.lo = lpOut;
  };

  const renderInto = (out, offset, n) => {
    const base = offset - pos; // output o lands at out[part][o + base]
    const from = pos * OS, to = (pos + n) * OS;
    if (dmcTouched && !out.dpcm) out.dpcm = new Float32Array(out.pulse1.length);
    for (let s = from; s < to; s++) {
      const frameNow = s / samplesPerFrame;
      curS = s;
      while (wi < writes.length && writes[wi].frame + (writes[wi].cycle || 0) / cyclesPerFrame <= frameNow) {
        applyWrite(writes[wi].addr, writes[wi].value);
        wi++;
        if (dmcTouched && !out.dpcm) out.dpcm = new Float32Array(out.pulse1.length);
      }
      if (s >= nextQF) {
        const k = fc5 ? fcStep % 5 : fcStep % 4;
        if (k !== 3 || !fc5) quarterFrame();
        if (fc5 ? k === 1 || k === 4 : k % 2 === 1) halfFrame();
        fcStep++;
        nextQF += fc5 ? STEP5[k] / cpuPerSample : qfSamples;
      }
      // pulses: sequencer steps at CPU/2 / (timer+1)
      let lv1 = 0, lv2 = 0;
      for (let i = 0; i < 2; i++) {
        const ch = p[i];
        let lvl = 0;
        // the sweep unit's mute holds whether or not the sweep is enabled
        // (Nesdev): a target period past $7FF silences the pulse — with shift 0
        // that is every period from $400 up unless negate is set
        if (ch.enabled && ch.length > 0 && ch.timer >= 8 && ch.timer <= 0x7FF &&
            !(!ch.sweep.negate && sweepTarget(ch, i) > 0x7FF)) {
          const steps = cpuPerSample / (2 * (ch.timer + 1)), table = DUTY[ch.duty];
          let left = steps, high = 0;
          while (ch.phase + left >= 1) { const d = 1 - ch.phase; high += table[ch.seq] * d; left -= d; ch.phase = 0; ch.seq = (ch.seq + 1) & 7; }
          ch.phase += left; high += table[ch.seq] * left;
          lvl = envOut(ch.env) * high / steps;
        }
        if (i === 0) lv1 = lvl; else lv2 = lvl;
      }
      const both = pulseMix(lv1 + lv2), a1 = pulseMix(lv1), a2 = pulseMix(lv2);
      acc.pulse1 += a1 + both - a2; // ½(alone + increment) × 2
      acc.pulse2 += a2 + both - a1;
      // triangle: sequencer at CPU / (timer+1); holds last value when gated
      let t = TRI_SEQ[tri.seq];
      if (tri.enabled && tri.length > 0 && tri.linear > 0 && tri.timer >= 2) {
        const steps = cpuPerSample / (tri.timer + 1);
        let left = steps, sum = 0;
        while (tri.phase + left >= 1) { const d = 1 - tri.phase; sum += TRI_SEQ[tri.seq] * d; left -= d; tri.phase = 0; tri.seq = (tri.seq + 1) & 31; }
        tri.phase += left; sum += TRI_SEQ[tri.seq] * left;
        t = sum / steps;
      }
      const tOut = tndOut(t, 0, 0);
      acc.triangle += tOut * 2;
      // noise: LFSR clocks every noi.period CPU cycles
      let nn = 0;
      if (noi.enabled && noi.length > 0) {
        const steps = cpuPerSample / noi.period;
        let left = steps, high = 0;
        while (noi.phase + left >= 1) {
          const d = 1 - noi.phase;
          if (!(noi.lfsr & 1)) high += d;
          left -= d; noi.phase = 0;
          const fb = (noi.lfsr & 1) ^ ((noi.lfsr >> (noi.mode ? 6 : 1)) & 1);
          noi.lfsr = (noi.lfsr >> 1) | (fb << 14);
        }
        noi.phase += left; if (!(noi.lfsr & 1)) high += left;
        nn = envOut(noi.env) * high / steps;
      }
      const tnOut = nn ? tndOut(t, nn, 0) : tOut;
      acc.noise += (tnOut - tOut) * 2;
      if (dmc) {
        dmcRun(dmc, cpuPerSample);
        acc.dpcm += (tndOut(t, nn, dmc.level) - tnOut) * 2;
      }
      if ((s + 1) % OS === 0) { // decimate: mean of the OS internal samples
        const o = ((s + 1) / OS) - 1 + base;
        out.pulse1[o] = acc.pulse1 / OS; out.pulse2[o] = acc.pulse2 / OS;
        out.triangle[o] = acc.triangle / OS; out.noise[o] = acc.noise / OS;
        if (out.dpcm) out.dpcm[o] = acc.dpcm / OS;
        acc.pulse1 = acc.pulse2 = acc.triangle = acc.noise = acc.dpcm = 0;
      }
    }
    for (const name of NES_PARTS) if (out[name]) filter(out[name], offset, offset + n, fst[name]);
    pos += n;
    return out;
  };

  // every value the next sample depends on (step 8's window seek): the channels, the frame counter, the decimation
  // sums, the filters, the DMC (its memory reader is the program image's: not state) and the writes not yet applied
  const snapshot = () => ({...structuredClone({p, tri, noi, acc, fst, regs: mem.regs, dmc: dmc ? {...dmc, read: undefined} : null, nextQF, fcStep, fc5, curS, pos, dmcTouched}), writes: writes.slice(wi)});
  const restore = s => {
    setDeep(p, s.p); setDeep(tri, s.tri); setDeep(noi, s.noi); setDeep(acc, s.acc); setDeep(fst, s.fst); mem.regs.set(s.regs);
    if (dmc) { const read = dmc.read; Object.assign(dmc, s.dmc); dmc.read = read; }
    nextQF = s.nextQF; fcStep = s.fcStep; fc5 = s.fc5; curS = s.curS; pos = s.pos; dmcTouched = s.dmcTouched;
    writes = s.writes.slice(); wi = 0;
  };
  return {
    // consumed writes are dropped once 4096 pile up (a window session's log is not kept: memory stays bounded)
    push(list) { if (wi > 4096) { writes = writes.slice(wi); wi = 0; } for (const w of list) writes.push(w); },
    renderInto, snapshot, restore,
    render(n) { return renderInto({pulse1: new Float32Array(n), pulse2: new Float32Array(n), triangle: new Float32Array(n), noise: new Float32Array(n)}, 0, n); },
    get pos() { return pos; },
    get dmcTouched() { return dmcTouched; },
  };
}

export function renderApu(apuLog, frames, frameSec, opts = {}) {
  const sampleRate = opts.sampleRate || 44100;
  const keepFrames = opts.keepFrames || frames;
  const seconds = keepFrames * frameSec;
  const N = Math.ceil(seconds * sampleRate);
  const out = {
    pulse1: new Float32Array(N), pulse2: new Float32Array(N),
    triangle: new Float32Array(N), noise: new Float32Array(N),
    sampleRate, seconds,
  };
  const useDmc = dmcUsed(apuLog);
  if (useDmc) out.dpcm = new Float32Array(N);
  const r = createApuRenderer({sampleRate, frameSec, prg: opts.prg, dmc: useDmc});

  // ---- register writes sorted and indexed by sample position
  const writes = [];
  for (const w of apuLog) if (w.frame <= keepFrames + 2) writes.push(w);
  // bank switches carry half-step orders (nsf.mjs), so they sort between the APU writes they fell between
  if (useDmc && opts.prg && opts.prg.bankLog) for (const w of opts.prg.bankLog) if (w.frame <= keepFrames + 2) writes.push(w);
  writes.sort((a, b) => a.frame - b.frame || a.order - b.order);
  r.push(writes);

  const chunk = opts.chunk || 65536;
  if (opts.onProgress) { // chunked async
    return (async () => {
      for (let o = 0; o < N; o += chunk) {
        r.renderInto(out, o, Math.min(chunk, N - o));
        opts.onProgress(Math.min(1, (o + chunk) / N));
        await microYield();
      }
      return out;
    })();
  }
  r.renderInto(out, 0, N);
  return out;
}

// The fill session's NES stream (docs/plans/2026-11-29-stream-all-chips.md step 2): the emulator and the renderer
// together, a slice at a time from the song's start — the same output as renderApu over runNSF's whole capture,
// bit for bit, but the first seconds exist after a few hundred milliseconds. render(n) steps the emulator just far
// enough (every write of the frames the slice reaches), feeds the new writes in (frame, order) order, renders n
// samples. leadSec comes from the prime (primeLead). dpcm appears in a slice only once the song touches the channel.
// run: nsf.mjs createNsfRun(nsf, song) (nothing run yet); total: nsfFrames(nsf, secs); reconstruct / primeLead:
// nsf/notes.mjs's, for the lead. All passed in, not imported: a nested import carries no ?v buster, so a stale
// cached nsf.mjs without the new names would fail this whole module (CHIPS' own `shared` comment).
export function createNsfStream(run, total, {sampleRate = 44100, reconstruct, primeLead} = {}) {
  const frameSec = run.frameSec;
  const N = Math.ceil(total * frameSec * sampleRate);
  const r = createApuRenderer({sampleRate, frameSec, prg: run.prg, dmc: "auto"});
  let ai = 0, bi = 0, pos = 0;
  const feed = () => { // the new APU and bank-switch writes, merged: both lists are already in (frame, order) order
    const a = run.apuLog, b = run.prg.bankLog, merged = [];
    while (ai < a.length || bi < b.length) {
      if (bi >= b.length || (ai < a.length && (a[ai].frame - b[bi].frame || a[ai].order - b[bi].order) < 0)) merged.push(a[ai++]);
      else merged.push(b[bi++]);
    }
    r.push(merged);
  };
  let keepLog = true; // false (dropHistory, a window session): the logs are emptied as they are fed — capture() is gone
  const emulateTo = f => {
    f = Math.min(total, f);
    if (f > run.frames) { run.step(f - run.frames); feed(); if (!keepLog) { run.apuLog.length = 0; run.prg.bankLog.length = 0; ai = 0; bi = 0; } }
  };
  feed(); // INIT's writes
  const leadOf = () => {
    if (!reconstruct) return 0;
    const ev = reconstruct(run.apuLog, run.frames, frameSec);
    return ev.length ? Math.min(...ev.map(e => e.startFrame)) * frameSec : null;
  };
  const leadSec = primeLead ? primeLead(sec => emulateTo(Math.ceil(sec / frameSec)), leadOf, total * frameSec) : 0;
  return {
    sampleRate, seconds: total * frameSec, frames: N, tracks: NES_PARTS.slice(), leadSec, sequential: true,
    render(n) {
      n = Math.max(0, Math.min(n, N - pos));
      emulateTo(Math.floor((pos + n) / (frameSec * sampleRate)) + 2);
      const out = r.render(n);
      pos += n;
      return out;
    },
    seek(frame) { if (frame !== pos) throw new Error("a register stream only plays forward (seek " + frame + " at " + pos + ")"); },
    // step 8: the emulator, the renderer and the position. Every log entry so far is already fed (emulateTo), so the
    // renderer's pending writes are all there is in flight; a restore empties the logs (the emulator, rewound,
    // writes them again) — capture() means nothing after one, as after dropHistory().
    snapshot() { return {run: run.snapshot(), r: r.snapshot(), pos}; },
    restore(s) { run.restore(s.run); r.restore(s.r); pos = s.pos; run.apuLog.length = 0; run.prg.bankLog.length = 0; ai = 0; bi = 0; },
    dropHistory() { keepLog = false; run.apuLog.length = 0; run.prg.bankLog.length = 0; ai = 0; bi = 0; },
    capture() { return {apuLog: run.apuLog, frames: run.frames, frameSec, prg: run.prg}; },
    get pos() { return pos; },
  };
}
