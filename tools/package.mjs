#!/usr/bin/env node
// tools/package.mjs — assemble the PRODUCT build of Night Roll (Phase 1, step 5
// of the iPad app plan, 2026-09-26) and refuse to ship anything that is not
// ours. No build step in the usual sense: index.html is copied byte-for-byte
// except ONE line (EDITION "web" → "app"); src/, css/, vendor/, sw.js, the
// manifest and icons come along; albums/ is reduced to the starter albums and
// a manifest listing only them.
//
//   node tools/package.mjs                 # → dist/night-roll-app/
//   node tools/package.mjs --out /some/dir # elsewhere (tests use a temp dir)
//   node tools/package.mjs --check         # guards only, write nothing
//   node tools/package.mjs --store         # the TestFlight/App Store bundle (see STORE below)
//   node tools/package.mjs --player        # the Retro Player bundle: --store + EDITION "player"
//   ... --held-songs                      # with --player: keep the Discover songs held back from store builds (our own dev installs)
//   ... --plain-names                      # with any of these: no game-system or maker name (PLAIN below)
//
// --store (Josh #998, 2026-10-24: "not supposed to be shipping any game music
// and not even the link to my GitHub repo that has the music in it; the
// ability to import, yes"): src/edition.js's SITE_* constants are blanked
// (no default repo, no public player address, no GitHub links), help.html's
// <!--web-->…<!--/web--> blocks (the Mac bridge / Tailscale setup) are cut,
// index.html's license comment and the LICENSE files lose the repo URL, and
// the guard then greps EVERY file in the output for the site's names, Josh's
// archive, his tailnet, the CDLC sites and game-audio files. Josh's own iPad
// build (night-roll-app/build-ipad.sh) packages without it and keeps them.
//
// The ship guard (exit 1 on any hit): no album but albums/starters/** and Night
// Roll's own three albums (albums/originals/**, ALLOWED_ALBUM_DIRS) in the output; no file anywhere in it whose path or text mentions a game we do not
// own (final-fantasy, mega-man, tmnt, nintendo, capcom, konami, square) except
// index.html's own prose about the site; nothing from albums/compositions/,
// journals or analysis docs; index.html identical to the repo's apart from
// the EDITION line; the manifest lists only what is in the output; every
// vendor/ai/web/*.js file shipped is reachable (docs/ai-library-plan.md §1);
// vendor/ai/bridge/** (the library's Node-only Mac server) never ships.
// The same shape is the Capacitor webDir later.

import { catalogueRead } from "../src/platform/catalogue.js";
import { catalogueForStore, heldPaths } from "./discover/store.mjs";
import {readFileSync, writeFileSync, mkdirSync, rmSync, existsSync, readdirSync, statSync, copyFileSync} from "node:fs";
import path from "node:path";
import {fileURLToPath} from "node:url";
import {execSync} from "node:child_process";
import {voicesUsed} from "./demo-albums/voices.mjs";
import {scan, packageFiles, namesIn, lineOf} from "./system-names.mjs";

