// A song in two versions, 8-bit and 16-bit (nr#139 AC11): the link's choice, the switch, what sounds and shows, the
// words on the track lines kept through a save, and a song with one version as before. Made-up tunes.
import test from "node:test";
import assert from "node:assert/strict";
import { createApp } from "./harness.mjs";

const T = {lead: "8-bit", low: "8-bit", flute: "16-bit", strings: "16-bit", bass: "16-bit"};
async function open({first = true, eras = true, extra = ""} = {}) {
  const app = await createApp();
  app.run(`S.CATALOG = {"Mine": [["Paper Boat", "albums/mine/paper-boat.mid"], ["Tin Star", "albums/mine/tin-star.mid"]]}`);
  app.run(`(() => {
    const n = p => [{t: 0, d: 480, p, v: 90, ch: 0}];
    S.rollnotes = [];
    setSong({ppq: 480, timesig: null, tempos: [{tick: 0, usq: 500000, sec: 0}], tracks: ${JSON.stringify(Object.keys(T))}.map((name, i) => ({name, notes: n(48 + i)}))}, "albums/mine/paper-boat.mid");
    S.currentPath = S.songKey;
  })()`);
  await app.run(`S.song.notesReady`);
  const notes = eras ? Object.entries(T).map(([track, era]) => ({at: [1, 1], type: "track", track, voice: "square", era, ...(first && era === "8-bit" ? {first: true} : {})})) : [];
  app.run(`S.rollnotes = parseRollnotesJSON(${JSON.stringify(JSON.stringify({version: 1, notes}))}).map(n => resolveNote({...n, added: true})); ${extra}; finalizeNotes(); updateTrackGains()`);
  return app;
}
const j = v => JSON.parse(JSON.stringify(v));
const heard = app => j(app.run(`S.song.tracks.filter((_, ti) => trackAudible(ti)).map(t => t.name)`));
const shown = app => j(app.run(`S.song.tracks.filter((_, ti) => trackShown(ti)).map(t => t.name)`));

test("the link says the version; without it, the one the song started as", async () => {
  const app = await createApp();
  for (const [v, want] of [["8-bit", "8-bit"], ["16-bit", "16-bit"], ["16bit", "16-bit"], ["8", "8-bit"], ["32-bit", null], ["", null]]) assert.equal(app.run(`eraFromURL("https://x.test/albums/a/b?v=${v}")`), want, v);
  assert.equal(app.run(`eraFromURL("https://x.test/albums/a/b")`), null);
  assert.equal(app.run(`songPathFromURL("https://x.test/?song=albums/mine/paper-boat&v=8-bit")`), "albums/mine/paper-boat.mid", "the addition is no part of the song's path");

  assert.equal((await open()).run(`heardEra()`), "8-bit"); assert.equal((await open({first: false})).run(`heardEra()`), "16-bit");
  const link = `S.linkEra = {path: S.songKey, era: "16-bit"}`;
  const app2 = await open({extra: link});
  assert.equal(app2.run(`heardEra()`), "16-bit"); assert.deepEqual(heard(app2), ["flute", "strings", "bass"]);
  assert.equal(app2.run(`eraForAddress(S.songKey)`), "16-bit"); assert.equal(app2.run(`eraForAddress("albums/mine/tin-star.mid")`), null, "never carried to another song");
  app2.run(`setSong({...S.song, tracks: S.song.tracks.map(t => ({...t}))}, "albums/mine/tin-star.mid")`);
  assert.equal(app2.run(`S.linkEra`), null, "another song: the link's word is over");
});

test("a song that started as 8-bit opens with it, also when its 16-bit tracks stand first in the file; the selected track is one of its own", async () => {
  const app = await open({extra: `{ const t = S.song.tracks; S.song.tracks = [...t.slice(2), ...t.slice(0, 2)]; S.selTrack = 0; }`});
  app.run(`renderTrackbar()`);
  assert.deepEqual(j(app.run(`S.song.tracks.map((_, ti) => trackEra(ti))`)), ["16-bit", "16-bit", "16-bit", "8-bit", "8-bit"]);
  assert.equal(app.run(`heardEra()`), "8-bit"); assert.deepEqual(heard(app), ["lead", "low"]); assert.equal(app.run(`S.selTrack`), 3);
});

