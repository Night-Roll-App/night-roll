// tests/starter-sources.test.mjs — the starters come from sources that are free to use, and About says which (to-do #3914)
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { moonlightMidi, moonlightTracks } from "../tools/make-moonlight.mjs";

const read = p => readFileSync(new URL("../" + p, import.meta.url));

test("starter sources: the Moonlight .mid is the one made from the 1802 print", () => {
  assert.ok(read("albums/starters/moonlight-sonata-1.mid").equals(moonlightMidi()), "run node tools/make-moonlight.mjs");
});

test("starter sources: Moonlight has 69 bars, and no note runs into the same note after it", () => {
  const tracks = moonlightTracks(), BAR = 4 * 480;
  assert.deepEqual(tracks.map(t => t[0]), ["triplets", "melody", "bass"]);
  for (const [name, notes] of tracks) {
    const end = new Map();
    for (const n of [...notes].sort((a, b) => a.t - b.t)) {
      assert.ok(n.t >= (end.get(n.p) || 0), `${name}: pitch ${n.p} in bar ${Math.floor(n.t / BAR) + 1} starts while it still sounds`);
      end.set(n.p, n.t + n.d);
    }
  }
  assert.equal(Math.max(...tracks.flatMap(t => t[1].map(n => n.t + n.d))), 69 * BAR);
  // the A of bars 63 and 65 is tied from beat 3 into beat 4 in the print
  for (const bar of [63, 65]) assert.deepEqual(tracks[0][1].filter(n => n.p === 57 && Math.floor(n.t / BAR) === bar - 1).map(n => [n.t % BAR, n.d]), [[1280, 320]]);
});

test("starter sources: About names the edition, and nothing the app ships names the encoding without a licence", () => {
  const about = read("index.html").toString().replace(/\s+/g, " ");
  assert.match(about, /Moonlight Sonata was entered from its first edition \(Vienna, Gio\. Cappi, 1802; public domain\)/);
  for (const f of ["index.html", "albums/starters/moonlight-sonata-1.rollnotes.json"]) assert.doesNotMatch(read(f).toString(), /Sapp|Humdrum|Durand/, f);
});
