// tests/discover-store.test.mjs — songs held back from store builds (a track's `store` field in albums/discover/catalogue.json,
// tools/discover/store.mjs): the check asks for the field, a --player package leaves the held songs out and the owner's own
// dev install (--held-songs) keeps them, Discover is right without them, and a store bundle that holds one is refused.
import test from "node:test";
import assert from "node:assert/strict";
import { copyFileSync, existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { spawnSync } from "node:child_process";
import { tmpdir } from "node:os";
import path from "node:path";
import { createApp } from "./harness.mjs";
import { checkCatalogue, creditScreens } from "../tools/discover/check.mjs";
import { catalogueForStore, checkBundle, heldBack, heldPaths } from "../tools/discover/store.mjs";
import { catalogueRead } from "../src/platform/catalogue.js";

const cat = () => JSON.parse(readFileSync("albums/discover/catalogue.json", "utf8"));
const HELD = cat().tracks.filter(heldBack), SHIPS = cat().tracks.filter(t => !heldBack(t));
const broken = edit => { const c = cat(); edit(c.tracks.find(t => t.licence === "CC-BY-4.0"), c); return checkCatalogue(c).join("\n"); };
function pack(t, ...extra) {
  const out = mkdtempSync(path.join(tmpdir(), "nr-held-"));
  t.after(() => rmSync(out, {recursive: true, force: true}));
  const r = spawnSync(process.execPath, ["tools/package.mjs", "--player", "--out", out, ...extra], {encoding: "utf8"});
  assert.equal(r.status, 0, r.stderr + r.stdout);
  return {out, list: JSON.parse(readFileSync(path.join(out, "albums/discover/catalogue.json"), "utf8")), build: JSON.parse(readFileSync(path.join(out, "BUILD.json"), "utf8"))};
}

test("the check: a licence that forbids copy protection must say whether a store build may carry the song, and why", () => {
  assert.equal(broken(() => {}), "");
  assert.match(broken(t => { delete t.store; }), /does not say whether a store build may carry it, and why: CC-BY-4\.0/);
  assert.match(broken(t => { t.store = {ships: false}; }), /does not say whether/, "no reason");
  assert.match(broken(t => { t.store = {ships: "no", why: "x"}; }), /does not say whether/, "not a yes or a no");
  assert.match(broken(t => { t.store = {ships: true, why: "The composer's written yes."}; }), /only a part of its set is held back/);
  assert.equal(broken((t, c) => { for (const x of c.tracks) if (x.set === t.set) x.store = {ships: true, why: "The composer's written yes."}; }), "", "a yes with its reason may ship");
  assert.match(broken((t, c) => { c.start = t.id; }), /the start track is held back from store builds/);
});

test("the store list: every CC BY song is held, nothing else is, and nothing is left of them", () => {
  const c = cat(), kept = catalogueForStore(c);
  assert.deepEqual(HELD.map(t => t.id), c.tracks.filter(t => /^CC-BY/.test(t.licence)).map(t => t.id));
  assert.deepEqual([c.tracks.length, kept.tracks.length, HELD.length], [38, 33, 5]);
  assert.deepEqual(heldPaths(c), ["tobu-tobu-girl", "notices/cc-by-4.0.txt"]);
  assert.doesNotMatch(JSON.stringify(kept), /tobu|potato-tan|CC-BY-4\.0/i);
  assert.deepEqual(kept.tracks.map(t => t.licence).filter((l, i, a) => a.indexOf(l) === i).sort(), Object.keys(kept.licences).sort());
  assert.equal(c.tracks.length, 38, "the repo's list is not touched");
});

test("the free songs with the store list: their count, systems, composers, start song and credits", async () => {
  const kept = catalogueForStore(cat()), app = await createApp({edition: "player"}), J = e => JSON.parse(app.run("JSON.stringify(" + e + ")"));
  assert.deepEqual(checkCatalogue(kept, {screen: await creditScreens(kept)}), [], "every credit can be read");
  app.context.__cat = JSON.stringify(kept);
  app.run("discoverCatalogueSet(JSON.parse(__cat)); S.CATALOG = {}; var __b = document.createElement('div'); S.discover.page = 'list'; renderCredits(__b); discoverTryOne(__b)");
  const words = e => typeof e === "string" ? e : e ? [e.textContent || e.text, ...(e.children || []).map(words)].filter(Boolean).join("\n") : "";
  const page = words(app.context.__b);
  assert.equal(app.run("discoverTracks().length"), 33);
  assert.match(page, /Try one now\s+City/);
  assert.doesNotMatch(page, /potato-tan|Tobu/);
  const shelves = J("discoverBySystem().map(g => g.tracks.length)");
  assert.ok(shelves.every(n => n > 0)); assert.equal(shelves.reduce((a, b) => a + b, 0), 33);
  assert.equal(J("discoverBySystem().some(g => g.tracks.some(t => t.machine === 'game-boy'))"), false, "no empty shelf where they stood");
  assert.equal(J("discoverByMaker().length"), new Set(SHIPS.map(t => t.composer)).size);
  assert.equal(J("discoverStart().path"), catalogueRead(kept, "albums/discover/").start);
});

test("package --player leaves them out; a bundle that holds one is refused", t => {
  const {out, list, build} = pack(t), c = cat();
  assert.deepEqual(list, catalogueForStore(c));
  assert.equal(build.heldSongs, false);
  assert.equal(build.webFind, false, "Find a game's web search is off in a store build"); assert.match(readFileSync(path.join(out, "src/edition.js"), "utf8"), /^export const WEB_FIND = false;$/m);
  assert.doesNotMatch(readFileSync(path.join(out, "help/help.html"), "utf8"), /webfind|Search the web/, "nor does its Help promise one");
  for (const p of heldPaths(c)) assert.ok(!existsSync(path.join(out, "albums/discover", p)), p);
  assert.deepEqual(checkBundle(c, out), []);
  // the file alone, under another name and outside Discover: found by its bytes
  const stray = path.join(out, "albums/starters/other-name.mid");
  copyFileSync("albums/discover/" + HELD[0].files.notes.path, stray);
  assert.match(checkBundle(c, out).join("\n"), new RegExp("held back from store builds is in the bundle: " + HELD[0].id + " \\(albums/starters/other-name\\.mid\\)"));
  rmSync(stray);
  // in the list alone
  const at = path.join(out, "albums/discover/catalogue.json");
  writeFileSync(at, JSON.stringify({...list, tracks: list.tracks.concat(HELD[1])}));
  assert.match(checkBundle(c, out).join("\n"), new RegExp("held back from store builds is in the Discover list: " + HELD[1].id));
  writeFileSync(at, JSON.stringify({...list, tracks: list.tracks.slice(1)}));
  assert.match(checkBundle(c, out).join("\n"), new RegExp("missing from the bundle's Discover list: " + list.tracks[0].id));
  writeFileSync(at, JSON.stringify(list));
  // the command that retro-player's check-release.sh runs
  const run = () => spawnSync(process.execPath, ["tools/discover/store.mjs", out, "--allowed"], {encoding: "utf8"});
  const ok = run(); assert.equal(ok.status, 0, ok.stderr);
  assert.equal(ok.stdout.trim().split("\n").filter(l => / albums\/discover\/\S+\.mid$/.test(l)).length, 33);
  copyFileSync("albums/discover/" + HELD[0].files.chip.path, stray);
  const no = run(); assert.equal(no.status, 1); assert.equal(no.stdout, ""); assert.match(no.stderr, /held back from store builds/);
});

test("package --player --held-songs keeps them, says so in BUILD.json, and is not a store bundle", t => {
  const {out, list, build} = pack(t, "--held-songs");
  assert.deepEqual(list, cat());
  assert.equal(build.heldSongs, true);
  assert.equal(build.webFind, true); assert.match(readFileSync(path.join(out, "src/edition.js"), "utf8"), /^export const WEB_FIND = true;$/m);
  for (const x of HELD) for (const f of Object.values(x.files)) assert.ok(existsSync(path.join(out, "albums/discover", f.path)), f.path);
  assert.equal(checkBundle(cat(), out).filter(l => /is in the Discover list/.test(l)).length, HELD.length);
});
