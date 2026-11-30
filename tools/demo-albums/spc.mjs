// "Glass Meridian": the SNES demo album — one tagged .spc per song of Josh's,
// zipped. Each file is a 64 KB sound-RAM image holding our own SPC700 player
// (reading stream.mjs's register stream, here DSP writes on a 2 ms timer),
// three instruments synthesized here from sine harmonics and BRR-encoded by
// tools/spc/brr.mjs, and the song's stream. Eight voices: seven play every
// pitched track as written, no thinning; voice 7 plays the drums on the
// DSP's noise generator, one hit at a time.
import { loadSong, cutNotes, drumLine, midiHz } from "./score.mjs";
import { encodeStream } from "./stream.mjs";
import { encodeBRR } from "../spc/brr.mjs";
import { makeZip } from "./zip.mjs";

export const SPC_TICK_SEC = 0.002;  // timer 0 at 8000 / 16 Hz: tools/spc/notes.mjs's own tick
export const SPC_ALBUM = {
  file: "glass-meridian", game: "Glass Meridian", artist: "Night Roll", dumper: "Night Roll",
  comment: "2026 Night Roll", date: "11/29/2026",
  // track 1 first (the album's play button starts there); title = the song's own title
  songs: [{id: "nightroll/blades-under-a-red-moon", title: "Blades Under a Red Moon"}, {id: "CM6-G7b9", title: "Baseball Beach Song"}, {id: "nightroll/night-black", title: "Night Black"}],
};
SPC_ALBUM.titles = SPC_ALBUM.songs.map(s => s.title);

// Instruments: one looped cycle of summed sine harmonics (root = 32000 / N Hz,
// exact, so the importer's root estimate has nothing to guess), and an ADSR.
// ADSR1 = $80 | DR << 4 | AR; ADSR2 = SL << 5 | SR (dsp-state.mjs's rates).
export const INSTRUMENTS = [
  {name: "glass piano", N: 64, harm: [1, 0.42, 0.24, 0.13, 0.07, 0.04, 0.02], ar: 15, dr: 2, sl: 4, sr: 6, vol: 0x58, pan: -0.1},
  {name: "soft pad", N: 64, harm: [1, 0.22, 0.09, 0.04], ar: 12, dr: 4, sl: 5, sr: 6, vol: 0x3A, pan: 0.15},
  {name: "round bass", N: 256, harm: [1, 0.45, 0.2, 0.08], ar: 15, dr: 3, sl: 5, sr: 5, vol: 0x60, pan: 0},
];
const ROLE_INST = {lead: 0, second: 1, extra: 1, bass: 2};
// drums: voice 7 with NON set; the noise clock (FLG bits 0-4) picks the drum
// the capture reads (tools/spc/notes.mjs noiseDrum: <12 kick, <22 snare,
// else hat); ADSR a quick fall, so a hit dies out even before its key-off
export const DRUM_VOICE = 7;
export const SPC_DRUM = {kick: {clock: 8, vol: 0x50}, snare: {clock: 18, vol: 0x40}, hat: {clock: 28, vol: 0x22}, crash: {clock: 26, vol: 0x2C}};
const DRUM_ADSR = [0x80 | 6 << 4 | 15, 1 << 5 | 18];
const DIR_PAGE = 0x03, SAMPLE_AT = 0x0400, CODE = 0x0200, ECHO_PAGE = 0xC0, ECHO_EDL = 4; // echo ring $C000-$DFFF
const RELEASE_TICKS = 5; // KOFF's release (env − 8 per sample) is ≤ 8 ms: a voice is reused after 10 ms

export function instrumentSamples() {
  return INSTRUMENTS.map(ins => {
    const pcm = new Float64Array(ins.N);
    for (let i = 0; i < ins.N; i++) for (let k = 0; k < ins.harm.length; k++) pcm[i] += ins.harm[k] * Math.sin(2 * Math.PI * (k + 1) * i / ins.N);
    const peak = Math.max(...pcm.map(Math.abs));
    const s16 = Int16Array.from(pcm, v => Math.round(10000 * v / peak));
    return {...ins, brr: encodeBRR(s16, {loopStart: 0}), rootHz: 32000 / ins.N};
  });
}

