// tests/relay.test.mjs — the Mac away from home (src/ask/relay.js, docs/plans/2026-12-14-web-relay.md): which road a
// bridge call takes (the address, or the relay over a pairing) and the fall-back between them. The relay is a fake link
// under the real vendored AppRelay.js: no relay traffic, no real pairing, no IndexedDB of this machine.
import test from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { createApp } from "./harness.mjs";
import * as AppRelay from "../vendor/link/AppRelay.js";

const URL0 = "http://mac.test:8787";
const enc = new TextEncoder();
const INFO = JSON.stringify({ id: "p1", name: "Night Roll on Mac", kind: "relay", host: "relay.example", code: "ABCD-1234", pairedAt: 1 });

// direct: "up" answers 200, "down" throws TypeError, "hang" never answers (until its signal aborts)
async function mk({ road = "auto", paired = true, direct = "up" } = {}) {
  const storage = { "ff1roll-ai-hosts": "[]" };
  if (paired) storage["ff1roll-ai-relay"] = INFO;
  if (road !== "auto") storage["ff1roll-ai-road"] = road;
  const app = await createApp({ storage });
  const log = { direct: [], relay: [], other: [] };
  const answer = (status, o) => ({ status, type: "application/json", body: enc.encode(JSON.stringify(o)) });
  const link = {
    async rpc(method, path, appId, body, fields) {
      log.relay.push({ method, path, appId, fields });
      if (path === "/v1/chat/completions") return answer(202, { job: fields.job, status: "running" });
      if (path.startsWith("/v1/jobs/")) return answer(200, { status: "done", text: "hi", result: { content: "hi from the relay" } });
      return answer(200, { via: "relay" });
    },
    async rpcBytes(method, path, appId, bytes, type) {
      log.relay.push({ method, path, appId, type, bytes: bytes.length });
      if (app.context.__state.clip) return app.context.__state.clip();
      throw new Error("not used");
    },
    stop() {},
  };
  const store = { all: async () => [{ id: "p1" }], put: async () => {}, del: async () => {} };
  app.context.__mods = Promise.resolve([{ createLink: () => link, idbStore: () => store }, AppRelay]);
  app.context.__state = { direct };
  app.context.fetch = async (url, init = {}) => {
    if (!String(url).startsWith(URL0)) { log.other.push(String(url)); return new Response("{}", { status: 200 }); }
    log.direct.push({ url: String(url), method: init.method || "GET" });
    const how = app.context.__state.direct;
    if (how === "down") throw new TypeError("Load failed");
    if (how === "hang") return new Promise((_, reject) => init.signal && init.signal.addEventListener("abort", () => reject(Object.assign(new Error("aborted"), { name: "AbortError" }))));
    return new Response(JSON.stringify({ via: "direct" }), { status: 200, headers: { "content-type": "application/json" } });
  };
  app.run(`
    S.relayMods = __mods; S.relayFetchOrig = null; S.relayLink = null; S.relayChooser = null;
    saveCfg({aiUrl: "${URL0}", aiBackend: "remote"});
    if (relayInfo()) relayInstall(); // as initRelay1 does at boot
  `);
  return { app, log, go: (path, init) => app.run(`fetch(${JSON.stringify(URL0 + path)}, ${JSON.stringify(init || {})}).then(async r => ({status: r.status, text: await r.text()}))`) };
}

test("no pairing: nothing is wrapped, every call goes where it always went", async () => {
  const { app, log, go } = await mk({ paired: false });
  assert.equal(app.run(`S.relayFetchOrig`), null, "fetch is not wrapped until a pairing exists");
  const r = await go("/v1/status");
  assert.equal(JSON.parse(r.text).via, "direct");
  assert.equal(log.relay.length, 0);
});

