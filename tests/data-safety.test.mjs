// tests/data-safety.test.mjs — docs/plans/2026-12-01-data-safety.md.
// Scratch songs only (built in-test, keys under albums/t/ or the untitled
// composition key); never his music.
//
// REPRODUCTIONS (marked `todo`): each one fails at the pre-fix code and is
// reported as a TODO, not a failure, so the suite stays green until its fix
// lands. The fix's commit removes the `todo` option: from then on the test
// must pass. A todo that starts passing early is a signal, not an error.
import test from "node:test";
import assert from "node:assert/strict";
import { createApp } from "./harness.mjs";
import { readFileSync, writeFileSync } from "node:fs";
import { UPDATING, updateHint } from "./snapshot.mjs";

const viewOf = `song.tracks.map(tr => tr.notes.filter(n => !n.gone).map(n => [n.t, n.d, n.p, n.v]).sort((a, b) => a[0] - b[0] || a[2] - b[2]))`;

// 8 bars of 4/4, one note per bar on triangle (bar b → pitch 40 + b)
async function chopApp() {
  const app = await createApp();
  const run = c => app.run(c), val = c => JSON.parse(app.run(`JSON.stringify(${c})`));
  run(`createComposition(100, 4, 4); selTrack = 2;
       noteClipboard = [0, 1, 2, 3, 4, 5, 6, 7].map(b => ({ti: 2, dt: b * 1920, d: 480, p: 41 + b, v: 80}));
       pasteClipboard(0);`);
  return {app, run, val};
}
// reopen the stored draft the way loadSongInner does (no repo file: fetch fails, local notes merge)
async function reopen(app) {
  await app.run(`(async () => { const k = songKey; const d = await draftRead(k); openDraftDoc(d, k); await song.notesReady; })()`);
}

test("bug 2 (plan §2 test 3): a chopped composition's view survives reopen, edit, reopen", async () => {
  const {app, run, val} = await chopApp();
  // chop start at bar 3, end at bar 7 — his own unpublished directives (the local store)
  run(`rollnotes.push(resolveNote({b1: 3, q1: 1, b2: null, q2: null, text: "chop: start", added: true}));
       rollnotes.push(resolveNote({b1: 7, q1: 1, b2: null, q2: null, text: "chop: end", added: true}));
       finalizeNotes(); saveLocalNotes();`);
  assert.equal(val(`chopS`), 2 * 1920, "setup: the view starts at raw bar 3");
  run(`song.tracks[2].notes.find(n => n.p === 44).v = 99; saveDraft();`); // an edit: any edit writes the draft
  const first = val(viewOf);
  assert.deepEqual(first[2].map(n => n[2]), [43, 44, 45, 46], "setup: bars 3 through 6 in view");
  await reopen(app);
  assert.deepEqual(val(viewOf), first, "after one reopen the view is what he saw");
  run(`song.tracks[2].notes.find(n => n.p === 45).v = 77; saveDraft();`);
  const second = val(viewOf);
  await reopen(app);
  assert.deepEqual(val(viewOf), second, "reopen, edit, reopen: still what he saw (the loss compounds per reopen)");
  // and the music outside the chop is still in the draft
  run(`rollnotes = rollnotes.filter(n => !/^chop:/.test(n.text)); finalizeNotes();`);
  assert.deepEqual(val(`song.tracks[2].notes.filter(n => !n.gone).map(n => n.p).sort()`), [41, 42, 43, 44, 45, 46, 47, 48], "chop removed: all eight bars are back");
});

// one v2 published song + a stale draft of it on this device
const KEY = "albums/t/ds-newer.mid";
async function newerSaveApp({dirty, savedStamp = 1000000000000, pubSig = null, keep = false, draftPs = [60], header = {}, v1 = false, midHeaders = null, realConfirm = false} = {}) {
  const app = await createApp();
  const run = c => app.run(c), val = c => JSON.parse(app.run(`JSON.stringify(${c})`));
  // the published copy (another device): two notes, stamp S2
  run(`globalThis.__pubMid = writeMidi({ppq: 480, timesig: [4, 4], tempos: [{tick: 0, usq: 500000}],
         tracks: [{name: "lead", notes: [{t: 0, d: 480, p: 60, v: 80}, {t: 480, d: 480, p: 64, v: 80}]}]});
       globalThis.__pubNotes = JSON.stringify({format: "night-roll-annotations", version: ${v1 ? 1 : 2}, ${v1 ? '"saved"' : '"stamp"'}: 2000000000000, ...${JSON.stringify(header)},
         notes: [{b1: 1, q1: 1, b2: null, q2: null, text: "section: A"}]});
       globalThis.__asked = []; globalThis.__info = []; setInfo = (s) => { __info.push(String(s)); };
       ${realConfirm ? "" : `appConfirm = async (title, body, ok, cancel) => { __asked.push(title + " | " + body + " | " + ok + " | " + cancel); return ${keep}; }; /* true = the gold Keep */`}
       fetch = async (url) => {
         const u = String(url);
         if (/\\.rollnotes\\.json/.test(u)) return {ok: true, status: 200, text: async () => __pubNotes};
         if (/\\.mid(\\?|$)/.test(u)) { const b = __pubMid; const ab = b.buffer ? b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength) : b; return {ok: true, status: 200, ${midHeaders ? `headers: {get: n => (${JSON.stringify(midHeaders)})[n] || null}, ` : ""}arrayBuffer: async () => ab}; }
         return {ok: false, status: 404, text: async () => ""};
       };
       localStorage.setItem("ff1roll-draft-${KEY}", JSON.stringify({savedStamp: ${savedStamp}, dirty: ${dirty}, ${pubSig ? `pubSig: ${JSON.stringify(pubSig)}, ` : ""}whole: 1, ppq: 480, timesig: [4, 4],
         tempos: [{tick: 0, usq: 500000}], tracks: [{name: "lead", notes: ${JSON.stringify(draftPs.map((p, i) => ({t: i * 480, d: 480, p, v: 80})))}}]}));
       localStorage.setItem("ff1roll-notes-${KEY}", JSON.stringify([{b1: 2, q1: 1, b2: null, q2: null, text: "his unpublished note"}]));`);
  return {app, run, val};
}

test("bug 1: a dirty draft older than a v2 publish asks NEWER SAVE instead of opening silently", async () => {
  const {app, run, val} = await newerSaveApp({dirty: true});
  await app.run(`loadSongInner("${KEY}")`);
  assert.equal(val(`__asked.length`), 1, "the newer-save sheet is shown once");
  assert.match(val(`__asked[0]`), /NEWER SAVE/);
});

test("bug 1: a clean draft older than a v2 publish with different music opens the newer music and keeps his unpublished annotations", async () => {
  const {app, run, val} = await newerSaveApp({dirty: false, pubSig: "published-as-is"});
  const notesBefore = app.store.get(`ff1roll-notes-${KEY}`);
  await app.run(`loadSongInner("${KEY}")`);
  await app.run(`song.notesReady`);
  assert.equal(val(`__asked.length`), 0, "a clean draft never asks");
  assert.deepEqual(val(`song.tracks[0].notes.map(n => n.p)`), [60, 64], "the newer publish's music is what opens");
  assert.equal(app.store.get(`ff1roll-notes-${KEY}`), notesBefore, "his unpublished annotations are untouched");
});

// ---- Step A: the read-only audit (plan test 12; review M4, B1, B3, H1, M8)
const notesOf = ps => ps.map(([t, p]) => ({t, d: 480, p, v: 80}));
async function auditApp() {
  const app = await createApp();
  const run = c => app.run(c), val = c => JSON.parse(app.run(`JSON.stringify(${c})`));
  // the "repo": per-key published .mid + rollnotes; a key missing here answers 404
  run(`globalThis.__repo = {};
       globalThis.__pub = (key, notes, stamp, list) => { __repo[key] = {mid: writeMidi({ppq: 480, timesig: [4, 4], tempos: [{tick: 0, usq: 500000}], tracks: [{name: "lead", notes}]}),
         notes: stamp === null ? null : JSON.stringify({format: "night-roll-annotations", version: 2, stamp, notes: list || []})}; };
       fetch = async (url) => {
         const u = decodeURIComponent(String(url)).replace(/\\?t=\\d+$/, "");
         for (const [key, e] of Object.entries(__repo)) {
           const base = key.replace(/\\.mid$/, "");
           if (u.endsWith(base + ".rollnotes.json") && e.notes !== null) return {ok: true, status: 200, text: async () => e.notes};
           if (u.endsWith(key)) { const b = e.mid; const ab = b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength); return {ok: true, status: 200, arrayBuffer: async () => ab}; }
         }
         return {ok: false, status: 404, text: async () => "", arrayBuffer: async () => new ArrayBuffer(0)};
       };
       globalThis.__draft = (key, o) => localStorage.setItem("ff1roll-draft-" + key, JSON.stringify({ppq: 480, timesig: [4, 4], tempos: [{tick: 0, usq: 500000}], ...o}));`);
  return {app, run, val};
}
const T = (...ps) => JSON.stringify([{name: "lead", notes: notesOf(ps)}]);

test("newerSaveAudit: reports what Step B would do per draft, and writes nothing (full localStorage snapshot)", async () => {
  const {app, run, val} = await auditApp();
  const S1 = 1000000000000, S2 = 2000000000000;
  run(`
    __pub("albums/t/ds-same.mid", ${JSON.stringify(notesOf([[0, 60]]))}, ${S2});
    __draft("albums/t/ds-same.mid", {savedStamp: ${S1}, dirty: true, tracks: ${T([0, 60])}});
    __pub("albums/t/ds-dirty.mid", ${JSON.stringify(notesOf([[0, 60], [480, 64]]))}, ${S2});
    __draft("albums/t/ds-dirty.mid", {savedStamp: ${S1}, dirty: true, tracks: ${T([0, 60])}});
    __pub("albums/t/ds-zero.mid", ${JSON.stringify(notesOf([[0, 60], [480, 64]]))}, ${S2});
    __draft("albums/t/ds-zero.mid", {savedStamp: 0, dirty: true, tracks: ${T([0, 62])}});
    __pub("albums/t/ds-clean.mid", ${JSON.stringify(notesOf([[0, 60], [480, 64]]))}, ${S2});
    __draft("albums/t/ds-clean.mid", {savedStamp: ${S1}, dirty: false, tracks: ${T([0, 60])}});
    __pub("albums/t/ds-current.mid", ${JSON.stringify(notesOf([[0, 60]]))}, ${S2});
    __draft("albums/t/ds-current.mid", {savedStamp: ${S2}, dirty: true, tracks: ${T([0, 67])}});
    __draft("albums/t/ds-unpublished.mid", {savedStamp: 0, dirty: true, tracks: ${T([0, 60])}});
    localStorage.setItem("ff1roll-notes-albums/t/ds-dirty.mid", JSON.stringify([{b1: 2, q1: 1, text: "his note"}]));`);
  const before = JSON.stringify([...app.store.entries()].sort());
  const rows = await app.run(`newerSaveAudit().then(r => JSON.stringify(r))`).then(JSON.parse);
  assert.equal(JSON.stringify([...app.store.entries()].sort()), before, "localStorage is byte-identical after the audit");
  const by = Object.fromEntries(rows.map(r => [r.key, r]));
  assert.equal(by["albums/t/ds-same.mid"].music, "same");
  assert.equal(by["albums/t/ds-same.mid"].stepB, "adopts the stamp, no question");
  assert.equal(by["albums/t/ds-same.mid"].repoStamp, S2, "a v2 file's stamp is read (the bug-1 reader read `saved`, 0)");
  assert.match(by["albums/t/ds-dirty.mid"].music, /^differs \+0 −1/);
  assert.equal(by["albums/t/ds-dirty.mid"].stepB, "ASKS once (this copy is older)");
  assert.equal(by["albums/t/ds-zero.mid"].stepB, "ASKS once (unknown which is newer)", "review H1: a 0-stamp draft is told apart");
  assert.equal(by["albums/t/ds-clean.mid"].stepB, "opens the newer save; this copy set aside");
  assert.equal(by["albums/t/ds-current.mid"].stepB, "nothing (draft is as new as the publish)");
  assert.equal(by["albums/t/ds-unpublished.mid"].music, "no published copy");
  assert.equal(by["albums/t/ds-unpublished.mid"].stepB, "nothing (no published stamp)");
  const text = val(`auditText(${JSON.stringify(rows)})`);
  assert.match(text.split("\n")[0], /^saved copies on this device: 6 drafts; 2 would ask; 0 chopped view\(s\)$/);
});

test("newerSaveAudit: a chopped draft's evidence (review B3) — whole, view, or unknown — never guessed from a missing marker", async () => {
  const {app, run} = await auditApp();
  const bar = 1920, chop = [{b1: 3, q1: 1, b2: null, q2: null, text: "chop: start"}, {b1: 7, q1: 1, b2: null, q2: null, text: "chop: end"}];
  const chopV2 = [{at: [3, 1], text: "chop: start"}, {at: [7, 1], text: "chop: end"}]; // the v2 file shape
  const eight = [0, 1, 2, 3, 4, 5, 6, 7].map(b => [b * bar, 41 + b]);
  const view = [2, 3, 4, 5].map(b => [(b - 2) * bar, 41 + b]);
  run(`
    __pub("albums/t/ds-view.mid", ${JSON.stringify(notesOf(eight))}, 5, ${JSON.stringify(chopV2)});
    __draft("albums/t/ds-view.mid", {savedStamp: 5, dirty: true, tracks: ${T(...view)}});
    __pub("albums/t/ds-whole.mid", ${JSON.stringify(notesOf(eight))}, 5, ${JSON.stringify(chopV2)});
    __draft("albums/t/ds-whole.mid", {savedStamp: 5, dirty: false, tracks: ${T(...eight)}});
    __pub("albums/t/ds-local.mid", ${JSON.stringify(notesOf([[0, 30]]))}, 5, []);
    __draft("albums/t/ds-local.mid", {savedStamp: 5, dirty: true, tracks: ${T(...view)}});
    localStorage.setItem("ff1roll-notes-albums/t/ds-local.mid", JSON.stringify(${JSON.stringify(chop)}));
    __draft("albums/t/ds-past.mid", {savedStamp: 0, dirty: true, tracks: ${T([0, 41], [5 * bar, 46])}});
    localStorage.setItem("ff1roll-notes-albums/t/ds-past.mid", JSON.stringify(${JSON.stringify(chop)}));
    __pub("albums/t/ds-tomb.mid", ${JSON.stringify(notesOf(eight))}, 5, ${JSON.stringify(chopV2)});
    __draft("albums/t/ds-tomb.mid", {savedStamp: 5, dirty: true, tracks: ${T(...view)}});
    localStorage.setItem("ff1roll-tombs-albums/t/ds-tomb.mid", JSON.stringify(parseRollnotes(__repo["albums/t/ds-tomb.mid"].notes).map(n => noteIdentity(n))));`);
  const before = JSON.stringify([...app.store.entries()].sort());
  const rows = await app.run(`newerSaveAudit().then(r => JSON.stringify(r))`).then(JSON.parse);
  assert.equal(JSON.stringify([...app.store.entries()].sort()), before, "writes nothing");
  const by = Object.fromEntries(rows.map(r => [r.key, r]));
  assert.equal(by["albums/t/ds-view.mid"].chop, "start 3840, end 11520 (ticks, 4/4)");
  assert.equal(by["albums/t/ds-view.mid"].chopEvidence, "VIEW (equals the published copy's carve)");
  assert.match(by["albums/t/ds-whole.mid"].chopEvidence, /^whole /, "a chop added and never edited since: the draft is whole");
  assert.match(by["albums/t/ds-local.mid"].chopEvidence, /^unknown/, "his local chop, matching nothing published: no guess");
  assert.equal(by["albums/t/ds-past.mid"].chopEvidence, "whole (a note past the chop's length)");
  assert.equal(by["albums/t/ds-tomb.mid"].chop, "none", "a tombstoned (deleted) chop is no chop");
});