const ROOT = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const argv = process.argv.slice(2);
const flag = (n, d) => { const i = argv.indexOf(n); return i >= 0 && argv[i + 1] ? argv[i + 1] : d; };
const OUT = path.resolve(flag("--out", path.join(ROOT, "dist", "night-roll-app")));
const CHECK_ONLY = argv.includes("--check");
// --player (docs/plans/2026-11-28-retro-player.md): the Night Roll Retro Player bundle — everything --store does, with
// EDITION "player" (src/player/player.js takes over the chrome). The guard below is the same; BUILD.json says player: true.
const PLAYER = argv.includes("--player");
const STORE = argv.includes("--store") || PLAYER;
// The switch for system names is src/edition.js's CONSOLE_NAMES line; --plain-names turns it off for one package without
// touching the file. Off (PLAIN): src/systems.js ships only its plain half, comments that name a system lose their text, the
// importers' few messages are reworded (PLAIN_TOOL_REWRITES), and the guard fails on any name left (tools/system-names.mjs).
const NAMES_LINE = "export const CONSOLE_NAMES = true;", PLAIN_LINE = "export const CONSOLE_NAMES = false;";
const PLAIN = argv.includes("--plain-names") || readFileSync(path.join(ROOT, "src", "edition.js"), "utf8").includes(PLAIN_LINE);
// what a store bundle may not mention anywhere (path or text), case-insensitive:
// the site's GitHub, its Pages address, Josh's chip archive, any concrete
// owner/repo on GitHub's raw host (a template like .../<owner>/<repo> or a
// string built from a typed repo is fine), his tailnet, the Rocksmith sites
const STORE_FORBIDDEN = [/github\.com\/Night-Roll-App/i, /Night-Roll-App\//, /joshcough\//, /night-roll-app\.github\.io/i, /nsf-archive/i,
  /raw\.githubusercontent\.com\/[\w.-]+\/[\w.-]+\//i, /\bts\.net\b/i, /tail136602/, /100\.73\./, /customsforge/i, /rocksmith/i];
const STORE_VOICE = /Tailscale|Claude Code|Mac offline/i; // user-visible text only: see the scan in the store guard below
const STORE_TEXT =/\.(html|js|mjs|json|md|txt|css|webmanifest|svg|xml)$|^[^.]+$/i; // text by extension, or no extension (LICENSE)
// game-audio files; a .mid is music too unless it is one of the starters
const GAME_AUDIO = /\.(nsf|nsfe|spc|rsn|psf|minipsf|psf2|minipsf2|usf|miniusf|gbs|gsf|minigsf|vgm|vgz|gym|2sf|ncsf|ssf|dsf|hes|kss|ay|sap|mod|xm|it|s3m|vab|seq|psarc|wem|sng|mid|midi|wav|m4a|mp3|ogg|flac|caf|aif|aiff|opus)$/i;
// the same list is in every store app's tools/check-release.sh; rendered audio (wav m4a ...) ships only at an exact path here
// --player: the chip files of Discover (albums/discover/catalogue.json: openly licensed, each with its licence copy; tests/
// discover-catalogue.test.mjs); no other edition ships them. Night Roll's own albums are .mid + annotations, played by the synth
const DISCOVER_DIR = "albums/discover";
// A song whose `store` field says it does not ship (its licence may not fit an app store: docs/design/music-catalogue.md, "Store
// builds") is left out with its set, its licence and its notice. --held-songs keeps them: the owner's own dev install, never a store build
const HELD_SONGS = PLAYER && argv.includes("--held-songs");
const DISCOVER_ALL = PLAYER && existsSync(path.join(ROOT, DISCOVER_DIR, "catalogue.json")) ? JSON.parse(readFileSync(path.join(ROOT, DISCOVER_DIR, "catalogue.json"), "utf8")) : null;
const DISCOVER_FILE = DISCOVER_ALL && (HELD_SONGS ? DISCOVER_ALL : catalogueForStore(DISCOVER_ALL));
const DISCOVER_SKIP = DISCOVER_ALL && !HELD_SONGS ? heldPaths(DISCOVER_ALL) : [];
const DISCOVER = catalogueRead(DISCOVER_FILE, DISCOVER_DIR + "/") || {sets: [], tracks: []};
const DISCOVER_SONGS = new Set(DISCOVER.tracks.map(t => t.path));
const ALLOWED_AUDIO_PATHS = [...new Set(DISCOVER.tracks.map(t => t.file).filter(Boolean))];
// Night Roll's own albums (tools/demo-albums/bundle.mjs; Josh, 2026-12-03: his songs ship as the default library)
const ALLOWED_ALBUM_DIRS = ["albums/starters", "albums/originals/lantern-keep", "albums/originals/pocket-tides", "albums/originals/glass-meridian", ...(PLAYER ? [DISCOVER_DIR] : [])]; // = src/platform/folder.js BUNDLED_DIRS
// --player: of vendor/soundfonts (36 instruments, 83 MB) only the files the bundled albums' own track: annotations
// name ship (tools/demo-albums/voices.mjs; Josh, 2026-12-03) — the player has no voice menu and an import never uses
// one. A voice with no file, or a game:/sf2: voice, fails the build there. The editor's bundles keep the whole set.
const SOUNDFONT_DIR = path.join(ROOT, "vendor", "soundfonts");
let PLAYER_VOICES = [];
if (PLAYER) try { PLAYER_VOICES = voicesUsed(ALLOWED_ALBUM_DIRS.concat(DISCOVER.sets.map(s => DISCOVER_DIR + "/" + s.id))); } catch (err) { console.error("SHIP GUARD FAILED:\n  " + (err && err.message || err)); process.exit(1); }
const SOUNDFONT_SKIP = PLAYER ? readdirSync(SOUNDFONT_DIR).filter(f => f.endsWith(".json") && !PLAYER_VOICES.some(v => v.file + ".json" === f)).map(f => path.join(SOUNDFONT_DIR, f)) : [];
const FORBIDDEN = /final[-_ ]?fantasy|mega[-_ ]?man|tmnt|teenage mutant|nintendo|capcom|konami|square ?enix|castlevania|zelda|metroid/i;
const TOP_FILES = ["index.html", "sw.js", "app.webmanifest", "404.html", "LICENSE"];
const TOP_DIRS = ["vendor", "icons", "src", "css", "help"];
// help/help.html (docs/plans/2026-10-04-help-out.md): the Help sheet's body,
// fetched at runtime by src/ui/notes.js — the URL it fetches, so the guard
// below can refuse a bundle whose Help would open empty.
const HELP_FRAGMENT = "help/help.html";
// Runtime modules: the browser imports these from tools/ (chip captures, chip
// audio in the Worker). Only what the app's entry points reach, transitively —
// the node-only scripts in the same folders (dumps, tests, bridges) stay home.
// Keep in step with CHIPS[].files/shared in index.html and RUNNERS in chip-worker.
const RUNTIME_ENTRIES = ["chip-worker.mjs", "check-worker.mjs", "capture-worker.mjs", // capture-worker: the import's capture off the page (src/import/capwork.js); worker-load.mjs comes with both
  "archive-worker.mjs", // the .7z/.rar/.rsn unpacker off the page (src/import/archive.js); its vendor/libarchive files ship with vendor/
  "nsf/nsf.mjs", "nsf/notes.mjs", "nsf/midi-write.mjs", "nsf/apu-render.mjs",
  "gbs/gbs.mjs", "gbs/notes.mjs", "gbs/apu-render.mjs",
  "spc/spc.mjs", "spc/notes.mjs", "spc/apu-render.mjs",
  "vgm/vgm.mjs", "vgm/notes.mjs",
  "psx/psf.mjs", "psx/akao.mjs", "psx/seq.mjs", "psx/vab.mjs", "psx/notes.mjs", "psx/spu-render.mjs", "psx/capture.mjs", "psx/smds.mjs", "psx/wds.mjs",
  "ps2/psf2.mjs", "ps2/sq.mjs", "ps2/hd.mjs", "ps2/bgm.mjs", "ps2/wd.mjs", "ps2/capture.mjs",
  "n64/usf.mjs", "n64/ead-usf.mjs", "n64/seq-libultra.mjs", "n64/notes.mjs", "n64/capture.mjs", "n64/vadpcm.mjs", "n64/bank.mjs", "n64/render.mjs", "n64/rare.mjs", "instruments/play.mjs", "instruments/sf2.mjs"];
// Every module the page's CHIPS table names (files: and shared: lists) — the
// worker dynamic-imports them by these names, so a static scan never sees
// them. Read from index.html itself: sounding/note-preview were missing from
// the hand list above and every console render on the iPad fell to synth.
// (docs/split-plan.md §4 step 0b: the CHIPS table is JS, so it moved with
// everything else into src/app.js — index.html no longer has it; docs/
// split-phase2-plan.md step 2 moved it again, src/app.js -> src/audio/
// chip.js — scan the whole src/ tree, not one file, so CHIPS can keep
// moving without this list silently going stale.)
function chipTableModules() {
  const root = path.join(ROOT, "src");
  let text = "";
  (function walk(dir) { for (const e of readdirSync(dir)) { const f = path.join(dir, e); if (statSync(f).isDirectory()) walk(f); else if (e.endsWith(".js")) text += "\n" + readFileSync(f, "utf8"); } })(root);
  const out = new Set();
  for (const m of text.matchAll(/\b(?:files|shared):\s*\[([^\]]*)\]/g))
    for (const q of m[1].matchAll(/"\??([\w/-]+)"/g)) out.add(q[1] + ".mjs");
  return [...out];
}
function runtimeModules() { // tools-relative paths, entry points plus every static relative import under tools/
  const seen = new Set(), todo = [...RUNTIME_ENTRIES, ...chipTableModules()];
  while (todo.length) {
    const m = todo.pop();
    if (seen.has(m)) continue;
    const abs = path.join(ROOT, "tools", m);
    if (!existsSync(abs)) continue; // an optional module (spc/apu-render lands separately) may be absent
    seen.add(m);
    const src = readFileSync(abs, "utf8");
    for (const im of src.matchAll(/(?:from|import)\s*\(?\s*"(\.\.?\/[^"]+\.mjs)"/g)) {
      const t = path.posix.normalize(path.posix.join(path.posix.dirname(m), im[1]));
      if (!t.startsWith("..")) todo.push(t); // imports that leave tools/ (tests/harness) are node-only
    }
  }
  return [...seen].sort();
}
const RUNTIME = runtimeModules();

