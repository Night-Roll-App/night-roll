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

test("bug 2 (plan §2 test 3): a chopped composition's view survives reopen, edit, reopen", {todo: "bug 2 not fixed yet: the draft stores the chopped view and every reopen carves it again"}, async () => {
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
async function newerSaveApp({dirty}) {
  const app = await createApp();
  const run = c => app.run(c), val = c => JSON.parse(app.run(`JSON.stringify(${c})`));
  // the published copy (another device): two notes, stamp S2
  run(`globalThis.__pubMid = writeMidi({ppq: 480, timesig: [4, 4], tempos: [{tick: 0, usq: 500000}],
         tracks: [{name: "lead", notes: [{t: 0, d: 480, p: 60, v: 80}, {t: 480, d: 480, p: 64, v: 80}]}]});
       globalThis.__pubNotes = JSON.stringify({format: "night-roll-annotations", version: 2, stamp: 2000000000000,
         notes: [{b1: 1, q1: 1, b2: null, q2: null, text: "section: A"}]});
       globalThis.__asked = [];
       appConfirm = async (title) => { __asked.push(title); return false; }; /* Keep */
       fetch = async (url) => {
         const u = String(url);
         if (/\\.rollnotes\\.json/.test(u)) return {ok: true, status: 200, text: async () => __pubNotes};
         if (/\\.mid(\\?|$)/.test(u)) { const b = __pubMid; const ab = b.buffer ? b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength) : b; return {ok: true, status: 200, arrayBuffer: async () => ab}; }
         return {ok: false, status: 404, text: async () => ""};
       };
       localStorage.setItem("ff1roll-draft-${KEY}", JSON.stringify({savedStamp: 1000000000000, dirty: ${dirty}, ppq: 480, timesig: [4, 4],
         tempos: [{tick: 0, usq: 500000}], tracks: [{name: "lead", notes: [{t: 0, d: 480, p: 60, v: 80}]}]}));
       localStorage.setItem("ff1roll-notes-${KEY}", JSON.stringify([{b1: 2, q1: 1, b2: null, q2: null, text: "his unpublished note"}]));`);
  return {app, run, val};
}

test("bug 1: a dirty draft older than a v2 publish asks NEWER SAVE instead of opening silently", {todo: "bug 1 not fixed yet: loadSongInner reads v1 `saved`, a v2 file's stamp reads as 0"}, async () => {
  const {app, run, val} = await newerSaveApp({dirty: true});
  await app.run(`loadSongInner("${KEY}")`);
  assert.equal(val(`__asked.length`), 1, "the newer-save sheet is shown once");
  assert.match(val(`__asked[0]`), /NEWER SAVE/);
});

test("bug 1: a clean draft older than a v2 publish with different music opens the newer music and keeps his unpublished annotations", {todo: "bug 1 not fixed yet: the stale draft opens over the newer publish"}, async () => {
  const {app, run, val} = await newerSaveApp({dirty: false});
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
