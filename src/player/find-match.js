// src/player/find-match.js (layer 4) — the names behind Find a game (./find.js): pure functions, no DOM and no S. The
// public box-art database's file lists (./covers-match.js) hold one name per region, revision and bad copy; here they
// become one entry per game, and what a person types, with its spelling, finds the entry he means. All of it runs on
// the device. No game's name may stand in src/ (the store's bundle scan): the tests' names are in tests/.
// What the lists cannot say, ./find-nicks.js does: what players call a game, and which two names are one game, as hashes.
import { coverTitleKey, coverRegionRank, coverIsPre, coverIsAlt } from "./covers-match.js";
import { FIND_SAME_GAME, FIND_NICKS } from "./find-nicks.js";

// ---- names → games
const FIND_JUNK = /\[(h|b|p|t|tr|o|f|t-en)\d*\b[^\]]*\]|\[[^\]]*\bhack\b[^\]]*\]|\[[^\]]*\bport\]|\((hack|pirate|bootleg|bios|aftermarket|homebrew|multicart|manual|unknown)\b[^)]*\)|\([^)]*(conversion|game jam[^)]*)\)|\((program|test program|utility)\)|\bredux\b/i; // a copy or a hobbyist's work, not a game anybody had on a shelf
const FIND_REV = /\s+Rev[ -](PRG ?\d|[A-Z\d])(?=\s*([([,]|$))/i; // a revision written without its brackets
export function findKey(name) { return coverTitleKey(name).replace(/ /g, ""); } // "Some Quest 2", "somequest 2" and "Some Quest II" are one game
export function findHash(s) { let h = 0x811c9dc5; for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 0x01000193); return h >>> 0; } // FNV-1a
const FIND_FIRST = new Map(FIND_SAME_GAME.flatMap(ids => ids.map((h, i) => [h, [ids[0], i]]))); // a name's hash → [its game's best known name, its own place among the names]
// the game a key is, on one system: the same for each of its names, a title in another country too
export function findId(system, key) { const h = findHash(system + "|" + key), f = FIND_FIRST.get(h); return f ? f[0] : h; }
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
    // as written too: a number in roman letters and a word all in capitals stay whole ("qx" for "Quest X", "qx2" for "Quest X2", "srpg" for "Some RPG"), and a first "A" may go
    const raw = part.normalize("NFKD").replace(/[̀-ͯ'’.]/g, "").split(/[^A-Za-z0-9]+/).filter(Boolean).map(x => /^\d+$|^[IVX]+$|^[A-Z]{3,4}$|^[A-Z]\d+$/.test(x) ? x.toLowerCase() : x[0].toLowerCase());
    if (raw.length > 1 && title !== title.toUpperCase()) { out.add(raw.join("")); if (/^(a|an|the) /i.test(part)) out.add(raw.slice(1).join("")); }
  }
  return [...out].filter(s => s.length > 1);
}
export function findYear(base) { // a "(1990-02)" tag: only some lists have it
  const m = /\((\d{4})(?:-\d\d){0,2}\)/.exec(String(base || "")), y = m ? +m[1] : 0;
  return y >= 1977 && y <= 2012 ? y : 0;
}
// one system's lists ([[names of list 0], …]) → [{id: the game's (findId), also: its other names, best known first, each {key, words, short, shorts, name, pop, west, pre}, key, words, short: its initials, shorts: all of them, name, system, year, n: copies, pop: 0 … 1 how many copies for that system, pre, files: [[list, file name], …]}]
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
  const out = [], same = new Map(); // same: a game's names, one entry each until they are joined
  for (const [key, es] of by) {
    es.sort((a, b) => a.pre - b.pre || a.region - b.region || a.alt - b.alt || a.tags - b.tags || a.list - b.list || (a.file < b.file ? -1 : 1));
    const years = es.filter(e => !e.pre).map(e => findYear(e.base)).filter(Boolean), best = es[0];
    const words = best.words.split(" ");
    const id = findId(system, key), one = {id, also: [], key, words, short: words.map(x => /^\d+$/.test(x) ? x : x[0]).join(""), shorts: findShorts(findTitle(best.base)), name: findTitle(best.base), system, year: years.length ? Math.min(...years) : 0, n: all.get(key), pre: best.pre, west: best.region < 3 ? 1 : 0, files: es.slice(0, FIND_FILES).map(e => [e.list, e.file])};
    if (same.has(id)) same.get(id).push(one); else same.set(id, [one]);
  }
  const every = [...same.values()].flat(), most = every.map(g => g.n).sort((a, b) => b - a)[Math.floor(every.length / 50)] || 1; // the lists differ: one keeps every bad copy, another one file a region
  for (const g of every) g.pop = Math.min(1, Math.log2(g.n) / Math.max(1, Math.log2(most)));
  const place = g => (FIND_FIRST.get(findHash(system + "|" + g.key)) || [0, 0])[1];
  for (const names of same.values()) {
    if (names.length < 2) { out.push(names[0]); continue; }
    names.sort((a, b) => place(a) - place(b));
    const years = names.map(g => g.year).filter(Boolean);
    out.push({...names[0], also: names.slice(1).map(({key, words, short, shorts, name, pop, west, pre}) => ({key, words, short, shorts, name, pop, west, pre})), year: years.length ? Math.min(...years) : 0, files: names.flatMap(g => g.files).slice(0, FIND_FILES)});
  }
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
  const rows = games.flatMap(g => [g, ...g.also].map(n => { // a row a name
    const w = n.words, pairs = w.slice(1).map((x, i) => (FIND_LETTER[w[i]] || w[i]) + x); // "xquest" for "X-Quest", whose X reads as a 10
    return {g, n, one: w.map(at), two: pairs.map(at), light: w.map(x => FIND_LIGHT.has(x)), core: w.slice(Math.max(0, w.findIndex(x => !FIND_LIGHT.has(x)))).join("")};
  }));
  return {rows, words: [...words.keys()], by: new Map(rows.map(r => [findHash(r.g.system + "|" + r.n.key), r]))}; // by: a name's hash → its row
}
export function findQuery(q) { // → the typed words, each as the forms it may have: ["6", "vi"]
  const raw = String(q || "").normalize("NFKD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/&/g, " and ").replace(/['’.]/g, "").replace(/[^a-z0-9]+/g, " ").trim().split(" ").filter(Boolean);
  const said = raw.filter(w => w !== "the" && w !== "and"), use = said.length ? said : raw;
  return use.map(w => [...new Set([coverTitleKey(w) || w, w, FIND_SAME[w] || w])]);
}
const FIND_WEAK = 82, FIND_SURE = 100; // a score under the first is a weak guess; a nickname's series brings in no guesses at all
export const FIND_LEAST = 2; // letters before a search answers
const FIND_NICK = new Map(FIND_NICKS.map(([n, ...rest]) => [n, rest]));
const nickOf = word => FIND_NICK.get(findHash("nick|" + word));
// → [{g, score, whole, as: the name that fits (one of its other names, or its own), rank, plain}] best first. rank: 3 and over the title typed in
// full, over 2 a game the typed nickname means, 1 its series, 0 the rest; 0 everywhere when no nickname was typed.
// plain: its score by the typed words alone, 0 when only the nickname or its series found it
export function findSearch(index, q) {
  const typed = findQuery(q), hits = new Map(findByWords(index, typed, q).map(h => [h.g, h])), raw = typed.map(f => f[1] || f[0]), flat = typed.map(f => f[0]).join("");
  const add = (h, rank) => { const was = hits.get(h.g); if (!was) hits.set(h.g, {...h, rank, plain: 0}); else { if (h.score > was.score || rank > was.rank) was.as = h.as; was.score = Math.max(was.score, h.score); was.whole = true; was.rank = Math.max(was.rank, rank); } };
  // a game that has the words only from the collection it came in ("Quest Box: Other Game") stands behind the series
  const also = (words, rank, least = FIND_SURE) => { for (const h of findByWords(index, words.map(w => [w]), "", true)) if (h.whole && h.score >= least) add(h, rank && h.as.includes(": ") && findKey(h.as).endsWith(h.g.key) && h.as !== h.g.name ? rank - 0.1 : rank); };
  let known = false;
  const means = (nick, rest) => { // rest: the other words typed, which have to be the game's too ("quest sotn")
    const rows = nick.slice(1).map(h => index.by.get(h)).filter(Boolean), fit = rest.length && rows.length ? new Set(findByWords(findIndexOf(rows.map(r => r.g)), rest, "").filter(h => h.whole).map(h => h.g)) : null;
    rows.forEach((r, i) => { if (!fit || fit.has(r.g)) { known = true; add({g: r.g, whole: true, score: 100, as: r.n.name}, 3 - (i + 1) / 10); } });
  };
  const series = (nick, rest) => { const r = nick[0] && nick.slice(1).map(h => index.by.get(h)).find(Boolean); if (r) { known = true; also([...r.n.words.slice(0, nick[0]), ...rest], 1); } };
  const whole = nickOf(raw.join("")) || nickOf(flat);
  if (whole) { means(whole, []); series(whole, []); }
  typed.forEach((f, i) => {
    const rest = typed.filter((x, k) => k !== i), others = rest.map(x => x[0]), m = /^([a-z]+?)(\d{1,2})$/.exec(raw[i]);
    const nick = typed.length > 1 && nickOf(raw[i]), first = m && !i && nickOf(m[1]);
    if (nick) { means(nick, rest); if (!i) series(nick, others); }
    if (first && +m[2] === 1) means(first.slice(0, 2), rest); // "ab1": the first of them
    if (first) series(first, [m[2], ...others]); // "ab3": the third of the series "ab" stands for
    if (m && m[1].length > 2 && !(first && first[0])) also([...typed.slice(0, i).map(x => x[0]), m[1], String(+m[2]), ...typed.slice(i + 1).map(x => x[0])], 0, FIND_WEAK); // "quest3" without its space
    if (m && +m[2] === 1 && typed.length === 1 && m[1].length > 1) for (const {g, n} of index.rows) if (!/\d/.test(n.key) && n.shorts.includes(m[1])) add({g, whole: true, score: 100 + 18 * n.pop + (n.west ? 12 : 0), as: n.name}, 0); // "abc1" is the first one, which has no number
  });
  const out = [...hits.values()];
  if (known) for (const h of out) if ([h.g, ...h.g.also].some(n => n.key === flat)) h.rank = 3 + Math.max(0, h.rank - 2); else if (!h.rank) h.rank = 0;
  return out.sort((a, b) => (known ? b.rank - a.rank : 0) || b.score - a.score || a.g.words.length - b.g.words.length || (a.g.name < b.g.name ? -1 : 1));
}
// a name with every typed word in it (whole); of three words or more, one may be wrong
function findByWords(index, typed, q, sure) { // sure: a nickname's own words, not his: their "1" is no beginning of a "10"
  const zeros = String(q || "").match(/\b0+\d+\b/g) || [];
  const flat = typed.map(f => f[0]).join("");
  if (typed.map(f => f[f.length > 1 ? 1 : 0]).join("").length < FIND_LEAST && !/\d/.test(flat)) return [];
  const fits = new Map(), fit = (forms, last) => { // → Float32Array: every known word against this typed one
    const id = forms.join("|") + last;
    if (!fits.has(id)) { const a = new Float32Array(index.words.length); let any = false; for (let i = 0; i < a.length; i++) { let best = 0; for (const f of forms) { const v = findWordFit(f, index.words[i], last); if (v > best) best = v; } a[i] = best; if (best) any = true; } fits.set(id, any ? a : null); }
    return fits.get(id);
  };
  // the typed words as they are, and with each neighbouring pair as one word ("some quest" for "Somequest")
  const ways = [typed.map((f, i) => fit(f, i === typed.length - 1))];
  for (let i = 0; i + 1 < typed.length && i < 5; i++) if (!sure || !/^\d/.test(typed[i + 1][0])) { const f = fit([typed[i][0] + typed[i + 1][0]], i + 2 === typed.length); if (f) ways.push([...typed.slice(0, i).map(x => fit(x, false)), f, ...typed.slice(i + 2).map((x, k) => fit(x, i + 2 + k === typed.length - 1))]); }
  const out = new Map();
  for (const r of index.rows) {
    const g = r.g, n = r.n; let best = 0, whole = false;
    for (const way of ways) {
      let sum = 0, miss = 0, first = false, number = false; const used = new Set();
      for (let k = 0; k < way.length; k++) {
        const f = way[k]; let top = 0, where = -1, wide = false;
        if (f) { for (let i = 0; i < r.one.length; i++) { const v = f[r.one[i]]; if (v > top && !(used.has(i) && way.length > 1)) { top = v; where = i; wide = false; } } for (let i = 0; i < r.two.length; i++) { const v = f[r.two[i]] * 0.97; if (v > top && v > 0.65) { top = v; where = i; wide = true; } } }
        if (!top) { miss++; if (k < typed.length && /^\d+$/.test(typed[k][0])) { if (typed[k][0] === "1" && k && !/\d/.test(n.key)) { miss--; sum += 0.9; } else number = true; } continue; } // "quest 1" is the one without a number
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
    if (n.key === flat || typed.length > 1 && n.key + "1" === flat) named = Math.max(best, 100) + 60;
    else if (flat.length > 3 && !(sure && /\d$/.test(flat) && n.key.startsWith(flat) && /^\d/.test(n.key.slice(flat.length))) && (n.key.startsWith(flat) || r.core.startsWith(flat))) named = Math.max(best, 100) + 8;
    else if (/^[a-z]{2,6}\d*$/.test(flat) && n.shorts.some(s => s === flat)) named = /\d/.test(flat) ? 128 : flat.length > 3 ? 100 : 86;
    best = Math.max(best, named);
    if (best && zeros.length && !zeros.every(z => n.name.split(/\W+/).includes(z))) best -= 25; // "007" is not a 7
    if (!best) continue;
    const h = {g, as: n.name, rank: 0, plain: 0, whole: whole || !!named, score: best + 18 * n.pop + (n.west ? 12 : 0) - (n.pre ? 30 : 0) - (g.system === "game-boy" ? 3 : 0)}, was = out.get(g); // the games many had come first, a pocket version after the big one
    h.plain = h.score;
    if (!was || h.score > was.score) out.set(g, was && was.whole ? {...h, whole: true} : h); else if (h.whole) was.whole = true;
  }
  return [...out.values()];
}
// weak guesses under a good answer are noise: they go once something fits well
export function findCut(hits) { const top = hits.reduce((n, h) => Math.max(n, h.plain), 0); return hits.filter(h => !h.plain || h.rank || h.plain >= Math.min(FIND_WEAK, top * 0.62)); } // what a nickname adds pushes nothing out

// ---- the way back: is the file he opened the game he looked for?
const FIND_NOISE = /\b(nsfe?|spc|rsn|gbs|vgm|vgz|psf2?|minipsf2?|usf|miniusf|zip|rar|7z|ost|soundtrack|music|rip|ripped|complete|original|game|gamerip)\b/gi;
// names: what the file and its own tags say. system words (the app's own, passed in) and the words of a rip's file name are left out
export function findSameGame(names, want, noise = []) {
  const words = new Set(noise.map(w => String(w).toLowerCase())), shorts = want.shorts || [want.short || ""], id = findId(want.dir, want.key), is = k => k === want.key || findId(want.dir, k) === id;
  return names.some(n => {
    const bare = String(n || "").replace(/[_+]|%20/g, " ").replace(/([a-z])\.(?=[a-z]{3,})/gi, "$1 "), cut = bare.replace(FIND_NOISE, " ").replace(/\s+/g, " ").split(" ").filter(w => !words.has(w.toLowerCase())).join(" ").replace(/[\s-]+$/, "");
    const a = findKey(bare), b = findKey(cut);
    return !!a && (is(a) || is(b) || b.length > 2 && shorts.includes(b));
  });
}
