// bridge/agents.mjs — the Agents list (Josh #1503, #1610): what the Claude sessions' subagents are doing, for the apps'
// Agents panel. Two writers, one store:
//   - automatic rows (#1610): tools/bridge-hook.mjs forwards Claude Code's subagent hook events (spawn, start,
//     launched, failed, activity, message, handback, bg, stop, session-end) → POST /v1/agents/auto → agentsAuto. The
//     row id is the Claude agent id. No AI is in the loop.
//   - hand-made rows and overrides: the main session's CLI (--agent-start / -msg / -status / -done / -paused /
//     -resumed / -label / -link) → POST /v1/agents → agentsApply. A hand-set status, label or state wins (see below).
//   - progress (#1786): a long batch job (every N64 song, every rip) reports after each item — the CLI's
//     --agent-progress <id> <done> <total> "<last item>" [--unit songs], nr/bin/nr-progress, or POST /v1/agents
//     {id, event:"progress", done, total, item?, unit?}. The row keeps {done, total, item, unit, at}; it counts as a sign
//     of life (lastAt, and a quiet row wakes), so a row with fresh progress is never "May be stuck". A running row with
//     progress shows "37 of 120 songs · last: <item> · {last-ago}" and show.bar {done, total} (the panels' thin bar).
//     30 minutes with no progress makes even a hand-made row quiet: a dead batch job does not read "Working" forever.
// Both routes are taken only from a process on this Mac that is not a web page (server.mjs localCallerError). The apps
// read GET /v1/agents[?since=rev].
//
// agents.json: {last, agents: [row], young: [row], spawns: [note], made: [time]}. A row is
//   {id, label, model, app?, state, startedAt, endedAt?, brief, status?, statusAt?, report?, pending?, pendingAt?,
//    messages, rev, touched?, handLabel?, aka?,                                         (hand-made / overrides)
//    auto?, session?, agentType?, parent?, toolUseId?, turns?, lastAt?, stateAt?, act?: {text, at}, quietAt?,
//    stopBy?, hb?: "pre"|"post", bg?: [taskId]}                                         (automatic)
//   {ask?: {id, kind, what, expiresAt}, ship?: {state: "pending"|"installed", text, at}, unsaved?: {n, repo},
//    seenAt?, dirty?: {<repo folder>: [path]}, grp?}                                      (what the panel shows, #1702)
//   {progress?: {done, total, item, unit, at}}                                           (a batch job's count, #1786)
//   {images?: [{id, w, h, at}]}                     pictures it made (#1653, to-do #20): --agent-image <id> <png>, the newest
//                                                   AGENT_IMAGES_MAX; ids are the note store's (POST /v1/images), served by GET /v1/images/<id>
// What a row SHOWS is decided here, once, for both clients (#1702 to #1704): agentShow answers
//   show: {group: look|working|idle|finished, kind, tone: green|orange|red|grey, line, step, bar?: {done, total}, rank?}
// rank (Working rows only, #1836): the clients sort Working by it, then by start as before. 0 = a working row with a step
// in the last AGENT_ACTIVE_MS (green dot), 1 = waiting on its tests or background work (hourglass) or a working row gone
// still, 2 = grey (waiting on its report, quiet). Anti-bounce: a row takes a new rank only after it has held for
// AGENT_RANK_HOLD_MS (the store's `rk`: {t: rank served, n?: the new one, at?: since when}; agentsSweep moves it).
// and every served row carries it, with lastAt (its last event), stateAt and quietAt. `line` is the sentence; the
// clients fill its time tokens, which tick: {last-ago} ("just now", "2m ago": since lastAt), {last} ("42m": since
// lastAt), {state} (since stateAt), {when} (the finish: "Today 14:05"), {ship} (ship.at, the same way). `step` false =
// the row's status line would only repeat the sentence. A client that reads no `show` keeps its old words.
// Hand signals (the main session's CLI): state `queued` (--agent-queued: held back, not started) and `ship`
// (--agent-ship pending|installed|none: whether a finished builder's work is on his device). Joined by the bridge:
// `ask` (an open permission card of this agent, server.mjs askJoin) and `unsaved` (git status at the start and at the
// stop, agentsDirtyStart/Stop). `seenAt`: he tapped Seen on a row that needed a look (agentsSeen; no AGENT ACTION row).
// Pause/resume (#1586): the panel's button asks (POST /v1/agents/<id>/action, the approver's device only); agentsRequest
// marks `pending` ("pause" | "resume") and the bridge queues an AGENT ACTION row for the main session, which decides and
// sets the state itself (--agent-paused / --agent-resumed); any state the main session sets clears `pending`. Automatic
// events never set `pending` or `paused` (review R2); an automatic move to done/failed/stopped clears `pending`.
// Every change stamps the row with rev = ++last, so ?since=N answers only what changed after N. Bounded: 50 live rows
// (at most 30 automatic), 20 young automatic rows (under 60 s, not listed), 20 spawn notes (10 min), brief and report 8 KB
// each, 30 messages per row (the newest), 4000 characters each.
// Finished rows (done, failed, stopped) are never dropped (Josh #1644: "I like looking at the results"). Each carries
// finishedAt (when it last entered a finished state). The newest 100 stay in agents.json; older ones move to
// agents-finished.jsonl beside it (appended by agentsSave, read only for GET /v1/agents?finished=1 pages), so the file
// every request reads stays small. A short helper that ended inside its first 60 s was never listed and still is not.
import fs from "node:fs";
import path from "node:path";
import {execFile} from "node:child_process";

export const AGENTS_MAX = 50;            // live rows (running, waiting, paused); finished rows are not counted
export const AGENTS_AUTO_MAX = 30;        // live untouched automatic rows inside the 50
export const AGENTS_FINISHED_HOT = 100;   // finished rows kept in agents.json; older ones move to the archive file
export const AGENTS_PAGE_MAX = 200;       // rows in one ?finished=1 page
export const AGENTS_YOUNG_MAX = 20;       // automatic rows younger than AGENT_YOUNG_MS, kept apart and not listed
export const AGENT_YOUNG_MS = 60 * 1000;
export const AGENT_SPAWNS_MAX = 20;
export const AGENT_SPAWN_MS = 10 * 60 * 1000;
export const AGENT_NEW_PER_MIN = 20;      // new automatic rows a minute
export const AGENT_QUIET_MS = 30 * 60 * 1000;
export const AGENT_MSGS_MAX = 30;
export const AGENT_TEXT_MAX = 8 * 1024;   // brief, report: bytes (UTF-8)
export const AGENT_MSG_MAX = 4000;        // one message: characters
export const AGENT_BG_MAX = 50;
export const AGENT_STATES = ["running", "waiting", "queued", "paused", "done", "failed", "stopped"];
const HAND_STATES = ["running", "queued", "paused", "done", "failed", "stopped"]; // what the CLI may set; `waiting` is automatic only
export const AGENT_SHIP_STATES = ["pending", "installed", "none"];
export const AGENT_LOOK_MS = 24 * 60 * 60 * 1000; // a row that needs a look and gets none moves to Finished by itself
export const AGENT_ACTIVE_MS = 3 * 60 * 1000;  // Working's top tier: a working row with a step this recent (#1836)
export const AGENT_RANK_HOLD_MS = 20 * 1000;   // a Working row changes tier only after its new one has held this long
export const AGENT_DIRTY_MAX = 200;       // changed paths kept per folder at an agent's start
export const AGENT_DIRTY_REPOS = 4;       // folders watched per agent
const SESSION_ENDED = "Its session ended";
export const AGENT_ACTIONS = ["pause", "resume"];
export const AGENT_EVENTS = ["start", "msg", "status", "done", "upsert", "update", "link", "link-change", "progress", "image"];
export const AGENT_IMAGES_MAX = 12;        // pictures kept per row (the newest)
export const AGENT_PROGRESS_MAX = 10_000_000; // done and total: whole numbers up to this
export const AGENT_AUTO_EVENTS = ["spawn", "start", "launched", "failed", "activity", "message", "handback", "bg", "stop", "session-end"];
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
const ID_RE = /^[\w.:-]{1,64}$/;

