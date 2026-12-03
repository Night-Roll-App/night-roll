// web/agents.js — the Agents panel for a browser (#1503, #1644): the web twin of swift/Sources/BridgeChat/AgentsStore.swift
// and AgentsPanel.swift. Two tabs: Running (running, waiting, paused; the newest start first) and Finished (done, failed,
// stopped; the newest finish first, with its date and time). A row moves to Finished by itself when it finishes, and a
// finished row stays for good: the poll brings the newest the bridge keeps in agents.json, and "Show older" pages back
// through the rest (GET /v1/agents?finished=1&before=ms). The tab is kept in storage (host.keys.agentsTab), so a reload
// reopens what was open. A row's tap opens its brief, thread and report.
//
// The box lives on host.state.agents: {agents, last, finishedTotal, olderMore, expanded, loadingOlder}. Element test ids
// (data-testid) are the Swift panel's accessibility ids (AgentsID), so one name finds the same control on both.
import { aiBridgeGet } from "./bridge-client.js";
import { aiStorage } from "./backends.js";

export const AI_AGENT_FINISHED = ["done", "failed", "stopped"];
export const AI_AGENTS_OLDER_PAGE = 50;
export const AI_AGENTS_IDS = {
  tabRunning: "ai.agents.tab.running", tabFinished: "ai.agents.tab.finished", older: "ai.agents.older", empty: "ai.agents.empty",
  row: id => "ai.agents.row." + id, report: id => "ai.agents.report." + id, finishedAt: id => "ai.agents.finishedAt." + id,
};

export const aiAgentFinished = a => AI_AGENT_FINISHED.includes(a && a.state);
// The Finished tab's order key: finishedAt, else the end (an older bridge), else the start.
export const aiAgentFinishTime = a => +a.finishedAt || +a.endedAt || +a.startedAt || 0;
// Live first (the newest start), then finished (the newest finish) — bridge/agents.mjs agentsOrder.
export function aiAgentsOrder(list) {
  return [...list].sort((a, b) => {
    const fa = aiAgentFinished(a), fb = aiAgentFinished(b);
    if (fa !== fb) return fa ? 1 : -1;
    if (fa) return aiAgentFinishTime(b) - aiAgentFinishTime(a) || String(a.id).localeCompare(String(b.id));
    return (+b.startedAt || 0) - (+a.startedAt || 0);
  });
}

export function aiAgentsBox(host) {
  const st = host.state;
  if (!st.agents) st.agents = {agents: [], last: 0, finishedTotal: null, olderMore: null, expanded: new Set(), loadingOlder: false};
  return st.agents;
}
// Folds a GET /v1/agents page in: changed rows replace their old copies; nothing is capped. A bridge whose file started
// over (last went back) gives the whole list. keepNewer (an older Finished page): never overwrites a fresher row.
export function aiAgentsMerge(box, page, keepNewer = false) {
  if (!page || !Array.isArray(page.agents)) return box;
  if (!keepNewer && +page.last < box.last) { box.agents = []; box.last = 0; box.olderMore = null; }
  const byId = new Map(box.agents.map(a => [a.id, a]));
  for (const a of page.agents) {
    const old = byId.get(a.id);
    if (keepNewer && old && ((+old.rev || 0) > (+a.rev || 0) || !aiAgentFinished(old))) continue;
    byId.set(a.id, a);
  }
  box.agents = aiAgentsOrder([...byId.values()]);
  if (page.finished != null) box.finishedTotal = +page.finished || 0;
  if (!keepNewer) box.last = Math.max(box.last, +page.last || 0);
  return box;
}
export const aiAgentsLive = box => box.agents.filter(a => !aiAgentFinished(a));
export const aiAgentsDone = box => box.agents.filter(aiAgentFinished);
export const aiAgentsFinishedCount = box => Math.max(box.finishedTotal || 0, aiAgentsDone(box).length);
export const aiAgentsHasOlder = box => box.olderMore != null ? box.olderMore : aiAgentsFinishedCount(box) > aiAgentsDone(box).length;

const tabKey = host => (host.keys && host.keys.agentsTab) || "ai-agents-tab";
export function aiAgentsTabGet(host) { try { return aiStorage(host).getItem(tabKey(host)) === "finished" ? "finished" : "running"; } catch (err) { return "running"; } }
export function aiAgentsTabSet(host, tab) { try { aiStorage(host).setItem(tabKey(host), tab === "finished" ? "finished" : "running"); } catch (err) { /* private mode */ } }

