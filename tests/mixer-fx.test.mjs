// Mixer effects (night-roll#62, docs/plans/2026-12-21-mixer-fx.md): per-track reverb send and 3-band EQ on the
// track: annotation, the master's reverb size and limiter switch on one mix: annotation. This file is the vm half of
// the plan's Done-test: the format (T3), undo (T4), captures (T12), read-only songs (T13), the graph wiring with a
// node spy, the export's length and limiter, Versions carrying tombstones (R3), the Mixer's controls (T1) and the
// Ask action (T15). Sound is measured in tests/e2e/mixer-fx.spec.mjs (headless Chromium, OfflineAudioContext).
// Songs are scratch keys made here, never one of his.
import nodeTest from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createApp } from "./harness.mjs";

const app = await createApp();
const run = (c) => app.run(c);
const val = (c) => JSON.parse(run(`JSON.stringify(${c})`));
const test = nodeTest;
const OWN = "albums/compositions/nightroll/fx-scratch.mid"; // a scratch composition with a local draft: yours, editable
const PUB = "albums/compositions/nightroll/fx-published.mid"; // published, no local copy here: heard, read-only
const CAP = "albums/imports/fx-capture.mid"; // a capture: effects never apply

function installSong(key = OWN, {draft = true, notes = []} = {}) {
  run(`
    S.song = {ppq: 480, timesig: [4, 4], tempos: [{tick: 0, usq: 500000, sec: 0}],
      tracks: [{name: "lead", voice: "square", notes: [{t: 0, d: 480, p: 60, v: 100}]}, {name: "bass", voice: "square", notes: [{t: 0, d: 480, p: 36, v: 100}]}]};
    S.song.rawNotes = null; S.chopS = 0; S.chopE = null; S.appliedChop = null;
    S.songKey = ${JSON.stringify(key)};
    if (${draft}) localStorage.setItem("ff1roll-draft-" + S.songKey, "{}"); else localStorage.removeItem("ff1roll-draft-" + S.songKey);
    S.trackState = S.song.tracks.map(() => ({muted: false, solo: false}));
    S.editUndo = []; S.editRedo = []; S.playCursor = 0; S.editingNote = null; S.selTrack = 0;
    S.rollnotesReadOnly = false; S.rollnotesLockReason = null;
    localStorage.removeItem(notesStoreKey()); localStorage.removeItem(tombKey());
    S.rollnotes = deriveNoteTypes(${JSON.stringify(notes)}).map(resolveNote); finalizeNotes();
  `);
}
function teardown() {
  run(`localStorage.removeItem("ff1roll-draft-" + S.songKey); localStorage.removeItem(notesStoreKey()); localStorage.removeItem(tombKey());
       S.rollnotes = []; finalizeNotes(); S.songKey = null;`);
}
const dirText = (name) => val(`(S.rollnotes.find(n => n.trackdir && n.trackdir.name === ${JSON.stringify(name)}) || {}).text || null`);
const mixText = () => val(`(S.rollnotes.find(n => n.mixdir) || {}).text || null`);

// every node the app makes, with its connections (targeted disconnect honoured), on a fresh master
function spyAudio() {
  run(`
    ensureAudio(); S.trackGains = []; S.trackPanners = []; S.reverbBus = new WeakMap(); S.fxMaster = new WeakMap();
    const M = ["createGain", "createStereoPanner", "createBiquadFilter", "createConvolver", "createWaveShaper", "createDynamicsCompressor", "createOscillator"];
    if (!globalThis.__fxReal) { globalThis.__fxReal = {}; for (const m of M) __fxReal[m] = S.audio[m].bind(S.audio); }
    globalThis.__nodes = [];
    const wrap = (kind, mk) => (...a) => {
      const n = mk(...a); n._k = kind; n._id = kind + __nodes.length; n._conn = [];
      n.connect = x => { n._conn.push(x); return x; };
      n.disconnect = x => { n._conn = x === undefined ? [] : n._conn.filter(c => c !== x); };
      __nodes.push(n); return n; };
    const kinds = {createGain: "gain", createStereoPanner: "pan", createBiquadFilter: "biquad", createConvolver: "conv", createWaveShaper: "shaper", createDynamicsCompressor: "comp", createOscillator: "osc"};
    for (const m of M) S.audio[m] = wrap(kinds[m], __fxReal[m]);
    S.audio.destination = {_id: "dest", _k: "dest", connect() {}, disconnect() {}};
    ({master: S.master, limiter: S.limiter} = masterChain(S.audio));
    __nodes.length = 0; // count only what the song builds
  `);
}
function spyOff() { run(`for (const m of Object.keys(__fxReal)) S.audio[m] = __fxReal[m]; S.trackGains = []; S.trackPanners = []; S.reverbBus = new WeakMap(); S.fxMaster = new WeakMap(); ({master: S.master, limiter: S.limiter} = masterChain(S.audio));`); }
const kindsMade = () => val(`__nodes.map(n => n._k)`);
const ids = (expr) => val(`(${expr}).map(x => x && x._id)`);