// Agent-written text is shown on his iPad (review R5): C0/C1 controls (newline kept in multi-line fields, a tab becomes a
// space), U+2028/2029, the bidi controls and the zero-width characters go; oneLine also folds every whitespace run into one
// space. max counts characters, or bytes when given as {bytes: n}. Also gone (code review F8): the soft hyphen, the Arabic
// letter mark, the invisible operators and deprecated format controls, and the tag block (invisible to Josh, readable to a
// model). Built from code points so no escape in this file can be mangled.
const STRIP_RANGES = [[0x00, 0x09], [0x0B, 0x1F], [0x7F, 0x9F], [0xAD, 0xAD], [0x61C, 0x61C], [0x200B, 0x200F], [0x2028, 0x202E], [0x2060, 0x2064], [0x2066, 0x206F], [0xFEFF, 0xFEFF], [0xE0000, 0xE007F]];
const cp = n => String.fromCharCode(92) + "u{" + n.toString(16) + "}";
const STRIP = new RegExp("[" + STRIP_RANGES.map(([a, b]) => a === b ? cp(a) : cp(a) + "-" + cp(b)).join("") + "]", "gu");
export function cleanText(s, max, oneLine = false) {
  let t = String(s == null ? "" : s).replace(/\t/g, " ").replace(/\r\n?/g, "\n");
  if (oneLine) t = t.replace(/[\s\u2028\u2029]+/g, " ");
  t = t.replace(STRIP, "").trim();
  return max && typeof max === "object" ? clipBytes(t, max.bytes) : max ? clip(t, max) : t;
}

export const AGENT_FINISHED_STATES = ["done", "failed", "stopped"];
const finished = a => AGENT_FINISHED_STATES.includes(a.state);
// When a finished row finished. A row from before finishedAt existed takes its last update time (backfill).
export const finishTime = a => +a.finishedAt || +a.endedAt || +a.stateAt || +a.lastAt || +a.startedAt || 0;
// Keeps finishedAt in step with the state: set on entering a finished state (kept while it moves between finished
// states), cleared when the row is live again.
function stampFinish(a, now) {
  if (!finished(a)) delete a.finishedAt;
  else if (!a.finishedAt) a.finishedAt = now;
}

export const agentsArchivePath = file => file.replace(/\.json$/, "") + "-finished.jsonl";
export function agentsLoad(file) {
  try {
    const j = JSON.parse(fs.readFileSync(file, "utf8"));
    if (j && Array.isArray(j.agents)) {
      for (const a of j.agents) if (finished(a) && !a.finishedAt) a.finishedAt = finishTime(a); // backfill (#1644)
      return {last: +j.last || 0, agents: j.agents, young: Array.isArray(j.young) ? j.young : [], spawns: Array.isArray(j.spawns) ? j.spawns : [], made: Array.isArray(j.made) ? j.made : [], archived: +j.archived || 0};
    }
  } catch (err) { /* none yet */ }
  return {last: 0, agents: [], young: [], spawns: [], made: [], archived: 0};
}
// Rows moved out of the hot list are appended to the archive first, then agents.json is written without them: a crash in
// between leaves a row in both (the page reader keeps one), never in neither.
export function agentsSave(file, box) {
  fs.mkdirSync(path.dirname(file), {recursive: true});
  const out = box.toArchive || [];
  delete box.toArchive;
  if (out.length) fs.appendFileSync(agentsArchivePath(file), out.map(a => JSON.stringify(a)).join("\n") + "\n");
  const tmp = file + ".tmp";
  fs.writeFileSync(tmp, JSON.stringify(box, null, 1));
  fs.renameSync(tmp, file);
}
// The archived rows, oldest first; a bad line is skipped.
export function agentsArchiveRead(file) {
  let t = "";
  try { t = fs.readFileSync(agentsArchivePath(file), "utf8"); } catch (err) { return []; }
  const rows = [];
  for (const line of t.split("\n")) { if (!line.trim()) continue; try { const a = JSON.parse(line); if (a && a.id) rows.push(a); } catch (err) { /* a torn line */ } }
  return rows;
}
// Moves finished rows past the newest AGENTS_FINISHED_HOT out of the hot list (into box.toArchive, written by
// agentsSave). Answers whether any moved.
function archiveOld(box) {
  const done = box.agents.filter(finished).sort((a, b) => finishTime(b) - finishTime(a));
  if (done.length <= AGENTS_FINISHED_HOT) return false;
  const old = new Set(done.slice(AGENTS_FINISHED_HOT));
  box.agents = box.agents.filter(a => !old.has(a));
  box.toArchive = [...(box.toArchive || []), ...old];
  box.archived = (+box.archived || 0) + old.size;
  return true;
}
const ensure = box => { box.young = box.young || []; box.spawns = box.spawns || []; box.made = box.made || []; return box; };

// Running, waiting and paused first (the newest start first), then the finished ones, the newest finish first (#1644).
const live = a => a.state === "running" || a.state === "waiting" || a.state === "paused" || a.state === "queued";
export const agentsOrder = list => [...list].sort((a, b) => live(b) - live(a) || (live(a) ? (b.startedAt || 0) - (a.startedAt || 0) : finishTime(b) - finishTime(a)));
const autoUntouched = a => a.auto && !a.touched;

class AgentError extends Error { constructor(m, code = 400) { super(m); this.code = code; } }

