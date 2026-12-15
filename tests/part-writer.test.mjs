// tests/part-writer.test.mjs — Write part (src/ask/part-writer.js, src/ui/part-takes.js;
// docs/plans/2026-12-04-write-part-writers.md). An FF1 capture opened as a scratch local copy
// (never a file under albums/compositions), and a Node-side fake bridge on app.context.fetch
// playing the /v1/parts routes (polls yield a macrotask; S.pwPollMs = 0).
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createApp } from "./harness.mjs";

const app = await createApp();
const run = code => app.run(code);
const val = code => JSON.parse(run(`JSON.stringify(${code})`));
const CAVE = JSON.stringify([...readFileSync("albums/nes/final-fantasy-i/songs/cave.mid")]);

function openScratch() {
  run(`if (playing) stop(); pw = null; setSong(parseMidi(new Uint8Array(${CAVE}).buffer), "local/pw-scratch.mid");
    editUndo = []; editRedo = []; rangeSel = null; playCursor = 0; selTrack = 0; drTakes = []; drActive = -1; drAud = null; usage = {}; pwPollMs = 0;
    localStorage.removeItem("nr.partwriter");`);
}
const settle = async (pred, ms = 3000) => { for (let t = 0; t < ms / 5; t++) { if (pred()) return true; await new Promise(r => setTimeout(r, 5)); } return pred(); };

// opts.post[writer] = {status, body}; opts.polls[writer] = (req, n) => body; default: done at once with one take
function fakeBridge(opts = {}) {
  const calls = [], jobs = {};
  const res = (status, body) => ({ok: status < 300, status, json: async () => body});
  const fetch = async (url, o = {}) => {
    const u = String(url), method = o.method || "GET";
    calls.push({method, url: u, headers: o.headers || {}, body: o.body});
    if (opts.down) return Promise.reject(new TypeError("Failed to fetch"));
    if (opts.addons && /\/v1\/addons/.test(u)) { await new Promise(r => setTimeout(r, 1)); const a = opts.addons(method, u); return res(a.status || 200, a.body); }
    const m = u.match(/\/v1\/parts\/([^/?]+)(\/kept)?/);
    if (!m) return Promise.reject(new Error("no network in tests: " + u));
    const id = m[1];
    if (m[2]) return res(200, {ok: true});
    if (method === "POST") {
      const req = JSON.parse(o.body);
      const p = opts.post && opts.post[req.writer];
      const ans = typeof p === "function" ? p(req) : p;
      if (ans && ans.status !== 200) return res(ans.status, ans.body);
      jobs[id] = {req, n: 0};
      return res(200, {id, status: "running"});
    }
    if (method === "DELETE") { if (jobs[id]) jobs[id].deleted = true; return res(200, {ok: true, status: "cancelled"}); }
    await new Promise(r => setTimeout(r, 1));
    const j = jobs[id];
    if (!j) return res(404, {error: {message: "no such job"}});
    const f = (opts.polls && opts.polls[j.req.writer]) || defaultPoll;
    return res(200, f(j.req, j.n++));
  };
  return {calls, jobs, fetch};
}
function amtNotes(req, extra = []) { // eight notes across the span, in seconds from the window's start
  const {start, end} = req.span, step = (end - start) / 8;
  const out = [];
  for (let i = 0; i < 8; i++) out.push([Math.round((start + i * step) * 1000) / 1000, Math.round(step * 0.9 * 1000) / 1000, 45 + (i % 3)]);
  return out.concat(extra);
}
function sonnetNotes(req) { // bars from the request's name ("triangle, bars 5 through 12")
  const m = req.name.match(/bars? (\d+)(?: through (\d+))?/), a = +m[1];
  return [{bar: a, beat: 1, dur_beats: 1, pitch: "A2"}, {bar: a, beat: 2, dur_beats: 1, pitch: "C3"}, {bar: a + 1, beat: 1, dur_beats: 2, pitch: "E3"}];
}
function defaultPoll(req) {
  return {status: "done", stage: "done", done: [{n: 1, seed: 1, secs: 1, notes: req.writer === "amt" ? amtNotes(req) : sonnetNotes(req)}]};
}
function bridgeOn(fake) {
  app.context.__pwPrevFetch = app.context.fetch; app.context.fetch = fake.fetch;
  run(`globalThis.__pwPrevAiUrl = aiUrl; aiUrl = () => "http://bridge.test"; pwPollMs = 0;`);
}
function bridgeOff() {
  app.context.fetch = app.context.__pwPrevFetch;
  run(`aiUrl = __pwPrevAiUrl; if (pw) for (const j of pw.jobs) j.cancelled = true; pw = null; if (playing) stop();`);
}
const tri = () => val(`song.tracks.findIndex(t => t.name === "triangle")`);
const sheetText = id => val(`(function walk(e) { return (e._textContent !== undefined ? "" : "") + (e.textContent || "") + [...(e.children || [])].map(walk).join(" "); })(document.getElementById(${JSON.stringify(id)}))`);
const spanNotes = (ti, a, b) => val(`song.tracks[${ti}].notes.filter(n => !n.gone && n.t >= barStartTick(${a}) && n.t < barStartTick(${b} + 1)).map(n => [n.t, n.d, n.p, n.v]).sort((x, y) => x[0] - y[0] || x[2] - y[2])`);