test("T3 format: rev/eq on track: and the mix: entry round-trip text ↔ directive ↔ JSON; parsers clamp; defaults write nothing; the fields are known", () => {
  installSong();
  try {
    // text → directive → text
    const p = val(`parseRollnotes("[1.1]\\ntrack: lead voice=square vol=0.8 rev=0.35 eq=-3,0,4.5\\n\\n[1.1]\\nmix: revsize=2.4 limiter=1").map(n => [n.text, n.trackdir || null, n.mixdir || null])`);
    assert.deepEqual(p[0], ["track: lead voice=square vol=0.8 rev=0.35 eq=-3,0,4.5", {name: "lead", voice: "square", vol: 0.8, rev: 0.35, eq: [-3, 0, 4.5]}, null]);
    assert.deepEqual(p[1], ["mix: revsize=2.4 limiter=1", null, {revsize: 2.4, limiter: true}]);
    // → JSON and back
    assert.equal(run(`JSON.stringify(noteToJSON(parseRollnotes("[1.1]\\ntrack: lead vol=0.8 rev=0.35 eq=-3,0,4.5")[0]))`), '{"at":[1,1],"type":"track","track":"lead","vol":0.8,"rev":0.35,"eq":[-3,0,4.5]}');
    assert.equal(run(`JSON.stringify(noteToJSON(parseRollnotes("[1.1]\\nmix: revsize=2.4 limiter=1")[0]))`), '{"at":[1,1],"type":"mix","revsize":2.4,"limiter":true}');
    const doc = JSON.stringify({format: "night-roll-annotations", version: 2, song: "fx", notes: [
      {at: [1, 1], type: "track", track: "lead", rev: 0.35, eq: [-3, 0, 4.5]}, {at: [1, 1], type: "mix", revsize: 2.4, limiter: true}]});
    assert.deepEqual(val(`parseRollnotesJSON(${JSON.stringify(doc)}).map(n => [n.text, n.extra || null])`),
      [["track: lead rev=0.35 eq=-3,0,4.5", null], ["mix: revsize=2.4 limiter=1", null]], "no field rides on n.extra: all four are known");
    // clamps
    assert.deepEqual(val(`parseRollnotes("[1.1]\\ntrack: lead rev=7 eq=-40,0.3,99")[0].trackdir`), {name: "lead", rev: 1, eq: [-12, 0.5, 12]});
    assert.deepEqual(val(`parseRollnotes("[1.1]\\ntrack: lead rev=-1 eq=1,2")[0].trackdir`), {name: "lead", rev: 0}, "eq not three numbers: ignored; rev clamps to 0");
    assert.equal(val(`parseRollnotes("[1.1]\\ntrack: lead rev=-1 eq=1,2")[0].text`), "track: lead", "and writes nothing");
    assert.deepEqual(val(`parseRollnotes("[1.1]\\nmix: revsize=9")[0].mixdir`), {revsize: 4});
    assert.deepEqual(val(`parseRollnotes("[1.1]\\nmix: revsize=0.01")[0].mixdir`), {revsize: 0.3});
    assert.equal(val(`mixDirText({revsize: 1.8, limiter: false})`), "mix:", "both default: nothing to write");
    assert.equal(val(`trackDirText({name: "lead", rev: 0, eq: [0, 0, 0]})`), "track: lead", "zero values write nothing");
    // a track entry with a field from a newer build still round-trips beside ours
    const odd = JSON.stringify({format: "night-roll-annotations", version: 2, song: "fx", notes: [{at: [1, 1], type: "track", track: "lead", rev: 0.5, future: {x: 1}}]});
    run(`S.rollnotes = parseRollnotesJSON(${JSON.stringify(odd)}).map(resolveNote)`);
    assert.match(run(`serializeRollnotes()`), /"rev":0\.5,"future":\{"x":1\}/);
    assert.ok(val(`["rev", "eq", "revsize", "limiter"].every(k => ROLLNOTES_FIELDS.has(k)) && ROLLNOTES_TYPES.has("mix")`));
    assert.ok(val(`isDirective({text: "mix: limiter=1", mixdir: {limiter: true}}) && isSongLevelAnno({mixdir: {}}) && isUndrawnAnno({mixdir: {}})`));
    // his text notes that start "Mix:" stay text notes, whole (review finding 1): only key=value makes a mix: entry
    run(`S.rollnotes = parseRollnotes("[3.1]\\nMix: bring up the bass\\nand cut the highs\\n\\n[4.1]\\nmix: louder\\n\\n[5.1]\\nmix:").map(resolveNote)`);
    assert.deepEqual(val(`S.rollnotes.map(n => [n.text, n.b1, !!n.mixdir, isDirective(n), n.cnote || null])`),
      [["Mix: bring up the bass\nand cut the highs", 3, false, false, null], ["mix: louder", 4, false, false, null], ["mix:", 5, false, false, null]]);
    assert.deepEqual(JSON.parse(run(`serializeRollnotes()`)).notes.map(e => [e.type || "text", e.text]),
      [["text", "Mix: bring up the bass\nand cut the highs"], ["text", "mix: louder"], ["text", "mix:"]], "published whole, as text");
    // a real mix: entry still takes an attached note, and all-default JSON still reads back as mix:
    assert.deepEqual(val(`parseRollnotes("[1.1]\\nmix: limiter=1\\nwarmer for the chorus").map(n => [n.text, n.cnote, !!n.mixdir])`), [["mix: limiter=1", "warmer for the chorus", true]]);
    assert.deepEqual(val(`parseRollnotesJSON(JSON.stringify({format: "night-roll-annotations", version: 2, song: "fx", notes: [{at: [1, 1], type: "mix"}]})).map(n => [n.text, n.mixdir])`), [["mix: limiter=0", {limiter: false}]]);
    // last wins
    run(`S.rollnotes = parseRollnotes("[1.1]\\nmix: limiter=1\\n\\n[1.1]\\nmix: revsize=3").map(resolveNote)`);
    assert.deepEqual(JSON.parse(run(`serializeRollnotes()`)).notes, [{at: [1, 1], type: "mix", revsize: 3}], "one mix: per song, the last");
    // written JSON validates against the schema's note definition
    run(`S.rollnotes = parseRollnotes("[1.1]\\ntrack: lead vol=0.8 rev=0.35 eq=-3,0,4.5\\n\\n[1.1]\\nmix: revsize=2.4 limiter=1").map(resolveNote)`);
    const schema = JSON.parse(readFileSync(new URL("../docs/annotations-v2.schema.json", import.meta.url), "utf8"));
    const props = schema.$defs.note.properties;
    for (const e of JSON.parse(run(`serializeRollnotes()`)).notes) {
      for (const [k, v] of Object.entries(e)) {
        assert.ok(props[k], "schema knows " + k);
        const t = props[k].type;
        if (t === "number") assert.ok(typeof v === "number" && (props[k].minimum === undefined || v >= props[k].minimum) && (props[k].maximum === undefined || v <= props[k].maximum), k);
        if (t === "boolean") assert.equal(typeof v, "boolean", k);
        if (t === "array") assert.ok(Array.isArray(v) && v.length === props[k].minItems && v.every(x => x >= props[k].items.minimum && x <= props[k].items.maximum), k);
        if (props[k].enum) assert.ok(props[k].enum.includes(v), k + " = " + v);
      }
    }
  } finally { teardown(); }
});