// "Today 14:05", "Yesterday 09:30", "Dec 1, 22:10", "Dec 1 2025, 22:10" (another year). Local time, 24-hour like aiClock.
const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
export function aiAgentFinishedText(ms, now = new Date()) {
  const d = new Date(ms), hm = String(d.getHours()).padStart(2, "0") + ":" + String(d.getMinutes()).padStart(2, "0");
  if (d.toDateString() === now.toDateString()) return "Today " + hm;
  const y = new Date(now); y.setDate(y.getDate() - 1);
  if (d.toDateString() === y.toDateString()) return "Yesterday " + hm;
  return MONTHS[d.getMonth()] + " " + d.getDate() + (d.getFullYear() === now.getFullYear() ? "" : " " + d.getFullYear()) + ", " + hm;
}
// "42s", "4m 05s", "1h 02m" (AgentRun.elapsedText).
export function aiAgentElapsed(a, now = Date.now()) {
  const end = +a.endedAt || (a.state === "running" ? now : +a.startedAt || 0);
  const t = Math.max(0, Math.floor((end - (+a.startedAt || 0)) / 1000));
  if (t < 60) return t + "s";
  if (t < 3600) return Math.floor(t / 60) + "m " + String(t % 60).padStart(2, "0") + "s";
  return Math.floor(t / 3600) + "h " + String(Math.floor((t % 3600) / 60)).padStart(2, "0") + "m";
}

// One poll: ?since= the last rev; a bridge that went back in time is read whole. Answers {ok, status}; throws when unreachable.
export async function aiAgentsPoll(host) {
  const box = aiAgentsBox(host);
  let r = await aiBridgeGet(host, "/v1/agents?since=" + box.last, {cache: "no-store"});
  if (!r.ok) return {ok: false, status: r.status};
  let page = await r.json();
  if (+page.last < box.last) { r = await aiBridgeGet(host, "/v1/agents?since=0", {cache: "no-store"}); if (!r.ok) return {ok: false, status: r.status}; page = await r.json(); }
  aiAgentsMerge(box, page);
  return {ok: true, status: r.status};
}
// "Show older": the next Finished page before the oldest finished row loaded here.
export async function aiAgentsLoadOlder(host, limit = AI_AGENTS_OLDER_PAGE) {
  const box = aiAgentsBox(host);
  if (box.loadingOlder) return;
  box.loadingOlder = true;
  try {
    const done = aiAgentsDone(box), before = done.length ? aiAgentFinishTime(done[done.length - 1]) : 0;
    const r = await aiBridgeGet(host, "/v1/agents?finished=1&before=" + Math.floor(before) + "&limit=" + limit, {cache: "no-store"});
    if (!r.ok) { box.olderMore = null; return; }
    const page = await r.json();
    aiAgentsMerge(box, page, true);
    box.olderMore = !!page.more;
  } catch (err) { box.olderMore = null; } finally { box.loadingOlder = false; }
}

export const AI_AGENTS_CSS = `
.ai-agents{display:flex;flex-direction:column;height:100%;font:14px/1.35 -apple-system,system-ui,sans-serif;color:var(--ai-text,#1c1c1e);background:var(--ai-bg,#fff)}
.ai-agents-tabs{display:flex;gap:6px;padding:6px 10px;border-bottom:1px solid var(--ai-line,#d8d8dc)}
.ai-agents-tab{font:inherit;font-size:13px;min-height:32px;padding:0 12px;border-radius:16px;border:1px solid var(--ai-line,#d8d8dc);background:none;color:var(--ai-dim,#6e6e73);cursor:pointer}
.ai-agents-tab.active{border-color:transparent;background:var(--ai-button,#e9e9ec);color:var(--ai-text,#1c1c1e);font-weight:600}
.ai-agents-list{flex:1;overflow-y:auto}
.ai-agent{padding:10px 14px;border-bottom:1px solid var(--ai-line,#d8d8dc)}
.ai-agent-head{display:flex;align-items:baseline;gap:7px;cursor:pointer}
.ai-agent-dot{width:9px;height:9px;border-radius:50%;flex:none;background:#aeaeb2}
.ai-agent-dot.running{background:#34c759}.ai-agent-dot.paused{background:#ffcc00}.ai-agent-dot.failed{background:#ff3b30}.ai-agent-dot.stopped{background:#ff9500}
.ai-agent-label{font-weight:600;font-size:15px;flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.ai-agent.open .ai-agent-label{white-space:normal}
.ai-agent-time{font-size:12px;color:var(--ai-dim,#6e6e73);font-variant-numeric:tabular-nums}
.ai-agent-sub{padding-left:16px;font-size:13px;color:var(--ai-dim,#6e6e73)}
.ai-agent-model{display:inline-block;font-size:12px;font-weight:500;padding:0 6px;border-radius:9px;background:var(--ai-button,#e9e9ec);color:var(--ai-text,#1c1c1e);margin-right:6px}
.ai-agent-body{padding:8px 0 0 16px;font-size:13px;white-space:pre-wrap}
.ai-agent-h{font-size:11px;font-weight:600;letter-spacing:1px;color:var(--ai-dim,#6e6e73);margin-top:8px}
.ai-agents-older{display:block;width:100%;min-height:44px;font:inherit;font-size:13px;font-weight:600;color:var(--ai-accent,#007aff);background:none;border:0;cursor:pointer}
.ai-agents-empty{padding:14px;font-size:13px;color:var(--ai-dim,#6e6e73)}
`;

