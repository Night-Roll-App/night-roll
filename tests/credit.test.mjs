// Composer credits (docs/plans/2026-12-03-retro-composers.md step 1): every
// format's reader returns the credit its file states; the import reads it per
// song and writes it into the song's stub (`composer` + `creditV`); the
// Retro Player's game page shows "Music by …", a mixed album's song lines
// their own credit, the lock screen the song's credit, and search matches it. Fixture bytes are made
// here (the make-test-* generators plus a tag written in); no rip travels in
// the repo. The real-file numbers come from tools/credit-audit.mjs.
import test from "node:test";
import assert from "node:assert/strict";
import { createApp } from "./harness.mjs";
import { CREDIT_V, cleanCredit, decodeTagBytes, fieldCredit, psfTagCredit, psfFileCredit, musicByCredit } from "../tools/credit.mjs";
import { parseNSF, nsfeToNsf } from "../tools/nsf/nsf.mjs";
import { parseGBS } from "../tools/gbs/gbs.mjs";
import { parseSPC } from "../tools/spc/spc.mjs";
import { parsePSF } from "../tools/psx/psf.mjs";
import { parsePSF2 } from "../tools/ps2/psf2.mjs";
import { parseUSF } from "../tools/n64/usf.mjs";
import { makeTestNSF } from "../tools/nsf/make-test-nsf.mjs";
import { makeTestGBS } from "../tools/gbs/make-test-gbs.mjs";
import { makeTestSPC } from "../tools/spc/make-test-spc.mjs";

const utf8 = s => new TextEncoder().encode(s);
const latin1 = s => Uint8Array.from(s, c => c.charCodeAt(0)); // one byte per character (the names here are all below U+0100)
const field = (d, off, len, bytes) => { for (let i = 0; i < len; i++) d[off + i] = i < bytes.length ? bytes[i] : 0; return d; };
const HULS = "Chris Hülsbeck", JEAN = "Jean-François Freitas";

// ---- fixtures ----
const nsfWith = artist => field(new Uint8Array(makeTestNSF()), 0x2E, 32, artist);
const gbsWith = author => field(new Uint8Array(makeTestGBS()), 0x30, 32, author);
// NSFe around the synthetic NSF (tests/nsf.test.mjs nsfeOf), with the auth chunk's bytes given
function nsfeWith(authBytes, {listed = true} = {}) {
  const d = new Uint8Array(makeTestNSF()), parts = [utf8("NSFE")];
  const chunk = (id, body) => { const h = new Uint8Array(8); new DataView(h.buffer).setUint32(0, body.length, true); h.set([...id].map(c => c.charCodeAt(0)), 4); parts.push(h, body); };
  chunk("INFO", new Uint8Array([...d.subarray(0x08, 0x0E), d[0x7A], d[0x7B], 1, 0]));
  chunk("DATA", d.subarray(0x80));
  chunk("BANK", d.subarray(0x70, 0x78));
  chunk("auth", authBytes);
  if (listed) chunk("tlbl", utf8("Opening\0"));
  chunk("NEND", new Uint8Array(0));
  const out = new Uint8Array(parts.reduce((a, p) => a + p.length, 0)); let o = 0;
  for (const p of parts) { out.set(p, o); o += p.length; }
  return out;
}
const auth = (...strs) => { const out = []; for (const s of strs) out.push(...(typeof s === "string" ? utf8(s) : s), 0); return new Uint8Array(out); };
// ID666, both layouts: the text one keeps the length as digits (seconds 0xA9 ×3, fade 0xAC ×5) and the artist at
// 0xB1; the binary one keeps them as numbers (seconds ×3, fade ×4) and the artist at 0xB0
function spcWith({artist, binary = false, seconds = 120, title = "Song", game = "Game", xid6 = null}) {
  let d = new Uint8Array(makeTestSPC());
  d[0x23] = 26;
  for (let i = 0x2E; i < 0x100; i++) d[i] = 0;
  field(d, 0x2E, 32, utf8(title)); field(d, 0x4E, 32, utf8(game));
  if (binary) { d[0xA9] = seconds & 255; d[0xAA] = seconds >> 8; field(d, 0xB0, 32, artist); }
  else { field(d, 0xA9, 3, utf8(String(seconds))); field(d, 0xAC, 5, utf8("5000")); field(d, 0xB1, 32, artist); d[0xD2] = 0x30; }
  if (xid6) { // extended tag after the 64 KB RAM + DSP block: "xid6", size, then {id, type 1 = string, length} + data padded to 4
    const body = [];
    for (const [id, bytes] of xid6) { const s = [...bytes, 0]; body.push(id, 1, s.length & 255, s.length >> 8, ...s); while (body.length % 4) body.push(0); }
    const x = new Uint8Array(0x10200 + 8 + body.length);
    x.set(d.subarray(0, 0x10200));
    x.set([0x78, 0x69, 0x64, 0x36, body.length & 255, body.length >> 8, 0, 0, ...body], 0x10200);
    d = x;
  }
  return d;
}
// a PSF-container file: version byte, a reserved area, no program, then the [TAG] block as given bytes
function psfWith(version, tagBytes, reserved = []) {
  const n = reserved.length;
  return new Uint8Array([0x50, 0x53, 0x46, version, n & 255, n >> 8, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, ...reserved, ...utf8("[TAG]"), ...tagBytes]);
}
const USF_EMPTY = [0, 0, 0, 0, 0, 0, 0, 0]; // "no ROM image", "no save state"

// ---- the shared rule ----
test("credit: a name is the file's string, trimmed; empty, a placeholder or non-text is none", () => {
  assert.equal(CREDIT_V, 1);
  assert.equal(cleanCredit("  Noriko Matsueda, Takahito Eguchi "), "Noriko Matsueda, Takahito Eguchi", "kept as written");
  for (const none of ["", "   ", "<?>", "?", "??", "Unknown", "unknown", null, undefined, "a\u0001b", "Jean-Fran�ois"]) assert.equal(cleanCredit(none), "", JSON.stringify(none));
  assert.equal(cleanCredit("Unknown Composer Name"), "Unknown Composer Name", "only the bare placeholder is dropped");
});
test("credit: tag bytes read as UTF-8 when they are valid UTF-8, else Latin-1; a character cut by the field's end is dropped", () => {
  assert.equal(decodeTagBytes(utf8(JEAN)), JEAN);
  assert.equal(decodeTagBytes(latin1(JEAN)), JEAN, "the same name written one byte per letter");
  assert.equal(decodeTagBytes(latin1(HULS)), HULS);
  assert.equal(decodeTagBytes(new Uint8Array([0x41, 0x42, 0, 0x43])), "AB", "stops at the first NUL");
  const full = utf8("x".repeat(31) + "é").subarray(0, 32); // 31 letters + the first byte of a 2-byte é: a 32-byte field cut mid-character
  assert.equal(fieldCredit(full), "x".repeat(31));
  assert.equal(fieldCredit(utf8("<?>")), "");
});

