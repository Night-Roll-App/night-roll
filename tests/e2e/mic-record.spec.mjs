// Mic record end to end (src/input/mic.js, story night-roll#61, docs/plans/2026-12-21-mic-record.md "Done-test").
// Headless Chromium only, never a real microphone and never sound: a fake capture device loops
// tests/e2e/fixtures/click-500ms.wav (tools/make-click-fixture.mjs) and audio output is disabled. The AudioContext is
// the browser's own (this spec never uses helpers.mjs openApp, whose AudioContext is an inert fake), so the worklet,
// the context clock and the decode all run for real. Run: npx playwright test tests/e2e/mic-record.spec.mjs --project=chromium
import { test, expect } from "@playwright/test";
import path from "node:path";
import { fileURLToPath } from "node:url";

const HERE = path.dirname(fileURLToPath(import.meta.url));
const CLICK = path.join(HERE, "fixtures", "click-500ms.wav");
const OPFS = "/index.html?folder=opfs";
const NAME = "e2e-mic";
const KEY = "albums/compositions/nightroll/" + NAME + ".mid";
const SHOTS = process.env.NR_MIC_SHOTS || ""; // a folder: the UI walk's screenshots at two sizes (off in CI)

// launchOptions replaces the project's, it does not merge: the project's two flags are repeated here
test.use({ launchOptions: { args: [
  "--autoplay-policy=no-user-gesture-required",
  "--disable-audio-output",
  "--use-fake-device-for-media-stream",
  "--use-fake-ui-for-media-stream",
  "--use-file-for-fake-audio-capture=" + CLICK,
] }, permissions: ["microphone"] });

