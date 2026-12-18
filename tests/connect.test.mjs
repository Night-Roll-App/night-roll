// tests/connect.test.mjs — Connect your AI (src/ask/connect.js, src/ask/connect-providers.js): a person's own key for
// Anthropic, OpenAI, Google or OpenRouter, called straight from the browser. Every company here is a stub fetch that
// plays the company's own wire at its real address (so consent sees the company's host name, never "local"); the key is
// a fake ("sk-test-not-real"). The one real network call is the AC5 one: the app's real default address,
// http://localhost:1234, with nothing listening.
import test from "node:test";
import assert from "node:assert/strict";
import net from "node:net";
import { readFileSync } from "node:fs";
import { createApp } from "./harness.mjs";
import { runExport } from "../src/platform/export-core.js";

const KEY = "sk-test-not-real";
const BRIDGE = "http://mac.test:8787";
const BRIDGE_TOKEN = "bridge-token-123";

const json = (status, o) => new Response(JSON.stringify(o), { status, headers: { "content-type": "application/json" } });
const sseBody = events => new Response(events.map(e => "data: " + (typeof e === "string" ? e : JSON.stringify(e)) + "\n\n").join(""), { status: 200, headers: { "content-type": "text/event-stream" } });
const lower = h => Object.fromEntries(Object.entries(h || {}).map(([k, v]) => [k.toLowerCase(), String(v)]));

// The companies, as stubs at their real addresses. `script[provider]` is a list of chat answers, one per round.
function companies(log, script = {}) {
  const rounds = { anthropic: 0, openai: 0, google: 0, openrouter: 0 };
  return async (url, init = {}) => {
    const u = String(url), h = lower(init.headers), body = init.body ? JSON.parse(init.body) : null;
    const rec = { url: u, method: init.method || "GET", headers: h, body };
    if (!/^https?:/.test(u)) return json(404, {}); // the app's own files (albums/manifest.json …): not a company, not logged
    log.push(rec);
    if (u.startsWith("https://api.anthropic.com/")) {
      if (h["x-api-key"] !== KEY) return json(401, { type: "error", error: { type: "authentication_error", message: "invalid x-api-key" } });
      if (h["anthropic-dangerous-direct-browser-access"] !== "true") return json(401, { type: "error", error: { message: "CORS requests must set 'anthropic-dangerous-direct-browser-access' header" } }); // a real browser call without it is refused
      if (!h["anthropic-version"]) return json(400, { error: { message: "anthropic-version header is required" } });
      if (u === "https://api.anthropic.com/v1/models") return json(200, { data: [{ id: "claude-sonnet-4-5-20250929", created_at: "2025-09-29" }, { id: "claude-haiku-4-5-20251001" }, { id: "claude-sonnet-4-20250514" }] });
      if (u === "https://api.anthropic.com/v1/messages") return sseBody(script.anthropic[rounds.anthropic++]);
    }
    const bearer = h.authorization === "Bearer " + KEY;
    if (u.startsWith("https://api.openai.com/v1/")) {
      if (!bearer) return json(401, { error: { message: "Incorrect API key provided: sk-te****real" } });
      if (u.endsWith("/models")) return json(200, { data: [{ id: "gpt-5-mini-2025-08-07" }, { id: "gpt-5" }, { id: "gpt-5-mini" }, { id: "text-embedding-3-small" }, { id: "gpt-4.1-mini" }] });
      if (u.endsWith("/chat/completions")) return sseBody(script.openai[rounds.openai++]);
    }
    if (u.startsWith("https://generativelanguage.googleapis.com/v1beta/openai/")) {
      if (!bearer) return json(400, [{ error: { code: 400, message: "API key not valid. Please pass a valid API key." } }]);
      if (u.endsWith("/models")) return json(200, { data: [{ id: "models/gemini-2.5-flash" }, { id: "models/gemini-2.5-flash-lite" }, { id: "models/gemini-2.5-pro" }] });
      if (u.endsWith("/chat/completions")) return sseBody(script.google[rounds.google++]);
    }
    if (u.startsWith("https://openrouter.ai/api/v1/")) {
      if (u.endsWith("/models")) return json(200, { data: [{ id: "anthropic/claude-sonnet-4.5" }, { id: "openai/gpt-5-mini" }] }); // public: answers with any key
      if (!bearer) return json(401, { error: { message: "No auth credentials found" } });
      if (u.endsWith("/key")) return json(200, { data: { label: "test" } });
      if (u.endsWith("/chat/completions")) return sseBody(script.openrouter[rounds.openrouter++]);
    }
    return json(404, { error: { message: "no such route" } });
  };
}

async function mkApp({ storage = {}, fetchImpl } = {}) {
  const app = await createApp({ storage: { "ff1roll-mode": "learning", ...storage } });
  if (fetchImpl) app.context.fetch = fetchImpl;
  app.run(`
    song = {ppq: 480, timesig: [4, 4], tempos: [{tick: 0, usq: 500000, sec: 0}],
            tracks: [{name: "melody", notes: [{t: 0, d: 480, p: 60, v: 80}, {t: 480, d: 480, p: 64, v: 80}]}]};
    songKey = "midi/test.mid"; songEndTick = 4 * 480; playCursor = 0; playing = false; playRate = 1; viewMode = "roll";
    trackState = [{muted: false, solo: false}]; rollnotes = []; keyRegions = []; declaredTs = null; previewSf = null; multiSel = [];
    askAppState = () => "app: stub";
    finalizeNotes();
    globalThis.__asked = [];
    appConfirmImpl = (title, body, ok, cancel) => { __asked.push(title); return Promise.resolve(true); };
  `);
  return app;
}
const val = (app, code) => JSON.parse(app.run(`JSON.stringify(${code})`));
// connected the way the sheet leaves it after a Test that passed
const connected = (provider, model) => ({ "nr-ai-connect-key": KEY, "ff1roll-cfg": JSON.stringify({ aiConnect: { provider, model, on: true } }) });
async function send(app, text) { app.run(`askinput.value = ${JSON.stringify(text)};`); await app.run(`askSend()`); }

