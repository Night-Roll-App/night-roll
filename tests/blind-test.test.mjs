// tests/blind-test.test.mjs — the Retro Player's blind test (retro-player#25): the rules (src/player/blind-game.js) with
// made-up games, and that nothing in the app names the tune while its question is open. A whole round on a real screen, the
// sound and the layout at three sizes are tests/e2e/blind-test.spec.mjs.
import test from "node:test";
import assert from "node:assert/strict";
import * as G from "../src/player/blind-game.js";
import { SYS_WORDS, SYS_DIRS } from "../src/systems.js";
import { createApp } from "./harness.mjs";

const game = (title, system, n = 4, art = "") => ({ id: "loc:" + system + "/" + title, title, system, art, songs: Array.from({ length: n }, (_, i) => ["Song " + (i + 1), system + "/" + title + "/" + (i + 1)]) });
const POOL = [game("Castle Quest", "A"), game("Rocket Garden", "A"), game("Tiny Harbor", "A"), game("Moon Road", "A"), game("Sky Quest", "B"), game("Turbo Fox", "B"), game("Iron Valley", "B")];
const rounds = (n, pool = POOL, o) => Array.from({ length: n }, (_, i) => G.blindRound(pool, G.blindRng("t" + i), o));
const play = (r, right = true) => { while (!G.blindOver(r)) { const x = r.items[r.at]; G.blindAnswer(r, right ? x.game : x.picks.find(p => p.id !== x.game).id); G.blindNext(r); } return r; };

test("a round: ten tunes, no tune twice, every game once before any game again", () => {
  for (const r of rounds(60)) {
    assert.equal(r.items.length, 10);
    assert.equal(new Set(r.items.map(x => x.path)).size, 10);
    assert.equal(new Set(r.items.slice(0, POOL.length).map(x => x.game)).size, POOL.length);
  }
  assert.deepEqual(G.blindRound(POOL, G.blindRng("x")), G.blindRound(POOL, G.blindRng("x")), "the same seed, the same round");
  assert.notDeepEqual(G.blindRound(POOL, G.blindRng("x")), G.blindRound(POOL, G.blindRng("y")));
});

test("a tune is not asked twice when the library holds the game twice", () => {
  const pool = [...POOL.map(g => ({ ...g, songs: g.songs.slice(0, 2) })), { ...game("Castle Quest (USA)", "A", 2), id: "again" }];
  for (const r of rounds(60, pool)) assert.equal(new Set(r.items.map(x => G.blindSame(x.title) + x.song)).size, 10);
});

test("four answers: the right one once, no two of one game, the same console first", () => {
  const seen = new Set();
  for (const r of rounds(60)) for (const x of r.items) {
    assert.equal(x.picks.length, 4);
    assert.equal(x.picks.filter(p => p.id === x.game).length, 1);
    assert.equal(new Set(x.picks.map(p => G.blindSame(p.title))).size, 4);
    seen.add(x.picks.findIndex(p => p.id === x.game));
    const sys = id => POOL.find(g => g.id === id).system, same = x.picks.filter(p => sys(p.id) === sys(x.game)).length;
    assert.equal(same, sys(x.game) === "A" ? 4 : 3, "all of its console before one of another");
  }
  assert.deepEqual([...seen].sort(), [0, 1, 2, 3], "the right one stands anywhere");
});

