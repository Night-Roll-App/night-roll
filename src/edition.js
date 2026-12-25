// src/edition.js — EDITION: "web" is this site; the packager
// (tools/package.mjs) rewrites this ONE line to "app" for the iPad build.
// The app edition hides what only makes sense on the public study site
// (class="webonly"), nothing else changes. docs/split-plan.md §1: this is
// the packager's one-line change.
export const EDITION = "web";
// The one switch for Settings → AI in a shipped app (story nr#5, Josh #1044): true = the store build's simple
// settings (a server on this network, your own key, a model in this browser; no relay, no Tailscale); false = the
// site and Josh's own builds keep every setting. tools/package.mjs --store rewrites this ONE line to true.
export const SIMPLE_AI = false;
// The one switch for game-system names (src/systems.js holds the names): true = NES, Game Boy, SNES…; false = plain words
// (8-bit, Handheld, 16-bit…) on every screen, in Help and in every message, and no system or maker name in the package.
// To ship without the names, change this line and package as usual; `tools/package.mjs --plain-names` does it for one package.
export const CONSOLE_NAMES = true;
// The one switch for the Retro Player's web search (src/player/find.js, to-do #3075): true = the page of a game he does not have
// carries one button that opens a web search in the system's browser; false = that page says only how to add a file he has.
// Every store package has it false until the owner decides (tools/package.mjs --player; --held-songs, his own dev install, keeps it).
export const WEB_FIND = true;
// The site's own home: its repos, its public address, its manual. Every
// mention of them in src/ goes through these names so that the STORE build
// (tools/package.mjs --store, the TestFlight/App Store bundle) can blank
// them in this one file: that app knows no repo until the user names one
// in Settings, reads the bundled starters, and shows no link to the site's
// GitHub (Josh #998: no game music and no link to the repo that holds it
// ships to the store; the ability to import does). Josh's own iPad build
// (build-ipad.sh, no --store) keeps them.
export const SITE_REPO = "Night-Roll-App/night-roll";
export const SITE_NSF_REPO = "Night-Roll-App/nsf-archive";
export const SITE_URL = "https://night-roll-app.github.io/night-roll/";
export const SITE_HOME = "https://github.com/Night-Roll-App/night-roll";
// the repos' owner before the organization (2026-09-29): saved settings naming it are read as the new home
export const SITE_OLD_OWNER = "joshcough";
// "" when the edition has no site to point at (the store build)
export const SITE_HELP = SITE_HOME ? SITE_HOME + "/blob/main/docs/HELP.md" : "";
// Night Roll Retro Player (docs/plans/2026-11-28-retro-player.md): the
// listening-only edition for iPhone and iPad, `tools/package.mjs --player`
// rewrites the EDITION line to "player". src/player/player.js is the only
// module that does anything with it; css/app.css hides the editor under
// body[data-edition="player"].
export const PLAYER = EDITION === "player";
// "bundled" editions carry albums/starters in the package and know no site:
// the iPad app and the player alike. Every "ships a bundle" test reads this,
// never EDITION === "app" (push stays the app's alone: the player has none).
export const BUNDLED = EDITION !== "web";