test("T3 tombstone (R4): a published limiter switched off stays off after a reload from the same file", () => {
  installSong();
  try {
    const file = JSON.stringify({format: "night-roll-annotations", version: 2, song: "fx", notes: [{at: [1, 1], type: "mix", limiter: true}]});
    run(`S.rollnotes = parseRollnotesJSON(${JSON.stringify(file)}).map(resolveNote); finalizeNotes();`);
    assert.equal(val(`S.song.mix.limiter`), true, "the published copy applies");
    assert.equal(val(`S.rollnotes.find(n => n.mixdir).added ?? null`), null, "a published copy, not a local one");
    run(`S.song.mix.limiter = false;`);
    assert.equal(val(`saveMixDir()`), true);
    assert.equal(mixText(), null, "both default: no entry");
    // reload: the file again, minus tombstones, plus the local store
    run(`{ const f = subtractTombstones(parseRollnotesJSON(${JSON.stringify(file)}), S.songKey); mergeLocalAdditions(f, S.songKey); S.rollnotes = f.map(resolveNote); finalizeNotes(); }`);
    assert.equal(val(`S.song.mix`), null, "off after the reload");
  } finally { teardown(); }
});

test("apply: tr.rev / tr.eq / S.song.mix come from the directives on a song you own, are cleared and re-applied by finalizeNotes", () => {
  installSong(OWN, {notes: [{b1: 1, q1: 1, b2: null, q2: null, text: "track: lead rev=0.5 eq=6,0,-3"}, {b1: 1, q1: 1, b2: null, q2: null, text: "mix: revsize=3 limiter=1"}]});
  try {
    assert.deepEqual(val(`[S.song.tracks[0].rev, S.song.tracks[0].eq, S.song.tracks[1].rev, S.song.mix]`), [0.5, [6, 0, -3], null, {revsize: 3, limiter: true}]);
    run(`S.rollnotes = []; finalizeNotes();`);
    assert.deepEqual(val(`[S.song.tracks[0].rev ?? null, S.song.tracks[0].eq ?? null, S.song.mix]`), [null, null, null]);
  } finally { teardown(); }
});

test("T12 capture: keys in its annotations stay unset, no effect node is built, the keys survive a fader move", () => {
  installSong(CAP, {draft: false, notes: [{b1: 1, q1: 1, b2: null, q2: null, text: "track: lead rev=0.5 eq=6,0,0"}, {b1: 1, q1: 1, b2: null, q2: null, text: "mix: limiter=1"}]});
  try {
    assert.equal(val(`originOf(S.songKey)`), "capture");
    assert.deepEqual(val(`[S.song.tracks[0].rev ?? null, S.song.tracks[0].eq ?? null, S.song.mix]`), [null, null, null], "never applied");
    spyAudio();
    run(`trackGain(0); trackGain(1); updateTrackGains();`);
    assert.deepEqual(kindsMade().sort(), ["gain", "gain", "gain", "gain", "pan", "pan"], "today's gain, panner and level nodes only");
    assert.equal(val(`S.trackGains.every(g => g._fx === undefined) && !S.fxMaster.get(S.master)`), true);
    spyOff();
    // a fader move on the capture keeps the keys
    run(`S.song.tracks[0].vol = 0.7; saveTrackDir(0);`);
    assert.equal(dirText("lead"), "track: lead vol=0.7 rev=0.5 eq=6,0,0");
    assert.equal(val(`saveTrackFx(0)`), false, "the write door refuses");
  } finally { teardown(); }
});

test("T13 published song with no local copy: effects are heard (fields set) but cannot change — the doors refuse with no undo", () => {
  installSong(PUB, {draft: false, notes: [{b1: 1, q1: 1, b2: null, q2: null, text: "track: lead rev=0.4"}, {b1: 1, q1: 1, b2: null, q2: null, text: "mix: limiter=1"}]});
  try {
    assert.equal(val(`editableSong()`), false);
    assert.deepEqual(val(`[S.song.tracks[0].rev, S.song.mix.limiter]`), [0.4, true], "heard");
    run(`S.song.tracks[0].rev = 0.9; S.song.mix.limiter = false;`);
    assert.deepEqual(val(`[saveTrackFx(0), saveMixDir(), S.editUndo.length]`), [false, false, 0]);
    assert.equal(dirText("lead"), "track: lead rev=0.4", "nothing written");
  } finally { teardown(); }
});

test("T4 undo: one save = one ⟲ step; ⟲ restores the value, the directive text and the node gain; ⟳ re-applies", () => {
  installSong();
  try {
    spyAudio();
    run(`trackGain(0); trackGain(1);`);
    run(`S.song.tracks[0].rev = 0.3; updateTrackGains(); S.song.tracks[0].rev = 0.4; updateTrackGains(); S.song.tracks[0].rev = 0.5; updateTrackGains();`);
    assert.equal(val(`S.editUndo.length`), 0, "dragging is live, no undo entry");
    assert.equal(val(`saveTrackFx(0)`), true);
    assert.equal(val(`S.editUndo.length`), 1, "the release: one step");
    assert.equal(dirText("lead"), "track: lead rev=0.5");
    assert.equal(val(`S.trackGains[0]._fx.send.gain.value`), val(`fxSendGain(0.5)`));
    run(`editUndoPop()`);
    assert.equal(val(`S.song.tracks[0].rev ?? null`), null);
    assert.equal(dirText("lead"), null);
    assert.equal(val(`S.trackGains[0]._fx.send.gain.value`), 0, "the node follows");
    run(`editRedoPop()`);
    assert.equal(val(`S.song.tracks[0].rev`), 0.5);
    assert.equal(val(`S.trackGains[0]._fx.send.gain.value`), val(`fxSendGain(0.5)`));
    // the limiter: one step per tap
    run(`S.song.mix = {limiter: true}; saveMixDir();`);
    assert.equal(val(`S.editUndo.length`), 2);
    assert.equal(mixText(), "mix: limiter=1");
    assert.equal(val(`S.fxMaster.get(S.master).on`), true);
    run(`editUndoPop()`);
    assert.equal(mixText(), null);
    assert.equal(val(`S.fxMaster.get(S.master).on`), false, "switched back out of the path");
    spyOff();
  } finally { teardown(); }
});

