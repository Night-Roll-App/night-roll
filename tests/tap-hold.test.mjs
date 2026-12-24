// One rule for every control with a menu (nr style guide "Tap, hold and ▾", to-do #2639): a tap does its one main
// thing; a hold, a right-click and the ▾ joined to it open its menu, the same one; a gear means the app's Settings only.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { createApp, pev } from "./harness.mjs";

const ROOT = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const read = f => readFileSync(path.join(ROOT, f), "utf8");
const html = read("index.html").replace(/<!--[\s\S]*?-->/g, "");

const app = await createApp({ intervals: true });
const val = code => { const s = app.run(`JSON.stringify(${code})`); return s === undefined ? undefined : JSON.parse(s); };
const wait = async ms => { for (let t = 0; t < ms; t += 20) { app.tick(20); await new Promise(r => setImmediate(r)); } };
app.run(`document.querySelectorAll = () => [];
  metStart = () => { met.on = true; }; metHalt = () => { met.on = false; };
  createComposition(120, 4, 4);
  while (song.tracks.length < 4) addTrackUndoable({name: "t" + song.tracks.length, notes: []});
  song.tracks.forEach((t, i) => { t.name = ["Lead", "Bass", "Pad", "Bells"][i]; for (let b = 0; b < 32; b++) t.notes.push({t: b * 480, d: 440, p: 60 + i, v: 80}); });
  rollnotes = deriveNoteTypes([{b1: 1, q1: 1, b2: 4, q2: 4, text: "section: Verse", added: true}, {b1: 8, q1: 1, text: "loop: 3.1", added: true}]).map(resolveNote);
  finalizeNotes(); computeSongEnd(); setTracksGroup([2, 3], "Keys"); selTrack = 0; seamUiUpdate(); renderTrackbar();`);

const all = el => [el, ...(el.children || []).flatMap(all)];
const chip = find => all(app.el("trackbar")).find(c => /^chip/.test(c.className || "") && find(c.dataset));
const arrowOf = c => c.children.find(k => k.className === "menuarrow");
const pop = () => app.el("grouppop"), vm = () => app.el("voicemenu");
const rows = el => all(el).filter(k => k.className === "fitem").map(k => k.textContent);
const shut = () => { app.run(`closeGroupPop(); document.getElementById("voicemenu").classList.remove("on"); document.getElementById("metsheet").classList.remove("on"); trackPickLpAt = 0;`); };
// each control: where it is, its ▾, whether its menu is open, what the menu shows, and what its tap changes
const CONTROLS = {
  metronome: { el: () => app.el("metbtn"), arrow: () => app.el("metmenu"), open: () => app.el("metsheet").classList.contains("on"), shows: () => "the metronome panel", main: () => val("!!met.on") },
  loop: { el: () => app.el("seambtn"), arrow: () => app.el("seammenu"), open: () => pop().classList.contains("on"), shows: () => rows(pop()), main: () => val("!!seam") },
  "track chip": { el: () => chip(d => d.ti === "0"), arrow: () => arrowOf(chip(d => d.ti === "0")), open: () => vm().classList.contains("on"), shows: () => rows(vm()), main: () => val("selTrack"), prepare: () => app.run("selTrack = 1; renderTrackbar();") },
  "group chip": { el: () => chip(d => d.group === "Keys"), arrow: () => arrowOf(chip(d => d.group === "Keys")), open: () => pop().classList.contains("on"), shows: () => rows(pop()), main: () => val("groupOpen.size") },
};
const press = async (el, ms) => { // a finger: down, up, then the click a page sends after it
  el.dispatchEvent(pev("pointerdown", { target: el }));
  await wait(ms);
  el.dispatchEvent(pev("pointerup", { target: el }));
  el.click();
  await wait(60);
};

for (const [name, c] of Object.entries(CONTROLS)) {
  test(`${name}: a tap does the main thing and opens nothing; the ▾, a hold and a right-click open the same menu and do nothing else`, async () => {
    if (c.prepare) c.prepare();
    const rest = c.main();
    await press(c.el(), 40);
    assert.notDeepEqual(c.main(), rest, "the tap did its one thing");
    assert.equal(c.open(), false, "and no menu came with it");
    const now = c.main(), seen = {};
    c.arrow().click(); await wait(60);
    assert.equal(c.open(), true, "the ▾ opens the menu");
    seen.arrow = c.shows();
    c.arrow().click(); await wait(60);
    assert.equal(c.open(), false, "the ▾ again closes it");
    shut(); await press(c.el(), 700);
    assert.equal(c.open(), true, "a hold opens it");
    seen.hold = c.shows();
    assert.deepEqual(c.main(), now, "and the finger lifting is not a tap");
    shut(); await press(c.el(), 3000);
    assert.equal(c.open(), true, "a long hold too");
    assert.deepEqual(c.main(), now, "however long it was");
    shut(); c.el().dispatchEvent(pev("pointerdown", { target: c.el(), button: 2 })); c.el().dispatchEvent({ type: "contextmenu" }); await wait(60);
    assert.equal(c.open(), true, "a right-click opens it");
    seen.right = c.shows();
    assert.deepEqual(seen.hold, seen.arrow); assert.deepEqual(seen.right, seen.arrow);
    assert.ok(seen.arrow.length > 0, "and it is not empty");
    shut();
    c.el().click(); await wait(60); // the keyboard's Enter: a click with no press before it
    // (on the track that is already selected, a tap has always opened its menu)
    assert.ok(name === "track chip" ? c.open() : JSON.stringify(c.main()) !== JSON.stringify(now), "after a right-click the next Enter still counts");
    shut();
  });
}

