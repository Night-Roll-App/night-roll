// GBS loader + playback driver — tools/nsf/nsf.mjs for the Game Boy: runs a
// song's INIT, then calls PLAY at the header's rate (timer or v-blank),
// logging every APU register write ($FF10-$FF3F) with a (frame, order,
// cycle) timestamp. No audio is rendered — the log IS the output.
// Format facts: tools/gbs/RESEARCH.md §1.
import { SM83 } from "./cpu-sm83.mjs";
import { microYield } from "../nsf/nsf.mjs";
import { fieldCredit } from "../credit.mjs";
export { CREDIT_V, cleanCredit, musicByCredit } from "../credit.mjs"; // as tools/nsf/nsf.mjs: the import reads them off the chip's module set

export const GB_CLOCK = 4194304;            // DMG master clock, Hz
const VBLANK_HZ = GB_CLOCK / 70224;         // 59.7275 Hz, one LCD frame
const TIMER_HZ = [4096, 262144, 65536, 16384]; // TAC bits 1-0

export function parseGBS(buf) {
  const d = new Uint8Array(buf);
  if (String.fromCharCode(d[0], d[1], d[2]) !== "GBS") throw new Error("not a GBS file");
  const str = (off, len) => {
    let s = "";
    for (let i = off; i < off + len && d[i]; i++) s += String.fromCharCode(d[i]);
    return s;
  };
  const u16 = o => d[o] | (d[o + 1] << 8);
  const tma = d[0x0E], tac = d[0x0F];
  // play rate: TAC bit 2 picks the timer, else v-blank; bit 7 = CGB double speed
  let playRateHz = VBLANK_HZ;
  if (tac & 0x04) {
    playRateHz = TIMER_HZ[tac & 3] / (256 - tma);
    if (tac & 0x80) playRateHz *= 2;
  }
  return {
    version: d[3],
    songs: d[4],
    startSong: d[5],           // 1-based (INIT wants it 0-based)
    loadAddr: u16(0x06),
    initAddr: u16(0x08),
    playAddr: u16(0x0A),
    sp: u16(0x0C),
    tma, tac,
    timerMode: !!(tac & 0x04),
    playRateHz,
    name: str(0x10, 32),
    artist: str(0x30, 32),
    credit: fieldCredit(d.subarray(0x30, 0x50)), // the author as a composer credit: "" for "<?>" (tools/credit.mjs)
    copyright: str(0x50, 32),
    data: d.subarray(0x70),
  };
}