async function wipe(page) {
  await page.evaluate(async n => {
    const root = await navigator.storage.getDirectory();
    for await (const [e] of root.entries()) await root.removeEntry(e, { recursive: true });
    for (const k of Object.keys(localStorage)) if (k.includes(n)) localStorage.removeItem(k);
  }, NAME);
}
async function open(page, { ok = true, gumReject = null, webview = false } = {}) {
  await page.addInitScript(() => { try { localStorage.setItem("ff1roll-mode", "learning"); } catch (e) {} });
  // the iPad app's WKWebView: its capture track reports no latency (Chromium's does)
  if (webview) await page.addInitScript(() => {
    const g = MediaStreamTrack.prototype.getSettings;
    MediaStreamTrack.prototype.getSettings = function () { const s = g.call(this); delete s.latency; return s; };
  });
  if (ok) await page.addInitScript(() => { try { localStorage.setItem("ff1roll-mic-ok", "1"); } catch (e) {} });
  if (gumReject) await page.addInitScript(name => {
    navigator.mediaDevices.getUserMedia = () => Promise.reject(new DOMException("Permission denied", name));
  }, gumReject);
  // MIDI is not under test: CI's Chromium refuses Web MIDI, and every tap's "MIDI blocked: …" then overwrote the
  // status line these tests read (PR #64's e2e run). An empty, granted MIDI keeps that line the microphone's.
  await page.addInitScript(() => {
    navigator.requestMIDIAccess = () => Promise.resolve({ inputs: new Map(), outputs: new Map(), onstatechange: null,
      addEventListener() {}, removeEventListener() {} });
  });
  await page.addInitScript(() => { window.__NR_EXPOSE = true; });
  await page.route(/^(?!.*localhost)/, r => r.abort());
  page.on("dialog", d => { page.__dialogs = (page.__dialogs || 0) + 1; d.dismiss().catch(() => {}); });
  await page.goto(OPFS);
  await page.waitForFunction(() => { try { return !!song; } catch (e) { return false; } }, null, { timeout: 15000 });
}
// an editable composition saved in the OPFS folder, with an audio track (the fixture tone at bar 5) selected
async function songWithAudioTrack(page) {
  await wipe(page);
  await page.evaluate(async n => {
    localStorage.removeItem("ff1roll-ghtoken");
    createComposition(120, 4, 4);
    await saveSongAs("compositions/nightroll", n);
    const r = await fetch("/tests/e2e/fixtures/tone.wav");
    playCursor = 4 * barTicks();
    await importAudioFiles([{ name: "tone.wav", bytes: new Uint8Array(await r.arrayBuffer()), type: "audio/wav" }]);
    selTrack = song.tracks.length - 1; playCursor = 0; renderTrackbar();
  }, NAME);
}
// a real AudioContext whose clock moves: a stubbed or stalled one fails here, not as a pass on zeros
async function realContext(page) {
  const c = await page.evaluate(async () => {
    ensureAudio(); await resumeAudio();
    const t0 = audio.currentTime;
    for (let i = 0; i < 50 && audio.currentTime === t0; i++) await new Promise(r => setTimeout(r, 20));
    return { real: audio instanceof AudioContext && !!audio.audioWorklet && typeof audio.createMediaStreamSource === "function", moved: audio.currentTime > t0 };
  });
  expect(c.real).toBe(true);
  expect(c.moved).toBe(true);
}
// requests from the ● tap on: nothing leaves this machine, nothing is sent
function watchNet(page) {
  const reqs = [];
  const on = r => reqs.push({ url: r.url(), method: r.method() });
  page.on("request", on);
  return () => {
    page.off("request", on);
    return reqs.filter(r => !/^(http:\/\/localhost[:/]|blob:|data:)/.test(r.url) || r.method === "POST" || r.method === "PUT");
  };
}
// ● (a real tap), run until `sec` song seconds past playT0, ● again; the new clip decoded → its facts
const takeFiles = page => page.evaluate(() => { const out = []; forEachClip(c => { if (/^take-/.test(c.file)) out.push(c.file); }); return out; });
async function recordTake(page, sec, before = null) {
  const had = await takeFiles(page);
  await page.click("#recbtn");
  await page.waitForFunction(() => !!(micTake && micTake.started), null, { timeout: 20000 });
  if (before) await before();
  await page.waitForFunction(s => audio.currentTime >= micTake.playT0 + s, sec, { timeout: 60000, polling: 50 });
  const t = await page.evaluate(() => ({ fromSec: micTake.fromSec, playT0: micTake.playT0, lat: micTake.lat, at: micTake.at, ti: micTake.ti }));
  await page.click("#recbtn");
  await page.waitForFunction(() => !micTake, null, { timeout: 20000 });
  await page.waitForFunction(had => { let ok = false; forEachClip(c => { if (/^take-/.test(c.file) && !had.includes(c.file) && c.status !== "pending" && c.status !== "decoding") ok = true; }); return ok; }, had, { timeout: 20000 });
  t.file = (await takeFiles(page)).find(x => !had.includes(x));
  return t;
}
// the Capacitor shell as the page sees it (night-roll-app AppDelegate.swift), put in after boot so only the mic path
// meets it: App.getInfo → the Settings name, NowPlaying.latency → {sec, inSec}. Calls land on window.__nativeCalls.
async function asShell(page) {
  await page.evaluate(() => {
    window.__nativeCalls = [];
    window.Capacitor = { isNativePlatform: () => true, nativePromise: (p, m) => {
      window.__nativeCalls.push(p + "." + m);
      if (p === "App" && m === "getInfo") return Promise.resolve({ name: "NR Web Dev" });
      if (p === "NowPlaying" && m === "latency") return Promise.resolve({ sec: 0.03, inSec: 0.012 });
      return Promise.reject(new Error("no " + p));
    } };
  });
}
// onsets (|x| > thr, 150 ms refractory) of the newest take's clip, as song seconds
async function clipOnsets(page, file) {
  return page.evaluate(file => {
    let c = null;
    forEachClip(x => { if (x.file === file) c = x; });
    if (!c || c.status !== "ready") return { status: c && c.status };
    const d = c.buffer.getChannelData(0), sr = c.buffer.sampleRate, out = [];
    let last = -1e9;
    for (let i = 0; i < d.length; i++) if (Math.abs(d[i]) > 0.01 && i - last > 0.15 * sr) { out.push(tickToSec(song, c.at) + i / sr - c.offset); last = i; }
    return { status: c.status, at: c.at, file: c.file, offset: c.offset, onsets: out, dur: c.dur };
  }, file);
}
const beatErrMs = (sec, beat = 0.5) => 1000 * (sec - Math.round(sec / beat) * beat);
const median = a => { const s = a.slice().sort((x, y) => x - y); return s[s.length >> 1]; };

