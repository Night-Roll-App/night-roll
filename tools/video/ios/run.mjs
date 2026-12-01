// tools/video/ios/run.mjs [name] [--explore] [--no-build] — records a how-to video in the REAL Retro Player app
// (the Retro Dev build) in an iPhone simulator, then hands it to finish-ios.mjs.
//   node tools/video/ios/run.mjs import-songs      (it lowers its own heavy steps to background priority)
// Steps: package the player bundle from $VIDEO_WEB_REPO (default ~/work/night-roll/scrubber) → a video copy with
// video-hook.js injected → build Retro Dev for the simulator from $VIDEO_SHELL (default ~/work/night-roll/app-player,
// its own derived-data folder; the device install path is untouched) → boot "NR HowTo iPhone" → pin its audio to the
// virtual BlackHole device at volume 0 and PROVE it (refuses to go on otherwise) → fresh install, demo zips into
// Files › On My iPhone › Downloads → `simctl io recordVideo` (h264, native resolution) while the UI test
// (Driver/, XCUITest, by bundle id) taps through → finish-ios.mjs.
// Silence: the simulator's output is BlackHole at volume 0, and the hook routes the page's audio through a gain of 0.
// Nothing reaches the Mac's speakers; the soundtrack is rendered offline (../audio.mjs).
import { spawn, spawnSync } from "node:child_process";
import { existsSync, mkdirSync, rmSync, cpSync, readFileSync, writeFileSync, readdirSync, appendFileSync } from "node:fs";
import path from "node:path";
import os from "node:os";
import { fileURLToPath } from "node:url";

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(HERE, "../../..");
const args = process.argv.slice(2);
const EXPLORE = args.includes("--explore");
const NO_BUILD = args.includes("--no-build");
const REPACK = args.includes("--repack"); // with --no-build: a new web bundle (video-hook.js, the scrubber worktree) into the built app
const NAME = args.find(a => !a.startsWith("--")) || "import-songs";
const WEB = process.env.VIDEO_WEB_REPO || path.join(os.homedir(), "work/night-roll/scrubber");
const SHELL = process.env.VIDEO_SHELL || path.join(os.homedir(), "work/night-roll/app-player");
const WORK = path.join(ROOT, "tmp", "video-ios");
const OUT = path.join(ROOT, "tmp", "video-out", NAME + "-ios");
// VIDEO_SIM_RUNTIME=iOS-26-5: 2026-12-01 the Retro shell's web view stalled at launch on every iOS 27.2 iPhone simulator
// (WebContent parked in Capacitor's synchronous prompt bridge; an iPad and an iOS 26.5 iPhone drew it fine)
const SIM_RT = process.env.VIDEO_SIM_RUNTIME || "iOS-27-2";
const SIM_NAME = SIM_RT === "iOS-27-2" ? "NR HowTo iPhone" : "NR HowTo iPhone " + SIM_RT, SIM_TYPE = "iPhone 17 Pro", SIM_RUNTIME = "com.apple.CoreSimulator.SimRuntime." + SIM_RT;
const APP_ID = "com.joshcough.nightroll.player.dev";
const SINK_UID = "BlackHole2ch_UID"; // the virtual BlackHole 2ch device: no speaker behind it
// one test per video: the class is the name in CamelCase + "Video" (import-songs → ImportSongsVideo)
const TEST = EXPLORE ? "ExploreVideo/testExplore" : NAME.split("-").map(w => w[0].toUpperCase() + w.slice(1)).join("") + "Video/testVideo";

