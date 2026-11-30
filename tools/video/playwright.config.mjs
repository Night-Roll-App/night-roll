// How-to videos (tools/video/README.md): one *.video.mjs spec per video, recorded in CI by
// .github/workflows/howto-video.yml, or on the Mac by `npm run video -- <name>` (tools/video/run.mjs: low
// priority, one browser, muted) against the packaged Retro Player (dist/player).
import { defineConfig, devices } from "@playwright/test";

export default defineConfig({
  testDir: ".",
  testMatch: "*.video.mjs",
  timeout: 300_000,
  workers: 1, // one recording at a time: a starved browser drops frames
  retries: 0,
  reporter: "list",
  outputDir: "../../tmp/video-results",
  webServer: {
    command: "python3 -m http.server 8736 --directory dist/player",
    cwd: "../..",
    port: 8736,
    reuseExistingServer: false,
  },
  use: { baseURL: "http://localhost:8736" },
  projects: [
    { name: "chromium", use: { ...devices["Desktop Chrome"],
      launchOptions: { args: ["--autoplay-policy=no-user-gesture-required", "--disable-audio-output", "--mute-audio"] } } }, // muted: never out loud on Josh's Mac
  ],
});
