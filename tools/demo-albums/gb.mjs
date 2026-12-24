// "Pocket Tides": the Game Boy demo album — one .gbs holding three of Josh's
// songs plus its .m3u. The player is our own SM83 code (a twin of
// tools/gbs/make-test-gbs.mjs's makeScriptGBS, but reading the compact
// stream of stream.mjs, one stream per song); the music is his songs,
// arranged by score.mjs. No outside tool, no outside data.
import { arrange, midiHz } from "./score.mjs";
import { encodeStream, toFrames, m3uField, m3uTime } from "./stream.mjs";

export const GB_FRAME_SEC = 70224 / 4194304; // v-blank: what parseGBS plays a TAC-0 file at
export const GB_ALBUM = {
  file: "pocket-tides", game: "Pocket Tides", artist: "Night Roll", copyright: "2026 Night Roll",
  // track 1 first (the album's play button starts there); title = the song's own title
  songs: [{id: "nightroll/carnival", title: "Carnival"}, {id: "nightroll/borrowed-tears", title: "Borrowed Tears"}, {id: "nightroll/threnody-2", title: "Threnody II"}],
};
GB_ALBUM.titles = GB_ALBUM.songs.map(s => s.title);

// voices: lead on pulse 1 (50% duty), second on pulse 2 (25%), bass on the
// wave channel (a triangle). A pulse note starts at level V and falls by the
// hardware envelope (one step per `pace`/64 s); a note still held when it
// would reach H is retriggered at H with the envelope off, so it holds there
// (the capture reads that retrigger as the same note fading: a lower start
// level on the same pitch — tools/gbs/notes.mjs).
const PULSE = {
  lead: {base: 0x10, duty: 2, V: 13, pace: 3, H: 7},
  second: {base: 0x15, duty: 1, V: 10, pace: 2, H: 4},
};
const TRI = [0x01, 0x23, 0x45, 0x67, 0x89, 0xAB, 0xCD, 0xEF, 0xFE, 0xDC, 0xBA, 0x98, 0x76, 0x54, 0x32, 0x10];
const pulsePeriod = m => Math.round(2048 - 131072 / midiHz(m));
const wavePeriod = m => Math.round(2048 - 65536 / midiHz(m));

function pulseWrites(v, notes, out, seq) {
  const maxVel = Math.max(1, ...notes.map(n => n.vel));
  const b = v.base;
  notes.forEach((n, i) => {
    const prev = notes[i - 1], next = notes[i + 1];
    const x = pulsePeriod(n.midi);
    if (x < 0 || x > 2047) throw new Error("pulse can't play midi " + n.midi);
    const V = Math.max(v.H + 1, Math.min(15, Math.round(v.V * n.vel / maxVel)));
    const on = [];
    if (prev && prev.e === n.s && prev.midi === n.midi) on.push([b + 2, 0x00]); // same pitch, no gap: end it, so the retrigger is a new note
    on.push([b + 2, V << 4 | v.pace], [b + 3, x & 0xFF], [b + 4, 0x80 | x >> 8]);
    out.push({f: n.s, w: on, seq: seq()});
    // the hold: before the envelope can have stepped V-H times (its first step
    // comes up to 1/64 s early — the frame sequencer runs on its own clock)
    const fh = n.s + Math.floor(((V - v.H) * v.pace - 1) / 64 / GB_FRAME_SEC) - 1;
    if (fh > n.s && fh < n.e - 1) out.push({f: fh, w: [[b + 2, v.H << 4], [b + 3, x & 0xFF], [b + 4, 0x80 | x >> 8]], seq: seq()});
    if (!(next && next.s === n.e)) out.push({f: n.e, w: [[b + 2, 0x00]], seq: seq()});
  });
}