const die = m => { console.error("FAIL: " + m); process.exit(1); };
function run(cmd, argv, opts = {}) {
  const r = spawnSync(cmd, argv, { encoding: "utf8", maxBuffer: 1 << 28, ...opts });
  if (r.status !== 0 && !opts.ok) die(cmd + " " + argv.slice(0, 4).join(" ") + "…\n" + (r.stderr || "").slice(-3000) + (r.stdout || "").slice(-3000));
  return r;
}
// The heavy steps (packaging, builds, ffmpeg) run at background priority. Simulator control must NOT: simctl under
// `taskpolicy -c background` never answers (2026-11-29), so this script is started plainly and lowers its children.
// VIDEO_CLAMP=utility: a busy Mac can starve the background tier (2026-12-01: a driver build got 6 s of CPU in 12 min);
// utility still yields to everything he runs at the default tier
const CLAMP = process.env.VIDEO_CLAMP === "utility" ? "utility" : "background";
const bg = (cmd, argv, opts) => run("taskpolicy", ["-c", CLAMP, cmd, ...argv], opts);
const step = s => console.log("== " + s);

// ---- the simulator
function simUdid() {
  const list = JSON.parse(run("xcrun", ["simctl", "list", "devices", "-j"]).stdout).devices;
  for (const [rt, devs] of Object.entries(list)) for (const d of devs) if (d.name === SIM_NAME && d.isAvailable && rt === SIM_RUNTIME) return d.udid;
  return run("xcrun", ["simctl", "create", SIM_NAME, SIM_TYPE, SIM_RUNTIME]).stdout.trim();
}
const UDID = simUdid();
step("simulator " + SIM_NAME + " " + UDID);
// every take starts from a fresh boot: a take that was killed leaves a recording open inside the simulator, and the
// next recordVideo fails with "A recording is already in progress" (2026-11-30)
if (!EXPLORE) run("xcrun", ["simctl", "shutdown", UDID], { ok: true });
run("xcrun", ["simctl", "boot", UDID], { ok: true }); // already booted is fine
run("xcrun", ["simctl", "bootstatus", UDID, "-b"]);

// ---- silence, proved before anything can play
function proveSilent() {
  run("xcrun", ["devicectl", "device", "settings", "audio", "--device", UDID, "--output-device", SINK_UID, "--input-device", SINK_UID, "--volume", "0"]);
  const info = run("xcrun", ["devicectl", "device", "info", "audio", "--device", UDID]).stdout;
  // devicectl maps an unknown UID to some other real device without an error (2026-11-29: a display's speakers), so
  // the echo must name the sink exactly, and the Mac must have a device with that UID that is BlackHole
  if (!/Audio Output Device: device\(BlackHole2ch_UID\)/.test(info) || !/Volume: 0\b/.test(info)) die("refusing to record: the simulator's audio is not pinned to BlackHole at volume 0:\n" + info);
  const devs = run("swift", [path.join(HERE, "audio-devices.swift")]).stdout.split("\n").map(l => l.split("\t"));
  const sink = devs.find(d => d[0] === SINK_UID);
  if (!sink || !/^BlackHole/.test(sink[1])) die("refusing to record: no BlackHole device with UID " + SINK_UID + " on this Mac");
  console.log("audio: output " + sink[1] + " (virtual), volume 0 — " + info.trim().split("\n").join(" · "));
}
proveSilent();

