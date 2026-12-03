// bridge/agents.mjs — the Agents list (Josh #1503): what the main Claude session's subagents are doing, for the apps'
// Agents panel. The main session reports each agent itself through the CLI (--agent-start / --agent-msg /
// --agent-status / --agent-done → POST /v1/agents, this Mac only); the apps read GET /v1/agents[?since=rev].
// No hooks: an agent nobody reported is simply not listed.
//
// agents.json: {last, agents: [{id, label, model, app?, state, startedAt, endedAt?, brief, status?, report?, pending?, pendingAt?, messages, rev}]}.
// Pause/resume (#1586): the panel's button asks (POST /v1/agents/<id>/action, the approver's device only); agentsRequest
// marks `pending` ("pause" | "resume") and the bridge queues an AGENT ACTION row for the main session, which decides and
// sets the state itself (--agent-paused / --agent-resumed); any state the main session sets clears `pending`.
// Every change stamps the agent with rev = ++last, so ?since=N answers only what changed after N. Bounded: the newest
// 50 agents (running ones first), brief and report 8 KB each, 30 messages per agent (the newest), 4000 characters each.
import fs from "node:fs";
import path from "node:path";

export const AGENTS_MAX = 50;
export const AGENT_MSGS_MAX = 30;
export const AGENT_TEXT_MAX = 8 * 1024;   // brief, report: bytes (UTF-8)
export const AGENT_MSG_MAX = 4000;        // one message: characters
export const AGENT_STATES = ["running", "paused", "done", "failed", "stopped"];
export const AGENT_ACTIONS = ["pause", "resume"];
export const AGENT_EVENTS = ["start", "msg", "status", "done", "upsert"];
// A pause/resume request lapses after this long (review 2026-12-03, F3): a lost AGENT ACTION row would otherwise leave the
// button dead forever. A lapsed one is not shown and not confirmable, and the next tap queues a fresh row.
export const AGENT_PENDING_MS = 10 * 60 * 1000;
const pendingLive = (a, now) => !!a.pending && now - (+a.pendingAt || 0) < AGENT_PENDING_MS;

// The longest UTF-8 prefix of s within max bytes, never splitting a character; a cut one ends in "…".
export function clipBytes(s, max) {
  const str = String(s == null ? "" : s);
  if (Buffer.byteLength(str) <= max) return str;
  let out = "", used = 0;
  for (const ch of str) { const n = Buffer.byteLength(ch); if (used + n > max - 3) break; out += ch; used += n; }
  return out + "…";
}
const clip = (s, n) => { const a = [...String(s == null ? "" : s)]; return a.length > n ? a.slice(0, n - 1).join("") + "…" : a.join(""); };
const cleanId = v => String(v == null ? "" : v).trim().replace(/[^\w.:-]/g, "").slice(0, 64);

export function agentsLoad(file) {
  try { const j = JSON.parse(fs.readFileSync(file, "utf8")); if (j && Array.isArray(j.agents)) return {last: +j.last || 0, agents: j.agents}; } catch (err) { /* none yet */ }
  return {last: 0, agents: []};
}
export function agentsSave(file, box) {
  fs.mkdirSync(path.dirname(file), {recursive: true});
  const tmp = file + ".tmp";
  fs.writeFileSync(tmp, JSON.stringify(box, null, 1));
  fs.renameSync(tmp, file);
}

// Running and paused first, then the newest start.
const live = a => a.state === "running" || a.state === "paused";
export const agentsOrder = list => [...list].sort((a, b) => live(b) - live(a) || (b.startedAt || 0) - (a.startedAt || 0));

class AgentError extends Error { constructor(m, code = 400) { super(m); this.code = code; } }

