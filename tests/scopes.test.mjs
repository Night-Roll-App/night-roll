// tests/scopes.test.mjs — the Retro Player's Scopes view (retro-player#16, src/player/scopes.js): the steady trigger,
// the view button and its remembered choice, one cell per voice, the mute tap, the one-mix song, the tap delay that
// follows the playhead's output latency, and the pause when hidden or stopped.
import test from "node:test";
import assert from "node:assert/strict";
import { createApp } from "./harness.mjs";

// values made in the app's realm compare by value once they cross as JSON
const J = (app, expr) => JSON.parse(app.run("JSON.stringify(" + expr + ")"));

function installSong(app, tracks) {
  app.run(`
    song = {ppq: 480, timesig: [4, 4], tempos: [{tick: 0, usq: 500000, sec: 0}], tracks: ${JSON.stringify(tracks)}};
    songKey = "albums/starters/moonlight-sonata-1.mid";
    trackState = song.tracks.map(() => ({muted: false, solo: false}));
  `);
}
const NOTE = [{t: 0, d: 480, p: 60, v: 80}];
const THREE = [{name: "pulse1", notes: NOTE}, {name: "pulse2", notes: NOTE}, {name: "", notes: []}, {name: "triangle", notes: NOTE}];

// ---- the trigger (pure)

test("scopeTrigger: a sine at any phase triggers on its rising crossing, and the drawn window is the same wave", async () => {
  const app = await createApp({edition: "player"});
  const out = J(app, `(() => {
    const res = [];
    for (let k = 0; k < 16; k++) {
      const ph = k * Math.PI * 2 / 16, buf = new Float32Array(SCOPE_FFT);
      for (let i = 0; i < buf.length; i++) buf[i] = 0.3 * Math.sin(2 * Math.PI * i / 100 + ph);
      const r = scopeTrigger(buf);
      res.push({found: r.found, before: buf[r.at - 1] - r.mean, at: buf[r.at] - r.mean, first: Array.from(scopeColumns(buf, r.at, SCOPE_WIN, 8, r.mean))});
    }
    return res;
  })()`);
  for (const [k, r] of out.entries()) {
    assert.ok(r.found, `phase ${k}: found`);
    assert.ok(r.before <= 0 && r.at > 0, `phase ${k}: rising crossing (${r.before} → ${r.at})`);
    // the step at a crossing is 0.3·2π/100 ≈ 0.019: the trigger lands on a whole sample, so two phases' windows differ by
    // at most about one sample's step (a free-running window would differ by up to the whole wave, 0.6)
    for (let c = 0; c < 8; c++) assert.ok(Math.abs(r.first[c] - out[0].first[c]) < 0.04, `phase ${k} column ${c}: steady`);
  }
});

test("scopeTrigger: noise in the band does not fire; a 0..1 square triggers on its rising edge; silence, no crossing and a short buffer free-run", async () => {
  const app = await createApp({edition: "player"});
  const r = J(app, `(() => {
    const N = SCOPE_FFT, sq = new Float32Array(N), sil = new Float32Array(N), ramp = new Float32Array(N), wig = new Float32Array(N);
    for (let i = 0; i < N; i++) sq[i] = (Math.floor((i + 37) / 64) % 2) ? 0 : 1; // a pulse wave above zero: a DC offset of 0.5
    for (let i = 0; i < N; i++) ramp[i] = 1 - i / N; // one fall: below the mean only after it, never rising again
    // small noise that crosses the mean every sample but never goes below -10% of the peak, then a ±0.5 square from 800
    // (low first): a plain zero-crossing trigger would fire on the noise at once; this one waits for the square's edge
    for (let i = 0; i < N; i++) wig[i] = i < 800 ? 0.03 * ((i % 2) ? 1 : -1) : (Math.floor((i - 800) / 100) % 2 ? 0.5 : -0.5);
    const s = scopeTrigger(sq), z = scopeTrigger(sil), u = scopeTrigger(ramp), w = scopeTrigger(wig), short = scopeTrigger(new Float32Array(100));
    return {s, sAt: [sq[s.at - 1], sq[s.at]], z, u, w, short, last: N - SCOPE_WIN};
  })()`);
  assert.ok(r.s.found, "square found");
  assert.deepEqual(r.sAt, [0, 1], "the square's rising edge");
  assert.ok(Math.abs(r.s.mean - 0.5) < 0.02, "against the mean, not zero");
  assert.deepEqual([r.z.found, r.z.at], [false, r.last], "silence: the newest window");
  assert.deepEqual([r.u.found, r.u.at], [false, r.last], "a falling ramp: no rising crossing");
  assert.ok(r.w.found && r.w.at === 900, `noise inside the band never fires; the square's rising edge at 900 does (got ${r.w.at})`);
  assert.deepEqual([r.short.found, r.short.at], [false, 0], "a buffer shorter than the window");
});