test("the track menu starts with Select several, and picking it ticks that track; the ▾ is on the selected chip only", async () => {
  app.run("trackPick = null; selTrack = 0; renderTrackbar();");
  assert.ok(arrowOf(chip(d => d.ti === "0")), "the selected chip has its ▾");
  assert.equal(arrowOf(chip(d => d.ti === "1")), undefined, "the others stay small");
  await press(chip(d => d.ti === "1"), 700);
  assert.equal(val("voiceMenuTi"), 1, "a hold works on a chip with no ▾");
  assert.equal(val("selTrack"), 0, "and does not move the selection");
  assert.match(rows(vm())[0], /^Select several/);
  all(vm()).find(k => k.id === "vmpick").click();
  assert.deepEqual(val("trackPick"), [1]);
  assert.equal(all(app.el("trackbar")).some(k => k.className === "menuarrow"), false, "while picking, a chip only ticks: no ▾");
  await press(chip(d => d.ti === "0"), 40);
  assert.deepEqual(val("trackPick"), [1, 0]);
  app.run("trackPickEnd(); selTrack = 0; renderTrackbar();"); shut();
});

test("the loop menu: the whole song, this section, off, clear", async () => {
  app.run("seamLeave(true); rangeSel = null; playCursor = 0; seamUiUpdate();");
  const pick = async text => { app.el("seammenu").click(); await wait(40); const b = all(pop()).find(k => k.textContent === text); assert.ok(b, `no "${text}" in ${rows(pop())}`); b.click(); await wait(40); };
  await pick("Loop the whole song");
  assert.deepEqual(val("rangeSel"), { a: 0, b: val("songEndTick"), cycle: true });
  await pick("Loop this section");
  assert.deepEqual(val("[rangeSel.a, rangeSel.b]"), [0, 4 * 1920]);
  await pick("Turn the loop off");
  assert.equal(val("rangeSel.off"), true);
  await pick("Clear the loop");
  assert.equal(val("rangeSel"), null);
  await pick("Hear the loop seam (where it jumps back)");
  assert.equal(val("!!seam"), true);
  await pick("Loop the whole song");
  assert.equal(val("!!seam"), false, "a new loop replaces the seam");
  const b = app.el("seambtn");
  assert.equal(b.classList.contains("active"), true, "lit: the song loops, also in a song with a loop point");
  b.click();
  assert.deepEqual(val("[rangeSel.off, !!seam]"), [true, false], "one tap ends it, and starts no other loop");
  assert.equal(b.classList.contains("active"), false);
  await pick("Clear the loop");
  b.click();
  assert.equal(val("!!seam"), true, "nothing on the ruler: a tap sets the seam, as before");
  app.run("seamLeave(true);");
  shut();
});

test("a song with no loop point: the loop button is there, a tap loops the whole song, then turns the loop off and on", async () => {
  app.run("globalThis.__notes = rollnotes; rollnotes = rollnotes.filter(n => n.loopTo === undefined); finalizeNotes(); rangeSel = null; playCursor = 0; seamUiUpdate();");
  const b = app.el("seambtn"), lit = () => b.classList.contains("active");
  assert.equal(b.style.display, ""); assert.equal(b.title, "Loop on/off"); assert.equal(lit(), false);
  b.click();
  assert.deepEqual(val("[rangeSel.a, rangeSel.b]"), [0, val("songEndTick")]); assert.equal(lit(), true);
  b.click();
  assert.equal(val("rangeSel.off"), true, "off, and the loop stays on the ruler"); assert.equal(lit(), false);
  b.click();
  assert.equal(val("rangeSel.off"), false); assert.equal(lit(), true);
  app.el("seammenu").click(); await wait(40);
  assert.deepEqual(rows(pop()), ["Turn the loop off", "Clear the loop", "Loop the whole song", "Loop this section"], "no seam to hear, so no row for one");
  shut();
  app.run("rollnotes = __notes; finalizeNotes(); rangeSel = null; seamUiUpdate();");
  assert.equal(b.title, "Hear the loop seam", "a song with a loop point keeps ⟲ as it was");
});

