// Remix with Suno (docs/plans/2026-12-27-suno-remix.md) in a real browser: the window, the real offline render, the real
// helper (tools/suno-helper.mjs) and a stand-in for Suno (tests/helpers/fake-suno.mjs). Proves the WAV that would reach
// Suno, the cross-origin calls and the way back. Not proved here: the real Suno.
// Run by exact path: npx playwright test tests/e2e/suno.spec.mjs --project=chromium --workers=1
import { test, expect } from "@playwright/test";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { fakeSuno, listen, ends } from "../helpers/fake-suno.mjs";
import { SunoClient } from "../../tools/suno/client.mjs";
import { Remixes } from "../../tools/suno/remix.mjs";
import { createHelper } from "../../tools/suno/helper.mjs";

test.skip(({ browserName }) => browserName !== "chromium", "the helper is for a desktop browser");
test.afterAll(() => { for (const f of ends) f(); });

function tone(sec) { // a real sound for the way back: 16-bit mono WAV
  const n = 44100 * sec, b = Buffer.alloc(44 + n * 2);
  b.write("RIFF", 0); b.writeUInt32LE(36 + n * 2, 4); b.write("WAVEfmt ", 8); b.writeUInt32LE(16, 16); b.writeUInt16LE(1, 20); b.writeUInt16LE(1, 22);
  b.writeUInt32LE(44100, 24); b.writeUInt32LE(88200, 28); b.writeUInt16LE(2, 32); b.writeUInt16LE(16, 34); b.write("data", 36); b.writeUInt32LE(n * 2, 40);
  for (let i = 0; i < n; i++) b.writeInt16LE(Math.round(8000 * Math.sin(i * 440 * 2 * Math.PI / 44100)), 44 + i * 2);
  return b;
}

test("Remix with Suno: connect, send, two versions back, one played, added as a track and undone", async ({ page }) => {
  const suno = await fakeSuno({ sse: true, credit: true, file: tone(2) }), dir = mkdtempSync(path.join(tmpdir(), "nr-suno-e2e-"));
  ends.push(() => rmSync(dir, { recursive: true, force: true }));
  const client = new SunoClient({ authFile: path.join(dir, "auth.json"), mcpUrl: suno.base + "/mcp" });
  const helper = await listen(createHelper({ client, remixes: new Remixes({ client, dir, pollMs: 50 }), port: 0 }));
  await page.addInitScript(h => { try { localStorage.setItem("ff1roll-mode", "learning"); localStorage.setItem("nr-suno-url", h); } catch (e) {} window.__NR_EXPOSE = true; }, helper);
  await page.route(/^(?!.*(localhost|127\.0\.0\.1))/, r => r.abort());
  await page.goto("/index.html?folder=opfs");
  await page.waitForFunction(() => { try { return !!song && typeof sunoOpen === "function"; } catch (e) { return false; } }, null, { timeout: 15000 });
  await page.evaluate(async () => {
    createComposition(120, 4, 4);
    await song.notesReady;
    song.tracks[0].notes = [0, 1, 2, 3].map(i => ({ t: i * 480, d: 440, p: 60 + i * 2, v: 100, ch: 0 }));
    finalizeNotes(); computeSongEnd();
    document.getElementById("filesuno").click();
  });
  await expect(page.locator("#suConnect")).toBeVisible();

  // the sign-in itself: the page Suno would show is skipped, its answer comes back to the helper as the browser would bring it
  const q = suno.approve(await client.signInUrl(helper.replace("127.0.0.1", "localhost") + "/oauth/callback"));
  expect((await fetch(helper + "/oauth/callback?code=good&state=" + q.get("state"))).status).toBe(200);
  await expect(page.locator("#suState")).toHaveText("Suno is connected. 2,480 credits left.", { timeout: 10000 });
  await page.getByRole("radio", { name: "Metal" }).click();
  expect(suno.log.calls.every(c => c[0] === "account-usage")).toBe(true);
  await page.locator("#suGo").click();
  await expect(page.locator("#cfOk")).toHaveText("Send, use credits");
  expect(suno.log.put).toBe(null); // nothing before the yes
  await page.locator("#cfOk").click();
  await expect(page.getByText("Version 2")).toBeVisible({ timeout: 20000 });
  const wav = suno.log.put, data = wav.indexOf("data", 12, "latin1") + 8;
  let peak = 0; for (let i = data; i + 1 < wav.length; i += 2) peak = Math.max(peak, Math.abs(wav.readInt16LE(i)));
  console.log("SUNO: sent " + wav.length + " bytes, peak " + (peak / 32768).toFixed(3) + ", " + ((wav.length - data) / 4 / wav.readUInt32LE(24)).toFixed(2) + " s");
  expect(peak).toBeGreaterThan(1000);
  await page.locator("#suList").getByRole("button", { name: "Play", exact: true }).first().click(); // Suno wants a download credit for it: asked first
  await page.locator("#cfOk").click();
  await expect.poll(() => page.evaluate(() => { const a = document.getElementById("suAudio"); return a.duration > 1.9 && !!a.src; })).toBe(true);
  const tracks = await page.evaluate(() => song.tracks.length);
  await page.getByRole("button", { name: "Add as track" }).first().click();
  await expect(page.locator("#suSay")).toContainText("Added as a track", { timeout: 10000 });
  expect(await page.evaluate(() => { const t = song.tracks[song.tracks.length - 1]; return [t.name, t.kind, t.clips.length]; })).toEqual(["Suno remix", "audio", 1]);
  expect(suno.log.calls.filter(c => c[0] === "audio-download" && c[1].confirm).length).toBe(1);
  await page.evaluate(() => editUndoPop());
  expect(await page.evaluate(() => song.tracks.length)).toBe(tracks);
});