test("scopeHold and scopeGrid: the peak rises at once and falls slowly; cells by width", async () => {
  const app = await createApp({edition: "player"});
  assert.equal(app.run(`scopeHold(0.1, 0.5)`), 0.5);
  assert.ok(Math.abs(app.run(`scopeHold(0.5, 0)`) - 0.5 * 0.97) < 1e-9);
  assert.equal(app.run(`scopeGrid(3, 1000, 600).cols`), 1, "three voices or fewer: one column");
  assert.equal(app.run(`scopeGrid(5, 360, 600).cols`), 2);
  assert.equal(app.run(`scopeGrid(5, 700, 600).cols`), 3);
  assert.equal(app.run(`scopeGrid(8, 1000, 600).cols`), 4);
  assert.equal(app.run(`scopeGrid(30, 360, 600).cellH`), 80, "too many to fit: the floor height, the box scrolls");
});

// ---- the view

test("scopes: the choice over the notes shows Scopes and leaves it; one cell per sounding voice, its name and track colour", async () => {
  const app = await createApp({edition: "player"});
  installSong(app, THREE);
  assert.equal(app.run(`scope.view`), "roll");
  assert.equal(app.el("playerscopes").hidden, true);
  app.el("pviewscopes").click();
  assert.equal(app.run(`scope.view`), "scopes");
  assert.equal(app.el("playerscopes").hidden, false);
  assert.equal(app.el("pviewscopes").getAttribute("aria-pressed"), "true");
  const cells = J(app, `scope.cells.map(c => ({ti: c.ti, name: c.name, color: c.color, label: c.nameEl.textContent}))`);
  assert.deepEqual(cells.map(c => c.ti), [0, 1, 3], "the empty track has no scope");
  assert.deepEqual(cells.map(c => c.label), ["Pulse 1", "Pulse 2", "Triangle"], "the lanes' words");
  for (const c of cells) assert.equal(c.color, app.run(`trackColor(${c.ti})`), "the track's colour");
  app.el("pviewlanes").click();
  assert.equal(app.run(`scope.view`), "roll");
  assert.equal(app.el("playerscopes").hidden, true);
  assert.equal(app.el("pviewscopes").getAttribute("aria-pressed"), "false");
});

