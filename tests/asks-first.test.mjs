// Asks first, as on the iPad: typed words in the floating annotation window (to-do #3779), and
// captures on their way to GitHub, with the game's own files (to-do #4092). Made-up songs, a made-up GitHub.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { createApp } from "./harness.mjs";

const until = async (what, f) => { for (let i = 0; i < 300; i++) { if (f()) return; await new Promise(r => setTimeout(r, 5)); } assert.fail("never: " + what); };
const settle = () => new Promise(r => setTimeout(r, 30));

// ---- Publish import
const DIR = "albums/imports/moon-harbor/";
async function importApp({games = "maya-example/games", songs = "maya-example/songs", notes = songs} = {}) {
  const a = await createApp(), run = c => a.run(c);
  const asked = [], answers = [], writes = [];
  Object.assign(a.context, {
    __ask: (title, body, ok, cancel, opts) => { asked.push({title, body, ok, opts}); return Promise.resolve(answers.shift() === true); },
    __fetch: async (url, o = {}) => {
      url = String(url);
      const method = o.method || "GET";
      if (method !== "GET") writes.push(method + " " + url.replace("https://api.github.com/repos/", ""));
      if (method === "GET" && !/api\.github\.com/.test(url)) return {ok: false, status: 404, json: async () => ({}), text: async () => ""};
      return {ok: true, status: 200, text: async () => "", json: async () => ({sha: "s1", object: {sha: "s1"}, tree: {sha: "s1"}, content: Buffer.from("[]").toString("base64")})};
    }});
  const draft = t => JSON.stringify({title: t, ppq: 480, timesig: [4, 4], tempos: [{tick: 0, usq: 500000}], tracks: [{name: "Lead", channel: 0, notes: [{t: 0, d: 240, p: 60, v: 90}]}]});
  run(`for (const [k, v] of ${JSON.stringify([["tide", draft("Tide")], ["lamp", draft("Lamp")]])}) localStorage.setItem("ff1roll-draft-${DIR}" + k + ".mid", v);
    idbNsfGet = () => Promise.resolve({chip: "nsf", bytes: new Uint8Array(32), tracks: {tide: 1, lamp: 2}});
    localStorage.setItem("ff1roll-ghtoken", "made-up");
    saveCfg({songsRepo: "${songs}", analysisRepo: "${notes}", nsfRepo: "${games}", nsfBase: "https://example.invalid/"}); cfg.c = null;
    document.getElementById("filesub").querySelector = () => null; appConfirm = __ask; fetch = __fetch;`);
  return {run, asked, answers, writes};
}
const rows = `(function walk(e) { return [e, ...(e.children || []).flatMap(walk)]; })(document.getElementById("filesub"))`;
const DOORS = [
  ["the File menu", "2 songs from your import", a => a.run(`document.getElementById("fileimpcommit").dispatchEvent({type: "click", currentTarget: document.getElementById("fileimpcommit")})`)],
  ["the import window", "2 songs from Moon Harbor", a => a.run(`nsfSess = {slug: "moon-harbor", tracks: []}; document.getElementById("impcommit").dispatchEvent({type: "click", currentTarget: document.getElementById("impcommit")})`)],
  ["a folder in Open", "2 songs from Moon Harbor", a => a.run(`fsubImportAlbum("moon-harbor"); ${rows}.find(b => b.dataset && b.dataset.impcommit).click()`)],
  ["a track in Open", "1 song from Lamp", a => a.run(`fsubImportAlbum("moon-harbor"); ${rows}.find(b => b.textContent === "⇪").click()`)],
];
for (const [door, what, press] of DOORS) test("Publish import from " + door + ": nothing is sent before the yes, and the question names the game files", async () => {
  const a = await importApp();
  a.answers.push(false);
  await press(a);
  await settle();
  assert.deepEqual(a.writes, [], "nothing before an answer, and Cancel sends nothing");
  assert.equal(a.run(`jobsFind("publish", null, true) || jobsFind("publish", "moon-harbor", true) ? 1 : 0`), 0, "no job either");
  assert.equal(a.asked.length, 1);
  assert.equal(a.asked[0].title, "Publish " + what + "?");
  assert.equal(a.asked[0].ok, "Publish");
  assert.equal(a.asked[0].opts.focusCancel, true, "a stray Return sends nothing");
  assert.equal(a.asked[0].body, "The songs, their annotations and the list of albums go to maya-example/songs at GitHub. The game files they come from go to maya-example/games. Anybody who knows the names of these two places, or follows them in Night Roll, can use what is there. Put there only what you may share.");
  a.answers.push(true);
  await press(a);
  await until("the songs go up after the yes", () => a.writes.some(w => /maya-example\/songs\/git/.test(w)));
  assert.ok(a.writes.some(w => /^PUT maya-example\/games\/contents\//.test(w)), "and the game file to its own place");
  assert.equal(a.asked.length, 2, "one question each time");
});

test("Publish import: the words fit the places chosen; songs kept in a folder, and a run that is on already, ask nothing", async () => {
  const a = await importApp(), w = (...p) => a.run(`publishImportWords(...${JSON.stringify(p)})`);
  assert.equal(w("m/songs", "m/songs", ""), "The songs, their annotations and the list of albums go to m/songs at GitHub. Anybody who knows the name of that place, or follows it in Night Roll, can use them. The game files they come from stay on this device: no place is chosen for them. Put there only what you may share.");
  assert.equal(w("m/all", "m/all", "m/all"), "The songs, their annotations and the list of albums go to m/all at GitHub, and so do the game files they come from. Anybody who knows the name of that place, or follows it in Night Roll, can use them. Put there only what you may share.");
  assert.match(w("m/songs", "m/notes", "m/games"), /^The songs and the list of albums go to m\/songs at GitHub, their annotations to m\/notes\. The game files they come from go to m\/games\. .*these three places/);
  a.run(`globalThis.__start = 0; publishJobStart = () => { __start++; return null; }; fsRoot.handle = {}; fsRoot.needsGrant = false;`);
  await a.run(`publishImportAsk(null, importDraftKeys(), "your import", () => {})`);
  assert.equal(a.asked.length, 0, "a folder on this computer: nothing leaves it");
  a.run(`fsRoot.handle = null; jobsFind = () => ({title: "Moon Harbor"});`);
  await a.run(`publishImportAsk(null, importDraftKeys(), "your import", () => {})`);
  assert.equal(a.asked.length, 0, "one is running: it says so, no question");
  for (const f of readdirSync(new URL("../src/", import.meta.url), {recursive: true}).filter(f => /\.js$/.test(f) && !/sync[\\/]publish\.js$/.test(f)))
    assert.doesNotMatch(readFileSync(new URL("../src/" + f, import.meta.url), "utf8"), /publishJobStart\(/, f + ": captures are published through publishImportAsk");
});

test("Publish import: the import window offers only its own game's songs, also before its first capture", async () => {
  const a = await importApp();
  await a.run(`nsfSess = {tracks: []}; document.getElementById("impslug").value = "Cave"; document.getElementById("impcommit").dispatchEvent({type: "click", currentTarget: document.getElementById("impcommit")})`);
  await settle();
  assert.deepEqual([a.asked.length, a.writes.length], [0, 0], "Moon Harbor waits, but this window holds Cave");
});

// ---- the floating annotation window
async function noteApp() {
  const a = await createApp(), run = c => a.run(c), val = c => JSON.parse(run(`JSON.stringify(${c})`));
  run(`if (!document.querySelectorAll) document.querySelectorAll = () => [];
    S.song = {ppq: 480, timesig: [4, 4], tempos: [{tick: 0, usq: 500000}], tracks: [{name: "Lead", notes: [{t: 0, d: 480, p: 60, v: 90}]}]};
    S.songKey = "midi/tune.mid"; songEndTick = 480 * 64; rollnotes = []; rollnotesReadOnly = false; rangeSel = null; window.innerWidth = 1000; wm = {}; isComposition = () => true;`);
  return {run, val, type: s => run(`document.getElementById("ntext").value = ${JSON.stringify(s)}; document.getElementById("noteeditor").dispatchEvent({type: "input"})`),
    open: () => run(`openEditor(null)`), x: () => run(`wmCloseWindow(document.getElementById("noteeditor"))`),
    on: () => val(`document.getElementById("noteeditor").classList.contains("on")`),
    strip: () => val(`document.getElementById("nfollow").style.display === "" && document.getElementById("nunsaved").style.display === "" ? document.getElementById("nunsavedtxt").textContent : null`),
    press: id => run(`document.getElementById("${id}").dispatchEvent(new Event("click"))`)};
}
test("floating annotation window: its X with typed words asks; Discard drops them, Save keeps them", async () => {
  const a = await noteApp();
  a.open();
  assert.equal(a.strip(), null);
  a.type("the tune starts here");
  a.x();
  assert.equal(a.on(), true, "still open");
  assert.equal(a.strip(), "Unsaved note “the tune starts here” (bar 1). Save or Discard to close");
  assert.equal(a.run(`document.getElementById("ntext").value`), "the tune starts here");
  a.type("the tune starts here, softly");
  a.x(); assert.match(a.strip(), /“the tune starts here, s…”/, "a long one is cut, and says so");
  a.type("the tune starts here, very softly");
  assert.equal(a.strip(), null, "writing on: no longer closing");
  a.x(); a.press("nunsaveddiscard");
  assert.equal(a.on(), false);
  assert.equal(a.val(`rollnotes.length`), 0);
  a.open();
  assert.deepEqual([a.strip(), a.run(`document.getElementById("ntext").value`)], [null, ""], "the next one is a fresh one");
  a.type("loud here"); a.x(); a.press("nunsavedsave");
  assert.equal(a.on(), false, "Save, then it closes");
  assert.deepEqual(a.val(`rollnotes.map(n => n.text)`), ["loud here"]);
});
test("floating annotation window: Cancel, Esc and a tap beside it ask the same way", async () => {
  const a = await noteApp();
  a.open(); a.type("words"); a.press("ncancel");
  assert.equal(a.on(), true); assert.match(a.strip(), /^Unsaved note “words”/);
  a.press("nunsaveddiscard"); a.open(); a.type("words");
  assert.equal(a.val(`editorHolds(document.getElementById("noteeditor"))`), true);
  const wm = readFileSync(new URL("../src/ui/wm.js", import.meta.url), "utf8");
  assert.match(wm, /e\.target === ov && !editorHolds\(ov\)/); assert.match(wm, /if \(!editorHolds\(open\[open\.length - 1\]\)\)/);
});
test("floating annotation window: with nothing typed it closes at once, a picked type or a look at an old one included", async () => {
  const a = await noteApp();
  a.open(); a.x(); assert.equal(a.on(), false);
  a.open(); a.run(`pickEditorType("section")`); a.x(); assert.equal(a.on(), false);
  a.open(); a.type("   "); a.x(); assert.equal(a.on(), false, "spaces are no words");
  a.open(); a.type("typed"); a.type(""); a.x(); assert.equal(a.on(), false, "typed and taken out again");
  a.open(); a.type("kept"); a.press("nsave"); assert.equal(a.on(), false);
  a.run(`openEditor(rollnotes[0])`); a.x(); assert.equal(a.on(), false, "an old one, only read");
  a.run(`openEditor(rollnotes[0])`); a.type("kept, changed"); a.x(); assert.equal(a.on(), true, "an old one, changed");
  a.run(`wm = {right: {ids: ["noteeditor"], active: "noteeditor", w: 360, mode: "full"}}; wmLayoutAll()`);
  a.x(); assert.equal(a.on(), true, "docked meanwhile: the words are still unsaved");
});
