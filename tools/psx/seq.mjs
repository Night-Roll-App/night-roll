// Sony SEQ / SEP reader: the PS1's MIDI-shaped sequence format -> tick-
// stamped events with a tempo map and time signatures. No emulation: the
// file IS the score. Byte layouts and the SMF differences (no meta length
// byte, running status survives meta events, note-off = velocity 0) are in
// tools/psx/RESEARCH.md §1–2. Header fields are big-endian.

export function isSEQ(buf) {
  const d = new Uint8Array(buf);
  return d.length > 0x0F && d[0] === 0x70 && d[1] === 0x51 && d[2] === 0x45 && d[3] === 0x53; // "pQES"
}

// -> {kind: "seq"|"sep", sequences: [sequence]}; a SEQ yields one sequence.
// sequence: {id, ppq, tempo, tsNum, tsDen, events, endTick, tempoMap,
//            timeSigs, loop, warnings}
export function parseSEQ(buf) {
  const d = new Uint8Array(buf);
  if (!isSEQ(d)) throw new Error("not a SEQ/SEP file (no pQES magic)");
  const u16 = o => (d[o] << 8) | d[o + 1];
  const u32 = o => ((d[o] << 24) | (d[o + 1] << 16) | (d[o + 2] << 8) | d[o + 3]) >>> 0;
  const u24 = o => (d[o] << 16) | (d[o + 1] << 8) | d[o + 2];
  // SEQ: 32-bit version 1. SEP: 16-bit version 0, then the first block's
  // 16-bit sequence ID — a SEP whose first ID is 1 would read as a SEQ; Sony's
  // tools number from 0, so the collision does not arise in practice.
  if (u32(4) === 1) {
    const seq = header(0, u16(8), u24(0x0A), d[0x0D], d[0x0E], false);
    parseScore(d, 0x0F, d.length, seq, false);
    return {kind: "seq", sequences: [seq]};
  }
  if (u16(4) !== 0) throw new Error("SEQ: unknown version " + u32(4).toString(16));
  // A SEP in a RAM image is followed by whatever the game kept after it
  // (zeros, 0x5F fill, a stray header-shaped stub), so the walk stops at the
  // first header that does not continue the block count 0, 1, 2…: same id
  // as its index, ticks per quarter, tempo and size non-zero, and the block
  // fits. The meter bytes are not tested — real blocks carry ones like 29/128.
  // A block whose score does not read is kept with `error`, not thrown: in a
  // bundle of an area's songs, the unread one may not be the one that plays.
  const sequences = [];
  let pos = 6;
  while (pos + 13 <= d.length) {
    const id = u16(pos), ppq = u16(pos + 2), tempo = u24(pos + 4), size = u32(pos + 9);
    if (id !== sequences.length || !ppq || !tempo || !size || pos + 13 + size > d.length) break;
    const seq = header(id, ppq, tempo, d[pos + 7], d[pos + 8], true);
    try { parseScore(d, pos + 13, pos + 13 + size, seq, true); }
    catch (e) { seq.error = e.message; }
    sequences.push(seq);
    pos += 13 + size;
  }
  if (!sequences.length) throw new Error("SEQ: version 0 with no sequence block (not a SEP)");
  return {kind: "sep", sequences, end: pos};
}

// A SEP block's header meter outside 1–32 over 1/2/4/8/16 is not one anyone
// wrote (Resident Evil's carry 29/128, 65/32): the default meter, the bytes
// named (the warning never names a meter — Learning mode, CLAUDE.md). SEQ
// v1 headers are left as they are — Vandal Hearts' read today with 132/4 and
// 0/1, and the gate keeps working albums byte-identical.
function header(id, ppq, tempo, tsNum, tsDenPow, sep) {
  const odd = sep && !(tsNum >= 1 && tsNum <= 32 && tsDenPow <= 4);
  const warnings = odd ? [`header meter bytes ${tsNum}, ${tsDenPow} are out of range; the default meter used`] : [];
  if (odd) { tsNum = 4; tsDenPow = 2; }
  const tsDen = 1 << tsDenPow;
  return {
    id, ppq, tempo, tsNum, tsDen,
    events: [], endTick: 0,
    tempoMap: [{tick: 0, usq: tempo}],   // microseconds per quarter
    timeSigs: [{tick: 0, num: tsNum, den: tsDen}],
    loop: null,                          // {start, end, count} ticks, CC99 20/30 + CC6
    warnings,
  };
}