test("scopes: tapping a scope mutes and unmutes that voice; a solo elsewhere dims it and says so", async () => {
  const app = await createApp({edition: "player"});
  installSong(app, THREE);
  app.run(`notesSetView("scopes")`);
  const cell = app.run(`scope.cells[1].el`);
  cell.click();
  assert.equal(app.run(`trackState[1].muted`), true, "the tap muted pulse2");
  assert.equal(cell.getAttribute("aria-pressed"), "true");
  assert.equal(app.run(`scope.cells[1].nameEl.textContent`), "Pulse 2 · muted");
  assert.ok(cell.classList.contains("muted"), "dimmed");
  assert.equal(app.run(`trackAudible(1)`), false, "and it is silent");
  cell.click();
  assert.equal(app.run(`trackState[1].muted`), false, "a second tap unmutes it");
  assert.equal(cell.getAttribute("aria-pressed"), "false");
  assert.equal(app.run(`scope.cells[1].nameEl.textContent`), "Pulse 2");
  assert.ok(!cell.classList.contains("muted"));
  // a solo on pulse1 from the Tracks tab: the next sync dims pulse2 and the triangle, in words too (never dimness alone)
  app.run(`trackState[0].solo = true; scopesSync();`);
  assert.ok(app.run(`scope.cells[1].el.classList.contains("muted")`), "solo elsewhere dims");
  assert.equal(app.run(`scope.cells[1].nameEl.textContent`), "Pulse 2 · silent (solo)", "not muted: silenced by the solo");
  assert.equal(app.run(`scope.cells[0].nameEl.textContent`), "Pulse 1 · alone");
  assert.equal(cell.getAttribute("aria-pressed"), "false");
  assert.ok(!app.run(`scope.cells[0].el.classList.contains("muted")`), "the solo voice is not dimmed");
});

test("scopes: a song that is one recording shows one scope for the mix and says why; a voiced song does not", async () => {
  const app = await createApp({edition: "player"});
  installSong(app, [{name: "Recording", kind: "audio", notes: []}]);
  app.run(`notesSetView("scopes")`);
  assert.equal(app.run(`scope.cells.length`), 1);
  assert.equal(app.run(`scope.cells[0].ti`), -1, "the mix cell");
  assert.equal(app.el("pscopenote").hidden, false);
  assert.match(app.el("pscopenote").textContent, /One wave for the whole song: it is kept as a single mixed recording/);
  assert.equal(app.run(`scope.cells[0].el.getAttribute("aria-pressed")`), null, "not a mute button");
  installSong(app, THREE);
  app.run(`scopesSync()`);
  assert.equal(app.run(`scopeMixReason()`), null);
  assert.equal(app.el("pscopenote").hidden, true);
  assert.equal(app.run(`scope.cells.length`), 3);
});

test("scopes: each tap's delay is the playhead's output latency and follows a route change", async () => {
  const app = await createApp({edition: "player"});
  installSong(app, THREE);
  app.run(`ensureAudio(); [0, 1, 3].forEach(ti => trackGain(ti)); outLatencyNative = 0.2; notesSetView("scopes"); scopesEnsureTaps();`);
  assert.equal(app.run(`scope.taps.length`), 3);
  assert.ok(app.run(`scope.taps.every((t, i) => t.srcs[0] === trackGains[scope.cells[i].ti])`), "each tap is on its voice's fader");
  assert.ok(app.run(`scope.taps.every(t => Math.abs(t.delay.delayTime.value - outputLatencySec()) < 1e-9)`), "delay = output latency");
  assert.ok(Math.abs(app.run(`scope.taps[0].delay.delayTime.value`) - 0.2) < 1e-9);
  app.run(`outLatencyNative = 0.05; scopesEnsureTaps();`);
  assert.ok(Math.abs(app.run(`scope.taps[0].delay.delayTime.value`) - 0.05) < 1e-9, "a new route: the delay follows");
  app.run(`outLatencyNative = 5; scopesEnsureTaps();`);
  assert.equal(app.run(`scope.taps[0].delay.delayTime.value`), 1, "a bad figure clamps to the playhead's own cap");
  // stop() rebuilds the faders: the taps follow the new ones on the next frame
  app.run(`trackGains = []; [0, 1, 3].forEach(ti => trackGain(ti)); scopesEnsureTaps();`);
  assert.ok(app.run(`scope.taps.every((t, i) => t.srcs[0] === trackGains[scope.cells[i].ti])`), "rewired to the rebuilt faders");
});

