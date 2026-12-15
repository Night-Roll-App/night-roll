// tests/mac-dictation.test.mjs — the web Speak's Mac Whisper pass (src/ui/mac-dictation.js, to-do #723): the rule
// (iPhone/iPad use the Mac, a Mac never does, an unreachable or failing Mac leaves Apple's words silently), the upload
// body and the one-dictation state. Pure: fake navigators, a fake fetch and a fake recorder, no network.
import test from "node:test";
import assert from "node:assert/strict";
import { mdIsIOS, mdIsMac, mdWanted, mdWait, mdBody, mdTranscribe, MacDictation, MD_TYPE } from "../src/ui/mac-dictation.js";

const IPHONE = {userAgent: "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15", platform: "iPhone", maxTouchPoints: 5};
const IPAD = {userAgent: "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 Version/18.0 Safari/605.1.15", platform: "MacIntel", maxTouchPoints: 5};
const MAC = {userAgent: "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 Version/18.0 Safari/605.1.15", platform: "MacIntel", maxTouchPoints: 0};
const ok = {bridgeUrl: "http://mac.example:8788", player: false, off: false, canRecord: true};

test("iPhone and iPad use the Mac; a Mac never does", () => {
  assert.equal(mdIsIOS(IPHONE), true); assert.equal(mdIsMac(IPHONE), false);
  assert.equal(mdIsIOS(IPAD), true, "an iPad whose Safari says Macintosh"); assert.equal(mdIsMac(IPAD), false);
  assert.equal(mdIsIOS(MAC), false); assert.equal(mdIsMac(MAC), true);
  assert.equal(mdWanted({nav: IPHONE, ...ok}), true);
  assert.equal(mdWanted({nav: IPAD, ...ok}), true);
  assert.equal(mdWanted({nav: MAC, ...ok}), false, "Superwhisper on the Mac");
});

test("no bridge that answered, the Retro Player, a device opted out, or no .m4a recorder: no recording", () => {
  assert.equal(mdWanted({nav: IPAD, ...ok, bridgeUrl: ""}), false);
  assert.equal(mdWanted({nav: IPAD, ...ok, player: true}), false);
  assert.equal(mdWanted({nav: IPAD, ...ok, off: true}), false);
  assert.equal(mdWanted({nav: IPAD, ...ok, canRecord: false}), false);
});

test("the wait matches the native apps: 5 s + 15% of the clip, at most 60 s", () => {
  assert.equal(mdWait(0), 5); assert.equal(mdWait(10), 6.5); assert.equal(mdWait(1000), 60);
});

test("through the relay the wait is the native apps' relay wait: 10 s + 0.8 s a second, at most 120 s", () => {
  assert.equal(mdWait(0, true), 10); assert.equal(mdWait(30, true), 34); assert.equal(mdWait(1000, true), 120);
  assert.equal(mdWait(30, false), 9.5);
});

test("the body is one JSON line, a newline, then the audio", () => {
  const b = mdBody({words: ["Night Roll"], apple: "nitro", app: "night-roll", seconds: 2}, new Uint8Array([0, 0, 0, 24, 102, 116, 121, 112]));
  const nl = b.indexOf(10);
  assert.deepEqual(JSON.parse(new TextDecoder().decode(b.slice(0, nl))), {words: ["Night Roll"], apple: "nitro", app: "night-roll", seconds: 2});
  assert.equal(new TextDecoder().decode(b.slice(nl + 5, nl + 9)), "ftyp");
});

const clip = {bytes: new Uint8Array([1, 2, 3]), seconds: 2};
const call = (fetchFn, extra) => mdTranscribe({fetchFn, url: "http://mac.example:8788", headers: {"content-type": "application/json", authorization: "Bearer t"},
  app: "night-roll", bytes: clip.bytes, seconds: clip.seconds, apple: "nitro", words: [], ...extra});

test("the Mac answers: Whisper's text, sent with the dictation type and the token", async () => {
  let seen;
  const t = await call(async (u, o) => { seen = {u, o}; return {status: 200, json: async () => ({text: " Open Night Roll. "})}; });
  assert.equal(t, "Open Night Roll.");
  assert.equal(seen.u, "http://mac.example:8788/v1/transcribe");
  assert.equal(seen.o.headers["content-type"], MD_TYPE, "never the JSON type (415)");
  assert.equal(seen.o.headers.authorization, "Bearer t");
  assert.equal(seen.o.headers["x-nr-app"], "night-roll");
});

