// tools/rar-solid.mjs — a SOLID RAR 4 (the usual .rsn from snesmusic.org) read in plain JavaScript, for
// tools/archive-worker.mjs (story retro-player#15 AC5). libarchive refuses every file header flagged solid ("RAR solid
// archive support unavailable", every version through its master in 2026-12), so a solid RAR 4 never reaches it.
// Each file after the first in a solid set continues the one before it (same window, same Huffman tables, same PPM
// model), so the files are decoded in order, in one pass, into one flat buffer: no seeking, nothing skipped.
// Covers RAR 3.x compression (unpack version 29 and 36: LZ, PPMd var.H, and the six standard filters) and stored
// files; anything else (RAR 1.5/2.0 compression, volumes, encrypted headers) is refused with a code.
// Ported from rardecode (Go, Copyright (c) 2015 Nicholas Waples, BSD 2-Clause; github.com/nwaples/rardecode v2.4.6)
// and, for the PPM model, Ppmd7.c (PPMd var.H, Dmitry Shkarin and Igor Pavlov, public domain; as in libarchive
// 3.7.7). No UnRAR code. Licence texts: vendor/libarchive/LICENSES.md.
//
//   solidRar4(bytes) → null when the bytes are not a RAR 4 with a solid file in it (libarchive reads those), else
//                      {entries: [{path, size, file, enc}], extract(want, onFile, onBlock)}
//   extract(want: Set of paths, onFile(path, bytes), onBlock(n)) decodes up to the last wanted file; each file's bytes
//   are checked against the CRC32 in its header. Throws {code: "damaged" | "password" | "memory", message}.

const fail = (message, code = "damaged") => Object.assign(new Error(message), {code});

const CRC_TABLE = (() => {
  const t = new Uint32Array(256);
  for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xEDB88320 ^ (c >>> 1) : c >>> 1; t[n] = c >>> 0; }
  return t;
})();
export function crc32(b) {
  let c = 0xFFFFFFFF;
  for (let i = 0; i < b.length; i++) c = CRC_TABLE[(c ^ b[i]) & 0xFF] ^ (c >>> 8);
  return (c ^ 0xFFFFFFFF) >>> 0;
}

// ---------- headers ----------

const SIG4 = [0x52, 0x61, 0x72, 0x21, 0x1A, 0x07, 0x00];
const MHD_VOLUME = 0x01, MHD_PASSWORD = 0x80;
const FHD_SPLIT = 0x03, FHD_PASSWORD = 0x04, FHD_SOLID = 0x10, FHD_DIRECTORY = 0xE0, FHD_LARGE = 0x100, FHD_UNICODE = 0x200;
const LONG_BLOCK = 0x8000, FILE_HEAD = 0x74, MAIN_HEAD = 0x73, ENDARC_HEAD = 0x7B;

// a RAR 4 "encoded" Unicode name: the plain name, a 0, then a high byte and 2-bit opcodes (the RAR 3 technote)
function unicodeName(b) {
  const zero = b.indexOf(0);
  if (zero < 0) return new TextDecoder().decode(b); // the whole name is UTF-8
  const plain = b.subarray(0, zero), enc = b.subarray(zero + 1), out = [];
  let p = 0, high = enc[p++] | 0, flags = 0, bits = 0;
  while (p < enc.length) {
    if (!bits) { flags = enc[p++]; bits = 8; if (p > enc.length) break; }
    bits -= 2;
    const op = flags >> bits & 3;
    if (op === 0) { if (p >= enc.length) break; out.push(enc[p++]); }
    else if (op === 1) { if (p >= enc.length) break; out.push(enc[p++] | high << 8); }
    else if (op === 2) { if (p + 1 >= enc.length) break; out.push(enc[p] | enc[p + 1] << 8); p += 2; }
    else {
      if (p >= enc.length) break;
      let n = enc[p++];
      if (n & 0x80) { const add = enc[p++] | 0; for (n = (n & 0x7F) + 2; n > 0 && out.length < plain.length; n--) out.push((plain[out.length] + add & 0xFF) | high << 8); }
      else for (n += 2; n > 0 && out.length < plain.length; n--) out.push(plain[out.length]);
    }
  }
  return String.fromCharCode(...out);
}
function plainName(b) {
  try { return new TextDecoder("utf-8", {fatal: true}).decode(b); } catch (err) { return new TextDecoder("latin1").decode(b); }
}

// → {entries} for a RAR 4 holding a solid file; null for anything libarchive should read
export function readRar4Headers(b) {
  if (b.length < 7 + 7 || SIG4.some((x, i) => b[i] !== x)) return null;
  const dv = new DataView(b.buffer, b.byteOffset, b.byteLength), entries = [];
  let solid = false, mainFlags = 0;
  for (let p = 7; p + 7 <= b.length; ) {
    const type = b[p + 2], flags = dv.getUint16(p + 3, true), size = dv.getUint16(p + 5, true);
    if (size < 7) break;
    if (type === MAIN_HEAD) mainFlags = flags;
    if (type === ENDARC_HEAD) break;
    let add = 0;
    if (type === FILE_HEAD) {
      if (p + 32 > b.length) break;
      let pack = dv.getUint32(p + 7, true), unp = dv.getUint32(p + 11, true), at = p + 32;
      if (flags & FHD_LARGE) { pack += dv.getUint32(p + 32, true) * 0x100000000; unp += dv.getUint32(p + 36, true) * 0x100000000; at += 8; }
      const nameLen = dv.getUint16(p + 26, true), raw = b.subarray(at, Math.min(at + nameLen, b.length));
      const name = (flags & FHD_UNICODE ? unicodeName(raw) : plainName(raw)).replace(/\\/g, "/");
      entries.push({
        name, flags, pack, unp, crc: dv.getUint32(p + 16, true), unpVer: b[p + 24], method: b[p + 25],
        data: p + size, dir: (flags & FHD_DIRECTORY) === FHD_DIRECTORY,
      });
      if (flags & FHD_SOLID) solid = true;
      add = pack;
    } else if (flags & LONG_BLOCK) add = dv.getUint32(p + 7, true);
    p += size + add;
  }
  if (!solid || mainFlags & (MHD_VOLUME | MHD_PASSWORD)) return null;
  return {entries};
}

// ---------- bits ----------

class Bits {
  constructor(b) { this.b = b; this.pos = 0; this.end = b.length * 8; }
  at(i) { return i < this.b.length ? this.b[i] : 0; } // past the end reads zeros; over() says when that went too far
  peek16() { const i = Math.floor(this.pos / 8); return ((this.at(i) << 16 | this.at(i + 1) << 8 | this.at(i + 2)) >>> (8 - (this.pos & 7))) & 0xFFFF; }
  bits(n) { if (!n) return 0; const v = this.peek16() >>> (16 - n); this.pos += n; return v; }
  align() { this.pos += (8 - (this.pos & 7)) & 7; }
  over() { return this.pos > this.end + 64 * 8; }
  // RAR 3 VM number (2-bit size prefix)
  u32() {
    const n = this.bits(2);
    if (n === 0) return this.bits(4);
    if (n === 1) { const v = this.bits(4); return v === 0 ? (0xFFFFFF00 | this.bits(8)) >>> 0 : v << 4 | this.bits(4); }
    if (n === 2) return this.bits(16);
    return (this.bits(16) * 0x10000 + this.bits(16)) >>> 0;
  }
}