// The sound chip as the driver can read it back: which channels play (NR52 bits 0-3) and the registers with their
// write-only bits set (Pan Docs "Audio Registers"). A driver asks NR52 before it starts a channel, or waits for one to
// end, so the bits are the chip's real state: trigger, DAC, length counter, pulse 1's sweep overflow, power. Times are
// T-states since power-on; the 512 Hz sequencer counts from there, as in apu-render.mjs (tests/gbs-chip.test.mjs holds
// the two together). Clocked only when somebody reads or writes, so a driver that never asks pays next to nothing.
const READ_BITS = [0x80, 0x3F, 0x00, 0xFF, 0xBF, 0xFF, 0x3F, 0x00, 0xFF, 0xBF, 0x7F, 0xFF, 0x9F, 0xFF, 0xBF, 0xFF, 0xFF, 0x00, 0x00, 0xBF, 0x00, 0x00, 0x70];
// The registers as the boot ROM leaves them, and a table in wave memory (the console's own is never written by some
// songs, and would sound as nothing): what other players of these files start from. 32 four-bit samples.
const BOOT_REGS = [0x80, 0xBF, 0xF3, 0xFF, 0xBF, 0xFF, 0x3F, 0x00, 0xFF, 0xBF, 0x7F, 0xFF, 0x9F, 0xFF, 0xBF, 0xFF, 0xFF, 0x00, 0x00, 0xBF];
export const BOOT_WAVE = [0xAC, 0xDD, 0xDA, 0x48, 0x36, 0x02, 0xCF, 0x16, 0x2C, 0x04, 0xE5, 0x2C, 0xAC, 0xDD, 0xDA, 0x48].flatMap(b => [b >> 4, b & 15]);
const SEQ_TICK = GB_CLOCK / 512;
export function createGbChipState() {
  const regs = new Uint8Array(0x30); // FF10-FF3F as written
  regs.set(BOOT_REGS); for (let i = 0; i < 16; i++) regs[0x20 + i] = BOOT_WAVE[2 * i] << 4 | BOOT_WAVE[2 * i + 1];
  let s = {power: false, tick: 0, on: [false, false, false, false], len: [0, 0, 0, 0], swTimer: 0, swShadow: 0, swOn: false, period: 0};
  const dac = i => i === 2 ? !!(regs[0x0A] & 0x80) : !!(regs[i * 5 + 2] & 0xF8);
  const sweepNext = () => {
    const f = s.swShadow + (regs[0] & 8 ? -1 : 1) * (s.swShadow >> (regs[0] & 7));
    if (f > 2047) s.on[0] = false;
    return f;
  };
  const clock = t => {
    const to = Math.floor(t / SEQ_TICK);
    if (!s.swOn && !s.on.includes(true)) { if (to > s.tick) s.tick = to; return; }
    while (s.tick < to) {
      const k = ++s.tick & 7;
      if (!(k & 1)) for (let i = 0; i < 4; i++) if (regs[i * 5 + 4] & 0x40 && s.len[i] > 0 && --s.len[i] === 0) s.on[i] = false;
      if (k === 2 || k === 6) sweepTick();
    }
  };
  const sweepTick = () => {
    const pace = (regs[0] >> 4) & 7;
    if (--s.swTimer > 0) return;
    s.swTimer = pace || 8;
    if (!s.swOn || !pace) return;
    const f = sweepNext();
    if (f <= 2047 && regs[0] & 7) { s.swShadow = s.period = f; sweepNext(); }
  };
  return {
    write(t, addr, v) {
      clock(t);
      const r = addr - 0xFF10;
      if (r === 0x16) {
        const was = s.power;
        s.power = !!(v & 0x80);
        if (was && !s.power) { regs.fill(0, 0, 0x16); s.on.fill(false); s.len.fill(0); s.period = 0; }
        return;
      }
      if (r >= 0x20) { regs[r] = v; return; }
      if (!s.power || r > 0x16) return;
      regs[r] = v;
      const i = (r / 5) | 0;
      if (i > 3) return;
      const k = r % 5;
      if (i === 0 && k === 3) s.period = (s.period & 0x700) | v;
      if (i === 0 && k === 4) s.period = (s.period & 0xFF) | ((v & 7) << 8);
      if (k === 1) s.len[i] = i === 2 ? 256 - v : 64 - (v & 0x3F);
      if ((k === 2 || (i === 2 && k === 0)) && !dac(i)) s.on[i] = false;
      if (k === 4 && v & 0x80 && dac(i)) {
        s.on[i] = true;
        if (!s.len[i]) s.len[i] = i === 2 ? 256 : 64;
        if (i === 0) {
          const pace = (regs[0] >> 4) & 7;
          s.swShadow = s.period; s.swTimer = pace || 8; s.swOn = !!(regs[0] & 0x77);
          if (regs[0] & 7) sweepNext();
        }
      }
    },
    read(t, addr) {
      const r = addr - 0xFF10;
      if (r >= 0x20) return regs[r];
      if (r > 0x16) return 0xFF;
      if (r < 0x16) return regs[r] | READ_BITS[r];
      clock(t);
      return (s.power ? 0x80 : 0) | 0x70 | (s.on[0] ? 1 : 0) | (s.on[1] ? 2 : 0) | (s.on[2] ? 4 : 0) | (s.on[3] ? 8 : 0);
    },
    snapshot: () => ({regs: regs.slice(), s: structuredClone(s)}),
    restore(o) { regs.set(o.regs); s = structuredClone(o.s); },
  };
}