// Applies one POST body to the box (in place) and answers the changed agent. Throws (err.code 400) on a bad body.
//   {id, event:"start", label?, model?, app?, brief?}      a new run (a re-used id starts over: thread and report cleared)
//   {id, event:"msg", from:"main"|"agent", text}           one message of the main↔agent thread
//   {id, event:"status", text}                             the agent's current step
//   {id, event:"done", state?:"done"|"failed"|"stopped", report?}
//   {id, event?:"upsert", label?, model?, app?, brief?, status?, state?, report?}   set whichever fields are given
// msg/status/done for an id never started creates it (label = the id), so a missed --agent-start still shows.
export function agentsApply(box, body, now = Date.now()) {
  if (!body || typeof body !== "object") throw new AgentError("an agent event needs a JSON object");
  const id = cleanId(body.id);
  if (!id) throw new AgentError("an agent event needs an id");
  const event = body.event == null ? "upsert" : String(body.event);
  if (!AGENT_EVENTS.includes(event)) throw new AgentError("event must be one of " + AGENT_EVENTS.join(", "));
  if (body.state != null && !AGENT_STATES.includes(String(body.state))) throw new AgentError("state must be one of " + AGENT_STATES.join(", "));
  if (event === "msg") {
    if (!["main", "agent"].includes(String(body.from))) throw new AgentError("from must be main or agent");
    if (!String(body.text || "").trim()) throw new AgentError("a message needs text");
  }
  if (event === "done" && (body.state === "running" || body.state === "paused")) throw new AgentError("done takes state done, failed or stopped");

  let a = box.agents.find(x => x.id === id);
  if (!a || event === "start") {
    if (a) box.agents.splice(box.agents.indexOf(a), 1);
    a = {id, label: id, model: "", state: "running", startedAt: now, brief: "", messages: []};
    box.agents.push(a);
  }
  const set = (k, v, n) => { if (v != null) a[k] = clip(String(v).trim(), n); };
  if (event === "start" || event === "upsert") {
    set("label", body.label, 80); set("model", body.model, 40);
    if (body.app != null) { const app = cleanId(body.app); if (app) a.app = app; else delete a.app; }
    if (body.brief != null) a.brief = clipBytes(String(body.brief).trim(), AGENT_TEXT_MAX);
  }
  if ((event === "status" || event === "upsert") && (body.text != null || body.status != null)) {
    const s = clip(String(body.status != null ? body.status : body.text).trim(), 500);
    if (s) a.status = s; else delete a.status;
  }
  if (event === "msg") {
    a.messages.push({at: now, from: String(body.from), text: clip(String(body.text).trim(), AGENT_MSG_MAX)});
    a.messages = a.messages.slice(-AGENT_MSGS_MAX);
  }
  if (event === "done" || event === "upsert") {
    if (body.report != null) a.report = clipBytes(String(body.report).trim(), AGENT_TEXT_MAX);
    const state = event === "done" ? String(body.state || "done") : body.state != null ? String(body.state) : null;
    if (state) {
      a.state = state;
      delete a.pending; delete a.pendingAt;   // the main session answered a pause/resume request (or overruled it)
      if (state === "running") delete a.endedAt; else if (!a.endedAt) a.endedAt = now;
    }
  }
  a.rev = ++box.last;
  box.agents = agentsOrder(box.agents).slice(0, AGENTS_MAX);
  return a;
}

// Clears every lapsed request (in place), bumping rev so a ?since= poll sees the button come back and the main
// session's check (pending equal to the AGENT ACTION line's action) fails for a stale line. Answers whether anything changed.
export function agentsLapse(box, now = Date.now()) {
  let changed = false;
  for (const a of box.agents) if (a.pending && !pendingLive(a, now)) { delete a.pending; delete a.pendingAt; a.rev = ++box.last; changed = true; }
  return changed;
}

// A pause/resume request from the panel (the route has already checked who asked). Throws 400 (not pause/resume), 404
// (no such agent) or 409 (pause needs a running agent, resume a paused one). Answers {agent, fresh}: fresh is false when
// the same request is already pending (and not yet lapsed, AGENT_PENDING_MS), so a second tap queues no second row.
export function agentsRequest(box, rawId, action, now = Date.now()) {
  const act = String(action == null ? "" : action);
  if (!AGENT_ACTIONS.includes(act)) throw new AgentError("action must be pause or resume");
  const id = cleanId(rawId);
  const a = id && box.agents.find(x => x.id === id);
  if (!a) throw new AgentError("no such agent", 404);
  if (act === "pause" ? a.state !== "running" : a.state !== "paused") throw new AgentError(`cannot ${act} an agent that is ${a.state}`, 409);
  if (a.pending === act && pendingLive(a, now)) return {agent: a, fresh: false};
  a.pending = act; a.pendingAt = now;
  a.rev = ++box.last;
  return {agent: a, fresh: true};
}

// GET /v1/agents[?since=N]: every agent changed after rev N (all of them for 0), running first, then the newest.
export function agentsView(box, since = 0) {
  const n = +since || 0;
  return {last: box.last, agents: agentsOrder(box.agents.filter(a => (a.rev || 0) > n))};
}
