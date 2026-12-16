// web/agents.js — the Agents panel for a browser (#1503, #1644, #1702): the web twin of
// swift/Sources/BridgeChat/AgentsStore.swift and AgentsPanel.swift. Two tabs. Now: the rows that are not finished, in up
// to three headed groups (empty ones hidden): Needs a look, Working, Not started. Finished: the rest, rows whose work is
// not on his device yet first, then the newest finish. What a row shows (its group, icon, colour and sentence) is the
// bridge's `show` field (bridge/agents.mjs agentShow), so both clients say the same words; this file only fills the
// sentence's time tokens, which tick. A row from a bridge without `show` gets aiAgentFallbackShow. A finished row stays
// for good: the poll brings the newest the bridge keeps in agents.json, and "Show older" pages back through the rest
// (GET /v1/agents?finished=1&before=ms). The tab is kept in storage (host.keys.agentsTab; "running" is the Now tab's
// stored name), so a reload reopens what was open. A row's tap opens its brief, thread and report. Pause, Resume and Seen
// are native only (a browser has no decision route).
//
// The box lives on host.state.agents: {agents, last, finishedTotal, olderMore, expanded, loadingOlder}. Element test ids
// (data-testid) are the Swift panel's accessibility ids (AgentsID), so one name finds the same control on both.
import { aiBridgeGet } from "./bridge-client.js";
import { aiStorage } from "./backends.js";
import { aiImageUrl } from "./window.js";

export const AI_AGENT_FINISHED = ["done", "failed", "stopped"];
export const AI_AGENTS_OLDER_PAGE = 50;
export const AI_AGENTS_IDS = {
  tabRunning: "ai.agents.tab.running", tabFinished: "ai.agents.tab.finished", older: "ai.agents.older", empty: "ai.agents.empty",
  row: id => "ai.agents.row." + id, report: id => "ai.agents.report." + id, finishedAt: id => "ai.agents.finishedAt." + id,
  group: g => "ai.agents.group." + g, line: id => "ai.agents.line." + id, progress: id => "ai.agents.progress." + id,
  images: id => "ai.agents.images." + id, image: id => "ai.agents.image." + id,
};
export const AI_AGENT_GROUPS = [["look", "Needs a look"], ["working", "Working"], ["idle", "Not started"]];
// One glyph per kind (never colour alone); the tone class colours it.
export const AI_AGENT_ICONS = {card: "✋", prompt: "⌨\uFE0E", "stopped-early": "⚠", failed: "✕", quiet: "⚠", long: "⚠", working: "●", waiting: "⧖", queued: "◷", paused: "‖", done: "✓", "to-install": "↓", installed: "✔", stopped: "■"};