test("auto: the address while it answers; other sites are never touched", async () => {
  const { app, log, go } = await mk();
  assert.equal(JSON.parse((await go("/v1/status?app=night-roll")).text).via, "direct");
  await app.run(`fetch("https://api.github.com/x")`);
  assert.deepEqual(log.other.filter(u => !u.startsWith("albums/")), ["https://api.github.com/x"]);
  assert.equal(log.relay.length, 0);
  assert.equal(app.run(`S.relayRoad`), "direct");
});

test("auto: the address down → a read goes through the relay at once, and the next calls skip the address for a while", async () => {
  const { app, log, go } = await mk({ direct: "down" });
  const r = await go("/v1/status?app=night-roll");
  assert.equal(JSON.parse(r.text).via, "relay");
  assert.equal(log.direct.length, 1); assert.equal(log.relay[0].path, "/v1/status?app=night-roll"); assert.equal(log.relay[0].appId, "night-roll");
  await go("/v1/inbox?since=0&app=night-roll");
  assert.equal(log.direct.length, 1, "the address is not tried again within the minute");
  assert.equal(app.run(`S.relayRoad`), "relay");
  app.run(`S.relayChooser.mark(false, Date.now() - 61000)`); app.context.__state.direct = "up";
  assert.equal(JSON.parse((await go("/v1/status")).text).via, "direct", "after a minute the address is tried again, and wins");
});

test("auto: an address that hangs is given up after 4 s, not a minute", async () => {
  const { app, log, go } = await mk({ direct: "hang" });
  const p = go("/v1/status");
  for (let i = 0; i < 20; i++) await new Promise(r => setImmediate(r));
  app.tick(app.run(`RELAY_PROBE_MS`)); // the harness's clock: 4 s pass, and the address is given up
  const r = await p;
  assert.equal(JSON.parse(r.text).via, "relay");
  assert.equal(log.direct.length, 1);
});

test("auto: a chat turn with the address down is probed first, then streamed from the relay's job reads", async () => {
  const { app, log, go } = await mk({ direct: "down" });
  const r = await go("/v1/chat/completions", { method: "POST", headers: { "content-type": "application/json", "x-nr-job": "nr-9-abc", "x-nr-song": "albums/x/y.mid" }, body: JSON.stringify({ stream: true, messages: [] }) });
  assert.equal(r.status, 200);
  assert.match(r.text, /hi from the relay/); assert.match(r.text, /\[DONE\]/);
  assert.deepEqual(log.direct.map(d => d.url), [URL0 + "/v1/status?app=night-roll"], "one probe, no chat sent to a dead address");
  assert.deepEqual(log.relay[0].fields, { song: "albums/x/y.mid", job: "nr-9-abc" });
  assert.equal(log.relay[1].path, "/v1/jobs/nr-9-abc");
});

test("relay: every bridge call takes the relay; a call the relay may not carry is refused here", async () => {
  const { log, go } = await mk({ road: "relay" });
  assert.equal(JSON.parse((await go("/v1/status")).text).via, "relay");
  for (const [path, init] of [["/v1/stems/s1", { method: "POST", body: "{}" }], ["/v1/parts/p1", {}], ["/v1/sessions/song", { method: "DELETE" }]]) {
    const no = await go(path, init);
    assert.equal(no.status, 403, path); assert.match(no.text, /through the relay/);
  }
  assert.equal(log.direct.length, 0);
  assert.equal(log.relay.length, 1);
});

test("relay (to-do #369): Stop reaches the Mac's job, and the chat's usage line is read through the relay", async () => {
  const { log, go } = await mk({ road: "relay" });
  assert.equal((await go("/v1/jobs/nr-9-abc", { method: "DELETE" })).status, 200);
  assert.equal(JSON.parse((await go("/v1/sessions/" + encodeURIComponent("albums/x/y.mid"), { cache: "no-store" })).text).via, "relay");
  assert.deepEqual(log.relay.map(r => r.method + " " + r.path), ["DELETE /v1/jobs/nr-9-abc", "GET /v1/sessions/albums%2Fx%2Fy.mid"]);
  assert.equal(log.direct.length, 0);
});