// ---------- Huffman ----------

function huffman(lengths) {
  const n = lengths.length, count = new Uint32Array(16), limit = new Uint32Array(16), pos = new Uint32Array(16), sym = new Uint16Array(n);
  for (let i = 0; i < n; i++) if (lengths[i]) count[lengths[i]]++;
  for (let i = 1; i <= 15; i++) { limit[i] = limit[i - 1] + (count[i] << (15 - i)); pos[i] = pos[i - 1] + count[i - 1]; }
  const fill = pos.slice();
  for (let i = 0; i < n; i++) if (lengths[i]) sym[fill[lengths[i]]++] = i;
  return {limit, pos, sym, n};
}
function readSym(h, br) {
  const v = br.peek16() >>> 1;
  let bits = 1;
  while (bits < 15 && v >= h.limit[bits]) bits++;
  br.pos += bits;
  const i = h.pos[bits] + ((v - h.limit[bits - 1]) >>> (15 - bits));
  if (i >= h.n) throw fail("Huffman decode failed");
  return h.sym[i];
}

// ---------- PPMd var.H (Ppmd7) with RAR's range coder ----------

const UNIT = 12, MAX_FREQ = 124, BIN_SCALE = 1 << 14, PERIOD_BITS = 7, NUM_INDEXES = 38;
const INIT_BIN_ESC = [0x3CDD, 0x1F3F, 0x59BF, 0x48F3, 0x64A1, 0x5ABC, 0x6632, 0x6051];
const EXP_ESCAPE = [25, 14, 9, 7, 5, 5, 4, 4, 4, 3, 3, 3, 2, 2, 2, 2];
const I2U = new Uint8Array(NUM_INDEXES), U2I_ = new Uint8Array(128), NS2INDX = new Uint8Array(256), NS2BSINDX = new Uint8Array(256), HB2FLAG = new Uint8Array(256);
{
  for (let i = 0, k = 0; i < NUM_INDEXES; i++) { let step = i >= 12 ? 4 : (i >> 2) + 1; do { U2I_[k++] = i; } while (--step); I2U[i] = k; }
  NS2BSINDX[0] = 0; NS2BSINDX[1] = 2; NS2BSINDX.fill(4, 2, 11); NS2BSINDX.fill(6, 11);
  let i = 0;
  for (; i < 3; i++) NS2INDX[i] = i;
  for (let m = i, k = 1; i < 256; i++) { NS2INDX[i] = m; if (--k === 0) k = ++m - 2; }
  HB2FLAG.fill(8, 0x40);
}
const U2I = nu => U2I_[nu - 1];

// exported for tests/archive-worker.test.mjs, which checks the model on a 7-Zip PPMd stream (the same var.H model
// with 7-Zip's range coder): rcInit, threshold, decode and decodeBit are the only coder-specific methods
export class Ppmd7 {
  constructor(readByte) {
    this.readByte = readByte;
    this.size = 0; this.mem = null;
    this.freeList = new Uint32Array(NUM_INDEXES);
    this.binSumm = new Uint16Array(128 * 64);
    this.seeSumm = new Uint16Array(25 * 16 + 1); this.seeShift = new Uint8Array(25 * 16 + 1); this.seeCount = new Uint8Array(25 * 16 + 1);
    this.mask = new Int8Array(256); this.ps = new Uint32Array(256);
    this.initEsc = 0; this.hiBitsFlag = 0;
  }
  alloc(size) {
    if (this.mem && this.size === size) return;
    this.align = 4 - (size & 3);
    try { this.mem = new Uint8Array(this.align + size + UNIT); } catch (err) { throw fail("no room for the PPM model (" + size + " bytes)", "memory"); }
    this.dv = new DataView(this.mem.buffer);
    this.size = size;
  }
  // memory: a context is NumStats u16, SummFreq u16, Stats u32, Suffix u32; a state is Symbol, Freq, Successor u32
  // (unaligned); a context with one state keeps it at +2
  u16(o) { return this.dv.getUint16(o, true); } s16(o, v) { this.dv.setUint16(o, v, true); }
  u32(o) { return this.dv.getUint32(o, true); } s32(o, v) { this.dv.setUint32(o, v >>> 0, true); }
  ns(c) { return this.u16(c); } sum(c) { return this.u16(c + 2); } stats(c) { return this.u32(c + 4); } suffix(c) { return this.u32(c + 8); }
  sym(s) { return this.mem[s]; } freq(s) { return this.mem[s + 1]; } succ(s) { return this.u32(s + 2); }
  setFreq(s, v) { this.mem[s + 1] = v; } setSucc(s, v) { this.s32(s + 2, v); }
  copyState(d, s) { this.mem.copyWithin(d, s, s + 6); }
  swap(a, b) { const t = this.mem.slice(a, a + 6); this.mem.copyWithin(a, b, b + 6); this.mem.set(t, b); }