// a drum hit on the noise channel: clock shift (the capture's noise "pitch":
// 0-3 hat, 4-6 snare, 7+ kick — gbNoiseDrum), divider, start level and the
// hardware envelope's pace (slow enough that it never reaches 0 before the
// hit's own end write)
export const GB_DRUM = {kick: {s: 7, r: 3, V: 13, pace: 1}, snare: {s: 5, r: 1, V: 11, pace: 1}, hat: {s: 1, r: 1, V: 7, pace: 1}, crash: {s: 3, r: 2, V: 9, pace: 4}};
function noiseWrites(notes, out, seq) {
  notes.forEach(n => {
    const d = GB_DRUM[n.kind];
    n.chip = d.s;
    const life = Math.floor((d.V * d.pace - 1) / 64 / GB_FRAME_SEC) - 1; // frames before the envelope can reach 0
    if (n.e - n.s > life) n.e = n.s + Math.max(1, life);
    out.push({f: n.s, w: [[0x21, d.V << 4 | d.pace], [0x22, d.s << 4 | d.r], [0x23, 0x80]], seq: seq()});
    out.push({f: n.e, w: [[0x21, 0x00]], seq: seq()});
  });
}

function waveWrites(notes, out, seq) {
  const half = Math.round(0.6 / GB_FRAME_SEC); // a long bass note drops to 50% output after 0.6 s
  notes.forEach((n, i) => {
    const prev = notes[i - 1], next = notes[i + 1];
    const x = wavePeriod(n.midi);
    if (x < 0 || x > 2047) throw new Error("wave can't play midi " + n.midi);
    const on = [];
    if (prev && prev.e === n.s && prev.midi === n.midi) on.push([0x1C, 0x00]);
    on.push([0x1D, x & 0xFF], [0x1E, 0x80 | x >> 8], [0x1C, 0x20]); // level last: the trigger lands silent, the level opens the note
    out.push({f: n.s, w: on, seq: seq()});
    if (n.s + half < n.e - 1) out.push({f: n.s + half, w: [[0x1C, 0x40]], seq: seq()});
    if (!(next && next.s === n.e)) out.push({f: n.e, w: [[0x1C, 0x00]], seq: seq()});
  });
}

const SETUP = [
  [0x24, 0x77], [0x25, 0xFF], [0x10, 0x00], [0x11, PULSE.lead.duty << 6], [0x16, PULSE.second.duty << 6],
  [0x12, 0x00], [0x17, 0x00], [0x21, 0x00], [0x20, 0x00],
  [0x1A, 0x00], ...TRI.map((v, i) => [0x30 + i, v]), [0x1A, 0x80], [0x1C, 0x00],
];

// one piece as the GB stream: {bytes, loopOff, loopFrames, lines (in frames), report}
export function gbSong(id, dir) {
  const a = arrange(id, dir);
  const loopFrames = Math.round(a.cutSec / GB_FRAME_SEC);
  const loopFrame = Math.round(a.loopSec / GB_FRAME_SEC); // his loop marker: where every pass after the first starts
  const lines = {};
  for (const role of ["lead", "second", "bass", "drums"]) lines[role] = toFrames(a.lines[role] || [], GB_FRAME_SEC, loopFrames);
  const ev = [];
  let k = 0;
  const seq = () => k++;
  pulseWrites(PULSE.lead, lines.lead, ev, seq);
  pulseWrites(PULSE.second, lines.second, ev, seq);
  waveWrites(lines.bass, ev, seq);
  noiseWrites(lines.drums, ev, seq);
  return {...encodeStream(SETUP, ev, loopFrames, loopFrame), loopFrames, loopFrame, loopTo: a.loopTo, lines, report: a.report, cutSec: a.cutSec, loopSec: a.loopSec};
}

