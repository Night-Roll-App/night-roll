// tests/discover-catalogue.test.mjs — the one list of openly licensed music our apps offer (albums/discover/catalogue.json,
// retro-player#29 AC1, #28 AC4). The check itself is tools/discover/check.mjs; here it runs on the real list, and on a
// broken copy for each thing it refuses, so the guard itself is known to fail.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import path from "node:path";
import { namesIn } from "../tools/system-names.mjs";
import { checkCatalogue, creditScreens, readAt, DISCOVER_AT, LICENCE_RULES } from "../tools/discover/check.mjs";
import { catalogueRead, CATALOGUE_FORMAT } from "../src/platform/catalogue.js";

const DIR = "albums/discover/";
const cat = () => JSON.parse(readFileSync(DIR + "catalogue.json", "utf8"));
const disk = readAt(DISCOVER_AT);
const broken = (edit, opts = {}) => { const c = cat(); edit(c.tracks[0], c); return checkCatalogue(c, opts).join("\n"); };

test("catalogue: every track may be offered, and its credit can be read on the player's own screens", async () => {
  const c = cat();
  assert.deepEqual(checkCatalogue(c, {screen: await creditScreens(c)}), []);
  assert.equal(c.tracks.length, 38);
  assert.equal(new Set(c.tracks.map(t => t.files.notes.path)).size, c.tracks.length);
});

test("catalogue refuses: no title, composer, source or licence", () => {
  assert.match(broken(t => { t.title = " "; }), /no title/);
  assert.match(broken(t => { delete t.composer; }), /no composer/);
  assert.match(broken(t => { t.source = ""; }), /no source/);
  assert.match(broken(t => { t.source = "a forum"; }), /no source/);
  assert.match(broken(t => { delete t.licence; }), /no licence/);
});

test("catalogue refuses: a licence that forbids use in an app we sell, and any that is not on the list", () => {
  const as = l => broken((t, c) => { t.licence = l; c.licences[l] = {...c.licences["CC0-1.0"]}; });
  for (const l of ["CC-BY-NC-4.0", "CC-BY-NC-SA-4.0"]) assert.match(as(l), new RegExp("warlords-realm/city: licence " + l + " forbids use in an app we sell"));
  for (const l of ["CC-BY-SA-4.0", "GPL-3.0"]) assert.match(as(l), new RegExp("licence " + l + " forbids an app store's copy protection"));
  assert.match(as("Freeware"), /licence not on the list: Freeware/);
  // the list can not vouch for itself: what a licence allows is held in the check
  assert.match(broken((t, c) => { c.licences["CC-BY-ND-4.0"] = {name: "x", short: "x", plain: "x", version: "4.0", url: LICENCE_RULES["CC-BY-ND-4.0"].url, allows: {share: true, sell: true, change: true}}; }), /CC-BY-ND-4\.0: what it allows is not what the licence says/);
  assert.match(broken((t, c) => { delete c.licences.MIT.version; }), /licence MIT: wrong or missing name, version, link/);
});

test("catalogue refuses: a file that is missing or is not the one listed (hash), and a wrong length", () => {
  assert.match(broken(t => { t.files.notes.sha256 = "0".repeat(64); }), /wrong hash: warlords-realm\/city\.mid/);
  assert.match(broken(t => { t.files.chip.sha256 = "0".repeat(64); }), /wrong hash: warlords-realm\/warlords-realm\.nsf/);
  const one = "warlords-realm/city.mid", flip = f => { const b = disk(f); if (f !== one) return b; const x = Buffer.from(b); x[30] ^= 1; return x; };
  assert.match(broken(() => {}, {read: flip}), /wrong hash: warlords-realm\/city\.mid/, "one changed bit in the file itself");
  assert.match(broken(() => {}, {read: f => f === one ? null : disk(f)}), /notes file is missing/);
  assert.match(broken(t => { t.seconds = 0; }), /no sensible length/);
  assert.match(broken(() => {}, {seconds: () => 1}), /its length is not/);
});