// old: what a reader before 2026-12-28 heard, for gbsLeftOut alone: every channel plays, a page past the end wraps
function makeRun(gbs, song1, old = false) { // shared machine state for the sync and async runners
  // ROM is a flat image with the file's data laid at loadAddr; 16K pages
  // are cut from that image ("aligned relative to the load address")
  const end = gbs.loadAddr + gbs.data.length;
  const rom = new Uint8Array(Math.max(0x8000, Math.ceil(end / 0x4000) * 0x4000));
  rom.set(gbs.data, gbs.loadAddr);
  const pages = rom.length >> 14;
  let page = 1;                             // the switchable slot ($4000-$7FFF)
  // a cartridge decodes only the address lines its size needs: a page past the end is the page with the high bits cut
  // (a rip keeps the few pages with music, and a driver may still name the whole cartridge's)
  const pageMask = (1 << Math.ceil(Math.log2(pages))) - 1;
  const vram = new Uint8Array(0x2000), xram = new Uint8Array(0x2000);
  const wram = new Uint8Array(0x2000), oam = new Uint8Array(0xA0);
  const io = new Uint8Array(0x80), hram = new Uint8Array(0x7F);
  let ie = 0;
  const apuLog = [];                        // {frame, order, cycle, addr, value}
  // Time. The timer calls PLAY every `period` T-states: the header's rate until the driver writes TMA or TAC, which
  // some do for every song (its tempo). A new TMA counts from the next overflow on. A call that comes due while the
  // last one still runs waits for it, and only one waits (the interrupt flag is one bit). The log's `frame` is a unit
  // of time, `unit` T-states, not a call: with a steady rate call N is frame N, as ever.
  const headerPeriod = Math.round(GB_CLOCK / gbs.playRateHz); // whole T-states, as every period is
  const periodOf = () => gbs.timerMode ? ((256 - io[0x06]) * GB_CLOCK / TIMER_HZ[io[0x07] & 3]) / (gbs.tac & 0x80 ? 2 : 1) : headerPeriod;
  let order = 0, lastFrame = 0, frameStart = 0, start = 0; // the running call: its start in cpu.cycles, and on the clock
  let due = 0, busy = 0, unit = 0, differs = false;
  const chip = createGbChipState();
  const clockNow = () => start + cpu.cycles - frameStart;
  const log = (addr, value) => {
    const t = clockNow(), frame = Math.floor(t / unit);
    if (frame !== lastFrame) { lastFrame = frame; order = 0; }
    chip.write(t, addr, value);
    apuLog.push({frame, order: order++, cycle: t - frame * unit, addr, value});
  };
  // The GBS player, not the driver, powers the APU before INIT (NR52 = $80,
  // NR50 = $77, NR51 = $FF — gbsplay's init; the same rule as nsf.mjs's $4015).
  // Tetris, Pokémon Red, Super Mario Land, Link's Awakening, Metroid II and
  // Wario Land never write NR52 themselves and every track came back silent
  // (2026-09-27); Kirby, which does, sees the same log after its own write.
  io[0x06] = gbs.tma; io[0x07] = gbs.tac;
  unit = periodOf();

  let cpu; // assigned below; the bus reads its cycle counter for DIV/LY
  const bus = {
    read(a) {
      if (a < 0x4000) return rom[a];
      if (a < 0x8000) { const i = (old ? page % pages : page & pageMask) * 0x4000 + (a - 0x4000); return i < rom.length ? rom[i] : 0xFF; }
      if (a < 0xA000) return vram[a - 0x8000];
      if (a < 0xC000) return xram[a - 0xA000];
      if (a < 0xE000) return wram[a - 0xC000];
      if (a < 0xFE00) return wram[a - 0xE000];  // echo RAM
      if (a < 0xFEA0) return oam[a - 0xFE00];
      if (a < 0xFF00) return 0xFF;
      if (a === 0xFF04) return (cpu.cycles >> 8) & 0xFF;              // DIV: 16384 Hz off the master clock
      if (a === 0xFF44) return Math.floor(cpu.cycles / 456) % 154;    // LY: a rolling scanline so wait loops terminate
      if (a >= 0xFF10 && a <= 0xFF3F) {
        const v = chip.read(clockNow(), a);
        if (old && a === 0xFF26) return (v & 0x80) | 0x0F;
        if (a === 0xFF26 && (v & 0x0F) !== 0x0F) differs = true;
        return v;
      }
      if (a < 0xFF80) return io[a - 0xFF00];
      if (a < 0xFFFF) return hram[a - 0xFF80];
      return ie;
    },
    write(a, v) {
      if (a < 0x2000) return;                                  // RAM enable
      if (a < 0x4000) { page = v || 1; if ((page & pageMask) !== page % pages) differs = true; return; }               // MBC1 page select (0 reads as 1)
      if (a < 0x8000) return;                                  // upper-bank / mode selects: spec says ignore
      if (a < 0xA000) { vram[a - 0x8000] = v; return; }
      if (a < 0xC000) { xram[a - 0xA000] = v; return; }
      if (a < 0xE000) { wram[a - 0xC000] = v; return; }
      if (a < 0xFE00) { wram[a - 0xE000] = v; return; }
      if (a < 0xFEA0) { oam[a - 0xFE00] = v; return; }
      if (a < 0xFF00) return;
      if (a === 0xFFFF) { ie = v; return; }
      if (a >= 0xFF80) { hram[a - 0xFF80] = v; return; }
      if (a >= 0xFF10 && a <= 0xFF3F) log(a, v);
      io[a - 0xFF00] = v; // other I/O (timer, LCD, joypad) is write-and-forget
    },
  };

  cpu = new SM83(bus);
  cpu.rstBase = gbs.loadAddr; // "a GBS player vectors RSTs relative to the load address"
  const SENTINEL = 0xFEA0;    // return address in the unusable region: halts execution
  const callsub = (addr, a, at) => {
    cpu.halted = false;
    cpu.a = a;
    cpu.sp = gbs.sp;
    cpu.push16(SENTINEL);
    cpu.pc = addr;
    frameStart = cpu.cycles; start = at;
    let guard = 0;
    while (cpu.pc !== SENTINEL && !cpu.halted && guard++ < 4_000_000) cpu.step();
    if (guard >= 4_000_000) throw new Error("runaway subroutine at frame " + Math.floor(at / unit));
    busy = start + cpu.cycles - frameStart; start = busy; frameStart = cpu.cycles;
  };
  for (const [a, v] of [[0xFF26, 0x80], [0xFF24, 0x77], [0xFF25, 0xFF]]) { io[a - 0xFF00] = v; log(a, v); }
  // PLAY calls until the clock has passed frame f
  const playTo = f => {
    const end = (f + 1) * unit;
    for (;;) {
      const p = periodOf();
      while (due + p <= busy) due += p; // missed while a call ran on: one is kept, the rest never happen
      const at = Math.max(due, busy);
      if (at >= end) return;
      if (at > due) differs = true;
      due += p;
      callsub(gbs.playAddr, 0, at);
    }
  };

  // the machine at a play-call boundary, for a window session's seek (tools/nsf/nsf.mjs makeRun says more)
  const snapshot = () => ({vram: vram.slice(), xram: xram.slice(), wram: wram.slice(), oam: oam.slice(), io: io.slice(), hram: hram.slice(), ie, page, order, lastFrame, frameStart, start, due, busy, unit, differs, chip: chip.snapshot(), cpu: {...cpu, bus: undefined}});
  const restore = s => {
    vram.set(s.vram); xram.set(s.xram); wram.set(s.wram); oam.set(s.oam); io.set(s.io); hram.set(s.hram);
    ie = s.ie; page = s.page; order = s.order; lastFrame = s.lastFrame; frameStart = s.frameStart; start = s.start; due = s.due; busy = s.busy; unit = s.unit; differs = s.differs; chip.restore(s.chip);
    const bus0 = cpu.bus; Object.assign(cpu, s.cpu); cpu.bus = bus0;
  };
  // INIT, and the song's own rate as the unit of time: a driver that sets its tempo does it in INIT or in the first
  // call, so one call is tried and taken back
  callsub(gbs.initAddr, song1 - 1, 0); // A = song, zero-based
  due = periodOf();
  if (gbs.timerMode) {
    const s = snapshot(), n = apuLog.length;
    try { playTo(1); } catch (err) { /* it will throw again when it is really run */ }
    const p = periodOf();
    restore(s); apuLog.length = n;
    if (p !== unit) { for (const w of apuLog) { const t = w.frame * unit + w.cycle; w.frame = Math.floor(t / p); w.cycle = t - w.frame * p; lastFrame = w.frame; } unit = p; due = p; differs = true; }
  }
  return {apuLog, playTo, snapshot, restore, unit, steady: unit === headerPeriod, get differs() { return differs; }};
}