// ---- the video copy of the player bundle + the app
const APP = path.join(WORK, "App.app");
const BUILD = !NO_BUILD || !existsSync(APP);
const www = path.join(WORK, "www");
if (BUILD || REPACK) {
  step("package the player bundle from " + WEB);
  rmSync(www, { recursive: true, force: true });
  bg("node", ["tools/package.mjs", "--player", "--out", www], { cwd: WEB, stdio: ["ignore", "inherit", "inherit"] });
  cpSync(path.join(HERE, "video-hook.js"), path.join(www, "video-hook.js"));
  const idx = path.join(www, "index.html");
  const html = readFileSync(idx, "utf8");
  if (!html.includes("<head>")) die("index.html has no <head>");
  writeFileSync(idx, html.replace("<head>", '<head>\n<script src="video-hook.js"></script>'));
}
if (BUILD) {
  step("build Retro Dev for the simulator from " + SHELL);
  const proj = path.join(SHELL, "player/ios/App");
  bg("xcodebuild", ["-project", "App.xcodeproj", "-scheme", "App", "-configuration", "Debug", "-destination", "generic/platform=iOS Simulator",
    "-derivedDataPath", "build/video-sim", "ARCHS=arm64", "COMPILER_INDEX_STORE_ENABLE=NO", "-quiet", "build"], { cwd: proj });
  const built = path.join(proj, "build/video-sim/Build/Products/Debug-iphonesimulator/App.app");
  const id = run("/usr/libexec/PlistBuddy", ["-c", "Print :CFBundleIdentifier", path.join(built, "Info.plist")]).stdout.trim();
  if (id !== APP_ID) die("built bundle id is " + id + ", not " + APP_ID);
  rmSync(APP, { recursive: true, force: true });
  cpSync(built, APP, { recursive: true, verbatimSymlinks: true });
}
if (BUILD || REPACK) {
  rmSync(path.join(APP, "public"), { recursive: true, force: true });
  cpSync(www, path.join(APP, "public"), { recursive: true });
  run("codesign", ["--force", "--deep", "--sign", "-", APP]); // the swapped web files: re-sign (simulator, ad hoc)
}

// ---- a fresh install (an empty Library) + the demo zips in Files
step("install");
run("xcrun", ["simctl", "terminate", UDID, APP_ID], { ok: true });
run("xcrun", ["simctl", "uninstall", UDID, APP_ID], { ok: true });
run("xcrun", ["simctl", "install", UDID, APP]);
const groups = run("xcrun", ["simctl", "get_app_container", UDID, "com.apple.DocumentsApp", "groups"]).stdout;
const local = (groups.split("\n").find(l => l.startsWith("group.com.apple.FileProvider.LocalStorage")) || "").split("\t")[1];
if (!local) die("no Files local storage container in the simulator");
const downloads = path.join(local.trim(), "File Provider Storage", "Downloads");
rmSync(downloads, { recursive: true, force: true });
mkdirSync(downloads, { recursive: true });
const { DEMO_DIR, ensureDemoFixtures } = await import("../fixtures.mjs");
const { META } = await import("./videos.mjs");
const manifest = await ensureDemoFixtures(); // the demo albums as the branch has them now (rebuilt when it moves)
step("demo albums at " + manifest.ref.slice(0, 8) + ": " + manifest.albums.map(a => a.album + " (" + a.tracks.map(t => t.title).join(", ") + ")").join("; "));
// what this video finds in Downloads: its own list (paths under DEMO_DIR, from the manifest), else every album's zip
const files = META[NAME] && META[NAME].downloads ? META[NAME].downloads(manifest) : manifest.albums.map(a => a.zip);
for (const f of files) cpSync(path.join(ROOT, DEMO_DIR, f), path.join(downloads, path.basename(f)));
// what the test needs to know of them (it runs in the simulator): each album's files, by system
const demoEnv = JSON.stringify(manifest.albums.map(a => ({ album: a.album, system: a.system, files: a.files, chip: a.chip, m3u: a.m3u, tracks: a.tracks.map(t => t.title) })));
run("xcrun", ["simctl", "status_bar", UDID, "override", "--time", "9:41", "--batteryState", "charged", "--batteryLevel", "100", "--cellularBars", "4", "--wifiBars", "3"]);
run("xcrun", ["simctl", "ui", UDID, "appearance", "dark"]);
// the keyboard's one-time "slide to type" tip would cover the picker
run("xcrun", ["simctl", "spawn", UDID, "defaults", "write", "com.apple.Preferences", "DidShowContinuousPathIntroduction", "-bool", "true"]);
run("xcrun", ["simctl", "spawn", UDID, "defaults", "write", "com.apple.keyboard.preferences", "DidShowContinuousPathIntroduction", "-bool", "true"]);

