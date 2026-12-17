// Story #22 AC1: "during a two-zip SNES import the app answers a tap within 100 ms (measured with the input-delay
// HUD)". Headless Chromium, the CPU throttled (default 4x, a phone's pace), ?perf=1, two zips of synthetic SPCs
// (tools/spc/make-test-spc.mjs — no game music) picked at once; while the queue captures, a tap lands on the import
// sheet's title every --every ms. Prints the HUD's input line at the end, every tap's own delay, and the page's long
// tasks. One browser, one page: run it when the Mac is quiet (never inside the test suite).
//   node tools/import-tap-probe.mjs [--rate 4] [--songs 8] [--every 300] [--port 8736] [--files a.zip,b.zip] [--inline]
// --files: zips of your own instead of the synthetic pair (never commit those); --inline: no module workers (the
// fallback path, AC3) — to see what the worker saves.
import { chromium } from "playwright";
import { spawn } from "node:child_process";
import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { crc32 } from "node:zlib";
import { fileURLToPath } from "node:url";
import { makeTestSPC } from "./spc/make-test-spc.mjs";

const ROOT = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const arg = (k, d) => { const i = process.argv.indexOf("--" + k); return i > 0 ? process.argv[i + 1] : d; };
const RATE = +arg("rate", 4), SONGS = +arg("songs", 8), EVERY = +arg("every", 300), PORT = +arg("port", 8736);
const INLINE = process.argv.includes("--inline");

function storedZip(entries) { // [{name, bytes}] → a stored (method 0) zip
  const parts = [], cd = [];
  let off = 0;
  for (const {name, bytes} of entries) {
    const n = Buffer.from(name), crc = crc32(bytes);
    const h = Buffer.alloc(30); h.writeUInt32LE(0x04034b50, 0); h.writeUInt16LE(20, 4); h.writeUInt32LE(crc, 14);
    h.writeUInt32LE(bytes.length, 18); h.writeUInt32LE(bytes.length, 22); h.writeUInt16LE(n.length, 26);
    const c = Buffer.alloc(46); c.writeUInt32LE(0x02014b50, 0); c.writeUInt16LE(20, 4); c.writeUInt16LE(20, 6);
    c.writeUInt32LE(crc, 16); c.writeUInt32LE(bytes.length, 20); c.writeUInt32LE(bytes.length, 24);
    c.writeUInt16LE(n.length, 28); c.writeUInt32LE(off, 42);
    parts.push(h, n, Buffer.from(bytes)); cd.push(c, n); off += 30 + n.length + bytes.length;
  }
  const cdb = Buffer.concat(cd), e = Buffer.alloc(22);
  e.writeUInt32LE(0x06054b50, 0); e.writeUInt16LE(entries.length, 8); e.writeUInt16LE(entries.length, 10);
  e.writeUInt32LE(cdb.length, 12); e.writeUInt32LE(off, 16);
  return Buffer.concat([...parts, cdb, e]);
}
function synthZips() {
  const dir = mkdtempSync(path.join(tmpdir(), "tap-probe-"));
  return ["Synthetic Set A", "Synthetic Set B"].map(set => {
    const entries = [];
    for (let i = 1; i <= SONGS; i++) {
      const b = new Uint8Array(makeTestSPC());
      const title = set + " " + i; // ID666 title/game: each set its own game, each song its own title
      for (let k = 0; k < 32; k++) b[0x2E + k] = k < title.length ? title.charCodeAt(k) : 0;
      for (let k = 0; k < 32; k++) b[0x4E + k] = k < set.length ? set.charCodeAt(k) : 0;
      entries.push({name: String(i).padStart(2, "0") + " Song " + i + ".spc", bytes: b});
    }
    const f = path.join(dir, set.replace(/ /g, "-") + ".zip");
    writeFileSync(f, storedZip(entries));
    return f;
  });
}