test("scopes: hidden, paused, sheet open or roll view, nothing draws and no tap is left; shown and playing, it runs", async () => {
  const app = await createApp({edition: "player"});
  installSong(app, THREE);
  app.run(`ensureAudio(); [0, 1, 3].forEach(ti => trackGain(ti)); playing = true; notesSetView("scopes");`);
  assert.equal(app.run(`scope.running`), true, "playing in view: running");
  app.run(`scopesFrame(1000); scopesFrame(1040);`);
  assert.equal(app.run(`scope.frames`), 2);
  assert.equal(app.run(`scope.taps.length`), 3, "taps while running");
  const doc = app.context.document;
  doc.hidden = true; app.docDispatch({type: "visibilitychange"});
  assert.equal(app.run(`scope.running`), false, "hidden: stopped");
  assert.equal(app.run(`scope.taps.length`), 0, "hidden: no tap left on the audio graph");
  app.run(`scopesFrame(2000); scopesFrame(2100);`);
  assert.equal(app.run(`scope.frames`), 2, "hidden: no frame drawn");
  doc.hidden = false; app.docDispatch({type: "visibilitychange"});
  assert.equal(app.run(`scope.running`), true, "shown again: running");
  app.run(`scopesFrame(3000);`);
  assert.equal(app.run(`scope.frames`), 3);
  app.run(`window.dispatchEvent({type: "pagehide"})`);
  assert.equal(app.run(`scope.running`), false, "pagehide: stopped");
  app.run(`scopesSync()`);
  app.run(`playing = false; scopesSync();`);
  assert.deepEqual([app.run(`scope.running`), app.run(`scope.taps.length`)], [false, 0], "paused: stopped");
  app.run(`playing = true; scopesSync(); document.getElementById("playersheet").classList.add("on"); scopesSync();`);
  assert.equal(app.run(`scope.running`), false, "the sheet over it: stopped");
  app.run(`document.getElementById("playersheet").classList.remove("on"); scopesSync();`);
  assert.equal(app.run(`scope.running`), true);
  app.run(`notesSetView("lanes")`);
  assert.deepEqual([app.run(`scope.running`), app.run(`scope.taps.length`)], [false, 0], "roll view: stopped");
});

test("scopes: pageshow after a pagehide (the app back from the background) draws again", async () => {
  const app = await createApp({edition: "player"});
  installSong(app, THREE);
  app.run(`ensureAudio(); [0, 1, 3].forEach(ti => trackGain(ti)); playing = true; notesSetView("scopes");`);
  app.run(`window.dispatchEvent({type: "pagehide"})`);
  assert.deepEqual([app.run(`scope.running`), app.run(`scope.taps.length`)], [false, 0], "in the background: stopped, no taps");
  app.run(`scopesFrame(5000)`);
  assert.equal(app.run(`scope.frames`), 0, "no frame drawn in the background");
  app.run(`window.dispatchEvent({type: "pageshow"})`);
  assert.equal(app.run(`scope.running`), true, "back: running");
  app.run(`scopesFrame(6000)`);
  assert.deepEqual([app.run(`scope.frames`), app.run(`scope.taps.length`)], [1, 3], "back: drawing, taps rebuilt");
});