test("system, range and one-voice: FF1 is nes (triangle 21–96, pulse 33–108, all one voice); a Game Boy song, an SNES song and a plain song", () => {
  openScratch();
  assert.equal(val(`pwSystem()`), "nes");
  const names = val(`song.tracks.map(t => t.name)`);
  assert.ok(names.includes("triangle") && names.includes("pulse1"), names.join());
  assert.deepEqual(val(`pwRange(${tri()})`), [21, 96]);
  assert.deepEqual(val(`pwRange(song.tracks.findIndex(t => t.name === "pulse1"))`), [33, 108]);
  assert.equal(val(`pwMono(${tri()})`), true);
  run(`song.tracks.forEach((t, i) => t.name = ["pulse1", "pulse2", "wave", "noise"][i] || t.name)`);
  assert.equal(val(`pwSystem()`), "gb");
  assert.deepEqual(val(`pwRange(2)`), [36, 96]);
  run(`song.tracks.forEach((t, i) => t.name = "voice" + i)`);
  assert.equal(val(`pwSystem()`), "snes");
  assert.equal(val(`pwMono(0)`), true);
  run(`song.tracks.forEach((t, i) => t.name = "Lead " + i)`);
  assert.equal(val(`pwSystem()`), "other", "a local/ key and no chip names");
  assert.deepEqual(val(`pwRange(0)`), [24, 108]);
  run(`song.tracks[0].notes = [{t: 0, d: 480, p: 60, v: 80}, {t: 240, d: 480, p: 64, v: 80}]; song.tracks[1].notes = [];`);
  assert.equal(val(`pwMono(0)`), false, "overlapping notes: not one voice");
  assert.equal(val(`pwMono(1)`), false, "an empty non-chip track");
});