function mk(tag, cls, text, testid) {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (text != null) e.textContent = text;
  if (testid) e.setAttribute("data-testid", testid);
  return e;
}
// Draws the panel into `el` (its children are replaced). Tapping a tab, a row or "Show older" redraws by itself.
export function aiAgentsRender(host, el, now = Date.now()) {
  const box = aiAgentsBox(host), tab = aiAgentsTabGet(host), redraw = () => aiAgentsRender(host, el);
  el.innerHTML = "";
  const root = el.appendChild(mk("div", "ai-agents"));
  const tabs = root.appendChild(mk("div", "ai-agents-tabs"));
  tabs.setAttribute("role", "tablist");
  const live = aiAgentsLive(box), done = aiAgentsDone(box);
  for (const [t, title, id] of [["running", live.length ? "Running (" + live.length + ")" : "Running", AI_AGENTS_IDS.tabRunning], ["finished", "Finished (" + aiAgentsFinishedCount(box) + ")", AI_AGENTS_IDS.tabFinished]]) {
    const b = tabs.appendChild(mk("button", "ai-agents-tab" + (tab === t ? " active" : ""), title, id));
    b.setAttribute("role", "tab"); b.setAttribute("aria-selected", tab === t ? "true" : "false");
    b.addEventListener("click", () => { aiAgentsTabSet(host, t); redraw(); });
  }
  const list = root.appendChild(mk("div", "ai-agents-list"));
  const shown = tab === "finished" ? done : live;
  if (!shown.length) list.appendChild(mk("div", "ai-agents-empty", tab === "finished" ? "No finished agents yet. An agent moves here when it finishes." : done.length ? "Nothing running. Finished agents are under Finished." : "No agents yet. When Claude on the Mac starts a subagent, it shows here.", AI_AGENTS_IDS.empty));
  for (const a of shown) {
    const open = box.expanded.has(a.id);
    const row = list.appendChild(mk("div", "ai-agent" + (open ? " open" : "")));
    const head = row.appendChild(mk("div", "ai-agent-head", null, AI_AGENTS_IDS.row(a.id)));
    head.setAttribute("role", "button"); head.setAttribute("aria-expanded", open ? "true" : "false");
    head.appendChild(mk("span", "ai-agent-dot " + a.state));
    head.appendChild(mk("span", "ai-agent-label", a.label || a.id));
    head.appendChild(mk("span", "ai-agent-time", aiAgentElapsed(a, now)));
    head.addEventListener("click", () => { if (box.expanded.has(a.id)) box.expanded.delete(a.id); else box.expanded.add(a.id); redraw(); });
    const sub = row.appendChild(mk("div", "ai-agent-sub"));
    if (a.model) sub.appendChild(mk("span", "ai-agent-model", a.model));
    if (a.state !== "running") sub.appendChild(mk("span", null, a.state));
    if (a.status) row.appendChild(mk("div", "ai-agent-sub", a.status));
    if (aiAgentFinished(a)) row.appendChild(mk("div", "ai-agent-sub", "Finished " + aiAgentFinishedText(aiAgentFinishTime(a), new Date(now)), AI_AGENTS_IDS.finishedAt(a.id)));
    if (open) {
      const body = row.appendChild(mk("div", "ai-agent-body"));
      if (a.brief) { body.appendChild(mk("div", "ai-agent-h", "BRIEF")); body.appendChild(mk("div", null, a.brief)); }
      if (Array.isArray(a.messages) && a.messages.length) {
        body.appendChild(mk("div", "ai-agent-h", "MESSAGES"));
        for (const m of a.messages) body.appendChild(mk("div", null, (m.from === "main" ? "Main → agent: " : "Agent → main: ") + m.text));
      }
      if (a.report) { body.appendChild(mk("div", "ai-agent-h", "REPORT")); body.appendChild(mk("div", null, a.report, AI_AGENTS_IDS.report(a.id))); }
    }
  }
  if (tab === "finished" && aiAgentsHasOlder(box)) {
    const b = list.appendChild(mk("button", "ai-agents-older", box.loadingOlder ? "Loading…" : "Show older", AI_AGENTS_IDS.older));
    b.addEventListener("click", async () => { const p = aiAgentsLoadOlder(host); redraw(); await p; redraw(); });
  }
  return root;
}
