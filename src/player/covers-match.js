// src/player/covers-match.js (layer 4) — the Retro Player's box-art matcher (docs/plans 2026-12-12-cover-art.md in
// retro-player, §3.2): pure functions over a public box-art database's file lists. A chip rip carries no ROM hash, so a
// game is matched by its title and system alone; a wrong cover is worse than the drawn one, so every tier past the exact
// one refuses a guess. No game or maker name may appear in src/ (the store's bundle scan): the system → list rule reads
// only the part of a list's name after its maker, and the names the tests use live in tests/.

import { SYS_DIRS, sysWord } from "../systems.js";

// Title → key: lower case, no accents, no (…)/[…] tags, no "the" and no "and" (a file name writes "&" as "_"), no
// punctuation, Roman numerals as digits. A title an import made from its folder slug lost its marks ("Name S Quest",
// "A B C D", "Mr O Name" — Josh #577), so the words are joined back by rule, the same on both sides: a run of single
// letters is one word, a lone "s" (or "t" after an "n", "ll", "re", "ve") ends the word before it, a lone "o" starts
// the next.
const COVER_ROMAN = {i: 1, ii: 2, iii: 3, iv: 4, v: 5, vi: 6, vii: 7, viii: 8, ix: 9, x: 10, xi: 11, xii: 12, xiii: 13, xiv: 14, xv: 15, xvi: 16};
export function coverJoinWords(words) {
  const out = [], single = i => i >= 0 && i < words.length && /^[a-z]$/.test(words[i]);
  for (let i = 0; i < words.length; i++) {
    const w = words[i], prev = out.length ? out[out.length - 1] : "";
    if (single(i) && (single(i - 1) || single(i + 1))) { let j = i; while (single(j)) j++; out.push(words.slice(i, j).join("")); i = j - 1; continue; }
    if (/[a-z]$/.test(prev) && (w === "s" || w === "ll" || w === "re" || w === "ve" || (w === "t" && /n$/.test(prev)))) { out[out.length - 1] = prev + w; continue; }
    if (w === "o" && /^[a-z]{2,}$/.test(words[i + 1] || "")) { out.push("o" + words[i + 1]); i++; continue; }
    out.push(w);
  }
  return out;
}
export function coverTitleKey(s) {
  return coverJoinWords(String(s || "").normalize("NFKD").replace(/[̀-ͯ]/g, "").toLowerCase()
    .replace(/\([^)]*\)|\[[^\]]*\]/g, " ").replace(/&/g, " and ").replace(/['’]/g, "")
    .replace(/[^a-z0-9]+/g, " ").trim().split(" ").filter(Boolean))
    .filter(w => w && w !== "the" && w !== "and" && w !== "version").map(w => COVER_ROMAN[w] !== undefined ? String(COVER_ROMAN[w]) : w.replace(/^0+(?=\d)/, "")).join(" ");
}
const coverNums = key => key.split(" ").filter(w => /^\d+$/.test(w)).sort().join(",");
const coverSorted = key => key.split(" ").sort().join(" ");
// a file's name before its first " - " (the subtitle), ours before " - " or ":"
const coverCutFile = base => base.replace(/\s*[([].*$/, "").split(" - ")[0];
const coverCutOurs = title => String(title || "").split(/ - |:/)[0];
// a file's name after its first " - " (its subtitle): "Series 2 - Hero's Island" is known by "Hero's Island"
const coverSubFile = base => { const t = base.replace(/\s*[([].*$/, ""), i = t.indexOf(" - "); return i < 0 ? "" : t.slice(i + 3); };

// Region and release flags, from the file's own tags: "(USA, Europe)", "(Rev 1)", "(Beta)", "(Proto)"
const COVER_REGIONS = ["usa", "world", "europe", "japan"], COVER_REGION_CODES = {us: "usa", eu: "europe", jp: "japan"}; // the codes: older catalogue names
export function coverRegionRank(base) {
  const tags = (String(base).match(/\(([^)]*)\)/g) || []).map(t => t.slice(1, -1).toLowerCase());
  let best = COVER_REGIONS.length;
  for (const t of tags) for (const r of t.split(/\s*,\s*/)) { const i = COVER_REGIONS.indexOf(COVER_REGION_CODES[r] || r); if (i >= 0 && i < best) best = i; }
  return best;
}
export function coverIsPre(base) { return /\((?:[^)]*[ ,])?(beta|proto|demo|sample)\b[^)]*\)|\[p\]/i.test(base); } // never before a real release, whatever its region
export function coverIsAlt(base) { return /\((rev|beta|proto|demo|sample|alt|pirate|unl)[^)]*\)|\[(h|b|t|tr|a|o|f|p)\b[^\]]*\]/i.test(base); } // and an old catalogue's [h]ack, [b]ad dump, [tr]anslation