// AC5 (docs/plans/2026-12-21-scope-cost.md): every drawn frame's cost lands in scope.cost, and the work a frame does
// (8 voices of real waveforms: read, trigger, columns, stroke) is bounded and the same every frame: one read, one clear
// and one stroke per voice, one point per pixel column, and no new buffers after the first frame. The vm's clock stands
// still, so the app's performance.now is the real one here; the milliseconds are logged, never asserted (a shared CI
// runner's speed is not the app's: the Mac read 1.4 ms p95 here, a runner 4.1 ms). The ms budget is the browser
// runs': tools/scope-bench.mjs (3 minutes, the Mac) and tests/e2e/scopes-cost.spec.mjs.
test("scopes: drawing cost is measured per frame; 8 voices, 300 frames, the same bounded work each frame", async () => {
  const app = await createApp({edition: "player"});
  const EIGHT = Array.from({length: 8}, (_, i) => ({name: "voice" + (i + 1), notes: NOTE}));
  installSong(app, EIGHT);
  app.run(`ensureAudio(); song.tracks.forEach((t, ti) => trackGain(ti)); playing = true; notesSetView("scopes");
    scope.cells.forEach((c, i) => { c.w = 300; c.h = 60; c.x = 0; c.y = i * 100; });`);
  app.context.performance.now = () => Number(process.hrtime.bigint()) / 1e6;
  // each voice a different wave at its own pitch: square, saw, triangle, sine, noise, so the trigger does real work.
  // Made once; a read copies the window at a moving phase, as a real analyser copies its ring (the fake costs a copy)
  app.run(`globalThis.__scopeOps = {read: 0, clear: 0, stroke: 0, point: 0};
  scopesEnsureTaps(); scope.taps.forEach((t, i) => {
    const ops = globalThis.__scopeOps;
    const per = 40 + i * 13, wave = new Float32Array(SCOPE_FFT + per);
    for (let k = 0; k < wave.length; k++) {
      const x = (k % per) / per;
      wave[k] = 0.4 * [x < 0.5 ? 1 : -1, 2 * x - 1, 1 - 4 * Math.abs(x - 0.5), Math.sin(2 * Math.PI * x), Math.random() * 2 - 1][i % 5];
    }
    let ph = 0;
    t.an.getFloatTimeDomainData = buf => { ph = (ph + 17) % per; buf.set(wave.subarray(ph, ph + buf.length)); ops.read++; };
  });`);
  // a counting 2d context: what each frame asks of the canvas
  app.run(`(() => {
    const ops = globalThis.__scopeOps, g = {globalAlpha: 1, strokeStyle: "", lineWidth: 1, lineJoin: "",
      clearRect() { ops.clear++; }, beginPath() {}, moveTo() { ops.point++; }, lineTo() { ops.point++; }, stroke() { ops.stroke++; }};
    document.getElementById("pscopecanvas").getContext = () => g;
  })()`);
  const snap = () => J(app, `(() => { const o = {...globalThis.__scopeOps}; for (const k in globalThis.__scopeOps) globalThis.__scopeOps[k] = 0; return o; })()`);
  app.run(`scopesFrame(1000)`); // the first frame makes each cell's column buffer
  snap();
  app.run(`globalThis.__scopeKeep = {buf: scope.buf, last: scope.cells.map(c => c.last)}`);
  const per = [];
  for (let f = 1; f < 300; f++) { app.run(`scopesFrame(${1000 + f * 34})`); per.push(snap()); }
  const st = J(app, `({frames: scope.frames, ring: scope.cost.length, stats: scopeCostStats(scope.cost), found: scope.cells.map(c => c.found),
    sameBuf: scope.buf === __scopeKeep.buf, sameLast: scope.cells.every((c, i) => c.last === __scopeKeep.last[i])})`);
  assert.equal(st.frames, 300, "every frame drew");
  assert.equal(st.ring, 300, "every frame's cost recorded");
  assert.equal(st.stats.n, 300);
  assert.ok(app.run(`scope.cost.every(x => typeof x === "number" && x >= 0)`), "each a measured figure");
  assert.deepEqual(st.found.slice(0, 4), [true, true, true, true], "the pitched waves triggered (real work, not free-running)");
  // the work is bounded and does not grow: 8 reads, 8 clears, 8 strokes and 8 × 300 points, every one of 299 frames
  const want = {read: 8, clear: 8, stroke: 8, point: 8 * 300};
  for (const [f, o] of per.entries()) assert.deepEqual(o, want, `frame ${f + 1}: the same work`);
  assert.ok(st.sameBuf && st.sameLast, "no new buffers after the first frame");
  console.log(`scope frame cost (vm, 8 voices, 300 frames; logged, not asserted): median ${st.stats.median.toFixed(3)} ms, p95 ${st.stats.p95.toFixed(3)} ms, max ${st.stats.max.toFixed(3)} ms`);
  // the ring keeps the last 600 frames
  for (let f = 0; f < 400; f++) app.run(`scopesFrame(${20000 + f * 34})`);
  assert.deepEqual([app.run(`scope.frames`), app.run(`scope.cost.length`)], [700, 600], "a ring of the last 600");
  assert.deepEqual(J(app, `scopeCostStats([])`), {n: 0, median: null, p95: null, max: null});
  assert.deepEqual(J(app, `scopeCostStats([3, 1, 2, 4])`), {n: 4, median: 3, p95: 4, max: 4});
});

