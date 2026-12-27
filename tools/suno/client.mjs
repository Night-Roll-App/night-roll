// tools/suno/client.mjs — Suno's own MCP server as a small client: sign-in (OAuth 2.1 with PKCE, a client Suno
// registers on the spot, no key) and tool calls over streamable HTTP. Used by tools/suno-helper.mjs only.
// No package: Node's fetch and crypto. docs/plans/2026-12-27-suno-remix.md has what is known and what is guessed.
//
// The sign-in lives in one file this module writes (0600), never in the repo and never in a log line. A tool call that
// can spend credits is sent once: it is repeated only when the server refused it unread (401: a stale token; 404: a
// session it no longer knows), never after a timeout or a broken connection.
import { createHash, randomBytes } from "node:crypto";
import { chmodSync, existsSync, mkdirSync, readFileSync, renameSync, rmSync, writeFileSync } from "node:fs";
import path from "node:path";

export const SUNO_MCP_URL = "https://api.suno.com/mcp";
export const PROTOCOL = "2025-06-18";
// what a remix needs, asked for only when Suno lists it: no search, no playlists beyond what writing a clip takes
export const SCOPES = ["api:v0", "credits:spend", "library:read", "library:write", "download", "profile:read", "offline_access"];
const RPC_MS = 120000; // audio-wait holds a call open for about 50 s

export class SunoError extends Error {
  // code: Suno's own ("insufficient_credits", "feature_not_on_plan", …) or ours ("signed_out", "unreachable", "shape")
  constructor(code, message) { super(message); this.name = "SunoError"; this.code = code; }
}
const b64url = buf => Buffer.from(buf).toString("base64url");
const isObj = v => v !== null && typeof v === "object" && !Array.isArray(v);
const loopback = u => ["127.0.0.1", "localhost", "[::1]"].includes(u.hostname);

export function writePrivate(file, data) { // whole or not at all, readable by this user only
  mkdirSync(path.dirname(file), { recursive: true, mode: 0o700 });
  const tmp = file + "." + process.pid + ".tmp";
  writeFileSync(tmp, data, { mode: 0o600 });
  chmodSync(tmp, 0o600);
  renameSync(tmp, file);
}
export function readJson(file) { try { return JSON.parse(readFileSync(file, "utf8")); } catch { return null; } }

export class SunoClient {
  constructor({ authFile, mcpUrl = SUNO_MCP_URL, fetch: f = globalThis.fetch, clientName = "Night Roll", rpcMs = RPC_MS }) {
    this.authFile = authFile; this.mcpUrl = mcpUrl; this.fetch = f; this.clientName = clientName; this.rpcMs = rpcMs;
    this.auth = readJson(authFile) || {};
    this.pending = null; this.session = null; this.starting = null; this.refreshing = null; this.nextId = 1;
  }
  // every address Suno's answers hand us must be https; a test server on this computer may be plain http
  url(value, what) {
    let u;
    try { u = new URL(value); } catch { throw new SunoError("shape", "Suno's " + what + " is not an address"); }
    if (u.username || u.password || !(u.protocol === "https:" || (u.protocol === "http:" && loopback(u) && loopback(new URL(this.mcpUrl)))))
      throw new SunoError("shape", "Suno's " + what + " is not a safe address");
    return u;
  }
  async http(url, init, ms = 30000) {
    try { return await this.fetch(String(url), { redirect: "error", signal: AbortSignal.timeout(ms), ...init }); }
    catch (err) {
      if (err && err.name === "TimeoutError") throw new SunoError("timeout", "Suno did not answer in time");
      throw new SunoError("unreachable", "Suno could not be reached. Is this computer online?");
    }
  }

  // ---- sign-in
  get connected() { return !!(this.auth.token && (this.auth.token.refresh_token || this.auth.token.expires_at > Date.now())); }
  save() { writePrivate(this.authFile, JSON.stringify(this.auth)); }
  forget() { this.auth = {}; this.session = null; this.pending = null; if (existsSync(this.authFile)) rmSync(this.authFile); }