test.describe("mic record", () => {
  test.skip(({ browserName }) => browserName !== "chromium", "fake capture device + OPFS: chromium only");
  test.afterEach(async ({ page }) => { await wipe(page).catch(() => {}); expect(page.__dialogs || 0).toBe(0); });

  test("loopback: metronome clicks land on their beats within 10 ms", async ({ page }) => {
    test.setTimeout(120000);
    await open(page);
    await songWithAudioTrack(page);
    await realContext(page);
    // the app's own click → a 50 ms delay (speaker + air + mic) → the recorder, reported latencies 30 + 20 ms
    const wire = (inLat, outLat) => page.evaluate(([i, o]) => {
      met.follow = "follow"; met.countIn = true;
      ensureMetGain();
      if (!window.__loop || window.__loop.ctx !== audio) {
        const d = audio.createDelay(1); d.delayTime.value = 0.05;
        const g = audio.createGain();
        metGain.connect(d); d.connect(g);
        window.__loop = { ctx: audio, node: g };
      }
      micTest = { node: window.__loop.node, inLat: i, outLat: o };
      return metGain.context === audio;
    }, [inLat, outLat]);
    expect(await wire(0.02, 0.03)).toBe(true);
    await page.evaluate(() => metStart());
    const net = watchNet(page);
    const res = {};
    // 1. from bar 2, four bars, compensated; the count-in bar's four clicks reach the capture before the kept part
    await page.evaluate(() => { playCursor = barTicks(); });
    let countIn = null;
    const t1 = await recordTake(page, 8.2, async () => {
      await page.waitForFunction(() => audio.currentTime >= micTake.playT0 + 0.3, null, { timeout: 20000, polling: 50 });
      countIn = await page.evaluate(() => { // onsets in the raw capture during the count-in bar, as offsets from each count-in beat + 50 ms
        const j = micBlocksJoin(micTake.blocks), sr = audio.sampleRate;
        return [0, 1, 2, 3].map(b => { // the first sample over 0.01 within 20 ms of the beat, in ms from it
          const want = micTake.playT0 - 2 + b * 0.5 + 0.05, k0 = Math.max(0, Math.round((want - 0.02) * sr) - j.frame0), k1 = Math.min(j.data.length, Math.round((want + 0.02) * sr) - j.frame0);
          for (let k = k0; k < k1; k++) if (Math.abs(j.data[k]) > 0.01) return Math.round(((j.frame0 + k) / sr - want) * 1e4) / 10;
          return null;
        });
      });
    });
    expect(t1.at).toBe(4 * 480);
    expect(countIn.every(x => x !== null), "a click for each count-in beat: " + JSON.stringify(countIn)).toBe(true);
    const o1 = await clipOnsets(page, t1.file);
    expect(o1.status).toBe("ready");
    const e1 = o1.onsets.filter(s => s >= t1.fromSec - 0.01).map(s => beatErrMs(s));
    expect(e1.length).toBeGreaterThanOrEqual(16);
    res.barLine = { n: e1.length, worstMs: Math.max(...e1.map(Math.abs)), meanMs: e1.reduce((a, b) => a + b, 0) / e1.length };
    // 2. from an off-grid cursor (bar 2 + 137 ticks): anchored on the 16th before, padded, still on the beats
    await page.evaluate(() => { playCursor = barTicks() + 137; });
    const t2 = await recordTake(page, 4.2);
    expect(t2.at).toBe(4 * 480 + 120);
    const o2 = await clipOnsets(page, t2.file);
    const e2 = o2.onsets.filter(s => s >= t2.fromSec - 0.01).map(s => beatErrMs(s));
    expect(e2.length).toBeGreaterThanOrEqual(8);
    res.offGrid = { n: e2.length, worstMs: Math.max(...e2.map(Math.abs)) };
    // 3. control: the same 50 ms path with the compensation zeroed reads 40-60 ms late
    await wire(0, 0);
    await page.evaluate(() => { playCursor = barTicks(); });
    const t3 = await recordTake(page, 4.2);
    const o3 = await clipOnsets(page, t3.file);
    const e3 = o3.onsets.filter(s => s >= t3.fromSec + 0.1).map(s => beatErrMs(s));
    expect(e3.length).toBeGreaterThanOrEqual(6);
    res.control = { n: e3.length, meanMs: e3.reduce((a, b) => a + b, 0) / e3.length };
    await page.evaluate(() => { metHalt(); micTest = null; });
    console.log("AC3 loopback: " + JSON.stringify(res));
    for (const e of [...e1, ...e2]) expect(Math.abs(e)).toBeLessThanOrEqual(10);
    for (const e of e3) { expect(e).toBeGreaterThanOrEqual(45); expect(e).toBeLessThanOrEqual(55); }
    expect(net()).toEqual([]);
  });

  test("fake mic: placement matches an independent tap within 10 ms", async ({ page }) => {
    test.setTimeout(90000);
    await open(page);
    await songWithAudioTrack(page);
    await realContext(page);
    await page.evaluate(() => { met.countIn = false; micTest = null; playCursor = barTicks() + 137; });
    const net = watchNet(page);
    const t = await recordTake(page, 4.2, () => page.evaluate(async () => { // a tap of the test's own on the same source: none of the recorder's code
      const src = 'registerProcessor("nr-tap", class extends AudioWorkletProcessor { constructor() { super(); this.last = -1e9; }' +
        " process(inp) { const ch = inp[0] && inp[0][0]; if (ch) for (let i = 0; i < ch.length; i++) { const f = currentFrame + i;" +
        " if (Math.abs(ch[i]) > 0.1 && f - this.last > 0.15 * sampleRate) { this.last = f; this.port.postMessage(f); } } return true; } });";
      if (window.__tapCtx !== audio) { await audio.audioWorklet.addModule(URL.createObjectURL(new Blob([src], { type: "text/javascript" }))); window.__tapCtx = audio; }
      const tap = new AudioWorkletNode(audio, "nr-tap");
      window.__tapF = []; tap.port.onmessage = e => window.__tapF.push(e.data);
      const z = audio.createGain(); z.gain.value = 0;
      micTake.src.connect(tap); tap.connect(z); z.connect(audio.destination);
    }));
    expect(t.at).toBe(4 * 480 + 120);
    const tapF = await page.evaluate(() => window.__tapF);
    const sr = await page.evaluate(() => audio.sampleRate);
    const o = await clipOnsets(page, t.file);
    expect(o.status).toBe("ready");
    const tapPos = tapF.map(F => t.fromSec + F / sr - t.playT0 - t.lat).filter(p => p > t.fromSec + 0.02 && p < t.fromSec + o.dur - 0.3);
    expect(tapPos.length).toBeGreaterThanOrEqual(5);
    const pairs = tapPos.map(p => { const c = o.onsets.reduce((b, x) => Math.abs(x - p) < Math.abs(b - p) ? x : b, Infinity); return { tap: p, clip: c, ms: 1000 * (c - p) }; });
    const gaps = pairs.slice(1).map((p, i) => ({ clip: p.clip - pairs[i].clip, tap: p.tap - pairs[i].tap }));
    const clipGaps = o.onsets.slice(1).map((x, i) => x - o.onsets[i]), tapGaps = tapF.slice(1).map((F, i) => (F - tapF[i]) / sr);
    console.log("AC3 fake mic: " + JSON.stringify({ n: pairs.length, worstMs: Math.max(...pairs.map(p => Math.abs(p.ms))), offsetsMs: pairs.map(p => Math.round(p.ms * 100) / 100),
      gapDiffMaxMs: Math.max(...gaps.map(g => Math.abs(g.clip - g.tap) * 1000)), medianGap: median(clipGaps), tapMedianGap: median(tapGaps) }));
    for (const p of pairs) expect(Math.abs(p.ms)).toBeLessThanOrEqual(10);
    for (const g of gaps) expect(Math.abs(g.clip - g.tap) * 1000).toBeLessThanOrEqual(1);
    // the fake device loops the 0.5 s file every ~514.5 ms as the context clock reads it (the tap sees it too): the
    // take keeps the source's own period to within 1 ms — no dropped blocks, no wrong rate in our code (review F11)
    expect(Math.abs(median(clipGaps) - median(tapGaps)) * 1000).toBeLessThanOrEqual(1);
    expect(median(clipGaps)).toBeGreaterThan(0.45);
    expect(median(clipGaps)).toBeLessThan(0.6);
    expect(net()).toEqual([]);
  });

  test("fake mic: record from bar 2 with count-in", async ({ page }) => {
    test.setTimeout(60000);
    await open(page);
    await songWithAudioTrack(page);
    await realContext(page);
    await page.evaluate(() => { met.countIn = true; micTest = null; playCursor = barTicks(); metGain = null; });
    const net = watchNet(page);
    const tap0 = await page.evaluate(() => audio.currentTime);
    const t = await recordTake(page, 1.2);
    expect(t.playT0 - tap0).toBeGreaterThanOrEqual(2); // the count-in bar (2 s at 120 bpm) before the song moves
    expect(await page.evaluate(() => !!metGain && metGain.context === audio)).toBe(true); // the count-in made the click's gain
    const o = await clipOnsets(page, t.file);
    expect(o.at).toBe(await page.evaluate(() => barTicks()));
    expect(o.status).toBe("ready");
    expect(await page.evaluate(() => instOpen)).toBe(false);
    expect(net()).toEqual([]);
  });

  test("iPad app web view: getUserMedia is allowed, a take lands, the input delay is the shell's", async ({ page }) => {
    test.setTimeout(60000);
    await open(page, { webview: true });
    await songWithAudioTrack(page);
    await realContext(page);
    await asShell(page);
    await page.evaluate(() => { met.countIn = false; micTest = null; });
    const net = watchNet(page);
    let inLat = null;
    const t = await recordTake(page, 1.2, async () => { inLat = await page.evaluate(() => micTake.inLat); });
    expect(inLat).toBe(0.012); // the track gave none: the shell's AVAudioSession figure, asked once the stream was open
    expect(await page.evaluate(() => window.__nativeCalls)).toContain("NowPlaying.latency");
    const o = await clipOnsets(page, t.file);
    expect(o.status).toBe("ready");
    expect(net()).toEqual([]);
  });

  test("iPad app web view: a refusal names the app as the Settings app lists it", async ({ page }) => {
    await open(page, { gumReject: "NotAllowedError", webview: true });
    await songWithAudioTrack(page);
    await realContext(page);
    await asShell(page);
    await page.evaluate(() => { micTest = null; });
    await page.click("#recbtn");
    await expect(page.locator("#confirmsheet")).toHaveClass(/\bon\b/);
    await expect(page.locator("#cfTitle")).toHaveText("Microphone blocked");
    await expect(page.locator("#cfBody")).toContainText("Open the Settings app › NR Web Dev and turn Microphone on");
    await page.click("#cfOk");
    await expect(page.locator("#noteinfo")).toContainText("microphone blocked — nothing was recorded");
  });

  test("take: nudge, trim, one undo, save, reload", async ({ page }) => {
    test.setTimeout(90000);
    await open(page);
    await wipe(page);
    await page.evaluate(async n => { localStorage.removeItem("ff1roll-ghtoken"); createComposition(120, 4, 4); await saveSongAs("compositions/nightroll", n); playCursor = 0; }, NAME);
    await realContext(page);
    await page.evaluate(() => { met.countIn = false; micTest = null; });
    const net = watchNet(page);
    const tracks0 = await page.evaluate(() => song.tracks.length);
    // ＋∿ → Record with the microphone: the first take makes its track
    await page.click('[aria-label="Add audio track"]');
    await expect(page.locator("#auaddmic")).toBeVisible();
    await page.click("#auaddmic");
    await page.waitForFunction(() => !!(micTake && micTake.started), null, { timeout: 20000 });
    await page.waitForFunction(() => audio.currentTime >= micTake.playT0 + 3, null, { timeout: 20000, polling: 50 });
    await page.click("#recbtn");
    await page.waitForFunction(() => !micTake && song.tracks.some(t => t.name === "mic 1" && t.clips[0].status === "ready"), null, { timeout: 20000 });
    const ti = await page.evaluate(() => song.tracks.findIndex(t => t.name === "mic 1"));
    expect(await page.evaluate(() => song.tracks.length)).toBe(tracks0 + 1);
    expect(await page.evaluate(() => viewMode)).toBe("tracks"); // a new track's take is shown where it can be seen
    // one undo removes the take, redo brings it back
    await page.evaluate(() => editUndoPop());
    expect(await page.evaluate(() => song.tracks.length)).toBe(tracks0);
    await expect(page.locator("#noteinfo")).toContainText("undid: the take on mic 1 (a new track)");
    await page.evaluate(() => editRedoPop());
    await page.waitForFunction(i => song.tracks[i] && song.tracks[i].kind === "audio" && song.tracks[i].clips[0].status === "ready", ti, { timeout: 10000 });
    // nudge one 16th later, trim 0.5 s off the end
    const before = await page.evaluate(i => { const c = song.tracks[i].clips[0]; return { at: c.at, len: clipLen(c), file: c.file }; }, ti);
    await page.evaluate(i => { moveClip(i, 0, 120); trimClip(i, 0, "R", -480); }, ti);
    const edited = await page.evaluate(i => { const c = song.tracks[i].clips[0]; return { at: c.at, offset: c.offset, len: c.len, file: c.file }; }, ti);
    expect(edited.at).toBe(before.at + 120);
    expect(edited.len).toBeCloseTo(before.len - 0.5, 2);
    // Save: the take's bytes land beside the .mid
    await page.evaluate(async () => { await publishSong(songKey, ghHeaders("folder"), () => {}); });
    const saved = await page.evaluate(async f => { const b = await folderRead("albums/compositions/nightroll/e2e-mic.audio/" + f); return { size: b ? b.size : 0, where: song.tracks.find(t => t.name === "mic 1").clips[0].where }; }, edited.file);
    expect(saved.size).toBeGreaterThan(1000);
    expect(saved.where).toBe("folder");
    expect(net()).toEqual([]);
    // forget this device's copies, reload: the take comes back from the folder, where it was left
    await page.evaluate(async ([n, f]) => {
      for (const k of Object.keys(localStorage)) if (k.includes(n)) localStorage.removeItem(k);
      await idbAudioDelete("albums/compositions/nightroll/" + n + ".mid|" + f);
    }, [NAME, edited.file]);
    await page.goto(OPFS);
    await page.waitForFunction(() => { try { return !!song && Object.keys(CATALOG).length > 0; } catch (e) { return false; } }, null, { timeout: 15000 });
    await page.evaluate(async k => { if (songKey !== k) await loadSong(k); if (song && song.notesReady) await song.notesReady; }, KEY);
    await page.waitForFunction(k => songKey === k && song.tracks.some(t => t.name === "mic 1" && t.kind === "audio" && t.clips[0].status === "ready"), KEY, { timeout: 15000 });
    const again = await page.evaluate(() => { const c = song.tracks.find(t => t.name === "mic 1").clips[0]; return { at: c.at, offset: c.offset, len: c.len, where: c.where, file: c.file }; });
    expect(again).toEqual({ ...edited, where: "folder" });
    await page.evaluate(() => { setViewMode("tracks"); selTrack = song.tracks.findIndex(t => t.name === "mic 1"); renderTrackbar(); draw(); });
    await page.screenshot({ path: path.join(HERE, "..", "..", "docs", "plans", "2026-12-21-mic-record-take.png") });
  });

  test("an Untitled song: ＋∿ is in the track bar and File › Record the microphone… records a new track", async ({ page }) => {
    test.setTimeout(60000);
    await open(page);
    await wipe(page);
    await page.evaluate(() => { createComposition(120, 4, 4); playCursor = 0; met.countIn = false; micTest = null; renderTrackbar(); });
    expect(await page.evaluate(() => songKey.startsWith("local/"))).toBe(true);
    await expect(page.locator('[aria-label="Add audio track"]')).toBeVisible();
    await realContext(page);
    const tracks0 = await page.evaluate(() => song.tracks.length);
    await page.evaluate(() => document.getElementById("filemicrec").click());
    await page.waitForFunction(() => !!(micTake && micTake.started), null, { timeout: 20000 });
    await page.waitForFunction(() => audio.currentTime >= micTake.playT0 + 1, null, { timeout: 20000, polling: 50 });
    expect(await page.evaluate(() => document.getElementById("micmeter").classList.contains("on"))).toBe(true);
    await page.click("#recbtn");
    await page.waitForFunction(n => !micTake && song.tracks.length === n + 1 && song.tracks[n].name === "mic 1", tracks0, { timeout: 20000 });
    expect(await page.evaluate(() => document.getElementById("micmeter").classList.contains("on"))).toBe(false);
  });

  test("first use shows the reason sheet", async ({ page }) => {
    test.setTimeout(60000);
    await open(page, { ok: false });
    await songWithAudioTrack(page);
    await realContext(page);
    await page.evaluate(() => { micTest = null; met.countIn = false; });
    const net = watchNet(page);
    await page.click("#recbtn");
    await expect(page.locator("#cfTitle")).toHaveText("Use the microphone?");
    await expect(page.locator("#cfBody")).toContainText("It is not sent anywhere else.");
    await page.screenshot({ path: path.join(HERE, "..", "..", "docs", "plans", "2026-12-21-mic-record-mic-reason.png") });
    // Not now: nothing opens, nothing is remembered
    await page.click("#cfCancel");
    expect(await page.evaluate(() => ({ m: micTake, ok: localStorage.getItem("ff1roll-mic-ok") }))).toEqual({ m: null, ok: null });
    await expect(page.locator("#noteinfo")).toContainText("not now — nothing was recorded");
    // Escape is Not now too
    await page.click("#recbtn");
    await expect(page.locator("#confirmsheet")).toHaveClass(/\bon\b/); // the title is still the last sheet's: wait for this one
    await expect(page.locator("#cfTitle")).toHaveText("Use the microphone?");
    await page.keyboard.press("Escape");
    await expect(page.locator("#confirmsheet")).not.toHaveClass(/\bon\b/);
    expect(await page.evaluate(() => micTake)).toBe(null);
    // Continue: the browser's own prompt (answered by the fake UI), then the take
    await page.click("#recbtn");
    await expect(page.locator("#cfTitle")).toHaveText("Use the microphone?");
    await page.click("#cfOk");
    await page.waitForFunction(() => !!(micTake && micTake.started), null, { timeout: 20000 });
    await page.waitForFunction(() => audio.currentTime >= micTake.playT0 + 1, null, { timeout: 20000, polling: 50 });
    await page.click("#recbtn");
    await page.waitForFunction(() => !micTake && song.tracks.some(t => t.kind === "audio" && t.clips.some(c => /^take-/.test(c.file))), null, { timeout: 20000 });
    expect(await page.evaluate(() => localStorage.getItem("ff1roll-mic-ok"))).toBe("1");
    expect(net()).toEqual([]);
  });

  test.describe("refusal", () => {
    test.use({ permissions: [] }); // the gUM stub refuses; the Permissions API may read "denied" too: same message

    test("refusal shows an in-app message", async ({ page }) => {
      await open(page, { gumReject: "NotAllowedError" });
      await songWithAudioTrack(page);
      await realContext(page);
      await page.evaluate(() => { micTest = null; });
      const net = watchNet(page);
      await page.click("#recbtn");
      await expect(page.locator("#confirmsheet")).toHaveClass(/\bon\b/);
      await expect(page.locator("#cfTitle")).toHaveText("Microphone blocked");
      await expect(page.locator("#cfBody")).toContainText("site settings");
      await expect(page.locator("#cfBody")).toContainText("＋∿ › Record with the microphone");
      await expect(page.locator("#cfCancel")).toBeHidden();
      await page.screenshot({ path: path.join(HERE, "..", "..", "docs", "plans", "2026-12-21-mic-record-mic-refused.png") });
      expect(await page.evaluate(() => ({ micTake, recording, playing }))).toEqual({ micTake: null, recording: false, playing: false });
      await page.click("#cfOk");
      await expect(page.locator("#confirmsheet")).not.toHaveClass(/\bon\b/);
      await expect(page.locator("#noteinfo")).toContainText("microphone blocked — nothing was recorded"); // not "opening the microphone…"
      expect(net()).toEqual([]);
    });

  });

  test("UI walk screenshots: blank song, File menu, the ＋∿ menu, the reason sheet, the refusal, count-in, recording, the stopped take", async ({ page }) => {
    test.skip(!SHOTS, "set NR_MIC_SHOTS=<folder> to take them");
    test.setTimeout(180000);
    await open(page, { ok: false });
    for (const [w, h] of [[1180, 820], [390, 844]]) {
      await page.setViewportSize({ width: w, height: h });
      const shot = n => page.screenshot({ path: path.join(SHOTS, `${n}-${w}x${h}.png`) });
      // a new blank song: the ＋∿ chip and File › Record the microphone…
      await wipe(page);
      await page.evaluate(() => { localStorage.removeItem("ff1roll-mic-ok"); createComposition(120, 4, 4); setViewMode("roll"); playCursor = 0; micTest = null; met.countIn = false; trackExpand = true; renderTrackbar(); });
      await shot("01-blank-song");
      await page.click("#filesheetbtn");
      await expect(page.locator("#filemicrec")).toBeVisible();
      await shot("02-file-menu");
      await page.click("#filemicrec");
      await expect(page.locator("#confirmsheet")).toHaveClass(/\bon\b/);
      await expect(page.locator("#cfTitle")).toHaveText("Use the microphone?");
      await shot("03-reason-new-track");
      await page.keyboard.press("Escape");
      await expect(page.locator("#confirmsheet")).not.toHaveClass(/\bon\b/);
      await shot("04-not-now");
      // keyboard: Tab to ＋∿, Return opens its menu with focus inside
      await page.focus('[aria-label="Add audio track"]');
      await page.keyboard.press("Enter");
      await expect(page.locator("#auaddmic")).toBeVisible();
      await shot("05-chip-menu-keyboard");
      await page.keyboard.press("Escape");
      // refusal
      await page.evaluate(() => { window.__gum = navigator.mediaDevices.getUserMedia; navigator.mediaDevices.getUserMedia = () => Promise.reject(new window.DOMException("Permission denied", "NotAllowedError")); localStorage.setItem("ff1roll-mic-ok", "1"); });
      await page.click('[aria-label="Add audio track"]');
      await page.click("#auaddmic");
      await expect(page.locator("#cfTitle")).toHaveText("Microphone blocked");
      await shot("06-refused");
      await page.click("#cfOk");
      await shot("07-after-refusal");
      await page.evaluate(() => { navigator.mediaDevices.getUserMedia = window.__gum; });
      // a take with the count-in on: the count-down, then the level meter
      await realContext(page);
      await page.evaluate(() => { met.countIn = true; });
      await page.click('[aria-label="Add audio track"]');
      await page.click("#auaddmic");
      await page.waitForFunction(() => !!(micTake && micTake.started), null, { timeout: 20000 });
      await page.waitForFunction(() => audio.currentTime >= micTake.playT0 - 1.2 && audio.currentTime < micTake.playT0 - 0.6, null, { timeout: 20000, polling: 20 });
      await shot("08-count-in");
      await page.waitForFunction(() => audio.currentTime >= micTake.playT0 + 2.2, null, { timeout: 20000, polling: 50 });
      await shot("09-recording");
      await page.click("#recbtn");
      await page.waitForFunction(() => !micTake && song.tracks.some(t => t.kind === "audio" && t.clips.some(c => /^take-/.test(c.file) && c.status === "ready")), null, { timeout: 20000 });
      await page.waitForFunction(() => viewMode === "tracks", null, { timeout: 5000 });
      await shot("10-stopped-tracks-view");
      // the audio chip selected: ● wears the mic badge, the status says so
      await page.evaluate(() => { met.countIn = false; selTrack = 0; renderTrackbar(); });
      await page.click('#trackbar .chip[data-ti="' + (await page.evaluate(() => song.tracks.findIndex(t => t.name === "mic 1"))) + '"]');
      await shot("11-audio-chip-selected");
      await page.evaluate(() => editUndoPop());
      await shot("12-undo");
      await page.evaluate(() => { footerHidden = true; applyChrome(); setInfo("recording the microphone onto mic 1 · 0:02 · tap Stop or record to finish"); });
      await shot("13-folded-bar-status"); // the floating ▴ never covers the status line's start
      await page.evaluate(() => { footerHidden = false; applyChrome(); });
      await page.evaluate(() => setViewMode("roll"));
    }
  });
});
