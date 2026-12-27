// tests/helpers/fake-suno.mjs — a stand-in for Suno's MCP server and its sign-in, on this computer, for tests/suno.test.mjs
// and tests/e2e/suno.spec.mjs. It takes only the arguments in Suno's own published tool schemas (2026-12-17). What it
// ANSWERS is what other people's code reads from Suno, not a recording: after the first real run, make it answer the same.
import assert from "node:assert/strict";
import http from "node:http";
import { createHash } from "node:crypto";

export const MP3 = Buffer.concat([Buffer.from("ID3"), Buffer.alloc(4000, 7)]);
export const ends = []; // what the test file closes when it is done
export const listen = s => new Promise(r => s.listen(0, "127.0.0.1", () => { ends.push(() => { s.close(); s.closeAllConnections(); }); r("http://127.0.0.1:" + s.address().port); }));

const SCHEMAS = { // argument names from Suno's published input schemas; required first
  "account-usage": [[], []],
  "audio-upload-create": [[], ["title", "file", "files"]],
  "audio-upload-complete": [["id"], ["title"]],
  "audio-wait": [[], ["id", "ids", "until"]],
  "audio-covers-create": [["id", "idempotency_key"], ["controls", "custom_model_id", "duration", "lyrics", "max_mode", "model", "negative_style", "style", "title", "voice_id", "workspace_id"]],
  "audio-download": [["id"], ["confirm", "format"]],
};
// Suno, as far as anyone outside can tell. `o` bends it: noControls, credit, coverHang, sse, dropSession, failCover …
export async function fakeSuno(o = {}) {
  const log = { calls: [], put: null, registered: [], tokens: [], refreshes: 0 };
  let access = "at-0", refresh = "rt-0", challenge = "", session = 0, waits = 0;
  const body = async req => { const c = []; for await (const x of req) c.push(x); return Buffer.concat(c); };
  let base = "";
  const tool = (name, a) => {
    const [need, may] = SCHEMAS[name];
    for (const k of need) assert.ok(k in a, name + " needs " + k);
    for (const k of Object.keys(a)) assert.ok(need.includes(k) || may.includes(k), name + " takes no " + k);
    log.calls.push([name, a]);
    const bad = (code, message) => ({ isError: true, content: [{ type: "text", text: JSON.stringify({ code, message }) }] });
    const ok = v => ({ content: [{ type: "text", text: JSON.stringify(v) }, { type: "text", text: "Tell the user the song is on its way." }] });
    if (name === "account-usage") return ok({ suno_account: { credits_remaining: 2480 } });
    if (name === "audio-upload-create") return ok({ id: "up-1", upload_url: base + "/storage/up-1?sig=SECRET", upload_page_url: base + "/page" });
    if (name === "audio-upload-complete") { assert.ok(log.put, "the file went up first"); return ok({ id: "clip-src", status: "processing" }); }
    if (name === "audio-wait") {
      waits++;
      if (a.id === "clip-src") return ok({ id: "clip-src", status: waits < 3 ? "processing" : o.badUpload ? "error" : "complete", ...(o.badUpload && waits >= 3 ? { error: "copyrighted" } : {}) });
      return ok({ clips: a.ids.map((id, i) => ({ id, title: "T", song_url: i ? "https://evil.example/x" : "https://suno.com/song/" + id, status: o.failCover ? "error" : i && o.halfCover ? "error" : "complete" })) });
    }
    if (name === "audio-covers-create") {
      if (o.noControls && a.controls) return bad("feature_not_on_plan", "Advanced controls need another plan");
      if (o.broke) return bad("insufficient_credits", "You have no credits left");
      return ok({ clip_ids: ["clip-a", "clip-b"], status: "submitted" });
    }
    if (o.credit && !a.confirm) return ok({ status: "requires_credit" });
    return ok({ status: "ok", url: base + "/files/" + a.id + ".mp3" });
  };
  const server = http.createServer(async (req, res) => {
    const u = new URL(req.url, base), raw = await body(req);
    const json = (s, v, h = {}) => { res.writeHead(s, { "content-type": "application/json", ...h }); res.end(JSON.stringify(v)); };
    if (u.pathname === "/.well-known/oauth-protected-resource/mcp") return json(200, { resource: base + "/mcp", authorization_servers: [base + "/api/v2/external/oauth"], scopes_supported: ["api:v0", "credits:spend", "library:read", "library:write", "library:search", "download", "profile:read", "offline_access"] });
    if (u.pathname === "/.well-known/oauth-authorization-server/api/v2/external/oauth") return json(200, { issuer: o.wrongIssuer || base + "/api/v2/external/oauth", authorization_endpoint: base + "/authorize", token_endpoint: base + "/token", registration_endpoint: base + "/register" });
    if (u.pathname === "/register") { log.registered.push(JSON.parse(raw)); return json(201, { client_id: "client-1" }); }
    if (u.pathname === "/token") {
      const f = new URLSearchParams(raw.toString());
      log.tokens.push(Object.fromEntries(f));
      if (f.get("grant_type") === "authorization_code") {
        if (createHash("sha256").update(f.get("code_verifier")).digest("base64url") !== challenge || f.get("code") !== "good") return json(400, { error: "invalid_grant" });
      } else { if (f.get("refresh_token") !== refresh) return json(400, { error: "invalid_grant" }); log.refreshes++; }
      const n = log.tokens.length; access = "at-" + n; refresh = "rt-" + n;
      return json(200, { access_token: access, refresh_token: refresh, expires_in: 3600 });
    }
    if (u.pathname.startsWith("/storage/")) { assert.equal(req.method, "PUT"); log.put = raw; log.putHeaders = req.headers; res.writeHead(200); return res.end(); }
    if (u.pathname.startsWith("/files/")) { assert.equal(req.headers.authorization, undefined, "the token goes to no other address"); res.writeHead(200, { "content-type": "audio/mpeg" }); return res.end(o.file || MP3); }
    if (u.pathname !== "/mcp") return json(404, {});
    if (req.headers.authorization !== "Bearer " + access) return json(401, { error: "invalid_token" });
    const m = JSON.parse(raw);
    if (m.method === "initialize") { session++; return json(200, { jsonrpc: "2.0", id: m.id, result: { protocolVersion: "2025-06-18", capabilities: {} } }, { "mcp-session-id": "s" + session }); }
    if (o.dropSession && session === 1 && m.method === "tools/call") return json(404, {});
    assert.equal(req.headers["mcp-session-id"], "s" + session);
    if (m.id === undefined) { res.writeHead(202); return res.end(); }
    if (m.method === "tools/list") return json(200, { jsonrpc: "2.0", id: m.id, result: { tools: Object.keys(SCHEMAS).map(name => ({ name })) } });
    const result = tool(m.params.name, m.params.arguments);
    if (o.coverCut && m.params.name === "audio-covers-create") return res.destroy();
    if (!o.sse) return json(200, { jsonrpc: "2.0", id: m.id, result });
    res.writeHead(200, { "content-type": "text/event-stream" });
    res.write("event: message\ndata: " + JSON.stringify({ jsonrpc: "2.0", method: "notifications/progress", params: {} }) + "\n\n");
    const text = "data: " + JSON.stringify({ jsonrpc: "2.0", id: m.id, result }) + "\n\n";
    res.write(text.slice(0, 25)); setTimeout(() => res.end(text.slice(25)), 5); // an event in two pieces
  });
  base = await listen(server);
  return { base, log, approve: url => { const q = new URL(url).searchParams; challenge = q.get("code_challenge"); return q; }, expire: () => { access = "gone"; }, revoke: () => { access = "gone"; refresh = "gone"; } };
}