// ---- one gear
const GEAR = /M19\.43 12\.98|M12\.2 2h-\.4a2 2 0 0 0-2 2|⚙|&#x?2699;|&#9881;/;
const SETTINGS = { askgear: "the AI window's way to the app's Settings", playersettings: "the Retro Player's own Settings" };
test("a gear means the app's Settings only: a second gear in the page or the code fails here", () => {
  const gears = [...html.matchAll(/<button\b[^>]*>[\s\S]*?<\/button>/g)].filter(m => GEAR.test(m[0])).map(m => /\bid="([^"]+)"/.exec(m[0])?.[1] ?? "a button with no id");
  assert.deepEqual(gears.sort(), Object.keys(SETTINGS).sort(), "a menu of one control is its ▾, never a gear");
  assert.equal((html.match(new RegExp(GEAR, "g")) || []).length, gears.length, "no gear outside a button");
  const walk = d => readdirSync(path.join(ROOT, d), { withFileTypes: true }).flatMap(e => e.isDirectory() ? walk(d + "/" + e.name) : e.name.endsWith(".js") ? [d + "/" + e.name] : []);
  const code = walk("src").filter(f => f !== "src/ui/icons.js").filter(f => { const s = read(f).replace(/^\s*\/\/.*$/gm, ""); return GEAR.test(s) || /\bsettingsGear\b/.test(s); });
  assert.deepEqual(code, [], "code that draws a gear");
  assert.match(read("src/ask/sheet.js"), /getElementById\("askgear"\)[^\n]*openSettingsSheet\(\)/, "the AI window's gear opens the app's Settings");
});

test("the ▾ is part of its control and a finger wide: one outline, each half at least 44px on a touch screen", () => {
  const css = read("css/app.css");
  assert.match(html, /<span class="joined metgroup"><button id="metbtn"[\s\S]*?<\/button><button id="metmenu" class="menuarrow" aria-label="Metronome menu"/);
  assert.match(html, /<span class="joined" id="seamgroup"[^>]*><button id="seambtn"[\s\S]*?<\/button><button id="seammenu" class="menuarrow" aria-label="Loop menu"/);
  assert.match(css, /#timectl \.joined > button \{[^}]*min-width: 44px; min-height: 44px;/);
  assert.match(css.match(/@media \(pointer: coarse\) \{([\s\S]*?)\n  \}/)[1], /\.chip \.menuarrow \{ width: 44px; \}/);
  assert.equal(arrowOf(chip(d => d.group === "Keys")).getAttribute("aria-label"), "Group menu, Keys");
  assert.equal(arrowOf(chip(d => d.ti === "0")).getAttribute("aria-label"), "Track menu, Lead");
  assert.equal(all(app.el("trackbar")).find(k => k.className === "car").textContent.match(/▾/), null, "a folder's open mark is not a menu's ▾");
});

test("two quick taps: the page's double-tap guard never eats one that lands on a chip or its ▾", () => {
  const guard = read("src/input/gestures.js").match(/S\.lastTapEnd < 350 && !e\.target\.closest\("([^"]+)"\)/);
  assert.ok(guard, "the guard's list of what may be tapped twice"); // the harness has no touch events: seen in a real page 2026-12-25
  assert.match(guard[1], /\[role=button\]/);
  assert.equal(arrowOf(chip(d => d.ti === "0")).getAttribute("role"), "button");
});

test("the metronome panel shows its own bpm only when the click uses it: with the song it says so", () => {
  const f = app.el("metfollow"), was = f.value;
  for (const [mode, says] of [["free", /^\d+ bpm$/], ["follow", /^the song's tempo$/], ["trial", /^the song's tempo$/]]) {
    app.run(`met.follow = "${mode}"; applyMetMode();`);
    assert.match(app.el("metbpmlbl").textContent, says, mode);
  }
  app.run(`met.follow = ${JSON.stringify(was || "free")}; applyMetMode();`);
});

test("Escape with one of these menus open closes that menu and takes the key: the loop on the ruler stays", () => {
  const esc = read("src/ui/groups.js").match(/const open = \[([^\]]+)\][\s\S]{0,400}/);
  for (const id of ["grouppop", "voicemenu", "metsheet"]) assert.ok(esc && esc[1].includes(`"${id}"`), id); // the harness has no listener order: walked in a real page 2026-12-25
  assert.match(esc[0], /stopImmediatePropagation\(\)/);
  assert.match(esc[0], /capture: true/, "before the keyboard's own Escape");
});
