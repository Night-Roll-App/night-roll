// tools/video/run.mjs [name] — `npm run video -- <name>`: record how-to videos on this machine, the same steps
// as .github/workflows/howto-video.yml. Josh's exception to the no-local-Playwright rule covers these
// recordings only (the e2e suite stays CI-only): on macOS everything runs under `taskpolicy -c background`
// (lowest CPU/IO priority), one browser, Chromium muted (playwright.config.mjs). No name = every video.
import { spawnSync } from "node:child_process";
import { readdirSync, existsSync } from "node:fs";
import path from "node:path";
import { ROOT, OUT_ROOT } from "./helpers.mjs";

const name = process.argv[2] || "";
const low = process.platform === "darwin" ? ["taskpolicy", "-c", "background"] : [];
const run = (cmd, args) => {
  const all = [...low, cmd, ...args];
  console.log("» " + all.join(" "));
  const r = spawnSync(all[0], all.slice(1), { cwd: ROOT, stdio: "inherit" });
  if (r.status !== 0) process.exit(r.status || 1);
};
run("node", ["tools/video/fixtures.mjs"]);
run("node", ["tools/package.mjs", "--player", "--out", "dist/player"]);
run("npx", ["playwright", "test", "-c", "tools/video/playwright.config.mjs", ...(name ? [name + ".video.mjs"] : [])]);
const names = name ? [name] : readdirSync(OUT_ROOT).filter(d => existsSync(path.join(OUT_ROOT, d, "timeline.json")));
for (const n of names) run("node", ["tools/video/finish.mjs", n]);
console.log("done: " + names.map(n => path.join(OUT_ROOT, n, n + ".mp4")).join(", "));