test("graph: nothing built at defaults; EQ sits between the fader and the panner; the send leaves the level node into fxIn; the limiter stage switches in and out", () => {
  installSong();
  try {
    spyAudio();
    run(`trackGain(0); trackGain(1); updateTrackGains();`);
    assert.deepEqual(kindsMade().sort(), ["gain", "gain", "gain", "gain", "pan", "pan"], "defaults: today's graph");
    assert.equal(val(`S.trackGains.every(g => g._fx === undefined)`), true);
    // EQ
    run(`S.song.tracks[0].eq = [6, 0, -3]; updateTrackGains();`);
    const eq = ids(`S.trackGains[0]._fx.eq`);
    assert.equal(eq.length, 3);
    assert.deepEqual(val(`S.trackGains[0]._fx.eq.map(f => [f.type, f.frequency.value, f.gain.value])`), [["lowshelf", 200, 6], ["peaking", 1000, 0], ["highshelf", 4000, -3]]);
    assert.deepEqual(ids(`S.trackGains[0]._conn`), [eq[0]], "the fader feeds the EQ, not the panner");
    assert.deepEqual(ids(`S.trackGains[0]._fx.eq[2]._conn`), ids(`[S.trackPanners[0]]`), "the EQ feeds the panner");
    run(`S.song.tracks[0].eq = undefined; updateTrackGains();`);
    assert.deepEqual(val(`S.trackGains[0]._fx.eq.map(f => f.gain.value)`), [0, 0, 0], "back at 0: kept wired, flat");
    // send
    run(`S.song.tracks[1].rev = 0.6; updateTrackGains();`);
    const lv = ids(`[S.trackGains[1]._level]`)[0], send = ids(`[S.trackGains[1]._fx.send]`)[0];
    assert.ok(ids(`S.trackGains[1]._level._conn`).includes(send), "the level node feeds the send");
    assert.ok(lv);
    const cv = val(`(() => { const cv = S.reverbBus.get(S.master); return {fxIn: cv._fxIn._id, inConn: cv._fxIn._conn.map(c => c._id), id: cv._id, sec: cv._sec, ret: cv._ret.gain.value}; })()`);
    assert.deepEqual(ids(`S.trackGains[1]._fx.send._conn`), [cv.fxIn], "send → fxIn");
    assert.deepEqual(cv.inConn, [cv.id], "fxIn → the ONE convolver");
    assert.equal(val(`S.trackGains[1]._fx.send.gain.value`), val(`Math.sqrt(0.6)`), "the amount's square root: its middle is half the power");
    assert.equal(val(`S.reverbBus.get(S.master)._fxIn.gain.value`), val(`1 / synthLevelNow()`), "cancels the return's synth level");
    assert.equal(cv.sec, 1.8);
    // size: a bigger room, the return gain takes sqrt(1.8 / size)
    run(`S.song.mix = {revsize: 3.6}; updateTrackGains();`);
    assert.equal(val(`S.reverbBus.get(S.master)._sec`), 3.6);
    assert.ok(Math.abs(val(`S.reverbBus.get(S.master)._ret.gain.value`) - val(`REVERB_RETURN * synthLevelNow() * Math.pow(0.5, REVERB_SIZE_EXP)`)) < 1e-9);
    // limiter
    assert.ok(ids(`S.limiter._conn`).includes("dest"));
    run(`S.song.mix = {limiter: true}; updateTrackGains();`);
    const st = val(`(() => { const st = S.fxMaster.get(S.master); return {head: st.head._id, comp: st.comp._id, trimConn: st.trim._conn.map(c => c._id), ceil: st.ceil._id, ceilConn: st.ceil._conn.map(c => c._id), ov: st.ceil.oversample, n: st.ceil.curve.length, max: Math.max(...st.ceil.curve), trim: st.trim.gain.value, th: st.comp.threshold.value}; })()`);
    assert.deepEqual(ids(`S.limiter._conn`), [st.comp], "safety limiter → the stage, no longer straight out");
    assert.deepEqual(st.trimConn, [st.ceil]);
    assert.deepEqual(st.ceilConn, ["dest"]);
    assert.equal(st.ov, "none");
    assert.equal(st.n, 4097);
    assert.ok(Math.abs(st.max - 0.9886) < 1e-6);
    assert.equal(val(`fxOut()._id`), st.ceil, "the recorder taps the ceiling");
    run(`S.song.mix = null; updateTrackGains();`);
    assert.deepEqual(ids(`S.limiter._conn`), ["dest"], "off: today's path");
    assert.equal(val(`fxOut() === S.master`), true);
    spyOff();
  } finally { teardown(); }
});