test("catalogue refuses: a credit line that is missing, or can not be read on the screen", async () => {
  assert.match(broken(t => { t.credit = ""; }), /no credit line/);
  const c = cat(), t = c.tracks.find(x => x.creditAsked);
  delete t.creditAsked; // the list has the composer's words, but the page is not told to show them
  assert.deepEqual(checkCatalogue(c, {screen: await creditScreens(c)}), [t.id + ": its credit line is not on the screen: " + t.credit]);
});

test("catalogue refuses: no saved page, no quote from it with the date, no licence text", () => {
  assert.match(broken(t => { t.proof.pages = []; }), /no saved copy of its licence page/);
  assert.match(broken(t => { t.proof.pages = ["licences/not-here.html"]; }), /saved copy is missing/);
  assert.match(broken(t => { t.proof.quote = "Do what you like with it"; }), /quoted words are not on a saved copy/);
  assert.match(broken(t => { delete t.proof.read; }), /no date its licence was read on/);
  assert.match(broken(t => { t.licence = "CC0-1.0"; }), /no saved copy states CC0-1\.0/);
  assert.match(broken(t => { t.notice = "notices/not-here.txt"; }), /no licence text/);
});

test("an older app skips what it does not know and shows the rest; a list it can not read is refused whole", () => {
  const read = edit => { const c = cat(); edit(c); return catalogueRead(c, DIR); }, all = cat().tracks.length;
  assert.equal(read(() => {}).tracks.length, all);
  const more = read(c => {
    c.news = {a: 1}; c.tracks[0].mood = "calm"; c.licences.MIT.colour = "red"; // new fields: nothing happens
    c.tracks[1].machine = "holodeck"; c.tracks[2].needs = ["three-speakers"];
    c.tracks[3].licence = "CC-BY-9.0"; c.tracks[4].files = {}; c.tracks.push(null, {id: "x"});
  });
  assert.equal(more.tracks.length, all - 4);
  assert.deepEqual(more.skipped.map(s => s.why), ["machine holodeck", "needs three-speakers", "licence CC-BY-9.0", "no notes", "no id or title", "no id or title"]);
  assert.equal(read(c => { c.tracks = c.tracks.filter(t => t.set !== "pently"); }).sets.some(s => s.id === "pently"), false, "no empty set");
  assert.equal(read(c => { c.format = CATALOGUE_FORMAT + 1; }), null);
  assert.equal(catalogueRead({v: 1, sets: [], tracks: [], licences: {}}, DIR), null);
  assert.equal(catalogueRead(null, DIR), null);
});

test("discover: the files are the ones the catalogue names, and every song can sound", () => {
  const c = cat(), named = new Set(["catalogue.json"]);
  for (const t of c.tracks) { for (const f of Object.values(t.files)) named.add(f.path); named.add(t.notice); t.proof.pages.forEach(f => named.add(f)); }
  for (const s of c.sets) {
    named.add(s.id + "/album.json");
    const meta = JSON.parse(readFileSync(DIR + s.id + "/album.json", "utf8")), mine = c.tracks.filter(x => x.set === s.id);
    assert.deepEqual(Object.values(meta.songs), mine.map(t => t.title));
    for (const t of mine) {
      const base = path.basename(t.files.notes.path, ".mid");
      assert.equal(meta.songs[base], t.title);
      if (t.files.chip) { assert.ok(meta.nsf.local); assert.equal(meta.nsf.tracks[base].vault, "discover/" + t.files.chip.path); assert.equal(meta.nsf.tracks[base].n, t.files.chip.song); }
    }
  }
  const walk = d => readdirSync(d, {withFileTypes: true}).flatMap(e => e.isDirectory() ? walk(d + e.name + "/") : [d + e.name]);
  assert.deepEqual(walk(DIR).map(f => f.slice(DIR.length)).filter(f => !named.has(f)), []);
  const list = JSON.parse(readFileSync("albums/manifest.json", "utf8")).flatMap(a => a.songs.map(s => s.path));
  assert.ok(!list.some(p => p.startsWith(DIR)), "Night Roll's own song list has none of them");
});

test("discover: what ships names no game system or maker (src/systems.js holds the names)", () => {
  const files = ["catalogue.json", ...new Set(cat().tracks.map(t => t.notice)), ...cat().sets.map(s => s.id + "/album.json")];
  for (const f of files) assert.deepEqual(namesIn(readFileSync(DIR + f, "utf8"), false), [], f);
});
