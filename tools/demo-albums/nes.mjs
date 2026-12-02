// "Lantern Keep": the NES demo album — one .nsf holding three of Josh's
// songs, its .m3u, and the .nsfe twin (titles and lengths inside the file).
// The player is our own 6502 code (a twin of tools/nsf/make-test-nsf.mjs's
// makeScriptNSF, reading stream.mjs's compact stream, one per song); 2A03
// channels only, no expansion chip, no bank switching.
import { arrange, midiHz } from "./score.mjs";
import { encodeStream, toFrames } from "./stream.mjs";

const CLOCK = 1789773;
export const NES_SPEED_US = 16639;                  // NTSC play rate, the header's
export const NES_FRAME_SEC = NES_SPEED_US / 1e6;    // what runNSF steps by
export const NES_ALBUM = {
  file: "lantern-keep", game: "Lantern Keep", artist: "Night Roll", copyright: "2026 Night Roll",
  // track 1 first (the album's play button starts there); title = the song's own title
  songs: [{id: "nightroll/graveyard-2", title: "Graveyard"}, {id: "nightroll/ambush", title: "Ambush"}, {id: "threnody", title: "Threnody"}],
};
NES_ALBUM.titles = NES_ALBUM.songs.map(s => s.title);

// lead on pulse 1 (50% duty), second on pulse 2 (25%), bass on the triangle,
// drums on the noise channel.
// Pulses play in constant-volume mode and fade in software: from V one step
// every `step` frames down to H, then hold (the capture reads each $4000
// write as the note's level; tools/nsf/notes.mjs models no hardware envelope).
const PULSE = {
  lead: {base: 0x00, duty: 2, V: 12, H: 7, step: 3},
  second: {base: 0x04, duty: 1, V: 8, H: 5, step: 3},
};
const pulsePeriod = m => Math.round(CLOCK / (16 * midiHz(m)) - 1);
const triPeriod = m => Math.round(CLOCK / (32 * midiHz(m)) - 1);

function pulseWrites(v, notes, out, seq) {
  const maxVel = Math.max(1, ...notes.map(n => n.vel));
  const b = v.base, ctl = lv => v.duty << 6 | 0x30 | lv; // duty, length halted, constant volume
  notes.forEach((n, i) => {
    const next = notes[i + 1];
    const t = pulsePeriod(n.midi);
    if (t < 8 || t > 0x7FF) throw new Error("pulse can't play midi " + n.midi);
    const V = Math.max(v.H + 1, Math.min(15, Math.round(v.V * n.vel / maxVel)));
    // period first while the old level still rules; the $4003 write starts the note, the level opens it
    out.push({f: n.s, w: [[b + 2, t & 0xFF], [b + 3, 0x08 | t >> 8], [b + 0, ctl(V)]], seq: seq()});
    for (let k = 1; V - k >= v.H; k++) { const f = n.s + k * v.step; if (f >= n.e) break; out.push({f, w: [[b + 0, ctl(V - k)]], seq: seq()}); }
    if (!(next && next.s === n.e)) out.push({f: n.e, w: [[b + 0, ctl(0)]], seq: seq()});
  });
}

function triWrites(notes, out, seq) {
  notes.forEach((n, i) => {
    const next = notes[i + 1];
    const t = triPeriod(n.midi);
    if (t < 2 || t > 0x7FF) throw new Error("triangle can't play midi " + n.midi);
    // $400B loads the length counter; $4008 = $FF then holds the linear counter open
    out.push({f: n.s, w: [[0x0A, t & 0xFF], [0x0B, 0x08 | t >> 8], [0x08, 0xFF]], seq: seq()});
    if (!(next && next.s === n.e)) out.push({f: n.e, w: [[0x08, 0x80]], seq: seq()}); // reload 0: silent at the next quarter frame
  });
}

