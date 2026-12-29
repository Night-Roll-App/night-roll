// Writes albums/starters/bach-prelude-in-c.mid from the notes below, which were read off an old print:
//   Joh. Seb. Bach's Clavierwerke, Kritische Ausgabe von Dr. Hans Bischoff, "Das wohltemperirte Klavier", 1st part, Leipzig,
//   Steingräber, 1883, pages 8-9; scan: University of Toronto, on Wikimedia Commons, which marks it "Public domain":
//   https://commons.wikimedia.org/wiki/File:Das_wohltemperirte_Klavier._Kritische_Ausg._mit_Fingersatz_und_Vortragsbezeichnungen_versehen_von_Hans_Bischoff_(IA_31761034970749).pdf
// Compared with Bach's own fair copy (bars 1-21, the page Commons has: File:Bach-wtc1-prelude1-ms.jpg, "Public domain") and, all
// 35 bars, with Mutopia-2011/09/12-5 ("Public Domain"): the notes are the same in all three (to-do #3921).
// Where editions differ: many put a bar over G between bars 22 and 23. Bischoff prints it only in a footnote, as an
// unauthenticated bar of Schwencke's copy, so it is not here. The tie of the low C in bar 34 stands in brackets: held here.
// Run: node tools/make-bach-prelude.mjs [out.mid]   then: node tools/dump_notes.mjs albums/starters
// and give the iPad app the same .mid and .rollnotes.json (Resources/Starters; its check-release.sh lists the SHA-256).
import { PPQ, midi, writeMidi, writeStarter } from "./starter-midi.mjs";

// Bars 1-32, each bar the same figure twice: bass (a half), tenor (from the 2nd sixteenth, tied to the end of the half),
// then the three upper notes, low to high, two times over.
const FIGURES = [
  /*  1 */ "C4 E4 G4 C5 E5",
  /*  2 */ "C4 D4 A4 D5 F5",
  /*  3 */ "B3 D4 G4 D5 F5",
  /*  4 */ "C4 E4 G4 C5 E5",
  /*  5 */ "C4 E4 A4 E5 A5",
  /*  6 */ "C4 D4 F#4 A4 D5",
  /*  7 */ "B3 D4 G4 D5 G5",
  /*  8 */ "B3 C4 E4 G4 C5",
  /*  9 */ "A3 C4 E4 G4 C5",
  /* 10 */ "D3 A3 D4 F#4 C5",
  /* 11 */ "G3 B3 D4 G4 B4",
  /* 12 */ "G3 Bb3 E4 G4 C#5",
  /* 13 */ "F3 A3 D4 A4 D5",
  /* 14 */ "F3 Ab3 D4 F4 B4",
  /* 15 */ "E3 G3 C4 G4 C5",
  /* 16 */ "E3 F3 A3 C4 F4",
  /* 17 */ "D3 F3 A3 C4 F4",
  /* 18 */ "G2 D3 G3 B3 F4",
  /* 19 */ "C3 E3 G3 C4 E4",
  /* 20 */ "C3 G3 Bb3 C4 E4",
  /* 21 */ "F2 F3 A3 C4 E4",
  /* 22 */ "F#2 C3 A3 C4 Eb4",
  /* 23 */ "Ab2 F3 B3 C4 D4",
  /* 24 */ "G2 F3 G3 B3 D4",
  /* 25 */ "G2 E3 G3 C4 E4",
  /* 26 */ "G2 D3 G3 C4 F4",
  /* 27 */ "G2 D3 G3 B3 F4",
  /* 28 */ "G2 Eb3 A3 C4 F#4",
  /* 29 */ "G2 E3 G3 C4 G4",
  /* 30 */ "G2 D3 G3 C4 F4",
  /* 31 */ "G2 D3 G3 B3 F4",
  /* 32 */ "C2 C3 G3 Bb3 E4",
];
// Bars 33 and 34: bass and tenor held through the bar (the tenor again from the 2nd sixteenth), and a run from the 3rd one on.
const RUNS = [
  /* 33 */ ["C2", "C3", "F3 A3 | C4 F4 C4 A3 | C4 A3 F3 A3 | F3 D3 F3 D3"],
  /* 34 */ ["C2", "B2", "G4 B4 | D5 F5 D5 B4 | D5 B4 G4 B4 | D4 F4 E4 D4"],
];
// Bar 35: the last chord, a whole note.
const LAST = ["C2", "C3", "E4 G4 C5"];

// Ours, as before (the print has no loudness, and its "Moderato 112" is the editor's): 66 a quarter, a note let go 8 or 10 ticks
// early so a repeated one is heard again, the first note of each group a little louder.
const S = PPQ / 4, BAR = 4 * PPQ;
const VEL = {accent: 88, upper: 76, chord: 84, tenor: 80, bass: 92};

export function bachPreludeTracks() {
  const arpeggio = [], tenor = [], bass = [];
  const put = (out, t, d, p, v) => out.push({t, d: d - (d === S ? 8 : 10), p: midi(p), v});
  FIGURES.forEach((row, bar) => {
    const [b, te, ...up] = row.split(" ");
    if (up.length !== 3) throw new Error("bar " + (bar + 1) + ": not five notes");
    for (const at of [bar * BAR, bar * BAR + 8 * S]) {
      put(bass, at, 8 * S, b, VEL.bass);
      put(tenor, at + S, 7 * S, te, VEL.tenor);
      [...up, ...up].forEach((p, i) => put(arpeggio, at + (2 + i) * S, S, p, i % 3 ? VEL.upper : VEL.accent));
    }
  });
  RUNS.forEach(([b, te, run], i) => {
    const at = (32 + i) * BAR, groups = run.split(" | ").map(g => g.split(" "));
    if (groups.flat().length !== 14) throw new Error("bar " + (33 + i) + ": not 14 sixteenths");
    put(bass, at, BAR, b, VEL.bass);
    put(tenor, at + S, 15 * S, te, VEL.tenor);
    let k = 2;
    for (const g of groups) g.forEach((p, j) => put(arpeggio, at + k++ * S, S, p, j ? VEL.upper : VEL.accent));
  });
  const at = 34 * BAR, [b, te, up] = LAST;
  put(bass, at, BAR, b, VEL.bass);
  put(tenor, at, BAR, te, VEL.tenor);
  for (const p of up.split(" ")) put(arpeggio, at, BAR, p, VEL.chord);
  return [["arpeggio", arpeggio], ["tenor", tenor], ["bass", bass]];
}

export const bachPreludeMidi = () => writeMidi({meta: [4, 2, 24, 8], usq: Math.round(60e6 / 66), tracks: bachPreludeTracks()});

writeStarter(import.meta.url, "bach-prelude-in-c", bachPreludeMidi);