// the piece's notes, each on a voice: [{voice, inst, s, e, midi, vel, vol}], plus the voices it had to cut short
export function allocate(id, dir) {
  const p = loadSong(id, dir);
  const L = Math.round(p.cutSec / SPC_TICK_SEC);
  const notes = [], drums = [];
  const tick = sec => Math.round(sec / SPC_TICK_SEC);
  for (const t of p.tracks) {
    const kept = t.role === "drums" ? cutNotes(t.notes, p.cutSec) : cutNotes(t.notes, p.cutSec, p.loopSec);
    if (t.role === "drums") {
      for (const n of drumLine(kept, p.loopSec).line) {
        const s = tick(n.start), e = Math.max(s + 1, Math.min(tick(n.end), L - 1));
        if (s < L - 1) drums.push({track: t.name, drum: n.kind, s, e, midi: n.midi, vel: 1, voice: DRUM_VOICE});
      }
      continue;
    }
    const maxVel = Math.max(1, ...kept.map(n => n.vel));
    for (const n of kept) {
      const s = tick(n.start);
      const e = Math.max(s + 1, Math.min(tick(n.end), L - 1));
      if (s >= L - 1) continue;
      notes.push({track: t.name, inst: ROLE_INST[t.role], s, e, midi: n.midi, vel: n.vel / maxVel});
    }
  }
  for (let i = 0; i + 1 < drums.length; i++) if (drums[i].e > drums[i + 1].s - RELEASE_TICKS) drums[i].e = Math.max(drums[i].s + 1, drums[i + 1].s - RELEASE_TICKS);
  notes.sort((a, b) => a.s - b.s || a.inst - b.inst || b.midi - a.midi);
  const voices = Array.from({length: DRUM_VOICE}, () => ({until: -Infinity, inst: -1, note: null}));
  let stolen = 0, trimmed = 0;
  for (const n of notes) {
    let free = voices.map((v, i) => i).filter(i => voices[i].until + RELEASE_TICKS <= n.s);
    if (!free.length) { // a note ending right here (legato) makes room by ending its release early
      const ending = voices.map((v, i) => i).filter(i => voices[i].note && voices[i].until <= n.s && n.s - RELEASE_TICKS > voices[i].note.s)
        .sort((a, b) => voices[a].until - voices[b].until);
      if (ending.length) { const old = voices[ending[0]].note; old.e = Math.min(old.e, n.s - RELEASE_TICKS); trimmed++; free = [ending[0]]; }
    }
    if (!free.length) { // seven already busy: the one that started longest ago gives way
      const i = voices.map((v, k) => k).sort((a, b) => voices[a].note.s - voices[b].note.s)[0];
      const old = voices[i].note;
      if (n.s - RELEASE_TICKS <= old.s) { n.dropped = true; stolen++; continue; } // it only just started: this note gives way instead
      old.e = n.s - RELEASE_TICKS;
      stolen++;
      free = [i];
    }
    const pick = free.find(i => voices[i].inst === n.inst) ?? free[0];
    n.voice = pick;
    voices[pick] = {until: n.e, inst: n.inst, note: n};
  }
  return {notes: notes.filter(n => !n.dropped).concat(drums).sort((a, b) => a.s - b.s || a.voice - b.voice), loopTicks: L, loopTick: tick(p.loopSec), loopTo: p.loopTo, loopSec: p.loopSec, cutSec: p.cutSec, stolen, trimmed};
}