// Some SEP blocks have no end-of-track: the score stops at a loop end that
// repeats forever (count 127) and the block is padded to its size with bytes
// the driver never reads, since it jumps back there. When the data runs out
// after such a loop end (one with a loop start before it), or anything after
// it does not read — a cut event, an unknown status or meta — the sequence
// ends at it; without one, a clean run-out is a warning and an error throws,
// as before. Warnings pushed after the loop end stay. SEP blocks
// only: a SEQ v1 has no size to end at (open-items, Mega Man 8 / RE2).
function parseScore(d, start, end, seq, sep) {
  let at = null; // {pos, tick, events, tempos, meters} just past the last endless loop end
  let eot = false;
  try { eot = readScore(d, start, end, seq, mark => { at = mark; }); }
  catch (e) { if (!at || !sep) throw e; }
  if (eot) return;
  if (!at || !sep) { seq.warnings.push("no end-of-sequence meta; data ran out at tick " + seq.endTick); return; }
  seq.events.length = at.events; seq.tempoMap.length = at.tempos; seq.timeSigs.length = at.meters;
  seq.endTick = at.tick;
  seq.warnings.push(`no end-of-track; ends at its loop end, ${end - at.pos} bytes after it not read`);
}

// -> true at end-of-track; false when the data runs out (endTick = last tick)
function readScore(d, start, end, seq, onEndlessLoop) {
  let pos = start, tick = 0, status = 0;
  const {events, tempoMap, timeSigs, warnings} = seq;
  let loopStart = null, loopEnd = null, loopCount = null, lastNrpn = null;
  const need = n => { if (pos + n > end) throw new Error(`SEQ: truncated at byte ${pos}`); };
  const readVL = () => {
    let v = 0, b;
    do { need(1); b = d[pos++]; v = (v * 128) + (b & 0x7F); } while (b & 0x80);
    return v;
  };
  while (pos < end) {
    tick += readVL();
    need(1);
    if (d[pos] & 0x80) status = d[pos++];
    else if (!status) throw new Error(`SEQ: data byte 0x${d[pos].toString(16)} with no running status at ${pos}`);
    if (status === 0xFF) {
      need(1);
      const type = d[pos++];
      if (type === 0x2F) { pos++; seq.endTick = tick; return true; }            // FF 2F 00
      if (type === 0x51) {                                                    // FF 51 tt tt tt
        need(3);
        tempoMap.push({tick, usq: (d[pos] << 16) | (d[pos + 1] << 8) | d[pos + 2]});
        pos += 3;
        continue;
      }
      if (type === 0x58) {                                                    // FF 58 nn dd [18 08]
        need(2);
        const num = d[pos++], den = 1 << d[pos++];
        // length undocumented: the header's rhythm is two bytes, SMF's is
        // four — take the SMF tail only when it is the conventional 24/8
        if (pos + 1 < end && d[pos] === 0x18 && d[pos + 1] === 0x08) { pos += 2; warnings.push(`4-byte time signature meta at tick ${tick}`); }
        timeSigs.push({tick, num, den});
        continue;
      }
      throw new Error(`SEQ: unknown meta 0x${type.toString(16)} at ${pos - 1}`);
    }
    const hi = status & 0xF0, ch = status & 0x0F;
    switch (hi) {
      case 0x90: { need(2); const key = d[pos++], vel = d[pos++]; events.push({tick, type: vel ? "on" : "off", ch, key, vel}); break; }
      case 0x80: { need(2); const key = d[pos++]; pos++; events.push({tick, type: "off", ch, key, vel: 0}); break; }
      case 0xA0: { need(2); events.push({tick, type: "poly", ch, key: d[pos++], value: d[pos++]}); break; }
      case 0xB0: {
        need(2);
        const ctl = d[pos++], value = d[pos++];
        events.push({tick, type: "cc", ch, ctl, value});
        if (ctl === 99) { lastNrpn = value; if (value === 20) loopStart = tick; else if (value === 30) loopEnd = tick; }
        else if (ctl === 6 && lastNrpn !== null) loopCount = value;
        if (ctl === 99 && value === 30 && loopStart !== null && (loopCount ?? 127) === 127)
          onEndlessLoop({pos, tick, events: events.length, tempos: tempoMap.length, meters: timeSigs.length});
        break;
      }
      case 0xC0: { need(1); events.push({tick, type: "program", ch, program: d[pos++]}); break; }
      case 0xD0: { need(1); events.push({tick, type: "pressure", ch, value: d[pos++]}); break; }
      case 0xE0: { need(2); const lsb = d[pos++], msb = d[pos++]; events.push({tick, type: "bend", ch, value: ((msb << 7) | lsb) - 8192}); break; }
      default: throw new Error(`SEQ: unknown status 0x${status.toString(16)} at ${pos}`);
    }
    if (loopStart !== null && loopEnd !== null && !seq.loop) seq.loop = {start: loopStart, end: loopEnd, count: loopCount ?? 127};
  }
  seq.endTick = tick;
  return false;
}

