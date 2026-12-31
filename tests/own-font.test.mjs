// One's own SoundFonts (to-do #4070): importing one sends nothing; the button in a track's
// menu, after its question, is the only thing that puts one at GitHub. Made-up font, made-up GitHub.
import test from "node:test";
import assert from "node:assert/strict";
import { createApp } from "./harness.mjs";

const PLACE = "maya-example/sounds";
async function app({there = [], size = 24, listing = 200, put = 201, token = "made-up", repo = PLACE} = {}) {
  const a = await createApp(), run = c => a.run(c), val = c => JSON.parse(run(`JSON.stringify(${c})`));
  const bytes = new Uint8Array(24);
  bytes.set([0x52, 0x49, 0x46, 0x46], 0); bytes.set([0x73, 0x66, 0x62, 0x6b], 8);
  const calls = [], hub = {there, listing, put}, answers = [], asked = [];
  Object.assign(a.context, {__bytes: bytes, __big: {length: size}, __parse: {parseSf2: () => ({name: "Night organ", presets: [{name: "Soft", bank: 0, program: 0}, {name: "Loud", bank: 0, program: 1}], samples: {}})},
    __ask: (title, body, ok) => { asked.push({title, body, ok}); return Promise.resolve(answers.shift() === true); },
    __fetch: async (url, o = {}) => {
      url = String(url);
      if (!/soundfonts/.test(url)) return new Promise(() => {}); // whatever else the app looks up at its start
      const method = o.method || "GET";
      calls.push(method + " " + url.replace(/[?].*/, ""));
      if (/night-organ[.]sf2/.test(url) && method === "GET") return {ok: false, status: 404}; // the file itself: not there
      if (method === "GET") return {ok: hub.listing === 200, status: hub.listing, json: async () => hub.there};
      if (hub.put === "offline") throw new Error("Failed to fetch");
      if (hub.put === 201) hub.there = hub.there.concat({name: "night-organ.sf2", size});
      return {ok: hub.put === 201, status: hub.put, json: async () => ({})};
    }});
  run(`sf2PlayModule = Promise.resolve(__parse); idbSf2Put = () => Promise.resolve(true); idbSf2Get = () => Promise.resolve(__big);
       midiBase64 = () => "AAAA"; localStorage.removeItem("ff1roll-sf2-index");
       ${token ? `localStorage.setItem("ff1roll-ghtoken", "${token}")` : `localStorage.removeItem("ff1roll-ghtoken")`};
       saveCfg({nsfRepo: "${repo}", nsfBase: "https://example.invalid/"}); cfg.c = null; appConfirm = __ask; fetch = __fetch;`);
  return {run, val, calls, hub, asked, answers, writes: () => calls.filter(c => !c.startsWith("GET")),
    pick: () => run(`openPickedFiles([{name: "Night organ.sf2", bytes: __bytes}])`), info: () => run(`document.getElementById("noteinfo").textContent`)};
}

test("own font: an import with a token set writes nothing to GitHub and says where the font is", async () => {
  const a = await app();
  await a.pick();
  assert.deepEqual(a.writes(), []);
  assert.deepEqual(a.asked, [], "and it asks nothing");
  assert.equal(a.info(), "✓ “Night organ” is on this device, with 2 sounds: choose them in the menu of a track, under Soundfonts.");
});

const box = a => a.run(`globalThis.__box = document.createElement("div"); ownFontPaint(__box, "night-organ")`);
const words = a => a.run(`__box.children[1] ? __box.children[1].textContent : ""`), button = a => a.run(`__box.children[2] ? __box.children[2].textContent : ""`);
const press = a => a.run(`__box.children[2].click()`);
const until = async (what, f) => { for (let i = 0; i < 200; i++) { if (f()) return; await new Promise(r => setTimeout(r, 5)); } assert.fail("never: " + what); };

test("own font: the button asks, names the place, and only a yes uploads", async () => {
  const a = await app({size: 3e6});
  await a.pick(); a.run(`ownFontBytes.clear()`); await box(a);
  assert.equal(words(a), "Only on this device. It is 3 MB.");
  assert.equal(button(a), "Put it in my place at GitHub…");
  assert.deepEqual(a.writes(), [], "looking only reads");
  a.answers.push(false); press(a);
  await until("the question", () => a.asked.length === 1);
  assert.equal(a.asked[0].title, "Put “Night organ” at GitHub?");
  assert.match(a.asked[0].body, /^It goes to maya-example\/sounds[.] Anybody who knows .* It is 3 MB[.]$/);
  await new Promise(r => setTimeout(r, 20));
  assert.deepEqual(a.writes(), [], "Cancel sends nothing");
  a.answers.push(true); press(a);
  await until("it is there", () => /Also in your place/.test(words(a)));
  assert.deepEqual(a.writes(), ["PUT https://api.github.com/repos/maya-example/sounds/contents/soundfonts/night-organ.sf2"]);
  assert.equal(button(a), "");
  assert.equal(a.info(), "“Night organ” is in your place at GitHub now.");
});

test("own font: one that is there already, or another with its name, has no button", async () => {
  const same = await app({there: [{name: "night-organ.sf2", size: 24}]});
  await same.pick(); await box(same);
  assert.equal(words(same), "✓ Also in your place at GitHub, maya-example/sounds."); assert.equal(button(same), "");
  const other = await app({there: [{name: "night-organ.sf2", size: 99}]});
  await other.pick(); await box(other);
  assert.match(words(other), /^A different instrument called night-organ[.]sf2/); assert.equal(button(other), "");
});

test("own font: the size limits hold: over 50 MB the question says so, over 95 MB there is no button", async () => {
  const big = await app({size: 60e6});
  await big.pick(); big.run(`ownFontBytes.clear()`); await box(big); press(big);
  await until("the question", () => big.asked.length === 1);
  assert.match(big.asked[0].body, /It is 60 MB[.] That is big for GitHub/);
  const huge = await app({size: 96e6});
  await huge.pick(); huge.run(`ownFontBytes.clear()`); await box(huge);
  assert.match(words(huge), /GitHub takes files up to 95 MB/); assert.equal(button(huge), "");
});

test("own font: with no token or no place the button says what is missing and sends nothing", async () => {
  for (const [opts, title] of [[{token: ""}, /Sign in at GitHub first/], [{repo: ""}, /Choose a place first/]]) {
    const a = await app(opts);
    await a.pick(); await box(a);
    assert.equal(words(a), "On this device. It is under 1 MB.");
    press(a); await until("what is missing", () => a.asked.length === 1);
    assert.match(a.asked[0].title, title);
    assert.deepEqual(a.writes(), []);
  }
});

test("own font: a font GitHub refuses, or a connection that breaks, stays here and can be tried again", async () => {
  for (const [put, says] of [[403, /does not let Night Roll write to maya-example/], ["offline", /connection to GitHub broke off/]]) {
    const a = await app({put});
    await a.pick(); await box(a); a.answers.push(true); press(a);
    await until("it says why", () => says.test(words(a)));
    assert.equal(button(a), "Try again…");
  }
});