  insertNode(node, i) { this.s32(node, this.freeList[i]); this.freeList[i] = node; }
  removeNode(i) { const node = this.freeList[i]; this.freeList[i] = this.u32(node); return node; }
  splitBlock(ptr, oldI, newI) {
    const nu = I2U[oldI] - I2U[newI];
    ptr += I2U[newI] * UNIT;
    let i = U2I(nu);
    if (I2U[i] !== nu) { const k = I2U[--i]; this.insertNode(ptr + k * UNIT, nu - k - 1); }
    this.insertNode(ptr, i);
  }
  glueFreeBlocks() {
    const head = this.align + this.size;
    let n = head;
    this.glueCount = 255;
    // a doubly linked list of the free blocks; Stamp u16 at +0 (0 = free), NU u16 at +2, Next at +4, Prev at +8
    for (let i = 0; i < NUM_INDEXES; i++) {
      const nu = I2U[i];
      let next = this.freeList[i];
      this.freeList[i] = 0;
      while (next !== 0) {
        const node = next;
        this.s32(node + 4, n);
        this.s32(n + 8, next);
        n = next;
        next = this.u32(node);
        this.s16(node, 0); this.s16(node + 2, nu);
      }
    }
    this.s16(head, 1); this.s32(head + 4, n); this.s32(n + 8, head);
    if (this.loUnit !== this.hiUnit) this.s16(this.loUnit, 1);
    while (n !== head) {
      const node = n;
      let nu = this.u16(node + 2);
      for (;;) {
        const node2 = node + nu * UNIT;
        nu += this.u16(node2 + 2);
        if (this.u16(node2) !== 0 || nu >= 0x10000) break;
        this.s32(this.u32(node2 + 8) + 4, this.u32(node2 + 4));
        this.s32(this.u32(node2 + 4) + 8, this.u32(node2 + 8));
        this.s16(node + 2, nu);
      }
      n = this.u32(node + 4);
    }
    for (n = this.u32(head + 4); n !== head; ) {
      let node = n, nu = this.u16(node + 2);
      const next = this.u32(node + 4);
      for (; nu > 128; nu -= 128, node += 128 * UNIT) this.insertNode(node, NUM_INDEXES - 1);
      let i = U2I(nu);
      if (I2U[i] !== nu) { const k = I2U[--i]; this.insertNode(node + k * UNIT, nu - k - 1); }
      this.insertNode(node, i);
      n = next;
    }
  }
  allocUnitsRare(indx) {
    if (this.glueCount === 0) {
      this.glueFreeBlocks();
      if (this.freeList[indx] !== 0) return this.removeNode(indx);
    }
    let i = indx;
    do {
      if (++i === NUM_INDEXES) {
        const numBytes = I2U[indx] * UNIT;
        this.glueCount--;
        return this.unitsStart - this.text > numBytes ? (this.unitsStart -= numBytes) : 0;
      }
    } while (this.freeList[i] === 0);
    const r = this.removeNode(i);
    this.splitBlock(r, i, indx);
    return r;
  }
  allocUnits(indx) {
    if (this.freeList[indx] !== 0) return this.removeNode(indx);
    const numBytes = I2U[indx] * UNIT;
    if (numBytes <= this.hiUnit - this.loUnit) { const r = this.loUnit; this.loUnit += numBytes; return r; }
    return this.allocUnitsRare(indx);
  }
  shrinkUnits(old, oldNU, newNU) {
    const i0 = U2I(oldNU), i1 = U2I(newNU);
    if (i0 === i1) return old;
    if (this.freeList[i1] !== 0) {
      const ptr = this.removeNode(i1);
      this.mem.copyWithin(ptr, old, old + newNU * UNIT);
      this.insertNode(old, i0);
      return ptr;
    }
    this.splitBlock(old, i0, i1);
    return old;
  }
  restartModel() {
    this.freeList.fill(0);
    this.text = this.align;
    this.hiUnit = this.text + this.size;
    this.loUnit = this.unitsStart = this.hiUnit - Math.floor(Math.floor(this.size / 8) / UNIT) * 7 * UNIT;
    this.glueCount = 0;
    this.orderFall = this.maxOrder;
    this.runLength = this.initRL = -(this.maxOrder < 12 ? this.maxOrder : 12) - 1;
    this.prevSuccess = 0;
    this.hiUnit -= UNIT;
    this.minContext = this.maxContext = this.hiUnit;
    this.s32(this.minContext + 8, 0); this.s16(this.minContext, 256); this.s16(this.minContext + 2, 257);
    this.foundState = this.loUnit;
    this.loUnit += 256 / 2 * UNIT;
    this.s32(this.minContext + 4, this.foundState);
    for (let i = 0; i < 256; i++) { const s = this.foundState + i * 6; this.mem[s] = i; this.mem[s + 1] = 1; this.setSucc(s, 0); }
    for (let i = 0; i < 128; i++) for (let k = 0; k < 8; k++) {
      const v = BIN_SCALE - Math.floor(INIT_BIN_ESC[k] / (i + 2));
      for (let m = 0; m < 64; m += 8) this.binSumm[i * 64 + k + m] = v;
    }
    for (let i = 0; i < 25; i++) for (let k = 0; k < 16; k++) { const j = i * 16 + k; this.seeShift[j] = PERIOD_BITS - 4; this.seeSumm[j] = (5 * i + 10) << this.seeShift[j]; this.seeCount[j] = 4; }
  }
  init(maxOrder) {
    this.maxOrder = maxOrder;
    this.restartModel();
    this.seeShift[400] = PERIOD_BITS; this.seeSumm[400] = 0; this.seeCount[400] = 64; // the dummy SEE context
  }
  createSuccessors(skip) {
    let c = this.minContext, numPs = 0;
    const upBranch = this.succ(this.foundState), fsym = this.sym(this.foundState), ps = this.ps;
    if (!skip) ps[numPs++] = this.foundState;
    while (this.suffix(c)) {
      let s;
      c = this.suffix(c);
      if (this.ns(c) !== 1) { for (s = this.stats(c); this.sym(s) !== fsym; s += 6); }
      else s = c + 2;
      const successor = this.succ(s);
      if (successor !== upBranch) {
        c = successor;
        if (numPs === 0) return c;
        break;
      }
      ps[numPs++] = s;
    }
    const upSym = this.mem[upBranch], upSucc = upBranch + 1;
    let upFreq;
    if (this.ns(c) === 1) upFreq = this.freq(c + 2);
    else {
      let s;
      for (s = this.stats(c); this.sym(s) !== upSym; s += 6);
      const cf = this.freq(s) - 1, s0 = this.sum(c) - this.ns(c) - cf;
      upFreq = 1 + (2 * cf <= s0 ? (5 * cf > s0 ? 1 : 0) : Math.floor((2 * cf + 3 * s0 - 1) / (2 * s0)));
    }
    while (numPs !== 0) {
      let c1;
      if (this.hiUnit !== this.loUnit) c1 = this.hiUnit -= UNIT;
      else if (this.freeList[0] !== 0) c1 = this.removeNode(0);
      else { c1 = this.allocUnitsRare(0); if (!c1) return 0; }
      this.s16(c1, 1);
      this.mem[c1 + 2] = upSym; this.mem[c1 + 3] = upFreq; this.s32(c1 + 4, upSucc);
      this.s32(c1 + 8, c);
      this.setSucc(ps[--numPs], c1);
      c = c1;
    }
    return c;
  }
  updateModel() {
    const fs = this.foundState, fsym = this.sym(fs), ffreq = this.freq(fs);
    let fSuccessor = this.succ(fs), c;
    if (ffreq < MAX_FREQ / 4 && this.suffix(this.minContext) !== 0) {
      c = this.suffix(this.minContext);
      if (this.ns(c) === 1) { const s = c + 2; if (this.freq(s) < 32) this.setFreq(s, this.freq(s) + 1); }
      else {
        let s = this.stats(c);
        if (this.sym(s) !== fsym) {
          do { s += 6; } while (this.sym(s) !== fsym);
          if (this.freq(s) >= this.freq(s - 6)) { this.swap(s, s - 6); s -= 6; }
        }
        if (this.freq(s) < MAX_FREQ - 9) { this.setFreq(s, this.freq(s) + 2); this.s16(c + 2, this.sum(c) + 2); }
      }
    }
    if (this.orderFall === 0) {
      this.minContext = this.maxContext = this.createSuccessors(true);
      if (this.minContext === 0) { this.restartModel(); return; }
      this.setSucc(this.foundState, this.minContext);
      return;
    }
    this.mem[this.text++] = fsym;
    let successor = this.text;
    if (this.text >= this.unitsStart) { this.restartModel(); return; }
    if (fSuccessor) {
      if (fSuccessor <= successor) {
        const cs = this.createSuccessors(false);
        if (cs === 0) { this.restartModel(); return; }
        fSuccessor = cs;
      }
      if (--this.orderFall === 0) {
        successor = fSuccessor;
        this.text -= this.maxContext !== this.minContext ? 1 : 0;
      }
    } else {
      this.setSucc(this.foundState, successor);
      fSuccessor = this.minContext;
    }
    const ns = this.ns(this.minContext), s0 = this.sum(this.minContext) - ns - (this.freq(this.foundState) - 1);
    for (c = this.maxContext; c !== this.minContext; c = this.suffix(c)) {
      const ns1 = this.ns(c);
      if (ns1 !== 1) {
        if ((ns1 & 1) === 0) {
          const oldNU = ns1 >>> 1, i = U2I(oldNU);
          if (i !== U2I(oldNU + 1)) {
            const ptr = this.allocUnits(i + 1);
            if (!ptr) { this.restartModel(); return; }
            const oldPtr = this.stats(c);
            this.mem.copyWithin(ptr, oldPtr, oldPtr + oldNU * UNIT);
            this.insertNode(oldPtr, i);
            this.s32(c + 4, ptr);
          }
        }
        const sf = this.sum(c);
        this.s16(c + 2, sf + (2 * ns1 < ns ? 1 : 0) + 2 * ((4 * ns1 <= ns ? 1 : 0) & (sf <= 8 * ns1 ? 1 : 0)));
      } else {
        const s = this.allocUnits(0);
        if (!s) { this.restartModel(); return; }
        this.copyState(s, c + 2);
        this.s32(c + 4, s);
        if (this.freq(s) < MAX_FREQ / 4 - 1) this.setFreq(s, this.freq(s) << 1);
        else this.setFreq(s, MAX_FREQ - 4);
        this.s16(c + 2, this.freq(s) + this.initEsc + (ns > 3 ? 1 : 0));
      }
      let cf = 2 * this.freq(this.foundState) * (this.sum(c) + 6);
      const sf = s0 + this.sum(c);
      if (cf < 6 * sf) {
        cf = 1 + (cf > sf ? 1 : 0) + (cf >= 4 * sf ? 1 : 0);
        this.s16(c + 2, this.sum(c) + 3);
      } else {
        cf = 4 + (cf >= 9 * sf ? 1 : 0) + (cf >= 12 * sf ? 1 : 0) + (cf >= 15 * sf ? 1 : 0);
        this.s16(c + 2, this.sum(c) + cf);
      }
      const s = this.stats(c) + ns1 * 6;
      this.setSucc(s, successor);
      this.mem[s] = fsym;
      this.mem[s + 1] = cf;
      this.s16(c, ns1 + 1);
    }
    this.maxContext = this.minContext = fSuccessor;
  }
  rescale() {
    const mc = this.minContext, stats = this.stats(mc);
    let s = this.foundState;
    { const tmp = this.mem.slice(s, s + 6); for (; s !== stats; s -= 6) this.copyState(s, s - 6); this.mem.set(tmp, s); }
    let escFreq = (this.sum(mc) - this.freq(s)) >>> 0;
    this.setFreq(s, this.freq(s) + 4);
    const adder = this.orderFall !== 0 ? 1 : 0;
    this.setFreq(s, (this.freq(s) + adder) >> 1);
    let sumFreq = this.freq(s), i = this.ns(mc) - 1;
    do {
      s += 6;
      escFreq = (escFreq - this.freq(s)) >>> 0;
      this.setFreq(s, (this.freq(s) + adder) >> 1);
      sumFreq += this.freq(s);
      if (this.freq(s) > this.freq(s - 6)) {
        let s1 = s;
        const tmp = this.mem.slice(s1, s1 + 6);
        do { this.copyState(s1, s1 - 6); s1 -= 6; } while (s1 !== stats && tmp[1] > this.freq(s1 - 6));
        this.mem.set(tmp, s1);
      }
    } while (--i);
    if (this.freq(s) === 0) {
      const numStats = this.ns(mc);
      do { i++; s -= 6; } while (this.freq(s) === 0);
      escFreq = (escFreq + i) >>> 0;
      this.s16(mc, this.ns(mc) - i);
      if (this.ns(mc) === 1) {
        const tmp = this.mem.slice(stats, stats + 6);
        do { tmp[1] = tmp[1] - (tmp[1] >> 1); escFreq >>>= 1; } while (escFreq > 1);
        this.insertNode(stats, U2I((numStats + 1) >> 1));
        this.foundState = mc + 2;
        this.mem.set(tmp, this.foundState);
        return;
      }
      const n0 = (numStats + 1) >> 1, n1 = (this.ns(mc) + 1) >> 1;
      if (n0 !== n1) this.s32(mc + 4, this.shrinkUnits(stats, n0, n1));
    }
    this.s16(mc + 2, sumFreq + escFreq - (escFreq >>> 1));
    this.foundState = this.stats(mc);
  }
  makeEscFreq(numMasked) {
    const mc = this.minContext, ns = this.ns(mc), nonMasked = ns - numMasked;
    if (ns === 256) return {see: 400, esc: 1};
    const see = NS2INDX[nonMasked - 1] * 16 + (nonMasked < ((this.ns(this.suffix(mc)) - ns) >>> 0) ? 1 : 0) +
      2 * (this.sum(mc) < 11 * ns ? 1 : 0) + 4 * (numMasked > nonMasked ? 1 : 0) + this.hiBitsFlag;
    const r = this.seeSumm[see] >> this.seeShift[see];
    this.seeSumm[see] -= r;
    return {see, esc: r + (r === 0 ? 1 : 0)};
  }
  nextContext() {
    const c = this.succ(this.foundState);
    if (this.orderFall === 0 && c > this.text) this.minContext = this.maxContext = c;
    else this.updateModel();
  }
  update1() {
    let s = this.foundState;
    this.setFreq(s, this.freq(s) + 4);
    this.s16(this.minContext + 2, this.sum(this.minContext) + 4);
    if (this.freq(s) > this.freq(s - 6)) {
      this.swap(s, s - 6);
      this.foundState = s -= 6;
      if (this.freq(s) > MAX_FREQ) this.rescale();
    }
    this.nextContext();
  }
  update1_0() {
    this.prevSuccess = 2 * this.freq(this.foundState) > this.sum(this.minContext) ? 1 : 0;
    this.runLength += this.prevSuccess;
    this.s16(this.minContext + 2, this.sum(this.minContext) + 4);
    this.setFreq(this.foundState, this.freq(this.foundState) + 4);
    if (this.freq(this.foundState) > MAX_FREQ) this.rescale();
    this.nextContext();
  }
  updateBin() {
    const f = this.freq(this.foundState);
    this.setFreq(this.foundState, f + (f < 128 ? 1 : 0));
    this.prevSuccess = 1;
    this.runLength++;
    this.nextContext();
  }
  update2() {
    this.s16(this.minContext + 2, this.sum(this.minContext) + 4);
    this.setFreq(this.foundState, this.freq(this.foundState) + 4);
    if (this.freq(this.foundState) > MAX_FREQ) this.rescale();
    this.runLength = this.initRL;
    this.updateModel();
  }

