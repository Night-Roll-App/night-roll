// bridge/board.mjs: the web board's server rules (Josh #1981-#1985; plan docs/plans/2026-12-09-web-board-purescript.md,
// with its review R1-R6). Pure helpers only: server.mjs calls them, so the rules can be read and tested in one place.
//
// The board is a PureScript page served by the bridge at /board/ (built files in bridge/board/). Under the browser lock
// (--web none) a page may not call the bridge at all; the board gets through with a KEY: random bytes made at every
// bridge start (in memory only, never logged, never in a URL, a cookie, JSON or JavaScript), written into the HTML
// document the bridge serves to a browser on this Mac, and sent back by the page in the x-board-key header. The key only
// lifts the lock's page half; a --token, when set, is still required (review R1).
import crypto from "node:crypto";

export const makeBoardKey = () => crypto.randomBytes(32).toString("base64url");

// Constant-time compare; timingSafeEqual throws on unequal lengths, so the length is checked first (review R4e).
export function keyEquals(given, key) {
  if (typeof given !== "string" || typeof key !== "string" || !key) return false;
  const a = Buffer.from(given), b = Buffer.from(key);
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}

// The served files: a fixed list, never a directory walk. path -> [file name, content type].
export const BOARD_FILES = {
  "/board/": ["index.html", "text/html; charset=utf-8"],
  "/board/index.html": ["index.html", "text/html; charset=utf-8"],
  "/board/board.js": ["board.js", "text/javascript; charset=utf-8"],
  "/board/board.css": ["board.css", "text/css; charset=utf-8"],
};

export const BOARD_CSP = "default-src 'none'; script-src 'self'; style-src 'self'; connect-src 'self'; img-src 'self' data:; base-uri 'none'; form-action 'none'; frame-ancestors 'none'";
const FILE_HEADERS = {"cache-control": "no-store", "x-content-type-options": "nosniff", "cross-origin-resource-policy": "same-origin", "referrer-policy": "no-referrer"};
// Every board file; the document also gets the CSP, COOP and x-frame-options (review S3).
export function boardFileHeaders(contentType, isDocument) {
  return {"content-type": contentType, ...FILE_HEADERS, ...(isDocument ? {"content-security-policy": BOARD_CSP, "cross-origin-opener-policy": "same-origin", "x-frame-options": "DENY"} : {})};
}

// Rule 2: a board file is served only to the browser's own load of it: Origin absent or exactly this bridge's own
// http://<Host> (a module script tag sends its page's Origin even on the same origin), Sec-Fetch-Site absent / none /
// same-origin (a typed address, a bookmark, a reload, the page's own script and style tags), and never into a frame.
// [status, message] or null.
export function staticError(h) {
  if (h.origin != null && h.origin !== "http://" + String(h.host || "")) return [403, "the board is not served to another page"];
  const site = h["sec-fetch-site"];
  if (site != null && site !== "none" && site !== "same-origin") return [403, "the board is not served to another site or port: open it by its address"];
  if (["iframe", "frame", "embed", "object"].includes(String(h["sec-fetch-dest"] || ""))) return [403, "the board is never shown inside another page"];
  return null;
}
// Review S4: a link to the board clicked on another page is a cross-site navigation. That one case gets a small keyless
// page (no key, same headers) with a same-origin link, so a click from it loads the board.
export const isForeignNavigation = h => h.origin == null && ["cross-site", "same-site"].includes(String(h["sec-fetch-site"] || "")) && String(h["sec-fetch-mode"] || "") === "navigate" && ["", "document"].includes(String(h["sec-fetch-dest"] || ""));
export const OPEN_PAGE = "<!doctype html><meta charset=\"utf-8\"><title>Board</title><link rel=\"icon\" href=\"data:,\"><p>This link came from another page. <a href=\"/board/\">Open the board</a></p>\n";
// Review S2: the key goes only into a document load (not a fetch of the HTML by a script, which a same-origin page could
// do anyway, but this keeps the key out of everything that is not the page itself).
export const isDocumentLoad = h => ["", "document"].includes(String(h["sec-fetch-dest"] || "")) && ["", "navigate"].includes(String(h["sec-fetch-mode"] || ""));
// The Host header's name, without the port (an IPv6 literal keeps its brackets), lower case.
export const hostName = host => { const h = String(host || "").trim().toLowerCase(); return h.startsWith("[") ? h.slice(0, h.indexOf("]") + 1) : h.replace(/:\d+$/, ""); };
// The key is filled in, and a keyed request accepted, only when the page was loaded by an IP literal: "localhost" can
// resolve to ::1, where another account on this Mac could bind the same port and be handed the board's origin (code
// review should-fix 1). A document load by localhost is sent to 127.0.0.1 instead (boardLocalRedirect).
export const isIpHost = host => { const n = hostName(host); return /^\d{1,3}(\.\d{1,3}){3}$/.test(n) || /^\[[0-9a-f:.]+\]$/.test(n); };
// The address a document load of http://localhost:<port>/board/... goes to (302), or null.
export function boardLocalRedirect(h, pathname, listenHost) {
  if (hostName(h.host) !== "localhost" || !isDocumentLoad(h)) return null;
  const port = (/:(\d+)$/.exec(String(h.host || "").trim()) || [])[1];
  return "http://" + (listenHost === "::1" ? "[::1]" : "127.0.0.1") + (port ? ":" + port : "") + pathname;
}
// Rule 3: the key, filled into the page's meta tag. The key is base64url, so it never needs escaping.
export const fillKey = (html, key) => html.replace('<meta name="board-key" content="">', `<meta name="board-key" content="${key}">`);

