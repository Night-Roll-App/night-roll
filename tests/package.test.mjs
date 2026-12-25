// tests/package.test.mjs — the product build: index.html changes by exactly the
// EDITION line, only starter albums ship, the manifest matches the output, no
// game names anywhere, and the ship guard fails loudly when something slips.
import test from "node:test";
import assert from "node:assert/strict";
import {spawnSync} from "node:child_process";
import {readFileSync, existsSync, readdirSync, statSync, mkdirSync, writeFileSync, rmSync} from "node:fs";
import {mkdtempSync} from "node:fs";
import {tmpdir} from "node:os";
import path from "node:path";
import {createApp, appSource} from "./harness.mjs";

const root = path.dirname(new URL("./", import.meta.url).pathname.replace(/\/$/, ""));
const tool = path.join(root, "tools", "package.mjs");
const walk = (d, out = []) => { for (const e of readdirSync(d)) { const f = path.join(d, e); if (statSync(f).isDirectory()) walk(f, out); else out.push(f); } return out; };

test("package: builds the app edition into a temp dir with only starter albums and a matching manifest", () => {
  const out = mkdtempSync(path.join(tmpdir(), "nr-pkg-"));
  const r = spawnSync(process.execPath, [tool, "--out", out], {encoding: "utf8"});
  assert.equal(r.status, 0, r.stderr + r.stdout);
  // index.html itself carries no EDITION line any more (docs/split-plan.md
  // §4 step 0b moved it to src/edition.js) — it should be byte-identical to
  // the repo's, full stop.
  const idx = readFileSync(path.join(out, "index.html"), "utf8"), idxRepo = readFileSync(path.join(root, "index.html"), "utf8");
  assert.equal(idx, idxRepo, "index.html is copied byte-for-byte (EDITION moved out of it)");
  const edition = readFileSync(path.join(out, "src", "edition.js"), "utf8"), editionRepo = readFileSync(path.join(root, "src", "edition.js"), "utf8");
  assert.ok(edition.includes('export const EDITION = "app";') && !edition.includes('export const EDITION = "web";'));
  const a = editionRepo.split("\n"), b = edition.split("\n");
  assert.equal(a.length, b.length);
  assert.equal(a.filter((l, i) => l !== b[i]).length, 1, "exactly one line differs");
  for (const f of ["sw.js", "app.webmanifest", "404.html", "LICENSE", "vendor/vexflow.js", "icons/icon-512.png", "albums/manifest.json", "BUILD.json",
                   "src/edition.js", "src/devtools.js", "src/main.js", "src/wire.js", "src/session/boot.js", "src/package.json",
                   "css/app.css" /* docs/split-plan.md §4 step 16: the stylesheet index.html links ships byte-for-byte */,
                   "help/help.html" /* docs/plans/2026-10-04-help-out.md: the Help sheet's body, fetched at runtime */]) assert.ok(existsSync(path.join(out, f)), f);
  assert.equal(readFileSync(path.join(out, "css/app.css"), "utf8"), readFileSync(path.join(root, "css/app.css"), "utf8"), "css/app.css is copied byte-for-byte");
  assert.equal(readFileSync(path.join(out, "help/help.html"), "utf8"), readFileSync(path.join(root, "help/help.html"), "utf8"), "help/help.html is copied byte-for-byte");
  assert.ok(!existsSync(path.join(out, "src/app.js")), "src/app.js is gone (docs/split-phase2-plan.md step 13)");
  const files = walk(out).map(f => path.relative(out, f));
  assert.ok(!files.some(f => /final-fantasy|mega-man|tmnt|compositions/.test(f)), "no game albums or compositions in the output");
  const manifest = JSON.parse(readFileSync(path.join(out, "albums", "manifest.json"), "utf8"));
  // the Starters and Night Roll's own three albums (tools/demo-albums/bundle.mjs), nothing else
  const OURS = ["albums/starters/", "albums/originals/lantern-keep/", "albums/originals/pocket-tides/", "albums/originals/glass-meridian/"];
  for (const al of manifest) for (const s of al.songs) { assert.ok(OURS.some(d => s.path.startsWith(d)), s.path); assert.ok(existsSync(path.join(out, s.path)), s.path); }
  assert.deepEqual(manifest.map(al => al.title).sort(), ["Glass Meridian", "Lantern Keep", "Pocket Tides", "Starters"]);
  assert.deepEqual(files.filter(f => f.startsWith("albums/")).map(f => f.split("/").slice(0, -1).join("/") + "/").filter((d, i, l) => d !== "albums/" && l.indexOf(d) === i).sort(), OURS.slice().sort(), "no other album folder");
  assert.ok(!files.some(f => /^albums\/.*\.md$/.test(f)), "no journals/analysis docs");
  // the browser-side modules ship (Josh, 2026-09-27, in the app: "Importing a module script failed"); the node-only scripts beside them do not
  for (const f of ["tools/archive-worker.mjs", "tools/rar-solid.mjs", "vendor/libarchive/libarchive.js", "vendor/libarchive/libarchive.wasm", "vendor/libarchive/LICENSES.md", "src/import/archive.js", "tools/chip-worker.mjs", "tools/capture-worker.mjs", "tools/worker-load.mjs", "src/audio/capcore.js", "src/import/capwork.js", "tools/nsf/nsf.mjs", "tools/nsf/cpu6502.mjs", "tools/spc/spc.mjs", "tools/spc/apu-render.mjs", "tools/gbs/cpu-sm83.mjs", "tools/psx/psf.mjs", "tools/n64/usf.mjs"])
    assert.ok(existsSync(path.join(out, f)), f + " should ship");
  // every module the page's CHIPS table names ships — the worker imports them by name at run time (2026-09-28:
  // sounding/note-preview were missing and every console render on the iPad fell back to the synth). The CHIPS
  // table is JS, so it lives in src/ now (docs/split-plan.md §4 step 0b moved it out of index.html;
  // docs/split-phase2-plan.md step 2 moved it again, src/app.js -> src/audio/chip.js) — appSource()
  // (tests/harness.mjs §3.3) is the whole src/ tree concatenated, not just app.js, for exactly this reason.
  const named = new Set();
  for (const m of appSource(root).matchAll(/\b(?:files|shared):\s*\[([^\]]*)\]/g)) for (const q of m[1].matchAll(/"\??([\w/-]+)"/g)) named.add("tools/" + q[1] + ".mjs");
  assert.ok(named.has("tools/sounding.mjs") && named.has("tools/note-preview.mjs") && named.size > 20, "the CHIPS lists were read");
  for (const f of named) if (existsSync(path.join(root, f))) assert.ok(existsSync(path.join(out, f)), f + " is named in CHIPS and should ship");
  assert.ok(!files.some(f => /^tools\/(package|dump_notes|claude-bridge|at|span)\.mjs$|^tools\/nsf\/(dump|dump-all|make-test-nsf)\.mjs$/.test(f)), "no node-only tools in the output");
  rmSync(out, {recursive: true, force: true});
});