// The first "pQES" in `offsets` that parses as a SEQ/SEP -> {offset, parsed,
// skipped: [{offset, error}]} | null. The magic alone is not a SEQ: Wild
// Arms' sound data carries "pQES" before a version word ebf00101 no Sony
// tool writes; those are skipped and named, not thrown. A SEP none of whose
// blocks reads is skipped the same way (before per-block errors it threw).
export function firstSEQ(ram, offsets) {
  const skipped = [];
  for (const o of offsets) {
    try {
      const parsed = parseSEQ(ram.subarray(o));
      if (parsed.sequences.every(s => s.error)) throw new Error(`SEP: no block reads (sequence 0: ${parsed.sequences[0].error})`);
      return {offset: o, parsed, skipped};
    } catch (e) { skipped.push({offset: o, error: e.message}); }
  }
  return skipped.length ? {offset: null, parsed: null, skipped} : null;
}

// Every "pQES" in `offsets` that parses -> {read: [{offset, parsed}], skipped}
export function allSEQ(ram, offsets) {
  const read = [], skipped = [];
  for (const o of offsets) {
    const f = firstSEQ(ram, [o]);
    if (f.parsed) read.push({offset: o, parsed: f.parsed}); else skipped.push(...f.skipped);
  }
  return {read, skipped};
}

// tick -> seconds through the tempo map
export function secondsAt(seq, tick) {
  const {tempoMap, ppq} = seq;
  let sec = 0;
  for (let i = 0; i < tempoMap.length; i++) {
    const cur = tempoMap[i], next = tempoMap[i + 1];
    const to = next && next.tick < tick ? next.tick : tick;
    if (to > cur.tick) sec += (to - cur.tick) / ppq * cur.usq / 1e6;
    if (!next || next.tick >= tick) break;
  }
  return sec;
}

// tick -> {bar, beat} (both 1-based; beats are quarter notes) through the
// meter map, so a 3/4 → 4/4 change keeps bar numbers honest
export function barBeat(seq, tick) {
  const {timeSigs, ppq} = seq;
  let bar = 1;
  for (let i = 0; i < timeSigs.length; i++) {
    const cur = timeSigs[i], next = timeSigs[i + 1];
    const bpb = cur.num * 4 / cur.den;
    if (next && next.tick <= tick) { bar += Math.ceil((next.tick - cur.tick) / ppq / bpb - 1e-9); continue; }
    const beats = (tick - cur.tick) / ppq;
    const into = Math.floor(beats / bpb + 1e-9);
    return {bar: bar + into, beat: beats - into * bpb + 1, beatsPerBar: bpb};
  }
  return {bar, beat: 1, beatsPerBar: 4};
}

export const bpmOf = usq => Math.round(6e7 / usq * 100) / 100;