test("the switch: one version sounds and shows, a solo stays inside it, and the address follows", async () => {
  const app = await open();
  assert.equal(app.run(`document.getElementById("eraswitch").style.display`), "");
  assert.deepEqual(heard(app), ["lead", "low"]); assert.deepEqual(shown(app), ["lead", "low"]);
  app.run(`S.trackState[3].solo = true`); assert.deepEqual(heard(app), ["lead", "low"], "a solo in the other version silences nothing here");
  app.run(`document.getElementById("era16").dispatchEvent({type: "click"})`);
  assert.equal(app.run(`heardEra()`), "16-bit"); assert.deepEqual(heard(app), ["strings"]); assert.deepEqual(shown(app), ["flute", "strings", "bass"]); assert.equal(app.run(`S.selTrack`), 2, "the selected track is one you see");
  assert.equal(app.run(`eraForAddress(S.songKey)`), "16-bit"); assert.deepEqual(j(app.run(`stemList().map(s => s.name)`)), ["flute", "strings", "bass"]);
  assert.equal(app.run(`S.editUndo.length`), 0, "no undo step");
  app.run(`setSongEra("8-bit")`); assert.equal(app.run(`eraForAddress(S.songKey)`), null, "the plain address opens this one");
  // the place that picks a voice is counted inside the version
  app.run(`S.song.tracks.forEach(t => { delete t.voice; })`); assert.deepEqual(j(app.run(`S.song.tracks.map((_, ti) => voiceType(ti))`)), ["square", "triangle", "square", "square25", "triangle"]);
  const r = await app.run(`askAct({do: [{action: "song_version", version: "16"}]})`); assert.match(JSON.stringify(r), /16-bit version is on/); assert.equal(app.run(`heardEra()`), "16-bit");
});

test("the words stay through a fader, a new track and a save", async () => {
  const app = await open();
  app.run(`S.song.tracks[0].vol = 0.5; saveTrackDirs([0])`);
  assert.equal(app.run(`S.rollnotes.find(n => n.trackdir && n.trackdir.name === "lead").text`), "track: lead voice=square vol=0.5 era=8-bit first=1");
  const ti = app.run(`addTrackUndoable({name: "voice6", notes: []})`); assert.ok(shown(app).includes("voice6"), "a new track is in the version that is on");
  app.run(`finalizeNotes()`); assert.equal(app.run(`trackEra(${ti})`), "8-bit"); assert.equal(app.run(`startedEra()`), "8-bit");
  const out = j(app.run(`S.rollnotes.map(noteToJSON)`)).filter(n => n.type === "track");
  assert.deepEqual(out.filter(n => n.era === "8-bit").map(n => [n.track, n.first]).sort(), [["lead", true], ["low", true], ["voice6", true]]);
  assert.deepEqual(j(app.run(`noteToJSON(jsonToRawNote({at: [1, 1], type: "track", track: "x", vol: 0.5, era: "32-bit"}))`)).era, "32-bit", "a word this build does not know is carried");
});

test("Share link: the song's one address, and one for each version", async () => {
  const app = await open(), url = () => app.run(`document.getElementById("shUrl").value`);
  app.run(`openShareSheet()`); const plain = url();
  assert.match(plain, /albums\/mine\/paper-boat$/); assert.equal(app.run(`document.getElementById("shVersion").style.display`), "");
  for (const [id, v] of [["shVer8", "8-bit"], ["shVer16", "16-bit"]]) { app.run(`document.getElementById("${id}").dispatchEvent({type: "click"})`); assert.equal(url(), plain + "?v=" + v); assert.equal(app.run(`eraFromURL(${JSON.stringify(url())})`), v); }
  app.run(`openShareSheet()`); assert.equal(url(), plain, "it opens on the plain address");
});

test("a song with one version: no switch, nothing turned down, no choice in Share link, the link's word ignored", async () => {
  for (const opt of [{eras: false}, {eras: false, extra: `S.linkEra = {path: S.songKey, era: "8-bit"}`}]) {
    const app = await open(opt);
    assert.equal(app.run(`document.getElementById("eraswitch").style.display`), "none"); assert.equal(heard(app).length, 5); assert.equal(shown(app).length, 5);
    assert.deepEqual(j(app.run(`S.song.tracks.map((_, ti) => voiceType(ti))`)), ["square", "square25", "square", "square25", "triangle"]);
    app.run(`openShareSheet()`); assert.equal(app.run(`document.getElementById("shVersion").style.display`), "none");
    app.run(`addTrackUndoable({name: "voice6", notes: []})`); assert.equal(app.run(`S.rollnotes.length`), 0, "no word is written");
  }
});