export function spcSong(id, dir, samples = instrumentSamples()) {
  const {notes, loopTicks, loopTick, loopTo, loopSec, cutSec, stolen} = allocate(id, dir);
  const setup = [
    [0x6C, 0x20], [0x0C, 0x40], [0x1C, 0x40], [0x2C, 0x00], [0x3C, 0x00], [0x5D, DIR_PAGE], [0x3D, 0x00], [0x2D, 0x00],
    [0x4D, 0x00], [0x5C, 0x00], [0x6D, ECHO_PAGE], [0x3D, 1 << DRUM_VOICE],
    [DRUM_VOICE * 16 + 4, 0], [DRUM_VOICE * 16 + 5, DRUM_ADSR[0]], [DRUM_VOICE * 16 + 6, DRUM_ADSR[1]], [DRUM_VOICE * 16 + 2, 0x00], [DRUM_VOICE * 16 + 3, 0x10], [0x7D, ECHO_EDL], [0x0D, 0x30],
    [0x0F, 0x7F], [0x1F, 0x00], [0x2F, 0x00], [0x3F, 0x00], [0x4F, 0x00], [0x5F, 0x00], [0x6F, 0x00], [0x7F, 0x00],
    [0x2C, 0x1C], [0x3C, 0x1C], [0x4D, 0xFF], [0x6C, 0x00], // echo: all voices, a soft 64 ms tail
  ];
  const ticks = new Map();
  const at = t => { if (!ticks.has(t)) ticks.set(t, {offs: 0, ons: []}); return ticks.get(t); };
  for (const n of notes) { at(n.s).ons.push(n); at(n.e).offs |= 1 << n.voice; }
  const fresh = () => Array.from({length: 8}, () => ({inst: -1, l: -1, r: -1}));
  let state = fresh(); // unknown at the loop point: from there each voice's first note writes it all again
  const ev = [];
  let seq = 0;
  let reset = loopTick === 0;
  for (const t of [...ticks.keys()].sort((a, b) => a - b)) {
    if (!reset && t >= loopTick) { state = fresh(); reset = true; }
    const {offs, ons} = ticks.get(t);
    const w = [[0x5C, offs]];
    let kon = 0;
    for (const n of ons) {
      if (n.drum) { // the noise clock is FLG's low bits; echo writes stay on
        const d = SPC_DRUM[n.drum], b = n.voice * 16;
        w.push([0x6C, d.clock], [b + 0, d.vol], [b + 1, d.vol]);
        kon |= 1 << n.voice;
        continue;
      }
      const b = n.voice * 16, ins = samples[n.inst], st = state[n.voice];
      if (st.inst !== n.inst) {
        w.push([b + 4, n.inst], [b + 5, 0x80 | ins.dr << 4 | ins.ar], [b + 6, ins.sl << 5 | ins.sr], [b + 7, 0x00]);
        st.inst = n.inst;
      }
      const v = Math.max(8, Math.round(ins.vol * n.vel));
      const l = Math.round(v * Math.min(1, 1 - ins.pan)), r = Math.round(v * Math.min(1, 1 + ins.pan));
      if (st.l !== l) { w.push([b + 0, l]); st.l = l; }
      if (st.r !== r) { w.push([b + 1, r]); st.r = r; }
      const pitch = Math.round(4096 * midiHz(n.midi) / ins.rootHz);
      if (pitch < 1 || pitch > 0x3FFF) throw new Error(ins.name + " can't play midi " + n.midi);
      w.push([b + 2, pitch & 0xFF], [b + 3, pitch >> 8]);
      kon |= 1 << n.voice;
    }
    if (kon) w.push([0x4C, kon]);
    ev.push({f: t, w, seq: seq++});
  }
  return {...encodeStream(setup, ev, loopTicks, loopTick), loopTicks, loopTick, loopTo, loopSec, notes, cutSec, stolen};
}