// src/ reachability (docs/split-plan.md §4 step 0b): every static import and
// literal import() in src/ must resolve to a real file, and every file under
// src/ must be reachable from src/main.js — a module present on disk but
// never imported would silently NOT ship if this guard didn't exist (the
// copy step below copies the whole tree regardless, so today the two always
// agree; this guard is what keeps them agreeing as later steps add and wire
// up dozens of modules).
// reachableAbs also follows an import OUT of src/ (docs/ai-library-plan.md
// §1: src/ask/backend.js's `from "../../vendor/ai/web/sse.js"`) to its real
// absolute path, so the vendor/ai/web reachability guard below can reuse
// this same trace instead of re-walking imports a second way.
function srcModules() {
  const root = path.join(ROOT, "src");
  if (!existsSync(root)) return { all: [], reachable: [], reachableAbs: new Set(), unresolved: [] };
  const all = [];
  (function walk(dir) { for (const e of readdirSync(dir)) { const f = path.join(dir, e); if (statSync(f).isDirectory()) walk(f); else if (e.endsWith(".js")) all.push(path.relative(root, f).split(path.sep).join("/")); } })(root);
  const unresolved = [];
  const seen = new Set(), reachableAbs = new Set(), todo = ["main.js"];
  while (todo.length) {
    const m = todo.pop();
    if (seen.has(m)) continue;
    seen.add(m);
    const abs = path.join(root, m);
    reachableAbs.add(abs);
    if (!existsSync(abs)) { unresolved.push(m); continue; }
    const text = readFileSync(abs, "utf8");
    for (const im of text.matchAll(/(?:from\s*|import\s*\(\s*)"(\.\.?\/[^"]+)"/g)) {
      const t = path.posix.normalize(path.posix.join(path.posix.dirname(m), im[1]));
      todo.push(t);
    }
  }
  return { all, reachable: [...seen], reachableAbs, unresolved };
}
const SRC = srcModules();
const STYLESHEETS = [...readFileSync(path.join(ROOT, "index.html"), "utf8").matchAll(/<link rel="stylesheet" href="([^"]+)">/g)].map(m => m[1]);

const rel = p => path.relative(OUT, p).split(path.sep).join("/");
function walk(dir, out = []) { for (const e of readdirSync(dir)) { const f = path.join(dir, e); if (statSync(f).isDirectory()) walk(f, out); else out.push(f); } return out; }
// `skip`: absolute paths to leave out entirely (vendor/ai/bridge/** below —
// never copied, not just scrubbed after the fact).
function copyDir(src, dst, skip = []) { mkdirSync(dst, {recursive: true}); for (const e of readdirSync(src)) { const a = path.join(src, e), b = path.join(dst, e); if (skip.includes(a)) continue; if (statSync(a).isDirectory()) copyDir(a, b, skip); else copyFileSync(a, b); } }

// vendor/ai/web/ reachability (docs/ai-library-plan.md §4 step 1): every
// file tools/ai-sync.mjs vendored under web/ must either be reached by a
// real src/ import — SRC.reachableAbs above already follows one straight
// out of src/ — or be the library's own public entry point, web/index.js:
// its job IS being imported from OUTSIDE this repo (a second iPad app), so
// nothing inside Night Roll importing it yet is not a bug.
const AI_WEB_DIR = path.join(ROOT, "vendor", "ai", "web");
const AI_WEB_INDEX = path.join(AI_WEB_DIR, "index.js");
const AI_WEB = existsSync(AI_WEB_DIR) ? walk(AI_WEB_DIR).filter(f => f.endsWith(".js")) : [];

const problems = [];
const fail = m => problems.push(m);

