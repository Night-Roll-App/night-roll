#!/usr/bin/env node
// tools/suno-helper.mjs — the Suno helper by hand (tools/suno/helper.mjs has what it is).
//   npm run suno                   start it; the first time it opens Suno's sign-in page in the browser
//   npm run suno -- --check        sign in if needed, list what the account allows and the credits left; spends nothing
//   npm run suno -- --forget       drop the sign-in from this computer
//   npm run suno -- --install DIR  put it in the Mac's bridge as an add-on, for the iPad app (DIR: the bridge's state folder)
//   --port N (8791) · --origin https://… (another page that may use it; repeatable) · --no-open
import path from "node:path";
import { chmodSync, copyFileSync, mkdirSync, renameSync, statSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { SunoClient } from "./suno/client.mjs";
import { NEEDED_TOOLS, creditsLeft } from "./suno/remix.mjs";
import { PORT, openInBrowser, startHelper, stateDir } from "./suno/helper.mjs";

export const ADDON_FILES = ["addon.json", "addon.mjs", "helper.mjs", "client.mjs", "remix.mjs"];
// The add-on is a copy: the bridge loads code only from a real folder of this user's that nobody else can write.
export function installAddon(state) {
  if (!path.isAbsolute(state) || !statSync(state, { throwIfNoEntry: false })?.isDirectory()) throw new Error("--install needs the full path of the bridge's state folder, and it has to be there already");
  const from = path.join(path.dirname(fileURLToPath(import.meta.url)), "suno"), to = path.join(state, "local-addons", "suno-remix");
  mkdirSync(to, { recursive: true, mode: 0o700 });
  chmodSync(to, 0o700);
  for (const f of ADDON_FILES) { copyFileSync(path.join(from, f), path.join(to, f + ".tmp")); renameSync(path.join(to, f + ".tmp"), path.join(to, f)); }
  return to;
}

async function main(argv) {
  const has = f => argv.includes(f), values = f => argv.flatMap((a, i) => a === f && argv[i + 1] ? [argv[i + 1]] : []);
  if (has("--install")) { console.log("✓ The add-on is in " + installAddon(values("--install")[0] || "") + "\nRestart the bridge to load it."); return; }
  if (has("--forget")) { new SunoClient({ authFile: path.join(stateDir(), "auth.json") }).forget(); console.log("Signed out here. To remove Night Roll from the Suno account too, use Suno's own settings."); return; }
  let signedIn;
  const waiting = new Promise(r => { signedIn = r; });
  const port = Number(values("--port")[0]) || PORT;
  const { server, client, close } = await startHelper({ port, origins: values("--origin"), resume: !has("--check"), onSignedIn: () => { console.log("✓ Suno is connected."); signedIn(); } });
  if (!client.connected) {
    const url = await client.signInUrl(server.redirectUri());
    console.log("Connect your Suno account: say yes on the page that opens, or open this address in a browser on this computer:\n\n" + url + "\n");
    if (!has("--no-open")) openInBrowser(url);
    if (has("--check")) await waiting;
  }
  if (has("--check")) {
    const names = (await client.tools()).map(t => t.name), lacks = NEEDED_TOOLS.filter(n => !names.includes(n));
    console.log(lacks.length ? "✗ This account doesn't offer: " + lacks.join(", ") : "✓ Everything a remix needs is there (" + names.length + " tools).");
    console.log("Credits left: " + (creditsLeft(await client.call("account-usage")) ?? "Suno didn't say"));
    if (names.includes("audio-costs")) console.log("Suno's prices: " + JSON.stringify(await client.call("audio-costs")));
    close();
    return;
  }
  console.log("Suno helper on http://127.0.0.1:" + port + " — leave this running, then in Night Roll: File → Remix with Suno…");
}
if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main(process.argv.slice(2)).catch(err => {
    console.error(err && err.code === "EADDRINUSE" ? "The Suno helper is already running (that port is taken): in another window, or in the bridge on this Mac." : "Suno helper: " + ((err && err.message) || err));
    process.exit(1);
  });
}