test("AC2: Settings › AI has Connect your AI; the sheet leads with Paste a key, lists the four companies, Get a key / cost buttons, one Primary (Test and save); the shared words", async () => {
  // the markup (the harness's DOM makes elements by id and does not parse index.html: the structure is read from the file)
  const src = readFileSync(new URL("../index.html", import.meta.url), "utf8");
  const sheet = src.slice(src.indexOf('<div class="overlay" id="connectsheet"'), src.indexOf('<div class="overlay" id="settingssheet"'));
  const ai = src.slice(src.indexOf('<div class="cfgpane" id="cfgpane-ai">'));
  assert.match(ai.slice(0, 400), /<button id="cfgaiconnect">Connect your AI…<\/button>/, "the first row of Settings › AI");
  assert.match(sheet, /<h2 id="cnh2">Connect your AI<\/h2>/);
  // the three ways, word for word (shared with the native apps), Paste a key first, each with its Secondary button
  const ways = [...sheet.matchAll(/<div class="cnway"><div class="cnwaytext"><b id="\w+">([^<]+)<\/b><span id="\w+">([^<]+)<\/span><\/div><button id="(\w+)"[^>]*>([^<]+)<\/button><\/div>/g)].map(m => [m[1], m[2], m[3], m[4]]);
  assert.deepEqual(ways, [
    ["Paste a key", "Works anywhere. You pay the AI company for what you use, usually cents.", "cnpaste", "Set up"],
    ["This device", "Free. A small model downloads once and runs in this browser. Slower, simpler answers.", "cndevice", "Use this device"],
    ["Other server", "The address of a server you run yourself.", "cnother", "Set up"]]);
  assert.deepEqual([...sheet.matchAll(/<div class="cnstep"[^>]*>([^<]+)<\/div>/g)].map(m => m[1]), ["1. Pick the company", "2. Get a key at the company and copy it", "3. Paste it here and test it"]);
  assert.equal((sheet.match(/class="primary"/g) || []).length, 1, "Test and save is the sheet's one Primary");
  assert.match(sheet, /<button class="primary" id="cntest">Test and save<\/button><\/div>\s*<div class="status cnstatus" id="cnstatus"[^>]*><\/div>\s*<p class="cnhint">If the key works, it is saved on this device and the chat uses it\.<\/p>/);
  assert.match(sheet, /id="cnkeyin"[^>]*placeholder="Paste the key"/);
  assert.match(sheet, /<p id="cnremoveq">Remove the key from this device\?<\/p>/);
  assert.doesNotMatch(sheet, /id="cnnow"/, "no separate \"Not connected yet.\" line: the ways' buttons say what is in use");
  assert.match(sheet, /<button id="cnremove">Remove key<\/button>/, "Remove key's first tap is a Secondary");
  assert.match(sheet, /<button id="cnremovecancel">Cancel<\/button><button class="destructive" id="cnremoveyes">Remove key<\/button>/, "then Cancel, then the Destructive answer");
  assert.match(sheet, /<input type="password" id="cnkeyin"/, "a secure paste box");
  assert.doesNotMatch(sheet, /\bMac\b|relay|Tailscale/i, "store wording: the sheet names no Mac, relay or Tailscale");
  const css = readFileSync(new URL("../css/app.css", import.meta.url), "utf8");
  assert.match(css, /\.connectsheet button \{ min-height: 44px;/, "44px touch targets");
  assert.match(css, /\.connectsheet \.cnlinkbtn \{ min-height: 44px;/, "the company's pages are 44px Secondary buttons");
  assert.match(css, /\.connectsheet \.cnproviders \{ display: grid; grid-template-columns: repeat\(2, minmax\(0, 1fr\)\);/, "the companies are a 2×2 grid at any text size");
  assert.match(css, /button\.destructive \{ background: var\(--bad-fill\)/);
  // the behaviour
  const app = await mkApp();
  app.run(`openSettingsSheet(); document.getElementById("cfgaiconnect").click();`);
  assert.equal(val(app, `document.getElementById("settingssheet").classList.contains("on")`), false, "Settings steps aside");
  assert.equal(val(app, `document.getElementById("connectsheet").classList.contains("on")`), true);
  assert.equal(val(app, `document.getElementById("cnchoose").style.display`), "", "a fresh device starts on the three ways");
  assert.equal(val(app, `document.getElementById("cnpaste").textContent`), "Set up");
  assert.equal(val(app, `document.getElementById("cndevice").textContent`), "Use this device");
  app.run(`document.getElementById("cnpaste").click();`);
  assert.equal(val(app, `document.getElementById("cnkeypane").style.display`), "");
  assert.deepEqual(val(app, `[...document.getElementById("cnproviders").children].map(b => b.textContent)`), ["Anthropic", "OpenAI", "Google", "OpenRouter"]);
  // a first open preselects no company: no ✓, step 2 names none, its buttons wait, Test and save asks for a company
  assert.equal(val(app, `S.connectProvider`), "");
  assert.deepEqual(val(app, `["anthropic","openai","google","openrouter"].map(id => document.getElementById("cnprov-" + id).getAttribute("aria-checked"))`), ["false", "false", "false", "false"]);
  assert.equal(val(app, `document.getElementById("cnstep2").textContent`), "2. Get a key at the company and copy it");
  assert.equal(val(app, `document.getElementById("cnlinks").style.display`), "none");
  assert.match(val(app, `document.getElementById("cnnote").textContent`), /straight to the company\./);
  assert.equal(await app.run(`connectTest()`), false);
  assert.equal(val(app, `document.getElementById("cnstatus").textContent`), "⚠ Pick the company first.");
  app.run(`connectChoose("google");`); // a company button's click (the harness's DOM finds appended children by id only through the list)
  assert.equal(val(app, `document.getElementById("cngetkey").href`), "https://aistudio.google.com/apikey");
  assert.equal(val(app, `document.getElementById("cngetkey").textContent`), "Get a key at Google");
  assert.equal(val(app, `document.getElementById("cnstep2").textContent`), "2. Get a key at Google and copy it");
  assert.equal(val(app, `document.getElementById("cnlinks").style.display`), "");
  assert.equal(val(app, `document.getElementById("cnprice").textContent`), "How much does it cost?");
  assert.equal(val(app, `document.getElementById("cnprice").href`), "https://ai.google.dev/gemini-api/docs/pricing");
  assert.equal(val(app, `document.getElementById("cnprov-google").getAttribute("aria-checked")`), "true");
  assert.equal(val(app, `document.getElementById("cnprov-openai").getAttribute("aria-checked")`), "false");
  assert.equal(val(app, `document.getElementById("cnkeyin").placeholder`), "Paste the key");
  assert.equal(val(app, `document.getElementById("cnnote").textContent`), "The key stays on this device, in this browser. Each message sends your question, plus this song's notes and annotations, from this device straight to Google. Nothing goes through us. Set a spending limit on their site.");
  // Settings › AI: one status line under the button
  assert.equal(val(app, `document.getElementById("cfgaiconnectnow").textContent`), "Not connected");
  // the empty Ask chat on a fresh device offers it too
  app.run(`document.getElementById("connectsheet").classList.remove("on"); openAsk();`);
  assert.equal(val(app, `document.getElementById("askconnectrow").style.display`), "");
  assert.equal(val(app, `document.getElementById("askconnectwords").textContent`), "No AI is connected yet.");
  app.run(`document.getElementById("askconnect").click();`);
  assert.equal(val(app, `document.getElementById("connectsheet").classList.contains("on")`), true);
  // the Claude tab is the bridge's: no Connect row there
  app.run(`S.askTerminal = true; connectAskRow();`);
  assert.equal(val(app, `document.getElementById("askconnectrow").style.display`), "none");
});

test("AC4: Test tries the pasted key; a pass saves company + model + on, the key ONLY in nr-ai-connect-key; Test's words for 401 / 402 / 429 / offline", async () => {
  const log = [];
  let mode = "ok";
  const comp = companies(log);
  const app = await mkApp({ fetchImpl: async (u, i) => {
    if (mode === "offline") throw new TypeError("Load failed");
    if (mode === "402") return json(402, { error: { message: "Insufficient credits" } });
    if (mode === "429quota") return json(429, { error: { message: "You exceeded your current quota, please check your plan and billing details." } });
    if (mode === "429") return json(429, { error: { message: "Rate limit reached" } });
    return comp(u, i);
  } });
  const status = () => val(app, `document.getElementById("cnstatus").textContent`);
  app.run(`openConnectSheet("openai");`);
  app.run(`document.getElementById("cnkeyin").value = "sk-wrong";`);
  const testing = app.run(`connectTest()`);
  assert.equal(status(), "Testing…", "words while it asks");
  assert.equal(val(app, `document.getElementById("cntest").disabled`), true);
  assert.equal(await testing, false);
  assert.equal(status(), "⚠ OpenAI refused that key. Check it was pasted whole, or make a new one.");
  assert.doesNotMatch(status(), /sk-te/, "the company's own 401 text (it echoes a masked key) is not shown");
  assert.equal(val(app, `localStorage.getItem("nr-ai-connect-key")`), null, "a refused key is not kept");
  app.run(`document.getElementById("cnkeyin").value = "  ${KEY}\\n";`);
  for (const [m, re] of [["402", /^⚠ OpenAI says the account has no credit left/], ["429quota", /^⚠ OpenAI says the account is out of credit/], ["429", /^⚠ OpenAI says too many requests right now/], ["offline", /^⚠ OpenAI could not be reached\. Is this device online\?/]]) {
    mode = m; app.run(`document.getElementById("cnkeyin").value = ${JSON.stringify(KEY)};`);
    assert.equal(await app.run(`connectTest()`), false, m);
    assert.match(status(), re, m);
  }
  mode = "ok"; app.run(`document.getElementById("cnkeyin").value = "  ${KEY}\\n";`);
  assert.equal(await app.run(`connectTest()`), true);
  assert.equal(status(), "✓ Works. Connected to OpenAI, using gpt-5-mini.");
  // the pass line (right under Test and save) is the one line saying so; opened again, the connected line and a Secondary Remove key
  assert.equal(val(app, `document.getElementById("cnremoverow").style.display`), "none", "no second connected line under the pass line");
  app.run(`document.getElementById("connectsheet").classList.remove("on"); openConnectSheet();`);
  assert.equal(val(app, `document.getElementById("cnremoverow").style.display`), "");
  assert.equal(val(app, `document.getElementById("cnconnected").textContent`), "✓ Connected to OpenAI");
  assert.equal(val(app, `document.getElementById("cnpaste").textContent`), "OpenAI ✓");
  assert.equal(val(app, `document.getElementById("cfgaiconnectnow").textContent`), "✓ Connected to OpenAI");
  assert.equal(log.at(-1).url, "https://api.openai.com/v1/models");
  assert.deepEqual(Object.keys(log.at(-1).headers).filter(k => /^x-nr/.test(k)), [], "a company gets its own auth only");
  assert.equal(val(app, `localStorage.getItem("nr-ai-connect-key")`), KEY);
  assert.deepEqual(val(app, `cfg().aiConnect`), { provider: "openai", model: "gpt-5-mini", on: true });
  const all = val(app, `Object.keys(localStorage).filter(k => k !== "nr-ai-connect-key").map(k => k + "=" + localStorage.getItem(k)).join("\\n")`);
  assert.doesNotMatch(all, /sk-test-not-real/, "no other storage holds the key: not the cfg, not the bridge token");
  assert.equal(val(app, `localStorage.getItem("ff1roll-aikey")`), null, "the bridge token is untouched");
  assert.equal(val(app, `cfg().aiUrl`), "http://localhost:1234", "the bridge address is untouched");
  // Remove key: a Secondary first, then an in-app question with Cancel and the Destructive answer
  app.run(`document.getElementById("cnremove").click();`);
  assert.equal(val(app, `document.getElementById("cnremoveask").style.display`), "");
  assert.equal(val(app, `document.getElementById("cnremoveq").textContent`), "Remove the key from this device?");
  assert.equal(val(app, `document.getElementById("cnremoverow").style.display`), "none", "the question takes the Remove key row's place");
  app.run(`document.getElementById("cnremovecancel").click();`);
  assert.equal(val(app, `localStorage.getItem("nr-ai-connect-key")`), KEY, "Cancel keeps it");
  app.run(`document.getElementById("cnremove").click(); document.getElementById("cnremoveyes").click();`);
  assert.equal(val(app, `localStorage.getItem("nr-ai-connect-key")`), null);
  assert.equal(val(app, `connectInUse()`), false);
  assert.equal(status(), "✓ Key removed from this device.");
  assert.equal(val(app, `document.getElementById("cnremoverow").style.display`), "none");
  assert.equal(val(app, `document.getElementById("cnpaste").textContent`), "Set up");
  assert.equal(val(app, `document.getElementById("cfgaiconnectnow").textContent`), "Not connected");
});

test("Preselection: a saved company is preselected when the sheet opens; This device says In use while it answers; Settings names what answers", async () => {
  const app = await mkApp({ storage: connected("google", "gemini-2.5-flash") });
  app.run(`openConnectSheet();`);
  assert.equal(val(app, `document.getElementById("cnkeypane").style.display`), "", "a saved key opens on its page");
  assert.equal(val(app, `S.connectProvider`), "google");
  assert.equal(val(app, `document.getElementById("cnprov-google").getAttribute("aria-checked")`), "true");
  assert.equal(val(app, `document.getElementById("cnconnected").textContent`), "✓ Connected to Google");
  app.run(`document.getElementById("cnback").click();`);
  assert.equal(val(app, `document.getElementById("cnpaste").textContent`), "Google ✓");
  // This device chosen: the key stays, This device says In use, Settings says Using this device
  app.run(`document.getElementById("cndevice").click();`);
  assert.equal(val(app, `connectInUse()`), false);
  assert.equal(val(app, `document.getElementById("cfgaiconnectnow").textContent`), "Using this device · Test checks its model");
  app.run(`document.getElementById("settingssheet").classList.remove("on"); openConnectSheet();`);
  assert.equal(val(app, `document.getElementById("cndevice").textContent`), "In use");
  assert.equal(val(app, `document.getElementById("cnpaste").textContent`), "Set up");
  assert.equal(val(app, `document.getElementById("cnconnected").textContent`), "Key saved for Google, not in use. Test and save to use it again.");
});

test("Test per company: Anthropic needs its browser header (the stub refuses without it), Google's ids lose models/, OpenRouter's key is checked on its own route", async () => {
  const log = [];
  const app = await mkApp({ fetchImpl: companies(log) });
  for (const [id, pick] of [["anthropic", "claude-sonnet-4-5-20250929"], ["google", "gemini-2.5-flash"], ["openrouter", "anthropic/claude-sonnet-4.5"]]) {
    app.run(`openConnectSheet(${JSON.stringify(id)}); document.getElementById("cnkeyin").value = ${JSON.stringify(KEY)};`);
    assert.equal(await app.run(`connectTest()`), true, id + ": " + val(app, `document.getElementById("cnstatus").textContent`));
    assert.equal(val(app, `cfg().aiConnect.model`), pick, id);
  }
  const anth = log.find(r => r.url === "https://api.anthropic.com/v1/models");
  assert.equal(anth.headers["anthropic-dangerous-direct-browser-access"], "true");
  assert.equal(anth.headers["x-api-key"], KEY);
  assert.equal(anth.headers.authorization, undefined);
  assert.ok(log.some(r => r.url === "https://openrouter.ai/api/v1/key"), "OpenRouter: the key itself is checked (its model list is public)");
  // a wrong OpenRouter key fails even though /models would answer
  app.run(`openConnectSheet("openrouter"); document.getElementById("cnkeyin").value = "sk-or-wrong";`);
  assert.equal(await app.run(`connectTest()`), false);
  assert.match(val(app, `document.getElementById("cnstatus").textContent`), /OpenRouter refused that key/);
  // without the browser header Anthropic says no: the stub plays that, and the words say "refused"
  assert.equal(await app.run(`connectFetch("https://api.anthropic.com/v1/models", {headers: {"x-api-key": ${JSON.stringify(KEY)}, "anthropic-version": "2023-06-01"}}).then(r => r.status)`), 401);
});

test("OpenAI wire: a chat streams through the company, a tool call runs the app's real tool, round two carries the result; Bearer key, no x-nr-* headers, no bridge request", async () => {
  const log = [];
  const script = { openai: [
    [{ choices: [{ delta: { content: "Let me look. " } }] },
     { choices: [{ delta: { tool_calls: [{ index: 0, id: "call_1", type: "function", function: { name: "act", arguments: "" } }] } }] },
     { choices: [{ delta: { tool_calls: [{ index: 0, function: { arguments: "{\"do\":[{\"action\":\"help\"" } }] } }] },
     { choices: [{ delta: { tool_calls: [{ index: 0, function: { arguments: "}]}" } }] } }] },
     { choices: [{ delta: {}, finish_reason: "tool_calls" }] }, "[DONE]"],
    [{ choices: [{ delta: { content: "Done." } }] }, { choices: [{ delta: {}, finish_reason: "stop" }] }, "[DONE]"],
  ] };
  const app = await mkApp({ storage: connected("openai", "gpt-5-mini"), fetchImpl: companies(log, script) });
  await send(app, "what can you do?");
  const chats = log.filter(r => r.url === "https://api.openai.com/v1/chat/completions");
  assert.equal(chats.length, 2, "two rounds: the tool call, then the answer");
  for (const c of chats) {
    assert.equal(c.headers.authorization, "Bearer " + KEY);
    assert.deepEqual(Object.keys(c.headers).filter(k => /^x-nr/.test(k)), []);
    assert.equal(c.body.model, "gpt-5-mini");
    assert.equal(c.body.stream, true);
    assert.equal(c.body.messages[0].role, "system");
  }
  const r2 = chats[1].body.messages;
  assert.equal(r2.at(-2).role, "assistant");
  assert.equal(r2.at(-2).tool_calls[0].function.name, "act");
  assert.equal(r2.at(-1).role, "tool");
  assert.equal(r2.at(-1).tool_call_id, "call_1");
  assert.ok(r2.at(-1).content.length > 0, "the tool's own result goes back");
  assert.match(val(app, `askLoad().slice(-1)[0].content`), /Done\./);
  assert.equal(val(app, `askLoad().slice(-1)[0].m`), "gpt-5-mini");
  assert.equal(val(app, `askLoad().some(m => m.pending)`), false, "nothing left pending: a company turn has no job");
  assert.deepEqual(log.filter(r => !/^https:\/\/api\.openai\.com\//.test(r.url)).map(r => r.url), [], "nothing else was asked: no bridge, no localhost");
});

test("Google wire: tool calls sent whole and unnumbered are two calls, not one glued together", async () => {
  const app = await mkApp();
  const st = val(app, `(() => { const st = {buf: ""};
    connectChatSSE(st, 'data: {"choices":[{"delta":{"tool_calls":[{"id":"","type":"function","function":{"name":"act","arguments":"{\\\\"do\\\\":[{\\\\"action\\\\":\\\\"play\\\\"}]}"}}]}}]}\\n\\n');
    connectChatSSE(st, 'data: {"choices":[{"delta":{"tool_calls":[{"id":"","type":"function","function":{"name":"act","arguments":"{\\\\"do\\\\":[{\\\\"action\\\\":\\\\"stop\\\\"}]}"}}]}}]}\\n\\ndata: [DONE]\\n\\n');
    return st.tools; })()`);
  assert.equal(st.length, 2);
  assert.deepEqual(st.map(t => JSON.parse(t.args).do[0].action), ["play", "stop"]);
  // and end to end through the chat, at Google's own path
  const log = [];
  const call = (action) => ({ choices: [{ delta: { tool_calls: [{ id: "", type: "function", function: { name: "act", arguments: JSON.stringify({ do: [{ action }] }) } }] } }] });
  const script = { google: [[call("help"), call("help"), { choices: [{ delta: {}, finish_reason: "tool_calls" }] }, "[DONE]"], [{ choices: [{ delta: { content: "ok" } }] }, "[DONE]"]] };
  const app2 = await mkApp({ storage: connected("google", "gemini-2.5-flash"), fetchImpl: companies(log, script) });
  await send(app2, "help me");
  const chats = log.filter(r => r.url === "https://generativelanguage.googleapis.com/v1beta/openai/chat/completions");
  assert.equal(chats.length, 2, "the tool round, then the answer, at Google's own path");
  assert.equal(chats[0].body.model, "gemini-2.5-flash");
  const asst = chats[1].body.messages.filter(m => m.role === "assistant").at(-1);
  assert.equal(asst.tool_calls.length, 2, "two calls went back to Google");
  assert.notEqual(asst.tool_calls[0].id, asst.tool_calls[1].id, "each with its own id, though Google sent none");
  assert.equal(chats[1].body.messages.filter(m => m.role === "tool").length, 2, "two tool results, one per call");
  assert.match(val(app2, `askLoad().slice(-1)[0].content`), /ok/);
});

test("Anthropic wire: Messages SSE with thinking + tool_use; round two sends the model's own blocks back unchanged (thinking and its signature), then a tool_result", async () => {
  const log = [];
  const script = { anthropic: [
    [{ type: "message_start", message: { id: "m1", role: "assistant", content: [] } },
     { type: "content_block_start", index: 0, content_block: { type: "thinking", thinking: "", signature: "" } },
     { type: "content_block_delta", index: 0, delta: { type: "thinking_delta", thinking: "The user wants help." } },
     { type: "content_block_delta", index: 0, delta: { type: "signature_delta", signature: "sig-abc" } },
     { type: "content_block_stop", index: 0 },
     { type: "content_block_start", index: 1, content_block: { type: "text", text: "" } },
     { type: "content_block_delta", index: 1, delta: { type: "text_delta", text: "Checking. " } },
     { type: "content_block_stop", index: 1 },
     { type: "content_block_start", index: 2, content_block: { type: "tool_use", id: "toolu_1", name: "act", input: {} } },
     { type: "content_block_delta", index: 2, delta: { type: "input_json_delta", partial_json: "{\"do\":[{\"action\":" } },
     { type: "content_block_delta", index: 2, delta: { type: "input_json_delta", partial_json: "\"help\"}]}" } },
     { type: "content_block_stop", index: 2 },
     { type: "message_delta", delta: { stop_reason: "tool_use" } },
     { type: "message_stop" }],
    [{ type: "content_block_start", index: 0, content_block: { type: "text", text: "" } },
     { type: "content_block_delta", index: 0, delta: { type: "text_delta", text: "Here you go." } },
     { type: "content_block_stop", index: 0 }, { type: "message_delta", delta: { stop_reason: "end_turn" } }, { type: "message_stop" }],
  ] };
  const app = await mkApp({ storage: connected("anthropic", "claude-sonnet-4-5-20250929"), fetchImpl: companies(log, script) });
  await send(app, "help?");
  const calls = log.filter(r => r.url === "https://api.anthropic.com/v1/messages");
  assert.equal(calls.length, 2, "both rounds reached the company: " + JSON.stringify(log.map(r => r.url)));
  const b1 = calls[0].body;
  assert.equal(b1.model, "claude-sonnet-4-5-20250929");
  assert.equal(typeof b1.system, "string");
  assert.ok(b1.system.length > 100, "the app's system prompt goes as system");
  assert.equal(b1.messages[0].role, "user");
  assert.ok(b1.tools.some(t => t.name === "act" && t.input_schema), "tools in Anthropic's shape");
  assert.equal(calls[0].headers["anthropic-dangerous-direct-browser-access"], "true");
  const m2 = calls[1].body.messages;
  const asst = m2.at(-2), res = m2.at(-1);
  assert.equal(asst.role, "assistant");
  assert.deepEqual(asst.content[0], { type: "thinking", thinking: "The user wants help.", signature: "sig-abc" }, "the thinking block, unchanged");
  assert.deepEqual(asst.content[1], { type: "text", text: "Checking. " });
  assert.deepEqual(asst.content[2], { type: "tool_use", id: "toolu_1", name: "act", input: { do: [{ action: "help" }] } });
  assert.equal(res.role, "user");
  assert.equal(res.content[0].type, "tool_result");
  assert.equal(res.content[0].tool_use_id, "toolu_1");
  assert.match(val(app, `askLoad().slice(-1)[0].content`), /Here you go\./);
});

test("Consent: asked once per company, by the company's own name and host (not \"local\"), before anything is sent; Cancel sends nothing", async () => {
  const log = [];
  const ok = [{ choices: [{ delta: { content: "hi" } }] }, "[DONE]"];
  const app = await mkApp({ storage: connected("openai", "gpt-5-mini"), fetchImpl: companies(log, { openai: [ok, ok, ok], google: [ok] }) });
  app.run(`appConfirmImpl = (title, body, ok, cancel, opts) => { __asked.push(title); globalThis.__card = [title, body, ok, cancel, opts]; return Promise.resolve(false); };`);
  await send(app, "first");
  assert.deepEqual(val(app, `__asked`), ["Send to OpenAI?"]);
  assert.deepEqual(val(app, `__card`), ["Send to OpenAI?", "Each message sends your question, plus this song's notes and annotations, from this device straight to OpenAI, using your key. Nothing goes through us. Asked once.", "Send", "Cancel", {cancelFirst: true}], "the shared consent words; Cancel first, then Send");
  assert.equal(log.length, 0, "Cancel: nothing went to the company");
  assert.equal(val(app, `askinput.value`), "first", "the words stay in the box");
  assert.equal(val(app, `askstatus.textContent`), "not sent", "a declined consent says so");
  app.run(`connectRemove(); openAsk();`);
  assert.equal(val(app, `askstatus.textContent`), "", "M5: not left on the empty chat after the key changes");
  assert.equal(val(app, `document.getElementById("askconnectwords").textContent`), "No AI is connected yet.");
  app.run(`saveCfg({aiConnect: {provider: "openai", model: "gpt-5-mini", on: true}}); localStorage.setItem("nr-ai-connect-key", ${JSON.stringify(KEY)});`);
  app.run(`appConfirmImpl = (title) => { __asked.push(title); return Promise.resolve(true); };`);
  await send(app, "second");
  await send(app, "third");
  assert.deepEqual(val(app, `__asked`), ["Send to OpenAI?", "Send to OpenAI?"], "asked again after Cancel, then never again for OpenAI");
  assert.deepEqual(val(app, `JSON.parse(localStorage.getItem("ff1roll-ai-hosts"))`), ["api.openai.com"]);
  assert.equal(log.filter(r => r.url.endsWith("/chat/completions")).length, 2);
  // another company is asked about on its own
  app.run(`saveCfg({aiConnect: {provider: "google", model: "gemini-2.5-flash", on: true}});`);
  await send(app, "fourth");
  assert.deepEqual(val(app, `__asked`), ["Send to OpenAI?", "Send to OpenAI?", "Send to Google?"]);
});

test("F4: with a company connected, the in-browser backend chosen before still asks consent for the company and sends to it (not WebLLM)", async () => {
  const log = [];
  const app = await mkApp({ storage: { "nr-ai-connect-key": KEY, "ff1roll-cfg": JSON.stringify({ aiBackend: "browser", aiConnect: { provider: "openai", model: "gpt-5-mini", on: true } }) },
    fetchImpl: companies(log, { openai: [[{ choices: [{ delta: { content: "from openai" } }] }, "[DONE]"]] }) });
  await send(app, "hello");
  assert.deepEqual(val(app, `__asked`), ["Send to OpenAI?"]);
  assert.match(val(app, `askLoad().slice(-1)[0].content`), /from openai/);
});

test("F4: a once-seen bridge that is offline holds a send only when no company is connected; connected, the words go to the company and the offline banner is hidden", async () => {
  const log = [];
  const app = await mkApp({ storage: { ...connected("openai", "gpt-5-mini"), "ff1roll-ask-bridge-seen": BRIDGE },
    fetchImpl: async (u, i) => String(u).startsWith(BRIDGE) ? Promise.reject(new TypeError("Load failed")) : companies(log, { openai: [[{ choices: [{ delta: { content: "here" } }] }, "[DONE]"]] })(u, i) });
  app.run(`saveCfg({aiUrl: ${JSON.stringify(BRIDGE)}}); askReachSet(false); openAsk();`);
  assert.equal(val(app, `document.getElementById("askoffline").style.display`), "none", "a company answers this chat: no bridge-offline banner");
  await send(app, "are you there?");
  assert.match(val(app, `askLoad().slice(-1)[0].content`), /here/);
  // not connected: the same state holds the words for the bridge, as before
  app.run(`saveCfg({aiConnect: {...cfg().aiConnect, on: false}}); askinput.value = "wait for it";`);
  await app.run(`askSend()`);
  assert.equal(val(app, `askinput.value`), "wait for it");
  assert.match(val(app, `askstatus.textContent`), /waiting for the Mac/);
});

test("AC5: no key and the REAL default address http://localhost:1234 unreachable → ONE \"Not sent. No AI is connected yet.\" beside the button, the words stay, nothing stored, nothing pending", async (t) => {
  const busy = await new Promise(res => { const s = net.connect(1234, "127.0.0.1"); s.on("connect", () => { s.destroy(); res(true); }); s.on("error", () => res(false)); });
  if (busy) { t.skip("something is listening on localhost:1234 here; AC5 needs it unreachable"); return; }
  const seen = [];
  const app = await mkApp({ fetchImpl: (u, i) => { seen.push(String(u)); return fetch(u, i); } }); // Node's real fetch: a real refused connection
  assert.equal(val(app, `cfg().aiUrl`), "http://localhost:1234", "the shipped default, not a stub address");
  app.run(`openAsk();`);
  await send(app, "what key is this in?");
  assert.equal(val(app, `askinput.value`), "what key is this in?", "the words stay in the box");
  assert.deepEqual(val(app, `askLoad()`), [], "nothing stored");
  assert.equal(val(app, `document.getElementById("askconnectrow").style.display`), "", "the Connect row is there to tap");
  assert.equal(val(app, `document.getElementById("askconnectwords").textContent`), "⚠ Not sent. No AI is connected yet.", "ONE note, beside the button");
  assert.equal(val(app, `askstatus.textContent`), "", "not said twice: the line under the box stays empty");
  assert.doesNotMatch(val(app, `document.getElementById("askconnectwords").textContent`), /Settings/, "no Settings path next to the button that opens it");
  assert.doesNotMatch(val(app, `document.getElementById("asklog").textContent`), /checking whether|can't reach the Mac/, "no endless delivery check");
  assert.ok(seen.filter(u => /^https?:/.test(u)).every(u => u.startsWith("http://localhost:1234/")), "only the default address was tried: " + seen.join(", "));
  assert.doesNotMatch(val(app, `document.getElementById("askconnectwords").textContent`), /\bMac\b|relay|Tailscale/i);
  // a typed address that does not answer, still no key: the same pointer, with the address named
  app.run(`saveCfg({aiUrl: "http://192.168.9.9:1234"}); S.askJobsCache = null;`);
  app.context.fetch = () => Promise.reject(new TypeError("Load failed"));
  await send(app, "again");
  assert.equal(val(app, `document.getElementById("askconnectwords").textContent`), "⚠ Not sent. Can't reach 192.168.9.9:1234.");
  assert.equal(val(app, `askstatus.textContent`), "");
  assert.deepEqual(val(app, `askLoad()`), []);
});

test("F3: choosing the in-browser model or typing a server address turns the company off (key kept); then nothing goes to the company", async () => {
  const log = [];
  const app = await mkApp({ storage: connected("openai", "gpt-5-mini"), fetchImpl: companies(log) });
  app.run(`openSettingsSheet(); document.getElementById("cfgaibackend").value = "browser"; settingsPersist("cfgaibackend");`);
  assert.equal(val(app, `cfg().aiConnect.on`), false);
  assert.equal(val(app, `localStorage.getItem("nr-ai-connect-key")`), KEY, "the key is kept");
  assert.equal(val(app, `connectInUse()`), false);
  app.run(`aiProvider = () => ({id: "browser", chat: async () => "from the browser model"});`);
  await send(app, "local please");
  assert.equal(log.length, 0, "no request left for the company");
  assert.match(val(app, `askLoad().slice(-1)[0].content`), /from the browser model/);
  // Test again turns it back on; a typed address turns it off again
  app.run(`openConnectSheet("openai"); document.getElementById("cnkeyin").value = "";`);
  assert.equal(await app.run(`connectTest()`), true, "Test with the saved key");
  assert.equal(val(app, `cfg().aiConnect.on`), true);
  app.run(`openSettingsSheet(); document.getElementById("cfgaiurl").value = "http://192.168.1.5:1234"; settingsPersist("cfgaiurl");`);
  assert.equal(val(app, `cfg().aiConnect.on`), false);
  assert.equal(val(app, `cfg().aiUrl`), "http://192.168.1.5:1234");
  // the sheet's This device row: off too
  app.run(`saveCfg({aiConnect: {...cfg().aiConnect, on: true}}); openConnectSheet(); document.getElementById("cnback").click(); document.getElementById("cndevice").click();`);
  assert.deepEqual(val(app, `[cfg().aiConnect.on, cfg().aiBackend]`), [false, "browser"]);
});

test("AC4: with a bridge AND a company, every request to the bridge (status, inbox, jobs, the Claude tab) carries the bridge's token and never the company key; company requests carry no x-nr-* and no bridge token", async () => {
  const log = [];
  const comp = companies(log, { openai: [[{ choices: [{ delta: { content: "ok" } }] }, "[DONE]"]] });
  const app = await mkApp({ storage: { ...connected("openai", "gpt-5-mini"), "ff1roll-aikey": BRIDGE_TOKEN, "ff1roll-ai-hosts": JSON.stringify(["mac.test:8787"]) },
    fetchImpl: async (u, i = {}) => {
      if (!String(u).startsWith(BRIDGE)) return comp(u, i); // eslint-disable-line
      log.push({ url: String(u), method: i.method || "GET", headers: lower(i.headers), body: i.body ? String(i.body) : "" });
      const p = new URL(String(u)).pathname;
      if (p === "/v1/status") return json(200, { terminal: true, sessions: true });
      if (p === "/v1/inbox") return json(200, { notes: [] });
      if (p === "/v1/jobs") return json(200, { ok: true });
      if (p === "/v1/terminal") return json(200, { id: 1 });
      return json(200, {});
    } });
  app.run(`saveCfg({aiUrl: ${JSON.stringify(BRIDGE)}});`);
  await app.run(`askStatusPoll()`);
  await app.run(`askInboxPoll()`);
  await app.run(`askJobsSupported()`);
  await send(app, "song chat to the company");
  app.run(`S.askTerminal = true;`);
  assert.equal(val(app, `connectActive()`), false, "the Claude tab is the bridge's");
  await send(app, "to the Worker");
  const bridge = log.filter(r => r.url.startsWith(BRIDGE)), company = log.filter(r => !r.url.startsWith(BRIDGE));
  assert.ok(bridge.some(r => r.url.includes("/v1/status")) && bridge.some(r => r.url.includes("/v1/inbox")) && bridge.some(r => r.url.includes("/v1/terminal")), bridge.map(r => r.url).join(", "));
  for (const r of bridge) {
    assert.doesNotMatch(JSON.stringify(r), /sk-test-not-real/, r.url);
    assert.equal(r.headers.authorization, "Bearer " + BRIDGE_TOKEN, r.url);
  }
  assert.ok(company.some(r => r.url === "https://api.openai.com/v1/chat/completions"));
  for (const r of company) {
    assert.deepEqual(Object.keys(r.headers).filter(k => /^x-nr/.test(k)), [], r.url);
    assert.doesNotMatch(JSON.stringify(r), new RegExp(BRIDGE_TOKEN), "the bridge token never goes to a company");
  }
  assert.doesNotMatch(val(app, `JSON.stringify([...appErrors, ...appDebug])`), /sk-test-not-real/, "never in the error log");
});

test("F5: paired with the relay and \"Other server\" set to the company's own address, a company call uses the page's own fetch, never the relay", async () => {
  const log = [], relayed = [];
  const comp = companies(log, { openai: [[{ choices: [{ delta: { content: "direct" } }] }, "[DONE]"]] });
  const app = await mkApp({ storage: { ...connected("openai", "gpt-5-mini"), "ff1roll-ai-relay": JSON.stringify({ id: "p1", name: "x", kind: "relay", host: "relay.example", code: "A", pairedAt: 1 }) }, fetchImpl: comp });
  app.context.__mods = Promise.resolve([{ createLink: () => ({ rpc: async (...a) => { relayed.push(a); throw new Error("relayed"); }, stop() {} }), idbStore: () => ({ all: async () => [{ id: "p1" }] }) },
    { relayFetch: () => async (...a) => { relayed.push(a); throw new Error("relayed"); }, createRoads: () => ({ fetch: async (...a) => { relayed.push(a); throw new Error("relayed"); }, state: () => ({}), probe: async () => false, mark() {} }) }]);
  // boot wrapped the harness's own fetch (a pairing was in storage): wrap the stub instead, as initRelay1 would
  app.run(`S.relayMods = __mods; S.relayFetchOrig = null; S.relayChooser = null; saveCfg({aiUrl: "https://api.openai.com/v1"}); relayInstall();`);
  assert.equal(val(app, `typeof S.relayFetchOrig`), "function", "fetch is wrapped: a pairing exists");
  assert.equal(val(app, `relayIsBridgeCall("https://api.openai.com/v1/chat/completions")`), true, "the wrapper WOULD relay this address");
  await send(app, "hi");
  assert.equal(relayed.length, 0, "nothing entered the relay");
  assert.ok(log.some(r => r.url === "https://api.openai.com/v1/chat/completions" && r.headers.authorization === "Bearer " + KEY), JSON.stringify(log.map(r => r.url)) + " " + val(app, `askstatus.textContent`) + " " + val(app, `JSON.stringify(askLoad())`));
  assert.match(val(app, `askLoad().slice(-1)[0].content`), /direct/);
});

test("Connected: the context is the full self-explaining one (a company remembers nothing), and nothing is recorded as sent to the bridge's session", async () => {
  const app = await mkApp({ storage: connected("openai", "gpt-5-mini") });
  app.run(`S.askCaps = {bridge: true, terminal: true, sessions: true};`);
  const ctx = val(app, `askContext(askSpan(), askBudget())`);
  assert.doesNotMatch(ctx, /unchanged since your last message/);
  assert.equal(val(app, `S.askCaps.bridge`), true, "the bridge's caps are put back");
  assert.equal(val(app, `askBudget().win`), 128000);
  assert.equal(val(app, `Object.keys(S.askSentPending || {}).length`), 0, "nothing staged as sent");
});

test("Ask action connect_ai opens the sheet on the named company and never takes a key", async () => {
  const app = await mkApp();
  const r = await app.run(`askAct({do: [{action: "connect_ai", provider: "Anthropic"}]})`);
  assert.match(r.final, /opened Connect your AI on Anthropic/);
  assert.equal(val(app, `document.getElementById("connectsheet").classList.contains("on")`), true);
  assert.equal(val(app, `S.connectProvider`), "anthropic");
  assert.match(val(app, `ASK_ACTIONS.find(a => a.name === "connect_ai").spec`), /Never takes, reads or repeats a key/);
  assert.equal(val(app, `ASK_ACTIONS.find(a => a.name === "connect_ai").args`), "provider?", "no key argument");
  await assert.rejects(Promise.resolve(app.run(`askAct({do: [{action: "connect_ai", provider: "acme"}]})`)), /provider is one of anthropic, openai, google, openrouter/);
});

test("AC4: the export never carries the key (it lives outside the exported prefix); the cfg it does carry has no key", async () => {
  const written = new Map();
  const ls = new Map(Object.entries({ "nr-ai-connect-key": KEY, "ff1roll-cfg": JSON.stringify({ aiConnect: { provider: "openai", model: "gpt-5-mini", on: true } }), "ff1roll-mode": "learning" }));
  await runExport({ ls: { keys: () => [...ls.keys()], get: k => ls.get(k) ?? null }, idb: null, draftRead: async () => null, writeMidi: () => new Uint8Array(0),
    serializeNotesList: () => "", beatsFor: () => 4, nsfUrl: f => f, sink: { write: async (p, d) => { written.set(p, typeof d === "string" ? d : Buffer.from(d).toString("utf8")); } }, now: new Date("2026-12-16T00:00:00Z") });
  assert.ok(written.size > 0);
  for (const [p, d] of written) assert.doesNotMatch(d, /sk-test-not-real/, p);
  assert.ok([...written.values()].some(d => /"aiConnect"/.test(d)), "the cfg (without the key) is exported as usual");
});

// #992 (nr#2 follow-ups): a picture goes to the company as the picture itself; Annotate uses the company too.
const PNG = "new Uint8Array([137, 80, 78, 71, 1, 2, 3])"; // base64 iVBORwECAw==
test("Picture, OpenAI wire: an attached picture goes as an image part (a data: URL), its file line does not; nothing is uploaded to a bridge", async () => {
  const log = [];
  const script = { openai: [[{ choices: [{ delta: { content: "A piano roll." } }] }, { choices: [{ delta: {}, finish_reason: "stop" }] }, "[DONE]"]] };
  const app = await mkApp({ storage: connected("openai", "gpt-5-mini"), fetchImpl: companies(log, script) });
  app.run(`connectAskRow();`);
  assert.equal(val(app, `document.getElementById("askattach").style.display`), "", "a company takes pictures: the attach button shows with no bridge");
  await app.run(`askShotKeep(${PNG}, "image/png")`);
  assert.equal(val(app, `S.askShotPending.length`), 1);
  await send(app, "what is this?");
  const chats = log.filter(r => r.url === "https://api.openai.com/v1/chat/completions");
  assert.equal(chats.length, 1);
  const last = chats[0].body.messages.at(-1);
  assert.equal(last.role, "user");
  assert.ok(Array.isArray(last.content), "parts, not one string");
  assert.equal(last.content[0].type, "text");
  assert.match(last.content[0].text, /what is this\?$/);
  assert.doesNotMatch(last.content[0].text, /\(screenshot:/, "no file line for the company");
  assert.deepEqual(last.content.slice(1), [{ type: "image_url", image_url: { url: "data:image/png;base64,iVBORwECAw==" } }]);
  assert.deepEqual(log.filter(r => !/^https:\/\/api\.openai\.com\//.test(r.url)).map(r => r.url), [], "no /v1/shot upload, nothing else asked");
  assert.equal(val(app, `S.askShotPending.length`), 0, "sent: the pending list is empty");
  assert.match(val(app, `askLoad().find(m => m.role === "user").content`), /what is this\?\n\(screenshot: picture\)/, "the chat keeps its 📷 line");
  assert.deepEqual(val(app, `askHost().shotPaths()`), [], "a company's picture is not written into the draft");
});

test("Picture, Anthropic wire: the picture goes as a base64 image block; a picture alone says so in words", async () => {
  const log = [];
  const script = { anthropic: [[{ type: "content_block_start", index: 0, content_block: { type: "text", text: "" } },
    { type: "content_block_delta", index: 0, delta: { type: "text_delta", text: "A roll." } },
    { type: "content_block_stop", index: 0 }, { type: "message_delta", delta: { stop_reason: "end_turn" } }, { type: "message_stop" }]] };
  const app = await mkApp({ storage: connected("anthropic", "claude-sonnet-4-5-20250929"), fetchImpl: companies(log, script) });
  await app.run(`askShotKeep(${PNG}, "image/png")`);
  app.run(`askinput.value = "";`);
  await app.run(`askSend()`);
  const calls = log.filter(r => r.url === "https://api.anthropic.com/v1/messages");
  assert.equal(calls.length, 1);
  const blocks = calls[0].body.messages.at(-1).content;
  assert.equal(blocks[0].type, "text");
  assert.match(blocks[0].text, /\(a picture, no words\)$/);
  assert.deepEqual(blocks[1], { type: "image", source: { type: "base64", media_type: "image/png", data: "iVBORwECAw==" } });
});

test("Annotate uses the connected company: its own consent, the key, ANNOTATE_SYS, no tools; the estimates are tagged with the company's model", async () => {
  const log = [];
  const reply = JSON.stringify({ sections: [], chords: [{ bar: 1, beat: 1, end_bar: 1, end_beat: 4, symbol: "C" }], keys: [] });
  const script = { openai: [[{ choices: [{ delta: { content: reply } }] }, { choices: [{ delta: {}, finish_reason: "stop" }] }, "[DONE]"]] };
  const app = await mkApp({ storage: { ...connected("openai", "gpt-5-mini"), "ff1roll-mode": "normal" }, fetchImpl: companies(log, script) });
  const r = await app.run(`annotateRun({kinds: {sections: false, chords: true, keys: false}})`);
  assert.equal(r.written, 1);
  assert.deepEqual(val(app, `__asked`), ["Send to OpenAI?"], "the company's consent, not the default server's");
  const chats = log.filter(r => r.url === "https://api.openai.com/v1/chat/completions");
  assert.equal(chats.length, 1, "one window, one request, to the company");
  assert.equal(chats[0].headers.authorization, "Bearer " + KEY);
  assert.equal(chats[0].body.model, "gpt-5-mini");
  assert.equal(chats[0].body.tools, undefined, "no tools");
  assert.equal(chats[0].body.messages[0].content, val(app, `ANNOTATE_SYS`));
  assert.deepEqual(log.filter(r => !/^https:\/\/api\.openai\.com\//.test(r.url)).map(r => r.url), [], "no localhost, no bridge");
  assert.equal(val(app, `rollnotes.filter(n => n.ai)[0].ai.model`), "gpt-5-mini");
});

test("Picture, the turn after: the earlier picture goes as words, never as a file line; the chat shows 📷, not the line, after a redraw", async () => {
  const log = [];
  const done = t => [{ choices: [{ delta: { content: t } }] }, { choices: [{ delta: {}, finish_reason: "stop" }] }, "[DONE]"];
  const app = await mkApp({ storage: connected("openai", "gpt-5-mini"), fetchImpl: companies(log, { openai: [done("A roll."), done("Yes.")] }) });
  await app.run(`askShotKeep(${PNG}, "image/png")`);
  await send(app, "what is this?");
  await send(app, "and the second bar?");
  const chats = log.filter(r => r.url === "https://api.openai.com/v1/chat/completions");
  assert.equal(chats.length, 2);
  const body = JSON.stringify(chats[1].body.messages);
  assert.doesNotMatch(body, /\(screenshot:/, "no file line in any turn");
  assert.doesNotMatch(body, /image_url/, "the earlier picture is not sent again");
  const earlier = chats[1].body.messages.find(m => m.role === "user" && typeof m.content === "string" && /what is this\?/.test(m.content));
  assert.match(earlier.content, /what is this\?\n\(a picture was attached here\)$/);
  // a redraw draws stored turns through the host's showText
  assert.equal(val(app, `askHost().showText("hi\\n(screenshot: picture)")`), "hi 📷");
});
