#!/usr/bin/env node
// tools/brand/ear/icons.mjs — ear trainer mascot candidates E1…E4 (Josh #1656: "the animal with the best ears").
// Echo the bat already holds that slot for Tuner, so these are other famous listeners. 32×32, family rules in
// docs/brand/mascots/new-apps.md; outputs (new-apps-kit.mjs emit) in docs/brand/mascots/ear/.
//   node tools/brand/ear/icons.mjs
import { Layer, C, sym, art, arc, note, note2, emit } from "../new-apps-kit.mjs";

const list = [];
const add = (id, name, line, l) => list.push({ id, name, line, ...l.encode() });

{ // E1 barn owl: Noct (sketch #16) redrawn as the best-hearing bird
  const P = { B: "#A8743A", b: "#D9A35B", r: "#8E5A2E", w: "#F3EDE0", c: "#EDE3C8", g: "#8C96B4", p: "#E8B8A0", o: C.gold, d: C.wood, D: "#6B4426" };
  const l = art(sym([
    "", "", "",
    "..........BBBBBB",
    "........BBbbbbbb",
    ".......Bbbbbbbbb",
    "......Bbbrrrrbbb",
    ".....Bbbrwwwwrbb",
    ".....bbrwwwwwwrr",
    "....Bbrwwwwwwwww",
    "....bbrwwkkkwwww",
    "....bbrwwkkkwwww",
    "....bbrwwkkkwwww",
    "....bbrwwwwwwwwp",
    "....Bbrwwwwwwwwp",
    "....Bbbrwwwwwwww",
    "...Bbbbbrrwwwwww",
    "...Bbbbbbbrrwwww",
    "...Bbbbbbbbbrrrr",
    "...Bbbbbbbbccccc",
    "...BbbBbbbcccccc",
    "...BbbbBbcccgccc",
    "...BbbbbBccccccc",
    "...BbBbbbBccgccc",
    "....BbBbbBcccccc",
    "....BBbBbBcccccc",
    ".....BBBBBcccgcc",
    "......BBBBBccccc",
    "..........oo.o..",
    "..dddddddddddddd",
    "...DDDDDDDDDDDDD",
  ]), P);
  l.set(9, 10, C.white).set(20, 10, C.white);
  arc(l, 2, 9, 7, -1); arc(l, 29, 9, 7, 1); arc(l, 1, 8, 9, -1); arc(l, 30, 8, 9, 1);
  l.put(note(), 25, 0);
  add("E1", "Noct, barn owl", "sketch #16 Noct redrawn as a barn owl: the heart-shaped face is a dish that funnels sound to her ears; sound arcs either side, a gold note", l);
}
{ // E2 fennec fox: the biggest ears for its size
  const P = { f: "#E9BE84", F: "#B9824A", p: "#F2A7A0", c: "#F6EBD6" };
  const l = art(sym([
    ".F..............",
    ".FF.............",
    ".FfF............",
    ".FpfF...........",
    ".FppfF..........",
    ".FpppfF.........",
    ".FppppfF........",
    ".FpppppfF.......",
    ".FppppppfF......",
    ".FpppppppfF.....",
    ".FfpppppppfFFFFF",
    "..Ffppppppffffff",
    "..Fffppppfffffff",
    "...Fffffffffffff",
    "...fffffffffffff",
    "..Fffkkkffffffff",
    "..ffkkkkkfffffff",
    "..ffkkkkkfffffff",
    "..fffkkkffffffff",
    "..ccfffffffffccc",
    "..cccffffffccccc",
    "...ccccccccccckk",
    "....ccccccccccck",
    ".....ccccccccccc",
    "......cccccccccc",
    "........cccccccc",
    ".......Fffcccccc",
    "......Ffffffcccc",
    ".....Fffffffcccc",
    "....Ffffffffcccc",
    "....Ffffffffcccc",
  ]), P);
  l.set(5, 16, C.white).set(24, 16, C.white);
  l.put(note2(), 13, 0);
  add("E2", "Fennec fox", "the desert fox whose ears are a third of its body; ears up, a gold note caught between them", l);
}
{ // E3 rabbit: one ear turned toward the note
  const P = { g: "#EADFD0", G: "#B09A86", p: "#F2A7A0", w: "#FFF8EE" };
  const body = sym([
    "", "", "", "", "", "", "", "", "", "", "",
    "........Gggggggg",
    "......Ggggggggggg",
    ".....Ggggggggggg",
    "....Gggggggggggg",
    "....Gggkkggggggg",
    "....Gggkkggggggg",
    "....Gggkkggggggg",
    "....Gppggggggggp",
    ".....Ggggggggkgg",
    "......Ggggggggkk",
    "........GGgggggg",
    ".......Gggwwwwww",
    "......Gggwwwwwww",
    ".....Gggwwwwwwww",
    ".....Gggwwwwwwww",
    ".....Gggwwwwwwww",
    ".....Gggwwwwwwww",
    "...GgggggGwwwwww",
    "...GGGGGGGGGGGGG",
  ].map(r => r.slice(0, 16)));
  const l = new Layer().rows(body, { k: C.k, ...P });
  const ear = (x, y) => l.rows(["Ggppg"], P, x, y);
  for (let y = 2; y <= 11; y++) ear(19, y); // right ear straight up
  l.rows([".ggg."], P, 19, 1);
  for (let y = 2; y <= 11; y++) ear(y >= 8 ? 8 : y >= 4 ? 7 : 6, y); // left ear leaning toward the note
  l.rows([".ggg."], P, 6, 1);
  l.outline();
  l.set(7, 15, C.white).set(22, 15, C.white);
  l.put(note(), 0, 1);
  arc(l, 26, 3, 6, 1); arc(l, 28, 2, 8, 1);
  add("E3", "Rabbit", "a cream rabbit sitting up, one tall ear straight and the other leaning toward a gold note", l);
}
{ // E4 greater wax moth: the best hearing measured in any animal
  const P = { a: "#B59B7A", A: "#7E6650", c: "#E6D8BC", o: C.gold, f: "#EDE3C8", F: "#B9A27E" };
  const wing = [
    "", "", "", "", "", "", "",
    ".AA.........",
    ".AaaA.......",
    ".AacaaA.....",
    ".AaccaaaA...",
    ".AacoocaaaaA",
    ".AaacoocaaaA",
    ".AaaaccaaaaA",
    "..AaaaaaaaaA",
    "...AAaaaaaaA",
    ".....AAAaaaA",
    "....AaaaaaaA",
    "...AaaccaaaA",
    "...AacoocaaA",
    "...AaacoaaaA",
    "....AaaaaaA.",
    ".....AAaaA..",
    ".......AA...",
  ];
  const bodyCol = ["", "", "", "", "", "", "..ff", ".fff", "ffff", "fkkf", "fkkf", "ffff", "FFFF", "ffff", "FFFF", "ffff", "FFFF", "ffff", "FFFF", "ffff", "FFFF", "ffff", ".fff", ".FFF", "..ff", "..FF"];
  const ant = [".....A.A........", "......AA.A......", "........AA.A....", "..........AA.A..", "............AA..", "..............A."];
  const half = [...Array(26)].map((_, y) => {
    const r = ((wing[y] || "").padEnd(12, ".") + (bodyCol[y] || "").padStart(4, "."));
    return y < 6 ? ant[y] : r;
  });
  const l = art(sym(half), P);
  l.set(13, 9, C.white).set(17, 9, C.white).set(14, 11, C.k).set(15, 12, C.k).set(16, 12, C.k).set(17, 11, C.k);
  arc(l, 3, 0, 5, -1); arc(l, 28, 0, 5, 1); arc(l, 1, 0, 7, -1); arc(l, 30, 0, 7, 1);
  add("E4", "Greater wax moth", "the best hearing ever measured in an animal (up to 300 kHz): a fuzzy moth with feathered antennae and gold-ringed wings, sound arcs above", l);
}

emit("ear", "Ear trainer mascots", "Candidates for the ear trainer (story nr#13). Echo the bat already has the best-ears slot (Tuner), so these are other famous listeners.", list);