test("relay (story #23 AC4): Stop in a tool round names that round's job, and the relay carries it", async () => {
  // the AI library's Stop DELETEs the job of the round now running (claude-bridge #84; its tests/backends.test.mjs runs the rounds)
  const src = (await import("node:fs")).readFileSync(new URL("../vendor/ai/web/backends.js", import.meta.url), "utf8");
  assert.match(src, /\/v1\/jobs\/" \+ encodeURIComponent\(headers\["x-nr-job"\]\), \{method: "DELETE"/);
  const { log, go } = await mk({ road: "relay" });
  assert.equal((await go("/v1/jobs/nr-9-abc-r1", { method: "DELETE" })).status, 200);
  assert.deepEqual(log.relay.map(r => r.method + " " + r.path), ["DELETE /v1/jobs/nr-9-abc-r1"]);
});

test("relay (to-do #443): Write part — start, reads, cancel and the kept take go through the relay", async () => {
  const { log, go } = await mk({ road: "relay" });
  const id = "20261214-101010-ab12", body = JSON.stringify({ writer: "amt", pad: "x".repeat(80 * 1024) }); // longer than a board message
  assert.equal((await go("/v1/parts/" + id, { method: "POST", headers: { "content-type": "application/json", "x-nr-app": "night-roll" }, body })).status, 200);
  assert.equal(JSON.parse((await go("/v1/parts/" + id, { cache: "no-store" })).text).via, "relay");
  assert.equal((await go("/v1/parts/" + id + "/kept", { method: "POST", headers: { "content-type": "application/json" }, body: "{\"take\":1}" })).status, 200);
  assert.equal((await go("/v1/parts/" + id, { method: "DELETE" })).status, 200);
  assert.equal((await go("/v1/parts")).status, 200);
  assert.deepEqual(log.relay.map(r => r.method + " " + r.path), ["POST /v1/parts/" + id, "GET /v1/parts/" + id, "POST /v1/parts/" + id + "/kept", "DELETE /v1/parts/" + id, "GET /v1/parts"]);
  assert.equal(log.relay[0].appId, "night-roll");
  assert.equal(log.direct.length, 0);
});

test("direct: the relay is never used, even with the address down", async () => {
  const { log, go } = await mk({ road: "direct", direct: "down" });
  await assert.rejects(go("/v1/status"), /Load failed/);
  assert.equal(log.relay.length, 0);
});

test("a send other than a chat turn that fails on the address is not sent again (its caller checks delivery), but the next call takes the relay", async () => {
  const { app, log, go } = await mk();
  await app.run(`relayRoads().then(r => r.mark(true))`); app.context.__state.direct = "down";
  await assert.rejects(go("/v1/terminal", { method: "POST", body: "{}" }), /Load failed/);
  assert.equal(log.relay.length, 0);
  await go("/v1/terminal", { method: "POST", body: "{}" });
  assert.equal(log.relay.length, 1);
});

test("the link's own road (a pairing by address posts to <server>/relay/) never passes through the wrapper", async () => {
  const { app, log } = await mk({ road: "relay" });
  assert.equal(app.run(`relayIsBridgeCall("${URL0}/relay/rh-abc/json?poll=1")`), false);
  assert.equal(app.run(`relayIsBridgeCall("${URL0}/v1/status")`), true);
  app.run(`saveCfg({aiBackend: "browser"})`);
  assert.equal(app.run(`relayIsBridgeCall("${URL0}/v1/status")`), false, "the in-browser model: no bridge at all");
  assert.equal(log.relay.length, 0);
});

test("the road is Roundhouse's shared choice (createRoads, to-do #477): the road in use is the page's to show", async () => {
  const { app, go } = await mk({ direct: "down" });
  await go("/v1/status");
  assert.equal(app.run(`S.relayRoad`), "relay");
  assert.equal(app.run(`S.relayChooser.state().up`), false);
  app.context.__state.direct = "up";
  app.run(`localStorage.setItem("ff1roll-ai-road", "direct")`);
  assert.equal(JSON.parse((await go("/v1/status")).text).via, "direct", "his setting wins over the remembered answer");
  assert.equal(app.run(`S.relayRoad`), "direct");
});

test("relayRoadNow: the road a send would take, found out the way the send itself would", async () => {
  assert.equal(await (await mk({ paired: false })).app.run(`relayRoadNow()`), "direct", "no pairing: there is only the address");
  assert.equal(await (await mk({ road: "relay" })).app.run(`relayRoadNow()`), "relay");
  assert.equal(await (await mk({ road: "direct", direct: "down" })).app.run(`relayRoadNow()`), "direct", "his setting, even with the address down");
  const up = await mk();
  assert.equal(await up.app.run(`relayRoadNow()`), "direct");
  const down = await mk({ direct: "down" }); // a bridge that takes nothing from web pages (--web none) fails here as a dead address does
  assert.equal(await down.app.run(`relayRoadNow()`), "relay");
  assert.equal(await down.app.run(`relayRoadNow()`), "relay");
  assert.deepEqual(down.log.direct.map(d => d.url), [URL0 + "/v1/status?app=night-roll"], "one probe, then the answer is kept");
  assert.equal(down.log.relay.length, 0, "asking sends nothing through the relay");
});

// Speak's Mac pass (to-do #723, src/ui/mac-dictation.js) from chrome.js's own glue, on an iPad paired with a bridge
// whose address does not answer this page (away from home, or a bridge started --web none): the clip takes the chat's
// road, and is given the relay's wait, not the address's.
test("Speak's clip takes the chat's road: through the relay when the address does not answer, with the relay's wait", async () => {
  const { app, log } = await mk({ direct: "down" });
  let answer;
  app.context.__state.clip = () => new Promise(r => { answer = r; });
  app.context.MediaRecorder = class {
    static isTypeSupported(t) { return t === "audio/mp4"; }
    start() {}
    stop() { this.ondataavailable({ data: new Blob([new Uint8Array([0, 0, 0, 24, 102, 116, 121, 112, 77, 52, 65, 32, 1, 2, 3])]) }); this.onstop(); }
  };
  app.context.__box = { value: "apples words", dispatchEvent() {} };
  app.run(`
    Object.assign(navigator, {userAgent: "Mozilla/5.0 (iPad; CPU OS 18_0 like Mac OS X) AppleWebKit/605.1.15", platform: "iPad", maxTouchPoints: 5,
      mediaDevices: {getUserMedia: async () => ({getTracks: () => []})}});
    localStorage.setItem("ff1roll-ask-bridge-seen", aiUrl()); // the bridge has answered this device (askStatusPoll, through the relay)
  `);
  const mac = app.run(`micMacBegin(__box, t => t)`);
  assert.ok(mac, "an iPad with a bridge that has answered records for the Mac");
  for (let i = 0; i < 20; i++) await new Promise(r => setImmediate(r)); // the recorder has started
  app.run(`{ const now = Date.now; Date.now = () => now() + 2000; }`); // two seconds of speech: a clip worth sending (MD_MIN_SECONDS)
  let settled = false;
  const done = mac.finish(); done.then(() => { settled = true; });
  for (let i = 0; i < 200 && !answer; i++) await new Promise(r => setImmediate(r));
  assert.ok(answer, "the clip went to the relay");
  const sent = log.relay.at(-1);
  assert.deepEqual([sent.method, sent.path, sent.appId, sent.type], ["POST", "/v1/transcribe", "night-roll", "application/x-nr-dictation"]);
  assert.ok(sent.bytes > 15, "one JSON line, then the audio");
  assert.deepEqual(log.direct.map(d => d.url), [URL0 + "/v1/status?app=night-roll"], "the address was asked once whether it is there; the clip was never sent to it");
  app.tick(9000); // past the address's wait for this clip (5 s + 15%), inside the relay's (10 s + 0.8 s a second)
  for (let i = 0; i < 20; i++) await new Promise(r => setImmediate(r));
  assert.equal(settled, false, "the relay is given the relay's wait: a clip in pieces is not given up after 5 s");
  answer({ status: 200, type: "application/json", body: enc.encode(JSON.stringify({ text: " The words from the Mac. " })) });
  assert.equal(await done, "The words from the Mac.");
  assert.equal(app.context.__box.value, "The words from the Mac.");
});

test("Speak's clip: a relay that never answers is given up after the relay's wait, and Apple's words stay", async () => {
  const { app } = await mk({ road: "relay" });
  app.context.__state.clip = () => new Promise(() => {});
  let settled = null;
  const p = app.run(`mdTranscribe({fetchFn: (u, o) => fetch(u, o), road: relayRoadNow, url: aiUrl(), headers: {}, app: "night-roll", bytes: new Uint8Array([0, 0, 0, 24, 102, 116, 121, 112]), seconds: 10, apple: "", words: []})`);
  p.then(v => { settled = { v }; });
  for (let i = 0; i < 50; i++) await new Promise(r => setImmediate(r));
  app.tick(17000); for (let i = 0; i < 20; i++) await new Promise(r => setImmediate(r));
  assert.equal(settled, null, "10 s + 0.8 s a second of clip: 18 s for 10 s");
  app.tick(1500); for (let i = 0; i < 20; i++) await new Promise(r => setImmediate(r));
  assert.deepEqual(settled, { v: null });
});

test("vendor/link is Roundhouse's, unchanged: link-sync --check", () => {
  const r = spawnSync(process.execPath, ["tools/link-sync.mjs", "--check"], { cwd: new URL("..", import.meta.url).pathname, encoding: "utf8" });
  assert.equal(r.status, 0, r.stderr);
});

// story nr#5: the store build (tools/package.mjs --store turns SIMPLE_AI true) shows no relay and never uses one
const RELAY_ROWS = ["cfgairelayrow", "cfgairelayform", "cfgairoadrow", "cfgairelayout"];
const rowsShown = app => JSON.parse(app.run(`JSON.stringify(${JSON.stringify(RELAY_ROWS)}.filter(id => document.getElementById(id).style.display !== "none"))`));
test("simple AI (the store build): no relay rows on either backend, and a pairing kept from an older build is ignored", async () => {
  const app = await createApp({ storage: { "ff1roll-ai-hosts": "[]", "ff1roll-ai-relay": INFO, "ff1roll-ai-road": "relay" }, simpleAI: true });
  assert.equal(app.run(`SIMPLE_AI`), true);
  assert.equal(app.run(`relayInfo()`), null, "the stored pairing is not read");
  assert.equal(app.run(`S.relayFetchOrig`), null, "fetch is not wrapped");
  for (const backend of ["remote", "browser", "remote"]) {
    app.run(`document.getElementById("cfgaibackend").value = "${backend}"; aiBackendRows();`);
    assert.deepEqual(rowsShown(app), [], "no relay row with the " + backend + " backend");
  }
  assert.equal(await app.run(`relayRoadNow()`), "direct");
});

test("dev builds keep the relay: its rows show with a server and a pairing is used", async () => {
  const app = await createApp({ storage: { "ff1roll-ai-hosts": "[]", "ff1roll-ai-relay": INFO } });
  assert.equal(app.run(`SIMPLE_AI`), false);
  assert.equal(app.run(`relayInfo() && relayInfo().id`), "p1");
  app.run(`document.getElementById("cfgaibackend").value = "remote"; aiBackendRows();`);
  for (const id of ["cfgairelayrow", "cfgairoadrow", "cfgairelayout"]) assert.ok(rowsShown(app).includes(id), id + " shows");
});
