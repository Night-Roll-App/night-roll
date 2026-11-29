// Synthetic, made-up game-music albums for store screenshots: multi-song NSFs whose play routine replays a
// register script (the same idea as daw-player tools/nsf/make-test-nsf.mjs makeScriptNSF), procedurally
// composed (our own notes), zipped with an .m3u that names the tracks. No real game, company or composer names.
import { writeFileSync, mkdirSync } from "node:fs";
import { crc32 } from "node:zlib";

const OUT = process.argv[2];
mkdirSync(OUT, { recursive: true });

const CPU = 1789773;
const hz = m => 440 * Math.pow(2, (m - 69) / 12);
const pulsePer = m => Math.round(CPU / (16 * hz(m)) - 1);
const triPer = m => Math.round(CPU / (32 * hz(m)) - 1);

function rng(seed) { let s = seed >>> 0 || 1; return () => { s ^= s << 13; s >>>= 0; s ^= s >>> 17; s ^= s << 5; s >>>= 0; return s / 4294967296; }; }

const MAJOR = [0, 2, 4, 5, 7, 9, 11], MINOR = [0, 2, 3, 5, 7, 8, 10], DORIAN = [0, 2, 3, 5, 7, 9, 10];
const RHYTHMS = [[2, 2, 2, 2], [1, 1, 2, 1, 1, 2], [3, 1, 2, 2], [4, 2, 2], [2, 1, 1, 4], [2, 2, 1, 1, 2], [6, 2]];

// writes: [[frame, addr, value]]
function compose({ seed, root, scale, eighth, bars, prog, drums = true, arp = true, lead = 0x80 }) {
  const r = rng(seed), w = [];
  const deg = (d, oct = 0) => root + scale[((d % 7) + 7) % 7] + 12 * (Math.floor(d / 7) + oct);
  w.push([1, 0x4015, 0x0F]);
  let f = 2, last = 9; // melody degree, around the octave above the root
  for (let b = 0; b < bars; b++) {
    const c = prog[b % prog.length], chord = [c, c + 2, c + 4];
    // lead (pulse 1)
    const rhythm = RHYTHMS[Math.floor(r() * RHYTHMS.length)];
    let t = f;
    rhythm.forEach((len, i) => {
      if (i === 0 || r() < 0.4) { const ct = chord.map(x => x + 7).sort((a, bb) => Math.abs(a - last) - Math.abs(bb - last)); last = ct[Math.floor(r() * 2)]; }
      else last += r() < 0.5 ? -1 : 1;
      last = Math.max(4, Math.min(14, last));
      const p = pulsePer(deg(last, 1)), d = len * eighth;
      w.push([t, 0x4000, lead | 0x30 | 12], [t, 0x4002, p & 0xFF], [t, 0x4003, (p >> 8) | 0x08], [t + d - 2, 0x4000, lead | 0x30]);
      t += d;
    });
    // pulse 2: broken chord in eighths, or held thirds
    if (arp) for (let i = 0; i < 8; i += 2) {
      const p = pulsePer(deg(chord[i % 3] + (i >= 4 ? 7 : 0), 0)), tt = f + i * eighth;
      w.push([tt, 0x4004, 0x40 | 0x30 | 6], [tt, 0x4006, p & 0xFF], [tt, 0x4007, (p >> 8) | 0x08], [tt + eighth - 1, 0x4004, 0x70]);
    } else {
      const p = pulsePer(deg(chord[1], 0)), d = 8 * eighth;
      w.push([f, 0x4004, 0x40 | 0x30 | 5], [f, 0x4006, p & 0xFF], [f, 0x4007, (p >> 8) | 0x08], [f + d - 2, 0x4004, 0x70]);
    }
    // triangle bass: root and fifth on quarters
    for (let q = 0; q < 4; q++) {
      const m = deg(q === 2 ? c + 4 : c, -1), p = triPer(m), tt = f + q * 2 * eighth;
      w.push([tt, 0x4008, 0xFF], [tt, 0x400A, p & 0xFF], [tt, 0x400B, (p >> 8) | 0x08], [tt + 2 * eighth - 2, 0x4008, 0x80]);
    }
    // noise: kick-ish on 1 and 3, snare on 2 and 4, hats between
    if (drums) for (let i = 0; i < 8; i += 2) {
      const tt = f + i * eighth, odd = i % 2 === 1, snare = i === 2 || i === 6;
      const per = odd ? 0x01 : snare ? 0x06 : 0x0C, vol = odd ? 4 : snare ? 10 : 12;
      w.push([tt, 0x400C, 0x30 | vol], [tt, 0x400E, per], [tt, 0x400F, 0x08], [tt + 3, 0x400C, 0x30]);
    }
    f += 8 * eighth;
  }
  w.push([f + 1, 0x4015, 0x00]);
  return { writes: w, frames: f + 2 };
}