  async getJson(urls) {
    for (const u of urls) {
      const r = await this.http(u, { headers: { accept: "application/json" } });
      if (r.ok) { try { const j = await r.json(); if (isObj(j)) return j; } catch { /* the next address */ } }
    }
    return null;
  }
  async discover() {
    const mcp = new URL(this.mcpUrl);
    const resource = await this.getJson([mcp.origin + "/.well-known/oauth-protected-resource" + mcp.pathname, mcp.origin + "/.well-known/oauth-protected-resource"]);
    const issuer = this.url((resource && resource.authorization_servers && resource.authorization_servers[0]) || mcp.origin, "sign-in address");
    const p = issuer.pathname.replace(/\/+$/, "");
    const server = await this.getJson([
      issuer.origin + "/.well-known/oauth-authorization-server" + p,
      issuer.origin + "/.well-known/openid-configuration" + p,
      issuer.origin + p + "/.well-known/oauth-authorization-server",
      issuer.origin + p + "/.well-known/openid-configuration"]);
    if (!server) throw new SunoError("shape", "Suno's sign-in details could not be read");
    if (server.issuer && server.issuer.replace(/\/+$/, "") !== issuer.origin + p) throw new SunoError("shape", "Suno's sign-in details name another server");
    const supported = (resource && resource.scopes_supported) || server.scopes_supported || [];
    return {
      authorize: String(this.url(server.authorization_endpoint, "sign-in page")),
      token: String(this.url(server.token_endpoint, "token address")),
      register: server.registration_endpoint ? String(this.url(server.registration_endpoint, "registration address")) : null,
      resource: (resource && resource.resource) || this.mcpUrl,
      scope: SCOPES.filter(s => supported.includes(s)).join(" "),
    };
  }
  // → the Suno page where the person says yes. redirectUri must be this helper's own address on this computer.
  async signInUrl(redirectUri) {
    const meta = await this.discover();
    let client = this.auth.client;
    if (!client || client.redirect_uri !== redirectUri || client.register !== meta.register) {
      if (!meta.register) throw new SunoError("shape", "Suno no longer registers new apps by itself");
      const r = await this.http(meta.register, { method: "POST", headers: { "content-type": "application/json", accept: "application/json" }, body: JSON.stringify({
        client_name: this.clientName, redirect_uris: [redirectUri], grant_types: ["authorization_code", "refresh_token"], response_types: ["code"],
        token_endpoint_auth_method: "none", ...(meta.scope ? { scope: meta.scope } : {}) }) });
      const j = await r.json().catch(() => null);
      if (!r.ok || !j || !j.client_id) throw new SunoError((j && j.error) || "shape", "Suno refused to register this helper (" + r.status + (j && j.error ? ", " + j.error : "") + ")");
      client = { client_id: j.client_id, client_secret: j.client_secret, redirect_uri: redirectUri, register: meta.register };
      this.auth.client = client;
      this.save();
    }
    const verifier = b64url(randomBytes(48)), state = b64url(randomBytes(24));
    this.pending = { verifier, state, meta, client, at: Date.now() };
    const u = new URL(meta.authorize);
    const q = { response_type: "code", client_id: client.client_id, redirect_uri: redirectUri, state, resource: meta.resource,
      code_challenge: b64url(createHash("sha256").update(verifier).digest()), code_challenge_method: "S256" };
    if (meta.scope) q.scope = meta.scope;
    for (const [k, v] of Object.entries(q)) u.searchParams.set(k, v);
    return String(u);
  }
  async finishSignIn({ code, state, error }) {
    const p = this.pending;
    if (!p || state !== p.state || Date.now() - p.at > 15 * 60000) throw new SunoError("signed_out", "That sign-in page is out of date. Start again.");
    this.pending = null; // one use
    if (error || !code) throw new SunoError("signed_out", error === "access_denied" ? "Suno was not connected: the request was declined." : "Suno did not finish the sign-in.");
    await this.tokenRequest(p.meta, p.client, { grant_type: "authorization_code", code, redirect_uri: p.client.redirect_uri, code_verifier: p.verifier });
  }
  async tokenRequest(meta, client, fields) {
    const body = new URLSearchParams({ ...fields, client_id: client.client_id, resource: meta.resource, ...(client.client_secret ? { client_secret: client.client_secret } : {}) });
    const r = await this.http(meta.token, { method: "POST", headers: { "content-type": "application/x-www-form-urlencoded", accept: "application/json" }, body: body.toString() });
    const j = await r.json().catch(() => null);
    if (!r.ok || !j || !j.access_token) {
      if (r.status >= 500 || r.status === 429) throw new SunoError("unreachable", "Suno's sign-in is having trouble (" + r.status + "). Try again in a minute.");
      throw new SunoError("signed_out", "Suno ended the sign-in. Connect it again.");
    }
    this.auth.meta = meta;
    this.auth.token = { access_token: j.access_token, refresh_token: j.refresh_token || (fields.grant_type === "refresh_token" ? fields.refresh_token : undefined),
      expires_at: Date.now() + (Number(j.expires_in) > 0 ? Number(j.expires_in) : 3600) * 1000 };
    this.save();
  }
  async token(stale) { // `stale`: the token Suno just refused
    const t = this.auth.token;
    if (!t) throw new SunoError("signed_out", "Suno is not connected yet.");
    if (t.access_token !== stale && t.expires_at - 60000 > Date.now()) return t.access_token;
    if (!t.refresh_token) { delete this.auth.token; this.save(); throw new SunoError("signed_out", "Suno's sign-in ran out. Connect it again."); }
    // one refresh for every call that is waiting: a refresh token may work only once
    this.refreshing = this.refreshing || this.tokenRequest(this.auth.meta, this.auth.client, { grant_type: "refresh_token", refresh_token: t.refresh_token })
      .catch(err => { if (err.code === "signed_out") { delete this.auth.token; this.save(); } throw err; })
      .finally(() => { this.refreshing = null; });
    await this.refreshing;
    return this.auth.token.access_token;
  }