  // RAR's range decoder (Bottom 0x8000)
  rcInit() {
    this.low = 0; this.range = 0xFFFFFFFF; this.code = 0;
    for (let i = 0; i < 4; i++) this.code = (this.code * 256 + this.readByte()) >>> 0;
  }
  threshold(total) {
    this.range = Math.floor(this.range / total) >>> 0;
    if (!this.range) throw fail("corrupt PPM data");
    return Math.floor(((this.code - this.low) >>> 0) / this.range);
  }
  decode(start, size) {
    this.low = (this.low + start * this.range) >>> 0;
    this.range = (this.range * size) >>> 0;
    for (;;) {
      if (((this.low ^ ((this.low + this.range) >>> 0)) >>> 0) >= 1 << 24) {
        if (this.range >= 0x8000) break;
        this.range = (-this.low) & 0x7FFF;
      }
      this.code = ((this.code << 8) | this.readByte()) >>> 0;
      this.range = (this.range << 8) >>> 0;
      this.low = (this.low << 8) >>> 0;
    }
  }
  decodeBit(size0) {
    if (this.threshold(BIN_SCALE) < size0) { this.decode(0, size0); return 0; }
    this.decode(size0, BIN_SCALE - size0);
    return 1;
  }

  // → a byte, or -1 (end of data) / -2 (corrupt)
  decodeSymbol() {
    const mask = this.mask, mc0 = this.minContext;
    if (this.ns(mc0) !== 1) {
      let s = this.stats(mc0), hiCnt;
      const count = this.threshold(this.sum(mc0));
      if (count < (hiCnt = this.freq(s))) {
        this.decode(0, this.freq(s));
        this.foundState = s;
        const symbol = this.sym(s);
        this.update1_0();
        return symbol;
      }
      this.prevSuccess = 0;
      let i = this.ns(mc0) - 1;
      do {
        s += 6;
        if ((hiCnt += this.freq(s)) > count) {
          this.decode(hiCnt - this.freq(s), this.freq(s));
          this.foundState = s;
          const symbol = this.sym(s);
          this.update1();
          return symbol;
        }
      } while (--i);
      if (count >= this.sum(mc0)) return -2;
      this.hiBitsFlag = HB2FLAG[this.sym(this.foundState)];
      this.decode(hiCnt, this.sum(mc0) - hiCnt);
      mask.fill(-1);
      mask[this.sym(s)] = 0;
      i = this.ns(mc0) - 1;
      do { s -= 6; mask[this.sym(s)] = 0; } while (--i);
    } else {
      const one = mc0 + 2;
      this.hiBitsFlag = HB2FLAG[this.sym(this.foundState)];
      const pi = (this.freq(one) - 1) * 64 + this.prevSuccess + NS2BSINDX[this.ns(this.suffix(mc0)) - 1] + this.hiBitsFlag +
        2 * HB2FLAG[this.sym(one)] + ((this.runLength >> 26) & 0x20);
      const prob = this.binSumm[pi];
      if (this.decodeBit(prob) === 0) {
        this.binSumm[pi] = prob + (1 << 7) - ((prob + 32) >> 7);
        this.foundState = one;
        const symbol = this.sym(one);
        this.updateBin();
        return symbol;
      }
      const p1 = prob - ((prob + 32) >> 7);
      this.binSumm[pi] = p1;
      this.initEsc = EXP_ESCAPE[p1 >> 10];
      mask.fill(-1);
      mask[this.sym(one)] = 0;
      this.prevSuccess = 0;
    }
    const ps = this.ps;
    for (;;) {
      const numMasked = this.ns(this.minContext);
      do {
        this.orderFall++;
        if (!this.suffix(this.minContext)) return -1;
        this.minContext = this.suffix(this.minContext);
      } while (this.ns(this.minContext) === numMasked);
      let hiCnt = 0, s = this.stats(this.minContext), i = 0;
      const num = this.ns(this.minContext) - numMasked;
      do {
        const k = mask[this.sym(s)];
        hiCnt += this.freq(s) & k;
        ps[i] = s;
        s += 6;
        i -= k;
      } while (i !== num);
      const {see, esc} = this.makeEscFreq(numMasked), freqSum = esc + hiCnt;
      const count = this.threshold(freqSum);
      if (count < hiCnt) {
        let pp = 0;
        hiCnt = 0;
        while ((hiCnt += this.freq(ps[pp])) <= count) pp++;
        s = ps[pp];
        this.decode(hiCnt - this.freq(s), this.freq(s));
        if (this.seeShift[see] < PERIOD_BITS && --this.seeCount[see] === 0) { this.seeSumm[see] <<= 1; this.seeCount[see] = 3 << this.seeShift[see]++; }
        this.foundState = s;
        const symbol = this.sym(s);
        this.update2();
        return symbol;
      }
      if (count >= freqSum) return -2;
      this.decode(hiCnt, freqSum - hiCnt);
      this.seeSumm[see] += freqSum;
      do { mask[this.sym(ps[--i])] = 0; } while (i !== 0);
    }
  }
}

