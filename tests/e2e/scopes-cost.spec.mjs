// Retro Player Scopes, AC5 (retro-player#16, docs/plans/2026-12-21-scope-cost.md): the short version of the drawing-cost
// run (the 3 minute one is tools/scope-bench.mjs, on the Mac). A real AudioContext (playwright.config.mjs launches
// chromium with --disable-audio-output: no device, no sound) plays Lantern Keep "Ambush" with Scopes on for 10 s of
// audio: every frame's cost is read, the audio thread's underruns are read, and a hidden page stops drawing.
// Chromium only: AudioContext.playbackStats and a real audio graph without a device.
import { test, expect } from "@playwright/test";
import { openPlayer, scopeBench, scopeHiddenCheck } from "./scope-bench.mjs";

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
});