function makeMultiNSF(songs, name, artist) {
  const LOAD = 0x8000, code = [], emit = (...b) => code.push(...b);
  // init: A = song (0-based) -> pointer from ptrtab; frame counter $00/$01 = 1
  emit(0x0A, 0xAA);                                   // ASL A / TAX
  const p1 = code.length; emit(0xBD, 0, 0, 0x85, 0x02); // LDA ptrtab,X / STA $02
  const p2 = code.length; emit(0xBD, 0, 0, 0x85, 0x03); // LDA ptrtab+1,X / STA $03
  emit(0xA9, 1, 0x85, 0x00, 0xA9, 0, 0x85, 0x01, 0x60);
  const playOff = code.length;
  const loop = code.length;
  emit(0xA0, 0x00, 0xB1, 0x02, 0xC5, 0x00);
  const bne1 = code.length; emit(0xD0, 0x00);
  emit(0xC8, 0xB1, 0x02, 0xC5, 0x01);
  const bne2 = code.length; emit(0xD0, 0x00);
  emit(0xC8, 0xB1, 0x02, 0x85, 0x04);
  emit(0xC8, 0xB1, 0x02, 0x85, 0x05);
  emit(0xC8, 0xB1, 0x02, 0xA0, 0x00, 0x91, 0x04);
  emit(0x18, 0xA5, 0x02, 0x69, 5, 0x85, 0x02, 0xA5, 0x03, 0x69, 0, 0x85, 0x03);
  emit(0x4C, (LOAD + loop) & 0xFF, (LOAD + loop) >> 8);
  const done = code.length;
  emit(0xE6, 0x00, 0xD0, 0x02, 0xE6, 0x01, 0x60);
  code[bne1 + 1] = done - (bne1 + 2);
  code[bne2 + 1] = done - (bne2 + 2);
  const ptrtab = code.length; for (let i = 0; i < songs.length; i++) emit(0, 0);
  songs.forEach((s, i) => {
    const at = LOAD + code.length;
    code[ptrtab + 2 * i] = at & 0xFF; code[ptrtab + 2 * i + 1] = at >> 8;
    for (const [fr, a, v] of [...s.writes].sort((x, y) => x[0] - y[0])) emit(fr & 0xFF, fr >> 8, a & 0xFF, a >> 8, v);
    emit(0xFF, 0xFF, 0, 0, 0);
  });
  code[p1 + 1] = (LOAD + ptrtab) & 0xFF; code[p1 + 2] = (LOAD + ptrtab) >> 8;
  code[p2 + 1] = (LOAD + ptrtab + 1) & 0xFF; code[p2 + 2] = (LOAD + ptrtab + 1) >> 8;
  if (code.length > 0x7FF0) throw new Error(name + ": too big " + code.length);
  const h = new Uint8Array(0x80);
  "NESM\x1a".split("").forEach((c, i) => { h[i] = c.charCodeAt(0); });
  h[5] = 1; h[6] = songs.length; h[7] = 1;
  h[8] = LOAD & 0xFF; h[9] = LOAD >> 8; h[0x0A] = LOAD & 0xFF; h[0x0B] = LOAD >> 8;
  h[0x0C] = (LOAD + playOff) & 0xFF; h[0x0D] = (LOAD + playOff) >> 8;
  const put = (s, at) => { for (let i = 0; i < Math.min(31, s.length); i++) h[at + i] = s.charCodeAt(i); };
  put(name, 0x0E); put(artist, 0x2E); put("2026 Night Roll", 0x4E);
  h[0x6E] = 16639 & 0xFF; h[0x6F] = 16639 >> 8;
  const out = new Uint8Array(0x80 + code.length); out.set(h, 0); out.set(code, 0x80);
  return out;
}

