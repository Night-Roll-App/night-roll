// Writes albums/starters/fur-elise.mid (the A section) from the notes below, which were read off an old print:
//   Beethoven's Werke, Leipzig, Breitkopf & Härtel, 1888, Serie 25 No. 298, page 1; scan on Wikimedia Commons, which marks it "Public domain":
//   https://commons.wikimedia.org/wiki/File:IMSLP51818-PMLP14377-Beethoven_Werke_Breitkopf_Serie_25_No_298_WoO_59_Fuer_Elise.pdf
// Compared with Mutopia-2015/08/18-931 ("Public Domain"): the same notes. The first print (Nohl, 1867, also on Commons) differs in
// slips only: no sharp on the D of score bar 15, and D4 for the melody's E4 in score bar 21 (to-do #3921).
// Run: node tools/make-fur-elise.mjs [out.mid]   then: node tools/dump_notes.mjs albums/starters
// and give the iPad app the same .mid and .rollnotes.json (Resources/Starters; its check-release.sh lists the SHA-256).
import { PPQ, midi, writeMidi, writeStarter } from "./starter-midi.mjs";

// One row per bar: right hand / left hand, each in sixteenths. "." a rest, "_" the note before is held on.
const E_DIS = "E5 D#5 E5 B4 D5 C5 /", I = "A4 _ . C4 E4 A4 / A2 E3 A3", V = "B4 _ . E4 G#4 B4 / E2 E3 G#3";
const BACK = "C5 _ . E4 E5 D#5 / A2 E3 A3", CLOSE = "B4 _ . E4 C5 B4 / E2 E3 G#3";
const BARS = [
  /*  1 */ ". . . . E5 D#5 /", // the pickup
  /*  2 */ E_DIS, I, V, BACK, E_DIS, I, CLOSE,
  /*  9 */ "A4 _ _ _ E5 D#5 / A2 E3 A3", // first ending, then the repeat's pickup
  /* 10 */ E_DIS, I, V, BACK, E_DIS, I, CLOSE,
  /* 17 */ "A4 _ . B4 C5 D5 / A2 E3 A3", // second ending
  /* 18 */ "E5 _ _ G4 F5 E5 / C3 G3 C4",
  /* 19 */ "D5 _ _ F4 E5 D5 / G2 G3 B3",
  /* 20 */ "C5 _ _ E4 D5 C5 / A2 E3 A3",
  /* 21 */ "B4 _ . E4 E5 . / E2 E3 E4 . . E4",
  /* 22 */ ". E5 E6 . . D#5 / E5 . . D#5 E5 .",
  /* 23 */ "E5 _ . D#5 E5 D#5 / . D#5 E5",
  /* 24 */ E_DIS, I, V, BACK, E_DIS, I, CLOSE,
  /* 31 */ "A4 _ / A2 E3 A3",
];

// Ours, as before: 76 a quarter, a note sounds 92 % of its length, melody 76 and bass 56 loud.
const S = PPQ / 4;
export function furEliseTracks() {
  const hands = [[], []];
  BARS.forEach((row, bar) => row.split("/").forEach((hand, h) => {
    const notes = hand.trim().split(/\s+/).filter(Boolean);
    if (notes.length > 6) throw new Error("bar " + (bar + 1) + " is too long");
    notes.forEach((p, i) => {
      if (p === "_") hands[h].at(-1).d += S;
      else if (p !== ".") hands[h].push({t: (bar * 6 + i) * S, d: S, p: midi(p), v: h ? 56 : 76});
    });
  }));
  return [["melody", hands[0]], ["bass", hands[1]]].map(([name, notes]) => [name, notes.map(n => ({...n, d: Math.round(n.d * 0.92)}))]);
}

export const furEliseMidi = () => writeMidi({meta: [3, 3, 24, 8], usq: Math.round(60e6 / 76), tracks: furEliseTracks()});

writeStarter(import.meta.url, "fur-elise", furEliseMidi);