// A list's entries → its picture file names: blobs (mode 100644) ending .png. Git symlinks (mode 120000) are left out:
// the raw host answers those with a line of text, not a picture.
export function coverTreeNames(tree) {
  const t = tree && Array.isArray(tree.tree) ? tree.tree : [];
  return t.filter(e => e && e.type === "blob" && e.mode === "100644" && /\.png$/i.test(e.path || "")).map(e => e.path);
}

// System (its folder) → the database's list(s) for it, by the part of the list's name after its last "_-_" (that part holds no
// maker name). A rule that finds no list, or more than it expects, finds none: no guess.
export const COVER_SYSTEM_RULES = {
  nes: {n: 1, test: (sys) => /Entertainment_System$/.test(sys) && !/Super/.test(sys)},
  snes: {n: 1, test: (sys) => /Entertainment_System$/.test(sys) && /Super/.test(sys)},
  "game-boy": {n: 2, test: (sys) => sys === "Game_Boy" || sys === "Game_Boy_Color", order: sys => sys === "Game_Boy" ? 0 : 1}, // a Color game's box is only in the Color list; on a tie the plain one wins
  n64: {n: 1, test: (sys) => /._64$/.test(sys)}, // never a bare "64" (a home computer's list)
  genesis: {n: 1, test: (sys, name) => /Mega_Drive_-_Genesis$/.test(name)},
  ps1: {n: 1, test: (sys) => sys === "PlayStation"},
  ps2: {n: 1, test: (sys) => sys === "PlayStation_2"},
};
export function coverRuleOf(system) { // a game's system as the Library shows it (g.system, whatever the names are) → its rule
  const s = SYS_DIRS.find(([key]) => sysWord(key) === system);
  return s ? COVER_SYSTEM_RULES[s[1]] : undefined;
}
export function coverReposFor(system, repos) { // → [{name, branch}] or [] (no rule, none found, or more than expected)
  const rule = coverRuleOf(system);
  if (!rule || !Array.isArray(repos)) return [];
  const sysOf = name => String(name).split("_-_").pop();
  const hit = repos.filter(r => r && r.name && rule.test(sysOf(r.name), r.name)).map(r => ({name: r.name, branch: r.default_branch || r.branch || ""}));
  if (hit.length !== rule.n || hit.some(r => !r.branch)) return [];
  if (rule.order) hit.sort((a, b) => rule.order(sysOf(a.name)) - rule.order(sysOf(b.name)));
  return hit;
}