// ---- the driver
step("build the UI-test driver");
const drv = path.join(HERE, "Driver"); // the generated VideoDriver.xcodeproj sits beside its spec (untracked: Driver/.gitignore)
run("xcodegen", ["generate", "--spec", path.join(drv, "project.yml")]);
const xcBase = ["-project", path.join(drv, "VideoDriver.xcodeproj"), "-scheme", "VideoDriver", "-derivedDataPath", path.join(WORK, "driver-dd")];
// builds name no simulator (a background-priority xcodebuild that asks CoreSimulator for one stalls); the test run does
bg("xcodebuild", [...xcBase, "-destination", "generic/platform=iOS Simulator", "ARCHS=arm64", "COMPILER_INDEX_STORE_ENABLE=NO", "-quiet", "build-for-testing"]);
const xcArgs = [...xcBase, "-destination", "id=" + UDID];

// ---- record while the test runs
rmSync(OUT, { recursive: true, force: true });
mkdirSync(OUT, { recursive: true });
proveSilent(); // again, right before anything can play
const recFile = path.join(OUT, "recording.mp4");
let recStart = 0;
run("pkill", ["-INT", "-f", "simctl io " + UDID + " recordVideo"], { ok: true }); // a recorder left by a killed take blocks a new one
const rec = EXPLORE ? null : spawn("xcrun", ["simctl", "io", UDID, "recordVideo", "--codec=h264", "--force", recFile], { stdio: ["ignore", "pipe", "pipe"] });
if (rec) {
  let said = "";
  const seen = d => { said += d; if (!recStart && /Recording started/i.test(String(d))) recStart = Date.now() / 1000; };
  rec.stdout.on("data", seen); rec.stderr.on("data", seen);
  for (let i = 0; i < 300 && !recStart; i++) await new Promise(f => setTimeout(f, 100));
  if (!recStart) rec.kill("SIGINT");
  if (!recStart) die("recordVideo did not start: " + said);
  step("recording since " + new Date(recStart * 1000).toISOString());
}
step("test " + TEST);
// the log is written as the test runs, so a stuck take can be read while it is stuck
const logPath = path.join(OUT, "xcodebuild.log");
const test = await new Promise(done => {
  const p = spawn("xcodebuild", [...xcArgs, "test-without-building", "-only-testing:VideoDriverUITests/" + TEST],
    { env: { ...process.env, TEST_RUNNER_VIDEO_OUT: OUT, TEST_RUNNER_VIDEO_DEMO: demoEnv }, stdio: ["ignore", "pipe", "pipe"] });
  let stdout = "";
  const log = d => { appendFileSync(logPath, d); };
  p.stdout.on("data", d => { stdout += d; log(d); });
  p.stderr.on("data", log);
  p.on("exit", status => done({ status, stdout }));
});
if (rec) { rec.kill("SIGINT"); await new Promise(f => rec.on("exit", f)); }
run("xcrun", ["simctl", "terminate", UDID, APP_ID], { ok: true }); // nothing keeps running after the take
const tlFile = path.join(OUT, "timeline-ios.json");
if (!existsSync(tlFile)) {
  const line = (test.stdout || "").split("\n").find(l => l.startsWith("VIDEO_TIMELINE "));
  if (line) writeFileSync(tlFile, line.slice("VIDEO_TIMELINE ".length));
}
console.log("dumps: " + readdirSync(OUT).filter(f => f.startsWith("dump-")).join(" "));
if (test.status !== 0) die("the UI test failed — " + path.join(OUT, "xcodebuild.log"));
if (EXPLORE) process.exit(0);
if (!existsSync(tlFile)) die("no timeline from the test");
writeFileSync(path.join(OUT, "recording.json"), JSON.stringify({ recStart, udid: UDID }));
step("finish");
bg("node", [path.join(HERE, "finish-ios.mjs"), NAME], { stdio: ["ignore", "inherit", "inherit"] });