// a drum hit: noise period index (the capture's noise "pitch": 0-5 hat,
// 6-11 snare, 12-15 kick — midi-write's noiseDrum), start level, frames per
// one-step fade
export const NES_DRUM = {kick: {p: 13, V: 12, step: 1}, snare: {p: 8, V: 11, step: 1}, hat: {p: 2, V: 7, step: 1}, crash: {p: 4, V: 9, step: 3}};
function noiseWrites(notes, out, seq) {
  const ctl = lv => 0x30 | lv;
  notes.forEach(n => {
    const d = NES_DRUM[n.kind];
    n.chip = d.p;
    // the $400F write starts the hit (the capture ends the last one there), the level opens it
    out.push({f: n.s, w: [[0x0E, d.p], [0x0F, 0x08], [0x0C, ctl(d.V)]], seq: seq()});
    for (let k = 1; d.V - k >= 1; k++) { const f = n.s + k * d.step; if (f >= n.e) break; out.push({f, w: [[0x0C, ctl(d.V - k)]], seq: seq()}); }
    out.push({f: n.e, w: [[0x0C, ctl(0)]], seq: seq()});
  });
}

const SETUP = [[0x01, 0x08], [0x05, 0x08], [0x00, 0x30 | PULSE.lead.duty << 6], [0x04, 0x30 | PULSE.second.duty << 6], [0x08, 0x80], [0x0C, 0x30], [0x0E, 0x00]];
// $4001/$4005 = negate, shift 0: no sweep, and no sweep mute of the low notes (period ≥ $400)

export function nesSong(id, dir) {
  const a = arrange(id, dir);
  const loopFrames = Math.round(a.cutSec / NES_FRAME_SEC);
  const loopFrame = Math.round(a.loopSec / NES_FRAME_SEC); // his loop marker: where every pass after the first starts
  const lines = {};
  for (const role of ["lead", "second", "bass", "drums"]) lines[role] = toFrames(a.lines[role] || [], NES_FRAME_SEC, loopFrames);
  const ev = [];
  let k = 0;
  const seq = () => k++;
  pulseWrites(PULSE.lead, lines.lead, ev, seq);
  pulseWrites(PULSE.second, lines.second, ev, seq);
  triWrites(lines.bass, ev, seq);
  noiseWrites(lines.drums, ev, seq);
  return {...encodeStream(SETUP, ev, loopFrames, loopFrame), loopFrames, loopFrame, loopTo: a.loopTo, lines, report: a.report, cutSec: a.cutSec, loopSec: a.loopSec};
}

// The 6502 player. INIT (A = song, 0-based) copies the song's stream and loop
// pointers to $00/$01 and $03/$04, clears the wait $02 and enables the four
// channels. PLAY counts the wait down, then performs writes until the next wait.
function player(LOAD, table) {
  const c = [];
  const abs = a => [a & 0xFF, a >> 8];
  c.push(0x0A, 0x0A, 0xAA);                                   // ASL A ×2 / TAX
  for (let i = 0; i < 4; i++) c.push(0xBD, ...abs(table + i), 0x85, [0, 1, 3, 4][i]); // LDA table+i,X / STA zp
  c.push(0xA9, 0x00, 0x85, 0x02, 0xA9, 0x0F, 0x8D, 0x15, 0x40, 0x60); // wait = 0 / $4015 = $0F / RTS
  const play = c.length;
  c.push(0xA5, 0x02, 0xF0, 0x04, 0xC6, 0x02, 0xD0, 0x00);   // LDA wait / BEQ run / DEC wait / BNE done (patched)
  const bneDone = c.length - 1;
  const run = c.length;
  c.push(0xA0, 0x00);                                         // LDY #0
  const loop = c.length;
  c.push(0xB1, 0x00, 0xC8, 0xC9, 0x80, 0xB0, 0x0A);          // LDA ($00),Y / INY / CMP #$80 / BCS cmd
  c.push(0xAA, 0xB1, 0x00, 0xC8, 0x9D, 0x00, 0x40, 0x4C, ...abs(LOAD + loop)); // TAX / LDA ($00),Y / INY / STA $4000,X / JMP loop
  c.push(0xC9, 0xFF, 0xF0, 0x10);                             // cmd: CMP #$FF / BEQ wrap
  c.push(0x38, 0xE9, 0x7F, 0x85, 0x02);                       // SEC / SBC #$7F / STA wait
  c.push(0x98, 0x18, 0x65, 0x00, 0x85, 0x00, 0x90, 0x02, 0xE6, 0x01); // pointer += Y
  const done = c.length;
  c.push(0x60);
  c.push(0xA5, 0x03, 0x85, 0x00, 0xA5, 0x04, 0x85, 0x01, 0x4C, ...abs(LOAD + run)); // wrap: pointer = loop / JMP run
  c[bneDone] = done - (bneDone + 1);
  return {code: c, play: LOAD + play};
}

