// The output's ceiling, measured (to-do #3674): the live master chain on the browser's real OfflineAudioContext — a
// signal 24 dB too loud, the most a wrong level can ask for (LOUD_GAIN_MAX). Nothing is played.
// Run by exact path: npx playwright test tests/e2e/volume-ceiling.spec.mjs --project=chromium --workers=1
import { test, expect } from "@playwright/test";

test("a sound 24 dB too loud stays under full scale live; a sound at its right level passes untouched by the ceiling", async ({ page }) => {
  await page.addInitScript(() => { window.__NR_EXPOSE = true; });
  await page.route(/^(?!.*localhost)/, r => r.abort());
  await page.goto("/index.html");
  await page.waitForFunction(() => { try { return typeof masterChain === "function"; } catch (e) { return false; } }, null, { timeout: 15000 });
  const r = await page.evaluate(async () => {
    const run = async (db, hold) => {
      const rate = 44100, ctx = new OfflineAudioContext(2, rate * 2, rate), chain = masterChain(ctx, hold), o = ctx.createOscillator(), g = ctx.createGain();
      chain.master.gain.value = 1; o.type = "square"; o.frequency.value = 220; g.gain.setValueAtTime(0.05, 0); g.gain.setValueAtTime(0.7 * Math.pow(10, db / 20), 1);
      o.connect(g); g.connect(chain.master); o.start();
      const d = (await ctx.startRendering()).getChannelData(0);
      let peak = 0; for (let i = 0; i < d.length; i++) peak = Math.max(peak, Math.abs(d[i]));
      return peak;
    };
    return { before: await run(24, false), live: await run(24, true), rightFile: await run(-6, false), rightLive: await run(-6, true), ceil: OUT_CEIL };
  });
  console.log("CEILING: 24 dB too loud, limiter alone " + (20 * Math.log10(r.before)).toFixed(1) + " dBFS, with the ceiling " + (20 * Math.log10(r.live)).toFixed(2) + " dBFS");
  expect(r.before).toBeGreaterThan(1);
  expect(r.live).toBeLessThanOrEqual(r.ceil + 1e-6);
  expect(Math.abs(r.rightLive - r.rightFile)).toBeLessThan(1e-5);
});
