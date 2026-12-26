// Retro Player Scopes, AC5 (retro-player#16, docs/plans/2026-12-21-scope-cost.md): the short version of the drawing-cost
// run (the 3 minute one is tools/scope-bench.mjs, on the Mac). A real AudioContext (playwright.config.mjs launches
// chromium with --disable-audio-output: no device, no sound) plays Lantern Keep "Ambush" with Scopes on for 10 s of
// audio: every frame's cost is read, the audio thread's underruns are read, and a hidden page stops drawing.
// Chromium only: AudioContext.playbackStats and a real audio graph without a device.
import { test, expect } from "@playwright/test";
import { openPlayer, routeScopesSongs, scopeBench, scopeHiddenCheck, SCOPES_SONG } from "./scope-bench.mjs";

// a voice stands in the same place in Lanes and in Scopes, scrolled or not, playing or paused (to-do #3232)
for (const [w, h, text] of [[320, 568, 16], [390, 844, 16], [390, 844, 32], [844, 390, 16], [1194, 834, 16], [1024, 1366, 16]]) test(`a voice's row is where its lane is: ${w}x${h}, text ${text}`, async ({ page, baseURL, browserName }) => {
  test.skip(browserName !== "chromium", "plays through a real AudioContext with no device: chromium only");
  test.setTimeout(60000);
  await page.setViewportSize({ width: w, height: h });
  await openPlayer(page, baseURL); await routeScopesSongs(page);
  await page.evaluate(px => { document.documentElement.style.fontSize = px + "px"; window.dispatchEvent(new Event("resize")); }, text);
  const rows = sel => page.evaluate(sel => [...document.querySelectorAll(sel)].map(e => { const r = e.getBoundingClientRect(), l = e.firstElementChild, b = l.getBoundingClientRect(); return [l.children[1].textContent, r.top, r.height, b.left, b.top]; }), sel);
  for (const n of [4, 24]) {
    await page.evaluate(s => { document.getElementById("pviewlanes").click(); playerQueueStart([s], 0); playerSheetClose(); }, SCOPES_SONG(n));
    await page.waitForFunction(n => playing && lanes.cells.length === n, n);
    await page.evaluate(() => { const b = document.getElementById("playerlanes"); b.scrollTop = 170; });
    await page.waitForFunction(() => lanes.top === document.getElementById("playerlanes").scrollTop);
    if (n === 24) expect(await page.evaluate(() => lanes.top)).toBe(170);
    const lanesAt = await rows("#planegrid .plane");
    expect(lanesAt.length).toBe(n);
    await page.evaluate(() => document.getElementById("pviewscopes").click());
    await page.waitForFunction(() => scope.drawn);
    expect(await rows("#pscopegrid .pscope")).toEqual(lanesAt);
    await page.evaluate(() => document.getElementById("playerplay").click());
    await page.waitForFunction(() => !playing && !scope.running);
    expect(await rows("#pscopegrid .pscope")).toEqual(lanesAt);
    // scrolled in Scopes: the lanes follow
    if (n === 24) {
      await page.evaluate(() => { document.getElementById("playerscopes").scrollTop = 60; }); await page.waitForFunction(() => lanes.top === 60);
      await page.evaluate(() => document.getElementById("pviewlanes").click());
      expect(await page.evaluate(() => document.getElementById("playerlanes").scrollTop)).toBe(60);
    }
  }
});

test.describe("scopes drawing cost", () => {
  test.skip(({ browserName }) => browserName !== "chromium", "a real AudioContext with no device + playbackStats: chromium only");

  test("10 s of Scopes on a real song: cost per frame inside budget, underruns measured, hidden stops drawing", async ({ page, baseURL }) => {
    test.setTimeout(120000);
    await openPlayer(page, baseURL);
    const r = await scopeBench(page, { seconds: 10 });
    console.log("scopes cost (10 s):", JSON.stringify(r));
    expect(r.voices).toBeGreaterThan(1);
    expect(r.frames).toBeGreaterThan(100);
    expect(r.costP95).not.toBeNull(); // every frame's cost was read
    // the 2 ms budget is the Mac's (tools/scope-bench.mjs): a shared CI runner's speed is not the app's, so CI logs it
    if (process.env.CI) console.log(`scopes cost p95 ${r.costP95} ms (CI: logged, the budget is checked on the Mac)`);
    else expect(r.costP95).toBeLessThan(2);
    expect(r.stillPlaying).toBe(true);
    // the zero-underrun gate is the Mac's 3 minute run; a shared CI runner only has to report the figure
    expect(typeof r.underrunEvents).toBe("number");
    const p = await scopeHiddenCheck(page);
    expect(p.hidden).toEqual({ frames: 0, running: false, taps: 0 });
    expect(p.shown.running).toBe(true);
    expect(p.shown.frames).toBeGreaterThan(0);
  });

  test("24 voices on an iPad: 5 s inside the same budget", async ({ page, baseURL }) => {
    test.setTimeout(120000);
    await page.setViewportSize({ width: 1366, height: 1024 });
    await openPlayer(page, baseURL); await routeScopesSongs(page);
    const r = await scopeBench(page, { seconds: 5, song: SCOPES_SONG(24) });
    console.log("scopes cost (24 voices):", JSON.stringify(r));
    expect(r.voices).toBe(24);
    expect(r.frames).toBeGreaterThan(50);
    if (!process.env.CI) expect(r.costP95).toBeLessThan(2);
  });
});
