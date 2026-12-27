// tools/suno/helper.mjs — Night Roll's door to the person's own Suno account: a small server on this computer only
// (127.0.0.1:8791). tools/suno-helper.mjs starts it by hand (npm run suno); addon.mjs, in the Mac's bridge, starts it
// for the iPad app as a program of its own (node helper.mjs), so a remix goes on when the bridge restarts. Why a helper: Suno signs an app in through an address on the same computer, and a web page can't be
// relied on to call Suno's server itself. docs/plans/2026-12-27-suno-remix.md. The sign-in, the remixes' records and
// their files are in ~/.night-roll-suno (NR_SUNO_DIR), readable by this user only.
import http from "node:http";
import os from "node:os";
import path from "node:path";
import { spawn } from "node:child_process";
import { fileURLToPath } from "node:url";
import { SunoClient, SunoError, SUNO_MCP_URL } from "./client.mjs";
import { Remixes, JOB_ID, creditsLeft } from "./remix.mjs";

export const PORT = 8791, MAX_BYTES = 200 * 1024 * 1024;
const PAGES = ["https://night-roll-app.github.io", "capacitor://localhost"];
const CALLBACK = "/oauth/callback";
const STATUS = { signed_out: 401, busy: 409, needs_credit: 402, insufficient_credits: 402, not_found: 404, too_late: 409, bad_request: 400, too_big: 413 };

// Another web page open in the browser must not spend his credits: every request needs one of our pages as its Origin
// and a header a plain form or image can't send (so the browser asks first, and is told no).
export function originAllowed(origin, more = []) {
  if (!origin) return false;
  if (PAGES.includes(origin) || more.includes(origin)) return true;
  return /^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(origin);
}
async function readBody(req, max) {
  const chunks = [];
  let n = 0;
  const whole = async function* () { try { yield* req; } catch { throw new SunoError("bad_request", "The song did not arrive whole. Nothing was sent to Suno."); } };
  for await (const c of whole()) { n += c.length; if (n > max) throw new SunoError("too_big", "That song is too big to send (over " + Math.round(max / 1048576) + " MB)."); chunks.push(c); }
  return Buffer.concat(chunks);
}
const page = (title, line) => "<!doctype html><meta charset=utf-8><meta name=viewport content='width=device-width'><title>" + title +
  "</title><body style='font:18px system-ui;margin:4em auto;max-width:30em;padding:0 1em'><h1>" + title + "</h1><p>" + line + "</p>";