// ---- one reader per format ----
test("NSF: the header's artist (0x2E) is the credit; '<?>' means none", () => {
  assert.equal(parseNSF(nsfWith(utf8("Test Composer"))).credit, "Test Composer");
  assert.equal(parseNSF(nsfWith(utf8("<?>"))).credit, "");
  assert.equal(parseNSF(nsfWith(utf8("<?>"))).artist, "<?>", "the raw field is still there for the import sheet's heading");
  assert.equal(parseNSF(nsfWith([])).credit, "");
  assert.equal(parseNSF(nsfWith(latin1(HULS))).credit, HULS);
  assert.equal(parseNSF(nsfWith(utf8("S.Fukutake,K.Hanzawa,H.Funauchi"))).credit, "S.Fukutake,K.Hanzawa,H.Funauchi", "31 characters: all the header holds");
});
test("NSFe: the auth chunk's second string, whole — not the 31 characters the rebuilt header keeps", () => {
  const long = "Shinichi Fukutake, Kazuo Hanzawa, Hiroshi Funauchi";
  const e = nsfeToNsf(nsfeWith(auth("Game", long, "1990 Nobody", "a ripper")));
  assert.equal(e.credit, long);
  assert.equal(parseNSF(e.bytes).credit, long.slice(0, 31), "the plain NSF it becomes holds the cut name");
  assert.equal(nsfeToNsf(nsfeWith(auth("Game", "<?>", "1990 Nobody"))).credit, "");
  assert.equal(nsfeToNsf(nsfeWith(auth("Game"))).credit, "", "an auth chunk with the game only");
  assert.equal(nsfeToNsf(nsfeWith(auth("Game", utf8(JEAN)))).credit, JEAN);
  assert.equal(nsfeToNsf(nsfeWith(auth("Game", latin1(JEAN)))).credit, JEAN);
});
test("NES .m3u: the '# Music by' comment line is the album's credit; a placeholder there is none", () => {
  const m3u = "# Test Game\n# Music by Kumi Yamaga\n# Copyright 1988 Nobody\n# Ripped by a ripper\n\nTest Game.nsf::NSF,13,Title Screen,0:18.900,,0\n";
  assert.equal(musicByCredit(m3u), "Kumi Yamaga");
  assert.equal(musicByCredit(m3u.replace(/\n/g, "\r\n")), "Kumi Yamaga", "CRLF lines");
  assert.equal(musicByCredit("﻿#Music by  A. Composer, B. Composer \n"), "A. Composer, B. Composer");
  assert.equal(musicByCredit("# Music by <?>\nx.nsf::NSF,1,T,0:10,,0\n"), "");
  assert.equal(musicByCredit("# Music by\n"), "");
  assert.equal(musicByCredit("x.nsf::NSF,1,Game - Artist - Music by Night,0:10,,0\n"), "", "only a comment line counts");
  assert.equal(musicByCredit("# Ripped by Someone\n"), "", "never the ripper");
});
test("GBS: the header's author (0x30) is the credit; '<?>' means none", () => {
  assert.equal(parseGBS(gbsWith(utf8("Hirokazu Tanaka"))).credit, "Hirokazu Tanaka");
  assert.equal(parseGBS(gbsWith(utf8("<?>"))).credit, "");
  assert.equal(parseGBS(gbsWith(latin1(HULS))).credit, HULS);
});
test("SPC ID666, text layout: the artist at 0xB1, UTF-8 or Latin-1; the xid6 long form wins when it is a real name", () => {
  const a = parseSPC(spcWith({artist: utf8("Yasunori Mitsuda")}));
  assert.equal(a.tags.textFormat, true);
  assert.equal(a.tags.artist, "Yasunori Mitsuda");
  assert.equal(a.credit, "Yasunori Mitsuda");
  assert.equal(parseSPC(spcWith({artist: latin1(HULS)})).credit, HULS);
  assert.equal(parseSPC(spcWith({artist: utf8(JEAN)})).credit, JEAN, "UTF-8 bytes are not read as Jean-FranÃ§ois");
  assert.equal(parseSPC(spcWith({artist: utf8("Unknown")})).credit, "");
  assert.equal(parseSPC(spcWith({artist: []})).credit, "");
  const long = "Nobuo Uematsu, Yasunori Mitsuda, Noriko Matsueda";
  assert.equal(parseSPC(spcWith({artist: utf8(long.slice(0, 32)), xid6: [[0x03, utf8(long)]]})).credit, long);
  assert.equal(parseSPC(spcWith({artist: utf8("Koji Kondo"), xid6: [[0x03, utf8("<?>")]]})).credit, "Koji Kondo", "a placeholder long form falls back to the header");
  assert.equal(parseSPC(spcWith({artist: utf8("x"), xid6: [[0x03, latin1(JEAN)]]})).credit, JEAN);
});
test("SPC ID666, binary layout: the artist is at 0xB0 — read at 0xB1 it lost its first letter", () => {
  const b = parseSPC(spcWith({artist: utf8("Koji Kondo"), binary: true}));
  assert.equal(b.tags.textFormat, false);
  assert.equal(b.tags.seconds, 120);
  assert.equal(b.tags.artist, "Koji Kondo");
  assert.equal(b.credit, "Koji Kondo");
  assert.equal(parseSPC(spcWith({artist: latin1(HULS), binary: true})).credit, HULS);
  // a binary file with no length set looks like text to the digit test; the letter at 0xB0 still places the name
  assert.equal(parseSPC(spcWith({artist: utf8("Koji Kondo"), binary: true, seconds: 0})).credit, "Koji Kondo");
  assert.equal(parseSPC(spcWith({artist: utf8("0 Kondo")})).credit, "0 Kondo", "a text file's name is not moved");
});
test("PSF family (PSF, PSF2, USF): composer= is preferred over artist=; Latin-1 tags read right; a library's tag reads the same way", () => {
  const both = utf8("title=Song\nartist=The Sound Team\ncomposer=Nobuo Uematsu\nlength=1:00\n");
  assert.equal(parsePSF(psfWith(0x01, both)).credit, "Nobuo Uematsu");
  assert.equal(parsePSF(psfWith(0x01, both)).tags.artist, "The Sound Team", "the tags object is as it was");
  assert.equal(parsePSF2(psfWith(0x02, both)).credit, "Nobuo Uematsu");
  assert.equal(parseUSF(psfWith(0x21, both, USF_EMPTY)).credit, "Nobuo Uematsu");
  const artistOnly = utf8("title=Song\r\nartist=Yoko Shimomura\r\n");
  assert.equal(parsePSF(psfWith(0x01, artistOnly)).credit, "Yoko Shimomura");
  assert.equal(parsePSF2(psfWith(0x02, artistOnly)).credit, "Yoko Shimomura");
  assert.equal(parseUSF(psfWith(0x21, artistOnly, USF_EMPTY)).credit, "Yoko Shimomura");
  assert.equal(psfTagCredit(utf8("composer=?\nartist=Koji Kondo\n")), "Koji Kondo", "a placeholder composer falls back to the artist");
  assert.equal(psfTagCredit(utf8("composer=A\ncomposer=B\n")), "A, B", "a key written twice is one credit");
  assert.equal(parsePSF(psfWith(0x01, latin1("artist=" + JEAN + "\n"))).credit, JEAN);
  assert.equal(parsePSF(psfWith(0x01, utf8("utf8=1\nartist=" + JEAN + "\n"))).credit, JEAN);
  assert.equal(parsePSF(psfWith(0x01, utf8("title=Song\n"))).credit, "");
  assert.equal(parsePSF(new Uint8Array([0x50, 0x53, 0x46, 0x01, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0])).credit, "", "no [TAG] block");
  assert.equal(psfFileCredit(psfWith(0x01, utf8("artist=Lib Artist\n"))), "Lib Artist");
  assert.equal(psfFileCredit(new Uint8Array([1, 2, 3])), "", "not a PSF");
});