  // ---- MCP over streamable HTTP
  async post(message, session, ms) {
    let stale;
    for (let tries = 0; ; tries++) {
      const access = await this.token(stale);
      const headers = { "content-type": "application/json", accept: "application/json, text/event-stream", authorization: "Bearer " + access };
      if (session) { headers["mcp-protocol-version"] = session.version; if (session.id) headers["mcp-session-id"] = session.id; }
      const r = await this.http(this.mcpUrl, { method: "POST", headers, body: JSON.stringify(message) }, ms || this.rpcMs);
      if (r.status === 401 && !tries) { stale = access; continue; } // refused unread
      if (r.status === 401) { delete this.auth.token; this.save(); throw new SunoError("signed_out", "Suno's sign-in ran out. Connect it again."); }
      return r;
    }
  }
  async start() {
    if (this.session) return this.session;
    this.starting = this.starting || (async () => {
      const id = this.nextId++;
      const r = await this.post({ jsonrpc: "2.0", id, method: "initialize", params: { protocolVersion: PROTOCOL, capabilities: {}, clientInfo: { name: "night-roll-suno-helper", version: "1" } } });
      if (!r.ok) throw new SunoError("http", "Suno answered " + r.status + " when the helper said hello");
      const out = await rpcAnswer(r, id);
      const session = { id: r.headers.get("mcp-session-id") || null, version: (out && out.protocolVersion) || PROTOCOL };
      const n = await this.post({ jsonrpc: "2.0", method: "notifications/initialized" }, session);
      if (n.body) await n.body.cancel().catch(() => {});
      return (this.session = session);
    })().finally(() => { this.starting = null; });
    return this.starting;
  }
  async rpc(method, params) {
    for (let tries = 0; ; tries++) {
      const session = await this.start();
      const id = this.nextId++;
      const r = await this.post({ jsonrpc: "2.0", id, method, params }, session);
      if (r.status === 404 && session.id && !tries) { this.session = null; continue; } // the session is gone: refused unread
      if (r.status === 429) throw new SunoError("rate_limited", "Suno says too many requests right now. Wait a minute and try again.");
      if (!r.ok) throw new SunoError("http", "Suno answered " + r.status);
      return rpcAnswer(r, id);
    }
  }
  async tools() {
    const out = [];
    let cursor;
    do {
      const r = await this.rpc("tools/list", cursor ? { cursor } : {});
      out.push(...((r && r.tools) || []));
      cursor = r && r.nextCursor;
    } while (cursor && out.length < 1000);
    return out;
  }
  async call(name, args = {}) { return toolPayload(await this.rpc("tools/call", { name, arguments: args })); }
}

// the answer to request `id`, from a JSON body or an event stream (which may carry progress notes first)
export async function rpcAnswer(r, id) {
  const take = m => {
    if (!isObj(m) || m.id !== id) return undefined;
    if (m.error) throw new SunoError("rpc", "Suno: " + String(m.error.message || "the request failed"));
    return { result: m.result };
  };
  if (!/text\/event-stream/i.test(r.headers.get("content-type") || "")) {
    let j;
    try { j = await r.json(); } catch { throw new SunoError("shape", "Suno's answer could not be read"); }
    for (const m of Array.isArray(j) ? j : [j]) { const hit = take(m); if (hit) return hit.result; }
    throw new SunoError("shape", "Suno's answer could not be read");
  }
  const reader = r.body.getReader(), dec = new TextDecoder();
  let buf = "";
  try {
    for (;;) {
      let done, value;
      try { ({ done, value } = await reader.read()); } catch { throw new SunoError("cut_off", "The connection to Suno was cut off"); }
      buf += done ? dec.decode() + "\n\n" : dec.decode(value, { stream: true });
      const events = buf.split(/\r\n\r\n|\n\n|\r\r/);
      buf = events.pop();
      for (const e of events) {
        const data = e.split(/\r\n|\n|\r/).filter(l => l.startsWith("data:")).map(l => l.slice(5).replace(/^ /, "")).join("\n");
        if (!data) continue;
        let m;
        try { m = JSON.parse(data); } catch { continue; }
        for (const one of Array.isArray(m) ? m : [m]) { const hit = take(one); if (hit) return hit.result; }
      }
      if (done) throw new SunoError("cut_off", "The connection to Suno was cut off");
    }
  } finally { reader.cancel().catch(() => {}); }
}

// a tool's result → its one JSON object. Suno may add a second text block of advice for a chat model: left out.
export function toolPayload(result) {
  const texts = ((result && result.content) || []).filter(c => c && c.type === "text" && typeof c.text === "string").map(c => c.text);
  let data = result && result.structuredContent;
  if (!isObj(data)) data = texts.map(t => { try { return JSON.parse(t); } catch { return null; } }).find(isObj);
  if (isObj(data) && isObj(data.data)) data = data.data;
  if (result && result.isError) {
    const e = isObj(data) ? (isObj(data.error) ? data.error : data) : {};
    const said = String(e.message || (typeof (data && data.error) === "string" ? data.error : "") || texts[0] || "the request failed").slice(0, 300);
    throw new SunoError(String(e.code || "tool"), "Suno: " + said);
  }
  if (!isObj(data)) throw new SunoError("shape", "Suno answered without the details this helper needs");
  return data;
}