test("nr#139 a song in two versions: the 8-bit tracks play without reverb and EQ, what is set stays in the song; with one version they play as set", () => {
  const dir = (name, rest) => ({b1: 1, q1: 1, b2: null, q2: null, text: `track: ${name} ${rest}`});
  const open = (lead, bass) => { installSong(OWN, {notes: [dir("lead", lead), dir("bass", bass)]}); spyAudio(); run(`trackGain(0); trackGain(1)`); };
  const sent = (i) => val(`((S.trackGains[${i}]._fx || {}).send || {gain: {value: 0}}).gain.value`);
  const eq = (i) => val(`((S.trackGains[${i}]._fx || {}).eq || []).map(f => f.gain.value)`);
  const low = "rev=0.49 eq=3,0,-2 era=8-bit first=1", full = val(`fxSendGain(0.49)`);
  try {
    for (const bass of ["era=16-bit", "era=16-bit rev=0.25"]) {
      open(low, bass);
      assert.equal(sent(0), 0, bass); assert.deepEqual(eq(0), [], "no node is built");
      assert.equal(sent(1), bass.includes("rev") ? val(`fxSendGain(0.25)`) : 0, "the 16-bit tracks keep theirs");
      assert.equal(val(`bounceTailSec()`) > 1, bass.includes("rev"), "no tail for a room nobody plays into");
      assert.deepEqual(val(`[S.song.tracks[0].rev, S.song.tracks[0].eq]`), [0.49, [3, 0, -2]], "the song keeps what is set");
      assert.throws(() => run(`askSetEffects({track: "lead", reverb: 0.3})`), /old console had none/);
      run(`S.song.tracks[0].vol = 0.5; saveTrackDirs([0])`);
      assert.match(dirText("lead"), /rev=0\.49 eq=3,0,-2 /, "also through a save");
      run(`setSongEra("16-bit"); setSongEra("8-bit")`); assert.equal(sent(0), 0, "the switch changes nothing in it");
      spyOff(); teardown();
    }
    for (const bass of ["voice=square", "era=8-bit first=1"]) { // one version, named 8-bit
      open(low, bass); assert.equal(sent(0), full, bass); assert.deepEqual(eq(0), [3, 0, -2], bass); assert.ok(val(`bounceTailSec()`) > 1);
      spyOff(); teardown();
    }
    open(low, "era=16-bit"); assert.equal(sent(0), 0);
    run(`S.rollnotes = S.rollnotes.map(n => n.trackdir && n.trackdir.name === "bass" ? resolveNote({b1: 1, q1: 1, b2: null, q2: null, text: "track: bass era=8-bit first=1", trackdir: {name: "bass", era: "8-bit", first: true}}) : n); finalizeNotes(); updateTrackGains()`);
    assert.equal(sent(0), full, "one version again: heard at once"); assert.deepEqual(eq(0), [3, 0, -2]);
    run(`S.rollnotes = S.rollnotes.map(n => n.trackdir && n.trackdir.name === "bass" ? resolveNote({b1: 1, q1: 1, b2: null, q2: null, text: "track: bass era=16-bit", trackdir: {name: "bass", era: "16-bit"}}) : n); finalizeNotes(); updateTrackGains()`);
    assert.equal(sent(0), 0, "a second version: the send falls to 0"); assert.deepEqual(eq(0), [0, 0, 0]);
  } finally { spyOff(); teardown(); }
});

test("reverb size reaches a bus made after fxSync (R1): reverbIn builds at the song's size", () => {
  installSong(OWN, {notes: [{b1: 1, q1: 1, b2: null, q2: null, text: "mix: revsize=0.5"}]});
  try {
    spyAudio();
    run(`updateTrackGains();`); // fxSync first, as applyLevels does in the bounce
    assert.equal(val(`!!S.reverbBus.get(S.master)`), false, "no bus yet");
    run(`reverbIn();`); // the first CC91 note
    assert.equal(val(`S.reverbBus.get(S.master)._sec`), 0.5);
    assert.equal(val(`S.reverbBus.get(S.master).buffer.length`), val(`Math.round(S.audio.sampleRate * 0.5)`));
    spyOff();
  } finally { teardown(); }
});

test("export: the bounce's length grows with the reverb size only when a track sends; its offline master has the limiter stage and the convolver the song's size", async () => {
  installSong(OWN, {notes: [{b1: 1, q1: 1, b2: null, q2: null, text: "mix: revsize=3 limiter=1"}]});
  try {
    assert.equal(val(`bounceTailSec()`), 1, "no send: the 1 s pad");
    run(`S.song.tracks[0].rev = 0.5;`);
    assert.ok(Math.abs(val(`bounceTailSec()`) - 3.3) < 1e-9);
    run(`S.song.tracks[0].rev = undefined; finalizeNotes();`);
    // the offline pass: record what the bounce built on its OfflineAudioContext
    run(`{ const Real = window.OfflineAudioContext; globalThis.__RealOAC = Real; globalThis.__oacs = [];
         window.OfflineAudioContext = class extends Real { constructor(...a) { super(...a); __oacs.push(this); this._made = [];
           for (const m of ["createWaveShaper", "createConvolver", "createDynamicsCompressor"]) { const mk = this[m].bind(this); this[m] = (...x) => { const n = mk(...x); this._made.push([m, n]); return n; }; } } }; }`);
    try {
      run(`S.rollnotes.push(...deriveNoteTypes([{b1: 1, q1: 1, b2: null, q2: null, text: "track: lead rev=0.5", added: true}]).map(resolveNote)); finalizeNotes();`);
      const o = await run(`renderSongOffline()`);
      assert.equal(o.ok, true, o.why);
      const sec = val(`tickToSec(S.song, S.songEndTick)`);
      assert.equal(o.buffer.length, Math.ceil((sec + 3.3) * 44100), "song + size + 0.3 s");
      const made = val(`__oacs[0]._made.map(([m, n]) => [m, m === "createConvolver" ? n.buffer.length : null])`);
      assert.equal(made.filter(([m]) => m === "createWaveShaper").length, 1, "the offline master has the limiter stage (wired by applyLevels' fxSync)");
      assert.equal(made.filter(([m]) => m === "createDynamicsCompressor").length, 2, "the safety limiter and the stage's compressor");
      assert.deepEqual(made.filter(([m]) => m === "createConvolver").map(x => x[1]), [Math.round(44100 * 3)], "one convolver at the song's 3 s");
      run(`S.rollnotes = S.rollnotes.filter(n => !n.mixdir); finalizeNotes();`);
      const o2 = await run(`renderSongOffline()`);
      assert.equal(o2.buffer.length, Math.ceil((sec + 2.1) * 44100), "default size 1.8 + 0.3");
      assert.equal(val(`__oacs[1]._made.filter(([m]) => m === "createWaveShaper").length`), 0, "limiter off: no stage");
    } finally { run(`window.OfflineAudioContext = __RealOAC;`); }
  } finally { teardown(); }
});