// The row's state ended (done, failed, stopped), whatever tab it shows under.
export const aiAgentEnded = a => AI_AGENT_FINISHED.includes(a && a.state);
// What a row shows when the bridge sent no `show`: placed by its state (group, kind, tone), but its sentence is "Unknown
// state", never words of this file's own (to-do #195: the bridge always sends one). AgentRun.fallbackShow and the board's
// fallbackShow are the twins (tests/fixtures/parity/agents.json "old bridge" rows).
export function aiAgentFallbackShow(a) {
  const s = String(a && a.state || "unknown"), show = (group, kind, tone) => ({group, kind, tone, line: "Unknown state", step: true});
  if (s === "running") return show("working", "working", "green");
  if (s === "waiting") return show("working", "waiting", "green");
  if (s === "queued") return show("idle", "queued", "grey");
  if (s === "paused") return show("idle", "paused", "grey");
  if (s === "done") return show("finished", "done", "grey");
  if (s === "failed") return show("finished", "failed", "red");
  if (s === "stopped") return show("finished", "stopped", "grey");
  return show("idle", "unknown", "grey");   // unknown, or a state a newer bridge adds
}
export function aiAgentShow(a) {
  const s = a && a.show;
  if (!s || typeof s !== "object" || !["look", "working", "idle", "finished"].includes(s.group) || typeof s.line !== "string") return aiAgentFallbackShow(a);
  return {group: s.group, kind: String(s.kind || ""), tone: ["green", "orange", "red", "grey"].includes(s.tone) ? s.tone : "grey", line: s.line, step: s.step !== false, bar: aiAgentBar(s.bar), rank: aiAgentRankOf(s.rank)};
}
// Working's tier from the bridge (#1836): 0 working now, 1 waiting, 2 grey. The bridge already held a new tier 20 s
// before sending it; a bridge without it (or a bad one) gives 0, so the order is the old one.
const aiAgentRankOf = r => Number.isInteger(r) && r >= 0 && r <= 9 ? r : 0;
export const aiAgentRank = a => aiAgentShow(a).rank || 0;
// A batch job's count (#1786): the bridge sends show.bar {done, total} while a row with progress works. Answers
// {done, total, fraction} or null (no bar, or a bad one).
export function aiAgentBar(b) {
  if (!b || typeof b !== "object") return null;
  const done = +b.done, total = +b.total;
  if (!Number.isFinite(done) || !Number.isFinite(total) || total <= 0 || done < 0) return null;
  return {done: Math.min(done, total), total, fraction: Math.min(done, total) / total};
}
// The pictures a row's strip shows (#1653, AgentRun.rowImages): the bridge keeps them oldest first; the newest 4 first.
export const AI_AGENT_IMAGES_SHOWN = 4;
export const aiAgentImages = a => (Array.isArray(a && a.images) ? a.images : []).filter(im => im && im.id).slice(-AI_AGENT_IMAGES_SHOWN).reverse();
// The Finished tab's rows: the group, not the state (a row that stopped early stays under Now until seen).
export const aiAgentFinished = a => aiAgentShow(a).group === "finished";
// The Finished tab's order key: finishedAt, else the end (an older bridge), else the start.
export const aiAgentFinishTime = a => +a.finishedAt || +a.endedAt || +a.startedAt || 0;
// "under 1m", "42m", "1h 05m", "3d" (AgentRun.spanText) and "just now", "42m ago" (AgentRun.agoText).
export function aiAgentSpan(ms) {
  const m = Math.floor(Math.max(0, ms) / 60000);
  if (m < 1) return "under 1m";
  if (m < 60) return m + "m";
  if (m < 48 * 60) return Math.floor(m / 60) + "h " + String(m % 60).padStart(2, "0") + "m";
  return Math.floor(m / 1440) + "d";
}
export const aiAgentClock = t => { const d = new Date(t); return String(d.getHours()).padStart(2, "0") + ":" + String(d.getMinutes()).padStart(2, "0"); };
export const aiAgentAgo = ms => ms < 60000 ? "just now" : aiAgentSpan(ms) + " ago";
// The row's sentence with its time tokens filled (bridge/agents.mjs has the list). A token whose time the row lacks takes
// its " \u00b7 " part of the sentence with it; in the first part it reads "a while".
export function aiAgentLine(a, now = Date.now()) {
  const vals = {"last-ago": a.lastAt ? aiAgentAgo(now - a.lastAt) : null, last: a.lastAt ? aiAgentSpan(now - a.lastAt) : null, state: a.stateAt ? aiAgentSpan(now - a.stateAt) : null,
    when: aiAgentFinishTime(a) ? aiAgentFinishedText(aiAgentFinishTime(a), new Date(now)) : null, ship: a.ship && a.ship.at ? aiAgentFinishedText(a.ship.at, new Date(now)) : null,
    stall: a.stall && a.stall.since ? aiAgentClock(a.stall.since) : null}; // stalled since (to-do #176)
  const fill = (part, first) => {
    let out = part;
    for (const [k, v] of Object.entries(vals)) {
      if (!out.includes("{" + k + "}")) continue;
      if (v == null && !first) return null;
      out = out.split("{" + k + "}").join(v == null ? "a while" : v);
    }
    return out;
  };
  return aiAgentShow(a).line.split(" \u00b7 ").map((p, i) => fill(p, i === 0)).filter(p => p != null).join(" \u00b7 ");
}
// Now's rows first (Working's tier, #1836, then the newest start), then Finished: work not on his device yet, then the
// newest finish.
export function aiAgentsOrder(list) {
  const install = a => aiAgentShow(a).kind === "to-install" ? 0 : 1;
  return [...list].sort((a, b) => {
    const fa = aiAgentFinished(a), fb = aiAgentFinished(b);
    if (fa !== fb) return fa ? 1 : -1;
    if (fa) return install(a) - install(b) || aiAgentFinishTime(b) - aiAgentFinishTime(a) || String(a.id).localeCompare(String(b.id));
    return aiAgentRank(a) - aiAgentRank(b) || (+b.startedAt || 0) - (+a.startedAt || 0);
  });
}
// Working, with an open row kept at the tier it had when he opened it (#1836: never move the row he is reading). held:
// {id: rank}, filled on the tap that opens a row and cleared on the one that closes it.
export function aiAgentsWorkingOrder(rows, held = {}) {
  const r = a => Object.prototype.hasOwnProperty.call(held, a.id) ? held[a.id] : aiAgentRank(a);
  return rows.map((a, i) => [a, i]).sort((p, q) => r(p[0]) - r(q[0]) || (+q[0].startedAt || 0) - (+p[0].startedAt || 0) || p[1] - q[1]).map(p => p[0]);
}

