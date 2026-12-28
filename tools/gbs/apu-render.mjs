// Game Boy APU sample renderer: the captured register log (the same apuLog
// the note reconstructor reads) played through the DMG's actual DSP state
// machines — duty sequencers, hardware envelopes, length counters, the
// pulse-1 sweep, the 32-sample wave channel, the 15/7-bit noise LFSR, the
// 512 Hz frame sequencer. Twin of tools/nsf/apu-render.mjs: the chip's own
// sound, not an oscillator approximation.
//
// renderApu(apuLog, frames, frameSec, {sampleRate, keepFrames, onProgress})
//   -> {pulse1, pulse2, wave, noise: Float32Array, sampleRate, seconds}
// Per-channel buffers so the app's mute/solo gain nodes keep working; the
// stereo mix is folded to mono per channel (NR51 routes, NR50 scales).
import { microYield } from "../nsf/nsf.mjs";
import { GB_CLOCK, BOOT_WAVE } from "./gbs.mjs";

const DUTY = [
  [0, 0, 0, 0, 0, 0, 0, 1],
  [0, 0, 0, 0, 0, 0, 1, 1],
  [0, 0, 0, 0, 1, 1, 1, 1],
  [1, 1, 1, 1, 1, 1, 0, 0],
];
const SEQ_CYCLES = GB_CLOCK / 512; // frame-sequencer period in T-states