test("a name does not give itself away: two titles of one game are one answer, and covers match covers", () => {
  const same = (a, b) => assert.equal(G.blindSame(a), G.blindSame(b), a + " = " + b), not = (a, b) => assert.notEqual(G.blindSame(a), G.blindSame(b), a + " is not " + b);
  same("Star Road", "STAR ROAD (USA)"); same("Star Road", "The Star Road OST"); same("Star Road II", "Star Road 2"); same("Pokémon Dé", "Pokemon De"); same("Knight's Tale", "Knights Tale [Rev 1]");
  not("Star Road", "Star Road 2"); not("Star Road 2", "Star Road 3"); not("X", "V"); not("The Sound", "The Music");
  const twins = [...POOL.slice(0, 4), { ...game("Castle Quest OST", "A"), id: "twin" }];
  for (const r of rounds(60, twins)) for (const x of r.items) assert.equal(new Set(x.picks.map(p => G.blindSame(p.title))).size, 4);
  const art = [game("A1", "A", 4, "pic"), game("B1", "A", 4, "pic"), game("C1", "A", 4, "pic"), game("D1", "A", 4, "pic"), game("E1", "A"), game("F1", "A"), game("G1", "A"), game("H1", "A")];
  for (const r of rounds(40, art)) for (const x of r.items) assert.equal(new Set(x.picks.map(p => !!art.find(g => g.id === p.id).art)).size, 1, "four with a cover, or four without");
});

test("too small: plain words, and how many games are missing", () => {
  const line = (pool, where = "in your Library") => G.blindRoomLine(G.blindRoom(pool), where);
  assert.equal(line([]), "A round needs 4 games. There are none in your Library, so 4 are missing.");
  assert.equal(line(POOL.slice(0, 1)), "A round needs 4 games. There is 1 in your Library, so 3 more are missing.");
  assert.equal(line(POOL.slice(0, 3), "in this playlist"), "A round needs 4 games. There are 3 in this playlist, so 1 more is missing.");
  assert.equal(line(POOL.slice(0, 4).map(g => ({ ...g, songs: g.songs.slice(0, 2) }))), "A round needs 10 songs of 10 seconds or more. There are 8 in your Library, so 2 more are missing.");
  assert.equal(line(POOL), "");
  assert.equal(G.blindRoom([...POOL.slice(0, 3), { ...game("Castle Quest OST", "A"), id: "twin" }]).moreGames, 1, "one game under two names counts once");
  assert.equal(G.blindRound(POOL.slice(0, 3), G.blindRng("x")), null);
});

test("points: 10, 7, 4, 2, nothing for a wrong answer; a second tap changes nothing", () => {
  const at = (hints, right) => { const r = G.blindRound(POOL, G.blindRng("p")), x = r.items[0]; for (let i = 0; i < hints; i++) x.hints = G.blindHintNext(x, 3, "Ada").to; const said = right ? x.game : x.picks.find(p => p.id !== x.game).id; assert.equal(G.blindAnswer(r, said), right); assert.equal(G.blindAnswer(r, x.game), null); return G.blindScore(r); };
  assert.deepEqual([0, 1, 2, 3].map(h => at(h, true)), [10, 7, 4, 2]);
  assert.deepEqual([0, 3].map(h => at(h, false)), [0, 0]);
  const r = G.blindRound(POOL, G.blindRng("p"));
  assert.equal(G.blindNext(r), false, "no way past an open question"); assert.equal(r.at, 0);
  assert.equal(G.blindAnswer(r, "a game that was not offered"), null);
  assert.equal(G.blindScore(play(G.blindRound(POOL, G.blindRng("q")))), 100);
});

test("hints: one voice, all voices, the composer; one is never sold for nothing", () => {
  const next = (hints, voices, composer) => G.blindHintNext({ hints, said: null }, voices, composer);
  assert.deepEqual([0, 1, 2, 3].map(h => next(h, 4, "Ada")), [{ to: 1, cost: 3 }, { to: 2, cost: 3 }, { to: 3, cost: 2 }, null]);
  assert.deepEqual(next(1, 1, "Ada"), { to: 3, cost: 5 }, "a tune of one voice has shown it all");
  assert.equal(next(2, 4, ""), null); assert.equal(next(1, 1, ""), null);
  assert.equal(G.blindHintNext({ hints: 0, said: "x" }, 4, "Ada"), null, "not after the answer");
  assert.equal(G.blindComposer(" Ada Lark ", "Castle Quest"), "Ada Lark");
  assert.equal(G.blindComposer("Castle Quest Sound Team", "Castle Quest"), "", "a credit that says the game's name is no hint");
  assert.equal(G.blindComposer("<?>", "Castle Quest"), ""); assert.equal(G.blindComposer(null, "Castle Quest"), "");
});

