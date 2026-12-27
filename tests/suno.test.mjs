// tests/suno.test.mjs — Remix with Suno (docs/plans/2026-12-27-suno-remix.md): the helper (tools/suno-helper.mjs,
// tools/suno/) against a stand-in for Suno (tests/helpers/fake-suno.mjs), over real HTTP, and the window (src/session/suno.js)
// against a stub helper.
// The address, the keys and the sound here are made up. Nothing reaches Suno.
import test, { after } from "node:test";
import assert from "node:assert/strict";
import { existsSync, mkdtempSync, readFileSync, rmSync, statSync, writeFileSync, mkdirSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { createApp } from "./harness.mjs";
import { SunoClient, toolPayload, rpcAnswer } from "../tools/suno/client.mjs";
import { Remixes, creditsLeft, songUrl } from "../tools/suno/remix.mjs";
import { fakeSuno, listen, ends, MP3 } from "./helpers/fake-suno.mjs";
import { createHelper, originAllowed, startHelper } from "../tools/suno/helper.mjs";
import createAddon, { isLocal } from "../tools/suno/addon.mjs";
import { installAddon, ADDON_FILES } from "../tools/suno-helper.mjs";
import http from "node:http";

const PAGE = "https://night-roll-app.github.io";
const WAV = Buffer.concat([Buffer.from("RIFF\0\0\0\0WAVEfmt "), Buffer.alloc(4000, 1)]);
WAV.writeUInt32LE(WAV.length - 8, 4);
after(() => { for (const f of ends) f(); });
const tmp = () => { const d = mkdtempSync(path.join(tmpdir(), "nr-suno-")); ends.push(() => rmSync(d, { recursive: true, force: true })); return d; };
const until = async (ok, ms = 4000) => { for (const end = Date.now() + ms; Date.now() < end;) { if (await ok()) return true; await new Promise(r => setTimeout(r, 5)); } return false; };

async function rig(o = {}) {
  const suno = await fakeSuno(o), dir = tmp();
  const client = new SunoClient({ authFile: path.join(dir, "auth.json"), mcpUrl: suno.base + "/mcp" });
  const remixes = new Remixes({ client, dir, pollMs: 1 });
  const server = createHelper({ client, remixes, port: 0, maxBytes: 100000 });
  const helper = await listen(server);
  const ask = (p, init = {}) => fetch(helper + p, { ...init, headers: { origin: PAGE, "x-nr-suno": "1", ...init.headers } });
  const signIn = async () => {
    const { url } = await (await ask("/v1/connect", { method: "POST" })).json(), q = suno.approve(url);
    return { url, q, back: await fetch(q.get("redirect_uri").replace("localhost", "127.0.0.1") + "?code=good&state=" + q.get("state")) };
  };
  const send = (q = "title=Ambush&song=a.mid&style=metal&influence=0.6", b = WAV) => ask("/v1/remixes?" + q, { method: "POST", body: b });
  const settled = async () => { await until(() => !remixes.busy()); return remixes.list()[0]; };
  return { suno, dir, client, remixes, helper, ask, signIn, send, settled };
}

test("suno sign-in: registers on the spot with this computer's own address, PKCE, only the scopes a remix needs; the token file is private and the callback page works once", async () => {
  const r = await rig();
  assert.deepEqual(await (await r.ask("/v1/status")).json(), { connected: false });
  const { q, back } = await r.signIn();
  assert.equal(r.suno.log.registered[0].token_endpoint_auth_method, "none");
  assert.deepEqual(r.suno.log.registered[0].redirect_uris, [q.get("redirect_uri")]);
  assert.match(q.get("redirect_uri"), /^http:\/\/localhost:\d+\/oauth\/callback$/);
  assert.equal(q.get("code_challenge_method"), "S256");
  assert.equal(q.get("scope"), "api:v0 credits:spend library:read library:write download profile:read offline_access", "no library:search");
  assert.equal(back.status, 200);
  assert.match(await back.text(), /Suno is connected/);
  assert.equal(statSync(path.join(r.dir, "auth.json")).mode & 0o777, 0o600);
  assert.deepEqual(await (await r.ask("/v1/status")).json(), { connected: true, credits: 2480 });
  const again = await fetch(r.helper + "/oauth/callback?code=good&state=" + q.get("state"));
  assert.equal(again.status, 400, "a state value works once");
  assert.equal(r.client.connected, true, "and a stray visit doesn't sign him out");
});

test("suno sign-in: a wrong state, a decline and sign-in details that name another server are refused", async () => {
  const r = await rig();
  const { url } = await (await r.ask("/v1/connect", { method: "POST" })).json(), q = r.suno.approve(url);
  assert.equal((await fetch(r.helper + "/oauth/callback?code=good&state=nope")).status, 400);
  const no = await fetch(r.helper + "/oauth/callback?error=access_denied&state=" + q.get("state"));
  assert.match(await no.text(), /declined/);
  assert.equal(r.client.connected, false);
  const w = await rig({ wrongIssuer: "https://evil.example" });
  const bad = await w.ask("/v1/connect", { method: "POST" });
  assert.match((await bad.json()).message, /another server/);
});

for (const [name, o] of [["JSON answers", {}], ["event-stream answers in pieces", { sse: true }], ["a session Suno forgot", { dropSession: true }]])
  test("suno remix, " + name + ": song up, read, covered with the style and closeness, both versions back, one file fetched once", async () => {
    const r = await rig(o);
    await r.signIn();
    const job = await (await r.send()).json();
    assert.equal(job.state, "running");
    const end = await r.settled();
    assert.equal(end.state, "done", end.error);
    assert.ok(r.suno.log.put.equals(WAV), "the very bytes");
    assert.equal(r.suno.log.putHeaders.authorization, undefined, "the token stays off the storage address");
    const covers = r.suno.log.calls.filter(c => c[0] === "audio-covers-create");
    assert.equal(covers.length, 1, "asked once: it spends credits");
    assert.deepEqual(covers[0][1], { id: "clip-src", style: "metal", title: "Ambush", controls: { audio_influence: 0.6 }, idempotency_key: "night-roll-" + job.id });
    const waited = r.suno.log.calls.findIndex(c => c[0] === "audio-covers-create");
    assert.ok(r.suno.log.calls.slice(0, waited).filter(c => c[0] === "audio-wait").length >= 2, "not before Suno finished reading the song");
    assert.deepEqual(end.versions.map(v => [v.id, v.status, v.url]), [["clip-a", "complete", "https://suno.com/song/clip-a"], ["clip-b", "complete", ""]], "a link that isn't Suno's is dropped");
    assert.ok(!r.suno.log.calls.some(c => c[0] === "audio-download"), "no download until it is asked for");
    for (let i = 0; i < 2; i++) {
      const f = await r.ask("/v1/remixes/" + job.id + "/versions/clip-a/audio", { method: "POST" });
      assert.equal(f.headers.get("content-type"), "audio/mpeg");
      assert.ok(Buffer.from(await f.arrayBuffer()).equals(MP3));
    }
    assert.equal(r.suno.log.calls.filter(c => c[0] === "audio-download").length, 1, "the second time it comes from this computer");
    const kept = readFileSync(path.join(r.dir, "jobs", job.id + ".json"), "utf8");
    assert.ok(!/SECRET|at-|rt-/.test(kept), "no key and no upload address in the record");
  });

test("suno remix: a plan without the closeness setting gets the same remix at Suno's own, and says so; no credits stops with Suno's words", async () => {
  const r = await rig({ noControls: true });
  await r.signIn(); await r.send();
  const end = await r.settled();
  assert.equal(end.state, "done", end.error);
  assert.match(end.note, /plan/);
  const [a, b] = r.suno.log.calls.filter(c => c[0] === "audio-covers-create").map(c => c[1]);
  assert.ok(a.controls && !b.controls && a.idempotency_key !== b.idempotency_key);
  const p = await rig({ broke: true });
  await p.signIn(); await p.send();
  assert.deepEqual([(await p.settled()).state, p.remixes.list()[0].error], ["failed", "Suno: You have no credits left"]);
});

test("suno remix: a connection cut while the cover is asked for is never sent again; a refused upload says nothing was spent on a remix; one failed version leaves the other", async () => {
  const r = await rig({ coverCut: true });
  await r.signIn(); await r.send();
  assert.match((await r.settled()).error, /Look in your Suno library/);
  assert.equal(r.suno.log.calls.filter(c => c[0] === "audio-covers-create").length, 1);
  const u = await rig({ badUpload: true });
  await u.signIn(); await u.send();
  assert.match((await u.settled()).error, /could not use the song: copyrighted/);
  assert.ok(!u.suno.log.calls.some(c => c[0] === "audio-covers-create"));
  const h = await rig({ halfCover: true });
  await h.signIn(); await h.send();
  assert.deepEqual((await h.settled()).versions.map(v => v.status), ["complete", "failed"]);
  assert.equal(h.remixes.list()[0].state, "done");
});

test("suno remix: a file that costs a download credit needs his yes", async () => {
  const r = await rig({ credit: true });
  await r.signIn(); await r.send();
  const job = await r.settled(), at = "/v1/remixes/" + job.id + "/versions/clip-a/audio";
  const no = await r.ask(at, { method: "POST" });
  assert.deepEqual([no.status, (await no.json()).error], [402, "needs_credit"]);
  assert.ok(!("confirm" in r.suno.log.calls.at(-1)[1]), "confirm is never sent by itself");
  assert.equal((await r.ask(at + "?confirm=1", { method: "POST" })).status, 200);
  assert.equal(r.suno.log.calls.at(-1)[1].confirm, true);
});

test("suno token: a stale one is refreshed once for many calls and the new refresh token kept; a sign-in Suno ended reads as signed out", async () => {
  const r = await rig();
  await r.signIn();
  await r.client.call("account-usage");
  r.suno.expire();
  await Promise.all([1, 2, 3].map(() => r.client.call("account-usage")));
  assert.equal(r.suno.log.refreshes, 1);
  assert.equal(JSON.parse(readFileSync(path.join(r.dir, "auth.json"), "utf8")).token.refresh_token, "rt-2");
  r.suno.revoke();
  await assert.rejects(r.client.call("account-usage"), { code: "signed_out" });
  assert.deepEqual(await (await r.ask("/v1/status")).json(), { connected: false });
});

test("suno helper: only Night Roll's pages may use it, with its header; one remix at a time; not a WAV, too big and no style are refused", async () => {
  const r = await rig();
  await r.signIn();
  for (const headers of [{ origin: "https://evil.example" }, { origin: "http://localhost.evil.example" }, { origin: "null" }]) assert.equal((await r.ask("/v1/status", { headers })).status, 403, JSON.stringify(headers));
  assert.equal((await fetch(r.helper + "/v1/status", { headers: { "x-nr-suno": "1" } })).status, 403, "no Origin");
  assert.equal((await fetch(r.helper + "/v1/remixes?style=metal", { method: "POST", body: WAV, headers: { origin: PAGE } })).status, 403, "no header");
  assert.ok(originAllowed("http://localhost:8000") && !originAllowed("https://night-roll-app.github.io.evil.example") && !originAllowed(undefined));
  const pre = await fetch(r.helper + "/v1/remixes", { method: "OPTIONS", headers: { origin: PAGE, "access-control-request-private-network": "true" } });
  assert.deepEqual([pre.status, pre.headers.get("access-control-allow-origin"), pre.headers.get("access-control-allow-private-network")], [204, PAGE, "true"]);
  assert.equal((await fetch(r.helper + "/v1/remixes", { method: "OPTIONS", headers: { origin: "https://evil.example" } })).headers.get("access-control-allow-origin"), null);
  assert.equal((await r.send("title=A&style=")).status, 400);
  assert.equal((await r.send(undefined, Buffer.alloc(5000))).status, 400);
  assert.equal((await r.send(undefined, Buffer.concat([WAV, Buffer.alloc(200000)]))).status, 413);
  assert.equal(r.suno.log.calls.filter(c => c[0] !== "account-usage").length, 0, "none of that reached Suno");
  const [one, two] = await Promise.all([r.send(), r.send()]);
  assert.deepEqual([one.status, two.status].sort(), [200, 409]);
  await r.settled();
  assert.equal((await r.ask("/v1/remixes/..%2Fauth")).status, 404);
});

test("suno helper restarted: a remix Suno is making is waited for; one stopped before that failed with nothing spent; one stopped mid-request is not sent again", async () => {
  const suno = await fakeSuno(), dir = tmp();
  mkdirSync(path.join(dir, "jobs"));
  const put = (id, step, versions = []) => writeFileSync(path.join(dir, "jobs", id + ".json"), JSON.stringify({ id, at: 1, title: "T", song: "", style: "x", state: "running", step, versions, note: "", error: "" }));
  put("a".repeat(16), "making", [{ id: "clip-a", status: "making" }, { id: "clip-b", status: "making" }]);
  put("b".repeat(16), "listening"); put("c".repeat(16), "asking");
  const client = new SunoClient({ authFile: path.join(dir, "auth.json"), mcpUrl: suno.base + "/mcp" });
  client.auth = { token: { access_token: "at-0", refresh_token: "rt-0", expires_at: Date.now() + 1e6 } };
  const x = new Remixes({ client, dir, pollMs: 1 });
  x.resume();
  assert.ok(await until(() => !x.busy()));
  assert.equal(x.get("a".repeat(16)).state, "done");
  assert.match(x.get("b".repeat(16)).error, /No remix credits/);
  assert.match(x.get("c".repeat(16)).error, /Look in your Suno library/);
  assert.ok(!suno.log.calls.some(c => c[0] === "audio-covers-create"));
  assert.ok(x.remove("b".repeat(16)) && !existsSync(path.join(dir, "jobs", "b".repeat(16) + ".json")));
});

// ---- the add-on: what the iPad app talks to (night-roll-ipad docs/plans/2026-12-28-suno-remix-ipad.md)
const freePort = () => new Promise(r => { const s = http.createServer().listen(0, "127.0.0.1", () => { const p = s.address().port; s.close(() => r(p)); }); });
async function mac(o = {}) { // a stand-in for the bridge: it mounts the add-on as bridge/addons.mjs does
  const suno = await fakeSuno(o), dir = tmp(), port = await freePort(), opened = [], said = [], sends = [];
  let starts = 0, h = null;
  const start = async () => { starts++; h = await startHelper({ port, dir, mcpUrl: suno.base + "/mcp", pollMs: 1, open: u => opened.push(u) });
    h.server.on("request", q => { if (q.method === "POST" && q.url.startsWith("/v1/remixes?")) sends.push(q); }); };
  const addon = createAddon({ log: t => said.push(t) }, { port, start, local: req => req.headers["x-from-mac"] === "1" });
  ends.push(() => { if (h) h.close(); });
  const json = (res, s, b) => { res.writeHead(s, { "content-type": "application/json" }); res.end(JSON.stringify(b)); };
  const bridge = await listen(http.createServer((req, res) => addon.handle(req, res, new URL(req.url, "http://x"), { json })));
  const ask = (p, init = {}) => fetch(bridge + "/v1/suno" + p, { ...init, headers: { "x-nr-suno": "1", ...init.headers } });
  return { suno, dir, port, opened, said, sends, addon, bridge, ask, starts: () => starts, json: async (p, i) => (await ask(p, i)).json() };
}
const ID2 = "00112233445566bb", SEND2 = "/remixes?id=" + ID2 + "&title=Ambush&style=metal&influence=0.6";
const ID = "00112233445566aa", SEND = "/remixes?id=" + ID + "&title=Ambush&style=metal&influence=0.6";

test("suno add-on: starts the helper on the first call, opens the sign-in on the Mac, makes one remix for one id however often it is sent, and hands the file back", async () => {
  const m = await mac();
  const [a, b] = await Promise.all([m.json("/status"), m.json("/status")]);
  assert.deepEqual([a, b, m.starts()], [{ connected: false }, { connected: false }, 1]);
  assert.deepEqual(await m.json("/connect", { method: "POST" }), { opened: true }, "the address stays on the Mac");
  assert.equal(m.opened.length, 1);
  const q = m.suno.approve(m.opened[0]);
  assert.equal(q.get("redirect_uri"), "http://localhost:" + m.port + "/oauth/callback");
  assert.equal((await fetch(q.get("redirect_uri").replace("localhost", "127.0.0.1") + "?code=good&state=" + q.get("state"))).status, 200);
  const twice = await Promise.all([1, 2].map(() => m.json(SEND, { method: "POST", body: WAV, headers: { "content-type": "audio/wav" } })));
  assert.deepEqual(twice.map(j => j.id), [ID, ID]);
  assert.ok(await until(async () => (await m.json("/remixes/" + ID)).state === "done"));
  assert.equal((await m.json(SEND, { method: "POST", body: WAV })).state, "done", "sent again later: the remix it made");
  assert.equal(m.suno.log.calls.filter(c => c[0] === "audio-covers-create").length, 1);
  assert.ok(m.suno.log.put.equals(WAV));
  const f = await m.ask("/remixes/" + ID + "/versions/clip-a/audio", { method: "POST" });
  assert.deepEqual([f.headers.get("content-type"), Buffer.from(await f.arrayBuffer()).equals(MP3)], ["audio/mpeg", true]);
  assert.ok(!/at-|rt-|SECRET|authorize/.test(m.said.join()));
  await m.ask("/remixes/" + ID, { method: "DELETE" });
  assert.equal((await m.ask(SEND, { method: "POST", body: WAV })).status, 409, "a removed remix's id starts no other");
  assert.equal(m.suno.log.calls.filter(c => c[0] === "audio-covers-create").length, 1);
});

test("suno add-on: a web page and a call without the header are refused before the helper starts; a song cut off on the way starts nothing; errors come in the bridge's shape", async () => {
  const m = await mac({ credit: true });
  assert.equal((await m.ask("/status", { headers: { origin: "https://night-roll-app.github.io" } })).status, 403);
  assert.equal((await fetch(m.bridge + "/v1/suno/status")).status, 403);
  assert.equal(m.starts(), 0);
  const no = await m.ask(SEND, { method: "POST", body: WAV });
  assert.deepEqual([no.status, (await no.json()).error.code], [401, "signed_out"]);
  await m.json("/connect?open=1", { method: "POST" });
  const q = m.suno.approve(m.opened[0]);
  await fetch(q.get("redirect_uri").replace("localhost", "127.0.0.1") + "?code=good&state=" + q.get("state"));
  const before = m.sends.length, r = http.request(m.bridge + "/v1/suno" + SEND, { method: "POST", headers: { "x-nr-suno": "1", "content-length": WAV.length } });
  r.on("error", () => {}); r.write(WAV.subarray(0, 2000));
  assert.ok(await until(() => m.sends.length > before), "the helper has the start of the song");
  r.destroy(new Error("cut"));
  assert.ok(await until(() => m.sends[before].destroyed), "the helper saw the cut");
  assert.equal(m.sends[before].complete, false, "and never had the whole song");
  const lost = await m.ask("/remixes/" + ID);
  assert.deepEqual([lost.status, (await lost.json()).error.code], [404, "not_found"]);
  assert.equal((await m.ask(SEND, { method: "POST", body: WAV })).status, 409, "the app was told it isn't here, so it starts nothing when it comes late");
  assert.equal((await m.ask(SEND2, { method: "POST", body: WAV.subarray(0, 3000) })).status, 400, "half a file starts nothing");
  assert.equal((await m.ask(SEND2, { method: "POST", body: WAV, headers: { "x-from-mac": "1" } })).status, 403, "a program on the Mac can't spend");
  assert.equal(m.suno.log.calls.filter(c => c[0] !== "account-usage").length, 0);
  assert.equal((await m.ask("/remixes?id=nope&style=x", { method: "POST", body: WAV })).status, 400);
  await m.ask(SEND2, { method: "POST", body: WAV });
  assert.ok(await until(async () => (await m.json("/remixes/" + ID2)).state === "done"));
  const file = "/remixes/" + ID2 + "/versions/clip-a/audio", pay = await m.ask(file, { method: "POST" });
  assert.deepEqual([pay.status, (await pay.json()).error.code], [402, "needs_credit"]);
  assert.equal((await m.ask(file + "?confirm=1", { method: "POST", headers: { "x-from-mac": "1" } })).status, 403);
  const both = await Promise.all([1, 2].map(() => m.ask(file + "?confirm=1", { method: "POST" })));
  assert.deepEqual(both.map(r => r.status), [200, 200]);
  assert.equal(m.suno.log.calls.filter(c => c[0] === "audio-download" && c[1].confirm).length, 1, "tapped twice, paid once");
});

test("suno add-on: a helper that already runs on the port is used, not a second one; the installed copy is whole and private", async () => {
  const m = await mac();
  const first = await startHelper({ port: m.port, dir: m.dir, mcpUrl: m.suno.base + "/mcp" });
  ends.push(first.close);
  assert.deepEqual(await m.json("/status"), { connected: false });
  assert.equal(m.starts(), 0);
  const state = tmp(), to = installAddon(state);
  assert.equal(to, path.join(state, "local-addons", "suno-remix"));
  for (const f of ADDON_FILES) assert.ok(existsSync(path.join(to, f)), f);
  assert.equal(statSync(to).mode & 0o022, 0);
  assert.equal(typeof (await import(path.join(to, "addon.mjs"))).default, "function", "it loads from there with nothing else beside it");
  assert.throws(() => installAddon(path.join(state, "nowhere")), /full path/);
  assert.ok(isLocal({ socket: { remoteAddress: "::ffff:127.0.0.1" } }) && isLocal({ socket: {} }) && !isLocal({ socket: { remoteAddress: "::ffff:192.168.1.9" } }));
  const idle = await startHelper({ port: await freePort(), dir: tmp(), mcpUrl: m.suno.base + "/mcp", idleMs: 20 });
  assert.ok(await until(() => !idle.server.listening), "one the bridge started ends itself when nobody asks");
});

test("suno answers: structured, wrapped and advice-beside-JSON shapes read the same; an unreadable one names no values", async () => {
  assert.deepEqual(toolPayload({ structuredContent: { data: { id: "x" } } }), { id: "x" });
  assert.deepEqual(toolPayload({ content: [{ type: "text", text: "hello" }, { type: "text", text: '{"id":"x"}' }] }), { id: "x" });
  assert.throws(() => toolPayload({ content: [{ type: "text", text: "hello" }] }), { code: "shape" });
  assert.throws(() => toolPayload({ isError: true, content: [{ type: "text", text: "Nope" }] }), /Suno: Nope/);
  await assert.rejects(rpcAnswer(new Response("data: {\"jsonrpc\":\"2.0\",\"id\":9,\"result\":{}}\n\n", { headers: { "content-type": "text/event-stream" } }), 1), { code: "cut_off" });
  assert.equal(creditsLeft({}), null);
  assert.equal(songUrl("javascript:alert(1)"), "");
  assert.equal(songUrl("https://suno.com.evil.example/song/1"), "");
});

// ---- the window
const app = await createApp();
app.context.URLSearchParams = URLSearchParams; // a browser has it; the harness leaves it out
const run = code => app.run(code), val = code => JSON.parse(run(`JSON.stringify(${code})`));
const KEY = "albums/compositions/nightroll/suno-test.mid";
function song(extra = "") {
  run(`songKey = ${JSON.stringify(KEY)}; localStorage.setItem(draftStoreKey(songKey), "{}"); playing = false; exporting = false;
    song = {ppq: 480, timesig: [4, 4], tempos: [{tick: 0, usq: 500000, sec: 0}], tracks: [{name: "lead", notes: [{t: 0, d: 480, p: 60, v: 80}]}]};
    trackState = [{muted: false, solo: false}]; rollnotes = []; keyRegions = []; declaredTs = null; previewSf = null; editUndo = []; editRedo = []; playCursor = 0; playRate = 1;
    finalizeNotes(); computeSongEnd(); suno = null; clearTimeout(sunoTimer); localStorage.removeItem("nr-suno-url");
    ensureAudio = () => {}; resumeAudio = async () => {}; stop = () => {}; globalThis.__yes = true; globalThis.__said = []; appConfirmImpl = async (...a) => { __said.push(a.slice(0, 3).join(" | ")); return __yes; };
    renderSongOffline = async () => ({ok: true, buffer: {numberOfChannels: 1, sampleRate: 44100, getChannelData: () => new Float32Array(2000)}}); ${extra}`);
}
const JOB = { id: "0123456789abcdef", at: 1, title: "Suno Test", song: KEY, style: "metal", state: "done", step: "ready", note: "", error: "", versions: [{ id: "clip-a", status: "complete", url: "https://suno.com/song/clip-a" }, { id: "clip-b", status: "complete", url: "" }] };
function helper(o = {}) { // the stub helper behind the page's fetch
  const log = [];
  let remixes = o.remixes || [];
  app.context.fetch = async (url, init = {}) => {
    const u = new URL(url), at = (init.method || "GET") + " " + u.pathname + u.search;
    log.push({ at, headers: init.headers, origin: u.origin, body: init.body });
    const json = (s, v) => new Response(JSON.stringify(v), { status: s, headers: { "content-type": "application/json" } });
    if (o.off) throw new TypeError("Failed to fetch");
    if (at === "GET /v1/status") return json(200, o.status || { connected: true, credits: 2480 });
    if (at === "GET /v1/remixes") return json(200, { remixes });
    if (at.startsWith("POST /v1/remixes?")) { const j = { ...JOB, state: "running", step: "upload", versions: [] }; remixes = [j, ...remixes]; return json(200, j); }
    if (/\/audio$/.test(u.pathname)) return o.credit && !u.search ? json(402, { error: "needs_credit", message: "x" }) : new Response(MP3, { status: 200 });
    if (at.startsWith("DELETE")) { remixes = []; return json(200, { stopped: true }); }
    return json(404, { message: "no" });
  };
  return log;
}
const text = id => run(`document.getElementById(${JSON.stringify(id)}).textContent`), shown = id => run(`document.getElementById(${JSON.stringify(id)}).style.display`) !== "none";

test("suno window: no helper → what to run and where; helper without a sign-in → Connect; connected → credits and the styles; opening it sends nothing", async () => {
  song();
  let log = helper({ off: true });
  await run(`sunoOpen()`);
  assert.ok(shown("suSetup") && !shown("suMake") && !shown("suSignin"));
  helper({ status: { connected: false } });
  await run(`sunoRefresh()`);
  assert.ok(shown("suSignin") && !shown("suSetup"));
  log = helper();
  await run(`sunoRefresh()`);
  assert.ok(shown("suMake"));
  assert.equal(text("suState"), "Suno is connected. 2,480 credits left.");
  assert.ok(log.every(c => c.at.startsWith("GET")) && log.every(c => c.headers["x-nr-suno"] === "1"));
  run(`clearTimeout(sunoTimer)`);
});

test("suno window: Send hands over the mix once with the style, the closeness and the song; a song that isn't his, an empty one and an empty style don't go", async () => {
  song();
  const log = helper();
  await run(`sunoOpen("dub reggae, spring reverb")`);
  assert.equal(val(`suno.pick`), null);
  run(`__yes = false`);
  assert.equal(await run(`sunoSend()`), false);
  assert.ok(log.every(c => c.at.startsWith("GET")), "no yes: nothing leaves");
  assert.match(val(`__said`)[0], /uses credits.*2,480/s);
  run(`__yes = true`);
  await run(`sunoSend()`);
  assert.equal(val(`__said`).length, 2, "asked again: a yes is for one remix");
  assert.equal(val(`suno.say`), "");
  const sent = log.filter(c => c.at.startsWith("POST"));
  assert.equal(sent.length, 1);
  const q = new URL("http://x" + sent[0].at.slice(5)).searchParams;
  assert.deepEqual([q.get("style"), q.get("influence"), q.get("song")], ["dub reggae, spring reverb", "0.6", KEY]);
  await run(`sunoSend()`);
  assert.equal(log.filter(c => c.at.startsWith("POST")).length, 1, "a second send waits for the first remix");
  assert.equal(run(`document.getElementById("suGo").disabled`), true);
  run(`clearTimeout(sunoTimer); suno.own = "  "; suno.pick = null; suno.remixes = [];`);
  const n = log.length;
  await run(`sunoSend()`);
  assert.equal(log.length, n);
  assert.equal(text("suSay"), "Say the style first.");
  song(`editableSong = () => false;`);
  assert.match(val(`sunoRefusal()`), /Only your own songs/);
  song(`editableSong = () => true; song.tracks[0].notes = [];`);
  assert.match(val(`sunoRefusal()`), /nothing to send/);
});

test("suno window: Add as track puts the file on the song it came from at bar 1, one undo; another song open is refused; a download that costs a credit asks", async () => {
  song(`globalThis.__imports = []; importAudioFiles = async (items, opts) => { __imports.push({name: items[0].name, n: items[0].bytes.length, opts}); song.tracks.push({name: opts.trackName, notes: []}); }; globalThis.__asked = 0; appConfirmImpl = async () => { __asked++; return globalThis.__yes; };`);
  const log = helper({ remixes: [JOB], credit: true });
  await run(`sunoOpen()`);
  run(`globalThis.__yes = false`);
  await run(`sunoAddTrack(suno.remixes[0], suno.remixes[0].versions[0])`);
  assert.deepEqual([val(`__asked`), val(`__imports`).length], [1, 0], "no: nothing fetched");
  assert.ok(!log.some(c => c.at.includes("confirm=1")));
  run(`globalThis.__yes = true`);
  await run(`sunoAddTrack(suno.remixes[0], suno.remixes[0].versions[0])`);
  assert.deepEqual(val(`__imports`), [{ name: "suno-remix.mp3", n: MP3.length, opts: { key: KEY, at: 0, trackName: "Suno remix" } }]);
  const n = log.length;
  await run(`sunoFile(suno.remixes[0], suno.remixes[0].versions[0])`);
  assert.equal(log.length, n, "fetched once");
  run(`songKey = "albums/compositions/nightroll/other.mid"; localStorage.setItem(draftStoreKey(songKey), "{}");`);
  await run(`sunoAddTrack(suno.remixes[0], suno.remixes[0].versions[0])`);
  assert.match(text("suSay"), /Open Suno Test first/);
  assert.equal(val(`sunoFileName(suno.remixes[0], suno.remixes[0].versions[1])`), "Suno Test (Suno remix 2).mp3");
});

test("suno window: the helper's address is kept on this device, checked, and cleared back to this computer; Ask's remix opens the window and sends nothing", async () => {
  song();
  assert.equal(val(`sunoUrl()`), "http://127.0.0.1:8791");
  assert.ok(val(`sunoUrlSet("https://mac.example/suno/")`));
  assert.equal(val(`sunoUrl()`), "https://mac.example/suno");
  assert.equal(val(`sunoLocal()`), false);
  for (const bad of ["http://a b", "https://u:p@x", "https://x/?a=1"]) assert.equal(val(`sunoUrlSet(${JSON.stringify(bad)})`), false, bad);
  assert.ok(val(`sunoUrlSet("")`) && val(`sunoLocal()`));
  const log = helper();
  const said = await run(`ASK_ACTIONS.find(a => a.name === "remix").run({style: "Metal"})`);
  assert.match(said, /nothing is sent/);
  await until(() => log.length >= 2);
  assert.ok(log.every(c => c.at.startsWith("GET")));
  assert.equal(val(`SUNO_STYLES[suno.pick][0]`), "Metal");
  run(`clearTimeout(sunoTimer)`);
});
