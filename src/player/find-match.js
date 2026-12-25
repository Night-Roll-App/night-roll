// src/player/find-match.js (layer 4) — the names behind Find a game (./find.js): pure functions, no DOM and no S. The
// public box-art database's file lists (./covers-match.js) hold one name per region, revision and bad copy; here they
// become one entry per game, and what a person types, with its spelling, finds the entry he means. All of it runs on
// the device. No game's name may stand in src/ (the store's bundle scan): the tests' names are in tests/.
import { coverTitleKey, coverRegionRank, coverIsPre, coverIsAlt } from "./covers-match.js";

// ---- names → games
const FIND_JUNK = /\[(h|b|p|t|tr|o|f|t-en)\d*\b[^\]]*\]|\[[^\]]*\bhack\b[^\]]*\]|\[[^\]]*\bport\]|\((hack|pirate|bootleg|bios|aftermarket|homebrew|multicart|manual|unknown)\b[^)]*\)|\([^)]*(conversion|game jam[^)]*)\)|\((program|test program|utility)\)|\bredux\b/i; // a copy or a hobbyist's work, not a game anybody had on a shelf
const FIND_REV = /\s+Rev[ -](PRG ?\d|[A-Z\d])(?=\s*([([,]|$))/i; // a revision written without its brackets
export function findKey(name) { return coverTitleKey(name).replace(/ /g, ""); } // "Some Quest 2", "somequest 2" and "Some Quest II" are one game
// a file's name as a person writes it: the tags go, "_" is what a file name cannot hold, "Quest, The - Part" is "The Quest: Part"
export function findTitle(base) {
  let t = String(base || "").replace(/\s*[([].*$/, "").trim();
  t = t.replace(/ _ /g, " & ").replace(/_$/, "?").replace(/_ /g, ": ").replace(/_/g, "/");
  t = t.replace(/^(.+?), (The|A|An|Les|Le|La|Die|Der|Das|El|Los)(?= - |$)/, "$2 $1");
  return t.replace(/ - /, ": ");
}
// what a long name is called for short: the first letters of all of it and of the parts before and after its ": ", with and without a, of, the
const FIND_SMALL = new Set(["the", "a", "an", "of", "and", "to", "in", "no"]);
export function findShorts(title) {
  const out = new Set();
  for (const part of [title, title.split(": ")[0], title.split(": ").slice(1).join(" ")]) {
    const w = coverTitleKey(part.replace(/\b(the|and)\b/gi, "$1x")).split(" ").filter(Boolean).map(x => x === "thex" ? "the" : x === "andx" ? "and" : x), say = l => l.map(x => /^\d+$/.test(x) ? x : x[0]).join("");
    if (w.length > 1) { out.add(say(w)); out.add(say(w.filter(x => !FIND_SMALL.has(x)))); }
    // as written too: a number in roman letters and a word all in capitals stay whole ("qx" for "Quest X", "srpg" for "Some RPG"), and a first "A" may go
    const raw = part.normalize("NFKD").replace(/[̀-ͯ'’.]/g, "").split(/[^A-Za-z0-9]+/).filter(Boolean).map(x => /^\d+$|^[IVX]+$|^[A-Z]{3,4}$/.test(x) ? x.toLowerCase() : x[0].toLowerCase());
    if (raw.length > 1 && title !== title.toUpperCase()) { out.add(raw.join("")); if (/^(a|an|the) /i.test(part)) out.add(raw.slice(1).join("")); }
  }
  return [...out].filter(s => s.length > 1);
}
export function findYear(base) { // a "(1990-02)" tag: only some lists have it
  const m = /\((\d{4})(?:-\d\d){0,2}\)/.exec(String(base || "")), y = m ? +m[1] : 0;
  return y >= 1977 && y <= 2012 ? y : 0;
}
// one system's lists ([[names of list 0], …]) → [{key, words, short: its initials, shorts: all of them, name, system, year, n: copies, pop: 0 … 1 how many copies for that system, pre, files: [[list, file name], …]}]
export const FIND_FILES = 3; // how many of a game's pictures are tried
export function findGames(lists, system) {
  const by = new Map(), all = new Map(); // all: how many copies the lists hold, bad ones too: the games everybody had have many
  (lists || []).forEach((names, list) => {
    for (const file of names || []) {
      const base = String(file).replace(/\.png$/i, "").replace(FIND_REV, "");
      const words = coverTitleKey(base), key = words.replace(/ /g, "");
      if (!key) continue;
      all.set(key, (all.get(key) || 0) + 1);
      if (FIND_JUNK.test(base)) continue;
      const e = {file, base, words, list, region: coverRegionRank(base), pre: coverIsPre(base) ? 1 : 0, alt: coverIsAlt(base) ? 1 : 0, tags: (base.match(/[([]/g) || []).length};
      const g = by.get(key);
      if (g) g.push(e); else by.set(key, [e]);
    }
  });
  const out = [];
  for (const [key, es] of by) {
    es.sort((a, b) => a.pre - b.pre || a.region - b.region || a.alt - b.alt || a.tags - b.tags || a.list - b.list || (a.file < b.file ? -1 : 1));
    const years = es.filter(e => !e.pre).map(e => findYear(e.base)).filter(Boolean), best = es[0];
    const words = best.words.split(" ");
    out.push({key, words, short: words.map(x => /^\d+$/.test(x) ? x : x[0]).join(""), shorts: findShorts(findTitle(best.base)), name: findTitle(best.base), system, year: years.length ? Math.min(...years) : 0, n: all.get(key), pre: best.pre, west: best.region < 3 ? 1 : 0, files: es.slice(0, FIND_FILES).map(e => [e.list, e.file])});
  }
  const most = out.map(g => g.n).sort((a, b) => b - a)[Math.floor(out.length / 50)] || 1; // the lists differ: one keeps every bad copy, another one file a region
  for (const g of out) g.pop = Math.min(1, Math.log2(g.n) / Math.max(1, Math.log2(most)));
  return out;
}

// ---- what he typed → games
const FIND_SAME = {brothers: "bros", brother: "bros", doctor: "dr", mister: "mr", versus: "vs", one: "1", two: "2", three: "3", four: "4", five: "5", six: "6", seven: "7", eight: "8", nine: "9", ten: "10", pt: "part"};
// the edits between two words (a letter wrong, missing, extra, or two swapped), or max + 1 once it is past max
export function findEdits(a, b, max) {
  if (Math.abs(a.length - b.length) > max) return max + 1;
  let before = [], prev = Array.from({length: b.length + 1}, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    const row = [i]; let low = i;
    for (let k = 1; k <= b.length; k++) {
      let v = Math.min(prev[k] + 1, row[k - 1] + 1, prev[k - 1] + (a[i - 1] === b[k - 1] ? 0 : 1));
      if (i > 1 && k > 1 && a[i - 1] === b[k - 2] && a[i - 2] === b[k - 1]) v = Math.min(v, before[k - 2] + 1);
      row.push(v); if (v < low) low = v;
    }
    if (low > max) return max + 1;
    before = prev; prev = row;
  }
  return prev[b.length];
}
// one typed word against one word of a name: 1 the same … 0 another word. last: he may still be typing it
export function findWordFit(q, w, last) {
  if (q === w) return 1;
  const digits = /^\d+$/;
  if (digits.test(q) || digits.test(w)) return 0; // a 2 is never a 3, and a year is no typing slip
  if (w.startsWith(q)) return last ? 0.7 + 0.25 * q.length / w.length : q.length > 2 ? 0.5 + 0.35 * q.length / w.length : 0;
  if (q.length < 4 || /\d/.test(q)) return 0; // "quest3" is not a slip of "quest"
  const max = q.length > 7 && q[0] === w[0] ? 2 : 1, d = findEdits(q, w, max);
  if (q.length < 5 && (w.length < q.length || w.length === q.length && [...q].sort().join() !== [...w].sort().join())) return 0; // a short word is not another short word: only a letter left out, or two swapped
  if (d <= max) return (d === 1 ? 0.75 : 0.6) - (q[0] === w[0] ? 0 : 0.1);
  if (last && q.length > 4 && w.length > q.length && q[0] === w[0]) for (const n of [q.length, q.length + 1, q.length - 1]) if (findEdits(q, w.slice(0, n), 1) <= 1) return 0.5;
  return 0;
}
const FIND_LIGHT = new Set(["super", "legend", "of", "new", "a"]); // words so common in names that a person leaves them out: "quest" means "Super Quest" too
const FIND_LETTER = {1: "i", 5: "v", 10: "x"};
// the entries once, then every search over them: each different word is measured once per search
export function findIndexOf(games) {
  const words = new Map(), at = w => { let i = words.get(w); if (i === undefined) words.set(w, i = words.size); return i; };
  const rows = games.map(g => {
    const w = g.words, pairs = w.slice(1).map((x, i) => (FIND_LETTER[w[i]] || w[i]) + x); // "xquest" for "X-Quest", whose X reads as a 10
    return {g, one: w.map(at), two: pairs.map(at), light: w.map(x => FIND_LIGHT.has(x)), core: w.slice(Math.max(0, w.findIndex(x => !FIND_LIGHT.has(x)))).join("")};
  });
  return {rows, words: [...words.keys()]};
}
export function findQuery(q) { // → the typed words, each as the forms it may have: ["6", "vi"]
  const raw = String(q || "").normalize("NFKD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/&/g, " and ").replace(/['’.]/g, "").replace(/[^a-z0-9]+/g, " ").trim().split(" ").filter(Boolean);
  const said = raw.filter(w => w !== "the" && w !== "and"), use = said.length ? said : raw;
  return use.map(w => [...new Set([coverTitleKey(w) || w, w, FIND_SAME[w] || w])]);
}
// → [{g, score, whole}] best first. A name with every typed word in it (whole); of three words or more, one may be wrong
export const FIND_LEAST = 2; // letters before a search answers
export function findSearch(index, q) {
  const zeros = String(q || "").match(/\b0+\d+\b/g) || [];
  const typed = findQuery(q), flat = typed.map(f => f[0]).join("");
  if (typed.map(f => f[f.length > 1 ? 1 : 0]).join("").length < FIND_LEAST && !/\d/.test(flat)) return [];
  const fits = new Map(), fit = (forms, last) => { // → Float32Array: every known word against this typed one
    const id = forms.join("|") + last;
    if (!fits.has(id)) { const a = new Float32Array(index.words.length); let any = false; for (let i = 0; i < a.length; i++) { let best = 0; for (const f of forms) { const v = findWordFit(f, index.words[i], last); if (v > best) best = v; } a[i] = best; if (best) any = true; } fits.set(id, any ? a : null); }
    return fits.get(id);
  };
  // the typed words as they are, and with each neighbouring pair as one word ("some quest" for "Somequest")
  const ways = [typed.map((f, i) => fit(f, i === typed.length - 1))];
  for (let i = 0; i + 1 < typed.length && i < 5; i++) { const f = fit([typed[i][0] + typed[i + 1][0]], i + 2 === typed.length); if (f) ways.push([...typed.slice(0, i).map(x => fit(x, false)), f, ...typed.slice(i + 2).map((x, k) => fit(x, i + 2 + k === typed.length - 1))]); }
  const out = [];
  for (const r of index.rows) {
    const g = r.g; let best = 0, whole = false;
    for (const way of ways) {
      let sum = 0, miss = 0, first = false, number = false; const used = new Set();
      for (let k = 0; k < way.length; k++) {
        const f = way[k]; let top = 0, where = -1, wide = false;
        if (f) { for (let i = 0; i < r.one.length; i++) { const v = f[r.one[i]]; if (v > top && !(used.has(i) && way.length > 1)) { top = v; where = i; wide = false; } } for (let i = 0; i < r.two.length; i++) { const v = f[r.two[i]] * 0.97; if (v > top && v > 0.65) { top = v; where = i; wide = true; } } }
        if (!top) { miss++; if (k < typed.length && /^\d+$/.test(typed[k][0])) { if (typed[k][0] === "1" && k && !/\d/.test(g.key)) { miss--; sum += 0.9; } else number = true; } continue; } // "quest 1" is the one without a number
        used.add(where); if (wide) used.add(where + 1);
        if (k === 0 && r.light.slice(0, where).every(Boolean)) first = true;
        sum += top;
      }
      if (miss && (miss > 1 || way.length < 3 || number)) continue; // the number is what tells two games of a series apart
      const v = 100 * sum / way.length - (miss ? 25 : 0) + 6 * used.size / r.light.filter((x, i) => !x || used.has(i)).length + (first ? 3 : 0);
      if (v > best) best = v;
      if (!miss) whole = true;
    }
    let named = 0; // the name itself, its beginning, or its initials
    if (g.key === flat || typed.length > 1 && g.key + "1" === flat) named = Math.max(best, 100) + 60;
    else if (flat.length > 3 && (g.key.startsWith(flat) || r.core.startsWith(flat))) named = Math.max(best, 100) + 8;
    else if (/^[a-z]{2,6}\d*$/.test(flat) && g.shorts.some(s => s === flat)) named = /\d/.test(flat) ? 128 : flat.length > 3 ? 100 : 86;
    best = Math.max(best, named);
    if (best && zeros.length && !zeros.every(z => g.name.split(/\W+/).includes(z))) best -= 25; // "007" is not a 7
    if (best) out.push({g, whole: whole || !!named, score: best + 18 * g.pop + (g.west ? 12 : 0) - (g.pre ? 30 : 0) - (g.system === "game-boy" ? 3 : 0)}); // the games many had come first, a pocket version after the big one
  }
  return out.sort((a, b) => b.score - a.score || a.g.words.length - b.g.words.length || (a.g.name < b.g.name ? -1 : 1));
}
// weak guesses under a good answer are noise: they go once something fits well
export function findCut(hits) { const top = hits.length ? hits[0].score : 0; return hits.filter(h => h.score >= Math.min(82, top * 0.62)); }

// ---- the way back: is the file he opened the game he looked for?
const FIND_NOISE = /\b(nsfe?|spc|rsn|gbs|vgm|vgz|psf2?|minipsf2?|usf|miniusf|zip|rar|7z|ost|soundtrack|music|rip|ripped|complete|original|game|gamerip)\b/gi;
// names: what the file and its own tags say. system words (the app's own, passed in) and the words of a rip's file name are left out
export function findSameGame(names, want, noise = []) {
  const words = new Set(noise.map(w => String(w).toLowerCase()));
  const first = want.short || "";
  return names.some(n => {
    const bare = String(n || "").replace(/[_+]|%20/g, " ").replace(/([a-z])\.(?=[a-z]{3,})/gi, "$1 "), cut = bare.replace(FIND_NOISE, " ").replace(/\s+/g, " ").split(" ").filter(w => !words.has(w.toLowerCase())).join(" ").replace(/[\s-]+$/, "");
    const a = findKey(bare), b = findKey(cut);
    return !!a && (a === want.key || b === want.key || first.length > 2 && b === first);
  });
}