// ---- carried through the import: impCredit reads each song's credit; the stub keeps it (composer + creditV) ----
const importApp = async () => {
  const app = await createApp();
  app.context.__NSF = {...(await import("../tools/nsf/nsf.mjs"))};
  app.context.__SPC = {...(await import("../tools/spc/spc.mjs"))};
  app.context.__PSF = {...(await import("../tools/psx/psf.mjs"))};
  app.run("chipModules.cache = Object.assign(chipModules.cache || {}, {nsf: __NSF, spc: __SPC, psf: __PSF})"); // the vm has no dynamic import()
  app.context.setTimeout = setTimeout; app.context.clearTimeout = clearTimeout; // the open and the commit yield on the clock
  return app;
};
const RES = `{cap: {secs: 1, bpm: 120, looped: false, snapped: true, warnings: []}, parsed: {ppq: 96, tempos: [], tracks: []}, tracks: [], secs: 1, tagged: true, slug: __slug}`;
const commit = async (app, slug, rows) => {
  app.context.__slug = slug;
  app.run(`document.getElementById("impslug").value = __slug`);
  for (const n of rows) await app.run(`(async () => { const r = ${RES}; await impCaptureCommit(S.nsfSess, ${n}, r); })()`);
  return n => JSON.parse(app.run(`songLS.getItem(draftStoreKey(S.nsfSess.rows[${n}].key))`));
};
const credits = (app, rows) => JSON.parse(app.run(`JSON.stringify(${JSON.stringify(rows)}.map(n => impCredit(S.nsfSess, n)))`));
const hasCredit = (stub, composer, label) => { assert.equal(stub.composer, composer, label + ": the stub's composer"); assert.equal("composer" in stub, composer !== undefined, label + ": composer absent when the file has none"); assert.equal(stub.creditV, CREDIT_V, label + ": creditV marks the file as read"); };

test("import, NES: the header's name; the playlist's '# Music by' line when it says more; nothing for '<?>' — and the stub keeps it", async () => {
  const app = await importApp();
  assert.equal(app.run("IMP_CREDIT_STUBS"), true);
  const line = "Game.nsf::NSF,1,Tune,0:08,,0\n";
  const pick = async files => { app.context.__loaded = files; await app.run("openPickedFiles(__loaded)"); const stub = await commit(app, "credit-test", [1]); return {credit: credits(app, [1])[0], stub: stub(1)}; };
  let r = await pick([{name: "Game.nsf", bytes: nsfWith(utf8("Test Composer"))}]);
  assert.equal(r.credit, "Test Composer");
  hasCredit(r.stub, "Test Composer", "a named file");
  r = await pick([{name: "Game.nsf", bytes: nsfWith(utf8("<?>"))}]);
  assert.equal(r.credit, "", "no name in the file");
  hasCredit(r.stub, undefined, "a '<?>' file");
  r = await pick([{name: "Game.nsf", bytes: nsfWith(utf8("<?>"))}, {name: "Game.m3u", bytes: utf8("# Game\n# Music by Kumi Yamaga\n\n" + line)}]);
  assert.equal(r.credit, "Kumi Yamaga", "the header says <?>, the playlist names her");
  assert.equal(r.stub.title, "Tune", "the playlist still names the song");
  hasCredit(r.stub, "Kumi Yamaga", "the playlist's line");
  r = await pick([{name: "Game.nsf", bytes: nsfWith(utf8("S.Fukutake,K.Hanzawa,H.Funauchi"))}, {name: "Game.m3u", bytes: utf8("# Music by Shinichi Fukutake, Kazuo Hanzawa, Hiroshi Funauchi\n" + line)}]);
  assert.equal(r.credit, "Shinichi Fukutake, Kazuo Hanzawa, Hiroshi Funauchi", "the playlist's line is longer than the 31-character header");
  r = await pick([{name: "Game.nsf", bytes: nsfWith(utf8("Test Composer"))}, {name: "Game.m3u", bytes: utf8("# Music by <?>\n" + line)}]);
  assert.equal(r.credit, "Test Composer", "a placeholder line does not blank the header's name");
  // an .nsfe: its whole auth name, through the playlist nsfeExpand writes beside the rebuilt .nsf
  const long = "Shinichi Fukutake, Kazuo Hanzawa, Hiroshi Funauchi";
  r = await pick([{name: "Game.nsfe", bytes: nsfeWith(auth("NSFe Game", long, "1990 Nobody", "a ripper"))}]);
  assert.equal(r.credit, long);
  assert.equal(r.stub.title, "Opening");
  assert.equal(r.stub.capture, true, "the rest of the stub is as it was");
  hasCredit(r.stub, long, "an .nsfe");
});
test("import again: his own composer text (Composer…) outlives a re-import of the same file; the file's credit is read fresh", async () => {
  const app = await importApp();
  const pick = async () => { app.context.__loaded = [{name: "Game.nsf", bytes: nsfWith(utf8("Test Composer"))}]; await app.run("openPickedFiles(__loaded)"); return (await commit(app, "credit-again", [1]))(1); };
  const first = await pick();
  assert.equal(app.run("draftSetComposerUser(S.nsfSess.rows[1].key, 'His Own Name')"), true);
  const again = await pick();
  assert.equal(again.composerUser, "His Own Name", "kept");
  hasCredit(again, "Test Composer", "the re-import");
  assert.equal(first.composerUser, undefined);
});
test("import, one file per song (SPC): each song's credit is its own file's, not the first file's", async () => {
  const app = await importApp();
  app.context.__set = [
    {name: "01 One.spc", bytes: spcWith({artist: utf8("Yasunori Mitsuda"), title: "One", game: "Credit Quest"})},
    {name: "02 Two.spc", bytes: spcWith({artist: utf8("Nobuo Uematsu"), title: "Two", game: "Credit Quest"})},
    {name: "03 Three.spc", bytes: spcWith({artist: [], title: "Three", game: "Credit Quest"})},
    {name: "04 Four.spc", bytes: spcWith({artist: latin1(HULS), title: "Four", game: "Credit Quest", binary: true})},
  ];
  assert.equal(await app.run("importTagged(__set).then(importAlbums).then(as => openChipAlbum(as[0]))"), true);
  assert.deepEqual(credits(app, [1, 2, 3, 4]), ["Yasunori Mitsuda", "Nobuo Uematsu", "", HULS]);
  const stub = await commit(app, "credit-quest", [1, 2, 3, 4]);
  ["Yasunori Mitsuda", "Nobuo Uematsu", undefined, HULS].forEach((c, i) => hasCredit(stub(i + 1), c, "song " + (i + 1)));
});
test("import, PSF: composer= over artist=; a song with neither takes its library's; a reader too old to read credits marks nothing", async () => {
  const app = await importApp();
  const mini = tags => psfWith(0x01, utf8("_lib=Set.psflib\n" + tags));
  app.context.__set = [
    {name: "01 a.minipsf", bytes: mini("title=A\ngame=Credit Saga\nartist=The Sound Team\ncomposer=Yoko Shimomura\n")},
    {name: "02 b.minipsf", bytes: mini("title=B\ngame=Credit Saga\nartist=Hitoshi Sakimoto\n")},
    {name: "03 c.minipsf", bytes: mini("title=C\ngame=Credit Saga\n")},
    {name: "Set.psflib", bytes: psfWith(0x01, utf8("artist=Lib Artist\n"))},
  ];
  assert.equal(await app.run("importTagged(__set).then(importAlbums).then(as => openChipAlbum(as[0]))"), true);
  assert.deepEqual(credits(app, [1, 2, 3]), ["Yoko Shimomura", "Hitoshi Sakimoto", "Lib Artist"]);
  const stub = await commit(app, "credit-saga", [1, 3]);
  hasCredit(stub(1), "Yoko Shimomura", "song 1"); hasCredit(stub(3), "Lib Artist", "song 3 (its library's)");
  app.run("S.nsfSess.M = {...S.nsfSess.M, CREDIT_V: undefined}");
  assert.deepEqual(JSON.parse(app.run("JSON.stringify(impCreditStub(S.nsfSess, 1))")), {}, "a reader too old to read credits marks nothing");
});