// ---------- RAR 3 filters (the six standard ones, known by their VM code's CRC32 and length) ----------

const STANDARD_FILTERS = new Map([["53:ad576887", "e8"], ["57:3cd7e57e", "e8e9"], ["120:3769893f", "itanium"], ["29:0e06077d", "delta"],
  ["149:1c2c5dc8", "rgb"], ["216:bc85e701", "audio"]]);
const FILTER_MAX = 0x40000 / 2; // the RAR 3 VM's memory: a block over half of it is refused

function filterE8(b, fileOffset, cmp2) {
  const n = b.length, FILE_SIZE = 0x1000000;
  for (let pos = 0; pos < n - 4; ) {
    const c = b[pos++];
    if (c !== 0xE8 && c !== cmp2) continue;
    const offset = (pos + fileOffset) >>> 0, addr = (b[pos] | b[pos + 1] << 8 | b[pos + 2] << 16 | b[pos + 3] << 24) >>> 0;
    let put = -1;
    if (addr & 0x80000000) { if (!(((addr + offset) >>> 0) & 0x80000000)) put = (addr + FILE_SIZE) >>> 0; }
    else if (((addr - FILE_SIZE) >>> 0) & 0x80000000) put = (addr - offset) >>> 0;
    if (put >= 0) { b[pos] = put; b[pos + 1] = put >>> 8; b[pos + 2] = put >>> 16; b[pos + 3] = put >>> 24; }
    pos += 4;
  }
  return b;
}
function filterItanium(b, fileOffset) {
  const MASKS = [4, 4, 6, 6, 0, 0, 7, 7, 4, 4, 0, 0, 4, 4, 0, 0];
  const getBits = (o, pos, count) => {
    const i = o + (pos >>> 3);
    const v = (b[i] | b[i + 1] << 8 | b[i + 2] << 16 | b[i + 3] << 24) >>> 0;
    return (v >>> (pos & 7)) & (0xFFFFFFFF >>> (32 - count));
  };
  const setBits = (o, pos, count, bits) => {
    const i = o + (pos >>> 3), m = ((0xFFFFFFFF >>> (32 - count)) << (pos & 7)) >>> 0;
    let v = (b[i] | b[i + 1] << 8 | b[i + 2] << 16 | b[i + 3] << 24) >>> 0;
    v = ((v & ~m) | ((bits << (pos & 7)) & m)) >>> 0;
    b[i] = v; b[i + 1] = v >>> 8; b[i + 2] = v >>> 16; b[i + 3] = v >>> 24;
  };
  let fo = fileOffset >>> 4;
  for (let o = 0; b.length - o > 21; o += 16) {
    const c = (b[o] & 0x1F) - 0x10;
    if (c >= 0) {
      const m = MASKS[c];
      if (m) for (let i = 0; i <= 2; i++) {
        if (!(m & 1 << i)) continue;
        const pos = i * 41 + 18;
        if (getBits(o, pos + 24, 4) === 5) setBits(o, pos, 20, (getBits(o, pos, 20) - fo) >>> 0);
      }
    }
    fo++;
  }
  return b;
}
function filterDelta(b, chans) {
  const out = new Uint8Array(b.length);
  let i = 0;
  for (let j = 0; j < chans; j++) { let c = 0; for (let k = j; k < out.length; k += chans) { c = (c - b[i++]) & 0xFF; out[k] = c; } }
  return out;
}
function filterRGB(b, width, posR) {
  const out = new Uint8Array(b.length);
  let src = 0;
  for (let c = 0; c < 3; c++) {
    let prev = 0;
    for (let i = c; i < out.length; i += 3) {
      let pred;
      const up = i - width;
      if (up >= 3) {
        const ub = out[up], ul = out[up - 3];
        pred = prev + ub - ul;
        const pa = Math.abs(pred - prev), pb = Math.abs(pred - ub), pc = Math.abs(pred - ul);
        pred = pa <= pb && pa <= pc ? prev : pb <= pc ? ub : ul;
      } else pred = prev;
      prev = (pred - b[src++]) & 0xFF;
      out[i] = prev;
    }
  }
  for (let i = posR; i < out.length - 2; i += 3) { const g = out[i + 1]; out[i] = out[i] + g; out[i + 2] = out[i + 2] + g; }
  return out;
}
function filterAudio(b, chans) {
  const out = new Uint8Array(b.length), i8 = v => v << 24 >> 24;
  let src = 0;
  for (let c = 0; c < chans; c++) {
    let prev = 0, count = 0;
    const diff = [0, 0, 0, 0, 0, 0, 0], d = [0, 0, 0], k = [0, 0, 0];
    for (let i = c; i < out.length; i += chans) {
      let pred = i8((prev * 8 + k[0] * d[0] + k[1] * d[1] + k[2] * d[2]) >> 3);
      const cur = i8(b[src++]);
      pred -= cur;
      out[i] = pred;
      const dd = cur * 8;
      diff[0] += Math.abs(dd); diff[1] += Math.abs(dd - d[0]); diff[2] += Math.abs(dd + d[0]);
      diff[3] += Math.abs(dd - d[1]); diff[4] += Math.abs(dd + d[1]); diff[5] += Math.abs(dd - d[2]); diff[6] += Math.abs(dd + d[2]);
      const pd = i8(pred - prev);
      prev = pred;
      d[2] = d[1]; d[1] = pd - d[0]; d[0] = pd;
      if ((count & 0x1F) === 0) {
        let min = diff[0], n = 0;
        diff[0] = 0;
        for (let j = 1; j < 7; j++) { if (diff[j] < min) { min = diff[j]; n = j; } diff[j] = 0; }
        n--;
        if (n >= 0) { const m = n >> 1; if (n % 2 === 0) { if (k[m] >= -16) k[m]--; } else if (k[m] < 16) k[m]++; }
      }
      count++;
    }
  }
  return out;
}
function runFilter(f, b, fileOffset) {
  if (b.length > FILTER_MAX) throw fail("filter block too big");
  switch (f.type) {
    case "e8": return filterE8(b, fileOffset, 0xE8);
    case "e8e9": return filterE8(b, fileOffset, 0xE9);
    case "itanium": return filterItanium(b, fileOffset);
    case "delta": if (!f.r[0]) throw fail("bad delta filter"); return filterDelta(b, f.r[0]);
    case "rgb": { const width = f.r[0] - 3, posR = f.r[1]; if (b.length < 3 || width < 0 || width > b.length || posR > 2) throw fail("bad RGB filter"); return filterRGB(b, width, posR); }
    case "audio": if (!f.r[0] || f.r[0] > 128) throw fail("bad audio filter"); return filterAudio(b, f.r[0]);
  }
  throw fail("unknown filter");
}

