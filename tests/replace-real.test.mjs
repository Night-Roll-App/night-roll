// tests/replace-real.test.mjs — replace on a changed zip over songs a REAL capture wrote (Fable re-review F2,
// app-player docs/plans/2026-12-02-easy-legal-import-rereview.md). Its own file: real captures on real timers take
// longer than the player suite's other tests together. The music is the free Spring OST and Cave (CC0,
// tests/fixtures/free/LICENSES.md).
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import { createApp } from "./harness.mjs";

const root = path.dirname(new URL("./", import.meta.url).pathname.replace(/\/$/, ""));
const FREE = path.join(root, "tests/fixtures/free");
const j = x => JSON.parse(JSON.stringify(x));
const storedZip = entries => { // [[path, bytes]] -> a zip of stored (method 0) entries: the vm has no DecompressionStream
  const enc = new TextEncoder(), parts = [], cd = [];
  const u16 = n => [n & 255, n >> 8], u32 = n => [n & 255, (n >> 8) & 255, (n >> 16) & 255, (n >>> 24) & 255];
  let off = 0;
  for (const [name, data] of entries) {
    const nb = enc.encode(name);
    const local = new Uint8Array([0x50, 0x4b, 3, 4, 20, 0, 0, 0, 0, 0, 0, 0, 0, 0, ...u32(0), ...u32(data.length), ...u32(data.length), ...u16(nb.length), 0, 0, ...nb, ...data]);
    cd.push(new Uint8Array([0x50, 0x4b, 1, 2, 20, 0, 20, 0, 0, 0, 0, 0, 0, 0, 0, 0, ...u32(0), ...u32(data.length), ...u32(data.length), ...u16(nb.length), 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, ...u32(off), ...nb]));
    parts.push(local); off += local.length;
  }
  const cdBytes = Buffer.concat(cd.map(c => Buffer.from(c)));
  const eocd = new Uint8Array([0x50, 0x4b, 5, 6, 0, 0, 0, 0, ...u16(entries.length), ...u16(entries.length), ...u32(cdBytes.length), ...u32(off), 0, 0]);
  return new Uint8Array(Buffer.concat([...parts.map(p => Buffer.from(p)), cdBytes, Buffer.from(eocd)]));
};