// ---- the Retro Player's game page: "Music by …" under "System · N songs", read at display time ----
test("album line: one credit as written; songs that disagree list the names, most songs first, three at most, then 'and N other composers'", async () => {
  const app = await createApp({edition: "player"});
  const line = cs => app.run(`playerAlbumCredit(${JSON.stringify(cs)})`);
  assert.equal(line([]), "");
  assert.equal(line(["", ""]), "", "no song names anyone");
  assert.equal(line(["Koji Kondo", "", "Koji Kondo"]), "Koji Kondo", "a song with none does not count");
  assert.equal(line(["A & B", "b, a", "A and B"]), "A & B", "the same people in any order or spelling of the joins: the first as written");
  assert.equal(line(["A", "A", "B", "A, B", "C"]), "A, B and C");
  assert.equal(line(["A", "A", "A", "B", "C", "D, B"]), "A, B, C and 1 other composer", "the plan's example: B on two songs comes before C and D");
  assert.equal(line(["A", "B", "C", "A (arr. D, E)"]), "A, B and C", "an arranger's note in brackets is no extra composer");
  assert.equal(line(["Nobuo Uematsu (arr. Hitoshi Sakimoto, Masashi Hamauzu)", "Nobuo Uematsu (arr. Hitoshi Sakimoto, Masashi Hamauzu)"]), "Nobuo Uematsu (arr. Hitoshi Sakimoto, Masashi Hamauzu)", "a comma inside brackets does not split a name");
  assert.deepEqual(JSON.parse(app.run(`JSON.stringify(playerCreditNames("A; B / C & D and E (x and y)"))`)), ["A", "B", "C", "D", "E (x and y)"]);
  assert.deepEqual(JSON.parse(app.run(`JSON.stringify(playerCreditNames("Brandon Sanderson"))`)), ["Brandon Sanderson"], "'and' inside a word is no join");
});