// The renderer with its state kept between calls (docs/plans/2026-11-29-stream-all-chips.md step 1b): renderApu
// below is one call over the whole song, a fill session (createGbsStream) calls it a slice at a time. A write lands
// on output sample floor((frame × frameSec + cycle / GB_CLOCK) × sampleRate); writes not yet applied are kept sorted
// by (that sample, log order), exactly the old global sort, so before rendering up to sample s every write that can
// land at or before s must have been pushed. The 20 Hz DC high-pass keeps its state per channel across slices.
export const GB_PARTS = ["pulse1", "pulse2", "wave", "noise"];
// a snapshot's plain state back into the live objects the closures hold (typed arrays copied over, objects by field)
function setDeepGb(t, s) { for (const k in s) { const v = s[k]; if (ArrayBuffer.isView(v)) t[k].set(v); else if (v && typeof v === "object" && t[k] && typeof t[k] === "object") setDeepGb(t[k], v); else t[k] = v; } }
export function createGbApuRenderer({sampleRate = 44100, frameSec} = {}) {
  const cps = GB_CLOCK / sampleRate; // T-states per output sample

  // ---- channel states
  const mkEnv = () => ({init: 0, dir: 0, pace: 0, timer: 0, vol: 0});
  const p = [0, 1].map(() => ({
    dac: false, on: false, duty: 0, pos: 0, timer: 0, period: 0,
    len: 0, lenEnable: false, env: mkEnv(),
    sweep: {pace: 0, dir: 0, shift: 0, timer: 0, shadow: 0, enabled: false},
  }));
  const w = {dac: false, on: false, level: 0, period: 0, timer: 0, pos: 0, len: 0, lenEnable: false, ram: Uint8Array.from(BOOT_WAVE)};
  const n = {dac: false, on: false, shift: 0, width: 0, div: 0, timer: 0, lfsr: 0, len: 0, lenEnable: false, env: mkEnv()};
  let power = false, nr50 = 0, nr51 = 0;

  const sweepCalc = (ch) => { // returns the new period or -1 on overflow (which silences the channel)
    const s = ch.sweep, delta = s.shadow >> s.shift;
    const f = s.dir ? s.shadow - delta : s.shadow + delta;
    if (f > 2047) { ch.on = false; return -1; }
    return f;
  };
  const trigger = (ch, kind) => {
    if (!ch.dac) return;
    ch.on = true;
    if (ch.len === 0) ch.len = kind === "wave" ? 256 : 64;
    if (kind === "pulse") {
      ch.timer = (2048 - ch.period) * 4;
      ch.env.vol = ch.env.init; ch.env.timer = ch.env.pace || 8;
      const s = ch.sweep;
      s.shadow = ch.period; s.timer = s.pace || 8; s.enabled = !!(s.pace || s.shift);
      if (s.shift) sweepCalc(ch); // the immediate overflow check
    } else if (kind === "wave") {
      ch.timer = (2048 - ch.period) * 2; ch.pos = 0;
    } else {
      ch.timer = (ch.div ? 16 * ch.div : 8) << ch.shift;
      ch.env.vol = ch.env.init; ch.env.timer = ch.env.pace || 8;
      ch.lfsr = 0;
    }
  };
  const powerOff = () => {
    for (const ch of [p[0], p[1], w, n]) { ch.on = false; ch.dac = false; ch.len = 0; ch.lenEnable = false; ch.period = 0; }
    for (const ch of [p[0], p[1], n]) { Object.assign(ch.env, mkEnv()); }
    p[0].duty = p[1].duty = 0; w.level = 0; n.shift = n.width = n.div = 0;
    Object.assign(p[0].sweep, {pace: 0, dir: 0, shift: 0}); nr50 = 0; nr51 = 0;
  };
  const write = (addr, v) => {
    if (addr >= 0xFF30 && addr <= 0xFF3F) { const i = (addr - 0xFF30) * 2; w.ram[i] = v >> 4; w.ram[i + 1] = v & 0xF; return; } // its memory has no power switch
    if (addr === 0xFF26) { const was = power; power = !!(v & 0x80); if (was && !power) powerOff(); return; }
    if (!power) return;
    if (addr === 0xFF24) { nr50 = v; return; }
    if (addr === 0xFF25) { nr51 = v; return; }
    if (addr >= 0xFF10 && addr <= 0xFF19) { // pulses
      const ch = addr < 0xFF15 ? p[0] : p[1];
      switch (addr - (addr < 0xFF15 ? 0xFF10 : 0xFF15)) {
        case 0: ch.sweep.pace = (v >> 4) & 7; ch.sweep.dir = (v >> 3) & 1; ch.sweep.shift = v & 7; break;
        case 1: ch.duty = v >> 6; ch.len = 64 - (v & 0x3F); break;
        case 2: ch.env.init = v >> 4; ch.env.dir = (v >> 3) & 1; ch.env.pace = v & 7; ch.dac = (v & 0xF8) !== 0; if (!ch.dac) ch.on = false; break;
        case 3: ch.period = (ch.period & 0x700) | v; break;
        case 4: ch.period = (ch.period & 0xFF) | ((v & 7) << 8); ch.lenEnable = !!(v & 0x40); if (v & 0x80) trigger(ch, "pulse"); break;
      }
      return;
    }
    if (addr >= 0xFF1A && addr <= 0xFF1E) {
      switch (addr - 0xFF1A) {
        case 0: w.dac = !!(v & 0x80); if (!w.dac) w.on = false; break;
        case 1: w.len = 256 - v; break;
        case 2: w.level = (v >> 5) & 3; break;
        case 3: w.period = (w.period & 0x700) | v; break;
        case 4: w.period = (w.period & 0xFF) | ((v & 7) << 8); w.lenEnable = !!(v & 0x40); if (v & 0x80) trigger(w, "wave"); break;
      }
      return;
    }
    if (addr >= 0xFF20 && addr <= 0xFF23) {
      switch (addr - 0xFF1F) {
        case 1: n.len = 64 - (v & 0x3F); break;
        case 2: n.env.init = v >> 4; n.env.dir = (v >> 3) & 1; n.env.pace = v & 7; n.dac = (v & 0xF8) !== 0; if (!n.dac) n.on = false; break;
        case 3: n.shift = v >> 4; n.width = (v >> 3) & 1; n.div = v & 7; break;
        case 4: n.lenEnable = !!(v & 0x40); if (v & 0x80) trigger(n, "noise"); break;
      }
    }
  };

  // ---- frame sequencer
  let seqAcc = 0, seqStep = 0;
  const clockLen = (ch) => { if (ch.lenEnable && ch.len > 0 && --ch.len === 0) ch.on = false; };
  const clockEnv = (ch) => {
    const e = ch.env;
    if (!e.pace || --e.timer > 0) return;
    e.timer = e.pace;
    const v = e.vol + (e.dir ? 1 : -1);
    if (v >= 0 && v <= 15) e.vol = v; // envelope reaching 0 does NOT turn the channel off
  };
  const clockSweep = () => {
    const ch = p[0], s = ch.sweep;
    if (--s.timer > 0) return;
    s.timer = s.pace || 8;
    if (!s.enabled || !s.pace) return;
    const f = sweepCalc(ch);
    if (f >= 0 && s.shift) { s.shadow = f; ch.period = f; sweepCalc(ch); }
  };
  const seqTick = () => {
    seqStep = (seqStep + 1) & 7;
    if ((seqStep & 1) === 0) { clockLen(p[0]); clockLen(p[1]); clockLen(w); clockLen(n); }
    if (seqStep === 2 || seqStep === 6) clockSweep();
    if (seqStep === 7) { clockEnv(p[0]); clockEnv(p[1]); clockEnv(n); }
  };

  // ---- register writes, indexed by sample position; `pend` holds the ones not yet applied, sorted
  let pend = [], pi = 0, count = 0;
  const cmp = (a, b) => a.i - b.i || a.order - b.order;

  // DAC: 0-15 -> 0..2, and the output stage below takes the middle away. Zero is zero whatever is switched: the chip's
  // DAC rests at -1 while on and at 0 while off, so a driver that switches it (or the panning, or NR50) around a soft
  // drum made a thump ten times the drum's level, which no other player of these files has and which held the whole
  // song's loudness down (LOUD_PEAK_CAP). Panning folds to mono: both sides 1, one side ½, unrouted 0; NR50 scales by
  // (L+1 + R+1)/16.
  const dac = v => v / 7.5;
  const gain = (bit) => {
    const l = (nr51 >> (bit + 4)) & 1, r = (nr51 >> bit) & 1;
    const lv = ((nr50 >> 4) & 7) + 1, rv = (nr50 & 7) + 1;
    return 0.25 * (l * lv + r * rv) / 16; // 0.25: four channels sum inside ±1
  };
  // the console's output stage is AC-coupled: strip the DC of a channel that plays
  const hp = Math.exp(-2 * Math.PI * 20 / sampleRate);
  const fst = {};
  for (const name of GB_PARTS) fst[name] = {pi: 0, po: 0};

  let pos = 0;
  const renderInto = (out, offset, cnt) => {
    const base = offset - pos;
    const end = pos + cnt;
    for (let i = pos; i < end; i++) {
      while (pi < pend.length && pend[pi].i <= i) { write(pend[pi].addr, pend[pi].value); pi++; }
      seqAcc += cps;
      while (seqAcc >= SEQ_CYCLES) { seqAcc -= SEQ_CYCLES; seqTick(); }
      const o = i + base;
      // Every channel gives its average over the output sample, not the step it is on at the end of it. The noise
      // register runs up to 524 kHz, twelve steps in a sample: one of them read alone gave the hiss of every fast drum
      // at full level, 11 to 15 dB too loud; a high wave note folded down to a wrong pitch the same way.
      // pulses: duty step every (2048 - period) * 4 T-states
      for (let k = 0; k < 2; k++) {
        const ch = p[k];
        if (ch.dac && power) {
          const table = DUTY[ch.duty], per = (2048 - ch.period) * 4;
          let sum = 0, left = cps;
          while (ch.timer <= left) { sum += table[ch.pos] * ch.timer; left -= ch.timer; ch.timer = per; ch.pos = (ch.pos + 1) & 7; }
          ch.timer -= left; sum += table[ch.pos] * left;
          out[k ? "pulse2" : "pulse1"][o] = dac(ch.on ? ch.env.vol * sum / cps : 0) * gain(k);
        }
      }
      // wave: one 4-bit sample every (2048 - period) * 2 T-states, 32 per pass
      if (w.dac && power) {
        const on = w.on && w.level > 0, down = w.level - 1, per = (2048 - w.period) * 2;
        let sum = 0, left = cps;
        while (w.timer <= left) { if (on) sum += (w.ram[w.pos] >> down) * w.timer; left -= w.timer; w.timer = per; w.pos = (w.pos + 1) & 31; }
        w.timer -= left; if (on) sum += (w.ram[w.pos] >> down) * left;
        out.wave[o] = dac(sum / cps) * gain(2);
      }
      // noise: LFSR clocked every (div ? 16*div : 8) << shift T-states
      if (n.dac && power) {
        let high = 0, left = cps; // T-states of this sample the output bit was high
        if (n.shift < 14) {
          const per = (n.div ? 16 * n.div : 8) << n.shift;
          while (n.timer <= left) {
            if (n.lfsr & 1) high += n.timer;
            left -= n.timer; n.timer = per;
            const x = ((n.lfsr ^ (n.lfsr >> 1)) & 1) ^ 1; // XNOR of bits 0,1 feeds bit 15 (and 7 in short mode)
            n.lfsr = (n.lfsr & 0x7FFF) | (x << 15);
            if (n.width) n.lfsr = (n.lfsr & ~0x80) | (x << 7);
            n.lfsr >>= 1;
          }
          n.timer -= left;
        }
        if (n.lfsr & 1) high += left;
        out.noise[o] = dac(n.on ? n.env.vol * high / cps : 0) * gain(3);
      }
    }
    for (const name of GB_PARTS) {
      const buf = out[name], f = fst[name];
      let prevIn = f.pi, prevOut = f.po;
      for (let i = offset; i < offset + cnt; i++) {
        const x = buf[i];
        const y = x - prevIn + hp * prevOut;
        prevIn = x; prevOut = y; buf[i] = y;
      }
      f.pi = prevIn; f.po = prevOut;
    }
    pos = end;
    return out;
  };

  // every value the next sample depends on (step 8's window seek), the writes not yet applied included
  const snapshot = () => ({...structuredClone({p, w, n, fst, power, nr50, nr51, seqAcc, seqStep, count, pos}), pend: pend.slice(pi)});
  const restore = s => {
    setDeepGb(p, s.p); setDeepGb(w, s.w); setDeepGb(n, s.n); setDeepGb(fst, s.fst);
    power = s.power; nr50 = s.nr50; nr51 = s.nr51; seqAcc = s.seqAcc; seqStep = s.seqStep; count = s.count; pos = s.pos;
    pend = s.pend.slice(); pi = 0;
  };
  return {
    snapshot, restore,
    push(list) { // APU log entries, in log order, after every entry pushed before
      if (pi) { pend = pend.slice(pi); pi = 0; }
      const fresh = [];
      for (const wr of list) {
        const t = wr.frame * frameSec + (wr.cycle || 0) / GB_CLOCK;
        fresh.push({i: Math.floor(t * sampleRate), addr: wr.addr, value: wr.value, order: count++});
      }
      pend = pend.length ? pend.concat(fresh) : fresh;
      pend.sort(cmp);
    },
    renderInto,
    render(cnt) { return renderInto({pulse1: new Float32Array(cnt), pulse2: new Float32Array(cnt), wave: new Float32Array(cnt), noise: new Float32Array(cnt)}, 0, cnt); },
    get pos() { return pos; },
  };
}