// ---------- the RAR 3 decoder over one flat window ----------

const MAIN_SIZE = 299, OFFSET_SIZE = 60, LOW_OFFSET_SIZE = 17, LENGTH_SIZE = 28, TABLE_SIZE = MAIN_SIZE + OFFSET_SIZE + LOW_OFFSET_SIZE + LENGTH_SIZE;
const LENGTH_BASE = [0, 1, 2, 3, 4, 5, 6, 7, 8, 10, 12, 14, 16, 20, 24, 28, 32, 40, 48, 56, 64, 80, 96, 112, 128, 160, 192, 224];
const LENGTH_BITS = [0, 0, 0, 0, 0, 0, 0, 0, 1, 1, 1, 1, 2, 2, 2, 2, 3, 3, 3, 3, 4, 4, 4, 4, 5, 5, 5, 5];
const OFFSET_BASE = [0, 1, 2, 3, 4, 6, 8, 12, 16, 24, 32, 48, 64, 96, 128, 192, 256, 384, 512, 768, 1024, 1536, 2048, 3072, 4096,
  6144, 8192, 12288, 16384, 24576, 32768, 49152, 65536, 98304, 131072, 196608, 262144, 327680, 393216, 458752, 524288,
  589824, 655360, 720896, 786432, 851968, 917504, 983040, 1048576, 1310720, 1572864, 1835008, 2097152, 2359296, 2621440,
  2883584, 3145728, 3407872, 3670016, 3932160];