test("a tune that will not do is changed for one that is not in the round", () => {
  const r = G.blindRound(POOL, G.blindRng("s")), was = r.items.map(x => x.path);
  assert.equal(G.blindSwap(r, 4, POOL, G.blindRng("s"), ["B/Sky Quest/1"]), true);
  assert.ok(!was.includes(r.items[4].path)); assert.equal(new Set(r.items.map(x => x.path)).size, 10);
  assert.ok(!rounds(40, POOL, { skip: ["A/Castle Quest/1"] }).some(x => x.items.some(y => y.path === "A/Castle Quest/1")), "one found too short is not asked again");
  assert.equal(G.blindSwap(r, 0, POOL, G.blindRng("s"), POOL.flatMap(g => g.songs.map(s => s[1]))), false);
});

test("a round left in the middle: kept whole, mended when a game is gone", () => {
  const store = G.blindEmpty(), r = store.free = G.blindRound(POOL, G.blindRng("m"));
  G.blindAnswer(r, r.items[0].game); G.blindNext(r); r.items[1].hints = 2;
  const back = G.blindRead(JSON.stringify(store)).free;
  assert.deepEqual(back, r);
  const gone = r.items[2].game, less = POOL.filter(g => g.id !== gone), mended = G.blindMend(back, less, G.blindRng("m"));
  assert.deepEqual(mended.items[0], r.items[0], "what was answered stays");
  for (const x of mended.items.slice(1)) assert.ok(x.game !== gone && x.picks.every(p => p.id !== gone));
  assert.equal(new Set(mended.items.map(x => x.path)).size, 10);
  assert.equal(G.blindMend(back, POOL.slice(0, 2), G.blindRng("m")), null);
});

test("the store: what cannot be read is left out, the rest stays", () => {
  for (const t of [null, "", "{", "[]", "7", '{"best":7,"daily":{"items":[]},"free":{"items":[1]},"days":{"last":"x"},"skip":3}']) assert.deepEqual(G.blindRead(t), G.blindEmpty(), String(t));
  assert.deepEqual(G.blindRead('{"best":{"all":70,"x":"no"},"free":{},"days":{"last":"2026-12-24","n":3}}'), { ...G.blindEmpty(), best: { all: 70 }, days: { last: "2026-12-24", n: 3 } });
});

test("best score: one per choice", () => {
  const s = G.blindEmpty(), a = play(G.blindRound(POOL, G.blindRng("1")), false), b = play(G.blindRound(POOL, G.blindRng("2")));
  assert.deepEqual(G.blindFinish(s, a), { score: 0, best: null, record: false, days: 0 });
  assert.deepEqual(G.blindFinish(s, b), { score: 100, best: 0, record: true, days: 0 });
  assert.equal(G.blindFinish(s, a).record, false); assert.equal(s.best.all, 100);
  G.blindFinish(s, { ...a, from: "sys:nes" }); assert.deepEqual(s.best, { all: 100, "sys:nes": 0 });
});