const walk = `const find = (root, cls) => { const out = []; const w = el => { if (!el || !el.classList) return; if (String(el.className || "").split(" ").includes(cls) || el.classList.contains(cls)) out.push(el); for (const c of el.children || []) w(c); }; w(root); return out; };`; // the harness keeps className and classList apart
// raw localStorage as the device holds it (app.store): a moved key read through the vm's localStorage trips the song-store trap
const lsKeys = (app, pref) => [...app.store.keys()].filter(k => k.startsWith("nr-player-") === pref).sort();
const lsBytes = (app, keys = [...app.store.keys()]) => keys.reduce((n, k) => n + k.length + String(app.store.get(k)).length, 0);
async function gamePage(app, id) { // the game's page drawn, the credit read; → the "Music by" line's text, or null when it is hidden
  app.run(`S.player.search = ""; playerGameOpen(${JSON.stringify(id)}); playerSheetOpen("library")`);
  for (let i = 0; i < 200 && app.run(`(S.player.credits[${JSON.stringify(id)}] || {}).loading === true`); i++) await new Promise(r => setTimeout(r, 2));
  return JSON.parse(app.run(`(() => { ${walk} const el = find(document.getElementById("playerbody"), "psgamecredit")[0]; return JSON.stringify(el && el.style.display !== "none" ? el.textContent : null); })()`));
}
test("game page: 'Music by' from each imported game's own chip file (NES, Game Boy, SNES per song); nothing when the file names no one; nothing stored", async () => {
  const draft = t => JSON.stringify({capture: true, title: t, ppq: 96, timesig: [4, 4], tempos: [], tracks: []});
  const storage = {};
  const songs = {"nes/credit-nes": ["track-01", "track-02"], "nes/nameless-nes": ["track-01"], "game-boy/credit-gb": ["track-01"],
    "snes/credit-snes": ["one", "two", "three", "four", "five", "six"], "snes/same-snes": ["one", "two"]};
  for (const [dir, list] of Object.entries(songs)) list.forEach((b, i) => { storage["ff1roll-draft-albums/" + dir + "/" + b + ".mid"] = draft("Song " + (i + 1)); });
  const app = await createApp({edition: "player", storage});
  app.context.setTimeout = setTimeout; app.context.clearTimeout = clearTimeout;
  app.context.__NSF = {...(await import("../tools/nsf/nsf.mjs"))};
  app.context.__GBS = {...(await import("../tools/gbs/gbs.mjs"))};
  app.context.__SPC = {...(await import("../tools/spc/spc.mjs"))};
  app.run("chipModules.cache = Object.assign(chipModules.cache || {}, {nsf: __NSF, gbs: __GBS, spc: __SPC})"); // the vm has no dynamic import()
  const spc = (artist, title) => spcWith({artist: utf8(artist), title, game: "Credit Quest"});
  app.context.__recs = { // what the import keeps on the device for chip audio (IndexedDB "nsf"): the whole file, or each song's own
    "credit-nes": {chip: "nsf", bytes: nsfWith(utf8("Test Composer")), tracks: {"track-01": {n: 1}, "track-02": {n: 2}}},
    "nameless-nes": {chip: "nsf", bytes: nsfWith(utf8("<?>")), tracks: {"track-01": {n: 1}}},
    "credit-gb": {chip: "gbs", bytes: gbsWith(utf8("Hirokazu Tanaka")), tracks: {"track-01": {n: 1}}},
    "credit-snes": {chip: "spc", bytes: null, tracks: {one: {n: 1, bytes: spc("Yasunori Mitsuda", "One")}, two: {n: 1, bytes: spc("Yasunori Mitsuda", "Two")},
      three: {n: 1, bytes: spc("Nobuo Uematsu", "Three")}, four: {n: 1, bytes: spc("Noriko Matsueda & Nobuo Uematsu", "Four")}, five: {n: 1, bytes: spc("Unknown", "Five")}, six: {n: 1, bytes: spc("Yasunori Mitsuda", "Six")}}},
    "same-snes": {chip: "spc", bytes: null, tracks: {one: {n: 1, bytes: spc("Koji Kondo", "One")}, two: {n: 1, bytes: spc("Koji Kondo", "Two")}}},
  };
  app.run("S.CATALOG = {}; idbNsfGet = async slug => __recs[slug] || null; S.currentPath = null; S.player.libGame = null; playerSheetOpen(\"library\")");
  const before = lsBytes(app);
  const prefsOnly = () => lsKeys(app, false);
  const keysBefore = prefsOnly();
  assert.equal(await gamePage(app, "loc:nes/credit-nes"), "Music by Test Composer");
  assert.equal(await gamePage(app, "loc:game-boy/credit-gb"), "Music by Hirokazu Tanaka");
  assert.equal(await gamePage(app, "loc:snes/credit-snes"), "Music by Yasunori Mitsuda and others, named under their songs", "songs disagree, Mitsuda on most: he is named, the others under their songs");
  assert.equal(app.run(`S.player.credits["loc:snes/credit-snes"].text`), "Yasunori Mitsuda, Nobuo Uematsu and Noriko Matsueda", "the album's line: the names, most songs first");
  assert.equal(await gamePage(app, "loc:snes/same-snes"), "Music by Koji Kondo");
  assert.equal(await gamePage(app, "loc:nes/nameless-nes"), null, "'<?>' in the file: no line at all");
  // the line sits under the game's "System · N songs" line
  const order = JSON.parse(app.run(`(() => { ${walk} const side = find(document.getElementById("playerbody"), "psgameside")[0]; return JSON.stringify([...side.children].map(c => String(c.className || "").split(" ")[0])); })()`));
  assert.deepEqual(order.slice(0, 4), ["pscoverwrap", "psgamename", "psgamemeta", "psgamecredit"], "cover (#1621; in its swipe frame since the region boxes), then name, the System · N songs line, then the credit");
  // memory only: the reads are kept per game in S.player.credits, nothing reaches localStorage (the prefs the page
  // already writes — the open game — are the only keys that move)
  assert.equal(app.run(`S.player.credits["loc:nes/credit-nes"].text`), "Test Composer");
  assert.deepEqual(prefsOnly(), keysBefore, "no new key");
  const after = lsBytes(app);
  const prefBytes = lsBytes(app, lsKeys(app, true));
  assert.ok(after - before <= prefBytes, "the only growth is the page's own device prefs: " + (after - before) + " bytes");
  // a second visit reads nothing again
  app.run("idbNsfGet = async () => { throw new Error('read again'); }");
  assert.equal(await gamePage(app, "loc:nes/credit-nes"), "Music by Test Composer");
  // nothing written into the song cards either
  for (const k of Object.keys(storage)) { const d = JSON.parse(app.run(`songLS.getItem(${JSON.stringify(k)})`)); assert.equal("composer" in d, false, k); }
});
test("game page: Night Roll Originals say 'Music by Josh Cough' from their album.json; an album with no composer and no chip file shows nothing; no localStorage growth", async () => {
  const {readFileSync} = await import("node:fs");
  const app = await createApp({edition: "player"});
  const metas = {};
  for (const d of ["lantern-keep", "pocket-tides", "glass-meridian"]) {
    metas["albums/originals/" + d] = JSON.parse(readFileSync(new URL("../albums/originals/" + d + "/album.json", import.meta.url), "utf8"));
    assert.equal(metas["albums/originals/" + d].composer, "Josh Cough", d + "'s album.json keeps its composer (tools/demo-albums/bundle.mjs COMPOSER)");
  }
  app.context.__metas = {...metas, "albums/starters": {title: "Starters"}};
  app.run(`Object.assign(albumMetaCache, __metas); S.CATALOG = {"Lantern Keep": [["Graveyard", "albums/originals/lantern-keep/graveyard.mid"], ["Ambush", "albums/originals/lantern-keep/ambush.mid"]],
    "Pocket Tides": [["Carnival", "albums/originals/pocket-tides/carnival.mid"]], Starters: [["Für Elise", "albums/starters/fur-elise.mid"]]};
    S.currentPath = null; S.player.libGame = null; playerSheetOpen("library")`);
  const before = lsBytes(app), keys = lsKeys(app, false);
  assert.equal(await gamePage(app, "pub:Lantern Keep"), "Music by Josh Cough");
  assert.equal(await gamePage(app, "pub:Pocket Tides"), "Music by Josh Cough");
  assert.equal(await gamePage(app, "pub:Starters"), null, "no composer in its album.json and no chip file: no line");
  assert.deepEqual(lsKeys(app, false), keys, "no new key");
  const prefBytes = lsBytes(app, lsKeys(app, true));
  assert.ok(lsBytes(app) - before <= prefBytes, "no growth beyond the page's own device prefs");
});

