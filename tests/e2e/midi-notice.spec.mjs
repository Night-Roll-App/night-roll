// MIDI refused (to-do #1883): the "MIDI blocked" notice belongs to ● waiting for MIDI, not to every tap. The first
// tap anywhere asks for Web MIDI (initRecord1's midiWarm); when the browser refuses, the refusal used to land on
// #noteinfo a moment later and wipe whatever that tap had just reported.
// Run by exact path: npx playwright test tests/e2e/midi-notice.spec.mjs --project=chromium --workers=1
import { test, expect } from "@playwright/test";
import { openApp, newComposition } from "./helpers.mjs";

async function refuseMidi(page) {
  await page.addInitScript(() => {
    navigator.requestMIDIAccess = () => Promise.reject(new DOMException("Permission to use Web MIDI API was not granted", "NotAllowedError"));
  });
}
const info = page => page.locator("#noteinfo");

test("a tap with MIDI refused leaves the status line alone", async ({ page }) => {
  await refuseMidi(page);
  await openApp(page);
  await newComposition(page); // a quiet scratch song: no console voice to fail loading under the blocked network
  // the tap's own report, written in the same gesture (as a button's handler would)
  await page.evaluate(() => {
    document.addEventListener("pointerdown", () => setInfoImpl("kept 3 notes"), { once: true });
    document.body.dispatchEvent(new PointerEvent("pointerdown", { bubbles: true }));
  });
  // the refusal has arrived; initWebMidi's catch writes midiErr and the status line in one go, so nothing is left to wait for
  await page.waitForFunction(() => midiErr !== null && midiErr !== undefined);
  await expect(info(page)).toHaveText("kept 3 notes");
});

test("● with MIDI refused still says MIDI is blocked", async ({ page }) => {
  await refuseMidi(page);
  await openApp(page);
  await newComposition(page);
  await page.locator("#recbtn").click();
  await expect(info(page)).toContainText("MIDI blocked: Permission to use Web MIDI API was not granted");
  await expect(info(page)).toContainText("recording onto");
});