// The board list (review R4a): method + exact pathname, string equality against a fixed table. Never a prefix, never a
// pattern. Batch 1: the panels' reads, the thread, and the one write (a chat message, narrowed by boardMessage).
export const BOARD_ROUTES = new Set([
  "GET /v1/agents", "GET /v1/todos", "GET /v1/todos/graph", "GET /v1/changes", "GET /v1/status", "GET /v1/board/thread",
  "POST /v1/terminal",
]);
export const boardRouteOk = (method, pathname) => BOARD_ROUTES.has(String(method) + " " + String(pathname));

// Rule 4, the header half of a keyed request (the caller adds fromThisMac, the Host rule and the token).
// Sec-Fetch-Site exactly same-origin (another port on 127.0.0.1 is same-site: refused); Origin absent or exactly this
// bridge's own http://<Host>.
export function keyedHeaderError(h) {
  if (String(h["sec-fetch-site"] || "") !== "same-origin") return "the board's requests come only from its own page (Sec-Fetch-Site same-origin)";
  if (h.origin != null && h.origin !== "http://" + String(h.host || "")) return "the board's requests come only from its own page (Origin)";
  return null;
}

// The board's app id for messages and the conversation (profile.boardApp; default chat = NR Chat's thread). Refused
// (board off, a banner line) when it is all, the Front Desk or not a plain app id (review R4c).
export function boardAppOf(raw) {
  if (raw == null || raw === "") return {app: "chat"};
  const s = String(raw);
  if (!/^[a-z0-9][a-z0-9_.-]{0,39}$/i.test(s) || s === "all" || s === "front-desk") return {error: "profile.boardApp " + JSON.stringify(s.slice(0, 40)) + " is not a plain app id (never all or front-desk)"};
  return {app: s};
}