test("stems (AC3): renderSongOffline({only}) renders one track at the mix's length and leaves the song's mute and solo as they were; a bad index renders nothing", async () => {
  installSong(OWN, {notes: [{b1: 1, q1: 1, b2: null, q2: null, text: "track: lead rev=0.5"}]});
  try {
    run(`S.trackState[1].muted = true; globalThis.__ts = S.trackState; globalThis.__tsJson = JSON.stringify(S.trackState);`);
    const full = await run(`renderSongOffline()`);
    const stem = await run(`renderSongOffline({only: 1})`);
    assert.equal(stem.ok, true, stem.why);
    assert.equal(stem.buffer.length, full.buffer.length, "a stem is as long as the mix (the send's tail pad included)");
    assert.equal(val(`S.trackState === __ts`), true, "the same object back");
    assert.equal(val(`JSON.stringify(S.trackState) === __tsJson`), true, "the same values back");
    assert.deepEqual(val(`S.trackState.map(s => [s.muted, s.solo])`), [[false, false], [true, false]]);
    for (const bad of [2, -1, 0.5, "0"]) {
      const o = await run(`renderSongOffline({only: ${JSON.stringify(bad)}})`);
      assert.equal(o.ok, false, "only=" + bad);
    }
    assert.equal(val(`JSON.stringify(S.trackState) === __tsJson`), true);
  } finally { run(`delete globalThis.__ts; delete globalThis.__tsJson;`); teardown(); }
});

test("Versions carry the tombstones (R3): pushVersion stores them raw; an entry without the field leaves them alone", () => {
  installSong();
  try {
    run(`localStorage.setItem(tombKey(), '["x"]'); pushVersion(S.songKey, "v1");`);
    assert.equal(val(`readVersions(S.songKey).pop().tombs`), '["x"]');
    run(`localStorage.removeItem(tombKey()); pushVersion(S.songKey, "v2");`);
    assert.equal(val(`readVersions(S.songKey).pop().tombs`), null);
    const src = readFileSync(new URL("../src/ui/sheets.js", import.meta.url), "utf8");
    assert.match(src, /if \("tombs" in v\) \{ if \(v\.tombs\) localStorage\.setItem\(tombKeyFor\(key\), v\.tombs\); else localStorage\.removeItem\(tombKeyFor\(key\)\); \}/, "goBackToVersion writes them back (the e2e spec runs it)");
  } finally { run(`localStorage.removeItem(versionsStoreKey(S.songKey))`); teardown(); }
});

// ---- the Mixer's controls (T1, T4 through the real controls, T12/T13 UI halves)
const strips = () => `document.getElementById("mixerstrips").children`;
const fxBox = (i) => `${strips()}[${i}].children.find(c => (c.className || "").startsWith("mixerfx"))`;
const rows = (i) => `${fxBox(i)}.children.filter(c => c.className === "mixerfxrow")`; // the slider rows (the Effects heading and the EQ label are not rows)
const lim = (i) => `${fxBox(i)}.children.find(c => (c.className || "").startsWith("mixerlim"))`;
function openMixerVm() { run(`document.getElementById("mixersheet").classList.add("on"); renderMixer();`); }
function closeMixerVm() { run(`document.getElementById("mixersheet").classList.remove("on"); localStorage.removeItem("ff1roll-mixer-fx");`); }

test("T1 Mixer: on a song you own each strip has Reverb, Low, Mid, High; the master has Reverb size and the Limiter button; the Effects button hides and shows them (a device pref)", () => {
  installSong(OWN, {notes: [{b1: 1, q1: 1, b2: null, q2: null, text: "track: lead rev=0.35 eq=3,0,-2"}]});
  try {
    run(`localStorage.removeItem("ff1roll-mixer-fx");`);
    openMixerVm();
    assert.equal(val(`${strips()}.length`), 3);
    const got = val(`${rows(0)}.map(r => [r.children[0].textContent, r.children[1].min, r.children[1].max, r.children[1].step, r.children[1].value, r.children[1].disabled])`);
    assert.deepEqual(got, [["Reverb 35%", "0", "1", "0.01", "0.35", false], ["Low +3", "-12", "12", "0.5", "3", false],
                            ["Mid 0", "-12", "12", "0.5", "0", false], ["High \u22122", "-12", "12", "0.5", "-2", false]]);
    assert.deepEqual(val(`${rows(1)}.map(r => r.children[0].textContent)`), ["Reverb 0%", "Low 0", "Mid 0", "High 0"]);
    const m = val(`(() => { const r = ${rows(2)}[0], lim = ${lim(2)}; return [r.children[0].textContent, r.children[1].min, r.children[1].max, r.children[1].step, lim.textContent, lim.getAttribute("aria-pressed")]; })()`);
    assert.deepEqual(m, ["Reverb size 1.8 s", "0.3", "4", "0.1", "Limiter: off", "false"]);
    assert.deepEqual(val(`(() => { const b = document.getElementById("mixerfxbtn"); return [b.getAttribute("aria-pressed"), b.classList.contains("active"), b.disabled, b.textContent, document.getElementById("mixerfxwhy").textContent]; })()`),
      ["true", true, false, "Effects: shown", "Reverb size and the limiter are on the MASTER strip, at the end."]);
    // named on screen (UI review 8+9): an Effects heading on every strip, an EQ label over Low/Mid/High, hints, Pan's value says Pan
    assert.deepEqual(val(`${fxBox(0)}.children.map(c => c.className === "mixerfxrow" ? "row" : c.textContent)`), ["Effects", "row", "EQ (dB)", "row", "row", "row"]);
    assert.deepEqual(val(`${fxBox(2)}.children.map(c => c.className === "mixerfxrow" ? "row" : c.textContent)`), ["Effects", "row", "Limiter: off"]);
    assert.deepEqual(val(`[${rows(0)}[0].children[1].title, ${rows(2)}[0].children[1].title, ${lim(2)}.title]`),
      ["How much of this track goes to the room (the song's reverb)", "How long the room rings", "Keeps the master from clipping"]);
    assert.equal(val(`${strips()}[0].children.find(c => c.className === "mixerplbl").textContent`), "Pan C");
    run(`document.getElementById("mixerfxbtn").click()`);
    assert.equal(val(`localStorage.getItem("ff1roll-mixer-fx")`), "0", "remembered on this device");
    assert.equal(val(`${fxBox(0)} || null`), null, "hidden on every strip");
    assert.deepEqual(val(`(() => { const b = document.getElementById("mixerfxbtn"); return [b.getAttribute("aria-pressed"), b.classList.contains("active"), b.textContent]; })()`), ["false", false, "Effects: hidden"]);
    assert.equal(val(`S.editUndo.length`), 0, "a view toggle, not an edit");
    run(`document.getElementById("mixerfxbtn").click()`);
    assert.ok(val(`!!${fxBox(0)}`));
  } finally { closeMixerVm(); teardown(); }
});