test("the day's ten: the same all day, once, and the days in a row", () => {
  const s = G.blindEmpty(), one = G.blindDaily(s, POOL, "2026-12-24");
  assert.equal(G.blindDaily(s, POOL.slice(0, 5), "2026-12-24"), one, "a library that changed at noon changes nothing");
  G.blindFinish(s, play(one)); assert.equal(G.blindOver(G.blindDaily(s, POOL, "2026-12-24")), true, "played: no second go");
  const two = G.blindDaily(s, POOL, "2026-12-25"); assert.notDeepEqual(two.items.map(x => x.path), one.items.map(x => x.path));
  G.blindFinish(s, play(two)); assert.deepEqual(s.days, { last: "2026-12-25", n: 2 }); assert.equal(s.best.day, 100); assert.equal(s.best.all, undefined);
  assert.equal(G.blindDaysNow(s.days, "2026-12-26"), 2, "today's is still to come"); assert.equal(G.blindDaysNow(s.days, "2026-12-27"), 0);
  G.blindFinish(s, play(G.blindDaily(s, POOL, "2026-12-28"))); assert.equal(s.days.n, 1);
  G.blindDayDone(s.days, "2026-12-01"); assert.deepEqual(s.days, { last: "2026-12-28", n: 1 }, "a clock put back changes nothing");
  assert.equal(G.blindDayBefore("2027-01-01"), "2026-12-31"); assert.equal(G.blindDayBefore("2028-03-01"), "2028-02-29");
  assert.equal(G.blindDay(new Date(2026, 0, 5, 23, 59)), "2026-01-05");
});

test("a tune starts where the music is, not in the silence before it", () => {
  const run = (from, to, step = 0.5) => Array.from({ length: Math.round((to - from) / step) }, (_, i) => ({ a: from + i * step, b: from + i * step + step * 0.9 }));
  assert.equal(G.blindStart([run(0, 60), run(0, 60)], 60), 0);
  assert.equal(G.blindStart([run(5, 60), run(5, 60)], 60), 5, "five seconds of nothing");
  assert.equal(G.blindStart([[{ a: 2, b: 2.2 }, ...run(9, 60)], run(9, 60), run(9, 60)], 60), 9, "one click, then nothing until 9 s");
  const late = G.blindStart([run(0, 60), run(8, 60), run(8, 60)], 60); assert.ok(late >= 6 && late <= 8, "one thin voice first: near where the others come in, got " + late);
  assert.equal(G.blindStart([], 60), -1); assert.equal(G.blindStart([[{ a: 1, b: 1 }]], 60), -1);
  const sparse = G.blindStart([[{ a: 3, b: 3.2 }, { a: 20, b: 20.2 }]], 60); assert.ok([3, 20].includes(sparse), "hardly any notes: on one of them");
});

test("the first hint shows the tune, not the beat", () => {
  const v = (base, n, drums = false) => ({ drums, notes: Array.from({ length: n }, (_, i) => ({ a: i * 0.4, b: i * 0.4 + 0.3, p: base + (drums ? 0 : (i * 5) % 12) })) });
  assert.equal(G.blindLead([v(36, 30), v(72, 30), v(90, 60, true)], 0), 1);
  assert.equal(G.blindLead([v(90, 60, true)], 0), 0); assert.equal(G.blindLead([], 0), -1);
  assert.equal(G.blindLead([v(60, 30), { drums: false, notes: [{ a: 90, b: 91, p: 90 }] }], 0), 0, "one that is heard now");
});

// ---- in the app

const KEY = "albums/nes/castle-quest/track-01.mid";
async function app(opts = {}) {
  const a = await createApp({ edition: "player", ...opts });
  a.context.__pool = JSON.stringify([["nes", "castle-quest"], ["nes", "rocket-garden"], ["nes", "tiny-harbor"], ["nes", "moon-road"], ["snes", "sky-quest"]]);
  a.run(`for (const [d, g] of JSON.parse(__pool)) for (let i = 1; i <= 3; i++) songLS.setItem("ff1roll-draft-albums/" + d + "/" + g + "/track-0" + i + ".mid", JSON.stringify({capture: true, title: "Zither March " + i, order: i, ppq: 96, timesig: [4, 4], tempos: [{tick: 0, usq: 500000, sec: 0}], tracks: [{name: "pulse1", notes: [{t: 0, d: 4000, p: 60, v: 90, ch: 0}]}]}))`);
  return a;
}
const J = (a, expr) => JSON.parse(a.run("JSON.stringify(" + expr + ")"));

