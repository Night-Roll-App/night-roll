// Writes albums/starters/moonlight-sonata-1.mid from the notes below, which were read off the printed first edition:
//   L. van Beethoven, "Sonata quasi una Fantasia" op. 27 no. 2, Vienna, Gio. Cappi, 1802, plate 879, pages 2-4
//   scan: Bibliothèque nationale de France, btv1b10074465f, on Wikimedia Commons, which marks it "Public domain":
//   https://commons.wikimedia.org/wiki/File:Sonata_quasi_una_fantasia,_per_il_clavicembalo_o_piano-fente..._Opéra_27_n°_2_-_btv1b10074465f_(2_of_9).jpg
// Nothing here comes from another person's encoding (to-do #3914). Every bar was compared with the Durand edition of 1915.
// Run: node tools/make-moonlight.mjs [out.mid]   then: node tools/dump_notes.mjs albums/starters
// and give the iPad app the same .mid and .rollnotes.json (Resources/Starters; its check-release.sh lists the SHA-256).
//
// One row per bar. T: triplet eighths, "|" between beats, "xN" = that beat N times, "." a rest, "_" the note before is
// tied on, "+" sounds together. M (melody) and B (bass): pitch/beats, "." a rest, "~" tied into the next bar's same note.
// A second bass voice stands behind ";". Where the print gives a triplet note a quarter's stem of its own (bars 28-31,
// 37-40), the melody has it too, at that length.
import { writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const G4 = "./3 G#4/.75 G#4/.25";
const BARS = [
  /*  1 */ ["G#3 C#4 E4 x4", "", "C#2+C#3/4"],
  /*  2 */ ["G#3 C#4 E4 x4", "", "B1+B2/4"],
  /*  3 */ ["A3 C#4 E4 x2 | A3 D4 F#4 x2", "", "A1+A2/2 F#1+F#2/2"],
  /*  4 */ ["G#3 B#3 F#4 | G#3 C#4 E4 | G#3 C#4 D#4 | F#3 B#3 D#4", "", "G#1+G#2/2 G#1+G#2/2"],
  /*  5 */ ["E3 G#3 C#4 | G#3 C#4 E4 x3", G4, "C#2+G#2+C#3/4"],
  /*  6 */ ["G#3 D#4 F#4 x4", "G#4/3 G#4/.75 G#4/.25", "B#1+G#2+B#2/4"],
  /*  7 */ ["G#3 C#4 E4 x2 | A3 C#4 F#4 x2", "G#4/2 A4/2", "C#2+C#3/2 F#1+F#2/2"],
  /*  8 */ ["G#3 B3 E4 x2 | A3 B3 D#4 x2", "G#4/2 F#4/1 B4/1", "B1+B2/2 B1+B2/2"],
  /*  9 */ ["G#3 B3 E4 x4", "E4/1", "E2+E3/4"],
  /* 10 */ ["G3 B3 E4 x4", "./3 G4/.75 G4/.25", "E2+E3/4"],
  /* 11 */ ["G3 B3 F4 x4", "G4/3 G4/.75 G4/.25", "D2+D3/4"],
  /* 12 */ ["G3 C4 E4 x2 | G3 C#4 E4 | F#3 C#4 E4", "G4/3 F#4/1", "C2+C3/1 B1+B2/1 A#1+A#2/2"],
  /* 13 */ ["F#3 B3 D4 x2 | G3 B3 C#4 | E3 B3 C#4", "F#4/2 G4/1 E4/1", "B1+B2/2 E2/1 G2/1"],
  /* 14 */ ["F#3 B3 D4 x2 | F#3 A#3 C#4 x2", "F#4/2 F#4/2", "F#2/2 F#1+F#2/2"],
  /* 15 */ ["B3 D4 F#4 x2 | B3 D#4 F#4 x2", "B3/1 ./2 B4/1", "B1+B2/4~"],
  /* 16 */ ["B3 E4 G4 x4", "C5/3 A#4/1", "B1+B2/1 E2+E3/1 G2+G3/1 E2+E3/1"],
  /* 17 */ ["B3 D#4 F#4 x4", "B4/3 B4/1", "B1+B2/4~"],
  /* 18 */ ["B3 E4 G4 x4", "C5/3 A#4/1", "B1+B2/1 E2+E3/1 G2+G3/1 E2+E3/1"],
  /* 19 */ ["B3 D#4 F#4 x2 | B3 D4 E#4 x2", "B4/2 B4/2", "B1+B2/2 G#1+G#2/2"],
  /* 20 */ ["B3 C#4 G#4 x2 | A3 C#4 F#4 x2", "B4/2 A4/2", "E#1+E#2/2 F#1+F#2/2"],
  /* 21 */ ["G3 B3 D4 x2 | F#3 A3 D#4 x2", "G4/2 F#4/2", "B1+B2/2 B#1+B#2/2"],
  /* 22 */ ["C#3 F#3 A3 x2 | C#3 F#3 G#3 | C#3 E#3 G#3", "C#4/2 C#4/1 C#4/1", "C#2/2 C#2/2"],
  /* 23 */ ["F#3 A3 C#4 | A3 C#4 F#4 | C#4 F#4 A4 x2", "./3 C#5/.75 C#5/.25", "F#1+C#2+F#2/4"],
  /* 24 */ ["C#4 G#4 B4 x4", "C#5/3 C#5/.75 C#5/.25", "E#2+C#3+E#3/4"],
  /* 25 */ ["C#4 F#4 A4 x2 | B#3 F#4 A4 | C#4 F#4 A4", "C#5/2 B#4/1 C#5/1", "F#2+F#3/2 D#2+D#3/1 C#2+C#3/1"],
  /* 26 */ ["D#4 F#4 G#4 x4", "D#5/3 D#5/1", "B#1+G#2+B#2/3 B#1+G#2+B#2/1"],
  /* 27 */ ["E4 G#4 C#5 x2 | D#4 F#4 A4 | C#4 E4 A#4", "E5/2 D#5/1 C#5/1", "C#2+G#2+C#3/2 F#1+F#2/1 F##1+F##2/1"],
  /* 28 */ ["B#4 B#3 D#4 | G#4 B#3 D#4 | A4 B#3 D#4 | F#4 B#3 D#4", "./1 G#4/1 A4/1 F#4/1", "G#1+G#2/4"],
  /* 29 */ [". B#3 D#4 | G#3 B#3 D#4 | A3 B#3 D#4 | F#3 B#3 D#4", "./1 G#3/1 A3/1 F#3/1", "G#1+G#2/4"],
  /* 30 */ ["E3 E4 G#4 | C#5 E4 G#4 | E5 E4 G#4 | C#5 E4 G#4", "./1 C#5/1 E5/1 C#5/1", "G#1+G#2/4"],
  /* 31 */ [". E3 G#3 | C#4 E3 G#3 | E4 E3 G#3 | C#4 E3 G#3", "./1 C#4/1 E4/1 C#4/1", "G#1+G#2/4"],
  /* 32 */ ["D#3 A3 F#3 | B#3 A3 D#4 | B#3 F#4 D#4 | A4 F#4 B#4", "", "G#1+G#2/4"],
  /* 33 */ ["E3 C#4 G#3 | E4 C#4 G#4 | E4 C#5 G#4 | E5 C#5 G#4", "", "G#1+G#2/4"],
  /* 34 */ ["C#4 F##4 E4 | A#4 F##4 C#5 | A#4 E5 C#5 | F##5 E5 A#5", "", "G#1+G#2/4"],
  /* 35 */ ["F#4 B#4 A4 | D#5 B#4 F#5 | D#5 A5 F#5 | B#5 A5 D#6", "", "G#1+G#2/4~"],
  /* 36 */ ["B#5 F#5 A5 | D#5 F#5 B#4 | D#5 A4 B#4 | F#4 A4 D#4", "", "G#1+G#2/4~"],
  /* 37 */ ["F#4 B#3 D#4 | A3 B#3 F#3 | A3 D#3 F#3 | C#3 F#3 A3", "./2.3333 D#3/.6667 C#3/1", "G#1+G#2/4"],
  /* 38 */ ["B#2 F#3 G#3 | A3 G#3 F#3 | D#3 F#3 A3 | C#3 F#3 A3", "B#2/2 D#3/1 C#3/1", "G#1+G#2/4"],
  /* 39 */ ["B#2 F#3 G#3 | A3 G#3 F#3 | D3 F#3 A3 | C#3 F#3 A3", "B#2/2 D3/1 C#3/1", "G#1+G#2/4"],
  /* 40 */ ["B#2 F#3 G#3 | A3 G#3 F#3 | C#3 E3 C#4 x2", "B#2/2", "G#1+G#2/2 A1+A2/2"],
  /* 41 */ ["D#3 A3 C#4 x2 | D#3 G#3 B#3 | D#3 F#3 B#3", "", "F#1+F#2/2 G#1+G#2/2"],
  /* 42 */ ["E3 G#3 C#4 | G#3 C#4 E4 x3", G4, "C#2+G#2+C#3/4"],
  /* 43 */ ["G#3 D#4 F#4 x4", "G#4/3 G#4/.75 G#4/.25", "B#1+G#2+B#2/4"],
  /* 44 */ ["G#3 C#4 E4 x2 | A3 C#4 F#4 x2", "G#4/2 A4/2", "C#2+C#3/2 F#1+F#2/2"],
  /* 45 */ ["G#3 B3 E4 x2 | A3 B3 D#4 x2", "G#4/2 F#4/1 B4/1", "B1+B2/2 B1+B2/2"],
  /* 46 */ ["G#3 B3 E4 | B3 E4 G#4 x3", "E4/1 ./2 B4/.75 B4/.25", "E2+E3/4"],
  /* 47 */ ["B3 F#4 A4 x4", "B4/3 B4/.75 B4/.25", "D#2+D#3/4"],
  /* 48 */ ["B3 E4 G#4 x2 | B#3 F#4 G#4 | C#4 E4 G#4", "B4/2 B#4/1 C#5/1", "E2+E3/2 D#2+D#3/1 C#2+C#3/1"],
  /* 49 */ ["D#4 F#4 G#4 x2 | E4 G#4 C#5 x2", "D#5/2 E5/2", "B#1+G#2+B#2/2 C#2+G#2+C#3/2"],
  /* 50 */ ["D4 F#4 A4 x2 | B#3 F#4 G#4 x2", "D5/2 B#4/2", "F#1+F#2/2 G#1+G#2/2"],
  /* 51 */ ["C#4 E4 G#4 x2 | C#4 E#4 G#4 x2", "C#5/3 C#5/1", "C#2+C#3/4~"],
  /* 52 */ ["C#4 F#4 A4 x4", "D5/3 B#4/1", "C#2+C#3/1 F#2+F#3/1 A2+A3/1 F#2+F#3/1"],
  /* 53 */ ["C#4 E#4 G#4 x4", "C#5/3 C#5/1", "C#2+C#3/4~"],
  /* 54 */ ["C#4 F#4 A4 x4", "D5/3 B#4/1", "C#2+C#3/1 F#2+F#3/1 A2+A3/1 F#2+F#3/1"],
  /* 55 */ ["C#4 E#4 G#4 x2 | C#4 F#4 A4 x2", "C#5/2 C#5/2", "C#2+C#3/2 F#1+F#2/2"],
  /* 56 */ ["B3 F#4 A4 x3 | B3 E4 G#4", "B4/3 B4/1", "D#2+D#3/3 E2+E3/1"],
  /* 57 */ ["A3 E4 G#4 | A3 D#4 F#4 | G#3 D#4 F#4 | G#3 C#4 E4", "A4/1 A4/1 G#4/1 G#4/1", "C#2+C#3/1 D#2+D#3/1 B#1+B#2/1 C#2+C#3/1"],
  /* 58 */ ["F#3 C#4 D#4 x2 | G#3 C#4 D#4 | A3 C#4 D#4", "F#4/2 G#4/1 A4/1", "A1+A2/2 G#1+G#2/1 F#1+F#2/1"],
  /* 59 */ ["G#3 C#4 E4 x2 | F#3 B#3 D#4 x2", "G#4/2 G#4/2", "G#1+G#2/2 G#1+G#2/2"],
  /* 60 */ ["E3 G#3 C#4 | G#3 C#4 E4 x3", "C#4/1", "G#2/3 G#2/.75 G#2/.25 ; C#2/4"],
  /* 61 */ ["G#3 D#4 F#4 x4", "", "G#2/3 G#2/.75 G#2/.25 ; B#1/4"],
  /* 62 */ ["G#3 E4 C#4 | G#4 E4 C#5 | G#4 E5 C#5 | G#5 E5 C#5", "", "G#2/3 G#2/.75 G#2/.25 ; C#2/4"],
  /* 63 */ ["B#4 D#5 A4 | B#4 F#4 A4 | D#4 F#4 A3 | _ G#3 F#3", "", "G#2/3 G#2/.75 G#2/.25 ; G#1/4 ; ./3 B#3/1"],
  /* 64 */ ["E3+C#4 E4 C#4 | G#4 E4 C#5 | G#4 E5 C#5 | G#5 E5 C#5", "", "G#2/3 G#2/.75 G#2/.25 ; C#2/4"],
  /* 65 */ ["B#4 D#5 A4 | B#4 F#4 A4 | D#4 F#4 A3 | _ G#3 F#3", "", "G#2/3 G#2/.75 G#2/.25 ; G#1/4 ; ./3 B#3/1"],
  /* 66 */ ["E3+C#4 G#3 C#4 | E4 C#4 G#3 | . E3 G#3 | C#4 G#3 E3", "", "G#2/2 C#3/2 ; C#2/4~"],
  /* 67 */ [". C#3 E3 | G#3 E3 C#3 | G#2 C#3 G#2 | E2 G#2 E2", "", "G#2/2 ; C#2/2"],
  /* 68 */ ["", "./2 E3+G#3+C#4/2", "C#2/2 C#2+G#2+C#3/2"],
  /* 69 */ ["", "E3+G#3+C#4/4", "C#2+G#2+C#3/4"],
];

// ---- the MIDI file: 480 ticks a quarter, 4/4 at 54 (the print is alla breve, Adagio sostenuto), every note let go 16
// ticks early so a repeated note is heard again; the loudness of each track is ours, no edition has one ----
const PPQ = 480, GAP = 16, STEP = {C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11};
const midi = s => { const m = /^([A-G])(#{0,2})(\d)$/.exec(s); if (!m) throw new Error("not a pitch: " + s); return 12 * (+m[3] + 1) + STEP[m[1]] + m[2].length; };

export function moonlightTracks() {
  const triplets = [], melody = [], bass = [];
  let held = new Map(); // bass notes tied over the bar line: pitch → the note that goes on
  BARS.forEach(([T, M, B], bar) => {
    const at = bar * 4 * PPQ;
    const beats = T ? T.split("|").flatMap(g => { const [, notes, n] = /^\s*(.*?)(?: x(\d))?\s*$/.exec(g); return Array(+(n || 1)).fill(notes); }) : [];
    if (T && beats.length !== 4) throw new Error("bar " + (bar + 1) + ": " + beats.length + " beats of triplets");
    beats.forEach((g, b) => g.split(" ").forEach((x, i, all) => {
      if (all.length !== 3) throw new Error("bar " + (bar + 1) + " beat " + (b + 1) + ": not a triplet");
      if (x === "_") triplets.at(-1).d += PPQ / 3;
      else if (x !== ".") for (const p of x.split("+")) triplets.push({t: at + b * PPQ + i * PPQ / 3, d: PPQ / 3, p: midi(p)});
    }));
    const voice = (line, out, ties) => {
      let t = at;
      for (const w of line.trim().split(/\s+/).filter(Boolean)) {
        const [ps, n] = w.replace("~", "").split("/"), d = Math.round(+n * PPQ);
        if (ps !== ".") for (const p of ps.split("+").map(midi)) {
          const go = t === at && held.get(p);
          const note = go || {t, d: 0, p};
          note.d += d;
          if (!go) out.push(note);
          if (w.endsWith("~")) ties.set(p, note);
        }
        t += d;
      }
      if (t > at + 4 * PPQ) throw new Error("bar " + (bar + 1) + " is too long");
    };
    voice(M, melody, new Map());
    const ties = new Map();
    for (const line of B.split(";")) voice(line, bass, ties);
    held = ties;
  });
  return [["triplets", triplets, 48], ["melody", melody, 70], ["bass", bass, 56]];
}

export function moonlightMidi() {
  const vlq = n => { const out = [n & 127]; while (n >>= 7) out.unshift(n & 127 | 128); return out; };
  const track = bytes => [0x4d, 0x54, 0x72, 0x6b, ...[24, 16, 8, 0].map(s => bytes.length >> s & 255), ...bytes];
  const name = s => [0, 0xff, 3, s.length, ...Buffer.from(s)], END = [0, 0xff, 0x2f, 0];
  const usq = Math.round(60e6 / 54);
  const chunks = [track([...name("tempo"), 0, 0xff, 0x51, 3, usq >> 16, usq >> 8 & 255, usq & 255, 0, 0xff, 0x58, 4, 4, 2, 24, 8, ...END])];
  for (const [title, notes, vel] of moonlightTracks()) {
    const ev = notes.flatMap(n => [[n.t, 1, n.p], [n.t + n.d - GAP, 0, n.p]]).sort((a, b) => a[0] - b[0] || a[1] - b[1] || a[2] - b[2]);
    let last = 0;
    chunks.push(track([...name(title), ...ev.flatMap(([t, on, p]) => { const d = t - last; last = t; return [...vlq(d), on ? 0x90 : 0x80, p, on ? vel : 0]; }), ...END]));
  }
  return Buffer.from([0x4d, 0x54, 0x68, 0x64, 0, 0, 0, 6, 0, 1, 0, chunks.length, PPQ >> 8, PPQ & 255, ...chunks.flat()]);
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const out = process.argv[2] || path.join(path.dirname(path.dirname(fileURLToPath(import.meta.url))), "albums/starters/moonlight-sonata-1.mid");
  const b = moonlightMidi();
  writeFileSync(out, b);
  console.log(out + ": " + b.length + " bytes");
}
