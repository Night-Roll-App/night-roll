// tests/discover-catalogue.test.mjs — the music that ships in the Retro Player's Discover tab (retro-player#28 AC4):
// every track has a maker, a source, an allowed licence, a date, the licence's text and a saved copy of the page that
// states it; no file sits in albums/discover/ that the catalogue does not name. checkCatalogue is run on broken copies too,
// so the guard itself is known to fail.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync, existsSync, statSync } from "node:fs";
import path from "node:path";
import { namesIn } from "../tools/system-names.mjs";

const DIR = "albums/discover/";
const ALLOWED = ["CC0-1.0", "CC-BY-4.0", "MIT"]; // never NC, ND or SA
const says = {"CC0-1.0": /CC0/i, "CC-BY-4.0": /creative commons attribution 4\.0|CC[- ]BY/i, "MIT": /permission is hereby granted, free of charge/i};
const cat = () => JSON.parse(readFileSync(DIR + "catalogue.json", "utf8"));
const filled = v => typeof v === "string" && v.trim() !== "";

function checkCatalogue(c, has = f => existsSync(DIR + f) && statSync(DIR + f).size > 0, read = f => readFileSync(DIR + f, "utf8")) {
  const bad = [];
  for (const t of c.tracks) {
    const say = m => bad.push((t.title || t.path) + ": " + m), set = c.sets.find(s => s.id === t.set);
    if (!filled(t.title)) say("no title");
    if (!filled(t.maker) && !filled(set && set.maker)) say("no maker");
    if (!filled(t.source) || !/^https?:\/\/\S+$/.test(t.source)) say("no source");
    if (!/^\d{4}-\d\d-\d\d$/.test(t.got || "")) say("no date");
    if (!filled(t.changes)) say("does not say what we changed");
    if (!ALLOWED.includes(t.licence) || !c.licences[t.licence]) say("licence not on the list: " + t.licence);
    if (!filled(t.notice) || !has(t.notice)) say("no licence text");
    const copies = Array.isArray(t.copies) ? t.copies : [];
    if (!copies.length) say("no saved copy of its licence page");
    for (const f of copies) if (!has(f)) say("the saved copy is missing: " + f);
    if (says[t.licence] && copies.length && copies.every(has) && !copies.some(f => says[t.licence].test(read(f)))) say("no saved copy states " + t.licence);
  }
  return bad;
}

test("discover: every track has its maker, source, allowed licence, date, licence text and saved page", () => {
  const c = cat();
  assert.deepEqual(checkCatalogue(c), []);
  assert.ok(c.tracks.length >= 10 && c.tracks.length <= 20, c.tracks.length + " tracks");
  assert.equal(new Set(c.tracks.map(t => t.path)).size, c.tracks.length);
  assert.ok(c.tracks.some(t => t.path === c.start), "Start here is one of them");
});

test("discover: the check fails on a missing copy, maker, source or licence, and on a licence that is not on the list", () => {
  const broken = (edit, has) => { const c = cat(); edit(c.tracks[0], c); return checkCatalogue(c, has).join("\n"); };
  assert.match(broken(t => { t.copies = []; }), /no saved copy/);
  assert.match(broken(t => { t.copies = ["licences/not-here.html"]; }), /saved copy is missing/);
  assert.match(broken((t, c) => { delete t.maker; c.sets.forEach(s => { delete s.maker; }); }), /no maker/);
  assert.match(broken(t => { t.source = ""; }), /no source/);
  assert.match(broken(t => { delete t.licence; }), /not on the list/);
  for (const l of ["CC-BY-NC-4.0", "CC-BY-SA-4.0", "CC-BY-ND-4.0", "GPL-3.0"]) assert.match(broken((t, c) => { t.licence = l; c.licences[l] = {}; }), /not on the list/);
  assert.match(broken(t => { t.licence = t.licence === "MIT" ? "CC0-1.0" : "MIT"; }), /no saved copy states/);
});

test("discover: the files are the ones the catalogue names, and every song can sound", () => {
  const c = cat(), named = new Set(["catalogue.json"]);
  for (const t of c.tracks) { for (const f of [t.path, t.file].filter(Boolean)) { assert.ok(f.startsWith(DIR) && existsSync(f), f); named.add(f.slice(DIR.length)); } named.add(t.notice); t.copies.forEach(f => named.add(f)); }
  for (const s of c.sets) {
    named.add(s.id + "/album.json");
    const meta = JSON.parse(readFileSync(DIR + s.id + "/album.json", "utf8"));
    for (const t of c.tracks.filter(x => x.set === s.id)) {
      const base = path.basename(t.path, ".mid");
      assert.equal(meta.songs[base], t.title);
      if (t.file) { assert.ok(meta.nsf.local); assert.equal("albums/" + meta.nsf.tracks[base].vault, t.file); }
    }
  }
  const walk = d => readdirSync(d, {withFileTypes: true}).flatMap(e => e.isDirectory() ? walk(d + e.name + "/") : [d + e.name]);
  const extra = walk(DIR).map(f => f.slice(DIR.length)).filter(f => !named.has(f) && !(f.endsWith(".rollnotes.json") && named.has(f.replace(".rollnotes.json", ".mid"))));
  assert.deepEqual(extra, []);
  const list = JSON.parse(readFileSync("albums/manifest.json", "utf8")).flatMap(a => a.songs.map(s => s.path));
  assert.ok(!list.some(p => p.startsWith(DIR)), "Night Roll's own song list has none of them");
});

test("discover: what ships names no game system or maker (src/systems.js holds the names)", () => {
  const files = ["catalogue.json", ...new Set(cat().tracks.map(t => t.notice)), ...cat().sets.map(s => s.id + "/album.json")];
  for (const f of files) assert.deepEqual(namesIn(readFileSync(DIR + f, "utf8"), false), [], f);
});