const ascii = (h, off, s, max = 31) => { for (let i = 0; i < Math.min(max, s.length); i++) h[off + i] = s.charCodeAt(i) & 0x7F; };
const hms = sec => { const t = Math.round(sec); return Math.floor(t / 3600) + ":" + String(Math.floor(t / 60) % 60).padStart(2, "0") + ":" + String(t % 60).padStart(2, "0"); };

export function buildNsf(dir) {
  const LOAD = 0x8000;
  const songs = NES_ALBUM.songs.map(s => nesSong(s.id, dir));
  const table = LOAD + player(LOAD, 0).code.length;
  const {code, play} = player(LOAD, table);
  const data = [...code, ...new Array(4 * songs.length).fill(0)];
  songs.forEach((s, i) => {
    const start = LOAD + data.length, loop = start + s.loopOff;
    data.splice(code.length + 4 * i, 4, start & 0xFF, start >> 8, loop & 0xFF, loop >> 8);
    data.push(...s.bytes);
  });
  if (data.length > 0x8000) throw new Error("NSF data passes $FFFF: " + data.length + " bytes");
  const A = NES_ALBUM;
  const h = new Uint8Array(0x80);
  h.set([0x4E, 0x45, 0x53, 0x4D, 0x1A, 1, songs.length, 1]);
  h[0x08] = LOAD & 0xFF; h[0x09] = LOAD >> 8; h[0x0A] = LOAD & 0xFF; h[0x0B] = LOAD >> 8; h[0x0C] = play & 0xFF; h[0x0D] = play >> 8;
  ascii(h, 0x0E, A.game); ascii(h, 0x2E, A.artist); ascii(h, 0x4E, A.copyright);
  h[0x6E] = NES_SPEED_US & 0xFF; h[0x6F] = NES_SPEED_US >> 8;
  h[0x78] = 19997 & 0xFF; h[0x79] = 19997 >> 8; // PAL rate (the songs are timed for NTSC)
  const nsf = new Uint8Array(0x80 + data.length);
  nsf.set(h); nsf.set(data, 0x80);
  // NSFe: the same program, with the titles, lengths and names in chunks
  const chunk = (id, body) => { const b = new Uint8Array(8 + body.length); new DataView(b.buffer).setUint32(0, body.length, true); for (let i = 0; i < 4; i++) b[4 + i] = id.charCodeAt(i); b.set(body, 8); return b; };
  const strs = list => new Uint8Array(list.flatMap(s => [...s].map(ch => ch.charCodeAt(0) & 0x7F).concat(0)));
  const ints = list => { const b = new Uint8Array(4 * list.length); list.forEach((v, i) => new DataView(b.buffer).setInt32(4 * i, v, true)); return b; };
  const info = new Uint8Array([LOAD & 0xFF, LOAD >> 8, LOAD & 0xFF, LOAD >> 8, play & 0xFF, play >> 8, 0, 0, songs.length, 0]);
  const parts = [new Uint8Array([0x4E, 0x53, 0x46, 0x45]), chunk("INFO", info), chunk("DATA", new Uint8Array(data)),
    chunk("auth", strs([A.game, A.artist, A.copyright, A.artist])), chunk("tlbl", strs(A.titles)),
    chunk("time", ints(songs.map(s => Math.round(s.cutSec * 1000)))), chunk("fade", ints(songs.map(() => 3000))), chunk("NEND", new Uint8Array(0))];
  const nsfe = new Uint8Array(parts.reduce((n, p) => n + p.length, 0));
  let o = 0; for (const p of parts) { nsfe.set(p, o); o += p.length; }
  // the Zophar NES line: game - artist - title, 1-based track (src/import/hub.js parseM3u), one pass's length
  const m3u = songs.map((s, i) => A.file + ".nsf::NSF," + (i + 1) + "," + [A.game, A.artist, A.titles[i]].join(" - ") + "," + hms(s.cutSec) + ",,3").join("\r\n") + "\r\n";
  return {nsf, nsfe, m3u, songs};
}
