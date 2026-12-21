#!/usr/bin/env node
// tools/scope-bench.mjs — the Retro Player Scopes' 3 minute run on the Mac (retro-player#16 AC5,
// docs/plans/2026-12-21-scope-cost.md). Headless Chromium, SILENT: --mute-audio and --disable-audio-output, so the
// real AudioContext renders to no device. The player edition plays Lantern Keep "Ambush" (looping) with Scopes on at a
// phone's size, then reports each frame's drawing cost, the audio thread's underruns and the background pause.
// Not part of npm test (3 minutes); the Playwright suite runs a 10 s version (tests/e2e/scopes-cost.spec.mjs).
//   node tools/scope-bench.mjs [--seconds 180] [--out file.json]
// Exit 1 when over budget: cost p95 >= 2 ms or max >= 8 ms, any underrun, clock lag >= 50 ms, the song stopped,
// or a hidden page still drawing.
import { createServer } from "node:http";
import { readFile, writeFile } from "node:fs/promises";
import { extname, join, normalize } from "node:path";
import { fileURLToPath } from "node:url";
import { chromium } from "@playwright/test";
import { openPlayer, scopeBench, scopeHiddenCheck } from "../tests/e2e/scope-bench.mjs";

const arg = (name, dflt) => { const i = process.argv.indexOf(name); return i > 0 ? process.argv[i + 1] : dflt; };
const SECONDS = +arg("--seconds", 180), OUT = arg("--out", null);
const ROOT = fileURLToPath(new URL("../", import.meta.url));
const TYPES = { ".html": "text/html", ".js": "text/javascript", ".mjs": "text/javascript", ".css": "text/css", ".json": "application/json", ".wasm": "application/wasm", ".svg": "image/svg+xml", ".png": "image/png" };

// the repo as static files, on a port the OS picks
const server = createServer(async (req, res) => {
  const path = normalize(decodeURIComponent(new URL(req.url, "http://x").pathname)).replace(/^(\.\.[/\\])+/, "");
  try {
    const body = await readFile(join(ROOT, path));
    res.writeHead(200, { "content-type": TYPES[extname(path)] || "application/octet-stream" });
    res.end(body);
  } catch (e) { res.writeHead(404); res.end(); }
});
await new Promise(r => server.listen(0, "127.0.0.1", r));
const base = `http://127.0.0.1:${server.address().port}/`;

const browser = await chromium.launch({ headless: true, args: ["--mute-audio", "--disable-audio-output", "--autoplay-policy=no-user-gesture-required"] });
let out, code = 0;
try {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, serviceWorkers: "block" });
  const page = await ctx.newPage();
  const errors = [];
  page.on("pageerror", e => errors.push(e.message));
  await openPlayer(page, base);
  const run = await scopeBench(page, { seconds: SECONDS });
  const pause = await scopeHiddenCheck(page);
  const chromiumVersion = browser.version();
  const fails = [];
  if (!(run.costP95 < 2)) fails.push(`cost p95 ${run.costP95} ms`);
  if (!(run.costMax < 8)) fails.push(`cost max ${run.costMax} ms`);
  if (run.underrunEvents !== 0) fails.push(`underruns ${run.underrunEvents}`);
  if (!(run.clockLagMs < 50)) fails.push(`audio clock lag ${run.clockLagMs} ms`);
  if (!run.stillPlaying || run.stops) fails.push("the song stopped");
  if (run.frames < SECONDS * 20) fails.push(`only ${run.frames} frames`);
  if (pause.hidden.frames || pause.hidden.running || pause.hidden.taps) fails.push("drew while hidden");
  if (!pause.shown.frames || !pause.shown.running) fails.push("did not draw again when shown");
  if (errors.length) fails.push("page errors: " + errors.join("; "));
  out = { when: new Date().toISOString(), chromium: chromiumVersion, seconds: SECONDS, run, pause, fails };
  code = fails.length ? 1 : 0;
} finally {
  await browser.close();
  server.close();
}
const text = JSON.stringify(out, null, 1);
if (OUT) await writeFile(OUT, text + "\n");
console.log(text);
console.log(code ? "✖ over budget: " + out.fails.join(", ") : "✔ inside budget");
process.exit(code);
