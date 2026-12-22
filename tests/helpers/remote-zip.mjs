// tests/helpers/remote-zip.mjs — files out of a zip on a public server, read in ranges (the server's own zip is
// never downloaded whole: a PS2 set is hundreds of MB). Used by tests/formats.test.mjs for the game rips that cannot
// be committed (tools/no-game-data.mjs: nothing from a game file travels in this repo). Each file is cached in the OS
// temp folder; every function answers null when the server cannot be reached, and the test skips (offline CI, a Mac
// on a plane). The bytes are untrusted input to the importer only — never run or evaluated.
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { createHash } from "node:crypto";
import { inflateRawSync } from "node:zlib";
import { ZIP_TAIL, zipEocdOf, zipCdEntries, zipLocalHeaderLength } from "../../src/import/zip.js";

export const CACHE = path.join(tmpdir(), "night-roll-format-samples");
const UA = {"User-Agent": "Mozilla/5.0"};

async function range(url, headers) {
  const res = await fetch(url, {headers: {...UA, ...headers}, signal: AbortSignal.timeout(60000)});
  if (res.status !== 206 && res.status !== 200) throw new Error(url + " answered " + res.status);
  return {res, bytes: new Uint8Array(await res.arrayBuffer())};
}

// the zip's entries [{name, method, csize, usize, offset}], or null offline
export async function remoteZipEntries(url) {
  try {
    const {bytes: tail} = await range(url, {Range: "bytes=-" + ZIP_TAIL});
    const eocd = zipEocdOf(tail);
    const {bytes: cd} = await range(url, {Range: "bytes=" + eocd.cdOff + "-" + (eocd.cdOff + eocd.cdSize - 1)});
    return zipCdEntries(cd, 0, eocd.count);
  } catch (err) { return null; }
}

// one entry's bytes, cached; null offline
export async function remoteZipFile(url, entry) {
  const key = createHash("sha256").update(url + "\0" + entry.name).digest("hex").slice(0, 24);
  mkdirSync(CACHE, {recursive: true});
  const file = path.join(CACHE, key + ".bin");
  if (existsSync(file)) return new Uint8Array(readFileSync(file));
  try {
    const {bytes: head} = await range(url, {Range: "bytes=" + entry.offset + "-" + (entry.offset + 29)});
    const start = entry.offset + zipLocalHeaderLength(head);
    const {bytes: raw} = await range(url, {Range: "bytes=" + start + "-" + (start + entry.csize - 1)});
    const out = entry.method === 0 ? raw : entry.method === 8 ? new Uint8Array(inflateRawSync(raw)) : null;
    if (!out || out.length !== entry.usize) throw new Error(entry.name + ": unreadable");
    writeFileSync(file, out);
    return out;
  } catch (err) { return null; }
}

// {name → bytes} for the entries `want` picks (a function of the entry), or null offline
export async function remoteZipFiles(url, want) {
  const entries = await remoteZipEntries(url);
  if (!entries) return null;
  const out = {};
  for (const en of entries.filter(e => !e.dir && want(e, entries))) {
    const b = await remoteZipFile(url, en);
    if (!b) return null;
    out[en.name.split("/").pop()] = b;
  }
  return out;
}