export async function renderApu(apuLog, frames, frameSec, opts = {}) {
  const sampleRate = opts.sampleRate || 44100;
  const keepFrames = opts.keepFrames || frames;
  const seconds = keepFrames * frameSec;
  const N = Math.ceil(seconds * sampleRate);
  const out = {
    pulse1: new Float32Array(N), pulse2: new Float32Array(N),
    wave: new Float32Array(N), noise: new Float32Array(N),
    sampleRate, seconds,
  };
  const r = createGbApuRenderer({sampleRate, frameSec});
  r.push(apuLog);
  const now = () => (typeof performance !== "undefined" ? performance.now() : Date.now());
  let last = now();
  for (let i = 0; i < N; i += 0x4000) {
    r.renderInto(out, i, Math.min(0x4000, N - i));
    if (i + 0x4000 < N && now() - last >= 35) {
      if (opts.onProgress) opts.onProgress((i + 0x4000) / N);
      await microYield();
      last = now();
    }
  }
  return out;
}

// The fill session's Game Boy stream (docs/plans/2026-11-29-stream-all-chips.md step 2) — createNsfStream's twin:
// render(n) runs play calls until no frame still to come can land a write inside the slice (a frame's writes land
// at or after its own start), feeds them, renders n samples. Same output as renderApu over runGBS's whole capture,
// bit for bit. run: gbs.mjs createGbsRun(gbs, song); total: gbsFrames(gbs, secs); reconstruct (gbs/notes.mjs) and
// primeLead (nsf/notes.mjs), for the lead — passed in, not imported (createNsfStream says why).
export function createGbsStream(run, total, {sampleRate = 44100, reconstruct, primeLead} = {}) {
  const frameSec = run.frameSec;
  const N = Math.ceil(total * frameSec * sampleRate);
  const r = createGbApuRenderer({sampleRate, frameSec});
  let fed = 0, pos = 0;
  const feed = () => { if (run.apuLog.length > fed) { r.push(run.apuLog.slice(fed)); fed = run.apuLog.length; } };
  let keepLog = true; // false (dropHistory, a window session): the log is emptied as it is fed — capture() is gone
  const stepTo = f => { f = Math.min(total, f); if (f > run.frames) { run.step(f - run.frames); feed(); if (!keepLog) { run.apuLog.length = 0; fed = 0; } } };
  feed(); // the player's power-on writes and INIT's
  const leadOf = () => {
    if (!reconstruct) return 0;
    const ev = reconstruct(run.apuLog, run.frames, frameSec);
    return ev.length ? Math.min(...ev.map(e => e.startFrame)) * frameSec : null;
  };
  const leadSec = primeLead ? primeLead(sec => stepTo(Math.ceil(sec / frameSec)), leadOf, total * frameSec) : 0;
  return {
    sampleRate, seconds: total * frameSec, frames: N, tracks: GB_PARTS.slice(), leadSec, sequential: true,
    render(cnt) {
      cnt = Math.max(0, Math.min(cnt, N - pos));
      const end = pos + cnt;
      // the next frame's earliest write lands on floor(((F+1) × frameSec + 0) × rate): render below it only
      while (run.frames < total && Math.floor(((run.frames + 1) * frameSec + 0 / GB_CLOCK) * sampleRate) < end) stepTo(run.frames + 1);
      const out = r.render(cnt);
      pos = end;
      return out;
    },
    seek(frame) { if (frame !== pos) throw new Error("a register stream only plays forward (seek " + frame + " at " + pos + ")"); },
    // step 8 (tools/nsf/apu-render.mjs createNsfStream says how the logs fare)
    snapshot() { return {run: run.snapshot(), r: r.snapshot(), pos}; },
    restore(s) { run.restore(s.run); r.restore(s.r); pos = s.pos; run.apuLog.length = 0; fed = 0; },
    dropHistory() { keepLog = false; run.apuLog.length = 0; fed = 0; },
    capture() { return {apuLog: run.apuLog, frames: run.frames, frameSec}; },
    get pos() { return pos; },
  };
}