test("scopes: the view is remembered on this device; a bad value boots in the roll; other editions never touch it", async () => {
  const app = await createApp({edition: "player"});
  app.run(`notesSetView("scopes")`);
  assert.equal(app.store.get("nr-player-notes"), "scopes");
  const storage = {"nr-player-notes": "scopes", "ff1roll-mode": "learning"};
  const again = await createApp({edition: "player", storage});
  installSong(again, THREE); again.run(`scopesSync()`);
  assert.equal(again.run(`scope.view`), "scopes", "a relaunch comes back in Scopes, with the first song");
  assert.equal(again.el("playerscopes").hidden, false);
  const bad = await createApp({edition: "player", storage: {"nr-player-notes": "weird", "ff1roll-mode": "learning"}});
  installSong(bad, THREE); bad.run(`scopesSync()`);
  assert.equal(bad.run(`scope.view`), "roll");
  const web = await createApp({storage: {"nr-player-notes": "scopes", "ff1roll-mode": "learning"}});
  assert.equal(web.run(`scope.view`), "roll", "the DAW never reads it");
  web.run(`scopesSync()`);
  assert.ok(!web.lsWrites.includes("nr-player-notes"), "nor writes it");
});

test("scopes: Help's show_scopes opens Scopes (never toggles it back) and closes the sheet", async () => {
  const app = await createApp({edition: "player"});
  installSong(app, THREE);
  app.run(`playerSheetOpen("help"); PLAYER_HELP_ACTIONS.show_scopes.run();`);
  assert.equal(app.run(`scope.view`), "scopes");
  assert.ok(!app.el("playersheet").classList.contains("on"), "the sheet closed");
  app.run(`PLAYER_HELP_ACTIONS.show_scopes.run();`);
  assert.equal(app.run(`scope.view`), "scopes", "already showing: stays");
});

test("scopes: the line over the cells says Play first, how to mute while live, and that a pause holds the waves; muting while paused flattens that wave", async () => {
  const app = await createApp({edition: "player"});
  installSong(app, THREE);
  app.run(`ensureAudio(); [0, 1, 3].forEach(ti => trackGain(ti)); notesSetView("scopes");`);
  assert.equal(app.el("pscopehint").textContent, app.run(`SCOPE_HINT_PLAY`), "nothing played yet");
  app.run(`playing = true; scopesSync(); scopesFrame(1000);`);
  assert.equal(app.el("pscopehint").textContent, app.run(`SCOPE_HINT_LIVE`));
  assert.ok(app.run(`scope.cells[0].last !== null`), "a frame keeps each wave's picture");
  app.run(`player.pausedAt = 3.2; playing = false; scopesSync();`);
  assert.equal(app.el("pscopehint").textContent, app.run(`SCOPE_HINT_PAUSED`), "paused: the waves hold");
  assert.ok(app.run(`scope.cells[1].last !== null`), "the picture is kept");
  app.run(`scope.cells[1].el.click()`);
  assert.equal(app.run(`scope.cells[1].last`), null, "muted while paused: flat, as it would be playing");
  assert.ok(app.run(`scope.cells[0].last !== null`), "the others keep their shape");
  app.run(`player.pausedAt = 0; scopesSync();`);
  assert.equal(app.el("pscopehint").textContent, app.run(`SCOPE_HINT_PLAY`), "stopped at the start: flat again, Play first");
  assert.ok(app.run(`scope.cells.every(c => c.last === null)`));
});