test("package: the packaged output boots (docs/split-plan.md §4 step 0b — this is the iPad bundle's own module graph, proven in the vm harness before a real device ever sees it)", async () => {
  const out = mkdtempSync(path.join(tmpdir(), "nr-pkg-"));
  const r = spawnSync(process.execPath, [tool, "--out", out], {encoding: "utf8"});
  assert.equal(r.status, 0, r.stderr + r.stdout);
  const app = await createApp({root: out});
  assert.equal(app.run("EDITION"), "app", "the packaged build really is the app edition");
  assert.equal(app.run("typeof loadSong"), "function", "the app's own module graph evaluated");
  rmSync(out, {recursive: true, force: true});
});

test("package: the ship guard refuses a forbidden album planted in the output", () => {
  const out = mkdtempSync(path.join(tmpdir(), "nr-pkg-"));
  // build once (clean), then plant a game file and re-run the guard over that output via a wrapper module
  let r = spawnSync(process.execPath, [tool, "--out", out], {encoding: "utf8"});
  assert.equal(r.status, 0, r.stderr);
  mkdirSync(path.join(out, "albums", "final-fantasy-i"), {recursive: true});
  writeFileSync(path.join(out, "albums", "final-fantasy-i", "x.mid"), "MThd");
  // the packager rebuilds from scratch, so the plant must be caught by the guard's forbidden-path test on a rebuild
  // that copies it in: emulate by running the guard logic through --check on the source tree (clean) and asserting
  // the planted path would be rejected by the same regex
  const src = readFileSync(tool, "utf8");
  const m = src.match(/const FORBIDDEN = (\/.*\/i);/);
  const re = eval(m[1]);
  assert.ok(re.test("albums/final-fantasy-i/x.mid"));
  assert.ok(re.test("This is Mega Man 2"));
  assert.ok(!re.test("albums/starters/bach-prelude-in-c.mid"));
  rmSync(out, {recursive: true, force: true});
  r = spawnSync(process.execPath, [tool, "--check"], {encoding: "utf8"});
  assert.equal(r.status, 0, r.stderr);
  assert.match(r.stdout, /ship guard: clean/);
});

