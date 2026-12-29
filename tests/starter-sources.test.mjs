// tests/starter-sources.test.mjs — the starters come from sources that are free to use, and About says which (to-do #3914)
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { moonlightMidi, moonlightTracks } from "../tools/make-moonlight.mjs";
import { bachPreludeMidi, bachPreludeTracks } from "../tools/make-bach-prelude.mjs";
import { furEliseMidi, furEliseTracks } from "../tools/make-fur-elise.mjs";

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

const NAMES = ["C", "C#", "D", "D#", "E", "F", "F#", "G", "G#", "A", "A#", "B"], nameOf = p => NAMES[p % 12] + (Math.floor(p / 12) - 1);
const inBar = (notes, bar, ticks) => notes.filter(n => Math.floor(n.t / ticks) === bar - 1).sort((a, b) => a.t - b.t || a.p - b.p);

test("starter sources: the Prelude and Für Elise .mid are the ones made from the old prints", () => {
  assert.ok(read("albums/starters/bach-prelude-in-c.mid").equals(bachPreludeMidi()), "run node tools/make-bach-prelude.mjs");
  assert.ok(read("albums/starters/fur-elise.mid").equals(furEliseMidi()), "run node tools/make-fur-elise.mjs");
});

test("starter sources: the Prelude has 35 bars at the printed height, and the runs of bars 33 and 34 over held notes (#3921)", () => {
  const [arp, tenor, bass] = bachPreludeTracks().map(t => t[1]), BAR = 4 * 480;
  const row = (notes, bar) => inBar(notes, bar, BAR).map(n => nameOf(n.p)).join(" ");
  assert.equal(row(arp, 1), "G4 C5 E5 G4 C5 E5 G4 C5 E5 G4 C5 E5");
  assert.equal(row(bass, 1) + " " + row(tenor, 1), "C4 C4 E4 E4");
  assert.equal(row(bass, 17) + " " + row(tenor, 17), "D3 D3 F3 F3");
  assert.equal(row(bass, 18) + " " + row(tenor, 18), "G2 G2 D3 D3");
  assert.equal(row(bass, 23), "G#2 G#2", "no extra bar between 22 and 23");
  assert.equal(row(arp, 33), "F3 A3 C4 F4 C4 A3 C4 A3 F3 A3 F3 D3 F3 D3");
  assert.equal(row(arp, 34), "G4 B4 D5 F5 D5 B4 D5 B4 G4 B4 D4 F4 E4 D4");
  for (const bar of [33, 34]) assert.deepEqual([...inBar(bass, bar, BAR), ...inBar(tenor, bar, BAR)].map(n => [nameOf(n.p), n.t % BAR, n.d]),
    [["C2", 0, 1910], [bar === 33 ? "C3" : "B2", 120, 1790]]);
  assert.equal([row(bass, 35), row(tenor, 35), row(arp, 35)].join(" "), "C2 C3 E4 G4 C5");
  assert.equal(Math.max(...[...arp, ...tenor, ...bass].map(n => n.t + n.d)), 35 * BAR - 10);
});

test("starter sources: in Für Elise the left hand has its half of bars 21 to 23 (#3921)", () => {
  const bass = furEliseTracks()[1][1];
  const row = bar => inBar(bass, bar, 720).map(n => n.t % 720 / 120 + ":" + nameOf(n.p)).join(" ");
  assert.deepEqual([21, 22, 23].map(row), ["0:E2 1:E3 2:E4 5:E4", "0:E5 3:D#5 4:E5", "1:D#5 2:E5"]);
});

test("starter sources: every pitch of the Prelude's chord names sounds in its bar", async () => {
  const doc = JSON.parse(read("albums/starters/bach-prelude-in-c.rollnotes.json")), all = bachPreludeTracks().flatMap(t => t[1]);
  const PC = {C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11}, KIND = {"": [0, 4, 7], m: [0, 3, 7], 7: [0, 4, 7, 10], m7: [0, 3, 7, 10], maj7: [0, 4, 7, 11], dim7: [0, 3, 6, 9], "7sus4": [0, 5, 7, 10]};
  const pc = s => (PC[s[0]] + (s[1] === "#" ? 1 : s[1] === "b" ? 11 : 0)) % 12;
  const chords = doc.notes.filter(n => n.type === "chord");
  assert.equal(chords.length, 35);
  for (const {at: [bar], chord} of chords) {
    const [, root, kind, low] = /^([A-G][#b]?)([^/]*)(?:\/(.+))?$/.exec(chord), notes = inBar(all, bar, 1920), here = new Set(notes.map(n => n.p % 12));
    for (const i of KIND[kind]) assert.ok(here.has((pc(root) + i) % 12), `bar ${bar}: ${chord} without its note ${i}`);
    assert.equal(Math.min(...notes.map(n => n.p)) % 12, pc(low || root), `bar ${bar}: the lowest note of ${chord}`);
  }
});

test("starter sources: About names the edition, and nothing the app ships names the encoding without a licence", () => {
  const about = read("index.html").toString().replace(/\s+/g, " ");
  assert.match(about, /Moonlight Sonata was entered from its first edition \(Vienna, Gio\. Cappi, 1802; public domain\)/);
  assert.match(about, /the Prelude in C from Hans Bischoff's edition \(Leipzig, Steingräber, 1883; public domain\); Für Elise from the Breitkopf &amp; Härtel edition of 1888 \(public domain\)/);
  assert.doesNotMatch(about, /written out from its chords/);
  for (const f of ["index.html", "albums/starters/moonlight-sonata-1.rollnotes.json"]) assert.doesNotMatch(read(f).toString(), /Sapp|Humdrum|Durand/, f);
});