const OFFSET_BITS = [0, 0, 0, 0, 1, 1, 2, 2, 3, 3, 4, 4, 5, 5, 6, 6, 7, 7, 8, 8, 9, 9, 10, 10, 11, 11, 12, 12, 13, 13, 14, 14,
  15, 15, 16, 16, 16, 16, 16, 16, 16, 16, 16, 16, 16, 16, 16, 16, 18, 18, 18, 18, 18, 18, 18, 18, 18, 18, 18, 18];
const SHORT_BASE = [0, 4, 8, 16, 32, 64, 128, 192], SHORT_BITS = [2, 2, 3, 4, 5, 6, 6, 6];

class Rar29 {
  constructor(win) {
    this.win = win; this.w = 0; this.base = 0;
    this.codeLength = new Uint8Array(TABLE_SIZE);
    this.ppm = null; this.ppmEsc = 2;
    this.reset();
  }
  // a file not flagged solid starts everything over
  reset() {
    this.base = this.w;
    this.oldDist = [0, 0, 0, 0]; this.lastLength = 0;
    this.codeLength.fill(0);
    this.hdrRead = false; this.isPPM = false; this.ppmValid = false; this.ppmEsc = 2;
    this.filters = []; this.filterLen = []; this.lastFilter = 0;
  }
  copy(len, dist) {
    const win = this.win;
    let w = this.w;
    if (dist < 1 || dist > w - this.base) throw fail("match before the start of the data");
    if (w + len > win.length) throw fail("data longer than its files");
    for (let s = w - dist, e = w + len; w < e; ) win[w++] = win[s++];
    this.w = w;
  }
  put(c) {
    if (this.w >= this.win.length) throw fail("data longer than its files");
    this.win[this.w++] = c;
  }

  readBlockHeader() {
    const br = this.br;
    br.align();
    if (br.bits(1)) {
      const flags = br.bits(7);
      let maxMB = 0;
      if (flags & 0x20) maxMB = br.bits(8) + 1;
      if (flags & 0x40) this.ppmEsc = br.bits(8);
      if (!this.ppm) this.ppm = new Ppmd7(() => this.br.bits(8));
      if (flags & 0x20) {
        let maxOrder = (flags & 0x1F) + 1;
        if (maxOrder > 16) maxOrder = 16 + (maxOrder - 16) * 3;
        if (maxOrder === 1) throw fail("bad PPM order");
        this.ppm.alloc(maxMB << 20);
        this.ppm.rcInit();
        this.ppm.init(maxOrder);
        this.ppmValid = true;
      } else {
        if (!this.ppmValid) throw fail("PPM block with no model");
        this.ppm.rcInit();
      }
      this.isPPM = true;
    } else {
      this.isPPM = false;
      this.lowOffset = 0; this.lowOffsetRepeats = 0;
      const keepOld = br.bits(1);
      const bl = new Uint8Array(20);
      for (let i = 0; i < 20; ) {
        const n = br.bits(4);
        if (n === 15) {
          let zeros = br.bits(4);
          if (zeros === 0) bl[i++] = 15;
          else for (zeros += 2; zeros > 0 && i < 20; zeros--) bl[i++] = 0;
        } else bl[i++] = n;
      }
      const bd = huffman(bl), cl = this.codeLength;
      if (!keepOld) cl.fill(0);
      for (let i = 0; i < TABLE_SIZE; ) {
        const n = readSym(bd, br);
        if (n < 16) { cl[i] = (cl[i] + n) & 0xF; i++; }
        else if (n < 18) {
          let count = n === 16 ? br.bits(3) + 3 : br.bits(7) + 11;
          if (i === 0) throw fail("bad code length table");
          for (; count > 0 && i < TABLE_SIZE; count--, i++) cl[i] = cl[i - 1];
        } else {
          let count = n === 18 ? br.bits(3) + 3 : br.bits(7) + 11;
          for (; count > 0 && i < TABLE_SIZE; count--) cl[i++] = 0;
        }
      }
      this.main = huffman(cl.subarray(0, MAIN_SIZE));
      this.offsets = huffman(cl.subarray(MAIN_SIZE, MAIN_SIZE + OFFSET_SIZE));
      this.lowOffsets = huffman(cl.subarray(MAIN_SIZE + OFFSET_SIZE, MAIN_SIZE + OFFSET_SIZE + LOW_OFFSET_SIZE));
      this.lengths = huffman(cl.subarray(MAIN_SIZE + OFFSET_SIZE + LOW_OFFSET_SIZE));
    }
    if (br.over()) throw fail("compressed data cut short");
    this.hdrRead = true;
  }

  // a filter's bytes (its first byte the flags): which filter, where its block starts, how long, its registers
  addFilter(buf) {
    const flags = buf[0], br = new Bits(buf.subarray(1));
    let num = this.lastFilter;
    if (flags & 0x80) {
      num = br.u32();
      if (num === 0) { this.filters = []; this.filterLen = []; }
      else num--;
    }
    if (num > this.filters.length || num > this.filterLen.length || num > 1024) throw fail("bad filter number");
    this.lastFilter = num;
    const isNew = num === this.filters.length;
    if (isNew) this.filterLen.push(0);
    let start = br.u32();
    if (flags & 0x40) start += 258;
    let length;
    if (flags & 0x20) { length = br.u32(); this.filterLen[num] = length; }
    else length = this.filterLen[num] || 0;
    const r = [0, 0, 0, 0, 0, 0, 0];
    if (flags & 0x10) {
      const m = br.bits(7);
      for (let i = 0; i < 7; i++) if (m & 1 << i) r[i] = br.u32();
    }
    if (isNew) {
      const size = br.u32();
      if (size === 0 || size >= 0x10000 || size > buf.length) throw fail("bad filter code");
      const code = new Uint8Array(size);
      for (let i = 0; i < size; i++) code[i] = br.bits(8);
      const type = STANDARD_FILTERS.get(size + ":" + crc32(code).toString(16).padStart(8, "0"));
      if (!type) throw fail("a RAR filter this reader does not know");
      this.filters.push(type);
    }
    if (br.over()) throw fail("bad filter data");
    this.pending.push({type: this.filters[num], start: this.w + start, length, r});
  }

