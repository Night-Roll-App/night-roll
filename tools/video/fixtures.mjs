// tools/video/fixtures.mjs — the songs the how-to videos import: three short
// original looping tunes as ONE multi-song NSF (hand-assembled 6502 replaying
// a register script, like tools/nsf/make-test-nsf.mjs's makeScriptNSF), a
// playlist naming them, and a store-only zip of both. Our own notes and our own
// bytes — CC0, nothing from any game — so the file is safe to show on screen.
//
//   node tools/video/fixtures.mjs [--out dir]   # default tmp/video-fixtures/
//
// Also importable: TUNES (the songs), buildNSF(), buildZip(), FIXTURE names.
import { writeFileSync, mkdirSync, readFileSync, rmSync } from "node:fs";
import { execFileSync } from "node:child_process";
import { inflateRawSync } from "node:zlib";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { crc32 } from "../psx/psf.mjs";

export const ALBUM = "Night Roll Demo Tunes";
export const ARTIST = "Night Roll";
export const FILE_BASE = "Night Roll Demo Tunes";
export const ZIP_NAME = FILE_BASE + ".zip";

const CPU = 1789773, FPS = 1e6 / 16639;
const NOTE = {C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11};
function midi(name) { // "C#5" → 73
  const m = /^([A-G])(#|b)?(-?\d)$/.exec(name);
  if (!m) throw new Error("bad note " + name);
  return 12 * (+m[3] + 1) + NOTE[m[1]] + (m[2] === "#" ? 1 : m[2] === "b" ? -1 : 0);
}
const hz = n => 440 * Math.pow(2, (n - 69) / 12);
// "E5:3 D5 C5:2 -:2" → [[midi|null, eighths]] (no length = 1 eighth; "-" is a rest)
function seq(text) { return text.trim().split(/\s+/).map(t => { const [n, d] = t.split(":"); return [n === "-" ? null : midi(n), d ? +d : 1]; }); }
function repeat(text, times) { return Array(times).fill(text).join(" "); }

// Three tunes. frames = frames per eighth note; each part's eighths sum to bars × eighthsPerBar.
export const TUNES = [
  { title: "Moonlit Path", frames: 12, bars: 8, perBar: 8,
    lead: "E5:3 D5 C5:2 G4:2  A4:2 C5:2 E5:3 D5  C5:2 A4:2 F5:3 E5  D5:4 G4:2 B4:2  E5:3 G5 A5:2 G5:2  E5:2 C5:2 A4:3 C5  F5:2 E5:2 D5:2 C5:2  D5:3 B4 C5:4",
    harm: repeat("C4 E4 G4 E4", 2) + " " + repeat("A3 C4 E4 C4", 2) + " " + repeat("F3 A3 C4 A3", 2) + " " + repeat("G3 B3 D4 B3", 2),
    bass: "C3:2 G3:2 C3:2 G3:2  A2:2 E3:2 A2:2 E3:2  F2:2 C3:2 F2:2 C3:2  G2:2 D3:2 G2:2 D3:2",
    leadVol: 11, harmVol: 3 },
  { title: "Lantern Waltz", frames: 11, bars: 8, perBar: 6,
    lead: "A4:2 C5:2 E5:2  F5:4 E5:2  E5:2 D5:2 C5:2  B4:4 G4:2  A4:2 E5:2 A5:2  A5:2 G5:2 F5:2  E5:2 G5:2 E5:2  D5:4 B4:2",
    harm: "-:2 C4:2 E4:2  -:2 A3:2 C4:2  -:2 E4:2 G4:2  -:2 D4:2 G4:2  -:2 C4:2 E4:2  -:2 A3:2 C4:2  -:2 E4:2 G4:2  -:2 D4:2 G4:2",
    bass: "A2:6 F2:6 C3:6 G2:6",
    leadVol: 10, harmVol: 4 },
  { title: "Pixel Sunrise", frames: 8, bars: 8, perBar: 8,
    lead: "B4 D5 G5:2 F#5 G5 D5:2  E5:2 G5:2 B5:2 A5:2  G5:2 E5 C5 E5:2 G5:2  F#5:4 A5:2 F#5:2  G5:2 B5:2 A5 G5 D5:2  E5:2 B4:2 E5:2 G5:2  A5:2 G5:2 E5:2 C5:2  D5:2 F#5:2 A5:2 D5:2",
    harm: repeat("G3:2 B3:2", 2) + " " + repeat("E3:2 G3:2", 2) + " " + repeat("C4:2 E4:2", 2) + " " + repeat("D4:2 F#4:2", 2),
    bass: repeat("G2 G3", 4) + " " + repeat("E2 E3", 4) + " " + repeat("C3 C4", 4) + " " + repeat("D3 D4", 4),
    hats: true, leadVol: 10, harmVol: 3 },
];

// One tune → [[frame, addr, value]] for one loop. Every note ends a frame early (articulation); the loop
// closes with every channel silent, so the capture's loop detector sees an exact repeat.
export function tuneWrites(t) {
  const w = [], add = (f, a, v) => w.push([f, a, v & 0xFF]);
  const loopEighths = t.bars * t.perBar;
  const part = (text, reps) => { const s = seq(text); let n = 0; for (const [, d] of s) n += d; const times = loopEighths / n; if (!Number.isInteger(times)) throw new Error(t.title + ": part of " + n + " eighths does not fill " + loopEighths); return repeat(text, times * (reps || 1)); };
  const pulse = (base, text, vol, duty) => {
    let e = 0;
    for (const [n, d] of seq(part(text))) {
      const f0 = 1 + e * t.frames, len = d * t.frames; e += d;
      if (n === null) continue;
      const per = Math.round(CPU / (16 * hz(n)) - 1);
      add(f0, base, (duty << 6) | 0x30 | vol);
      add(f0, base + 2, per & 0xFF);
      add(f0, base + 3, 0x08 | (per >> 8));
      for (let k = 1; k <= 3; k++) if (k * 4 < len - 1) add(f0 + k * 4, base, (duty << 6) | 0x30 | Math.max(1, vol - k)); // a short decay to a sustain
      add(f0 + len - 1, base, (duty << 6) | 0x30);
    }
  };
  pulse(0x4000, t.lead, t.leadVol, 1);
  pulse(0x4004, t.harm, t.harmVol, 2);
  let e = 0;
  for (const [n, d] of seq(part(t.bass))) { // triangle: on with the linear counter held, off by disabling it in $4015
    const f0 = 1 + e * t.frames, len = d * t.frames; e += d;
    if (n === null) continue;
    const per = Math.round(CPU / (32 * hz(n)) - 1);
    add(f0, 0x4015, 0x0F);
    add(f0, 0x4008, 0xFF);
    add(f0, 0x400A, per & 0xFF);
    add(f0, 0x400B, 0x08 | (per >> 8));
    add(f0 + len - 1, 0x4015, 0x0B);
  }
  if (t.hats) for (let i = 0; i < loopEighths; i++) { // a closed hat on every eighth, the off-beats louder
    const f0 = 1 + i * t.frames;
    add(f0, 0x400C, 0x30 | (i % 2 ? 4 : 2));
    add(f0, 0x400E, 0x01);
    add(f0, 0x400F, 0x08);
    add(f0 + 2, 0x400C, 0x30);
  }
  // stable by frame: writes inside one frame keep the order above
  return w.map((x, i) => [x, i]).sort((a, b) => a[0][0] - b[0][0] || a[1] - b[1]).map(x => x[0]);
}
export function loopFrames(t) { return t.bars * t.perBar * t.frames; }
export function loopSeconds(t) { return loopFrames(t) / FPS; }

// The multi-song NSF. Zero page: $00/$01 frame counter, $02/$03 table pointer, $04/$05 write address,
// $06/$07 this song's table start, $08/$09 the frame its loop wraps at.
export function buildNSF() {
  const LOAD = 0x8000, code = [], emit = (...b) => code.push(...b);
  const patches = []; // [codeIndex, tableName, songIndex, hi?]
  // ---- init (A = song index, 0-based)
  emit(0xAA); // TAX
  const ref = (op, name, hi) => { patches.push([code.length + 1, name, hi]); emit(op, 0, 0); };
  ref(0xBD, "startLo"); emit(0x85, 0x02, 0x85, 0x06); // LDA startLo,X / STA $02 / STA $06
  ref(0xBD, "startHi"); emit(0x85, 0x03, 0x85, 0x07);
  ref(0xBD, "loopLo"); emit(0x85, 0x08);
  ref(0xBD, "loopHi"); emit(0x85, 0x09);
  emit(0xA9, 1, 0x85, 0x00, 0xA9, 0, 0x85, 0x01);  // frame = 1
  emit(0xA9, 0x0F, 0x8D, 0x15, 0x40);              // all four channels on
  emit(0xA9, 0x08, 0x8D, 0x01, 0x40, 0x8D, 0x05, 0x40); // sweep off, negate: a low note is never muted by the sweep unit
  emit(0x60);
  const playOff = code.length;
  // ---- play: every table entry whose frame == the counter, STA (addr) value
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
  emit(0xE6, 0x00, 0xD0, 0x02, 0xE6, 0x01);       // frame++
  emit(0xA5, 0x00, 0xC5, 0x08);                    // at the loop frame?
  const bne3 = code.length; emit(0xD0, 0x00);
  emit(0xA5, 0x01, 0xC5, 0x09);
  const bne4 = code.length; emit(0xD0, 0x00);
  emit(0xA9, 1, 0x85, 0x00, 0xA9, 0, 0x85, 0x01);  // wrap: frame 1, table start
  emit(0xA5, 0x06, 0x85, 0x02, 0xA5, 0x07, 0x85, 0x03);
  const ret = code.length; emit(0x60);
  code[bne1 + 1] = done - (bne1 + 2);
  code[bne2 + 1] = done - (bne2 + 2);
  code[bne3 + 1] = ret - (bne3 + 2);
  code[bne4 + 1] = ret - (bne4 + 2);
  // ---- per-song lookup tables, then each song's write table
  const tabs = {startLo: code.length};  emit(...TUNES.map(() => 0));
  tabs.startHi = code.length;           emit(...TUNES.map(() => 0));
  tabs.loopLo = code.length;            emit(...TUNES.map(t => (loopFrames(t) + 1) & 0xFF));
  tabs.loopHi = code.length;            emit(...TUNES.map(t => (loopFrames(t) + 1) >> 8));
  TUNES.forEach((t, i) => {
    const at = LOAD + code.length;
    code[tabs.startLo + i] = at & 0xFF; code[tabs.startHi + i] = at >> 8;
    for (const [f, a, v] of tuneWrites(t)) emit(f & 0xFF, f >> 8, a & 0xFF, a >> 8, v);
    emit(0xFF, 0xFF, 0, 0, 0); // a frame the counter never reaches
  });
  for (const [i, name] of patches) { const a = LOAD + tabs[name]; code[i] = a & 0xFF; code[i + 1] = a >> 8; }
  if (code.length > 0x8000) throw new Error("NSF too big: " + code.length);
  const h = new Uint8Array(0x80);
  const put = (off, s) => { for (let i = 0; i < Math.min(31, s.length); i++) h[off + i] = s.charCodeAt(i); };
  put(0, "NESM\x1a");
  h[5] = 1; h[6] = TUNES.length; h[7] = 1;
  h[0x08] = LOAD & 0xFF; h[0x09] = LOAD >> 8;
  h[0x0A] = LOAD & 0xFF; h[0x0B] = LOAD >> 8;
  h[0x0C] = (LOAD + playOff) & 0xFF; h[0x0D] = (LOAD + playOff) >> 8;
  put(0x0E, ALBUM); put(0x2E, ARTIST); put(0x4E, "2026 CC0");
  h[0x6E] = 16639 & 0xFF; h[0x6F] = 16639 >> 8;
  const out = new Uint8Array(0x80 + code.length);
  out.set(h, 0); out.set(code, 0x80);
  return out;
}

export function buildM3u() { // Zophar's NSF line shape: file::NSF,n,Game - Artist - Title,length,,fade — length = two loops
  const hms = s => "0:" + String(Math.floor(s / 60)).padStart(2, "0") + ":" + String(Math.ceil(s % 60)).padStart(2, "0");
  return TUNES.map((t, i) => FILE_BASE + ".nsf::NSF," + (i + 1) + "," + ALBUM + " - " + ARTIST + " - " + t.title + "," + hms(2 * loopSeconds(t)) + ",,3").join("\n") + "\n";
}

export function buildZip(entries) { // [{name, bytes}] → a store-only zip (what src/import/zip.js reads: method 0)
  const enc = new TextEncoder(), local = [], central = [];
  let off = 0;
  for (const { name, bytes } of entries) {
    const nb = enc.encode(name), crc = crc32(bytes) >>> 0;
    const lh = new Uint8Array(30 + nb.length), dv = new DataView(lh.buffer);
    dv.setUint32(0, 0x04034b50, true); dv.setUint16(4, 20, true); dv.setUint16(8, 0, true);
    dv.setUint32(14, crc, true); dv.setUint32(18, bytes.length, true); dv.setUint32(22, bytes.length, true);
    dv.setUint16(26, nb.length, true); lh.set(nb, 30);
    const ch = new Uint8Array(46 + nb.length), cv = new DataView(ch.buffer);
    cv.setUint32(0, 0x02014b50, true); cv.setUint16(4, 20, true); cv.setUint16(6, 20, true);
    cv.setUint32(16, crc, true); cv.setUint32(20, bytes.length, true); cv.setUint32(24, bytes.length, true);
    cv.setUint16(28, nb.length, true); cv.setUint32(42, off, true); ch.set(nb, 46);
    local.push(lh, bytes); central.push(ch);
    off += lh.length + bytes.length;
  }
  const cdSize = central.reduce((n, c) => n + c.length, 0);
  const end = new Uint8Array(22), ev = new DataView(end.buffer);
  ev.setUint32(0, 0x06054b50, true); ev.setUint16(8, entries.length, true); ev.setUint16(10, entries.length, true);
  ev.setUint32(12, cdSize, true); ev.setUint32(16, off, true);
  const parts = [...local, ...central, end], out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0));
  let p = 0; for (const x of parts) { out.set(x, p); p += x.length; }
  return out;
}