// ---- stored credits (story #24, plan steps 4 to 6): the backfill, a mixed album's song lines, the lock screen, search ----
test("backfill: the backfill's version is the readers' (capture.js IMP_CREDIT_V = tools/credit.mjs CREDIT_V)", async () => {
  const app = await createApp();
  assert.equal(app.run("IMP_CREDIT_V"), CREDIT_V);
});
const storedDraft = (t, extra) => JSON.stringify({capture: true, title: t, ppq: 96, timesig: [4, 4], tempos: [], tracks: [], ...(extra || {})});
const SNES_MIX = {one: "Yasunori Mitsuda", two: "Yasunori Mitsuda", three: "Nobuo Uematsu", four: "Noriko Matsueda & Nobuo Uematsu", five: "Unknown", six: "Yasunori Mitsuda"};
async function storedApp(idb, extra) { // his phone after an update: songs imported before credits were stored, the song store live (or not)
  const storage = {};
  const add = (dir, bases, more) => bases.forEach((b, i) => { storage["ff1roll-draft-albums/" + dir + "/" + b + ".mid"] = storedDraft("Song " + (i + 1), {order: i + 1, ...(more ? more(b) : {})}); });
  add("nes/credit-nes", ["track-01", "track-02"]);
  add("snes/credit-snes", Object.keys(SNES_MIX));
  add("snes/gone-snes", ["one"]); // its chip file is no longer on the device
  add("snes/edited-snes", ["one"], () => ({composerUser: "His Own Name"}));
  const app = await createApp({edition: "player", storage, ...(idb ? {idb} : {}), ...(extra || {})});
  app.context.setTimeout = setTimeout; app.context.clearTimeout = clearTimeout;
  app.context.__NSF = {...(await import("../tools/nsf/nsf.mjs"))};
  app.context.__SPC = {...(await import("../tools/spc/spc.mjs"))};
  app.run("chipModules.cache = Object.assign(chipModules.cache || {}, {nsf: __NSF, spc: __SPC})");
  const spc = (artist, title) => spcWith({artist: utf8(artist), title, game: "Credit Quest"});
  app.context.__recs = {
    "credit-nes": {chip: "nsf", bytes: nsfWith(utf8("Test Composer")), tracks: {"track-01": {n: 1}, "track-02": {n: 2}}},
    "credit-snes": {chip: "spc", bytes: null, tracks: Object.fromEntries(Object.entries(SNES_MIX).map(([b, a]) => [b, {n: 1, bytes: spc(a, b)}]))},
    "edited-snes": {chip: "spc", bytes: null, tracks: {one: {n: 1, bytes: spc("Koji Kondo", "One")}}},
  };
  app.run("S.CATALOG = {}; idbNsfGet = async slug => __recs[slug] || null; S.currentPath = null; S.player.libGame = null");
  return app;
}
const stubAt = (app, k) => JSON.parse(app.run(`songLS.getItem(${JSON.stringify("ff1roll-draft-albums/" + k + ".mid")})`));
test("backfill: older songs get composer + creditV from the kept chip file, only while the song store is live; a missing file and his own text are left alone; done once", async () => {
  const {makeFakeIdb} = await import("./harness.mjs");
  const off = await storedApp(null, {window: {__NR_KV_OFF: true}}); // the song store off: the stubs stay in localStorage, which has no room for the names
  assert.notEqual(off.run("kvState().mode"), "live");
  assert.equal(await off.run("impCreditsBackfill()"), 0, "not live: nothing written");
  assert.equal("creditV" in stubAt(off, "nes/credit-nes/track-01"), false);

  const app = await storedApp(makeFakeIdb());
  assert.equal(app.run("kvState().mode"), "live");
  assert.equal(await app.run("impCreditsBackfill()"), 2 + 6 + 1, "every song whose file is kept");
  assert.equal(stubAt(app, "nes/credit-nes/track-01").composer, "Test Composer");
  assert.equal(stubAt(app, "nes/credit-nes/track-02").creditV, CREDIT_V);
  for (const [b, a] of Object.entries(SNES_MIX)) {
    const d = stubAt(app, "snes/credit-snes/" + b);
    assert.equal(d.creditV, CREDIT_V, b);
    assert.equal(d.composer, a === "Unknown" ? undefined : a, b + ": the file's own credit; a placeholder is none");
    assert.equal(d.title, "Song " + (Object.keys(SNES_MIX).indexOf(b) + 1), "the rest of the stub is as it was");
  }
  assert.equal("creditV" in stubAt(app, "snes/gone-snes/one"), false, "no file kept: left for a re-import");
  const ed = stubAt(app, "snes/edited-snes/one");
  assert.equal(ed.composerUser, "His Own Name", "his own text is never touched");
  assert.equal(ed.composer, "Koji Kondo");
  app.run("idbNsfGet = async slug => { if (slug !== 'gone-snes') throw new Error('read again: ' + slug); return null; }");
  assert.equal(await app.run("impCreditsBackfill()"), 0, "an album done is never read again");
});
test("mixed album: each song not by the main credit names its own under its title; the lock screen's artist is the playing song's credit; search finds songs by composer", async () => {
  const {makeFakeIdb} = await import("./harness.mjs");
  const app = await storedApp(makeFakeIdb());
  await app.run("impCreditsBackfill()");
  app.run("idbNsfGet = async () => { throw new Error('the stubs answer now'); }"); // every line below comes from the stored credits
  const id = "loc:snes/credit-snes";
  assert.equal(await gamePage(app, id), "Music by Yasunori Mitsuda and others, named under their songs", "a main composer: a plain row is his");
  const rows = () => JSON.parse(app.run(`(() => { ${walk} return JSON.stringify(find(document.getElementById("playerbody"), "pssong").map(r => { const t = find(r, "pssongtitle")[0], s = find(r, "pssongsub")[0]; return [t.textContent, s && s.style.display !== "none" ? s.textContent : "", r.getAttribute("aria-label")]; })); })()`));
  const r = rows();
  assert.deepEqual(r.map(x => x.slice(0, 2)), [["Song 1", ""], ["Song 2", ""], ["Song 3", "Nobuo Uematsu"], ["Song 4", "Noriko Matsueda & Nobuo Uematsu"], ["Song 5", "Not credited"], ["Song 6", ""]],
    "Mitsuda has 3 of the 5 credited songs: his rows are plain, the others name theirs; a song with none says so, quietly");
  assert.match(r[2][2], /Song 3, by Nobuo Uematsu/, "VoiceOver hears \"by\" and the name");
  assert.match(r[4][2], /Song 5, not credited/);
  assert.equal(app.run(`JSON.stringify(playerSongCreditLines(playerGames().find(g => g.id === "loc:nes/credit-nes"), playerCreditEntry(playerGames().find(g => g.id === "loc:nes/credit-nes"))))`), "{}", "one composer: no song lines");
  // no credit carries more than half: every credited song names its own
  assert.equal(app.run(`playerCreditMain(["A", "B", "A, B", ""])`), "");
  assert.equal(app.run(`playerCreditMain(["A & B", "b, a", "C"])`), "A & B");
  // the lock screen
  app.run(`globalThis.MediaMetadata = class { constructor(o) { Object.assign(this, o); } }; navigator.mediaSession = {setActionHandler() {}, setPositionState() {}}`);
  app.run(`S.currentPath = "albums/snes/credit-snes/three.mid"; playerBar()`);
  assert.equal(app.run("navigator.mediaSession.metadata.artist"), "Nobuo Uematsu", "the playing song's own credit");
  app.run(`S.currentPath = "albums/snes/credit-snes/one.mid"; playerBar()`);
  assert.equal(app.run("navigator.mediaSession.metadata.artist"), "Yasunori Mitsuda");
  app.run(`S.currentPath = "albums/nes/credit-nes/track-02.mid"; playerBar()`);
  assert.equal(app.run("navigator.mediaSession.metadata.artist"), "Test Composer");
  app.run(`S.currentPath = "albums/snes/credit-snes/five.mid"; playerBar()`);
  assert.equal(app.run("navigator.mediaSession.metadata.artist"), "", "a song with no credit: no artist");
  // search
  const search = q => JSON.parse(app.run(`JSON.stringify(playerFilter(playerGames(), ${JSON.stringify(q)}).map(g => [g.id, g.songs.map(([t]) => t)]))`));
  assert.deepEqual(search("uematsu"), [[id, ["Song 3", "Song 4"]]], "his songs, under their game");
  assert.deepEqual(search("matsueda"), [[id, ["Song 4"]]]);
  assert.deepEqual(search("test composer"), [["loc:nes/credit-nes", ["Song 1", "Song 2"]]], "the whole album is his: the game, whole");
  assert.deepEqual(search("his own"), [["loc:snes/edited-snes", ["Song 1"]]], "his own text is searched, not the file's");
  assert.deepEqual(search("kondo"), [], "the file's name he replaced is not");
  // the Library's search rows: the song hits listed under the game, each with the composer that matched
  app.run(`S.player.search = "uematsu"; S.player.libGame = null; playerSheetOpen("library")`);
  const hits = JSON.parse(app.run(`(() => { ${walk} return JSON.stringify(find(document.getElementById("playerbody"), "pshit").map(r => [find(r, "pssongtitle")[0].textContent, find(r, "pssongsub")[0].textContent])); })()`));
  assert.deepEqual(hits, [["Song 3", "Nobuo Uematsu"], ["Song 4", "Noriko Matsueda & Nobuo Uematsu"]]);
  assert.equal(app.run(`(() => { let hit = null; const w = el => { if (!el || hit) return; if (el.id === "playersearch") hit = el; for (const c of el.children || []) w(c); }; w(document.getElementById("playerbody")); return hit && hit.placeholder; })()`), "Games, songs, composers");
});