// Prepared file list: [[names of list 0], [names of list 1]] → entries with their keys, made once per pick
export function coverIndex(lists) {
  const out = [];
  (lists || []).forEach((names, list) => {
    for (const name of names || []) {
      const base = String(name).replace(/\.png$/i, "");
      const key = coverTitleKey(base);
      if (!key) continue;
      out.push({name, base, list, key, sorted: coverSorted(key), nums: coverNums(key), cut: coverTitleKey(coverCutFile(base)), sub: coverTitleKey(coverSubFile(base)), words: new Set(key.split(" ")),
        region: coverRegionRank(base), pre: coverIsPre(base) ? 1 : 0, alt: coverIsAlt(base) ? 1 : 0, tags: (base.match(/[([]/g) || []).length});
    }
  });
  return out;
}
export const COVER_JACCARD = 0.8;
const coverJaccard = (a, b) => { let n = 0; for (const w of a) if (b.has(w)) n++; return n / (a.size + b.size - n); };
const coverPrefer = (a, b) => a.pre - b.pre || a.region - b.region || a.alt - b.alt || a.tags - b.tags || a.list - b.list || a.name.localeCompare(b.name); // fewest tags: the plain release before a re-release or a collection

// The files that are this game, best first (US box, then World, Europe, Japan; a plain release before a revision, a
// beta or a re-release; the first list before the second), or [] when nothing clears the bar. Tiers: the same key; the same words in
// any order; the short-title rule (the tag has no subtitle, or the file's whole name is ours cut at its subtitle) when
// exactly one game fits; ours is the file's whole subtitle ("Hero's Island"), one game only; the best word overlap ≥ 0.8. Past the first tier the numbers must be the same set: a "2"
// never becomes a "3" or no number at all.
export function coverCandidates(title, index) {
  const c = coverCandidatesExact(title, index);
  if (c.length) return c;
  const k = coverTitleKey(title), words = k.split(" ");
  if (!k || !index || !index.length) return [];
  // an initialism ("ABCD 2") → the one name whose first words start with those letters; a first game's "1" or none ("X 1" ↔ "X")
  if (/^[a-z]{3,6}$/.test(words[0])) {
    const names = new Set();
    for (const e of index) { const w = e.key.split(" "); if (w.length >= words[0].length && w.slice(0, words[0].length).map(x => x[0]).join("") === words[0]) names.add(w.slice(0, words[0].length).join(" ")); }
    if (names.size === 1) { const r = coverCandidatesExact([...names][0] + " " + words.slice(1).join(" "), index); if (r.length) return r; }
  }
  if (words.length > 1 && words[words.length - 1] === "1") return coverCandidatesExact(words.slice(0, -1).join(" "), index);
  if (!/\d/.test(k)) return coverCandidatesExact(k + " 1", index);
  return [];
}
function coverCandidatesExact(title, index) {
  const k = coverTitleKey(title);
  if (!k || !index || !index.length) return [];
  const nums = coverNums(k), sorted = coverSorted(k), cutOurs = coverTitleKey(coverCutOurs(title));
  const group = list => list.slice().sort(coverPrefer);
  let hit = index.filter(e => e.key === k);
  if (hit.length) return group(hit);
  const same = e => e.nums === nums;
  hit = index.filter(e => same(e) && e.sorted === sorted);
  if (hit.length) return group(hit.filter(e => e.key === group(hit)[0].key));
  hit = index.filter(e => same(e) && (e.cut === k || (cutOurs !== k && e.key === cutOurs)));
  if (hit.length && new Set(hit.map(e => e.key)).size === 1) return group(hit);
  if (hit.length) return []; // two games fit the short title: no guess
  hit = index.filter(e => e.sub === k && coverNums(e.sub) === nums); // ours is the file's whole subtitle, one game only
  if (hit.length && new Set(hit.map(e => e.key)).size === 1) return group(hit);
  if (hit.length) return [];
  const mine = new Set(k.split(" "));
  let best = 0, keys = new Set();
  for (const e of index) {
    if (!same(e)) continue;
    const j = coverJaccard(mine, e.words);
    if (j > best + 1e-9) { best = j; keys = new Set([e.key]); } else if (Math.abs(j - best) <= 1e-9) keys.add(e.key);
  }
  if (best < COVER_JACCARD || keys.size !== 1) return [];
  const key = [...keys][0];
  return group(index.filter(e => e.key === key));
}
// A game known by more than one name — its title, then the names of the files he imported it from (a zip's initialism,
// a one-file rip's "names-quest"): the first name that finds a game wins. Each
// name gets every tier, so a file name refuses a guess exactly as a title does.
export function coverCandidatesAny(names, index) {
  const seen = new Set();
  for (const n of names || []) {
    const k = coverTitleKey(n);
    if (!k || seen.has(k)) continue;
    seen.add(k);
    const c = coverCandidates(n, index);
    if (c.length) return c;
  }
  return [];
}
// ---- regions (to-do #408, Josh #582/#583): the album's slides are one box per region, and Settings › Covers for all
// games picks a region for every game. A file's region is the region words of its first tag that has any.
const COVER_REGION_WORDS = {usa: "USA", us: "USA", japan: "Japan", jp: "Japan", europe: "Europe", eu: "Europe", world: "World",
  asia: "Asia", korea: "Korea", china: "China", taiwan: "Taiwan", "hong kong": "Hong Kong", australia: "Australia", brazil: "Brazil",
  canada: "Canada", france: "France", germany: "Germany", spain: "Spain", italy: "Italy", "united kingdom": "United Kingdom", uk: "United Kingdom",
  netherlands: "Netherlands", sweden: "Sweden", scandinavia: "Scandinavia", russia: "Russia", portugal: "Portugal", denmark: "Denmark", finland: "Finland", norway: "Norway"};
const COVER_EUROPE_LANDS = new Set(["France", "Germany", "Spain", "Italy", "United Kingdom", "Netherlands", "Sweden", "Scandinavia", "Australia", "Portugal", "Denmark", "Finland", "Norway"]); // PAL boxes
export const COVER_REGION_PICKS = {usa: "USA", japan: "Japan", europe: "Europe"};
export function coverRegionLabel(base) {
  for (const t of String(base).match(/\(([^)]*)\)/g) || []) {
    const words = t.slice(1, -1).split(/\s*,\s*/).map(w => COVER_REGION_WORDS[w.toLowerCase()]).filter(Boolean);
    if (words.length) return [...new Set(words)].join(", ");
  }
  return "";
}
// how well a label fits a wanted region (usa | japan | europe): 3 only that region, 2 among others, 1 a European
// country for europe, 0 no
export function coverRegionFit(label, want) {
  const name = COVER_REGION_PICKS[want];
  if (!name || !label) return 0;
  const parts = label.split(", ");
  if (label === name) return 3; // its own box before a shared one ("USA, Europe")
  if (parts.includes(name)) return 2;
  return want === "europe" && parts.some(p => COVER_EUROPE_LANDS.has(p)) ? 1 : 0;
}
// the files of this game, by every name it is known by (one name may find the Japanese release, another the US one),
// best first; then the wanted region's (if any) ahead of the rest, keeping that order inside each group
export function coverCandidatesAll(names, index) {
  const seen = new Set(), keys = new Set(), out = [];
  for (const n of names || []) {
    const k = coverTitleKey(n);
    if (!k || keys.has(k)) continue;
    keys.add(k);
    for (const e of coverCandidates(n, index)) if (!seen.has(e.name + "|" + e.list)) { seen.add(e.name + "|" + e.list); out.push(e); }
  }
  return out.sort(coverPrefer);
}
export function coverRegionFirst(cands, want) {
  if (!COVER_REGION_PICKS[want]) return cands;
  const fit = e => coverRegionFit(coverRegionLabel(e.base), want);
  return cands.map((e, i) => [e, i]).sort((a, b) => fit(b[0]) - fit(a[0]) || a[1] - b[1]).map(x => x[0]);
}
// The album's slides: one file per region label, the best of each. Left out while anything else is there: a
// pre-release, a file with no region (an old catalogue's dump), a shared label whose regions each have their own box
// ("USA, Europe" beside "USA" and "Europe": a re-release of one of them).
export const COVER_ALT_MAX = 10;
export function coverAltPick(cands, max = COVER_ALT_MAX) {
  const rel = (cands || []).filter(e => !e.pre), list = rel.length ? rel : (cands || []);
  const byLabel = new Map();
  for (const e of list) { const l = coverRegionLabel(e.base); if (!byLabel.has(l)) byLabel.set(l, e); }
  if (byLabel.size > 1) byLabel.delete("");
  for (const l of [...byLabel.keys()]) { const parts = l.split(", "); if (parts.length > 1 && parts.every(p => byLabel.has(p))) byLabel.delete(l); }
  return [...byLabel.values()].slice(0, max);
}
export function coverPick(title, index) { const c = coverCandidates(title, index); return c.length ? c[0] : null; }

// Choose a cover…: the n closest names for a typed or known title, by word overlap (any number), one per file
export function coverNearest(query, index, n = 12) {
  const k = coverTitleKey(query);
  if (!k || !index) return [];
  const mine = new Set(k.split(" "));
  const scored = [];
  for (const e of index) {
    let s = coverJaccard(mine, e.words);
    if (e.key === k) s += 2; else if (e.key.startsWith(k) || e.cut === k) s += 1;
    if (s > 0) scored.push([s, e]);
  }
  return scored.sort((a, b) => b[0] - a[0] || coverPrefer(a[1], b[1])).slice(0, n).map(x => x[1]);
}