  lzFilterData() {
    const br = this.br, flags = br.bits(8);
    let n = (flags & 7) + 1;
    if (n === 7) n = br.bits(8) + 7;
    else if (n === 8) n = br.bits(16);
    const buf = new Uint8Array(n + 1);
    buf[0] = flags;
    for (let i = 1; i <= n; i++) buf[i] = br.bits(8);
    return buf;
  }
  ppmByte() {
    const c = this.ppm.decodeSymbol();
    if (c < 0) throw fail("corrupt PPM data");
    return c;
  }
  ppmFilterData() {
    const flags = this.ppmByte();
    let n = (flags & 7) + 1;
    if (n === 7) n = this.ppmByte() + 7;
    else if (n === 8) { n = this.ppmByte() << 8; n |= this.ppmByte(); }
    const buf = new Uint8Array(n + 1);
    buf[0] = flags;
    for (let i = 1; i <= n; i++) buf[i] = this.ppmByte();
    return buf;
  }

  // decodes one file's data (bytes: its packed data) to its end-of-file mark; → the decoded bytes' window range
  decodeFile(bytes, solid) {
    if (!solid) this.reset();
    this.br = new Bits(bytes);
    this.pending = [];
    const start = this.w, br = this.br;
    for (;;) {
      if (!this.hdrRead) this.readBlockHeader();
      if (br.over()) throw fail("compressed data cut short");
      if (this.isPPM) {
        const c = this.ppmByte();
        if (c !== this.ppmEsc) { this.put(c); continue; }
        const code = this.ppmByte();
        if (code === 0) { this.hdrRead = false; continue; } // end of the PPM block: a new block header follows
        if (code === 2) { this.hdrRead = false; break; } // end of the file
        if (code === 3) { this.addFilter(this.ppmFilterData()); continue; }
        if (code === 4) {
          let dist = 0;
          for (let i = 0; i < 3; i++) dist = dist << 8 | this.ppmByte();
          this.copy(this.ppmByte() + 32, dist + 2);
          continue;
        }
        if (code === 5) { this.copy(this.ppmByte() + 4, 1); continue; }
        this.put(c);
        continue;
      }
      const sym = readSym(this.main, br);
      if (sym < 256) { this.put(sym); continue; }
      if (sym === 256) {
        if (br.bits(1)) { this.hdrRead = false; continue; } // a new table, same file
        this.hdrRead = !br.bits(1); // end of the file; a new table at the next file's start, or the same tables
        break;
      }
      if (sym === 257) { this.addFilter(this.lzFilterData()); continue; }
      let len;
      if (sym === 258) {
        if (!this.lastLength) continue;
        this.copy(this.lastLength, this.oldDist[0]);
        continue;
      }
      const od = this.oldDist;
      if (sym < 263) {
        const i = sym - 259, dist = od[i];
        for (let j = i; j > 0; j--) od[j] = od[j - 1];
        od[0] = dist;
        const n = readSym(this.lengths, br);
        len = LENGTH_BASE[n] + 2 + br.bits(LENGTH_BITS[n]);
      } else if (sym < 271) {
        const i = sym - 263;
        od.unshift(SHORT_BASE[i] + 1 + br.bits(SHORT_BITS[i])); od.length = 4;
        len = 2;
      } else {
        const i = sym - 271;
        len = LENGTH_BASE[i] + 3 + br.bits(LENGTH_BITS[i]);
        const n = readSym(this.offsets, br), bits = OFFSET_BITS[n];
        let dist = OFFSET_BASE[n] + 1;
        if (bits >= 4) {
          if (bits > 4) dist += br.bits(bits - 4) << 4;
          if (this.lowOffsetRepeats > 0) { this.lowOffsetRepeats--; dist += this.lowOffset; }
          else {
            const low = readSym(this.lowOffsets, br);
            if (low === 16) { this.lowOffsetRepeats = 15; dist += this.lowOffset; }
            else { dist += low; this.lowOffset = low; }
          }
        } else if (bits > 0) dist += br.bits(bits);
        if (dist >= 0x2000) { len++; if (dist >= 0x40000) len++; }
        od.unshift(dist); od.length = 4;
      }
      this.lastLength = len;
      this.copy(len, od[0]);
    }
    return [start, this.w];
  }

  // the file's bytes as written: the window range with its filters run (each on the window's unfiltered bytes, or on
  // the output of the filter before it when that one covered the same block)
  output(start, end) {
    const out = this.win.slice(start, end);
    let prev = null;
    for (const f of this.pending) {
      if (f.start < start || f.start + f.length > end) throw fail("filter block outside its file");
      const input = prev && prev.start === f.start && prev.out.length === f.length ? prev.out : this.win.slice(f.start, f.start + f.length);
      const res = runFilter(f, input, f.start - start);
      out.set(res, f.start - start);
      prev = {start: f.start, out: res};
    }
    this.pending = [];
    return out;
  }
}

// the window holds every compressed file's bytes (a solid set is decoded whole, never seeked); a set bigger than this
// is refused as "memory" rather than taking the device's memory
export const SOLID_MAX = 512 * 1024 * 1024;

export function solidRar4(bytes) {
  const h = readRar4Headers(bytes);
  if (!h) return null;
  const entries = h.entries.map(e => ({
    path: e.name.replace(/^(\.?\/)+/, ""), size: e.unp, file: !e.dir && !!e.name, enc: !!(e.flags & FHD_PASSWORD),
  }));
  return {
    entries,
    extract(want, onFile, onBlock = () => {}) {
      const all = h.entries;
      let last = -1;
      all.forEach((e, i) => { if (want.has(entries[i].path) && entries[i].file) last = i; });
      if (last < 0) return;
      let total = 0;
      for (let i = 0; i <= last; i++) if (!all[i].dir && all[i].method !== 0x30) total += all[i].unp;
      if (total > SOLID_MAX) throw fail("a solid set too big to unpack (" + total + " bytes)", "memory");
      let win;
      try { win = new Uint8Array(total); } catch (err) { throw fail("no room to unpack (" + total + " bytes)", "memory"); }
      const dec = new Rar29(win);
      for (let i = 0; i <= last; i++) {
        const e = all[i], en = entries[i];
        if (e.dir) continue;
        if (e.flags & FHD_SPLIT) throw fail("a RAR split over volumes");
        if (e.flags & FHD_PASSWORD) throw fail("encrypted entry " + en.path, "password");
        if (e.data + e.pack > bytes.length) throw fail("the archive is cut short");
        const packed = bytes.subarray(e.data, e.data + e.pack);
        let out;
        if (e.method === 0x30) out = packed.slice();
        else {
          if (e.unpVer !== 29 && e.unpVer !== 36) throw fail("RAR compression version " + e.unpVer + " in a solid set is not supported");
          const [s, t] = dec.decodeFile(packed, !!(e.flags & FHD_SOLID));
          if (t - s !== e.unp) throw fail(en.path + " unpacked to " + (t - s) + " bytes, not " + e.unp);
          out = dec.output(s, t);
        }
        if (crc32(out) !== e.crc) throw fail(en.path + " failed its CRC check");
        onBlock(out.length);
        if (en.file && want.has(en.path)) onFile(en.path, out);
      }
    },
  };
}
