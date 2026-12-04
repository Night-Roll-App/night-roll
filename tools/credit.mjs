// tools/credit.mjs — the composer credit a rip's own files carry
// (docs/plans/2026-12-03-retro-composers.md §1-§3). Every format reader hands
// its artist field through here, so one rule decides what counts as a name:
// the string as the file wrote it, trimmed; "" when the field is empty, a
// placeholder, or not text. Nothing is re-spelled, translated or looked up.
// Imported by the readers with a plain relative import (no ?v buster, like
// libname.mjs): a browser may hold an older copy of this file, so a reader
// must not depend on an export added here later without a guard.

// Raised when the reading rule changes: a stored song whose creditV is lower
// is read again (the same job effect.v does for the song / effect verdict).
export const CREDIT_V = 1;

// "<?>" is the NSF/GBS spec's own "unknown"; "?" and "Unknown" are what
// taggers type for the same thing.
const PLACEHOLDER = /^(?:<\?>|\?+|unknown)$/i;

// Tag bytes -> text: up to the first NUL, UTF-8 when the bytes are valid
// UTF-8, else Windows-1252 (the rule src/import/hub.js decodeM3u uses; the
// Latin-1 accents sit at the same bytes). A fixed-width field can cut a
// UTF-8 character in half at its end: that tail is dropped before deciding,
// so a 32-byte "…François Ét" still reads as UTF-8.
export function decodeTagBytes(bytes) {
  let n = 0;
  while (n < bytes.length && bytes[n]) n++;
  let b = bytes.subarray(0, n);
  const strict = x => new TextDecoder("utf-8", {fatal: true}).decode(x);
  try { return strict(b); } catch { /* not UTF-8 as it stands */ }
  if (n === bytes.length) { // the field is full: its last character may be cut
    let k = n - 1, back = 0;
    while (k >= 0 && back < 3 && (b[k] & 0xC0) === 0x80) { k--; back++; }
    if (k >= 0 && b[k] >= 0xC2) {
      const need = b[k] >= 0xF0 ? 4 : b[k] >= 0xE0 ? 3 : 2;
      if (back + 1 < need) { try { return strict(b.subarray(0, k)); } catch { /* not UTF-8 either way */ } }
    }
  }
  return new TextDecoder("windows-1252").decode(b);
}

// One credit string, or "" for none. Control characters mean the field was
// never text (a binary tag read as a name), U+FFFD that it was decoded wrong.
export function cleanCredit(s) {
  const t = String(s == null ? "" : s).trim();
  if (!t || PLACEHOLDER.test(t) || /[\u0000-\u001F\u007F-\u009F�]/.test(t)) return "";
  return t;
}

// A fixed-width header field (NSF 0x2E, GBS 0x30, SPC ID666) -> credit.
export function fieldCredit(bytes) { return cleanCredit(decodeTagBytes(bytes)); }

// A PSF-family [TAG] block (the bytes after "[TAG]"): composer= when it has a
// real name, else artist=. The reader's own tags object decodes the block as
// UTF-8 whatever it holds; the credit is decoded here so a Latin-1 name
// survives. A key written twice is one credit ("a, b").
export function psfTagCredit(tagBytes) {
  const got = {composer: [], artist: []};
  for (const line of decodeTagBytes(tagBytes).split("\n")) {
    const i = line.indexOf("=");
    if (i < 0) continue;
    const k = line.slice(0, i).trim().toLowerCase(), v = line.slice(i + 1).trim();
    if (k in got && v) got[k].push(v);
  }
  return cleanCredit(got.composer.join(", ")) || cleanCredit(got.artist.join(", "));
}

// The credit of any PSF-container file (PSF, PSF2, USF and their libraries
// share the header: "PSF", version, reserved size, program size, crc, then
// the two areas, then [TAG]). "" for anything else.
export function psfFileCredit(buf) {
  const d = buf instanceof Uint8Array ? buf : new Uint8Array(buf);
  if (d.length < 16 || d[0] !== 0x50 || d[1] !== 0x53 || d[2] !== 0x46) return "";
  const u32 = o => (d[o] | (d[o + 1] << 8) | (d[o + 2] << 16) | (d[o + 3] << 24)) >>> 0;
  const tagAt = 16 + u32(4) + u32(8);
  if (d.length < tagAt + 5 || String.fromCharCode(d[tagAt], d[tagAt + 1], d[tagAt + 2], d[tagAt + 3], d[tagAt + 4]) !== "[TAG]") return "";
  return psfTagCredit(d.subarray(tagAt + 5));
}

// An album playlist's "# Music by <names>" comment (NES rips' .m3u, written
// by nsfe2m3u from the NSFe auth chunk — not cut at 31 characters as the .nsf
// header is). Text in, the longest real credit out, "" when there is none.
export function musicByCredit(text) {
  let best = "";
  for (const line of String(text || "").split(/\r?\n/)) {
    const m = /^﻿?\s*#\s*Music\s+by\b\s*:?\s*(.*)$/i.exec(line);
    const c = m ? cleanCredit(m[1]) : "";
    if (c.length > best.length) best = c;
  }
  return best;
}