test("replace end to end on real captures (re-review F2): the free Spring OST captured from its zip, then a changed zip with new song names — every old song moves aside (looping ones too: a capture's own loop note is not an annotation), the other album is untouched, Undo brings the old songs back with their notes", {timeout: 600000}, async () => {
  const mods = await Promise.all(["nsf/nsf", "nsf/notes", "nsf/midi-write", "nsf/apu-render"].map(f => import(new URL("../tools/" + f + ".mjs", import.meta.url).href)));
  const app = await createApp({edition: "player"});
  const C = app.context;
  C.setTimeout = setTimeout; C.clearTimeout = clearTimeout; C.setInterval = setInterval; C.clearInterval = clearInterval; // a real capture yields on real timers
  C.__M = Object.assign({}, ...mods);
  app.run("chipModules.cache = {nsf: __M}; window.__NR_REPLACE_ON = true");
  const spring = new Uint8Array(readFileSync(path.join(FREE, "nsf", "another new soundtrack.nsf")));
  const cave = new Uint8Array(readFileSync(path.join(FREE, "nsf", "Cave.nsf")));
  const names = ["Dawn", "Meadow", "Rain", "River", "Festival", "Dusk", "Night"];
  // both versions name their songs with a playlist whose lengths are short (each capture sized to them, no 300 s
  // no-loop retry — the suite stays well inside the runner's 300 s), long enough to hold a loop now that the stated
  // length is also the ceiling (capture.js statedSecs, #1923); v1's names are placeholders, v2 corrects them
  const playlist = list => new TextEncoder().encode(list.map((t, i) => `another new soundtrack.nsf::NSF,${i + 1},Spring - Aeitia - ${t},0:40,,`).join("\n") + "\n");
  const m3u = playlist(names), m3u1 = playlist(names.map((t, i) => "Track " + (i + 1)));
  const zipFile = (name, entries) => Object.assign(new Blob([storedZip(entries)]), {name});
  const importZip = async f => {
    app.el("impsecs").value = "12";
    C.__f = [f];
    app.run("S.impQueue = null; __over = false; openPickedFileList(__f).then(() => { __over = true; }, e => { __over = String(e && e.stack || e); })");
    const t0 = Date.now();
    while (!(app.run("__over") && (!S_q() || app.run("S.impQueue.done")))) {
      assert.ok(Date.now() - t0 < 240000, "the import finished: " + app.el("impptitle").textContent);
      if ((Date.now() - t0) % 10000 < 50) console.log("# " + f.name + ": " + app.el("impptitle").textContent);
      await new Promise(r => setTimeout(r, 50));
    }
    const over = app.run("__over"); if (over !== true) throw new Error(over);
  };
  const S_q = () => app.run("!!S.impQueue");
  const lib = () => j(app.run("playerGames().filter(g => g.local).map(g => [g.folder, g.songs.map(s => s[1])])"));
  await importZip(zipFile("cave.zip", [["Cave/Cave.nsf", cave]]));
  await importZip(zipFile("spring.zip", [["Spring/another new soundtrack.nsf", spring], ["Spring/spring.m3u", m3u1]]));
  const before = lib();
  const caveKeys = before.find(([f]) => /cave/i.test(f))[1], oldKeys = before.find(([f]) => !/cave/i.test(f))[1];
  assert.ok(oldKeys.length >= 5, "Spring OST came in: " + JSON.stringify(before));
  const looping = oldKeys.filter(k => /"loop: /.test(app.run(`songLS.getItem(${JSON.stringify("ff1roll-notes-" + k)})`) || ""));
  assert.ok(looping.length, "some captured songs carry the capture's own loop note");
  assert.equal(app.run(`${JSON.stringify(oldKeys)}.some(impHasAnnotations)`), false, "a capture's own notes are not his annotations");
  // third pass: an old song he played is replaced all the same; a song of the other album is open when the new zip
  // comes in, and its notes are compared after
  const opened = () => j(app.run("S.song.tracks.map(t => t.notes)"));
  await app.run(`openDraft(${JSON.stringify(oldKeys[0])})`);
  await app.run(`song.notesReady`);
  assert.equal(app.run(`songLS.getItem(${JSON.stringify("ff1roll-ts-" + oldKeys[0])})`), null, "opening a song with no timesig: note stashes no meter (2026-12-03)");
  // a device from before 2026-12-03 stashed the ruler's 4/4 for every song opened: still not his annotation
  app.run(`songLS.setItem(${JSON.stringify("ff1roll-ts-" + oldKeys[0])}, "4/4")`);
  await app.run(`openDraft(${JSON.stringify(caveKeys[0])})`);
  assert.equal(app.run("S.songKey"), caveKeys[0]);
  const caveNotes = opened();
  assert.ok(caveNotes.some(n => n.length), "the Cave song has notes to compare");
  const store = () => JSON.parse(app.run("JSON.stringify(Object.fromEntries(songLS.keys().map(k => [k, songLS.getItem(k)])))"));
  const pre = store(); // after the opens: opening a song may rewrite its own stub (legacy chop repair's whole: 1)
  const caveStubs = caveKeys.map(k => pre["ff1roll-draft-" + k]);
  // the same game, rebuilt: a playlist names its songs (each song's key is its title, so every key is new)
  await importZip(zipFile("spring.zip", [["Spring/another new soundtrack.nsf", spring], ["Spring/spring.m3u", m3u]]));
  const a = j(app.run("S.impQueue.albums.map(a => ({st: a.st, replaced: a.replaced, bad: a.bad}))"));
  assert.deepEqual(a.map(x => [x.st, !!x.replaced]), [["done", true]], JSON.stringify(a));
  const after = lib(), have = new Set(after.flatMap(([, ks]) => ks));
  assert.deepEqual(oldKeys.filter(k => have.has(k)), [], "every old song moved aside, looping ones too");
  const newKeys = after.find(([f]) => !/cave/i.test(f))[1];
  assert.deepEqual(newKeys.map(k => j(app.run(`JSON.parse(songLS.getItem(${JSON.stringify("ff1roll-draft-" + k)})).title`))).slice(0, 3), names.slice(0, 3), "the new names");
  assert.deepEqual(caveKeys.map(k => app.run(`songLS.getItem(${JSON.stringify("ff1roll-draft-" + k)})`)), caveStubs, "the other album untouched");
  assert.equal(app.run("S.impQueue.trash.length"), 1);
  // nothing else in storage changed: only the old stubs, the new songs' records, the trash record, Recent, the last
  // song, the remembered zips (and a plan an import keeps while it runs)
  const post = store(), newSet = new Set(newKeys), oldSet = new Set(oldKeys);
  const keyOf = k => k.replace(/^ff1roll-[a-z]+-/, "");
  const allowed = k => (k.startsWith("ff1roll-draft-") && oldSet.has(keyOf(k))) || (k.startsWith("ff1roll-") && newSet.has(keyOf(k)))
    || k.startsWith("nr-imp-trash-") || ["ff1roll-recent", "ff1roll-lastsong", "nr-imported-zips", "nr-imp-plans"].includes(k);
  // only the song stores and replace's own records are compared: device-local UI and use counters (a view's scroll,
  // the job list, nr.usage) change on any run and are not his songs
  const songStore = k => /^ff1roll-(draft|notes|ts|edits)-/.test(k) || k.startsWith("nr-imp-") || ["ff1roll-recent", "ff1roll-lastsong", "nr-imported-zips"].includes(k);
  const changed = [...new Set([...Object.keys(pre), ...Object.keys(post)])].filter(songStore).filter(k => pre[k] !== post[k]);
  assert.deepEqual(changed.filter(k => !allowed(k)), [], "no other key changed");
  assert.ok(changed.some(k => k.startsWith("nr-imp-trash-")) && oldKeys.every(k => changed.includes("ff1roll-draft-" + k)), "the move is in that list: " + JSON.stringify(changed));
  assert.equal(post["ff1roll-ts-" + oldKeys[0]], "4/4", "the played song's meter stash stays for Undo (the purge takes it)");
  assert.equal(app.run("S.songKey"), caveKeys[0], "the open song of the other album stays open");
  await app.run(`openDraft(${JSON.stringify(caveKeys[0])})`);
  assert.deepEqual(opened(), caveNotes, "the other album's song opens with the same notes");
  // Undo: the old songs come back, their notes with them (in IndexedDB, or in the stub)
  app.run("impPlayerPaint()");
  app.el("imppundo").click();
  const back = new Set(lib().flatMap(([, ks]) => ks));
  assert.deepEqual(oldKeys.filter(k => !back.has(k)), [], "all back");
  for (const k of oldKeys) {
    const d = j(app.run(`JSON.parse(songLS.getItem(${JSON.stringify("ff1roll-draft-" + k)}))`));
    const notes = d.tracksRef ? await app.run(`idbDraftHas(${JSON.stringify(k)})`) : (d.tracks || []).some(t => t.notes.length);
    assert.ok(notes, k + ": its notes are there to play");
  }
  assert.equal(app.run(`JSON.parse(songLS.getItem("ff1roll-notes-" + ${JSON.stringify(looping[0])}))[0].text.startsWith("loop: ")`), true, "the loop note stayed for Undo");
});