test("sources: everything, each console, Favorites, playlists; the app's own songs and sound effects are not asked", async () => {
  const a = await app();
  a.run(`listsFavSet(${JSON.stringify(KEY)}, true); S.CATALOG = {Starters: [["Für Elise", "albums/starters/fur-elise.mid"]]}`);
  const src = J(a, "blindSources().map(s => [s.id, s.name, s.pool.map(g => [g.title, g.songs.length])])");
  assert.deepEqual(src.map(s => s[0]), ["all", "sys:nes", "sys:snes", "fav"]);
  assert.equal(src[0][2].length, 5); assert.ok(!src[0][2].some(g => g[0] === "Starters")); assert.deepEqual(src[3][2], [["Castle Quest", 1]]);
  a.run(`draftSetEffectUser(${JSON.stringify(KEY)}, true); blindStore().skip.push("albums/nes/rocket-garden/track-01.mid")`);
  const after = Object.fromEntries(J(a, "blindSources()[0].pool.map(g => [g.title, g.songs.length])"));
  assert.equal(after["Castle Quest"], 2); assert.equal(after["Rocket Garden"], 2);
});

const ask = a => a.run(`S.blind.on = S.blind.quiet = S.blind.secret = true; S.blind.np = {title: "Blind test", artist: "Question 1 of 10", album: "Night Roll Retro Player"}; S.currentPath = ${JSON.stringify(KEY)}; playerBar(); updateSongBtnImpl(); discoverStrip()`);
const NAMES = /zither|castle|track-01/i;
test("no give-away, the title: the bar, the strip and the page's title name nothing while the question is open, and do after", async () => {
  const a = await app(), said = () => J(a, `["playernow", "playergame", "playermaker", "playerstripsong", "playerstripgame", "songtitle"].map(id => document.getElementById(id).textContent || "").concat(document.title || "", document.getElementById("playerfav").getAttribute("aria-label") || "", document.getElementById("songtitle").children.map(c => c.textContent || ""))`).join("|");
  ask(a); assert.doesNotMatch(said(), NAMES); assert.match(said(), /^Blind test/);
  a.run("S.blind.secret = false; playerBar(); updateSongBtnImpl()"); assert.match(said(), /Zither/, "answered: it has its name, so the look above does find one");
});
test("no give-away, the roll under the test: its label for a screen reader has no title", async () => {
  const a = await app(); a.run(`S.song = {tracks: [], ppq: 96, end: 0}; S.currentPath = ${JSON.stringify(KEY)}`); ask(a);
  const label = () => { a.run("updateCanvasA11y()"); return a.run("document.getElementById('roll').getAttribute('aria-label')"); };
  assert.match(label(), /^Blind test/); a.run("S.blind.secret = false"); assert.match(label(), /Zither/);
});
test("no give-away, the cover: the bar's is empty while the question is open", async () => {
  const a = await app(); a.run(`S.currentPath = ${JSON.stringify(KEY)}; playerBar()`);
  const cover = () => a.run(`document.getElementById("playernowcover").innerHTML`);
  assert.match(cover(), /svg/); ask(a); assert.equal(cover(), "");
});
test("no give-away, the lock screen and Now Playing: they say Blind test, with no cover, length or place", async () => {
  const a = await app();
  a.run(`globalThis.MediaMetadata = function (m) { Object.assign(this, m); }; globalThis.__pos = []; navigator.mediaSession = {metadata: null, setPositionState: p => __pos.push(p)}`);
  ask(a);
  const m = J(a, "navigator.mediaSession.metadata");
  assert.deepEqual([m.title, m.artist, m.album], ["Blind test", "Question 1 of 10", "Night Roll Retro Player"]);
  assert.match(m.artwork[0].src, /icons\/icon-512/); assert.equal(a.run("__pos.length"), 0);
  a.run("S.blind.secret = false; playerBar()"); assert.match(a.run("navigator.mediaSession.metadata.title"), /Zither/);
});
test("no give-away, the file name: not in the address, the last song, Recent, or the status line", async () => {
  const a = await app(), kept = () => J(a, `[localStorage.getItem("ff1roll-lastsong"), localStorage.getItem(RECENT_KEY)]`), before = kept();
  a.run("globalThis.__urls = []; globalThis.history = {replaceState: (x, y, u) => __urls.push(String(u))}"); ask(a);
  a.run(`rememberLastSong(S.currentPath); rememberRecentSong(S.currentPath); reflectSongURL(S.currentPath); setInfoImpl("“Zither March 1” can't be played")`);
  assert.deepEqual(kept(), before); assert.equal(a.run("__urls.length"), 0); assert.doesNotMatch(a.run("String(S.infoFull || '')"), NAMES);
  a.run("S.blind.on = S.blind.quiet = S.blind.secret = false; rememberRecentSong(S.currentPath)"); assert.match(kept()[1], NAMES);
});
test("the lock screen's next and previous do not leave the question", async () => {
  const a = await app(); ask(a); a.run("playerNext(); playerPrev()");
  assert.equal(a.run("S.currentPath"), KEY); assert.equal(a.run("S.albumRun"), null);
});

