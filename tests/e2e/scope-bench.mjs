// The Scopes drawing-cost run (retro-player#16 AC5, docs/plans/2026-12-21-scope-cost.md), shared by the short spec in
// the Playwright suite (tests/e2e/scopes-cost.spec.mjs) and the 3 minute run on the Mac (tools/scope-bench.mjs).
// The page is the player edition (src/edition.js rewritten on the way in) with a REAL AudioContext: the browser must
// be launched with --disable-audio-output (and --mute-audio on the Mac), so nothing can reach a speaker. A real,
// multi-voice song (Lantern Keep "Ambush", the album's own, looping) plays with Scopes on; the run reads each frame's
// drawing cost (S.scope.cost), the audio thread's underruns (AudioContext.playbackStats), the audio clock against
// the wall clock, the page's frame interval and long tasks. Durations are timed on the audio clock, not a sleep.

export const BENCH_SONG = ["Ambush", "albums/originals/lantern-keep/ambush.mid"];

// a made-up song of `n` voices (the repo's own have fewer): a MIDI file served at SCOPES_SONG(n), long notes low and high
export const SCOPES_SONG = n => ["Voices " + n, `albums/originals/lantern-keep/voices-${n}.mid`];
export function scopesMidi(n) {
  const str = s => [s.length, ...Buffer.from(s)], u32 = x => [x >>> 24, x >>> 16 & 255, x >>> 8 & 255, x & 255];
  const names = ["triangle", "pulse1", "pulse2", "noise"], chunk = d => [...Buffer.from("MTrk"), ...u32(d.length), ...d];
  const tracks = Array.from({ length: n }, (_, i) => {
    const d = [0, 0xff, 3, ...str(i < 4 ? names[i] : "wave" + (i - 3))], ch = i % 9, p = i ? 45 + i % 24 : 28; // the triangle holds the lowest E of a bass, 41 Hz
    for (let k = 0; k < 20; k++) d.push(0, 0x90 | ch, p, 90, 0x9e, 0x00, 0x80 | ch, p, 0); // 8 beats each
    return chunk([...d, 0, 0xff, 0x2f, 0]);
  });
  return Buffer.from([...Buffer.from("MThd"), ...u32(6), 0, 1, 0, n + 1, 1, 0xe0, ...chunk([0, 0xff, 0x51, 3, 7, 0xa1, 0x20, 0, 0xff, 0x2f, 0]), ...tracks.flat()]);
}
export async function routeScopesSongs(page) {
  await page.route("**/voices-*.mid*", r => r.fulfill({ contentType: "audio/midi", body: scopesMidi(+/voices-(\d+)/.exec(r.request().url())[1]) }));
}

// open index.html at `base` as the player edition; every request off `base` is refused (no network, no archive render)
export async function openPlayer(page, base) {
  const origin = new URL(base).origin;
  await page.addInitScript(() => { window.__NR_EXPOSE = true; try { if (!localStorage.getItem("ff1roll-mode")) localStorage.setItem("ff1roll-mode", "learning"); } catch (e) {} });
  await page.route(u => u.origin !== origin, r => r.abort());
  await page.route("**/src/edition.js", async r => {
    const res = await r.fetch();
    const body = (await res.text()).replace('export const EDITION = "web";', 'export const EDITION = "player";');
    await r.fulfill({ response: res, body });
  });
  await page.goto(new URL("/index.html", base).href);
  await page.waitForFunction(() => { try { return !!song && document.body.dataset.edition === "player"; } catch (e) { return false; } }, null, { timeout: 30000 });
}

// wait until the song's audio clock has run `secs` more seconds
async function audioFor(page, secs) {
  const t0 = await page.evaluate(() => audio.currentTime);
  await page.waitForFunction(t => audio.currentTime - t >= 0, t0 + secs, { polling: 250, timeout: secs * 2000 + 30000 });
}