// ---- C2 with B6 (plan §3): a meter / chop / pickup re-expression of SYNCED
// annotations lives in memory only; the reload reads the published file in its
// OLD frame. The merge must re-express it, and tombstones must name the note
// as the FILE has it. One scratch song (8 bars of 4/4 at ppq 480), its
// published list served by a stubbed fetch; every edit goes through the note
// editor itself (two taps where it warns).
const C2KEY = "albums/t/ds-c2.mid";
const CHORDS = [{at: [2, 1], to: [2, 4], type: "chord", chord: "C"}, {at: [4, 3], to: [5, 2], type: "chord", chord: "G"}, {at: [6, 1], text: "a synced note"}];
async function c2App(list) {
  const app = await createApp();
  const run = c => app.run(c), val = c => JSON.parse(app.run(`JSON.stringify(${c})`));
  run(`globalThis.__pubMid = writeMidi({ppq: 480, timesig: [4, 4], tempos: [{tick: 0, usq: 500000}],
         tracks: [{name: "lead", notes: Array.from({length: 16}, (_, i) => ({t: i * 960, d: 480, p: 60 + i % 7, v: 80}))}]});
       globalThis.__pubNotes = ${JSON.stringify(JSON.stringify({format: "night-roll-annotations", version: 4, stamp: 5, notes: list}))};
       appConfirm = async () => false; if (!document.querySelectorAll) document.querySelectorAll = () => []; // the chord editor refreshes its chips through it (the stub DOM has none)
       fetch = async (url) => {
         const u = decodeURIComponent(String(url));
         if (u.includes("ds-c2.rollnotes.json")) return {ok: true, status: 200, text: async () => __pubNotes};
         if (/ds-c2\\.mid(\\?|$)/.test(u)) { const b = __pubMid; const ab = b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength); return {ok: true, status: 200, arrayBuffer: async () => ab}; }
         return {ok: false, status: 404, text: async () => "", arrayBuffer: async () => new ArrayBuffer(0)};
       };`);
  await c2Reload(app);
  return {app, run, val};
}
async function c2Reload(app) { await app.run(`loadSongInner("${C2KEY}")`); await app.run(`song.notesReady`); }
// the layer as the file would write it (anchors, ends, text), order-free, plus the frame it is read in
const c2Layer = `({list: rollnotes.map(n => JSON.stringify(noteToJSON(n))).sort(), ts: effTs(), pickup: declaredPickup, chopS})`;
const c2NotOpen = `annotationsFor("${C2KEY}").then(ns => JSON.stringify(ns.map(n => JSON.stringify(noteToJSON(n))).sort()))`;
const tap = id => `document.getElementById("${id}").click(); if (S.rebarArmed) document.getElementById("${id}").click();`;
const reBar = (num, den) => `openEditor(null, "timesig"); document.getElementById("ntsnum").value = "${num}"; document.getElementById("ntsden").value = "${den}"; ${tap("nsave")}`;
const chopAt = bar => `openEditor(null, "chop"); document.getElementById("nchopmode").value = "start"; document.getElementById("nb1").value = "${bar}"; setBeatPair("nq1", "ns1", 1); ${tap("nsave")}`;
const del = pred => `openEditor(rollnotes.find(${pred})); ${tap("ndelete")}`;
// another song opens (a different ppq too): the C2 song is now NOT open, read through annotationsFor as Publish all reads it
async function openOther(app) { app.run(`setSong({ppq: 96, timesig: [4, 4], tempos: [{tick: 0, usq: 500000}], tracks: [{name: "x", notes: []}]}, "albums/t/ds-other.mid")`); await app.run(`song.notesReady`); }

test("C2 test 1: a re-bar of synced chords survives a reload from the OLD file — anchors equal, one meter", async () => {
  const {app, run, val} = await c2App(CHORDS);
  run(reBar(3, 4));
  const mem = val(c2Layer);
  assert.deepEqual(mem.ts, [3, 4], "setup: re-barred");
  assert.ok(mem.list.some(j => j.includes('"chord":"G"') && j.includes('"at":[5,3]')), "setup: G (4/4 bar 4 beat 3 = tick 6720) is 3/4 bar 5 beat 3");
  await c2Reload(app);
  assert.deepEqual(val(c2Layer), mem, "reloaded list equals the pre-reload list");
  assert.equal(val(`rollnotes.filter(n => n.tsdir).length`), 1, "one meter");
});

test("C2 test 2: a start chop added on a synced list survives a reload", async () => {
  const {app, run, val} = await c2App(CHORDS);
  run(chopAt(2));
  const mem = val(c2Layer);
  assert.equal(mem.chopS, 1920, "setup: chopped at bar 2");
  await c2Reload(app);
  assert.deepEqual(val(c2Layer), mem);
});

test("C2 test 3: a PUBLISHED start chop deleted (tombstoned) survives a reload", async () => {
  const {app, run, val} = await c2App([...CHORDS, {at: [3, 1], text: "chop: start"}]);
  assert.equal(val(`chopS`), 3840, "setup: the published chop is on");
  run(del(`n => n.chopdir === "start"`));
  const mem = val(c2Layer);
  assert.equal(mem.chopS, 0, "setup: chop removed");
  await c2Reload(app);
  assert.deepEqual(val(c2Layer), mem);
});

test("C2 test 4: pickup + meter + chop combined (the chop eats the synced pickup), reload → equal", async () => {
  const {app, run, val} = await c2App([{at: [1, 1], type: "pickup", pickup: 1}, ...CHORDS]);
  assert.equal(val(`declaredPickup`), 1, "setup: a synced one-beat pickup");
  run(reBar(2, 4));
  run(chopAt(3));
  const mem = val(c2Layer);
  assert.deepEqual([mem.ts, mem.pickup], [[2, 4], null], "setup: 2/4, the chop ate the pickup");
  await c2Reload(app);
  assert.deepEqual(val(c2Layer), mem);
});

test("C2 test 4b: the same frame changes in the other order (chop that keeps the pickup, then the meter), reload → equal", async () => {
  const {app, run, val} = await c2App([{at: [1, 1], type: "pickup", pickup: 2}, ...CHORDS]);
  run(`openEditor(null, "chop"); document.getElementById("nchopmode").value = "start"; document.getElementById("nb1").value = "0"; setBeatPair("nq1", "ns1", 4); ${tap("nsave")}`);
  run(reBar(6, 8));
  const mem = val(c2Layer);
  assert.deepEqual([mem.ts, mem.pickup, mem.chopS], [[6, 8], 2, 480], "setup: one beat chopped, the pickup now one quarter = two eighths");
  await c2Reload(app);
  assert.deepEqual(val(c2Layer), mem);
});

test("C2 test 5 (M10): Publish builds the re-expressed list with NO reload; publish, reload with the new file → identical", async () => {
  const {app, run, val} = await c2App(CHORDS);
  run(reBar(3, 4));
  run(chopAt(2));
  const mem = val(c2Layer);
  assert.deepEqual(JSON.parse(await app.run(c2NotOpen)), mem.list, "annotationsFor (what publishSong writes) equals memory, no reload in between");
  await app.run(`annotationsFor("${C2KEY}").then(ns => { const c = serializeNotesList(ns, 3, "ds-c2", 6, null); __pubNotes = c; markPublished("${C2KEY}", 6, c); })`);
  await c2Reload(app);
  assert.deepEqual(val(c2Layer), mem, "published, reloaded: identical");
});

test("C2 test 6 (B6): a second meter added while a published one exists → reload: one meter, the local one; not open: the same", async () => {
  const {app, run, val} = await c2App([{at: [1, 1], type: "timesig", timesig: "3/4"}, ...CHORDS]);
  assert.deepEqual(val(`effTs()`), [3, 4], "setup: the published meter");
  run(reBar(6, 8));
  const mem = val(c2Layer);
  await c2Reload(app);
  assert.deepEqual(val(c2Layer), mem);
  assert.deepEqual(val(`rollnotes.filter(n => n.tsdir).map(n => n.text)`), ["timesig: 6/8"], "one meter, the local one");
  await openOther(app);
  assert.deepEqual(JSON.parse(await app.run(c2NotOpen)), mem.list, "not open (annotationsFor): the same list");
});

test("C2 test 7 (B6): re-bar, delete a synced chord, reload → it stays gone; not open: the same", async () => {
  const {app, run, val} = await c2App(CHORDS);
  run(reBar(3, 4));
  run(del(`n => n.text === "C"`));
  const mem = val(c2Layer);
  assert.equal(mem.list.filter(j => j.includes('"chord":"C"')).length, 0, "setup: deleted");
  await c2Reload(app);
  assert.deepEqual(val(c2Layer), mem, "the deleted chord stays gone");
  await openOther(app);
  assert.deepEqual(JSON.parse(await app.run(c2NotOpen)), mem.list);
});

test("C2 test 8 (B6): delete a PUBLISHED meter (4/4 again), reload → equal; not open: the same", async () => {
  const {app, run, val} = await c2App([{at: [1, 1], type: "timesig", timesig: "3/4"}, ...CHORDS]);
  run(del(`n => n.tsdir`));
  const mem = val(c2Layer);
  assert.deepEqual(mem.ts, [4, 4], "setup: neutral again");
  await c2Reload(app);
  assert.deepEqual(val(c2Layer), mem);
  assert.equal(val(`rollnotes.filter(n => n.tsdir).length`), 0, "no meter came back");
  await openOther(app);
  assert.deepEqual(JSON.parse(await app.run(c2NotOpen)), mem.list);
});

test("C2: undo of a delete made after a re-bar brings the note back for good (the tombstone is pruned in the file's frame)", async () => {
  const {app, run, val} = await c2App(CHORDS);
  run(reBar(3, 4));
  const mem = val(c2Layer);
  run(del(`n => n.text === "C"`));
  run(`editUndoPop();`);
  assert.deepEqual(val(c2Layer), mem, "setup: undo restored it");
  await c2Reload(app);
  assert.deepEqual(val(c2Layer), mem, "and a reload keeps it");
});

test("publish bakes a tempo: directive under the list's pickup (review: resolveNoteWith was called with no pickupBeats)", async () => {
  const app = await createApp();
  const val = c => JSON.parse(app.run(`JSON.stringify(${c})`));
  // a one-beat pickup, tempo: 90 at bar 2 → tick T + 1 bar = 480 + 1920
  const notes = `[{b1: 1, q1: 1, text: "pickup: 1", pickup: 1}, {b1: 2, q1: 1, text: "tempo: 90", tempodir: 90}]`;
  assert.deepEqual(val(`bakeTempos([{tick: 0, usq: 500000}], resolveForBake(${notes}, {ppq: 480, timesig: [4, 4]}), 480).map(e => e.tick)`), [0, 2400]);
});

// ---- bug 2 (plan §2 tests 1–14, review B3 H3 H4 H5 M6, Q8, Q10). Scratch
// songs under albums/t/ in folder mode (a fake directory: "the repo is a
// folder"), or the untitled local/ composition; never his music.
function fakeDir(name = "root") {
  const dirs = new Map(), files = new Map();
  const nf = () => Object.assign(new Error("not found"), {name: "NotFoundError"});
  const enc = new TextEncoder(), dec = new TextDecoder();
  return {
    kind: "directory", name,
    async getDirectoryHandle(n, o) { if (!dirs.has(n)) { if (!o || !o.create) throw nf(); dirs.set(n, fakeDir(n)); } return dirs.get(n); },
    async getFileHandle(n, o) {
      if (!files.has(n)) { if (!o || !o.create) throw nf(); files.set(n, {data: ""}); }
      const f = files.get(n);
      return {kind: "file", name: n,
        async getFile() { const bytes = typeof f.data === "string" ? enc.encode(f.data) : new Uint8Array(f.data); return {size: bytes.length, text: async () => dec.decode(bytes), arrayBuffer: async () => bytes.buffer}; },
        async createWritable() { return {async write(d) { f.data = d; }, async close() {}}; }};
    },
    async removeEntry(n) { if (!files.delete(n) && !dirs.delete(n)) throw nf(); },
    async *entries() { for (const [k, v] of dirs) yield [k, v]; for (const [k] of files) yield [k, {kind: "file", name: k}]; },
  };
}
const BAR = 1920;
const EIGHT = [0, 1, 2, 3, 4, 5, 6, 7].map(b => ({t: b * BAR, d: 480, p: 41 + b, v: 80})); // bar b+1 → pitch 41+b
const CHOP37 = [{b1: 3, q1: 1, b2: null, q2: null, text: "chop: start"}, {b1: 7, q1: 1, b2: null, q2: null, text: "chop: end"}];
const VIEW37 = EIGHT.slice(2, 6).map(n => ({...n, t: n.t - 2 * BAR})); // bars 3 through 6, as an older build stored them
async function folderApp() {
  const app = await createApp();
  const run = c => app.run(c), val = c => JSON.parse(app.run(`JSON.stringify(${c})`));
  app.context.fakeRoot = fakeDir("F");
  run(`fsRoot.handle = fakeRoot; fsRoot.name = "F"; fsRoot.mode = "picker"; fsRoot.needsGrant = false;
       fetch = async () => ({ok: false, status: 404, text: async () => "", arrayBuffer: async () => new ArrayBuffer(0)});
       appConfirm = async () => true; globalThis.__info = []; setInfo = (s) => { __info.push(String(s)); };
       globalThis.__mid = notes => writeMidi({ppq: 480, timesig: [4, 4], tempos: [{tick: 0, usq: 500000}], tracks: [{name: "lead", notes}]});
       globalThis.__v2 = (notes, stamp) => JSON.stringify({format: "night-roll-annotations", version: 2, stamp: stamp || 5, notes});`);
  return {app, run, val};
}
// publish a scratch song's "other device" copy straight into the folder
async function putPublished(app, key, notes, list) {
  await app.run(`folderWrite(${JSON.stringify(key)}, __mid(${JSON.stringify(notes)}))`);
  if (list) await app.run(`folderWrite(${JSON.stringify(key.replace(/\.mid$/, ".rollnotes.json"))}, __v2(${JSON.stringify(list)}))`);
}
async function folderMid(app, key) { return JSON.parse(await app.run(`folderRead(${JSON.stringify(key)}).then(f => f.arrayBuffer()).then(b => JSON.stringify(parseMidi(b)))`)); }
async function folderTxt(app, key) { return await app.run(`folderRead(${JSON.stringify(key)}).then(f => f && f.text())`); }
// open key as his composition: 8 bars, his own chop (local directives) on top
async function openChopped(app, key, {chop = CHOP37, extra = []} = {}) {
  app.run(`localStorage.setItem(draftStoreKey(${JSON.stringify(key)}), "{}");
           setSong({ppq: 480, timesig: [4, 4], tempos: [{tick: 0, usq: 500000}], tracks: [{name: "lead", notes: ${JSON.stringify(EIGHT)}}]}, ${JSON.stringify(key)});`);
  await app.run(`song.notesReady`);
  app.run(`for (const n of ${JSON.stringify([...chop, ...extra])}) rollnotes.push(resolveNote(deriveNoteTypes([{...n}])[0]));
           rollnotes.forEach(n => { n.added = true; }); finalizeNotes(); saveLocalNotes(); saveDraft();`);
}
const draftOf = (app, key) => app.run(`draftRead(${JSON.stringify(key)}).then(d => JSON.stringify(d))`).then(JSON.parse);
const tp = tr => tr.notes.map(n => [n.t, n.p]);