test("pwRequest: seconds through the tempo map, the target's span notes left out, drums flagged, limits refused in plain words; Claude text has rows and no key", () => {
  openScratch();
  const ti = tri();
  const r = val(`pwRequest({ti: ${ti}, fromBar: 5, toBar: 12, writer: "amt", takes: 1})`);
  const req = r.req, win = r.win;
  assert.equal(req.system, "nes");
  assert.equal(req.name, "triangle, bars 5 through 12");
  assert.equal(req.span.bars, 8);
  assert.ok(Math.abs(req.span.start - (val(`tickToSec(song, barStartTick(5))`) - val(`tickToSec(song, barStartTick(1))`))) < 0.002, "span start in seconds from the window's start (bar 1)");
  assert.equal(req.barStarts[0], 0);
  assert.ok(req.barStarts.length >= 13);
  assert.deepEqual(req.target, {index: req.tracks.findIndex(t => t.name === "triangle"), lo: 21, hi: 96});
  const tgt = req.tracks[req.target.index];
  assert.ok(!tgt.notes.some(n => n[0] >= req.span.start - 1e-6 && n[0] < req.span.end - 1e-6), "no target notes inside the span");
  assert.ok(tgt.notes.length > 0, "the target's notes around the span stay (history + what follows)");
  assert.ok(req.tracks.every(t => t.drums === false), "no kit in this song");
  assert.equal(req.text, undefined, "the note model gets no text");
  assert.equal(win.t0, val(`barStartTick(5)`));
  // Claude's text: the song chat's bar rows, never a key line; the target's span rows left out
  const c = val(`pwRequest({ti: ${ti}, fromBar: 5, toBar: 12, writer: "claude-sonnet", takes: 1, hint: "busy bass"}).req.text`);
  assert.match(c, /WRITE: triangle, bars 5 through 12/);
  assert.match(c, /RANGE: A0 to C7/);
  assert.match(c, /ONE VOICE: yes/);
  assert.match(c, /ASKED FOR: busy bass/);
  assert.doesNotMatch(c, /key|estimate|Krumhansl/i);
  const triRows = c.split("T" + (ti + 1) + " triangle")[1].split("\nT")[0];
  assert.ok(!/^(5|6|7|8|9|10|11|12)\|/m.test(triRows), "no target rows inside the span");
  // limits
  assert.throws(() => run(`pwRequest({ti: ${ti}, fromBar: 1, toBar: 20})`), /at most 16 bars/);
  assert.throws(() => run(`pwRequest({ti: ${ti}, fromBar: 10, toBar: 20})`), /don't all exist/);
  run(`song.tracks[1].drumsMark = true`); // pulse2 marked as drums: the Drummer's track
  assert.throws(() => run(`pwRequest({ti: 1, fromBar: 1, toBar: 4})`), /the Drummer writes drums/);
  assert.equal(val(`pwRequest({ti: ${ti}, fromBar: 5, toBar: 8}).req.tracks[1].drums`), true, "a drum track still goes as context, flagged");
  run(`delete song.tracks[1].drumsMark`);
  run(`song.tempos = [{tick: 0, usq: 6000000, sec: 0}]`); // 10 bpm: 16 bars are minutes long
  assert.throws(() => run(`pwRequest({ti: ${ti}, fromBar: 1, toBar: 8})`), /at most 60 s of music/);
});

test("pwRequest: a tempo change moves the bar starts — seconds follow the song's own tempo map", () => {
  openScratch();
  const bt = val(`barTicks()`), ppq = val(`song.ppq`);
  run(`song.tempos = [{tick: 0, usq: 500000, sec: 0}, {tick: barStartTick(3), usq: 250000, sec: (barStartTick(3)) / song.ppq * 0.5}]`);
  const req = val(`pwRequest({ti: ${tri()}, fromBar: 2, toBar: 4}).req`);
  const barS = bt / ppq * 0.5;
  assert.ok(Math.abs((req.barStarts[3] - req.barStarts[2]) - barS / 2) < 0.002, "bar 3 is twice as fast: " + JSON.stringify(req.barStarts.slice(0, 4)));
  assert.ok(Math.abs((req.barStarts[1] - req.barStarts[0]) - barS) < 0.002);
});

test("pwValidate: outside the bars, octave moves, out of range, stacked notes (highest on a pulse, lowest on the bass track), overlaps cut, duplicates and slivers; counts only in the note", () => {
  openScratch();
  const t0 = 1920, t1 = 1920 * 3;
  const hits = [
    {t: 0, d: 240, p: 60, v: 80},           // outside
    {t: 1920, d: 480, p: 60, v: 80},        // fine
    {t: 1920, d: 480, p: 64, v: 80},        // stacked with the one above
    {t: 2400, d: 960, p: 130 - 12, v: 80},  // 118 → moved to 106
    {t: 2880, d: 240, p: 62, v: 80},        // the note above still sounds here → cut
    {t: 3360, d: 10, p: 62, v: 80},         // a sliver
    {t: 3840, d: 480, p: 65, v: 80},
    {t: 3840, d: 480, p: 65, v: 80},        // exact duplicate
    {t: 5600, d: 900, p: 67, v: 80},        // runs past t1 → cut at t1
  ];
  const ctx = {t0, t1, lo: 33, hi: 108, mono: true, bass: false};
  const v = val(`pwValidate(${JSON.stringify(hits)}, ${JSON.stringify(ctx)})`);
  assert.deepEqual(v.fixes, {outside: 1, moved: 1, range: 0, chord: 1, cut: 1, held: 0, bad: 2, snapped: 0});
  assert.deepEqual(v.hits.map(h => h.p), [64, 106, 62, 65, 67], "the highest of the stacked pair survives on a pulse");
  assert.equal(v.hits[1].d, 480, "cut to end at the next onset");
  assert.equal(v.hits[4].t + v.hits[4].d, t1);
  assert.equal(v.note, "5 notes · moved 1 into range · dropped 1 outside the bars · dropped 1 stacked note · shortened 1 overlap · dropped 2 unusable");
  assert.doesNotMatch(v.note, /[A-G][#b]?\d/, "never a pitch name");
  const vb = val(`pwValidate(${JSON.stringify(hits)}, ${JSON.stringify({...ctx, bass: true, lo: 21, hi: 96})})`);
  assert.equal(vb.hits[0].p, 60, "the lowest survives on the bass track");
  assert.equal(vb.fixes.moved, 1);
  const none = val(`pwValidate([{t: 0, d: 240, p: 60, v: 80}], ${JSON.stringify(ctx)})`);
  assert.equal(none.hits.length, 0);
  assert.equal(val(`pwTakeOf("amt", {notes: [[0, 0.1, 60]]}, {t0: 1e9, t1: 1e9 + 10, w0s: 0, lo: 0, hi: 127, mono: true})`).empty, "Note model: nothing usable came back (1 note dropped)");
  assert.equal(val(`pwValidate([{t: 1920, d: 480, p: 60, v: 80}], ${JSON.stringify(ctx)}).note`), "1 note · nothing fixed");
});

test("hits from each writer: the note model's seconds snap to the beat grid within 35 ms; Claude's bars/beats parse, a bad note is dropped and counted, extra fields (a key, prose) never survive", () => {
  openScratch();
  const {win} = val(`pwRequest({ti: ${tri()}, fromBar: 5, toBar: 8})`);
  const b5 = val(`tickToSec(song, barStartTick(5)) - tickToSec(song, barStartTick(1))`);
  const s = val(`pwHitsFromSeconds([[${b5 + 0.02}, 0.2, 45], [${b5}, 0.1, 47], ["x", 1, 2]], ${JSON.stringify(win)})`);
  assert.equal(s.bad, 1);
  assert.equal(s.snapped, 1);
  assert.equal(s.hits[0].t, val(`barStartTick(5)`), "20 ms late → onto the bar line");
  assert.deepEqual(Object.keys(s.hits[0]).sort(), ["d", "p", "t", "v"]);
  const c = val(`pwHitsFromBars([{bar: 5, beat: 1, dur_beats: 1, pitch: "A2", key: "A minor", why: "tonic"}, {bar: 5, beat: 99, dur_beats: 1, pitch: "C3"}, {bar: 6, beat: 1.5, dur_beats: 0.5, pitch: "Zz"}, {bar: 6, beat: 2, dur_beats: 0.5, pitch: "E3"}])`);
  assert.equal(c.bad, 2);
  assert.equal(c.hits.length, 2);
  assert.equal(c.hits[0].p, 45);
  assert.deepEqual(Object.keys(c.hits[0]).sort(), ["d", "p", "t", "v"], "only the note survives");
});

test("prefs: Both / 1 by default, remembered per device; usage ids carry no hyphen", () => {
  openScratch();
  assert.deepEqual(val(`pwPrefs()`), {writer: "both", takes: 1});
  run(`pwPrefsSave({writer: "claude-opus", takes: 3})`);
  assert.deepEqual(val(`pwPrefs()`), {writer: "claude-opus", takes: 3});
  run(`localStorage.setItem("nr.partwriter", "{bad json")`);
  assert.deepEqual(val(`pwPrefs()`), {writer: "both", takes: 1});
  run(`localStorage.removeItem("nr.partwriter")`);
  assert.deepEqual(val(`pwWritersOf("both")`), ["amt", "claude-sonnet"]);
  assert.equal(val(`pwUsageId("claude-sonnet")`), "claude_sonnet");
  assert.ok(val(`USAGE_ID_RE.test("part.duel.claude_sonnet_over_claude_fable") && "part.duel.claude_sonnet_over_claude_fable".length <= 48`));
});

test("the walk: Both → two jobs; Sonnet lands first and plays, the note model's take still lists first; Next/Back; ONE undo brings back the bars exactly; Keep counts keep/pass/duel and tells the Mac", async () => {
  openScratch();
  const ti = tri();
  const before = spanNotes(ti, 5, 12);
  assert.ok(before.length > 0, "the triangle has notes there to rewrite");
  const fake = fakeBridge({polls: {
    amt: (req, n) => n < 4 ? {status: "running", stage: "write", take: 1, takes: 1, bar: n + 1, bars: 8, notes: n * 3} : {status: "done", stage: "done", done: [{n: 1, secs: 40, notes: amtNotes(req, [[req.span.start, 0.1, 50]])}]},
  }});
  bridgeOn(fake);
  try {
    const note = val(`pwStart({ti: ${ti}, fromBar: 5, toBar: 12, writer: "both"}).note`);
    assert.equal(note, "Writing triangle, bars 5 through 12: Note model + Claude Sonnet — takes land in the takes list in about a minute; say next, back, keep or mine");
    const posts = fake.calls.filter(c => c.method === "POST");
    assert.equal(posts.length, 2);
    assert.deepEqual(posts.map(p => JSON.parse(p.body).writer), ["amt", "claude-sonnet"]);
    assert.equal(posts[0].headers["x-nr-app"], "night-roll");
    assert.match(posts[0].url, /^http:\/\/bridge\.test\/v1\/parts\/\d{8}-\d{6}-[a-z0-9]{4}$/);
    assert.ok(await settle(() => val(`pw.takes.length`) === 2), "both takes land: " + JSON.stringify(val(`pw.jobs.map(j => j.status + " " + j.line)`)));
    assert.deepEqual(val(`pw.takes.map(t => t.writer)`), ["amt", "claude-sonnet"], "the note model's take lists first (R2)");
    assert.equal(val(`pw.active`), 1, "the Sonnet take, which arrived first, is still the one playing");
    assert.equal(val(`pw.open`), true);
    assert.equal(val(`editUndo.length`), 1, "one undo step so far");
    assert.deepEqual(val(`[rangeSel.a, rangeSel.b]`), [val(`barStartTick(5)`), val(`barStartTick(13)`)]);
    assert.match(val(`pw.ready`), /^take 1 \(Note model\) is ready — ◀ Back$/);
    assert.match(val(`pw.takes[0].note`), /^8 notes · .*dropped 1 stacked note/);
    // Back / Next: still ONE undo step
    run(`pwBack()`);
    assert.equal(val(`pw.active`), 0);
    assert.equal(val(`editUndo.length`), 1);
    assert.match(val(`pw.line`), /^take 1 of 2 · Note model · 8 notes/);
    run(`pwNext()`);
    assert.equal(val(`pw.active`), 1);
    assert.equal(val(`editUndo.length`), 1);
    assert.equal(spanNotes(ti, 5, 12).length, 3, "the Sonnet take's three notes are what the bars hold");
    // the sheet's text: writer names and counts, never a pitch name
    run(`openWritePart()`);
    const txt = sheetText("pwtakes") + " " + sheetText("pwjobs");
    assert.ok(txt.includes("Note model") && txt.includes("Claude Sonnet"), txt);
    assert.doesNotMatch(txt + " " + sheetText("pwline"), /\b[A-G][#b♯♭]?-?\d\b/, "no pitch name on the sheet");
    run(`document.getElementById("partsheet").classList.remove("on")`);
    // Keep: the vote
    run(`pwKeep()`);
    const u = val(`usageDoc().counts`);
    for (const id of ["part.keep.claude_sonnet", "part.pass.amt", "part.duel.claude_sonnet_over_amt", "part.write.amt", "part.write.claude_sonnet", "part.take.amt", "part.take.claude_sonnet"]) assert.ok(u[id] && u[id].n === 1, id + " " + JSON.stringify(u));
    assert.equal(val(`pw.open`), false);
    assert.equal(val(`playing`), false, "Keep leaves playback stopped");
    assert.equal(val(`rangeSel`), null, "the loop he had comes back");
    const kept = fake.calls.filter(c => c.url.endsWith("/kept")).map(c => JSON.parse(c.body).take).sort();
    assert.deepEqual(kept, [0, 1], "the Mac hears which take of each job was kept");
    assert.match(val(`pw.line`), /^kept take 2 \(Claude Sonnet\) — one undo brings back what was there$/);
    // ONE undo brings back exactly what was there
    run(`editUndoPop()`);
    assert.deepEqual(spanNotes(ti, 5, 12), before, "note for note");
  } finally { bridgeOff(); }
});

test("mine puts the bars back exactly and counts mine + pass; a hand edit between takes ends the audition and stays; a later arrival after Keep only joins the list", async () => {
  openScratch();
  const ti = tri(), before = spanNotes(ti, 5, 8);
  const fake = fakeBridge();
  bridgeOn(fake);
  try {
    run(`pwStart({ti: ${ti}, fromBar: 5, toBar: 8, writer: "amt"})`);
    assert.ok(await settle(() => val(`pw.open`)));
    run(`pwMine()`);
    assert.deepEqual(spanNotes(ti, 5, 8), before);
    assert.equal(val(`editUndo.length`), 0);
    const u = val(`usageDoc().counts`);
    assert.ok(u["part.mine"] && u["part.pass.amt"]);
    // a hand edit in between
    run(`pwShow(0)`);
    assert.equal(val(`pw.open`), true);
    run(`addSongNote(${ti}, {t: barStartTick(6), d: 240, p: 50, v: 80}); pushUndo({kind: "add", ti: ${ti}, ni: song.tracks[${ti}].notes.length - 1});`);
    assert.equal(val(`pwTop()`), false);
    run(`pwMine()`);
    assert.equal(val(`pw.line`), "you edited after the last take — use undo to step back");
    assert.ok(spanNotes(ti, 5, 8).some(n => n[2] === 50), "his edit stays");
    // after Keep, a late take only joins the list — it never plays over what he kept
    run(`pwShow(0); pwKeep();`);
    const undoLen = val(`editUndo.length`);
    run(`pwArrive(pw.jobs[0], {writer: "claude-sonnet", hits: [{t: barStartTick(5), d: 240, p: 45, v: 80}], note: "1 note · nothing fixed", jobId: pw.jobs[0].id, n: 2, round: pw.round})`);
    assert.equal(val(`pw.takes.length`), 2);
    assert.equal(val(`pw.open`), false);
    assert.equal(val(`editUndo.length`), undoLen);
    assert.match(val(`pw.ready`), /^take 2 \(Claude Sonnet\) is ready — Next ▸$/);
  } finally { bridgeOff(); }
});

test("away states: no bridge URL, unreachable, an old bridge, 503 install with the Claude take still landing, 409 wait-then-run, a job's own error as it came, the song switched mid-job", async () => {
  openScratch();
  const ti = tri();
  // no bridge configured
  run(`globalThis.__pwA = aiUrl; aiUrl = () => "";`);
  assert.throws(() => run(`pwStart({ti: ${ti}, fromBar: 5, toBar: 8})`), /connect the Mac bridge in ✦ AI settings first — parts are written there/);
  run(`aiUrl = __pwA;`);
  // unreachable
  let fake = fakeBridge({down: true});
  bridgeOn(fake);
  try {
    run(`pwStart({ti: ${ti}, fromBar: 5, toBar: 8, writer: "amt"})`);
    assert.ok(await settle(() => val(`pw.jobs[0].status`) === "error"));
    assert.equal(val(`pw.jobs[0].line`), "can't reach the Mac bridge — is it running, and is this device on the tailnet?");
  } finally { bridgeOff(); }
  // an older bridge with no /v1/parts
  fake = fakeBridge({post: {amt: {status: 404, body: {error: {message: "not found"}}}}});
  bridgeOn(fake);
  try {
    run(`pwStart({ti: ${ti}, fromBar: 5, toBar: 8, writer: "amt"})`);
    assert.ok(await settle(() => val(`pw.jobs[0].status`) === "error"));
    assert.equal(val(`pw.jobs[0].line`), "the Mac bridge needs an update to write parts");
  } finally { bridgeOff(); }
  // note model not installed: the Claude take still lands
  fake = fakeBridge({post: {amt: {status: 503, body: {error: {message: "note model not installed — run bridge/parts/install.sh on the Mac"}, install: true}}}});
  bridgeOn(fake);
  try {
    run(`pwStart({ti: ${ti}, fromBar: 5, toBar: 8, writer: "both"})`);
    assert.ok(await settle(() => val(`pw.takes.length`) === 1 && val(`pw.jobs[0].status`) === "error"));
    assert.equal(val(`pw.jobs[0].line`), "note model not installed — run bridge/parts/install.sh on the Mac");
    assert.equal(val(`pw.takes[0].writer`), "claude-sonnet");
    run(`openWritePart()`);
    assert.match(sheetText("pwjobs"), /Note model: note model not installed/);
    run(`document.getElementById("partsheet").classList.remove("on"); pwMine();`);
  } finally { bridgeOff(); }
  // 409: wait, then run
  let tries = 0;
  fake = fakeBridge({post: {amt: () => (++tries < 3 ? {status: 409, body: {error: {message: "the Mac is separating a recording — the note model waits for it"}}} : null)}});
  bridgeOn(fake);
  try {
    run(`pwStart({ti: ${ti}, fromBar: 5, toBar: 8, writer: "amt"})`);
    assert.ok(await settle(() => val(`pw.takes.length`) === 1), "ran after the wait");
    assert.equal(tries, 3);
    run(`pwMine()`);
  } finally { bridgeOff(); }
  // the job's own error, shown as it came (a usage limit passes through)
  fake = fakeBridge({polls: {"claude-fable": () => ({status: "error", error: "Claude Fable: usage limit reached · resets 5pm"})}});
  bridgeOn(fake);
  try {
    run(`pwStart({ti: ${ti}, fromBar: 5, toBar: 8, writer: "claude-fable"})`);
    assert.ok(await settle(() => val(`pw.jobs[0].status`) === "error"));
    assert.equal(val(`pw.jobs[0].line`), "Claude Fable: usage limit reached · resets 5pm");
  } finally { bridgeOff(); }
  // the song switched mid-job: the job is cancelled on the Mac, the take never lands
  fake = fakeBridge({polls: {amt: () => ({status: "running", stage: "write", bar: 1, bars: 4})}});
  bridgeOn(fake);
  try {
    run(`pwStart({ti: ${ti}, fromBar: 5, toBar: 8, writer: "amt"})`);
    assert.ok(await settle(() => fake.calls.filter(c => c.method === "GET").length >= 2));
    assert.match(val(`pw.jobs[0].line`), /^writing bar 1 of 4/);
    run(`setSong(parseMidi(new Uint8Array(${CAVE}).buffer), "local/pw-scratch-2.mid")`);
    assert.equal(val(`pw`), null);
    assert.ok(fake.calls.some(c => c.method === "DELETE"), "DELETE went to the Mac");
  } finally { bridgeOff(); }
});

test("a locked capture is refused; the act action write_part starts, drives and refuses", async () => {
  openScratch();
  run(`setSong(parseMidi(new Uint8Array(${CAVE}).buffer), "albums/nes/final-fantasy-i/songs/cave.mid"); localStorage.removeItem(draftStoreKey("albums/nes/final-fantasy-i/songs/cave.mid"));`);
  assert.throws(() => run(`pwStart({ti: 0, fromBar: 1, toBar: 4})`), /locked/);
  run(`openWritePart()`);
  assert.equal(val(`document.getElementById("partsheet").classList.contains("on")`), false);
  openScratch();
  const fake = fakeBridge();
  bridgeOn(fake);
  try {
    assert.ok(val(`askActOffered("write_part")`));
    const act = async a => JSON.stringify(await run(`askAct({do: [${JSON.stringify(a)}]}).catch(e => "ERR " + e.message)`));
    assert.match(await act({action: "write_part", track: "triangle", from_bar: 5, to_bar: 8, writer: "note model"}), /^"?Writing triangle, bars 5 through 8: Note model/);
    assert.ok(await settle(() => val(`pw.open`)));
    assert.match(await act({action: "write_part", take: "keep"}), /kept take 1 \(Note model\)/);
    assert.match(await act({action: "write_part", track: "triangle", from_bar: 1, to_bar: 4, writer: "haiku"}), /writer must be one of/);
    run(`song.tracks[1].drumsMark = true`);
    assert.match(await act({action: "write_part", track: "pulse2", from_bar: 1, to_bar: 4}), /the Drummer writes drums/);
    run(`delete song.tracks[1].drumsMark`);
    run(`askGeneral = true`);
    assert.equal(val(`askActOffered("write_part")`), false, "not in the song-free chat");
    run(`askGeneral = false`);
  } finally { bridgeOff(); }
});

test("review #1: Write on other bars while a take plays keeps that take first (its vote counted), then the new round starts clean", async () => {
  openScratch();
  const ti = tri();
  const fake = fakeBridge();
  bridgeOn(fake);
  try {
    run(`pwStart({ti: ${ti}, fromBar: 5, toBar: 8, writer: "amt"})`);
    assert.ok(await settle(() => val(`pw.open`)));
    const kept = spanNotes(ti, 5, 8);
    run(`pwStart({ti: ${ti}, fromBar: 9, toBar: 12, writer: "amt"})`);
    assert.ok(val(`usageDoc().counts["part.keep.amt"]`), "the old take was kept");
    assert.equal(fake.calls.filter(c => c.url.endsWith("/kept")).length, 1, "and the Mac heard the vote");
    assert.deepEqual(spanNotes(ti, 5, 8), kept, "the old take stays in bars 5 through 8");
    assert.ok(await settle(() => val(`pw.open && pw.t0 === barStartTick(9)`)), "the new take plays on the new bars");
    assert.equal(val(`pw.takes.length`), 1);
    assert.match(run(`pwKeep()`), /^kept take 1 \(Note model\)/, "Keep works on the new take (no throw)");
  } finally { bridgeOff(); }
});

test("review #2 + #3: after Keep a new round's first take plays at once; a second Keep votes only the new takes", async () => {
  openScratch();
  const ti = tri();
  const fake = fakeBridge();
  bridgeOn(fake);
  try {
    run(`pwStart({ti: ${ti}, fromBar: 5, toBar: 8, writer: "both"})`);
    assert.ok(await settle(() => val(`pw.takes.length`) === 2));
    run(`pwKeep()`);
    assert.equal(val(`pw.decided`), true);
    run(`pwStart({ti: ${ti}, fromBar: 5, toBar: 8, writer: "amt"})`);
    assert.equal(val(`pw.decided`), false);
    assert.ok(await settle(() => val(`pw.takes.length === 3 && pw.open`)), "the new round's take plays without a tap");
    assert.equal(val(`pw.takes[pw.active].round`), 2);
    const nKept = fake.calls.filter(c => c.url.endsWith("/kept")).length;
    const before = val(`usageDoc().counts`);
    run(`pwKeep()`);
    const kept = fake.calls.filter(c => c.url.endsWith("/kept")).slice(nKept);
    assert.equal(kept.length, 1, "only the new job is voted: " + kept.map(c => c.url).join());
    assert.equal(JSON.parse(kept[0].body).take, 1);
    const after = val(`usageDoc().counts`);
    assert.equal(after["part.pass.claude_sonnet"].n, before["part.pass.claude_sonnet"].n, "round one's takes are not passed over twice");
    assert.equal(after["part.keep.amt"].n, (before["part.keep.amt"] ? before["part.keep.amt"].n : 0) + 1);
  } finally { bridgeOff(); }
});

test("review #4-#7: a held note shortens the take under it; the prompt cap trims early bars, never headers; a Drummer audition ends the part audition; take_number must be a number; an empty note-model take says why", async () => {
  openScratch();
  const ti = tri();
  // #4: one of his notes rings from bar 4 into bar 5
  run(`song.tracks[${ti}].notes = song.tracks[${ti}].notes.filter(n => n.gone || n.t >= barStartTick(5) || n.t + n.d <= barStartTick(4)); addSongNote(${ti}, {t: barStartTick(5) - 60, d: 60 + beatTicks(), p: 40, v: 80});`);
  const {win} = val(`pwRequest({ti: ${ti}, fromBar: 5, toBar: 8})`);
  const tk = val(`pwTakeOf("claude-sonnet", {notes: [{bar: 5, beat: 1, dur_beats: 0.5, pitch: "A2"}, {bar: 5, beat: 1.5, dur_beats: 1, pitch: "C3"}, {bar: 6, beat: 1, dur_beats: 1, pitch: "E3"}]}, ${JSON.stringify(win)})`);
  const held = val(`barStartTick(5) + beatTicks()`);
  assert.ok(tk.hits.every(h => h.t >= held), JSON.stringify(tk.hits));
  assert.equal(tk.hits.length, 2);
  assert.match(tk.note, /moved or dropped 2 under a note held into the bars/);
  // #5
  const o = `{ti: ${ti}, fromBar: 9, toBar: 12, wb: 1, afterBar: 15, lo: 21, hi: 96}`;
  const full = val(`pwText(${o})`), small = val(`pwText({...${o}, maxText: 600 + Math.floor(pwText(${o}).length * 0.7)})`);
  assert.ok(small.length < full.length, "the cap trimmed");
  for (const h of full.split("\n").filter(l => /^T\d+ /.test(l))) assert.ok(small.includes(h), "header kept: " + h);
  assert.ok(full.includes("\n1|") || /\n1\|/.test(full), "bar 1 in the full text");
  assert.doesNotMatch(small, /\n1\|/, "bar 1 (earliest) trimmed first");
  // #6: a Drummer audition over the open part audition
  const fake = fakeBridge();
  bridgeOn(fake);
  try {
    run(`pwStart({ti: ${ti}, fromBar: 9, toBar: 12, writer: "amt"})`);
    assert.ok(await settle(() => val(`pw.open`)));
    run(`editUndo.push({kind: "group", entries: []}); drAud = {open: true};`);
    assert.equal(run(`pwKeep()`), "no take is playing");
    assert.equal(val(`pw.open`), false);
    run(`drAud = null`);
    // #7
    const act = async a => JSON.stringify(await run(`askAct({do: [${JSON.stringify(a)}]}).catch(e => "ERR " + e.message)`));
    assert.match(await act({action: "write_part", take: "remove", take_number: "two"}), /take_number must be a whole number/);
  } finally { bridgeOff(); }
  // amt returned nothing
  assert.equal(val(`pwTakeOf("amt", {notes: []}, ${JSON.stringify(win)}).empty`), "Note model wrote nothing — it needs a few bars of this part before the span to follow");
});

test("the request carries the song's display title (≤ 80 chars) beside the track-and-bars name, for the Mac's Agents row", () => {
  openScratch();
  const req = val(`pwRequest({ti: ${tri()}, fromBar: 5, toBar: 8, writer: "amt"}).req`);
  assert.equal(req.name, "triangle, bars 5 through 8");
  assert.equal(req.song, val(`songTitleOf(songKey)`));
  assert.ok(req.song.length > 0 && req.song.length <= 80, JSON.stringify(req.song));
  run(`globalThis.__pwKey = songKey; songKey = "local/" + "x".repeat(200) + ".mid"`);
  try { assert.ok(val(`pwRequest({ti: ${tri()}, fromBar: 5, toBar: 8}).req.song`).length <= 80); }
  finally { run(`songKey = __pwKey`); }
});

test("the note model is not on the Mac: the row offers Install when the bridge lets this device; Install posts once with the bridge headers, shows the progress, and ends 'installed'; a failed install says why and offers it again; an older bridge keeps its own sentence", async () => {
  openScratch();
  const ti = tri();
  const notInstalled = {status: 503, body: {error: {message: "note model not installed — run bridge/parts/install.sh on the Mac"}, install: true}};
  const addon = o => ({body: {addons: [{id: "dictation", state: "ready"}, Object.assign({id: "write-part", state: "not-installed", download: {bytes: 3e9, words: "3 GB"}, actions: ["install"]}, o)]}});
  // 1. installs: not-installed → running (two steps) → ready
  let phase = "none", polls = 0, posts = 0; const seen = [];
  let fake = fakeBridge({post: {amt: notInstalled}, addons: (method, u) => {
    if (method === "POST") { assert.match(u, /\/v1\/addons\/write-part\/install$/); posts++; phase = "run"; return {status: 200, body: {job: {action: "install", status: "running"}}}; }
    if (phase === "none") return addon({});
    polls++; seen.push(val(`pw.jobs[0].line`));
    if (polls === 1) return addon({state: "installing", actions: [], job: {action: "install", step: "Downloading the note model", pct: 0.42}});
    if (polls === 2) return addon({state: "installing", actions: [], job: {action: "install", step: "Checking the model"}});
    return addon({state: "ready", actions: []});
  }});
  bridgeOn(fake);
  try {
    run(`pwStart({ti: ${ti}, fromBar: 5, toBar: 8, writer: "both"})`);
    assert.ok(await settle(() => val(`pw.takes.length`) === 1 && val(`pw.jobs[0].status`) === "error"));
    assert.equal(val(`pw.jobs[0].line`), "note model not installed (3 GB)");
    assert.equal(val(`pw.jobs[0].canInstall`), true);
    assert.equal(val(`pw.takes[0].writer`), "claude-sonnet", "the Claude take still lands");
    run(`openWritePart()`);
    assert.match(sheetText("pwjobs"), /Note model: note model not installed \(3 GB\)\s*Install/);
    run(`pwInstall(pw.jobs[0].id)`);
    assert.ok(await settle(() => val(`pw.jobs[0].status`) === "installed"));
    assert.equal(val(`pw.jobs[0].line`), "note model installed — press Write again");
    assert.equal(posts, 1);
    assert.deepEqual(seen, ["starting the install…", "installing: downloading the note model, 42%", "installing: checking the model"], "the row's line at each poll");
    const post = fake.calls.find(c => c.method === "POST" && /\/v1\/addons\//.test(c.url));
    assert.equal(post.headers["x-nr-app"], "night-roll", "the app's bridge headers go with it");
    assert.doesNotMatch(sheetText("pwjobs"), /Install$/, "no button once installed");
    assert.equal(val(`pwInstall(pw.jobs[0].id) instanceof Promise`), true);
    assert.equal(posts, 1, "a second tap on a finished row starts nothing");
  } finally { bridgeOff(); }
  // 2. the install fails: its reason, and Install again
  phase = "none";
  fake = fakeBridge({post: {amt: notInstalled}, addons: method => {
    if (method === "POST") { phase = "run"; return {status: 200, body: {}}; }
    if (phase === "none") return addon({});
    return addon({last: {action: "install", status: "error", error: "needs 3 GB free; this Mac has 1.2 GB"}});
  }});
  bridgeOn(fake);
  try {
    run(`pwStart({ti: ${ti}, fromBar: 5, toBar: 8, writer: "amt"})`);
    assert.ok(await settle(() => val(`pw.jobs[0].status`) === "error"));
    run(`pwInstall(pw.jobs[0].id)`);
    assert.ok(await settle(() => /^install failed/.test(val(`pw.jobs[0].line`))));
    assert.equal(val(`pw.jobs[0].line`), "install failed: needs 3 GB free; this Mac has 1.2 GB");
    assert.equal(val(`pw.jobs[0].canInstall`), true);
  } finally { bridgeOff(); }
  // 3. the bridge refuses this device (no token): its sentence, as it came
  fake = fakeBridge({post: {amt: notInstalled}, addons: method => method === "POST" ? {status: 403, body: {error: {message: "installing an add-on is for the Mac's own board"}}} : addon({})});
  bridgeOn(fake);
  try {
    run(`pwStart({ti: ${ti}, fromBar: 5, toBar: 8, writer: "amt"})`);
    assert.ok(await settle(() => val(`pw.jobs[0].status`) === "error"));
    run(`pwInstall(pw.jobs[0].id)`);
    assert.ok(await settle(() => /own board/.test(val(`pw.jobs[0].line`))));
  } finally { bridgeOff(); }
  // 4. the bridge does not offer install to this device: its own sentence, no button
  fake = fakeBridge({post: {amt: notInstalled}, addons: () => addon({actions: []})});
  bridgeOn(fake);
  try {
    run(`pwStart({ti: ${ti}, fromBar: 5, toBar: 8, writer: "amt"})`);
    assert.ok(await settle(() => val(`pw.jobs[0].status`) === "error"));
    assert.equal(val(`pw.jobs[0].line`), "note model not installed — run bridge/parts/install.sh on the Mac");
    assert.equal(val(`!!pw.jobs[0].canInstall`), false);
  } finally { bridgeOff(); }
});