test("package --store: the TestFlight bundle names no repo, no site, no archive, no tailnet; only the starters' .mid ship (Josh #998)", () => {
  const out = mkdtempSync(path.join(tmpdir(), "nr-pkg-store-"));
  const r = spawnSync(process.execPath, [tool, "--store", "--out", out], {encoding: "utf8"});
  assert.equal(r.status, 0, r.stderr + r.stdout);
  assert.match(r.stdout, /packaged \(store\)/);
  const edition = readFileSync(path.join(out, "src", "edition.js"), "utf8");
  assert.ok(edition.includes('export const EDITION = "app";'));
  const SITE = ["SITE_REPO", "SITE_NSF_REPO", "SITE_URL", "SITE_HOME", "SITE_OLD_OWNER"];
  for (const k of SITE) assert.ok(edition.includes("export const " + k + ' = "";'), k + " is blank in the store build");
  const editionRepo = readFileSync(path.join(root, "src", "edition.js"), "utf8");
  for (const k of SITE) assert.match(editionRepo, new RegExp("^export const " + k + ' = "[^"]+";$', "m"), k + " is set on the web");
  assert.equal(editionRepo.split("\n").length, edition.split("\n").length);
  const changed = editionRepo.split("\n").filter((l, i) => l !== edition.split("\n")[i]).map(l => (l.match(/^export const (\w+) = /) || [, l])[1]);
  assert.deepEqual(changed.sort(), ["EDITION", "SIMPLE_AI", "WEB_FIND", ...SITE].sort(), "EDITION, the five SITE_ lines, SIMPLE_AI and WEB_FIND differ, nothing else");
  // to-do #3075: no store build opens a web search for a game he does not have, until the owner decides
  assert.ok(edition.includes("export const WEB_FIND = false;"), "WEB_FIND is off in the store build");
  // story nr#5: the store build's Settings → AI is the simple one (no relay), the switch set by this build
  assert.ok(edition.includes("export const SIMPLE_AI = true;"), "SIMPLE_AI is on in the store build");
  assert.ok(editionRepo.includes("export const SIMPLE_AI = false;"), "SIMPLE_AI is off on the web");
  // the web-only help blocks are cut whole, the rest of the help is intact
  const help = readFileSync(path.join(out, "help", "help.html"), "utf8");
  assert.ok(!/<!--\/?web-->/.test(help) && !/tailscale serve|npm run bridge/.test(help), "the Mac bridge / Tailscale setup is gone");
  assert.ok(help.includes("Data locations"), "the rest of the help is still there");
  assert.doesNotMatch(help.replace(/<!--[\s\S]*?-->/g, ""), /\brelay\b/i, "the store help names no relay (story nr#5)");
  assert.ok(readFileSync(path.join(root, "help", "help.html"), "utf8").includes("<!--web-->"), "the repo's help marks its web-only blocks");
  // index.html: exactly the license comment changed
  const idxText = readFileSync(path.join(out, "index.html"), "utf8"), idxRepoText = readFileSync(path.join(root, "index.html"), "utf8");
  // nr#1535: the relay/road/pairing rows are cut from the store's index.html, not just hidden; the dev one keeps them
  assert.ok(/<!--relay:[^>]*-->[\s\S]*cfgairelayrow[\s\S]*cfgairoadrow[\s\S]*<!--\/relay-->/.test(idxRepoText), "the repo's index.html marks its relay block");
  assert.doesNotMatch(idxText.replace(/<!--[\s\S]*?-->/g, "").replace(/<link rel="modulepreload"[^>]*>/g, ""), /relay|rhpair|\bpairing\b|Tailscale/i, "the store's index.html names no relay, pairing or Tailscale");
  const idx = idxText.split("\n"), idxRepo = idxRepoText.replace(/[ \t]*<!--relay:[^>]*-->\n[\s\S]*?[ \t]*<!--\/relay-->\n?/, "").split("\n");
  const diff = idxRepo.map((l, i) => l !== idx[i] ? i : -1).filter(i => i >= 0);
  assert.ok(diff.some(i => idxRepo[i].includes("Required Notice")), "the required-notice comment line differs");
  assert.ok(diff.length <= 30, "besides the notice, only the few reworded game-name and AI-wording sentences differ (" + diff.length + ")");
  assert.ok(!existsSync(path.join(out, "vendor", "ai", "README.md")));
  assert.equal(JSON.parse(readFileSync(path.join(out, "BUILD.json"), "utf8")).store, true);
  // nothing anywhere names the site, Josh's archive, his tailnet or the CDLC sites; the starters are the only music
  const bad = /github\.com\/Night-Roll-App|Night-Roll-App\/|joshcough\/|night-roll-app\.github\.io|nsf-archive|raw\.githubusercontent\.com\/[\w.-]+\/[\w.-]+\/|\bts\.net\b|tail136602|100\.73\.|customsforge|[Rr]ocksmith/;
  const files = walk(out).map(f => path.relative(out, f));
  for (const f of files) {
    assert.ok(!bad.test(f), "path: " + f);
    if (/\.(html|js|mjs|json|md|txt|css|webmanifest)$|^[^.]+$/.test(path.basename(f))) {
      const m = bad.exec(readFileSync(path.join(out, f), "utf8"));
      assert.equal(m, null, f + " mentions " + (m && m[0]));
    }
    if (/\.(nsf|spc|psf|minipsf|usf|gbs|vgm|psarc|wem|midi?)$/i.test(f)) assert.ok(/^albums\/(starters|originals\/(lantern-keep|pocket-tides|glass-meridian))\/[^/]+\.mid$/.test(f), "music outside the starters and Night Roll's own albums, or a console file: " + f);
  }
  // the guard's own regexes fire on what they must and not on a URL built from a typed repo
  const src = readFileSync(tool, "utf8");
  const res = eval(src.match(/const STORE_FORBIDDEN = (\[[\s\S]*?\]);/)[1]);
  for (const s of ["github.com/Night-Roll-App/night-roll", "night-roll-app.github.io", "Night-Roll-App/nsf-archive", "like Night-Roll-App/night-roll", "joshcough/night-roll", "https://raw.githubusercontent.com/joshcough/night-roll/main/", "x.tail136602.ts.net", "100.73.74.71", "customsforge", "Rocksmith"])
    assert.ok(res.some(re => re.test(s)), "should be forbidden: " + s);
  for (const s of ['"https://raw.githubusercontent.com/" + r + "/main"', "raw.githubusercontent.com/<owner>/<repo>/<branch>", "tests.network"])
    assert.ok(!res.some(re => re.test(s)), "should be allowed: " + s);
  rmSync(out, {recursive: true, force: true});
});

