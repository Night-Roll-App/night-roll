// tools/phone-library.mjs — a phone's stored library as [[key, value]] pairs of its localStorage, read from either
//  - the WebKit localstorage.sqlite3 a dev build's app container holds (xcrun devicectl device copy from
//    --domain-type appDataContainer --domain-identifier com.joshcough.nightroll.player.dev --source Library/WebKit
//    --destination <dir>; the file is under WebsiteData/Default/<salt>/<salt>/LocalStorage/), or
//  - an Export everything folder (raw/localStorage/*.json).
// Read only: sqlite3 is opened -readonly, so the pulled copy stays the phone's bytes. Its -wal file must sit beside it
// (WebKit keeps recent writes there; without it the newest keys are missing).
import { readFileSync, readdirSync, statSync, existsSync } from "node:fs";
import { spawnSync } from "node:child_process";
import path from "node:path";

export function libraryEntries(p) {
  const st = statSync(p);
  if (st.isFile()) { // localstorage.sqlite3: ItemTable(key TEXT, value BLOB UTF-16LE)
    const q = spawnSync("sqlite3", ["-readonly", p, "SELECT key, hex(value) FROM ItemTable"], {encoding: "utf8", maxBuffer: 1 << 30});
    if (q.status !== 0) throw new Error("sqlite3: " + q.stderr);
    return q.stdout.split("\n").filter(Boolean).map(l => { const i = l.indexOf("|"); return [l.slice(0, i), Buffer.from(l.slice(i + 1), "hex").toString("utf16le")]; });
  }
  const dir = existsSync(path.join(p, "raw/localStorage")) ? path.join(p, "raw/localStorage") : p;
  const dec = s => s.replace(/%2F/g, "/").replace(/%7C/g, "|").replace(/%25/g, "%");
  return readdirSync(dir).filter(f => f.endsWith(".json")).map(f => [dec(f.slice(0, -5)), readFileSync(path.join(dir, f), "utf8")]);
}
export const isLibrary = p => { const st = statSync(p); return st.isFile() ? /\.sqlite3?$/i.test(p) : existsSync(path.join(p, "raw/localStorage")); };