test("bug 2 tests 1+2: the draft holds the whole song (raw ticks, whole: 1); a view note moved lands at view tick + chop start", async () => {
  const {app, run, val} = await folderApp();
  const K = "albums/t/ds-chop.mid";
  await openChopped(app, K);
  assert.deepEqual(val(`chopS`), 2 * BAR, "setup: chopped at bar 3");
  let d = await draftOf(app, K);
  assert.equal(d.whole, 1);
  assert.deepEqual(tp(d.tracks[0]), EIGHT.map(n => [n.t, n.p]), "all eight bars, raw ticks");
  run(`const n = song.tracks[0].notes.find(n => n.p === 44); n.t = ${BAR + 240}; saveDraft();`);
  d = await draftOf(app, K);
  assert.equal(d.tracks[0].notes.find(n => n.p === 44).t, BAR + 240 + 2 * BAR, "view tick + chopS");
});

test("bug 2 test 4 + Q10: a chopped composition publishes whole (story #20: native carves); the .mid is whole and tempo bakes at the raw tick; notes.txt in the displayed frame with the chop header", async () => {
  const {app, run} = await folderApp();
  const K = "albums/t/ds-pub.mid";
  await openChopped(app, K, {extra: [{b1: 2, q1: 1, b2: null, q2: null, text: "tempo: 90"}]});
  await app.run(`publishSong(${JSON.stringify(K)}, ghHeaders("folder"), () => {})`);
  const mid = await folderMid(app, K);
  assert.deepEqual(mid.tracks.flatMap(tr => tr.notes.map(n => [n.t, n.p])), EIGHT.map(n => [n.t, n.p]), "the .mid is the whole song");
  assert.ok(mid.tempos.some(e => e.tick === 3 * BAR && Math.round(6e7 / e.usq) === 90), "tempo: 90 at view bar 2 = raw bar 4: " + JSON.stringify(mid.tempos));
  const txt = await folderTxt(app, K.replace(/\.mid$/, ".notes.txt"));
  assert.match(txt, /# chop: bar 3 through bar 6 of the whole song shown, as bars 1 through 4 here; the \.mid holds the whole song/);
  assert.match(txt, /\nbar 1: 1 G2 1\n/, "displayed bar 1 is raw bar 3 (pitch 43)");
});

test("bug 2 test 4 (H5): the bake uses the list's meter and pickup, never the file label — declared 3/4 over a 4/4 label, chop at bar 3", async () => {
  const {val} = await folderApp();
  const at = (list, d) => val(`resolveForBake(${JSON.stringify(list)}, ${JSON.stringify(d)}).find(n => /^tempo/.test(n.text)).start`);
  const tempo2 = {b1: 2, q1: 1, text: "tempo: 90"}, chop3 = {b1: 3, q1: 1, text: "chop: start"};
  assert.equal(at([{b1: 1, q1: 1, text: "timesig: 3/4"}, chop3, tempo2], {ppq: 480, timesig: [4, 4]}), 1440 + 2 * 1440, "3/4 bars: view bar 2 + two raw bars");
  assert.equal(at([chop3, tempo2], {ppq: 480, timesig: [4, 4]}), BAR + 2 * BAR);
  assert.equal(at([{b1: 1, q1: 1, text: "pickup: 1", pickup: 1}, chop3, tempo2], {ppq: 480, timesig: [4, 4]}), 480 + BAR + 2 * BAR, "pickup-framed");
});

test("bug 2 test 5 (B3): a legacy VIEW draft (equals the published copy's carve) is kept verbatim as a safety Version, un-shifted, same view; the second open does nothing more", async () => {
  const {app, run, val} = await folderApp();
  const K = "albums/t/ds-legview.mid";
  await putPublished(app, K, EIGHT, [{at: [3, 1], text: "chop: start"}, {at: [7, 1], text: "chop: end"}]);
  const legacy = {savedStamp: 0, dirty: true, ppq: 480, timesig: [4, 4], tempos: [{tick: 0, usq: 500000}], tracks: [{name: "lead", notes: VIEW37}]};
  run(`localStorage.setItem(draftStoreKey(${JSON.stringify(K)}), ${JSON.stringify(JSON.stringify(legacy))});`);
  await app.run(`loadSongInner(${JSON.stringify(K)})`); await app.run(`song.notesReady`);
  assert.deepEqual(val(`song.tracks[0].notes.filter(n => !n.gone).map(n => [n.t, n.p])`), VIEW37.map(n => [n.t, n.p]), "he sees the same view");
  const vs = val(`readVersions(${JSON.stringify(K)})`);
  assert.equal(vs.length, 1); assert.equal(vs[0].label, "Saved while chopped (older build)"); assert.equal(vs[0].safety, 1);
  assert.deepEqual(vs[0].draft, legacy, "verbatim");
  const d = await draftOf(app, K);
  assert.equal(d.whole, 1); assert.deepEqual(tp(d.tracks[0]), EIGHT.slice(2, 6).map(n => [n.t, n.p]), "moved back by the chop start");
  assert.match(val(`__info.join("|")`), /moved back into the whole song/);
  await app.run(`loadSongInner(${JSON.stringify(K)})`); await app.run(`song.notesReady`);
  assert.equal(val(`readVersions(${JSON.stringify(K)}).length`), 1, "second open: nothing more");
  assert.deepEqual(tp(await draftOf(app, K).then(x => x.tracks[0])), EIGHT.slice(2, 6).map(n => [n.t, n.p]));
});

test("bug 2 test 6 (B3): a legacy WHOLE draft with a chop added later (a note past the chop's length) is marked, never shifted", async () => {
  const {app, run, val} = await folderApp();
  const K = "albums/t/ds-legwhole.mid";
  run(`localStorage.setItem(draftStoreKey(${JSON.stringify(K)}), ${JSON.stringify(JSON.stringify({savedStamp: 0, dirty: true, ppq: 480, timesig: [4, 4], tempos: [{tick: 0, usq: 500000}], tracks: [{name: "lead", notes: EIGHT}]}))});
       localStorage.setItem("ff1roll-notes-${K}", ${JSON.stringify(JSON.stringify(CHOP37))});`);
  await app.run(`loadSongInner(${JSON.stringify(K)})`); await app.run(`song.notesReady`);
  const d = await draftOf(app, K);
  assert.equal(d.whole, 1); assert.deepEqual(tp(d.tracks[0]), EIGHT.map(n => [n.t, n.p]), "not shifted");
  assert.equal(val(`readVersions(${JSON.stringify(K)}).length`), 0, "no Version needed");
  assert.deepEqual(val(`song.tracks[0].notes.filter(n => !n.gone).map(n => n.p)`), [43, 44, 45, 46]);
});

test("bug 2 tests 7+8 (B3): a restored pre-chop Version, and a legacy draft with no published copy and no end-chop evidence — untouched, safety Version, info line", async () => {
  const {app, run, val} = await folderApp();
  const K = "albums/t/ds-legknown.mid";
  await openChopped(app, K, {chop: [CHOP37[0]]}); // start chop only: no end-chop evidence
  const old = {savedStamp: 0, dirty: true, ppq: 480, timesig: [4, 4], tempos: [{tick: 0, usq: 500000}], tracks: [{name: "lead", notes: EIGHT.slice(0, 4)}]};
  run(`const l = readVersionsRaw(${JSON.stringify(K)}); l.push({at: 1, label: "Version 1", draft: ${JSON.stringify(old)}, notes: ${JSON.stringify([CHOP37[0]])}}); writeVersionsRaw(${JSON.stringify(K)}, l);`);
  await app.run(`goBackToVersion(${JSON.stringify(K)}, 0)`); await app.run(`song.notesReady`);
  const d = await draftOf(app, K);
  assert.equal(d.whole, "assumed", "unknown: the music is left exactly as it is, and named so (review M4)");
  assert.deepEqual(tp(d.tracks[0]), EIGHT.slice(0, 4).map(n => [n.t, n.p]), "not shifted");
  assert.deepEqual(val(`song.tracks[0].notes.filter(n => !n.gone).map(n => n.p)`), [43, 44], "opens as today: raw bars 3 and 4 in view");
  assert.ok(val(`readVersions(${JSON.stringify(K)}).some(v => v.safety && v.label === "Saved while chopped (older build)")`), "a safety Version");
  assert.match(val(`__info.join("|")`), /it was left as it is — check it, and File → Versions… has the copy/);
  const n = val(`readVersions(${JSON.stringify(K)}).length`);
  await app.run(`openDraft(${JSON.stringify(K)})`); await app.run(`song.notesReady`);
  assert.equal(val(`readVersions(${JSON.stringify(K)}).length`), n, "kept once, not per open");
});

test("bug 2 test 9 (H4): an edit before the first carve survives — edit before notesReady, resolve, edit again, reopen → both", async () => {
  const {app, run, val} = await chopApp();
  run(`for (const n of ${JSON.stringify(CHOP37)}) rollnotes.push(resolveNote({...n, added: true})); finalizeNotes(); saveLocalNotes(); saveDraft();`);
  run(`globalThis.__k = songKey;`);
  const d = await app.run(`draftRead(__k).then(d => JSON.stringify(d))`);
  run(`openDraftDoc(JSON.parse(${JSON.stringify(d)}), __k);`);
  assert.equal(val(`appliedChop`), null, "setup: not carved yet");
  run(`song.tracks[2].notes.find(n => n.p === 48).v = 55; saveDraft();`); // raw bar 8: outside the chop, visible only now
  await app.run(`song.notesReady`);
  run(`song.tracks[2].notes.find(n => n.p === 45).v = 66; saveDraft();`);
  await reopen(app);
  run(`rollnotes = rollnotes.filter(n => !/^chop:/.test(n.text)); finalizeNotes();`);
  assert.deepEqual(val(`[48, 45].map(p => song.tracks[2].notes.find(n => n.p === p).v)`), [55, 66]);
});

test("bug 2 test 10 + review M2: under a chop the Files mirror writes the whole .mid with tempo baked in raw ticks; notes.txt in the displayed frame with the chop header", async () => {
  const {app, run} = await folderApp();
  const K = "albums/t/ds-mirror.mid";
  await openChopped(app, K, {extra: [{b1: 2, q1: 1, b2: null, q2: null, text: "tempo: 90"}]}); // view bar 2 = bar 4 of the whole song
  run(`globalThis.__w = {}; nativeFs = () => ({}); nativeDirHandle = () => null; folderWrite = async (p, d) => { __w[p] = d; };`);
  assert.equal(await app.run(`filesMirror()`), true);
  const mid = JSON.parse(app.run(`JSON.stringify(parseMidi(__w[${JSON.stringify(K)}].buffer))`));
  assert.deepEqual(mid.tracks.flatMap(tr => tr.notes.map(n => n.p)), EIGHT.map(n => n.p), "whole");
  assert.deepEqual(mid.tempos.map(t => t.tick), [0, 3 * BAR], "the tempo at bar 4 of the whole song, not one chop early");
  const txt = app.run(`__w[${JSON.stringify(K.replace(/\.mid$/, ".notes.txt"))}]`);
  assert.match(txt, /# chop: bar 3 through bar 6 of the whole song shown/);
  assert.match(txt, /\nbar 1: 1 G2 1\n/);
});

test("bug 2 test 11: a not-open legacy chopped draft (view/unknown) is refused 'open it once first'; another song publishes", async () => {
  const {app, run} = await folderApp();
  const A = "albums/t/ds-legpub.mid", B = "albums/t/ds-plain.mid";
  run(`localStorage.setItem(draftStoreKey(${JSON.stringify(A)}), ${JSON.stringify(JSON.stringify({savedStamp: 0, dirty: true, ppq: 480, timesig: [4, 4], tempos: [{tick: 0, usq: 500000}], tracks: [{name: "lead", notes: VIEW37}]}))});
       localStorage.setItem("ff1roll-notes-${A}", ${JSON.stringify(JSON.stringify([CHOP37[0]]))});
       localStorage.setItem(draftStoreKey(${JSON.stringify(B)}), ${JSON.stringify(JSON.stringify({savedStamp: 0, dirty: true, ppq: 480, timesig: [4, 4], tempos: [{tick: 0, usq: 500000}], tracks: [{name: "lead", notes: EIGHT}]}))});`);
  await assert.rejects(app.run(`publishSong(${JSON.stringify(A)}, ghHeaders("folder"), () => {})`), /saved while chopped by an older version — open it once first/);
  assert.equal(await app.run(`folderRead(${JSON.stringify(A)})`), null);
  await app.run(`publishSong(${JSON.stringify(B)}, ghHeaders("folder"), () => {})`);
  assert.equal((await folderMid(app, B)).tracks[0].notes.length, 8);
});

test("bug 2 test 12 (M6): Save As under a chop — the copy's first draft is the whole song", async () => {
  const {app, run} = await chopApp();
  run(`for (const n of ${JSON.stringify(CHOP37)}) rollnotes.push(resolveNote({...n, added: true})); finalizeNotes(); saveLocalNotes(); saveDraft();`);
  assert.equal(run(`forkCurrentSong("ds fork", "t")`), true);
  const d = await draftOf(app, "albums/t/ds-fork.mid");
  assert.equal(d.whole, 1);
  assert.deepEqual(d.tracks[2].notes.map(n => n.p), [41, 42, 43, 44, 45, 46, 47, 48]);
});

test("bug 2 test 13 (H3): Compare under a chop carves the published copy — the hidden bars are not 'removed'", async () => {
  const {app, run, val} = await folderApp();
  const K = "albums/t/ds-cmp.mid";
  await putPublished(app, K, EIGHT);
  await openChopped(app, K);
  await app.run(`cmpEnter()`);
  assert.deepEqual(val(`[cmp.diff.added, cmp.diff.removed, cmp.diff.changed]`), [0, 0, 0]);
  run(`song.tracks[0].notes.find(n => n.p === 44).v = 99;`);
  run(`cmpExit()`); await app.run(`cmpEnter()`);
  assert.deepEqual(val(`[cmp.diff.added, cmp.diff.removed, cmp.diff.changed]`), [0, 0, 1], "a real change still shows");
});

test("bug 2 test 14: a local/ song with a chop saves through the same path (whole draft)", async () => {
  const {app, run, val} = await chopApp();
  run(`for (const n of ${JSON.stringify(CHOP37)}) rollnotes.push(resolveNote({...n, added: true})); finalizeNotes(); saveLocalNotes(); saveDraft();`);
  assert.match(val(`songKey`), /^local\//);
  const d = await app.run(`draftRead(songKey).then(d => JSON.stringify(d))`).then(JSON.parse);
  assert.equal(d.whole, 1);
  assert.deepEqual(d.tracks[2].notes.map(n => n.p), [41, 42, 43, 44, 45, 46, 47, 48]);
});

test("Q8: no push evicts a safety Version — 25 AI 'Before update' pushes later it is still there, plain ones trimmed to 20", async () => {
  const {app, run, val} = await folderApp();
  const K = "albums/t/ds-q8.mid";
  await openChopped(app, K, {chop: []});
  assert.equal(await app.run(`pushVersionDoc(${JSON.stringify(K)}, "Saved while chopped (older build)", {ppq: 480, tracks: []}, true)`), true);
  run(`for (let i = 0; i < 25; i++) pushVersion(${JSON.stringify(K)}, "Before update");`);
  const vs = val(`readVersions(${JSON.stringify(K)})`);
  assert.equal(vs.filter(v => v.safety).length, 1, "kept");
  assert.equal(vs.filter(v => !v.safety).length, 20);
});

// ---- story Night-Roll-App/night-roll#20: NR Native honours a chop as a view
// (night-roll-ipad#18), so a chopped composition publishes whole
test("story #20 AC1: Publish under a chop writes every note of the song plus the chop annotation — the .mid equals the same song published unchopped", async () => {
  const {app} = await folderApp();
  const U = "albums/t/ds-whole.mid", K = "albums/t/ds-whole-chopped.mid";
  const tempo = [{b1: 4, q1: 1, b2: null, q2: null, text: "tempo: 90"}]; // bar 4 of the whole song, so it bakes at the same tick in both
  await openChopped(app, U, {chop: [], extra: tempo});
  await app.run(`publishSong(${JSON.stringify(U)}, ghHeaders("folder"), () => {})`);
  await openChopped(app, K, {chop: CHOP37, extra: [{...tempo[0], b1: 2}]}); // view bar 2 = bar 4 of the whole song
  await app.run(`publishSong(${JSON.stringify(K)}, ghHeaders("folder"), () => {})`);
  const whole = await folderMid(app, U), chopped = await folderMid(app, K);
  assert.deepEqual(chopped.tracks.flatMap(tr => tr.notes.map(n => [n.t, n.d, n.p, n.v])), EIGHT.map(n => [n.t, n.d, n.p, n.v]), "every note of the song");
  assert.deepEqual(chopped.tracks, whole.tracks, "the chopped song's .mid is the unchopped song's, note for note");
  assert.deepEqual(chopped.tempos.map(e => [e.tick, e.usq]), whole.tempos.map(e => [e.tick, e.usq]), "tempo at the same raw tick");
  assert.equal(chopped.ppq, whole.ppq);
  const list = JSON.parse(await folderTxt(app, K.replace(/\.mid$/, ".rollnotes.json"))).notes;
  const chops = list.filter(n => n.type === "chop").map(n => [n.chop, n.at]);
  assert.deepEqual(chops, [["start", [3, 1]], ["end", [7, 1]]], "the chop annotation is published with it, in the shape NR Native reads: " + JSON.stringify(list));
  assert.ok(!JSON.parse(await folderTxt(app, U.replace(/\.mid$/, ".rollnotes.json"))).notes.some(n => n.type === "chop"), "setup: the unchopped song has none");
});

test("story #20 AC2: the chop refusal and 'or wait for the iPad update' are gone (code, help, manual)", async () => {
  const {app} = await folderApp();
  assert.equal(app.run(`typeof CHOP_REFUSAL`), "undefined", "no refusal message");
  for (const f of ["src/sync/publish.js", "src/model/versions.js", "help/help.html", "docs/HELP.md"]) {
    const s = readFileSync(new URL("../" + f, import.meta.url), "utf8");
    assert.doesNotMatch(s, /wait for the iPad update/, f);
    assert.doesNotMatch(s, /remove the chop to publish/, f);
  }
  const chopHelp = readFileSync(new URL("../help/help.html", import.meta.url), "utf8").match(/<dt>Chop<\/dt><dd>.*?<\/dd>/)[0];
  assert.doesNotMatch(chopHelp, /Publish refuses/);
});

test("story #20 AC3: draft save and reload under a chop keep the notes outside the view — and the Files copy is the whole song", async () => {
  const {app, run, val} = await folderApp();
  const K = "albums/t/ds-ac3.mid";
  await openChopped(app, K);
  run(`globalThis.__w = {}; nativeFs = () => ({}); nativeDirHandle = () => null; folderWrite = async (p, d) => { __w[p] = d; };`);
  run(`song.tracks[0].notes.find(n => n.p === 44).v = 99; saveDraft();`); // an edit inside the view (raw bar 4)
  let d = await draftOf(app, K);
  assert.equal(d.whole, 1);
  assert.deepEqual(tp(d.tracks[0]), EIGHT.map(n => [n.t, n.p]), "saved: all eight bars");
  await app.run(`openDraft(${JSON.stringify(K)})`); await app.run(`song.notesReady`);
  assert.deepEqual(val(`song.tracks[0].notes.filter(n => !n.gone).map(n => n.p)`), [43, 44, 45, 46], "reloaded: the same view");
  assert.equal(val(`song.tracks[0].notes.find(n => n.p === 44).v`), 99, "the edit is kept");
  d = await draftOf(app, K);
  assert.deepEqual(tp(d.tracks[0]), EIGHT.map(n => [n.t, n.p]), "reloaded and saved again: all eight bars");
  assert.equal(await app.run(`filesMirror()`), true, "the Files copy follows under a chop");
  assert.deepEqual(JSON.parse(app.run(`JSON.stringify(parseMidi(__w[${JSON.stringify(K)}].buffer).tracks[0].notes.map(n => n.p))`)), EIGHT.map(n => n.p), "Files: the whole song");
  run(`rollnotes = rollnotes.filter(n => !/^chop:/.test(n.text)); finalizeNotes(); saveLocalNotes();`);
  assert.deepEqual(val(`song.tracks[0].notes.filter(n => !n.gone).map(n => [n.p, n.v])`), EIGHT.map(n => [n.p, n.p === 44 ? 99 : 80]), "chop removed: every bar, the edit at its raw place");
});

// ---- code review (docs/plans/2026-12-01-data-safety-code-review.md)
const LEGACY_VIEW = {savedStamp: 5, pubSig: "older-build", dirty: true, /* as new as the publish (stamp 5) and fingerprinted: the repair alone is under test, not the newer-save check or draftFingerprint */ ppq: 480, timesig: [4, 4], tempos: [{tick: 0, usq: 500000}], tracks: [{name: "lead", notes: VIEW37}]};
async function legacyViewApp(K) {
  const ctx = await folderApp();
  await putPublished(ctx.app, K, EIGHT, [{at: [3, 1], text: "chop: start"}, {at: [7, 1], text: "chop: end"}]);
  ctx.run(`localStorage.setItem(draftStoreKey(${JSON.stringify(K)}), ${JSON.stringify(JSON.stringify(LEGACY_VIEW))});`);
  return ctx;
}
const songStore = (app, K) => JSON.stringify(["ff1roll-draft-", "ff1roll-versions-", "ff1roll-notes-", "ff1roll-save-"].map(p => app.store.get(p + K) ?? null));

test("review H1: a repair that throws still opens the song, unrepaired, with a line; the stored song is untouched", async () => {
  const {app, run, val} = await legacyViewApp("albums/t/ds-h1.mid");
  const K = "albums/t/ds-h1.mid", before = songStore(app, K);
  run(`auditChopEvidence = () => { throw new Error("boom"); };`);
  await app.run(`loadSongInner(${JSON.stringify(K)})`); await app.run(`song.notesReady`);
  assert.equal(val(`songKey`), K, "the song opened");
  assert.equal(songStore(app, K), before, "draft, Versions, notes byte-identical");
  assert.match(val(`__info.join("|")`), /couldn't check how this song was saved — opened as it is/);
});

test("review H1: a full store during the repair keeps the old Save checkpoint (migrateVersions writes before it removes) and leaves the draft as it is", async () => {
  const {app, run, val} = await legacyViewApp("albums/t/ds-h1b.mid");
  const K = "albums/t/ds-h1b.mid";
  run(`localStorage.setItem("ff1roll-save-${K}", JSON.stringify({ppq: 480, timesig: [4, 4], tempos: [{tick: 0, usq: 500000}], tracks: [{name: "lead", notes: []}], savedAt: 1}));
       const set0 = localStorage.setItem.bind(localStorage);
       localStorage.setItem = (k, v) => { if (k.startsWith("ff1roll-versions-")) throw new Error("QuotaExceededError"); return set0(k, v); };`);
  const before = songStore(app, K);
  await app.run(`loadSongInner(${JSON.stringify(K)})`); await app.run(`song.notesReady`);
  assert.equal(val(`songKey`), K);
  assert.equal(songStore(app, K), before, "nothing removed, nothing rewritten (the checkpoint included)");
  assert.match(val(`__info.join("|")`), /left as it is \(no room to keep a copy first\)/);
});

// The harness has no IndexedDB: draftInIdb / idbDraftGet / idbDraftPut are
// stood in for, the put answering `ok` (H2).
async function idbLegacyApp(K, ok) {
  const ctx = await legacyViewApp(K);
  const {tracks, ...stub} = LEGACY_VIEW;
  ctx.run(`localStorage.setItem(draftStoreKey(${JSON.stringify(K)}), ${JSON.stringify(JSON.stringify({...stub, tracksRef: 1}))});
    globalThis.__idb = {[${JSON.stringify(K)}]: ${JSON.stringify(tracks)}}; globalThis.__puts = [];
    draftInIdb = k => k === ${JSON.stringify(K)};
    idbDraftGet = async k => JSON.parse(JSON.stringify(__idb[k] || null));
    idbDraftPut = async (k, tr) => { __puts.push(k); const good = ${ok} || k !== ${JSON.stringify(K)}; if (good) __idb[k] = JSON.parse(JSON.stringify(tr)); return good; }; // a failing put fails the draft only
    idbDraftDelete = async k => { delete __idb[k]; };`);
  return ctx;
}
const stubOf = (val, K) => JSON.parse(val(`localStorage.getItem(draftStoreKey(${JSON.stringify(K)}))`));

test("review H2: an IndexedDB draft whose notes put fails is NOT marked whole; the song still opens repaired; the next open tries again", async () => {
  const K = "albums/t/ds-h2.mid";
  const {app, val} = await idbLegacyApp(K, false);
  await app.run(`loadSongInner(${JSON.stringify(K)})`); await app.run(`song.notesReady`); await app.run(`S._idbQueue`); await new Promise(r => setTimeout(r, 0));
  assert.ok(val(`__puts.length`) >= 1, "the put was tried");
  const stub = stubOf(val, K);
  assert.equal(stub.whole, undefined, "no marker without the notes");
  assert.equal(stub.tracksRef, 1);
  assert.deepEqual(val(`__idb[${JSON.stringify(K)}][0].notes.map(n => n.t)`), VIEW37.map(n => n.t), "stored notes still the old view");
  assert.deepEqual(val(`song.tracks[0].notes.map(n => n.t)`), VIEW37.map(n => n.t), "the same view shows");
  assert.match(val(`__info.join("|")`), /moved back into the whole song/);
});

test("review H2: once the put lands the stub carries the marker, and the stored notes are whole", async () => {
  const K = "albums/t/ds-h2b.mid";
  const {app, val} = await idbLegacyApp(K, true);
  await app.run(`loadSongInner(${JSON.stringify(K)})`); await app.run(`song.notesReady`); await app.run(`S._idbQueue`); await new Promise(r => setTimeout(r, 0));
  assert.equal(stubOf(val, K).whole, 1);
  assert.deepEqual(val(`__idb[${JSON.stringify(K)}][0].notes.map(n => n.t)`), VIEW37.map(n => n.t + 2 * BAR), "the whole song's ticks (moved back by bars 1 and 2)");
});

test("review H2: a whole IndexedDB draft is marked by rewriting the stub alone (no re-put)", async () => {
  const K = "albums/t/ds-h2c.mid";
  const {app, val} = await idbLegacyApp(K, true);
  await putPublished(app, K, EIGHT, []); // no chop anywhere: the draft is whole as stored
  const said = await app.run(`legacyChopRepair(${JSON.stringify(K)}, {...JSON.parse(localStorage.getItem(draftStoreKey(${JSON.stringify(K)}))), tracks: __idb[${JSON.stringify(K)}]})`);
  assert.equal(said, null);
  assert.equal(val(`__puts.length`), 0, "no notes written");
  assert.equal(stubOf(val, K).whole, 1);
});

test("review H3: an IndexedDB draft's safety copy keeps its notes in IndexedDB — the Versions entry is a small pointer — and Go back restores them", async () => {
  const K = "albums/t/ds-h3.mid";
  const {app, run, val} = await idbLegacyApp(K, true);
  await app.run(`loadSongInner(${JSON.stringify(K)})`); await app.run(`song.notesReady`); await app.run(`S._idbQueue`); await new Promise(r => setTimeout(r, 0));
  const list = JSON.parse(val(`localStorage.getItem("ff1roll-versions-${K}")`));
  const safe = list.filter(v => v.safety);
  assert.equal(safe.length, 1);
  assert.equal(safe[0].draft.tracks, undefined, "no notes in localStorage");
  assert.match(safe[0].draft.safetyRec, /^safety:albums\/t\/ds-h3\.mid@\d+$/);
  assert.deepEqual(val(`__idb[${JSON.stringify(safe[0].draft.safetyRec)}][0].notes.map(n => n.t)`), VIEW37.map(n => n.t), "the verbatim (view) notes, held in IndexedDB");
  // Go back to it: the old notes come back from IndexedDB, unmarked (so the repair checks them again)
  run(`appConfirm = async () => true;`);
  const idx = list.indexOf(list.find(v => v.safety));
  await app.run(`goBackToVersion(${JSON.stringify(K)}, ${idx})`); await app.run(`S._idbQueue`); await new Promise(r => setTimeout(r, 0));
  // the restored view opens through the repair again (unmarked), which moves it back into the whole song
  assert.ok(val(`__puts.filter(k => k === ${JSON.stringify(K)}).length`) >= 2, "the restored draft was written through draftWrite");
  assert.deepEqual(val(`__idb[${JSON.stringify(K)}][0].notes.map(n => n.t)`), VIEW37.map(n => n.t + 2 * BAR));
  assert.deepEqual(val(`song.tracks[0].notes.map(n => n.t)`), VIEW37.map(n => n.t), "the same view shows");
  assert.equal(stubOf(val, K).tracksRef, 1, "a stub, not a whole draft in localStorage");
  assert.ok(val(`__idb[${JSON.stringify(safe[0].draft.safetyRec)}] !== undefined`), "the safety copy stays");
  assert.equal(stubOf(val, K).safetyRec, undefined, "the pointer is not copied into the draft");
});

test("review H3: a safety copy over the size cap is refused ('no room'), nothing written; the same notes are not copied twice when only the header changes", async () => {
  const K = "albums/t/ds-h3b.mid";
  const {app, run, val} = await legacyViewApp(K);
  const big = {...LEGACY_VIEW, tracks: [{name: "lead", notes: VIEW37}, {name: "pad", notes: Array.from({length: 20000}, (_, i) => ({t: (i % 7) * 240, d: 240, p: 40 + (i % 40), v: 80}))}]};
  run(`localStorage.setItem(draftStoreKey(${JSON.stringify(K)}), ${JSON.stringify(JSON.stringify(big))});`);
  const before = songStore(app, K);
  await app.run(`loadSongInner(${JSON.stringify(K)})`); await app.run(`song.notesReady`);
  assert.match(val(`__info.join("|")`), /no room to keep a copy first/);
  assert.equal(songStore(app, K), before, "nothing written");
  // a small draft: one copy; then the same notes under a new title: still one
  const K2 = "albums/t/ds-h3c.mid";
  const c2 = await legacyViewApp(K2);
  const d = JSON.parse(c2.val(`localStorage.getItem(draftStoreKey(${JSON.stringify(K2)}))`));
  const first = await c2.app.run(`legacyChopRepair(${JSON.stringify(K2)}, JSON.parse(${JSON.stringify(JSON.stringify({...d, whole: undefined}))}))`);
  assert.match(first, /moved back/);
  await c2.app.run(`legacyChopRepair(${JSON.stringify(K2)}, JSON.parse(${JSON.stringify(JSON.stringify({...d, title: "renamed"}))}))`);
  const safe = JSON.parse(c2.val(`localStorage.getItem("ff1roll-versions-${K2}")`)).filter(v => v.safety);
  assert.equal(safe.length, 1, "kept compares the notes, not the header");
});

test("review M1: the chop is measured in the app's meter — declared, else 4/4, never the file's own label; a local chop or meter replaces the published one", async () => {
  const {val} = await folderApp();
  const A = (b1, text) => ({b1, q1: 1, text});
  const chop = (file, local) => val(`auditChop(${JSON.stringify(file)}, ${JSON.stringify(local)}, 480)`);
  // an import labelled 6/8, no meter declared: bar 3 starts 2 bars of 4/4 in (playback's effTs())
  assert.deepEqual(chop([A(3, "chop: start")], []), {start: 2 * BAR, end: null, active: true, ts: [4, 4], src: "file"});
  // declared 3/4 in the file
  assert.equal(chop([A(1, "timesig: 3/4"), A(3, "chop: start")], []).start, 2 * 1440);
  // a local chop replaces the published one (both present: the local one wins)
  assert.equal(chop([A(3, "chop: start"), A(7, "chop: end")], [A(5, "chop: start")]).start, 4 * BAR);
  assert.equal(chop([A(3, "chop: start"), A(7, "chop: end")], [A(5, "chop: start")]).end, 6 * BAR, "the published end stays");
  // a local meter replaces the published meter; the published chop stays in the file's meter
  const m = chop([A(1, "timesig: 3/4"), A(3, "chop: start")], [A(1, "timesig: 6/8")]);
  assert.deepEqual(m.ts, [6, 8]);
  assert.equal(m.start, 2 * 1440, "published chop measured in the file's 3/4");
  // resolveForBake: an undeclared song bakes at 4/4 whatever d.timesig says
  const r = val(`resolveForBake([{b1: 3, q1: 1, text: "tempo: 90"}], {ppq: 480, timesig: [6, 8]}).map(n => n.start)`);
  assert.deepEqual(r, [2 * BAR]);
});

test("review M3: an older build published the view itself (published .mid = bars 3 through 6, published chop): a view draft that equals it is NOT taken as whole — unknown, safety Version, notes untouched", async () => {
  const {app, run, val} = await folderApp();
  const K = "albums/t/ds-m3.mid";
  await putPublished(app, K, VIEW37, [{at: [3, 1], text: "chop: start"}, {at: [7, 1], text: "chop: end"}]); // the shape old builds really wrote
  run(`localStorage.setItem(draftStoreKey(${JSON.stringify(K)}), ${JSON.stringify(JSON.stringify(LEGACY_VIEW))});`);
  const said = await app.run(`legacyChopRepair(${JSON.stringify(K)}, JSON.parse(localStorage.getItem(draftStoreKey(${JSON.stringify(K)}))))`);
  assert.match(said, /left as it is/);
  const d = JSON.parse(val(`localStorage.getItem(draftStoreKey(${JSON.stringify(K)}))`));
  assert.equal(d.whole, "assumed", "not marked whole — kept as found (review M4)");
  assert.deepEqual(d.tracks[0].notes.map(n => n.t), VIEW37.map(n => n.t), "notes untouched");
  assert.equal(val(`readVersionsRaw(${JSON.stringify(K)}).filter(v => v.safety).length`), 1);
  // the same draft under HIS OWN unpublished chop: equal to the published copy still proves whole
  const K2 = "albums/t/ds-m3b.mid";
  await putPublished(app, K2, VIEW37, []);
  run(`localStorage.setItem(draftStoreKey(${JSON.stringify(K2)}), ${JSON.stringify(JSON.stringify(LEGACY_VIEW))});
       localStorage.setItem("ff1roll-notes-${K2}", ${JSON.stringify(JSON.stringify(CHOP37))});`);
  assert.equal(await app.run(`legacyChopRepair(${JSON.stringify(K2)}, JSON.parse(localStorage.getItem(draftStoreKey(${JSON.stringify(K2)}))))`), null);
  assert.equal(JSON.parse(val(`localStorage.getItem(draftStoreKey(${JSON.stringify(K2)}))`)).whole, 1);
});

test("review M4: an 'unknown' legacy draft is kept as found and stays named — whole: 'assumed' through later saves, and the audit reports it", async () => {
  const {app, run, val} = await folderApp();
  const K = "albums/t/ds-m4.mid";
  await putPublished(app, K, VIEW37, [{at: [3, 1], text: "chop: start"}, {at: [7, 1], text: "chop: end"}]); // published view: evidence says unknown (M3)
  run(`localStorage.setItem(draftStoreKey(${JSON.stringify(K)}), ${JSON.stringify(JSON.stringify(LEGACY_VIEW))});`);
  await app.run(`loadSongInner(${JSON.stringify(K)})`); await app.run(`song.notesReady`);
  assert.match(val(`__info.join("|")`), /left as it is/);
  assert.equal((await draftOf(app, K)).whole, "assumed");
  run(`song.tracks[0].notes[0].v = 90; saveDraft();`); // an edit
  const d = await draftOf(app, K);
  assert.equal(d.whole, "assumed", "the first save does not turn it into a proven whole draft");
  assert.deepEqual(d.tracks[0].notes.map(n => n.t), VIEW37.map(n => n.t), "notes as found");
  const row = JSON.parse(await app.run(`auditOne(${JSON.stringify(K)}).then(r => JSON.stringify(r))`));
  assert.match(row.chopEvidence, /^unknown \(an older version's chopped copy, kept as found\)/);
  assert.equal(row.whole, "assumed");
  // a later open does not run the check again (no second line, no second Version)
  run(`__info.length = 0;`);
  await app.run(`loadSongInner(${JSON.stringify(K)})`); await app.run(`song.notesReady`);
  assert.doesNotMatch(val(`__info.join("|")`), /older version/);
  assert.equal(val(`readVersionsRaw(${JSON.stringify(K)}).filter(v => v.safety).length`), 1);
});

test("review M5: the open reads the published rollnotes once (the check reuses it); Go back holds saves while the check waits, and its line is shown last", async () => {
  const {app, run, val} = await legacyViewApp("albums/t/ds-m5.mid");
  const K = "albums/t/ds-m5.mid", RN = "albums/t/ds-m5.rollnotes.json";
  run(`globalThis.__reads = []; globalThis.__handed = []; const fr0 = folderRead; folderRead = async (p, ...a) => { __reads.push(p); return fr0(p, ...a); };
       const lc0 = legacyChopRepair; legacyChopRepair = (k, d, t) => { __handed.push(typeof t); __reads.length = 0; return lc0(k, d, t).then(r => { globalThis.__inRepair = __reads.slice(); legacyChopRepair = lc0; return r; }); };`);
  await app.run(`loadSongInner(${JSON.stringify(K)})`); await app.run(`song.notesReady`);
  assert.deepEqual(val(`__handed`), ["string"], "the open hands the check the rollnotes it read");
  assert.equal(val(`__inRepair.filter(p => p === ${JSON.stringify(RN)}).length`), 0, "the check does not read them again");
  assert.match(val(`__info.join("|")`), /moved back into the whole song/);
  // Go back to the safety copy (the view): the check is held open; an edit meanwhile must not land
  const list = val(`readVersionsRaw(${JSON.stringify(K)})`);
  const idx = list.findIndex(v => v.safety);
  run(`globalThis.__release = null; const rep0 = legacyChopRepair;
       legacyChopRepair = (k, d, t) => new Promise(res => { __release = () => res(rep0(k, d, t)); });
       __info.length = 0;`);
  const going = app.run(`goBackToVersion(${JSON.stringify(K)}, ${idx})`);
  for (let i = 0; i < 50 && !val(`!!__release`); i++) await new Promise(r => setTimeout(r, 0));
  assert.ok(val(`!!__release`), "the check is waiting");
  assert.equal(val(`S.restoringVersion`), K);
  run(`song.tracks[0].notes[0].p = 99; saveDraft();`); // an edit on the old song during the wait
  run(`__release();`);
  await going; await app.run(`song.notesReady`);
  const d = await draftOf(app, K);
  assert.ok(!d.tracks[0].notes.some(n => n.p === 99), "the edit made during the wait did not land over the restored copy");
  assert.deepEqual(d.tracks[0].notes.map(n => n.t), VIEW37.map(n => n.t + 2 * BAR), "the restored view, moved back into the whole song");
  assert.equal(val(`S.restoringVersion`), null);
  const info = val(`__info`);
  assert.match(info[info.length - 1], /moved back into the whole song/, "the check's line is the last one");
});

// review M6: an UNCHOPPED publish, pinned. Hashes recorded from main
// (night-roll-daw a42b9fb7, app code = origin/main 690e70c4) with the
// reviewer's method, kept in tests/fixtures/publish-golden.json
// (re-record: node tools/run-tests.mjs --update data-safety); three cases
// are MEANT to differ from main in their tempo tick, with main's tick named
// beside the new one — those stay here, never re-recorded.
test("review M6 (golden): an unchopped publish writes main's bytes — except the three intended tempo-tick fixes", async () => {
  const {createHash} = await import("node:crypto");
  const h = x => createHash("sha256").update(x).digest("hex").slice(0, 12);
  const FIXTURE = new URL("./fixtures/publish-golden.json", import.meta.url), hint = updateHint("data-safety");
  const golden = UPDATING ? {} : JSON.parse(readFileSync(FIXTURE, "utf8")), recorded = {};
  const NOTES = Array.from({length: 16}, (_, i) => ({t: i * 960, d: 480, p: 48 + (i * 5) % 12, v: 70 + i}));
  const A = (b1, text, x = {}) => ({b1, q1: 1, b2: null, q2: null, text, ...x});
  const CASES = {
    plain: {list: [], tempo: null},
    tempo_chord: {list: [A(3, "tempo: 90"), {b1: 2, q1: 1, b2: 2, q2: 4, text: "C", chord: true}, A(5, "a note")], tempo: 3840},
    declared44_tempo: {list: [A(1, "timesig: 4/4"), A(3, "tempo: 120")], tempo: 3840},
    // intended: main baked by the 4/4 label (3840); playback counts the declared 3/4 (H5)
    declared34_tempo: {list: [A(1, "timesig: 3/4"), A(3, "tempo: 90")], tempo: 2880, main: 3840},
    // intended: main ignored the pickup (1920); bar 2 starts a beat later (pickup fix)
    pickup_tempo: {list: [A(1, "pickup: 1", {pickup: 1}), A(2, "tempo: 90")], tempo: 2400, main: 1920},
    // intended: undeclared meter over a 3/4 label — main baked by the label (2880); playback counts 4/4 (M1)
    label34_undeclared_tempo: {label: [3, 4], list: [A(3, "tempo: 90")], tempo: 3840, main: 2880},
  };
  for (const [name, c] of Object.entries(CASES)) for (const open of [true, false]) {
    const {app, run} = await folderApp();
    const K = "albums/t/ds-golden.mid";
    run(`localStorage.setItem(draftStoreKey(${JSON.stringify(K)}), "{}");
         setSong({ppq: 480, timesig: ${JSON.stringify(c.label || [4, 4])}, tempos: [{tick: 0, usq: 500000}], tracks: [{name: "lead", notes: ${JSON.stringify(NOTES)}}]}, ${JSON.stringify(K)});`);
    await app.run(`song.notesReady`);
    run(`for (const n of ${JSON.stringify(c.list)}) rollnotes.push(resolveNote(deriveNoteTypes([{...n}])[0]));
         rollnotes.forEach(n => { n.added = true; }); finalizeNotes(); saveLocalNotes(); saveDraft();`);
    if (!open) { run(`setSong({ppq: 96, timesig: [4, 4], tempos: [{tick: 0, usq: 500000}], tracks: [{name: "x", notes: []}]}, "albums/t/ds-other.mid")`); await app.run(`song.notesReady`); }
    await app.run(`publishSong(${JSON.stringify(K)}, ghHeaders("folder"), () => {})`);
    const mid = await app.run(`folderRead(${JSON.stringify(K)}).then(f => f.arrayBuffer()).then(b => Array.from(new Uint8Array(b)).join(","))`);
    const tempos = JSON.parse(await app.run(`folderRead(${JSON.stringify(K)}).then(f => f.arrayBuffer()).then(b => JSON.stringify(parseMidi(b).tempos.map(e => e.tick)))`));
    const txt = await folderTxt(app, K.replace(/\.mid$/, ".notes.txt"));
    const rn = await folderTxt(app, K.replace(/\.mid$/, ".rollnotes.json"));
    const at = name + (open ? " (open)" : " (not open)");
    assert.deepEqual(tempos, c.tempo === null ? [0] : [0, c.tempo], at + ": tempo ticks" + (c.main ? " (main: " + c.main + ")" : ""));
    const got = {mid: h(mid), rn: h(rn.replace(/"stamp":\s*\d+/, "").replace(/, "midHash": "[^"]*"/, "")), txt: h(txt)};
    if (UPDATING) { assert.deepEqual(recorded[name] || got, got, at + ": open and not-open publish the same bytes"); recorded[name] = got; continue; }
    const want = golden[name] || {};
    assert.equal(got.mid, want.mid, at + ": .mid bytes — " + hint);
    assert.equal(got.rn, want.rn, at + ": .rollnotes.json (stamp removed) — " + hint);
    assert.equal(got.txt, want.txt, at + ": .notes.txt — " + hint);
  }
  if (UPDATING) writeFileSync(FIXTURE, JSON.stringify(recorded, null, 1) + "\n");
});

// ---- #1371: Graveyard 2 grew from 22 to 42 bars in one step ("Save last 60s" wrote a minute of stray key presses at bar 1) and
// there was no Version to go back to. A change that adds or removes 4+ bars, or rewrites over a quarter of the notes, first keeps a
// safety Version of the song as it was. Scratch composition only.
async function graveyardApp() {
  const app = await createApp();
  const run = c => app.run(c), val = c => JSON.parse(app.run(`JSON.stringify(${c})`));
  // 22 bars of eighths on triangle; 96 bpm, 192 from bar 6 (the incident song's tempo map, 0:32)
  run(`createComposition(96, 4, 4); selTrack = 2;
       song.tempos = [{tick: 0, usq: 625000, sec: 0}, {tick: 9600, usq: 312500, sec: 12.5}]; song.baseTempos = song.tempos;
       noteClipboard = []; for (let b = 0; b < 22; b++) for (let e = 0; e < 8; e++) noteClipboard.push({ti: 2, dt: b * 1920 + e * 240, d: 240, p: 45 + e % 5, v: 90});
       pasteClipboard(0); playCursor = 0;
       globalThis.__info = []; setInfo = (s) => { __info.push(String(s)); infoFull = String(s); };`);
  await settle();
  return {app, run, val};
}
const settle = () => new Promise(r => setTimeout(r, 0)); // the outer realm's timer: the app's own setTimeout is a stub in the harness
const safetyOf = val => val(`readVersions(songKey).filter(v => v.safety).map(v => ({label: v.label, notes: v.draft.tracks.reduce((a, tr) => a + tr.notes.length, 0)}))`);

test("#1371: a minute of stray key presses kept at bar 1 (the Graveyard 2 sequence) first keeps a safety Version of the song as it was", async () => {
  const {app, run, val} = await graveyardApp();
  assert.deepEqual(safetyOf(val), [], "pasting into an empty song keeps nothing (nothing to protect)");
  const n0 = val(`song.tracks.reduce((a, tr) => a + tr.notes.filter(n => !n.gone).length, 0)`);
  run(`{ const now = performance.now(); captureBuf = Array.from({length: 150}, (_, i) => ({at: now - 58000 + i * 386, off: now - 58000 + i * 386 + 60, p: [55, 69, 72, 74, 83, 84][i % 6], vel: 80, key: "k" + i})); }
       globalThis.__kept = captureKeep();`);
  await settle();
  assert.ok(val(`__kept`) > 100);
  assert.ok(val(`docBars(draftDoc(), 1920)`) >= 22 + 4, "the song grew past its end, as Graveyard 2 did");
  const safe = safetyOf(val);
  assert.equal(safe.length, 1);
  assert.match(safe[0].label, /^Before a big change \(adds \d+ bars\)$/);
  assert.equal(safe[0].notes, n0, "the copy is the song before the take");
  assert.match(val(`__info.at(-1)`), /Saved a version before this change \(it adds \d+ bars\) — File → Versions… has it/);
  // undo and redo of that take keep no more copies
  run(`editUndoPop(); editRedoPop();`);
  await settle();
  assert.equal(safetyOf(val).length, 1);
});

test("#1371: small edits keep no safety Version; deleting 4 bars and rewriting a quarter of the notes do; none is ever evicted", async () => {
  const {app, run, val} = await graveyardApp();
  run(`noteClipboard = [{ti: 2, dt: 0, d: 240, p: 70, v: 80}]; pasteClipboard(3 * 1920);`);
  await settle();
  assert.deepEqual(safetyOf(val), []);
  assert.equal(val(`safetyReason({tracks: [{notes: [{t: 0, d: 1920, p: 60, v: 80}]}]}, {tracks: [{notes: [{t: 0, d: 1920, p: 60, v: 80}, {t: 1920, d: 240, p: 60, v: 80}]}]}, 1920)`), null, "one bar longer: under the threshold");
  const before = val(`draftDoc()`);
  const cut = {...before, tracks: before.tracks.map(tr => ({...tr, notes: tr.notes.filter(n => n.t < 18 * 1920)}))};
  assert.equal(val(`safetyReason(${JSON.stringify(before)}, ${JSON.stringify(cut)}, 1920)`), "removes 4 bars");
  const moved = {...before, tracks: before.tracks.map(tr => ({...tr, notes: tr.notes.map((n, i) => i < 60 ? {...n, p: n.p + 12} : n)}))};
  assert.match(val(`safetyReason(${JSON.stringify(before)}, ${JSON.stringify(moved)}, 1920)`), /^changes 60 of 17\d notes$/);
  run(`for (let i = 0; i < 25; i++) pushVersion(songKey, "Saved");`);
  run(`{ const now = performance.now(); captureBuf = Array.from({length: 150}, (_, i) => ({at: now - 58000 + i * 386, off: now - 58000 + i * 386 + 60, p: 60 + i % 12, vel: 80, key: "k" + i})); } captureKeep();`);
  await settle();
  run(`for (let i = 0; i < 25; i++) pushVersion(songKey, "Saved");`);
  assert.equal(safetyOf(val).length, 1, "25 later pushes never evict it");
});

// ---- bug 1, Step B (docs/plans/2026-12-12-newer-save-step-b.md)
const draftKeys1 = app => [...app.store.keys()].filter(k => k.endsWith(KEY) && !/^nr\.|recent|lastsong/i.test(k)).sort();
const snap1 = app => Object.fromEntries(draftKeys1(app).map(k => [k, app.store.get(k)]));
const tick = () => new Promise(r => setTimeout(r, 30));

test("Step B: take-newer keeps this device's copy as a safety Version (stamped, unpublished) before anything is removed", async () => {
  const {app, run, val} = await newerSaveApp({dirty: false, pubSig: "published-as-is"});
  app.store.set(`ff1roll-edits-${KEY}`, "[1]");
  await app.run(`loadSongInner("${KEY}")`);
  const vs = val(`readVersionsRaw("${KEY}")`);
  assert.equal(vs.length, 1);
  assert.equal(vs[0].label, "Before the newer save");
  assert.equal(vs[0].safety, 1, "never evicted");
  assert.deepEqual(vs[0].draft.tracks[0].notes.map(n => n.p), [60], "the old music");
  assert.equal(vs[0].draft.savedStamp, 2000000000000, "stamped: Go back is not undone by the next open");
  assert.deepEqual([vs[0].draft.dirty, vs[0].draft.pubSig], [true, null], "unpublished: ● shows and Publish writes it");
  assert.equal(app.store.get(`ff1roll-edits-${KEY}`), undefined);
  assert.ok([...app.store.keys()].some(k => k.startsWith(`ff1roll-retired-edits-${KEY}@`)), "the edits overlay is retired, not deleted");
  assert.equal(val(`song.savedStamp`), 2000000000000);
  assert.match(val(`__info.join("\\n")`), /using the newer save from another device/);
});

test("Step B: dirty + Keep → asked once with gold Keep; the second open asks nothing; the kept draft is unpublished", async () => {
  const {app, val} = await newerSaveApp({dirty: true, keep: true});
  await app.run(`loadSongInner("${KEY}")`);
  assert.equal(val(`__asked.length`), 1);
  assert.match(val(`__asked[0]`), /^NEWER SAVE EXISTS \| .* \| Keep this device's copy \| Use the newer save$/);
  assert.deepEqual(val(`song.tracks[0].notes.map(n => n.p)`), [60], "his copy opens");
  const d = JSON.parse(app.store.get(`ff1roll-draft-${KEY}`));
  assert.deepEqual([d.savedStamp, d.dirty, d.pubSig || null], [2000000000000, true, null]);
  await app.run(`loadSongInner("${KEY}")`);
  assert.equal(val(`__asked.length`), 1, "not asked again");
});

test("Step B: dirty + Use the newer save → the newer music, his copy in Versions, his notes untouched", async () => {
  const {app, val} = await newerSaveApp({dirty: true, keep: false});
  const notesBefore = app.store.get(`ff1roll-notes-${KEY}`);
  await app.run(`loadSongInner("${KEY}")`);
  assert.deepEqual(val(`song.tracks[0].notes.map(n => n.p)`), [60, 64]);
  assert.equal(val(`readVersionsRaw("${KEY}")[0].label`), "Before the newer save");
  assert.equal(app.store.get(`ff1roll-notes-${KEY}`), notesBefore);
});

test("Step B: an unstamped dirty draft asks TWO COPIES DIFFER (it isn't known which is newer)", async () => {
  const {app, val} = await newerSaveApp({dirty: true, savedStamp: 0, keep: true});
  await app.run(`loadSongInner("${KEY}")`);
  assert.match(val(`__asked[0]`), /^TWO COPIES DIFFER \|.*\| Keep this device's copy \| Use the published copy$/);
});

test("Step B: a clean draft with no pubSig (a restored or migrated Version) asks instead of going silently", async () => {
  const {app, val} = await newerSaveApp({dirty: false, keep: true});
  await app.run(`loadSongInner("${KEY}")`);
  assert.equal(val(`__asked.length`), 1);
});

test("Step B: same music → no question, the stamp is adopted, not edited", async () => {
  const {app, val} = await newerSaveApp({dirty: true, draftPs: [60, 64]});
  await app.run(`loadSongInner("${KEY}")`);
  assert.equal(val(`__asked.length`), 0);
  const d = JSON.parse(app.store.get(`ff1roll-draft-${KEY}`));
  assert.deepEqual([d.savedStamp, d.dirty], [2000000000000, false]);
  assert.equal(d.midSig, undefined, "the next Publish writes its own .mid");
});

for (const [name, opts] of [["the header's midHash names another .mid (deploy lag)", {header: {midHash: "1:deadbeef"}}],
                            ["the service worker answered from its cache", {midHeaders: {"X-NR-Fallback": "1"}}]]) {
  test("Step B (B1): " + name + " → the draft opens, nothing adopted, nothing removed", async () => {
    const {app, val} = await newerSaveApp({dirty: true, keep: false, ...opts});
    const before = snap1(app);
    await app.run(`loadSongInner("${KEY}")`);
    assert.equal(val(`__asked.length`), 0);
    assert.deepEqual(val(`song.tracks[0].notes.map(n => n.p)`), [60]);
    assert.deepEqual(snap1(app), before, "store unchanged");
  });
}

test("Step B: the set-aside fails → nothing removed, the draft opens, a line says why", async () => {
  const {app, run, val} = await newerSaveApp({dirty: false, pubSig: "x"});
  run(`pushVersionDoc = async () => false;`);
  const before = snap1(app);
  await app.run(`loadSongInner("${KEY}")`);
  assert.deepEqual(val(`song.tracks[0].notes.map(n => n.p)`), [60]);
  assert.deepEqual(snap1(app), before);
  assert.match(val(`__info.join("\\n")`), /could not be set aside/);
});

test("Step B (H2): an album run keeps the draft, asks nothing, adopts nothing", async () => {
  const {app, run, val} = await newerSaveApp({dirty: true});
  run(`albumRun = {album: "T", list: [], idx: 0, passes: 1, gen: 0};`);
  await app.run(`loadSongInner("${KEY}")`);
  run(`albumRun = null;`);
  assert.equal(val(`__asked.length`), 0);
  assert.equal(JSON.parse(app.store.get(`ff1roll-draft-${KEY}`)).savedStamp, 1000000000000);
});

test("Step B: a v1 file ({saved}) drives the same check", async () => {
  const {app, val} = await newerSaveApp({dirty: true, v1: true});
  await app.run(`loadSongInner("${KEY}")`);
  assert.equal(val(`__asked.length`), 1);
});

test("Step B (B5/H5): loadNotes adopts the stamp only for a song opened from the repo whose .mid is the published one", async () => {
  // repo open, header names the .mid it opened → adopted
  let {app, run, val} = await newerSaveApp({dirty: true});
  run(`localStorage.removeItem("ff1roll-draft-${KEY}"); __pubNotes = JSON.stringify({...JSON.parse(__pubNotes), midHash: midHashOf(__pubMid)});`);
  await app.run(`loadSongInner("${KEY}")`); await app.run(`song.notesReady`); await tick();
  assert.equal(val(`song.savedStamp`), 2000000000000, "matching midHash");
  // header names another .mid → not adopted
  ({app, run, val} = await newerSaveApp({dirty: true, header: {midHash: "1:deadbeef"}}));
  run(`localStorage.removeItem("ff1roll-draft-${KEY}");`);
  await app.run(`loadSongInner("${KEY}")`); await app.run(`song.notesReady`); await tick();
  assert.equal(val(`song.savedStamp || 0`), 0, "mismatching midHash");
  // no midHash: a busted read of the same bytes → adopted
  ({app, run, val} = await newerSaveApp({dirty: true}));
  run(`localStorage.removeItem("ff1roll-draft-${KEY}");`);
  await app.run(`loadSongInner("${KEY}")`); await app.run(`song.notesReady`); await tick();
  assert.equal(val(`song.savedStamp`), 2000000000000, "no midHash, verified read");
  // a draft open adopts nothing in loadNotes (the open-time check owns the stamp)
  ({app, run, val} = await newerSaveApp({dirty: true, savedStamp: 3000000000000}));
  await app.run(`loadSongInner("${KEY}")`); await app.run(`song.notesReady`); await tick();
  assert.equal(val(`song.savedStamp`), 3000000000000);
  run(`song.savedStamp = 1; loadNotes();`); await app.run(`song.notesReady`); await tick();
  assert.equal(val(`song.savedStamp`), 1, "draft open: loadNotes leaves the base alone");
});

test("Step B (B2): Publish writes the .mid's hash into the header, and refuses over another device's newer, different publish", async () => {
  const {app, run} = await folderApp();
  const K = "albums/t/ds-guard.mid";
  app.run(`localStorage.setItem(draftStoreKey(${JSON.stringify(K)}), "{}");
           setSong({ppq: 480, timesig: [4, 4], tempos: [{tick: 0, usq: 500000}], tracks: [{name: "lead", notes: [{t: 0, d: 480, p: 60, v: 80}]}]}, ${JSON.stringify(K)});`);
  await app.run(`song.notesReady`);
  run(`song.tracks[0].notes[0].v = 90; saveDraft();`);
  await app.run(`publishSong(${JSON.stringify(K)}, ghHeaders("folder"), () => {})`);
  const head = JSON.parse(await folderTxt(app, K.replace(/\.mid$/, ".rollnotes.json")));
  const midHash = await app.run(`folderRead(${JSON.stringify(K)}).then(f => f.arrayBuffer()).then(b => midHashOf(b))`);
  assert.equal(head.midHash, midHash, "header names the .mid it wrote");
  // another device publishes different music, newer
  await putPublished(app, K, [{t: 0, d: 480, p: 72, v: 80}], []);
  await app.run(`folderWrite(${JSON.stringify(K.replace(/\.mid$/, ".rollnotes.json"))}, __v2([], 9000000000000))`);
  run(`song.tracks[0].notes[0].v = 100; saveDraft();`);
  await assert.rejects(app.run(`publishSong(${JSON.stringify(K)}, ghHeaders("folder"), () => {})`), /another device published a newer save/);
  assert.deepEqual((await folderMid(app, K)).tracks[0].notes.map(n => n.p), [72], "the newer publish stands");
  // the same music published newer → allowed
  await putPublished(app, K, [{t: 0, d: 480, p: 60, v: 100}], []);
  await app.run(`folderWrite(${JSON.stringify(K.replace(/\.mid$/, ".rollnotes.json"))}, __v2([], 9000000000001))`);
  await app.run(`publishSong(${JSON.stringify(K)}, ghHeaders("folder"), () => {})`);
});

test("Step B: Go back to 'Before the newer save', reopen → his copy stays (stamped, unpublished), no question", async () => {
  const {app, run, val} = await newerSaveApp({dirty: false, pubSig: "published-as-is"});
  await app.run(`loadSongInner("${KEY}")`);
  assert.deepEqual(val(`song.tracks[0].notes.map(n => n.p)`), [60, 64], "setup: the newer save opened");
  run(`appConfirm = async () => true;`);
  await app.run(`goBackToVersion("${KEY}", readVersions("${KEY}").findIndex(v => v.label === "Before the newer save"))`);
  assert.deepEqual(val(`song.tracks[0].notes.map(n => n.p)`), [60], "his copy is back");
  run(`__asked = []; appConfirm = async (t) => { __asked.push(t); return false; };`);
  await app.run(`loadSongInner("${KEY}")`);
  assert.equal(val(`__asked.length`), 0);
  assert.deepEqual(val(`song.tracks[0].notes.map(n => n.p)`), [60], "the next open does not undo the go-back");
  const d = JSON.parse(app.store.get(`ff1roll-draft-${KEY}`));
  assert.deepEqual([d.savedStamp, d.dirty], [2000000000000, true]);
});

// ---- Newer-save follow-ups (to-do #829; the accepted risks of
// docs/plans/2026-12-12-newer-save-step-b.md) ----
const wait = (app, ms = 20) => new Promise(r => setTimeout(r, ms)); // real time: the app's own clock is the harness's fake one
const KEY2 = "albums/t/ds-newer2.mid";

test("follow-up 1: a second newer-save sheet waits for the first — both opens are asked and both finish (the first promise was orphaned)", async () => {
  const {app, run, val} = await newerSaveApp({dirty: true, realConfirm: true}); // the real sheet (chrome.js)
  run(`localStorage.setItem("ff1roll-draft-${KEY2}", localStorage.getItem("ff1roll-draft-${KEY}"));
       globalThis.__done = [];
       globalThis.__sheet = () => document.getElementById("confirmsheet").classList.contains("on") ? document.getElementById("cfBody").textContent : null;
       loadSongInner("${KEY}").then(() => __done.push("first"));`);
  for (let i = 0; i < 50 && !val(`__sheet()`); i++) await wait(app);
  assert.match(val(`__sheet()`), /Ds Newer after/, "setup: the first song's sheet is up");
  run(`loadSongInner("${KEY2}").then(() => __done.push("second"));`);
  await wait(app, 100);
  assert.match(val(`__sheet()`), /Ds Newer after/, "the sheet still asks about the first song");
  run(`document.getElementById("cfOk").onclick();`); // Keep, for the first song
  for (let i = 0; i < 50 && !/Ds Newer2 after/.test(val(`__sheet()`) || ""); i++) await wait(app);
  assert.deepEqual(val(`__done`), ["first"], "the first open finished on its own answer");
  assert.match(val(`__sheet()`), /Ds Newer2 after/, "then the second song is asked");
  run(`document.getElementById("cfOk").onclick();`);
  for (let i = 0; i < 50 && val(`__done.length`) < 2; i++) await wait(app);
  assert.deepEqual(val(`__done`), ["first", "second"]);
  assert.equal(val(`__sheet()`), null, "the sheet is down");
  for (const k of [KEY, KEY2]) assert.equal(JSON.parse(app.store.get("ff1roll-draft-" + k)).savedStamp, 2000000000000, k + ": kept knowingly, asked once");
});

// the same notes, but the published copy carries a pitch bend the draft does not
const BEND = `[{t: 0, ch: 0, c: "pb", v: 2048}, {t: 240, ch: 0, c: "pb", v: 0}]`;
async function soundApp(opts, pubCtl = BEND, draftCtl = null) {
  const ctx = await newerSaveApp({draftPs: [60, 64], ...opts});
  ctx.run(`__pubMid = writeMidi({ppq: 480, timesig: [4, 4], tempos: [{tick: 0, usq: 500000}],
             tracks: [{name: "lead", ${pubCtl ? `ctl: ${pubCtl}, ` : ""}notes: [{t: 0, d: 480, p: 60, v: 80}, {t: 480, d: 480, p: 64, v: 80}]}]});
           ${draftCtl ? `{ const d = JSON.parse(localStorage.getItem("ff1roll-draft-${KEY}")); d.tracks[0].ctl = ${draftCtl}; localStorage.setItem("ff1roll-draft-${KEY}", JSON.stringify(d)); }` : ""}`);
  return ctx;
}

test("follow-up 2: a newer publish that changed only a controller is not 'same music' — a clean draft takes the newer save, its copy kept", async () => {
  const {app, val} = await soundApp({dirty: false, pubSig: "published-as-is"});
  await app.run(`loadSongInner("${KEY}")`);
  assert.equal(val(`__asked.length`), 0);
  assert.deepEqual(val(`(song.tracks[0].ctl || []).map(e => [e.t, e.c, e.v])`), [[0, "pb", 2048], [240, "pb", 0]], "the newer save's bend is what opens");
  const vs = val(`readVersionsRaw("${KEY}")`);
  assert.equal(vs.length, 1); assert.equal(vs[0].label, "Before the newer save");
  assert.equal(vs[0].draft.tracks[0].ctl, undefined, "this device's copy, as it was");
});

test("follow-up 2: a dirty draft that differs only in a controller is asked, never marked 'not edited'", async () => {
  const {app, val} = await soundApp({dirty: true, keep: true}, null, BEND); // his unpublished bend; the newer publish has none
  await app.run(`loadSongInner("${KEY}")`);
  assert.equal(val(`__asked.length`), 1, "asked");
  const d = JSON.parse(app.store.get(`ff1roll-draft-${KEY}`));
  assert.equal(d.dirty, true, "his bend still counts as unpublished");
  assert.equal(d.tracks[0].ctl.length, 2);
});

test("follow-up 2: the same notes AND the same controllers → no question, the stamp is adopted (no false alarm)", async () => {
  const {app, val} = await soundApp({dirty: true}, BEND, BEND);
  await app.run(`loadSongInner("${KEY}")`);
  assert.equal(val(`__asked.length`), 0);
  const d = JSON.parse(app.store.get(`ff1roll-draft-${KEY}`));
  assert.deepEqual([d.savedStamp, d.dirty], [2000000000000, false]);
  assert.equal(val(`readVersionsRaw("${KEY}").length`), 0);
});

test("follow-up 2: a draft made from a real capture's published .mid (controllers, envelopes, duties) is the same music as that .mid", async () => {
  const app = await createApp();
  for (const f of ["albums/nes/final-fantasy-i/songs/shop.mid", "albums/nes/super-mario-bros-3/track-01.mid"]) {
    app.context.__bytes = new Uint8Array(readFileSync(new URL("../" + f, import.meta.url)));
    const r = JSON.parse(app.run(`(() => { const ab = __bytes.buffer.slice(__bytes.byteOffset, __bytes.byteOffset + __bytes.byteLength);
      const pub = parseMidi(ab), d = {ppq: pub.ppq, tracks: JSON.parse(JSON.stringify(draftTracks(parseMidi(ab).tracks)))};
      const same = auditSameMusic(d, pub);
      const t = d.tracks.find(tr => tr.notes.some(n => n.duty !== undefined || n.env)) || d.tracks[0];
      const n = t.notes.find(n => n.duty !== undefined) || t.notes[0];
      n.duty = n.duty === 2 ? 1 : 2; // one note's pulse duty: not a note the notes compare sees
      const after = auditSameMusic(d, pub);
      return JSON.stringify({same: same.same, sound: same.sound, after: after.same, notesDiff: after.diff.tracks.length}); })()`));
    assert.deepEqual([r.same, r.sound], [true, []], f + ": no false alarm");
    assert.deepEqual([r.after, r.notesDiff], [false, 0], f + ": a changed duty is a difference the notes compare alone does not see");
  }
});

test("follow-up 2: Publish refuses over another device's newer publish that differs only in a controller; the Publish sheet's compare names it", async () => {
  const {app, val} = await soundApp({dirty: true});
  const d = app.store.get(`ff1roll-draft-${KEY}`);
  await assert.rejects(app.run(`newerSaveGuard("${KEY}", ${d})`), /another device published a newer save/);
  const cmp = JSON.parse(await app.run(`pubCompareDraft("${KEY}", ${d}).then(r => JSON.stringify(r))`));
  assert.equal(cmp.same, false);
  assert.match(cmp.text, /controllers/);
  assert.equal(app.store.get(`ff1roll-draft-${KEY}`), d, "the compare marked nothing");
});

test("follow-up 3: an 'assumed' legacy chopped draft that IS the newer publish's view is not asked about — the whole published song opens, his copy kept", async () => {
  const {app, run, val} = await folderApp();
  const K = "albums/t/ds-assumed.mid", chop = [{at: [3, 1], text: "chop: start"}, {at: [7, 1], text: "chop: end"}];
  await putPublished(app, K, VIEW37, chop); // an older build published the view itself (review M3)
  run(`localStorage.setItem(draftStoreKey(${JSON.stringify(K)}), ${JSON.stringify(JSON.stringify(LEGACY_VIEW))});`);
  await app.run(`loadSongInner(${JSON.stringify(K)})`); await app.run(`song.notesReady`);
  assert.equal((await draftOf(app, K)).whole, "assumed", "setup: evidence unknown");
  // another device publishes the WHOLE song, same music, same chop
  await app.run(`folderWrite(${JSON.stringify(K)}, __mid(${JSON.stringify(EIGHT)}))`);
  await app.run(`folderWrite(${JSON.stringify(K.replace(/\.mid$/, ".rollnotes.json"))}, __v2(${JSON.stringify(chop)}, 9))`);
  run(`globalThis.__asked = 0; appConfirm = async () => { __asked++; return true; }; __info.length = 0;`); // true = the gold "Keep this device's copy"
  await app.run(`loadSongInner(${JSON.stringify(K)})`); await app.run(`song.notesReady`);
  assert.equal(val(`__asked`), 0, "nothing to choose: his copy is exactly the published song's view");
  assert.deepEqual(val(`song.rawNotes[0].filter(n => !n.gone).map(n => [n.t, n.p])`), EIGHT.map(n => [n.t, n.p]), "the whole song is open");
  assert.deepEqual(val(`song.tracks[0].notes.filter(n => !n.gone).map(n => [n.t, n.p])`), VIEW37.map(n => [n.t, n.p]), "and he sees the same view");
  const vs = val(`readVersionsRaw(${JSON.stringify(K)})`).filter(v => v.label === "Before the newer save");
  assert.equal(vs.length, 1, "his copy is in Versions");
  assert.match(val(`__info.join("|")`), /using the newer save/);
});

// ---- Pickup follow-up (review C2, to-do #829): under a start chop an anchor
// before the cut is held at the view's start, so its place in the FILE cannot
// be worked back from memory — a delete or an edit of such a published entry
// wrote a tombstone that matched nothing, and the entry came back on reload
// (and went out again with the next Publish).
test("C2 follow-up: a PUBLISHED meter deleted under his start chop stays deleted on reload; Publish builds the same list", async () => {
  const {app, run, val} = await c2App([{at: [1, 1], type: "timesig", timesig: "3/4"}, ...CHORDS]);
  run(chopAt(2));
  run(del(`n => n.tsdir`));
  const mem = val(c2Layer);
  assert.deepEqual(mem.ts, [4, 4], "setup: the meter is removed");
  assert.deepEqual(JSON.parse(await app.run(c2NotOpen)), mem.list, "annotationsFor (what Publish writes) equals memory");
  await c2Reload(app);
  assert.deepEqual(val(c2Layer), mem, "reloaded: still removed, anchors equal");
});

test("C2 follow-up: a published chord hidden by his start chop, deleted → stays gone on reload; undo brings it back once", async () => {
  const {app, run, val} = await c2App(CHORDS);
  run(chopAt(3)); // C (bar 2) is before the cut
  const chopped = val(c2Layer);
  run(del(`n => n.text === "C"`));
  const mem = val(c2Layer);
  assert.equal(mem.list.filter(j => j.includes('"chord":"C"')).length, 0, "setup: deleted");
  await c2Reload(app);
  assert.deepEqual(val(c2Layer), mem, "the deleted chord stays gone");
  run(del(`n => n.text === "G"`)); run(`editUndoPop();`);
  await c2Reload(app);
  assert.deepEqual(val(c2Layer), mem, "an undone delete after the reload: G is back once, C still gone");
  assert.equal(chopped.list.length, mem.list.length + 1);
});

test("C2 follow-up: a published note hidden by his start chop, re-typed → one note after reload, not the old one beside it", async () => {
  const {app, run, val} = await c2App([...CHORDS, {at: [1, 3], text: "intro idea"}]);
  run(chopAt(3));
  run(`openEditor(rollnotes.find(n => n.text === "intro idea")); document.getElementById("ntext").value = "intro idea, kept"; ${tap("nsave")}`);
  const mem = val(c2Layer);
  assert.equal(mem.list.filter(j => j.includes("intro idea")).length, 1, "setup: one note, re-typed");
  await c2Reload(app);
  assert.deepEqual(val(c2Layer), mem);
});

// ---- Annotations before a start chop keep their place (to-do #848,
// night-roll#19, docs/plans/2026-12-16-start-chop-held-annotations.md). The
// clamp to the view's start lost the place and the length; the entry now
// carries its true place (`held`) beside the clamped anchors older builds read.
// Publish here = what publishSong does with the annotations: the strict merge,
// the writer, markPublished; the stubbed fetch then serves the pushed bytes.
const c2Publish = stamp => `annotationsFor("${C2KEY}", {strict: true}).then(ns => { const c = serializeNotesList(ns, 4, "ds-c2", ${stamp}); __pubNotes = c; markPublished("${C2KEY}", ${stamp}, c, {keepDraft: true}); return c; })`;
const placeOf = text => `(n => n && [n.b1, n.q1 || 1, n.b2, n.q2, n.until || null])(rollnotes.find(n => n.text === ${JSON.stringify(text)}))`;
const unchop = del(`n => n.chopdir === "start"`);

test("#19 AC1: chord at 2.1 to 2.4, chop start at bar 3, Publish, remove the chop → the chord is at 2.1 to 2.4", async () => {
  const {app, run, val} = await c2App(CHORDS);
  run(chopAt(3));
  assert.equal(val(`chopS`), 3840, "setup: chopped at bar 3");
  const file = await app.run(c2Publish(9));
  const c = JSON.parse(file).notes.find(e => e.chord === "C");
  assert.deepEqual([c.at, c.to], [[1, 1], [1, 1]], "older builds still read it at the view's start, as today");
  assert.deepEqual(c.held, {place: [4, 8], as: [8, 9]}, "and the file carries its true place: quarter notes 4 to 8 = bar 2");
  assert.equal(JSON.parse(file).version, 2, "no version bump: an older build is not locked out");
  await c2Reload(app);
  run(unchop);
  assert.equal(val(`chopS`), 0, "setup: chop removed");
  assert.deepEqual(val(placeOf("C")), [2, 1, 2, 4, null], "C is back at 2.1 to 2.4 (was 3.1 to 3.1)");
  assert.deepEqual(val(placeOf("G")), [4, 3, 5, 2, null], "a chord in the view shifts as always");
  assert.deepEqual(val(placeOf("a synced note")), [6, 1, null, null, null]);
  const after = await app.run(c2Publish(10));
  assert.ok(!after.includes('"held"'), "nothing waits once the chop is gone");
  assert.deepEqual(JSON.parse(after).notes.find(e => e.chord === "C").at, [2, 1]);
});

test("#19 AC2: an unpublished note made before the cut keeps its place through a reload", async () => {
  const {app, run, val} = await c2App([]);
  run(`rollnotes.push(resolveNote({b1: 2, q1: 3, b2: null, q2: null, text: "mine", added: true}));
       rollnotes.push(resolveNote({b1: 1, q1: 1, b2: 2, q2: 2, text: "Intro", section: true, added: true})); finalizeNotes(); saveLocalNotes();`);
  run(chopAt(3));
  const stored = val(`JSON.parse(songLS.getItem("ff1roll-notes-${C2KEY}"))`).find(n => n.text === "mine");
  assert.deepEqual([stored.b1, stored.q1], [1, 1], "stored at the view's start, as an older tab reads it");
  assert.deepEqual(stored.extra.held, {place: [6, null], as: [8, null]}, "with its true place, in the one field an older tab's store keeps");
  await c2Reload(app);
  assert.equal(val(`chopS`), 3840, "setup: still chopped after the reload");
  await c2Reload(app);
  run(unchop);
  assert.deepEqual(val(placeOf("mine")), [2, 3, null, null, null], "back at 2.3 (was 3.1)");
  assert.deepEqual(val(placeOf("Intro")), [1, 1, 2, 2, null], "a section wholly before the cut: its bars and its length");
  await c2Reload(app);
  assert.deepEqual(val(placeOf("mine")), [2, 3, null, null, null], "and it stays there");
});

test("#19: published chords under an UNPUBLISHED start chop: reload, then Publish, then remove the chop → every place and length", async () => {
  const list = [...CHORDS, {at: [1, 1], to: [3, 2], type: "section", label: "Intro"}, {at: [2, 2.5], to: [2, 3], until: [2, 3.5], type: "chord", chord: "Am"}, {at: [1, 1], type: "tempo", bpm: 90}];
  const {app, run, val} = await c2App(list);
  const before = val(c2Layer).list;
  run(chopAt(3));
  const mem = val(c2Layer);
  await c2Reload(app);
  assert.deepEqual(val(c2Layer), mem, "the reload re-expresses the file into the same list, true places included");
  assert.deepEqual(JSON.parse(await app.run(c2NotOpen)), mem.list, "annotationsFor (what Publish writes) equals memory");
  await app.run(c2Publish(9));
  await c2Reload(app);
  assert.deepEqual(val(c2Layer), mem, "after Publish and a reload: the same list");
  run(reBar(3, 4)); run(reBar(4, 4));
  run(unchop);
  const back = val(c2Layer).list.map(j => JSON.parse(j));
  const want = before.map(j => JSON.parse(j));
  for (const w of want) {
    const g = back.find(e => (e.chord || e.label || e.text || e.bpm) === (w.chord || w.label || w.text || w.bpm) && e.type === w.type);
    assert.deepEqual([g.at, g.to && (g.to.length === 1 ? [g.to[0], 4] : g.to), g.until, g.held], [w.at, w.to && (w.to.length === 1 ? [w.to[0], 4] : w.to), w.until, undefined], JSON.stringify(w));
  }
});

test("#19: a held place counts only while the entry sits where the clamp put it; a stamp at the view's start deletes nothing", async () => {
  const {app, run, val} = await c2App([{at: [3, 1], type: "chop", chop: "start"},
    {at: [1, 1], to: [1, 1], type: "chord", chord: "C", held: {place: [4, 8], as: [8, 9]}},
    {at: [1, 3], to: [1, 3], type: "chord", chord: "F", held: {place: [4, 8], as: [8, 9]}}, // an older build moved it after the clamp: its own anchors are its place
    {at: [1, 1], text: "odd", held: "soon"}]); // not ours: an unknown field, carried
  assert.equal(val(`rollnotes.filter(n => isWaiting(n)).map(n => n.text).join()`), "C");
  run(`(() => { const f = {b1: 1, q1: 1, b2: 1, q2: 1, text: "E", chord: true, added: true}; dropSupersededBy(f); rollnotes.push(resolveNote(f)); finalizeNotes(); saveLocalNotes(); })()`);
  assert.ok(val(`rollnotes.some(n => n.text === "C")`), "a chord stamped on the view's first beat does not replace the one waiting there");
  run(`openGapShift(0, barTicks()); rollnotes.forEach(resolveNote); finalizeNotes();`); // insert a bar at the view's start
  assert.deepEqual(val(placeOf("C")), [1, 1, 1, 1, null], "a bar edit in the view leaves the waiting chord alone");
  run(`closeGap(0, barTicks()); rollnotes.forEach(resolveNote); finalizeNotes();`);
  assert.ok(val(`JSON.stringify(noteToJSON(rollnotes.find(n => n.text === "odd")))`).includes('"held":"soon"'));
  run(unchop);
  assert.deepEqual(val(placeOf("C")), [2, 1, 2, 4, null], "C returns to bar 2");
  assert.deepEqual(val(placeOf("F")), [3, 3, 3, 3, null], "the stale place is not applied");
  assert.deepEqual(val(placeOf("E")), [3, 1, 3, 1, null]);
});

test("#19 AC5: the shared fixture (native reads and writes the same bytes) round-trips, and a file without held is unchanged", async () => {
  const app = await createApp();
  const text = readFileSync(new URL("./fixtures/held.rollnotes.json", import.meta.url), "utf8");
  assert.equal(await app.run(`serializeNotesList(parseRollnotes(${JSON.stringify(text)}), 4, "held")`), text);
  const plain = JSON.stringify({format: "night-roll-annotations", version: 2, notes: CHORDS});
  assert.ok(!app.run(`serializeNotesList(parseRollnotes(${JSON.stringify(plain)}), 4, "t")`).includes("held"));
});

test("#19 AC3: the two-tap warning says what happens to annotations before the new start", async () => {
  const {run, val} = await c2App(CHORDS);
  run(`openEditor(null, "chop"); document.getElementById("nchopmode").value = "start"; document.getElementById("nb1").value = "3"; setBeatPair("nq1", "ns1", 1); document.getElementById("nsave").click();`);
  assert.equal(val(`document.getElementById("nstatus").textContent`),
    "⚠ Chop the song start here? Bars renumber and 3 annotation(s) shift to keep their musical positions; any before the new start wait at the start of the view and return to their own bars when the chop is removed. Tap Save again to confirm.");
});

test("#19 AC4: an annotation-only Publish merges another device's newer save, and refuses a read it cannot trust", async () => {
  const {app, run} = await c2App(CHORDS);
  const v2 = (stamp, notes) => JSON.stringify({format: "night-roll-annotations", version: 2, stamp, notes});
  // this device published a minute ago (the deploy-lag bridge), then another device published a newer list
  run(`localStorage.setItem("ff1roll-lastsync-${C2KEY}", JSON.stringify({t: Date.now(), text: ${JSON.stringify(v2(5, CHORDS))}}));
       __pubNotes = ${JSON.stringify(v2(9, [...CHORDS, {at: [7, 1], text: "theirs"}]))};
       rollnotes.push(resolveNote({b1: 8, q1: 1, b2: null, q2: null, text: "mine", added: true})); finalizeNotes(); saveLocalNotes();`);
  const merged = JSON.parse(await app.run(`annotationsFor("${C2KEY}", {strict: true}).then(ns => JSON.stringify({b: ns.baseStamp, t: ns.map(n => n.text)}))`));
  assert.ok(merged.t.includes("theirs") && merged.t.includes("mine"), "the newer save is the base of the merge (the bridge hid it: 'theirs' was overwritten)");
  assert.equal(merged.b, 9, "and its stamp is what the write is checked against");
  // a cache stand-in (sw.js marks it) may hide a newer save: refused, in the music guard's words
  run(`globalThis.__f0 = fetch; fetch = async (u) => { const r = await __f0(u); return String(u).includes("rollnotes") ? {...r, headers: {get: k => k === "X-NR-Fallback" ? "1" : null}} : r; };`);
  await assert.rejects(app.run(`annotationsFor("${C2KEY}", {strict: true})`), /couldn't check for a newer save from another device — try again/);
  // a failed read is not "no annotations yet" (Publish wrote his additions alone over the published list)
  run(`fetch = async (u) => String(u).includes("rollnotes") ? {ok: false, status: 503, text: async () => ""} : __f0(u);`);
  await assert.rejects(app.run(`annotationsFor("${C2KEY}", {strict: true})`), /couldn't check for a newer save/);
  run(`fetch = async (u) => { if (String(u).includes("rollnotes")) throw new TypeError("Load failed"); return __f0(u); };`);
  await assert.rejects(app.run(`annotationsFor("${C2KEY}", {strict: true})`), /couldn't check for a newer save/);
  assert.equal(await app.run(`annotationsFor("${C2KEY}").then(ns => ns.length)`), 1, "other readers are as before: a failed read is his local notes alone");
  // a song never published is still publishable
  run(`fetch = async (u) => String(u).includes("rollnotes") ? {ok: false, status: 404, text: async () => ""} : __f0(u);`);
  assert.equal(await app.run(`annotationsFor("${C2KEY}", {strict: true}).then(ns => ns.baseStamp)`), 0);
  // the write: the repo's own copy is newer than what was merged (the site lags it) → refuse, on the 409 retry too
  run(`globalThis.__puts = 0; fetch = async (u, o) => {
         if (o && o.method === "PUT") { __puts++; return {ok: true, status: 200}; }
         return {ok: true, status: 200, json: async () => ({sha: "abc", content: btoa(${JSON.stringify(v2(12, []))})})};
       };`);
  await assert.rejects(app.run(`putRollnotes("albums/t/ds-c2.rollnotes.json", "{}", {}, 9)`), /a newer save was published a moment ago — try Publish again in a few minutes/);
  assert.equal(app.run(`__puts`), 0, "nothing was written");
  await app.run(`putRollnotes("albums/t/ds-c2.rollnotes.json", "{}", {}, 12)`);
  assert.equal(app.run(`__puts`), 1, "the copy that was merged is the one replaced: written");
});