// 1. src/edition.js: one line changes (docs/split-plan.md §4 step 0b moved
// this out of index.html, which is now copied byte-identical — checked below
// alongside the other TOP_FILES/TOP_DIRS, nothing special left to verify here).
const srcEdition = readFileSync(path.join(ROOT, "src", "edition.js"), "utf8");
const EDITION_LINE = 'export const EDITION = "web";';
if ((srcEdition.match(/export const EDITION = "[a-z]+";/g) || []).length !== 1) fail("src/edition.js must declare EDITION exactly once");
let appEdition = srcEdition.replace(EDITION_LINE, PLAYER ? 'export const EDITION = "player";' : 'export const EDITION = "app";');
if (appEdition === srcEdition) fail("EDITION line not found in src/edition.js: " + EDITION_LINE);
// --store: the site's names go blank — SITE_REPO, SITE_NSF_REPO, SITE_URL, SITE_HOME, SITE_OLD_OWNER
// (SITE_HELP derives from SITE_HOME at run time, so it needs no line of its own)
const SITE_LINES = appEdition.match(/^export const SITE_(REPO|NSF_REPO|URL|HOME|OLD_OWNER) = "[^"]+";$/gm) || [];
if (SITE_LINES.length !== 5) fail("src/edition.js must declare SITE_REPO, SITE_NSF_REPO, SITE_URL, SITE_HOME and SITE_OLD_OWNER once each as non-empty strings (found " + SITE_LINES.length + ")");
if (STORE) for (const l of SITE_LINES) appEdition = appEdition.replace(l, l.replace(/"[^"]+"/, '""'));
// --store: Settings → AI's simple choices (story nr#5): the SIMPLE_AI line turns true, so no relay row or pairing is shown or used
const SIMPLE_AI_LINE = "export const SIMPLE_AI = false;";
if ((srcEdition.match(/^export const SIMPLE_AI = (true|false);$/gm) || []).length !== 1 || !srcEdition.includes(SIMPLE_AI_LINE)) fail("src/edition.js must declare SIMPLE_AI exactly once, as: " + SIMPLE_AI_LINE);
if (STORE) appEdition = appEdition.replace(SIMPLE_AI_LINE, "export const SIMPLE_AI = true;");
if ((srcEdition.match(/^export const CONSOLE_NAMES = (true|false);$/gm) || []).length !== 1) fail("src/edition.js must declare CONSOLE_NAMES exactly once, as: " + NAMES_LINE);
const PLAIN_CHANGES = PLAIN && srcEdition.includes(NAMES_LINE) ? 1 : 0;
// Find a game's web search (src/player/find.js): off in every store build until the owner decides, on in his own dev install (--held-songs)
const WEB_FIND_LINE = "export const WEB_FIND = true;", WEB_FIND_OFF = STORE && !HELD_SONGS;
if (srcEdition.split("\n").filter(l => l === WEB_FIND_LINE).length !== 1) fail("src/edition.js must declare WEB_FIND exactly once, as: " + WEB_FIND_LINE);
if (WEB_FIND_OFF) appEdition = appEdition.replace(WEB_FIND_LINE, "export const WEB_FIND = false;");
if (PLAIN) appEdition = appEdition.replace(NAMES_LINE, PLAIN_LINE);
{ // byte-identical apart from that line (and, for the store, the five SITE_ lines, SIMPLE_AI and WEB_FIND; CONSOLE_NAMES with --plain-names)
  const a = srcEdition.split("\n"), b = appEdition.split("\n");
  const diff = a.map((l, i) => l !== b[i] ? i : -1).filter(i => i >= 0);
  const want = (STORE ? 1 + SITE_LINES.length + 1 : 1) + PLAIN_CHANGES + (WEB_FIND_OFF ? 1 : 0);
  if (a.length !== b.length || diff.length !== want) fail("src/edition.js differs from the repo's in " + diff.length + " lines (expected " + want + ")");
}
// --store: the one comment in index.html that names the repo (the license's
// required notice; the LICENSE files carry the same line) loses the address.
const REPO_NOTICE = /\s*\(?https:\/\/github\.com\/Night-Roll-App\/night-roll\)?/g;
function storeText(text, what) {
  if (!STORE) return text;
  const out = text.replace(REPO_NOTICE, "");
  const a = text.split("\n"), b = out.split("\n");
  const diff = a.map((l, i) => l !== b[i] ? i : -1).filter(i => i >= 0);
  if (a.length !== b.length || diff.length > 2) fail(what + ": the store rewrite changed " + diff.length + " lines (expected at most 2: the copyright line and the required notice)");
  return out;
}
// --store: index.html's relay/road/pairing rows (Settings → AI) are cut whole, between the <!--relay: ...--> and <!--/relay--> markers
function storeIndex(text) {
  if (!STORE) return text;
  const out = text.replace(/[ \t]*<!--relay:[^>]*-->\n[\s\S]*?[ \t]*<!--\/relay-->\n?/g, "");
  if (out === text || /<!--\/?relay\b/.test(out)) fail("index.html: the <!--relay--> block is missing or unmatched");
  return out;
}
// --store: help.html's web-only blocks (the Mac bridge and Tailscale setup) are cut whole
function storeHelp(text) {
  if (!STORE) return text;
  let out = text.replace(/<!--web-->\n?[\s\S]*?<!--\/web-->\n?/g, "");
  if (WEB_FIND_OFF) { // Find a game's web search is off: Help does not promise it
    const cut = out.replace(/<!--webfind-->[\s\S]*?<!--\/webfind-->/g, "");
    if (cut === out || /<!--\/?webfind-->/.test(cut)) fail(HELP_FRAGMENT + ": the <!--webfind--> parts are missing or unmatched");
    out = cut;
  }
  if (/<!--\/?web-->/.test(out)) fail(HELP_FRAGMENT + ": an unmatched <!--web--> marker");
  return out;
}

// --store: no game or maker name in anything the user can read. index.html and help.html get the wording below (every rule must
// match at least once, or the build fails: a reworded sentence must not silently stop being reworded); comment-only lines in src/
// and tools/ lose their text (line numbers stay); in tools/ (the importers) any name left in code becomes "game" and the ROM-title
// table's titles go blank; in src/ only the folder keys (albums/**/final-fantasy-i, mega-man-2, tmnt-2 ...) remain, and the app's
// tools/check-release.sh allowlists those exact tokens in those exact files, so new visible game text still fails.
// The ambiguous short names (FF1, FFX, Chrono, Kirby ...) are only matched by this store regex, not by the shared FORBIDDEN above.
const STORE_NAMES = new RegExp(FORBIDDEN.source + "|(^|[^#$0-9a-z_])ff([0-9]+| ?(i{1,3}|iv|vi{0,3}|ix|x))\\b|\\bchrono\\b|\\bkirby|\\bcontra\\b|ninja gaiden|super mario|\\bff1\\b|tetris|zophar", "i");
const STORE_HTML_REWRITES = [
  [/by studying the Final Fantasy I soundtrack,/g, "by studying chiptune soundtracks,"],
  [/\{\{sonys\}\} standard driver \(SEQ\/VAB\) and \{\{squares\}\} AKAO \(Final Fantasy VII\/VIII\/IX, Chrono Cross\)/g, "the standard SEQ/VAB driver and the AKAO format"],
  [/\{\{sonys\}\} own SEQ\/VAB driver, \{\{squares\}\} AKAO \(Final Fantasy VII\/VIII\/IX, Chrono Cross\) and \{\{squares\}\} later smds driver \(Final Fantasy Tactics, Xenogears\)/g, "the standard SEQ/VAB driver, the AKAO format and the smds format"],
  [/\{\{sonys\}\} standard driver \(SQ\/HD\/BD\) and \{\{bgmMakers\}\} own \(BGM\/WD [—-] Final Fantasy X\)/g, "the standard SQ/HD/BD driver and the maker's own BGM/WD one"],
  [/\{\{sonys\}\} stock driver \(SQ\/HD\/BD\) and \{\{bgmMakers\}\} own \(BGM\/WD [—-] Final Fantasy X\)/g, "the stock SQ/HD/BD driver and the maker's own BGM/WD one"],
  [/Super Mario Bros\. 3, Castlevania II, Contra, Kirby's Adventure, both Ninja Gaidens/g, "some {{nes}} games"],
  [/captures and FF1 songs too/g, "captures and other songs too"],
  [/\(FF1 Shop's pulse 2 swells inside each bar\)/g, "(a pulse channel's swells inside each bar)"],
  [/ — Zophar's \{\{gb\.mid\}\} Tetris is DMG-TRA-0\.gbs and DMG-TRA-1\.gbs/g, ""],
  [/the same pipeline that dumped the FF1 album runs the track/g, "the same pipeline runs the track"],
  [/ FF1 songs still load from the site — annotate one and the annotations save to your folder\./g, ""],
  [/Play the FF1 album\./g, "Play the Starters album."],
  [/Imports \u203a Mega Man 2/g, "Imports \u203a My album"],
  [/Published \u203a Final Fantasy I \u203a Battle Scene/g, "Published \u203a My album \u203a My song"],
  [/the whole Final Fantasy album as MusicXML/g, "the whole album as MusicXML"],
  [/slowing a Final Fantasy track down/g, "slowing a game track down"],
  // a stranger's own AI server: none of Josh's words (the Mac, Tailscale, Claude Code) in what the store app shows
  [/Mac offline — turn on Tailscale\. Your message will wait\./g, "AI server offline — your message will wait."],
  [/What Claude Code is doing — tap for recent/g, "What the AI is doing — tap for recent"],
  [/title="Claude Code on your Mac — the one session behind every Night Roll app"/g, 'title="The session on your AI server"'],
  [/ \(Tailscale Serve\)/g, ""],
  [/ \(on the Mac\)/g, ""],
  [/Needs the Mac bridge \(File → Settings → AI\)/g, "Needs an AI server that does this (File → Settings → AI)"],
  [/Needs the Mac bridge \(✦ AI settings\)/g, "Needs an AI server that does this (✦ AI settings)"],
  [/The split runs on the Mac \(/g, "The split runs on the AI server ("],
  [/the Mac splits it into/g, "the server splits it into"],
  [/The Mac splits it into/g, "The server splits it into"],
  [/the Mac runs one split at a time/g, "the server runs one split at a time"],
  [/stems on the Mac and make/g, "stems and make"],
  [/Everything below runs on a Mac \(or any computer\) you own; the iPad then reaches it over your private Tailscale network\./g, "Everything below runs on a computer you own."],
  [/on the Claude Code bridge the answer keeps coming/g, "on a server that keeps replies the answer keeps coming"],
  [/ on the Claude Code bridge it also tells the Mac to really start over: without this, the same long-running Claude session kept being resumed underneath a cleared-looking chat\./g, " on a server that keeps sessions it also starts that session over."],
  [/ \(the ✦ Claude tab grows fast\)/g, ""],
  [/ on the bridge and shrink it/g, " and shrink it"],
  [/aria-label="A Claude reply is ready/g, 'aria-label="An AI reply is ready'],
];
// --store, src/ask/** and src/import/stems.js: the same, for words inside "double-quoted" strings (the packager's scrub may change
// strings and comments, never code). Order matters: the specific sentences first. Every rule must match at least once.
const STORE_JS_FILES = /^src\/(ask\/[\w-]+|import\/stems)\.js$/;
const STORE_JS_REWRITES = [
  [/Mac offline — turn on Tailscale\. Your message will wait\./g, "AI server offline — your message will wait."],
  [/is Tailscale connected on this device\? \(Open the Tailscale app — it drops sometimes\.\) And is the bridge running on the Mac\?/g, "is the AI server running and reachable? On an iPad the address must be https."],
  [/ \(Tailscale Serve\)/g, ""],
  [/is this device on the tailnet\?/g, "is this device on the same network?"],
  [/the Mac's Claude Code/g, "the server's AI"],
  [/the one Claude Code session on your Mac behind Night Roll, Guitar and Tuner/g, "the AI session on your server"],
  [/the Claude Code sessions on your Mac/g, "the AI sessions on your server"],
  [/^"Claude Code "$/g, '"AI "'],
  [/Claude Code on the Mac/g, "the AI server"],
  [/Claude Code is working/g, "the AI is working"],
  [/the Mac bridge/g, "the AI server"],
  [/the Mac's/g, "the server's"],
  [/\bthe Mac\b/g, "the server"],
  [/\bthe bridge\b/g, "the server"],
  [/your Mac\b/g, "your server"],
];
const STORE_JS_HITS = STORE_JS_REWRITES.map(() => 0);
function storeJsStrings(text) { // the rewrites, inside double-quoted string literals only
  return text.replace(/"(?:[^"\\\n]|\\.)*"/g, s => { STORE_JS_REWRITES.forEach(([re, to], i) => { s = s.replace(re, () => { STORE_JS_HITS[i]++; return to; }); }); return s; });
}
const HTML_REWRITE_HITS = STORE_HTML_REWRITES.map(() => 0);
// the code part of a line: string literals and comments removed (what scrubbing must leave untouched)
const skeleton = l => /^\s*(\/\/|\/\*|\*)/.test(l) ? "" : l.replace(/"(?:[^"\\]|\\.)*"|'(?:[^'\\]|\\.)*'|`(?:[^`\\]|\\.)*`/g, '""').replace(/\s\/\/\s.*$/, "");
function scrubGameText(text, rel) {
  if (/\.html$/.test(rel)) {
    STORE_HTML_REWRITES.forEach(([re, to], i) => { text = text.replace(re, () => { HTML_REWRITE_HITS[i]++; return to; }); });
    return text;
  }
  if (!/\.m?js$/.test(rel)) return text;
  const before = text.split("\n");
  const lines = before.map(l => { const m = /^\s*(\/\/|\*)/.exec(l); if (m) return STORE_NAMES.test(l) ? m[0] : l; const t = /\s\/\/\s[^`]*$/.exec(l); return t && STORE_NAMES.test(t[0]) ? l.slice(0, t.index) : l; });
  let out = lines.join("\n");
  if (rel.startsWith("tools/")) {
    if (rel === "tools/n64/ead-usf.mjs") out = out.replace(/title: "[^"]*"/g, 'title: ""'); // the ROM-title table: labels only
    out = out.replace(new RegExp(STORE_NAMES.source, "gi"), (m, p1) => (p1 || "") + "game");
  } else {
    if (STORE_JS_FILES.test(rel)) out = storeJsStrings(out);
    out = out.replace(/Nintendo 64/g, "N64").replace(/Super Nintendo/g, "Super NES").replace(/Play the FF1 album\./g, "Play the Starters album.");
    // src/systems.js: the store search answers to the short names only, and its help says so; no maker's full name
    if (rel === "src/systems.js") out = out.replace(/\|(?:nintendo entertainment system|super nintendo|nintendo 64)\b/g, "").replace(/<b>snes<\/b> or <b>super nintendo<\/b>/g, "<b>snes</b>").replace(/Square Enix's/g, "the maker's");
  }
  const after = out.split("\n");
  after.forEach((l, i) => { if (l !== before[i] && skeleton(l) !== skeleton(before[i])) fail("store scrub changed code (not a string or comment) in " + rel + ":" + (i + 1) + ": " + before[i].trim().slice(0, 80)); });
  return out;
}

// PLAIN: the same three steps on every file of the package, after the store's own. Every reworded message must match.
const PLAIN_TOOL_REWRITES = [
  ["tools/chip-worker.mjs", "Square's PS2 sequence format (BGM/WD)", "This sequence format (BGM/WD)"],
  ["tools/nsf/nsf.mjs", '"FDS"', '"disk sound"'], ["tools/nsf/nsf.mjs", '"Namco 163"', '"N163"'], ["tools/nsf/nsf.mjs", '"Sunsoft 5B"', '"5B"'],
  ["tools/ps2/capture.mjs", "no PS2 sequence data", "no sequence data"],
  ["tools/n64/rare.mjs", "no Rare music table", "no music table"],
  ["tools/n64/notes.mjs", "(from N64 sequence,", "(from the sequence,"],
  ["tools/psx/psf.mjs", "is not PS1", "is not supported"],
  ["tools/psx/akao.mjs", '"PS1 AKAO"', '"AKAO"'], ["tools/psx/notes.mjs", '"PS1 SEQ"', '"SEQ"'], ["tools/psx/smds.mjs", '"PS1 Square smds"', '"smds"'],
];
const PLAIN_TOOL_HITS = PLAIN_TOOL_REWRITES.map(() => 0);
function plainText(text, rel) {
  if (/\.html$/.test(rel)) return text.replace(/<!--[\s\S]*?-->/g, m => namesIn(m, true).length ? "<!--" + m.replace(/[^\n]/g, "") + "-->" : m);
  if (/\.css$/.test(rel)) return text.replace(/\/\*[\s\S]*?\*\//g, m => namesIn(m).length ? "/*" + m.replace(/[^\n]/g, "") + "*/" : m);
  if (!/\.m?js$/.test(rel)) return text;
  const before = text.split("\n");
  let out = before.map(l => { const m = /^\s*(\/\/|\*)/.exec(l); if (m) return namesIn(l).length ? m[0] : l; const t = /\s\/\/\s[^`"]*$/.exec(l); return t && namesIn(t[0]).length ? l.slice(0, t.index) : l; }).join("\n");
  if (rel === "src/systems.js") out = out.replace(/\["[^"\n]*", ("[^"\n]*")\](?=,?(?:\s*\/\/.*)?$)/gm, '["", $1]');
  if (rel.startsWith("tools/")) PLAIN_TOOL_REWRITES.forEach(([file, from, to], i) => { if (rel === file && out.includes(from)) { PLAIN_TOOL_HITS[i]++; out = out.split(from).join(to); } });
  return out;
}

// 2. which albums ship
const albumsRoot = path.join(ROOT, "albums");
const shipAlbums = ALLOWED_ALBUM_DIRS.map(d => path.join(ROOT, d)).filter(existsSync);
const manifest = JSON.parse(readFileSync(path.join(albumsRoot, "manifest.json"), "utf8"));
const shipManifest = manifest.filter(a => (a.songs || []).every(s => ALLOWED_ALBUM_DIRS.some(d => s.path.startsWith(d + "/"))) && (a.songs || []).length);

if (!CHECK_ONLY) {
  rmSync(OUT, {recursive: true, force: true});
  mkdirSync(OUT, {recursive: true});
  for (const f of TOP_FILES) if (existsSync(path.join(ROOT, f))) copyFileSync(path.join(ROOT, f), path.join(OUT, f));
  for (const d of TOP_DIRS) if (existsSync(path.join(ROOT, d))) copyDir(path.join(ROOT, d), path.join(OUT, d), d === "vendor" ? [path.join(ROOT, "vendor", "ai", "bridge"), ...SOUNDFONT_SKIP] : d === "icons" ? [path.join(ROOT, "icons", "player")] : []);
  // the Retro Player wears its own icon (Spoony the bard, docs/brand/mascots/spoony/P27-1024.png, Josh 2026-11-28):
  // icons/player/ replaces the web/PWA icons by name; no other edition ships that folder
  if (PLAYER) for (const f of readdirSync(path.join(ROOT, "icons", "player"))) copyFileSync(path.join(ROOT, "icons", "player", f), path.join(OUT, "icons", f));
  writeFileSync(path.join(OUT, "src", "edition.js"), appEdition); // the one src/ file that isn't a byte-for-byte copy
  if (STORE) { // the store rewrites: the notice's address in index.html and the LICENSE files, help.html's web-only blocks
    for (const f of ["index.html", "LICENSE", "vendor/ai/LICENSE"]) if (existsSync(path.join(OUT, f))) writeFileSync(path.join(OUT, f), storeText(readFileSync(path.join(OUT, f), "utf8"), f));
    writeFileSync(path.join(OUT, "index.html"), storeIndex(readFileSync(path.join(OUT, "index.html"), "utf8")));
    if (existsSync(path.join(OUT, HELP_FRAGMENT))) writeFileSync(path.join(OUT, HELP_FRAGMENT), storeHelp(readFileSync(path.join(OUT, HELP_FRAGMENT), "utf8")));
    rmSync(path.join(OUT, "vendor", "ai", "README.md"), {force: true}); // the library's own README names its home; no page reads it
  }
  for (const m of RUNTIME) { const dst = path.join(OUT, "tools", m); mkdirSync(path.dirname(dst), {recursive: true}); copyFileSync(path.join(ROOT, "tools", m), dst); }
  if (STORE) for (const f of walk(OUT)) { const r = rel(f); if (r.startsWith("vendor/") || !/\.(html|m?js)$/.test(r)) continue; const t = readFileSync(f, "utf8"), o = scrubGameText(t, r); if (o !== t) writeFileSync(f, o); }
  if (PLAIN) {
    for (const f of walk(OUT)) { const r = rel(f); if (r.startsWith("vendor/") || !/\.(html|css|m?js)$/.test(r)) continue; const t = readFileSync(f, "utf8"), o = plainText(t, r); if (o !== t) writeFileSync(f, o); }
    PLAIN_TOOL_REWRITES.forEach(([file, from], i) => { if (!PLAIN_TOOL_HITS[i]) fail("plain names: " + file + " no longer says " + JSON.stringify(from) + " (update PLAIN_TOOL_REWRITES)"); });
  }
  if (STORE) STORE_JS_REWRITES.forEach(([re], i) => { if (!STORE_JS_HITS[i]) fail("store: the src/ wording rewrite " + re + " matched nothing (the string changed? update STORE_JS_REWRITES)"); });
  if (STORE) STORE_HTML_REWRITES.forEach(([re], i) => { if (!HTML_REWRITE_HITS[i]) fail("store: the wording rewrite " + re + " matched nothing (the sentence changed? update STORE_HTML_REWRITES)"); });
  mkdirSync(path.join(OUT, "albums"), {recursive: true});
  for (const d of shipAlbums) copyDir(d, path.join(OUT, path.relative(ROOT, d)), ["licences", ...DISCOVER_SKIP].map(p => path.join(ROOT, DISCOVER_DIR, p))); // the saved pages stay in the repo; each licence's text ships in notices/
  if (DISCOVER_SKIP.length) writeFileSync(path.join(OUT, DISCOVER_DIR, "catalogue.json"), JSON.stringify(DISCOVER_FILE, null, 1) + "\n");
  writeFileSync(path.join(OUT, "albums", "manifest.json"), JSON.stringify(shipManifest, null, 1) + "\n");
  let commit = "unknown"; try { commit = execSync("git rev-parse --short HEAD", {cwd: ROOT}).toString().trim(); } catch (err) { /* no git */ }
  writeFileSync(path.join(OUT, "BUILD.json"), JSON.stringify({edition: PLAYER ? "player" : "app", store: STORE, player: PLAYER, ...(PLAYER ? {heldSongs: HELD_SONGS, webFind: !WEB_FIND_OFF} : {}), consoleNames: !PLAIN, commit, built: new Date().toISOString(), albums: shipManifest.map(a => a.title)}, null, 2) + "\n");
}

// 3. the guard, over the OUTPUT (or a dry list in --check mode)
const files = CHECK_ONLY ? [] : walk(OUT);
for (const f of files) {
  const r = rel(f);
  if (r.startsWith("albums/") && r !== "albums/manifest.json" && !ALLOWED_ALBUM_DIRS.some(d => r.startsWith(d + "/"))) fail("album not allowed in the product: " + r);
  if (r.startsWith("tools/") ? !RUNTIME.includes(r.slice(6)) : /^(journals|handoffs|tests)\//.test(r) || /\.(ask|rollnotes)\.md$/.test(r)) fail("not a product file: " + r);
  if (r.startsWith("vendor/ai/bridge/")) fail("vendor/ai/bridge/** (Node-only) must never ship: " + r); // defense in depth — copyDir already skips it
  if (FORBIDDEN.test(r)) fail("forbidden name in path: " + r);
  // src/**/*.js is exempt from the text scan, like index.html (docs/
  // split-plan.md §4 step 0b): it's the whole app's prose-heavy source
  // (comments quoting Josh, feature names, …), the same reason index.html
  // always was — the PATH scan two lines up and the album/compositions
  // guards below still apply to it. css/** (step 16) is index.html's own
  // former <style> block, exempt for the same reason; help/help.html is its
  // former help prose and, being .html, was never in this extension list.
  if (/\.(json|md|txt|webmanifest|js|css)$/.test(r) && r !== "index.html" && !r.startsWith("vendor/") && !r.startsWith("src/") && !r.startsWith("css/")) {
    const t = readFileSync(f, "utf8");
    if (FORBIDDEN.test(t)) fail("forbidden text in " + r + ": " + t.match(FORBIDDEN)[0]);
  }
}
// --store: nothing in the output names the site, Josh's archive, his tailnet or
// the CDLC sites, and no game-audio file ships (the starters' .mid are the
// only music). Every file, every path, including src/ and index.html, which
// the game-name scan above exempts: a repo address is not prose.
if (STORE) for (const f of files) {
  const r = rel(f);
  for (const re of STORE_FORBIDDEN) if (re.test(r)) fail("store: forbidden name in path: " + r);
  if (GAME_AUDIO.test(r) && !(/\.midi?$/i.test(r) && ALLOWED_ALBUM_DIRS.some(d => r.startsWith(d + "/"))) && !ALLOWED_AUDIO_PATHS.includes(r)) fail("store: game-audio file in the output: " + r);
  if (STORE_TEXT.test(r)) {
    const t = readFileSync(f, "utf8");
    for (const re of STORE_FORBIDDEN) { const m = re.exec(t); if (m) { const line = t.slice(0, m.index).split("\n").length; fail("store: forbidden text in " + r + ":" + line + ": " + m[0]); } }
  }
  // Josh's own setup in words a stranger can read (their server is not a Mac on a tailnet, their AI is not Claude Code):
  // markup, strings and the like, never comments (HTML comments and // /* * lines may name them)
  if (/^(index\.html|help\/help\.html|src\/.*\.js|vendor\/ai\/web\/.*\.js)$/.test(r)) {
    const t = readFileSync(f, "utf8");
    const lines = (/\.html$/.test(r) ? t.replace(/<!--[\s\S]*?-->/g, m => m.replace(/[^\n]/g, "")) : t).split("\n");
    lines.forEach((l, i) => {
      if (/\.js$/.test(r)) { if (/^\s*(\/\/|\/\*|\*)/.test(l)) return; l = l.replace(/\s\/\/\s.*$/, ""); }
      const m = STORE_VOICE.exec(l);
      if (m) fail("store: Josh-specific wording in " + r + ":" + (i + 1) + ": " + m[0]);
      // the help a stranger reads names no relay (story nr#5): the relay is a dev build's setting
      const rl = r === HELP_FRAGMENT && /\brelay\b/i.exec(l);
      if (rl) fail("store: the relay is named in " + r + ":" + (i + 1) + " (wrap it in <!--web-->)");
      // index.html: no relay or pairing markup at all (ids, labels, options); only the modulepreload path may say "relay"
      const ri = r === "index.html" && !/^\s*<link rel="modulepreload"/.test(l) && /relay|rhpair|\bpairing\b/i.exec(l);
      if (ri) fail("store: the relay is named in index.html:" + (i + 1) + " (wrap it in <!--relay: ...--> ... <!--/relay-->)");
    });
  }
}
// PLAIN: no system or maker name is left in anything a person can read
if (PLAIN && !CHECK_ONLY) for (const h of scan(packageFiles(OUT), r => readFileSync(path.join(OUT, r), "utf8")).hits) fail("plain names: " + lineOf(h));
// --player: the sampled voices in the output are exactly the ones its albums name, each with the license notice beside it
if (PLAYER && !CHECK_ONLY) {
  const got = files.map(rel).filter(r => /^vendor\/soundfonts\/.*\.json$/.test(r)).sort(), want = PLAYER_VOICES.map(v => "vendor/soundfonts/" + v.file + ".json").sort();
  if (got.join() !== want.join()) fail("player: vendor/soundfonts holds " + (got.join(", ") || "nothing") + "; the bundled albums name " + (want.join(", ") || "nothing"));
  if (want.length && !existsSync(path.join(OUT, "vendor", "soundfonts", "LICENSE.md"))) fail("player: vendor/soundfonts/LICENSE.md (the samples' license notice) is not in the output");
}
for (const m of SRC.unresolved) fail("src/" + m + " is imported but does not exist");
for (const m of SRC.all) if (!SRC.reachable.includes(m)) fail("src/" + m + " exists but is not reachable from src/main.js");
// Files the library's index.js exports (transitively) are its public API for
// other apps (e.g. web/agents.js, #1644): reachable through index.js counts.
const AI_INDEX_REACH = new Set();
{ const todo = existsSync(AI_WEB_INDEX) ? [AI_WEB_INDEX] : [];
  while (todo.length) { const f = todo.pop(); if (AI_INDEX_REACH.has(f)) continue; AI_INDEX_REACH.add(f);
    for (const m of readFileSync(f, "utf8").matchAll(/(?:import|export)\s[^;]*?from\s*["'](\.[^"']+)["']/g)) { const t = path.resolve(path.dirname(f), m[1]); if (t.startsWith(AI_WEB_DIR) && existsSync(t)) todo.push(t); } } }
for (const abs of AI_WEB) if (!AI_INDEX_REACH.has(abs) && !SRC.reachableAbs.has(abs)) fail("vendor/ai/web/" + path.relative(AI_WEB_DIR, abs).split(path.sep).join("/") + " is vendored but not reachable from src/main.js (nor the library's own index.js)");
if (!CHECK_ONLY) for (const m of SRC.all) if (!existsSync(path.join(OUT, "src", m))) fail("src/" + m + " is not in the output");
// stylesheets (docs/split-plan.md §4 step 16): every <link rel="stylesheet">
// in index.html must resolve to a repo file AND a packaged one — index.html
// without css/app.css is an unstyled app, offline and in the iPad bundle alike.
if (!STYLESHEETS.length) fail("index.html links no stylesheet (css/app.css, docs/split-plan.md §4 step 16)");
if (!existsSync(path.join(ROOT, HELP_FRAGMENT))) fail("the Help sheet's body is missing from the repo: " + HELP_FRAGMENT);
else if (!CHECK_ONLY && !existsSync(path.join(OUT, HELP_FRAGMENT))) fail("the Help sheet's body is not in the output: " + HELP_FRAGMENT);
for (const href of STYLESHEETS) {
  if (!existsSync(path.join(ROOT, href))) fail("index.html links a stylesheet that does not exist: " + href);
  else if (!CHECK_ONLY && !existsSync(path.join(OUT, href))) fail("stylesheet linked by index.html is not in the output: " + href);
}
if (!CHECK_ONLY) {
  const listed = new Set(shipManifest.flatMap(a => a.songs.map(s => s.path)));
  for (const p of listed) if (!existsSync(path.join(OUT, p))) fail("manifest lists a song that is not in the output: " + p);
  for (const p of DISCOVER_SONGS) if (!existsSync(path.join(OUT, p))) fail("the Discover catalogue lists a song that is not in the output: " + p);
  for (const f of files) { const r = rel(f); if (/^albums\/.*\.midi?$/i.test(r) && !listed.has(r) && !DISCOVER_SONGS.has(r)) fail("song in the output but not in the manifest: " + r); }
}
for (const a of manifest) for (const s of a.songs || []) if (/^albums\/compositions\//.test(s.path) && shipManifest.includes(a)) fail("Josh's compositions must not ship: " + s.path);

if (problems.length) {
  console.error("SHIP GUARD FAILED:\n  " + problems.join("\n  "));
  process.exit(1);
}
const size = files.reduce((n, f) => n + statSync(f).size, 0);
console.log((CHECK_ONLY ? "ship guard: clean (check only)" : "packaged" + (PLAYER ? " (player)" : STORE ? " (store)" : "") + (PLAIN ? " (no system names)" : "") + " → " + OUT) + "\n  runtime modules: " + RUNTIME.length + "\n  albums: " + (shipManifest.map(a => a.title).join(", ") || "(none yet — add albums/starters/)") + "\n  songs: " + shipManifest.reduce((n, a) => n + a.songs.length, 0) + (CHECK_ONLY ? "" : "\n  files: " + files.length + ", " + (size / 1048576).toFixed(1) + " MB") +
  (PLAYER ? "\n  sampled voices: " + (PLAYER_VOICES.map(v => v.voice + " " + (statSync(path.join(SOUNDFONT_DIR, v.file + ".json")).size / 1048576).toFixed(1) + " MB").join(", ") || "none") : ""));