test("unreachable, no Whisper (503), an error, silence or no answer in time: null, Apple's words stay", async () => {
  assert.equal(await call(async () => { throw new TypeError("Load failed"); }), null, "unreachable");
  assert.equal(await call(async () => ({status: 503, json: async () => ({install: true})})), null);
  assert.equal(await call(async () => ({status: 502, json: async () => ({})})), null);
  assert.equal(await call(async () => ({status: 200, json: async () => ({text: ""})})), null, "silence");
  const hung = (u, o) => new Promise((_, reject) => o.signal.addEventListener("abort", () => reject(new Error("aborted"))));
  assert.equal(await call(hung, {timeoutMs: 20}), null, "a hung Mac is given up on");
});

test("the road is asked before the wait starts, and decides it; a road that cannot be told is the address's", async t => {
  t.mock.timers.enable({apis: ["setTimeout"]});
  const flush = async () => { for (let i = 0; i < 20; i++) await Promise.resolve(); };
  const hung = (u, o) => new Promise((_, reject) => o.signal.addEventListener("abort", () => reject(new Error("aborted"))));
  const run = async road => { const st = {v: undefined}; call(hung, {seconds: 0, road}).then(v => { st.v = v; }); await flush(); return st; };
  const relay = await run(async () => "relay"), direct = await run(async () => "direct"), lost = await run(async () => { throw new Error("no road"); });
  t.mock.timers.tick(5001); await flush();
  assert.equal(direct.v, null, "the address: 5 s");
  assert.equal(lost.v, null);
  assert.equal(relay.v, undefined, "the relay is still waited for");
  t.mock.timers.tick(5000); await flush();
  assert.equal(relay.v, null, "the relay: 10 s");
});

const box = v => ({value: v});
const recording = (log) => Promise.resolve({stop: async () => { log.push("stop"); return clip; }, cancel: () => log.push("cancel")});
const render = t => "base " + t;

test("Stop: the Mac's words replace the dictated part, and Apple's late result cannot overwrite them", async () => {
  const b = box("base nitro"), log = [];
  const m = new MacDictation({box: b, recording: recording(log), upload: async () => "Night Roll", render});
  m.wrote("base nitro");
  assert.equal(await m.finish(), "base Night Roll");
  assert.equal(b.value, "base Night Roll");
  assert.equal(m.macIn, true);
  assert.equal(await m.finish(), "base Night Roll", "Stop and Send share one upload");
  assert.deepEqual(log, ["stop"]);
});

test("he edited the box since: his edit wins", async () => {
  const b = box("base nitro"), log = [];
  const m = new MacDictation({box: b, recording: recording(log), upload: async () => "Night Roll", render});
  m.wrote("base nitro");
  b.value = "base nitro, typed";
  assert.equal(await m.finish(), null);
  assert.equal(b.value, "base nitro, typed");
});

test("the Mac gave nothing: the box keeps Apple's words, no line", async () => {
  const b = box("base nitro");
  const m = new MacDictation({box: b, recording: recording([]), upload: async () => null, render});
  m.wrote("base nitro");
  assert.equal(await m.finish(), null);
  assert.equal(b.value, "base nitro");
});

test("abandoned (Send cleared the box, a new Speak): nothing is uploaded", async () => {
  const log = [];
  let uploads = 0;
  const m = new MacDictation({box: box(""), recording: recording(log), upload: async () => { uploads++; return "x"; }, render});
  m.cancel();
  assert.equal(await m.finish(), null);
  assert.equal(uploads, 0);
});

test("no recorder (no microphone, no .m4a): nothing is uploaded", async () => {
  let uploads = 0;
  const m = new MacDictation({box: box("a"), recording: Promise.resolve(null), upload: async () => { uploads++; return "x"; }, render});
  assert.equal(await m.finish(), null);
  assert.equal(uploads, 0);
});

test("a clip shorter than half a second is not worth a round trip", async () => {
  let uploads = 0;
  const m = new MacDictation({box: box("a"), recording: Promise.resolve({stop: async () => ({bytes: new Uint8Array(1), seconds: 0.2}), cancel() {}}),
    upload: async () => { uploads++; return "x"; }, render});
  assert.equal(await m.finish(), null);
  assert.equal(uploads, 0);
});