test("T4 through the controls: a drag (three inputs, one change) is one ⟲ step; ⟲ puts the slider, the text and the node back; the limiter button is one step per tap", () => {
  installSong();
  try {
    spyAudio();
    run(`trackGain(0); trackGain(1);`);
    openMixerVm();
    const before = val(`S.editUndo.length`);
    for (const v of ["0.2", "0.4", "0.6"]) run(`{ const s = ${rows(0)}[0].children[1]; s.value = "${v}"; s.dispatchEvent({type: "input"}); }`);
    assert.equal(val(`S.song.tracks[0].rev`), 0.6, "live while dragging");
    assert.equal(val(`S.trackGains[0]._fx.send.gain.value`), val(`fxSendGain(0.6)`), "the node follows the drag");
    assert.equal(val(`S.editUndo.length`), before, "no entry yet");
    run(`${rows(0)}[0].children[1].dispatchEvent({type: "change"})`);
    assert.equal(val(`S.editUndo.length`), before + 1, "released: one step");
    assert.equal(dirText("lead"), "track: lead rev=0.6");
    // EQ low on the bass
    run(`{ const s = ${rows(1)}[1].children[1]; s.value = "-4.5"; s.dispatchEvent({type: "input"}); s.dispatchEvent({type: "change"}); }`);
    assert.equal(dirText("bass"), "track: bass eq=-4.5,0,0");
    assert.equal(val(`S.trackGains[1]._fx.eq[0].gain.value`), -4.5);
    assert.equal(val(`${rows(1)}[1].children[0].textContent`), "Low \u22124.5");
    run(`editUndoPop()`);
    assert.equal(dirText("bass"), null);
    assert.equal(val(`S.trackGains[1]._fx.eq[0].gain.value`), 0);
    assert.deepEqual(val(`[${rows(1)}[1].children[1].value, ${rows(1)}[1].children[0].textContent]`), ["0", "Low 0"], "the Mixer re-renders the restored value");
    run(`editRedoPop()`);
    assert.equal(dirText("bass"), "track: bass eq=-4.5,0,0");
    // master: size drag + release, limiter tap
    run(`{ const s = ${rows(2)}[0].children[1]; s.value = "2.6"; s.dispatchEvent({type: "input"}); s.dispatchEvent({type: "change"}); }`);
    assert.equal(mixText(), "mix: revsize=2.6");
    const n = val(`S.editUndo.length`);
    run(`${lim(2)}.click()`);
    assert.equal(val(`S.editUndo.length`), n + 1);
    assert.equal(mixText(), "mix: revsize=2.6 limiter=1");
    assert.deepEqual(val(`[${lim(2)}.textContent, ${lim(2)}.getAttribute("aria-pressed"), ${lim(2)}.className]`), ["Limiter: on", "true", "mixerlim active"]);
    assert.equal(val(`S.fxMaster.get(S.master).on`), true);
    run(`editUndoPop()`);
    assert.equal(mixText(), "mix: revsize=2.6");
    assert.equal(val(`${lim(2)}.textContent`), "Limiter: off");
    // undo/redo name the change (UI review 2)
    assert.equal(val(`S.editUndo[S.editUndo.length - 1].what`), "Reverb size 2.6 s");
    assert.equal(val(`S.editUndo[S.editUndo.length - 2].what`), "bass low EQ \u22124.5 dB");
    assert.equal(val(`S.editUndo[S.editUndo.length - 3].what`), "lead reverb 60%");
    assert.equal(val(`S.editRedo[S.editRedo.length - 1].what`), "Limiter on");
    assert.match(val(`askUndoDescribe(S.editUndo[S.editUndo.length - 1], false)`), /Reverb size 2\.6 s/);
    // a run of arrow keys on one slider is one step, committed on blur (or 600 ms after the last key)
    const k0 = val(`S.editUndo.length`);
    for (const v of ["1", "1.5", "2"]) run(`{ const s = ${rows(1)}[2].children[1]; s.dispatchEvent({type: "keydown"}); s.value = "${v}"; s.dispatchEvent({type: "input"}); s.dispatchEvent({type: "change"}); }`);
    assert.equal(val(`S.editUndo.length`), k0, "no step per key");
    assert.equal(dirText("bass"), "track: bass eq=-4.5,0,0", "not saved until the run ends");
    run(`${rows(1)}[2].children[1].dispatchEvent({type: "blur"})`);
    assert.equal(val(`S.editUndo.length`), k0 + 1, "one step for the run");
    assert.equal(dirText("bass"), "track: bass eq=-4.5,2,0");
    assert.equal(val(`S.editUndo[S.editUndo.length - 1].what`), "bass mid EQ +2 dB");
    // ⌘Z with the slider still focused after an arrow run: the run is committed, then undone (UI review r2 item 1)
    const k1 = val(`S.editUndo.length`);
    for (const v of ["2.5", "3"]) run(`{ const s = ${rows(1)}[2].children[1]; s.dispatchEvent({type: "keydown", key: "ArrowRight"}); s.value = "${v}"; s.dispatchEvent({type: "input"}); s.dispatchEvent({type: "change"}); }`);
    assert.equal(dirText("bass"), "track: bass eq=-4.5,2,0", "run pending");
    run(`${rows(1)}[2].children[1].dispatchEvent({type: "keydown", key: "z", metaKey: true, preventDefault() {}})`);
    assert.equal(val(`S.editUndo.length`), k1, "committed as one step, then undone");
    assert.equal(dirText("bass"), "track: bass eq=-4.5,2,0", "back to before the run");
    assert.equal(val(`S.song.tracks[1].eq[1]`), 2);
    assert.equal(val(`${rows(1)}[2].children[0].textContent`), "Mid +2", "the Mixer shows it");
    assert.equal(val(`S.editRedo[S.editRedo.length - 1].what`), "bass mid EQ +3 dB");
    run(`${rows(1)}[2].children[1].dispatchEvent({type: "keydown", key: "z", metaKey: true, shiftKey: true, preventDefault() {}})`);
    assert.equal(dirText("bass"), "track: bass eq=-4.5,3,0", "⇧⌘Z redoes it");
    run(`editUndoPop()`);
    // double-click puts a slider back to its start, one step
    run(`${rows(1)}[2].children[1].dispatchEvent({type: "dblclick"})`);
    assert.equal(val(`S.editUndo.length`), k0 + 2);
    assert.equal(dirText("bass"), "track: bass eq=-4.5,0,0");
    run(`${rows(2)}[0].children[1].dispatchEvent({type: "dblclick"})`);
    assert.equal(mixText(), null, "reverb size back to 1.8 s writes nothing");
    spyOff();
  } finally { closeMixerVm(); teardown(); }
});