// play the song, Scopes on (or the roll, `scopes: false`), measure for `seconds` of audio → the figures
export async function scopeBench(page, { seconds = 10, scopes = true, song: pick = BENCH_SONG } = {}) {
  await page.evaluate(s => playerQueueStart([s], 0), pick);
  await page.waitForFunction(() => playing && audio && audio.state === "running", null, { timeout: 30000 });
  // a fresh profile's first boot opens the player sheet (the library) over the roll; the run is about the view under it
  await page.evaluate(() => playerSheetClose());
  await page.waitForFunction(() => !document.getElementById("playersheet").classList.contains("on"), null, { timeout: 15000 });
  if (scopes) await page.click("#pviewscopes");
  if (scopes) await page.waitForFunction(() => scope.running && scope.taps.length > 0, null, { timeout: 15000 });
  await audioFor(page, 2); // past the first notes' setup: measure the steady state
  await page.evaluate(() => {
    const B = window.__bench = { iv: [], longTasks: 0, cost: [], lastFrame: scope.frames, stops: 0, voices: scope.cells.length };
    const ps = audio.playbackStats;
    B.stats0 = ps ? { ev: ps.underrunEvents, dur: ps.underrunDuration, total: ps.totalDuration } : null;
    B.ctx0 = audio.currentTime; B.wall0 = performance.now();
    let last = performance.now();
    const f = t => { B.iv.push(t - last); last = t; B.raf = requestAnimationFrame(f); };
    B.raf = requestAnimationFrame(f);
    try { B.obs = new PerformanceObserver(l => { B.longTasks += l.getEntries().length; }); B.obs.observe({ type: "longtask", buffered: false }); } catch (e) { /* no long-task timing */ }
    // scope.cost is a ring of the last 600 frames (20 s at 30 a second): take the new ones every 5 s
    B.take = () => {
      const now = scope.frames, from = Math.max(B.lastFrame, now - scope.cost.length);
      for (let k = from; k < now; k++) B.cost.push(scope.cost[k % 600]);
      B.lastFrame = now;
      if (!playing) B.stops++;
    };
    B.timer = setInterval(B.take, 5000);
  });
  await audioFor(page, seconds);
  return page.evaluate(() => {
    const B = window.__bench;
    B.take(); clearInterval(B.timer); cancelAnimationFrame(B.raf); if (B.obs) B.obs.disconnect();
    const ps = audio.playbackStats;
    const q = (a, p) => { const s = [...a].sort((x, y) => x - y); return s.length ? +s[Math.min(s.length - 1, Math.floor(p * s.length))].toFixed(2) : null; };
    const iv = B.iv.slice(2), c = scopeCostStats(B.cost), r3 = x => x === null ? null : +x.toFixed(3);
    return {
      audioSec: +(audio.currentTime - B.ctx0).toFixed(2),
      wallSec: +((performance.now() - B.wall0) / 1000).toFixed(2),
      clockLagMs: +((performance.now() - B.wall0) - (audio.currentTime - B.ctx0) * 1000).toFixed(1),
      voices: B.voices, heard: scope.taps.map(t => +t.hold.toFixed(3)), // each voice's held peak: real sound reached the taps
      frames: c.n, costMedian: r3(c.median), costP95: r3(c.p95), costMax: r3(c.max),
      underrunEvents: ps && B.stats0 ? ps.underrunEvents - B.stats0.ev : null,
      underrunMs: ps && B.stats0 ? +((ps.underrunDuration - B.stats0.dur) * 1000).toFixed(1) : null,
      statsSec: ps && B.stats0 ? +(ps.totalDuration - B.stats0.total).toFixed(2) : null,
      ivMedian: q(iv, 0.5), ivP95: q(iv, 0.95), longTasks: B.longTasks,
      stillPlaying: playing, stops: B.stops,
    };
  });
}

// the background pause in a real page: hidden → no frame and no tap; shown → drawing again. → {hidden, shown}
export async function scopeHiddenCheck(page) {
  const setHidden = h => page.evaluate(h => { Object.defineProperty(document, "hidden", { configurable: true, get: () => h }); document.dispatchEvent(new Event("visibilitychange")); return scope.frames; }, h);
  const f0 = await setHidden(true);
  await audioFor(page, 1);
  const hidden = await page.evaluate(f0 => ({ frames: scope.frames - f0, running: scope.running, taps: scope.taps.length }), f0);
  const f1 = await setHidden(false);
  await audioFor(page, 1);
  const shown = await page.evaluate(f1 => ({ frames: scope.frames - f1, running: scope.running, taps: scope.taps.length }), f1);
  return { hidden, shown };
}