// The SM83 player. INIT (A = song, 0-based) points $C000/1 at the song's
// stream and $C003/4 at its loop point, clears the wait $C002 and powers the
// APU (gbsplay's player does that too; a real rip's driver does it itself).
// PLAY counts the wait down, then performs writes until the next wait.
function player(LOAD, tableAddr) {
  const c = [];
  const at = () => LOAD + c.length;
  c.push(0x87, 0x87, 0x4F, 0x06, 0x00, 0x21, tableAddr & 0xFF, tableAddr >> 8, 0x09); // ADD A,A ×2 / LD C,A / LD B,0 / LD HL,table / ADD HL,BC
  c.push(0x2A, 0xEA, 0x00, 0xC0, 0x2A, 0xEA, 0x01, 0xC0, 0x2A, 0xEA, 0x03, 0xC0, 0x7E, 0xEA, 0x04, 0xC0); // start, loop pointers
  c.push(0xAF, 0xEA, 0x02, 0xC0); // wait = 0
  c.push(0x3E, 0x80, 0xE0, 0x26, 0x3E, 0x77, 0xE0, 0x24, 0x3E, 0xFF, 0xE0, 0x25, 0xC9); // NR52/NR50/NR51, RET
  const play = at();
  c.push(0x21, 0x02, 0xC0, 0x7E, 0xB7, 0x28, 0x02, 0x35, 0xC0); // LD HL,wait / LD A,(HL) / OR A / JR Z,run / DEC (HL) / RET NZ
  c.push(0xFA, 0x00, 0xC0, 0x6F, 0xFA, 0x01, 0xC0, 0x67);       // run: HL = stream pointer
  const loop = c.length;
  c.push(0x2A, 0xFE, 0x80, 0x30, 0x05, 0x4F, 0x2A, 0xE2, 0x18);  // LD A,(HL+) / CP $80 / JR NC,cmd / LD C,A / LD A,(HL+) / LD ($FF00+C),A / JR loop
  c.push((loop - (c.length + 1)) & 0xFF);
  c.push(0xFE, 0xFF, 0x28, 0x0E, 0xD6, 0x7F, 0xEA, 0x02, 0xC0);  // cmd: CP $FF / JR Z,wrap / SUB $7F / LD (wait),A
  c.push(0x7D, 0xEA, 0x00, 0xC0, 0x7C, 0xEA, 0x01, 0xC0, 0xC9);  // pointer = HL / RET
  c.push(0xFA, 0x03, 0xC0, 0x6F, 0xFA, 0x04, 0xC0, 0x67, 0x18);  // wrap: HL = loop pointer / JR loop
  c.push((loop - (c.length + 1)) & 0xFF);
  return {code: c, play};
}

const ascii = (h, off, s, max = 32) => { for (let i = 0; i < Math.min(max, s.length); i++) h[off + i] = s.charCodeAt(i) & 0x7F; };

// streams ({bytes, loopOff}, stream.mjs encodeStream) as one .gbs, a song each; tma/tac: the PLAY rate (0/0 = v-blank).
// tools/discover/mmlgb.mjs builds its songs with it too
export function gbStreamPlayer(streams, {title, artist, copyright, tma = 0, tac = 0}) {
  const LOAD = 0x0400;
  const probe = player(LOAD, 0);
  const tableAddr = LOAD + probe.code.length;
  const {code, play} = player(LOAD, tableAddr);
  const data = [...code, ...new Array(4 * streams.length).fill(0)];
  streams.forEach((s, i) => {
    const start = LOAD + data.length, loop = start + s.loopOff;
    data.splice(code.length + 4 * i, 4, start & 0xFF, start >> 8, loop & 0xFF, loop >> 8);
    for (const b of s.bytes) data.push(b);
  });
  if (LOAD + data.length > 0x8000) throw new Error("GBS data passes $8000: " + data.length + " bytes");
  const h = new Uint8Array(0x70);
  h.set([0x47, 0x42, 0x53, 1, streams.length, 1]);
  h[0x06] = LOAD & 0xFF; h[0x07] = LOAD >> 8; h[0x08] = LOAD & 0xFF; h[0x09] = LOAD >> 8;
  h[0x0A] = play & 0xFF; h[0x0B] = play >> 8; h[0x0C] = 0xFE; h[0x0D] = 0xFF; h[0x0E] = tma; h[0x0F] = tac;
  ascii(h, 0x10, title); ascii(h, 0x30, artist); ascii(h, 0x50, copyright);
  const gbs = new Uint8Array(0x70 + data.length);
  gbs.set(h); gbs.set(data, 0x70);
  return gbs;
}

export function buildGbs(dir) {
  const songs = GB_ALBUM.songs.map(s => gbSong(s.id, dir));
  const gbs = gbStreamPlayer(songs, {title: GB_ALBUM.game, artist: GB_ALBUM.artist, copyright: GB_ALBUM.copyright});
  // the Zophar Game Boy line: title - artist - game - copyright, 0-based track, one pass's length
  const m3u = songs.map((s, i) => GB_ALBUM.file + ".gbs::GBS," + i + "," +
    [GB_ALBUM.titles[i], GB_ALBUM.artist, GB_ALBUM.game, GB_ALBUM.copyright].map(m3uField).join(" - ") + "," + m3uTime(s.cutSec) + ",,10,").join("\r\n") + "\r\n";
  return {gbs, m3u, songs};
}