// The SPC700 player: pointer $00/$01 walks the stream, $02/$03 is the loop
// point; a wait of n reads timer 0's counter until n ticks have passed.
function player(stream, loop) {
  const c = [];
  const label = {}, fix = [];
  const here = () => CODE + c.length;
  const br = (op, to) => { c.push(op, 0); fix.push([c.length - 1, to]); };
  c.push(0xCD, 0xEF, 0xBD);                                       // MOV X,#$EF / MOV SP,X
  c.push(0x8F, stream & 0xFF, 0x00, 0x8F, stream >> 8, 0x01);     // stream pointer
  c.push(0x8F, loop & 0xFF, 0x02, 0x8F, loop >> 8, 0x03);         // loop pointer
  c.push(0x8F, 16, 0xFA, 0x8F, 0x01, 0xF1);                       // timer 0: 8 kHz / 16; on (IPL ROM off)
  label.run = here(); c.push(0x8D, 0x00);                         // MOV Y,#0
  label.next = here(); c.push(0xF7, 0x00, 0x3A, 0x00, 0x68, 0x80); // MOV A,[$00]+Y / INCW $00 / CMP A,#$80
  br(0xB0, "cmd");                                                // BCS cmd
  c.push(0xC4, 0xF2, 0xF7, 0x00, 0x3A, 0x00, 0xC4, 0xF3);         // MOV $F2,A / MOV A,[$00]+Y / INCW $00 / MOV $F3,A
  br(0x2F, "next");
  label.cmd = here(); c.push(0x68, 0xFF); br(0xF0, "wrap");       // CMP A,#$FF / BEQ wrap
  c.push(0x80, 0xA8, 0x7F, 0xFD);                                 // SETC / SBC A,#$7F / MOV Y,A
  label.wait = here(); c.push(0xE4, 0xFD); br(0xF0, "wait");      // MOV A,$FD / BEQ wait
  label.dec = here(); c.push(0xDC); br(0xF0, "run");              // DEC Y / BEQ run
  c.push(0x9C); br(0xD0, "dec"); br(0x2F, "wait");                // DEC A / BNE dec / BRA wait
  label.wrap = here(); c.push(0xBA, 0x02, 0xDA, 0x00); br(0x2F, "run"); // MOVW YA,$02 / MOVW $00,YA / BRA run
  for (const [i, to] of fix) { const rel = label[to] - (CODE + i + 1); if (rel < -128 || rel > 127) throw new Error("branch out of range"); c[i] = rel & 0xFF; }
  return c;
}

const putStr = (out, off, s, max) => { for (let i = 0; i < Math.min(max, s.length); i++) out[off + i] = s.charCodeAt(i) & 0x7F; };

export function buildSpcFile(i, dir, samples = instrumentSamples()) {
  const song = spcSong(SPC_ALBUM.songs[i].id, dir, samples);
  const ram = new Uint8Array(0x10000);
  let at = SAMPLE_AT;
  samples.forEach((s, k) => {
    const d = (DIR_PAGE << 8) + 4 * k;
    ram[d] = at & 0xFF; ram[d + 1] = at >> 8; ram[d + 2] = at & 0xFF; ram[d + 3] = at >> 8; // start = loop: the whole cycle loops
    ram.set(s.brr, at); at += s.brr.length;
  });
  const streamAt = (at + 0xFF) & ~0xFF;
  if (streamAt + song.bytes.length > ECHO_PAGE << 8) throw new Error("SPC stream runs into the echo ring: " + song.bytes.length + " bytes");
  ram.set(song.bytes, streamAt);
  const code = player(streamAt, streamAt + song.loopOff);
  if (CODE + code.length > DIR_PAGE << 8) throw new Error("player overruns the sample directory");
  ram.set(code, CODE);
  const A = SPC_ALBUM, out = new Uint8Array(0x10200);
  putStr(out, 0, "SNES-SPC700 Sound File Data v0.30", 33);
  out[0x21] = 26; out[0x22] = 26; out[0x23] = 26; out[0x24] = 30;
  out[0x25] = CODE & 0xFF; out[0x26] = CODE >> 8; out[0x2A] = 0x00; out[0x2B] = 0xEF;
  // ID666, text format. The tagged length stops a pass short of the loop
  // point: the importer captures length + 1 s, and that second must not
  // reach into the next pass.
  const seconds = Math.max(1, Math.floor(song.cutSec) - 1);
  putStr(out, 0x2E, A.titles[i], 32); putStr(out, 0x4E, A.game, 32); putStr(out, 0x6E, A.dumper, 16);
  putStr(out, 0x7E, A.comment, 32); putStr(out, 0x9E, A.date, 11);
  putStr(out, 0xA9, String(seconds), 3); putStr(out, 0xAC, "5000", 5); putStr(out, 0xB1, A.artist, 32);
  out[0xD2] = 0x30;
  out.set(ram, 0x100);
  out[0x10100 + 0x6C] = 0xE0; // DSP FLG as a fresh chip: reset + mute (the player's setup clears it)
  return {bytes: out, name: String(i + 1).padStart(2, "0") + " " + A.titles[i] + ".spc", song, seconds};
}

export function buildSpcAlbum(dir) {
  const samples = instrumentSamples();
  const files = SPC_ALBUM.songs.map((p, i) => buildSpcFile(i, dir, samples));
  return {files, zip: makeZip(files.map(f => ({name: f.name, bytes: f.bytes})))};
}
