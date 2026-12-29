// The .mid writer the starters' makers share (make-moonlight, make-bach-prelude, make-fur-elise): 480 ticks a quarter, one track
// with tempo and meter, then one per voice. A note is {t, d, p, v}: start and sounding length in ticks, MIDI pitch, velocity.
import { writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

export const PPQ = 480;
const STEP = {C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11};
export const midi = s => {
  const m = /^([A-G])(#{0,2}|b)(\d)$/.exec(s);
  if (!m) throw new Error("not a pitch: " + s);
  return 12 * (+m[3] + 1) + STEP[m[1]] + (m[2] === "b" ? -1 : m[2].length);
};

// meta: the four data bytes of the time signature; usq: microseconds a quarter; tracks: [[name, notes], …]
export function writeMidi({meta, usq, tracks}) {
  const vlq = n => { const out = [n & 127]; while (n >>= 7) out.unshift(n & 127 | 128); return out; };
  const track = bytes => [0x4d, 0x54, 0x72, 0x6b, ...[24, 16, 8, 0].map(s => bytes.length >> s & 255), ...bytes];
  const name = s => [0, 0xff, 3, s.length, ...Buffer.from(s)], END = [0, 0xff, 0x2f, 0];
  const chunks = [track([...name("tempo"), 0, 0xff, 0x51, 3, usq >> 16, usq >> 8 & 255, usq & 255, 0, 0xff, 0x58, 4, ...meta, ...END])];
  for (const [title, notes] of tracks) {
    const ev = notes.flatMap(n => [[n.t, 1, n.p, n.v], [n.t + n.d, 0, n.p, 0]]).sort((a, b) => a[0] - b[0] || a[1] - b[1] || a[2] - b[2]);
    let last = 0;
    chunks.push(track([...name(title), ...ev.flatMap(([t, on, p, v]) => { const d = t - last; last = t; return [...vlq(d), on ? 0x90 : 0x80, p, v]; }), ...END]));
  }
  return Buffer.from([0x4d, 0x54, 0x68, 0x64, 0, 0, 0, 6, 0, 1, 0, chunks.length, PPQ >> 8, PPQ & 255, ...chunks.flat()]);
}

// run by hand (`url` = the maker's import.meta.url): writes the starter, or the file named on the command line
export function writeStarter(url, song, make) {
  if (process.argv[1] !== fileURLToPath(url)) return;
  const out = process.argv[2] || path.join(path.dirname(path.dirname(fileURLToPath(url))), "albums/starters", song + ".mid");
  const b = make();
  writeFileSync(out, b);
  console.log(out + ": " + b.length + " bytes");
}
