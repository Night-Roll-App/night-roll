// src/player/blind-game.js (layer 4, pure: no imports, no DOM, no S) — the rules of the Retro Player's blind test
// (retro-player#25): a tune plays, four games are offered. The screen, the sound and the store are ./blind.js.
//
// A pool is what the round draws from: [{id, title, system, art, songs: [[title, path]]}], a game each, with its sound
// effects already left out. A round is plain data (it is kept on the device, so leaving in the middle costs nothing):
//   {kind: "day" | "free", from, name, day, at, items: [{path, song, game, title, picks: [{id, title}], hints, said, pts}]}
// said: the id of the game that was tapped, null while the question is open.

export const BLIND_LEN = 10, BLIND_CHOICES = 4;
export const BLIND_MIN_SEC = 10;            // anything shorter is a jingle
export const BLIND_POINTS = [10, 7, 4, 2];  // a right answer after 0, 1, 2 or 3 hints
export const BLIND_FROM_ALL = "all";

// ---- chance: the same seed gives the same round (the day's round, and the tests)
export function blindRng(seed) { // FNV-1a over the words, then mulberry32
  let h = 2166136261;
  for (const c of String(seed)) { h ^= c.codePointAt(0); h = Math.imul(h, 16777619); }
  return () => {
    h = (h + 0x6D2B79F5) | 0;
    let t = Math.imul(h ^ (h >>> 15), 1 | h);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
export function blindShuffle(list, rng) {
  const out = list.slice();
  for (let i = out.length - 1; i > 0; i--) { const j = Math.floor(rng() * (i + 1)); [out[i], out[j]] = [out[j], out[i]]; }
  return out;
}

// ---- one game or two? "Star Road", "Star Road (USA)", "Star Road OST" and "STAR ROAD" are one answer; "Star Road 2" and
// "Star Road II" are one too, and not the first. Two that read alike are never offered together.
const BLIND_NOISE = new Set(["the", "a", "an", "of", "and", "ost", "soundtrack", "original", "sound", "track", "tracks", "music", "bgm", "nsf", "nsfe", "spc", "gbs", "vgm", "psf", "psf2", "usf", "rip", "version", "usa", "japan", "europe"]);
const BLIND_ROMAN = {ii: "2", iii: "3", iv: "4", v: "5", vi: "6", vii: "7", viii: "8", ix: "9", x: "10", xi: "11", xii: "12", xiii: "13"};
export function blindSame(title) { // the key two titles of one game share
  const bare = String(title || "").normalize("NFKD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[([][^)\]]*[)\]]/g, " ").replace(/['’]/g, "").replace(/&/g, " and ");
  const all = bare.split(/[^\p{L}\p{N}]+/u).filter(Boolean), said = all.filter(w => !BLIND_NOISE.has(w));
  return (said.length ? said : all).map((w, i) => i && BLIND_ROMAN[w] || w).join(" ") || String(title || "").trim().toLowerCase();
}

// ---- what can be asked
export function blindAskable(pool) { // the pool without empty games, one entry a tune
  return pool.map(g => {
    const seen = new Set(), songs = [];
    for (const [t, p] of g.songs) { const k = String(t).trim().toLowerCase(); if (!p || seen.has(p) || seen.has("=" + k)) continue; seen.add(p); seen.add("=" + k); songs.push([t, p]); }
    return {...g, songs};
  }).filter(g => g.songs.length);
}
export function blindRoom(pool) { // is there enough here? {ok, games, songs, moreGames, moreSongs}
  const games = new Set(), songs = new Set();
  for (const g of blindAskable(pool)) { const k = blindSame(g.title); games.add(k); for (const [t] of g.songs) songs.add(k + "|" + String(t).trim().toLowerCase()); }
  const moreGames = Math.max(0, BLIND_CHOICES - games.size), moreSongs = Math.max(0, BLIND_LEN - songs.size);
  return {ok: !moreGames && !moreSongs, games: games.size, songs: songs.size, moreGames, moreSongs};
}
const blindCount = (n, one) => n + " " + one + (n === 1 ? "" : "s");
export function blindRoomLine(room, where) { // "" when there is enough; where: "in your Library", "in this playlist"
  if (room.ok) return "";
  if (room.moreGames) return "A round needs " + BLIND_CHOICES + " games. There " + (room.games === 1 ? "is 1" : "are " + (room.games || "none")) + " " + where + ", so " + room.moreGames + (room.games ? " more" : "") + " " + (room.moreGames === 1 ? "is" : "are") + " missing.";
  return "A round needs " + BLIND_LEN + " songs of " + BLIND_MIN_SEC + " seconds or more. There " + (room.songs === 1 ? "is 1" : "are " + room.songs) + " " + where + ", so " + room.moreSongs + " more " + (room.moreSongs === 1 ? "is" : "are") + " missing.";
}

// ---- the answers: the right game and three that could be it. The same console first, and among those the ones that look
// alike (a real cover beside three drawn ones would point at itself)
export function blindPicks(pool, game, rng) {
  const used = new Set([blindSame(game.title)]), wrong = [];
  const rank = g => (g.system === game.system ? 0 : 2) + (!!g.art === !!game.art ? 0 : 1);
  for (const g of blindShuffle(pool, rng).sort((a, b) => rank(a) - rank(b))) {
    const k = blindSame(g.title);
    if (used.has(k)) continue;
    used.add(k); wrong.push(g);
    if (wrong.length === BLIND_CHOICES - 1) break;
  }
  return blindShuffle([game, ...wrong], rng).map(g => ({id: g.id, title: g.title}));
}
function blindItem(pool, g, song, rng) {
  return {path: song[1], song: song[0], game: g.id, title: g.title, picks: blindPicks(pool, g, rng), hints: 0, said: null, pts: 0};
}
// every tune of the pool in the order it would be asked: each game once before any game a second time
function blindOrder(pool, rng) {
  const left = blindShuffle(pool, rng).map(g => ({g, songs: blindShuffle(g.songs, rng)})), out = [], seen = new Set();
  for (let lap = 0; left.some(x => x.songs.length > lap); lap++) for (const {g, songs} of lap ? blindShuffle(left, rng) : left) {
    const s = songs[lap]; if (!s) continue;
    const k = blindSame(g.title) + "|" + String(s[0]).trim().toLowerCase();
    if (seen.has(k)) continue; // the same game twice in the library: its tune is asked once
    seen.add(k); out.push([g, s]);
  }
  return out;
}
export function blindRound(pool, rng, {kind = "free", from = BLIND_FROM_ALL, name = "", day = "", skip = []} = {}) { // null: not enough here
  const ask = blindAskable(pool), no = new Set(skip);
  if (!blindRoom(pool).ok) return null;
  const items = blindOrder(ask, rng).filter(([, s]) => !no.has(s[1])).slice(0, BLIND_LEN).map(([g, s]) => blindItem(ask, g, s, rng));
  return items.length === BLIND_LEN ? {kind, from, name, day, at: 0, items} : null;
}
// this tune will not do (too short, silent, a file that does not open): another in its place, never one of the round's. False: none left
export function blindSwap(round, i, pool, rng, skip = []) {
  const ask = blindAskable(pool), no = new Set([...skip, ...round.items.map(x => x.path)]), key = x => blindSame(x.title) + "|" + String(x.song).trim().toLowerCase();
  const said = new Set(round.items.map(key)), games = new Set(round.items.filter((_, k) => k !== i).map(x => x.game));
  const free = blindOrder(ask, rng).filter(([g, s]) => !no.has(s[1]) && !said.has(key({title: g.title, song: s[0]})));
  const next = free.find(([g]) => !games.has(g.id)) || free[0];
  if (!next) return false;
  round.items[i] = blindItem(ask, next[0], next[1], rng);
  return true;
}
// a round picked up again after the library changed: an open question whose tune or games are gone gets another tune
export function blindMend(round, pool, rng, skip = []) { // → the round, or null when it cannot go on
  const paths = new Set(pool.flatMap(g => g.songs.map(([, p]) => p))), ids = new Set(pool.map(g => g.id));
  for (let i = round.at; i < round.items.length; i++) {
    const x = round.items[i];
    if (x.said || (paths.has(x.path) && x.picks.every(p => ids.has(p.id)))) continue;
    if (!blindRoom(pool).ok || !blindSwap(round, i, pool, rng, skip)) return null;
  }
  return round;
}

// ---- playing it
export function blindWorth(item) { return BLIND_POINTS[Math.min(item.hints, BLIND_POINTS.length - 1)]; }
// the hint on offer: 1 = the notes of one voice, 2 = all voices, 3 = the composer. A tune of one voice has nothing to show
// at 2; a tune whose composer nobody names has no 3. → {to, cost} or null
export function blindHintNext(item, voices, composer) {
  if (item.said) return null;
  const to = item.hints === 0 ? 1 : item.hints === 1 && voices > 1 ? 2 : item.hints < 3 && composer ? 3 : 0;
  return to ? {to, cost: BLIND_POINTS[item.hints] - BLIND_POINTS[to]} : null;
}
export function blindRight(item) { return !!item.said && item.said === item.game; }
export function blindAnswer(round, id) { // one tap answers; a second tap changes nothing. → right?, or null
  const x = round.items[round.at];
  if (!x || x.said || !x.picks.some(p => p.id === id)) return null;
  x.said = id; x.pts = blindRight(x) ? blindWorth(x) : 0;
  return blindRight(x);
}
export function blindNext(round) { const x = round.items[round.at]; if (!x || !x.said) return false; round.at++; return !blindOver(round); }
export function blindOver(round) { return round.at >= round.items.length; }
export function blindScore(round) { return round.items.reduce((a, x) => a + (x.pts || 0), 0); }
export function blindHits(round) { return round.items.filter(blindRight).length; }

// ---- the store: {v, best: {<from>: points, day: points}, daily: round | null, free: round | null, days: {last, n}, skip: [paths], from}
export function blindEmpty() { return {v: 1, best: {}, daily: null, free: null, days: {last: "", n: 0}, skip: [], from: BLIND_FROM_ALL}; }
function blindRoundOk(r) {
  return !!r && Array.isArray(r.items) && r.items.length === BLIND_LEN && Number.isInteger(r.at) && r.at >= 0 && r.at <= BLIND_LEN &&
    r.items.every(x => x && typeof x.path === "string" && typeof x.game === "string" && typeof x.title === "string" && Array.isArray(x.picks) && x.picks.length === BLIND_CHOICES && x.picks.every(p => p && p.id && typeof p.title === "string") && Number.isInteger(x.hints));
}
export function blindRead(text) { // what cannot be read is left out, the rest stays
  const out = blindEmpty();
  let j = null; try { j = JSON.parse(text || "null"); } catch (err) { return out; }
  if (!j || typeof j !== "object") return out;
  for (const [k, n] of Object.entries(j.best && typeof j.best === "object" ? j.best : {})) if (Number.isFinite(n) && n >= 0) out.best[k] = n;
  if (blindRoundOk(j.daily) && blindDayOk(j.daily.day)) out.daily = j.daily;
  if (blindRoundOk(j.free)) out.free = j.free;
  if (j.days && blindDayOk(j.days.last) && Number.isInteger(j.days.n) && j.days.n > 0) out.days = {last: j.days.last, n: j.days.n};
  if (Array.isArray(j.skip)) out.skip = j.skip.filter(p => typeof p === "string");
  if (typeof j.from === "string" && j.from) out.from = j.from;
  return out;
}
export function blindFinish(store, round) { // the round is over: → {score, best (before it, or null), record, days}
  const score = blindScore(round), key = round.kind === "day" ? "day" : round.from, was = Number.isFinite(store.best[key]) ? store.best[key] : null;
  if (was === null || score > was) store.best[key] = score;
  if (round.kind === "day") blindDayDone(store.days, round.day);
  return {score, best: was, record: was !== null && score > was, days: store.days.n};
}

// ---- days: by the device's own calendar, "2026-12-25"
export function blindDayOk(d) { return typeof d === "string" && /^\d{4}-\d\d-\d\d$/.test(d); }
export function blindDay(date) { const p = n => String(n).padStart(2, "0"); return date.getFullYear() + "-" + p(date.getMonth() + 1) + "-" + p(date.getDate()); }
export function blindDayBefore(day) { return new Date(Date.parse(day + "T12:00:00Z") - 86400000).toISOString().slice(0, 10); }
export function blindDayDone(days, day) { // the day's round is played: days in a row go up by one, or start again
  if (days.last && day <= days.last) return days; // this day counts already, or the clock went back
  days.n = days.last === blindDayBefore(day) ? days.n + 1 : 1; days.last = day;
  return days;
}
export function blindDaysNow(days, today) { return days.last >= blindDayBefore(today) ? days.n : 0; } // a missed day ends the row
export function blindDaily(store, pool, today) { // the day's ten: made once, the same until midnight. null: not enough here
  if (store.daily && store.daily.day === today) return store.daily;
  store.daily = blindRound(pool, blindRng("day|" + today), {kind: "day", day: today, skip: store.skip});
  return store.daily;
}

// ---- where a tune starts. notes: [{a, b, v}] in seconds; len: the song's own length. The first place where the music has
// really begun: a note starts there, and most of the next seconds have as many voices as the song usually has. → seconds, or -1: silent
export const BLIND_LOOK_SEC = 4;
export function blindStart(voices, len) { // voices: [[{a, b}]], a list a voice
  const all = voices.flatMap((ns, i) => ns.filter(n => n.b > n.a && n.a < len).map(n => ({a: n.a, b: Math.min(n.b, len), i}))).sort((x, y) => x.a - y.a);
  if (!all.length) return -1;
  const step = 0.25, n = Math.max(1, Math.ceil(len / step)), on = Array.from({length: n}, () => new Set());
  for (const x of all) for (let k = Math.floor(x.a / step); k < Math.min(n, Math.ceil(x.b / step)); k++) on[k].add(x.i);
  const busy = on.map(s => s.size).filter(Boolean).sort((x, y) => x - y), usual = Math.max(1, Math.min(3, busy[busy.length >> 1])); // three voices together are music enough
  const look = BLIND_LOOK_SEC / step, score = t => { const from = Math.floor(t / step); let c = 0; for (let k = 0; k < look; k++) c += Math.min(1, (on[(from + k) % n] || new Set()).size / usual); return c / look; };
  let best = all[0].a, top = -1;
  for (const x of all) {
    if (x.a > len - BLIND_MIN_SEC / 2 && top >= 0) break; // not the last few seconds
    const s = score(x.a);
    if (s >= 0.8) return x.a;
    if (s > top) { top = s; best = x.a; }
  }
  return best;
}
// the voice the first hint shows: the tune, not the beat. voices: [{notes: [{a, b, p}], drums}] → its index, or -1
export function blindLead(voices, from, secs = 12) {
  let best = -1, top = -Infinity;
  voices.forEach((v, i) => {
    const near = v.notes.filter(n => n.b > from && n.a < from + secs), ns = near.length ? near : v.notes;
    if (!ns.length) return;
    const pitches = new Set(ns.map(n => n.p)).size, mean = ns.reduce((a, n) => a + n.p, 0) / ns.length;
    const s = (near.length ? 1000 : 0) + (v.drums ? -500 : 0) + Math.min(pitches, 8) * 6 + Math.min(ns.length, 24) + mean * 0.5;
    if (s > top) { top = s; best = i; }
  });
  return best;
}
// the composer as a hint: "" when nobody is named, or when the credit says the game's name
export function blindComposer(credit, title) {
  const c = String(credit || "").trim(), key = blindSame(title);
  if (!c || /^(unknown|n\/?a|various|<\?>|\?+|-+)$/i.test(c)) return "";
  return key && (" " + blindSame(c) + " ").includes(" " + key + " ") ? "" : c;
}