export const BOARD_BODY_MAX = 64 * 1024, BOARD_TEXT_MAX = 20000, BOARD_SENDS_PER_MIN = 30;
// The send: only text and replyTo are read from the body; everything else (app, fwd, src, label, shot, oneoff, device)
// is dropped. [status, message] on a refusal, else {text, replyTo}.
export function boardMessage(contentType, raw) {
  if (!/^application\/json\s*(;|$)/i.test(String(contentType || "").trim())) return {error: [415, "the board sends application/json"]};
  let b; try { b = JSON.parse(raw); } catch { return {error: [400, "bad JSON"]}; }
  if (!b || typeof b !== "object" || Array.isArray(b)) return {error: [400, "bad JSON"]};
  const text = typeof b.text === "string" ? b.text.trim() : "";
  if (!text) return {error: [400, "a message needs text"]};
  if (text.length > BOARD_TEXT_MAX) return {error: [400, `a message is at most ${BOARD_TEXT_MAX} characters (this one is ${text.length})`]};
  return {text, replyTo: b.replyTo};
}
// At most n sends a minute; a refused send is not counted.
export function rateGate(n = BOARD_SENDS_PER_MIN, windowMs = 60000) {
  const at = [];
  return (now = Date.now()) => { while (at.length && now - at[0] >= windowMs) at.shift(); if (at.length >= n) return false; at.push(now); return true; };
}

// GET /v1/board/thread (review R2): the conversation for one app, his rows (the ones the app's own ticks list: acked,
// not a hand-off) and the notes, by time then kind then id. Without `before`: the newest window, whole, with a rev (a
// hash of the window) so a poll with ?since=<rev> answers {unchanged} and any tick, reaction or new row changes it.
// With `before` (a time in ms): the page of rows older than it. Reads only: no poll stamp, no delivery or read mark.
export function boardThread(terminalBox, inboxBox, app, opts) {
  const o = opts || {}, limit = Math.max(1, Math.min(200, Math.floor(+o.limit) || 200)), before = +o.before || 0;
  const appOf = v => String(v == null || v === "" ? "night-roll" : v).replace(/[^\w.-]/g, "_").slice(0, 40) || "night-roll";
  const msgs = ((terminalBox && terminalBox.msgs) || []).filter(m => m && appOf(m.app) === app && m.acked && !m.fwd).map(m => ({
    kind: "msg", id: m.id, t: m.t, text: String(m.text || ""), ...(m.replyTo ? {replyTo: m.replyTo} : {}), ...(m.device ? {device: m.device} : {}),
    receivedAt: m.receivedAt || null, deliveredAt: m.deliveredAt || null, readAt: m.readAt || null, ...(m.reaction ? {reaction: m.reaction} : {}),
  }));
  const notes = ((inboxBox && inboxBox.notes) || []).filter(n => n && appOf(n.app) === app).map(n => ({
    kind: "note", id: n.id, t: n.t, from: String(n.from || "terminal"), text: String(n.text || ""), ...(n.routine ? {routine: true} : {}), ...(n.auto ? {auto: true} : {}),
    ...(n.reaction ? {reaction: n.reaction} : {}), ...(Array.isArray(n.images) && n.images.length ? {images: n.images} : {}), ...(n.replyTo ? {replyTo: n.replyTo} : {}),
  }));
  let rows = [...msgs, ...notes].sort((a, b) => a.t - b.t || (a.kind < b.kind ? -1 : a.kind > b.kind ? 1 : a.id - b.id));
  if (before) rows = rows.filter(r => r.t < before);
  const more = rows.length > limit;
  rows = rows.slice(-limit);
  const rev = crypto.createHash("sha256").update(JSON.stringify(rows)).digest("base64url").slice(0, 22);
  return {rev, rows, more};
}

// GET /v1/inbox ticks (web board review R3, code review should-fix 3): a row's words go only to a client that did not
// send it (its x-nr-device differs; a row with no device, or a caller with none, keeps them as before), and at most
// TICK_TEXT_MAX characters with textCut: true, so a 30-row poll every few seconds stays small.
export const TICK_TEXT_MAX = 4000;
export const deviceIdOf = v => String(v == null ? "" : v).replace(/[^\w.-]/g, "").slice(0, 64);
export function tickText(m, callerDevice) {
  const me = deviceIdOf(callerDevice);
  if (me && m.device && m.device === me) return {};
  const t = String(m.text == null ? "" : m.text);
  return t.length > TICK_TEXT_MAX ? {text: t.slice(0, TICK_TEXT_MAX), textCut: true} : {text: t};
}
