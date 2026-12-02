// tools/libname.mjs — resolve a PSF/PSF2/USF/GSF/2SF `_lib` tag against the
// file names actually given. Pure; shared by every loader (page, worker, CLI).
// Archives slugify file names ("Final Fantasy 7.psflib" -> final-fantasy-7.psflib),
// so the tag and the file differ by case AND punctuation. Order: exact,
// case-insensitive, then "loose" (case folded, runs of non-alphanumerics
// dropped, same extension) — accepted only when exactly ONE file matches.
// Two loose matches = ambiguous = undefined (reported missing).
const baseOf = n => String(n || "").split(/[\\/]/).pop();
const loose = n => { const b = baseOf(n).toLowerCase(), m = /^(.*?)(\.[a-z0-9]+)?$/.exec(b); return m[1].replace(/[^a-z0-9]+/g, "") + (m[2] || ""); };
export function libKey(keys, name) {
  const ks = [...keys];
  const want = baseOf(name);
  const exact = ks.find(k => baseOf(k) === want); if (exact !== undefined) return exact;
  const lc = ks.filter(k => baseOf(k).toLowerCase() === want.toLowerCase()); if (lc.length === 1) return lc[0];
  if (lc.length > 1) return undefined;
  const lo = ks.filter(k => loose(k) === loose(name));
  return lo.length === 1 ? lo[0] : undefined;
}
export function libLookup(map, name) { const k = libKey(Object.keys(map || {}), name); return k === undefined ? undefined : map[k]; }