// ---- story #24 follow-ups (#1099): Up next's heading, "Composer…", a whole-game search hit says why, starters ----
const byId = `const findId = (root, id) => { let hit = null; const w = el => { if (!el || hit) return; if (el.id === id) hit = el; for (const c of el.children || []) w(c); }; w(root); return hit; };`;
test("Up next: the heading names the game, the playing song's composer and its place; VoiceOver hears 'by'", async () => {
  const {makeFakeIdb} = await import("./harness.mjs");
  const app = await storedApp(makeFakeIdb());
  await app.run("impCreditsBackfill()");
  const line = path => {
    app.run(`(() => { const g = playerGames().find(g => g.id === "loc:snes/credit-snes"); const i = g.songs.findIndex(([, p]) => p === ${JSON.stringify(path)}); S.currentPath = ${JSON.stringify(path)}; S.albumRun = {album: "queue", list: g.songs, idx: i, passes: 1, gen: 0}; playerSheetOpen("queue"); })()`);
    return JSON.parse(app.run(`(() => { ${byId} const el = findId(document.getElementById("playerbody"), "playerqnow"); return JSON.stringify(el ? [el.textContent, el.getAttribute("aria-label")] : null); })()`));
  };
  const title = app.run(`playerGames().find(g => g.id === "loc:snes/credit-snes").title`);
  assert.deepEqual(line("albums/snes/credit-snes/three.mid"), [title + " · Nobuo Uematsu · 3 of 6", title + ", by Nobuo Uematsu, song 3 of 6"]);
  assert.deepEqual(line("albums/snes/credit-snes/five.mid"), [title + " · Not credited · 5 of 6", title + ", not credited, song 5 of 6"], "a song with no credit says so, as on the game page");
});
test("Composer…: his text for one song or a whole game wins, survives a reload, 'Use the file's' brings the file's back; the backfill and a re-import keep it", async () => {
  const {makeFakeIdb} = await import("./harness.mjs");
  const idb = makeFakeIdb();
  const app = await storedApp(idb);
  await app.run("impCreditsBackfill()");
  const id = "loc:snes/credit-snes", G = `playerGames().find(g => g.id === ${JSON.stringify(id)})`;
  const labels = items => JSON.parse(app.run(`JSON.stringify(${items}.filter(i => i.label).map(i => i.label))`));
  assert.ok(labels(`playerMenuItems(${G})`).includes("Composer…"), "the game's … list");
  assert.ok(labels(`playerTrackMenuItems(${G}, "albums/snes/credit-snes/three.mid")`).includes("Composer…"), "a song's press-and-hold list");
  // the game's sheet saved unchanged writes nothing: its songs keep their own names (review round 1)
  app.run(`(() => { ${byId} playerComposerOpen(${G}, null); findId(document.getElementById("playermenubody"), "playercomposersave").click(); })()`);
  assert.equal("composerUser" in stubAt(app, "snes/credit-snes/three"), false, "unchanged Save: nothing written");
  assert.match(app.run(`(() => { ${byId} playerComposerOpen(${G}, null); const t = findId(document.getElementById("playermenubody"), "playercomposerhint").textContent; playerMenuClose(); return t; })()`), /Save puts this name on all 6 songs/, "a mixed game warns first");
  // one song, through the sheet
  app.run(`playerComposerOpen(${G}, "albums/snes/credit-snes/five.mid")`);
  const sheet = () => JSON.parse(app.run(`(() => { ${byId} const b = document.getElementById("playermenubody"); const i = findId(b, "playercomposer"); return JSON.stringify({on: document.getElementById("playermenu").classList.contains("on"), value: i && i.value, hint: (findId(b, "playercomposerhint") || {}).textContent, file: !!findId(b, "playercomposerfile"), names: [...(findId(b, "playercomposernames") || {children: []}).children].map(o => o.value)}); })()`));
  let sh = sheet();
  assert.equal(sh.on, true);
  assert.equal(sh.value, "", "a song with no credit: an empty box");
  assert.match(sh.hint, /From the file: no one named/);
  assert.equal(sh.file, false, "nothing of his yet: no 'Use the file's'");
  assert.ok(sh.names.includes("Nobuo Uematsu") && sh.names.includes("Noriko Matsueda") && sh.names.includes("Yasunori Mitsuda"), "names already in the library are offered");
  app.run(`(() => { ${byId} const b = document.getElementById("playermenubody"); findId(b, "playercomposer").value = "  Noriko Matsueda "; findId(b, "playercomposersave").click(); })()`);
  assert.equal(app.run(`document.getElementById("playermenu").classList.contains("on")`), false, "Save closes the sheet");
  assert.equal(stubAt(app, "snes/credit-snes/five").composerUser, "Noriko Matsueda");
  assert.equal(stubAt(app, "snes/credit-snes/five").composer, undefined, "the file's field is untouched");
  assert.equal(app.run(`playerCreditEntry(${G}).songs["albums/snes/credit-snes/five.mid"]`), "Noriko Matsueda");
  // the backfill never touches it (raise nothing: the song is done) and a fresh app (reload) reads it from the stub
  await app.run("songLS.flush()"); // the edit is on disk before the reload (a busy machine read it too early)
  const stored = Object.fromEntries([...app.store.entries()]);
  const again = await createApp({edition: "player", storage: stored, idb}); // the same device: its song store and localStorage
  await again.run("kvOpen()");
  again.run("S.CATALOG = {}; idbNsfGet = async () => { throw new Error('the stubs answer'); }");
  assert.equal(again.run(`playerCreditEntry(playerGames().find(g => g.id === ${JSON.stringify(id)})).songs["albums/snes/credit-snes/five.mid"]`), "Noriko Matsueda", "after a reload");
  // the whole game
  app.run(`playerComposerOpen(${G}, null)`);
  sh = sheet();
  assert.equal(sh.value, "Yasunori Mitsuda, Nobuo Uematsu and Noriko Matsueda", "a game with no main composer (his edit made it 3 of 6): its line to start from");
  assert.equal(sh.file, true, "a song of it has his text: 'Use the file's' is offered");
  app.run(`(() => { ${byId} const b = document.getElementById("playermenubody"); findId(b, "playercomposer").value = "Sound Team"; findId(b, "playercomposersave").click(); })()`);
  assert.equal(await gamePage(app, id), "Music by Sound Team");
  assert.deepEqual(JSON.parse(app.run(`JSON.stringify(playerFilter(playerGames(), "sound team").map(g => g.id))`)), [id], "search finds his text");
  app.run(`(() => { ${byId} playerComposerOpen(${G}, null); findId(document.getElementById("playermenubody"), "playercomposerfile").click(); })()`);
  assert.equal("composerUser" in stubAt(app, "snes/credit-snes/one"), false, "Use the file's drops his text");
  assert.equal(await gamePage(app, id), "Music by Yasunori Mitsuda and others, named under their songs", "the files' credits are back");
  // "" = he says no one
  assert.equal(app.run(`playerComposerSet(${G}, "albums/snes/credit-snes/three.mid", "")`), 1);
  assert.equal(app.run(`playerCreditEntry(${G}).songs["albums/snes/credit-snes/three.mid"]`), "");
  assert.equal(app.run(`playerCreditEntry(${G}).file["albums/snes/credit-snes/three.mid"]`), "Nobuo Uematsu");
  // a re-import's write keeps it: draftWrite's stub carries composerUser (capture.js impWrite) — checked on the helper it uses
  assert.equal(app.run(`draftComposerUserOf("albums/snes/credit-snes/three.mid")`), "");
  assert.equal(app.run(`draftComposerUserOf("albums/snes/credit-snes/one.mid")`), null);
});
test("search: a game found whole by its composer says so on its row; a song found by its composer is read 'by <name>'", async () => {
  const {makeFakeIdb} = await import("./harness.mjs");
  const app = await storedApp(makeFakeIdb());
  await app.run("impCreditsBackfill()");
  app.run(`S.player.search = "test composer"; S.player.libGame = null; playerSheetOpen("library")`);
  const why = JSON.parse(app.run(`(() => { ${walk} return JSON.stringify(find(document.getElementById("playerbody"), "psrowwhy").map(e => e.textContent)); })()`));
  assert.deepEqual(why, ["Music by Test Composer"]);
  app.run(`S.player.search = "uematsu"; playerSheetRender()`);
  const hits = JSON.parse(app.run(`(() => { ${walk} return JSON.stringify(find(document.getElementById("playerbody"), "pshit").map(r => r.getAttribute("aria-label"))); })()`));
  assert.deepEqual(hits, ["Song 3, by Nobuo Uematsu", "Song 4, by Noriko Matsueda & Nobuo Uematsu"]);
  app.run(`S.player.search = "song 3"; playerSheetRender()`);
  assert.deepEqual(JSON.parse(app.run(`(() => { ${walk} return JSON.stringify(find(document.getElementById("playerbody"), "psrowwhy").length); })()`)), 0, "a title hit needs no reason line");
});
test("starters: each song names its own composer; the titles no longer carry the name", async () => {
  const meta = JSON.parse((await import("node:fs")).readFileSync(new URL("../albums/starters/album.json", import.meta.url), "utf8"));
  for (const [slug, title] of Object.entries(meta.songs)) {
    assert.ok(meta.composers[slug], slug + " has a composer");
    const last = meta.composers[slug].split(" ").pop();
    assert.ok(!title.includes(last), title + " does not say " + last + " twice");
  }
  const app = await createApp({edition: "player"});
  app.run(`albumMetaCache["albums/starters"] = ${JSON.stringify(meta)}`);
  const g = `playerGames().find(g => g.dir === "starters")`;
  if (app.run(`!!${g}`)) {
    const e = JSON.parse(app.run(`JSON.stringify(playerCreditEntry(${g}))`));
    assert.equal(e.text, "Ludwig van Beethoven, Erik Satie and Johann Sebastian Bach");
    assert.equal(Object.keys(JSON.parse(app.run(`JSON.stringify(playerSongCreditLines(${g}, playerCreditEntry(${g})))`))).length, 4, "two of four is not more than half: every row names its composer");
  }
});
