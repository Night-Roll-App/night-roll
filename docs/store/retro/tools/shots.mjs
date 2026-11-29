// Store screenshots of the packaged Retro Player (daw-player dist/night-roll-player served on :8765), in a muted
// headless Chromium with WebAudio stubbed out (no sound can be made). Synthetic made-up albums only.
import { chromium } from "/Users/joshuacough/work/night-roll/night-roll-daw/node_modules/playwright/index.mjs";
import { readFileSync, readdirSync, mkdirSync } from "node:fs";

import { createServer } from "node:http";
import { extname, join, normalize } from "node:path";
const [device, OUT, ALB] = process.argv.slice(2);
const ROOT = "/Users/joshuacough/work/night-roll/daw-player/dist/night-roll-player";
const TYPES = { ".html": "text/html", ".js": "text/javascript", ".mjs": "text/javascript", ".css": "text/css", ".json": "application/json", ".png": "image/png", ".svg": "image/svg+xml", ".woff2": "font/woff2", ".wasm": "application/wasm", ".webmanifest": "application/manifest+json" };
const server = createServer((req, res) => {
  const p = normalize(decodeURIComponent(req.url.split("?")[0])).replace(/^\/+/, "") || "index.html";
  try { const b = readFileSync(join(ROOT, p)); res.writeHead(200, { "content-type": TYPES[extname(p)] || "application/octet-stream" }); res.end(b); }
  catch { res.writeHead(404); res.end(); }
}).listen(8765, "127.0.0.1");
mkdirSync(OUT, { recursive: true });
const DEV = {
  iphone: { viewport: { width: 440, height: 956 }, deviceScaleFactor: 3, isMobile: true, hasTouch: true, inset: { top: 62, bottom: 34 } },
  ipad: { viewport: { width: 1032, height: 1376 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true, inset: { top: 24, bottom: 20 } },
}[device];
const log = (...a) => console.log(new Date().toISOString().slice(11, 19), ...a);

const browser = await chromium.launch({ args: ["--mute-audio", "--autoplay-policy=no-user-gesture-required"] });
const ctx = await browser.newContext({ viewport: DEV.viewport, deviceScaleFactor: DEV.deviceScaleFactor, isMobile: DEV.isMobile, hasTouch: DEV.hasTouch,
  serviceWorkers: "block", colorScheme: "dark",
  userAgent: device === "iphone" ? "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148"
                                 : "Mozilla/5.0 (iPad; CPU OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148" });
const page = await ctx.newPage();
page.on("pageerror", e => log("PAGEERROR", e.message));
page.on("console", m => { if (m.type() === "error") log("console.error", m.text().slice(0, 200)); });
await page.addInitScript(() => { window.__NR_EXPOSE = true; });
await page.addInitScript(() => { // silent WebAudio: nothing in this page can reach a speaker
  const param = () => ({ value: 0, setValueAtTime(v) { this.value = v; }, cancelScheduledValues() {}, setTargetAtTime() {},
    linearRampToValueAtTime(v) { this.value = v; }, exponentialRampToValueAtTime(v) { this.value = v; } });
  const node = () => ({ connect() { return node(); }, disconnect() {}, start() {}, stop() {}, onended: null,
    gain: param(), frequency: param(), buffer: null, type: "sine", playbackRate: param(), detune: param(), pan: param(),
    addEventListener() {}, removeEventListener() {}, setPeriodicWave() {}, port: { postMessage() {}, onmessage: null } });
  class FakeCtx {
    constructor() { this.state = "running"; this.sampleRate = 44100; this.destination = node(); this._t0 = performance.now(); this.audioWorklet = { addModule: () => Promise.resolve() }; }
    get currentTime() { return (performance.now() - this._t0) / 1000; }
    resume() { return Promise.resolve(); } suspend() { return Promise.resolve(); } close() { this.state = "closed"; return Promise.resolve(); }
    addEventListener() {} removeEventListener() {}
    createGain() { return node(); } createOscillator() { return node(); } createBufferSource() { return node(); }
    createStereoPanner() { return node(); } createChannelMerger() { return node(); } createChannelSplitter() { return node(); }
    createBuffer(ch, len, sr) { const d = Array.from({ length: ch || 1 }, () => new Float32Array(len || 1)); return { numberOfChannels: ch || 1, length: len, sampleRate: sr, duration: (len || 1) / (sr || 44100), getChannelData: i => d[i || 0], copyToChannel() {} }; }
    createPeriodicWave() { return {}; } createConvolver() { return node(); }
    createBiquadFilter() { const n = node(); n.Q = param(); return n; }
    createDynamicsCompressor() { const n = node(); n.threshold = param(); n.knee = param(); n.ratio = param(); n.attack = param(); n.release = param(); return n; }
    decodeAudioData() { return Promise.resolve({ numberOfChannels: 1, getChannelData: () => new Float32Array(1), duration: 0.01, length: 1, sampleRate: 44100 }); }
    createAnalyser() { const n = node(); n.fftSize = 2048; n.frequencyBinCount = 1024; n.getByteTimeDomainData = b => b.fill(128); n.getByteFrequencyData = b => b.fill(0); n.getFloatTimeDomainData = b => b.fill(0); return n; }
    createMediaElementSource() { return node(); }
  }
  window.AudioContext = FakeCtx; window.webkitAudioContext = FakeCtx; window.OfflineAudioContext = undefined;
  HTMLMediaElement.prototype.play = function () { return Promise.resolve(); };
});
await page.route(/^(?!http:\/\/127\.0\.0\.1:8765)/, r => r.abort());
const cdp = await ctx.newCDPSession(page);
try { await cdp.send("Emulation.setSafeAreaInsetsOverride", { insets: DEV.inset }); log("safe-area override on"); } catch (e) { log("no safe-area override:", e.message); }

page.on("requestfailed", r => log("requestfailed", r.url().slice(0, 160)));
await page.goto("http://127.0.0.1:8765/index.html");
await page.waitForTimeout(8000);
log("state", await page.evaluate(() => { try { return JSON.stringify({ song: !!song, path: currentPath, fn: typeof playerSheetOpen, boot: !!document.getElementById("nr-boot-panel"), body: document.body.dataset.edition }); } catch (e) { return "ERR " + e.message; } }));
await page.waitForFunction(() => { try { return !!song && typeof playerSheetOpen === "function"; } catch (e) { return false; } }, null, { timeout: 30000 });
await page.waitForTimeout(1500);
const ev = (f, a) => page.evaluate(f, a);
const shot = async name => { await page.waitForTimeout(700); await page.screenshot({ path: `${OUT}/${name}.png` }); log("shot", name); };
log("booted:", await ev(() => currentPath));

// ---- import the made-up albums through the real file input
const files = readdirSync(ALB).filter(f => f.endsWith(".zip")).sort((a, b) => a.startsWith("Crystal") ? -1 : b.startsWith("Crystal") ? 1 : a.localeCompare(b))
  .map(f => ({ name: f, mimeType: "application/zip", buffer: readFileSync(`${ALB}/${f}`) }));
await cdp.send("Emulation.setCPUThrottlingRate", { rate: 6 });
await page.setInputFiles("#fileinput", files);
log("picked", files.map(f => f.name));
let took = false;
for (let i = 0; i < 600 && !took; i++) {
  await page.waitForTimeout(250);
  const st = await ev(() => { const q = impQueue; if (!q) return null; const a = q.albums[0]; const rows = a.ui && a.ui.rows || []; return { cur: q.cur, done: q.done, rows: rows.map(r => r.row.dataset.st) }; });
  if (i % 8 === 0) log(JSON.stringify(st));
  if (st && st.cur === 0 && st.rows.filter(s => s === "done").length >= 3) { await cdp.send("Emulation.setCPUThrottlingRate", { rate: 1 }); await page.screenshot({ path: `${OUT}/03-import.png` }); log("shot 03-import"); took = true; }
  if (st && st.done) break;
}
await cdp.send("Emulation.setCPUThrottlingRate", { rate: 1 });
await page.waitForFunction(() => impQueue && impQueue.done, null, { timeout: 300000 });
log("import done", await ev(() => impQueue.albums.map(a => a.label + ":" + a.st + ":" + a.ok)));
if (!took) await page.screenshot({ path: `${OUT}/03-import-done.png` });
await ev(() => impPlayerDone());
await page.waitForTimeout(4000);
await ev(() => { try { setInfo(""); } catch (e) {} });

// ---- library with the imported games, one opened
await ev(() => { playerSheetOpen("library"); });
await page.waitForTimeout(500);
await ev(() => { const t = [...document.querySelectorAll("#playersheet .psgametitle")].find(b => b.textContent.startsWith("Crystal")); if (t) t.click(); });
await shot("02-library");
log("games", await ev(() => playerGames().map(g => g.title + " · " + g.system + " (" + g.songs.length + ")")));

// ---- a made-up chip song playing on the roll
await ev(() => { const g = playerGames().find(x => x.title.startsWith("Crystal")); playerSheetClose(); playerQueueStart(g.songs, g.songs.findIndex(([t]) => t === "Into the Caverns")); });
await page.waitForFunction(() => playing, null, { timeout: 60000 }).catch(() => log("not playing"));
await page.waitForTimeout(7000);
await shot("01-playing");
log("now", await ev(() => [currentPath, playing]));

// the sheet's one-line hints (.meta is nowrap) run off a phone's edge: wrapped here, the same one-line fix the app needs
await page.addStyleTag({ content: "#playerbody .pstatus { white-space: normal; }" });
// ---- Up next
await ev(() => playerSheetOpen("queue"));
await shot("04-upnext");
// ---- Help
await ev(() => playerSheetOpen("help"));
await page.waitForTimeout(1500);
await shot("05-help");
await ev(() => { playerSheetClose(); if (playing) playerToggle(); });
await browser.close();
server.close();
log("closed");