export function aiAgentsBox(host) {
  const st = host.state;
  if (!st.agents) st.agents = {agents: [], last: 0, finishedTotal: null, olderMore: null, expanded: new Set(), loadingOlder: false};
  if (!st.agents.held) st.agents.held = {};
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
    if (keepNewer && old && ((+old.rev || 0) > (+a.rev || 0) || !aiAgentEnded(old))) continue;
    byId.set(a.id, a);
  }
  box.agents = aiAgentsOrder([...byId.values()]);
  if (page.finished != null) box.finishedTotal = +page.finished || 0;
  if (!keepNewer) box.last = Math.max(box.last, +page.last || 0);
  return box;
}
export const aiAgentsLive = box => box.agents.filter(a => !aiAgentFinished(a));
export const aiAgentsDone = box => box.agents.filter(aiAgentFinished);
export const aiAgentsGroup = (box, g) => box.agents.filter(a => aiAgentShow(a).group === g);
export const aiAgentsLook = box => aiAgentsGroup(box, "look");
export const aiAgentsWorking = box => aiAgentsWorkingOrder(aiAgentsGroup(box, "working"), box.held || {});
export const aiAgentsIdle = box => aiAgentsGroup(box, "idle");
// The bridge's total counts by state; a row that ended but still shows under Now is not in the Finished tab yet.
export const aiAgentsFinishedCount = box => Math.max((box.finishedTotal || 0) - box.agents.filter(a => aiAgentEnded(a) && !aiAgentFinished(a)).length, aiAgentsDone(box).length);
// The tab titles: "Now 6 · 2 need a look", "Now 6", "Now"; "Finished 61".
export function aiAgentsTabTitles(box) {
  const n = aiAgentsLive(box).length, look = aiAgentsLook(box).length;
  return {now: "Now" + (n ? " " + n : "") + (look ? " \u00b7 " + look + (look === 1 ? " needs a look" : " need a look") : ""), finished: "Finished " + aiAgentsFinishedCount(box)};
}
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
// "42s", "4m 05s", "1h 02m" (AgentRun.elapsedText). Counts up for every row that has not ended (a waiting row too).
export function aiAgentElapsed(a, now = Date.now()) {
  const end = +a.endedAt || (aiAgentEnded(a) ? +a.startedAt || 0 : now);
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
.ai-agents-tab.look{color:#c25e00}
.ai-agents-list{flex:1;overflow-y:auto}
.ai-agents-group{padding:10px 14px 4px;font-size:11px;font-weight:600;letter-spacing:1px;color:var(--ai-dim,#6e6e73)}
.ai-agents-group.look{color:#c25e00}
.ai-agent{padding:10px 14px;border-bottom:1px solid var(--ai-line,#d8d8dc)}
.ai-agent-head{display:flex;align-items:baseline;gap:7px;cursor:pointer}
.ai-agent-icon{width:14px;flex:none;text-align:center;font-size:12px;color:#8e8e93}
.ai-agent-icon.tone-green{color:#248a3d}.ai-agent-icon.tone-orange{color:#c25e00}.ai-agent-icon.tone-red{color:#d70015}
.ai-agent-worker{font-size:11px;border:1px solid currentColor;border-radius:8px;padding:0 6px;opacity:.7;flex:none}
.ai-agent-label{font-weight:600;font-size:15px;flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.ai-agent.open .ai-agent-label{white-space:normal}
.ai-agent-time{font-size:12px;color:var(--ai-dim,#6e6e73);font-variant-numeric:tabular-nums}
.ai-agent-line{padding-left:21px;font-size:13px}
.ai-agent-line.tone-orange{color:#c25e00}.ai-agent-line.tone-red{color:#d70015}
.ai-agent-bar{margin:5px 0 2px 21px;height:max(4px,.3em);border-radius:999px;background:var(--ai-button,#e9e9ec);overflow:hidden}
.ai-agent-bar>span{display:block;height:100%;border-radius:inherit;background:#248a3d}
.ai-agent-sub{padding-left:21px;font-size:13px;color:var(--ai-dim,#6e6e73)}
.ai-agent-model{display:inline-block;font-size:12px;font-weight:500;padding:0 6px;border-radius:9px;background:var(--ai-button,#e9e9ec);color:var(--ai-text,#1c1c1e);margin-right:6px}
.ai-agent-pics{display:flex;gap:6px;padding:6px 0 2px 21px;overflow-x:auto}
.ai-agent-pic{width:64px;height:64px;flex:none;object-fit:cover;border-radius:8px;background:var(--ai-button,#e9e9ec);cursor:zoom-in}
.ai-agent-body{padding:8px 0 0 21px;font-size:13px;white-space:pre-wrap}
.ai-agent-h{font-size:11px;font-weight:600;letter-spacing:1px;color:var(--ai-dim,#6e6e73);margin-top:8px}
.ai-agents-older{display:block;width:100%;min-height:44px;font:inherit;font-size:13px;font-weight:600;color:var(--ai-accent,#007aff);background:none;border:0;cursor:pointer}
.ai-agents-empty{padding:14px;font-size:13px;color:var(--ai-dim,#6e6e73)}
@media (prefers-color-scheme: dark){.ai-agents-tab.look,.ai-agents-group.look,.ai-agent-icon.tone-orange,.ai-agent-line.tone-orange{color:#ff9f0a}.ai-agent-icon.tone-green{color:#30d158}.ai-agent-bar>span{background:#30d158}.ai-agent-icon.tone-red,.ai-agent-line.tone-red{color:#ff453a}}
`;

function mk(tag, cls, text, testid) {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (text != null) e.textContent = text;
  if (testid) e.setAttribute("data-testid", testid);
  return e;
}
// Draws the panel into `el` (its children are replaced). Tapping a tab, a row or "Show older" redraws by itself.
// `clock` is for tests: a fixed time that redraws keep; without it every draw reads the real clock.
export function aiAgentsRender(host, el, clock) {
  const now = clock == null ? Date.now() : clock;
  const box = aiAgentsBox(host), tab = aiAgentsTabGet(host), redraw = () => aiAgentsRender(host, el, clock);
  const before = aiAgentsTops(el);
  el.innerHTML = "";
  const root = el.appendChild(mk("div", "ai-agents"));
  const tabs = root.appendChild(mk("div", "ai-agents-tabs"));
  tabs.setAttribute("role", "tablist");
  const done = aiAgentsDone(box), titles = aiAgentsTabTitles(box);
  for (const [t, title, id] of [["running", titles.now, AI_AGENTS_IDS.tabRunning], ["finished", titles.finished, AI_AGENTS_IDS.tabFinished]]) {
    const b = tabs.appendChild(mk("button", "ai-agents-tab" + (tab === t ? " active" : "") + (t === "running" && aiAgentsLook(box).length ? " look" : ""), title, id));
    b.setAttribute("role", "tab"); b.setAttribute("aria-selected", tab === t ? "true" : "false");
    b.addEventListener("click", () => { aiAgentsTabSet(host, t); redraw(); });
  }
  const list = root.appendChild(mk("div", "ai-agents-list"));
  const drawRow = a => {
    const open = box.expanded.has(a.id), show = aiAgentShow(a);
    const row = list.appendChild(mk("div", "ai-agent" + (open ? " open" : "")));
    const head = row.appendChild(mk("div", "ai-agent-head", null, AI_AGENTS_IDS.row(a.id)));
    head.setAttribute("role", "button"); head.setAttribute("aria-expanded", open ? "true" : "false");
    const icon = head.appendChild(mk("span", "ai-agent-icon tone-" + show.tone, AI_AGENT_ICONS[show.kind] || "○"));
    icon.setAttribute("aria-hidden", "true");
    if (a.worker === "job" || a.worker === "service" || a.worker === "workflow") head.appendChild(mk("span", "ai-agent-worker", a.worker === "job" ? "Job" : a.worker === "service" ? "Service" : "Workflow")); // the Work panel's tag (an agent row has none here)
    head.appendChild(mk("span", "ai-agent-label", a.label || a.id));
    if (show.kind !== "queued") head.appendChild(mk("span", "ai-agent-time", aiAgentElapsed(a, now)));
    head.addEventListener("click", () => {
      if (box.expanded.has(a.id)) { box.expanded.delete(a.id); delete box.held[a.id]; } else { box.expanded.add(a.id); box.held[a.id] = aiAgentRank(a); }
      redraw();
    });
    row.appendChild(mk("div", "ai-agent-line tone-" + show.tone, aiAgentLine(a, now), show.group === "finished" ? AI_AGENTS_IDS.finishedAt(a.id) : AI_AGENTS_IDS.line(a.id)));
    if (show.bar && show.group !== "finished") {
      const bar = row.appendChild(mk("div", "ai-agent-bar", null, AI_AGENTS_IDS.progress(a.id)));
      bar.setAttribute("role", "progressbar"); bar.setAttribute("aria-valuemin", "0"); bar.setAttribute("aria-valuemax", String(show.bar.total)); bar.setAttribute("aria-valuenow", String(show.bar.done));
      bar.setAttribute("aria-label", show.bar.done + " of " + show.bar.total);
      bar.appendChild(mk("span")).setAttribute("style", "width:" + (show.bar.fraction * 100).toFixed(1) + "%");
    }
    if (a.status && show.step) row.appendChild(mk("div", "ai-agent-sub", a.status));
    if (a.model) row.appendChild(mk("div", "ai-agent-sub")).appendChild(mk("span", "ai-agent-model", a.model));
    aiAgentPictures(host, row, a);
    if (open) {
      const body = row.appendChild(mk("div", "ai-agent-body"));
      if (a.unsaved && a.unsaved.n > 0 && show.kind !== "stopped-early") body.appendChild(mk("div", null, "Left " + a.unsaved.n + " unsaved file" + (a.unsaved.n === 1 ? "" : "s") + " in " + a.unsaved.repo + "."));
      if (a.worktreeNote) body.appendChild(mk("div", null, a.worktreeNote + "."));
      if (a.brief) { body.appendChild(mk("div", "ai-agent-h", "BRIEF")); body.appendChild(mk("div", null, a.brief)); }
      if (Array.isArray(a.messages) && a.messages.length) {
        body.appendChild(mk("div", "ai-agent-h", "MESSAGES"));
        for (const m of a.messages) body.appendChild(mk("div", null, (m.from === "main" ? "Main → agent: " : "Agent → main: ") + m.text));
      }
      if (a.report) { body.appendChild(mk("div", "ai-agent-h", "REPORT")); body.appendChild(mk("div", null, a.report, AI_AGENTS_IDS.report(a.id))); }
    }
  };
  if (tab === "finished") {
    if (!done.length) list.appendChild(mk("div", "ai-agents-empty", "No finished agents yet. An agent moves here when it finishes.", AI_AGENTS_IDS.empty));
    const install = done.filter(a => aiAgentShow(a).kind === "to-install");
    if (install.length) list.appendChild(mk("div", "ai-agents-group look", "NOT ON YOUR IPAD YET", AI_AGENTS_IDS.group("install")));
    done.forEach((a, i) => { if (install.length && i === install.length) list.appendChild(mk("div", "ai-agents-group", "FINISHED", AI_AGENTS_IDS.group("finished"))); drawRow(a); });
  } else {
    if (!aiAgentsLive(box).length) list.appendChild(mk("div", "ai-agents-empty", done.length ? "Nothing going on now. Finished agents are under Finished." : "No agents yet. When Claude on the Mac starts a subagent, it shows here.", AI_AGENTS_IDS.empty));
    for (const [g, title] of AI_AGENT_GROUPS) {
      const rows = g === "working" ? aiAgentsWorking(box) : aiAgentsGroup(box, g);
      if (!rows.length) continue;
      list.appendChild(mk("div", "ai-agents-group" + (g === "look" ? " look" : ""), title.toUpperCase(), AI_AGENTS_IDS.group(g)));
      rows.forEach(drawRow);
    }
  }
  if (tab === "finished" && aiAgentsHasOlder(box)) {
    const b = list.appendChild(mk("button", "ai-agents-older", box.loadingOlder ? "Loading…" : "Show older", AI_AGENTS_IDS.older));
    b.addEventListener("click", async () => { const p = aiAgentsLoadOlder(host); redraw(); await p; redraw(); });
  }
  aiAgentsGlide(list, before);
  return root;
}
// The pictures the agent made (#1653): the newest 4 as thumbnails under the row, closed or open; outside the head, so a
// tap never opens or closes the row. A tap opens the full picture in a new tab (the notes' pictures do the same).
function aiAgentPictures(host, row, a) {
  const ims = aiAgentImages(a);
  if (!ims.length) return;
  const strip = row.appendChild(mk("div", "ai-agent-pics", null, AI_AGENTS_IDS.images(a.id)));
  for (const im of ims) {
    const img = strip.appendChild(mk("img", "ai-agent-pic", null, AI_AGENTS_IDS.image(im.id)));
    img.setAttribute("alt", "Picture from " + (a.label || a.id));
    img.setAttribute("role", "button");
    aiImageUrl(host, im.id).then(u => {
      if (!u) { img.setAttribute("alt", "(picture unavailable)"); return; }
      img.setAttribute("src", u);
      img.addEventListener("click", () => window.open(u, "_blank"));
    });
  }
}
// A row that changed place in the order since the last draw glides there (#1836: no jump); a row only pushed down by
// one opening above it does not. Nothing moves for someone who asked for less motion, or where there is no Web Animations.
function aiAgentsTops(el) {
  const tops = new Map();
  if (!el.querySelectorAll) return tops;
  [...el.querySelectorAll(".ai-agent-head")].forEach((h, i) => tops.set(h.getAttribute("data-testid"), {top: h.parentNode.offsetTop, i}));
  return tops;
}
function aiAgentsGlide(list, before) {
  if (!before.size || !list.querySelectorAll) return;
  const still = typeof matchMedia === "function" && matchMedia("(prefers-reduced-motion: reduce)").matches;
  if (still) return;
  [...list.querySelectorAll(".ai-agent-head")].forEach((h, i) => {
    const row = h.parentNode, was = before.get(h.getAttribute("data-testid"));
    if (!was || was.i === i || typeof row.animate !== "function") return;
    const dy = was.top - row.offsetTop;
    if (Math.abs(dy) > 1) row.animate([{transform: "translateY(" + dy + "px)"}, {transform: "none"}], {duration: 350, easing: "ease-in-out"});
  });
}