test("package (no --store): Josh's own iPad build keeps the site's repos and links", () => {
  const out = mkdtempSync(path.join(tmpdir(), "nr-pkg-"));
  const r = spawnSync(process.execPath, [tool, "--out", out], {encoding: "utf8"});
  assert.equal(r.status, 0, r.stderr + r.stdout);
  const edition = readFileSync(path.join(out, "src", "edition.js"), "utf8");
  assert.match(edition, /^export const SITE_REPO = "Night-Roll-App\/night-roll";$/m);
  assert.ok(readFileSync(path.join(out, "help", "help.html"), "utf8").includes("<!--web-->"));
  assert.ok(edition.includes("export const SIMPLE_AI = false;"), "Josh's own build keeps every AI setting, the relay too (story nr#5 AC3)");
  assert.match(readFileSync(path.join(out, "help", "help.html"), "utf8"), /The Mac away from home \(the relay\)/);
  assert.equal(JSON.parse(readFileSync(path.join(out, "BUILD.json"), "utf8")).store, false);
  rmSync(out, {recursive: true, force: true});
});

test("package --store: help and index name no game (FF1, Chrono, Mario ...) and every wording rewrite matched", () => {
  const out = mkdtempSync(path.join(tmpdir(), "nr-pkg-store-names-"));
  const r = spawnSync(process.execPath, [tool, "--store", "--out", out], {encoding: "utf8"});
  assert.equal(r.status, 0, r.stderr + r.stdout);   // a rewrite that matched nothing fails the build
  const names = /final[-_ ]?fantasy|mega[-_ ]?man|tmnt|nintendo|castlevania|zelda|metroid|\bff1\b|tetris|zophar|(^|[^#$0-9a-z_])ff([0-9]+| ?(i{1,3}|iv|vi{0,3}|ix|x))\b|\bchrono\b|\bkirby|\bcontra\b|ninja gaiden|super mario|sony's|square's/i;
  for (const f of ["index.html", "help/help.html"]) assert.doesNotMatch(readFileSync(path.join(out, f), "utf8"), names, f + " names a game or maker in the store bundle");
  assert.doesNotMatch(readFileSync(path.join(out, "tools/n64/ead-usf.mjs"), "utf8"), /Super Mario|Zelda|GoldenEye/, "the ROM-title table is blank in the store build");
});

test("package --store: the AI words are generic (no Mac / Tailscale / Claude Code); the web and Josh's app builds keep theirs", () => {
  const out = mkdtempSync(path.join(tmpdir(), "nr-pkg-store-voice-"));
  const r = spawnSync(process.execPath, [tool, "--store", "--out", out], {encoding: "utf8"});
  assert.equal(r.status, 0, r.stderr + r.stdout);
  const idx = readFileSync(path.join(out, "index.html"), "utf8"), help = readFileSync(path.join(out, "help/help.html"), "utf8");
  assert.match(idx, /id="askoffline"[^>]*>AI server offline — your message will wait\./);
  assert.match(idx, /id="asknowstrip"[^>]*aria-label="What the AI is doing — tap for recent"/);
  assert.match(readFileSync(path.join(out, "src/ask/host.js"), "utf8"), /offline: "AI server offline — your message will wait\."/);
  assert.match(readFileSync(path.join(out, "src/ask/backend.js"), "utf8"), /is the AI server running and reachable\? On an iPad the address must be https/);
  assert.match(readFileSync(path.join(out, "src/ask/bridge.js"), "utf8"), /"AI " \+ askStatusLine\(\)/);
  for (const [f, t] of [["index.html", idx], ["help/help.html", help]]) assert.doesNotMatch(t.replace(/<!--[\s\S]*?-->/g, ""), /Tailscale|Claude Code|Mac offline/, f);
  // the site and Josh's iPad build keep the originals
  const srcHost = readFileSync(path.join(root, "src/ask/host.js"), "utf8");
  assert.match(srcHost, /Mac offline — turn on Tailscale/);
  assert.match(readFileSync(path.join(root, "index.html"), "utf8"), /Mac offline — turn on Tailscale/);
  const app = mkdtempSync(path.join(tmpdir(), "nr-pkg-app-voice-"));
  assert.equal(spawnSync(process.execPath, [tool, "--out", app], {encoding: "utf8"}).status, 0);
  assert.match(readFileSync(path.join(app, "src/ask/host.js"), "utf8"), /Mac offline — turn on Tailscale/);
  assert.match(readFileSync(path.join(app, "help/help.html"), "utf8"), /Claude Code/);
});