test("the keys: 1 to 4 answer, H hints, Space pauses, Return goes on, Escape leaves; a button in focus is pressed by them", async () => {
  const a = await app(), key = (k, tag = "H3", id = "") => a.run(`blindKey({key: ${JSON.stringify(k)}, target: {tagName: "${tag}", id: "${id}"}})`);
  assert.deepEqual(["1", "4", "5", "h", "H", " ", "Enter", "Escape", "Tab", "x"].map(k => key(k)), ["pick1", "pick4", "eat", "hint", "hint", "pause", "next", "leave", "", "eat"]);
  assert.equal(key("Enter", "BUTTON"), ""); assert.equal(key(" ", "BUTTON"), ""); assert.equal(key(" ", "BUTTON", "pblindplay"), "pause"); assert.equal(key("2", "BUTTON"), "pick2");
});

test("console names: with the switch off the blind test names none", async () => {
  const names = SYS_DIRS.map(([k]) => SYS_WORDS[k][0]), found = async on => { const a = await app({ consoleNames: on }), t = a.run("blindSources().map(s => s.name + ' ' + blindRoomLine({games: 1, moreGames: 3}, s.where)).join(' ')"); return names.filter(n => new RegExp("\\b" + n + "\\b").test(t)); };
  assert.deepEqual(await found(false), []); assert.deepEqual(await found(true), ["NES", "SNES"]);
});

test("an even loudness: a quiet tune heard for the first time comes up, a loud one down, both to the same place", async () => {
  const a = await app(), rate = 8000;
  const gain = (amp, quiet) => { a.context.__pcm = Float32Array.from({ length: rate * 2 }, (_, i) => amp * Math.sin(i * 0.35)); return a.run(`S.blind.quiet = ${quiet}; S.songKey = "k"; chip.key = "k"; chip.loud = null; chip.stream = {key: "k", rate: ${rate}, tracks: [], silent: new Set(), chunkFrames: ${2 * rate}, loudest: -Infinity, loudSoFar: {meter: loudMeter(${rate}), seen: new Set()}};
    for (let i = 0; i < 4; i++) loudStreamChunk(i, {pulse1: {numberOfChannels: 1, duration: 2, getChannelData: () => __pcm}}, ${rate}); songLevels().gainDb`); };
  const loud = gain(0.6, true), quiet = gain(0.14, true), apart = 20 * Math.log10(0.6 / 0.14);
  assert.ok(loud < 0, "the loud one: " + loud); assert.ok(quiet > 0, "the quiet one: " + quiet);
  assert.ok(Math.abs(quiet - loud - apart) < 0.3, "they land together: " + (quiet - loud) + " for " + apart);
  assert.ok(gain(0.001, true) <= 8, "but not without end"); assert.equal(gain(0.14, false), 0, "a song he opens himself is as before");
});