// ---- where an agent's work is (#2001): repo, branch, worktree, change (a Changes row id), commits, fromMsg. A person who
// opens the row can go straight to the branch, the folder and the MR. Every value is checked by charset and length (the
// same shapes as a to-do's `from`, todos.mjs) and is only ever shown or matched, never run. Forge text never lands here:
// `change` is the Changes row's id; the clients join its ref, title and url from GET /v1/changes.
export const AGENT_COMMITS_MAX = 20;
export const AGENT_LINK_KEYS = ["repo", "branch", "worktree", "change", "commits", "fromMsg"];
const LINK_RX = {
  repo: /^[A-Za-z0-9_][A-Za-z0-9._\/-]{0,99}$/,
  branch: /^[A-Za-z0-9_][A-Za-z0-9._\/-]{0,199}$/,
  worktree: /^\/[A-Za-z0-9._\/-]{1,299}$/,
  change: /^[A-Za-z0-9._!#\/-]{1,80}$/,
  commit: /^[0-9a-f]{7,40}$/,
};
const dotted = s => s.split("/").some(x => x === "..") || /\.\.|\/\/|^-/.test(s);
// The link fields a body gives: {key: value} for each given one (null = clear it; commits: a list, added to the row's).
// Throws 400 naming the first bad field, never echoing more than 80 characters of it.
export function agentLinks(b) {
  const out = {};
  const given = k => Object.prototype.hasOwnProperty.call(b, k) && b[k] !== undefined;
  for (const k of ["repo", "branch", "worktree", "change"]) {
    if (!given(k)) continue;
    if (b[k] === null || b[k] === "" || b[k] === "none") { out[k] = null; continue; }
    const v = String(b[k]).trim();
    if (!LINK_RX[k].test(v) || (k !== "change" ? dotted(v) : /^-/.test(v) || v.includes(".."))) throw new AgentError(k + " is not a " + k + ": " + JSON.stringify(v.slice(0, 80)));
    out[k] = v;
  }
  if (given("commits")) {
    if (b.commits === null || b.commits === "") out.commits = null;
    else {
      const items = (Array.isArray(b.commits) ? b.commits : String(b.commits).split(",")).map(x => String(x).trim().toLowerCase()).filter(Boolean);
      if (items.length > AGENT_COMMITS_MAX) throw new AgentError("at most " + AGENT_COMMITS_MAX + " commits");
      for (const v of items) if (!LINK_RX.commit.test(v)) throw new AgentError("commits has a bad entry: " + JSON.stringify(v.slice(0, 80)) + " (a commit hash, 7 to 40 hex)");
      out.commits = items;
    }
  }
  if (given("fromMsg")) {
    if (b.fromMsg === null || b.fromMsg === "") out.fromMsg = null;
    else { const n = String(b.fromMsg).trim().replace(/^#/, ""); if (!/^\d{1,9}$/.test(n) || +n < 1) throw new AgentError("fromMsg is a message number"); out.fromMsg = +n; }
  }
  return out;
}
// Puts agentLinks' answer on a row: commits are added (the newest AGENT_COMMITS_MAX kept, no repeats); null clears.
// Answers whether anything changed.
function setLinks(a, l) {
  let changed = false;
  for (const [k, v] of Object.entries(l)) {
    if (v == null) { if (a[k] != null) { delete a[k]; changed = true; } continue; }
    const next = k === "commits" ? [...(a.commits || []).filter(x => !v.includes(x)), ...v].slice(-AGENT_COMMITS_MAX) : v;
    if (JSON.stringify(a[k]) !== JSON.stringify(next)) { a[k] = next; changed = true; }
  }
  return changed;
}
// The one change for a row, or null (#2001, never a guess): the Changes row whose `agent` is this row (its own id or the
// Claude agent id it took), else the one whose source branch is the row's branch in the same repo (a forge path
// "Org/claude-bridge" matches the folder "claude-bridge"): a draft or open one, and a merged or closed one only when no
// open one has that branch. Two or more candidates at either step: none.
export function agentChangeFor(a, changes) {
  if (!a || !Array.isArray(changes)) return null;
  const ids = [a.id, a.aka].filter(Boolean);
  const own = changes.filter(c => c && c.agent && ids.includes(c.agent));
  if (own.length) return own.length === 1 ? own[0] : null;
  if (!a.branch) return null;
  const repoOk = c => !a.repo || !c.repo || c.repo === a.repo || c.repo.endsWith("/" + a.repo) || a.repo.endsWith("/" + c.repo);
  const hits = changes.filter(c => c && c.source === a.branch && c.source !== c.target && repoOk(c));
  const open = hits.filter(c => c.state === "draft" || c.state === "open"); // an open change first (should-fix 10): a branch reused after a merge
  const pick = open.length ? open : hits;
  return pick.length === 1 ? pick[0] : null;
}
// Fills `change` on every listed row that has none and has exactly one candidate (agentChangeFor); never on a row whose
// change was cleared by hand (changeOff, set by agentsApply; naming a change again lifts it). Answers whether any
// row changed (then save; rev bumped so ?since clients see it).
export function agentsSettleChanges(box, changes) {
  if (!Array.isArray(changes) || !changes.length) return false;
  let changed = false;
  for (const a of box.agents || []) {
    if (a.change || a.changeOff) continue; // changeOff: cleared by hand ("none"), so no candidate fills it again
    const c = agentChangeFor(a, changes);
    if (c) { a.change = c.id; a.rev = ++box.last; changed = true; }
  }
  return changed;
}
// The other direction: rows that name a change whose Changes row names no agent. Answers [{id: change id, agent: row id}]
// for the caller to upsert (the Changes row then says which agent made it). A change another agent holds is left alone.
export function agentsChangeOwners(box, changes) {
  if (!Array.isArray(changes)) return [];
  const byId = new Map(changes.filter(Boolean).map(c => [c.id, c])), out = [], taken = new Set();
  for (const a of agentsOrder(box.agents || [])) {
    const c = a.change && byId.get(a.change);
    if (!c || c.agent || taken.has(c.id)) continue;
    taken.add(c.id); out.push({id: c.id, agent: a.id});
  }
  return out;
}
// A git place the hook, the brief's "Worktree: … Branch: …" line (#2009) or the unsaved-files check saw ({repo?, branch?,
// worktree?}), only on a row that has none of them: a place set by hand (--branch, --worktree) is never replaced. A place
// filled automatically (placeAuto) may gain the fields it lacks from a later place naming the same worktree (the brief
// names a worktree the worker has not made yet; the stop's git adds its repo). Answers whether the row changed.
function setPlace(a, place) {
  if (!place || a.placeOff) return false; // placeOff: cleared by hand (should-fix 11)
  const had = !!(a.worktree || a.branch || a.repo);
  if (had && !(a.placeAuto && a.worktree && place.worktree === a.worktree)) return false;
  let l; try { l = agentLinks({repo: place.repo, branch: place.branch, worktree: place.worktree}); } catch (err) { return false; }
  for (const k of Object.keys(l)) if (l[k] == null || (had && a[k] != null)) delete l[k];
  const changed = setLinks(a, l);
  if (changed && !had) a.placeAuto = true;
  return changed;
}

// Bounds the live rows after a hand-made change (more than 50 live: the oldest starts go, as before). Finished rows are
// never dropped (#1644); old ones move to the archive.
function trimHand(box) {
  const lives = agentsOrder(box.agents.filter(live));
  if (lives.length > AGENTS_MAX) { const drop = new Set(lives.slice(AGENTS_MAX)); box.agents = box.agents.filter(a => !drop.has(a)); }
  archiveOld(box);
}
// A young automatic row passes 60 s and joins the listed rows. A finished one always does; a live one only while the
// live rows are under 50 and the live untouched automatic ones under 30 (20 new rows a minute bound a flood). Answers
// whether it was listed; a row that is not stays in `young` and is counted as `unlisted` in the view (never dropped
// silently). Nothing is pushed out (#1644: finished rows stay).
function promote(box, a) {
  if (live(a)) {
    const lives = box.agents.filter(live);
    if (lives.length >= AGENTS_MAX || (autoUntouched(a) && lives.filter(autoUntouched).length >= AGENTS_AUTO_MAX)) return false;
  }
  box.agents.push(a);
  return true;
}
// A row a hand-made command reaches, by its own id: listed, or young (then it is listed now: a touched row always shows).
function handFind(box, id) {
  let a = box.agents.find(x => x.id === id);
  if (a) return a;
  a = box.young.find(x => x.id === id);
  if (a) { box.young.splice(box.young.indexOf(a), 1); box.agents.push(a); }
  return a;
}

// Applies one POST /v1/agents body (the CLI) to the box (in place) and answers the changed agent. Throws (err.code 400) on a bad body.
//   {id, event:"start", label?, model?, app?, brief?}      a new run (a re-used hand-made id starts over: thread and report
//                                                          cleared); on an automatic or linked row it merges instead
//   {id, event:"msg", from:"main"|"agent", text}           one message of the main↔agent thread
//   {id, event:"status", text}                             the agent's current step (shown over the automatic one until the
//                                                          row's next automatic state change)
//   {id, event:"done", state?:"done"|"failed"|"stopped", report?}
//   {id, event:"link", aka}                                this row takes the automatic events of Claude agent `aka`
//   {id, event?:"upsert", label?, model?, app?, brief?, status?, state?, report?}   set whichever fields are given
//   {id, event:"update", ...the upsert fields}            the same as upsert, on a row that exists only (404 for a typo)
//   start, upsert and update also take the links (#2001): repo?, branch?, worktree?, change?, commits?: [hash] (added to
//                                                          the row's), fromMsg? (each null clears it; see agentLinks)
//   {id, event:"link-change", change}                      the row's MR / PR: a Changes row id (server.mjs checks it exists;
//                                                          "none" clears). 404 for an unknown row.
//   {id, event:"image", image: {id, w, h}}                 a picture it made (#1653): server.mjs checks the id is a stored
//                                                          image first. Never makes a row (a typo must not), 404 instead.
//   {id, event:"progress", done, total?, item?, unit?}     a batch job's count after each item (#1786): done of total
//                                                          (total 0 = unknown), the last item's name; also a sign of life.
//                                                          The id may be a hand-made row, a Claude agent id (its automatic or
//                                                          linked row), or new (then a running row labelled the id).
// msg/status/done/progress for an id never started creates it (label = the id), so a missed --agent-start still shows.
export function agentsApply(box, body, now = Date.now()) {
  ensure(box);
  if (!body || typeof body !== "object") throw new AgentError("an agent event needs a JSON object");
  const id = cleanId(body.id);
  if (!id) throw new AgentError("an agent event needs an id");
  const event = body.event == null ? "upsert" : String(body.event);
  if (!AGENT_EVENTS.includes(event)) throw new AgentError("event must be one of " + AGENT_EVENTS.join(", "));
  if (body.state != null && !HAND_STATES.includes(String(body.state))) throw new AgentError("state must be one of " + HAND_STATES.join(", "));
  if (event === "msg") {
    if (!["main", "agent"].includes(String(body.from))) throw new AgentError("from must be main or agent");
    if (!String(body.text || "").trim()) throw new AgentError("a message needs text");
  }
  if (event === "done" && (body.state === "running" || body.state === "paused" || body.state === "queued")) throw new AgentError("done takes state done, failed or stopped");
  if (body.ship != null && !AGENT_SHIP_STATES.includes(String(body.ship))) throw new AgentError("ship must be one of " + AGENT_SHIP_STATES.join(", "));
  const count = (v, name) => { const n = Number(v == null || v === "" ? 0 : v); if (!Number.isInteger(n) || n < 0 || n > AGENT_PROGRESS_MAX) throw new AgentError(name + " must be a whole number from 0"); return n; };
  const prog = event === "progress" ? {done: count(body.done, "done"), total: count(body.total, "total")} : null;
  if (event === "progress" && body.done == null) throw new AgentError("progress needs done (and total)");
  const aka = event === "link" ? String(body.aka == null ? "" : body.aka).trim() : "";
  if (event === "link" && !ID_RE.test(aka)) throw new AgentError("link needs the Claude agent id (aka)");

  const links = ["start", "upsert", "update", "link-change"].includes(event) ? agentLinks(body) : {};
  if (event === "link-change" && !("change" in links)) throw new AgentError("link-change needs the change's id (or none)");
  const up = event === "upsert" || event === "update";
  const img = event === "image" ? body.image : null;
  if (event === "image" && !(img && typeof img === "object" && /^[\w.-]{1,80}$/.test(String(img.id || "")))) throw new AgentError("image needs {id, w, h}");
  let a = handFind(box, id) || (event === "progress" || event === "image" ? autoFind(box, id) : null);   // a builder may report under its Claude agent id
  if (!a && event === "image") throw new AgentError("no row " + id + " for the picture (a typo must not make a new row)", 404);
  if (!a && (event === "update" || event === "link-change")) throw new AgentError("no row " + id + " (a typo must not make a new row)", 404);
  if (!a && event === "link") throw new AgentError("no row " + id + " to link (code review F4: a typo must not make a new row)", 404);
  if (!a && body.ship != null) throw new AgentError("no row " + id + " to mark (a typo must not make a new row)", 404);
  const merges = a && (a.auto || a.aka);
  if (!a || (event === "start" && !merges)) {
    const held = a && a.state === "queued" ? a : null; // a row that waited its turn keeps what it was given
    if (a) box.agents.splice(box.agents.indexOf(a), 1);
    a = {id, label: id, model: "", state: "running", startedAt: now, brief: "", messages: []};
    if (held) { a.label = held.label; a.model = held.model; a.brief = held.brief; if (held.app) a.app = held.app; if (held.handLabel) a.handLabel = true; for (const k of [...AGENT_LINK_KEYS, "changeOff", "placeOff"]) if (held[k] != null) a[k] = held[k]; }
    box.agents.push(a);
    if (held && body.label === id) body = {...body, label: null};   // the CLI's default label (the id) does not replace a real one
    if (held && body.model === "") body = {...body, model: null};
  }
  a.touched = true;
  const set = (k, v, n) => { if (v != null) a[k] = cleanText(v, n, true); }; // the hand route cleans too (F8): the coordinator may paste agent text
  setLinks(a, links);
  if ("change" in links) { if (links.change == null) a.changeOff = true; else delete a.changeOff; } // a hand "none" outlasts the automatic fill
  if ("branch" in links || "worktree" in links || "repo" in links) delete a.placeAuto; // a place given by hand is never topped up
  if ("branch" in links || "worktree" in links) { // --branch none / --worktree none stay cleared like changeOff (should-fix 11); naming one lifts it
    if (links.branch != null || links.worktree != null) delete a.placeOff; else a.placeOff = true;
  }
  if (event === "start" || up) {
    if (body.label != null) { set("label", body.label, 80); a.handLabel = true; }
    set("model", body.model, 40);
    if (body.app != null) { const app = cleanId(body.app); if (app) a.app = app; else delete a.app; }
    if (body.brief != null) a.brief = clipBytes(String(body.brief).trim(), AGENT_TEXT_MAX);
  }
  if ((event === "status" || up) && (body.text != null || body.status != null)) {
    const s = cleanText(body.status != null ? body.status : body.text, 500, true);
    if (s) { a.status = s; a.statusAt = now; } else { delete a.status; delete a.statusAt; }
  }
  if (event === "msg") {
    a.messages.push({at: now, from: String(body.from), text: cleanText(body.text, AGENT_MSG_MAX)});
    a.messages = a.messages.slice(-AGENT_MSGS_MAX);
  }
  if (event === "done" || up) {
    if (body.report != null) { a.report = clipBytes(String(body.report).trim(), AGENT_TEXT_MAX); a.handReport = true; } // an automatic hand-back never replaces it (F2)
    const state = event === "done" ? String(body.state || "done") : body.state != null ? String(body.state) : null;
    if (state) {
      a.state = state; a.stateBy = "hand";
      delete a.pending; delete a.pendingAt;   // the main session answered a pause/resume request (or overruled it)
      delete a.stopBy;                        // a state set by hand: only a real SubagentStart moves it again
      delete a.seenAt;
      if (state === "running" || state === "queued") delete a.endedAt; else if (!a.endedAt) a.endedAt = now;
      stampFinish(a, now);
    }
  }
  if (up && body.ship != null) {
    const ship = String(body.ship);
    if (ship === "none") delete a.ship; else a.ship = {state: ship, text: cleanText(body.shipText, 80, true), at: now};
  }
  if (event === "link") link(box, a, aka);
  if (img) {
    const n = v => Number.isInteger(+v) && +v > 0 ? +v : 0;
    a.images = [...(a.images || []).filter(x => x.id !== img.id), {id: String(img.id), w: n(img.w), h: n(img.h), at: now}].slice(-AGENT_IMAGES_MAX);
  }
  if (prog) {
    const item = cleanText(body.item, 160, true).split(" \u00b7 ").join(" - "); // " · " splits the shown sentence
    a.progress = {done: prog.done, total: prog.total, item, unit: cleanText(body.unit, 20, true), at: now};
    a.lastAt = now; delete a.quietAt;   // a sign of life: never "May be stuck" while it counts
  }
  a.rev = ++box.last;
  trimHand(box);
  return a;
}

// --agent-link: row `a` takes agent `aka`'s automatic events. An automatic row already made for that agent is folded in
// (its thread, report and automatic fields move over) and removed. If that agent has already ended and the hand-made row
// still reads running, the row takes the agent's real state and line (code review F5).
function link(box, a, aka) {
  for (const list of [box.agents, box.young]) {
    for (const x of [...list]) {
      if (x === a) continue;
      if (x.aka === aka) delete x.aka; // one row per agent
      if (!(x.id === aka && x.auto)) continue;
      a.messages = [...x.messages, ...a.messages].sort((p, q) => p.at - q.at).slice(-AGENT_MSGS_MAX);
      if (x.placeAuto && !a.worktree && !a.branch && !a.repo) a.placeAuto = true;
      if (x.report && !a.report) a.report = x.report;
      for (const k of ["session", "agentType", "parent", "toolUseId", "turns", "lastAt", "act", "hb", "bg", ...AGENT_LINK_KEYS]) if (x[k] != null && a[k] == null) a[k] = x[k];
      if (!live(x) && a.state === "running") {
        a.state = x.state; a.stateBy = "auto"; a.stateAt = x.stateAt; a.endedAt = x.endedAt; a.finishedAt = x.finishedAt || x.endedAt;
        if (x.stopBy) a.stopBy = x.stopBy;
        if (x.act) a.act = x.act;
      }
      list.splice(list.indexOf(x), 1);
    }
  }
  a.aka = aka;
}

// ---- automatic events (POST /v1/agents/auto). Every field is read by name and cleaned here (review R2, R5): nothing from
// the body is spread into a row, and no event can set pending, pendingAt, paused, touched, statusAt, aka or a hand label.
const autoFind = (box, agentId) => {
  for (const list of [box.agents, box.young]) {
    const a = list.find(x => x.aka === agentId) || list.find(x => x.id === agentId && x.auto);
    if (a) return a;
  }
  return null;
};
// The row a to-do wait names (#1953): by `aka` (the Claude agent id a hand-made row took) or its own id, listed or young.
// Reads only: nothing moves, nothing is listed.
export function agentsFind(box, id) {
  const k = String(id == null ? "" : id);
  if (!k) return null;
  for (const list of [box.agents || [], box.young || []]) {
    const a = list.find(x => x.aka === k) || list.find(x => x.id === k);
    if (a) return a;
  }
  return null;
}
// --agent-start with an id no row has (#2009): the automatic row the same session started in the last AGENT_DUP_MS that
// no hand-made row has linked is most likely this very worker, and a second row would show it twice. Answers {id, label,
// ago} of the newest such row, or null. Reads only; the CLI prints it as a warning and the start goes ahead.
export const AGENT_DUP_MS = 60000;
export function agentsDupHint(box, rawId, session, now = Date.now()) {
  ensure(box);
  const id = cleanId(rawId), s = String(session == null ? "" : session);
  if (!id || !ID_RE.test(s) || agentsFind(box, id)) return null;
  const rows = [...box.agents, ...box.young], linked = new Set(rows.map(x => x.aka).filter(Boolean));
  const hit = rows.filter(x => x.auto && x.session === s && !linked.has(x.id) && now - (+x.startedAt || 0) <= AGENT_DUP_MS && now >= (+x.startedAt || 0)).sort((p, q) => q.startedAt - p.startedAt)[0];
  return hit ? {id: hit.id, label: hit.label, ago: Math.round((now - hit.startedAt) / 1000)} : null;
}
const handTaken = (box, agentId) => [...box.agents, ...box.young].some(x => x.id === agentId);
const shortModel = m => cleanText(m, 40, true).replace(/^claude-/, "");
const reportOf = v => cleanText(Array.isArray(v) ? v.map(p => p && typeof p === "object" ? p.text || "" : String(p)).join("\n") : v, {bytes: AGENT_TEXT_MAX});
const sameRun = a => a.state === "running" || a.state === "waiting";
// An automatic report never replaces one the coordinator set by hand, nor lands on a row whose state was set by hand (F2).
const mayReport = a => !a.handReport && (sameRun(a) || a.stateBy !== "hand");

// One state change made by an event, never by hand: stamps stateAt (a hand-set status shows until the next one) and the line.
function autoState(a, state, line, now) {
  a.state = state; a.stateAt = now; a.stateBy = "auto";
  if (line != null) a.act = {text: line, at: now};
  if (state === "running" || state === "waiting") { delete a.endedAt; delete a.seenAt; delete a.unsaved; } else if (!a.endedAt) a.endedAt = now;
  if (state === "done" || state === "failed" || state === "stopped") { delete a.pending; delete a.pendingAt; }
  stampFinish(a, now);
}

// Applies one automatic event. Answers {changed, agent?}; changed false = nothing to save. Throws 400 on a bad event,
// 429 past the new-row limit. Order-tolerant: a lost spawn note leaves the label as the agent type; only spawn, start and
// launched make a row (review R10); every other event for an unknown id changes nothing.
export function agentsAuto(box, ev, now = Date.now()) {
  ensure(box);
  if (!ev || typeof ev !== "object" || Array.isArray(ev)) throw new AgentError("an automatic event needs a JSON object");
  const event = String(ev.event == null ? "" : ev.event);
  if (!AGENT_AUTO_EVENTS.includes(event)) throw new AgentError("event must be one of " + AGENT_AUTO_EVENTS.join(", "));
  const idOf = (k, need) => {
    const v = ev[k] == null ? "" : String(ev[k]);
    if (!v && !need) return "";
    if (!ID_RE.test(v)) throw new AgentError(k + " must match " + ID_RE.source);
    return v;
  };
  const touch = a => { a.lastAt = now; delete a.quietAt; a.rev = ++box.last; return {changed: true, agent: a}; };

  if (event === "spawn") {
    const session = idOf("session", true), toolUseId = idOf("toolUseId", true);
    const note = {session, toolUseId, label: cleanText(ev.description, 80, true), model: cleanText(ev.model, 40, true), agentType: cleanText(ev.agentType, 40, true) || "general-purpose", brief: cleanText(ev.prompt, {bytes: AGENT_TEXT_MAX}), parent: idOf("parent", false), at: now};
    // the brief's "Worktree: … Branch: …" (#2009, the hook parses it): only well-formed fields are kept, nothing else of the prompt
    const place = {};
    for (const k of ["repo", "branch", "worktree"]) { try { const v = agentLinks({[k]: ev[k]})[k]; if (v != null) place[k] = v; } catch (err) {} } // a bad field is dropped alone
    if (place.worktree) note.place = place;
    box.spawns = box.spawns.filter(s => s.toolUseId !== toolUseId && now - s.at < AGENT_SPAWN_MS);
    box.spawns.push(note);
    box.spawns = box.spawns.slice(-AGENT_SPAWNS_MAX);
    return {changed: true};
  }
  if (event === "session-end") {
    const session = idOf("session", true);
    if (["clear", "resume"].includes(String(ev.reason || ""))) return {changed: false}; // whether background agents outlive /clear or /resume is unknown (R11)
    let changed = false;
    for (const a of [...box.agents, ...box.young]) if (a.session === session && (a.auto || a.aka) && sameRun(a)) { autoState(a, "stopped", SESSION_ENDED, now); a.stopBy = "auto"; touch(a); changed = true; }
    return {changed};
  }
  if (event === "failed") {
    const toolUseId = idOf("toolUseId", true);
    const a = [...box.agents, ...box.young].find(x => x.toolUseId === toolUseId && (x.auto || x.aka));
    if (!a || !sameRun(a)) return {changed: false};
    autoState(a, "failed", cleanText(String(ev.error || "").split("\n").find(l => l.trim()) || "The spawn failed", 300, true), now);
    return touch(a);
  }

  const agentId = idOf("agentId", true);
  let a = autoFind(box, agentId);
  const create = (agentType) => {
    if (handTaken(box, agentId)) return null; // a hand-made row with that very id is reached only through --agent-link
    box.made = box.made.filter(t => now - t < 60000);
    if (box.made.length >= AGENT_NEW_PER_MIN) throw new AgentError("too many new agent rows; wait a minute", 429);
    box.made.push(now);
    const row = {id: agentId, auto: true, label: agentType || "agent", model: "", state: "running", startedAt: now, brief: "", messages: [], agentType: agentType || "", turns: 0, lastAt: now, stateAt: now, act: {text: "Started", at: now}};
    box.young.push(row);
    while (box.young.length > AGENTS_YOUNG_MAX) box.young.shift();
    return row;
  };
  const fromSpawn = (row, s) => {
    if (!s) return;
    s.claimedBy = agentId; row.toolUseId = s.toolUseId;
    const own = row.auto && !row.touched; // a hand-made (linked) or touched row keeps what it was given
    if (s.label && row.auto && !row.handLabel) row.label = s.label;
    if (s.model && !row.resolved && (own || !row.model)) row.model = s.model;
    if (s.brief && (own || !row.brief)) row.brief = s.brief;
    if (s.parent) row.parent = s.parent;
    if (!row.session) row.session = s.session;
    if (s.place) setPlace(row, s.place); // never over a place set by hand, nor after --worktree none (placeOff)
  };

  if (event === "start") {
    const session = idOf("session", false), agentType = cleanText(ev.agentType, 40, true);
    if (!a) {
      a = create(agentType);
      if (!a) return {changed: false};
      if (session) a.session = session;
      const app = cleanId(ev.app); if (app) a.app = app;
      fromSpawn(a, box.spawns.filter(s => !s.claimedBy && s.session === session && s.agentType === (agentType || "general-purpose") && now - s.at < AGENT_SPAWN_MS).sort((p, q) => p.at - q.at)[0]);
    }
    a.turns = (+a.turns || 0) + 1;
    delete a.hb; delete a.stopBy;
    autoState(a, "running", a.turns > 1 ? "Resumed" : "Started", now);
    return touch(a);
  }
  if (event === "launched") {
    const toolUseId = idOf("toolUseId", false);
    const s = toolUseId ? box.spawns.find(x => x.toolUseId === toolUseId) : null;
    if (!a) { a = create(s ? s.agentType : cleanText(ev.agentType, 40, true)); if (!a) return {changed: false}; }
    fromSpawn(a, s);
    if (toolUseId) a.toolUseId = toolUseId;
    if (ev.resolvedModel) { const m = shortModel(ev.resolvedModel); if (m) { a.model = m; a.resolved = true; } }
    if (String(ev.status || "") === "completed" && (sameRun(a) || a.stopBy === "auto")) {
      const report = reportOf(ev.content);
      if (report && mayReport(a)) a.report = report;
      autoState(a, "done", "Finished: report delivered", now); delete a.stopBy;
    }
    return touch(a);
  }
  if (!a) return {changed: false};
  if (event === "activity") {
    const what = cleanText(ev.what, 300, true) || "Working";
    const revive = a.state === "waiting" || (a.state === "stopped" && a.stopBy === "auto");
    if (!revive && a.act && a.act.text === what && !a.quietAt) {
      if (now - (+a.lastAt || 0) < 60000) return {changed: false};
      a.lastAt = now; return {changed: true, quiet: true, agent: a}; // saved, no new rev: nothing the panel shows changed
    }
    if (revive) { delete a.stopBy; autoState(a, "running", what, now); }
    else a.act = {text: what, at: now};
    return touch(a);
  }
  if (event === "message") {
    const text = cleanText(ev.text, AGENT_MSG_MAX);
    if (!text) return {changed: false};
    a.messages.push({at: now, from: ev.from === "main" ? "main" : "agent", text});
    a.messages = a.messages.slice(-AGENT_MSGS_MAX);
    return touch(a);
  }
  if (event === "handback") { // pre = an attempt; only post (PostToolUse, which fires: capture 049) is a delivery (code review F1)
    if (ev.phase !== "post") { if (a.hb === "pre" || a.hb === "post") return {changed: false}; a.hb = "pre"; return {changed: true, quiet: true, agent: a}; }
    const report = reportOf(ev.text);
    if (report && mayReport(a)) a.report = report;
    a.hb = "post";
    if (sameRun(a) || a.stopBy === "auto") { delete a.stopBy; autoState(a, "done", "Finished: report delivered", now); }
    return touch(a);
  }
  if (event === "bg") {
    const taskId = idOf("taskId", true);
    a.bg = [...(a.bg || []).filter(x => x !== taskId), taskId].slice(-AGENT_BG_MAX);
    return {changed: true, quiet: true, agent: a};
  }
  // stop. The hook may add {repo, branch, worktree}: the agent's cwd when it is a linked git worktree (#2001); kept only
  // on a row with no place yet, and recorded whatever the row's state.
  const placed = setPlace(a, {repo: ev.repo, branch: ev.branch, worktree: ev.worktree});
  if (!sameRun(a)) { if (!placed) return {changed: false}; a.rev = ++box.last; return {changed: true, agent: a}; } // never touches paused, done, failed or stopped
  if (a.hb === "post") { autoState(a, "done", "Finished: report delivered", now); return touch(a); }
  if (a.hb === "pre") { autoState(a, "stopped", "Stopped; hand-back not delivered", now); a.stopBy = "auto"; return touch(a); }
  const inFlight = (Array.isArray(ev.inFlight) ? ev.inFlight : []).slice(0, AGENT_BG_MAX).map(String).filter(x => ID_RE.test(x));
  // its own work (#1784): bg events, the ids its transcript names (a Bash moved to the background, a Monitor, a background
  // agent: the hook reads them), and the agents it launched. background_tasks itself is the whole session's, no owner.
  const own = (Array.isArray(ev.own) ? ev.own : []).slice(0, AGENT_BG_MAX).filter(x => typeof x === "string" && ID_RE.test(x));
  const kids = [...box.agents, ...box.young].filter(x => x.parent === agentId && sameRun(x)).map(x => x.id);
  const mine = [...new Set([...(a.bg || []), ...own, ...kids])].filter(x => inFlight.includes(x));
  if (mine.length) { autoState(a, "waiting", `Waiting on its own background work (${mine.length})`, now); return touch(a); }
  autoState(a, "stopped", a.report ? "Stopped (reported earlier)" : (a.bg || []).length ? "Stopped; background work may still be running" : "Stopped without a report", now);
  a.stopBy = "auto";
  return touch(a);
}

// The 60-second sweep (and on every read and automatic event): lapses pause requests (F3), marks quiet rows (30 min
// without an event), drops expired spawn notes, lists young rows that pass 60 s or drops them when they ended before that
// untouched (review R3, 4.5). Bumps rev on each visible change. Answers whether anything changed.
export function agentsSweep(box, now = Date.now()) {
  ensure(box);
  let changed = false;
  for (const a of box.agents) {
    if (a.pending && !pendingLive(a, now)) { delete a.pending; delete a.pendingAt; a.rev = ++box.last; changed = true; }
    if ((a.auto || a.aka || a.progress) && sameRun(a) && !a.quietAt && now - (+a.lastAt || +a.startedAt || now) >= AGENT_QUIET_MS) { a.quietAt = now; a.rev = ++box.last; changed = true; } // waiting too (#1702): a dead build never wakes its agent
    if (a.ask && now >= (+a.ask.expiresAt || 0)) { delete a.ask; a.rev = ++box.last; changed = true; } // a card the bridge lost (a restart) never holds the row
    // a stopped-early or quiet row moves to Finished by itself after a day: time alone moves it, so the sweep bumps rev
    const s = agentShow(a, now), watch = s.group !== "finished" && (s.kind === "stopped-early" || s.kind === "quiet");
    if (a.grp && s.group === "finished") { a.rev = ++box.last; changed = true; }
    if (watch ? a.grp !== s.group : a.grp != null) { if (watch) a.grp = s.group; else delete a.grp; changed = true; }
    const r = rankHold(a, s, now);
    if (r) { if (r === "moved") a.rev = ++box.last; changed = true; }
  }
  const n = box.spawns.length;
  box.spawns = box.spawns.filter(s => now - s.at < AGENT_SPAWN_MS);
  if (box.spawns.length !== n) changed = true;
  for (const a of [...box.young]) {
    if (now - (a.startedAt || 0) < AGENT_YOUNG_MS) continue;
    if (!live(a) && (a.endedAt || 0) - (a.startedAt || 0) < AGENT_YOUNG_MS && !a.unlisted) { box.young.splice(box.young.indexOf(a), 1); changed = true; continue; } // a helper that ended inside 60 s: never listed
    box.young.splice(box.young.indexOf(a), 1);
    if (promote(box, a)) { delete a.unlisted; a.rev = ++box.last; changed = true; continue; }
    box.young.push(a); // no room (50 live rows): it waits here, counted as unlisted in the view, never dropped silently (F3)
    if (!a.unlisted) { a.unlisted = true; changed = true; }
  }
  for (const a of box.agents) if (finished(a) && !a.finishedAt) { stampFinish(a, finishTime(a)); changed = true; }
  if (archiveOld(box)) changed = true;
  return changed;
}
// Kept for callers of the old name: the sweep does the lapse.
export const agentsLapse = agentsSweep;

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

// GET /v1/agents[?since=N]: every listed agent changed after rev N (all of them for 0), live first (newest start), then
// the finished ones in agents.json (newest finish). Young automatic rows are not listed. `status` is the hand-set line
// while it is newer than the row's last automatic state change, else the automatic step (act.text); the store's working
// fields (hb, bg, resolved, stopBy, dirty, changeOff, placeOff) are not served. Served on purpose: lastAt, stateAt, quietAt and `show`. `finished` counts every finished row, archived ones included.
const handStatus = a => !!a.status && (+a.statusAt || 0) >= (+a.stateAt || 0);
const shown = (a, now = Date.now()) => {
  const v = {...a};
  for (const k of ["hb", "bg", "resolved", "stopBy", "act", "statusAt", "toolUseId", "session", "handReport", "stateBy", "unlisted", "dirty", "grp", "rk", "changeOff", "placeOff", "placeAuto"]) delete v[k]; // session ids stay on the Mac (F9)
  if (!handStatus(a) && a.act && a.act.text) v.status = a.act.text;
  if (a.ask) v.ask = {id: a.ask.id, kind: a.ask.kind, what: a.ask.what};
  v.show = agentShow(a, now);
  if (v.show.group === "working") v.show.rank = a.rk && a.rk.t != null ? a.rk.t : agentRank(a, v.show, now);
  return v;
};

// The Working tier a row would take now (#1836), before the hold; null outside Working.
export function agentRank(a, s = agentShow(a), now = Date.now()) {
  if (s.group !== "working") return null;
  if (s.tone === "grey") return 2;
  if (s.kind === "working" && now - Math.max(+a.lastAt || 0, +a.statusAt || 0, +a.stateAt || 0, +a.startedAt || 0) < AGENT_ACTIVE_MS) return 0; // a hand-made row steps by --agent-status
  return 1;
}
// Moves a row's served rank once its new one has held AGENT_RANK_HOLD_MS. Answers "moved" (the panel's order changes:
// bump rev), "kept" (only the store changed: save) or "" (nothing).
function rankHold(a, s, now) {
  const want = agentRank(a, s, now);
  if (want == null) { if (!a.rk) return ""; delete a.rk; return "kept"; }
  if (!a.rk) { a.rk = {t: want}; return "kept"; }   // a new Working row takes its tier at once
  if (want === a.rk.t) { if (a.rk.n == null) return ""; a.rk = {t: want}; return "kept"; } // came back before the hold: no move
  if (a.rk.n !== want) { a.rk = {t: a.rk.t, n: want, at: now}; return "kept"; }
  if (now - (+a.rk.at || now) < AGENT_RANK_HOLD_MS) return "";
  a.rk = {t: want};
  return "moved";
}

// What the panel shows for a row (#1702 to #1704), first match wins. See the header for the fields and the time tokens.
export function agentShow(a, now = Date.now()) {
  const show = (group, kind, tone, line, step = true) => ({group, kind, tone, line, step});
  const old = now - finishTime(a) >= AGENT_LOOK_MS;
  const hand = handStatus(a);
  if (a.ask && now < (+a.ask.expiresAt || 0) && !finished(a)) return show("look", "card", "orange", (a.ask.kind === "blocked" ? "Asked for your OK: " : "Waiting for your OK: ") + a.ask.what);
  // Needs a look = Josh has to act (#1784): an open card. A failed spawn, a stop with no report, leftover files and a quiet
  // row are the main session's housekeeping, shown grey (failed: red) under Working or Finished, never as his job.
  if (a.state === "failed") {
    const why = hand ? a.status : a.act && a.act.text || "";
    return show("finished", "failed", "red", (why ? "Failed: " + why : "Failed") + " \u00b7 {when}", false);
  }
  const early = a.state === "stopped" && a.stopBy === "auto" && (!a.report || a.hb === "pre") && !(a.act && a.act.text === SESSION_ENDED);
  if (early && !a.seenAt && !old) return show("working", "stopped-early", "grey", "Waiting on its report", hand);
  if (sameRun(a) && a.quietAt) {
    if (now - a.quietAt >= AGENT_LOOK_MS) return show("finished", "quiet", "grey", "Went quiet {last} ago. Probably gone.");
    return show("working", "quiet", "grey", "Quiet for {last}");
  }
  if (sameRun(a) && a.progress) { // #1786: the count, the last item, how long ago; the bar when the total is known
    const p = a.progress, unit = p.unit ? " " + p.unit : "";
    const count = p.total > 0 ? `${p.done} of ${p.total}${unit}` : `${p.done}${unit} done`;
    const s = show("working", a.state === "waiting" ? "waiting" : "working", "green", count + (p.item ? " \u00b7 last: " + p.item : "") + " \u00b7 {last-ago}", hand);
    if (p.total > 0) s.bar = {done: Math.min(p.done, p.total), total: p.total};
    return s;
  }
  if (a.state === "running") return show("working", "working", "green", a.lastAt ? "Working \u00b7 last step {last-ago}" : "Working");
  if (a.state === "waiting") return show("working", "waiting", "green", "Waiting on its own tests or background work" + (a.lastAt ? " \u00b7 last step {last-ago}" : ""), hand);
  if (a.state === "queued") return show("idle", "queued", "grey", "Not started: waiting its turn");
  if (a.state === "paused") return show("idle", "paused", "grey", "Paused. Tap Resume.");
  if (a.state === "done") {
    const ship = a.ship && a.ship.state;
    if (ship === "pending") return show("finished", "to-install", "orange", "Done, not on your iPad yet \u00b7 {when}", hand);
    if (ship === "installed") return show("finished", "installed", "green", "Done and installed" + (a.ship.text ? " (" + a.ship.text + ")" : "") + " \u00b7 {ship}", hand);
    return show("finished", "done", "grey", "Done \u00b7 {when}", hand);
  }
  return show("finished", "stopped", "grey", (early ? "Stopped early" : "Stopped") + " \u00b7 {when}", hand || !early);
}

// The card join (#1702): `card` is this agent's open card ({id, kind, what, expiresAt}) or null for none. Answers whether
// the row changed (then save). An unknown agent changes nothing.
export function agentsAsk(box, agentId, card) {
  ensure(box);
  const a = ID_RE.test(String(agentId || "")) ? autoFind(box, String(agentId)) : null;
  if (!a) return false;
  if (!card) { if (!a.ask) return false; delete a.ask; a.rev = ++box.last; return true; }
  const ask = {id: String(card.id || "").slice(0, 64), kind: card.kind === "blocked" ? "blocked" : "permission", what: cleanText(card.what, 120, true) || "Use " + (cleanText(card.tool, 40, true) || "a tool"), expiresAt: +card.expiresAt || 0};
  if (a.ask && a.ask.id === ask.id && a.ask.kind === ask.kind && a.ask.what === ask.what && a.ask.expiresAt === ask.expiresAt) return false;
  a.ask = ask; a.rev = ++box.last;
  return true;
}

// Seen (#1702): his tap on a row that needs a look and that no card explains. The bridge sets seenAt itself; the main
// session is not asked. Throws 404 (no such agent) or 409 (the row does not need a look, or it waits on a card).
export function agentsSeen(box, rawId, now = Date.now()) {
  const id = cleanId(rawId);
  const a = id && box.agents.find(x => x.id === id);
  if (!a) throw new AgentError("no such agent", 404);
  const s = agentShow(a, now);
  if (s.group === "finished" || !["stopped-early", "quiet"].includes(s.kind)) throw new AgentError("that agent does not need a look", 409); // still files a stopped-early row (#1784: no longer under Needs a look)
  a.seenAt = now; a.rev = ++box.last;
  return {agent: a, fresh: true};
}
export const agentsShown = (box, a, now = Date.now()) => shown(a, now);

// ---- unsaved files (#1702): `git status` in the agent's folders at its start and again when it stops. Several agents
// share a checkout, so the count is "files changed in that folder since this agent started", never proof of whose.
// The changed paths of the checkout holding `dir`: {repo: <its top folder>, name, paths, more} or null (not under root,
// not a folder, not a checkout, or git took over 3 s). Never throws; never run on a request's path.
export function agentsDirty(dir, root) {
  return new Promise(resolve => {
    let d; try { d = fs.realpathSync(path.resolve(String(dir || ""))); } catch (err) { return resolve(null); }
    let r; try { r = fs.realpathSync(path.resolve(String(root || ""))); } catch (err) { return resolve(null); }
    if (!(d === r || d.startsWith(r + path.sep))) return resolve(null);
    try { if (!fs.statSync(d).isDirectory()) return resolve(null); } catch (err) { return resolve(null); }
    const git = (args, done) => execFile("git", ["--no-optional-locks", "-C", d, ...args], {timeout: 3000, killSignal: "SIGKILL", maxBuffer: 4 * 1024 * 1024, env: {...process.env, GIT_TERMINAL_PROMPT: "0"}}, (err, out) => done(err ? null : String(out)));
    git(["rev-parse", "--show-toplevel"], top => {
      const repo = top && top.trim();
      if (!repo || !(repo === r || repo.startsWith(r + path.sep))) return resolve(null);
      git(["status", "--porcelain", "-z"], out => {
        if (out == null) return resolve(null);
        const parts = out.split("\0").filter(Boolean), paths = [];
        for (let i = 0; i < parts.length; i++) { const p = parts[i]; paths.push(p.slice(3)); if (/^[RC]/.test(p)) i++; } // a rename's old name follows it
        const info = {repo, name: path.basename(repo), paths: paths.slice(0, AGENT_DIRTY_MAX), more: paths.length > AGENT_DIRTY_MAX};
        // a linked worktree (an agent's own, #2001): its branch and the main checkout's folder name, for the row's links
        git(["rev-parse", "--path-format=absolute", "--git-dir", "--git-common-dir", "--abbrev-ref", "HEAD"], o => {
          const [gitDir, common, head] = String(o || "").split("\n").map(x => x.trim());
          if (gitDir && common && path.resolve(gitDir) !== path.resolve(common)) {
            info.linked = true;
            info.main = path.basename(path.basename(common) === ".git" ? path.dirname(common) : common.replace(/\.git$/, ""));
            if (head && head !== "HEAD") info.branch = head;
          }
          resolve(info);
        });
      });
    });
  });
}
// Keeps what was already changed in `info.repo` when the agent first touched it. `skip` (a path inside it, the file the
// agent is about to edit) is left out, so it counts as the agent's. Quiet: nothing the panel shows changes.
export function agentsDirtyStart(box, agentId, info, skip = "") {
  const a = info && autoFind(ensure(box), String(agentId));
  if (!a) return false;
  a.dirty = a.dirty || {};
  if (a.dirty[info.repo] || Object.keys(a.dirty).length >= AGENT_DIRTY_REPOS) return false;
  a.dirty[info.repo] = info.more ? null : info.paths.filter(p => p !== skip); // null = too many to compare: never counted
  return true;
}
// Whether a first look at checkout `repo` is still wanted for this agent (a known row that has not recorded it).
export const agentsDirtyNeeds = (box, agentId, repo) => { const a = autoFind(ensure(box), String(agentId)); return !!a && !(a.dirty && repo in a.dirty) && Object.keys(a.dirty || {}).length < AGENT_DIRTY_REPOS; };
export const agentsDirtyRepos = (box, agentId) => { const a = autoFind(ensure(box), String(agentId)); return a && a.dirty && !live(a) ? Object.keys(a.dirty).filter(k => a.dirty[k]) : []; };
// At the stop: `infos` are agentsDirty answers for agentsDirtyRepos. Stores unsaved {n, repo} (repo: the folders' names)
// on a finished row and bumps rev when it changed.
export function agentsDirtyStop(box, agentId, infos) {
  const a = autoFind(ensure(box), String(agentId));
  if (!a || live(a) || !a.dirty) return false;
  let n = 0; const names = [];
  for (const info of infos) {
    const was = info && a.dirty[info.repo];
    if (!was) continue;
    const had = new Set(was), k = info.paths.filter(p => !had.has(p)).length;
    if (k) { n += k; names.push(info.name); }
  }
  const next = n ? {n, repo: names.join(", ")} : null;
  // exactly one linked worktree among the folders it touched is where its work is (#2001, should-fix 9: the main checkout,
  // where its session started, does not count), unless the row already says
  const linked = infos.filter(x => x && x.linked && x.repo in a.dirty);
  const only = new Set(linked.map(x => x.repo)).size === 1 ? linked[0] : null;
  const placed = only ? setPlace(a, {repo: only.main, branch: only.branch, worktree: only.repo}) : false;
  if (placed) a.rev = ++box.last;
  if (JSON.stringify(a.unsaved || null) === JSON.stringify(next)) return placed;
  if (next) a.unsaved = next; else delete a.unsaved;
  a.rev = ++box.last;
  return true;
}
const finishedCount = box => (box.agents || []).filter(finished).length + (+box.archived || 0);
export function agentsView(box, since = 0, now = Date.now()) {
  const n = +since || 0;
  const unlisted = (box.young || []).filter(a => a.unlisted).length;
  return {last: box.last, agents: agentsOrder(box.agents.filter(a => (a.rev || 0) > n)).map(a => shown(a, now)), finished: finishedCount(box), ...(unlisted ? {unlisted} : {})};
}

// GET /v1/agents?finished=1[&before=ms][&limit=n] (#1644): finished rows, the newest finish first, those that finished
// before `before` (all for none), at most `limit` (50; 200 at most). `archived` is agentsArchiveRead's rows. A row in both
// the hot list and the archive (a crash between the two writes, or an archived id that ran again) is served once, the
// hot copy winning. Answers {last, agents, more, finished}.
export function agentsFinishedPage(box, archived = [], before = 0, limit = 50, now = Date.now()) {
  const b = +before || 0, n = Math.max(1, Math.min(AGENTS_PAGE_MAX, Math.floor(+limit) || 50));
  const seen = new Set(box.agents.filter(a => !finished(a)).map(a => a.id)), all = []; // a live row is not also finished
  for (const a of [...box.agents.filter(finished), ...[...archived].reverse()]) { if (seen.has(a.id) || !finished(a)) continue; seen.add(a.id); all.push(a); }
  const rows = all.filter(a => !b || finishTime(a) < b).sort((p, q) => finishTime(q) - finishTime(p));
  return {last: box.last, agents: rows.slice(0, n).map(a => shown({...a, finishedAt: finishTime(a)}, now)), more: rows.length > n, finished: finishedCount(box)};
}