const esc = s => String(s).replace(/[&<>"']/g, c => "&#" + c.charCodeAt(0) + ";");

export function createHelper({ client, remixes, port = PORT, origins = [], maxBytes = MAX_BYTES, onSignedIn, open = openInBrowser }) {
  const asked = new Set(); // ids asked about before they came: the app was told "not here", so such a song is refused when it comes late
  let account = null; // {at, credits}: Suno is asked at most every 20 s
  const redirectUri = () => "http://localhost:" + (server.address() ? server.address().port : port) + CALLBACK;
  const credits = async () => {
    const busy = remixes.busy();
    if (!account || account.busy !== busy || Date.now() - account.at > 20000) { // a remix that began or ended changed what is left
      let n = null;
      try { n = creditsLeft(await client.call("account-usage")); } catch (err) { if (err.code === "signed_out" || err.code === "unreachable") throw err; }
      account = { at: Date.now(), busy, credits: n };
    }
    return account.credits;
  };
  const view = j => ({ id: j.id, at: j.at, title: j.title, song: j.song, style: j.style, state: j.state, step: j.step, note: j.note, error: j.error, versions: j.versions });
  async function route(req, url) {
    const at = req.method + " " + url.pathname;
    if (at === "GET /v1/status") {
      if (!client.connected) return { connected: false };
      try { return { connected: true, credits: await credits() }; }
      catch (err) { if (err.code === "signed_out") return { connected: false }; return { connected: true, credits: null, trouble: err.message }; }
    }
    if (at === "POST /v1/connect") { // open=1: asked from another device, so the page opens here, in this computer's own browser
      const address = await client.signInUrl(redirectUri());
      if (url.searchParams.get("open") !== "1") return { url: address };
      open(address);
      return { opened: true };
    }
    if (at === "GET /v1/remixes") return { remixes: remixes.list().map(view) };
    if (at === "POST /v1/remixes") {
      const q = k => (url.searchParams.get(k) || "").trim();
      const style = q("style"), influence = Number(q("influence") || "0.6"), id = q("id");
      if (id && !JOB_ID.test(id)) throw new SunoError("bad_request", "That isn't a remix's id.");
      const known = () => { // the same send again gets the remix it started, never a second one
        if (!id) return null;
        if (remixes.get(id)) return view(remixes.get(id));
        if (asked.has(id) || remixes.wasRemoved(id)) throw new SunoError("too_late", "That song came too late or was removed. Nothing was sent to Suno.");
        return null;
      };
      const had = known();
      if (had) return had;
      if (!client.connected) throw new SunoError("signed_out", "Suno is not connected yet.");
      if (!style || style.length > 1000) throw new SunoError("bad_request", "Say the style in up to 1000 letters.");
      if (!(influence >= 0 && influence <= 1)) throw new SunoError("bad_request", "How close it stays is a number from 0 to 1.");
      if (remixes.busy()) throw new SunoError("busy", "A remix is already on its way. Wait for it to finish.");
      const bytes = await readBody(req, maxBytes);
      if (bytes.length < 1000 || bytes.toString("latin1", 0, 4) !== "RIFF") throw new SunoError("bad_request", "That isn't a WAV file.");
      const size = req.headers["content-length"];
      if ((size !== undefined && Number(size) !== bytes.length) || bytes.readUInt32LE(4) + 8 > bytes.length) throw new SunoError("bad_request", "The song did not arrive whole. Nothing was sent to Suno.");
      const twin = known(); // it came twice at once, or was given up while it was on its way
      if (twin) return twin;
      account = null;
      return view(remixes.start({ id, title: (q("title") || "Untitled").slice(0, 200), song: q("song").slice(0, 500), style, influence, bytes }));
    }
    const m = /^\/v1\/remixes\/([^/]+)(?:\/versions\/([^/]+)\/audio)?$/.exec(url.pathname);
    const job = m && JOB_ID.test(m[1]) && remixes.get(m[1]);
    if (!job) {
      if (m && !m[2] && req.method === "GET" && JOB_ID.test(m[1])) { if (asked.size > 1000) asked.clear(); asked.add(m[1]); }
      throw new SunoError("not_found", "No such remix.");
    }
    if (m[2] && req.method === "POST") return { file: await remixes.audio(job, m[2], { confirm: url.searchParams.get("confirm") === "1" }) };
    if (!m[2] && req.method === "GET") return view(job);
    if (!m[2] && req.method === "DELETE") return { stopped: remixes.cancel(job.id) || remixes.remove(job.id) };
    throw new SunoError("not_found", "No such remix.");
  }
  const server = http.createServer(async (req, res) => {
    const url = new URL(req.url, "http://localhost"), origin = req.headers.origin;
    server.lastCall = Date.now();
    const send = (status, body, headers = {}) => { res.writeHead(status, { "cache-control": "no-store", "x-content-type-options": "nosniff", ...headers }); res.end(body); };
    if (req.method === "GET" && url.pathname === CALLBACK) { // Suno's page comes back here in the browser: no Origin; the state value is the proof
      try {
        await client.finishSignIn({ code: url.searchParams.get("code"), state: url.searchParams.get("state"), error: url.searchParams.get("error") });
        account = null;
        send(200, page("Suno is connected", "You can close this page and go back to Night Roll."), { "content-type": "text/html; charset=utf-8" });
        if (onSignedIn) onSignedIn();
      } catch (err) { send(400, page("Suno isn't connected", esc(err.message)), { "content-type": "text/html; charset=utf-8" }); }
      return;
    }
    const cors = { vary: "origin" };
    const ok = originAllowed(origin, origins);
    if (ok) {
      cors["access-control-allow-origin"] = origin;
      if (req.method === "OPTIONS") Object.assign(cors, { "access-control-allow-methods": "GET, POST, DELETE", "access-control-allow-headers": "content-type, x-nr-suno",
        "access-control-max-age": "600", ...(req.headers["access-control-request-private-network"] ? { "access-control-allow-private-network": "true" } : {}) });
    }
    const json = (status, o) => send(status, JSON.stringify(o), { ...cors, "content-type": "application/json" });
    if (!ok) { json(403, { error: "forbidden", message: "This page may not use the Suno helper." }); return; }
    if (req.method === "OPTIONS") { send(204, "", cors); return; }
    if (req.headers["x-nr-suno"] !== "1") { json(403, { error: "forbidden", message: "This page may not use the Suno helper." }); return; }
    try {
      const out = await route(req, url);
      if (out.file) send(200, out.file.bytes, { ...cors, "content-type": out.file.type });
      else json(200, out);
    } catch (err) {
      if (!(err instanceof SunoError)) console.error("suno helper: " + (err && err.stack || err));
      json(STATUS[err.code] || 502, { error: err.code || "helper", message: err instanceof SunoError ? err.message : "The Suno helper had a problem. Its window says more." });
    }
  });
  server.redirectUri = redirectUri;
  return server;
}

export function openInBrowser(url) {
  const [cmd, args] = process.platform === "darwin" ? ["open", [url]] : process.platform === "win32" ? ["rundll32", ["url.dll,FileProtocolHandler", url]] : ["xdg-open", [url]];
  try { spawn(cmd, args, { stdio: "ignore", detached: true }).on("error", () => {}).unref(); } catch { /* the address is printed too */ }
}

export const stateDir = () => process.env.NR_SUNO_DIR || path.join(os.homedir(), ".night-roll-suno");
// The helper on its port, with the remixes it left behind picked up again. The port is the lock: a second one fails here,
// before it touches the sign-in or a remix.
export async function startHelper({ port = PORT, dir = stateDir(), mcpUrl = SUNO_MCP_URL, resume = true, pollMs, idleMs = 0, ...more } = {}) {
  const client = new SunoClient({ authFile: path.join(dir, "auth.json"), mcpUrl }), remixes = new Remixes({ client, dir, pollMs });
  const server = createHelper({ client, remixes, port, ...more });
  await new Promise((res, rej) => { server.once("error", rej); server.listen(port, "127.0.0.1", res); });
  if (resume) remixes.resume();
  const close = () => { clearInterval(idle); server.close(); server.closeAllConnections(); };
  // started by the bridge: it ends itself when nobody has asked for a while and no remix is on its way
  const idle = idleMs ? setInterval(() => { if (!remixes.busy() && !remixes.fetching.size && Date.now() - (server.lastCall || started) > idleMs) close(); }, Math.min(idleMs, 30000)) : 0;
  const started = Date.now();
  return { server, client, remixes, close };
}
if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) startHelper({ idleMs: 30 * 60000 }).catch(() => process.exit(1)); // the port is taken: another helper is there