export function writeFixtures(dir) {
  mkdirSync(dir, { recursive: true });
  const nsf = buildNSF(), m3u = new TextEncoder().encode(buildM3u());
  const nsfPath = path.join(dir, FILE_BASE + ".nsf"), zipPath = path.join(dir, ZIP_NAME);
  writeFileSync(nsfPath, nsf);
  writeFileSync(zipPath, buildZip([{ name: FILE_BASE + ".nsf", bytes: nsf }, { name: FILE_BASE + ".m3u", bytes: m3u }]));
  return { nsfPath, zipPath };
}

const ROOT = path.dirname(path.dirname(path.dirname(fileURLToPath(import.meta.url))));

// The demo albums (branch demo-albums, albums-demo/ — our own music, built by tools/demo-albums/build.mjs there):
// three systems, packed the way a real download comes — each game a zip of its chip file and playlist (an SNES set:
// one .spc per song). Read straight from the branch (git show), never merged into this one. Nothing about their
// contents is written here: the files, track titles and order come from the branch itself (the .m3u for NES/Game
// Boy, the .spc names for SNES) into DEMO_DIR/manifest.json, rebuilt whenever the branch moves.
const DEMO_REF = "origin/demo-albums";
export const DEMO_SET = [
  { album: "Lantern Keep", system: "NES", slug: "lantern-keep", kind: "nsf", zip: "Lantern Keep.zip" },
  { album: "Pocket Tides", system: "Game Boy", slug: "pocket-tides", kind: "gbs", zip: "Pocket Tides.zip" },
  { album: "Glass Meridian", system: "Super NES", slug: "glass-meridian", kind: "spc", zip: "Glass Meridian.zip" },
];
export const DEMO_DIR = path.join("tmp", "video-fixtures", "demo");
const git = args => execFileSync("git", args, { cwd: ROOT, maxBuffer: 1 << 28 });
export function demoRef() {
  try { git(["fetch", "-q", "origin", "demo-albums:refs/remotes/origin/demo-albums"]); } catch (e) { /* offline: the ref we have */ }
  return String(git(["rev-parse", DEMO_REF])).trim();
}
// manifest.json: [{album, system, kind, zip, files: [names in the zip], chip, m3u, tracks: [{title, file, n}]}]
export function demoManifest(dir = path.join(ROOT, DEMO_DIR)) {
  try { return JSON.parse(readFileSync(path.join(dir, "manifest.json"), "utf8")); } catch (e) { return null; }
}
// every song a demo video may play, for the soundtrack: {title, kind, file, n}
export function demoSongs() {
  const m = demoManifest();
  if (!m) throw new Error("no " + DEMO_DIR + "/manifest.json — run node tools/video/fixtures.mjs");
  return m.albums.flatMap(a => a.tracks.map(t => ({ title: t.title, kind: a.kind, file: path.join(DEMO_DIR, "chips", t.file), n: t.n, album: a.album })));
}
// an emu-scene playlist → [{title, n}] in playlist order, n 1-based. Two line shapes: NSF "file::NSF,n,Game - Artist -
// Title,…" (n from 1) and GBS "file::GBS,n,Title - Artist - Game - ©,…" (n from 0): the title is the part that is not
// the game, the artist or a "2026 …" copyright
function m3uTracks(text, album, kind) {
  return text.split(/\r?\n/).map(l => /^[^#][^:]*::\w+,(\d+),([^,]*)/.exec(l.trim())).filter(Boolean).map(m => {
    const parts = m[2].split(" - ").map(s => s.trim());
    const title = parts.find(p => p !== album && p !== ARTIST && !/^\d{4}\b/.test(p)) || parts[parts.length - 1];
    return { title, n: +m[1] + (kind === "gbs" ? 1 : 0) };
  });
}
// fresh unless the branch moved since they were written
export async function ensureDemoFixtures() {
  const ref = demoRef(), m = demoManifest();
  if (m && m.ref === ref) return m;
  await writeDemoFixtures(path.join(ROOT, DEMO_DIR), ref);
  return demoManifest();
}
export async function writeDemoFixtures(dir = path.join(ROOT, DEMO_DIR), ref = demoRef()) {
  const show = f => new Uint8Array(git(["show", ref + ":albums-demo/" + f]));
  const listed = String(git(["ls-tree", "--name-only", ref, "albums-demo/"])).split("\n").map(f => f.replace(/^albums-demo\//, "")).filter(Boolean);
  rmSync(dir, { recursive: true, force: true });
  mkdirSync(path.join(dir, "chips"), { recursive: true });
  const { unzip } = await import("../../src/import/zip.js");

  const albums = [];
  for (const a of DEMO_SET) {
    const zipPath = path.join(dir, a.zip);
    let files, chip = null, m3u = null, tracks;
    if (a.kind === "spc") { // the branch's own zip, as is; one song per file, named "NN Title.spc"
      const bytes = show(a.slug + ".zip");
      writeFileSync(zipPath, bytes);
      const inside = (await unzip(bytes, d => new Uint8Array(inflateRawSync(d)))).files.filter(f => /\.spc$/i.test(f.name));
      inside.sort((x, y) => path.basename(x.name).localeCompare(path.basename(y.name), undefined, { numeric: true }));
      for (const f of inside) writeFileSync(path.join(dir, "chips", path.basename(f.name)), f.bytes);
      files = inside.map(f => path.basename(f.name));
      tracks = files.map(f => ({ title: f.replace(/\.spc$/i, "").replace(/^\d+\s*[-.]?\s*/, ""), file: f, n: 1 }));
    } else { // the chip file + its .m3u, zipped the way a download comes; the playlist names and orders the tracks
      chip = listed.find(f => f === a.slug + "." + a.kind);
      m3u = listed.find(f => f === a.slug + ".m3u");
      if (!chip || !m3u) throw new Error(a.album + ": " + a.slug + "." + a.kind + " / .m3u not on " + DEMO_REF);
      const entries = [chip, m3u].map(name => ({ name, bytes: show(name) }));
      // the branch's own zip when it ships one (the same two files), else one packed here
      writeFileSync(zipPath, listed.includes(a.slug + ".zip") ? show(a.slug + ".zip") : buildZip(entries));
      for (const e of entries) writeFileSync(path.join(dir, "chips", e.name), e.bytes); // loose too (track-names picks them one at a time)
      files = [chip, m3u];
      tracks = m3uTracks(new TextDecoder().decode(entries[1].bytes), a.album, a.kind).map(e => ({ ...e, file: chip }));
    }
    albums.push({ album: a.album, system: a.system, kind: a.kind, zip: a.zip, files, chip, m3u, tracks });
  }
  writeFileSync(path.join(dir, "manifest.json"), JSON.stringify({ ref, albums }, null, 1));
  return albums.map(a => path.join(dir, a.zip));
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const i = process.argv.indexOf("--out");
  const dir = path.resolve(i > 0 ? process.argv[i + 1] : path.join(ROOT, "tmp", "video-fixtures"));
  const r = writeFixtures(dir);
  console.log("wrote " + r.zipPath + "\n  " + TUNES.map(t => t.title + " (" + loopSeconds(t).toFixed(1) + " s loop)").join("\n  "));
  if (i < 0) console.log("wrote " + (await writeDemoFixtures()).join("\n  "));
}
