// tools/video/helpers.mjs — what every how-to video spec shares: a recording
// context at the target size, the on-screen overlays (touch dot, captions,
// title cards), human-paced taps and drags, and the timeline that
// tools/video/finish.mjs turns into captions (.srt + burned in) and a
// soundtrack. The overlays are injected by the spec into the page under test
// only — nothing here ships, and the app's files are never touched.
import { mkdirSync, writeFileSync, rmSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

export const ROOT = path.dirname(path.dirname(path.dirname(fileURLToPath(import.meta.url))));
export const OUT_ROOT = path.join(ROOT, "tmp", "video-out");

// Phone portrait for YouTube Shorts: a 360×640 CSS viewport, recorded at that size and upscaled 3× to a
// 1080×1920 frame by finish.mjs. Scale 1: the frames are CSS pixels anyway, and 3× raster work on a
// background-priority CPU only slows the page.
export const SHORTS = { viewport: { width: 360, height: 640 }, deviceScaleFactor: 1, isMobile: true, hasTouch: true, video: { width: 1080, height: 1920 } };

// The overlay layer, as an init script: present before the app's first paint, above everything, never takes a tap.
function overlayInit() {
  const css = `
    #vid-ov, #vid-ov * { pointer-events: none !important; box-sizing: border-box; }
    #vid-ov { position: fixed; inset: 0; z-index: 2147483647; font-family: -apple-system, "Segoe UI", Roboto, "Noto Sans", sans-serif; }
    #vid-cap { position: absolute; left: 50%; top: 13%; transform: translate(-50%, 8px); width: max-content; max-width: 90vw;
      padding: 10px 16px; border-radius: 14px; background: rgba(12, 14, 32, .88); color: #fff; font-size: 19px; font-weight: 650;
      line-height: 1.3; text-align: center; box-shadow: 0 6px 24px rgba(0,0,0,.35); opacity: 0; transition: opacity .35s, transform .35s; }
    #vid-cap.on { opacity: 1; transform: translate(-50%, 0); }
    #vid-cap small { display: block; font-size: 14px; font-weight: 500; opacity: .8; margin-top: 3px; }
    .vid-dot { position: absolute; width: 38px; height: 38px; margin: -19px 0 0 -19px; border-radius: 50%;
      background: rgba(255,255,255,.55); border: 2px solid rgba(255,255,255,.95); box-shadow: 0 0 0 2px rgba(0,0,0,.25), 0 4px 14px rgba(0,0,0,.35);
      opacity: 0; transition: opacity .2s; }
    .vid-dot.on { opacity: 1; }
    .vid-ripple { position: absolute; width: 38px; height: 38px; margin: -19px 0 0 -19px; border-radius: 50%; border: 3px solid rgba(255,255,255,.9);
      animation: vid-rip .6s ease-out forwards; }
    @keyframes vid-rip { from { transform: scale(.6); opacity: 1; } to { transform: scale(2.4); opacity: 0; } }
    #vid-card { position: absolute; inset: 0; display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 14px;
      padding: 0 28px; text-align: center; color: #f4f1ff; background: radial-gradient(120% 80% at 50% 30%, #2b2a5e 0%, #121229 60%, #07070f 100%);
      opacity: 0; transition: opacity .6s; }
    #vid-card.on { opacity: 1; }
    #vid-card .k { font-size: 13px; letter-spacing: .22em; text-transform: uppercase; color: #e2c26a; }
    #vid-card .t { font-size: 34px; font-weight: 750; line-height: 1.15; }
    #vid-card .s { font-size: 17px; opacity: .8; line-height: 1.4; }`;
  const mount = () => {
    if (document.getElementById("vid-ov")) return;
    const st = document.createElement("style"); st.textContent = css; document.head.appendChild(st);
    const ov = document.createElement("div"); ov.id = "vid-ov";
    // the card starts up, empty: the app's boot is never on camera before the intro's title
    ov.innerHTML = '<div id="vid-card" class="on"></div><div id="vid-cap"></div><div class="vid-dot" id="vid-dot"></div>';
    document.body.appendChild(ov);
  };
  window.__vid = {
    mount,
    caption(html) { mount(); const c = document.getElementById("vid-cap"); if (!html) { c.classList.remove("on"); return; } c.innerHTML = html; c.classList.add("on"); },
    card(k, t, s) { mount(); const c = document.getElementById("vid-card"); if (!t) { c.classList.remove("on"); return; }
      c.innerHTML = '<div class="k"></div><div class="t"></div><div class="s"></div>';
      c.querySelector(".k").textContent = k || ""; c.querySelector(".t").textContent = t; c.querySelector(".s").textContent = s || ""; c.classList.add("on"); },
    dot(x, y, on) { mount(); const d = document.getElementById("vid-dot"); if (x != null) { d.style.left = x + "px"; d.style.top = y + "px"; } d.classList.toggle("on", !!on); },
    ripple(x, y) { mount(); const r = document.createElement("div"); r.className = "vid-ripple"; r.style.left = x + "px"; r.style.top = y + "px";
      document.getElementById("vid-ov").appendChild(r); setTimeout(() => r.remove(), 700); },
  };
  if (document.body) mount(); else document.addEventListener("DOMContentLoaded", mount);
}

// The Timeline: wall-clock events relative to the moment the page (and so the recording) was created.
export class Timeline {
  constructor(name, meta) { this.name = name; this.meta = meta; this.t0 = Date.now(); this.captions = []; this.marks = {}; this.open = null; }
  now() { return (Date.now() - this.t0) / 1000; }
  mark(k) { this.marks[k] = this.now(); }
  closeCaption() { if (this.open) { this.open.end = this.now(); this.captions.push(this.open); this.open = null; } }
}

export async function createVideo(browser, name, meta, shape = SHORTS) { // shape: SHORTS's fields — a viewport, its scale, and the frame size
  const dir = path.join(OUT_ROOT, name);
  mkdirSync(dir, { recursive: true });
  const { video, ...device } = shape;
  // midi: the app asks for Web MIDI at boot; a refusal puts a "MIDI blocked" banner on camera
  const context = await browser.newContext({ ...device, serviceWorkers: "block", permissions: ["midi", "midi-sysex"] });
  await context.addInitScript(overlayInit);
  const tl = new Timeline(name, meta);
  const page = await context.newPage();
  tl.t0 = Date.now();
  // The DevTools screencast (what Playwright's recordVideo is built on), driven directly so every frame carries
  // its own wall-clock timestamp: the soundtrack lines up by timestamp, not by a guessed start. It sends CSS
  // pixels whatever the device scale (measured 2026-11-29, old and new headless, Emulation `scale` too);
  // finish.mjs upscales. A screenshot loop gives device pixels but ran at 0.7 fps and starved playback.
  const frames = path.join(dir, "frames");
  rmSync(frames, { recursive: true, force: true });
  mkdirSync(frames, { recursive: true });
  const cdp = await context.newCDPSession(page);
  const shots = [];
  cdp.on("Page.screencastFrame", f => {
    const file = String(shots.length).padStart(6, "0") + ".jpg";
    writeFileSync(path.join(frames, file), Buffer.from(f.data, "base64"));
    shots.push([file, (f.metadata.timestamp ? f.metadata.timestamp * 1000 : Date.now()) - tl.t0]); // ms since t0
    cdp.send("Page.screencastFrameAck", { sessionId: f.sessionId }).catch(() => {});
  });
  await cdp.send("Page.startScreencast", { format: "jpeg", quality: 95, maxWidth: video.width, maxHeight: video.height, everyNthFrame: 1 });
  return { context, page, tl, dir, cdp, shots };
}

export const pause = (page, ms) => page.waitForTimeout(ms);

// A caption on screen (and in the .srt) until the next one, or until captionOff. sub: a smaller second line.
export async function caption(page, tl, text, sub) {
  tl.closeCaption();
  const esc = s => String(s).replace(/[&<>]/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;" }[c]));
  await page.evaluate(h => window.__vid.caption(h), esc(text) + (sub ? "<small>" + esc(sub) + "</small>" : ""));
  tl.open = { start: tl.now(), text: sub ? text + "\n" + sub : text };
}
export async function captionOff(page, tl) { tl.closeCaption(); await page.evaluate(() => window.__vid.caption("")); }

export async function titleCard(page, tl, kicker, title, sub, ms = 3000, { keep = false } = {}) { // keep: the outro, left up to the end
  await page.evaluate(([k, t, s]) => window.__vid.card(k, t, s), [kicker, title, sub]);
  if (tl.marks.start === undefined) tl.mark("start"); // finish.mjs cuts the recording here: before it, the page was blank
  tl.closeCaption();
  tl.captions.push({ start: tl.now(), end: tl.now() + ms / 1000, text: title + (sub ? "\n" + sub : "") });
  await pause(page, ms);
  if (keep) return;
  await page.evaluate(() => window.__vid.card());
  await pause(page, 700); // the fade
}

async function center(locator) {
  await locator.scrollIntoViewIfNeeded();
  const b = await locator.boundingBox();
  if (!b) throw new Error("not on screen: " + locator);
  return { x: b.x + b.width / 2, y: b.y + b.height / 2 };
}
// A finger tap: the dot lands, a ripple, the real tap, the dot lifts. before/after: human pauses.
export async function tap(page, locator, { before = 700, after = 900 } = {}) {
  const p = await center(locator);
  await page.evaluate(({ x, y }) => window.__vid.dot(x, y, true), p);
  await pause(page, before);
  await page.evaluate(({ x, y }) => window.__vid.ripple(x, y), p);
  await locator.tap();
  await pause(page, 250);
  await page.evaluate(() => window.__vid.dot(null, null, false));
  await pause(page, after);
  return p;
}
// A finger drag from → to over ms, the dot following. Mouse events (Playwright has no touch-move API); the app's
// gestures are pointer events, so it is the same path a finger takes.
export async function drag(page, from, to, { ms = 1600, hold = 400 } = {}) {
  await page.evaluate(({ x, y }) => window.__vid.dot(x, y, true), from);
  await pause(page, 600);
  await page.mouse.move(from.x, from.y);
  await page.mouse.down();
  await pause(page, hold);
  const steps = Math.max(10, Math.round(ms / 40));
  for (let i = 1; i <= steps; i++) {
    const k = i / steps, e = k < .5 ? 2 * k * k : 1 - Math.pow(-2 * k + 2, 2) / 2; // ease in-out
    const x = from.x + (to.x - from.x) * e, y = from.y + (to.y - from.y) * e;
    await page.mouse.move(x, y);
    await page.evaluate(([x, y]) => window.__vid.dot(x, y, true), [x, y]);
    await pause(page, ms / steps);
  }
  await pause(page, hold);
  await page.mouse.up();
  await page.evaluate(() => window.__vid.dot(null, null, false));
}

// What is playing, sampled every 50 ms in the page: [ms since t0, song key, playing, song seconds]. finish.mjs
// turns the samples into the soundtrack's segments, so a seek, a song change or a pause lands where it did on screen.
export async function startAudioProbe(page, tl) {
  await page.evaluate(t0 => {
    window.__vidProbe = [];
    setInterval(() => {
      let key = "", on = false, sec = 0;
      try { key = window.currentPath || ""; on = !!window.playing; sec = on ? window.playSec() : 0; } catch (e) { /* not booted yet */ }
      window.__vidProbe.push([Date.now() - t0, key, on, sec]);
    }, 50);
  }, tl.t0);
}

export async function finishVideo({ context, page, tl, dir, cdp, shots }) {
  tl.closeCaption();
  tl.mark("end");
  const probe = await page.evaluate(() => window.__vidProbe || []).catch(() => []);
  await Promise.race([cdp.send("Page.stopScreencast").catch(() => {}), new Promise(f => setTimeout(f, 5000))]);
  const secs = shots.length ? (shots[shots.length - 1][1] - shots[0][1]) / 1000 : 0;
  console.log("recorded " + shots.length + " frames in " + secs.toFixed(1) + " s (" + (shots.length / (secs || 1)).toFixed(1) + " fps)");
  writeFileSync(path.join(dir, "timeline.json"), JSON.stringify({ name: tl.name, meta: tl.meta, marks: tl.marks, captions: tl.captions, probe, frames: shots.slice() }, null, 1));
  await context.close();
}