// The capture a frame at a time — tools/nsf/nsf.mjs createNsfRun for the Game Boy (docs/plans/
// 2026-11-29-stream-all-chips.md): INIT here, step(k) runs the play calls of k more frames and appends to apuLog.
export function createGbsRun(gbs, songIndex1Based, old = false) {
  const m = makeRun(gbs, songIndex1Based, old);
  let f = 0;
  return {
    apuLog: m.apuLog, frameSec: m.steady ? 1 / gbs.playRateHz : m.unit / GB_CLOCK,
    get frames() { return f; },
    // does this song hear something else from the chip, or run at another rate, than before 2026-12-28?
    get differs() { return m.differs; },
    step(k = 1) { for (let i = 0; i < k; i++) m.playTo(++f); return f; },
    snapshot() { return {m: m.snapshot(), f}; },
    restore(s) { m.restore(s.m); f = s.f; },
  };
}
// x: a run (its song's own rate) or a parsed file (the header's)
export const gbsFrames = (x, seconds) => Math.round(seconds / (x.frameSec || 1 / x.playRateHz));

export function runGBS(gbs, songIndex1Based, seconds) {
  const run = createGbsRun(gbs, songIndex1Based);
  const frames = gbsFrames(run, seconds);
  run.step(frames);
  return {apuLog: run.apuLog, frames, frameSec: run.frameSec};
}

