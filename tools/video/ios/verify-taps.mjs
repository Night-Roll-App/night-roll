// tools/video/ios/verify-taps.mjs <name> — checks every finger dot in a finished video lands on what was tapped.
// For each tap and drag end in tmp/video-out/<name>-ios/taps.json (written by finish-ios.mjs): the mp4's frame at that
// moment, cropped 360×360 around the point the test touched, a thin red cross on that point → verify-taps/NN.png,
// and all of them tiled into verify-taps/sheet.png. Look at the sheet: each dot must sit centred on the red cross,
// and the cross on the control the test tapped (its logged frame: the green box). Ship no video whose sheet shows a dot off its control.
import { readFileSync, mkdirSync, rmSync } from "node:fs";
import { spawnSync } from "node:child_process";
import path from "node:path";
import { fileURLToPath } from "node:url";

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(HERE, "../../..");
const name = process.argv[2];
if (!name) { console.error("usage: node tools/video/ios/verify-taps.mjs <name>"); process.exit(1); }
const dir = path.join(ROOT, "tmp", "video-out", name + "-ios");
const taps = JSON.parse(readFileSync(path.join(dir, "taps.json"), "utf8"));
const out = path.join(dir, "verify-taps");
rmSync(out, { recursive: true, force: true });
mkdirSync(out, { recursive: true });
const S = 360, W = 1080, H = 1920;
taps.forEach((t, i) => {
  const cx = Math.max(0, Math.min(W - S, t.x - S / 2)), cy = Math.max(0, Math.min(H - S, t.y - S / 2));
  const px = t.x - cx, py = t.y - cy;
  // the element's frame the test logged, in green (its centre is where a plain tap aims)
  const box = t.box ? "drawbox=x=" + t.box[0] + ":y=" + t.box[1] + ":w=" + (t.box[2] - t.box[0]) + ":h=" + (t.box[3] - t.box[1]) + ":color=lime:t=2," : "";
  const vf = box + "crop=" + S + ":" + S + ":" + cx + ":" + cy +
    ",drawbox=x=" + (px - 30) + ":y=" + py + ":w=60:h=1:color=red:t=fill,drawbox=x=" + px + ":y=" + (py - 30) + ":w=1:h=60:color=red:t=fill" +
    ",drawtext=text='" + (i + 1) + (t.drag ? " drag" : "") + " @" + t.at.toFixed(1) + "s':x=6:y=6:fontsize=22:fontcolor=yellow:box=1:boxcolor=black";
  const r = spawnSync("ffmpeg", ["-y", "-loglevel", "error", "-ss", String(Math.max(0, t.at)), "-i", path.join(dir, name + ".mp4"), "-frames:v", "1", "-vf", vf,
    path.join(out, String(i + 1).padStart(2, "0") + ".png")], { stdio: "inherit" });
  if (r.status !== 0) process.exit(1);
});
const cols = Math.min(6, taps.length), rows = Math.ceil(taps.length / cols);
spawnSync("ffmpeg", ["-y", "-loglevel", "error", "-i", path.join(out, "%02d.png"), "-vf", "tile=" + cols + "x" + rows + ":padding=6:color=white", "-frames:v", "1", path.join(out, "sheet.png")], { stdio: "inherit" });
console.log(taps.length + " taps → " + path.join(out, "sheet.png"));