test("T13 UI: a published song with no local copy shows its effects disabled with the read-only line; T12 UI: a capture's Effects button is disabled with its reason and no rows", () => {
  installSong(PUB, {draft: false, notes: [{b1: 1, q1: 1, b2: null, q2: null, text: "track: lead rev=0.4"}]});
  try {
    openMixerVm();
    assert.equal(val(`document.getElementById("mixerfxwhy").textContent`), "Published song: its effects play but can't change here. Tap \u270E Edit locally to change them.");
    assert.equal(val(`document.getElementById("mixerfxbtn").disabled`), false, "the rows can still be hidden");
    assert.deepEqual(val(`${rows(0)}.map(r => r.children[1].disabled)`), [true, true, true, true]);
    assert.equal(val(`${rows(0)}[0].children[0].textContent`), "Reverb 40%", "shown: it is heard");
    assert.equal(val(`${lim(2)}.disabled`), true);
  } finally { closeMixerVm(); teardown(); }
  installSong(CAP, {draft: false, notes: [{b1: 1, q1: 1, b2: null, q2: null, text: "track: lead rev=0.4"}]});
  try {
    openMixerVm();
    assert.deepEqual(val(`[document.getElementById("mixerfxbtn").disabled, document.getElementById("mixerfxwhy").textContent, document.getElementById("mixerfxbtn").textContent]`),
      [true, "Console recordings play as recorded. To add effects, tap \u270E Edit to make your own copy.", "Effects"]);
    assert.equal(val(`${fxBox(0)} || null`), null, "no rows on a capture");
    run(`document.getElementById("mixerfxbtn").click()`);
    assert.equal(val(`localStorage.getItem("ff1roll-mixer-fx")`), null, "a disabled button does nothing");
  } finally { closeMixerVm(); teardown(); }
});

test("T15 Ask set_effects: sets a track's send and EQ and the master's size and limiter as one undo step; bad values and unknown tracks are errors that change nothing; a capture refuses; the AI sees the values", async () => {
  installSong();
  try {
    run(`S.editUndo = [];`);
    const r = await run(`askAct({do: [{action: "set_effects", track: "lead", reverb: 0.4, eq_low: 3, eq_high: "-2.5 dB", reverb_size: 2.2, limiter: true}]})`);
    assert.match(String(r), /lead: reverb 40%, low \+3 dB, high \u22122\.5 dB, reverb size 2\.2 s, limiter on/);
    assert.equal(val(`S.editUndo.length`), 1, "one undo for the whole call");
    assert.equal(dirText("lead"), "track: lead rev=0.4 eq=3,0,-2.5");
    assert.equal(mixText(), "mix: revsize=2.2 limiter=1");
    assert.match(val(`askEffectsLine()`), /^effects \(Mixer; set_effects changes them\): lead reverb 40%, EQ low \+3 dB, mid 0 dB, high -2\.5 dB; master reverb size 2\.2 s, limiter on$/);
    run(`editUndoPop()`);
    assert.deepEqual([dirText("lead"), mixText(), val(`askEffectsLine()`)], [null, null, null], "one ⟲ takes it all back");
    // an open Mixer shows what Ask set (review finding 2)
    openMixerVm();
    assert.equal(val(`${lim(2)}.textContent`), "Limiter: off");
    await run(`askAct({do: [{action: "set_effects", limiter: true, reverb_size: 3}]})`);
    assert.deepEqual(val(`[${lim(2)}.textContent, ${lim(2)}.getAttribute("aria-pressed"), ${rows(2)}[0].children[1].value]`), ["Limiter: on", "true", "3"]);
    run(`editUndoPop()`);
    // errors, nothing changed
    for (const [args, re] of [[`track: "lead", reverb: 35`, /reverb must be 0 to 1/], [`track: "lead", eq_mid: 20`, /eq_mid must be −12 to 12 dB/],
                              [`reverb_size: 9`, /reverb_size must be 0\.3 to 4 seconds/], [`track: "kazoo", reverb: 0.2`, /lead|bass/], [`reverb: 0.2`, /say which track/], [`track: "lead"`, /say what to change/]]) {
      await assert.rejects(run(`askAct({do: [{action: "set_effects", ${args}}]})`), re, args);
    }
    assert.equal(val(`S.editUndo.length`), 0);
    assert.equal(dirText("lead"), null);
    assert.ok(val(`ASK_ACTIONS.some(d => d.name === "set_effects" && /0 to 1/.test(d.spec) && /dB/.test(d.spec) && d.example && d.say)`));
    const help = readFileSync(new URL("../help/help.html", import.meta.url), "utf8");
    assert.ok(help.includes("set_effects"), "Help → AI commands lists it (tools/build_ask_help.mjs)");
    assert.ok(help.includes("<dt>Mixer effects</dt>"), "the Help entry");
  } finally { teardown(); }
  installSong(CAP, {draft: false});
  try {
    await assert.rejects(run(`askAct({do: [{action: "set_effects", track: "lead", reverb: 0.2}]})`), /locked|capture|own songs/);
  } finally { teardown(); }
});