const files = arg("files", "") ? arg("files").split(",") : synthZips();
const server = spawn("python3", ["-m", "http.server", String(PORT), "--bind", "127.0.0.1"], {cwd: ROOT, stdio: "ignore"});
const browser = await chromium.launch({executablePath: process.env.PW_CHROMIUM || undefined, args: ["--autoplay-policy=no-user-gesture-required", "--disable-audio-output"]});
try {
  await new Promise(r => setTimeout(r, 800));
  const page = await browser.newPage({viewport: {width: 1180, height: 820}});
  await page.addInitScript(inline => {
    try { localStorage.setItem("ff1roll-mode", "learning"); } catch (e) { /* fresh profile */ }
    window.__NR_EXPOSE = true;
    if (inline) window.Worker = function () { throw new Error("no workers (probe --inline)"); };
    // every pointerdown's own delay (the HUD keeps only last/max/count) and every long task, for the report
    window.__taps = []; window.__longs = [];
    addEventListener("pointerdown", e => requestAnimationFrame(() => __taps.push(Math.round(performance.now() - e.timeStamp))), {capture: true, passive: true});
    try { new PerformanceObserver(l => { for (const t of l.getEntries()) __longs.push([Math.round(t.startTime), Math.round(t.duration)]); }).observe({entryTypes: ["longtask"]}); } catch (e) { /* no longtask */ }
    const node = () => ({connect() { return node(); }, disconnect() {}, start() {}, stop() {}, addEventListener() {},
      gain: {value: 0, setValueAtTime() {}}, playbackRate: {value: 1}, detune: {value: 0}, frequency: {value: 0}});
    class FakeCtx { // headless has no audio device: a real AudioContext stalls ~20 s (tests/e2e/helpers.mjs)
      constructor() { this.state = "running"; this.sampleRate = 44100; this.destination = node(); }
      get currentTime() { return performance.now() / 1000; }
      resume() { return Promise.resolve(); } close() { return Promise.resolve(); }
      createGain() { return node(); } createOscillator() { return node(); } createBufferSource() { return node(); }
      createBuffer(ch, len) { return {getChannelData: () => new Float32Array(len || 1)}; }
      createBiquadFilter() { return node(); } createConvolver() { return node(); } createDynamicsCompressor() { return node(); }
      createPeriodicWave() { return {}; } createAnalyser() { return node(); }
    }
    window.AudioContext = window.webkitAudioContext = FakeCtx;
  }, INLINE);
  await page.route(/^(?!http:\/\/127\.0\.0\.1)/, r => r.abort());
  await page.goto("http://127.0.0.1:" + PORT + "/index.html?perf=1");
  await page.waitForFunction(() => { try { return !!song; } catch (e) { return false; } }, null, {timeout: 30000});
  await page.waitForTimeout(1500);
  const cdp = await page.context().newCDPSession(page);
  await cdp.send("Emulation.setCPUThrottlingRate", {rate: RATE});
  await page.evaluate(() => { __taps.length = 0; __longs.length = 0; });
  const t0 = Date.now();
  await page.setInputFiles("#fileinput", files);
  await page.waitForFunction(() => impQueue && impQueue.albums.length > 1, null, {timeout: 60000});
  const done = () => page.evaluate(() => !!(impQueue && impQueue.done));
  let taps = 0;
  while (!(await done()) && Date.now() - t0 < 15 * 60000) {
    const box = await page.locator("#importsheet.on").boundingBox().catch(() => null);
    const x = box ? box.x + Math.min(40, box.width / 2) : 600, y = box ? box.y + 12 : 20; // the sheet's top edge: no control there
    await page.mouse.click(x, y); taps++;
    await page.waitForTimeout(EVERY);
  }
  await page.waitForTimeout(1200); // the HUD repaints once a second
  const res = await page.evaluate(() => ({
    hud: [...document.querySelectorAll("body > div")].map(d => d.textContent).find(t => /input /.test(t)) || "",
    taps: __taps.slice(), longs: __longs.slice(),
    albums: impQueue.albums.map(a => a.st + " " + (a.ok || 0)),
  }));
  const hudLine = (res.hud.match(/input [^\n]*/) || ["(no HUD input line)"])[0];
  const sorted = res.taps.slice().sort((a, b) => a - b), q = p => sorted[Math.min(sorted.length - 1, Math.floor(p * sorted.length))];
  console.log(`cpu ${RATE}x · ${INLINE ? "inline (no worker)" : "worker"} · ${files.length} zips · ${((Date.now() - t0) / 1000).toFixed(0)} s · albums: ${res.albums.join(", ")}`);
  console.log("HUD   " + hudLine);
  console.log(`taps  n ${res.taps.length}  median ${q(0.5)}  p95 ${q(0.95)}  max ${sorted[sorted.length - 1]}  >100ms ${res.taps.filter(t => t > 100).length}`);
  console.log("over 100 ms: " + JSON.stringify(res.taps.filter(t => t > 100)));
  const lt = res.longs.map(l => l[1]).sort((a, b) => b - a);
  console.log(`long tasks  n ${lt.length}  max ${lt[0] || 0}  top ${JSON.stringify(lt.slice(0, 10))}`);
  if (process.argv.includes("--json")) console.log(JSON.stringify(res));
} finally {
  await browser.close();
  server.kill();
}
