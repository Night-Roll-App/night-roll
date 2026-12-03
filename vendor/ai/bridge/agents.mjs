// bridge/agents.mjs — the Agents list (Josh #1503): what the main Claude session's subagents are doing, for the apps'
// Agents panel. The main session reports each agent itself through the CLI (--agent-start / --agent-msg /
// --agent-status / --agent-done → POST /v1/agents, this Mac only); the apps read GET /v1/agents[?since=rev].
// No hooks: an agent nobody reported is simply not listed.
//
// agents.json: {last, agents: [{id, label, model, app?, state, startedAt, endedAt?, brief, status?, report?, messages, rev}]}.
// Every change stamps the agent with rev = ++last, so ?since=N answers only what changed after N. Bounded: the newest
// 50 agents (running ones first), brief and report 8 KB each, 30 messages per agent (the newest), 4000 characters each.
import fs from "node:fs";
import path from "node:path";

export const AGENTS_MAX = 50;
export const AGENT_MSGS_MAX = 30;
export const AGENT_TEXT_MAX = 8 * 1024;   // brief, report: bytes (UTF-8)
export const AGENT_MSG_MAX = 4000;        // one message: characters
export const AGENT_STATES = ["running", "done", "failed", "stopped"];
export const AGENT_EVENTS = ["start", "msg", "status", "done", "upsert"];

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

// Running first, then the newest start.
export const agentsOrder = list => [...list].sort((a, b) => (b.state === "running") - (a.state === "running") || (b.startedAt || 0) - (a.startedAt || 0));

class AgentError extends Error { constructor(m) { super(m); this.code = 400; } }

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
  if (event === "done" && body.state === "running") throw new AgentError("done takes state done, failed or stopped");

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
      if (state === "running") delete a.endedAt; else if (!a.endedAt) a.endedAt = now;
    }
  }
  a.rev = ++box.last;
  box.agents = agentsOrder(box.agents).slice(0, AGENTS_MAX);
  return a;
}

// GET /v1/agents[?since=N]: every agent changed after rev N (all of them for 0), running first, then the newest.
export function agentsView(box, since = 0) {
  const n = +since || 0;
  return {last: box.last, agents: agentsOrder(box.agents.filter(a => (a.rev || 0) > n))};
}