function zip(entries) { // stored (method 0)
  const enc = new TextEncoder(), locals = [], central = []; let off = 0;
  for (const [name, data] of entries) {
    const n = enc.encode(name), crc = crc32(data);
    const lh = Buffer.alloc(30); lh.writeUInt32LE(0x04034b50, 0); lh.writeUInt16LE(20, 4); lh.writeUInt32LE(crc, 14); lh.writeUInt32LE(data.length, 18); lh.writeUInt32LE(data.length, 22); lh.writeUInt16LE(n.length, 26);
    locals.push(lh, Buffer.from(n), Buffer.from(data));
    const ch = Buffer.alloc(46); ch.writeUInt32LE(0x02014b50, 0); ch.writeUInt16LE(20, 4); ch.writeUInt16LE(20, 6); ch.writeUInt32LE(crc, 16); ch.writeUInt32LE(data.length, 20); ch.writeUInt32LE(data.length, 24); ch.writeUInt16LE(n.length, 28); ch.writeUInt32LE(off, 42);
    central.push(ch, Buffer.from(n));
    off += 30 + n.length + data.length;
  }
  const cd = Buffer.concat(central), end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0); end.writeUInt16LE(entries.length, 8); end.writeUInt16LE(entries.length, 10); end.writeUInt32LE(cd.length, 12); end.writeUInt32LE(off, 16);
  return Buffer.concat([...locals, cd, end]);
}

const ALBUMS = [
  { title: "Crystal Caverns OST", file: "crystal-caverns", seed: 11, songs: [
    ["Title Screen", { root: 57, scale: MINOR, eighth: 10, bars: 12, prog: [0, 5, 2, 6] }],
    ["Into the Caverns", { root: 52, scale: DORIAN, eighth: 12, bars: 12, prog: [0, 3, 0, 4] }],
    ["Glimmering Lake", { root: 60, scale: MAJOR, eighth: 14, bars: 12, prog: [0, 5, 3, 4], drums: false, arp: true, lead: 0x40 }],
    ["Boss: Stone Golem", { root: 50, scale: MINOR, eighth: 7, bars: 12, prog: [0, 0, 5, 4] }],
    ["Underground Town", { root: 62, scale: MAJOR, eighth: 11, bars: 12, prog: [0, 3, 4, 0], drums: false }],
    ["Ending", { root: 55, scale: MAJOR, eighth: 15, bars: 12, prog: [0, 5, 3, 4], drums: false, arp: false }],
  ] },
  { title: "Sky Harbor Racers", file: "sky-harbor-racers", seed: 23, songs: [
    ["Start Your Engines", { root: 60, scale: MAJOR, eighth: 8, bars: 12, prog: [0, 4, 5, 3] }],
    ["Cloud Circuit", { root: 62, scale: DORIAN, eighth: 8, bars: 12, prog: [0, 6, 0, 3] }],
    ["Final Lap", { root: 57, scale: MINOR, eighth: 7, bars: 12, prog: [0, 5, 6, 4] }],
    ["Victory Lap", { root: 64, scale: MAJOR, eighth: 9, bars: 12, prog: [0, 3, 4, 0] }],
  ] },
  { title: "Moonlit Keep", file: "moonlit-keep", seed: 37, songs: [
    ["Prologue", { root: 50, scale: MINOR, eighth: 14, bars: 12, prog: [0, 5, 3, 4], drums: false, arp: false }],
    ["Castle Gate", { root: 52, scale: MINOR, eighth: 9, bars: 12, prog: [0, 6, 5, 4] }],
    ["Clockwork Tower", { root: 59, scale: DORIAN, eighth: 8, bars: 12, prog: [0, 3, 0, 6] }],
    ["Throne Room", { root: 47, scale: MINOR, eighth: 10, bars: 12, prog: [0, 5, 1, 4] }],
    ["Dawn", { root: 60, scale: MAJOR, eighth: 13, bars: 12, prog: [0, 3, 5, 4], drums: false }],
  ] },
];

for (const a of ALBUMS) {
  const songs = a.songs.map(([, o], i) => compose({ seed: a.seed * 100 + i, ...o }));
  const nsf = makeMultiNSF(songs, a.title.replace(/ OST$/, ""), "Night Roll");
  const m3u = a.songs.map(([t], i) => {
    const sec = Math.ceil(songs[i].frames / 60.1) + 1;
    return `${a.file}.nsf::NSF,${i + 1},${a.title} - Night Roll - ${t.replace(/,/g, "\\,")},0:${String(Math.floor(sec / 60)).padStart(2, "0")}:${String(sec % 60).padStart(2, "0")},,1`;
  }).join("\n") + "\n";
  writeFileSync(`${OUT}/${a.title}.zip`, zip([[`${a.file}.nsf`, nsf], [`${a.file}.m3u`, new TextEncoder().encode(m3u)]]));
  console.log(a.title, nsf.length, "bytes,", a.songs.length, "songs");
}