// Browser twin of runGBS: identical emulation, yields to the event loop on a
// time budget so a long capture can't trip iOS Safari's watchdog (the NSF
// pipeline's 2026-08-16 lesson; see runNSFAsync). onProgress(0..1) optional.
export async function runGBSAsync(gbs, songIndex1Based, seconds, onProgress, budgetMs = 35) {
  const now = () => (typeof performance !== "undefined" ? performance.now() : Date.now());
  const run = createGbsRun(gbs, songIndex1Based);
  const frames = gbsFrames(run, seconds);
  let last = now();
  for (let f = 1; f <= frames; f++) {
    run.step(1);
    if (now() - last >= budgetMs) {
      if (onProgress) onProgress(f / frames);
      await microYield();
      last = now();
    }
  }
  return {apuLog: run.apuLog, frames, frameSec: run.frameSec};
}

// Did a reader before 2026-12-28 hear this song differently (createGbsRun's `differs`)? For songs a device already
// holds (src/import/capture.js impReaderBackfill): only these are captured again. Most answer within a second of music.
export async function gbsReadsAgain(gbs, songIndex1Based, seconds, stop = () => false, budgetMs = 12) {
  const now = () => (typeof performance !== "undefined" ? performance.now() : Date.now());
  const run = createGbsRun(gbs, songIndex1Based), frames = gbsFrames(run, seconds);
  let last = now();
  for (let f = 1; f <= frames && !run.differs; f++) {
    run.step(1); run.apuLog.length = 0;
    if (now() - last >= budgetMs) { if (stop()) return null; await microYield(); last = now(); }
  }
  return run.differs;
}
// Did that reader hear nothing in this song (silence, or a driver that waited for ever, maybe after some notes: the
// import refused those whole) where this one hears notes? Those
// songs were left out of an album at its import, or of the playlist that came with it. reconstruct: gbs/notes.mjs's.
// null: stopped.
export async function gbsLeftOut(gbs, songIndex1Based, reconstruct, stop = () => false, budgetMs = 12) {
  const now = () => (typeof performance !== "undefined" ? performance.now() : Date.now());
  let last = now();
  const hears = async old => { // notes, and it runs on without a fault: a slot that ends in one is no song
    let any = false;
    let run; try { run = createGbsRun(gbs, songIndex1Based, old); } catch (err) { return false; }
    const frames = gbsFrames(run, 75), step = Math.ceil(frames / 30);
    while (run.frames < frames) {
      const to = Math.min(frames, run.frames + step);
      while (run.frames < to) {
        try { run.step(1); } catch (err) { return false; }
        if (now() - last >= budgetMs) { if (stop()) return null; await microYield(); last = now(); }
      }
      any = any || reconstruct(run.apuLog, run.frames, run.frameSec).length > 0;
    }
    return any;
  };
  const before = await hears(true);
  return before === null ? null : before ? false : hears(false);
}
