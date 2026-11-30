// The register stream our NES and Game Boy players read, one byte at a time:
//   $00-$7F r v   write v to the chip register base + r ($4000 / $FF00)
//   $80-$FE       wait (b - $7F) frames: 1..127 PLAY calls, then go on
//   $FF           jump to the song's loop point
// A song is its setup writes, frames 0..endFrames-1 of writes and waits with
// the loop point at frame loopFrame (the intro before it plays once), and
// the last wait landing exactly on endFrames, so every pass after the first
// is the same length (what the capture's loop scan looks for).
export function encodeStream(setup, events, endFrames, loopFrame = 0) {
  const loopFrames = endFrames;
  const out = [];
  const put = ([r, v]) => { if (r < 0 || r > 0x7F || v < 0 || v > 0xFF) throw new Error("bad write " + r + "," + v); out.push(r, v); };
  const wait = n => { while (n > 0) { const k = Math.min(n, 127); out.push(0x7F + k); n -= k; } };
  setup.forEach(put);
  let loopOff = loopFrame === 0 ? out.length : -1;
  const byFrame = new Map();
  for (const e of events) {
    if (e.f < 0 || e.f >= loopFrames) throw new Error("write at frame " + e.f + " outside 0.." + (loopFrames - 1));
    if (!byFrame.has(e.f)) byFrame.set(e.f, []);
    byFrame.get(e.f).push(e);
  }
  let cur = 0;
  for (const f of [...byFrame.keys()].sort((a, b) => a - b)) {
    if (loopOff < 0 && f >= loopFrame) { wait(loopFrame - cur); cur = loopFrame; loopOff = out.length; }
    wait(f - cur); cur = f;
    for (const e of byFrame.get(f).sort((a, b) => a.seq - b.seq)) e.w.forEach(put);
  }
  if (loopOff < 0) { wait(loopFrame - cur); cur = loopFrame; loopOff = out.length; }
  wait(loopFrames - cur);
  out.push(0xFF);
  return {bytes: out, loopOff};
}

// a line of notes in seconds as frames: start/end rounded, at least one frame
// long, ending no later than the frame before the loop (the last wait needs one)
export function toFrames(line, frameSec, loopFrames) {
  const out = [];
  for (const n of line) {
    const s = Math.round(n.start / frameSec);
    let e = Math.min(Math.round(n.end / frameSec), loopFrames - 1);
    if (s >= loopFrames - 1) continue;
    if (e <= s) e = s + 1;
    out.push({...n, s, e});
  }
  for (let i = 0; i + 1 < out.length; i++) if (out[i].e > out[i + 1].s) out[i].e = out[i + 1].s;
  return out.filter(n => n.e > n.s);
}

// .m3u line text: a comma inside a field is escaped, a " - " would split it
export const m3uField = s => String(s).replace(/ - /g, " – ").replace(/,/g, "\\,");
export const m3uTime = sec => { const t = Math.round(sec); return Math.floor(t / 60) + ":" + String(t % 60).padStart(2, "0"); };
